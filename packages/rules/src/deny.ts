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
