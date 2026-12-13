// T-P4-106 — 결재함 › 확인 요청 탭(관리 변경 확인 요청) E2E.
// 기대 근거(목업 = 사양): docs/ux/mockups/approvals.html 205 ~ 248줄(canARbox · drawAR · decide · drawBoxes) +
//   docs/impl/trace/behaviors/approvals.json(BH-approvals-004 · 143 ~ 156) 행 문장.
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음) — 높은 역할 부여 요청 = tadm이 사용자 역할 저장(PATCH /users/{id}).
// - 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다(resetScenarioBeforeAll). 시험은 차례대로(앞 시험이 만든 요청을 뒤 시험이 본다).
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
// - BH-approvals-151(그 밖 사람 — ‘기관 담당자가 확인합니다’)은 시험 계정에 신청자가 아닌 users · settings 보유자가 tadm 하나뿐이라
//   만들 수 없다 — 단위 시험(apps/web/test/approvals-confirm.test.ts)이 본다. 권한 없는 계정 · 신청자 아닌 취소 문구(156)도 버튼이 없어 단위 시험이 본다.
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiLogin, ok, pageAs } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

resetScenarioBeforeAll();

type Ar = { id: string; no: string; status: string; rev: number; until: string; canConfirm: boolean };
const ctxs: APIRequestContext[] = [];
const pages: Page[] = [];
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  ctxs.push(c);
  return c;
}
async function page(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  pages.push(p);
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
});
