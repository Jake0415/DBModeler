import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { ADMIN_REQUEST_KINDS, APPR_HIST_ACTS, DELEG_END_KINDS, OPS_GOAL_DEFAULT, OPS_GOAL_LIMITS } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { DELEG_END_KINDS_DB } from '../../src/schema-deleg.js';
import type { Pool } from 'pg';

// T-P4-201 — 0038 위임 · 운영 목표 · 역할 변경 요청 · 인계 이력: 0037까지 쓰던 DB를 지우지 않고 올리고, 제약 · 앱 계정 권한 · 되돌리기를 확인한다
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
/** 0038까지만 올린 마이그레이션 폴더 — 0039 이후가 생겨도 ‘마지막 적용 = 0038’ 되돌리기 단언이 성립한다(F-1354와 같은 방식) */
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

describe('T-P4-201 위임 · 운영 목표 · 역할 변경 요청 · 인계 이력 스키마(0038)', () => {
  let pg: RolePg, owner: Conn, app: Conn, ro: Conn;
  const q = (s: string, v?: unknown[]) => pgErr(app.pool.query(s, v));
  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    const d37 = upTo(37);
    await migrate(owner.db, { migrationsFolder: d37 });
    rmSync(d37, { recursive: true, force: true });
    // 0037까지의 DB — 계정 · 정책 판 · 결재 문서 · 이력 · 이름 · 부서 수정 요청이 있다
    await owner.pool.query(`insert into iam.users (id, name, mail) values ('tda', 'DA', 'tda@example.test'), ('tda2', 'DA2', 'tda2@example.test'), ('tmod', '모델러', 'tmod@example.test')`);
    await owner.pool.query(`insert into appr.org_policies (ver, final_dict, self_appr, why) values (1, true, false, '처음')`);
    await owner.pool.query(`insert into appr.documents (id, type, line, req, key, why) values ('D-201', 'dict', '{da,final}', 'tmod', 'dict:201', '시험')`);
    await owner.pool.query(`insert into appr.doc_history (doc_id, step, act, who, why) values ('D-201', 'da', 'comment', 'tda', '의견')`);
    await owner.pool.query(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until) values ('AR-001', 'profile', 'tmod', 'tmod', '이름', '사유', '{"name":"a","org":"b"}', '{"name":"c","org":"b"}', now() + interval '7 days')`);
    const d38 = upTo(38);
    await migrate(owner.db, { migrationsFolder: d38 });
    rmSync(d38, { recursive: true, force: true });
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
  });
  afterAll(async () => {
    await ro?.pool.end();
    await app?.pool.end();
    await owner?.pool.end();
    await pg?.container.stop();
  });

  it('[F-1357] 앞 판 정책 행에 운영 목표 기본값(90% · 3일)이 채워지고, 범위 밖은 제약이 막는다(domain OPS_GOAL_LIMITS와 같음)', async () => {
    const r = await owner.pool.query('select goal_pct, sla_days from appr.org_policies where ver = 1');
    expect(r.rows[0]).toEqual({ goal_pct: OPS_GOAL_DEFAULT.goalPct, sla_days: OPS_GOAL_DEFAULT.slaDays });
    const ins = (g: number, s: number, v: number) => q(`insert into appr.org_policies (ver, final_dict, self_appr, goal_pct, sla_days) values ($1, true, false, $2, $3)`, [v, g, s]);
    expect(await ins(OPS_GOAL_LIMITS.goalPct.min - 1, 3, 2)).toBe('23514 org_policies_goal_ck');
    expect(await ins(90, OPS_GOAL_LIMITS.slaDays.max + 1, 2)).toBe('23514 org_policies_goal_ck');
    expect(await ins(OPS_GOAL_LIMITS.goalPct.max, OPS_GOAL_LIMITS.slaDays.min, 2)).toBe('ok');
  });

  it('[BH-mypage-024][BH-mypage-028] 위임 — 자기 자신 · 거꾸로 된 기간 · 끝 표시 짝을 막고, 사람마다 열린 위임은 하나', async () => {
    const ins = (u: string, to: string, f: string, t: string) => q(`insert into iam.delegations (user_id, to_id, date_from, date_until, created_by) values ($1, $2, $3, $4, $1)`, [u, to, f, t]);
    expect(await ins('tda', 'tda', '2026-12-14', '2026-12-20')).toBe('23514 delegations_not_self_ck');
    expect(await ins('tda', 'tda2', '2026-12-20', '2026-12-14')).toBe('23514 delegations_period_ck');
    expect(await ins('tda', 'tda2', '2026-12-14', '2026-12-20')).toBe('ok');
    expect(await ins('tda', 'tda2', '2026-12-21', '2026-12-22')).toBe('23505 delegations_open_uq');
    expect(await q(`update iam.delegations set ended_at = now() where user_id = 'tda'`)).toBe('23514 delegations_end_ck');
    expect(await q(`update iam.delegations set ended_at = now(), end_kind = 'gone' where user_id = 'tda'`)).toBe('23514 delegations_end_kind_ck');
    // 끝내면(replaced) 새 위임을 넣을 수 있다 — 끝난 행은 이력으로 남는다
    expect(await q(`update iam.delegations set ended_at = now(), ended_by = 'tda', end_kind = 'replaced', rev = rev + 1 where user_id = 'tda' and ended_at is null`)).toBe('ok');
    expect(await ins('tda', 'tda2', '2026-12-21', '2026-12-22')).toBe('ok');
    expect((await app.pool.query(`select count(*)::int n from iam.delegations where user_id = 'tda'`)).rows[0].n).toBe(2);
  });

  it('위임 권한 — 앱 계정은 지우거나 기간 · 사람을 고칠 수 없다(끝내기 칸만), 읽기 전용 계정은 읽기만', async () => {
    expect(await q(`delete from iam.delegations`)).toBe('42501');
    expect(await q(`update iam.delegations set to_id = 'tmod'`)).toBe('42501');
    expect(await q(`update iam.delegations set date_until = '2027-01-01'`)).toBe('42501');
    expect((await ro.pool.query(`select count(*)::int n from iam.delegations`)).rows[0].n).toBeGreaterThan(0);
    // 읽기 전용 계정 — 연결이 읽기 전용 트랜잭션(25006)이고, 표 권한도 읽기만
    expect(await pgErr(ro.pool.query(`insert into iam.delegations (user_id, to_id, date_from, date_until, created_by) values ('tda2', 'tda', '2026-12-14', '2026-12-20', 'tda2')`))).toBe('25006');
    const priv = async (role: string, p: string) => (await owner.pool.query('select has_table_privilege($1, $2, $3) ok', [role, 'iam.delegations', p])).rows[0].ok as boolean;
    expect([await priv('neodb_ro', 'SELECT'), await priv('neodb_ro', 'INSERT'), await priv('neodb_ro', 'UPDATE'), await priv('neodb_ro', 'DELETE')]).toEqual([true, false, false, false]);
    expect([await priv('neodb_app', 'SELECT'), await priv('neodb_app', 'INSERT'), await priv('neodb_app', 'DELETE')]).toEqual([true, true, false]);
  });

  it('[F-1260][D-123-7] 역할 · 시스템 변경 요청(role_change)은 같은 표 — 받는 사람 = 신청자, 사람마다 대기 하나(둘째 23505)', async () => {
    const ins = (no: string, req: string, target: string) => q(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until) values ($1, 'role_change', $2, $3, '역할 · 담당 변경 요청', '사유', '{"roles":["modeler"],"systems":["ERP"],"areas":[]}', '{"want":"role","role":"da"}', now() + interval '7 days')`, [no, req, target]);
    expect(await ins('AR-002', 'tmod', 'tda')).toBe('23514 admin_requests_rolechg_target_ck');
    expect(await ins('AR-003', 'tmod', 'tmod')).toBe('ok');
    expect(await ins('AR-004', 'tmod', 'tmod')).toBe('23505 admin_requests_rolechg_open_uq');
    // 이름 · 부서 수정 대기(AR-001)와는 따로 센다 — 다른 종류
    expect((await app.pool.query(`select kind from org.admin_requests where requester = 'tmod' and status = 'wait' order by no`)).rows.map((r) => r.kind)).toEqual(['profile', 'role_change']);
    expect(await q(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until) values ('AR-005', 'nope', 'tmod', 'tmod', 't', 'w', '{}', '{}', now() + interval '1 day')`)).toBe('23514 admin_requests_kind_ck');
  });

  it('[F-1372] 사업 종료 인계 이력 act handover가 들어간다 — 값 목록은 domain APPR_HIST_ACTS + submit', async () => {
    expect(await q(`insert into appr.doc_history (doc_id, step, act, who, why) values ('D-201', 'da', 'handover', 'tda', '인계 — 원래 신청자 tmod → 인수자 tda2')`)).toBe('ok');
    const def = (await owner.pool.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'doc_history_act_ck'`)).rows[0].d as string;
    for (const a of [...APPR_HIST_ACTS, 'submit']) expect(def, a).toContain(`'${a}'`);
    const kinds = (await owner.pool.query(`select pg_get_constraintdef(oid) d from pg_constraint where conname = 'admin_requests_kind_ck'`)).rows[0].d as string;
    for (const k of ADMIN_REQUEST_KINDS) expect(kinds, k).toContain(`'${k}'`);
    expect([...DELEG_END_KINDS_DB]).toEqual([...DELEG_END_KINDS]);
  });

  // 마지막에 둔다 — 성공하면 0038 표 · 칸을 지운다
  it('되돌리기(rollback/0038-down.sql) — 마지막 적용이 0038이 아니거나 옛 제약이 받지 못하는 행(role_change · handover)이 있으면 멈추고, 맞으면 떼고 기록을 뺀다', async () => {
    const sql = readFileSync(fileURLToPath(new URL('../../rollback/0038-down.sql', import.meta.url)), 'utf8');
    const run = async (): Promise<string> => {
      const c = await owner.pool.connect();
      try { await c.query(sql); return 'ok'; } catch (e) { await c.query('ROLLBACK'); return String((e as Error).message); } finally { c.release(); }
    };
    const last = async () => (await owner.pool.query('select hash, created_at::text c from drizzle.__drizzle_migrations order by created_at desc limit 1')).rows[0] as { hash: string; c: string };
    expect(await last()).toEqual({ hash: '06a17375a9b38490ad78c48ed25c1f25fc7e030ec8a08c41d083dbcf92d34b4f', c: '1797142980495' });
    await owner.pool.query("insert into drizzle.__drizzle_migrations (hash, created_at) values ('later', 9999999999999)");
    expect(await run()).toMatch(/0038이 아닙니다/);
    await owner.pool.query("delete from drizzle.__drizzle_migrations where hash = 'later'");
    expect(await run()).toMatch(/role_change/);
    await owner.pool.query(`delete from org.admin_requests where kind = 'role_change'`);
    expect(await run()).toMatch(/handover/);
    // 멈춘 동안 아무것도 바뀌지 않았다
    expect((await owner.pool.query(`select count(*)::int n from iam.delegations`)).rows[0].n).toBe(2);
    await owner.pool.query(`delete from appr.doc_history where act = 'handover'`);
    expect(await run()).toBe('ok');
    expect((await owner.pool.query(`select to_regclass('iam.delegations') r`)).rows[0].r).toBeNull();
    expect((await owner.pool.query(`select count(*)::int n from information_schema.columns where table_schema = 'appr' and table_name = 'org_policies' and column_name in ('goal_pct', 'sla_days')`)).rows[0].n).toBe(0);
    expect(await q(`insert into appr.doc_history (doc_id, step, act, who) values ('D-201', 'da', 'handover', 'tda')`)).toBe('23514 doc_history_act_ck');
    expect((await last()).hash).toBe('1c3ee23d96ecefe17bcdaeb2b2634b470fa9b4dafd78964b0c8ef36fa9a82b17');
    // 이름 · 부서 수정 요청 · 의견 이력 · 정책 판은 그대로
    expect((await owner.pool.query(`select count(*)::int n from org.admin_requests where kind = 'profile'`)).rows[0].n).toBe(1);
    expect((await owner.pool.query(`select count(*)::int n from appr.doc_history where act = 'comment'`)).rows[0].n).toBe(1);
  });
});
