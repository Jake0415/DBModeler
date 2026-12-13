/**
 * 인증 · SSO · 메일 계약(T-P4-301 조각 packages/api-client/contract/fragments/auth-sso.openapi.json)을 부르는 얇은 호출 — T-P4-304.
 * 조각이 아직 앱 문서 · 생성물에 실리지 않았다(302 · 303이 싣는다) → orgApi와 같이 api.request(메서드, 계약 경로)로 부른다.
 * 302 · 303 병합 뒤 생성 타입(call(operationId))으로 바꾼다 — 경로 · 메서드가 조각과 같은지는 test/login-sso-api.test.ts가 조각 JSON을 읽어 본다.
 * 타입은 @neodb/domain(계약과 같은 모양) — 비밀값은 참조 문자열(passwordRef)만 오간다.
 */
import type { ApiClient, ApiResult } from '@neodb/api-client';
import type { AuthOptions, AuthPolicy, OrgMail, OrgMailBody, PwChangeReason, SsoProtocol, SsoProviderConfig, SsoStart } from '@neodb/domain';

export const AUTH_SSO_OPS = {
  authGetOptions: { method: 'GET', url: '/api/v1/auth/options' },
  authSsoStart: { method: 'GET', url: '/api/v1/auth/sso/start' },
  authBreakGlass: { method: 'POST', url: '/api/v1/auth/break-glass' },
  authGetPolicy: { method: 'GET', url: '/api/v1/auth/policy' },
  authUpdatePolicy: { method: 'PUT', url: '/api/v1/auth/policy' },
  orgGetMail: { method: 'GET', url: '/api/v1/org/mail' },
  orgUpdateMail: { method: 'PUT', url: '/api/v1/org/mail' },
  orgTestMail: { method: 'POST', url: '/api/v1/org/mail/test' },
} as const;
export type AuthSsoOpId = keyof typeof AUTH_SSO_OPS;

/** 비상 로그인 응답(BreakGlassResult) — 로그인 응답과 같은 모양 */
export interface BreakGlassResult { ok: true; pwChangeRequired: boolean; pwChangeReason: PwChangeReason | null }
/** 화면이 보내는 인증 방식 저장 본문 — 프로토콜 · IdP 주소만(나머지는 설치 때 정하는 값 — 서버가 환경 변수로 채운다) */
export interface AuthPolicySave { mode: AuthPolicy['mode']; sso: (Partial<SsoProviderConfig> & { protocol: SsoProtocol; entryUrl: string }) | null; breakGlassNets: string[] }
export interface MailTestResult { mailId: string; to: string }

type Opts = { query?: Record<string, string | undefined>; body?: unknown; ifMatch?: number; idempotencyKey?: string; signal?: AbortSignal };
const req = <T>(api: ApiClient, id: AuthSsoOpId, o: Opts = {}): Promise<ApiResult<T>> => api.request<T>(AUTH_SSO_OPS[id].method, AUTH_SSO_OPS[id].url, o);
const newKey = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const authSsoApi = {
  options: (api: ApiClient, signal?: AbortSignal) => req<AuthOptions>(api, 'authGetOptions', { signal }),
  start: (api: ApiClient, returnTo: string | null, signal?: AbortSignal) => req<SsoStart>(api, 'authSsoStart', { query: { returnTo: returnTo ?? undefined }, signal }),
  breakGlass: (api: ApiClient, body: { id: string; password: string; why: string }, signal?: AbortSignal) => req<BreakGlassResult>(api, 'authBreakGlass', { body, signal }),
  getPolicy: (api: ApiClient, signal?: AbortSignal) => req<AuthPolicy>(api, 'authGetPolicy', { signal }),
  updatePolicy: (api: ApiClient, body: AuthPolicySave, rev: number) => req<AuthPolicy>(api, 'authUpdatePolicy', { body, ifMatch: rev }),
  getMail: (api: ApiClient, signal?: AbortSignal) => req<OrgMail>(api, 'orgGetMail', { signal }),
  updateMail: (api: ApiClient, body: OrgMailBody, rev: number) => req<OrgMail>(api, 'orgUpdateMail', { body, ifMatch: rev }),
  testMail: (api: ApiClient, key: string = newKey()) => req<MailTestResult>(api, 'orgTestMail', { idempotencyKey: key }),
  newKey,
};
