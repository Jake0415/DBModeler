/**
 * 표준 사전 변경 내역(SC-16) 규칙 — 주소(q · a · per · unpub) ↔ 화면 상태 ↔ 목록 질의(dictionaryListChanges) · 결과 줄 · 빈 상태 · 이어 받기 · 행 칸.
 * 목업 docs/ux/mockups/dict-history.html 45 ~ 52줄(주소 읽기) · 60줄(L 필터) · 65 ~ 70줄(결과 줄 · 칩 · 주소 맞추기) · 72 ~ 80줄(행 · 빈 상태).
 * - 종류 a는 목업 값 그대로 한글(추가 · 변경 · 미사용 · 공표) — 계약 act(add · change · retire · publish)로 바꿔 보낸다
 * - 화면은 거르지 않는다(검색 정규화 · 종류 · 기간 모두 서버) — q는 앞뒤 공백만 뗀다
 * - F-367: 사전 상세 history 항목과 목록 DictChange를 한 보기 모델(ChangeView)로 — 행 그리기는 하나
 */
import type { DictChange, DictChangePage, DictChangePublishRow, DictHistoryEntry, DictionaryListChangesData, DictKind } from '@neodb/api-client';
import { DICT_CHANGE_LIMIT_DEFAULT, DICT_CHANGE_PERIOD_NAME, SEARCH_OFFSET_MAX, type DictChangeField, type DictChangePeriod } from '@neodb/domain';
import { dictChangeFields } from '@neodb/rules';
import { fmtAt } from '../audit/rows';
import { BASKET_KIND_NAME, type BasketKind } from '../dictionary/request/basket';

export type Act = '' | '추가' | '변경' | '미사용' | '공표';
export type Per = DictChangePeriod;
export interface HistoryFilters {
  q: string;
  a: Act;
  per: Per;
}
export type ListQuery = NonNullable<DictionaryListChangesData['query']>;
type ApiAct = NonNullable<ListQuery['act']>;

export const DEFAULT_HISTORY: HistoryFilters = { q: '', a: '', per: '30' };
/** 종류 칩 — 목업 28줄(값 · 글자) */
export const ACT_CHIPS: ReadonlyArray<readonly [Act, string]> = [
  ['', '전체'],
  ['추가', '추가'],
  ['변경', '변경'],
  ['미사용', '사용 중지'],
  ['공표', '공표'],
];
export const ACT_OF: Readonly<Record<Act, ApiAct>> = { '': 'all', 추가: 'add', 변경: 'change', 미사용: 'retire', 공표: 'publish' };
/** 기간 — 목업 30줄 순서, 이름은 @neodb/domain */
export const PERS: readonly Per[] = ['7', '30', 'pub', 'all'];
export const PN = DICT_CHANGE_PERIOD_NAME;
export const PAGE_LIMIT = DICT_CHANGE_LIMIT_DEFAULT;
/** 10,000건 상한 — 서버 400(parseDictChangeQuery field page) 문구와 같은 글 */
export const CAP_TEXT = `${SEARCH_OFFSET_MAX.toLocaleString('en-US')}건 뒤는 기간 · 검색으로 좁혀 보세요`;

const OWNED = ['q', 'a', 'per', 'unpub'] as const;
const isAct = (v: string | null): v is Act => v !== null && ACT_CHIPS.some(([a]) => a === v);
const isPer = (v: string | null): v is Per => v !== null && (PERS as readonly string[]).includes(v);

/** 주소 → 상태(목업 45 ~ 52줄). ?unpub=1이면 직전 공표 이후, per는 알려진 값만(30 · 모르는 값 · 빈 값 = 30) */
export function readHistory(search: string): HistoryFilters {
  const p = new URLSearchParams(search);
  const a = p.get('a');
  const per = p.get('per');
  return { q: p.get('q') ?? '', a: isAct(a) && a ? a : '', per: p.get('unpub') ? 'pub' : isPer(per) ? per : '30' };
}

/** 상태 → 주소 검색 부분(목업 67줄 urlSync) — 이 화면 키만, 30일 · 빈 값은 생략, unpub은 지운다, 다른 키는 남긴다(L-3) */
export function writeHistory(search: string, f: HistoryFilters): string {
  const p = new URLSearchParams(search);
  for (const k of OWNED) p.delete(k);
  const q = f.q.trim();
  if (q) p.set('q', q);
  if (f.a) p.set('a', f.a);
  if (f.per !== '30') p.set('per', f.per);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** 목록 질의 — 검색어는 trim만(정규화는 서버), 비면 보내지 않는다 */
export function listQuery(f: HistoryFilters, page: number): ListQuery {
  const out: ListQuery = { act: ACT_OF[f.a], per: f.per, page, limit: PAGE_LIMIT };
  const q = f.q.trim();
  if (q) out.q = q;
  return out;
}

export const isFiltered = (f: HistoryFilters): boolean => !!f.a || !!f.q.trim();
/** 검색 칩 글자 — 목업 65줄(< > & " 를 뺀 검색어) */
export const searchChip = (q: string): string => `검색: ${q.trim().replace(/[<>&"]/g, '')}`;

/** 결과 줄 앞 글 — 응답 건수로(받은 행 수로 세지 않음) */
export const countText = (p: Pick<DictChangePage, 'total' | 'base'>, filtered: boolean): string => (filtered ? `${p.base}건 중 ${p.total}건` : `${p.total}건`);

/**
 * 빈 상태 — none(조건 때문 019) · period(기간 안에 없음 020) · first(아예 없음 018) · null(빈 결과 아님).
 * 서버가 기간 밖 전체 건수를 따로 주지 않아 first는 전체 기간 + 조건 없음 + 0건일 때만(조정자 결정 2026-12-08).
 */
export type Empty = 'first' | 'none' | 'period' | null;
export function emptyKind(p: Pick<DictChangePage, 'total'>, f: HistoryFilters): Empty {
  if (p.total > 0) return null;
  if (isFiltered(f)) return 'none';
  return f.per === 'all' ? 'first' : 'period';
}

/** 강조할 공표 차수 — ?pub=<차수> 또는 #pub-<차수>(감사 로그 등에서, BH-dict-history-021). 없거나 1 이상 정수가 아니면 0 */
export function pubOf(search: string, hash: string): number {
  const v = new URLSearchParams(search).get('pub') ?? /^#pub-(\d+)$/.exec(hash)?.[1] ?? '';
  const n = /^\d{1,10}$/.test(v) ? Number(v) : 0;
  return n <= 2147483647 ? n : 0;
}

/** 화면 행 — 변경 또는 공표 */
export type PageRow = { change: DictChange; pub?: undefined } | { pub: DictChangePublishRow; change?: undefined };
/** 한 쪽의 변경(items)과 공표 행(publishRows — pos 자리)을 시각 순 한 줄로 합친다 */
export function mergeRows(p: Pick<DictChangePage, 'items' | 'publishRows'>): PageRow[] {
  const pubs = new Map((p.publishRows ?? []).map((r) => [r.pos, r]));
  const rest = [...p.items];
  const out: PageRow[] = [];
  const n = p.items.length + pubs.size;
  for (let i = 0; i < n; i++) {
    const pub = pubs.get(i);
    const change = pub ? undefined : rest.shift();
    if (pub) out.push({ pub });
    else if (change) out.push({ change });
  }
  return out;
}

/** 다음 쪽 — 첫 쪽(page — 공표 행으로 열면 가운데 쪽일 수 있다) + 받은 쪽 수, 받은 행(공표 행 포함) ≥ total이거나 빈 쪽이면 끝. 다음 쪽이 1만 건 상한을 넘으면 요청하지 않고 capped */
export function nextPageOf(pages: ReadonlyArray<Pick<DictChangePage, 'items' | 'total' | 'publishRows' | 'page'>>, limit = PAGE_LIMIT): { next: number | undefined; capped: boolean } {
  const lastPage = pages[pages.length - 1];
  if (!lastPage) return { next: 1, capped: false };
  const before = (pages[0]?.page ?? 1) - 1;
  const count = (p: (typeof pages)[number]) => p.items.length + (p.publishRows?.length ?? 0);
  const got = before * limit + pages.reduce((n, p) => n + count(p), 0);
  if (got >= lastPage.total || count(lastPage) === 0) return { next: undefined, capped: false };
  const next = before + pages.length + 1;
  if ((next - 1) * limit + limit > SEARCH_OFFSET_MAX) return { next: undefined, capped: true };
  return { next, capped: false };
}

/** 한 보기 모델 — 목록 DictChange와 사전 상세 history 항목(F-367)이 같은 칸으로 */
export interface ChangeView {
  at: string;
  act: DictChange['act'];
  item: string;
  itemId: string | null;
  /** 사전 항목 종류 + 도메인분류(class — 서버는 주지만 OpenAPI 형에는 아직 없다) */
  kind: BasketKind | null;
  origin: DictChange['origin'] | null;
  ver: number | null;
  fields: DictChangeField[];
  docId: string;
  /** 상세 history의 문서 제목(목록에는 없음) */
  title: string | null;
  by: string | null;
  byName: string | null;
  pub: number | null;
  /** 상세 history의 처리 사유(D-091 덧붙임 24 — 목록에는 없음) */
  why?: string | null;
  /** 상세 history의 원래 이전 값 — 빈 문자열 · NULL 구분용(목업 dictionary.html 377, 목록에는 없음) */
  rawBefore?: Record<string, unknown> | null;
}

export function fromListChange(c: DictChange): ChangeView {
  return { at: c.at, act: c.act, item: c.item, itemId: c.itemId, kind: c.kind, origin: c.origin, ver: c.ver ?? null, fields: c.fields, docId: c.docId, title: null, by: c.by, byName: c.byName, pub: c.pub };
}

const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/**
 * 사전 상세(dictionaryGetItem) history 항목(생성 타입 DictHistoryEntry — F-823) → 보기 모델(F-367).
 * op → act · before/after → fields(@neodb/rules dictChangeFields — 목록과 같은 규칙) · item = after.name(없으면 before.name) · itemId = after.id ?? before.id.
 * before · after 스냅샷 안의 칸은 계약이 자유 object라 이름 · id만 글자인지 본다.
 */
export function fromDetailHistory(h: DictHistoryEntry, kind: DictKind): ChangeView {
  const { before, after } = h;
  return {
    at: h.at,
    act: h.op,
    item: str(after?.name) ?? str(before?.name) ?? '',
    itemId: str(after?.id) ?? str(before?.id),
    kind,
    origin: h.origin ?? null,
    ver: h.ver,
    fields: dictChangeFields(before, after),
    docId: h.docId,
    title: h.title,
    by: h.by,
    byName: h.byName,
    pub: h.pub ?? null,
    why: h.why,
    rawBefore: before,
  };
}

export interface HistoryRowView {
  at: string;
  item: string;
  itemId: string | null;
  kind: string;
  badge: { text: string; cls: string };
  origin: string;
  ver: string;
  fields: Array<{ label: string; before: string; after: string }>;
  /** 내용이 없을 때(추가 등) 보일 글 */
  empty: string;
  doc: { text: string; href: string | null };
  by: string;
  pub: string;
  /** 처리 사유(없으면 빈 문자열) */
  why: string;
}

/** 변경 배지 — 목업 78줄(사용 중지 회색 · 그 밖 초록), delete는 목업에 없어 조정자 결정(‘삭제’ · 위험 배지) */
const BADGE: Readonly<Record<DictChange['act'], { text: string; cls: string }>> = {
  add: { text: '추가', cls: 'badge b-success' },
  change: { text: '변경', cls: 'badge b-success' },
  retire: { text: '사용 중지', cls: 'badge' },
  delete: { text: '삭제', cls: 'badge b-danger' },
};
/** 반영 구분 — 목업 59줄 originOf(공표 · 초기 적재는 W1 원천에 없음) */
const ORIGIN: Readonly<Record<DictChange['origin'], string>> = { approved: '사용자 변경 승인', direct: '데이터 보완' };
const EMPTY_VALUE = '(빈 값)';

/**
 * 이전 값 글자 — 상세 history는 원래 값으로 빈 문자열 ‘(빈 문자열)’ · NULL ‘(NULL)’을 구분한다(목업 dictionary.html 377, BH-dictionary-085).
 * 원래 값이 없으면(목록 DictChange) 예전처럼 ‘(빈 값)’.
 */
function beforeText(raw: Record<string, unknown> | null | undefined, f: DictChangeField): string {
  if (raw && Object.prototype.hasOwnProperty.call(raw, f.field)) {
    const v = raw[f.field];
    if (v === null) return '(NULL)';
    if (v === '') return '(빈 문자열)';
  }
  return f.before === '' ? EMPTY_VALUE : f.before;
}

/** 보기 모델 → 화면 칸. 값은 바꾸지 않고 글자로만(BH-022 — 그리는 쪽도 JSX 글자). 도메인분류의 그룹 id만 groupName으로 이름을 찾는다 */
export function toRow(v: ChangeView, groupName?: (id: string) => string): HistoryRowView {
  const isClass = v.kind === 'class';
  const shown = (f: DictChangeField): DictChangeField => (isClass && groupName && f.field === 'groupId' ? { ...f, before: f.before && groupName(f.before), after: f.after && groupName(f.after) } : f);
  return {
    at: v.at ? fmtAt(v.at) : '—',
    item: v.item,
    itemId: v.itemId,
    kind: v.kind ? BASKET_KIND_NAME[v.kind] : '—',
    badge: BADGE[v.act],
    origin: v.origin ? ORIGIN[v.origin] : '—',
    ver: v.ver === null ? '—' : `V${v.ver}`,
    fields: v.fields.map(shown).map((f) => ({ label: f.label, before: beforeText(v.rawBefore, f), after: f.after === '' ? EMPTY_VALUE : f.after })),
    empty: '—',
    doc: v.docId ? { text: v.docId, href: `/approvals?doc=${encodeURIComponent(v.docId)}` } : { text: '—', href: null },
    by: v.byName ?? v.by ?? '—',
    // 도메인분류는 공표 대상이 아니다(서버 CSV도 빈 칸)
    pub: isClass ? '—' : v.pub ? `${v.pub}차` : '미공표',
    why: v.why ?? '',
  };
}
