// @vitest-environment jsdom
// T-P6-403 · F-1684(TP5216-06) — 이번 방문의 실패만: 이전 방문의 실패와 재진입이 같은 밀리초여도 이전 403을 이번 실패로 보지 않는다.
// 방문 시작 때의 오류 갱신 횟수(errorUpdateCount)보다 늘었을 때만 새 실패.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { useVisitError } from '../src/pages/db-catalog/queries';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Q = { error: string | null; errorUpdatedAt: number; errorUpdateCount: number };

describe('useVisitError(F-1684)', () => {
  it('이전 방문의 실패가 재진입과 같은 밀리초에 기록됐어도 이번 실패가 아니다 — 새로 실패하면(횟수 증가) 그때 돌려준다', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const { result, rerender } = renderHook((q: Q) => useVisitError(q), { initialProps: { error: '403', errorUpdatedAt: 1_000, errorUpdateCount: 1 } });
    expect(result.current).toBeNull();
    rerender({ error: '403', errorUpdatedAt: 1_000, errorUpdateCount: 1 });
    expect(result.current).toBeNull();
    rerender({ error: '503', errorUpdatedAt: 1_000, errorUpdateCount: 2 });
    expect(result.current).toBe('503');
  });

  it('처음 실패가 없던 방문에서 난 실패는 바로 돌려준다 · 오류가 없으면 null', () => {
    const { result, rerender } = renderHook((q: Q) => useVisitError(q), { initialProps: { error: null, errorUpdatedAt: 0, errorUpdateCount: 0 } as Q });
    expect(result.current).toBeNull();
    rerender({ error: '403', errorUpdatedAt: 5, errorUpdateCount: 1 });
    expect(result.current).toBe('403');
  });
});
