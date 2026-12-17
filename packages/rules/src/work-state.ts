import {
  WORK_CHIP_NAME, WORK_NAME, WORK_REVIEW_STEP_NAME,
  type ModelVersionState, type WorkLabelSt, type WorkReviewStep, type WorkSetDenyReason, type WorkSetSt, type WorkSt, type WorkState,
} from '@neodb/domain';

/**
 * 작성 상태(FB-3) 판정 — T-P2-G6F12. 목업 app.js 703 ~ 719(workState · workLabel · workSet · workTouch)를 순수 함수로 옮겼다.
 * 입력은 모두 인자로 받는다(DB · DOM 없음): 기록(model_versions work_* — 없으면 null) · 잠금(버전 상태) · 엔터티 수.
 * FE(모델 머리 배지 · #work-done · 시스템 홈 영역 표 · 상태 칩)와 BE(PUT …/work · 저장 때 자동 기록)가 같은 함수를 쓴다.
 */

/** 잠금 — 목업 modelLock. state = 버전 상태, ver = 그 버전, step = 결재 중 단계(review일 때), docDay = 결재 문서 신청일(YYYY-MM-DD — 자동 완료일) */
export interface WorkLock {
  state: ModelVersionState;
  ver: number;
  step?: WorkReviewStep | null;
  docDay?: string | null;
}

/** 지금 상태(목업 workState 반환값) — auto = 직접 표시하지 않았는데 잠금 때문에 작업 완료로 보임, seed = 기록 없이 엔터티가 있어 작업 중으로 추정 */
export interface WorkView {
  st: WorkSt;
  lock: ModelVersionState;
  /** 이 버전 기록의 rev(없으면 0) — PUT expectRev에 그대로 쓴다 */
  rev: number;
  startAt: string;
  doneAt?: string;
  by?: string;
  auto?: boolean;
  seed?: boolean;
}

/** 이 버전의 기록만 쓴다(목업 m.work.ver === m.ver) */
const own = (work: WorkState | null | undefined, ver: number): WorkState | null => (work && work.ver === ver ? work : null);

/** 이 버전 기록의 rev — 기록 없음 · 다른 버전 기록이면 0 */
export const workRevOf = (work: WorkState | null | undefined, ver: number): number => own(work, ver)?.rev ?? 0;

/** 화면이 본 rev(expectRev)가 지금과 다른가 — 다르면 409 CONFLICT_STALE_REVISION(다른 곳에서 작성 상태가 바뀜, F3-06 · F3-07) */
export const isWorkStale = (work: WorkState | null | undefined, ver: number, expectRev: number): boolean => workRevOf(work, ver) !== expectRev;

/**
 * 지금 작성 상태(app.js 703 ~ 709) — ents = 이 버전의 살아 있는 엔터티 수(참조 · 지운 것 제외).
 * ① 잠금(결재 중 · 확정)이 우선: 항상 작업 완료(완료일 = 직접 표시한 날, 아니면 신청일). ② 기록이 작업 중 · 작업 완료면 그대로.
 * ③ 기록 없음(또는 todo): 엔터티가 있으면(가져오기 · 시드) 작업 중, 없으면 작업 전.
 */
export function workStateOf(work: WorkState | null | undefined, lock: WorkLock, ents: number): WorkView {
  const w = own(work, lock.ver);
  const rev = w?.rev ?? 0;
  if (lock.state !== 'edit') {
    const marked = w?.st === 'done';
    return {
      st: 'done', lock: lock.state, rev, auto: !marked, startAt: w?.startAt ?? '', doneAt: (marked && w?.doneAt) || lock.docDay || '',
      ...(w?.by !== undefined ? { by: w.by } : {}),
    };
  }
  if (w && (w.st === 'done' || w.st === 'doing')) {
    return {
      st: w.st, lock: 'edit', rev, startAt: w.startAt ?? '',
      ...(w.doneAt !== undefined ? { doneAt: w.doneAt } : {}), ...(w.by !== undefined ? { by: w.by } : {}),
    };
  }
  return { st: ents > 0 ? 'doing' : 'todo', lock: 'edit', rev, startAt: '', seed: ents > 0 };
}

/** 배지 색(목업 cls: review b-info · confirmed b-success · done b-violet · doing 없음 · todo b-warning) */
export type WorkTone = 'info' | 'success' | 'violet' | 'warning' | 'none';

export interface WorkLabel {
  /** 상태 칩 · data-ws 값 */
  st: WorkLabelSt;
  text: string;
  tone: WorkTone;
}

/** 한 배지로 합친 이름(app.js 712 ~ 715): 검토 중(단계) · 확정 v<n> · 작업 완료 · 결재 전 · 작업 중 · 작업 전 */
export function workLabel(work: WorkState | null | undefined, lock: WorkLock, ents: number): WorkLabel {
  if (lock.state === 'review') return { st: 'review', text: `${WORK_CHIP_NAME.review}(${lock.step ? WORK_REVIEW_STEP_NAME[lock.step] : ''})`, tone: 'info' };
  if (lock.state === 'confirmed') return { st: 'confirmed', text: `${WORK_CHIP_NAME.confirmed} v${lock.ver}`, tone: 'success' };
  const { st } = workStateOf(work, lock, ents);
  if (st === 'done') return { st, text: WORK_CHIP_NAME.done, tone: 'violet' };
  return st === 'doing' ? { st, text: WORK_NAME.doing, tone: 'none' } : { st, text: WORK_NAME.todo, tone: 'warning' };
}

export type CanSetWork = { ok: true } | { ok: false; reason: WorkSetDenyReason };

/** 작성 상태를 바꿀 수 있는가(app.js 716 F3-01) — 삭제 · 보관(사용 중지)된 영역, 결재 중 · 확정 버전은 바꾸지 않는다 */
export function canSetWork(lock: ModelVersionState, archived: boolean, deleted: boolean): CanSetWork {
  if (deleted) return { ok: false, reason: 'deleted' };
  if (archived) return { ok: false, reason: 'archived' };
  return lock === 'edit' ? { ok: true } : { ok: false, reason: lock };
}

/** 기록할 때의 값 — ver = 지금 작업 버전, now = ISO 시각, by = 실행자 id */
export interface WorkSetCtx {
  ver: number;
  now: string;
  by: string;
}

/**
 * 다음 기록(app.js 716 ~ 718 workSet) — rev + 1, 시작일은 처음 한 번, 작업 완료면 doneAt · by, 풀면 둘을 지운다.
 * 다른 버전 기록은 이어받지 않는다(rev 1부터). 부르기 전에 canSetWork · isWorkStale을 본다.
 */
export function nextWork(prev: WorkState | null | undefined, st: WorkSetSt, ctx: WorkSetCtx): WorkState {
  const w0 = own(prev, ctx.ver);
  const base: WorkState = { ver: ctx.ver, st, rev: (w0?.rev ?? 0) + 1, startAt: w0?.startAt ?? ctx.now };
  return st === 'done' ? { ...base, doneAt: notBefore(ctx.now, base.startAt), by: ctx.by } : base;
}

/** F-1145: 완료일 ≥ 시작일(model_versions_work_ck) — 시작일을 쓴 프로세스(collab · api)와 시계가 어긋나 지금이 시작일보다 앞서면 시작일로 맞춘다. 시각으로 비교(꼴이 달라도) */
function notBefore(now: string, startAt: string | undefined): string {
  if (!startAt) return now;
  const n = Date.parse(now), s = Date.parse(startAt);
  return Number.isFinite(n) && Number.isFinite(s) && n < s ? startAt : now;
}

/**
 * 저장이 끝날 때(app.js 719 workTouch → 716 workSet, F3-04) — 기록이 없으면 작업 중 + 시작일. 기록할 것이 없으면 null.
 * 목업 workSet과 같이 보관(off) · 삭제 · 잠긴 영역은 기록하지 않는다(F3-01 — canSetWork 판정 그대로).
 */
export function workTouch(prev: WorkState | null | undefined, target: WorkSetTarget, ctx: WorkSetCtx): WorkState | null {
  if (!canSetWork(target.state, target.archived, target.deleted).ok || own(prev, ctx.ver)) return null;
  return nextWork(prev, 'doing', ctx);
}

/** PUT …/work 판정 입력 — 버전 상태 + 영역의 보관(off) · 삭제(deleted_at) */
export interface WorkSetTarget {
  state: ModelVersionState;
  archived: boolean;
  deleted: boolean;
}

/**
 * PUT …/work 한 번의 결과 — BE는 버전 행을 잠근 뒤 이 함수 하나로 판정한다.
 * - deny: 잠김 · 보관 · 삭제(canSetWork) — review는 409 LOCK_HELD, confirmed · archived는 409 CONFLICT_STATE, deleted는 404
 * - stale: expectRev가 지금과 다름 — 409 CONFLICT_STALE_REVISION detail.work = 지금 기록
 * - same: 이미 그 상태(두 번 누름 · 재시도) — 200 지금 기록 그대로, rev · 감사 · 알림 없음
 * - set: 기록한다(nextWork) — 같은 트랜잭션에 감사(WORK_AUDIT_ACTS)
 */
export type WorkSetPlan =
  | { kind: 'deny'; reason: WorkSetDenyReason }
  | { kind: 'stale'; work: WorkState | null }
  | { kind: 'same'; work: WorkState }
  | { kind: 'set'; work: WorkState };

export function planWorkSet(prev: WorkState | null | undefined, target: WorkSetTarget, req: { st: WorkSetSt; expectRev: number }, ctx: WorkSetCtx): WorkSetPlan {
  const can = canSetWork(target.state, target.archived, target.deleted);
  if (!can.ok) return { kind: 'deny', reason: can.reason };
  const cur = own(prev, ctx.ver);
  if (isWorkStale(prev, ctx.ver, req.expectRev)) return { kind: 'stale', work: cur };
  if (cur && cur.st === req.st) return { kind: 'same', work: cur };
  return { kind: 'set', work: nextWork(prev, req.st, ctx) };
}
