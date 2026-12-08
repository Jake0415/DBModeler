import { describe, expect, it } from 'vitest';
import { IDEMPOTENCY_KEY_MAX, INT4_MAX, isIdempotencyKey } from '@neodb/domain';

/** F-484 — 멱등 키 규칙 공용(api.idempotency_keys 0006 · model_versions.freeze_key 0009 상한 128) · int4 상한 */
describe('멱등 키 공용 규칙', () => {
  it('[F-484] 1 ~ 128자 · 보이는 ASCII와 빈칸 · 빈칸만은 아님 — 129자는 거부', () => {
    expect(IDEMPOTENCY_KEY_MAX).toBe(128);
    expect(INT4_MAX).toBe(2147483647);
    expect(isIdempotencyKey('k')).toBe(true);
    expect(isIdempotencyKey('k'.repeat(128))).toBe(true);
    for (const bad of ['', '   ', 'k'.repeat(129), 'k'.repeat(200), '한글키', 'a\tb', 3, null]) expect(isIdempotencyKey(bad), String(bad).slice(0, 10)).toBe(false);
  });
});
