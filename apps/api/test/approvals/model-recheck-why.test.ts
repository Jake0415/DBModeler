// F-841 — 모델 문서 재검사 실패 이력 사유(목업 approvals.html 895 ~ 896줄 · apps/web apprRules와 같은 나눔)
import { describe, expect, it } from 'vitest';
import { modelRecheckWhy } from '../../src/approvals/approvals.service.js';

const p = (...keys: string[]) => keys.map((key) => ({ key, message: 'x' }));
describe('modelRecheckWhy', () => {
  it('[BH-approvals-114] 미준수와 논리 · 물리 미동기화를 나눠 세고 없는 쪽은 뺀다', () => {
    expect(modelRecheckWhy(p('부서.부서명', 'std'))).toBe('제출 모델 미준수 2건');
    expect(modelRecheckWhy(p('sync', 'SYNC'))).toBe('제출 모델 논리 · 물리 미동기화 2건');
    expect(modelRecheckWhy(p('부서', 'sync', '직원'))).toBe('제출 모델 미준수 2건 · 논리 · 물리 미동기화 1건');
  });
});
