import type { DocType, Step } from './index.js';

/**
 * 전체 검색(Ctrl+K) API 계약(T-P3-011 → 서버 014 · 화면 708) — contract/fragments/search.openapi.json. 목업 app.js 2967 ~ 2985줄.
 * 서버가 찾는 것은 결재 문서 · 모델 둘. 표준 사전은 사전 검색 API, 화면 묶음은 화면이 채운다. 일치 · 버전 고르기 = @neodb/rules global-search.
 */
export const GLOBAL_SEARCH_GROUPS = ['doc', 'model'] as const;
export type GlobalSearchGroup = (typeof GLOBAL_SEARCH_GROUPS)[number];
/** doc · model = 묶음을 고르지 않았을 때 묶음마다 상한(창 한 화면 — BH-_shell-022), max = 한 묶음을 쪽으로 넘길 때 limit 상한, q = 검색어 길이 상한 */
export const GLOBAL_SEARCH_LIMITS = { doc: 5, model: 8, max: 50, q: 100, cursor: 500 } as const;

export interface GlobalSearchDocHit { id: string; title: string; type: DocType; step: Step }
/** attrId · attrName이 null이면 엔터티 줄. 주소 = 모델 ?area=<areaId>&focus=<entityId> */
export interface GlobalSearchModelHit {
  areaId: string; areaName: string; systemCode: string; ver: number; entityId: string; entityName: string; entityPhys: string; attrId: string | null; attrName: string | null; attrPhys: string | null;
}
export interface GlobalSearchPage<T> { items: T[]; nextCursor: string | null }
/** 고르지 않은 묶음은 null */
export interface GlobalSearchResult { docs: GlobalSearchPage<GlobalSearchDocHit> | null; models: GlobalSearchPage<GlobalSearchModelHit> | null }

export interface GlobalSearchQuery { q: string; groups: GlobalSearchGroup[]; limit: Record<GlobalSearchGroup, number>; cursor: string | null }
export type GlobalSearchParsed = { ok: true; query: GlobalSearchQuery } | { ok: false; code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_FORMAT'; field: 'q' | 'group' | 'limit' | 'cursor' };

/** 쿼리 문자열 → 요청. cursor는 group을 고른 때만(묶음 하나의 다음 쪽) */
export function parseGlobalSearchQuery(p: Readonly<Record<string, unknown>>): GlobalSearchParsed {
  const bad = (field: 'q' | 'group' | 'limit' | 'cursor', code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_FORMAT' = 'VALIDATION_FORMAT'): GlobalSearchParsed => ({ ok: false, code, field });
  const q = p.q;
  if (q === undefined || q === null || (typeof q === 'string' && !q.trim())) return bad('q', 'VALIDATION_REQUIRED_INPUT');
  if (typeof q !== 'string' || q.trim().length > GLOBAL_SEARCH_LIMITS.q) return bad('q');
  const group = p.group === undefined ? null : GLOBAL_SEARCH_GROUPS.find((g) => g === p.group);
  if (group === undefined) return bad('group');
  let limit = { doc: GLOBAL_SEARCH_LIMITS.doc as number, model: GLOBAL_SEARCH_LIMITS.model as number };
  if (p.limit !== undefined) {
    const n = typeof p.limit === 'string' && /^\d{1,3}$/.test(p.limit) ? Number(p.limit) : 0;
    if (n < 1 || n > GLOBAL_SEARCH_LIMITS.max) return bad('limit');
    limit = { doc: n, model: n };
  }
  if (p.cursor !== undefined && (!group || typeof p.cursor !== 'string' || !p.cursor || p.cursor.length > GLOBAL_SEARCH_LIMITS.cursor)) return bad('cursor');
  return { ok: true, query: { q: q.trim(), groups: group ? [group] : [...GLOBAL_SEARCH_GROUPS], limit, cursor: (p.cursor as string | undefined) ?? null } };
}
