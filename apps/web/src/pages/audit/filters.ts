/**
 * 감사 로그(SC-58) 필터 — 주소(q · f · per) ↔ 화면 상태 ↔ 목록 질의(auditLogListEvents) 대응을 한 곳에서.
 * 목업 audit.html 70 · 71줄(KN · PN) · 74줄(주소 읽기 — 모르는 값은 기본) · 92줄(주소 맞추기 — per 30은 생략) · 85 ~ 89줄(건수 줄 · 빈 결과).
 * 기간: 화면 · 주소 per = 30 · 365 · 0(목업) ↔ API period = '30' · '365' · 'all'.
 */
import type { AuditEventPage, AuditLogListEventsData } from '@neodb/api-client';
import type { ApiError, AuditExportTooManyDetail } from '@neodb/domain';

export const KINDS = ['self', 'purge', 'appr', 'role', 'set', 'dict', 'model'] as const;
export type Kind = (typeof KINDS)[number];
export type Per = '30' | '365' | '0';
export interface Filters {
  q: string;
  f: Kind | '';
  per: Per;
}
type Counts = AuditEventPage['counts'];
export type ListQuery = NonNullable<AuditLogListEventsData['query']>;

/** 종류 이름 — 목업 70줄 */
export const KN: Record<Kind, string> = { self: '자기 승인', purge: '영구 삭제', appr: '결재', role: '역할·권한', set: '설정', dict: '사전 반영', model: '모델 확정' };
/** 기간 이름 — 목업 71줄 */
export const PN: Record<Per, string> = { 30: '최근 30일', 365: '최근 1년', 0: '전체 기간' };
/** 칩 6개(목업 29줄) · 더보기 2개(31줄) */
export const CHIP_KINDS: readonly Kind[] = ['self', 'purge', 'appr', 'role', 'set'];
export const MORE_KINDS: readonly Kind[] = ['dict', 'model'];
export const PERS: readonly Per[] = ['30', '365', '0'];

/**
 * 경로 가드 403의 need · what — 목업 45줄 글자 그대로. 역할 집합은 PERMS audit.view와 같아야 한다(시험이 묶음 — PERMS 순서는 목업과 다르다).
 */
export const AUDIT_NEED = 'DA · 기관 담당자 · Admin · 감리';
export const AUDIT_WHAT = '감사 로그';

export const DEFAULT_FILTERS: Filters = { q: '', f: '', per: '30' };
const OWNED = ['q', 'f', 'per'] as const;

const isKind = (v: string | null): v is Kind => v !== null && (KINDS as readonly string[]).includes(v);
const isPer = (v: string | null): v is Per => v !== null && (PERS as readonly string[]).includes(v);

export const periodOf = (p: Per): '30' | '365' | 'all' => (p === '0' ? 'all' : p);

/** 주소 → 필터. q는 글자 그대로, f · per는 알려진 값만(그 밖은 기본) */
export function readFilters(search: string): Filters {
  const p = new URLSearchParams(search);
  const f = p.get('f');
  const per = p.get('per');
  return { q: p.get('q') ?? '', f: isKind(f) ? f : '', per: isPer(per) ? per : '30' };
}

/** 필터 → 주소 검색 부분. 이 화면 키(q · f · per)만 쓰고 기본값은 지운다, 다른 키는 남긴다(L-3) */
export function writeFilters(search: string, f: Filters): string {
  const p = new URLSearchParams(search);
  for (const k of OWNED) p.delete(k);
  const q = f.q.trim();
  if (q) p.set('q', q);
  if (f.f) p.set('f', f.f);
  if (f.per !== '30') p.set('per', f.per);
  const s = p.toString();
  return s ? `?${s}` : '';
}

/** 목록 질의 — 검색어는 앞뒤 공백만 떼고(정규화는 서버), 비거나 전체면 보내지 않는다 */
export function listQuery(f: Filters): ListQuery {
  const out: ListQuery = { period: periodOf(f.per) };
  if (f.f) out.kind = f.f;
  const q = f.q.trim();
  if (q) out.q = q;
  out.limit = 50;
  return out;
}

export const isFiltered = (f: Filters): boolean => !!f.f || !!f.q.trim();

/** 빈 결과 — first(기록 없음, 필터보다 먼저) · none(필터 때문) · period(기간 때문) · null(빈 결과 아님) */
export type Empty = 'first' | 'none' | 'period' | null;
export function emptyKind(c: Counts, filtered: boolean): Empty {
  if (c.inPeriod + c.older === 0) return 'first';
  if (c.matched > 0) return null;
  return filtered ? 'none' : 'period';
}

/** 건수 줄의 앞 글 — 응답 counts로(받은 행 수로 세지 않음) */
export const countText = (c: Counts, filtered: boolean): string => (filtered ? `${c.inPeriod}건 중 ${c.matched}건` : `${c.matched}건`);

/* ---------- T-P4-206 감리 범위 · 내보내기 범위 표기 ---------- */

/** 응답 scope 칸(서버 판정 = rules auditScopeOf · auditScopeFilter) — 감리 보기 띠 · 내보내기 범위 표기 */
export type ViewScope = NonNullable<AuditEventPage['scope']>;

/**
 * 감리 보기 띠의 조회 범위 글 — 목업 54줄 sysNames(코드 → 이름, ‘전체’는 그대로, ‘, ’로 잇기 · 비면 ‘—’).
 * 응답 scope가 있으면 그 시스템(null = 기관 전체 → ‘전체’), 응답 전이면 계정 systems(rules 판정과 같은 값). 이름을 모르면 코드
 */
export function bannerSystems(scope: ViewScope | undefined, mine: readonly string[], nameOf: (code: string) => string | undefined): string {
  const codes = scope?.kind === 'auditor' ? (scope.systems ?? ['전체']) : mine;
  return codes.map((c) => (c === '전체' ? c : (nameOf(c) ?? c))).join(', ') || '—';
}

/** 내보내기 질의 — 목록과 같은 기간 · 종류 · 검색(커서 · 건수 한도 없음, 서버가 맞은 행 전부) */
export function exportQuery(f: Filters): Omit<ListQuery, 'limit' | 'cursor'> {
  const { limit: _l, cursor: _c, ...q } = listQuery(f);
  return q;
}

/** 내려받기 알림의 필터 글 — 목업 107줄(기간 · 종류 · 검색) + 감리면 서버 파일 첫 줄과 같은 감리 범위(audit-log.service exportCsv) */
export function exportFilterText(f: Filters, scope: ViewScope | undefined): string {
  const q = f.q.trim();
  const sc = scope?.kind === 'auditor' ? `감리 범위(${scope.systems ? scope.systems.join(' · ') : '기관 전체'} · 승인 완료 문서)` : '';
  return [PN[f.per], f.f && `종류 ${KN[f.f]}`, q && `검색 ‘${q}’`, sc].filter(Boolean).join(' · ');
}

/**
 * F-1421 — 내보내기 422 AUDIT_EXPORT_TOO_MANY의 detail(AuditExportTooManyDetail { total, max, parts }). 모양이 다르면 null(일반 실패로 알린다).
 */
export function exportTooMany(e: Pick<ApiError, 'code' | 'detail'>): AuditExportTooManyDetail | null {
  if (e.code !== 'AUDIT_EXPORT_TOO_MANY' || typeof e.detail !== 'object' || e.detail === null) return null;
  const d = e.detail as Record<string, unknown>;
  const int = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;
  return int(d.total, 0) && int(d.max, 1) && int(d.parts, 1) ? { total: d.total, max: d.max, parts: d.parts } : null;
}

/** 내려받기 알림 — 목업 107줄 글자 그대로 */
export const exportToast = (n: number, filter: string): string => `감사 로그 ${n}건을 엑셀로 내려받았습니다 — 필터: ${filter} (파일 첫 줄에 기록)`;
