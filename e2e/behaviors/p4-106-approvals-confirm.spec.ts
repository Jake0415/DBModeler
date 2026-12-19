// T-P4-106 — 결재함 › 확인 요청 탭(관리 변경 확인 요청) E2E.
// 기대 근거(목업 = 사양): docs/ux/mockups/approvals.html 205 ~ 248줄(canARbox · drawAR · decide · drawBoxes) +
//   docs/impl/trace/behaviors/approvals.json(BH-approvals-004 · 143 ~ 156) 행 문장.
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음) — 높은 역할 부여 요청 = tadm이 사용자 역할 저장(PATCH /users/{id}).
// - 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll). 시험은 차례대로(앞 시험이 만든 요청을 뒤 시험이 본다).
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
// - 수정 1(TP4106-04): BH-approvals-151(그 밖 사람)은 users · settings를 가진 Admin 계정을 등록 API로 만들어(높은 역할 → 기관 담당자가 API로 확인)
//   그 계정으로 대기 요청을 연다. 서버 열람 규칙(orgListAdminRequests — 그 밖 사람에게 대기 행을 보이지 않음)이 대기 행을 숨기므로
//   ‘목록에 없음 · 상세 404 · 화면 행 없음’을 단언하고, ‘기관 담당자가 확인합니다’ 문구 갈래는 단위 시험이 본다(조정자 G6 판정).
// - 156 권한 없는 계정: 기관 담당자 화면을 연 채 같은 브라우저 세션을 확인 권한 없는 신청자(Admin)로 바꾼 뒤 [확인하고 적용] — 다시 읽은 요청으로 막힌다.
//   신청자 아닌 취소: 버튼은 신청자에게만 보이고(신청자는 바뀌지 않음) 세션을 바꾸면 쓰기가 행위자 헤더(409)로 먼저 막혀 화면으로는 닿지 않는다 —
//   신청자가 아닌 계정의 취소 API가 거절되고 상태가 그대로인지 · 그 계정 화면에 취소 버튼이 없는지를 단언하고, 문구 갈래는 단위 시험이 본다.
// - 147 ‘7일 지나 자동 취소’: 기한(기본 7일 — 환경 변수)이 시험 시간 안에 지나지 않으므로, 서버가 기한이 지난 대기 행을 읽을 때 돌려주는 모양(status expired)으로
//   목록 응답의 한 행을 바꿔 화면의 배지 · 안내 · 버튼을 본다(서버의 expired 판정은 API 시험이 본다).
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, ok, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

resetScenarioBeforeAll();

type Ar = { id: string; no: string; title: string; status: string; rev: number; until: string; canConfirm: boolean };
const ctxs: APIRequestContext[] = [];
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

const NOTE = '관리 변경은 결재 문서와 따로 셉니다 — 결재 기한 · 준수율 집계에 들어가지 않습니다. 신청자와 역할을 받는 사람은 확인할 수 없습니다.';
const EMPTY = '확인할 관리 변경이 없습니다 — 새 요청이 오면 홈과 알림에 보입니다';
const boxBtn = (p: Page) => p.locator('#boxes button[data-box="confirm"]');
const row = (p: Page, no: string) => p.locator(`#ar-rows tr[data-ar="${no}"]`);
const det = (p: Page) => p.locator('#ar-detail');
const toast = (p: Page, text: string) => p.locator('.toast', { hasText: text });

async function openConfirm(p: Page, qs = '?box=confirm'): Promise<void> {
  await p.goto(`/approvals${qs}`);
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#ar-rows')).toBeVisible();
  await expect(p.locator('#arview table.flat')).not.toHaveAttribute('aria-busy', 'true');
}
/** tadm이 사용자에게 높은 역할(DA)을 준다 → 바로 적용되지 않고 관리 변경 확인 요청이 생긴다(R-03 · highRoleGate) */
async function askDa(adm: APIRequestContext, who: string): Promise<Ar> {
  const r = await adm.patch(`/api/v1/users/${who}`, { data: { roles: ['modeler', 'da'], systems: ['ERP'] } });
  expect(r.status(), `역할 저장 — ${await r.text()}`).toBe(200);
  const ar = ((await r.json()) as { adminRequest: { id: string; no: string } | null }).adminRequest;
  expect(ar?.no, '확인 요청이 생김').toMatch(/^AR-/);
  return arOf(adm, ar!.id);
}
/** 받은 알림 글 전부(JSON) — 결과 알림 단언용 */
async function notices(c: APIRequestContext): Promise<string> {
  return JSON.stringify(await ok<unknown>(await c.get('/api/v1/notifications?limit=100'), '알림'));
}
/** 감사 기록의 act 목록(그 요청 번호로 찾음) */
async function auditActs(c: APIRequestContext, no: string): Promise<string[]> {
  const ev = await ok<{ items: Array<{ act: string }> }>(await c.get(`/api/v1/audit/events?q=${encodeURIComponent(no)}&limit=50`), '감사');
  return ev.items.map((x) => x.act);
}
/**
 * 시험 계정을 등록 API로 만든다(DB insert 없음) — tadm 등록 → 높은 역할이면 town이 확인 API로 적용 → 임시 비밀번호로 로그인해 시험 비밀번호로 바꿈.
 */
async function makeUser(baseURL: string, id: string, name: string, roles: string[]): Promise<void> {
  const adm = await api(baseURL, 'tadm');
  const r = await adm.post('/api/v1/users', {
    data: { id, name, company: '시험 기관', org: '정보화팀', phone: '02-555-0101', mail: `${id}@example.com`, kind: 'in', roles, systems: ['ERP'] },
  });
  expect([200, 201], `사용자 등록 — ${await r.text()}`).toContain(r.status());
  const made = (await r.json()) as { tempPassword: string; adminRequest: { id: string } | null };
  if (made.adminRequest) {
    const own = await api(baseURL, 'town');
    const x = await arOf(own, made.adminRequest.id);
    const c = await own.post(`/api/v1/admin-requests/${x.id}/confirm`, { headers: { 'If-Match': String(x.rev) } });
    expect(c.status(), `높은 역할 확인 — ${await c.text()}`).toBe(200);
  }
  const u = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  ctxs.push(u);
  const l = await u.post('/api/v1/auth/login', { data: { id, password: made.tempPassword } });
  expect(l.status(), `임시 비밀번호 로그인 — ${await l.text()}`).toBe(200);
  const pw = await u.post('/api/v1/auth/password', { data: { current: made.tempPassword, next: testPassword() } });
  expect(pw.status(), `비밀번호 바꾸기 — ${await pw.text()}`).toBe(200);
}
async function arOf(c: APIRequestContext, id: string): Promise<Ar> {
  const l = await ok<{ items: Ar[] }>(await c.get('/api/v1/admin-requests?status=all&limit=200'), '확인 요청 목록');
  const x = l.items.find((y) => y.id === id);
  expect(x, `요청 ${id}`).toBeTruthy();
  return x!;
}

test.describe('결재함 › 확인 요청 탭', () => {
  let first: Ar;

  test('[BH-approvals-004][BH-approvals-144] 볼 요청이 없으면 빈 줄 문구, 권한도 대상도 아닌 모델러는 박스 없음 · box=confirm은 내 신청', async ({ browser, baseURL }) => {
    const own = await api(baseURL!, 'town');
    const l = await ok<{ items: unknown[]; waitMine: number }>(await own.get('/api/v1/admin-requests?status=all'), '목록');
    expect(l.items, '시드 직후 요청 없음').toHaveLength(0);
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p);
    await expect(boxBtn(p)).toHaveAttribute('aria-pressed', 'true');
    await expect(boxBtn(p)).toHaveText('확인 요청');
    await expect(p.locator('#ar-rows')).toHaveText(EMPTY);
    await expect(det(p)).toHaveCount(0);
    const m = await page(browser, baseURL!, 'tmodin');
    await m.goto('/approvals?box=confirm');
    await m.waitForLoadState('networkidle');
    await expect(m.locator('#boxes button[data-box="mine"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(boxBtn(m)).toHaveCount(0);
    await expect(m.locator('#arview')).toHaveCount(0);
  });

  test('[BH-approvals-004][BH-approvals-143][BH-approvals-146][BH-approvals-147][BH-approvals-148] 기관 담당자 — 박스 숫자 · 안내 · 목록 · 상세 · 자동 취소 안내 · 거절 · 확인 버튼', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    first = await askDa(adm, 'tmodin');
    const p = await page(browser, baseURL!, 'town');
    await p.goto('/approvals');
    await p.waitForLoadState('networkidle');
    await expect(boxBtn(p)).toHaveText('확인 요청 1');
    await boxBtn(p).click();
    await expect(p).toHaveURL(/\/approvals\?box=confirm$/);
    await expect(p.locator('#arview')).toContainText(NOTE);
    await expect(p.locator('#f-q')).toHaveCount(0);
    await expect(p.locator('#ar-rows tr[data-ar]')).toHaveCount(1);
    await expect(row(p, first.no).locator('.badge')).toHaveText('확인 대기');
    await expect(row(p, first.no)).toContainText('시험 Admin');
    await expect(det(p).locator('h3')).toContainText(`${first.no} · `);
    await expect(det(p).locator('dl')).toContainText('받는 사람');
    await expect(det(p).locator('dl')).toContainText('tmodin');
    await expect(det(p).locator('.set-tbl tbody tr').first()).toHaveText(/역할\s*모델러\s*모델러 · DA/);
    const days = Math.max(0, Math.ceil((Date.parse(first.until) - Date.now()) / 86_400_000));
    await expect(det(p)).toContainText(`${days}일 안에 확인하지 않으면 자동 취소됩니다.`);
    await expect(p.locator('#ar-no')).toHaveText('관리 변경 거절');
    await expect(p.locator('#ar-ok')).toHaveText('확인하고 적용');
    await expect(p.locator('#ar-wd')).toHaveCount(0);
  });

  test('[BH-approvals-149] 신청자(Admin) — 확인 버튼 대신 ‘내가 신청한 변경은 확인할 수 없습니다’ + 확인 요청 취소', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'tadm');
    await openConfirm(p);
    await expect(boxBtn(p)).toHaveText('확인 요청');
    await expect(det(p)).toContainText('내가 신청한 변경은 확인할 수 없습니다');
    await expect(p.locator('#ar-wd')).toHaveText('확인 요청 취소');
    await expect(p.locator('#ar-ok')).toHaveCount(0);
    await expect(p.locator('#ar-no')).toHaveCount(0);
  });

  test('[BH-approvals-004][BH-approvals-150] 역할을 받는 사람(권한 없는 모델러) — 박스가 보이고 ‘나에게 주는 역할은 내가 확인할 수 없습니다’', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'tmodin');
    await p.goto('/approvals');
    await p.waitForLoadState('networkidle');
    await expect(boxBtn(p)).toHaveText('확인 요청');
    await boxBtn(p).click();
    await expect(row(p, first.no)).toBeVisible();
    await expect(det(p)).toContainText('나에게 주는 역할은 내가 확인할 수 없습니다');
    await expect(p.locator('#ar-ok')).toHaveCount(0);
    await expect(p.locator('#ar-wd')).toHaveCount(0);
  });

  test('[BH-approvals-154][BH-approvals-145] 거절 — 사유 창(빈 값 오류 · Esc · 취소는 아무것도 안 함) → 거절 · 상태 거절 · 감사', async ({ browser, baseURL }) => {
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${first.id}`);
    await expect(row(p, first.no)).toHaveClass(/sel/);
    await p.locator('#ar-no').click();
    const dlg = p.getByRole('dialog', { name: `${first.no} 거절` });
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(dlg).toContainText('거절 사유을(를) 적어 주세요');
    await p.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await p.locator('#ar-no').click();
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    const own = await api(baseURL!, 'town');
    expect((await arOf(own, first.id)).status, '취소 · Esc는 아무것도 안 함').toBe('wait');
    await p.locator('#ar-no').click();
    await dlg.getByLabel(/거절 사유/).fill('E2E 거절 사유');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toast(p, `${first.no}를 거절했습니다`)).toBeVisible();
    await expect(row(p, first.no).locator('.badge')).toHaveText('거절');
    await expect(det(p)).toContainText('E2E 거절 사유');
    await expect(p.locator('#ar-ok')).toHaveCount(0);
    expect((await arOf(own, first.id)).status).toBe('no');
    const ev = await ok<{ items: Array<{ act: string }> }>(await own.get(`/api/v1/audit/events?q=${encodeURIComponent(first.no)}&limit=50`), '감사');
    expect(ev.items.map((x) => x.act)).toContain('관리 변경 거절');
    // 결과 알림 — 신청자 · 받는 사람에게 ‘AR-… 거절됨’(TP4106-04)
    expect(await notices(await api(baseURL!, 'tadm'))).toContain(`${first.no} 거절됨`);
    expect(await notices(await api(baseURL!, 'tmodin'))).toContain(`${first.no} 거절됨`);
  });

  test('[BH-approvals-155] 신청자의 확인 요청 취소 — 상태 요청 취소 · 감사', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const x = await askDa(adm, 'tmodin');
    const p = await page(browser, baseURL!, 'tadm');
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    await p.locator('#ar-wd').click();
    await expect(toast(p, `${x.no} 확인 요청을 취소했습니다`)).toBeVisible();
    await expect(row(p, x.no).locator('.badge')).toHaveText('요청 취소');
    expect((await arOf(adm, x.id)).status).toBe('withdrawn');
    const ev = await ok<{ items: Array<{ act: string }> }>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(x.no)}&limit=50`), '감사');
    expect(ev.items.map((e) => e.act)).toContain('관리 변경 확인 요청 취소');
  });

  test('[BH-approvals-152] 확인하고 적용 — 역할이 바로 바뀜 · 상태 확인됨 · 적용 · 감사', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const x = await askDa(adm, 'tmodin');
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    await p.locator('#ar-ok').click();
    await expect(toast(p, `${x.no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다`)).toBeVisible();
    await expect(row(p, x.no).locator('.badge')).toHaveText('확인됨 · 적용');
    await expect(boxBtn(p)).toHaveText('확인 요청');
    const u = await ok<{ roles: string[] }>(await adm.get('/api/v1/users/tmodin'), '사용자');
    expect(u.roles).toContain('da');
    const own = await api(baseURL!, 'town');
    const ev = await ok<{ items: Array<{ act: string }> }>(await own.get(`/api/v1/audit/events?q=${encodeURIComponent(x.no)}&limit=50`), '감사');
    expect(ev.items.map((e) => e.act)).toContain('관리 변경 확인 — 적용');
    // 결과 알림 — 신청자 · 받는 사람에게 ‘AR-… 확인됨 · 적용’(TP4106-04)
    expect(await notices(adm)).toContain(`${x.no} 확인됨 · 적용`);
    expect(await notices(await api(baseURL!, 'tmodin'))).toContain(`${x.no} 확인됨 · 적용`);
  });

  test('[BH-approvals-153] 신청 뒤 시작 값이 바뀜 — 적용 안 함 문구 · 상태 값이 바뀌어 적용 안 함', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const x = await askDa(adm, 'tmod');
    // 모델러 담당 시스템을 바로 바꾼다(높은 역할 아님 — 바로 적용) → 요청의 시작 값(담당 시스템)과 달라짐
    const ch = await adm.patch('/api/v1/users/tmod', { data: { systems: ['ERP', 'RQMS'] } });
    expect(ch.status(), await ch.text()).toBe(200);
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    await p.locator('#ar-ok').click();
    await expect(toast(p, '신청 뒤 값이 바뀌어 적용하지 않았습니다 — 신청자에게 다시 신청하도록 알렸습니다')).toBeVisible();
    await expect(row(p, x.no).locator('.badge')).toHaveText('값이 바뀌어 적용 안 함');
    const u = await ok<{ roles: string[] }>(await adm.get('/api/v1/users/tmod'), '사용자');
    expect(u.roles).not.toContain('da');
    // 감사 ‘관리 변경 적용 안 함 — 값이 바뀜’ · 신청자에게 ‘AR-… 적용 안 함 — 값이 바뀜’ 알림(TP4106-04)
    expect(await auditActs(await api(baseURL!, 'town'), x.no)).toContain('관리 변경 적용 안 함 — 값이 바뀜');
    expect(await notices(adm)).toContain(`${x.no} 적용 안 함 — 값이 바뀜`);
  });

  test('[BH-approvals-156] 이미 처리된 요청 — 확인 누를 때 다른 담당자가 먼저 처리 · 거절 사유를 쓰는 사이 처리됨', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const own2 = await api(baseURL!, 'town2');
    const a = await askDa(adm, 'tview');
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${a.id}`);
    await expect(p.locator('#ar-ok')).toBeVisible();
    const c = await own2.post(`/api/v1/admin-requests/${a.id}/confirm`, { headers: { 'If-Match': String(a.rev) } });
    expect(c.status(), await c.text()).toBe(200);
    await p.locator('#ar-ok').click();
    await expect(toast(p, '이미 처리된 요청입니다')).toBeVisible();
    await expect(row(p, a.no).locator('.badge')).toHaveText('확인됨 · 적용');
    await expect(p.locator('#ar-ok')).toHaveCount(0);
    // 거절 사유를 쓰는 사이 다른 담당자가 거절
    const b = await askDa(adm, 'tmod');
    await openConfirm(p, `?box=confirm&ar=${b.id}`);
    await p.locator('#ar-no').click();
    const dlg = p.getByRole('dialog', { name: `${b.no} 거절` });
    await dlg.getByLabel(/거절 사유/).fill('늦은 거절');
    const r = await own2.post(`/api/v1/admin-requests/${b.id}/reject`, { headers: { 'If-Match': String(b.rev) }, data: { why: '먼저 거절' } });
    expect(r.status(), await r.text()).toBe(200);
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toast(p, '그 사이 처리된 요청입니다')).toBeVisible();
    await expect(row(p, b.no).locator('.badge')).toHaveText('거절');
    await expect(det(p)).toContainText('먼저 거절');
  });

  test('[BH-approvals-145][권한] 열람 범위 밖 요청은 목록에 없고, 그 ar= 주소는 내 첫 요청을 연다', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const l = await ok<{ items: Ar[] }>(await adm.get('/api/v1/admin-requests?status=all&limit=200'), '목록');
    const other = l.items.find((x) => x.id !== first.id && x.no !== first.no)!;
    const p = await page(browser, baseURL!, 'tmodin');
    await openConfirm(p, `?box=confirm&ar=${other.id}`);
    // tmodin은 받는 사람인 요청만 본다 — tview · tmod 요청은 없다
    const mine = await ok<{ items: Ar[] }>(await (await api(baseURL!, 'tmodin')).get('/api/v1/me/admin-requests'), '내 요청');
    await expect(p.locator('#ar-rows tr[data-ar]')).toHaveCount(mine.items.length);
    for (const x of l.items.filter((y) => !mine.items.some((m) => m.id === y.id))) await expect(row(p, x.no)).toHaveCount(0);
    await expect(det(p).locator('h3')).toContainText(mine.items.find((x) => x.status === 'wait')?.no ?? mine.items[0]!.no);
  });

  // ---- 수정 1(TP4106-01 · 02 · 04)

  test('[BH-approvals-145] 행 클릭 · Enter — 그 요청의 상세가 열리고 주소 ar=가 바뀐다', async ({ browser, baseURL }) => {
    const own = await api(baseURL!, 'town');
    const l = await ok<{ items: Ar[] }>(await own.get('/api/v1/admin-requests?status=all&limit=200'), '목록');
    expect(l.items.length, '열 요청이 둘 이상').toBeGreaterThan(1);
    const [a, b] = [l.items[0]!, l.items[1]!];
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${a.id}`);
    await expect(det(p).locator('h3')).toContainText(`${a.no} · `);
    await row(p, b.no).click();
    await expect(p).toHaveURL(new RegExp(`[?&]ar=${b.id}(&|$)`));
    await expect(det(p).locator('h3')).toContainText(`${b.no} · `);
    await expect(row(p, b.no)).toHaveClass(/sel/);
    await row(p, a.no).focus();
    await p.keyboard.press('Enter');
    await expect(p).toHaveURL(new RegExp(`[?&]ar=${a.id}(&|$)`));
    await expect(det(p).locator('h3')).toContainText(`${a.no} · `);
    await expect(row(p, a.no)).toHaveClass(/sel/);
  });

  test('[BH-approvals-147] 기한이 지난 대기 = ‘7일 지나 자동 취소’ 배지 · 자동 취소 안내 · 버튼 없음', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const x = await askDa(adm, 'tmod');
    const p = await page(browser, baseURL!, 'town');
    // 서버가 기한 지난 대기 행을 읽을 때 주는 모양(org-store shownStatus — status expired)으로 이 요청 행만 바꾼다
    await p.route(/\/api\/v1\/admin-requests\?/, async (route) => {
      const res = await route.fetch();
      const j = (await res.json()) as { items: Array<Record<string, unknown>> };
      j.items = j.items.map((y) => (y.id === x.id ? { ...y, status: 'expired', until: '2026-01-01T00:00:00.000Z', canConfirm: false, deny: null } : y));
      await route.fulfill({ response: res, json: j });
    });
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    await expect(row(p, x.no).locator('.badge')).toHaveText('7일 지나 자동 취소');
    await expect(row(p, x.no).locator('.badge')).not.toHaveClass(/b-warning/);
    await expect(det(p).locator('h3')).toContainText(`${x.no} · `);
    await expect(det(p)).not.toContainText('자동 취소됩니다.');
    await expect(p.locator('#ar-ok')).toHaveCount(0);
    await expect(p.locator('#ar-no')).toHaveCount(0);
    // 진행 중인 경로 처리(route.fetch → fulfill)가 끝날 때까지 기다린 뒤 거둔다(F-1403 · TP4106-R06 — 늦은 fulfill의 ‘이미 처리됨’ 경합 없게)
    await p.unrouteAll({ behavior: 'wait' });
    // 뒤 시험이 대기 수를 세지 않도록 거둔다
    const w = await adm.post(`/api/v1/admin-requests/${x.id}/withdraw`, { headers: { 'If-Match': String(x.rev) } });
    expect(w.status(), await w.text()).toBe(200);
  });

  test('[BH-approvals-156] 권한 없는 계정 — 화면을 연 채 확인 권한 없는 계정으로 바뀌면 ‘지금 계정으로는 확인할 수 없습니다’(보내지 않음) · 신청자 아닌 취소는 거절', async ({ browser, baseURL }) => {
    const adm = await api(baseURL!, 'tadm');
    const x = await askDa(adm, 'tmod');
    const p = await page(browser, baseURL!, 'town');
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    await expect(p.locator('#ar-ok')).toBeVisible();
    // 같은 브라우저 세션을 확인 권한(admin.confirm) 없는 Admin(tadm)으로 바꾼다 — 다른 탭에서 계정을 바꾼 것과 같다
    const sw = await p.context().request.post('/api/v1/auth/login', { data: { id: 'tadm', password: testPassword() }, headers: { origin: baseURL! } });
    expect(sw.status(), await sw.text()).toBe(200);
    // 브라우저 요청 기록 — 확인 POST가 나가지 않았는지(TP4106-R04 · F-1396)
    const posts: string[] = [];
    p.on('request', (q) => {
      if (q.method() === 'POST' && /\/api\/v1\/admin-requests\//.test(q.url())) posts.push(q.url());
    });
    await p.locator('#ar-ok').click();
    await expect(toast(p, '지금 계정으로는 확인할 수 없습니다')).toBeVisible();
    expect(posts, '확인 · 거절 · 취소 POST 없음(보내지 않음)').toEqual([]);
    expect((await arOf(adm, x.id)).status, '보내지 않음 — 대기 그대로').toBe('wait');
    // 신청자 아닌 취소 — 취소 버튼은 신청자에게만(기관 담당자 화면에 없음), 신청자가 아닌 계정의 취소 API는 거절되고 상태 그대로
    const o = await page(browser, baseURL!, 'town');
    await openConfirm(o, `?box=confirm&ar=${x.id}`);
    await expect(o.locator('#ar-ok')).toBeVisible();
    await expect(o.locator('#ar-wd')).toHaveCount(0);
    const own = await api(baseURL!, 'town');
    const wd = await own.post(`/api/v1/admin-requests/${x.id}/withdraw`, { headers: { 'If-Match': String(x.rev) } });
    expect([403, 404], `신청자 아닌 취소 — ${await wd.text()}`).toContain(wd.status());
    expect((await arOf(adm, x.id)).status).toBe('wait');
  });

  test('[BH-approvals-151][권한] 그 밖 사람(users · settings를 가진 다른 Admin) — 서버가 대기 행을 숨긴다: 목록에 없음 · 상세 404 · 화면 행 없음', async ({ browser, baseURL }) => {
    await makeUser(baseURL!, 'tadmx', '시험 Admin 둘', ['admin']);
    const adm = await api(baseURL!, 'tadm');
    const l = await ok<{ items: Ar[] }>(await adm.get('/api/v1/admin-requests?status=wait&limit=200'), '대기 목록');
    const w = l.items.find((y) => y.status === 'wait');
    expect(w, '앞 시험이 남긴 tadm의 대기 요청').toBeTruthy();
    const other = await api(baseURL!, 'tadmx');
    const ol = await ok<{ items: Ar[] }>(await other.get('/api/v1/admin-requests?status=all&limit=200'), '그 밖 사람 목록');
    expect(ol.items.some((y) => y.id === w!.id), '대기 행이 보이지 않음').toBe(false);
    expect((await other.get(`/api/v1/admin-requests/${w!.id}`)).status(), '상세 404(있는지 알리지 않음)').toBe(404);
    const p = await page(browser, baseURL!, 'tadmx');
    await openConfirm(p, `?box=confirm&ar=${w!.id}`);
    await expect(boxBtn(p)).toHaveAttribute('aria-pressed', 'true');
    await expect(row(p, w!.no)).toHaveCount(0);
    await expect(det(p).locator('h3')).not.toContainText(w!.no);
    await expect(p.locator('#ar-ok')).toHaveCount(0);
  });

  test('[BH-approvals-155][TP4106-01] 일반 사용자(settings · users 없음)가 자기 이름 · 부서 수정 요청을 취소', async ({ browser, baseURL }) => {
    const mod = await api(baseURL!, 'tmod');
    const mk = await mod.post('/api/v1/me/profile-request', {
      headers: { 'Idempotency-Key': `e2e-p4106-pf-${Date.now()}` },
      data: { name: '시험 모델러 새이름', org: '외주 2팀', why: 'E2E 이름 바꾸기' },
    });
    expect([200, 201], `이름 · 부서 수정 요청 — ${await mk.text()}`).toContain(mk.status());
    const x = ((await mk.json()) as { request: { id: string; no: string } }).request;
    const p = await page(browser, baseURL!, 'tmod');
    await p.goto('/approvals');
    await p.waitForLoadState('networkidle');
    await boxBtn(p).click();
    await expect(row(p, x.no)).toBeVisible();
    await row(p, x.no).click();
    await expect(det(p)).toContainText('내가 신청한 변경은 확인할 수 없습니다');
    await p.locator('#ar-wd').click();
    await expect(toast(p, `${x.no} 확인 요청을 취소했습니다`)).toBeVisible();
    await expect(toast(p, '신청한 사람만 요청을 취소할 수 있습니다')).toHaveCount(0);
    await expect(row(p, x.no).locator('.badge')).toHaveText('요청 취소');
    expect((await mod.get('/api/v1/me/profile-request')).status(), '대기 요청 없음').toBe(204);
    expect(await auditActs(await api(baseURL!, 'town'), '시험 모델러')).toContain('이름 · 부서 수정 요청 취소');
  });

  test('[BH-approvals-143][TP4106-02] 창이 낮아도 확인 요청 탭은 스크롤 영역 — 휠로 맨 아래 버튼까지 닿는다', async ({ browser, baseURL }) => {
    // 앞 시험(156 권한 없는 계정)이 남긴 대기 요청 — 기관 담당자가 확인할 수 있는 것
    const own = await api(baseURL!, 'town');
    const wl = await ok<{ items: Ar[] }>(await own.get('/api/v1/admin-requests?status=wait&limit=200'), '대기 목록');
    const x = wl.items.find((y) => y.status === 'wait' && y.canConfirm)!;
    expect(x, '확인할 대기 요청').toBeTruthy();
    // 목록이 길도록 — 등록 API로 DA를 가진 사용자를 더 등록(높은 역할 → 확인 요청이 하나씩 생김)
    const adm = await api(baseURL!, 'tadm');
    for (const n of [1, 2, 3, 4]) {
      const r = await adm.post('/api/v1/users', {
        data: { id: `tlong${n}`, name: `긴 목록 ${n}`, company: '시험 기관', org: '정보화팀', phone: `02-555-010${n}`, mail: `tlong${n}@example.com`, kind: 'in', roles: ['modeler', 'da'], systems: ['ERP'] },
      });
      expect([200, 201], `사용자 등록 — ${await r.text()}`).toContain(r.status());
      expect(((await r.json()) as { adminRequest: unknown }).adminRequest, '확인 요청이 생김').toBeTruthy();
    }
    const p = await page(browser, baseURL!, 'town');
    // 앱 틀의 최소 크기(neodb.css frame-fit — 1600 × 600)의 가장 낮은 창
    await p.setViewportSize({ width: 1600, height: 600 });
    await openConfirm(p, `?box=confirm&ar=${x.id}`);
    const v = p.locator('#arview');
    await expect(v).toHaveClass(/\bscroll\b/);
    const m = await v.evaluate((el) => ({ oy: getComputedStyle(el).overflowY, sh: el.scrollHeight, ch: el.clientHeight, bottom: el.getBoundingClientRect().bottom }));
    expect(m.oy).toBe('auto');
    expect(m.sh, '내용이 영역보다 김').toBeGreaterThan(m.ch);
    expect(m.bottom, '영역이 창 안에서 끝남').toBeLessThanOrEqual(600);
    // 맨 아래 목록 행은 처음에 창 밖 — 휠로 스크롤하면 닿는다(scroll 클래스가 없으면 앱 틀이 잘라 닿지 않음)
    const last = p.locator('#ar-rows tr[data-ar]').last();
    await expect(last).not.toBeInViewport();
    await v.hover();
    await p.mouse.wheel(0, 3000);
    await expect(last).toBeInViewport();
    expect(await v.evaluate((el) => el.scrollTop), '영역이 스크롤됨').toBeGreaterThan(0);
    await p.locator('#ar-ok').click();
    await expect(toast(p, `${x.no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다`)).toBeVisible();
  });

  // ---- 수정 2(TP4106-R01 · D-142)

  test('[BH-approvals-145][TP4106-R01] 실제 알림 링크(ar=요청 번호)가 읽은 쪽 밖이면 상세를 번호로 읽어 그 요청을 연다 — 첫 요청을 열지 않는다', async ({ browser, baseURL }) => {
    const own = await api(baseURL!, 'town');
    // 기관 담당자가 받은 ‘AR-… 확인 요청’ 알림의 링크(서버가 만든 그대로) — 아직 대기인 것
    const wl = await ok<{ items: Ar[] }>(await own.get('/api/v1/admin-requests?status=wait&limit=200'), '대기 목록');
    const nl = await ok<{ items: Array<{ title: string; href: string }> }>(await own.get('/api/v1/notifications?limit=100'), '알림');
    const n = nl.items.find((y) => /[?&]ar=AR-/.test(y.href) && wl.items.some((w) => w.canConfirm && y.href.endsWith(`ar=${encodeURIComponent(w.no)}`)));
    expect(n, '대기 요청의 확인 요청 알림').toBeTruthy();
    const x = wl.items.find((w) => n!.href.endsWith(`ar=${encodeURIComponent(w.no)}`))!;
    expect(n!.href).toBe(`/approvals?box=confirm&ar=${encodeURIComponent(x.no)}`);
    const p = await page(browser, baseURL!, 'town');
    // 읽은 첫 쪽에 그 요청이 없게(다음 쪽이 남은 긴 목록과 같게) — 목록 응답에서 그 행을 빼고 다음 쪽 커서를 둔다. 상세 API는 실제 서버 그대로
    await p.route(/\/api\/v1\/admin-requests\?/, async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as { items: Ar[]; nextCursor: string | null };
      await route.fulfill({ response: res, json: { ...body, items: body.items.filter((y) => y.id !== x.id), nextCursor: body.nextCursor ?? 'next-page' } });
    });
    const one = p.waitForResponse((r) => r.url().endsWith(`/api/v1/admin-requests/${encodeURIComponent(x.no)}`) && r.request().method() === 'GET');
    await p.goto(n!.href);
    expect((await one).status(), '상세를 요청 번호로 읽음(D-142)').toBe(200);
    await expect(row(p, x.no), '읽은 쪽에는 없음').toHaveCount(0);
    await expect(p.locator('#ar-more')).toBeVisible();
    await expect(det(p).locator('h3')).toContainText(`${x.no} · ${x.title}`);
    await expect(p.locator('#ar-ok')).toBeVisible();
    await expect(p).toHaveURL(new RegExp(`ar=${encodeURIComponent(x.no)}`));
    // 진행 중인 경로 처리가 끝날 때까지 기다린 뒤 거둔다(F-1403 · TP4106-R06)
    await p.unrouteAll({ behavior: 'wait' });
  });
});
