import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { intakeBatches, intakeBatchIssues, intakeModelDrafts } from '../../src/schema.js';

// T-P2-301 intake 스키마 · 마이그레이션 0008 통합 시험 — 소유 계정으로 0000 ~ 0008을 적용한 뒤 앱 계정(neodb_app)으로 쓴다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const SHA = 'ab'.repeat(32);

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    const c = x.code ? x : x.cause ?? {};
    return [c.code ?? 'unknown', c.constraint].filter(Boolean).join(' ');
  }
  return 'ok';
}

describe('intake 스키마(0008)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let area: string;

  const batch = (over: Partial<typeof intakeBatches.$inferInsert> = {}): typeof intakeBatches.$inferInsert => ({
    id: randomUUID(), kind: 'model_def', systemCode: 'ERP', areaName: '인사 가져오기', status: 'reading', by: 'tmod',
    fileName: '인사_정의서.xlsx', fileKey: `uploads/2026/12/${SHA}.xlsx`, fileSha256: SHA, fileBytes: 2048, ...over,
  });

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
    await owner.pool.query("insert into iam.users (id, name, mail) values ('tmod', '모델러', 'tmod@example.test')");
    await owner.pool.query("insert into catalog.naming_templates (id, ver, table_pattern, pk_pattern, fk_pattern, index_pattern, created_by) values ('default', 1, 'TB_%(EntityStdName)', 'x', 'y', 'z', 'tadm') on conflict do nothing");
    await app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('ERP', '전사자원', 'Oracle', 'ERP')");
    const r = await app.pool.query<{ id: string }>("insert into catalog.areas (system_code, name) values ('ERP', '인사') returning id");
    area = r.rows[0]!.id;
  });
  afterAll(async () => {
    for (const c of [app, ro, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[ARCH-13.7] 0000 ~ 0008 적용 — 세 표(+ 0023 사전 엑셀 일괄 다섯 표)가 intake 스키마에 neodb_owner 소유로 있다', async () => {
    const { rows } = await owner.pool.query<{ t: string; o: string }>(
      `select n.nspname || '.' || c.relname as t, pg_get_userbyid(c.relowner) as o from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'intake' and c.relkind = 'r' order by 1`);
    expect(rows.map((x) => x.t)).toEqual(['intake.batch_issues', 'intake.batches', 'intake.common_batch_rows', 'intake.common_batches', 'intake.dict_baseline_items', 'intake.dict_baselines', 'intake.dict_batch_holds', 'intake.dict_batch_rows', 'intake.dict_batches', 'intake.model_drafts']);
    expect(new Set(rows.map((x) => x.o))).toEqual(new Set(['neodb_owner']));
    const journal = JSON.parse(readFileSync(`${migrations}/meta/_journal.json`, 'utf8')) as { entries: Array<{ tag: string }> };
    expect(journal.entries.map((e) => e.tag)).toContain('0008_intake'); // 0009 이후(T-P2-601 스냅샷 · 산출물)가 더해져도 0008은 있다
    const j = await owner.pool.query<{ n: number }>('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(j.rows[0]!.n).toBeGreaterThanOrEqual(9);
  });

  it('[ARCH-13.7] 새 영역 묶음 — 기본 대상 new_area · rev 1 · progress 0, 기존 영역 묶음은 area_id · 기준 버전 고정', async () => {
    const [b] = await app.db.insert(intakeBatches).values(batch()).returning();
    expect(b).toMatchObject({ target: 'new_area', rev: 1, progress: 0, areaId: null, baseVer: null, baseSeq: null, errorCode: null });
    const [e] = await app.db.insert(intakeBatches).values(batch({ target: 'existing_area', areaId: area, areaName: null, baseVer: 1, baseSeq: 42,
      basis: { namingTemplateVer: 1, editionVer: null, rulesVer: null, dictRev: null } })).returning();
    expect(e).toMatchObject({ areaId: area, baseVer: 1, baseSeq: 42 });
  });

  it('[ARCH-13.7] 검사 — new_area인데 이름 없음 · 이름 100자 초과 · 해시 형식 · 상태 · 대상 · 종류 · 진행률 밖 값 거부', async () => {
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ areaName: null })))).toBe('23514 batches_area_name_ck');
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ areaName: '' })))).toBe('23514 batches_area_name_ck');
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ areaName: '가'.repeat(101) })))).toBe('23514 batches_area_name_ck');
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ fileSha256: SHA.toUpperCase() })))).toBe('23514 batches_sha256_ck');
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ fileSha256: 'ab' })))).toBe('23514 batches_sha256_ck');
    expect(await pgErr(app.pool.query("update intake.batches set status = 'done'"))).toBe('23514 batches_status_ck');
    expect(await pgErr(app.pool.query("update intake.batches set target = 'merge'"))).toBe('23514 batches_target_ck');
    expect(await pgErr(app.pool.query("update intake.batches set kind = 'csv'"))).toBe('23514 batches_kind_ck'); // 'ddl'은 T-P5-101(0043)부터 정식 종류
    expect(await pgErr(app.pool.query('update intake.batches set progress = 101'))).toBe('23514 batches_progress_ck');
    expect(await pgErr(app.pool.query('update intake.batches set file_bytes = -1'))).toBe('23514 batches_bytes_ck');
  });

  it('[ARCH-13.7] 외래 키 — 없는 시스템 · 사람 거부', async () => {
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ systemCode: 'NOPE' })))).toBe('23503 batches_system_fk');
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ by: 'ghost' })))).toBe('23503 batches_by_fk');
  });

  it('[ARCH-13.7] change_batch_id는 고유 — 변경 묶음 하나에 가져오기 묶음 하나', async () => {
    const cb = randomUUID();
    await app.pool.query("insert into model.change_batches (id, area_id, ver, kind, by, seq_from) values ($1, $2, 1, 'import_excel', 'tmod', 1)", [cb, area]);
    await app.db.insert(intakeBatches).values(batch({ status: 'applied', changeBatchId: cb }));
    expect(await pgErr(app.db.insert(intakeBatches).values(batch({ status: 'applied', changeBatchId: cb })))).toBe('23505 batches_change_batch_id_unique');
  });

  it('[ARCH-13.7] 문제 단계 밖 값 거부 · (batch_id, n) 기본 키', async () => {
    const [b] = await app.db.insert(intakeBatches).values(batch()).returning();
    await app.db.insert(intakeBatchIssues).values({ batchId: b!.id, n: 1, lv: 'err', whole: true, sheet: '테이블 설계', row: 1, col: '컬럼 타입', code: 'HEADER_MISSING', msg: '필수 열 ‘컬럼 타입’이 없습니다 — 1행 머리글을 양식대로 두세요', params: { label: '컬럼 타입' } });
    expect(await pgErr(app.db.insert(intakeBatchIssues).values({ batchId: b!.id, n: 2, lv: 'info', sheet: '', row: 0, col: '', code: 'X', msg: 'x' }))).toBe('23514 batch_issues_lv_ck');
    expect(await pgErr(app.db.insert(intakeBatchIssues).values({ batchId: b!.id, n: 1, lv: 'warn', sheet: '', row: 0, col: '', code: 'X', msg: 'x' }))).toBe('23505 batch_issues_pkey');
  });

  it('[ARCH-13.7] 권한 — 앱은 묶음 DELETE 거부 · 문제 · 초안 DELETE 성공, 읽기 전용은 쓰기 거부', async () => {
    const [b] = await app.db.insert(intakeBatches).values(batch()).returning();
    await app.db.insert(intakeBatchIssues).values({ batchId: b!.id, n: 1, lv: 'warn', sheet: '인덱스', row: 1, col: '', code: 'SHEET_INDEX_SKIPPED', msg: '인덱스 시트는 가져오지 않습니다 — 모델 화면에서 편집하세요' });
    await app.db.insert(intakeModelDrafts).values({ batchId: b!.id, draftVer: 1, draft: { tables: [] }, plan: { add: [] }, planSeq: 0 });
    expect(await pgErr(app.pool.query('delete from intake.batches where id = $1', [b!.id]))).toBe('42501');
    expect((await app.pool.query('delete from intake.batch_issues where batch_id = $1', [b!.id])).rowCount).toBe(1);
    expect((await app.pool.query('delete from intake.model_drafts where batch_id = $1', [b!.id])).rowCount).toBe(1);
    expect((await app.pool.query("update intake.batches set status = 'discarded', rev = rev + 1 where id = $1", [b!.id])).rowCount).toBe(1);
    expect((await ro.pool.query('select count(*)::int as n from intake.batches')).rows[0].n).toBeGreaterThan(0);
    // 읽기 전용 계정은 읽기 전용 트랜잭션(25006)이 먼저 막고, 표 권한에도 쓰기가 없다(42501)
    const denied = ['25006', '42501'];
    expect(denied).toContain(await pgErr(ro.pool.query("update intake.batches set status = 'failed'")));
    expect(denied).toContain(await pgErr(ro.pool.query('delete from intake.batch_issues')));
    expect(denied).toContain(await pgErr(ro.db.insert(intakeModelDrafts).values({ batchId: b!.id, draftVer: 1, draft: {}, plan: {}, planSeq: 0 })));
    const w = await owner.pool.query<{ n: number }>(`select count(*)::int n from (values ('intake.batches'), ('intake.batch_issues'), ('intake.model_drafts')) t(x),
      unnest(array['INSERT', 'UPDATE', 'DELETE']) p where has_table_privilege('neodb_ro', x, p)`);
    expect(w.rows[0]!.n).toBe(0);
    const q = (role: string, t: string, p: string) => `has_table_privilege('${role}', '${t}', '${p}')`;
    const { rows } = await owner.pool.query(`select ${q('neodb_backup', 'intake.batches', 'SELECT')} b, ${q('neodb_ro', 'intake.model_drafts', 'SELECT')} r,
      has_schema_privilege('neodb_backup', 'intake', 'USAGE') bu`);
    expect(rows[0]).toEqual({ b: false, r: true, bu: false });
  });

  it('[ARCH-13.7] outbox 주제 intake.read 행을 넣을 수 있다(0008 events_topic_ck) · 모르는 주제는 거부', async () => {
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('intake:read:1', 'intake.read')"))).toBe('ok');
    expect(await pgErr(app.pool.query("insert into outbox.events (biz_key, topic) values ('x', 'intake.nope')"))).toBe('23514 events_topic_ck');
  });

  it('[ARCH-13.7] 묶음을 지우면(소유 계정 — 정리 작업) 문제 · 초안도 함께 지워진다', async () => {
    const [b] = await app.db.insert(intakeBatches).values(batch()).returning();
    await app.db.insert(intakeBatchIssues).values({ batchId: b!.id, n: 1, lv: 'warn', sheet: '', row: 0, col: '', code: 'LEGACY_TEMPLATE', msg: 'x' });
    await app.db.insert(intakeModelDrafts).values({ batchId: b!.id, draftVer: 1, draft: {}, plan: {}, planSeq: 0 });
    await owner.pool.query('delete from intake.batches where id = $1', [b!.id]);
    const n = await owner.pool.query('select (select count(*)::int from intake.batch_issues where batch_id = $1) i, (select count(*)::int from intake.model_drafts where batch_id = $1) d', [b!.id]);
    expect(n.rows[0]).toEqual({ i: 0, d: 0 });
  });
});
