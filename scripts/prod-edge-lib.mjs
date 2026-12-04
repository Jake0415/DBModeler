// 사용자 입구 neodb-web(nginx — T-P1-19 · 인프라 03 §4 · §8 · §14 I-02 · §17.4)의 기동 점검 ⑩과 그 도구들.
// 기동 점검기(scripts/prod-run-lib.mjs runComposeCheck)가 부른다. docker · openssl은 주입받은 실행기(exec)로, 호스트에서 여는 HTTPS 요청 ·
// 헤드리스 Chromium · 빈 포트 찾기는 주입받은 함수(edgeClient · browserProbe · freePorts)로만 — 시험은 가짜를 넣는다(scripts/test/prod-edge.test.ts).
import { spawnSync } from 'node:child_process';
import { randomBytes, randomInt } from 'node:crypto';
import { chmodSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TLS_SECRETS, checkNginxConf, nginxFilesFromDump } from './prod-lib.mjs';

const tail = (s, n = 3) => String(s ?? '').trim().split(/\r?\n/).slice(-n).join(' ⏎ ');

/**
 * 시험용 자체 서명 인증서 · 키(P-256, 2일)를 비밀 폴더(저장소 밖 임시 폴더)에 만든다 — 커밋하지 않고 점검이 끝나면 폴더째 지운다.
 * nginx(UID 101)가 읽게 0444 — 시험 파일에만(운영은 UID 101 소유 · 0400). 돌려주는 값 = 인증서 SHA-256 지문(콜론 구분 대문자 — Node 꼴).
 */
export function makeTestCert({ exec, dir, cwd, fsx = { chmodSync, readFileSync } }) {
  const cert = join(dir, TLS_SECRETS.cert);
  const key = join(dir, TLS_SECRETS.key);
  const r = exec('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes', '-days', '2', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1', '-keyout', key, '-out', cert], { cwd, env: { ...process.env, MSYS_NO_PATHCONV: '1', MSYS2_ARG_CONV_EXCL: '*' } });
  if (r.code !== 0) throw new Error(`시험 인증서를 만들지 못했습니다(openssl ${r.code}): ${tail(r.stderr, 2)}`);
  for (const f of [cert, key]) { try { fsx.chmodSync(f, 0o444); } catch { /* 윈도우 */ } }
  const fp = exec('openssl', ['x509', '-in', cert, '-noout', '-fingerprint', '-sha256'], { cwd, env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  const m = /=([0-9A-F:]{95})/i.exec(fp.stdout ?? '');
  if (fp.code !== 0 || !m) throw new Error(`시험 인증서 지문을 읽지 못했습니다: ${tail(fp.stderr, 1)}`);
  return { fingerprint256: m[1].toUpperCase(), key: fsx.readFileSync(key, 'utf8') };
}

/** 호스트에서 비어 있는 TCP 포트 n개(127.0.0.1) — 운영 443 · 80 대신 시험 프로젝트가 게시한다 */
export function defaultFreePorts(n) {
  const js = `const net=require('node:net');(async()=>{const out=[];const keep=[];for(let i=0;i<${Number(n)};i++){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));out.push(s.address().port);keep.push(s);}for(const s of keep)s.close();console.log(JSON.stringify(out));})();`;
  const r = spawnSync(process.execPath, ['-e', js], { encoding: 'utf8', timeout: 15000 });
  const ports = JSON.parse(r.stdout.trim());
  if (!Array.isArray(ports) || ports.length !== n) throw new Error('빈 포트를 찾지 못했습니다');
  return ports;
}

/**
 * 시험 프로젝트의 neodb-web 변수 — 호스트 게시는 127.0.0.1의 빈 포트, net-app 서브넷 · web 주소는 실행마다 무작위(10.231.<100~249>.0/24 · .10).
 * 운영 기본값(0.0.0.0:443 · 80 · 10.231.10.0/24)과 겹치지 않게 한다.
 */
export function edgeEnv({ freePorts = defaultFreePorts, octet = randomInt(100, 250) } = {}) {
  const [https, http] = freePorts(2);
  return { NEODB_WEB_BIND: '127.0.0.1', NEODB_HTTPS_PORT: String(https), NEODB_HTTP_PORT: String(http),
    NEODB_NET_APP_SUBNET: `10.231.${octet}.0/24`, NEODB_WEB_APP_IP: `10.231.${octet}.10` };
}

/** 호스트에서 차례로 보내는 요청(node -e) — 인자 하나(base64 JSON 목록). 응답 머리 · 본문 앞 4KB · 크기, TLS 연결 정보 */
export const EDGE_CLIENT_JS = `
const https = require('node:https'); const http = require('node:http'); const tls = require('node:tls');
const one = (r) => new Promise((res) => {
  if (r.tls) {
    const s = tls.connect({ host: r.host, port: r.port, servername: r.servername, rejectUnauthorized: false, ALPNProtocols: r.alpn, minVersion: r.minVersion, maxVersion: r.maxVersion }, () => {
      const c = s.getPeerCertificate(); res({ ok: true, protocol: s.getProtocol(), alpn: s.alpnProtocol || null, fingerprint256: c.fingerprint256 }); s.end(); });
    s.on('error', (e) => res({ ok: false, error: e.code || e.message })); s.setTimeout(8000, () => { s.destroy(); res({ ok: false, error: 'timeout' }); });
    return;
  }
  const u = new URL(r.url); const mod = u.protocol === 'https:' ? https : http;
  const body = r.bodySize ? Buffer.alloc(r.bodySize, 97) : r.body !== undefined ? Buffer.from(r.body) : null;
  const headers = { ...(r.headers || {}) }; if (body) headers['content-length'] = body.length;
  const q = mod.request(u, { method: r.method || 'GET', headers, rejectUnauthorized: false, agent: false }, (resp) => {
    const chunks = []; let n = 0;
    resp.on('data', (c) => { n += c.length; if (n <= 4096) chunks.push(c); });
    resp.on('end', () => res({ status: resp.statusCode, headers: resp.headers, body: Buffer.concat(chunks).toString('utf8').slice(0, 4096), bytes: n }));
    resp.on('error', (e) => res({ status: resp.statusCode, headers: resp.headers, error: e.code || e.message }));
  });
  q.on('upgrade', (resp, sock) => { sock.destroy(); res({ status: resp.statusCode, headers: resp.headers, upgraded: true }); });
  q.on('error', (e) => res({ error: e.code || e.message }));
  q.setTimeout(r.timeoutMs || 20000, () => q.destroy(new Error('timeout')));
  if (body) q.end(body); else q.end();
});
(async () => { const reqs = JSON.parse(Buffer.from(process.argv[1], 'base64').toString('utf8')); const out = [];
  for (const r of reqs) out.push(await one(r)); console.log(JSON.stringify(out)); })();
`;

/** 실제 요청기 — 요청 목록을 순서대로 보내고 응답 목록을 돌려준다 */
export function defaultEdgeClient(requests) {
  const r = spawnSync(process.execPath, ['-e', EDGE_CLIENT_JS, Buffer.from(JSON.stringify(requests)).toString('base64')], { encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  try { return JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); } catch { return requests.map(() => ({ error: `요청기 실행 실패: ${tail(r.stderr, 2)}` })); }
}

/** 헤드리스 Chromium(playwright — 저장소 의존성)으로 화면을 연다: CSP 위반(securitypolicyviolation) · 콘솔 오류 · 페이지 오류 · 실패한 요청 */
export const BROWSER_JS = `
const { createRequire } = require('node:module');
const spec = JSON.parse(Buffer.from(process.argv[1], 'base64').toString('utf8'));
const { chromium } = createRequire(spec.root + '/package.json')('playwright');
let browser = null;
(async () => {
  browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  if (spec.cookies && spec.cookies.length) await ctx.addCookies(spec.cookies);
  const out = [];
  for (const url of spec.urls) {
    const page = await ctx.newPage(); const r = { url, console: [], pageErrors: [], csp: [], failed: [] };
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    page.on('console', (m) => { if (m.type() === 'error') r.console.push(m.text().slice(0, 300)); if (/Content.Security.Policy|Refused to/i.test(m.text())) r.csp.push('console: ' + m.text().slice(0, 300)); });
    page.on('pageerror', (e) => r.pageErrors.push(String(e).slice(0, 300)));
    page.on('requestfailed', (q) => r.failed.push(q.url() + ' ' + ((q.failure() && q.failure().errorText) || '')));
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    r.status = resp ? resp.status() : 0; await page.waitForTimeout(800);
    r.csp.push(...(await page.evaluate(() => window.__csp || [])));
    r.rootChildren = await page.evaluate(() => (document.getElementById('root') ? document.getElementById('root').childElementCount : -1));
    r.text = (await page.evaluate(() => document.body.innerText || '')).slice(0, 200);
    out.push(r); await page.close();
  }
  console.log(JSON.stringify(out));
})().catch((e) => { console.log(JSON.stringify({ error: String(e && e.message || e).slice(0, 300) })); })
  // 실패해도 브라우저를 닫고 끝낸다 — 남은 브라우저 프로세스가 이 탐침을 붙잡지 않게
  .finally(async () => { try { if (browser) await browser.close(); } catch { /* 이미 닫힘 */ } process.exit(0); });
`;

/** 실제 브라우저 탐침 — { root, urls, cookies } → 페이지별 결과 목록(실행 실패면 { error }) */
export function defaultBrowserProbe(spec) {
  const r = spawnSync(process.execPath, ['-e', BROWSER_JS, Buffer.from(JSON.stringify(spec)).toString('base64')], { encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  try { return JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); } catch { return { error: `브라우저 탐침 실행 실패: ${tail(r.stderr, 2)}` }; }
}

/** 응답 머리 하나(소문자 이름) — 여러 값이면 쉼표로 */
const hv = (res, name) => { const v = res?.headers?.[name.toLowerCase()]; return Array.isArray(v) ? v.join(', ') : v ?? null; };
const REQ_ID_RE = /^[0-9a-f]{32}$/;
/** nginx가 붙이는 보안 헤더 — 모든 응답(오류 포함) */
export function securityHeaderProblems(res) {
  const out = [];
  const csp = hv(res, 'content-security-policy') ?? '';
  if (!/max-age=\d+/.test(hv(res, 'strict-transport-security') ?? '')) out.push('HSTS 없음');
  if (!/default-src 'self'/.test(csp) || !/script-src 'self'(;|$)/.test(csp) || !/frame-ancestors 'none'/.test(csp) || /unsafe-/.test(csp)) out.push(`CSP 다름(${csp || '없음'})`);
  if (hv(res, 'x-content-type-options') !== 'nosniff') out.push('nosniff 없음');
  if (!hv(res, 'referrer-policy')) out.push('Referrer-Policy 없음');
  if (!REQ_ID_RE.test(hv(res, 'x-request-id') ?? '')) out.push(`X-Request-Id 꼴 다름(${hv(res, 'x-request-id')})`);
  if (hv(res, 'server') && /\d/.test(hv(res, 'server'))) out.push(`Server에 판 노출(${hv(res, 'server')})`);
  return out;
}

const brief = (res) => (res ? `${res.status ?? res.error ?? '?'} ${String(res.body ?? '').replace(/\s+/g, ' ').slice(0, 120)}` : '응답 없음');
const json = (s) => { try { return JSON.parse(s); } catch { return null; } };

/** 접근 로그(JSON 한 줄씩) — 요청 ID로 찾는다 */
export function accessLogLines(text) {
  return String(text ?? '').split(/\r?\n/).map((l) => json(l.trim())).filter((j) => j && typeof j === 'object' && j.request_id);
}

/** api 컨테이너 안에서 argon2id 해시 · 앱 계정 DB 질의를 하는 일회용 스크립트(node -e) */
export const ARGON2_JS = "import('@node-rs/argon2').then(async (m) => { console.log(await m.hash(process.argv[1])); })";

/**
 * 기동 점검 ⑩ — neodb-web(nginx). 부르는 쪽(runComposeCheck)이 step으로 감싸 check를 넘긴다.
 * ctx: { d(docker 인자) · dc(compose 인자) · psql(SQL) · check · project · names · ports{https,http} · edge(edgeEnv 결과) · cert{fingerprint256} ·
 *        root · edgeClient · browserProbe · sleep · info · oneShotSecret(이름, 값) · probeOnApp(대상) }
 */
export function runEdgeChecks(ctx) {
  const { d, psql, check, names, ports, edge, cert, root, edgeClient, browserProbe, sleep, info, oneShotSecret, probeOnApp } = ctx;
  const web = names.web;
  const base = `https://127.0.0.1:${ports.https}`;
  const origin = { origin: base };
  const send = (reqs) => edgeClient(reqs);
  info.edge = { https: Number(ports.https), http: Number(ports.http), subnet: edge.NEODB_NET_APP_SUBNET, webIp: edge.NEODB_WEB_APP_IP };

  // 1) 설정 — nginx -t · 실제 이미지 안 설정(nginx -T)을 03 §4 요점으로 · 저장소 파일과 같은지
  const t = d(['exec', web, 'nginx', '-t']);
  check('nginx -t 통과(컨테이너 안 — 비루트 · 읽기 전용 루트 · erd-collab 없음)', t.code === 0 && /test is successful/.test(t.stderr + t.stdout), tail(t.stderr + t.stdout, 2));
  const dump = d(['exec', web, 'nginx', '-T']);
  const live = nginxFilesFromDump(dump.stdout);
  const viol = checkNginxConf(live);
  check('nginx -T 설정이 03 §4 요점 그대로(checkNginxConf 위반 0)', dump.code === 0 && viol.length === 0, viol.join(' / '));
  const repo = { '/etc/nginx/nginx.conf': 'infra/nginx/nginx.conf', '/etc/nginx/neodb/security-headers.conf': 'infra/nginx/neodb/security-headers.conf', '/etc/nginx/neodb/proxy-api.conf': 'infra/nginx/neodb/proxy-api.conf' };
  const diff = Object.entries(repo).filter(([p, f]) => (live[p] ?? '').replace(/\r\n/g, '\n').trimEnd() !== readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n').trimEnd()).map(([p]) => p);
  check('이미지 안 설정 = 저장소 infra/nginx(3개 파일)', dump.code === 0 && diff.length === 0, diff.join(', '));
  const sseTimeout = /location ~ \^\/api\/v1\/events[\s\S]*?proxy_read_timeout (\S+);/.exec(live['/etc/nginx/nginx.conf'] ?? '')?.[1];
  const wsTimeout = /location \/collab \{[\s\S]*?proxy_read_timeout (\S+);/.exec(live['/etc/nginx/nginx.conf'] ?? '')?.[1];
  check('SSE · WebSocket 1시간 유지 = 설정값(proxy_read_timeout 1h — 실제 1시간 유지 대신 설정 확인)', sseTimeout === '1h' && wsTimeout === '1h', `SSE ${sseTimeout} · WS ${wsTimeout}`);

  // 2) TLS — 시험 인증서(비밀 파일)로 응답 · TLS 1.2 이상 · HTTP/2(ALPN)
  const [t13, t12, h2] = send([
    { tls: true, host: '127.0.0.1', port: Number(ports.https), servername: 'localhost' },
    { tls: true, host: '127.0.0.1', port: Number(ports.https), servername: 'localhost', minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' },
    { tls: true, host: '127.0.0.1', port: Number(ports.https), servername: 'localhost', alpn: ['h2', 'http/1.1'] },
  ]);
  check('443: 비밀 파일의 시험 인증서로 응답(지문 같음)', t13?.ok && t13.fingerprint256 === cert.fingerprint256, `${t13?.protocol ?? t13?.error} ${t13?.fingerprint256 === cert.fingerprint256 ? '지문 같음' : '지문 다름'}`);
  check('443: TLS 1.3 · TLS 1.2 연결 · HTTP/2(ALPN h2)', t13?.protocol === 'TLSv1.3' && t12?.ok && t12.protocol === 'TLSv1.2' && h2?.alpn === 'h2', `${t13?.protocol} · ${t12?.protocol ?? t12?.error} · ALPN ${h2?.alpn ?? h2?.error}`);

  // 3) 화면 · 80 → 443 · /api/healthz · 보안 헤더 · 요청 ID
  const forgedId = 't19-forged-request-id';
  const secretQuery = `t19q${randomBytes(6).toString('hex')}`;
  const secretAuth = `t19a${randomBytes(6).toString('hex')}`;
  const secretCookie = `t19c${randomBytes(6).toString('hex')}`;
  const [home, spa, redirect, health, apiMissing] = send([
    { url: `${base}/`, headers: { 'x-request-id': forgedId } },
    { url: `${base}/dictionary/terms?token=${secretQuery}`, headers: { authorization: `Bearer ${secretAuth}`, cookie: `neodb_sid=${secretCookie}` } },
    { url: `http://127.0.0.1:${ports.http}/dictionary/terms?x=1` },
    { url: `${base}/api/healthz`, headers: { 'x-request-id': forgedId } },
    { url: `${base}/api/v1/t19-no-such-route` },
  ]);
  check('443 /: 화면(index.html · #root) 200 · no-cache', home?.status === 200 && /id="root"/.test(home.body ?? '') && /no-cache/.test(hv(home, 'cache-control') ?? ''), `${brief(home)} cache-control=${hv(home, 'cache-control')}`);
  check('443 SPA 경로(/dictionary/terms): index.html로 200', spa?.status === 200 && /id="root"/.test(spa.body ?? ''), brief(spa));
  const asset = /src="(\/assets\/[^"]+\.js)"/.exec(home?.body ?? '')?.[1];
  const [assetRes, missingAsset, mapRes] = send([{ url: `${base}${asset ?? '/assets/없음.js'}` }, { url: `${base}/assets/t19-missing.js` }, { url: `${base}${asset ?? '/assets/x.js'}.map` }]);
  check('443 해시 파일(/assets/*.js): 200 · 오래 캐시(max-age ≥ 1년) · 없는 해시 파일은 404 · 소스 맵 없음',
    assetRes?.status === 200 && Number(/max-age=(\d+)/.exec(hv(assetRes, 'cache-control') ?? '')?.[1] ?? 0) >= 31536000 && missingAsset?.status === 404 && mapRes?.status === 404,
    `${asset} ${assetRes?.status} ${hv(assetRes, 'cache-control')} · 없는 파일 ${missingAsset?.status} · .map ${mapRes?.status}`);
  check('80: 301 → https 같은 경로 · 질의(이동만)', redirect?.status === 301 && hv(redirect, 'location') === 'https://127.0.0.1/dictionary/terms?x=1', `${redirect?.status ?? redirect?.error} ${hv(redirect, 'location')}`);
  check('443 /api/healthz: api 프록시 200 {ok:true}', health?.status === 200 && json(health.body)?.ok === true, brief(health));
  for (const [name, res] of [['화면 /', home], ['/api/healthz', health], ['api 404', apiMissing]]) {
    const p = securityHeaderProblems(res);
    check(`보안 헤더 전부(HSTS · CSP · nosniff · Referrer-Policy · X-Request-Id) — ${name} ${res?.status}`, res && !res.error && p.length === 0, p.join(', '));
  }
  check('api 404도 api의 JSON 오류(nginx가 가리지 않음)', apiMissing?.status === 404 && /"code"|"message"|"statusCode"/.test(apiMissing.body ?? ''), brief(apiMissing));
  check('요청 ID: 들어온 X-Request-Id는 버리고 nginx가 새로 만든다(32자 16진)', REQ_ID_RE.test(hv(home, 'x-request-id') ?? '') && hv(home, 'x-request-id') !== forgedId && hv(health, 'x-request-id') !== forgedId, `${hv(home, 'x-request-id')} · ${hv(health, 'x-request-id')}`);

  // 4) 속도 제한 — 로그인 11번째 429(출처 IP당 분당 10회). 이 실행의 첫 로그인 요청들이다(제한 칸이 비어 있다)
  const wrong = JSON.stringify({ id: 't19-nobody', password: 'wrong-password-t19' });
  const burst = send(Array.from({ length: 11 }, () => ({ url: `${base}/api/v1/auth/login`, method: 'POST', headers: { 'content-type': 'application/json', ...origin }, body: wrong })));
  const codes = burst.map((r) => r?.status ?? r?.error);
  const last = burst[10];
  check('로그인 1 ~ 10번째는 api까지(401) · 11번째 429(nginx)', codes.slice(0, 10).every((c) => c === 401) && codes[10] === 429, codes.join(','));
  check('429 응답: JSON code rate_limited · Retry-After · 보안 헤더', last?.status === 429 && json(last.body)?.code === 'rate_limited' && Boolean(hv(last, 'retry-after')) && securityHeaderProblems(last).length === 0,
    `${brief(last)} retry-after=${hv(last, 'retry-after')} ${securityHeaderProblems(last).join(', ')}`);

  // 5) 본문 상한 — 업로드 경로 밖 3MB → 413(nginx JSON) · 업로드 경로(/api/v1/uploads/)는 20MB도 nginx가 막지 않는다(api가 답한다)
  const [big, upload] = send([
    { url: `${base}/api/v1/dictionary/t19-big`, method: 'POST', headers: { 'content-type': 'application/json', ...origin }, bodySize: 3 * 1024 * 1024 },
    { url: `${base}/api/v1/uploads/t19-probe`, method: 'POST', headers: { 'content-type': 'application/octet-stream', ...origin }, bodySize: 20 * 1024 * 1024, timeoutMs: 60000 },
  ]);
  check('업로드 경로 밖 3MB 본문 → 413 · JSON code payload_too_large · 보안 헤더', big?.status === 413 && json(big.body)?.code === 'payload_too_large' && securityHeaderProblems(big).length === 0, `${brief(big)} ${securityHeaderProblems(big ?? {}).join(', ')}`);
  check('업로드 경로(/api/v1/uploads/) 20MB 본문 → nginx 413 아님(api까지 감 — 경로는 아직 api에 없음)', upload && !upload.error && !(upload.status === 413 && json(upload.body)?.code === 'payload_too_large'), brief(upload));

  // 6) SSE 위치 — 응답 머리(X-Accel-Buffering: no) · api까지 감(경로는 아직 api에 없어 404)
  const [sse] = send([{ url: `${base}/api/v1/events`, headers: { accept: 'text/event-stream' } }]);
  check('SSE /api/v1/events: X-Accel-Buffering: no · 보안 헤더 · api가 답함', hv(sse, 'x-accel-buffering') === 'no' && securityHeaderProblems(sse).length === 0 && [200, 401, 404].includes(sse?.status), `${brief(sse)} x-accel-buffering=${hv(sse, 'x-accel-buffering')}`);
  info.notes.push(`SSE: api에 /api/v1/events 경로가 아직 없어(응답 ${sse?.status}) 60초 이상 실제 유지는 확인하지 못했다 — nginx 쪽 버퍼링 끔 · 1시간은 설정값(nginx -T)과 응답 머리로 확인. SSE 경로가 생기는 작업에서 실제 유지 시험을 더한다`);

  // 7) WebSocket /collab — collab 서비스 없음 → 502가 아니라 설계한 503(JSON · Retry-After)
  const [ws] = send([{ url: `${base}/collab/t19-doc`, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': randomBytes(16).toString('base64'), ...origin } }]);
  check('WS /collab 업그레이드: collab 없음 → 503 code collab_unavailable · Retry-After 30 · 보안 헤더(502 아님)',
    ws?.status === 503 && json(ws.body)?.code === 'collab_unavailable' && hv(ws, 'retry-after') === '30' && securityHeaderProblems(ws).length === 0, `${brief(ws)} retry-after=${hv(ws, 'retry-after')}`);

  // 8) 신뢰 프록시 — 위조 XFF가 api에 닿지 않는다. 시험 계정(이 실행에서만, 무작위 비밀번호)으로 로그인 → 세션 · 감사의 출처 IP를 본다
  const pw = oneShotSecret('t19-probe-password', `T19!${randomBytes(18).toString('base64url')}`);
  const hash = d(['exec', names.api[0], 'node', '-e', ARGON2_JS, pw]);
  const h = hash.stdout.trim();
  check('시험 계정 비밀번호 해시(argon2id — api 이미지)', hash.code === 0 && h.startsWith('$argon2id$'), tail(hash.stderr, 1));
  psql(`insert into iam.users (id, name, mail, pw_hash, pw_at) values ('t19probe', 'T19 점검', 't19probe@example.invalid', '${h.replace(/'/g, "''")}', now()); insert into iam.user_roles (user_id, role) values ('t19probe', 'admin')`);
  sleep(7000); // 로그인 제한 칸 하나가 빌 때까지(분당 10회 = 6초에 하나)
  const forged = '203.0.113.9';
  const login = JSON.stringify({ id: 't19probe', password: pw });
  const [viaNginx] = send([{ url: `${base}/api/v1/auth/login`, method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `${forged}, 198.51.100.7`, 'x-real-ip': forged, ...origin }, body: login }]);
  const cookie = /^([^=;]+)=([^;]+)/.exec(String(hv(viaNginx, 'set-cookie') ?? ''));
  check('nginx 경유 로그인 200 · 세션 쿠키(Secure · HttpOnly)', viaNginx?.status === 200 && Boolean(cookie) && /Secure/i.test(hv(viaNginx, 'set-cookie') ?? '') && /HttpOnly/i.test(hv(viaNginx, 'set-cookie') ?? ''), brief(viaNginx));
  const reqId = hv(viaNginx, 'x-request-id');
  const logs = d(['logs', web]);
  const lines = accessLogLines(logs.stdout);
  const mine = lines.find((l) => l.request_id === reqId);
  const sessIp = psql("select coalesce(ip, '-') from iam.sessions where user_id = 't19probe' order by created_at desc limit 1");
  const auditIp = psql("select coalesce(ip, '-') from audit.events where actor_id = 't19probe' and act = '로그인' order by at desc limit 1");
  check(`위조 XFF(${forged})가 api에 닿지 않음 — 세션 · 감사 IP = nginx가 본 연결 주소`, Boolean(mine) && sessIp === mine.remote_addr && auditIp === sessIp && sessIp !== forged && sessIp !== '198.51.100.7',
    `세션 ${sessIp} · 감사 ${auditIp} · nginx remote_addr ${mine?.remote_addr ?? '로그 없음'}`);
  check('요청 ID: 응답 X-Request-Id = nginx 접근 로그의 request_id(같은 요청)', Boolean(mine) && mine.path === '/api/v1/auth/login' && mine.status === 200 && mine.upstream_status === '200', mine ? `${reqId} ${mine.path} ${mine.status}` : `로그에서 ${reqId}를 찾지 못함`);
  info.notes.push('요청 ID: api는 아직 요청 로그를 남기지 않아(apps/api — Nest logger만, 요청 줄 없음) ‘api 로그와 같은 값’은 확인하지 못했다 — nginx가 X-Request-Id를 api로 넘기는 것은 설정(nginx -T: proxy_set_header X-Request-Id $request_id)으로, 응답 · 접근 로그가 같은 값인 것은 실제 요청으로 확인. api 요청 로그(요청 ID 포함)는 BE 후속');
  const leaked = [forgedId, secretQuery, secretAuth, secretCookie, pw].filter((v) => logs.stdout.includes(v) || logs.stderr.includes(v));
  check('접근 로그: JSON 한 줄씩 · 질의 문자열 · Authorization · 쿠키 · 비밀번호 · 위조 요청 ID 없음', lines.length >= 10 && leaked.length === 0, `줄 ${lines.length} · 들어간 값 ${leaked.length}개`);

  // 신뢰 목록 밖(net-app의 다른 컨테이너)에서 api로 바로 보낸 XFF도 무시된다(req.ip = 실제 연결 주소)
  const direct = probeOnApp({ url: 'http://api:4310/api/v1/auth/login', method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': forged }, body: login });
  const directIp = psql("select coalesce(ip, '-') from iam.sessions where user_id = 't19probe' order by created_at desc limit 1");
  const subnetPrefix = edge.NEODB_NET_APP_SUBNET.replace(/\.0\/24$/, '.');
  check('신뢰 목록 밖(net-app 탐침 → api 직접)의 위조 XFF 무시 — 세션 IP = 탐침 주소(net-app 안 · web 주소 아님)', direct?.status === 200 && directIp.startsWith(subnetPrefix) && directIp !== edge.NEODB_WEB_APP_IP && directIp !== forged,
    `${direct?.status ?? direct?.error} 세션 ${directIp}`);

  // 9) 헤드리스 Chromium — 화면을 열어 CSP 위반 0 · 콘솔 오류 0(로그인한 세션으로 · 로그인 전 화면)
  const cookies = cookie ? [{ name: cookie[1], value: cookie[2], url: base, secure: true, httpOnly: true }] : [];
  const loggedIn = browserProbe({ root, urls: [`${base}/`], cookies });
  const anon = browserProbe({ root, urls: [`${base}/`], cookies: [] });
  if (loggedIn?.error || anon?.error) check('헤드리스 Chromium 실행', false, loggedIn?.error ?? anon?.error);
  else {
    const p = loggedIn[0];
    const a = anon[0];
    info.browser = { loggedIn: { status: p.status, csp: p.csp.length, console: p.console.length, pageErrors: p.pageErrors.length, text: p.text }, anon: { status: a.status, csp: a.csp.length, console: a.console, text: a.text } };
    check('Chromium(로그인 세션) 화면 열림 · CSP 위반 0 · 콘솔 오류 0 · 페이지 오류 0', p.status === 200 && p.rootChildren > 0 && p.csp.length === 0 && p.console.length === 0 && p.pageErrors.length === 0,
      `status ${p.status} root ${p.rootChildren} csp ${p.csp.join(' | ')} console ${p.console.join(' | ')} errors ${p.pageErrors.join(' | ')}`);
    check('Chromium(로그인 전) 화면 열림 · CSP 위반 0 · 페이지 오류 0', a.status === 200 && a.rootChildren > 0 && a.csp.length === 0 && a.pageErrors.length === 0,
      `status ${a.status} root ${a.rootChildren} csp ${a.csp.join(' | ')} errors ${a.pageErrors.join(' | ')}`);
    if (a.console.length) info.notes.push(`로그인 전 화면의 콘솔 오류 ${a.console.length}건(세션 확인 401 등 — CSP와 무관): ${a.console.join(' | ').slice(0, 300)}`);
  }
}

/** net-app에 붙인 일회용 탐침(api 이미지)이 api로 바로 보내는 요청(node -e) — 신뢰 목록 밖에서 온 X-Forwarded-For가 무시되는지 본다 */
export const APP_FETCH_JS = "(async () => { const r = JSON.parse(Buffer.from(process.argv[1], 'base64').toString('utf8')); const out = await fetch(r.url, { method: r.method, headers: r.headers, body: r.body, signal: AbortSignal.timeout(10000) }).then((x) => ({ status: x.status }), (e) => ({ error: (e.cause && e.cause.code) || e.name })); console.log(JSON.stringify(out)); })()";
