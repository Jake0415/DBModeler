// 적용 순서(목업 standardize.html 432 ~ 465줄을 서버 경로로 — D-055 ①): 용어 신청(approvalsCreate) → 받은 문서로 wait_term 재미리보기 →
// 첫 미리보기 was와 비교(달라지면 멈추고 재검토) → stdAlignApply(같은 시도 = 같은 키) · 409 ALIGN_BASIS_CHANGED · 적용 0건 재검토.
import { describe, expect, it } from 'vitest';
import type { ApprovalCreate } from '@neodb/api-client';
import { newFlowState, rebase, runApply, seedReview, type FlowDeps } from '../../src/pages/standardize/flow';
import type { StdAlignApplyPick, StdAlignPick, StdAlignPreview } from '../../src/pages/standardize/port';
import { BASIS, countsOf, ROWS } from './stdServer';

const ch = (itemId: string, action: StdAlignPick['action'], was: Record<string, unknown>, extra: Partial<StdAlignPreview['changes'][number]> = {}) =>
  ({ itemId, kind: 'attr', entityId: 'E1', action, fields: { s: { before: null, after: 'ok' } }, was, ...extra }) as StdAlignPreview['changes'][number];
const pv = (changes: StdAlignPreview['changes'], review: StdAlignPreview['review'] = []): StdAlignPreview => ({
  basis: BASIS,
  changes,
  summary: { modelChanges: changes.length, dictRequests: 0, candidates: 0, left: 1, physChanges: 0 },
  review,
});
const ok = <T,>(data: T, status = 200) => ({ ok: true as const, status, data });
const fail = (status: number, code: string, detail?: unknown) => ({ ok: false as const, status, error: { code, message: code, ...(detail ? { detail } : {}) } as never });

function deps(o: { previews: Array<StdAlignPreview | ReturnType<typeof fail>>; applies?: Array<ReturnType<typeof fail> | ReturnType<typeof ok>>; requests?: Array<ReturnType<typeof fail> | ReturnType<typeof ok>> }) {
  const log = { preview: [] as StdAlignPick[][], apply: [] as Array<{ picks: StdAlignApplyPick[]; key: string }>, request: [] as Array<{ body: ApprovalCreate; key: string }> };
  const d: FlowDeps = {
    preview: async (picks) => {
      log.preview.push(picks);
      const r = o.previews.shift()!;
      return 'ok' in r ? r : ok(r);
    },
    apply: async (_b, picks, key) => {
      log.apply.push({ picks, key });
      return (o.applies?.shift() ?? ok({ changeBatchId: 'cb', seqFrom: 1, seqTo: 1, applied: picks.length, review: [], counts: countsOf(ROWS) })) as never;
    },
    request: async (body, key) => {
      log.request.push({ body, key });
      return (o.requests?.shift() ?? ok({ id: 'REQ-9' }, 201)) as never;
    },
  };
  return { d, log };
}
let n = 0;
const base = { reqWhy: '표준 맞추기', title: '표준 맞추기 용어 신청', basket: 'std:a1:v4', newKey: () => `k${++n}` };

describe('적용 순서', () => {
  it('[UIR-05][ST-R07][BH-standardize-042] 신청 없으면 재미리보기 → 같은 was면 그대로 적용 · was는 최신 미리보기 값', async () => {
    const first = pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NUM' })]);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NUM' })])] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', action: 'apply_term' }], first });
    expect(out.kind).toBe('done');
    expect(log.request).toHaveLength(0);
    expect(log.apply[0]!.picks).toEqual([{ itemId: 'at1', kind: 'attr', action: 'apply_term', was: { name: '고객번호', phys: 'CUST_NUM' } }]);
  });

  it('[BH-standardize-042][BH-standardize-044] 용어 신청 → 같은 이름+약어 한 번(U-13) → wait_term + docId 재미리보기 → 적용, 결과에 신청 수 · 문서', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'at9', kind: 'attr', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } },
      { itemId: 'at10', kind: 'attr', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } },
    ];
    const req = () => pv([ch('E2', 'request_term', { name: '배송기본' }), ch('at9', 'request_term', { name: '배송번호', s: 'comb' }), ch('at10', 'request_term', { name: '배송번호', s: 'comb' })]);
    const first = req();
    const wait = pv([ch('E2', 'wait_term', { name: '배송기본', phys: '' }), ch('at9', 'wait_term', { name: '배송번호', s: 'comb' }), ch('at10', 'wait_term', { name: '배송번호', s: 'comb' })]);
    const { d, log } = deps({ previews: [req(), wait] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks, first });
    expect(log.request).toHaveLength(1);
    expect(log.request[0]!.body).toMatchObject({ type: 'dict', why: '표준 맞추기', title: '표준 맞추기 용어 신청', basket: 'std:a1:v4' });
    // TP2504-02: 테이블명 = entity-term, 속성 = term(도메인 포함) · U-13 같은 종류 · 이름 · 약어는 한 번
    expect(log.request[0]!.body.items).toEqual([
      { key: 't1', kind: 'entity-term', op: 'add', name: '배송기본', abbr: 'DLV_M' },
      { key: 't2', kind: 'term', op: 'add', name: '배송번호', abbr: 'DLV_NO', dom: 'D-1' },
    ]);
    expect(log.preview[0]!.map((p) => p.action)).toEqual(['request_term', 'request_term', 'request_term']);
    expect(log.preview[1]!.map((p) => [p.action, p.docId])).toEqual([
      ['wait_term', 'REQ-9'],
      ['wait_term', 'REQ-9'],
      ['wait_term', 'REQ-9'],
    ]);
    expect([...st.docs]).toEqual([['E2', 'REQ-9'], ['at9', 'REQ-9'], ['at10', 'REQ-9']]);
    expect(out).toMatchObject({ kind: 'done', requested: 2, docId: 'REQ-9' });
  });

  it('[BH-standardize-044] 신청 충돌(409) → 멈춤 · 재미리보기 · 적용 없음', async () => {
    const first = pv([ch('E2', 'request_term', { name: 'A' })]);
    const { d, log } = deps({ previews: [pv([ch('E2', 'request_term', { name: 'A' })])], requests: [fail(409, 'CONFLICT_DUPLICATE')] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: 'A', phys: 'B' } }], first });
    expect(out).toMatchObject({ kind: 'fail', stage: 'request', status: 409 });
    expect(log.preview).toHaveLength(1);
    expect(log.apply).toHaveLength(0);
  });

  it('[BH-standardize-042] 이름 · 약어 빈 신청 → 올리지 않음(blank)', async () => {
    const { d, log } = deps({ previews: [] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '—', phys: '' } }], first: pv([]) });
    expect(out).toEqual({ kind: 'invalid', blank: 1, noDom: [] });
    expect(log.request).toHaveLength(0);
  });

  it('[BH-standardize-065][BH-standardize-066] was가 달라지면 멈추고 재검토 — 확인(지금 값으로)하면 새 was로 포함, 신청은 다시 하지 않음', async () => {
    const first = pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NUM' }), ch('at2', 'apply_term', { name: '고객명', phys: 'CUST_NM' })]);
    const moved = () => pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NO2' }), ch('at2', 'apply_term', { name: '고객명', phys: 'CUST_NM' })]);
    const { d, log } = deps({ previews: [moved(), moved(), moved()] });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, action: 'apply_term' as const }, { itemId: 'at2', kind: 'attr' as const, action: 'apply_term' as const }], first };
    const r1 = await runApply(d, st, input);
    expect(r1).toMatchObject({ kind: 'review', fresh: 1 });
    expect(st.review.get('at1')).toMatchObject({ why: 'changed', fields: { phys: { before: 'CUST_NUM', after: 'CUST_NO2' } } });
    expect(log.apply).toHaveLength(0);
    // 확인하지 않으면 바뀐 대상은 빼고 나머지만 적용
    const r2 = await runApply(d, st, input);
    expect(r2).toMatchObject({ kind: 'done', kept: 1, confirmed: 0 });
    expect(log.apply[0]!.picks.map((p) => p.itemId)).toEqual(['at2']);
    // 확인하면 지금 값(was)으로 포함
    st.confirmed.add('at1');
    const r3 = await runApply(d, st, input);
    expect(r3).toMatchObject({ kind: 'done', kept: 0, confirmed: 1 });
    expect(log.apply[1]!.picks[0]).toMatchObject({ itemId: 'at1', was: { phys: 'CUST_NO2' } });
  });

  it('[BH-standardize-065] 사라진 대상(gone)은 확인할 수 없고 재검토로 남김 — 모두 빠지면 적용하지 않음(nothing)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' }, { skip: 'gone' })], [{ itemId: 'at1', kind: 'attr', why: 'gone' }]);
    const st = newFlowState();
    seedReview(st, first);
    expect(st.review.get('at1')?.why).toBe('gone');
    st.confirmed.add('at1');
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' }, { skip: 'gone' })], [{ itemId: 'at1', kind: 'attr', why: 'gone' }])] });
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', action: 'apply_term' }], first });
    expect(out).toEqual({ kind: 'nothing', kept: 1 });
    expect(log.apply).toHaveLength(0);
  });

  it('[ST-R07] 결과 불명(네트워크 · 5xx) 다시 시도 = 같은 Idempotency-Key, 신청은 한 번만', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' })]);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' })]), pv([ch('at1', 'apply_term', { name: 'a' })])], applies: [fail(0, 'SERVER_INTERNAL')] });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, action: 'apply_term' as const }], first };
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'fail', stage: 'apply', retry: true });
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'done' });
    expect(log.apply[0]!.key).toBe(log.apply[1]!.key);
    // TP2504-04: 미리보기부터 다시 하지 않고 보낸 본문 그대로
    expect(log.preview).toHaveLength(1);
    expect(log.apply[1]!.picks).toEqual(log.apply[0]!.picks);
  });

  it('[ST-R07] 409 ALIGN_BASIS_CHANGED → basis(화면이 다시 미리보기)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' })]);
    const { d } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' })])], applies: [fail(409, 'ALIGN_BASIS_CHANGED', { changed: ['dict'], basis: BASIS })] });
    expect(await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at1', kind: 'attr', action: 'apply_term' }], first })).toEqual({ kind: 'basis' });
  });

  it('[BH-standardize-065] 적용 0건 + 서버 재검토 → review(그 필드로 표시)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })]);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })])],
      applies: [ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } } }], counts: countsOf(ROWS) })],
    });
    const st = newFlowState();
    expect(await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', action: 'apply_term' }], first })).toMatchObject({ kind: 'review', fresh: 1 });
    expect(st.review.get('at1')?.fields).toEqual({ phys: { before: 'X', after: 'Y' } });
  });

  it('[BH-standardize-043] 재미리보기가 409 LOCK_HELD → fail(preview) — 적용 없음', async () => {
    const { d, log } = deps({ previews: [fail(409, 'LOCK_HELD')] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at1', kind: 'attr', action: 'apply_term' }], first: pv([]) });
    expect(out).toMatchObject({ kind: 'fail', stage: 'preview', status: 409 });
    expect(log.apply).toHaveLength(0);
  });
});

describe('수정 1(TP2504-02 ~ 05)', () => {
  it('[TP2504-02][BH-standardize-042] 속성 용어 신청에 도메인이 없으면 제출 막음 + 이름', async () => {
    const { d, log } = deps({ previews: [] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at4', kind: 'attr', action: 'request_term', proposal: { name: '고객메모', phys: 'CUST_MEMO' } }], first: pv([]) });
    expect(out).toEqual({ kind: 'invalid', blank: 0, noDom: ['고객메모'] });
    expect(log.request).toHaveLength(0);
    expect(log.preview).toHaveLength(0);
  });
  it('[TP2504-03][BH-standardize-065] 신청 전 최신 미리보기에서 사라진 행은 신청에 넣지 않음 · 나머지만 접수 + 행 ↔ 문서 대응', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'E3', kind: 'entity', action: 'request_term', proposal: { name: '주문기본', phys: 'ORD_M' } },
    ];
    const first = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' })]);
    const pre = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' }, { skip: 'gone' })], [{ itemId: 'E3', kind: 'entity', why: 'gone' }]);
    const post = pv([ch('E2', 'wait_term', { name: '배송기본' })]);
    const { d, log } = deps({ previews: [pre, post] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks, first });
    expect(log.request[0]!.body.items.map((i) => i.name)).toEqual(['배송기본']);
    expect(log.preview[1]!.map((p) => p.itemId)).toEqual(['E2']);
    expect([...st.docs]).toEqual([['E2', 'REQ-9']]);
    expect(out).toMatchObject({ kind: 'done', kept: 1, requested: 1 });
  });
  it('[TP2504-03][BH-standardize-066] 신청 전 최신 미리보기에서 바뀐 행이 있으면 신청하지 않고 멈춤(재검토)', async () => {
    const picks: StdAlignPick[] = [{ itemId: 'at9', kind: 'attr', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } }];
    const first = pv([ch('at9', 'request_term', { name: '배송번호', s: 'comb' })]);
    const { d, log } = deps({ previews: [pv([ch('at9', 'request_term', { name: '배송번호2', s: 'comb' })])] });
    const out = await runApply(d, newFlowState(), { ...base, picks, first });
    expect(out).toMatchObject({ kind: 'review', fresh: 1 });
    expect(log.request).toHaveLength(0);
  });
  it('[TP2504-04][ST-R07] 처리 중 멱등 충돌(409 idempotency_in_progress)도 다시 시도 — 같은 본문 · 같은 키', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' })]);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' })])], applies: [fail(409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_in_progress' })] });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, action: 'apply_term' as const }], first };
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'fail', stage: 'apply', retry: true });
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'done' });
    expect(log.preview).toHaveLength(1);
    expect(log.apply[1]).toEqual(log.apply[0]);
    expect(st.pending).toBeNull();
  });
  it('[TP2504-05][ST-R07] 기준 바뀜 뒤 새 미리보기 — 바뀐 필드만 다시 확인받고 그대로인 확인은 남김', () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' }), ch('at2', 'apply_term', { name: 'b', phys: 'P' }), ch('at3', 'apply_term', { name: 'c' })]);
    const st = newFlowState();
    st.review.set('at1', { itemId: 'at1', kind: 'attr', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } }, sig: '{"phys":{"after":"Y","before":"X"}}' });
    st.confirmed.add('at1');
    st.pending = { basis: BASIS, picks: [], key: 'k' };
    const next = pv([ch('at1', 'apply_term', { name: 'a', phys: 'Y' }), ch('at2', 'apply_term', { name: 'b', phys: 'Q' }), ch('at3', 'apply_term', { name: 'c' })]);
    expect(rebase(st, first, next)).toBe(1);
    expect(st.confirmed.has('at1')).toBe(true);
    expect(st.review.get('at2')).toMatchObject({ why: 'changed', fields: { phys: { before: 'P', after: 'Q' } } });
    expect(st.confirmed.has('at2')).toBe(false);
    expect(st.review.has('at3')).toBe(false);
    expect(st.pending).toBeNull();
  });
});

describe('수정 2(TP2504-03 · 05 · R1-01)', () => {
  it('[TP2504-R1-01][ST-R07] 같은 키 재시도 응답이 적용 0건 + review면 재검토(창 유지 · review 표시)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })]);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })])],
      applies: [fail(0, 'SERVER_INTERNAL'), ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } } }], counts: countsOf(ROWS) })],
    });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, action: 'apply_term' as const }], first };
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'fail', retry: true });
    const out = await runApply(d, st, input);
    expect(out).toMatchObject({ kind: 'review', fresh: 1 });
    expect(out.kind === 'review' && out.preview.changes[0]!.itemId).toBe('at1');
    expect(st.review.get('at1')?.fields).toEqual({ phys: { before: 'X', after: 'Y' } });
  });
  it('[TP2504-03] 신청 전 최신 미리보기에서 건너뛴(not_allowed 등) 신청 행은 신청에서 빼고 멈춤(사유 표시용 미리보기)', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'E3', kind: 'entity', action: 'request_term', proposal: { name: '주문기본', phys: 'ORD_M' } },
    ];
    const first = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' })]);
    const pre = () => pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' }, { skip: 'not_allowed' })]);
    const { d, log } = deps({ previews: [pre(), pre(), pv([ch('E2', 'wait_term', { name: '배송기본' })])] });
    const st = newFlowState();
    const r1 = await runApply(d, st, { ...base, picks, first });
    expect(r1).toMatchObject({ kind: 'skip', n: 1 });
    expect(log.request).toHaveLength(0);
    const r2 = await runApply(d, st, { ...base, picks, first: r1.kind === 'skip' ? r1.preview : first });
    expect(log.request[0]!.body.items.map((i) => i.name)).toEqual(['배송기본']);
    expect(r2).toMatchObject({ kind: 'done', requested: 1 });
  });
  it('[TP2504-05] 미확인 이름 변경이 남은 행에 다음 기준 바뀜이 물리명만 바꾸면 두 칸을 합쳐 재검토(확인 해제)', () => {
    const first = pv([ch('at1', 'apply_term', { name: 'A', phys: 'X' })]);
    const st = newFlowState();
    const moved = pv([ch('at1', 'apply_term', { name: 'B', phys: 'X' })]);
    expect(rebase(st, first, moved)).toBe(1);
    const next = pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })]);
    expect(rebase(st, moved, next)).toBe(1);
    expect(st.review.get('at1')?.fields).toEqual({ name: { before: 'A', after: 'B' }, phys: { before: 'X', after: 'Y' } });
    expect(st.confirmed.has('at1')).toBe(false);
    st.confirmed.add('at1');
    expect(rebase(st, next, pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })]))).toBe(0);
    expect(st.confirmed.has('at1')).toBe(true);
  });
});
