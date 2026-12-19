// 공식 ERD 인쇄 화면 토큰 노출 막기(T-P6-G7A2 · F-1054 · D-098).
// worker가 여는 인쇄 주소는 /print/erd/:exportId#rt=<일회 토큰>(fragment — 서버 · 접근 로그로 가지 않음)이고, 화면은 토큰을 읽은 즉시 주소에서 지운 뒤
// 렌더 입력(GET /api/v1/exports/{id}/render-input)에 요청 헤더 X-NeoDB-Render-Token으로만 싣는다(쿼리 없음 · no-referrer).
// 확인: 인쇄 화면의 초기 리소스 요청(문서 · JS · CSS · render-input) 어디에도 토큰이 요청 주소 · Referer로 실리지 않는다.
// 데이터: 없음 — 서명이 맞지 않는 토큰을 써서 render-input이 401로 거절해도(그리지 않음) 요청 모양은 같다. 성공 경로(worker PDF · PNG)는 기존 ERD 내보내기 E2E가 본다.
import { randomUUID } from 'node:crypto';
import { expect, test, type Request } from '@playwright/test';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;

test('[F-1054] 인쇄 화면 — #rt= 토큰은 요청 주소 · Referer에 실리지 않고 render-input은 헤더로만 · 읽은 뒤 주소에서 지움', async ({ page }) => {
  const id = randomUUID();
  // 모양은 맞고(<exportId>.<nonce>.<exp>.<서명>) 서명은 틀린 토큰 — 찾기 쉬운 표식을 넣는다
  const rt = `${id}.TOKENMARKxxxxxxxxxxxxxx.${Math.floor(Date.now() / 1000) + 60}.SIGMARK${'x'.repeat(36)}`; // 서명 = base64url 43자(HMAC-SHA256)
  const reqs: Request[] = [];
  page.on('request', (r) => reqs.push(r));
  const ri = page.waitForRequest((r) => r.url().includes('/render-input'));
  await page.goto(`${BASE}/print/erd/${id}#rt=${encodeURIComponent(rt)}`);
  const call = await ri;
  await expect.poll(() => page.evaluate(() => (window as unknown as { __erdError?: unknown }).__erdError ?? null)).toEqual({ status: 401, reason: 'signature' });

  // render-input — 쿼리 없음 · 토큰은 헤더 · Referer 없음(no-referrer)
  const u = new URL(call.url());
  expect([u.pathname, u.search]).toEqual([`/api/v1/exports/${id}/render-input`, '']);
  const h = await call.allHeaders();
  expect(h['x-neodb-render-token']).toBe(rt);
  expect(h.referer).toBeUndefined();

  // 초기 리소스(문서 · 스크립트 · 스타일 · API) — 요청 주소 · Referer 어디에도 토큰 · rt= 없음
  const kinds = new Set(reqs.map((r) => r.resourceType()));
  expect(kinds.has('document')).toBe(true);
  expect(kinds.has('script')).toBe(true);
  const leaks: string[] = [];
  for (const r of reqs) {
    const ref = (await r.allHeaders()).referer ?? '';
    // 서버로 가는 요청 줄 = fragment를 뺀 주소(Playwright는 문서 요청 주소에 fragment를 붙여 보여 준다 — 서버로는 가지 않음)
    const line = r.url().split('#')[0]!;
    for (const s of [line, ref]) if (/TOKENMARK|SIGMARK|[?&#]rt=/.test(s)) leaks.push(`${r.resourceType()} ${s}`);
  }
  expect(leaks).toEqual([]);

  // 주소 · 기록에서 지웠다
  expect(page.url()).toBe(`${BASE}/print/erd/${id}`);
  await expect(page.getByRole('alert')).toHaveText('인쇄 토큰이 없거나 맞지 않거나 만료되었습니다 — 산출물 화면에서 다시 만드세요');
});
