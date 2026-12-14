// 화면 단위 E2E(T-P1-24) — 홈(SC-55) · 마이페이지(SC-51) · 설정 › 사용자 · 역할(SC-42) · 감사 로그(SC-58).
// 기대: docs/ux/mockups/{home,mypage,settings,audit}.html + docs/impl/trace/behaviors/<화면>.json, P1 범위(01-task-list T-P1-09 · T-P1-10).
// 상태 전수(e2e/states — MS 행)와 겹치지 않게 화면 고유 동작(역할별 구성 · 탭 · 거르기 · 검색 · 접고 펴기)을 본다.
// 데이터를 바꾸지 않는다(비밀번호를 실제로 바꾸지 않음 · 저장하지 않음) — DB 초기화 없는 chromium 프로젝트에서 돈다.
// 예외 하나(수정 1 · TP124-01 · 03): 감사 로그 묶음 시작에 표지 기록 1건(act ‘사전 반영’ · 담당 시스템 ERP · 대상 E2E-TP124-<시각>)을 쌓는다.
// 감사 기록은 덧붙이기만 하는 표이고 시드 계정 지문(e2e/fixtures/scenario-db.ts)에 들지 않는다 — 감리가 볼 수 있는 기록이 P1 API에 아직 없어 직접 넣는다.
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { databaseUrl } from '../fixtures/scenario-db';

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
  test('[SC-55] 모델러(tmod) — 제목 옆 오늘 날짜 M/D(요일), 오늘 할 일 · 업무 영역 · 내 신청이 보이고 결재 · 현황 카드는 없다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/');
    const now = new Date();
    const today = `${now.getMonth() + 1}/${now.getDate()}(${'일월화수목금토'[now.getDay()]})`;
    await expect(main(page).getByRole('heading', { level: 1, name: '홈' })).toBeVisible();
    await expect(main(page).getByText(today, { exact: true })).toBeVisible();
    // ‘내 후보’는 등록했거나 발생 위치를 더한 후보가 있을 때만(목업 home.html 179줄 · BH-home-037 — 없으면 섹션 없음).
    // 이 묶음은 DB를 초기화하지 않아 tmod의 후보 유무가 앞 시험에 달려 있으므로 여기서는 보지 않는다 — 있고 없음은 p4-g6s5-home BH-home-037에서 본다
    for (const name of ['오늘 할 일', '업무 영역', '내 신청']) await expect(h2(page, name)).toBeVisible();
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
    // 행을 누르면 오른쪽 패널에 그 계정 — 이름 · ID, 역할 체크(SC-42 중복 선택 가능), 담당 시스템(BH-settings-085 · 02-flows §6)
    const panel = page.getByRole('complementary', { name: '계정' });
    const expectPanel = async (id: string) => {
      const a = TEST_ACCOUNTS.find((x) => x.id === id)!;
      await expect(panel.getByRole('heading', { level: 2, name: a.name, exact: true })).toBeVisible();
      await expect(panel.locator('dl.kv dt:text-is("ID") + dd')).toHaveText(id);
      for (const r of ['modeler', 'biz', 'da', 'owner', 'admin', 'auditor'] as const) {
        const box = panel.locator(`input[type=checkbox][data-role="${r}"]`);
        if ((a.roles as readonly string[]).includes(r)) await expect(box).toBeChecked();
        else await expect(box).not.toBeChecked();
      }
      const sys = panel.getByRole('group', { name: '담당 시스템' });
      for (const c of a.systems) await expect(sys.locator(`input[type=checkbox][data-sys="${c}"]`)).toBeChecked();
      await expect(sys.locator('input[type=checkbox]:checked')).toHaveCount(a.systems.length);
    };
    await row('tda').click();
    await expectPanel('tda');
    await row('tmulti').click();
    await expectPanel('tmulti');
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
  // 표지 기록은 묶음 시작에 한 번 넣는다(beforeAll). 차례 실행(serial)은 두지 않는다 — 시험마다 서로의 결과에 기대지 않고, 실행 순서는 playwright.config.ts workers: 1(F-278)
  const MARK = `E2E-TP124-${Date.now()}`;
  test.beforeAll(async () => {
    const c = new pg.Client({ connectionString: databaseUrl() });
    await c.connect();
    try {
      await c.query(`insert into audit.events (actor_id, actor_name, act, target, why, sys_code, kind) values ($1, $2, '사전 반영', $3, 'E2E 감리 범위 확인(T-P1-24)', 'ERP', 'work')`, ['tda', '시험 DA', MARK]);
    } finally {
      await c.end();
    }
  });
  const head = (page: Page) => main(page).locator('#alh b').first();
  // 데이터 행의 행위(act) 셀 — 표 열 순서 일시 · 사용자 · 종류(act) · 대상 · …(목업 audit.html 37줄). colspan 행(빈 결과 · 이어 받기 표지)은 뺀다
  const actCells = (rows: ReturnType<Page['locator']>) => rows.filter({ hasNot: rows.page().locator('td[colspan]') }).locator('td:nth-child(3)');
  test('[SC-58] DA(tda) — 보존 5년 배지 · 표 열, 검색어로 거르면 주소에 q= 가 남고 Esc 로 지우면 다시 그려진다 (F-276)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    await expect(main(page).getByText('보존 5년', { exact: true })).toBeVisible();
    const table = main(page).getByRole('table').first();
    for (const col of ['일시', '사용자', '종류', '대상', '내용 (전 → 후)', '사유', 'IP']) await expect(table.getByRole('columnheader', { name: col, exact: true })).toBeVisible();
    const rows = table.locator('tbody tr');
    // 방금 로그인한 기록과 시드의 시험 계정 재생성 기록이 있다
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    const total = await rows.count();
    expect(total).toBeGreaterThan(1);
    // 개수 줄: 거르기 전 ‘N건’ → 검색 뒤 ‘N건 중 1건’(BH-audit-010). [내려받기]는 내보내기 API 전까지 그리지 않아(조정자 판정 ② · F-195) 건수를 볼 단추가 없다.
    await expect(head(page)).toHaveText(/^\d+건$/);
    const before = Number((await head(page).innerText()).replace('건', ''));
    expect(before).toBeGreaterThanOrEqual(total);
    const search = main(page).getByRole('searchbox').or(main(page).getByPlaceholder(/찾기/)).first();
    await search.fill('재생성');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('시험 계정 재생성');
    await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe('재생성');
    // 같은 데이터 · 같은 기간에서 검색은 결과 수만 줄이고 전체 N은 그대로(목업 audit.html 89줄 ‘{기간 안 N}건 중 {걸린 수}건’, F-276)
    await expect(head(page)).toHaveText(`${before}건 중 1건`);
    await search.press('Escape');
    await expect(search).toHaveValue('');
    await expect(rows).toHaveCount(total);
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(head(page)).toHaveText(`${before}건`);
  });

  test('[SC-58] 칩 ‘역할·권한’은 그 종류(로그인 · 계정)만 남기고 칩이 켜지며 주소에 f=role, ‘영구 삭제’는 빈 결과 · ‘모두 지우기’로 되돌린다 (F-277)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/audit');
    const rows = main(page).getByRole('table').first().locator('tbody tr');
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    // 전체에서는 종류가 다른 표지 기록(사전 반영)도 보인다
    await expect(rows.filter({ hasText: MARK })).toHaveCount(1);
    const roleChip = main(page).getByRole('button', { name: '역할·권한', exact: true });
    await roleChip.click();
    await expect(roleChip).toHaveAttribute('aria-pressed', 'true');
    await expect(main(page).getByRole('button', { name: '전체', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBe('role');
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    await expect(rows.filter({ hasText: MARK })).toHaveCount(0);
    await expect(head(page)).toHaveText(/^\d+건 중 \d+건$/);
    // 행위(act) 셀(3열 ‘종류’)만 본다 — 대상 · 내용 · 사유 글에 든 단어로 통과하지 않게. 빈 줄(이어 받기 표지 행 · colspan)은 뺀다(F-277)
    const roleActs = await actCells(rows).allInnerTexts();
    expect(roleActs.length).toBeGreaterThan(0);
    for (const act of roleActs) expect(act).toMatch(/역할|계정|사용자|인증|비밀번호|잠금|로그인|최초 관리자/);
    // 영구 삭제는 목록에 늘 없다(영구 삭제 기록 표는 뒤 작업 — kinds.ts) — 빈 결과 안내만 본다
    await main(page).getByRole('button', { name: '영구 삭제', exact: true }).click();
    await expect.poll(() => new URL(page.url()).searchParams.get('f')).toBe('purge');
    await expect(page).toHaveURL(/[?&]f=/);
    await expect(main(page).getByText('필터에 맞는 기록이 없습니다')).toBeVisible();
    await main(page).getByRole('button', { name: '모두 지우기' }).first().click();
    await expect(page).not.toHaveURL(/[?&]f=/);
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
  });

  test('[SC-58] 감리(taud)는 ‘감리 보기 — 조회 범위 …’ 띠가 보이고, 모델러(tmod)는 403(what=감사 로그)으로 바뀐다 (F-277)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'taud', '/audit');
    await expect(main(page).getByText(/감리 보기 — 조회 범위/)).toBeVisible();
    await expect(main(page).getByText('기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.', { exact: false })).toBeVisible();
    // 표: 담당 시스템(ERP)의 허용 기록(사전 반영 표지)은 남고, DA 에게 보이는 계정 기록(로그인 · 시험 계정 재생성)은 빠진다(BH-audit-003 · 목업 audOnly)
    const rows = main(page).getByRole('table').first().locator('tbody tr');
    await expect(rows.filter({ hasText: MARK })).toHaveCount(1);
    await expect(rows.filter({ hasText: '로그인' })).toHaveCount(0);
    await expect(rows.filter({ hasText: '시험 계정 재생성' })).toHaveCount(0);
    // 행위(act) 셀만 — 목업 audOnly(63줄) /^내려받기|공표|사전 반영/ 와 같은 판정(F-277)
    const audActs = await actCells(rows).allInnerTexts();
    expect(audActs.length).toBeGreaterThan(0);
    for (const act of audActs) expect(act.trim()).toMatch(/^내려받기|공표|사전 반영/);
    await page.context().clearCookies();
    await open(page, accountAuth, 'tmod', '/audit');
    await expect(page).toHaveURL(/\/error\?code=403/);
    expect(new URL(page.url()).searchParams.get('what')).toBe('감사 로그');
  });
});
