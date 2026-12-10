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
import { createRequire } from 'node:module';
import type { APIRequestContext, BrowserContext, Request } from '@playwright/test';

/** 계약 이름(@neodb/domain ACTOR_HEADER) — actor-header.spec.ts가 packages/domain/src/actor.ts와 같은지 시험한다(F-397: worktree dist에 없을 수 있어 복사) */
export const ACTOR_HEADER = 'X-NeoDB-Actor';
/** 계약 ACTOR_METHODS */
export const ACTOR_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;
/** 계약 ACTOR_EXEMPT_OPERATIONS의 (메서드, 경로) */
export const ACTOR_EXEMPT = [
  { method: 'POST', path: '/api/v1/auth/login' },
  { method: 'POST', path: '/api/v1/auth/logout' },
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
/** 세션 쿠키 값 → 계정 id */
const actorBySid = new Map<string, string>();
let origFetch: Fetch | null = null;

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

/** 지금 세션 쿠키의 계정 id — 쿠키 값마다 /auth/me 한 번. 세션이 없거나 실패하면 null */
export async function currentActorId(ctx: APIRequestContext, url = ME_PATH): Promise<string | null> {
  const sid = await sidOf(ctx, url);
  if (!sid) return null;
  const known = actorBySid.get(sid);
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
  actorBySid.set(sid, id);
  return id;
}

/** APIRequestContext.fetch를 감싼다(원형에 한 번) */
function patch(ctx: APIRequestContext): void {
  const proto = Object.getPrototypeOf(ctx) as { fetch: Fetch };
  if (origFetch) return;
  const orig = proto.fetch;
  origFetch = orig;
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

/** 원래 fetch로 되돌린다(장치 시험용) */
export function uninstallActorHeaderForTest(ctx: APIRequestContext): void {
  if (!origFetch) return;
  (Object.getPrototypeOf(ctx) as { fetch: Fetch }).fetch = origFetch;
  origFetch = null;
}

/** 장치가 감싼 상태인가(장치 시험용) */
export const actorHeaderInstalled = (): boolean => origFetch !== null;

interface Instrumentation {
  addListener(listener: Record<string, (...a: never[]) => Promise<void> | void>): void;
}
let installed = false;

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
    runAfterCreateRequestContext: async (ctx: APIRequestContext) => patch(ctx),
    runAfterCreateBrowserContext: async (ctx: BrowserContext) => patch(ctx.request),
  });
}
