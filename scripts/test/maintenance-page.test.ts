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
    expect(conf).toMatch(/location = \/index\.html \{\n\s+expires epoch;\n\s+auth_request \/_neodb_ready;\n\s+error_page 500 502 503 504 =503 \/maintenance\.html;\n\s+\}/);
    expect(conf).toMatch(/location = \/_neodb_ready \{\n\s+internal;\n[\s\S]*?proxy_pass http:\/\/neodb_api\/readyz;\n[\s\S]*?\}/);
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
    expect(checkNginxConf(mutate(MAIN, 'proxy_pass http://neodb_api/readyz;', 'proxy_pass http://neodb_api/healthz;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*readyz/)]));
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
