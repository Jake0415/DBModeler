import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DBCAT_MIXED_FORMAT_WHY, type DbcatInputFile, type DbcatSourceInput } from '@neodb/domain';
import { PERMS, dbcatDdlParse, ddlParenIssues, permOf } from '../src/index.js';
import { parseDdl, parseDdlFiles } from '../src/ddl-parse.js';

/** T-P5-208 — DB 카탈로그 C3: 권한 두 개(D-164) · DDL 파일 → 형식 v1 판(12-c3-contract §2-3 · §2-4, 101 파서를 부른다) */
const ORA: DbcatSourceInput = { id: 'SRC-RQMS-OP', dbms: 'Oracle', schemas: ['RQMS'] };
const f = (text: string, name = 'rqms.sql'): DbcatInputFile => ({ name, size: text.length, text });
const blocksOf = (text: string, src: DbcatSourceInput = ORA) => dbcatDdlParse([f(text)], src).blocks;

describe('권한 dbcat.import · dbcat.archive(D-164)', () => {
  it('dbcat.import = model.edit 역할(모델러 · 업무 담당자) · 범위 sys, dbcat.archive = Admin · 감리 · 범위 org', () => {
    expect(permOf('dbcat.import')).toMatchObject({ g: 'DB 카탈로그', roles: permOf('model.edit').roles, scope: 'sys' });
    expect(permOf('dbcat.import').roles).toEqual(['modeler', 'biz']);
    expect(permOf('dbcat.import').adminAll).toBeUndefined();
    expect(permOf('dbcat.archive')).toMatchObject({ g: 'DB 카탈로그', roles: ['admin', 'auditor'], scope: 'org' });
    // 권한표 순서 — DB 카탈로그 묶음 안(dbcat.source 다음)
    const ids = PERMS.map((p) => p.id);
    expect(ids.slice(ids.indexOf('dbcat.view'), ids.indexOf('dbcat.view') + 5)).toEqual(['dbcat.view', 'dbcat.collect', 'dbcat.source', 'dbcat.import', 'dbcat.archive']);
  });

  it('목업 PERMS(assets/app.js)의 같은 두 행이 제품 PERMS와 역할 · 범위가 같다(이 작업의 유일한 목업 예외)', () => {
    const app = readFileSync(fileURLToPath(new URL('../../../docs/ux/mockups/assets/app.js', import.meta.url)), 'utf8');
    for (const id of ['dbcat.import', 'dbcat.archive'] as const) {
      const line = app.split(/\r?\n/).find((l) => l.includes(`id: '${id}'`));
      expect(line, id).toBeDefined();
      const roles = /roles: \[([^\]]*)\]/.exec(line!)![1]!.split(',').map((x) => x.trim().replace(/'/g, ''));
      expect(roles, id).toEqual(permOf(id).roles);
      expect(/scope: '(\w+)'/.exec(line!)![1], id).toBe(permOf(id).scope);
      expect(line, id).toContain(`n: '${permOf(id).n}'`);
    }
  });
});

const SAMPLE = `-- RQMS 운영 DDL (DBA 제공)
CREATE TABLE RQMS.PRJ_M (
  PRJ_ID       VARCHAR2(10 BYTE) NOT NULL,
  PRJ_NM       VARCHAR2(100) NOT NULL,
  WINCON_AMT   NUMBER(15,2),
  CONSTRAINT PRJ_M_PK PRIMARY KEY (PRJ_ID)
);
CREATE TABLE RQMS.CD_M (
  CD_GRP  VARCHAR2(20) NOT NULL,
  CD      VARCHAR2(20 CHAR) NOT NULL,
  CD_NM   VARCHAR2(100) NOT NULL,
  USE_YN  CHAR(1) DEFAULT 'Y',
  PRIMARY KEY (CD_GRP, CD)
);
CREATE TABLE RQMS.CD_HIST_D (
  CD_GRP  VARCHAR2(20) NOT NULL,
  CD      VARCHAR2(20) NOT NULL,
  CHG_DT  TIMESTAMP(6) WITH TIME ZONE NOT NULL,
  CHG_CN  VARCHAR2(4000)
);
ALTER TABLE RQMS.CD_HIST_D ADD CONSTRAINT CD_HIST_D_CD_M_FK FOREIGN KEY (CD_GRP, CD) REFERENCES RQMS.CD_M;
COMMENT ON TABLE RQMS.PRJ_M IS '프로젝트';
COMMENT ON TABLE RQMS.CD_M IS '공통코드; 세미콜론 포함';
COMMENT ON COLUMN RQMS.CD_M.CD_NM IS '코드명';
CREATE INDEX CD_M_IX1 ON RQMS.CD_M (CD_NM);
CREATE SEQUENCE RQMS.PRJ_SEQ;
`;

describe('[BH-db-catalog-062] DDL → 형식 v1 판 변환(§2-3)', () => {
  it('[BH-db-catalog-062] 테이블 · 컬럼 · 제약 · 코멘트 — 판 모양은 CSV 읽기와 같고 method = ddl', () => {
    const r = dbcatDdlParse([f(SAMPLE)], ORA);
    expect(r.blocks).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.method).toBe('ddl');
    expect(r.kinds).toEqual({ ddl: 'rqms.sql' });
    expect(r.bind).toEqual({ src: 'SRC-RQMS-OP', sch: 'RQMS', fingerprint: 'SRC-RQMS-OP|RQMS' });
    expect(r.data.tables).toEqual([
      { s: 'RQMS', t: 'PRJ_M', ty: 'TABLE', cm: '프로젝트', rows: null, an: '', pt: 'N' },
      { s: 'RQMS', t: 'CD_M', ty: 'TABLE', cm: '공통코드; 세미콜론 포함', rows: null, an: '', pt: 'N' },
      { s: 'RQMS', t: 'CD_HIST_D', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
    ]);
    const col = (t: string, c: string) => r.data.columns.find((x) => x.t === t && x.c === c);
    expect(col('PRJ_M', 'PRJ_ID')).toEqual({ s: 'RQMS', t: 'PRJ_M', i: 1, c: 'PRJ_ID', dt: 'VARCHAR2', len: 10, cu: 'B', p: null, sc: null, nl: 'N', df: '', cm: '' });
    expect(col('PRJ_M', 'WINCON_AMT')).toMatchObject({ dt: 'NUMBER', p: 15, sc: 2, len: null, nl: 'Y' });
    expect(col('CD_M', 'CD')).toMatchObject({ len: 20, cu: 'C' });
    expect(col('CD_M', 'USE_YN')).toMatchObject({ dt: 'CHAR', len: 1, cu: 'B', df: "'Y'" });
    expect(col('CD_M', 'CD_NM')).toMatchObject({ cm: '코드명', i: 3 });
    expect(col('CD_HIST_D', 'CHG_DT')).toMatchObject({ dt: 'TIMESTAMP(6) WITH TIME ZONE', len: null, nl: 'N' });
    expect(r.data.cons).toEqual([
      { s: 'RQMS', t: 'PRJ_M', k: 'PRJ_M_PK', ty: 'P', c: 'PRJ_ID', pos: 1, rs: '', rt: '', rc: '', dr: '' },
      { s: 'RQMS', t: 'CD_M', k: 'CD_M_PK', ty: 'P', c: 'CD_GRP', pos: 1, rs: '', rt: '', rc: '', dr: '' },
      { s: 'RQMS', t: 'CD_M', k: 'CD_M_PK', ty: 'P', c: 'CD', pos: 2, rs: '', rt: '', rc: '', dr: '' },
      // FK 참조 컬럼을 생략하면 부모 PK 컬럼
      { s: 'RQMS', t: 'CD_HIST_D', k: 'CD_HIST_D_CD_M_FK', ty: 'R', c: 'CD_GRP', pos: 1, rs: 'RQMS', rt: 'CD_M', rc: 'CD_GRP', dr: 'NO ACTION' },
      { s: 'RQMS', t: 'CD_HIST_D', k: 'CD_HIST_D_CD_M_FK', ty: 'R', c: 'CD', pos: 2, rs: 'RQMS', rt: 'CD_M', rc: 'CD', dr: 'NO ACTION' },
    ]);
    expect(r.counts).toEqual({ t: 3, c: 11, k: 3 });
    const w = Object.fromEntries(r.warns.map((x) => [x.k, x]));
    expect(w['이름 없는 제약 — 이름을 붙여 저장(<테이블>_PK · _UK n · _FK n)']).toMatchObject({ n: 1, sample: 'CD_M.CD_M_PK' });
    expect(w['CREATE INDEX · 인덱스 정의(카탈로그 형식에 인덱스가 없어 넣지 않음)']?.n).toBe(1);
    expect(w['읽지 않은 문장(넣지 않음 — 뷰 · 시퀀스 · 권한 등)']).toMatchObject({ n: 1, sample: 'rqms.sql 26행 CREATE SEQUENCE RQMS.PRJ_SEQ' });
    expect(w['DDL에는 행 수 · 통계가 없습니다(행 수 칸은 비어 있음)']).toMatchObject({ n: null, sample: 'rqms.sql' });
    expect(w['PK 없는 테이블']).toMatchObject({ n: 1, sample: 'CD_HIST_D' });
    expect(w['코멘트 없는 테이블']).toMatchObject({ n: 1, sample: 'CD_HIST_D' });
  });

  it('[BH-db-catalog-062] 이름 — 따옴표 없는 이름은 DBMS가 접는 대로(Oracle · Tibero 대문자 · PostgreSQL 소문자 · MySQL 그대로), 따옴표 이름은 그대로', () => {
    const ddl = 'CREATE TABLE app.Emp_M ("Emp_No" INT, Dept_Cd INT, PRIMARY KEY ("Emp_No"));\nCREATE TABLE app."Dept" (Dept_Cd INT);';
    const pg = dbcatDdlParse([f(ddl)], { id: 'SRC-HR-OP', dbms: 'PostgreSQL', schemas: ['app'] });
    expect(pg.data.tables.map((x) => `${x.s}.${x.t}`)).toEqual(['app.emp_m', 'app.Dept']);
    expect(pg.data.columns.map((x) => x.c)).toEqual(['Emp_No', 'dept_cd', 'dept_cd']);
    expect(pg.data.cons.map((x) => `${x.k}:${x.c}`)).toEqual(['emp_m_PK:Emp_No']);
    const ora = dbcatDdlParse([f(ddl.replace(/app\./g, 'APP.').replace(/ INT/g, ' NUMBER'))], { id: 'SRC-HR-OP', dbms: 'Tibero', schemas: ['APP'] });
    expect(ora.data.tables.map((x) => x.t)).toEqual(['EMP_M', 'Dept']);
    expect(ora.data.columns.map((x) => x.c)).toEqual(['Emp_No', 'DEPT_CD', 'DEPT_CD']);
    const my = dbcatDdlParse([f(ddl.replace(/"/g, '`'))], { id: 'SRC-HR-OP', dbms: 'MySQL', schemas: ['app'] });
    expect(my.data.tables.map((x) => x.t)).toEqual(['Emp_M', 'Dept']);
    expect(my.data.columns.map((x) => x.c)).toEqual(['Emp_No', 'Dept_Cd', 'Dept_Cd']);
  });

  it('[BH-db-catalog-062] 이름 비교도 DBMS 규칙대로(TP5208-01) — PostgreSQL "ID" ≠ id · 따옴표 제약명은 그대로 · FK는 접은 이름으로 부모를 찾는다', () => {
    const PG: DbcatSourceInput = { id: 'SRC-HR-OP', dbms: 'PostgreSQL', schemas: ['app'] };
    const pg = dbcatDdlParse([f('CREATE TABLE app.t (\n  "ID" INT,\n  id INT,\n  CONSTRAINT "CamelKey" PRIMARY KEY ("ID"),\n  CONSTRAINT Lower_Uk UNIQUE (ID)\n);\nCOMMENT ON COLUMN app.t."ID" IS \'큰\';\nCOMMENT ON COLUMN app.t.ID IS \'작은\';')], PG);
    expect(pg.blocks).toEqual([]);
    expect(pg.data.columns.map((x) => [x.c, x.cm])).toEqual([['ID', '큰'], ['id', '작은']]);
    expect(pg.data.cons.map((x) => `${x.k}:${x.ty}:${x.c}`)).toEqual(['CamelKey:P:ID', 'lower_uk:U:id']);
    // "Parent"와 parent는 다른 테이블 — FK는 따옴표 여부대로 접은 이름의 부모에 잇는다
    const fk = dbcatDdlParse([f('CREATE TABLE app."Parent" (k INT PRIMARY KEY);\nCREATE TABLE app.parent (j INT PRIMARY KEY);\nCREATE TABLE app.c1 (k INT REFERENCES "Parent", j INT REFERENCES PARENT);')], PG);
    expect(fk.blocks).toEqual([]);
    expect(fk.data.tables.map((x) => x.t)).toEqual(['Parent', 'parent', 'c1']);
    expect(fk.data.cons.filter((x) => x.ty === 'R').map((x) => `${x.c}→${x.rt}.${x.rc}`)).toEqual(['k→Parent.k', 'j→parent.j']);
    // Oracle · Tibero — 따옴표 없는 이름은 대문자로 접어 비교: "id" ≠ ID, 따옴표 없는 Id = ID
    const ora = dbcatDdlParse([f('CREATE TABLE RQMS.T (\n  "id" NUMBER,\n  Id NUMBER,\n  CONSTRAINT "MixPk" PRIMARY KEY ("id")\n);\nALTER TABLE rqms.t ADD CONSTRAINT t_uk UNIQUE (id);\nCOMMENT ON COLUMN RQMS.T.id IS \'대문자\';')], ORA);
    expect(ora.blocks).toEqual([]);
    expect(ora.data.columns.map((x) => [x.c, x.cm])).toEqual([['id', ''], ['ID', '대문자']]);
    expect(ora.data.cons.map((x) => `${x.k}:${x.c}`)).toEqual(['MixPk:id', 'T_UK:ID']);
    expect(blocksOf('CREATE TABLE RQMS.T (\n  "ID" NUMBER,\n  id NUMBER\n);')).toEqual(['rqms.sql 3행: T에 같은 컬럼 ID가 두 번 있습니다']);
    // MySQL — 컬럼 이름은 대소문자를 가리지 않는다(그대로 두고 대소문자 무시로 비교)
    const MY: DbcatSourceInput = { id: 'SRC-X-OP', dbms: 'MySQL', schemas: ['app'] };
    expect(dbcatDdlParse([f('CREATE TABLE app.t (\n  `ID` INT,\n  id INT\n);')], MY).blocks).toEqual(['rqms.sql 3행: t에 같은 컬럼 id가 두 번 있습니다']);
    expect(dbcatDdlParse([f('CREATE TABLE app.Emp (Id INT, CONSTRAINT `MyPk` PRIMARY KEY (ID));')], MY).data.cons.map((x) => `${x.k}:${x.c}`)).toEqual(['MyPk:Id']);
  });

  it('[BH-db-catalog-062] 여러 파일 — ALTER · COMMENT가 다른 파일에 있어도 업로드 전체에서 대상 테이블을 찾고(TP5208-02) 줄 번호는 파일별', () => {
    const a = 'CREATE TABLE RQMS.A_M (\n  X NUMBER,\n  Y VARCHAR2(10)\n);';
    const b = "-- 제약 · 코멘트 파일\nALTER TABLE RQMS.A_M ADD CONSTRAINT A_M_PK PRIMARY KEY (X);\nCOMMENT ON TABLE RQMS.A_M IS '에이';\nCOMMENT ON COLUMN RQMS.A_M.Y IS '와이';\nALTER TABLE RQMS.B_M ADD CONSTRAINT B_M_FK FOREIGN KEY (X) REFERENCES RQMS.A_M;\nALTER TABLE RQMS.ZZ ADD CONSTRAINT ZZ_PK PRIMARY KEY (X);";
    const c = 'CREATE TABLE RQMS.B_M (X NUMBER);';
    const r = dbcatDdlParse([f(a, 'a.sql'), f(b, 'b.sql'), f(c, 'c.sql')], ORA);
    expect(r.blocks).toEqual([]);
    expect(r.data.tables.map((x) => [x.t, x.cm])).toEqual([['A_M', '에이'], ['B_M', '']]);
    expect(r.data.columns.map((x) => [x.t, x.c, x.nl, x.cm])).toEqual([['A_M', 'X', 'N', ''], ['A_M', 'Y', 'Y', '와이'], ['B_M', 'X', 'Y', '']]);
    expect(r.data.cons.map((x) => `${x.t}.${x.k}:${x.ty}:${x.c}→${x.rt}.${x.rc}`)).toEqual(['A_M.A_M_PK:P:X→.', 'B_M.B_M_FK:R:X→A_M.X']);
    const w = Object.fromEntries(r.warns.map((x) => [x.k, x]));
    expect(w['없는 테이블에 대한 ALTER(넣지 않음)']).toMatchObject({ n: 1, sample: 'b.sql 6행 RQMS.ZZ' });
    expect(w['PK 없는 테이블']).toMatchObject({ n: 1, sample: 'B_M' });
    // 오류 줄 번호는 파일별 — 앞 파일의 닫히지 않은 따옴표가 뒤 파일을 삼키지 않는다
    const e = dbcatDdlParse([f("CREATE TABLE RQMS.A_M (X NUMBER);\nCOMMENT ON TABLE RQMS.A_M IS 'x;", 'a.sql'), f('\n\nCREATE TABLE RQMS.B_M (X NUMBER,\n  PRIMARY KEY);\nCOMMENT ON TABLE RQMS.A_M IS \'에이\';', 'b.sql')], ORA);
    expect(e.blocks).toEqual([expect.stringMatching(/^a\.sql 2행: .*닫히지 않은/), expect.stringMatching(/^b\.sql 4행: 문법 오류/)]);
    expect(e.data.tables.map((x) => [x.t, x.cm])).toEqual([['A_M', '에이'], ['B_M', '']]);
    // 파일 사이 같은 테이블(같은 스키마)도 파일 · 줄
    expect(dbcatDdlParse([f('CREATE TABLE RQMS.A (X NUMBER);', 'a.sql'), f('\nCREATE TABLE rqms.a (Y NUMBER);', 'b.sql')], ORA).blocks).toEqual(['b.sql 2행: 같은 테이블 A을(를) 두 번 만듭니다 — a.sql 1행']);
  });

  it('[BH-db-catalog-062] 여러 파일의 스키마 생략 혼용 — 생략 = 원천 첫 스키마로 대상 테이블을 찾는다(TP5208-02, 양방향)', () => {
    const APP: DbcatSourceInput = { id: 'SRC-APP', dbms: 'Oracle', schemas: ['APP', 'ARCH'] };
    // 앞 파일이 생략, 뒤 파일이 APP. 로 적음
    const a = 'CREATE TABLE P (\n  ID NUMBER,\n  NM VARCHAR2(10)\n);\nCREATE TABLE ARCH.P (ID NUMBER);';
    const b = "ALTER TABLE APP.P ADD CONSTRAINT P_PK PRIMARY KEY (ID);\nCOMMENT ON TABLE APP.P IS '부모';\nCOMMENT ON COLUMN APP.P.NM IS '이름';\nCREATE TABLE APP.C (ID NUMBER, P_ID NUMBER, CONSTRAINT C_FK FOREIGN KEY (P_ID) REFERENCES APP.P);";
    const r = dbcatDdlParse([f(a, 'a.sql'), f(b, 'b.sql')], APP);
    expect(r.blocks).toEqual([]);
    expect(r.data.tables.map((x) => [`${x.s}.${x.t}`, x.cm])).toEqual([['APP.P', '부모'], ['ARCH.P', ''], ['APP.C', '']]);
    expect(r.data.columns.filter((x) => x.s === 'APP' && x.t === 'P').map((x) => [x.c, x.nl, x.cm])).toEqual([['ID', 'N', ''], ['NM', 'Y', '이름']]);
    expect(r.data.cons.map((x) => `${x.s}.${x.t}.${x.k}:${x.ty}:${x.c}→${x.rs}.${x.rt}.${x.rc}`)).toEqual(['APP.P.P_PK:P:ID→..', 'APP.C.C_FK:R:P_ID→APP.P.ID']);
    const w = Object.fromEntries(r.warns.map((x) => [x.k, x]));
    expect(w['없는 테이블에 대한 ALTER(넣지 않음)']).toBeUndefined();
    expect(w['대상이 없는 COMMENT(넣지 않음)']).toBeUndefined();
    expect(w['참조 테이블이 이 DDL에 없는 FK(스키마를 적은 참조 — 넣지 않음)']).toBeUndefined();
    // 반대 — 앞 파일이 APP. 로 적고 뒤 파일이 생략(생략은 첫 스키마 APP — 다른 스키마 ARCH.Q에 붙이지 않음)
    const a2 = 'CREATE TABLE ARCH.Q (ID NUMBER);\nCREATE TABLE APP.Q (ID NUMBER, NM VARCHAR2(10));';
    const b2 = "ALTER TABLE Q ADD CONSTRAINT Q_PK PRIMARY KEY (ID);\nCOMMENT ON TABLE Q IS '큐';\nCOMMENT ON COLUMN Q.NM IS '이름';\nCREATE TABLE D (ID NUMBER REFERENCES Q);";
    const r2 = dbcatDdlParse([f(a2, 'a.sql'), f(b2, 'b.sql')], APP);
    expect(r2.blocks).toEqual([]);
    expect(r2.data.tables.map((x) => [`${x.s}.${x.t}`, x.cm])).toEqual([['ARCH.Q', ''], ['APP.Q', '큐'], ['APP.D', '']]);
    expect(r2.data.columns.find((x) => x.s === 'APP' && x.t === 'Q' && x.c === 'NM')).toMatchObject({ cm: '이름' });
    expect(r2.data.cons.map((x) => `${x.s}.${x.t}.${x.k}:${x.ty}:${x.c}→${x.rs}.${x.rt}.${x.rc}`)).toEqual(['APP.Q.Q_PK:P:ID→..', 'APP.D.D_FK1:R:ID→APP.Q.ID']);
    // 같은 테이블을 생략 · APP. 두 번 만들면 파일 사이 같은 테이블로 막는다
    expect(dbcatDdlParse([f('CREATE TABLE P (X NUMBER);', 'a.sql'), f('\nCREATE TABLE APP.P (Y NUMBER);', 'b.sql')], APP).blocks).toEqual(['b.sql 2행: 같은 테이블 P을(를) 두 번 만듭니다 — a.sql 1행']);
  });

  it('[BH-db-catalog-062] parseDdlFiles defaultSchema — 생략 = 그 스키마, 주지 않으면 기존 동작(스키마 없는 테이블 → 첫 같은 이름)', () => {
    const files = [{ name: 'a.sql', text: 'CREATE TABLE P (ID NUMBER);' }, { name: 'b.sql', text: "COMMENT ON TABLE APP.P IS '부모';" }];
    expect(parseDdlFiles(files, 'Oracle', { foldNames: true, defaultSchema: 'APP' }).tables[0]).toMatchObject({ name: 'P', schema: null, comment: '부모' });
    const old = parseDdlFiles(files, 'Oracle', { foldNames: true });
    expect(old.tables[0]!.comment ?? null).toBeNull();
    expect(old.notes.map((n) => n.code)).toContain('DDL_TARGET_MISSING');
    // 기존 호출(옵션 없음): 생략 → 스키마 없는 테이블 우선, 없으면 첫 같은 이름
    const p = parseDdl("CREATE TABLE X.T (A NUMBER);\nCOMMENT ON TABLE T IS 't';", 'Oracle');
    expect(p.tables[0]!.comment).toBe('t');
  });

  it('[BH-db-catalog-062] 스키마 없는 이름은 원천 첫 스키마(경고) · 원천 스키마 밖 테이블은 빼고 저장(경고)', () => {
    const r = dbcatDdlParse([f('CREATE TABLE A_M (X NUMBER PRIMARY KEY);\nCREATE TABLE OTHER.B_M (X NUMBER);\nCREATE TABLE ARCH.C_M (X NUMBER REFERENCES A_M);')], { id: 'SRC-RQMS-OP', dbms: 'Oracle', schemas: ['RQMS', 'ARCH'] });
    expect(r.blocks).toEqual([]);
    expect(r.data.tables.map((x) => `${x.s}.${x.t}`)).toEqual(['RQMS.A_M', 'ARCH.C_M']);
    // 인라인 PK → NULLABLE N, 인라인 REFERENCES · 부모 PK, 이름 없는 FK = <테이블>_FK1
    expect(r.data.columns.find((x) => x.t === 'A_M')).toMatchObject({ nl: 'N' });
    expect(r.data.cons.find((x) => x.t === 'C_M')).toMatchObject({ k: 'C_M_FK1', ty: 'R', c: 'X', rs: 'RQMS', rt: 'A_M', rc: 'X' });
    const w = Object.fromEntries(r.warns.map((x) => [x.k, x]));
    expect(w['원천 스키마 밖 테이블(빼고 저장)']).toMatchObject({ n: 1, sample: 'OTHER.B_M' });
    expect(Object.keys(w).find((k) => k.startsWith('스키마 없는 이름 — 원천 첫 스키마 RQMS'))).toBeDefined();
  });

  it('[BH-db-catalog-062] PostgreSQL DECIMAL은 그대로 · 문자형 단위는 Oracle만 BYTE 기본 · MySQL 컬럼 · 테이블 COMMENT · PARTITION BY = 분할 Y', () => {
    const pg = dbcatDdlParse([f('CREATE TABLE s.t (a DECIMAL(9,2), b varchar(10), c numeric) PARTITION BY RANGE (a);')], { id: 'SRC-X-OP', dbms: 'PostgreSQL', schemas: ['s'] });
    expect(pg.data.columns.map((x) => [x.dt, x.p, x.sc, x.len, x.cu])).toEqual([['DECIMAL', 9, 2, null, ''], ['VARCHAR', null, null, 10, ''], ['NUMERIC', null, null, null, '']]);
    expect(pg.data.tables[0]!.pt).toBe('Y');
    const my = dbcatDdlParse([f("CREATE TABLE app.emp (id INT NOT NULL COMMENT '사번', st ENUM('a)', 'b')) COMMENT='직원';")], { id: 'SRC-X-OP', dbms: 'MySQL', schemas: ['app'] });
    expect(my.blocks).toEqual([]);
    expect(my.data.tables[0]!.cm).toBe('직원');
    expect(my.data.columns.map((x) => [x.c, x.dt, x.cm])).toEqual([['id', 'INT', '사번'], ['st', "ENUM('a)','b')", '']]);
  });

  it('[BH-db-catalog-062] 주석 · 따옴표 안 ; 는 문장을 끊지 않고 한 줄의 / 는 문장 끝 · 여러 파일을 한 판으로', () => {
    const a = "/* 머리 ; 주석 */\nCREATE TABLE RQMS.A_M (X NUMBER) -- 끝 ; 주석\n/\nCOMMENT ON TABLE RQMS.A_M IS 'a;b'\n/\n";
    const r = dbcatDdlParse([f(a, 'a.sql'), f('CREATE TABLE RQMS.B_M (Y NUMBER);', 'b.ddl')], ORA);
    expect(r.blocks).toEqual([]);
    expect(r.data.tables.map((x) => [x.t, x.cm])).toEqual([['A_M', 'a;b'], ['B_M', '']]);
    expect(r.kinds).toEqual({ ddl: 'a.sql, b.ddl' });
  });
});

describe('[BH-db-catalog-059] DDL 막는 문제(§2-4) — 파일 · 줄 번호', () => {
  it('[BH-db-catalog-059] 닫히지 않은 따옴표 · 주석', () => {
    expect(blocksOf("CREATE TABLE RQMS.A (X NUMBER);\nCOMMENT ON TABLE RQMS.A IS 'abc;\n")).toEqual([expect.stringMatching(/^rqms\.sql 2행: .*닫히지 않은/)]);
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER);\n/* 끝 없음\n')).toEqual([expect.stringMatching(/^rqms\.sql 2행: .*닫히지 않은/)]);
  });

  it('[BH-db-catalog-059] 문장 전체의 괄호가 맞지 않음 — 닫는 괄호 하나 더(그 줄) · 닫히지 않음(문장 첫 줄), CREATE TABLE 밖 문장 포함', () => {
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER);\nCREATE VIEW V AS\n  SELECT (1)) FROM DUAL;')).toEqual(['rqms.sql 3행: 괄호가 맞지 않습니다(닫는 괄호 )가 더 많습니다) — CREATE VIEW V AS SELECT (1)) FROM DUAL']);
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER);\nCREATE TABLE RQMS.B (\n  X NUMBER(3;')).toEqual([expect.stringMatching(/^rqms\.sql 2행: 괄호가 맞지 않습니다\(여는 괄호 \(가 2개 닫히지 않았습니다\)/)]);
    expect(ddlParenIssues("SELECT ')' FROM T; -- )\nSELECT 1;", 'Oracle')).toEqual([]);
  });

  it('[BH-db-catalog-059] 타입 인수를 읽을 수 없음 — 줄 번호는 그 컬럼 줄, 따옴표 안 괄호 · 쉼표는 세지 않음', () => {
    const b = blocksOf('CREATE TABLE RQMS.A (\n  ID NUMBER(10),\n  X NUMBER(NOPE),\n  Y VARCHAR2(ABC),\n  Z NUMBER(10,),\n  W NUMBER(,2),\n  E CHAR(),\n  Q RAW(\'x\')\n);');
    expect(b).toEqual([
      'rqms.sql 3행: A.X의 타입을 읽을 수 없습니다 — NUMBER(NOPE) · 정밀도 · 소수점은 정수여야 합니다',
      'rqms.sql 4행: A.Y의 타입을 읽을 수 없습니다 — VARCHAR2(ABC) · 길이는 정수(필요하면 BYTE · CHAR)여야 합니다',
      'rqms.sql 5행: A.Z의 타입을 읽을 수 없습니다 — NUMBER(10,) · 빈 인수가 있습니다',
      'rqms.sql 6행: A.W의 타입을 읽을 수 없습니다 — NUMBER(,2) · 빈 인수가 있습니다',
      'rqms.sql 7행: A.E의 타입을 읽을 수 없습니다 — CHAR() · 괄호 안이 비었습니다',
      "rqms.sql 8행: A.Q의 타입을 읽을 수 없습니다 — RAW('x') · 길이는 정수(필요하면 BYTE · CHAR)여야 합니다",
    ]);
    expect(blocksOf("CREATE TABLE app.t (e ENUM('a)', 'b,c'), d DOUBLE(10,2), g GEOMETRY(4326));", { id: 'SRC-X-OP', dbms: 'MySQL', schemas: ['app'] })).toEqual([]);
    expect(blocksOf("CREATE TABLE app.t (d INTERVAL(x));", { id: 'SRC-X-OP', dbms: 'MySQL', schemas: ['app'] })[0]).toContain('인수는 정수나 따옴표 글이어야 합니다');
  });

  it('[BH-db-catalog-059] 같은 테이블 두 번(파일 사이 포함) · 같은 컬럼 두 번 · 제약에 컬럼 목록 · REFERENCES 없음', () => {
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER);\nCREATE TABLE RQMS.A (Y NUMBER);')).toEqual([expect.stringMatching(/^rqms\.sql 2행: .*A.*이미 만들었습니다/)]);
    expect(dbcatDdlParse([f('CREATE TABLE RQMS.A (X NUMBER);', 'a.sql'), f('\nCREATE TABLE a (Y NUMBER);', 'b.sql')], ORA).blocks).toEqual(['b.sql 2행: 같은 테이블 A을(를) 두 번 만듭니다 — a.sql 1행']);
    expect(blocksOf('CREATE TABLE RQMS.A (\n  X NUMBER,\n  x NUMBER\n);')).toEqual(['rqms.sql 3행: A에 같은 컬럼 X가 두 번 있습니다']);
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER,\n FOREIGN KEY (X));')).toEqual([expect.stringMatching(/^rqms\.sql 2행: 문법 오류 — REFERENCES/)]);
    expect(blocksOf('CREATE TABLE RQMS.A (X NUMBER,\n PRIMARY KEY);')).toEqual([expect.stringMatching(/^rqms\.sql 2행: 문법 오류/)]);
  });

  it('[BH-db-catalog-059] CREATE TABLE 문이 없음 · 모든 테이블이 원천 스키마 밖 · 100MB 넘음(읽지 않음) · 읽지 못한 파일 · CSV와 함께', () => {
    expect(blocksOf('CREATE SEQUENCE S1;\nGRANT SELECT ON T TO U;')).toEqual(['CREATE TABLE 문이 없습니다 — 테이블 정의(DDL) 파일인지 확인하세요']);
    expect(blocksOf('CREATE TABLE OTHER.A (X NUMBER);')).toEqual(['저장할 테이블이 없습니다 — 모든 테이블이 원천 스키마(RQMS) 밖입니다']);
    const big = dbcatDdlParse([{ name: 'big.sql', size: 104_857_601, text: '' }], ORA);
    expect(big.blocks).toEqual([expect.stringContaining('100MB')]);
    expect(dbcatDdlParse([{ name: 'x.sql', size: 3, err: '인코딩을 알 수 없습니다' }], ORA).blocks).toEqual(['x.sql: 읽지 못했습니다 — 인코딩을 알 수 없습니다']);
    expect(dbcatDdlParse([f('a,b', 't.csv'), f('CREATE TABLE RQMS.A (X NUMBER);')], ORA).blocks).toEqual([DBCAT_MIXED_FORMAT_WHY]);
    expect(dbcatDdlParse([], ORA)).toMatchObject({ ok: false, blocks: ['파일을 고르세요'], method: 'ddl', counts: { t: 0, c: 0, k: 0 } });
  });

  it('[BH-db-catalog-059] 막음과 경고는 따로 — 읽지 않은 문장 · 없는 테이블 ALTER · 대상 없는 COMMENT · CHECK는 경고만', () => {
    const r = dbcatDdlParse([f("CREATE TABLE RQMS.A (X NUMBER CHECK (X > 0), CONSTRAINT A_PK PRIMARY KEY (X));\nALTER TABLE RQMS.ZZ ADD CONSTRAINT ZZ_PK PRIMARY KEY (X);\nCOMMENT ON TABLE RQMS.YY IS 'y';\nCREATE VIEW V AS SELECT 1 FROM DUAL;")], ORA);
    expect(r.blocks).toEqual([]);
    const keys = r.warns.map((x) => x.k);
    expect(keys).toEqual(expect.arrayContaining([
      'CHECK 제약(컬럼을 정할 수 없어 넣지 않음)',
      '없는 테이블에 대한 ALTER(넣지 않음)',
      '대상이 없는 COMMENT(넣지 않음)',
      '읽지 않은 문장(넣지 않음 — 뷰 · 시퀀스 · 권한 등)',
    ]));
  });
});
