import { describe, expect, it } from 'vitest';
import { TEST_ACCOUNTS } from '@neodb/domain';
import { TEST_AREA_REFS } from '../src/test-accounts.js';

// T-P2-605a — 시험 계정 할당 영역(목업 id) → DB 영역 대응. DB 동작(만들기 · 멱등)은 integration/seed-test.integration.ts.
describe('시험 계정 할당 업무 영역 대응(TEST_AREA_REFS)', () => {
  it('[FB-7] 모든 시험 계정 할당 영역에 DB 영역이 있고, 그 시스템은 계정의 담당 시스템 안이다(할당 ⊂ 담당)', () => {
    const used = TEST_ACCOUNTS.flatMap((a) => (a.areas ?? []).map((k) => ({ a, k })));
    expect(used.length).toBeGreaterThan(0);
    for (const { a, k } of used) {
      const ref = TEST_AREA_REFS[k];
      expect(ref, `${a.id} ${k}`).toBeDefined();
      expect(a.systems, `${a.id} ${k}`).toContain(ref!.system.code);
    }
  });

  it('[FB-7] tbiz e_hr = 시스템 ERP(통합ERP · Oracle) · 영역 이름 인사관리', () => {
    expect(TEST_AREA_REFS.e_hr).toEqual({ system: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schemaName: 'ERP' }, name: '인사관리' });
  });
});
