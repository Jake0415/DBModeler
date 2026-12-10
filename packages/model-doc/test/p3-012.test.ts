// T-P3-012 model-doc 문서 구조 보강 — pm · 숨긴 관계선 · 보기 순서 · FK 만들기 · 참조 사본 새 판 갱신 · 참조 서명(MD-50) ·
// 공용 쓰기 · 그린 순서 · 엔터티 읽기 · 배타 관계 · 특수 이름 ID 사전
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  ALL_VIEW, ATTR_DEFAULTS, RESERVED_VIEWS, addEntity, addRelation, addView, attrsOf, canonicalize, checkStructure, clearExclusive,
  compareTermSig, createEntity, createMemo, createRelationFk, createView, deleteAttr, deleteEntity, deleteMemo, entitiesMap, fromSnapshot,
  hiddenRelationsOf, liveItems, makeAttr, metaMap, moveAttr, moveMemo, moveView, physBasisOf, physModelOf, physSnapshotOf, readEntity,
  readEntityById, reflectToPhys, refreshRefCopy, relationFkPlan, relationsMap, renameEntity, restoreGroup, setAttr, setAttrStd, setAttrs,
  setEntityCls, setEntityDesc, setEntityStd, setExclusive, setMemoText, setPositions, setRelationHidden, sortEntities, termSigOf, termSigText,
  toDdlExtra, toSnapshot, validateUpdate, viewsMap, addAttribute, nextEntitySeq, refContentPrint,
  type RefSource, type TermSig,
} from '../src/index.js';
import { clone, countUpdates, exchange, sample } from './fixtures.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/** peer에서 fn을 실행한 갱신을 doc 기준으로 검증 */
function validated(doc: Y.Doc, fn: (peer: Y.Doc) => void, opts?: Parameters<typeof validateUpdate>[2]) {
  const peer = clone(doc);
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv), opts);
}
const ids = <T extends { id: string }>(l: readonly T[]) => l.map((x) => x.id);

/* ---------------- 1. 물리 반영 기준 pm ---------------- */
describe('[F-454][F-559][F-481] 물리 반영 기준 pm', () => {
  it('[F-454] reflectToPhys는 한 갱신으로 meta.pm을 쓰고 반영 순번을 1씩 올린다', () => {
    const { doc } = sample();
    expect(physBasisOf(doc)).toBeNull();
    const h1 = sha(canonicalize(physSnapshotOf(doc)));
    let pm = reflectToPhys(doc, { hash: h1, by: 'u1', at: '2026-12-10T00:00:00Z', ckpt: 'ck-1' });
    expect(pm).toEqual({ n: 1, hash: h1, by: 'u1', at: '2026-12-10T00:00:00Z', ckpt: 'ck-1' });
    expect(countUpdates(doc, () => { pm = reflectToPhys(doc, { hash: 'h2', by: 'u2', at: 't2' }); })).toBe(1);
    expect(pm).toEqual({ n: 2, hash: 'h2', by: 'u2', at: 't2' });
    expect(physBasisOf(doc)).toEqual(pm);
  });
  it('[F-559] 반영 스냅샷(physSnapshotOf)은 pm을 빼서 반영 뒤에도 해시가 같다 · toSnapshot은 pm을 담고 왕복한다', () => {
    const { doc } = sample();
    const before = sha(canonicalize(physSnapshotOf(doc)));
    reflectToPhys(doc, { hash: before, by: 'u1' });
    expect(sha(canonicalize(physSnapshotOf(doc)))).toBe(before);
    const snap = toSnapshot(doc);
    expect(snap.pm?.n).toBe(1);
    const d2 = fromSnapshot(snap);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
    expect(() => fromSnapshot({ ...snap, pm: { n: 0 } as never })).toThrow(/pm/);
  });
  it('[F-454] 형식이 틀린 입력은 던지고 문서는 그대로', () => {
    const { doc } = sample();
    expect(() => reflectToPhys(doc, { hash: '', by: 'u' })).toThrow();
    expect(() => reflectToPhys(doc, { hash: 'h', by: 'u', ckpt: '' })).toThrow();
    expect(() => reflectToPhys(doc, { hash: 'h', by: 'u', at: '' })).toThrow();
    expect(metaMap(doc).has('pm')).toBe(false);
  });
  it('[F-481] physModelOf = modelCheck opts.phys 모양(엔터티 · 관계 · extra)', () => {
    const s = sample();
    addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'nonid', fk: [{ child: s.ordCust, parent: s.custNo }], noFk: undefined });
    setAttrStd(s.doc, s.ord, s.ordCust, { s: 'ok' });
    const m = physModelOf(physSnapshotOf(s.doc));
    expect(ids(m.entities)).toEqual(['e-cust', 'e-ord']);
    expect(ids(m.relations)).toEqual(['r1']);
    expect(m.extra?.attrs?.[s.ordCust]).toEqual({ s: 'ok' });
    expect(physModelOf({ entities: [], relations: [] })).toEqual({ entities: [], relations: [] });
  });
  it('[F-454] 쓰기 검증 — pm 형식 오류만 거절, 맞는 반영은 통과', () => {
    const { doc } = sample();
    expect(validated(doc, (p) => reflectToPhys(p, { hash: 'h', by: 'u' })).ok).toBe(true);
    const bad = validated(doc, (p) => metaMap(p).set('pm', { n: 'x' }));
    expect(bad.issues.map((i) => i.path)).toEqual(['meta.pm']);
  });
});

/* ---------------- 2. 숨긴 관계선 ---------------- */
function withRels() {
  const s = sample();
  addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'nonid' });
  addRelation(s.doc, { id: 'r2', from: s.ord, to: s.cust, kind: 'one' });
  addView(s.doc, { id: 'v1', name: '기본' });
  return s;
}
describe('[F-451][F-756] 보기에서 숨긴 관계선', () => {
  it('[F-756] 숨기기 · 보이기 — 한 갱신 · 바뀐 수 · 스냅샷 hide(id 순)', () => {
    const { doc } = withRels();
    expect(countUpdates(doc, () => expect(setRelationHidden(doc, 'v1', ['r2', 'r1'], true)).toBe(2))).toBe(1);
    expect(setRelationHidden(doc, 'v1', 'r1', true)).toBe(0);
    expect(liveItems(doc).views[0]!.hide).toEqual(['r1', 'r2']);
    expect(hiddenRelationsOf(doc, 'v1')).toEqual(['r1', 'r2']);
    expect(setRelationHidden(doc, 'v1', 'r1', false)).toBe(1);
    expect(toSnapshot(doc).views[0]!.hide).toEqual(['r2']);
    setRelationHidden(doc, 'v1', 'r2', false);
    expect('hide' in toSnapshot(doc).views[0]!).toBe(false);
  });
  it('[F-451] 지운 관계는 스냅샷 hide에서 빠지고, 되살리면 다시 숨김 · 지운 관계를 새로 숨기면 던짐', () => {
    const { doc, ord } = withRels();
    setRelationHidden(doc, 'v1', ['r1', 'r2'], true);
    const del = deleteEntity(doc, ord, { by: 'u' });
    expect(del.ok).toBe(true);
    expect(liveItems(doc).views[0]!.hide).toBeUndefined();
    expect(hiddenRelationsOf(doc, 'v1')).toEqual([]);
    expect(() => setRelationHidden(doc, 'v1', 'r1', true)).toThrow(/r1/);
    restoreGroup(doc, (del as { grp: string }).grp);
    expect(liveItems(doc).views[0]!.hide).toEqual(['r1', 'r2']);
    expect(() => setRelationHidden(doc, 'v-none', 'r1', true)).toThrow(/보기/);
  });
  it('[F-451] 스냅샷 왕복 · 쓰기 검증(없는 관계 · 형식 오류 거절)', () => {
    const { doc } = withRels();
    setRelationHidden(doc, 'v1', 'r2', true);
    const snap = toSnapshot(doc);
    expect(canonicalize(toSnapshot(fromSnapshot(snap)))).toBe(canonicalize(snap));
    expect(validated(doc, (p) => setRelationHidden(p, 'v1', 'r1', true)).ok).toBe(true);
    const r = validated(doc, (p) => { viewsMap(p).get('v1')!.set('hide:r-none', true); viewsMap(p).get('v1')!.set('hide:r1', 'yes'); });
    expect(r.issues.map((i) => `${i.code}:${i.path}`)).toEqual(['dangling-relation:views.v1.hide:r-none', 'format:views.v1.hide:r1']);
  });
  it('[F-756] 동시 편집 — 한쪽이 숨기는 사이 다른 쪽이 그 관계를 지움: 결정적 · 숨김 표시 손실 0', () => {
    const { doc } = withRels();
    const a = clone(doc), b = clone(doc);
    setRelationHidden(a, 'v1', ['r1', 'r2'], true);
    relationsMap(b).get('r1')!.set('del', { at: 't', by: 'u2', grp: 'g' });
    // 두 쪽 갱신 모두 쓰기 검증을 통과한다
    expect(validateUpdate(doc, Y.encodeStateAsUpdate(a, Y.encodeStateVector(doc))).ok).toBe(true);
    expect(validateUpdate(doc, Y.encodeStateAsUpdate(b, Y.encodeStateVector(doc))).ok).toBe(true);
    exchange(a, b);
    expect(canonicalize(toSnapshot(a))).toBe(canonicalize(toSnapshot(b)));
    expect(toSnapshot(a).views[0]!.hide).toEqual(['r2']);
    expect(toSnapshot(a).relations.map((r) => r.id)).toEqual(['r2']);
    // 숨김 표시 자체는 둘 다 남는다(되살리면 다시 숨김)
    const keys = [...viewsMap(a).get('v1')!.keys()].filter((k) => k.startsWith('hide:')).sort();
    expect(keys).toEqual(['hide:r1', 'hide:r2']);
    expect(checkStructure(a)).toEqual([]);
  });
  it('[F-756] 동시 편집 — 두 쪽이 다른 관계를 동시에 숨김: 둘 다 남는다', () => {
    const { doc } = withRels();
    const a = clone(doc), b = clone(doc);
    setRelationHidden(a, 'v1', 'r1', true);
    setRelationHidden(b, 'v1', 'r2', true);
    exchange(a, b);
    expect(hiddenRelationsOf(a, 'v1')).toEqual(['r1', 'r2']);
    expect(hiddenRelationsOf(b, 'v1')).toEqual(['r1', 'r2']);
  });
});

/* ---------------- 3. 보기 순서 ---------------- */
function views3() {
  const { doc } = sample();
  for (const id of ['v-c', 'v-a', 'v-b']) addView(doc, { id, name: id });
  return doc;
}
describe('[F-694] 보기 순서', () => {
  it('[F-694] 순서 칸 없는 옛 보기는 id 순 · 처음 옮기면 새 순서대로 1, 2, … · 한 갱신', () => {
    const doc = views3();
    expect(ids(liveItems(doc).views)).toEqual(['v-a', 'v-b', 'v-c']);
    expect(countUpdates(doc, () => expect(moveView(doc, 'v-c', 'v-a')).toBe(true))).toBe(1);
    expect(ids(liveItems(doc).views)).toEqual(['v-c', 'v-a', 'v-b']);
    expect(['v-c', 'v-a', 'v-b'].map((id) => viewsMap(doc).get(id)!.get('ord'))).toEqual([1, 2, 3]);
    // 이웃 사이 값 하나만 쓴다
    expect(countUpdates(doc, () => moveView(doc, 'v-b', 'v-a'))).toBe(1);
    expect(ids(liveItems(doc).views)).toEqual(['v-c', 'v-b', 'v-a']);
    expect(viewsMap(doc).get('v-b')!.get('ord')).toBe(1.5);
    moveView(doc, 'v-c', null);
    expect(ids(liveItems(doc).views)).toEqual(['v-b', 'v-a', 'v-c']);
    moveView(doc, 'v-c', 'v-b');
    expect(ids(liveItems(doc).views)).toEqual(['v-c', 'v-b', 'v-a']);
    expect(moveView(doc, 'v-c', 'v-c')).toBe(false);
    expect(moveView(doc, 'v-c', 'v-b')).toBe(false);
    expect(moveView(doc, 'v-a', null)).toBe(false);
    expect(() => moveView(doc, 'v-x', null)).toThrow();
  });
  it('[F-694] createView는 순서를 쓰는 문서면 끝 번호, 아니면 옛 방식 · 왕복이 순서를 지킨다', () => {
    const doc = views3();
    createView(doc, { id: 'v-0', name: '옛' });
    expect(viewsMap(doc).get('v-0')!.has('ord')).toBe(false);
    moveView(doc, 'v-c', 'v-0');
    createView(doc, { id: 'v-aa', name: '새' });
    const order = ids(liveItems(doc).views);
    expect(order).toEqual(['v-c', 'v-0', 'v-a', 'v-b', 'v-aa']);
    const snap = toSnapshot(doc);
    const d2 = fromSnapshot(snap);
    expect(ids(liveItems(d2).views)).toEqual(order);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
  });
  it('[F-694] 쓰기 검증 — ord 형식 오류만 거절', () => {
    const doc = views3();
    expect(validated(doc, (p) => moveView(p, 'v-c', 'v-a')).ok).toBe(true);
    expect(validated(doc, (p) => viewsMap(p).get('v-a')!.set('ord', 'x')).issues.map((i) => i.path)).toEqual(['views.v-a.ord']);
  });
  it('[F-694] 동시 편집 — 두 쪽이 동시에 다른 보기를 옮김: 결정적 · 두 옮김 모두 남음 · 보기 손실 0', () => {
    const doc = views3();
    moveView(doc, 'v-c', 'v-a'); // 순서 칸을 매긴다: c a b
    const a = clone(doc), b = clone(doc);
    moveView(a, 'v-c', null); // a b c
    moveView(b, 'v-b', 'v-a'); // c b a
    exchange(a, b);
    const oa = ids(liveItems(a).views), ob = ids(liveItems(b).views);
    expect(oa).toEqual(ob);
    expect(oa).toEqual(['v-b', 'v-a', 'v-c']);
    expect(new Set(oa).size).toBe(3);
  });
  it('[F-694] 동시 편집 — 옛 문서에서 두 쪽이 처음 옮김(순번 매기기가 겹침): 결정적 · 보기 손실 0', () => {
    const doc = views3();
    const a = clone(doc), b = clone(doc);
    moveView(a, 'v-c', 'v-a');
    moveView(b, 'v-a', null);
    exchange(a, b);
    expect(ids(liveItems(a).views)).toEqual(ids(liveItems(b).views));
    expect(liveItems(a).views.length).toBe(3);
  });
});

/* ---------------- 4. 관계 FK 만들기 ---------------- */
describe('[F-756] 관계 FK 만들기(BH-model-409 · 410)', () => {
  it('[F-756] 겹침 없는 관계 — auto 행 · 한 갱신 · 부모 키 타입 복사', () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-pay', name: '결제', attrs: [{ id: 'a-pay-no', name: '결제번호', phys: 'PAY_NO', pk: true }] });
    addRelation(s.doc, { id: 'r1', from: s.cust, to: 'e-pay', kind: 'nonid' });
    let n = 0;
    const plan = relationFkPlan(s.doc, 'r1', { newId: () => `new-${++n}` });
    expect(plan.ok && plan.plan.rows.map((r) => [r.choice, r.make?.id, r.pk])).toEqual([['auto', 'new-1', undefined]]);
    if (!plan.ok) return;
    expect(plan.clashes).toEqual([]);
    let res!: ReturnType<typeof createRelationFk>;
    expect(countUpdates(s.doc, () => { res = createRelationFk(s.doc, plan.plan); })).toBe(1);
    expect(res).toEqual({ ok: true, relations: [], used: [], made: ['new-1'] });
    const r = liveItems(s.doc).relations[0]!;
    expect(r.fk).toEqual([{ child: 'new-1', parent: s.custNo }]);
    const made = readEntityById(s.doc, 'e-pay')!.attrs.find((a) => a.id === 'new-1')!;
    expect([made.name, made.phys, made.type, made.len, made.dom]).toEqual(['고객번호', 'CUST_NO', 'V', 20, 'd-no']);
    expect(relationFkPlan(s.doc, 'r1')).toEqual({ ok: false, reason: 'has-fk' });
  });
  it('[F-756] 중복 속성 해소 — 같은 이름 속성은 use(식별 관계면 PK로 승격), 쓸 수 없으면 new(_2)', () => {
    const s = sample();
    addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'id' });
    const p1 = relationFkPlan(s.doc, 'r1');
    expect(p1.ok && p1.plan.rows.map((r) => [r.choice, r.use?.attr, r.pk])).toEqual([['use', s.ordCust, true]]);
    expect(p1.ok && p1.clashes).toEqual([0]);
    // 그 속성이 이미 다른 관계의 FK면 new
    addRelation(s.doc, { id: 'r0', from: s.ord, to: s.ord, kind: 'nonid', fk: [{ child: s.ordCust, parent: s.ordNo }] });
    const p2 = relationFkPlan(s.doc, 'r1', { newId: () => 'n1' });
    expect(p2.ok && p2.plan.rows.map((r) => [r.choice, r.make?.name, r.make?.phys])).toEqual([['new', '고객번호_2', 'CUST_NO_2']]);
    if (!p2.ok) return;
    const res = createRelationFk(s.doc, p2.plan);
    expect(res.ok).toBe(true);
    const n1 = readEntityById(s.doc, s.ord)!.attrs.find((a) => a.id === 'n1')!;
    expect([n1.pk, n1.nn]).toEqual([true, true]);
  });
  it('[F-756] 재귀 관계 — 자기 PK는 쓰지 않고 new', () => {
    const s = sample();
    addRelation(s.doc, { id: 'rs', from: s.cust, to: s.cust, kind: 'nonid' });
    const p = relationFkPlan(s.doc, 'rs', { newId: () => 'n1' });
    expect(p.ok && p.plan.rows.map((r) => [r.choice, r.make?.name, r.pk])).toEqual([['new', '고객번호_2', undefined]]);
    if (p.ok) expect(createRelationFk(s.doc, p.plan).ok).toBe(true);
  });
  it('[F-756] 만들 수 없는 관계 — gone · mn · no-key', () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-nokey', name: '키없음', attrs: [{ id: 'x1', name: '값' }] });
    addRelation(s.doc, { id: 'rm', from: s.cust, to: s.ord, kind: 'mn' });
    addRelation(s.doc, { id: 'rk', from: 'e-nokey', to: s.ord, kind: 'nonid' });
    expect(relationFkPlan(s.doc, 'none')).toEqual({ ok: false, reason: 'gone' });
    expect(relationFkPlan(s.doc, 'rm')).toEqual({ ok: false, reason: 'mn' });
    expect(relationFkPlan(s.doc, 'rk')).toEqual({ ok: false, reason: 'no-key' });
    addRelation(s.doc, { id: 'rd', from: s.cust, to: 'e-nokey', kind: 'nonid' });
    entitiesMap(s.doc).get('e-nokey')!.set('del', { at: 't', by: 'u', grp: 'g' });
    relationsMap(s.doc).get('rd')!.delete('del');
    expect(relationFkPlan(s.doc, 'rd')).toEqual({ ok: false, reason: 'gone' });
  });
  it('[F-756] 동료 편집 보호 — 부모 키가 그사이 바뀌면 stale · FK가 그사이 생기면 exists · 어느 쪽도 문서 그대로', () => {
    const s = sample();
    addRelation(s.doc, { id: 'r1', from: s.cust, to: s.ord, kind: 'nonid' });
    const p = relationFkPlan(s.doc, 'r1', { newId: () => 'n1' });
    if (!p.ok) throw new Error('plan');
    attrsOf(s.doc, s.cust)!.get(s.custNo)!.set('len', 30);
    const before = canonicalize(toSnapshot(s.doc));
    const r1 = createRelationFk(s.doc, p.plan);
    expect(r1.ok === false && r1.issues.map((i) => i.code)).toEqual(['stale']);
    attrsOf(s.doc, s.cust)!.get(s.custNo)!.set('len', 20);
    relationsMap(s.doc).get('r1')!.get('fk').set(s.ordCust, s.custNo);
    const mid = canonicalize(toSnapshot(s.doc));
    const r2 = createRelationFk(s.doc, p.plan);
    expect(r2.ok === false && r2.issues.map((i) => i.code)).toEqual(['exists']);
    expect(canonicalize(toSnapshot(s.doc))).toBe(mid);
    expect(before).not.toBe(mid);
  });
});

/* ---------------- 5. 참조 사본 원본 새 판 갱신 ---------------- */
function refDoc() {
  const s = sample();
  addEntity(s.doc, {
    id: 'e-ref', name: '공통코드', phys: 'TB_CD', ref: { area: 'a-cm', id: 'e-src', ver: 1 },
    attrs: [{ id: 'c1', name: '코드', phys: 'CD', type: 'V', len: 10, pk: true, nn: true }, { id: 'c2', name: '코드명', phys: 'CD_NM', type: 'V', len: 50 }, { id: 'c3', name: '비고', phys: 'RMK' }],
  });
  addRelation(s.doc, { id: 'rr', from: 'e-ref', to: s.ord, kind: 'nonid', fk: [{ child: s.ordCust, parent: 'c3' }] });
  const src: RefSource = {
    area: 'a-cm', id: 'e-src', ver: 2,
    entity: {
      name: '공통코드', phys: 'TB_CD', desc: 'v2',
      attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 20, scale: null, pk: true, nn: true, dom: null, desc: '' }, { name: '코드명', phys: 'CD_NM', type: 'V', len: 100, scale: null, pk: false, nn: true, dom: null, desc: '', defaultValue: '-' }, { name: '사용여부', phys: 'USE_YN', type: 'C', len: 1, scale: null, pk: false, nn: false, dom: null, desc: '' }],
    },
  };
  return { ...s, src };
}
describe('[F-757] 참조 사본 원본 새 판 갱신(BH-model-249)', () => {
  it('[F-757] refreshRefCopy — 한 갱신 · 짝 지은 속성 id 유지 · 없는 속성 지움 + FK 짝 정리 · ver 올림', () => {
    const { doc, src } = refDoc();
    let res!: ReturnType<typeof refreshRefCopy>;
    expect(countUpdates(doc, () => { res = refreshRefCopy(doc, 'e-ref', src, { by: 'u', newId: () => 'c-new' }); })).toBe(1);
    expect(res).toEqual({ ok: true, kept: ['c1', 'c2'], made: ['c-new'], removed: ['c3'], fkRemoved: 1 });
    const e = readEntityById(doc, 'e-ref')!;
    expect(e.ref).toEqual({ area: 'a-cm', id: 'e-src', ver: 2 });
    expect(refContentPrint(e)).toBe(refContentPrint(src.entity));
    expect(e.attrs.map((a) => a.id)).toEqual(['c1', 'c2', 'c-new']);
    expect(checkStructure(doc)).toEqual([]);
    expect(refreshRefCopy(doc, 'e-ref', src, { by: 'u' })).toEqual({ ok: false, reason: 'not-newer' });
  });
  it('[F-757] 거절 이유 — not-found · not-ref · other-source · format', () => {
    const { doc, src, cust } = refDoc();
    expect(refreshRefCopy(doc, 'none', src, { by: 'u' })).toEqual({ ok: false, reason: 'not-found' });
    expect(refreshRefCopy(doc, cust, src, { by: 'u' })).toEqual({ ok: false, reason: 'not-ref' });
    expect(refreshRefCopy(doc, 'e-ref', { ...src, id: 'e-other' }, { by: 'u' })).toEqual({ ok: false, reason: 'other-source' });
    expect(refreshRefCopy(doc, 'e-ref', { ...src, ver: 0 }, { by: 'u' })).toEqual({ ok: false, reason: 'format' });
  });
  it('[F-757] 쓰기 검증 — 근거(refSources)가 있으면 새 판 통째 갱신 허용, 근거가 없으면 ref-modified 유지', () => {
    const { doc, src } = refDoc();
    const run = (o?: { refSources: RefSource[] }) => validated(doc, (p) => refreshRefCopy(p, 'e-ref', src, { by: 'u', newId: () => 'c-new' }), o);
    expect(run().issues.map((i) => i.code)).toEqual(['ref-modified']);
    expect(run({ refSources: [src] })).toEqual({ ok: true, issues: [] });
    // 다른 판 · 다른 내용의 근거로는 허용하지 않는다
    expect(run({ refSources: [{ ...src, ver: 3 }] }).ok).toBe(false);
    expect(run({ refSources: [{ ...src, entity: { ...src.entity, desc: 'v3' } }] }).ok).toBe(false);
  });
  it('[F-757] 거절 유지 — 손편집(이름 바꾸기 · 판만 올리기 · 갱신에 다른 칸을 섞기)', () => {
    const { doc, src } = refDoc();
    const o = { refSources: [src] };
    expect(validated(doc, (p) => entitiesMap(p).get('e-ref')!.set('name', '바꿈'), o).issues.map((i) => i.code)).toEqual(['ref-modified']);
    expect(validated(doc, (p) => entitiesMap(p).get('e-ref')!.set('ref', { area: 'a-cm', id: 'e-src', ver: 2 }), o).ok).toBe(false);
    const mixed = validated(doc, (p) => { refreshRefCopy(p, 'e-ref', src, { by: 'u', newId: () => 'c-new' }); setEntityStd(p, 'e-ref', { term: 't-x' }); }, o);
    expect(mixed.issues.map((i) => i.code)).toEqual(['ref-modified']);
    const mixed2 = validated(doc, (p) => { refreshRefCopy(p, 'e-ref', src, { by: 'u', newId: () => 'c-new' }); attrsOf(p, 'e-ref')!.get('c1')!.set('desc', '손'); }, o);
    expect(mixed2.ok).toBe(false);
    // 보통 엔터티를 참조 사본으로 바꾸는 것은 근거가 있어도 거절
    expect(validated(doc, (p) => entitiesMap(p).get('e-cust')!.set('ref', { area: 'a-cm', id: 'e-src', ver: 2 }), o).ok).toBe(false);
  });
});

/* ---------------- 6. 연결 참조 서명(MD-50) ---------------- */
describe('[F-696] 연결 참조 서명(MD-50)', () => {
  const src = { term: { id: 't1', ver: 3 }, words: [{ id: 'w1', ver: 1 }, { id: 'w2', ver: 5 }], dom: { id: 'd1', ver: '2026-12-01' }, cls: { id: 'c1', ver: 1 }, grp: null };
  it('[F-696] termSigText — 키 순서 · 유니코드 정규형과 상관없이 같고, 정의 판이 바뀌면 다르다', () => {
    const t = termSigText(src);
    expect(termSigText({ grp: null, cls: src.cls, dom: src.dom, words: src.words, term: src.term })).toBe(t);
    expect(termSigText({ ...src, dom: { id: 'd1', ver: '2026-12-02' } })).not.toBe(t);
    expect(termSigText({ term: { id: '한글'.normalize('NFD'), ver: 1 } })).toBe(termSigText({ term: { id: '한글', ver: 1 } }));
  });
  it('[F-696] 서명 기록 → 스냅샷 · 왕복 · 비교(same · changed · relinked · none)', () => {
    const s = sample();
    const sig = termSigOf(src, sha(termSigText(src)));
    expect(sig).toEqual({ term: 't1', words: ['w1', 'w2'], dom: 'd1', cls: 'c1', h: sha(termSigText(src)) });
    setAttrStd(s.doc, s.ord, s.ordCust, { term: 't1', sig });
    setEntityStd(s.doc, s.ord, { term: 't-ord', sig: { term: 't-ord', h: 'hx' } });
    const snap = toSnapshot(s.doc);
    const ord = snap.entities.find((e) => e.id === s.ord)!;
    expect(ord.attrs.find((a) => a.id === s.ordCust)!.sig).toEqual(sig);
    expect(ord.sig).toEqual({ term: 't-ord', h: 'hx' });
    expect(canonicalize(toSnapshot(fromSnapshot(snap)))).toBe(canonicalize(snap));
    // 약어는 같고 도메인 정의만 바뀐 경우 → changed(F-696 놓치던 경우)
    const now = termSigOf({ ...src, dom: { id: 'd1', ver: '2026-12-09' } }, sha(termSigText({ ...src, dom: { id: 'd1', ver: '2026-12-09' } })));
    expect(compareTermSig(sig, now)).toBe('changed');
    expect(compareTermSig(sig, sig)).toBe('same');
    expect(compareTermSig(sig, { ...sig, dom: 'd2' })).toBe('relinked');
    expect(compareTermSig(undefined, sig)).toBe('none');
    // 연결을 풀면 서명도 지운다
    setAttrStd(s.doc, s.ord, s.ordCust, { term: null, sig: null });
    expect(readEntityById(s.doc, s.ord)!.attrs.find((a) => a.id === s.ordCust)!.sig).toBeUndefined();
  });
  it('[F-696] 형식 — 쓰기 함수는 던지고(문서 그대로), 쓰기 검증은 형식 오류만 거절', () => {
    const s = sample();
    expect(() => setAttrStd(s.doc, s.ord, s.ordCust, { sig: { term: '', h: 'h' } })).toThrow(/서명/);
    expect(() => setAttrStd(s.doc, s.ord, s.ordCust, { sig: { term: 't', h: 'h', extra: 1 } as unknown as TermSig })).toThrow();
    expect(readEntityById(s.doc, s.ord)!.attrs.every((a) => a.sig === undefined)).toBe(true);
    const ok = validated(s.doc, (p) => setAttrStd(p, s.ord, s.ordCust, { sig: { term: 't', h: 'h', words: ['w'] } }));
    expect(ok.ok).toBe(true);
    const bad = validated(s.doc, (p) => { attrsOf(p, s.ord)!.get(s.ordCust)!.set('sig', { term: 't' }); entitiesMap(p).get(s.ord)!.set('sig', 'x'); });
    expect(bad.issues.map((i) => i.path)).toEqual([`entities.${s.ord}.sig`, `entities.${s.ord}.attrs.${s.ordCust}.sig`]);
    // 형식이 틀린 서명은 읽을 때 칸 없음
    attrsOf(s.doc, s.ord)!.get(s.ordCust)!.set('sig', { term: 't' });
    expect(readEntityById(s.doc, s.ord)!.attrs.find((a) => a.id === s.ordCust)!.sig).toBeUndefined();
  });
});

/* ---------------- 7. 화면 쓰기 공용화 ---------------- */
describe('[F-467] 화면 쓰기 공용 함수(apps/web edits.ts와 같은 동작)', () => {
  it('[F-467] 상수 — RESERVED_VIEWS · ALL_VIEW · 속성 기본값이 makeAttr 기본값과 같다', () => {
    expect(RESERVED_VIEWS).toEqual({ all: '전체', phys: '물리' });
    expect(ALL_VIEW).toBe('all');
    const [, m] = makeAttr({ name: 'x' }, 1);
    const d = new Y.Doc(); d.getMap('t').set('a', m);
    const j = m.toJSON();
    expect(Object.fromEntries(Object.keys(ATTR_DEFAULTS).map((k) => [k, j[k]]))).toEqual(ATTR_DEFAULTS);
  });
  it('[F-467] createEntity — 한 갱신 · ‘전체’ 보기를 같은 갱신에서 만든다 · 분류 칸', () => {
    const { doc } = sample();
    let id = '';
    expect(countUpdates(doc, () => { id = createEntity(doc, { id: 'e-new', name: '새엔터티', x: 10, y: 20, cls: 'M' }); })).toBe(1);
    const v = liveItems(doc).views.find((x) => x.id === ALL_VIEW)!;
    expect([v.name, v.pos]).toEqual(['전체', [{ entity: id, x: 10, y: 20 }]]);
    expect(readEntityById(doc, id)!.cls).toBe('M');
    expect(() => createEntity(doc, { name: 'x', x: 0, y: 0, view: 'v-none' })).toThrow(/보기/);
    expect(entitiesMap(doc).size).toBe(3); // 실패한 만들기는 문서를 바꾸지 않는다
  });
  it('[F-467][F-478] renameEntity · setEntityDesc · setEntityCls — 같은 값 · 빈 이름은 false(갱신 없음)', () => {
    const { doc, cust } = sample();
    expect(countUpdates(doc, () => expect(renameEntity(doc, cust, '  고객  ')).toBe(false))).toBe(0);
    expect(renameEntity(doc, cust, '   ')).toBe(false);
    expect(renameEntity(doc, cust, ' 손님 ', 'TB_GUEST')).toBe(true);
    expect([readEntityById(doc, cust)!.name, readEntityById(doc, cust)!.phys]).toEqual(['손님', 'TB_GUEST']);
    expect(setEntityDesc(doc, cust, '설명')).toBe(true);
    expect(setEntityDesc(doc, cust, '설명')).toBe(false);
    expect(setEntityCls(doc, cust, 'K')).toBe(true);
    expect(setEntityCls(doc, cust, 'K')).toBe(false);
    expect(setEntityCls(doc, cust, null)).toBe(true);
    expect(setEntityCls(doc, cust, '')).toBe(false);
    expect(() => renameEntity(doc, 'none', 'x')).toThrow(/엔터티/);
  });
  it('[F-467][F-478] setAttr — 바뀐 것 없음이면 false · 갱신 0, 바뀌면 true · 갱신 1 · setAttrs 수', () => {
    const { doc, ord, ordCust, ordNo } = sample();
    expect(countUpdates(doc, () => expect(setAttr(doc, ord, ordCust, { name: '고객번호', len: 10 })).toBe(false))).toBe(0);
    expect(countUpdates(doc, () => expect(setAttr(doc, ord, ordCust, { len: 20, s: 'ok' })).toBe(true))).toBe(1);
    expect(() => setAttr(doc, ord, 'none', { len: 1 })).toThrow(/속성/);
    expect(setAttrs(doc, [])).toBe(0);
    expect(setAttrs(doc, [{ eid: ord, aid: ordCust, patch: { len: 20 } }, { eid: ord, aid: ordNo, patch: { desc: 'd' } }, { eid: ord, aid: 'none', patch: { desc: 'd' } }])).toBe(1);
  });
  it('[F-467] addAttribute · moveAttr(묶음 안 · 끝이면 edge) · deleteAttr(grp)', () => {
    const { doc, ord, ordCust, ordNo } = sample();
    const aid = addAttribute(doc, ord, { id: 'a-x', name: '비고' });
    expect(readEntityById(doc, ord)!.attrs.map((a) => a.id)).toEqual([ordNo, ordCust, 'a-ord-amt', aid]);
    expect(moveAttr(doc, ord, ordNo, -1)).toBe('edge'); // PK 묶음 하나뿐
    expect(moveAttr(doc, ord, aid, -1)).toBe('moved');
    expect(readEntityById(doc, ord)!.attrs.map((a) => a.id)).toEqual([ordNo, ordCust, aid, 'a-ord-amt']);
    expect(moveAttr(doc, ord, 'a-ord-amt', 1)).toBe('edge');
    attrsOf(doc, ord)!.get(aid)!.set('ord', 3);
    attrsOf(doc, ord)!.get('a-ord-amt')!.set('ord', 3);
    expect(moveAttr(doc, ord, aid, -1)).toBe('moved'); // 같은 순번이면 반 칸
    expect(readEntityById(doc, ord)!.attrs.map((a) => a.id)).toEqual([ordNo, ordCust, aid, 'a-ord-amt']);
    const grp = deleteAttr(doc, ord, aid, 'u1');
    expect(attrsOf(doc, ord)!.get(aid)!.get('del')).toMatchObject({ by: 'u1', grp });
    expect(() => addAttribute(doc, 'none', { name: 'x' })).toThrow();
  });
  it('[F-467] 메모 — 작성자(by) · 본문 · 위치 · 지움', () => {
    const { doc } = sample();
    const id = createMemo(doc, { id: 'm1', text: '', x: 1, y: 2, view: null, by: '홍길동' });
    expect(liveItems(doc).memos).toEqual([{ id, text: '', view: null, x: 1, y: 2, imp: null, by: '홍길동' }]);
    expect(setMemoText(doc, id, '본문')).toBe(true);
    expect(setMemoText(doc, id, '본문')).toBe(false);
    expect(moveMemo(doc, id, 1, 2)).toBe(false);
    expect(moveMemo(doc, id, 3, 4)).toBe(true);
    deleteMemo(doc, id, 'u1');
    expect(liveItems(doc).memos).toEqual([]);
    expect(() => setMemoText(doc, id, 'x')).toThrow(/메모/);
    createMemo(doc, { id: 'm2', text: 't', x: 0, y: 0, view: null });
    expect('by' in liveItems(doc).memos[0]!).toBe(false);
  });
  it('[F-467] setPositions — 같은 위치는 쓰지 않고, 바뀐 것만 한 갱신', () => {
    const { doc, cust, ord } = sample();
    expect(countUpdates(doc, () => setPositions(doc, ALL_VIEW, new Map()))).toBe(0);
    setPositions(doc, ALL_VIEW, new Map([[cust, { x: 1, y: 1 }]]));
    expect(countUpdates(doc, () => setPositions(doc, ALL_VIEW, new Map([[cust, { x: 1, y: 1 }], [ord, { x: 2, y: 2 }]])))).toBe(1);
    expect(countUpdates(doc, () => setPositions(doc, ALL_VIEW, new Map([[cust, { x: 1, y: 1 }]])))).toBe(0);
    expect(liveItems(doc).views.find((v) => v.id === ALL_VIEW)!.pos).toEqual([{ entity: cust, x: 1, y: 1 }, { entity: ord, x: 2, y: 2 }]);
    expect(() => setPositions(doc, 'v-none', new Map([[cust, { x: 0, y: 0 }]]))).toThrow();
  });
});

/* ---------------- 8. 엔터티 그린 순서 ---------------- */
describe('[F-821] 엔터티 그린 순서', () => {
  it('[F-821] createEntity는 생성 순번을 이어 주고 liveItems는 그린 순서(순번 없는 옛 엔터티가 먼저 · id 순)', () => {
    const { doc } = sample(); // e-cust · e-ord(순번 없음)
    createEntity(doc, { id: 'e-z', name: 'z', x: 0, y: 0 });
    createEntity(doc, { id: 'e-a', name: 'a', x: 0, y: 0 });
    expect(ids(liveItems(doc).entities)).toEqual(['e-cust', 'e-ord', 'e-z', 'e-a']);
    expect(nextEntitySeq(doc)).toBe(3);
    // 지운 엔터티의 순번도 다시 쓰지 않는다
    deleteEntity(doc, 'e-a', { by: 'u' });
    expect(nextEntitySeq(doc)).toBe(3);
  });
  it('[F-821] 스냅샷 왕복이 그린 순서를 지키고 해시가 같다', () => {
    const { doc } = sample();
    createEntity(doc, { id: 'e-z', name: 'z', x: 0, y: 0 });
    createEntity(doc, { id: 'e-a', name: 'a', x: 0, y: 0 });
    const snap = toSnapshot(doc);
    const d2 = fromSnapshot(snap);
    expect(ids(liveItems(d2).entities)).toEqual(['e-cust', 'e-ord', 'e-z', 'e-a']);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
    createEntity(d2, { id: 'e-b', name: 'b', x: 0, y: 0 });
    expect(ids(liveItems(d2).entities)).toEqual(['e-cust', 'e-ord', 'e-z', 'e-a', 'e-b']);
  });
  it('[F-821] 동시 편집 — 두 쪽이 같은 순번으로 만들면 id 순(결정적) · 엔터티 손실 0', () => {
    const { doc } = sample();
    const a = clone(doc), b = clone(doc);
    createEntity(a, { id: 'e-y', name: 'y', x: 0, y: 0 });
    createEntity(b, { id: 'e-x', name: 'x', x: 0, y: 0 });
    exchange(a, b);
    expect(ids(liveItems(a).entities)).toEqual(['e-cust', 'e-ord', 'e-x', 'e-y']);
    expect(ids(liveItems(b).entities)).toEqual(ids(liveItems(a).entities));
    expect(validated(doc, (p) => createEntity(p, { name: 'n', x: 0, y: 0 })).ok).toBe(true);
    expect(validated(doc, (p) => entitiesMap(p).get('e-cust')!.set('seq', 'x')).issues.map((i) => i.path)).toEqual(['entities.e-cust.seq']);
  });
  it('[F-821] sortEntities — 화면 목록을 liveItems와 같은 순서로', () => {
    const { doc } = sample();
    createEntity(doc, { id: 'e-0', name: '0', x: 0, y: 0 });
    const list = [{ id: 'e-0' }, { id: 'e-ord' }, { id: 'e-cust' }, { id: 'e-gone' }];
    expect(ids(sortEntities(doc, list))).toEqual(['e-cust', 'e-gone', 'e-ord', 'e-0']);
  });
});

/* ---------------- 9. 엔터티 읽기 ---------------- */
describe('[F-703] 엔터티 읽기 함수', () => {
  it('[F-703] readEntityById · readEntity = liveItems의 그 엔터티(표준 표시 · 선택 칸 포함), 지웠거나 없으면 null', () => {
    const s = sample();
    setAttrStd(s.doc, s.ord, s.ordCust, { s: 'req', reqDoc: 'REQ-1', term: 't1' });
    setEntityStd(s.doc, s.ord, { term: 't-ord', ex: true, exReason: '외부', cls: 'M' });
    const l = liveItems(s.doc);
    expect(readEntityById(s.doc, s.ord)).toEqual(l.entities.find((e) => e.id === s.ord));
    expect(readEntity(entitiesMap(s.doc).get(s.cust)!)).toEqual(l.entities.find((e) => e.id === s.cust));
    // 형식이 틀린 선택 칸은 칸 없음
    attrsOf(s.doc, s.ord)!.get(s.ordCust)!.set('s', 'bogus');
    expect(readEntityById(s.doc, s.ord)!.attrs.find((a) => a.id === s.ordCust)!.s).toBeUndefined();
    deleteEntity(s.doc, s.ord, { by: 'u' });
    expect(readEntityById(s.doc, s.ord)).toBeNull();
    expect(readEntityById(s.doc, 'none')).toBeNull();
  });
});

/* ---------------- 10. 배타 관계 · 11. 특수 이름 ID ---------------- */
describe('[F-451] 배타 관계 쓰기', () => {
  it('[F-451] setExclusive — 두 관계 이상에 같은 묶음 id(한 갱신) · clearExclusive가 그 묶음을 푼다', () => {
    const { doc } = withRels();
    expect(() => setExclusive(doc, ['r1', 'r1'])).toThrow(/2개/);
    let xg = '';
    expect(countUpdates(doc, () => { xg = setExclusive(doc, ['r1', 'r2'], 'g1'); })).toBe(1);
    expect(liveItems(doc).relations.map((r) => r.xg)).toEqual(['g1', 'g1']);
    expect(clearExclusive(doc, xg)).toEqual(['r1', 'r2']);
    expect(liveItems(doc).relations.map((r) => r.xg)).toEqual([undefined, undefined]);
    expect(clearExclusive(doc, 'none')).toEqual([]);
    expect(setExclusive(doc, ['r1', 'r2']).length).toBeGreaterThan(0);
  });
});

describe('[F-561] 특수 이름 ID 사전', () => {
  it('[F-561] toDdlExtra — __proto__ · constructor id도 제 칸이 되고, 없는 id를 읽으면 undefined', () => {
    const { doc } = sample();
    addEntity(doc, { id: '__proto__', name: '특수', uks: [['constructor']], term: 't-p', attrs: [{ id: 'constructor', name: '생성', s: 'ok', defaultValue: '0' }] });
    addRelation(doc, { id: 'toString', from: '__proto__', to: 'e-ord', kind: 'nonid', noFk: '이력' });
    const x = toDdlExtra(toSnapshot(doc));
    expect(Object.keys(x.entities!)).toEqual(['__proto__']);
    expect(Object.prototype.hasOwnProperty.call(x.entities, '__proto__')).toBe(true);
    expect(x.entities!['__proto__']).toEqual({ uks: [['constructor']], term: 't-p' });
    expect(Object.prototype.hasOwnProperty.call(x.attrs, 'constructor')).toBe(true);
    expect(x.attrs!['constructor']).toEqual({ def: '0', s: 'ok' });
    expect(x.relations!['toString']).toEqual({ noFk: '이력' });
    expect(x.attrs!['hasOwnProperty']).toBeUndefined();
    expect(JSON.parse(JSON.stringify(x)).entities.__proto__).toEqual({ uks: [['constructor']], term: 't-p' });
  });
});
