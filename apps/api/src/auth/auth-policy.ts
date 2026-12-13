import { eq } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { AUTH_POLICY_DEFAULTS, PW_DAYS_ENV, pwDaysFromEnv, type AuthMode, type AuthPolicy, type SsoProviderConfig } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { IDLE_MIN } from './session.service.js';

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

/**
 * 비밀번호 기한 일수 — 환경 변수 NEODB_PW_DAYS가 있으면 그것(개발 · 시험이 당긴다, D-123 ⑥과 같은 방식), 없으면 행 값(기본 90).
 * 행 값은 화면에서 바꾸지 않는다(AuthPolicyBody에 칸이 없다) — 설치 때 정하는 설정값.
 */
export function effectivePwDays(row: Pick<PolicyRow, 'pwDays'>, env: Readonly<Record<string, string | undefined>> = process.env): number {
  const raw = env[PW_DAYS_ENV];
  return raw !== undefined && raw.trim() !== '' ? pwDaysFromEnv(raw) : row.pwDays;
}

/**
 * 세션 남은 시간 값(SessionTiming) — idleMin은 세션 판정이 실제로 쓰는 유휴 분(SESSION_IDLE_MIN, SessionService)이다.
 * 알림 분(warnMin)은 행 값이되 유휴 분보다 작게(유휴가 짧게 설정된 개발 · 시험에서 알림이 만료보다 늦지 않게).
 */
export function sessionTiming(row: Pick<PolicyRow, 'warnMin'>, expiresAt: Date): { idleMin: number; warnMin: number; absoluteExpiresAt: string } {
  const idleMin = Math.min(480, Math.max(5, IDLE_MIN));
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
