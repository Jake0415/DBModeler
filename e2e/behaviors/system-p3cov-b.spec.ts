// 로그인 성공 뒤 이동 — 마이페이지 ‘시작 화면’ 설정(T-P3-030 · F-837 — P2 추적 행 BH-login-038 · 041).
// 기대 근거(목업 = 사양): docs/ux/mockups/login.html 63줄 go()(dbm-start: ‘결재함’ → approvals.html · ‘최근 업무 영역’ → model.html?area=<최근> 또는 model.html, 그 밖 → 홈)
//   + mypage.html 101 · 222줄(환경 › 시작 화면 select ‘로그인 후 첫 화면’ — 바로 적용, 다음 로그인부터).
// - 제품: 마이페이지에 ‘시작 화면’이 없고 로그인 뒤 이동은 from 또는 /만이다(apps/web/src/pages/LoginPage.tsx 9줄). 단언은 목업 그대로 두고 test.fixme(F-837 제품 결함).
// - 같은 브라우저(설정 · 최근 영역이 남는 곳)에서 세션 쿠키만 지우고 로그인 화면을 다시 거친다. 시험 뒤 시작 화면을 ‘홈’으로 되돌린다.
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { mkArea, mkSystem } from '../fixtures/area-admin-data';
import { loginWith, openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ timeout: 90_000 });

resetScenarioBeforeAll();

const R_START = 'F-837 제품 결함: 마이페이지 ‘시작 화면’ 설정이 없고 로그인 뒤 이동은 from 또는 / 만(LoginPage.tsx 9줄)';
const S = Date.now().toString(36).slice(-4).toUpperCase();

/** 마이페이지 › 환경 › 시작 화면(‘로그인 후 첫 화면’)을 고른다 */
async function setStart(p: Page, v: '홈' | '결재함' | '최근 업무 영역'): Promise<void> {
  await p.goto('/mypage');
  const sel = p.getByLabel('로그인 후 첫 화면');
  await expect(sel).toBeVisible();
  await sel.selectOption({ label: v });
  await expect(p.locator('#toasts')).toContainText(`시작 화면을 ‘${v}’(으)로 바꿨습니다`);
}
/** 같은 브라우저에서 다시 로그인(from 없음) — 설정 · 최근 영역은 남긴다 */
async function relogin(p: Page, who: string): Promise<void> {
  await p.context().clearCookies();
  expect((await loginWith(p, who, testPassword())).status(), `${who} 로그인`).toBe(200);
}

test.describe('로그인 뒤 시작 화면', () => {
  test.fixme(true, R_START);

  test('[BH-login-041] 안전한 from 없음 · 시작 화면 = ‘결재함’ — 로그인 뒤 결재함(/approvals)으로', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tda');
    try {
      await setStart(p, '결재함');
      await relogin(p, 'tda');
      await expect(p).toHaveURL((u) => u.pathname === '/approvals');
      await setStart(p, '홈');
      await relogin(p, 'tda');
      await expect(p, '‘홈’으로 되돌리면 홈').toHaveURL((u) => u.pathname === '/');
    } finally {
      await p.context().close();
    }
  });

  test('[BH-login-038] 안전한 from 없음 · 시작 화면 = ‘최근 업무 영역’ — 최근 영역이 있으면 /model?area=<그 영역>, 없으면 /model', async ({ browser, baseURL }) => {
    const adm = await apiAs(baseURL!, 'tadm');
    await mkSystem(adm, { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' });
    const area = await mkArea(adm, 'ERP', { name: `최근${S}`, owner: 'tmod' });
    await adm.dispose();
    // 최근 영역 없음 — 영역을 연 적 없는 브라우저
    const fresh = await openAs(browser, baseURL, 'tmodin');
    try {
      await setStart(fresh, '최근 업무 영역');
      await relogin(fresh, 'tmodin');
      await expect(fresh).toHaveURL((u) => u.pathname === '/model' && !u.searchParams.has('area'));
      await setStart(fresh, '홈');
    } finally {
      await fresh.context().close();
    }
    // 최근 영역 있음 — 그 영역을 연 뒤
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await p.goto(`/model?area=${area}`);
      await expect(p.getByRole('navigation', { name: '모델 트리' })).toBeVisible();
      await setStart(p, '최근 업무 영역');
      await relogin(p, 'tmod');
      await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area);
      await setStart(p, '홈');
    } finally {
      await p.context().close();
    }
  });
});
