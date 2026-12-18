// 영역 창 입력 되살림 E2E — F-1203 · 결정 D-200(T-P6-G7D). 근거: BH-login-005(만료 배너 ‘편집 중이던 내용은 이 브라우저에 보관돼 있고 … 돌아가 이어서 작업합니다’).
// - 새 업무 영역 창 · 영역 정보 수정 창이 열린 채 세션이 끝나면(다른 기기에서 그 세션 로그아웃 — 마이페이지 세션 끝내기 API) 다음 요청에서 로그인 화면(만료 배너)으로 가고,
//   같은 계정으로 다시 로그인하면 같은 화면 · 같은 창 · 같은 값 + 토스트 ‘세션이 끝나기 전에 입력하던 내용을 되살렸습니다’. 다른 계정이면 되살리지 않는다.
// - 되살린 창을 저장 · 취소하면 보관 값이 지워진다(sessionStorage 키 neodb.areaDraft:*).
// - 실제 브라우저 · 실제 API. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). 시험 자료(시스템 · 영역)는 tadm이 API로 만든다.
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { fillSecret, loginWith, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 90_000 });
resetScenarioBeforeAll();

const S = Date.now().toString(36).slice(-4).toUpperCase();
const ERP = { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' };
const HR_DESC = '인사 정보 관리';
const RESTORED = '세션이 끝나기 전에 입력하던 내용을 되살렸습니다';
const EXPIRED_BANNER = '세션이 만료됐습니다';
let adm: APIRequestContext;
let hrId = '';

test.beforeAll(async ({ baseURL }) => {
  adm = await apiAs(baseURL!, 'tadm');
  const s = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: ERP });
  expect(s.status(), `시스템 만들기 — ${await s.text()}`).toBe(201);
  const a = await adm.post(`/api/v1/systems/${ERP.code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `인사${S}`, description: HR_DESC, owner: 'tmod' } });
  expect(a.status(), `영역 만들기 — ${await a.text()}`).toBe(201);
  hrId = ((await a.json()) as { id: string }).id;
});
test.afterAll(async () => {
  await adm?.dispose();
});

const newDlg = (p: Page) => p.getByRole('dialog', { name: '새 업무 영역' });
const editDlg = (p: Page) => p.getByRole('dialog', { name: '영역 정보 수정' });
const toasts = (p: Page) => p.locator('#toasts');
const draftKeys = (p: Page) => p.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('neodb.areaDraft:')));

async function home(page: Page): Promise<void> {
  await page.goto(`/system?system=${ERP.code}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: '작성 상태' })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

async function openAsTmod(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({ baseURL });
  const p = await ctx.newPage();
  expect((await loginWith(p, 'tmod', testPassword())).status()).toBe(200);
  await home(p);
  return p;
}

/** 다른 기기(따로 로그인한 API 세션)에서 이 브라우저의 세션을 끝낸다 — 마이페이지 세션 끝내기(POST /me/sessions/end) */
async function endBrowserSessions(baseURL: string | undefined): Promise<void> {
  const other = await apiAs(baseURL!, 'tmod');
  try {
    const list = await other.get('/api/v1/me/sessions');
    expect(list.status(), '내 세션 목록').toBe(200);
    const theirs = ((await list.json()) as { items: Array<{ id: string; current: boolean }> }).items.filter((s) => !s.current);
    expect(theirs.length, '끝낼 브라우저 세션').toBeGreaterThan(0);
    for (const s of theirs) {
      const r = await other.post(`/api/v1/me/sessions/end?sessionId=${s.id}`, { headers: { 'idempotency-key': randomUUID() } });
      expect(r.status(), `세션 끝내기 — ${await r.text()}`).toBe(200);
    }
  } finally {
    await other.dispose();
  }
}

/** 다음 요청(단추) — 실시간 알림이 먼저 로그인 화면으로 보냈으면 누를 단추가 없다(결과 화면은 같다) */
async function press(p: Page, btn: Locator): Promise<void> {
  await btn.click({ timeout: 10_000 }).catch((e: unknown) => {
    if (new URL(p.url()).pathname !== '/login') throw e;
  });
}

/** 로그인 화면(만료 배너 · 돌아갈 곳 = 시스템 홈) */
async function expectExpiredLogin(p: Page): Promise<void> {
  await expect(p).toHaveURL((u) => u.pathname === '/login' && u.searchParams.get('expired') === '1' && (u.searchParams.get('from') ?? '').startsWith('/system?system=ERP'));
  await expect(p.getByText(EXPIRED_BANNER, { exact: false })).toBeVisible();
}

/** 지금 로그인 화면에서(from 그대로) 로그인 */
async function loginHere(p: Page, id: string): Promise<void> {
  await p.getByLabel('ID', { exact: true }).fill(id);
  await fillSecret(p, '비밀번호', testPassword());
  const [res] = await Promise.all([
    p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST'),
    p.getByRole('button', { name: '로그인', exact: true }).click(),
  ]);
  expect(res.status(), `${id} 로그인`).toBe(200);
  await expect(p).toHaveURL((u) => u.pathname === '/system' && u.searchParams.get('system') === ERP.code);
}

test.describe('세션 끝 뒤 영역 창 입력 되살림(F-1203 · D-200)', () => {
  test('[F-1203][BH-login-005] 새 업무 영역 창 — 세션 끝 → 만료 배너 → 같은 계정 로그인 → 같은 창 · 같은 값 · 토스트, 취소하면 지움', async ({ browser, baseURL }) => {
    const p = await openAsTmod(browser, baseURL);
    try {
      const nm = `되살림${S}`;
      await p.getByRole('button', { name: '업무 영역', exact: true }).click();
      await newDlg(p).getByLabel('이름').fill(nm);
      await endBrowserSessions(baseURL);
      await press(p, newDlg(p).getByRole('button', { name: '만들기', exact: true }));
      await expectExpiredLogin(p);
      expect(await draftKeys(p), '보관 키 = 계정 + 시스템 + 창 종류').toEqual([`neodb.areaDraft:tmod:${ERP.code}:new`]);
      await loginHere(p, 'tmod');
      await expect(newDlg(p)).toBeVisible();
      await expect(newDlg(p).getByLabel('이름')).toHaveValue(nm);
      await expect(toasts(p).getByText(RESTORED, { exact: true })).toBeVisible();
      // 서버에는 만들어지지 않았다
      const list = await adm.get(`/api/v1/systems/${ERP.code}/areas`);
      expect(((await list.json()) as { items: Array<{ name: string }> }).items.some((a) => a.name === nm), '영역을 만들지 않음').toBe(false);
      await newDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(newDlg(p)).toBeHidden();
      expect(await draftKeys(p), '취소 뒤 지움').toEqual([]);
    } finally {
      await p.context().close();
    }
  });

  test('[F-1203] 영역 정보 수정 창 — 세션 끝 → 같은 계정 로그인 → 이름 · 설명 그대로, 저장하면 반영 · 지움', async ({ browser, baseURL }) => {
    const p = await openAsTmod(browser, baseURL);
    try {
      const nm = `인사고침${S}`, desc = `세션 끝 전 설명 ${S}`;
      await p.locator(`#area-${hrId}`).getByRole('button', { name: /관리$/ }).click();
      await p.getByRole('menu').getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await editDlg(p).getByLabel('이름').fill(nm);
      await editDlg(p).getByLabel('설명').fill(desc);
      await endBrowserSessions(baseURL);
      await press(p, editDlg(p).getByRole('button', { name: '저장', exact: true }));
      await expectExpiredLogin(p);
      expect(await draftKeys(p), '보관 키 = 계정 + 시스템 + 창 종류 + 영역 id').toEqual([`neodb.areaDraft:tmod:${ERP.code}:edit:${encodeURIComponent(hrId)}`]);
      await loginHere(p, 'tmod');
      await expect(editDlg(p)).toBeVisible();
      await expect(editDlg(p).getByLabel('이름')).toHaveValue(nm);
      await expect(editDlg(p).getByLabel('설명')).toHaveValue(desc);
      await expect(toasts(p).getByText(RESTORED, { exact: true })).toBeVisible();
      await editDlg(p).getByRole('button', { name: '저장', exact: true }).click();
      await expect(editDlg(p)).toBeHidden();
      await expect(toasts(p).getByText('업무 영역 정보를 바꿨습니다', { exact: false })).toBeVisible();
      const list = await adm.get(`/api/v1/systems/${ERP.code}/areas`);
      const hr = ((await list.json()) as { items: Array<{ id: string; name: string; description: string }> }).items.find((a) => a.id === hrId);
      expect(hr, '저장 반영').toMatchObject({ name: nm, description: desc });
      expect(await draftKeys(p), '저장 뒤 지움').toEqual([]);
    } finally {
      await p.context().close();
    }
  });

  test('[F-1203] 세션 확인(나) 요청만 401 — 창을 연 채 셸이 내려가도 보관 · 같은 계정 로그인 뒤 되살림(TP6G7D-02)', async ({ browser, baseURL }) => {
    const p = await openAsTmod(browser, baseURL);
    try {
      const nm = `나확인${S}`;
      await p.getByRole('button', { name: '업무 영역', exact: true }).click();
      await newDlg(p).getByLabel('이름').fill(nm);
      // 창의 단추를 누르지 않는다 — 세션 끝을 실시간 알림이 알아채 나 확인(GET /auth/me)이 401 → 세션 확인(SessionGate)이 셸을 내리고 로그인으로
      const me401 = p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/me' && r.status() === 401, { timeout: 30_000 });
      await endBrowserSessions(baseURL);
      await me401;
      await expectExpiredLogin(p);
      await expect(newDlg(p)).toHaveCount(0);
      expect(await draftKeys(p), '나 확인 401로 셸이 내려가도 보관').toEqual([`neodb.areaDraft:tmod:${ERP.code}:new`]);
      await loginHere(p, 'tmod');
      await expect(newDlg(p)).toBeVisible();
      await expect(newDlg(p).getByLabel('이름')).toHaveValue(nm);
      await expect(toasts(p).getByText(RESTORED, { exact: true })).toBeVisible();
    } finally {
      await p.context().close();
    }
  });

  test('[F-1203] 다른 계정으로 로그인하면 되살리지 않고 지운다', async ({ browser, baseURL }) => {
    const p = await openAsTmod(browser, baseURL);
    try {
      await p.getByRole('button', { name: '업무 영역', exact: true }).click();
      await newDlg(p).getByLabel('이름').fill(`남의것${S}`);
      await endBrowserSessions(baseURL);
      await press(p, newDlg(p).getByRole('button', { name: '만들기', exact: true }));
      await expectExpiredLogin(p);
      expect((await draftKeys(p)).length, '보관됨').toBe(1);
      await loginHere(p, 'tadm');
      await expect(p.getByRole('group', { name: '작성 상태' })).toBeVisible();
      await p.waitForLoadState('networkidle');
      await expect(newDlg(p)).toHaveCount(0);
      await expect(toasts(p).getByText(RESTORED, { exact: true })).toHaveCount(0);
      expect(await draftKeys(p), '다른 계정 로그인 뒤 지움').toEqual([]);
    } finally {
      await p.context().close();
    }
  });

  test('[F-1203] 세션 확인 밖 화면(ERD 인쇄)으로 복귀하는 다른 계정 로그인도 지운다 — 비밀번호 · SSO 착지(TP6G7D-RR1-01)', async ({ browser, baseURL }) => {
    const p = await openAsTmod(browser, baseURL);
    const PRINT = `/print/erd/${randomUUID()}`;
    try {
      await p.getByRole('button', { name: '업무 영역', exact: true }).click();
      await newDlg(p).getByLabel('이름').fill(`인쇄복귀${S}`);
      await endBrowserSessions(baseURL);
      await press(p, newDlg(p).getByRole('button', { name: '만들기', exact: true }));
      await expectExpiredLogin(p);
      expect((await draftKeys(p)).length, '보관됨').toBe(1);
      // 비밀번호 로그인 — 돌아갈 곳이 SessionGate 밖(인쇄)
      await p.goto(`/login?from=${encodeURIComponent(PRINT)}`);
      expect((await draftKeys(p)).length, '세션이 없는 로그인 화면은 지우지 않음').toBe(1);
      await p.getByLabel('ID', { exact: true }).fill('tadm');
      await fillSecret(p, '비밀번호', testPassword());
      await p.getByRole('button', { name: '로그인', exact: true }).click();
      await expect(p).toHaveURL((u) => u.pathname === PRINT);
      await expect.poll(() => draftKeys(p), { message: '비밀번호 로그인 → 인쇄 복귀 뒤 지움' }).toEqual([]);
      // SSO 착지(서버가 인쇄 주소로 바로 보냄) — 다른 계정 보관 값을 다시 두고 새 세션으로 인쇄 주소를 연다
      await p.evaluate((k) => sessionStorage.setItem(k, JSON.stringify({ at: Date.now(), draft: { kind: 'new', name: 'x' } })), `neodb.areaDraft:tmod:ERP:new`);
      expect((await loginWith(p, 'tadm', testPassword())).status()).toBe(200);
      await p.goto(PRINT);
      await expect.poll(() => draftKeys(p), { message: 'SSO 착지(전체 페이지) 뒤 지움' }).toEqual([]);
    } finally {
      await p.context().close();
    }
  });
});
