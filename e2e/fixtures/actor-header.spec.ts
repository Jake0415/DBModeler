// 행위자 헤더 장치(actor-header.ts · T-P3-027) 시험 — 이 파일 안에서 띄운 작은 HTTP 서버가 받은 헤더를 그대로 돌려준다(DB · API 서버 불필요).
// 서버: POST /api/v1/auth/login → 쿠키 neodb_sid=<본문 id>, GET /api/v1/auth/me → 쿠키 계정({ id }) 또는 401, 그 밖 → 받은 헤더를 JSON으로.
// 장치는 playwright.config.ts가 작업자마다 설치한다 — 여기서는 설치된 상태를 그대로 쓴다.
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import {
  ACTOR_EXEMPT,
  ACTOR_HEADER,
  ACTOR_METHODS,
  actorHeaderInstalled,
  muteActorHeaderListenerForTest,
  needsActorHeader,
  SESSION_COOKIE,
  setActorHeaderAuto,
  uninstallActorHeaderForTest,
  verifyActorHeader,
} from './actor-header';

let server: Server;
let base = '';
let meHits = 0;
/** /auth/me가 돌려주는 id 끝에 붙인다 — 같은 쿠키 값이라도 다른 계정으로 답하게(캐시 격리 시험) */
let meSuffix = '';
const pwVersion = (JSON.parse(readFileSync(require.resolve('playwright-core/package.json'), 'utf8')) as { version: string }).version;

/** 요청 문맥에 같은 세션 쿠키 값을 넣는다 — 시험 서버의 로그인이 그 값을 Set-Cookie로 돌려준다 */
async function addCookie(ctx: APIRequestContext, value: string) {
  expect((await ctx.post('/api/v1/auth/login', { data: { sid: value } })).status()).toBe(200);
}

const sidOf = (req: IncomingMessage) => /(?:^|;\s*)neodb_sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? null;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && path === '/api/v1/auth/login') {
        const b = JSON.parse(body || '{}') as { id?: string; sid?: string };
        res.setHeader('set-cookie', `${SESSION_COOKIE}=${b.sid ?? `sid-${b.id ?? 'nobody'}`}; Path=/`);
        res.end(JSON.stringify({ ok: true, actor: req.headers[ACTOR_HEADER.toLowerCase()] ?? null }));
        return;
      }
      if (req.method === 'GET' && path === '/api/v1/auth/me') {
        meHits++;
        const sid = sidOf(req);
        if (!sid) {
          res.statusCode = 401;
          res.end('{}');
          return;
        }
        res.end(JSON.stringify({ id: sid.replace(/^sid-/, '') + meSuffix }));
        return;
      }
      res.end(JSON.stringify({ method: req.method, actor: req.headers[ACTOR_HEADER.toLowerCase()] ?? null }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  await new Promise<void>((ok) => server.close(() => ok()));
});

/** 받은 행위자 헤더(없으면 null) */
const sent = async (r: Awaited<ReturnType<APIRequestContext['get']>>) => ((await r.json()) as { actor: string | null }).actor;

async function loginAs(ctx: APIRequestContext, id: string) {
  expect((await ctx.post('/api/v1/auth/login', { data: { id } })).status()).toBe(200);
}

test('[T-P3-027] 헤더 이름 · 쓰기 메서드 · 제외 경로가 계약(@neodb/domain actor.ts)과 같다', () => {
  const src = readFileSync(resolve(__dirname, '../../packages/domain/src/actor.ts'), 'utf8');
  expect(/export const ACTOR_HEADER = '([^']+)'/.exec(src)?.[1]).toBe(ACTOR_HEADER);
  const methods = /export const ACTOR_METHODS = \[([^\]]+)\]/.exec(src)?.[1].match(/'([A-Z]+)'/g)?.map((s) => s.slice(1, -1));
  expect(methods).toEqual([...ACTOR_METHODS]);
  const exempt = [...src.matchAll(/operationId: '\w+', method: '([A-Z]+)', path: '([^']+)'/g)].map((m) => ({ method: m[1], path: m[2] }));
  expect(exempt).toEqual(ACTOR_EXEMPT.map((e) => ({ ...e })));
  // 세션 쿠키 이름 = apps/api SESSION_COOKIE
  const session = readFileSync(resolve(__dirname, '../../apps/api/src/auth/session.service.ts'), 'utf8');
  expect(/export const SESSION_COOKIE = '([^']+)'/.exec(session)?.[1]).toBe(SESSION_COOKIE);
});

test('[T-P3-027] needsActorHeader — 쓰기 4 메서드의 API 경로만, 로그인 · 로그아웃 제외', () => {
  for (const m of ['POST', 'put', 'Patch', 'DELETE']) expect(needsActorHeader(m, '/api/v1/approvals')).toBe(true);
  for (const m of ['GET', 'HEAD', 'OPTIONS']) expect(needsActorHeader(m, '/api/v1/approvals')).toBe(false);
  expect(needsActorHeader('POST', '/api/v1/auth/login')).toBe(false);
  expect(needsActorHeader('POST', 'http://localhost:5173/api/v1/auth/logout')).toBe(false);
  expect(needsActorHeader('POST', '/api/v1/auth/change-password')).toBe(true);
  expect(needsActorHeader('POST', 'http://localhost:5173/api/v1/auth/login?x=1')).toBe(false);
  expect(needsActorHeader('POST', '/healthz')).toBe(false);
});

test('[T-P3-027] request 문맥 — 쓰기에만 지금 세션 계정 id를 붙이고 읽기 · 로그인에는 붙이지 않는다', async () => {
  const ctx = await request.newContext({ baseURL: base });
  try {
    expect(actorHeaderInstalled()).toBe(true);
    await loginAs(ctx, 'tmod');
    for (const method of ACTOR_METHODS) expect(await sent(await ctx.fetch('/api/v1/things', { method })), method).toBe('tmod');
    expect(await sent(await ctx.post('/api/v1/things', { data: { a: 1 } }))).toBe('tmod');
    expect(await sent(await ctx.delete(`${base}/api/v1/things/1`))).toBe('tmod');
    expect(await sent(await ctx.get('/api/v1/things'))).toBeNull();
    expect(await sent(await ctx.post('/api/v1/auth/logout'))).toBeNull();
    // 로그인 요청 자신에도 붙이지 않는다
    expect(((await (await ctx.post('/api/v1/auth/login', { data: { id: 'tmod' } })).json()) as { actor: string | null }).actor).toBeNull();
  } finally {
    await ctx.dispose();
  }
});

test('[T-P3-027] 같은 문맥에서 다른 계정으로 로그인하면 새 계정 id — 쿠키 값마다 /auth/me 한 번', async () => {
  const ctx = await request.newContext({ baseURL: base });
  try {
    meHits = 0;
    await loginAs(ctx, 'tda');
    expect(await sent(await ctx.post('/api/v1/things'))).toBe('tda');
    expect(await sent(await ctx.patch('/api/v1/things/1'))).toBe('tda');
    expect(meHits).toBe(1);
    await loginAs(ctx, 'tbiz');
    expect(await sent(await ctx.post('/api/v1/things'))).toBe('tbiz');
    expect(meHits).toBe(2);
  } finally {
    await ctx.dispose();
  }
});

test('[T-P3-027] 세션이 없으면 붙이지 않고, 시험이 넣은 헤더는 그대로 둔다', async () => {
  const ctx = await request.newContext({ baseURL: base });
  try {
    expect(await sent(await ctx.post('/api/v1/things'))).toBeNull();
    await loginAs(ctx, 'tmod');
    expect(await sent(await ctx.post('/api/v1/things', { headers: { 'x-neodb-actor': 'someone-else' } }))).toBe('someone-else');
  } finally {
    await ctx.dispose();
  }
});

test('[T-P3-027] 끄기 옵션 — setActorHeaderAuto(ctx, false)인 문맥만 붙이지 않고, 다시 켜면 붙인다', async () => {
  const a = await request.newContext({ baseURL: base });
  const b = await request.newContext({ baseURL: base });
  try {
    await loginAs(a, 'tmod');
    await loginAs(b, 'tda');
    setActorHeaderAuto(a, false);
    expect(await sent(await a.post('/api/v1/things'))).toBeNull();
    expect(await sent(await b.post('/api/v1/things'))).toBe('tda');
    setActorHeaderAuto(a, true);
    expect(await sent(await a.post('/api/v1/things'))).toBe('tmod');
  } finally {
    await a.dispose();
    await b.dispose();
  }
});

test('[T-P3-027][TP3027-02] 캐시는 문맥별 — 같은 쿠키 값을 가진 두 문맥이 각각 /auth/me로 조회한다', async () => {
  const a = await request.newContext({ baseURL: base });
  const b = await request.newContext({ baseURL: base });
  try {
    meHits = 0;
    meSuffix = '';
    await addCookie(a, 'sid-same');
    expect(await sent(await a.post('/api/v1/things'))).toBe('same');
    // 같은 쿠키 값이지만 다른 문맥 — 서버가 다른 계정으로 답하면 그 계정이어야 한다(앞 문맥의 id 재사용 금지)
    meSuffix = '-b';
    await addCookie(b, 'sid-same');
    expect(await sent(await b.post('/api/v1/things'))).toBe('same-b');
    expect(meHits).toBe(2);
    // 각 문맥 안에서는 캐시를 그대로 쓴다
    expect(await sent(await a.post('/api/v1/things'))).toBe('same');
    expect(meHits).toBe(2);
  } finally {
    meSuffix = '';
    await a.dispose();
    await b.dispose();
  }
});

test('[T-P3-027][TP3027-01] 자체 점검 — 정상이면 request · page.request 모두 헤더가 붙어 통과한다', async () => {
  await expect(verifyActorHeader()).resolves.toBeUndefined();
});

test('[T-P3-027][TP3027-01] 자체 점검 — 계측 콜백이 불리지 않으면 Playwright 판과 원인을 담은 호환성 오류로 중단한다', async () => {
  const ctx = await request.newContext({ baseURL: base });
  try {
    // 콜백 이름 · 호출 경로가 바뀐 Playwright를 흉내: 리스너가 아무것도 하지 않고, 감싼 fetch도 없다
    muteActorHeaderListenerForTest(true);
    uninstallActorHeaderForTest(ctx);
    expect(actorHeaderInstalled()).toBe(false);
    const err = await verifyActorHeader().then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(err).not.toBeNull();
    expect(err!.message).toContain('호환성 오류');
    expect(err!.message).toContain(`Playwright ${pwVersion}`);
    expect(err!.message).toContain('request');
  } finally {
    muteActorHeaderListenerForTest(false);
    await ctx.dispose();
  }
  // 되살리면 새 문맥에서 다시 감싸 붙는다
  const again = await request.newContext({ baseURL: base });
  try {
    expect(actorHeaderInstalled()).toBe(true);
    await loginAs(again, 'tmod');
    expect(await sent(await again.post('/api/v1/things'))).toBe('tmod');
  } finally {
    await again.dispose();
  }
});

/** 자체 점검을 돌려 오류를 받는다(통과하면 null) — 끝나면 콜백을 모두 되살린다 */
async function verifyError(): Promise<Error | null> {
  try {
    return await verifyActorHeader().then(
      () => null,
      (e: unknown) => e as Error,
    );
  } finally {
    muteActorHeaderListenerForTest(false);
  }
}

/** 장치가 이미 공용 fetch 원형을 감싼 상태를 만든다(작업자에서 앞 시험들이 문맥을 만든 뒤와 같음) — 이 상태가 점검을 통과시키면 안 된다 */
async function wrapSharedFetch(): Promise<void> {
  const warm = await request.newContext({ baseURL: base });
  await warm.dispose();
  expect(actorHeaderInstalled()).toBe(true);
}

test('[T-P3-027][TP3027-R1-01] 자체 점검 — request 문맥 콜백만 빠져도(브라우저 콜백은 정상) request 경로 이름 · 판 · 원인을 담아 중단한다', async () => {
  await wrapSharedFetch();
  muteActorHeaderListenerForTest(true, 'request');
  const err = await verifyError();
  expect(err).not.toBeNull();
  expect(err!.message).toContain('호환성 오류');
  expect(err!.message).toContain(`Playwright ${pwVersion}`);
  expect(err!.message).toContain('request 문맥');
  expect(err!.message).toContain('runAfterCreateRequestContext');
  expect(err!.message).not.toContain('page.request');
  expect(err!.message).not.toContain('runAfterCreateBrowserContext');
});

test('[T-P3-027][TP3027-R1-01] 자체 점검 — 브라우저 문맥 콜백만 빠져도(request 콜백은 정상) page.request 경로 이름 · 판 · 원인을 담아 중단한다', async () => {
  await wrapSharedFetch();
  muteActorHeaderListenerForTest(true, 'browser');
  const err = await verifyError();
  expect(err).not.toBeNull();
  expect(err!.message).toContain('호환성 오류');
  expect(err!.message).toContain(`Playwright ${pwVersion}`);
  expect(err!.message).toContain('page.request');
  expect(err!.message).toContain('runAfterCreateBrowserContext');
  expect(err!.message).not.toContain('request 문맥');
  expect(err!.message).not.toContain('runAfterCreateRequestContext');
});

test('[T-P3-027] page.request(브라우저 문맥 쿠키)도 같은 규칙으로 붙인다', async ({ page, context }) => {
  await context.addCookies([{ name: SESSION_COOKIE, value: 'sid-town', url: base }]);
  expect(await sent(await page.request.put(`${base}/api/v1/things/1`))).toBe('town');
  expect(await sent(await page.request.get(`${base}/api/v1/things/1`))).toBeNull();
  await context.addCookies([{ name: SESSION_COOKIE, value: 'sid-tadm', url: base }]);
  expect(await sent(await page.request.post(`${base}/api/v1/things`))).toBe('tadm');
});
