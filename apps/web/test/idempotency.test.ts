// @vitest-environment jsdom
// 멱등 키 공용 — 서버가 같은 키를 처리 중인 409는 결과가 확정되지 않았다(같은 키 유지), 그 밖의 거절은 확정
import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { idemOutcome, useIdempotency } from '../src/lib/idempotency';

const dup = (reason: string) => ({ ok: false, status: 409, error: { code: 'CONFLICT_DUPLICATE', message: 'x', detail: { reason } } });

describe('멱등 키', () => {
  it('처리 중 409는 확정이 아니다 — 다른 409 · 4xx · 성공은 확정, 5xx · 네트워크는 불명', () => {
    expect(idemOutcome(dup('idempotency_in_progress'))).toBe('unclear');
    expect(idemOutcome(dup('idempotency_key_reused'))).toBe('done');
    expect(idemOutcome(dup('name'))).toBe('done');
    expect(idemOutcome({ ok: false, status: 409 })).toBe('done');
    expect(idemOutcome({ ok: false, status: 409, error: { code: 'CONFLICT_STATE', detail: { reason: 'idempotency_in_progress' } } })).toBe('done');
    expect(idemOutcome({ ok: true, status: 201 })).toBe('done');
    expect(idemOutcome({ ok: false, status: 503, error: { code: 'SERVER_INTERNAL' } })).toBe('unclear');
  });
  it('훅 — 처리 중이면 같은 본문에 같은 키, 확정되면 새 키', () => {
    const { result } = renderHook(() => useIdempotency());
    const a = result.current.key('s');
    result.current.settle(dup('idempotency_in_progress'));
    expect(result.current.key('s')).toBe(a);
    result.current.settle(dup('idempotency_key_reused'));
    expect(result.current.key('s')).not.toBe(a);
  });
  it('[F-1165] 앞 키의 늦은 응답은 그 뒤에 만든 새 키를 지우지 않는다 — 새 본문의 결과를 모르는 동안 다시 보내면 같은 키', () => {
    const { result } = renderHook(() => useIdempotency());
    const a = result.current.key('s');
    const b = result.current.key('t'); // 본문이 바뀌어 새 키(앞 요청은 아직 응답 전)
    expect(b).not.toBe(a);
    result.current.settle({ ok: false, status: 503 }, b); // 새 요청은 결과 불명
    result.current.settle({ ok: true, status: 202 }, a); // 앞 요청의 늦은 성공
    expect(result.current.key('t')).toBe(b);
    result.current.settle({ ok: true, status: 202 }, b);
    expect(result.current.key('t')).not.toBe(b);
  });
});
