import type { Actor } from '@neodb/domain';
import { canUser, type RulesCtx } from './access.js';

/** 감사 로그를 볼 수 있는 범위 — 전체 · 감리 좁은 범위 · 없음 */
export type AuditViewScope = 'all' | 'auditor' | 'none';

/**
 * 감사 로그 보기 범위(R-12 · R-15 · 15-rbac §50) — 서버 목록 거르기(apps/api audit)와 권한표 칸(apps/web)이 같이 쓴다.
 * 판정은 canUser('audit.view') 두 번:
 * 1) 지금 역할로 audit.view가 없으면 없음(사용 중지 · 기한 지남 포함)
 * 2) 감리 역할을 뺀 나머지 역할로도 audit.view가 있으면 전체(여러 역할 = 넓은 쪽), 아니면 감리 좁은 범위
 * 역할 이름 'auditor'를 직접 쓰는 까닭: PERMS에 감사 로그 권한은 audit.view 하나뿐이고, 감리의 좁은 범위(29 R-12 · 목업 audit.html audOnly)는
 * 권한표가 아닌 감리 역할에 붙은 규칙이다(전용 권한 id는 P4 F-003에서 계약 담당이 정한다).
 */
export function auditViewScope(ctx: RulesCtx, actor: Actor): AuditViewScope {
  if (!canUser(ctx, actor, 'audit.view')) return 'none';
  const withoutAuditor: Actor = { ...actor, roles: actor.roles.filter((r) => r !== 'auditor') };
  return canUser(ctx, withoutAuditor, 'audit.view') ? 'all' : 'auditor';
}
