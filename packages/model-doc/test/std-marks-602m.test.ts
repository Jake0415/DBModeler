// T-P2-602m — 표준 표시 · 빈 계약 칸(선택 칸): 쓰기 → toSnapshot → fromSnapshot 왕복 · 값 없음 = 칸 생략 · 정규화 해시 보존 ·
// 쓰기 함수(한 transact) · toDdlExtra 대응표 · 표준 상태 상수가 domain과 같음 · 쓰기 검증(형식이 틀린 칸만 거부)
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { STD_STATUSES } from '../../domain/src/outputs.js';
import type { DdlExtra } from '../../rules/src/ddl.js';
import {
  DOC_STD_STATUSES, addAttr, addEntity, addMemo, addRelation, addView, canonicalize, checkStructure, entitiesMap, fromSnapshot,
  relationsMap, setAttrStd, setEntityKeys, setEntityStd, setRelationMarks, toDdlExtra, toSnapshot, validateUpdate,
} from '../src/index.js';
import { clone, countUpdates, sample } from './fixtures.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function rich() {
  const s = sample();
  addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'nonid', name: '주문함', fk: [{ child: s.ordCust, parent: s.custNo }] });
  addView(s.doc, { id: 'v1', name: '기본', pos: [{ entity: s.ord, x: 300, y: 0 }, { entity: s.cust, x: 0, y: 0 }] });
  addMemo(s.doc, { id: 'm1', text: '검토 필요', view: 'v1', x: 10, y: 20 });
  return s;
}

/** 칸을 모두 채운 문서 — 엔터티 셋(고객 · 주문 · 배송) · 고객에서 나가는 관계 둘을 배타로 */
function marked() {
  const s = rich();
  const ship = addEntity(s.doc, {
    id: 'e-ship', name: '배송', phys: 'TB_SHIP', reqDoc: 'REQ-2', term: 't-ship',
    attrs: [{ id: 'a-ship-no', name: '배송번호', phys: 'SHIP_NO', pk: true, s: 'ok', term: 't-ship-no' }, { id: 'a-ship-cust', name: '고객번호', phys: 'CUST_NO', s: 'req', reqDoc: 'REQ-3' }],
    ix: [{ n: 'TB_SHIP_IX90', c: ['a-ship-cust'] }], uks: [['a-ship-no', 'a-ship-cust']],
  });
  addRelation(s.doc, { id: 'r2', from: s.cust, to: ship, kind: 'nonid', xg: 'x1', noFk: '이력 보관용 — FK 없음' });
  setRelationMarks(s.doc, 'r1', { xg: 'x1' });
  setAttrStd(s.doc, s.cust, s.custNo, { s: 'ex', exReason: '레거시 열', term: 't-cust-no' });
  setEntityStd(s.doc, s.cust, { reqDoc: 'REQ-1', term: 't-cust' });
  addEntity(s.doc, { id: 'e-ref', name: '참조', ref: { area: 'a-x', id: 'e-x', ver: 3 } });
  return { ...s, ship };
}

describe('[F-498][D-050] 선택 칸 왕복', () => {
  it('[F-498][F-008] 칸마다 쓰기 → toSnapshot에 나오고 → fromSnapshot 왕복이 같은 스냅샷 · 같은 정규화 문자열', () => {
    const { doc, cust, custNo } = marked();
    const s1 = toSnapshot(doc);
    const ec = s1.entities.find((e) => e.id === cust)!;
    expect(ec).toMatchObject({ reqDoc: 'REQ-1', term: 't-cust' });
    expect(ec.attrs.find((a) => a.id === custNo)).toMatchObject({ s: 'ex', exReason: '레거시 열', term: 't-cust-no' });
    const es = s1.entities.find((e) => e.id === 'e-ship')!;
    expect(es).toMatchObject({ reqDoc: 'REQ-2', term: 't-ship', ix: [{ n: 'TB_SHIP_IX90', c: ['a-ship-cust'] }], uks: [['a-ship-no', 'a-ship-cust']] });
    expect(es.attrs).toMatchObject([{ id: 'a-ship-no', s: 'ok', term: 't-ship-no' }, { id: 'a-ship-cust', s: 'req', reqDoc: 'REQ-3' }]);
    expect(s1.relations.find((r) => r.id === 'r1')).toMatchObject({ xg: 'x1' });
    expect(s1.relations.find((r) => r.id === 'r2')).toMatchObject({ xg: 'x1', noFk: '이력 보관용 — FK 없음' });
    expect(s1.entities.find((e) => e.id === 'e-ref')!.ref).toEqual({ area: 'a-x', id: 'e-x', ver: 3 });
    const s2 = toSnapshot(fromSnapshot(s1));
    expect(s2).toEqual(s1);
    expect(canonicalize(s2)).toBe(canonicalize(s1));
    // 다른 복제본에도 같은 값(Y 갱신으로 옮겨진다)
    expect(toSnapshot(clone(doc))).toEqual(s1);
  });

  it('[D-050] 값 없음(입력 생략 · null · 빈 문자열 · 빈 목록) = 칸 생략', () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-x', name: 'X', reqDoc: '', term: null, ix: [], uks: null, ref: { area: 'a', id: 'b' }, attrs: [{ id: 'a-x', name: 'x', s: null, reqDoc: '', exReason: null, term: '' }] });
    addRelation(s.doc, { id: 'r-x', from: s.cust, to: 'e-x', kind: 'nonid', xg: '', noFk: null });
    const snap = toSnapshot(s.doc);
    const e = snap.entities.find((x) => x.id === 'e-x')!;
    for (const k of ['reqDoc', 'term', 'ix', 'uks']) expect(e).not.toHaveProperty(k);
    expect(e.ref).toEqual({ area: 'a', id: 'b' });
    for (const k of ['s', 'reqDoc', 'exReason', 'term']) expect(e.attrs[0]).not.toHaveProperty(k);
    const r = snap.relations.find((x) => x.id === 'r-x')!;
    expect(r).not.toHaveProperty('xg');
    expect(r).not.toHaveProperty('noFk');
    // 원래 엔터티 · 속성에도 새 칸이 없다
    for (const ent of snap.entities.filter((x) => x.id !== 'e-x')) {
      expect(Object.keys(ent).sort()).toEqual(['attrs', 'desc', 'id', 'imp', 'name', 'phys', 'ref']);
      for (const a of ent.attrs) expect(Object.keys(a).sort()).toEqual(['desc', 'dom', 'id', 'imp', 'len', 'name', 'nn', 'phys', 'pk', 'scale', 'type']);
    }
  });

  it('[D-050] 형식이 틀린 저장 값(모르는 표준 상태 · 숫자 · 모양이 틀린 ix · uks · ref.ver)은 읽지 않는다(칸 없음)', () => {
    const s = sample();
    const e = entitiesMap(s.doc).get(s.cust)!;
    const a = (e.get('attrs') as Y.Map<Y.Map<unknown>>).get(s.custNo)!;
    s.doc.transact(() => {
      a.set('s', 'bogus'); a.set('reqDoc', 7); a.set('term', ['t']);
      e.set('ix', [{ n: 'X' }]); e.set('uks', 'a'); e.set('term', 1);
      e.set('ref', { area: 'a', id: 'b', ver: 'v3' });
    });
    const snap = toSnapshot(s.doc).entities.find((x) => x.id === s.cust)!;
    for (const k of ['ix', 'uks', 'term']) expect(snap).not.toHaveProperty(k);
    expect(snap.ref).toEqual({ area: 'a', id: 'b' });
    for (const k of ['s', 'reqDoc', 'term']) expect(snap.attrs.find((x) => x.id === s.custNo)).not.toHaveProperty(k);
  });

  it('[F-498] ix · uks는 살아 있는 속성 id만 남기고, 비면 칸이 빠진다', () => {
    const s = sample();
    setEntityKeys(s.doc, s.ord, { ix: [{ n: 'TB_ORD_IX90', c: [s.ordCust, 'a-gone'] }, { n: 'TB_ORD_IX91', c: ['a-gone'] }], uks: [[s.ordNo, 'a-gone'], ['a-gone']] });
    const ord = toSnapshot(s.doc).entities.find((x) => x.id === s.ord)!;
    expect(ord.ix).toEqual([{ n: 'TB_ORD_IX90', c: [s.ordCust] }]);
    expect(ord.uks).toEqual([[s.ordNo]]);
  });
});

describe('[D-050] 정규화 해시 보존', () => {
  it('[D-050] 새 칸이 없는 기존 문서 · 확정본 스냅샷의 정규화 문자열 해시가 바뀌지 않는다(바꾸기 전 코드에서 뜬 값)', () => {
    const { doc } = rich();
    const snap = toSnapshot(doc);
    expect(sha(canonicalize(snap))).toBe('995501199e33a053ca69114ca7a8ca72787b4e9abd7882a3e60cad65035763ef');
    expect(sha(canonicalize(toSnapshot(fromSnapshot(snap))))).toBe('995501199e33a053ca69114ca7a8ca72787b4e9abd7882a3e60cad65035763ef');
  });
});

describe('[D-050] 표준 표시 쓰기 함수', () => {
  it('[D-050] setAttrStd — 준 칸만 바꾸고(없는 키는 그대로) null · 빈 문자열이면 지운다 · 갱신 하나(한 transact)', () => {
    const s = sample();
    expect(countUpdates(s.doc, () => setAttrStd(s.doc, s.cust, s.custNo, { s: 'req', reqDoc: 'REQ-9', term: 't-1' }))).toBe(1);
    expect(toSnapshot(s.doc).entities[0]!.attrs[0]).toMatchObject({ s: 'req', reqDoc: 'REQ-9', term: 't-1' });
    setAttrStd(s.doc, s.cust, s.custNo, { s: 'ex', exReason: '사유', reqDoc: null });
    const a = toSnapshot(s.doc).entities[0]!.attrs[0]!;
    expect(a).toMatchObject({ s: 'ex', exReason: '사유', term: 't-1' });
    expect(a).not.toHaveProperty('reqDoc');
    setAttrStd(s.doc, s.cust, s.custNo, { s: undefined, exReason: '', term: null });
    const b = toSnapshot(s.doc).entities[0]!.attrs[0]!;
    for (const k of ['s', 'exReason', 'term', 'reqDoc']) expect(b).not.toHaveProperty(k);
  });

  it('[D-050] setEntityStd · setEntityKeys · setRelationMarks(여러 관계를 한 갱신으로 — 배타 묶기 · 해제)', () => {
    const s = rich();
    addRelation(s.doc, { id: 'r2', from: s.cust, to: s.ord, kind: 'nonid' });
    expect(countUpdates(s.doc, () => setEntityStd(s.doc, s.ord, { reqDoc: 'REQ-1', term: 't-ord' }))).toBe(1);
    expect(countUpdates(s.doc, () => setRelationMarks(s.doc, ['r1', 'r2'], { xg: 'x9' }))).toBe(1);
    setEntityKeys(s.doc, s.ord, { ix: [{ n: 'TB_ORD_IX90', c: [s.ordCust] }], uks: [[s.ordNo]] });
    setRelationMarks(s.doc, 'r1', { noFk: '사유' });
    let snap = toSnapshot(s.doc);
    expect(snap.entities.find((e) => e.id === s.ord)).toMatchObject({ reqDoc: 'REQ-1', term: 't-ord', ix: [{ n: 'TB_ORD_IX90', c: [s.ordCust] }], uks: [[s.ordNo]] });
    expect(snap.relations.map((r) => [r.id, r.xg, r.noFk])).toEqual([['r1', 'x9', '사유'], ['r2', 'x9', undefined]]);
    setRelationMarks(s.doc, ['r1', 'r2'], { xg: null });
    setEntityStd(s.doc, s.ord, { term: '' });
    setEntityKeys(s.doc, s.ord, { ix: [], uks: null });
    snap = toSnapshot(s.doc);
    expect(snap.relations.every((r) => !('xg' in r))).toBe(true);
    expect(snap.relations[0]).toMatchObject({ noFk: '사유' });
    const ord = snap.entities.find((e) => e.id === s.ord)!;
    for (const k of ['term', 'ix', 'uks']) expect(ord).not.toHaveProperty(k);
    expect(ord.reqDoc).toBe('REQ-1');
  });

  it('[D-050] 없는 · 지운 항목이나 모르는 표준 상태 · 모양이 틀린 ix면 던지고 문서를 바꾸지 않는다', () => {
    const s = rich();
    const del = { at: '2026-12-08T00:00:00Z', by: 'u', grp: 'g' };
    addAttr(s.doc, s.cust, { id: 'a-dead', name: '죽음', del });
    const before = toSnapshot(s.doc);
    expect(() => setAttrStd(s.doc, 'e-none', 'a', { s: 'ok' })).toThrow();
    expect(() => setAttrStd(s.doc, s.cust, 'a-none', { s: 'ok' })).toThrow();
    expect(() => setAttrStd(s.doc, s.cust, 'a-dead', { s: 'ok' })).toThrow();
    expect(() => setAttrStd(s.doc, s.cust, s.custNo, { s: 'bogus' as never })).toThrow();
    expect(() => setEntityStd(s.doc, 'e-none', { term: 't' })).toThrow();
    expect(() => setEntityKeys(s.doc, s.ord, { ix: [{ n: '', c: [] }] })).toThrow();
    expect(() => setEntityKeys(s.doc, s.ord, { uks: [['']] })).toThrow();
    expect(() => setRelationMarks(s.doc, ['r1', 'r-none'], { xg: 'x' })).toThrow();
    expect(() => addEntity(s.doc, { id: 'e-bad', name: 'b', ref: { area: 'a', id: 'b', ver: -1 } })).toThrow();
    expect(() => addAttr(s.doc, s.cust, { name: 'b', s: 'bogus' as never })).toThrow();
    expect(toSnapshot(s.doc)).toEqual(before);
  });
});

describe('[TP2602m-02] 배열이 아닌 ix · uks 입력', () => {
  it('[TP2602m-02] { length: 0 } · 문자열 같은 배열 아닌 값은 던지고 기존 ix · uks를 지우지 않는다(null · 빈 배열만 지움)', () => {
    const s = sample();
    setEntityKeys(s.doc, s.ord, { ix: [{ n: 'TB_ORD_IX90', c: [s.ordCust] }], uks: [[s.ordNo]] });
    const before = toSnapshot(s.doc);
    for (const bad of [{ length: 0 }, '', 'ab', 0, {}]) {
      expect(() => setEntityKeys(s.doc, s.ord, { ix: bad as never })).toThrow();
      expect(() => setEntityKeys(s.doc, s.ord, { uks: bad as never })).toThrow();
      expect(() => addEntity(s.doc, { id: 'e-bad', name: 'b', ix: bad as never })).toThrow();
      expect(() => addEntity(s.doc, { id: 'e-bad', name: 'b', uks: bad as never })).toThrow();
    }
    expect(toSnapshot(s.doc)).toEqual(before);
    setEntityKeys(s.doc, s.ord, { ix: [], uks: null });
    const ord = toSnapshot(s.doc).entities.find((e) => e.id === s.ord)!;
    expect(ord).not.toHaveProperty('ix');
    expect(ord).not.toHaveProperty('uks');
  });
});

describe('[D-050] toDdlExtra — 스냅샷 → rules DdlExtra와 같은 모양', () => {
  it('[D-050] 대응표: attrs(s · exReason · reqDoc · term · def←defaultValue) · entities(uks · reqDoc · term) · relations(noFk), 값이 없는 항목 · 묶음은 생략', () => {
    const m = marked();
    addAttr(m.doc, m.ord, { id: 'a-ord-dt', name: '주문일', defaultValue: 'SYSDATE' });
    const x = toDdlExtra(toSnapshot(m.doc));
    expect(x).toEqual({
      attrs: {
        // domain(← dom) = T-P2-503c 보강
        [m.custNo]: { s: 'ex', exReason: '레거시 열', term: 't-cust-no', domain: 'd-no' },
        'a-ord-dt': { def: 'SYSDATE' },
        'a-ship-no': { s: 'ok', term: 't-ship-no' },
        'a-ship-cust': { s: 'req', reqDoc: 'REQ-3' },
      },
      entities: {
        [m.cust]: { reqDoc: 'REQ-1', term: 't-cust' },
        'e-ship': { reqDoc: 'REQ-2', term: 't-ship', uks: [['a-ship-no', 'a-ship-cust']] },
      },
      relations: { r2: { noFk: '이력 보관용 — FK 없음' } },
    });
    // 표시 칸이 없는 문서 — 속성 도메인(dom → domain, T-P2-503c)만 나온다
    expect(toDdlExtra(toSnapshot(sample().doc))).toEqual({ attrs: { 'a-cust-no': { domain: 'd-no' } } });
    // 602가 rules stdJudge · ddl의 model.extra에 그대로 넣는다 — 구조가 같다(타입 검사: 시험만 rules 타입을 읽는다)
    const asRules: DdlExtra = x;
    expect(asRules.attrs?.[m.custNo]?.s).toBe('ex');
  });
});

describe('[TP2602s-04] toDdlExtra — 엔터티 간 같은 속성 id는 표시를 섞지 않는다', () => {
  it('[TP2602s-04][F-572] 두 엔터티에 같은 속성 id → 그 id의 칸은 extra에서 뺀다(어느 엔터티 것인지 모름 — 표시 없이 이름 판정) · 다른 속성은 그대로', () => {
    const doc = new Y.Doc();
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'x1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 }, { id: 'u1', name: '고객명', phys: 'CUST_NM', type: 'V', len: 10 }] });
    addEntity(doc, { id: 'e2', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'x1', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10 }] });
    setAttrStd(doc, 'e1', 'x1', { s: 'ex', exReason: '외부 칸' });
    setAttrStd(doc, 'e1', 'u1', { s: 'na' });
    expect(toDdlExtra(toSnapshot(doc))).toEqual({ attrs: { u1: { s: 'na' } } });
    // 뒤 엔터티에 표시가 있어도(덮어쓰기 순서와 상관없이) 섞이지 않는다
    setAttrStd(doc, 'e2', 'x1', { s: 'ok', term: 't-ord-no' });
    expect(toDdlExtra(toSnapshot(doc)).attrs?.x1).toBeUndefined();
  });
  it('[TP2602s-R1-03] 같은 속성 id의 기본값(def)도 넣지 않는다 — 다른 엔터티 컬럼에 나가지 않게(DDL은 속성의 defaultValue를 읽는다)', () => {
    const doc = new Y.Doc();
    addEntity(doc, { id: 'e1', name: '고객', phys: 'TB_CUST', attrs: [{ id: 'x1', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, defaultValue: '0' }] });
    addEntity(doc, { id: 'e2', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'x1', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10 }] });
    setAttrStd(doc, 'e1', 'x1', { s: 'ex', exReason: '외부 칸' });
    const snap = toSnapshot(doc);
    expect(toDdlExtra(snap)).toEqual({});
    expect(snap.entities.map((e) => e.attrs[0]!.defaultValue)).toEqual(['0', undefined]);
  });
});

describe('[D-050] 표준 상태 상수', () => {
  it('[D-050] DOC_STD_STATUSES가 @neodb/domain STD_STATUSES와 같다(값 · 순서)', () => {
    expect([...DOC_STD_STATUSES]).toEqual([...STD_STATUSES]);
  });
});

describe('[D-050] 쓰기 검증(collab 편집 검사)', () => {
  it('[D-050] 새 칸이 든 편집은 받고, 형식이 틀린 칸만 format으로 거부한다', () => {
    const s = rich();
    const ok = clone(s.doc);
    setAttrStd(ok, s.cust, s.custNo, { s: 'req', reqDoc: 'REQ-1', term: 't', exReason: 'x' });
    setEntityStd(ok, s.ord, { reqDoc: 'R', term: 't' });
    setEntityKeys(ok, s.ord, { ix: [{ n: 'IX', c: [s.ordCust] }], uks: [[s.ordNo]] });
    setRelationMarks(ok, 'r1', { xg: 'x1', noFk: '사유' });
    addEntity(ok, { id: 'e-ref', name: '참조', ref: { area: 'a', id: 'b', ver: 2 } });
    expect(validateUpdate(s.doc, Y.encodeStateAsUpdate(ok, Y.encodeStateVector(s.doc)))).toEqual({ ok: true, issues: [] });

    const bad = clone(s.doc);
    const e = entitiesMap(bad).get(s.ord)!;
    bad.transact(() => {
      ((e.get('attrs') as Y.Map<Y.Map<unknown>>).get(s.ordNo)!).set('s', 'bogus');
      e.set('ix', [{ n: 1 }]);
      e.set('uks', [[1]]);
      e.set('term', 5);
      relationsMap(bad).get('r1')!.set('xg', 3);
    });
    const r = validateUpdate(s.doc, Y.encodeStateAsUpdate(bad, Y.encodeStateVector(s.doc)));
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code} ${i.path}`).sort()).toEqual([
      `format entities.${s.ord}.attrs.${s.ordNo}.s`, `format entities.${s.ord}.ix`, `format entities.${s.ord}.term`, `format entities.${s.ord}.uks`, 'format relations.r1.xg',
    ]);
    expect(checkStructure(s.doc)).toEqual([]);
  });
});
