// T-P3-G6F5 — 새 용어 폼 1음절 분해 의심(F-798 · MD-06 — 목업 dictionary.html 640 ~ 662줄, 2026-12-10 변경):
// 의심이면 후보를 고르지 않은 채 두고 영문약어를 비운다 · 도움말, 분해 결과를 눌러 확인하면 채운다, 확인 전 [바구니에 담기]는 막는다.
import { describe, expect, it } from 'vitest';
import { defaultCheckPolicy } from '@neodb/domain';
import type { DictItemDetail } from '@neodb/api-client';
import { SUS_ADD, SUS_HELP, abbrCase, susHoldOf, type Analysis } from '../src/pages/dictionary/request/check';
import { exemptWhyOf } from '../src/pages/dictionary/detail';

const a = (sus: boolean, ok = true): Analysis => ({ parts: [{ w: '고객', abbr: 'CUST', ok: true }, { w: '층', abbr: 'FLR', ok: true }], abbr: 'CUST_FLR', ok, unknown: [], pending: [], sus });

describe('새 용어 폼 — 1음절 분해 의심', () => {
  it('[BH-dictionary-220] 의심이고 이 이름으로 확인하지 않았으면 붙잡는다 — 확인한 이름이 같으면 풀린다', () => {
    expect(susHoldOf(a(true), '고객층', '')).toBe(true);
    expect(susHoldOf(a(true), '고객층', '고객층')).toBe(false);
    // 이름을 바꾸면 다시 확인해야 한다
    expect(susHoldOf(a(true), '고객층층', '고객층')).toBe(true);
    expect(susHoldOf(a(false), '고객번호', '')).toBe(false);
    expect(susHoldOf(a(true, false), '고객층', '')).toBe(false);
    expect(susHoldOf(null, '고객층', '')).toBe(false);
  });
  it('[BH-dictionary-220][BH-dictionary-221] 도움말 · 담기 막음 문구(목업 그대로)', () => {
    expect(SUS_HELP).toBe('1음절 분해 의심 — 자동으로 채우지 않습니다. 분해 결과가 맞으면 눌러 확인하고, 아니면 단어부터 신청하세요');
    expect(SUS_ADD).toBe('1음절 분해 의심 — 분해 결과를 눌러 확인한 뒤 담으세요(맞지 않으면 단어부터 신청)');
  });
});

describe('상세 패널 — 기관 기준 예외', () => {
  const item = (src: 'common' | 'org', abbr: string) => ({ kind: 'word', src, name: '시험', abbr, eng: 'Test Word', description: '시험 단어' }) as unknown as DictItemDetail;
  it('[BH-dictionary-079] 공통 항목이 기관 검수 기준의 막는 규칙에 걸리면 걸린 규칙 문구(기관 항목 · 걸리지 않음은 null)', () => {
    const pol = defaultCheckPolicy();
    pol.fields.word.abbr.max = 2;
    const why = exemptWhyOf(item('common', 'ABCDE'), pol);
    expect(why).toMatch(/영문약어명/);
    expect(exemptWhyOf(item('org', 'ABCDE'), pol)).toBeNull();
    expect(exemptWhyOf(item('common', 'AB'), pol)).toBeNull();
  });
});

describe('단어 폼 — 영문약어명 대소문자', () => {
  it('[BH-dictionary-143] 검수 기준이 소문자를 허용하지 않으면 대문자로(허용하면 그대로 · 허용 문자 제한 없음도 그대로)', () => {
    const pol = defaultCheckPolicy();
    expect(abbrCase('ygsd', pol, 'word')).toBe('YGSD');
    pol.fields.word.abbr.chars = ['upper', 'lower', 'digit'];
    expect(abbrCase('ygsd', pol, 'word')).toBe('ygsd');
    pol.fields.word.abbr.chars = null;
    expect(abbrCase('ygsd', pol, 'word')).toBe('ygsd');
  });
});
