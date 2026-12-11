import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { planSearch } from '@neodb/rules';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { describeLoad, loadCommonEdition, unpackEdition, type CommonEditionData, type PackedEdition } from '../../src/dict-seed.js';
import type { Pool } from 'pg';

// T-P2-101 dict 스키마(0003) · 공통표준 판 적재 · 제약 · DB 권한 · 검색 색인 — 초기화 SQL로 역할을 만든 컨테이너에 소유 계정으로 마이그레이션.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const seedFile = fileURLToPath(new URL('../../seed-data/common-2025.11.json', import.meta.url));
type Conn = { db: Db; pool: Pool };

/** 검색 계획(planSearch) 첫 조건에서 그 열의 패턴 */
function patternOf(q: string, col: string): string {
  const p = planSearch(q);
  if (p.mode === 'all') throw new Error('모드');
  const m = p.anyOf[0]![0]!.any.find((x) => x.col === col);
  if (!m) throw new Error(`${q}: ${col} 열 조건 없음`);
  return m.pattern;
}

/** drizzle이 감싼 오류에서 PostgreSQL 오류 코드 */
async function pgCode(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    let c: unknown = e;
    while (c && typeof c === 'object') {
      if ('code' in c && typeof (c as { code: unknown }).code === 'string') return (c as { code: string }).code;
      c = (c as { cause?: unknown }).cause;
    }
    throw e;
  }
  throw new Error('실패해야 하는데 성공했습니다');
}

const DICT_TABLES = ['common_editions', 'domain_groups', 'domain_classes', 'domains', 'codes', 'code_values', 'words', 'terms', 'entity_terms'] as const;

describe('dict 스키마 · 공통표준 판 적재(0003)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;
  let backup: Conn;
  let data: CommonEditionData;
  let first: Awaited<ReturnType<typeof loadCommonEdition>>;
  /** 적재 후반(용어 마지막 묶음)에서 실패시킨 적재의 결과 — 오류 코드 · 실패 직후 표별 건수 */
  let broken: { code: string; counts: Record<string, number> };

  const count = async (t: string) => Number((await owner.pool.query(`select count(*)::int as n from dict.${t}`)).rows[0].n);

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 2);
    ro = createDb(pg.uri('neodb_ro'), 1);
    backup = createDb(pg.uri('neodb_backup'), 1);
    data = unpackEdition(JSON.parse(readFileSync(seedFile, 'utf8')) as PackedEdition);
    // [TP2101-02] 먼저 후반에 깨지는 적재: 용어 끝에 첫 용어를 한 번 더 넣어 마지막 묶음에서 기본키 위반(23505) — 그 앞의 판 · 도메인 · 코드 · 단어 · 용어 13묶음은 이미 넣은 뒤
    const code = await pgCode(loadCommonEdition(owner.db, { ...data, terms: [...data.terms, data.terms[0]!] }));
    const counts: Record<string, number> = {};
    for (const t of DICT_TABLES) counts[t] = await count(t);
    broken = { code, counts };
    // 그다음 올바른 입력으로 재실행 — 아래 시험들이 쓰는 적재가 곧 재실행 성공의 증거
    first = await loadCommonEdition(owner.db, data); // 적재 직후 GIN 대기 목록 정리 · ANALYZE까지 적재 함수가 한다(손으로 analyze 하지 않음)
  });
  afterAll(async () => {
    await Promise.all([owner, app, ro, backup].map((c) => c?.pool.end()));
    await pg?.container.stop();
  });


  it('0003 적용: dict 스키마 표 9개(+ 0005 item_reservations — T-P2-201 · 0029 후보 · 공표 · 영구 삭제 로그 · 재진단 6개 — T-P3-201 · 0030 domain_group_log — T-P3-301 · 0034 edition_items — T-P3-601) · 모두 neodb_owner 소유', async () => {
    const r = await owner.pool.query(`select string_agg(c.relname, ',' order by c.relname) as t, bool_and(c.relowner = 'neodb_owner'::regrole) as own
      from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'dict' and c.relkind = 'r'`);
    expect(r.rows[0]).toEqual({ t: 'candidate_places,candidates,code_values,codes,common_editions,domain_classes,domain_group_log,domain_groups,domains,edition_items,entity_terms,item_diags,item_reservations,publication_items,publications,purge_log,terms,words', own: true });
  });

  it('[ST-R10] 시드 적재 건수 = 단어 3,284 · 용어 13,176 · 도메인 129 · 코드 59종 · 엔터티 용어 0 + 판 기록(해시 · 판 · 기준일)', async () => {
    expect(first.status).toBe('loaded');
    expect([await count('words'), await count('terms'), await count('domains'), await count('codes'), await count('entity_terms')]).toEqual([3284, 13176, 129, 59, 0]);
    expect(await count('code_values')).toBe(114);
    const e = (await owner.pool.query("select ver, round, to_char(base_date, 'YYYY-MM-DD') as d, words, terms, domains, codes, source_hash from dict.common_editions")).rows;
    expect(e).toEqual([{ ver: '2025.11', round: 8, d: '2025-11-30', words: 3284, terms: 13176, domains: 129, codes: 59, source_hash: data.edition.sourceHash }]);
  });

  it('[ST-R10] 항목에 금칙어 · 이음동의어 · 제정차수 · 버전, 도메인에 보안 속성 칸이 있다', async () => {
    const w = (await owner.pool.query('select count(*) filter (where cardinality(forbidden) > 0)::int as f, count(*) filter (where cardinality(synonyms) > 0)::int as s, min(ver) as v from dict.words')).rows[0];
    expect(w).toEqual({ f: 19, s: 146, v: 1 });
    const cols = (await owner.pool.query("select string_agg(column_name, ',' order by column_name) as c from information_schema.columns where table_schema = 'dict' and table_name = 'domains' and column_name in ('personal','protect_level','encrypted','encrypt_method','enact_round','ver')")).rows[0].c;
    expect(cols.split(',').sort()).toEqual(['encrypt_method', 'encrypted', 'enact_round', 'personal', 'protect_level', 'ver'].sort());
  });

  it('[TP2101-02] 적재 후반에 실패하면 판 · 이미 넣은 행이 모두 롤백된다(표 9개 0건) → 올바른 입력으로 재실행하면 적재된다', () => {
    expect(broken.code).toBe('23505');
    expect(broken.counts).toEqual(Object.fromEntries(DICT_TABLES.map((t) => [t, 0])));
    expect(first.status).toBe('loaded');
    expect(first.counts.terms).toBe(13176);
  });

  it('같은 판을 두 번 적재하면 건너뛴다(건수 그대로) · 같은 판 다른 원본은 아무것도 바꾸지 않고 멈춘다', async () => {
    const again = await loadCommonEdition(owner.db, data);
    expect(again.status).toBe('skipped');
    expect(describeLoad(again)).toContain('건너뜀');
    expect(await count('terms')).toBe(13176);
    await expect(loadCommonEdition(owner.db, { ...data, edition: { ...data.edition, sourceHash: 'x'.repeat(64) } })).rejects.toThrow(/이미 다른 원본/);
    expect(await count('terms')).toBe(13176);
  });

  it('[ST-R06] 속성 용어는 도메인이 없으면 거부(NOT NULL) · 엔터티 용어 표에는 도메인 칸이 없다', async () => {
    expect(await pgCode(owner.pool.query("insert into dict.terms (id, src, name, chosung, domain_id) values ('T-X1', 'org', '시험용어', 'ㅅㅎㅇㅇ', null)"))).toBe('23502');
    const cols = (await owner.pool.query("select count(*)::int as n from information_schema.columns where table_schema = 'dict' and table_name = 'entity_terms' and column_name like '%domain%'")).rows[0].n;
    expect(cols).toBe(0);
    await app.pool.query("insert into dict.entity_terms (id, src, name, abbr, chosung) values ('E-X1', 'org', '고객', 'CUST', 'ㄱㄱ')");
    expect(await count('entity_terms')).toBe(1);
    await app.pool.query("delete from dict.entity_terms where id = 'E-X1'");
  });

  it('공통 항목은 판이 있어야 하고 기관 항목은 판이 없어야 한다 · 출처 · 상태 · 버전 값 제약', async () => {
    const dom = data.domains[0]!.id;
    expect(await pgCode(owner.pool.query("insert into dict.words (id, src, name, chosung) values ('W-X1', 'common', '가', 'ㄱ')"))).toBe('23514');
    expect(await pgCode(owner.pool.query("insert into dict.words (id, src, edition_ver, name, chosung) values ('W-X2', 'org', '2025.11', '가', 'ㄱ')"))).toBe('23514');
    expect(await pgCode(owner.pool.query("insert into dict.words (id, src, name, chosung) values ('W-X3', 'user', '가', 'ㄱ')"))).toBe('23514');
    expect(await pgCode(owner.pool.query("insert into dict.words (id, src, name, chosung, status) values ('W-X4', 'org', '가', 'ㄱ', 'deleted')"))).toBe('23514');
    expect(await pgCode(owner.pool.query(`insert into dict.terms (id, src, name, chosung, domain_id, ver) values ('T-X2', 'org', '가', 'ㄱ', '${dom}', 0)`))).toBe('23514');
  });

  it('[F-693] 0022 적용 범위 — 기존 행은 기관 공통(common · 대상 없음), 시스템 전용은 대상 시스템이 있어야 하고 공통은 없어야 한다(단어 · 도메인 · 용어 · 엔터티 용어)', async () => {
    for (const t of ['words', 'domains', 'terms', 'entity_terms']) {
      const r = (await owner.pool.query(`select count(*)::int as n, count(*) filter (where scope = 'common' and target_system is null)::int as c from dict.${t}`)).rows[0];
      expect(r.c, t).toBe(r.n);
    }
    expect(await pgCode(app.pool.query("insert into dict.entity_terms (id, src, name, abbr, chosung, scope) values ('E-S1', 'org', '고객', 'CUST', 'ㄱㄱ', 'system')"))).toBe('23514');
    expect(await pgCode(app.pool.query("insert into dict.entity_terms (id, src, name, abbr, chosung, target_system) values ('E-S2', 'org', '고객', 'CUST', 'ㄱㄱ', 'HR')"))).toBe('23514');
    expect(await pgCode(app.pool.query("insert into dict.entity_terms (id, src, name, abbr, chosung, scope, target_system) values ('E-S3', 'org', '고객', 'CUST', 'ㄱㄱ', 'all', null)"))).toBe('23514');
    await app.pool.query("insert into dict.entity_terms (id, src, name, abbr, chosung, scope, target_system) values ('E-S4', 'org', '고객', 'CUST', 'ㄱㄱ', 'system', 'HR')");
    expect((await app.pool.query("select scope, target_system from dict.entity_terms where id = 'E-S4'")).rows[0]).toEqual({ scope: 'system', target_system: 'HR' });
    await app.pool.query("delete from dict.entity_terms where id = 'E-S4'");
    const ver = (await owner.pool.query("select is_nullable from information_schema.columns where table_schema = 'appr' and table_name = 'documents' and column_name = 'check_ver'")).rows[0];
    expect(ver).toEqual({ is_nullable: 'YES' });
  });

  it('[ST-R01] 사전은 서버에 하나 — dict 표에 사용자 · 프로젝트 연결 칸이 없다', async () => {
    const r = await owner.pool.query("select count(*)::int as n from information_schema.columns where table_schema = 'dict' and (column_name like '%user%' or column_name like '%project%' or column_name like '%owner%')");
    expect(r.rows[0].n).toBe(0);
  });

  it('DB 권한: neodb_app SELECT · 기관 항목 쓰기 / neodb_ro SELECT만 / neodb_backup · PUBLIC 없음', async () => {
    expect(Number((await app.pool.query('select count(*) from dict.terms')).rows[0].count)).toBe(13176);
    await app.pool.query("insert into dict.words (id, src, name, abbr, chosung) values ('W-O1', 'org', '시험단어', 'TSTW', 'ㅅㅎㄷㅇ')");
    await app.pool.query("update dict.words set ver = ver + 1 where id = 'W-O1'");
    await app.pool.query("delete from dict.words where id = 'W-O1'");
    expect(Number((await ro.pool.query('select count(*) from dict.words')).rows[0].count)).toBe(3284);
    const c = await ro.pool.connect();
    try {
      await c.query('begin read write');
      expect(await pgCode(c.query("insert into dict.words (id, src, name, chosung) values ('W-R1', 'org', '가', 'ㄱ')"))).toBe('42501');
    } finally { await c.query('rollback'); c.release(); }
    expect(await pgCode(backup.pool.query('select 1 from dict.words limit 1'))).toBe('42501');
    const p = (await owner.pool.query(`select has_schema_privilege('public', 'dict', 'USAGE') as pub, has_table_privilege('neodb_ro', 'dict.terms', 'INSERT') as ro_ins,
      has_table_privilege('neodb_app', 'dict.terms', 'TRUNCATE') as app_trunc, has_schema_privilege('neodb_app', 'dict', 'CREATE') as app_create`)).rows[0];
    expect(p).toEqual({ pub: false, ro_ins: false, app_trunc: false, app_create: false });
  });

  it('앞으로 dict에 만드는 표도 같은 권한(기본 권한) — 앱 DML · 읽기 전용 SELECT', async () => {
    await owner.pool.query('create table dict.zz_future (id int primary key)');
    try {
      const p = (await owner.pool.query(`select has_table_privilege('neodb_app', 'dict.zz_future', 'INSERT') as app, has_table_privilege('neodb_ro', 'dict.zz_future', 'SELECT') as ro,
        has_table_privilege('neodb_ro', 'dict.zz_future', 'INSERT') as ro_ins, has_table_privilege('neodb_backup', 'dict.zz_future', 'SELECT') as bk`)).rows[0];
      expect(p).toEqual({ app: true, ro: true, ro_ins: false, bk: false });
    } finally { await owner.pool.query('drop table dict.zz_future'); }
  });

  /** 실행 계획(JSON)에 나온 색인 이름들 */
  async function indexesOf(sql: string, params: unknown[]): Promise<string[]> {
    const plan = (await owner.pool.query(`explain (format json) ${sql}`, params)).rows[0]['QUERY PLAN'];
    const out: string[] = [];
    const walk = (n: Record<string, unknown>) => {
      if (typeof n['Index Name'] === 'string') out.push(n['Index Name']);
      for (const k of (n.Plans as Record<string, unknown>[] | undefined) ?? []) walk(k);
    };
    walk(plan[0].Plan);
    return out;
  }

  it('적재 직후 GIN 대기 목록이 비어 있고 통계가 있다(자동 VACUUM을 기다리지 않아도 색인을 쓴다)', async () => {
    const r = (await owner.pool.query("select count(*)::int as n from pg_stat_user_tables where schemaname = 'dict' and relname in ('words','terms','domains','codes') and last_analyze is null and last_autoanalyze is null")).rows[0];
    expect(r.n).toBe(0);
    const pend = (await owner.pool.query("select gin_clean_pending_list('dict.terms_name_trgm'::regclass)::int as n")).rows[0];
    expect(pend.n).toBe(0);
  });

  it('3글자 이상 부분 일치는 trigram 색인(이름 · 약어 · 초성)을 쓴다 — 규칙(planSearch)의 패턴 그대로', async () => {
    const p = patternOf('고객번', 'name');
    expect(await indexesOf('select id from dict.terms where name ilike $1', [p])).toContain('terms_name_trgm');
    expect(await indexesOf('select id from dict.terms where abbr ilike $1', [patternOf('CUST', 'abbr')])).toContain('terms_abbr_trgm');
    expect(await indexesOf('select id from dict.terms where chosung like $1', [patternOf('ㄱㄱㅂㅎ', 'chosung')])).toContain('terms_chosung_trgm');
    const rows = (await owner.pool.query('select name from dict.terms where name ilike $1 order by name, id limit 3', [p])).rows;
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.name).toContain('고객번');
  });

  it('2글자 이하 앞부분 일치 · 초성 2자는 앞부분 색인(text_pattern_ops)을 쓴다', async () => {
    expect(await indexesOf('select id from dict.terms where name like $1', [patternOf('고객', 'name')])).toContain('terms_name_prefix');
    const c = patternOf('ㄱㄱ', 'chosung');
    const idx = await indexesOf('select id from dict.terms where chosung like $1', [c]);
    expect(idx.some((i) => i.startsWith('terms_chosung_'))).toBe(true);
    const rows = (await owner.pool.query('select name, chosung from dict.terms where chosung like $1 limit 5', [c])).rows;
    for (const r of rows) expect(r.chosung.startsWith('ㄱㄱ')).toBe(true);
  });
});
