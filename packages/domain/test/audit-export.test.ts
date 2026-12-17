import { describe, expect, it } from 'vitest';
import { AUDIT_EXPORT_MAX, ERRORS, apiError, auditExportPartRange, auditExportParts, httpStatusOf } from '../src/index.js';

/**
 * F-1421(T-P6-102 — 계약 자리만) — 감사 로그 내보내기 CSV 1만 행 상한: 넘을 때 안내 · 나눠 받기.
 * 지금 구현은 최근 1만 행에서 조용히 자른다 — 201(BE)이 아래 계약대로 막고 나눠 주며, 401(FE)이 안내 · [n번째 받기]를 붙인다.
 */
describe('[F-1421] 감사 내보내기 상한 · 나눠 받기 계약', () => {
  it('한 번에 1만 행 — 넘으면 422 AUDIT_EXPORT_TOO_MANY(맞은 수 · 상한 · 나눌 수)', () => {
    expect(AUDIT_EXPORT_MAX).toBe(10_000);
    expect(ERRORS.AUDIT_EXPORT_TOO_MANY).toMatchObject({ area: 'validation', status: 422, key: 'error.audit.exportTooMany' });
    expect(httpStatusOf('AUDIT_EXPORT_TOO_MANY')).toBe(422);
    expect(apiError('AUDIT_EXPORT_TOO_MANY', { total: '23,456', max: '10,000', parts: 3 }, { detail: { total: 23456, max: 10000, parts: 3 } })).toEqual({
      code: 'AUDIT_EXPORT_TOO_MANY',
      message: '내려받지 않았습니다. 맞은 기록 23,456건이 한 번에 받을 수 있는 10,000건을 넘습니다. 기간 · 종류 · 검색으로 좁히거나 3번에 나눠 받으세요',
      detail: { total: 23456, max: 10000, parts: 3 },
    });
  });

  it('나눌 수 · 몇 번째 조각의 범위(최근 순 — 1번째가 가장 최근 1만 행)', () => {
    expect([0, 1, 10_000, 10_001, 23_456].map(auditExportParts)).toEqual([1, 1, 1, 2, 3]);
    expect(auditExportPartRange(1)).toEqual({ offset: 0, limit: 10_000 });
    expect(auditExportPartRange(3)).toEqual({ offset: 20_000, limit: 10_000 });
    expect(() => auditExportPartRange(0)).toThrow(RangeError);
    expect(() => auditExportPartRange(1.5)).toThrow(RangeError);
  });
});
