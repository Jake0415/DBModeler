// S-13 권한 회수 · 사용 중지 → 열린 세션 종료(다른 창 · API 모두)(T-P1-13, 역할 시나리오 QA)
// 두 창: tadm(설정 › 사용자) ‖ tmod(외주 모델러, 열린 세션).
// 기대 근거: 목업 settings.html 702 · 707줄(역할 빼기 · 담당 줄이기 = 세션 회수) · 사용 중지 확인 문구 ‘열려 있는 세션은 바로 끝납니다’,
// BH-_shell-059(회수 · 중지 → 다음 화면 열기에서 login.html?revoked=1) · BH-login-006(revoked 배너) · BH-login-013(중지 계정 로그인 거부),
// BH-_shell-027 · 029(dict.request 바구니) · 권한표(modeler = dict.request · model.edit · model.submit).
// 배정 단계로 미룬 칸: 회수된 모델러 권한의 API 거부(사전 신청 API — P2② · 모델 편집 · 확정 신청 API — P2④) — 지금은 그 API가 없어 /auth/me 의 can · 메뉴로 확인한다.
import { expect, test, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expect403Screen, expectApiError, loginWith, testPassword, waitPost } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();
test.describe.configure({ mode: 'serial' });

const MODELER_PERMS = ['dict.request', 'model.edit', 'model.submit'];
const REVOKED_BANNER = '계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.';

let adm: Page; // tadm 창
let mod: Page; // tmod 창

test.beforeAll(async ({ browser, baseURL }) => {
  adm = await (await browser.newContext({ baseURL })).newPage();
  mod = await (await browser.newContext({ baseURL })).newPage();
});
test.afterAll(async () => {
  await adm?.context().close();
  await mod?.context().close();
});

async function meOf(page: Page) {
  const r = await page.request.get('/api/v1/auth/me');
  expect(r.status()).toBe(200);
  return (await r.json()) as { id: string; roles: string[]; can: string[] };
}

/** tadm: 설정 › 사용자에서 tmod 행을 고른다 */
async function openTmod() {
  await adm.goto('/settings');
  await adm.locator('#u-rows tr[data-u="tmod"]').click();
  await expect(adm.locator('#uf-save')).toHaveText('시험 모델러(외주) 저장');
}

async function saveTmod() {
  // 시드 시험 계정은 전화번호가 비어 있다 — 목업 양식은 전화번호가 필수(settings.html 사용자 양식 *)라 관리자가 채워 저장한다
  const phone = adm.locator('#uf-phone');
  if (!(await phone.inputValue())) await phone.fill('010-1234-5678');
  const [res] = await Promise.all([
    adm.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/users/tmod' && r.request().method() === 'PATCH'),
    adm.locator('#uf-save').click(),
  ]);
  expect(res.status()).toBe(200);
}

/** 열린 tmod 창: API는 401 SESSION_REVOKED, 화면을 열면 로그인(revoked 배너)으로 */
async function expectModSessionEnded() {
  await expectApiError(await mod.request.get('/api/v1/auth/me'), 401, 'SESSION_REVOKED');
  await mod.goto('/approvals');
  await expect(mod).toHaveURL(/\/login\?.*revoked=1/);
  await expect(mod.locator('#lg-banner')).toHaveText(REVOKED_BANNER);
  await expect(mod.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
}

test('[S-13] 두 창 로그인: tmod는 모델러로 화면 · API를 쓰는 중, tadm은 설정 › 사용자', async () => {
  expect((await loginWith(mod, 'tmod', testPassword())).status()).toBe(200);
  await expect(mod).toHaveURL('/');
  await expect(mod.locator('#btn-basket')).toBeVisible();
  const m = await meOf(mod);
  expect(m.roles).toEqual(['modeler']);
  for (const p of MODELER_PERMS) expect(m.can).toContain(p);

  expect((await loginWith(adm, 'tadm', testPassword())).status()).toBe(200);
  await openTmod();
  await expect(adm.locator('input[data-role="modeler"]')).toBeChecked();
});

test('[S-13] tadm이 tmod 역할을 빼고(조회만) 저장한다', async () => {
  await adm.locator('#uf-viewonly').check();
  await expect(adm.locator('input[data-role="modeler"]')).not.toBeChecked();
  await saveTmod();
  await expect(adm.locator('#u-rows tr[data-u="tmod"]')).toContainText('조회만');
});

test('[S-13][BH-_shell-059][BH-login-006] 역할 회수 → tmod 열린 세션이 다음 요청에서 끝난다(API 401 · 화면 로그인 + 안내)', async () => {
  await expectModSessionEnded();
});

test('[S-13][BH-_shell-029] 역할 회수만이면 다시 로그인은 되지만 회수된 메뉴 · 권한은 거부된다', async () => {
  const res = await loginWith(mod, 'tmod', testPassword());
  expect(res.status()).toBe(200);
  await expect(mod).toHaveURL('/');
  await expect(mod.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  await expect(mod.locator('#btn-basket')).toHaveCount(0);
  const m = await meOf(mod);
  expect(m.roles).toEqual([]);
  for (const p of MODELER_PERMS) expect(m.can, `회수 뒤 can에 ${p}가 없어야 한다`).not.toContain(p);
  // 권한 없는 화면 · API는 여전히 거부 — 지금 역할 ‘조회만’
  await mod.goto('/settings');
  await expect403Screen(mod, '설정', 'Admin', []);
  await expectApiError(await mod.request.get('/api/v1/audit/events'), 403, 'FORBIDDEN');
});

test('[S-13] tadm이 tmod를 사용 중지한다(사유 필수)', async () => {
  await openTmod();
  await adm.locator('#ua-stop').click();
  await expect(adm.locator('#ua-ask')).toContainText('열려 있는 세션은 바로 끝납니다');
  // 거부 경로: 사유 없이 중지 — 요청을 보내지 않고 사유 칸 오류
  let stopSent = false;
  const onReq = (r: { url(): string; method(): string }) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/users/tmod/stop') stopSent = true;
  };
  adm.on('request', onReq);
  await adm.locator('#ua-yes').click();
  await expect(adm.locator('#ua-whyerr')).toHaveText('사유를 입력하세요');
  await expect(adm.locator('#ua-why')).toBeFocused();
  adm.off('request', onReq);
  expect(stopSent, '사유 없이 중지 요청을 보내면 안 된다').toBe(false);
  expect((await meOf(mod)).id).toBe('tmod'); // 아직 세션이 살아 있다
  await adm.locator('#ua-why').fill('S-13 시험: 계약 종료');
  const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/stop'), adm.locator('#ua-yes').click()]);
  expect(res.status()).toBe(200);
  await expect(adm.locator('#ua-resume')).toBeVisible();
  // 관리자 자신의 세션은 그대로
  expect((await adm.request.get('/api/v1/users')).status()).toBe(200);
});

test('[S-13][BH-_shell-059][BH-login-006] 사용 중지 → tmod 열린 세션이 다음 요청에서 끝난다(API 401 · 화면 로그인 + 안내)', async () => {
  await expectModSessionEnded();
});

test('[S-13][BH-login-013] 사용 중지된 tmod의 다시 로그인은 거부된다(이유 문구 · API 401)', async () => {
  const res = await loginWith(mod, 'tmod', testPassword());
  expect(res.status()).toBe(401);
  expect(((await res.json()) as { code: string }).code).toBe('AUTH_ACCOUNT_STOPPED');
  await expect(mod).toHaveURL(/\/login/);
  await expect(mod.locator('#lg-err')).toHaveText('사용이 중지된 계정입니다. 관리자에게 문의하세요');
  expect((await mod.request.get('/api/v1/auth/me')).status()).toBe(401);
});

test('[S-13] 되돌림: tadm이 다시 사용 · 모델러 역할 복구', async () => {
  await openTmod();
  const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/resume'), adm.locator('#ua-resume').click()]);
  expect(res.status()).toBe(200);
  await expect(adm.locator('#ua-stop')).toBeVisible();
  await adm.locator('input[data-role="modeler"]').check();
  await expect(adm.locator('#uf-viewonly')).not.toBeChecked();
  await saveTmod();
  await expect(adm.locator('#u-rows tr[data-u="tmod"]')).toContainText('모델러');
});

test('[S-13][BH-_shell-027] 되돌린 뒤 tmod는 정상 로그인 · 모델러 메뉴 · 권한이 돌아온다', async () => {
  const res = await loginWith(mod, 'tmod', testPassword());
  expect(res.status()).toBe(200);
  await expect(mod).toHaveURL('/');
  await expect(mod.locator('#btn-basket')).toBeVisible();
  const m = await meOf(mod);
  expect(m.roles).toEqual(['modeler']);
  for (const p of MODELER_PERMS) expect(m.can).toContain(p);
});

// 새로 고침 · 주소 입력 없이(앱 안 메뉴 이동) 다른 화면을 여는 경로 — 목업은 화면을 열 때마다 세션을 확인한다(BH-_shell-059).
// 흐름의 앞 단계를 막지 않게 맨 끝에 따로 둔다(되돌린 tmod를 다시 중지).
test('[S-13][BH-_shell-059] 중지 뒤 열린 창에서 메뉴로 다른 화면을 열면(새로 고침 없이) 로그인 + 안내로 이동한다', async () => {
  await expect(mod).toHaveURL('/');
  await openTmod();
  await adm.locator('#ua-stop').click();
  await adm.locator('#ua-why').fill('S-13 시험: 앱 안 이동');
  const [res] = await Promise.all([waitPost(adm, '/api/v1/users/tmod/stop'), adm.locator('#ua-yes').click()]);
  expect(res.status()).toBe(200);

  await mod.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '결재함', exact: true }).click();
  await expect(mod).toHaveURL(/\/login\?.*revoked=1/);
  await expect(mod.locator('#lg-banner')).toHaveText(REVOKED_BANNER);
});
