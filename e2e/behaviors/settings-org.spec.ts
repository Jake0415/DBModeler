// 설정 › 기관 · 사업 E2E(T-P4-103) — 목업 docs/ux/mockups/settings.html 57 ~ 97 · 466 ~ 506 · 767 ~ 822줄 + behaviors/settings.json BH-settings-001 ~ 044 · MS-settings-1 · 3.
// - 실제 API · 실제 DB(org 서버 = T-P4-102). **102 병합 뒤 실행** — 그 전에는 /api/v1/org/* · /projects · /admin-requests가 없어 실패한다(실패로 둔다 — skip · fixme 없음).
// - 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). DB 직접 insert 없음 — 사업은 tadm이 API로 만든다.
// - 시작 상태를 가정하지 않는다(TP4103-04): 계약상 처음엔 기관명 · 기관 사전 이름이 비어 있고 결재 정책이 없으면 자기 승인 허용이다.
//   기관 정보 · 결재 정책이 필요한 시험은 시작 전에 tadm API로 상태를 맞추고(orgUpdateInfo · approvalsUpdatePolicy — 조이는 방향만) 다시 읽어 확인한다.
// - 계정을 사업에 잇는 계약(사용자 양식의 사업)은 T-P4-104 몫이라 이 파일은 연결 계정이 없는 사업으로 본다(BH-settings-013 · 종료 창 표시).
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
async function ensureSystem(api: APIRequestContext, code: string, name: string) {
  const g = await api.get(`/api/v1/systems/${code}`);
  if (g.ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code.toLowerCase() } });
  if (r.status() !== 201) throw new Error(`시스템 ${code} 만들기 실패 ${r.status()} ${await r.text()}`);
}
// F-1536: 날짜는 기관 기준(한국 시간)으로 센다 — UTC(toISOString)로 세면 KST 0 ~ 9시(UTC 전날)에 하루 앞당겨져 D-n이 하나 모자란다
const ymd = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
const plusDays = (n: number, base = Date.now()) => ymd(new Date(base + n * 86_400_000));
const toast = (page: Page, text: string) => page.locator('.toast').filter({ hasText: text });
const row = (page: Page, name: string) => page.locator('#pj-box tbody tr').filter({ hasText: name });
type AuditItem = { id: string; act: string; changed: string[] };
const auditItems = async (api: APIRequestContext) => {
  const r = await api.get('/api/v1/audit/events?limit=50');
  if (!r.ok()) throw new Error(`감사 로그 읽기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { items: AuditItem[] }).items; // 최신이 앞(at · id 내림차순)
};
/** 표시(mark) 뒤에 새로 생긴 감사 이벤트 — 준비 단계(API)가 남긴 이벤트와 섞지 않는다(TP4103-R02 · D-094 §6) */
const auditSince = async (api: APIRequestContext, mark: string | null) => {
  const xs = await auditItems(api);
  const i = mark === null ? xs.length : xs.findIndex((x) => x.id === mark);
  if (i < 0) throw new Error(`표시한 감사 이벤트 ${mark}가 최근 50건 밖 — 새 이벤트를 가를 수 없다`);
  return xs.slice(0, i);
};
const auditActs = async (api: APIRequestContext) => (await auditItems(api)).map((x) => x.act);
const auditMark = async (api: APIRequestContext) => (await auditItems(api))[0]?.id ?? null;

/** 기관 정보를 주어진 값으로 맞추고 다시 읽어 확인한다(API — DB 직접 insert 없음) */
async function ensureOrgInfo(api: APIRequestContext, want: { name: string; dictName: string }) {
  const g = await api.get('/api/v1/org/info');
  expect(g.status()).toBe(200);
  const cur = (await g.json()) as { name: string; dictName: string; rev: number };
  if (cur.name !== want.name || cur.dictName !== want.dictName) {
    const r = await api.put('/api/v1/org/info', { headers: { 'if-match': String(cur.rev) }, data: want });
    if (r.status() !== 200) throw new Error(`기관 정보 준비 실패 ${r.status()} ${await r.text()}`);
  }
  const after = (await (await api.get('/api/v1/org/info')).json()) as { name: string; dictName: string };
  expect({ name: after.name, dictName: after.dictName }).toEqual(want);
}
/** 결재 정책을 사전 최종 승인 켬 · 자기 승인 비허용으로 맞추고 확인한다 — 둘 다 조이는 방향이라 확인 요청 없이 바로 적용된다 */
async function ensureStrictPolicy(api: APIRequestContext) {
  const want = { finalDict: true, selfAppr: false };
  const g = await api.get('/api/v1/approval-policy');
  expect(g.status()).toBe(200);
  const cur = (await g.json()) as { finalDict: boolean; selfAppr: boolean; ver: number };
  if (cur.finalDict !== want.finalDict || cur.selfAppr !== want.selfAppr) {
    const r = await api.put('/api/v1/approval-policy', { headers: { 'if-match': String(cur.ver) }, data: { ...want, why: 'E2E 시작 상태 준비' } });
    if (r.status() !== 200) throw new Error(`결재 정책 준비 실패 ${r.status()} ${await r.text()}`);
    expect(((await r.json()) as { adminRequest: unknown }).adminRequest).toBeNull();
  }
  const after = (await (await api.get('/api/v1/approval-policy')).json()) as { finalDict: boolean; selfAppr: boolean };
  expect({ finalDict: after.finalDict, selfAppr: after.selfAppr }).toEqual(want);
}
const ORG = { name: 'E2E 기관', dictName: 'E2E 기관 사전' };

let adm: APIRequestContext;
const SOON = '차세대 E2E 1단계';

test.describe('설정 › 기관 · 사업(T-P4-103)', () => {
  test.beforeAll(async ({ baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
    await ensureSystem(adm, 'ERP', '통합ERP');
    const r = await adm.post('/api/v1/projects', { headers: { 'idempotency-key': randomUUID() }, data: { name: SOON, vendor: '(주)데이터웍스', kind: 'out', from: plusDays(-100), to: plusDays(10), systems: ['ERP'] } });
    if (r.status() !== 201) throw new Error(`사업 만들기 실패 ${r.status()} ${await r.text()}`);
  });

  test('[BH-settings-001][MS-settings-3] settings 없는 사용자(DA · 모델러) → 403 화면 @tda', async ({ page, accountAuth: auth }) => {
    for (const who of ['tda', 'tmod']) {
      await open(page, auth, who, '/settings#org');
      await expect(page).toHaveURL(/\/error\?code=403&need=Admin&what=/);
      await expect(page.locator('#pj-box')).toHaveCount(0);
    }
  });

  test('[MS-settings-1][BH-settings-002][BH-settings-022][BH-settings-032] Admin — 기관 탭 절 · 결재선 템플릿 · 도메인 그룹 링크 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    await expect(page.getByRole('tab', { name: '기관' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#st-pane-org h3.set-sec')).toHaveText(['기관 정보', '사업 · 외부 계정', '결재', '알림 · 연결']);
    await expect(page.locator('.tl-cards .card')).toHaveCount(2);
    await expect(page.locator('.tl-cards')).toContainText('신청 조건: 미준수 0건(사유 있는 예외 제외)');
    await expect(page.getByRole('link', { name: '표준 사전 › 도메인 그룹 · 분류에서 관리합니다' })).toHaveAttribute('href', '/domain-groups');
    await page.goto('/settings#sys');
    await expect(page.getByRole('tab', { name: '시스템' })).toHaveAttribute('aria-selected', 'true');
  });

  test('[BH-settings-003][R-19] 옛 주소 #rules → 검수 기준 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#rules');
    await expect(page).toHaveURL(/\/rules$/);
  });

  test('[BH-settings-005][BH-settings-004][BH-settings-033][BH-settings-034][F-779] 기관 사전 이름 수정 → 탭 점 · 저장 바 · 변경 보기 → 저장하면 값이 남고 감사 로그 @tadm', async ({ page, accountAuth: auth }) => {
    // 기관명이 비어 있으면 저장이 막히므로(둘 다 필수) 시작 상태를 API로 맞춘다(TP4103-04)
    await ensureOrgInfo(adm, ORG);
    await open(page, auth, 'tadm', '/settings#org');
    const dict = page.getByLabel('기관 사전 이름');
    await expect(dict).toBeEnabled();
    await expect(page.getByLabel('기관명')).toHaveValue(ORG.name);
    await expect(dict).toHaveValue(ORG.dictName);
    const before = ORG.dictName;
    await dict.fill('E2E 기관 표준사전');
    await expect(page.getByRole('tab', { name: '기관 — 저장하지 않은 변경 1건' })).toHaveClass(/dirty/);
    await expect(page.locator('#sb-msg')).toContainText('저장하지 않은 변경 1건 · 기관');
    await page.getByRole('button', { name: '변경 보기' }).click();
    await expect(page.locator('#sb-pop li')).toHaveText([`기관 · 기관 정보 · 기관 사전 이름 ${before} → E2E 기관 표준사전`]);
    await page.keyboard.press('Escape');
    await expect(page.locator('#sb-pop')).toBeHidden();
    // 화면 저장 직전의 마지막 감사 이벤트 — 준비 단계(ensureOrgInfo PUT)의 ‘기관 정보’ 이벤트는 이 앞에 있다
    const mark = await auditMark(adm);
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect(toast(page, '저장했습니다 — 기관 정보. 다음 신청부터 적용되고 감사 로그에 남았습니다')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('기관 사전 이름')).toHaveValue('E2E 기관 표준사전');
    // 화면 저장이 새로 남긴 ‘기관 정보’ 이벤트가 정확히 하나이고, 화면에서 바꾼 칸(기관 사전 이름)만 담는다
    const fresh = (await auditSince(adm, mark)).filter((x) => x.act === '설정 변경 — 기관 정보');
    expect(fresh).toHaveLength(1);
    expect(fresh[0]!.changed).toContain('dictName');
    expect(fresh[0]!.changed).not.toContain('name');
  });

  test('[BH-settings-035][BH-settings-036][BH-settings-037] 되돌리기 · Ctrl+S(변경 없음) · 떠나기 확인 @tadm', async ({ page, accountAuth: auth }) => {
    await ensureOrgInfo(adm, ORG);
    await open(page, auth, 'tadm', '/settings#org');
    await page.keyboard.press('Control+s');
    await expect(toast(page, '바뀐 설정이 없습니다')).toBeVisible();
    const name = page.getByLabel('기관명');
    await expect(name).toHaveValue(ORG.name);
    const v = ORG.name;
    await name.fill('바뀐 기관명');
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect(toast(page, '마지막 저장값으로 되돌렸습니다')).toBeVisible();
    await expect(name).toHaveValue(v);
    await name.fill('떠나기 확인');
    // 떠나기 확인을 거절하면 reload가 끝나지 않아 시험 시간이 다 된다 — 페이지 닫기로 확인 창만 받고 수락한다(dictionary-g6b09와 같은 방식)
    const dialog = page.waitForEvent('dialog', { timeout: 5_000 });
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe('beforeunload');
    await d.accept();
  });

  test('[BH-settings-006][N-03] 사업 표 — 열 · D-n 배지 · 종료 버튼 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    await expect(page.locator('#pj-box thead th')).toHaveText(['사업', '용역사', '구분', '기간', '대상 시스템', '계정', '']);
    const r = row(page, SOON);
    await expect(r).toContainText('(주)데이터웍스');
    await expect(r).toContainText('외주');
    await expect(r).toContainText('D-10');
    await expect(r).toContainText('통합ERP');
    await expect(r.getByRole('button', { name: '사업 종료…' })).toBeVisible();
  });

  test.describe('날짜 경계 — KST 새벽(UTC 전날)', () => {
    // 브라우저는 UTC — 브라우저 날짜(전날)로 세면 D-11이 된다. 화면이 기관 날짜(KST)로 세는지 본다(TP5004-01, 서울 고정으로 가리지 않음)
    test.use({ timezoneId: 'UTC' });
    test('[BH-settings-006][N-03] KST 02:15(UTC 전날 17:15) · UTC 브라우저에서 종료일 = 기관 오늘 + 10 → D-10 @tadm', async ({ page, accountAuth: auth }) => {
      // 관문은 KST 02:15 ~ 05:42(UTC 전날)에 돈다(D-158) — 그 시각으로 시계를 고정해 시험 자료 · 화면이 같은 날(기관 기준)로 세는지 본다
      const kstToday = ymd(new Date());
      const at = Date.parse(`${kstToday}T02:15:00+09:00`);
      expect(new Date(at).toISOString().slice(0, 10), '전제 — 고정 시각은 UTC로 전날').not.toBe(kstToday);
      const name = `경계 E2E ${randomUUID().slice(0, 4)}`;
      const r0 = await adm.post('/api/v1/projects', { headers: { 'idempotency-key': randomUUID() }, data: { name, vendor: '(주)경계', kind: 'aud', from: plusDays(-30, at), to: plusDays(10, at), systems: ['ERP'] } });
      expect(r0.status(), await r0.text()).toBe(201);
      await page.clock.setFixedTime(at);
      await open(page, auth, 'tadm', '/settings#org');
      await expect(row(page, name)).toContainText('D-10');
    });
  });

  test('[BH-settings-007] 종료일을 시작일보다 앞으로 → 오류 · 원래 값 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    const to = row(page, SOON).locator('[data-pjto]');
    const v = await to.inputValue();
    await to.fill(plusDays(-200));
    await expect(toast(page, '종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요')).toBeVisible();
    await expect(row(page, SOON).locator('[data-pjto]')).toHaveValue(v);
  });

  test('[BH-settings-008][BH-settings-009][R-09] 종료일 바꾸기 → 확인 창(취소 = 원래 값) → 기간 변경 · 감사 로그 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    const to = row(page, SOON).locator('[data-pjto]');
    const v = await to.inputValue();
    const next = plusDays(60);
    await to.fill(next);
    let dlg = page.getByRole('dialog', { name: '사업 기간 변경' });
    await expect(dlg).toContainText(`${SOON} 종료일을 ${v} → ${next}로 바꿉니다.`);
    await expect(dlg).toContainText('바로 적용되고 감사 로그에 남습니다.');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(row(page, SOON).locator('[data-pjto]')).toHaveValue(v);
    await row(page, SOON).locator('[data-pjto]').fill(next);
    dlg = page.getByRole('dialog', { name: '사업 기간 변경' });
    await dlg.getByRole('button', { name: '기간 변경' }).click();
    await expect(toast(page, `${SOON} 종료일을 ${next}로 바꿨습니다`)).toBeVisible();
    await expect(row(page, SOON).locator('[data-pjto]')).toHaveValue(next);
    expect(await auditActs(adm)).toContain('사업 기간 변경');
  });

  test('[BH-settings-010][BH-settings-011][N-03] 사업 추가 — 빈 값 오류 · 올바르면 표에 붙고 감사 로그 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    await page.getByRole('button', { name: '사업 추가' }).click();
    await expect(toast(page, '사업명을 입력하고 시작일 · 종료일(시작일 뒤)을 고르세요')).toBeVisible();
    await expect(page.locator('#pj-box')).toContainText('대상 시스템은 지금 고른 시스템(통합ERP)으로 만들고, 계정의 담당 시스템 기본값이 됩니다.');
    await page.getByLabel('사업명').fill('감리 E2E');
    await page.getByLabel('용역사').fill('(주)감리');
    await page.getByLabel('구분').selectOption('aud');
    await page.getByLabel('시작일', { exact: true }).fill(plusDays(1));
    await page.getByLabel('종료일', { exact: true }).fill(plusDays(200));
    await page.getByRole('button', { name: '사업 추가' }).click();
    await expect(toast(page, '사업 ‘감리 E2E’을(를) 등록했습니다 — 계정 양식의 사업에서 고를 수 있습니다')).toBeVisible();
    await expect(row(page, '감리 E2E')).toContainText('감리');
    expect(await auditActs(adm)).toContain('사업 등록');
  });

  test('[BH-settings-012][BH-settings-013] 사업 종료 창 — 연결 계정이 없는 사업: 중지할 외부 계정 0명 · 인계할 일 없음 · 실행하면 ‘중지할 계정을 고르세요’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#org');
    await row(page, '감리 E2E').getByRole('button', { name: '사업 종료…' }).click();
    const dlg = page.getByRole('dialog', { name: '사업 종료 — 감리 E2E' });
    await expect(dlg).toContainText('중지할 외부 계정 0명');
    await expect(dlg).toContainText('진행 중 신청 없음');
    await expect(dlg).toContainText('맡은 업무 영역 없음');
    await expect(dlg).toContainText('남은 엑셀 묶음 없음');
    await expect(dlg.getByLabel(/종료 사유/)).toHaveValue('감리 E2E 종료');
    await dlg.getByRole('button', { name: '인계하고 계정 일괄 중지' }).click();
    await expect(toast(page, '중지할 계정을 고르세요')).toBeVisible();
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
  });

  test('[BH-settings-040][BH-settings-041][BH-settings-043][R-01] 자기 승인 허용 저장 → 확인 요청 사유 창 · 빈 사유 오류 · 취소 @tadm', async ({ page, accountAuth: auth }) => {
    // 정책이 없으면 자기 승인 허용이 기본 — 비허용으로 맞춘 뒤 시작한다(TP4103-04)
    await ensureStrictPolicy(adm);
    await open(page, auth, 'tadm', '/settings#org');
    await expect(page.locator('#self-off')).toBeChecked();
    await page.locator('#self-on').check();
    await page.getByRole('button', { name: '저장', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    await expect(dlg).toContainText('자기 승인 허용 — 결재 통제가 느슨해지는 변경이라 기관 담당자가 확인한 뒤 적용됩니다. 나머지 변경도 이 사유로 함께 저장합니다 — 취소하면 아무것도 저장하지 않고 저장 바에 남깁니다.');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(dlg).toContainText('사유을(를) 적어 주세요');
    await expect(dlg.getByLabel(/^사유/)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(toast(page, '확인 요청을 만들지 않았습니다 — 느슨해지는 변경은 적용되지 않았습니다')).toBeVisible();
    await expect(page.locator('#self-off')).toBeChecked();
  });

  test('[BH-settings-042][BH-settings-019][BH-settings-020][R-01] 사유 입력 → 확인 요청 · 확인 대기 띠 · 요청 취소 @tadm', async ({ page, accountAuth: auth }) => {
    await ensureStrictPolicy(adm);
    await open(page, auth, 'tadm', '/settings#org');
    await expect(page.locator('#self-off')).toBeChecked();
    await expect(page.locator('#ar-ban .banner')).toHaveCount(0);
    await page.locator('#self-on').check();
    await page.getByRole('button', { name: '저장', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    await dlg.getByLabel(/^사유/).fill('겸임자 업무 지원 E2E');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toast(page, '기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)')).toBeVisible();
    await expect(page.locator('#self-off')).toBeChecked();
    const ban = page.locator('#ar-ban .banner');
    await expect(ban).toContainText(/기관 담당자 확인 대기 · AR-\d+ — 결재 정책 — 자기 승인 허용/);
    await expect(ban).toContainText('지금 적용 중인 값은 그대로입니다. 확인되면 적용되고, 7일 안에 확인이 없으면 자동 취소됩니다.');
    expect(await auditActs(adm)).toContain('관리 변경 확인 요청');
    const no = (await ban.locator('b').first().textContent())!.split('· ')[1]!.trim();
    await ban.getByRole('button', { name: '요청 취소' }).click();
    await expect(toast(page, `${no} 확인 요청을 취소했습니다`)).toBeVisible();
    await expect(ban).toHaveCount(0);
    expect(await auditActs(adm)).toContain('관리 변경 확인 요청 취소');
  });

  test('[BH-settings-042][BH-settings-040] 최종 승인 끄기 저장 → 적용 안 됨 + 확인 요청 · 기관 담당자가 확인할 수 있는 대기 요청 @town', async ({ baseURL }) => {
    // 최종 승인이 켜져 있어야 ‘끄기’가 느슨해지는 변경이다 — 시작 상태를 맞추고 확인한다(TP4103-04)
    await ensureStrictPolicy(adm);
    const r = await adm.get('/api/v1/approval-policy');
    const ver = ((await r.json()) as { ver: number }).ver;
    const put = await adm.put('/api/v1/approval-policy', { headers: { 'if-match': String(ver) }, data: { finalDict: false, selfAppr: false, why: '최종 승인 끄기 E2E' } });
    expect(put.status()).toBe(200);
    const body = (await put.json()) as { finalDict: boolean; adminRequest: { no: string } | null };
    expect(body.finalDict).toBe(true);
    expect(body.adminRequest?.no).toMatch(/^AR-/);
    const own = await apiAs(baseURL!, 'town');
    const list = (await (await own.get('/api/v1/admin-requests?status=wait')).json()) as { items: Array<{ no: string; canConfirm: boolean }> };
    expect(list.items.find((x) => x.no === body.adminRequest!.no)?.canConfirm).toBe(true);
  });
});
