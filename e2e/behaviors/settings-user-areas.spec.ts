// 설정 › 사용자 할당 업무 영역 E2E(T-P2-605 · FB-7) — 목업 docs/ux/mockups/settings.html 514 · 546 · 553 · 601 · 602 · 632 ~ 634줄 + behaviors/settings.json BH-settings-155.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - 시드에는 catalog가 없다(D-043) — tadm이 API로 시스템 · 영역을 만든다. 저장 API는 할당 넓히기를 기관 담당자 확인(409 — D-017)으로 막으므로
//   tbiz의 첫 할당은 E2E 시드 명령(npm run e2e:seed:areas — D-044)으로 넣는다(이 파일의 seedAreas 한 곳).
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음).
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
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

/** E2E 할당 시드(D-044) — 이 worktree DB에 npm run e2e:seed:areas */
function seedAreas(user: string, areas: string[]) {
  execFileSync(process.execPath, ['scripts/e2e-seed-user-areas.mjs', '--user', user, '--area', areas.join(',')], { stdio: 'pipe' });
}

async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  const g = await api.get(`/api/v1/systems/${code}`);
  if (g.ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  if (r.status() !== 201) throw new Error(`시스템 ${code} 만들기 실패 ${r.status()} ${await r.text()}`);
}
async function mkArea(api: APIRequestContext, code: string, name: string): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  if (r.status() !== 201) throw new Error(`영역 ${name} 만들기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { id: string }).id;
}

const group = (page: Page) => page.getByRole('group', { name: '할당 업무 영역' });
const box = (page: Page, id: string) => page.locator(`#pn-acct input[data-area="${id}"]`);
const save = (page: Page) => page.getByRole('button', { name: '시험 업무 담당자 저장' }).click();
const areasOf = async (api: APIRequestContext) => ((await (await api.get('/api/v1/users/tbiz')).json()) as { areas: string[] }).areas;

let adm: APIRequestContext;
let eHr = '', pay = '', rq = '';

test.describe('[BH-settings-155] 설정 › 사용자 할당 업무 영역(FB-7)', () => {
  test.beforeAll(async ({ baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
    await ensureSystem(adm, 'RQMS', '요구사항관리', 'PostgreSQL');
    eHr = await mkArea(adm, 'ERP', '인사관리');
    pay = await mkArea(adm, 'ERP', '급여');
    rq = await mkArea(adm, 'RQMS', '요구사항');
    seedAreas('tbiz', [eHr]);
  });
  test.afterAll(async () => {
    await adm?.dispose();
  });

  test('[BH-settings-155][FB-7] 칸 — 역할 설명 · ‘시스템 › 영역’ 체크(role=group) · 지금 할당이 체크됨', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/settings?user=tbiz');
    await expect(page.getByText('할당 영역 업무 검토·담당 시스템 모델 수정·사전 신청')).toBeVisible();
    await expect(group(page)).toBeVisible();
    await expect(group(page)).toHaveAttribute('aria-describedby', 'ue-areas');
    await expect(group(page)).toContainText('통합ERP › 인사관리');
    await expect(group(page)).toContainText('요구사항관리 › 요구사항');
    await expect(box(page, eHr)).toBeChecked();
    await expect(box(page, pay)).not.toBeChecked();
    await expect(box(page, pay)).toBeEnabled();
  });

  test('[BH-settings-155][FB-7] 오류 두 가지 — 담당 시스템 밖 영역(602줄) · 업무 담당자가 아닌데 영역(601줄)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/settings?user=tbiz');
    await box(page, rq).check();
    await save(page);
    await expect(page.locator('#ue-areas')).toHaveText('담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 요구사항');
    await box(page, rq).uncheck();
    await page.locator('#pn-acct input[data-role="biz"]').uncheck();
    await page.locator('#pn-acct input[data-role="modeler"]').check();
    await save(page);
    await expect(page.locator('#ue-areas')).toHaveText('할당 업무 영역은 업무 담당자 역할에만 둡니다');
    await expect(group(page)).toHaveAttribute('aria-disabled', 'true');
    expect(await areasOf(adm)).toEqual([eHr]);
  });

  test('[BH-settings-155][F7-01] 넓히기 저장 → 영향 띠 ‘기관 담당자 확인 대기: 할당 업무 영역 넓히기’ · 부여 사유 → 확인 요청 알림 · 확인 전에는 저장 안 됨', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/settings?user=tbiz');
    await box(page, pay).check();
    await save(page);
    // 목업 settings.html 546: 저장 전 영향 띠 — ‘기관 담당자 확인 대기: 할당 업무 영역 넓히기(급여) — 확인 전에는 나머지 역할로 일합니다’ + 부여 사유 *
    const band = page.getByRole('alert').filter({ hasText: '저장하면 이렇게 바뀝니다' });
    await expect(band).toContainText('기관 담당자 확인 대기: 할당 업무 영역 넓히기(급여) — 확인 전에는 나머지 역할로 일합니다');
    // 사유 없이 [이대로 저장] → 저장하지 않고 사유 칸으로(목업 704)
    await band.getByRole('button', { name: '이대로 저장' }).click();
    await expect(page.locator('#pv-why')).toBeFocused();
    await page.locator('#pv-why').fill('G6S1 넓히기 확인 요청');
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/users/tbiz' && r.request().method() === 'PATCH'),
      band.getByRole('button', { name: '이대로 저장' }).click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    // 목업 553: ‘(이름): 할당 업무 영역 넓히기는 기관 담당자 확인 뒤 적용됩니다’ — 확인 전에는 할당이 그대로
    await expect(page.locator('.toasts')).toContainText('시험 업무 담당자: 할당 업무 영역 넓히기는 기관 담당자 확인 뒤 적용됩니다');
    expect(await areasOf(adm)).toEqual([eHr]);
    // 다음 시험(줄이기)이 대기 요청에 기대지 않게 만든 확인 요청을 취소한다
    const ar = ((await res.json()) as { adminRequest?: { id: string } | null }).adminRequest;
    expect(ar, '확인 요청').toBeTruthy();
    const c = await adm.post(`/api/v1/admin-requests/${ar!.id}/withdraw`, { headers: { 'if-match': String((ar as { rev?: number }).rev ?? 1) } });
    expect(c.status(), await c.text()).toBe(200);
  });

  test('[BH-settings-155][F7-03] 줄이기 저장 → 바로 저장 · 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tadm', '/settings?user=tbiz');
    await expect(box(page, eHr)).toBeChecked();
    await box(page, eHr).uncheck();
    await save(page);
    await expect(page.locator('.toasts')).toContainText('시험 업무 담당자 정보를 저장했습니다');
    expect(await areasOf(adm)).toEqual([]);
  });
});
