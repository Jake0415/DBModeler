// 로그인 성공 뒤 이동 — 마이페이지 ‘시작 화면’ 설정(T-P3-030 · F-837 — P2 추적 행 BH-login-038 · 041).
// 기대 근거(목업 = 사양): docs/ux/mockups/login.html 63줄 go()(dbm-start: ‘결재함’ → approvals.html · ‘최근 업무 영역’ → model.html?area=<최근> 또는 model.html, 그 밖 → 홈)
//   + mypage.html 101 · 222줄(환경 › 시작 화면 select ‘로그인 후 첫 화면’ — 바로 적용, 다음 로그인부터).
// - T-P4-204에서 마이페이지 ‘시작 화면’이 들어와 fixme를 풀었다(G6S6). 영역 없는 /model은 모델 화면이 곧 기본 영역(?area=)으로 바꾸므로
//   로그인이 보낸 첫 주소(framenavigated)를 보고, 최근 영역은 트리가 그 영역을 ‘지금 영역’으로 그린 뒤(기억됨) 다시 로그인한다.
// - 같은 브라우저(설정 · 최근 영역이 남는 곳)에서 세션 쿠키만 지우고 로그인 화면을 다시 거친다. 시험 뒤 시작 화면을 ‘홈’으로 되돌린다.
import { expect, type Frame, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { mkArea, mkSystem } from '../fixtures/area-admin-data';
import { loginWith, openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ timeout: 90_000 });

resetScenarioBeforeAll();

const S = Date.now().toString(36).slice(-4).toUpperCase();

/** 마이페이지 › 환경 › 시작 화면(‘로그인 후 첫 화면’)을 고른다 */
async function setStart(p: Page, v: '홈' | '결재함' | '최근 업무 영역'): Promise<void> {
  await p.goto('/mypage#env');
  const sel = p.getByLabel('로그인 후 첫 화면');
  await expect(sel).toBeVisible();
  await sel.selectOption({ label: v });
  // F-907: 꼬리 ‘— 다음 로그인부터’까지(목업 mypage.html 222줄)
  await expect(p.locator('#toasts')).toContainText(`시작 화면을 ‘${v}’(으)로 바꿨습니다 — 다음 로그인부터`);
}
/** 같은 브라우저에서 다시 로그인(from 없음) — 설정 · 최근 영역은 남긴다. 로그인 뒤 처음 간 주소(로그인 화면 밖)를 돌려준다 */
async function relogin(p: Page, who: string): Promise<URL> {
  await p.context().clearCookies();
  const navs: URL[] = [];
  const on = (f: Frame) => {
    if (f === p.mainFrame()) navs.push(new URL(f.url()));
  };
  p.on('framenavigated', on);
  try {
    expect((await loginWith(p, who, testPassword())).status(), `${who} 로그인`).toBe(200);
    await expect.poll(() => navs.some((u) => u.pathname !== '/login')).toBe(true);
  } finally {
    p.off('framenavigated', on);
  }
  return navs.find((u) => u.pathname !== '/login')!;
}

test.describe('로그인 뒤 시작 화면', () => {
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
      const first = await relogin(fresh, 'tmodin');
      expect(first.pathname, '로그인이 보낸 주소').toBe('/model');
      expect(first.searchParams.has('area'), '최근 영역 없음 — area 없이').toBe(false);
      await expect(fresh).toHaveURL((u) => u.pathname === '/model');
      await setStart(fresh, '홈');
    } finally {
      await fresh.context().close();
    }
    // 최근 영역 있음 — 그 영역을 연 뒤
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await p.goto(`/model?area=${area}`);
      await expect(p.getByRole('navigation', { name: '모델 트리' }).locator('[role="treeitem"][aria-current="true"]')).toContainText(`최근${S}`);
      await setStart(p, '최근 업무 영역');
      const first = await relogin(p, 'tmod');
      expect(first.pathname + first.search, '로그인이 보낸 주소').toBe(`/model?area=${area}`);
      await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area);
      await setStart(p, '홈');
    } finally {
      await p.context().close();
    }
  });
});
