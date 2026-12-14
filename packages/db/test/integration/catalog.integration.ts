import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { DEFAULT_LOGICAL_TYPES, DEFAULT_NAMING_TEMPLATE, DEFAULT_TYPE_RULES } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { ownerPreflight } from '../../src/roles.js';
import { seedCatalogDefaults } from '../../src/catalog-seed.js';
import { insertSnapshot } from './snapshot-fixture.js';
import { areas, defaultTypeMaps, logicalTypes, modelVersions, namingTemplates, systems, typeMaps } from '../../src/schema.js';
import type { Pool } from 'pg';

// T-P2-401 catalog · types · model 스키마(마이그레이션 0004) 통합 시험 — 역할을 만든 컨테이너에 소유 계정으로 마이그레이션한 뒤 역할마다 붙어 본다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };

/** 고유 위반(23505) · 권한 거부(42501) — drizzle이 감싼 오류는 cause까지 본다 */
async function pgCode(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const x = e as { code?: string; cause?: { code?: string } };
    return x.code ?? x.cause?.code ?? 'unknown';
  }
  return 'ok';
}

/** 오류 코드 · 제약 이름 — 409 CONFLICT_DUPLICATE로 바꿀 때 BE가 제약 이름으로 칸(code · name)을 가린다 */
async function pgErr(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const x = e as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } };
    return `${x.code ?? x.cause?.code ?? 'unknown'} ${x.constraint ?? x.cause?.constraint ?? ''}`;
  }
  return 'ok';
}

const sys = (code: string, dbms: 'Oracle' | 'Tibero' | 'PostgreSQL' | 'MySQL' = 'Oracle') => ({ code, name: `${code} 시스템`, dbms, schemaName: code });

describe('catalog · types · model 스키마(0004)', () => {
  let pg: RolePg;
  let su: Conn;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    su = createDb(pg.superUri(), 1);
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
  });
  afterAll(async () => {
    for (const c of [su, owner, app, ro]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[RP-R01] 0004 적용 — 세 스키마 · 표가 neodb_owner 소유로 생기고 소유 사전 점검이 통과한다', async () => {
    const { rows } = await su.pool.query<{ t: string; o: string }>(
      `select n.nspname || '.' || c.relname as t, pg_get_userbyid(c.relowner) as o from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('catalog','types','model') and c.relkind = 'r' order by 1`);
    expect(rows.map((r) => r.t)).toEqual([
      'catalog.areas', 'catalog.naming_templates', 'catalog.reserved_system_codes', 'catalog.system_columns', 'catalog.systems', // reserved_system_codes · system_columns = 0039(T-P4-105b)
      // model 저장 표 4개는 0007(T-P2-402b) — 마이그레이션 전체를 적용하므로 함께 보이고, 소유도 같아야 한다
      // 판정 투영 7개는 0013(T-P2-501 — attr_idx · entity_idx · judge_* · 묘비 judge_gone)
      'model.attr_idx', 'model.change_batches', 'model.entity_idx', 'model.item_changes', 'model.judge_dirty', 'model.judge_gens', 'model.judge_gone', 'model.judge_heads', 'model.judge_refs',
      'model.model_versions', 'model.phys_bases', 'model.snapshots', 'model.term_drafts', 'model.ydoc_checkpoints', 'model.ydoc_updates', // term_drafts = 0034(T-P3-601) · snapshots = 0009(T-P2-601) · phys_bases = 0028(T-P3-011)
      'types.default_type_maps', 'types.logical_types', 'types.type_log', 'types.type_maps', 'types.type_requests', // type_log · type_requests = 0031(T-P3-401)
    ]);
    expect(new Set(rows.map((r) => r.o))).toEqual(new Set(['neodb_owner']));
    await expect(ownerPreflight(owner.pool)).resolves.toBeUndefined();
  });

  it('[ST-R02] 운영 시드 — 기본 논리 타입 · DBMS 4종 기본 매핑 · 기본 명명 템플릿, 두 번 실행해도 안전(두 번째는 0건)', async () => {
    const first = await seedCatalogDefaults(owner.db);
    expect(first).toEqual({ logicalTypes: 8, defaultTypeMaps: 4, namingTemplates: 1 });
    const second = await seedCatalogDefaults(owner.db);
    expect(second).toEqual({ logicalTypes: 0, defaultTypeMaps: 0, namingTemplates: 0 });
    const lt = await app.db.select().from(logicalTypes);
    expect(lt.map((t) => t.ab).sort()).toEqual(DEFAULT_LOGICAL_TYPES.map((t) => t.ab).sort());
    expect(lt.find((t) => t.ab === 'XML')).toMatchObject({ kind: 'dbms', dbms: 'Oracle', arg: '', scope: '공통', status: '사용', phys: { Oracle: 'XMLTYPE' } });
    const maps = await app.db.select().from(defaultTypeMaps);
    expect(Object.fromEntries(maps.map((m) => [m.dbms, m.rules]))).toEqual({ ...DEFAULT_TYPE_RULES });
    const nt = await app.db.select().from(namingTemplates);
    expect(nt).toHaveLength(1);
    expect(nt[0]).toMatchObject({ id: 'default', ver: 1, tablePattern: DEFAULT_NAMING_TEMPLATE.table, pkPattern: DEFAULT_NAMING_TEMPLATE.pk, fkPattern: DEFAULT_NAMING_TEMPLATE.fk, indexPattern: DEFAULT_NAMING_TEMPLATE.index });
  });

  it('[ST-R02] 시스템 코드 중복 · 형식 · DBMS 값을 DB가 거부한다', async () => {
    await app.db.insert(systems).values(sys('ERP'));
    expect(await pgCode(app.db.insert(systems).values(sys('ERP', 'MySQL')))).toBe('23505');
    expect(await pgCode(app.db.insert(systems).values(sys('erp')))).toBe('23514');
    expect(await pgCode(app.pool.query("insert into catalog.systems (code, name, dbms, schema_name) values ('X1', 'x', 'DB2', 'X')"))).toBe('23514');
    const [row] = await app.db.select().from(systems).where(eq(systems.code, 'ERP'));
    expect(row).toMatchObject({ dbms: 'Oracle', namingTemplateId: 'default', namingTemplateVer: 1, finalModel: true, rev: 1, deletedAt: null, deletedBy: null, purgeAt: null });
  });

  it('[TP2401-01][ST-R02] 시스템 코드 형식 — 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자만(밑줄 · 11자 이상 거부)', async () => {
    for (const bad of ['A_B', 'ABCDEFGHIJK', 'A', '1AB']) expect(await pgErr(app.db.insert(systems).values(sys(bad))), bad).toBe('23514 systems_code_ck');
    await app.db.insert(systems).values(sys('ABCDEFGHIJ'));
  });

  it('[TP2401-01][ST-R02] 시스템 이름 — 활성 시스템끼리 같은 이름 거부 · 삭제 보관 중이면 허용 · 다른 시스템의 코드와 같은 이름 거부(등록 · 수정 모두)', async () => {
    await app.db.insert(systems).values({ ...sys('NMA'), name: '중복 이름' });
    expect(await pgErr(app.db.insert(systems).values({ ...sys('NMB'), name: '중복 이름' }))).toBe('23505 systems_live_name_uq');
    await app.db.update(systems).set({ deletedAt: new Date() }).where(eq(systems.code, 'NMA'));
    await app.db.insert(systems).values({ ...sys('NMB'), name: '중복 이름' });
    // 이름 = 다른 시스템 코드(삭제 보관 중 코드 포함), 코드 = 다른 시스템 이름
    expect(await pgErr(app.db.insert(systems).values({ ...sys('NMC'), name: 'NMA' }))).toBe('23505 systems_name_code_uq');
    await app.db.insert(systems).values({ ...sys('NMD'), name: 'NME' });
    expect(await pgErr(app.db.insert(systems).values(sys('NME')))).toBe('23505 systems_name_code_uq');
    // 수정(PATCH)도 같은 제약
    await app.db.insert(systems).values({ ...sys('NMF'), name: 'F 이름' });
    expect(await pgErr(app.db.update(systems).set({ name: '중복 이름' }).where(eq(systems.code, 'NMF')))).toBe('23505 systems_live_name_uq');
    expect(await pgErr(app.db.update(systems).set({ name: 'NMB' }).where(eq(systems.code, 'NMF')))).toBe('23505 systems_name_code_uq');
    // 자기 코드와 같은 이름은 허용(목업은 자기 자신을 빼고 비교)
    await app.db.update(systems).set({ name: 'NMF' }).where(eq(systems.code, 'NMF'));
    expect((await app.db.select().from(systems).where(eq(systems.code, 'NMF')))[0]?.name).toBe('NMF');
  });

  it('[MD-40] 시스템은 대상 DBMS · 기본 스키마 · 명명 템플릿(판) · 모델 확정 최종 승인 사용을 가진다 — 사전 선택 칸 없음(기관 공용)', async () => {
    await app.db.insert(systems).values({ ...sys('MD40', 'PostgreSQL'), schemaName: 'md40', finalModel: false, namingTemplateId: 'default', namingTemplateVer: 1 });
    const [row] = await app.db.select().from(systems).where(eq(systems.code, 'MD40'));
    expect(row).toMatchObject({ dbms: 'PostgreSQL', schemaName: 'md40', namingTemplateId: 'default', namingTemplateVer: 1, finalModel: false });
    const { rows } = await su.pool.query<{ c: string }>("select column_name as c from information_schema.columns where table_schema = 'catalog' and table_name = 'systems'");
    expect(rows.map((r) => r.c).filter((c) => /dict|edition/.test(c))).toEqual([]);
    expect(await pgCode(app.db.insert(systems).values({ ...sys('MD41'), namingTemplateVer: 99 }))).toBe('23503'); // 없는 템플릿 판은 거부
  });

  it('[ST-R02] DBMS는 등록 뒤 바꿀 수 없다 — 트리거가 앱 · 소유 계정 모두 막고, 다른 칸은 바뀐다', async () => {
    // 방식 근거: CHECK 제약은 바꾸기 전 값을 볼 수 없어 BEFORE UPDATE 트리거로 막는다(앱 검사만 믿지 않는다 — 다른 경로의 UPDATE도 막음)
    expect(await pgCode(app.db.update(systems).set({ dbms: 'PostgreSQL' }).where(eq(systems.code, 'ERP')))).toBe('23514');
    expect(await pgCode(owner.pool.query("update catalog.systems set dbms = 'MySQL' where code = 'ERP'"))).toBe('23514');
    await app.db.update(systems).set({ dbms: 'Oracle', name: '통합ERP' }).where(eq(systems.code, 'ERP')); // 같은 값은 통과
    const [row] = await app.db.select().from(systems).where(eq(systems.code, 'ERP'));
    expect(row).toMatchObject({ dbms: 'Oracle', name: '통합ERP' });
  });

  it('[RP-R01] 영역을 만들면 같은 트랜잭션에서 모델 버전 ver 1 · edit 행이 생긴다', async () => {
    const [a] = await app.db.insert(areas).values({ systemCode: 'ERP', name: '인사관리' }).returning();
    expect(a).toMatchObject({ systemCode: 'ERP', name: '인사관리', description: '', owner: null, off: false, rev: 1 });
    const v = await app.db.select().from(modelVersions).where(eq(modelVersions.areaId, a!.id));
    expect(v).toEqual([expect.objectContaining({ areaId: a!.id, ver: 1, state: 'edit', baseVer: null, rev: 1 })]);
  });

  it('[RP-R01] 실패 주입 — 버전 행을 못 쓰면 영역도 남지 않는다(둘 다 없음)', async () => {
    await su.pool.query('alter table model.model_versions add constraint it_fail check (ver < 0) not valid');
    try {
      expect(await pgCode(app.db.insert(areas).values({ systemCode: 'ERP', name: '실패주입' }))).toBe('23514');
    } finally {
      await su.pool.query('alter table model.model_versions drop constraint it_fail');
    }
    expect(await app.db.select().from(areas).where(eq(areas.name, '실패주입'))).toEqual([]);
    const { rows } = await app.pool.query<{ n: number }>("select count(*)::int as n from model.model_versions v join catalog.areas a on a.id = v.area_id where a.name = '실패주입'");
    expect(rows[0]!.n).toBe(0);
  });

  it('[ST-R02] 영역 이름 — 같은 시스템 안 살아 있는 것끼리 중복 거부 · 다른 시스템 허용 · 삭제 보관 중이면 허용', async () => {
    await app.db.insert(systems).values(sys('RQMS', 'PostgreSQL'));
    expect(await pgCode(app.db.insert(areas).values({ systemCode: 'ERP', name: '인사관리' }))).toBe('23505');
    await app.db.insert(areas).values({ systemCode: 'RQMS', name: '인사관리' });
    const [old] = await app.db.insert(areas).values({ systemCode: 'ERP', name: '구회계' }).returning();
    const at = new Date();
    await app.db.update(areas).set({ deletedAt: at, deletedBy: 'tadm', purgeAt: new Date(at.getTime() + 30 * 86400_000) }).where(eq(areas.id, old!.id));
    await app.db.insert(areas).values({ systemCode: 'ERP', name: '구회계' });
    expect(await pgCode(app.db.insert(areas).values({ systemCode: 'NOPE', name: 'x' }))).toBe('23503');
  });

  it('[RP-R01] 모델 버전 — 상태 값 · 영역마다 확정 안 된 버전 하나 · base_ver < ver를 DB가 막는다', async () => {
    const [a] = await app.db.select().from(areas).where(eq(areas.systemCode, 'RQMS'));
    expect(await pgCode(app.pool.query("update model.model_versions set state = 'done' where area_id = $1", [a!.id]))).toBe('23514');
    expect(await pgCode(app.db.insert(modelVersions).values({ areaId: a!.id, ver: 2, state: 'edit', baseVer: 1 }))).toBe('23505');
    // 0009 뒤: confirmed는 그 버전의 스냅샷이 있어야 한다(model_versions_snapshot_ck — snapshots.integration.ts)
    const snap = await insertSnapshot(app.pool, { areaId: a!.id });
    await app.db.update(modelVersions).set({ state: 'confirmed', rev: 2, snapshotId: snap.id }).where(eq(modelVersions.areaId, a!.id));
    await app.db.insert(modelVersions).values({ areaId: a!.id, ver: 2, state: 'edit', baseVer: 1 });
    expect(await pgCode(app.db.insert(modelVersions).values({ areaId: a!.id, ver: 3, state: 'confirmed', baseVer: 3 }))).toBe('23514');
  });

  it('neodb_app은 세 스키마에 DML을 할 수 있다(시스템 매핑 저장 · 영역 수정 · 삭제 포함)', async () => {
    await app.db.insert(typeMaps).values({ systemCode: 'ERP', rules: { V: [{ lo: 1, hi: 2000, t: 'NVARCHAR2(n)' }] }, updatedBy: 'tda' });
    await app.db.update(typeMaps).set({ rev: 2 }).where(eq(typeMaps.systemCode, 'ERP'));
    await app.db.insert(logicalTypes).values({ ab: 'GEO', name: '좌표', arg: '', kind: 'add', scope: 'ERP', status: '사용' });
    await app.db.delete(logicalTypes).where(eq(logicalTypes.ab, 'GEO'));
    await app.db.insert(namingTemplates).values({ id: 'default', ver: 2, ...{ tablePattern: 'TB_%(EntityStdName)', pkPattern: 'x', fkPattern: 'y', indexPattern: 'z' }, createdBy: 'tadm' });
    await app.db.update(systems).set({ namingTemplateVer: 2, rev: 2 }).where(eq(systems.code, 'ERP'));
    const [a] = await app.db.insert(areas).values({ systemCode: 'ERP', name: '지울영역' }).returning();
    await app.db.delete(modelVersions).where(eq(modelVersions.areaId, a!.id));
    await app.db.delete(areas).where(eq(areas.id, a!.id));
    expect(await app.db.select().from(areas).where(eq(areas.id, a!.id))).toEqual([]);
  });

  it('neodb_ro는 세 스키마를 읽기만 — 쓰기 거부(권한 자체도 없음)', async () => {
    const r = await ro.db.select().from(systems);
    expect(r.length).toBeGreaterThanOrEqual(2);
    await ro.pool.query('select 1 from types.logical_types, model.model_versions limit 1');
    const c = await ro.pool.connect();
    try {
      for (const q of ["insert into catalog.systems (code, name, dbms, schema_name) values ('RO1','x','Oracle','X')", "update types.logical_types set name = 'x'", 'delete from model.model_versions']) {
        await c.query('begin read write');
        expect(await pgCode(c.query(q))).toBe('42501');
        await c.query('rollback');
      }
    } finally {
      c.release();
    }
  });

  it('neodb_app은 새 스키마에 DDL을 할 수 없다', async () => {
    expect(await pgCode(app.pool.query('create table catalog.x (id int)'))).toBe('42501');
    expect(await pgCode(app.pool.query('alter table model.model_versions add column x int'))).toBe('42501');
    expect(await pgCode(app.pool.query('drop trigger systems_dbms_immutable on catalog.systems'))).toBe('42501');
  });
});
