// 시나리오 DB 초기화 잠금 — 실제 Postgres 동작(TP113-06 · T-P1-13c)
// 이 worktree 의 Postgres(.env DATABASE_URL)에서 관리 DB(postgres) 세션 advisory lock 을 잡고 겨룬다.
// 실제 시나리오 DB 의 키는 건드리지 않는다 — 시험마다 새 이름(‘<DB>__locktest_<임의>’)의 키를 쓴다(병렬로 도는 chromium-db 파일과 섞이지 않게).
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { acquireDbLock, adminUrl, PARALLEL_RESET, type DbLock } from './db-lock';
import { databaseUrl, dbName } from './scenario-db';

const url = databaseUrl();
const testDb = () => `${dbName(url)}__locktest_${randomUUID().slice(0, 8)}`;
const held: DbLock[] = [];
const take = async (db: string, owner: string, waitMs = 1_000) => {
  const l = await acquireDbLock({ url, db, owner, waitMs, pollMs: 100 });
  held.push(l);
  return l;
};
test.afterEach(async () => {
  await Promise.allSettled(held.splice(0).map((l) => l.release()));
});

test('[TP113-06][T-P1-13c] 두 접속이 같은 DB를 동시에 잡으면 하나만 잡고, 다른 쪽은 정한 시간 재시도 뒤 ‘병렬 초기화 — 설정 확인’으로 실패', async () => {
  const db = testDb();
  const t0 = Date.now();
  const r = await Promise.allSettled([take(db, 'A', 800), take(db, 'B', 800)]);
  const ok = r.filter((x) => x.status === 'fulfilled');
  const bad = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
  expect(ok, '하나만 잡는다').toHaveLength(1);
  expect(bad).toHaveLength(1);
  const msg = String(bad[0].reason?.message);
  expect(msg).toContain(PARALLEL_RESET);
  expect(msg).toContain(db);
  // 쥔 쪽을 문구에 밝힌다(접속 pid · 이름)
  expect(msg).toMatch(/쥔 접속 pid \d+/);
  expect(Date.now() - t0, '정한 시간(0.8초)만큼 재시도한 뒤 실패').toBeGreaterThanOrEqual(750);
});

test('[TP113-06][T-P1-13c] 잠금을 쥔 접속이 강제로 끊기면(pg_terminate_backend — 작업자가 죽은 경우) 버려진 점유 처리 없이 바로 다시 잡힌다', async () => {
  const db = testDb();
  const holder = await take(db, '죽을 작업자');
  await expect(take(db, '기다리는 작업자', 300)).rejects.toThrow(PARALLEL_RESET);
  const admin = new pg.Client({ connectionString: adminUrl(url) });
  await admin.connect();
  try {
    const killed = (await admin.query<{ ok: boolean }>('SELECT pg_terminate_backend($1) AS ok', [holder.pid])).rows[0].ok;
    expect(killed).toBe(true);
  } finally {
    await admin.end();
  }
  const t0 = Date.now();
  const next = await take(db, '다음 작업자', 5_000);
  expect(next.pid).not.toBe(holder.pid);
  expect(Date.now() - t0, '바로 다시 잡힌다(접속이 끊기면 잠금이 풀린다)').toBeLessThan(2_000);
});

test('[TP113-06][T-P1-13c] 풀면 다음 작업자가 바로 잡고, 키는 DB 이름별이라 다른 DB의 잠금과 섞이지 않는다', async () => {
  const db = testDb();
  const other = testDb();
  const a = await take(db, 'A');
  const b = await take(other, '다른 worktree DB');
  expect(b.pid).not.toBe(a.pid);
  await a.release();
  const c = await take(db, 'C', 500);
  expect(c.db).toBe(db);
});
