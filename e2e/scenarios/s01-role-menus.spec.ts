// S-01 역할별 로그인 → 메뉴 · 403이 목업과 같다(T-P1-13, 역할 시나리오 QA)
// 기대 근거(구현에서 베끼지 않음):
// - 메뉴: 목업 assets/app.js buildShell 3524 ~ 3540줄 + 동작 목록 BH-_shell-004 · 011 ~ 014 · 027 · 029, 권한표 packages/rules PERMS
//   (dict.view · model.view = 모든 역할, settings · users = admin, audit.view = da · admin · owner · auditor, dict.request = modeler · biz · da)
// - 403: 목업 settings.html 204줄(need=Admin&what=설정) · audit.html 45줄(need=DA · 기관 담당자 · Admin · 감리&what=감사 로그) · error.html, BH-error-002 · 005
// - API: 같은 권한 id의 API(GET /api/v1/users = users, GET /api/v1/audit/events = audit.view)는 403 FORBIDDEN
// 배정 단계로 미룬 칸(구현 없음 — 시험을 만들지 않음): 시스템 상태 403(ops-status.html 82줄, P6) · 모델 · DDL · 산출물 조회 범위 403(R-11, model.html 292줄, P2④ · P2⑦)
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expect403Screen, expectApiError, loginWith, testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

type Row = { admin: boolean; audit: boolean; basket: boolean };
/** 계정별 기대 — 권한표 역할 열 · 목업 메뉴 규칙에서 손으로 옮긴 시험 자료 */
const EXPECT: Record<string, Row> = {
  tadm: { admin: true, audit: true, basket: false },
  tda: { admin: false, audit: true, basket: true },
  tda2: { admin: false, audit: true, basket: true },
  tmod: { admin: false, audit: false, basket: true },
  tmodin: { admin: false, audit: false, basket: true },
  town: { admin: false, audit: true, basket: false },
  town2: { admin: false, audit: true, basket: false },
  taud: { admin: false, audit: true, basket: false },
  tview: { admin: false, audit: false, basket: false },
  tmulti: { admin: false, audit: true, basket: true },
  tbiz: { admin: false, audit: false, basket: true },
};

/** 목업 DICT_TABS(app.js 2831줄) — 하위 항목 uploads.html = ‘업로드 이력’ */
const DICT_ITEMS = ['통합 검색', '사전 엑셀 일괄', '업로드 이력', '직접 등록', '후보 큐', '변경 내역', '도메인 그룹 · 분류', '데이터 타입 · 축약명', '공통표준 · 행정표준코드', '검수 기준'];
/** 목업 app.js 3534 · 3535줄 — settings 가 있으면 시스템 상태까지 */
const ADMIN_ITEMS = ['설정', '감사 로그', '시스템 상태'];

/**
 * BH-error-005 — 권한 없는 화면 주소를 직접 열면 403 안내로 바로 바뀐다(뒤로 가기 기록 없이).
 * 직전 화면(홈)을 고정해 두고, 403 화면에서 뒤로 가면 그 화면으로 돌아오는지 본다(403 · 막힌 주소가 기록에 남지 않음).
 */
async function expect403ReplacesHistory(page: Page, path: string, what: string, need: string, roles: readonly string[]): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
  const before = new URL(page.url()).pathname;
  await page.goto(path);
  await expect403Screen(page, what, need, roles);
  await page.goBack();
  await expect(page, `403 화면에서 뒤로 가면 직전 화면 ${before}`).toHaveURL(before);
  await expect(page.locator('#err')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
}

const loginable =(a: TestAccount) => a.status !== 'stopped' && a.status !== 'locked' && (a.untilDays ?? 0) >= 0 && !a.pwTemp;
const ACCOUNTS = TEST_ACCOUNTS.filter(loginable);

test('[S-01] 로그인 가능한 시험 계정 11개가 모두 기대 표에 있다', () => {
  expect(ACCOUNTS.map((a) => a.id).sort()).toEqual(Object.keys(EXPECT).sort());
});

for (const account of ACCOUNTS) {
  const want = EXPECT[account.id];

  test.describe(`${account.id}`, () => {
    test.describe.configure({ mode: 'serial' });
    let ctx: BrowserContext;
    let page: Page;

    test.beforeAll(async ({ browser, baseURL }) => {
      ctx = await browser.newContext({ baseURL });
      page = await ctx.newPage();
      const res = await loginWith(page, account.id, testPassword());
      expect(res.status()).toBe(200);
      await expect(page).toHaveURL('/');
    });
    test.afterAll(async () => {
      await ctx?.close();
    });

    test(`[S-01][BH-_shell-011][BH-_shell-012][BH-_shell-013][BH-_shell-014][BH-_shell-004] ${account.id} 주 메뉴 보임 · 숨김이 목업 · 권한표와 같다`, async () => {
      await page.goto('/');
      const nav = page.getByRole('navigation', { name: '주 메뉴' });
      await expect(nav).toBeVisible();
      // 모든 역할: 표준 사전 · 모델 · 결재함
      await expect(nav.getByRole('button', { name: '표준 사전', exact: true })).toBeVisible();
      await expect(nav.getByRole('link', { name: '모델', exact: true })).toBeVisible();
      await expect(nav.getByRole('link', { name: '결재함', exact: true })).toBeVisible();
      // 표준 사전▾ 항목(모든 역할 같은 목록)
      await nav.getByRole('button', { name: '표준 사전', exact: true }).click();
      await expect(nav.locator('.menu.open .mi')).toHaveText(DICT_ITEMS);
      await page.keyboard.press('Escape');

      const adminBtn = nav.getByRole('button', { name: '관리', exact: true });
      const auditLink = nav.getByRole('link', { name: '감사 로그', exact: true });
      if (want.admin) {
        await expect(adminBtn).toBeVisible();
        await expect(auditLink).toHaveCount(0); // 관리▾ 안에 있으므로 단독 링크 없음(BH-_shell-013의 반대)
        await adminBtn.click();
        await expect(nav.locator('.menu.open .mi')).toHaveText(ADMIN_ITEMS);
        await page.keyboard.press('Escape');
      } else {
        await expect(adminBtn).toHaveCount(0);
        if (want.audit) await expect(auditLink).toBeVisible();
        else await expect(auditLink).toHaveCount(0);
      }
      // 숨김이지 흐리게가 아니다 — 목업은 권한 없는 관리 항목을 그리지 않는다
      await expect(nav.getByText('관리', { exact: true })).toHaveCount(want.admin ? 1 : 0);
    });

    if (!want.basket) {
      test(`[S-01][BH-_shell-029] ${account.id} 사전 바구니 아이콘 숨김(dict.request 없음)`, async () => {
        await page.goto('/');
        await expect(page.getByRole('navigation', { name: '주 메뉴' })).toBeVisible();
        await expect(page.locator('#btn-basket')).toHaveCount(0);
        await expect(page.getByRole('banner').getByText(/사전 바구니/)).toHaveCount(0);
        await expect(page.getByRole('banner').getByRole('link', { name: /사전 바구니/ })).toHaveCount(0);
      });
    }

    if (want.admin) {
      test(`[S-01] ${account.id} 관리 › 설정 · 감사 로그가 열리고 API가 허용된다`, async () => {
        await page.goto('/');
        const nav = page.getByRole('navigation', { name: '주 메뉴' });
        await nav.getByRole('button', { name: '관리', exact: true }).click();
        await nav.locator('.menu.open .mi', { hasText: '설정' }).click();
        await expect(page).toHaveURL('/settings');
        await expect(page.locator('#err')).toHaveCount(0);
        await page.goto('/audit');
        await expect(page).toHaveURL('/audit');
        await expect(page.locator('#err')).toHaveCount(0);
        expect((await page.request.get('/api/v1/users')).status()).toBe(200);
        expect((await page.request.get('/api/v1/audit/events')).status()).toBe(200);
      });
    } else {
      test(`[S-01][BH-error-002][BH-error-005] ${account.id} 설정 주소 직접 입력 → 403 화면(Admin 역할 필요) · 뒤로 가면 직전 화면`, async () => {
        await expect403ReplacesHistory(page, '/settings', '설정', 'Admin', account.roles);
      });

      test(`[S-01] ${account.id} 사용자 API 직접 호출 → 403 FORBIDDEN`, async () => {
        await expectApiError(await page.request.get('/api/v1/users'), 403, 'FORBIDDEN');
        await expectApiError(await page.request.get('/api/v1/users/tadm'), 403, 'FORBIDDEN');
      });

      if (want.audit) {
        test(`[S-01][BH-_shell-013] ${account.id} 감사 로그 링크로 화면이 열리고 API가 허용된다`, async () => {
          await page.goto('/');
          await page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: '감사 로그', exact: true }).click();
          await expect(page).toHaveURL('/audit');
          await expect(page.locator('#err')).toHaveCount(0);
          expect((await page.request.get('/api/v1/audit/events')).status()).toBe(200);
        });
      } else {
        test(`[S-01][BH-error-002][BH-error-005] ${account.id} 감사 로그 주소 직접 입력 → 403 화면 · 뒤로 가면 직전 화면 · API 403`, async () => {
          await expect403ReplacesHistory(page, '/audit', '감사 로그', 'DA · 기관 담당자 · Admin · 감리', account.roles);
          await expectApiError(await page.request.get('/api/v1/audit/events'), 403, 'FORBIDDEN');
        });
      }
    }

    // 표시 사례는 BH-_shell-027 의 나머지 기대(건수 점 · 툴팁)까지 본다 — 구현 결함으로 실패해도 같은 계정의 다른 시험이 건너뛰어지지 않게 묶음 맨 끝에 둔다.
    // 담긴 항목이 있을 때의 건수 점(N > 0)은 바구니 담기(사전 신청 — 배정 단계 P2②)가 생긴 뒤 — 지금은 0건(점 없음 · 툴팁 0건)만.
    if (want.basket) {
      test(`[S-01][BH-_shell-027] ${account.id} 사전 바구니 아이콘 보임 · 0건이면 건수 점 없음 · 툴팁 ‘사전 바구니 0건’`, async () => {
        await page.goto('/');
        const basket = page.getByRole('banner').locator('#btn-basket');
        await expect(basket).toBeVisible();
        await expect(basket, '목업 app.js 3539줄 — 표시 링크').toHaveAttribute('href', /\/dictionary\?basket=1$/);
        await expect(basket, '목업 app.js 3539줄 aria-label').toHaveAttribute('aria-label', '표준 사전 바구니 0건 — 열어서 신청하기');
        await expect(basket, '목업 app.js 3539줄 툴팁').toHaveAttribute('title', '사전 바구니 0건');
        await expect(basket.locator('.dot'), '담긴 항목이 없으면 건수 점 없음').toHaveCount(0);
      });
    }
  });
}
