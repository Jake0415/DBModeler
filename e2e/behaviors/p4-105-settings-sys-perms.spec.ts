// 설정 › 시스템 · 권한표 E2E(T-P4-105) — 목업 docs/ux/mockups/settings.html 97 ~ 125 · 148 ~ 160 · 274 ~ 312 · 823 ~ 826줄 + behaviors/settings.json
// BH-settings-045 ~ 075 · 142 ~ 148 · 150 ~ 153 · MS-settings-2. 화면 검사만으로 볼 행(055 · 057 ~ 063 · 068 — verify unit)은 apps/web/test/settings-system-rules.test.ts.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). DB 직접 insert 없음 — 시스템은 tadm이 API로 만든다.
// - BH-settings-047 · 051은 exempt(T-P4-010 범위 결정: 047 = P6, 051 = P5) — 시험하지 않는다.
// - 시스템 컬럼 · 시스템 상태 · 정리 · 삭제 보관 · 영구 삭제 · 코드 예약(T-P4-105b · F-1428)은 실제 API로 켰다. 자동 영구 삭제(147)만 보관 기간 시각을 한 행 UPDATE로 앞당긴다(shiftRow).
// - 072(사용 중지)는 화면에서 [사용 중지] → 확인 창 → 알림까지 본다. 사용 중지 조건(남은 영역이 모두 사용 중지)은 API로 만든 영역을 영역 정리 API(T-P6-101 cleanup kind=off)로 사용 중지해 만든다.
// - 152(남은 담당 배정이면 예약을 풀지 않음)는 그 코드를 가리키는 배정을 API로 만들 수 없어(없는 시스템 코드는 담당으로 저장되지 않음) 서버 판정은 통합 시험 system-life.test.ts,
//   화면의 거절 안내는 서버의 409 응답(본문 형식 그대로)을 page.route로 돌려주어 본다.
// - 075(실행 순간 settings를 잃음)는 열린 화면의 권한만 빼는 경로가 없어(권한을 빼면 세션이 끝남) 실제 서버가 settings 없는 계정에 준 403 본문을 page.route로 돌려준다.
//   서버 재검사 403 자체는 통합 시험 system-life.test.ts ‘[BH-settings-145] 되살리기 — 실행 직전 계정 재확인’(역할 행 삭제 뒤 403)이 덮는다.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { PERMS } from '../../packages/rules/src/perms';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { shiftRow } from '../fixtures/p4-307-data';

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
const write = () => ({ 'idempotency-key': randomUUID() });
type Sys = { code: string; name: string; description: string; finalModel: boolean; rev: number; naming: { table: string; pk: string; fk: string } };
async function makeSystem(api: APIRequestContext, code: string, name: string, extra: Record<string, unknown> = {}): Promise<Sys> {
  const g = await api.get(`/api/v1/systems/${code}`);
  if (g.ok()) return (await g.json()) as Sys;
  const r = await api.post('/api/v1/systems', { headers: write(), data: { code, name, description: `${name} 설명`, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code, ...extra } });
  if (r.status() !== 201) throw new Error(`시스템 ${code} 만들기 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as Sys;
}
const toast = (page: Page, text: string | RegExp) => page.locator('.toast').filter({ hasText: text });
type AuditItem = { act: string; why: string; actor: unknown };
async function auditEvents(api: APIRequestContext): Promise<AuditItem[]> {
  const r = await api.get('/api/v1/audit/events?limit=100');
  if (!r.ok()) throw new Error(`감사 로그 읽기 실패 ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { items: AuditItem[] }).items;
}
async function auditActs(api: APIRequestContext): Promise<string[]> {
  return (await auditEvents(api)).map((x) => x.act);
}

let adm: APIRequestContext;
const SA = { code: 'E2ESA', name: 'E2E 시스템가' };
const SB = { code: 'E2ESB', name: 'E2E 시스템나' };
/** 사용 중지 · 다시 사용(045 · 072 · 074) — 이름이 SA · SB 뒤에 오게(고르기 상자 기본 선택을 바꾸지 않음) */
const OFF = { code: 'E2EOFF', name: 'E2E 중지 시스템' };

test.describe('설정 › 시스템 · 권한표(T-P4-105)', () => {
  test.beforeAll(async ({ baseURL }) => {
    adm = await apiAs(baseURL!, 'tadm');
    await makeSystem(adm, SA.code, SA.name);
    await makeSystem(adm, SB.code, SB.name, { dbms: 'Oracle', dbmsVersion: '19c', finalModel: false });
  });
  test.afterAll(async () => {
    await adm?.dispose();
  });

  /* ---------- 시스템 탭 ---------- */

  test('[MS-settings-2][BH-settings-045] 시스템 고르기 — 설명 · DBMS · 버전 · 스키마 · 최종 승인이 고른 시스템으로, 상단 바 시스템은 그대로 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await expect(page.getByRole('tab', { name: '시스템' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#sys-pick')).toHaveValue(SA.code);
    await expect(page.locator('#sys-desc')).toHaveText(`${SA.name} 설명`);
    await expect(page.locator('#sys-dbms')).toHaveValue('PostgreSQL');
    await expect(page.locator('#sys-ver')).toHaveValue(`16 · ${SA.code}`);
    await expect(page.locator('#fin-model-on')).toBeChecked();
    // 상단(모델 트리)의 지금 시스템 줄 — 고르기 상자는 이것을 바꾸지 않는다
    const topSys = async () => ((await page.locator('.tsys-a').count()) ? await page.locator('.tsys-a').first().textContent() : null);
    const top = await topSys();
    await page.locator('#sys-pick').selectOption(SB.code);
    await expect(page.locator('#sys-desc')).toHaveText(`${SB.name} 설명`);
    await expect(page.locator('#sys-dbms')).toHaveValue('Oracle');
    await expect(page.locator('#sys-ver')).toHaveValue(`19c · ${SB.code}`);
    await expect(page.locator('#fin-model-on')).not.toBeChecked();
    expect(await topSys()).toBe(top);
  });

  test('[BH-settings-045][BH-settings-072] 사용 중지한 시스템은 고르기 상자에 ‘(사용 중지)’ · 상단 시스템 목록에서 빠짐 · 감사 ‘시스템 사용 중지’ @tadm', async ({ page, accountAuth: auth }) => {
    // 사용 중지할 시스템 — 영역 하나를 API로 만들고 그 영역을 사용 중지(T-P6-101 영역 정리 API — POST areas/:id/cleanup kind=off)해
    // ‘남은 영역이 모두 사용 중지’ 상태를 만든다. 예전의 한 행 UPDATE(off만)는 T-P6-101 제약 areas_off_ck(off = off_at 있음)를 어긴다(T-P6-G6R2)
    await makeSystem(adm, OFF.code, OFF.name);
    const made = await adm.post(`/api/v1/systems/${OFF.code}/areas`, { headers: write(), data: { name: 'E2E중지영역', description: '' } });
    expect(made.status(), await made.text()).toBe(201);
    const areaId = ((await made.json()) as { id: string }).id;
    const rev = ((await (await adm.get(`/api/v1/areas/${areaId}`)).json()) as { rev: number }).rev;
    const off = await adm.post(`/api/v1/areas/${areaId}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind: 'off', why: 'E2E 시스템 사용 중지 준비' } });
    expect(off.status(), `영역 사용 중지 — ${await off.text()}`).toBe(200);
    await open(page, auth, 'tadm', `/settings?sys=${OFF.code}#sys`);
    await page.locator('#sys-info').click();
    const dlg = page.getByRole('dialog', { name: '시스템 정보' });
    await expect(dlg.locator('#si-off')).toHaveText('사용 중지');
    await dlg.locator('#si-off').click();
    // 첫 클릭은 확인 창만(WC-11) — 확인을 눌러야 실행한다
    const cf = page.getByRole('dialog', { name: `‘${OFF.name}’ 시스템 사용 중지` });
    await expect(cf).toContainText('상단 시스템 목록에서 빠지고');
    expect(((await (await adm.get('/api/v1/system-admin/systems')).json()) as { items: Array<{ system: { code: string }; state: string }> }).items.find((x) => x.system.code === OFF.code)!.state).toBe('active');
    await cf.getByRole('button', { name: '사용 중지' }).click();
    await expect(toast(page, `‘${OFF.name}’을(를) 사용 중지했습니다 — 상단 시스템 목록에서 빠집니다`)).toBeVisible();
    await expect(page.locator(`#sys-pick option[value="${OFF.code}"]`)).toHaveText(`${OFF.name} · ${OFF.code} (사용 중지)`);
    expect(await auditActs(adm)).toContain('시스템 사용 중지');
    const top = (await (await adm.get('/api/v1/systems?limit=200')).json()) as { items: Array<{ code: string }> };
    expect(top.items.map((x) => x.code)).not.toContain(OFF.code);
    await open(page, auth, 'tadm', '/settings#sys');
    await expect(page.locator('#sys-pick option', { hasText: '(사용 중지)' })).toHaveCount(1);
    await expect(page.locator(`#sys-pick option[value="${OFF.code}"]`)).toHaveText(`${OFF.name} · ${OFF.code} (사용 중지)`);
    await page.locator('#sys-pick').selectOption(OFF.code);
    await expect(page.locator('#sys-desc')).toHaveText(`사용 중지한 시스템 · ${OFF.name} 설명`);
  });

  test('[BH-settings-046] DBMS 흐리게 · 버전 · 스키마 읽기 전용 · 안내와 명명 경고 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await expect(page.locator('#sys-dbms')).toBeDisabled();
    await expect(page.locator('#sys-ver')).toHaveAttribute('readonly', '');
    await expect(page.locator('#sys-ro')).toHaveText('DBMS는 시스템을 등록할 때 정하고 바꿀 수 없습니다. 버전 · 스키마는 위 [시스템 정보]에서 고칩니다.');
    await expect(page.locator('.set-row .warn').first()).toContainText('명명 템플릿을 바꾸면 컬럼');
    await expect(page.locator('.set-row .warn').first()).toContainText('개의 타입 · 이름을 다시 점검해야 합니다.');
    // 047(영향 미리보기)은 D-159 ⑨로 구현 — 버튼 1개 보임(BH-settings-047 동작은 p4-g6s4-settings-org가 시험)
    await expect(page.getByRole('button', { name: '영향 미리보기' })).toHaveCount(1);
  });

  test('[BH-settings-048] 명명 템플릿 PK 수정 → 미리보기 · 저장 바 1건 → 저장하면 다시 열어도 남고 감사 ‘설정 변경 — 명명 템플릿’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await expect(page.locator('#nm-prev')).toHaveText('DLVRBL_M · DLVRBL_M_PK · DLVRBL_M_RQRM_D_FK1');
    await page.locator('#nm-pk').fill('PK_%(TableName)');
    await expect(page.locator('#nm-prev')).toHaveText('DLVRBL_M · PK_DLVRBL_M · DLVRBL_M_RQRM_D_FK1');
    await expect(page.locator('#sb-msg')).toHaveText('저장하지 않은 변경 1건 · 시스템');
    await page.locator('#sb-save').click();
    await expect(page.locator('#sb-msg')).toHaveText(/^저장됨 · \d\d:\d\d$/);
    await page.reload();
    await expect(page.locator('#nm-pk')).toHaveValue('PK_%(TableName)');
    expect(await auditActs(adm)).toContain('설정 변경 — 명명 템플릿');
  });

  test('[BH-settings-049] 데이터 타입 매핑 요약 · 정책 판 · 표준 사전 링크 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await expect(page.locator('#tm-sum')).toHaveText(/^논리 타입 \d+개 \(표준 \d+ · 추가 · DBMS 전용 \d+\)( · 모두 매핑됨| · 매핑 없음 \d+ — .+) · 정책 v\d+$/);
    await expect(page.locator('#tm-link')).toHaveAttribute('href', `/datatypes?sys=${SA.code}#map`);
    await page.locator('#tm-link').click();
    await expect(page).toHaveURL(new RegExp(`/datatypes\\?sys=${SA.code}#map$`));
  });

  test('[BH-settings-050] 시스템 컬럼 표 · ‘논리 모델에는 표시하지 않음’ · ‘코드성 테이블(_R)은 등록 컬럼만’ 체크 저장 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    for (const c of ['REG_DT', 'REGR_ID', 'MDFCN_DT', 'MDFR_ID']) await expect(page.getByRole('cell', { name: c })).toBeVisible();
    await expect(page.getByLabel('논리 모델에는 표시하지 않음')).toBeChecked();
    await expect(page.getByLabel('코드성 테이블(_R)은 등록 컬럼만')).toBeChecked();
    await page.getByLabel('논리 모델에는 표시하지 않음').uncheck();
    await expect(page.locator('#sb-msg')).toHaveText('저장하지 않은 변경 1건 · 시스템');
    await page.locator('#sb-save').click();
    await expect(page.locator('#sb-msg')).toContainText('저장됨');
    // 저장하면 남는다 — 다시 열어도 · API도
    await page.reload();
    await expect(page.getByLabel('논리 모델에는 표시하지 않음')).not.toBeChecked();
    await expect(page.getByLabel('코드성 테이블(_R)은 등록 컬럼만')).toBeChecked();
    const cols = (await (await adm.get('/api/v1/system-columns')).json()) as { hideInLogical: boolean; codeTableRegOnly: boolean };
    expect(cols).toMatchObject({ hideInLogical: false, codeTableRegOnly: true });
    expect(await auditActs(adm)).toContain('설정 변경 — 시스템 컬럼');
  });

  test('[BH-settings-052][R-01] 최종 승인 켜기는 바로 · 끄기는 사유 → 기관 담당자 확인 요청(적용 중 값 그대로) @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SB.code}#sys`);
    // 켜기 — 바로 적용 · 감사 ‘설정 변경 — 결재선’
    await page.locator('#fin-model-on').check();
    await page.locator('#sb-save').click();
    await expect(toast(page, '결재선: 모델 확정 최종 승인 켬')).toBeVisible();
    expect(((await (await adm.get(`/api/v1/systems/${SB.code}`)).json()) as Sys).finalModel).toBe(true);
    expect(await auditActs(adm)).toContain('설정 변경 — 결재선');
    // 끄기 — 사유 창(빈 사유 오류) → 확인 요청, 적용 중 값(켬) 그대로
    await page.locator('#fin-model-on').uncheck();
    await page.locator('#sb-save').click();
    const dlg = page.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
    await expect(dlg).toContainText(`모델 확정 최종 승인 끔(${SB.name}) — 결재 통제가 느슨해지는 변경이라 기관 담당자가 확인한 뒤 적용됩니다.`);
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(dlg).toContainText('사유을(를) 적어 주세요');
    await dlg.getByRole('textbox').fill('E2E 시범 운영');
    await dlg.getByRole('button', { name: '확인' }).click();
    await expect(toast(page, /^기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다\(\d+일 안\)/)).toBeVisible();
    await expect(dlg).toHaveCount(0);
    await expect(page.locator('#fin-model-on')).toBeChecked();
    expect(((await (await adm.get(`/api/v1/systems/${SB.code}`)).json()) as Sys).finalModel).toBe(true);
    const wait = (await (await adm.get('/api/v1/admin-requests?status=wait&limit=100')).json()) as { items: Array<{ kind: string; why: string }> };
    expect(wait.items.some((x) => x.kind === 'policy_loosen' && x.why === 'E2E 시범 운영')).toBe(true);
  });

  test('[BH-settings-053] 업무 영역 배지(사용 중지 표시) · 지금 시스템일 때만 [추가], 다르면 상단 바 안내 @tadm', async ({ page, accountAuth: auth }) => {
    const made = await adm.post(`/api/v1/systems/${SA.code}/areas`, { headers: write(), data: { name: 'E2E영역가', description: '' } });
    expect(made.status(), await made.text()).toBe(201);
    // 시스템 홈을 열어 지금 시스템을 SA로
    await open(page, auth, 'tadm', `/system?system=${SA.code}`);
    await page.goto(`/settings?sys=${SA.code}#sys`);
    await expect(page.locator('#sys-areas')).toContainText('E2E영역가');
    await expect(page.locator('#sys-area-add')).toHaveAttribute('href', `/system?system=${SA.code}#new`);
    await expect(page.locator('#sys-area-hint')).toHaveText('');
    await page.locator('#sys-pick').selectOption(SB.code);
    await expect(page.locator('#sys-areas')).toHaveText('업무 영역이 없습니다');
    await expect(page.locator('#sys-area-add')).toHaveCount(0);
    await expect(page.locator('#sys-area-hint')).toHaveText(`상단 바에서 ${SB.name}를 고른 뒤 시스템 홈에서 추가합니다`);
  });

  test('[BH-settings-054][BH-settings-056] 등록 창 — 빈 값 · 이름 포커스 · DBMS 경고 · 빈 이름으로 등록하면 오류 요약 + 첫 오류 칸 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#sys');
    await page.locator('#sys-reg').click();
    const dlg = page.getByRole('dialog', { name: '시스템 등록' });
    await expect(dlg).toBeVisible();
    await expect(page.locator('#sr-name')).toBeFocused();
    await expect(page.locator('#sr-name')).toHaveValue('');
    await expect(page.locator('#sr-code')).toHaveValue('');
    await expect(dlg).toContainText('DBMS는 등록 뒤 바꿀 수 없습니다.');
    await expect(page.locator('#sr-ok')).not.toBeChecked();
    await page.locator('#sr-go').click();
    await expect(page.locator('#sr-sum')).toContainText(/저장하지 않았습니다 — 오류 \d+건/);
    await expect(page.locator('#sr-sum')).toContainText('시스템 이름을 입력하세요');
    await expect(page.locator('#sr-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#sr-name')).toBeFocused();
  });

  test('[BH-settings-064] 올바르게 등록 → 고르기 상자에서 새 시스템 · 등록 알림 · 기본 타입 매핑 · 감사 ‘시스템 등록’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#sys');
    // 지금 시스템(목업 curSys — 연 시스템이 없으면 목록 첫 시스템 = 고르기 상자의 기본 선택) — 등록 알림의 ‘(지금 시스템) 시스템 홈’ 단추 대상
    const fromCode = await page.locator('#sys-pick').inputValue();
    const fromName = ((await page.locator('#sys-pick option:checked').textContent()) ?? '').split(' · ')[0]!.trim();
    expect(fromCode).not.toBe('');
    await page.locator('#sys-reg').click();
    await page.locator('#sr-name').fill('E2E 등록 시스템');
    await page.locator('#sr-code').fill('e2ereg');
    await expect(page.locator('#sr-code')).toHaveValue('E2EREG');
    await page.locator('#sr-ver').fill('16');
    await page.locator('#sr-schema').fill('E2EREG');
    await page.locator('#sr-ok').check();
    await page.locator('#sr-go').click();
    await expect(page.getByRole('dialog', { name: '시스템 등록' })).toHaveCount(0);
    await expect(toast(page, '시스템 ‘E2E 등록 시스템’을(를) 등록했습니다 — 옮길 업무 영역이 있으면 원래 시스템 홈의 영역 ⋯ › [다른 시스템으로 옮기기 · 복제]')).toBeVisible();
    await expect(page.locator('#sys-pick')).toHaveValue('E2EREG');
    await expect(page.locator('#tm-sum')).toContainText('논리 타입');
    expect((await adm.get('/api/v1/systems/E2EREG/type-map')).ok()).toBe(true);
    expect(await auditActs(adm)).toContain('시스템 등록');
    // [TP4105-04] 알림의 ‘(지금 시스템) 시스템 홈’ 단추 — 보이고, 누르면 등록 전 지금 시스템의 시스템 홈으로(새 시스템이 아님)
    const go = toast(page, '등록했습니다').getByRole('button', { name: `${fromName} 시스템 홈` });
    await expect(go).toBeVisible();
    await go.click();
    await expect(page).toHaveURL(new RegExp(`/system\\?system=${fromCode}$`));
  });

  test('[BH-settings-065] 그사이 다른 탭에서 같은 코드를 먼저 등록 → 오류 · 등록 안 됨 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#sys');
    await page.locator('#sys-reg').click();
    await page.locator('#sr-name').fill('E2E 경합 시스템');
    await page.locator('#sr-code').fill('E2ERACE');
    await page.locator('#sr-ver').fill('16');
    await page.locator('#sr-schema').fill('E2ERACE');
    await page.locator('#sr-ok').check();
    await makeSystem(adm, 'E2ERACE', 'E2E 경합 먼저');
    await page.locator('#sr-go').click();
    await expect(page.getByRole('dialog', { name: '시스템 등록' })).toContainText('다른 탭에서 같은 코드 · 이름의 시스템을 먼저 등록했습니다');
    expect(((await (await adm.get('/api/v1/systems/E2ERACE')).json()) as Sys).name).toBe('E2E 경합 먼저');
  });

  test('[BH-settings-066][BH-settings-069][BH-settings-070] 시스템 정보 창 — 채워진 값 · 바뀐 것 없으면 닫고 안내 · 설명 고쳐 저장 → 감사 ‘시스템 정보 수정’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await page.locator('#sys-info').click();
    const dlg = page.getByRole('dialog', { name: '시스템 정보' });
    await expect(page.locator('#si-name')).toHaveValue(SA.name);
    await expect(page.locator('#si-code')).toHaveAttribute('readonly', '');
    await expect(page.locator('#si-code')).toHaveValue(SA.code);
    await expect(page.locator('#si-dbms')).toHaveAttribute('readonly', '');
    await expect(page.locator('#si-ver')).toHaveValue('16');
    await expect(page.locator('#si-schema')).toHaveValue(SA.code);
    await page.locator('#si-go').click();
    await expect(dlg).toHaveCount(0);
    await expect(toast(page, '바뀐 내용이 없습니다')).toBeVisible();
    await page.locator('#sys-info').click();
    await page.locator('#si-desc').fill('E2E 고친 설명');
    await page.locator('#si-go').click();
    await expect(toast(page, '시스템 정보를 저장했습니다 — 확정본과 이미 만든 DDL은 당시 값으로 남습니다 · 감사 로그에 기록')).toBeVisible();
    await expect(page.locator('#sys-desc')).toHaveText('E2E 고친 설명');
    expect(((await (await adm.get(`/api/v1/systems/${SB.code}`)).json()) as Sys).description).toBe(`${SB.name} 설명`);
    expect(await auditActs(adm)).toContain('시스템 정보 수정');
  });

  test('[BH-settings-070] 그사이 다른 탭이 같은 이름을 먼저 씀 → ‘다른 탭에서 같은 이름을 먼저 썼습니다’ @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await page.locator('#sys-info').click();
    await page.locator('#si-name').fill('E2E 겹칠 이름');
    const sb = (await (await adm.get(`/api/v1/systems/${SB.code}`)).json()) as Sys;
    const r = await adm.patch(`/api/v1/systems/${SB.code}`, { headers: { ...write(), 'if-match': String(sb.rev) }, data: { name: 'E2E 겹칠 이름' } });
    expect(r.ok(), await r.text()).toBe(true);
    await page.locator('#si-go').click();
    await expect(toast(page, '다른 탭에서 같은 이름을 먼저 썼습니다 — 다시 열어 확인하세요')).toBeVisible();
  });

  test('[BH-settings-066][BH-settings-067][BH-settings-071][BH-settings-073][BH-settings-074] 시스템 정리 — 남은 영역이면 흐리게 + 이유 · 다시 사용 · 삭제는 확인 창 뒤(첫 클릭은 실행 안 함) @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    await page.locator('#sys-info').click();
    const dlg = page.getByRole('dialog', { name: '시스템 정보' });
    // 067: 사용 중인 업무 영역이 남음 → 정리 버튼 흐리게 + 이유(누르면 이유 알림)
    const tidy = dlg.locator('#si-off');
    await expect(tidy).toHaveText('사용 중지');
    await expect(tidy).toBeDisabled();
    await expect(dlg.locator('#si-off-t')).toHaveText('업무 영역 1개(E2E영역가)가 있어 정리할 수 없습니다 — 먼저 옮기거나 사용 중지 · 삭제하세요.');
    await tidy.click({ force: true });
    await expect(toast(page, '업무 영역 1개(E2E영역가)가 있어 정리할 수 없습니다')).toBeVisible();
    await page.keyboard.press('Escape');
    // 074: 사용 중지한 시스템 → [다시 사용] 바로
    await page.locator('#sys-pick').selectOption(OFF.code);
    await page.locator('#sys-info').click();
    await expect(dlg.locator('#si-off-t')).toHaveText('사용 중지한 시스템입니다. 다시 쓰면 상단 시스템 목록에 나타납니다.');
    await dlg.getByRole('button', { name: '다시 사용' }).click();
    await expect(toast(page, `‘${OFF.name}’을(를) 다시 씁니다`)).toBeVisible();
    await expect(page.locator(`#sys-pick option[value="${OFF.code}"]`)).toHaveText(`${OFF.name} · ${OFF.code}`);
    expect(await auditActs(adm)).toContain('시스템 다시 사용');
    // 066 · 071 · 073: 영역 없는 시스템 → ‘삭제(30일 보관)’ — 첫 클릭은 확인 창만(실행 안 함), 취소하면 그대로
    await page.locator('#sys-pick').selectOption('E2EREG');
    await page.locator('#sys-info').click();
    await expect(dlg.locator('#si-off-t')).toHaveText('업무 영역이 없어 삭제할 수 있습니다. 삭제한 시스템은 30일 동안 보관한 뒤 자동으로 영구 삭제되고, 그동안은 여기서 되살릴 수 있습니다.');
    await dlg.getByRole('button', { name: '삭제(30일 보관)' }).click();
    const cf = page.getByRole('dialog', { name: '‘E2E 등록 시스템’ 시스템 삭제(30일 보관)' });
    await expect(cf).toContainText('삭제하면 상단 시스템 목록에서 빠지고 30일 동안 보관됩니다');
    await expect(cf.getByRole('button', { name: '취소' })).toBeFocused();
    await cf.getByRole('button', { name: '취소' }).click();
    await expect(page.getByRole('dialog', { name: '시스템 정보' })).toBeVisible();
    expect(((await (await adm.get('/api/v1/system-admin/systems')).json()) as { items: Array<{ system: { code: string }; state: string }> }).items.find((x) => x.system.code === 'E2EREG')!.state).toBe('active');
    await dlg.getByRole('button', { name: '삭제(30일 보관)' }).click();
    await cf.getByRole('button', { name: '삭제(30일 보관)' }).click();
    await expect(toast(page, /^‘E2E 등록 시스템’ 시스템을 삭제했습니다 — \d{4}-\d{2}-\d{2}까지 \[시스템 정보\]에서 되살릴 수 있습니다 · 감사 로그에 기록/)).toBeVisible();
    await expect(page.locator('#sys-desc')).toContainText('삭제한 시스템 —');
    await expect(page.locator('#sys-pick option[value="E2EREG"]')).toContainText('(삭제됨 · 30일 뒤 영구 삭제)');
    expect(await auditActs(adm)).toEqual(expect.arrayContaining(['시스템 삭제(30일 보관)', '시스템 사용 중지', '시스템 다시 사용']));
  });

  test('[BH-settings-075] 실행 순간 settings를 잃은 사용자가 시스템 정보 저장 · 사용 중지 · 영구 삭제 → 서버 403 → ‘Admin만 할 수 있습니다’ · 바뀐 것 없음 · 목록 다시 읽기 @tadm', async ({ page, accountAuth: auth, baseURL }) => {
    // 실제 서버가 settings 없는 계정(tda)에 주는 403 본문을 그대로 받아 둔다 — 열린 화면의 tadm 요청에 그 응답을 돌려준다(권한을 실제로 빼면 세션이 끝나 화면이 남지 않음)
    const da = await apiAs(baseURL!, 'tda');
    const offRev = String((await (await adm.get(`/api/v1/systems/${OFF.code}`)).json() as { rev: number }).rev);
    const real = {
      patch: await da.patch(`/api/v1/systems/${SA.code}`, { headers: { 'if-match': '1' }, data: { description: 'x' } }),
      stop: await da.post(`/api/v1/systems/${OFF.code}/stop`, { headers: { 'if-match': offRev } }),
      purge: await da.post('/api/v1/systems/E2EREG/purge', { headers: { 'if-match': '1' }, data: { confirm: true } }),
    };
    const bodies: Record<string, string> = {};
    for (const [k, r] of Object.entries(real)) {
      expect(r.status(), `${k} ${await r.text()}`).toBe(403);
      bodies[k] = await r.text();
    }
    await da.dispose();
    const hits: string[] = [];
    const deny = (k: string) => async (route: import('@playwright/test').Route) => {
      if (route.request().method() === 'GET') return route.continue();
      hits.push(k);
      return route.fulfill({ status: 403, contentType: 'application/json', body: bodies[k]! });
    };
    await page.route(`**/api/v1/systems/${SA.code}`, deny('patch'));
    await page.route(`**/api/v1/systems/${OFF.code}/stop`, deny('stop'));
    await page.route('**/api/v1/systems/E2EREG/purge', deny('purge'));
    await open(page, auth, 'tadm', `/settings?sys=${SA.code}#sys`);
    const dlg = page.getByRole('dialog', { name: '시스템 정보' });
    // 작업마다 새 403 알림인지 — 이전 알림(오류 알림은 [닫기]로만 닫힘)을 모두 닫아 0개로 만든 뒤, 작업 뒤 정확히 1개 · 목록 다시 읽기 요청을 본다(TP4105b-R03 — .last()가 이전 알림을 잡지 않게)
    const denied = toast(page, 'Admin만 할 수 있습니다');
    const clearToasts = async () => {
      for (let i = 0; i < 10 && (await page.locator('.toast').count()); i++) await page.locator('.toast .tclose').first().click();
      await expect(page.locator('.toast')).toHaveCount(0);
    };
    const rereadOf = () => page.waitForRequest((q) => q.method() === 'GET' && q.url().includes('/api/v1/system-admin/systems'));
    const expectNewDenied = async (reread: Promise<unknown>) => {
      await expect(denied).toHaveCount(1);
      await expect(denied).toBeVisible();
      await expect(denied).toContainText('Admin만 할 수 있습니다');
      await reread;
    };
    // ① 시스템 정보 저장
    await page.locator('#sys-info').click();
    await dlg.locator('#si-desc').fill(`${SA.name} 설명 — 바꿈`);
    await clearToasts();
    const reread1 = rereadOf();
    await page.locator('#si-go').click();
    await expectNewDenied(reread1);
    expect(((await (await adm.get(`/api/v1/systems/${SA.code}`)).json()) as { description: string }).description).not.toContain('바꿈');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    // ② 사용 중지(정리) — 확인 창 뒤 서버 403 → 안내 · 상태 그대로 · 설정 목록 다시 읽기
    await page.locator('#sys-pick').selectOption(OFF.code);
    await page.locator('#sys-info').click();
    await dlg.locator('#si-off').click();
    await clearToasts();
    const reread2 = rereadOf();
    await page.getByRole('dialog', { name: `‘${OFF.name}’ 시스템 사용 중지` }).getByRole('button', { name: '사용 중지' }).click();
    await expectNewDenied(reread2);
    await expect(page.locator(`#sys-pick option[value="${OFF.code}"]`)).toHaveText(`${OFF.name} · ${OFF.code}`);
    // ③ 영구 삭제(삭제 보관 중인 E2EREG) — 두 번 확인 뒤 서버 403 → 안내 · 그대로 삭제(보관) 상태
    await page.locator('#sys-pick').selectOption('E2EREG');
    await page.locator('#sys-info').click();
    await dlg.getByRole('button', { name: '영구 삭제' }).click();
    const cf = page.getByRole('dialog', { name: '‘E2E 등록 시스템’ 시스템 영구 삭제' });
    await cf.getByLabel('되돌릴 수 없다는 것을 확인했습니다').check();
    await clearToasts();
    const reread3 = rereadOf();
    await cf.getByRole('button', { name: '영구 삭제' }).click();
    await expectNewDenied(reread3);
    await expect(page.locator('#sys-pick option[value="E2EREG"]')).toContainText('(삭제됨');
    expect(hits).toEqual(['patch', 'stop', 'purge']);
    const st = ((await (await adm.get('/api/v1/system-admin/systems')).json()) as { items: Array<{ system: { code: string }; state: string }> }).items;
    expect(st.find((x) => x.system.code === OFF.code)!.state).toBe('active');
    expect(st.find((x) => x.system.code === 'E2EREG')!.state).toBe('deleted');
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });

  test('[BH-settings-144][BH-settings-145][BH-settings-146][BH-settings-148][BH-settings-153] 삭제(30일 보관) · 되살리기 · 영구 삭제(두 번 확인) · 영구 삭제 코드로 등록 막음 @tadm', async ({ page, accountAuth: auth }) => {
    // 앞 시험이 E2EREG를 삭제(30일 보관)했다 — 145 되살리기
    await open(page, auth, 'tadm', '/settings?sys=E2EREG#sys');
    await expect(page.locator('#sys-desc')).toContainText('삭제한 시스템 —');
    await page.locator('#sys-info').click();
    const dlg = page.getByRole('dialog', { name: '시스템 정보' });
    await expect(dlg.locator('#si-off-t')).toContainText('에 자동으로 영구 삭제됩니다. 되살리면 상단 시스템 목록에 다시 나타납니다.');
    await dlg.getByRole('button', { name: '되살리기' }).click();
    await expect(toast(page, '‘E2E 등록 시스템’ 시스템을 되살렸습니다 — 상단 시스템 목록에 다시 나타납니다 · 감사 로그에 기록')).toBeVisible();
    await expect(page.locator('#sys-pick option[value="E2EREG"]')).toHaveText('E2E 등록 시스템 · E2EREG');
    const acts = await auditEvents(adm);
    expect(acts).toContainEqual(expect.objectContaining({ act: '시스템 되살리기', why: '삭제(30일 보관)에서 되살림' }));
    // 144 다시 삭제(30일 보관)
    await page.locator('#sys-info').click();
    await dlg.getByRole('button', { name: '삭제(30일 보관)' }).click();
    await page.getByRole('dialog', { name: '‘E2E 등록 시스템’ 시스템 삭제(30일 보관)' }).getByRole('button', { name: '삭제(30일 보관)' }).click();
    await expect(toast(page, '‘E2E 등록 시스템’ 시스템을 삭제했습니다')).toBeVisible();
    // 146 영구 삭제 — 확인 창 + 확인 칸(두 번 확인)
    await page.locator('#sys-info').click();
    await dlg.getByRole('button', { name: '영구 삭제' }).click();
    const cf = page.getByRole('dialog', { name: '‘E2E 등록 시스템’ 시스템 영구 삭제' });
    await expect(cf).toContainText('지금 영구 삭제하면 되돌릴 수 없습니다.');
    await cf.getByRole('button', { name: '영구 삭제' }).click();
    await expect(cf.locator('#sd-e')).toHaveText('되돌릴 수 없다는 것을 확인해 주세요');
    expect(((await (await adm.get('/api/v1/system-admin/systems')).json()) as { items: Array<{ system: { code: string }; state: string }> }).items.find((x) => x.system.code === 'E2EREG')!.state).toBe('deleted');
    await cf.getByLabel('되돌릴 수 없다는 것을 확인했습니다').check();
    await cf.getByRole('button', { name: '영구 삭제' }).click();
    await expect(toast(page, '‘E2E 등록 시스템’ 시스템을 영구 삭제했습니다 · 감사 로그에 기록')).toBeVisible();
    await expect(page.locator('#sys-pick option[value="E2EREG"]')).toHaveCount(0);
    expect(await auditActs(adm)).toContain('시스템 영구 삭제');
    // 148 · 153 같은 코드로 등록 → 막음
    await page.locator('#sys-reg').click();
    await page.locator('#sr-name').fill('E2E 다시 등록');
    await page.locator('#sr-code').fill('E2EREG');
    await page.locator('#sr-schema').fill('E2EREG');
    await page.locator('#sr-ok').check();
    await page.locator('#sr-go').click();
    await expect(page.locator('#sr-sum')).toContainText('영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다');
    await expect(page.locator('#sr-code')).toBeFocused();
    // 서버도 같은 코드를 막는다(화면 검사를 건너뛴 요청)
    const r = await adm.post('/api/v1/systems', { headers: write(), data: { code: 'E2EREG', name: 'E2E 다시 등록', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'E2EREG' } });
    expect(r.status()).toBe(409);
    expect(((await r.json()) as { message: string }).message).toBe('영구 삭제한 시스템의 코드입니다 — 다시 쓰려면 Admin이 [영구 삭제한 시스템 코드]에서 예약을 먼저 풉니다');
  });

  test('[BH-settings-150][BH-settings-151][BH-settings-152] 영구 삭제한 시스템 코드 — 예약 줄 · [예약 풀기](확인 창) → 감사 · 줄 숨김 · 그 코드로 등록 가능 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#sys');
    await expect(page.locator('#resv-row')).toBeVisible();
    await expect(page.locator('#resv-list .badge')).toHaveText(['E2EREG']);
    await page.getByRole('button', { name: '코드 E2EREG 예약 풀기' }).click();
    const cf = page.getByRole('dialog', { name: '코드 E2EREG 예약 풀기' });
    await expect(cf).toContainText('옛 담당 배정은 넘어가지 않습니다');
    // 152: 그 코드를 가리키는 담당 배정이 남았으면 서버가 409 refs로 거절 → 화면은 서버 문구로 알리고 예약 줄을 그대로 둔다(본문 형식 = 서버 releaseCode)
    const refsMsg = '코드 E2EREG을(를) 가리키는 담당 배정이 남아 있어 예약을 풀지 않았습니다 — 사용자 담당 시스템 1명 · 사업 대상 시스템 0건을 먼저 정리하세요';
    await page.route('**/api/v1/system-codes/reserved/E2EREG', (route) => route.request().method() === 'DELETE'
      ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: 'CONFLICT_STATE', message: refsMsg, detail: { reason: 'refs', users: 1, projects: 0 } }) })
      : route.continue());
    await cf.getByRole('button', { name: '예약 풀기' }).click();
    await expect(toast(page, refsMsg)).toBeVisible();
    await expect(page.locator('#resv-list .badge')).toHaveText(['E2EREG']);
    expect(await auditActs(adm)).not.toContain('시스템 코드 예약 해제');
    await page.unroute('**/api/v1/system-codes/reserved/E2EREG');
    await page.getByRole('button', { name: '코드 E2EREG 예약 풀기' }).click();
    await cf.getByRole('button', { name: '예약 풀기' }).click();
    await expect(toast(page, '코드 E2EREG의 예약을 풀었습니다 — 이제 [시스템 등록]에서 쓸 수 있습니다 · 감사 로그에 기록')).toBeVisible();
    await expect(page.locator('#resv-row')).toBeHidden();
    expect(await auditActs(adm)).toContain('시스템 코드 예약 해제');
    const r = await adm.post('/api/v1/systems', { headers: write(), data: { code: 'E2EREG', name: 'E2E 다시 등록', dbms: 'PostgreSQL', dbmsVersion: '16', schema: 'E2EREG' } });
    expect(r.status(), await r.text()).toBe(201);
  });

  /* ---------- 권한표 탭 ---------- */

  test('[BH-settings-142][R-22] 권한표 — 안내 · 묶음 행 · 6열(가운데) · 칸 배지 · 결재 두 배지 · 회수 · 영역 관리 · 내보내기 · 감리 줄(PERMS와 같은 데이터) @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#perms');
    await expect(page.getByRole('tab', { name: '권한표' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab')).toHaveText(['기관', '시스템', '사용자 · 역할', '권한표']);
    await expect(page.locator('.pm-intro')).toContainText('역할은 겹칠 수 있고, 겹치면 할 수 있는 일을 합칩니다.');
    await expect(page.locator('#perm-tbl thead th')).toHaveText(['할 수 있는 일', '모델러', 'DA', '기관 담당자', 'Admin', '감리', '조회만', '참고']);
    expect(await page.locator('#perm-tbl thead th.pm-r').evaluateAll((l) => l.map((e) => getComputedStyle(e).textAlign))).toEqual(Array(6).fill('center'));
    await expect(page.locator('#perm-tbl tr.grp')).toHaveText(['모델', 'DB 카탈로그', '표준 사전', '결재', '관리']);
    await expect(page.locator('#perm-tbl tbody tr:not(.grp) .pm-n .mono')).toHaveText(PERMS.map((p) => p.id));
    const row = (id: string) => page.locator('#perm-tbl tbody tr:not(.grp)').filter({ has: page.locator('.pm-n .mono', { hasText: new RegExp(`^${id.replace('.', '\\.')}$`) }) });
    const cells = (id: string) => row(id).locator('td.pm-r');
    await expect(cells('model.view').first().locator('.badge')).toHaveAttribute('title', '내부는 기관 전체 · 외주 · 감리는 담당 시스템만');
    await expect(cells('area.manage')).toHaveText(['—', '—', '—', '전체', '—', '—']);
    await expect(cells('out.export')).toHaveText(['담당 시스템', '조회 범위', '조회 범위', '—', '조회 범위', '—']);
    await expect(cells('audit.view')).toHaveText(['—', '전체', '전체', '전체', '조회 범위', '—']);
    await expect(cells('appr.da').nth(1).locator('.badge')).toHaveText(['사전 전체', '모델 담당']);
    await expect(row('model.submit').locator('td').last()).toHaveText('회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA');
    await expect(row('area.manage').locator('td').last()).toHaveText('결재 중인 영역은 회수 뒤 (25)');
    await expect(row('audit.view').locator('td').last()).toHaveText('감리는 기관 관리 기록(설정 · 계정) 빼고 조회 범위 안 (R-12 · R-15)');
  });

  test('[BH-settings-143][R-02] 표 아래 ‘함께 지키는 규칙’ 네 줄 @tadm', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#perms');
    await expect(page.locator('.section-t', { hasText: '함께 지키는 규칙' })).toBeVisible();
    await expect(page.locator('.pm-list li')).toHaveCount(4);
    await expect(page.locator('.pm-list li').nth(1)).toHaveText('자기 역할과 계정 상태는 스스로 바꿀 수 없고, 마지막 Admin의 Admin 역할은 뺄 수 없습니다.');
    await expect(page.locator('.pm-list li').nth(3)).toHaveText('확정 결재 중이거나 확정된 버전은 권한과 상관없이 조회만 됩니다.');
  });

  for (const who of ['town', 'taud', 'tmod'] as const) {
    test(`[BH-settings-001][BH-settings-142] settings 없는 역할(${who})은 설정 › 권한표도 403 — 권한표는 마이페이지 [권한표 보기]로 @${who}`, async ({ page, accountAuth: auth }) => {
      await open(page, auth, who, '/settings#perms');
      await expect(page).toHaveURL(/\/error\?code=403/);
      await expect(page.locator('#perm-tbl')).toHaveCount(0);
      await page.goto('/mypage');
      await page.locator('#p-perms-open').click();
      await expect(page.locator('#p-perms table')).toBeVisible();
    });
  }

  test('[BH-settings-147] 페이지를 열 때 보관 기간이 끝난 삭제 시스템 → 자동 영구 삭제(감사 who ‘시스템’) · 코드 예약 @tadm', async ({ page, accountAuth: auth }) => {
    const s = await makeSystem(adm, 'E2EAUTO', 'E2E 자동 삭제');
    const d = await adm.post('/api/v1/systems/E2EAUTO/delete', { headers: { 'if-match': String(s.rev) } });
    expect(d.status(), await d.text()).toBe(200);
    // 보관 기간 끝(예정일 = 그저께) — 시각 앞당기기만 한 행 UPDATE(shiftRow 선례)
    await shiftRow(`UPDATE catalog.systems SET purge_at = now() - interval '2 days' WHERE code = $1`, ['E2EAUTO']);
    await open(page, auth, 'tadm', '/settings#sys');
    await expect(toast(page, '보관 기간(30일)이 지난 삭제 시스템 1개를 자동으로 영구 삭제했습니다 — E2E 자동 삭제 · 감사 로그에 기록')).toBeVisible();
    await expect(page.locator('#sys-pick option[value="E2EAUTO"]')).toHaveCount(0);
    await expect(page.locator('#resv-list .badge')).toHaveText(['E2EAUTO']);
    const ev = (await auditEvents(adm)).find((x) => x.act === '시스템 자동 영구 삭제');
    expect(ev, '자동 영구 삭제 감사').toBeDefined();
    expect(ev!.actor).toEqual({ id: null, name: null }); // 한 사람 = ‘시스템’(사람 계정 없음)
    expect(ev!.why).toContain('삭제(30일 보관) 기간 만료');
  });
});
