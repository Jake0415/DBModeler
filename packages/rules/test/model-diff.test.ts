import { describe, expect, it } from 'vitest';
import { modelDiffCount, modelDiffText, type ModelCheckAttr, type ModelCheckModel } from '@neodb/rules';
import { mockupDocDiffCount } from './mockup-diff.js';

/**
 * T-P2-602a2 — 확정본 대비 비교 수(목업 app.js docDiffCount 2186 ~ 2191줄). 안정 id로만 짝짓고, 지운 항목 · 참조 엔터티(속성 포함)는 세지 않는다.
 * 603 PN-38 ‘확정본 대비’(#cf-diff) · 결재 문서 ‘vN-1 대비 변경’(BH-approvals-076 — 신청 시점 기록 diffCount)이 같은 함수.
 */
const A = (id: string, name: string, o: Partial<ModelCheckAttr> = {}): ModelCheckAttr => ({ id, name, phys: id.toUpperCase(), type: 'V', len: 10, scale: null, pk: false, nn: false, desc: '설명', ...o });
function base(): ModelCheckModel {
  return {
    entities: [
      { id: 'e1', name: '고객', phys: 'TB_CUST', desc: '고객', ref: null, attrs: [A('a1', '고객번호', { pk: true, nn: true }), A('a2', '고객명')] },
      { id: 'e2', name: '주문', phys: 'TB_ORD', desc: '주문', ref: null, attrs: [A('b1', '주문번호', { pk: true }), A('b2', '고객번호')] },
      { id: 'x1', name: '공통코드', phys: 'TB_CODE', desc: '참조', ref: { area: 'ar2', id: 'c1' }, attrs: [A('c1', '코드')] },
    ],
    relations: [{ id: 'r1', from: 'e1', to: 'e2', kind: 'nonid', onDelete: 'none', fk: [{ child: 'b2', parent: 'a1' }] }],
  };
}
const clone = (m: ModelCheckModel): ModelCheckModel => structuredClone(m) as ModelCheckModel;
const zero = { addE: 0, delE: 0, chgE: 0, addA: 0, delA: 0, chgA: 0, addR: 0, delR: 0, chgR: 0 };

describe('modelDiffCount — 확정본 대비 비교 수', () => {
  it('[F-455][BH-approvals-076] 같으면 0 · ‘바뀐 곳 없음’', () => {
    const n = modelDiffCount(base(), base());
    expect(n).toEqual({ ...zero, total: 0 });
    expect(modelDiffText(n)).toBe('바뀐 곳 없음');
  });

  it('[F-455] 엔터티 +2 — 새 엔터티의 속성도 속성 추가로 센다', () => {
    const cur = clone(base());
    cur.entities = [...cur.entities, { id: 'e3', name: '배송', phys: 'TB_DLV', desc: '배송', ref: null, attrs: [A('d1', '배송번호')] }, { id: 'e4', name: '결제', phys: 'TB_PAY', desc: '결제', ref: null, attrs: [] }];
    const n = modelDiffCount(base(), cur);
    expect(n).toEqual({ ...zero, addE: 2, addA: 1, total: 3 });
    expect(modelDiffText(n)).toBe('엔터티 +2 · 속성 +1 · 관계 0 · 변경 0');
  });

  it('[F-455] 속성 바뀜(이름 · 타입) · 엔터티 설명 바뀜 → 변경 수', () => {
    const cur = clone(base());
    cur.entities[0]!.attrs[1]!.name = '고객성명';
    cur.entities[1]!.attrs[0]!.len = 20;
    cur.entities[1]!.desc = '주문 정보';
    const n = modelDiffCount(base(), cur);
    expect(n).toEqual({ ...zero, chgA: 2, chgE: 1, total: 3 });
    expect(modelDiffText(n)).toBe('엔터티 0 · 속성 0 · 관계 0 · 변경 3');
  });

  it('[F-455] 관계 지움 · 속성 지움(지운 표시 del) → 삭제로 센다', () => {
    const cur = clone(base());
    cur.relations = [{ ...cur.relations[0]!, del: { at: 1, by: 'u' } }];
    cur.entities[0]!.attrs[1]!.del = { at: 1, by: 'u' };
    const n = modelDiffCount(base(), cur);
    expect(n).toEqual({ ...zero, delR: 1, delA: 1, total: 2 });
    expect(modelDiffText(n)).toBe('엔터티 0 · 속성 −1 · 관계 −1 · 변경 0');
  });

  it('[F-455] 지운 항목은 넣기 전에 거른다 — 기준에서도 지운 항목은 없는 것 · 참조 엔터티 변경은 세지 않는다', () => {
    const b = clone(base());
    b.entities.push({ id: 'e9', name: '옛', phys: 'TB_OLD', desc: '', ref: null, attrs: [], del: { at: 1 } });
    const cur = clone(base());
    cur.entities[2]!.attrs[0]!.name = '코드값';
    cur.entities[2]!.name = '공통코드2';
    expect(modelDiffCount(b, cur)).toEqual({ ...zero, total: 0 });
  });

  it('[F-455] extra 칸(UK · 기본값 · 표준 표시 · FK 제외 사유)도 그 항목의 변경으로 센다 — 필드 순서만 다르면 같은 값', () => {
    const cur = clone(base());
    cur.extra = { entities: { e1: { uks: [['a2']] } }, attrs: { a2: { def: "'X'" } }, relations: { r1: { noFk: '성능' } } };
    expect(modelDiffCount(base(), cur)).toEqual({ ...zero, chgE: 1, chgA: 1, chgR: 1, total: 3 });
    const p = clone(base());
    p.extra = { attrs: { a2: { def: '1', s: 'ok' } } };
    const q = clone(base());
    q.extra = { attrs: { a2: { s: 'ok', def: '1' } } };
    expect(modelDiffCount(p, q).total).toBe(0);
  });

  it('[TP2602a2-03] 한쪽에서만 참조 엔터티인 id는 양쪽 모두 제외(목업 refs = 두 문서 참조 id 합) · 관계는 센다 — 목업 골든', () => {
    const cur = clone(base());
    cur.entities[1] = { ...cur.entities[1]!, ref: { area: 'ar2', id: 'o1' }, attrs: [A('b9', '다른속성')] };
    const mine = modelDiffCount(base(), cur);
    expect(mine).toEqual({ ...zero, total: 0 });
    const { text: _t, ...mock } = mockupDocDiffCount(base(), cur);
    expect(mine).toEqual(mock);
    // 관계 변경은 참조 엔터티와 이어져 있어도 센다
    const c2 = clone(cur);
    c2.relations = [{ ...c2.relations[0]!, onDelete: 'cascade' }];
    expect(modelDiffCount(base(), c2)).toEqual({ ...zero, chgR: 1, total: 1 });
  });

  it('[TP2602a2-03] 속성 타입은 typeStr로 정규화 — V(10)과 V + 길이 10은 같다 · N(10,2)와 N + 10 · 2도 같다 — 목업 골든', () => {
    const b = clone(base());
    b.entities[0]!.attrs[1] = { ...b.entities[0]!.attrs[1]!, type: 'V(10)', len: null };
    b.entities[1]!.attrs[1] = { ...b.entities[1]!.attrs[1]!, type: 'N', len: 10, scale: 2 };
    const cur = clone(base());
    cur.entities[1]!.attrs[1] = { ...cur.entities[1]!.attrs[1]!, type: 'N(10,2)', len: null, scale: null };
    const mine = modelDiffCount(b, cur);
    expect(mine).toEqual({ ...zero, total: 0 });
    const { text: _t, ...mock } = mockupDocDiffCount(b, cur);
    expect(mine).toEqual(mock);
    // 실제로 다른 길이는 여전히 변경
    const c2 = clone(cur);
    c2.entities[0]!.attrs[1]!.len = 20;
    expect(modelDiffCount(b, c2).chgA).toBe(1);
  });

  it('[F-455] 목업 골든 — docDiffCount 원본과 같은 수 · 같은 문구', () => {
    const cur = clone(base());
    cur.entities[0]!.attrs[1]!.name = '고객성명';
    cur.entities[0]!.attrs.push(A('a3', '고객등급'));
    cur.entities[1]!.attrs[1]!.del = { at: 1 };
    cur.entities.push({ id: 'e3', name: '배송', phys: 'TB_DLV', desc: '배송', ref: null, attrs: [A('d1', '배송번호')] });
    cur.relations = [{ ...cur.relations[0]!, onDelete: 'cascade' }, { id: 'r2', from: 'e1', to: 'e3', kind: 'nonid', onDelete: 'none', fk: [] }];
    cur.entities[2]!.attrs[0]!.name = '코드값';
    const mine = modelDiffCount(base(), cur);
    const mock = mockupDocDiffCount(base(), cur);
    const { text, ...counts } = mock;
    expect(mine).toEqual(counts);
    expect(modelDiffText(mine)).toBe(text);
    expect(mine.total).toBeGreaterThan(4);
  });
});
