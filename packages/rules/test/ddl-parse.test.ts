import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DDL_SHEET, DEFAULT_IMPORT_CHOICES, type DdlDialect, type DdlParseResult } from '@neodb/domain';
import { checkDdl, ddlSheet, parseDdl } from '../src/ddl-parse.js';
import { planModelDef, type ModelDefPlanInput, type PlanArea } from '../src/model-def-plan.js';

const HERE = dirname(fileURLToPath(import.meta.url));
/** 방언별 정상 · 경고 · 오류 표본 = fixtures/ddl/parse, DDL 생성기 골든 = fixtures/ddl(ddl.test.ts가 8개만 있기를 요구) */
const fx = (name: string): string => readFileSync(resolve(HERE, /\.(create|alter)\.sql$/.test(name) ? 'fixtures/ddl' : 'fixtures/ddl/parse', name), 'utf8');
const notes = (r: DdlParseResult, lv?: 'warn' | 'err') => r.notes.filter((n) => !lv || n.lv === lv).map((n) => `${n.line}:${n.code}`);
const tbl = (r: DdlParseResult, name: string) => {
  const t = r.tables.find((x) => x.name === name);
  if (!t) throw new Error(`테이블 없음 ${name}`);
  return t;
};
const colOf = (r: DdlParseResult, t: string, c: string) => {
  const x = tbl(r, t).columns.find((y) => y.name === c);
  if (!x) throw new Error(`컬럼 없음 ${t}.${c}`);
  return x;
};

describe('[RV-R03] DDL 파서 — Oracle', () => {
  const r = parseDdl(fx('oracle-ok.sql'), 'Oracle');

  it('정상 — 테이블 3 · 경고 · 오류 없음 · 스키마 접두어와 따옴표를 벗긴 이름', () => {
    expect(notes(r)).toEqual([]);
    expect(r.tables.map((t) => `${t.schema ?? ''}.${t.name}`)).toEqual(['HR.TB_DEPT', 'HR.TB_EMP', '.TB_EMP_HIST']);
    expect(r.stats).toMatchObject({ tables: 3, columns: 12, indexes: 2, warnings: 0, errors: 0 });
  });

  it('컬럼 — 타입 · 길이 · 소수점 · NOT NULL · DEFAULT(문자열 안의 세미콜론) · 줄 뒤 주석(-- 한글명) · 줄 번호', () => {
    expect(tbl(r, 'TB_DEPT')).toMatchObject({ note: '부서', line: 3 });
    expect(colOf(r, 'TB_DEPT', 'DEPT_CD')).toMatchObject({ type: 'VARCHAR2', len: '10', scale: null, notNull: true, note: '부서코드', pk: true, line: 4 });
    expect(colOf(r, 'TB_DEPT', 'DEPT_NM')).toMatchObject({ defaultValue: "'a;b'", notNull: true, note: '부서명' });
    expect(colOf(r, 'TB_DEPT', 'USE_YN')).toMatchObject({ type: 'CHAR', len: '1', defaultValue: "'Y'", notNull: false });
    expect(colOf(r, 'TB_EMP', 'SAL_AMT')).toMatchObject({ type: 'NUMBER', len: '15', scale: '2' });
    expect(colOf(r, 'TB_EMP', 'REG_DT')).toMatchObject({ type: 'DATE', len: null, defaultValue: 'SYSDATE' });
    expect(colOf(r, 'TB_EMP', 'Mixed_Col')).toMatchObject({ type: 'TIMESTAMP WITH TIME ZONE', typeText: 'TIMESTAMP(6) WITH TIME ZONE', len: '6' });
  });

  it('제약 — 인라인 PK · 표 수준 PK(USING INDEX 건너뜀) · ALTER ADD PK/FK · UNIQUE · CHECK · 인라인 REFERENCES ON DELETE', () => {
    expect(tbl(r, 'TB_DEPT').pk).toEqual({ name: 'PK_TB_DEPT', cols: ['DEPT_CD'], line: 7 });
    expect(tbl(r, 'TB_DEPT').checks).toEqual([{ name: null, expr: "USE_YN IN ('Y', 'N')", line: 6 }]);
    expect(tbl(r, 'TB_EMP').pk).toMatchObject({ name: null, cols: ['EMP_NO'] });
    expect(tbl(r, 'TB_EMP').uniques).toEqual([{ name: 'UK_TB_EMP_NM', cols: ['EMP_NM'], line: 17 }]);
    expect(tbl(r, 'TB_EMP').fks).toEqual([{ name: null, cols: ['DEPT_CD'], refSchema: 'HR', refTable: 'TB_DEPT', refCols: ['DEPT_CD'], onDelete: 'SET NULL', line: 13 }]);
    expect(tbl(r, 'TB_EMP_HIST').pk).toEqual({ name: 'PK_TB_EMP_HIST', cols: ['EMP_NO', 'HIST_SN'], line: 26 });
    expect(tbl(r, 'TB_EMP_HIST').columns.filter((c) => c.pk).map((c) => c.name)).toEqual(['EMP_NO', 'HIST_SN']);
    expect(tbl(r, 'TB_EMP_HIST').fks).toEqual([{ name: 'FK_HIST_EMP', cols: ['EMP_NO'], refSchema: null, refTable: 'TB_EMP', refCols: ['EMP_NO'], onDelete: null, line: 27 }]);
  });

  it('COMMENT ON TABLE/COLUMN(스키마 있음 · 없음, \'\' 이스케이프) · 인덱스(UNIQUE · DESC · 슬래시 끝)', () => {
    expect(tbl(r, 'TB_EMP').comment).toBe('사원');
    expect(colOf(r, 'TB_EMP', 'EMP_NO').comment).toBe('사원번호');
    expect(colOf(r, 'TB_EMP', 'EMP_NM').comment).toBe("사원'명");
    expect(tbl(r, 'TB_EMP_HIST').comment).toBe('사원이력');
    expect(r.indexes).toEqual([
      { name: 'UX_EMP_NM', schema: 'HR', table: 'TB_EMP', cols: ['EMP_NM'], unique: true, line: 34 },
      { name: 'IX_HIST_DT', schema: null, table: 'TB_EMP_HIST', cols: ['HIST_SN', 'EMP_NO'], unique: false, line: 35 },
    ]);
  });

  it('경고 — 시퀀스 · 트리거(PL/SQL 블록은 / 까지 한 문장) · GRANT · 없는 테이블/컬럼 COMMENT · ALTER MODIFY · CREATE TABLE AS SELECT', () => {
    const w = parseDdl(fx('oracle-warn.sql'), 'Oracle');
    expect(notes(w)).toEqual(['2:DDL_UNKNOWN_STATEMENT', '9:DDL_UNKNOWN_STATEMENT', '16:DDL_UNKNOWN_STATEMENT', '17:DDL_TARGET_MISSING', '18:DDL_COLUMN_MISSING', '19:DDL_UNSUPPORTED', '20:DDL_UNSUPPORTED']);
    expect(w.tables.map((t) => t.name)).toEqual(['TB_ORDER']);
    expect(w.notes[0]!.head).toBe('CREATE SEQUENCE SQ_ORDER START WITH 1 INCREMENT BY 1');
    expect(w.notes[0]!.msg).toBe('읽지 않는 문장이라 건너뜁니다 — CREATE SEQUENCE SQ_ORDER START WITH 1 INCREMENT BY 1');
    expect(w.notes[4]!.msg).toBe('COMMENT ON COLUMN — 테이블 TB_ORDER에 컬럼 NONE_COL이(가) 없어 건너뜁니다');
    expect(w.notes.every((n) => n.lv === 'warn')).toBe(true);
  });

  it('오류 — 빈 항목(그 테이블에 오류 줄) · 같은 테이블 두 번 · 닫히지 않은 문자열(그 뒤는 읽지 않음)', () => {
    const e = parseDdl(fx('oracle-err.sql'), 'Oracle');
    expect(notes(e)).toEqual(['7:DDL_SYNTAX', '10:DDL_DUP_TABLE', '16:DDL_UNCLOSED']);
    expect(e.tables.map((t) => [t.name, t.dropped.map((d) => d.line)])).toEqual([['TB_OK', []], ['TB_BAD', [7]]]);
    expect(tbl(e, 'TB_BAD').columns.map((c) => c.name)).toEqual(['ID', 'NM']);
    expect(e.notes[0]!.msg).toBe('문법 오류 — 컬럼 이름 자리에 ‘,’이(가) 있습니다');
    expect(e.notes[1]!.params).toMatchObject({ table: 'TB_OK', first: 1 });
    expect(e.notes[2]!.msg).toBe('문자열이(가) 닫히지 않은 채 끝났습니다');
    expect(e.stats).toMatchObject({ tables: 2, errors: 3, warnings: 0 });
  });
});

describe('[RV-R03] DDL 파서 — Tibero(Oracle 호환 문법)', () => {
  it('정상 — 스키마 · 복합 PK · FK ON DELETE CASCADE · COMMENT · 인덱스', () => {
    const r = parseDdl(fx('tibero-ok.sql'), 'Tibero');
    expect(notes(r)).toEqual([]);
    expect(r.tables.map((t) => t.name)).toEqual(['TB_CUST', 'TB_CUST_ADDR']);
    expect(tbl(r, 'TB_CUST_ADDR').pk!.cols).toEqual(['CUST_ID', 'ADDR_SN']);
    expect(tbl(r, 'TB_CUST_ADDR').fks[0]).toMatchObject({ refSchema: 'TBR', refTable: 'TB_CUST', refCols: ['CUST_ID'], onDelete: 'CASCADE' });
    expect(colOf(r, 'TB_CUST', 'CUST_NM').comment).toBe('고객명');
    expect(colOf(r, 'TB_CUST', 'GRADE_CD').defaultValue).toBe("'01'");
    expect(r.indexes.map((i) => `${i.table}(${i.cols.join(',')})`)).toEqual(['TB_CUST(CUST_NM)']);
  });

  it('경고 — 뷰 · 없는 테이블 인덱스 · 없는 컬럼 인덱스 · 부모가 없는 FK는 그대로 읽는다(관계 판정은 계획 몫)', () => {
    const r = parseDdl(fx('tibero-warn.sql'), 'Tibero');
    expect(notes(r)).toEqual(['5:DDL_UNKNOWN_STATEMENT', '6:DDL_TARGET_MISSING', '7:DDL_COLUMN_MISSING']);
    expect(r.indexes).toEqual([]);
    expect(tbl(r, 'TB_ITEM').fks).toEqual([{ name: 'FK_NONE', cols: ['ITEM_CD'], refSchema: null, refTable: 'TB_PARENT', refCols: ['P_CD'], onDelete: null, line: 8 }]);
  });

  it('오류 — 테이블 이름 없음 · REFERENCES 빠짐 · 닫히지 않은 주석', () => {
    const r = parseDdl(fx('tibero-err.sql'), 'Tibero');
    expect(notes(r)).toEqual(['5:DDL_SYNTAX', '9:DDL_SYNTAX', '11:DDL_UNCLOSED']);
    expect(r.notes[0]!.params).toEqual({ expected: '테이블 이름', got: '(' });
    expect(r.notes[1]!.params).toEqual({ expected: 'REFERENCES', got: 'TB_B' });
    expect(r.notes[2]!.params).toEqual({ what: '여러 줄 주석' });
    expect(r.tables.map((t) => t.name)).toEqual(['TB_A']);
    expect(tbl(r, 'TB_A').fks).toEqual([]);
  });
});

describe('[RV-R03] DDL 파서 — PostgreSQL', () => {
  const r = parseDdl(fx('postgresql-ok.sql'), 'PostgreSQL');

  it('정상 — IF NOT EXISTS · 여러 낱말 타입 · 배열 · GENERATED · 달러 따옴표 함수는 한 문장 경고', () => {
    expect(notes(r)).toEqual(['23:DDL_UNKNOWN_STATEMENT']);
    expect(r.tables.map((t) => t.name)).toEqual(['tb_board', 'tb_reply']);
    expect(colOf(r, 'tb_board', 'title_nm')).toMatchObject({ type: 'CHARACTER VARYING', len: '200', notNull: true });
    expect(colOf(r, 'tb_board', 'tags')).toMatchObject({ type: 'VARCHAR[]', typeText: 'varchar(30)[]', len: '30' });
    expect(colOf(r, 'tb_board', 'score')).toMatchObject({ type: 'DOUBLE PRECISION', len: null });
    expect(colOf(r, 'tb_board', 'amt')).toMatchObject({ type: 'NUMERIC', len: '12', scale: '2' });
    expect(colOf(r, 'tb_board', 'view_cnt')).toMatchObject({ defaultValue: '0', notNull: true });
    expect(colOf(r, 'tb_board', 'reg_dt')).toMatchObject({ type: 'TIMESTAMP WITH TIME ZONE', defaultValue: 'now()' });
    expect(colOf(r, 'tb_reply', 'reply_id')).toMatchObject({ type: 'BIGINT', pk: true, defaultValue: null });
  });

  it('따옴표 식별자(공백 포함) · COMMENT · REFERENCES 컬럼 생략(null = 부모 PK) · 인덱스 CONCURRENTLY · USING', () => {
    expect(colOf(r, 'tb_board', 'Writer ID').comment).toBe('작성자ID');
    expect(tbl(r, 'tb_board').comment).toBe('게시판');
    expect(tbl(r, 'tb_reply').fks).toEqual([{ name: 'fk_reply_board', cols: ['board_id'], refSchema: 'public', refTable: 'tb_board', refCols: null, onDelete: 'CASCADE', line: 19 }]);
    expect(tbl(r, 'tb_reply').uniques[0]!.cols).toEqual(['board_id', 'reply_cn']);
    expect(r.indexes.map((i) => [i.name, i.table, i.unique, i.cols.join(',')])).toEqual([['ux_board_title', 'tb_board', true, 'title_nm'], ['ix_reply_board', 'tb_reply', false, 'board_id']]);
  });

  it('경고 — SET · EXTENSION · ALTER의 PK는 읽고 ADD COLUMN은 경고 · LIKE · DO 블록', () => {
    const w = parseDdl(fx('postgresql-warn.sql'), 'PostgreSQL');
    expect(notes(w)).toEqual(['1:DDL_UNKNOWN_STATEMENT', '2:DDL_UNKNOWN_STATEMENT', '7:DDL_UNSUPPORTED', '8:DDL_UNSUPPORTED', '9:DDL_UNKNOWN_STATEMENT']);
    expect(tbl(w, 'tb_code').pk!.cols).toEqual(['code_id']);
    expect(w.tables.map((t) => t.name)).toEqual(['tb_code']);
    expect(w.notes[2]!.params.what).toBe('ALTER TABLE … ADD COLUMN');
  });

  it('오류 — 닫는 괄호 없음 · IS 뒤 문자열 없음 · 닫히지 않은 따옴표 식별자', () => {
    const e = parseDdl(fx('postgresql-err.sql'), 'PostgreSQL');
    expect(notes(e)).toEqual(['7:DDL_SYNTAX', '8:DDL_SYNTAX', '9:DDL_UNCLOSED']);
    expect(e.notes[0]!.params).toEqual({ expected: '‘)’', got: '문장 끝' });
    expect(e.notes[1]!.params).toEqual({ expected: '설명 문자열', got: '문장 끝' });
    expect(e.notes[2]!.params).toEqual({ what: '따옴표 식별자' });
    expect(e.tables.map((t) => t.name)).toEqual(['tb_a']);
  });
});

describe('[RV-R03] DDL 파서 — MySQL', () => {
  const r = parseDdl(fx('mysql-ok.sql'), 'MySQL');

  it('정상 — 역따옴표 · COMMENT 절 · UNSIGNED · ENUM · CHARACTER SET/COLLATE · ON UPDATE · 표 COMMENT= · DELIMITER 블록', () => {
    expect(notes(r)).toEqual(['24:DDL_UNKNOWN_STATEMENT']);
    expect(r.tables.map((t) => `${t.schema ?? ''}.${t.name}`)).toEqual(['shop.tb_product', '.tb_order_item']);
    expect(colOf(r, 'tb_product', 'prod_id')).toMatchObject({ type: 'INT UNSIGNED', notNull: true, comment: '상품ID', pk: true });
    expect(colOf(r, 'tb_product', 'price_amt')).toMatchObject({ type: 'DECIMAL', len: '12', scale: '2', defaultValue: '0.00' });
    expect(colOf(r, 'tb_product', 'status_cd')).toMatchObject({ type: 'ENUM', typeText: "ENUM('ON','OFF')", len: null, defaultValue: "'ON'", comment: '상태코드' });
    expect(colOf(r, 'tb_product', 'memo_cn')).toMatchObject({ type: 'TEXT', comment: "it's;memo" });
    expect(colOf(r, 'tb_product', 'upd_dt')).toMatchObject({ type: 'DATETIME', defaultValue: 'CURRENT_TIMESTAMP' });
    expect(tbl(r, 'tb_product').comment).toBe('상품');
    expect(tbl(r, 'tb_order_item').comment).toBe('주문상품');
  });

  it('표 수준 PK · UNIQUE KEY · KEY/INDEX(인덱스로) · FK ON DELETE · CREATE INDEX', () => {
    expect(tbl(r, 'tb_product').uniques).toEqual([{ name: 'uk_prod_nm', cols: ['prod_nm'], line: 10 }]);
    expect(tbl(r, 'tb_order_item').pk!.cols).toEqual(['order_no', 'prod_id']);
    expect(tbl(r, 'tb_order_item').fks[0]).toMatchObject({ name: 'fk_item_prod', refTable: 'tb_product', refCols: ['prod_id'], onDelete: 'RESTRICT' });
    expect(r.indexes.map((i) => `${i.name}:${i.table}(${i.cols.join(',')})`)).toEqual(['ix_status:tb_product(status_cd,upd_dt)', 'ix_prod:tb_order_item(prod_id)', 'ix_item_qty:tb_order_item(qty)']);
  });

  it('경고 — USE · SET · DROP · INSERT(문자열 안 세미콜론) · ALTER ADD COLUMN', () => {
    const w = parseDdl(fx('mysql-warn.sql'), 'MySQL');
    expect(notes(w)).toEqual(['1:DDL_UNKNOWN_STATEMENT', '2:DDL_UNKNOWN_STATEMENT', '3:DDL_UNKNOWN_STATEMENT', '8:DDL_UNKNOWN_STATEMENT', '9:DDL_UNSUPPORTED']);
    expect(w.tables.map((t) => t.name)).toEqual(['tb_user']);
  });

  it('오류 — FK 컬럼 괄호 없음(그 테이블 오류 줄) · 닫히지 않은 역따옴표', () => {
    const e = parseDdl(fx('mysql-err.sql'), 'MySQL');
    expect(notes(e)).toEqual(['6:DDL_SYNTAX', '8:DDL_UNCLOSED']);
    expect(e.tables.map((t) => [t.name, t.dropped.map((d) => d.line)])).toEqual([['tb_ok', []], ['tb_fk', [6]]]);
    expect(e.notes[0]!.params).toEqual({ expected: '‘(’', got: 'REFERENCES' });
  });
});

describe('[RV-R03] DDL 파서 — 공통 규칙', () => {
  it('CREATE TABLE이 없으면 DDL_NO_TABLE(1줄 · 오류) · 빈 입력도 같다', () => {
    expect(notes(parseDdl('SELECT 1 FROM DUAL;', 'Oracle'))).toEqual(['1:DDL_UNKNOWN_STATEMENT', '1:DDL_NO_TABLE']);
    expect(notes(parseDdl('  \n', 'MySQL'))).toEqual(['1:DDL_NO_TABLE']);
  });

  it('끝 세미콜론이 없는 마지막 문장도 읽고, 한 줄에 여러 컬럼이면 같은 줄 번호', () => {
    const r = parseDdl('create table t (a int, b varchar(3) not null)', 'PostgreSQL');
    expect(r.tables[0]!.columns.map((c) => [c.name, c.type, c.line, c.notNull])).toEqual([['a', 'INT', 1, false], ['b', 'VARCHAR', 1, true]]);
  });

  it('긴 문장의 앞부분은 60자에서 자르고 ‘…’ · 여러 줄은 공백 한 칸으로', () => {
    const r = parseDdl(`CREATE SEQUENCE ${'X'.repeat(80)}\n  START WITH 1;\ncreate table t (a int);`, 'Oracle');
    expect(r.notes[0]!.head).toBe(`CREATE SEQUENCE ${'X'.repeat(44)}…`);
    expect(r.notes[0]!.head.length).toBe(61);
  });

  it('대소문자 — 키워드는 무시, 같은 테이블 비교는 따옴표 없는 이름을 소문자로(Oracle COMMENT ON tb_a ↔ TB_A)', () => {
    const r = parseDdl('Create Table TB_A (Id Number Primary Key);\ncomment on column tb_a.id is \'아이디\';', 'Oracle');
    expect(r.tables[0]!.columns[0]).toMatchObject({ name: 'Id', type: 'NUMBER', pk: true, comment: '아이디' });
  });

  it('타입 없는 컬럼은 type null(오류 아님 — RV-R03 ‘타입 없음’) · CHECK 표 수준 · MySQL # 주석', () => {
    const r = parseDdl('# 주석\ncreate table t (a, b int, check (b > 0));', 'MySQL');
    expect(r.tables[0]!.columns.map((c) => [c.name, c.type])).toEqual([['a', null], ['b', 'INT']]);
    expect(r.tables[0]!.checks).toEqual([{ name: null, expr: 'b > 0', line: 2 }]);
    expect(notes(r)).toEqual([]);
  });

  it('Oracle 슬래시 줄로 문장을 끊는다 · 슬래시만 있는 빈 문장은 무시', () => {
    const r = parseDdl('create table a (x int)\n/\n/\ncreate table b (y int)\n/', 'Tibero');
    expect(r.tables.map((t) => t.name)).toEqual(['a', 'b']);
    expect(r.stats.statements).toBe(2);
  });
});

describe('[RV-R03] DDL 파서 — 리뷰 1 높음(TP5101-01 ~ 08)', () => {
  it('[TP5101-01] 읽지 못한 줄만 버리고 테이블 · 나머지 컬럼은 남긴다 — 버린 줄(줄 번호 · 원문 앞 40자)을 테이블에 기록', () => {
    const r = parseDdl(fx('mysql-err.sql'), 'MySQL');
    expect(tbl(r, 'tb_fk').columns.map((c) => c.name)).toEqual(['id']);
    expect(tbl(r, 'tb_fk').dropped).toEqual([{ line: 6, text: 'CONSTRAINT fk_x FOREIGN KEY id REFERENCES tb_ok (id)' }]);
    expect(tbl(r, 'tb_ok').dropped).toEqual([]);
    const d = checkDdl(r);
    expect(d.draft.tables.map((t) => t.phys)).toEqual(['tb_ok', 'tb_fk']);
    expect(d.issues.find((i) => i.code === 'DDL_TABLE_SYNTAX')).toMatchObject({ lv: 'warn', tables: ['tb_fk'], row: 6 });
  });

  it('[TP5101-02] 스키마를 적은 COMMENT · ALTER · INDEX · FK는 그 스키마로만 찾고, 없으면 경고(다른 스키마의 같은 이름에 붙이지 않음)', () => {
    const r = parseDdl([
      'create table a.t (id int primary key);',
      'create table b.t (id int primary key, nm varchar(10));',
      "comment on table c.t is 'X';",
      "comment on column a.t.nm is 'Y';",
      'create index ix on c.t (id);',
      'alter table c.t add constraint u unique (id);',
      'create table ch (pid int references c.t (id));',
      "comment on table b.t is 'B';",
    ].join('\n'), 'PostgreSQL');
    expect(r.tables.map((t) => [t.schema, t.name, t.comment])).toEqual([['a', 't', null], ['b', 't', 'B'], [null, 'ch', null]]);
    expect(notes(r)).toEqual(['3:DDL_TARGET_MISSING', '4:DDL_COLUMN_MISSING', '5:DDL_TARGET_MISSING', '6:DDL_TARGET_MISSING', '7:DDL_TARGET_MISSING']);
    expect(r.notes[0]!.params).toMatchObject({ table: 'c.t' });
    expect(r.notes[1]!.params).toMatchObject({ table: 'a.t', column: 'nm' });
    expect(r.indexes).toEqual([]);
    expect(tbl(r, 't').uniques).toEqual([]);
    expect(tbl(r, 'ch').fks).toEqual([]);
    expect(r.tables.find((t) => t.schema === 'b')!.uniques).toEqual([]);
  });

  it('[TP5101-02] FK 부모 PK 보충도 적은 스키마의 테이블로만(이름만 같은 다른 스키마의 PK를 쓰지 않음)', () => {
    const r = parseDdl('create table a.p (id int primary key);\ncreate table b.p (k int primary key);\ncreate table c (x int references b.p);', 'PostgreSQL');
    const { sheet } = ddlSheet(r);
    expect(sheet.rows.find((x) => x.cells[2] === 'x')!.cells.slice(10)).toEqual(['p', 'k']);
  });

  it('[TP5101-03] 참조 컬럼 목록을 통째로 생략했을 때만 부모 PK로 채운다 — 적은 개수가 다르면 경고하고 채우지 않음', () => {
    const r = parseDdl('create table p (a int, b int, primary key (a, b));\ncreate table c (a int, b int, foreign key (a, b) references p (a));', 'PostgreSQL');
    expect(notes(r)).toEqual(['2:DDL_FK_COLS_MISMATCH']);
    expect(r.notes[0]).toMatchObject({ lv: 'warn', params: { table: 'c', cols: 'a, b', refTable: 'p', refCols: 'a' } });
    const { sheet } = ddlSheet(r);
    const cRows = sheet.rows.filter((x) => x.cells[0] === 'c').map((x) => x.cells.slice(10));
    expect(cRows).toEqual([['p', ''], ['p', '']]);
    const ok = ddlSheet(parseDdl('create table p (a int, b int, primary key (a, b));\ncreate table c (a int, b int, foreign key (a, b) references p);', 'PostgreSQL'));
    expect(ok.sheet.rows.filter((x) => x.cells[0] === 'c').map((x) => x.cells[11])).toEqual(['a', 'b']);
  });

  it('[TP5101-04] REFERENCES 뒤 NOT NULL은 컬럼 NOT NULL — FK 옵션은 완전한 구문(NOT DEFERRABLE · INITIALLY DEFERRED · MATCH FULL)만', () => {
    const r = parseDdl('create table p (id int primary key);\ncreate table c (pid int references p not null, q int references p (id) match full not deferrable initially deferred not null, z int);', 'PostgreSQL');
    expect(notes(r)).toEqual([]);
    expect(tbl(r, 'c').columns.map((x) => [x.name, x.notNull])).toEqual([['pid', true], ['q', true], ['z', false]]);
    expect(tbl(r, 'c').fks.map((f) => f.cols[0])).toEqual(['pid', 'q']);
  });

  it('[TP5101-05] 식 인덱스((lower(n)) · ((a + b)))는 컬럼 인덱스로 적지 않고 읽지 않는 구문 경고 — MySQL 앞부분 길이 n(5)는 컬럼', () => {
    const r = parseDdl('create table t (n varchar(10), lower varchar(10), a int, b int);\ncreate index ix on t (lower(n));\ncreate index ix2 on t ((a + b));\ncreate index ix3 on t (lower);', 'PostgreSQL');
    expect(notes(r)).toEqual(['2:DDL_UNSUPPORTED', '3:DDL_UNSUPPORTED']);
    expect(r.notes[0]!.params.what).toBe('식 인덱스');
    expect(r.indexes.map((i) => [i.name, i.cols])).toEqual([['ix3', ['lower']]]);
    const my = parseDdl('create table t (n varchar(10), key ix (n(5)), key ix2 ((lower(n))));', 'MySQL');
    expect(notes(my)).toEqual(['1:DDL_UNSUPPORTED']);
    expect(my.indexes.map((i) => [i.name, i.cols])).toEqual([['ix', ['n']]]);
  });

  it('[TP5101-06] 쉼표 누락(id INT NOT NULL name VARCHAR2(20))은 오류 줄 — 모르는 낱말을 조용히 버리지 않는다', () => {
    const r = parseDdl('create table t (\n k int,\n id int not null\n name varchar2(20)\n);', 'Oracle');
    expect(notes(r)).toEqual(['4:DDL_SYNTAX']);
    expect(r.notes[0]!.params).toEqual({ expected: '컬럼 옵션 또는 ‘,’', got: 'name' });
    // 수정 2(재리뷰 1 TP5101-01): 쉼표가 빠진 앞 줄(id)은 보존하고 오류 줄(name)만 버린다
    expect(tbl(r, 't').columns.map((c) => c.name)).toEqual(['k', 'id']);
    expect(tbl(r, 't').dropped.map((x) => x.line)).toEqual([4]);
  });

  it('[TP5101-06] 아는 컬럼 옵션(IDENTITY · GENERATED · AS (식) · AUTO_INCREMENT · ENABLE · USING INDEX · ENCRYPT …)은 오류가 아니다', () => {
    const pg = parseDdl('create table t (a int generated by default as identity (start with 1) primary key, b int generated always as (a * 2) stored, c int not null deferrable initially immediate);', 'PostgreSQL');
    expect(notes(pg)).toEqual([]);
    expect(tbl(pg, 't').columns.map((x) => x.name)).toEqual(['a', 'b', 'c']);
    const ora = parseDdl("create table t (a number generated by default on null as identity, b varchar2(10) constraint nn_b not null enable, c number as (a + 1) virtual, d varchar2(10) encrypt using 'AES256' no salt, e number constraint pk_t primary key using index tablespace ts enable novalidate, f number invisible);", 'Oracle');
    expect(notes(ora)).toEqual([]);
    expect(tbl(ora, 't').columns.map((x) => x.name)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    const my = parseDdl("create table t (a int unsigned not null auto_increment primary key, b int as (a + 1) virtual, c varchar(10) column_format fixed storage disk, d timestamp default current_timestamp on update current_timestamp, e varchar(5) character set utf8mb4 collate utf8mb4_bin comment 'x');", 'MySQL');
    expect(notes(my)).toEqual([]);
    expect(tbl(my, 't').columns.map((x) => x.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('[TP5101-07] Oracle ALTER TABLE … ADD (…)는 문장 전체가 맞을 때만 제약을 등록(뒤쪽 오류면 앞 PK도 적용 안 함)', () => {
    const r = parseDdl('create table t (a int, b int);\nalter table t add (constraint pk_t primary key (a), constraint fk_x foreign key b references p);', 'Oracle');
    expect(notes(r)).toEqual(['2:DDL_SYNTAX']);
    expect(tbl(r, 't').pk).toBeNull();
    expect(tbl(r, 't').columns.some((c) => c.pk)).toBe(false);
    const ok = parseDdl('create table t (a int, b int);\nalter table t add (constraint pk_t primary key (a), constraint uk_b unique (b));', 'Oracle');
    expect(tbl(ok, 't').pk!.cols).toEqual(['a']);
    expect(tbl(ok, 't').uniques.map((u) => u.cols)).toEqual([['b']]);
  });

  it('[TP5101-08] 방언별 문자열 경계 — PostgreSQL E\'…\'의 \\\' · Oracle q\'[…]\'(· nq\'{…}\') 안 따옴표 · 세미콜론 뒤 테이블이 남는다', () => {
    const pg = parseDdl("create table a (x varchar(10) default E'it\\'s;\\\\');\ncreate table b (y int);", 'PostgreSQL');
    expect(notes(pg)).toEqual([]);
    expect(pg.tables.map((t) => t.name)).toEqual(['a', 'b']);
    expect(colOf(pg, 'a', 'x').defaultValue).toBe("E'it\\'s;\\\\'");
    const ora = parseDdl("create table a (x varchar2(10) default q'[it's;]', z varchar2(9) default nq'{a'b;}');\ncomment on column a.x is q'<it's>';\ncreate table b (y int);", 'Oracle');
    expect(notes(ora)).toEqual([]);
    expect(ora.tables.map((t) => t.name)).toEqual(['a', 'b']);
    expect(colOf(ora, 'a', 'x').comment).toBe("it's");
    expect(colOf(ora, 'a', 'z').defaultValue).toBe("nq'{a'b;}'");
    // PostgreSQL 보통 문자열의 \\는 그냥 글자(이스케이프 아님)
    const std = parseDdl("create table a (x varchar(3) default 'a\\');\ncreate table b (y int);", 'PostgreSQL');
    expect(std.tables.map((t) => t.name)).toEqual(['a', 'b']);
  });
});

describe('[RV-R03] DDL 파서 — 우리 DDL 생성기 출력(골든 *.create.sql) 왕복', () => {
  it.each<[DdlDialect, string]>([['Oracle', 'oracle'], ['Tibero', 'tibero'], ['PostgreSQL', 'postgresql'], ['MySQL', 'mysql']])('%s 생성본을 오류 · 경고 없이 읽고 테이블마다 PK · 논리명(COMMENT)이 있다', (dialect, base) => {
    const r = parseDdl(fx(`${base}.create.sql`), dialect);
    expect(r.notes.map((n) => `${n.line}:${n.code}:${n.head}`)).toEqual([]);
    expect(r.tables.length).toBeGreaterThan(2);
    for (const t of r.tables) {
      expect(t.pk, t.name).not.toBeNull();
      expect(t.comment ?? '', t.name).not.toBe('');
    }
    expect(r.tables.flatMap((t) => t.fks).length).toBeGreaterThan(0);
  });
});

describe('[RV-R03] DDL → 엑셀과 같은 검사(checkDdl) — 초안 · 문제 줄 번호', () => {
  it('시트 변환 — 머리글 1행 + 컬럼마다 한 행(논리명 = COMMENT > 줄 뒤 주석 > 물리명, PK · 필수 Y, FK 참조)', () => {
    const r = parseDdl(fx('oracle-ok.sql'), 'Oracle');
    const { sheet, lineOfRow } = ddlSheet(r);
    expect(sheet.name).toBe(DDL_SHEET);
    expect(sheet.rows[0]!.n).toBe(1);
    expect(sheet.rows.length).toBe(1 + 12);
    expect(lineOfRow[2]).toBe(4);
    const d = checkDdl(r);
    const emp = d.draft.tables.find((t) => t.phys === 'TB_EMP')!;
    expect(emp.logical).toBe('사원');
    expect(emp.columns.find((c) => c.phys === 'EMP_NO')).toMatchObject({ logical: '사원번호', t: 'NUMBER', len: '10', scale: '0', pk: true, required: true, at: { sheet: DDL_SHEET, row: 11 } });
    expect(emp.columns.find((c) => c.phys === 'DEPT_CD')).toMatchObject({ fkCand: { table: 'TB_DEPT', column: 'DEPT_CD' } });
    expect(d.draft.tables.find((t) => t.phys === 'TB_DEPT')!.columns[0]).toMatchObject({ logical: '부서코드', at: { row: 4 } });
  });

  it('부모 PK를 생략한 REFERENCES는 부모 PK로 채운다 · 문제는 줄 번호(…줄)로', () => {
    const r = parseDdl('create table p (id int primary key);\ncreate table c (\n id int,\n pid int references p\n);\ncreate table c2 (x int);', 'PostgreSQL');
    const d = checkDdl(r);
    expect(d.draft.tables.find((t) => t.phys === 'c')!.columns[1]!.fkCand).toEqual({ table: 'p', column: 'id' });
    const noPk = d.issues.filter((i) => i.code === 'NO_PK_TABLE');
    expect(noPk.map((i) => [i.params.table, i.row, i.sheet])).toEqual([['c', 3, DDL_SHEET], ['c2', 6, DDL_SHEET]]);
  });

  it('[TP5101-01] 읽지 못한 줄은 DDL_TABLE_SYNTAX(경고 — 그 줄만 버리고 테이블은 가져옴, 버린 줄 표시) · 테이블이 없으면 DDL_NO_TABLE(전체)', () => {
    const e = checkDdl(parseDdl(fx('oracle-err.sql'), 'Oracle'));
    const syn = e.issues.find((i) => i.code === 'DDL_TABLE_SYNTAX')!;
    expect(syn).toMatchObject({ lv: 'warn', whole: false, row: 7, tables: ['TB_BAD'], params: { table: 'TB_BAD', lines: '7줄 ‘, NM VARCHAR2(10)’' } });
    expect(e.issues.filter((i) => i.lv === 'err' && i.tables.includes('TB_BAD'))).toEqual([]);
    expect(e.draft.tables.find((t) => t.phys === 'TB_BAD')!.columns.map((c) => c.phys)).toEqual(['ID', 'NM']);
    const none = checkDdl(parseDdl('select 1;', 'MySQL'));
    expect(none.issues.map((i) => [i.code, i.whole, i.row])).toEqual([['DDL_NO_TABLE', true, 1]]);
    expect(none.draft.tables).toEqual([]);
  });

  it('중복 컬럼은 엑셀과 같은 DUP_COLUMN_NAME — rows 문구는 줄 번호(n줄)', () => {
    const d = checkDdl(parseDdl('create table t (\n a int primary key,\n a int\n);', 'MySQL'));
    const dup = d.issues.find((i) => i.code === 'DUP_COLUMN_NAME')!;
    expect(dup.params.rows).toBe('2줄 · 3줄');
    expect(dup.row).toBe(2);
  });

  it('타입 없음은 엑셀과 같은 필수 칸 오류(REQUIRED_CELL_EMPTY — 데이터타입)', () => {
    const d = checkDdl(parseDdl('create table t (a int primary key, b)', 'MySQL'));
    expect(d.issues.filter((i) => i.code === 'REQUIRED_CELL_EMPTY').map((i) => [i.row, i.tables])).toEqual([[1, ['t']]]);
  });

  it.each<[DdlDialect, string]>([['Oracle', 'oracle-ok.sql'], ['Tibero', 'tibero-ok.sql'], ['PostgreSQL', 'postgresql-ok.sql'], ['MySQL', 'mysql-ok.sql']])(
    '%s 정상 표본은 막는 문제가 없다(경고만)',
    (dialect, file) => {
      const d = checkDdl(parseDdl(fx(file), dialect));
      expect(d.issues.filter((i) => i.lv === 'err').map((i) => `${i.code}@${i.row}`)).toEqual([]);
      expect(d.draft.tables.length).toBeGreaterThan(1);
    },
  );
});

describe('[RV-R03] DDL 파서 — 재리뷰 1 높음(TP5101-01 · 02 · 05, 수정 2)', () => {
  const planOf = (src: string, dialect: DdlDialect, o: Partial<ModelDefPlanInput> = {}) => {
    const d = checkDdl(parseDdl(src, dialect));
    return planModelDef({
      draft: d.draft, fileIssues: d.issues.map((i, k) => ({ n: k + 1, code: i.code, lv: i.lv, whole: i.whole, tables: i.tables })),
      target: 'new_area', areaId: null, areas: [], dbms: 'PostgreSQL', dbmsLabel: 'PostgreSQL 16', typeNames: [], choices: { ...DEFAULT_IMPORT_CHOICES }, ...o,
    });
  };
  const TGT = 'aaaaaaaa-0000-4000-8000-000000000001';
  const tgtArea: PlanArea = {
    areaId: TGT, name: '대상', visible: true, confirmed: null,
    working: { ver: 1, entities: [{ id: 'e-p', phys: 'p', name: '부모', desc: '', ref: false, attrs: [{ id: 'a-id', phys: 'id', name: 'id', type: 'INT', len: null, scale: null, pk: true, nn: true, desc: '' }] }], deleted: [] },
  };

  it('[TP5101-01] 줄바꿈 뒤 쉼표가 빠지면(id INT NOT NULL ⏎ name VARCHAR2(20)) 오류 줄(name)만 버리고 앞 줄 id 컬럼은 남긴다', () => {
    const r = parseDdl('create table t (\n id INT NOT NULL\n name VARCHAR2(20),\n k INT\n);', 'Oracle');
    expect(notes(r)).toEqual(['3:DDL_SYNTAX']);
    expect(tbl(r, 't').columns.map((c) => [c.name, c.notNull])).toEqual([['id', true], ['k', false]]);
    expect(tbl(r, 't').dropped).toEqual([{ line: 3, text: 'name VARCHAR2(20),' }]);
    const d = checkDdl(r);
    expect(d.draft.tables[0]!.columns.map((c) => c.phys)).toEqual(['id', 'k']);
  });

  it('[TP5101-01] 앞 줄 컬럼의 PK도 보존(id INT PRIMARY KEY ⏎ name …) — 실패한 시도의 제약은 남기지 않고 다시 읽은 앞 줄만', () => {
    const r = parseDdl('create table t (\n id INT PRIMARY KEY\n name VARCHAR2(20) UNIQUE\n);', 'Oracle');
    expect(notes(r)).toEqual(['3:DDL_SYNTAX']);
    expect(tbl(r, 't').columns.map((c) => [c.name, c.pk, c.notNull])).toEqual([['id', true, true]]);
    expect(tbl(r, 't').pk).toMatchObject({ cols: ['id'] });
    expect(tbl(r, 't').uniques).toEqual([]);
    expect(checkDdl(r).draft.tables[0]!.columns.map((c) => [c.phys, c.pk])).toEqual([['id', true]]);
    // 앞 줄도 읽지 못하면(이름 뒤 옵션 오류) 항목 전체를 버린다 — 실패한 시도의 PK도 남기지 않음
    const bad = parseDdl('create table t (\n k INT,\n id INT PRIMARY KEY garbage\n name INT\n);', 'Oracle');
    expect(tbl(bad, 't').columns.map((c) => c.name)).toEqual(['k']);
    expect(tbl(bad, 't').pk).toBeNull();
  });

  it('[TP5101-02] REFERENCES missing.p(id) — 적은 스키마에 없으면 경고 + 관계 제외(대상 영역 p.id에 잇지 않음, 가져오기 계획까지)', () => {
    const src = 'create table c (\n id int primary key,\n pid int references missing.p (id)\n);';
    const r = parseDdl(src, 'PostgreSQL');
    expect(notes(r)).toEqual(['3:DDL_TARGET_MISSING']);
    expect(r.notes[0]!.params).toMatchObject({ what: 'FOREIGN KEY … REFERENCES', table: 'missing.p' });
    expect(tbl(r, 'c').fks).toEqual([]);
    expect(ddlSheet(r).sheet.rows.find((x) => x.cells[2] === 'pid')!.cells.slice(10)).toEqual(['', '']);
    const plan = planOf(src, 'PostgreSQL', { target: 'existing_area', areaId: TGT, areas: [tgtArea] });
    expect(plan.plan.relations).toEqual([]);
    // 같은 스키마(app.c → app.p)이고 DDL에 그 이름이 없으면 대상 영역 부모로 잇는다(스키마 보존)
    const same = 'create table app.c (\n id int primary key,\n pid int references app.p (id)\n);';
    expect(notes(parseDdl(same, 'PostgreSQL'))).toEqual([]);
    const ok = planOf(same, 'PostgreSQL', { target: 'existing_area', areaId: TGT, areas: [tgtArea] });
    expect(ok.plan.relations).toMatchObject([{ child: 'c', parentKind: 'target', parentPhys: 'p', columns: [{ col: 'pid', parentCol: 'id' }] }]);
  });

  it('[TP5101-05] 숫자 괄호를 앞부분 길이로 읽는 것은 MySQL만 — PostgreSQL · Oracle abs(1)은 식 인덱스(컬럼 인덱스로 적지 않음)', () => {
    for (const dialect of ['PostgreSQL', 'Oracle'] as DdlDialect[]) {
      const r = parseDdl('create table t (abs int, n int);\ncreate index ix on t (abs(1));\ncreate index ix2 on t (n);', dialect);
      expect(notes(r)).toEqual(['2:DDL_UNSUPPORTED']);
      expect(r.notes[0]!.params.what).toBe('식 인덱스');
      expect(r.indexes.map((i) => [i.name, i.cols])).toEqual([['ix2', ['n']]]);
    }
    const pg = parseDdl('create table t (abs int, unique (abs(1)));', 'PostgreSQL');
    expect(notes(pg)).toEqual(['1:DDL_UNSUPPORTED']);
    expect(tbl(pg, 't').uniques).toEqual([]);
    const my = parseDdl('create table t (n varchar(10));\ncreate index ix on t (n(5));', 'MySQL');
    expect(notes(my)).toEqual([]);
    expect(my.indexes.map((i) => [i.name, i.cols])).toEqual([['ix', ['n']]]);
  });
});

describe('DDL 파서 — 테이블이 많을 때(F-1595)', () => {
  /** n개 테이블 — 테이블마다 COMMENT ON · 앞 테이블로의 FK(ALTER TABLE)까지(이름 조회가 테이블 수만큼 일어남) */
  const big = (n: number): string => {
    const out: string[] = [];
    for (let k = 0; k < n; k += 1) {
      out.push(`CREATE TABLE app.t${k} (id NUMBER(10) PRIMARY KEY, pid NUMBER(10));`);
      out.push(`COMMENT ON TABLE app.t${k} IS '테이블 ${k}';`);
      if (k) out.push(`ALTER TABLE app.t${k} ADD CONSTRAINT fk${k} FOREIGN KEY (pid) REFERENCES app.t${k - 1} (id);`);
    }
    return out.join('\n');
  };
  /**
   * 두 입력을 번갈아 재어 각각의 가장 빠른 시간(F-1671 — 작업자 여럿이 동시에 돌 때 한쪽만 부하를 받아 비율이 흔들리던 문제).
   * 차례로 3번씩 재면 큰 입력을 재는 동안의 부하가 큰 쪽에만 실린다. 번갈아 5번 재면 부하 구간이 양쪽에 고르게 걸리고, 최솟값은 부하 없는 회차를 고른다.
   * 기준(8배 미만)은 그대로 — 재는 방법만 바꿨다.
   */
  const bestPair = (a: string, b: string, rounds = 5): [number, number] => {
    let ma = Infinity, mb = Infinity;
    const once = (src: string) => { const t0 = performance.now(); parseDdl(src, 'Oracle'); return performance.now() - t0; };
    for (let k = 0; k < rounds; k += 1) {
      if (k % 2) { mb = Math.min(mb, once(b)); ma = Math.min(ma, once(a)); } else { ma = Math.min(ma, once(a)); mb = Math.min(mb, once(b)); }
    }
    return [ma, mb];
  };

  it('8천 개 테이블 — 결과가 맞고, 테이블 수를 4배로 늘려도 시간이 8배를 넘지 않는다(중복 · 이름 조회가 스키마+이름 키 조회)', () => {
    const src8k = big(8000);
    const r = parseDdl(src8k, 'Oracle');
    expect(r.stats).toMatchObject({ tables: 8000, warnings: 0, errors: 0 });
    expect(tbl(r, 't7999').comment).toBe('테이블 7999');
    expect(tbl(r, 't7999').fks.map((f) => f.refTable)).toEqual(['t7998']);
    const dup = parseDdl(`${big(3)}\nCREATE TABLE APP.T1 (x int);\nCREATE TABLE other.t1 (x int);`, 'Oracle');
    expect(notes(dup)).toEqual(['9:DDL_DUP_TABLE']);
    expect(dup.tables.map((t) => `${t.schema}.${t.name}`)).toEqual(['app.t0', 'app.t1', 'app.t2', 'other.t1']);
    parseDdl(big(500), 'Oracle'); // 데우기
    const [small, large] = bestPair(big(2000), src8k);
    expect(large / small).toBeLessThan(8);
  }, 120_000);
});
