/**
 * 공통표준 새 판 올리기 계약(T-P3-601 · SC-18 · FB-6 — 목업 std-common.html ‘새 판 반영’ · ‘적재 이력’).
 * 올리기(worker가 읽고 비교) → 충돌 검토 · 고르기 → 공통표준 신청(결재 문서 key = COMMON_DOC_KEY) → 최종 승인 뒤 worker가 반영.
 * 저장 = packages/db schema-common.ts, 판정 = @neodb/rules common-edition.ts. 조각 = common-editions.openapi.json.
 */
import type { DictCodeValueIn } from './dict-code.js';
import type { HeaderSpec } from './intake.js';

/** 묶음 상태 — 엑셀 일괄(DICT_BATCH_STATUSES)과 같은 뜻: 읽는 중 → 비교 끝(임시 저장) → 신청함. 실패 · 취소 */
export const COMMON_BATCH_STATUSES = ['reading', 'ready', 'failed', 'submitted', 'discarded'] as const;
export type CommonBatchStatus = (typeof COMMON_BATCH_STATUSES)[number];

/**
 * 반영 작업 상태 — none: 아직 · queued: 최종 승인이 끝나 worker를 기다림 · running · failed(문서는 그 결재 단계에 그대로 — 다시 승인하거나 반려) · done.
 * queued · running인 동안 그 문서의 승인 · 반려 · 항목 반려 · 회수 · 실행 취소는 409 CONFLICT_STATE(detail.reason applying).
 */
export const COMMON_APPLY_STATES = ['none', 'queued', 'running', 'failed', 'done'] as const;
export type CommonApplyState = (typeof COMMON_APPLY_STATES)[number];

/** 공통표준 신청 문서의 업무 키 — documents_key_open_uq가 진행 중 공통표준 신청을 하나로 막는다. 바구니 이름(dict:<바구니>)과 겹치지 않는 꼴 */
export const COMMON_DOC_KEY = 'common:edition';

export const COMMON_KINDS = ['word', 'domain', 'term', 'code'] as const;
export type CommonKind = (typeof COMMON_KINDS)[number];
export const COMMON_KIND_NAME: Readonly<Record<CommonKind, string>> = { word: '단어', domain: '도메인', term: '용어', code: '코드' };
/** 구분 — 추가 · 변경(다시 사용 포함) · 폐기(지우지 않고 사용 중지) */
export const COMMON_CHANGES = ['add', 'change', 'retire'] as const;
export type CommonChange = (typeof COMMON_CHANGES)[number];
export const COMMON_CHANGE_NAME: Readonly<Record<CommonChange, string>> = { add: '신규', change: '변경', retire: '폐기' };

/** 충돌 검토(BH-std-common-054) — 막음은 이번 신청에서 빠진다 */
export const COMMON_ISSUES = {
  same_name: { mark: '①', level: 'block', label: '같은 이름의 기관 항목이 약어 · 도메인 · 값을 다르게 씀' },
  same_abbr: { mark: '②', level: 'block', label: '같은 약어를 기관 항목이 이미 씀' },
  same_words: { mark: '③', level: 'warn', label: '같은 단어 조합의 기관 용어' },
  retired_used: { mark: '④', level: 'warn', label: '폐기 항목을 쓰는 곳이 있음' },
  domain_used: { mark: '⑤', level: 'warn', label: '이 도메인을 쓰는 기관 용어의 규격이 함께 바뀜' },
} as const satisfies Record<string, { mark: string; level: 'block' | 'warn'; label: string }>;
export type CommonIssueCode = keyof typeof COMMON_ISSUES;

export const COMMON_LIMITS = {
  fileBytes: 20_971_520, rows: 100_000, unzipBytes: 104_857_600, rowsPage: { default: 200, max: 1000 },
  /** 저장 · 응답에 싣는 충돌 상대 수(n은 전부 센다) */
  issueItems: 5, why: 1000, supplementValues: 2000, editionName: 20, pickKeys: 1000, draftDays: 30,
} as const;

/** 판 표기 — ‘2026.05’. 글자 순서가 곧 판 순서다 */
export const COMMON_VER_RE = /^\d{4}\.(0[1-9]|1[0-2])$/;
/** 올리기 번호(화면 · 감사) */
export const COMMON_BATCH_NO_RE = /^CE-\d{4}-\d{4,}$/;
export const commonBatchNo = (year: number, seq: number): string => `CE-${year}-${String(seq).padStart(4, '0')}`;

/** 공통 항목 ID 접두어(시드와 같다 — W-C0001 · D-C001 · T-C00001 · C-S001). 새 번호 = 사전 + 영구 삭제 로그의 가장 큰 번호 + 1 */
export const COMMON_ID: Readonly<Record<CommonKind, { prefix: string; width: number }>> = {
  word: { prefix: 'W-C', width: 4 }, domain: { prefix: 'D-C', width: 3 }, term: { prefix: 'T-C', width: 5 }, code: { prefix: 'C-S', width: 3 },
};

/** 8차(2025.11) */
export const commonEditionLabel = (e: { round: number; ver: string }): string => `${e.round}차(${e.ver})`;
/** 신청 문서 제목 */
export const commonDocTitle = (e: { round: number; ver: string }, n: number): string => `공통표준 ${commonEditionLabel(e)} 반영 — ${n}건`;

/** 코드값(code의 values)만 목록 객체 — ‘값 : 이름’ 줄 글도 받는다(rules가 같은 것으로 견준다) */
export type CommonValue = string | number | boolean | null | readonly string[] | readonly CommonCodeValueIn[];
/** 파일에서 읽은 코드값 — 상위 값 · 유효기간은 null = 없음으로 바꿈, 칸 생략 = 원본에 없어 견주지 않음 */
export type CommonCodeValueIn = Omit<DictCodeValueIn, 'parentValue'> & Partial<Pick<DictCodeValueIn, 'parentValue'>>;
export type CommonValues = Readonly<Record<string, CommonValue>>;
/** 파일에서 읽은 항목. values = 파일에 있는 칸만(COMMON_VALUE_KEYS) — 없는 칸은 견주지 않는다 */
export interface CommonFileItem { kind: CommonKind; name: string; abbr: string; /** 제정차수에 ‘(폐기)’ */ retired: boolean; values: CommonValues }
/** 지금 사전 항목(공통 · 기관 모두 이 모양) */
export interface CommonCurrentItem extends CommonFileItem { id: string; ver: number }

/** 견주는 칸 — 용어의 domain · 코드의 domain은 도메인 이름. 코드값은 code_values(rules commonCodeValues)로 따로 견준다 */
export const COMMON_VALUE_KEYS: Readonly<Record<CommonKind, readonly string[]>> = {
  word: ['eng', 'description', 'isFormat', 'domainClass', 'synonyms', 'forbidden', 'enactRound'],
  domain: ['group', 'domainClass', 'description', 'dataType', 'length', 'scale', 'storeFmt', 'showFmt', 'unit', 'allowed', 'enactRound'],
  term: ['description', 'domain', 'allowed', 'storeFmt', 'showFmt', 'code', 'synonyms', 'enactRound'],
  code: ['domain', 'orgName', 'enactRound', 'allowedRaw', 'values'],
};

export interface CommonDiffRow {
  /** 묶음 안 열쇠 — add:<종류>:<이름>:<약어> · change:<id> · retire:<id> */
  key: string;
  change: CommonChange;
  kind: CommonKind;
  name: string;
  abbr: string;
  itemId: string | null;
  itemVer: number | null;
  /** 폐기 표시가 아니라 파일에 아예 없음 — 기본으로 고르지 않는다 */
  missing: boolean;
  /** 바뀐 칸(변경만). status = 다시 사용 */
  fields: Record<string, { before: CommonValue; after: CommonValue }>;
  /** 새 판의 값(폐기 · missing이면 빈 객체) */
  values: CommonValues;
}
export interface CommonIssueItem { id: string; name: string; abbr: string; domain: string | null }
/** n = 걸린 기관 항목 수 · uses = 모델에서 쓰는 곳(retired_used만 — 저장하지 않고 보는 사람의 범위로 rules commonSeen이 더한다) · items = 앞 몇 건 */
export interface CommonIssue { code: CommonIssueCode; level: 'block' | 'warn'; n: number; uses?: number; items: CommonIssueItem[] }

export interface CommonCounts {
  add: number; change: number; retire: number; word: number; domain: number; term: number; code: number;
  newWord: number; newDomain: number; newTerm: number;
  /** 막힌 행 · 경고만 있는 행 · 값까지 같은 기관 항목이 있어 뺀 신규 */
  block: number; warn: number; satisfied: number;
}
export const emptyCommonCounts = (): CommonCounts => ({ add: 0, change: 0, retire: 0, word: 0, domain: 0, term: 0, code: 0, newWord: 0, newDomain: 0, newTerm: 0, block: 0, warn: 0, satisfied: 0 });

/** 409 CONFLICT_STATE detail.reason — 올리기 · 고르기 · 신청을 할 수 없는 이유. role은 403(화면이 같은 함수를 쓰려고 함께 둔다) */
export const COMMON_DENY = ['role', 'done', 'open', 'round', 'empty', 'blocked'] as const;
export type CommonDeny = (typeof COMMON_DENY)[number];

/* ---------- 원본 머리글 ---------- */

/** 시트 — 이름에 이 글자가 들어 있으면 그 시트(도메인은 ‘도메인’ · 용어는 ‘용어’ · 단어는 ‘단어’). 셋 다 있어야 한다 */
export const COMMON_SHEETS = ['word', 'domain', 'term'] as const;
export type CommonSheet = (typeof COMMON_SHEETS)[number];

const spec = (labels: Record<string, string>, required: string[], aliases: Record<string, string>): HeaderSpec => ({ keys: Object.keys(labels), labels, required, aliases, legacyKeys: [], inverted: {} });
/** 원본 머리글(행정안전부 공공데이터 공통표준 — 열 순서와 상관없이 이름으로 잇는다, rules mapHeaders) */
export const COMMON_HEADER_SPECS: Readonly<Record<CommonSheet, HeaderSpec>> = {
  word: spec(
    { enactRound: '제정차수', name: '공통표준단어명', abbr: '공통표준단어영문약어명', eng: '공통표준단어 영문명', description: '공통표준단어 설명', isFormat: '형식단어 여부', domainClass: '공통표준도메인분류명', synonyms: '이음동의어 목록', forbidden: '금칙어 목록' },
    ['enactRound', 'name', 'abbr'], { 단어명: 'name', 영문약어명: 'abbr', 영문명: 'eng', 설명: 'description', 도메인분류명: 'domainClass', 이음동의어: 'synonyms', 금칙어: 'forbidden' },
  ),
  domain: spec(
    { enactRound: '제정차수', group: '공통표준도메인그룹명', domainClass: '공통표준도메인분류명', name: '공통표준도메인명', description: '공통표준도메인설명', dataType: '데이터타입', length: '데이터길이', scale: '데이터소수점길이', storeFmt: '저장 형식', showFmt: '표현 형식', unit: '단위', allowed: '허용값' },
    ['enactRound', 'group', 'domainClass', 'name', 'dataType'], { 도메인그룹명: 'group', 도메인분류명: 'domainClass', 도메인명: 'name', 설명: 'description', 길이: 'length', 소수점길이: 'scale' },
  ),
  term: spec(
    { enactRound: '제정차수', name: '공통표준용어명', description: '공통표준용어설명', abbr: '공통표준용어영문약어명', domain: '공통표준도메인명', allowed: '허용값', storeFmt: '저장 형식', showFmt: '표현 형식', code: '행정표준코드명', orgName: '소관기관명', synonyms: '용어 이음동의어 목록' },
    ['enactRound', 'name', 'abbr', 'domain', 'code', 'allowed'], { 용어명: 'name', 설명: 'description', 영문약어명: 'abbr', 도메인명: 'domain', 이음동의어: 'synonyms' },
  ),
};
