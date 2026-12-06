// T-P1-16f — 500 오류 ID 표시 · 복사(MS-error-7). 시험 전용 경로를 앱에 두지 않고, 나 조회(authGetMe) 응답을 가로채 500을 만든다.
import { expect } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const RID = 'E-20261206-0A1B2C3D';
const tmulti = TEST_ACCOUNTS.find(({ id }) => id === 'tmulti')!;

test('[T-P1-16f][MS-error-7] 실제 API 응답에 X-Request-Id — 보낸 안전한 값은 그대로, 위험한 값은 새 E-<날짜>-<16진 8자리>', async ({ page }) => {
  const kept = await page.request.get('/api/v1/auth/me', { headers: { 'x-request-id': 'qa-trace_01' } });
  expect(kept.status()).toBe(401);
  expect(kept.headers()['x-request-id']).toBe('qa-trace_01');
  const fresh = await page.request.get('/api/v1/auth/me', { headers: { 'x-request-id': 'bad id x=1' } });
  expect(fresh.headers()['x-request-id']).toMatch(/^E-\d{8}-[0-9A-F]{8}$/);
  expect(await fresh.json()).not.toHaveProperty('requestId'); // 4xx 본문에는 싣지 않는다
});

test('[MS-error-7][BH-error-010][BH-error-013] 요청이 500으로 실패 → 오류 화면에 오류 ID 줄 · [오류 ID 복사] → 클립보드 · 토스트', async ({ accountAuth, page, context }) => {
  expect((await accountAuth.login(tmulti)).status()).toBe(200);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/api/v1/auth/me', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', headers: { 'x-request-id': RID }, body: JSON.stringify({ code: 'SERVER_INTERNAL', message: '일시적인 오류입니다', requestId: RID }) }),
  );
  await page.goto('/model?area=rq');
  await expect(page).toHaveURL(`/error?code=500&from=%2Fmodel%3Farea%3Drq&rid=${RID}`);
  const box = page.locator('#err');
  await expect(box.getByRole('heading', { name: '요청을 처리하지 못했습니다' })).toBeVisible();
  await expect(box.locator('p .mono.caption')).toHaveText(`오류 ID: ${RID}`);
  await box.getByRole('button', { name: '오류 ID 복사', exact: true }).click();
  await expect(page.getByText(`오류 ID ${RID}를 복사했습니다 — 문의할 때 붙여 넣으세요`)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(RID);
  // 새로 고침해도 주소의 rid로 남는다
  await page.reload();
  await expect(box.locator('p .mono.caption')).toHaveText(`오류 ID: ${RID}`);
});

test('[BH-error-013] 주소에 rid가 없거나(직접 열기) 꼴이 아니면 오류 ID 줄 · 버튼을 그리지 않는다', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(tmulti)).status()).toBe(200);
  for (const url of ['/error?code=500', `/error?code=500&rid=${encodeURIComponent('<b>x</b>')}`]) {
    await page.goto(url);
    await expect(page.getByRole('heading', { name: '요청을 처리하지 못했습니다' })).toBeVisible();
    await expect(page.locator('#err')).not.toContainText('오류 ID');
    await expect(page.getByRole('button', { name: '오류 ID 복사' })).toHaveCount(0);
  }
});
