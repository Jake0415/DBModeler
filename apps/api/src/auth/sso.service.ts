import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, Optional, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { and, eq, isNull, lt, sql } from 'drizzle-orm';
import { auditRow, schema, type DbTx } from '@neodb/db';
import {
  SSO_FLOW_TTL_SEC, SSO_PUBLIC_URL_ENV, SSO_STATE_BYTES, isSafeReturnPath, normalizeHttpsUrl, ssoErrorId, ssoFailPath, ssoReturnHtml,
  type SsoFailReason, type SsoProtocol, type SsoProviderConfig, type SsoStart,
} from '@neodb/domain';
import { effectiveSsoProvider, ssoAccountState, ssoFlowCheck, ssoGate, ssoIssuerMatches, ssoLinkDecision } from '@neodb/rules';
import * as oidc from 'openid-client';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { readPolicy } from './auth-policy.js';
import { readSecretRef } from './secret-ref.js';
import { SessionService, todayStr } from './session.service.js';
import { SESSION_SWEEP_MS } from './session.sweeper.js';
import { OIDC_DEFAULT_ID_CLAIM, oidcAuthorizeUrl, oidcCallback, type OidcFetch } from './sso-oidc.js';
import { SAML_ACS_PATH, samlAuthorizeUrl, samlValidate } from './sso-saml.js';

/** 흐름 쿠키(계약 authSsoStart — httpOnly · Secure · SameSite=None · Path=/api/v1/auth/sso · Max-Age 600) */
export const SSO_FLOW_COOKIE = 'neodb_sso';
export const SSO_FLOW_COOKIE_PATH = '/api/v1/auth/sso';
export const ssoFlowCookieOpts = { path: SSO_FLOW_COOKIE_PATH, httpOnly: true, secure: true, sameSite: 'none' as const, maxAge: SSO_FLOW_TTL_SEC };
/** ID만 모드에서 SSO 시작(계약 authSsoStart 409 예 — 문구 그대로) */
const SSO_OFF_TEXT = '시작하지 않았습니다. 이 기관은 SSO를 쓰지 않습니다. ID · 비밀번호로 로그인하세요';
/** OIDC 바깥 요청에 쓸 fetch(주입 — 운영은 전역 fetch) */
export const OIDC_FETCH = Symbol('OIDC_FETCH');

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const b64url = (b: Buffer) => b.toString('base64url');
/**
 * OIDC nonce — 흐름 쿠키 원문과 state로 만든다(쿠키를 가진 브라우저만 같은 값을 다시 만든다). DB에는 SHA-256만(nonce_hash).
 * 쿠키 원문이 32바이트 무작위라 nonce도 추측할 수 없다(domain SSO_STATE_BYTES).
 */
const nonceOf = (cookie: string, state: string) => b64url(createHash('sha256').update(`nonce:${cookie}:${state}`).digest());

/** 시작 요청에서 쓰는 값 */
export interface StartInput { returnTo: unknown; cookieOrigin: string; oldSession?: string | undefined }
/** 흐름 쿠키에 묶인 기존 세션 행 ID(start가 붙인 꼬리 — 흐름 확인을 통과한 쿠키에서만 쓴다) */
const boundSessionId = (cookie: string | undefined): string | null => /^[A-Za-z0-9_-]+\.([0-9a-f]{64})$/.exec(cookie ?? '')?.[1] ?? null;
/** 돌아오기 결과 — html(domain ssoReturnHtml로 만든 본문), 성공이면 새 세션 토큰 */
export interface FinishResult { html: string; sessionToken: string | null }
export interface FinishCtx { flowCookie: string | undefined; oldSession: string | undefined; ip: string | null; ua: string | undefined; origin: string }
/** 실패 신호(트랜잭션 안에서 던져 되돌린다) */
class SsoFail extends Error {
  constructor(readonly reason: SsoFailReason, readonly detail: string, readonly user: { id: string; name: string } | null = null) { super(reason); }
}
type Verified = { subject: string; issuer: string; claims: Record<string, unknown> };

/**
 * SSO 로그인(T-P4-302) — 시작(흐름 행 · 흐름 쿠키 · IdP 주소) · 돌아오기(SAML ACS · OIDC 콜백 → 계정 연결 → 세션).
 * 판정은 @neodb/rules(ssoGate · ssoFlowCheck · effectiveSsoProvider · ssoIssuerMatches · ssoLinkDecision · ssoAccountState), 값 · 문구는 @neodb/domain.
 * 실패는 원인을 감사(‘SSO 로그인 실패’ — 원인 + 오류 ID)와 로그에만 남기고 화면에는 오류 ID만(domain ssoFailPath).
 */
@Injectable()
export class SsoService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('SsoService');
  private timer: ReturnType<typeof setInterval> | null = null;

  /** 정리 주기 — 세션 훑기와 같은 간격 */
  onModuleInit() {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.purgeExpired().catch((e) => this.log.warn(`SSO 흐름 정리 실패(다음 주기에 다시): ${e instanceof Error ? e.message : String(e)}`)); }, SESSION_SWEEP_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * 흐름 행 · 재생 기록 정리(계약 TP4301-06) — expires_at이 **지난** 행만 지운다. 남아 있는 동안은 replay · expired 판정 · 재생 막기에 쓴다.
   * 여러 프로세스가 같이 돌아도 같은 조건의 삭제라 안전하다. 돌려주는 값 = 지운 흐름 · 재생 기록 수.
   */
  async purgeExpired(): Promise<{ flows: number; seen: number }> {
    const f = await this.db.delete(schema.ssoFlows).where(lt(schema.ssoFlows.expiresAt, sql`now()`)).returning({ s: schema.ssoFlows.stateHash });
    const s = await this.db.delete(schema.ssoSeen).where(lt(schema.ssoSeen.expiresAt, sql`now()`)).returning({ s: schema.ssoSeen.assertionId });
    return { flows: f.length, seen: s.length };
  }

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sessions: SessionService,
    @Optional() @Inject(OIDC_FETCH) private readonly oidcFetch?: OidcFetch,
  ) {}

  /** 우리 바깥 주소 — NEODB_PUBLIC_URL(정규화), 없으면 요청 출처 */
  private publicBase(origin: string): string {
    const raw = process.env[SSO_PUBLIC_URL_ENV];
    const n = raw ? normalizeHttpsUrl(raw) : null;
    return (n ?? origin).replace(/\/+$/, '');
  }

  private async provider(): Promise<{ mode: 'ok'; provider: SsoProviderConfig; callbackUrl: string | null } | { mode: 'off' } | { mode: 'bad'; missing: string[] }> {
    const p = await readPolicy(this.db);
    if (ssoGate(p.mode) === 'sso_off' || !p.sso) return { mode: 'off' };
    const eff = effectiveSsoProvider(p.sso, process.env);
    return eff.ok ? { mode: 'ok', provider: eff.provider, callbackUrl: eff.callbackUrl } : { mode: 'bad', missing: eff.missing };
  }

  private async secretOf(provider: SsoProviderConfig): Promise<string> {
    return readSecretRef(provider.protocol === 'saml' ? provider.certRef! : provider.clientSecretRef!);
  }

  /** 시작 — 흐름 행 + 흐름 쿠키 + IdP로 보낼 주소(계약 authSsoStart) */
  async start(i: StartInput): Promise<{ body: SsoStart; flowCookie: string }> {
    const returnTo = i.returnTo === undefined || i.returnTo === '' ? '/' : i.returnTo;
    if (!isSafeReturnPath(returnTo)) throw fail('VALIDATION_FORMAT', { label: '돌아갈 화면' }, { field: 'returnTo' });
    const pv = await this.provider();
    if (pv.mode === 'off') throw new AppError(409, 'CONFLICT_STATE', SSO_OFF_TEXT, undefined, { reason: 'sso_off' });
    if (pv.mode === 'bad') {
      this.log.error(`SSO 설정이 모자랍니다: ${pv.missing.join(', ')}`);
      throw fail('SERVER_INTERNAL');
    }
    const { provider } = pv;
    const state = b64url(randomBytes(SSO_STATE_BYTES));
    // 흐름 쿠키 = 무작위 32바이트 [+ '.' + 시작 때 실려 온 세션의 행 ID(토큰 SHA-256 — 원문이 아님)]. bind_hash가 쿠키 전체의 해시라
    // 뒤 부분을 바꾸면 흐름 확인(state)에서 거절된다. 성공 트랜잭션이 그 세션을 지운다(TP4302-04 — ACS POST에는 Lax 세션 쿠키가 없다)
    const oldSid = this.sessions.sessionIdOf(i.oldSession);
    const cookie = b64url(randomBytes(SSO_STATE_BYTES)) + (oldSid ? `.${oldSid}` : '');
    let url: string, nonceHash: string | null = null, requestId: string | null = null, pkce: string | null = null;
    try {
      const secret = await this.secretOf(provider);
      if (provider.protocol === 'saml') {
        requestId = `_${randomBytes(20).toString('hex')}`;
        url = await samlAuthorizeUrl({ provider, cert: secret, acsUrl: this.publicBase(i.cookieOrigin) + SAML_ACS_PATH }, requestId, state);
      } else {
        const nonce = nonceOf(cookie, state);
        nonceHash = sha(nonce);
        pkce = oidc.randomPKCECodeVerifier();
        url = await oidcAuthorizeUrl({ provider, clientSecret: secret, callbackUrl: pv.callbackUrl!, ...(this.oidcFetch ? { fetch: this.oidcFetch } : {}) }, { state, nonce, codeVerifier: pkce });
      }
    } catch (e) {
      // 설정 · 비밀값 · IdP 발견 문서 문제 — 로그에만(화면은 일반 오류)
      this.log.error(`SSO 시작 실패: ${e instanceof Error ? e.message : String(e)}`);
      throw fail('SERVER_INTERNAL');
    }
    await this.db.insert(schema.ssoFlows).values({
      stateHash: sha(state), protocol: provider.protocol, bindHash: sha(cookie), nonceHash, requestId, pkceVerifier: pkce, returnTo,
      createdAt: sql`now()` as never, expiresAt: sql`now() + make_interval(secs => ${SSO_FLOW_TTL_SEC})` as never,
    });
    return { body: { protocol: provider.protocol, method: 'GET', url, fields: null }, flowCookie: cookie };
  }

  /**
   * 흐름 행 소비(①) — state의 SHA-256로 잠그고 rules ssoFlowCheck(흐름 쿠키 해시). 통과면 같은 트랜잭션에서 consumed_at을 채우고 PKCE 검증값을 지운다(한 번만).
   * 이 트랜잭션은 바로 커밋한다 — 뒤의 검증이 실패해도 같은 state는 다시 쓸 수 없다(replay).
   */
  private async consumeFlow(protocol: SsoProtocol, state: string | undefined, cookie: string | undefined) {
    if (!state) throw new SsoFail('state', 'no state');
    return this.db.transaction(async (tx) => {
      const [f] = await tx.select().from(schema.ssoFlows).where(eq(schema.ssoFlows.stateHash, sha(state))).for('update');
      const check = ssoFlowCheck(f ? { expiresAt: f.expiresAt, consumedAt: f.consumedAt, bindHash: f.bindHash } : null, new Date(), cookie ? sha(cookie) : null);
      if (check !== 'ok') throw new SsoFail(check, `flow ${check}`);
      if (f!.protocol !== protocol) throw new SsoFail('state', 'protocol mismatch');
      const [done] = await tx.update(schema.ssoFlows).set({ consumedAt: sql`now()` as never, pkceVerifier: null })
        .where(and(eq(schema.ssoFlows.stateHash, f!.stateHash), isNull(schema.ssoFlows.consumedAt))).returning({ s: schema.ssoFlows.stateHash });
      if (!done) throw new SsoFail('replay', 'flow consumed concurrently');
      return f!;
    });
  }

  /** SAML 돌아오기(계약 authSsoSamlAcs) */
  async samlAcs(form: unknown, c: FinishCtx): Promise<FinishResult> {
    const f = (form && typeof form === 'object' ? form : {}) as Record<string, unknown>;
    const resp = typeof f.SAMLResponse === 'string' ? f.SAMLResponse : '';
    const relay = typeof f.RelayState === 'string' && f.RelayState.length <= 200 ? f.RelayState : undefined;
    return this.finish('saml', relay, c, async (provider, secret, flow) => {
      if (!resp || resp.length > 200_000) throw new SsoFail('idp_error', 'no SAMLResponse');
      const r = await samlValidate({ provider, cert: secret, acsUrl: this.publicBase(c.origin) + SAML_ACS_PATH }, resp, flow.requestId!, async (issuer, id, expMs) => {
        const ins = await this.db.insert(schema.ssoSeen).values({ issuer, assertionId: id.slice(0, 300), expiresAt: new Date(expMs) }).onConflictDoNothing().returning({ id: schema.ssoSeen.assertionId });
        return ins.length > 0;
      });
      if (!r.ok) throw new SsoFail(r.reason, r.detail);
      return r;
    });
  }

  /** OIDC 돌아오기(계약 authSsoOidcCallback) */
  async oidcCallback(q: Record<string, unknown>, c: FinishCtx): Promise<FinishResult> {
    const s = (k: string, max: number) => (typeof q[k] === 'string' && (q[k] as string).length <= max ? (q[k] as string) : undefined);
    const state = s('state', 200);
    return this.finish('oidc', state, c, async (provider, secret, flow, cb) => {
      // ② IdP가 오류로 돌려보냈다(사용자 취소 · 거절) — 원인 글은 감사 · 로그에만
      if (q.error !== undefined) throw new SsoFail('idp_error', `idp error ${String(s('error', 200) ?? '')}`.slice(0, 200));
      const code = s('code', 2000);
      if (!code) throw new SsoFail('idp_error', 'no code');
      const r = await oidcCallback(
        { provider, clientSecret: secret, callbackUrl: cb!, ...(this.oidcFetch ? { fetch: this.oidcFetch } : {}) },
        { code, state: state!, ...(s('iss', 500) !== undefined ? { iss: s('iss', 500)! } : {}) },
        { state: state!, nonce: nonceOf(c.flowCookie!, state!), codeVerifier: flow.pkceVerifier ?? '' },
      );
      if (!r.ok) throw new SsoFail(r.reason, r.detail);
      // 흐름 nonce 해시와도 한 번 더(계약 ④ — SHA-256 비교). 라이브러리가 nonce 원문을 이미 확인했다
      if (r.claims.nonce === undefined || sha(String(r.claims.nonce)) !== flow.nonceHash) throw new SsoFail('nonce', 'nonce hash mismatch');
      return r;
    });
  }

  private async finish(
    protocol: SsoProtocol, state: string | undefined, c: FinishCtx,
    verify: (provider: SsoProviderConfig, secret: string, flow: typeof schema.ssoFlows.$inferSelect, callbackUrl: string | null) => Promise<Verified>,
  ): Promise<FinishResult> {
    let returnTo = '/';
    try {
      const flow = await this.consumeFlow(protocol, state, c.flowCookie);
      returnTo = flow.returnTo;
      const pv = await this.provider();
      if (pv.mode === 'off') throw new SsoFail('mode_off', 'mode local');
      if (pv.mode === 'bad' || pv.provider.protocol !== protocol) throw new SsoFail('idp_error', pv.mode === 'bad' ? `config missing ${pv.missing.join(',')}` : 'protocol changed');
      let secret: string;
      try {
        secret = await this.secretOf(pv.provider);
      } catch (e) {
        throw new SsoFail('idp_error', e instanceof Error ? e.message : 'secret');
      }
      const v = await verify(pv.provider, secret, flow, pv.callbackUrl);
      if (!ssoIssuerMatches(pv.provider.issuer ?? '', v.issuer)) throw new SsoFail('issuer', 'issuer != configured');
      const token = await this.login(pv.provider, v, c);
      return { html: ssoReturnHtml(returnTo), sessionToken: token };
    } catch (e) {
      if (!(e instanceof SsoFail)) throw e;
      return { html: ssoReturnHtml(await this.failed(protocol, e, c)), sessionToken: null };
    }
  }

  /** 계정 연결 · 상태 · 세션 · 감사를 한 트랜잭션으로(계약 ⑤ ~ ⑦) */
  private async login(provider: SsoProviderConfig, v: Verified, c: FinishCtx): Promise<string> {
    const issuer = provider.issuer!;
    const U = schema.users, L = schema.ssoLinks;
    const idClaim = provider.idClaim ?? (provider.protocol === 'saml' ? null : OIDC_DEFAULT_ID_CLAIM);
    // 연결 클레임 값 = 로그인 ID(SAML 기본은 NameID). 이메일 클레임은 설정에서 막혀 있다(domain SSO_FORBIDDEN_ID_CLAIMS)
    const claimRaw = idClaim === null ? v.subject : v.claims[idClaim];
    const claimId = typeof claimRaw === 'string' ? claimRaw.trim().toLowerCase() : Array.isArray(claimRaw) && typeof claimRaw[0] === 'string' ? claimRaw[0].trim().toLowerCase() : '';
    try {
      return await this.db.transaction(async (tx) => {
        const [linked] = await tx.select({ userId: L.userId }).from(L).where(and(eq(L.issuer, issuer), eq(L.subject, v.subject)));
        let claimUser: { id: string; auth: 'local' | 'sso'; linkedSubject: string | null } | null = null;
        if (!linked && claimId) {
          const [cu] = await tx.select({ id: U.id, auth: U.auth }).from(U).where(eq(U.id, claimId));
          if (cu) {
            const [ls] = await tx.select({ subject: L.subject }).from(L).where(and(eq(L.userId, cu.id), eq(L.issuer, issuer)));
            claimUser = { id: cu.id, auth: cu.auth, linkedSubject: ls?.subject ?? null };
          }
        }
        const d = ssoLinkDecision({ subject: v.subject, linkedUserId: linked?.userId ?? null, claimUser });
        // 연결 거절은 그 계정 사람이 한 일로 적지 않는다(행위자 없음 — 원인 · 오류 ID만)
        if (d.kind === 'fail') throw new SsoFail(d.reason, `link ${d.reason}${claimUser ? ` claim=${claimUser.id}` : ''}`);
        const [u] = await tx.select().from(U).where(eq(U.id, d.userId));
        if (!u) throw new SsoFail('unlinked', 'user gone');
        const who = { id: u.id, name: u.name };
        const st = ssoAccountState(u, todayStr());
        if (st) throw new SsoFail(st, `account ${st}`, who);
        if (d.kind === 'link') {
          // 처음 연결(D-136 ②) — 같은 키 · 같은 계정의 다른 식별자가 동시에 들어오면 고유 제약이 하나만 남긴다
          const ins = await tx.insert(L).values({ issuer, subject: v.subject, userId: u.id }).onConflictDoNothing().returning({ s: L.subject });
          if (!ins.length) throw new SsoFail('link_conflict', 'link race', who);
        }
        // 옛 세션 ID 무효 — 이 요청에 실린 세션 쿠키(있으면) + 시작 때 흐름 쿠키에 묶어 둔 세션(TP4302-04). 흐름 쿠키는 consumeFlow가 이미 확인했다
        const t = await this.sessions.startSsoLogin(tx, { id: u.id, sessRev: u.sessRev }, { oldToken: c.oldSession, oldSessionId: boundSessionId(c.flowCookie), ip: c.ip ?? undefined, ua: c.ua });
        // 읽은 뒤 회수 · 중지 · 기한 지남이 끼어들었다 — 상태 문구를 추측하지 않고 일반 실패 배너로(원인은 감사 · 로그)
        if ('refused' in t) throw new SsoFail('state', 'session refused (account changed concurrently)', who);
        await tx.update(L).set({ lastLoginAt: sql`now()` as never }).where(and(eq(L.issuer, issuer), eq(L.subject, v.subject)));
        await this.audit(tx, { actor: who, act: 'SSO 로그인', target: `${u.name} (${u.id})`, why: d.kind === 'link' ? '처음 연결' : '', result: 'ok', ip: c.ip });
        return t.token;
      });
    } catch (e) {
      // 연결 행 고유 제약(같은 계정 · 같은 발급자의 다른 식별자 — sso_links_user_issuer_uq)
      if ((e as { code?: string })?.code === '23505' || (e as { cause?: { code?: string } })?.cause?.code === '23505') throw new SsoFail('link_conflict', 'unique');
      throw e;
    }
  }

  private async audit(tx: Pick<Db, 'insert'> | DbTx, a: { actor: { id: string; name: string } | null; act: string; target: string; why: string; result: 'ok' | 'denied'; ip: string | null }) {
    await (tx as Db).insert(schema.auditEvents).values(auditRow({ actor: a.actor, act: a.act, target: a.target, why: a.why, kind: 'admin', result: a.result, ip: a.ip }));
  }

  /** 실패 — 감사 ‘SSO 로그인 실패’(원인 + 오류 ID) · 로그(상세). 돌려주는 값 = 로그인 화면 주소(domain ssoFailPath) */
  private async failed(protocol: SsoProtocol, e: SsoFail, c: FinishCtx): Promise<string> {
    const id = ssoErrorId(new Date(), randomBytes(5).toString('hex'));
    this.log.warn(`SSO 로그인 실패 ${id} ${protocol} ${e.reason}: ${e.detail}`);
    try {
      await this.audit(this.db, { actor: e.user, act: 'SSO 로그인 실패', target: e.user ? `${e.user.name} (${e.user.id})` : 'SSO', why: `${e.reason} · 오류 ID ${id}`, result: 'denied', ip: c.ip });
    } catch (err) {
      this.log.error(`SSO 로그인 실패 감사를 남기지 못했습니다 ${id}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return ssoFailPath(e.reason, id);
  }
}
