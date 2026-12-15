import { describe, expect, it } from 'vitest';
import type { DbcatColumn, DbcatCons, DbcatData, DbcatTable } from '../src/dbcat.js';
import {
  DBCAT_EX_DEFAULT, dbcatAlter, dbcatConform, dbcatConformCsv, dbcatCsv, dbcatCsvCell, dbcatDbShape, dbcatExCheck, dbcatExIsDefault, dbcatExMatcher, dbcatExRules, dbcatExText,
  dbcatFileName, dbcatMatch, dbcatMatchCsv, dbcatParseType, dbcatShape, type DbcatDictInput, type DbcatModelInput,
} from '../src/dbcat-match.js';

/** T-P5-202 DB 카탈로그 C2 순수 함수 — 03-test-plan §7 모델 비교 · ALTER 초안 · 표준 준수 · 내려받기. 기대값 = 05-c2-contract §3 ~ §6 · §10 ~ §12 */
const T = (t: string, ty: DbcatTable['ty'] = 'TABLE', s = 'RQMS'): DbcatTable => ({ s, t, ty, cm: '', rows: null, an: '', pt: 'N' });
const C = (t: string, c: string, dt: string, o: Partial<DbcatColumn> = {}, s = 'RQMS'): DbcatColumn => ({ s, t, i: 1, c, dt, len: null, cu: '', p: null, sc: null, nl: 'Y', df: '', cm: '', ...o });
const K = (t: string, k: string, ty: DbcatCons['ty'], c: string, s = 'RQMS'): DbcatCons => ({ s, t, k, ty, c, pos: 1, rs: '', rt: '', rc: '', dr: '' });
const SRC = { id: 'SRC-RQMS-OP', dbms: 'Oracle' as const, schemas: ['RQMS'] };

const DATA: DbcatData = {
  tables: [T('PRJ_M'), T('RQRM_D'), T('EMP_M'), T('CD_M'), T('RQRM_D_BAK'), T('V_PRJ_SUMM', 'VIEW')],
  columns: [
    C('PRJ_M', 'PRJ_ID', 'VARCHAR2', { len: 10, cu: 'B', nl: 'N' }), C('PRJ_M', 'WINCON_AMT', 'NUMBER', { p: 15, sc: 0 }), C('PRJ_M', 'REG_DT', 'DATE', { len: 7 }),
    C('RQRM_D', 'DEMND_MATER_ID', 'VARCHAR2', { len: 10, cu: 'B', nl: 'N' }), C('RQRM_D', 'DEMND_MATER_NM', 'VARCHAR2', { len: 200, cu: 'B', nl: 'N' }), C('RQRM_D', 'DEMND_MATER_CN', 'CLOB'),
    C('EMP_M', 'EMP_NO', 'NUMBER', { p: 6, sc: 0, nl: 'N', cm: '사원번호' }), C('EMP_M', 'DEPT_CD', 'VARCHAR2', { len: 10, cu: 'B' }),
    C('CD_M', 'CD', 'VARCHAR2', { len: 20, cu: 'B', nl: 'N' }), C('RQRM_D_BAK', 'X', 'CHAR', { len: 1 }), C('V_PRJ_SUMM', 'PRJ_ID', 'VARCHAR2', { len: 10 }),
  ],
  cons: [K('PRJ_M', 'PRJ_M_PK', 'P', 'PRJ_ID'), K('RQRM_D', 'RQRM_D_PK', 'P', 'DEMND_MATER_ID'), K('EMP_M', 'EMP_M_PK', 'P', 'EMP_NO'), K('CD_M', 'CD_M_PK', 'P', 'CD')],
};
const col = (c: string, raw: string, o: { pk?: boolean; nn?: boolean; fk?: boolean } = {}) => ({ c, raw, pk: !!o.pk, nn: !!o.nn, fk: !!o.fk });
const MODEL: DbcatModelInput = {
  noConf: ['위험관리'],
  areas: [{
    area: 'A1', name: '요구사항', ver: 3, label: 'v3 확정본',
    tables: [
      { t: 'prj_m', cols: [col('PRJ_ID', 'VARCHAR2(10)', { pk: true }), col('WINCON_AMT', 'NUMBER(15)'), col('REG_DT', 'DATE')] },
      { t: 'RQRM_D', cols: [col('DEMND_MATER_ID', 'VARCHAR2(10)', { pk: true }), col('DEMND_MATER_NM', 'VARCHAR2(100)', { nn: true }), col('DEMND_MATER_CN', 'VARCHAR2(1000)'), col('REQ_CUST_NM', 'VARCHAR2(100)')] },
      { t: 'EMP_M', cols: [col('EMP_NO', 'NUMBER(6)', { pk: true })] },
      { t: 'RISK_M', cols: [col('RISK_ID', 'VARCHAR2(10)', { pk: true }), col('REG_DT', 'DATE', { nn: true })] },
      { t: '—', cols: [] },
    ],
  }],
};

describe('타입 정규화 · 제외 규칙', () => {
  it('[BH-db-catalog-044] 타입 정규화 — PostgreSQL 긴 이름 · NUMERIC/DECIMAL → NUMBER · INTEGER → INT · 인수 보존(TIMESTAMP(6) · DOUBLE)', () => {
    expect(dbcatParseType('character varying(20)')).toEqual({ dt: 'VARCHAR', len: 20, sc: null });
    expect(dbcatParseType('NUMERIC(12,2)')).toEqual({ dt: 'NUMBER', len: 12, sc: 2 });
    expect(dbcatParseType('timestamp(6) with time zone')).toEqual({ dt: 'TIMESTAMP WITH TIME ZONE', len: 6, sc: null });
    expect(dbcatParseType('VARCHAR2(100 BYTE)')).toEqual({ dt: 'VARCHAR2', len: 100, sc: null });
    expect(dbcatParseType('NUMBER(*,2)')).toEqual({ dt: 'NUMBER', len: null, sc: 2 });
    expect(dbcatParseType('double precision').dt).toBe('DOUBLE');
    expect(dbcatParseType('INTEGER').dt).toBe('INT');
    expect(dbcatParseType('!!').dt).toBe('!!');
    expect(dbcatShape('NUMBER', 6, null)).toEqual({ dt: 'NUMBER', len: 6, sc: 0 });
    expect(dbcatShape('VARCHAR2', 10, 3)).toEqual({ dt: 'VARCHAR2', len: 10, sc: null });
    // 판 컬럼: DATA_TYPE 안 인수가 먼저, 날짜의 DATA_LENGTH(내부 바이트)는 쓰지 않음
    expect(dbcatDbShape({ dt: 'TIMESTAMP(6)', len: 11, p: null, sc: 6 })).toEqual({ dt: 'TIMESTAMP', len: 6, sc: null });
    expect(dbcatDbShape({ dt: 'DATE', len: 7, p: null, sc: null })).toEqual({ dt: 'DATE', len: null, sc: null });
    expect(dbcatDbShape({ dt: 'DOUBLE', len: null, p: 53, sc: null })).toEqual({ dt: 'DOUBLE', len: 53, sc: 0 });
  });
  it('[BH-db-catalog-048][BH-db-catalog-055] 제외 규칙 기본값 · 패턴(* · YYYYMMDD · 대소문자 무시) · 검사 · 감사 글', () => {
    const ex = dbcatExRules(null);
    expect(ex).toEqual({ tables: ['*_BAK', '*_TMP', 'TMP_*', '*_YYYYMMDD'], cols: ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID'], views: true });
    expect(dbcatExIsDefault(ex)).toBe(true);
    expect(dbcatExIsDefault(dbcatExRules({ views: false }))).toBe(false);
    const X = dbcatExMatcher(ex);
    expect(X.table('rqrm_d_bak')).toBe('테이블 패턴 *_BAK');
    expect(X.table('LOG_20261201')).toBe('테이블 패턴 *_YYYYMMDD');
    expect(X.table('LOG_2026120')).toBe('');
    expect(X.col('reg_dt')).toBe('시스템 컬럼');
    expect(dbcatExCheck({ tables: [' *_old ', '*_OLD', ''], cols: ['upd_dt'], views: 1 })).toEqual({ ok: true, ex: { tables: ['*_OLD'], cols: ['UPD_DT'], views: true } });
    expect(dbcatExCheck({ tables: ['A.B'], cols: [] })).toMatchObject({ ok: false, field: 'tables', why: '테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — A.B' });
    expect(dbcatExCheck({ tables: [], cols: ['A*'] })).toMatchObject({ ok: false, field: 'cols' });
    expect(dbcatExText({ tables: [], cols: ['X'], views: false })).toBe('테이블 없음 · 컬럼 X · 뷰 포함');
    expect(DBCAT_EX_DEFAULT.tables).toHaveLength(4);
  });
});

describe('모델-DB 비교(dbcatMatch)', () => {
  const res = dbcatMatch({ id: 'CAT-RQMS-OP-2', data: DATA }, SRC, MODEL, 'conf');
  const row = (t: string, c: string) => res.rows.find((r) => r.t === t && r.c === c)!;
  it('[BH-db-catalog-044] 짝(대소문자 무시) · 항목 비교 — 길이 · 타입 · NULL · PK, 단위는 보지 않음', () => {
    expect(row('prj_m', 'PRJ_ID')).toMatchObject({ kind: 'same', s: 'RQMS' });
    expect(row('prj_m', 'WINCON_AMT').kind).toBe('same'); // NUMBER(15) ↔ NUMBER(15,0)
    expect(row('RQRM_D', 'DEMND_MATER_NM')).toMatchObject({ kind: 'diff', items: ['길이'] });
    expect(row('RQRM_D', 'DEMND_MATER_CN')).toMatchObject({ kind: 'diff', items: ['타입'] });
    expect(row('RQRM_D', 'REQ_CUST_NM').kind).toBe('model');
    expect(row('EMP_M', 'DEPT_CD').kind).toBe('db');
    expect(row('RQRM_D', 'DEMND_MATER_NM').mt).toBe('VARCHAR2(100) NOT NULL');
    expect(row('RQRM_D', 'DEMND_MATER_NM').dt).toBe('VARCHAR2(200 BYTE) NOT NULL');
  });
  it('[BH-db-catalog-044][BH-db-catalog-048] 제외 — 패턴 · 시스템 컬럼 · 뷰(모델과 짝이어도)', () => {
    expect(row('prj_m', 'REG_DT')).toMatchObject({ kind: 'ex', why: '시스템 컬럼' });
    expect(row('RQRM_D_BAK', 'X')).toMatchObject({ kind: 'ex', why: '테이블 패턴 *_BAK' });
    expect(row('V_PRJ_SUMM', 'PRJ_ID')).toMatchObject({ kind: 'ex', why: '뷰' });
    expect(res.ex).toMatchObject({ tables: ['RQRM_D_BAK(테이블 패턴 *_BAK)'], cols: 4, views: ['V_PRJ_SUMM'], isDefault: true });
    const withView = dbcatMatch({ id: 'S', data: DATA }, SRC, { noConf: [], areas: [{ ...MODEL.areas[0]!, tables: [{ t: 'V_PRJ_SUMM', cols: [col('PRJ_ID', 'VARCHAR2(10)')] }] }] });
    expect(withView.rows.find((r) => r.t === 'V_PRJ_SUMM')?.kind).toBe('ex');
  });
  it('[BH-db-catalog-043][BH-db-catalog-045] 일치율 분모 = 모델 ∪ DB(제외 뺌) · 업무 영역 · 영역 미배정(DB에만 테이블)', () => {
    expect(res.counts).toEqual({ same: 4, diff: 2, model: 2, db: 2, ex: 4 });
    expect(res.sys).toEqual({ same: 4, total: 10, rate: 40 });
    expect(res.areas).toEqual([
      { area: 'A1', name: '요구사항', ver: 3, label: 'v3 확정본', tables: 4, same: 4, total: 9, rate: 44.4 },
      { area: null, name: '영역 미배정', tables: 1, same: 0, total: 1, rate: 0 },
    ]);
    expect(res.tables.find((t) => t.t === 'CD_M')).toMatchObject({ side: 'db', areaName: '영역 미배정' });
    expect(res.tables.find((t) => t.t === 'RISK_M')).toMatchObject({ side: 'model', rate: 0 });
  });
  it('[BH-db-catalog-047] 확정본 없음 안내 · 두 영역 같은 테이블은 앞 영역 · 실제 기준 글', () => {
    expect(res.noConf).toEqual(['위험관리']);
    const two = dbcatMatch({ id: 'S', data: DATA }, SRC, { noConf: [], areas: [MODEL.areas[0]!, { area: 'A2', name: '인사', ver: 1, label: 'v1 확정본 (v2 결재 중 · 열람 제한) — 결재 중 사본은 열람 제한이라 확정본으로 비교', tables: [{ t: 'EMP_M', cols: [] }] }] }, 'work');
    expect(two.dup).toEqual([{ t: 'EMP_M', keep: '요구사항', skip: '인사' }]);
    expect(two.basis).toBe('work');
    expect(two.used[1]!.label).toMatch(/열람 제한이라 확정본으로 비교$/);
  });
  it('[BH-db-catalog-044] 스키마까지 식별 — 여러 스키마 같은 이름은 원천 첫 스키마와 짝, 나머지는 DB에만(스키마.이름) · 행 순서와 무관', () => {
    const data: DbcatData = { tables: [T('EMP_M', 'TABLE', 'HR'), T('EMP_M')], columns: [C('EMP_M', 'EMP_NO', 'NUMBER', { p: 6, nl: 'N' }, 'HR'), C('EMP_M', 'EMP_NO', 'NUMBER', { p: 6, nl: 'N' })], cons: [K('EMP_M', 'PK', 'P', 'EMP_NO'), K('EMP_M', 'PK', 'P', 'EMP_NO', 'HR')] };
    const src = { ...SRC, schemas: ['RQMS', 'HR'] };
    const m = { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [{ t: 'EMP_M', cols: [col('EMP_NO', 'NUMBER(6)', { pk: true })] }] }] };
    const a = dbcatMatch({ id: 'S', data }, src, m), b = dbcatMatch({ id: 'S', data: { ...data, tables: data.tables.slice().reverse() } }, src, m);
    expect(a.tables.map((t) => [t.t, t.s, t.side])).toEqual([['EMP_M', 'RQMS', 'both'], ['HR.EMP_M', 'HR', 'db']]);
    expect(b.tables.map((t) => [t.t, t.s, t.side])).toEqual(a.tables.map((t) => [t.t, t.s, t.side]));
    expect(a.dbDup).toEqual(['EMP_M — RQMS · HR']);
  });
  it('[BH-db-catalog-044] FK 차이 · 정밀도 · 소수점 배지', () => {
    const data: DbcatData = { tables: [T('A')], columns: [C('A', 'N', 'NUMBER', { p: 10, sc: 2 }), C('A', 'F', 'VARCHAR2', { len: 5 })], cons: [K('A', 'FK1', 'R', 'F')] };
    const r = dbcatMatch({ id: 'S', data }, SRC, { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: '', tables: [{ t: 'A', cols: [col('N', 'NUMBER(12,3)'), col('F', 'VARCHAR2(5)')] }] }] });
    expect(r.rows.map((x) => [x.c, x.items])).toEqual([['N', ['정밀도', '소수점']], ['F', ['FK']]]);
  });
});

describe('ALTER 초안(dbcatAlter)', () => {
  const res = dbcatMatch({ id: 'CAT-RQMS-OP-2', data: DATA }, SRC, MODEL, 'conf');
  it('[BH-db-catalog-050] Oracle — 머리 · CREATE(모델 전체 컬럼 · PK) · ADD · MODIFY · 길이 줄임 주의 · LOB 실행문 없음 · DROP 주석 · 스키마 붙임', () => {
    const s = dbcatAlter(res, { now: '2026-12-15 10:00' });
    expect(s.charCodeAt(0)).not.toBe(0xfeff);
    expect(s).toContain('-- 원천 SRC-RQMS-OP · 판 CAT-RQMS-OP-2 · 기준 모델 요구사항 v3 확정본 · 2026-12-15 10:00');
    expect(s).toContain('CREATE TABLE RQMS.RISK_M (\n  RISK_ID VARCHAR2(10) NOT NULL,\n  REG_DT DATE NOT NULL,\n  CONSTRAINT RISK_M_PK PRIMARY KEY (RISK_ID)\n);');
    expect(s).toContain('ALTER TABLE RQMS.RQRM_D ADD (REQ_CUST_NM VARCHAR2(100));');
    expect(s).toContain('-- 주의: DEMND_MATER_NM 길이 · 정밀도 · 소수점을 줄임(VARCHAR2(200 BYTE) → VARCHAR2(100))');
    expect(s).toContain('ALTER TABLE RQMS.RQRM_D MODIFY (DEMND_MATER_NM VARCHAR2(100));');
    expect(s).toContain('-- 주의: DEMND_MATER_CN CLOB → VARCHAR2(1000) — LOB · LONG과 다른 타입 사이는 MODIFY로 바꿀 수 없습니다');
    expect(s).not.toContain('MODIFY (DEMND_MATER_CN');
    expect(s).toContain('-- 검토: DB에만 있는 컬럼 DEPT_CD — ALTER TABLE RQMS.EMP_M DROP COLUMN DEPT_CD;');
    expect(s).toContain('-- DROP TABLE RQMS.CD_M;');
    expect(s.split('\n').filter((l) => /^\s*DROP /.test(l))).toEqual([]);
    expect(s).not.toContain('RQRM_D_BAK');
  });
  it('[TP5204-05][05-c2 §5] 물리 타입을 못 구한 모델 컬럼 — 타입이 빈 실행문을 만들지 않고 경고 주석으로(CREATE · ADD · MODIFY)', () => {
    const data: DbcatData = { tables: [T('OLD_M')], columns: [C('OLD_M', 'A', 'VARCHAR2', { len: 10 }), C('OLD_M', 'B', 'VARCHAR2', { len: 10 })], cons: [] };
    const model: DbcatModelInput = { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [
      { t: 'NEW_M', cols: [col('ID', 'NUMBER(5)', { pk: true }), col('X', '')] },
      { t: 'OLD_M', cols: [col('A', '  '), col('B', 'VARCHAR2(10)', { nn: true }), col('C', '')] },
    ] }] };
    const s = dbcatAlter(dbcatMatch({ id: 'S', data }, SRC, model, 'conf'));
    const live = s.split('\n').filter((l) => l.trim() && !l.startsWith('--'));
    // 실행문(주석 아닌 줄)에 타입 빈 컬럼이 없다
    expect(live.some((l) => /\bX\b\s*(,|$|NOT NULL)/.test(l) || /\bC\b\s*\)/.test(l) || /\(A\s*\)/.test(l))).toBe(false);
    expect(s).not.toMatch(/^CREATE TABLE RQMS\.NEW_M/m);
    expect(s).toContain('-- 경고: 물리 타입을 알 수 없는 컬럼(X)이 있어 실행문을 만들지 않았습니다 — 타입 매핑을 확인하세요');
    expect(s).toContain('-- CREATE TABLE RQMS.NEW_M (');
    expect(s).toContain('-- 경고: C의 물리 타입을 알 수 없어 실행문을 만들지 않았습니다 — 타입 매핑을 확인하세요');
    expect(s).toContain('-- 경고: A의 물리 타입을 알 수 없어 실행문을 만들지 않았습니다 — 타입 매핑을 확인하세요');
    expect(s).toContain('ALTER TABLE RQMS.OLD_M MODIFY (B NOT NULL);');
  });
  it('[BH-db-catalog-050] 기존 객체는 판의 원래 이름 그대로 인용 · Oracle 예약어 인용 · 주석 값 한 줄', () => {
    const data: DbcatData = { tables: [T('Mixed', 'TABLE', 'rq')], columns: [C('Mixed', 'size', 'NUMBER', { p: 5 }, 'rq'), C('Mixed', 'LEVEL', 'NUMBER', { p: 5 }, 'rq')], cons: [] };
    const r = dbcatMatch({ id: 'S\nX', data }, { ...SRC, schemas: ['rq'] }, { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [{ t: 'MIXED', cols: [col('SIZE', 'NUMBER(6)'), col('LEVEL', 'NUMBER(6)')] }] }] });
    const s = dbcatAlter(r, { isReserved: (x) => x === 'LEVEL' });
    expect(s).toContain('ALTER TABLE "rq"."Mixed" MODIFY ("size" NUMBER(6));');
    expect(s).toContain('ALTER TABLE "rq"."Mixed" MODIFY ("LEVEL" NUMBER(6));');
    expect(s).toContain('· 판 S X ·');
  });
  it('[BH-db-catalog-050] PostgreSQL — 늘 인용 · TYPE · SET/DROP NOT NULL · TEXT ↔ VARCHAR는 실행문 · 타입 변경 주의', () => {
    const data: DbcatData = { tables: [T('t', 'TABLE', 'public')], columns: [C('t', 'note', 'TEXT', {}, 'public'), C('t', 'id', 'INTEGER', { nl: 'N' }, 'public')], cons: [] };
    const r = dbcatMatch({ id: 'S', data }, { id: 'P', dbms: 'PostgreSQL', schemas: ['public'] }, { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [{ t: 'T', cols: [col('NOTE', 'VARCHAR(100)', { nn: true }), col('ID', 'INTEGER'), col('NEW_C', 'DATE')] }] }] });
    const s = dbcatAlter(r);
    expect(s).toContain('ALTER TABLE "public"."t" ALTER COLUMN "note" TYPE VARCHAR(100);');
    expect(s).toContain('ALTER TABLE "public"."t" ALTER COLUMN "note" SET NOT NULL;');
    expect(s).toContain('ALTER TABLE "public"."t" ALTER COLUMN "id" DROP NOT NULL;');
    expect(s).toContain('ALTER TABLE "public"."t" ADD COLUMN "NEW_C" DATE;');
    expect(s).toContain('-- 주의: NOTE 타입을 TEXT → VARCHAR(100)로 바꿈');
    expect(s).toContain('-- DBMS PostgreSQL — 모델 타입 글을 그대로 썼습니다');
  });
  it('[BH-db-catalog-050] MySQL — 백틱 · MODIFY COLUMN · PK 차이는 주석 · 바꿀 것 없음 안내', () => {
    const data: DbcatData = { tables: [T('t', 'TABLE', 'app')], columns: [C('t', 'a`b', 'VARCHAR', { len: 5 }, 'app')], cons: [] };
    const r = dbcatMatch({ id: 'S', data }, { id: 'M', dbms: 'MySQL', schemas: ['app'] }, { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [{ t: 'T', cols: [col('A`B', 'VARCHAR(5)', { pk: true })] }] }] });
    const s = dbcatAlter(r);
    expect(s).toContain('ALTER TABLE `app`.`t` MODIFY COLUMN `a``b` VARCHAR(5) NOT NULL;');
    expect(s).toContain('-- 검토: A`B의 PK가 모델(있음)과 DB(없음)에서 다름 — 제약을 손으로 맞추세요');
    const same = dbcatMatch({ id: 'S', data: { tables: [], columns: [], cons: [] } }, SRC, { noConf: [], areas: [] });
    expect(dbcatAlter(same)).toContain('-- 모델과 DB가 같습니다(제외 빼고). 바꿀 것이 없습니다.');
  });
  it('[BH-db-catalog-050] 신규 테이블은 컬럼이 모두 제외 규칙에 걸려도 CREATE TABLE(C2X-10) · Oracle LOB ← 문자도 실행문 없음(양쪽)', () => {
    const r = dbcatMatch({ id: 'S', data: { tables: [T('A')], columns: [C('A', 'X', 'VARCHAR2', { len: 10 })], cons: [] } }, SRC, { noConf: [], areas: [{ area: 'A', name: 'a', ver: 1, label: 'v1', tables: [{ t: 'NEW_T', cols: [col('REG_DT', 'DATE')] }, { t: 'A', cols: [col('X', 'CLOB')] }] }] });
    const s = dbcatAlter(r);
    expect(s).toContain('CREATE TABLE RQMS.NEW_T (\n  REG_DT DATE\n);');
    expect(s).toContain('-- 주의: X VARCHAR2(10) → CLOB — LOB · LONG과 다른 타입 사이는');
  });
});

describe('DB 기준 표준 준수(dbcatConform)', () => {
  const DICT: DbcatDictInput = {
    terms: [
      { name: '프로젝트ID', abbr: 'PRJ_ID', src: 'common', dom: 'ID10', domType: 'VARCHAR2(10)' },
      { name: '사원번호', abbr: 'EMP_NO', src: 'org', dom: '번호20', domType: 'VARCHAR2(20)' },
      { name: '부서코드', abbr: 'DEPT_CD', src: 'org', dom: '코드?', domType: null },
      { name: '코드(공통)', abbr: 'CD', src: 'common', dom: 'C20', domType: 'VARCHAR2(10)' },
      { name: '코드', abbr: 'CD', src: 'org', dom: 'C20', domType: 'VARCHAR2(20)' },
    ],
    words: ['DEMND', 'MATER', 'ID', 'NM', 'WINCON', 'AMT'],
  };
  const r = dbcatConform({ data: DATA }, null, DICT);
  const st = (t: string, c: string) => r.rows.find((x) => x.t === t && x.c === c)!;
  it('[BH-db-catalog-052] 표준 · 도메인 다름 · 도메인 타입 모름(표준 아님) · 용어 미등록 · 단어 미등록 · 제외 · 기관 용어 우선', () => {
    expect(st('PRJ_M', 'PRJ_ID')).toMatchObject({ st: 'ok', termType: 'VARCHAR2(10)', term: { src: 'common' } });
    expect(st('EMP_M', 'EMP_NO')).toMatchObject({ st: 'dom', termType: 'VARCHAR2(20)', cmHit: true });
    expect(st('EMP_M', 'DEPT_CD')).toMatchObject({ st: 'dom', nomap: true, termType: '도메인 타입을 알 수 없음' });
    expect(st('CD_M', 'CD')).toMatchObject({ st: 'ok', term: { src: 'org', name: '코드' } });
    expect(st('RQRM_D', 'DEMND_MATER_ID')).toMatchObject({ st: 'term' });
    expect(st('RQRM_D', 'DEMND_MATER_CN')).toMatchObject({ st: 'word', miss: ['CN'] });
    expect(st('PRJ_M', 'REG_DT')).toMatchObject({ st: 'ex', why: '시스템 컬럼' });
    expect(st('V_PRJ_SUMM', 'PRJ_ID')).toMatchObject({ st: 'ex', why: '뷰' });
  });
  it('[BH-db-catalog-051] 전체 사전 기준(공통 + 기관) · 그중 공통표준 — 분모 = 판정(제외 뺌) · 테이블별 준수율', () => {
    expect(r.counts).toEqual({ ok: 2, dom: 2, term: 3, word: 1, ex: 3 });
    expect(r.judged).toBe(8);
    expect(r.okCommon).toBe(1);
    expect(r.rate).toEqual({ org: 25, common: 12.5 });
    expect(r.tables.find((t) => t.t === 'PRJ_M')).toEqual({ s: 'RQMS', t: 'PRJ_M', ok: 1, n: 2, rate: 50 });
    expect(dbcatConform({ data: { tables: [], columns: [], cons: [] } }, null, DICT).rate).toEqual({ org: null, common: null });
  });
});

describe('내려받기 글(BH-db-catalog-049 · 053)', () => {
  it('[BH-db-catalog-049] CSV BOM · CRLF · 수식 주입 무력화(= + - @ 탭 CR) · 따옴표', () => {
    expect(['=1', '+1', '-1', '@x', '\tx', '\rx'].map(dbcatCsvCell)).toEqual(["'=1", "'+1", "'-1", "'@x", "'\tx", '"\'\rx"']);
    expect(dbcatCsvCell('a,"b"')).toBe('"a,""b"""');
    expect(dbcatCsvCell(null)).toBe('');
    expect(dbcatCsv(['h'], [['v']])).toBe('\uFEFFh\r\nv\r\n');
  });
  it('[BH-db-catalog-049][BH-db-catalog-053] 결과 CSV 열 · 파일 이름', () => {
    const m = dbcatMatchCsv(dbcatMatch({ id: 'S', data: DATA }, SRC, MODEL));
    expect(m.split('\r\n')[0]).toBe('\uFEFF업무 영역,스키마,테이블,컬럼,구분,모델,DB,다른 항목,제외 이유');
    expect(m).toContain('요구사항,RQMS,RQRM_D,DEMND_MATER_NM,다름,VARCHAR2(100) NOT NULL,VARCHAR2(200 BYTE) NOT NULL,길이,');
    const c = dbcatConformCsv(dbcatConform({ data: DATA }, null, { terms: [{ name: '프로젝트ID', abbr: 'PRJ_ID', src: 'common', dom: 'ID', domType: 'VARCHAR2(10)' }], words: [] }));
    expect(c).toContain('RQMS,PRJ_M,PRJ_ID,VARCHAR2(10 BYTE),표준,프로젝트ID(PRJ_ID),공통,VARCHAR2(10),,,,');
    expect(dbcatFileName('match', 'CAT-RQMS-OP-2', 'work')).toBe('neodb-model-db-match-CAT-RQMS-OP-2-work.csv');
    expect(dbcatFileName('match', 'CAT-RQMS-OP-2')).toBe('neodb-model-db-match-CAT-RQMS-OP-2-conf.csv');
    expect(dbcatFileName('conform', 'CAT-RQMS-OP-2')).toBe('neodb-db-conform-CAT-RQMS-OP-2.csv');
    expect(dbcatFileName('alter', 'CAT-RQMS-OP-2')).toBe('neodb-alter-CAT-RQMS-OP-2.sql');
  });
});
