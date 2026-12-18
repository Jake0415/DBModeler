import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ERD_RENDERER_VER, ERD_RENDER_TOKEN_TTL_SEC, erdRenderSigningInput, parseErdRenderToken } from '@neodb/domain';
import { createHmac } from 'node:crypto';
import {
  chromiumLaunchOptions, erdPrintUrl, htmlToPdf, issueErdRenderToken, launchChromium, pdfPageCount, pngSize, renderErd, workerErdSecret,
} from '../../src/outputs/erd-render.js';
import { appendixPages } from '../../src/outputs/generators.js';

// T-P3-502 — 공식 ERD 렌더(헤드리스 Chromium · playwright-core). 인쇄 경로(503) 대신 시험용 정적 HTML(한글 포함)로 같은 약속(window.__erdReady · svg[data-erd-root])을 지킨다.

const PRINT = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{margin:0;font-family:'Malgun Gothic','Noto Sans KR',sans-serif}</style></head><body>
<svg data-erd-root xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400"><rect x="10" y="10" width="200" height="80" fill="#fff" stroke="#333"/><text x="20" y="50">사원 EMP_NO 주문관리</text></svg>
<p>표제란 — 요구사항관리 › 주문</p>
<script>setTimeout(() => { window.__erdReady = { pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: 1 }; }, 50);</script></body></html>`;
const FAIL = `<!doctype html><html><body><script>window.__erdError = { status: 409, reason: 'consumed', secret: 'rt=SHOULD_NOT_LEAK' };</script></body></html>`;

let dir: string;
let browser: Browser;
let url: string;
beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'neodb-erd-'));
  fs.writeFileSync(path.join(dir, 'print.html'), PRINT);
  fs.writeFileSync(path.join(dir, 'fail.html'), FAIL);
  url = pathToFileURL(path.join(dir, 'print.html')).href;
  browser = await launchChromium({});
}, 60_000);
afterAll(async () => { await browser?.close(); fs.rmSync(dir, { recursive: true, force: true }); });

describe('[OUT-R04] T-P3-502 공식 ERD 렌더(헤드리스 Chromium)', () => {
  it('[OUT-R04][F-1054] 실행 파일 = CHROMIUM_PATH(있으면), 없으면 playwright-core 기본 위치 · 인쇄 주소 = ERD_PRINT_ORIGIN + /print/erd/:id#rt=(fragment — 서버 · 접근 로그로 가지 않음)', () => {
    expect(chromiumLaunchOptions({ CHROMIUM_PATH: 'C:/x/chrome.exe' })).toMatchObject({ headless: true, executablePath: 'C:/x/chrome.exe' });
    expect(chromiumLaunchOptions({}).executablePath).toBeUndefined();
    expect(erdPrintUrl({ ERD_PRINT_ORIGIN: 'http://web:8080/' }, 'abc', 'a.b.c.d')).toBe('http://web:8080/print/erd/abc#rt=a.b.c.d');
    expect(erdPrintUrl({ WEB_PORT: '5419' }, 'abc', 't')).toBe('http://localhost:5419/print/erd/abc#rt=t');
    // 요청 줄(경로 + 쿼리)에는 토큰이 없다
    const u = new URL(erdPrintUrl({ WEB_PORT: '5419' }, 'abc', 'tok.en'));
    expect([u.search, u.hash]).toEqual(['', '#rt=tok.en']);
    expect(() => erdPrintUrl({ NODE_ENV: 'production' }, 'abc', 't')).toThrow(/ERD_PRINT_ORIGIN/);
  });

  it('[R-14] 토큰 발급 — HMAC-SHA256(erdRenderSigningInput) · 수명 120초 · 비밀은 api와 같은 규칙(운영에서 없으면 발급 거절)', () => {
    const secret = workerErdSecret({ DATABASE_URL: 'postgres://a@b/c' })!;
    const id = '0f8c2a6e-1b3d-4c5e-8f7a-9b0c1d2e3f4a';
    const t = issueErdRenderToken(id, 'AAAAAAAAAAAAAAAAAAAAAA', secret, 1_800_000_000);
    const p = parseErdRenderToken(t)!;
    expect(p.claims).toEqual({ exportId: id, nonce: 'AAAAAAAAAAAAAAAAAAAAAA', exp: 1_800_000_000 + ERD_RENDER_TOKEN_TTL_SEC });
    expect(p.sig).toBe(createHmac('sha256', secret).update(erdRenderSigningInput(p.claims)).digest('base64url'));
    expect(workerErdSecret({ NODE_ENV: 'production', DATABASE_URL: 'postgres://a@b/c' })).toBeNull();
  });

  it('[OUT-R04] PDF — 용지(A3 가로) 크기 · 쪽 수 · render_meta(widthPx null), 한글 글자가 PDF 글꼴로 실린다', async () => {
    const r = await renderErd(browser, { url, format: 'pdf', options: { paper: 'A3', orient: 'landscape', notation: 'logical' } });
    expect(r.bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfPageCount(r.bytes)).toBe(1);
    expect(r.meta).toEqual({ pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297, widthPx: null, heightPx: null, rendererVer: ERD_RENDERER_VER });
    // 글자 추출(F-1024 — 묶음 글꼴은 P6): 한글 글꼴이 내장되면 ToUnicode CMap이 있다(글꼴 없이 네모로 그리면 없다)
    expect(r.bytes.toString('latin1')).toMatch(/ToUnicode/);
  }, 60_000);

  // T-P3-505 A — 인쇄 화면(PrintErdPage)과 같은 마크업(#root 안 mm 크기 인라인 svg) + 실제 print-erd.css. svg 아래 글줄 여백이 남으면 PDF가 2쪽 · PNG가 4px 크다
  const printPage = (name: string, wMm: number, hMm: number, saidPages: number, extra = '') => {
    const css = fs.readFileSync(new URL('../../../web/src/styles/print-erd.css', import.meta.url), 'utf8');
    const px = (mm: number) => Math.round((mm * 96) / 25.4);
    fs.writeFileSync(path.join(dir, name), `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>${css}</style></head><body><div id="root"><svg data-erd-root="" xmlns="http://www.w3.org/2000/svg" width="${wMm}mm" height="${hMm}mm" viewBox="0 0 ${px(wMm)} ${px(hMm)}"><text x="20" y="50">사원</text></svg>${extra}</div><script>window.__erdReady = { pages: ${saidPages} };</script></body></html>`);
    return pathToFileURL(path.join(dir, name)).href;
  };

  it.each([
    ['A3', 'landscape', 420, 297], ['A3', 'portrait', 297, 420], ['A4', 'landscape', 297, 210], ['A4', 'portrait', 210, 297],
  ] as const)('[OUT-R04] 인쇄 화면 스타일(print-erd.css) — %s %s: PDF 1쪽 · PNG = 용지 96dpi 크기', async (paper, orient, wMm, hMm) => {
    const u = printPage(`p-${paper}-${orient}.html`, wMm, hMm, 1);
    const options = { paper, orient, notation: 'logical' } as const;
    const pdf = await renderErd(browser, { url: u, format: 'pdf', options });
    expect(pdfPageCount(pdf.bytes)).toBe(1);
    expect(pdf.meta.pages).toBe(1);
    const png = await renderErd(browser, { url: u, format: 'png', options });
    expect(pngSize(png.bytes)).toEqual({ width: Math.round((wMm * 96) / 25.4), height: Math.round((hMm * 96) / 25.4) });
  }, 60_000);

  it('[OUT-R04] 화면이 알린 쪽 수와 실제 PDF 쪽 수가 다르면 실패 — 같으면 그 수, 알리지 않으면 실제 쪽 수', async () => {
    const options = { paper: 'A3', orient: 'landscape', notation: 'logical' } as const;
    const two = '<p>둘째 쪽</p>';
    await expect(renderErd(browser, { url: printPage('two-said1.html', 420, 297, 1, two), format: 'pdf', options })).rejects.toThrow(/^공식 ERD 쪽 수가 다릅니다: 화면 1 · PDF 2$/);
    expect((await renderErd(browser, { url: printPage('two-said2.html', 420, 297, 2, two), format: 'pdf', options })).meta.pages).toBe(2);
    expect((await renderErd(browser, { url: printPage('two-none.html', 420, 297, 0, two), format: 'pdf', options })).meta.pages).toBe(2);
  }, 60_000);

  it('[OUT-R05] 부록 쪽(T-P5-301) — ERD 쪽 수를 확인한 뒤 문서 끝에 새 쪽으로 붙인다(meta.pages = 부록까지 넣은 최종 PDF 쪽 수, 부록 없으면 ERD 쪽 수)', async () => {
    const options = { paper: 'A3', orient: 'landscape', notation: 'logical' } as const;
    const sheets = [{ name: '부록 A · 미매핑 목록', caption: '1건', headers: ['대상', '물리명', '사유', '비고'], rows: [['부서.부서명', 'DEPT_NM', '미등록', '<b>후보</b>']] }];
    const appendix = appendixPages('ERD · ERP · v1 확정본', sheets);
    expect(appendix.html).toContain('&lt;b&gt;후보&lt;/b&gt;');
    // 운영 CSP(style-src 'self')가 막는 인라인 스타일 · <style> 요소가 없다 — 스타일은 CSSOM(구성 스타일시트)으로 붙인다
    expect(appendix.html).not.toMatch(/<style|\sstyle=/i);
    expect(appendix.css).toMatch(/\.neodb-apx\{[^}]*break-before:page/);
    const r = await renderErd(browser, { url: printPage('apx.html', 420, 297, 1), format: 'pdf', options, appendix });
    expect(pdfPageCount(r.bytes)).toBe(2);
    expect(r.meta.pages).toBe(2);
    const plain = await renderErd(browser, { url: printPage('apx-none.html', 420, 297, 1), format: 'pdf', options });
    expect([pdfPageCount(plain.bytes), plain.meta.pages]).toEqual([1, 1]);
    // 화면이 알린 쪽 수가 틀리면 부록을 붙이기 전에 실패한다(ERD 쪽 수 대조는 부록 전)
    await expect(renderErd(browser, { url: printPage('apx-two.html', 420, 297, 1, '<p>둘째 쪽</p>'), format: 'pdf', options, appendix })).rejects.toThrow(/공식 ERD 쪽 수가 다릅니다/);
  }, 60_000);

  it('[OUT-R05] 운영과 같은 CSP(nginx security-headers.conf)를 건 인쇄 화면 — 반쪽짜리 ERD 뒤에도 부록이 새 쪽에서 시작한다', async () => {
    const conf = fs.readFileSync(new URL('../../../../infra/nginx/neodb/security-headers.conf', import.meta.url), 'utf8');
    const csp = /Content-Security-Policy "([^"]+)"/.exec(conf)![1]!;
    expect(csp).toContain("style-src 'self'");
    const css = fs.readFileSync(new URL('../../../web/src/styles/print-erd.css', import.meta.url), 'utf8');
    const files: Record<string, [string, string]> = {
      '/print.html': ['text/html; charset=utf-8', `<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="/print-erd.css"></head><body><div id="root"><svg data-erd-root="" xmlns="http://www.w3.org/2000/svg" width="420mm" height="100mm" viewBox="0 0 1587 378"><text x="20" y="50">사원</text></svg></div><script src="/ready.js"></script></body></html>`],
      '/print-erd.css': ['text/css; charset=utf-8', css],
      '/ready.js': ['text/javascript; charset=utf-8', 'window.__erdReady = { pages: 1 };'],
    };
    const server = http.createServer((req, res) => {
      const f = files[(req.url ?? '').split('?')[0]!];
      if (!f) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': f[0], 'content-security-policy': csp }).end(f[1]);
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const port = (server.address() as AddressInfo).port;
      const options = { paper: 'A3', orient: 'landscape', notation: 'logical' } as const;
      const appendix = appendixPages('ERD · 부록', [{ name: '부록 A · 표준 준수율 요약', headers: ['요약'], rows: [['준수율 50%']] }]);
      const r = await renderErd(browser, { url: `http://127.0.0.1:${port}/print.html`, format: 'pdf', options, appendix });
      expect([pdfPageCount(r.bytes), r.meta.pages]).toEqual([2, 2]);
    } finally {
      await new Promise((ok) => server.close(ok));
    }
  }, 60_000);

  it('[OUT-R04] PNG — 화면 그림 · 픽셀 크기(IHDR) · SVG — svg[data-erd-root] 직렬화(한글 글자 그대로)', async () => {
    const png = await renderErd(browser, { url, format: 'png', options: { paper: 'A4', orient: 'portrait', notation: 'logical' } });
    expect(png.bytes.subarray(1, 4).toString()).toBe('PNG');
    expect(pngSize(png.bytes)).toEqual({ width: png.meta.widthPx, height: png.meta.heightPx });
    expect(png.meta).toMatchObject({ pages: 1, paper: 'A4', orient: 'portrait', widthMm: 210, heightMm: 297 });
    const svg = await renderErd(browser, { url, format: 'svg', options: { paper: 'A3', orient: 'landscape', notation: 'physical' } });
    const text = svg.bytes.toString('utf8');
    expect(text.startsWith('<?xml')).toBe(true);
    expect(text).toContain('사원 EMP_NO 주문관리');
    expect(text).not.toContain('data-erd-root=""><script');
    expect(svg.meta).toMatchObject({ widthPx: 800, heightPx: 400, pages: 1 });
  }, 60_000);

  it('[OUT-R04] 인쇄 화면이 오류를 알리거나(window.__erdError) 시간 안에 준비되지 않으면 실패 — 빈 파일을 만들지 않는다', async () => {
    await expect(renderErd(browser, { url: pathToFileURL(path.join(dir, 'fail.html')).href, format: 'pdf', options: { paper: 'A3', orient: 'landscape', notation: 'logical' } }))
      .rejects.toThrow(/^인쇄 화면 오류: consumed \(409\)$/);
    // 문자열 오류(옛 모양)도 이유로 읽는다 · 객체의 다른 칸은 메시지에 싣지 않는다
    fs.writeFileSync(path.join(dir, 'fail2.html'), `<!doctype html><html><body><script>window.__erdError = { reason: 'noModel' };</script></body></html>`);
    await expect(renderErd(browser, { url: pathToFileURL(path.join(dir, 'fail2.html')).href, format: 'png', options: { paper: 'A3', orient: 'landscape', notation: 'logical' } }))
      .rejects.toThrow(/^인쇄 화면 오류: noModel$/);
    fs.writeFileSync(path.join(dir, 'never.html'), '<!doctype html><html><body>준비 안 됨</body></html>');
    await expect(renderErd(browser, { url: pathToFileURL(path.join(dir, 'never.html')).href, format: 'png', options: { paper: 'A3', orient: 'landscape', notation: 'logical' }, timeoutMs: 500 }))
      .rejects.toThrow(/준비|Timeout/);
  }, 60_000);

  it('[OUT-R04] HTML → PDF(테이블 정의서 · 개인정보 컬럼 목록 pdf) — 한글 표', async () => {
    const pdf = await htmlToPdf(browser, '<!doctype html><html lang="ko"><head><meta charset="utf-8"></head><body><table><tr><td>사원번호</td></tr></table></body></html>');
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdfPageCount(pdf)).toBeGreaterThanOrEqual(1);
  }, 60_000);
});
