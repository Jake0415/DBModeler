// T-P5-105 수정 1 — 자동 배치 끝 문구(목업 model.html 2363 · BH-model-106): 통합 보기면 ‘논리 배치에 저장(물리 배치는 그대로)’를 덧붙인다(TP5105-10)
import { describe, expect, it } from 'vitest';
import { layoutDoneText } from '../src/pages/model/canvas/layout';

describe('layoutDoneText', () => {
  it('[BH-model-106] TP5105-10 통합 보기(A) = ‘· 논리 배치에 저장(물리 배치는 그대로)’', () => {
    expect(layoutDoneText('A')).toBe('계층 자동 배치를 적용했습니다 · 논리 배치에 저장(물리 배치는 그대로) · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기');
  });
  it('[BH-model-106] 논리 · 물리 보기 = 덧붙이지 않음', () => {
    expect(layoutDoneText('L')).toBe('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기');
    expect(layoutDoneText('P')).toBe('계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기');
  });
});
