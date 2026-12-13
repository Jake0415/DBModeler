import { eq, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { AUTH_POLICY_DEFAULTS, type AuthMode, type AuthPolicy, type SsoProviderConfig } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { IDLE_MIN, effectivePwDays } from './session.service.js';

type Q = Pick<Db, 'select'> | DbTx;
const P = schema.authPolicy;

/** iam.auth_policy 한 행(없으면 ID만 · rev 0) — sso는 저장 모양(IdP 주소 칸 = 원문, D-140) */
export interface PolicyRow {
  mode: AuthMode;
  sso: SsoProviderConfig | null;
  breakGlassNets: string[];
  pwDays: number;
  idleMin: number;
  warnMin: number;
  rev: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** 인증 방식 저장(AuthPolicyService.update — 배타)과 세션 만들기(로그인 · 비상 로그인 — 공유)가 함께 쓰는 잠금 키 */
const POLICY_LOCK_KEY = sql`hashtext('iam.auth_policy')`;
export const lockPolicyExclusive = (tx: DbTx) => tx.execute(sql`select pg_advisory_xact_lock(${POLICY_LOCK_KEY})`);
/**
 * 세션 만들기 직전의 정책(TP4302-05) — 저장과 같은 잠금을 공유로 잡고 다시 읽는다. 저장 중이면 커밋을 기다렸다가 커밋된 값을 본다 —
 * 앞서 읽은 뒤 SSO만 전환 · 비상 접속 경로 변경이 커밋돼도 이전 정책으로 세션을 내주지 않는다. 로그인끼리는 서로 막지 않는다.
 */
export async function readPolicyForSession(tx: DbTx): Promise<PolicyRow> {
  await tx.execute(sql`select pg_advisory_xact_lock_shared(${POLICY_LOCK_KEY})`);
  return readPolicy(tx);
}

export async function readPolicy(q: Q, lock = false): Promise<PolicyRow> {
  const base = (q as Db).select().from(P).where(eq(P.id, 1));
  const [r] = lock ? await base.for('update') : await base;
  if (!r) {
    return { mode: 'local', sso: null, breakGlassNets: [], pwDays: AUTH_POLICY_DEFAULTS.pwDays, idleMin: AUTH_POLICY_DEFAULTS.idleMin, warnMin: AUTH_POLICY_DEFAULTS.warnMin, rev: 0, updatedAt: null, updatedBy: null };
  }
  const sso: SsoProviderConfig | null = r.mode !== 'local' && r.ssoProtocol && r.ssoEntryUrl
    ? { protocol: r.ssoProtocol, entryUrl: r.ssoEntryUrl, issuer: r.ssoIssuer, clientId: r.ssoClientId, spEntityId: r.ssoSpEntityId, certRef: r.ssoCertRef, clientSecretRef: r.ssoClientSecretRef, idClaim: r.ssoIdClaim }
    : null;
  return {
    mode: r.mode, sso, breakGlassNets: [...r.breakGlassNets], pwDays: r.pwDays, idleMin: r.idleMin, warnMin: r.warnMin,
    rev: r.rev, updatedAt: r.updatedAt.toISOString(), updatedBy: r.updatedBy,
  };
}

/** 비밀번호 기한 일수(NEODB_PW_DAYS → 행 값) — 가드(기한 지남 문구)도 쓰므로 SessionService 쪽에 둔다 */
export { effectivePwDays };

/**
 * 세션 남은 시간 값(SessionTiming) — idleMin은 세션 판정이 실제로 쓰는 유휴 분(SESSION_IDLE_MIN을 5 ~ 480으로 맞춘 IDLE_MIN, SessionService) 그대로(TP4302-09).
 * 알림 분(warnMin)은 행 값이되 유휴 분보다 작게(유휴가 짧게 설정된 개발 · 시험에서 알림이 만료보다 늦지 않게).
 */
export function sessionTiming(row: Pick<PolicyRow, 'warnMin'>, expiresAt: Date): { idleMin: number; warnMin: number; absoluteExpiresAt: string } {
  const idleMin = IDLE_MIN;
  const warnMin = Math.max(1, Math.min(30, row.warnMin, idleMin - 1));
  return { idleMin, warnMin, absoluteExpiresAt: expiresAt.toISOString() };
}

/** GET /auth/policy 응답(AuthPolicy) */
export function policyDto(row: PolicyRow, env: Readonly<Record<string, string | undefined>> = process.env): AuthPolicy {
  const D = AUTH_POLICY_DEFAULTS;
  return {
    mode: row.mode, sso: row.sso, breakGlassNets: row.breakGlassNets,
    pwMin: D.pwMin, pwDays: effectivePwDays(row, env), lockFails: D.lockFails, lockMin: D.lockMin, idleMin: sessionTiming(row, new Date(0)).idleMin, warnMin: sessionTiming(row, new Date(0)).warnMin,
    rev: row.rev, updatedAt: row.updatedAt, updatedBy: row.updatedBy,
  };
}
