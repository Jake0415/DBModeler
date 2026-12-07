import { describe, expect, it } from 'vitest';
import { MODEL_CHECK_SYNC_BASES, MODEL_INPUT_RULES_DEFAULT, STD_JUDGE_CODES, defaultCheckPolicy, modelInputRulesOf } from '@neodb/domain';

// T-P2-602a — 모델 입력 규칙(M-6, 목업 POLICY_DEFAULT 1509줄 modelInput · mirNorm 1900줄)
describe('[M-6] CheckPolicy.modelInput', () => {
  it('[M-6] 기본값 = 목업 { defEmpty: block, defShort: warn, minLen: 5 } — 목업 v3에 이미 있는 값이라 판은 3 그대로', () => {
    expect(MODEL_INPUT_RULES_DEFAULT).toEqual({ defEmpty: 'block', defShort: 'warn', minLen: 5 });
    const p = defaultCheckPolicy();
    expect(p.ver).toBe(3);
    expect(p.modelInput).toEqual({ defEmpty: 'block', defShort: 'warn', minLen: 5 });
    p.modelInput!.minLen = 9;
    expect(defaultCheckPolicy().modelInput!.minLen).toBe(5);
  });

  it('[M-6] 검수 기준의 모델 이름 규칙(엔터티 · 속성 이름/물리명)도 목업 v3 값', () => {
    const m = defaultCheckPolicy().model;
    expect(m.entity!.name.chars).toEqual(['hangul', 'upper', 'lower', 'digit']);
    expect(m.attr!.phys).toMatchObject({ lvl: 'block', max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true });
  });

  it('[M-6] modelInputRulesOf 정규화(목업 mirNorm) — 모르는 값 · 0 이하 · 숫자 아님은 기본값, 정책 없음 = 기본값', () => {
    expect(modelInputRulesOf(undefined)).toEqual(MODEL_INPUT_RULES_DEFAULT);
    expect(modelInputRulesOf({ modelInput: { defEmpty: 'warn', defShort: 'off', minLen: 3 } })).toEqual({ defEmpty: 'warn', defShort: 'off', minLen: 3 });
    expect(modelInputRulesOf({ modelInput: { defEmpty: 'off', defShort: 'nope', minLen: 0 } } as never)).toEqual(MODEL_INPUT_RULES_DEFAULT);
    expect(modelInputRulesOf({ modelInput: { minLen: '7' } } as never)).toEqual({ defEmpty: 'block', defShort: 'warn', minLen: 7 });
    expect(modelInputRulesOf({ modelInput: null } as never)).toEqual(MODEL_INPUT_RULES_DEFAULT);
  });

  it('[ARCH-13.1] 재검사 결과 칸 — syncBasis(phys · none) · 판정 코드 목록', () => {
    expect(MODEL_CHECK_SYNC_BASES).toEqual(['phys', 'none']);
    expect(STD_JUDGE_CODES).toContain('T-GONE');
    expect(STD_JUDGE_CODES).toContain('X-NA-RULE');
  });
});
