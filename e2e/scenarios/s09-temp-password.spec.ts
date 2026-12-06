// S-09 임시 비밀번호 DA — 변경 전 결재 잠김 → 바꾸면 열림(T-P1-13, 역할 시나리오 QA)
// 기대 근거: R-05(바꾸기 전에는 결재 · 신청을 못 한다) · 목업 login.html(변경 폼 · revoked) · BH-login-028 · 035 · 010, 설계 §13.6 변경 전용 세션,
// 권한표 APPROVAL_PERMS(appr.da · appr.biz · appr.final · admin.confirm · cand.decide · dict.publish — 임시 비밀번호면 거부).
// 배정 단계로 미룬 칸: 결재함 화면의 승인 버튼 · 결재 API(approvals — P2②). 지금은 변경 전용 세션이 막는 API(감사 로그 — DA 권한) · 화면 이동 차단으로 확인한다.
import { expect, test, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { readSeedState, resetScenarioBeforeAll, restoreSeed, seedState } from '../fixtures/scenario-db';
import { expectApiError, fillSecret, loginWith, testPassword, waitPost } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();
test.describe.configure({ mode: 'serial' });

const account = TEST_ACCOUNTS.find((a) => a.id === 'tdatmp')!;
/** 권한표의 결재 권한 중 DA가 가진 것(appr.da · cand.decide · dict.publish) */
const DA_APPROVAL = ['appr.da', 'cand.decide', 'dict.publish'];
const NEW_PW = `Qz7!${Date.now().toString(36)}k3`;

let page: Page;
/** 변경 직후 다음 화면에서 본 토스트(BH-login-035) — 흐름을 끊지 않게 마지막 시험에서 판정한다 */
let toastSeen = false;

test.beforeAll(async ({ browser, baseURL }) => {
  page = await (await browser.newContext({ baseURL })).newPage();
});
test.afterAll(async () => {
  await page?.context().close();
});

async function me() {
  const r = await page.request.get('/api/v1/auth/me');
  expect(r.status()).toBe(200);
  return (await r.json()) as { id: string; pwChangeRequired: boolean; can: string[] };
}

test('[S-09][BH-login-028] tdatmp 로그인 → 비밀번호 변경 화면', async () => {
  expect(account.pwTemp).toBe(true);
  const res = await loginWith(page, account.id, testPassword());
  expect(res.status()).toBe(200);
  expect((await res.json()).pwChangeRequired).toBe(true);
  await expect(page).toHaveURL('/login');
  await expect(page.getByText('임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
});

test('[S-09][R-05] 바꾸기 전: 결재 권한 없음 · 변경 전용 세션이 API를 막는다', async () => {
  const m = await me();
  expect(m.id).toBe('tdatmp');
  expect(m.pwChangeRequired).toBe(true);
  for (const p of DA_APPROVAL) expect(m.can, `can에 ${p}가 없어야 한다`).not.toContain(p);
  // DA 권한(audit.view)이 있는 API도 변경 전용 세션이면 거부
  await expectApiError(await page.request.get('/api/v1/audit/events'), 403, 'SESSION_PASSWORD_CHANGE_REQUIRED');
});

test('[S-09][R-05] 바꾸기 전: 결재함 · 감사 로그 · 홈 주소로 가도 화면이 열리지 않고 변경 단계(로그인)로 돌아간다', async () => {
  for (const path of ['/approvals', '/audit', '/']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login(\?|$)/);
    await expect(page.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
    await expect(page.locator('#lg-t')).toHaveText('로그인');
  }
});

test('[S-09] 새 비밀번호로 바꾸면 홈으로 들어간다', async () => {
  const res = await loginWith(page, account.id, testPassword());
  expect(res.status()).toBe(200);
  await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeVisible();
  await fillSecret(page, '새 비밀번호', NEW_PW);
  await fillSecret(page, '새 비밀번호 확인', NEW_PW);
  const [changed] = await Promise.all([waitPost(page, '/api/v1/auth/password'), page.getByRole('button', { name: '비밀번호 바꾸고 계속', exact: true }).click()]);
  expect(changed.status()).toBe(200);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  toastSeen = await page
    .getByText('비밀번호를 바꿨습니다', { exact: true })
    .waitFor({ state: 'visible', timeout: 3000 })
    .then(
      () => true,
      () => false,
    );
});

test('[S-09][R-05] 바꾼 뒤: 결재 권한이 돌아오고 같은 API · 화면이 열린다', async () => {
  const m = await me();
  expect(m.pwChangeRequired).toBe(false);
  for (const p of DA_APPROVAL) expect(m.can, `can에 ${p}가 있어야 한다`).toContain(p);
  expect((await page.request.get('/api/v1/audit/events')).status()).toBe(200);
  await page.goto('/audit');
  await expect(page).toHaveURL('/audit');
  await expect(page.locator('#err')).toHaveCount(0);
  await page.goto('/approvals');
  await expect(page).toHaveURL('/approvals');
  await expect(page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '결재함', exact: true })).toHaveAttribute('aria-current', /page|true/);
});

test('[S-09][BH-_shell-049] 로그아웃하면 세션이 끝난다', async () => {
  await page.goto('/');
  await page.getByRole('button', { name: /^사용자 메뉴/ }).click();
  await page.getByRole('menuitem', { name: '로그아웃', exact: true }).click();
  await expect(page).toHaveURL('/error?code=logout');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('로그아웃되었습니다');
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
});

test('[S-09][BH-login-010] 옛 임시 비밀번호로는 로그인이 거부된다', async () => {
  const res = await loginWith(page, account.id, testPassword());
  expect(res.status()).toBe(401);
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('alert').first()).toHaveText('ID 또는 비밀번호가 맞지 않습니다. 계속 틀리면 계정이 잠길 수 있습니다');
});

test('[S-09] 새 비밀번호로 다시 로그인하면 변경 단계 없이 홈으로', async () => {
  const res = await loginWith(page, account.id, NEW_PW);
  expect(res.status()).toBe(200);
  expect((await res.json()).pwChangeRequired).toBe(false);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  const m = await me();
  expect(m.pwChangeRequired).toBe(false);
  expect((await page.request.get('/api/v1/audit/events')).status()).toBe(200);
});

// 종료 정리(TP113-03): 이 파일이 바꾼 tdatmp 비밀번호를 afterAll 과 같은 정리 함수로 되돌리고, 다음 파일이 받을 상태가 시드와 같은지 본다.
// 중간에 실패해도 afterAll(fixtures/scenario-db.ts)이 같은 정리를 한다.
test('[S-09] 종료 정리: 시드로 되돌리면 tdatmp는 다시 임시 비밀번호 · 계정 지문이 시작 때와 같다(다음 파일이 받는 상태)', async () => {
  const dirty = await readSeedState();
  expect(dirty.accounts.tdatmp.pwTemp, '이 파일이 비밀번호를 바꿔 임시 상태가 풀렸다').toBe(false);
  expect(dirty.fingerprint).not.toBe(seedState().fingerprint);
  const clean = await restoreSeed();
  expect(clean.fingerprint).toBe(seedState().fingerprint);
  expect(clean.accounts.tdatmp).toEqual({ id: 'tdatmp', status: 'active', pwTemp: true, roles: ['da'] });
  // 시드 임시 비밀번호로 다시 로그인하면 변경 단계 — 새 비밀번호는 거부
  const back = await loginWith(page, account.id, testPassword());
  expect(back.status()).toBe(200);
  expect((await back.json()).pwChangeRequired).toBe(true);
  expect((await loginWith(page, account.id, NEW_PW)).status()).toBe(401);
});

test('[S-09][BH-login-035] 변경 성공 뒤 다음 화면에 토스트 ‘비밀번호를 바꿨습니다’(목업 login.html 106줄 flash)', () => {
  expect(toastSeen, '변경 직후 홈 화면에서 토스트를 3초 안에 보지 못했다').toBe(true);
});
