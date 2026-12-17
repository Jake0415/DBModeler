import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';

// T-P6-102 — 0048 ops 스키마 제약 · 권한(04-ops-self-check-plan §3.3 · §8.4 · §8.7 · §8.10). 운영과 같은 역할로 본다(수정 1 — 리뷰 TP6102-01):
// 점검 · 실행 · 알림 전이 · 보존 = neodb_ops_worker, 백업 결과 · 프로세스 시작(호스트 실행기) = neodb_ops_writer, 앱(neodb_app) = 읽기 + 알림 확인 열.
// 두 운영 역할은 NOLOGIN(접속 연결은 운영 설치 몫) — 시험은 슈퍼유저로 붙어 세션 역할을 바꾼다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
const ALERT = "insert into ops.alerts (key, level, what, to_roles) values ($1, $2, '데이터 저장 공간 74%', '{admin}') returning id";

describe('T-P6-102 0048 — ops 스키마', () => {
  let pg: RolePg, owner: Conn, app: Conn, ro: Conn, backup: Conn, worker: Pool, writer: Pool;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tadm', '관리자', 'tadm@example.test')");
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
    backup = createDb(pg.uri('neodb_backup'), 1);
    worker = new Pool({ connectionString: pg.superUri(), options: '-c role=neodb_ops_worker', max: 1 });
    writer = new Pool({ connectionString: pg.superUri(), options: '-c role=neodb_ops_writer', max: 1 });
  });
  afterAll(async () => {
    for (const p of [writer, worker]) await p?.end();
    for (const c of [backup, ro, app, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ARCH-13.7] 점검 최신값 — 키별 한 줄(다시 쓰면 갱신) · 키 꼴 · 수준 값', async () => {
    const up = "insert into ops.checks (key, level, value, measured_at) values ($1, $2, $3, now()) on conflict (key) do update set level = excluded.level, value = excluded.value, measured_at = excluded.measured_at, fail_streak = ops.checks.fail_streak + 1";
    expect(await pgErr(worker.query(up, ['disk.data', 'warn', { pct: 74 }]))).toBe('ok');
    expect(await pgErr(worker.query(up, ['disk.data', 'fail', { pct: 83 }]))).toBe('ok');
    expect((await app.pool.query("select level, value, fail_streak from ops.checks where key = 'disk.data'")).rows).toEqual([{ level: 'fail', value: { pct: 83 }, fail_streak: 1 }]);
    expect(await pgErr(worker.query(up, ['jobs.iam.expire-accounts', 'ok', {}]))).toBe('ok');
    expect(await pgErr(worker.query(up, ['Disk', 'ok', {}]))).toBe('23514 checks_key_ck');
    expect(await pgErr(worker.query(up, ['disk.log', 'bad', {}]))).toBe('23514 checks_level_ck');
  });

  it('[BH-ops-status-017][ARCH-13.7] 알림 — 같은 키의 열린 행은 하나(§8.7) · 해결하면 새 발생을 열 수 있다', async () => {
    const a = (await worker.query<{ id: string }>(ALERT, ['disk.data', 'warn'])).rows[0]!.id;
    expect(await pgErr(worker.query(ALERT, ['disk.data', 'fail']))).toBe('23505 alerts_open_uq');
    // 조건부 갱신(state open · rev) — 수준 상승
    const raised = await worker.query("update ops.alerts set level = 'fail', rev = rev + 1, last_at = now() where id = $1 and state = 'open' and rev = 1", [a]);
    expect(raised.rowCount).toBe(1);
    expect((await worker.query("update ops.alerts set level = 'warn' where id = $1 and state = 'open' and rev = 1", [a])).rowCount).toBe(0);
    // 해결 ↔ 해결 시각
    expect(await pgErr(worker.query("update ops.alerts set state = 'resolved' where id = $1", [a]))).toBe('23514 alerts_resolved_ck');
    expect(await pgErr(worker.query("update ops.alerts set state = 'resolved', resolved_at = now(), rev = rev + 1 where id = $1", [a]))).toBe('ok');
    expect(await pgErr(worker.query(ALERT, ['disk.data', 'fail']))).toBe('ok');
    expect((await app.pool.query("select state, count(*)::int n from ops.alerts where key = 'disk.data' group by state order by state")).rows).toEqual([{ state: 'open', n: 1 }, { state: 'resolved', n: 1 }]);
  });

  it('[BH-ops-status-019] 확인(ack) — 이름 · 시각 함께, 계정을 지워도 이름 · 시각은 남는다', async () => {
    const a = (await worker.query<{ id: string }>(ALERT, ['cert.tls', 'warn'])).rows[0]!.id;
    expect(await pgErr(app.pool.query('update ops.alerts set acked_by = $2 where id = $1', [a, 'tadm']))).toBe('23514 alerts_ack_ck');
    expect(await pgErr(app.pool.query('update ops.alerts set acked_by = $2, acked_by_name = $3, acked_at = now(), rev = rev + 1 where id = $1 and acked_at is null', [a, 'tadm', '관리자']))).toBe('ok');
    expect(await pgErr(app.pool.query("update ops.alerts set acked_by = 'nobody' where id = $1", [a]))).toBe('23503 alerts_acked_by_users_id_fk');
    await owner.pool.query("delete from iam.users where id = 'tadm'");
    expect((await app.pool.query('select acked_by, acked_by_name, acked_at is not null as at from ops.alerts where id = $1', [a])).rows).toEqual([{ acked_by: null, acked_by_name: '관리자', at: true }]);
    expect(await pgErr(worker.query("insert into ops.alerts (key, level, what, to_roles) values ('restart', 'fail', '재시작', '{admin,modeler}')"))).toBe('23514 alerts_to_ck');
    expect(await pgErr(worker.query("insert into ops.alerts (key, level, what) values ('version', 'fail', '  ')"))).toBe('23514 alerts_what_ck');
    // 앱은 확인 열 밖(수준 · 상태 · 통지)을 바꿀 수 없다 — 전이는 worker 역할만(§8.7)
    expect(await pgErr(app.pool.query("update ops.alerts set level = 'fail' where id = $1", [a]))).toBe('42501');
    expect(await pgErr(app.pool.query("update ops.alerts set notified_at = now() where id = $1", [a]))).toBe('42501');
  });

  it('[BH-ops-status-024][ARCH-13.7] 백업 실행 — 같은 실행 ID는 한 줄(다시 보내도 무시) · 진행 중 ↔ 끝 없음 · 검증된 복구점은 복구 시험 성공 행만(§8.4)', async () => {
    // 기록 역할은 SELECT가 없어 충돌 대상을 적은 ON CONFLICT (id)는 거부된다 — 대상 없는 ON CONFLICT DO NOTHING으로 중복을 무시한다(schema-ops.ts 주석)
    expect(await pgErr(writer.query("insert into ops.backup_runs (id, kind, started_at, ended_at, result) values ('run-0', 'diff', now() - interval '1 hour', now(), 'ok') on conflict (id) do nothing"))).toBe('42501');
    const ins = "insert into ops.backup_runs (id, kind, started_at, ended_at, result, recover_point) values ($1, $2, now() - interval '1 hour', $3, $4, $5) on conflict do nothing";
    expect(await pgErr(writer.query(ins, ['run-1', 'diff', new Date(), 'ok', null]))).toBe('ok');
    expect((await writer.query(ins, ['run-1', 'diff', new Date(), 'ok', null])).rowCount).toBe(0);
    expect(await pgErr(writer.query(ins, ['run-2', 'full', null, 'ok', null]))).toBe('23514 backup_runs_end_ck');
    expect(await pgErr(writer.query(ins, ['run-3', 'full', new Date(), 'running', null]))).toBe('23514 backup_runs_end_ck');
    expect(await pgErr(writer.query(ins, ['run-4', 'full', new Date(), 'ok', new Date()]))).toBe('23514 backup_runs_point_ck');
    expect(await pgErr(writer.query(ins, ['run-5', 'restore-test', new Date(), 'fail', new Date()]))).toBe('23514 backup_runs_point_ck');
    expect(await pgErr(writer.query(ins, ['run-6', 'restore-test', new Date(), 'ok', new Date()]))).toBe('ok');
    expect(await pgErr(writer.query(ins, ['run-7', 'snapshot', new Date(), 'ok', null]))).toBe('23514 backup_runs_kind_ck');
  });

  it('[ARCH-13.7] 정기 작업 실행 — 같은 예약 · 시도는 한 줄(부수 효과 1회, §8.10 T-09) · 결과 값', async () => {
    // 시각은 고정 값으로(클라이언트 · 서버 시계 차로 끝 < 시작이 되지 않게)
    const ins = "insert into ops.job_runs (job, scheduled_for, attempt, result, started_at, ended_at) values ($1, '2026-12-18T15:05:00Z', $2, $3, '2026-12-18T15:05:01Z', $4)";
    const END = '2026-12-18T15:06:00Z';
    expect(await pgErr(worker.query(ins, ['iam.expire-accounts', 1, 'running', null]))).toBe('ok');
    expect(await pgErr(worker.query(ins, ['iam.expire-accounts', 1, 'ok', END]))).toBe('23505 job_runs_once_uq');
    expect(await pgErr(worker.query(ins, ['iam.expire-accounts', 2, 'retry', END]))).toBe('ok');
    for (const [i, r] of ['fail', 'killed', 'missed'].entries()) expect(await pgErr(worker.query(ins, ['backup', i + 1, r, END])), r).toBe('ok');
    expect(await pgErr(worker.query(ins, ['backup', 4, 'skipped', END]))).toBe('23514 job_runs_result_ck');
    expect(await pgErr(worker.query(ins, ['backup', 5, 'ok', '2026-12-18T15:00:00Z']))).toBe('23514 job_runs_end_ck');
    expect(await pgErr(worker.query(ins, ['Backup', 1, 'ok', END]))).toBe('23514 job_runs_job_ck');
  });

  it('[ARCH-13.7] 프로세스 시작 — 서비스 · 시작 시각 한 줄(호스트 실행기 기록 · worker 대조 기록, §8.1)', async () => {
    const ins = "insert into ops.service_starts (service, started_at, prev_exit_code, oom, source) values ('neodb-job-worker', '2026-11-25T05:20:00Z', 70, false, $1) on conflict do nothing";
    expect((await writer.query(ins, ['host'])).rowCount).toBe(1);
    expect((await worker.query(ins, ['app'])).rowCount).toBe(0);
    expect(await pgErr(app.pool.query(ins, ['app']))).toBe('42501');
  });

  it('[ARCH-13.7] 권한 — 보존 정리(DELETE)는 worker 역할만 · 앱은 읽기만 · 읽기 전용은 읽기만 · 백업 계정은 스키마에 못 들어온다', async () => {
    expect(await pgErr(worker.query("delete from ops.job_runs where started_at < now() - interval '365 days'"))).toBe('ok');
    expect(await pgErr(app.pool.query("delete from ops.job_runs where started_at < now() - interval '365 days'"))).toBe('42501');
    expect(await pgErr(app.pool.query('select count(*) from ops.job_runs'))).toBe('ok');
    expect(await pgErr(ro.pool.query('select count(*) from ops.alerts'))).toBe('ok');
    // 읽기 전용 계정은 세션부터 읽기 전용(25006)이라 권한 표로 본다
    const priv = await owner.pool.query(`select
      bool_or(has_table_privilege('neodb_ro', c.oid, 'INSERT') or has_table_privilege('neodb_ro', c.oid, 'UPDATE') or has_table_privilege('neodb_ro', c.oid, 'DELETE')) as ro_write,
      bool_and(has_table_privilege('neodb_ro', c.oid, 'SELECT')) as ro_read,
      bool_and(has_table_privilege('neodb_app', c.oid, 'SELECT')) as app_read,
      bool_or(has_table_privilege('neodb_app', c.oid, 'INSERT') or has_table_privilege('neodb_app', c.oid, 'UPDATE') or has_table_privilege('neodb_app', c.oid, 'DELETE') or has_table_privilege('neodb_app', c.oid, 'TRUNCATE')) as app_write,
      has_schema_privilege('neodb_backup', 'ops', 'USAGE') as backup_usage, has_schema_privilege('public', 'ops', 'USAGE') as public_usage
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'ops' and c.relkind = 'r'`);
    expect(priv.rows[0]).toEqual({ ro_write: false, ro_read: true, app_read: true, app_write: false, backup_usage: false, public_usage: false });
    expect(await pgErr(backup.pool.query('select count(*) from ops.backup_runs'))).toBe('42501');
  });
});
