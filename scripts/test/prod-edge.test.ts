// [T-P1-19] nginx(I-02) 설정 정적 검사 — 인프라 03 §4 ‘nginx 설정 요점’ · §8 · §17.4. 저장소의 infra/nginx 파일을 checkNginxConf로 보고,
// 한 줄씩 틀리게 바꾼 설정을 잡는지 본다. 같은 함수를 기동 점검 ⑩이 컨테이너 안 `nginx -T` 결과에 다시 쓴다(scripts/prod-run-lib.mjs).
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { checkNginxConf, inCidr4, limitReqWindow, nginxFilesFromDump, parseCidr4, parseNginx, repoNginxFiles } from '../prod-lib.mjs';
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

  it('[T-P1-19] repoNginxFiles — CRLF 체크아웃(core.autocrlf)도 LF로 맞춰 읽는다 · 판정은 LF와 같다(병합 보완)', () => {
    const lf = files();
    const crlf = repoNginxFiles((p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r?\n/g, '\r\n'), readdirSync(join(ROOT, 'infra/nginx/neodb')));
    expect(Object.values(crlf).some((t) => (t as string).includes('\r'))).toBe(false);
    expect(crlf).toEqual(lf);
    expect(check(crlf)).toEqual([]);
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
    // 글롭 include(nginx와 같게 — 맞는 파일이 없으면 건너뛰고, 있으면 이름 순으로 편다): 진입 스크립트가 /tmp에 만드는 조각(TP119-03)
    expect(parseNginx({ '/a.conf': 'server { set $x ""; include /tmp/r/*.conf; }' }, '/a.conf')[0].children.map((d: { name: string }) => d.name)).toEqual(['set']);
    const g = parseNginx({ '/a.conf': 'server { include /tmp/r/*.conf; }', '/tmp/r/b.conf': 'set $b 2;', '/tmp/r/a.conf': 'set $a 1;', '/tmp/rx/c.conf': 'set $c 3;' }, '/a.conf');
    expect(g[0].children.map((d: { args: string[] }) => d.args[0])).toEqual(['$a', '$b']);
  });

  it('[T-P1-19] limitReqWindow — nginx limit_req(정수 계산 그대로)로 처음에 바로 통과하는 수 · 어떤 60초 구간의 최대 통과 수 · 다시 허용까지(TP119-02)', () => {
    // 고치기 전: rate=10r/m burst=9 → 처음 10번 뒤 약 6초마다 하나씩 다시 열려 60초 안에 19번
    expect(limitReqWindow('10r/m', 9)).toEqual({ immediate: 10, perWindow: 19, refillMs: 6025 });
    // 고친 뒤: rate=1r/m burst=9 → 처음 10번, 같은 60초 안 0번 더, 다시 허용은 62.5초 뒤(1r/m = 내부 16/1000 per ms — 버림)
    expect(limitReqWindow('1r/m', 9)).toEqual({ immediate: 10, perWindow: 10, refillMs: 62500 });
    expect(limitReqWindow('2r/m', 9).perWindow).toBe(11);
    expect(limitReqWindow('50r/s', 100)).toMatchObject({ immediate: 101 });
    expect(limitReqWindow('x', 9)).toBeNull();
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
    ['80에서 화면을 바로 내줌', () => mutate(MAIN, 'return 301 https://$host$neodb_https_port_suffix$request_uri;', 'root /usr/share/nginx/html;'), /80 → 443/],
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
    ['로그인 제한이 분당 10회가 아님', () => mutate(MAIN, 'neodb_login:10m rate=1r/m', 'neodb_login:10m rate=60r/m'), /로그인/],
    ['로그인 rate=10r/m · burst=9(6초마다 다시 열려 60초에 19번 — TP119-02)', () => mutate(MAIN, 'neodb_login:10m rate=1r/m', 'neodb_login:10m rate=10r/m'), /로그인 속도 제한: .*60초 .*19번/],
    ['로그인 burst 0(두 번째 시도부터 429)', () => mutate(MAIN, 'limit_req zone=neodb_login burst=9 nodelay;', 'limit_req zone=neodb_login nodelay;'), /로그인 속도 제한: .*처음 1번/],
    ['오류 로그 수준 warn(429 · 413 경고 줄에 요청 줄 · 질의 — TP119-01)', () => mutate(MAIN, 'error_log /dev/stderr crit;', 'error_log /dev/stderr warn;'), /오류 로그: http .*warn/],
    ['오류 로그 수준 없음(기본 error)', () => mutate(MAIN, 'error_log /dev/stderr crit;', 'error_log /dev/stderr;'), /오류 로그: http .*error/],
    ['http 오류 로그 없음(main warn을 물려받음)', () => mutate(MAIN, /\n\s*error_log \/dev\/stderr crit;/, ''), /오류 로그: http .*warn/],
    ['server에서 오류 로그 수준을 낮춤', () => mutate(MAIN, 'root /usr/share/nginx/html;', 'root /usr/share/nginx/html;\n        error_log /dev/stderr error;'), /오류 로그: 443 server .*error/],
    ['위치에서 오류 로그 수준을 낮춤', () => mutate(MAIN, /(location \/api\/ \{\n)/, '$1            error_log /dev/stderr info;\n'), /오류 로그: 위치 \/api\/ .*info/],
    ['80→443 이동이 HTTPS 게시 포트를 빼먹음(늘 443 — TP119-03)', () => mutate(MAIN, 'return 301 https://$host$neodb_https_port_suffix$request_uri;', 'return 301 https://$host$request_uri;'), /80 → 443: .*HTTPS 게시 포트/],
    ['80→443 포트 조각 include 없음', () => mutate(MAIN, /\n\s*include \/tmp\/neodb-runtime\/\*\.conf;/, ''), /80 → 443: .*HTTPS 게시 포트/],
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
    for (const re of [/8080/, /8443/, /로그인 속도 제한/, /rate=50r\/s/, /접근 로그/, /server_tokens/, /오류 로그/]) expect(v).toMatch(re);
    expect(check({}).join('\n')).toMatch(/nginx\.conf/);
  });
});

// [F-1580] dbcat 미리보기 올리기(POST /api/v1/dbcat/sources/{id}/previews) — 파일 합계 100MB(domain DBCAT_LIMIT.bytes) +
// multipart 머리 여유 1MB(api dbcatUploadLimits.headroom)를 nginx 기본 2MB가 413으로 막지 않게. 본문은 nginx에 쌓지 않고 흘린다
describe('[F-1580] nginx dbcat 미리보기 올리기 본문 상한', () => {
  const DBCAT = '~ ^/api/v1/dbcat/sources/[^/]+/previews$';
  const block = () => {
    const text = files()[MAIN]!;
    const at = text.indexOf(`location ${DBCAT} {`);
    expect(at, 'dbcat 미리보기 올리기 위치').toBeGreaterThan(0);
    return text.slice(at, text.indexOf('}', at));
  };
  it('[F-1580] 저장소 설정: 그 경로만 101m(100MB + 머리 여유 1MB) · 본문 흘리기(proxy_request_buffering off) · API 속도 제한 · api로', () => {
    const b = block();
    expect(b).toContain('client_max_body_size 101m;');
    expect(b).toContain('proxy_request_buffering off;');
    expect(b).toContain('limit_req zone=neodb_api burst=100 nodelay;');
    expect(b).toContain('include /etc/nginx/neodb/proxy-api.conf;');
    expect(b).toContain('proxy_pass http://neodb_api;');
    expect(check(files())).toEqual([]);
  });
  const cases: Array<[string, () => Record<string, string>, RegExp]> = [
    ['dbcat 올리기 위치 없음(기본 2MB → 100MB 파일 413)', () => mutate(MAIN, `location ${DBCAT} {`, 'location ~ ^/api/v1/dbcat/x$ {'), /dbcat 미리보기 올리기/],
    ['dbcat 올리기 상한이 100m(머리 여유 없음)', () => mutate(MAIN, 'client_max_body_size 101m;', 'client_max_body_size 100m;'), /101m/],
    ['dbcat 올리기 본문을 nginx에 쌓음', () => mutate(MAIN, /(client_max_body_size 101m;\n\s+)proxy_request_buffering off;/, '$1'), /proxy_request_buffering off/],
    ['다른 /api 경로가 101m', () => mutate(MAIN, /(location \/api\/ \{\n)/, '$1            client_max_body_size 101m;\n'), /업로드 위치가 아닌데/],
  ];
  it.each(cases)('[F-1580] %s → 위반으로 잡힌다', (_title, make, expected) => {
    expect(check(make()).join('\n')).toMatch(expected);
  });

  // TP6G6B5-02 — 기동 검사(checkNginxConf)가 그 위치가 실제로 api 업스트림으로 흘려 보내는지 · 101 MiB · 일반 API는 기존 2 MiB인지까지 본다
  // (실제 nginx로 100 MiB 멀티파트를 보내는 시험은 G7 운영 묶음 — 조정자 결정)
  const DBCAT_PASS = /(client_max_body_size 101m;[\s\S]*?)proxy_pass http:\/\/neodb_api;/;
  const broken: Array<[string, () => Record<string, string>, RegExp]> = [
    ['[TP6G6B5-02] dbcat 올리기가 proxy_pass 대신 return 404', () => mutate(MAIN, DBCAT_PASS, '$1return 404;'), /dbcat 미리보기 올리기[^\n]*api 업스트림/],
    ['[TP6G6B5-02] dbcat 올리기가 다른 업스트림(collab)으로', () => mutate(MAIN, DBCAT_PASS, '$1proxy_pass http://neodb_collab;'), /dbcat 미리보기 올리기[^\n]*api 업스트림/],
    ['[TP6G6B5-02] dbcat 올리기가 준비 확인 전용 업스트림으로(이름 앞부분만 같음)', () => mutate(MAIN, DBCAT_PASS, '$1proxy_pass http://neodb_api_ready;'), /dbcat 미리보기 올리기[^\n]*api 업스트림/],
    ['[TP6G6B5-02] dbcat 올리기가 proxy_pass 뒤에 return 404도 둠', () => mutate(MAIN, DBCAT_PASS, '$1proxy_pass http://neodb_api;\n            return 404;'), /dbcat 미리보기 올리기[^\n]*return/],
    ['[TP6G6B5-02] dbcat 올리기 상한 줄이 없음(기본 2MB → 413)', () => mutate(MAIN, /client_max_body_size 101m;\n\s+/, ''), /dbcat 미리보기 올리기 위치/],
    ['[TP6G6B5-02] 일반 API(server 기본) 상한이 101m', () => mutate(MAIN, /(# 본문 상한[^\n]*\n\s+)client_max_body_size 2m;/, '$1client_max_body_size 101m;'), /기본 client_max_body_size가 2m/],
    ['[TP6G6B5-02] 일반 API 위치(/api/)가 상한을 바꿈', () => mutate(MAIN, /(location \/api\/ \{\n)/, '$1            client_max_body_size 3m;\n'), /위치 \/api\/[^\n]*업로드 위치가 아닌데/],
  ];
  it.each(broken)('%s → checkNginxConf 위반(F-1580)', (_title, make, expected) => {
    expect(check(make()).join('\n')).toMatch(expected);
  });
});

// [T-P6-701] 공식 ERD 인쇄 전용 입구(8082) — job-worker Chromium만(F-1038) · rt가 로그에 남지 않음(F-1054)
describe('[T-P6-701] nginx 인쇄 입구(8082) 정적 검사', () => {
  const NG = '/etc/nginx/nginx.conf';
  it('[T-P6-701][F-1038] 저장소 설정: 8082 평문 · allow 조각 include + deny all · /print/erd/ → index.html · 렌더 입력 GET만 api · 나머지 404 · 보안 헤더', () => {
    const text = files()[NG]!;
    const block = /# 공식 ERD 인쇄 전용 입구[\s\S]*?\n {4}server \{([\s\S]*?)\n {4}\}\n\}/.exec(text)?.[1] ?? '';
    expect(block).toMatch(/listen 8082;/);
    expect(block).toMatch(/include \/tmp\/neodb-runtime\/print\/\*\.conf;\n\s+deny all;/);
    expect(block).toMatch(/location \^~ \/print\/erd\/ \{[\s\S]*?try_files \/index\.html =404;/);
    // F-1760 — 정확히 GET만: limit_except GET은 HEAD도 허용하고 Fastify는 GET 라우트에 HEAD를 자동 등록한다 → HEAD로 일회 토큰이 소모될 수 있다
    expect(block).toMatch(/location ~ \^\/api\/v1\/exports\/\[\^\/\]\+\/render-input\$ \{\s*if \(\$request_method != GET\) \{ return 405; \}/);
    expect(block).not.toMatch(/render-input\$ \{[^}]*limit_except/);
    expect(block).not.toMatch(/ssl|access_log|log_format/);
    expect(check(files())).toEqual([]);
  });

  it('[T-P6-701][F-1054] rt(일회 토큰)는 접근 로그에 남지 않는다 — 인쇄 입구도 http의 neodb_json($uri, 질의 없음)을 그대로 쓴다', () => {
    const text = files()[NG]!;
    const fmt = /log_format neodb_json[\s\S]*?;\n/.exec(text)![0];
    expect(fmt).toContain('"path":"$uri"');
    for (const v of ['$request_uri', '$args', '$arg_', '$query_string', '$http_referer', '$request ']) expect(fmt).not.toContain(v);
  });

  const cases: Array<[string, string | RegExp, string, RegExp]> = [
    ['인쇄 입구가 없음', /listen 8082;/, 'listen 8083;', /인쇄 입구: 8082를 듣는 server가 없습니다/],
    ['deny all이 없음', /(print\/\*\.conf;\n\s+)deny all;/, '$1', /인쇄 입구: 마지막 접근 규칙이 deny all이 아닙니다/],
    ['allow all', /(print\/\*\.conf;\n\s+)deny all;/, '$1allow all;\n        deny all;', /인쇄 입구: allow all이 있습니다/],
    ['allow 조각 include 없음', 'include /tmp/neodb-runtime/print/*.conf;', '', /인쇄 입구: include \/tmp\/neodb-runtime\/print/],
    ['TLS로 바꿈', 'listen 8082;', 'listen 8082 ssl;', /인쇄 입구: listen이 8082 평문/],
    ['/api 전체를 엶', /location ~ \^\/api\/v1\/exports\/\[\^\/\]\+\/render-input\$ \{/, 'location /api/ {', /인쇄 입구: 위치 \/api\/이 api로 보냅니다/],
    ['렌더 입력에 GET 제한 없음', /(render-input\$ \{\n\s+)if \(\$request_method != GET\) \{ return 405; \}/, '$1', /인쇄 입구: [^\n]*정확히 GET만/],
    ['렌더 입력을 limit_except GET으로(HEAD 허용 — F-1760)', /(render-input\$ \{\n\s+)if \(\$request_method != GET\) \{ return 405; \}/, '$1limit_except GET { deny all; }', /인쇄 입구: [^\n]*HEAD/],
    ['렌더 입력 조건이 GET 아님(HEAD도 통과)', 'if ($request_method != GET) { return 405; }', 'if ($request_method !~ ^(GET|HEAD)$) { return 405; }', /인쇄 입구: [^\n]*정확히 GET만/],
    ['나머지를 화면으로', /(\n {8}location \/ \{\n {12})return 404;(\n {8}\}\n {4}\}\n\}\s*$)/, '$1try_files $uri /index.html;$2', /인쇄 입구: 나머지 경로\(location \/\)가 404가 아닙니다/],
    ['접근 로그 형식을 바꿈(질의 포함)', 'listen 8082;', 'listen 8082;\n        access_log /dev/stdout combined;', /인쇄 입구: 접근 로그 형식을 바꿉니다/],
    ['위치에 add_header(보안 헤더 끊김)', /(location \^~ \/print\/erd\/ \{\n)/, '$1            add_header Cache-Control no-store;\n', /인쇄 입구: 위치 \^~ \/print\/erd\/이 add_header를 씁니다/],
  ];
  it.each(cases)('[T-P6-701] %s → 위반으로 잡힌다', (_t, from, to, expected) => {
    expect(check(mutate(NG, from, to)).join('\n')).toMatch(expected);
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
  ...[['/etc/nginx/nginx.conf', 'infra/nginx/nginx.conf'], ['/etc/nginx/neodb/proxy-api.conf', 'infra/nginx/neodb/proxy-api.conf'], ['/etc/nginx/neodb/security-headers.conf', 'infra/nginx/neodb/security-headers.conf'],
    ['/etc/nginx/neodb/maintenance-headers.conf', 'infra/nginx/neodb/maintenance-headers.conf']]
    .map(([to, from]) => `# configuration file ${to}:\n${(to === MAIN ? patch : (t: string) => t)(readFileSync(join(ROOT, from!), 'utf8').replace(/\r\n/g, '\n'))}\n`)].join('\n');

function edgeRun(o: { over?: (r: any, i: number) => any; browser?: (s: any) => any; d?: (args: string[]) => any; psql?: (sql: string) => string | undefined; logs?: (calls: any[]) => string;
  logsErr?: (calls: any[]) => string; probe?: any; clock?: { now: () => number; sleep: (ms: number) => void };
  collab?: (f: ReturnType<typeof edgeFakes>) => { stop: () => { ok: boolean; detail: string }; start: () => { ok: boolean; detail: string } } } = {}) {
  const f = edgeFakes({ over: o.over, browser: o.browser });
  // 가짜 시계 — sleep만큼 흐르고 요청 한 묶음에 0.5초가 걸린다(로그인 시간 경계 판정이 시계를 본다)
  let clock = 1_000_000;
  const edgeClient = (reqs: any[]) => { clock += 500; return f.edgeClient(reqs); };
  const time = o.clock ?? { now: () => clock, sleep: (ms: number) => { clock += ms; } };
  const checks: Check[] = [];
  const info: any = { notes: [] };
  const edge = { NEODB_WEB_BIND: '127.0.0.1', NEODB_HTTPS_PORT: '18443', NEODB_HTTP_PORT: '18080', NEODB_NET_APP_SUBNET: '10.231.150.0/24', NEODB_WEB_APP_IP: '10.231.150.10' };
  let sessions = 0;
  const d = (args: string[]) => {
    const hit = o.d?.(args);
    if (hit) return hit;
    if (args[0] === 'exec' && args[2] === 'nginx') return args[3] === '-t' ? R('', 0, 'nginx: configuration file /etc/nginx/nginx.conf test is successful') : R(nginxDump());
    if (args[0] === 'exec' && args[2] === 'node') return R('$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA\n');
    if (args[0] === 'logs') return R(o.logs?.(f.calls) ?? accessLog(), 0, o.logsErr?.(f.calls) ?? '');
    return R('', 1, `모르는 명령 ${args.join(' ')}`);
  };
  const psql = (sql: string) => o.psql?.(sql) ?? (sql.includes('iam.sessions') ? (sessions++ === 0 ? NGINX_PEER : '10.231.150.77') : sql.includes('audit.events') ? NGINX_PEER : '');
  runEdgeChecks({ d, psql, check: (name: string, ok: unknown, detail = '') => checks.push({ name, ok: Boolean(ok), detail }), names: { web: 'p-web', api: ['p-api-1', 'p-api-2'] },
    ports: { https: '18443', http: '18080' }, edge, cert: { fingerprint256: FAKE_FP }, root: ROOT, edgeClient, browserProbe: f.browserProbe, sleep: time.sleep, now: time.now, info,
    oneShotSecret: (_n: string, v: string) => v, probeOnApp: () => o.probe ?? { status: 200 }, collab: o.collab?.(f) ?? f.collab });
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
    // 로그인 11번 → 429, 시간 경계(6 · 30 · 59초 뒤 — 질의 표식을 싣고) 429 세 번, 60초가 지난 뒤 시험 계정 로그인(위조 XFF) 200
    const logins = r.calls.filter((c) => c.url && new URL(c.url).pathname === '/api/v1/auth/login');
    expect(logins).toHaveLength(15);
    expect(logins.slice(11, 14).every((c) => /\?t19e=t19e[0-9a-f]{12}$/.test(c.url) && /t19r[0-9a-f]{12}/.test(c.headers.referer))).toBe(true);
    expect(logins[14].headers['x-forwarded-for']).toMatch(/^203\.0\.113\.9/);
    const names = r.checks.map((c) => c.name).join('\n');
    expect(names).toMatch(/로그인 시간 경계: 처음 10번 뒤 6 · 30 · 59초에 429/);
    expect(names).toMatch(/로그인 시간 경계: 60초가 지난 뒤/);
    expect(names).toMatch(/오류 응답\(429 · 413 · 503\).*stdout · stderr/);
    expect(names).toMatch(/80: 301 → https:\/\/127\.0\.0\.1:18443/);
    // T-P6-701(TP6701-02) — collab 연결(101) → erd-collab 멈춤 → 503 → 다시 띄움(healthy). /collab 업그레이드 요청은 두 번(앞 = 101 · 뒤 = 503)
    expect(names).toMatch(/WS \/collab 업그레이드: erd-collab 연결 → 101[\s\S]*erd-collab 멈춤[\s\S]*WS \/collab 업그레이드: erd-collab 중단 → 503[\s\S]*erd-collab 다시 띄움 · healthy/);
    expect(r.calls.filter((c) => String(c.url).includes('/collab/'))).toHaveLength(2);
    // 413 · /collab 503에도 질의 표식을 싣는다(오류 로그 경로)
    const marked = r.calls.filter((c) => /[?&]t19e=/.test(String(c.url ?? ''))).map((c) => new URL(c.url).pathname);
    expect(marked).toEqual(expect.arrayContaining(['/api/v1/dictionary/t19-big', '/collab/t19-doc']));
  });

  it('[T-P1-19] 로그인 시간 경계는 실제 시계로 잰다 — 59초 시도가 60초를 넘겨 나가면(점검이 늦음) 통과로 세지 않는다', () => {
    let t = 0;
    // 요청 한 묶음에 61초 — 6초 시도부터 이미 60초가 지남
    const r = edgeRun({ clock: { now: () => t, sleep: (ms) => { t += ms; } }, over: () => { t += 61_000; return undefined; } });
    expect(r.failed.join('\n')).toMatch(/로그인 시간 경계: 처음 10번 뒤 6 · 30 · 59초에 429.* :: .*60초 밖/);
  });

  const breaks: Array<[string, Parameters<typeof edgeRun>[0], RegExp]> = [
    ['nginx -t 실패', { d: (a) => (a[3] === '-t' ? R('', 1, 'nginx: [emerg] host not found in upstream "erd-collab"') : undefined) }, /nginx -t 통과/],
    ['이미지 안 설정이 저장소와 다르고 요점을 어김(XFF 이어 붙임)', { d: (a) => (a[3] === '-T' ? R(nginxDump().split('proxy_set_header X-Forwarded-For $remote_addr;').join('proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;')) : undefined) },
      /checkNginxConf 위반 0\) :: .*X-Forwarded-For[\s\S]*이미지 안 설정 = 저장소/],
    ['SSE 시간 제한 60초', { d: (a) => (a[3] === '-T' ? R(nginxDump((t) => t.replace(/(proxy_cache off;\n\s*)proxy_read_timeout 1h;/, '$1proxy_read_timeout 60s;'))) : undefined) }, /SSE · WebSocket 1시간 유지/],
    ['다른 인증서로 응답', { over: (r) => (r.tls ? { ok: true, protocol: 'TLSv1.3', alpn: 'h2', fingerprint256: 'AA' } : undefined) }, /시험 인증서로 응답/],
    ['HTTP/2 없음', { over: (r) => (r.tls && r.alpn ? { ok: true, protocol: 'TLSv1.3', alpn: 'http/1.1', fingerprint256: FAKE_FP } : undefined) }, /HTTP\/2/],
    ['80 → 301이 HTTPS 게시 포트를 빼먹고 443으로 보냄(TP119-03)', { over: (r) => (String(r.url).startsWith('http://') ? { status: 301, headers: { location: 'https://127.0.0.1/dictionary/terms?x=1' }, body: '' } : undefined) }, /80: 301 → https:\/\/127\.0\.0\.1:18443/],
    ['301 목적지가 응답하지 않음', { over: (r) => (String(r.url).startsWith('https://127.0.0.1:18443/dictionary/terms?x=1') ? { error: 'ECONNREFUSED' } : undefined) }, /80: 301 → https:\/\/127\.0\.0\.1:18443.* :: .*ECONNREFUSED/],
    ['로그인 6초 뒤 다시 허용(분당 10회를 넘김 — TP119-02)', { over: (r) => (/\/api\/v1\/auth\/login\?t19e=/.test(String(r.url)) ? { status: 401, headers: {}, body: '{}' } : undefined) }, /로그인 시간 경계: 처음 10번 뒤 6 · 30 · 59초에 429.* :: .*401/],
    ['60초가 지난 뒤에도 로그인 429', { over: (r) => (String(r.body).includes('t19probe') && String(r.url).endsWith('/api/v1/auth/login') && r.headers?.['x-real-ip'] ? { status: 429, headers: {}, body: '{"code":"rate_limited"}' } : undefined) }, /로그인 시간 경계: 60초가 지난 뒤/],
    ['오류 로그(stderr)에 429 요청 줄 · 질의 표식(TP119-01)', { logsErr: (calls) => { const u = new URL(String(calls.find((c: any) => /auth\/login\?t19e=/.test(String(c.url)))?.url)); return `2026/12/04 [warn] 29#29: *7 limiting requests, excess: 9.000 by zone "neodb_login", client: 172.31.0.1, server: _, request: "POST ${u.pathname}${u.search} HTTP/1.1", host: "127.0.0.1:18443"\n`; } },
      /오류 응답\(429 · 413 · 503\).* :: .*stderr 1/],
    ['오류 로그에 Referer 표식(413 경고 줄)', { logsErr: (calls) => `[error] client intended to send too large body, referrer: "${String(calls.find((c: any) => String(c.url).includes('t19-big'))?.headers?.referer)}"\n` }, /오류 응답\(429 · 413 · 503\).* :: .*stderr 1/],
    ['80이 화면을 그대로 내줌',{ over: (r) => (String(r.url).startsWith('http://') ? { status: 200, headers: {}, body: '<div id="root">' } : undefined) }, /80: 301/],
    ['api 404에 보안 헤더가 빠짐', { over: (r) => (String(r.url).includes('t19-no-such-route') ? { status: 404, headers: { 'x-request-id': 'f'.repeat(32) }, body: '{"statusCode":404}' } : undefined) }, /보안 헤더 전부.*api 404 404 :: HSTS 없음, CSP 다름/],
    ['CSP에 인라인 허용', { over: (r) => (r.url?.endsWith('/api/healthz') ? { status: 200, headers: { 'strict-transport-security': 'max-age=1', 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-request-id': 'e'.repeat(32), server: 'nginx/1.30.8' }, body: '{"ok":true}' } : undefined) },
      /\/api\/healthz 200 :: CSP 다름.*Server에 판 노출/],
    ['들어온 요청 ID를 그대로 씀', { over: (r) => (r.url?.endsWith('/') && r.headers?.['x-request-id'] ? { status: 200, headers: { 'x-request-id': r.headers['x-request-id'], 'cache-control': 'no-cache' }, body: '<div id="root">' } : undefined) }, /요청 ID: 들어온 X-Request-Id는 버리고/],
    ['로그인 11번째도 401(속도 제한 없음)', { over: (r) => (String(r.body).includes('t19-nobody') ? { status: 401, headers: {}, body: '{}' } : undefined) }, /11번째 429[\s\S]*429 응답: JSON code rate_limited/],
    ['3MB 본문이 api까지 감', { over: (r) => (String(r.url).includes('t19-big') ? { status: 401, headers: {}, body: '{}' } : undefined) }, /업로드 경로 밖 3MB 본문 → 413/],
    ['업로드 경로도 nginx가 413', { over: (r) => (String(r.url).includes('/uploads/') ? { status: 413, headers: {}, body: '{"code":"payload_too_large"}' } : undefined) }, /업로드 경로\(\/api\/v1\/uploads\/\) 20MB/],
    ['SSE가 버퍼링을 끄지 않음', { over: (r) => (String(r.url).endsWith('/api/v1/events') ? { status: 404, headers: {}, body: '' } : undefined) }, /SSE \/api\/v1\/events: X-Accel-Buffering/],
    // T-P6-701(TP6701-02) — collab이 떠 있으면 101(erd-collab까지 감), 멈추면 502가 아니라 503
    ['collab 중단 때 502(nginx가 503으로 바꾸지 않음)', (() => { let down = false; return {
      over: (r: any) => (String(r.url).includes('/collab') && down ? { status: 502, headers: {}, body: '<html>502 Bad Gateway</html>' } : undefined),
      collab: (f: any) => ({ stop: () => { down = true; return f.collab.stop(); }, start: () => { down = false; return f.collab.start(); } }) }; })(), /WS \/collab 업그레이드: erd-collab 중단 → 503/],
    ['collab이 떠 있는데 업그레이드가 503(collab에 닿지 않음)', { over: (r) => (String(r.url).includes('/collab') ? { status: 503, headers: {}, body: '{"code":"collab_unavailable"}' } : undefined) }, /WS \/collab 업그레이드: erd-collab 연결 → 101/],
    ['erd-collab을 멈추지 못함', { collab: (f) => ({ stop: () => ({ ok: false, detail: 'docker compose stop 실패' }), start: () => f.collab.start() }) }, /erd-collab 멈춤\(collab 중단 경우\) :: docker compose stop 실패/],
    ['erd-collab이 다시 healthy가 되지 않음', { collab: (f) => ({ stop: () => f.collab.stop(), start: () => ({ ok: false, detail: 'running starting' }) }) }, /erd-collab 다시 띄움 · healthy :: running starting/],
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

// ───────────────────────────── 진입 스크립트(infra/nginx/web-entrypoint.sh) — 실제 이미지 sh로 실행 ─────────────────────────────
// neodb/web 기반 이미지(web.Dockerfile의 nginx:1.30-alpine@sha256 — busybox sh)에서 스크립트를 표준 입력으로 넘겨 돌린다.
// 비루트(101) · 읽기 전용 루트 · /tmp tmpfs(compose와 같게). nginx 인자는 -v(판만 찍고 끝남)로 넘겨 exec까지 본다.
// Docker CLI가 없으면 실패한다(건너뛰지 않음 — docs/arch/02-dev-setup.md 전제).
describe('[T-P1-19] web 진입 스크립트 — NEODB_HTTPS_PORT로 80→443 이동 포트 조각(TP119-03)', { timeout: 120_000 }, () => {
  const NGINX_IMAGE = /^FROM (nginx:[^\s@]+@sha256:[0-9a-f]{64})/m.exec(readFileSync(join(ROOT, 'infra/docker/web.Dockerfile'), 'utf8'))![1]!;
  const script = () => readFileSync(join(ROOT, 'infra/nginx/web-entrypoint.sh'), 'utf8');
  const runScript = (port: string | null) => {
    const env = port === null ? [] : ['-e', `NEODB_HTTPS_PORT=${port}`];
    const body = `cat > /tmp/e.sh <<'NEODB_EOF'\n${script()}\nNEODB_EOF\nsh /tmp/e.sh -v; echo "code=$?"; cat /tmp/neodb-runtime/https-port.conf 2>/dev/null || echo '(조각 없음)'\n`;
    const r = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', '--read-only', '--user', '101:101', '--tmpfs', '/tmp:mode=1777,noexec', ...env, '--entrypoint', 'sh', NGINX_IMAGE, '-s'],
      { input: body, encoding: 'utf8', timeout: 90_000 });
    if (r.error || r.status !== 0) throw new Error(`docker run 실패: ${r.error?.message ?? r.stderr}`);
    return `${r.stdout}${r.stderr}`;
  };
  it.each([
    ['443(기본 — 변수 없음)', null, 'set $neodb_https_port_suffix "";'],
    ['443', '443', 'set $neodb_https_port_suffix "";'],
    ['18443', '18443', 'set $neodb_https_port_suffix ":18443";'],
    ['8443', '8443', 'set $neodb_https_port_suffix ":8443";'],
  ])('[T-P1-19] NEODB_HTTPS_PORT %s → 조각을 쓰고 nginx로 바뀐다(exec)', (_t, port, want) => {
    const out = runScript(port);
    expect(out).toMatch(/nginx version: nginx\/1\.30/);
    expect(out).toMatch(/code=0/);
    expect(out).toContain(want);
  });
  it.each([['빈 값', ''], ['글자', 'abc'], ['설정 주입', '443; return 200'], ['0으로 시작(8진수 오해)', '0443'], ['0', '0'], ['범위 밖', '65536'], ['음수', '-1']])(
    '[T-P1-19] 잘못된 NEODB_HTTPS_PORT(%s) → 조각을 쓰지 않고 nginx를 띄우지 않는다(종료 64)', (_t, port) => {
      const out = runScript(port);
      expect(out).toMatch(/code=64/);
      expect(out).toMatch(/NEODB_HTTPS_PORT/);
      expect(out).not.toMatch(/nginx version/);
      expect(out).toContain('(조각 없음)');
    });

  // [T-P6-701] 인쇄 입구(8082)의 출처 허용 조각 — NEODB_NET_APP_SUBNET(IPv4 CIDR만)
  const runSubnet = (subnet: string | null) => {
    const env = subnet === null ? [] : ['-e', `NEODB_NET_APP_SUBNET=${subnet}`];
    const body = `cat > /tmp/e.sh <<'NEODB_EOF'\n${script()}\nNEODB_EOF\nsh /tmp/e.sh -v; echo "code=$?"; cat /tmp/neodb-runtime/print/allow.conf 2>/dev/null || echo '(허용 조각 없음)'\n`;
    const r = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', '--read-only', '--user', '101:101', '--tmpfs', '/tmp:mode=1777,noexec', ...env, '--entrypoint', 'sh', NGINX_IMAGE, '-s'],
      { input: body, encoding: 'utf8', timeout: 90_000 });
    if (r.error || r.status !== 0) throw new Error(`docker run 실패: ${r.error?.message ?? r.stderr}`);
    return `${r.stdout}${r.stderr}`;
  };
  it.each([['10.231.10.0/24', 'allow 10.231.10.0/24;'], ['10.231.77.0/24', 'allow 10.231.77.0/24;'], ['변수 없음', '(허용 조각 없음)']])(
    '[T-P6-701] NEODB_NET_APP_SUBNET %s → 허용 조각을 쓰고 nginx로 바뀐다', (subnet, want) => {
      const out = runSubnet(subnet === '변수 없음' ? null : subnet);
      expect(out).toMatch(/nginx version: nginx\/1\.30/);
      expect(out).toMatch(/code=0/);
      expect(out).toContain(want);
    });
  it.each([['설정 주입', '10.0.0.0/8; allow all'], ['접두 없음', '10.0.0.0'], ['범위 밖', '10.0.0.0/33'], ['옥텟 넘침', '10.0.256.0/24'], ['점 셋', '10.0.0/24'], ['끝 점', '10.0.0.0./24'], ['글자', 'all']])(
    '[T-P6-701] 잘못된 NEODB_NET_APP_SUBNET(%s) → 조각을 쓰지 않고 nginx를 띄우지 않는다(종료 64)', (_t, subnet) => {
      const out = runSubnet(subnet);
      expect(out).toMatch(/code=64/);
      expect(out).toMatch(/NEODB_NET_APP_SUBNET/);
      expect(out).not.toMatch(/nginx version/);
      expect(out).toContain('(허용 조각 없음)');
    });
});
