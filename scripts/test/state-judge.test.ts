import { describe, expect, it } from 'vitest';
import { judgeBlocked, judgeCurrentStep, judgePrefix } from '../../e2e/states/judge';

describe('목업 상태 판정(T-P2-G6F13 수정 2)', () => {
  it('[TPG6F13-01] 숨은 현재 단계 항목이 하나 더 있으면 실패한다', () => {
    const ok = { visible: true, texts: ['DA 승인', 'DA 승인'] };
    expect(judgeCurrentStep([ok], 'DA 승인')).toBe('');
    expect(judgeCurrentStep([ok, { visible: false, texts: ['최종 승인'] }], 'DA 승인')).toContain('2개');
    expect(judgeCurrentStep([], 'DA 승인')).toContain('0개');
    expect(judgeCurrentStep([{ visible: false, texts: ['DA 승인'] }], 'DA 승인')).toContain('보이지 않');
    expect(judgeCurrentStep([{ visible: true, texts: ['최종 승인'] }], 'DA 승인')).toContain('DA 승인');
  });

  it('[TPG6F13-02] #confirm-btn이 없으면 다른 흐린 버튼(확정 신청 계속)이 있어도 실패한다', () => {
    // #confirm-btn으로 찾으므로 ‘확정 신청 계속’ 버튼은 항목에 들어오지 않는다 → 0개
    expect(judgeBlocked([], 'dim', '#confirm-btn')).toContain('보이지 않');
    expect(judgeBlocked([{ visible: false, off: true }], 'dim', '#confirm-btn')).toContain('보이지 않');
    expect(judgeBlocked([{ visible: true, off: false }], 'dim', '#confirm-btn')).toContain('흐림 아님');
    expect(judgeBlocked([{ visible: true, off: true }, { visible: true, off: true }], 'dim', '#confirm-btn')).toContain('2개');
    expect(judgeBlocked([{ visible: true, off: true }], 'dim', '#confirm-btn')).toBe('');
    expect(judgeBlocked([], 'hidden-or-dim', '모델 편집')).toBe('');
  });

  it('[TPG6F13-04] 설명에만 ‘산출’이 있는 행은 이름 · 약어 접두 규칙으로 실패한다', () => {
    expect(judgePrefix([['산출일자', 'CALC_DT'], ['산출금액', 'CALC_AMT']], '산출')).toBe('');
    // 이름 · 약어가 ‘산출’로 시작하지 않는다(설명 칸은 넘기지 않으므로 설명의 ‘산출’로 통과하지 않음)
    expect(judgePrefix([['산출일자', 'CALC_DT'], ['기준일자', 'BASE_DT']], '산출')).toContain('2번째 행');
    // 약어 접두는 대소문자를 가리지 않는다(목업 isShort 규칙)
    expect(judgePrefix([['계산일', 'calc_dt']], 'CALC')).toBe('');
    expect(judgePrefix([], '산출')).toContain('행이 없');
  });
});
