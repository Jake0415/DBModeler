import { describe, expect, it } from 'vitest';
import type { Actor, Role } from '@neodb/domain';
import { auditScopeOf, type AuditScopeR, type RulesCtx } from '../src/index.js';

/**
 * 감사 로그 보기 범위 종류(R-12 · R-15 · 15-rbac §50) — 서버 목록 거르기와 권한표 칸(TP4105-03)이 같이 쓰는 rules auditScopeOf(T-P4-201).
 * 담당 시스템 · 기한 경계는 p4-201-deleg.test.ts가 본다 — 여기서는 역할 조합별 종류(kind)를 모두 본다.
 */
const ctx: RulesCtx = { today: '2026-12-14', org: { finalDict: true, finalModel: {} }, users: [], systemOfArea: () => null };
const actor = (roles: Role[], extra: Partial<Actor> = {}): Actor => ({ id: 'u', name: 'u', roles, systems: ['ERP'], status: 'active', ...extra });
const kindOf = (a: Actor): AuditScopeR['kind'] => auditScopeOf(ctx, a).kind;

describe('[R-15] auditScopeOf — 감사 로그 보기 범위 종류', () => {
  it('DA · Admin · 기관 담당자는 전체, 감리 단독은 좁은 범위, 모델러 · 업무 담당 · 역할 없음은 없음', () => {
    const want: Array<[Role[], AuditScopeR['kind']]> = [
      [['da'], 'all'],
      [['admin'], 'all'],
      [['owner'], 'all'],
      [['auditor'], 'auditor'],
      [['modeler'], 'none'],
      [['biz'], 'none'],
      [[], 'none'],
    ];
    for (const [roles, scope] of want) expect(kindOf(actor(roles)), roles.join(',')).toBe(scope);
  });

  it('[R-12] 여러 역할은 넓은 쪽 — 감리 아닌 역할이 audit.view를 주면 전체', () => {
    expect(kindOf(actor(['auditor', 'da']))).toBe('all');
    expect(kindOf(actor(['auditor', 'owner']))).toBe('all');
    expect(kindOf(actor(['auditor', 'modeler']))).toBe('auditor');
  });

  it('사용 중지 · 기한 지난 계정은 역할이 있어도 없음', () => {
    expect(kindOf(actor(['da'], { status: 'stopped' }))).toBe('none');
    expect(kindOf(actor(['auditor'], { kind: 'aud', until: '2000-01-01' }))).toBe('none');
    expect(kindOf(actor(['auditor'], { kind: 'aud', until: '2999-12-31' }))).toBe('auditor');
  });
});
