import { Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { auditRow, schema, type DbTx } from '@neodb/db';
import { AUTH_POLICY_CONFLICT_TEXT, ROLE_NAME, type Actor, type AuthOptions, type AuthPolicy, type AuthPolicyBody } from '@neodb/domain';
import { authOptionsOf, authPolicyAuditWhy, authPolicySavePlan, canUseSsoOnly, canUser, permOf, type BreakGlassUser } from '@neodb/rules';
import { baseCtx } from './guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { parseRev } from '../org/org-input.js';
import { lockPolicyExclusive, policyDto, readPolicy, type PolicyRow } from './auth-policy.js';
import { SessionService, todayStr } from './session.service.js';

const U = schema.users, UR = schema.userRoles, P = schema.authPolicy;

/** 감사 before · after — 모드 · 프로토콜 · IdP 주소 · 참조 칸(값이 아니라 참조 문자열 — 비밀이 아님) */
const auditVal = (p: Pick<AuthPolicyBody, 'mode' | 'sso' | 'breakGlassNets'>) => ({
  mode: p.mode, protocol: p.sso?.protocol ?? null, entryUrl: p.sso?.entryUrl ?? null, issuer: p.sso?.issuer ?? null, clientId: p.sso?.clientId ?? null,
  spEntityId: p.sso?.spEntityId ?? null, certRef: p.sso?.certRef ?? null, clientSecretRef: p.sso?.clientSecretRef ?? null, idClaim: p.sso?.idClaim ?? null,
  breakGlassNets: p.breakGlassNets.join(', '),
});
const same = (a: PolicyRow, b: AuthPolicyBody) => JSON.stringify(auditVal(a)) === JSON.stringify(auditVal(b));

/**
 * 지금 유효한 잠김(TP4302-01) — 실패 잠금(lock_until 있음)은 그 시각 전까지만, 관리자 잠금(status locked · lock_until 없음)은 풀 때까지.
 * 실패 잠금 시간이 지난 행은 DB에 status locked로 남아 있어도(다음 로그인 성공이 푼다) 잠김이 아니다 — 로그인(auth.controller checkPassword)과 같은 기준.
 * 시각 없는 locked는 지금 코드가 만들지 않지만(잠금은 실패 잠금뿐) 비상 로그인은 더 엄격하게 잠김으로 본다.
 * 일반 로그인과의 차이(F-1415 — 의도, 시험으로 고정: auth.session.test [F-1415] · auth-sso.test TP4302-01):
 *  - 일반 로그인(auth.controller checkPassword · session startLogin)은 실패 잠금(lock_until이 지금보다 뒤)만 잠김 — 시각 없는 locked는 통과하고 성공이 active로 푼다.
 *    잠김 응답(AUTH_ACCOUNT_LOCKED)이 ‘N분 뒤’ 문구(남은 분)를 요구해 시각 없는 잠금을 나타낼 수 없고, 관리자 잠금 기능이 목업에 없다.
 *  - 비상 로그인은 SSO를 건너뛰는 강한 경로라 시각 없는 locked도 자격 없음(AUTH_SSO_ONLY · 감사 ‘locked’)으로 닫는 쪽을 고른다.
 *  관리자 잠금 기능이 생기면(시각 없는 locked를 만드는 경로) 일반 로그인도 이 함수로 맞추고 응답 문구를 따로 정한다.
 */
export function lockState(u: { status: string; lockUntil: Date | null }, now: number): 'locked' | 'open' {
  if (u.lockUntil !== null) return u.lockUntil.getTime() > now ? 'locked' : 'open';
  return u.status === 'locked' ? 'locked' : 'open';
}

/**
 * 비상 로그인 판정 입력(rules BreakGlassUser) — 사용자 행 + 역할. 잠김은 lockState로 ‘지금 유효한’ 값만 넘긴다(TP4302-01) —
 * 비상 로그인(auth.controller)과 SSO만 전환 재검사(update)가 이 한 함수를 쓴다. lock = 사용자 행을 잠그고 읽는다(트랜잭션 안):
 * - 'no key update' — 비상 로그인. 같은 트랜잭션이 뒤에서 그 행을 UPDATE(startLogin)하므로 처음부터 UPDATE와 같은 잠금을 잡는다(TP4302-R01) —
 *   공유 잠금으로 읽고 뒤에서 올리면 같은 계정의 동시 비상 로그인 두 건이 서로의 공유 잠금을 기다려 교착(40P01). 이 잠금이면 둘째가 첫째의 커밋을 기다렸다가 차례로 판정한다.
 * - 'share' — SSO만 전환 재검사. 읽기만 한다(여러 Admin 행).
 * 잠금 순서는 한 가지 — 정책 advisory 잠금(저장 = 배타 · 세션 만들기 = 공유) 다음에 사용자 행. 저장과 비상 로그인은 advisory 잠금에서 이미 갈린다.
 */
export async function breakGlassUsers(q: Pick<Db, 'select'> | DbTx, ids?: readonly string[], now: number = Date.now(), lock: false | 'share' | 'no key update' = false): Promise<BreakGlassUser[]> {
  // 잠금은 따로 — 역할 집계(하위 질의의 array_agg)와 행 잠금을 한 문장에 둘 수 없다
  if (lock && ids?.length) await (q as Db).select({ id: U.id }).from(U).where(inArray(U.id, [...ids])).for(lock);
  const rows = await (q as Db).select({ u: U, roles: sql<string[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')` })
    .from(U).where(ids ? inArray(U.id, [...ids]) : undefined);
  return rows.map(({ u, roles }) => {
    const locked = lockState(u, now) === 'locked';
    return {
      id: u.id, status: u.status === 'locked' && !locked ? 'active' : u.status, roles, auth: u.auth, hasPassword: !!u.pwHash, until: u.until, pwTemp: u.pwTemp,
      lockUntil: locked ? u.lockUntil : null,
    };
  });
}

/**
 * 인증 방식(T-P4-302 — 계약 authGetOptions · authGetPolicy · authUpdatePolicy). 판정 · 본문 검사는 @neodb/rules(authPolicySavePlan · canUseSsoOnly · authOptionsOf).
 * 권한: 가드(@Can users) + 저장 트랜잭션 안에서 실행자를 다시 읽어 재검사(세션 rev · 역할).
 */
@Injectable()
export class AuthPolicyService {
  constructor(@InjectDb() private readonly db: Db, private readonly sessions: SessionService) {}

  /** 로그인 화면 공개 값 — 모드 · 프로토콜 이름만(IdP 주소 · 발급자는 싣지 않는다) */
  async options(): Promise<AuthOptions> {
    return authOptionsOf(await readPolicy(this.db));
  }

  async get(actor: Actor): Promise<AuthPolicy> {
    await this.recheck(this.db, actor, null);
    return policyDto(await readPolicy(this.db));
  }

  /** 실행자 재검사 — rev가 있으면(쓰기) 사용자 행을 공유 잠금하고 세션 rev가 그대로여야 한다 */
  private async recheck(q: Db | DbTx, actor: Actor, rev: number | null): Promise<Actor> {
    if (rev !== null) {
      const [row] = await (q as Db).select({ rev: U.sessRev }).from(U).where(eq(U.id, actor.id)).for('share');
      if (!row || row.rev !== rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    }
    const me = await this.sessions.actorOf(actor.id).catch(() => null);
    if (!me) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (!canUser(baseCtx(), me, 'users')) {
      if (rev !== null) throw fail('FORBIDDEN_STALE_PERMISSION');
      const who = permOf('users').roles.filter((r) => r !== '*').map((r) => ROLE_NAME[r as keyof typeof ROLE_NAME]).join(' · ');
      throw fail('FORBIDDEN', { roles: who, action: '인증 방식을 보' });
    }
    return me;
  }

  async update(actor: Actor, ifMatch: string | undefined, body: unknown, origin: { ip: string | null; rev: number | null }): Promise<AuthPolicy> {
    const rev = parseRev(ifMatch, 0);
    const plan = authPolicySavePlan(body, process.env);
    if (!plan.ok) throw new AppError(plan.status, plan.error.code, plan.error.message, plan.error.field, plan.error.detail);
    const next = plan.store;
    return this.db.transaction(async (tx) => {
      await lockPolicyExclusive(tx);
      const me = await this.recheck(tx, actor, origin.rev ?? -1);
      const cur = await readPolicy(tx, true);
      if (cur.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.rev } });
      if (same(cur, next)) return policyDto(cur);
      if (next.mode === 'sso') {
        // SSO만 — 비상 로그인할 수 있는 Admin이 한 명 이상(사용자 행을 잠그고 다시 읽는다, ux/14 104줄 · D-136 ①)
        const admins = (await tx.select({ id: UR.userId }).from(UR).where(eq(UR.role, 'admin'))).map((r) => r.id);
        const users = admins.length ? await breakGlassUsers(tx, admins, Date.now(), 'share') : [];
        if (!canUseSsoOnly(users, new Date(), todayStr())) {
          throw new AppError(409, 'CONFLICT_STATE', AUTH_POLICY_CONFLICT_TEXT.no_break_glass_admin, undefined, { reason: 'no_break_glass_admin' });
        }
      }
      const s = next.sso;
      const vals = {
        mode: next.mode, ssoProtocol: s?.protocol ?? null, ssoEntryUrl: s?.entryUrl ?? null, ssoIssuer: s?.issuer ?? null, ssoClientId: s?.clientId ?? null,
        ssoSpEntityId: s?.spEntityId ?? null, ssoCertRef: s?.certRef ?? null, ssoClientSecretRef: s?.clientSecretRef ?? null, ssoIdClaim: s?.idClaim ?? null,
        breakGlassNets: next.breakGlassNets, updatedAt: new Date(), updatedBy: me.id,
      };
      if (cur.rev === 0) await tx.insert(P).values({ id: 1, ...vals, rev: 1 });
      else await tx.update(P).set({ ...vals, rev: cur.rev + 1 }).where(and(eq(P.id, 1), eq(P.rev, cur.rev)));
      try {
        await tx.insert(schema.auditEvents).values(auditRow({
          actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'admin', act: '인증 방식 변경', target: '인증', why: authPolicyAuditWhy(cur.mode, next),
          before: auditVal(cur), after: auditVal(next),
        }));
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '저장하' });
      }
      return policyDto(await readPolicy(tx));
    });
  }
}
