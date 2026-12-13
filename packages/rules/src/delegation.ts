import type { Actor, Role } from '@neodb/domain';
import { delegActive, delegAgentFits, expired, type RulesCtx } from './access.js';

/**
 * 결재 위임 판정(T-P4-201 · 29 R-08) — 목업 app.js 154 ~ 162줄 · mypage.html 297 ~ 311줄. 값 · 문구는 @neodb/domain delegation.ts
 * (worktree에서 @neodb/domain이 main dist로 접합돼 새 기호를 import하면 typecheck가 깨지므로 값 목록을 여기 한 번 더 적고 시험이 같은지 본다 — org.ts와 같은 이유).
 *
 * 대리 처리 자체(원 담당자의 차례를 대리할 수 있나 · 재위임 없음 · 자기 신청 금지 · 독립성)는 access.ts canUserAct · canUserActFor · proxyDeny가 판정한다.
 * 위임은 사람마다 열린 것 하나(Actor.deleg — iam.delegations ended_at null 행)이고, 기간 안인지는 delegActive(오늘)가 본다.
 */
export const DELEG_OWNER_ROLES_R = ['da', 'owner'] as const satisfies readonly Role[];
export const DELEG_SHARED_ROLES_R = ['da', 'biz', 'owner'] as const satisfies readonly Role[];
export const DELEG_DENY_R = ['not_approver', 'bad_period', 'self', 'not_candidate', 'mutual'] as const;
export type DelegDenyR = (typeof DELEG_DENY_R)[number];

const usable = (u: Actor | undefined, today: string): u is Actor => !!u && u.status !== 'stopped' && !expired(u, today);
const sharesRole = (me: Actor, u: Actor): boolean => me.roles.some((r) => (DELEG_SHARED_ROLES_R as readonly Role[]).includes(r) && u.roles.includes(r));

/** 위임할 수 있는 사람 — DA · 기관 담당자, 사용 가능(BH-mypage-023 — 아니면 ‘결재 위임’ 행을 숨긴다) */
export const canDelegate = (ctx: RulesCtx, u: Actor | undefined): boolean => usable(u, ctx.today) && u.roles.some((r) => (DELEG_OWNER_ROLES_R as readonly Role[]).includes(r));

/**
 * 대리인 후보(목업 delegCandidates + D-144 ② 수정 (c)) — 나 아님 · 사용 가능 · 임시 비밀번호 아님 · 나와 같은 결재 역할 하나 이상 ·
 * access delegAgentFits(내부 · 조회 범위가 내 담당 시스템을 덮음). 조회 범위 예외(담당뿐)인 사람은 목업 후보 목록보다 좁을 수 있다(대리인이 조회 범위 밖 문서를 보게 되지 않게).
 */
export const delegCandidates = (ctx: RulesCtx, me: Actor): Actor[] =>
  ctx.users.filter((u) => u.id !== me.id && usable(u, ctx.today) && !u.pwTemp && delegAgentFits(me, u) && sharesRole(me, u));

/**
 * 위임 저장 거절 이유(없으면 null) — 저장 순간 서버가 같은 트랜잭션에서 다시 본다(목업 307 · 308줄 reloadUsers 뒤 다시 판정).
 * mutual: 고른 사람이 **지금** 나에게 위임 중(access delegActive — 기간 안 · 사용 가능)이다. 목업 BH-mypage-028 그대로 — 기간 겹침은 보지 않는다(D-144 ⑦):
 * 상대의 위임이 예약(시작 전)이면 막지 않고, 지금 위임 중이면 새 기간이 겹치지 않아도 막는다.
 */
export function delegationDeny(ctx: RulesCtx, me: Actor, b: { to: string; from: string; until: string }): DelegDenyR | null {
  if (!canDelegate(ctx, me)) return 'not_approver';
  if (!b.to || !b.from || !b.until || b.until < b.from) return 'bad_period';
  if (b.to === me.id) return 'self';
  if (!delegCandidates(ctx, me).some((u) => u.id === b.to)) return 'not_candidate';
  const x = ctx.users.find((u) => u.id === b.to)!;
  if (x.deleg && x.deleg.to === me.id && delegActive(x, ctx.today)) return 'mutual';
  return null;
}

/**
 * 열린 위임을 끝낼까(worker iam.delegations_end — 매일 00:10 KST) — period = 종료일이 지남, invalid = 위임한 사람이 더는 위임할 수 없음(역할 · 중지 · 기한)
 * 또는 대리인이 후보 조건을 잃음(중지 · 기한 · 외부 소속 · 조회 범위가 원 담당자 담당을 못 덮음 · 같은 결재 역할 없음). 임시 비밀번호는 잠시뿐이라 끝내지 않는다(실행 순간 canUserAct가 막는다).
 * 끝내기 전에도 실행 순간 판정(access viaDelegator · proxyDeny)이 같은 delegAgentFits로 막는다(TP4201-03).
 */
export function delegationEnd(ctx: RulesCtx, owner: Actor): 'period' | 'invalid' | null {
  if (!owner.deleg) return null;
  if (owner.deleg.until < ctx.today) return 'period';
  if (!canDelegate(ctx, owner)) return 'invalid';
  const a = ctx.users.find((u) => u.id === owner.deleg!.to);
  if (!usable(a, ctx.today) || !delegAgentFits(owner, a) || !sharesRole(owner, a)) return 'invalid';
  return null;
}

/** 지금 위임 중(기간 안 · 둘 다 사용 가능)인가 — 화면 배지 ‘위임 중’과 같은 판정(access.ts delegActive) */
export const delegationLive = (ctx: RulesCtx, owner: Actor): boolean => delegActive(owner, ctx.today);
