/**
 * 표준 사전 통합 검색(SC-10) 조건 — 주소(q · kind · src · sel) ↔ 화면 상태 ↔ 목록 질의(dictionarySearchItems) · 건수 줄 문구를 한 곳에서.
 * 목업 dictionary.html 340 ~ 344줄(condState · syncUrl · applyCond — 이 목록 키만 바꾸고 다른 키는 둔다, L-3) · 313줄(결과 줄) · 263줄(강조).
 * 계약 질의 칸은 q · kind · src · page · limit · cursor뿐이다 — 목업의 상태 · 그룹 · 변경일 등 팝오버 필터는 계약이 없어 만들지 않는다.
 * 검색 판정(2글자 이하 앞부분 · 초성 · 여러 단어)과 순서는 서버 몫이다 — 화면은 다시 거르거나 정렬하지 않는다(F-298).
 */
import { DICT_KINDS, DICT_SRC, SEARCH_LIMIT_MAX, SEARCH_OFFSET_MAX, SEARCH_WORDS_MAX, searchCapMessage, type DictKind, type DictSrc } from '@neodb/domain';
import { isChosungOnly } from '@neodb/rules';

export interface Cond {
  q: string;
  kind: '' | DictKind;
  src: '' | DictSrc;
}
export const DEFAULT_COND: Cond = { q: '', kind: '', src: '' };
/** 쪽 크기 — 계약 최대(200). 표 끝에 닿으면 nextCursor로 이어 받는다(L-7) */
export const PAGE_LIMIT = SEARCH_LIMIT_MAX;

/** 이 목록이 쓰는 주소 키(L-3) — 목업 OWN 중 계약이 있는 것만. 나머지(st · dg · all …)는 읽지도 지우지도 않는다 */
const OWNED = ['q', 'kind', 'src', 'sel'] as const;
/** 주소의 출처 글자 — 목업은 ‘공통 · 기관’(std-common.html의 [사전에서 공통 항목 보기] = ?src=공통) */
const SRC_URL: Record<DictSrc, string> = { common: '공통', org: '기관' };

const toKind = (v: string | null): Cond['kind'] => ((DICT_KINDS as readonly string[]).includes(v ?? '') ? (v as DictKind) : '');
function toSrc(v: string | null): Cond['src'] {
  if (v === null) return '';
  if ((DICT_SRC as readonly string[]).includes(v)) return v as DictSrc;
  const hit = (Object.entries(SRC_URL) as Array<[DictSrc, string]>).find(([, t]) => t === v);
  return hit ? hit[0] : '';
}

/** 주소 → 조건 · 선택 항목 */
export function readCond(search: string): { cond: Cond; sel: string } {
  const p = new URLSearchParams(search);
  return { cond: { q: p.get('q') ?? '', kind: toKind(p.get('kind')), src: toSrc(p.get('src')) }, sel: p.get('sel') ?? '' };
}

/** 조건 → 주소 키(기본값은 뺀다) — 저장한 검색의 조건 · 링크도 이 모양 */
export function condParams(c: Cond): Record<string, string> {
  const o: Record<string, string> = {};
  const q = c.q.trim();
  if (q) o.q = q;
  if (c.kind) o.kind = c.kind;
  if (c.src) o.src = SRC_URL[c.src];
  return o;
}

/** 조건 · 선택 → 주소 검색 부분. 이 목록 키만 다시 쓰고 다른 키(as · ret · 해시 등)는 둔다 */
export function writeCond(search: string, c: Cond, sel: string): string {
  const p = new URLSearchParams(search);
  for (const k of OWNED) p.delete(k);
  for (const [k, v] of Object.entries(condParams(c))) p.set(k, v);
  if (sel) p.set('sel', sel);
  const s = p.toString();
  return s ? `?${s}` : '';
}

export const condCount = (c: Cond): number => Object.keys(condParams(c)).length;
export const isFiltered = (c: Cond): boolean => condCount(c) > 0;

/** 이어 받기 위치 — 첫 쪽은 { page: 1, cursor: null } */
export interface PageParam {
  page: number;
  cursor: string | null;
}
export const FIRST_PAGE: PageParam = { page: 1, cursor: null };
type Query = { q?: string; kind?: DictKind; src?: DictSrc; limit: number; page?: number; cursor?: string };

/** 목록 질의 — 빈 검색 = 전체(ST-R03), 전체 종류 · 출처는 보내지 않는다. 검색어는 앞뒤 공백만 뗀다(정규화는 서버). page는 2쪽부터만 */
export function searchQuery(c: Cond, at: PageParam = FIRST_PAGE): Query {
  const out: Query = { limit: PAGE_LIMIT };
  const q = c.q.trim();
  if (q) out.q = q;
  if (c.kind) out.kind = c.kind;
  if (c.src) out.src = c.src;
  if (at.page > 1) out.page = at.page;
  if (at.cursor) out.cursor = at.cursor;
  return out;
}

/** OFFSET으로 갈 수 있는 마지막 쪽 — (page − 1) × limit + limit ≤ 10,000(계약 page 설명) */
const LAST_PAGE = Math.floor(SEARCH_OFFSET_MAX / PAGE_LIMIT);

/**
 * 다음 쪽(D-032) — 빈 검색은 앞 응답의 nextCursor(키셋), 검색어가 있으면 순위를 cursor에 담지 못해 page + 1(nextCursor는 늘 null).
 * 받은 쪽이 쪽 크기보다 짧거나, 받은 행이 총건수(상한 1,000)에 닿거나, OFFSET 끝 쪽이면 끝(undefined).
 */
export function nextParam(c: Cond, last: { items: readonly unknown[]; total: number; nextCursor: string | null }, at: PageParam, loaded: number): PageParam | undefined {
  if (!c.q.trim()) return last.nextCursor ? { page: 1, cursor: last.nextCursor } : undefined;
  if (last.items.length < PAGE_LIMIT || loaded >= last.total || at.page >= LAST_PAGE) return undefined;
  return { page: at.page + 1, cursor: null };
}

const fmt = (n: number) => n.toLocaleString('en-US');

/** 건수 줄 앞 — 응답 total로(받은 행 수로 세지 않음). totalCapped면 상한 안내(23 §6-1) */
export function countText(p: { total: number; totalCapped: boolean }): { count: string; cap: string | null } {
  return { count: `${fmt(p.total)}건`, cap: p.totalCapped ? searchCapMessage() : null };
}

/** 화면 낭독기에 알릴 건수(L-5) */
export const liveText = (p: { total: number; totalCapped: boolean }): string => `${fmt(p.total)}건${p.totalCapped ? ' 이상' : ''}`;

/** 결과 줄 상황 문구 — 목업 313줄. mode는 서버가 고른 일치 방식(prefix = 2글자 이하 앞부분) */
export function contextText(c: Cond, mode: 'all' | 'prefix' | 'contains'): string {
  const q = c.q.trim();
  if (q) return `‘${q}’ 검색${isChosungOnly(q) ? ' (초성)' : mode === 'prefix' ? ' — 2글자 이하는 앞부분 일치로 찾습니다' : ''}`;
  return isFiltered(c) ? '필터 결과' : '전체 사전';
}

/** F-302 — 단어 수 상한을 넘으면 안내 한 줄(서버는 앞 5단어까지만 쓰고 넘는 단어는 버린다 — 계약 q 설명 정정, 조정자 답 3). 목업 없음 — 디자인 가이드 §11 형식 */
export function wordsNote(q: string): string | null {
  const n = q.trim().split(/\s+/).filter(Boolean).length;
  if (n <= SEARCH_WORDS_MAX) return null;
  return `검색어가 ${SEARCH_WORDS_MAX}단어를 넘어 앞 ${SEARCH_WORDS_MAX}단어로 찾았습니다`;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 강조 조각 — 목업 263줄 hl: 낱말마다 대소문자 무시, 초성 · 빈 검색은 강조 없음. 글자로만 그린다(HTML 아님) */
export function highlight(text: string, q: string): Array<{ text: string; mark: boolean }> {
  const ws = q.trim().split(/\s+/).filter(Boolean);
  if (!ws.length || isChosungOnly(q.trim())) return [{ text, mark: false }];
  const parts = text.split(new RegExp(`(${ws.map(esc).join('|')})`, 'gi'));
  return parts.map((t, i) => ({ text: t, mark: i % 2 === 1 })).filter((x) => x.text !== '');
}

/**
 * 일치 이유(목업 251 ~ 260줄 match1의 ‘mt’ 배지) — 응답에 맞은 칸이 없어 받은 칸(이름 · 약어 · 설명)으로만 가린다.
 * 이름으로 맞으면 없음, 셋 다 아니면 서버가 영문명 · 이음동의어 · 금칙어 등 다른 칸으로 찾은 것.
 */
export function matchNote(it: { name: string; abbr: string; description: string }, q: string): string | null {
  const s = q.trim();
  if (!s) return null;
  if (isChosungOnly(s)) return '초성';
  const ws = s.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (v: string) => {
    const l = v.toLowerCase();
    const nos = l.replace(/\s+/g, '');
    return ws.every((w) => l.includes(w) || nos.includes(w)) || nos.includes(ws.join(''));
  };
  if (has(it.name)) return null;
  if (has(it.abbr)) return '약어';
  if (has(it.description)) return '영문·설명';
  return '다른 칸';
}
