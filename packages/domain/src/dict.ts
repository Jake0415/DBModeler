/**
 * 표준 사전 계약 — 종류 · 출처 · 상태 · 검색 숫자(T-P2-101).
 * 기준: 30-metadata-design §2.1(엔터티 정의) · 23-performance-spike §6-1 #1(검색) · 05-api-contract §1(목록 limit) · 설계 §4.2 dict.
 * 사전은 서버에 하나다(ST-R01) — 사용자 · 프로젝트별 사전 출처 · 연결 값이 없다.
 */

/** 사전 항목 종류 — 상세 경로 `/dictionary/{kind}/{id}`와 검색 `kind` 필터 값. 엔터티 용어는 속성 용어와 따로(ST-R06 — 도메인 없음) */
export const DICT_KINDS = ['word', 'domain', 'term', 'entity-term', 'code'] as const;
export type DictKind = (typeof DICT_KINDS)[number];
export const DICT_KIND_NAME: Record<DictKind, string> = { word: '단어', domain: '도메인', term: '용어', 'entity-term': '엔터티 용어', code: '코드' };

/** 출처 — 공통(행안부 공통표준 판, 읽기 전용) · 기관(등록 · 결재 대상) */
export const DICT_SRC = ['common', 'org'] as const;
export type DictSrc = (typeof DICT_SRC)[number];
export const DICT_SRC_NAME: Record<DictSrc, string> = { common: '공통', org: '기관' };

/** 항목 상태 — 사용 · 폐기(원본 ‘폐기’ 표시 · 목업 ‘미사용’) */
export const DICT_STATUS = ['active', 'retired'] as const;
export type DictStatus = (typeof DICT_STATUS)[number];
export const DICT_STATUS_NAME: Record<DictStatus, string> = { active: '사용', retired: '폐기' };

/** 검색 `kind` 필터 — 전체 또는 종류 하나 */
export type DictSearchKind = 'all' | DictKind;
/** 검색 `src` 필터 — 전체 또는 출처 하나 */
export type DictSearchSrc = 'all' | DictSrc;
/**
 * 검색 `match` — auto(기본) = 2글자 이하 앞부분 · 3글자 이상 부분 일치(목업 dictionary.html isShort),
 * contains = 길이와 상관없이 이름 · 약어 포함 일치(목업 model.html 217 사전 탭, D-085),
 * name = 길이와 상관없이 이름 포함 일치만(목업 model.html 1659 속성 이름 자동완성 · 1660 비슷한 용어, TPG6F24-02)
 */
/* list = 목록 표준 L-2 ‘name’ 갈래(목업 app.js listMatch) — 공통표준 코드 목록(kind=code · src=common)에만, 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어(T-P4-001 · F-1262) */
export const DICT_SEARCH_MATCH = ['auto', 'contains', 'name', 'list'] as const;
export type DictSearchMatch = (typeof DICT_SEARCH_MATCH)[number];

/** 부분 · 앞부분 일치 결과의 총건수 상한 — 여기까지만 센다(23 §6-1: ‘1,000건 이상 — 더 입력하세요’) */
export const SEARCH_COUNT_CAP = 1000;
/** 이 길이(글자) 이하 검색어는 앞부분 일치 — trigram은 3글자 단위라 2글자 이하에 듣지 않는다(23 §2) */
export const SEARCH_PREFIX_MAX_LEN = 2;
/** OFFSET으로 갈 수 있는 끝 — 이 뒤는 키셋(cursor)으로(23 §6-1) */
export const SEARCH_OFFSET_MAX = 10_000;
/** 쪽 크기 기본 · 최대(05 §1 목록 규칙) */
export const SEARCH_LIMIT_DEFAULT = 50;
export const SEARCH_LIMIT_MAX = 200;
/** 검색어 길이 상한(정규화 뒤 글자 수) — 용어명 최대 길이보다 넉넉하게 */
export const SEARCH_QUERY_MAX = 100;
/** 키셋 커서 문자열 길이 상한 — 이보다 길면 깨진 커서로 본다 */
export const SEARCH_CURSOR_MAX = 1024;
/** 여러 단어 검색의 단어 수 상한 — 넘는 단어는 마지막 단어에 붙인다(SQL 조건 수 상한) */
export const SEARCH_WORDS_MAX = 5;

/** 총건수 상한 안내 문구(23 §6-1) */
export const searchCapMessage = (cap = SEARCH_COUNT_CAP): string => `${cap.toLocaleString('en-US')}건 이상 — 더 입력하세요`;

/** 검색 결과 한 줄 — 목록(SC-10)에 보이는 칸 */
export interface DictSearchItem {
  id: string;
  kind: DictKind;
  src: DictSrc;
  status: DictStatus;
  name: string;
  /** 영문약어(도메인은 빈 문자열) */
  abbr: string;
  /** 용어 · 코드: 도메인 이름 / 단어 · 도메인 · 엔터티 용어: null */
  domainName: string | null;
  description: string;
  ver: number;
  /** 공통표준 코드 목록 칸(kind=code · src=common 행에만 — T-P4-001 · F-1262, BH-std-common-004). 다른 행에는 없다 */
  codeValueCount?: number;
  /** 원문이 코드값 일부만 실음(‘원문 일부’ — dict.codes.partial) */
  partial?: boolean;
  /** 소관기관(dict.codes.org_name) — 표기 없으면 null(화면 ‘—’) */
  orgName?: string | null;
  /** 이 코드를 쓰는 용어 수(연결 용어) */
  linkedTermCount?: number;
  /** 호출자가 고르는 중인 공통표준 묶음에 이 코드의 코드값 보완을 담았음(‘보완 담음’) */
  supplemented?: boolean;
}

/* ---------- 공통표준 코드 목록(std-common.html 행정표준코드 탭 — T-P4-001 · F-1262) ---------- */

/** 소관기관 고르기의 ‘(소관기관 표기 없음)’ 값(목업 c.org || '-') */
export const COMMON_CODE_ORG_NONE = '-';
/** 소관기관 질의 값 길이 상한 */
export const COMMON_CODE_ORG_MAX = 100;
/** 원문 칩 — p = 원문 일부(코드값 일부만 실음) · f = 원문 전체. 비우면 전체 */
export const COMMON_CODE_PARTS = ['p', 'f'] as const;
export type CommonCodePart = (typeof COMMON_CODE_PARTS)[number];

/** 목록 머리 집계 — 공통 행정표준코드 전체 기준(검색어 · 소관기관 · 원문 조건과 상관없이 같은 값, BH-std-common-006 ~ 008) */
export interface CommonCodeSummary {
  /** 공통 행정표준코드 수(‘행정표준코드 n종’) */
  codes: number;
  /** 원문 일부 코드 수(원문 칩 ‘원문 일부’ 건수) */
  partial: number;
  /** 원문 전체 코드 수(원문 칩 ‘원문 전체’ 건수) */
  full: number;
  /** 연결 용어 수 합(‘연결 용어 k건’) */
  linkedTerms: number;
  /** 소관기관별 건수 — 기관 이름 가나다 순, 표기 없음(org null)은 맨 끝 */
  orgs: Array<{ org: string | null; count: number }>;
}

/** 결과 줄(BH-std-common-008) — 조건이 없으면 ‘행정표준코드 n종 · 원문 일부 m종 · 연결 용어 k건’, 있으면 ‘{n}종 중 {m}종’ */
export function commonCodeResultLine(s: CommonCodeSummary, shown: number, filtered: boolean): string {
  const n = (v: number) => v.toLocaleString('en-US');
  return filtered ? `${n(s.codes)}종 중 ${n(shown)}종` : `행정표준코드 ${n(s.codes)}종 · 원문 일부 ${n(s.partial)}종 · 연결 용어 ${n(s.linkedTerms)}건`;
}

/** 다른 항목 참조(상세 연관) */
export interface DictItemRef {
  id: string;
  kind: DictKind;
  name: string;
  abbr: string;
}
