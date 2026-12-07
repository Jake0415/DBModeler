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
export const SEARCH_RULE_NUMBERS = {
  countCap: 1000,
  prefixMaxLen: 2,
  offsetMax: 10_000,
  limitDefault: 50,
  limitMax: 200,
  queryMax: 100,
  cursorMax: 1024,
} as const;
const {
  countCap: SEARCH_COUNT_CAP,
  prefixMaxLen: SEARCH_PREFIX_MAX_LEN,
  offsetMax: SEARCH_OFFSET_MAX,
  limitDefault: SEARCH_LIMIT_DEFAULT,
  limitMax: SEARCH_LIMIT_MAX,
  queryMax: SEARCH_QUERY_MAX,
  cursorMax: SEARCH_CURSOR_MAX,
} = SEARCH_RULE_NUMBERS;
export const DICT_KINDS_RULE: readonly DictKind[] = DICT_KINDS;
export const DICT_SRC_RULE: readonly string[] = DICT_SRC;

/**
 * 사전 검색 규칙(T-P2-101) — 23-performance-spike §6-1 #1. 입력을 명시적으로 받는 순수 함수(DB 없음).
 * BE(T-P2-102)는 planSearch · planPage 결과를 그대로 SQL로 옮긴다:
 *   text 모드    = name LIKE like  OR  abbr LIKE abbrLike(있을 때)   — contains는 ILIKE(gin_trgm_ops), prefix는 LIKE(text_pattern_ops)
 *   chosung 모드 = chosung LIKE like
 *   모든 LIKE는 기본 이스케이프 문자(역슬래시)를 쓴다 — escapeLike가 % _ \ 를 감쌌다.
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

export type SearchPlan =
  | { mode: 'all'; countCap: null }
  | {
      mode: 'prefix' | 'contains';
      /** text = 이름 · 약어 열, chosung = 초성 열 */
      on: 'text' | 'chosung';
      q: string;
      /** 이름(text) 또는 초성(chosung) 열 LIKE 패턴 — 이스케이프됨 */
      like: string;
      /** 약어 열 LIKE 패턴(대문자) — 약어에 올 수 없는 글자가 있거나 초성 모드면 null */
      abbrLike: string | null;
      countCap: number;
    };

/** 모드 판정 — 빈 검색 = 전체 · 2글자 이하 = 앞부분 일치 · 3글자 이상 = 부분 일치 · 초성만 = 초성 열. q는 normalizeSearchQuery 결과 */
export function planSearch(q: string): SearchPlan {
  if (q === '') return { mode: 'all', countCap: null };
  const mode = [...q].length <= SEARCH_PREFIX_MAX_LEN ? 'prefix' : 'contains';
  const wrap = (s: string) => (mode === 'prefix' ? `${escapeLike(s)}%` : `%${escapeLike(s)}%`);
  if (isChosungOnly(q)) return { mode, on: 'chosung', q, like: wrap(q), abbrLike: null, countCap: SEARCH_COUNT_CAP };
  return { mode, on: 'text', q, like: wrap(q), abbrLike: ABBR_CHARS.test(q) ? wrap(q.toUpperCase()) : null, countCap: SEARCH_COUNT_CAP };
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

/** 검색 필터 — kind = all | 종류, src = all | common | org. 사전은 서버에 하나라 사용자 · 프로젝트 사전 선택값이 없다(ST-R01) */
export function parseSearchFilters(p: { kind?: string; src?: string }): { ok: true; kind: DictSearchKind; src: DictSearchSrc } | RuleFail {
  const kind = p.kind || 'all';
  if (kind !== 'all' && !parseDictKind(kind)) return fail('VALIDATION_FORMAT', 'kind', `종류는 all · ${DICT_KINDS.join(' · ')} 중 하나입니다`);
  const src = p.src || 'all';
  if (src !== 'all' && !(DICT_SRC as readonly string[]).includes(src)) return fail('VALIDATION_FORMAT', 'src', '출처는 all · common · org 중 하나입니다');
  return { ok: true, kind: kind as DictSearchKind, src: src as DictSearchSrc };
}
