/*
 * 사전 숫자 · 종류의 기준은 @neodb/domain dict.ts(SEARCH_* · DICT_KINDS · DICT_SRC)다. 여기 값은 그 사본 —
 * 작업 worktree의 node_modules 접합이 @neodb/domain을 main 체크아웃 dist로 해석해 같은 작업에서 더한 내보내기를 tsc가 못 본다
 * (packages/db schema.ts · audit.ts와 같은 처리). 두 쪽이 같은지는 test/dict-search.test.ts ‘domain 상수와 같다’가 확인한다.
 * 병합 뒤 main에서 @neodb/domain import로 바꿔도 된다(followups).
 */
const DICT_KINDS = ['word', 'domain', 'term', 'entity-term', 'code'] as const;
const DICT_SRC = ['common', 'org'] as const;
export type DictKindRule = (typeof DICT_KINDS)[number];
type DictKind = DictKindRule;
type DictSearchKind = 'all' | DictKind;
type DictSearchSrc = 'all' | (typeof DICT_SRC)[number];
/** 검색 match(@neodb/domain DICT_SEARCH_MATCH 사본, D-085) — auto = 길이로 앞부분 · 부분, contains = 이름 · 약어 포함 일치, name = 이름 포함 일치(TPG6F24-02) */
const DICT_SEARCH_MATCH = ['auto', 'contains', 'name', 'list'] as const;
export type DictSearchMatchRule = (typeof DICT_SEARCH_MATCH)[number];
export const SEARCH_RULE_NUMBERS = {
  countCap: 1000,
  prefixMaxLen: 2,
  offsetMax: 10_000,
  limitDefault: 50,
  limitMax: 200,
  queryMax: 100,
  cursorMax: 1024,
  wordsMax: 5,
} as const;
const {
  countCap: SEARCH_COUNT_CAP,
  prefixMaxLen: SEARCH_PREFIX_MAX_LEN,
  offsetMax: SEARCH_OFFSET_MAX,
  limitDefault: SEARCH_LIMIT_DEFAULT,
  limitMax: SEARCH_LIMIT_MAX,
  queryMax: SEARCH_QUERY_MAX,
  cursorMax: SEARCH_CURSOR_MAX,
  wordsMax: SEARCH_WORDS_MAX,
} = SEARCH_RULE_NUMBERS;
export const DICT_KINDS_RULE: readonly DictKind[] = DICT_KINDS;
export const DICT_SRC_RULE: readonly string[] = DICT_SRC;
export const DICT_SEARCH_MATCH_RULE: readonly DictSearchMatchRule[] = DICT_SEARCH_MATCH;

/**
 * 사전 검색 규칙(T-P2-101) — 23-performance-spike §6-1 #1 · 목업 dictionary.html match1 · match(SC-10). 입력을 명시적으로 받는 순수 함수(DB 없음).
 * BE(T-P2-102)는 planSearch · planPage 결과를 그대로 SQL로 옮긴다(SQL 적용 · 질의 작성은 T-P2-102 몫 — 이 작업은 계획 · 계약 · 규칙 시험까지):
 *   계획.anyOf = 갈래들의 OR. 갈래 = 조건(SearchClause)들의 AND. 조건 = 열 비교(SearchMatch)들의 OR.
 *   열 비교 = `열 op 패턴` — op like | ilike, pattern은 이스케이프된 LIKE 패턴(기본 이스케이프 문자 역슬래시 — escapeLike가 % _ \ 를 감쌌다).
 *   색인: name · abbr · chosung은 trigram(부분 일치) · text_pattern_ops(앞부분 일치) 색인. 영문명 · 설명 · 이음동의어 · 금칙어는 DB 생성 열
 *     search_extra(공백을 지워 줄바꿈으로 이은 값 — 목업 has의 띄어쓰기 흡수) 하나에 trigram 색인(D-030) — 부분 일치(3자 이상) 조건에만 들어간다.
 *     2자 이하 · 앞부분 일치는 색인 3열(이름 · 약어 앞부분, 초성)만 본다(23 §6-1의 성능 기준).
 *   총건수 = countCap이 있으면 (countCap + 1)건까지만 세고 capTotal로 자른다.
 */

/** 규칙 위반 — domain 오류 코드 + 입력 칸 */
export interface RuleFail {
  ok: false;
  code: 'VALIDATION_FORMAT' | 'VALIDATION_MALFORMED';
  field: string;
  reason: string;
}
const fail = (code: RuleFail['code'], field: string, reason: string): RuleFail => ({ ok: false, code, field, reason });

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** 검색어 정규화 — NFC · 앞뒤 공백 제거 · 안쪽 연속 공백 하나로 · 길이 상한(글자) · 제어 문자 거부 */
export function normalizeSearchQuery(raw: string | undefined | null): { ok: true; q: string } | RuleFail {
  const s = (raw ?? '').normalize('NFC');
  if (CONTROL.test(s.replace(/[\t\n\r]/g, ' '))) return fail('VALIDATION_FORMAT', 'q', '검색어에 제어 문자가 있습니다');
  const q = s.trim().replace(/\s+/g, ' ');
  if ([...q].length > SEARCH_QUERY_MAX) return fail('VALIDATION_FORMAT', 'q', `검색어는 ${SEARCH_QUERY_MAX}자까지입니다`);
  return { ok: true, q };
}

/** LIKE 패턴 이스케이프 — \ % _ 를 역슬래시로(PostgreSQL LIKE 기본 이스케이프 문자) */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** 초성 19자(호환 자모) — 한글 음절 초성 순서 */
const CHOSUNG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const HANGUL_FIRST = 0xac00;
const HANGUL_COUNT = 11172;
const PER_CHOSUNG = 588; // 중성 21 × 종성 28

/**
 * 초성 열 값 — 한글 음절은 초성(받침 · 겹받침은 버림), 그 밖의 글자(영문 · 숫자 · 기호 · 자모)는 그대로. NFC로 맞춘 뒤 센다.
 * DB 시드(packages/db dict-seed.ts chosung)가 같은 규칙을 쓴다 — 두 쪽이 같은지 packages/db 시험이 공통표준 전체로 확인한다.
 */
export function chosungOf(name: string): string {
  let out = '';
  for (const ch of name.normalize('NFC')) {
    const n = ch.codePointAt(0)! - HANGUL_FIRST;
    out += n >= 0 && n < HANGUL_COUNT ? CHOSUNG[Math.floor(n / PER_CHOSUNG)] : ch;
  }
  return out;
}

/** 초성(19자)으로만 된 검색어인가 — 받침 전용 겹자음(ㄳ 등) · 모음은 초성이 아니다 */
export const isChosungOnly = (q: string): boolean => q.length > 0 && [...q].every((c) => CHOSUNG.includes(c));

/** 약어 열에 올 수 있는 글자만 — 약어는 대문자 · 숫자 · _ 로 저장된다 */
const ABBR_CHARS = /^[A-Za-z0-9_]+$/;

/**
 * 검색 대상 — 색인 3열(이름 · 영문약어 · 초성) + 3자 이상일 때 원본 열 4개(영문명 · 설명 · 이음동의어 · 금칙어, 목업 match1의 순서).
 * 원본 4열은 DB 생성 열 extraColumn(search_extra) 하나로 찾는다(D-030 — 4열을 따로 OR하면 색인이 없어 순차 검색, 23 §6-1을 깸).
 */
export const SEARCH_COLUMNS_RULE = {
  indexed: ['name', 'abbr', 'chosung'],
  extra: ['eng', 'description', 'synonyms', 'forbidden'],
  extraColumn: 'search_extra',
} as const;
export type SearchColumn = (typeof SEARCH_COLUMNS_RULE.indexed)[number] | typeof SEARCH_COLUMNS_RULE.extraColumn;

/** 열 하나 비교 — 이스케이프된 LIKE 패턴 */
export interface SearchMatch {
  col: SearchColumn;
  /** like = 대소문자 구분(앞부분 일치 · 초성 — text_pattern_ops 색인), ilike = 구분 없음(부분 일치 — trigram 색인) */
  op: 'like' | 'ilike';
  pattern: string;
}
/** 단어 하나의 조건 — any 중 하나라도 맞으면 참(단어 하나는 한 열 안에서 맞아야 한다) */
export interface SearchClause {
  word: string;
  mode: 'prefix' | 'contains';
  any: SearchMatch[];
}
export type SearchPlan =
  | {
      mode: 'all';
      countCap: null;
      /**
       * match=list(T-P4-001 · TP4001-01)이고 검색어가 있을 때만 — SQL 검색 갈래 없이 목록 전체를 읽되, 이 검색어의 칸별 일치(listMatchName —
       * 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어)를 **총건수 계산 · 쪽 나누기 전에** 걸어야 한다(BH-std-common-005 · 008).
       * 거르지 않으면 검색어와 무관한 목록 · 건수가 나가므로 parseSearchFilters는 { list: true }로 켠 서버(T-P4-002)에서만 match=list를 받는다
       */
      list?: { q: string };
    }
  | {
      /** 붙여 쓴 검색어의 모드 — 2자 이하 = 앞부분 일치 · 3자 이상 = 부분 일치 */
      mode: 'prefix' | 'contains';
      /** match=contains · name으로 계획했을 때만(D-085) — contains = 이름 · 약어, name = 이름만 포함 일치. 둘 다 초성 · search_extra · 금칙어 순위 없음. auto면 없다 */
      match?: 'contains' | 'name';
      q: string;
      /** 갈래들의 OR — 갈래 = 조건들의 AND. [0] = 붙여 쓴 검색어, [1] = 단어마다(여러 단어일 때만) */
      anyOf: SearchClause[][];
      countCap: number;
    };

const lenOf = (s: string) => [...s].length;

/**
 * 단어 하나의 조건. 초성만 = 초성 열. 그 밖에는 이름 · 약어(약어에 올 수 있는 글자일 때, 대문자 패턴) +
 * 부분 일치일 때만 search_extra(영문 · 설명 · 이음동의어 · 금칙어 — 공백을 지운 값).
 */
function clauseOf(word: string, mode: 'prefix' | 'contains'): SearchClause {
  const wrap = (s: string) => (mode === 'prefix' ? `${escapeLike(s)}%` : `%${escapeLike(s)}%`);
  if (isChosungOnly(word)) return { word, mode, any: [{ col: 'chosung', op: 'like', pattern: wrap(word) }] };
  const op = mode === 'prefix' ? 'like' : 'ilike';
  const any: SearchMatch[] = [{ col: 'name', op, pattern: wrap(word) }];
  if (ABBR_CHARS.test(word)) any.push({ col: 'abbr', op, pattern: wrap(word.toUpperCase()) });
  if (mode === 'contains') any.push({ col: SEARCH_COLUMNS_RULE.extraColumn, op: 'ilike', pattern: wrap(word) });
  return { word, mode, any };
}
/** match=contains · name(D-085 · TPG6F24-01 · 02) — 초성 열 · search_extra 없이 이름(contains면 + 약어) 포함 일치만 */
function containsClauseOf(word: string, match: 'contains' | 'name'): SearchClause {
  const wrap = (s: string) => `%${escapeLike(s)}%`;
  const any: SearchMatch[] = [{ col: 'name', op: 'ilike', pattern: wrap(word) }];
  if (match === 'contains' && ABBR_CHARS.test(word)) any.push({ col: 'abbr', op: 'ilike', pattern: wrap(word.toUpperCase()) });
  return { word, mode: 'contains', any };
}
const modeOf = (s: string): 'prefix' | 'contains' => (lenOf(s) <= SEARCH_PREFIX_MAX_LEN ? 'prefix' : 'contains');

/**
 * 검색 계획 — 빈 검색 = 전체 · 2글자 이하 = 앞부분 일치(색인 열만) · 3글자 이상 = 부분 일치 · 초성만 = 초성 열. q는 normalizeSearchQuery 결과.
 * 여러 단어(공백으로 나뉨, 목업 match): (붙여 쓴 검색어 — "고객 번호" → 고객번호) 또는 (단어마다 AND). 단어마다 갈래는
 * 3자 이상 단어가 하나라도 있으면 모든 단어를 부분 일치(긴 단어의 trigram 색인이 고르고 짧은 단어는 거르기만), 모두 2자 이하면 단어마다 앞부분 일치.
 * 단어는 SEARCH_WORDS_MAX개까지 — 넘는 단어는 마지막 단어에 붙인다.
 * match=contains(D-085, 목업 model.html 217 사전 탭): 길이와 상관없이 모든 갈래를 이름 · 약어(대문자) 포함 일치로(초성 · search_extra 없음).
 * match=name(TPG6F24-02, 목업 1659 속성 이름 자동완성 · 1660 비슷한 용어): 이름 포함 일치만.
 */
export function planSearch(q: string, opts: { match?: DictSearchMatchRule } = {}): SearchPlan {
  if (q === '') return { mode: 'all', countCap: null };
  // match=list(공통 행정표준코드 목록 — T-P4-001 · F-1262 · TP4001-01): SQL 갈래 없이 목록 전체를 읽되 검색어는 계획에 남긴다 —
  // 서버는 list.q로 칸별 일치(listMatchName)를 총건수 · 쪽 나누기 전에 건다(총건수 상한 없음)
  if (opts.match === 'list') return { mode: 'all', countCap: null, list: { q } };
  const split = q.split(' ').filter(Boolean);
  const words = split.length > SEARCH_WORDS_MAX ? [...split.slice(0, SEARCH_WORDS_MAX - 1), split.slice(SEARCH_WORDS_MAX - 1).join('')] : split;
  const joined = words.join('');
  const m = opts.match;
  if (m === 'contains' || m === 'name') {
    const anyOf: SearchClause[][] = [[containsClauseOf(joined, m)]];
    if (words.length > 1) anyOf.push(words.map((w) => containsClauseOf(w, m)));
    return { mode: 'contains', match: m, q, anyOf, countCap: SEARCH_COUNT_CAP };
  }
  const mode = modeOf(joined);
  const anyOf: SearchClause[][] = [[clauseOf(joined, mode)]];
  if (words.length > 1) {
    const anyLong = words.some((w) => modeOf(w) === 'contains');
    anyOf.push(words.map((w) => clauseOf(w, anyLong ? 'contains' : 'prefix')));
  }
  return { mode, q, anyOf, countCap: SEARCH_COUNT_CAP };
}

/** 총건수 자르기 — counted는 (cap + 1)건까지 센 값. cap이 null이면 정확한 건수 */
export function capTotal(counted: number, cap: number | null): { total: number; totalCapped: boolean } {
  if (cap === null || counted <= cap) return { total: counted, totalCapped: false };
  return { total: cap, totalCapped: true };
}

/** 키셋 정렬 키 — 정렬은 (name, id) 오름차순 */
export interface SearchCursorKey {
  name: string;
  id: string;
}


const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** UTF-8 바이트 — Buffer · TextEncoder 없이(브라우저 · 서버 공용 순수 함수, lib ES2023만) */
const utf8Bytes = (s: string): number[] => {
  const out: number[] = [];
  encodeURIComponent(s).replace(/%([0-9A-F]{2})|[^%]/g, (m, h: string | undefined) => (out.push(h ? parseInt(h, 16) : m.charCodeAt(0)), ''));
  return out;
};
const toB64Url = (bytes: number[]): string => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const len = Math.min(3, bytes.length - i) + 1;
    for (let j = 0; j < len; j++) out += B64[(n >> (18 - 6 * j)) & 63];
  }
  return out;
};
/** base64url → 문자열. 형식이 틀리거나 UTF-8이 아니면 예외 */
const fromB64Url = (s: string): string => {
  if (s.length % 4 === 1) throw new Error('base64 길이');
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const chunk = s.slice(i, i + 4);
    let n = 0;
    for (let j = 0; j < 4; j++) n = (n << 6) | (j < chunk.length ? B64.indexOf(chunk[j]!) : 0);
    bytes.push((n >> 16) & 255);
    if (chunk.length > 2) bytes.push((n >> 8) & 255);
    if (chunk.length > 3) bytes.push(n & 255);
  }
  return decodeURIComponent(bytes.map((b) => '%' + b.toString(16).padStart(2, '0')).join(''));
};

/** 커서 = base64url(JSON [name, id]) — 화면은 내용을 보지 않고 다음 요청에 그대로 돌려준다 */
export const encodeSearchCursor = (k: SearchCursorKey): string => toB64Url(utf8Bytes(JSON.stringify([k.name, k.id])));

export function decodeSearchCursor(cursor: string): { ok: true; after: SearchCursorKey } | RuleFail {
  const bad = fail('VALIDATION_MALFORMED', 'cursor', '목록 위치(cursor)를 읽을 수 없습니다');
  if (cursor.length === 0 || cursor.length > SEARCH_CURSOR_MAX || !/^[A-Za-z0-9_-]+$/.test(cursor)) return bad;
  let v: unknown;
  try { v = JSON.parse(fromB64Url(cursor)); } catch { return bad; }
  if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== 'string' || typeof v[1] !== 'string' || v[1] === '') return bad;
  return { ok: true, after: { name: v[0], id: v[1] } };
}

const toInt = (v: string | number | undefined): number | null | undefined => {
  if (v === undefined || v === '') return undefined;
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  return /^\d+$/.test(v) ? Number(v) : null;
};

export type PagePlan =
  | { ok: true; kind: 'offset'; offset: number; limit: number }
  | { ok: true; kind: 'keyset'; after: SearchCursorKey; limit: number };

/** 쪽 계획 — 쪽(1부터) · 쪽 크기(기본 50 · 최대 200) · 커서. OFFSET은 1만 건까지, 그 뒤는 커서(키셋) */
export function planPage(p: { page?: string | number; limit?: string | number; cursor?: string }): PagePlan | RuleFail {
  const rawLimit = toInt(p.limit);
  const limit = rawLimit === undefined ? SEARCH_LIMIT_DEFAULT : rawLimit;
  if (limit === null || limit < 1 || limit > SEARCH_LIMIT_MAX) return fail('VALIDATION_FORMAT', 'limit', `쪽 크기는 1 ~ ${SEARCH_LIMIT_MAX} 사이 정수입니다`);
  const rawPage = toInt(p.page);
  const page = rawPage === undefined ? 1 : rawPage;
  if (page === null || page < 1) return fail('VALIDATION_FORMAT', 'page', '쪽은 1 이상 정수입니다');
  if (p.cursor !== undefined && p.cursor !== '') {
    if (page > 1) return fail('VALIDATION_FORMAT', 'cursor', '쪽(page)과 목록 위치(cursor)는 함께 줄 수 없습니다');
    const c = decodeSearchCursor(p.cursor);
    return c.ok ? { ok: true, kind: 'keyset', after: c.after, limit } : c;
  }
  const offset = (page - 1) * limit;
  if (offset + limit > SEARCH_OFFSET_MAX) return fail('VALIDATION_FORMAT', 'page', `${SEARCH_OFFSET_MAX.toLocaleString('en-US')}건 뒤는 목록 위치(cursor)로 넘깁니다`);
  return { ok: true, kind: 'offset', offset, limit };
}

/** 상세 경로 종류 — 모르는 값이면 null(BE: 404가 아니라 400 VALIDATION_FORMAT) */
export const parseDictKind = (v: string | undefined): DictKind | null => ((DICT_KINDS as readonly string[]).includes(v ?? '') ? (v as DictKind) : null);

/**
 * 검색 필터 — kind = all | 종류, src = all | common | org. 사전은 서버에 하나라 사용자 · 프로젝트 사전 선택값이 없다(ST-R01).
 * opts.list(TP4001-01) — match=list는 planSearch 계획의 list.q 칸별 일치를 총건수 · 쪽 나누기 전에 거는 서버만 true로 켠다(T-P4-002).
 * 켜지 않으면(기본) match=list는 VALIDATION_FORMAT field match — 거르지 않은 전체 목록이 나가지 않게 막는다
 */
export function parseSearchFilters(p: { kind?: string; src?: string; match?: string }, opts: { list?: boolean } = {}): { ok: true; kind: DictSearchKind; src: DictSearchSrc; match: DictSearchMatchRule } | RuleFail {
  const kind = p.kind || 'all';
  if (kind !== 'all' && !parseDictKind(kind)) return fail('VALIDATION_FORMAT', 'kind', `종류는 all · ${DICT_KINDS.join(' · ')} 중 하나입니다`);
  const src = p.src || 'all';
  if (src !== 'all' && !(DICT_SRC as readonly string[]).includes(src)) return fail('VALIDATION_FORMAT', 'src', '출처는 all · common · org 중 하나입니다');
  // 생략만 기본값 auto — 빈 값(match=)은 400(F-766)
  const match = p.match === undefined ? 'auto' : p.match;
  if (!(DICT_SEARCH_MATCH as readonly string[]).includes(match)) return fail('VALIDATION_FORMAT', 'match', '일치 방식은 auto · contains · name · list 중 하나입니다');
  if (match === 'list' && !isCommonCodeList(kind, src)) return fail('VALIDATION_FORMAT', 'match', '일치 방식 list는 공통 행정표준코드 목록(kind=code · src=common)에서만 씁니다');
  if (match === 'list' && opts.list !== true) return fail('VALIDATION_FORMAT', 'match', '일치 방식 list는 아직 받지 않습니다 — 칸별 일치를 총건수 · 쪽 나누기 전에 거는 서버에서만 씁니다');
  return { ok: true, kind: kind as DictSearchKind, src: src as DictSearchSrc, match: match as DictSearchMatchRule };
}

/* ---------- 공통표준 코드 목록(std-common.html 행정표준코드 탭 — T-P4-001 · F-1262, BH-std-common-004 ~ 008) ---------- */

/** @neodb/domain COMMON_CODE_ORG_NONE · COMMON_CODE_ORG_MAX · COMMON_CODE_PARTS 사본(파일 머리 주석과 같은 이유) — p4-001 시험이 같은지 본다 */
export const COMMON_CODE_RULE = { orgNone: '-', orgMax: 100, parts: ['p', 'f'] as const } as const;
export type CommonCodePartRule = (typeof COMMON_CODE_RULE.parts)[number];
const isCommonCodeList = (kind: string | undefined, src: string | undefined): boolean => kind === 'code' && src === 'common';

/**
 * 공통 코드 목록 질의 — org = 소관기관(‘-’ = 표기 없음, 100자까지) · part = 원문 칩(p 일부 · f 전체). 빈 값은 생략과 같다.
 * 두 칸은 kind=code · src=common 검색에만 — 다른 조합에 값을 주면 VALIDATION_FORMAT(그 칸).
 */
export function parseCommonCodeFilters(p: { kind?: string; src?: string; org?: string; part?: string }): { ok: true; org: string | null; part: CommonCodePartRule | null } | RuleFail {
  const F = (field: string, reason: string) => fail('VALIDATION_FORMAT', field, reason);
  const org = p.org ? p.org.normalize('NFC').trim() : '';
  const part = p.part || '';
  const list = isCommonCodeList(p.kind, p.src);
  if (org && !list) return F('org', '소관기관 조건은 공통 행정표준코드 목록(kind=code · src=common)에서만 씁니다');
  if (part && !list) return F('part', '원문 조건은 공통 행정표준코드 목록(kind=code · src=common)에서만 씁니다');
  if ([...org].length > COMMON_CODE_RULE.orgMax) return F('org', `소관기관은 ${COMMON_CODE_RULE.orgMax}자까지입니다`);
  if (part && !(COMMON_CODE_RULE.parts as readonly string[]).includes(part)) return F('part', '원문 조건은 p(원문 일부) · f(원문 전체) 중 하나입니다');
  return { ok: true, org: org || null, part: (part || null) as CommonCodePartRule | null };
}

/** 전각 공백(U+3000) */
const IDEO_SPACE = String.fromCharCode(0x3000);
/** 목업 listMatch normQ — NFC · 전각 영숫자 · 기호 → 반각 · 전각 공백 → 공백 · 소문자 · 앞뒤 공백 제거(NFKC는 초성 자모가 바뀌어 쓰지 않는다) */
const normList = (s: string | null | undefined): string =>
  String(s ?? '').normalize('NFC').replace(/[！-～]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replaceAll(IDEO_SPACE, ' ').toLowerCase().trim();
const JAMO_ONLY = /^[ㄱ-ㅎ]+$/u;

/**
 * 목록 표준 L-2 ‘name’ 갈래(목업 app.js listMatch(q, fields, 'name')) — 단어(공백으로 나눔)마다 한 칸 안에서 일치, 모든 단어 AND,
 * 여러 단어면 붙여 쓴 검색어가 한 칸에 맞아도 일치. 단어 비교: 초성만이면 칸의 초성에 포함 · 한 단어 2글자 이하면 앞 두 칸(이름 · 약어)의 앞부분 ·
 * 그 밖은 칸(또는 칸의 공백을 지운 값)에 포함. 공통 코드 목록 칸 = 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어(BH-std-common-005).
 */
export function listMatchName(q: string, fields: ReadonlyArray<string | null | undefined>): boolean {
  const words = normList(q).split(/\s+/u).filter(Boolean);
  if (!words.length) return true;
  const fs = fields.map(normList), fsNs = fs.map((f) => f.replace(/\s+/gu, ''));
  const one = (w: string): boolean => {
    if (JAMO_ONLY.test(w)) return fs.some((f) => chosungOf(f).includes(w));
    if (words.length === 1 && [...w].length <= 2) return fs.slice(0, 2).some((f) => f.startsWith(w));
    return fs.some((f, i) => f.includes(w) || fsNs[i]!.includes(w));
  };
  if (words.length > 1 && one(words.join(''))) return true;
  return words.every(one);
}

/**
 * 목록 머리 집계(@neodb/domain CommonCodeSummary 모양). 모집단(TP4001-02) = **호출자가 열람할 수 있는** 공통 행정표준코드 전체 —
 * 열람할 수 없는 시스템의 전용 코드(scope system · targetSystem이 opts.hideSystems에 있음 — 사전 목록 · 상세 · 내려받기와 같은 기준)는 빼고 센다.
 * 검색어 · 소관기관 · 원문 조건과는 상관없다(같은 열람 범위면 늘 같은 값). 소관기관 빈 값 · null = 표기 없음(org null, 맨 끝)
 */
export function commonCodeSummary(
  codes: ReadonlyArray<{ orgName: string | null; partial: boolean; linkedTermCount: number; scope?: 'common' | 'system'; targetSystem?: string | null }>,
  opts: { hideSystems: readonly string[] },
): {
  codes: number; partial: number; full: number; linkedTerms: number; orgs: Array<{ org: string | null; count: number }>;
} {
  const by = new Map<string | null, number>();
  if (!opts || !Array.isArray(opts.hideSystems)) throw new TypeError('commonCodeSummary — 열람 범위(hideSystems)를 넘겨야 합니다');
  const hide = new Set(opts.hideSystems);
  const seen = codes.filter((c) => !(c.scope === 'system' && c.targetSystem != null && hide.has(c.targetSystem)));
  let partial = 0, linkedTerms = 0;
  for (const c of seen) {
    const org = c.orgName && c.orgName.trim() ? c.orgName.trim() : null;
    by.set(org, (by.get(org) ?? 0) + 1);
    if (c.partial) partial++;
    linkedTerms += c.linkedTermCount;
  }
  const orgs = [...by.entries()].map(([org, count]) => ({ org, count }))
    .sort((a, b) => (a.org === null ? 1 : b.org === null ? -1 : a.org.localeCompare(b.org, 'ko')));
  return { codes: seen.length, partial, full: seen.length - partial, linkedTerms, orgs };
}

/* ---------- 필터 팝오버 조건(T-P3-007 · F-305 · F-819) — 목업 dictionary.html f-pop · condState 키 그대로 ---------- */

/** 상태 칩(목업 data-st): pending = 신청 중(진행 중 신청이 걸림) · mine = 내 신청 중 · needFix = 보완 필요(반려 표시가 걸린 내 신청) · retired = 사용 중지 · unused = 안 씀(유효인데 모델에서 쓰지 않음) */
export const SEARCH_ST = ['pending', 'mine', 'needFix', 'retired', 'unused'] as const;
export type SearchSt = (typeof SEARCH_ST)[number];
/** 정렬 — rank = 검색 순위(기본, 빈 검색은 이름 순) · recent = 최근 변경 순(변경일 내림차순 · id — 목업 빈 검색 ‘최근 변경’) */
export const SEARCH_SORT = ['rank', 'recent'] as const;
export type SearchSort = (typeof SEARCH_SORT)[number];
/** 변경일 필터(일) — 목업 since 7 · 30 */
export const SEARCH_SINCE_DAYS = [7, 30] as const;
/** 도메인 그룹 · 적용 범위 값 상한(id · 시스템 코드) */
const COND_ID_MAX = 64;
const COND_ID_RE = /^[\x21-\x7e]+$/;

/** 필터 팝오버 질의 칸(검색 API 질의 이름 = 목업 condState 키). 종류 · 출처 · 일치 방식은 parseSearchFilters */
export interface SearchFilterInput {
  st?: string;
  dg?: string;
  fscope?: string;
  fcha?: string | number;
  since?: string | number;
  flen?: string;
  fdom?: string;
  disc?: string;
  sort?: string;
}
export interface SearchConditions {
  ok: true;
  /** 상태 칩 — null = 전체 */
  st: SearchSt | null;
  /** 도메인 그룹 id(dict.domain_groups.id) — 도메인 · 그 도메인을 쓰는 용어 · 코드 */
  dg: string | null;
  /** 적용 범위 — '' 아님: 'only-sys' 또는 시스템 코드(@neodb/rules scopeFilterMatches) */
  fscope: string | null;
  /** 제정 차수 n(enactRoundNo가 n인 항목) */
  fcha: number | null;
  /** 최근 n일 안에 바뀐 항목(한국 날짜 기준 — dictChangeSince와 같은 셈) */
  since: 7 | 30 | null;
  /** 도메인 길이 범위(양끝 포함 — 목업 0-10 · 11-100 · 101-99999). 길이 없는 항목은 빠진다 */
  flen: { lo: number; hi: number } | null;
  /** 도메인 연결 — y = 용어의 도메인이 사전에 있음 · n = 없음(용어만 남는다) */
  fdom: 'y' | 'n' | null;
  /** 원본 폐기 항목 포함(기본 false — 목업 fdisc) */
  disc: boolean;
  sort: SearchSort;
}

const posInt = (v: string | number): number | null => {
  const s = String(v);
  return /^[1-9][0-9]{0,8}$/.test(s) ? Number(s) : null;
};

/** 필터 팝오버 조건 해석 — 칸이 없으면 null(전체). 빈 값은 생략과 같다(fcha · flen 제외 — 값이 필요한 칸은 빈 값이 400) */
export function parseSearchConditions(p: SearchFilterInput): SearchConditions | RuleFail {
  const F = (field: string, reason: string) => fail('VALIDATION_FORMAT', field, reason);
  const st = p.st || null;
  if (st !== null && !(SEARCH_ST as readonly string[]).includes(st)) return F('st', `상태는 ${SEARCH_ST.join(' · ')} 중 하나입니다`);
  const dg = p.dg || null;
  if (dg !== null && (dg.length > COND_ID_MAX || !COND_ID_RE.test(dg))) return F('dg', `도메인 그룹은 ${COND_ID_MAX}자까지 빈칸 없는 id입니다`);
  const fscope = p.fscope || null;
  if (fscope !== null && (fscope.length > COND_ID_MAX || !COND_ID_RE.test(fscope))) return F('fscope', `적용 범위는 only-sys 또는 ${COND_ID_MAX}자까지 시스템 코드입니다`);
  let fcha: number | null = null;
  if (p.fcha !== undefined) {
    fcha = posInt(p.fcha);
    if (fcha === null) return F('fcha', '제정 차수는 1 이상 정수입니다');
  }
  let since: 7 | 30 | null = null;
  if (p.since !== undefined && p.since !== '') {
    const n = Number(p.since);
    if (!(SEARCH_SINCE_DAYS as readonly number[]).includes(n) || String(n) !== String(p.since)) return F('since', '변경일은 7 · 30(일) 중 하나입니다');
    since = n as 7 | 30;
  }
  let flen: { lo: number; hi: number } | null = null;
  if (p.flen !== undefined) {
    const m = /^(0|[1-9][0-9]{0,8})-(0|[1-9][0-9]{0,8})$/.exec(p.flen);
    if (!m || +m[1]! > +m[2]!) return F('flen', '길이는 ‘하한-상한’(0 이상 정수, 하한 ≤ 상한)입니다');
    flen = { lo: +m[1]!, hi: +m[2]! };
  }
  const fdom = p.fdom || null;
  if (fdom !== null && fdom !== 'y' && fdom !== 'n') return F('fdom', '도메인 연결은 y · n 중 하나입니다');
  if (p.disc !== undefined && p.disc !== '' && p.disc !== '1' && p.disc !== '0') return F('disc', '원본 폐기 포함은 1 · 0 중 하나입니다');
  const sort = p.sort || 'rank';
  if (!(SEARCH_SORT as readonly string[]).includes(sort)) return F('sort', `정렬은 ${SEARCH_SORT.join(' · ')} 중 하나입니다`);
  return { ok: true, st: st as SearchSt | null, dg, fscope, fcha, since, flen, fdom: fdom as 'y' | 'n' | null, disc: p.disc === '1', sort: sort as SearchSort };
}

/** 제정 차수 번호(목업 chaN) — 원문 앞의 숫자(‘8차(2025.11)’ → 8 · 기관 공표 차수 ‘12’ → 12), 숫자가 없으면 null(필터에서 빠진다) */
export function enactRoundNo(raw: string | null | undefined): number | null {
  const m = /^(\d+)/.exec(String(raw ?? ''));
  return m && +m[1]! > 0 ? +m[1]! : null;
}

/* ---------- 공백(F-371 · F-400) ---------- */

/**
 * 공백 글자 — 목업(JS 정규식 \s)과 같은 집합: \t \n \v \f \r 공백 · U+00A0(NBSP) · U+1680 · U+2000 ~ U+200A · U+2028 · U+2029 · U+202F · U+205F · U+3000 · U+FEFF.
 * PostgreSQL `\s` · `[[:space:]]`는 로캘에 따라 NBSP 등을 빼므로(PG 18 en_US.utf8 실측 — F-400) SQL은 이 글자들로 만든 대괄호 식(`[${SEARCH_SPACE_CHARS}]`)을 매개변수로 쓴다.
 */
export const SEARCH_SPACE_CHARS = String.fromCharCode(0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, ...Array.from({ length: 11 }, (_, i) => 0x2000 + i), 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff);
/** SQL regexp_replace 패턴(대괄호 식) — 공백 글자를 지울 때 */
export const SEARCH_SPACE_CLASS = `[${SEARCH_SPACE_CHARS}]`;
/** 공백을 모두 지운 값(붙여 찾기 — 목업 has의 띄어쓰기 흡수) */
export const compactSpaces = (s: string): string => s.replace(/\s/gu, '');
