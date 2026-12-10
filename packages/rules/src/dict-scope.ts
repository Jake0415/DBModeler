import type { CheckProblem } from '@neodb/domain';

/**
 * 사전 항목 적용 범위(T-P3-007 · D-073 · F-693 · F-801 · F-414) — 목업 app.js SCOPES · scopeName(결정 Q3: 기관 사전 하나, 항목마다 ‘기관 공통’ 또는 시스템 코드).
 * 저장 = 표마다 scope('common' | 'system') + target_system(시스템 코드 | null), 제약 (scope = 'system') = (target_system is not null) — 0022 마이그레이션.
 * 신청 검사(dict-check checkItem · 서버 신청 검사)와 반영 재검사(서버 apply)가 **같은 두 함수**를 쓴다: finalDictScope(최종 값) → dictScopeProblems(판정).
 */

export const DICT_SCOPES = ['common', 'system'] as const;
export type DictScope = (typeof DICT_SCOPES)[number];
/** 적용 범위 칸을 가진 사전 종류 — 다섯 종류 모두(도메인분류 class는 없음) */
export const DICT_SCOPE_KINDS = ['word', 'domain', 'term', 'entity-term', 'code'] as const;
export interface DictScopeValue {
  scope: DictScope;
  targetSystem: string | null;
}

const trimmed = (v: unknown): unknown => (typeof v === 'string' ? v.trim() : v);
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * 최종 적용 범위 · 대상 시스템(신청 값 after + 사전 원본 행 — 신규는 row 없음).
 * - scope: 칸 없음 · null · 공백 · 빈 문자열 → 기본값(신규 common · 변경은 원본), 글자는 앞뒤 공백 정리. 모르는 값은 그대로 둔다(판정이 막는다).
 * - targetSystem: 신청에 칸이 있으면 그 값(공백 · null → 없음 — 명시적으로 비움). 칸이 없을 때 scope를 common으로 바꾸는 신청이면 없음, 아니면 원본.
 */
export function finalDictScope(after: Record<string, unknown>, row?: { scope?: DictScope; targetSystem?: string | null }): { scope: unknown; targetSystem: string | null } {
  const raw = trimmed('scope' in after ? after.scope : undefined);
  const scope = raw === undefined || raw === null || raw === '' ? (row?.scope ?? 'common') : raw;
  const targetSystem = 'targetSystem' in after ? textOrNull(after.targetSystem) : scope === 'common' && raw === 'common' ? null : textOrNull(row?.targetSystem ?? null);
  return { scope, targetSystem };
}

/**
 * 최종 값 판정 — 막음만(칸 scope). 신청 · 반영 모두 이 결과가 비어야 통과.
 * opts.kind = 'code'면 대상 시스템 없음 문구를 코드 문구로(기존 목업 문구 유지), opts.sysName이 있으면 모르는 시스템 코드도 막는다.
 */
export function dictScopeProblems(v: { scope: unknown; targetSystem: string | null }, opts: { kind?: string; sysName?: Readonly<Record<string, string>> } = {}): CheckProblem[] {
  const B = (msg: string): CheckProblem[] => [{ f: 'scope', msg, lvl: 'block' }];
  if (v.scope !== 'common' && v.scope !== 'system') return B('적용 범위는 기관 공통(common) · 시스템 전용(system) 중 하나');
  if (v.scope === 'system' && !v.targetSystem) return B(opts.kind === 'code' ? '시스템 코드인데 대상 시스템이 없음' : '시스템 전용인데 대상 시스템이 없음');
  if (v.scope === 'common' && v.targetSystem) return B('기관 공통인데 대상 시스템이 있음 — 적용 범위를 시스템 전용으로 고르거나 대상 시스템을 비우세요');
  if (v.targetSystem && opts.sysName && !(v.targetSystem in opts.sysName)) return B(`대상 시스템 '${v.targetSystem}'이 없음`);
  return [];
}

/**
 * 검색 필터 ‘적용 범위’(목업 dictionary.html scopeOk · fscope) — '' = 전체, 'only-sys' = 시스템 전용만, 시스템 코드 = 그 시스템 전용 + 기관 공통.
 */
export function scopeFilterMatches(v: DictScopeValue, fscope: string): boolean {
  if (!fscope) return true;
  if (fscope === 'only-sys') return v.scope === 'system';
  return v.scope === 'common' || v.targetSystem === fscope;
}
