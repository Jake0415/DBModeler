// T-P4-203 — 마이페이지 ① 머리 · 탭 · 프로필 · 역할 변경 요청(403에서 미리 채움 — F-1260) · 이름 · 부서 수정 요청 · 결재 위임 · 보안 E2E.
// 기대 근거(목업 = 사양): docs/ux/mockups/mypage.html 22 ~ 49 · 76 ~ 93 · 112 ~ 123 · 130 ~ 210 · 286 ~ 311줄 +
//   docs/impl/trace/behaviors/mypage.json 행 문장. 서버 = T-P4-202(iamGetMyAccount · iam*MyDelegation · org*MyRoleRequest · org*MyProfileRequest).
// - 실제 브라우저 · 실제 API. 자료는 API로만 만든다(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
// - 시험은 차례대로(위임 · 요청 상태를 앞 시험이 만들고 뒤 시험이 본다).
// - 연락처 · 표시 이름 검사 · 저장(행 004 ~ 009) · 접속 중인 세션 · 최근 로그인(행 048 ~ 050)은 T-P4-203b(F-1441)가 붙였다 — 그 시험은 p4-203b-mypage-account.spec.ts.
//   이 파일은 표시 이름 칸(BH-mypage-010 — 저장값 · 고칠 수 있음 · 저장하면 다시 열어도 유지)만 본다.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import pg from 'pg';
import { test } from '../fixtures/account-auth';
import { apiLogin, makeSystem, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 120_000 });

resetScenarioBeforeAll();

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
async function as(browser: Browser, baseURL: string, id: string, url = '/mypage'): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  track(p);
  await p.goto(url);
  await p.waitForLoadState('networkidle');
  return p;
}
test.afterAll(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
});

const toast = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text }).first();
const dlg = (p: Page, name: string) => p.getByRole('dialog', { name });
const today = () => {
  const d = new Date(Date.now() + 9 * 3600_000);
  return d.toISOString().slice(0, 10);
};
/** 감사 로그(tda — audit.view) 중 이 사람이 한 동작 이름들(최근 100건) */
async function auditActsBy(baseURL: string, actorId: string): Promise<string[]> {
  const r = await (await api(baseURL, 'tda')).get('/api/v1/audit/events?limit=100');
  expect(r.status(), await r.text()).toBe(200);
  const j = (await r.json()) as { items: Array<{ act: string; actor: { id: string | null } }> };
  return j.items.filter((x) => x.actor.id === actorId).map((x) => x.act);
}
/** 받은 알림 제목 · 이동 주소 */
async function noticesOf(baseURL: string, id: string): Promise<Array<{ title: string; href: string }>> {
  const r = await (await api(baseURL, id)).get('/api/v1/notifications');
  expect(r.status(), await r.text()).toBe(200);
  return ((await r.json()) as { items: Array<{ title: string; href: string }> }).items.map((x) => ({ title: x.title, href: x.href }));
}
/** 계정 인증 방식 칸만 바꾼다(UPDATE — insert 없음, p4-304 login-sso와 같은 방식: 계정 인증 방식은 API로 바꾸는 길이 없다) */
async function setAuth(id: string, auth: 'local' | 'sso'): Promise<void> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    await c.query('UPDATE iam.users SET auth = $2 WHERE id = $1', [id, auth]);
  } finally {
    await c.end();
  }
}
const plus = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);

test('[BH-mypage-001][BH-mypage-002][BH-mypage-065][MS-mypage-1] 머리(아바타 · 이름 · 역할 배지) · 탭 목업 순서 · #해시로 바로 열기 · 모르는 해시는 프로필', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmulti');
  await expect(p.locator('#av')).toHaveText('시');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('시험 겸임(모델러+DA)');
  await expect(p.locator('#rb .badge')).toHaveText(['모델러', 'DA']);
  const tabs = p.getByRole('tab');
  // 목업 mypage.html 26 ~ 34줄 — 탭 7개(T-P4-204가 내 작업 · 환경을 더함). 보안 = 6번째(nth 5)
  await expect(tabs).toHaveText(['프로필', '내 신청', '내 작업', /^복구 사본/, '알림 설정', '보안', '환경']);
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  await tabs.nth(5).click();
  await expect(p.getByLabel('지금 비밀번호')).toBeVisible();
  await p.goto('/mypage#recovery');
  await expect(p.getByRole('tab', { name: /^복구 사본/ })).toHaveAttribute('aria-selected', 'true');
  await expect(p.getByText('이 브라우저에만 있습니다. 다른 PC · 브라우저에서는 보이지 않습니다. 30일 또는 그 버전이 확정될 때까지 보관합니다.')).toBeVisible();
  await p.goto('/mypage#nowhere');
  await expect(p.getByRole('tab', { name: '프로필' })).toHaveAttribute('aria-selected', 'true');
});

test('[BH-mypage-003][BH-mypage-010][BH-mypage-011][BH-mypage-012][BH-mypage-014] 외주 — 기본 정보 읽기 전용 · 계정 줄(사업 · 기한 · 조회 범위) · 권한표 · 연락처 흐리게 + 이유', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod');
  for (const l of ['회사명', '부서명', '이름', 'ID']) await expect(p.getByLabel(l, { exact: true })).toHaveAttribute('readonly', '');
  await expect(p.getByLabel('이름', { exact: true })).toHaveValue('시험 모델러(외주)');
  await expect(p.getByLabel('ID', { exact: true })).toHaveValue('tmod');
  await expect(p.getByText('회사 · 부서 · 이름은 관리자가 바꿉니다.')).toBeVisible();
  await expect(p.getByText('틀렸으면 관리자에게 수정을 요청하세요.')).toBeVisible();
  // 010 — 표시 이름 = 저장값(없으면 계정 이름) · 고칠 수 있음(T-P4-203b — 흐리게 + 이유 없앰)
  const disp = p.getByLabel('표시 이름', { exact: true });
  await expect(disp).toHaveValue('시험 모델러(외주)');
  await expect(disp).toBeEditable();
  await expect(disp).not.toHaveAttribute('readonly', /.*/);
  await expect(disp).not.toHaveAttribute('aria-disabled', /.*/);
  // 저장하면 다시 열어도 그 값(서버 iamSetMyProfile) — 끝에 계정 이름으로 되돌린다
  await disp.fill('외주 모델러');
  await p.locator('#sb-save').click();
  await expect(toast(p, '저장했습니다 — 표시 이름 ‘외주 모델러’ · 연락처')).toBeVisible();
  await p.reload();
  await expect(p.getByLabel('표시 이름', { exact: true })).toHaveValue('외주 모델러');
  await p.getByLabel('표시 이름', { exact: true }).fill('시험 모델러(외주)');
  await p.locator('#sb-save').click();
  await expect(toast(p, '저장했습니다 — 표시 이름 ‘시험 모델러(외주)’ · 연락처')).toBeVisible();
  await expect(p.getByText('결재 문서 · 공동 편집 커서에 보이는 이름입니다.')).toBeVisible();
  // 011
  await expect(p.locator('#p-roles')).toHaveText('모델러');
  await expect(p.locator('#p-sys')).toHaveText('담당 시스템: ERP');
  await expect(p.getByText('자기 역할은 스스로 바꿀 수 없습니다.')).toBeVisible();
  // 012
  await expect(p.locator('#p-acct')).toContainText('외주 · 사업 통합ERP 고도화 2단계 · 사용 기한');
  await expect(p.locator('#p-acct .badge.b-warning')).toHaveCount(0); // 기한 60일 — 30일 넘음
  await expect(p.locator('#p-scope')).toHaveText('조회 범위: 담당 시스템만 — 외주 기본');
  // 014
  const btn = p.getByRole('button', { name: '권한표 보기' });
  await btn.click();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(p.locator('#p-perms thead th')).toHaveText(['할 수 있는 일', '모델러', 'DA', '기관 담당자', 'Admin', '감리', '나']);
  await expect(p.getByText('설정 › 권한표와 같은 데이터입니다.', { exact: false })).toBeVisible();
  await btn.click();
  await expect(p.locator('#p-perms')).toBeHidden();
});

test('[BH-mypage-015][BH-mypage-016][BH-mypage-017][BH-mypage-019] 역할 변경 요청 창 — 안내 · 선택지 · 사유 없으면 흐리게 · [취소] · Esc', async ({ browser, baseURL }) => {
  await makeSystem(baseURL!, 'HRM', '인사시스템'); // 담당 아닌 사용 중 시스템(시드는 ERP 하나)
  const p = await as(browser, baseURL!, 'tmodin');
  const open = p.getByRole('button', { name: '역할 변경 요청' });
  await expect(open).toBeEnabled();
  await open.click();
  const d = dlg(p, '역할 변경 요청');
  await expect(d).toContainText('관리자(이데이터)에게 요청합니다. 자기 역할은 스스로 바꿀 수 없습니다.');
  const opts = await d.getByLabel('요청 역할').locator('option').allTextContents();
  expect(opts.slice(0, 3)).toEqual(['기관 담당자 추가', 'DA 추가', 'Admin 추가']);
  expect(opts).toContain('담당 시스템 추가 — 인사시스템');
  expect(opts.at(-1)).toBe('역할 해제');
  const go = d.getByRole('button', { name: '요청' });
  await expect(go).toBeDisabled();
  await expect(d.getByRole('status')).toHaveText('사유를 입력해야 합니다');
  await d.getByLabel('사유 *').fill('   ');
  await expect(go).toBeDisabled();
  await d.getByRole('button', { name: '취소' }).click();
  await expect(d).toBeHidden();
  await open.click();
  await p.keyboard.press('Escape');
  await expect(dlg(p, '역할 변경 요청')).toBeHidden();
  await expect(p.locator('#rr-state')).toHaveText('');
});

test('[BH-mypage-018][BH-mypage-020] 역할 변경 요청 → 상태 줄 · 토스트, [요청 취소] → 상태 사라짐 · 토스트', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin');
  await p.getByRole('button', { name: '역할 변경 요청' }).click();
  const d = dlg(p, '역할 변경 요청');
  await d.getByLabel('요청 역할').selectOption({ label: 'DA 추가' });
  await d.getByLabel('사유 *').fill('사전 1단계 검토 담당');
  await d.getByRole('button', { name: '요청' }).click();
  await expect(toast(p, 'DA 추가를 관리자에게 요청했습니다 — 처리되면 알림으로 알려 드립니다')).toBeVisible();
  await expect(d).toBeHidden();
  await expect(p.locator('#rr-state')).toContainText(/요청 중 DA 추가 · \d{4}-\d\d-\d\d \d\d:\d\d · 관리자 확인 대기 요청 취소/);
  // 018 — 사용자 관리 권한이 있는 활성 사용자(tadm)에게 공지 알림 ‘역할 · 담당 변경 요청 — {이름}: {역할}’(설정 › 사용자로)
  const name = (await p.getByRole('heading', { level: 1 }).textContent())!.trim();
  expect(await noticesOf(baseURL!, 'tadm')).toContainEqual({ title: `역할 · 담당 변경 요청 — ${name}: DA 추가`, href: '/settings?user=tmodin' });
  // 다시 열어도 대기 요청이 그대로 — 새로 고침 뒤에도 서버 값
  await p.reload();
  await expect(p.locator('#rr-state')).toContainText('요청 중 DA 추가');
  await p.getByRole('link', { name: '요청 취소' }).click();
  await expect(toast(p, '역할 변경 요청을 취소했습니다')).toBeVisible();
  await expect(p.locator('#rr-state')).toHaveText('');
});

test('[BH-mypage-021][BH-error-003][F-1260] 403 화면 [역할 변경 요청] → 마이페이지 창이 열리고 Admin 추가 · ‘설정 화면 사용 필요’', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod', '/error?code=403&need=Admin&what=%EC%84%A4%EC%A0%95');
  await expect(p.getByText('403 · 권한 없음')).toBeVisible();
  await p.getByRole('link', { name: '역할 변경 요청', exact: true }).click();
  await expect(p).toHaveURL(/\/mypage\?req=Admin&what=.+#profile$/);
  const d = dlg(p, '역할 변경 요청');
  await expect(d).toBeVisible();
  await expect(d.getByLabel('요청 역할')).toHaveValue('admin');
  await expect(d.getByLabel('사유 *')).toHaveValue('설정 화면 사용 필요');
  await d.getByRole('button', { name: '취소' }).click();
  await expect(d).toBeHidden();
});

test('[BH-mypage-022] 모델 화면에서 ?req=sys&sys=<담당 아닌 시스템> → 창 · 그 시스템 선택 · ‘{시스템} 모델 편집 필요’, 이미 담당이면 열리지 않음', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmodin', '/mypage?req=sys&sys=HRM');
  const d = dlg(p, '역할 변경 요청');
  await expect(d).toBeVisible();
  await expect(d.getByLabel('요청 역할')).toHaveValue('sys:HRM');
  await expect(d.getByLabel('사유 *')).toHaveValue('인사시스템 모델 편집 필요');
  await d.getByRole('button', { name: '취소' }).click();
  await p.goto('/mypage?req=sys&sys=ERP');
  await p.waitForLoadState('networkidle');
  await expect(p.getByRole('button', { name: '역할 변경 요청' })).toBeEnabled();
  await expect(dlg(p, '역할 변경 요청')).toHaveCount(0);
});

test('[BH-error-021][BH-error-022][F-1260][TP4203-01] 범위 밖 시스템 주소 → 403에 서버가 돌려준 코드(&scope=) · 범위 문구 · [담당 시스템 추가 요청] → 마이페이지 창 미리 채움', async ({ browser, baseURL }) => {
  // tmod(외주 · 담당 ERP)가 담당 밖 HRM(015에서 만듦)을 주소로 연다 — 서버 403 FORBIDDEN_SCOPE detail.systemCode = 요청에 넣은 코드(D-123 ⑤)
  const p = await as(browser, baseURL!, 'tmod', '/system?system=HRM');
  await expect(p).toHaveURL(/\/error\?code=403&.*scope=HRM/);
  const box = p.locator('#err');
  await expect(box).toContainText('내 조회 범위 밖이라 볼 수 없습니다. 조회 범위: 내 담당 시스템(');
  await expect(box).not.toContainText('역할이 필요합니다');
  await expect(p.getByRole('link', { name: '역할 변경 요청', exact: true })).toHaveCount(0);
  const go = p.getByRole('link', { name: '담당 시스템 추가 요청' });
  await expect(go).toHaveAttribute('title', /담당 시스템에 .+ 추가를 요청합니다/);
  await go.click();
  await expect(p).toHaveURL(/\/mypage\?req=sys&sys=HRM/);
  const d = dlg(p, '역할 변경 요청');
  await expect(d).toBeVisible();
  await expect(d.getByLabel('요청 역할')).toHaveValue('sys:HRM');
  await expect(d.getByLabel('사유 *')).toHaveValue(/HRM|인사시스템/);
  await d.getByRole('button', { name: '취소' }).click();
  // 없는 시스템도 같은 모양(존재 숨김) — 코드만 되돌아오고 이름 · 존재 여부는 새로 알리지 않는다
  await p.goto('/system?system=NOSUCH');
  await expect(p).toHaveURL(/\/error\?code=403&.*scope=NOSUCH/);
});

test('[BH-mypage-074][BH-mypage-075][BH-mypage-076] 이름 · 부서 수정 요청 — 창 안 오류 · 요청 → 상태 줄 · 버튼 흐리게 → [요청 취소]', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod');
  await expect(p.locator('#pr-state')).toHaveText('이름 · 부서는 관리자(Admin)가 승인해야 바뀝니다.');
  const open = p.getByRole('button', { name: '이름 · 부서 수정 요청' });
  await expect(open).toBeEnabled();
  await open.click();
  const d = dlg(p, '이름 · 부서 수정 요청');
  await expect(d.getByLabel('이름 *')).toHaveValue('시험 모델러(외주)');
  const org = await d.getByLabel('부서명 *').inputValue();
  await d.getByRole('button', { name: '요청' }).click();
  await expect(p.locator('#pr-err')).toHaveText('바뀐 내용이 없습니다 — 이름이나 부서명을 고치세요');
  await d.getByLabel('이름 *').fill('');
  await d.getByRole('button', { name: '요청' }).click();
  await expect(p.locator('#pr-err')).toHaveText('이름을 입력하세요');
  await d.getByLabel('이름 *').fill('시험 모델러 개명');
  await d.getByRole('button', { name: '요청' }).click();
  await expect(p.locator('#pr-err')).toHaveText('사유를 입력하세요');
  await d.getByLabel('사유 *').fill('개명(가족관계 등록부 정정)');
  await d.getByRole('button', { name: '요청' }).click();
  await expect(toast(p, '관리자에게 이름 · 부서 수정을 요청했습니다 — 처리되면 알림으로 알려 드립니다')).toBeVisible();
  await expect(d).toBeHidden();
  await expect(p.locator('#pr-state')).toContainText('요청 중');
  await expect(p.locator('#pr-state')).toContainText('시험 모델러 개명');
  await expect(p.locator('#pr-state')).toContainText('관리자 확인 대기');
  await expect(open).toBeDisabled();
  await expect(open).toHaveAttribute('title', /처리 중인 요청이 있습니다/);
  expect(org).not.toBeNull();
  // 075 — 감사 ‘이름 · 부서 수정 요청’(목업 mypage.html 204줄) · 다른 Admin(tadm)에게 알림 ‘이름 · 부서 수정 요청 — {이름}: {바뀌는 것}’
  expect(await auditActsBy(baseURL!, 'tmod')).toContain('이름 · 부서 수정 요청');
  const pn = (await noticesOf(baseURL!, 'tadm')).filter((n) => n.title.startsWith('이름 · 부서 수정 요청 — 시험 모델러(외주): '));
  expect(pn, '다른 Admin 알림').toHaveLength(1);
  expect(pn[0]!.title).toContain('시험 모델러 개명');
  expect(pn[0]!.href).toBe('/settings?user=tmod');
  await p.locator('#pr-state').getByRole('link', { name: '요청 취소' }).click();
  await expect(toast(p, '이름 · 부서 수정 요청을 취소했습니다')).toBeVisible();
  await expect(p.locator('#pr-state')).toHaveText('이름 · 부서는 관리자(Admin)가 승인해야 바뀝니다.');
  await expect(open).toBeEnabled();
  // 076 — 감사 ‘이름 · 부서 수정 요청 취소’
  expect(await auditActsBy(baseURL!, 'tmod')).toContain('이름 · 부서 수정 요청 취소');
});

for (const who of ['tmodin', 'tadm', 'taud', 'tview']) {
  test(`[BH-mypage-023] DA · 기관 담당자가 아니면(${who}) ‘결재 위임’ 행이 없다`, async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL!, who);
    await expect(p.locator('#p-scope')).toBeVisible();
    await expect(p.getByText('결재 위임', { exact: true })).toHaveCount(0);
    await expect(p.getByRole('button', { name: '위임 저장' })).toHaveCount(0);
  });
}

test('[BH-mypage-024][BH-mypage-026][BH-mypage-029][BH-mypage-030] 기관 담당자 — 대리인 · 기본 시작일 · 검사 · 위임 저장 → 위임 중 · 위임 종료', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'town');
  const to = p.getByLabel('대리인');
  await expect(to.locator('option')).toContainText(['시험 기관 담당자2 · 기관 담당자']);
  await expect(p.getByLabel('시작일')).toHaveValue(today());
  await expect(p.getByLabel('종료일')).toHaveValue('');
  await expect(p.getByRole('button', { name: '위임 저장' })).toHaveClass(/primary/);
  await expect(p.locator('#dg-row')).toContainText('바로 적용');
  await expect(p.locator('#dg-row')).toContainText('대리인은 나와 같은 결재 역할(DA · 기관 담당자)을 가진 내부 사용자만 고를 수 있습니다.');
  // 026
  await p.getByRole('button', { name: '위임 저장' }).click();
  await expect(toast(p, '대리인 · 시작일 · 종료일(시작일 뒤)을 고르세요')).toBeVisible();
  // 029
  await to.selectOption('town2');
  await p.getByLabel('종료일').fill(plus(5));
  await p.getByRole('button', { name: '위임 저장' }).click();
  await expect(toast(p, `시험 기관 담당자2님에게 ${today()} ~ ${plus(5)} 결재를 위임했습니다 · 이력에 ‘대리’로 남습니다`)).toBeVisible();
  await expect(p.locator('#dg-state')).toHaveText(`위임 중 시험 기관 담당자2 · ${today()} ~ ${plus(5)} 위임 종료`);
  await p.reload();
  await expect(p.locator('#dg-state')).toContainText('위임 중 시험 기관 담당자2');
  // 029 — 감사 ‘결재 위임’ · 대리인(town2)에게 공지 알림 ‘결재 위임 — {이름}’
  const name = (await p.getByRole('heading', { level: 1 }).textContent())!.trim();
  expect(await auditActsBy(baseURL!, 'town')).toContain('결재 위임');
  expect((await noticesOf(baseURL!, 'town2')).map((n) => n.title)).toContain(`결재 위임 — ${name}`);
  // 030
  await p.getByRole('button', { name: '위임 종료' }).click();
  await expect(toast(p, '위임을 끝냈습니다')).toBeVisible();
  await expect(p.locator('#dg-state')).toHaveCount(0);
  // 030 — 감사 ‘결재 위임 끝’
  expect(await auditActsBy(baseURL!, 'town')).toContain('결재 위임 끝');
});

test('[BH-mypage-029] 시작일이 뒤면 ‘예약’', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'town');
  await p.getByLabel('대리인').selectOption('town2');
  await p.getByLabel('시작일').fill(plus(3));
  await p.getByLabel('종료일').fill(plus(6));
  await p.getByRole('button', { name: '위임 저장' }).click();
  await expect(p.locator('#dg-state')).toHaveText(`예약 시험 기관 담당자2 · ${plus(3)} ~ ${plus(6)} 위임 종료`);
  await p.getByRole('button', { name: '위임 종료' }).click();
  await expect(p.locator('#dg-state')).toHaveCount(0);
});

test('[BH-mypage-028] 고른 사람이 지금 나에게 위임 중 → ‘서로 위임할 수 없습니다’', async ({ browser, baseURL }) => {
  const b = await api(baseURL!, 'town2');
  const r = await b.put('/api/v1/me/delegation', { data: { to: 'town', from: today(), until: plus(4) } });
  expect(r.status(), await r.text()).toBe(200);
  const p = await as(browser, baseURL!, 'town');
  await p.getByLabel('대리인').selectOption('town2');
  await p.getByLabel('종료일').fill(plus(2));
  await p.getByRole('button', { name: '위임 저장' }).click();
  await expect(toast(p, '그 사람이 이미 나에게 위임 중입니다 — 서로 위임할 수 없습니다')).toBeVisible();
  await expect(p.locator('#dg-state')).toHaveCount(0);
  const cur = (await (await b.get('/api/v1/me/delegation')).json()) as { current: { id: string; rev: number } };
  const e = await b.post(`/api/v1/me/delegation/end?delegationId=${cur.current.id}`, { headers: { 'If-Match': String(cur.current.rev) } });
  expect(e.status(), await e.text()).toBe(200);
});

test('[BH-mypage-027][BH-mypage-025] 저장 때 고른 사람이 후보가 아님 → 오류 · 목록 다시 → 후보가 없으면 경고', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'town');
  await p.getByLabel('대리인').selectOption('town2');
  await p.getByLabel('종료일').fill(plus(2));
  // 화면을 연 뒤 town2의 기관 담당자 역할을 뺀다(줄이기 — 바로 적용)
  const adm = await api(baseURL!, 'tadm');
  const u = await adm.patch('/api/v1/users/town2', { data: { roles: ['modeler'], systems: ['ERP'] } });
  expect(u.status(), await u.text()).toBe(200);
  await p.getByRole('button', { name: '위임 저장' }).click();
  await expect(toast(p, '그 사람은 지금 대리인이 될 수 없습니다(역할 · 상태가 바뀜)')).toBeVisible();
  await expect(p.locator('#dg-row')).toContainText('같은 결재 역할을 가진 다른 사용자가 없습니다 — Admin에게 역할 부여를 요청하세요.');
  await expect(p.getByLabel('대리인').locator('option')).toHaveCount(0);
});

test('[BH-mypage-013] 역할 확인 대기 — 높은 역할 부여(기관 담당자 확인 대기)가 있으면 ‘역할 확인 대기’ 배지 + 대기 내용', async ({ browser, baseURL }) => {
  // tadm이 tview에게 DA를 더한다 → 높은 역할이라 기관 담당자 확인 대기(role_grant) — API로만 만든다
  const adm = await api(baseURL!, 'tadm');
  const r = await adm.patch('/api/v1/users/tview', { headers: { 'idempotency-key': randomUUID() }, data: { roles: ['da'], systems: ['ERP'] } });
  expect(r.status(), await r.text()).toBe(200);
  const made = (await r.json()) as { adminRequest: { id: string } | null };
  expect(made.adminRequest, '높은 역할 부여는 확인 대기').not.toBeNull();
  const l = await adm.get('/api/v1/admin-requests?status=wait&limit=200');
  expect(l.status(), await l.text()).toBe(200);
  const req = ((await l.json()) as { items: Array<{ id: string; kind: string; title: string }> }).items.find((x) => x.id === made.adminRequest!.id);
  expect(req?.kind).toBe('role_grant');
  const p = await as(browser, baseURL!, 'tview');
  const scope = p.locator('#p-scope');
  await expect(scope.locator('.badge.b-warning')).toHaveText(['역할 확인 대기']);
  await expect(scope).toContainText(`역할 확인 대기 ${req!.title}`);
  // 임시 비밀번호 배지: 임시 비밀번호 세션은 변경 전용이라(로그인 화면의 변경 단계) 마이페이지가 열리지 않는다 — 단위 시험(mypage-profile)만
});

test('[BH-mypage-041] SSO 계정 — ‘사내 SSO’ 배지 + ‘비밀번호는 기관 통합 인증(…)에서 바꿉니다’, 비밀번호 변경 행 숨김', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'taud', '/mypage#security');
  await expect(p.getByLabel('지금 비밀번호')).toBeVisible(); // 자체 계정일 때는 있다(대조)
  await setAuth('taud', 'sso');
  try {
    await p.reload();
    await p.waitForLoadState('networkidle');
    await expect(p.getByRole('tab', { name: '보안' })).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#sec-auth .badge')).toHaveText('사내 SSO');
    await expect(p.locator('#sec-auth')).toContainText(/비밀번호는 기관 통합 인증\(.+\)에서 바꿉니다/);
    await expect(p.getByLabel('지금 비밀번호')).toHaveCount(0);
    await expect(p.getByLabel('새 비밀번호', { exact: true })).toHaveCount(0);
    await expect(p.getByRole('button', { name: '비밀번호 변경' })).toHaveCount(0);
  } finally {
    await setAuth('taud', 'local');
  }
});

test('[BH-mypage-044] 새 비밀번호가 규칙 위반 → ‘비밀번호 규칙: {어긴 규칙}’ · 새 비밀번호 칸 · 서버로 보내지 않음', async ({ browser, baseURL }) => {
  const p = await as(browser, baseURL!, 'tmod', '/mypage#security');
  const sent: string[] = [];
  p.on('request', (q) => {
    if (new URL(q.url()).pathname === '/api/v1/auth/password') sent.push(q.method());
  });
  await p.getByLabel('지금 비밀번호').fill(testPassword());
  await p.getByLabel('새 비밀번호', { exact: true }).fill('short');
  await p.getByLabel('새 비밀번호 확인').fill('short');
  await p.getByRole('button', { name: '비밀번호 변경' }).click();
  await expect(p.locator('#s-err')).toHaveText('비밀번호 규칙: 9자 이상 · 숫자 포함 · 특수문자(!@#$ 등) 포함');
  await expect(p.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
  await p.getByLabel('지금 비밀번호').fill(testPassword());
  await p.getByLabel('새 비밀번호', { exact: true }).fill('xTMOD!12345');
  await p.getByLabel('새 비밀번호 확인').fill('xTMOD!12345');
  await p.getByRole('button', { name: '비밀번호 변경' }).click();
  await expect(p.locator('#s-err')).toHaveText('비밀번호 규칙: ID를 포함하면 안 됨');
  expect(sent).toEqual([]);
});

test('[BH-mypage-042][BH-mypage-043][BH-mypage-045][BH-mypage-046][BH-mypage-047] 보안 — 자체 계정 인증 방식 · 비밀번호 검사 · 변경 성공', async ({ browser, baseURL }) => {
  // 047 — 다른 기기(따로 로그인한 API 세션)는 변경 뒤 끝나고, 이 화면의 세션은 유지된다
  const other = await api(baseURL!, 'tmodin');
  expect((await other.get('/api/v1/auth/me')).status()).toBe(200);
  const p = await as(browser, baseURL!, 'tmodin', '/mypage#security');
  await expect(p.locator('#sec-auth')).toContainText('ID · 비밀번호');
  await expect(p.locator('#sec-auth')).toContainText('이 시스템의 자체 계정입니다');
  await expect(p.locator('#sec-pwat')).toContainText(/마지막 변경 .+ · \d+일마다 바꿉니다/);
  const cur = p.getByLabel('지금 비밀번호');
  const n1 = p.getByLabel('새 비밀번호', { exact: true });
  const n2 = p.getByLabel('새 비밀번호 확인');
  const send = async (a: string, b: string, c: string) => {
    await cur.fill(a);
    await n1.fill(b);
    await n2.fill(c);
    await p.getByRole('button', { name: '비밀번호 변경' }).click();
  };
  const NEXT = 'Fresh!pw2y9';
  await send(testPassword(), NEXT, `${NEXT}x`);
  await expect(p.locator('#s-err')).toHaveText('새 비밀번호가 서로 다릅니다');
  await expect(n2).toBeFocused();
  await send(testPassword(), testPassword(), testPassword());
  await expect(p.locator('#s-err')).toHaveText('지금 비밀번호와 같습니다');
  await send('Wrong!pw1234', NEXT, NEXT);
  await expect(p.locator('#s-err')).toHaveText('지금 비밀번호가 맞지 않습니다');
  await expect(cur).toBeFocused();
  await send(testPassword(), NEXT, NEXT);
  await expect(toast(p, '비밀번호를 바꿨습니다 · 다른 기기의 세션은 다시 로그인해야 합니다')).toBeVisible();
  await expect(p.locator('#s-err')).toHaveText('');
  await expect(cur).toHaveValue('');
  await expect(p.locator('#sec-pwat')).toContainText(`마지막 변경 ${today()}`);
  // 047 — 다른 기기 세션 끝(401) · 이 세션 유지(같은 브라우저 문맥의 API 200 · 새로 고침해도 마이페이지)
  const o = await other.get('/api/v1/auth/me');
  expect(o.status(), await o.text()).toBe(401);
  expect(((await o.json()) as { code: string }).code).toBe('SESSION_REVOKED');
  const mine = await p.request.get('/api/v1/auth/me');
  expect(mine.status(), await mine.text()).toBe(200);
  await p.reload();
  await expect(p).toHaveURL(/\/mypage/);
  await expect(p.locator('#sec-auth')).toContainText('ID · 비밀번호');
});
