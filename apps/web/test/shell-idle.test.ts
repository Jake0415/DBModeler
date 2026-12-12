// BH-_shell-061 · SC-57 — 입력 없이 25분이면 만료 5분 전 알림, 30분이면 만료 화면(목업 app.js 3832 ~ 3852 — T-P4-010 정정 · F-1294)
import { describe, expect, it } from 'vitest';
import { IDLE_MS, KEEP_TEXT, WARN_MS, expiredPath, idleWatch, warnText } from '../src/shell/idleRules';

function rig() {
  let t = 1_000_000;
  const log: string[] = [];
  const w = idleWatch({
    now: () => t,
    warn: (x) => log.push(`warn:${x}`),
    dropWarn: () => log.push('drop'),
    kept: () => log.push(`kept:${KEEP_TEXT}`),
    expire: () => log.push('expire'),
    // 서버 확인은 바로 성공(연장 확인 자체는 shell-idle-share.test.ts)
    touch: () => Promise.resolve('ok' as const),
    readShared: () => 0,
    writeShared: () => undefined,
    // 서버는 늘 방금 확인했다 — 여기서는 브라우저 입력 기준 규칙만 본다(서버 lastSeen 지연은 shell-idle-share.test.ts의 서버 모의)
    readTouched: () => t,
  });
  return { w, log, at: (ms: number) => (t = 1_000_000 + ms) };
}

describe('세션 만료 감시(BH-_shell-061)', () => {
  it('[BH-_shell-061] 문구 — 목업 그대로(남은 시간 = 만료 시각(마지막 입력 + 30분)까지 분 올림, 최소 1분 — 목업 app.js Math.max(1, …) · 수정 5 R42)', () => {
    expect(IDLE_MS).toBe(30 * 60e3);
    expect(WARN_MS).toBe(25 * 60e3);
    expect(warnText(WARN_MS)).toBe('5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');
    expect(warnText(IDLE_MS - 61e3)).toMatch(/^2분 뒤/);
    expect(warnText(IDLE_MS - 60e3)).toMatch(/^1분 뒤/);
    expect(warnText(IDLE_MS - 15e3), '타이머가 늦어 29분 45초에 뜬 알림도 목업처럼 최소 1분').toMatch(/^1분 뒤 세션이 끝납니다 — 25분 동안/);
    expect(warnText(IDLE_MS - 1)).toMatch(/^1분 뒤/);
    expect(warnText(IDLE_MS - 15e3)).not.toMatch(/초 뒤/);
    expect(KEEP_TEXT).toBe('세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다');
  });

  it('[BH-_shell-061] D-127 — 보수적 추정 때문에 입력 기준 25분보다 먼저 뜨면 ‘25분’ 대신 실제 입력 없는 분(내림, 최소 1분) · 보통은 목업 그대로', () => {
    const tail = '계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).';
    expect(warnText(WARN_MS)).toBe(`5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. ${tail}`);
    expect(warnText(WARN_MS + 70e3), '입력 기준 25분이 지났으면 목업 문구').toBe(`4분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. ${tail}`);
    // 남은 시간도 같은 만료 시각(입력 + 30분)에서 — 23분 59초 + 7분(올림) ≈ 30분(R32)
    expect(warnText(23 * 60e3 + 59e3)).toBe(`7분 뒤 세션이 끝납니다 — 23분 동안 입력이 없었습니다. ${tail}`);
    expect(warnText(10e3)).toBe(`30분 뒤 세션이 끝납니다 — 1분 동안 입력이 없었습니다. ${tail}`);
  });

  it('[BH-_shell-061] 25분 전에는 아무것도 · 25분이면 알림 한 번(다시 재도 또 띄우지 않음) · 30분이면 만료', () => {
    const { w, log, at } = rig();
    at(WARN_MS - 1);
    w.tick();
    expect(log).toEqual([]);
    at(WARN_MS);
    w.tick();
    at(WARN_MS + 15e3);
    w.tick();
    expect(log).toEqual([`warn:${warnText(WARN_MS)}`]);
    at(IDLE_MS);
    w.tick();
    expect(log.at(-1)).toBe('expire');
    // 만료 뒤에는 입력 · 재기가 아무것도 하지 않는다
    w.input();
    w.tick();
    expect(log.filter((x) => x === 'expire')).toHaveLength(1);
    expect(log).not.toContain('drop');
  });

  it('[BH-_shell-061] 알림 중 입력([계속 쓰기] · 아무 입력) → 알림 닫고 ‘세션을 이어 갑니다’, 다시 25분을 센다', async () => {
    const { w, log, at } = rig();
    at(WARN_MS);
    w.tick();
    at(WARN_MS + 1000);
    w.input();
    await Promise.resolve();
    await Promise.resolve();
    expect(log.slice(1)).toEqual(['drop', `kept:${KEEP_TEXT}`]);
    // 두 번째 입력(같은 누름의 click 등)은 알림이 없으니 아무 말 없음
    w.input();
    expect(log).toHaveLength(3);
    at(WARN_MS + 1000 + WARN_MS - 1);
    w.tick();
    expect(log).toHaveLength(3);
    at(WARN_MS + 1000 + IDLE_MS);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[BH-_shell-061] 알림 전 입력은 조용히 센 시간만 되돌린다', () => {
    const { w, log, at } = rig();
    at(WARN_MS - 10);
    w.input();
    at(WARN_MS + 100);
    w.tick();
    expect(log).toEqual([]);
  });

  it('[BH-_shell-061] 만료 화면 주소 — 만료 순간의 경로 · 쿼리 · #을 그대로 복귀 주소로', () => {
    expect(expiredPath({ pathname: '/model', search: '?area=a1&focus=e-1', hash: '#rels' })).toBe(`/error?code=expired&from=${encodeURIComponent('/model?area=a1&focus=e-1#rels')}`);
    expect(expiredPath({ pathname: '/', search: '', hash: '' })).toBe(`/error?code=expired&from=${encodeURIComponent('/')}`);
  });
});
