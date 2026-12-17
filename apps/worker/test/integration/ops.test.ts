// 통합(T4) — T-P6-201 SC-OPS worker: 운영 쓰기 역할(neodb_ops_worker)로 점검 저장 · 알림 전이(§8.7 · T-07) · 정기 작업 기록(T-09) · 보존(1년) · 알림 전달 처리기.
// 운영 역할은 NOLOGIN(0048 · initdb) — 시험은 컨테이너 슈퍼유저로 붙어 연결 옵션 -c role=neodb_ops_worker로 역할을 바꾼다(ALTER ROLE … LOGIN 하지 않음 — 조정자 지시).
// 그 역할의 권한만으로 도는지(앱 · iam · 감사 표 쓰기 거부 포함)를 같이 본다. 알림 outbox(topic ops.alert)는 계약 T-P6-103 전이라 쓰지 않는다(켜는 자리 — 시험이 꺼짐을 확인).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';
import { createDb, type Db } from '@neodb/db';
import type { OpsMeasures } from '../../src/ops/checks.js';
import { applyCheckResult, opsAlertTopicReady } from '../../src/ops/alerts.js';
import { createJobRunRecorder, withJobRuns } from '../../src/ops/job-runs.js';
import { measureOps } from '../../src/ops/measure.js';
import { createOpsDb, runOpsCheck, runOpsRetention } from '../../src/ops/ops-jobs.js';
import { createOpsAlertHandler } from '../../src/ops/notify.js';
import { defineJob } from '../../src/jobs/registry.js';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';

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
    expect(opsAlertTopicReady()).toBe(false);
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
  it('[T-09] 재시도 남은 실패 retry → 성공 ok, 소진 fail — 같은 예약 칸 · 시도 번호, 점검은 소진만 알림 입력 fail', async () => {
    const rec = createJobRunRecorder(() => ops.db);
    let fail = true;
    const def = defineJob<Record<string, never>>({ name: 'iam.users_expire', timeoutSec: 60, retry: { limit: 1, delaySec: 1, backoff: false }, cron: '5 15 * * *', handler: async () => { if (fail) throw new Error('x'); } });
    const w = withJobRuns(def, 'iam.expire-accounts', rec, { now: () => new Date('2026-12-18T15:06:00Z') });
    const ctx = (n: number) => ({ id: 'j', name: def.name, retryCount: n, signal: new AbortController().signal });
    await expect(w.handler({}, ctx(0))).rejects.toThrow();
    fail = false;
    await w.handler({}, ctx(1));
    const rows = (await sql(`select scheduled_for, attempt, result, error, ended_at is not null as ended from ops.job_runs where job = 'iam.expire-accounts' order by attempt`)).rows;
    expect(rows.map((r) => [r.scheduled_for.toISOString(), r.attempt, r.result, r.error, r.ended])).toEqual([
      ['2026-12-18T15:05:00.000Z', 1, 'retry', 'Error', true], ['2026-12-18T15:05:00.000Z', 2, 'ok', null, true],
    ]);
    // 같은 칸 · 같은 시도는 한 줄(중복 무시)
    expect(await rec.start('iam.expire-accounts', new Date('2026-12-18T15:05:00Z'), 1)).toBeNull();
    fail = true;
    const w2 = withJobRuns(def, 'iam.expire-accounts', rec, { now: () => new Date('2026-12-19T15:06:00Z') });
    await expect(w2.handler({}, ctx(0))).rejects.toThrow();
    await expect(w2.handler({}, ctx(1))).rejects.toThrow();
    const m = await measureOps({ appDb: app.db, now: () => new Date('2026-12-19T15:10:00Z'), hostSummaryPath: null, tlsUrl: null, retryLimits: { 'iam.expire-accounts': 1 } });
    expect(m.jobs['iam.expire-accounts']).toMatchObject({ lastResult: 'fail', retryExhausted: true, note: '재시도 소진' });
    expect(m.jobs['iam.expire-accounts']!.lastOkAt).not.toBeNull();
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

  it('없는 발생(보존으로 지워짐)은 보낼 것이 없다 · 읽기 실패(mode error)는 마지막 값에 표시만', async () => {
    const h = createOpsAlertHandler({ getDb: () => app.db });
    await h({ id: 2, bizKey: 'ops:x', topic: 'ops.alert', payload: { alertId: '7a3e1b2c-0000-4000-8000-0000000000aa', event: 'open', key: 'clock', level: 'warn' }, attempt: 1 }, {});
    const r = await applyCheckResult(ops.db, { key: 'cert.tls', level: 'unk', value: {}, message: '', measuredAt: new Date().toISOString(), input: 'unk', what: null, mode: 'error' }, () => ['admin'], new Date());
    expect(r).toMatchObject({ event: null, outbox: false });
    expect((await sql(`select level, value from ops.checks where key = 'cert.tls'`)).rows[0]).toEqual({ level: 'unk', value: { readFailed: true, never: true } });
  });
});
