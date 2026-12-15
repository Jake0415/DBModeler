/**
 * DB 카탈로그 연결(T-P5-207) — 시스템 홈 요약 ‘DB 카탈로그’ 칸 · 산출물 카드가 함께 쓰는 순수 규칙(목업 system.html 123 ~ 124줄 · outputs.html 106 ~ 108줄).
 * 숫자는 서버(dbcatGetSystemSummary · dbcatListOutputs) 그대로, 화면은 글 · 링크만 만든다.
 */
import type { DbcatSystemSummary } from '@neodb/api-client';
import { fmtAt } from '../db-catalog/rules';

/** 비율 → ‘n.n%’(없으면 ‘—’) — 목업 Number(rate).toFixed(1) + '%' */
export const pctText = (rate: number | null | undefined): string => (rate == null || !Number.isFinite(Number(rate)) ? '—' : `${Number(rate).toFixed(1)}%`);

/** ISO → KST 날짜 ‘YYYY-MM-DD’(목업 판 일자 S0.day) */
export const kstDate = (iso: string): string => fmtAt(iso).slice(0, 10);

/**
 * 카탈로그 연결 화면의 질의 실패 — HTTP 상태를 지닌다(TP5207-01). 403(dbcat.view 회수 · 조회 범위 밖 — FORBIDDEN · FORBIDDEN_SCOPE)은
 * 일반 실패(‘불러오지 못함’ · 다시 시도)가 아니라 권한 안내 + 액션 흐리게(05-c2 §7 · dbcatGetAreaSummary 계약).
 */
export class CatFetchError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export const isCatDenied = (e: unknown): boolean => e instanceof CatFetchError && e.status === 403;
export const CAT_DENIED = 'DB 카탈로그를 볼 권한이 없습니다';

/** DB 카탈로그 화면 주소 — 원천 · 판을 넘긴다(목업 cat = db-catalog.html?system=…&src=…&snap=…) */
export function catHref(code: string, src?: string | null, snap?: string | null, tab?: 'match' | 'conform'): string {
  const p = new URLSearchParams({ system: code });
  if (src) p.set('src', src);
  if (snap) p.set('snap', snap);
  if (tab) p.set('tab', tab);
  return `/db-catalog?${p.toString()}`;
}

export type CatCell =
  | { kind: 'nosrc' }
  | { kind: 'nosnap'; start: string }
  | { kind: 'ok'; match: string; conform: string; env: string; day: string; staleDays: number | null; matchHref: string; conformHref: string };

/** 요약 칸 상태(BH-system-075) — 원천 없음 · 판 없음 · 숫자. 14일 넘으면 staleDays = 지난 날 수(서버 stale · days) */
export function catCellOf(code: string, s: DbcatSystemSummary): CatCell {
  if (!s.source) return { kind: 'nosrc' };
  if (!s.snapshot) return { kind: 'nosnap', start: catHref(code, s.source.id) };
  return {
    kind: 'ok',
    match: pctText(s.match?.rate),
    conform: pctText(s.conform?.rate),
    env: s.source.env,
    day: kstDate(s.snapshot.collectedAt),
    staleDays: s.stale && s.days != null ? s.days : null,
    matchHref: catHref(code, s.source.id, s.snapshot.id, 'match'),
    conformHref: catHref(code, s.source.id, s.snapshot.id, 'conform'),
  };
}
