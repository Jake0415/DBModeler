import { describe, expect, it } from 'vitest';
import type { FieldRule } from '@neodb/domain';
import { complianceOf, type DdlModel } from '../src/index.js';
import { A, E } from './fixtures/ddl/model.js';

/** T-P2-701 준수율 — 목업 app.js compOf(1789줄)와 같은 식. ST-R08 · OUT-R01 화면 시험은 702 · 703 몫(여기는 받치는 함수). */
const PHYS_BLOCK: FieldRule = { lvl: 'block', max: 30, min: null, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true };

describe('complianceOf — compOf와 같은 식', () => {
  const m: DdlModel = {
    entities: [
      E('t1', '고객', 'CUSTOMER', [A('c1', '고객ID', 'CUST_ID', 'V', 10), A('c2', '이름', 'CUST_NM', 'V', 10), A('c3', '등급', 'GRADE', 'C', 2), A('c4', '메모', 'MEMO', 'V', 10), A('c5', '비고', 'RMK', 'V', 10), A('c6', '옛', 'OLD_CD', 'C', 1)]),
      E('t2', '빈', '', [A('d1', '키', 'K__X', 'V', 10), A('d2', '값', 'VAL', 'V', 10, { del: { at: 'x', by: 'u', grp: 'g' } })]),
      E('t3', '참조', 'REF_T', [A('r1', '키', 'K', 'V', 1)], { ref: { area: 'a', id: 'b' } }),
    ],
    relations: [],
  };
  const judge = {
    c1: { s: 'ok' as const }, c2: { s: 'ex' as const }, c3: { s: 'req' as const }, c4: { s: 'comb' as const },
    c5: { s: 'na' as const }, c6: { s: 'ok' as const, gone: true }, d1: { s: 'ok' as const },
  };

  it('[ARCH-13.7] 분모 = 참조 아닌 엔터티 + na 아닌 속성(지운 속성 제외) · ok · ex · req 준수 · 연결 끊김 미준수 · rate = floor', () => {
    const r = complianceOf(m, judge);
    // 엔터티 t1(준수) t2(물리명 없음) = 2, 속성 c1 c2 c3 c4 c6 d1 = 6 (c5 na · d2 지움 · t3 참조 제외)
    expect(r).toEqual({ rate: Math.floor((1 + 3 + 1) / 8 * 100), bad: 3, ex: 1, na: 1, req: 1, tot: 8, rule: 0, gone: 1, off: 0 });
  });

  it('[ARCH-13.7] 정책 block 위반은 미준수(rule) — 엔터티 물리명 · ok · req 속성 물리명, 끈 규칙 수(off)', () => {
    const r = complianceOf(m, judge, { ver: 3, model: { entity: { phys: PHYS_BLOCK, name: { ...PHYS_BLOCK, lvl: 'off' } }, attr: { phys: PHYS_BLOCK } } });
    // d1 K__X(ok) → 특수문자 연속 block → rule
    expect(r.rule).toBe(1);
    expect(r.bad).toBe(4);
    expect(r.rate).toBe(Math.floor(4 / 8 * 100));
    expect(r.off).toBe(1);
  });

  it('[ARCH-13.7] 판정 없는 속성은 미준수 · 분모 0이면 rate null(미산정)', () => {
    expect(complianceOf({ entities: [E('t', '가', 'T', [A('a', '가', 'A1', 'V', 1)])], relations: [] }, {})).toMatchObject({ rate: 50, bad: 1, tot: 2 });
    expect(complianceOf({ entities: [], relations: [] }, {})).toEqual({ rate: null, bad: 0, ex: 0, na: 0, req: 0, tot: 0, rule: 0, gone: 0, off: 0 });
  });
});
