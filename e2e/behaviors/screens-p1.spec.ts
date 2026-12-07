// 화면 단위 E2E(T-P1-24) — 홈(SC-55) · 마이페이지(SC-51) · 설정 › 사용자 · 역할(SC-42) · 감사 로그(SC-58).
// 기대: docs/ux/mockups/{home,mypage,settings,audit}.html + docs/impl/trace/behaviors/<화면>.json, P1 범위(01-task-list T-P1-09 · T-P1-10).
// 상태 전수(e2e/states — MS 행)와 겹치지 않게 화면 고유 동작(역할별 구성 · 탭 · 거르기 · 검색 · 접고 펴기)을 본다.
// 데이터를 바꾸지 않는다(비밀번호를 실제로 바꾸지 않음 · 저장하지 않음) — DB 초기화 없는 chromium 프로젝트에서 돈다.
import { expect, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

// 비밀번호 입력 과정이 첨부에 남지 않게(state-check 와 같은 설정)
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const main = (page: Page) => page.locator('main');
const h2 = (page: Page, name: string) => main(page).getByRole('heading', { level: 2, name, exact: true });

test.describe('홈', () => {
  test('[SC-55] 모델러(tmod) — 제목 옆 오늘 날짜 M/D(요일), 오늘 할 일 · 업무 영역 · 내 신청 · 내 후보만 보이고 결재 · 현황 카드는 없다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/');
    const now = new Date();
    const today = `${now.getMonth() + 1}/${now.getDate()}(${'일월화수목금토'[now.getDay()]})`;
    await expect(main(page).getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
    await expect(main(page).getByText(today, { exact: true })).toBeVisible();
    for (const name of ['오늘 할 일', '업무 영역', '내 신청', '내 후보']) await expect(h2(page, name)).toBeVisible();
    for (const name of ['내 결재 · 기한 넘김', '현황', '오래 머무는 결재', '결재 흐름', '사전 구축 순서']) await expect(h2(page, name)).toHaveCount(0);
    // 모델러는 model.edit 이 있어 ‘트리를 접어 두었습니다’ 안내가 없다(BH-home-047 의 반대 경우)
    await expect(main(page).getByText('모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다', { exact: false })).toHaveCount(0);
  });

  test('[SC-55] DA(tda) — 결재 · 구축 순서 · 현황 카드와 트리 접힘 안내, ‘다시 보지 않기’를 누르면 안내 카드가 닫히고 다시 열어도 보이지 않는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/');
    for (const name of ['내 결재 · 기한 넘김', '오늘 할 일', '업무 영역', '결재 흐름', '막힘 사유', '현황', '내 신청', '오래 머무는 결재']) await expect(h2(page, name)).toBeVisible();
    await expect(main(page).getByText('모델 편집 권한이 없어 왼쪽 모델 트리는 접어 두었습니다. 트리 아래 [접기] 단추로 펼칠 수 있습니다.')).toBeVisible();
    const guide = main(page).getByText('사전 구축 순서', { exact: true });
    await expect(guide).toBeVisible();
    for (const step of ['도메인그룹', '분류', '즉시 저장']) await expect(main(page).getByText(step, { exact: false }).first()).toBeVisible();
    await main(page).getByRole('button', { name: '다시 보지 않기' }).click();
    await expect(page.getByText('사전 구축 순서 안내를 닫았습니다')).toBeVisible();
    await expect(guide).toHaveCount(0);
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(h2(page, '오늘 할 일')).toBeVisible();
    await expect(main(page).getByText('사전 구축 순서', { exact: true })).toHaveCount(0);
  });

  test('[SC-55] Admin(tadm) — 현황 · 오래 머무는 결재 카드가 있고 구축 순서 안내는 없으며, ‘시스템 홈’ 링크는 시스템 홈으로 간다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/');
    for (const name of ['현황', '오래 머무는 결재', '사전 변경 · 최근 6주', '오늘 할 일', '업무 영역']) await expect(h2(page, name)).toBeVisible();
    await expect(main(page).getByText('사전 구축 순서', { exact: true })).toHaveCount(0);
    await main(page).getByRole('link', { name: '시스템 홈' }).click();
    await expect(page).toHaveURL(/\/system(\?|#|$)/);
  });
});

test.describe('마이페이지', () => {
  test('[SC-51] 프로필 — 아바타(이름 첫 글자) · 이름 · 역할 배지, 회사 · 부서 · 이름 읽기 전용 안내, 내 역할 · 담당 시스템, 권한표 보기 접고 펴기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/mypage');
    const account = TEST_ACCOUNTS.find((a) => a.id === 'tmod')!;
    await expect(main(page).getByText(account.name, { exact: true }).first()).toBeVisible();
    await expect(main(page).getByText(account.name.slice(0, 1), { exact: true }).first()).toBeVisible();
    await expect(main(page).getByText('모델러', { exact: true }).first()).toBeVisible();
    await expect(main(page).getByText('회사 · 부서 · 이름은 관리자가 바꿉니다.')).toBeVisible();
    await expect(main(page).getByText('틀렸으면 관리자에게 수정을 요청하세요.')).toBeVisible();
    await expect(main(page).getByText('담당 시스템: ERP')).toBeVisible();
    await expect(main(page).getByText('자기 역할은 스스로 바꿀 수 없습니다.')).toBeVisible();
    // 권한표: 열 = 모델러 · DA · 기관 담당자 · Admin · 감리 · 나 (BH-mypage-014)
    const toggle = main(page).getByRole('button', { name: '권한표 보기' });
    await toggle.click();
    const table = main(page).getByRole('table').filter({ has: page.getByRole('columnheader', { name: '나', exact: true }) });
    await expect(table).toBeVisible();
    for (const col of ['모델러', 'DA', '기관 담당자', 'Admin', '감리']) await expect(table.getByRole('columnheader', { name: col, exact: true })).toBeVisible();
    await toggle.click();
    await expect(table).toHaveCount(0);
  });

  test('[SC-51] 보안 — 탭과 주소 #security 로 열리고, 새 비밀번호 확인이 다르면 ‘새 비밀번호가 서로 다릅니다’ · 확인 칸 포커스(바꾸지 않음)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/mypage');
    const tab = main(page).getByRole('tab', { name: '보안', exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(main(page).getByLabel('지금 비밀번호', { exact: true })).toBeVisible();
    await page.goto('/mypage');
    await page.waitForLoadState('networkidle');
    await expect(main(page).getByLabel('지금 비밀번호', { exact: true })).toHaveCount(0);
    await page.goto('/mypage#security');
    await page.waitForLoadState('networkidle');
    const cur = main(page).getByLabel('지금 비밀번호', { exact: true });
    await expect(cur).toBeVisible();
    await expect(main(page).getByRole('tab', { name: '보안', exact: true })).toHaveAttribute('aria-selected', 'true');
    await cur.fill('Wrong-current-1!');
    await main(page).getByLabel('새 비밀번호', { exact: true }).fill('Neo-db-Test-2026!a');
    const confirm = main(page).getByLabel('새 비밀번호 확인', { exact: true });
    await confirm.fill('Neo-db-Test-2026!b');
    await main(page).getByRole('button', { name: '비밀번호 변경', exact: true }).click();
    await expect(main(page).getByText('새 비밀번호가 서로 다릅니다')).toBeVisible();
    await expect(confirm).toBeFocused();
  });
});

test.describe('설정 › 사용자 · 역할', () => {
  test('[SC-42] Admin(tadm) — 사용자 표(이름 · ID · 회사 · 부서 · 역할 · 담당 시스템 · 인증 · 상태 · 마지막 접속), 상태 칩 ‘중지’로 거르고 행을 누르면 상세가 열린다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/settings#users');
    const table = main(page).getByRole('table').first();
    for (const col of ['이름', 'ID', '회사 · 부서', '역할', '담당 시스템', '인증', '상태', '마지막 접속']) await expect(table.getByRole('columnheader', { name: col, exact: true })).toBeVisible();
    const row = (id: string) => table.getByRole('row').filter({ has: page.getByRole('cell', { name: id, exact: true }) });
    await expect(row('tadm')).toContainText('(나)');
    await expect(row('tstop')).toContainText('사용 중지');
    await main(page).getByRole('button', { name: '중지', exact: true }).click();
    await expect(row('tstop')).toBeVisible();
    await expect(row('tadm')).toHaveCount(0);
    await main(page).getByRole('button', { name: '전체', exact: true }).click();
    await expect(row('tadm')).toBeVisible();
    await row('tda').click();
    await expect(main(page).getByRole('heading', { level: 2, name: '시험 DA', exact: true })).toBeVisible();
  });

  test('[SC-42] Admin 이 아닌 DA(tda)가 설정을 열면 403 화면(need=Admin · what=설정)으로 바뀌고 사용자 표가 보이지 않는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/settings');
    await expect(page).toHaveURL(/\/error\?code=403/);
    const url = new URL(page.url());
    expect(url.searchParams.get('need')).toBe('Admin');
    expect(url.searchParams.get('what')).toBe('설정');
    await expect(page.getByRole('columnheader', { name: '마지막 접속' })).toHaveCount(0);
  });
});

test.describe('감사 로그', () => {
  test('[SC-58] DA(tda) — 보존 5년 배지 · 표 열, 검색어로 거르면 주소에 q= 가 남고 Esc 로 지우면 다시 그려진다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await expect(main(page).getByText('보존 5년', { exact: true })).toBeVisible();
    const table = main(page).getByRole('table').first();
    for (const col of ['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP']) await expect(table.getByRole('columnheader', { name: col, exact: true })).toBeVisible();
    const rows = table.locator('tbody tr');
    // 방금 로그인한 기록과 시드의 시험 계정 재생성 기록이 있다
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    const total = await rows.count();
    expect(total).toBeGreaterThan(1);
    const search = main(page).getByRole('searchbox').or(main(page).getByPlaceholder(/찾기/)).first();
    await search.fill('재생성');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('시험 계정 재생성');
    await expect(page).toHaveURL(/[?&]q=/);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(rows).toHaveCount(total);
    await expect(page).not.toHaveURL(/[?&]q=/);
  });

  test('[SC-58] 칩 ‘영구 삭제’로 거르면 주소에 f= 가 남고 ‘필터에 맞는 기록이 없습니다’, ‘모두 지우기’로 되돌린다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    const rows = main(page).getByRole('table').first().locator('tbody tr');
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    await main(page).getByRole('button', { name: '영구 삭제', exact: true }).click();
    await expect(page).toHaveURL(/[?&]f=/);
    await expect(main(page).getByText('필터에 맞는 기록이 없습니다')).toBeVisible();
    await main(page).getByRole('button', { name: '모두 지우기' }).first().click();
    await expect(page).not.toHaveURL(/[?&]f=/);
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
  });

  test('[SC-58] 감리(taud)는 ‘감리 보기 — 조회 범위 …’ 띠가 보이고, 모델러(tmod)는 403(what=감사 로그)으로 바뀐다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'taud', '/audit');
    await expect(main(page).getByText(/감리 보기 — 조회 범위/)).toBeVisible();
    await expect(main(page).getByText('기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.', { exact: false })).toBeVisible();
    await page.context().clearCookies();
    await open(page, accountAuth, 'tmod', '/audit');
    await expect(page).toHaveURL(/\/error\?code=403/);
    expect(new URL(page.url()).searchParams.get('what')).toBe('감사 로그');
  });
});
