import {
  APPR_REASON_MAX,
  APPR_REASON_MIN,
  apprActLabel,
  type ApprAct,
  type ApprDenyReason,
  type ApprEffect,
  type ApprItemStatus,
  type ApprovalDoc,
  type DocHistoryEntry,
  type DocType,
  type LineStep,
  type ModelVersionState,
  type Step,
  type Actor,
} from '@neodb/domain';
import { actingFor, approversFor, canUserAct, expired, inReview, nextStep, type RulesCtx } from './access.js';
import { versionTransition } from './model-version.js';

/**
 * 결재 전이표(T-P2-201, 설계 §13.4 · §5.2) — 문서 유형 × 단계 × 행위 → 다음 단계 · 행위자 · 필수 사유 · 실패 결과 · 부수 효과.
 * 실제 자격(위임 · 자기 승인 · 독립성)은 실행 때 canUserAct로 다시 평가하고, 결재선은 문서 스냅샷(line)을 nextStep으로 따른다.
 * 실행(UPDATE … WHERE rev = $expected · 부수 효과 · outbox)은 트랜잭션 주인(202 상태 머신 · 203 최종 승인)이 한다.
 */
export interface ApprTransitionRow {
  type: DocType;
  step: LineStep;
  act: ApprAct;
  /** line = 그 단계 결재자(canUserAct) · requester = 신청자 */
  actor: 'line' | 'requester';
  /** next = 결재선 다음 단계(nextStep) · same = 단계 그대로 · rejected · withdrawn */
  next: 'next' | 'same' | 'rejected' | 'withdrawn';
  /** 사유 필수(1 ~ 1,000자 · 앞뒤 공백 제외) */
  why: boolean;
  /** 자기 승인(신청자 = 처리자)이면 사유 필수 — 목업 MO-22 ‘자기 승인 사유 *’ */
  selfWhy?: boolean;
  /** 실패 결과 — recheck_fail = 승인 직전 재검사가 막으면 recheck_fail 행(반영 없이 이력만) · deny = 거부(문서 그대로) */
  failure: 'recheck_fail' | 'deny';
  /** 부수 효과 */
  effects: readonly ApprEffect[];
  /** 다음 단계가 done(마지막 승인)일 때의 부수 효과 */
  lastEffects?: readonly ApprEffect[];
}

const CLOSE: Record<DocType, readonly ApprEffect[]> = {
  dict: ['reservations.release', 'notify'],
  model: ['model.version_edit', 'notify'],
};
const LAST: Record<DocType, readonly ApprEffect[]> = {
  dict: ['dict.apply', 'reservations.release', 'notify'],
  model: ['model.confirm', 'notify'],
};
const STEPS_OF: Record<DocType, readonly LineStep[]> = { dict: ['da', 'final'], model: ['da', 'biz', 'final'] };

function rowsOf(type: DocType, step: LineStep): ApprTransitionRow[] {
  const rows: ApprTransitionRow[] = [
    { type, step, act: 'approve', actor: 'line', next: 'next', why: false, selfWhy: true, failure: 'recheck_fail', effects: ['notify'], lastEffects: LAST[type] },
    { type, step, act: 'reject', actor: 'line', next: 'rejected', why: true, failure: 'deny', effects: CLOSE[type] },
  ];
  // 항목별 반려는 사전 문서만(모델 문서는 통째로 — 02-flows §4.2)
  if (type === 'dict') rows.push({ type, step, act: 'reject_items', actor: 'line', next: 'same', why: true, failure: 'deny', effects: ['reservations.release_items', 'dict.recheck_dependents', 'notify'] });
  rows.push(
    { type, step, act: 'withdraw', actor: 'requester', next: 'withdrawn', why: true, failure: 'deny', effects: CLOSE[type] },
    { type, step, act: 'recheck_fail', actor: 'line', next: 'same', why: false, failure: 'deny', effects: [] },
  );
  return rows;
}

/** 전체 전이표 — 여기 없는 조합은 NOT_ALLOWED. 업무 검토(biz) 행은 모델만(실행은 605) */
export const APPR_TRANSITIONS: readonly ApprTransitionRow[] = Object.freeze(
  (['dict', 'model'] as const).flatMap((type) => STEPS_OF[type].flatMap((step) => rowsOf(type, step))),
);

/** 전이 판정에 필요한 문서 — 판정용 ApprovalDoc + 리비전 + (사전) 항목 상태 */
export interface ApprFlowDoc extends ApprovalDoc {
  /** 문서 리비전 — 전이마다 +1(재검사 실패는 그대로) */
  rev: number;
  items?: ReadonlyArray<{ key: string; status: ApprItemStatus }>;
}

export interface ApprActInput {
  act: ApprAct;
  /** If-Match — 요청이 읽은 문서 rev */
  rev: number;
  /** 요청이 본 단계(있으면 지금 단계와 같아야 함) */
  step?: Step;
  why?: string;
  /** 항목별 반려 대상 항목 키 */
  items?: readonly string[];
}

export interface ApprHistory extends DocHistoryEntry {
  act: string;
  code: ApprAct;
  whoId: string;
  why?: string;
  items?: string[];
}

export type ApprTransitionResult =
  | {
      ok: true;
      act: ApprAct;
      from: Step;
      to: Step;
      /** 전이 뒤 결재선(자기 승인이면 final이 붙을 수 있다) */
      line: LineStep[];
      /** 전이 뒤 rev */
      rev: number;
      effects: ApprEffect[];
      hist: ApprHistory;
      /** 대리 처리면 원 담당자 */
      forId: string | null;
      /** 자기 문서 승인(신청자 = 처리자) */
      self: boolean;
      /** 모델 문서: 전이 뒤 모델 버전 상태(versionTransition 결과) */
      modelVersion?: ModelVersionState;
      /** 항목별 반려로 반려된 항목 */
      rejectedItems?: string[];
    }
  | { ok: false; reason: ApprDenyReason };

const no = (reason: ApprDenyReason): ApprTransitionResult => ({ ok: false, reason });

const reasonOk = (why: string | undefined): why is string => {
  const n = why?.trim().length ?? 0;
  return n >= APPR_REASON_MIN && n <= APPR_REASON_MAX;
};

/**
 * 자기 승인(신청자 = DA)할 때 신청자가 아닌 최종 승인자가 끝까지 있는가 (29 R-02 · 15-rbac 69줄 · 목업 approvals.html 902줄).
 * DA 승인 이력(me)을 넣은 뒤 결재선(최종 단계 부착)에서 업무 검토자(있으면 — 신청자 아님) → 최종 승인자(신청자 · 그 업무 검토자 아님) 조합을 찾는다.
 * false면 apprTransition은 NOT_ACTOR(403 FORBIDDEN) — BE는 이 함수로 목업 문구
 * ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요’를 고른다.
 */
export function selfApprovalHasFinal(ctx: RulesCtx, doc: ApprovalDoc, me: Actor): boolean {
  const line0 = doc.line ?? ['da', 'final'];
  const line: LineStep[] = line0.includes('final') ? [...line0] : [...line0, 'final'];
  const h1: DocHistoryEntry[] = [...(doc.hist ?? []), { step: 'da', act: 'DA 승인', whoId: me.id }];
  const bizs: Array<Actor | null> = line0.includes('biz')
    ? approversFor(ctx, { ...doc, line, step: 'biz', hist: h1 }, 'biz').filter((u) => u.id !== me.id)
    : [null];
  return bizs.some((b) =>
    approversFor(ctx, { ...doc, line, hist: [...h1, ...(b ? [{ step: 'biz' as const, act: '업무 검토 승인', whoId: b.id }] : [])] }, 'final').some(
      (u) => u.id !== me.id && (!b || u.id !== b.id),
    ),
  );
}

/**
 * 결재 행위 판정. 순서: ① rev 어긋남 STALE_REVISION → ② 끝난 문서 FINISHED → ③ 본 단계 다름 STEP_MISMATCH → ④ 전이표에 없음 NOT_ALLOWED
 * → ⑤ 행위자(회수 = 신청자 NOT_REQUESTER · 그 밖 = canUserAct NOT_ACTOR · 자기 승인은 신청자 아닌 최종 승인자 필수 selfApprovalHasFinal NOT_ACTOR)
 * → ⑥ 사유 REASON_REQUIRED(반려 · 항목별 반려 · 회수 · 자기 승인 — 공백만이면 빈 사유) → ⑦ 항목 ITEMS_REQUIRED · ITEMS_UNKNOWN.
 * rev를 먼저 보는 이유: 경합에서 진 요청에는 ‘다시 읽으세요’가 맞는 답이다(권한 · 상태는 새 rev 기준으로 다시 판정).
 */
export function apprTransition(ctx: RulesCtx, doc: ApprFlowDoc, input: ApprActInput, actor: Actor): ApprTransitionResult {
  if (input.rev !== doc.rev) return no('STALE_REVISION');
  if (!inReview(doc)) return no('FINISHED');
  if (input.step !== undefined && input.step !== doc.step) return no('STEP_MISMATCH');
  const step = doc.step as LineStep;
  const row = APPR_TRANSITIONS.find((t) => t.type === doc.type && t.step === step && t.act === input.act);
  if (!row) return no('NOT_ALLOWED');

  let forId: string | null = null;
  if (row.actor === 'requester') {
    if (actor.id !== doc.req || actor.status === 'stopped' || expired(actor, ctx.today)) return no('NOT_REQUESTER');
  } else {
    if (!canUserAct(ctx, actor, doc, step)) return no('NOT_ACTOR');
    forId = actingFor(ctx, actor, doc, step)?.id ?? null;
  }
  const self = row.actor === 'line' && actor.id === doc.req;
  if (self && input.act === 'approve' && !selfApprovalHasFinal(ctx, doc, actor)) return no('NOT_ACTOR');
  if ((row.why || (self && row.selfWhy)) && !reasonOk(input.why)) return no('REASON_REQUIRED');

  let rejectedItems: string[] | undefined;
  if (input.act === 'reject_items') {
    const keys = [...new Set(input.items ?? [])];
    if (!keys.length) return no('ITEMS_REQUIRED');
    const pending = new Set((doc.items ?? []).filter((x) => x.status === 'pending').map((x) => x.key));
    if (keys.some((k) => !pending.has(k))) return no('ITEMS_UNKNOWN');
    rejectedItems = keys;
  }

  let line: LineStep[] = [...(doc.line ?? ['da', 'final'])];
  let effects: ApprEffect[] = [...row.effects];
  let to: Step;
  switch (row.next) {
    case 'next': {
      // 자기 승인 → 최종 단계 자동 부착(독립 최종 승인자 필수 — 29 R-02, 설계 §5.2)
      if (self && step === 'da' && !line.includes('final')) {
        line = [...line, 'final'];
        effects = ['line.attach_final', ...effects];
      }
      to = nextStep({ ...doc, line });
      if (to === 'done') effects = [...(row.lastEffects ?? row.effects)];
      break;
    }
    case 'same':
      to = step;
      // 남은 항목이 없으면 문서 반려(사유 = 항목별 반려 사유)
      if (rejectedItems && (doc.items ?? []).every((x) => x.status !== 'pending' || rejectedItems!.includes(x.key))) {
        to = 'rejected';
        effects = [...CLOSE[doc.type]];
      }
      break;
    default:
      to = row.next;
  }

  let modelVersion: ModelVersionState | undefined;
  if (doc.type === 'model' && (to === 'rejected' || to === 'withdrawn' || to === 'done')) {
    const v = versionTransition('review', to === 'done' ? 'confirm' : to === 'rejected' ? 'reject' : 'withdraw');
    if (v.ok) modelVersion = v.to;
  }

  const why = input.why?.trim();
  const hist: ApprHistory = {
    step,
    act: apprActLabel(step, input.act),
    code: input.act,
    whoId: actor.id,
    ...(forId ? { forId } : {}),
    ...(self ? { self: true } : {}),
    ...(why ? { why } : {}),
    ...(rejectedItems ? { items: rejectedItems } : {}),
  };
  return {
    ok: true,
    act: input.act,
    from: step,
    to,
    line,
    rev: input.act === 'recheck_fail' ? doc.rev : doc.rev + 1,
    effects,
    hist,
    forId,
    self,
    ...(modelVersion ? { modelVersion } : {}),
    ...(rejectedItems ? { rejectedItems } : {}),
  };
}
