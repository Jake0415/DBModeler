import { describe, expect, it } from 'vitest';
import type { FieldRule } from '@neodb/domain';
import { complianceAttrOf, complianceJudgeOf, complianceMarkOf, complianceOf, type DdlModel } from '../src/index.js';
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
    // MD-54: 엔터티 용어에 연결된 엔터티만 준수 — 이 묶음은 속성 식을 보므로 t1 · t2를 연결해 둔다
    extra: { entities: { t1: { term: 'et1' }, t2: { term: 'et2' } } },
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
    expect(complianceOf({ entities: [E('t', '가', 'T', [A('a', '가', 'A1', 'V', 1)])], relations: [], extra: { entities: { t: { term: 'x' } } } }, {})).toMatchObject({ rate: 50, bad: 1, tot: 2 });
    expect(complianceOf({ entities: [], relations: [] }, {})).toEqual({ rate: null, bad: 0, ex: 0, na: 0, req: 0, tot: 0, rule: 0, gone: 0, off: 0 });
  });
});

describe('complianceOf — 엔터티 판정(MD-54 · D-074 · D-089)', () => {
  const one = (marks?: { term?: string; reqDoc?: string; ex?: boolean }, name = '고객', phys = 'G16R_CUST_M'): DdlModel => ({
    entities: [E('e', name, phys, [A('a1', '고객번호', 'CUST_NO', 'V', 10), A('a2', '고객명', 'CUST_NM', 'V', 50), A('a3', '등록일자', 'REG_YMD', 'V', 8)])],
    relations: [],
    ...(marks ? { extra: { entities: { e: marks } } } : {}),
  });
  const judge = { a1: { s: 'ok' as const } };

  it('[ST-R08][MD-54] 엔터티 용어 미지정 엔터티는 미준수 — 속성 3(표준 1) + 엔터티 1 → 25% · 미준수 3', () => {
    expect(complianceOf(one(), judge)).toMatchObject({ rate: 25, bad: 3, tot: 4, rule: 0, gone: 0 });
  });

  it('[MD-54] 엔터티 용어 연결 = 준수 · 신청 연결(reqDoc) = 준수(req) · 표준 예외 = 준수(ex)', () => {
    expect(complianceOf(one({ term: 'et' }), judge)).toMatchObject({ rate: 50, bad: 2 });
    expect(complianceOf(one({ reqDoc: 'REQ-1' }), judge)).toMatchObject({ rate: 50, bad: 2, req: 1 });
    expect(complianceOf(one({ ex: true }), judge)).toMatchObject({ rate: 50, bad: 2, ex: 1 });
  });

  it('[MD-54] 테이블명 ≠ 엔터티 용어 물리명이면 미준수 · 사전에 없는 용어는 미준수(gone) · 용어 목록을 안 주면 연결만 본다', () => {
    expect(complianceOf(one({ term: 'et' }), judge, undefined, { et: { phys: 'G16R_CUST_M' } })).toMatchObject({ rate: 50, bad: 2 });
    expect(complianceOf(one({ term: 'et' }), judge, undefined, { et: { phys: 'CUST_M' } })).toMatchObject({ rate: 25, bad: 3, gone: 0 });
    expect(complianceOf(one({ term: 'et' }), judge, undefined, {})).toMatchObject({ rate: 25, bad: 3, gone: 1 });
  });

  it('[MD-54] 분류어 접미 불일치 — entitySuffixLvl block이면 미준수(rule) · warn이면 판정에 넣지 않음', () => {
    const sfx = [{ w: '기본', a: 'M' }, { w: '내역', a: 'D' }];
    const pol = (lvl: string) => ({ ver: 3, model: { entitySuffix: sfx, entitySuffixLvl: lvl } as never });
    expect(complianceOf(one({ term: 'et' }), judge, pol('block'))).toMatchObject({ rate: 25, bad: 3, rule: 1 });
    expect(complianceOf(one({ term: 'et' }, '고객기본'), judge, pol('block'))).toMatchObject({ rate: 50, rule: 0 });
    expect(complianceOf(one({ term: 'et' }), judge, pol('warn'))).toMatchObject({ rate: 50, rule: 0 });
  });
});

describe('complianceOf — 자동 비대상(MD-55 · TPG6F29-03)', () => {
  // 결재 기록(stdJudge X-NA-RULE)과 같은 기준: 표시가 ok · ex · req · na가 아닌 속성이 비대상 규칙(STD_NA_RULES)에 맞으면 평가 대상이 아니다
  const m = (s?: 'unreg' | 'ok'): DdlModel => ({
    entities: [E('e1', '사원정보', 'TB_EMP', [A('a1', '등록일시', 'REG_DT', 'D', 0), A('a2', '수정일시', 'MDFCN_DT', 'D', 0), A('a3', '사원번호', 'EMP_NO', 'V', 10)])],
    relations: [],
    ...(s ? { extra: { attrs: { a1: { s } } } } : {}),
  });
  it('[MD-55] 표시 없는 비대상 규칙 속성은 분모에서 빠진다(na) — 엔터티 용어 미지정 1 + 판정 없는 속성 1 → 0% · 미준수 2 · 분모 2', () => {
    expect(complianceOf(m(), {})).toMatchObject({ rate: 0, bad: 2, tot: 2, na: 2 });
    // unreg · comb 표시도 비대상 규칙이 이긴다(stdJudge와 같은 순서 — 표시가 ok · ex · req · na일 때만 표시 우선)
    expect(complianceOf(m('unreg'), { a1: { s: 'unreg' } })).toMatchObject({ bad: 2, tot: 2, na: 2 });
    // ok 표시는 그대로 평가 대상(준수)
    expect(complianceOf(m('ok'), { a1: { s: 'ok' } })).toMatchObject({ rate: 33, bad: 2, tot: 3, na: 1 });
    // 정책의 비대상 규칙을 비우면 모두 평가 대상
    expect(complianceOf(m(), {}, { ver: 3, naRules: [] })).toMatchObject({ bad: 4, tot: 4, na: 0 });
  });
  it('[MD-55] 표시 유효성(stdJudge와 같은 기준) — 연결 용어 id 없는 ok · 사유 없는 ex · 신청 문서 없는 req는 표시 없음 → 비대상 규칙이 먼저(TPG6F29-R1-03)', () => {
    expect(complianceMarkOf({ s: 'ok' })).toBeUndefined();
    expect(complianceMarkOf({ s: 'ok', term: 't1' })).toBe('ok');
    expect(complianceMarkOf({ s: 'ex', exReason: '  ' })).toBeUndefined();
    expect(complianceMarkOf({ s: 'ex', exReason: '외부 연계' })).toBe('ex');
    expect(complianceMarkOf({ s: 'req' })).toBeUndefined();
    expect(complianceMarkOf({ s: 'req', reqDoc: 'REQ-1' })).toBe('req');
    expect(complianceMarkOf({ s: 'unreg' })).toBe('unreg');
    expect(complianceMarkOf(undefined)).toBeUndefined();
    // 세 경로(모델 화면 · 산출물 · 결재 기록)가 같이 쓰는 complianceJudgeOf: REG_DT의 ok(term 없음) → 분모 제외 · 연결 용어가 있으면 평가 대상(준수)
    const bare: DdlModel = { ...m(), extra: { attrs: { a1: { s: 'ok' } } } };
    expect(complianceJudgeOf(bare.extra)).toEqual({});
    expect(complianceOf(bare, complianceJudgeOf(bare.extra))).toMatchObject({ rate: 0, bad: 2, tot: 2, na: 2 });
    const linked: DdlModel = { ...m(), extra: { attrs: { a1: { s: 'ok', term: 't1' } } } };
    expect(complianceOf(linked, complianceJudgeOf(linked.extra))).toMatchObject({ rate: 33, bad: 2, tot: 3, na: 1 });
  });
  it('[BH-model-065] complianceAttrOf — 집계와 같은 속성 판정(na · ok · ex · req · rule · gone · bad)', () => {
    const [a1, , a3] = m().entities[0]!.attrs;
    expect(complianceAttrOf(a1!, {})).toBe('na');
    expect(complianceAttrOf(a1!, { a1: { s: 'ok' } })).toBe('ok');
    expect(complianceAttrOf(a3!, {})).toBe('bad');
    expect(complianceAttrOf(a3!, { a3: { s: 'ok', gone: true } })).toBe('gone');
    expect(complianceAttrOf(a3!, { a3: { s: 'ex' } })).toBe('ex');
    expect(complianceAttrOf(a3!, { a3: { s: 'req' } })).toBe('req');
    expect(complianceAttrOf({ ...a3!, phys: 'EMP__NO' }, { a3: { s: 'ok' } }, { ver: 3, model: { attr: { phys: PHYS_BLOCK } } })).toBe('rule');
  });
});
