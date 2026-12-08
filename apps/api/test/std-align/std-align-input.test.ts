import { describe, expect, it } from 'vitest';
import type { JudgeBasis } from '@neodb/domain';
import { alignFingerprint, alignInputPicks } from '../../src/std-align/std-align-calc.js';
import { parsePreview } from '../../src/std-align/std-align-input.js';

describe('[MD-52] 표준 맞추기 입력', () => {
  it('[MD-52] TP2505b-R1-01 입력은 받은 본문 그대로(명시한 phys "" 보존) — 이름은 그대로 필수', () => {
    const { picks } = parsePreview({ picks: [
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal: { name: '거래처', phys: '' } },
      { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST', domainId: 'D-1' } },
    ] });
    expect(picks[0]!.proposal).toEqual({ name: '거래처', phys: '' });
    expect(picks[1]!.proposal).toEqual({ name: '번호고객', phys: 'NO_CUST', domainId: 'D-1' });
    expect(() => parsePreview({ picks: [{ itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal: { name: '', phys: '' } }] })).toThrow();
  });

  it('[MD-52] TP2505b-02 · R1-01 변경값 입력에서만 빈 물리명 생략(afterOf가 지금 물리명 유지) — 원본 pick은 바꾸지 않음', () => {
    const { picks } = parsePreview({ picks: [
      { itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal: { name: '거래처', phys: '', domainId: 'D-1' } },
      { itemId: 'a2', kind: 'attr', action: 'request_term', proposal: { name: '번호고객', phys: 'NO_CUST' } },
      { itemId: 'a3', kind: 'attr', action: 'keep_ex', why: '외부' },
    ] });
    const out = alignInputPicks(picks);
    expect(out[0]!.proposal).toEqual({ name: '거래처', domainId: 'D-1' });
    expect(out[1]).toBe(picks[1]);
    expect(out[2]).toBe(picks[2]);
    expect(picks[0]!.proposal).toEqual({ name: '거래처', phys: '', domainId: 'D-1' });
  });

  it('[MD-52] TP2505b-R1-01 멱등 지문은 phys ""와 phys 생략을 구별한다', () => {
    const basis: JudgeBasis = { srcSeq: 1, dictGen: 1, typeGen: 1, policyGen: 1, rulesVer: 1 } as JudgeBasis;
    const pick = (proposal: Record<string, unknown>) => parsePreview({ picks: [{ itemId: 'g1', kind: 'entity', action: 'wait_term', docId: 'DOC-1', proposal }] }).picks;
    const empty = alignFingerprint(basis, pick({ name: '거래처', phys: '' }));
    expect(alignFingerprint(basis, pick({ name: '거래처', phys: '' }))).toBe(empty);
    expect(alignFingerprint(basis, pick({ name: '거래처' }))).not.toBe(empty);
  });
});
