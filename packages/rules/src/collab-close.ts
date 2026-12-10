import { COLLAB_ROLE_CHANGED, type Actor } from '@neodb/domain';
import { canUser, type RulesCtx } from './access.js';

/** 편집 중 연결을 닫는 사유(model-doc DenyReason의 값) */
export type CollabCloseReason = 'session-revoked' | typeof COLLAB_ROLE_CHANGED;

const same = (a: readonly string[] | undefined, b: readonly string[] | undefined): boolean => [...new Set(a ?? [])].sort().join('\n') === [...new Set(b ?? [])].sort().join('\n');

/**
 * 세션 회수와 역할 변경 가르기(T-P3-011 · F-804 · BH-model-427 — collab onUserChanged가 쓴다, 013).
 * 둘 다 연결은 닫힌다(권한 판정은 그대로) — 사람에게 보이는 이유만 다르다:
 * - role-changed: 회수 번호가 바뀌었고, 계정은 쓸 수 있고, 역할 · 담당 시스템이 바뀌었는데 이 시스템을 여전히 편집할 수 있다(모델러가 남음).
 * - session-revoked: 그 밖의 회수(로그아웃시킴 · 편집 권한이 사라짐) · 중지 · 기한 만료 · 없는 계정.
 * - null: 닫지 않는다(회수 번호 그대로 — 다음 판정부터 새 권한, 지금 동작).
 * was = 연결이 알던 사용자, now = 지금 사용자(없으면 null), system = 문서의 시스템.
 */
export function collabCloseReason(ctx: RulesCtx, o: { was: Actor; now: Actor | null; revChanged: boolean; system: string }): CollabCloseReason | null {
  const { was, now } = o;
  if (!now || !canUser(ctx, now, 'model.view')) return 'session-revoked'; // model.view는 모든 역할 — 거짓이면 중지 · 기한 만료
  if (!o.revChanged) return null;
  const changed = !same(was.roles, now.roles) || !same(was.systems, now.systems);
  return changed && canUser(ctx, now, 'model.edit', { system: o.system }) ? COLLAB_ROLE_CHANGED : 'session-revoked';
}

/** 이 시스템을 편집할 수 있는 사용자 수(F-728 · BH-system-014 · 027) — 0이면 ‘편집할 수 있는 모델러가 없습니다’ 경고 */
export function systemEditorCount(ctx: RulesCtx, users: readonly Actor[], systemCode: string): number {
  return users.filter((u) => canUser(ctx, u, 'model.edit', { system: systemCode })).length;
}
