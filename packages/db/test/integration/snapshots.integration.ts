import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ownerPreflight } from '../../src/roles.js';
import { ensureArea, hashOf, insertSnapshot } from './snapshot-fixture.js';

// T-P2-601 마이그레이션 0009 통합 시험 — 소유 계정으로 0000 ~ 0009를 적용한 뒤 앱 계정(API · collab · worker가 붙는 계정)으로 쓴다.
// 스냅샷 불변 트리거 · 버전 고정 칸 제약 · model 문서 스냅샷 필수 · outputs.exports 칸 · 전이 · 권한.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

const FREEZE = (o: Record<string, unknown> = {}) => ({
  frozen_seq: 41, frozen_hash: hashOf('f'), frozen_at: '2026-12-08T01:00:00Z', frozen_by: 'tmod', freeze_key: 'idem-1', freeze_expires_at: '2026-12-08T01:10:00Z', ...o,
});
const setCols = (o: Record<string, unknown>) => {
  const ks = Object.keys(o);
  return { sql: ks.map((k, i) => `${k} = $${i + 3}`).join(', '), vals: ks.map((k) => o[k]) };
};

describe('스냅샷 · 고정 · 산출물 기록(0009)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let su: Conn;
  let area: string;

  const updVer = (c: Conn, areaId: string, o: Record<string, unknown>, ver = 1) => {
    const s = setCols(o);
    return c.pool.query(`update model.model_versions set ${s.sql} where area_id = $1 and ver = $2`, [areaId, ver, ...s.vals]);
  };
  const modelDoc = (c: Conn, id: string, snap: { id: string | null; hash: string | null }, type = 'model') =>
    c.pool.query(
      `insert into appr.documents (id, type, line, req, key, why, system_code, area, model_ver, snapshot_id, snapshot_hash)
       values ($1, $2, '{da}', 'tmod', $3, '확정 신청', $4, $5, $6, $7, $8)`,
      type === 'model' ? [id, type, `model:${id}`, 'SNAP', area, 1, snap.id, snap.hash] : [id, type, `dict:${id}`, null, null, null, snap.id, snap.hash],
    );
  const exportRow = (o: Record<string, unknown> = {}) => ({
    kind: 'ddl', system_code: 'SNAP', area_id: area, ver: 1, basis_kind: 'confirmed', doc_id: null, dbms: 'Oracle', preset: 'create',
    type_rules_ver: 0, naming_template_id: 'default', naming_template_ver: 1, renderer_ver: 1, file_name: 'SNAP_v1.sql', by: 'tmod', ...o,
  });
  const insExport = (c: Conn, o: Record<string, unknown>) => {
    const ks = Object.keys(o);
    return c.pool.query<{ id: string }>(
      `insert into outputs.exports (${ks.join(', ')}) values (${ks.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      ks.map((k) => (Array.isArray(o[k]) || typeof o[k] !== 'object' || o[k] === null ? o[k] : JSON.stringify(o[k]))),
    );
  };

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    su = createDb(pg.superUri(), 1);
    area = await ensureArea(app.pool);
  });
  afterAll(async () => {
    for (const c of [app, ro, su, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[RP-R01] 0000 ~ 0009 적용 — model.snapshots · outputs.exports가 있고 소유는 neodb_owner · 소유 사전 점검 통과', async () => {
    const { rows } = await su.pool.query<{ t: string; o: string }>(
      `select n.nspname || '.' || c.relname as t, pg_get_userbyid(c.relowner) as o from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where (n.nspname = 'outputs' or (n.nspname = 'model' and c.relname = 'snapshots')) and c.relkind = 'r' order by 1`);
    expect(rows).toEqual([{ t: 'model.snapshots', o: 'neodb_owner' }, { t: 'outputs.exports', o: 'neodb_owner' }]);
    const s = await su.pool.query<{ o: string }>("select pg_get_userbyid(nspowner) as o from pg_namespace where nspname = 'outputs'");
    expect(s.rows[0]!.o).toBe('neodb_owner');
    const j = await owner.pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(j.rows[0]!.n).toBeGreaterThanOrEqual(10);
    await expect(ownerPreflight(owner.pool)).resolves.toBeUndefined();
    const cols = await su.pool.query<{ c: string }>(
      "select string_agg(column_name, ',' order by ordinal_position) as c from information_schema.columns where table_schema = 'model' and table_name = 'model_versions'");
    expect(cols.rows[0]!.c).toContain('frozen_seq,frozen_hash,frozen_at,frozen_by,freeze_key,freeze_expires_at,snapshot_id');
  });

  it('[RP-R01] 스냅샷 불변 — 앱 계정은 넣기만(UPDATE · DELETE 권한 없음 42501), 소유 계정도 트리거가 막는다(23001 · TRUNCATE 포함)', async () => {
    const s = await insertSnapshot(app.pool, { areaId: area });
    expect(await pgErr(app.pool.query('update model.snapshots set seq = 2 where id = $1', [s.id]))).toBe('42501');
    expect(await pgErr(app.pool.query('delete from model.snapshots where id = $1', [s.id]))).toBe('42501');
    expect(await pgErr(owner.pool.query('update model.snapshots set seq = 2 where id = $1', [s.id]))).toBe('23001');
    expect(await pgErr(owner.pool.query("update model.snapshots set body = '{}'::jsonb where id = $1", [s.id]))).toBe('23001');
    expect(await pgErr(owner.pool.query('delete from model.snapshots where id = $1', [s.id]))).toBe('23001');
    expect(await pgErr(owner.pool.query('truncate model.snapshots cascade'))).toBe('23001');
    const left = await ro.pool.query<{ seq: string }>('select seq from model.snapshots where id = $1', [s.id]);
    expect(left.rows).toEqual([{ seq: '1' }]);
    expect(await pgErr(ro.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by) values ($1, 1, $2, '{}', 1, 'x')", [area, hashOf('ro')]))).toBe('25006'); // 읽기 전용 계정은 읽기 전용 트랜잭션이 기본(0002) — 권한(SELECT만)은 아래 권한 표 시험
  });

  it('[RP-R01][TP2601-03][TP2601-04] 스냅샷 칸 제약 — 같은 내용 재신청도 새 행 · 해시 64자 · 없는 버전 · 명명 템플릿 짝 · 본문은 객체 · 비교 기준(직전 확정본) 짝', async () => {
    const h = hashOf('dup');
    const first = await insertSnapshot(app.pool, { areaId: area, hash: h, seq: 5 });
    // [TP2601-03] 회수 · 반려 뒤 같은 내용으로 다시 신청하면 새 행(자기 고정 순번 · 산출 판) — (영역, 버전, 해시) 고유 없음
    const again = await insertSnapshot(app.pool, { areaId: area, hash: h, seq: 9 });
    expect(again.id).not.toBe(first.id);
    const uq = await su.pool.query<{ n: number }>("select count(*)::int n from pg_constraint where conname = 'snapshots_area_ver_hash_uq'");
    expect(uq.rows[0]!.n).toBe(0);
    // [TP2601-04] 비교 기준 = 제출 버전의 직전 확정본(base_ver · base_hash 둘 다 또는 둘 다 없음, base_ver < ver)
    const ins = (base: [number | null, string | null], ver = 1) => app.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by, base_ver, base_hash, check_ver) values ($1, $2, $3, '{}', 1, 'x', $4, $5, 3)", [area, ver, hashOf(String(Math.random())), base[0], base[1]]);
    expect(await pgErr(ins([null, hashOf('b')]))).toBe('23514 snapshots_base_ck');
    expect(await pgErr(ins([1, hashOf('b')]))).toBe('23514 snapshots_base_ck');
    expect(await pgErr(ins([null, null]))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by, origin) values ($1, 1, $2, '{}', 1, 'x', 'import')", [area, hashOf('o')]))).toBe('23514 snapshots_origin_ck');
    expect(await pgErr(insertSnapshot(app.pool, { areaId: area, hash: 'sha256:abc' }))).toBe('23514 snapshots_hash_ck');
    expect(await pgErr(insertSnapshot(app.pool, { areaId: area, ver: 9 }))).toBe('23503 snapshots_version_fk');
    expect(await pgErr(insertSnapshot(app.pool, { areaId: area, seq: -1 }))).toBe('23514 snapshots_seq_ck');
    expect(await pgErr(app.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by, naming_template_id, check_ver) values ($1, 1, $2, '{}', 1, 'x', 'default', 3)", [area, hashOf('n')]))).toBe('23514 snapshots_naming_ck');
    expect(await pgErr(app.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by, naming_template_id, naming_template_ver, check_ver) values ($1, 1, $2, '{}', 1, 'x', 'default', 1, 3)", [area, hashOf('n2')]))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into model.snapshots (area_id, ver, hash, body, seq, by) values ($1, 1, $2, '[]', 1, 'x')", [area, hashOf('arr')]))).toBe('23514 snapshots_body_ck');
  });

  it('[RP-R01] 고정 칸 — 여섯 칸이 함께(하나라도 비면 23514 — NULL 비교 구멍 없음) · 만료 > 고정 시각 · edit에서만', async () => {
    const a = await ensureArea(app.pool);
    expect(await pgErr(updVer(app, a, FREEZE()))).toBe('ok');
    expect(await pgErr(updVer(app, a, { frozen_seq: null, frozen_hash: null, frozen_at: null, frozen_by: null, freeze_key: null, freeze_expires_at: null }))).toBe('ok');
    for (const k of ['frozen_seq', 'frozen_hash', 'frozen_at', 'frozen_by', 'freeze_key', 'freeze_expires_at']) {
      expect(await pgErr(updVer(app, a, FREEZE({ [k]: null }))), k).toBe('23514 model_versions_freeze_ck');
    }
    expect(await pgErr(updVer(app, a, FREEZE({ freeze_expires_at: '2026-12-08T01:00:00Z' })))).toBe('23514 model_versions_freeze_ck');
    expect(await pgErr(updVer(app, a, FREEZE({ frozen_hash: 'ABC' })))).toBe('23514 model_versions_freeze_ck');
    expect(await pgErr(updVer(app, a, FREEZE({ frozen_seq: -1 })))).toBe('23514 model_versions_freeze_ck');
    expect(await pgErr(updVer(app, a, FREEZE({ freeze_key: 'k'.repeat(129) })))).toBe('23514 model_versions_freeze_ck');
    expect(await pgErr(updVer(app, a, FREEZE({ frozen_by: '  ' })))).toBe('23514 model_versions_freeze_ck');
    // review로 가면서 고정 칸을 남기면 거부, 스냅샷 없이 review도 거부
    const s = await insertSnapshot(app.pool, { areaId: a, seq: 41 });
    expect(await pgErr(updVer(app, a, { ...FREEZE(), state: 'review', snapshot_id: s.id }))).toBe('23514 model_versions_freeze_edit_ck');
    expect(await pgErr(updVer(app, a, { state: 'review' }))).toBe('23514 model_versions_snapshot_ck');
  });

  it('[RP-R01] 버전 ↔ 스냅샷 — review · confirmed는 같은 (영역, 버전)의 스냅샷 필수 · edit은 없음(반려 · 회수 때 비움)', async () => {
    const a = await ensureArea(app.pool);
    const b = await ensureArea(app.pool);
    const other = await insertSnapshot(app.pool, { areaId: b });
    expect(await pgErr(updVer(app, a, { state: 'review', snapshot_id: other.id }))).toBe('23503 model_versions_snapshot_fk');
    const s = await insertSnapshot(app.pool, { areaId: a });
    expect(await pgErr(updVer(app, a, { snapshot_id: s.id }))).toBe('23514 model_versions_snapshot_ck');
    expect(await pgErr(updVer(app, a, { state: 'review', snapshot_id: s.id }))).toBe('ok');
    expect(await pgErr(updVer(app, a, { state: 'edit' }))).toBe('23514 model_versions_snapshot_ck');
    expect(await pgErr(updVer(app, a, { state: 'edit', snapshot_id: null }))).toBe('ok');
    expect(await pgErr(updVer(app, a, { state: 'confirmed', snapshot_id: s.id }))).toBe('ok');
    // 스냅샷이 있는 버전은 지울 수 없다(no action — 결재 문서가 가리키는 감사 근거)
    expect(await pgErr(app.pool.query('delete from model.model_versions where area_id = $1', [a]))).toMatch(/^23503/);
  });

  it('[RP-R01] 결재 문서 — model은 스냅샷 · 해시 필수(해시가 스냅샷과 같아야 함), dict는 둘 다 없음', async () => {
    const s = await insertSnapshot(app.pool, { areaId: area });
    expect(await pgErr(modelDoc(app, 'M-0', { id: null, hash: null }))).toBe('23514 documents_snapshot_ck');
    expect(await pgErr(modelDoc(app, 'M-1', { id: s.id, hash: null }))).toBe('23514 documents_snapshot_ck');
    expect(await pgErr(modelDoc(app, 'M-2', { id: s.id, hash: hashOf('other') }))).toBe('23503 documents_snapshot_fk');
    expect(await pgErr(modelDoc(app, 'M-3', { id: s.id, hash: s.hash }))).toBe('ok');
    expect(await pgErr(modelDoc(app, 'D-1', { id: s.id, hash: s.hash }, 'dict'))).toBe('23514 documents_snapshot_ck');
    expect(await pgErr(modelDoc(app, 'D-2', { id: null, hash: null }, 'dict'))).toBe('ok');
    const t = await su.pool.query<{ n: number }>("select count(*)::int as n from pg_tables where schemaname = 'appr' and tablename = 'doc_snapshots'");
    expect(t.rows[0]!.n).toBe(0);
  });

  it('[RP-R01] 산출물 기록 칸 — 스냅샷 · 해시 짝 · 제출 사본은 문서 필수 · DDL은 preset 필수 · 개인정보 컬럼은 사유 필수 · done은 파일 해시 · 크기 필수', async () => {
    const s = await insertSnapshot(app.pool, { areaId: area });
    const base = exportRow({ snapshot_id: s.id, snapshot_hash: s.hash });
    expect(await pgErr(insExport(app, base))).toBe('ok');
    expect(await pgErr(insExport(app, { ...base, snapshot_hash: hashOf('x') }))).toBe('23503 exports_snapshot_fk');
    expect(await pgErr(insExport(app, { ...base, basis_kind: 'review' }))).toBe('23514 exports_basis_ck');
    expect(await pgErr(insExport(app, { ...base, basis_kind: 'work' }))).toBe('23514 exports_basis_ck');
    expect(await pgErr(insExport(app, { ...base, doc_id: 'NO-DOC' }))).toBe('23503 exports_doc_fk');
    expect(await pgErr(insExport(app, { ...base, preset: null }))).toBe('23514 exports_preset_ck');
    expect(await pgErr(insExport(app, { ...base, kind: 'table_def' }))).toBe('23514 exports_preset_ck');
    expect(await pgErr(insExport(app, { ...base, kind: 'table_def', preset: null }))).toBe('ok');
    expect(await pgErr(insExport(app, { ...base, pii_cols: ['EMP.JUMIN_NO'] }))).toBe('23514 exports_pii_reason_ck');
    expect(await pgErr(insExport(app, { ...base, pii_cols: ['EMP.JUMIN_NO'], reason: '감리 제출' }))).toBe('ok');
    expect(await pgErr(insExport(app, { ...base, status: 'done' }))).toBe('23514 exports_done_ck');
    expect(await pgErr(insExport(app, { ...base, status: 'done', file_sha256: hashOf('file'), bytes: 120, line_count: 9 }))).toBe('ok');
    expect(await pgErr(insExport(app, { ...base, dbms: 'Sybase' }))).toBe('23514 exports_dbms_ck');
    expect(await pgErr(insExport(app, { ...base, file_sha256: 'zz' }))).toBe('23514 exports_hash_ck');
    expect(await pgErr(insExport(app, { ...base, renderer_ver: 0 }))).toBe('23514 exports_ver_ck');
    const d = await su.pool.query<{ d: string }>("select column_default as d from information_schema.columns where table_schema = 'outputs' and table_name = 'exports' and column_name = 'status'");
    expect(d.rows[0]!.d).toContain('queued');
  });

  it('[RP-R01] 산출물 전이 — queued → running → done만, 끝난 행 · 다른 칸은 고정, 지우기 없음(앱 = 권한 42501, 소유 = 트리거 23001)', async () => {
    const s = await insertSnapshot(app.pool, { areaId: area });
    const { rows } = await insExport(app, exportRow({ snapshot_id: s.id, snapshot_hash: s.hash }));
    const id = rows[0]!.id;
    expect(await pgErr(app.pool.query("update outputs.exports set file_name = 'x.sql' where id = $1", [id]))).toBe('42501');
    expect(await pgErr(owner.pool.query("update outputs.exports set file_name = 'x.sql' where id = $1", [id]))).toBe('23001');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'running' where id = $1", [id]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'queued' where id = $1", [id]))).toBe('23001');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'done' where id = $1", [id]))).toBe('23514 exports_done_ck');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'done', file_key = 'out/a.sql', file_sha256 = $2, bytes = 10, line_count = 2 where id = $1", [id, hashOf('f')]))).toBe('ok');
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'failed' where id = $1", [id]))).toBe('23001');
    expect(await pgErr(app.pool.query('update outputs.exports set bytes = 11 where id = $1', [id]))).toBe('23001');
    expect(await pgErr(app.pool.query('delete from outputs.exports where id = $1', [id]))).toBe('42501');
    expect(await pgErr(owner.pool.query('delete from outputs.exports where id = $1', [id]))).toBe('23001');
    const q = await insExport(app, exportRow({ snapshot_id: s.id, snapshot_hash: s.hash }));
    expect(await pgErr(app.pool.query("update outputs.exports set status = 'failed' where id = $1", [q.rows[0]!.id]))).toBe('ok');
  });

  it('[RP-R01] 권한 표 — 스냅샷 앱 SELECT · INSERT, 산출물 앱 SELECT · INSERT + 칸 UPDATE(상태 · 파일), 읽기 전용 SELECT, 백업 역할 없음', async () => {
    const priv = async (role: string, t: string) => {
      const { rows } = await su.pool.query<{ p: string }>(
        `select string_agg(p, ',' order by p) as p from unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p where has_table_privilege($1, $2, p)`, [role, t]);
      return rows[0]!.p ?? '';
    };
    expect(await priv('neodb_app', 'model.snapshots')).toBe('INSERT,SELECT');
    expect(await priv('neodb_ro', 'model.snapshots')).toBe('SELECT');
    expect(await priv('neodb_backup', 'model.snapshots')).toBe('');
    expect(await priv('neodb_app', 'outputs.exports')).toBe('INSERT,SELECT');
    expect(await priv('neodb_ro', 'outputs.exports')).toBe('SELECT');
    expect(await priv('neodb_backup', 'outputs.exports')).toBe('');
    const { rows } = await su.pool.query<{ c: string }>(
      `select string_agg(column_name, ',' order by column_name) as c from information_schema.columns
        where table_schema = 'outputs' and table_name = 'exports' and has_column_privilege('neodb_app', 'outputs.exports', column_name, 'UPDATE')`);
    expect(rows[0]!.c).toBe('bytes,file_key,file_sha256,line_count,render_meta,render_nonce,status');
    const u = await su.pool.query<{ app: boolean; ro: boolean; bk: boolean }>(
      "select has_schema_privilege('neodb_app', 'outputs', 'USAGE') app, has_schema_privilege('neodb_ro', 'outputs', 'USAGE') ro, has_schema_privilege('neodb_backup', 'outputs', 'USAGE') bk");
    expect(u.rows[0]).toEqual({ app: true, ro: true, bk: false });
    // 버전 고정 칸은 앱이 쓴다(API 트랜잭션 · collab 만료 해제)
    expect(await priv('neodb_app', 'model.model_versions')).toContain('UPDATE');
  });
});
