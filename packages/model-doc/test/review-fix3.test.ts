// T-P2-402 수정 3 — 재리뷰 2 회귀(TP2402-S01)를 다시 막는 시험.
// 원리(설계 §13.1 316 — 바꿀 필드의 이전 값만 비교): 적용이 읽거나 바꾸지 않는 칸을 동료가 고쳐도 적용은 거부하지 않고 그 편집을 보존한다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyFkPlan, attrExpect, entitiesMap, type FkPlan } from '../src/index.js';
import { sample } from './fixtures.js';

const attrMap = (d: Y.Doc, e: string, a: string) => ((entitiesMap(d).get(e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a))!;
const newRel = { id: 'r-new', from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '주문함' };

/** use 행 — 미리보기 당시 상태를 attrExpect로 통째로 담는다(호출자가 실제로 보내는 모양). */
const usePlan = (doc: Y.Doc, extra: { nn?: boolean; pk?: boolean } = { nn: true }): FkPlan => ({
  relations: [{ ...newRel, kind: extra.pk ? 'id' : 'nonid' }],
  rows: [{
    relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') },
    choice: 'use', use: { attr: 'a-ord-cust', expect: attrExpect(doc, 'e-ord', 'a-ord-cust') }, ...extra,
  }],
});
const autoPlan = (doc: Y.Doc): FkPlan => ({
  relations: [newRel],
  rows: [{
    relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') },
    choice: 'auto', make: { id: 'a-fk', name: '고객번호2', phys: 'CUST_NO2' },
  }],
});

describe('TP2402-S01 — use 행: 적용이 바꾸지 않는 칸을 동료가 고쳐도 적용하고 그 편집을 보존한다', () => {
  it('[TP2402-S01] use 미리보기 → 동료가 사용할 속성의 설명만 수정 → 적용 성공 + 설명 보존(목업 fkApply 887)', () => {
    const { doc } = sample();
    const p = usePlan(doc);
    attrMap(doc, 'e-ord', 'a-ord-cust').set('desc', '동료가 고친 설명');
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true, used: ['a-ord-cust'] });
    expect(attrMap(doc, 'e-ord', 'a-ord-cust').toJSON()).toMatchObject({ desc: '동료가 고친 설명', type: 'V', len: 20, dom: 'd-no', nn: true });
  });

  it('[TP2402-S01] use 행은 부모 키 설명을 복사하지 않으므로 부모 설명 수정은 거부 사유가 아니다', () => {
    const { doc } = sample();
    const p = usePlan(doc);
    attrMap(doc, 'e-cust', 'a-cust-no').set('desc', '부모 설명 수정');
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true, used: ['a-ord-cust'] });
    expect(attrMap(doc, 'e-ord', 'a-ord-cust').get('desc')).not.toBe('부모 설명 수정');
  });

  it('[TP2402-S01] PK 묶음에 넣지 않는 use 행 — 동료가 순번을 바꿔도 적용 + 순번 보존', () => {
    const { doc } = sample();
    const p = usePlan(doc);
    attrMap(doc, 'e-ord', 'a-ord-cust').set('ord', 99);
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true });
    expect(attrMap(doc, 'e-ord', 'a-ord-cust').get('ord')).toBe(99);
  });

  it('[TP2402-S01] 필수 여부를 정하지 않는 use 행 — 동료가 필수를 바꿔도 적용 + 필수 보존', () => {
    const { doc } = sample();
    const p = usePlan(doc, {});
    const before = attrMap(doc, 'e-ord', 'a-ord-cust').get('nn') === true;
    attrMap(doc, 'e-ord', 'a-ord-cust').set('nn', !before);
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true });
    expect(attrMap(doc, 'e-ord', 'a-ord-cust').get('nn')).toBe(!before);
  });

  it('[TP2402-S01] auto 행 — 부모 키의 순번 · 필수(복사하지 않는 칸) 수정은 거부 사유가 아니다', () => {
    const { doc } = sample();
    const p = autoPlan(doc);
    attrMap(doc, 'e-cust', 'a-cust-no').set('ord', 50);
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true, made: ['a-fk'] });
    expect(attrMap(doc, 'e-cust', 'a-cust-no').get('ord')).toBe(50);
  });

  it('[TP2402-S01] use 행이 바꾸는 칸(자료형)을 동료가 고치면 여전히 stale', () => {
    const { doc } = sample();
    const p = usePlan(doc);
    attrMap(doc, 'e-ord', 'a-ord-cust').set('type', 'N');
    const res = applyFkPlan(doc, p);
    expect(res.ok).toBe(false);
    expect(res.ok ? [] : res.issues.map((i) => `${i.path}:${i.code}`)).toEqual(['use:stale']);
  });
});
