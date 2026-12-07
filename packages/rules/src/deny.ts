import type { Actor } from '@neodb/domain';
import { canUser, expired, type RulesCtx, type Target } from './access.js';
import { APPROVAL_PERMS, permOf, type PermId } from './perms.js';

/**
 * 거부 응답 코드(T-P2-401) — API 403의 code. 역할이 있는데 대상 시스템이 담당 · 조회 범위 밖이면 FORBIDDEN_SCOPE(05 §1 — 범위 밖도 404가 아닌 403),
 * 그 밖(역할 없음 · 중지 · 기한 · 임시 비밀번호)은 FORBIDDEN. 허용이면 null. 판정 순서는 matrix.ts reasonOf와 같다.
 */
export type DenyCode = 'FORBIDDEN' | 'FORBIDDEN_SCOPE';

export function denyCodeOf(ctx: RulesCtx, u: Actor | undefined, pid: PermId, t?: Target): DenyCode | null {
  if (canUser(ctx, u, pid, t)) return null;
  if (!u || u.status === 'stopped' || expired(u, ctx.today)) return 'FORBIDDEN';
  const p = permOf(pid);
  const roleOk = p.roles.includes('*') || p.roles.some((r) => r !== '*' && u.roles.includes(r));
  if (!roleOk || (u.pwTemp && APPROVAL_PERMS.includes(pid))) return 'FORBIDDEN';
  return 'FORBIDDEN_SCOPE';
}

/**
 * 목록 거르기(15-rbac model.view · 29-rbac-r2 R-11 · §13.2) — 조회 범위 안 시스템만 입력 순서대로. 범위 밖 시스템은 403이 아니라 목록에서 빠진다.
 * 목록 요청 자체의 거부(역할 없음 · 중지 · 기한)는 denyCodeOf(대상 없이)로 따로 판정한다.
 */
export function visibleSystems(ctx: RulesCtx, u: Actor | undefined, pid: PermId, codes: readonly string[]): string[] {
  return codes.filter((code) => canUser(ctx, u, pid, { system: code }));
}

/**
 * 직접 조회 응답 코드(§13.2 · 05 §1) — 주소로 대상(시스템 · 영역)을 열 때. 대상이 없어도 먼저 권한을 본다(TP2401-R01 판정 순서):
 * ① 역할 없음 · 중지 · 기한 → FORBIDDEN, ② 대상 코드가 조회 범위 밖 → 존재 여부와 상관없이 FORBIDDEN_SCOPE(존재를 알리지 않음),
 * ③ 범위 안(기관 전체 범위 또는 담당 코드)인데 없음 → NOT_FOUND(범위 안 대상의 존재는 이미 볼 수 있는 정보). 허용이면 null.
 * 없는 영역은 소속 시스템을 알 수 없어 담당 시스템 범위 계정에게는 ②(범위 밖)로 판정된다.
 */
export function lookupDenyCode(ctx: RulesCtx, u: Actor | undefined, pid: PermId, t: Target, exists: boolean): DenyCode | 'NOT_FOUND' | null {
  const deny = denyCodeOf(ctx, u, pid, t);
  if (deny) return deny;
  return exists ? null : 'NOT_FOUND';
}
