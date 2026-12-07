// 제자리 지움 · 되살리기 최소 연산(§13.1 — 지운 엔터티에 걸린 관계는 같은 트랜잭션 · 같은 grp, 되살리기는 양 끝이 살아 있을 때만)
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, addEntity, addRelation, checkStructure, deleteEntity, restoreGroup, toSnapshot } from '../src/index.js';
import { countUpdates, sample } from './fixtures.js';

function chain() {
  const s = sample();
  const pay = addEntity(s.doc, { id: 'e-pay', name: '결제', phys: 'TB_PAY' });
  addAttr(s.doc, pay, { id: 'a-pay-no', name: '결제번호', phys: 'PAY_NO', pk: true });
  addAttr(s.doc, pay, { id: 'a-pay-ord', name: '주문번호', phys: 'ORD_NO' });
  addRelation(s.doc, { id: 'r-co', from: s.cust, to: s.ord, kind: 'nonid', fk: [{ child: s.ordCust, parent: s.custNo }] });
  addRelation(s.doc, { id: 'r-op', from: s.ord, to: pay, kind: 'nonid', fk: [{ child: 'a-pay-ord', parent: s.ordNo }] });
  return { ...s, pay };
}
const raw = (doc: Y.Doc, map: string, id: string) => doc.getMap(map).get(id) as Y.Map<unknown>;

describe('엔터티 지움', () => {
  it('[RP-R01] 엔터티 del + 그 엔터티를 끝으로 하는 관계를 같은 grp로 한 트랜잭션에 지운다(맵에서 지우지 않는다)', () => {
    const { doc, ord } = chain();
    let res: ReturnType<typeof deleteEntity> | undefined;
    expect(countUpdates(doc, () => { res = deleteEntity(doc, ord, { by: 'u1', at: '2026-12-07T01:00:00Z', grp: 'g-del' }); })).toBe(1);
    expect(res).toEqual({ ok: true, grp: 'g-del', relations: ['r-co', 'r-op'], attrs: [] });
    expect(raw(doc, 'entities', ord).get('del')).toEqual({ at: '2026-12-07T01:00:00Z', by: 'u1', grp: 'g-del' });
    expect(raw(doc, 'relations', 'r-co').get('del')).toEqual({ at: '2026-12-07T01:00:00Z', by: 'u1', grp: 'g-del' });
    expect(raw(doc, 'relations', 'r-op').get('del')).toMatchObject({ grp: 'g-del' });
    expect(doc.getMap('entities').has(ord)).toBe(true);
    expect(checkStructure(doc)).toEqual([]);
    expect(toSnapshot(doc).entities.map((e) => e.id)).toEqual(['e-cust', 'e-pay']);
  });

  it('자식 FK 속성은 기본으로 일반 속성으로 남기고, delete를 고르면 같은 grp로 지운다', () => {
    const a = chain();
    deleteEntity(a.doc, a.ord, { by: 'u1' });
    expect(toSnapshot(a.doc).entities.find((e) => e.id === 'e-pay')!.attrs.map((x) => x.id)).toEqual(['a-pay-no', 'a-pay-ord']);
    const b = chain();
    const res = deleteEntity(b.doc, b.ord, { by: 'u1', grp: 'g2', childFk: 'delete' });
    expect(res).toMatchObject({ ok: true, attrs: ['a-pay-ord'] });
    expect(((raw(b.doc, 'entities', 'e-pay').get('attrs') as Y.Map<Y.Map<unknown>>).get('a-pay-ord')!.get('del'))).toMatchObject({ grp: 'g2' });
  });

  it('없거나 이미 지운 엔터티는 바꾸지 않고 이유를 돌려준다 · grp를 주지 않으면 새로 발급한다', () => {
    const { doc, ord } = chain();
    expect(deleteEntity(doc, 'e-none', { by: 'u1' })).toEqual({ ok: false, reason: 'not-found' });
    const r = deleteEntity(doc, ord, { by: 'u1' });
    expect(r.ok && r.grp).toMatch(/.+/);
    expect(countUpdates(doc, () => { expect(deleteEntity(doc, ord, { by: 'u1' })).toEqual({ ok: false, reason: 'already-deleted' }); })).toBe(0);
  });
});

describe('되살리기(grp 단위)', () => {
  it('[RP-R01] 같은 grp의 엔터티 · 관계 · 속성을 같은 id로 되살린다(한 트랜잭션)', () => {
    const { doc, ord } = chain();
    const before = toSnapshot(doc);
    deleteEntity(doc, ord, { by: 'u1', grp: 'g1', childFk: 'delete' });
    let res: ReturnType<typeof restoreGroup> | undefined;
    expect(countUpdates(doc, () => { res = restoreGroup(doc, 'g1'); })).toBe(1);
    expect(res).toEqual({ restored: ['e-ord', 'r-co', 'r-op', 'a-pay-ord'].sort(), kept: [] });
    expect(toSnapshot(doc)).toEqual(before);
  });

  it('[RP-R01] 한쪽 끝이 다른 묶음으로 지워져 있는 관계는 되살리지 않고 이유와 함께 남긴다', () => {
    const { doc, cust, ord } = chain();
    deleteEntity(doc, ord, { by: 'u1', grp: 'g-ord' });
    deleteEntity(doc, cust, { by: 'u2', grp: 'g-cust' });
    const res = restoreGroup(doc, 'g-ord');
    expect(res.restored).toEqual(['e-ord', 'r-op']);
    expect(res.kept).toEqual([{ id: 'r-co', kind: 'relation', reason: 'end-deleted' }]);
    expect(raw(doc, 'relations', 'r-co').get('del')).toMatchObject({ grp: 'g-ord' });
    expect(checkStructure(doc)).toEqual([]);
  });

  it('없는 grp는 아무것도 바꾸지 않는다', () => {
    const { doc } = chain();
    expect(countUpdates(doc, () => { expect(restoreGroup(doc, 'g-none')).toEqual({ restored: [], kept: [] }); })).toBe(0);
  });
});
