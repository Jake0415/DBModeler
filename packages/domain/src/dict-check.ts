/**
 * 사전 신청 검사 · 변경 내역 계약(T-P2-201b, D-036).
 *   신청 검사 — 목업 assets/app.js 1183줄 checkItem과 같은 판정 · 같은 문구. 판정 함수는 @neodb/rules checkItem(순수 — 사전 · 정책 · 열린 신청은 ctx로).
 *     서버(202 신청 재검사 · 203 최종 반영 재검사)는 DB에서 ctx를 채우고, 화면(204)은 POST /api/v1/dictionary/check(dictionaryCheckItems) 결과를 쓴다.
 *   변경 내역(SC-16, dict-history.html) — 원천 appr.doc_items(status applied · before/after) + appr.documents(done_at · req · id). 새 표 없음.
 * 이어받는 작업: 202 · 203(서버 검사 · 반영 · 변경 내역 API) · 204(신청 화면) · 205(SC-16 화면).
 */
import type { DictItemOp } from './approval.js';
import type { DictKind } from './dict.js';

/* ---------- 신청 검사(checkItem) ---------- */

/** 검사 종류 — 사전 종류 + 도메인분류(class — 목업 checkItem의 분류 신청 판정. 분류 신청 API는 P3, 판정은 지금 같이 둔다) */
export type CheckKind = DictKind | 'class';

/** 판정 등급 — 막음(제출 불가) · 경고(사유와 함께 제출 가능) */
export type CheckLevel = 'block' | 'warn';
/** 규칙 등급 — 정책에서 끈 규칙(off)은 아무 말도 하지 않는다(목업 ruleProblems Q2) */
export type RuleLevel = CheckLevel | 'off';

/** 검사 결과 한 줄 — 목업 checkItem 출력과 같은 모양: f(칸) · msg(문구) · lvl. 필드 규칙 · 명명 규칙에서 나온 줄은 rule · ver(검수 기준 판)도 */
export interface CheckProblem {
  f: string;
  msg: string;
  lvl: CheckLevel;
  /** 규칙 id — 예 `word.abbr.max` · `naming.compose` */
  rule?: string;
  /** 필드 규칙의 종류 · 칸(목업 ruleProblems k · field) */
  k?: string;
  field?: string;
  /** 검수 기준(정책) 판 */
  ver?: number;
}

/** 신청 항목(검사 입력) — 목업 바구니 행의 판정에 쓰는 칸. 변경 항목은 바뀐 뒤 값(name · abbr …)을 싣는다 */
export interface CheckItem {
  /** 문서 · 요청 안 항목 키(결과를 돌려줄 때 짝짓기) */
  key?: string;
  kind: CheckKind;
  /** 신청 동작 — 비우면 id가 없을 때 추가(목업 opOf) */
  op?: DictItemOp;
  /** 변경 · 미사용 · 삭제 대상 항목 ID */
  id?: string;
  name: string;
  abbr?: string;
  /** 단어: 영문명 */
  eng?: string;
  desc?: string;
  /** 용어: 도메인 이름 · 코드: 도메인 이름(끝 숫자 = 코드값 길이) */
  dom?: string;
  /** 단어: 형식단어(목업 fmt === 'Y') · 연결 도메인분류 이름 · 이음동의어 · 금칙어 */
  isFormat?: boolean;
  cls?: string;
  syn?: string[];
  forbid?: string[];
  /** 도메인: 적용 시스템 코드(비우면 공통 — 목업 '공통') · 도메인 그룹 이름 */
  scope?: string;
  dg?: string;
  /** 도메인분류: 연결 형식단어 · 도메인 그룹 id */
  fw?: string;
  group?: string;
  /** 코드: 코드값 · 적용 범위(system이면 sys 필수) */
  vals?: Array<{ v: string; nm: string; /** 상위 코드값(계층 — T-P3-901) */ parent?: string | null }>;
  /** 코드: 도메인이 없을 때의 자체 규격(domain CODE_OWN_TYPES) · 길이 — 변경은 바뀐 뒤 값(T-P3-901) */
  ownType?: string | null;
  ownLength?: number | null;
  /** 도메인: 개인정보 구분(domain PrivacyKind) · 암호화 여부 — 변경은 바뀐 뒤 값(T-P3-801). 구분이 없으면 검사하지 않는다 */
  privacyKind?: string;
  encrypted?: boolean;
  codeScope?: 'common' | 'system';
  sys?: string;
  /**
   * 용어 · 엔터티 용어: 고른 분해(단어 이름 순서 — 결재 항목 parts, MD-09 분해 후보 · T-P3-101 TP3101-02). 이어 붙여 이름(엔터티 분류어를 뗀 것)과 같고
   * 모두 아는 단어일 때만 그 분해로 판정한다 — 아니면 무시하고 앞에서 가장 긴 단어 순.
   */
  parts?: readonly string[];
}

/** 검사 ctx의 사전 항목 — 판정에 쓰는 칸만. status archived = 삭제 보관(목업 '삭제 보관' — 같은 이름 · 약어 판정에서 빠진다) */
export interface CheckDictEntry {
  id: string;
  kind: DictKind;
  name: string;
  abbr: string;
  /** 항목 버전 — 0 이하는 아직 반영 전(판정에서 빠진다, 목업 ver > 0) */
  ver: number;
  status: 'active' | 'retired' | 'archived';
  syn?: string[];
  forbid?: string[];
  /** 단어: 형식단어 · 도메인분류 이름 */
  isFormat?: boolean;
  cls?: string;
  /** 도메인: 데이터 타입 · 길이 · 허용값 원문 — 코드값 검사(T-P3-901)가 쓴다. 없으면 이름 끝 숫자를 길이로만 본다 */
  dataType?: string;
  length?: number | null;
  allowed?: string;
}

/** 검사 ctx의 도메인분류 · 그룹 · 데이터 타입(축약명) */
export interface CheckClass {
  name: string;
  /** 연결 형식단어 */
  fw: string;
  /** 도메인 그룹 id */
  group: string;
  active: boolean;
}
export interface CheckGroup {
  id: string;
  name: string;
  active: boolean;
}
export interface CheckType {
  /** 축약명(대문자 1 ~ 3자) */
  ab: string;
  /** 타입 이름 — 예 문자(고정) */
  n: string;
  /** 길이 인자 — n 길이 · p,s 정밀도 · 소수점 · f 초 아래 자릿수 · '' 없음 */
  arg: '' | 'n' | 'p,s' | 'f';
  /** false = 사용 중지 */
  active: boolean;
  /** '공통' 또는 전용 시스템 코드 */
  scope: string;
}

/**
 * 열린(결재 진행 중) 신청 항목 — 항목별 반려된 항목은 넣지 않는다(목업 openItems). 자기 문서는 빼고 넣는다.
 * doc = 신청번호 — 검사하는 사람이 그 문서를 볼 수 있을 때만(@neodb/rules canUserSeeDoc — 202 pendingForItem과 같은 기준).
 * 볼 수 없으면 null: 겹침 판정(막음)은 그대로, 문구는 번호 없이 ‘같은 이름으로 다른 신청이 진행 중입니다’(TP2201b-01). 신청자 · 단계도 넣지 않는다.
 */
export interface CheckOpenItem {
  doc: string | null;
  /**
   * 서버 안에서만(T-P3-101 TP3101-01): 그 문서의 ID — 볼 수 없는 문서도 채운다. 엑셀 일괄 보류(dict_batch_holds.wait_doc)를 그 문서가 끝날 때 풀려고 쓴다.
   * 화면 · 응답에는 싣지 않는다(번호 노출은 doc만).
   */
  docId?: string;
  item: CheckItem;
}

/* ---------- 검수 기준(필드 규칙 · 명명 규칙 — 목업 POLICY_DEFAULT) ---------- */

export type RuleCharClass = 'hangul' | 'upper' | 'lower' | 'digit' | 'space';

/** 칸 하나의 규칙 — 목업 RULE */
export interface FieldRule {
  lvl: RuleLevel;
  max: number | null;
  min: number | null;
  /** 허용 글자 종류 — null = 제한 없음 */
  chars: RuleCharClass[] | null;
  /** 허용 특수문자 — 'all' = 전체 */
  special: string[] | 'all';
  noLeadDigit: boolean;
  noDoubleSep: boolean;
  noReserved: boolean;
}

export interface CheckPolicy {
  /** 검수 기준 판(문구 ‘(검수 기준 vN)’) */
  ver: number;
  dbms: 'oracle' | 'postgresql';
  fields: {
    word: { name: FieldRule; abbr: FieldRule; eng: FieldRule; desc: FieldRule };
    domain: { name: FieldRule; desc: FieldRule };
    term: { name: FieldRule; abbr: FieldRule; desc: FieldRule };
    code: { abbr: FieldRule; name: FieldRule; value: FieldRule; valueName: FieldRule };
  };
  model: {
    entitySuffix: Array<{ w: string; a: string }>;
    entitySuffixLvl: RuleLevel;
    /** 모델 이름 규칙(목업 POLICY_DEFAULT model.entity · attr — 엔터티명 · 테이블명(물리) · 속성명 · 컬럼명(물리)). 없으면 검사하지 않는다(T-P2-602a) */
    entity?: { name: FieldRule; phys: FieldRule };
    attr?: { name: FieldRule; phys: FieldRule };
  };
  naming: {
    sep: string;
    composeLvl: RuleLevel;
    endsWithFormatWordLvl: RuleLevel;
    splitSuspectLvl: RuleLevel;
    /** 도메인 이름을 만들 때 쓰는 소수점 기호 — 없으면 쉼표(T-P3-301). 이름을 읽을 때는 두 기호를 모두 받는다 */
    scaleSep?: ',' | '_';
  };
  /** 모델 입력 규칙(M-6) — 없으면 MODEL_INPUT_RULES_DEFAULT(modelInputRulesOf로 읽는다) */
  modelInput?: ModelInputRules;
}

/* ---------- 모델 입력 규칙(M-6 — 목업 POLICY_DEFAULT.modelInput 1509줄 · mirNorm 1900줄) ---------- */

/**
 * 정의 · 설명 판정 등급(rules.modelCheck name 묶음) — defEmpty = 비어 있음(block | warn), defShort = 이름과 같음 · minLen자 미만(block | warn | off).
 * 16-attribute-edit-grid 89줄 ‘정의 = 모델 검증 대상: 비면 막음 · 이름과 같거나 5자 미만 경고’.
 */
export interface ModelInputRules {
  defEmpty: 'block' | 'warn';
  defShort: 'block' | 'warn' | 'off';
  minLen: number;
  /** 고유식별 · 민감정보인데 암호화 없음(T-P3-801 · D-111) — 없으면 경고(privacyEncLevel). 선택 칸이라 판 3의 본문 · 지문이 그대로다 */
  privacyEnc?: RuleLevel;
  /** 컬럼의 용어와 코드 그룹의 도메인이 다름(T-P3-901 · MD-32) — 없으면 경고(codeGroupLevel). 같은 이유로 선택 칸 */
  codeGroup?: RuleLevel;
}
/** 기본값 — 목업 MODEL_INPUT_RULES0 · POLICY_DEFAULT(검수 기준 v3)에 이미 있는 값 */
export const MODEL_INPUT_RULES_DEFAULT: Readonly<ModelInputRules> = Object.freeze({ defEmpty: 'block', defShort: 'warn', minLen: 5 });

/** 고유식별 · 민감정보 암호화 없음의 등급 — 정책에 칸이 없거나 모르는 값이면 경고 */
export function privacyEncLevel(policy: { modelInput?: Partial<ModelInputRules> | null } | null | undefined): RuleLevel {
  const v = policy?.modelInput?.privacyEnc;
  return v === 'block' || v === 'off' ? v : 'warn';
}

/** 정책의 modelInput 정규화(목업 mirNorm) — 모르는 등급 · 양의 정수가 아닌 minLen은 기본값. 정책 · 칸이 없으면 기본값 */
export function modelInputRulesOf(policy: { modelInput?: Partial<ModelInputRules> | null } | null | undefined): ModelInputRules {
  const o = (policy?.modelInput && typeof policy.modelInput === 'object' ? policy.modelInput : {}) as Record<string, unknown>;
  const d = MODEL_INPUT_RULES_DEFAULT;
  const n = parseInt(String(o.minLen), 10);
  return {
    defEmpty: o.defEmpty === 'block' || o.defEmpty === 'warn' ? o.defEmpty : d.defEmpty,
    defShort: o.defShort === 'block' || o.defShort === 'warn' || o.defShort === 'off' ? o.defShort : d.defShort,
    minLen: Number.isFinite(n) && n > 0 ? n : d.minLen,
  };
}

const RULE = (o: Partial<FieldRule>): FieldRule => ({ lvl: 'block', max: null, min: null, chars: null, special: [], noLeadDigit: false, noDoubleSep: false, noReserved: false, ...o });
/** 물리명 규칙(목업 PHYS 1497줄) */
const PHYS = (): FieldRule => RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true });

/**
 * 기본 검수 기준 — 목업 POLICY_DEFAULT(판 3)와 같은 값. 검수 기준 저장 표는 P4(rules.html) — 그때까지 서버 · 화면은 이 값을 쓴다.
 * 함수로 돌려준다(호출마다 새 객체 — 고쳐 써도 다른 호출에 번지지 않는다).
 */
export function defaultCheckPolicy(): CheckPolicy {
  return {
    ver: 3,
    dbms: 'oracle',
    fields: {
      word: {
        name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }),
        abbr: RULE({ max: 6, chars: ['upper', 'digit'], noLeadDigit: true }),
        eng: RULE({ lvl: 'warn', max: 100, chars: ['upper', 'lower', 'space'] }),
        desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }),
      },
      domain: { name: RULE({ chars: ['hangul', 'upper', 'digit'], special: [','] }), desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }) },
      term: {
        name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }),
        abbr: RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true, noDoubleSep: true, noReserved: true }),
        desc: RULE({ lvl: 'warn', max: 1000, special: 'all' }),
      },
      code: {
        abbr: RULE({ max: 30, chars: ['upper', 'digit'], special: ['_'], noLeadDigit: true }),
        name: RULE({ max: 100, chars: ['hangul', 'upper', 'lower', 'digit'] }),
        value: RULE({ lvl: 'warn', chars: ['upper', 'lower', 'digit'], special: ['_'] }),
        valueName: RULE({ max: 100, chars: ['hangul', 'upper', 'lower', 'digit', 'space'], special: ['(', ')'] }),
      },
    },
    model: {
      entitySuffix: [
        { w: '기본', a: 'M' },
        { w: '내역', a: 'D' },
        { w: '이력', a: 'H' },
        { w: '관계', a: 'R' },
        { w: '정보', a: 'I' },
      ],
      entitySuffixLvl: 'warn',
      entity: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), phys: PHYS() },
      attr: { name: RULE({ chars: ['hangul', 'upper', 'lower', 'digit'] }), phys: PHYS() },
    },
    naming: { sep: '_', composeLvl: 'block', endsWithFormatWordLvl: 'warn', splitSuspectLvl: 'warn' },
    modelInput: { ...MODEL_INPUT_RULES_DEFAULT },
  };
}

/** 한 번에 검사할 항목 수 상한(POST /dictionary/check · 신청 한 건) — 엑셀 일괄은 업로드 흐름(P3)이 나눠 부른다 */
export const DICT_CHECK_ITEMS_MAX = 500;

/* ---------- 변경 내역(SC-16) ---------- */

/** 변경 종류 — 반영된 항목의 신청 동작과 같다 */
export type DictChangeAct = DictItemOp;
/** 목록 종류 필터 — 목업 칩 전체 · 추가 · 변경 · 사용 중지(retire) · 공표(publish — 공표 기록은 P3: W1은 늘 빈 목록) */
export const DICT_CHANGE_ACT_FILTERS = ['all', 'add', 'change', 'retire', 'publish'] as const;
export type DictChangeActFilter = (typeof DICT_CHANGE_ACT_FILTERS)[number];
/** 기간 — 최근 7일 · 최근 30일(기본) · 직전 공표 이후(공표 기록 P3 전까지 = 전체 기간) · 전체 기간 */
export const DICT_CHANGE_PERIODS = ['7', '30', 'pub', 'all'] as const;
export type DictChangePeriod = (typeof DICT_CHANGE_PERIODS)[number];
export const DICT_CHANGE_PERIOD_DEFAULT: DictChangePeriod = '30';
export const DICT_CHANGE_PERIOD_NAME: Readonly<Record<DictChangePeriod, string>> = { '7': '최근 7일', '30': '최근 30일', pub: '직전 공표 이후', all: '전체 기간' };
export const DICT_CHANGE_LIMIT_DEFAULT = 50;
export const DICT_CHANGE_LIMIT_MAX = 200;

/**
 * 반영 구분 — 목업 originOf. approved = 사용자 변경 승인(결재를 거친 신청 — 직접 등록 표 · 바구니 · 엑셀 모두 신청이다),
 * direct = 데이터 보완(결재 없이 바로 반영 — 자기 결재로 즉시 끝낸 문서, key가 DICT_DIRECT_KEY_PREFIX로 시작). 초기 적재 · 공표는 P3.
 */
export const DICT_CHANGE_ORIGINS = ['approved', 'direct'] as const;
export type DictChangeOrigin = (typeof DICT_CHANGE_ORIGINS)[number];
export const DICT_CHANGE_ORIGIN_NAME: Readonly<Record<DictChangeOrigin, string>> = { approved: '사용자 변경 승인', direct: '데이터 보완' };

/**
 * 결재 없이 바로 반영하는 사전 변경의 기록 방식(D-036 할 일 3) — 같은 원천(appr.documents · doc_items)에 ‘자기 결재로 즉시 끝낸 문서’로 남긴다:
 *   documents: type dict · key = dictDirectDocKey(요청 id) · line ['da'] · step done · done_at = 반영 시각 · req = 수행자 · why = 사유(1 ~ 1,000자) · policy_ver = 지금 판
 *   doc_items: 항목마다 status applied · before(바뀌기 전 값, 추가는 null) · after(반영 뒤 값 — id · ver 포함)
 *   doc_history: submit(수행자) → approve(같은 사람, step da, self true, why 같은 사유) — 두 줄, 같은 트랜잭션
 *   예약(dict.item_reservations)은 잡지 않는다(같은 트랜잭션 안에서 끝나므로) · 감사 로그(audit) 한 줄 · outbox dict.applied — 결재 반영(203)과 같은 부수 효과.
 * 전이표(apprTransition)를 거치지 않는 유일한 길이라, 쓰는 쪽은 이 형식 하나만 쓴다(열람: 끝난 문서 = 조회 범위 — canUserSeeDoc 그대로).
 */
export const DICT_DIRECT_KEY_PREFIX = 'dict-direct:';
export const dictDirectDocKey = (requestId: string): string => `${DICT_DIRECT_KEY_PREFIX}${requestId}`;
export const dictChangeOriginOf = (docKey: string): DictChangeOrigin => (docKey.startsWith(DICT_DIRECT_KEY_PREFIX) ? 'direct' : 'approved');

/** 칸별 전후 — 목업 c.fields [이름, 전, 후](빈 값은 '') */
export interface DictChangeField {
  field: string;
  label: string;
  before: string;
  after: string;
}

/** 변경 내역 한 줄(GET /api/v1/dictionary/changes) */
export interface DictChangeRow {
  /** 반영 시각(문서 done_at) */
  at: string;
  /** 항목 이름(반영 뒤) */
  item: string;
  /** 항목 ID(추가는 반영 때 정해진 ID — after.id) */
  itemId: string | null;
  kind: DictKind;
  act: DictChangeAct;
  origin: DictChangeOrigin;
  /** 반영 뒤 항목 버전 */
  ver: number | null;
  fields: DictChangeField[];
  /** 신청번호 */
  docId: string;
  /** 신청자 */
  req: string;
  /** 처리자(마지막 승인 — 직접 반영이면 수행자) */
  by: string | null;
  /** 실린 공표 차수(공표 P3 전까지 늘 null = 미공표) */
  pub: number | null;
}
