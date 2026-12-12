// BH-_shell-061 · TP4004-01 · 02 · 04 · R2 — 서버 세션 연장 확인 · 탭 사이 마지막 활동 공유 · 절전 복귀 첫 입력 · 세션 표지
import { describe, expect, it } from 'vitest';
import {
  IDLE_MS,
  KEEP_TEXT,
  PING_MS,
  RETRY_MS,
  SEEN_LAG_MS,
  SESSION_KEY,
  SHARED_KEY,
  TICK_MS,
  TOUCH_KEY,
  WARN_MS,
  endSession,
  idleWatch,
  readSession,
  readShared,
  startSession,
  writeShared,
  type TouchResult,
} from '../src/shell/idleRules';

const T0 = 1_000_000;
function rig(o: { shared?: { v: number }; touched?: { v: number } } = {}) {
  let t = T0;
  const log: string[] = [];
  const shared = o.shared ?? { v: 0 };
  const touched = o.touched ?? { v: 0 };
  const pend: Array<(r: TouchResult) => void> = [];
  const w = idleWatch({
    now: () => t,
    warn: () => log.push('warn'),
    dropWarn: () => log.push('drop'),
    kept: () => log.push(`kept:${KEEP_TEXT}`),
    expire: (why) => log.push(why === 'server' ? 'expire:server' : 'expire'),
    touch: () => {
      log.push('touch');
      return new Promise<TouchResult>((res) => pend.push(res));
    },
    readShared: () => shared.v,
    writeShared: (x) => (shared.v = x),
    readTouched: () => touched.v,
    writeTouched: (x) => (touched.v = x),
  });
  const answer = async (r: TouchResult) => {
    pend.shift()!(r);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { w, log, shared, touched, answer, pend, at: (ms: number) => (t = T0 + ms) };
}
/** 서버가 확인했을 가장 이른 시각에서 25분 — 화면을 연 직후(입력 없음)는 연 시각 − SEEN_LAG_MS */
const WARN_AT = WARN_MS - SEEN_LAG_MS;

describe('세션 만료 감시 — 서버 연장(TP4004-01)', () => {
  it('[BH-_shell-061] 알림 중 입력 → 서버 확인 요청, 성공한 뒤에만 알림을 닫고 ‘세션을 이어 갑니다’', async () => {
    const { w, log, at, answer } = rig();
    at(WARN_AT);
    w.tick();
    at(WARN_AT + 1000);
    w.input();
    expect(log).toEqual(['warn', 'touch']);
    // 확인 중 다른 입력은 요청을 겹치지 않는다
    w.input();
    expect(log.filter((x) => x === 'touch')).toHaveLength(1);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
  });

  it('[BH-_shell-061] 서버가 세션이 끝났다고 답하면(401) 만료 화면 — 이어 간다는 안내 없음 · 서버가 끝낸 것으로 알린다(추가 로그아웃 없음 — R1)', async () => {
    const { w, log, at, answer } = rig();
    at(WARN_AT);
    w.tick();
    w.input();
    await answer('expired');
    expect(log).toEqual(['warn', 'touch', 'expire:server']);
    w.input();
    w.tick();
    expect(log.filter((x) => x.startsWith('expire'))).toHaveLength(1);
  });

  it('[BH-_shell-061] 확인 실패(네트워크 · 5xx) → 활동 · 확인 시각을 갱신하지 않는다 — 다음 재기에도 알림이 남고, 다음 입력에서 곧바로 다시 확인', async () => {
    const { w, log, at, answer, shared, touched } = rig();
    at(WARN_AT);
    w.tick();
    const sharedBefore = shared.v;
    at(WARN_AT + 1000);
    w.input();
    await answer('fail');
    expect(log).toEqual(['warn', 'touch']);
    // 실패한 입력은 활동이 아니다 — 공유 활동 · 공유 확인 시각 그대로
    expect(shared.v).toBe(sharedBefore);
    expect(touched.v).toBe(0);
    // 타이머가 돌아도 알림을 닫지 않는다
    at(WARN_AT + 1000 + TICK_MS);
    w.tick();
    at(WARN_AT + 1000 + 2 * TICK_MS);
    w.tick();
    expect(log).toEqual(['warn', 'touch']);
    // 재시도는 막히지 않는다(알림 중에는 기다리지 않음)
    w.input();
    expect(log).toEqual(['warn', 'touch', 'touch']);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
    expect(touched.v).toBe(T0 + WARN_AT + 1000 + 2 * TICK_MS);
    expect(shared.v).toBe(T0 + WARN_AT + 1000 + 2 * TICK_MS);
  });

  it('[BH-_shell-061] 알림 전 확인이 실패해도 공유 확인 시각을 쓰지 않고, RETRY_MS 뒤 입력에서 다시 보낸다', async () => {
    const { w, log, at, answer, touched } = rig();
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    await answer('fail');
    expect(touched.v).toBe(0);
    at(PING_MS + RETRY_MS - 1);
    w.input();
    expect(log).toEqual(['touch']);
    at(PING_MS + RETRY_MS);
    w.input();
    expect(log).toEqual(['touch', 'touch']);
    await answer('ok');
    expect(touched.v).toBe(T0 + PING_MS + RETRY_MS);
  });

  it('[BH-_shell-061] 알림 전 입력도 PING_MS마다 한 번 서버 활동을 갱신한다(조용히)', async () => {
    const { w, log, at, answer } = rig();
    at(PING_MS - 1);
    w.input();
    expect(log).toEqual([]);
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    await answer('ok');
    at(PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch']);
    at(2 * PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch', 'touch']);
    await answer('expired');
    expect(log.at(-1)).toBe('expire:server');
  });

  /**
   * 서버 모의(apps/api session.service resolve 그대로): lastSeen에서 30분이 넘으면 401, 60초가 넘었을 때만 lastSeen을 다시 쓴다.
   * 어떤 입력 순서에서도 ① 서버 만료가 화면이 안내한 시각보다 먼저 오지 않고 ② 안내한 시각 직전의 [계속 쓰기]가 실제로 서버 세션을 잇는다.
   */
  it('[BH-_shell-061] 서버 모의 — 화면이 안내한 만료 시각 안에 [계속 쓰기]하면 서버 세션이 실제로 이어진다(서버 만료가 안내보다 먼저 오지 않음)', async () => {
    const schedules: Array<{ seen: number; inputs: number[] }> = [
      { seen: -59e3, inputs: [] }, // 화면을 연 요청이 lastSeen을 다시 쓰지 않았다(바로 앞 요청이 59초 전)
      { seen: -59e3, inputs: Array.from({ length: 12 }, (_, i) => (i + 1) * 37e3) }, // 37초마다 입력하다 멈춤
      { seen: 0, inputs: [PING_MS - 1, PING_MS + 59e3, 2 * PING_MS + 50e3, 3 * PING_MS + 70e3] },
      { seen: -30e3, inputs: [61e3, 125e3, 179e3, 241e3, 299e3] },
    ];
    for (const sc of schedules) {
      let t = 0;
      let lastSeen = sc.seen;
      const server = (): TouchResult => {
        if (t - lastSeen > IDLE_MS) return 'expired';
        if (t - lastSeen > 60e3) lastSeen = t;
        return 'ok';
      };
      const log: string[] = [];
      let warnText = '';
      let warnedAt = -1;
      const w = idleWatch({
        now: () => t,
        warn: (x) => {
          warnText = x;
          warnedAt = t;
          log.push('warn');
        },
        dropWarn: () => log.push('drop'),
        kept: () => log.push('kept'),
        expire: (why) => log.push(`expire:${why}`),
        touch: () => Promise.resolve(server()),
        readShared: () => 0,
        writeShared: () => undefined,
      });
      const flush = async () => {
        for (let i = 0; i < 4; i++) await Promise.resolve();
      };
      const inputs = [...sc.inputs];
      while (warnedAt < 0 && t < 2 * IDLE_MS) {
        t += 1000;
        if (inputs[0] !== undefined && t >= inputs[0]) {
          inputs.shift();
          w.input();
          await flush();
        }
        if (t % TICK_MS === 0) w.tick();
      }
      expect(warnedAt, `알림이 떠야 한다(${sc.inputs.length}회 입력)`).toBeGreaterThan(0);
      expect(warnText).toMatch(/^5분 뒤/);
      // 화면이 약속한 최소 남은 시간 — 알림 뒤 (30 − 25)분에서 재기 한 번(알림은 재기 때 뜬다)을 뺀 만큼
      const keepAt = warnedAt + (IDLE_MS - WARN_MS) - TICK_MS;
      // ① 서버 만료(lastSeen + 30분 초과)가 그 약속보다 먼저 오지 않는다
      expect(lastSeen + IDLE_MS, '서버 만료가 안내보다 먼저 오지 않음').toBeGreaterThanOrEqual(keepAt);
      // ② 그 시각까지 입력 없이 재다가 [계속 쓰기] — 화면은 끝내지 않았고, 서버 세션이 실제로 이어진다
      while (t + TICK_MS <= keepAt) {
        t += TICK_MS;
        w.tick();
      }
      t = keepAt;
      expect(log.some((x) => x.startsWith('expire'))).toBe(false);
      w.input();
      await flush();
      expect(log.slice(-2), '안내한 시간 안의 [계속 쓰기]는 서버 세션을 잇는다').toEqual(['drop', 'kept']);
      expect(lastSeen).toBe(keepAt);
    }
  });
});

describe('세션 만료 감시 — 탭 사이 공유(TP4004-02)', () => {
  it('[BH-_shell-061] 입력은 공유 시각에 쓰고, 다른 탭이 쓴 최신 활동이 있으면 30분이 지나도 끝내지 않는다', async () => {
    const shared = { v: 0 };
    const touched = { v: 0 };
    const a = rig({ shared, touched });
    const b = rig({ shared, touched });
    a.at(1000);
    b.at(1000);
    a.w.input();
    expect(shared.v).toBe(T0 + 1000);
    // 다른 탭(b)은 입력이 없다 — 20분 뒤 a에서 입력(서버 확인 성공)
    a.at(20 * 60e3);
    a.w.input();
    await a.answer('ok');
    expect(touched.v).toBe(T0 + 20 * 60e3);
    b.at(IDLE_MS + 1000);
    b.w.tick();
    expect(b.log).toEqual([]);
    // 25분 알림도 공유 시각 기준 — 서버가 a의 확인을 받았을 가장 이른 시각에서 25분
    b.at(20 * 60e3 + WARN_AT - 1);
    b.w.tick();
    expect(b.log).toEqual([]);
    b.at(20 * 60e3 + WARN_AT);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    b.at(20 * 60e3 + IDLE_MS - SEEN_LAG_MS);
    b.w.tick();
    expect(b.log).toEqual(['warn', 'expire']);
  });

  it('[BH-_shell-061] 알림 중에 다른 탭이 이어 가면(활동 + 서버 확인) 이 탭의 알림은 조용히 닫힌다(이어 간다는 안내는 그 탭에서)', () => {
    const shared = { v: 0 };
    const touched = { v: 0 };
    const b = rig({ shared, touched });
    b.at(WARN_AT);
    b.w.tick();
    // 다른 탭의 입력만으로는(서버 확인 전) 닫지 않는다
    shared.v = T0 + WARN_AT + 500;
    b.at(WARN_AT + 600);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    touched.v = T0 + WARN_AT + 550; // 그 탭의 서버 확인 성공
    b.at(WARN_AT + 700);
    b.w.tick();
    expect(b.log).toEqual(['warn', 'drop']);
  });

  it('[BH-_shell-061] 공유 저장소 — 키 하나에 시각, 못 읽으면 0 · 쓰기 실패는 삼킨다', () => {
    const m = new Map<string, string>();
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(readShared(st)).toBe(0);
    writeShared(st, 12345);
    expect(readShared(st)).toBe(12345);
    m.set([...m.keys()][0]!, 'x');
    expect(readShared(st)).toBe(0);
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(readShared(bad)).toBe(0);
    expect(() => writeShared(bad, 1)).not.toThrow();
  });

  it('[BH-_shell-061] 세션 표지(R2) — 로그인하면 새 표지 · 지난 세션의 공유 시각을 비우고, 로그아웃하면 모두 지운다 · 저장소 오류는 삼킨다', () => {
    const m = new Map<string, string>([
      [SHARED_KEY, '5'],
      [TOUCH_KEY, '6'],
    ]);
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    startSession(st, 's1');
    expect(readSession(st)).toBe('s1');
    expect(m.get(SESSION_KEY)).toBe('s1');
    expect(m.has(SHARED_KEY) || m.has(TOUCH_KEY)).toBe(false);
    startSession(st);
    expect(readSession(st)).not.toBe('s1');
    expect(readSession(st)).not.toBe('');
    m.set(SHARED_KEY, '7');
    endSession(st);
    expect(readSession(st)).toBe('');
    expect([...m.keys()]).toEqual([]);
    const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('denied'); } };
    expect(readSession(bad)).toBe('');
    expect(() => startSession(bad)).not.toThrow();
    expect(() => endSession(bad)).not.toThrow();
  });
});

describe('세션 만료 감시 — 절전 복귀(TP4004-04)', () => {
  it('[BH-_shell-061] 30분 넘게 멈췄다 돌아온 첫 입력은 시각을 덮지 않고 만료로 간다', () => {
    const { w, log, at } = rig();
    at(IDLE_MS + 5 * 60e3);
    w.input();
    expect(log).toEqual(['expire']);
  });
});

describe('세션 만료 감시 — 서버 확인 시각 공유(F-393과 겹치지 않음)', () => {
  function rig2(touched: { v: number }, result: () => Promise<TouchResult> = () => Promise.resolve('ok')) {
    let t = T0;
    const log: string[] = [];
    const w = idleWatch({
      now: () => t,
      warn: () => log.push('warn'),
      dropWarn: () => log.push('drop'),
      kept: () => log.push('kept'),
      expire: () => log.push('expire'),
      touch: () => (log.push('touch'), result()),
      readShared: () => 0,
      writeShared: () => undefined,
      readTouched: () => touched.v,
      writeTouched: (x) => (touched.v = x),
    });
    return { w, log, at: (ms: number) => (t = T0 + ms) };
  }
  const flush = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('[BH-_shell-061] 다른 탭 · 모델 화면이 최근에 서버를 확인했으면 보내지 않고, 성공하면 보낸 시각을 공유한다', async () => {
    const touched = { v: 0 };
    const { w, log, at } = rig2(touched);
    touched.v = T0 + PING_MS; // 다른 곳에서 확인
    at(PING_MS + 10);
    w.input();
    expect(log).toEqual([]);
    at(2 * PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch']);
    await flush();
    expect(touched.v).toBe(T0 + 2 * PING_MS + 10);
  });

  it('[BH-_shell-061] 지금보다 뒤의 공유 값(시계 어긋남)은 믿지 않는다 — 확인을 건너뛰거나 만료를 미루지 않음', () => {
    const touched = { v: 9e15 };
    const { w, log, at } = rig2(touched);
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    const shared = { v: 9e15 };
    const b = rig({ shared, touched: { v: 9e15 } });
    b.at(IDLE_MS);
    b.w.tick();
    expect(b.log).toEqual(['expire']);
  });

  it('[F-393] 모델 화면 활동 요청 — 공유된 최근 확인이 간격 안이면 보내지 않고, 성공했을 때만 보낸 시각을 공유한다', async () => {
    const { createActivity, ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    let now = 0;
    const box = { v: 0 };
    const calls: number[] = [];
    let next: () => Promise<unknown> = () => Promise.resolve({ ok: true as const, status: 200 });
    const a = createActivity({
      now: () => now,
      onDenied: () => undefined,
      touch: () => (calls.push(now), next()) as never,
      touched: { read: () => box.v, write: (t) => (box.v = t) },
    });
    box.v = ACTIVITY_GAP - 1000; // 셸이 방금 확인
    now = ACTIVITY_GAP + 10;
    a.poke();
    expect(calls).toEqual([]);
    now = 2 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toEqual([2 * ACTIVITY_GAP]);
    await flush();
    expect(box.v).toBe(2 * ACTIVITY_GAP);
    box.v = 9e15; // 미래 값은 무시
    now = 3 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toHaveLength(2);
    await flush();
    // 실패(5xx · 네트워크)는 공유 확인 시각을 쓰지 않는다 — 셸의 재확인을 막지 않게
    box.v = 0;
    next = () => Promise.resolve({ ok: false as const, status: 503, error: { code: 'X' } });
    now = 4 * ACTIVITY_GAP;
    a.poke();
    await flush();
    expect(box.v).toBe(0);
    next = () => Promise.reject(new Error('net'));
    now = 5 * ACTIVITY_GAP;
    a.poke();
    await flush();
    expect(calls).toHaveLength(4);
    expect(box.v).toBe(0);
  });
});
