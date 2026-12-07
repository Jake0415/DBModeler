import { describe, expect, it } from 'vitest';
import { MODEL_DEF_HEADER_SPEC } from '@neodb/domain';
import { mapHeaders, normalizeHeader, pickRow, type HeaderSpec } from '../src/header-map.js';

// T-P2-301 공용 헤더 매핑 — 엑셀 정의서(목업 import-excel.html 236 ~ 245줄: 이름으로 연결, 위치 아님)와
// 사전 엑셀 일괄(excel-import.html 432 ~ 451줄 ‘열 매핑 확인’ — 필수 n/m 연결 · (가져오지 않음))이 같은 모듈을 쓴다.
const SPEC = MODEL_DEF_HEADER_SPEC;
const L = SPEC.labels;
const NEW14 = SPEC.keys.map((k) => L[k]);
// 예전 18열 양식(26 §1) — NULL 허용 여부(뜻 반대) · 표준용어 · 영문약어 · 원천 열
const OLD18 = [
  '테이블 물리명', '테이블 논리명', '테이블 설명', '컬럼 물리명', '컬럼 논리명', '표준용어명', '표준용어 영문약어명', '컬럼 타입', '길이', '소수점 자리수',
  'PK', 'NULL 허용 여부', '기본값', '컬럼 설명', '참조 테이블', '참조 컬럼', '원천 테이블', '원천 컬럼',
];

describe('mapHeaders — 엑셀 정의서', () => {
  it('[ARCH-13.7] 목업 14열 양식 — 모두 자동 연결, 필수 4/4, 예전 양식 아님', () => {
    const m = mapHeaders(NEW14, SPEC);
    expect(m.columns.map((c) => c.key)).toEqual([...SPEC.keys]);
    expect(m.columns.every((c) => c.status === 'auto')).toBe(true);
    expect(m.columns[5]).toEqual({ index: 5, header: '컬럼 타입', key: 'data_type', status: 'auto' });
    expect(m.missing).toEqual([]);
    expect(m.req).toBe('4/4');
    expect(m.legacy).toBe(false);
  });

  it('[ARCH-13.7] 예전 18열 양식 — legacy 표시, NULL 허용 여부는 nullable(뒤집어 필수로) · 표준용어 · 원천 열도 연결', () => {
    const m = mapHeaders(OLD18, SPEC);
    expect(m.legacy).toBe(true);
    expect(m.missing).toEqual([]);
    expect(m.columns[11]).toEqual({ index: 11, header: 'NULL 허용 여부', key: 'nullable', status: 'auto' });
    expect(m.columns.find((c) => c.header === '원천 컬럼')?.key).toBe('src_col');
    expect(m.inverted).toEqual([{ from: 'nullable', to: 'required' }]);
    const row = pickRow(['EMP_M', '사원', '', 'EMP_NO', '사원번호', '사원번호', 'EMP_NO', 'VARCHAR2', '10', '', 'Y', 'N', '', '', '', '', 'X', 'Y'], m);
    expect(row.required).toBe('Y');
    expect(pickRow(['EMP_M', '', '', 'NM', '이름', '', '', 'VARCHAR2', '50', '', '', 'Y', '', '', '', '', '', ''], m).required).toBe('');
  });

  it('[ARCH-13.7] 열 순서가 바뀌어도 이름으로 연결한다(위치 아님)', () => {
    const shuffled = [L.data_type, L.column_name, L.table_name, L.column_logical_name, L.length];
    const m = mapHeaders(shuffled, SPEC);
    expect(m.columns.map((c) => c.key)).toEqual(['data_type', 'column_name', 'table_name', 'column_logical_name', 'length']);
    expect(m.req).toBe('4/4');
    expect(pickRow(['NUMBER', 'AMT', 'PAY_T', '금액', '18'], m)).toEqual({ data_type: 'NUMBER', column_name: 'AMT', table_name: 'PAY_T', column_logical_name: '금액', length: '18' });
  });

  it('[ARCH-13.7] 필수 열이 없으면 missing에 키 — 화면은 파일 오류(HEADER_MISSING)', () => {
    const m = mapHeaders([L.table_name, L.column_name, '비고'], SPEC);
    expect(m.missing).toEqual(['column_logical_name', 'data_type']);
    expect(m.req).toBe('2/4');
    expect(m.columns[2]).toEqual({ index: 2, header: '비고', key: null, status: 'ignored' });
  });

  it('[ARCH-13.7] 같은 키에 두 열이면 앞 열을 쓰고 뒤 열은 duplicate', () => {
    const m = mapHeaders([L.table_name, L.column_name, '컬럼 물리명', L.column_logical_name, L.data_type], SPEC);
    expect(m.columns[1]?.status).toBe('auto');
    expect(m.columns[2]).toEqual({ index: 2, header: '컬럼 물리명', key: 'column_name', status: 'duplicate' });
    expect(pickRow(['T', 'FIRST', 'SECOND', '논리', 'CHAR'], m).column_name).toBe('FIRST');
    // NOT NULL과 필수가 함께 있으면 뒤 열이 duplicate
    const n = mapHeaders([L.required, 'NOT NULL'], SPEC);
    expect(n.columns.map((c) => c.status)).toEqual(['auto', 'duplicate']);
  });

  it('[ARCH-13.7] 비교 — 앞뒤 공백 · NFC · 라틴 대소문자 무시(NOT NULL · not null · Not Null)', () => {
    const nfd = '컬럼 타입'.normalize('NFD');
    expect(normalizeHeader(`  ${nfd} `)).toBe('컬럼 타입');
    const m = mapHeaders([' 테이블 물리명 ', 'COLUMN_NAME', nfd, '컬럼 논리명', 'Not Null', 'pk'], SPEC);
    expect(m.columns.map((c) => c.key)).toEqual(['table_name', 'column_name', 'data_type', 'column_logical_name', 'required', 'pk_yn']);
    expect(m.columns[0]?.header).toBe(' 테이블 물리명 '); // 원래 머리글은 그대로 보인다
    expect(m.missing).toEqual([]);
  });

  it('[ARCH-13.7] 빈 머리글 · null 칸은 ignored', () => {
    const m = mapHeaders(['', L.table_name, '   '], SPEC);
    expect(m.columns.map((c) => c.status)).toEqual(['ignored', 'auto', 'ignored']);
  });

  it('[ARCH-13.7] nullable과 필수가 함께 있으면 필수 열을 쓴다(뒤집지 않음)', () => {
    const m = mapHeaders([L.required, 'NULL 허용 여부'], SPEC);
    expect(m.inverted).toEqual([]);
    expect(pickRow(['', 'N'], m)).toEqual({ required: '', nullable: 'N' });
  });
});

describe('mapHeaders — overrides(사전 일괄 ‘열 매핑 확인’ 선택 칸)', () => {
  const DICT: HeaderSpec = {
    keys: ['name', 'abbr', 'dom', 'desc'],
    labels: { name: '용어명', abbr: '영문약어명', dom: '도메인명', desc: '설명' },
    required: ['name', 'dom'],
    aliases: { 용어명: 'name', 영문약어명: 'abbr', 도메인명: 'dom', 표준도메인: 'dom', 설명: 'desc', 용어설명: 'desc' },
    legacyKeys: [],
    inverted: {},
  };

  it('[ARCH-13.7] 자동 연결 + 선택으로 바꾸기(override) · (가져오지 않음)=ignored · 필수 n/m', () => {
    const heads = ['용어명', '표준도메인', '용어설명', '담당자'];
    expect(mapHeaders(heads, DICT).req).toBe('2/2');
    const m = mapHeaders(heads, DICT, { 2: null, 3: 'desc' });
    expect(m.columns.map((c) => [c.key, c.status])).toEqual([['name', 'auto'], ['dom', 'auto'], [null, 'ignored'], ['desc', 'override']]);
    expect(pickRow(['산출물제출일자', '연월일C8', '무시', '담당'], m)).toEqual({ name: '산출물제출일자', dom: '연월일C8', desc: '담당' });
    const off = mapHeaders(heads, DICT, { 1: null });
    expect(off.missing).toEqual(['dom']);
    expect(off.req).toBe('1/2');
  });

  it('[ARCH-13.7] override가 이미 자동 연결된 키를 고르면 그 열이 앞서고 원래 열이 duplicate', () => {
    const m = mapHeaders(['용어명', '이름'], DICT, { 1: 'name' });
    expect(m.columns.map((c) => c.status)).toEqual(['duplicate', 'override']);
    expect(pickRow(['A', 'B'], m)).toEqual({ name: 'B' });
  });

  it('[ARCH-13.7] 명세에 없는 키 · 범위 밖 열 번호로 바꾸면 오류', () => {
    expect(() => mapHeaders(['용어명'], DICT, { 0: 'nope' })).toThrow(/명세에 없는 키/);
    expect(() => mapHeaders(['용어명'], DICT, { 3: 'name' })).toThrow(/열 번호/);
  });
});

describe('pickRow', () => {
  it('[ARCH-13.7] 값은 앞뒤 공백을 떼고 문자열로 · 빈 칸 · 짧은 행은 빈 문자열', () => {
    const m = mapHeaders([L.table_name, L.length, L.scale], SPEC);
    expect(pickRow([' EMP ', 10, null], m)).toEqual({ table_name: 'EMP', length: '10', scale: '' });
    expect(pickRow(['EMP'], m)).toEqual({ table_name: 'EMP', length: '', scale: '' });
  });
});
