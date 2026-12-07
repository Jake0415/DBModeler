// 표준 사전 변경 내역 E2E(T-P2-205b) — SC-16 · 목업 docs/ux/mockups/dict-history.html + docs/impl/trace/behaviors/dict-history.json.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - 시드에는 반영된 사전 변경이 없다 — 빈 상태(018 · 020)를 먼저 보고, 표지 자료(e2e/fixtures/dict-changes-data.ts — 실제 결재 신청 → 승인 → 반영)를 만든 뒤 목록을 본다.
// - 공표 · 영구 삭제 · 내려받기는 P3 — 어느 계정에도 그리지 않는다(조정자 결정 2026-12-08).
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음).
import { expect, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { MARK, seedChanges } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

const rows = (page: Page) => page.locator('#cb tr');
const head = (page: Page) => page.locator('#lh');
const search = (page: Page) => page.getByRole('textbox', { name: '항목, 항목 ID, 신청번호, 처리자 찾기' });
const chip = (page: Page, name: string) => page.getByRole('group', { name: '변경 종류' }).getByRole('button', { name, exact: true });
const CUST = `${MARK}고객`;
const ORD = `${MARK}주문`;
let docs: { add: string; chg: string; cust: string; ord: string };

test.describe('[SC-16] 표준 사전 변경 내역', () => {
  test('[SC-16][BH-dict-history-018][BH-dict-history-020] 반영된 변경이 없을 때 — 기본 30일 = 기간 빈 상태 → [전체 기간 보기] → 아직 변경 내역이 없습니다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(page.getByRole('heading', { name: '표준 사전 변경 내역' })).toBeVisible();
    await expect(rows(page)).toHaveText(['최근 30일 변경이 없습니다전체 기간 보기']);
    await page.getByRole('button', { name: '전체 기간 보기' }).click();
    await expect(page).toHaveURL(/\/dict-history\?per=all$/);
    await expect(page.locator('#per')).toHaveValue('all');
    await expect(rows(page)).toHaveText(['아직 변경 내역이 없습니다사전 신청이 최종 승인되면 항목별로 쌓입니다.']);
  });

  test('표지 자료 — 실제 결재(tmod 신청 → 결재선 승인 → 반영)로 변경 행 넷', async ({ baseURL }) => {
    docs = await seedChanges(baseURL!);
    expect(docs.add).toMatch(/^REQ-/);
    expect(docs.chg).toMatch(/^REQ-/);
  });

  test('[SC-16][BH-dict-history-017][BH-dict-history-022] tda 기본 30일 목록 — 10칸 · 최근 순 · 배지 · 반영 구분 · 칸별 전후(기호 글자 그대로) · 신청 링크 · 미공표', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(rows(page)).toHaveCount(4);
    await expect(head(page)).toContainText('4건 · 최근 30일 · 최근 순');
    await expect(head(page)).toContainText('이력은 추가만 되고 지워지지 않습니다');
    await expect(page.locator('thead th')).toHaveText(['반영 시각', '항목', '종류', '변경', '반영 구분', '버전', '내용', '신청', '처리', '공표']);
    // 최근 순 — 두 번째 문서(변경 · 사용 중지)가 위
    const chgRow = rows(page).filter({ hasText: CUST }).filter({ hasText: '변경' }).first();
    const cells = chgRow.locator('td');
    await expect(cells.nth(0)).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    await expect(cells.nth(1)).toHaveText(`${CUST}${docs.cust}`);
    await expect(cells.nth(2)).toHaveText('단어');
    await expect(cells.nth(3).locator('.badge')).toHaveText('변경');
    await expect(cells.nth(3).locator('.badge')).toHaveClass(/b-success/);
    await expect(cells.nth(4)).toHaveText('사용자 변경 승인');
    await expect(cells.nth(5)).toHaveText('V2');
    await expect(cells.nth(6)).toHaveText('설명: (빈 값)<b>고객</b> & "식별"');
    await expect(cells.nth(6).locator('.old-v')).toHaveText('(빈 값)');
    await expect(cells.nth(6).locator('b')).toHaveCount(0);
    await expect(cells.nth(7).getByRole('link', { name: docs.chg })).toHaveAttribute('href', `/approvals?doc=${docs.chg}`);
    await expect(cells.nth(8)).not.toHaveText('');
    await expect(cells.nth(9)).toHaveText('미공표');
    const retire = rows(page).filter({ hasText: ORD }).filter({ hasText: '사용 중지' });
    await expect(retire.locator('.badge')).toHaveText('사용 중지');
    await expect(retire.locator('.badge')).toHaveClass(/^badge$/);
    const add = rows(page).filter({ hasText: CUST }).filter({ hasText: '추가' });
    await expect(add.locator('td').nth(6)).toHaveText('—');
    await expect(add.locator('td').nth(5)).toHaveText('V1');
    expect(await rows(page).locator('td:nth-child(8)').allTextContents()).toEqual([docs.chg, docs.chg, docs.add, docs.add]);
  });

  test('[BH-dict-history-010][BH-dict-history-014][BH-dict-history-016] 검색 — 칸별(이름 · 항목 ID · 신청번호 · 처리자) · 대소문자 · 낱말 AND · 칩 · 주소 · Esc', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(rows(page)).toHaveCount(4);
    const nameOf = (id: string) => TEST_ACCOUNTS.find((a) => a.id === id)!.name;
    const town = nameOf('town');
    const town2 = nameOf('town2');
    // 행 열쇠 = 항목(이름 + ID) | 변경 | 신청번호 | 처리자. 검색어마다 그 검색어의 응답이 온 뒤 화면이 기대 집합과 같아질 때까지 본다.
    // 검색 순서는 바로 앞 결과와 늘 다른 집합이 되게 짰다 — 이전 행으로는 통과하지 못한다(TP2205b-01)
    const rowKeys = async () =>
      (await rows(page).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? ''))))
        .map((c) => [c[1], c[3], c[7], c[8]].join('|'))
        .sort();
    const expectRows = (want: string[][]) => expect.poll(rowKeys).toEqual(want.map((w) => w.join('|')).sort());
    const searchFor = async (q: string) => {
      const res = page.waitForResponse((r) => {
        const u = new URL(r.url());
        return u.pathname === '/api/v1/dictionary/changes' && u.searchParams.get('q') === q.trim();
      });
      await search(page).fill(q);
      expect((await res).status()).toBe(200);
    };
    const custAdd = [CUST + docs.cust, '추가', docs.add, town2];
    const ordAdd = [ORD + docs.ord, '추가', docs.add, town2];
    const custChg = [CUST + docs.cust, '변경', docs.chg, town];
    const ordRet = [ORD + docs.ord, '사용 중지', docs.chg, town];
    // 이름(소문자로 써도) — 주문 두 행
    await searchFor(ORD.toLowerCase());
    await expectRows([ordAdd, ordRet]);
    await expect(head(page)).toContainText('4건 중 2건');
    await expect(page.getByRole('button', { name: `검색: ${ORD.toLowerCase()} 필터 지우기` })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(ORD.toLowerCase())}`));
    // 신청번호 — 첫 문서의 추가 두 행
    await searchFor(docs.add);
    await expectRows([custAdd, ordAdd]);
    // 항목 ID — 고객의 추가 · 변경
    await searchFor(docs.cust);
    await expectRows([custAdd, custChg]);
    // 처리자 이름 — 첫 문서(최종 승인 town2)만. town 이름은 town2 이름 안에 있어 넷 다 나오므로 town2로 본다
    await searchFor(town2);
    await expectRows([custAdd, ordAdd]);
    // 처리자 ID + 이름 낱말 AND — ‘town’은 처리자 ID town · town2 모두에 맞고 주문 이름과 함께면 주문 두 행
    await searchFor(`town ${ORD}`);
    await expectRows([ordAdd, ordRet]);
    // 낱말 AND — 두 낱말이 한 칸에 각각
    await searchFor(`${MARK} 고객`);
    await expectRows([custAdd, custChg]);
    await search(page).press('Escape');
    await expect(search(page)).toHaveValue('');
    await expect(rows(page)).toHaveCount(4);
    await expect(page).toHaveURL(/\/dict-history$/);
  });

  test('[BH-dict-history-011][BH-dict-history-019][BH-dict-history-015] 종류 칩 · 공표 칩 0건 → 필터 빈 상태 + [모두 지우기] → 기본 · 포커스 검색칸', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(rows(page)).toHaveCount(4);
    await chip(page, '사용 중지').click();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText(ORD);
    await expect(chip(page, '사용 중지')).toHaveClass(/\bon\b/);
    await expect(page).toHaveURL(new RegExp(`a=${encodeURIComponent('미사용')}`));
    await chip(page, '추가').click();
    await expect(rows(page)).toHaveCount(2);
    await chip(page, '변경').click();
    await expect(rows(page)).toHaveCount(1);
    await chip(page, '공표').click();
    await expect(rows(page)).toHaveText(['필터에 맞는 변경이 없습니다모두 지우기']);
    await page.locator('#cb').getByRole('button', { name: '모두 지우기' }).click();
    await expect(rows(page)).toHaveCount(4);
    await expect(chip(page, '전체')).toHaveClass(/\bon\b/);
    await expect(search(page)).toBeFocused();
    await expect(page).toHaveURL(/\/dict-history$/);
  });

  test('[BH-dict-history-012] 기간 — 기본 최근 30일 · 7일 · 직전 공표 이후(공표 전이라 전부) · 전체(주소 per=all)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(page.locator('#per option')).toHaveText(['최근 7일', '최근 30일', '직전 공표 이후', '전체 기간']);
    await expect(page.locator('#per')).toHaveValue('30');
    for (const [v, name] of [
      ['7', '최근 7일'],
      ['pub', '직전 공표 이후'],
      ['all', '전체 기간'],
    ] as const) {
      await page.locator('#per').selectOption(v);
      await expect(head(page)).toContainText(`4건 · ${name} · 최근 순`);
      await expect(rows(page)).toHaveCount(4);
      await expect(page).toHaveURL(new RegExp(`per=${v}$`));
    }
  });

  test('[BH-dict-history-014][BH-dict-history-015] 조건 칩 × 는 그 조건만 · 다음 칩으로 포커스 · [모두 지우기]는 기간도 30일로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/dict-history?q=${encodeURIComponent(CUST)}&a=${encodeURIComponent('변경')}&per=all`);
    await expect(rows(page)).toHaveCount(1);
    await expect(head(page)).toContainText('4건 중 1건 · 전체 기간 · 최근 순');
    await page.getByRole('button', { name: `검색: ${CUST} 필터 지우기` }).click();
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByRole('button', { name: '종류: 변경 필터 지우기' })).toBeFocused();
    await page.getByRole('button', { name: '종류: 변경 필터 지우기' }).click();
    await expect(rows(page)).toHaveCount(4);
    await expect(search(page)).toBeFocused();
    await chip(page, '추가').click();
    await page.locator('#lh').getByRole('button', { name: '모두 지우기' }).click();
    await expect(page.locator('#per')).toHaveValue('30');
    await expect(page).toHaveURL(/\/dict-history$/);
  });

  test('[BH-dict-history-016] 주소로 열기 — q · a(한글) · per · ?unpub=1은 직전 공표 이후', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/dict-history?q=${encodeURIComponent(ORD)}&a=${encodeURIComponent('미사용')}&per=7`);
    await expect(rows(page)).toHaveCount(1);
    await expect(search(page)).toHaveValue(ORD);
    await expect(chip(page, '사용 중지')).toHaveClass(/\bon\b/);
    await expect(page.locator('#per')).toHaveValue('7');
    await page.goto('/dict-history?unpub=1');
    await expect(page.locator('#per')).toHaveValue('pub');
    await expect(head(page)).toContainText('4건 · 직전 공표 이후');
    await expect(page).toHaveURL(/\/dict-history\?per=pub$/);
  });

  test('[SC-16][BH-dict-history-017] 신청번호 → 결재함 문서 상세(/approvals?doc=)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await rows(page).filter({ hasText: ORD }).filter({ hasText: '사용 중지' }).getByRole('link', { name: docs.chg }).click();
    await expect(page).toHaveURL(new RegExp(`/approvals\\?doc=${docs.chg}`));
    await expect(page.getByText(`${MARK} 변경`).first()).toBeVisible();
  });

  test('[SC-16] tview(조회만) · taud도 같은 목록, [공표] · [영구 삭제 로그] · [내려받기] · 제정 차수 배지는 어느 계정에도 없다(P3)', async ({ page, accountAuth }) => {
    for (const id of ['tview', 'taud', 'tda']) {
      await page.context().clearCookies();
      await open(page, accountAuth, id, '/dict-history');
      await expect(rows(page), id).toHaveCount(4);
      await expect(page.getByRole('button', { name: /영구 삭제 로그|내려받기/ }), id).toHaveCount(0);
      await expect(page.locator('.page-header').getByRole('link', { name: /공표/ }), id).toHaveCount(0);
      await expect(page.locator('.page-header').getByRole('button', { name: /공표/ }), id).toHaveCount(0);
      await expect(page.locator('.page-header .badge'), id).toHaveCount(0);
    }
  });
});
