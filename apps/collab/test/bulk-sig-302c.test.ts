// T-P6-302c 항목 2 · D-188 4항 보정 — bulk 항목 sig(API가 계산해 실음)를 collab이 속성 · 엔터티 sig로 쓴다(DB 없이).
// 있음 = 그대로 기록 · 없음 = 연결 칸만(지난 연결의 서명은 지움 — 저장 서명 없음 → worker 추정 판정 D-112) · 틀림(형식 · 다른 용어) = 쓰지 않음 · 연결 해제 = sig 지움
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { JUDGE_RULES_VER, alignWatch, type StdAlignAction, type StdAlignItemKind, type StdAlignValues } from '@neodb/domain';
import { addEntity, createDoc, setAttrStd, setEntityStd, toDdlExtra, toSnapshot, type BatchRequest, type BulkAlignAction, type BulkAlignItem, type BulkAlignPayload, type TermSig } from '@neodb/model-doc';
import { alignItemNow } from '@neodb/rules';
import { bulkKind, modelOfSnapshot } from '../src/batch/kinds/bulk.js';
import type { BatchCtx } from '../src/batch/types.js';

const META = { systemCode: 'HR', area: '00000000-0000-4000-8000-000000000001', ver: 1 };
const CTX: BatchCtx = { areaId: META.area, ver: 1, changeBatchId: '11111111-1111-4111-8111-111111111111', at: '2026-12-18T00:00:00.000Z' };
const BASIS = { srcSeq: 3, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: JUDGE_RULES_VER };
const SIG = (term: string, h = 'a'.repeat(64)): TermSig => ({ term, words: ['W-1'], dom: 'd-nm', cls: 'C1', grp: 'G1', h });
const OLD = SIG('t-old', 'b'.repeat(64));

function doc0(): Y.Doc {
  const d = createDoc(META);
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'a-nm', name: '고객명', phys: 'CUST_NAME', type: 'V', len: 50 }, { id: 'a-tel', name: '전화', phys: 'TEL', type: 'V', len: 20 }] });
  return d;
}
function wasOf(d: Y.Doc, kind: StdAlignItemKind, id: string, action: StdAlignAction): StdAlignValues {
  const now = alignItemNow(modelOfSnapshot(toSnapshot(d)), kind, id) ?? {};
  return Object.fromEntries(alignWatch(kind, action).map((k) => [k, now[k] ?? null]));
}
const item = (d: Y.Doc, kind: StdAlignItemKind, itemId: string, action: BulkAlignAction, set: BulkAlignItem['set'], sig?: unknown): BulkAlignItem =>
  ({ itemId, kind, entityId: 'e-cust', action, was: wasOf(d, kind, itemId, action), set, ...(sig !== undefined ? { sig: sig as TermSig } : {}) });
const req = (items: BulkAlignItem[]): BatchRequest<BulkAlignPayload> => ({
  kind: 'bulk', requestKey: `bulk:${META.area}:1:abc`, baseSeq: 3, expect: { importBatchId: null, importBatchRev: null },
  actor: { id: 'u-me', name: '나', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: '표준 맞추기 적용', kind: 'work', target: 't', why: '', sysCode: 'HR' }, payload: { label: `표준 맞추기 적용 직전 · ${items.length}건`, basis: BASIS, items },
});
const attrSig = (d: Y.Doc, a: string) => toDdlExtra(toSnapshot(d)).attrs?.[a]?.sig;
const entSig = (d: Y.Doc) => toDdlExtra(toSnapshot(d)).entities?.['e-cust']?.sig;

describe('[F-696][D-188] bulk sig 기록', () => {
  it('apply_term · relink 속성 — sig 있음이면 그대로 기록(term과 함께)', () => {
    const d = doc0();
    bulkKind.build(d, req([
      item(d, 'attr', 'a-nm', 'apply_term', { term: 't-nm', s: 'ok' }, SIG('t-nm')),
      item(d, 'attr', 'a-tel', 'relink', { term: 't-tel', domain: 'd-tel' }, SIG('t-tel')),
    ]), CTX);
    expect(attrSig(d, 'a-nm')).toEqual(SIG('t-nm'));
    expect(attrSig(d, 'a-tel')).toEqual(SIG('t-tel'));
  });

  it('엔터티 apply_term — sig 있음이면 엔터티 sig로 기록', () => {
    const d = doc0();
    bulkKind.build(d, req([item(d, 'entity', 'e-cust', 'apply_term', { term: 'et-cust' }, SIG('et-cust'))]), CTX);
    expect(entSig(d)).toEqual(SIG('et-cust'));
  });

  it('sig 없음 — 연결만 쓰고 지난 연결의 서명은 지운다(속성 · 엔터티)', () => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-old', sig: OLD });
    setEntityStd(d, 'e-cust', { term: 't-old', sig: OLD });
    bulkKind.build(d, req([item(d, 'attr', 'a-nm', 'relink', { term: 't-nm' }), item(d, 'entity', 'e-cust', 'apply_term', { term: 'et-cust' })]), CTX);
    expect(toDdlExtra(toSnapshot(d)).attrs?.['a-nm']).toMatchObject({ term: 't-nm' });
    expect(attrSig(d, 'a-nm')).toBeUndefined();
    expect(entSig(d)).toBeUndefined();
  });

  it.each([
    ['형식 틀림(h 없음)', { term: 't-nm' }],
    ['다른 용어의 서명', SIG('t-other')],
  ])('sig 틀림(%s) — 쓰지 않는다(지난 서명도 남기지 않음)', (_n, bad) => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-old', sig: OLD });
    bulkKind.build(d, req([item(d, 'attr', 'a-nm', 'relink', { term: 't-nm' }, bad)]), CTX);
    expect(toDdlExtra(toSnapshot(d)).attrs?.['a-nm']).toMatchObject({ term: 't-nm' });
    expect(attrSig(d, 'a-nm')).toBeUndefined();
  });

  it('term 칸이 없는 처리(keep_ex)는 저장 sig를 건드리지 않는다', () => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-old', sig: OLD });
    bulkKind.build(d, req([item(d, 'attr', 'a-nm', 'keep_ex', { s: 'ex', why: '외부' }, SIG('t-x'))]), CTX);
    expect(attrSig(d, 'a-nm')).toEqual(OLD);
  });

  // 수정 1 [TP6302c-02] — 같은 용어를 다시 적용(set에 term 없음)해도 지금 연결 용어의 새 서명이면 기록, 다른 용어 · 형식 틀림이면 그대로
  it('[TP6302c-02] 속성 apply_term · set에 term 없음 — 같은 용어 새 sig면 기록 · 다른 용어 sig면 옛 sig 그대로', () => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-nm', sig: SIG('t-nm', 'c'.repeat(64)) });
    setAttrStd(d, 'e-cust', 'a-tel', { term: 't-tel', sig: SIG('t-tel', 'c'.repeat(64)) });
    bulkKind.build(d, req([
      item(d, 'attr', 'a-nm', 'apply_term', { phys: 'CUST_NM', s: 'ok' }, SIG('t-nm')),
      item(d, 'attr', 'a-tel', 'apply_term', { phys: 'TEL_NO', s: 'ok' }, SIG('t-other')),
    ]), CTX);
    expect(attrSig(d, 'a-nm')).toEqual(SIG('t-nm'));
    expect(attrSig(d, 'a-tel')).toEqual(SIG('t-tel', 'c'.repeat(64)));
  });
  it('[TP6302c-02] 속성 relink · set에 term 없음 · 형식 틀린 sig는 쓰지도 지우지도 않는다', () => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-nm', sig: SIG('t-nm', 'c'.repeat(64)) });
    bulkKind.build(d, req([item(d, 'attr', 'a-nm', 'relink', { phys: 'CUST_NM' }, { term: 't-nm', h: 7 })]), CTX);
    expect(attrSig(d, 'a-nm')).toEqual(SIG('t-nm', 'c'.repeat(64)));
  });
  it('[TP6302c-02] 엔터티 apply_term · set에 term 없음 — 같은 용어 새 sig면 기록 · 다른 용어 sig면 옛 sig 그대로', () => {
    const d = doc0();
    setEntityStd(d, 'e-cust', { term: 'et-cust', sig: SIG('et-cust', 'c'.repeat(64)) });
    bulkKind.build(d, req([item(d, 'entity', 'e-cust', 'apply_term', { phys: 'TB_CUST2' }, SIG('et-cust'))]), CTX);
    expect(entSig(d)).toEqual(SIG('et-cust'));
    const d2 = doc0();
    setEntityStd(d2, 'e-cust', { term: 'et-cust', sig: SIG('et-cust', 'c'.repeat(64)) });
    bulkKind.build(d2, req([item(d2, 'entity', 'e-cust', 'apply_term', { phys: 'TB_CUST2' }, SIG('et-other'))]), CTX);
    expect(entSig(d2)).toEqual(SIG('et-cust', 'c'.repeat(64)));
  });

  // 수정 2 [TP6302c-RR1-01] — 같은 대상이 묶음에 두 번: set.term 없는 항목은 쓰는 순간의 연결 용어로 서명을 비교한다(묶음 시작 시점 값 아님)
  it('[TP6302c-RR1-01] 속성 두 항목 — ① T-A → T-B 뒤 ② set.term 없음 · T-A 서명은 쓰지 않는다 / T-B 서명이면 갱신', () => {
    const d = doc0();
    setAttrStd(d, 'e-cust', 'a-nm', { term: 't-a', sig: SIG('t-a', 'c'.repeat(64)) });
    bulkKind.build(d, req([
      item(d, 'attr', 'a-nm', 'apply_term', { term: 't-b', s: 'ok' }, SIG('t-b')),
      item(d, 'attr', 'a-nm', 'apply_term', { phys: 'CUST_NM' }, SIG('t-a', 'd'.repeat(64))),
    ]), CTX);
    expect(toDdlExtra(toSnapshot(d)).attrs?.['a-nm']).toMatchObject({ term: 't-b' });
    expect(attrSig(d, 'a-nm')).toEqual(SIG('t-b'));
    const d2 = doc0();
    setAttrStd(d2, 'e-cust', 'a-nm', { term: 't-a', sig: SIG('t-a', 'c'.repeat(64)) });
    bulkKind.build(d2, req([
      item(d2, 'attr', 'a-nm', 'apply_term', { term: 't-b', s: 'ok' }, SIG('t-b')),
      item(d2, 'attr', 'a-nm', 'apply_term', { phys: 'CUST_NM' }, SIG('t-b', 'd'.repeat(64))),
    ]), CTX);
    expect(toDdlExtra(toSnapshot(d2)).attrs?.['a-nm']).toMatchObject({ term: 't-b' });
    expect(attrSig(d2, 'a-nm')).toEqual(SIG('t-b', 'd'.repeat(64)));
  });
  it('[TP6302c-RR1-01] 엔터티 두 항목 — ① T-A → T-B 뒤 ② set.term 없음 · T-A 서명은 쓰지 않는다 / T-B 서명이면 갱신', () => {
    const d = doc0();
    setEntityStd(d, 'e-cust', { term: 'et-a', sig: SIG('et-a', 'c'.repeat(64)) });
    bulkKind.build(d, req([
      item(d, 'entity', 'e-cust', 'apply_term', { term: 'et-b' }, SIG('et-b')),
      item(d, 'entity', 'e-cust', 'apply_term', { phys: 'TB_CUST2' }, SIG('et-a', 'd'.repeat(64))),
    ]), CTX);
    expect(toDdlExtra(toSnapshot(d)).entities?.['e-cust']).toMatchObject({ term: 'et-b' });
    expect(entSig(d)).toEqual(SIG('et-b'));
    const d2 = doc0();
    setEntityStd(d2, 'e-cust', { term: 'et-a', sig: SIG('et-a', 'c'.repeat(64)) });
    bulkKind.build(d2, req([
      item(d2, 'entity', 'e-cust', 'apply_term', { term: 'et-b' }, SIG('et-b')),
      item(d2, 'entity', 'e-cust', 'apply_term', { phys: 'TB_CUST2' }, SIG('et-b', 'd'.repeat(64))),
    ]), CTX);
    expect(toDdlExtra(toSnapshot(d2)).entities?.['e-cust']).toMatchObject({ term: 'et-b' });
    expect(entSig(d2)).toEqual(SIG('et-b', 'd'.repeat(64)));
  });
});
