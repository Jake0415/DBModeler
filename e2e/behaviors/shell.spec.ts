// 앱 셸 E2E(T-P1-23) — SC-00 앱 셸 · PN-50 사용자 메뉴 · 마이페이지
// 기대: 목업 assets/app.js buildShell(3523~3545줄 — 상단 바 · 주 메뉴 · 검색 · 바구니 · 알림 · 사용자) · 3546줄 이후(모델 트리는 홈 · 모델 계열만)
//       mypage.html(프로필 · 보안) · 01-task-list §화면 표 mypage = P1(프로필 · 비밀번호).
// P1 범위만 확인한다 — 전체 검색 창(명령 팔레트) · 알림 패널 · 제품 정보 · 단축키 · 사용자 메뉴의 내 신청 · 알림 설정 · 테마는
// assign.json 이 BH-_shell-019 ~ 052 를 P3:알림 에 둔 것과 같이 뒤 단계(완료 보고 ‘배정 재검토’).
// 실제 브라우저 · 실제 API · 시드 시험 계정(비밀번호는 .env TEST_PASSWORD — account-auth fixture). DB를 바꾸지 않는다(로그인 · 로그아웃 기록만).
import { expect, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

const acct = (id: string) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};

async function signIn(page: Page, login: (a: ReturnType<typeof acct>) => Promise<unknown>, id: string) {
  await login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await expect(page.getByRole('banner')).toBeVisible();
}

test.describe('앱 셸 — 상단 바 · 좌측 내비', () => {
  test('[SC-00] 홈: 상단 바(로고 · 주 메뉴 · 검색 · 알림 · 사용자)와 왼쪽 모델 트리가 그려지고, 관리 화면은 트리 없이 전체 폭', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    const bar = page.getByRole('banner');
    // 로고: 홈이면 aria-current=page
    await expect(bar.getByRole('link', { name: 'NeoDB 홈' })).toHaveAttribute('aria-current', 'page');
    // 주 메뉴: 표준 사전 ▾ · 모델 · 결재함 · 관리 ▾ (Admin)
    const menu = bar.getByRole('navigation', { name: '주 메뉴' });
    await expect(menu.getByRole('button', { name: '표준 사전' })).toBeVisible();
    await expect(menu.getByRole('link', { name: '모델', exact: true })).toHaveAttribute('href', '/system');
    await expect(menu.getByRole('link', { name: /^결재함/ })).toHaveAttribute('href', '/approvals');
    await expect(menu.getByRole('button', { name: '관리' })).toBeVisible();
    // 검색(Ctrl K) · 알림 · 사용자 버튼
    await expect(bar.getByRole('button', { name: '전체 검색 (Ctrl+K)' })).toBeVisible();
    await expect(bar.getByRole('button', { name: /^알림/ })).toBeVisible();
    await expect(bar.getByRole('button', { name: '사용자 메뉴 · 시험 Admin' })).toHaveText('시');
    // 홈 = 왼쪽 모델 트리 있음
    await expect(page.getByRole('navigation', { name: '모델 트리' })).toBeAttached();

    // 관리 계열(설정)은 트리 없이 전체 폭 · 상단 바는 그대로 · 로고 aria-current 없음
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: '설정' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: '모델 트리' })).toHaveCount(0);
    await expect(bar.getByRole('link', { name: 'NeoDB 홈' })).not.toHaveAttribute('aria-current', 'page');
  });

  test('[SC-00] 상단 바에 기관명 ‘한국데이터진흥원’이 로고 옆에 보인다', async ({ page, accountAuth }) => {
    // 목업 app.js 3527줄 <span class="org">한국데이터진흥원</span> (BH-_shell-002 문장도 같음)
    await signIn(page, accountAuth.login, 'tadm');
    await expect(page.getByRole('banner').getByText('한국데이터진흥원', { exact: true })).toBeVisible();
  });

  test('[SC-00] 주 메뉴 ‘관리’ 드롭다운 → 설정 · 감사 로그 · 시스템 상태, 항목을 누르면 그 화면으로 이동하고 메뉴가 강조된다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    const menu = page.getByRole('navigation', { name: '주 메뉴' });
    const admin = menu.getByRole('button', { name: '관리' });
    await admin.click();
    await expect(admin).toHaveAttribute('aria-expanded', 'true');
    await expect(menu.getByRole('link', { name: '설정', exact: true })).toBeVisible();
    await expect(menu.getByRole('link', { name: '시스템 상태', exact: true })).toBeVisible();
    await menu.getByRole('link', { name: '감사 로그', exact: true }).click();
    await expect(page).toHaveURL(/\/audit(\?|$)/);
    await expect(page.getByRole('heading', { name: '감사 로그' })).toBeVisible();
    // 감사 로그는 ‘관리’ 계열 — 관리 탭 강조(aria-current)
    await expect(menu.getByRole('button', { name: '관리' })).toHaveAttribute('aria-current', /true|page/);
  });

  test('[SC-00] 주 메뉴는 권한을 따른다 — 감리는 ‘감사 로그’ 단일 링크, 조회만은 관리 메뉴 없음', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'taud');
    const menu = page.getByRole('navigation', { name: '주 메뉴' });
    await expect(menu.getByRole('link', { name: '감사 로그', exact: true })).toHaveAttribute('href', '/audit');
    await expect(menu.getByRole('button', { name: '관리' })).toHaveCount(0);

    await page.context().clearCookies();
    await signIn(page, accountAuth.login, 'tview');
    await expect(menu.getByRole('button', { name: '관리' })).toHaveCount(0);
    await expect(menu.getByRole('link', { name: '감사 로그', exact: true })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: '표준 사전' })).toBeVisible();
  });
});

test.describe('사용자 메뉴 · 마이페이지', () => {
  test('[PN-50] 아바타 → 사용자 메뉴(이름 · 역할 배지 · 마이페이지 · 로그아웃), 마이페이지는 프로필 · 내 역할 · 보안', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tda');
    const avatar = page.getByRole('button', { name: '사용자 메뉴 · 시험 DA' });
    await avatar.click();
    await expect(avatar).toHaveAttribute('aria-expanded', 'true');
    const um = page.getByRole('menu', { name: '사용자 메뉴' });
    await expect(um.getByText('시험 DA', { exact: true })).toBeVisible();
    await expect(um.getByText('DA', { exact: true })).toBeVisible();
    await expect(um.getByRole('menuitem', { name: '로그아웃' })).toBeVisible();

    await um.getByRole('menuitem', { name: '마이페이지' }).click();
    await expect(page).toHaveURL(/\/mypage/);
    await expect(page.getByRole('heading', { level: 1, name: '시험 DA' })).toBeVisible();
    // 프로필: 이름 · ID · 내 역할 · 담당 시스템
    await expect(page.getByRole('tab', { name: '프로필' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByLabel('이름', { exact: true })).toHaveValue('시험 DA');
    await expect(page.getByLabel('ID', { exact: true })).toHaveValue('tda');
    const profile = page.getByRole('tabpanel');
    await expect(profile.getByText('내 역할 · 담당 시스템')).toBeVisible();
    await expect(profile.getByText(/담당 시스템: .*ERP/)).toBeVisible();
    // 보안: 비밀번호 바꾸기
    await page.getByRole('tab', { name: '보안' }).click();
    await expect(page).toHaveURL(/#security$/);
    await expect(page.getByRole('tabpanel').getByText(/비밀번호/).first()).toBeVisible();
  });

  test('[PN-50] 사용자 메뉴 ‘로그아웃’ → 로그아웃 안내(셸 없음), 다시 보호 화면을 열면 로그인으로', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tmodin');
    await page.getByRole('button', { name: /^사용자 메뉴 · / }).click();
    await page.getByRole('menu', { name: '사용자 메뉴' }).getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(page).toHaveURL(/\/error\?code=logout/);
    await expect(page.getByRole('banner')).toHaveCount(0);
    await page.goto('/mypage');
    await expect(page).toHaveURL(/\/login/);
  });
});
