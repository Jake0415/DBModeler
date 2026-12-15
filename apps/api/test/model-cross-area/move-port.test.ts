import { describe, expect, it } from 'vitest';
import { moveIdemScope, moveKeyPrefix, moveRequestKey, moveTargetRequestKey } from '../../src/model-cross-area/move-port.js';

const S = 'aaaaaaaa-0000-4000-8000-000000000001', T = 'aaaaaaaa-0000-4000-8000-000000000002';

describe('이동 요청 키(TP5102-02 — 처음 요청의 Idempotency-Key로 찾는다)', () => {
  it('범위 = 사용자 + Idempotency-Key(판과 무관) — 같은 사용자 · 같은 키면 같고, 사용자나 키가 다르면 다르다', () => {
    expect(moveIdemScope('tmod', 'k-1')).toBe(moveIdemScope('tmod', 'k-1'));
    expect(moveIdemScope('tmod', 'k-1')).toMatch(/^i[0-9a-f]{32}$/);
    expect(moveIdemScope('tmod2', 'k-1')).not.toBe(moveIdemScope('tmod', 'k-1'));
    expect(moveIdemScope('tmod', 'k-2')).not.toBe(moveIdemScope('tmod', 'k-1'));
  });

  it('[ERD-06][D-163] 키는 본문마다 다르고 같은 사용자 요청 접두를 유지한다. 긴 엔터티 ID도 단계 키 300자 안', () => {
    const sc = moveIdemScope('tmod', 'k-1');
    const k = moveRequestKey(sc, S, 'E1', T, 3);
    expect(k).toBe(`move:${sc}:${S}:E1:${T}:3`);
    expect(k.startsWith(moveKeyPrefix(sc))).toBe(true);
    expect(moveRequestKey(sc, S, 'E1', T, 4)).not.toBe(k);
    expect(moveRequestKey(sc, S, 'E1', T, 4).startsWith(moveKeyPrefix(sc))).toBe(true);
    expect(moveTargetRequestKey(k)).toBe(`${k}:in`);
    const longKey = moveRequestKey(sc, S, 'E'.repeat(200), T, 2 ** 31);
    expect(longKey.startsWith(moveKeyPrefix(sc))).toBe(true);
    expect(`${longKey}:follow:${T}`.length).toBeLessThanOrEqual(300);
  });
});
