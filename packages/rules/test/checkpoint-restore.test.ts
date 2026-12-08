import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { checkpointRestoreRequestKey } from '../src/checkpoint-restore.js';

// T-P2-406k 되돌리기 묶음 요청 키(change_batches.request_key — 멱등 재응답 근거). 순수 JS sha256(snapshot-hash)과 Node crypto가 같은 값인지 함께 본다.
describe('checkpointRestoreRequestKey', () => {
  const area = '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b';
  it('[ARCH-13.1][W-5] 형식 checkpoint_restore:<area>:<ver>:<sha256(actor:key) 앞 32자> · 결정적', () => {
    const k = checkpointRestoreRequestKey(area, 3, 'tmod', 'idem-1');
    const h = createHash('sha256').update('tmod:idem-1').digest('hex').slice(0, 32);
    expect(k).toBe(`checkpoint_restore:${area}:3:${h}`);
    expect(checkpointRestoreRequestKey(area, 3, 'tmod', 'idem-1')).toBe(k);
  });
  it('[ARCH-13.1][W-5] 사람 · 키 · 버전 · 영역이 다르면 다른 키, 길이는 300자 이내(키가 길어도)', () => {
    const base = checkpointRestoreRequestKey(area, 3, 'tmod', 'idem-1');
    for (const k of [
      checkpointRestoreRequestKey(area, 3, 'tbiz', 'idem-1'), checkpointRestoreRequestKey(area, 3, 'tmod', 'idem-2'),
      checkpointRestoreRequestKey(area, 4, 'tmod', 'idem-1'), checkpointRestoreRequestKey('00000000-0000-4000-8000-000000000000', 3, 'tmod', 'idem-1'),
    ]) expect(k).not.toBe(base);
    const long = checkpointRestoreRequestKey(area, 2147483647, '가'.repeat(500), 'k'.repeat(128));
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long).toMatch(/:[0-9a-f]{32}$/);
  });
  it('[ARCH-13.1][W-5] 빈 값 · 잘못된 버전은 거부', () => {
    expect(() => checkpointRestoreRequestKey('', 1, 'a', 'k')).toThrow();
    expect(() => checkpointRestoreRequestKey(area, 0, 'a', 'k')).toThrow();
    expect(() => checkpointRestoreRequestKey(area, 1, '', 'k')).toThrow();
    expect(() => checkpointRestoreRequestKey(area, 1, 'a', '')).toThrow();
  });
});
