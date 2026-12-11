import {
  APPR_UNDO_ACTS,
  APPR_UNDO_HIST_ACT,
  APPR_UNDO_WINDOW_SEC,
  apprActLabel,
  type Actor,
  type ApprAct,
  type ApprEffect,
  type ApprItemStatus,
  type ApprUndoAct,
  type ApprUndoDenyReason,
  type LineStep,
  type ModelVersionState,
  type Step,
} from '@neodb/domain';
import { canUserActDirect, canUserActFor, type RulesCtx } from './access.js';
import type { ApprFlowDoc } from './approval-flow.js';

/**
 * 결재 처리 [실행 취소](T-P3-004 · BH-approvals-131 · 132 · F-690 · F-358) — 순수 판정. 실행(트랜잭션 · 예약 · 알림 · 감사)은 T-P3-005.
 * 목업(approvals.html 827 ~ 837줄)은 결정 전 상태 전체를 되돌린다 — 서버는 ‘앞으로 가는 변경’으로 같은 결과를 만든다:
 * 단계를 결정 단계로 되돌리고 rev + 1 · 이력 undo 한 줄(지우지 않음) · 결정이 만든 부수 효과의 반대(effects).
 */

/** 되돌릴 결정 — 문서의 마지막 사용자 결정 이력 행(서버가 DB에서 읽는다 — 서버 이력 attach_final 등 같은 트랜잭션 행은 건너뛴다) */
export interface ApprUndoTarget {
  /** 그 결정의 act */
  code: ApprAct;
  /** 결정한 단계(돌아갈 단계) */
  step: LineStep;
  whoId: string;
  /** 대리로 결정했으면 원 담당자(이력 for_id) — 되돌릴 때 같은 원 담당자의 위임이 아직 살아 있어야 한다(TP3004-01) */
  forId?: string | null;
  at: Date;
  /** 결정 뒤 문서 rev(그 전이가 만든 rev) */
  rev: number;
  /** 그 결정(자기 승인)이 최종 단계를 붙였다(같은 트랜잭션의 attach_final 행이 있다) */
  attachedFinal: boolean;
  /**
   * 반려 표시와 함께 한 승인(TP3004-02 · 목업 approvals.html 903 ~ 910줄) — 같은 처리에서 반려한 항목 키.
   * 화면은 반려 표시가 있으면 처리 id(opId — 한 번의 처리마다 새 UUID) 하나를 만들어 reject-items · approve 두 요청에 같이 보낸다(R1-02).
   * 서버는 이력 op_id로 찾는다: apprUndoWithItems(문서 이력, 되돌릴 결정 행의 이력 id) — 결정은 이력 행 id로만 찾고(값으로 찾지 않음 · R3-01),
   * 그 결정보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items 행 items.
   * 한 처리 id는 결정 하나에만(R2-01) — 서버는 이미 결정 행이 쓴 op_id의 승인 · 반려 · 항목별 반려를 409 CONFLICT_STATE(detail.reason OP_ID_USED)로 막고
   * (DB 0026 doc_history_op_uq가 결정 행을 한 번 더 막는다), 이력에 그런 결정이 있어도 처리 id 없음으로 본다.
   * 결정 op_id가 없거나 같은 op_id 반려가 없으면 빈 배열(또는 생략) — 따로 끝낸 반려는 되돌리지 않는다. 승인이 아닌 결정 · 모델 문서에서는 무시한다.
   */
  withItems?: readonly string[];
}

export interface ApprUndoInput {
  /** If-Match — 화면이 결정 응답으로 받은 rev */
  rev: number;
}

export interface ApprUndoHist {
  step: LineStep;
  act: string;
  code: typeof APPR_UNDO_HIST_ACT;
  whoId: string;
  /** 되돌린 결정 문구(apprActLabel — 예 ‘DA 승인’) */
  why: string;
  /** 함께 되돌린 항목별 반려의 항목 키(이력 items — 기록용. apprLiveHist는 되돌린 승인의 op_id로 같은 처리의 reject_items 행을 뺀다) */
  items?: string[];
}

export type ApprUndoResult =
  | {
      ok: true;
      undone: ApprUndoAct;
      from: Step;
      to: LineStep;
      /** 되돌린 뒤 결재선(자기 승인으로 붙인 최종 단계를 뗀다) */
      line: LineStep[];
      rev: number;
      effects: ApprEffect[];
      hist: ApprUndoHist;
      /** 모델 반려 되돌림: 버전 상태(edit → review) */
      modelVersion?: ModelVersionState;
      /** 반려 표시와 함께 한 승인 되돌림: 대기(pending)로 되돌릴 항목 — items.restore · reservations.restore_items 대상 */
      restoredItems?: string[];
    }
  | { ok: false; reason: ApprUndoDenyReason };

const no = (reason: ApprUndoDenyReason): ApprUndoResult => ({ ok: false, reason });

/**
 * 원래 결정의 자격을 지금도 그대로 가지는가(TP3004-01 · R1-01 · 설계 §13.2 · §13.4 · 29 R-08) — 되돌린 뒤 문서(단계 = 결정 단계 · 결재선)로 다시 본다.
 * 직접 결정했으면 결정자의 **직접** 자격(canUserActDirect — 다른 사람의 위임으로 바뀐 자격으로는 되돌리지 않는다).
 * 대리로 결정했으면 **같은 원 담당자(forId)의 위임이 지금도 살아 있고 원 담당자 자신의 직접 자격**(canUserActFor) — 원 담당자가 직접 범위를 잃으면
 * 원 담당자가 다른 위임을 받았어도 · 대리인 자신에게 직접 자격이 있어도 거부.
 * 단계 독립성(daIds · bizIds)은 앞 단계 이력으로만 정해지므로 문서 이력을 그대로 쓴다(자기 결정 행은 그 단계 판정에 쓰이지 않는다).
 */
function mayStillAct(ctx: RulesCtx, doc: ApprFlowDoc, last: ApprUndoTarget, line: LineStep[], actor: Actor): boolean {
  const d = { ...doc, step: last.step, line };
  return last.forId ? canUserActFor(ctx, actor, last.forId, d, last.step) : canUserActDirect(ctx, actor, d, last.step);
}

/**
 * 실행 취소 판정. 순서: ① 되돌릴 결정 없음(마지막 결정이 승인 · 반려가 아님) UNDO_NONE → ② 결정한 사람 아님 UNDO_NOT_DECIDER
 *   (이 문서를 결정한 적이 있고(o.decided) 본 rev가 지금과 다르면 UNDO_CHANGED — 내 결정 뒤 다른 사람이 이어 결정한 경우. 문서를 볼 수 없는 사람은 부르는 쪽이 이 판정 전에 404)
 * → ③ 지금은 원래 결정 단계를 처리할 수 없음(권한 · 범위 · 위임 — mayStillAct) UNDO_FORBIDDEN
 * → ④ 이후 다른 결재를 처리함(o.laterDecision — 서버가 그 사람의 더 늦은 결정 이력이 있는지 본다) UNDO_LATER
 * → ⑤ 문서가 바뀜(If-Match ≠ 지금 rev · 결정 뒤 rev ≠ 지금 rev · 함께 반려한 항목이 지금 반려가 아님) UNDO_CHANGED → ⑥ 시간 지남 UNDO_EXPIRED
 * → ⑦ 반영된 문서(done) UNDO_APPLIED.
 * ④ · ⑤는 목업 832 · 834줄 순서 그대로. 예약 다시 잡기 · 모델 버전 충돌은 실행 때 UNDO_CHANGED(트랜잭션 롤백).
 * ctx는 트랜잭션 안에서 읽은 지금 사용자 · 위임 · 기관 정책(apprTransition과 같은 것).
 */
export function apprUndo(
  ctx: RulesCtx,
  doc: ApprFlowDoc,
  last: ApprUndoTarget | null,
  input: ApprUndoInput,
  actor: Actor,
  o: { now: Date; laterDecision: boolean; /** 이 문서 이력에 실행자의 승인 · 반려가 있다(없으면 결정한 적 없음) */ decided?: boolean },
): ApprUndoResult {
  if (!last || !(APPR_UNDO_ACTS as readonly string[]).includes(last.code)) return no('UNDO_NONE');
  if (last.whoId !== actor.id) return no(o.decided && input.rev !== doc.rev ? 'UNDO_CHANGED' : 'UNDO_NOT_DECIDER');

  const undone = last.code as ApprUndoAct;
  let line: LineStep[] = [...(doc.line ?? ['da', 'final'])];
  if (undone === 'approve' && last.attachedFinal) line = line.filter((s) => s !== 'final');
  if (!mayStillAct(ctx, doc, last, line, actor)) return no('UNDO_FORBIDDEN');

  if (o.laterDecision) return no('UNDO_LATER');
  if (input.rev !== doc.rev || last.rev !== doc.rev) return no('UNDO_CHANGED');
  const withItems = undone === 'approve' && doc.type === 'dict' ? [...new Set(last.withItems ?? [])] : [];
  if (withItems.length) {
    const rejected = new Set((doc.items ?? []).filter((x) => x.status === 'rejected').map((x) => x.key));
    if (withItems.some((k) => !rejected.has(k))) return no('UNDO_CHANGED');
  }
  if (o.now.getTime() - last.at.getTime() > APPR_UNDO_WINDOW_SEC * 1000) return no('UNDO_EXPIRED');
  if (doc.step === 'done') return no('UNDO_APPLIED');

  let effects: ApprEffect[];
  let modelVersion: ModelVersionState | undefined;
  if (undone === 'approve') {
    effects = [
      ...(last.attachedFinal ? (['line.detach_final'] as const) : []),
      ...(withItems.length ? (['items.restore', 'reservations.restore_items'] as const) : []),
      'notify',
    ];
  } else if (doc.type === 'dict') {
    effects = ['reservations.restore', 'notify'];
  } else {
    effects = ['model.version_review', 'notify'];
    modelVersion = 'review';
  }
  return {
    ok: true,
    undone,
    from: doc.step,
    to: last.step,
    line,
    rev: doc.rev + 1,
    effects,
    hist: {
      step: last.step,
      act: apprActLabel(last.step, APPR_UNDO_HIST_ACT),
      code: APPR_UNDO_HIST_ACT,
      whoId: actor.id,
      why: apprActLabel(last.step, undone),
      ...(withItems.length ? { items: withItems } : {}),
    },
    ...(modelVersion ? { modelVersion } : {}),
    ...(withItems.length ? { restoredItems: withItems } : {}),
  };
}

const isDecision = (act: string | undefined) => !!act && (APPR_UNDO_ACTS as readonly string[]).includes(act);

/** 이력 행 고유 식별자 — appr.doc_history.id(bigserial · mode number) */
export type ApprHistId = number;

/**
 * 이력 행(apprLiveHist · apprUndoWithItems 입력) — act = DB 값(code), opId = 이력 op_id(처리 id — 0025 전 행 · 단독 처리는 null).
 * id = 이력 행 id(doc_history.id) — apprUndoWithItems는 이것으로만 결정을 찾는다(TP3004-R3-01). apprLiveHist는 행 위치로 보므로 없어도 된다.
 */
export interface ApprOpRow {
  id?: ApprHistId;
  act: string;
  whoId?: string;
  step?: string;
  opId?: string | null;
  items?: readonly string[];
}

/**
 * 결정 행(rows[j])에 묶인 같은 처리의 항목별 반려 행 번호(TP3004-R1-02 · R2-01 · R3-01). 결정은 이력의 그 행 자체(위치 j)다 — 값으로 다시 찾지 않는다.
 * 묶이는 것은 승인(approve)뿐(반려 결정 · 그 밖의 행 → 없음 — apprUndo도 승인이 아닌 결정의 withItems는 무시한다).
 * 한 처리 id는 결정(승인 · 반려) 하나에만 묶인다: j보다 앞에 같은 op_id를 쓴 결정 행이 있으면(사람 · 단계와 상관없이) 그 결정은 처리 id 없음 → 없음.
 * 묶이는 행 = j보다 앞 · reject_items · 같은 op_id · 같은 사람 · 같은 단계(결정 뒤에 같은 op_id로 남은 반려 표시는 어느 결정에도 묶이지 않는다).
 */
function boundRejects(rows: readonly ApprOpRow[], j: number): number[] {
  const x = rows[j];
  if (!x || x.act !== 'approve' || !x.opId) return [];
  const out: number[] = [];
  for (let k = 0; k < j; k++) {
    const y = rows[k]!;
    if (y.opId !== x.opId) continue;
    if (isDecision(y.act)) return []; // 이미 쓴 처리 id(서버는 409 CONFLICT_STATE · OP_ID_USED · DB doc_history_op_uq)
    if (y.act === 'reject_items' && y.whoId === x.whoId && y.step === x.step) out.push(k);
  }
  return out;
}

/**
 * 되돌릴 승인과 같은 처리에서 반려한 항목 키(TP3004-R1-02 · R2-01 · R3-01 · 목업 approvals.html 830 ~ 836 · 903 ~ 910) → ApprUndoTarget.withItems.
 * rows = 그 문서의 이력(시간 순 · 행마다 id), decisionId = 되돌릴 결정 이력 행의 id(doc_history.id — 서버가 마지막 결정 행을 읽을 때 같이 읽는다).
 * 결정은 id로만 찾는다 — (사람 · 단계 · 처리 id) 값으로 찾지 않는다(아직 이력에 없는 같은 값의 새 승인을 기존 승인으로 보지 않게).
 * 결과 = 그 결정보다 앞서 같은 op_id · 같은 사람 · 같은 단계로 남은 reject_items 행 items(중복 없이, 이력 순서).
 * 빈 배열: 이력에 그 id가 없음(아직 남지 않은 결정) · 같은 id가 둘 이상(잘못된 입력) · 그 행이 승인이 아님 · 결정 op_id 없음(반려 표시 없는 승인 · 0025 전 행)
 * · 그 op_id를 앞선 결정 행이 이미 썼음(한 처리 id는 결정 하나 — 두 번째 결정은 처리 id 없음).
 * ‘바로 앞 · 같은 사람’ 추정은 하지 않는다(따로 끝낸 반려 · 이미 쓴 처리의 반려는 되돌리지 않는다).
 */
export function apprUndoWithItems(rows: readonly ApprOpRow[], decisionId: ApprHistId): string[] {
  let j = -1;
  for (let k = 0; k < rows.length; k++) {
    if (rows[k]!.id !== decisionId) continue;
    if (j >= 0) return [];
    j = k;
  }
  if (j < 0) return [];
  return [...new Set(boundRejects(rows, j).flatMap((k) => [...(rows[k]!.items ?? [])]))];
}

/**
 * 되돌린 결정을 뺀 이력 — undo 행마다 그 사람의 바로 앞(아직 빼지 않은) 승인 · 반려 행을 함께 뺀다. undo 행 자신도 뺀다.
 * 되돌린 승인에 묶인 같은 처리의 reject_items 행도 뺀다(apprUndoWithItems와 같은 규칙 — 되돌린 승인은 이력의 그 행 자체(위치)로 보고 값으로 다시 찾지 않는다.
 * 승인보다 앞 · 같은 op_id · 같은 사람 · 같은 단계, 그 op_id를 앞선 결정이 이미 썼으면 묶인 행 없음 — TP3004-R1-02 · R2-01 · R3-01).
 * 처리 id가 다르거나 없는 항목별 반려(따로 끝낸 반려)는 남는다.
 * 열람 판정(onLine — 처리한 사람) · 단계 승인자(daIds · bizIds) · 결재함 ‘처리함’에 넣기 전에 이것으로 거른다(T-P3-005).
 * 입력 act = DB 값(code). 화면 처리 이력 표시는 거르지 않은 전체 이력을 보인다.
 */
export function apprLiveHist<T extends ApprOpRow>(rows: readonly T[]): T[] {
  const drop = new Set<number>();
  rows.forEach((r, i) => {
    if (r.act !== APPR_UNDO_HIST_ACT) return;
    drop.add(i);
    for (let j = i - 1; j >= 0; j--) {
      const x = rows[j]!;
      if (drop.has(j) || x.whoId !== r.whoId || !isDecision(x.act)) continue;
      drop.add(j);
      for (const k of boundRejects(rows, j)) drop.add(k);
      break;
    }
  });
  return rows.filter((_, i) => !drop.has(i));
}

/**
 * 반려 표시 재검사(F-828 · POST /approvals/{id}/recheck)에서 검사할 항목 — 반려되지 않고(status pending) 제외 목록에 없는 항목(문서 순서).
 * 제외 목록 = 화면의 반려 · 반려 표시 항목 키. 이미 반려된 항목을 넣어도 된다. 문서에 없는 키는 거부(400 VALIDATION_FORMAT · field exclude).
 */
export function apprRecheckKeys(
  items: ReadonlyArray<{ key: string; status: ApprItemStatus }>,
  exclude: readonly string[],
): { ok: true; keys: string[] } | { ok: false; unknown: string[] } {
  const known = new Set(items.map((x) => x.key));
  const unknown = [...new Set(exclude.filter((k) => !known.has(k)))];
  if (unknown.length) return { ok: false, unknown };
  const ex = new Set(exclude);
  return { ok: true, keys: items.filter((x) => x.status === 'pending' && !ex.has(x.key)).map((x) => x.key) };
}
