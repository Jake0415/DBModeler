/**
 * 화면 권한 판정 — @neodb/rules canUser 하나로 (15-rbac · 29 R-17).
 * - 역할상 할 일이 없으면 숨김: 기한 · 임시 비밀번호 같은 ‘지금만’의 조건을 뺀 같은 사람으로 물어도 못 하면
 * - 지금만 못 하면 흐리게 + 이유: 그 조건을 빼면 할 수 있는데 지금은 못 할 때
 * 역할 이름을 손으로 비교하지 않는다 — 두 번 다 canUser에 묻는다.
 */
import type { Me } from '@neodb/api-client';
import { formatMessage, type Actor } from '@neodb/domain';
import { canUser, type PermId, type RulesCtx } from '@neodb/rules';

export type Access = { state: 'show' } | { state: 'hidden' } | { state: 'dim'; reason: string };

/** 임시 비밀번호 세션의 이유 — domain 'error.session.passwordChangeRequired'(SESSION_PASSWORD_CHANGE_REQUIRED)의 원인 · 다음 행동 문장 */
export const REASON_PW_TEMP = '임시 비밀번호로 로그인했습니다. 새 비밀번호를 먼저 정하세요';

/** 서버가 준 나(Me) → 권한 판정에 쓰는 Actor. 세션이 있으면 사용 중인 계정이다(중지 계정은 세션이 없다) */
export function meToActor(me: Me): Actor {
  const a: Actor = { id: me.id, name: me.name, roles: [...me.roles], systems: [...me.systems], status: 'active' };
  if (me.kind) a.kind = me.kind;
  if (me.until) a.until = me.until;
  if (me.pwChangeRequired) a.pwTemp = true;
  return a;
}

/** 메뉴 판정용 문맥 — 대상(시스템 · 영역 · 문서) 없이 묻는 메뉴에는 결재 정책 · 사용자 목록이 쓰이지 않는다 */
export function rulesCtxFor(actor: Actor, today: string): RulesCtx {
  return { today, org: { finalDict: true, finalModel: {} }, users: [actor], systemOfArea: () => null };
}

const anyCan = (ctx: RulesCtx, u: Actor, perms: readonly PermId[]) => perms.some((p) => canUser(ctx, u, p));

/** 지금 이 사람이 (대상 없이) 할 수 있나 — 화면 기본값(예: 모델 트리 기본 접힘)을 정할 때 */
export function canNow(me: Me, perm: PermId, today: string): boolean {
  const now = meToActor(me);
  return canUser(rulesCtxFor(now, today), now, perm);
}

/** 메뉴 항목 하나의 표시 — perms가 여러 개면 하나라도 되면 된다. null = 세션만 있으면 된다 */
export function accessFor(me: Me, perms: PermId | readonly PermId[] | null, today: string): Access {
  if (perms === null) return { state: 'show' };
  const list: readonly PermId[] = typeof perms === 'string' ? [perms] : perms;
  const now = meToActor(me);
  const ctx = rulesCtxFor(now, today);
  if (anyCan(ctx, now, list)) return { state: 'show' };
  // ‘지금만’의 조건(사용 기한 · 임시 비밀번호)을 뺀 같은 사람
  const { until: _until, pwTemp: _pwTemp, ...always } = now;
  if (!anyCan(ctx, always, list)) return { state: 'hidden' };
  if (now.until && now.until < today) return { state: 'dim', reason: formatMessage('error.auth.accountExpired', { until: now.until }) };
  return { state: 'dim', reason: REASON_PW_TEMP };
}

/** 감사 로그를 보는 범위 — all(넓은 범위) · auditor(감리 좁은 범위, 서버가 거름) · none(지금 못 봄) */
export type AuditScope = 'all' | 'auditor' | 'none';

/**
 * 감리 보기 판정(목업 audit.html 52줄 · 서버 scope.ts 14 ~ 18줄과 같은 규칙 — canUser 두 번).
 * 응답에 ‘감리 범위로 걸렀음’ 표시가 없어 화면이 같은 규칙으로 판정한다. 역할 이름 auditor를 쓰는 곳은 여기 하나 —
 * ‘감리 역할을 뺀 같은 사람’을 만들려면 그 역할을 집어야 하기 때문이다(허용 여부는 역할 비교가 아니라 canUser가 정한다).
 */
export function auditViewScope(me: Me, today: string): AuditScope {
  if (!canNow(me, 'audit.view', today)) return 'none';
  const now = meToActor(me);
  const noAuditor: Actor = { ...now, roles: now.roles.filter((r) => r !== 'auditor') };
  return canUser(rulesCtxFor(noAuditor, today), noAuditor, 'audit.view') ? 'all' : 'auditor';
}
