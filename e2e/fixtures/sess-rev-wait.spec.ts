// 복원 뒤 API 회수 표 다시 읽기 대기(T-P6-G6R3 — scenario-db.ts waitSessRevResync)의 판정 — 가짜 확인기로 순서만 본다(실제 DB · API 없음).
// 실제 동작 회귀 시험: e2e/auth/sess-rev-restore.spec.ts(복원 직후 로그인 두 번째 요청 401 재현).
import { expect, test } from '@playwright/test';
import { waitSessRevResync, type SessRevProbe } from './scenario-db';

/** 부를 때마다 다음 값을 낸다(끝 값은 되풀이) */
function seq<T>(xs: T[]): () => T {
  let i = 0;
  return () => xs[Math.min(i++, xs.length - 1)];
}

test('[T-P6-G6R3] readyz 가 listening 이어도 복원된 DB 에 수신 연결이 붙기 전(복원 전 연결의 옛 상태)에는 끝나지 않는다', async () => {
  const n = seq([0, 0, 1, 1]);
  const s = seq(['listening', 'listening', 'reconnecting', 'listening']);
  const probe: SessRevProbe = { listeners: async () => n(), ready: async () => s() };
  const calls: string[] = [];
  const wrapped: SessRevProbe = {
    listeners: async (u, s, ms) => { const v = await probe.listeners(u, s, ms); calls.push(`n${v}`); return v; },
    ready: async (s, ms) => { const v = await probe.ready(s, ms); calls.push(String(v)); return v; },
  };
  expect(await waitSessRevResync('postgres://x/db', { probe: wrapped, pollMs: 1 })).toBe('synced');
  // 네 번째 확인에서야 끝난다 — 수신 연결(n1)을 본 뒤 읽은 readyz 가 listening
  expect(calls).toEqual(['n0', 'listening', 'n0', 'listening', 'n1', 'reconnecting', 'n1', 'listening']);
});

test('[T-P6-G6R3] API 가 떠 있지 않으면(연결 거부) 기다리지 않는다', async () => {
  const probe: SessRevProbe = { listeners: async () => 0, ready: async () => null };
  expect(await waitSessRevResync('postgres://x/db', { probe, pollMs: 1 })).toBe('no-api');
});

test('[T-P6-G6R3] pg_stat_activity 읽기 실패는 다시 확인하고, 상한을 넘으면 마지막 상태를 밝혀 던진다', async () => {
  const probe: SessRevProbe = { listeners: async () => { throw new Error('연결 거부'); }, ready: async () => 'listening' };
  await expect(waitSessRevResync('postgres://x/neodb_t', { probe, timeoutMs: 30, pollMs: 5 }))
    .rejects.toThrow(/30ms 안에 확인하지 못했습니다\(마지막: 복원된 DB 의 수신 연결 0개 · readyz sessRev=listening · pg_stat_activity 읽기 실패: 연결 거부\).*neodb_t/);
});

// TP6G6R3-01: 확인 하나가 응답하지 않아도 상한 안에 끝나야 한다(Playwright 훅 시간 초과보다 먼저 · 무엇을 기다렸는지 밝혀)
test('[T-P6-G6R3] pg_stat_activity 연결 · 질의가 응답하지 않으면 상한 안에 중단하고 그것을 기다렸다고 밝혀 던진다', async () => {
  test.setTimeout(5000);
  let sig: AbortSignal | undefined;
  const probe: SessRevProbe = {
    listeners: (_u: string, s?: AbortSignal) => { sig = s; return new Promise<number>(() => {}); },
    ready: async () => 'listening',
  };
  const t0 = Date.now();
  await expect(waitSessRevResync('postgres://x/neodb_t', { probe, timeoutMs: 100, pollMs: 5 }))
    .rejects.toThrow(/100ms 안에 확인하지 못했습니다\(기다리던 것: 복원된 DB 의 pg_stat_activity 수신 연결 읽기 — 응답 없음.*neodb_t/);
  expect(Date.now() - t0).toBeLessThan(1000);
  expect(sig?.aborted, '멈춘 DB 확인은 중단 신호를 받는다').toBe(true);
});

test('[T-P6-G6R3] /readyz 요청이 응답하지 않으면 상한 안에 중단하고 그것을 기다렸다고 밝혀 던진다', async () => {
  test.setTimeout(5000);
  let sig: AbortSignal | undefined;
  const probe: SessRevProbe = {
    listeners: async () => 1,
    ready: (s?: AbortSignal) => { sig = s; return new Promise<string | null>(() => {}); },
  };
  const t0 = Date.now();
  await expect(waitSessRevResync('postgres://x/db', { probe, timeoutMs: 100, pollMs: 5 }))
    .rejects.toThrow(/100ms 안에 확인하지 못했습니다\(기다리던 것: API \/readyz 응답 — 응답 없음/);
  expect(Date.now() - t0).toBeLessThan(1000);
  expect(sig?.aborted, '멈춘 HTTP 요청은 중단 신호를 받는다').toBe(true);
});

test('[T-P6-G6R3] 상한을 넘긴 뒤에 온 listening 은 성공이 아니다', async () => {
  test.setTimeout(5000);
  // 중단 신호를 무시하고 상한(30ms) 뒤에 listening 을 돌려주는 확인기
  const probe: SessRevProbe = { listeners: async () => 1, ready: () => new Promise((r) => setTimeout(() => r('listening'), 80)) };
  await expect(waitSessRevResync('postgres://x/db', { probe, timeoutMs: 30, pollMs: 5 })).rejects.toThrow(/30ms 안에 확인하지 못했습니다/);
});

test('[T-P6-G6R3] 수신 연결이 붙었어도 다시 읽기 중(reconnecting)이면 기다리다 상한에서 던진다', async () => {
  const probe: SessRevProbe = { listeners: async () => 1, ready: async () => 'reconnecting' };
  await expect(waitSessRevResync('postgres://x/db', { probe, timeoutMs: 20, pollMs: 5 })).rejects.toThrow(/수신 연결 1개 · readyz sessRev=reconnecting/);
});
