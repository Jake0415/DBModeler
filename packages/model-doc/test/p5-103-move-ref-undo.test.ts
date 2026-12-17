// T-P5-103 공동 편집 — 엔터티 영역 이동(원본에서 빼기 · 대상에 넣기 · 되돌리기 · 참조 따라가기) · 참조 가져오기 편집 ·
// 자동 배치 한 번에 반영 · 한 번에 되돌리기. 동작 행 태그는 105가 단다 — 여기는 요구 ID만.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  ALL_VIEW, BATCH_KINDS, MOVE_HOLD_MS_DEFAULT, MOVE_KINDS, addAttr, addEntity, addRelation, applyAutoLayout, isMoveKind, moveRequestKey, parseBatchRequest, attrsOf, createDoc, createModelUndo, entitiesMap, followMovedRef,
  importRefCopies, isLive, moveInEntity, moveOutEntity, newIssuesSince, planEntityMove, readEntityById, relationsMap, revertMoveOut,
  setAttr, setPositions, structureBaseline, validateUpdate, viewsMap,
  type RefSource,
} from '../src/index.js';
import { clone, countUpdates } from './fixtures.js';

const SRC = { systemCode: 'HR', area: 'a-src', ver: 2 };
const TGT = { systemCode: 'HR', area: 'a-tgt', ver: 1 };
const OTH = { systemCode: 'HR', area: 'a-oth', ver: 3 };
const BY = 'u-kim';

/** 원본: 고객(부모 · 자기 참조 상위고객) → 주문(자식, 고객번호 FK) */
function source(): Y.Doc {
  const d = createDoc(SRC);
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST', desc: '고객 정보', term: 't-cust', cls: 'master' });
  addAttr(d, 'e-cust', { id: 'a-cust-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, pk: true, nn: true, ord: 1 });
  addAttr(d, 'e-cust', { id: 'a-cust-nm', name: '고객명', phys: 'CUST_NM', type: 'V', len: 100, ord: 2 });
  addAttr(d, 'e-cust', { id: 'a-cust-up', name: '상위고객번호', phys: 'UP_CUST_NO', type: 'V', len: 20, ord: 3 });
  addEntity(d, { id: 'e-ord', name: '주문', phys: 'TB_ORD' });
  addAttr(d, 'e-ord', { id: 'a-ord-no', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 20, pk: true, nn: true });
  addAttr(d, 'e-ord', { id: 'a-ord-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20 });
  addRelation(d, { id: 'r-ord', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: 'a-cust-no' }] });
  addRelation(d, { id: 'r-self', from: 'e-cust', to: 'e-cust', kind: 'nonid', fk: [{ child: 'a-cust-up', parent: 'a-cust-no' }] });
  setPositions(d, ALL_VIEW, new Map([['e-cust', { x: 120, y: 80 }], ['e-ord', { x: 400, y: 80 }]]));
  return d;
}

/** 대상: 고객의 참조 사본(원본 v1 — 속성 id는 사본 것) + 결제(사본 고객번호를 FK로) */
function target(withRef = true): Y.Doc {
  const d = createDoc(TGT);
  if (withRef) {
    addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST', desc: '고객 정보', ref: { area: 'a-src', id: 'e-cust', ver: 1 } });
    addAttr(d, 'e-cust', { id: 'c-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, pk: true, nn: true, ord: 1 });
    addAttr(d, 'e-cust', { id: 'c-nm', name: '고객명', phys: 'CUST_NM', type: 'V', len: 100, ord: 2 });
    addAttr(d, 'e-cust', { id: 'c-old', name: '옛칸', phys: 'OLD_COL', type: 'V', len: 1, ord: 3 });
  }
  addEntity(d, { id: 'e-pay', name: '결제', phys: 'TB_PAY' });
  addAttr(d, 'e-pay', { id: 'a-pay-no', name: '결제번호', phys: 'PAY_NO', type: 'V', len: 20, pk: true, nn: true });
  addAttr(d, 'e-pay', { id: 'a-pay-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20 });
  if (withRef) {
    addRelation(d, { id: 'r-pay', from: 'e-cust', to: 'e-pay', kind: 'nonid', fk: [{ child: 'a-pay-cust', parent: 'c-no' }] });
    addRelation(d, { id: 'r-old', from: 'e-cust', to: 'e-pay', kind: 'nonid', fk: [{ child: 'a-pay-no', parent: 'c-old' }] });
  }
  setPositions(d, ALL_VIEW, new Map([['e-pay', { x: 10, y: 10 }], ...(withRef ? [['e-cust', { x: 300, y: 300 }] as const] : [])]));
  return d;
}

const fkOf = (d: Y.Doc, rid: string): Record<string, string> => (relationsMap(d).get(rid)!.get('fk') as Y.Map<string>).toJSON() as Record<string, string>;
const delGrp = (m: Y.Map<unknown> | undefined): string | undefined => (m?.get('del') as { grp?: string } | undefined)?.grp;
const pos = (d: Y.Doc, view: string, id: string) => (viewsMap(d).get(view)?.get('pos') as Y.Map<{ x: number; y: number }> | undefined)?.get(id);

/** peer에서 fn을 실행한 갱신을 doc 기준으로 검증 */
function validated(doc: Y.Doc, fn: (peer: Y.Doc) => void, opts?: Parameters<typeof validateUpdate>[2]) {
  const peer = clone(doc);
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv), opts);
}

/* ---------------- 1. 이동 영향 ---------------- */
describe('[ERD-06] planEntityMove — 이동 영향(101 계약 EntityMoveImpact 규칙)', () => {
  it('[ERD-06] 함께 옮겨지는 속성 · 자기 참조 · 끊기는 관계 · 일반 속성으로 남는 FK(X-02) · 대상 참조가 실체로(X-03)', () => {
    const p = planEntityMove(source(), 'e-cust', target())!;
    expect(p).toEqual({
      entityId: 'e-cust', name: '고객', attrs: 3, selfRelations: ['r-self'],
      cutRelations: [{ id: 'r-ord', other: 'e-ord', side: 'parent' }],
      fkToPlain: [{ entity: 'e-ord', attr: 'a-ord-cust' }],
      targetRef: 'e-cust', targetId: 'e-cust',
    });
  });

  it('[ERD-06] 옮기는 엔터티가 자식이면 그 엔터티의 FK 속성이 대상에서 일반 속성으로 남는다 · 대상 없음이면 targetRef null', () => {
    const p = planEntityMove(source(), 'e-ord', null)!;
    expect(p.cutRelations).toEqual([{ id: 'r-ord', other: 'e-cust', side: 'child' }]);
    expect(p.fkToPlain).toEqual([{ entity: 'e-ord', attr: 'a-ord-cust' }]);
    expect(p.targetRef).toBeNull();
    expect(p.targetId).toBe('e-ord');
  });

  it('[ERD-06] 대상에 같은 id의 보통 엔터티가 있으면 대상 id는 원본영역_원본ID(겹치면 _2) · 없거나 지운 · 참조 엔터티는 null', () => {
    const t = target(false);
    addEntity(t, { id: 'e-cust', name: '다른고객' });
    addEntity(t, { id: 'a-src_e-cust', name: '또다른' });
    expect(planEntityMove(source(), 'e-cust', t)!.targetId).toBe('a-src_e-cust_2');
    const s = source();
    expect(planEntityMove(s, 'nope', null)).toBeNull();
    moveOutEntity(s, 'e-ord', { by: BY, grp: 'g0' });
    expect(planEntityMove(s, 'e-ord', null)).toBeNull();
    expect(planEntityMove(target(), 'e-cust', null)).toBeNull(); // 참조 사본은 옮기지 않는다(원본 영역에서)
  });
});

/* ---------------- 2. 원본에서 빼기 ---------------- */
describe('[ERD-06] moveOutEntity — 원본에서 빼기(제자리 지움 · 한 갱신)', () => {
  it('[ERD-06] 엔터티 · 끊기는 관계 · 자기 참조를 같은 grp로 지우고 남는 FK 속성은 일반 속성(X-02) — 갱신 1건 · 검증 통과', () => {
    const s = source();
    let r!: ReturnType<typeof moveOutEntity>;
    const res = validated(s, (peer) => { r = moveOutEntity(peer, 'e-cust', { by: BY, grp: 'g-move', at: '2026-12-15T00:00:00.000Z' }); });
    expect(res.ok).toBe(true);
    expect(r).toEqual({ ok: true, grp: 'g-move', relations: ['r-ord', 'r-self'] });
    expect(countUpdates(s, () => moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' }))).toBe(1);
    expect(delGrp(entitiesMap(s).get('e-cust'))).toBe('g-move');
    expect(delGrp(relationsMap(s).get('r-ord'))).toBe('g-move');
    expect(delGrp(relationsMap(s).get('r-self'))).toBe('g-move');
    expect(isLive(attrsOf(s, 'e-ord')!.get('a-ord-cust'))).toBe(true);
  });

  it('[ERD-06] 없는 · 지운 · 참조 엔터티는 빼지 않는다(문서 그대로)', () => {
    const t = target();
    expect(countUpdates(t, () => expect(moveOutEntity(t, 'e-cust', { by: BY, grp: 'g' })).toEqual({ ok: false, reason: 'ref-entity' }))).toBe(0);
    expect(moveOutEntity(t, 'zz', { by: BY, grp: 'g' })).toEqual({ ok: false, reason: 'not-found' });
    const s = source();
    moveOutEntity(s, 'e-ord', { by: BY, grp: 'g' });
    expect(moveOutEntity(s, 'e-ord', { by: BY, grp: 'g2' })).toEqual({ ok: false, reason: 'not-found' });
  });
});

/* ---------------- 3. 대상에 넣기 ---------------- */
describe('[ERD-06] moveInEntity — 대상에 넣기', () => {
  it('[ERD-06] 대상의 같은 엔터티 참조 사본을 실체로(X-03 — id 유지) · 짝 지은 속성 id 유지로 대상 FK 보존 · 자기 참조 다시 이음 — 갱신 1건', () => {
    const s = source();
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    const t = target();
    let r!: ReturnType<typeof moveInEntity>;
    expect(countUpdates(t, () => { r = moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY, newId: (() => { let n = 0; return () => `n${++n}`; })() }); })).toBe(1);
    expect(r).toMatchObject({ ok: true, id: 'e-cust', promoted: true, relations: ['r-self'] });
    const e = readEntityById(t, 'e-cust')!;
    expect(e.ref).toBeNull();
    expect(e).toMatchObject({ name: '고객', phys: 'TB_CUST', desc: '고객 정보', term: 't-cust', cls: 'master' });
    // 짝이 없는 원본 속성은 원본 속성 id 그대로(사본 속성 맵에 같은 id가 있을 때만 새 id)
    expect(e.attrs.map((a) => [a.id, a.phys])).toEqual([['c-no', 'CUST_NO'], ['c-nm', 'CUST_NM'], ['a-cust-up', 'UP_CUST_NO']]);
    if (r.ok) expect(r.attrIds).toEqual({ 'a-cust-no': 'c-no', 'a-cust-nm': 'c-nm', 'a-cust-up': 'a-cust-up' });
    // 짝 없는 사본 속성은 지우고 그 FK 짝은 뺀다 — 대상의 결제 FK는 그대로
    expect(isLive(attrsOf(t, 'e-cust')!.get('c-old'))).toBe(false);
    expect(fkOf(t, 'r-pay')).toEqual({ 'a-pay-cust': 'c-no' });
    expect(fkOf(t, 'r-old')).toEqual({});
    expect(fkOf(t, 'r-self')).toEqual({ 'a-cust-up': 'c-no' });
    expect(pos(t, ALL_VIEW, 'e-cust')).toEqual({ x: 300, y: 300 }); // 사본 자리 유지
  });

  it('[ERD-06] 사본 속성 맵에 원본 속성과 같은 id가 있으면(짝은 아님) 새 속성 id — 자기 참조 FK도 새 id로', () => {
    const s = source();
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    const t = target();
    addAttr(t, 'e-cust', { id: 'a-cust-up', name: '엉뚱', phys: 'ZZ', ord: 4 });
    const r = moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY, newId: () => 'n-up' });
    expect(r.ok && r.attrIds['a-cust-up']).toBe('n-up');
    expect(fkOf(t, 'r-self')).toEqual({ 'n-up': 'c-no' });
    expect(isLive(attrsOf(t, 'e-cust')!.get('a-cust-up'))).toBe(false);
  });

  it('[ERD-06] 실체로 바꾸는 갱신은 refPromote로 허락한 엔터티만 쓰기 검증 통과(다른 문서 편집에는 ref-modified 그대로)', () => {
    const s = source();
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    const t = target();
    const go = (peer: Y.Doc) => { moveInEntity(peer, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY }); };
    expect(validated(t, go).issues.map((i) => i.code)).toContain('ref-modified');
    expect(validated(t, go, { refPromote: ['e-cust'] }).ok).toBe(true);
    expect(validated(t, go, { refPromote: ['e-other'] }).ok).toBe(false);
  });

  it('[ERD-06] 참조 사본이 없으면 원본 id · 속성 id · 원본 전체 보기 자리 그대로 새 엔터티 — 검증 통과', () => {
    const s = source();
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    const t = target(false);
    let r!: ReturnType<typeof moveInEntity>;
    expect(validated(t, (peer) => { r = moveInEntity(peer, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY }); }).ok).toBe(true);
    expect(r).toMatchObject({ ok: true, id: 'e-cust', promoted: false });
    moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY });
    const e = readEntityById(t, 'e-cust')!;
    expect(e.attrs.map((a) => a.id)).toEqual(['a-cust-no', 'a-cust-nm', 'a-cust-up']);
    expect(e.seq).toBeGreaterThan(0);
    expect(fkOf(t, 'r-self')).toEqual({ 'a-cust-up': 'a-cust-no' });
    expect(relationsMap(t).has('r-ord')).toBe(false); // 끊긴 관계는 대상에 오지 않는다
    expect(pos(t, ALL_VIEW, 'e-cust')).toEqual({ x: 120, y: 80 });
  });

  it('[ERD-06] 대상에 같은 id 보통 엔터티 · 같은 id 관계가 있으면 새 id(엔터티 원본영역_원본ID · 관계 새 id)', () => {
    const s = source();
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    const t = target(false);
    addEntity(t, { id: 'e-cust', name: '대상고객' });
    addRelation(t, { id: 'r-self', from: 'e-pay', to: 'e-pay', kind: 'nonid' });
    const r = moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY, newId: () => 'r-new' });
    expect(r).toMatchObject({ ok: true, id: 'a-src_e-cust', promoted: false, relations: ['r-new'] });
    expect(relationsMap(t).get('r-new')!.get('from')).toBe('a-src_e-cust');
    expect(readEntityById(t, 'e-cust')!.name).toBe('대상고객');
  });

  it('[ERD-06] 원본에서 이 grp로 빼지 않았으면 넣지 않는다(문서 그대로)', () => {
    const s = source();
    const t = target(false);
    expect(countUpdates(t, () => expect(moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY })).toEqual({ ok: false, reason: 'not-moved-out' }))).toBe(0);
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-other' });
    expect(moveInEntity(t, s, 'e-cust', { grp: 'g-move', srcArea: 'a-src', by: BY })).toEqual({ ok: false, reason: 'not-moved-out' });
  });
});

/* ---------------- 4. 실패 시 원본 되돌리기 · 참조 따라가기 ---------------- */
describe('[ERD-06] revertMoveOut · followMovedRef', () => {
  it('[ERD-06] 대상 실패면 원본을 그 grp만 되살린다 — 엔터티 · 관계 · 자기 참조(갱신 1건 · 검증 통과)', () => {
    const s = source();
    const before = JSON.stringify(readEntityById(s, 'e-cust'));
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g-move' });
    expect(validated(s, (peer) => { revertMoveOut(peer, 'e-cust', 'g-move'); }).ok).toBe(true);
    let r!: ReturnType<typeof revertMoveOut>;
    expect(countUpdates(s, () => { r = revertMoveOut(s, 'e-cust', 'g-move'); })).toBe(1);
    expect(r).toEqual({ ok: true, restored: ['e-cust', 'r-ord', 'r-self'] });
    expect(JSON.stringify(readEntityById(s, 'e-cust'))).toBe(before);
    expect(isLive(relationsMap(s).get('r-ord'))).toBe(true);
    expect(revertMoveOut(s, 'e-cust', 'g-move')).toEqual({ ok: false, reason: 'not-moved-out' });
  });

  it('[ERD-06] 다른 작업 중 영역의 참조 사본은 새 원본을 따라간다(ref area · id 바꿈, 판 없음) — refRepoint로만 검증 통과', () => {
    const o = createDoc(OTH);
    addEntity(o, { id: 'e-cust', name: '고객', phys: 'TB_CUST', ref: { area: 'a-src', id: 'e-cust', ver: 1 } });
    addEntity(o, { id: 'x', name: '다른참조', ref: { area: 'a-src', id: 'e-ord', ver: 1 } });
    const go = (peer: Y.Doc) => { followMovedRef(peer, { area: 'a-src', id: 'e-cust' }, { area: 'a-tgt', id: 'e-cust' }); };
    expect(validated(o, go).issues.map((i) => i.code)).toEqual(['ref-modified']);
    const move = { from: { area: 'a-src', id: 'e-cust' }, to: { area: 'a-tgt', id: 'e-cust' } };
    expect(validated(o, go, { refRepoint: [move] }).ok).toBe(true);
    expect(validated(o, (peer) => { go(peer); entitiesMap(peer).get('e-cust')!.set('name', '손편집'); }, { refRepoint: [move] }).ok).toBe(false);
    let ids!: string[];
    expect(countUpdates(o, () => { ids = followMovedRef(o, move.from, move.to); })).toBe(1);
    expect(ids).toEqual(['e-cust']);
    expect(readEntityById(o, 'e-cust')!.ref).toEqual({ area: 'a-tgt', id: 'e-cust' });
    expect(readEntityById(o, 'x')!.ref).toEqual({ area: 'a-src', id: 'e-ord', ver: 1 });
    expect(countUpdates(o, () => expect(followMovedRef(o, move.from, move.to)).toEqual([]))).toBe(0);
  });
});

/* ---------------- 5. 참조 가져오기 편집 ---------------- */
const SRC_CUST: RefSource = {
  area: 'a-src', id: 'e-cust', ver: 2,
  entity: { name: '고객', phys: 'TB_CUST', desc: '고객 정보', attrs: [
    { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20, scale: null, pk: true, nn: true, dom: null, desc: '' },
    { name: '고객명', phys: 'CUST_NM', type: 'V', len: 100, scale: null, pk: false, nn: false, dom: null, desc: '', defaultValue: '-' },
  ] },
};

describe('[ERD-06] importRefCopies — 참조 가져오기(같은 시스템 확정본 기준 EntityRef)', () => {
  it('[ERD-06] 참조 사본을 ref { area, id, ver } · 원본 확정본 내용 · 보기 자리와 함께 한 갱신으로 넣는다', () => {
    const t = target(false);
    let r!: ReturnType<typeof importRefCopies>;
    expect(countUpdates(t, () => { r = importRefCopies(t, [{ source: SRC_CUST, x: 50, y: 60 }]); })).toBe(1);
    expect(r).toEqual({ ok: true, ids: ['e-cust'] });
    const e = readEntityById(t, 'e-cust')!;
    expect(e.ref).toEqual({ area: 'a-src', id: 'e-cust', ver: 2 });
    expect(e.attrs.map((a) => [a.phys, a.pk, a.defaultValue ?? null])).toEqual([['CUST_NO', true, null], ['CUST_NM', false, '-']]);
    expect(pos(t, ALL_VIEW, 'e-cust')).toEqual({ x: 50, y: 60 });
  });

  it('[ERD-06] localId(domain refImportJudge가 준 별도 id) · 여러 개를 한 갱신 · 다른 보기', () => {
    const t = target(false);
    addEntity(t, { id: 'e-ord', name: '대상주문' });
    const r = importRefCopies(t, [
      { source: SRC_CUST, localId: 'a-src_e-cust', x: 1, y: 2 },
      { source: { ...SRC_CUST, id: 'e-ord', entity: { ...SRC_CUST.entity, name: '주문', phys: 'TB_ORD' } }, localId: 'a-src_e-ord', x: 3, y: 4, view: 'phys' },
    ]);
    expect(r).toEqual({ ok: true, ids: ['a-src_e-cust', 'a-src_e-ord'] });
    expect(readEntityById(t, 'a-src_e-ord')!.ref).toEqual({ area: 'a-src', id: 'e-ord', ver: 2 });
    expect(pos(t, 'phys', 'a-src_e-ord')).toEqual({ x: 3, y: 4 });
    expect(readEntityById(t, 'e-ord')!.name).toBe('대상주문');
  });

  it('[ERD-06] 같은 영역 · 이미 참조함 · 쓰인 id · 형식 오류는 넣지 않는다(문서 그대로)', () => {
    const t = target(false);
    importRefCopies(t, [{ source: SRC_CUST, x: 0, y: 0 }]);
    const n = countUpdates(t, () => {
      expect(importRefCopies(t, [{ source: SRC_CUST, localId: 'other', x: 0, y: 0 }])).toEqual({ ok: false, reason: 'already-ref', id: 'other' });
      expect(importRefCopies(t, [{ source: { ...SRC_CUST, area: 'a-tgt' }, x: 0, y: 0 }])).toEqual({ ok: false, reason: 'same-area', id: 'e-cust' });
      expect(importRefCopies(t, [{ source: { ...SRC_CUST, id: 'e-pay' }, x: 0, y: 0 }])).toEqual({ ok: false, reason: 'id-taken', id: 'e-pay' });
      expect(importRefCopies(t, [{ source: { ...SRC_CUST, ver: 0 }, localId: 'q', x: 0, y: 0 }])).toEqual({ ok: false, reason: 'format', id: 'q' });
      expect(importRefCopies(t, [{ source: SRC_CUST, localId: 'q', x: Number.NaN, y: 0 }])).toEqual({ ok: false, reason: 'format', id: 'q' });
      expect(importRefCopies(t, [{ source: { ...SRC_CUST, id: 'z1' }, x: 0, y: 0 }, { source: { ...SRC_CUST, id: 'z1' }, localId: 'z2', x: 0, y: 0 }])).toEqual({ ok: false, reason: 'already-ref', id: 'z2' });
    });
    expect(n).toBe(0);
    expect(importRefCopies(t, [])).toEqual({ ok: true, ids: [] });
  });

  it('[ERD-06] 쓰기 검증(newRefs) — 새 참조 사본은 서버가 읽은 원본 확정본(refSources)과 같을 때만 통과', () => {
    const t = target(false);
    const add = (peer: Y.Doc) => { importRefCopies(peer, [{ source: SRC_CUST, x: 0, y: 0 }]); };
    expect(validated(t, add).ok).toBe(true); // 옛 동작(선택을 켜지 않으면 검사하지 않음)
    expect(validated(t, add, { newRefs: true }).issues.map((i) => [i.code, i.path])).toEqual([['ref-modified', 'entities.e-cust']]);
    expect(validated(t, add, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(true);
    // 원본과 다른 내용 · 다른 판 · 손편집 칸 · 같은 영역 · 같은 원본 두 번은 거부
    expect(validated(t, (p) => { add(p); entitiesMap(p).get('e-cust')!.set('name', '가짜'); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
    expect(validated(t, (p) => { importRefCopies(p, [{ source: { ...SRC_CUST, ver: 1 }, x: 0, y: 0 }]); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
    expect(validated(t, (p) => { add(p); entitiesMap(p).get('e-cust')!.set('term', 't-x'); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
    expect(validated(t, (p) => { add(p); const a = [...attrsOf(p, 'e-cust')!.keys()][0]!; setAttr(p, 'e-cust', a, { term: 't-y' }); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
    const same = { ...SRC_CUST, area: 'a-tgt' };
    expect(validated(t, (p) => { addEntity(p, { id: 'e-s', name: '고객', phys: 'TB_CUST', desc: '고객 정보', ref: { area: 'a-tgt', id: 'e-cust', ver: 2 }, attrs: same.entity.attrs.map((a, i) => ({ ...a, ord: i + 1 })) }); }, { newRefs: true, refSources: [same] }).ok).toBe(false);
    expect(validated(t, (p) => { add(p); importRefCopies(p, [{ source: SRC_CUST, x: 0, y: 0 }]); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(true);
    expect(validated(t, (p) => { importRefCopies(p, [{ source: SRC_CUST, x: 0, y: 0 }]); addEntity(p, { id: 'dup', name: '고객', phys: 'TB_CUST', desc: '고객 정보', ref: { area: 'a-src', id: 'e-cust', ver: 2 } }); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
  });

  it('[F-1711] 지운 상태로 들어온 새 참조 사본도 원본 내용과 대조한다 — 저장되면 기준선에 들어가 되살림은 대조를 건너뛰므로 첫 저장 때 판정', () => {
    const t = target(false);
    const addDel = (peer: Y.Doc) => { importRefCopies(peer, [{ source: SRC_CUST, x: 0, y: 0 }]); entitiesMap(peer).get('e-cust')!.set('del', { at: 'now', by: BY, grp: 'g1' }); };
    expect(validated(t, addDel, { newRefs: true }).issues.map((i) => [i.code, i.path])).toEqual([['ref-modified', 'entities.e-cust']]); // 근거 없음 — 원본을 읽어 다시 판정
    expect(validated(t, addDel, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(true); // 원본과 같은 내용의 지운 사본은 통과
    // 지운 상태로 원본과 다른 내용을 넣으면 거부(예전에는 대조에서 빠져 통과 → 저장 뒤 되살리면 가짜 내용의 참조 사본이 됨)
    expect(validated(t, (p) => { addDel(p); entitiesMap(p).get('e-cust')!.set('name', '가짜'); }, { newRefs: true, refSources: [SRC_CUST] }).issues.map((i) => i.path)).toEqual(['entities.e-cust']);
    expect(validated(t, (p) => { addDel(p); const a = [...attrsOf(p, 'e-cust')!.keys()][0]!; attrsOf(p, 'e-cust')!.get(a)!.set('phys', 'FAKE'); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(false);
    // 지운 사본과 살아 있는 같은 원본 사본이 함께 있어도 중복(살아 있는 사본끼리만 셈)은 아니다
    expect(validated(t, (p) => { addDel(p); importRefCopies(p, [{ source: SRC_CUST, localId: 'live-cust', x: 0, y: 0 }]); }, { newRefs: true, refSources: [SRC_CUST] }).ok).toBe(true);
  });

  it('[ERD-06] 이미 참조가 있는 문서에 같은 원본을 또 넣는 갱신은 newRefs로 거부', () => {
    const t = target(false);
    importRefCopies(t, [{ source: SRC_CUST, x: 0, y: 0 }]);
    const res = validated(t, (p) => { addEntity(p, { id: 'dup2', name: '고객', phys: 'TB_CUST', desc: '고객 정보', ref: { area: 'a-src', id: 'e-cust', ver: 2 }, attrs: SRC_CUST.entity.attrs.map((a, i) => ({ ...a, ord: i + 1 })) }); }, { newRefs: true, refSources: [SRC_CUST] });
    expect(res.issues.map((i) => i.path)).toEqual(['entities.dup2']);
  });
});

/* ---------------- 6. 자동 배치 한 번에 반영 ---------------- */
describe('[DG-R02] applyAutoLayout — 자동 배치 결과를 한 번의 문서 변경으로', () => {
  it('[DG-R02] 여러 엔터티 좌표를 갱신 1건으로 쓰고 접속 중인 다른 사본에 같은 갱신 1건으로 간다', () => {
    const s = source();
    const peer = clone(s);
    const got: Uint8Array[] = [];
    s.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'remote') got.push(u); });
    let n = 0;
    expect(countUpdates(s, () => { n = applyAutoLayout(s, ALL_VIEW, new Map([['e-cust', { x: 0, y: 0 }], ['e-ord', { x: 240, y: 0 }]]), 'local'); })).toBe(1);
    expect(n).toBe(2);
    expect(got).toHaveLength(1);
    Y.applyUpdate(peer, got[0]!, 'remote');
    expect(pos(peer, ALL_VIEW, 'e-ord')).toEqual({ x: 240, y: 0 });
  });

  it('[DG-R02] 지운 · 없는 엔터티 · 수가 아닌 좌표는 건너뛰고(좌표는 정수로 반올림) 같은 자리는 쓰지 않는다 — 바뀐 것이 없으면 갱신 없음', () => {
    const s = source();
    moveOutEntity(s, 'e-ord', { by: BY, grp: 'g' });
    const m = new Map([['e-cust', { x: 120.4, y: 79.6 }], ['e-ord', { x: 1, y: 1 }], ['zz', { x: 1, y: 1 }], ['e-x', { x: Number.NaN, y: 1 }]]);
    expect(countUpdates(s, () => expect(applyAutoLayout(s, ALL_VIEW, m)).toBe(0))).toBe(0);
    expect(applyAutoLayout(s, ALL_VIEW, new Map([['e-cust', { x: 10.6, y: 20 }]]))).toBe(1);
    expect(pos(s, ALL_VIEW, 'e-cust')).toEqual({ x: 11, y: 20 });
    expect(applyAutoLayout(s, ALL_VIEW, new Map())).toBe(0);
    expect(() => applyAutoLayout(s, 'no-view', new Map([['e-cust', { x: 1, y: 1 }]]))).toThrow();
  });
});

/* ---------------- 6-1. 이동 묶음 RPC 계약 ---------------- */
describe('[ERD-06] 이동 묶음 RPC 계약(batch-protocol move_*)', () => {
  const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', C = '44444444-4444-4444-8444-444444444444';
  const OUT = '33333333-3333-4333-8333-333333333333';
  const env = (kind: string, requestKey: string, payload: unknown) => ({
    kind, requestKey, baseSeq: 7, expect: { importBatchId: null, importBatchRev: null }, actor: { id: 'u', name: '시험', sessRev: 1 },
    origin: { ip: null, ua: null, requestId: null }, audit: { act: '엔터티 영역 이동', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload,
  });
  const K = 'abcdef0123456789';

  it('[ERD-06] 요청 키 = move:<moveKey>:out|in|revert · follow는 문서 영역까지 — 네 종류 모두 왕복', () => {
    expect(moveRequestKey('move_out', K)).toBe(`move:${K}:out`);
    expect(moveRequestKey('move_follow', K, C.toUpperCase())).toBe(`move:${K}:follow:${C}`);
    expect(MOVE_KINDS.every((k) => isMoveKind(k) && (BATCH_KINDS as readonly string[]).includes(k))).toBe(true);
    expect(isMoveKind('bulk')).toBe(false);
    expect(MOVE_HOLD_MS_DEFAULT).toBe(60_000);
    expect(parseBatchRequest(env('move_out', moveRequestKey('move_out', K), { moveKey: K, entityId: 'e-cust', target: { areaId: B, ver: 1 } }))?.kind).toBe('move_out');
    expect(parseBatchRequest(env('move_in', moveRequestKey('move_in', K), { moveKey: K, entityId: 'e-cust', source: { areaId: A, ver: 2 }, outBatchId: OUT }))?.kind).toBe('move_in');
    expect(parseBatchRequest(env('move_revert', moveRequestKey('move_revert', K), { moveKey: K, entityId: 'e-cust', outBatchId: OUT }))?.kind).toBe('move_revert');
    expect(parseBatchRequest(env('move_follow', moveRequestKey('move_follow', K, C), { moveKey: K, from: { areaId: A, entityId: 'e-cust' }, to: { areaId: B, entityId: 'e-cust' } }))?.kind).toBe('move_follow');
  });

  it('[ERD-06] 키 · 묶음 칸 · 본문이 계약과 다르면 형식 오류(null)', () => {
    const ok = { moveKey: K, entityId: 'e-cust', target: { areaId: B, ver: 1 } };
    expect(parseBatchRequest(env('move_out', `move:${K}:in`, ok))).toBeNull();
    expect(parseBatchRequest({ ...env('move_out', moveRequestKey('move_out', K), ok), expect: { importBatchId: OUT, importBatchRev: 1 } })).toBeNull();
    expect(parseBatchRequest(env('move_out', moveRequestKey('move_out', 'short'), { ...ok, moveKey: 'short' }))).toBeNull();
    expect(parseBatchRequest(env('move_out', moveRequestKey('move_out', K), { ...ok, target: { areaId: 'x', ver: 1 } }))).toBeNull();
    expect(parseBatchRequest(env('move_out', moveRequestKey('move_out', K), { ...ok, entityId: '' }))).toBeNull();
    expect(parseBatchRequest(env('move_in', moveRequestKey('move_in', K), { moveKey: K, entityId: 'e', source: { areaId: A, ver: 0 }, outBatchId: OUT }))).toBeNull();
    expect(parseBatchRequest(env('move_revert', moveRequestKey('move_revert', K), { moveKey: K, entityId: 'e', outBatchId: 'nope' }))).toBeNull();
    expect(parseBatchRequest(env('move_follow', `move:${K}:follow:zz`, { moveKey: K, from: { areaId: A, entityId: 'e' }, to: { areaId: B, entityId: 'e' } }))).toBeNull();
    expect(parseBatchRequest(env('move_follow', moveRequestKey('move_follow', K, C), { moveKey: K, from: { areaId: A, entityId: 'e' }, to: { areaId: 'b', entityId: 'e' } }))).toBeNull();
    expect(parseBatchRequest(env('move_out', moveRequestKey('move_out', K), null))).toBeNull();
  });
});

/* ---------------- 7. 한 번에 되돌리기 ---------------- */
describe('[DG-R02][ERD-06] createModelUndo — 자동 배치 · 참조 가져오기를 각각 한 단계로 되돌린다', () => {
  const ME = { me: true };

  it('[DG-R02] 자동 배치 한 번 = Ctrl+Z 한 번에 모든 좌표가 돌아온다(바로 앞 편집과 합쳐지지 않음)', () => {
    const s = source();
    const u = createModelUndo(s, { origin: ME });
    setPositions(s, ALL_VIEW, new Map([['e-cust', { x: 5, y: 5 }]]), ME);
    u.step(() => applyAutoLayout(s, ALL_VIEW, new Map([['e-cust', { x: 0, y: 0 }], ['e-ord', { x: 240, y: 0 }]]), ME));
    expect(u.canUndo()).toBe(true);
    expect(u.undo()).toBe(true);
    expect(pos(s, ALL_VIEW, 'e-cust')).toEqual({ x: 5, y: 5 });
    expect(pos(s, ALL_VIEW, 'e-ord')).toEqual({ x: 400, y: 80 });
    expect(u.redo()).toBe(true);
    expect(pos(s, ALL_VIEW, 'e-ord')).toEqual({ x: 240, y: 0 });
    u.destroy();
  });

  it('[ERD-06] 한 단계 안의 여러 쓰기(참조 가져오기 + 자리 고침)는 되돌리기 한 번 · 다른 사람(원격) 편집은 되돌리지 않는다', () => {
    const t = target(false);
    const u = createModelUndo(t, { origin: ME, captureTimeout: 0 });
    const ids = u.step(() => {
      const r = importRefCopies(t, [{ source: SRC_CUST, x: 0, y: 0 }], {}, ME);
      setPositions(t, ALL_VIEW, new Map([['e-cust', { x: 9, y: 9 }]]), ME);
      return r;
    });
    expect(ids).toEqual({ ok: true, ids: ['e-cust'] });
    const peer = clone(t);
    setPositions(peer, ALL_VIEW, new Map([['e-pay', { x: 77, y: 77 }]]));
    Y.applyUpdate(t, Y.encodeStateAsUpdate(peer, Y.encodeStateVector(t)), 'remote');
    expect(u.undo()).toBe(true);
    expect(entitiesMap(t).has('e-cust') && isLive(entitiesMap(t).get('e-cust'))).toBe(false);
    expect(pos(t, ALL_VIEW, 'e-pay')).toEqual({ x: 77, y: 77 });
    expect(u.undo()).toBe(false);
    expect(u.canRedo()).toBe(true);
  });

  it('[ERD-06] 이동은 서버 묶음이라 실행 취소 경계 — clear 뒤 이전 단계로 되돌아가지 않는다 · step이 던지면 단계 경계만 남는다', () => {
    const s = source();
    const u = createModelUndo(s, { origin: ME });
    u.step(() => applyAutoLayout(s, ALL_VIEW, new Map([['e-cust', { x: 1, y: 1 }]]), ME));
    u.clear();
    expect(u.canUndo()).toBe(false);
    expect(() => u.step(() => { throw new Error('x'); })).toThrow('x');
    expect(u.manager.captureTimeout).toBe(500);
    // 서버 묶음(다른 출처)으로 원본에서 빠져도 되돌리기 대상이 아니다
    moveOutEntity(s, 'e-ord', { by: BY, grp: 'g' }, 'collab:batch');
    expect(u.canUndo()).toBe(false);
  });

  it('[ERD-06] 같은 원본 엔터티의 이동 뒤 원본 문서 구조 검증(newIssuesSince) — 이동으로 생긴 새 손상 없음', () => {
    const s = source();
    const base = structureBaseline(clone(s));
    moveOutEntity(s, 'e-cust', { by: BY, grp: 'g' });
    expect(newIssuesSince(base, s)).toEqual([]);
  });
});
