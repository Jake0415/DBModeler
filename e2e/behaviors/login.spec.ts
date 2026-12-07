// 로그인 화면 동작 E2E(T-P1-21 — P1 끝 관문 G6 trace:check ‘단위 테스트만 · 테스트 없음’ 행 보강)
// 기대: docs/impl/trace/behaviors/login.json 문장 + 목업 docs/ux/mockups/login.html. 실제 브라우저 · 실제 API(이 worktree 포트 · DB).
// - 계정 상태를 바꾸는 시험(잠금 · 실패 횟수 · 임시 비밀번호 기한 · 사용 중지)이 있어 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다
//   (resetScenarioBeforeAll — 초기화 잠금을 쥔 채, 끝에 지문 비교). 시간이 지나야 하는 조건(잠금 시간 · 임시 비밀번호 24시간 · 90일)은
//   DB의 시각 칸만 과거로 옮겨 만든다 — 판정 · 화면은 실제 API · 화면 그대로.
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip 없음). D-027로 뒤 단계에 옮긴 행(BH-login-004 · 029)은 test.fixme(이유 = 단계 · 묶음 · D-027),
//   BH-login-019 020 023 ~ 027(P4) · 038(P2 T-P2-205)은 시험을 만들지 않는다. BH-login-018(편집 보관)은 모델 편집 화면이 없어 fixme(배정 재검토).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import pg from 'pg';
import { test } from '../fixtures/account-auth';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

// 로그인 요청 본문(비밀번호)을 첨부에 남기지 않는다(e2e/auth/accounts.spec.ts 와 같다)
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

resetScenarioBeforeAll();

const PASSWORD = (() => {
  const v = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!v) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  return v;
})();
const WRONG = 'Wrong#pass9x';
const NEW_PW = 'Neo#db2026kq';

const LOGIN_API = '/api/v1/auth/login';
const REVOKED = '계정 상태나 비밀번호가 바뀌어 로그아웃됐습니다. 다시 로그인하세요.';
const SSO_FAIL = 'SSO 인증에 실패했습니다. 다시 시도하거나 기관 IT 지원(내선 1234)에 문의하세요.';
const expiredText = (name: string) =>
  `세션이 만료됐습니다. 편집 중이던 내용은 이 브라우저에 보관돼 있고, 로그인하면 ${name} 화면으로 돌아가 이어서 작업합니다.`;

async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}

/** 값을 키보드 입력 대신 넣는다 — 비밀번호가 단계 이름에 남지 않게(fixtures/account-auth 와 같은 방식) */
async function setValue(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function openLogin(page: Page, path = '/login') {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1, name: '로그인' })).toBeVisible();
}

/** ID · 비밀번호를 넣고 [로그인] — 로그인 API 응답을 돌려준다 */
async function submitLogin(page: Page, id: string, pw: string) {
  await setValue(page, 'ID', id);
  await setValue(page, '비밀번호', pw);
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === LOGIN_API && r.request().method() === 'POST'),
    page.getByRole('button', { name: '로그인', exact: true }).click(),
  ]);
  return res;
}

/** 화면 밖(관리자 세션) API — 계정 상태 확인 · 바꾸기용. 웹 서버 프록시를 거친다 */
async function adminApi(browser: Browser, baseURL: string | undefined): Promise<APIRequestContext> {
  const ctx = await browser.newContext({ baseURL });
  const res = await ctx.request.post(LOGIN_API, { data: { id: 'tadm', password: PASSWORD } });
  expect(res.status(), '관리자(tadm) 로그인').toBe(200);
  return ctx.request;
}

type UserItem = { id: string; status: string; fails: number; lockUntil: string | null; lastLogin: string | null };
async function userOf(api: APIRequestContext, id: string): Promise<UserItem> {
  const res = await api.get(`/api/v1/users/${id}`);
  expect(res.status(), `GET /users/${id}`).toBe(200);
  return (await res.json()) as UserItem;
}

/** API로 틀린 비밀번호를 n번 보낸다(화면과 같은 로그인 API) */
async function failLogins(api: APIRequestContext, id: string, n: number) {
  for (let i = 0; i < n; i++) {
    const r = await api.post(LOGIN_API, { data: { id, password: WRONG } });
    expect(r.status()).toBe(401);
  }
}

test.describe('로그인 화면 — 처음 · 안내', () => {
  test('[SC-56][BH-login-001] 셸 없이 로고 · NeoDB · 한국데이터진흥원 · 제목 · 안내 · ID · 비밀번호 칸 · [로그인], ID 칸에 포커스', async ({ page }) => {
    await openLogin(page);
    const card = page.getByRole('main', { name: '로그인' });
    await expect(card.getByText('NeoDB', { exact: true })).toBeVisible();
    await expect(card.getByText('한국데이터진흥원', { exact: true })).toBeVisible();
    await expect(card.getByText('ID와 비밀번호를 입력하세요.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
    await expect(page.getByLabel('비밀번호', { exact: true })).toHaveAttribute('type', 'password');
    await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
    await expect(page.getByLabel('ID', { exact: true })).toBeFocused();
    // 셸 없음 — 사용자 메뉴 · 메뉴 탐색이 없다
    await expect(page.getByRole('button', { name: /사용자 메뉴/ })).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
  });

  test('[BH-login-002] 화면 하단에 ‘{제품} {버전} · build {빌드} · {환경}’ 판 정보', async ({ page }) => {
    await openLogin(page);
    await expect(page.getByText(/^NeoDB \S+ · build \S+ · \S+$/)).toBeVisible();
  });

  test('[BH-login-003] 자체 로그인 도움말 — 기본 5번 · 10분 잠금 안내', async ({ page }) => {
    await openLogin(page);
    await expect(
      page.getByText('비밀번호를 5번 틀리면 10분 동안 잠깁니다. 비밀번호를 잊었으면 관리자에게 초기화를 요청하세요(내선 1234).', { exact: true }),
    ).toBeVisible();
  });

  test('[BH-login-021] 자체 로그인만(기본 인증 모드) — SSO 버튼 · ‘또는’ 구분선 · 비상 로그인 버튼이 없다', async ({ page }) => {
    await openLogin(page);
    await expect(page.getByRole('button', { name: /SSO/ })).toHaveCount(0);
    await expect(page.getByText('또는', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /비상 로그인/ })).toHaveCount(0);
  });
});

test.describe('로그인 화면 — 안내 띠(배너)', () => {
  const banners = (page: Page) => page.locator('#lg-banner .banner');

  test('[BH-login-004] ?fail=1 — 빨간 배너 SSO 실패 문구 + 오류 ID', async ({ page }) => {
    test.fixme(true, 'P4:SSO · 메일 · 기한 만료 — D-027');
    await openLogin(page, '/login?fail=1');
    await expect(banners(page)).toHaveCount(1);
    await expect(banners(page)).toHaveClass(/\bdanger\b/);
    await expect(banners(page)).toContainText(SSO_FAIL);
    await expect(banners(page)).toContainText(/오류 ID E-\d{8}-[A-Z0-9]+/);
  });

  test('[BH-login-005] ?expired=1 — 세션 만료 안내, 화면 이름은 from 화면 · 없으면 ‘홈’ · 마크업은 글자로만', async ({ page }) => {
    await openLogin(page, `/login?from=${encodeURIComponent('/model?area=rq')}&expired=1`);
    await expect(banners(page)).toHaveCount(1);
    await expect(banners(page)).toHaveClass(/\binfo\b/);
    await expect(banners(page)).toHaveText(expiredText('모델'));

    await openLogin(page, '/login?expired=1');
    await expect(banners(page)).toHaveText(expiredText('홈'));

    await openLogin(page, `/login?from=${encodeURIComponent('/<img src=x onerror=alert(1)>')}&expired=1`);
    await expect(page.locator('#lg-banner img')).toHaveCount(0);
    await expect(banners(page)).toHaveText(expiredText('홈'));
  });

  test('[BH-login-039] fail · expired 가 함께 있으면 SSO 실패 배너만', async ({ page }) => {
    await openLogin(page, `/login?fail=1&expired=1&from=${encodeURIComponent('/model?area=rq')}`);
    await expect(banners(page)).toHaveCount(1);
    await expect(banners(page)).toContainText(SSO_FAIL);
    await expect(page.getByText(/세션이 만료됐습니다/)).toHaveCount(0);
  });

  test('[BH-login-037] revoked 가 fail · expired 와 함께 있으면 회수 배너 하나만', async ({ page }) => {
    await openLogin(page, '/login?revoked=1&fail=1&expired=1');
    await expect(banners(page)).toHaveCount(1);
    await expect(banners(page)).toHaveText(REVOKED);
    await expect(page.getByText(/SSO 인증에 실패/)).toHaveCount(0);
    await expect(page.getByText(/세션이 만료됐습니다/)).toHaveCount(0);
  });
});

test.describe('로그인 — 입력 검사', () => {
  test('[BH-login-008] ID를 비우고 [로그인] — ‘ID를 입력하세요’, ID 칸 aria-invalid · 포커스, 요청 없음', async ({ page }) => {
    await openLogin(page);
    let sent = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === LOGIN_API) sent++;
    });
    await setValue(page, '비밀번호', PASSWORD);
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('ID를 입력하세요');
    const id = page.getByLabel('ID', { exact: true });
    await expect(id).toHaveAttribute('aria-invalid', 'true');
    await expect(id).toBeFocused();
    expect(sent).toBe(0);
  });

  test('[BH-login-009] 비밀번호를 비우고 [로그인] — ‘비밀번호를 입력하세요’, 비밀번호 칸 포커스', async ({ page }) => {
    await openLogin(page);
    await setValue(page, 'ID', 'tview');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('비밀번호를 입력하세요');
    await expect(page.getByLabel('비밀번호', { exact: true })).toBeFocused();
    await expect(page).toHaveURL('/login');
  });
});

test.describe('로그인 성공 · 돌아갈 주소', () => {
  test('[BH-login-040] from 없음 · 시작 화면 설정 없음 — 홈(/)으로', async ({ page }) => {
    await openLogin(page);
    const res = await submitLogin(page, 'tview', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('[BH-login-042] ?expired=1&from=<화면 · 쿼리 · 해시> 로 로그인 — 쿼리 · 해시까지 그대로 원래 화면 주소로', async ({ page }) => {
    await openLogin(page, `/login?from=${encodeURIComponent('/model?area=rq#ent-1')}&expired=1`);
    await expect(page.locator('#lg-banner .banner')).toHaveText(expiredText('모델'));
    const res = await submitLogin(page, 'tda', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page).toHaveURL('/model?area=rq#ent-1');
  });

  test('[BH-login-018] 세션 만료 뒤 로그인 — 원래 화면으로 돌아가 보관한 편집 내용을 이어서 작업', async ({ page }) => {
    // 편집 보관(목업 login.html 52줄 · 저장 규칙 S-19)은 모델 편집 화면이 있어야 만들 수 있다 — P1 /model은 자리 화면. 주소 복귀만 보는 시험은 거짓 통과(TP121-01)라 두지 않는다.
    test.fixme(true, '배정 재검토: 편집 보관(S-19)은 모델 편집 화면(P2) — 조정자 결정 대기');
    await openLogin(page, `/login?from=${encodeURIComponent('/model?area=rq')}&expired=1`);
  });

  test('[BH-login-042] 시작 화면(결재함)을 정해 둠 — 안전한 from이 먼저, 안전하지 않은 from · from 없음은 시작 화면으로', async ({ page, context }) => {
    // 마이페이지 › 환경 › 시작 화면(목업 mypage.html 101 · 220줄) → 다음 로그인부터(login.html 63줄 safe || start)
    await openLogin(page);
    expect((await submitLogin(page, 'tview', PASSWORD)).status()).toBe(200);
    await expect(page).toHaveURL('/');
    await page.goto('/mypage');
    await page.getByRole('tab', { name: '환경' }).click();
    await page.getByLabel('로그인 후 첫 화면', { exact: true }).selectOption('결재함');

    const loginFrom = async (from: string | null) => {
      await context.clearCookies();
      await openLogin(page, from === null ? '/login' : `/login?from=${encodeURIComponent(from)}&expired=1`);
      expect((await submitLogin(page, 'tview', PASSWORD)).status()).toBe(200);
    };
    await loginFrom('/model?area=rq#ent-1');
    await expect(page, '안전한 from은 시작 화면보다 먼저').toHaveURL('/model?area=rq#ent-1');
    await loginFrom('https://evil.example');
    await expect(page, '안전하지 않은 from은 무시 — 시작 화면').toHaveURL('/approvals');
    await loginFrom(null);
    await expect(page, 'from 없음 — 시작 화면').toHaveURL('/approvals');
  });

  for (const [label, from] of [
    ['외부 주소', 'https://evil.example'],
    ['프로토콜 상대 주소', '//evil.example/x'],
    ['로그인 화면 자신', '/login'],
  ] as const) {
    test(`[BH-login-007][BH-login-042] 안전하지 않은 from(${label})은 무시 — 배너는 ‘홈’, 로그인 뒤 시작 화면(/)`, async ({ page }) => {
      await openLogin(page, `/login?from=${encodeURIComponent(from)}&expired=1`);
      await expect(page.locator('#lg-banner .banner')).toHaveText(expiredText('홈'));
      const res = await submitLogin(page, 'tview', PASSWORD);
      expect(res.status()).toBe(200);
      await expect(page).toHaveURL('/');
    });
  }

  test('[BH-login-017] 자체 계정 로그인 성공 — 실패 횟수 초기화 · 마지막 접속 · 새 세션 시작 시각 기록 후 이동', async ({ page, browser, baseURL }) => {
    const admin = await adminApi(browser, baseURL);
    await failLogins(admin, 'tview', 2);
    expect((await userOf(admin, 'tview')).fails).toBe(2);

    // 직전 로그인(바로 앞 몇 초 안)을 일부러 만들어 둔다 — 이번 로그인이 기록을 새로 남겼는지 전후 값 비교로만 판정(TP121-02)
    const prev = await browser.newContext({ baseURL });
    try {
      expect((await prev.request.post(LOGIN_API, { data: { id: 'tview', password: PASSWORD } })).status(), '직전 로그인').toBe(200);
    } finally {
      await prev.close();
    }
    await failLogins(admin, 'tview', 2);
    const before = await userOf(admin, 'tview');
    expect(before.fails).toBe(2);
    expect(before.lastLogin, '직전 로그인 기록').not.toBeNull();
    const oldIds = (await sql<{ id: string }>('SELECT id FROM iam.sessions WHERE user_id = $1', ['tview'])).map((r) => r.id);

    await openLogin(page);
    const res = await submitLogin(page, 'tview', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page).toHaveURL('/');

    const u = await userOf(admin, 'tview');
    expect(u.fails).toBe(0);
    expect(u.lastLogin, '마지막 접속 시각').not.toBeNull();
    expect(Date.parse(u.lastLogin!), '마지막 접속 시각이 이번 로그인으로 갱신').toBeGreaterThan(Date.parse(before.lastLogin!));
    const fresh = await sql<{ id: string; created_at: Date }>('SELECT id, created_at FROM iam.sessions WHERE user_id = $1 AND NOT (id = ANY($2::text[]))', [
      'tview',
      oldIds,
    ]);
    expect(fresh, '새 세션(이전에 없던 세션 ID)').toHaveLength(1);
    expect(fresh[0]!.created_at.getTime(), '새 세션 시작 시각').toBeGreaterThan(Date.parse(before.lastLogin!));
  });
});

test.describe('로그인 — 잠금 · 계정 상태', () => {
  test('[BH-login-011] 같은 계정으로 5번 틀리면 10분 잠김 + 감사 로그 ‘계정 잠김’(사유 ‘비밀번호 5회 실패’)', async ({ page, browser, baseURL }) => {
    const [{ now: before }] = await sql<{ now: Date }>('SELECT now() - interval \'2 seconds\' AS now');
    await openLogin(page);
    for (let i = 0; i < 5; i++) {
      const res = await submitLogin(page, 'tda2', WRONG);
      expect(res.status()).toBe(401);
    }
    const admin = await adminApi(browser, baseURL);
    const u = await userOf(admin, 'tda2');
    expect(u.status).toBe('locked');
    expect(u.lockUntil).not.toBeNull();
    const mins = (new Date(u.lockUntil!).getTime() - Date.now()) / 60_000;
    expect(mins).toBeGreaterThan(9);
    expect(mins).toBeLessThanOrEqual(10.1);

    // 맞는 비밀번호로도 잠김 문구(남은 분)
    const ok = await submitLogin(page, 'tda2', PASSWORD);
    expect(ok.status()).toBe(401);
    await expect(page.getByRole('alert')).toHaveText(
      /^비밀번호를 여러 번 틀려 계정이 잠겼습니다\. (10|9)분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요$/,
    );

    const ev = await admin.get('/api/v1/audit/events?q=tda2&limit=50');
    expect(ev.status()).toBe(200);
    const items = ((await ev.json()) as { items: { act: string; why: string; at: string; actor: { id: string | null } }[] }).items.filter(
      (e) => e.actor.id === 'tda2' && new Date(e.at).getTime() >= before.getTime(),
    );
    expect(items.map((e) => `${e.act}|${e.why}`)).toContain('계정 잠김|비밀번호 5회 실패');
  });

  test('[BH-login-015] 비밀번호는 맞지만 잠긴 계정 — 남은 분(올림)이 든 잠김 문구', async ({ page }) => {
    await sql(`UPDATE iam.users SET status = 'locked', fails = 5, lock_until = now() + interval '6 minutes 30 seconds' WHERE id = 'tda'`);
    await openLogin(page);
    const res = await submitLogin(page, 'tda', PASSWORD);
    expect(res.status()).toBe(401);
    await expect(page.getByRole('alert')).toHaveText('비밀번호를 여러 번 틀려 계정이 잠겼습니다. 7분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요');
    await expect(page).toHaveURL('/login');
  });

  test('[BH-login-012] 잠금 시간이 지난 뒤 로그인 — 잠금이 풀리고 실패 횟수 0부터 다시 센다', async ({ page, browser, baseURL }) => {
    await sql(`UPDATE iam.users SET status = 'locked', fails = 5, lock_until = now() - interval '1 second' WHERE id = 'tmodin'`);
    await openLogin(page);
    const res = await submitLogin(page, 'tmodin', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page).toHaveURL('/');

    const admin = await adminApi(browser, baseURL);
    let u = await userOf(admin, 'tmodin');
    expect(u.status).toBe('active');
    expect(u.fails).toBe(0);
    await failLogins(admin, 'tmodin', 1);
    u = await userOf(admin, 'tmodin');
    expect(u.fails).toBe(1);
    expect(u.status).toBe('active');
  });

  test('[BH-login-014] 비밀번호는 맞지만 사용 기한이 지난 계정(texp) — 기한 날짜가 든 문구', async ({ page }) => {
    await openLogin(page);
    const res = await submitLogin(page, 'texp', PASSWORD);
    expect(res.status()).toBe(401);
    await expect(page.getByRole('alert')).toHaveText(
      /^사용 기한\(\d{4}-\d{2}-\d{2}\)이 지난 계정입니다\. 사업 담당자나 관리자에게 기한 연장을 요청하세요$/,
    );
    await expect(page).toHaveURL('/login');
  });

  test('[BH-login-016] 임시 비밀번호의 24시간 기한이 지남 — 다시 발급 요청 문구', async ({ page }) => {
    await sql(`UPDATE iam.users SET pw_temp_until = now() - interval '1 minute' WHERE id = 'tdatmp'`);
    try {
      await openLogin(page);
      const res = await submitLogin(page, 'tdatmp', PASSWORD);
      expect(res.status()).toBe(401);
      await expect(page.getByRole('alert')).toHaveText('임시 비밀번호의 사용 기한(24시간)이 지났습니다. 관리자에게 다시 발급을 요청하세요');
      await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeHidden();
    } finally {
      await sql(`UPDATE iam.users SET pw_temp_until = now() + interval '24 hours' WHERE id = 'tdatmp'`);
    }
  });

  test('[BH-login-029] 비밀번호를 바꾼 지 90일이 지남 — 변경 폼 ‘비밀번호를 바꾼 지 N일이 지났습니다…’', async ({ page }) => {
    test.fixme(true, 'P4:SSO · 메일 · 기한 만료 — D-027');
    await sql(`UPDATE iam.users SET pw_at = now() - interval '91 days' WHERE id = 'town'`);
    await openLogin(page);
    const res = await submitLogin(page, 'town', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page.getByText('비밀번호를 바꾼 지 91일이 지났습니다. 새 비밀번호를 정하세요.', { exact: true })).toBeVisible();
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeVisible();
  });
});

test.describe('임시 비밀번호 변경 폼(tdatmp)', () => {
  test.beforeEach(async () => {
    await sql(`UPDATE iam.users SET pw_temp_until = now() + interval '24 hours' WHERE id = 'tdatmp' AND pw_temp`);
  });

  async function toChange(page: Page) {
    await openLogin(page);
    const res = await submitLogin(page, 'tdatmp', PASSWORD);
    expect(res.status()).toBe(200);
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
  }

  async function submitChange(page: Page, n1: string, n2: string) {
    await setValue(page, '새 비밀번호', n1);
    await setValue(page, '새 비밀번호 확인', n2);
    await page.getByRole('button', { name: '비밀번호 바꾸고 계속', exact: true }).click();
  }

  test('[BH-login-030] 변경 폼 표시 — 규칙 안내(9자 이상 · 영문 · 숫자 · 특수문자 …)', async ({ page }) => {
    await toChange(page);
    await expect(
      page.getByText('9자 이상 · 영문 · 숫자 · 특수문자(!@#$ 등, 공백 불가) · ID 미포함 · 같은 문자 3번 연속 금지 · 이전 비밀번호와 달라야 합니다', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeHidden();
  });

  test('[BH-login-031] 규칙에 맞지 않는 새 비밀번호 — ‘비밀번호 규칙: …’, 새 비밀번호 칸 포커스', async ({ page }) => {
    await toChange(page);
    await submitChange(page, 'abc', 'abc');
    await expect(page.getByRole('alert')).toHaveText(/^비밀번호 규칙: .+/);
    await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
  });

  test('[BH-login-032] 새 비밀번호가 지금 비밀번호와 같음 — ‘이전 비밀번호와 같습니다’', async ({ page }) => {
    await toChange(page);
    await submitChange(page, PASSWORD, PASSWORD);
    await expect(page.getByRole('alert')).toHaveText('이전 비밀번호와 같습니다');
  });

  test('[BH-login-033] 새 비밀번호 확인이 다름 — ‘비밀번호가 서로 다릅니다’, 확인 칸 포커스', async ({ page }) => {
    await toChange(page);
    await submitChange(page, NEW_PW, `${NEW_PW}z`);
    await expect(page.getByRole('alert')).toHaveText('비밀번호가 서로 다릅니다');
    await expect(page.getByLabel('새 비밀번호 확인', { exact: true })).toBeFocused();
  });

  test('[BH-login-034] 변경하는 사이 계정이 중지됨 — 변경 폼을 닫고 로그인 폼 + ‘계정 상태가 바뀌었습니다…’', async ({ page, browser, baseURL }) => {
    await toChange(page);
    const admin = await adminApi(browser, baseURL);
    const stop = await admin.post('/api/v1/users/tdatmp/stop', { data: { why: '퇴사' } });
    expect(stop.status(), '관리자가 tdatmp 사용 중지').toBe(200);
    try {
      await submitChange(page, NEW_PW, NEW_PW);
      await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
      await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeHidden();
      await expect(page.getByRole('alert')).toHaveText('계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요');
    } finally {
      await admin.post('/api/v1/users/tdatmp/resume');
    }
  });

  test('[BH-login-034] 변경하는 사이 임시 비밀번호가 다시 발급됨 — 변경 폼을 닫고 로그인 폼 + ‘계정 상태가 바뀌었습니다…’', async ({ page, browser, baseURL }) => {
    // 재발급은 tdatmp의 비밀번호를 바꾼다 — 끝나면 비밀번호 칸을 원래 값으로 되돌려 이 파일의 다른 시험(TEST_PASSWORD 로그인)에 영향이 없게
    const [saved] = await sql<{ pw_hash: string; pw_temp: boolean; pw_temp_until: Date | null }>(
      'SELECT pw_hash, pw_temp, pw_temp_until FROM iam.users WHERE id = $1',
      ['tdatmp'],
    );
    await toChange(page);
    const admin = await adminApi(browser, baseURL);
    try {
      const reissue = await admin.post('/api/v1/users/tdatmp/password-reset');
      expect(reissue.status(), '관리자가 tdatmp 임시 비밀번호 다시 발급').toBe(200);
      await submitChange(page, NEW_PW, NEW_PW);
      await expect(page.getByLabel('ID', { exact: true })).toBeVisible();
      await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeHidden();
      await expect(page.getByRole('alert')).toHaveText('계정 상태가 바뀌었습니다. 처음부터 다시 로그인하세요');
    } finally {
      await sql('UPDATE iam.users SET pw_hash = $2, pw_temp = $3, pw_temp_until = $4 WHERE id = $1', ['tdatmp', saved!.pw_hash, saved!.pw_temp, saved!.pw_temp_until]);
    }
  });
});
