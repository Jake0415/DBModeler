// 행위자 헤더 장치(actor-header.ts · T-P3-027) 시험 — 이 파일 안에서 띄운 작은 HTTP 서버가 받은 헤더를 그대로 돌려준다(DB · API 서버 불필요).
// 서버: POST /api/v1/auth/login → 쿠키 neodb_sid=<본문 id>, GET /api/v1/auth/me → 쿠키 계정({ id }) 또는 401, 그 밖 → 받은 헤더를 JSON으로.
// 장치는 playwright.config.ts가 작업자마다 설치한다 — 여기서는 설치된 상태를 그대로 쓴다.
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { ACTOR_EXEMPT, ACTOR_HEADER, ACTOR_METHODS, actorHeaderInstalled, needsActorHeader, SESSION_COOKIE, setActorHeaderAuto } from './actor-header';

let server: Server;
let base = '';
let meHits = 0;

const sidOf = (req: IncomingMessage) => /(?:^|;\s*)neodb_sid=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? null;

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      res.setHeader('content-type', 'application/json');
      if (req.method === 'POST' && path === '/api/v1/auth/login') {
        const id = (JSON.parse(body || '{}') as { id?: string }).id ?? 'nobody';
        res.setHeader('set-cookie', `${SESSION_COOKIE}=sid-${id}; Path=/`);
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
        res.end(JSON.stringify({ id: sid.replace(/^sid-/, '') }));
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

test('[T-P3-027] page.request(브라우저 문맥 쿠키)도 같은 규칙으로 붙인다', async ({ page, context }) => {
  await context.addCookies([{ name: SESSION_COOKIE, value: 'sid-town', url: base }]);
  expect(await sent(await page.request.put(`${base}/api/v1/things/1`))).toBe('town');
  expect(await sent(await page.request.get(`${base}/api/v1/things/1`))).toBeNull();
  await context.addCookies([{ name: SESSION_COOKIE, value: 'sid-tadm', url: base }]);
  expect(await sent(await page.request.post(`${base}/api/v1/things`))).toBe('tadm');
});
