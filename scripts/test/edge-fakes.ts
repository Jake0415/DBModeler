// [T-P1-19] 기동 점검 ⑩(neodb-web · nginx)의 가짜 도구 — 정상으로 뜬 nginx가 내는 응답을 흉내 낸다.
// scripts/test/prod-run.test.ts(전체 점검 흐름) · prod-edge.test.ts(⑩ 판정)가 같이 쓴다. 시험 파일이 아니다(이름이 *.test.ts가 아님).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type EdgeReq = { url?: string; method?: string; headers?: Record<string, string>; body?: string; bodySize?: number; tls?: boolean; maxVersion?: string; alpn?: string[] };
export type EdgeRes = Record<string, any>;
export const FAKE_FP = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).toUpperCase().padStart(2, '0')).join(':');
export const FAKE_KEY = '-----BEGIN PRIVATE KEY-----\nT19FAKEKEYMATERIAL0123456789abcdefghijklmnop\n-----END PRIVATE KEY-----\n';
export const LOGIN_REQ_ID = 'a'.repeat(32);
export const NGINX_PEER = '172.31.0.1';
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

/** 정상 nginx 응답 — over(요청)가 값을 돌려주면 그것을 쓴다 */
export function edgeFakes({ over, browser, collabUp }: { over?: (r: EdgeReq, i: number) => EdgeRes | undefined; browser?: (spec: any) => any; collabUp?: () => boolean } = {}) {
  let n = 0;
  // T-P6-701 — erd-collab 상태: 떠 있으면 /collab 업그레이드가 collab까지 가 101, 멈추면 nginx가 503. collabUp을 주면 그것(가짜 docker 상태)을 따른다
  const state = { up: true };
  const isUp = () => (collabUp ? collabUp() : state.up);
  const collab = { stop: () => { state.up = false; return { ok: true, detail: '' }; }, start: () => { state.up = true; return { ok: true, detail: 'running healthy' }; } };
  let wrongLogins = 0;
  const calls: EdgeReq[] = [];
  const sec = (id?: string) => ({ 'strict-transport-security': 'max-age=31536000', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin', 'x-request-id': id ?? (n++).toString(16).padStart(32, 'b'), server: 'nginx' });
  const res = (status: number, body = '', headers: Record<string, string> = {}, id?: string): EdgeRes => ({ status, headers: { ...sec(id), ...headers }, body, bytes: body.length });
  const answer = (r: EdgeReq): EdgeRes => {
    if (r.tls) return { ok: true, protocol: r.maxVersion === 'TLSv1.2' ? 'TLSv1.2' : 'TLSv1.3', alpn: r.alpn ? 'h2' : null, fingerprint256: FAKE_FP };
    const u = new URL(r.url!);
    // 80 → HTTPS 게시 포트(가짜 ports.https 18443 — 진입 스크립트가 NEODB_HTTPS_PORT로 만든 조각, TP119-03)
    if (u.protocol === 'http:') return { status: 301, headers: { location: `https://127.0.0.1:18443${u.pathname}${u.search}` }, body: '' };
    const p = u.pathname;
    if (p === '/') return res(200, '<!DOCTYPE html><div id="root"></div><script type="module" crossorigin src="/assets/index-T19.js"></script>', { 'cache-control': 'no-cache' });
    if (p === '/dictionary/terms') return res(200, '<div id="root"></div>', { 'cache-control': 'no-cache' });
    if (p === '/assets/index-T19.js') return res(200, 'x', { 'cache-control': 'max-age=315360000' });
    if (p.startsWith('/assets/')) return res(404, '<html>404</html>');
    if (p === '/api/healthz') return res(200, '{"ok":true}');
    if (p === '/api/v1/auth/login' && String(r.body).includes('t19-nobody')) {
      wrongLogins++;
      return wrongLogins <= 10 ? res(401, '{"code":"unauthenticated","message":"ID 또는 비밀번호가 맞지 않습니다"}')
        : res(429, '{"code":"rate_limited","message":"요청을 처리하지 않았습니다"}', { 'retry-after': '63' });
    }
    if (p === '/api/v1/auth/login') return res(200, '{"ok":true,"pwChangeRequired":false}', { 'set-cookie': 'neodb_sid=T19SESSION; Path=/; HttpOnly; Secure; SameSite=Lax' }, LOGIN_REQ_ID);
    if (p === '/api/v1/dictionary/t19-big') return res(413, '{"code":"payload_too_large","message":"요청을 보내지 않았습니다"}');
    if (p.startsWith('/api/v1/uploads/')) return res(404, '{"message":"Cannot POST /api/v1/uploads/t19-probe","error":"Not Found","statusCode":404}');
    if (p === '/api/v1/events') return res(404, '{"statusCode":404}', { 'x-accel-buffering': 'no' });
    if (p.startsWith('/collab') && isUp()) return { status: 101, headers: { upgrade: 'websocket', connection: 'upgrade' }, upgraded: true };
    if (p.startsWith('/collab')) return res(503, '{"code":"collab_unavailable","message":"공동 편집에 연결하지 않았습니다"}', { 'retry-after': '30' });
    return res(404, '{"message":"Cannot GET","statusCode":404}');
  };
  const edgeClient = (reqs: EdgeReq[]) => reqs.map((r) => { calls.push(r); return over?.(r, calls.length - 1) ?? answer(r); });
  const browserProbe = (spec: any) => browser?.(spec) ?? spec.urls.map((url: string) => ({ url, status: 200, rootChildren: 1, csp: [], console: spec.cookies.length ? [] : ['Failed to load resource: the server responded with a status of 401 ()'], pageErrors: [], failed: [], text: 'NeoDB' }));
  const certMaker = ({ dir }: { dir: string }) => {
    writeFileSync(join(dir, 'neodb-tls-cert'), '-----BEGIN CERTIFICATE-----\nT19\n-----END CERTIFICATE-----\n');
    writeFileSync(join(dir, 'neodb-tls-key'), FAKE_KEY);
    return { fingerprint256: FAKE_FP, key: FAKE_KEY };
  };
  const freePorts = (k: number) => [18443, 18080].slice(0, k);
  // 가짜 시계 — sleep만큼만 흐른다(로그인 시간 경계를 기다리지 않고 판정)
  let clock = 1_000_000;
  const sleep = (ms: number) => { clock += ms; };
  const now = () => clock;
  return { edgeClient, browserProbe, certMaker, freePorts, calls, sleep, now, collab };
}

/** nginx 접근 로그(JSON 한 줄씩) — 로그인 요청(LOGIN_REQ_ID)과 다른 요청 10줄 · 오류 응답(429 · 413 · 503 — 질의 없는 경로) 3줄 */
export function accessLog(over: Record<string, unknown> = {}) {
  const lines = Array.from({ length: 10 }, (_, i) => JSON.stringify({ time: '2026-12-04T00:00:00+00:00', request_id: (i + 1).toString(16).padStart(32, 'c'), remote_addr: NGINX_PEER, method: 'GET', path: '/', status: 200 }));
  for (const [path, status] of [['/api/v1/auth/login', 429], ['/api/v1/dictionary/t19-big', 413], ['/collab/t19-doc', 503]] as const) {
    lines.push(JSON.stringify({ time: '2026-12-04T00:00:00+00:00', request_id: String(status).padStart(32, 'e'), remote_addr: NGINX_PEER, method: 'POST', path, status }));
  }
  lines.push(JSON.stringify({ time: '2026-12-04T00:00:01+00:00', request_id: LOGIN_REQ_ID, remote_addr: NGINX_PEER, method: 'POST', path: '/api/v1/auth/login', status: 200, upstream: '10.231.1.2:4310', upstream_status: '200', ...over }));
  return `${lines.join('\n')}\n`;
}
