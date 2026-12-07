// 중복 속성 해소 결과를 한 Y 트랜잭션으로(M-1 · LG-R07 · 18 §1-1). 겹침 = 논리명 또는 물리명(16:157).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, addEntity, addRelation, applyFkPlan, checkFkPlan, toSnapshot, transactAtomic, type FkPlan } from '../src/index.js';
import { countUpdates, sample } from './fixtures.js';

const custKey = { attr: 'a-cust-no', expect: { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, dom: 'd-no', desc: '고객 식별 번호' } };
const newRel = { id: 'r-new', from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '주문함' };

const attrOf = (doc: Y.Doc, e: string, a: string) => toSnapshot(doc).entities.find((x) => x.id === e)?.attrs.find((x) => x.id === a);

describe('해소 계획 적용', () => {
  it('[LG-R07] 기존 속성을 FK로 사용: 관계 + FK 짝 + 타입 · 길이 · 도메인 맞춤을 update 이벤트 한 번에 적용한다', () => {
    const { doc } = sample();
    const plan: FkPlan = { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'use', use: { attr: 'a-ord-cust', expect: { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, dom: null, nn: false } }, nn: true }] };
    let res: ReturnType<typeof applyFkPlan> | undefined;
    expect(countUpdates(doc, () => { res = applyFkPlan(doc, plan); })).toBe(1);
    expect(res).toMatchObject({ ok: true, relations: ['r-new'], used: ['a-ord-cust'], made: [] });
    const snap = toSnapshot(doc);
    expect(snap.relations).toEqual([expect.objectContaining({ id: 'r-new', kind: 'nonid', name: '주문함', fk: [{ child: 'a-ord-cust', parent: 'a-cust-no' }] })]);
    expect(attrOf(doc, 'e-ord', 'a-ord-cust')).toMatchObject({ name: '고객번호', type: 'V', len: 20, scale: null, dom: 'd-no', nn: true, pk: false });
  });

  it('[LG-R07] 새 이름(역할명)으로 만들기 · 식별 관계면 자식 PK 묶음 끝에 들어간다', () => {
    const { doc } = sample();
    const plan: FkPlan = { relations: [{ ...newRel, kind: 'id' }], rows: [{ relation: 'r-new', parent: custKey, choice: 'new', make: { id: 'a-org-cust', name: '원고객번호', phys: 'ORG_CUST_NO' }, pk: true, nn: true }] };
    expect(applyFkPlan(doc, plan)).toMatchObject({ ok: true, made: ['a-org-cust'] });
    const ord = toSnapshot(doc).entities.find((e) => e.id === 'e-ord')!;
    expect(ord.attrs.map((a) => a.id)).toEqual(['a-ord-no', 'a-org-cust', 'a-ord-cust', 'a-ord-amt']);
    expect(ord.attrs[1]).toMatchObject({ name: '원고객번호', phys: 'ORG_CUST_NO', type: 'V', len: 20, pk: true, nn: true, dom: 'd-no', desc: '고객 식별 번호' });
    expect(toSnapshot(doc).relations[0]!.fk).toEqual([{ child: 'a-org-cust', parent: 'a-cust-no' }]);
  });

  it('[LG-R07] 겹침 없는 auto 행 · 식별 관계로 이어지는 행(앞 행이 만든 속성이 부모 키)을 한 번에 적용한다', () => {
    const { doc } = sample();
    const item = addEntity(doc, { id: 'e-item', name: '주문품목', phys: 'TB_ORD_ITEM' });
    addAttr(doc, item, { id: 'a-item-sn', name: '품목순번', phys: 'ITEM_SN', type: 'N', len: 5, pk: true });
    addRelation(doc, { id: 'r-ord-item', from: 'e-ord', to: item, kind: 'id' });
    const plan: FkPlan = {
      relations: [{ ...newRel, kind: 'id' }],
      rows: [
        { relation: 'r-new', parent: custKey, choice: 'new', make: { id: 'a-org-cust', name: '원고객번호', phys: 'ORG_CUST_NO' }, pk: true, nn: true },
        { relation: 'r-ord-item', parent: { attr: 'a-org-cust' }, choice: 'auto', make: { id: 'a-item-cust', name: '원고객번호', phys: 'ORG_CUST_NO' }, pk: true, nn: true },
      ],
    };
    expect(checkFkPlan(doc, plan)).toEqual([]);
    expect(countUpdates(doc, () => applyFkPlan(doc, plan))).toBe(1);
    const snap = toSnapshot(doc);
    expect(snap.relations.find((r) => r.id === 'r-ord-item')!.fk).toEqual([{ child: 'a-item-cust', parent: 'a-org-cust' }]);
    expect(attrOf(doc, item, 'a-item-cust')).toMatchObject({ type: 'V', len: 20, pk: true });
  });
});

describe('해소 계획 — 문서와 맞지 않으면 적용하지 않음(동료 편집 보호)', () => {
  const cases: [string, (d: Y.Doc) => void, FkPlan, string][] = [
    ['부모 키의 물리명이 그사이 바뀜', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('phys', 'CUSTNO'),
      { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'auto', make: { id: 'a-n', name: '고객번호2', phys: 'CUST_NO_2' } }] }, 'stale'],
    ['사용할 기존 속성이 그사이 지워짐', (d) => attrMap(d, 'e-ord', 'a-ord-cust').set('del', { at: 't', by: 'u2', grp: 'g' }),
      { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'use', use: { attr: 'a-ord-cust' } }] }, 'gone'],
    ['자식 엔터티가 그사이 지워짐', (d) => (d.getMap('entities').get('e-ord') as Y.Map<unknown>).set('del', { at: 't', by: 'u2', grp: 'g' }),
      { relations: [newRel], rows: [] }, 'gone'],
    ['새 이름이 그사이 생긴 속성과 물리명으로 겹침', (d) => { addAttr(d, 'e-ord', { name: '다른이름', phys: 'org_cust_no' }); },
      { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'new', make: { id: 'a-n', name: '원고객번호', phys: 'ORG_CUST_NO' } }] }, 'clash'],
    ['auto 행이 그사이 생긴 속성과 논리명으로 겹침', (d) => { addAttr(d, 'e-ord', { name: ' 원고객번호 ', phys: 'ZZ' }); },
      { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'auto', make: { id: 'a-n', name: '원고객번호', phys: 'ORG_CUST_NO' } }] }, 'clash'],
    ['사용할 속성이 그사이 다른 관계의 FK가 됨', (d) => { addRelation(d, { id: 'r-other', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: 'a-cust-no' }] }); },
      { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'use', use: { attr: 'a-ord-cust' } }] }, 'taken'],
    ['만들 관계 id가 이미 있음', (d) => { addRelation(d, { id: 'r-new', from: 'e-cust', to: 'e-ord', kind: 'nonid' }); },
      { relations: [newRel], rows: [] }, 'exists'],
  ];
  for (const [title, edit, plan, code] of cases) {
    it(`[LG-R07] ${title} → 적용 없이 이유(${code})를 돌려준다`, () => {
      const { doc } = sample();
      edit(doc);
      const before = Y.encodeStateAsUpdate(doc);
      let res: ReturnType<typeof applyFkPlan> | undefined;
      expect(countUpdates(doc, () => { res = applyFkPlan(doc, plan); })).toBe(0);
      expect(res!.ok).toBe(false);
      expect(res!.ok === false && res!.issues.map((i) => i.code)).toContain(code);
      expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
    });
  }

  it('계획 자체가 틀린 경우(없는 관계 · 자식이 아닌 속성 · 같은 창에서 같은 이름 둘 · 빠진 make)를 이유와 함께 돌려준다', () => {
    const { doc } = sample();
    const issues = checkFkPlan(doc, {
      relations: [newRel],
      rows: [
        { relation: 'r-none', parent: custKey, choice: 'auto', make: { id: 'a1', name: 'X', phys: 'X' } },
        { relation: 'r-new', parent: custKey, choice: 'use', use: { attr: 'a-cust-nm' } },
        { relation: 'r-new', parent: custKey, choice: 'new', make: { id: 'a2', name: '원고객번호', phys: 'A2' } },
        { relation: 'r-new', parent: { attr: 'a-cust-nm' }, choice: 'new', make: { id: 'a3', name: '원고객번호', phys: 'A3' } },
        { relation: 'r-new', parent: custKey, choice: 'new' },
        { relation: 'r-new', parent: { attr: 'a-ord-no' }, choice: 'auto', make: { id: 'a-ord-no', name: 'Q', phys: 'Q' } },
      ],
    });
    expect(issues.map((i) => `${i.row}:${i.code}`)).toEqual(['0:gone', '1:gone', '3:format', '3:clash', '4:format', '5:gone', '5:exists']);
  });
});

describe('원자성 — 중간 실패 시 일부만 남지 않음', () => {
  it('transactAtomic 안에서 오류가 나면 문서는 그대로이고 update 이벤트가 없다', () => {
    const { doc } = sample();
    const before = Y.encodeStateAsUpdate(doc);
    const n = countUpdates(doc, () => {
      expect(() => transactAtomic(doc, (d) => { addEntity(d, { name: '반쯤' }); throw new Error('주입한 오류'); })).toThrow('주입한 오류');
    });
    expect(n).toBe(0);
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('[LG-R07] 해소 계획 적용 중 두 번째 행에서 오류가 나면 관계 · 첫 행 속성도 남지 않는다', () => {
    const { doc } = sample();
    let reads = 0;
    const make = { id: 'a-2', name: '두번째', phys: 'SECOND' };
    const row2 = { relation: 'r-new', parent: custKey, choice: 'new' as const, get make() { reads++; if (reads > 1) throw new Error('주입한 오류'); return make; } };
    const plan: FkPlan = { relations: [newRel], rows: [{ relation: 'r-new', parent: custKey, choice: 'new', make: { id: 'a-1', name: '첫번째', phys: 'FIRST' } }, row2] };
    const before = toSnapshot(doc);
    expect(() => applyFkPlan(doc, plan)).toThrow('주입한 오류');
    expect(toSnapshot(doc)).toEqual(before);
  });

  it('성공한 transactAtomic은 결과를 돌려주고 갱신 한 번으로 반영한다', () => {
    const { doc } = sample();
    let id = '';
    expect(countUpdates(doc, () => { id = transactAtomic(doc, (d) => { addEntity(d, { id: 'e-z', name: 'Z' }); return addAttr(d, 'e-z', { name: 'z1' }); }); })).toBe(1);
    expect(toSnapshot(doc).entities.find((e) => e.id === 'e-z')!.attrs[0]!.id).toBe(id);
  });
});

function attrMap(d: Y.Doc, e: string, a: string): Y.Map<unknown> {
  return ((d.getMap('entities').get(e) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get(a)!;
}
