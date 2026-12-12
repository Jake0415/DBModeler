/**
 * 공통표준 · 행정표준코드(SC-18) — 판 표기 · 적재 이력 행 · 주소(tab · q · sel · code). 목업 std-common.html 208줄(drawHead) · 458줄(drawHist) · 472줄(탭).
 * 판 목록은 dictionaryListCommonEditions(최신 판이 먼저, current = true). 새 판 신청 문서 행은 newEdition.ts batchHist가 만든다.
 */
import type { CommonEdition } from '@neodb/api-client';
import { COMMON_CODE_ORG_MAX, COMMON_CODE_PARTS, type CommonCodePart } from '@neodb/domain';

/** 판 = 제정 차수 — ‘8차(2025.11)’(FB-6) */
export const editionLabel = (e: Pick<CommonEdition, 'round' | 'ver'>): string => `${e.round}차(${e.ver})`;

const currentOf = (list: readonly CommonEdition[]) => list.find((e) => e.current) ?? list[0] ?? null;

/** 머리 배지 — ‘공통표준 8차(2025.11)’ */
export const headBadge = (list: readonly CommonEdition[]): string => {
  const c = currentOf(list);
  return `공통표준 ${c ? editionLabel(c) : '—'}`;
};

/** 이전 판 — 현재 판 바로 다음(오래된) 판. 판이 하나면 없음(처음 적재 판) */
export function prevEdition(list: readonly CommonEdition[]): CommonEdition | null {
  const c = currentOf(list);
  if (!c) return null;
  return list[list.indexOf(c) + 1] ?? null;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export interface HistRow {
  ver: string;
  kind: '초기 적재' | '보관 판' | '새 판 반영';
  state: string;
  at: string;
  by: string;
  content: string;
}

/**
 * 적재 이력 행 — 최신 판부터. 맨 아래(가장 오래된 판)는 ‘초기 적재 · 시스템’(현재 판 / 이전 판),
 * 그 밖의 지난 판은 ‘보관 판 · 이전 판 · 읽기 전용’(적재일 ~ 다음 판 적재일), 반영된 현재 판은 ‘새 판 반영 · 현재 판’.
 */
export function histRows(list: readonly CommonEdition[]): HistRow[] {
  return list.map((e, i) => {
    const counts = `단어 ${fmt(e.words)} · 용어 ${fmt(e.terms)} · 도메인 ${fmt(e.domains)}`;
    const at = e.loadedAt.slice(0, 10);
    if (i === list.length - 1) return { ver: editionLabel(e), kind: '초기 적재', state: e.current ? '현재 판' : '이전 판', at, by: '시스템', content: `${counts} · 행정표준코드 ${fmt(e.codes)}` };
    if (e.current) return { ver: editionLabel(e), kind: '새 판 반영', state: '현재 판', at, by: '—', content: counts };
    const until = list[i - 1]?.loadedAt.slice(0, 10) ?? '';
    return { ver: editionLabel(e), kind: '보관 판', state: '이전 판 · 읽기 전용', at: `${at} ~ ${until}`, by: '—', content: counts };
  });
}

/** 이 판을 반영한 결재 문서 — 처음 적재한 판 · 볼 수 없는 문서는 null */
export const editionDoc = (e: CommonEdition | undefined): string | null => e?.docId ?? null;
/** 이 판의 다음 판(최신 판이 먼저인 목록) — 지금 판이면 없음 */
export function nextEdition(list: readonly CommonEdition[], ver: string): CommonEdition | null {
  const i = list.findIndex((e) => e.ver === ver);
  return i > 0 ? list[i - 1]! : null;
}

export type StdTab ='codes' | 'new' | 'hist';
const TABS: readonly StdTab[] = ['codes', 'new', 'hist'];
export interface StdState {
  tab: StdTab;
  q: string;
  sel: string;
  /** 소관기관 고르기(BH-std-common-006 — '-' = 표기 없음, 빈 값 = 전체) */
  org?: string;
  /** 원문 칩(BH-std-common-007 — p 원문 일부 · f 원문 전체, 빈 값 = 전체) */
  part?: '' | CommonCodePart;
}

/** 주소 → 상태. ?code=는 사전 상세 [원문 보기]의 sel 별칭(sel이 있으면 sel) */
export function readStd(search: string): StdState {
  const p = new URLSearchParams(search);
  const t = p.get('tab');
  const part = p.get('part') ?? '';
  return {
    tab: (TABS as readonly string[]).includes(t ?? '') ? (t as StdTab) : 'codes',
    q: p.get('q') ?? '',
    sel: p.get('sel') ?? p.get('code') ?? '',
    org: (p.get('org') ?? '').trim().slice(0, COMMON_CODE_ORG_MAX),
    part: (COMMON_CODE_PARTS as readonly string[]).includes(part) ? (part as CommonCodePart) : '',
  };
}

/** 상태 → 주소. 이 화면 키(tab · q · org · part · sel · code)만 다시 쓰고 다른 키는 둔다 — code는 sel로 옮겨 적는다 */
export function writeStd(search: string, s: StdState): string {
  const p = new URLSearchParams(search);
  for (const k of ['tab', 'q', 'org', 'part', 'sel', 'code']) p.delete(k);
  if (s.tab !== 'codes') p.set('tab', s.tab);
  if (s.q.trim()) p.set('q', s.q.trim());
  if (s.org) p.set('org', s.org);
  if (s.part) p.set('part', s.part);
  if (s.sel) p.set('sel', s.sel);
  const out = p.toString();
  return out ? `?${out}` : '';
}
