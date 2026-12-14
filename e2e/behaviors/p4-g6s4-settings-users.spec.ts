// 설정 › 사용자 · 역할 E2E 보강(T-P4-G6S4 — P4 G6 1회차 수정 ④) — 목업 docs/ux/mockups/settings.html 509 ~ 760줄(목록 · 양식 · 계정 패널 · 계정 관리) + behaviors/settings.json
// BH-settings-082 · 084 · 085 · 086 · 090 · 103 · 105 · 114 · 116 · 118 · 120 · 124 · 126 · 127 · 130 · 131 · 132 · 133 · 136 · 137 · 141
// (+ 못 만드는 행 079 · 121 ~ 123 · 125 · 128 · 129 · 134 · 138 ~ 140 · 149는 fixme — 사유는 각 시험).
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll) — 앞 시험 파일이 남긴 계정 상태(중지 · 잠김 · 역할)에 기대지 않는다.
// - DB 직접 insert 없음 — 잠김은 틀린 비밀번호 로그인(API), 준비 수정은 tadm이 API로 한다.
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expectApiError, loginWith, testPassword } from '../scenarios/support';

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

test.describe('설정 › 사용자 · 역할(T-P4-G6S4)', () => {
  test.beforeAll(async ({ baseURL }) => {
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

  // BH-settings-130은 [삭제] · 이력 안내가 없어 행 전체를 fixme로 둔다(TP4G6S4-08 · D-094 §6) — 아래 계정 관리 버튼 단언은 118 패널 확인의 일부로만 남긴다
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

  test.fixme('[BH-settings-118][BH-settings-137] 중지 계정의 상태에 중지 사유 표시', async () => {
    // 제품이 목업과 다름: 사용 중지 사유를 저장할 칸이 없어(api users.service stop 주석 ‘사유 저장 칸이 없어 감사 사유에만 남는다’) 상태에 사유가 안 보인다
    // (목업 settings.html 상태 dd ‘중지면 사유’). 화면 · 계약 없음 — P5. 시험 파일만 고치는 묶음이라 고치지 않는다.
  });

  test.fixme('[BH-settings-130][BH-settings-138][BH-settings-139][BH-settings-140] 계정 관리 [삭제] · 이력 안내(‘이력이 있어 삭제할 수 없습니다(…)’ / ‘이력이 없는 계정만 삭제할 수 있습니다…’) · 삭제 확인 띠 · ID 예약', async () => {
    // 화면 · 계약 없음 — P5: 계정 삭제는 계약이 없어 그리지 않는다(apps/web UserPanel.tsx 머리 주석 ‘계정 삭제 · 역할 변경 요청은 계약이 없어 없음’).
    // BH-settings-130의 나머지(계정 관리 버튼)는 [BH-settings-118] 시험이 확인하지만 행은 [삭제] · 이력 안내가 생길 때까지 통과로 세지 않는다(TP4G6S4-08).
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
    expect((await auditSince(adm, mark)).map((x) => x.act)).toContain('계정 잠금 해제');
  });

  test('[BH-settings-133] [다시 사용] → 상태 ‘사용’ · 감사 ‘계정 다시 사용’ · ‘(이름) 계정을 다시 사용합니다’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings?user=tstop');
    const mark = await auditMark(adm);
    await page.locator('#ua-resume').click();
    await expect(toast(page, '시험 사용 중지 계정을 다시 사용합니다')).toBeVisible();
    expect((await getUser(adm, 'tstop')).status).toBe('active');
    await expect(page.locator('#ua-stop')).toBeVisible();
    expect((await auditSince(adm, mark)).map((x) => x.act)).toContain('계정 다시 사용');
  });

  // BH-settings-137은 중지 사유 표시 · 결재 공백 경고가 없어 행 전체를 fixme로 둔다(TP4G6S4-08 · D-094 §6) — 아래 상태 · 세션 · 감사 단언은 136 흐름의 끝 확인으로만 남긴다
  test('[BH-settings-136] 사용 중지 — 사유를 비우면 ‘사유를 입력하세요’ · 칸 포커스, 사유 입력 → 상태 ‘사용 중지’ · 세션 종료 · 감사 ‘계정 사용 중지’ @tadm', async ({ page, accountAuth: auth, baseURL }) => {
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
      expect(await sessionAlive(victim), '중지 뒤 세션 종료').toBe(false);
      const ev = (await auditSince(adm, mark)).find((x) => x.act === '계정 사용 중지');
      expect(ev, '감사 ‘계정 사용 중지’').toBeTruthy();
      expect(ev!.why).toContain('E2E 계약 종료');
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

  test.fixme('[BH-settings-079] 인증 방식 ‘SSO만’ · 비상 로그인할 수 있는 사용 중 ID · 비밀번호 Admin이 없을 때 저장 → 오류', async () => {
    // 실제 흐름으로 만들 수 없음(시험 파일 범위): 저장하는 Admin 자신이 ID · 비밀번호 · 사용 중이면 비상 로그인 자격자라 거절 조건이 안 된다.
    // 자기를 자격 밖으로(실패 잠금) 만들면 그 세션의 쓰기가 403 FORBIDDEN_STALE_PERMISSION(2026-12-14 확인)이라 409 no_break_glass_admin에 닿지 않는다.
    // SSO Admin으로 로그인하는 경로는 계정 인증을 SSO로 바꾸는 API가 없다: 사용자 등록 · 수정 API는 auth 칸을 받지 않고(apps/api iam/user-input.ts readFields ‘auth · status 등 — 받지 않는 칸’ → 400),
    // 선례 p4-304-login-sso.spec.ts:156도 인증 방식 갱신(PUT /auth/policy)은 API지만 계정 인증은 `UPDATE iam.users SET auth = 'sso'`(DB 직접 수정)로 만든다 — 이 묶음은 E2E DB 직접 수정 금지(TP4G6S4-09 재확인, 2026-12-14).
    // 비상 로그인 자격을 잃게 하는 다른 길(잠금 · 중지 · 기한 지남 · 임시 비밀번호 — rules auth-sso breakGlassCheck)은 모두 저장하는 세션 자체가 401 · 403이 된다. 계정 인증 변경 API(계약)가 생기면 시험한다.
  });

  test.fixme('[BH-settings-121][BH-settings-122][BH-settings-123] 계정 패널 · 역할 변경 요청 띠 · [거절] · 저장으로 채워지면 닫힘 · 알림', async () => {
    // 화면 없음: 마이페이지의 역할 변경 요청(role_change)은 있지만 설정 › 계정 패널에 요청 띠 · [거절]이 없다(UserPanel.tsx 머리 주석 ‘역할 변경 요청은 … 없음’).
  });

  test.fixme('[BH-settings-125][BH-settings-134] 마지막 Admin의 Admin 역할 빼기 · 마지막 Admin 사용 중지 → 오류', async () => {
    // 실제 흐름으로 만들 수 없음: 대상 계정 관리는 다른 사람에게만 열리고(자기 계정은 역할 · 계정 관리 잠김), 실행자는 users 권한(PERMS = admin만)이 있는 사용 중 Admin이다
    // → 대상이 마지막 Admin일 때 실행자도 사용 중 Admin이라 Admin 수가 1이 될 수 없다(서버 leavesNoAdmin · 화면 adminCount 모두 실행자를 센다). 판정은 단위 시험.
  });

  test.fixme('[BH-settings-128] 사용 중지한 시스템을 담당하는 계정 → ‘사용 중지한 시스템: (이름) — 담당은 그대로 남습니다’ 안내', async () => {
    // 화면 없음: 계정 패널이 사용 중지 시스템 안내를 그리지 않는다(담당 시스템 선택지는 사용자 목록의 코드뿐 — userRules systemOptions · 목업 settings.html 630줄).
  });

  test.fixme('[BH-settings-129][BH-settings-137] 저장 · 중지 뒤 모델 확정을 처리할 사람이 없어지는 시스템 → ‘결재 담당자가 없는 시스템이 생겼습니다 — …’ 오류 알림', async () => {
    // 화면 · 계약 없음 — P5: 저장 · 중지 뒤 결재 공백 경고를 만드는 곳이 없다(apps/web에 문구 없음 — 목업 settings.html ‘결재 담당자가 없는 시스템이 생겼습니다’).
  });

  test.fixme('[BH-settings-149] 담당 시스템 고르기 · 삭제(30일 보관)된 시스템 → ‘(삭제됨 · n일 뒤 영구 삭제)’ 표시', async () => {
    // 화면 없음: 사용자 양식의 담당 시스템 선택지는 사용자 목록에 있는 코드뿐이라(userRules systemOptions) 삭제된 시스템 꼬리표가 없다.
  });
});
