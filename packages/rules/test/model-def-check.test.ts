import { describe, expect, it } from 'vitest';
import { IMPORT_ISSUE_CODES, IMPORT_NOREL, MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import * as MD from '../src/model-def-check.js';
import { checkModelDef, MODEL_DEF_MOVED_CODES, NOREL, modelDefIssueDef, modelDefIssueMsg, splitType, ynFlag, type SheetRows } from '../src/model-def-check.js';

// T-P2-302 엑셀 정의서 최소 검증 — 목업 import-excel.html fromSheets() · check()(305줄) 이식.
const L = MODEL_DEF_HEADER_SPEC.labels;
const NEW14 = MODEL_DEF_HEADER_SPEC.keys.map((k) => L[k]);
type Row14 = [string, string, string, string, string, string, string?, string?, string?, string?, string?, string?, string?, string?];
const sheet = (name: string, head: string[], rows: Array<Array<string | null>>): SheetRows => ({
  name, rows: [{ n: 1, cells: head }, ...rows.map((cells, i) => ({ n: i + 2, cells }))],
});
const s14 = (rows: Row14[], name = '테이블 설계') => sheet(name, NEW14, rows.map((r) => [...r]));
const codes = (r: ReturnType<typeof checkModelDef>) => r.issues.map((x) => x.code);

const EMP: Row14[] = [
  ['EMP_M', '사원', '사원 기본', 'EMP_NO', '사원번호', 'VARCHAR2', '10', '', 'Y', 'Y', '', '사번'],
  ['EMP_M', '사원', '사원 기본', 'EMP_NM', '사원명', 'VARCHAR2(50)', '', '', '', 'Y'],
  ['EMP_M', '사원', '사원 기본', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', '', '', '', '', 'DEPT_M', 'DEPT_CD'],
  ['DEPT_M', '부서', '', 'DEPT_CD', '부서코드', 'VARCHAR2', '5', '', 'Y', 'Y'],
  ['DEPT_M', '부서', '', 'AMT', '금액', 'NUMBER(12,2)', '', '', '', ''],
];

describe('checkModelDef — 읽기 · 초안', () => {
  it('[RV-R02] 목업 14열 — 테이블 · 컬럼 초안, 타입 · 길이 · 소수점은 따로(t · len · scale), 참조 열은 fkCand', () => {
    const r = checkModelDef([s14(EMP)]);
    expect(r.issues.filter((x) => x.lv === 'err')).toEqual([]);
    expect(r.draft.ver).toBe(1);
    expect(r.draft.tables.map((t) => t.phys)).toEqual(['EMP_M', 'DEPT_M']);
    const emp = r.draft.tables[0]!;
    expect(emp).toMatchObject({ logical: '사원', desc: '사원 기본', at: { sheet: '테이블 설계', row: 2 }, logicalAlts: [], descAlts: [] });
    expect(emp.columns[0]).toEqual({ phys: 'EMP_NO', logical: '사원번호', t: 'VARCHAR2', len: '10', scale: null, pk: true, required: true, defaultValue: null, desc: '사번', fkCand: null, at: { sheet: '테이블 설계', row: 2 } });
    expect(emp.columns[1]).toMatchObject({ t: 'VARCHAR2', len: '50', scale: null, pk: false, required: true });
    expect(emp.columns[2]!.fkCand).toEqual({ table: 'DEPT_M', column: 'DEPT_CD' });
    expect(r.draft.tables[1]!.columns[1]).toMatchObject({ t: 'NUMBER', len: '12', scale: '2' });
    expect(r.sheets).toEqual([expect.objectContaining({ sheet: '테이블 설계', data: true, legacy: false, req: '4/4', missing: [] })]);
  });

  it('[RV-R02] 열 순서가 바뀌어도 머리글 이름으로 연결한다', () => {
    const head = [...NEW14].reverse();
    const r = checkModelDef([sheet('S', head, EMP.map((x) => [...x, ...Array(14 - x.length).fill('')].reverse()))]);
    expect(r.issues.filter((x) => x.lv === 'err')).toEqual([]);
    expect(r.draft.tables[0]!.columns[0]).toMatchObject({ phys: 'EMP_NO', t: 'VARCHAR2', len: '10', pk: true });
  });

  it('[RV-R02] 예전 18열 — 경고 LEGACY_TEMPLATE, 빈 테이블명은 위 테이블에 붙고 NULL 허용 여부 N = 필수', () => {
    const OLD18 = ['테이블 물리명', '테이블 논리명', '테이블 설명', '컬럼 물리명', '컬럼 논리명', '표준용어명', '표준용어 영문약어명', '컬럼 타입', '길이', '소수점 자리수', 'PK', 'NULL 허용 여부', '기본값', '컬럼 설명', '참조 테이블', '참조 컬럼', '원천 테이블', '원천 컬럼'];
    const r = checkModelDef([sheet('예전', OLD18, [
      ['CUST_M', '고객', '', 'CUST_NO', '고객번호', '', '', 'NUMBER', '10', '', 'Y', 'N'],
      ['', '', '', 'CUST_NM', '고객명', '', '', 'VARCHAR2', '50', '', '', 'Y'],
    ])]);
    expect(codes(r)).toEqual(['LEGACY_TEMPLATE']);
    expect(r.draft.tables).toHaveLength(1);
    expect(r.draft.tables[0]!.columns.map((c) => [c.phys, c.required])).toEqual([['CUST_NO', true], ['CUST_NM', false]]);
    expect(r.sheets[0]!.legacy).toBe(true);
  });

  it('[RV-R02] 예전 양식 첫 테이블명이 비면 FIRST_TABLE_NAME_EMPTY, 새 양식에서 비면 TABLE_NAME_NOT_REPEATED(테이블 모름 — tablePhys null, F-026)', () => {
    const OLD = [...NEW14, '표준용어명'];
    const a = checkModelDef([sheet('A', OLD, [['', '', '', 'X', '엑스', 'CHAR', '1']])]);
    expect(codes(a)).toContain('FIRST_TABLE_NAME_EMPTY');
    const b = checkModelDef([s14([...EMP, ['', '', '', 'X', '엑스', 'CHAR', '1']])]);
    const x = b.issues.find((i) => i.code === 'TABLE_NAME_NOT_REPEATED')!;
    expect(x).toMatchObject({ lv: 'err', whole: false, row: 7, col: '테이블 물리명', tablePhys: null, tables: [] });
  });
});

describe('checkModelDef — 막음 · 경고', () => {
  it('[RV-R02][TP2302-R2-01] 읽기가 버린 셀만 있는 시트(valueCells > 0, 남은 칸 없음) = HEADER_MISSING 전체 막음 · 값 0 = 건너뜀', () => {
    const blankHead: SheetRows = { name: 'B', valueCells: 3, rows: [{ n: 2, cells: [] }, { n: 3, cells: [] }] };
    const empty: SheetRows = { name: '빈', valueCells: 0, rows: [] };
    const r = checkModelDef([s14(EMP), blankHead, empty]);
    const miss = r.issues.filter((x) => x.code === 'HEADER_MISSING');
    expect(miss.map((x) => [x.sheet, x.lv, x.whole])).toEqual([
      ['B', 'err', true], ['B', 'err', true], ['B', 'err', true], ['B', 'err', true],
    ]);
    expect(r.sheets.map((x) => x.sheet)).toEqual(['테이블 설계', 'B']);
    // valueCells가 없으면(손으로 만든 시트) 지금처럼 남은 칸으로 판단
    expect(checkModelDef([s14(EMP), { name: 'B', rows: [{ n: 2, cells: [] }] }]).issues.filter((x) => x.code === 'HEADER_MISSING')).toEqual([]);
  });

  it('[RV-R02] 필수 열 없음 = HEADER_MISSING 전체 막음(열마다), 인덱스 시트 = 경고, 건너뛰는 시트는 조용히', () => {
    const r = checkModelDef([
      sheet('ERD', ['그림'], [['x']]),
      sheet('인덱스', ['인덱스명'], [['IX1']]),
      sheet('테이블 설계', ['테이블 물리명', '컬럼 물리명'], [['A', 'B']]),
    ]);
    expect(r.issues.map((x) => [x.code, x.lv, x.whole, x.col])).toEqual([
      ['SHEET_INDEX_SKIPPED', 'warn', false, ''],
      ['HEADER_MISSING', 'err', true, '컬럼 논리명'],
      ['HEADER_MISSING', 'err', true, '컬럼 타입'],
    ]);
    expect(modelDefIssueMsg('HEADER_MISSING', r.issues[1]!.params)).toBe('필수 열 ‘컬럼 논리명’이 없습니다 — 1행 머리글을 양식대로 두세요');
    expect(r.sheets).toEqual([expect.objectContaining({ sheet: '테이블 설계', data: false, req: '2/4', missing: ['column_logical_name', 'data_type'] })]);
  });

  it('[RV-R02] 데이터 행 0 = NO_DATA 전체 막음', () => {
    const r = checkModelDef([sheet('테이블 설계', NEW14, [])]);
    expect(r.issues.map((x) => [x.code, x.whole])).toEqual([['NO_DATA', true]]);
  });

  it('[RV-R02] 필수 칸 빔 = 그 테이블 막음(REQUIRED_CELL_EMPTY — tables)', () => {
    const r = checkModelDef([s14([['T_A', '가', '', 'C1', '', '', '', '', 'Y'], ['T_A', '가', '', '', '이름', 'CHAR', '1']])]);
    const req = r.issues.filter((x) => x.code === 'REQUIRED_CELL_EMPTY');
    expect(req.map((x) => [x.col, x.row, x.tablePhys])).toEqual([['컬럼 논리명', 2, 'T_A'], ['컬럼 타입', 2, 'T_A'], ['컬럼 물리명', 3, 'T_A']]);
    expect(modelDefIssueMsg('REQUIRED_CELL_EMPTY', req[0]!.params)).toBe('컬럼 논리명이 비어 있습니다');
  });

  it('[RV-R02] 파일 안 중복 4종 — 테이블명(다시 나옴) · 엔터티명(논리명) · 컬럼명(물리명) · 속성명(논리명)', () => {
    const r = checkModelDef([s14([
      ['T_A', '같은', '', 'C1', '하나', 'CHAR', '1', '', 'Y'],
      ['T_A', '같은', '', 'C1', '둘', 'CHAR', '1'],
      ['T_A', '같은', '', 'C2', '하나', 'CHAR', '1'],
      ['T_B', '같은', '', 'K', '키', 'CHAR', '1', '', 'Y'],
      ['T_A', '같은', '', 'C3', '셋', 'CHAR', '1'],
    ])]);
    const d = r.issues.filter((x) => x.code.startsWith('DUP_'));
    expect(d.map((x) => x.code).sort()).toEqual(['DUP_ATTR_NAME', 'DUP_COLUMN_NAME', 'DUP_ENTITY_NAME', 'DUP_TABLE_NAME']);
    const tbl = d.find((x) => x.code === 'DUP_TABLE_NAME')!;
    expect(modelDefIssueMsg('DUP_TABLE_NAME', tbl.params)).toBe('테이블명 T_A — 2행 · 6행 중복(물리명 일치)');
    const ent = d.find((x) => x.code === 'DUP_ENTITY_NAME')!;
    expect(ent.tables).toEqual(['T_A', 'T_B']);
    expect(ent.params.why).toBe('논리명 일치 · T_A / T_B');
    expect(d.find((x) => x.code === 'DUP_COLUMN_NAME')!.params.name).toBe('T_A.C1');
    expect(d.find((x) => x.code === 'DUP_ATTR_NAME')!.params.name).toBe('같은.하나');
    expect(d.every((x) => x.lv === 'err' && !x.whole)).toBe(true);
  });

  it('[RV-R02] 대소문자만 다른 테이블명 = CASE_ONLY_DIFF(두 테이블 막음, 조사 포함)', () => {
    const r = checkModelDef([s14([['emp_m', '사원1', '', 'A', '가', 'CHAR', '1', '', 'Y'], ['EMP_M', '사원2', '', 'A', '가', 'CHAR', '1', '', 'Y']])]);
    const c = r.issues.find((x) => x.code === 'CASE_ONLY_DIFF')!;
    expect(c.tables).toEqual(['EMP_M', 'emp_m']);
    expect(modelDefIssueMsg('CASE_ONLY_DIFF', c.params)).toBe('‘EMP_M’과 ‘emp_m’이 대소문자만 다릅니다');
  });

  it('[RV-R02] 경고 — 논리명 · 설명 다름(첫 행 값 채택 + 대안), 길이 숫자 아님 · 길이 없음, Y/빈칸 아님, PK 없음', () => {
    const r = checkModelDef([s14([
      ['T_A', '가', '설명1', 'C1', '하나', 'VARCHAR2', '', '', 'Q', 'Y'],
      ['T_A', '나', '설명2', 'C2', '둘', 'NUMBER', 'x', ''],
      ['T_A', '나', '설명1', 'C3', '셋', 'DATE', '', '', '', 'ㅇ'],
    ])]);
    expect(r.issues.every((x) => x.lv === 'warn')).toBe(true);
    expect(codes(r).sort()).toEqual(['FLAG_NOT_YN', 'FLAG_NOT_YN', 'LENGTH_MISSING', 'LENGTH_NOT_NUMBER', 'NO_PK_TABLE', 'TABLE_DESC_DIFFERS', 'TABLE_LOGICAL_DIFFERS', 'TABLE_LOGICAL_DIFFERS']);
    const ld = r.issues.find((x) => x.code === 'TABLE_LOGICAL_DIFFERS')!;
    expect(modelDefIssueMsg('TABLE_LOGICAL_DIFFERS', ld.params)).toBe('‘T_A’의 논리명이 2행(‘가’)과 다릅니다 — 2행 값으로 가져옵니다');
    const t = r.draft.tables[0]!;
    expect(t.logical).toBe('가');
    expect(t.logicalAlts).toEqual([{ value: '나', at: { sheet: '테이블 설계', row: 3 } }]);
    expect(t.descAlts).toEqual([{ value: '설명2', at: { sheet: '테이블 설계', row: 3 } }]);
    expect(modelDefIssueMsg('LENGTH_MISSING', r.issues.find((x) => x.code === 'LENGTH_MISSING')!.params)).toBe('VARCHAR2에 길이가 없습니다');
    expect(modelDefIssueMsg('FLAG_NOT_YN', r.issues.find((x) => x.code === 'FLAG_NOT_YN')!.params)).toBe('‘Q’ — PK는 Y 또는 빈칸으로 쓰세요(아님으로 읽었습니다)');
    expect(t.columns[1]).toMatchObject({ t: 'NUMBER', len: 'x' });
    expect(modelDefIssueMsg('NO_PK_TABLE', { table: 'T_A' })).toBe('T_A에 PK가 없습니다');
  });

  it('[RV-R02] 시트가 둘이면 행 표기에 시트 이름, 이어 쓰기는 시트를 넘지 않는다', () => {
    const r = checkModelDef([s14([['T_A', '가', '', 'C1', '하나', 'CHAR', '1', '', 'Y']], 'S1'), s14([['T_A', '가', '', 'C2', '둘', 'CHAR', '1']], 'S2')]);
    expect(modelDefIssueMsg('DUP_TABLE_NAME', r.issues.find((x) => x.code === 'DUP_TABLE_NAME')!.params)).toBe('테이블명 T_A — S1 2행 · S2 2행 중복(물리명 일치)');
  });

  it('[RV-R02] 같은 입력 = 같은 결과', () => {
    expect(JSON.stringify(checkModelDef([s14(EMP)]))).toBe(JSON.stringify(checkModelDef([s14(EMP)])));
  });
});

describe('도우미 · 보조 문제 표', () => {
  it('[F-396] 참조 경고 · PK 없음 코드는 domain IMPORT_ISSUE_CODES에 있다(rules 보조 표 없음 · 문구 그대로)', () => {
    expect('MODEL_DEF_EXTRA_ISSUES' in MD).toBe(false);
    expect([...MODEL_DEF_MOVED_CODES]).toEqual(['NO_PK_TABLE', 'REF_PAIR_INCOMPLETE', 'REF_TABLE_NOT_FOUND', 'REF_COLUMN_NOT_FOUND', 'REF_NOT_PK', 'REF_TYPE_MISMATCH', 'REF_TYPE_UNKNOWN', 'REF_PARTIAL_PK', 'REF_OTHER_UNAVAILABLE', 'REF_OTHER_NOT_TAKEN']);
    for (const c of MODEL_DEF_MOVED_CODES) {
      expect(Object.hasOwn(IMPORT_ISSUE_CODES, c), c).toBe(true);
      expect(modelDefIssueDef(c)).toBe((IMPORT_ISSUE_CODES as Record<string, unknown>)[c]);
      expect(modelDefIssueDef(c).lv).toBe('warn');
    }
    expect(NOREL).toBe(IMPORT_NOREL);
  });
  it('[RV-R02] splitType · ynFlag', () => {
    expect(splitType('NUMBER(5,2)', '', '')).toEqual({ t: 'NUMBER', len: '5', scale: '2', bad: false });
    expect(splitType('NUMBER(5,2)', '7', '')).toEqual({ t: 'NUMBER', len: '7', scale: '2', bad: false });
    expect(splitType('VARCHAR2', 'ab', '')).toMatchObject({ len: 'ab', bad: true });
    expect(ynFlag('예')).toEqual([true, false]);
    expect(ynFlag('N')).toEqual([false, false]);
    expect(ynFlag('?')).toEqual([false, true]);
  });
});
