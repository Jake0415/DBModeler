import { Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { auditRow, schema, type DbTx } from '@neodb/db';
import { AUTH_POLICY_CONFLICT_TEXT, ROLE_NAME, type Actor, type AuthOptions, type AuthPolicy, type AuthPolicyBody } from '@neodb/domain';
import { authOptionsOf, authPolicyAuditWhy, authPolicySavePlan, canUseSsoOnly, canUser, permOf, type BreakGlassUser } from '@neodb/rules';
import { baseCtx } from './guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { parseRev } from '../org/org-input.js';
import { policyDto, readPolicy, type PolicyRow } from './auth-policy.js';
import { SessionService, todayStr } from './session.service.js';

const U = schema.users, UR = schema.userRoles, P = schema.authPolicy;

/** 감사 before · after — 모드 · 프로토콜 · IdP 주소 · 참조 칸(값이 아니라 참조 문자열 — 비밀이 아님) */
const auditVal = (p: Pick<AuthPolicyBody, 'mode' | 'sso' | 'breakGlassNets'>) => ({
  mode: p.mode, protocol: p.sso?.protocol ?? null, entryUrl: p.sso?.entryUrl ?? null, issuer: p.sso?.issuer ?? null, clientId: p.sso?.clientId ?? null,
  spEntityId: p.sso?.spEntityId ?? null, certRef: p.sso?.certRef ?? null, clientSecretRef: p.sso?.clientSecretRef ?? null, idClaim: p.sso?.idClaim ?? null,
  breakGlassNets: p.breakGlassNets.join(', '),
});
const same = (a: PolicyRow, b: AuthPolicyBody) => JSON.stringify(auditVal(a)) === JSON.stringify(auditVal(b));

/** 비상 로그인 판정 입력(rules BreakGlassUser) — 사용자 행 + 역할 */
export async function breakGlassUsers(q: Pick<Db, 'select'> | DbTx, ids?: readonly string[]): Promise<BreakGlassUser[]> {
  const rows = await (q as Db).select({ u: U, roles: sql<string[]>`coalesce((select array_agg(r.role) from ${UR} r where r.user_id = ${U.id}), '{}')` })
    .from(U).where(ids ? inArray(U.id, [...ids]) : undefined);
  return rows.map(({ u, roles }) => ({ id: u.id, status: u.status, roles, auth: u.auth, hasPassword: !!u.pwHash, until: u.until, pwTemp: u.pwTemp, lockUntil: u.lockUntil }));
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
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('iam.auth_policy'))`);
      const me = await this.recheck(tx, actor, origin.rev ?? -1);
      const cur = await readPolicy(tx, true);
      if (cur.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.rev } });
      if (same(cur, next)) return policyDto(cur);
      if (next.mode === 'sso') {
        // SSO만 — 비상 로그인할 수 있는 Admin이 한 명 이상(사용자 행을 잠그고 다시 읽는다, ux/14 104줄 · D-136 ①)
        const admins = (await tx.select({ id: UR.userId }).from(UR).where(eq(UR.role, 'admin'))).map((r) => r.id);
        if (admins.length) await tx.select({ id: U.id }).from(U).where(inArray(U.id, admins)).for('share');
        const users = admins.length ? await breakGlassUsers(tx, admins) : [];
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
