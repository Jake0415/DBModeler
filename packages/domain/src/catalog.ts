/**
 * catalog · types · model 계약 타입(T-P2-401) — 시스템 · 업무 영역 · 명명 템플릿 · 모델 버전 상태 · 논리 타입 · 시스템 타입 매핑.
 * 기준: 설계 §3 · §4.2 · §13.1(삭제 30일 보관 칸) · §13.4(최종 승인은 시스템 단위), 목업 system.html · settings.html(시스템 탭) ·
 * assets/app.js 461 ~ 522줄(TYPES0 · RULES0 · typeRulesDefault · physBy). 순수 판정 함수는 @neodb/rules(model-version · type-map · naming).
 * 데이터 상수는 여기에 둔다 — 운영 시드(@neodb/db)가 @neodb/rules에 기대지 않고 같은 값을 쓰게.
 */

import type { WorkState } from './work-state.js';

/** 대상 DBMS — 시스템 등록 때 정하고 바꿀 수 없다(settings.html 165 ~ 180줄). ‘MySQL / MariaDB’는 MySQL로 저장 */
export const DBMS_LIST = ['Oracle', 'Tibero', 'PostgreSQL', 'MySQL'] as const;
export type Dbms = (typeof DBMS_LIST)[number];

/** DBMS별 물리 이름 길이 상한(목업 rules.html 223줄 Oracle 30 · PostgreSQL 63, Tibero = Oracle, MySQL 식별자 64) — 넘으면 경고(막음은 게이트 B) */
export const DBMS_NAME_MAX: Readonly<Record<Dbms, number>> = { Oracle: 30, Tibero: 30, PostgreSQL: 63, MySQL: 64 };

/* ---------- 명명 템플릿 (PH-R03) ---------- */

/** 테이블 · PK · FK · 인덱스 이름 패턴. 자리표시는 %(이름) — NAMING_TOKENS */
export interface NamingTemplate {
  table: string;
  pk: string;
  fk: string;
  index: string;
}
export const NAMING_FIELDS = ['table', 'pk', 'fk', 'index'] as const satisfies readonly (keyof NamingTemplate)[];

/** 쓸 수 있는 자리표시 — EntityStdName 표준 물리명 · ClassSuffix 분류어 접미(예 _M) · AreaAbbr 주제영역 약어 · TableName 만든 테이블 이름 · ChildTable/ParentTable FK 양쪽 · Seq 순번 · Seq2 두 자리 순번(01 · 02 …, 100 이상은 그대로 — 목업 app.js 789 ORD_IX01) */
export const NAMING_TOKENS = ['EntityStdName', 'ClassSuffix', 'AreaAbbr', 'TableName', 'ChildTable', 'ParentTable', 'Seq', 'Seq2'] as const;
export type NamingToken = (typeof NAMING_TOKENS)[number];

/** 기본 템플릿 — 목업 settings.html 104 ~ 105줄(테이블 · PK · FK) + 인덱스(목업에 칸 없음 — 순번 두 자리 %(Seq2), 목업 app.js 789 ORD_IX01). FK 순번은 자리 채움 없음(목업 FK1) */
export const DEFAULT_NAMING_TEMPLATE: Readonly<NamingTemplate> = {
  table: '%(EntityStdName)%(ClassSuffix)',
  pk: '%(TableName)_PK',
  fk: '%(ChildTable)_%(ParentTable)_FK%(Seq)',
  index: '%(TableName)_IX%(Seq2)',
};
/** 기본 템플릿의 id · 판(catalog.naming_templates 시드 행) */
export const DEFAULT_NAMING_TEMPLATE_ID = 'default';
export const DEFAULT_NAMING_TEMPLATE_VER = 1;

/** 산출물에 남길 템플릿 판(§13.7) */
export interface NamingTemplateRef {
  id: string;
  ver: number;
}

/* ---------- 시스템 · 업무 영역 ---------- */

/**
 * 시스템 코드 형식 — 목업 settings.html 328 · 329줄: 영문 대문자로 시작하는 대문자 · 숫자 2 ~ 10자(밑줄 없음).
 * API pattern(catalog 계약 조각) · DB CHECK(systems_code_ck)와 같은 식이다(‘전체’ 같은 담당 시스템 특수값과 겹치지 않음).
 */
export const SYSTEM_CODE_RE = /^[A-Z][A-Z0-9]{1,9}$/;

/** catalog.systems 한 행 — 시스템 하나 = 기관 사전 하나(사전 선택 칸 없음, MD-40 · ST-R02) */
export interface CatalogSystem {
  code: string;
  name: string;
  description: string;
  /** 등록 뒤 변경 불가(DB 트리거가 막는다) */
  dbms: Dbms;
  dbmsVersion: string;
  /** 기본 스키마 */
  schema: string;
  naming: NamingTemplateRef;
  /** 모델 확정 최종 승인(기관 담당자) 사용 — 시스템 단위(§13.4 · MD-40). 결재 정책 읽기는 T-P2-201 */
  finalModel: boolean;
  rev: number;
}

/** catalog.areas 한 행 */
export interface BusinessArea {
  id: string;
  systemCode: string;
  name: string;
  description: string;
  /** 담당(사용자 id) */
  owner: string | null;
  /** 사용 중지(area.manage — W1 밖, 칸만) */
  off: boolean;
  rev: number;
}

/* ---------- 모델 버전 ---------- */

export const MODEL_VERSION_STATES = ['edit', 'review', 'confirmed'] as const;
export type ModelVersionState = (typeof MODEL_VERSION_STATES)[number];

/** 상태 전이 행위 — submit 확정 신청 · reject 반려 · withdraw 회수 · confirm 최종 승인 */
export const MODEL_VERSION_ACTS = ['submit', 'reject', 'withdraw', 'confirm'] as const;
export type ModelVersionAct = (typeof MODEL_VERSION_ACTS)[number];

/** model.model_versions 한 행 — 키 (areaId, ver). 영역을 만들면 같은 트랜잭션에서 ver 1 · edit */
export interface ModelVersion {
  areaId: string;
  ver: number;
  state: ModelVersionState;
  /** 이 버전이 시작한 확정 버전(첫 버전은 null) */
  baseVer: number | null;
  rev: number;
  /** 작성 상태 기록(FB-3 · T-P2-G6F12 — work_* 칸). 기록 없음 = null, 칸을 싣지 않는 옛 응답 = undefined(둘 다 ‘기록 없음’으로 본다) */
  work?: WorkState | null;
}

/* ---------- 논리 타입 · 시스템 매핑 (types 최소) ---------- */

/** 길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수(0 ~ 9) · '' 없음 */
export type TypeArg = 'n' | 'p,s' | 'f' | '';
/** std 표준(대문자 1자) · add 추가 · dbms DBMS 전용(대문자 2 ~ 3자) */
export type TypeKind = 'std' | 'add' | 'dbms';
export type TypeStatus = '사용' | '중지';
/** 범위 — '공통' 또는 시스템 코드(그 시스템 전용) */
export const TYPE_SCOPE_COMMON = '공통';

export interface LogicalType {
  /** 축약명 — 기본 키 */
  ab: string;
  name: string;
  arg: TypeArg;
  kind: TypeKind;
  /** DBMS 전용 타입의 DBMS */
  dbms?: Dbms;
  scope: string;
  status: TypeStatus;
  /** DBMS 전용 · 추가 타입의 DBMS별 물리 타입(기본 규칙에 없을 때 쓴다) */
  phys?: Partial<Record<Dbms, string>>;
  description?: string;
  /** 새 축약명으로 옮겼다(0031) — 그 축약명. 옮긴 타입은 사용 중지이고 다시 쓰지 않는다. 읽을 때는 @neodb/rules logicalTypeOf가 새 타입으로 잇는다 */
  movedTo?: string | undefined;
}

/** 물리 타입 규칙 한 줄 — 길이 범위 [lo, hi](hi null = 끝없음, 길이 없는 타입은 둘 다 null) → 물리 타입 틀(예 VARCHAR2(n)) */
export interface TypeRule {
  lo: number | null;
  hi: number | null;
  t: string;
}
/** 논리 타입 축약명 → 규칙 목록 */
export type TypeMap = Record<string, TypeRule[]>;

/**
 * 모델 문서 속성의 타입 칸(목업 M-8 typeParts — 타입 이름 · 길이 · 소수점 세 칸). T-P2-402(model-doc)가 이어받는다.
 * type = 물리 타입 이름(괄호 없음, 예 NUMBER), len · scale = 없으면 null.
 */
export interface TypeCell {
  type: string;
  len: number | null;
  scale: number | null;
}

/** 기본 논리 타입 — 목업 TYPES0(app.js 464 ~ 473줄)과 같은 값. 운영 시드가 types.logical_types에 넣는다 */
export const DEFAULT_LOGICAL_TYPES: readonly LogicalType[] = [
  { ab: 'C', name: '문자(고정)', arg: 'n', kind: 'std', scope: '공통', status: '사용', description: '길이가 정해진 코드 · 여부 · 번호' },
  { ab: 'V', name: '문자(가변)', arg: 'n', kind: 'std', scope: '공통', status: '사용', description: '이름 · 내용처럼 길이가 바뀌는 글자' },
  { ab: 'N', name: '숫자', arg: 'p,s', kind: 'std', scope: '공통', status: '사용', description: '금액 · 수량 · 일련번호' },
  { ab: 'D', name: '날짜시각(DATE)', arg: '', kind: 'std', scope: '공통', status: '사용', description: '공통표준의 DATE형(예: 연월일시분초D). 연월일 8자리는 C8(연월일C8)' },
  { ab: 'T', name: '일시', arg: 'f', kind: 'std', scope: '공통', status: '사용', description: '날짜와 시각. 길이 = 초 아래 자릿수(0이면 초 단위)' },
  { ab: 'L', name: '대용량 문자', arg: '', kind: 'std', scope: '공통', status: '사용', description: '길이 제한 없이 긴 글' },
  { ab: 'B', name: '이진 대용량', arg: '', kind: 'std', scope: '공통', status: '사용', description: '파일 · 이미지 같은 이진 데이터' },
  { ab: 'XML', name: 'XML 문서', arg: '', kind: 'dbms', dbms: 'Oracle', scope: '공통', status: '사용', phys: { Oracle: 'XMLTYPE' }, description: '연계 전문 원문 보관' },
];

const R = (lo: number | null, hi: number | null, t: string): TypeRule => ({ lo, hi, t });
const ORACLE_RULES: TypeMap = {
  C: [R(1, 2000, 'CHAR(n)')],
  V: [R(1, 4000, 'VARCHAR2(n)'), R(4001, null, 'CLOB')],
  N: [R(1, 38, 'NUMBER(p,s)')],
  D: [R(null, null, 'DATE')],
  T: [R(0, 0, 'DATE'), R(1, 9, 'TIMESTAMP(n)')],
  L: [R(null, null, 'CLOB')],
  B: [R(null, null, 'BLOB')],
};

/** DBMS 기본 규칙 — 목업 RULES0(app.js 476 ~ 480줄, Tibero = Oracle). 운영 시드가 types.default_type_maps에 넣는다 */
export const DEFAULT_TYPE_RULES: Readonly<Record<Dbms, TypeMap>> = {
  Oracle: ORACLE_RULES,
  Tibero: ORACLE_RULES,
  PostgreSQL: {
    C: [R(1, 10485760, 'CHAR(n)')],
    V: [R(1, 10485760, 'VARCHAR(n)')],
    N: [R(1, 1000, 'NUMERIC(p,s)')],
    D: [R(null, null, 'TIMESTAMP(0)')],
    T: [R(0, 6, 'TIMESTAMP(n)')],
    L: [R(null, null, 'TEXT')],
    B: [R(null, null, 'BYTEA')],
  },
  MySQL: {
    C: [R(1, 255, 'CHAR(n)')],
    V: [R(1, 16383, 'VARCHAR(n)'), R(16384, null, 'LONGTEXT')],
    N: [R(1, 65, 'DECIMAL(p,s)')],
    D: [R(null, null, 'DATETIME')],
    T: [R(0, 0, 'DATETIME'), R(1, 6, 'DATETIME(n)')],
    L: [R(null, null, 'LONGTEXT')],
    B: [R(null, null, 'LONGBLOB')],
  },
};
