import { HttpStatus } from '@nestjs/common';
import { SEARCH_OFFSET_MAX, SEARCH_WORDS_MAX, type DictKind, type DictSearchKind, type DictSearchSrc, type ErrorCode } from '@neodb/domain';
import { encodeSearchCursor, normalizeSearchQuery, parseCommonCodeFilters, parseDictKind, parseSearchConditions, parseSearchFilters, planPage, planSearch, type PagePlan, type RuleFail, type SearchConditions, type SearchPlan } from '@neodb/rules';
import { AppError } from '../common/errors.js';

/** 검색 입력을 판정한 결과 — 규칙(@neodb/rules)의 계획을 그대로 담는다(규칙을 다시 만들지 않는다) */
export interface DictSearchQuery {
  plan: SearchPlan;
  kind: DictSearchKind;
  src: DictSearchSrc;
  page: Extract<PagePlan, { ok: true }>;
  /** 필터 팝오버 조건(T-P3-008 · F-305 · F-819 — @neodb/rules parseSearchConditions 결과) */
  cond: Omit<SearchConditions, 'ok'>;
  /** 공통 행정표준코드 목록 조건(T-P4-002 · F-1262, @neodb/rules parseCommonCodeFilters) — org '-' = 소관기관 표기 없음. kind=code · src=common 밖에서는 늘 null */
  common: { org: string | null; part: 'p' | 'f' | null };
  /** 빈 검색 키셋 위치 — cursor를 줬을 때만(TP2102-02: 정렬 키 (name, id, kind)) */
  after: DictCursorKey | null;
}

/**
 * 빈 검색 정렬 키 — (name, id, kind). 표마다 PK가 따로라 이름 · id만으로는 전역 유일하지 않다(TP2102-02).
 * cursor는 규칙(encodeSearchCursor — base64url(JSON [name, id]))의 형식 그대로 쓰고, id 칸에 '종류:id'를 담는다(종류 값에는 ':'가 없다).
 */
export interface DictCursorKey { name: string; kind: DictKind; id: string }

export const encodeDictCursor = (k: DictCursorKey): string => encodeSearchCursor({ name: k.name, id: `${k.kind}:${k.id}` });

/** 규칙이 읽은 cursor의 id 칸('종류:id') → 정렬 키. 틀리면 null(400 VALIDATION_MALFORMED) */
export function dictCursorKey(after: { name: string; id: string }): DictCursorKey | null {
  const i = after.id.indexOf(':');
  const kind = i > 0 ? parseDictKind(after.id.slice(0, i)) : null;
  const id = after.id.slice(i + 1);
  return kind && id ? { name: after.name, kind, id } : null;
}

/** 400 다음 행동 — 칸마다(디자인 가이드 §11.2: 무엇을 안 했나 · 왜 · 어떻게) */
function nextStep(field: string, reason: string): string {
  if (field === 'q') return /자까지/.test(reason) ? '검색어를 줄여 다시 입력하세요' : '검색어를 고쳐 다시 입력하세요';
  if (field === 'cursor') return '처음 쪽부터 다시 검색하세요';
  return '조건을 고쳐 다시 검색하세요';
}
const searchFail = (code: ErrorCode, field: string, reason: string, detail?: unknown) =>
  new AppError(HttpStatus.BAD_REQUEST, code, `검색하지 않았습니다. ${reason}. ${nextStep(field, reason)}`, field, detail);
/** 쪽 상한(10,000건) 오류인가 — 일반 쪽 형식 오류와 갈라 detail로 싣는다(F-406: 화면은 상한 응답에만 상한 안내) */
export const isPageCapFail = (f: RuleFail): boolean => f.field === 'page' && /건 뒤/u.test(f.reason);
export const PAGE_CAP_DETAIL = { reason: 'pageCap', cap: SEARCH_OFFSET_MAX } as const;
const fromRule = (f: RuleFail) => searchFail(f.code, f.field, f.reason, isPageCapFail(f) ? PAGE_CAP_DETAIL : undefined);

/** 질의 값 하나 — 문자열 · 없음만. 같은 칸을 여러 번 주면(배열) 400 VALIDATION_MALFORMED */
function one(raw: Record<string, unknown>, key: string): string | undefined {
  const v = raw[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw searchFail('VALIDATION_MALFORMED', key, `${key} 값을 하나만 주어야 합니다`);
  return v;
}

/**
 * F-302 — 단어는 SEARCH_WORDS_MAX(5)개까지만 남긴다(넘는 단어는 버림). planSearch는 넘는 단어를 마지막 단어에 붙여
 * 단어마다 맞는 항목이 빠지므로(rules dict-search.ts planSearch — 정정은 F-303 보고), 부르기 전에 여기서 자른다. q는 정규화(공백 하나) 뒤 값.
 */
export const keepWords = (q: string): string => q.split(' ').slice(0, SEARCH_WORDS_MAX).join(' ');

/** 컬럼 코드 그룹 후보 질의(T-P3-902 — 조각 dictionaryListCodeGroups). 칸 · 길이가 틀리면 400 VALIDATION_FORMAT(field = 칸) */
export function parseCodeGroupsQuery(raw: Record<string, unknown>): { system: string; domain?: string; term?: string; q?: string } {
  const bad = (k: string) => new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FORMAT', '목록을 불러오지 않았습니다. 요청 형식이 맞지 않습니다. 조건을 고쳐 다시 불러오세요', k);
  const max = { system: 64, domain: 128, term: 128, q: 100 } as const;
  const out: Record<string, string> = {};
  for (const k of Object.keys(raw)) if (!(k in max)) throw bad(k);
  for (const [k, n] of Object.entries(max)) {
    const v = raw[k];
    if (v === undefined) continue;
    if (typeof v !== 'string' || [...v].length > n || v.includes(String.fromCharCode(0))) throw bad(k);
    if (v.trim()) out[k] = v.trim();
  }
  if (!out.system) throw bad('system');
  return out as { system: string };
}

/** 검색 질의(문자열) → 계획. 틀리면 400(VALIDATION_FORMAT · VALIDATION_MALFORMED + field). 05 계약 dictionarySearchItems */
export function parseSearchQuery(raw: Record<string, unknown>): DictSearchQuery {
  const n = normalizeSearchQuery(one(raw, 'q'));
  if (!n.ok) throw fromRule(n);
  // match=list(TP4001-01) — 칸별 일치를 총건수 · 쪽 나누기 전에 거는 서버(dict.service search · listIds)라 켠다
  const f = parseSearchFilters({ kind: one(raw, 'kind'), src: one(raw, 'src'), match: one(raw, 'match') }, { list: true });
  if (!f.ok) throw fromRule(f);
  // 공통 행정표준코드 목록 조건(T-P4-002 · F-1262) — 소관기관 · 원문(kind=code · src=common에만)
  const cc = parseCommonCodeFilters({ kind: one(raw, 'kind'), src: one(raw, 'src'), org: one(raw, 'org'), part: one(raw, 'part') });
  if (!cc.ok) throw fromRule(cc);
  // 필터 팝오버 조건(T-P3-008) — 규칙(parseSearchConditions)이 판정한다. disc 빈 값은 계약(0 · 1 · 생략만 — F-934)대로 여기서 400
  const disc = one(raw, 'disc');
  if (disc === '') throw searchFail('VALIDATION_FORMAT', 'disc', '원본 폐기 포함은 1 · 0 중 하나입니다');
  const c = parseSearchConditions({
    st: one(raw, 'st'), dg: one(raw, 'dg'), fscope: one(raw, 'fscope'), fcha: one(raw, 'fcha'), since: one(raw, 'since'),
    flen: one(raw, 'flen'), fdom: one(raw, 'fdom'), disc, sort: one(raw, 'sort'),
  });
  if (!c.ok) throw fromRule(c);
  const { ok: _ok, ...cond } = c;
  const cursor = one(raw, 'cursor');
  // D-032 — 검색어가 있으면 순위 정렬이라 cursor(이름 · 종류 · id 키셋)가 순서를 담지 못한다: page로만 넘긴다
  if (n.q !== '' && cursor) throw searchFail('VALIDATION_FORMAT', 'cursor', '검색어가 있으면 목록 위치(cursor)를 쓰지 않고 쪽(page)으로 넘깁니다');
  // 최근 변경 순(sort=recent)도 키셋이 이름 순이라 cursor를 쓰지 않는다 — page로만
  if (cond.sort === 'recent' && cursor) throw searchFail('VALIDATION_FORMAT', 'cursor', '최근 변경 순은 목록 위치(cursor)를 쓰지 않고 쪽(page)으로 넘깁니다');
  const page = planPage({ page: one(raw, 'page'), limit: one(raw, 'limit'), cursor });
  if (!page.ok) throw fromRule(page);
  let after: DictCursorKey | null = null;
  if (page.kind === 'keyset') {
    after = dictCursorKey(page.after);
    if (!after) throw searchFail('VALIDATION_MALFORMED', 'cursor', '목록 위치(cursor)를 읽을 수 없습니다');
  }
  // D-085 — match=contains(모델 화면 사전 탭 · 자동완성)는 길이와 상관없이 이름 · 약어 포함 일치. auto는 지금 계획 그대로(사전 화면)
  return { plan: planSearch(keepWords(n.q), { match: f.match }), kind: f.kind, src: f.src, cond, common: { org: cc.org, part: cc.part }, page, after };
}

const ID_MAX = 64;
const openFail = (field: string, reason: string) => new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_FORMAT', `열지 않았습니다. ${reason}. 목록에서 항목을 다시 고르세요`, field);

/** 상세 경로 — 모르는 종류는 404가 아니라 400 VALIDATION_FORMAT(field kind), id는 1 ~ 64자 */
/** 항목 버전(경로 ver — 이력의 V 번호, T-P3-056) — 1 ~ int4 최댓값 정수 글자만 */
export function parseItemVer(ver: string): number {
  const n = /^[1-9]\d{0,9}$/.test(ver) ? Number(ver) : NaN;
  if (!Number.isSafeInteger(n) || n > 2147483647) throw openFail('ver', '항목 버전 형식이 맞지 않습니다');
  return n;
}

export function parseItemParams(kind: string, id: string): { kind: DictKind; id: string } {
  const k = parseDictKind(kind);
  if (!k) throw openFail('kind', '사전 항목 종류를 알 수 없습니다');
  if (id.length < 1 || id.length > ID_MAX) throw openFail('id', '사전 항목 id 형식이 맞지 않습니다');
  return { kind: k, id };
}
