import 'reflect-metadata';
import { setTimeout as delay } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb } from '@neodb/db';
import { apiError } from '@neodb/domain';
import { runWithDeadline } from '../../src/common/request-deadline.js';
import { PW, addUser, appUrl, interleave, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

describe('통합: 요청 마감과 PostgreSQL', () => {
  let pg: TestPg;
  let api: TestApi;
  let single: ReturnType<typeof createDb>;
  let cookie: string;
  const status = () => api.call('GET', '/api/v1/ops/status', { cookie });
  const unavailable = { code: 'SERVER_UNAVAILABLE', detail: { retryAfter: 30 } };
  beforeAll(async () => {
    pg = await startMigratedPg();
    single = createDb(appUrl(pg), 1);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'deadline', roles: ['admin'] });
    cookie = (await api.login('deadline', PW)).cookie!;
    expect(cookie).toBeTruthy();
  });
  afterAll(async () => {
    await api?.close();
    await single?.pool.end();
    await pg?.stop();
  });

  it('[TP6201-RR2-02] 요청 풀이 꽉 차면 연결 획득도 2초 안에 503, 늦게 연결돼도 트랜잭션을 시작하지 않는다', async () => {
    const held = await Promise.all(Array.from({ length: api.pool.options.max }, () => api.pool.connect()));
    const begin = api.interleave('before', /^begin/i, async () => {});
    try {
      const start = Date.now();
      const response = await status();
      expect(Date.now() - start).toBeLessThan(2_200);
      expect(response.status).toBe(503);
      expect.soft(response.body).toMatchObject(unavailable);
    } finally {
      for (const client of held) client.release();
      await delay(100);
      begin.off();
    }
    expect(begin.fired).toBe(false);
    expect(api.pool.waitingCount).toBe(0);
  });

  it('[TP6201-RR2-02] 유일한 연결에서 두 번째 문장이 막혀도 마감 뒤 pg_stat_activity에 질의가 남지 않는다', async () => {
    let pid: number | undefined;
    const start = Date.now();
    const work = runWithDeadline(single.db, start + 800, async (tx) => {
      pid = (await tx.execute(sql`select pg_backend_pid() as pid, pg_sleep(0.4)`)).rows[0]!.pid as number;
      await tx.execute(sql`select pg_sleep(3)`);
    });
    await expect.soft(work).rejects.toMatchObject({ status: 503, response: unavailable });
    expect(Date.now() - start).toBeLessThan(1_000);
    expect(pid).toBeTypeOf('number');
    await delay(80);
    const active = await pg.pool.query("select state from pg_stat_activity where pid = $1 and state = 'active'", [pid]);
    expect(active.rows).toEqual([]);
  });

  it('[TP6201-RR2-02] 같은 연결을 쓰는 다음 요청은 앞 마감이 지나도 끝나고, 앞 요청의 뒤 문장에는 남은 시간만 준다', async () => {
    const settings = sql`select pg_backend_pid() pid,
      (select setting::int from pg_settings where name = 'statement_timeout') st,
      (select setting::int from pg_settings where name = 'transaction_timeout') tt`;
    const [first, later] = await runWithDeadline(single.db, Date.now() + 700, async (tx) => {
      const a = await tx.execute(settings);
      await tx.execute(sql`select pg_sleep(0.25)`);
      return [a.rows[0]!, (await tx.execute(settings)).rows[0]!] as const;
    });
    const second = await runWithDeadline(single.db, Date.now() + 1_500, async (tx) => {
      await tx.execute(sql`select pg_sleep(0.75)`);
      return (await tx.execute(settings)).rows[0]!;
    });
    expect(second.pid).toBe(first.pid);
    expect.soft(first.tt).toBeGreaterThan(0);
    expect.soft(first.tt).toBeLessThanOrEqual(700);
    expect(later.tt).toBe(first.tt);
    expect(later.st).toBeGreaterThan(0);
    expect(later.st).toBeLessThan(Number(first.st) - 200);
  });

  it('[TP6201-RR2-02] JS 타이머가 돌기 전에 남은 시간이 0이면 다음 질의를 보내지 않고 503을 낸다', async () => {
    const end = Date.now() + 2_000;
    const hook = interleave(single.pool, 'before', /select 42/, async () => {});
    try {
      const work = runWithDeadline(single.db, end, async (tx) => {
        await tx.execute(sql`select 1`);
        vi.spyOn(Date, 'now').mockReturnValue(end);
        await tx.execute(sql`select 42`);
      });
      await expect(work).rejects.toMatchObject({ status: 503, response: unavailable });
      expect(hook.fired).toBe(false);
    } finally {
      vi.restoreAllMocks();
      hook.off();
    }
  });

  it.each([['statement_timeout', '57014'], ['transaction_timeout', '25P04']] as const)(
    '[TP6201-RR2-03] 가드의 세션 조회 중 %s가 JS보다 먼저 나면 503과 재시도 시간을 준다(%s)', async (setting, code) => {
      const lock = await pg.owner.pool.connect();
      let client: PoolClient;
      api.pool.once('acquire', (c) => { client = c; });
      const hook = api.interleave('before', /from "iam"\."sessions"/i, async () => {
        // 이미 작동 중인 트랜잭션 타이머를 끈 뒤 짧은 시험 기한으로 다시 시작한다.
        if (setting === 'transaction_timeout') await client.query('set local transaction_timeout = 0');
        await client.query(`set local ${setting} = 100`);
      });
      try {
        await lock.query('begin');
        await lock.query('lock table iam.sessions in access exclusive mode');
        const start = Date.now();
        const r = await status();
        expect(hook.fired).toBe(true);
        expect(Date.now() - start).toBeLessThan(1_500);
        expect.soft(r.status).toBe(503);
        expect.soft(r.body).toMatchObject(unavailable);
        expect.soft(r.headers['retry-after']).toBe('30');
      } finally {
        hook.off();
        await lock.query('rollback');
        lock.release();
      }
      // 같은 DB에서 서버가 보내는 SQLSTATE를 직접 확인한다.
      const probe = await pg.pool.connect();
      try {
        await probe.query('begin');
        await probe.query(`set local ${setting} = 100`);
        await expect(probe.query('select pg_sleep(1)')).rejects.toMatchObject({ code });
      } finally {
        probe.release(true);
      }
    });

  it('[TP6201-RR2-03] 문장 사이에 연결이 종료되는 유휴 기한(25P03)도 503으로 변환한다', async () => {
    const errors: string[] = [];
    single.pool.once('acquire', (c) => c.once('error', (e: Error & { code?: string }) => errors.push(e.code!)));
    const work = runWithDeadline(single.db, Date.now() + 1_500, async (tx) => {
      await tx.execute(sql`set local idle_in_transaction_session_timeout = 100`);
      await delay(300);
      await tx.execute(sql`select 1`);
    });
    await expect(work).rejects.toMatchObject({ status: 503, response: unavailable });
    expect(errors).toEqual(['25P03']);
  });

  it('[TP6201-RR2-03] 만료 세션은 이미 읽은 정책 일수를 쓰고 정책을 다시 조회하지 않는다', async () => {
    await pg.owner.pool.query('insert into iam.auth_policy (id, pw_days) values (1, 45) on conflict (id) do update set pw_days = 45');
    await pg.owner.pool.query("update iam.sessions set pw_change_only = true where user_id = 'deadline'");
    const { hits, result } = await api.dbHits(status);
    expect(result.status).toBe(403);
    expect(result.body).toEqual(apiError('SESSION_PASSWORD_EXPIRED', { days: 45 }));
    expect(hits).toBe(1);
  });
});
