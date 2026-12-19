// T-P4-203b(F-1441 · F-1442) — 마이페이지 ① 프로필 연락처 · 표시 이름 검사 · 저장, ② 보안 접속 중인 세션 · 로그아웃 · 최근 로그인 E2E.
// 기대 근거(목업 = 사양): docs/ux/mockups/mypage.html 41 ~ 43 · 87 ~ 92 · 147 · 171 ~ 186줄 + docs/impl/trace/behaviors/mypage.json 행 문장.
// 서버 = iamGetMyProfile · iamSetMyProfile · iamCheckMyMail · iamGetMySessions · iamEndMySession · iamGetMyLogins.
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, pageAs } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });
resetScenarioBeforeAll();

const UA_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const ctxs: APIRequestContext[] = [];
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function as(browser: Browser, baseURL: string, id: string, url = '/mypage'): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  await p.goto(url);
  await p.waitForLoadState('networkidle');
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});
const toast = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text }).first();

/* ───────────── 프로필 · 연락처 · 표시 이름 ───────────── */

test('[BH-mypage-003][BH-mypage-004] 회사명(서버 값) · 전화번호는 숫자만 + 하이픈(02는 지역번호 2자리)', async ({ browser, baseURL }) => {
  const c = await api(baseURL!, 'tmodin');
  const acct = (await (await c.get('/api/v1/me/account')).json()) as { company: string };
  const p = await as(browser, baseURL!, 'tmodin');
  await expect(p.getByLabel('회사명', { exact: true })).toHaveValue(acct.company);
  await expect(p.getByLabel('회사명', { exact: true })).toHaveAttribute('readonly', '');
  const phone = p.getByLabel('전화번호', { exact: true });
  await phone.fill('');
  await phone.pressSequentially('0101234567899');
  await expect(phone).toHaveValue('010-1234-5678');
  await phone.fill('');
  await phone.pressSequentially('021234567');
  await expect(phone).toHaveValue('02-123-4567');
  await p.locator('#sb-revert').click();
});

test('[BH-mypage-005][BH-mypage-006][BH-mypage-008][BH-mypage-009] 형식 오류 · 빈 표시 이름 — 칸 아래 문구 · aria-invalid, 고치면 바로 사라짐', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin');
  const disp = p.getByLabel('표시 이름', { exact: true });
  const phone = p.getByLabel('전화번호', { exact: true });
  const mail = p.getByLabel('이메일', { exact: true });
  await disp.fill('   ');
  await phone.fill('010-99');
  await mail.fill('not-mail');
  await p.locator('#sb-save').click();
  await expect(toast(p, '저장하지 않았습니다 — 프로필의 오류 3건을 고쳐 주세요')).toBeVisible();
  await expect(p.locator('#p-disp-e')).toHaveText('표시 이름을 입력하세요');
  await expect(p.locator('#p-phone-e')).toHaveText('전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)');
  await expect(p.locator('#p-mail-e')).toHaveText('이메일 형식이 맞지 않습니다');
  for (const el of [disp, phone, mail]) await expect(el).toHaveAttribute('aria-invalid', 'true');
  await expect(disp).toBeFocused();
  // 009 — 고치는 즉시 다시 검사
  await phone.fill('01012345678');
  await expect(p.locator('#p-phone-e')).toHaveText('');
  await expect(phone).not.toHaveAttribute('aria-invalid', /.*/);
  await disp.fill('내부 모델러');
  await expect(p.locator('#p-disp-e')).toHaveText('');
  await expect(p.locator('#p-mail-e')).toHaveText('이메일 형식이 맞지 않습니다');
  await p.locator('#sb-revert').click();
  await expect(toast(p, '마지막 저장값으로 되돌렸습니다')).toBeVisible();
  await expect(p.locator('#p-mail-e')).toHaveText('');
});

test('[BH-mypage-007] 다른 사용자가 쓰는 이메일(대소문자 무시) — ‘다른 사용자가 쓰는 이메일입니다’ · 저장하지 않음', async ({ browser, baseURL }) => {
  const c = await api(baseURL!, 'tmodin');
  const other = (await (await (await api(baseURL!, 'tda')).get('/api/v1/me/profile')).json()) as { mail: string };
  const before = await (await c.get('/api/v1/me/profile')).json();
  const p = await as(browser, baseURL!, 'tmodin');
  const mail = p.getByLabel('이메일', { exact: true });
  await mail.fill(other.mail.toUpperCase());
  await p.locator('#sb-save').click();
  await expect(p.locator('#p-mail-e')).toHaveText('다른 사용자가 쓰는 이메일입니다');
  await expect(toast(p, '저장하지 않았습니다 — 프로필의 오류 1건을 고쳐 주세요')).toBeVisible();
  await expect(mail).toBeFocused();
  expect(await (await c.get('/api/v1/me/profile')).json()).toEqual(before);
  await p.locator('#sb-revert').click();
});

/* ───────────── 보안 · 접속 기록 ───────────── */

test('[BH-mypage-048][BH-mypage-049] 접속 중인 세션 — 이 기기 배지(로그아웃 없음) · 다른 기기 [로그아웃] → 행 사라짐 · 토스트 · 그 기기 다음 요청 401', async ({ browser, baseURL }) => {
  // 다른 기기(Edge)에서 로그인한 세션 하나
  const edge = await request.newContext({ baseURL: baseURL!, userAgent: UA_EDGE, extraHTTPHeaders: { origin: baseURL! } });
  ctxs.push(edge);
  const li = await edge.post('/api/v1/auth/login', { data: { id: 'tmodin', password: testPassword() } });
  expect(li.status(), await li.text()).toBe(200);
  expect((await edge.get('/api/v1/me/account')).status()).toBe(200);

  const p = await as(browser, baseURL!, 'tmodin', '/mypage#security');
  const t = p.getByRole('table', { name: '접속 중인 세션' });
  await expect(t.getByRole('columnheader')).toHaveText(['기기 · 브라우저', 'IP', '마지막 활동', '']);
  const mine = t.getByRole('row').filter({ has: p.getByText('이 기기', { exact: true }) });
  await expect(mine).toHaveCount(1);
  await expect(mine.locator('.badge')).toHaveClass(/b-success/);
  await expect(mine.getByRole('button')).toHaveCount(0);
  await expect(mine.locator('td').nth(2)).toHaveText('방금');
  const other = t.getByRole('row').filter({ hasText: 'Windows · Edge' });
  await expect(other).toHaveCount(1);
  await expect(other.locator('td').nth(2)).toHaveText(/^\d\d\/\d\d \d\d:\d\d$/);
  await expect(p.getByText('[로그아웃]을 누르면 그 기기의 세션이 바로 끝납니다.')).toBeVisible();
  // 049
  await other.getByRole('button', { name: 'Windows · Edge 세션 로그아웃 — 바로 적용' }).click();
  await expect(toast(p, 'Windows · Edge 세션을 로그아웃했습니다 — 그 기기는 다시 로그인해야 합니다')).toBeVisible();
  await expect(t.getByRole('row').filter({ hasText: 'Windows · Edge' })).toHaveCount(0);
  expect((await edge.get('/api/v1/me/account')).status()).toBe(401);
  // 이 기기는 그대로
  await p.reload();
  await expect(p.getByRole('table', { name: '접속 중인 세션' }).getByText('이 기기', { exact: true })).toBeVisible();
});

test('[BH-mypage-050] 최근 로그인 — 일시 · IP · 결과(성공 · 실패) 최신 순', async ({ browser, baseURL }) => {
  const bad = await request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
  ctxs.push(bad);
  expect((await bad.post('/api/v1/auth/login', { data: { id: 'tview', password: 'wrong-Password-1!' } })).status()).toBe(401);
  const p = await as(browser, baseURL!, 'tview', '/mypage#security');
  const box = p.getByTestId('sec-logins');
  const lines = box.locator('div');
  await expect(lines.first()).toHaveText(/^\d\d\/\d\d \d\d:\d\d · \S+ · 성공$/);
  await expect(lines.nth(1)).toHaveText(/^\d\d\/\d\d \d\d:\d\d · \S+ · 실패$/);
  expect(await lines.count()).toBeLessThanOrEqual(5);
});
