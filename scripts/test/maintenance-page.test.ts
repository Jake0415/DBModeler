// [T-P6-704] 정적 점검 페이지(BH-ops-status-034 ~ 036) — infra/nginx/maintenance/maintenance.html · nginx error_page 502 503 504 · 이미지 · 묶음.
// 목업 docs/ux/mockups/maintenance.html이 사양: 문구 · 구조 · 스타일(다크 모드 포함)은 그대로, [다시 시도]는 새로 읽기, 자동 새로 고침 없음.
// 다른 점 하나: onclick 속성 대신 <script>(CSP가 인라인 이벤트 속성을 막음 — 스타일 · 스크립트는 내용 해시로만 허용).
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { checkNginxConf, repoNginxFiles } from '../prod-lib.mjs';
// @ts-expect-error — .mjs 도구 스크립트(타입 선언 없음)
import { INSTALL_FILES } from '../release-bundle-lib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const PAGE = 'infra/nginx/maintenance/maintenance.html';
const MOCK = 'docs/ux/mockups/maintenance.html';
const MAIN = '/etc/nginx/nginx.conf';
const MHDR = '/etc/nginx/neodb/maintenance-headers.conf';
const files = (): Record<string, string> => repoNginxFiles((p: string) => readFileSync(join(ROOT, p), 'utf8'), readdirSync(join(ROOT, 'infra/nginx/neodb')));
const mutate = (path: string, from: string | RegExp, to: string) => {
  const f = files();
  const before = f[path]!;
  f[path] = before.replace(from, to);
  if (f[path] === before) throw new Error(`바꿀 글이 없습니다: ${String(from)}`);
  return f;
};
const inner = (html: string, tag: string) => (new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(html) ?? [])[1] ?? '';
const body = (html: string) => inner(html, 'body').replace(/<script>[\s\S]*?<\/script>/g, '');
/** 보이는 글 — 태그를 지우고 공백을 하나로 */
const text = (html: string) => body(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
/** 구조 — 여는 태그 이름 · class 순서(속성 중 onclick · id는 빼고 본다 — 클릭 처리 방식만 다르다) */
const shape = (html: string) => [...body(html).matchAll(/<([a-z0-9]+)([^>]*)>/g)].map((m) => `${m[1]}${/class="([^"]*)"/.exec(m[2] ?? '')?.[1] ? `.${/class="([^"]*)"/.exec(m[2] ?? '')![1]}` : ''}`);
const b64 = (s: string) => createHash('sha256').update(s).digest('base64');

describe('[T-P6-704] 점검 페이지 파일 — 목업 그대로 · 한 파일(외부 자원 없음)', () => {
  const page = read(PAGE);
  const mock = read(MOCK);
  it('BH-ops-status-034 문구 · 구조가 목업과 같다(NeoDB · 서비스 점검 중입니다 · 연결 안내 · ERD 보관 안내 · 예정 종료 · 문의 · 다시 시도 · 오류 코드 안내)', () => {
    expect(text(page)).toBe(text(mock));
    expect(shape(page)).toEqual(shape(mock));
    expect(inner(page, 'title')).toBe(inner(mock, 'title'));
    for (const s of ['NeoDB', '서비스 점검 중입니다', '지금은 NeoDB에 연결할 수 없습니다. 점검이 끝나면 다시 쓸 수 있습니다.',
      '작성 중이던 ERD는 마지막으로 저장된 상태까지 보관되어 있습니다. 잠시 뒤 [다시 시도]를 누르세요.', '예정 종료', '공지를 확인하세요', '문의', '기관 NeoDB 담당자', '다시 시도']) {
      expect(text(page), s).toContain(s);
    }
  });
  it('BH-ops-status-036 스타일(다크 모드 prefers-color-scheme: dark 포함)이 목업과 글자 하나까지 같다', () => {
    expect(inner(page, 'style')).toBe(inner(mock, 'style'));
    expect(inner(page, 'style')).toMatch(/@media \(prefers-color-scheme: dark\) \{ :root \{ --fg:#ededed;/);
  });
  it('외부 자원 · 앱 번들 · API 요청 없음 — link · src · href · @import · url() · http(s) 주소 · fetch · 자동 새로 고침(meta refresh · setTimeout) 없음', () => {
    expect(page).not.toMatch(/<link\b|\bsrc=|\bhref=|@import|url\(|https?:\/\/|fetch\(|XMLHttpRequest|http-equiv|setTimeout|setInterval|\/assets\/|\/api\//i);
    expect(page.match(/<script>/g)).toHaveLength(1);
    expect(page.match(/<style>/g)).toHaveLength(1);
    expect(page).not.toMatch(/\son[a-z]+=/i);
  });
  it('BH-ops-status-035 [다시 시도] 클릭 → 페이지 새로 읽기(location.reload) — 그 밖의 동작 없음', () => {
    const js = inner(page, 'script');
    let handler: (() => void) | null = null;
    let reloads = 0;
    const doc = { getElementById: (id: string) => (id === 'retry' ? { addEventListener: (ev: string, fn: () => void) => { if (ev === 'click') handler = fn; } } : null) };
    new Function('document', 'location', js)(doc, { reload: () => { reloads += 1; } });
    expect(handler).not.toBeNull();
    expect(reloads).toBe(0); // 열자마자 새로 읽지 않음(자동 새로 고침 없음 — 목업 그대로)
    handler!();
    expect(reloads).toBe(1);
    expect(page).toMatch(/<button type="button" id="retry">다시 시도<\/button>/);
  });
  it('CSP 해시 = 파일의 <style> · <script> 내용(sha256) — 파일을 고치고 해시를 안 고치면 여기서 막힌다', () => {
    const csp = /Content-Security-Policy "([^"]+)"/.exec(read('infra/nginx/neodb/maintenance-headers.conf'))?.[1] ?? '';
    expect(csp).toContain(`script-src 'sha256-${b64(inner(page, 'script'))}'`);
    expect(csp).toContain(`style-src 'sha256-${b64(inner(page, 'style'))}'`);
    expect(csp).not.toMatch(/unsafe-/);
  });
});

// TP6704-01(리뷰 1 높음): 문서 요청(처음 화면 열기 · 새로 고침 · SPA 경로 → index.html)은 정적 200이라 api가 내려가도 점검 페이지가 뜨지 않았다.
// 운영 설계 04 §8.3: 문서 요청 → 정적 점검 페이지(503) · API 요청 → 구조화된 503 JSON(SERVER_UNAVAILABLE · retryAfter 30) · 열린 화면 → 상단 띠.
// 그래서 index.html을 내보내는 위치만 auth_request로 api /readyz(내부 위치)를 확인하고, 실패면 503 점검 페이지. /api/ · /assets/ · /collab은 그대로.
const DOC_EP = 'error_page 500 502 503 504 =503 /maintenance.html;';
const API_EP = 'error_page 502 503 504 = @api_unavailable;';
describe('[T-P6-704] nginx — 문서 요청만 준비 확인(auth_request → 내부 /readyz) · 실패면 503 점검 페이지 · API는 503 JSON · internal · 캐시 안 함', () => {
  it('저장소 설정은 위반 0 · index.html 위치에 auth_request + error_page =503 /maintenance.html · 준비 위치는 internal · /readyz · 짧은 시간 제한', () => {
    expect(checkNginxConf(files())).toEqual([]);
    const conf = files()[MAIN]!;
    expect(conf).toMatch(/location = \/index\.html \{\n\s+expires epoch;\n\s+limit_req zone=neodb_doc burst=50 nodelay;\n\s+error_page 413 = @too_large;\n\s+error_page 429 = @rate_limited;\n\s+auth_request \/_neodb_ready;\n\s+error_page 500 502 503 504 =503 \/maintenance\.html;\n\s+\}/);
    expect(conf).toMatch(/location = \/_neodb_ready \{\n\s+internal;\n[\s\S]*?proxy_pass http:\/\/neodb_api_ready\/readyz;\n[\s\S]*?\}/);
    const ready = /location = \/_neodb_ready \{([\s\S]*?)\n {8}\}/.exec(conf)?.[1] ?? '';
    for (const d of ['proxy_pass_request_body off;', 'proxy_set_header Content-Length "";', 'proxy_connect_timeout 2s;', 'proxy_read_timeout 3s;']) expect(ready).toContain(d);
    expect(conf).toMatch(/location = \/maintenance\.html \{\n\s+internal;\n\s+root \/usr\/share\/nginx\/maintenance;\n\s+include \/etc\/nginx\/neodb\/maintenance-headers\.conf;\n\s+\}/);
  });
  it('API는 HTML이 아니라 503 JSON — server error_page는 @api_unavailable(SERVER_UNAVAILABLE · detail.retryAfter 30 · Retry-After 30) · server에 /maintenance.html 없음', () => {
    const conf = files()[MAIN]!;
    const tls = conf.slice(conf.indexOf('listen 8443'), conf.indexOf('listen 8082'));
    expect(tls).toMatch(/\n {8}error_page 502 503 504 = @api_unavailable;\n/);
    expect(tls).not.toMatch(/\n {8}error_page [^\n]*\/maintenance\.html;/);
    const au = /location @api_unavailable \{([\s\S]*?)\n {8}\}/.exec(tls)?.[1] ?? '';
    expect(au).toContain('include /etc/nginx/neodb/security-headers.conf;');
    expect(au).toContain('add_header Retry-After 30 always;');
    expect(au).toContain('default_type application/json;');
    const body = /return 503 '([^']+)';/.exec(au)?.[1] ?? '';
    expect(JSON.parse(body)).toEqual({ code: 'SERVER_UNAVAILABLE', message: expect.stringMatching(/^요청을 처리하지 못했습니다\. .+ 잠시 후 다시 시도하세요$/), detail: { retryAfter: 30 } });
  });
  it('index.html 위치에 auth_request가 없으면 위반(api가 내려가도 화면이 200으로 열림)', () => {
    expect(checkNginxConf(mutate(MAIN, /\n\s+auth_request \/_neodb_ready;/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*auth_request/)]));
  });
  it('준비 위치가 internal이 아니거나 /readyz가 아니면 위반(바깥에 준비 상태를 내보냄 · 다른 곳을 확인)', () => {
    expect(checkNginxConf(mutate(MAIN, /(location = \/_neodb_ready \{\n)\s+internal;\n/, '$1'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready.*internal/)]));
    expect(checkNginxConf(mutate(MAIN, 'proxy_pass http://neodb_api_ready/readyz;', 'proxy_pass http://neodb_api_ready/healthz;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*readyz/)]));
    expect(checkNginxConf(mutate(MAIN, 'location = /_neodb_ready {', 'location = /_neodb_ready2 {'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready/)]));
  });
  it('준비 확인 시간 제한이 없거나 길면(연결 2s · 읽기 3s 초과) 위반 — 화면 열기가 오래 멈춤', () => {
    expect(checkNginxConf(mutate(MAIN, 'proxy_read_timeout 3s;\n            proxy_send_timeout 3s;', 'proxy_send_timeout 3s;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_read_timeout/)]));
    expect(checkNginxConf(mutate(MAIN, 'proxy_connect_timeout 2s;', 'proxy_connect_timeout 10s;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_connect_timeout/)]));
  });
  it('index.html 위치의 error_page가 없거나 500이 빠지거나 =503이 아니면 위반(준비 확인 실패 = 500 → 503 점검)', () => {
    expect(checkNginxConf(mutate(MAIN, `\n            ${DOC_EP}`, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*error_page/)]));
    for (const to of ['error_page 502 503 504 =503 /maintenance.html;', 'error_page 500 502 503 504 /maintenance.html;', 'error_page 500 502 503 504 =200 /maintenance.html;']) {
      expect(checkNginxConf(mutate(MAIN, DOC_EP, to)), to).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*error_page/)]));
    }
  });
  it('server에 /maintenance.html error_page를 두면 위반(/api/ 응답이 HTML이 됨) · @api_unavailable이 없으면 위반', () => {
    expect(checkNginxConf(mutate(MAIN, API_EP, 'error_page 502 503 504 /maintenance.html;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*server.*\/api\/.*JSON/)]));
    expect(checkNginxConf(mutate(MAIN, `\n        ${API_EP}`, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*@api_unavailable/)]));
  });
  it('/api/ · /assets/ · /collab · location /에 auth_request를 두면 위반 — 문서 요청만 준비 확인', () => {
    for (const [from, to] of [
      ['location /api/ {\n', 'location /api/ {\n            auth_request /_neodb_ready;\n'],
      ['location /assets/ {\n            try_files $uri =404;\n            expires max;', 'location /assets/ {\n            auth_request /_neodb_ready;\n            try_files $uri =404;\n            expires max;'],
      ['location /collab {\n', 'location /collab {\n            auth_request /_neodb_ready;\n'],
      ['try_files $uri $uri/ /index.html;\n', 'try_files $uri $uri/ /index.html;\n            auth_request /_neodb_ready;\n'],
    ] as const) {
      expect(checkNginxConf(mutate(MAIN, from, to)), from).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*auth_request.*문서 요청/)]));
    }
  });
  it('internal이 없으면 위반(바깥에서 /maintenance.html을 직접 열 수 있음)', () => {
    expect(checkNginxConf(mutate(MAIN, /(location = \/maintenance\.html \{\n)\s+internal;\n/, '$1'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*internal/)]));
  });
  it('위치가 없거나 화면 빌드 폴더(/usr/share/nginx/html)를 뿌리로 쓰면 위반 — 앱 번들과 따로', () => {
    expect(checkNginxConf(mutate(MAIN, 'root /usr/share/nginx/maintenance;', 'root /usr/share/nginx/html;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*\/usr\/share\/nginx\/maintenance/)]));
    expect(checkNginxConf(mutate(MAIN, 'location = /maintenance.html {', 'location = /maintenance2.html {'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*location = \/maintenance\.html/)]));
  });
  it('Cache-Control no-store(always)가 없으면 위반 · 보안 헤더가 빠져도 위반(기존 검사)', () => {
    expect(checkNginxConf(mutate(MHDR, /add_header Cache-Control "no-store" always;\n/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*no-store/)]));
    expect(checkNginxConf(mutate(MHDR, /add_header X-Content-Type-Options nosniff always;\n/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/maintenance\.html.*X-Content-Type-Options/)]));
    expect(checkNginxConf(mutate(MHDR, /script-src '[^']+'/, "script-src 'unsafe-inline'"))).toEqual(expect.arrayContaining([expect.stringMatching(/unsafe-inline/)]));
  });
});

// TP6704-RR1-01(재리뷰 1 높음 · 수정 1 회귀): 준비 확인의 기본 재시도는 연결 오류 · 시간 초과뿐 — api-1 /readyz가 503이면 api-2가 200이어도 점검 페이지.
// 운영 설계 04 §8.3: 한쪽이 준비 안 됨 → 다른 쪽. 그래서 준비 위치에 proxy_next_upstream error timeout http_502 http_503 http_504 · 시도 2(api 두 대) · 넘길 시간 6s.
// TP6704-RR1-02(재리뷰 1 높음 · 수정 1 회귀): 준비 확인이 API 칸(neodb_api)을 함께 써서 화면 열기가 몰리면 /api/ · /collab이 먼저 막히고, 하위 요청의 429는 503 점검 화면이 됐다.
// 그래서 문서 칸(neodb_doc)을 따로 두고 location = /index.html(auth_request 앞 단계)에서 건다 — 넘치면 429 JSON(@rate_limited) 그대로. 준비 위치에는 한도를 걸지 않는다.
const READY = 'location = /_neodb_ready {';
const NEXT = 'proxy_next_upstream error timeout http_502 http_503 http_504;';
const DOC_LR = 'limit_req zone=neodb_doc burst=50 nodelay;';
describe('[T-P6-704 수정 2] 준비 확인 — 한 대가 503이면 다른 api로(RR1-01) · 문서 요청은 따로 된 한도(RR1-02)', () => {
  const ready = (conf: string) => /location = \/_neodb_ready \{([\s\S]*?)\n {8}\}/.exec(conf)?.[1] ?? '';
  const doc = (conf: string) => /location = \/index\.html \{([\s\S]*?)\n {8}\}/.exec(conf.slice(conf.indexOf('listen 8443')))?.[1] ?? '';
  it('RR1-01 저장소 — 준비 위치가 502 · 503 · 504 · 연결 오류 · 시간 초과면 다음 api로(시도 2 · 6s 안)', () => {
    const r = ready(files()[MAIN]!);
    expect(r).toContain(NEXT);
    expect(r).toContain('proxy_next_upstream_tries 2;');
    expect(r).toContain('proxy_next_upstream_timeout 6s;');
  });
  it('RR1-01 준비 위치에 proxy_next_upstream이 없거나 http_503이 빠지면 위반(api-1 503 · api-2 200인데 점검 페이지)', () => {
    expect(checkNginxConf(mutate(MAIN, `\n            ${NEXT}`, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready.*proxy_next_upstream.*http_503/)]));
    for (const to of ['proxy_next_upstream error timeout;', 'proxy_next_upstream error timeout http_502 http_504;', 'proxy_next_upstream off;']) {
      expect(checkNginxConf(mutate(MAIN, NEXT, to)), to).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready.*proxy_next_upstream.*http_503/)]));
    }
  });
  it('RR1-01 시도 수가 2보다 적거나 넘길 시간이 없거나 길면 위반', () => {
    expect(checkNginxConf(mutate(MAIN, 'proxy_next_upstream_tries 2;', 'proxy_next_upstream_tries 1;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_tries/)]));
    expect(checkNginxConf(mutate(MAIN, /\n\s+proxy_next_upstream_timeout 6s;/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_timeout/)]));
    expect(checkNginxConf(mutate(MAIN, 'proxy_next_upstream_timeout 6s;', 'proxy_next_upstream_timeout 30s;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_timeout/)]));
  });
  it('RR1-02 저장소 — 문서 칸 neodb_doc(출처 IP)이 따로 있고, index.html 위치가 그 칸을 auth_request 앞에 · 429는 @rate_limited · 준비 위치에는 한도 없음', () => {
    const conf = files()[MAIN]!;
    expect(conf).toMatch(/\n {4}limit_req_zone \$binary_remote_addr zone=neodb_doc:10m rate=10r\/s;\n/);
    const d = doc(conf);
    expect(d).toContain(DOC_LR);
    expect(d).toContain('error_page 429 = @rate_limited;');
    expect(d.indexOf(DOC_LR)).toBeLessThan(d.indexOf('auth_request /_neodb_ready;'));
    expect(d).not.toContain('zone=neodb_api');
    expect(ready(conf)).not.toMatch(/limit_req/);
  });
  it('RR1-02 준비 위치에 한도(API 칸이든 문서 칸이든)를 걸면 위반 — /api/ · /collab 한도 소모 · 429가 503 점검으로 바뀜', () => {
    for (const z of ['neodb_api burst=100', 'neodb_doc burst=50']) {
      expect(checkNginxConf(mutate(MAIN, `${READY}\n            internal;\n`, `${READY}\n            internal;\n            limit_req zone=${z} nodelay;\n`)), z)
        .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready.*limit_req/)]));
    }
  });
  it('RR1-02 index.html 위치에 문서 한도가 없거나 API · 로그인 칸을 쓰거나 429 처리가 없으면 위반', () => {
    expect(checkNginxConf(mutate(MAIN, `\n            ${DOC_LR}`, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*limit_req/)]));
    expect(checkNginxConf(mutate(MAIN, DOC_LR, 'limit_req zone=neodb_api burst=100 nodelay;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*limit_req/)]));
    expect(checkNginxConf(mutate(MAIN, DOC_LR, 'limit_req zone=neodb_login burst=9 nodelay;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*limit_req/)]));
    expect(checkNginxConf(mutate(MAIN, /\n\s+error_page 429 = @rate_limited;\n(\s+auth_request)/, '\n$1'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*429/)]));
  });
  it('RR1-02 문서 칸이 생겨도 로그인 칸 판정 · API 위치 검사는 그대로(로그인 rate 바꾸면 위반 · /api/ 한도 빼면 위반)', () => {
    expect(checkNginxConf(mutate(MAIN, 'neodb_login:10m rate=1r/m', 'neodb_login:10m rate=60r/m'))).toEqual(expect.arrayContaining([expect.stringMatching(/로그인 속도 제한/)]));
    expect(checkNginxConf(mutate(MAIN, /(location \/api\/ \{\n)\s*limit_req zone=neodb_api burst=100 nodelay;\n/, '$1'))).toEqual(expect.arrayContaining([expect.stringMatching(/위치 \/api\/.*limit_req/)]));
  });
});

describe('[T-P6-704] 이미지 · 묶음 — web 이미지가 점검 파일을 내보내는 위치에 넣고, 묶음에 참고 사본', () => {
  it('web.Dockerfile — maintenance.html을 /usr/share/nginx/maintenance/에 복사 · 줄 끝 LF · 읽기 전용(root 소유)', () => {
    const df = read('infra/docker/web.Dockerfile');
    expect(df).toContain('COPY infra/nginx/maintenance/maintenance.html /usr/share/nginx/maintenance/maintenance.html');
    expect(df).toMatch(/sed -i 's\/\\r\$\/\/' [^\n]*\/usr\/share\/nginx\/maintenance\/maintenance\.html/);
    expect(df).toMatch(/chown -R root:root [^\n]*\/usr\/share\/nginx\/maintenance/);
    expect(df).toMatch(/chmod -R a-w,a\+rX [^\n]*\/usr\/share\/nginx\/maintenance/);
    // 빌드 문맥(허용 목록)에 infra/nginx/가 들어간다
    expect(read('infra/docker/web.Dockerfile.dockerignore')).toMatch(/^!infra\/nginx\/$/m);
  });
  it('묶음 설치 파일(참고 사본 · SHA256SUMS 대상)에 점검 페이지 · 헤더 조각', () => {
    expect(INSTALL_FILES).toEqual(expect.arrayContaining([
      ['infra/nginx/maintenance/maintenance.html', 'install/nginx/maintenance/maintenance.html'],
      ['infra/nginx/neodb/maintenance-headers.conf', 'install/nginx/neodb/maintenance-headers.conf'],
    ]));
  });
});

// [T-P6-705] F-1892(TP6704-RR2-01 높음): 준비 확인이 공유 upstream neodb_api를 써서 /readyz 503(http_503 = 실패한 시도)이 /api/ 쪽 실패 기록으로 세어졌다 —
// 두 api가 잠깐 준비 안 됨이면 회복 뒤에도 fail_timeout(10s) 동안 /api/ · /api/healthz가 502 → 503 JSON. 그래서 준비 확인 전용 upstream(같은 api 서버, max_fails=0).
// F-1893(RR2-02): 넘길 시간 · 시도 수가 짧으면(1s 등) 두 번째 api를 시도하지 못한다 — 6s · 2를 요구. F-1891: index.html 위치에 413 = @too_large도 다시 적는다.
const READY_UP = /\n {4}upstream neodb_api_ready \{([\s\S]*?)\n {4}\}/;
describe('[T-P6-705] 준비 확인 전용 upstream(F-1892) · 넘길 시간 · 시도 검사(F-1893) · index.html 413 상속(F-1891)', () => {
  const ready = (conf: string) => /location = \/_neodb_ready \{([\s\S]*?)\n {8}\}/.exec(conf)?.[1] ?? '';
  const block = (conf: string, match: string) => new RegExp(`location ${match} \\{([\\s\\S]*?)\\n {8}\\}`).exec(conf.slice(conf.indexOf('listen 8443')))?.[1] ?? '';
  it('F-1892 저장소 — 준비 위치는 neodb_api_ready(같은 api:4310 · resolve · max_fails=0 · zone)로, /api/ · /api/healthz · 상태 확인 /healthz는 그대로 neodb_api', () => {
    const conf = files()[MAIN]!;
    const up = READY_UP.exec(conf)?.[1] ?? '';
    expect(up).toMatch(/\n\s+zone neodb_upstream_api_ready 64k;/);
    expect(up).toMatch(/\n\s+server api:4310 resolve max_fails=0;/);
    expect(ready(conf)).toContain('proxy_pass http://neodb_api_ready/readyz;');
    expect(ready(conf)).not.toMatch(/proxy_pass http:\/\/neodb_api\//);
    expect(block(conf, '\\/api\\/')).toMatch(/proxy_pass http:\/\/neodb_api;/);
    expect(block(conf, '= \\/api\\/healthz')).toMatch(/proxy_pass http:\/\/neodb_api\/healthz;/);
    expect(conf).toMatch(/location = \/healthz \{\n\s+proxy_pass http:\/\/neodb_api\/healthz;/);
    expect((/\n {4}upstream neodb_api \{([\s\S]*?)\n {4}\}/.exec(conf)?.[1] ?? '')).toMatch(/server api:4310 resolve;\n\s+keepalive 32;/);
    expect(checkNginxConf(files())).toEqual([]);
  });
  it('F-1892 준비 위치가 공유 upstream neodb_api를 쓰면 위반(/readyz 503이 /api/ 실패 기록으로 세어짐)', () => {
    expect(checkNginxConf(mutate(MAIN, 'proxy_pass http://neodb_api_ready/readyz;', 'proxy_pass http://neodb_api/readyz;')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready.*전용 upstream/)]));
  });
  it('F-1892 다른 위치(/api/ 등)가 준비 전용 upstream을 함께 쓰면 위반 · 전용 upstream이 api:4310이 아니거나 max_fails=0이 없으면 위반', () => {
    expect(checkNginxConf(mutate(MAIN, /(location \/api\/ \{[\s\S]*?)proxy_pass http:\/\/neodb_api;/, '$1proxy_pass http://neodb_api_ready;')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*neodb_api_ready.*\/api\//)]));
    expect(checkNginxConf(mutate(MAIN, 'server api:4310 resolve max_fails=0;', 'server api:4310 resolve;')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*neodb_api_ready.*max_fails=0/)]));
    expect(checkNginxConf(mutate(MAIN, 'server api:4310 resolve max_fails=0;', 'server other:4310 resolve max_fails=0;')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*neodb_api_ready.*api:4310/)]));
    expect(checkNginxConf(mutate(MAIN, 'proxy_pass http://neodb_api_ready/readyz;', 'proxy_pass http://nowhere/readyz;')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*_neodb_ready/)]));
  });
  it('F-1893 넘길 시간이 6s보다 짧거나(1s · 5s · 2000ms) 시도 수가 없으면 위반 — 두 번째 api를 시도하지 못함', () => {
    for (const to of ['proxy_next_upstream_timeout 1s;', 'proxy_next_upstream_timeout 5s;', 'proxy_next_upstream_timeout 2000ms;', 'proxy_next_upstream_timeout 0;']) {
      expect(checkNginxConf(mutate(MAIN, 'proxy_next_upstream_timeout 6s;', to)), to).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_timeout/)]));
    }
    expect(checkNginxConf(mutate(MAIN, /\n\s+proxy_next_upstream_tries 2;/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_tries/)]));
    expect(checkNginxConf(mutate(MAIN, 'proxy_next_upstream_tries 2;', 'proxy_next_upstream_tries 0;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*proxy_next_upstream_tries/)]));
  });
  it('TP6705-01 · F-1893 준비 확인 시도 수는 정확히 2 — 3 · 20은 위반 1건, 2는 위반 0(api 두 대 · 넘길 시간 6s와 맞물림)', () => {
    const triesBad = (conf: Record<string, string>) => checkNginxConf(conf).filter((v) => /점검 페이지.*proxy_next_upstream_tries/.test(v));
    for (const n of ['3', '20', '1']) {
      expect(triesBad(mutate(MAIN, 'proxy_next_upstream_tries 2;', `proxy_next_upstream_tries ${n};`)), n).toHaveLength(1);
    }
    expect(triesBad(files())).toHaveLength(0);
  });
  it('F-1891 index.html 위치에 error_page 413 = @too_large가 있다 · 없으면 위반(자체 error_page로 server 것을 물려받지 않음 → 기본 413 HTML)', () => {
    expect(block(files()[MAIN]!, '= \\/index\\.html')).toContain('error_page 413 = @too_large;');
    expect(checkNginxConf(mutate(MAIN, /\n\s+error_page 413 = @too_large;(\n\s+error_page 429 = @rate_limited;\n\s+auth_request)/, '$1')))
      .toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*index\.html.*413/)]));
  });
});
