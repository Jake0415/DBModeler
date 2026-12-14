// BH-_shell-061 · T-P4-304 — 세션 남은 시간 값(계약 SessionTiming — /auth/me의 session.idleMin · warnMin, 302가 싣는다)을 따른다.
// 값이 없거나 틀리면 지금 기본값(30분 · 5분 전). 문구는 @neodb/domain sessionWarnText · sessionKeepText와 같다.
import { describe, expect, it } from 'vitest';
import { sessionKeepText, sessionWarnText } from '@neodb/domain';
import { DEFAULT_TIMING, IDLE_MS, KEEP_TEXT, WARN_MS, idleWatch, keepText, timingOf, warnText, type IdleTiming } from '../src/shell/idleRules';

function rig(timing: IdleTiming) {
  let t = 1_000_000;
  const log: string[] = [];
  const w = idleWatch({
    now: () => t,
    warn: (x) => log.push(`warn:${x}`),
    dropWarn: () => log.push('drop'),
    kept: () => log.push('kept'),
    expire: () => log.push('expire'),
    touch: () => Promise.resolve('ok' as const),
    readShared: () => 0,
    writeShared: () => undefined,
    readTouched: () => t,
    timing: () => timing,
  });
  return { w, log, at: (ms: number) => (t = 1_000_000 + ms) };
}

describe('세션 남은 시간 값(BH-_shell-061 · T-P4-304)', () => {
  it('[BH-_shell-061] 기본값은 지금과 같다 — 30분 · 25분 알림 · 문구는 domain 함수와 같다', () => {
    expect(DEFAULT_TIMING).toEqual({ idleMs: IDLE_MS, warnMs: WARN_MS });
    expect(timingOf(undefined)).toEqual(DEFAULT_TIMING);
    expect(warnText(WARN_MS)).toBe(sessionWarnText(5, 25));
    expect(KEEP_TEXT).toBe(sessionKeepText(25));
    expect(keepText(DEFAULT_TIMING)).toBe(KEEP_TEXT);
  });

  it('[BH-_shell-061] 서버 값(idleMin 60 · warnMin 10) — 50분에 ‘10분 뒤 … 50분 동안 입력이 없었습니다’, 60분에 만료', () => {
    const t = timingOf({ idleMin: 60, warnMin: 10, absoluteExpiresAt: '2026-12-14T00:00:00Z' });
    expect(t).toEqual({ idleMs: 60 * 60e3, warnMs: 50 * 60e3 });
    expect(warnText(50 * 60e3, t)).toBe('10분 뒤 세션이 끝납니다 — 50분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).');
    expect(keepText(t)).toBe('세션을 이어 갑니다 — 다시 50분 동안 입력이 없으면 알립니다');
    const { w, log, at } = rig(t);
    at(WARN_MS);
    w.tick();
    at(IDLE_MS);
    w.tick();
    expect(log, '기본 25 · 30분에는 아무것도 하지 않는다').toEqual([]);
    at(50 * 60e3);
    w.tick();
    expect(log).toEqual([`warn:${warnText(50 * 60e3, t)}`]);
    at(60 * 60e3);
    w.tick();
    expect(log.at(-1)).toBe('expire');
  });

  it('[BH-_shell-061] 틀린 값(범위 밖 · 알림이 만료보다 늦음 · 숫자 아님)은 기본값', () => {
    for (const bad of [null, {}, { idleMin: 4, warnMin: 1 }, { idleMin: 30, warnMin: 30 }, { idleMin: 30, warnMin: 31 }, { idleMin: '30', warnMin: 5 }, { idleMin: 30.5, warnMin: 5 }, { idleMin: 481, warnMin: 5 }, { idleMin: 30, warnMin: 0 }])
      expect(timingOf(bad), JSON.stringify(bad)).toEqual(DEFAULT_TIMING);
  });
});
