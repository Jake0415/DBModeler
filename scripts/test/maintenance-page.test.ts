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

describe('[T-P6-704] nginx — error_page 502 503 504 /maintenance.html(상태 코드 유지) · internal · 캐시 안 함', () => {
  it('저장소 설정은 위반 0 · 443 server에 error_page 502 503 504 /maintenance.html · 위치 = /maintenance.html은 internal · 점검 폴더 · no-store', () => {
    expect(checkNginxConf(files())).toEqual([]);
    const conf = files()[MAIN]!;
    expect(conf).toMatch(/\n {8}error_page 502 503 504 \/maintenance\.html;\n/);
    expect(conf).toMatch(/location = \/maintenance\.html \{\n\s+internal;\n\s+root \/usr\/share\/nginx\/maintenance;\n\s+include \/etc\/nginx\/neodb\/maintenance-headers\.conf;\n\s+\}/);
  });
  it('error_page가 없으면 위반(점검 페이지가 나오지 않음)', () => {
    expect(checkNginxConf(mutate(MAIN, /\n\s+error_page 502 503 504 \/maintenance\.html;/, ''))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*error_page 502 503 504/)]));
  });
  it('상태 코드를 바꾸면(=200 · =) 위반 — 오류 상태 그대로 내보낸다', () => {
    for (const to of ['error_page 502 503 504 =200 /maintenance.html;', 'error_page 502 503 504 = /maintenance.html;']) {
      expect(checkNginxConf(mutate(MAIN, 'error_page 502 503 504 /maintenance.html;', to)), to).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*상태 코드/)]));
    }
  });
  it('502 · 503 · 504 중 하나라도 빠지면 위반', () => {
    expect(checkNginxConf(mutate(MAIN, 'error_page 502 503 504 /maintenance.html;', 'error_page 502 504 /maintenance.html;'))).toEqual(expect.arrayContaining([expect.stringMatching(/점검 페이지.*error_page 502 503 504/)]));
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
