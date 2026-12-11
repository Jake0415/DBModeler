/**
 * 용어 자동분석 계약(T-P3-601 · SC-35 · MD-56 — 목업 term-wizard.html).
 * ①②③ 분석은 저장하지 않는 조회(termAnalysisRun) · ④ 신청은 있는 길(approvalsCreate · candidatesRegister) · ⑤ 모델 반영은 표준 맞추기(stdAlignPreview · Apply, 요청 source wizard).
 * 판정 = @neodb/rules term-analysis.ts. 저장한 분석 = 만든 사람만(model.term_drafts).
 */
import type { StdJudgeCode, StdJudgeState } from './std-judge.js';

export const TERM_LIMITS = { entities: 2000, rows: 20_000, alts: 60, newWords: 500, strip: 20, naRules: 50, suffix: 50, name: 200, parts: 30 } as const;
export const TERM_DRAFT_LIMITS = { rows: 5000, docs: 50, bytes: 1_048_576, days: 30 } as const;
export const TERM_MAX_CHOICES = [3, 5, 10] as const;

export interface TermOptions {
  /** 논리명 · 물리명 기준 */
  basis: 'logical' | 'physical';
  /** todo = 미준수만 */
  range: 'todo' | 'all';
  /** 항목당 최대 결과 수 */
  max: number;
  /** 우선순위 — 긴 단어 · 공통표준 · 기관 */
  prio: 'long' | 'common' | 'org';
  /** 단어 연결자(물리명) — 기본은 검수 기준의 단어 사이 기호 */
  sep: string;
  /** 제외 문자(한 글자씩) */
  strip: string[];
  /** 테이블명의 끝 단어 → 접미 */
  suffix: Record<string, string>;
  /** 표준 비대상 규칙(* 와일드카드). null = 공용 규칙(rules STD_NA_RULES) */
  naRules: string[] | null;
  /** 테이블명(엔터티 용어)도 분석 */
  entityRows: boolean;
  /** 새 단어로 지정한 조각 → 약어 */
  newWords: Record<string, string>;
}
export const defaultTermOptions = (sep = '_'): TermOptions => ({
  basis: 'logical', range: 'todo', max: 5, prio: 'long', sep, strip: [' ', '(', ')', '-', '.'], suffix: { 기본: '_M', 내역: '_D', 이력: '_H' }, naRules: null, entityRows: true, newWords: {},
});

/** 분석할 항목 — 서버가 작업본과 표준 판정(stdJudge)에서 만든다 */
export interface TermTarget {
  kind: 'entity' | 'attr';
  entityId: string;
  /** 속성 id(엔터티면 entityId) */
  itemId: string;
  entityName: string;
  name: string;
  phys: string;
  st: StdJudgeState;
  code: StdJudgeCode;
  domainId: string | null;
}
export const termRowKey = (t: Pick<TermTarget, 'kind' | 'entityId' | 'itemId'>): string => `${t.kind}:${t.entityId}:${t.itemId}`;
export const TERM_ROW_KEY_RE = /^(attr|entity):[^:]{1,64}:[^:]{1,64}$/;

/** 조각 — word 쓸 수 있음 · pending 승인 대기 · bad 사용 중지 · new 새 단어로 지정 · unknown 미등록 */
export type TermPartKind = 'word' | 'pending' | 'bad' | 'new' | 'unknown';
export interface TermPart { w: string; abbr: string; kind: TermPartKind; src: 'common' | 'org' | null; /** 볼 수 있는 신청 번호만 */ doc: string | null }
/** 분해 대안 */
export interface TermAlt {
  parts: TermPart[];
  /** 제안 용어 · 물리명 */
  term: string;
  phys: string;
  score: number;
  why: string;
  unknown: string[];
  /** 1음절 의심 조각 */
  sus: string[];
  /** 같은 이름의 사전 용어 · 신청 중 문서 */
  termId: string | null;
  openDoc: string | null;
  /** 신청 중인데 번호를 볼 수 없음 */
  openHidden: boolean;
  domainId: string | null;
  /** 도메인 근거 — term 사전 용어 · model 지금 표준 · area 이 영역 관례 · dict 사전 용어 관례 */
  domainBy: 'term' | 'model' | 'area' | 'dict' | null;
  /** 끝 조각 보정 [원래, 바꾼 것] */
  fix: [string, string] | null;
  /** 직접 고친 분해 */
  edited: boolean;
}
/** 상태 — 이미 표준 · 신청 중 · 조합 가능 · 미등록 단어 포함 · 1음절 의심 · 비대상 · 예외 */
export const TERM_STATES = ['std', 'req', 'comb', 'unknown', 'suspect', 'na', 'ex'] as const;
export type TermState = (typeof TERM_STATES)[number];
export interface TermRow extends TermTarget {
  key: string;
  state: TermState;
  /** 비대상 규칙으로 자동 비대상 */
  auto: boolean;
  rule: string | null;
  /** ④ · ⑤로 처리할 수 있음(기본 포함) */
  actionable: boolean;
  /** 맨 앞이 고른 것(고르지 않았으면 점수가 가장 높은 것) */
  alts: TermAlt[];
  altTotal: number;
}

/**
 * 저장한 분석 — 항목은 id로만 가리킨다(엔터티 · 속성 · 시스템 이름을 저장하지 않는다, R-28). words는 사용자가 고른 분해.
 * 서버는 읽을 때마다 model.view 범위를 다시 보고, 볼 수 없으면 행을 지우고 403을 준다.
 */
export interface TermDraft {
  v: 2;
  step: 1 | 2 | 3 | 4 | 5;
  /** 지금까지 간 가장 뒤 단계(단계 표시에서 다시 눌러 갈 수 있는 곳) — step 이상 */
  maxStep: 1 | 2 | 3 | 4 | 5;
  /** 저장할 때의 작업 버전 — 지금과 다르면 options만 되살린다 */
  ver: number;
  options: TermOptions;
  entities: string[];
  /** 행 열쇠 → inc 포함 · words 고른 분해 · apply ⑤ 체크 */
  rows: Record<string, { inc?: boolean; words?: string[]; apply?: boolean }>;
  /** ④ 체크 — rules termRequests의 key → 고름 */
  requests: Record<string, boolean>;
  /** ③ 목록의 상태 필터(null = 전체) · 펼쳐 모두 보기 · 오른쪽에 연 행 */
  filter: TermState | null;
  listAll: boolean;
  current: string | null;
  docIds: string[];
}

/** ④ 고르기 열쇠 — term:<그 용어가 처음 나온 행> · word | unknown:<그 조각이 처음 나온 행>:<조각 번호>. 이름을 저장하지 않으려고 자리로 가리킨다 */
export const TERM_REQUEST_KEY_RE = /^(term:(attr|entity):[^:]{1,64}:[^:]{1,64}|(word|unknown):(attr|entity):[^:]{1,64}:[^:]{1,64}:\d{1,2})$/;

export type Parsed<T> = { ok: true; value: T } | { ok: false; field: string };
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.length >= min && v.length <= max;
const strs = (v: unknown, n: number, max: number): v is string[] => Array.isArray(v) && v.length <= n && v.every((x) => isStr(x, max));
const ABBR_RE = /^[A-Za-z][A-Za-z0-9]{0,29}$/;

const OPTION_OK: { [K in keyof TermOptions]: (v: unknown) => boolean } = {
  basis: (v) => v === 'logical' || v === 'physical',
  range: (v) => v === 'todo' || v === 'all',
  max: (v) => (TERM_MAX_CHOICES as readonly unknown[]).includes(v),
  prio: (v) => v === 'long' || v === 'common' || v === 'org',
  sep: (v) => isStr(v, 2, 0),
  strip: (v) => strs(v, TERM_LIMITS.strip, 2) && v.every((x) => [...x].length === 1),
  suffix: (v) => isObj(v) && Object.keys(v).length <= TERM_LIMITS.suffix && Object.entries(v).every(([k, x]) => isStr(k, 30) && isStr(x, 10)),
  naRules: (v) => v === null || strs(v, TERM_LIMITS.naRules, 64),
  entityRows: (v) => typeof v === 'boolean',
  newWords: (v) => isObj(v) && Object.keys(v).length <= TERM_LIMITS.newWords && Object.entries(v).every(([k, x]) => isStr(k, 50) && typeof x === 'string' && ABBR_RE.test(x)),
};
/** 분석 조건 — 없는 칸은 기본값(sep = 검수 기준의 단어 사이 기호). 틀리면 그 칸 이름 */
export function parseTermOptions(raw: unknown, sep = '_'): Parsed<TermOptions> {
  if (!isObj(raw)) return { ok: false, field: 'options' };
  for (const [k, v] of Object.entries(raw)) if (!Object.hasOwn(OPTION_OK, k) || !OPTION_OK[k as keyof TermOptions](v)) return { ok: false, field: k };
  return { ok: true, value: { ...defaultTermOptions(sep), ...raw } };
}

const ROW_OK = (v: unknown): boolean =>
  isObj(v) && Object.entries(v).every(([k, x]) => (k === 'words' ? strs(x, TERM_LIMITS.parts, 100) : ['inc', 'apply'].includes(k) && typeof x === 'boolean'));
const isStep = (v: unknown): boolean => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5;
const DRAFT_OK: { [K in Exclude<keyof TermDraft, 'options'>]: (v: unknown) => boolean } = {
  v: (v) => v === 2,
  step: isStep,
  maxStep: isStep,
  ver: (v) => Number.isInteger(v) && (v as number) >= 1,
  entities: (v) => strs(v, TERM_DRAFT_LIMITS.rows, 64),
  rows: (v) => isObj(v) && Object.keys(v).length <= TERM_DRAFT_LIMITS.rows && Object.entries(v).every(([k, x]) => TERM_ROW_KEY_RE.test(k) && ROW_OK(x)),
  requests: (v) => isObj(v) && Object.keys(v).length <= TERM_DRAFT_LIMITS.rows && Object.entries(v).every(([k, x]) => TERM_REQUEST_KEY_RE.test(k) && typeof x === 'boolean'),
  filter: (v) => v === null || (TERM_STATES as readonly unknown[]).includes(v),
  listAll: (v) => typeof v === 'boolean',
  current: (v) => v === null || (typeof v === 'string' && TERM_ROW_KEY_RE.test(v)),
  docIds: (v) => strs(v, TERM_DRAFT_LIMITS.docs, 64),
};
/** 저장할 분석 — 모르는 칸(이름 등)은 받지 않는다 */
export function parseTermDraft(raw: unknown): Parsed<TermDraft> {
  if (!isObj(raw)) return { ok: false, field: 'body' };
  for (const k of Object.keys(raw)) if (k !== 'options' && !Object.hasOwn(DRAFT_OK, k)) return { ok: false, field: k };
  for (const [k, ok] of Object.entries(DRAFT_OK)) if (!ok(raw[k])) return { ok: false, field: k };
  if ((raw.maxStep as number) < (raw.step as number)) return { ok: false, field: 'maxStep' };
  const o = parseTermOptions(raw.options);
  return o.ok ? { ok: true, value: { ...(raw as unknown as TermDraft), options: o.value } } : { ok: false, field: raw.options === undefined ? 'options' : `options.${o.field}` };
}
