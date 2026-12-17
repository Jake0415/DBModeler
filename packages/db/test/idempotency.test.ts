import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { canonicalJson, canonicalQuery, decideClaim, isValidIdempotencyKey, requestFingerprint } from '../src/idempotency.js';
import { IDEMPOTENCY_KEY_MAX, idempotencyKeys } from '../src/schema-api.js';

// T-P2-011 공용 멱등 키 — 지문 정규화 · 차지 판정(순수). DB 동작은 integration/idempotency.integration
const NOW = new Date('2026-12-07T00:00:00Z');
const at = (msFromNow: number) => new Date(NOW.getTime() + msFromNow);
const row = (o: Partial<Parameters<typeof decideClaim>[0]> = {}): Parameters<typeof decideClaim>[0] => ({
  fingerprint: 'fp-a', state: 'done', claimedAt: at(-1_000), expiresAt: at(60_000), ...o,
});

describe('멱등 키 표 정의', () => {
  it('[F-324] api.idempotency_keys — 고유 = (사용자, operationId, 키) · 만료 정리 색인', () => {
    const cfg = getTableConfig(idempotencyKeys);
    expect(cfg.schema).toBe('api');
    expect(cfg.primaryKeys[0]?.columns.map((c) => c.name)).toEqual(['user_id', 'operation_id', 'key']);
    expect(cfg.indexes.map((i) => i.config.name)).toContain('idempotency_keys_expires_idx');
    expect(IDEMPOTENCY_KEY_MAX).toBe(128);
  });
});

describe('요청 지문', () => {
  it('[TP2011-03] 동작을 바꾸는 쿼리도 지문에 — 매개변수 순서만 다르면 같은 지문, 값이 다르거나 없으면 다른 지문', () => {
    const fp = (query: string) => requestFingerprint({ method: 'POST', path: '/api/v1/x', query, body: { a: 1 } });
    expect(fp('b=2&a=1')).toBe(fp('a=1&b=2'));
    expect(fp('?a=1&b=2')).toBe(fp('a=1&b=2'));
    expect(fp('a=1&b=3')).not.toBe(fp('a=1&b=2'));
    expect(fp('a=1')).not.toBe(fp(''));
    // 쿼리 없음 = 빈 쿼리 = 매개변수를 주지 않음
    expect(fp('')).toBe(requestFingerprint({ method: 'POST', path: '/api/v1/x', body: { a: 1 } }));
    expect(canonicalQuery('z=1&a=2&a=1&m=%20x')).toBe('a=1&a=2&m=+x&z=1');
    expect(canonicalQuery(undefined)).toBe('');
  });
  it('[F-324] 키 순서만 다른 같은 본문 = 같은 지문(중첩 객체 포함, 배열 순서는 그대로)', () => {
    const a = requestFingerprint({ method: 'POST', path: '/api/v1/systems', body: { code: 'ERP', name: 'E', opt: { b: 1, a: [1, 2] } } });
    const b = requestFingerprint({ method: 'post', path: '/api/v1/systems', body: { opt: { a: [1, 2], b: 1 }, name: 'E', code: 'ERP' } });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(requestFingerprint({ method: 'POST', path: '/api/v1/systems', body: { opt: { a: [2, 1], b: 1 }, name: 'E', code: 'ERP' } })).not.toBe(a);
  });

  it('[F-324] 메서드 · 경로 · 값이 다르면 다른 지문, 본문 없음과 빈 객체도 다르다', () => {
    const base = { method: 'POST', path: '/api/v1/systems/ERP/areas', body: { name: '영업' } };
    const fp = requestFingerprint(base);
    expect(requestFingerprint({ ...base, path: '/api/v1/systems/HR/areas' })).not.toBe(fp);
    expect(requestFingerprint({ ...base, method: 'PUT' })).not.toBe(fp);
    expect(requestFingerprint({ ...base, body: { name: '영업2' } })).not.toBe(fp);
    expect(requestFingerprint({ ...base, body: undefined })).not.toBe(requestFingerprint({ ...base, body: {} }));
  });

  it('canonicalJson — undefined 칸은 JSON처럼 빠지고, 값 꼴(문자열 "1" · 숫자 1)은 구분한다', () => {
    expect(canonicalJson({ b: undefined, a: 1 })).toBe('{"a":1}');
    expect(canonicalJson({ a: '1' })).not.toBe(canonicalJson({ a: 1 }));
    expect(canonicalJson([{ y: 1, x: null }])).toBe('[{"x":null,"y":1}]');
    expect(canonicalJson(undefined)).toBe('');
  });
});

describe('키 꼴', () => {
  it('[F-324] 1 ~ 128자 · 보이는 ASCII만(헤더 값)', () => {
    expect(isValidIdempotencyKey('a')).toBe(true);
    expect(isValidIdempotencyKey(crypto.randomUUID())).toBe(true);
    expect(isValidIdempotencyKey('x'.repeat(128))).toBe(true);
    expect(isValidIdempotencyKey('x'.repeat(129))).toBe(false);
    expect(isValidIdempotencyKey('')).toBe(false);
    expect(isValidIdempotencyKey('   ')).toBe(false);
    expect(isValidIdempotencyKey('키')).toBe(false);
    expect(isValidIdempotencyKey(undefined)).toBe(false);
    expect(isValidIdempotencyKey(['a', 'b'])).toBe(false);
  });
});

describe('차지 판정(이미 행이 있을 때)', () => {
  const opts = { fingerprint: 'fp-a', now: NOW, staleMs: 30_000 };
  it('[F-324] 끝남 + 같은 지문 → replay', () => expect(decideClaim(row(), opts)).toBe('replay'));
  it('[F-324] 끝남 + 다른 지문 → conflict', () => expect(decideClaim(row({ fingerprint: 'fp-b' }), opts)).toBe('conflict'));
  it('[F-324] 처리 중(오래되지 않음) → in_progress — 지문이 달라도(충돌 판정은 저장된 성공만 기준)', () => {
    expect(decideClaim(row({ state: 'processing' }), opts)).toBe('in_progress');
    expect(decideClaim(row({ state: 'processing', fingerprint: 'fp-b' }), opts)).toBe('in_progress');
  });
  it('[F-324] 처리 중이 설정값보다 오래됨 → takeover(다시 차지)', () => {
    expect(decideClaim(row({ state: 'processing', claimedAt: at(-30_000) }), opts)).toBe('takeover');
    expect(decideClaim(row({ state: 'processing', claimedAt: at(-29_999) }), opts)).toBe('in_progress');
  });
  it('[F-324] 만료됨 → 상태 · 지문과 상관없이 takeover(같은 키 재사용)', () => {
    expect(decideClaim(row({ expiresAt: NOW }), opts)).toBe('takeover');
    expect(decideClaim(row({ expiresAt: at(-1), fingerprint: 'fp-b' }), opts)).toBe('takeover');
    // F-352: 처리 중 행은 하트비트도 끊겨야(설정값 이상) 만료 takeover
    expect(decideClaim(row({ expiresAt: at(-1), state: 'processing', claimedAt: at(-30_000) }), opts)).toBe('takeover');
  });
  it('[F-352] 만료됐어도 하트비트가 살아 있는 처리 중 행은 in_progress — TTL보다 오래 걸리는 업무를 두 번 실행하지 않는다', () => {
    expect(decideClaim(row({ expiresAt: at(-1), state: 'processing' }), opts)).toBe('in_progress');
    expect(decideClaim(row({ expiresAt: at(-1), state: 'processing', claimedAt: at(-29_999), fingerprint: 'fp-b' }), opts)).toBe('in_progress');
    // 끝난 행은 그대로 만료 takeover
    expect(decideClaim(row({ expiresAt: at(-1), claimedAt: at(0) }), opts)).toBe('takeover');
  });
});

describe('[F-484] 멱등 키 규칙 공용', () => {
  it('[F-484] db 상한 · 검사는 @neodb/domain 공용 규칙과 같다(collab 내부 RPC 파서와 같은 1 ~ 128자)', async () => {
    const d = await import('@neodb/domain');
    const { isValidIdempotencyKey } = await import('../src/idempotency.js');
    expect(IDEMPOTENCY_KEY_MAX).toBe(d.IDEMPOTENCY_KEY_MAX);
    for (const v of ['k', 'k'.repeat(128), 'k'.repeat(129), '', '  ', '한글', 'a\tb']) expect(isValidIdempotencyKey(v), v.slice(0, 5)).toBe(d.isIdempotencyKey(v));
  });
});
