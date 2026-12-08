import { describe, expect, it } from 'vitest';
import { parsePreview } from '../../src/std-align/std-align-input.js';

describe('[MD-52] 표준 맞추기 입력', () => {
  it('[MD-52] TP2505b-02 제안 물리명이 빈 값이면 생략(afterOf가 지금 물리명 유지) — 400이 아니다 · 이름은 그대로 필수', () => {
    const { picks } = parsePreview({ picks: [
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal: { name: '거래처', phys: '' } },
      { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST', domainId: 'D-1' } },
    ] });
    expect(picks[0]!.proposal).toEqual({ name: '거래처' });
    expect(picks[1]!.proposal).toEqual({ name: '번호고객', phys: 'NO_CUST', domainId: 'D-1' });
    expect(() => parsePreview({ picks: [{ itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal: { name: '', phys: '' } }] })).toThrow();
  });
});
