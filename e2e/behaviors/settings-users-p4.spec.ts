// 설정 › 사용자 E2E(T-P4-104) — 목업 docs/ux/mockups/settings.html 520 ~ 553 · 574 ~ 581 · 609 ~ 725 · 738 ~ 746 · 767 ~ 812줄 + behaviors/settings.json
// BH-settings-081 · 083 · 087 · 088 · 102 · 104 · 106 ~ 113 · 115 · 117 · 119 · 135 · 156 ~ 158 · N-01 · N-06 · F-1358(계정이 이어진 사업의 기간 연장 · 종료).
// - 실제 API · 실제 DB(iam · org 서버 = T-P4-102). 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - DB 직접 insert 없음 — 사업 만들기 · 이름 · 부서 수정 요청 · 기관 담당자 중지는 그 권한이 있는 시험 계정이 API로 한다.
// - 겸임 · 부여 사유는 화면이 받지만 계약에 칸이 없어 서버로 가지 않는다(F-1374) — 이 파일은 칸의 필수 동작만 본다.
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { mockIdpSsoEnv } from '../fixtures/mock-idp';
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
/** 사업 대상 시스템 — 시드에 없으면 Admin이 API로 만든다(settings-org.spec.ts와 같은 방식) */
async function ensureSystem(api: APIRequestContext, code: string, name: string) {
  if ((await api.get('/api/v1/systems/' + code)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: write('tadm'), data: { code, name, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code.toLowerCase() } });
  if (r.status() !== 201) throw new Error('시스템 ' + code + ' 만들기 실패 ' + r.status() + ' ' + (await r.text()));
}
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const plusDays = (n: number) => ymd(new Date(Date.now() + n * 86_400_000));
const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text });
const pjRow = (page: Page, name: string) => page.locator('#pj-box tbody tr').filter({ hasText: name });
const userRow = (page: Page, id: string) => page.locator(`#u-rows tr[data-u="${id}"]`);
const write = (who: string) => ({ 'idempotency-key': randomUUID(), 'x-neodb-actor': who });

type UserDto = { id: string; name: string; org: string; roles: string[]; systems: string[]; until: string | null; status: string; kind: string; projectId?: string | null; pendingRoles?: string[] };
async function getUser(api: APIRequestContext, id: string): Promise<UserDto> {
  const r = await api.get(`/api/v1/users/${id}`);
  if (!r.ok()) throw new Error(`사용자 ${id} 읽기 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as UserDto;
}
/** 시험 계정이 API로 사전 변경 신청(진행 중 결재 — DB insert 없음, dict-changes-data.ts applyRequest와 같은 경로) */
async function submitDict(baseURL: string, who: string, title: string): Promise<string> {
  const me = await apiAs(baseURL, who);
  try {
    const name = `E2E104${randomUUID().slice(0, 6)}`;
    const r = await me.post('/api/v1/approvals', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { type: 'dict', basket: `E2E104-${randomUUID()}`, title, why: 'T-P4-104 E2E', items: [{ key: 'k1', kind: 'word', op: 'add', name, abbr: 'E2EX' }] },
    });
    if (!r.ok()) throw new Error(`${who} 신청 실패 ${r.status()} ${await r.text()}`);
    return ((await r.json()) as { id: string }).id;
  } finally {
    await me.dispose();
  }
}
let pjDoc = '';
async function patchUser(id: string, data: Record<string, unknown>) {
  const r = await adm.patch(`/api/v1/users/${id}`, { headers: write('tadm'), data });
  if (!r.ok()) throw new Error(`사용자 ${id} 수정 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as { adminRequest: unknown };
}
async function makeProject(name: string, systems: string[]): Promise<string> {
  const r = await adm.post('/api/v1/projects', { headers: write('tadm'), data: { name, vendor: '(주)E2E', kind: 'out', from: plusDays(-10), to: plusDays(60), systems } });
  if (r.status() !== 201) throw new Error(`사업 만들기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { id: string }).id;
}
async function auditActs(api: APIRequestContext): Promise<string[]> {
  const r = await api.get('/api/v1/audit/events?limit=200');
  if (!r.ok()) throw new Error(`감사 로그 읽기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { items: Array<{ act: string }> }).items.map((x) => x.act);
}

let adm: APIRequestContext;
const PJ_NAME = '사용자 E2E 외주 사업';
let pjTo = '';
const NEW_ID = 'e2eout1';
const NEW_NAME = '새 외주 E2E';

test.describe('설정 › 사용자(T-P4-104)', () => {
  test.beforeAll(async ({ baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP');
    pjTo = plusDays(30);
    const r = await adm.post('/api/v1/projects', { headers: write('tadm'), data: { name: PJ_NAME, vendor: '(주)E2E', kind: 'out', from: plusDays(-10), to: pjTo, systems: ['ERP'] } });
    if (r.status() !== 201) throw new Error(`사업 만들기 실패 ${r.status()} ${await r.text()}`);
  });

  test('[BH-settings-087][BH-settings-088][BH-settings-104][BH-settings-113][BH-settings-115][BH-settings-117][N-06][F-1358] 사업을 골라 외주 계정 등록 — 기한 · 소속 · 담당이 채워지고 projectId로 저장 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#users');
    await page.getByRole('button', { name: '사용자 등록' }).click();
    await expect(page.locator('#pn-acct h2')).toHaveText('사용자 등록');
    await expect(page.locator('#uf-org')).toBeFocused();
    await expect(page.locator('#uf-company')).toHaveValue('한국데이터진흥원');
    await expect(page.locator('#pn-acct')).toContainText('로그인 때는 대문자로 쳐도 소문자로 읽습니다 · 등록 뒤 바꿀 수 없습니다');
    const proj = page.getByLabel('사업');
    await expect(proj.locator('option', { hasText: PJ_NAME })).toHaveText(`${PJ_NAME} (~${pjTo})`);
    await proj.selectOption({ label: `${PJ_NAME} (~${pjTo})` });
    await expect(page.locator('#uf-until')).toHaveValue(pjTo);
    await expect(page.getByLabel('소속')).toHaveValue('out');
    await expect(page.locator('#pn-acct input[data-sys="ERP"]')).toBeChecked();
    await page.locator('#uf-company').fill('(주)E2E');
    await page.locator('#uf-org').fill('개발1팀');
    await page.locator('#uf-name').fill(NEW_NAME);
    await page.locator('#uf-phone').fill('01055556666');
    await page.locator('#uf-mail').fill('e2eout1@e2e.co.kr');
    await page.locator('#uf-id').fill(NEW_ID);
    await page.locator('#pn-acct input[data-role="modeler"]').check();
    await page.getByRole('button', { name: '등록', exact: true }).click();
    await expect(toast(page, `${NEW_NAME}(${NEW_ID}) 계정을 만들었습니다 · 감사 로그에 기록`)).toBeVisible();
    const dlg = page.getByRole('dialog', { name: `임시 비밀번호 · ${NEW_NAME}` });
    await expect(dlg).toContainText('이 창을 닫으면 다시 볼 수 없습니다');
    await dlg.getByRole('button', { name: '닫기' }).click();
    await expect(dlg).toBeHidden();
    const u = await getUser(adm, NEW_ID);
    expect(u.kind).toBe('out');
    expect(u.until).toBe(pjTo);
    expect(u.systems).toEqual(['ERP']);
    expect(u.projectId).toMatch(/^PJ-\d+$/);
    expect(await auditActs(adm)).toContain('사용자 등록');
  });

  // TP6G6B5-03 — 기관 인증 방식이 ‘SSO만’이면 등록 안내가 임시 비밀번호 발급이 아니라 시스템 비밀번호를 만들지 않는다는 안내(목업 settings.html 633줄).
  // 방식은 tadm API로 바꾸고(DB 직접 수정 없음 · SSO 칸 = 모의 IdP SAML 값, IdP를 부르지 않음) 끝나면 원래 방식으로 되돌린다.
  test('[TP6G6B5-03][BH-settings-088] 인증 방식 ‘SSO만’ — 사용자 등록 안내 ‘SSO 계정으로 만듭니다 — 이 시스템의 비밀번호는 만들지 않습니다.’ @tadm', async ({ page, accountAuth: auth }) => {
    type Policy = { rev: number; mode: string; sso: unknown; breakGlassNets: string[] };
    const read = async (): Promise<Policy> => {
      const g = await adm.get('/api/v1/auth/policy');
      expect(g.status(), `인증 방식 읽기 ${await g.text()}`).toBe(200);
      return (await g.json()) as Policy;
    };
    const put = async (data: Omit<Policy, 'rev'>) => {
      const r = await adm.put('/api/v1/auth/policy', { headers: { ...write('tadm'), 'if-match': String((await read()).rev) }, data });
      expect(r.status(), `인증 방식 ${data.mode} 저장 ${await r.text()}`).toBe(200);
    };
    const before = await read();
    // SSO만이면 로그인 화면이 ID · 비밀번호를 받지 않는다 — 먼저 로그인하고 나서 방식을 바꾼 뒤 다시 연다
    await open(page, auth, 'tadm', '/settings#users');
    const env = mockIdpSsoEnv('saml');
    await put({ mode: 'sso', sso: { protocol: 'saml', entryUrl: env.entryUrl, issuer: env.NEODB_SSO_ISSUER, spEntityId: env.NEODB_SSO_SP_ENTITY_ID, idClaim: env.NEODB_SSO_ID_CLAIM }, breakGlassNets: [] });
    try {
      await page.reload();
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#au-mode button.on')).toHaveText('SSO만');
      await page.getByRole('button', { name: '사용자 등록' }).click();
      await expect(page.locator('#pn-acct h2')).toHaveText('사용자 등록');
      const caption = page.locator('#pn-acct .banner .caption');
      await expect(caption).toHaveText('SSO 계정으로 만듭니다 — 이 시스템의 비밀번호는 만들지 않습니다.');
      await expect(page.locator('#pn-acct')).not.toContainText('임시 비밀번호');
    } finally {
      await put({ mode: before.mode, sso: before.sso, breakGlassNets: before.breakGlassNets });
    }
    expect((await read()).mode, '원래 방식으로 되돌림').toBe(before.mode);
  });

  test('[F-1358][BH-settings-008][BH-settings-009][R-09] 계정이 이어진 사업의 기간 연장 → 그 계정의 사용 기한도 함께 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    const to = pjRow(page, PJ_NAME).locator('[data-pjto]');
    await expect(to).toHaveValue(pjTo);
    const next = plusDays(90);
    await to.fill(next);
    const dlg = page.getByRole('dialog', { name: '사업 기간 변경' });
    await expect(dlg).toContainText(`${PJ_NAME} 종료일을 ${pjTo} → ${next}로 바꿉니다. 사용 기한이 옛 종료일과 같은 이 사업 계정의 기한도 함께 바뀝니다.`);
    await dlg.getByRole('button', { name: '기간 변경' }).click();
    await expect(toast(page, `${PJ_NAME} 종료일을 ${next}로 바꿨습니다 — 계정 1명의 기한도 함께`)).toBeVisible();
    expect((await getUser(adm, NEW_ID)).until).toBe(next);
    pjTo = next;
  });

  test('[F-1358][BH-settings-012][BH-settings-014][BH-settings-018][N-06] 사업 종료 → 연결된 외부 계정 중지, 끝난 사업은 새 계정 양식에서 빠짐 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    await pjRow(page, PJ_NAME).getByRole('button', { name: '사업 종료…' }).click();
    const dlg = page.getByRole('dialog', { name: `사업 종료 — ${PJ_NAME}` });
    await expect(dlg).toContainText('중지할 외부 계정 1명');
    await expect(dlg.getByRole('checkbox', { name: new RegExp(NEW_NAME) })).toBeChecked();
    const why = dlg.getByLabel(/종료 사유/);
    await expect(why).toHaveValue(`${PJ_NAME} 종료`);
    await why.fill('');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(why).toBeFocused();
    expect((await getUser(adm, NEW_ID)).status).toBe('active');
    await why.fill('E2E 사업 종료');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(toast(page, `${PJ_NAME}: 계정 1명을 중지했습니다`)).toBeVisible();
    await expect(dlg).toBeHidden();
    expect((await getUser(adm, NEW_ID)).status).toBe('stopped');
    expect(await auditActs(adm)).toContain('사업 종료 — 계정 일괄 중지');
    // 끝난 사업은 새 계정 양식의 사업에서 고를 수 없다(BH-settings-104)
    await page.goto('/settings#users');
    await page.getByRole('button', { name: '사용자 등록' }).click();
    await expect(page.getByLabel('사업').locator('option')).not.toContainText([PJ_NAME]);
    await expect(page.getByLabel('사업').locator('option').first()).toHaveText('— 없음');
  });

  test('[BH-settings-106][BH-settings-107][BH-settings-110][BH-settings-081][BH-settings-083][R-03] DA를 새로 주면 영향 띠 → 취소 · 다시 → 부여 사유 → 확인 대기(배지 · 칩 · 패널 띠) @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tmodin');
    await expect(page.locator('#pn-acct h2')).toHaveText('시험 모델러(내부)');
    await page.locator('#pn-acct input[data-role="da"]').check();
    const save = page.getByRole('button', { name: '시험 모델러(내부) 저장' });
    await save.click();
    const band = page.locator('#uf-preview');
    await expect(band).toContainText('저장하면 이렇게 바뀝니다');
    await expect(band).toContainText('늘어나는 일:');
    await expect(band).toContainText('기관 담당자 확인 대기: DA — 확인 전에는 나머지 역할로 일합니다');
    await expect(page.locator('label[for="pv-why"]')).toHaveText('부여 사유 *');
    await page.locator('#pv-no').click();
    await expect(band).toBeHidden();
    expect((await getUser(adm, 'tmodin')).roles).toEqual(['modeler']);
    await save.click();
    await expect(band).toBeVisible();
    await page.locator('#pv-why').fill('2단계 사업 DA');
    await page.locator('#pv-yes').click();
    await expect(toast(page, '시험 모델러(내부): DA는 기관 담당자 확인 뒤 적용됩니다')).toBeVisible();
    const u = await getUser(adm, 'tmodin');
    expect(u.roles).toEqual(['modeler']);
    expect(u.pendingRoles).toEqual(['da']);
    await expect(page.locator('#uf-pending')).toContainText('역할 확인 대기 — 역할 부여 — 시험 모델러(내부): DA');
    await expect(page.locator('#uf-pending')).toContainText('기관 담당자가 확인하면 적용됩니다');
    await expect(userRow(page, 'tmodin').locator('.badge.b-warning', { hasText: '확인 대기' })).toBeVisible();
    await page.locator('#u-st').getByRole('button', { name: '확인 대기' }).click();
    await expect(page.locator('#u-rows tr[data-u]')).toHaveCount(1);
    await expect(userRow(page, 'tmodin')).toBeVisible();
    await expect(page.locator('#u-count')).toContainText('상태: 확인 대기');
  });

  test('[BH-settings-108][BH-settings-109] 위험한 겸임(DA + 기관 담당자) — ‘겸임 · 부여 사유 *’를 비우고 [이대로 저장]이면 빨간 표시 · 포커스 · 저장 안 됨 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tda');
    await expect(page.locator('#pn-acct h2')).toHaveText('시험 DA');
    await page.locator('#pn-acct input[data-role="owner"]').check();
    await page.getByRole('button', { name: '시험 DA 저장' }).click();
    const band = page.locator('#uf-preview');
    await expect(band).toContainText('위험한 겸임 — DA + 기관 담당자 — 한 문서의 두 단계를 같은 사람이 맡을 수 없어 결재선이 좁아집니다');
    await expect(page.locator('label[for="pv-why"]')).toHaveText('겸임 · 부여 사유 *');
    await page.locator('#pv-yes').click();
    await expect(page.locator('#pv-why')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#pv-why')).toBeFocused();
    await page.locator('#pv-no').click();
    const u = await getUser(adm, 'tda');
    expect(u.roles).toEqual(['da']);
    expect(u.pendingRoles ?? []).toEqual([]);
  });

  test('[BH-settings-102] 외주 계정에 담당 ‘전체’ — 첫 저장은 안내로 멈추고, 다시 누르면 저장 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tmod');
    await expect(page.locator('#pn-acct h2')).toHaveText('시험 모델러(외주)');
    await page.locator('#pn-acct input[data-sys="전체"]').check();
    const save = page.getByRole('button', { name: '시험 모델러(외주) 저장' });
    await save.click();
    await expect(page.locator('#ue-systems')).toHaveText('외주 · 감리에게 담당 ‘전체’를 주면 앞으로 등록되는 시스템도 포함됩니다 — 다시 [저장]을 누르면 그대로 저장합니다');
    expect((await getUser(adm, 'tmod')).systems).toEqual(['ERP']);
    await save.click();
    await expect(page.locator('#uf-preview')).toContainText('담당 시스템: ERP → ');
    await page.locator('#pv-yes').click();
    await expect(toast(page, '시험 모델러(외주) 정보를 저장했습니다 · 감사 로그에 기록')).toBeVisible();
    expect((await getUser(adm, 'tmod')).systems).toContain('전체');
  });

  // TP4104-04 · D-141 — 요청을 만든 Admin이 아닌 다른 Admin(tadm)은 대기 요청을 읽을 수 없어도(열람 범위 그대로) 사용자 목록의 확인 대기 여부로 배지 · 칩이 보인다.
  // 자료는 모두 API: tadm이 둘째 Admin 등록 → 기관 담당자(town) 확인 → 둘째 Admin이 임시 비밀번호를 바꾸고 tbiz의 담당 시스템을 넓힘(role_widen — 대기 역할은 비어 있음).
  test('[BH-settings-110][BH-settings-083][TP4104-04] 다른 Admin이 만든 담당 넓히기 확인 대기 — 요청은 안 보여도 목록 배지 · ‘확인 대기’ 칩에 잡힘 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    const ADM2 = 'e2eadm2';
    await ensureSystem(adm, 'E2EWD', 'E2E 넓히기 시험');
    const made = await adm.post('/api/v1/users', {
      headers: write('tadm'),
      data: { id: ADM2, company: '한국데이터', org: '정보팀', name: '둘째 Admin E2E', phone: '010-5555-0002', mail: `${ADM2}@example.co.kr`, roles: ['admin'], systems: ['전체'] },
    });
    expect(made.status(), await made.text()).toBe(201);
    const { tempPassword, adminRequest } = (await made.json()) as { tempPassword: string; adminRequest: { id: string } | null };
    expect(adminRequest, '높은 역할(Admin)은 기관 담당자 확인 요청').not.toBeNull();
    const own = await apiAs(baseURL!, 'town');
    const ok = await own.post(`/api/v1/admin-requests/${adminRequest!.id}/confirm`, { headers: { 'if-match': '1', 'x-neodb-actor': 'town' } });
    expect(ok.status(), await ok.text()).toBe(200);
    const next = `A!7#${randomUUID().replace(/-/g, '').slice(0, 12)}z`;
    const first = await request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
    expect((await first.post('/api/v1/auth/login', { data: { id: ADM2, password: tempPassword } })).status()).toBe(200);
    const ch = await first.post('/api/v1/auth/password', { data: { current: tempPassword, next } });
    expect(ch.status(), await ch.text()).toBeLessThan(300);
    await first.dispose();
    const adm2 = await request.newContext({ baseURL: baseURL!, extraHTTPHeaders: { origin: baseURL! } });
    expect((await adm2.post('/api/v1/auth/login', { data: { id: ADM2, password: next } })).status()).toBe(200);
    const widen = await adm2.patch('/api/v1/users/tbiz', { headers: write(ADM2), data: { systems: ['E2EWD', 'ERP'] } });
    expect(widen.status(), await widen.text()).toBe(200);
    expect(((await widen.json()) as { adminRequest: { kind: string } | null }).adminRequest).toMatchObject({ kind: 'role_widen' });
    await adm2.dispose();
    // tadm은 이 요청을 읽을 수 없다(열람 범위 그대로) — 대기 역할도 비어 있다
    const seen = (await (await adm.get('/api/v1/admin-requests?status=wait&limit=100')).json()) as { items: { kind: string; target: string | null }[] };
    expect(seen.items.filter((r) => r.target === 'tbiz')).toEqual([]);
    const tbiz = (await getUser(adm, 'tbiz')) as UserDto & { pendingWait?: boolean };
    expect(tbiz.pendingRoles).toEqual([]);
    expect(tbiz.pendingWait).toBe(true);

    await open(page, auth, 'tadm', '/settings#users');
    await expect(userRow(page, 'tbiz').locator('.badge.b-warning', { hasText: '확인 대기' })).toBeVisible();
    await page.locator('#u-st').getByRole('button', { name: '확인 대기' }).click();
    await expect(userRow(page, 'tbiz')).toBeVisible();
    await expect(page.locator('#u-count')).toContainText('상태: 확인 대기');
  });

  test('[BH-settings-119] 자기 계정 — 경고 · 사업 · 역할 · 담당 흐림 · 계정 관리 없음 · ‘내 정보 저장’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tadm');
    await expect(page.locator('#pn-acct')).toContainText('자기 역할과 계정 상태는 스스로 바꿀 수 없습니다. 연락처는 바꿀 수 있습니다.');
    await expect(page.getByLabel('사업')).toBeDisabled();
    await expect(page.getByLabel('소속')).toBeDisabled();
    await expect(page.locator('#pn-acct input[data-role="da"]')).toBeDisabled();
    await expect(page.locator('#pn-acct input[data-sys="ERP"]')).toBeDisabled();
    await expect(page.locator('#pn-acct .dz')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '내 정보 저장' })).toBeVisible();
  });

  test('[BH-settings-156][BH-settings-157] 이름 · 부서 수정 요청 띠 → [승인] → 확인 창 → 바뀐 부서 · 감사 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    const me = await apiAs(baseURL!, 'tmodin');
    const r = await me.post('/api/v1/me/profile-request', { headers: write('tmodin'), data: { name: '시험 모델러(내부)', org: 'E2E 새 부서', why: '부서 이동' } });
    expect(r.status(), await r.text()).toBeLessThan(300);
    await open(page, auth, 'tadm', '/settings?user=tmodin');
    const ban = page.locator('#pr-ban');
    await expect(ban).toContainText('이름 · 부서 수정 요청 — 부서');
    await expect(ban).toContainText('→ E2E 새 부서');
    await expect(ban).toContainText('부서 이동');
    await ban.getByRole('button', { name: '승인' }).click();
    const dlg = page.getByRole('dialog', { name: '이름 · 부서 수정 승인' });
    await expect(dlg).toContainText('결재 문서 · 감사 기록에 남은 예전 이름은 그대로입니다.');
    await dlg.getByRole('button', { name: '승인' }).click();
    await expect(toast(page, '승인했습니다 — 이름 · 부서를 바꾸고 신청자에게 알렸습니다')).toBeVisible();
    await expect(ban).toBeHidden();
    expect((await getUser(adm, 'tmodin')).org).toBe('E2E 새 부서');
    await me.dispose();
  });

  test('[BH-settings-158][BH-settings-156] [거절] → 사유 비우면 오류 → 사유 입력 → 요청 지움 · 감사, 본인 요청은 다른 Admin이 처리 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    const me = await apiAs(baseURL!, 'tmodin');
    const r = await me.post('/api/v1/me/profile-request', { headers: write('tmodin'), data: { name: '시험 모델러(내부)', org: 'E2E 다른 부서', why: '조직 개편' } });
    expect(r.status(), await r.text()).toBeLessThan(300);
    const mine = await adm.post('/api/v1/me/profile-request', { headers: write('tadm'), data: { name: '시험 관리자', org: '데이터정책팀', why: '개명' } });
    expect(mine.status(), await mine.text()).toBeLessThan(300);
    await open(page, auth, 'tadm', '/settings?user=tmodin');
    const ban = page.locator('#pr-ban');
    await expect(ban).toContainText('→ E2E 다른 부서');
    await ban.getByRole('button', { name: '거절' }).click();
    const dlg = page.getByRole('dialog', { name: '이름 · 부서 수정 요청 거절 — 시험 모델러(내부)' });
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(dlg).toContainText('거절 사유을(를) 적어 주세요');
    await dlg.getByLabel(/거절 사유/).fill('증빙 없음');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toast(page, '요청을 거절하고 신청자에게 알렸습니다')).toBeVisible();
    await expect(ban).toBeHidden();
    expect((await getUser(adm, 'tmodin')).org).toBe('E2E 새 부서');
    // 본인 요청 — 버튼 대신 안내
    await page.locator('#u-rows tr[data-u="tadm"]').click();
    await expect(ban).toContainText('본인 요청은 다른 Admin이 처리합니다');
    await expect(ban.getByRole('button')).toHaveCount(0);
    await me.dispose();
  });

  test('[BH-settings-135] 사용 중지 확인 띠 — 로그인이 막히고 이력은 남음 · 세션 종료 안내 · 사유 칸, 취소하면 닫힘 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tmulti');
    await page.getByRole('button', { name: '사용 중지' }).click();
    const ask = page.locator('#ua-ask');
    await expect(ask).toContainText('시험 겸임(모델러+DA) 계정 사용 중지 — 로그인이 막히고, 이력은 그대로 남습니다.');
    await expect(ask).toContainText('열려 있는 세션은 바로 끝납니다.');
    await expect(page.locator('#ua-why')).toBeFocused();
    await page.locator('#ua-no').click();
    await expect(page.locator('#ua-why')).toHaveCount(0);
    expect((await getUser(adm, 'tmulti')).status).toBe('active');
  });

  test('[BH-settings-111][BH-settings-112][N-01] 기관 담당자가 모두 중지되면 — 높은 역할은 ‘확인할 기관 담당자가 없습니다’, 기관 담당자만 주면 첫 1명 바로 지정 @tadm', async ({ page, accountAuth: auth }) => {
    for (const id of ['town', 'town2']) {
      const r = await adm.post(`/api/v1/users/${id}/stop`, { headers: write('tadm'), data: { why: 'E2E 첫 기관 담당자 시험' } });
      expect(r.status(), await r.text()).toBe(200);
    }
    await open(page, auth, 'tadm', '/settings?user=tbiz');
    await expect(page.locator('#pn-acct h2')).toHaveText('시험 업무 담당자');
    await page.locator('#pn-acct input[data-role="da"]').check();
    const save = page.getByRole('button', { name: '시험 업무 담당자 저장' });
    await save.click();
    await expect(page.locator('#uf-noconf')).toHaveText(
      '확인할 기관 담당자가 없습니다 — DA · 기관 담당자 · Admin · 감리를 주려면 신청자(나)와 받는 사람이 아닌 기관 담당자가 확인한 뒤 적용됩니다. 기관 담당자가 아무도 없을 때만 Admin이 첫 1명을 바로 지정할 수 있습니다.',
    );
    await expect(page.locator('#uf-preview')).toHaveCount(0);
    expect((await getUser(adm, 'tbiz')).roles).toEqual(['biz']);
    // 기관 담당자만 새로 주면 첫 1명은 바로(N-01)
    await page.locator('#pn-acct input[data-role="da"]').uncheck();
    await page.locator('#pn-acct input[data-role="owner"]').check();
    await save.click();
    const band = page.locator('#uf-preview');
    await expect(band).toContainText('기관 담당자가 아무도 없어 첫 1명은 바로 지정합니다(감사 로그 · 알림).');
    await expect(page.locator('label[for="pv-why"]')).toHaveText('부여 사유 *');
    await page.locator('#pv-why').fill('기관 담당자 공백');
    await page.locator('#pv-yes').click();
    await expect(toast(page, '시험 업무 담당자 정보를 저장했습니다 · 감사 로그에 기록')).toBeVisible();
    const u = await getUser(adm, 'tbiz');
    expect(u.roles).toContain('owner');
    expect(u.pendingRoles ?? []).toEqual([]);
    expect(await auditActs(adm)).toContain('첫 기관 담당자 지정');
  });

  // TP4104-02 · D-137 — 영향 보기와 저장이 같은 ‘변경 후’ 기한으로 판단. 앞 시험에서 첫 기관 담당자가 된 tbiz를 API로 중지해 기관 담당자 0명을 만든다
  test('[BH-settings-112][N-01] 기관 담당자 0명 · 기한이 지난 계정 — 기한을 늘리며 기관 담당자를 주면 ‘확인할 기관 담당자가 없습니다’ 대신 첫 1명 바로 지정 @tadm', async ({ page, accountAuth: auth }) => {
    const r = await adm.post('/api/v1/users/tbiz/stop', { headers: write('tadm'), data: { why: 'E2E 기관 담당자 0명' } });
    expect(r.status(), await r.text()).toBe(200);
    const before = await getUser(adm, 'texp');
    expect(before.until! < plusDays(0)).toBe(true);
    await open(page, auth, 'tadm', '/settings?user=texp');
    await expect(page.locator('#pn-acct h2')).toHaveText('시험 기한 만료');
    const until = plusDays(120);
    await page.locator('#uf-until').fill(until);
    await page.locator('#pn-acct input[data-role="owner"]').check();
    await page.getByRole('button', { name: '시험 기한 만료 저장' }).click();
    await expect(page.locator('#uf-preview')).toContainText('기관 담당자가 아무도 없어 첫 1명은 바로 지정합니다(감사 로그 · 알림).');
    await expect(page.locator('#uf-noconf')).toHaveCount(0);
    await page.locator('#pv-why').fill('기한 연장 · 기관 담당자 공백');
    await page.locator('#pv-yes').click();
    await expect(toast(page, '시험 기한 만료 정보를 저장했습니다 · 감사 로그에 기록')).toBeVisible();
    const u = await getUser(adm, 'texp');
    expect(u.roles).toContain('owner');
    expect(u.until).toBe(until);
    expect(u.pendingRoles ?? []).toEqual([]);
  });

  // D-132 ② · TP4104-05 — 계정이 이어진 사업 종료의 거절 경로와 실제 인계 · 내부 계정 사업 연결 해제. 시험 자료는 모두 API로(DB insert 없음).
  // BH-settings-016(고른 계정을 중지하면 Admin 0명)은 실행자(사용 중 Admin · 중지 대상 아님)가 늘 남아 실제 자료로는 만들 수 없다 — 규칙 단위 시험 몫(보고).
  test('[BH-settings-015][BH-settings-012] 인계할 일(진행 중 신청)이 있는데 넘겨받을 내부 모델러가 없으면 — ‘인계할 일이 있습니다 — 인수자를 고르세요’, 종료 안 됨 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    await ensureSystem(adm, 'E2EPJ', 'E2E 인계 시험');
    const name = 'E2E 인수자 없는 사업';
    const pj = await makeProject(name, ['E2EPJ']);
    await patchUser('tmod', { projectId: pj });
    const doc = await submitDict(baseURL!, 'tmod', 'E2E 인계 신청');
    pjDoc = doc;
    await open(page, auth, 'tadm', '/settings#org');
    await pjRow(page, name).getByRole('button', { name: '사업 종료…' }).click();
    const dlg = page.getByRole('dialog', { name: `사업 종료 — ${name}` });
    await expect(dlg.getByRole('checkbox', { name: /시험 모델러\(외주\)/ })).toBeChecked();
    await expect(dlg).toContainText(`진행 중 신청 1건 — ${doc}`);
    await expect(dlg).toContainText('넘겨받을 내부 모델러');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(toast(page, '인계할 일이 있습니다 — 인수자를 고르세요')).toBeVisible();
    await expect(dlg).toBeVisible();
    expect((await getUser(adm, 'tmod')).status).toBe('active');
    await dlg.getByRole('button', { name: '취소' }).click();
  });

  test('[BH-settings-017][BH-settings-018][BH-settings-012][N-06] 인수자가 결재선에 있으면 거절(문서 ID) → 다른 인수자로 실제 인계 · 외부 계정 중지 · 내부 계정은 사업 연결만 해제 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    const name = 'E2E 인계 사업';
    const pj = await makeProject(name, ['ERP']);
    await patchUser('tmod', { projectId: pj });
    await patchUser('tdatmp', { projectId: pj });
    const doc = pjDoc; // 앞 시험의 tmod 진행 중 신청(사업을 옮겨도 신청자 기준으로 따라온다)
    expect(doc).toBeTruthy();
    await open(page, auth, 'tadm', '/settings#org');
    await pjRow(page, name).getByRole('button', { name: '사업 종료…' }).click();
    const dlg = page.getByRole('dialog', { name: `사업 종료 — ${name}` });
    await expect(dlg).toContainText('중지할 외부 계정 1명');
    await expect(dlg).toContainText('내부 계정 1명(시험 DA(임시 비밀번호))은 중지하지 않고 사업 연결만 풉니다.');
    await expect(dlg).toContainText(`진행 중 신청 1건 — ${doc}`);
    // 인수자가 그 문서의 결재선(DA)에 있으면 거절 — BH-settings-017
    await dlg.getByLabel('인수자').selectOption('tmulti');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(toast(page, `인수자가 결재선에 있는 문서가 있습니다(${doc}) — 신청자가 되면 직무 분리가 깨집니다. 다른 인수자를 고르세요`)).toBeVisible();
    expect((await getUser(adm, 'tmod')).status).toBe('active');
    // 결재선에 없는 내부 모델러로 — 실제 인계(BH-settings-018)
    await dlg.getByLabel('인수자').selectOption('tmodin');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(toast(page, `${name}: 계정 1명을 중지했습니다 · 인계 1건 · 감사 로그에 기록`)).toBeVisible();
    await expect(dlg).toBeHidden();
    // 진행 중 신청은 인수자 것으로(이력 ‘인계’) — 인수자가 자기 신청으로 연다
    const heir = await apiAs(baseURL!, 'tmodin');
    const moved = await heir.get(`/api/v1/approvals/${doc}`);
    expect(moved.status(), await moved.text()).toBe(200);
    expect(((await moved.json()) as { req: string }).req).toBe('tmodin');
    await heir.dispose();
    const out = await getUser(adm, 'tmod');
    expect(out.status).toBe('stopped');
    const inner = await getUser(adm, 'tdatmp');
    expect(inner.status).toBe('active');
    expect(inner.projectId ?? null).toBeNull();
    expect(await auditActs(adm)).toContain('사업 종료 — 계정 일괄 중지');
    // 끝난 사업은 계정 양식에서 빠진다
    await page.goto('/settings#users');
    await page.getByRole('button', { name: '사용자 등록' }).click();
    await expect(page.getByLabel('사업').locator('option')).not.toContainText([name]);
  });

  // 목업 settings.html 746 · 744줄의 감사 이름 — 서버(T-P4-102)는 지금 ‘관리 변경 확인 — 적용’ · ‘관리 변경 거절’로 남긴다(서버 결함으로 보고).
  // 다른 시험이 이 차이로 멈추지 않게 맨 끝에 둔다. 단언은 약하게 하지 않는다.
  test('[BH-settings-157][BH-settings-158] 이름 · 부서 수정 승인 · 거절의 감사 이름(목업) @tadm', async () => {
    const acts = await auditActs(adm);
    expect(acts).toContain('이름 · 부서 수정(본인 요청 승인)');
    expect(acts).toContain('이름 · 부서 수정 요청 거절');
  });
});
