import { describe, expect, it } from 'vitest';
import { dbcatParse, dbcatSql, type DbcatSourceInput } from '../src/dbcat.js';
import { dbcatConformRunKey, dbcatMatch, dbcatMatchRunKey, type DbcatModelInput } from '../src/dbcat-match.js';

/** T-P5-202 수정 1 — 리뷰 1 TP5202-03(비교 재사용 키) · TP5202-04(PostgreSQL 타입 인수 보존, C2X-04) */
const PG: DbcatSourceInput = { id: 'SRC-PGS-OP', dbms: 'PostgreSQL', schemas: ['sales'] };
const csv = (head: readonly string[], rows: ReadonlyArray<readonly (string | number)[]>) => [head.join(','), ...rows.map((r) => r.map((v) => (/[",]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','))].join('\n');
const COLS = ['SCHEMA_NAME', 'TABLE_NAME', 'COLUMN_ID', 'COLUMN_NAME', 'DATA_TYPE', 'DATA_LENGTH', 'CHAR_USED', 'DATA_PRECISION', 'DATA_SCALE', 'NULLABLE', 'DATA_DEFAULT', 'COMMENTS'];

describe('[TP5202-04] PostgreSQL 추출 SQL — 타입 인수(atttypmod) 보존 → 파싱 → 비교 ‘일치’(C2X-04)', () => {
  it('[BH-db-catalog-009][BH-db-catalog-044] DATA_TYPE은 format_type(atttypid, atttypmod) — TIMESTAMP(6) 정밀도를 잃지 않는다', () => {
    const sql = dbcatSql(PG);
    expect(sql).toContain('upper(format_type(a.atttypid, a.atttypmod)) AS "DATA_TYPE"');
    expect(sql).not.toContain('format_type(a.atttypid, NULL)');
  });

  it('[BH-db-catalog-044] 추출 결과(PostgreSQL 글 그대로) → dbcatParse → dbcatMatch = 일치, typmod를 버린 옛 글은 ‘다름’', () => {
    // PostgreSQL format_type(atttypid, atttypmod)를 upper한 글 — 통합 시험(p5-202-dbcat)이 실제 PostgreSQL에서 같은 글이 나오는지 본다
    const rows = (ts: string) => [
      ['sales', 'ord_m', 1, 'ord_id', 'CHARACTER VARYING(20)', 20, 'C', '', '', 'N', '', ''],
      ['sales', 'ord_m', 2, 'ord_amt', 'NUMERIC(15,2)', '', '', 15, 2, 'Y', '', ''],
      ['sales', 'ord_m', 3, 'reg_ts', ts, '', '', '', '', 'Y', '', ''],
    ];
    const parse = (ts: string) => dbcatParse([
      { name: 'tables.csv', size: 1, text: csv(['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE'], [['sales', 'ord_m', 'TABLE']]) },
      { name: 'columns.csv', size: 1, text: csv(COLS, rows(ts)) },
      { name: 'constraints.csv', size: 1, text: csv(['SCHEMA_NAME', 'TABLE_NAME', 'CONSTRAINT_NAME', 'CONSTRAINT_TYPE', 'COLUMN_NAME', 'POSITION'], [['sales', 'ord_m', 'ord_m_pk', 'P', 'ord_id', 1]]) },
    ], PG);
    const model: DbcatModelInput = { noConf: [], areas: [{ area: 'A1', name: '주문', ver: 1, label: 'v1 확정본', tables: [{ t: 'ORD_M', cols: [
      { c: 'ORD_ID', raw: 'VARCHAR(20)', pk: true, nn: true, fk: false },
      { c: 'ORD_AMT', raw: 'NUMERIC(15,2)', pk: false, nn: false, fk: false },
      { c: 'REG_TS', raw: 'TIMESTAMP(6)', pk: false, nn: false, fk: false },
    ] }] }] };
    const now = parse('TIMESTAMP(6) WITHOUT TIME ZONE');
    expect(now.blocks).toEqual([]);
    const res = dbcatMatch({ id: 'CAT-PGS-OP-1', data: now.data }, PG, model);
    expect(res.rows.map((r) => `${r.c}:${r.kind}`)).toEqual(['ORD_ID:same', 'ORD_AMT:same', 'REG_TS:same']);
    expect(res.sys.rate).toBe(100);
    // 옛 추출 SQL(typmod NULL)의 글이면 정밀도가 빠져 ‘다름’ — 고치기 전 결함의 모양
    const old = dbcatMatch({ id: 'CAT-PGS-OP-1', data: parse('TIMESTAMP WITHOUT TIME ZONE').data }, PG, model);
    expect(old.rows.find((r) => r.c === 'REG_TS')).toMatchObject({ kind: 'diff', items: ['길이'] });
  });
});

describe('[TP5202-03] 비교 · 준수 실행 재사용 키 — 실제 비교본 · 작업본 변경 시퀀스까지(05-c2 §3)', () => {
  const base = { basis: 'work' as const, exRev: 3, types: 't2.m5', used: [{ area: 'A2', basis: 'conf' as const, ver: 1, seq: null }, { area: 'A1', basis: 'work' as const, ver: 4, seq: 17 }] };

  it('[BH-db-catalog-043] 같은 입력은 같은 키 — 확정본 영역은 seq를 보지 않는다', () => {
    const k = dbcatMatchRunKey(base);
    expect(k).toBe('match|work|ex3|types:t2.m5|A2:conf:v1,A1:work:v4:s17');
    expect(dbcatMatchRunKey({ ...base, used: [...base.used] })).toBe(k);
    expect(dbcatMatchRunKey({ ...base, used: [{ ...base.used[0]!, seq: 99 }, base.used[1]!] })).toBe(k);
  });

  it('[TP5202-08][BH-db-catalog-043] 영역 순서가 다르면 다른 키 — 중복 물리 테이블은 앞 영역 모델로 비교하므로 순서가 결과를 바꾼다(05-c2 §3)', () => {
    expect(dbcatMatchRunKey({ ...base, used: [...base.used].reverse() })).not.toBe(dbcatMatchRunKey(base));
    // 같은 물리 테이블 PRJ_M이 두 영역에 — 순서만 다른 두 입력은 비교 결과(keep · 일치)가 다르다 → 같은 키로 재사용하면 안 된다
    const data = dbcatParse([
      { name: 'tables.csv', size: 1, text: csv(['SCHEMA_NAME', 'TABLE_NAME', 'TABLE_TYPE'], [['sales', 'PRJ_M', 'TABLE']]) },
      { name: 'columns.csv', size: 1, text: csv(COLS, [['sales', 'PRJ_M', 1, 'PRJ_ID', 'CHARACTER VARYING(10)', 10, 'C', '', '', 'N', '', '']]) },
    ], PG).data;
    const area = (id: string, name: string, raw: string) => ({ area: id, name, ver: 1, label: 'v1', basis: 'conf' as const, seq: null, tables: [{ t: 'PRJ_M', cols: [{ c: 'PRJ_ID', raw, pk: false, nn: true }] }] });
    const a1 = area('A1', '주문', 'VARCHAR(10)'), a2 = area('A2', '인사', 'VARCHAR(20)');
    const r1 = dbcatMatch({ id: 'S', data }, PG, { noConf: [], areas: [a1, a2] }), r2 = dbcatMatch({ id: 'S', data }, PG, { noConf: [], areas: [a2, a1] });
    expect(r1.dup[0]!.keep).toBe('주문');
    expect(r2.dup[0]!.keep).toBe('인사');
    expect(r1.counts.same).not.toBe(r2.counts.same);
    expect(dbcatMatchRunKey({ basis: 'conf', exRev: 1, types: 't1.m0', used: r1.used })).not.toBe(dbcatMatchRunKey({ basis: 'conf', exRev: 1, types: 't1.m0', used: r2.used }));
  });

  it('[TP5204-02] 타입 매핑 rev · 논리 타입 세대가 바뀌면 다른 키(같은 모델 · 같은 판이어도 물리 타입 글이 달라진다) · 빈 값은 거부', () => {
    const k = dbcatMatchRunKey(base);
    expect(dbcatMatchRunKey({ ...base, types: 't2.m6' })).not.toBe(k);
    expect(dbcatMatchRunKey({ ...base, types: 't3.m5' })).not.toBe(k);
    expect(() => dbcatMatchRunKey({ ...base, types: '' })).toThrow(TypeError);
  });

  it('[BH-db-catalog-043] 같은 버전에서 작업본을 더 고치면(seq) · 제외 규칙 rev · 요청 기준 · 실제 비교본이 바뀌면 다른 키', () => {
    const k = dbcatMatchRunKey(base);
    expect(dbcatMatchRunKey({ ...base, used: [base.used[0]!, { ...base.used[1]!, seq: 18 }] })).not.toBe(k);
    expect(dbcatMatchRunKey({ ...base, exRev: 4 })).not.toBe(k);
    expect(dbcatMatchRunKey({ ...base, basis: 'conf' })).not.toBe(k);
    // areaView가 작업본 열람을 막아 확정본으로 비교하면(C2X-01) 같은 영역 · 같은 버전이어도 다른 키
    expect(dbcatMatchRunKey({ ...base, used: [base.used[0]!, { area: 'A1', basis: 'conf', ver: 4, seq: null }] })).not.toBe(k);
  });

  it('[BH-db-catalog-043] 작업본 영역에 변경 시퀀스가 없으면 키를 만들지 않는다(재사용 오판 방지)', () => {
    expect(() => dbcatMatchRunKey({ ...base, used: [{ area: 'A1', basis: 'work', ver: 4, seq: null }] })).toThrow(/변경 시퀀스/);
  });

  it('[BH-db-catalog-051] 준수 실행 키 = 제외 규칙 rev × 사전 세대', () => {
    expect(dbcatConformRunKey({ exRev: 3, dict: 'g12' })).toBe('conform|ex3|dict:g12');
    expect(dbcatConformRunKey({ exRev: 3, dict: 'g13' })).not.toBe(dbcatConformRunKey({ exRev: 3, dict: 'g12' }));
  });

  it('[BH-db-catalog-047] 비교 결과 used에 영역마다 실제 비교본(basis) · 변경 시퀀스(seq)가 실린다', () => {
    const data = { tables: [], columns: [], cons: [] };
    const res = dbcatMatch({ id: 'S', data }, PG, { noConf: [], areas: [
      { area: 'A1', name: '주문', ver: 4, label: 'v4 작업본', basis: 'work', seq: 17, tables: [] },
      { area: 'A2', name: '인사', ver: 1, label: 'v1 확정본 (v2 결재 중 · 열람 제한)', basis: 'conf', seq: null, tables: [] },
    ] }, 'work');
    expect(res.used).toEqual([
      { area: 'A1', name: '주문', ver: 4, label: 'v4 작업본', basis: 'work', seq: 17 },
      { area: 'A2', name: '인사', ver: 1, label: 'v1 확정본 (v2 결재 중 · 열람 제한)', basis: 'conf', seq: null },
    ]);
    expect(dbcatMatchRunKey({ basis: res.basis, exRev: 1, used: res.used })).toBe('match|work|ex1|A1:work:v4:s17,A2:conf:v1');
  });
});
