// 쓰기 검증(§13.1): 막는 것은 문서 구조 손상 · 참조 무결성만. 중복 이름 · 미완성 FK · 표준 미준수는 막지 않는다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, addEntity, addRelation, checkStructure, validateUpdate } from '../src/index.js';
import { clone, sample } from './fixtures.js';

const codes = (doc: Y.Doc) => checkStructure(doc).map((i) => i.code);

/** base에 fn이 만든 갱신 하나를 validateUpdate로 검사한다(base는 바뀌지 않는다). */
function check(base: Y.Doc, fn: (d: Y.Doc) => void) {
  const work = clone(base);
  const sv = Y.encodeStateVector(base);
  fn(work);
  return validateUpdate(base, Y.encodeStateAsUpdate(work, sv));
}

describe('쓰기 검증 — 거부', () => {
  it('[RP-R02] del 표시가 붙은 엔터티를 끝으로 가리키는 살아 있는 관계는 참조 손상으로 거부한다', () => {
    const { doc, cust, ord } = sample();
    (doc.getMap('entities').get(ord) as Y.Map<unknown>).set('del', { at: '2026-12-07T00:00:00Z', by: 'u1', grp: 'g1' });
    const r = check(doc, (d) => { addRelation(d, { id: 'r1', from: cust, to: ord, kind: 'nonid' }); });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => i.code)).toEqual(['dangling-relation']);
    expect(r.issues[0]?.path).toBe('relations.r1.to');
  });

  it('맵에 없는 엔터티를 끝으로 가리키는 관계는 거부한다', () => {
    const { doc, cust } = sample();
    const r = check(doc, (d) => { addRelation(d, { id: 'r1', from: 'e-nope', to: cust, kind: 'id' }); });
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatchObject({ code: 'dangling-relation', path: 'relations.r1.from' });
  });

  it('없는 속성을 가리키는 FK 짝은 거부한다(자식 · 부모 엔터티 안에 있어야 한다)', () => {
    const { doc, cust, ord, custNo, ordNo } = sample();
    const r = check(doc, (d) => {
      addRelation(d, { id: 'r1', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-missing', parent: custNo }] });
      addRelation(d, { id: 'r2', from: cust, to: ord, kind: 'nonid', fk: [{ child: ordNo, parent: ordNo }] });
    });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code}@${i.path}`)).toEqual([
      'dangling-fk@relations.r1.fk.a-missing',
      `dangling-fk@relations.r2.fk.${ordNo}`,
    ]);
  });

  it('안정 id가 없거나 키와 다른 항목은 거부한다(관계 포함)', () => {
    const { doc, cust } = sample();
    const r = check(doc, (d) => {
      const rel = new Y.Map<unknown>();
      rel.set('from', cust); rel.set('to', cust); rel.set('kind', 'nonid'); rel.set('fk', new Y.Map());
      d.getMap('relations').set('r-x', rel);
      const ent = new Y.Map<unknown>();
      ent.set('id', 'other'); ent.set('name', '가'); ent.set('attrs', new Y.Map());
      d.getMap('entities').set('e-x', ent);
    });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code}@${i.path}`).sort()).toEqual(['missing-id@entities.e-x.id', 'missing-id@relations.r-x.id']);
  });

  it('형식 오류(항목이 맵이 아님 · 타입 칸 형식 · del 모양 · 관계 종류)와 필수 칸 없음을 거부한다', () => {
    const { doc, cust, custNo } = sample();
    const r = check(doc, (d) => {
      d.getMap('entities').set('e-bad', 'not a map');
      const a = (d.getMap('entities').get(cust) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>;
      a.get(custNo)!.set('len', -1);
      a.get(custNo)!.set('scale', 1.5);
      a.get(custNo)!.set('del', { at: 1 });
      const rel = new Y.Map<unknown>();
      rel.set('id', 'r-k'); rel.set('from', cust); rel.set('to', cust); rel.set('kind', 'many'); rel.set('fk', new Y.Map());
      d.getMap('relations').set('r-k', rel);
      const ent = new Y.Map<unknown>();
      ent.set('id', 'e-noname'); ent.set('attrs', new Y.Map());
      d.getMap('entities').set('e-noname', ent);
    });
    expect(r.ok).toBe(false);
    expect(r.issues.map((i) => `${i.code}@${i.path}`).sort()).toEqual([
      'format@entities.e-bad',
      `format@entities.${cust}.attrs.${custNo}.del`,
      `format@entities.${cust}.attrs.${custNo}.len`,
      `format@entities.${cust}.attrs.${custNo}.scale`,
      'format@relations.r-k.kind',
      'missing-field@entities.e-noname.name',
    ]);
  });

  it('최상위 구조가 다른 형식으로 정의되면 형식 오류로 거부한다', () => {
    const base = new Y.Doc();
    const evil = new Y.Doc();
    evil.getArray('entities').push(['x']);
    const r = validateUpdate(base, Y.encodeStateAsUpdate(evil));
    expect(r.ok).toBe(false);
    expect(r.issues[0]?.code).toBe('format');
  });

  it('갱신 바이트가 깨졌으면 형식 오류로 거부하고 원래 문서는 그대로다', () => {
    const { doc } = sample();
    const before = Y.encodeStateAsUpdate(doc);
    const r = validateUpdate(doc, new Uint8Array([1, 2, 3, 250, 251]));
    expect(r.ok).toBe(false);
    expect(r.issues[0]?.code).toBe('format');
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('메타의 스키마 버전이 숫자가 아니거나 보기 · 메모 형식이 틀리면 거부한다', () => {
    const { doc } = sample();
    const r = check(doc, (d) => {
      d.getMap('meta').set('schemaVer', 'one');
      const v = new Y.Map<unknown>(); v.set('id', 'v1'); v.set('name', '기본'); v.set('pos', 'x');
      d.getMap('views').set('v1', v);
      const m = new Y.Map<unknown>(); m.set('id', 'm1'); m.set('text', 3);
      d.getMap('memos').set('m1', m);
    });
    expect(r.issues.map((i) => `${i.code}@${i.path}`).sort()).toEqual(['format@memos.m1.text', 'format@meta.schemaVer', 'format@views.v1.pos']);
  });
});

describe('쓰기 검증 — 막지 않음', () => {
  it('중복 이름 · 중복 물리명은 저장을 막지 않는다(작업본은 언제나 남는다)', () => {
    const { doc, cust } = sample();
    const r = check(doc, (d) => {
      addAttr(d, cust, { name: '고객번호', phys: 'CUST_NO', type: 'V', len: 20 });
      addEntity(d, { name: '고객', phys: 'TB_CUST' });
    });
    expect(r).toEqual({ ok: true, issues: [] });
  });

  it('미완성 FK(짝 없는 관계) · 표준 미준수(타입 미정)는 막지 않는다', () => {
    const { doc, cust, ord } = sample();
    const r = check(doc, (d) => {
      addRelation(d, { from: cust, to: ord, kind: 'id' });
      addAttr(d, ord, { name: '아무거나', phys: '' });
    });
    expect(r.ok).toBe(true);
  });

  it('살아 있지 않은(del) 관계가 지운 엔터티를 가리키는 것은 손상이 아니다', () => {
    const { doc, cust, ord } = sample();
    const r = check(doc, (d) => {
      addRelation(d, { id: 'r1', from: cust, to: ord, kind: 'nonid' });
      (d.getMap('relations').get('r1') as Y.Map<unknown>).set('del', { at: 't', by: 'u', grp: 'g' });
      (d.getMap('entities').get(ord) as Y.Map<unknown>).set('del', { at: 't', by: 'u', grp: 'g' });
    });
    expect(r.ok).toBe(true);
  });

  it('이미 손상된 문서에서도 새로 생긴 손상만 갱신 탓으로 센다', () => {
    const { doc, cust, ord } = sample();
    addRelation(doc, { id: 'r-old', from: cust, to: 'e-gone', kind: 'nonid' });
    expect(codes(doc)).toEqual(['dangling-relation']);
    const r = check(doc, (d) => { addAttr(d, ord, { name: '비고', phys: 'RMK' }); });
    expect(r).toEqual({ ok: true, issues: [] });
  });
});
