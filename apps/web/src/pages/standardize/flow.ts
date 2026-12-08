/**
 * 적용 순서(목업 standardize.html 432 ~ 465줄을 서버 경로로 — D-055 ①, 설계 §13.1 316줄 동료 편집 보호):
 * ① 용어 신청 행이 있으면 approvalsCreate 한 번(같은 이름 + 약어는 한 번 · U-13) — 받은 문서 id는 이 창 동안 기억해 다시 신청하지 않는다
 * ② 신청 행을 wait_term(+ docId)으로 바꿔 다시 미리보기 ③ 첫 미리보기의 was와 비교 — 새로 바뀐 대상이 있으면 멈추고 재검토(확인 해제)
 * ④ stdAlignApply(basis · was = 최신 미리보기) — 같은 시도(같은 기준 · 같은 행)는 같은 Idempotency-Key(결과 불명 복구)
 * ⑤ 409 ALIGN_BASIS_CHANGED → 화면이 다시 미리보기 · 적용 0건 + 서버 재검토 → 재검토 표시.
 * 역할 · 잠금 재확인은 서버가 한다(재미리보기 · 적용이 403 · 409로 답함) — 화면은 실패를 받아 알림 + 조회 전용으로 바꾼다.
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
  docId: string | null;
  requested: number;
  /** ‘지금 값으로 확인’한 대상 */
  confirmed: Set<string>;
  review: Map<string, ReviewEntry>;
  /** 시도 서명 → Idempotency-Key */
  keys: Map<string, string>;
}

export const newFlowState = (): FlowState => ({ docId: null, requested: 0, confirmed: new Set(), review: new Map(), keys: new Map() });

export type FlowOutcome =
  | { kind: 'done'; result: StdAlignResult; kept: number; confirmed: number; requested: number; docId: string | null }
  | { kind: 'review'; fresh: number; preview: StdAlignPreview }
  | { kind: 'nothing'; kept: number }
  | { kind: 'basis' }
  | { kind: 'blank'; n: number }
  | { kind: 'fail'; stage: 'request' | 'preview' | 'apply'; status: number; error: Extract<PortResult<unknown>, { ok: false }>['error']; retry: boolean };

const sigOf = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, (x as Record<string, unknown>)[k]])) : x));

/** 미리보기의 사라진 대상(review · skip gone)을 재검토에 올린다 */
export function seedReview(st: FlowState, p: StdAlignPreview): void {
  for (const r of p.review) if (r.why === 'gone') st.review.set(r.itemId, { itemId: r.itemId, kind: r.kind, why: 'gone', sig: 'gone' });
  for (const c of p.changes) if (c.skip === 'gone') st.review.set(c.itemId, { itemId: c.itemId, kind: c.kind, why: 'gone', sig: 'gone' });
}

const included = (st: FlowState, id: string): boolean => {
  const e = st.review.get(id);
  return !e || (e.why === 'changed' && st.confirmed.has(id));
};

export async function runApply(
  deps: FlowDeps,
  st: FlowState,
  input: { picks: StdAlignPick[]; first: StdAlignPreview; reqWhy: string; title: string; basket: string; newKey: () => string },
): Promise<FlowOutcome> {
  // ① 용어 신청
  const reqs = input.picks.filter((p) => isRequest(p.action));
  if (reqs.length && !st.docId) {
    const { items, blank } = termRequestItems(reqs.map((p) => ({ name: p.proposal?.name ?? '', phys: p.proposal?.phys ?? '', domainId: p.proposal?.domainId ?? null })));
    if (blank) return { kind: 'blank', n: blank };
    const body: ApprovalCreate = { type: 'dict', basket: input.basket, title: input.title, why: input.reqWhy.trim(), items };
    const sig = `req:${sigOf(body)}`;
    const key = st.keys.get(sig) ?? input.newKey();
    st.keys.set(sig, key);
    const r = await deps.request(body, key);
    if (!r.ok) return { kind: 'fail', stage: 'request', status: r.status, error: r.error, retry: r.status === 0 || r.status >= 500 };
    st.docId = r.data.id;
    st.requested = items.length;
  }
  // ② 다시 미리보기
  const picks = input.picks.map((p): StdAlignPick => (isRequest(p.action) ? { itemId: p.itemId, kind: p.kind, action: 'wait_term', docId: st.docId ?? '', ...(p.proposal ? { proposal: p.proposal } : {}) } : p));
  const pr = await deps.preview(picks);
  if (!pr.ok) return { kind: 'fail', stage: 'preview', status: pr.status, error: pr.error, retry: pr.status === 0 || pr.status >= 500 };
  const pv = pr.data;
  // ③ 첫 미리보기와 비교
  seedReview(st, pv);
  const firstBy = new Map(input.first.changes.map((c) => [c.itemId, c]));
  let fresh = 0;
  for (const c of pv.changes) {
    if (c.skip === 'gone') continue;
    const f = firstBy.get(c.itemId);
    const d = f ? wasDiff(f.was, c.was) : null;
    if (!d) continue;
    const sig = sigOf(d);
    const e = st.review.get(c.itemId);
    if (!e || e.sig !== sig) {
      st.review.set(c.itemId, { itemId: c.itemId, kind: c.kind, why: 'changed', fields: d, sig });
      st.confirmed.delete(c.itemId);
      fresh++;
    }
  }
  if (fresh) return { kind: 'review', fresh, preview: pv };
  // ④ 적용
  const byId = new Map(picks.map((p) => [p.itemId, p]));
  const go = pv.changes.filter((c) => !c.skip && included(st, c.itemId));
  const kept = picks.length - go.length;
  if (!go.length) return { kind: 'nothing', kept };
  const applyPicks: StdAlignApplyPick[] = go.map((c) => ({ ...byId.get(c.itemId)!, was: c.was }));
  const sig = sigOf({ basis: pv.basis, picks: applyPicks });
  const key = st.keys.get(sig) ?? input.newKey();
  st.keys.set(sig, key);
  const r = await deps.apply(pv.basis, applyPicks, key);
  if (!r.ok) {
    if (r.status === 409 && r.error.code === 'ALIGN_BASIS_CHANGED') return { kind: 'basis' };
    return { kind: 'fail', stage: 'apply', status: r.status, error: r.error, retry: r.status === 0 || r.status >= 500 };
  }
  const res = r.data;
  if (!res.applied && res.review.length) {
    for (const x of res.review) {
      st.review.set(x.itemId, x.why === 'gone' ? { itemId: x.itemId, kind: x.kind, why: 'gone', sig: 'gone' } : { itemId: x.itemId, kind: x.kind, why: 'changed', ...(x.fields ? { fields: x.fields } : {}), sig: sigOf(x.fields ?? {}) });
      st.confirmed.delete(x.itemId);
    }
    return { kind: 'review', fresh: res.review.length, preview: pv };
  }
  const confirmed = go.filter((c) => st.review.get(c.itemId)?.why === 'changed').length;
  return { kind: 'done', result: res, kept: kept + res.review.length, confirmed, requested: st.requested, docId: st.docId };
}
