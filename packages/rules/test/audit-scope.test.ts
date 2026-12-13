import { describe, expect, it } from 'vitest';
import type { Actor, Role } from '@neodb/domain';
import { auditViewScope, type AuditViewScope, type RulesCtx } from '../src/index.js';

/** 감사 로그 보기 범위(R-12 · R-15 · 15-rbac §50) — 서버 목록 거르기와 권한표 칸이 같이 쓰는 판정 */
const ctx: RulesCtx = { today: '2026-12-14', org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null };
const actor = (roles: Role[], extra: Partial<Actor> = {}): Actor => ({ id: 'u', name: 'u', roles, systems: ['ERP'], status: 'active', ...extra });

describe('[R-15] auditViewScope — 감사 로그 보기 범위', () => {
  it('DA · Admin · 기관 담당자는 전체, 감리 단독은 좁은 범위, 모델러 · 업무 담당 · 역할 없음은 없음', () => {
    const want: Array<[Role[], AuditViewScope]> = [
      [['da'], 'all'],
      [['admin'], 'all'],
      [['owner'], 'all'],
      [['auditor'], 'auditor'],
      [['modeler'], 'none'],
      [['biz'], 'none'],
      [[], 'none'],
    ];
    for (const [roles, scope] of want) expect(auditViewScope(ctx, actor(roles)), roles.join(',')).toBe(scope);
  });

  it('[R-12] 여러 역할은 넓은 쪽 — 감리 아닌 역할이 audit.view를 주면 전체', () => {
    expect(auditViewScope(ctx, actor(['auditor', 'da']))).toBe('all');
    expect(auditViewScope(ctx, actor(['auditor', 'owner']))).toBe('all');
    expect(auditViewScope(ctx, actor(['auditor', 'modeler']))).toBe('auditor');
  });

  it('사용 중지 · 기한 지난 계정은 역할이 있어도 없음', () => {
    expect(auditViewScope(ctx, actor(['da'], { status: 'stopped' }))).toBe('none');
    expect(auditViewScope(ctx, actor(['auditor'], { kind: 'aud', until: '2000-01-01' }))).toBe('none');
    expect(auditViewScope(ctx, actor(['auditor'], { kind: 'aud', until: '2999-12-31' }))).toBe('auditor');
  });
});
