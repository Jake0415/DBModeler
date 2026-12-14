// T-P3-705 셸 나머지 E2E — 행: docs/impl/trace/requirements.json BH-_shell-001 ~ 077(알림 030 ~ 038 = T-P3-703 · 검색 결과 021 ~ 026 = T-P3-708 · 012 = P6 제외).
// 기대 근거(목업 = 사양): docs/ux/mockups/assets/app.js buildShell(3556 ~ 3737) · openAbout · openKeys(3739 ~ 3742) · toast(3770 ~ 3787) ·
//   updateNeeds(3790 ~ 3812) · storage(3816 ~ 3824) · wire(3827 ~ 3897) · DOMContentLoaded(3925 ~ 3975) · pageGuide(2849 ~ 2876) · DICT_TABS(2877).
// 시험 데이터는 실제 API(로그인 요청 문맥)와 화면으로만 만든다 — DB 직접 쓰기 없음. 파일 시작에 시드 TEMPLATE으로 DB를 되돌린다(behaviors = chromium-db).
// 서버 칸이 없어 못 하는 단언만 test.fixme(이유 = 빠진 칸 · 맡을 작업).
import { randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
resetScenarioBeforeAll();

/* ───────────── 도우미 ───────────── */
async function apiAs(baseURL: string, id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 — ${await r.text()}`).toBe(200);
  return ctx;
}
async function pageAs(browser: Browser, baseURL: string | undefined, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  return ctx.newPage();
}
const closePages = async (...ps: Array<Page | undefined>) => {
  for (const p of ps) if (p) await p.context().close();
};
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.getByRole('banner')).toBeVisible();
}
const bar = (p: Page) => p.getByRole('banner');
const mainMenu = (p: Page) => bar(p).getByRole('navigation', { name: '주 메뉴' });
const userBtn = (p: Page) => p.locator('#btn-user');
const userMenu = (p: Page) => p.getByRole('menu', { name: '사용자 메뉴' });
async function openUserMenu(p: Page) {
  await userBtn(p).click();
  await expect(userMenu(p)).toBeVisible();
  return userMenu(p);
}
let seq = 0;
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function uw(): { name: string; abbr: string } {
  const n = seq++;
  const a = LET[Math.floor(n / 676) % 26]! + LET[Math.floor(n / 26) % 26]! + LET[n % 26]!;
  return { name: `셸시험${a}`, abbr: `QS${a}` };
}
interface Doc { id: string; step: string; myTurn: boolean }
async function mkDoc(c: APIRequestContext, title: string, n = 1): Promise<Doc> {
  const items = Array.from({ length: n }, (_, i) => {
    const w = uw();
    return { key: `k${i}`, kind: 'word', op: 'add', name: w.name, abbr: w.abbr, after: { eng: 'Shell Word' } };
  });
  const r = await c.post('/api/v1/approvals', { headers: { 'Idempotency-Key': randomUUID() }, data: { type: 'dict', basket: `shell-${randomUUID()}`, title, why: '셸 시험 신청 사유', items } });
  const t = await r.text();
  expect(r.status(), `${title} 신청 — ${t}`).toBe(201);
  return JSON.parse(t) as Doc;
}
interface Row { id: string; step: string; myTurn: boolean; createdAt: string; rev: number }
async function listBox(c: APIRequestContext, box: 'queue' | 'mine'): Promise<Row[]> {
  const r = await c.get(`/api/v1/approvals?box=${box}&limit=200`);
  expect(r.status()).toBe(200);
  return ((await r.json()) as { items: Row[] }).items;
}
/** 화면 기한 넘김 규칙(apprRules docLate — 진행 중 · 신청 날짜(로컬)부터 3일 이상) 그대로 — 기대값을 시험 쪽에서 계산 */
const ymd = (t: number) => {
  const d = new Date(t);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
};
const isLate = (d: Row, now: number) => ['da', 'biz', 'final'].includes(d.step) && Math.round((ymd(now) - ymd(Date.parse(d.createdAt))) / 864e5) >= 3;
const DAY = 864e5;
/** 결재함 메뉴 읽기 이름 · 숫자 · 기한 넘김 점(툴팁)을 한 번에 단언 */
async function expectApprBadge(p: Page, n: number, late: boolean) {
  const appr = mainMenu(p).locator('#tm-appr');
  await expect(appr).toHaveAttribute('aria-label', `결재함${n ? ` 내 차례 ${n}건` : ''}${late ? ', 기한 넘김 있음' : ''}`);
  await expect(appr.locator('.tcount')).toHaveCount(n ? 1 : 0);
  if (n) await expect(appr.locator('.tcount')).toHaveText(String(n));
  await expect(appr.locator('.tlate')).toHaveCount(late ? 1 : 0);
  if (late) await expect(appr.locator('.tlate')).toHaveAttribute('title', '기한을 넘긴 결재가 있습니다');
}
async function approveInScreen(p: Page, id: string) {
  await p.goto(`/approvals?doc=${id}`);
  const pn = p.getByRole('complementary', { name: '결재 문서' });
  await expect(pn.locator('#btn-apr')).toBeEnabled();
  await pn.locator('#btn-apr').click();
  const dlg = p.getByRole('dialog', { name: '승인' });
  await expect(dlg).toBeVisible();
  await dlg.getByRole('button', { name: /^승인/ }).last().click();
  await expect(dlg).toBeHidden();
}

/* ═════════════ 1. 상단 바 · 주 메뉴 ═════════════ */
test.describe('상단 바 · 주 메뉴', () => {
  test('[BH-_shell-002] 로그인한 일반 화면 — 로고 · 기관명 · 주 메뉴(표준 사전 · 모델 · 결재함 · 관리) · 검색 · 바구니 · 알림 · 사용자 버튼', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tadm');
    for (const path of ['/', '/dictionary', '/approvals']) {
      await open(p, path);
      const b = bar(p);
      await expect(b.getByRole('link', { name: 'NeoDB 홈' })).toBeVisible();
      await expect(b.getByText('한국데이터진흥원', { exact: true })).toBeVisible();
      await expect(mainMenu(p).getByRole('button', { name: '표준 사전' })).toBeVisible();
      await expect(mainMenu(p).getByRole('link', { name: '모델', exact: true })).toBeVisible();
      await expect(mainMenu(p).getByRole('link', { name: /^결재함/ })).toBeVisible();
      await expect(mainMenu(p).getByRole('button', { name: '관리' })).toBeVisible();
      await expect(b.getByRole('button', { name: '전체 검색 (Ctrl+K)' })).toBeVisible();
      await expect(b.getByRole('button', { name: /^알림/ })).toBeVisible();
      await expect(userBtn(p)).toBeVisible();
    }
    // 바구니는 dict.request가 있는 사용자(목업 can('dict.request') — Admin은 없음, BH-_shell-029)
    const d = await pageAs(browser, baseURL, 'tda');
    await open(d, '/');
    await expect(bar(d).getByRole('link', { name: /^표준 사전 바구니/ })).toBeVisible();
    await expect(bar(d).getByRole('button', { name: /^알림/ })).toBeVisible();
    await closePages(p, d);
  });

  test('[BH-_shell-003] 지금 화면이 속한 메뉴 계열이 켜진다 — 사전 계열 = 표준 사전, 시스템 · 모델 = 모델, 결재함 = 결재함, 설정 · 감사 로그 = 관리', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tadm');
    const cases: Array<[string, () => ReturnType<Page['getByRole']>]> = [
      ['/dict-history', () => mainMenu(p).getByRole('button', { name: '표준 사전' })],
      ['/std-common', () => mainMenu(p).getByRole('button', { name: '표준 사전' })],
      ['/system', () => mainMenu(p).getByRole('link', { name: '모델', exact: true })],
      ['/approvals', () => mainMenu(p).getByRole('link', { name: /^결재함/ })],
      ['/settings', () => mainMenu(p).getByRole('button', { name: '관리' })],
      ['/audit', () => mainMenu(p).getByRole('button', { name: '관리' })],
    ];
    for (const [path, el] of cases) {
      await open(p, path);
      await expect(el(), path).toHaveAttribute('aria-current', /page|true/);
      await expect(el(), path).toHaveClass(/\bon\b/);
      // 다른 계열은 꺼져 있다
      const others = mainMenu(p).locator('.tm.on');
      await expect(others, `${path} 켜진 메뉴는 하나`).toHaveCount(1);
    }
    await closePages(p);
  });

  test('[BH-_shell-005] 판단 대기 후보가 있으면 ‘후보 큐’ 옆 대기 건수', async ({ browser, baseURL }) => {
    // 목업 app.js 3585줄 ‘후보 큐’ 항목 안 .mcount = 대기 후보 수(0이면 없음). 후보는 모델러가 API로 등록한다
    const adm = await apiAs(baseURL!, 'tadm');
    const post = async (c: APIRequestContext, url: string, data: object) => {
      const r = await c.post(url, { headers: { 'Idempotency-Key': randomUUID() }, data });
      const t = await r.text();
      expect(r.status(), `${url} — ${t}`).toBeLessThan(300);
      return JSON.parse(t) as { id: string };
    };
    if (!(await adm.get('/api/v1/systems/ERP')).ok()) await post(adm, '/api/v1/systems', { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' });
    const { id: areaId } = await post(adm, '/api/v1/systems/ERP/areas', { name: `셸후보${Date.now() % 100000}` });
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const btn = mainMenu(p).getByRole('button', { name: '표준 사전' });
    const link = mainMenu(p).getByRole('link', { name: /^후보 큐/ });
    const openCount = async () => ((await (await p.request.get('/api/v1/candidates?state=open&limit=1')).json()) as { counts: { open: number } }).counts.open;
    expect(await openCount(), '전제 — 처음에는 대기 후보 없음').toBe(0);
    await Promise.all([p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/candidates'), btn.click()]);
    await expect(link).toHaveText('후보 큐');
    await p.keyboard.press('Escape');
    const tmod = await apiAs(baseURL!, 'tmod');
    const items = ['가', '나'].map((x) => ({ kind: 'word', name: `셸후보${x}`, places: [{ areaId, ver: 1, entId: 'e-s', entName: '셸', attrId: `a-${x}`, attrName: `셸후보${x}` }] }));
    await post(tmod, '/api/v1/candidates', { items });
    expect(await openCount()).toBe(2);
    await btn.click();
    await expect(link.locator('.mcount')).toHaveText('2');
    await Promise.all([adm.dispose(), tmod.dispose()]);
    await closePages(p);
  });

  test('[BH-_shell-008][BH-_shell-010] 결재함 옆 내 차례 건수(읽기 이름 ‘결재함 내 차례 N건’), 화면 안에서 승인하면 새로고침 없이 숫자 · 기한 넘김 점을 다시 센다', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    await mkDoc(tmod, '셸 결재함 숫자 시험 1');
    await mkDoc(tmod, '셸 결재함 숫자 시험 2');
    const tda = await apiAs(baseURL!, 'tda');
    const mine = (await listBox(tda, 'queue')).filter((d) => d.myTurn);
    expect(mine.length, '전제 — DA 내 차례 문서').toBeGreaterThanOrEqual(2);
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    // 기한 넘김 점 = 내 차례 중 하나라도 기한을 넘겼는가(화면 규칙 그대로 시험 쪽에서 계산)
    await expectApprBadge(p, mine.length, mine.some((d) => isLate(d, Date.now())));
    // 화면 안에서 승인 → 숫자 · 점을 새로고침 없이 다시 센다
    await approveInScreen(p, mine[0]!.id);
    const after = (await listBox(tda, 'queue')).filter((d) => d.myTurn);
    expect(after.length, '승인 뒤 API 내 차례').toBe(mine.length - 1);
    await expectApprBadge(p, after.length, after.some((d) => isLate(d, Date.now())));
    await Promise.all([tmod.dispose(), tda.dispose()]);
    await closePages(p);
  });

  test('[BH-_shell-009][BH-_shell-010] 내 차례 결재 중 기한을 넘긴 것이 있으면 빨간 점(툴팁) · 읽기 이름 ‘, 기한 넘김 있음’, 승인하면 점이 사라진다', async ({ browser, baseURL }) => {
    // 기한은 화면이 브라우저 날짜로 계산한다(apprRules docLate — 신청 3일 뒤). 신청 시각은 서버가 정하므로 브라우저 시계를 4일 앞당긴다
    const tmod = await apiAs(baseURL!, 'tmodin');
    const x = await mkDoc(tmod, '셸 기한 넘김 시험');
    const tda = await apiAs(baseURL!, 'tda');
    // 전제 — 내 차례가 이 문서 하나만 남도록 앞 시험들이 남긴 내 차례 문서를 API로 승인해 넘긴다
    for (let pass = 0; pass < 5; pass++) {
      const rest = (await listBox(tda, 'queue')).filter((d) => d.myTurn && d.id !== x.id);
      if (!rest.length) break;
      for (const d of rest) {
        const r = await tda.post(`/api/v1/approvals/${d.id}/approve`, { headers: { 'If-Match': String(d.rev), 'Idempotency-Key': randomUUID() }, data: {} });
        expect(r.status(), `${d.id} 승인 — ${await r.text()}`).toBe(200);
      }
    }
    const mine = (await listBox(tda, 'queue')).filter((d) => d.myTurn);
    expect(mine.map((d) => d.id), '전제 — 내 차례 = 이 문서 하나').toEqual([x.id]);
    // 지금 날짜 = 기한 안 → 숫자만, 점 없음
    const now = await pageAs(browser, baseURL, 'tda');
    await open(now, '/');
    await expectApprBadge(now, 1, false);
    // 4일 뒤 날짜 = 기한 넘김 → 빨간 점 · 툴팁 · 읽기 이름
    const p = await pageAs(browser, baseURL, 'tda');
    const later = Date.now() + 4 * DAY;
    expect(isLate(mine[0]!, later), '시험 쪽 계산도 기한 넘김').toBe(true);
    await p.clock.setFixedTime(later);
    await open(p, '/');
    await expectApprBadge(p, 1, true);
    // 화면 안에서 승인 → 새로고침 없이 숫자 · 점이 사라진다
    await approveInScreen(p, x.id);
    const after = (await listBox(tda, 'queue')).filter((d) => d.myTurn);
    await expectApprBadge(p, after.length, after.some((d) => isLate(d, later)));
    expect(after.length, '승인 뒤 내 차례 없음').toBe(0);
    await Promise.all([tmod.dispose(), tda.dispose()]);
    await closePages(now, p);
  });

  test('[BH-_shell-011][BH-_shell-013][BH-_shell-014] 관리 메뉴는 권한을 따른다 — settings · users = 드롭다운(설정 · 감사 로그), audit.view만 = ‘감사 로그’ 단일 링크, 모두 없음 = 메뉴 없음', async ({ browser, baseURL }) => {
    const a = await pageAs(browser, baseURL, 'tadm');
    await open(a, '/');
    const admin = mainMenu(a).getByRole('button', { name: '관리' });
    await admin.click();
    const drop = a.locator(`[id="${await admin.getAttribute('aria-controls')}"]`);
    await expect(drop.getByRole('link', { name: '설정', exact: true })).toHaveAttribute('href', '/settings');
    await expect(drop.getByRole('link', { name: '감사 로그', exact: true })).toHaveAttribute('href', '/audit');
    const u = await pageAs(browser, baseURL, 'taud');
    await open(u, '/');
    await expect(mainMenu(u).getByRole('link', { name: '감사 로그', exact: true })).toHaveAttribute('href', '/audit');
    await expect(mainMenu(u).getByRole('button', { name: '관리' })).toHaveCount(0);
    const v = await pageAs(browser, baseURL, 'tview');
    await open(v, '/');
    await expect(mainMenu(v).getByRole('button', { name: '관리' })).toHaveCount(0);
    await expect(mainMenu(v).getByRole('link', { name: '감사 로그', exact: true })).toHaveCount(0);
    await closePages(a, u, v);
  });

  test('[BH-_shell-015][BH-_shell-016][BH-_shell-017][BH-_shell-018] 드롭다운 — ↓로 열고 첫 항목, ↑ ↓ Home End 순환, Esc 닫고 단추로, 바깥 클릭 · 포커스 이탈이면 닫힘', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tadm');
    await open(p, '/');
    const btn = mainMenu(p).getByRole('button', { name: '표준 사전' });
    const drop = p.locator(`[id="${await btn.getAttribute('aria-controls')}"]`);
    const items = drop.locator('.mi');
    const n = await (async () => {
      await btn.focus();
      await p.keyboard.press('ArrowDown');
      await expect(btn).toHaveAttribute('aria-expanded', 'true');
      await expect(items.first()).toBeFocused();
      return items.count();
    })();
    expect(n).toBeGreaterThan(3);
    await p.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await p.keyboard.press('End');
    await expect(items.nth(n - 1)).toBeFocused();
    await p.keyboard.press('ArrowDown');
    await expect(items.first(), '끝에서 ↓ = 처음으로').toBeFocused();
    await p.keyboard.press('ArrowUp');
    await expect(items.nth(n - 1), '처음에서 ↑ = 끝으로').toBeFocused();
    await p.keyboard.press('Home');
    await expect(items.first()).toBeFocused();
    await p.keyboard.press('Escape');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await expect(btn).toBeFocused();
    // 바깥 클릭
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await p.locator('#content').click({ position: { x: 600, y: 400 } });
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    // 포커스가 메뉴 밖으로 — 마지막 항목에서 Tab
    await btn.focus();
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('End');
    await p.keyboard.press('Tab');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await closePages(p);
  });

  test('[BH-_shell-019][BH-_shell-020] 검색 단추 · Ctrl+K → 전체 검색 창, 검색어 입력에 포커스 · 빈 칸', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/dictionary');
    await bar(p).getByRole('button', { name: '전체 검색 (Ctrl+K)' }).click();
    const dlg = p.getByRole('dialog', { name: '전체 검색' });
    await expect(dlg).toBeVisible();
    const q = dlg.getByRole('searchbox', { name: '검색어' });
    await expect(q).toBeFocused();
    await expect(q).toHaveValue('');
    await q.fill('고객');
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await p.keyboard.press('Control+k');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole('searchbox', { name: '검색어' }), '다시 열면 빈 칸').toHaveValue('');
    await expect(dlg.getByRole('searchbox', { name: '검색어' })).toBeFocused();
    await closePages(p);
  });

  test('[BH-_shell-027][BH-_shell-028][BH-_shell-029] 바구니 — dict.request면 아이콘(툴팁 ‘사전 바구니 N건’), 누르면 바구니 열린 사전, 권한 없으면 아이콘 없음', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tmodin');
    await open(p, '/');
    const b = bar(p).locator('#btn-basket');
    await expect(b).toHaveAttribute('title', '사전 바구니 0건');
    await expect(b.locator('.dot'), '빈 바구니는 점 없음').toHaveCount(0);
    await b.click();
    await expect(p).toHaveURL(/\/dictionary\?basket=1/);
    // 바구니는 이 브라우저(사용자별) 저장소 — 다른 탭이 두 건을 담은 것처럼 저장소에 쓰면 상단 바가 따라간다(BH-dictionary-012와 같은 통로, DB 아님)
    await p.evaluate(() => {
      const items = [0, 1].map((i) => ({ key: `shell-${i}`, kind: 'word', op: 'add', name: `셸바구니${i}`, abbr: `SB${i}` }));
      const k = 'neodb-basket-tmodin';
      const v = JSON.stringify({ items, reason: '', dupWhy: '', at: '' });
      localStorage.setItem(k, v);
      window.dispatchEvent(new StorageEvent('storage', { key: k, newValue: v }));
    });
    await expect(b).toHaveAttribute('title', '사전 바구니 2건');
    await expect(b.locator('.dot')).toHaveText('2');
    await expect(b).toHaveAttribute('href', '/dictionary?basket=1');
    const v = await pageAs(browser, baseURL, 'tview');
    await open(v, '/');
    await expect(bar(v).locator('#btn-basket')).toHaveCount(0);
    await closePages(p, v);
  });
});

/* ═════════════ 2. 사용자 메뉴 · 제품 정보 · 단축키 ═════════════ */
test.describe('사용자 메뉴 · 제품 정보 · 단축키', () => {
  test('[BH-_shell-039][BH-_shell-050] 아바타 → 사용자 메뉴(이름 · 역할 배지 · 첫 항목 포커스), 하단에 ‘NeoDB {버전} · build {빌드}’', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    await expect(userBtn(p)).toHaveAttribute('aria-label', '사용자 메뉴 · 시험 DA');
    const m = await openUserMenu(p);
    await expect(m.locator('.who b')).toHaveText('시험 DA');
    await expect(m.locator('.who .badge')).toHaveText(['DA']);
    await expect(m.getByRole('menuitem').first()).toBeFocused();
    await expect(m.getByRole('menuitem').first()).toHaveText('마이페이지');
    await expect(m.locator('.ver')).toHaveText(/^NeoDB \S+ · build \S+$/);
    await closePages(p);
  });

  test('[BH-_shell-039] 사용자 메뉴 머리에 소속 · 메일', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const m = await openUserMenu(p);
    await expect(m.locator('.who .caption')).toHaveText(/^시험 · tda@\S+$/);
    await closePages(p);
  });

  test('[MO-53][BH-_shell-040][BH-_shell-045][BH-_shell-048] 이번 버전을 안 봤으면 새 기능 점 · 배지 → ‘제품 정보’ 창(제품 · 버전 · 빌드 · 배포 환경 · 사전 기준 · 릴리스 노트 · 라이선스 · 지원)을 열면 사라짐, X · 닫기 · Esc로 닫힘', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tmodin');
    await open(p, '/');
    await expect(userBtn(p).locator('.newdot')).toHaveAttribute('title', '새 기능');
    let m = await openUserMenu(p);
    const about = m.getByRole('menuitem', { name: /^제품 정보/ });
    await expect(about.locator('.badge')).toHaveText('새 기능');
    await about.click();
    const dlg = p.getByRole('dialog', { name: '제품 정보' });
    await expect(dlg).toBeVisible();
    const kv = dlg.locator('dl.kv');
    await expect(kv.locator('dt')).toHaveText(['제품', '버전', '빌드', '배포 환경', '사전 기준', '기관']);
    await expect(kv).toContainText('NeoDB — 웹 데이터 모델러 · 데이터 표준 사전');
    await expect(kv.locator('dd').nth(4)).toHaveText(/^공통표준 \d+차\(\d{4}\.\d{2}\)/);
    await expect(kv.locator('dd').nth(5)).toHaveText('한국데이터진흥원');
    // 버전 · 빌드 · 배포 환경 — 값이 비어 있지 않음(버전은 x.y.z, 빌드는 해시 또는 dev)
    const ver = (await kv.locator('dd').nth(1).innerText()).trim();
    expect(ver, '버전').toMatch(/^\d+\.\d+\.\d+/);
    await expect(kv.locator('dd').nth(2), '빌드').toHaveText(/^\s*\S+\s*$/);
    await expect(kv.locator('dd').nth(3), '배포 환경').toHaveText(/\S/);
    for (const t of [/^릴리스 노트 · /, /^오픈소스 라이선스$/, /^지원$/]) await expect(dlg.locator('.section-t').filter({ hasText: t })).toBeVisible();
    // 릴리스 노트 제목은 지금 버전 · 본문은 항목이 있고 비어 있지 않음
    await expect(dlg.locator('.section-t').filter({ hasText: /^릴리스 노트 · / })).toHaveText(`릴리스 노트 · ${ver}`);
    const notes = dlg.locator('.section-t').filter({ hasText: /^릴리스 노트 · / }).locator('xpath=following-sibling::*[1]').locator('li');
    expect(await notes.count(), '릴리스 노트 항목').toBeGreaterThan(0);
    for (const li of await notes.all()) await expect(li).toHaveText(/\S/);
    // 라이선스 본문 — 쓰는 오픈소스 이름(라이선스) 목록 + [전문 보기]
    const lic = dlg.locator('.section-t').filter({ hasText: /^오픈소스 라이선스$/ }).locator('xpath=following-sibling::*[1]');
    await expect(lic).toHaveText(/\S+ \((MIT|Apache-2\.0|EPL-2\.0|OFL-1\.1|BSD[^)]*)\)/);
    await expect(lic.getByRole('link', { name: '전문 보기' })).toBeVisible();
    await expect(dlg).toContainText('데이터정책팀 · 내선 1234 · neodb@kda.go.kr');
    await dlg.locator('.m-head').getByRole('button', { name: '닫기' }).click(); // X
    await expect(dlg).toBeHidden();
    await expect(userBtn(p).locator('.newdot'), '본 뒤 점 사라짐').toHaveCount(0);
    m = await openUserMenu(p);
    await expect(m.getByRole('menuitem', { name: /^제품 정보/ }).locator('.badge')).toHaveCount(0);
    await m.getByRole('menuitem', { name: /^제품 정보/ }).click();
    await expect(dlg).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await (await openUserMenu(p)).getByRole('menuitem', { name: /^제품 정보/ }).click();
    await dlg.locator('.m-foot').getByRole('button', { name: '닫기' }).click();
    await expect(dlg).toBeHidden();
    // 다시 열어도(새로고침) 점 없음 — 사용자별 저장
    await p.reload();
    await expect(userBtn(p)).toBeVisible();
    await expect(userBtn(p).locator('.newdot')).toHaveCount(0);
    await closePages(p);
  });

  test('[BH-_shell-045] 사전 기준에 ‘기관 사전 제정 N차’', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    const st = (await (await p.request.get('/api/v1/publication-state')).json()) as { round: number };
    expect(Number.isInteger(st.round), '제정 차수').toBe(true);
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: /^제품 정보/ }).click();
    const dd = p.getByRole('dialog', { name: '제품 정보' }).locator('dl.kv dd').nth(4);
    await expect(dd).toHaveText(new RegExp(`^공통표준 \\d+차\\(\\d{4}\\.\\d{2}\\) · 기관 사전 제정 ${st.round}차$`));
    await closePages(p);
  });

  test('[BH-_shell-046][BH-_shell-047] 제품 정보 — ‘전문 보기’ → 토스트 ‘라이선스 전문을 엽니다’, ‘버전 정보 복사’ → 토스트 ‘버전 정보를 복사했습니다’', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: /^제품 정보/ }).click();
    const dlg = p.getByRole('dialog', { name: '제품 정보' });
    await dlg.getByRole('link', { name: '전문 보기' }).click();
    await expect(p.locator('#toasts .toast').last()).toContainText('라이선스 전문을 엽니다');
    await dlg.getByRole('button', { name: '버전 정보 복사' }).click();
    await expect(p.locator('#toasts .toast').last()).toContainText('버전 정보를 복사했습니다');
    await closePages(p);
  });

  test('[BH-_shell-041] 사용자 메뉴 ‘마이페이지’ · ‘내 신청’(진행 중 N) · ‘알림 설정’ → mypage · #mine · #notify', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    await mkDoc(tmod, '셸 내 신청 시험');
    const all = await listBox(tmod, 'mine');
    const live = all.filter((d) => ['da', 'biz', 'final'].includes(d.step)).length;
    const fix = all.filter((d) => ['rejected', 'withdrawn'].includes(d.step)).length;
    expect(live).toBeGreaterThan(0);
    const p = await pageAs(browser, baseURL, 'tmodin');
    await open(p, '/');
    let m = await openUserMenu(p);
    await expect(m.getByRole('menuitem', { name: /^내 신청/ })).toHaveText(`내 신청 진행 중 ${live}${fix ? ` · 보완 필요 ${fix}` : ''}`);
    await m.getByRole('menuitem', { name: /^내 신청/ }).click();
    await expect(p).toHaveURL(/\/mypage#mine$/);
    m = await openUserMenu(p);
    await m.getByRole('menuitem', { name: '알림 설정' }).click();
    await expect(p).toHaveURL(/\/mypage#notify$/);
    await p.goto('/');
    m = await openUserMenu(p);
    await m.getByRole('menuitem', { name: '마이페이지' }).click();
    await expect(p).toHaveURL(/\/mypage$/);
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-041] ‘내 신청’ · ‘알림 설정’ → 마이페이지가 그 탭을 골라 열고 그 내용(내 신청 목록 · 알림 설정)을 보인다', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const mine = await mkDoc(tmod, '셸 내 신청 탭 시험');
    const all = await listBox(tmod, 'mine');
    const n = (...s: string[]) => all.filter((d) => s.includes(d.step)).length;
    const p = await pageAs(browser, baseURL, 'tmodin');
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: /^내 신청/ }).click();
    await expect(p.getByRole('tab', { name: '내 신청' })).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#mine-sum')).toHaveText(`내 신청 ${all.length}건 · 진행 중 ${n('da', 'biz', 'final')} · 보완 필요 ${n('rejected', 'withdrawn')} · 완료 ${n('done')} · 최근 신청 순`);
    const row = p.locator('#mine-body tr').filter({ hasText: mine.id });
    await expect(row).toContainText('사전 신청');
    await expect(row).toContainText('셸 내 신청 탭 시험');
    await expect(row).toContainText('DA 승인');
    await expect(p.getByRole('link', { name: '결재함 › 내 신청에서 모두 보기' })).toHaveAttribute('href', '/approvals?box=mine');
    await row.getByRole('link', { name: /열기$/ }).click();
    await expect(p).toHaveURL(new RegExp(`/approvals\\?.*${mine.id}`));
    await (await openUserMenu(p)).getByRole('menuitem', { name: '알림 설정' }).click();
    await expect(p.getByRole('tab', { name: /^알림 설정/ })).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#nt-body')).toContainText('결재 요청');
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-042][BH-_shell-077] 테마 라이트 · 다크 · 시스템 — 바로 바뀌고 저장(다른 화면 · 다음 방문 유지), 고른 값 강조', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const html = p.locator('html');
    let m = await openUserMenu(p);
    const seg = () => userMenu(p).getByRole('group', { name: '테마' });
    await expect(seg().getByRole('button', { name: '라이트' })).toHaveAttribute('aria-pressed', 'true');
    await seg().getByRole('button', { name: '다크' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await expect(seg().getByRole('button', { name: '다크' })).toHaveAttribute('aria-pressed', 'true');
    await expect(seg().getByRole('button', { name: '다크' })).toHaveClass(/\bon\b/);
    await open(p, '/approvals');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await p.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await p.emulateMedia({ colorScheme: 'light' });
    m = await openUserMenu(p);
    await m.getByRole('group', { name: '테마' }).getByRole('button', { name: '시스템' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await p.emulateMedia({ colorScheme: 'dark' });
    await expect(html, '시스템 = OS 설정을 따른다').toHaveAttribute('data-theme', 'dark');
    await closePages(p);
  });

  test('[BH-_shell-077] 마이페이지에서 고른 표 밀도(촘촘 32 · 기본 36 · 넓게 44)가 모든 화면에', async () => {
    test.fixme(true, 'P4 배정 화면 필요 — 표 밀도를 고르는 마이페이지 ‘환경’ 탭은 BH-mypage-052(P4)다. 셸은 저장 값(neodb-density)을 문서 data-density로 이미 단다(prefs · PrefsApply). 환경 탭이 생기면 푼다');
  });

  test('[PN-54][BH-_shell-043][BH-_shell-052][BH-_shell-048] ‘단축키 ?’ → 메뉴 닫고 단축키 창, ‘한 글자 단축키(V·E·R·M) 사용’을 끄면 저장(키 하나), 닫기', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const m = await openUserMenu(p);
    await m.getByRole('menuitem', { name: /^단축키/ }).click();
    await expect(userMenu(p)).toBeHidden();
    const dlg = p.getByRole('dialog', { name: '단축키' });
    await expect(dlg).toBeVisible();
    const single = dlg.getByRole('checkbox', { name: /한 글자 단축키\(V·E·R·M\) 사용/ });
    await expect(single).toBeChecked();
    await single.uncheck();
    expect(await p.evaluate(() => localStorage.getItem('neodb-single-keys'))).toBe('0');
    await dlg.locator('.m-foot').getByRole('button', { name: '닫기' }).click();
    await expect(dlg).toBeHidden();
    await expect(userBtn(p), '닫으면 사용자 단추로 포커스').toBeFocused();
    await p.reload();
    await expect(userBtn(p)).toBeVisible();
    await p.locator('#content').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('Shift+?');
    await expect(dlg.getByRole('checkbox', { name: /한 글자 단축키/ }), '저장 유지').not.toBeChecked();
    await closePages(p);
  });

  test('[BH-_shell-044] ‘도움말’ → 토스트 ‘도움말 문서를 새 탭으로 엽니다’', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: '도움말' }).click();
    await expect(p.locator('#toasts .toast').last()).toContainText('도움말 문서를 새 탭으로 엽니다');
    await closePages(p);
  });

  test('[BH-_shell-049] ‘로그아웃’ → 로그아웃 안내(error?code=logout, 셸 없음)', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tview');
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: '로그아웃' }).click();
    await expect(p).toHaveURL(/\/error\?code=logout/);
    await expect(p.getByRole('banner')).toHaveCount(0);
    await closePages(p);
  });

  test('[PN-54][BH-_shell-051] ? 키(입력 칸 밖 · 화면 안내 없는 화면) → 단축키 창(공통 · 모델 캔버스 표), 입력 칸 안에서는 열리지 않음', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    await p.locator('#content').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('Shift+?');
    const dlg = p.getByRole('dialog', { name: '단축키' });
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('td b', { hasText: '공통' })).toBeVisible();
    await expect(dlg.locator('td b', { hasText: '모델 캔버스' })).toBeVisible();
    await expect(dlg.getByRole('row', { name: /단축키 도움말/ })).toBeVisible();
    await expect(dlg.getByRole('row', { name: /선택 · 엔터티 · 관계 · 메모 도구/ })).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await bar(p).getByRole('button', { name: '전체 검색 (Ctrl+K)' }).click();
    await p.getByRole('dialog', { name: '전체 검색' }).getByRole('searchbox').press('Shift+?');
    await expect(dlg, '입력 칸 안의 ?는 글자').toHaveCount(0);
    await closePages(p);
  });
});

/* ═════════════ 3. 화면 안내 · 사전 탭 줄 ═════════════ */
test.describe('화면 안내 · 사전 화면 탭 줄', () => {
  test('[BH-_shell-053][BH-_shell-054][BH-_shell-055] 사전 · 감사 · 설정 · 마이페이지 — [화면 안내](기본 접힘) → 펼침(사용자 · 화면별 기억), ?로 접고 펴기, Esc · 접기 → 단추로 포커스', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tadm');
    for (const path of ['/dict-history', '/dictionary', '/audit', '/settings', '/mypage']) {
      await open(p, path);
      const b = p.locator('#content').getByRole('button', { name: '화면 안내', exact: true });
      await expect(b, path).toBeVisible();
      await expect(b, `${path} 기본 접힘`).toHaveAttribute('aria-expanded', 'false');
    }
    await open(p, '/dict-history');
    const btn = p.locator('.dtabs').getByRole('button', { name: '화면 안내', exact: true });
    const panel = p.getByRole('region', { name: '변경 내역 화면 안내' });
    await expect(panel).toBeHidden();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.pg-d')).toHaveText('결재로 사전에 반영된 변경 기록입니다. 누가 · 언제 · 무엇을 바꿨는지 봅니다.');
    await expect(panel.locator('.pg-steps li')).toHaveCount(3);
    await expect(panel.locator('.pg-meta')).toContainText('언제');
    await expect(panel.getByRole('link', { name: '진행 중인 신청 → 결재함' })).toHaveAttribute('href', '/approvals');
    // 화면별 · 사용자별 기억
    await p.reload();
    await expect(p.getByRole('region', { name: '변경 내역 화면 안내' })).toBeVisible();
    await open(p, '/audit');
    await expect(p.locator('#content').getByRole('button', { name: '화면 안내', exact: true }), '다른 화면은 그대로 접힘').toHaveAttribute('aria-expanded', 'false');
    await open(p, '/dict-history');
    // 패널 안 Esc → 접고 단추로
    await p.getByRole('region', { name: '변경 내역 화면 안내' }).getByRole('button', { name: '화면 안내 접기' }).focus();
    await p.keyboard.press('Escape');
    await expect(p.getByRole('region', { name: '변경 내역 화면 안내' })).toBeHidden();
    await expect(btn).toBeFocused();
    // ?(입력 칸 밖) → 펼치고 [접기]에 포커스, [접기] → 단추로
    await p.keyboard.press('Shift+?');
    await expect(p.getByRole('region', { name: '변경 내역 화면 안내' })).toBeVisible();
    await expect(p.getByRole('button', { name: '화면 안내 접기' })).toBeFocused();
    await expect(p.getByRole('dialog', { name: '단축키' }), '안내가 있는 화면의 ?는 안내가 먼저').toHaveCount(0);
    await p.getByRole('button', { name: '화면 안내 접기' }).click();
    await expect(p.getByRole('region', { name: '변경 내역 화면 안내' })).toBeHidden();
    await expect(btn).toBeFocused();
    // 탭이 있는 화면 — 탭을 바꾸면 그 탭의 안내
    await open(p, '/mypage');
    await p.locator('#content').getByRole('button', { name: '화면 안내', exact: true }).click();
    await expect(p.getByRole('region', { name: '마이페이지 · 프로필 화면 안내' })).toBeVisible();
    await p.getByRole('tab', { name: '보안' }).click();
    await expect(p.getByRole('region', { name: '마이페이지 · 보안 화면 안내' })).toBeVisible();
    await closePages(p);
  });

  test('[BH-_shell-053] 결재함 화면 안내 단추', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/approvals');
    const btn = p.locator('#content .page-header').getByRole('button', { name: '화면 안내', exact: true });
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    // 머리 오른쪽 끝(목업 app.js 3618 ~ 3621줄 — 머리의 마지막 요소)
    const [h, b] = await Promise.all([p.locator('#content .page-header').boundingBox(), btn.boundingBox()]);
    expect(h!.x + h!.width - (b!.x + b!.width), '머리 오른쪽 끝').toBeLessThan(40);
    await btn.click();
    const panel = p.getByRole('region', { name: '결재함 화면 안내' });
    await expect(panel).toBeVisible();
    await expect(panel.locator('.pg-steps li').first()).toBeVisible();
    // 펼친 화면만 펼친 채 유지
    await p.reload();
    await expect(panel).toBeVisible();
    await closePages(p);
  });

  test('[BH-_shell-056] 사전 계열 화면 — 머리 아래 사전 화면 탭 줄(구분선 묶음), 지금 화면 강조, 업로드 이력은 사전 엑셀 일괄 묶음', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/dict-history');
    const nav = p.getByRole('navigation', { name: '표준 사전 화면' });
    await expect(nav.getByRole('link')).toHaveText(['통합 검색', '사전 엑셀 일괄', '직접 등록', '후보 큐', '변경 내역', '도메인 그룹 · 분류', '데이터 타입 · 축약명', '공통표준 · 행정표준코드', '검수 기준']);
    await expect(nav.locator('.dsep')).toHaveCount(3);
    await expect(nav.getByRole('link', { name: '변경 내역' })).toHaveAttribute('aria-current', 'page');
    expect(await p.evaluate(() => document.querySelector('#content .page-header')?.nextElementSibling?.matches('nav.dtabs') ?? false), '머리 바로 아래').toBe(true);
    await nav.getByRole('link', { name: '통합 검색' }).click();
    await expect(p).toHaveURL(/\/dictionary/);
    await expect(p.getByRole('navigation', { name: '표준 사전 화면' }).getByRole('link', { name: '통합 검색' })).toHaveAttribute('aria-current', 'page');
    await open(p, '/uploads');
    await expect(p.getByRole('navigation', { name: '표준 사전 화면' }).getByRole('link', { name: '사전 엑셀 일괄' })).toHaveAttribute('aria-current', 'page');
    await closePages(p);
  });
});

/* ═════════════ 4. 셸 표시 · 세션 · 다른 탭 · 토스트 · 돌아가기 ═════════════ */
async function loginOtherTab(p: Page, id: string): Promise<Page> {
  const q = await p.context().newPage();
  await q.goto('/login');
  await q.getByLabel('ID', { exact: true }).fill(id);
  await q.getByLabel('비밀번호', { exact: true }).fill(testPassword());
  await q.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(q.getByRole('banner')).toBeVisible();
  return q;
}

test.describe('셸 표시 · 세션 · 다른 탭 · 토스트', () => {
  test('[BH-_shell-057][BH-_shell-058] login · error?code=logout · expired는 상단 바 없이 본문만, 그 밖의 오류(403 · 404 · 500 · 점검)는 로그인 상단 바와 함께', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    for (const code of ['404', '403', '500', 'maint']) {
      await p.goto(`/error?code=${code}`);
      await expect(p.getByRole('banner'), `error?code=${code}`).toBeVisible();
      await expect(userBtn(p)).toBeVisible();
    }
    for (const path of ['/error?code=expired', '/error?code=logout', '/login']) {
      const ctx = await browser.newContext({ baseURL });
      const q = await ctx.newPage();
      await q.goto(path);
      await expect(q.getByRole('heading', { level: 1 }).first(), path).toBeVisible();
      await expect(q.getByRole('banner'), path).toHaveCount(0);
      await expect(q.getByRole('navigation', { name: '모델 트리' })).toHaveCount(0);
      await ctx.close();
    }
    await closePages(p);
  });

  test('[BH-_shell-060] 계정 사용 기한이 지났으면 login?expired=1로, 모든 권한 거부', async ({ browser, baseURL }) => {
    const adm = await apiAs(baseURL!, 'tadm');
    const p = await pageAs(browser, baseURL, 'taud');
    const api = await apiAs(baseURL!, 'taud'); // 같은 계정의 다른 세션
    const cur = ((await (await adm.get('/api/v1/users?q=taud')).json()) as { items: Array<{ id: string; until: string }> }).items.find((u) => u.id === 'taud')!;
    const setUntil = async (until: string) => {
      const r = await adm.patch('/api/v1/users/taud', { data: { until } });
      expect(r.status(), await r.text()).toBe(200);
    };
    try {
      await open(p, '/');
      await setUntil('2020-01-31');
      await p.goto('/dictionary');
      await expect(p).toHaveURL(/\/login\?(?=.*expired=1)(?!.*revoked)/);
      // 모든 권한 거부 — 같은 계정의 다른 세션도 · 다시 물어도 · 새 로그인도
      for (const path of ['/api/v1/auth/me', '/api/v1/approvals', '/api/v1/auth/me']) {
        const r = await api.get(path);
        expect([r.status(), ((await r.json()) as { code: string }).code], path).toEqual([401, 'SESSION_EXPIRED']);
      }
      const again = await p.request.post('/api/v1/auth/login', { data: { id: 'taud', password: testPassword() } });
      expect([again.status(), ((await again.json()) as { code: string }).code]).toEqual([401, 'AUTH_ACCOUNT_EXPIRED']);
    } finally {
      await setUntil(cur.until);
      await api.dispose();
      await adm.dispose();
      await closePages(p);
    }
  });

  test('[BH-_shell-061] 입력 없이 25분 → 닫힐 때까지 남는 만료 5분 전 알림 + [계속 쓰기](누르거나 아무 입력 → ‘세션을 이어 갑니다’), 30분 → error?code=expired&from=<만료 순간 주소>', async ({ browser, baseURL }) => {
    const WARN = '5분 뒤 세션이 끝납니다 — 25분 동안 입력이 없었습니다. 계속 쓰려면 [계속 쓰기]를 누르세요(아무 입력이나 해도 이어집니다).';
    const KEEP = '세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다';
    const p = await pageAs(browser, baseURL, 'tda');
    try {
      // 브라우저 시계만 앞으로 돌린다(서버 세션 시간은 그대로) — 목업 시연 ?idle= 대신
      await p.clock.install();
      await open(p, '/dictionary');
      const warn = p.getByRole('alert').filter({ hasText: WARN });
      // 세션 만료 알림이 붙는 순간을 문구와 상관없이 모두 기록한다 — 잠깐 떴다가 응답과 함께 닫힌 이른 알림(D-127)도 잡는다(R33)
      await p.evaluate(() => {
        const box = window as unknown as { __idleWarns: string[] };
        box.__idleWarns = [];
        new MutationObserver((ms) => {
          for (const m of ms)
            m.addedNodes.forEach((n) => {
              const t = n.textContent ?? '';
              if (t.includes('세션이 끝납니다')) box.__idleWarns.push(t);
            });
        }).observe(document.body, { childList: true, subtree: true });
      });
      const warnsSeen = () => p.evaluate(() => (window as unknown as { __idleWarns: string[] }).__idleWarns);
      const anyWarn = p.getByRole('alert').filter({ hasText: '세션이 끝납니다' });
      // 입력 기준 25분 전에는 알림 없음 — 확인되지 않은 활동(화면을 연 요청)은 연 뒤 75초 무렵 한 번 조용히 서버에 확인한다(R21 · R31)
      // 재기가 제때 돌게(15초마다) 처음 1분 30초는 시계를 흘린다 — 늦게 돈 타이머(입력 + 5분 뒤)는 자동 확인을 보내지 않는다(R31)
      const confirm = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/me' && r.request().method() === 'GET');
      await p.clock.runFor('01:30');
      expect(await warnsSeen(), '확인 요청을 보내는 동안 — 문구와 상관없이 알림 없음').toEqual([]);
      expect((await confirm).status(), '확인되지 않은 활동 → 서버 세션 확인').toBe(200);
      await expect(anyWarn, '확인 응답 뒤 — 알림 없음').toHaveCount(0);
      await p.clock.fastForward('23:20');
      await expect(anyWarn, '24분 50초 — 문구와 상관없이 알림 없음').toHaveCount(0);
      expect(await warnsSeen(), '24분 50초까지 한 번도 뜨지 않음(잠깐 떴다 닫힌 알림 포함)').toEqual([]);
      await p.clock.fastForward('00:30');
      await expect(warn).toHaveCount(1);
      // 닫힐 때까지 남는다 — 몇 분이 더 지나도(만료 전)
      await p.clock.fastForward('02:00');
      await expect(warn).toHaveCount(1);
      // [계속 쓰기] = 서버 세션 활동을 갱신하는 인증 요청(나 조회)을 보내고, 성공한 뒤에만 이어 간다고 안내한다(TP4004-01)
      const meOk = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/me' && r.request().method() === 'GET');
      await warn.getByRole('button', { name: '계속 쓰기' }).click();
      expect((await meOk).status(), '[계속 쓰기] → 서버 세션 확인').toBe(200);
      await expect(warn).toHaveCount(0);
      await expect(p.locator('#toasts .toast', { hasText: KEEP })).toHaveCount(1);
      // 다시 25분을 센다 — 아무 키 입력도 [계속 쓰기]와 같다
      await p.clock.fastForward('25:10');
      await expect(warn).toHaveCount(1);
      const meKey = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/me' && r.request().method() === 'GET');
      await p.keyboard.press('Shift');
      expect((await meKey).status(), '알림 중 키 입력 → 서버 세션 확인').toBe(200);
      await expect(warn).toHaveCount(0);
      // 화면 안에서 쿼리 · #이 바뀐 뒤 30분 — 복귀 주소는 만료 순간의 주소
      await p.evaluate(() => history.replaceState(history.state, '', '/dictionary?all=1&q=%EA%B3%A0%EA%B0%9D#more'));
      const at = await p.evaluate(() => location.pathname + location.search + location.hash);
      await p.clock.fastForward('30:10');
      await expect(p).toHaveURL(`/error?code=expired&from=${encodeURIComponent(at)}`, { timeout: 15_000 });
      await expect(p.getByRole('heading', { name: '30분 동안 입력이 없어 세션이 만료됐습니다' })).toBeVisible();
      await expect(p.getByRole('link', { name: '다시 로그인하고 이어서 작업' })).toHaveAttribute('href', `/login?${new URLSearchParams({ expired: '1', from: at }).toString()}`);
      // 서버 세션도 끝났다
      const me = await p.request.get('/api/v1/auth/me');
      expect(me.status(), '만료 뒤 /auth/me').toBe(401);
    } finally {
      await closePages(p);
    }
  });

  test('[BH-_shell-061] 서버 쪽 유휴 만료(401) — [계속 쓰기]의 서버 확인이 401이면 이어 간다는 안내 없이 error?code=expired&from=<그 주소>', async ({ browser, baseURL }) => {
    const WARN = '5분 뒤 세션이 끝납니다';
    const KEEP = '세션을 이어 갑니다 — 다시 25분 동안 입력이 없으면 알립니다';
    const p = await pageAs(browser, baseURL, 'tda');
    try {
      await p.clock.install();
      await open(p, '/dictionary');
      await p.clock.fastForward('25:10');
      const warn = p.getByRole('alert').filter({ hasText: WARN });
      await expect(warn).toHaveCount(1);
      // 서버는 마지막 사용 시각으로 이미 세션을 끝냈다 — 그 뒤의 인증 요청은 401 SESSION_EXPIRED(session.service resolve)
      let meCalls = 0;
      await p.route((u) => u.pathname === '/api/v1/auth/me', (route) => {
        meCalls++;
        return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ code: 'SESSION_EXPIRED', message: '세션이 만료됐습니다' }) });
      });
      await warn.getByRole('button', { name: '계속 쓰기' }).click();
      await expect(p).toHaveURL(`/error?code=expired&from=${encodeURIComponent('/dictionary')}`, { timeout: 15_000 });
      expect(meCalls, '[계속 쓰기] → 서버 세션 확인').toBeGreaterThan(0);
      await expect(p.getByRole('heading', { name: '30분 동안 입력이 없어 세션이 만료됐습니다' })).toBeVisible();
      await expect(p.locator('#toasts .toast', { hasText: KEEP }), '연장되지 않았으니 이어 간다는 안내 없음').toHaveCount(0);
    } finally {
      await closePages(p);
    }
  });

  test('[BH-_shell-061] 같은 세션의 탭들은 마지막 활동을 공유 — 다른 탭에서 작업 중이면 입력 없는 탭이 알리거나 로그아웃하지 않는다(TP4004-02)', async ({ browser, baseURL }) => {
    const WARN = '5분 뒤 세션이 끝납니다';
    const a = await pageAs(browser, baseURL, 'tda');
    try {
      // 두 탭은 같은 브라우저 문맥(같은 세션 쿠키 · 같은 저장소 · 같은 시계)
      await a.clock.install();
      await open(a, '/dictionary');
      const b = await a.context().newPage();
      await open(b, '/');
      // 20분 뒤 a 탭에서만 작업
      await a.clock.fastForward('20:00');
      await a.keyboard.press('Shift');
      // b 탭 기준으로는 입력 없이 26분 · 31분 — a의 활동이 있으니 알림도 만료도 없다
      await a.clock.fastForward('06:00');
      await expect(b.getByRole('alert').filter({ hasText: WARN }), '26분 — 다른 탭에서 작업 중이면 알림 없음').toHaveCount(0);
      await a.clock.fastForward('05:00');
      await b.waitForTimeout(500);
      await expect(b).toHaveURL('/');
      await expect(a).toHaveURL('/dictionary');
      const me = await a.request.get('/api/v1/auth/me');
      expect(me.status(), '서버 세션 유지').toBe(200);
      // 공유 시각(a의 마지막 입력)에서 25분이면 두 탭 모두 알림
      await a.clock.fastForward('14:30');
      await expect(b.getByRole('alert').filter({ hasText: WARN })).toHaveCount(1);
      await expect(a.getByRole('alert').filter({ hasText: WARN })).toHaveCount(1);
    } finally {
      await closePages(a);
    }
  });

  test('[BH-_shell-062][BH-_shell-064] 다른 탭에서 사용자가 바뀜 → 오류 토스트(닫기 전까지 남음 · [닫기] · [새로고침]) 한 번만', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const q = await loginOtherTab(p, 'tmodin');
    const t = p.getByRole('alert').filter({ hasText: '다른 탭에서 사용자가 바뀌었습니다 — 이 화면의 처리 버튼은 새로고침할 때까지 막힙니다' });
    await expect(t).toHaveCount(1);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    await expect(t.getByRole('button', { name: '닫기' })).toBeVisible();
    await p.waitForTimeout(13_000);
    await expect(t, '오류 토스트는 닫기 전까지 남는다').toHaveCount(1);
    // 한 번만 — 다른 탭이 또 그려져도 더 띄우지 않는다
    await q.reload();
    await expect(q.getByRole('banner')).toBeVisible();
    await p.waitForTimeout(500);
    await expect(p.locator('#toasts .toast')).toHaveCount(1);
    await t.getByRole('button', { name: '닫기' }).click();
    await expect(t).toHaveCount(0);
    await closePages(p);
  });

  test('[BH-_shell-063][BH-_shell-064] 다른 탭에서 상태가 바뀜 → 안내 토스트 + [새로고침] 한 번(동작 버튼 = 12초), 일반 토스트는 4초', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const d = await mkDoc(tmod, '셸 다른 탭 시험');
    const tda = await apiAs(baseURL!, 'tda');
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    // 같은 계정의 다른 탭에서 결재 승인(앱의 쓰기)
    const q = await p.context().newPage();
    await q.goto(`/approvals?doc=${d.id}`);
    const pn = q.getByRole('complementary', { name: '결재 문서' });
    await expect(pn.locator('#btn-apr')).toBeEnabled();
    await pn.locator('#btn-apr').click();
    const dlg = q.getByRole('dialog', { name: '승인' });
    await dlg.getByRole('button', { name: /^승인/ }).last().click();
    await expect(dlg).toBeHidden();
    const t = p.getByRole('status').filter({ hasText: '다른 탭에서 상태가 바뀌었습니다 — 최신 상태로 다시 불러오세요' });
    await expect(t).toHaveCount(1);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    await p.waitForTimeout(5_000);
    await expect(t, '동작 버튼이 있으면 4초 뒤에도 남는다').toHaveCount(1);
    await expect(t).toHaveCount(0, { timeout: 10_000 });
    // 일반 토스트 = 4초
    await (await openUserMenu(p)).getByRole('menuitem', { name: '도움말' }).click();
    const h = p.locator('#toasts .toast').filter({ hasText: '도움말 문서를 새 탭으로 엽니다' });
    await expect(h).toHaveCount(1);
    await p.mouse.move(5, 500);
    await expect(h).toHaveCount(0, { timeout: 6_000 });
    await Promise.all([tmod.dispose(), tda.dispose()]);
    await closePages(p);
  });

  test('[BH-_shell-064] 토스트에 마우스가 올라가 있으면 멈춘다', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    await (await openUserMenu(p)).getByRole('menuitem', { name: '도움말' }).click();
    const h = p.locator('#toasts .toast').filter({ hasText: '도움말 문서를 새 탭으로 엽니다' });
    await h.hover();
    await p.waitForTimeout(6_000);
    await expect(h, '마우스가 올라가 있는 동안 남음').toHaveCount(1);
    await p.mouse.move(5, 500);
    await expect(h).toHaveCount(0, { timeout: 6_000 });
    await closePages(p);
  });

  test('[BH-_shell-065] 이동 직전에 남긴 메시지(flash) → 다음 화면이 열린 직후 토스트로 한 번', async ({ browser, baseURL }) => {
    // 시스템 홈에서 업무 영역을 만들면 모델 화면으로 옮기며 남기는 메시지(SystemPage flashState — 목업 flash)
    const adm = await apiAs(baseURL!, 'tadm');
    const code = `SH${Date.now() % 100000}`;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name: `셸시험${code}`, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(r.status(), `시스템 만들기 — ${await r.text()}`).toBe(201);
    const p = await pageAs(browser, baseURL, 'tadm');
    await p.goto(`/system?system=${code}`);
    await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
    const nm = `셸영역${code}`;
    await p.getByRole('button', { name: '업무 영역', exact: true }).click();
    const dlg = p.getByRole('dialog', { name: '새 업무 영역' });
    await dlg.getByLabel('이름').fill(nm);
    await dlg.getByRole('button', { name: '만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && !!u.searchParams.get('area'));
    const f = p.locator('#toasts .toast').filter({ hasText: `업무 영역 ‘${nm}’을(를) 만들었습니다 — v1 작업 버전` });
    await expect(f).toHaveCount(1);
    // 한 번만 — 새로고침(같은 주소)에서는 다시 뜨지 않는다
    await p.reload();
    await expect(p.getByRole('banner')).toBeVisible();
    await p.waitForTimeout(800);
    await expect(p.locator('#toasts .toast').filter({ hasText: '을(를) 만들었습니다' })).toHaveCount(0);
    await adm.dispose();
    await closePages(p);
  });

  test('[BH-_shell-066] &ret=<화면>으로 연 화면 — ‘하던 작업이 있습니다.’ + ‘이전 작업으로 돌아가기’ + [닫기], 주소가 바뀌어도 유지, 링크 · 닫기면 사라짐', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    const bn = p.locator('#content .banner.info').filter({ hasText: '하던 작업이 있습니다.' });
    await open(p, '/dict-history?ret=%2Fapprovals%3Fbox%3Dmine');
    await expect(bn).toBeVisible();
    await expect(bn.getByRole('link', { name: '이전 작업으로 돌아가기' })).toHaveAttribute('href', '/approvals?box=mine');
    // 이 화면 주소가 바뀌어도(ret 없이) 이 탭에서 유지
    await p.goto('/dict-history?q=%EA%B3%A0%EA%B0%9D');
    await expect(bn).toBeVisible();
    await bn.getByRole('button', { name: '닫기' }).click();
    await expect(bn).toHaveCount(0);
    await p.goto('/dict-history');
    await expect(p.getByRole('banner')).toBeVisible();
    await expect(bn, '닫으면 다시 안 뜬다').toHaveCount(0);
    // 링크를 누르면 그 화면으로 가고 배너는 사라진다
    await p.goto('/dict-history?ret=%2Fapprovals');
    await bn.getByRole('link', { name: '이전 작업으로 돌아가기' }).click();
    await expect(p).toHaveURL(/\/approvals$/);
    await p.goto('/dict-history');
    await expect(p.getByRole('banner')).toBeVisible();
    await expect(bn).toHaveCount(0);
    // 바깥 주소는 받지 않는다
    await p.goto('/dict-history?ret=%2F%2Fevil.example');
    await expect(p.getByRole('banner')).toBeVisible();
    await expect(bn).toHaveCount(0);
    await closePages(p);
  });
});

/* ═════════════ 5. 대화 상자 · 필수 입력 · 탭 · 칩 · 표 행 · 작업 버튼 · 골격 ═════════════ */
test.describe('공용 부품 — 대화 상자 · 탭 · 칩 · 표 행 · 작업 버튼 · 골격', () => {
  test('[BH-_shell-067][BH-_shell-068][BH-_shell-069] 대화 상자 — 열면 첫 입력(없으면 첫 버튼)에 포커스, Tab · Shift+Tab은 창 안에서만, Esc는 닫고 연 버튼으로', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/');
    const opener = bar(p).getByRole('button', { name: '전체 검색 (Ctrl+K)' });
    await opener.click();
    const dlg = p.getByRole('dialog', { name: '전체 검색' });
    await expect(dlg.getByRole('searchbox'), '첫 입력').toBeFocused();
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press('Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Tab ${i + 1}번째도 창 안`).toBe(true);
    }
    for (let i = 0; i < 5; i++) {
      await p.keyboard.press('Shift+Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Shift+Tab ${i + 1}번째도 창 안`).toBe(true);
    }
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(opener).toBeFocused();
    // 입력이 없는 창은 첫 버튼
    await (await openUserMenu(p)).getByRole('menuitem', { name: /^제품 정보/ }).click();
    const ab = p.getByRole('dialog', { name: '제품 정보' });
    await expect(ab.locator('.m-head').getByRole('button', { name: '닫기' })).toBeFocused();
    await p.keyboard.press('Escape');
    await expect(ab).toBeHidden();
    await expect(userBtn(p)).toBeFocused();
    await closePages(p);
  });

  test('[BH-_shell-070] 필수 입력 버튼 — 사유가 비어 있으면(공백만도) 버튼 비활성 + 화면이 정한 안내', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const d = await mkDoc(tmod, '셸 필수 입력 시험');
    const p = await pageAs(browser, baseURL, 'tda');
    await p.goto(`/approvals?doc=${d.id}`);
    const pn = p.getByRole('complementary', { name: '결재 문서' });
    await expect(pn.getByRole('heading', { level: 2 })).toBeVisible();
    await pn.locator('.rp-foot').getByRole('button', { name: /^반려/ }).first().click();
    const dlg = p.getByRole('dialog', { name: new RegExp(`^반려 · ${d.id}`) });
    await expect(dlg).toBeVisible();
    const why = dlg.getByRole('textbox').first();
    const go = dlg.locator('.m-foot').getByRole('button', { name: /^반려/ });
    await why.fill('   ');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    // 화면이 정한 막는 이유(목업 approvals.html 반려 [반려] data-needs-msg) — 기본 문구 대신
    await expect(dlg).toContainText('반려 의견을 입력해야 합니다');
    await why.fill('셸 시험 반려 사유');
    await expect(go).not.toHaveAttribute('aria-disabled', 'true');
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-070] 비어 있는 필수 칸은 aria-invalid', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const d = await mkDoc(tmod, '셸 빈 칸 표시 시험');
    const p = await pageAs(browser, baseURL, 'tda');
    await p.goto(`/approvals?doc=${d.id}`);
    const pn = p.getByRole('complementary', { name: '결재 문서' });
    await pn.locator('.rp-foot').getByRole('button', { name: /^반려/ }).first().click();
    const why = p.getByRole('dialog', { name: new RegExp(`^반려 · ${d.id}`) }).getByRole('textbox').first();
    await expect(why).toHaveAttribute('aria-invalid', 'true');
    await why.fill('   ');
    await expect(why, '공백만도 빈 값').toHaveAttribute('aria-invalid', 'true');
    await why.fill('셸 시험 반려 사유');
    await expect(why).toHaveAttribute('aria-invalid', 'false');
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-071][BH-_shell-072] 밑줄 탭 — ← → Home End로 이웃 탭 포커스 · 바로 열림, 주소 #탭이름이면 그 탭으로 시작', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/mypage#security');
    const tabs = p.getByRole('tablist', { name: '마이페이지' }).getByRole('tab');
    await expect(p.getByRole('tab', { name: '보안' })).toHaveAttribute('aria-selected', 'true');
    const n = await tabs.count();
    await p.getByRole('tab', { name: '보안' }).focus();
    await p.keyboard.press('ArrowLeft');
    // 탭 순서 = 목업 mypage.html 27 ~ 33줄(프로필 · 내 신청 · 내 작업 · 복구 사본 · 알림 설정 · 보안 · 환경) — 보안 왼쪽 이웃은 알림 설정
    await expect(p.getByRole('tab', { name: '알림 설정' }), '보안 왼쪽 이웃').toBeFocused();
    await expect(p.getByRole('tab', { name: '알림 설정' })).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('ArrowLeft');
    await expect(p.getByRole('tab', { name: /^복구 사본/ }), '알림 설정 왼쪽 이웃').toBeFocused();
    await expect(p.getByRole('tab', { name: /^복구 사본/ })).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('Home');
    await expect(tabs.nth(0)).toBeFocused();
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('ArrowLeft');
    await expect(tabs.nth(n - 1), '처음에서 ← = 끝').toBeFocused();
    await expect(tabs.nth(n - 1)).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('Home');
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('End');
    await expect(tabs.nth(n - 1)).toHaveAttribute('aria-selected', 'true');
    await p.keyboard.press('ArrowRight');
    await expect(tabs.nth(0)).toBeFocused();
    await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
    await closePages(p);
  });

  test('[BH-_shell-073] 필터 칩으로 거른 결과가 0건 → ‘필터에 맞는 항목이 없습니다’ + [모두 지우기](그 그룹 첫 칩 ‘전체’로)', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const d = await mkDoc(tmod, '셸 필터 칩 시험', 2);
    const p = await pageAs(browser, baseURL, 'tda');
    await p.goto(`/approvals?doc=${d.id}`);
    const pn = p.getByRole('complementary', { name: '결재 문서' });
    const grp = pn.getByRole('group', { name: '항목 거르기' });
    await grp.getByRole('button', { name: /^변경/ }).click();
    const empty = pn.locator('#itf-empty');
    await expect(empty).toContainText('필터에 맞는 항목이 없습니다');
    await empty.getByRole('button', { name: '모두 지우기' }).click();
    await expect(grp.getByRole('button', { name: /^전체/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(pn.getByRole('list', { name: '신청 항목' }).getByRole('listitem')).toHaveCount(2);
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-073] 거른 결과 건수를 화면 낭독기에 ‘N건’으로 알림', async ({ browser, baseURL }) => {
    const tmod = await apiAs(baseURL!, 'tmodin');
    const d = await mkDoc(tmod, '셸 건수 알림 시험', 2);
    const p = await pageAs(browser, baseURL, 'tda');
    await p.goto(`/approvals?doc=${d.id}`);
    const pn = p.getByRole('complementary', { name: '결재 문서' });
    const grp = pn.getByRole('group', { name: '항목 거르기' });
    await grp.getByRole('button', { name: /^변경/ }).click();
    await expect(pn.getByRole('status').filter({ hasText: /^0건$/ })).toHaveCount(1);
    await grp.getByRole('button', { name: /^추가/ }).click();
    await expect(pn.getByRole('status').filter({ hasText: /^2건$/ })).toHaveCount(1);
    await tmod.dispose();
    await closePages(p);
  });

  test('[BH-_shell-074] 클릭 가능한 표 행 — 클릭 = 선택 강조 + 오른쪽 패널, ↓ = 이웃 행, Enter = 클릭, 표 하나는 Tab 멈춤 하나', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tda');
    await open(p, '/dictionary?q=%EA%B3%A0%EA%B0%9D');
    const rows = p.locator('tbody tr.click');
    await expect(rows.nth(1)).toBeVisible();
    await rows.first().click();
    await expect(rows.first()).toHaveClass(/\bsel\b/);
    await expect(rows.first()).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('.rpanel.open').first()).toBeVisible();
    await rows.first().focus();
    await p.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await p.keyboard.press('Enter');
    await expect(rows.nth(1)).toHaveClass(/\bsel\b/);
    const stops = await rows.evaluateAll((rs) => rs.filter((r) => (r as HTMLElement).tabIndex === 0).length);
    expect(stops, '표의 Tab 멈춤 = 행 하나').toBe(1);
    await closePages(p);
  });

  test('[BH-_shell-075] 작업 버튼 — 누르면 진행 중 표시, 끝나면 원래대로', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tview');
    await open(p, '/');
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await p.route('**/api/v1/auth/logout', async (route) => {
      await gate;
      await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: '시험 실패' }) });
    });
    const m = await openUserMenu(p);
    const out = m.getByRole('menuitem', { name: '로그아웃' });
    await out.click();
    await expect(out).toHaveAttribute('aria-busy', 'true');
    release();
    const again = m.getByRole('menuitem', { name: '로그아웃 다시 시도' });
    await expect(again).toBeVisible();
    await expect(again).not.toHaveAttribute('aria-busy', 'true');
    await closePages(p);
  });

  test('[BH-_shell-076] 목록 표 첫 로딩 — 짧은 로딩 골격이 보였다 사라짐', async ({ browser, baseURL }) => {
    const p = await pageAs(browser, baseURL, 'tadm');
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await p.route('**/api/v1/audit/**', async (route) => {
      await gate;
      await route.continue();
    });
    await p.goto('/audit?skel=1');
    await expect(p.locator('#ab tr.skel-row').first()).toBeVisible();
    release();
    await expect(p.locator('#ab tr.skel-row')).toHaveCount(0);
    await closePages(p);
  });
});
