// 연기 시험(T-P1-11a) — E2E 틀이 실제로 도는지: 웹 · API 개발 서버를 띄우고 /login 이 열리며 콘솔 오류 · 페이지 오류가 없다.
// /login 은 지금 자리표시 화면이라(T-P1-08 이 바꾼다) 문구 · 형태는 단정하지 않고, 화면에 보이는 요소가 하나 있는지만 본다.
// 추적표에 T-P1-11a 행이 없어 제목에 [ID] 를 붙이지 않는다(태그 없는 시험 — 통과해야 한다).
import { expect, test } from '@playwright/test';

test('연기: /login 이 열리고 콘솔 오류 · 페이지 오류가 없다', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(e.message));

  const res = await page.goto('/login');
  expect(res?.ok(), `응답 상태 ${res?.status()}`).toBe(true);
  // React 가 #root 안에 그린 것 중 보이는 글자가 하나 있다
  await expect(page.locator('#root').getByText(/\S/).first()).toBeVisible();
  await page.waitForLoadState('load');

  expect(consoleErrors, '콘솔 오류').toEqual([]);
  expect(pageErrors, '페이지 오류').toEqual([]);
});
