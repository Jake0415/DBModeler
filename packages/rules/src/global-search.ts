import { SEARCH_PREFIX_MAX_LEN, type ModelVersionState } from '@neodb/domain';

/**
 * 전체 검색(Ctrl+K) 판정(T-P3-011 → 014 · 708) — 목업 app.js gsearchOpen 2967줄. 계약 조각 search.openapi.json.
 * 결재 문서 = 문서 번호 · 제목, 모델 = 엔터티 · 속성의 이름 · 물리명. 사전 · 화면 묶음은 화면이 채운다(dict 검색 API · 화면 목록).
 */

const lenOf = (s: string): number => [...s].length;

/** 일치 — 2글자 이하는 앞부분 일치, 3글자 이상은 포함(대소문자 무시). 빈 검색어는 아무것도 맞지 않는다 */
export function globalSearchMatches(q: string, value: string | null | undefined): boolean {
  const k = q.trim().toUpperCase();
  if (!k || !value) return false;
  const v = value.toUpperCase();
  return lenOf(k) <= SEARCH_PREFIX_MAX_LEN ? v.startsWith(k) : v.includes(k);
}

/** 같은 규칙의 SQL ILIKE 조건값(이스케이프 문자 = 기본 \) — 빈 검색어는 null. attr_idx · entity_idx의 trigram 색인을 탄다 */
export function globalSearchLike(q: string): string | null {
  const k = q.trim();
  if (!k) return null;
  const lit = k.replace(/[\\%_]/g, (c) => `\\${c}`);
  return lenOf(k) <= SEARCH_PREFIX_MAX_LEN ? `${lit}%` : `%${lit}%`;
}

/** 영역의 버전 하나 — seen = 결재 중(review)일 때 이 사람이 그 문서를 볼 수 있는지(canUserSeeDoc) */
export interface SearchVersion { ver: number; state: ModelVersionState; seen: boolean }

/**
 * 그 영역에서 찾을 버전 — 가장 높은 버전. 결재 중인데 볼 수 없으면 마지막 확정본(§13.2 · 목업 FC-10 areaView), 그것도 없으면 null(영역이 빠진다).
 * 영역 자체의 열람(model.view · 조회 범위 · 지운 영역 제외)은 부르는 쪽이 먼저 거른다.
 */
export function searchVersionOf(versions: readonly SearchVersion[]): number | null {
  const ok = versions.filter((v) => v.state !== 'review' || v.seen).map((v) => v.ver);
  return ok.length ? Math.max(...ok) : null;
}
