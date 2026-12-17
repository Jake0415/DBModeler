// T-P6-303 영역 옮기기 · 복제의 작업본 변경(D-185 · D-186) — 묶음 종류 area_retype · area_clone · area_revert의 형식 검사와 순수 문서 변경 함수.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  AREA_DOC_MAX_ITEMS, AREA_HOLD_TTL_MS, BATCH_KINDS, addEntity, addRelation, addView, addMemo, applyAreaClone, applyAreaRetype, applyAreaUndo, attrsOf, clearAreaDoc, createDoc,
  areaHoldPath, entitiesMap, isAreaDocEmpty, isAreaDocKind, newIssuesSince, parseAreaHoldRequest, parseBatchReply, parseBatchRequest, readEntityById, relationsMap, structureBaseline, toSnapshot, viewsMap,
  type AreaRetypePayload,
} from '../src/index.js';

const A = '11111111-1111-4111-8111-111111111111'; // 옮기는 · 복제 원본 영역
const B = '22222222-2222-4222-8222-222222222222'; // 참조 원본(원래 시스템)
const B2 = '33333333-3333-4333-8333-333333333333'; // B의 대상 시스템 복제본
const C = '44444444-4444-4444-8444-444444444444'; // 대상에 없는 참조 원본(복제에서 뺀다)
const N = '55555555-5555-4555-8555-555555555555'; // 새 복제 영역

/** 원본 문서 — e1(속성 a1 VARCHAR2(20) · a2 NUMBER(10,2)) · e2 · r1(B 참조 · ver 3) · r2(C 참조) · 관계 e1→e2 · e2→r2 · 보기 · 메모 */
function source(): Y.Doc {
  const d = createDoc({ systemCode: 'SYS1', area: A, ver: 2 });
  addEntity(d, { id: 'e1', name: '주문', phys: 'ORDR', attrs: [{ id: 'a1', name: '주문번호', phys: 'ORDR_NO', type: 'VARCHAR2', len: 20 }, { id: 'a2', name: '금액', phys: 'AMT', type: 'NUMBER', len: 10, scale: 2 }] });
  addEntity(d, { id: 'e2', name: '주문상세', phys: 'ORDR_DTL', attrs: [{ id: 'b1', name: '순번', phys: 'SEQ', type: 'NUMBER', len: 5 }] });
  addEntity(d, { id: 'r1', name: '고객', phys: 'CUST', ref: { area: B, id: 'x1', ver: 3 }, attrs: [{ id: 'c1', name: '고객번호', phys: 'CUST_NO', type: 'VARCHAR2', len: 10 }] });
  addEntity(d, { id: 'r2', name: '상품', phys: 'PROD', ref: { area: C, id: 'y1', ver: 1 }, attrs: [{ id: 'd1', name: '상품번호', phys: 'PROD_NO', type: 'VARCHAR2', len: 10 }] });
  addRelation(d, { id: 'rel1', from: 'e1', to: 'e2', kind: 'id', fk: [{ child: 'b1', parent: 'a1' }] });
  addRelation(d, { id: 'rel2', from: 'r2', to: 'e2', kind: 'nonid' });
  addView(d, { id: 'v1', name: '전체', pos: [{ entity: 'e1', x: 1, y: 2 }, { entity: 'r2', x: 3, y: 4 }], hide: ['rel2'] });
  addMemo(d, { id: 'm1', text: '메모', view: 'v1', x: 5, y: 6 });
  return d;
}

const attr = (d: Y.Doc, e: string, a: string) => attrsOf(d, e)!.get(a)!;
const base = { requestKey: '', baseSeq: 0, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u1', name: '김', sessRev: 0 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'k', target: 't', why: '', sysCode: 'SYS1' } };

describe('T-P6-303 묶음 종류 · 형식 검사', () => {
  it('BATCH_KINDS에 area_retype · area_clone · area_revert가 있다(area_relink는 area_retype의 relink로 묶음)', () => {
    for (const k of ['area_retype', 'area_clone', 'area_revert']) { expect(BATCH_KINDS).toContain(k); expect(isAreaDocKind(k)).toBe(true); }
    expect(isAreaDocKind('move')).toBe(false);
  });

  const retype = (payload: unknown, requestKey = `area_move:${A}:3`) => parseBatchRequest({ ...base, kind: 'area_retype', requestKey, payload });
  const okP: AreaRetypePayload = { retype: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null }], relink: [{ from: B, to: B2, toName: '고객(복제)' }] };

  it('area_retype — 바른 요청은 받고 요청 키 접두(area_move: · area_relink:)만 받는다', () => {
    expect(retype(okP)?.payload).toEqual(okP);
    expect(retype(okP, `area_relink:${A}:abc`)).not.toBeNull();
    expect(retype(okP, `bulk:${A}`)).toBeNull();
    expect(parseBatchRequest({ ...base, kind: 'area_retype', requestKey: `area_move:${A}:3`, expect: { importBatchId: A, importBatchRev: 1 }, payload: okP })).toBeNull();
  });

  it('area_retype — 알 수 없는 키 · 틀린 형 · 상한 넘음은 거절', () => {
    expect(retype({ ...okP, extra: 1 })).toBeNull();
    expect(retype({ retype: [{ ...okP.retype[0], x: 1 }], relink: [] })).toBeNull();
    expect(retype({ retype: [{ ...okP.retype[0], len: -1 }], relink: [] })).toBeNull();
    expect(retype({ retype: [{ ...okP.retype[0], len: 1.5 }], relink: [] })).toBeNull();
    expect(retype({ retype: [{ ...okP.retype[0], type: '' }], relink: [] })).toBeNull();
    expect(retype({ retype: [{ ...okP.retype[0], type: 'x'.repeat(101) }], relink: [] })).toBeNull();
    expect(retype({ retype: [], relink: [{ from: 'nope', to: B2, toName: 'x' }] })).toBeNull();
    expect(retype({ retype: [], relink: [{ from: B, to: B, toName: 'x' }] })).toBeNull();
    expect(retype({ retype: [], relink: [{ from: B, to: B2, toName: 'x'.repeat(201) }] })).toBeNull();
    expect(retype({ retype: [] })).toBeNull();
    expect(retype({ retype: Array.from({ length: AREA_DOC_MAX_ITEMS + 1 }, () => okP.retype[0]), relink: [] })).toBeNull();
    expect(retype({ retype: Array.from({ length: AREA_DOC_MAX_ITEMS }, () => okP.retype[0]), relink: [] })).not.toBeNull();
  });

  it('area_clone — from 문서 · dropRefsTo 형식, 요청 키 area_clone:', () => {
    const p = { from: { areaId: A, ver: 2 }, retype: [], relink: [], dropRefsTo: [C] };
    const clone = (payload: unknown, requestKey = `area_clone:${A}:k1`) => parseBatchRequest({ ...base, kind: 'area_clone', requestKey, payload });
    expect(clone(p)?.payload).toEqual(p);
    expect(clone(p, `area_move:${A}:1`)).toBeNull();
    expect(clone({ ...p, from: { areaId: A, ver: 0 } })).toBeNull();
    expect(clone({ ...p, from: { areaId: A, ver: 2, x: 1 } })).toBeNull();
    expect(clone({ ...p, dropRefsTo: ['nope'] })).toBeNull();
    expect(clone({ ...p, dropRefsTo: undefined })).toBeNull();
  });

  it('area_revert — of = 되돌릴 묶음 요청 키, 요청 키 = area_revert:<of>', () => {
    const of = `area_move:${A}:3`;
    const rv = (payload: unknown, requestKey = `area_revert:${of}`) => parseBatchRequest({ ...base, kind: 'area_revert', requestKey, payload });
    expect(rv({ of })?.payload).toEqual({ of });
    expect(rv({ of: `area_clone:${A}:k` }, `area_revert:area_clone:${A}:k`)).not.toBeNull();
    expect(rv({ of }, `area_revert:${of}x`)).toBeNull();
    expect(rv({ of: `bulk:${A}` }, `area_revert:bulk:${A}`)).toBeNull();
    expect(rv({ of, x: 1 })).toBeNull();
  });
});

describe('T-P6-303 응답 areaDoc · 막기 요청 형식', () => {
  const r0 = { seqFrom: 1, seqTo: 1, changeBatchId: A, createdIds: [], linkedRelIds: [], replayed: false };
  it('parseBatchReply — areaDoc 세 수(0 이상 정수)만, 틀리면 null', () => {
    expect(parseBatchReply({ ...r0, areaDoc: { converted: 1, relinked: 2, dropped: 0 } })?.areaDoc).toEqual({ converted: 1, relinked: 2, dropped: 0 });
    expect(parseBatchReply(r0)?.areaDoc).toBeUndefined();
    expect(parseBatchReply({ ...r0, areaDoc: { converted: -1, relinked: 0, dropped: 0 } })).toBeNull();
    expect(parseBatchReply({ ...r0, areaDoc: { converted: 1, relinked: 0 } })).toBeNull();
    expect(parseBatchReply({ ...r0, areaDoc: { converted: 1, relinked: 0, dropped: 0, x: 1 } })).toBeNull();
    expect(parseBatchReply({ ...r0, areaDoc: null })).toBeNull();
  });
  it('parseAreaHoldRequest — 키는 area_* 묶음 키, 문서 2개까지, 알 수 없는 키 거절', () => {
    const ok = { key: `area_move:${A}:1`, on: true, docs: [{ areaId: A, ver: 1 }] };
    expect(parseAreaHoldRequest(ok)).toEqual(ok);
    expect(areaHoldPath('/internal/v1')).toBe('/internal/v1/area-docs/holds');
    expect(parseAreaHoldRequest({ ...ok, key: `bulk:${A}` })).toBeNull();
    expect(parseAreaHoldRequest({ ...ok, on: 'yes' })).toBeNull();
    expect(parseAreaHoldRequest({ ...ok, docs: [ok.docs[0], ok.docs[0], ok.docs[0]] })).toBeNull();
    expect(parseAreaHoldRequest({ ...ok, docs: [{ areaId: 'x', ver: 1 }] })).toBeNull();
    expect(parseAreaHoldRequest({ ...ok, extra: 1 })).toBeNull();
    expect(parseAreaHoldRequest(null)).toBeNull();
  });
});

describe('T-P6-303 applyAreaRetype — 타입 바꾸기 · 참조 다시 잇기', () => {
  it('바꾼 수만 센다 — 없는 · 지운 · 참조 사본 속성과 이미 같은 값은 세지 않고, null은 칸을 비운다', () => {
    const d = source();
    const r = applyAreaRetype(d, {
      retype: [
        { entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null },
        { entityId: 'e1', attrId: 'a2', type: 'NUMERIC', len: null, scale: null },
        { entityId: 'e2', attrId: 'b1', type: 'NUMBER', len: 5, scale: null }, // 같은 값
        { entityId: 'zz', attrId: 'a1', type: 'X', len: null, scale: null }, // 없는 엔터티
        { entityId: 'e1', attrId: 'zz', type: 'X', len: null, scale: null }, // 없는 속성
        { entityId: 'r1', attrId: 'c1', type: 'X', len: null, scale: null }, // 참조 사본
      ],
      relink: [],
    });
    expect(r.converted).toBe(2);
    expect(attr(d, 'e1', 'a1').get('type')).toBe('VARCHAR');
    expect(attr(d, 'e1', 'a2').get('len')).toBeNull();
    expect(attr(d, 'e1', 'a2').get('scale')).toBeNull();
    expect(attr(d, 'r1', 'c1').get('type')).toBe('VARCHAR2');
    expect(r.undo.attrs).toEqual([
      { entityId: 'e1', attrId: 'a1', type: 'VARCHAR2', len: 20, scale: null },
      { entityId: 'e1', attrId: 'a2', type: 'NUMBER', len: 10, scale: 2 },
    ]);
  });

  it('참조 다시 잇기 — ref.area = from인 살아 있는 참조 사본을 to로(같은 id · 판 없음 = 대기), 쓰기 검증 통과', () => {
    const d = source();
    const b = structureBaseline(d);
    const r = applyAreaRetype(d, { retype: [], relink: [{ from: B, to: B2, toName: '고객' }] });
    expect(r.relinked).toBe(1);
    expect(readEntityById(d, 'r1')!.ref).toEqual({ area: B2, id: 'x1' });
    expect(readEntityById(d, 'r2')!.ref).toEqual({ area: C, id: 'y1', ver: 1 });
    expect(r.undo.refs).toEqual([{ entityId: 'r1', ref: { area: B, id: 'x1', ver: 3 } }]);
    expect(newIssuesSince(b, d, r.validate)).toEqual([]);
    expect(newIssuesSince(b, d, {}).map((i) => i.code)).toContain('ref-modified');
  });

  it('멱등 — 두 번째 적용은 바꾼 수 0 · 문서 갱신 없음', () => {
    const d = source();
    const p: AreaRetypePayload = { retype: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null }], relink: [{ from: B, to: B2, toName: '고객' }] };
    applyAreaRetype(d, p);
    let n = 0;
    d.on('update', () => { n += 1; });
    const r = applyAreaRetype(d, p);
    expect([r.converted, r.relinked, n]).toEqual([0, 0, 0]);
  });

  it('되돌리기 — 변경 전 값으로 복원(판 포함), 쓰기 검증은 refRevert로 통과', () => {
    const d = source();
    const before = toSnapshot(d);
    const r = applyAreaRetype(d, { retype: [{ entityId: 'e1', attrId: 'a2', type: 'NUMERIC', len: null, scale: null }], relink: [{ from: B, to: B2, toName: '고객' }] });
    const b = structureBaseline(d);
    const u = applyAreaUndo(d, r.undo);
    expect(u.restored).toBe(2);
    expect(toSnapshot(d)).toEqual(before);
    expect(newIssuesSince(b, d, u.validate)).toEqual([]);
    expect(newIssuesSince(b, d, {}).map((i) => i.code)).toContain('ref-modified');
  });
});

describe('T-P6-303 applyAreaClone — 빈 새 문서로 복사', () => {
  it('복사 + 타입 바꾸기 + 다시 잇기, dropRefsTo의 참조 엔터티와 거기 닿는 관계 · 보기 자리 · 숨김 제외', () => {
    const src = source();
    const t = createDoc({ systemCode: 'SYS2', area: N, ver: 1 });
    const r = applyAreaClone(t, src, {
      retype: [{ entityId: 'e1', attrId: 'a1', type: 'VARCHAR', len: 20, scale: null }, { entityId: 'r2', attrId: 'd1', type: 'X', len: null, scale: null }],
      relink: [{ from: B, to: B2, toName: '고객' }], dropRefsTo: [C],
    });
    expect(r).toEqual({ ok: true, converted: 1, relinked: 1, dropped: 1, copied: 3 });
    const s = toSnapshot(t);
    expect(s.meta).toEqual({ systemCode: 'SYS2', area: N, ver: 1 });
    expect(s.entities.map((e) => e.id).sort()).toEqual(['e1', 'e2', 'r1']);
    expect(s.relations.map((x) => x.id)).toEqual(['rel1']);
    expect(s.views[0]!.pos).toEqual([{ entity: 'e1', x: 1, y: 2 }]);
    expect(s.views[0]!.hide).toBeUndefined();
    expect(s.memos.map((m) => m.id)).toEqual(['m1']);
    expect(readEntityById(t, 'r1')!.ref).toEqual({ area: B2, id: 'x1' });
    expect(attr(t, 'e1', 'a1').get('type')).toBe('VARCHAR');
    expect(attr(src, 'e1', 'a1').get('type')).toBe('VARCHAR2'); // 원본 그대로
  });

  it('지운 항목 · 물리 반영 기준은 복사하지 않는다', () => {
    const src = source();
    entitiesMap(src).get('e2')!.set('del', { at: 't', by: 'u', grp: 'g' });
    const t = createDoc({ systemCode: 'SYS2', area: N, ver: 1 });
    const r = applyAreaClone(t, src, { retype: [], relink: [], dropRefsTo: [] });
    expect(r.ok && r.copied).toBe(3);
    expect(entitiesMap(t).has('e2')).toBe(false);
    expect(relationsMap(t).size).toBe(0); // 두 관계 모두 e2에 닿음
  });

  it('비어 있지 않은 대상은 거절(문서 그대로) — 지운 항목만 있어도 비어 있지 않음', () => {
    const src = source();
    const t = createDoc({ systemCode: 'SYS2', area: N, ver: 1 });
    addEntity(t, { id: 'q', name: 'q' });
    entitiesMap(t).get('q')!.set('del', { at: 't', by: 'u', grp: 'g' });
    expect(isAreaDocEmpty(t)).toBe(false);
    const sv = Y.encodeStateVector(t);
    expect(applyAreaClone(t, src, { retype: [], relink: [], dropRefsTo: [] })).toEqual({ ok: false, reason: 'not_empty' });
    expect(Y.encodeStateVector(t)).toEqual(sv);
  });

  it('[TP6303-06] 공통 엔터티(lib) 등록은 복제본에 따라가지 않는다 — 원본 그대로, 쓰기 검증(lib-modified) 통과', () => {
    const src = source();
    entitiesMap(src).get('e1')!.set('lib', true);
    const t = createDoc({ systemCode: 'SYS2', area: N, ver: 1 });
    const b = structureBaseline(t);
    const r = applyAreaClone(t, src, { retype: [], relink: [], dropRefsTo: [C] });
    expect(r.ok && r.copied).toBe(3);
    expect(entitiesMap(t).get('e1')!.get('lib')).toBeUndefined();
    expect(readEntityById(t, 'e1')!.name).toBe('주문');
    expect(entitiesMap(src).get('e1')!.get('lib')).toBe(true);
    expect(newIssuesSince(b, t, {}).map((i) => i.code)).toEqual([]);
  });

  it('[TP6303-05] AREA_HOLD_TTL_MS(작업본 막기 기한)는 api 복구 대기 나이(120초)보다 길다', () => {
    expect(AREA_HOLD_TTL_MS).toBeGreaterThan(120_000 + 2 * 20_000);
  });

  it('비우기 — 복제한 문서를 다시 빈 문서로(clearAreaDoc), 메타는 그대로', () => {
    const t = createDoc({ systemCode: 'SYS2', area: N, ver: 1 });
    applyAreaClone(t, source(), { retype: [], relink: [], dropRefsTo: [C] });
    expect(clearAreaDoc(t)).toBe(3 + 1 + 1 + 1);
    expect(isAreaDocEmpty(t)).toBe(true);
    expect(viewsMap(t).size).toBe(0);
    expect(toSnapshot(t).meta.area).toBe(N);
    expect(clearAreaDoc(t)).toBe(0);
  });
});
