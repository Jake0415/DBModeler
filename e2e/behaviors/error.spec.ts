// T-P1-22 — 오류 · 안내 화면(SC-57) 동작 E2E. 기대는 목업 docs/ux/mockups/error.html(26 ~ 58줄) + app.js(PRODUCT 26줄 · 셸 없는 화면 3510줄 · 로그아웃 3676줄)
// 과 docs/impl/trace/behaviors/error.json 문장. 앱 주소는 목업 파일 → 앱 경로(home.html → / · mypage.html → /mypage · login.html → /login · error.html → /error).
// 세션이 필요한 시험은 실제 로그인으로 만든 storageState(시험 계정 tview — 역할 없음 = ‘조회만’)를 쓴다. 로그아웃 시험만 따로 로그인한다(세션을 끝내므로).
import { mkdirSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { dirname, resolve } from 'node:path';
import { expect, type Browser, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const tview = TEST_ACCOUNTS.find(({ id }) => id === 'tview')!;
const tmulti = TEST_ACCOUNTS.find(({ id }) => id === 'tmulti')!;
const viewState = resolve(__dirname, '../../test-results/.auth/behaviors-error-tview.json');

let viewReady: Promise<void> | null = null;
async function loginView(browser: Browser, baseURL: string | undefined): Promise<void> {
  // account-auth 의 login 과 같은 화면 로그인 — 작업자마다 한 번만 하고 상태를 파일로 남긴다
  const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!password) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await page.goto('/login');
  await page.getByLabel('ID', { exact: true }).fill(tview.id);
  await page.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, password);
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST'),
    page.getByRole('button', { name: '로그인', exact: true }).click(),
  ]);
  expect(res.status()).toBe(200);
  mkdirSync(dirname(viewState), { recursive: true });
  await ctx.storageState({ path: viewState });
  await ctx.close();
}

const err = (page: Page) => page.locator('#err');
const shell = (page: Page) => page.locator('header.topbar');
const pathOf = (page: Page) => {
  const u = new URL(page.url());
  return u.pathname + u.search + u.hash;
};

/** 목업 P 표(35 ~ 44줄) — 상태별 코드 줄 · 제목 · 버튼, 셸 여부(app.js 3510줄: logout · expired 만 셸 없이) */
const STATES = [
  { url: '/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95', head: '403 · 권한 없음', title: '이 화면을 볼 권한이 없습니다', buttons: ['역할 변경 요청', '홈으로'], shell: true },
  { url: '/error?code=404', head: '404 · 찾을 수 없음', title: '찾는 화면이나 문서가 없습니다', buttons: ['홈으로', '검색으로 찾기', '이전 화면'], shell: true },
  { url: '/error?code=500', head: '500 · 일시적인 오류', title: '요청을 처리하지 못했습니다', buttons: ['다시 시도'], shell: true },
  { url: '/error?code=maint', head: '점검 중', title: '서비스 점검 중입니다', buttons: ['다시 시도'], shell: true },
  { url: '/error?code=logout', head: '로그아웃', title: '로그아웃되었습니다', buttons: ['다시 로그인'], shell: false },
  { url: '/error?code=expired&from=%2Fmodel%3Farea%3Drq', head: '세션 만료', title: '30분 동안 입력이 없어 세션이 만료됐습니다', buttons: ['다시 로그인하고 이어서 작업'], shell: false },
] as const;

async function actNames(page: Page): Promise<string[]> {
  const names = await err(page).locator('.acts').locator('a, button').allInnerTexts();
  return names.map((s) => s.trim());
}

test.describe('세션 있음(tview)', () => {
  test.use({
    storageState: async ({ browser, baseURL }, use) => {
      viewReady ??= loginView(browser, baseURL);
      await viewReady;
      await use(viewState);
    },
  });

  test('[SC-57] 오류 화면 6종 — 셸(로그아웃 · 세션 만료만 셸 없이) · 코드 줄 · 제목 · 버튼이 목업대로', async ({ page }) => {
    for (const s of STATES) {
      await page.goto(s.url);
      await expect(err(page).locator('.code'), s.url).toHaveText(s.head);
      await expect(err(page).getByRole('heading', { level: 1 }), s.url).toHaveText(s.title);
      expect(await actNames(page), s.url).toEqual([...s.buttons]);
      if (s.shell) await expect(shell(page), `${s.url} 셸`).toBeVisible();
      else await expect(shell(page), `${s.url} 셸 없음`).toHaveCount(0);
    }
  });

  test('[BH-error-001] 어떤 코드로든 — 코드 줄 · 제목 · 설명 · 버튼 · 하단 ‘NeoDB {버전} · build {빌드} · {환경}’, 브라우저 제목 ‘{코드 줄} · NeoDB’', async ({ page }) => {
    for (const s of [STATES[0], STATES[1]]) {
      await page.goto(s.url);
      await expect(err(page).locator('.code')).toHaveText(s.head);
      await expect(err(page).getByRole('heading', { level: 1 })).toHaveText(s.title);
      await expect(err(page).locator('p')).not.toBeEmpty();
      expect((await actNames(page)).length).toBeGreaterThan(0);
      await expect(page).toHaveTitle(`${s.head} · NeoDB`);
      // 목업 49줄: <div class="foot">${PRODUCT.name} ${PRODUCT.version} · build ${PRODUCT.build} · ${PRODUCT.env}</div>
      await expect(err(page).locator('.foot'), '하단 판 정보 줄').toHaveText(/^NeoDB \S+ · build \S+ · \S+$/);
    }
  });

  test('[BH-error-003] 403 [역할 변경 요청] → /mypage?req={역할}&what={화면}#profile, 툴팁 ‘Admin에게 {역할} 역할을 요청합니다’', async ({ page }) => {
    await page.goto('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95');
    await expect(err(page).locator('p')).toHaveText('설정은 Admin 역할이 필요합니다. 지금 역할: 조회만.');
    const req = err(page).getByRole('link', { name: '역할 변경 요청', exact: true });
    await expect(req).toHaveAttribute('title', 'Admin에게 Admin 역할을 요청합니다');
    await req.click();
    await expect(page).toHaveURL((u) => u.pathname === '/mypage' && u.hash === '#profile' && u.searchParams.get('req') === 'Admin' && u.searchParams.get('what') === '설정');
  });

  test('[BH-error-004] 403 [홈으로] → 홈', async ({ page }) => {
    await page.goto('/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95');
    await err(page).getByRole('link', { name: '홈으로', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/' && !u.search);
  });

  test('[BH-error-006] 404 · 모르는 code · code 없음 → 404 문구, what은 앞에 굵게 ‘{what}은/는’ — 글자로만', async ({ page }) => {
    const plain = '삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다. 검색으로 찾거나 홈에서 다시 시작하세요.';
    for (const url of ['/error?code=404', '/error?code=zzz', '/error']) {
      await page.goto(url);
      await expect(err(page).locator('.code'), url).toHaveText('404 · 찾을 수 없음');
      await expect(err(page).getByRole('heading', { level: 1 }), url).toHaveText('찾는 화면이나 문서가 없습니다');
      await expect(err(page).locator('p'), url).toHaveText(plain);
    }
    await page.goto('/error?code=404&what=REQ-2026-9999');
    await expect(err(page).locator('p')).toHaveText(`REQ-2026-9999는 ${plain}`);
    await expect(err(page).locator('p b')).toHaveText('REQ-2026-9999');
    await page.goto(`/error?code=404&what=${encodeURIComponent('<i id="x">사전</i>')}`);
    await expect(err(page).locator('p b')).toHaveText('<i id="x">사전</i>');
    await expect(err(page).locator('p')).toContainText('</i>는 삭제됐거나');
    await expect(page.locator('#x')).toHaveCount(0);
  });

  test('[BH-error-007] 404 주 버튼 [홈으로] → 홈', async ({ page }) => {
    await page.goto('/error?code=404');
    const home = err(page).locator('.acts .btn.primary');
    await expect(home).toHaveText('홈으로');
    await home.click();
    await expect(page).toHaveURL((u) => u.pathname === '/' && !u.search);
  });

  // 전체 검색 창(BH-_shell-019 ~ 026)은 assign.json 의 _shell 기본값으로 P3(T-P1-07 · P3:알림)에 배정 — P1 앱에는 없다
  // (TopBar.tsx #gsearch 단추에 처리기 없음, ErrorPage.tsx [검색으로 찾기] = nav('/')). 그래서 시험을 두 상태로 나눈다.
  const GSEARCH_FIXME = 'P3 — 전체 검색 창 미구현(BH-_shell-019 ~ 026, assign.json _shell → P3 · T-P1-07 · P3:알림). 배정되면 fixme 를 풀고 [BH-error-008] 태그를 옮긴다';

  test('[BH-error-008] 404 [검색으로 찾기] — 전체 검색을 쓸 수 없는 상태(P1) → 홈으로', async ({ page }) => {
    // 목업 error.html 56줄: window.gsearchOpen 이 없으면 home.html. 쓸 수 없음을 먼저 결정적으로 확인한 뒤 버튼을 누른다.
    await page.goto('/error?code=404&what=REQ-2026-9999');
    await expect(err(page).locator('.code')).toHaveText('404 · 찾을 수 없음');
    const gs = page.getByRole('dialog', { name: '전체 검색' });
    const entry = page.locator('#gsearch');
    await expect(entry).toBeVisible();
    // 진입점 두 곳(셸 단추 · Ctrl+K)을 모두 써 본 뒤, 화면이 두 번 그려질 때까지 기다려 창이 없음을 단언
    await entry.click();
    await page.keyboard.press('Control+K');
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(entry).not.toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.searchParams.get('code') === '404');
    // 쓸 수 없는 상태 → [검색으로 찾기] = 홈(검색 창 없이)
    await err(page).getByRole('button', { name: '검색으로 찾기', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/' && !u.search);
    await expect(gs).toHaveCount(0);
  });

  test('[BH-_shell-019] 404 [검색으로 찾기] — 전체 검색을 쓸 수 있는 상태 → 창(what 미리 채움 · 결과 바로 보임), 홈으로 가지 않음', async ({ page }) => {
    test.fixme(true, GSEARCH_FIXME);
    await page.goto('/error?code=404&what=REQ-2026-9999');
    await expect(err(page).locator('.code')).toHaveText('404 · 찾을 수 없음');
    const gs = page.getByRole('dialog', { name: '전체 검색' });
    await err(page).getByRole('button', { name: '검색으로 찾기', exact: true }).click();
    await expect(gs).toBeVisible();
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.searchParams.get('code') === '404');
    await expect(gs.getByRole('textbox', { name: '검색어' }).or(gs.getByRole('searchbox', { name: '검색어' }))).toHaveValue('REQ-2026-9999');
    const list = gs.locator('#gs-list');
    await expect(list).not.toBeEmpty();
    await expect(list).not.toContainText('검색어를 입력하세요');
    await expect(list.locator('[role="option"], a, .gs-item').or(list.getByText(/결과가 없|검색 결과 없음|찾지 못/)).first()).toBeVisible();
  });

  test('[BH-error-009] 404 [이전 화면] → 브라우저 뒤로 가기', async ({ page }) => {
    // 직전 주소를 다른 오류 화면(500)으로 두어 고정 경로 이동과 구별하고, 앞으로 가기로 원래 404 항목이 history 에 남았는지(= 뒤로 가기) 확인
    await page.goto('/error?code=500');
    await expect(err(page).locator('.code')).toHaveText('500 · 일시적인 오류');
    await page.goto('/error?code=404&what=PREV-9');
    await expect(err(page).locator('.code')).toHaveText('404 · 찾을 수 없음');
    await err(page).getByRole('button', { name: '이전 화면', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.search === '?code=500');
    await expect(err(page).locator('.code')).toHaveText('500 · 일시적인 오류');
    await page.goForward();
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.searchParams.get('code') === '404' && u.searchParams.get('what') === 'PREV-9');
    await expect(err(page).locator('.code')).toHaveText('404 · 찾을 수 없음');
  });

  test('[BH-error-011] 500 이전 화면을 알 수 없음 → ‘[다시 시도]는 홈으로 돌아갑니다.’, [다시 시도] = 홈, [홈으로] 없음', async ({ page }) => {
    await page.goto('/error?code=500');
    await expect(err(page).locator('p')).toContainText('잠시 후 다시 시도하세요. [다시 시도]는 홈으로 돌아갑니다. 저장하지 않은 입력은 남아 있지 않을 수 있으니 돌아가서 확인하세요.');
    await expect(err(page).getByRole('link', { name: '홈으로' })).toHaveCount(0);
    await err(page).getByRole('link', { name: '다시 시도', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/' && !u.search);
  });

  test('[BH-error-014] 점검(?code=maint) — 점검 페이지와 같은 문구 · [다시 시도]', async ({ page }) => {
    await page.goto('/error?code=maint');
    await expect(err(page).locator('.code')).toHaveText('점검 중');
    await expect(err(page).getByRole('heading', { level: 1 })).toHaveText('서비스 점검 중입니다');
    await expect(err(page).locator('p')).toHaveText(
      '지금은 NeoDB에 연결할 수 없습니다. 점검이 끝나면 다시 쓸 수 있습니다. 작성 중이던 ERD는 마지막으로 저장된 상태까지 보관되어 있습니다. 예정 종료 시각은 공지를 확인하세요.',
    );
    expect(await actNames(page)).toEqual(['다시 시도']);
  });

  test('[BH-error-015] 점검 [다시 시도] → 같은 주소를 새로 읽음', async ({ page }) => {
    await page.goto('/error?code=maint');
    await expect(err(page).locator('.code')).toHaveText('점검 중');
    await page.evaluate(() => ((window as unknown as { __mark?: number }).__mark = 1));
    await Promise.all([page.waitForEvent('load'), err(page).getByRole('button', { name: '다시 시도' }).click()]);
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBeUndefined();
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.searchParams.get('code') === 'maint');
    await expect(err(page).locator('.code')).toHaveText('점검 중');
  });

  test('[BH-error-016] 점검이 끝나도 자동 재연결을 약속 · 시도하지 않음 — [다시 시도]로만 새로 읽어 확인', async ({ page }) => {
    await page.goto('/error?code=maint');
    await expect(err(page).locator('.code')).toHaveText('점검 중');
    await expect(err(page)).not.toContainText(/자동|곧 연결|다시 연결합니다/);
    await page.evaluate(() => ((window as unknown as { __mark?: number }).__mark = 1));
    const after: string[] = [];
    page.on('request', (r) => after.push(r.url()));
    // 점검 페이지(maintenance.html)처럼 저절로 새로 읽거나 서버를 다시 부르지 않는다
    await page.waitForTimeout(4_000);
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark), '스스로 새로 읽지 않음').toBe(1);
    expect(after.filter((u) => new URL(u).pathname.startsWith('/api/')), '재연결 시도 요청 없음').toEqual([]);
    await Promise.all([page.waitForEvent('load'), err(page).getByRole('button', { name: '다시 시도' }).click()]);
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBeUndefined();
  });

  test('[BH-error-019] 세션 만료(?code=expired&from=) — 세션이 있어도 셸 없이 만료 문구', async ({ page }) => {
    await page.goto('/error?code=expired&from=%2Fmodel%3Farea%3Drq');
    await expect(shell(page)).toHaveCount(0);
    await expect(err(page).locator('.code')).toHaveText('세션 만료');
    await expect(err(page).getByRole('heading', { level: 1 })).toHaveText('30분 동안 입력이 없어 세션이 만료됐습니다');
    await expect(err(page).locator('p')).toHaveText('편집 중이던 내용은 이 브라우저에 보관했습니다. 다시 로그인하면 원래 화면으로 돌아가 이어서 작업합니다.');
  });
});

test.describe('세션 없음', () => {
  test('[BH-error-020] 세션 만료 [다시 로그인하고 이어서 작업] → /login?expired=1&from={원래 화면, 없으면 홈}', async ({ page }) => {
    await page.goto('/error?code=expired&from=%2Fmodel%3Farea%3Drq');
    await err(page).getByRole('link', { name: '다시 로그인하고 이어서 작업' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/login' && u.searchParams.get('expired') === '1' && u.searchParams.get('from') === '/model?area=rq');
    await page.goto('/error?code=expired');
    await err(page).getByRole('link', { name: '다시 로그인하고 이어서 작업' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/login' && u.searchParams.get('expired') === '1' && u.searchParams.get('from') === '/');
  });

  test('[BH-error-017][BH-error-018] 사용자 메뉴 ‘로그아웃’ → 셸 없는 로그아웃 안내 · [다시 로그인] = /login, 세션이 끝남(API 401 · 화면은 로그인으로)', async ({ accountAuth, page, browser, baseURL }) => {
    expect((await accountAuth.login(tmulti)).status()).toBe(200);
    await expect(shell(page)).toBeVisible();
    expect((await page.request.get('/api/v1/auth/me')).status()).toBe(200);
    // 로그아웃 전 자격 증명(쿠키)을 별도 컨텍스트에 보존 — 브라우저가 쿠키만 지워도 통과하는 거짓 통과를 막는다
    const saved = await page.context().storageState();
    const other = await browser.newContext({ baseURL, storageState: saved });
    try {
      expect((await other.request.get('/api/v1/auth/me')).status(), '보존한 자격 증명은 로그아웃 전에는 유효').toBe(200);
    await page.getByRole('button', { name: /^사용자 메뉴/ }).click();
    await page.getByRole('menuitem', { name: '로그아웃', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/error' && u.searchParams.get('code') === 'logout');
    await expect(shell(page)).toHaveCount(0);
    await expect(err(page).locator('.code')).toHaveText('로그아웃');
    await expect(err(page).getByRole('heading', { level: 1 })).toHaveText('로그아웃되었습니다');
    await expect(err(page).locator('p')).toHaveText('공동 편집 중이던 업무 영역의 접속자 목록에서도 빠졌습니다.');
      // BH-error-018 — 서버 세션이 끝났다: 같은 컨텍스트 + 로그아웃 전 쿠키를 그대로 보낸 별도 컨텍스트 모두 거부
      expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
      expect((await other.request.get('/api/v1/auth/me')).status(), '로그아웃 전 자격 증명으로 재요청해도 거부').toBe(401);
    } finally {
      await other.close();
    }
    await err(page).getByRole('link', { name: '다시 로그인', exact: true }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/login');
    await page.goto('/');
    await expect(page).toHaveURL((u) => u.pathname === '/login');
  });
});
