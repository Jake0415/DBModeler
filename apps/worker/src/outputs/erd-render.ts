// 공식 ERD 렌더 · HTML → PDF(T-P3-502) — 헤드리스 Chromium(playwright-core). 실행 파일 = CHROMIUM_PATH(설정), 없으면 playwright-core 기본 위치(개발 · 시험은 설치된 Playwright Chromium).
// docker 이미지 · 한글 글꼴 · 오프라인 설치 묶음은 P6(F-1024) — 지금은 OS 글꼴로 그린다.
//
// 인쇄 화면 약속(503 web /print/erd/:exportId#rt= — D-095 ③ · D-096 · F-1054 · D-098):
//  1. 토큰은 주소 fragment(#rt=)에 싣는다 — fragment는 서버로 가지 않아 접근 로그(요청 줄) · Referer에 남지 않는다. 화면은 읽은 즉시 주소에서 지우고
//     GET /api/v1/exports/{exportId}/render-input(세션 없음)에 요청 헤더 X-NeoDB-Render-Token으로 실어 ErdRenderInput(모델 본문 model 포함)을 받는다. rt는 한 번만 쓸 수 있다(다시 부르면 409).
//  2. 다 그리면 window.__erdReady = ErdRenderMeta(503 화면이 채운 값 — worker는 pages만 읽어 실제 PDF 쪽 수와 견주고(다르면 실패) 모든 칸은 자기 계산으로 채운다)를 세운다.
//     실패하면 window.__erdError = { status, reason }(객체 — F-1035). worker 기록 · 실패 사유에는 reason · status만 싣는다(다른 칸 · 주소 · 토큰은 싣지 않는다).
//  3. SVG 형식은 그린 그림의 뿌리 요소를 <svg data-erd-root>로 둔다(503은 id="erd" svg에 이 속성을 더한다) — worker가 그 요소를 XMLSerializer로 직렬화한다(width · height 속성 = 픽셀 크기).
//  4. 인쇄 CSS는 화면이 맡는다(@page는 worker가 page.pdf width · height(mm)로 덮어쓴다).
import { createHash, createHmac } from 'node:crypto';
import { chromium, type Browser, type LaunchOptions } from 'playwright-core';
import {
  ERD_PRINT_PATH, ERD_RENDERER_VER, ERD_RENDER_TOKEN_PARAM, ERD_RENDER_TOKEN_TTL_SEC, erdPageMm, erdRenderSigningInput, formatErdRenderToken,
  type ErdRenderMeta, type ErdRenderOptions,
} from '@neodb/domain';

type Env = Record<string, string | undefined>;

/** 헤드리스 실행 옵션 — CHROMIUM_PATH가 있으면 그 실행 파일 */
export function chromiumLaunchOptions(env: Env = process.env): LaunchOptions {
  const p = env.CHROMIUM_PATH?.trim();
  return { headless: true, ...(p ? { executablePath: p } : {}) };
}

export function launchChromium(env: Env = process.env): Promise<Browser> {
  return chromium.launch(chromiumLaunchOptions(env));
}

/** 인쇄 화면 주소 — ERD_PRINT_ORIGIN(web 주소), 개발은 http://localhost:<WEB_PORT>. 운영에서 없으면 설정 오류 */
export function erdPrintUrl(env: Env, exportId: string, rt: string): string {
  let origin = env.ERD_PRINT_ORIGIN?.trim();
  if (!origin) {
    if (env.NODE_ENV === 'production') throw new Error('ERD_PRINT_ORIGIN(web 주소)이 없습니다 — 공식 ERD를 그릴 수 없습니다');
    origin = `http://localhost:${env.WEB_PORT?.trim() || '5173'}`;
  }
  // F-1054 — 쿼리가 아니라 fragment(#rt=): 서버 · 접근 로그 · Referer로 가지 않는다
  return `${origin.replace(/\/+$/, '')}${ERD_PRINT_PATH.replace(':exportId', encodeURIComponent(exportId))}#${ERD_RENDER_TOKEN_PARAM}=${encodeURIComponent(rt)}`;
}

/**
 * 서명 비밀 — apps/api render-token.ts erdRenderSecret과 같은 규칙(같은 값이어야 한다): ERD_RENDER_SECRET(32자 이상) ·
 * 운영에서 없으면 null(발급 거절 → 작업 failed) · 개발은 DATABASE_URL에서 끌어낸 고정 값(sha256 — 원문 없음).
 */
export function workerErdSecret(env: Env = process.env): Buffer | null {
  const v = env.ERD_RENDER_SECRET?.trim();
  if (v && v.length >= 32) return Buffer.from(v, 'utf8');
  if (env.NODE_ENV === 'production') return null;
  const url = env.DATABASE_URL?.trim();
  return url ? createHash('sha256').update(`neodb-erd-render.dev|${url}`).digest() : null;
}

/** 일회 토큰 — { exportId, nonce(이 행 render_nonce), exp = 지금 + 120초 } HMAC-SHA256 */
export function issueErdRenderToken(exportId: string, nonce: string, secret: Buffer, nowSec = Math.floor(Date.now() / 1000)): string {
  const c = { exportId, nonce, exp: nowSec + ERD_RENDER_TOKEN_TTL_SEC };
  return formatErdRenderToken(c, createHmac('sha256', secret).update(erdRenderSigningInput(c)).digest('base64url'));
}

/** PDF 쪽 수 — 쪽 객체(/Type /Page) 수 */
export function pdfPageCount(pdf: Buffer): number {
  return (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
}

/** PNG 픽셀 크기(IHDR) */
export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

const MM_PX = 96 / 25.4;

/** 인쇄 화면 오류 { status, reason } → 기록용 글자 — reason(짧게 자른 글자)과 status(정수)만 */
export function erdErrorText(e: { status?: unknown; reason?: unknown }): string {
  const reason = typeof e.reason === 'string' && e.reason.trim() ? e.reason.trim().slice(0, 120) : 'unknown';
  const status = typeof e.status === 'number' && Number.isInteger(e.status) && e.status > 0 ? e.status : null;
  return status ? `${reason} (${status})` : reason;
}

export interface ErdRenderJob {
  url: string; format: 'pdf' | 'png' | 'svg'; options: ErdRenderOptions; timeoutMs?: number;
  /**
   * PDF 끝에 붙일 부록 쪽(T-P5-301 · OUT-R05 — generators appendixPages: 이스케이프한 조각 html · 그 스타일 css). 화면이 알린 쪽 수 대조는 부록을 붙이기 전 ERD 쪽만 본다.
   * css는 구성 스타일시트(CSSOM)로 붙인다 — 인쇄 화면 운영 CSP style-src 'self'가 <style> · style 속성을 막는다(TP5301-01, erdPrint.applyPageSheet와 같은 방식)
   */
  appendix?: { html: string; css: string };
}

/** 인쇄 화면을 열어 준비(window.__erdReady)를 기다린 뒤 형식대로 만든다 — 오류 · 시간 초과면 예외(파일 없음) */
export async function renderErd(browser: Browser, job: ErdRenderJob): Promise<{ bytes: Buffer; meta: ErdRenderMeta }> {
  const { widthMm, heightMm } = erdPageMm(job.options.paper, job.options.orient);
  const ctx = await browser.newContext({ viewport: { width: Math.round(widthMm * MM_PX), height: Math.round(heightMm * MM_PX) } });
  try {
    const page = await ctx.newPage();
    await page.goto(job.url, { waitUntil: 'load', timeout: job.timeoutMs ?? 60_000 });
    const h = await page.waitForFunction(() => {
      const w = globalThis as unknown as { __erdReady?: unknown; __erdError?: unknown };
      const er = w.__erdError as { status?: unknown; reason?: unknown } | string | undefined | null;
      if (er) return typeof er === 'object' ? { error: { status: er.status, reason: er.reason } } : { error: { reason: er } };
      const rd = w.__erdReady as { pages?: unknown } | undefined | null;
      return rd ? { ready: { pages: typeof rd === 'object' ? rd.pages : undefined } } : null;
    }, undefined, { timeout: job.timeoutMs ?? 60_000 }).catch((e: Error) => { throw new Error(`인쇄 화면이 준비되지 않았습니다: ${e.message}`); });
    const got = (await h.jsonValue()) as { error?: { status?: unknown; reason?: unknown }; ready?: { pages?: unknown } };
    if (got.error) throw new Error(`인쇄 화면 오류: ${erdErrorText(got.error)}`);
    const said = Number(got.ready?.pages);
    const base = { paper: job.options.paper, orient: job.options.orient, widthMm, heightMm, rendererVer: ERD_RENDERER_VER };
    if (job.format === 'pdf') {
      const bytes = await page.pdf({ width: `${widthMm}mm`, height: `${heightMm}mm`, printBackground: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
      // pages = 실제 PDF 쪽 수. 화면이 알린 값(__erdReady.pages — F-1035)과 다르면 빈 쪽 · 잘린 쪽이 있는 파일이라 실패로 남긴다(T-P3-505)
      const pages = pdfPageCount(bytes);
      if (Number.isInteger(said) && said > 0 && said !== pages) throw new Error(`공식 ERD 쪽 수가 다릅니다: 화면 ${said} · PDF ${pages}`);
      if (!job.appendix) return { bytes, meta: { ...base, pages, widthPx: null, heightPx: null } };
      // 부록(T-P5-301) — ERD 쪽 수를 확인한 뒤 문서 끝에 새 쪽으로 넣고 다시 인쇄한다. meta.pages = 부록까지 넣은 최종 PDF 쪽 수(ErdRenderMeta.pages — TP5301-02)
      const applied = await page.evaluate(({ html, css }) => {
        interface Doc { body: { insertAdjacentHTML(p: string, h: string): void }; adoptedStyleSheets?: unknown[] }
        const g = globalThis as unknown as { document: Doc; CSSStyleSheet?: new () => { replaceSync(t: string): void } };
        const d = g.document;
        if (!g.CSSStyleSheet || !Array.isArray(d.adoptedStyleSheets)) return false;
        const s = new g.CSSStyleSheet();
        s.replaceSync(css);
        d.adoptedStyleSheets = [...d.adoptedStyleSheets, s];
        d.body.insertAdjacentHTML('beforeend', html);
        return true;
      }, job.appendix);
      if (!applied) throw new Error('인쇄 화면에 부록 스타일을 붙이지 못했습니다');
      const withApx = await page.pdf({ width: `${widthMm}mm`, height: `${heightMm}mm`, printBackground: true, margin: { top: '0', right: '0', bottom: '0', left: '0' } });
      const total = pdfPageCount(withApx);
      if (total <= pages) throw new Error('공식 ERD에 부록 쪽을 붙이지 못했습니다');
      return { bytes: withApx, meta: { ...base, pages: total, widthPx: null, heightPx: null } };
    }
    if (job.format === 'png') {
      const bytes = await page.screenshot({ type: 'png', fullPage: true });
      const s = pngSize(bytes);
      return { bytes, meta: { ...base, pages: 1, widthPx: s.width, heightPx: s.height } };
    }
    // 브라우저 안에서 도는 함수 — worker는 DOM 타입 라이브러리를 쓰지 않으므로 필요한 모양만 적는다
    interface El { getAttribute(n: string): string | null; getBoundingClientRect(): { width: number; height: number } }
    interface Win { document: { querySelector(s: string): El | null }; XMLSerializer: new () => { serializeToString(e: El): string } }
    const svg = await page.evaluate(() => {
      const g = globalThis as unknown as Win;
      const el = g.document.querySelector('svg[data-erd-root]');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: new g.XMLSerializer().serializeToString(el), w: Number(el.getAttribute('width')) || Math.round(r.width), h: Number(el.getAttribute('height')) || Math.round(r.height) };
    });
    if (!svg) throw new Error('인쇄 화면에 svg[data-erd-root]가 없습니다');
    const bytes = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n${svg.text}\n`, 'utf8');
    return { bytes, meta: { ...base, pages: 1, widthPx: Math.max(1, svg.w), heightPx: Math.max(1, svg.h) } };
  } finally {
    await ctx.close().catch(() => {});
  }
}

/** HTML → PDF(A4, 가로면 landscape) — 테이블 정의서 · 개인정보 컬럼 목록 pdf. 외부 자원 없는 HTML만 넣는다 */
export async function htmlToPdf(browser: Browser, html: string, o: { landscape?: boolean } = {}): Promise<Buffer> {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await ctx.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    return await page.pdf({ format: 'A4', landscape: !!o.landscape, printBackground: true, margin: { top: '12mm', right: '10mm', bottom: '12mm', left: '10mm' } });
  } finally {
    await ctx.close().catch(() => {});
  }
}
