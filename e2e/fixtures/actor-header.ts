// E2E 직접 쓰기의 행위자 헤더(T-P3-027 · F-721 · D-077) — 시험이 API로 직접 보내는 쓰기(request.post · page.request · fixtures 도우미)에
// 지금 세션 쿠키 계정의 id를 X-NeoDB-Actor로 붙인다. 서버 전역 가드(T-P3-002)는 헤더 없는 쿠키 쓰기를 409 SESSION_ACTOR_MISMATCH로 거절한다.
// - 한 곳에서 붙인다: playwright.config.ts가 이 파일의 installActorHeader()를 부른다(설정 파일은 작업자 프로세스마다 읽힌다).
//   Playwright 클라이언트 계측(_instrumentation — @playwright/test가 trace · 기본 옵션을 붙이는 같은 자리)에 리스너를 달아
//   요청 문맥(request 고정물 · request.newContext · 브라우저 문맥의 page.request)이 처음 만들어질 때 APIRequestContext.fetch를 한 번 감싼다.
//   post · put · patch · delete · get은 모두 fetch를 거친다.
// - 규칙은 계약(@neodb/domain actor.ts needsActorHeader)과 같다: 쓰기 4 메서드만, 로그인 · 로그아웃 제외. 시험이 헤더를 직접 넣었으면 건드리지 않는다.
// - 계정 id: 요청 문맥의 세션 쿠키(neodb_sid) 값마다 GET /api/v1/auth/me로 한 번 알아내 둔다 — 같은 문맥에서 다른 계정으로 로그인하면 쿠키가 바뀌어 새 값.
//   세션이 없거나 /auth/me가 실패하면 붙이지 않는다(서버가 401 · 409로 판정 — 시험이 기대한 그대로).
// - 끄기: 쿠키 바꿔치기 · 헤더 없음 거절을 일부러 시험할 때 setActorHeaderAuto(ctx, false) — 그 문맥의 자동 헤더만 끈다.
// - 화면(apps/web)이 공용 클라이언트로 보내는 쓰기는 이 장치와 상관없다(브라우저 fetch — T-P3-003).
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
// - 자체 점검(TP3027-01): 실행 시작 때 globalSetup(actor-header-setup.ts)이 verifyActorHeader()로 request · page.request에 헤더가 실제로 붙는지 확인하고,
//   안 붙으면 호환성 오류로 시험 실행을 중단한다(작업자도 같은 playwright-core 파일을 쓴다).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { chromium, request } from '@playwright/test';
import type { APIRequestContext, BrowserContext, Request } from '@playwright/test';

/** 계약 이름(@neodb/domain ACTOR_HEADER) — actor-header.spec.ts가 packages/domain/src/actor.ts와 같은지 시험한다(F-397: worktree dist에 없을 수 있어 복사) */
export const ACTOR_HEADER = 'X-NeoDB-Actor';
/** 계약 ACTOR_METHODS */
export const ACTOR_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
/** 계약 ACTOR_EXEMPT_OPERATIONS의 (메서드, 경로) */
export const ACTOR_EXEMPT = [
  { method: 'POST', path: '/api/v1/auth/login' },
  { method: 'POST', path: '/api/v1/auth/logout' },
  { method: 'POST', path: '/api/v1/auth/break-glass' }, // 관리자 비상 로그인(T-P4-301)
  { method: 'POST', path: '/api/v1/auth/sso/saml/acs' }, // SAML 돌아오기(T-P4-301 — IdP 폼 POST)
] as const;
/** 세션 쿠키 이름(apps/api auth/session.service.ts SESSION_COOKIE) */
export const SESSION_COOKIE = 'neodb_sid';
const ME_PATH = '/api/v1/auth/me';

/** 주소의 경로(상대 주소면 그대로 경로로 읽는다) */
function pathOf(url: string): string {
  return new URL(url, 'http://e2e.invalid').pathname;
}

/** 이 요청에 헤더를 붙이나 — API 경로의 쓰기 4 메서드이고 로그인 · 로그아웃이 아님(계약 needsActorHeader와 같은 규칙) */
export function needsActorHeader(method: string, url: string): boolean {
  const m = method.toUpperCase();
  if (!(ACTOR_METHODS as readonly string[]).includes(m)) return false;
  const p = pathOf(url);
  if (!p.startsWith('/api/')) return false;
  return !ACTOR_EXEMPT.some((e) => e.method === m && e.path === p);
}

type Headers = Record<string, string>;
const hasHeader = (h: Headers | undefined, name: string) => !!h && Object.keys(h).some((k) => k.toLowerCase() === name.toLowerCase());

type FetchOptions = Parameters<APIRequestContext['fetch']>[1];
type Fetch = (this: APIRequestContext, urlOrRequest: string | Request, options?: FetchOptions) => ReturnType<APIRequestContext['fetch']>;

const off = new WeakSet<APIRequestContext>();
/** 문맥별 캐시(TP3027-02): 요청 문맥 → (API 출처 + 세션 쿠키 값 → 계정 id). 다른 문맥 · 다른 출처는 같은 쿠키 값이어도 따로 조회한다. */
const actorCache = new WeakMap<APIRequestContext, Map<string, string>>();
/** 캐시 키의 출처 — 상대 주소면 그 문맥의 baseURL 하나뿐이라 빈 값으로 둔다 */
function originOf(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
let origFetch: Fetch | null = null;
/** 감싼 원형(APIRequestContext.prototype) — 자체 점검이 경로마다 초기 상태로 되돌릴 때 쓴다 */
let patchedProto: { fetch: Fetch } | null = null;

/** 이 문맥의 자동 헤더를 켜고 끈다 — 끄면 시험이 넣은 헤더만 나간다(쿠키 바꿔치기 · 헤더 없음 거절 시험) */
export function setActorHeaderAuto(ctx: APIRequestContext, on: boolean): void {
  if (on) off.delete(ctx);
  else off.add(ctx);
}

/** 문맥의 세션 쿠키 값 — 절대 주소면 그 호스트의 쿠키를 먼저 */
async function sidOf(ctx: APIRequestContext, url: string): Promise<string | null> {
  const { cookies } = await ctx.storageState();
  const sids = cookies.filter((c) => c.name === SESSION_COOKIE && c.value);
  if (!sids.length) return null;
  let host: string | null = null;
  try {
    host = new URL(url).hostname;
  } catch {
    host = null;
  }
  const same = host ? sids.find((c) => c.domain.replace(/^\./, '') === host) : undefined;
  return (same ?? sids[0]).value;
}

/** 지금 세션 쿠키의 계정 id — 문맥 · 출처 · 쿠키 값마다 /auth/me 한 번. 세션이 없거나 실패하면 null */
export async function currentActorId(ctx: APIRequestContext, url = ME_PATH): Promise<string | null> {
  const sid = await sidOf(ctx, url);
  if (!sid) return null;
  let cache = actorCache.get(ctx);
  if (!cache) actorCache.set(ctx, (cache = new Map()));
  const key = `${originOf(url)} ${sid}`;
  const known = cache.get(key);
  if (known) return known;
  let meUrl = ME_PATH;
  try {
    meUrl = new URL(ME_PATH, new URL(url).origin).toString();
  } catch {
    meUrl = ME_PATH;
  }
  const get = origFetch ?? (Object.getPrototypeOf(ctx) as { fetch: Fetch }).fetch;
  const r = await get.call(ctx, meUrl, { method: 'GET' });
  if (!r.ok()) return null;
  const id = ((await r.json()) as { id?: unknown }).id;
  if (typeof id !== 'string' || !id) return null;
  cache.set(key, id);
  return id;
}

/** APIRequestContext.fetch를 감싼다(원형에 한 번) */
function patch(ctx: APIRequestContext): void {
  patchProto(Object.getPrototypeOf(ctx) as { fetch: Fetch });
}
function patchProto(proto: { fetch: Fetch }): void {
  if (origFetch) return;
  const orig = proto.fetch;
  origFetch = orig;
  patchedProto = proto;
  proto.fetch = async function (this: APIRequestContext, urlOrRequest: string | Request, options: FetchOptions = {}) {
    const req = typeof urlOrRequest === 'string' ? null : urlOrRequest;
    const url = req ? req.url() : (urlOrRequest as string);
    const method = options.method ?? req?.method() ?? 'GET';
    const headers = (options.headers ?? req?.headers()) as Headers | undefined;
    if (!off.has(this) && needsActorHeader(method, url) && !hasHeader(headers, ACTOR_HEADER)) {
      const id = await currentActorId(this, url);
      if (id) options = { ...options, headers: { ...(headers ?? {}), [ACTOR_HEADER]: id } };
    }
    return orig.call(this, urlOrRequest, options);
  };
}

/** 감싼 원형을 원래 fetch로 되돌린다 — 다음 문맥이 만들어질 때 계측 콜백이 다시 감싼다(초기 설치 상태) */
function unpatch(): void {
  if (!origFetch || !patchedProto) return;
  patchedProto.fetch = origFetch;
  origFetch = null;
  patchedProto = null;
}

/** 원래 fetch로 되돌린다(장치 시험용) */
export function uninstallActorHeaderForTest(ctx: APIRequestContext): void {
  if (!origFetch) return;
  (Object.getPrototypeOf(ctx) as { fetch: Fetch }).fetch = origFetch;
  origFetch = null;
  patchedProto = null;
}

/** 장치가 감싼 상태인가(장치 시험용) */
export const actorHeaderInstalled = (): boolean => origFetch !== null;

interface Instrumentation {
  addListener(listener: Record<string, (...a: never[]) => Promise<void> | void>): void;
}
let installed = false;
/** 장치 시험용: 리스너를 아무것도 하지 않게 — 계측 콜백 이름 · 호출 경로가 바뀐 Playwright를 흉내 낸다 */
const listenerMuted = { request: false, browser: false };
/** which를 주면 그 콜백만(request = runAfterCreateRequestContext, browser = runAfterCreateBrowserContext), 안 주면 둘 다 */
export function muteActorHeaderListenerForTest(on: boolean, which?: 'request' | 'browser'): void {
  if (!which || which === 'request') listenerMuted.request = on;
  if (!which || which === 'browser') listenerMuted.browser = on;
}

/** 설치된 playwright-core 판(호환성 오류 메시지용) */
function playwrightVersion(): string {
  try {
    return (createRequire(__filename)('playwright-core/package.json') as { version: string }).version;
  } catch {
    return '판 알 수 없음';
  }
}

const PROBE_ACTOR = 'actor-header-probe';

/**
 * 자체 점검(TP3027-01): 장치가 실제로 헤더를 붙이는지 — request 문맥과 브라우저 문맥의 page.request 각각으로 쓰기 요청 하나를
 * 이 프로세스 안에서 띄운 작은 서버(127.0.0.1, 서버 · DB에 닿지 않음)에 보내 받은 헤더를 확인한다.
 * 안 붙으면 Playwright 판과 원인을 담은 호환성 오류를 던진다 — e2e/fixtures/actor-header-setup.ts(globalSetup)가 불러 시험 실행을 중단한다.
 * Playwright가 콜백 이름 · 호출 경로를 바꾸면 설치는 성공해도 헤더가 조용히 빠지기 때문(설치 단계 검사만으로는 못 잡는다).
 */
export async function verifyActorHeader(): Promise<void> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && path === ME_PATH) {
      const hasSid = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=`).test(req.headers.cookie ?? '');
      res.statusCode = hasSid ? 200 : 401;
      res.end(JSON.stringify(hasSid ? { id: PROBE_ACTOR } : {}));
      return;
    }
    req.resume();
    res.end(JSON.stringify({ actor: req.headers[ACTOR_HEADER.toLowerCase()] ?? null }));
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const probeUrl = `${base}/api/v1/actor-header-probe`;
  const actorOf = async (ctx: APIRequestContext): Promise<string> => {
    const r = await ctx.post(probeUrl, { data: {} });
    return String(((await r.json()) as { actor: unknown }).actor ?? '없음');
  };
  const problems: string[] = [];
  // 경로마다 초기 설치 상태(공용 fetch 원형을 감싸지 않은 상태)에서 독립적으로 점검한다(TP3027-R1-01) —
  // 앞 경로의 콜백이 원형을 감싸 둔 것이 뒤 경로 콜백이 빠진 것을 가리지 않게. 끝나면 점검 전 감쌈 상태로 되돌린다.
  const before = patchedProto;
  /** 한 경로 점검: 감쌈을 풀고 → 그 경로의 문맥을 새로 만들어(그 경로의 콜백만 감쌀 수 있음) → 쓰기 하나 → 헤더 확인 */
  const probe = async (label: string, callback: string, run: () => Promise<{ got: string; wrapped: boolean }>) => {
    unpatch();
    const { got, wrapped } = await run();
    if (got !== PROBE_ACTOR)
      problems.push(
        `${label}의 쓰기에 ${ACTOR_HEADER}가 붙지 않음(받은 값 ${got}) — 원인: playwright-core 계측 콜백 ${callback}이 불리지 않았거나 ` +
          `APIRequestContext.fetch 호출 경로가 바뀜(문맥을 만든 뒤 fetch 감쌈 ${wrapped ? '있음' : '없음'})`,
      );
  };
  try {
    const cookie = { name: SESSION_COOKIE, value: 'sid-probe', domain: '127.0.0.1', path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' as const };
    await probe('request 문맥', 'runAfterCreateRequestContext', async () => {
      const rc = await request.newContext({ storageState: { cookies: [cookie], origins: [] } });
      try {
        const wrapped = origFetch !== null;
        return { got: await actorOf(rc), wrapped };
      } finally {
        await rc.dispose();
      }
    });
    const browser = await chromium.launch();
    try {
      await probe('브라우저 문맥 page.request', 'runAfterCreateBrowserContext', async () => {
        const bc = await browser.newContext();
        const wrapped = origFetch !== null;
        await bc.addCookies([{ name: SESSION_COOKIE, value: 'sid-probe', url: base }]);
        const page = await bc.newPage();
        return { got: await actorOf(page.request), wrapped };
      });
    } finally {
      await browser.close();
    }
  } finally {
    if (before && !origFetch) patchProto(before);
    await new Promise<void>((ok) => server.close(() => ok()));
  }
  if (problems.length) {
    throw new Error(
      `행위자 헤더 장치 호환성 오류 — Playwright ${playwrightVersion()}: ${problems.join(' / ')}. ` +
        `e2e/fixtures/actor-header.ts를 이 판에 맞출 것. 시험 실행을 중단한다.`,
    );
  }
}

/**
 * 이 작업자 프로세스의 Playwright 클라이언트에 장치를 단다 — playwright.config.ts에서 한 번 부른다(여러 번 불러도 한 번).
 * @playwright/test의 playwright 고정물 · request 내보내기가 쓰는 같은 playwright-core 모듈(require 캐시 하나)의 계측에 단다.
 */
export function installActorHeader(): void {
  if (installed) return;
  installed = true;
  const pw = createRequire(__filename)('playwright-core') as { _instrumentation?: Instrumentation };
  if (!pw._instrumentation) throw new Error('playwright-core 계측(_instrumentation)이 없음 — Playwright 판이 바뀌었으면 actor-header.ts를 맞출 것');
  pw._instrumentation.addListener({
    runAfterCreateRequestContext: async (ctx: APIRequestContext) => {
      if (!listenerMuted.request) patch(ctx);
    },
    runAfterCreateBrowserContext: async (ctx: BrowserContext) => {
      if (!listenerMuted.browser) patch(ctx.request);
    },
  });
}
