// T-P2-402 수정 1 — 리뷰 막는 실패(TP2402-01 ~ 05)를 다시 막는 시험.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addAttr, addEntity, addMemo, addRelation, addView, applyFkPlan, attrExpect, checkFkPlan, entitiesMap, relationsMap, toSnapshot, validateUpdate,
  type FkPlan,
} from '../src/index.js';
import { clone, countUpdates, sample } from './fixtures.js';

const DEL = { at: 't', by: 'u1', grp: 'g1' };
const attrMap = (d: Y.Doc, e: string, a: string) => ((entitiesMap(d).get(e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a))!;
const newRel = { id: 'r-new', from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '주문함' };

/** fn이 문서를 하나도 바꾸지 않음(갱신 이벤트 0 · 바이트 그대로)을 단언하고 fn 결과를 돌려준다. */
function unchanged<T>(doc: Y.Doc, fn: () => T): T {
  const before = Y.encodeStateAsUpdate(doc);
  let out!: T;
  expect(countUpdates(doc, () => { try { out = fn(); } catch (e) { out = e as T; } })).toBe(0);
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  return out;
}

describe('TP2402-01 — 같은 안정 id로 다시 추가하면 거부하고 기존 항목을 그대로 둔다', () => {
  it('엔터티 · 속성 · 관계 · 보기 · 메모를 같은 id로 다시 추가하면 오류이고 속성 · del이 남는다 (TP2402-01)', () => {
    const { doc } = sample();
    entitiesMap(doc).get('e-ord')!.set('del', DEL);
    addRelation(doc, { id: 'r1', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: 'a-cust-no' }] });
    addView(doc, { id: 'v1', name: '전체', pos: [{ entity: 'e-cust', x: 1, y: 2 }] });
    addMemo(doc, { id: 'm1', text: '메모' });
    for (const add of [
      () => addEntity(doc, { id: 'e-ord', name: '덮어쓰기' }),
      () => addAttr(doc, 'e-cust', { id: 'a-cust-no', name: '덮어쓰기' }),
      () => addRelation(doc, { id: 'r1', from: 'e-cust', to: 'e-ord', kind: 'id' }),
      () => addView(doc, { id: 'v1', name: '덮어쓰기' }),
      () => addMemo(doc, { id: 'm1', text: '덮어쓰기' }),
      () => addEntity(doc, { name: '새', attrs: [{ id: 'x', name: 'A' }, { id: 'x', name: 'B' }] }),
    ]) expect(unchanged(doc, add)).toBeInstanceOf(Error);
    const ord = entitiesMap(doc).get('e-ord')!;
    expect(ord.get('del')).toEqual(DEL);
    expect([...(ord.get('attrs') as Y.Map<unknown>).keys()].sort()).toEqual(['a-ord-amt', 'a-ord-cust', 'a-ord-no']);
    expect(attrMap(doc, 'e-cust', 'a-cust-no').get('pk')).toBe(true);
    expect((relationsMap(doc).get('r1')!.get('fk') as Y.Map<string>).toJSON()).toEqual({ 'a-ord-cust': 'a-cust-no' });
  });

  it('계획 안에서 새 관계 id가 겹치면 exists로 거부하고 문서는 그대로다 (TP2402-01)', () => {
    const { doc } = sample();
    const plan: FkPlan = { relations: [newRel, { ...newRel, kind: 'id', name: '두번째' }], rows: [] };
    expect(checkFkPlan(doc, plan).map((i) => `${i.path}:${i.code}`)).toContain('relations[1].id:exists');
    const res = unchanged(doc, () => applyFkPlan(doc, plan));
    expect(res.ok).toBe(false);
    expect(relationsMap(doc).size).toBe(0);
  });
});

describe('TP2402-02 — 쓰기 검증은 원본 문서의 공유 타입 · 상태를 바꾸지 않는다', () => {
  for (const [title, edit, ok] of [
    ['허용', (d: Y.Doc) => { addEntity(d, { id: 'e-new', name: '새' }); }, true],
    ['거부', (d: Y.Doc) => { addRelation(d, { id: 'r-bad', from: 'e-x', to: 'e-y', kind: 'nonid' }); }, false],
  ] as const) {
    it(`${title}: 원본의 최상위 공유 타입 목록 · 상태 벡터가 그대로다 (TP2402-02)`, () => {
      const doc = new Y.Doc();
      doc.getMap('meta').set('schemaVer', 1);
      const work = clone(doc);
      const sv = Y.encodeStateVector(doc);
      edit(work);
      const update = Y.encodeStateAsUpdate(work, sv);
      const keys = [...doc.share.keys()];
      const r = unchanged(doc, () => validateUpdate(doc, update));
      expect(r.ok).toBe(ok);
      expect([...doc.share.keys()]).toEqual(keys);
      expect(Y.encodeStateVector(doc)).toEqual(sv);
    });
  }
});

describe('TP2402-03 — 손상 비교에 참조 대상을 넣는다', () => {
  function broken() {
    const { doc } = sample();
    addRelation(doc, { id: 'r-old', from: 'e-cust', to: 'e-gone', kind: 'nonid' });
    addRelation(doc, { id: 'r-fk', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: 'a-gone' }] });
    return doc;
  }
  const check = (base: Y.Doc, fn: (d: Y.Doc) => void) => {
    const w = clone(base); const sv = Y.encodeStateVector(base); fn(w);
    return validateUpdate(base, Y.encodeStateAsUpdate(w, sv));
  };

  it('기존 손상이 그대로면(대상 같음) 다른 편집을 막지 않는다 (TP2402-03)', () => {
    const doc = broken();
    expect(check(doc, (d) => { relationsMap(d).get('r-old')!.set('name', '이름'); })).toEqual({ ok: true, issues: [] });
  });

  it('끊어진 관계 끝이 다른 없는 대상으로 바뀌면 새 손상으로 거부한다 (TP2402-03)', () => {
    const doc = broken();
    const r = check(doc, (d) => { relationsMap(d).get('r-old')!.set('to', 'e-gone2'); });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code}|${i.path}`)).toEqual(['dangling-relation|relations.r-old.to']);
  });

  it('끊어진 FK 짝의 부모가 다른 없는 속성으로 바뀌면 새 손상으로 거부한다 (TP2402-03)', () => {
    const doc = broken();
    const r = check(doc, (d) => { (relationsMap(d).get('r-fk')!.get('fk') as Y.Map<string>).set('a-ord-cust', 'a-gone2'); });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code}|${i.path}`)).toEqual(['dangling-fk|relations.r-fk.fk.a-ord-cust']);
  });
});

describe('TP2402-04 — 계획에 담긴 미리보기 상태가 그사이 바뀌면 stale로 거부한다', () => {
  const plan = (doc: Y.Doc, pk = false): FkPlan => ({
    relations: [{ ...newRel, kind: pk ? 'id' : 'nonid' }],
    rows: [{
      relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') },
      choice: 'use', use: { attr: 'a-ord-cust', expect: attrExpect(doc, 'e-ord', 'a-ord-cust') }, nn: true, pk,
    }],
  });
  const cases: [string, (d: Y.Doc) => void, boolean, string][] = [
    ['부모 키 도메인', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('dom', 'd-other'), false, 'parent'],
    ['사용할 속성 도메인', (d) => attrMap(d, 'e-ord', 'a-ord-cust').set('dom', 'd-other'), false, 'use'],
    ['사용할 속성 필수 여부', (d) => attrMap(d, 'e-ord', 'a-ord-cust').set('nn', true), false, 'use'],
    ['사용할 속성 순번(PK 묶음에 넣는 계획)', (d) => attrMap(d, 'e-ord', 'a-ord-cust').set('ord', 9), true, 'use'],
    ['사용할 속성 이름', (d) => attrMap(d, 'e-ord', 'a-ord-cust').set('name', '고객번호(구)'), false, 'use'],
  ];
  for (const [title, edit, pk, path] of cases) {
    it(`${title}가 그사이 바뀌면 이유와 함께 stale (TP2402-04)`, () => {
      const { doc } = sample();
      const p = plan(doc, pk);
      edit(doc);
      const res = unchanged(doc, () => applyFkPlan(doc, p));
      expect(res.ok).toBe(false);
      const st = res.ok ? [] : res.issues.filter((i) => i.code === 'stale');
      expect(st.map((i) => i.path)).toEqual([path]);
      expect(st[0]!.message).toMatch(/그사이 바뀌었습니다\(.+\)/);
    });
  }

  it('바뀐 것이 없으면 그대로 적용된다 (TP2402-04)', () => {
    const { doc } = sample();
    expect(applyFkPlan(doc, plan(doc, true))).toMatchObject({ ok: true, used: ['a-ord-cust'] });
  });

  it('적용에 필요한 미리보기 상태가 계획에 없으면 format으로 거부한다 (TP2402-04)', () => {
    const { doc } = sample();
    const issues = checkFkPlan(doc, {
      relations: [newRel],
      rows: [{ relation: 'r-new', parent: { attr: 'a-cust-no', expect: { name: '고객번호' } }, choice: 'use', use: { attr: 'a-ord-cust' } }],
    });
    expect(issues.map((i) => `${i.path}:${i.code}`)).toEqual(['parent:format', 'use:format']);
  });
});

describe('TP2402-05 — 비식별 관계는 자식 PK를 FK로 쓰거나 PK · 필수 여부를 바꾸지 못한다(목업 fkPlan 864 ~ 865)', () => {
  const keyRow = (doc: Y.Doc, extra: object = {}) => ({
    relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') },
    choice: 'use' as const, use: { attr: 'a-ord-no', expect: attrExpect(doc, 'e-ord', 'a-ord-no') }, ...extra,
  });
  const kept = (doc: Y.Doc) => {
    expect(attrMap(doc, 'e-ord', 'a-ord-no').toJSON()).toMatchObject({ pk: true, nn: true, type: 'V', len: 20 });
    expect(relationsMap(doc).has('r-new')).toBe(false);
  };

  it('비식별 관계가 기존 자식 PK를 FK로 쓰는 계획은 거부한다 (TP2402-05)', () => {
    const { doc } = sample();
    const p: FkPlan = { relations: [newRel], rows: [keyRow(doc)] };
    const res = unchanged(doc, () => applyFkPlan(doc, p));
    expect(res.ok === false && res.issues.map((i) => `${i.path}:${i.code}`)).toEqual(['use:key']);
    kept(doc);
  });

  it('재귀(자기) 식별 관계도 비식별처럼 자식 PK를 쓰지 못한다 (TP2402-05)', () => {
    const { doc } = sample();
    const p: FkPlan = { relations: [{ id: 'r-new', from: 'e-ord', to: 'e-ord', kind: 'id' }], rows: [{ ...keyRow(doc), parent: { attr: 'a-ord-no', expect: attrExpect(doc, 'e-ord', 'a-ord-no') } }] };
    expect(checkFkPlan(doc, p).map((i) => i.code)).toContain('key');
  });

  it('비식별 관계 행이 PK 묶음에 넣으려 하면 거부한다 (TP2402-05)', () => {
    const { doc } = sample();
    const p: FkPlan = { relations: [newRel], rows: [{ relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') }, choice: 'new', make: { id: 'a-n', name: '원고객번호', phys: 'ORG_CUST_NO' }, pk: true }] };
    const res = unchanged(doc, () => applyFkPlan(doc, p));
    expect(res.ok === false && res.issues.map((i) => `${i.path}:${i.code}`)).toEqual(['pk:key']);
    kept(doc);
  });

  it('식별 관계라도 기존 PK의 필수 여부를 끄는 계획은 거부한다 (TP2402-05)', () => {
    const { doc } = sample();
    const p: FkPlan = { relations: [{ ...newRel, kind: 'id' }], rows: [keyRow(doc, { nn: false })] };
    const res = unchanged(doc, () => applyFkPlan(doc, p));
    expect(res.ok === false && res.issues.map((i) => `${i.path}:${i.code}`)).toEqual(['nn:key']);
    kept(doc);
  });

  it('식별 관계는 기존 자식 PK를 FK로 쓸 수 있다(PK · 필수 그대로) (TP2402-05)', () => {
    const { doc } = sample();
    const p: FkPlan = { relations: [{ ...newRel, kind: 'id' }], rows: [keyRow(doc, { pk: true, nn: true })] };
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true, used: ['a-ord-no'] });
    expect(toSnapshot(doc).relations[0]!.fk).toEqual([{ child: 'a-ord-no', parent: 'a-cust-no' }]);
    expect(attrMap(doc, 'e-ord', 'a-ord-no').toJSON()).toMatchObject({ pk: true, nn: true });
  });
});
