// 스냅샷 왕복 · 정규화(§13.1 — 지운 항목은 스냅샷 · 제출본 해시 · DDL에서 제외) · type · len · scale 분리(M-8)
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { SCHEMA_VER, addAttr, addMemo, addRelation, addView, canonicalize, fromSnapshot, liveItems, toSnapshot } from '../src/index.js';
import { META, sample } from './fixtures.js';

function rich() {
  const s = sample();
  addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'nonid', name: '주문함', fk: [{ child: s.ordCust, parent: s.custNo }] });
  addView(s.doc, { id: 'v1', name: '기본', pos: [{ entity: s.ord, x: 300, y: 0 }, { entity: s.cust, x: 0, y: 0 }] });
  addMemo(s.doc, { id: 'm1', text: '검토 필요', view: 'v1', x: 10, y: 20 });
  return s;
}

describe('스냅샷 왕복', () => {
  it('[RP-R01] fromSnapshot(toSnapshot(d))의 toSnapshot이 원래와 같다(안정 id 유지)', () => {
    const { doc } = rich();
    const s1 = toSnapshot(doc);
    const d2 = fromSnapshot(s1);
    expect(toSnapshot(d2)).toEqual(s1);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(s1));
    expect(s1.schemaVer).toBe(SCHEMA_VER);
    expect(s1.meta).toEqual(META);
    expect(s1.entities.map((e) => e.id)).toEqual(['e-cust', 'e-ord']);
    expect(s1.relations[0]).toMatchObject({ id: 'r1', from: 'e-cust', to: 'e-ord', fk: [{ child: 'a-ord-cust', parent: 'a-cust-no' }] });
  });

  it('[RP-R01] 지운(del) 엔터티 · 속성 · 관계 · 보기 · 메모는 스냅샷에서 빠진다', () => {
    const s = rich();
    const del = { at: '2026-12-07T00:00:00Z', by: 'u1', grp: 'g1' };
    const ents = s.doc.getMap('entities');
    s.doc.transact(() => {
      ((ents.get(s.ord) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ord-amt')!.set('del', del);
      (s.doc.getMap('memos').get('m1') as Y.Map<unknown>).set('del', del);
    });
    let snap = toSnapshot(s.doc);
    expect(snap.entities[1]!.attrs.map((a) => a.id)).toEqual(['a-ord-no', 'a-ord-cust']);
    expect(snap.memos).toEqual([]);
    s.doc.transact(() => {
      (ents.get(s.ord) as Y.Map<unknown>).set('del', del);
      (s.doc.getMap('relations').get('r1') as Y.Map<unknown>).set('del', del);
      (s.doc.getMap('views').get('v1') as Y.Map<unknown>).set('del', del);
    });
    snap = toSnapshot(s.doc);
    expect(snap.entities.map((e) => e.id)).toEqual(['e-cust']);
    expect(snap.relations).toEqual([]);
    expect(snap.views).toEqual([]);
    expect(JSON.stringify(snap)).not.toContain('"del"');
  });

  it('보기의 배치는 살아 있는 엔터티만 · 엔터티 id 순서로 남고, 지운 속성을 가리키는 FK 짝은 빠진다', () => {
    const s = rich();
    s.doc.transact(() => {
      (s.doc.getMap('entities').get(s.ord) as Y.Map<unknown>).set('del', { at: 't', by: 'u', grp: 'g' });
    });
    expect(liveItems(s.doc).views[0]!.pos).toEqual([{ entity: 'e-cust', x: 0, y: 0 }]);
    const t = rich();
    ((t.doc.getMap('entities').get(t.ord) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get(t.ordCust)!.set('del', { at: 't', by: 'u', grp: 'g' });
    expect(liveItems(t.doc).relations[0]!.fk).toEqual([]);
  });

  it('속성 순서는 ord · id 순서로 고정되고 스냅샷에는 ord 값 대신 배열 순서만 남는다', () => {
    const s = sample();
    addAttr(s.doc, s.cust, { id: 'a-first', name: '앞', phys: 'FIRST', ord: -5 });
    const ids = toSnapshot(s.doc).entities[0]!.attrs.map((a) => a.id);
    expect(ids).toEqual(['a-first', 'a-cust-no', 'a-cust-nm']);
    expect(JSON.stringify(toSnapshot(s.doc))).not.toContain('"ord"');
    expect(toSnapshot(fromSnapshot(toSnapshot(s.doc))).entities[0]!.attrs.map((a) => a.id)).toEqual(ids);
  });
});

describe('속성 타입 type · len · scale 분리(M-8)', () => {
  it('type(논리 타입 축약) · len · scale을 따로 보존하고 물리 타입 문자열을 만들지 않는다', () => {
    const { doc } = sample();
    const attrs = toSnapshot(fromSnapshot(toSnapshot(doc))).entities[1]!.attrs;
    expect(attrs.find((a) => a.id === 'a-ord-amt')).toMatchObject({ type: 'N', len: 15, scale: 2 });
    expect(attrs.find((a) => a.id === 'a-ord-no')).toMatchObject({ type: 'V', len: 20, scale: null });
    expect(JSON.stringify(attrs)).not.toMatch(/\(\d+/);
  });

  it('타입 미정은 type · len · scale 모두 null로 남는다', () => {
    const s = sample();
    addAttr(s.doc, s.cust, { id: 'a-x', name: '미정', phys: 'X' });
    expect(toSnapshot(s.doc).entities[0]!.attrs.find((a) => a.id === 'a-x')).toMatchObject({ type: null, len: null, scale: null, pk: false, nn: false, dom: null, desc: '', imp: null });
  });
});

describe('canonicalize', () => {
  it('[RP-R01] 같은 내용이면 키 삽입 순서 · 복제본과 상관없이 같은 문자열이다', () => {
    const { doc } = rich();
    const snap = toSnapshot(doc);
    const shuffled = JSON.parse(JSON.stringify(snap, Object.keys(snap).reverse()));
    const rev = (o: unknown): unknown => Array.isArray(o) ? o.map(rev) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).reverse().map(([k, v]) => [k, rev(v)])) : o;
    expect(canonicalize(rev(snap) as typeof snap)).toBe(canonicalize(snap));
    expect(shuffled).toBeTruthy();
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    expect(canonicalize(toSnapshot(other))).toBe(canonicalize(snap));
  });

  it('숫자 표현 · 유니코드 정규형을 고정하고 유한하지 않은 숫자는 거부한다', () => {
    expect(canonicalize({ b: 1.0, a: -0, c: 1e21, d: '한글' })).toBe(canonicalize({ d: '한글'.normalize('NFD'), c: 1e21, a: 0, b: 1 }));
    expect(canonicalize({ a: [3, 1], u: undefined, n: null })).toBe('{"a":[3,1],"n":null}');
    expect(() => canonicalize({ x: Number.NaN })).toThrow(/유한/);
    expect(() => canonicalize({ x: Infinity })).toThrow(/유한/);
  });

  it('내용이 다르면 다른 문자열이다', () => {
    const a = toSnapshot(rich().doc);
    const s = rich();
    addAttr(s.doc, s.cust, { name: '추가', phys: 'ADD_COL' });
    expect(canonicalize(toSnapshot(s.doc))).not.toBe(canonicalize(a));
  });
});
