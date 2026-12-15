import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { isDbmsReserved } from '@neodb/rules';
import { DBCAT_FMT, DBCAT_KINDS, type DbcatKind, type DbcatParsed, type DbcatSourceInput } from '@neodb/domain';
import { alterOf, alterStatements, expectFormatV1, expectFreeMemory, extractSqlOf, modelOf, parseExtract, type QResult } from './dbcat-dbms-shared.js';

// T-P5-211 — 추출 SQL(Oracle · Tibero 글)을 실제 Oracle Database 23ai Free 컨테이너에서 CREATE SESSION + 객체 SELECT만 받은 계정으로 실행 →
// 형식 v1 · 올리기 판정 · 경계 사례, 그리고 비교 결과로 만든 ALTER 초안을 같은 DB에서 실제로 실행.
// 클라이언트 라이브러리를 더하지 않으려고 컨테이너 안 sqlplus(SET MARKUP CSV ON)로 읽는다. 컨테이너 메모리 약 2GB — 한 번에 하나만.
// 실행: VITEST_MAX_FORKS=2 npx vitest run -c vitest.integration.config.ts apps/api/test/integration/dbcat-dbms-oracle.test.ts
const IMAGE = 'gvenzl/oracle-free:23-slim-faststart';
const SYS_PW = 'Sys_it_pw1';
const RO = { user: 'CAT_RO', password: 'CatRo_it_pw1' };
const SRC: DbcatSourceInput = { id: 'SRC-IT-DV', dbms: 'Oracle', schemas: ['APP', 'APP2'] };

const FIXTURE = `
CREATE USER APP IDENTIFIED BY "App_it_pw1" QUOTA UNLIMITED ON USERS;
CREATE USER APP2 IDENTIFIED BY "App_it_pw2" QUOTA UNLIMITED ON USERS;
CREATE USER APP3 IDENTIFIED BY "App_it_pw3" QUOTA UNLIMITED ON USERS;
GRANT CREATE TABLE, CREATE VIEW, CREATE MATERIALIZED VIEW TO APP;
CREATE USER ${RO.user} IDENTIFIED BY "${RO.password}";
GRANT CREATE SESSION TO ${RO.user};
CREATE TABLE APP.T_PARENT (ID NUMBER(10) PRIMARY KEY, NAME VARCHAR2(50 CHAR) NOT NULL, AMT NUMBER(10,2) DEFAULT 0, NEG NUMBER(5,-2));
COMMENT ON TABLE APP.T_PARENT IS '부모, "따옴표"';
COMMENT ON COLUMN APP.T_PARENT.NAME IS '이름';
GRANT REFERENCES ON APP.T_PARENT TO APP2;
CREATE TABLE APP.T_CHILD (ID NUMBER(10) PRIMARY KEY, PARENT_ID NUMBER(10), NOTE CLOB, CONSTRAINT FK_SAME FOREIGN KEY (PARENT_ID) REFERENCES APP.T_PARENT(ID) ON DELETE CASCADE);
CREATE TABLE APP2.T_OTHER (ID NUMBER(10) PRIMARY KEY, PARENT_ID NUMBER(10), CONSTRAINT FK_SAME FOREIGN KEY (PARENT_ID) REFERENCES APP.T_PARENT(ID));
CREATE TABLE APP.T_NOSTAT (ID NUMBER);
CREATE VIEW APP.V_PARENT AS SELECT ID FROM APP.T_PARENT;
CREATE MATERIALIZED VIEW APP.MV_PARENT AS SELECT ID FROM APP.T_PARENT;
CREATE TABLE APP.T_PART (ID NUMBER(10), DT DATE NOT NULL, CONSTRAINT PK_PART PRIMARY KEY (ID, DT)) PARTITION BY RANGE (DT) (PARTITION P2025 VALUES LESS THAN (DATE '2026-01-01'), PARTITION P2026 VALUES LESS THAN (DATE '2027-01-01'));
CREATE TABLE APP3.T_HIDDEN (ID NUMBER);
INSERT INTO APP.T_PARENT (ID, NAME) SELECT LEVEL, 'n' || LEVEL FROM DUAL CONNECT BY LEVEL <= 10;
COMMIT;
BEGIN DBMS_STATS.GATHER_TABLE_STATS('APP', 'T_PARENT'); END;
/
BEGIN
  FOR o IN (SELECT OWNER, OBJECT_NAME FROM DBA_OBJECTS WHERE OWNER IN ('APP', 'APP2', 'APP3') AND OBJECT_TYPE IN ('TABLE', 'VIEW', 'MATERIALIZED VIEW')) LOOP
    EXECUTE IMMEDIATE 'GRANT SELECT ON ' || o.OWNER || '.' || o.OBJECT_NAME || ' TO ${RO.user}';
  END LOOP;
END;
/
`;

/** sqlplus는 문자 열 머리를 값 폭으로 자른다(TABLE_TYPE → TABLE) — 형식 v1 문자 열 · 시험 질의 열에 폭을 준다(숫자 열은 머리를 자르지 않음) */
const NUM_COLS = new Set(['COLUMN_ID', 'NUM_ROWS', 'DATA_LENGTH', 'DATA_PRECISION', 'DATA_SCALE', 'POSITION']);
const CHAR_COLS = [...new Set([...DBCAT_KINDS.flatMap((k) => DBCAT_FMT[k].cols), 'PRIVILEGE'])].filter((c) => !NUM_COLS.has(c)).map((c) => `COLUMN ${c} FORMAT A1000`);
const unent =(s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d))).replace(/&amp;/g, '&');
/** sqlplus MARKUP HTML 표 → QResult. 칸 값은 앞뒤 공백 · 탭을 자르고, &nbsp;(빈칸) = NULL(Oracle은 빈 글자 = NULL) */
function fromSqlplusHtml(html: string): QResult {
  const cell = (s: string) => { const v = unent(s.replace(/^\s+|\s+$/g, '')); return v === '&nbsp;' || v === '' ? null : v; };
  const cols = [...html.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => cell(m[1]!) ?? '');
  const rows = [...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => cell(c[1]!))).filter((r) => r.length);
  return { cols, rows };
}

describe('통합: DB 카탈로그 추출 SQL · ALTER 초안 — 실제 Oracle Free(T-P5-211)', () => {
  let ct: StartedTestContainer;
  let n = 0;
  /**
   * 컨테이너 안 sqlplus로 스크립트 실행 — 오류면 throw. table이면 MARKUP HTML 출력.
   * (MARKUP CSV는 LONG 열 DATA_DEFAULT 값의 닫는 따옴표를 빠뜨려 ‘"0,’처럼 깨진 CSV를 낸다 — sqlplus 클라이언트 문제라 HTML 표로 읽는다)
   */
  const sqlplus = async (user: string, pw: string, body: string, table = false): Promise<string> => {
    const file = `/tmp/it-${++n}.sql`;
    const head = ['WHENEVER SQLERROR EXIT FAILURE', 'SET FEEDBACK OFF', 'SET SQLBLANKLINES ON', 'SET DEFINE OFF',
      ...(table ? ["SET MARKUP HTML ON TABLE '' ENTMAP ON PREFORMAT OFF", 'SET PAGESIZE 50000', 'SET LONG 4000', 'SET LINESIZE 32767', ...CHAR_COLS] : [])];
    await ct.copyContentToContainer([{ content: `${head.join('\n')}\n${body}\nEXIT\n`, target: file }]);
    const r = await ct.exec(['env', 'NLS_LANG=AMERICAN_AMERICA.AL32UTF8', 'sqlplus', '-S', '-L', `${user}/"${pw}"@//localhost:1521/FREEPDB1`, `@${file}`]);
    if (r.exitCode !== 0 || /\b(ORA|SP2)-\d+/.test(r.output)) throw new Error(`sqlplus 실패(${r.exitCode}): ${r.output.trim().slice(0, 1500)}`);
    return r.stdout;
  };
  const q = async (sql: string) => fromSqlplusHtml(await sqlplus(RO.user, RO.password, `${sql};`, true));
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
      .withEnvironment({ ORACLE_PASSWORD: SYS_PW })
      .withExposedPorts(1521)
      .withWaitStrategy(Wait.forLogMessage('DATABASE IS READY TO USE!'))
      .withStartupTimeout(280_000)
      .start();
    await sqlplus('system', SYS_PW, FIXTURE);
    res = await extract(SRC);
    parsed = parseExtract(res, SRC);
  }, 300_000);
  afterAll(async () => { await ct?.stop(); });

  it('조회 전용 계정(CREATE SESSION + 객체 SELECT) — 추출은 되고 쓰기 · 구조 변경은 막힌다', async () => {
    const p = await q("SELECT PRIVILEGE FROM USER_SYS_PRIVS UNION ALL SELECT DISTINCT PRIVILEGE FROM USER_TAB_PRIVS WHERE GRANTEE = 'CAT_RO'");
    expect(p.rows.map((r) => r[0]).sort()).toEqual(['CREATE SESSION', 'SELECT']);
    await expect(sqlplus(RO.user, RO.password, "INSERT INTO APP.T_PARENT (ID, NAME) VALUES (99, 'x');")).rejects.toThrow(/ORA-01031|ORA-41900/);
    await expect(sqlplus(RO.user, RO.password, 'CREATE TABLE T_X (ID NUMBER);')).rejects.toThrow(/ORA-01031|ORA-41900/);
  });

  it('출력 열 = 형식 v1(이름 · 순서), 세 결과를 CSV로 올리면 막음 없음', () => {
    expectFormatV1(res);
    expect(parsed.blocks).toEqual([]);
    expect(parsed.ok).toBe(true);
    // 제약 7 = PK 5(T_PARENT · T_CHILD · T_OTHER · PK_PART · 구체화 뷰 MV_PARENT의 기본 키 기반 저장 테이블 PK) + FK_SAME 2
    expect(parsed.counts).toEqual({ t: 7, c: 14, k: 7 });
  });

  it('구체화 뷰 한 번(MVIEW — 같은 이름 저장 테이블과 겹치지 않음) · 뷰 · 파티션(P2025 · P2026) 제외 · 원천 밖 스키마(APP3) 제외', () => {
    const T = parsed.data.tables;
    expect(T.map((t) => `${t.s}.${t.t}`).sort()).toEqual(['APP.MV_PARENT', 'APP.T_CHILD', 'APP.T_NOSTAT', 'APP.T_PARENT', 'APP.T_PART', 'APP.V_PARENT', 'APP2.T_OTHER']);
    expect(T.filter((t) => t.t === 'MV_PARENT')).toEqual([expect.objectContaining({ ty: 'MVIEW' })]);
    expect(parsed.data.columns.filter((c) => c.t === 'MV_PARENT').map((c) => c.c)).toEqual(['ID']);
    expect(T.find((t) => t.t === 'V_PARENT')).toMatchObject({ ty: 'VIEW' });
    expect(T.find((t) => t.t === 'T_PART')).toMatchObject({ ty: 'TABLE', pt: 'Y' });
    expect(T.find((t) => t.t === 'T_PARENT')).toMatchObject({ pt: 'N', cm: '부모, "따옴표"', rows: 10 });
    expect(T.find((t) => t.t === 'T_PARENT')!.an).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Set(parsed.data.columns.map((c) => c.s))).toEqual(new Set(['APP', 'APP2']));
  });

  it('미수집 행 수 = NULL(통계 없음 · 뷰), 수집한 테이블은 숫자', () => {
    const T = parsed.data.tables;
    expect(T.find((t) => t.t === 'T_NOSTAT')).toMatchObject({ rows: null, an: '' });
    expect(T.find((t) => t.t === 'V_PARENT')!.rows).toBeNull();
  });

  it('컬럼 — 음수 소수 자릿수 NUMBER(5,-2) · CHAR 단위 길이 · NULL · 기본값 · 주석(한글)', () => {
    const C = parsed.data.columns;
    expect(C.find((c) => c.t === 'T_PARENT' && c.c === 'NEG')).toMatchObject({ dt: 'NUMBER', p: 5, sc: -2 });
    expect(C.find((c) => c.t === 'T_PARENT' && c.c === 'NAME')).toMatchObject({ dt: 'VARCHAR2', len: 50, cu: 'C', nl: 'N', cm: '이름', i: 2 });
    expect(C.find((c) => c.t === 'T_PARENT' && c.c === 'AMT')).toMatchObject({ dt: 'NUMBER', p: 10, sc: 2, nl: 'Y' });
    expect(C.find((c) => c.t === 'T_PARENT' && c.c === 'AMT')!.df.trim()).toBe('0');
  });

  it('같은 이름 FK(FK_SAME)가 두 스키마의 두 테이블에 — 섞이지 않고 각자 참조 · 삭제 규칙', () => {
    const fk = parsed.data.cons.filter((k) => k.k === 'FK_SAME');
    expect(fk.map((k) => [k.s, k.t, k.ty, k.c, k.pos, k.rs, k.rt, k.rc, k.dr]).sort()).toEqual([
      ['APP', 'T_CHILD', 'R', 'PARENT_ID', 1, 'APP', 'T_PARENT', 'ID', 'CASCADE'],
      ['APP2', 'T_OTHER', 'R', 'PARENT_ID', 1, 'APP', 'T_PARENT', 'ID', 'NO ACTION'],
    ]);
    expect(parsed.data.cons.filter((k) => k.k === 'PK_PART').map((k) => [k.c, k.pos])).toEqual([['ID', 1], ['DT', 2]]);
  });

  it('시스템 스키마 제외 — 원천에 SYS · SYSTEM · XDB · PUBLIC을 넣어도 결과에 없다', async () => {
    const r = await extract({ ...SRC, schemas: ['APP', 'SYS', 'SYSTEM', 'XDB', 'PUBLIC'] });
    for (const k of ['tables', 'columns', 'cons'] as const) expect(new Set(r[k].rows.map((x) => x[0])), k).toEqual(new Set(['APP']));
  });

  it('Tibero용 추출 SQL 글 — 같은 ALL_* 문장이라 Oracle 딕셔너리에서 같은 결과(Tibero 실제 실행은 고객 표본 — 별도 fixme)', async () => {
    const tb = await extract({ ...SRC, dbms: 'Tibero' });
    expectFormatV1(tb);
    for (const k of ['tables', 'columns', 'cons'] as const) expect(tb[k], k).toEqual(res[k]);
  });

  it('ALTER 초안 — 길이 · 정밀도 · NOT NULL 변경 · 컬럼 추가(예약어 인용) · 새 테이블을 실제로 실행(문법 오류 없음), LOB 변환 · DROP은 주석만', async () => {
    const model = modelOf([
      { t: 'T_PARENT', cols: [{ c: 'ID', raw: 'NUMBER(10)', pk: true, nn: true, fk: false }, { c: 'NAME', raw: 'VARCHAR2(100 CHAR)', pk: false, nn: true, fk: false }, { c: 'AMT', raw: 'NUMBER(10,2)', pk: false, nn: false, fk: false }, { c: 'NEG', raw: 'NUMBER(5,-2)', pk: false, nn: false, fk: false }, { c: 'LEVEL', raw: 'NUMBER(3)', pk: false, nn: false, fk: false }] },
      { t: 'T_CHILD', cols: [{ c: 'ID', raw: 'NUMBER(10)', pk: true, nn: true, fk: false }, { c: 'PARENT_ID', raw: 'NUMBER(10)', pk: false, nn: true, fk: true }, { c: 'NOTE', raw: 'VARCHAR2(4000)', pk: false, nn: false, fk: false }] },
      { t: 'T_NOSTAT', cols: [{ c: 'ID', raw: 'NUMBER(19)', pk: false, nn: false, fk: false }] },
      { t: 'T_NEW', cols: [{ c: 'ID', raw: 'NUMBER(10)', pk: true, nn: true, fk: false }, { c: 'NM', raw: 'VARCHAR2(20 CHAR)', pk: false, nn: false, fk: false }] },
    ]);
    const text = alterOf(parsed.data, SRC, model, (u) => isDbmsReserved(u, 'Oracle'));
    const stmts = alterStatements(text);
    expect(stmts.some((s) => /^DROP\b/i.test(s))).toBe(false);
    expect(text).toMatch(/^-- DROP TABLE APP2\.T_OTHER;$/m);
    expect(text).toMatch(/^-- 주의: NOTE CLOB → VARCHAR2\(4000\) — LOB · LONG과 다른 타입 사이는 MODIFY로 바꿀 수 없습니다/m);
    expect(stmts.some((s) => /NOTE/.test(s))).toBe(false);
    expect(stmts).toEqual(expect.arrayContaining([
      'ALTER TABLE APP.T_PARENT MODIFY (NAME VARCHAR2(100 CHAR))',
      'ALTER TABLE APP.T_PARENT ADD ("LEVEL" NUMBER(3))',
      'ALTER TABLE APP.T_CHILD MODIFY (PARENT_ID NOT NULL)',
      'ALTER TABLE APP.T_NOSTAT MODIFY (ID NUMBER(19))',
    ]));
    expect(stmts.find((s) => s.startsWith('CREATE TABLE APP.T_NEW'))).toContain('CONSTRAINT T_NEW_PK PRIMARY KEY (ID)');
    await sqlplus('system', SYS_PW, stmts.map((s) => `${s};`).join('\n'));
    await sqlplus('system', SYS_PW, `GRANT SELECT ON APP.T_NEW TO ${RO.user};`);
    const after = parseExtract(await extract(SRC), SRC).data;
    expect(after.columns.find((c) => c.t === 'T_PARENT' && c.c === 'NAME')).toMatchObject({ len: 100, nl: 'N' });
    expect(after.columns.find((c) => c.t === 'T_PARENT' && c.c === 'LEVEL')).toMatchObject({ p: 3, nl: 'Y' });
    expect(after.columns.find((c) => c.t === 'T_CHILD' && c.c === 'PARENT_ID')).toMatchObject({ nl: 'N' });
    expect(after.columns.find((c) => c.t === 'T_NOSTAT' && c.c === 'ID')).toMatchObject({ p: 19 });
    expect(after.cons.filter((k) => k.t === 'T_NEW').map((k) => [k.k, k.ty, k.c])).toEqual([['T_NEW_PK', 'P', 'ID']]);
    // 같은 모델로 다시 비교하면 실행할 ALTER가 없다(LOB 변환은 주석으로 남음)
    expect(alterStatements(alterOf(after, SRC, model, (u) => isDbmsReserved(u, 'Oracle')))).toEqual([]);
  });
});
