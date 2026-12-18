// 통합(T4) — T-P6-201 SC-OPS worker: 운영 쓰기 역할(neodb_ops_worker)로 점검 저장 · 알림 전이(§8.7 · T-07) · 정기 작업 기록(T-09) · 보존(1년) · 알림 전달 처리기.
// 운영 역할은 NOLOGIN(0048 · initdb) — 시험은 컨테이너 슈퍼유저로 붙어 연결 옵션 -c role=neodb_ops_worker로 역할을 바꾼다(ALTER ROLE … LOGIN 하지 않음 — 조정자 지시).
// 그 역할의 권한만으로 도는지(앱 · iam · 감사 표 쓰기 거부 포함)를 같이 본다. 알림 outbox(topic ops.alert)는 계약 T-P6-103 전이라 쓰지 않는다(켜는 자리 — 시험이 꺼짐을 확인).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { createDb, type Db } from '@neodb/db';
import { evaluateChecks, type OpsMeasures } from '../../src/ops/checks.js';
import { applyCheckResult, opsAlertTopicReady } from '../../src/ops/alerts.js';
import { createJobRunRecorder, reconcileJobRuns, withJobRuns } from '../../src/ops/job-runs.js';
import { measureOps } from '../../src/ops/measure.js';
import { createOpsDb, createOpsMeasureDb, opsDbConfig, runOpsCheck, runOpsRetention } from '../../src/ops/ops-jobs.js';
import { dispatchOutbox } from '../../src/jobs/outbox.js';
import { createOpsAlertHandler } from '../../src/ops/notify.js';
import { defineJob } from '../../src/jobs/registry.js';
import { INITDB_SQL, startRolePg, type RolePg } from '../../../api/test/integration/pg.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
let ops: { db: Db; end: () => Promise<void> };
const sql = (q: string, p: unknown[] = []) => owner.pool.query(q, p);
const T0 = new Date('2026-12-18T00:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const GB = 1024 ** 3;

const measures = (now: Date, pct: number): OpsMeasures => ({
  now,
  host: { at: now.toISOString(), disks: { data: { usedBytes: pct * GB, totalBytes: 100 * GB } }, ntpSynced: true, services: {} },
  db: { connUsed: 5, connMax: 100, sizeBytes: GB, driftMs: 10 },
  queue: { wait: 0, run: 0, fail24: 0 },
  backup: { lastTryAt: now.toISOString(), lastTryOk: true, lastTryError: null, lastOkAt: now.toISOString(), lastOkKind: 'diff', walLastAt: now.toISOString(), restoreTestAt: null, recoverPoint: null },
  jobs: {}, cert: null, version: null, restarts: {},
});
const run = (now: Date, pct: number) => runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, now: () => now, measure: async () => measures(now, pct) });
const alerts = async (key: string) => (await sql(`select id, level, state, count, rev, to_roles, ok_streak, resolved_at is not null as resolved from ops.alerts where key = $1 order by opened_at`, [key])).rows;

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 4);
  ops = createOpsDb({ url: rpg.superUri(), role: 'neodb_ops_worker' }, 2);
  for (const [id, role] of [['tadm', 'admin'], ['town', 'owner'], ['tmod', 'modeler']]) {
    await sql('insert into iam.users (id, name, mail) values ($1, $2, $3)', [id, `시험 ${id}`, `${id}@neodb.test`]);
    await sql('insert into iam.user_roles (user_id, role) values ($1, $2)', [id, role]);
  }
}, 300_000);
afterAll(async () => {
  await Promise.all([owner?.pool.end(), app?.pool.end(), ops?.end()]);
  await rpg?.container.stop();
});

describe('[T-P6-201] 운영 쓰기 역할 · 알림 전이', () => {
  it('[0048 · T-14] 운영 연결은 neodb_ops_worker 권한으로만 — ops 쓰기 됨, iam · 감사 쓰기 · 앱 표 읽기 거부', async () => {
    expect((await ops.db.execute(`select current_user as u` as never)).rows[0]).toEqual({ u: 'neodb_ops_worker' });
    // drizzle는 ‘Failed query’로 감싼다 — 원인(cause)이 권한 거부인지 본다
    const denied = async (q: string) => {
      const e = (await ops.db.execute(q as never).then(() => null, (x: unknown) => x)) as { message?: string; cause?: { message?: string } } | null;
      expect(e, q).not.toBeNull();
      expect(String(e!.cause?.message ?? e!.message), q).toMatch(/permission denied/);
    };
    await denied(`select 1 from iam.users limit 1`);
    await denied(`insert into audit.events (act) values ('x')`);
    await denied(`insert into ops.backup_runs (id, kind, started_at, result) values ('x', 'full', now(), 'running')`);
    // T-P6-103 합침 — 토픽 ops.alert가 켜졌다(운영 역할이 outbox에 넣는다)
    expect(opsAlertTopicReady()).toBe(true);
  });

  it('[§8.10 T-07] 저장 공간 82% 2회 → 열림 1(받는 사람 Admin · 기관 담당자) → 24시간 재통지 1(5분마다 중복 없음) → ok 3회 해결 1 → 다시 2회에 새 발생', async () => {
    expect((await run(at(0), 82)).events).toBe(0);
    expect((await sql(`select fail_streak from ops.checks where key = 'disk.data'`)).rows[0].fail_streak).toBe(1);
    expect((await run(at(5), 82)).events).toBe(1);
    let a = await alerts('disk.data');
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ level: 'fail', state: 'open', count: 1, rev: 1, to_roles: ['admin', 'owner'] });
    let events = 0;
    for (let m = 10; m <= 24 * 60; m += 60) events += (await run(at(m), 82)).events;
    expect(events).toBe(0);
    expect((await run(at(24 * 60 + 5), 82)).events).toBe(1); // 재통지
    a = await alerts('disk.data');
    expect(a[0]).toMatchObject({ rev: 2, state: 'open' });
    for (const m of [10, 15]) expect((await run(at(24 * 60 + m), 40)).events).toBe(0);
    expect((await run(at(24 * 60 + 20), 40)).events).toBe(1); // 해결
    expect((await alerts('disk.data'))[0]).toMatchObject({ state: 'resolved', resolved: true, rev: 3 });
    await run(at(24 * 60 + 25), 85);
    await run(at(24 * 60 + 30), 85);
    a = await alerts('disk.data');
    expect(a.map((x) => x.state)).toEqual(['resolved', 'open']);
    expect(a[1].id).not.toBe(a[0].id);
  });

  it('[§8.6] api가 연 ‘점검 멈춤’ 알림은 점검이 다시 돌아 ok 3회면 해결된다', async () => {
    const { rows } = await app.pool.query(`select alert_id, opened from ops.open_checks_stale('fail', '40분 동안 상태 확인이 돌지 않았습니다.', array['admin'])`);
    expect(rows[0].opened).toBe(true);
    for (const m of [0, 5, 10]) await run(at(3000 + m), 40);
    expect((await alerts('checks.stale'))[0]).toMatchObject({ state: 'resolved' });
  });

  it('실제 측정(호스트 요약 · 인증서 없음) — DB 연결 · 시각 저장, 작업 대기열은 pgboss 없으면 읽기 실패 표시, 호스트 값은 쓰지 않음', async () => {
    const r = await runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, hostSummaryPath: null, tlsUrl: null });
    expect(r).toMatchObject({ skipped: false, failed: 0 });
    const rows = Object.fromEntries((await sql(`select key, level, value from ops.checks`)).rows.map((x) => [x.key, x]));
    expect(rows['db.conn'].value).toMatchObject({ used: expect.any(Number), max: expect.any(Number) });
    expect(rows.clock.value).toMatchObject({ driftMs: expect.any(Number), ntpSynced: null });
    expect(rows.queue).toMatchObject({ level: 'unk', value: { readFailed: true } });
    expect(rows.restart.value).toMatchObject({ services: { 'neodb-api-1': { restarts1h: 0 } } });
  });
});

describe('[T-P6-201] 정기 작업 기록 · 보존 · 알림 전달', () => {
  const prepareQueue = async () => {
    await sql(`create schema if not exists pgboss`);
    await sql(`create table if not exists pgboss.job (id uuid primary key default gen_random_uuid(), name text not null, state text not null, retry_count int not null default 0, retry_limit int not null default 0,
      started_on timestamptz, completed_on timestamptz, created_on timestamptz not null default now())`);
    await sql(`grant usage on schema pgboss to neodb_app; grant select on pgboss.job to neodb_app`);
  };

  it('[T-09] 재시도 남은 실패 retry → 성공 ok, 소진 fail — 같은 예약 칸 · 시도 번호, 점검은 소진만 알림 입력 fail', async () => {
    const rec = createJobRunRecorder(() => ops.db);
    let fail = true;
    const def = defineJob<Record<string, never>>({ name: 'iam.users_expire', timeoutSec: 60, retry: { limit: 1, delaySec: 1, backoff: false }, cron: '5 15 * * *', handler: async () => { if (fail) throw new Error('x'); } });
    const w = withJobRuns(def, 'iam.expire-accounts', rec, { now: () => new Date('2026-12-18T15:06:00Z') });
    await prepareQueue();
    const [job] = (await sql(`insert into pgboss.job (name, state) values ($1, 'active') returning id`, [def.name])).rows;
    const ctx = (n: number) => ({ id: job.id, name: def.name, retryCount: n, signal: new AbortController().signal });
    await expect(w.handler({}, ctx(0))).rejects.toThrow();
    fail = false;
    await w.handler({}, ctx(1));
    const rows = (await sql(`select scheduled_for, attempt, result, error, ended_at is not null as ended from ops.job_runs where job = 'iam.expire-accounts' order by attempt`)).rows;
    expect(rows.map((r) => [r.scheduled_for.toISOString(), r.attempt, r.result, r.error, r.ended])).toEqual([
      ['2026-12-18T15:05:00.000Z', 1, 'retry', 'Error', true], ['2026-12-18T15:05:00.000Z', 2, 'ok', null, true],
    ]);
    // 같은 칸 · 같은 시도는 한 줄(중복 무시)
    expect(await rec.start('iam.expire-accounts', new Date('2026-12-18T15:05:00Z'), 1)).toBeNull();
    // TP6201-RR1-02 — 큐(pg-boss) 작업 id를 같이 남긴다(uuid가 아니면 비움)
    const qid = '00000000-0000-4000-8000-000000000001';
    const sid = await rec.start('iam.expire-accounts', new Date('2026-12-17T15:05:00Z'), 1, qid);
    const nid = await rec.start('iam.expire-accounts', new Date('2026-12-16T15:05:00Z'), 1, 'j');
    expect((await sql(`select id, queue_job_id from ops.job_runs where id in ($1, $2) order by scheduled_for desc`, [sid, nid])).rows.map((r) => r.queue_job_id)).toEqual([qid, null]);
    await sql(`delete from ops.job_runs where id in ($1, $2)`, [sid, nid]);
    fail = true;
    const [next] = (await sql(`insert into pgboss.job (name, state) values ($1, 'active') returning id`, [def.name])).rows;
    const w2 = withJobRuns(def, 'iam.expire-accounts', rec, { now: () => new Date('2026-12-19T15:06:00Z') });
    await expect(w2.handler({}, { ...ctx(0), id: next.id })).rejects.toThrow();
    await expect(w2.handler({}, { ...ctx(1), id: next.id })).rejects.toThrow();
    await sql(`update pgboss.job set state = 'failed', retry_count = 1 where id = $1`, [next.id]);
    const m = await measureOps({ appDb: app.db, now: () => new Date('2026-12-19T15:10:00Z'), hostSummaryPath: null, tlsUrl: null, retryLimits: { 'iam.expire-accounts': 1 }, jobQueues: { 'iam.expire-accounts': def.name } });
    expect(m.jobs['iam.expire-accounts']).toMatchObject({ lastResult: 'fail', retryExhausted: true, note: '재시도 소진' });
    expect(m.jobs['iam.expire-accounts']!.lastOkAt).not.toBeNull();
    await sql(`drop schema pgboss cascade`);
  });

  it('[§3.3] 보존 1년 — 오래된 정기 작업 · 시작 기록 · 해결된 알림만 지운다(열린 알림 · 1년 안은 그대로)', async () => {
    await sql(`insert into ops.job_runs (job, scheduled_for, started_at, ended_at, result) values ('iam.expire-accounts', now() - interval '400 days', now() - interval '400 days', now() - interval '400 days', 'ok')`);
    await sql(`insert into ops.service_starts (service, started_at, source) values ('neodb-api-1', now() - interval '400 days', 'host'), ('neodb-api-1', now() - interval '1 day', 'host')`);
    await sql(`insert into ops.alerts (key, level, what, state, opened_at, last_at, resolved_at) values ('clock', 'warn', '오래된 해결', 'resolved', now() - interval '400 days', now() - interval '400 days', now() - interval '399 days')`);
    const before = (await sql(`select count(*)::int n from ops.alerts where state = 'open'`)).rows[0].n;
    const r = await runOpsRetention(ops.db, new Date());
    expect(r).toMatchObject({ jobRuns: 1, serviceStarts: 1, alerts: 1 });
    expect((await sql(`select count(*)::int n from ops.alerts where state = 'open'`)).rows[0].n).toBe(before);
    expect((await sql(`select count(*)::int n from ops.service_starts`)).rows[0].n).toBe(1);
  });

  it('[§8.7] 알림 전달 — Admin 전체 글 · 기관 담당자 제한 글, 같은 업무 키 두 번이면 한 번 · 받는 사람 없으면 보류(쓰지 않음)', async () => {
    const [a] = (await sql(`insert into ops.alerts (key, level, what, to_roles) values ('backup.wal', 'fail', 'WAL 보관이 47분째 밀려 있습니다.', '{admin,owner}') returning id`)).rows;
    const h = createOpsAlertHandler({ getDb: () => app.db });
    const ev = { id: 1, bizKey: `ops:${a.id}:open:1`, topic: 'ops.alert', payload: { alertId: a.id, event: 'open', key: 'backup.wal', level: 'fail' }, attempt: 1 };
    await h(ev, {});
    await h(ev, {});
    const n = (await sql(`select user_id, title, body, href from notify.notifications where event_key like $1 order by user_id`, [`ops:${a.id}%`])).rows;
    expect(n).toEqual([
      { user_id: 'tadm', title: '시스템 상태 장애 — WAL 보관', body: 'WAL 보관이 47분째 밀려 있습니다.', href: '/ops-status' },
      { user_id: 'town', title: '시스템 상태 장애 — WAL 보관', body: 'WAL 보관에 문제가 있습니다. 시스템 운영 담당(설치 · 유지보수 업체)에게 연락해 주세요.', href: '/mypage' },
    ]);
    // 받는 사람 재검사 — Admin · 기관 담당자가 모두 중지되면 보류
    await sql(`update iam.users set status = 'stopped' where id in ('tadm', 'town')`);
    const errs: unknown[] = [];
    await createOpsAlertHandler({ getDb: () => app.db, log: { info: () => {}, warn: () => {}, error: (...x: unknown[]) => errs.push(x) } })({ ...ev, bizKey: `ops:${a.id}:renotify:2` }, {});
    expect(errs).toHaveLength(1);
    expect((await sql(`select count(*)::int n from notify.notifications where event_key like $1`, [`ops:${a.id}:renotify%`])).rows[0].n).toBe(0);
    await sql(`update iam.users set status = 'active' where id in ('tadm', 'town')`);
  });

  it('[T-P6-103 합침] 알림 전이가 같은 트랜잭션에 ops.alert outbox를 넣고(운영 역할) · 전달이 앱 알림을 한 번 쓴다', async () => {
    await sql(`delete from ops.alerts where key = 'disk.log'`);
    const res = (pct: number, now: Date) => runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, now: () => now,
      measure: async () => ({ ...measures(now, 10), host: { at: now.toISOString(), disks: { data: { usedBytes: 10 * GB, totalBytes: 100 * GB }, log: { usedBytes: pct * GB, totalBytes: 100 * GB } }, ntpSynced: true, services: {} } }) });
    await res(85, at(9000));
    const r = await res(85, at(9005));
    expect(r.outbox).toBeGreaterThanOrEqual(1);
    const [a] = await alerts('disk.log');
    const ob = (await sql(`select biz_key, topic, payload from outbox.events where biz_key like $1`, [`ops:${a.id}:%`])).rows;
    expect(ob).toEqual([{ biz_key: `ops:${a.id}:open:1`, topic: 'ops.alert', payload: { alertId: a.id, event: 'open', key: 'disk.log', level: 'fail' } }]);
    const d1 = await dispatchOutbox(app.pool, { handlers: { 'ops.alert': createOpsAlertHandler({ getDb: () => app.db }) } });
    expect(d1.failed).toBe(0);
    await dispatchOutbox(app.pool, { handlers: { 'ops.alert': createOpsAlertHandler({ getDb: () => app.db }) } });
    const n = (await sql(`select user_id from notify.notifications where event_key like $1 order by user_id`, [`ops:${a.id}:%`])).rows.map((x) => x.user_id);
    expect(n).toEqual(['tadm']);
  });

  it('[TP6201-07 · §8.7] 받는 사람이 없으면 보류(전달 표시만으로 잃지 않음) — 적격자가 생기면 다음 점검이 열린 발생을 한 번만 넘겨 준다', async () => {
    await sql(`update iam.users set status = 'stopped' where id in ('tadm', 'town')`);
    const handler = createOpsAlertHandler({ getDb: () => app.db, log: { info: () => {}, warn: () => {}, error: () => {} } });
    const deliver = () => dispatchOutbox(app.pool, { handlers: { 'ops.alert': handler } });
    try {
      const now0 = at(20000);
      const runV = (now: Date) => runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, now: () => now, measure: async () => ({ ...measures(now, 10), version: { version: '1.4.3', same: false, mismatch: ['neodb-api-1 1.4.2(기대 1.4.3)'] } }) });
      await runV(now0);
      await runV(at(20005));
      const [a] = await alerts('version');
      expect(a).toMatchObject({ state: 'open' });
      await deliver();
      expect((await sql(`select count(*)::int n from notify.notifications where event_key like $1`, [`ops:${a.id}:%`])).rows[0].n).toBe(0);
      // 아직 아무도 없다 — 다음 점검도 넘겨 줄 사람이 없어 쓰지 않는다
      await runV(at(20010));
      await deliver();
      expect((await sql(`select count(*)::int n from notify.notifications where event_key like $1`, [`ops:${a.id}:%`])).rows[0].n).toBe(0);
      // 적격자(Admin)가 다시 사용 중 → 다음 점검이 열린 발생을 넘겨 준다 — 한 번만
      await sql(`update iam.users set status = 'active' where id = 'tadm'`);
      await runV(at(20015));
      await deliver();
      await runV(at(20020));
      await deliver();
      await runV(at(20025));
      await deliver();
      const got = (await sql(`select user_id, title from notify.notifications where event_key like $1`, [`ops:${a.id}:%`])).rows;
      expect(got).toEqual([{ user_id: 'tadm', title: '시스템 상태 장애 — 서비스 버전' }]);
    } finally {
      await sql(`update iam.users set status = 'active' where id in ('tadm', 'town')`);
    }
  });

  it('[TP6201-03 · §8.10 T-09] 강제 종료로 끝 기록이 없는 시도(running) — 제한 시간이 지나면 점검이 큐 상태와 대조해 killed로 확정, 큐가 소진(failed)이면 알림 입력 fail', async () => {
    await prepareQueue();
    await sql(`delete from ops.job_runs where job = 'org.expire-admin-requests'`);
    const queue = 'org.admin_requests_expire';
    // 재시도 남은 첫 시도가 강제 종료 — 큐는 그 작업(id)을 다시 시도 대기(retry). 시도 기록에는 그 작업 id가 있다(TP6201-RR1-02)
    const [qa] = (await sql(`insert into pgboss.job (name, state, retry_count, retry_limit, started_on) values ($1, 'retry', 1, 2, now() - interval '3 hours') returning id`, [queue])).rows;
    const [r1] = (await sql(`insert into ops.job_runs (job, scheduled_for, attempt, started_at, result, queue_job_id) values ('org.expire-admin-requests', now() - interval '3 hours', 1, now() - interval '3 hours', 'running', $1) returning id`, [qa.id])).rows;
    // 같은 큐의 별개 작업(qb)이 그 뒤 최종 실패 — 이 시도의 소진 판정에 엮이지 않는다
    await sql(`insert into pgboss.job (name, state, retry_count, retry_limit, started_on, completed_on) values ($1, 'failed', 2, 2, now() - interval '150 minutes', now() - interval '140 minutes')`, [queue]);
    const jobs = { 'org.expire-admin-requests': { queue, timeoutSec: 600, retryLimit: 2 } };
    const fix1 = await reconcileJobRuns({ opsDb: ops.db, appDb: app.db, jobs, now: new Date() });
    expect(fix1).toEqual({ killed: 1, exhausted: 0 });
    expect((await sql(`select result, error, ended_at is not null as ended from ops.job_runs where id = $1`, [r1.id])).rows[0]).toEqual({ result: 'killed', error: 'killed', ended: true });
    let m = await measureOps({ appDb: app.db, now: () => new Date(), hostSummaryPath: null, tlsUrl: null, retryLimits: { 'org.expire-admin-requests': 2 }, jobQueues: { 'org.expire-admin-requests': queue } });
    expect(m.jobs['org.expire-admin-requests']).toMatchObject({ lastResult: 'killed', retryExhausted: false });
    // TP6201-RR2-01 — 큐 작업 id가 없으면 한도 전 · 한도 도달 모두 미확인, 연속 두 번 점검해도 열리지 않는다.
    for (const attempt of [1, 3]) {
      const [r0] = (await sql(`insert into ops.job_runs (job, scheduled_for, attempt, started_at, result) values ('org.expire-admin-requests', now() - interval '1 hour', $1, now() - interval '1 hour', 'running') returning id`, [attempt])).rows;
      expect.soft(await reconcileJobRuns({ opsDb: ops.db, appDb: app.db, jobs, now: new Date() })).toEqual({ killed: 0, exhausted: 0 });
      expect.soft((await sql('select result, ended_at, error from ops.job_runs where id = $1', [r0.id])).rows[0]).toEqual({ result: 'running', ended_at: null, error: null });
      const facts = await measureOps({ appDb: app.db, now: () => new Date(), hostSummaryPath: null, tlsUrl: null, retryLimits: { 'org.expire-admin-requests': 2 }, jobQueues: { 'org.expire-admin-requests': queue } });
      const check = evaluateChecks(facts).find((x) => x.key === 'jobs.org.expire-admin-requests')!;
      expect.soft(check.input).toBe('unk');
      await applyCheckResult(ops.db, check, () => ['admin'], facts.now);
      await applyCheckResult(ops.db, check, () => ['admin'], new Date(facts.now.getTime() + 300_000));
      expect.soft(await alerts(check.key)).toEqual([]);
      await sql(`delete from ops.job_runs where id = $1`, [r0.id]);
    }
    // 큐가 그 작업을 아직 이 시도로 실행 중(active · retry_count = 시도 - 1)이면 강제 종료로 확정하지 않는다
    const [qc] = (await sql(`insert into pgboss.job (name, state, retry_count, retry_limit, started_on) values ($1, 'active', 0, 2, now() - interval '4 hours') returning id`, [queue])).rows;
    const [rc] = (await sql(`insert into ops.job_runs (job, scheduled_for, attempt, started_at, result, queue_job_id) values ('org.expire-admin-requests', now() - interval '4 hours', 1, now() - interval '4 hours', 'running', $1) returning id`, [qc.id])).rows;
    expect(await reconcileJobRuns({ opsDb: ops.db, appDb: app.db, jobs, now: new Date() })).toEqual({ killed: 0, exhausted: 0 });
    await sql(`update pgboss.job set retry_count = 1 where id = $1`, [qc.id]);
    expect(await reconcileJobRuns({ opsDb: ops.db, appDb: app.db, jobs: { 'org.expire-admin-requests': { ...jobs['org.expire-admin-requests'], retryLimit: 0 } }, now: new Date() })).toEqual({ killed: 1, exhausted: 0 });
    await sql(`delete from ops.job_runs where id = $1`, [rc.id]);
    // 마지막 시도도 강제 종료 — 큐는 그 작업을 소진 실패(failed). 아직 제한 시간 안인 running은 건드리지 않는다
    const [r2] = (await sql(`insert into ops.job_runs (job, scheduled_for, attempt, started_at, result, queue_job_id) values ('org.expire-admin-requests', now() - interval '3 hours', 2, now() - interval '2 hours', 'running', $1) returning id`, [qa.id])).rows;
    const [r3] = (await sql(`insert into ops.job_runs (job, scheduled_for, attempt, started_at, result) values ('org.expire-admin-requests', now() - interval '1 minute', 1, now() - interval '1 minute', 'running') returning id`)).rows;
    await sql(`update pgboss.job set state = 'failed', retry_count = 2, completed_on = now() - interval '100 minutes' where id = $1`, [qa.id]);
    const fix2 = await reconcileJobRuns({ opsDb: ops.db, appDb: app.db, jobs, now: new Date() });
    expect(fix2).toEqual({ killed: 1, exhausted: 1 });
    expect((await sql(`select id, result from ops.job_runs where id in ($1, $2) order by id`, [r2.id, r3.id])).rows.map((x) => x.result)).toEqual(['killed', 'running']);
    await sql(`delete from ops.job_runs where id = $1`, [r3.id]);
    m = await measureOps({ appDb: app.db, now: () => new Date(), hostSummaryPath: null, tlsUrl: null, retryLimits: { 'org.expire-admin-requests': 2 }, jobQueues: { 'org.expire-admin-requests': queue } });
    expect(m.jobs['org.expire-admin-requests']).toMatchObject({ lastResult: 'killed', retryExhausted: true });
    const ck = evaluateChecks(m).find((x) => x.key === 'jobs.org.expire-admin-requests')!;
    expect(ck.input).toBe('fail');
    expect(ck.what).toContain('강제 종료된 뒤 재시도가 모두 끝났습니다');
    await applyCheckResult(ops.db, ck, () => ['admin'], m.now);
    await applyCheckResult(ops.db, ck, () => ['admin'], new Date(m.now.getTime() + 300_000));
    expect(await alerts(ck.key)).toMatchObject([{ state: 'open' }]);
    await sql(`drop schema pgboss cascade`);
  });

  it('[TP6201-06] 점검 전용 연결 — 질의마다 statement_timeout으로 서버에서 취소된다(대기만 끝내지 않음)', async () => {
    const m = createOpsMeasureDb(rpg.uri('neodb_app'), { statementTimeoutMs: 300 });
    try {
      const t0 = Date.now();
      const e = await m.db.execute(`select pg_sleep(5)` as never).then(() => null, (x: unknown) => x as { message?: string; cause?: { message?: string } });
      expect(Date.now() - t0).toBeLessThan(3_000);
      expect(String(e?.cause?.message ?? e?.message)).toMatch(/statement timeout/);
      expect((await m.db.execute(`select current_setting('application_name') as a` as never)).rows[0]).toEqual({ a: 'neodb-worker-ops-check' });
    } finally {
      await m.end();
    }
  });

  it('[TP6201-02] 백업 오류 원문은 점검 저장값 · 알림 글에 남지 않는다', async () => {
    const secret = '/etc/neodb/secrets/s3.key=ZZSECRET999';
    await sql(`insert into ops.backup_runs (id, kind, started_at, ended_at, result, error) values ('t-p6201-02', 'full', now() - interval '5 minutes', now() - interval '4 minutes', 'fail', $1)`, [secret]);
    for (const m of [0, 5]) await runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, hostSummaryPath: null, tlsUrl: null, now: () => new Date(Date.now() + m * 60_000) });
    const leaked = (await sql(`select (select count(*) from ops.checks where value::text like '%ZZSECRET%' or message like '%ZZSECRET%')::int
      + (select count(*) from ops.alerts where what like '%ZZSECRET%')::int as n`)).rows[0].n;
    expect(leaked).toBe(0);
    expect((await sql(`select what from ops.alerts where key = 'backup.run' and state = 'open'`)).rows[0]?.what ?? '').toContain('원인 확인 필요');
  });

  it('없는 발생(보존으로 지워짐)은 보낼 것이 없다 · 읽기 실패(mode error)는 마지막 값에 표시만', async () => {
    const h = createOpsAlertHandler({ getDb: () => app.db });
    await h({ id: 2, bizKey: 'ops:x', topic: 'ops.alert', payload: { alertId: '7a3e1b2c-0000-4000-8000-0000000000aa', event: 'open', key: 'clock', level: 'warn' }, attempt: 1 }, {});
    const r = await applyCheckResult(ops.db, { key: 'cert.tls', level: 'unk', value: {}, message: '', measuredAt: new Date().toISOString(), input: 'unk', what: null, mode: 'error' }, () => ['admin'], new Date());
    expect(r).toMatchObject({ event: null, outbox: false });
    expect((await sql(`select level, value from ops.checks where key = 'cert.tls'`)).rows[0]).toEqual({ level: 'unk', value: { readFailed: true, never: true } });
  });
});

// TP6G7E-02 — 버전 점검의 DB 스키마 수준(적용된 마이그레이션 수)은 운영 점검 역할(neodb_ops_worker — 운영과 같은 역할 권한)로 읽는다.
// 마이그레이션 기록의 기존 권한(0002 — 소유 계정만)은 그대로 두고, 그 역할에만 id 열 읽기(10-roles.sql — neodb.sh 역할 맞춤이 마이그레이션 뒤 다시 돌린다)를 준다.
// 이 구역은 F-1834(10-roles.sql을 다시 돌림)보다 앞에 둔다 — 처음 시험이 ‘역할 맞춤 전’ 상태를 본다.
describe('[TP6G7E-02] 스키마 수준 — 운영 점검 역할로 마이그레이션 기록의 적용 수준만 읽는다', () => {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ops-schema-'));
    writeFileSync(join(dir, 'h.json'), JSON.stringify({ at: new Date().toISOString(), disks: {}, ntpSynced: true, services: { 'neodb-api-1': { restarts1h: 0, version: '1.4.3' } } }));
  });
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  const level = async () => Number((await sql('select count(*)::int as n from drizzle.__drizzle_migrations')).rows[0].n);
  const version = async (min: number, max: number) => {
    const p = join(dir, `m-${min}-${max}.json`);
    writeFileSync(p, JSON.stringify({ version: '1.4.3', services: { 'neodb-api-1': '1.4.3' }, schema: { min, max } }));
    return (await measureOps({ appDb: app.db, opsDb: ops.db, now: () => new Date(), hostSummaryPath: join(dir, 'h.json'), tlsUrl: null, retryLimits: {}, manifestPath: p })).version;
  };
  /** 질의 실패 원인 글(drizzle은 ‘Failed query’로 감싼다) — 성공하면 null */
  const failure = async (db: Db, q: string) => {
    const e = (await db.execute(q as never).then(() => null, (x: unknown) => x)) as { message?: string; cause?: { message?: string } } | null;
    return e ? String(e.cause?.message ?? e.message) : null;
  };

  it('역할 맞춤 전(새 설치 초기화는 마이그레이션 전이라 기록이 없다): 점검 역할 · 앱 모두 읽지 못함 → 확인 안 됨 + 권한 이유', async () => {
    expect(await failure(app.db, 'select count(*) from drizzle.__drizzle_migrations')).toMatch(/permission denied/);
    expect(await failure(ops.db, 'select count(*) from drizzle.__drizzle_migrations')).toMatch(/permission denied/);
    const n = await level();
    expect(await version(n, n)).toEqual({ version: '1.4.3', same: null, unknown: [expect.stringMatching(/마이그레이션 기록 읽기 권한이 없습니다/)] });
  });

  it('마이그레이션 뒤 10-roles.sql(neodb.sh 역할 맞춤과 같은 파일) → 점검 역할로 일치는 정상, 호환 범위 밖(아래 · 위)은 장애', async () => {
    const r = await rpg.psqlFile(INITDB_SQL[0], rpg.database);
    expect(r.exitCode, r.output).toBe(0);
    const n = await level();
    expect(n).toBeGreaterThan(40);
    expect(await version(n, n)).toEqual({ version: '1.4.3', same: true });
    expect(await version(n - 2, n - 1)).toMatchObject({ same: false, mismatch: [`DB 스키마 ${n}(호환 ${n - 2} ~ ${n - 1})`] });
    expect(await version(n + 1, n + 3)).toMatchObject({ same: false, mismatch: [`DB 스키마 ${n}(호환 ${n + 1} ~ ${n + 3})`] });
  });

  it('적용 수준만 — 점검 역할은 다른 열(hash · created_at) · 쓰기 거부, 앱(neodb_app) · 읽기 전용(neodb_ro) 권한은 그대로(거부)', async () => {
    expect(await failure(ops.db, 'select count(id) from drizzle.__drizzle_migrations')).toBeNull();
    expect(await failure(ops.db, 'select hash from drizzle.__drizzle_migrations limit 1')).toMatch(/permission denied/);
    expect(await failure(ops.db, 'select created_at from drizzle.__drizzle_migrations limit 1')).toMatch(/permission denied/);
    expect(await failure(ops.db, `insert into drizzle.__drizzle_migrations (hash, created_at) values ('x', 1)`)).toMatch(/permission denied/);
    expect(await failure(ops.db, 'delete from drizzle.__drizzle_migrations')).toMatch(/permission denied/);
    expect(await failure(app.db, 'select count(*) from drizzle.__drizzle_migrations')).toMatch(/permission denied/);
    const p = (await sql(`select has_schema_privilege('neodb_app', 'drizzle', 'USAGE') as app, has_schema_privilege('neodb_ro', 'drizzle', 'USAGE') as ro,
      has_table_privilege('neodb_ro', 'drizzle.__drizzle_migrations', 'SELECT') as ro_sel`)).rows[0];
    expect(p).toEqual({ app: false, ro: false, ro_sel: false });
  });

  it('점검(runOpsCheck)이 측정에 운영 역할 연결을 넘긴다', async () => {
    let got: unknown = null;
    const now = new Date();
    await runOpsCheck({ getAppDb: () => app.db, getOpsDb: () => ops.db, now: () => now, measure: async (d) => { got = d.opsDb; return measures(now, 10); } });
    expect(got).toBe(ops.db);
  });
});

// F-1834 — 운영 설치는 neodb_ops_worker에 로그인 · 비밀번호(비밀 파일 neodb-secret-db-ops-worker → postgres 초기화는 그 SCRAM 검증값)를 붙이고,
// job-worker 진입 스크립트가 OPS_DATABASE_URL(그 역할로 로그인)을 넣는다. 이 컨테이너(시험 전용 — 끝나면 지운다)에서 10-roles.sql을 운영과 같은 변수로 다시 돌려 본다.
// 시험 비밀번호는 시험 전용 값이다(운영 값 아님).
describe('[F-1834] 운영 DB 계정 — neodb_ops_worker 로그인 · OPS_DATABASE_URL', () => {
  const OPS_PW = 'It-Ops-Worker_Pass-5501';
  const loginUrl = (pw: string) => {
    const u = new URL(rpg.superUri());
    u.username = 'neodb_ops_worker';
    u.password = pw;
    return u.toString();
  };
  const role = async () => (await sql(`select rolcanlogin as login, rolsuper as su, rolcreaterole as cr, rolbypassrls as rls from pg_roles where rolname = 'neodb_ops_worker'`)).rows[0];

  it('[F-1834] 비밀번호 변수가 없으면 로그인 여부를 건드리지 않는다(개발 · worktree 초기화 그대로 — NOLOGIN)', async () => {
    expect((await rpg.psqlFile(INITDB_SQL[0], rpg.database)).exitCode).toBe(0);
    expect(await role()).toEqual({ login: false, su: false, cr: false, rls: false });
  });

  it('[F-1834] NEODB_OPS_WORKER_PASSWORD를 주면 LOGIN + 비밀번호 — OPS_DATABASE_URL 하나로 그 역할 권한만(ops 쓰기 권한 · iam 읽기 거부)', async () => {
    const r = await rpg.psqlFile(INITDB_SQL[0], rpg.database, { NEODB_OPS_WORKER_PASSWORD: OPS_PW });
    expect(r.exitCode).toBe(0);
    expect(r.output).not.toContain(OPS_PW);
    expect(await role()).toEqual({ login: true, su: false, cr: false, rls: false });
    const c = opsDbConfig({ OPS_DATABASE_URL: loginUrl(OPS_PW) });
    expect(c).toEqual({ url: loginUrl(OPS_PW), role: null });
    const o = createOpsDb(c!, 1);
    try {
      expect((await o.db.execute(`select current_user as u, session_user as s` as never)).rows[0]).toEqual({ u: 'neodb_ops_worker', s: 'neodb_ops_worker' });
      // iam 스키마는 사용 권한조차 없다 — 이름 풀이부터 거부(아래 select도 거부)
      expect((await o.db.execute(`select has_table_privilege('ops.checks', 'insert') as w, has_schema_privilege('iam', 'usage') as r` as never)).rows[0]).toEqual({ w: true, r: false });
      await o.db.execute(`select count(*) from ops.checks` as never);
      await expect(o.db.execute(`select count(*) from iam.users` as never)).rejects.toThrow();
    } finally {
      await o.end();
    }
  });

  it('[F-1834] 다시 실행 — 다른 값을 넘겨도 있는 비밀번호는 그대로(NEODB_RESET_ROLE_PASSWORDS=1일 때만 바꾼다) · 변수 없이 돌려도 LOGIN은 남는다', async () => {
    expect((await rpg.psqlFile(INITDB_SQL[0], rpg.database, { NEODB_OPS_WORKER_PASSWORD: 'It-Other_Pass-77001' })).exitCode).toBe(0);
    expect((await rpg.psqlFile(INITDB_SQL[0], rpg.database)).exitCode).toBe(0);
    expect((await role())?.login).toBe(true);
    const o = createOpsDb({ url: loginUrl(OPS_PW), role: null }, 1);
    try {
      expect((await o.db.execute(`select current_user as u` as never)).rows[0]).toEqual({ u: 'neodb_ops_worker' });
    } finally {
      await o.end();
    }
    expect((await rpg.psqlFile(INITDB_SQL[0], rpg.database, { NEODB_OPS_WORKER_PASSWORD: 'It-Other_Pass-77001', NEODB_RESET_ROLE_PASSWORDS: '1' })).exitCode).toBe(0);
    const n = createOpsDb({ url: loginUrl('It-Other_Pass-77001'), role: null }, 1);
    try {
      expect((await n.db.execute(`select current_user as u` as never)).rows[0]).toEqual({ u: 'neodb_ops_worker' });
    } finally {
      await n.end();
    }
  });
});
