import { describe, expect, it } from 'vitest';
import { DBMS_LIST, DEFAULT_LOGICAL_TYPES, DEFAULT_TYPE_RULES, type LogicalType } from '@neodb/domain';
import { defaultTypeMap, defaultTypeRules, dbmsKey, physType, typeRulesError } from '@neodb/rules';

// T-P2-401 최소 타입 규칙 · 시스템 매핑 — 목업 assets/app.js 464 ~ 522줄(TYPES0 · RULES0 · typeRulesDefault · typeMapDefault · physBy · physOfDbms)과 같은 결과
const T = (ab: string): LogicalType => {
  const t = DEFAULT_LOGICAL_TYPES.find((x) => x.ab === ab);
  if (!t) throw new Error(ab);
  return t;
};

describe('기본 논리 타입 · DBMS 기본 규칙 — 목업 TYPES0 · RULES0', () => {
  it('[ST-R02] 논리 타입 8개(C V N D T L B XML) · 인자 · 범위가 목업과 같다', () => {
    expect(DEFAULT_LOGICAL_TYPES.map((t) => `${t.ab}:${t.arg}:${t.kind}:${t.scope}:${t.status}`)).toEqual([
      'C:n:std:공통:사용', 'V:n:std:공통:사용', 'N:p,s:std:공통:사용', 'D::std:공통:사용',
      'T:f:std:공통:사용', 'L::std:공통:사용', 'B::std:공통:사용', 'XML::dbms:공통:사용',
    ]);
    expect(T('XML').dbms).toBe('Oracle');
    expect(DBMS_LIST).toEqual(['Oracle', 'Tibero', 'PostgreSQL', 'MySQL']);
    expect(DEFAULT_TYPE_RULES.Tibero).toEqual(DEFAULT_TYPE_RULES.Oracle);
    expect(DEFAULT_TYPE_RULES.Oracle.V).toEqual([{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }]);
    expect(DEFAULT_TYPE_RULES.MySQL.T).toEqual([{ lo: 0, hi: 0, t: 'DATETIME' }, { lo: 1, hi: 6, t: 'DATETIME(n)' }]);
  });

  it('[ST-R02] typeMapDefault — DBMS 전용 타입은 그 DBMS(Tibero는 Oracle 물리 타입)에만', () => {
    expect(Object.keys(defaultTypeMap('Oracle', DEFAULT_LOGICAL_TYPES))).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B', 'XML']);
    expect(Object.keys(defaultTypeMap('PostgreSQL', DEFAULT_LOGICAL_TYPES))).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B']);
    expect(defaultTypeMap('Oracle', DEFAULT_LOGICAL_TYPES).XML).toEqual([{ lo: null, hi: null, t: 'XMLTYPE' }]);
    expect(defaultTypeRules('Tibero', T('XML'))).toEqual([{ lo: null, hi: null, t: 'XMLTYPE' }]);
    expect(defaultTypeRules('MySQL', T('XML'))).toEqual([]);
    expect(dbmsKey('MySQL / MariaDB')).toBe('MySQL');
    expect(dbmsKey('MariaDB')).toBe('MySQL');
    expect(dbmsKey('Tibero 7')).toBe('Tibero');
    expect(dbmsKey(undefined)).toBe('Oracle');
  });
});

describe('physType — 목업 physOfDbms · physOf 대조', () => {
  // [DBMS, 논리, 길이, 소수점, 기대 type, 기대 warn] — 목업 physBy 결과
  const cases: Array<[string, string, number | string | null, number | string | null, string | null, string]> = [
    ['Oracle', 'V', 100, null, 'VARCHAR2(100)', ''],
    ['Oracle', 'V', 5000, null, 'CLOB', ''],
    ['Oracle', 'C', 8, null, 'CHAR(8)', ''],
    ['Oracle', 'N', 15, 2, 'NUMBER(15,2)', ''],
    ['Oracle', 'N', 10, null, 'NUMBER(10)', ''],
    ['Oracle', 'N', 40, 0, 'NUMBER(38,0)', 'DBMS 상한 38(으)로 줄임'],
    ['Oracle', 'D', null, null, 'DATE', ''],
    ['Oracle', 'T', null, null, 'DATE', ''],
    ['Oracle', 'T', 3, null, 'TIMESTAMP(3)', ''],
    ['Oracle', 'L', null, null, 'CLOB', ''],
    ['Tibero', 'V', 20, null, 'VARCHAR2(20)', ''],
    ['Tibero', 'XML', null, null, 'XMLTYPE', ''],
    ['PostgreSQL', 'V', 100, null, 'VARCHAR(100)', ''],
    ['PostgreSQL', 'N', 15, 2, 'NUMERIC(15,2)', ''],
    ['PostgreSQL', 'D', null, null, 'TIMESTAMP(0)', ''],
    ['PostgreSQL', 'T', 0, null, 'TIMESTAMP(0)', ''],
    ['PostgreSQL', 'T', 9, null, 'TIMESTAMP(6)', 'DBMS 상한 6(으)로 줄임'],
    ['PostgreSQL', 'B', null, null, 'BYTEA', ''],
    ['MySQL', 'V', 20000, null, 'LONGTEXT', ''],
    ['MySQL', 'C', 300, null, 'CHAR(255)', 'DBMS 상한 255(으)로 줄임'],
    ['MySQL', 'T', '', null, 'DATETIME', ''],
    ['MySQL', 'N', '', '', 'DECIMAL', '길이 없음'],
    ['Oracle', 'V', null, null, 'VARCHAR2', '길이 없음'],
    ['Oracle', 'C', 0, null, 'CHAR(0)', '범위 밖(0)'],
  ];
  for (const [dbms, ab, len, sc, type, warn] of cases) {
    it(`[ST-R02] ${dbms} ${ab}(${len ?? ''}${sc != null && sc !== '' ? ',' + sc : ''}) → ${type}${warn ? ' · ' + warn : ''}`, () => {
      const r = physType(T(ab), len, sc, dbms);
      expect(r.type).toBe(type);
      expect(r.warn).toBe(warn);
    });
  }

  it('[ST-R02] 매핑 없음 이유 — 그 DBMS에 규칙이 없으면 type null · NO_MAP (게이트 A 미매핑 판정)', () => {
    expect(physType(T('XML'), null, null, 'PostgreSQL')).toEqual({ type: null, warn: '매핑 없음', reason: 'NO_MAP' });
    expect(physType(T('XML'), null, null, 'MySQL').reason).toBe('NO_MAP');
    expect(physType(T('V'), null, null, 'Oracle').reason).toBe('NO_LENGTH');
    expect(physType(T('C'), 300, null, 'MySQL').reason).toBe('CLAMPED');
    expect(physType(T('C'), 0, null, 'Oracle').reason).toBe('OUT_OF_RANGE');
    expect(physType(T('V'), 10, null, 'Oracle').reason).toBeNull();
  });

  it('[ST-R02] 시스템 매핑(physOf) — 저장된 규칙이 이기고 · 없는 칸은 기본 · 맞지 않는 타입(중지 · 다른 DBMS 전용 · 다른 시스템 전용)은 매핑 없음', () => {
    const map = { code: 'ERP', rules: { V: [{ lo: 1, hi: 2000, t: 'NVARCHAR2(n)' }] } };
    expect(physType(T('V'), 30, null, 'Oracle', map).type).toBe('NVARCHAR2(30)');
    expect(physType(T('V'), 3000, null, 'Oracle', map)).toEqual({ type: 'NVARCHAR2(2000)', warn: 'DBMS 상한 2000(으)로 줄임', reason: 'CLAMPED' });
    expect(physType(T('C'), 2, null, 'Oracle', map).type).toBe('CHAR(2)');
    expect(physType(T('XML'), null, null, 'PostgreSQL', { code: 'X', rules: { XML: [{ lo: null, hi: null, t: 'XML' }] } }).reason).toBe('NO_MAP');
    const stopped: LogicalType = { ...T('L'), status: '중지' };
    expect(physType(stopped, null, null, 'Oracle', map).reason).toBe('NO_MAP');
    expect(physType(stopped, null, null, 'Oracle').type).toBe('CLOB'); // 기본 규칙 조회(physOfDbms)는 상태를 보지 않는다
    const own: LogicalType = { ab: 'GEO', name: '좌표', arg: '', kind: 'add', scope: 'RQMS', status: '사용' };
    expect(physType(own, null, null, 'Oracle', { code: 'ERP', rules: { GEO: [{ lo: null, hi: null, t: 'SDO_GEOMETRY' }] } }).reason).toBe('NO_MAP');
    expect(physType(own, null, null, 'Oracle', { code: 'RQMS', rules: { GEO: [{ lo: null, hi: null, t: 'SDO_GEOMETRY' }] } }).type).toBe('SDO_GEOMETRY');
    expect(physType(own, null, null, 'Oracle', { code: 'RQMS', rules: {} }).reason).toBe('NO_MAP');
  });
});

describe('typeRulesError — 목업 typeRulesErr(타입 매핑 저장 검사)', () => {
  it('[ST-R02] 형식 · 범위 겹침 · 빈 구간 · 길이 없는 타입 규칙 수를 거부한다', () => {
    expect(typeRulesError([], T('V'))).toBe('');
    expect(typeRulesError(DEFAULT_TYPE_RULES.Oracle.V, T('V'))).toBe('');
    expect(typeRulesError([{ lo: 1, hi: 10, t: '' }], T('V'))).toBe('물리 타입을 입력하세요');
    expect(typeRulesError([{ lo: 1, hi: 10, t: '가나' }], T('V'))).toBe('형식: 영문 타입 + (n) · (p,s) — 예: VARCHAR2(n)');
    expect(typeRulesError([{ lo: null, hi: null, t: 'CLOB(n)' }], T('L'))).toBe('이 논리 타입은 길이를 쓰지 않습니다 — 괄호를 빼세요');
    expect(typeRulesError([{ lo: null, hi: null, t: 'CLOB' }, { lo: null, hi: null, t: 'TEXT' }], T('L'))).toBe('길이가 없는 타입은 규칙을 하나만 둡니다');
    expect(typeRulesError([{ lo: -1, hi: 10, t: 'CHAR(n)' }], T('C'))).toBe('1번째 범위: 시작 값을 0 이상 정수로 입력하세요');
    expect(typeRulesError([{ lo: 5, hi: 2, t: 'CHAR(n)' }], T('C'))).toBe('1번째 범위: 끝 값은 시작 값 이상 정수(비우면 끝없음)');
    expect(typeRulesError([{ lo: 1, hi: null, t: 'CHAR(n)' }, { lo: 5, hi: 9, t: 'CLOB' }], T('C'))).toBe('1번째 범위가 끝없음이라 뒤 범위와 겹칩니다');
    expect(typeRulesError([{ lo: 1, hi: 10, t: 'CHAR(n)' }, { lo: 5, hi: 20, t: 'CLOB' }], T('C'))).toBe('1~2번째 범위가 겹칩니다(10 · 5)');
    expect(typeRulesError([{ lo: 1, hi: 10, t: 'CHAR(n)' }, { lo: 15, hi: 20, t: 'CLOB' }], T('C'))).toBe('11~14 구간에 규칙이 없습니다');
  });
});
