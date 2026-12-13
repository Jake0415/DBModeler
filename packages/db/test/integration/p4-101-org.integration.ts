import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { ADMIN_REQUEST_KINDS, ADMIN_REQUEST_STATUSES, PROJECT_KINDS } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ADMIN_REQUEST_KINDS_DB, ADMIN_REQUEST_STATUSES_DB, PROJECT_KINDS_DB } from '../../src/schema-org.js';

// T-P4-101 — 0036 org 스키마: 0035까지 쓰던 DB(사업 ID가 이미 계정에 있음)를 멈추지 않고 · 지우지 않고 올리고, 제약 · 앱 계정 권한을 확인한다
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
interface Journal { entries: Array<{ idx: number; tag: string }> }

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string };
    return [x.code ?? 'unknown', x.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}
function upTo(last: number): string {
  const dir = mkdtempSync(join(tmpdir(), `neodb-${last}-`));
  cpSync(migrations, dir, { recursive: true });
  const file = join(dir, 'meta', '_journal.json');
  const j = JSON.parse(readFileSync(file, 'utf8')) as Journal;
  for (const e of j.entries.filter((x) => x.idx > last)) rmSync(join(dir, `${e.tag}.sql`));
  j.entries = j.entries.filter((x) => x.idx <= last);
  writeFileSync(file, JSON.stringify(j));
  return dir;
}

const AR = "insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until) values";
const later = "now() + interval '7 days'";

describe('T-P4-101 org 스키마(0036)', () => {
  let pg: RolePg, owner: Conn, app: Conn;
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    const dir = upTo(35);
    await migrate(owner.db, { migrationsFolder: dir });
    rmSync(dir, { recursive: true, force: true });
    // 0035까지의 DB — 사업 표가 없을 때 계정에 넣던 사업 ID
    await owner.pool.query(`insert into iam.users (id, name, mail, kind, project_id, until, created_at) values
      ('o1', '외주1', 'o1@example.test', 'out', 'PJ-01', '2027-01-31', '2026-06-01'), ('o2', '외주2', 'o2@example.test', 'out', 'PJ-01', null, '2026-07-01'),
      ('a1', '감리1', 'a1@example.test', 'aud', 'PJ-02', '2026-12-15', '2026-11-01'), ('i1', '내부', 'i1@example.test', 'in', null, null, '2026-01-01')`);
    // F-1354: 0036까지만 올린다 — 0037 이후가 생겨도 ‘마지막 적용 = 0036’ 되돌리기 단언이 성립한다
    const dir36 = upTo(36);
    await migrate(owner.db, { migrationsFolder: dir36 });
    rmSync(dir36, { recursive: true, force: true });
    app = createDb(pg.uri('neodb_app'), 2);
  });
  afterAll(async () => {
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('값 목록이 domain과 같다', () => {
    expect([...ADMIN_REQUEST_KINDS_DB]).toEqual([...ADMIN_REQUEST_KINDS]);
    expect([...ADMIN_REQUEST_STATUSES_DB]).toEqual([...ADMIN_REQUEST_STATUSES]);
    expect([...PROJECT_KINDS_DB]).toEqual([...PROJECT_KINDS]);
  });

  it('[N-03] 올리기 — 계정에 있던 사업 ID는 자리 행(이름 = ID)이 되고 계정 값은 그대로, 외래 키가 걸린다', async () => {
    const { rows } = await owner.pool.query("select id, name, kind, date_from::text f, date_to::text t, systems, created_by from org.projects order by id");
    expect(rows).toEqual([
      { id: 'PJ-01', name: 'PJ-01', kind: 'out', f: '2026-06-01', t: '2027-01-31', systems: [], created_by: 'migration-0036' },
      { id: 'PJ-02', name: 'PJ-02', kind: 'aud', f: '2026-11-01', t: '2026-12-15', systems: [], created_by: 'migration-0036' },
    ]);
    const us = await owner.pool.query("select id, project_id from iam.users order by id");
    expect(us.rows).toEqual([{ id: 'a1', project_id: 'PJ-02' }, { id: 'i1', project_id: null }, { id: 'o1', project_id: 'PJ-01' }, { id: 'o2', project_id: 'PJ-01' }]);
    expect(await pgErr(owner.pool.query("update iam.users set project_id = 'PJ-99' where id = 'i1'"))).toBe('23503 users_project_id_projects_id_fk');
  });

  it('[N-03] 사업 제약 — 구분 · 기간 · 종료 사유 짝, 앱 계정은 지우지 못하고 기간 연장 · 종료만', async () => {
    const ins = "insert into org.projects (id, name, kind, date_from, date_to, systems) values";
    expect(await pgErr(app.pool.query(`${ins} ('PJ-03', '3단계', 'in', '2027-01-01', '2027-06-30', '{ERP}')`))).toBe('23514 projects_kind_ck');
    expect(await pgErr(app.pool.query(`${ins} ('PJ-03', '3단계', 'out', '2027-01-01', '2026-06-30', '{ERP}')`))).toBe('23514 projects_dates_ck');
    expect(await pgErr(app.pool.query(`${ins} ('PJ-03', '3단계', 'out', '2027-01-01', '2027-06-30', '{ERP}')`))).toBe('ok');
    expect(await pgErr(app.pool.query("update org.projects set ended_at = current_date where id = 'PJ-03'"))).toBe('23514 projects_end_ck');
    expect(await pgErr(app.pool.query("update org.projects set ended_at = current_date, end_why = '종료', date_to = '2027-07-31', rev = rev + 1 where id = 'PJ-03'"))).toBe('ok');
    expect(await pgErr(app.pool.query("update org.projects set kind = 'aud' where id = 'PJ-03'"))).toBe('42501');
    expect(await pgErr(app.pool.query("delete from org.projects where id = 'PJ-03'"))).toBe('42501');
    // 앱 계정은 계정의 사업 연결을 풀 수 있다(내부 계정 — N-06)
    expect(await pgErr(app.pool.query("update iam.users set project_id = null where id = 'o2'"))).toBe('ok');
  });

  it('[D-017][D-123-7] 관리 변경 요청 제약 — 종류 · 상태 · 받는 사람 · 처리 시각 · 거절 사유 · 기한 · 사람마다 하나', async () => {
    const q = (s: string) => pgErr(app.pool.query(s));
    expect(await q(`${AR} ('AR-001', 'policy_loosen', 'adm', null, '결재 정책 — 자기 승인 허용', '소규모 기관', '{"selfAppr":false}', '{"selfAppr":true}', ${later})`)).toBe('ok');
    expect(await q(`${AR} ('AR-002', 'policy_loosen', 'adm', 'own', 't', 'w', '{}', '{}', ${later})`)).toBe('23514 admin_requests_target_ck');
    expect(await q(`${AR} ('AR-002', 'role_grant', 'adm', null, 't', 'w', '{}', '{}', ${later})`)).toBe('23514 admin_requests_target_ck');
    expect(await q(`${AR} ('AR-002', 'role', 'adm', 'mod', 't', 'w', '{}', '{}', ${later})`)).toBe('23514 admin_requests_kind_ck');
    expect(await q(`${AR} ('AR-002', 'role_grant', 'adm', 'mod', 't', '', '{}', '{}', ${later})`)).toBe('23514 admin_requests_why_ck');
    expect(await q(`${AR} ('AR-002', 'role_grant', 'adm', 'mod', 't', 'w', '{}', '{}', now() - interval '1 second')`)).toBe('23514 admin_requests_until_ck');
    expect(await q(`${AR} ('AR-001', 'role_grant', 'adm', 'mod', 't', 'w', '{}', '{}', ${later})`)).toBe('23505 admin_requests_no_uq');
    expect(await q(`${AR} ('AR-002', 'role_grant', 'adm', 'mod', '역할 부여 — 모델러: DA', 'w', '{"roles":["modeler"]}', '{"roles":["modeler","da"]}', ${later})`)).toBe('ok');
    // 받는 사람마다 대기 역할 요청은 하나 · 이름 · 부서 수정은 사람마다 하나(→ 409 pending_exists)
    expect(await q(`${AR} ('AR-003', 'role_widen', 'adm', 'mod', 't', 'w', '{}', '{}', ${later})`)).toBe('23505 admin_requests_role_open_uq');
    expect(await q(`${AR} ('AR-003', 'profile', 'mod', 'mod', '이름 · 부서 수정', '부서 이동', '{"name":"모","org":"a"}', '{"name":"모","org":"b"}', ${later})`)).toBe('ok');
    expect(await q(`${AR} ('AR-004', 'profile', 'mod', 'mod', 't', 'w', '{}', '{}', ${later})`)).toBe('23505 admin_requests_profile_open_uq');
    // 상태 — 끝나면 처리 시각 필수, 거절은 사유 필수
    expect(await q("update org.admin_requests set status = 'ok' where no = 'AR-002'")).toBe('23514 admin_requests_decided_ck');
    expect(await q("update org.admin_requests set status = 'no', decided_at = now(), decided_by = 'own' where no = 'AR-002'")).toBe('23514 admin_requests_reject_ck');
    expect(await q("update org.admin_requests set status = 'done', decided_at = now() where no = 'AR-002'")).toBe('23514 admin_requests_status_ck');
    expect(await q("update org.admin_requests set status = 'no', decided_at = now(), decided_by = 'own', reject_why = '근거 부족', rev = rev + 1 where no = 'AR-002'")).toBe('ok');
    // 끝난 요청은 대기 하나 규칙에서 빠진다 — 같은 사람에게 다시 요청할 수 있다
    expect(await q(`${AR} ('AR-005', 'role_widen', 'adm', 'mod', 't', 'w', '{}', '{}', ${later})`)).toBe('ok');
  });

  it('[D-017] 앱 계정은 요청의 before · after · 신청자 · 받는 사람 · 기한을 바꾸거나 지우지 못한다 — 상태 칸만', async () => {
    const q = (s: string) => pgErr(app.pool.query(s));
    for (const set of ["after = '{}'", "before = '{}'", "requester = 'x'", "target = 'x'", "until = now() + interval '30 days'", "kind = 'profile'"]) {
      expect(await q(`update org.admin_requests set ${set} where no = 'AR-001'`), set).toBe('42501');
    }
    expect(await q("delete from org.admin_requests where no = 'AR-001'")).toBe('42501');
    expect(await q("update org.admin_requests set status = 'withdrawn', decided_at = now(), decided_by = 'adm', rev = rev + 1 where no = 'AR-001'")).toBe('ok');
    const { rows } = await app.pool.query("select nextval('org.admin_request_seq')::int n");
    expect(rows[0].n).toBe(1);
  });

  it('[F-779] 기관 정보 — 한 행만 · 길이, 앱 계정이 저장 · 수정', async () => {
    const q = (s: string) => pgErr(app.pool.query(s));
    expect(await q("insert into org.info (id, name, dict_name) values (2, '기관', '사전')")).toBe('23514 info_one_row_ck');
    expect(await q("insert into org.info (name, dict_name) values ('', '사전')")).toBe('23514 info_len_ck');
    expect(await q("insert into org.info (name, dict_name, updated_by) values ('한국데이터진흥원', 'KDA 표준사전', 'adm')")).toBe('ok');
    expect(await q("insert into org.info (name, dict_name) values ('다른', '사전')")).toBe('23505 info_pkey');
    expect(await q("update org.info set dict_name = 'KDA 사전', rev = rev + 1, updated_at = now() where id = 1")).toBe('ok');
    expect(await q("delete from org.info")).toBe('42501');
  });
  // 마지막에 둔다 — 성공하면 org 스키마를 지운다
  it('[F-1354][TP4101-05] 되돌리기(rollback/0036-down.sql) — 마지막 적용이 0036(시각 · 해시)이 아니면 아무것도 바꾸지 않고 멈춘다, 맞으면 org를 떼고 기록을 뺀다', async () => {
    const sql = readFileSync(fileURLToPath(new URL('../../rollback/0036-down.sql', import.meta.url)), 'utf8');
    const run = async (): Promise<string> => {
      const c = await owner.pool.connect();
      try { await c.query(sql); return 'ok'; } catch (e) { await c.query('ROLLBACK'); return String((e as Error).message); } finally { c.release(); }
    };
    const orgExists = async () => (await owner.pool.query("select count(*)::int n from information_schema.schemata where schema_name = 'org'")).rows[0].n as number;
    const last = async () => (await owner.pool.query('select hash, created_at::text c from drizzle.__drizzle_migrations order by created_at desc limit 1')).rows[0] as { hash: string; c: string };
    const real = await last();
    // 0036 뒤에 다른 마이그레이션이 적용된 DB
    await owner.pool.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('later', 9999999999999)");
    expect(await run()).toMatch(/0036/);
    expect(await orgExists()).toBe(1);
    expect(await owner.pool.query("delete from drizzle.__drizzle_migrations where hash = 'later'")).toBeTruthy();
    // 시각은 같고 해시가 다른 0036(다른 파일)
    await owner.pool.query("update drizzle.__drizzle_migrations set hash = 'other' where created_at = $1", [real.c]);
    expect(await run()).toMatch(/0036/);
    expect(await orgExists()).toBe(1);
    await owner.pool.query("update drizzle.__drizzle_migrations set hash = $1 where created_at = $2", [real.hash, real.c]);
    expect(await run()).toBe('ok');
    expect(await orgExists()).toBe(0);
    expect((await last()).c).not.toBe(real.c);
  });
});
