// T-P2-402 수정 2 — 재리뷰 1 막는 실패(TP2402-R01 · R02)를 다시 막는 시험.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { applyFkPlan, attrExpect, checkFkPlan, entitiesMap, type FkPlan } from '../src/index.js';
import { countUpdates, sample } from './fixtures.js';

const attrMap = (d: Y.Doc, e: string, a: string) => ((entitiesMap(d).get(e)!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a))!;
const newRel = { id: 'r-new', from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '주문함' };

/** auto · new 행 — 새 FK 속성이 부모 키의 정의(자료형 · 길이 · 소수 · 도메인 · 설명)를 복사한다(목업 fkPlan 874 · fkApply 898). */
const makePlan = (doc: Y.Doc, choice: 'auto' | 'new'): FkPlan => ({
  relations: [newRel],
  rows: [{
    relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') }, choice,
    make: choice === 'auto' ? { id: 'a-fk', name: '고객번호2', phys: 'CUST_NO2' } : { id: 'a-fk', name: '원고객번호', phys: 'ORG_CUST_NO' },
  }],
});

describe('TP2402-R01 — auto · new 행: 미리보기 뒤 부모 키 정의가 바뀌면 stale', () => {
  const cases: [string, (d: Y.Doc) => void][] = [
    ['자료형', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('type', 'N')],
    ['길이', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('len', 30)],
    ['소수 자리', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('scale', 2)],
    ['도메인', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('dom', 'd-other')],
    ['설명(정의)', (d) => attrMap(d, 'e-cust', 'a-cust-no').set('desc', '바뀐 정의')],
  ];
  for (const choice of ['auto', 'new'] as const) {
    for (const [title, edit] of cases) {
      it(`${choice} 행 — 부모 키 ${title} 변경 뒤 적용 = stale, 문서 그대로`, () => {
        const { doc } = sample();
        const p = makePlan(doc, choice);
        edit(doc);
        const before = Y.encodeStateAsUpdate(doc);
        let res!: ReturnType<typeof applyFkPlan>;
        expect(countUpdates(doc, () => { res = applyFkPlan(doc, p); })).toBe(0);
        expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
        expect(res.ok).toBe(false);
        const st = res.ok ? [] : res.issues.filter((i) => i.code === 'stale');
        expect(st.map((i) => i.path)).toEqual(['parent']);
      });
    }
  }

  it('바뀐 것이 없으면 적용되고 새 FK가 미리보기 때 부모 정의를 그대로 가진다', () => {
    const { doc } = sample();
    expect(applyFkPlan(doc, makePlan(doc, 'new'))).toMatchObject({ ok: true, made: ['a-fk'] });
    const x = attrMap(doc, 'e-ord', 'a-fk');
    expect([x.get('type'), x.get('len'), x.get('dom'), x.get('desc')]).toEqual(['V', 20, 'd-no', '고객 식별 번호']);
  });

  it('부모 키 미리보기 상태에 설명(desc)이 없으면 format으로 거부한다', () => {
    const { doc } = sample();
    const { desc: _d, ...noDesc } = attrExpect(doc, 'e-cust', 'a-cust-no')!;
    const p = makePlan(doc, 'auto');
    p.rows[0]!.parent.expect = noDesc;
    const issues = checkFkPlan(doc, p);
    expect(issues.map((i) => `${i.path}:${i.code}`)).toEqual(['parent:format']);
    expect(issues[0]!.message).toContain('desc');
  });
});

describe('TP2402-R02 — 물리명 · 설명 칸이 생략된 유효한 속성도 편집이 없으면 적용된다(validate.ts: phys · desc 선택)', () => {
  const strip = (doc: Y.Doc, e: string, a: string) => { const m = attrMap(doc, e, a); m.delete('phys'); m.delete('desc'); };

  it('부모 키 · 사용할 속성의 물리명이 없어도 미리보기 → 적용 성공(use 행)', () => {
    const { doc } = sample();
    strip(doc, 'e-cust', 'a-cust-no');
    strip(doc, 'e-ord', 'a-ord-cust');
    const p: FkPlan = {
      relations: [newRel],
      rows: [{
        relation: 'r-new', parent: { attr: 'a-cust-no', expect: attrExpect(doc, 'e-cust', 'a-cust-no') },
        choice: 'use', use: { attr: 'a-ord-cust', expect: attrExpect(doc, 'e-ord', 'a-ord-cust') }, nn: true,
      }],
    };
    expect(checkFkPlan(doc, p)).toEqual([]);
    expect(applyFkPlan(doc, p)).toMatchObject({ ok: true, used: ['a-ord-cust'] });
  });

  it('부모 키의 물리명 · 설명이 없어도 미리보기 → 적용 성공(auto 행)', () => {
    const { doc } = sample();
    strip(doc, 'e-cust', 'a-cust-no');
    expect(applyFkPlan(doc, makePlan(doc, 'auto'))).toMatchObject({ ok: true, made: ['a-fk'] });
  });

  it('없던 물리명이 그사이 생기면 stale', () => {
    const { doc } = sample();
    strip(doc, 'e-cust', 'a-cust-no');
    const p = makePlan(doc, 'auto');
    attrMap(doc, 'e-cust', 'a-cust-no').set('phys', 'CUST_NO');
    const res = applyFkPlan(doc, p);
    expect(res.ok ? [] : res.issues.map((i) => `${i.path}:${i.code}`)).toEqual(['parent:stale']);
  });
});
