// T-P2-403 몫의 model-doc 보강 — 쓰기 검증(참조 사본 · F-286) · F-280 판 보존 · F-281 순서 무관 · F-290 fkplan stale · 항목 키 · 프로토콜.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  MIN_SCHEMA_VER, SCHEMA_VER, addAttr, addEntity, addRelation, canonicalize, createDoc, checkFkPlan, checkStructure, deleteEntity, docName, entitiesMap,
  fromSnapshot, isSupportedSchemaVer, itemKeysOfTransaction, metaMap, parseDocName, parseNotice, relationsMap, toSnapshot, validateUpdate, type FkPlan,
} from '../src/index.js';
import { clone, sample } from './fixtures.js';

/** peer에서 fn이 만든 갱신 하나(peer는 base의 사본) */
function updateOf(base: Y.Doc, fn: (peer: Y.Doc) => void): Uint8Array {
  const peer = clone(base);
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return Y.encodeStateAsUpdate(peer, sv);
}

describe('쓰기 검증 보강(§13.1 273줄)', () => {
  it('[RP-R02][ARCH-13.1] 참조 사본(ref) 엔터티의 이름 · 속성을 고치는 갱신은 ref-modified로 거부한다', () => {
    const { doc } = sample();
    addEntity(doc, { id: 'e-ref', name: '참조고객', phys: 'TB_REF', ref: { area: 'a-other', id: 'e-orig' }, attrs: [{ id: 'a-ref-1', name: '번호' }] });
    const rename = validateUpdate(doc, updateOf(doc, (p) => entitiesMap(p).get('e-ref')!.set('name', '바꿈')));
    expect(rename.ok).toBe(false);
    expect(rename.issues.map((i) => [i.code, i.path])).toEqual([['ref-modified', 'entities.e-ref']]);
    const addA = validateUpdate(doc, updateOf(doc, (p) => addAttr(p, 'e-ref', { id: 'a-ref-2', name: '새 속성' })));
    expect(addA.issues.map((i) => i.code)).toEqual(['ref-modified']);
    const editA = validateUpdate(doc, updateOf(doc, (p) => (entitiesMap(p).get('e-ref')!.get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ref-1')!.set('phys', 'X')));
    expect(editA.issues.map((i) => i.code)).toEqual(['ref-modified']);
    // 자기 엔터티를 참조 사본으로 바꾸는 것도 사본 수정이다
    const toRef = validateUpdate(doc, updateOf(doc, (p) => entitiesMap(p).get('e-cust')!.set('ref', { area: 'a-x', id: 'y' })));
    expect(toRef.issues.map((i) => [i.code, i.path])).toEqual([['ref-modified', 'entities.e-cust']]);
  });

  it('[RP-R02][ARCH-13.1] 참조 사본을 지우기(del) · 새 참조 사본 더하기 · 보통 엔터티 고치기는 막지 않는다', () => {
    const { doc } = sample();
    addEntity(doc, { id: 'e-ref', name: '참조고객', ref: { area: 'a-other', id: 'e-orig' } });
    expect(validateUpdate(doc, updateOf(doc, (p) => deleteEntity(p, 'e-ref', { by: 'u' }))).ok).toBe(true);
    expect(validateUpdate(doc, updateOf(doc, (p) => addEntity(p, { id: 'e-ref2', name: '참조2', ref: { area: 'a-o', id: 'z' } }))).ok).toBe(true);
    expect(validateUpdate(doc, updateOf(doc, (p) => entitiesMap(p).get('e-cust')!.set('name', '고객2'))).ok).toBe(true);
  });

  it('[RP-R02][ARCH-13.1] 이름 · 물리명 중복 · 미완성 FK(짝 없는 관계) · 미준수 이름은 거부하지 않는다', () => {
    const { doc, cust, ord } = sample();
    const dupName = validateUpdate(doc, updateOf(doc, (p) => addEntity(p, { id: 'e-dup', name: '고객', phys: 'TB_CUST' })));
    expect(dupName).toEqual({ ok: true, issues: [] });
    const dupAttr = validateUpdate(doc, updateOf(doc, (p) => addAttr(p, ord, { id: 'a-dup', name: '주문번호', phys: 'ORD_NO' })));
    expect(dupAttr.ok).toBe(true);
    const noFk = validateUpdate(doc, updateOf(doc, (p) => addRelation(p, { id: 'r-nofk', from: cust, to: ord, kind: 'nonid', fk: [] })));
    expect(noFk.ok).toBe(true);
    const odd = validateUpdate(doc, updateOf(doc, (p) => addEntity(p, { id: 'e-odd', name: 'x x x', phys: '소문자-이상' })));
    expect(odd.ok).toBe(true);
  });

  it('[RP-R02][ARCH-13.1] F-286 — 이미 손상된 FK 짝의 관계를 다른 엔터티로 옮기면 새 손상으로 본다(비교 키에 양 끝 엔터티 id)', () => {
    const { doc, cust, ord, custNo } = sample();
    addEntity(doc, { id: 'e-3', name: '배송' });
    addRelation(doc, { id: 'r-bad', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-missing', parent: custNo }] });
    expect(checkStructure(doc).map((i) => i.code)).toEqual(['dangling-fk']);
    const moved = validateUpdate(doc, updateOf(doc, (p) => relationsMap(p).get('r-bad')!.set('to', 'e-3')));
    expect(moved.ok).toBe(false);
    expect(moved.issues.map((i) => i.code)).toEqual(['dangling-fk']);
    expect(moved.issues[0]!.ref).toBe(`${cust}:${custNo}→e-3:a-missing`);
    // 손상과 상관없는 편집은 그대로 통과(이미 있던 손상 때문에 잠기지 않음)
    expect(validateUpdate(doc, updateOf(doc, (p) => entitiesMap(p).get(cust)!.set('desc', '설명'))).ok).toBe(true);
  });
});

describe('수정 1 — 삭제 표시 속성을 가리키는 FK(TP2403-03)', () => {
  const attrOf = (doc: Y.Doc, e: string, a: string) => (entitiesMap(doc).get(e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a)!;
  const tomb = { at: 't', by: 'u', grp: 'g-attr' };
  it('[RP-R02][ARCH-13.1] 부모 속성이 제자리 지움이면 FK 짝은 dangling-fk', () => {
    const { doc, cust, ord, custNo } = sample();
    addRelation(doc, { id: 'r-1', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: custNo }] });
    expect(checkStructure(doc)).toEqual([]);
    const r = validateUpdate(doc, updateOf(doc, (p) => attrOf(p, cust, custNo).set('del', tomb)));
    expect(r.issues.map((i) => [i.code, i.path])).toEqual([['dangling-fk', 'relations.r-1.fk.a-ord-cust']]);
  });
  it('[RP-R02][ARCH-13.1] 자식 속성이 제자리 지움이면 FK 짝은 dangling-fk · 그 FK를 새로 잇는 갱신도 거부', () => {
    const { doc, cust, ord, custNo } = sample();
    addRelation(doc, { id: 'r-1', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: custNo }] });
    const r = validateUpdate(doc, updateOf(doc, (p) => attrOf(p, ord, 'a-ord-cust').set('del', tomb)));
    expect(r.issues.map((i) => i.code)).toEqual(['dangling-fk']);
    attrOf(doc, ord, 'a-ord-amt').set('del', tomb);
    const link = validateUpdate(doc, updateOf(doc, (p) => (relationsMap(p).get('r-1')!.get('fk') as Y.Map<string>).set('a-ord-amt', custNo)));
    expect(link.issues.map((i) => [i.code, i.path])).toEqual([['dangling-fk', 'relations.r-1.fk.a-ord-amt']]);
  });
});

describe('F-280 — fromSnapshot은 지원 판을 보존하고 범위 밖은 거부한다', () => {
  it('[RP-R02] 지원 범위 = MIN_SCHEMA_VER ~ SCHEMA_VER 정수', () => {
    expect(MIN_SCHEMA_VER).toBe(1);
    expect(isSupportedSchemaVer(SCHEMA_VER)).toBe(true);
    for (const v of [0, SCHEMA_VER + 1, 1.5, Number.NaN, '1', null, undefined]) expect(isSupportedSchemaVer(v)).toBe(false);
  });
  it('[RP-R02] 스냅샷의 schemaVer를 그대로 meta에 남기고, 범위 밖이면 예외', () => {
    const { doc } = sample();
    const snap = toSnapshot(doc);
    const back = fromSnapshot({ ...snap, schemaVer: MIN_SCHEMA_VER });
    expect(metaMap(back).get('schemaVer')).toBe(MIN_SCHEMA_VER);
    expect(() => fromSnapshot({ ...snap, schemaVer: SCHEMA_VER + 1 })).toThrow(/schemaVer/);
    expect(() => fromSnapshot({ ...snap, schemaVer: 0 })).toThrow(/schemaVer/);
  });
});

/** 배열의 모든 순열 */
function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

describe('F-281 — 같은 갱신 집합은 적용 순서와 상관없이 같은 결과', () => {
  it('[RP-R02][ARCH-13.1] 지움 ‖ 관계 이음 ‖ 속성 더함 ‖ 이름 바꿈 4개 갱신의 24가지 순서가 모두 같은 정규화 결과 · 같은 손상 목록', () => {
    const { doc, cust, ord, custNo } = sample();
    const ups = [
      updateOf(doc, (p) => deleteEntity(p, ord, { by: 'A', grp: 'g-a', at: '2026-12-08T00:00:00Z' })),
      updateOf(doc, (p) => addRelation(p, { id: 'r-b', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: custNo }] })),
      updateOf(doc, (p) => addAttr(p, cust, { id: 'a-c', name: '등급' })),
      updateOf(doc, (p) => entitiesMap(p).get(cust)!.set('name', '회원')),
    ];
    const results = new Set<string>();
    const issueSets = new Set<string>();
    const orders = permutations([0, 1, 2, 3]);
    for (const order of orders) {
      const d = clone(doc);
      for (const i of order) Y.applyUpdate(d, ups[i]!);
      results.add(canonicalize(toSnapshot(d)));
      issueSets.add(JSON.stringify(checkStructure(d)));
    }
    expect({ orders: orders.length, distinct: results.size, distinctIssues: issueSets.size }).toEqual({ orders: 24, distinct: 1, distinctIssues: 1 });
  });

  it('[RP-R02][ARCH-13.1] 지움 ‖ 관계 이음: 어느 쪽이 먼저 와도 합친 문서에 같은 dangling-relation 손상이 남는다(보정 대상)', () => {
    const { doc, cust, ord } = sample();
    const del = updateOf(doc, (p) => deleteEntity(p, ord, { by: 'A', grp: 'g-a', at: 't' }));
    const link = updateOf(doc, (p) => addRelation(p, { id: 'r-b', from: cust, to: ord, kind: 'nonid' }));
    const a = clone(doc); Y.applyUpdate(a, del); const firstLink = validateUpdate(a, link);
    const b = clone(doc); Y.applyUpdate(b, link); const firstDel = validateUpdate(b, del);
    // 지움을 만든 쪽은 그 관계를 몰라 같은 grp로 함께 지우지 못한다 — 어느 쪽이 나중에 와도 그 갱신이 손상을 만든다(서버는 거부하거나 같은 틱이면 보정)
    expect(firstLink.issues.map((i) => i.code)).toEqual(['dangling-relation']);
    expect(firstDel.issues.map((i) => i.code)).toEqual(['dangling-relation']);
    const x = clone(doc); Y.applyUpdate(x, del); Y.applyUpdate(x, link);
    const y = clone(doc); Y.applyUpdate(y, link); Y.applyUpdate(y, del);
    expect(canonicalize(toSnapshot(x))).toBe(canonicalize(toSnapshot(y)));
    expect(checkStructure(x)).toEqual(checkStructure(y));
  });
});

describe('F-290 — 이미 PK인 속성을 쓰는 use 행은 ord · nn 변경으로 stale이 되지 않는다', () => {
  const plan = (expectOrd: number, nn?: boolean): FkPlan => ({
    relations: [{ id: 'r-id', from: 'e-cust', to: 'e-ord', kind: 'id' }],
    rows: [{
      relation: 'r-id', choice: 'use', pk: true, ...(nn === undefined ? {} : { nn }),
      parent: { attr: 'a-cust-no', expect: { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, dom: 'd-no' } },
      use: { attr: 'a-ord-no', expect: { name: '주문번호', phys: 'ORD_NO', type: 'V', len: 20, scale: null, pk: true, dom: null, nn: true, ord: expectOrd } },
    }],
  });
  it('[RP-R02] 승격이 아니면(이미 PK) ord · nn을 비교하지 않는다', () => {
    const { doc, ord } = sample();
    const a = (entitiesMap(doc).get(ord)!.get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ord-no')!;
    a.set('ord', 9); // 동료가 순서를 옮김
    expect(checkFkPlan(doc, plan(1))).toEqual([]);
  });
  it('[RP-R02] nn을 명시한 행은 nn을 비교한다(승격이 아니어도)', () => {
    const { doc, ord } = sample();
    const a = (entitiesMap(doc).get(ord)!.get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ord-no')!;
    a.set('nn', false);
    expect(checkFkPlan(doc, plan(1, true)).map((i) => i.code)).toEqual(['stale']);
  });
  it('[RP-R02] 실제 승격(PK 아님 → PK)이면 ord가 바뀐 것을 stale로 본다', () => {
    const { doc, ord } = sample();
    const a = (entitiesMap(doc).get(ord)!.get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ord-cust')!;
    const p: FkPlan = {
      relations: [{ id: 'r-id', from: 'e-cust', to: 'e-ord', kind: 'id' }],
      rows: [{
        relation: 'r-id', choice: 'use', pk: true,
        parent: { attr: 'a-cust-no', expect: { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, dom: 'd-no' } },
        use: { attr: 'a-ord-cust', expect: { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, dom: null, nn: false, ord: 2 } },
      }],
    };
    expect(checkFkPlan(doc, p)).toEqual([]);
    a.set('ord', 5);
    expect(checkFkPlan(doc, p).map((i) => i.code)).toEqual(['stale']);
  });
});

describe('항목 키 풀기(item_changes — §13.1 작업본 시점 표)', () => {
  /** fn이 만든 트랜잭션 하나의 항목 키 */
  function keysOf(doc: Y.Doc, fn: () => void): string[] {
    let out: string[] = [];
    const on = (tr: Y.Transaction) => { out = itemKeysOfTransaction(tr); };
    doc.on('afterTransaction', on);
    fn();
    doc.off('afterTransaction', on);
    return out;
  }
  it('[RP-R02] 엔터티 · 속성 · 관계(FK 짝 포함) · 보기 · 메모의 안정 id를 한 트랜잭션에 한 번씩, 정렬해서', () => {
    const { doc, cust, ord, custNo } = sample();
    expect(keysOf(doc, () => entitiesMap(doc).get(cust)!.set('name', 'x'))).toEqual([cust]);
    expect(keysOf(doc, () => addAttr(doc, cust, { id: 'a-new', name: 'n' }))).toEqual(['a-new']);
    expect(keysOf(doc, () => (entitiesMap(doc).get(cust)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(custNo)!.set('desc', 'd'))).toEqual([custNo]);
    const rid = keysOf(doc, () => addRelation(doc, { id: 'r-1', from: cust, to: ord, kind: 'nonid' }));
    expect(rid).toEqual(['r-1']);
    expect(keysOf(doc, () => (relationsMap(doc).get('r-1')!.get('fk') as Y.Map<string>).set('a-ord-cust', custNo))).toEqual(['r-1']);
    // 엔터티 지움 = 엔터티 + 그 관계를 같은 트랜잭션에서
    expect(keysOf(doc, () => deleteEntity(doc, ord, { by: 'u' }))).toEqual([ord, 'r-1'].sort());
    expect(keysOf(doc, () => doc.transact(() => { doc.getMap('views').set('v-1', new Y.Map()); doc.getMap('memos').set('m-1', new Y.Map()); }))).toEqual(['m-1', 'v-1']);
    const pos = new Y.Map();
    expect(keysOf(doc, () => (doc.getMap('views').get('v-1') as Y.Map<unknown>).set('pos', pos))).toEqual(['v-1']);
    expect(keysOf(doc, () => pos.set(cust, { x: 1, y: 2 }))).toEqual(['v-1']);
    // 수정 1(TP2403-06): 새 엔터티와 속성을 한 트랜잭션에서 만들면 하위 속성도 색인에 들어간다
    expect(keysOf(doc, () => addEntity(doc, { id: 'e-new', name: '새', attrs: [{ id: 'a-n1', name: '하나' }, { id: 'a-n2', name: '둘' }] }))).toEqual(['a-n1', 'a-n2', 'e-new']);
    // meta는 항목이 아니다
    expect(keysOf(doc, () => metaMap(doc).set('ver', 2))).toEqual([]);
  });
});

describe('프로토콜 — 문서 이름(model:<areaId>:<ver>)', () => {
  const area = '0b6f4f0e-3c55-4a8a-9d5e-1f2a3b4c5d6e';
  it('[RP-R02] docName ↔ parseDocName 왕복', () => {
    expect(docName(area, 3)).toBe(`model:${area}:3`);
    expect(parseDocName(`model:${area}:3`)).toEqual({ areaId: area, ver: 3 });
    // 수정 1(TP2403-05): 대문자 변형은 정규형이 아니다 — 같은 영역 · 버전이 두 Y.Doc으로 열리지 않게 거부(not-found)
    expect(parseDocName(`model:${area.toUpperCase()}:1`)).toBeNull();
  });
  it('[RP-R02] 형식 밖은 null(서버는 not-found로 답한다)', () => {
    for (const bad of ['', 'model:', `model:${area}`, `model:${area}:0`, `model:${area}:01`, `model:${area}:1.5`, `model:not-a-uuid:1`, `doc:${area}:1`, `model:${area}:1:x`, `model:${area}:99999999999`]) {
      expect(parseDocName(bad)).toBeNull();
    }
    expect(() => docName('x', 1)).toThrow();
    expect(() => docName(area, 0)).toThrow();
  });
});

describe('프로토콜 — 알림 읽기', () => {
  it('[RP-R02] parseNotice는 t가 있는 JSON 객체만 알림으로 읽고 나머지는 null', () => {
    expect(parseNotice('{"t":"ack","seq":3,"n":2}')).toEqual({ t: 'ack', seq: 3, n: 2 });
    expect(parseNotice('{"t":"hello","conn":"c-1"}')).toEqual({ t: 'hello', conn: 'c-1' });
    for (const bad of ['', 'not json', 'null', '1', '{"x":1}', '{"t":1}']) expect(parseNotice(bad)).toBeNull();
  });
});

describe('항목 키 — 원격 갱신(수정 1)', () => {
  it('[RP-R02] 최상위 맵을 아직 꺼내지 않은 문서에 원격 갱신으로 새 엔터티 · 속성이 와도 키를 푼다', () => {
    const a = createDoc({ systemCode: 'HR', area: 'x', ver: 1 });
    const b = new Y.Doc();
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const sv = Y.encodeStateVector(a);
    addEntity(a, { id: 'e-r', name: 'n', attrs: [{ id: 'a-r1', name: 'm' }] });
    let keys: string[] = [];
    b.on('afterTransaction', (tr: Y.Transaction) => { keys = itemKeysOfTransaction(tr); });
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a, sv));
    expect(keys).toEqual(['a-r1', 'e-r']);
  });
});
