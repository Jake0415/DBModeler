import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { hash } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { schema, type Db } from '@neodb/db';
import { ACTOR_HEADER, apiError, isActorMethod, type Role } from '@neodb/domain';
import type { Pool, PoolClient } from 'pg';
import { AppModule } from '../../src/app.module.js';
import { Public } from '../../src/auth/guards.js';
import { SESSION_COOKIE, SessionService } from '../../src/auth/session.service.js';
import { POOL } from '../../src/common/db.provider.js';
import { SessRevListener, type SessRevEvent } from '../../src/common/sess-rev.listener.js';
import { HealthController } from '../../src/health.controller.js';
import { configureApp } from '../../src/openapi/routes.js';
import { adapterOptions } from '../../src/trust-proxy.js';
import { IT_ROLE_PASSWORDS, type TestPg } from './pg.js';

export interface Reply { status: number; body: Record<string, unknown>; cookie: string | null; headers: Record<string, unknown>; raw: string }
/** 끼어들기 한 번 — fired: 그 지점을 지났는가 */
export interface Interleave { readonly fired: boolean; off(): void }

/** API 앱 인스턴스 하나 = 프로세스 하나 흉내. 자기 요청 풀 · 자기 수신 연결을 가진다 */
export interface TestApi {
  app: NestFastifyApplication;
  sessions: SessionService;
  revs: SessRevListener;
  pool: Pool;
  /** 쓰기 요청이면 로그인으로 알게 된 그 쿠키의 계정 id를 행위자 헤더로 붙인다(공용 클라이언트 흉내 — F-721) — `headers`에 직접 주면 그 값 */
  call(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, o?: { cookie?: string; body?: unknown; headers?: Record<string, string | string[]> }): Promise<Reply>;
  login(id: string, password: string, cookie?: string): Promise<Reply>;
  me(cookie: string): Promise<Reply>;
  /** fn을 도는 동안 이 인스턴스가 요청 풀에서 연결을 꺼낸 횟수(= DB에 다녀온 횟수) */
  dbHits<T>(fn: () => Promise<T>): Promise<{ result: T; hits: number }>;
  /** 이 인스턴스의 표가 그 사용자의 rev ≥ min 을 알게 될 때까지 — 알게 된 시각(performance.now) */
  heard(userId: string, min: number, ms?: number): Promise<number>;
  /**
   * 끼어들기 — 이 인스턴스의 요청 풀이 DB에 보내는 문장 가운데 match에 맞는 **첫 문장** 바로 앞(before) 또는 응답 직후(after)에 fn을 한 번 실행한다.
   * ‘두 문장 사이에 다른 트랜잭션이 커밋되는 경우’를 제품 코드에 시험용 분기를 두지 않고, 시점에 기대지 않고 만든다.
   */
  interleave(when: 'before' | 'after', match: RegExp, fn: () => Promise<unknown>): Interleave;
  close(): Promise<void>;
}

/**
 * 쿠키 토큰 → 그 쿠키로 로그인한 계정 id(F-721 · T-P3-002). 브라우저의 공용 클라이언트는 `/auth/me`로 아는 계정 id를 쓰기 요청에
 * 행위자 헤더로 붙인다 — 시험 도우미도 같게, 로그인 응답(call · login)으로 알게 된 쿠키의 계정 id를 쓰기 요청에 붙인다.
 * 인스턴스끼리 같은 DB · 같은 쿠키를 쓰므로(iam.users.race 등) 모듈 하나에 둔다.
 */
const actorOfToken = new Map<string, string>();
/** 이 쿠키 토큰이 어느 계정 것인지 시험이 직접 알려 준다(로그인 응답을 거치지 않고 세션을 만든 경우) */
export const rememberActor = (token: string, userId: string) => { actorOfToken.set(token, userId); };
const ACTOR = ACTOR_HEADER.toLowerCase();
const tokenOfCookieHeader = (h: string | undefined) => h?.split(';').map((x) => x.trim()).find((x) => x.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);

export interface StartApiOptions {
  /**
   * 기본 true — 헤더 없이 보낸 쓰기 요청(app.inject 직접 포함)에 쿠키 계정의 행위자 헤더를 붙인다(공용 클라이언트 흉내).
   * 행위자 가드 자체를 시험하는 파일만 false(헤더 없음 · 다른 계정 · 복수 헤더를 그대로 보낸다).
   */
  autoActor?: boolean;
}

/** main.ts와 같은 조립. 포트는 열지 않고 inject로 부른다. DATABASE_URL은 만드는 순간의 값을 쓴다 */
export async function startApi(databaseUrl: string, opts: StartApiOptions = {}): Promise<TestApi> {
  const prev = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  let app: NestFastifyApplication;
  try {
    Public()(HealthController); // 상태 확인은 로그인 없이(main.ts)
    // main.ts와 같은 어댑터 옵션(요청 ID genReqId — T-P1-16f) · 같은 조립(configureApp — 쿠키 · 접두어 · X-Request-Id 응답 머리)
    app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(adapterOptions({})), { logger: false });
    await configureApp(app);
    if (opts.autoActor !== false) {
      // 요청이 가드에 닿기 전에 — 헤더가 이미 있으면(시험이 직접 준 값) 그대로 둔다
      app.getHttpAdapter().getInstance().addHook('onRequest', async (req) => {
        if (!isActorMethod(req.method) || req.headers[ACTOR] !== undefined) return;
        const id = actorOfToken.get(tokenOfCookieHeader(req.headers.cookie) ?? '');
        if (id) req.headers[ACTOR] = id;
      });
    }
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  } finally {
    if (prev === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = prev;
  }
  const pool = app.get<Pool>(POOL);
  const revs = app.get(SessRevListener);
  const call: TestApi['call'] = async (method, url, o = {}) => {
    const res = await app.inject({
      method, url,
      ...(o.headers ? { headers: o.headers } : {}),
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.cookie ? { cookies: { [SESSION_COOKIE]: o.cookie } } : {}),
    });
    const set = res.cookies.find((c) => c.name === SESSION_COOKIE);
    const loginId = (o.body as { id?: unknown } | undefined)?.id;
    if (set?.value && res.statusCode === 200 && url === '/api/v1/auth/login' && typeof loginId === 'string') actorOfToken.set(set.value, loginId);
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: set ? set.value : null, headers: res.headers as Record<string, unknown>, raw: res.body };
  };
  return {
    app, pool, revs, sessions: app.get(SessionService), call,
    login: (id, password, c) => call('POST', '/api/v1/auth/login', { body: { id, password }, cookie: c }),
    me: (c) => call('GET', '/api/v1/auth/me', { cookie: c }),
    async dbHits(fn) {
      let hits = 0;
      const inc = () => { hits++; };
      pool.on('acquire', inc);
      try { return { result: await fn(), hits }; } finally { pool.off('acquire', inc); }
    },
    heard(userId, min, ms = 10_000) {
      return new Promise<number>((resolve, reject) => {
        if ((revs.latest(userId) ?? -1) >= min) { resolve(performance.now()); return; }
        const t = setTimeout(() => { off(); reject(new Error(`회수 알림이 ${ms}ms 안에 오지 않았습니다(${userId} rev ${min})`)); }, ms);
        const off = revs.subscribe((e: SessRevEvent) => {
          if (e.userId !== userId || e.rev < min) return;
          clearTimeout(t); off(); resolve(performance.now());
        });
      });
    },
    interleave: (when, match, fn) => interleave(pool, when, match, fn),
    close: () => app.close(),
  };
}

type AnyFn = (...a: unknown[]) => unknown;
interface Hook { when: 'before' | 'after'; match: RegExp; fn: () => Promise<unknown>; fired: boolean }
const slots = new WeakMap<Pool, { hook: Hook | null }>();

/** 풀에서 꺼내는 연결마다 query를 한 번 감싸 둔다 — 걸어 둔 끼어들기가 없으면 그대로 지나간다 */
function tap(pool: Pool): { hook: Hook | null } {
  const had = slots.get(pool);
  if (had) return had;
  const slot: { hook: Hook | null } = { hook: null };
  slots.set(pool, slot);
  const wrapped = new WeakSet<PoolClient>();
  pool.on('acquire', (client) => {
    if (wrapped.has(client)) return;
    wrapped.add(client);
    const real = (client.query as unknown as AnyFn).bind(client);
    (client as unknown as { query: AnyFn }).query = (...args: unknown[]) => {
      const h = slot.hook;
      const q = args[0] as string | { text?: string };
      const text = typeof q === 'string' ? q : (q?.text ?? '');
      if (!h || !h.match.test(text)) return real(...args);
      slot.hook = null; // 한 번만 — fn 안에서 같은 인스턴스를 불러도 다시 걸리지 않는다
      h.fired = true;
      const cb = typeof args.at(-1) === 'function' ? (args.at(-1) as AnyFn) : null; // pool.query는 콜백으로 부른다
      if (h.when === 'before') return h.fn().then(() => real(...args), (e) => { if (cb) cb(e); else throw e; });
      if (cb) {
        args[args.length - 1] = (err: unknown, res: unknown) => { if (err) cb(err); else h.fn().then(() => cb(undefined, res), (e) => cb(e)); };
        return real(...args);
      }
      return (real(...args) as Promise<unknown>).then(async (r) => { await h.fn(); return r; });
    };
  });
  return slot;
}

export function interleave(pool: Pool, when: 'before' | 'after', match: RegExp, fn: () => Promise<unknown>): Interleave {
  const slot = tap(pool);
  const hook: Hook = { when, match, fn, fired: false };
  slot.hook = hook;
  return { get fired() { return hook.fired; }, off() { if (slot.hook === hook) slot.hook = null; } };
}

/** 시험 컨테이너의 앱 계정(neodb_app) 주소 — API 인스턴스 · 시험용 귀는 운영처럼 앱 계정으로 붙는다(T-P1-17: 슈퍼유저로 붙지 않는다) */
export const appUrl = (pg: TestPg) =>
  `postgres://neodb_app:${IT_ROLE_PASSWORDS.neodb_app}@${pg.container.getHost()}:${pg.container.getPort()}/${pg.container.getDatabase()}`;

/** 401 셋(판정 ①) — 본문 전체(domain 문구) */
export const AUTH_REQUIRED = apiError('AUTH_REQUIRED');
export const SESSION_EXPIRED = apiError('SESSION_EXPIRED');
export const SESSION_REVOKED = apiError('SESSION_REVOKED');
/** 가드를 지난 뒤 회수가 끼어듦(판정 ③) */
export const STALE_SESSION = apiError('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
/** 시험 전용 비밀번호(규칙: 9자 이상 · 영문 · 숫자 · 특수문자) */
export const PW = 'Init!pass2026';
export const PW2 = 'Next!pass2027';

export interface NewUser {
  id: string; password?: string; roles?: Role[];
  temp?: boolean; tempUntil?: Date | null; until?: string | null; status?: 'active' | 'stopped' | 'locked';
}
export async function addUser(db: Db, o: NewUser): Promise<string> {
  await db.insert(schema.users).values({
    id: o.id, name: `시험 ${o.id}`, mail: `${o.id}@example.test`, status: o.status ?? 'active', until: o.until ?? null,
    pwHash: await hash(o.password ?? PW), pwTemp: !!o.temp,
    pwTempUntil: o.temp ? (o.tempUntil === undefined ? new Date(Date.now() + 24 * 3600 * 1000) : o.tempUntil) : null,
  });
  for (const role of o.roles ?? []) await db.insert(schema.userRoles).values({ userId: o.id, role });
  return o.id;
}
export const userRow = async (db: Db, id: string) => (await db.select().from(schema.users).where(eq(schema.users.id, id)))[0]!;
export const sessionCount = async (db: Db, id: string) => (await db.select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.userId, id))).length;
/** 쿠키 토큰 → 세션 행 id(SHA-256) */
export const sid = (token: string) => createHash('sha256').update(token).digest('hex');

/** 조건이 될 때까지(상한 ms) — 시점 단언이 아니라 ‘언젠가 그렇게 된다’ 확인 */
export async function until(pred: () => boolean | Promise<boolean>, what: string, ms = 30_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await pred())) {
    if (Date.now() > end) throw new Error(`${ms}ms 안에 되지 않았습니다: ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
