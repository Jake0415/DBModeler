// BH-_shell-061 · TP4004-01 · 02 · 04 — 서버 세션 연장 확인 · 탭 사이 마지막 활동 공유 · 절전 복귀 첫 입력
import { describe, expect, it } from 'vitest';
import { IDLE_MS, KEEP_TEXT, PING_MS, WARN_MS, idleWatch, readShared, writeShared, type TouchResult } from '../src/shell/idleRules';

function rig(o: { shared?: { v: number } } = {}) {
  let t = 1_000_000;
  const log: string[] = [];
  const shared = o.shared ?? { v: 0 };
  const pend: Array<(r: TouchResult) => void> = [];
  const w = idleWatch({
    now: () => t,
    warn: () => log.push('warn'),
    dropWarn: () => log.push('drop'),
    kept: () => log.push(`kept:${KEEP_TEXT}`),
    expire: () => log.push('expire'),
    touch: () => {
      log.push('touch');
      return new Promise<TouchResult>((res) => pend.push(res));
    },
    readShared: () => shared.v,
    writeShared: (x) => (shared.v = x),
  });
  const answer = async (r: TouchResult) => {
    pend.shift()!(r);
    await Promise.resolve();
    await Promise.resolve();
  };
  return { w, log, shared, answer, pend, at: (ms: number) => (t = 1_000_000 + ms) };
}

describe('세션 만료 감시 — 서버 연장(TP4004-01)', () => {
  it('[BH-_shell-061] 알림 중 입력 → 서버 확인 요청, 성공한 뒤에만 알림을 닫고 ‘세션을 이어 갑니다’', async () => {
    const { w, log, at, answer } = rig();
    at(WARN_MS);
    w.tick();
    at(WARN_MS + 1000);
    w.input();
    expect(log).toEqual(['warn', 'touch']);
    // 확인 중 다른 입력은 요청을 겹치지 않는다
    w.input();
    expect(log.filter((x) => x === 'touch')).toHaveLength(1);
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
  });

  it('[BH-_shell-061] 서버가 세션이 끝났다고 답하면(401) 만료 화면 — 이어 간다는 안내 없음', async () => {
    const { w, log, at, answer } = rig();
    at(WARN_MS);
    w.tick();
    w.input();
    await answer('expired');
    expect(log).toEqual(['warn', 'touch', 'expire']);
    w.input();
    w.tick();
    expect(log.filter((x) => x === 'expire')).toHaveLength(1);
  });

  it('[BH-_shell-061] 확인 실패(네트워크 · 5xx) → 알림을 남기고 다음 입력에서 다시 확인', async () => {
    const { w, log, at, answer } = rig();
    at(WARN_MS);
    w.tick();
    w.input();
    await answer('fail');
    expect(log).toEqual(['warn', 'touch']);
    w.input();
    await answer('ok');
    expect(log).toEqual(['warn', 'touch', 'touch', 'drop', `kept:${KEEP_TEXT}`]);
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
    expect(log.at(-1)).toBe('expire');
  });
});

describe('세션 만료 감시 — 탭 사이 공유(TP4004-02)', () => {
  it('[BH-_shell-061] 입력은 공유 시각에 쓰고, 다른 탭이 쓴 최신 활동이 있으면 30분이 지나도 끝내지 않는다', () => {
    const shared = { v: 0 };
    const a = rig({ shared });
    const b = rig({ shared });
    a.at(1000);
    b.at(1000);
    a.w.input();
    expect(shared.v).toBe(1_001_000);
    // 다른 탭(b)은 입력이 없다 — 20분 뒤 a에서 입력
    a.at(20 * 60e3);
    a.w.input();
    b.at(IDLE_MS + 1000);
    b.w.tick();
    expect(b.log).toEqual([]);
    // 25분 알림도 공유 시각 기준 — a의 마지막 입력에서 25분
    b.at(20 * 60e3 + WARN_MS);
    b.w.tick();
    expect(b.log).toEqual(['warn']);
    b.at(20 * 60e3 + IDLE_MS);
    b.w.tick();
    expect(b.log).toEqual(['warn', 'expire']);
  });

  it('[BH-_shell-061] 알림 중에 다른 탭이 이어 가면 이 탭의 알림은 조용히 닫힌다(이어 간다는 안내는 그 탭에서)', () => {
    const shared = { v: 0 };
    const b = rig({ shared });
    b.at(WARN_MS);
    b.w.tick();
    shared.v = 1_000_000 + WARN_MS + 500; // 다른 탭의 입력
    b.at(WARN_MS + 600);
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
  function rig2(touched: { v: number }) {
    let t = 1_000_000;
    const log: string[] = [];
    const w = idleWatch({
      now: () => t,
      warn: () => log.push('warn'),
      dropWarn: () => log.push('drop'),
      kept: () => log.push('kept'),
      expire: () => log.push('expire'),
      touch: () => (log.push('touch'), Promise.resolve('ok' as const)),
      readShared: () => 0,
      writeShared: () => undefined,
      readTouched: () => touched.v,
      writeTouched: (x) => (touched.v = x),
    });
    return { w, log, at: (ms: number) => (t = 1_000_000 + ms) };
  }

  it('[BH-_shell-061] 다른 탭 · 모델 화면이 최근에 서버를 확인했으면 보내지 않고, 보낼 때는 그 시각을 공유한다', () => {
    const touched = { v: 0 };
    const { w, log, at } = rig2(touched);
    touched.v = 1_000_000 + PING_MS; // 다른 곳에서 확인
    at(PING_MS + 10);
    w.input();
    expect(log).toEqual([]);
    at(2 * PING_MS + 10);
    w.input();
    expect(log).toEqual(['touch']);
    expect(touched.v).toBe(1_000_000 + 2 * PING_MS + 10);
  });

  it('[BH-_shell-061] 지금보다 뒤의 공유 값(시계 어긋남)은 믿지 않는다 — 확인을 건너뛰거나 만료를 미루지 않음', () => {
    const touched = { v: 9e15 };
    const { w, log, at } = rig2(touched);
    at(PING_MS);
    w.input();
    expect(log).toEqual(['touch']);
    const shared = { v: 9e15 };
    const b = rig({ shared });
    b.at(IDLE_MS);
    b.w.tick();
    expect(b.log).toEqual(['expire']);
  });

  it('[F-393] 모델 화면 활동 요청 — 공유된 최근 확인이 간격 안이면 보내지 않고, 보낼 때 시각을 공유한다', async () => {
    const { createActivity, ACTIVITY_GAP } = await import('../src/pages/model/collab/activity');
    let now = 0;
    const box = { v: 0 };
    const calls: number[] = [];
    const a = createActivity({
      now: () => now,
      onDenied: () => undefined,
      touch: () => (calls.push(now), Promise.resolve({ ok: true as const, status: 200 })) as never,
      touched: { read: () => box.v, write: (t) => (box.v = t) },
    });
    box.v = ACTIVITY_GAP - 1000; // 셸이 방금 확인
    now = ACTIVITY_GAP + 10;
    a.poke();
    expect(calls).toEqual([]);
    now = 2 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toEqual([2 * ACTIVITY_GAP]);
    expect(box.v).toBe(2 * ACTIVITY_GAP);
    box.v = 9e15; // 미래 값은 무시
    now = 3 * ACTIVITY_GAP;
    a.poke();
    expect(calls).toHaveLength(2);
  });
});
