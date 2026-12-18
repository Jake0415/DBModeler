// T-P6-302c · D-188 4항 보정 — bulk 항목의 참조 서명 칸 sig(선택 · TermSig): 있으면 isTermSig 검사(틀리면 요청 거부), 없으면 지금과 같다
import { describe, expect, it } from 'vitest';
import { parseBatchRequest, type BulkAlignItem, type BulkAlignPayload } from '../src/index.js';

const SIG = { term: 'T-1', words: ['W-2', 'W-1'], dom: 'D-1', cls: 'C1', grp: 'G1', h: 'a'.repeat(64) };
const item = (o: Record<string, unknown> = {}) => ({ itemId: 'a-1', kind: 'attr', entityId: 'e-1', action: 'apply_term', was: { name: '고객번호' }, set: { term: 'T-1', s: 'ok' }, ...o });
const req = (it: Record<string, unknown>) => ({
  kind: 'bulk', requestKey: `bulk:${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}:1:${'a'.repeat(32)}`, baseSeq: 3,
  expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'tmod', name: '모델러', sessRev: 0 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '표준 맞추기 적용', kind: 'work', target: '영역 v1', why: '모델 변경 1건', sysCode: 'ERP', after: {} },
  payload: { label: '표준 맞추기 적용 직전 · 1건', basis: { srcSeq: 3, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 2 }, items: [it] },
});

describe('[F-696][D-188] bulk 항목 sig', () => {
  it('sig 있음(TermSig 형식) — 받는다 · 형에 칸이 있다', () => {
    const r = parseBatchRequest(req(item({ sig: SIG })));
    expect(r).not.toBeNull();
    const it0: BulkAlignItem = (r!.payload as BulkAlignPayload).items[0]!;
    expect(it0.sig).toEqual(SIG);
  });
  it('sig 없음 — 지금처럼 받는다', () => {
    const r = parseBatchRequest(req(item()));
    expect(r).not.toBeNull();
    expect((r!.payload as BulkAlignPayload).items[0]!.sig).toBeUndefined();
  });
  it.each([
    ['h 없음', { term: 'T-1' }],
    ['빈 term', { ...SIG, term: '' }],
    ['빈 단어 id', { ...SIG, words: [''] }],
    ['문자열', 'T-1'],
    ['null', null],
  ])('sig 틀림(%s) — 요청을 거부한다', (_n, sig) => {
    expect(parseBatchRequest(req(item({ sig })))).toBeNull();
  });
});
