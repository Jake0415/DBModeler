/**
 * 적용 순서(목업 standardize.html 432 ~ 465줄을 서버 경로로 — D-055 ①, 설계 §13.1 316줄 동료 편집 보호):
 * ⓪ 용어 신청 행의 필수값 검사(이름 · 약어, 속성 용어는 도메인 — TP2504-02) — 비면 아무것도 보내지 않는다
 * ① 신청 행이 있으면 먼저 최신 미리보기 → 첫 미리보기 was와 비교: 바뀐 대상이 있으면 신청하지 않고 멈춤(재검토), 사라진 · 확인 안 한 행은 신청에서 뺀다(TP2504-03)
 * ② 남은 신청 행만 approvalsCreate 한 번(종류 · 이름 · 약어가 같으면 한 번 · U-13) — 행 ↔ 문서 id 대응을 이 창 동안 기억해 다시 신청하지 않는다
 * ③ 신청 행을 wait_term(+ 그 행의 docId)으로 바꿔 다시 미리보기 → 다시 비교
 * ④ stdAlignApply(basis · was = 최신 미리보기). 결과 불명(네트워크 · 5xx · 처리 중 멱등 충돌)이면 보낸 본문 + 키를 보관했다가 다음 시도에서 그대로 다시 보낸다(TP2504-04)
 * ⑤ 409 ALIGN_BASIS_CHANGED → 화면이 다시 미리보기하고 rebase로 바뀐 필드만 다시 확인받는다(TP2504-05) · 적용 0건 + 서버 재검토 → 재검토 표시.
 * 역할 · 잠금 재확인은 서버가 한다(미리보기 · 적용이 403 · 409로 답함) — 화면은 실패를 받아 알림 + 조회 전용으로 바꾼다.
 */
import type { ApprovalCreate } from '@neodb/api-client';
import type { StdAlignItemKind, StdAlignValues } from '@neodb/domain';
import type { PortResult, StdAlignApplyPick, StdAlignPick, StdAlignPreview, StdAlignResult, JudgeBasis } from './port';
import { isRequest, termRequestItems, wasDiff } from './rules';

export interface FlowDeps {
  preview(picks: StdAlignPick[]): Promise<PortResult<StdAlignPreview>>;
  apply(basis: JudgeBasis, picks: StdAlignApplyPick[], key: string): Promise<PortResult<StdAlignResult>>;
  request(body: ApprovalCreate, key: string): Promise<PortResult<{ id: string }>>;
}

export type ReviewFields = Partial<Record<keyof StdAlignValues, { before: unknown; after: unknown }>>;
export interface ReviewEntry {
  itemId: string;
  kind: StdAlignItemKind;
  why: 'changed' | 'gone';
  fields?: ReviewFields;
  sig: string;
}

/** 한 적용 창 동안 이어지는 상태 */
export interface FlowState {
  /** 신청한 행 → 접수 문서 id */
  docs: Map<string, string>;
  /** 접수한 용어 신청 항목 수 */
  requested: number;
  /** ‘지금 값으로 확인’한 대상 */
  confirmed: Set<string>;
  review: Map<string, ReviewEntry>;
  /** 시도 서명 → Idempotency-Key */
  keys: Map<string, string>;
  /** 결과를 모르는 적용 — 다음 시도에서 이 본문 · 키 그대로 다시 보낸다 */
  pending: { basis: JudgeBasis; picks: StdAlignApplyPick[]; key: string; preview?: StdAlignPreview | null } | null;
}

export const newFlowState = (): FlowState => ({ docs: new Map(), requested: 0, confirmed: new Set(), review: new Map(), keys: new Map(), pending: null });

/** 접수 문서 id(여럿이면 쉼표) — 알림용 */
export const docIdsOf = (st: FlowState): string | null => (st.docs.size ? [...new Set(st.docs.values())].join(', ') : null);

type Fail = Extract<PortResult<unknown>, { ok: false }>;
export type FlowOutcome =
  | { kind: 'done'; result: StdAlignResult; kept: number; confirmed: number; requested: number; docId: string | null }
  | { kind: 'review'; fresh: number; preview: StdAlignPreview }
  /** 신청 전 최신 미리보기에서 새로 건너뛴(skip) 신청 행 — 신청하지 않고 멈춤(적용 창이 사유를 보인다 — TP2504-03) */
  | { kind: 'skip'; n: number; preview: StdAlignPreview }
  | { kind: 'nothing'; kept: number }
  | { kind: 'basis' }
  | { kind: 'invalid'; blank: number; noDom: string[] }
  | { kind: 'fail'; stage: 'request' | 'preview' | 'apply'; status: number; error: Fail['error']; retry: boolean };

const sigOf = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x));

/** 미리보기의 사라진 대상(review · skip gone)을 재검토에 올린다 */
export function seedReview(st: FlowState, p: StdAlignPreview): void {
  for (const r of p.review) if (r.why === 'gone') st.review.set(r.itemId, { itemId: r.itemId, kind: r.kind, why: 'gone', sig: 'gone' });
  for (const c of p.changes) if (c.skip === 'gone') st.review.set(c.itemId, { itemId: c.itemId, kind: c.kind, why: 'gone', sig: 'gone' });
}

/** base(첫 미리보기) 대비 next에서 바뀐 대상을 재검토에 올린다 — 같은 차이(같은 서명)면 확인 상태를 그대로 둔다. 새로 올린 수 */
function compare(st: FlowState, base: StdAlignPreview, next: StdAlignPreview): number {
  seedReview(st, next);
  const by = new Map(base.changes.map((c) => [c.itemId, c]));
  let fresh = 0;
  for (const c of next.changes) {
    if (c.skip === 'gone') continue;
    const f = by.get(c.itemId);
    const d = f ? wasDiff(f.was, c.was) : null;
    if (!d) continue;
    const e = st.review.get(c.itemId);
    // TP2504-05: 이미 올린 칸(아직 확인 안 했거나 확인한 칸)은 덮지 않고 합친다 — 같은 칸이면 처음 전 값 → 지금 값
    const prev = e?.why === 'changed' ? (e.fields ?? {}) : {};
    const merged: ReviewFields = { ...prev };
    for (const [k, v] of Object.entries(d) as Array<[keyof ReviewFields, { before: unknown; after: unknown }]>) merged[k] = prev[k] ? { before: prev[k]!.before, after: v.after } : v;
    const sig = sigOf(merged);
    if (!e || e.sig !== sig) {
      st.review.set(c.itemId, { itemId: c.itemId, kind: c.kind, why: 'changed', fields: merged, sig });
      st.confirmed.delete(c.itemId);
      fresh++;
    }
  }
  return fresh;
}

/**
 * 기준이 바뀐 뒤(409 ALIGN_BASIS_CHANGED) 새 미리보기 — 직전 기준(first) 대비 바뀐 필드만 다시 확인받는다.
 * 이미 확인한 대상은 차이가 그대로면 확인을 유지, 보관한 결과 불명 시도는 버린다(기준이 달라졌으므로). 새로 올린 수
 */
export function rebase(st: FlowState, first: StdAlignPreview, next: StdAlignPreview): number {
  st.pending = null;
  return compare(st, first, next);
}

const included = (st: FlowState, id: string): boolean => {
  const e = st.review.get(id);
  return !e || (e.why === 'changed' && st.confirmed.has(id));
};
const failOf = (stage: 'request' | 'preview' | 'apply', r: Fail): FlowOutcome => ({ kind: 'fail', stage, status: r.status, error: r.error, retry: r.status === 0 || r.status >= 500 });
const reqRow = (p: StdAlignPick) => ({ kind: p.kind, name: p.proposal?.name ?? '', phys: p.proposal?.phys ?? '', domainId: p.proposal?.domainId ?? null });
const inProgress = (r: Fail) => r.status === 409 && r.error.code === 'CONFLICT_DUPLICATE' && (r.error.detail as { reason?: unknown } | undefined)?.reason === 'idempotency_in_progress';

async function sendApply(deps: FlowDeps, st: FlowState, basis: JudgeBasis, picks: StdAlignApplyPick[], key: string, preview: StdAlignPreview | null): Promise<PortResult<StdAlignResult>> {
  st.pending = { basis, picks, key, preview };
  const r = await deps.apply(basis, picks, key);
  if (r.ok || !(r.status === 0 || r.status >= 500 || inProgress(r))) st.pending = null;
  return r;
}

function afterApply(st: FlowState, r: PortResult<StdAlignResult>, preview: StdAlignPreview | null, kept: number, confirmed: number): FlowOutcome {
  if (!r.ok) {
    if (r.status === 409 && r.error.code === 'ALIGN_BASIS_CHANGED') return { kind: 'basis' };
    return { ...failOf('apply', r), ...(inProgress(r) ? { retry: true } : {}) } as FlowOutcome;
  }
  const res = r.data;
  if (!res.applied && res.review.length && preview) {
    for (const x of res.review) {
      st.review.set(x.itemId, x.why === 'gone' ? { itemId: x.itemId, kind: x.kind, why: 'gone', sig: 'gone' } : { itemId: x.itemId, kind: x.kind, why: 'changed', ...(x.fields ? { fields: x.fields } : {}), sig: sigOf(x.fields ?? {}) });
      st.confirmed.delete(x.itemId);
    }
    return { kind: 'review', fresh: res.review.length, preview };
  }

  return { kind: 'done', result: res, kept: kept + res.review.length, confirmed, requested: st.requested, docId: docIdsOf(st) };
}

export async function runApply(
  deps: FlowDeps,
  st: FlowState,
  input: { picks: StdAlignPick[]; first: StdAlignPreview; reqWhy: string; title: string; basket: string; newKey: () => string },
): Promise<FlowOutcome> {
  // ④' 결과 불명 시도 — 그대로 다시 보낸다
  if (st.pending) {
    const p = st.pending;
    const r = await sendApply(deps, st, p.basis, p.picks, p.key, p.preview ?? null);
    const confirmed = p.picks.filter((x) => st.review.get(x.itemId)?.why === 'changed').length;
    // TP2504-R1-01: 재시도 응답이 적용 0건 + review여도 재검토로(보관한 미리보기로 창 유지)
    return afterApply(st, r, p.preview ?? input.first, input.picks.length - p.picks.length, confirmed);
  }
  // ⓪ 신청 필수값
  const reqs = input.picks.filter((p) => isRequest(p.action) && !st.docs.has(p.itemId));
  if (reqs.length) {
    const chk = termRequestItems(reqs.map(reqRow));
    if (chk.blank || chk.noDom.length) return { kind: 'invalid', blank: chk.blank, noDom: chk.noDom };
    // ① 신청 전 최신 미리보기로 대상 확인
    const pre = await deps.preview(input.picks);
    if (!pre.ok) return failOf('preview', pre);
    const fresh = compare(st, input.first, pre.data);
    if (fresh) return { kind: 'review', fresh, preview: pre.data };
    // TP2504-03: 최신 미리보기에서 건너뛴(skip — gone · not_allowed 등) 행은 모두 신청에서 뺀다. 새로 건너뛴 신청 행이 있으면 사유를 보이려고 멈춘다
    const skipped = new Set(pre.data.changes.filter((c) => c.skip).map((c) => c.itemId));
    const firstSkip = new Map(input.first.changes.map((c) => [c.itemId, c.skip] as const));
    const newSkip = reqs.filter((p) => { const c = pre.data.changes.find((x) => x.itemId === p.itemId); return !!c?.skip && c.skip !== 'gone' && firstSkip.get(p.itemId) !== c.skip; });
    if (newSkip.length) return { kind: 'skip', n: newSkip.length, preview: pre.data };
    const send = reqs.filter((p) => included(st, p.itemId) && !skipped.has(p.itemId));
    // ② 남은 신청 행만 접수
    if (send.length) {
      const { items } = termRequestItems(send.map(reqRow));
      const body: ApprovalCreate = { type: 'dict', basket: input.basket, title: input.title, why: input.reqWhy.trim(), items };
      const sig = `req:${sigOf(body)}`;
      const key = st.keys.get(sig) ?? input.newKey();
      st.keys.set(sig, key);
      const r = await deps.request(body, key);
      if (!r.ok) return failOf('request', r);
      for (const p of send) st.docs.set(p.itemId, r.data.id);
      st.requested += items.length;
    }
  }
  // ③ 신청 행 → wait_term(접수한 행만 — 신청하지 않은 신청 행은 이번 적용에서 뺀다)
  const picks = input.picks.flatMap((p): StdAlignPick[] => {
    if (!isRequest(p.action)) return [p];
    const doc = st.docs.get(p.itemId);
    return doc ? [{ itemId: p.itemId, kind: p.kind, action: 'wait_term', docId: doc, ...(p.proposal ? { proposal: p.proposal } : {}) }] : [];
  });
  if (!picks.length) return { kind: 'nothing', kept: input.picks.length };
  const pr = await deps.preview(picks);
  if (!pr.ok) return failOf('preview', pr);
  const pv = pr.data;
  const fresh = compare(st, input.first, pv);
  if (fresh) return { kind: 'review', fresh, preview: pv };
  // ④ 적용
  const byId = new Map(picks.map((p) => [p.itemId, p]));
  const go = pv.changes.filter((c) => !c.skip && included(st, c.itemId));
  const kept = input.picks.length - go.length;
  if (!go.length) return { kind: 'nothing', kept };
  const applyPicks: StdAlignApplyPick[] = go.map((c) => ({ ...byId.get(c.itemId)!, was: c.was }));
  const sig = sigOf({ basis: pv.basis, picks: applyPicks });
  const key = st.keys.get(sig) ?? input.newKey();
  st.keys.set(sig, key);
  const r = await sendApply(deps, st, pv.basis, applyPicks, key, pv);
  const confirmed = go.filter((c) => st.review.get(c.itemId)?.why === 'changed').length;
  return afterApply(st, r, pv, kept, confirmed);
}
