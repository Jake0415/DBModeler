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
    listeners: async (u) => { const v = await probe.listeners(u); calls.push(`n${v}`); return v; },
    ready: async () => { const v = await probe.ready(); calls.push(String(v)); return v; },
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

test('[T-P6-G6R3] 수신 연결이 붙었어도 다시 읽기 중(reconnecting)이면 기다리다 상한에서 던진다', async () => {
  const probe: SessRevProbe = { listeners: async () => 1, ready: async () => 'reconnecting' };
  await expect(waitSessRevResync('postgres://x/db', { probe, timeoutMs: 20, pollMs: 5 })).rejects.toThrow(/수신 연결 1개 · readyz sessRev=reconnecting/);
});
