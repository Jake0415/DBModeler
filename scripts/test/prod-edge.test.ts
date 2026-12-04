// [T-P1-19] nginx(I-02) 설정 정적 검사 — 인프라 03 §4 ‘nginx 설정 요점’ · §8 · §17.4. 저장소의 infra/nginx 파일을 checkNginxConf로 보고,
// 한 줄씩 틀리게 바꾼 설정을 잡는지 본다. 같은 함수를 기동 점검 ⑩이 컨테이너 안 `nginx -T` 결과에 다시 쓴다(scripts/prod-run-lib.mjs).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { checkNginxConf, inCidr4, nginxFilesFromDump, parseCidr4, parseNginx, repoNginxFiles } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { accessLogLines, defaultBrowserProbe, defaultEdgeClient, defaultFreePorts, edgeEnv, makeTestCert, runEdgeChecks, securityHeaderProblems } from '../prod-edge-lib.mjs';
import { CSP, FAKE_FP, FAKE_KEY, NGINX_PEER, accessLog, edgeFakes } from './edge-fakes.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const files = (): Record<string, string> => repoNginxFiles((p: string) => readFileSync(join(ROOT, p), 'utf8'), readdirSync(join(ROOT, 'infra/nginx/neodb')));
const MAIN = '/etc/nginx/nginx.conf';
const HDR = '/etc/nginx/neodb/security-headers.conf';
const PROXY = '/etc/nginx/neodb/proxy-api.conf';
const check = (f: Record<string, string>): string[] => checkNginxConf(f);
/** 파일 하나의 글 바꾸기 — 바꿀 글이 없으면 시험이 틀린 것이다 */
const mutate = (path: string, from: string | RegExp, to: string) => {
  const f = files();
  const before = f[path]!;
  f[path] = before.replace(from, to);
  if (f[path] === before) throw new Error(`바꿀 글이 없습니다: ${String(from)}`);
  return f;
};

describe('[T-P1-19] infra/nginx 설정 — 03 §4 요점 그대로(I-02)', () => {
  it('[T-P1-19] 저장소 설정은 위반 0 — TLS · 80→443 · SPA · /api · SSE · /collab · 업로드 · 속도 제한 · 보안 헤더 · 요청 ID · XFF 덮어쓰기', () => {
    expect(check(files())).toEqual([]);
  });

  it('[T-P1-19] parseNginx — 주석 · 따옴표 · 블록 · include를 편다', () => {
    const tree = parseNginx({ '/a.conf': "http { # 주석\n  add_header X 'a b;c' always;\n  include /b.conf;\n}\n", '/b.conf': 'server { listen 1; }' }, '/a.conf');
    const http = tree[0];
    expect(http.name).toBe('http');
    expect(http.children.map((d: { name: string }) => d.name)).toEqual(['add_header', 'server']);
    expect(http.children[0].args).toEqual(['X', 'a b;c', 'always']);
    expect(http.children[1].children[0]).toMatchObject({ name: 'listen', args: ['1'] });
    expect(() => parseNginx({ '/a.conf': 'http { listen 1;' }, '/a.conf')).toThrow(/닫히지 않은/);
    expect(() => parseNginx({ '/a.conf': 'include /없음.conf;' }, '/a.conf')).toThrow(/include/);
  });

  it('[T-P1-19] nginxFilesFromDump — `nginx -T` 출력을 파일별로 나눈다', () => {
    const dump = 'nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\n# configuration file /etc/nginx/nginx.conf:\nhttp {\n}\n\n# configuration file /etc/nginx/neodb/x.conf:\nadd_header A b;\n';
    expect(nginxFilesFromDump(dump)).toEqual({ '/etc/nginx/nginx.conf': 'http {\n}\n', '/etc/nginx/neodb/x.conf': 'add_header A b;\n' });
  });

  const cases: Array<[string, () => Record<string, string>, RegExp]> = [
    ['user 지시어(루트로 시작해 사용자 전환)', () => mutate(MAIN, 'worker_processes 2;', 'user nginx;\nworker_processes 2;'), /user 지시어/],
    ['pid가 /tmp 밖', () => mutate(MAIN, 'pid /tmp/nginx.pid;', 'pid /var/run/nginx.pid;'), /pid/],
    ['server_tokens 켬', () => mutate(MAIN, 'server_tokens off;', 'server_tokens on;'), /server_tokens/],
    ['TLS 1.0 허용', () => mutate(MAIN, 'ssl_protocols TLSv1.2 TLSv1.3;', 'ssl_protocols TLSv1 TLSv1.2 TLSv1.3;'), /ssl_protocols/],
    ['HTTP/2 끔', () => mutate(MAIN, 'http2 on;', 'http2 off;'), /http2/],
    ['인증서를 이미지 안 경로에서', () => mutate(MAIN, 'ssl_certificate_key /run/secrets/neodb-tls-key;', 'ssl_certificate_key /etc/nginx/key.pem;'), /ssl_certificate_key/],
    ['80에서 화면을 바로 내줌', () => mutate(MAIN, 'return 301 https://$host$request_uri;', 'root /usr/share/nginx/html;'), /80 → 443/],
    ['HSTS 없음', () => mutate(HDR, /add_header Strict-Transport-Security[^\n]*\n/, ''), /Strict-Transport-Security/],
    ['CSP에 인라인 스크립트 허용', () => mutate(HDR, "script-src 'self'", "script-src 'self' 'unsafe-inline'"), /Content-Security-Policy/],
    ['CSP에 frame-ancestors 없음', () => mutate(HDR, "; frame-ancestors 'none'", ''), /frame-ancestors/],
    ['CSP가 바깥 출처 허용', () => mutate(HDR, "connect-src 'self'", "connect-src 'self' https://cdn.example.com"), /Content-Security-Policy/],
    ['nosniff 없음', () => mutate(HDR, /add_header X-Content-Type-Options[^\n]*\n/, ''), /X-Content-Type-Options/],
    ['Referrer-Policy 없음', () => mutate(HDR, /add_header Referrer-Policy[^\n]*\n/, ''), /Referrer-Policy/],
    ['헤더가 오류 응답에 빠짐(always 없음)', () => mutate(HDR, 'add_header X-Content-Type-Options nosniff always;', 'add_header X-Content-Type-Options nosniff;'), /always/],
    ['add_header를 쓴 위치가 보안 헤더를 다시 넣지 않음', () => mutate(MAIN, /(location ~ \^\/api\/v1\/events[^{]*\{[^}]*?)include \/etc\/nginx\/neodb\/security-headers\.conf;\n/, '$1'), /위치 ~ \^\/api\/v1\/events.*보안 헤더/],
    ['요청 ID를 api로 넘기지 않음', () => mutate(PROXY, 'proxy_set_header X-Request-Id $request_id;\n', ''), /X-Request-Id/],
    ['사용자가 보낸 XFF를 이어 붙임', () => mutate(PROXY, 'proxy_set_header X-Forwarded-For $remote_addr;', 'proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;'), /X-Forwarded-For/],
    ['접근 로그에 질의 문자열', () => mutate(MAIN, '"path":"$uri"', '"path":"$request_uri"'), /접근 로그/],
    ['접근 로그에 쿠키', () => mutate(MAIN, '"user_agent":"$http_user_agent"', '"user_agent":"$http_user_agent","cookie":"$http_cookie"'), /접근 로그/],
    ['접근 로그에 요청 ID 없음', () => mutate(MAIN, '"request_id":"$request_id",', ''), /접근 로그.*request_id/],
    ['로그인 제한이 분당 10회가 아님', () => mutate(MAIN, 'rate=10r/m', 'rate=60r/m'), /로그인/],
    ['로그인 버스트가 커서 11번째가 통과', () => mutate(MAIN, 'limit_req zone=neodb_login burst=9 nodelay;', 'limit_req zone=neodb_login burst=20 nodelay;'), /로그인/],
    ['API 전체 제한 없음', () => mutate(MAIN, /(location \/api\/ \{\n)\s*limit_req zone=neodb_api burst=100 nodelay;\n/, '$1'), /위치 \/api\/.*limit_req/],
    ['429가 아님', () => mutate(MAIN, 'limit_req_status 429;', 'limit_req_status 503;'), /429/],
    ['기본 본문 상한이 큼', () => mutate(MAIN, 'client_max_body_size 2m;', 'client_max_body_size 25m;'), /client_max_body_size/],
    ['업로드 밖 위치가 본문 상한을 키움', () => mutate(MAIN, /(location \/api\/ \{\n)/, '$1            client_max_body_size 100m;\n'), /client_max_body_size/],
    ['SSE 버퍼링 켬', () => mutate(MAIN, 'proxy_buffering off;\n            proxy_cache off;', 'proxy_buffering on;\n            proxy_cache off;'), /SSE/],
    ['SSE 시간 제한 60초', () => mutate(MAIN, /(proxy_cache off;\n\s*)proxy_read_timeout 1h;/, '$1proxy_read_timeout 60s;'), /SSE/],
    ['WS 업그레이드 머리 없음', () => mutate(MAIN, 'proxy_set_header Upgrade $http_upgrade;\n', ''), /\/collab/],
    ['WS 시간 제한 60초', () => mutate(MAIN, /(proxy_connect_timeout 5s;\n\s*)proxy_read_timeout 1h;(\n\s*proxy_send_timeout 1h;\n\s*proxy_buffering off;\n\s*proxy_request_buffering off;)/, '$1proxy_read_timeout 60s;$2'), /\/collab/],
    ['collab 없을 때 502 그대로', () => mutate(MAIN, 'error_page 502 504 = @collab_unavailable;\n', ''), /\/collab.*503/],
    ['collab 이름을 기동 때 고정(없으면 nginx가 안 뜸)', () => mutate(MAIN, 'server erd-collab:4320 resolve;', 'server erd-collab:4320;'), /erd-collab.*resolve/],
    ['SPA 대체 없음', () => mutate(MAIN, 'try_files $uri $uri/ /index.html;', 'try_files $uri =404;'), /index\.html/],
    ['해시 파일 캐시 없음', () => mutate(MAIN, /(try_files \$uri =404;\n\s*)expires max;/, '$1expires off;'), /\/assets\//],
    ['index.html을 캐시', () => mutate(MAIN, /(location = \/index\.html \{\n\s*)expires epoch;/, '$1expires 1d;'), /index\.html/],
  ];
  it.each(cases)('[T-P1-19] %s → 위반으로 잡힌다', (_title, make, expected) => {
    expect(check(make()).join('\n')).toMatch(expected);
  });

  it('[T-P1-19] 빈 설정은 통과가 아니다', () => {
    expect(check({ [MAIN]: '' }).join('\n')).toMatch(/http 블록이 없습니다/);
    // http만 있고 server가 없으면 — 80 · 443 · 속도 제한 · 접근 로그가 모두 없다고 나온다
    const v = check({ [MAIN]: 'pid /tmp/x.pid; http { }' }).join('\n');
    for (const re of [/8080/, /8443/, /rate=10r\/m/, /rate=50r\/s/, /접근 로그/, /server_tokens/]) expect(v).toMatch(re);
    expect(check({}).join('\n')).toMatch(/nginx\.conf/);
  });
});

describe('[T-P1-19] IPv4 서브넷 — neodb-web 고정 주소가 net-app 안인가', () => {
  it('[T-P1-19] parseCidr4 · inCidr4', () => {
    const net = parseCidr4('10.231.10.0/24');
    expect(net).toEqual({ base: (((10 * 256) + 231) * 256 + 10) * 256, bits: 24 });
    expect(inCidr4('10.231.10.10', net)).toBe(true);
    expect(inCidr4('10.231.10.0', net)).toBe(false);
    expect(inCidr4('10.231.10.255', net)).toBe(false);
    expect(inCidr4('10.231.11.10', net)).toBe(false);
    expect(inCidr4('10.231.10.300', net)).toBe(false);
    expect(inCidr4('x', net)).toBe(false);
    expect(inCidr4('10.231.10.10', null)).toBe(false);
    for (const bad of ['10.0.0.0', '10.0.0.0/0', '10.0.0.0/31', '300.0.0.0/24', 'fd00::/64', '']) expect(parseCidr4(bad), bad).toBeNull();
  });
});

// ───────────────────────────── 기동 점검 ⑩ 판정(가짜 docker · 가짜 nginx 응답) ─────────────────────────────
/* eslint-disable @typescript-eslint/no-explicit-any */
type Check = { name: string; ok: boolean; detail: string };
const R = (stdout = '', code = 0, stderr = '') => ({ code, stdout, stderr });
const nginxDump = (patch: (t: string) => string = (t) => t) => ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok',
  ...[['/etc/nginx/nginx.conf', 'infra/nginx/nginx.conf'], ['/etc/nginx/neodb/proxy-api.conf', 'infra/nginx/neodb/proxy-api.conf'], ['/etc/nginx/neodb/security-headers.conf', 'infra/nginx/neodb/security-headers.conf']]
    .map(([to, from]) => `# configuration file ${to}:\n${(to === MAIN ? patch : (t: string) => t)(readFileSync(join(ROOT, from!), 'utf8').replace(/\r\n/g, '\n'))}\n`)].join('\n');

function edgeRun(o: { over?: (r: any, i: number) => any; browser?: (s: any) => any; d?: (args: string[]) => any; psql?: (sql: string) => string | undefined; logs?: (calls: any[]) => string; probe?: any } = {}) {
  const f = edgeFakes({ over: o.over, browser: o.browser });
  const checks: Check[] = [];
  const info: any = { notes: [] };
  const edge = { NEODB_WEB_BIND: '127.0.0.1', NEODB_HTTPS_PORT: '18443', NEODB_HTTP_PORT: '18080', NEODB_NET_APP_SUBNET: '10.231.150.0/24', NEODB_WEB_APP_IP: '10.231.150.10' };
  let sessions = 0;
  const d = (args: string[]) => {
    const hit = o.d?.(args);
    if (hit) return hit;
    if (args[0] === 'exec' && args[2] === 'nginx') return args[3] === '-t' ? R('', 0, 'nginx: configuration file /etc/nginx/nginx.conf test is successful') : R(nginxDump());
    if (args[0] === 'exec' && args[2] === 'node') return R('$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA\n');
    if (args[0] === 'logs') return R(o.logs?.(f.calls) ?? accessLog());
    return R('', 1, `모르는 명령 ${args.join(' ')}`);
  };
  const psql = (sql: string) => o.psql?.(sql) ?? (sql.includes('iam.sessions') ? (sessions++ === 0 ? NGINX_PEER : '10.231.150.77') : sql.includes('audit.events') ? NGINX_PEER : '');
  runEdgeChecks({ d, psql, check: (name: string, ok: unknown, detail = '') => checks.push({ name, ok: Boolean(ok), detail }), names: { web: 'p-web', api: ['p-api-1', 'p-api-2'] },
    ports: { https: '18443', http: '18080' }, edge, cert: { fingerprint256: FAKE_FP }, root: ROOT, edgeClient: f.edgeClient, browserProbe: f.browserProbe, sleep: () => {}, info,
    oneShotSecret: (_n: string, v: string) => v, probeOnApp: () => o.probe ?? { status: 200 } });
  return { checks, failed: checks.filter((c) => !c.ok).map((c) => `${c.name} :: ${c.detail}`), info, calls: f.calls };
}

describe('[T-P1-19] 기동 점검 ⑩ — neodb-web(nginx) 판정', () => {
  it('[T-P1-19] 정상 nginx면 ⑩ 확인이 모두 통과하고, SSE 실제 유지 · api 요청 로그는 ‘확인하지 못함’으로 참고에 남긴다', () => {
    const r = edgeRun();
    expect(r.failed).toEqual([]);
    expect(r.checks.length).toBeGreaterThanOrEqual(28);
    expect(r.info.notes.join('\n')).toMatch(/SSE: .*60초 이상 실제 유지는 확인하지 못했다/);
    expect(r.info.notes.join('\n')).toMatch(/요청 ID: api는 아직 요청 로그를 남기지 않아/);
    expect(r.info.edge).toEqual({ https: 18443, http: 18080, subnet: '10.231.150.0/24', webIp: '10.231.150.10' });
    // 로그인 11번 → 429 확인 뒤 시험 계정 로그인은 위조 XFF를 싣는다
    const logins = r.calls.filter((c) => String(c.url).endsWith('/api/v1/auth/login'));
    expect(logins).toHaveLength(12);
    expect(logins[11].headers['x-forwarded-for']).toMatch(/^203\.0\.113\.9/);
  });

  const breaks: Array<[string, Parameters<typeof edgeRun>[0], RegExp]> = [
    ['nginx -t 실패', { d: (a) => (a[3] === '-t' ? R('', 1, 'nginx: [emerg] host not found in upstream "erd-collab"') : undefined) }, /nginx -t 통과/],
    ['이미지 안 설정이 저장소와 다르고 요점을 어김(XFF 이어 붙임)', { d: (a) => (a[3] === '-T' ? R(nginxDump().split('proxy_set_header X-Forwarded-For $remote_addr;').join('proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;')) : undefined) },
      /checkNginxConf 위반 0\) :: .*X-Forwarded-For[\s\S]*이미지 안 설정 = 저장소/],
    ['SSE 시간 제한 60초', { d: (a) => (a[3] === '-T' ? R(nginxDump((t) => t.replace(/(proxy_cache off;\n\s*)proxy_read_timeout 1h;/, '$1proxy_read_timeout 60s;'))) : undefined) }, /SSE · WebSocket 1시간 유지/],
    ['다른 인증서로 응답', { over: (r) => (r.tls ? { ok: true, protocol: 'TLSv1.3', alpn: 'h2', fingerprint256: 'AA' } : undefined) }, /시험 인증서로 응답/],
    ['HTTP/2 없음', { over: (r) => (r.tls && r.alpn ? { ok: true, protocol: 'TLSv1.3', alpn: 'http/1.1', fingerprint256: FAKE_FP } : undefined) }, /HTTP\/2/],
    ['80이 화면을 그대로 내줌', { over: (r) => (String(r.url).startsWith('http://') ? { status: 200, headers: {}, body: '<div id="root">' } : undefined) }, /80: 301/],
    ['api 404에 보안 헤더가 빠짐', { over: (r) => (String(r.url).includes('t19-no-such-route') ? { status: 404, headers: { 'x-request-id': 'f'.repeat(32) }, body: '{"statusCode":404}' } : undefined) }, /보안 헤더 전부.*api 404 404 :: HSTS 없음, CSP 다름/],
    ['CSP에 인라인 허용', { over: (r) => (r.url?.endsWith('/api/healthz') ? { status: 200, headers: { 'strict-transport-security': 'max-age=1', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-request-id': 'e'.repeat(32), server: 'nginx/1.30.8' }, body: '{"ok":true}' } : undefined) },
      /\/api\/healthz 200 :: CSP 다름.*Server에 판 노출/],
    ['들어온 요청 ID를 그대로 씀', { over: (r) => (r.url?.endsWith('/') && r.headers?.['x-request-id'] ? { status: 200, headers: { 'x-request-id': r.headers['x-request-id'], 'cache-control': 'no-cache' }, body: '<div id="root">' } : undefined) }, /요청 ID: 들어온 X-Request-Id는 버리고/],
    ['로그인 11번째도 401(속도 제한 없음)', { over: (r) => (String(r.body).includes('t19-nobody') ? { status: 401, headers: {}, body: '{}' } : undefined) }, /11번째 429[\s\S]*429 응답: JSON code rate_limited/],
    ['3MB 본문이 api까지 감', { over: (r) => (String(r.url).includes('t19-big') ? { status: 401, headers: {}, body: '{}' } : undefined) }, /업로드 경로 밖 3MB 본문 → 413/],
    ['업로드 경로도 nginx가 413', { over: (r) => (String(r.url).includes('/uploads/') ? { status: 413, headers: {}, body: '{"code":"payload_too_large"}' } : undefined) }, /업로드 경로\(\/api\/v1\/uploads\/\) 20MB/],
    ['SSE가 버퍼링을 끄지 않음', { over: (r) => (String(r.url).endsWith('/api/v1/events') ? { status: 404, headers: {}, body: '' } : undefined) }, /SSE \/api\/v1\/events: X-Accel-Buffering/],
    ['collab 없으면 502', { over: (r) => (String(r.url).includes('/collab') ? { status: 502, headers: {}, body: '<html>502 Bad Gateway</html>' } : undefined) }, /WS \/collab 업그레이드: collab 없음 → 503/],
    ['위조 XFF가 api에 닿음', { psql: (sql) => (sql.includes('iam.sessions') || sql.includes('audit.events') ? '203.0.113.9' : undefined) }, /위조 XFF\(203\.0\.113\.9\)가 api에 닿지 않음/],
    ['접근 로그에 로그인 요청이 없음', { logs: () => accessLog({ request_id: 'd'.repeat(32) }) }, /위조 XFF[\s\S]*요청 ID: 응답 X-Request-Id = nginx 접근 로그/],
    ['접근 로그에 질의 문자열이 남음', { logs: (calls) => `${accessLog()}{"request_id":"${'9'.repeat(32)}","path":"${String(calls.find((c: any) => String(c.url).includes('token='))?.url)}"}\n` }, /접근 로그: JSON 한 줄씩 · 질의 문자열/],
    ['신뢰 목록 밖에서 보낸 XFF가 먹힘', { psql: (sql) => (sql.includes('iam.sessions') ? '203.0.113.9' : undefined), probe: { status: 200 } }, /신뢰 목록 밖\(net-app 탐침 → api 직접\)/],
    ['탐침 실행 실패', { probe: { error: 'ECONNREFUSED' } }, /신뢰 목록 밖/],
    ['화면에 CSP 위반', { browser: (s) => s.urls.map(() => ({ status: 200, rootChildren: 1, csp: ["script-src-elem inline"], console: ['Refused to execute inline script'], pageErrors: [], failed: [], text: '' })) }, /Chromium\(로그인 세션\)[\s\S]*Chromium\(로그인 전\)/],
    ['브라우저를 띄우지 못함', { browser: () => ({ error: 'Executable does not exist' }) }, /헤드리스 Chromium 실행 :: Executable does not exist/],
  ];
  it.each(breaks)('[T-P1-19] %s → ⑩ 실패로 잡힌다', (_title, o, expected) => {
    const r = edgeRun(o);
    expect(r.failed.join('\n')).toMatch(expected);
  });
});

describe('[T-P1-19] ⑩ 도구 — 시험 인증서 · 빈 포트 · 변수 · 보안 헤더 · 접근 로그', () => {
  it('[T-P1-19] makeTestCert — openssl로 자체 서명 인증서 · 키를 비밀 폴더에 만들고 0444 · 지문을 돌려준다(실패는 멈춤)', () => {
    const calls: string[][] = [];
    const chmod: Array<[string, number]> = [];
    const exec = (cmd: string, args: string[]) => { calls.push([cmd, ...args]); return args[0] === 'req' ? R() : R(`sha256 Fingerprint=${FAKE_FP}\n`); };
    const r = makeTestCert({ exec, dir: '/tmp/x', cwd: ROOT, fsx: { chmodSync: (p: string, m: number) => chmod.push([p, m]), readFileSync: () => FAKE_KEY } });
    expect(r).toEqual({ fingerprint256: FAKE_FP, key: FAKE_KEY });
    expect(calls[0]!.join(' ')).toMatch(/^openssl req -x509 -newkey ec .*-nodes -days 2 .*subjectAltName=DNS:localhost,IP:127\.0\.0\.1/);
    expect(chmod.map(([p, m]) => [p.replace(/\\/g, '/'), m])).toEqual([['/tmp/x/neodb-tls-cert', 0o444], ['/tmp/x/neodb-tls-key', 0o444]]);
    expect(() => makeTestCert({ exec: () => R('', 1, 'openssl: not found'), dir: '/tmp/x', cwd: ROOT })).toThrow(/시험 인증서를 만들지 못했습니다/);
    expect(() => makeTestCert({ exec: (_c: string, a: string[]) => (a[0] === 'req' ? R() : R('x')), dir: '/tmp/x', cwd: ROOT, fsx: { chmodSync: () => { throw new Error('win'); }, readFileSync: () => '' } })).toThrow(/지문/);
  });

  it('[T-P1-19] edgeEnv · defaultFreePorts — 127.0.0.1 빈 포트 두 개 · 실행마다 다른 net-app 서브넷(10.231.100 ~ 249)', () => {
    const ports = defaultFreePorts(2) as number[];
    expect(ports).toHaveLength(2);
    for (const p of ports) expect(p).toBeGreaterThan(1024);
    expect(edgeEnv({ freePorts: () => [18443, 18080], octet: 150 })).toEqual({ NEODB_WEB_BIND: '127.0.0.1', NEODB_HTTPS_PORT: '18443', NEODB_HTTP_PORT: '18080', NEODB_NET_APP_SUBNET: '10.231.150.0/24', NEODB_WEB_APP_IP: '10.231.150.10' });
    const e = edgeEnv({ freePorts: () => [1, 2] });
    expect(inCidr4(e.NEODB_WEB_APP_IP, parseCidr4(e.NEODB_NET_APP_SUBNET))).toBe(true);
    expect(Number(e.NEODB_NET_APP_SUBNET.split('.')[2])).toBeGreaterThanOrEqual(100);
  });

  it('[T-P1-19] defaultEdgeClient · defaultBrowserProbe — 닫힌 포트면 요청마다 오류를 돌려준다(통과로 세지 않는다)', { timeout: 60_000 }, () => {
    const [port] = defaultFreePorts(1) as number[];
    const r = defaultEdgeClient([{ url: `https://127.0.0.1:${port}/` }, { tls: true, host: '127.0.0.1', port }]) as any[];
    expect(r[0].error).toMatch(/ECONNREFUSED/);
    expect(r[1]).toMatchObject({ ok: false });
    const b = defaultBrowserProbe({ root: ROOT, urls: [`https://127.0.0.1:${port}/`], cookies: [] }) as any;
    expect(b.error).toMatch(/ERR_CONNECTION_REFUSED|net::/);
  });

  it('[T-P1-19] securityHeaderProblems · accessLogLines', () => {
    expect(securityHeaderProblems({ headers: { 'strict-transport-security': 'max-age=31536000', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'x', 'x-request-id': 'a'.repeat(32) } })).toEqual([]);
    expect(securityHeaderProblems({ headers: {} })).toEqual(['HSTS 없음', 'CSP 다름(없음)', 'nosniff 없음', 'Referrer-Policy 없음', 'X-Request-Id 꼴 다름(null)']);
    expect(accessLogLines('{"request_id":"a"}\n아님\n{"x":1}\n')).toEqual([{ request_id: 'a' }]);
  });
});
