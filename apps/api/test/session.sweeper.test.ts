import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_SWEEP_MS, SessionSweeper } from '../src/auth/session.sweeper.js';

// T-P1-04 — 기한 지남 · 중지 훑기의 주기 실행(설계 §13.6 ‘기한 만료를 모든 프로세스에 전파’).
// 훑기 자체(SessionService.revokeExpired)의 DB 동작은 통합 시험(test/integration/auth.session.test.ts)이 확인한다.
describe('SessionSweeper — 주기 실행', () => {
  let calls: number;
  let fail: Error | null;
  let sweeper: SessionSweeper;
  beforeEach(() => {
    vi.useFakeTimers();
    calls = 0; fail = null;
    sweeper = new SessionSweeper({ revokeExpired: async () => { calls++; if (fail) throw fail; return calls === 1 ? ['kim'] : []; } });
  });
  afterEach(() => { sweeper.onApplicationShutdown(); vi.useRealTimers(); });

  it('[ARCH-13.6] 시작하면 정해진 간격마다 훑고, 멈추면 더 훑지 않는다', async () => {
    sweeper.onModuleInit();
    expect(calls).toBe(0);
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS - 1);
    expect(calls).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS * 2);
    expect(calls).toBe(3);
    sweeper.onModuleInit(); // 두 번 시작해도 타이머는 하나
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS);
    expect(calls).toBe(4);
    sweeper.onApplicationShutdown();
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS * 3);
    expect(calls).toBe(4);
  });

  it('[ARCH-13.6] 훑기가 실패해도(DB 끊김 등) 프로세스를 죽이지 않고 다음 주기에 다시 한다', async () => {
    sweeper.onModuleInit();
    fail = new Error('connection terminated');
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS);
    expect(calls).toBe(1);
    await expect(sweeper.tick()).resolves.toBe(0); // 오류는 밖으로 나가지 않는다
    fail = null;
    await vi.advanceTimersByTimeAsync(SESSION_SWEEP_MS);
    expect(calls).toBe(3);
  });

  it('[ARCH-13.6] 한 번 훑으면 회수한 사용자 수를 돌려준다', async () => {
    expect(await sweeper.tick()).toBe(1);
    expect(await sweeper.tick()).toBe(0);
  });
});
