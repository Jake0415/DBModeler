// 설정 › 사용자 · 역할 E2E 보강(T-P4-G6S4 — P4 G6 1회차 수정 ④) — 목업 docs/ux/mockups/settings.html 509 ~ 760줄(목록 · 양식 · 계정 패널 · 계정 관리) + behaviors/settings.json
// BH-settings-079 · 082 · 084 · 085 · 086 · 090 · 103 · 105 · 114 · 116 · 118 · 120 ~ 124 · 126 ~ 133 · 136 ~ 138 · 140 · 141 · 149
// (+ 실제 흐름으로 못 만드는 행 125 · 134 · 139는 fixme — 사유는 그 시험). T-P5-005: 001 · 002 계약(중지 사유 · 계정 삭제 · 역할 변경 요청 · 담당 시스템 선택지 · 결재 공백 · 인증 방식 변경)으로 fixme를 풀었다.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll) — 앞 시험 파일이 남긴 계정 상태(중지 · 잠김 · 역할)에 기대지 않는다.
// - DB 직접 insert 없음 — 잠김은 틀린 비밀번호 로그인(API), 준비 수정은 tadm이 API로 한다.
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { mockIdpNext, mockIdpSsoEnv } from '../fixtures/mock-idp';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expectApiError, loginWith, testPassword } from '../scenarios/support';

// ignoreHTTPSErrors: BH-settings-079의 SSO 로그인 — 브라우저는 모의 IdP의 시험 전용 CA를 모른다(p4-304-login-sso와 같음)
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, ignoreHTTPSErrors: true });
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
const write = (who: string) => ({ 'idempotency-key': randomUUID(), 'x-neodb-actor': who });
const toast = (page: Page, text: string | RegExp) => page.locator('.toast').filter({ hasText: text });
const userRow = (page: Page, id: string) => page.locator(`#u-rows tr[data-u="${id}"]`);
const panel = (page: Page) => page.locator('#pn-acct');
const count = (page: Page) => page.locator('#u-count');

type UserDto = { id: string; name: string; status: string; fails: number; pwTemp: boolean; roles: string[]; systems: string[]; lockUntil: string | null; kind: string; until: string | null; projectId: string | null };
async function getUser(api: APIRequestContext, id: string): Promise<UserDto> {
  const r = await api.get(`/api/v1/users/${id}`);
  if (!r.ok()) throw new Error(`사용자 ${id} 읽기 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as UserDto;
}
type AuditItem = { id: string; act: string; target: string; why: string };
async function auditItems(api: APIRequestContext): Promise<AuditItem[]> {
  const r = await api.get('/api/v1/audit/events?limit=100');
  if (!r.ok()) throw new Error(`감사 로그 읽기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { items: AuditItem[] }).items; // 최신이 앞
}
const auditMark = async (api: APIRequestContext) => (await auditItems(api))[0]?.id ?? null;
async function auditSince(api: APIRequestContext, mark: string | null): Promise<AuditItem[]> {
  const xs = await auditItems(api);
  const i = mark === null ? xs.length : xs.findIndex((x) => x.id === mark);
  if (i < 0) throw new Error(`표시한 감사 이벤트 ${mark}가 최근 100건 밖`);
  return xs.slice(0, i);
}
/** 틀린 비밀번호 5번 — 실패 잠금(목업 ‘비밀번호 5회 실패’). DB 직접 수정 없음 */
async function lockByFails(baseURL: string, id: string) {
  const anon = await request.newContext({ baseURL });
  try {
    for (let i = 0; i < 5; i++) {
      const r = await anon.post('/api/v1/auth/login', { data: { id, password: 'Wrong#pass9x' } });
      expect(r.status(), `틀린 비밀번호 ${i + 1}`).toBe(401);
    }
  } finally {
    await anon.dispose();
  }
}
/** 그 사람의 세션이 살아 있는가 — /auth/me 200이면 살아 있음 */
const sessionAlive = async (ctx: APIRequestContext) => (await ctx.get('/api/v1/auth/me')).status() === 200;

let adm: APIRequestContext;
let total = 0;
let base = '';

/** 시스템이 없으면 등록 API로(p4-105 makeSystem과 같음 — DB insert 없음) */
async function ensureSystem(code: string, name: string) {
  if ((await adm.get(`/api/v1/systems/${code}`)).status() !== 404) return;
  const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code, name, description: `E2E ${name}`, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code } });
  expect(mk.status(), await mk.text()).toBe(201);
}
const sysRevOf = async (code: string) => {
  const g = await adm.get(`/api/v1/systems/${code}`);
  expect(g.status(), await g.text()).toBe(200);
  return String(((await g.json()) as { rev: number }).rev);
};
/** 결재 공백 시스템 — 업무 영역이 있는데 담당 DA가 아무도 없다(GAPX — 시드 DA는 ERP · RQMS 담당). 영역 등록 API로 만든다 */
async function ensureGapSystem() {
  await ensureSystem('GAPX', 'E2E공백');
  const l = await adm.get('/api/v1/systems/GAPX/areas');
  const has = l.ok() && ((await l.json()) as { items?: unknown[] }).items?.length;
  if (has) return;
  const a = await adm.post('/api/v1/systems/GAPX/areas', { headers: write('tadm'), data: { name: 'E2E공백 영역' } });
  expect(a.status(), await a.text()).toBe(201);
}
type Gap = { code: string; name: string; steps: ('da' | 'biz' | 'final')[] };
async function approvalGaps(): Promise<Gap[]> {
  const r = await adm.get('/api/v1/approval-gaps');
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { gaps: Gap[] }).gaps;
}
/** 목업 settings.html 751줄 warnGaps 문구(단계 이름 = app.js STEP_NAME) */
const STEP_NAME = { da: 'DA 승인', biz: '업무 검토', final: '최종 승인' } as const;
const gapToast = (gaps: Gap[]) => `결재 담당자가 없는 시스템이 생겼습니다 — ${gaps.map((g) => `${g.name}: ${g.steps.map((s) => STEP_NAME[s]).join(' · ')}`).join(' / ')}. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요`;

/** 등록 본문(내부 직원) — 등록 API 계약 칸만 */
const newUserBody = (id: string, name: string, roles: string[] = ['modeler'], systems: string[] = ['ERP']) => ({
  id, name, company: '시험 기관', org: '정보화팀', phone: '02-555-0199', mail: `${id}@example.com`, kind: 'in', roles, systems,
});
/**
 * 시험 계정을 등록 API로 만든다(DB insert 없음 — p4-106 makeUser 선례). 높은 역할(Admin 등)이면 기관 담당자(town)가 확인 API로 적용한다.
 * 돌려주는 값 = 임시 비밀번호(등록 응답에 한 번)
 */
async function makeUser(id: string, name: string, roles: string[] = ['modeler'], systems: string[] = ['ERP']): Promise<string | null> {
  const r = await adm.post('/api/v1/users', { headers: write('tadm'), data: newUserBody(id, name, roles, systems) });
  expect(r.status(), `사용자 ${id} 등록 — ${await r.text()}`).toBe(201);
  const made = (await r.json()) as { tempPassword: string | null; adminRequest?: { id: string } | null };
  if (made.adminRequest) {
    const own = await apiAs(base, 'town');
    try {
      const l = await own.get('/api/v1/admin-requests?status=wait&limit=100');
      expect(l.status(), await l.text()).toBe(200);
      const x = ((await l.json()) as { items: { id: string; rev: number }[] }).items.find((y) => y.id === made.adminRequest!.id);
      expect(x, `확인 요청 ${made.adminRequest.id}`).toBeTruthy();
      const c = await own.post(`/api/v1/admin-requests/${x!.id}/confirm`, { headers: { ...write('town'), 'if-match': String(x!.rev) } });
      expect(c.status(), `높은 역할 확인 — ${await c.text()}`).toBe(200);
    } finally {
      await own.dispose();
    }
  }
  return made.tempPassword;
}

test.describe('설정 › 사용자 · 역할(T-P4-G6S4)', () => {
  test.beforeAll(async ({ baseURL }) => {
    base = baseURL!;
    adm = await apiAs(baseURL!, 'tadm');
    const r = await adm.get('/api/v1/users');
    expect(r.status()).toBe(200);
    total = ((await r.json()) as { items: unknown[] }).items.length;
    // 회사 · 부서 검색용 — 한 계정만 다른 회사 · 부서로(API 수정, DB insert 없음)
    const p = await adm.patch('/api/v1/users/taud', { headers: write('tadm'), data: { company: 'E2E찾기회사', org: 'E2E찾기부서' } });
    expect(p.status(), await p.text()).toBe(200);
  });
  test.afterAll(async () => {
    await adm?.dispose();
  });

  test('[BH-settings-082][BH-settings-084] 찾기 — 이름 · ID · 회사 · 부서 · 이메일로 거르고, ‘N명 중 M명’ · 검색/상태 칩(× 지움) · 모두 지우기 · 맞는 사람이 없으면 안내 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#users');
    const q = page.getByPlaceholder('이름 · ID · 회사 · 부서 찾기');
    await expect(page.locator('#u-rows tr[data-u]')).toHaveCount(total);
    await expect(count(page)).toHaveText(`${total}명`);
    const only = async (ids: string[]) => {
      await expect(page.locator('#u-rows tr[data-u]')).toHaveCount(ids.length);
      for (const id of ids) await expect(userRow(page, id)).toBeVisible();
    };
    // 이름
    await q.fill('업무 담당자');
    await only(['tbiz']);
    await expect(count(page)).toContainText(`${total}명 중 1명`);
    const qChip = page.getByRole('button', { name: '검색어 지우기' });
    await expect(qChip).toHaveText('검색: 업무 담당자');
    // ID
    await q.fill('tbiz');
    await only(['tbiz']);
    // 회사 · 부서
    await q.fill('E2E찾기회사');
    await only(['taud']);
    await q.fill('E2E찾기부서');
    await only(['taud']);
    // 이메일
    await q.fill('tda2@test.localhost');
    await only(['tda2']);
    // 검색 칩 × → 검색어가 지워진다
    await qChip.click();
    await expect(q).toHaveValue('');
    await expect(count(page)).toHaveText(`${total}명`);
    // 상태
    await page.getByRole('group', { name: '상태' }).getByRole('button', { name: '중지', exact: true }).click();
    await only(['tstop']);
    await expect(count(page)).toContainText(`${total}명 중 1명`);
    const stChip = page.getByRole('button', { name: '상태 필터 지우기' });
    await expect(stChip).toHaveText('상태: 중지');
    await stChip.click();
    await expect(count(page)).toHaveText(`${total}명`);
    // 검색 + 상태 → 모두 지우기
    await q.fill('시험');
    await page.getByRole('group', { name: '상태' }).getByRole('button', { name: '중지', exact: true }).click();
    await expect(count(page).getByRole('button', { name: '검색어 지우기' })).toBeVisible();
    await expect(count(page).getByRole('button', { name: '상태 필터 지우기' })).toBeVisible();
    await count(page).getByRole('button', { name: '모두 지우기' }).click();
    await expect(q).toHaveValue('');
    await expect(count(page)).toHaveText(`${total}명`);
    // 맞는 사람이 없으면
    await q.fill('없는사람zzz');
    await expect(page.locator('#u-rows tr[data-u]')).toHaveCount(0);
    const none = page.locator('#u-rows tr.none');
    await expect(none).toContainText('필터에 맞는 사용자가 없습니다');
    await none.getByRole('button', { name: '모두 지우기' }).click();
    await expect(page.locator('#u-rows tr[data-u]')).toHaveCount(total);
  });

  test('[BH-settings-085] 행 클릭 · Enter → 그 계정이 패널에, 저장하지 않은 입력이 있으면 ‘저장하지 않은 입력’ 확인 창 → [버리고 이동] @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#users');
    await userRow(page, 'tda').click();
    await expect(panel(page).locator('h2')).toHaveText('시험 DA');
    await expect(userRow(page, 'tda')).toHaveAttribute('aria-selected', 'true');
    // Enter
    await userRow(page, 'tmodin').focus();
    await page.keyboard.press('Enter');
    await expect(panel(page).locator('h2')).toHaveText('시험 모델러(내부)');
    // 저장하지 않은 입력 → 다른 행
    await page.locator('#uf-phone').fill('010-9999-0005');
    await userRow(page, 'tda2').click();
    const dlg = page.getByRole('dialog', { name: '저장하지 않은 입력' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('이 계정에 저장하지 않은 입력이 있습니다. 버리면 되돌릴 수 없습니다.');
    await dlg.getByRole('button', { name: '버리고 이동' }).click();
    await expect(dlg).toBeHidden();
    await expect(panel(page).locator('h2')).toHaveText('시험 DA2');
    expect((await adm.get('/api/v1/users/tmodin').then((r) => r.json())).phone, '버린 입력은 저장되지 않았다').toBe('010-0000-0005');
  });

  test('[BH-settings-086] 주소 ?user=ID → 사용자 · 역할 탭이 열리고 그 계정이 선택됨 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tda2');
    await expect(page.getByRole('tab', { name: '사용자 · 역할' })).toHaveAttribute('aria-selected', 'true');
    await expect(userRow(page, 'tda2')).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('h2')).toHaveText('시험 DA2');
    await expect(page.locator('#uf-name')).toHaveValue('시험 DA2');
  });

  test('[BH-settings-090][BH-settings-114] 등록 양식 — 필수 칸을 비우고 [등록] → 칸 아래 ‘(이름)을/를 입력하세요’ · 요약 · 첫 칸 포커스, [취소] → 보던 계정으로 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tda');
    await expect(panel(page).locator('h2')).toHaveText('시험 DA');
    await page.getByRole('button', { name: '사용자 등록' }).click();
    await expect(panel(page).locator('h2')).toHaveText('사용자 등록');
    for (const k of ['company', 'org', 'name', 'phone', 'mail']) await page.locator(`#uf-${k}`).fill('');
    await page.locator('#uf-save').click();
    await expect(page.locator('#ue-company')).toHaveText('회사명을 입력하세요');
    await expect(page.locator('#ue-org')).toHaveText('부서명을 입력하세요');
    await expect(page.locator('#ue-name')).toHaveText('이름을 입력하세요');
    await expect(page.locator('#ue-phone')).toHaveText('전화번호를 입력하세요');
    await expect(page.locator('#ue-mail')).toHaveText('이메일을 입력하세요');
    await expect(page.locator('#uf-sum')).toContainText('입력을 확인하세요 — 회사명 · 부서명 · 이름 · 전화번호 · 이메일');
    await expect(page.locator('#uf-company')).toBeFocused();
    await expect(page.locator('#uf-company')).toHaveAttribute('aria-invalid', 'true');
    // BH-settings-114 — [취소] → 등록 양식을 닫고 보던 계정(tda)으로
    await page.locator('#uf-cancel').click();
    await expect(panel(page).locator('h2')).toHaveText('시험 DA');
    await expect(userRow(page, 'tda')).toHaveAttribute('aria-selected', 'true');
  });

  test('[BH-settings-103][BH-settings-105] 소속 · 조회 범위 예외 · 사용 기한 * / 조회만 ↔ 역할 · 역할 설명 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#users');
    await page.getByRole('button', { name: '사용자 등록' }).click();
    const kind = page.locator('#uf-kind');
    const scope = page.locator('#uf-scope-t');
    const untilLbl = page.locator('label[for="uf-until"]');
    await kind.selectOption('in');
    await expect(scope).toContainText('기관 전체');
    await expect(scope).toContainText('내부 기본');
    await expect(untilLbl).not.toContainText('*');
    await kind.selectOption('out');
    await expect(scope).toContainText('담당 시스템만');
    await expect(scope).toContainText('외주 기본');
    await expect(untilLbl).toContainText('*');
    await kind.selectOption('aud');
    await expect(scope).toContainText('담당 시스템만');
    await expect(scope).toContainText('감리 기본');
    await expect(untilLbl).toContainText('*');
    // 예외 → 반대 범위 + ‘예외’ 배지 + 사유 칸
    await expect(page.locator('#uf-scwhy')).toHaveCount(0);
    await page.locator('#uf-scx').check();
    await expect(scope.locator('b')).toHaveText('기관 전체');
    await expect(scope.locator('.badge')).toHaveText('예외');
    await expect(page.getByLabel('조회 범위 예외 사유')).toBeVisible();
    await kind.selectOption('in');
    await expect(scope.locator('b')).toHaveText('담당 시스템만');
    await expect(scope.locator('.badge')).toHaveText('예외');
    await page.locator('#uf-scx').uncheck();
    await expect(scope.locator('b')).toHaveText('기관 전체');
    await expect(page.locator('#uf-scwhy')).toHaveCount(0);
    // BH-settings-105 — 역할 설명 · 조회만 ↔ 역할
    const roles = page.getByRole('group', { name: '역할' });
    for (const [r, d] of [['modeler', '모델 편집·사전 신청'], ['da', '1단계 승인·후보 큐'], ['owner', '최종 승인'], ['admin', '설정·사용자']] as const) {
      await expect(roles.locator('label').filter({ has: page.locator(`input[data-role="${r}"]`) })).toContainText(d);
    }
    await roles.locator('input[data-role="modeler"]').check();
    await roles.locator('input[data-role="da"]').check();
    const viewOnly = page.locator('#uf-viewonly');
    await viewOnly.check();
    await expect(roles.locator('input[data-role]:checked')).toHaveCount(0);
    await roles.locator('input[data-role="modeler"]').check();
    await expect(viewOnly).not.toBeChecked();
    await expect(roles.locator('input[data-role="modeler"]')).toBeChecked();
  });

  test('[BH-settings-118] 계정 선택 → 이름 · 회사 · 부서 · ID · 로그인 계정 · 소속 · 사업 · 사용 기한 · 역할 · 담당 시스템, 계정 관리 버튼은 상태에 따라 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    await lockByFails(baseURL!, 'tview');
    // 사업 · 사용 기한이 있는 외주 계정(TP4G6S4-03) — tmod(외주 · 사업 있음)의 기한을 API로 정해 둔다(사업 기간 안 — 오늘 + 20일)
    const mod0 = await getUser(adm, 'tmod');
    expect(mod0.kind, 'tmod = 외주').toBe('out');
    expect(mod0.projectId, 'tmod = 사업 있음').toBeTruthy();
    const pjRes = await adm.get('/api/v1/projects');
    expect(pjRes.status(), await pjRes.text()).toBe(200);
    const pj = ((await pjRes.json()) as { items: { id: string; name: string; to: string }[] }).items.find((x) => x.id === mod0.projectId);
    expect(pj, 'tmod의 사업이 사업 목록에').toBeTruthy();
    const d20 = new Date(Date.now() + 20 * 86_400_000);
    const until = `${d20.getFullYear()}-${String(d20.getMonth() + 1).padStart(2, '0')}-${String(d20.getDate()).padStart(2, '0')}`;
    expect(until <= pj!.to, '기한이 사업 기간 안').toBe(true);
    const up = await adm.patch('/api/v1/users/tmod', { headers: write('tadm'), data: { until } });
    expect(up.status(), await up.text()).toBe(200);
    expect((await getUser(adm, 'tmod')).until).toBe(until);
    await open(page, auth, 'tadm', '/settings?user=tda');
    const p = panel(page);
    await expect(p.locator('h2')).toHaveText('시험 DA');
    await expect(p.locator('.rp-sub')).toHaveText('시험기관 · 시험 · tda');
    const kv = p.locator('dl.kv');
    const dd = (t: string) => kv.locator('dt', { hasText: t }).locator('xpath=following-sibling::dd[1]');
    await expect(dd('ID')).toHaveText('tda');
    await expect(dd('인증')).toHaveText('ID · 비밀번호');
    await expect(dd('비밀번호')).toHaveText(/^\d{4}-\d{2}-\d{2} 변경$/);
    await expect(dd('상태')).toHaveText('사용');
    await expect(dd('등록')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
    await expect(p).toContainText('소속 · 사용 기한');
    await expect(page.locator('#uf-kind')).toHaveValue('in');
    await expect(page.locator('#uf-scope-t')).toContainText('기관 전체');
    await expect(p.locator('input[data-role="da"]')).toBeChecked();
    await expect(p.locator('input[data-role="modeler"]')).not.toBeChecked();
    await expect(p.getByRole('group', { name: '담당 시스템' }).getByRole('checkbox', { name: 'ERP' })).toBeChecked();
    // 계정 관리 버튼(상태에 따라) — 다른 사람 계정: 비밀번호 초기화 · 사용 중지(사용 중), 잠금 해제 · 다시 사용 없음
    await expect(p).toContainText('계정 관리');
    await expect(page.locator('#ua-reset')).toHaveText('비밀번호 초기화');
    await expect(page.locator('#ua-stop')).toHaveText('사용 중지');
    await expect(page.locator('#ua-unlock')).toHaveCount(0);
    await expect(page.locator('#ua-resume')).toHaveCount(0);
    // 외주 계정 — 소속 ‘외주’ · 사업(이름 (~끝 날짜)) · 사용 기한(API로 정한 값)
    await userRow(page, 'tmod').click();
    await expect(p.locator('h2')).toHaveText('시험 모델러(외주)');
    await expect(page.locator('#uf-kind')).toHaveValue('out');
    await expect(page.locator('#uf-proj')).toHaveValue(pj!.id);
    await expect(page.locator('#uf-proj option:checked')).toHaveText(`${pj!.name} (~${pj!.to})`);
    await expect(page.locator('#uf-until')).toHaveValue(until);
    // 임시 비밀번호 배지
    await userRow(page, 'tdatmp').click();
    await expect(dd('비밀번호')).toContainText('임시 비밀번호');
    // 잠김 — ‘잠김’ + ‘비밀번호 5회 실패’ · [잠금 해제]
    await userRow(page, 'tview').click();
    await expect(dd('상태')).toContainText('잠김');
    await expect(dd('상태')).toContainText('비밀번호 5회 실패');
    await expect(page.locator('#ua-unlock')).toHaveText('잠금 해제');
    // 중지 — ‘사용 중지’ · [다시 사용](사용 중지 버튼 없음)
    await userRow(page, 'tstop').click();
    await expect(dd('상태')).toContainText('사용 중지');
    await expect(page.locator('#ua-resume')).toHaveText('다시 사용');
    await expect(page.locator('#ua-stop')).toHaveCount(0);
    // 자기 계정에는 계정 관리가 없다
    await userRow(page, 'tadm').click();
    await expect(p.getByText('계정 관리', { exact: true })).toHaveCount(0);
  });

  test('[BH-settings-118] 중지 계정의 상태 — ‘사용 중지’ 뒤에 중지 사유(T-P5-001 stopWhy) @tadm', async ({ page, accountAuth: auth }) => {
    // 준비: 새 계정을 등록 API로 만들고 사유와 함께 사용 중지(API — DB 수정 없음)
    await makeUser('tstopw', 'E2E 중지 사유');
    const st = await adm.post('/api/v1/users/tstopw/stop', { headers: write('tadm'), data: { why: 'E2E 휴직 — 2027년 복귀' } });
    expect(st.status(), await st.text()).toBe(200);
    expect((await getUser(adm, 'tstopw')) as UserDto & { stopWhy: string | null }).toEqual(expect.objectContaining({ status: 'stopped', stopWhy: 'E2E 휴직 — 2027년 복귀' }));
    await open(page, auth, 'tadm', '/settings?user=tstopw');
    const dd = panel(page).locator('dl.kv dt', { hasText: '상태' }).locator('xpath=following-sibling::dd[1]');
    await expect(dd).toHaveText('사용 중지 E2E 휴직 — 2027년 복귀');
    await expect(dd.locator('.caption.muted')).toHaveText('E2E 휴직 — 2027년 복귀');
  });

  test('[BH-settings-130][BH-settings-138] 계정 관리 [삭제] · 이력 안내 — 이력이 있으면 ‘이력이 있어 삭제할 수 없습니다(…) — 퇴사·전출은 사용 중지하세요. …’, [삭제] → 오류 · 지우지 않음 @tadm', async ({ page, accountAuth: auth }) => {
    // 이력이 있는 계정 — 새 계정(등록 API)이 첫 로그인 · 비밀번호 바꾸기 뒤 역할 변경 요청을 낸다(감사 ‘역할 · 담당 변경 요청’ = 계정 사건이 아닌 업무 이력, DB 수정 없음)
    const temp = (await makeUser('thist', 'E2E 이력 있음'))!;
    const u = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
    try {
      const l = await u.post('/api/v1/auth/login', { data: { id: 'thist', password: temp } });
      expect(l.status(), await l.text()).toBe(200);
      const pw = await u.post('/api/v1/auth/password', { data: { current: temp, next: testPassword() } });
      expect(pw.status(), await pw.text()).toBe(200);
      const rq = await u.post('/api/v1/me/role-request', { headers: write('thist'), data: { want: 'role', role: 'da', why: 'E2E 이력 만들기' } });
      expect(rq.status(), await rq.text()).toBe(201);
    } finally {
      await u.dispose();
    }
    type Check = { deletable: boolean; reason: string | null; hint: string; history: Record<'docs' | 'batches' | 'audits' | 'cands', number> };
    const cr = await adm.get('/api/v1/users/thist/delete-check');
    expect(cr.status(), await cr.text()).toBe(200);
    const who = { id: 'thist', c: (await cr.json()) as Check };
    expect({ reason: who.c.reason, deletable: who.c.deletable }).toEqual({ reason: 'has_history', deletable: false });
    expect(who.c.history.audits, '감사 이력').toBeGreaterThan(0);
    const label = { docs: '결재 문서', batches: '엑셀 묶음', audits: '감사 기록', cands: '후보' } as const;
    const parts = (Object.keys(label) as (keyof typeof label)[]).filter((k) => who!.c.history[k] > 0).map((k) => `${label[k]} ${who!.c.history[k]}`).join(' · ');
    await open(page, auth, 'tadm', `/settings?user=${who!.id}`);
    // 130 — 계정 관리 영역: 상태에 맞는 버튼 + [삭제], 아래 이력 안내
    const dz = panel(page).locator('.dz');
    await expect(dz.locator('.section-t')).toHaveText('계정 관리');
    await expect(page.locator('#ua-del')).toHaveText('삭제');
    await expect(page.locator('#ua-delhint')).toHaveText(`이력이 있어 삭제할 수 없습니다(${parts}) — 퇴사·전출은 사용 중지하세요. 이력과 결재 기록은 그대로 남습니다.`);
    // 138 — [삭제] → 오류, 확인 띠 없음 · 계정 그대로
    await page.locator('#ua-del').click();
    await expect(toast(page, `이력이 있어 삭제할 수 없습니다(${parts}) — 사용 중지하세요`)).toBeVisible();
    await expect(page.locator('#ua-delask')).toHaveCount(0);
    expect((await adm.get(`/api/v1/users/${who!.id}`)).status()).toBe(200);
  });

  test('[BH-settings-130][BH-settings-140] 이력 없는 계정 — 안내 ‘이력이 없는 계정만…’ · [삭제] → 확인 띠(취소는 띠만 닫음) → [삭제] 확정 → 지움 · ID 예약 · 감사 ‘사용자 삭제’ @tadm', async ({ page, accountAuth: auth }) => {
    await makeUser('tdelx', 'E2E 삭제 대상');
    await open(page, auth, 'tadm', '/settings?user=tdelx');
    await expect(panel(page).locator('h2')).toHaveText('E2E 삭제 대상');
    await expect(page.locator('#ua-delhint')).toHaveText('이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.');
    const before = count(page);
    const n0 = Number((await before.textContent())!.replace(/\D/g, ''));
    // 확인 띠 — 취소는 띠만 닫고 아무것도 지우지 않는다
    await page.locator('#ua-del').click();
    const band = page.locator('#ua-delask');
    await expect(band).toContainText('E2E 삭제 대상(tdelx) 계정 삭제 — 되돌릴 수 없습니다. 이 ID는 다시 쓸 수 없게 예약됩니다.');
    await expect(band.locator('b')).toHaveText('E2E 삭제 대상(tdelx) 계정 삭제');
    await band.getByRole('button', { name: '취소' }).click();
    await expect(band).toHaveCount(0);
    expect((await adm.get('/api/v1/users/tdelx')).status(), '취소는 지우지 않음').toBe(200);
    // 확정
    const mark = await auditMark(adm);
    await page.locator('#ua-del').click();
    await band.getByRole('button', { name: '삭제' }).click();
    await expect(toast(page, 'E2E 삭제 대상(tdelx) 계정을 삭제했습니다 · 감사 로그에 기록')).toBeVisible();
    await expect(userRow(page, 'tdelx')).toHaveCount(0);
    await expect(before).toHaveText(`${n0 - 1}명`);
    expect((await adm.get('/api/v1/users/tdelx')).status(), '계정이 지워짐').toBe(404);
    const ev = (await auditSince(adm, mark)).find((x) => x.act === '사용자 삭제');
    expect(ev, '감사 ‘사용자 삭제’').toBeTruthy();
    expect({ target: ev!.target, why: ev!.why }).toEqual({ target: 'E2E 삭제 대상 (tdelx)', why: '이력 없는 계정' });
    // ID 예약 — 같은 ID로 다시 등록하면 거절(409 reserved_id)
    const again = await adm.post('/api/v1/users', { headers: write('tadm'), data: newUserBody('tdelx', 'E2E 다시 등록') });
    expect(again.status(), await again.text()).toBe(409);
    expect(((await again.json()) as { detail?: { reason?: string } }).detail?.reason).toBe('reserved_id');
  });

  test('마지막 Admin 판정은 실행자를 센다 — 다른 Admin이 있으면 [삭제]는 확인 띠(마지막 Admin 오류 아님 · F-1506) @tadm', async ({ page, accountAuth: auth }) => {
    // BH-settings-139(마지막 Admin에게 삭제)는 실제 흐름으로 만들 수 없다(아래 fixme) — 여기서는 화면 · 서버가 실행자(사용 중 Admin)를 Admin 수에 넣어
    // 대상 Admin을 지울 수 있다고 판정하는지(삭제 화면이 없는 것과 구분)만 본다. 대상 = 등록 API + 기관 담당자 확인으로 만든 두 번째 Admin
    await makeUser('tadmx', 'E2E 두 번째 Admin', ['admin'], ['전체']);
    const c = await adm.get('/api/v1/users/tadmx/delete-check');
    expect(c.status(), await c.text()).toBe(200);
    expect((await c.json()) as { reason: string | null; deletable: boolean }).toEqual(expect.objectContaining({ reason: null, deletable: true }));
    await open(page, auth, 'tadm', '/settings?user=tadmx');
    await expect(page.locator('#ua-delhint')).toHaveText('이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.');
    await page.locator('#ua-del').click();
    await expect(page.locator('#ua-delask')).toContainText('E2E 두 번째 Admin(tadmx) 계정 삭제');
    await expect(toast(page, '마지막 Admin은 삭제할 수 없습니다')).toHaveCount(0);
    await page.locator('#ua-delask').getByRole('button', { name: '취소' }).click();
    expect((await adm.get('/api/v1/users/tadmx')).status()).toBe(200);
  });

  test('[BH-settings-120] 할 수 있는 일 — 권한표 기준 목록(결재는 ‘— 사전 신청은 기관 전체 · 모델 확정은 (담당 시스템)’), 없으면 ‘보기만 (모델 · 사전 · DDL · 산출물)’ @tadm', async ({ page, accountAuth: auth }) => {
    // 준비: tda의 담당 시스템 ERP를 이름 ‘통합ERP’로 등록(API — 시나리오 DB에는 시스템이 없다. 목록에 없는 코드는 코드 그대로 보인다)
    if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
      const r = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
      expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
    }
    await open(page, auth, 'tadm', '/settings?user=tda');
    const can = panel(page).locator('ul.ucan li');
    await expect(panel(page)).toContainText('할 수 있는 일');
    // 권한표(packages/rules PERMS) 기준 DA(담당 ERP)의 목록 전체 — 모두에게 주는 보기 권한은 빠지고, 담당 범위 일에는 시스템 이름(목업 app.js 247 sysNames = 이름)
    await expect(can).toHaveText([
      '업무 영역 만들기 — 통합ERP',
      'DDL · ERD · 산출물 내려받기',
      'DB 카탈로그 보기',
      '추출 SQL 내려받기 · 카탈로그 파일 올리기 · 판 저장 — 통합ERP',
      '사전 신청 · 사전 엑셀 일괄 · 후보 등록',
      '후보 큐 판단',
      '사전 공표',
      '삭제 보관 항목 영구 삭제',
      '도메인 그룹 직접 관리',
      '공통표준 새 판 올리기(신청)',
      '다른 사람의 엑셀 업로드 묶음 보기',
      '표준 논리 타입 추가 · 수정 · 사용 중지',
      '추가 · DBMS 전용 타입과 축약명 등록',
      '시스템별 데이터 타입 매핑 수정 — 통합ERP',
      '1단계(DA) 승인 · 반려 — 사전 신청은 기관 전체 · 모델 확정은 통합ERP',
      '끝난 결재 문서 보기',
      '감사 로그 보기',
      '검수 기준 고치기',
    ]);
    await expect(can.filter({ hasText: '보기만' })).toHaveCount(0);
    await userRow(page, 'tview').click();
    await expect(panel(page).locator('h2')).toHaveText('시험 조회만');
    await expect(can).toHaveCount(1);
    await expect(can).toHaveText('보기만 (모델 · 사전 · DDL · 산출물)');
  });

  test('[BH-settings-124] 바뀐 것 없이 ‘(이름) 저장’ → ‘바뀐 내용이 없습니다’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tda');
    const mark = await auditMark(adm);
    await page.getByRole('button', { name: '시험 DA 저장' }).click();
    await expect(toast(page, '바뀐 내용이 없습니다')).toBeVisible();
    expect((await auditSince(adm, mark)).map((x) => x.act)).toEqual([]);
  });

  test('[BH-settings-126] 고쳐서 ‘(이름) 저장’ → 바뀐 것에 따라 감사 ‘사용자 정보 수정’ · ‘소속 · 기한 · 조회 범위 변경’ · ‘담당 시스템 변경’ + ‘(이름) 정보를 저장했습니다 · 감사 로그에 기록’ @tadm', async ({ page, accountAuth: auth }) => {
    // 저장 한 번에 감사 한 건 — 바뀐 것 중 앞선 것(역할 > 담당 시스템 > 소속 · 기한 · 조회 범위 > 사용자 정보, 목업 settings.html 709줄)이 act, 사유에 바뀐 것 전부
    await open(page, auth, 'tadm', '/settings?user=tmodin');
    const saveBtn = page.getByRole('button', { name: '시험 모델러(내부) 저장' });
    const savedToast = toast(page, '시험 모델러(내부) 정보를 저장했습니다 · 감사 로그에 기록');
    const one = async (mark: string | null) => {
      const xs = await auditSince(adm, mark);
      expect(xs, '저장 한 번에 감사 한 건').toHaveLength(1);
      return xs[0]!;
    };
    // ① 연락처만 → ‘사용자 정보 수정’
    let mark = await auditMark(adm);
    await page.locator('#uf-phone').fill('010-7777-0005');
    await saveBtn.click();
    await expect(savedToast).toBeVisible();
    const info = await one(mark);
    expect(info.act).toBe('사용자 정보 수정');
    expect(info.why).toContain('전화번호');
    await savedToast.first().waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
    // ② 조회 범위 예외 → ‘소속 · 기한 · 조회 범위 변경’
    mark = await auditMark(adm);
    await page.locator('#uf-scx').check();
    await page.getByLabel('조회 범위 예외 사유').fill('E2E 예외 사유');
    await saveBtn.click();
    const band = page.locator('#uf-preview');
    await expect(savedToast.or(band)).toBeVisible();
    if (await band.isVisible()) await band.getByRole('button', { name: '이대로 저장' }).click();
    await expect(savedToast).toBeVisible();
    expect((await one(mark)).act).toBe('소속 · 기한 · 조회 범위 변경');
    await savedToast.first().waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
    // ③ 담당 시스템 바꾸기 → 영향 띠(BH-settings-106) [이대로 저장] → ‘담당 시스템 변경’
    mark = await auditMark(adm);
    const sys = panel(page).getByRole('group', { name: '담당 시스템' });
    await sys.getByRole('checkbox', { name: 'RQMS' }).check();
    await sys.getByRole('checkbox', { name: 'ERP' }).uncheck();
    await saveBtn.click();
    await expect(band).toContainText('저장하면 이렇게 바뀝니다');
    await expect(band).toContainText('담당 시스템: ERP → RQMS');
    await band.getByRole('button', { name: '이대로 저장' }).click();
    await expect(savedToast).toBeVisible();
    const s = await one(mark);
    expect(s.act).toBe('담당 시스템 변경');
    expect(s.why).toMatch(/담당 .*ERP.* → .*RQMS/);
    const u = await getUser(adm, 'tmodin');
    expect(u.systems).toEqual(['RQMS']);
    await savedToast.first().waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => undefined);
    // ④ 사용 중지한 시스템의 담당은 그대로(TP4G6S4-05) — RQMS를 사용 중지(API)한 채 연락처만 고쳐 저장 → 담당 RQMS 유지 · 감사는 ‘사용자 정보 수정’(담당 변경 없음)
    // 시드에는 RQMS가 담당 코드로만 있다 — 시스템 등록 API로 만든다(p4-105 makeSystem과 같음, DB insert 없음)
    if ((await adm.get('/api/v1/systems/RQMS')).status() === 404) {
      const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: 'RQMS', name: 'E2E RQMS', description: 'E2E 중지 시스템', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'RQMS' } });
      expect(mk.status(), await mk.text()).toBe(201);
    }
    const sysRev = async () => {
      const g = await adm.get('/api/v1/systems/RQMS');
      expect(g.status(), await g.text()).toBe(200);
      return String(((await g.json()) as { rev: number }).rev);
    };
    const stop = await adm.post('/api/v1/systems/RQMS/stop', { headers: { ...write('tadm'), 'if-match': await sysRev() } });
    expect(stop.status(), await stop.text()).toBe(200);
    try {
      await page.reload();
      await page.waitForLoadState('networkidle');
      await expect(panel(page).getByRole('group', { name: '담당 시스템' }).getByRole('checkbox', { name: 'RQMS' })).toBeChecked();
      mark = await auditMark(adm);
      await page.locator('#uf-phone').fill('010-7777-0055');
      await saveBtn.click();
      await expect(savedToast).toBeVisible();
      const kept = await one(mark);
      expect(kept.act).toBe('사용자 정보 수정');
      expect(kept.why).not.toContain('담당');
      expect((await getUser(adm, 'tmodin')).systems, '사용 중지한 시스템 담당이 그대로').toEqual(['RQMS']);
    } finally {
      const back = await adm.post('/api/v1/systems/RQMS/resume', { headers: { ...write('tadm'), 'if-match': await sysRev() } });
      expect(back.status(), await back.text()).toBe(200);
    }
  });

  /** 열린 그 사람의 창(따로 로그인한 브라우저) — 회수되면 API는 401 SESSION_REVOKED, 새 화면은 로그인(revoked)으로 */
  async function victimWindow(browser: Browser, baseURL: string, id: string) {
    const ctx = await browser.newContext({ baseURL });
    const vp = await ctx.newPage();
    expect((await loginWith(vp, id, testPassword())).status(), `${id} 로그인`).toBe(200);
    await vp.waitForURL((u) => !u.pathname.startsWith('/login'));
    expect((await vp.request.get('/api/v1/auth/me')).status(), `시작 때 ${id} 세션 살아 있음`).toBe(200);
    return { ctx, vp };
  }
  async function expectRevoked(vp: Page) {
    await expectApiError(await vp.request.get('/api/v1/auth/me'), 401, 'SESSION_REVOKED');
    await vp.goto('/approvals');
    await expect(vp).toHaveURL(/\/login\?.*revoked=1/);
    await expect(vp.getByRole('navigation', { name: '주 메뉴' })).toHaveCount(0);
  }
  /** 저장 → 영향 띠가 뜨면 [이대로 저장](사유가 필요하면 사유) → 저장 토스트 */
  async function saveThroughBand(page: Page, name: string) {
    await page.getByRole('button', { name: `${name} 저장` }).click();
    const yes = page.locator('#pv-yes');
    const saved = toast(page, `${name} 정보를 저장했습니다 · 감사 로그에 기록`);
    await expect(yes.or(saved)).toBeVisible();
    if (await yes.isVisible()) {
      if (await page.locator('#pv-why').isVisible()) await page.locator('#pv-why').fill('E2E 회수 시험');
      await yes.click();
    }
    await expect(saved).toBeVisible();
  }

  test('[BH-settings-127][BH-settings-126] 역할을 빼고 저장 → 감사 ‘역할 변경’(전 → 후 역할) · 그 사람의 열린 세션이 끝남(401 SESSION_REVOKED · 화면은 로그인으로) @tadm', async ({ page, accountAuth: auth, browser, baseURL }) => {
    const { ctx, vp } = await victimWindow(browser, baseURL!, 'tmulti');
    try {
      await open(page, auth, 'tadm', '/settings?user=tmulti');
      const mark = await auditMark(adm);
      await panel(page).locator('input[data-role="da"]').uncheck();
      await saveThroughBand(page, '시험 겸임(모델러+DA)');
      const role = (await auditSince(adm, mark)).find((x) => x.act === '역할 변경');
      expect(role, '감사 ‘역할 변경’').toBeTruthy();
      // 변경 전 역할(모델러 · DA) → 변경 뒤 역할(모델러만)
      expect(role!.why).toMatch(/^역할 (모델러·DA|DA·모델러) → 모델러( · |$)/);
      expect((await getUser(adm, 'tmulti')).roles).toEqual(['modeler']);
      await expectRevoked(vp);
    } finally {
      await ctx.close();
    }
  });

  test('[BH-settings-127] 담당 시스템을 줄여 저장 → 감사 ‘담당 시스템 변경’ · 그 사람의 열린 세션이 끝남(401 SESSION_REVOKED · 화면은 로그인으로) @tadm', async ({ page, accountAuth: auth, browser, baseURL }) => {
    // 준비(API): tmodin(모델러 — 높은 역할이 아니라 담당 넓히기가 확인 요청 없이 바로 적용) 담당 = ERP · RQMS(넓히는 변경 — 세션 회수 대상 아님), 그 뒤 tmodin 로그인
    const add = await adm.patch('/api/v1/users/tmodin', { headers: write('tadm'), data: { systems: ['ERP', 'RQMS'] } });
    expect(add.status(), await add.text()).toBe(200);
    expect((await getUser(adm, 'tmodin')).systems).toEqual(['ERP', 'RQMS']);
    const { ctx, vp } = await victimWindow(browser, baseURL!, 'tmodin');
    try {
      await open(page, auth, 'tadm', '/settings?user=tmodin');
      const mark = await auditMark(adm);
      await panel(page).getByRole('group', { name: '담당 시스템' }).getByRole('checkbox', { name: 'RQMS' }).uncheck();
      await saveThroughBand(page, '시험 모델러(내부)');
      const ev = (await auditSince(adm, mark)).find((x) => x.act === '담당 시스템 변경');
      expect(ev, '감사 ‘담당 시스템 변경’').toBeTruthy();
      expect(ev!.why).toMatch(/^담당 (ERP, RQMS|RQMS, ERP) → ERP( · |$)/);
      expect((await getUser(adm, 'tmodin')).systems).toEqual(['ERP']);
      expect((await getUser(adm, 'tmodin')).roles, '역할은 그대로 — 담당 축소만으로 회수').toEqual(['modeler']);
      await expectRevoked(vp);
    } finally {
      await ctx.close();
    }
  });

  test('[BH-settings-116][BH-settings-131] 비밀번호 초기화 → 임시 비밀번호 창 · [복사] ‘임시 비밀번호를 복사했습니다’ / 못 하면 ‘직접 선택해서 복사하세요’ · 잠김 풀림 · 세션 종료 · 감사 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    const victim = await apiAs(baseURL!, 'tbiz');
    try {
      await lockByFails(baseURL!, 'tbiz');
      expect((await getUser(adm, 'tbiz')).status).toBe('locked');
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await open(page, auth, 'tadm', '/settings?user=tbiz');
      const mark = await auditMark(adm);
      await page.locator('#ua-reset').click();
      const dlg = page.getByRole('dialog', { name: '임시 비밀번호 · 시험 업무 담당자' });
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText('24시간 안에');
      const pw = (await page.locator('#pw-v').innerText()).trim();
      expect(pw.length).toBeGreaterThanOrEqual(12);
      await dlg.getByRole('button', { name: '복사' }).click();
      await expect(toast(page, '임시 비밀번호를 복사했습니다')).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(pw);
      // 복사를 못 하면(클립보드 거절)
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
      });
      await dlg.getByRole('button', { name: '복사' }).click();
      await expect(toast(page, '직접 선택해서 복사하세요')).toBeVisible();
      await dlg.getByRole('button', { name: '닫기' }).click();
      await expect(dlg).toBeHidden();
      const u = await getUser(adm, 'tbiz');
      expect({ status: u.status, pwTemp: u.pwTemp }).toEqual({ status: 'active', pwTemp: true });
      expect(await sessionAlive(victim), '초기화 뒤 기존 세션 종료').toBe(false);
      expect((await auditSince(adm, mark)).map((x) => x.act)).toContain('비밀번호 초기화');
      // 새 임시 비밀번호로 로그인된다
      const fresh = await request.newContext({ baseURL });
      try {
        expect((await fresh.post('/api/v1/auth/login', { data: { id: 'tbiz', password: pw } })).status()).toBe(200);
      } finally {
        await fresh.dispose();
      }
    } finally {
      await victim.dispose();
    }
  });

  // 목업 settings.html 717줄 — 결재 역할(da · owner · auditor) 계정 초기화: 기관 담당자(나 말고 · 사용 중)에게 ‘결재 역할 계정 비밀번호 초기화 — 이름’, 본인에게 ‘비밀번호가 초기화됐습니다’,
  // 그리고 ‘본인이 첫 로그인해 바꾸기 전에는 결재 역할이 열리지 않습니다’ = 임시 비밀번호 세션은 결재 API가 막힌다(403 SESSION_PASSWORD_CHANGE_REQUIRED).
  // 임시 비밀번호 24시간 만료 자체는 E2E에서 시계를 넘길 수 없어 통합 시험 iam.users.test.ts ‘초기화로 발급한 임시 비밀번호 — 발급 시각 + 24시간 경계’가 본다 —
  // 만료값을 직접 넣지 않고 초기화 API로 발급한 값으로 24시간(pwAt 기준) · 1초 전 로그인 · 경계 · 뒤 AUTH_TEMP_PASSWORD_EXPIRED를 확인한다(TP4G6S7-07)
  test('[BH-settings-131] 결재 역할(DA) 계정 초기화 → 기관 담당자 · 본인 알림 · 옛 비밀번호 거절 · 임시 비밀번호 세션은 바꾸기 전 결재 막힘 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    type Note = { title: string; body: string; href: string };
    const notes = async (who: string): Promise<Note[]> => {
      const c = await apiAs(baseURL!, who);
      try {
        const r = await c.get('/api/v1/notifications?limit=50');
        expect(r.status(), await r.text()).toBe(200);
        return ((await r.json()) as { items: Note[] }).items;
      } finally {
        await c.dispose();
      }
    };
    const titled = (xs: Note[], t: string) => xs.filter((x) => x.title === t);
    const T_OWN = '결재 역할 계정 비밀번호 초기화 — 시험 DA2';
    const before = { town: titled(await notes('town'), T_OWN).length, tmod: titled(await notes('tmod'), T_OWN).length };
    await open(page, auth, 'tadm', '/settings?user=tda2');
    await page.locator('#ua-reset').click();
    const dlg = page.getByRole('dialog', { name: '임시 비밀번호 · 시험 DA2' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('24시간 안에');
    const pw = (await page.locator('#pw-v').innerText()).trim();
    await dlg.getByRole('button', { name: '닫기' }).click();
    // 기관 담당자 알림(받는 사람 · 문구 · 경로 그대로) — 기관 담당자가 아닌 사람은 받지 않는다
    const own = titled(await notes('town'), T_OWN);
    expect(own.length).toBe(before.town + 1);
    expect(own[0]).toMatchObject({ body: '시험 Admin · 본인이 첫 로그인해 바꾸기 전에는 결재 역할이 열리지 않습니다', href: '/audit' });
    expect(titled(await notes('tmod'), T_OWN).length).toBe(before.tmod);
    expect(titled(await notes('tadm'), T_OWN)).toEqual([]);
    // 옛 비밀번호는 거절, 임시 비밀번호는 변경 전용 세션
    const anon = await request.newContext({ baseURL });
    try {
      expect((await anon.post('/api/v1/auth/login', { data: { id: 'tda2', password: testPassword() } })).status()).toBe(401);
      const li = await anon.post('/api/v1/auth/login', { data: { id: 'tda2', password: pw } });
      expect(await li.json()).toMatchObject({ ok: true, pwChangeRequired: true, pwChangeReason: 'temp' });
      // 바꾸기 전 결재 역할은 열리지 않는다 — 결재함 · 승인 모두 403(비밀번호 변경 필요)
      for (const r of [await anon.get('/api/v1/approvals?box=queue'), await anon.post('/api/v1/approvals/REQ-0000-0000/approve', { headers: write('tda2'), data: {} })]) {
        expect(r.status(), await r.text()).toBe(403);
        expect(((await r.json()) as { code: string }).code).toBe('SESSION_PASSWORD_CHANGE_REQUIRED');
      }
      // 본인 알림 — 비밀번호를 바꾸면 보인다(변경 전용 세션은 알림도 막힘)
      const ch = await anon.post('/api/v1/auth/password', { headers: write('tda2'), data: { current: pw, next: testPassword() } });
      expect(ch.status(), await ch.text()).toBe(200);
    } finally {
      await anon.dispose();
    }
    const mine = titled(await notes('tda2'), '비밀번호가 초기화됐습니다');
    expect(mine[0]).toMatchObject({ body: '시험 Admin이(가) 초기화 · 본인이 요청하지 않았다면 보안 담당에게 알리세요', href: '/mypage#security' });
  });

  test('[BH-settings-132] [잠금 해제] → 상태 ‘사용’ · 실패 횟수 0 · 감사 ‘계정 잠금 해제’ · ‘(이름) 계정 잠금을 풀었습니다’ @tadm', async ({ page, accountAuth: auth }) => {
    // tview는 BH-settings-118 시험에서 잠갔다
    expect((await getUser(adm, 'tview')).status).toBe('locked');
    await open(page, auth, 'tadm', '/settings?user=tview');
    const mark = await auditMark(adm);
    await page.locator('#ua-unlock').click();
    await expect(toast(page, '시험 조회만 계정 잠금을 풀었습니다')).toBeVisible();
    const u = await getUser(adm, 'tview');
    expect({ status: u.status, fails: u.fails }).toEqual({ status: 'active', fails: 0 });
    await expect(userRow(page, 'tview')).toContainText('사용');
    // 감사 대상까지 — 다른 계정의 잠금 해제 기록이면 통과하지 않게(F-1505)
    const ev = (await auditSince(adm, mark)).filter((x) => x.act === '계정 잠금 해제');
    expect(ev.map((x) => x.target)).toEqual(['시험 조회만 (tview)']);
  });

  test('[BH-settings-133] [다시 사용] → 상태 ‘사용’ · 감사 ‘계정 다시 사용’ · ‘(이름) 계정을 다시 사용합니다’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tstop');
    const mark = await auditMark(adm);
    await page.locator('#ua-resume').click();
    await expect(toast(page, '시험 사용 중지 계정을 다시 사용합니다')).toBeVisible();
    expect((await getUser(adm, 'tstop')).status).toBe('active');
    await expect(page.locator('#ua-stop')).toBeVisible();
    const ev = (await auditSince(adm, mark)).filter((x) => x.act === '계정 다시 사용');
    expect(ev.map((x) => x.target), '감사 대상 = tstop(F-1505)').toEqual(['시험 사용 중지 (tstop)']);
  });

  test('[BH-settings-136][BH-settings-137] 사용 중지 — 사유를 비우면 ‘사유를 입력하세요’ · 칸 포커스, 사유 입력 → 상태 ‘사용 중지’(사유 표시) · 세션 종료 · 감사 ‘계정 사용 중지’(대상 · 사유) · 결재 공백 경고 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    // 결재 공백이 있는 상태를 만든다 — 업무 영역이 있는데 DA가 아무도 없는 시스템(API 등록, DB 수정 없음)
    await ensureGapSystem();
    const victim = await apiAs(baseURL!, 'tmod');
    try {
      await open(page, auth, 'tadm', '/settings?user=tmod');
      const mark = await auditMark(adm);
      await page.locator('#ua-stop').click();
      await expect(page.locator('#ua-why')).toBeFocused();
      await page.locator('#ua-yes').click();
      await expect(page.locator('#ua-whyerr')).toHaveText('사유를 입력하세요');
      await expect(page.locator('#ua-why')).toBeFocused();
      expect((await getUser(adm, 'tmod')).status, '사유 없이는 중지 안 됨').toBe('active');
      await page.locator('#ua-why').fill('E2E 계약 종료');
      await page.locator('#ua-yes').click();
      await expect(toast(page, '시험 모델러(외주) 계정을 사용 중지했습니다 · 감사 로그에 기록')).toBeVisible();
      expect((await getUser(adm, 'tmod')).status).toBe('stopped');
      await expect(userRow(page, 'tmod')).toContainText('사용 중지');
      await expect(page.locator('#ua-resume')).toBeVisible();
      // 137 — 상태에 사유
      await expect(page.locator('#ua-stopwhy')).toHaveText('E2E 계약 종료');
      expect(((await getUser(adm, 'tmod')) as UserDto & { stopWhy: string | null }).stopWhy).toBe('E2E 계약 종료');
      expect(await sessionAlive(victim), '중지 뒤 세션 종료').toBe(false);
      const ev = (await auditSince(adm, mark)).filter((x) => x.act === '계정 사용 중지');
      expect(ev.map((x) => x.target), '감사 대상 = tmod(F-1505)').toEqual(['시험 모델러(외주) (tmod)']);
      expect(ev[0]!.why).toContain('E2E 계약 종료');
      // 137 — 결재 공백 경고 확인(서버 iamGetApprovalGaps 그대로 — 공백 시스템 E2E공백 포함)
      const gaps = await approvalGaps();
      expect(gaps.map((g) => g.code)).toContain('GAPX');
      await expect(toast(page, gapToast(gaps))).toBeVisible();
    } finally {
      await victim.dispose();
    }
  });

  test('[BH-settings-141] 저장하지 않은 입력이 있는 채 떠나면 브라우저 떠나기 확인 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tda');
    await page.locator('#uf-phone').fill('010-1111-2222');
    const dialog = page.waitForEvent('dialog', { timeout: 5_000 });
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe('beforeunload');
    await d.accept();
  });

  test('[BH-settings-121][BH-settings-122][BH-settings-123] 계정 패널 · 역할 변경 요청 띠 — [거절] → 알림 · 감사 · 토스트, 다시 낸 요청은 저장으로 채워지면 닫히고 ‘처리됨’ 알림 @tadm', async ({ page, accountAuth: auth }) => {
    // 요청 = tview가 마이페이지 API로 낸 역할 변경 요청(모델러 추가 — role_change)
    const me = await apiAs(base, 'tview');
    const notes = async () => {
      const r = await me.get('/api/v1/notifications?limit=50');
      expect(r.status(), await r.text()).toBe(200);
      return ((await r.json()) as { items: { title: string }[] }).items.map((x) => x.title);
    };
    const ask = async (why: string) => {
      const r = await me.post('/api/v1/me/role-request', { headers: write('tview'), data: { want: 'role', role: 'modeler', why } });
      expect(r.status(), await r.text()).toBe(201);
    };
    try {
      await ask('E2E 모델 편집을 맡게 됨');
      await open(page, auth, 'tadm', '/settings?user=tview');
      // 121 — 띠 ‘역할 변경 요청 — (역할) · 일시 · 사유’ + [거절]
      const ban = page.locator('#rq-ban');
      await expect(ban).toBeVisible();
      await expect(ban.locator('b')).toHaveText('역할 변경 요청');
      await expect(ban).toContainText(/역할 변경 요청 — 모델러 추가 · \d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
      await expect(ban.locator('.caption')).toHaveText('E2E 모델 편집을 맡게 됨');
      await expect(ban.getByRole('button', { name: '거절' })).toBeVisible();
      // 122 — [거절] → 요청이 지워지고 본인 알림 · 감사 ‘역할 요청 거절’ · 토스트
      const mark = await auditMark(adm);
      await ban.getByRole('button', { name: '거절' }).click();
      await expect(toast(page, '시험 조회만의 요청을 거절했습니다 — 알림을 보냈습니다')).toBeVisible();
      await expect(ban).toHaveCount(0);
      expect(await notes()).toContain('역할 변경 요청 거절 — 모델러 추가');
      expect((await auditSince(adm, mark)).map((x) => x.act)).toContain('역할 요청 거절');
      // 123 — 다시 낸 요청을 Admin이 역할을 채워 저장 → 요청이 닫히고 ‘역할 변경 요청 처리됨 — (역할)’ 알림
      await ask('E2E 다시 요청');
      await page.reload();
      await page.waitForLoadState('networkidle');
      await expect(ban).toBeVisible();
      await panel(page).locator('input[data-role="modeler"]').check();
      await panel(page).locator('input[data-sys="ERP"]').check();
      await saveThroughBand(page, '시험 조회만');
      await expect(ban).toHaveCount(0);
      expect((await getUser(adm, 'tview')).roles).toEqual(['modeler']);
      expect(await notes()).toContain('역할 변경 요청 처리됨 — 모델러');
      const w = await adm.get('/api/v1/admin-requests?status=wait&limit=100');
      expect(((await w.json()) as { items: { kind: string; target: string | null }[] }).items.filter((x) => x.kind === 'role_change' && x.target === 'tview'), '대기 요청 없음').toEqual([]);
    } finally {
      await me.dispose();
    }
  });

  test.fixme('[BH-settings-125][BH-settings-134] 마지막 Admin의 Admin 역할 빼기 · 마지막 Admin 사용 중지 → 오류', async () => {
    // D-177: 마지막 Admin 행은 E2E 제외 — 단위 시험으로 판정한다(F-1714)
    // 실제 흐름으로 만들 수 없음: 대상 계정 관리는 다른 사람에게만 열리고(자기 계정은 역할 · 계정 관리 잠김), 실행자는 users 권한(PERMS = admin만)이 있는 사용 중 Admin이다
    // → 대상이 마지막 Admin일 때 실행자도 사용 중 Admin이라 Admin 수가 1이 될 수 없다(서버 leavesNoAdmin · 화면 adminCount 모두 실행자를 센다).
    // 문구 · 분기 판정은 단위 시험, 실행자를 세는 쪽은 위 ‘마지막 Admin 판정은 실행자를 센다’(F-1506).
    // BH-settings-139(마지막 Admin 삭제)는 SSO만 모드의 마지막 비상 로그인 Admin 삭제로 실제 재현한다 — 파일 끝 시험(SSO Admin 실행, TP5005-01).
  });

  test('[BH-settings-128] 사용 중지한 시스템을 담당하는 계정 → ‘사용 중지한 시스템: (이름) — 담당은 그대로 남습니다’ 안내 · 선택지 ‘(사용 중지)’ @tadm', async ({ page, accountAuth: auth }) => {
    // tda2의 담당 = RQMS(시드). RQMS를 등록(없으면) · 사용 중지(API) → 계정 패널 안내
    await ensureSystem('RQMS', 'E2E RQMS');
    const name = ((await (await adm.get('/api/v1/systems/RQMS')).json()) as { name: string }).name;
    expect((await getUser(adm, 'tda2')).systems).toEqual(['RQMS']);
    const stop = await adm.post('/api/v1/systems/RQMS/stop', { headers: { ...write('tadm'), 'if-match': await sysRevOf('RQMS') } });
    expect(stop.status(), await stop.text()).toBe(200);
    try {
      await open(page, auth, 'tadm', '/settings?user=tda2');
      await expect(page.locator('#uf-stoppedsys')).toHaveText(`사용 중지한 시스템: ${name} — 담당은 그대로 남습니다`);
      const box = panel(page).locator('input[data-sys="RQMS"]');
      await expect(box).toBeChecked();
      await expect(box.locator('xpath=..')).toHaveText(`${name} (사용 중지)`);
      // 사용 중지 시스템을 담당하지 않는 계정 — 안내 · 선택지 없음
      await userRow(page, 'tda').click();
      await expect(panel(page).locator('h2')).toHaveText('시험 DA');
      await expect(page.locator('#uf-stoppedsys')).toHaveCount(0);
      await expect(panel(page).locator('input[data-sys="RQMS"]')).toHaveCount(0);
    } finally {
      const back = await adm.post('/api/v1/systems/RQMS/resume', { headers: { ...write('tadm'), 'if-match': await sysRevOf('RQMS') } });
      expect(back.status(), await back.text()).toBe(200);
    }
  });

  test('[BH-settings-129] 계정 저장 뒤 모델 확정을 처리할 사람이 없는 시스템이 있으면 → ‘결재 담당자가 없는 시스템이 생겼습니다 — (시스템: 단계) / …. 모델 확정 결재가 멈춥니다. 담당 시스템을 지정하세요’ 오류 알림 @tadm', async ({ page, accountAuth: auth }) => {
    // 준비(모두 API — DB 수정 없음): 시험 전용 시스템 GAPU(업무 영역 하나 · 모델 확정 최종 승인 안 함) + 그 시스템의 유일한 DA(tgapda — 담당 GAPU · ERP)
    const mk = await adm.post('/api/v1/systems', { headers: write('tadm'), data: { code: 'GAPU', name: 'E2E공백만들기', description: 'E2E 결재 공백', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'gapu', finalModel: false } });
    expect(mk.status(), await mk.text()).toBe(201);
    const ar = await adm.post('/api/v1/systems/GAPU/areas', { headers: write('tadm'), data: { name: 'E2E공백만들기 영역' } });
    expect(ar.status(), await ar.text()).toBe(201);
    const gapTemp = (await makeUser('tgapda', 'E2E 공백 DA', ['da'], ['GAPU', 'ERP']))!;
    // 임시 비밀번호 계정은 결재할 수 있는 사람으로 세지 않는다(rules usable · pwTemp) — 첫 로그인 · 비밀번호 바꾸기(계정 사건뿐)
    const gu = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
    try {
      const l = await gu.post('/api/v1/auth/login', { data: { id: 'tgapda', password: gapTemp } });
      expect(l.status(), await l.text()).toBe(200);
      const pw = await gu.post('/api/v1/auth/password', { data: { current: gapTemp, next: testPassword() } });
      expect(pw.status(), await pw.text()).toBe(200);
    } finally {
      await gu.dispose();
    }
    expect((await getUser(adm, 'tgapda')).systems.sort()).toEqual(['ERP', 'GAPU']);
    // 저장 전 — GAPU는 공백 아님(담당 DA가 있다)
    expect((await approvalGaps()).map((g) => g.code), '저장 전 공백 없음').not.toContain('GAPU');
    // 화면에서 GAPU 담당을 풀고 저장 → 그 시스템을 맡은 DA가 없어진다
    await open(page, auth, 'tadm', '/settings?user=tgapda');
    await expect(panel(page).locator('h2')).toHaveText('E2E 공백 DA');
    await panel(page).locator('input[data-sys="GAPU"]').uncheck();
    await saveThroughBand(page, 'E2E 공백 DA');
    expect((await getUser(adm, 'tgapda')).systems, '할당 해제').toEqual(['ERP']);
    const gaps = await approvalGaps();
    const gx = gaps.find((g) => g.code === 'GAPU');
    // DA가 아무도 없으면 결재선 전 단계가 공백(rules lineGaps)
    expect(gx, '저장 후 공백 생김').toEqual(expect.objectContaining({ code: 'GAPU', name: 'E2E공백만들기' }));
    expect(gx!.steps).toContain('da');
    await expect(toast(page, gapToast(gaps))).toBeVisible();
    // 오류 알림(danger = role alert)
    await expect(toast(page, gapToast(gaps))).toHaveAttribute('role', 'alert');
  });

  test('[BH-settings-149] 담당 시스템 고르기 · 삭제(30일 보관)된 시스템 → 이름 뒤 ‘(삭제됨 · n일 뒤 영구 삭제)’ @tadm', async ({ page, accountAuth: auth }) => {
    await ensureSystem('DELX', 'E2E삭제시스템');
    const d = await adm.post('/api/v1/systems/DELX/delete', { headers: { ...write('tadm'), 'if-match': await sysRevOf('DELX') } });
    expect(d.status(), await d.text()).toBe(200);
    const o = await adm.get('/api/v1/user-system-options');
    expect(o.status(), await o.text()).toBe(200);
    const opt = ((await o.json()) as { items: { code: string; state: string; purgeAt: string | null }[] }).items.find((x) => x.code === 'DELX');
    expect(opt?.state).toBe('deleted');
    // 남은 날 = 영구 삭제 예정일(KST 날짜) - 오늘(KST 날짜)
    const kst = (t: number) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
    const left = Math.round((Date.parse(kst(Date.parse(opt!.purgeAt!))) - Date.parse(kst(Date.now()))) / 86_400_000);
    expect(left).toBeGreaterThan(0);
    await open(page, auth, 'tadm', '/settings?user=tda');
    const box = panel(page).locator('input[data-sys="DELX"]');
    await expect(box.locator('xpath=..')).toHaveText(`E2E삭제시스템 (삭제됨 · ${left}일 뒤 영구 삭제)`);
    await expect(box).not.toBeChecked();
  });

  // 마지막에 둔다 — 이 시험이 tadm의 인증을 SSO로 바꿔 tadm 세션(adm 포함)이 끝난다. 파일 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll)
  test('[BH-settings-079] 인증 방식 ‘SSO만’ · 비상 로그인할 수 있는 사용 중 ID · 비밀번호 Admin이 없을 때 저장 → 오류 · 바꾸지 않음(SSO Admin 로그인)', async ({ page }) => {
    // 준비(모두 API — DB 수정 없음): 방식 ‘함께’(모의 IdP SAML) → SSO Admin 등록(기관 담당자 확인) · 인증을 SSO로(iamChangeUserAuth — T-P5-002) → 브라우저 SSO 로그인
    const env = mockIdpSsoEnv('saml');
    const pol = await adm.get('/api/v1/auth/policy');
    expect(pol.status(), await pol.text()).toBe(200);
    const sso = { protocol: 'saml', entryUrl: env.entryUrl, issuer: env.NEODB_SSO_ISSUER, spEntityId: env.NEODB_SSO_SP_ENTITY_ID, idClaim: env.NEODB_SSO_ID_CLAIM };
    const both = await adm.put('/api/v1/auth/policy', { headers: { ...write('tadm'), 'if-match': String(((await pol.json()) as { rev: number }).rev) }, data: { mode: 'both', sso, breakGlassNets: [] } });
    expect(both.status(), await both.text()).toBe(200);
    // ID = 모의 IdP가 아는 시험 사용자(tsso1 — infra/dev/mock-idp 사용자 목록)
    await makeUser('tsso1', 'E2E SSO Admin', ['admin'], ['전체']);
    const toSso = await adm.post('/api/v1/users/tsso1/auth', { headers: write('tadm'), data: { auth: 'sso', why: 'E2E SSO 계정' } });
    expect(toSso.status(), await toSso.text()).toBe(200);
    await mockIdpNext({ user: 'tsso1', proto: 'saml', key: env.NEODB_SSO_SP_ENTITY_ID });
    await page.goto('/login');
    await page.getByRole('button', { name: /사내 SSO로 로그인/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
    const me = await page.request.get('/api/v1/auth/me');
    expect(((await me.json()) as { id: string }).id, 'SSO로 로그인한 계정').toBe('tsso1');
    // 남은 ID · 비밀번호 Admin(tadm)도 SSO로 — 이제 비상 로그인할 수 있는 사용 중 ID · 비밀번호 Admin이 없다(tadmx는 임시 비밀번호라 자격 밖)
    const tadmSso = await page.request.post('/api/v1/users/tadm/auth', { headers: write('tsso1'), data: { auth: 'sso', why: 'E2E 비상 로그인 자격 없음' } });
    expect(tadmSso.status(), await tadmSso.text()).toBe(200);
    const rev0 = ((await (await page.request.get('/api/v1/auth/policy')).json()) as { rev: number; mode: string });
    expect(rev0.mode).toBe('both');
    await page.goto('/settings#users');
    await page.waitForLoadState('networkidle');
    await page.locator('#au-mode button[data-v="sso"]').click();
    await page.locator('#au-save').click();
    await expect(toast(page, 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있을 때만 바꿀 수 있습니다')).toBeVisible();
    const after = (await (await page.request.get('/api/v1/auth/policy')).json()) as { rev: number; mode: string };
    expect({ mode: after.mode, rev: after.rev }, '방식 그대로').toEqual({ mode: 'both', rev: rev0.rev });
  });

  // 079 뒤에 둔다 — 079가 만든 상태(방식 ‘함께’ SAML · tsso1 = SSO Admin · tadm = SSO, 비상 로그인 자격 Admin 0명)를 이어 쓴다
  test('[BH-settings-139] SSO만 모드의 마지막 비상 로그인 Admin(ID · 비밀번호 · 이력 없음) [삭제] → 확정 응답 409의 비상 로그인 안내 · 다시 [삭제]도 오류 · 지우지 않음(SSO Admin 로그인)', async ({ page }) => {
    const BG = 'SSO만 쓰려면 비상 로그인할 수 있는 관리자(ID · 비밀번호 계정, 사용 중)가 한 명 이상 있어야 합니다';
    const env = mockIdpSsoEnv('saml');
    await mockIdpNext({ user: 'tsso1', proto: 'saml', key: env.NEODB_SSO_SP_ENTITY_ID });
    await page.goto('/login');
    await page.getByRole('button', { name: /사내 SSO로 로그인/ }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
    const sso = page.request;
    expect(((await (await sso.get('/api/v1/auth/me')).json()) as { id: string }).id, 'SSO로 로그인한 계정').toBe('tsso1');
    // 비상 로그인 Admin 하나 — 등록(높은 역할: 기관 담당자 확인) → 첫 로그인 · 비밀번호 바꾸기(임시 비밀번호는 자격 밖). 계정 사건뿐이라 이력 없음
    const made = await sso.post('/api/v1/users', { headers: write('tsso1'), data: newUserBody('tbg1', 'E2E 비상 Admin', ['admin'], ['전체']) });
    expect(made.status(), await made.text()).toBe(201);
    const mj = (await made.json()) as { tempPassword: string; adminRequest?: { id: string } | null };
    if (mj.adminRequest) {
      const own = await apiAs(base, 'town');
      try {
        const l = await own.get('/api/v1/admin-requests?status=wait&limit=100');
        const x = ((await l.json()) as { items: { id: string; rev: number }[] }).items.find((y) => y.id === mj.adminRequest!.id);
        expect(x, '확인 요청').toBeTruthy();
        const c = await own.post(`/api/v1/admin-requests/${x!.id}/confirm`, { headers: { ...write('town'), 'if-match': String(x!.rev) } });
        expect(c.status(), await c.text()).toBe(200);
      } finally {
        await own.dispose();
      }
    }
    const bg = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
    try {
      const l = await bg.post('/api/v1/auth/login', { data: { id: 'tbg1', password: mj.tempPassword } });
      expect(l.status(), await l.text()).toBe(200);
      const pw = await bg.post('/api/v1/auth/password', { data: { current: mj.tempPassword, next: testPassword() } });
      expect(pw.status(), await pw.text()).toBe(200);
    } finally {
      await bg.dispose();
    }
    expect((await getUser(sso, 'tbg1')).roles).toEqual(['admin']);
    // ‘함께’인 동안은 지울 수 있는 계정(이력 없음 · 다른 사용 중 Admin 있음) — 화면에서 [삭제] → 확인 띠까지
    const ck0 = await sso.get('/api/v1/users/tbg1/delete-check');
    expect(((await ck0.json()) as { deletable: boolean }).deletable, '함께 모드 — 삭제 가능').toBe(true);
    await page.goto('/settings?user=tbg1');
    await page.waitForLoadState('networkidle');
    await expect(panel(page).locator('h2')).toHaveText('E2E 비상 Admin');
    await page.locator('#ua-del').click();
    await expect(page.locator('#ua-delyes')).toBeVisible();
    // 그사이 방식을 ‘SSO만’으로(tbg1이 유일한 비상 로그인 Admin이라 바꿀 수 있다) → tbg1은 마지막 비상 로그인 Admin
    const pol = await sso.get('/api/v1/auth/policy');
    const ssoCfg = { protocol: 'saml', entryUrl: env.entryUrl, issuer: env.NEODB_SSO_ISSUER, spEntityId: env.NEODB_SSO_SP_ENTITY_ID, idClaim: env.NEODB_SSO_ID_CLAIM };
    const only = await sso.put('/api/v1/auth/policy', { headers: { ...write('tsso1'), 'if-match': String(((await pol.json()) as { rev: number }).rev) }, data: { mode: 'sso', sso: ssoCfg, breakGlassNets: [] } });
    expect(only.status(), await only.text()).toBe(200);
    // 서버 판정(users.service deleteCheck · deleteUser) — 삭제 확인 last_admin, 실제 삭제 409 last_admin + 비상 로그인 안내
    const ck1 = (await (await sso.get('/api/v1/users/tbg1/delete-check')).json()) as { deletable: boolean; reason: string | null };
    expect({ deletable: ck1.deletable, reason: ck1.reason }).toEqual({ deletable: false, reason: 'last_admin' });
    // 화면 — 띠의 [삭제] 확정 → 서버 409의 비상 로그인 안내(‘마지막 Admin’ 일반 문구가 아님) · 계정 그대로
    const recheck = page.waitForResponse((r) => r.url().includes('/api/v1/users/tbg1/delete-check') && r.request().method() === 'GET');
    const del = page.waitForResponse((r) => r.url().endsWith('/api/v1/users/tbg1/delete') && r.request().method() === 'POST');
    await page.locator('#ua-delyes').click();
    const dr = await del;
    expect(dr.status()).toBe(409);
    const dj = (await dr.json()) as { code: string; message: string; detail?: { reason?: string } };
    expect({ code: dj.code, reason: dj.detail?.reason, message: dj.message }).toEqual({ code: 'CONFLICT_STATE', reason: 'last_admin', message: BG });
    await expect(toast(page, BG)).toBeVisible();
    await expect(toast(page, '마지막 Admin은 삭제할 수 없습니다')).toHaveCount(0);
    await expect(page.locator('#ua-delask')).toHaveCount(0);
    expect((await sso.get('/api/v1/users/tbg1')).status(), '지우지 않음').toBe(200);
    // 다시 [삭제] — 새로 읽은 삭제 확인(last_admin)으로 바로 오류 · 확인 띠 없음
    await recheck;
    // 오류 알림은 [닫기]로만 닫힌다(Toast danger) — 닫은 뒤 다시 [삭제]해 새 알림인지 가린다
    await toast(page, BG).getByRole('button', { name: '닫기' }).click();
    await expect(toast(page, BG)).toHaveCount(0);
    await page.locator('#ua-del').click();
    await expect(toast(page, BG)).toBeVisible();
    await expect(page.locator('#ua-delask')).toHaveCount(0);
    expect((await sso.get('/api/v1/users/tbg1')).status(), '지우지 않음').toBe(200);
  });
});
