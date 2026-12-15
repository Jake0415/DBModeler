import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import type { DbcatKind, DbcatParsed, DbcatSourceInput } from '@neodb/domain';
import { alterOf, alterStatements, expectFormatV1, expectFreeMemory, extractSqlOf, modelOf, parseExtract, type QResult } from './dbcat-dbms-shared.js';

// T-P5-211 — 추출 SQL(MySQL)을 실제 MySQL 8.4 컨테이너에서 SELECT만 받은 계정으로 실행 → 형식 v1 · 올리기 판정 · 경계 사례,
// 그리고 비교 결과로 만든 ALTER 초안을 같은 DB에서 실제로 실행. 클라이언트 라이브러리를 더하지 않으려고 컨테이너 안 mysql CLI(--xml)로 읽는다.
// 실행: VITEST_MAX_FORKS=2 npx vitest run -c vitest.integration.config.ts apps/api/test/integration/dbcat-dbms-mysql.test.ts
const IMAGE = 'mysql:8.4';
const ROOT_PW = 'root-it-pw';
const RO = { user: 'cat_ro', password: 'cat-ro-it' };
// 원천 스키마는 철자를 섞어 넣는다 — MySQL은 대소문자 구분 없이 찾는다(추출 SQL이 LOWER로 비교)
const SRC: DbcatSourceInput = { id: 'SRC-IT-DV', dbms: 'MySQL', schemas: ['App', 'app2'] };

const FIXTURE = `
create database app; create database app2; create database other_db;
create table app.t_parent (id int primary key, name varchar(50) not null comment '이름', amt decimal(10,2) default 0) comment = '부모, "따옴표"';
create table app.t_child (id int primary key, parent_id int, constraint fk_same foreign key (parent_id) references app.t_parent(id) on delete cascade);
create table app2.t_other (id int primary key, parent_id int, constraint fk_same foreign key (parent_id) references app.t_parent(id));
create table app.t_nostat (id int);
create view app.v_parent as select id from app.t_parent;
create table app.t_part (id int, dt date not null, primary key (id, dt)) partition by range (year(dt)) (partition p2025 values less than (2026), partition p2026 values less than (2027));
create table other_db.t_hidden (id int);
create user '${RO.user}'@'%' identified by '${RO.password}';
grant select on app.* to '${RO.user}'@'%';
grant select on app2.* to '${RO.user}'@'%';
`;

const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
/** mysql --xml 출력 → QResult(열 순서 = 첫 행의 field 순서). 행이 없으면 열도 없다 */
function fromMysqlXml(xml: string): QResult {
  const rows: Array<Array<string | null>> = [];
  let cols: string[] = [];
  for (const m of xml.matchAll(/<row>([\s\S]*?)<\/row>/g)) {
    const names: string[] = [], vals: Array<string | null> = [];
    for (const f of m[1]!.matchAll(/<field name="([^"]*)"(?: xsi:nil="true" \/>|>([\s\S]*?)<\/field>|\s*\/>)/g)) {
      names.push(unxml(f[1]!));
      vals.push(/xsi:nil/.test(f[0]) ? null : unxml(f[2] ?? ''));
    }
    if (!cols.length) cols = names;
    rows.push(vals);
  }
  return { cols, rows };
}

describe('통합: DB 카탈로그 추출 SQL · ALTER 초안 — 실제 MySQL(T-P5-211)', () => {
  let ct: StartedTestContainer;
  const run = async (user: string, pw: string, sql: string, xml = true) => {
    const r = await ct.exec(['mysql', '--default-character-set=utf8mb4', `-u${user}`, `-p${pw}`, ...(xml ? ['--xml'] : []), '-e', sql]);
    if (r.exitCode !== 0) throw new Error(`mysql 실패(${r.exitCode}): ${r.output.replace(/mysql: \[Warning\][^\n]*\n?/g, '').trim()}`);
    return r.stdout;
  };
  const q = async (sql: string) => fromMysqlXml(await run(RO.user, RO.password, sql));
  const extract = async (src: DbcatSourceInput) => {
    const { parts } = extractSqlOf(src);
    const out = {} as Record<DbcatKind, QResult>;
    for (const k of ['tables', 'columns', 'cons'] as const) out[k] = await q(parts[k]);
    return out;
  };
  let res: Record<DbcatKind, QResult>;
  let parsed: DbcatParsed;

  beforeAll(async () => {
    expectFreeMemory(5);
    ct = await new GenericContainer(IMAGE)
      .withEnvironment({ MYSQL_ROOT_PASSWORD: ROOT_PW })
      .withExposedPorts(3306)
      .withWaitStrategy(Wait.forLogMessage(/ready for connections.*port: 3306/))
      .withStartupTimeout(240_000)
      .start();
    await run('root', ROOT_PW, FIXTURE, false);
    res = await extract(SRC);
    parsed = parseExtract(res, SRC);
  }, 300_000);
  afterAll(async () => { await ct?.stop(); });

  it('조회 전용 계정(SELECT만) — 추출은 되고 쓰기 · 구조 변경은 막힌다', async () => {
    const g = await run(RO.user, RO.password, 'show grants', false);
    expect(g).toMatch(/GRANT SELECT ON `app`\.\*/);
    expect(g).not.toMatch(/INSERT|UPDATE|DELETE|CREATE|ALTER|DROP/);
    await expect(run(RO.user, RO.password, "insert into app.t_parent values (99, 'x', 0)")).rejects.toThrow(/denied/);
    await expect(run(RO.user, RO.password, 'create table app.t_x (id int)')).rejects.toThrow(/denied/);
  });

  it('출력 열 = 형식 v1(이름 · 순서), 세 결과를 CSV로 올리면 막음 없음', () => {
    expectFormatV1(res);
    expect(parsed.blocks).toEqual([]);
    expect(parsed.ok).toBe(true);
    expect(parsed.counts).toEqual({ t: 6, c: 11, k: 6 });
  });

  it('뷰 · 파티션 테이블은 한 번(PARTITIONED=Y, 파티션 p2025 · p2026은 행이 아님) · 원천 밖 스키마 제외', () => {
    const T = parsed.data.tables;
    expect(T.map((t) => `${t.s}.${t.t}`).sort()).toEqual(['app.t_child', 'app.t_nostat', 'app.t_parent', 'app.t_part', 'app.v_parent', 'app2.t_other']);
    expect(T.find((t) => t.t === 'v_parent')).toMatchObject({ ty: 'VIEW' });
    expect(T.find((t) => t.t === 't_part')).toMatchObject({ ty: 'TABLE', pt: 'Y' });
    expect(T.find((t) => t.t === 't_parent')).toMatchObject({ pt: 'N', cm: '부모, "따옴표"' });
    expect(parsed.data.cons.filter((k) => k.t === 't_part').map((k) => [k.k, k.ty, k.c, k.pos])).toEqual([['PRIMARY', 'P', 'id', 1], ['PRIMARY', 'P', 'dt', 2]]);
  });

  it('미수집 행 수 = NULL(뷰 — information_schema가 행 수를 모름) · 통계 일자는 늘 빈칸', () => {
    const T = parsed.data.tables;
    expect(T.find((t) => t.t === 'v_parent')!.rows).toBeNull();
    expect(T.every((t) => t.an === '')).toBe(true);
    expect(typeof T.find((t) => t.t === 't_parent')!.rows).toBe('number');
  });

  it('컬럼 — 길이 · 정밀도 · 소수 · NULL · 기본값 · 주석(한글)', () => {
    const C = parsed.data.columns;
    expect(C.find((c) => c.t === 't_parent' && c.c === 'name')).toMatchObject({ dt: 'VARCHAR', len: 50, cu: 'C', nl: 'N', cm: '이름', i: 2 });
    expect(C.find((c) => c.t === 't_parent' && c.c === 'amt')).toMatchObject({ dt: 'DECIMAL', p: 10, sc: 2, nl: 'Y', df: '0.00' });
  });

  it('같은 이름 FK(fk_same)가 두 스키마의 두 테이블에 · 테이블마다 PRIMARY — 섞이지 않는다', () => {
    const fk = parsed.data.cons.filter((k) => k.k === 'fk_same');
    expect(fk.map((k) => [k.s, k.t, k.ty, k.c, k.pos, k.rs, k.rt, k.rc, k.dr]).sort()).toEqual([
      ['app', 't_child', 'R', 'parent_id', 1, 'app', 't_parent', 'id', 'CASCADE'],
      ['app2', 't_other', 'R', 'parent_id', 1, 'app', 't_parent', 'id', 'NO ACTION'],
    ]);
    const pk = parsed.data.cons.filter((k) => k.k === 'PRIMARY');
    expect(pk.map((k) => `${k.s}.${k.t}.${k.c}`).sort()).toEqual(['app.t_child.id', 'app.t_parent.id', 'app.t_part.dt', 'app.t_part.id', 'app2.t_other.id']);
  });

  it('시스템 스키마 제외 — 원천에 mysql · sys · information_schema · performance_schema를 넣어도 결과에 없다', async () => {
    const r = await extract({ ...SRC, schemas: ['app', 'mysql', 'sys', 'information_schema', 'performance_schema'] });
    for (const k of ['tables', 'columns', 'cons'] as const) expect(new Set(r[k].rows.map((x) => x[0])), k).toEqual(new Set(['app']));
  });

  it('ALTER 초안 — 길이 · 타입 · NOT NULL 변경 · 컬럼 추가 · 새 테이블을 실제로 실행(문법 오류 없음), DROP은 주석만', async () => {
    const model = modelOf([
      { t: 'T_PARENT', cols: [{ c: 'ID', raw: 'INT', pk: true, nn: true, fk: false }, { c: 'NAME', raw: 'VARCHAR(100)', pk: false, nn: true, fk: false }, { c: 'AMT', raw: 'DECIMAL(10,2)', pk: false, nn: false, fk: false }, { c: 'NEW_COL', raw: 'VARCHAR(10)', pk: false, nn: false, fk: false }] },
      { t: 'T_CHILD', cols: [{ c: 'ID', raw: 'INT', pk: true, nn: true, fk: false }, { c: 'PARENT_ID', raw: 'INT', pk: false, nn: true, fk: true }] },
      { t: 'T_NOSTAT', cols: [{ c: 'ID', raw: 'BIGINT', pk: false, nn: false, fk: false }] },
      { t: 'T_NEW', cols: [{ c: 'ID', raw: 'INT', pk: true, nn: true, fk: false }, { c: 'NM', raw: 'VARCHAR(20)', pk: false, nn: false, fk: false }] },
    ]);
    const text = alterOf(parsed.data, SRC, model);
    const stmts = alterStatements(text);
    expect(stmts.some((s) => /^DROP\b/i.test(s))).toBe(false);
    expect(text).toMatch(/^-- DROP TABLE `app2`\.`t_other`;$/m);
    expect(stmts).toEqual(expect.arrayContaining([
      'ALTER TABLE `app`.`t_parent` MODIFY COLUMN `name` VARCHAR(100) NOT NULL',
      'ALTER TABLE `app`.`t_parent` ADD COLUMN `NEW_COL` VARCHAR(10)',
      'ALTER TABLE `app`.`t_child` MODIFY COLUMN `parent_id` INT NOT NULL',
      'ALTER TABLE `app`.`t_nostat` MODIFY COLUMN `id` BIGINT',
    ]));
    expect(stmts.find((s) => s.startsWith('CREATE TABLE `app`.`T_NEW`'))).toContain('CONSTRAINT `T_NEW_PK` PRIMARY KEY (`ID`)');
    for (const s of stmts) await run('root', ROOT_PW, s, false);
    const after = parseExtract(await extract(SRC), SRC).data;
    expect(after.columns.find((c) => c.t === 't_parent' && c.c === 'name')).toMatchObject({ len: 100, nl: 'N' });
    expect(after.columns.find((c) => c.t === 't_parent' && c.c === 'NEW_COL')).toMatchObject({ len: 10, nl: 'Y' });
    expect(after.columns.find((c) => c.t === 't_child' && c.c === 'parent_id')).toMatchObject({ nl: 'N' });
    expect(after.columns.find((c) => c.t === 't_nostat' && c.c === 'id')).toMatchObject({ dt: 'BIGINT' });
    expect(after.cons.filter((k) => k.t === 'T_NEW').map((k) => [k.k, k.ty, k.c])).toEqual([['PRIMARY', 'P', 'ID']]);
    expect(alterStatements(alterOf(after, SRC, model))).toEqual([]);
  });
});
