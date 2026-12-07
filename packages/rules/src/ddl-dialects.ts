import type { Dbms } from '@neodb/domain';

/**
 * DDL 방언 한 표(T-P2-701) — 목업 ddl.html은 Oracle 꼴만 보여 주므로 DBMS마다 **실행 가능한 문장**으로 옮긴다(Q-3 ‘실행 불가 DDL 막기’ — 조정자 판단).
 * 식별자는 따옴표 없이 그대로(따옴표가 필요한 이름은 게이트 B가 막는다). 스키마 접두 = `<스키마>.<이름>`.
 *
 * | 항목 | Oracle · Tibero | PostgreSQL | MySQL / MariaDB |
 * |---|---|---|---|
 * | 문자열 | '' 두 번 | '' 두 번 · 역슬래시가 있으면 E''(\ → \\ · ' → '') | '' 두 번 + \ → \\ |
 * | 표 · 컬럼 주석 | COMMENT ON TABLE/COLUMN | COMMENT ON TABLE/COLUMN | 컬럼 COMMENT '…' · 표 ) COMMENT='…' |
 * | 표 이름 변경 | ALTER TABLE s.a RENAME TO b | 같음 | RENAME TABLE s.a TO s.b |
 * | 컬럼 이름 변경 | ALTER TABLE … RENAME COLUMN a TO b | 같음 | 같음(MySQL 8.0 · MariaDB 10.5+) |
 * | 컬럼 추가 | ADD (c t …) | ADD COLUMN c t … | ADD COLUMN c t … COMMENT … |
 * | 타입 변경 | MODIFY (c t) | ALTER COLUMN c TYPE t | MODIFY COLUMN <정의 전체> |
 * | 기본값 변경 | MODIFY (c DEFAULT v / NULL) | ALTER COLUMN c SET DEFAULT v / DROP DEFAULT | MODIFY COLUMN <정의 전체> |
 * | ON DELETE | 연쇄 CASCADE · NULL로 SET NULL · 막기 = 절 없음 | 같음 | 같음 |
 * MySQL의 MODIFY COLUMN은 컬럼 정의를 통째로 바꾸므로(NOT NULL · DEFAULT · COMMENT를 빼면 사라진다) 바뀐 것이 하나라도 있으면 정의 전체 한 문장으로 낸다.
 */
export interface DdlDialect {
  dbms: Dbms;
  /** SQL 문자열 리터럴 */
  str(s: string): string;
  /** 주석을 컬럼 · 표 정의 안에 넣는가(MySQL) — 아니면 COMMENT ON 문 */
  inlineComments: boolean;
  /** 타입 · 기본값 · 주석 변경을 정의 전체 한 문장으로(MySQL MODIFY COLUMN) */
  wholeColumnModify: boolean;
  renameTable(sch: string, from: string, to: string): string;
  renameColumn(sch: string, t: string, from: string, to: string): string;
  addColumn(sch: string, t: string, colDef: string): string;
  modifyType(sch: string, t: string, col: string, type: string): string;
  /** def = null이면 기본값 지움 */
  modifyDefault(sch: string, t: string, col: string, def: string | null): string;
  modifyWhole(sch: string, t: string, colDef: string): string;
  tableComment(sch: string, t: string, text: string): string;
  columnComment(sch: string, t: string, c: string, text: string): string;
  /** CREATE TABLE 닫는 줄 — MySQL은 표 주석 절 */
  createEnd(tableComment: string | null): string;
  /** 컬럼 정의 안 주석 절(MySQL) */
  inlineColumnComment(text: string): string;
}

const q2 = (s: string) => `'${s.replace(/'/g, "''")}'`;

const oracle = (dbms: Dbms): DdlDialect => ({
  dbms,
  str: q2,
  inlineComments: false,
  wholeColumnModify: false,
  renameTable: (s, a, b) => `ALTER TABLE ${s}.${a} RENAME TO ${b};`,
  renameColumn: (s, t, a, b) => `ALTER TABLE ${s}.${t} RENAME COLUMN ${a} TO ${b};`,
  addColumn: (s, t, d) => `ALTER TABLE ${s}.${t} ADD (${d});`,
  modifyType: (s, t, c, ty) => `ALTER TABLE ${s}.${t} MODIFY (${c} ${ty});`,
  modifyDefault: (s, t, c, d) => `ALTER TABLE ${s}.${t} MODIFY (${c} DEFAULT ${d ?? 'NULL'});`,
  modifyWhole: (s, t, d) => `ALTER TABLE ${s}.${t} MODIFY (${d});`,
  tableComment: (s, t, x) => `COMMENT ON TABLE ${s}.${t} IS ${q2(x)};`,
  columnComment: (s, t, c, x) => `COMMENT ON COLUMN ${s}.${t}.${c} IS ${q2(x)};`,
  createEnd: () => ');',
  inlineColumnComment: () => '',
});

/**
 * PostgreSQL 문자열 — 역슬래시가 있으면 E'' 문자열(\ → \\ · ' → '')로: standard_conforming_strings가 off여도 값이 그대로 남고(TP2701-02),
 * \' 를 쓰지 않으므로 backslash_quote = off에서도 받는다(TP2701-R1-02). 역슬래시가 없으면 일반 ''(설정과 무관하게 같은 뜻).
 */
const pgStr = (s: string) => (s.includes('\\') ? `E'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'` : q2(s));
const postgresql: DdlDialect = {
  ...oracle('PostgreSQL'),
  str: pgStr,
  tableComment: (s, t, x) => `COMMENT ON TABLE ${s}.${t} IS ${pgStr(x)};`,
  columnComment: (s, t, c, x) => `COMMENT ON COLUMN ${s}.${t}.${c} IS ${pgStr(x)};`,
  addColumn: (s, t, d) => `ALTER TABLE ${s}.${t} ADD COLUMN ${d};`,
  modifyType: (s, t, c, ty) => `ALTER TABLE ${s}.${t} ALTER COLUMN ${c} TYPE ${ty};`,
  modifyDefault: (s, t, c, d) => (d === null ? `ALTER TABLE ${s}.${t} ALTER COLUMN ${c} DROP DEFAULT;` : `ALTER TABLE ${s}.${t} ALTER COLUMN ${c} SET DEFAULT ${d};`),
};

const myStr = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
const mysql: DdlDialect = {
  dbms: 'MySQL',
  str: myStr,
  inlineComments: true,
  wholeColumnModify: true,
  renameTable: (s, a, b) => `RENAME TABLE ${s}.${a} TO ${s}.${b};`,
  renameColumn: (s, t, a, b) => `ALTER TABLE ${s}.${t} RENAME COLUMN ${a} TO ${b};`,
  addColumn: (s, t, d) => `ALTER TABLE ${s}.${t} ADD COLUMN ${d};`,
  modifyType: (s, t, c, ty) => `ALTER TABLE ${s}.${t} MODIFY COLUMN ${c} ${ty};`,
  modifyDefault: (s, t, c, d) => (d === null ? `ALTER TABLE ${s}.${t} ALTER COLUMN ${c} DROP DEFAULT;` : `ALTER TABLE ${s}.${t} ALTER COLUMN ${c} SET DEFAULT ${d};`),
  modifyWhole: (s, t, d) => `ALTER TABLE ${s}.${t} MODIFY COLUMN ${d};`,
  tableComment: (s, t, x) => `ALTER TABLE ${s}.${t} COMMENT=${myStr(x)};`,
  columnComment: () => '',
  createEnd: (x) => (x === null ? ');' : `) COMMENT=${myStr(x)};`),
  inlineColumnComment: (x) => ` COMMENT ${myStr(x)}`,
};

export const DDL_DIALECTS: Readonly<Record<Dbms, DdlDialect>> = { Oracle: oracle('Oracle'), Tibero: oracle('Tibero'), PostgreSQL: postgresql, MySQL: mysql };

/** ON DELETE 절 — cascade 연쇄 · setnull NULL로 · 그 밖(막기) 절 없음 */
export const onDeleteClause = (v: string): string => (v === 'cascade' ? ' ON DELETE CASCADE' : v === 'setnull' ? ' ON DELETE SET NULL' : '');
