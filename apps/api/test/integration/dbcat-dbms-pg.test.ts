import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';
import type { DbcatKind, DbcatParsed, DbcatSourceInput } from '@neodb/domain';
import { alterOf, alterStatements, expectFormatV1, expectFreeMemory, extractSqlOf, modelOf, parseExtract, type QResult } from './dbcat-dbms-shared.js';

// T-P5-211 — 추출 SQL(PostgreSQL)을 실제 PostgreSQL 17 컨테이너에서 조회 전용 계정으로 실행 → 형식 v1 · 올리기 판정 · 경계 사례,
// 그리고 비교 결과로 만든 ALTER 초안을 같은 DB에서 실제로 실행(문법 오류 없음 + 결과가 모델대로 바뀜).
// 실행: VITEST_MAX_FORKS=2 npx vitest run -c vitest.integration.config.ts apps/api/test/integration/dbcat-dbms-pg.test.ts
const IMAGE = 'postgres:17-alpine';
const RO = { user: 'cat_ro', password: 'cat-ro-it' };
const SRC: DbcatSourceInput = { id: 'SRC-IT-DV', dbms: 'PostgreSQL', schemas: ['app'] };

const FIXTURE = `
create schema app;
create schema app2;
create table app.t_parent (id integer primary key, name varchar(50) not null, amt numeric(10,2) default 0);
comment on table app.t_parent is '부모, "따옴표"';
comment on column app.t_parent.name is '이름';
create table app.t_child (id integer primary key, parent_id integer, constraint fk_same foreign key (parent_id) references app.t_parent(id) on delete cascade);
create table app.t_other (id integer primary key, parent_id integer, constraint fk_same foreign key (parent_id) references app.t_parent(id));
create table app.t_neg (id integer primary key, amt numeric(5,-2));
create table app.t_nostat (id integer);
create view app.v_parent as select id from app.t_parent; -- 형 바꿀 컬럼(name)은 뷰에서 쓰지 않는다(PostgreSQL은 뷰가 쓰는 컬럼의 형 변경을 막음 — 문법이 아닌 의존성)
create materialized view app.mv_parent as select id from app.t_parent;
create table app.t_part (id integer, dt date not null, primary key (id, dt)) partition by range (dt);
create table app.t_part_2025 partition of app.t_part for values from ('2025-01-01') to ('2026-01-01');
create table app.t_part_2026 partition of app.t_part for values from ('2026-01-01') to ('2027-01-01');
create table app2.t_hidden (id integer);
insert into app.t_parent select g, 'n' || g from generate_series(1, 10) g;
analyze app.t_parent;
create role ${RO.user} login password '${RO.password}';
`;

describe('통합: DB 카탈로그 추출 SQL · ALTER 초안 — 실제 PostgreSQL(T-P5-211)', () => {
  let ct: StartedPostgreSqlContainer;
  let su: Client;
  let ro: Client;
  const q = async (c: Client, sql: string): Promise<QResult> => {
    const r = await c.query({ text: sql, rowMode: 'array' });
    return { cols: r.fields.map((f) => f.name), rows: (r.rows as unknown[][]).map((row) => row.map((v) => (v == null ? null : String(v)))) };
  };
  const extract = async (c: Client, src: DbcatSourceInput) => {
    const { parts } = extractSqlOf(src);
    const out = {} as Record<DbcatKind, QResult>;
    for (const k of ['tables', 'columns', 'cons'] as const) out[k] = await q(c, parts[k]);
    return out;
  };
  let res: Record<DbcatKind, QResult>;
  let parsed: DbcatParsed;

  beforeAll(async () => {
    expectFreeMemory(5);
    ct = await new PostgreSqlContainer(IMAGE).withDatabase('cat').withUsername('it').withPassword('it-pw').start();
    su = new Client({ connectionString: ct.getConnectionUri() });
    await su.connect();
    await su.query(FIXTURE);
    ro = new Client({ host: ct.getHost(), port: ct.getPort(), database: 'cat', user: RO.user, password: RO.password });
    await ro.connect();
    res = await extract(ro, SRC);
    parsed = parseExtract(res, SRC);
  }, 300_000);
  afterAll(async () => { await ro?.end(); await su?.end(); await ct?.stop(); });

  it('조회 전용 계정 — 테이블 권한 없이 실행되고, 쓰기 · 데이터 읽기는 막힌다', async () => {
    const ver = Number((await q(ro, 'show server_version_num')).rows[0]![0]);
    expect(ver).toBeGreaterThanOrEqual(150000);
    expect((await q(ro, "select count(*) from information_schema.table_privileges where grantee = 'cat_ro'")).rows[0]![0]).toBe('0');
    await expect(ro.query('insert into app.t_parent values (99, \'x\')')).rejects.toThrow(/permission denied/);
    await expect(ro.query('select * from app.t_parent')).rejects.toThrow(/permission denied/);
    await expect(ro.query('create table app.t_x (id int)')).rejects.toThrow(/permission denied/);
  });

  it('출력 열 = 형식 v1(이름 · 순서), 세 결과를 CSV로 올리면 막음 없음', () => {
    expectFormatV1(res);
    expect(parsed.blocks).toEqual([]);
    expect(parsed.ok).toBe(true);
    expect(parsed.counts).toEqual({ t: 8, c: 14, k: 7 });
  });

  it('구체화 뷰 한 번(MVIEW) · 뷰 · 파티션 자식 제외(부모 PARTITIONED=Y) · 원천 밖 스키마 제외', () => {
    const T = parsed.data.tables;
    expect(T.map((t) => t.t).sort()).toEqual(['mv_parent', 't_child', 't_neg', 't_nostat', 't_other', 't_parent', 't_part', 'v_parent']);
    expect(T.filter((t) => t.t === 'mv_parent')).toEqual([expect.objectContaining({ ty: 'MVIEW' })]);
    expect(T.find((t) => t.t === 'v_parent')).toMatchObject({ ty: 'VIEW' });
    expect(T.find((t) => t.t === 't_part')).toMatchObject({ ty: 'TABLE', pt: 'Y' });
    expect(T.find((t) => t.t === 't_parent')).toMatchObject({ pt: 'N', cm: '부모, "따옴표"', rows: 10 });
    expect(T.find((t) => t.t === 't_parent')!.an).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(parsed.data.columns.some((c) => /t_part_20/.test(c.t))).toBe(false);
    expect(parsed.data.cons.some((c) => /t_part_20/.test(c.t))).toBe(false);
    expect(new Set([...T.map((t) => t.s), ...parsed.data.columns.map((c) => c.s)])).toEqual(new Set(['app']));
  });

  it('미수집 행 수 = NULL(통계 없음 · 뷰), 수집한 테이블은 숫자', () => {
    const T = parsed.data.tables;
    expect(T.find((t) => t.t === 't_nostat')!.rows).toBeNull();
    expect(T.find((t) => t.t === 'v_parent')!.rows).toBeNull();
    expect(T.find((t) => t.t === 't_nostat')!.an).toBe('');
  });

  it('음수 소수 자릿수(PostgreSQL 15+) — numeric(5,-2) = 정밀도 5 · 소수 -2, 문자 길이 · NULL · 주석', () => {
    const C = parsed.data.columns;
    expect(C.find((c) => c.t === 't_neg' && c.c === 'amt')).toMatchObject({ dt: 'NUMERIC(5,-2)', p: 5, sc: -2 });
    expect(C.find((c) => c.t === 't_parent' && c.c === 'amt')).toMatchObject({ p: 10, sc: 2, nl: 'Y' });
    expect(C.find((c) => c.t === 't_parent' && c.c === 'amt')!.df).toMatch(/^0/);
    expect(C.find((c) => c.t === 't_parent' && c.c === 'name')).toMatchObject({ dt: 'CHARACTER VARYING(50)', len: 50, cu: 'C', nl: 'N', cm: '이름', i: 2 });
  });

  it('같은 이름 FK가 두 테이블에 — 섞이지 않고 각자 참조 · 삭제 규칙', () => {
    const fk = parsed.data.cons.filter((k) => k.k === 'fk_same');
    expect(fk.map((k) => [k.t, k.ty, k.c, k.pos, k.rs, k.rt, k.rc, k.dr]).sort()).toEqual([
      ['t_child', 'R', 'parent_id', 1, 'app', 't_parent', 'id', 'CASCADE'],
      ['t_other', 'R', 'parent_id', 1, 'app', 't_parent', 'id', 'NO ACTION'],
    ]);
    expect(parsed.data.cons.filter((k) => k.t === 't_part').map((k) => [k.ty, k.c, k.pos])).toEqual([['P', 'id', 1], ['P', 'dt', 2]]);
  });

  it('시스템 스키마 제외 — 원천에 pg_catalog · information_schema · pg_toast를 넣어도 결과에 없다', async () => {
    const r = await extract(ro, { ...SRC, schemas: ['app', 'pg_catalog', 'information_schema', 'pg_toast'] });
    for (const k of ['tables', 'columns', 'cons'] as const) expect(new Set(r[k].rows.map((x) => x[0])), k).toEqual(new Set(['app']));
  });

  it('ALTER 초안 — 길이 · 타입 · NOT NULL 변경 · 컬럼 추가 · 새 테이블을 실제로 실행(문법 오류 없음), DROP은 주석만', async () => {
    const model = modelOf([
      { t: 'T_PARENT', cols: [{ c: 'ID', raw: 'INTEGER', pk: true, nn: true, fk: false }, { c: 'NAME', raw: 'VARCHAR(100)', pk: false, nn: true, fk: false }, { c: 'AMT', raw: 'NUMERIC(10,2)', pk: false, nn: false, fk: false }, { c: 'NEW_COL', raw: 'VARCHAR(10)', pk: false, nn: false, fk: false }] },
      { t: 'T_CHILD', cols: [{ c: 'ID', raw: 'INTEGER', pk: true, nn: true, fk: false }, { c: 'PARENT_ID', raw: 'INTEGER', pk: false, nn: true, fk: true }] },
      { t: 'T_NOSTAT', cols: [{ c: 'ID', raw: 'BIGINT', pk: false, nn: false, fk: false }] },
      { t: 'T_NEW', cols: [{ c: 'ID', raw: 'INTEGER', pk: true, nn: true, fk: false }, { c: 'NM', raw: 'VARCHAR(20)', pk: false, nn: false, fk: false }] },
    ]);
    const text = alterOf(parsed.data, SRC, model);
    const stmts = alterStatements(text);
    expect(stmts.some((s) => /^DROP\b/i.test(s))).toBe(false);
    expect(text).toMatch(/^-- DROP TABLE "app"\."t_neg";$/m);
    expect(stmts).toEqual(expect.arrayContaining([
      'ALTER TABLE "app"."t_parent" ALTER COLUMN "name" TYPE VARCHAR(100)',
      'ALTER TABLE "app"."t_parent" ADD COLUMN "NEW_COL" VARCHAR(10)',
      'ALTER TABLE "app"."t_child" ALTER COLUMN "parent_id" SET NOT NULL',
      'ALTER TABLE "app"."t_nostat" ALTER COLUMN "id" TYPE BIGINT',
    ]));
    expect(stmts.find((s) => s.startsWith('CREATE TABLE "app"."T_NEW"'))).toContain('CONSTRAINT "T_NEW_PK" PRIMARY KEY ("ID")');
    for (const s of stmts) await su.query(s);
    const after = parseExtract(await extract(ro, SRC), SRC).data;
    expect(after.columns.find((c) => c.t === 't_parent' && c.c === 'name')).toMatchObject({ len: 100 });
    expect(after.columns.find((c) => c.t === 't_parent' && c.c === 'NEW_COL')).toMatchObject({ len: 10, nl: 'Y' });
    expect(after.columns.find((c) => c.t === 't_child' && c.c === 'parent_id')).toMatchObject({ nl: 'N' });
    expect(after.columns.find((c) => c.t === 't_nostat' && c.c === 'id')).toMatchObject({ dt: 'BIGINT' });
    expect(after.cons.filter((k) => k.t === 'T_NEW').map((k) => [k.k, k.ty, k.c])).toEqual([['T_NEW_PK', 'P', 'ID']]);
    // 같은 모델로 다시 비교하면 실행할 ALTER가 없다(초안이 모델과 DB를 맞춤)
    expect(alterStatements(alterOf(after, SRC, model))).toEqual([]);
  });
});
