// 적용 순서(목업 standardize.html 432 ~ 465줄을 서버 경로로 — D-055 ①): 용어 신청(approvalsCreate) → 받은 문서로 wait_term 재미리보기 →
// 첫 미리보기 was와 비교(달라지면 멈추고 재검토) → stdAlignApply(같은 시도 = 같은 키) · 409 ALIGN_BASIS_CHANGED · 적용 0건 재검토.
import { describe, expect, it } from 'vitest';
import type { ApprovalCreate } from '@neodb/api-client';
import { confirmField, confirmRow, fieldConfirmed, isConfirmed, livePicks, markGone, newFlowState, rebase, runApply, seedListDiff, seedReview, type FlowDeps } from '../../src/pages/standardize/flow';
import { rowKey, type StdAlignApplyPick, type StdAlignPick, type StdAlignPreview } from '../../src/pages/standardize/port';
import { BASIS, countsOf, row, ROWS } from './stdServer';

const ch = (itemId: string, action: StdAlignPick['action'], was: Record<string, unknown>, extra: Partial<StdAlignPreview['changes'][number]> = {}) =>
  ({ itemId, kind: itemId.startsWith('E') ? 'entity' : 'attr', entityId: itemId.startsWith('E') ? itemId : 'E1', action, fields: { s: { before: null, after: 'ok' } }, was, ...extra }) as StdAlignPreview['changes'][number];
/** F-1212 — 흐름 상태 열쇠(rowKey: 종류 · 엔터티 · 항목). E로 시작하면 엔터티 행, 아니면 E1의 속성 */
const K = (itemId: string) => rowKey({ kind: itemId.startsWith('E') ? 'entity' : 'attr', entityId: 'E1', itemId });
const pv = (changes: StdAlignPreview['changes'], review: StdAlignPreview['review'] = []): StdAlignPreview => ({
  basis: BASIS,
  changes,
  summary: { modelChanges: changes.length, dictRequests: 0, candidates: 0, left: 1, physChanges: 0 },
  review,
});
const ok = <T,>(data: T, status = 200) => ({ ok: true as const, status, data });
const fail = (status: number, code: string, detail?: unknown) => ({ ok: false as const, status, error: { code, message: code, ...(detail ? { detail } : {}) } as never });

function deps(o: { previews: Array<StdAlignPreview | ReturnType<typeof fail>>; applies?: Array<ReturnType<typeof fail> | ReturnType<typeof ok>>; requests?: Array<ReturnType<typeof fail> | ReturnType<typeof ok>>; check?: FlowDeps['check'] }) {
  const log = { preview: [] as StdAlignPick[][], apply: [] as Array<{ picks: StdAlignApplyPick[]; key: string }>, request: [] as Array<{ body: ApprovalCreate; key: string }>, dom: [] as string[] };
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
    // F-659: 사전 도메인 id → 이름(사전에 없으면 null)
    domName: async (id) => {
      log.dom.push(id);
      return ({ 'D-1': '번호V20' } as Record<string, string>)[id] ?? null;
    },
    ...(o.check ? { check: o.check } : {}),
  };
  return { d, log };
}
let n = 0;
const base = { reqWhy: '표준 맞추기', title: '표준 맞추기 용어 신청', basket: 'std:a1:v4', area: 'a1', newKey: () => `k${++n}` };

describe('적용 순서', () => {
  it('[UIR-05][ST-R07][BH-standardize-042] 신청 없으면 재미리보기 → 같은 was면 그대로 적용 · was는 최신 미리보기 값', async () => {
    const first = pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NUM' })]);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: '고객번호', phys: 'CUST_NUM' })])] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(out.kind).toBe('done');
    expect(log.request).toHaveLength(0);
    expect(log.apply[0]!.picks).toEqual([{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', was: { name: '고객번호', phys: 'CUST_NUM' } }]);
  });

  it('[BH-standardize-042][BH-standardize-044] 용어 신청 → 같은 이름+약어 한 번(U-13) → wait_term + docId 재미리보기 → 적용, 결과에 신청 수 · 문서', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'at9', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } },
      { itemId: 'at10', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } },
    ];
    const req = () => pv([ch('E2', 'request_term', { name: '배송기본' }), ch('at9', 'request_term', { name: '배송번호', s: 'comb' }), ch('at10', 'request_term', { name: '배송번호', s: 'comb' })]);
    const first = req();
    const wait = pv([ch('E2', 'wait_term', { name: '배송기본', phys: '' }), ch('at9', 'wait_term', { name: '배송번호', s: 'comb' }), ch('at10', 'wait_term', { name: '배송번호', s: 'comb' })]);
    const { d, log } = deps({ previews: [req(), wait] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks, first });
    expect(log.request).toHaveLength(1);
    expect(log.request[0]!.body).toMatchObject({ type: 'dict', why: '표준 맞추기', title: '표준 맞추기 용어 신청', basket: 'std:a1:v4', area: 'a1' });
    // TP2504-02: 테이블명 = entity-term, 속성 = term(도메인 포함) · U-13 같은 종류 · 이름 · 약어는 한 번
    expect(log.request[0]!.body.items).toEqual([
      { key: 't1', kind: 'entity-term', op: 'add', name: '배송기본', abbr: 'DLV_M' },
      { key: 't2', kind: 'term', op: 'add', name: '배송번호', abbr: 'DLV_NO', dom: '번호V20' },
    ]);
    expect(log.dom).toEqual(['D-1']); // [F-659] 같은 도메인은 한 번 조회
    expect(log.preview[0]!.map((p) => p.action)).toEqual(['request_term', 'request_term', 'request_term']);
    expect(log.preview[1]!.map((p) => [p.action, p.docId])).toEqual([
      ['wait_term', 'REQ-9'],
      ['wait_term', 'REQ-9'],
      ['wait_term', 'REQ-9'],
    ]);
    expect([...st.docs]).toEqual([[K('E2'), 'REQ-9'], [K('at9'), 'REQ-9'], [K('at10'), 'REQ-9']]);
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
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const }, { itemId: 'at2', kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const }], first };
    const r1 = await runApply(d, st, input);
    expect(r1).toMatchObject({ kind: 'review', fresh: 1 });
    expect(st.review.get(K('at1'))).toMatchObject({ why: 'changed', fields: { phys: { before: 'CUST_NUM', after: 'CUST_NO2' } } });
    expect(log.apply).toHaveLength(0);
    // 확인하지 않으면 바뀐 대상은 빼고 나머지만 적용
    const r2 = await runApply(d, st, input);
    expect(r2).toMatchObject({ kind: 'done', kept: 1, confirmed: 0 });
    expect(log.apply[0]!.picks.map((p) => p.itemId)).toEqual(['at2']);
    // 확인하면 지금 값(was)으로 포함
    confirmRow(st, K('at1'), true);
    const r3 = await runApply(d, st, input);
    expect(r3).toMatchObject({ kind: 'done', kept: 0, confirmed: 1 });
    expect(log.apply[1]!.picks[0]).toMatchObject({ itemId: 'at1', was: { phys: 'CUST_NO2' } });
  });

  it('[BH-standardize-065] 사라진 대상(gone)은 확인할 수 없고 재검토로 남김 — 모두 빠지면 적용하지 않음(nothing)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' }, { skip: 'gone' })], [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'gone' }]);
    const st = newFlowState();
    seedReview(st, first);
    expect(st.review.get(K('at1'))?.why).toBe('gone');
    confirmRow(st, K('at1'), true);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' }, { skip: 'gone' })], [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'gone' }])] });
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(out).toEqual({ kind: 'nothing', kept: 1 });
    expect(log.apply).toHaveLength(0);
  });

  it('[ST-R07] 결과 불명(네트워크 · 5xx) 다시 시도 = 같은 Idempotency-Key, 신청은 한 번만', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' })]);
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' })]), pv([ch('at1', 'apply_term', { name: 'a' })])], applies: [fail(0, 'SERVER_INTERNAL')] });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const }], first };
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
    expect(await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first })).toEqual({ kind: 'basis' });
  });

  it('[BH-standardize-065] 적용 0건 + 서버 재검토 → review(그 필드로 표시)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })]);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })])],
      applies: [ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } } }], counts: countsOf(ROWS) })],
    });
    const st = newFlowState();
    expect(await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first })).toMatchObject({ kind: 'review', fresh: 1 });
    expect(st.review.get(K('at1'))?.fields).toEqual({ phys: { before: 'X', after: 'Y' } });
  });

  it('[BH-standardize-043] 재미리보기가 409 LOCK_HELD → fail(preview) — 적용 없음', async () => {
    const { d, log } = deps({ previews: [fail(409, 'LOCK_HELD')] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first: pv([]) });
    expect(out).toMatchObject({ kind: 'fail', stage: 'preview', status: 409 });
    expect(log.apply).toHaveLength(0);
  });
});

describe('수정 1(TP2504-02 ~ 05)', () => {
  it('[TP2504-02][BH-standardize-042] 속성 용어 신청에 도메인이 없으면 제출 막음 + 이름', async () => {
    const { d, log } = deps({ previews: [] });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at4', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '고객메모', phys: 'CUST_MEMO' } }], first: pv([]) });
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
    const pre = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' }, { skip: 'gone' })], [{ itemId: 'E3', kind: 'entity', entityId: 'E3', why: 'gone' }]);
    const post = pv([ch('E2', 'wait_term', { name: '배송기본' })]);
    const { d, log } = deps({ previews: [pre, post] });
    const st = newFlowState();
    const out = await runApply(d, st, { ...base, picks, first });
    expect(log.request[0]!.body.items.map((i) => i.name)).toEqual(['배송기본']);
    expect(log.preview[1]!.map((p) => p.itemId)).toEqual(['E2']);
    expect([...st.docs]).toEqual([[K('E2'), 'REQ-9']]);
    expect(out).toMatchObject({ kind: 'done', kept: 1, requested: 1 });
  });
  describe('[TPFC1-02] 도메인 이름을 기다리는 사이 행이 바뀌면 — 최신 행과 대조한 뒤 살아 있는 신청 행만 검증(T-P2-504r 행 고정 규칙)', () => {
    const picks: StdAlignPick[] = [
      { itemId: 'at9', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } },
      { itemId: 'at10', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송메모', phys: 'DLV_MEMO', domainId: 'D-GONE' } },
    ];
    it('조회가 실패한 행이 그사이 사라지면 그 행만 빼고 남은 정상 행은 신청 · 적용', async () => {
      const st = newFlowState();
      let calls = 0;
      // 첫 문(이름 조회 직후)에서 at10이 목록에서 사라짐 → 재검토 gone(pinGate가 하는 일)
      const check: FlowDeps['check'] = () => {
        if (!calls++) markGone(st, [{ itemId: 'at10', kind: 'attr', entityId: 'E1' }]);
        return null;
      };
      const first = pv([ch('at9', 'request_term', { name: '배송번호', s: 'comb' }), ch('at10', 'request_term', { name: '배송메모', s: 'comb' })]);
      const { d, log } = deps({ previews: [pv([ch('at9', 'request_term', { name: '배송번호', s: 'comb' })]), pv([ch('at9', 'wait_term', { name: '배송번호', s: 'comb' })])], check });
      const out = await runApply(d, st, { ...base, picks, first });
      expect(out.kind).not.toBe('invalid');
      expect(log.request).toHaveLength(1);
      expect(log.request[0]!.body.items).toEqual([{ key: 't1', kind: 'term', op: 'add', name: '배송번호', abbr: 'DLV_NO', dom: '번호V20' }]);
      expect(log.preview[0]!.map((p) => p.itemId)).toEqual(['at9']);
    });
    it('조회 사이 제안 도메인이 바뀌면(문이 stale) invalid로 끝내지 않고 다시 고르기 — 미리보기 · 신청 안 보냄', async () => {
      const { d, log } = deps({ previews: [], check: () => ({ kind: 'stale', ids: ['at10'] }) });
      const out = await runApply(d, newFlowState(), { ...base, picks, first: pv([]) });
      expect(out).toEqual({ kind: 'stale', ids: ['at10'] });
      expect(log.preview).toHaveLength(0);
      expect(log.request).toHaveLength(0);
    });
  });
  it('[F-659] 제안 도메인의 사전 이름을 얻지 못하면 그 행은 noDom — 미리보기 · 신청을 보내지 않음', async () => {
    const picks: StdAlignPick[] = [{ itemId: 'at9', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-GONE' } }];
    const { d, log } = deps({ previews: [] });
    const out = await runApply(d, newFlowState(), { ...base, picks, first: pv([ch('at9', 'request_term', { name: '배송번호', s: 'comb' })]) });
    expect(out).toEqual({ kind: 'invalid', blank: 0, noDom: ['배송번호'] });
    expect(log.preview).toHaveLength(0);
    expect(log.request).toHaveLength(0);
  });
  it('[TP2504-03][BH-standardize-066] 신청 전 최신 미리보기에서 바뀐 행이 있으면 신청하지 않고 멈춤(재검토)', async () => {
    const picks: StdAlignPick[] = [{ itemId: 'at9', kind: 'attr', entityId: 'E1', action: 'request_term', proposal: { name: '배송번호', phys: 'DLV_NO', domainId: 'D-1' } }];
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
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const }], first };
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'fail', stage: 'apply', retry: true });
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'done' });
    expect(log.preview).toHaveLength(1);
    expect(log.apply[1]).toEqual(log.apply[0]);
    expect(st.pending).toBeNull();
  });
  it('[TP2504-05][ST-R07] 기준 바뀜 뒤 새 미리보기 — 바뀐 필드만 다시 확인받고 그대로인 확인은 남김', () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' }), ch('at2', 'apply_term', { name: 'b', phys: 'P' }), ch('at3', 'apply_term', { name: 'c' })]);
    const st = newFlowState();
    st.review.set(K('at1'), { itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } }, sig: '{"phys":{"after":"Y","before":"X"}}' });
    confirmRow(st, K('at1'), true);
    st.pending = { basis: BASIS, picks: [], key: 'k' };
    const next = pv([ch('at1', 'apply_term', { name: 'a', phys: 'Y' }), ch('at2', 'apply_term', { name: 'b', phys: 'Q' }), ch('at3', 'apply_term', { name: 'c' })]);
    expect(rebase(st, first, next)).toBe(1);
    expect(isConfirmed(st, K('at1'))).toBe(true);
    expect(st.review.get(K('at2'))).toMatchObject({ why: 'changed', fields: { phys: { before: 'P', after: 'Q' } } });
    expect(isConfirmed(st, K('at2'))).toBe(false);
    expect(st.review.has(K('at3'))).toBe(false);
    expect(st.pending).toBeNull();
  });
});

describe('수정 2(TP2504-03 · 05 · R1-01)', () => {
  it('[TP2504-R1-01][ST-R07] 같은 키 재시도 응답이 적용 0건 + review면 재검토(창 유지 · review 표시)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })]);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'a', phys: 'X' })])],
      applies: [fail(0, 'SERVER_INTERNAL'), ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } } }], counts: countsOf(ROWS) })],
    });
    const st = newFlowState();
    const input = { ...base, picks: [{ itemId: 'at1', kind: 'attr' as const, entityId: 'E1', action: 'apply_term' as const }], first };
    expect(await runApply(d, st, input)).toMatchObject({ kind: 'fail', retry: true });
    const out = await runApply(d, st, input);
    expect(out).toMatchObject({ kind: 'review', fresh: 1 });
    expect(out.kind === 'review' && out.preview.changes[0]!.itemId).toBe('at1');
    expect(st.review.get(K('at1'))?.fields).toEqual({ phys: { before: 'X', after: 'Y' } });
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
    expect(st.review.get(K('at1'))?.fields).toEqual({ name: { before: 'A', after: 'B' }, phys: { before: 'X', after: 'Y' } });
    expect(isConfirmed(st, K('at1'))).toBe(false);
    confirmRow(st, K('at1'), true);
    expect(rebase(st, next, pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })]))).toBe(0);
    expect(isConfirmed(st, K('at1'))).toBe(true);
  });
});

describe('수정 3(불변식 — TP2504-01 · 03 · 05 · R2-01)', () => {
  it('[TP2504-01] 요청은 보낼 때의 입력으로 — 보내기 직전 입력이 바뀌었으면(stale) 미리보기 · 신청 · 적용을 보내지 않음', async () => {
    const first = pv([ch('g1', 'relink', { name: '고객아이디' }), ch('at1', 'apply_term', { name: '고객번호' })]);
    const picks: StdAlignPick[] = [
      { itemId: 'g1', kind: 'attr', entityId: 'E1', action: 'relink', termId: 'T-500' },
      { itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-1' },
    ];
    // 처음부터 바뀜 — 아무것도 보내지 않음
    const a = deps({ previews: [first], check: () => ({ kind: 'stale', ids: ['g1'] }) });
    expect(await runApply(a.d, newFlowState(), { ...base, picks, first })).toEqual({ kind: 'stale', ids: ['g1'] });
    expect(a.log.preview).toHaveLength(0);
    // 재미리보기는 보냈는데 그 대기 중 바뀜 — 적용은 보내지 않음
    let calls = 0;
    const b = deps({ previews: [first], check: () => (calls++ ? { kind: 'stale', ids: ['g1'] } : null) });
    expect(await runApply(b.d, newFlowState(), { ...base, picks, first })).toEqual({ kind: 'stale', ids: ['g1'] });
    expect(b.log.preview).toHaveLength(1);
    expect(b.log.apply).toHaveLength(0);
  });

  it('[TP2504-03][BH-standardize-065] 빠진 행은 사유가 보인다 — 새로 gone · skip이 된 행은 빼고 적용, 완료 결과에 빠진 행과 사유', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'E3', kind: 'entity', action: 'request_term', proposal: { name: '주문기본', phys: 'ORD_M' } },
      { itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-1' },
    ];
    const first = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', { name: '주문기본' }), ch('at1', 'apply_term', { name: '고객번호' })]);
    const pre = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('E3', 'request_term', {}, { skip: 'gone' }), ch('at1', 'apply_term', { name: '고객번호' })]);
    const third = pv([ch('E2', 'wait_term', { name: '배송기본' }), ch('at1', 'apply_term', { name: '고객번호' }, { skip: 'not_allowed' })]);
    const { d, log } = deps({ previews: [pre, third] });
    const out = await runApply(d, newFlowState(), { ...base, picks, first });
    expect(log.request[0]!.body.items.map((i) => i.name)).toEqual(['배송기본']);
    expect(log.apply[0]!.picks.map((p) => p.itemId)).toEqual(['E2']);
    expect(out).toMatchObject({ kind: 'done', kept: 2 });
    expect(out.kind === 'done' && out.excluded).toEqual([
      { itemId: 'E3', kind: 'entity', why: 'gone' },
      { itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'not_allowed' },
    ]);
  });

  it('[TP2504-03] 적용 응답의 서버 재검토 행도 완료 결과에 사유로 남음', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'a' }), ch('at2', 'apply_term', { name: 'b' })]);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'a' }), ch('at2', 'apply_term', { name: 'b' })])],
      applies: [ok({ changeBatchId: 'cb', seqFrom: 1, seqTo: 1, applied: 1, review: [{ itemId: 'at2', kind: 'attr', entityId: 'E1', why: 'gone' }], counts: countsOf(ROWS) })],
    });
    const out = await runApply(d, newFlowState(), { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }, { itemId: 'at2', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(out).toMatchObject({ kind: 'done', kept: 1, excluded: [{ itemId: 'at2', kind: 'attr', entityId: 'E1', why: 'gone' }] });
  });

  it('[TP2504-05] 확인은 칸 단위 — 이름을 확인한 행에서 물리명만 새로 바뀌면 물리명만 미확인 · 이름 확인 유지 · 모든 칸 확인한 행만 적용', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'A', phys: 'X' })]);
    const st = newFlowState();
    const moved = pv([ch('at1', 'apply_term', { name: 'B', phys: 'X' })]);
    expect(rebase(st, first, moved)).toBe(1);
    confirmRow(st, K('at1'), true);
    expect(isConfirmed(st, K('at1'))).toBe(true);
    const next = pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })]);
    expect(rebase(st, moved, next)).toBe(1);
    expect(fieldConfirmed(st, K('at1'), 'name')).toBe(true);
    expect(fieldConfirmed(st, K('at1'), 'phys')).toBe(false);
    expect(isConfirmed(st, K('at1'))).toBe(false);
    // 물리명 칸이 미확인이면 적용하지 않음(nothing)
    const a = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })])] });
    expect(await runApply(a.d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first })).toMatchObject({ kind: 'nothing' });
    expect(a.log.apply).toHaveLength(0);
    // 물리명 칸만 확인 → 이름 확인은 그대로라 행 전체 확인 → 적용
    confirmField(st, K('at1'), 'phys', true);
    expect(isConfirmed(st, K('at1'))).toBe(true);
    const b = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'B', phys: 'Y' })])] });
    expect(await runApply(b.d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first })).toMatchObject({ kind: 'done', confirmed: 1 });
    // 같은 칸이 또 바뀌면(Y → Z) 그 칸만 다시 미확인
    rebase(st, next, pv([ch('at1', 'apply_term', { name: 'B', phys: 'Z' })]));
    expect(fieldConfirmed(st, K('at1'), 'name')).toBe(true);
    expect(fieldConfirmed(st, K('at1'), 'phys')).toBe(false);
  });

  it('[TP2504-R2-01][ST-R07] 목록에서 사라진 행(markGone)은 미리보기 · 적용에 보내지 않고 재검토(gone) · 완료 결과에 사유', async () => {
    const first = pv([ch('d1', 'apply_term', { name: 'd1' }), ch('at1', 'apply_term', { name: 'a' })]);
    const st = newFlowState();
    markGone(st, [{ itemId: 'd1', kind: 'attr', entityId: 'E1' }]);
    expect(st.review.get(K('d1'))).toMatchObject({ why: 'gone' });
    const { d, log } = deps({ previews: [pv([ch('at1', 'apply_term', { name: 'a' })])] });
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'd1', kind: 'attr', entityId: 'E1', action: 'apply_term' }, { itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(log.preview[0]!.map((p) => p.itemId)).toEqual(['at1']);
    expect(log.apply[0]!.picks.map((p) => p.itemId)).toEqual(['at1']);
    expect(out).toMatchObject({ kind: 'done', kept: 1, excluded: [{ itemId: 'd1', kind: 'attr', entityId: 'E1', why: 'gone' }] });
  });
});

describe('수정 4(경로 전부 — TP2504-01 · 05 · R2-01)', () => {
  it('[TP2504-01] 신청 직전 경로 — 신청 전 미리보기 뒤 입력이 바뀌면 approvalsCreate를 보내지 않음', async () => {
    const picks: StdAlignPick[] = [{ itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } }];
    const first = pv([ch('E2', 'request_term', { name: '배송기본' })]);
    let calls = 0;
    const { d, log } = deps({ previews: [first], check: () => (calls++ ? { kind: 'stale', ids: ['E2'] } : null) });
    expect(await runApply(d, newFlowState(), { ...base, picks, first })).toEqual({ kind: 'stale', ids: ['E2'] });
    expect(log.preview).toHaveLength(1);
    expect(log.request).toHaveLength(0);
  });

  it('[TP2504-05] 적용 응답 경로 — 서버 재검토가 물리명만 돌려주면 물리명만 미확인 · 확인한 이름은 유지(행 전체 확인을 지우지 않음)', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'A', phys: 'X' })]);
    const st = newFlowState();
    const moved = pv([ch('at1', 'apply_term', { name: 'B', phys: 'X' })]);
    rebase(st, first, moved);
    confirmRow(st, K('at1'), true);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'B', phys: 'X' })])],
      applies: [ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'changed', fields: { phys: { before: 'X', after: 'Y' } } }], counts: countsOf(ROWS) })],
    });
    const out = await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(out).toMatchObject({ kind: 'review', fresh: 1 });
    expect(fieldConfirmed(st, K('at1'), 'name')).toBe(true);
    expect(fieldConfirmed(st, K('at1'), 'phys')).toBe(false);
    expect(isConfirmed(st, K('at1'))).toBe(false);
    expect(st.review.get(K('at1'))?.fields).toEqual({ name: { before: 'A', after: 'B' }, phys: { before: 'X', after: 'Y' } });
  });

  it('[TP2504-05] 적용 응답이 칸 없이 ‘바뀜’만 주면 어느 칸인지 모르니 그 행은 다시 확인받음', async () => {
    const first = pv([ch('at1', 'apply_term', { name: 'A' })]);
    const st = newFlowState();
    rebase(st, first, pv([ch('at1', 'apply_term', { name: 'B' })]));
    confirmRow(st, K('at1'), true);
    const { d } = deps({
      previews: [pv([ch('at1', 'apply_term', { name: 'B' })])],
      applies: [ok({ changeBatchId: null, seqFrom: null, seqTo: null, applied: 0, review: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'changed' }], counts: countsOf(ROWS) })],
    });
    await runApply(d, st, { ...base, picks: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term' }], first });
    expect(isConfirmed(st, K('at1'))).toBe(false);
  });

  it('[TP2504-R2-01] 사라진 행 빼기는 livePicks 한 함수 — gone 행을 뺀 picks', () => {
    const st = newFlowState();
    markGone(st, [{ itemId: 'd1', kind: 'attr', entityId: 'E1' }]);
    expect(livePicks(st, [{ itemId: 'd1', kind: 'attr', entityId: 'E1', action: 'apply_term' }, { itemId: 'd2', kind: 'attr', entityId: 'E1', action: 'apply_term' }]).map((p) => p.itemId)).toEqual(['d2']);
  });
});


describe('T-P2-504r(흐름 행 고정 규칙 — 보내기 직전마다 문 하나 · R5-02 · 03 · 04)', () => {
  const reqPicks: StdAlignPick[] = [{ itemId: 'E2', kind: 'entity', entityId: 'E2', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } }];
  const reqFirst = pv([ch('E2', 'request_term', { name: '배송기본' })]);

  it('[TP2504-R5-02] 신청 전 미리보기 뒤 문이 멈추면(stale — 그 대기 중 제안이 바뀜) approvalsCreate를 보내지 않음', async () => {
    let calls = 0;
    const { d, log } = deps({ previews: [reqFirst], check: () => (calls++ ? { kind: 'stale', ids: ['E2'] } : null) });
    expect(await runApply(d, newFlowState(), { ...base, picks: reqPicks, first: reqFirst })).toEqual({ kind: 'stale', ids: ['E2'] });
    expect(log.preview).toHaveLength(1);
    expect(log.request).toHaveLength(0);
  });

  it('[TP2504-R5-03] 적용 직전 재미리보기 뒤 문이 멈추면 적용을 보내지 않음 — 문은 신청 전 · 신청 · 재미리보기 · 적용 직전마다 한 번씩', async () => {
    let calls = 0;
    const { d, log } = deps({ previews: [reqFirst, pv([ch('E2', 'wait_term', { name: '배송기본' })])], check: () => (++calls >= 4 ? { kind: 'stale', ids: ['E2'] } : null) });
    expect(await runApply(d, newFlowState(), { ...base, picks: reqPicks, first: reqFirst })).toEqual({ kind: 'stale', ids: ['E2'] });
    expect(calls).toBe(4);
    expect(log.request).toHaveLength(1);
    expect(log.preview).toHaveLength(2);
    expect(log.apply).toHaveLength(0);
  });

  it('[TP2504-R5-03] 본문은 사본(input.picks)에서 — 신청 행은 접수 문서와 사본 제안으로 wait_term, 적용 picks도 같은 짝', async () => {
    const { d, log } = deps({ previews: [reqFirst, pv([ch('E2', 'wait_term', { name: '배송기본' })])], check: () => null });
    const out = await runApply(d, newFlowState(), { ...base, picks: reqPicks, first: reqFirst });
    expect(out).toMatchObject({ kind: 'done' });
    // [F-1212] 신청 행 → wait_term으로 바꿔도 entityId는 그대로 싣는다
    expect(log.preview[1]).toEqual([{ itemId: 'E2', kind: 'entity', entityId: 'E2', action: 'wait_term', docId: 'REQ-9', proposal: { name: '배송기본', phys: 'DLV_M' } }]);
    expect(log.apply[0]!.picks[0]).toMatchObject({ itemId: 'E2', entityId: 'E2', action: 'wait_term', docId: 'REQ-9', proposal: { name: '배송기본', phys: 'DLV_M' } });
  });

  it('[TP2504-R5-04] 문이 보류(hold — 판정 생성 중)면 아무것도 보내지 않고 재검토(gone)에 올리지 않음', async () => {
    const st = newFlowState();
    const picks: StdAlignPick[] = [{ itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-1' }];
    const first = pv([ch('at1', 'apply_term', { name: '고객번호' })]);
    const { d, log } = deps({ previews: [first], check: () => ({ kind: 'hold' }) });
    expect(await runApply(d, st, { ...base, picks, first })).toEqual({ kind: 'hold' });
    expect(log.preview).toHaveLength(0);
    expect(log.apply).toHaveLength(0);
    expect(st.review.size).toBe(0);
  });

  it('[TP2504-R4-01] 문이 사라진 행을 재검토(gone)에 올려 남은 행이 0건이면 미리보기를 보내지 않음(nothing)', async () => {
    const st = newFlowState();
    const picks: StdAlignPick[] = [{ itemId: 'd1', kind: 'attr', entityId: 'E1', action: 'apply_term' }];
    const first = pv([ch('d1', 'apply_term', { name: 'd1' })]);
    const { d, log } = deps({
      previews: [first],
      check: () => {
        markGone(st, [{ itemId: 'd1', kind: 'attr', entityId: 'E1' }]);
        return null;
      },
    });
    expect(await runApply(d, st, { ...base, picks, first })).toEqual({ kind: 'nothing', kept: 1 });
    expect(log.preview).toHaveLength(0);
  });

  it('[TP2504-R2-01] 신청 전 미리보기에서 gone으로 확인된 일반 적용 행은 신청 후 재미리보기 · 적용에 다시 보내지 않음', async () => {
    const picks: StdAlignPick[] = [
      { itemId: 'E2', kind: 'entity', action: 'request_term', proposal: { name: '배송기본', phys: 'DLV_M' } },
      { itemId: 'at1', kind: 'attr', entityId: 'E1', action: 'apply_term', termId: 'T-1' },
    ];
    const first = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('at1', 'apply_term', { name: '고객번호' })]);
    const pre = pv([ch('E2', 'request_term', { name: '배송기본' }), ch('at1', 'apply_term', {}, { skip: 'gone' })]);
    const { d, log } = deps({ previews: [pre, pv([ch('E2', 'wait_term', { name: '배송기본' })])] });
    const out = await runApply(d, newFlowState(), { ...base, picks, first });
    expect(log.preview[1]!.map((p) => p.itemId)).toEqual(['E2']);
    expect(log.apply[0]!.picks.map((p) => p.itemId)).toEqual(['E2']);
    expect(out).toMatchObject({ kind: 'done', excluded: [{ itemId: 'at1', kind: 'attr', entityId: 'E1', why: 'gone' }] });
  });
});

describe('seedListDiff — 승인 용어 [반영]의 목록 당시 값 대조(TP3018-01 · R1-01)', () => {
  const was = (o: Record<string, unknown> = {}) => ({ name: 'd1', phys: 'D1', t: 'V', len: 20, scale: null, domain: null, term: null, s: 'req', doc: 'REQ-d1', cand: null, ...o });
  it('목록 당시 원본 값(base)이 있으면 was 전 필드(s · doc · cand 포함)를 견준다 — 같으면 0건', () => {
    const rows = new Map([[K('d1'), row({ itemId: 'd1', name: 'd1', phys: 'D1' })]]);
    const st = newFlowState();
    expect(seedListDiff(st, rows, pv([ch('d1', 'apply_term', was())]), new Map([[K('d1'), was()]]))).toBe(0);
    expect(st.review.size).toBe(0);
    expect(seedListDiff(st, rows, pv([ch('d1', 'apply_term', was({ doc: 'REQ-d9', cand: true }))]), new Map([[K('d1'), was()]]))).toBe(1);
    expect(Object.keys(st.review.get(K('d1'))!.fields ?? {}).sort()).toEqual(['cand', 'doc']);
  });
  it('[TP3018-R2-01] 목록 칸은 늘 목록 값과 견준다 — 보관 값의 목록 칸이 목록과 다르면(목록 뒤 · 보관 전 변경) 그 보관은 무효, 목록 대비 차이로 재검토', () => {
    const rows = new Map([[K('d1'), row({ itemId: 'd1', name: 'd1', phys: 'D1', t: 'V', len: 20, scale: null })]]);
    const st = newFlowState();
    expect(seedListDiff(st, rows, pv([ch('d1', 'apply_term', was({ name: 'd1x' }))]), new Map([[K('d1'), was({ name: 'd1x' })]]))).toBe(1);
    expect(st.review.get(K('d1'))!.fields).toEqual({ name: { before: 'd1', after: 'd1x' } });
  });
  it('[TP3018-R2-01] 보관 값의 목록 칸이 목록과 달라 무효면, 첫 미리보기 목록 칸이 목록과 같아도 원본을 모르므로 재검토(닫힌 쪽)', () => {
    const rows = new Map([[K('d1'), row({ itemId: 'd1', name: 'd1', phys: 'D1', t: 'V', len: 20, scale: null })]]);
    const st = newFlowState();
    expect(seedListDiff(st, rows, pv([ch('d1', 'apply_term', was())]), new Map([[K('d1'), was({ name: 'd1x' })]]))).toBe(1);
    expect(st.review.get(K('d1'))).toMatchObject({ why: 'changed' });
  });
  it('[TP3018-R1-01] 원본 보관이 없거나(실패 · null) 그 행이 빠졌으면 자동 반영하지 않고 재검토(닫힌 쪽) — gone은 건너뜀', () => {
    const rows = new Map([[K('d1'), row({ itemId: 'd1', name: 'd1', phys: 'D1', t: 'V', len: 20, scale: null })]]);
    const st = newFlowState();
    expect(seedListDiff(st, rows, pv([ch('d1', 'apply_term', was()), ch('d2', 'apply_term', {}, { skip: 'gone' })]), null)).toBe(1);
    expect(st.review.get(K('d1'))).toMatchObject({ why: 'changed' });
    expect(st.review.has(K('d2'))).toBe(false);
    const st2 = newFlowState();
    expect(seedListDiff(st2, rows, pv([ch('d1', 'apply_term', was())]), new Map())).toBe(1);
    const st3 = newFlowState();
    expect(seedListDiff(st3, rows, pv([ch('d1', 'apply_term', was())]))).toBe(1);
  });
});
