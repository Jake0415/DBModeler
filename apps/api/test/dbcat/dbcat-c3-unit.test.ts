import { describe, expect, it } from 'vitest';
import { DBCAT_IMPORT_WHY, DBCAT_MIXED_FORMAT_WHY, dbcatImportSig, type Actor, type DbcatData } from '@neodb/domain';
import type { PlanArea } from '@neodb/rules';
import { AppError } from '../../src/common/errors.js';
import { judgeDdlFiles } from '../../src/dbcat/dbcat-collect.service.js';
import { extOf, uploadMethodOf } from '../../src/dbcat/dbcat-upload.js';
import { assertImportable, importGateOf, parseImportBody, planImport } from '../../src/dbcat/dbcat-import-plan.js';

/*
 * T-P5-209 — DB 없이: C3 DDL 미리보기 판정 · 파일 형식 섞기 막음 · 가져오기 요청 검사 · 가져오기 계획(판정 · 관계 · 서명 · 초안) · 표시 판정.
 * 계약 docs/ux/review/customer-feedback-1201/12-c3-contract.md §1 · §2 · §3 · §5, 조각 dbcat.openapi.json(DbcatImportPlan · DbcatImportGate).
 */
const codeOf = (f: () => unknown): string => {
  try { f(); } catch (e) { return (e as AppError).getResponse ? String(((e as AppError).getResponse() as { code: string }).code) : String(e); }
  return 'OK';
};

describe('[BH-db-catalog-056 · 057] 올린 파일 형식 — .sql · .ddl은 DDL, CSV와 섞으면 422 DBCAT_MIXED_FORMAT', () => {
  it('꼬리(대소문자 무시)로 ddl · csv · xlsx, 그 밖은 null', () => {
    expect(extOf('a.SQL')).toBe('ddl');
    expect(extOf('b.ddl')).toBe('ddl');
    expect(extOf('c.csv')).toBe('csv');
    expect(extOf('d.xlsx')).toBe('xlsx');
    expect(extOf('e.txt')).toBeNull();
  });
  it('한 방식만 — DDL끼리 ddl, CSV · 엑셀끼리 file, 섞으면 DBCAT_MIXED_FORMAT(문구는 domain 그대로)', () => {
    expect(uploadMethodOf(['a.sql', 'b.ddl'])).toBe('ddl');
    expect(uploadMethodOf(['a.csv', 'b.xlsx'])).toBe('file');
    expect(codeOf(() => uploadMethodOf(['a.csv', 'b.sql']))).toBe('DBCAT_MIXED_FORMAT');
    try { uploadMethodOf(['a.sql', 'b.csv']); } catch (e) { expect(((e as AppError).getResponse() as { message: string }).message).toBe(DBCAT_MIXED_FORMAT_WHY); }
  });
});

describe('[BH-db-catalog-058 · 059 · 060] DDL 미리보기 판정 — rules dbcatDdlParse(원천 첫 스키마 · DBMS 이름 규칙) · method ddl', () => {
  const src = { id: 'SRC-ERP-OP', dbms: 'Oracle' as const, schemas: ['HR', 'ERP'] };
  it('스키마 없는 이름은 원천 첫 스키마 · 따옴표 없는 이름은 대문자(Oracle) · kinds.ddl = 파일 이름 · method ddl', () => {
    const sql = 'create table emp_m (emp_no varchar2(10) not null, dept_cd varchar2(5), constraint emp_m_pk primary key (emp_no));\ncomment on table emp_m is \'사원\';';
    const r = judgeDdlFiles([{ name: 'a.sql', size: sql.length, text: sql }], src);
    expect(r.result.ok).toBe(true);
    expect(r.result.method).toBe('ddl');
    expect(r.result.kinds).toEqual({ ddl: 'a.sql' });
    expect(r.data.tables.map((t) => `${t.s}.${t.t}`)).toEqual(['HR.EMP_M']);
    expect(r.data.tables[0]!.cm).toBe('사원');
    expect(r.result.counts).toEqual({ t: 1, c: 2, k: 1 });
    expect(r.result.warns.some((w) => w.k.includes('스키마'))).toBe(true);
  });
  it('깨진 DDL(닫히지 않은 따옴표 · 같은 테이블 두 번)은 파일 · 줄 번호와 함께 막음 — ok=false', () => {
    const sql = 'create table a (x number);\ncreate table a (y number);';
    const r = judgeDdlFiles([{ name: 'bad.sql', size: sql.length, text: sql }], src);
    expect(r.result.ok).toBe(false);
    expect(r.result.blocks.join('\n')).toMatch(/bad\.sql \d+행/);
  });
  it('읽지 못한 파일(인코딩)은 그 파일 이름과 함께 막음', () => {
    const r = judgeDdlFiles([{ name: 'x.sql', size: 3, err: 'UTF-8로도 CP949(EUC-KR)로도 풀 수 없는 글자가 있습니다' }], src);
    expect(r.result.ok).toBe(false);
    expect(r.result.blocks[0]).toContain('x.sql');
  });
});

describe('[BH-db-catalog-064] 가져오기 요청 검사 — 모르는 칸 400 · 영역 필수 · 형식 · 고른 것 없음 422', () => {
  const A = '11111111-1111-4111-8111-111111111111';
  it('미리보기 — areaId · tables', () => {
    expect(parseImportBody({ areaId: A, tables: ['HR.EMP_M'] }, false)).toEqual({ areaId: A, tables: ['HR.EMP_M'], sig: null, rev: null });
    expect(codeOf(() => parseImportBody(null, false))).toBe('VALIDATION_MALFORMED');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], extra: 1 }, false))).toBe('VALIDATION_MALFORMED');
    expect(codeOf(() => parseImportBody({ tables: ['HR.X'] }, false))).toBe('VALIDATION_REQUIRED_INPUT');
    expect(codeOf(() => parseImportBody({ areaId: 'nope', tables: ['HR.X'] }, false))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: [] }, false))).toBe('DBCAT_IMPORT_EMPTY');
    expect(codeOf(() => parseImportBody({ areaId: A }, false))).toBe('DBCAT_IMPORT_EMPTY');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['ab'] }, false))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: 'HR.X' }, false))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: Array.from({ length: 2001 }, (_, i) => `S.T${i}`) }, false))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], sig: 'a'.repeat(64), rev: 1 }, false))).toBe('VALIDATION_MALFORMED');
  });
  it('실행 — sig(64자리 hex) · rev(0 이상 정수) 필수', () => {
    const sig = 'a'.repeat(64);
    expect(parseImportBody({ areaId: A, tables: ['HR.X'], sig, rev: 3 }, true)).toEqual({ areaId: A, tables: ['HR.X'], sig, rev: 3 });
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], rev: 3 }, true))).toBe('VALIDATION_REQUIRED_INPUT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], sig }, true))).toBe('VALIDATION_REQUIRED_INPUT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], sig: 'XYZ', rev: 3 }, true))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], sig, rev: -1 }, true))).toBe('VALIDATION_FORMAT');
    expect(codeOf(() => parseImportBody({ areaId: A, tables: ['HR.X'], sig, rev: 1.5 }, true))).toBe('VALIDATION_FORMAT');
  });
});

describe('[BH-db-catalog-065 · 066] 가져오기 계획 — 추가 · 건너뜀 · 뺌 · 관계(스키마.테이블) · 서명 · 초안', () => {
  const AREA = '22222222-2222-4222-8222-222222222222', OTHER = '33333333-3333-4333-8333-333333333333', HIDDEN = '44444444-4444-4444-8444-444444444444';
  const col = (s: string, t: string, i: number, c: string, dt: string, o: Partial<DbcatData['columns'][number]> = {}) =>
    ({ s, t, i, c, dt, len: null, cu: '', p: null, sc: null, nl: 'Y' as const, df: '', cm: '', ...o });
  const data: DbcatData = {
    tables: [
      { s: 'HR', t: 'DEPT_M', ty: 'TABLE', cm: '부서', rows: null, an: '', pt: 'N' },
      { s: 'HR', t: 'EMP_D', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'ERP', t: 'DEPT_M', ty: 'TABLE', cm: '부서(ERP)', rows: null, an: '', pt: 'N' },
      { s: 'HR', t: 'V_EMP', ty: 'VIEW', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'HR', t: 'CD_M', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'HR', t: 'SECRET_M', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
      { s: 'HR', t: 'TMP_LOG', ty: 'TABLE', cm: '', rows: null, an: '', pt: 'N' },
    ],
    columns: [
      col('HR', 'DEPT_M', 1, 'DEPT_CD', 'VARCHAR2', { len: 5, nl: 'N', cm: '부서코드' }),
      col('HR', 'DEPT_M', 2, 'DEPT_NM', 'VARCHAR2', { len: 100 }),
      col('HR', 'EMP_D', 2, 'DEPT_CD', 'VARCHAR2', { len: 5, nl: 'N' }),
      col('HR', 'EMP_D', 1, 'EMP_NO', 'VARCHAR2', { len: 10, nl: 'N' }),
      col('HR', 'EMP_D', 3, 'SAL', 'NUMBER', { p: 12, sc: 2, df: '0' }),
      col('HR', 'EMP_D', 4, 'GRD_CD', 'VARCHAR2', { len: 3 }),
      col('HR', 'EMP_D', 5, 'XDEPT', 'VARCHAR2', { len: 5 }),
      col('ERP', 'DEPT_M', 1, 'DEPT_CD', 'VARCHAR2', { len: 5 }),
    ],
    cons: [
      { s: 'HR', t: 'DEPT_M', k: 'DEPT_M_PK', ty: 'P', c: 'DEPT_CD', pos: 1, rs: '', rt: '', rc: '', dr: '' },
      { s: 'HR', t: 'EMP_D', k: 'EMP_D_PK', ty: 'P', c: 'EMP_NO', pos: 1, rs: '', rt: '', rc: '', dr: '' },
      { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK1', ty: 'R', c: 'DEPT_CD', pos: 1, rs: 'HR', rt: 'DEPT_M', rc: 'DEPT_CD', dr: '' },
      { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK2', ty: 'R', c: 'GRD_CD', pos: 1, rs: 'HR', rt: 'GRD_M', rc: 'GRD_CD', dr: '' },
      { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK3', ty: 'R', c: 'XDEPT', pos: 1, rs: 'ERP', rt: 'DEPT_M', rc: 'DEPT_CD', dr: '' },
    ],
  };
  const ent = (id: string, phys: string, cols: string[] = []) => ({
    id, phys, name: phys, desc: '', ref: false,
    attrs: cols.map((c) => ({ id: `${id}-${c}`, phys: c, name: c, type: null, len: null, scale: null, pk: true, nn: true, desc: '' })),
  });
  const areas: PlanArea[] = [
    { areaId: AREA, name: '인사', visible: true, working: { ver: 2, entities: [ent('e-grd', 'grd_m', ['grd_cd'])], deleted: [] }, confirmed: null },
    { areaId: OTHER, name: '공통', visible: true, working: null, confirmed: { ver: 1, entities: [ent('e-cd', 'CD_M')] } },
    { areaId: HIDDEN, name: '비밀', visible: false, working: { ver: 1, entities: [ent('e-s', 'SECRET_M')], deleted: [] }, confirmed: null },
  ];
  const base = {
    snap: { id: 'CAT-ERP-OP-3', sourceId: 'SRC-ERP-OP', systemCode: 'ERP' },
    src: { dbms: 'Oracle' as const, schemas: ['HR', 'ERP'], ex: { tables: ['TMP_*'], cols: [], views: true } },
    data, area: { id: AREA, name: '인사' }, ver: 2, rev: 7, areas,
  };
  const keys = ['HR.DEPT_M', 'HR.EMP_D', 'ERP.DEPT_M', 'HR.V_EMP', 'HR.CD_M', 'HR.SECRET_M', 'HR.TMP_LOG'];

  it('판정 — 추가 2 · 건너뜀(다른 영역 같은 물리명 · 열람 밖은 영역 이름 대신 · 앞 스키마 같은 이름) · 뺌(뷰 · 제외 규칙)', () => {
    const { plan } = planImport({ ...base, tables: keys });
    const v = Object.fromEntries(plan.tables.map((t) => [t.key, [t.verdict, t.why]]));
    expect(v['HR.DEPT_M']).toEqual(['add', null]);
    expect(v['HR.EMP_D']).toEqual(['add', null]);
    expect(v['ERP.DEPT_M']![0]).toBe('skip');
    expect(v['ERP.DEPT_M']![1]).toContain('앞 스키마 HR');
    expect(v['HR.CD_M']).toEqual(['skip', '같은 물리명이 업무 영역 ‘공통’에 있습니다']);
    expect(v['HR.SECRET_M']).toEqual(['skip', `같은 물리명이 ${DBCAT_IMPORT_WHY.hiddenArea}에 있습니다`]);
    expect(v['HR.V_EMP']![0]).toBe('out');
    expect(v['HR.TMP_LOG']![0]).toBe('out');
    expect(plan.counts).toMatchObject({ add: 2, skip: 3, out: 2 });
    expect(plan.tables.find((t) => t.key === 'HR.EMP_D')).toMatchObject({ s: 'HR', t: 'EMP_D', cm: '', cols: 5 });
  });

  it('관계 — 함께 가져오는 테이블(스키마까지 같음) · 그 영역 기존 엔터티(물리명 대소문자 무시) · 다른 스키마 같은 이름은 FK 후보만', () => {
    const { plan } = planImport({ ...base, tables: keys });
    expect(plan.rels).toEqual([
      { child: 'HR.EMP_D', k: 'EMP_D_FK1', parent: { kind: 'table', key: 'HR.DEPT_M', id: null }, ident: false, mandatory: true },
      { child: 'HR.EMP_D', k: 'EMP_D_FK2', parent: { kind: 'entity', key: null, id: 'e-grd' }, ident: false, mandatory: false },
    ]);
    expect(plan.counts).toMatchObject({ rels: 2, fkOnly: 1 });
  });

  it('서명 = domain dbcatImportSig(원천 · 판 · 시스템 · 영역 · 버전 · rev · 판정 · 관계 부모) — 고른 순서와 상관없이 같고 rev가 바뀌면 다르다', () => {
    const a = planImport({ ...base, tables: keys }).plan;
    const b = planImport({ ...base, tables: [...keys].reverse() }).plan;
    expect(a.sig).toBe(b.sig);
    expect(a.sig).toBe(dbcatImportSig({
      src: 'SRC-ERP-OP', snap: 'CAT-ERP-OP-3', sys: 'ERP', area: AREA, ver: 2, rev: 7,
      tables: a.tables.map((t) => ({ key: t.key, verdict: t.verdict })),
      rels: a.rels.map((r) => ({ child: r.child, k: r.k, parent: r.parent.kind === 'table' ? { kind: 'table' as const, key: r.parent.key! } : { kind: 'entity' as const, id: r.parent.id! } })),
    }));
    expect(planImport({ ...base, rev: 8, tables: keys }).plan.sig).not.toBe(a.sig);
    expect(a).toMatchObject({ snapshotId: 'CAT-ERP-OP-3', sourceId: 'SRC-ERP-OP', systemCode: 'ERP', areaId: AREA, areaName: '인사', ver: 2, rev: 7 });
  });

  it('초안 — 추가 테이블만 · 컬럼 순서 · 논리명(코멘트 → 물리명) · 타입/길이(문자 = 길이, 숫자 = 정밀도 · 소수점) · PK · 필수 · FK 후보', () => {
    const { draft } = planImport({ ...base, tables: keys });
    expect(draft.tables.map((t) => [t.phys, t.logical])).toEqual([['DEPT_M', '부서'], ['EMP_D', 'EMP_D']]);
    const emp = draft.tables[1]!;
    expect(emp.columns.map((c) => c.phys)).toEqual(['EMP_NO', 'DEPT_CD', 'SAL', 'GRD_CD', 'XDEPT']);
    expect(emp.columns[0]).toMatchObject({ t: 'VARCHAR2', len: '10', scale: null, pk: true, required: true, fkCand: null });
    expect(emp.columns[1]).toMatchObject({ required: true, pk: false, fkCand: { table: 'DEPT_M', column: 'DEPT_CD' } });
    expect(emp.columns[2]).toMatchObject({ t: 'NUMBER', len: '12', scale: '2', defaultValue: '0', required: false });
    expect(emp.columns[3]!.fkCand).toEqual({ table: 'GRD_M', column: 'GRD_CD' });
    // 다른 스키마(ERP.DEPT_M)를 가리키는 FK는 같은 이름 HR.DEPT_M을 함께 가져오므로 부모를 잘못 잇지 않게 후보를 비운다
    expect(emp.columns[4]!.fkCand).toBeNull();
    expect(draft.tables[0]!.columns[0]).toMatchObject({ logical: '부서코드', pk: true, required: true });
  });

  it('판에 없는 테이블을 고르면 400 VALIDATION_FORMAT · 추가가 0이면 계획은 내고(실행은 서명 비교가 먼저 — TP5209-03) assertImportable이 422 DBCAT_IMPORT_EMPTY', () => {
    expect(codeOf(() => planImport({ ...base, tables: ['HR.NOPE'] }))).toBe('VALIDATION_FORMAT');
    const empty = planImport({ ...base, tables: ['HR.V_EMP', 'HR.CD_M'] });
    expect(empty.plan.counts).toMatchObject({ add: 0, skip: 1, out: 1 });
    expect(empty.apply.tables).toEqual([]);
    expect(codeOf(() => assertImportable(empty.plan))).toBe('DBCAT_IMPORT_EMPTY');
    expect(codeOf(() => assertImportable(planImport({ ...base, tables: keys }).plan))).toBe('OK');
  });

  it('[TP5209-02] 적용 계획(apply) = 미리보기 계획 — 추가 테이블 · 관계(부모 · 연결 컬럼)를 그대로 옮기고 다른 계획기로 다시 판정하지 않는다', () => {
    const { plan, apply } = planImport({ ...base, tables: keys });
    expect(apply).toMatchObject({ target: 'existing_area', areaId: AREA });
    expect(apply.tables.map((t) => [t.phys, t.action, t.revive])).toEqual([['DEPT_M', 'add', null], ['EMP_D', 'add', null]]);
    expect(apply.relations).toEqual([
      { child: 'EMP_D', parentKind: 'file', parentPhys: 'DEPT_M', parentAreaId: null, parentEntityId: null, columns: [{ col: 'DEPT_CD', parentCol: 'DEPT_CD' }], status: 'new', take: true },
      { child: 'EMP_D', parentKind: 'target', parentPhys: 'grd_m', parentAreaId: AREA, parentEntityId: 'e-grd', columns: [{ col: 'GRD_CD', parentCol: 'GRD_CD' }], status: 'new', take: true },
    ]);
    expect(apply.relations.length).toBe(plan.counts.rels);
    expect(apply.summary).toMatchObject({ ok: plan.counts.add, skipped: plan.counts.skip, excluded: plan.counts.out, relations: plan.counts.rels, columns: 7, blocking: 0, errors: 0 });
  });

  it('[TP5209-02] 기존 엔터티에 FK 부모 컬럼이 없으면 관계가 아니라 FK 후보만 — 미리보기 건수 = 실제 반영(collab buildImport가 잇지 못하는 관계를 세지 않음)', () => {
    const noCol: PlanArea[] = [{ ...areas[0]!, working: { ver: 2, entities: [ent('e-grd', 'grd_m', ['grd_m_cd'])], deleted: [] } }, areas[1]!, areas[2]!];
    const { plan, apply } = planImport({ ...base, areas: noCol, tables: keys });
    expect(plan.rels.map((r) => r.k)).toEqual(['EMP_D_FK1']);
    expect(plan.counts).toMatchObject({ rels: 1, fkOnly: 2 });
    expect(apply.relations.map((r) => r.parentKind)).toEqual(['file']);
  });

  it('[TP5209-02] 이름만 다르고 부모 · 연결 컬럼(대소문자 무시)이 같은 FK는 관계 한 건 — 다른 연결 컬럼 FK는 따로 센다', () => {
    const dup: DbcatData = {
      ...data,
      columns: [...data.columns, col('HR', 'EMP_D', 6, 'DEPT2_CD', 'VARCHAR2', { len: 5 })],
      cons: [
        ...data.cons,
        // FK1과 같은 연결(EMP_D.DEPT_CD → HR.DEPT_M.DEPT_CD) — 이름만 다름
        { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK0', ty: 'R', c: 'DEPT_CD', pos: 1, rs: 'HR', rt: 'DEPT_M', rc: 'dept_cd', dr: '' },
        // 같은 부모 · 다른 연결 컬럼 — 별도 관계
        { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK9', ty: 'R', c: 'DEPT2_CD', pos: 1, rs: 'HR', rt: 'DEPT_M', rc: 'DEPT_CD', dr: '' },
        // 기존 엔터티 GRD_M으로 같은 연결 — 이름만 다름
        { s: 'HR', t: 'EMP_D', k: 'EMP_D_FK8', ty: 'R', c: 'GRD_CD', pos: 1, rs: 'HR', rt: 'GRD_M', rc: 'GRD_CD', dr: '' },
      ],
    };
    const { plan, apply } = planImport({ ...base, data: dup, tables: keys });
    expect(plan.rels.map((r) => r.k)).toEqual(['EMP_D_FK0', 'EMP_D_FK2', 'EMP_D_FK9']);
    expect(plan.counts).toMatchObject({ rels: 3, fkOnly: 1 });
    expect(apply.relations.map((r) => [r.parentPhys, r.columns.map((c) => c.col).join()])).toEqual([['DEPT_M', 'DEPT_CD'], ['grd_m', 'GRD_CD'], ['DEPT_M', 'DEPT2_CD']]);
    expect(apply.summary.relations).toBe(3);
  });

  it('[TP5209-07] 컬럼 짝 A → B>C와 A>B → C는 서로 다른 관계 두 건이다', () => {
    const pairs: DbcatData = {
      ...data,
      columns: [
        col('HR', 'EMP_D', 1, 'A', 'NUMBER'), col('HR', 'EMP_D', 2, 'A>B', 'NUMBER'),
        col('HR', 'DEPT_M', 1, 'B>C', 'NUMBER'), col('HR', 'DEPT_M', 2, 'C', 'NUMBER'),
      ],
      cons: [
        { s: 'HR', t: 'EMP_D', k: 'FK1', ty: 'R', c: 'A', pos: 1, rs: 'HR', rt: 'DEPT_M', rc: 'B>C', dr: '' },
        { s: 'HR', t: 'EMP_D', k: 'FK2', ty: 'R', c: 'A>B', pos: 1, rs: 'HR', rt: 'DEPT_M', rc: 'C', dr: '' },
      ],
    };
    const { plan, apply } = planImport({ ...base, data: pairs, tables: ['HR.EMP_D', 'HR.DEPT_M'] });
    expect(plan.counts).toMatchObject({ rels: 2, fkOnly: 0 });
    expect(plan.rels.map((r) => r.k)).toEqual(['FK1', 'FK2']);
    expect(apply.relations.map((r) => r.columns)).toEqual([[{ col: 'A', parentCol: 'B>C' }], [{ col: 'A>B', parentCol: 'C' }]]);
  });
});

describe('[BH-db-catalog-063] 표시 판정 DbcatPerms.import — 역할 없음 숨김 · 담당 밖 흐림 · 사용 중지 · 영역 없음', () => {
  const tmod = { id: 'tmod', name: '모델러', roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'in' } as unknown as Actor;
  const town = { id: 'town', name: '기관', roles: ['owner'], systems: ['ERP'], status: 'active', kind: 'in' } as unknown as Actor;
  const sys = { code: 'ERP', off: false, deleted: false };
  it('역할 없음 → role false · why = 안내', () => {
    expect(importGateOf(town, sys, 1)).toEqual({ role: false, why: DBCAT_IMPORT_WHY.role });
  });
  it('담당 밖 → scope, 사용 중지 → C1 문구, 편집할 영역 없음 → noArea, 다 되면 null', () => {
    expect(importGateOf(tmod, { ...sys, code: 'HRM' }, 1)).toEqual({ role: true, why: DBCAT_IMPORT_WHY.scope });
    expect(importGateOf(tmod, { ...sys, off: true }, 1).why).toContain('사용 중지');
    expect(importGateOf(tmod, sys, 0)).toEqual({ role: true, why: DBCAT_IMPORT_WHY.noArea });
    expect(importGateOf(tmod, sys, 2)).toEqual({ role: true, why: null });
  });
});
