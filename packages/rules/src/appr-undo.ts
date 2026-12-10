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
  at: Date;
  /** 결정 뒤 문서 rev(그 전이가 만든 rev) */
  rev: number;
  /** 그 결정(자기 승인)이 최종 단계를 붙였다(같은 트랜잭션의 attach_final 행이 있다) */
  attachedFinal: boolean;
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
    }
  | { ok: false; reason: ApprUndoDenyReason };

const no = (reason: ApprUndoDenyReason): ApprUndoResult => ({ ok: false, reason });

/**
 * 실행 취소 판정. 순서: ① 되돌릴 결정 없음(마지막 결정이 승인 · 반려가 아님) UNDO_NONE → ② 결정한 사람 아님 UNDO_NOT_DECIDER
 * → ③ 이후 다른 결재를 처리함(o.laterDecision — 서버가 그 사람의 더 늦은 결정 이력이 있는지 본다) UNDO_LATER
 * → ④ 문서가 바뀜(If-Match ≠ 지금 rev 또는 결정 뒤 rev ≠ 지금 rev) UNDO_CHANGED → ⑤ 시간 지남 UNDO_EXPIRED → ⑥ 반영된 문서(done) UNDO_APPLIED.
 * ③ · ④는 목업 832 · 834줄 순서 그대로. 예약 다시 잡기 · 모델 버전 충돌은 실행 때 UNDO_CHANGED(트랜잭션 롤백).
 */
export function apprUndo(doc: ApprFlowDoc, last: ApprUndoTarget | null, input: ApprUndoInput, actor: Actor, o: { now: Date; laterDecision: boolean }): ApprUndoResult {
  if (!last || !(APPR_UNDO_ACTS as readonly string[]).includes(last.code)) return no('UNDO_NONE');
  if (last.whoId !== actor.id) return no('UNDO_NOT_DECIDER');
  if (o.laterDecision) return no('UNDO_LATER');
  if (input.rev !== doc.rev || last.rev !== doc.rev) return no('UNDO_CHANGED');
  if (o.now.getTime() - last.at.getTime() > APPR_UNDO_WINDOW_SEC * 1000) return no('UNDO_EXPIRED');
  if (doc.step === 'done') return no('UNDO_APPLIED');

  const undone = last.code as ApprUndoAct;
  let line: LineStep[] = [...(doc.line ?? ['da', 'final'])];
  let effects: ApprEffect[];
  let modelVersion: ModelVersionState | undefined;
  if (undone === 'approve') {
    effects = ['notify'];
    if (last.attachedFinal) {
      line = line.filter((s) => s !== 'final');
      effects = ['line.detach_final', ...effects];
    }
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
    hist: { step: last.step, act: apprActLabel(last.step, APPR_UNDO_HIST_ACT), code: APPR_UNDO_HIST_ACT, whoId: actor.id, why: apprActLabel(last.step, undone) },
    ...(modelVersion ? { modelVersion } : {}),
  };
}

/**
 * 되돌린 결정을 뺀 이력 — undo 행마다 그 사람의 바로 앞(아직 빼지 않은) 승인 · 반려 행을 함께 뺀다. undo 행 자신도 뺀다.
 * 열람 판정(onLine — 처리한 사람) · 단계 승인자(daIds · bizIds) · 결재함 ‘처리함’에 넣기 전에 이것으로 거른다(T-P3-005).
 * 입력 act = DB 값(code). 화면 처리 이력 표시는 거르지 않은 전체 이력을 보인다.
 */
export function apprLiveHist<T extends { act: string; whoId?: string }>(rows: readonly T[]): T[] {
  const drop = new Set<number>();
  rows.forEach((r, i) => {
    if (r.act !== APPR_UNDO_HIST_ACT) return;
    drop.add(i);
    for (let j = i - 1; j >= 0; j--) {
      const x = rows[j]!;
      if (!drop.has(j) && x.whoId === r.whoId && (APPR_UNDO_ACTS as readonly string[]).includes(x.act)) {
        drop.add(j);
        break;
      }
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
