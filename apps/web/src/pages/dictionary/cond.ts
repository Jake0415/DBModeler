/**
 * 표준 사전 통합 검색(SC-10) 조건 — 주소(q · kind · src · sel) ↔ 화면 상태 ↔ 목록 질의(dictionarySearchItems) · 건수 줄 문구를 한 곳에서.
 * 목업 dictionary.html 340 ~ 344줄(condState · syncUrl · applyCond — 이 목록 키만 바꾸고 다른 키는 둔다, L-3) · 313줄(결과 줄) · 263줄(강조).
 * 필터 팝오버(목업 72 ~ 84줄 · F-305 · F-819): 상태 st · 도메인 그룹 dg · 적용 범위 fscope · 제정 차수 fcha · 변경일 since · 길이 flen · 도메인 연결 fdom ·
 * 원본 폐기 disc — 계약 질의 칸 그대로. 조건이 하나도 없으면 기관 사전 최근 변경 8건(목업 280 · 288줄 isRecent — sort=recent&src=org&limit=8), [전체 보기] = all=1.
 * 검색 판정(2글자 이하 앞부분 · 초성 · 여러 단어)과 순서는 서버 몫이다 — 화면은 다시 거르거나 정렬하지 않는다(F-298).
 */
import { DICT_KIND_NAME, DICT_KINDS, DICT_SRC, DICT_SRC_NAME, SEARCH_LIMIT_MAX, SEARCH_OFFSET_MAX, SEARCH_WORDS_MAX, searchCapMessage, type DictKind, type DictSrc } from '@neodb/domain';
import { isChosungOnly } from '@neodb/rules';

/** 상태 칩(계약 st) — 목업 data-st 글자(주소에 쓰는 값) · 칩 이름(stLabel) */
export const ST_KEYS = ['pending', 'mine', 'needFix', 'retired', 'unused'] as const;
export type StKey = (typeof ST_KEYS)[number];
export const ST_URL: Readonly<Record<StKey, string>> = { pending: '신청 중', mine: '내 신청 중', needFix: '보완 필요', retired: '미사용', unused: '안 씀' };
export const ST_LABEL: Readonly<Record<StKey, string>> = { pending: '신청 중', mine: '내 신청 중', needFix: '보완 필요', retired: '사용 중지', unused: '안 씀(모델에서)' };
/** 변경일 · 길이 · 도메인 연결 선택지 — 목업 79 ~ 81줄 글자 그대로 */
export const SINCE_OPTS: ReadonlyArray<readonly ['7' | '30', string]> = [
  ['7', '최근 7일'],
  ['30', '최근 30일'],
];
export const FLEN_OPTS: ReadonlyArray<readonly [string, string]> = [
  ['0-10', '10 이하'],
  ['11-100', '11~100'],
  ['101-99999', '101 이상'],
];
export const FDOM_OPTS: ReadonlyArray<readonly ['y' | 'n', string]> = [
  ['y', '연결됨'],
  ['n', '연결 없음·사전에 없음'],
];

export interface Cond {
  q: string;
  kind: '' | DictKind;
  src: '' | DictSrc;
  st?: StKey;
  /** 도메인 그룹 id */
  dg?: string;
  /** 적용 범위 — 시스템 코드(그 시스템 전용 + 기관 공통) · only-sys(시스템 전용만) */
  fscope?: string;
  /** 제정 차수(1 이상 정수 글자) */
  fcha?: string;
  since?: '7' | '30';
  /** 길이 범위 ‘하한-상한’ */
  flen?: string;
  fdom?: 'y' | 'n';
  /** 원본 폐기 포함 */
  disc?: boolean;
  /** [전체 보기] — 빈 검색이어도 최근 변경 대신 전체(목업 showAll) */
  all?: boolean;
}
export const DEFAULT_COND: Cond = { q: '', kind: '', src: '' };
/** 쪽 크기 — 계약 최대(200). 표 끝에 닿으면 nextCursor로 이어 받는다(L-7) */
export const PAGE_LIMIT = SEARCH_LIMIT_MAX;
/** 빈 검색 최근 변경 건수(목업 288줄 slice(0, 8)) */
export const RECENT_LIMIT = 8;

/** 이 목록이 쓰는 주소 키(L-3) — 목업 OWN 그대로. 다른 키(as · ret 등)는 읽지도 지우지도 않는다 */
const OWNED = ['q', 'kind', 'src', 'st', 'dg', 'since', 'flen', 'fdom', 'fscope', 'fcha', 'disc', 'all', 'sel'] as const;
/** 필터 팝오버 조건 키(칩 순서 = 목업 307 ~ 309줄) */
const FILTER_KEYS = ['dg', 'since', 'flen', 'fdom', 'fscope', 'fcha'] as const;
const ID_RE = /^[!-~]{1,64}$/;
const FLEN_RE = /^(0|[1-9][0-9]{0,8})-(0|[1-9][0-9]{0,8})$/;
/** 주소의 출처 글자 — 목업은 ‘공통 · 기관’(std-common.html의 [사전에서 공통 항목 보기] = ?src=공통) */
const SRC_URL: Record<DictSrc, string> = { common: '공통', org: '기관' };

const toKind = (v: string | null): Cond['kind'] => ((DICT_KINDS as readonly string[]).includes(v ?? '') ? (v as DictKind) : '');
function toSrc(v: string | null): Cond['src'] {
  if (v === null) return '';
  if ((DICT_SRC as readonly string[]).includes(v)) return v as DictSrc;
  const hit = (Object.entries(SRC_URL) as Array<[DictSrc, string]>).find(([, t]) => t === v);
  return hit ? hit[0] : '';
}

function toSt(v: string | null): StKey | undefined {
  if (!v) return undefined;
  if ((ST_KEYS as readonly string[]).includes(v)) return v as StKey;
  return ST_KEYS.find((k) => ST_URL[k] === v);
}
const flenOk = (v: string): boolean => {
  const m = FLEN_RE.exec(v);
  return !!m && +m[1]! <= +m[2]!;
};

/** 주소 → 조건 · 선택 항목. 꼴이 틀린 필터 값은 버린다(서버 400 대신 그 조건 없이) */
export function readCond(search: string): { cond: Cond; sel: string } {
  const p = new URLSearchParams(search);
  const c: Cond = { q: p.get('q') ?? '', kind: toKind(p.get('kind')), src: toSrc(p.get('src')) };
  const st = toSt(p.get('st'));
  if (st) c.st = st;
  const dg = p.get('dg') ?? '';
  if (ID_RE.test(dg)) c.dg = dg;
  const fscope = p.get('fscope') ?? '';
  if (ID_RE.test(fscope)) c.fscope = fscope;
  const fcha = p.get('fcha') ?? '';
  if (/^[1-9][0-9]{0,8}$/.test(fcha)) c.fcha = fcha;
  const since = p.get('since');
  if (since === '7' || since === '30') c.since = since;
  const flen = p.get('flen') ?? '';
  if (flenOk(flen)) c.flen = flen;
  const fdom = p.get('fdom');
  if (fdom === 'y' || fdom === 'n') c.fdom = fdom;
  if (p.get('disc') === '1') c.disc = true;
  if (p.get('all') === '1') c.all = true;
  return { cond: c, sel: p.get('sel') ?? '' };
}

/** 조건 → 주소 키(기본값은 뺀다) — 저장한 검색의 조건 · 링크도 이 모양 */
export function condParams(c: Cond): Record<string, string> {
  const o: Record<string, string> = {};
  const q = c.q.trim();
  if (q) o.q = q;
  if (c.kind) o.kind = c.kind;
  if (c.src) o.src = SRC_URL[c.src];
  if (c.st) o.st = ST_URL[c.st];
  for (const k of FILTER_KEYS) if (c[k]) o[k] = c[k];
  if (c.disc) o.disc = '1';
  if (c.all) o.all = '1';
  return o;
}

/** 필터 단추의 수(목업 310줄 — 검색어 칩을 뺀 조건: 출처 · 상태 · 팝오버 필터 · 원본 폐기) */
export const filterCount = (c: Cond): number => (c.src ? 1 : 0) + (c.st ? 1 : 0) + FILTER_KEYS.filter((k) => c[k]).length + (c.disc ? 1 : 0);

/** 빈 검색 최근 변경인가(목업 280줄 isRecent) — 검색어 · 전체 보기 · 종류 · 출처 · 상태 · 필터 · 원본 폐기가 모두 없을 때 */
export const isRecent = (c: Cond): boolean => !c.q.trim() && !c.all && !c.kind && filterCount(c) === 0;
/** 최근 변경 질의(계약 sort 설명 — 화면은 sort=recent&src=org&limit=8) */
export const recentQuery = () => ({ sort: 'recent' as const, src: 'org' as const, limit: RECENT_LIMIT });

export type ChipKey = 'q' | 'kind' | 'src' | 'st' | (typeof FILTER_KEYS)[number] | 'disc';
const LBL: Readonly<Record<(typeof FILTER_KEYS)[number], string>> = { dg: '도메인그룹', since: '변경일', flen: '길이', fdom: '도메인 연결', fscope: '적용 범위', fcha: '제정 차수' };
/** 제정 차수 선택지 글자(목업 238줄) */
export const fchaText = (n: string | number): string => `${n}차에 제정`;
/** 적용 범위 선택지 글자(목업 239줄) */
export const fscopeText = (v: string, systems: Readonly<Record<string, string>> = {}): string => (v === 'only-sys' ? '시스템 전용만' : `${systems[v] ?? v} 전용 + 기관 공통`);

/**
 * 결과 줄 조건 칩(목업 303 ~ 309줄) — [지울 키, 글자]. 종류는 목업에 칩이 없지만 지울 수 있게 둔다(기존 화면).
 * 그룹 · 시스템 이름을 모르면 id · 코드 그대로.
 */
export function condChips(c: Cond, names: { groups?: Readonly<Record<string, string>>; systems?: Readonly<Record<string, string>> }): Array<[ChipKey, string]> {
  const out: Array<[ChipKey, string]> = [];
  const q = c.q.trim();
  if (q) out.push(['q', `검색: ${q}`]);
  if (c.kind) out.push(['kind', `종류: ${DICT_KIND_NAME[c.kind]}`]);
  if (c.src) out.push(['src', `출처: ${DICT_SRC_NAME[c.src]}`]);
  if (c.st) out.push(['st', `상태: ${ST_LABEL[c.st]}`]);
  const text: Record<(typeof FILTER_KEYS)[number], (v: string) => string> = {
    dg: (v) => names.groups?.[v] ?? v,
    since: (v) => SINCE_OPTS.find(([k]) => k === v)?.[1] ?? v,
    flen: (v) => FLEN_OPTS.find(([k]) => k === v)?.[1] ?? v,
    fdom: (v) => FDOM_OPTS.find(([k]) => k === v)?.[1] ?? v,
    fscope: (v) => fscopeText(v, names.systems),
    fcha: fchaText,
  };
  for (const k of FILTER_KEYS) {
    const v = c[k];
    if (v) out.push([k, `${LBL[k]}: ${text[k](v)}`]);
  }
  if (c.disc) out.push(['disc', '원본 폐기 포함']);
  return out;
}

/** 조건 하나 지우기 — 칩 [x] */
export function clearKey(c: Cond, k: ChipKey | 'all'): Cond {
  if (k === 'all') return DEFAULT_COND;
  const n: Cond = { ...c };
  if (k === 'q' || k === 'kind' || k === 'src') n[k] = '';
  else delete n[k];
  return n;
}

/** 빈 결과의 [모두 지우기](목업 dictionary.html 322줄 clearAll + showAll) — 조건을 지우고 전체 사전(all=1), 최근 변경이 아니다 */
export const clearToAll = (): Cond => ({ ...DEFAULT_COND, all: true });

/** 조건 · 선택 → 주소 검색 부분. 이 목록 키만 다시 쓰고 다른 키(as · ret · 해시 등)는 둔다 */
export function writeCond(search: string, c: Cond, sel: string): string {
  const p = new URLSearchParams(search);
  for (const k of OWNED) p.delete(k);
  for (const [k, v] of Object.entries(condParams(c))) p.set(k, v);
  if (sel) p.set('sel', sel);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** 조건 수 — 저장한 검색 · 빈 결과 문구. [전체 보기](all)는 조건이 아니다 */
export const condCount = (c: Cond): number => Object.keys(condParams(c)).filter((k) => k !== 'all').length;
export const isFiltered = (c: Cond): boolean => condCount(c) > 0;

/** 이어 받기 위치 — 첫 쪽은 { page: 1, cursor: null } */
export interface PageParam {
  page: number;
  cursor: string | null;
}
export const FIRST_PAGE: PageParam = { page: 1, cursor: null };
type Query = {
  q?: string;
  kind?: DictKind;
  src?: DictSrc;
  limit: number;
  page?: number;
  cursor?: string;
  st?: StKey;
  dg?: string;
  fscope?: string;
  fcha?: number;
  since?: '7' | '30';
  flen?: string;
  fdom?: 'y' | 'n';
  disc?: '1';
};

/** 목록 질의 — 빈 검색 = 전체(ST-R03), 전체 종류 · 출처는 보내지 않는다. 검색어는 앞뒤 공백만 뗀다(정규화는 서버). page는 2쪽부터만 */
export function searchQuery(c: Cond, at: PageParam = FIRST_PAGE): Query {
  const out: Query = { limit: PAGE_LIMIT };
  const q = c.q.trim();
  if (q) out.q = q;
  if (c.kind) out.kind = c.kind;
  if (c.src) out.src = c.src;
  if (c.st) out.st = c.st;
  if (c.dg) out.dg = c.dg;
  if (c.fscope) out.fscope = c.fscope;
  if (c.fcha) out.fcha = Number(c.fcha);
  if (c.since) out.since = c.since;
  if (c.flen) out.flen = c.flen;
  if (c.fdom) out.fdom = c.fdom;
  if (c.disc) out.disc = '1';
  if (at.page > 1) out.page = at.page;
  if (at.cursor) out.cursor = at.cursor;
  return out;
}

/** OFFSET으로 갈 수 있는 마지막 쪽 — (page − 1) × limit + limit ≤ 10,000(계약 page 설명) */
const LAST_PAGE = Math.floor(SEARCH_OFFSET_MAX / PAGE_LIMIT);

/**
 * 다음 쪽(D-032) — 빈 검색은 앞 응답의 nextCursor(키셋), 검색어가 있으면 순위를 cursor에 담지 못해 page + 1(nextCursor는 늘 null).
 * 받은 쪽이 쪽 크기보다 짧거나, 받은 행이 총건수(상한 1,000)에 닿거나, OFFSET 끝 쪽이면 끝(undefined). 최근 변경(recent)은 8건 한 쪽뿐.
 */
export function nextParam(c: Cond, last: { items: readonly unknown[]; total: number; nextCursor: string | null }, at: PageParam, loaded: number, recent = false): PageParam | undefined {
  if (recent) return undefined;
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
  return isFiltered(c) ? '필터 결과' : '전체 사전(원본 폐기 · V0 삭제 보관 제외)';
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
