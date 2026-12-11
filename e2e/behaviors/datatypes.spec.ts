// 데이터 타입 · 축약명(SC-19, T-P3-403) — 기대 = 목업 docs/ux/mockups/datatypes.html + docs/impl/trace/behaviors/datatypes.json 문장. 사전 도메인 폼 3행 · 가져오기 양식 포함.
// - 실제 API · 실제 DB(서버 = T-P3-402). 자료는 화면 · API로만 만든다(DB 직접 insert 금지). 순서가 있다(serial): 보기 → 등록 → 요청 → 매핑 → 옮기기 → 사용 중지 → 이력.
import type { Browser, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { acct, apiLogin, expect, gotoIdle, makeSystem, ok, pageAs, requestDict, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
resetScenarioBeforeAll();

const base = () => test.info().project.use.baseURL!;
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url = '/datatypes') {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const row = (p: Page, ab: string) => p.locator(`#rows tr[data-ab="${ab}"]`);
const panel = (p: Page) => p.getByRole('complementary', { name: '타입 상세' });
const tab = (p: Page, name: string | RegExp) => p.getByRole('tablist', { name: '데이터 타입 화면' }).getByRole('tab', { name });
const dlg = (p: Page, name: string | RegExp) => p.getByRole('dialog', { name });
/** 흐린 단추의 이유(툴팁) */
const whyOf = (p: Page, id: string) => p.locator(`span:has(> ${id})`);
async function saveType(p: Page) {
  await p.locator('#t-go').click();
  await expect(p.locator('#t-imp')).toBeVisible();
  await p.getByRole('button', { name: '확인하고 저장' }).click();
}
async function auditOf(q: string): Promise<string> {
  const da = await apiLogin(base(), 'tda');
  try {
    return JSON.stringify(await ok<unknown>(await da.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}`), '감사 로그'));
  } finally {
    await da.dispose();
  }
}
async function notices(id: string): Promise<string> {
  const c = await apiLogin(base(), id);
  try {
    return JSON.stringify(await ok<unknown>(await c.get('/api/v1/notifications'), '알림'));
  } finally {
    await c.dispose();
  }
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  await makeSystem(base(), 'ERP', '통합ERP');
  await makeSystem(base(), 'RQMS', '요구사항관리');
});

test.describe('보기', () => {
  test('[SC-19][MS-datatypes-1][BH-datatypes-001][BH-datatypes-002][BH-datatypes-009] DA — 요약 · [타입 등록] · 목록', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda');
    await expect(page.locator('#sum')).toHaveText(/^타입 규칙 v\d+ · 표준 7 · 추가 \d+$/);
    await expect(page.locator('#b-add')).toBeVisible();
    await expect(page.locator('#b-req')).toHaveCount(0);
    await expect(page.locator('#lh')).toContainText('· 표준 1자 · 추가 2~3자');
    await expect(page.locator('#ex-sys')).toHaveText('통합ERP');
    await expect(row(page, 'V')).toContainText('VARCHAR2(10)');
    await expect(row(page, 'V')).toContainText('기관 공통');
  });
  test('[BH-datatypes-003][BH-datatypes-004][MS-datatypes-2] 모델러는 [타입 추가 요청]만 · 기관 담당자 · 감리 · Admin · 조회만은 단추와 요청 탭이 없다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    await expect(page.locator('#b-req')).toBeVisible();
    await expect(page.locator('#b-add')).toHaveCount(0);
    for (const id of ['town', 'taud', 'tadm', 'tview']) {
      await open(page, accountAuth, id);
      await expect(row(page, 'V'), id).toBeVisible();
      await expect(page.locator('#b-req, #b-add'), id).toHaveCount(0);
      await expect(tab(page, /타입 추가 요청/), id).toHaveCount(0);
    }
  });
  test('[BH-datatypes-005][BH-datatypes-006][BH-datatypes-007][BH-datatypes-008][BH-datatypes-010] 탭 · 검색 · 종류 · 상태', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes#log');
    await expect(page.locator('#ver')).toHaveText(/^v\d+$/);
    await tab(page, '논리 타입 · 축약명').click();
    await expect(page).toHaveURL(/#types$/);
    await page.locator('#q').fill('XMLTYPE');
    await expect(page.locator('#rows tr[data-ab]')).toHaveCount(1);
    await page.locator('#q').fill('없는타입이름');
    await expect(page.locator('#rows')).toHaveText('조건에 맞는 타입이 없습니다');
    await page.locator('#q').fill('');
    await page.locator('#f-kind').getByRole('button', { name: 'DBMS 전용' }).click();
    await expect(row(page, 'XML')).toBeVisible();
    await expect(row(page, 'V')).toHaveCount(0);
    await page.locator('#f-kind').getByRole('button', { name: '전체' }).click();
    await page.locator('#f-st').getByRole('button', { name: '사용 중지 포함' }).click();
    await expect(row(page, 'V')).toBeVisible();
  });
  test('[BH-datatypes-011][BH-datatypes-012][BH-datatypes-014][BH-datatypes-015][BH-datatypes-018][BH-datatypes-019] 상세 패널 · 흐린 단추의 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/datatypes?sel=V');
    await expect(panel(page)).toContainText('V · 문자(가변)');
    await expect(panel(page)).toContainText('VARCHAR2(n)');
    await expect(panel(page)).toContainText('코드V10');
    await expect(whyOf(page, '#d-edit')).toHaveAttribute('title', '표준 타입은 DA만 고칩니다');
    await expect(page.locator('#d-promo')).toHaveCount(0);
    await row(page, 'XML').press('Enter');
    await expect(whyOf(page, '#d-edit')).toHaveAttribute('title', '타입 등록 권한(DA)이 필요합니다');
    await expect(whyOf(page, '#d-promo')).toHaveAttribute('title', '표준으로 올리기는 DA');
    await panel(page).getByRole('button', { name: '상세 닫기' }).click();
    await expect(panel(page)).toHaveCount(0);
    await open(page, accountAuth, 'tda', '/datatypes?sel=V');
    await expect(whyOf(page, '#d-stop')).toHaveAttribute('title', /^쓰는 곳\(도메인 \d+ · 속성 \d+\)이 있어 사용 중지할 수 없습니다$/);
    await row(page, 'XML').click();
    await expect(whyOf(page, '#d-promo')).toHaveAttribute('title', 'DBMS 전용 타입은 표준으로 올릴 수 없습니다 — 모든 DBMS의 물리 타입이 필요');
    await expect(whyOf(page, '#d-move')).toHaveAttribute('title', '쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다');
  });
});

test.describe('등록 · 수정', () => {
  test('[BH-datatypes-021][BH-datatypes-023][BH-datatypes-024][BH-datatypes-025][BH-datatypes-046] 주소로 연 등록 창 · 칸 바뀜 · Esc', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?add=1&sys=ERP&phys=JSONX&where=영업');
    const d = dlg(page, '타입 등록');
    await expect(d.locator('#t-ab')).toBeFocused();
    await expect(d.locator('#t-scope')).toHaveValue('ERP');
    await expect(d.locator('#tp-Oracle')).toHaveValue('JSONX');
    await expect(d.locator('#t-desc')).toHaveValue('영업에서 사용');
    await d.locator('#t-ab').pressSequentially('z가z');
    await expect(d.locator('#t-ab')).toHaveValue('ZZ');
    await d.locator('#t-kind').selectOption('std');
    await expect(d.locator('#t-phys input')).toHaveCount(4);
    await expect(d.locator('#t-ab-h')).toHaveText('표준은 영문 대문자 1자');
    await d.locator('#t-kind').selectOption('dbms');
    await expect(d.locator('#t-dbms')).toBeVisible();
    await expect(d.locator('#t-phys input')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await expect(page.locator('#b-add')).toBeFocused();
  });
  test('[MS-datatypes-3][BH-datatypes-040][BH-datatypes-041][BH-datatypes-042][BH-datatypes-043] 등록 — 막음 → 영향 → 확인하고 저장 · 판 +1 · 감사', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda');
    const v = Number(/v(\d+)/.exec(await page.locator('#sum').innerText())![1]);
    await page.locator('#b-add').click();
    await page.locator('#t-go').click();
    await expect(toastWith(page, '저장하지 않았습니다 — 축약명을 입력하세요')).toBeVisible();
    await page.locator('#t-ab').fill('ZA');
    await page.locator('#t-n').fill('시험 문서');
    await page.locator('#tp-Oracle').fill('ZADOC');
    await page.locator('#t-why').fill('시험 등록');
    await expect(page.locator('#t-probs')).toHaveText('✓ 저장할 수 있습니다');
    await page.locator('#t-go').click();
    await expect(page.locator('#t-imp')).toContainText(`저장하면 바로 반영됩니다 — 타입 규칙 버전 v${v} → v${v + 1}`);
    await page.locator('#t-n').fill('시험 문서A');
    await expect(page.locator('#t-go')).toHaveText('저장');
    await saveType(page);
    await expect(toastWith(page, `ZA 시험 문서A 등록 (추가 · 기관 공통) — 타입 규칙 v${v + 1}`)).toBeVisible();
    await expect(panel(page)).toContainText('ZA · 시험 문서A');
    await expect(page.locator('#sum')).toContainText(`타입 규칙 v${v + 1}`);
    expect(await auditOf('ZA')).toContain('데이터 타입 — 등록');
  });
  test('[BH-datatypes-016][BH-datatypes-022][BH-datatypes-044] 수정 — 잠긴 칸 · 물리 타입을 바꾸면 기본값인 시스템 매핑도', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sel=ZA');
    await page.locator('#d-edit').click();
    await expect(dlg(page, '타입 수정 — ZA').locator('#t-n')).toBeFocused();
    await expect(page.locator('#t-kind')).toBeDisabled();
    await expect(page.locator('#t-scope')).toBeDisabled();
    await page.locator('#tp-Oracle').fill('ZADOC2');
    await page.locator('#t-why').fill('물리 타입 변경');
    await saveType(page);
    await expect(toastWith(page, /^ZA 시험 문서A 수정/)).toBeVisible();
    await tab(page, '시스템별 매핑').click();
    await expect(page.locator('#tm-ZA-0-t')).toHaveValue('ZADOC2');
  });
});

test.describe('타입 추가 요청', () => {
  test('[BH-datatypes-074][BH-datatypes-080][BH-datatypes-085][BH-datatypes-086] 모델러 — 요청 보내기 · DA에게 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/datatypes?req=1&sys=ERP&where=${encodeURIComponent('영업 · 주문.원문')}`);
    const d = dlg(page, '타입 추가 요청');
    await expect(d.locator('#r-phys')).toBeFocused();
    await expect(d.locator('#r-where')).toHaveValue('영업 · 주문.원문');
    await d.locator('#r-go').click();
    await expect(toastWith(page, '보내지 않았습니다 — 필요한 물리 타입을 입력하세요')).toBeVisible();
    for (const phys of ['zbdoc', 'zcdoc']) {
      if (phys === 'zcdoc') await page.locator('#b-req').click();
      await d.locator('#r-phys').fill(phys);
      await d.locator('#r-why').fill(`원문 보관 ${phys}`);
      await d.locator('#r-go').click();
      await expect(toastWith(page, /^TR-\d{4}-\d{4} 요청을 보냈습니다 — 등록되면 알림으로 알려 드립니다/)).toBeVisible();
      await expect(page).toHaveURL(/#reqs$/);
      await expect(page.locator('#rq-rows tr').filter({ hasText: phys })).toContainText('대기');
    }
    await expect(page.locator('#rq-lh')).toHaveText('내 요청 2건 — 처리는 DA');
    await expect(page.locator('#req-n')).toHaveCount(0);
    await expect.poll(() => notices('tda')).toContain('zbdoc');
  });
  test('[R-27] 담당 밖 DA는 요청이 보이지만 처리 단추가 흐리다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda2', '/datatypes#reqs');
    const r = page.locator('#rq-rows tr').filter({ hasText: 'zbdoc' });
    await expect(r.getByRole('button', { name: '등록하기' })).toHaveAttribute('aria-disabled', 'true');
    await expect(r.locator('span[title]').first()).toHaveAttribute('title', '담당 시스템 밖이라 할 수 없습니다');
  });
  test('[BH-datatypes-073][BH-datatypes-075][BH-datatypes-076][BH-datatypes-045] DA — [등록하기]로 등록하면 요청이 닫히고 요청자에게 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes#reqs');
    await expect(page.locator('#req-n')).toHaveText('2');
    await expect(page.locator('#rq-lh')).toHaveText('대기 2건 · 전체 2건 — [등록하기]를 누르면 요청 내용으로 채운 등록 창이 열립니다');
    const r = page.locator('#rq-rows tr').filter({ hasText: 'zbdoc' });
    await expect(r).toContainText('내 차례');
    await r.getByRole('button', { name: '등록하기' }).click();
    await expect(page.locator('#t-scope')).toHaveValue('ERP');
    await expect(page.locator('#tp-Oracle')).toHaveValue('ZBDOC');
    await expect(page.locator('#t-desc')).toHaveValue('영업 · 주문.원문에서 사용');
    await expect(page.locator('#t-why')).toHaveValue(/^TR-\d{4}-\d{4} 요청 — 원문 보관 zbdoc$/);
    await page.locator('#t-ab').fill('ZB');
    await page.locator('#t-n').fill('시험 원문');
    await saveType(page);
    await expect(toastWith(page, /^ZB 시험 원문 등록 \(추가 · 통합ERP 전용\)/)).toBeVisible();
    await expect(r).toContainText('등록 · ZB');
    await expect.poll(() => notices('tmod')).toContain('등록됨 — ZB 시험 원문');
  });
  test('[BH-datatypes-077][BH-datatypes-078][BH-datatypes-079] 거절 — 사유 필수 · 알림 · 감사', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes#reqs');
    const r = page.locator('#rq-rows tr').filter({ hasText: 'zcdoc' });
    await r.getByRole('button', { name: '거절' }).click();
    await expect(page.locator('#mj-sum')).toContainText('zcdoc — 원문 보관 zcdoc');
    await expect(page.locator('#j-why')).toBeFocused();
    await page.locator('#j-go').click();
    await expect(page.locator('#j-why')).toHaveAttribute('aria-invalid', 'true');
    await page.locator('#j-why').fill('L로 충분합니다');
    await page.locator('#j-go').click();
    await expect(toastWith(page, /를 거절했습니다 — 요청자에게 알렸습니다/)).toBeVisible();
    await expect(r).toContainText('거절');
    await expect(r).toContainText('L로 충분합니다');
    await expect.poll(() => notices('tmod')).toContain('거절');
    expect(await auditOf('zcdoc')).toContain('데이터 타입 — 요청 거절');
  });
});

test.describe('시스템별 매핑', () => {
  test('[BH-datatypes-056][BH-datatypes-058][BH-datatypes-059] ?sys= · 담당 밖은 보기만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sys=RQMS#map');
    await expect(page.locator('#sys-pick')).toHaveValue('RQMS');
    await expect(page.locator('#sys-db')).toHaveText('Oracle 19c · Oracle 기본 규칙에서 시작');
    await expect(page.locator('#tm-ro')).toContainText('보기만 할 수 있습니다 — 매핑 수정은 요구사항관리을(를) 담당 시스템으로 맡은 DA만 할 수 있습니다');
    await expect(page.locator('#tm-def')).toBeDisabled();
    await expect(page.locator('#tm-V-0-t')).toBeDisabled();
    await expect(page.locator('#tm-rows tr[data-ab="ZB"]')).toHaveCount(0);
    await page.locator('#sys-pick').selectOption('ERP');
    await expect(page.locator('#tm-ro')).toBeEmpty();
    await expect(page.locator('#tm-rows tr[data-ab="ZB"]')).toBeVisible();
  });
  test('[BH-datatypes-057][BH-datatypes-060][BH-datatypes-061][BH-datatypes-067][BH-datatypes-068][BH-datatypes-069][BH-datatypes-070][BH-datatypes-072] 고치기 · 점검 · 되돌리기 · 기본값 · 버리기 확인', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sys=ERP#map');
    await page.locator('[data-add="N"]').click();
    await expect(page.locator('#tm-N-1-t')).toBeFocused();
    await expect(page.locator('#tm-err')).toHaveText('N 숫자: 물리 타입을 입력하세요 — 고쳐야 저장됩니다');
    await expect(page.locator('#tm-save')).toBeDisabled();
    await page.locator('#tm-N-1-t').fill('BINARY_DOUBLE');
    await expect(page.locator('#tm-save')).toHaveText('저장 (1)');
    await expect(page.locator('#tm-rows tr[data-ab="N"]')).toContainText('· 저장 안 함');
    await page.locator('#sys-pick').selectOption('RQMS');
    await dlg(page, '저장하지 않은 매핑').getByRole('button', { name: '취소' }).click();
    await expect(page.locator('#sys-pick')).toHaveValue('ERP');
    await page.getByRole('link', { name: '검수 기준' }).click();
    await dlg(page, '저장하지 않은 매핑').getByRole('button', { name: '취소' }).click();
    await page.locator('#tm-rows tr[data-ab="N"]').getByRole('button', { name: '2번째 범위 빼기' }).click();
    await page.locator('#tm-T-1-hi').fill('6');
    await expect(page.locator('#tm-rows tr[data-ab="T"]')).toContainText('⚠ 6자리 넘으면 상한으로 줄임');
    await page.locator('#tm-undo').click();
    await expect(toastWith(page, '저장하기 전 매핑으로 되돌렸습니다')).toBeVisible();
    await expect(page.locator('#tm-save')).toBeDisabled();
    await page.locator('#tm-def').click();
    await expect(toastWith(page, 'Oracle 기본 규칙을 불러왔습니다 — 저장해야 반영됩니다')).toBeVisible();
  });
  test('[BH-datatypes-071] 저장 — 감사 · 예 열 갱신', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sys=ERP#map');
    await page.locator('#tm-L-0-t').fill('NCLOB');
    await page.locator('#tm-save').click();
    await expect(toastWith(page, '통합ERP 매핑 1건을 저장했습니다 — 다음 DDL 만들기 · 옮기기부터 적용됩니다')).toBeVisible();
    await tab(page, '논리 타입 · 축약명').click();
    await expect(row(page, 'L')).toContainText('NCLOB');
    expect(await auditOf('NCLOB')).toContain('L CLOB → NCLOB');
  });
});

test.describe('사전 도메인 폼', () => {
  test('[BH-dictionary-145][BH-dictionary-147] 논리 타입 목록 · 이 시스템/PostgreSQL 물리 타입', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?req=domain');
    await expect(page.locator('#dm-type option', { hasText: '시험 원문 · ZB (추가 · 통합ERP 전용)' })).toHaveCount(1);
    await expect(page.locator('#dm-type option', { hasText: '시험 문서A · ZA (추가)' })).toHaveCount(1);
    await expect(page.locator('#dm-sysn')).toHaveText('통합ERP(Oracle)');
    await page.locator('#dm-type').selectOption('V');
    await page.locator('#dm-len').fill('30');
    await expect(page.locator('#dm-phys')).toHaveText('VARCHAR2(30)');
    await expect(page.locator('#dm-pg')).toHaveText('VARCHAR(30)');
    await page.locator('#dm-type').selectOption('ZA');
    await expect(page.locator('#dm-phys')).toHaveText('ZADOC2');
    await expect(page.locator('#dm-pg')).toHaveText('—');
  });
});

test.describe('사용 중지 · 옮기기', () => {
  test('[BH-datatypes-052][BH-datatypes-053][BH-datatypes-055][BH-datatypes-020] 사용 중지 → 다시 사용', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sel=ZA');
    await page.locator('#d-stop').click();
    await expect(dlg(page, '사용 중지 — ZA')).toContainText('쓰는 곳이 없습니다. 사용 중지하면 도메인 신청 · 모델 목록에서 빠지고, 지우지는 않습니다(축약명은 다시 쓸 수 없음).');
    await expect(page.locator('#s-why')).toBeFocused();
    await page.locator('#s-go').click();
    await expect(page.locator('#s-why')).toHaveAttribute('aria-invalid', 'true');
    await page.locator('#s-why').fill('잠시 중지');
    await page.locator('#s-go').click();
    await expect(toastWith(page, 'ZA 사용 중지했습니다')).toBeVisible();
    await page.locator('#d-reuse').click();
    await page.locator('#s-why').fill('다시 사용');
    await page.locator('#s-go').click();
    await expect(toastWith(page, 'ZA 다시 사용합니다')).toBeVisible();
  });
  test('[BH-datatypes-054] 창을 연 사이 쓰는 곳이 생기면 사용 중지하지 않는다', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tda', '/datatypes?sel=ZA');
    await page.locator('#d-stop').click();
    await page.locator('#s-why').fill('중지');
    await requestDict(base(), '403 도메인', [{ key: 'd', kind: 'domain', op: 'add', name: '코드ZA', abbr: '', after: { dataType: 'ZA' } }]);
    await page.locator('#s-go').click();
    await expect(toastWith(page, '그사이 쓰는 곳이 생겨 사용 중지하지 않았습니다')).toBeVisible();
    await expect(dlg(page, '사용 중지 — ZA')).toHaveCount(0);
    await expect(panel(page)).toContainText('코드ZA');
  });
  test('[BH-datatypes-013][BH-datatypes-047][BH-datatypes-048][BH-datatypes-050][BH-datatypes-051] 옮기기 — 도메인 이름이 함께 바뀌고 옛 타입은 사용 중지', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sel=ZA');
    await page.locator('#d-move').click();
    await expect(dlg(page, '새 축약명으로 옮기기 — ZA').locator('#m-ab')).toBeFocused();
    await page.locator('#m-go').click();
    await expect(toastWith(page, '진행하지 않았습니다 — 축약명을 입력하세요')).toBeVisible();
    await page.locator('#m-ab').fill('zd');
    await page.locator('#m-why').fill('이름 정리');
    await expect(page.locator('#m-ab')).toHaveValue('ZD');
    await expect(page.locator('#m-ren')).toHaveText('코드ZA→코드ZD');
    await page.locator('#m-go').click();
    await expect(toastWith(page, /^ZA → ZD 옮겼습니다 — 도메인 1개 · 용어 0개 · 속성 0개를 함께 바꿨고, ZA는 사용 중지했습니다/)).toBeVisible();
    await expect(panel(page)).toContainText('코드ZD');
    // 감사 2건 — 이름 변경 쪽 대상은 ‘도메인 n개’라 축약명이 아니라 사유로 찾는다
    const log = await auditOf('이름 정리');
    expect(log).toContain('데이터 타입 — 새 축약명으로 옮기기');
    expect(log).toContain('사전 — 도메인 이름 변경(축약명 옮김)');
    await gotoIdle(page, '/datatypes?sel=ZA');
    await expect(panel(page)).toContainText('새 축약명 ZD(으)로 옮겼습니다 — 이 축약명은 다시 쓰지 않습니다.');
    await expect(whyOf(page, '#d-reuse')).toHaveAttribute('title', '옮긴 축약명은 다시 쓰지 않습니다');
  });
  test('[BH-datatypes-017] 표준으로 올리기 창 — 1자 · 시스템 전용은 기관 공통이 된다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/datatypes?sel=ZB');
    await expect(whyOf(page, '#d-move')).toHaveAttribute('title', '쓰는 곳이 없어 [수정]에서 바로 바꿀 수 있습니다');
    await page.locator('#d-promo').click();
    await expect(dlg(page, '표준으로 올리기 — ZB')).toContainText('시스템 전용이었다면 기관 공통이 됩니다.');
    await page.locator('#m-ab').fill('Z');
    await page.locator('#m-why').fill('표준화');
    await page.locator('#m-go').click();
    await expect(toastWith(page, /^ZB → Z 표준으로 올렸습니다/)).toBeVisible();
    await expect(panel(page)).toContainText('기관 공통');
  });
});

test.describe('변경 이력 · 양식', () => {
  test('[BH-datatypes-087] 변경 이력 — 판 · 목록(축약명 옮김으로 바뀐 도메인 포함)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/datatypes#log');
    await expect(page.locator('#ver')).toHaveText(/^v\d+$/);
    await expect(page.locator('#log')).toContainText('등록 · ZA · 시험 문서A');
    await expect(page.locator('#log')).toContainText('도메인 이름 변경(축약명 옮김)');
  });
  test('[BH-import-excel-005] 가져오기 양식 — 파일 이름 · 감사', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/import-excel?system=ERP');
    await expect(page.locator('#xi-tpl-note')).toHaveText('예시 타입: Oracle 19c 매핑(VARCHAR2 · NUMBER · DATE)');
    const down = page.waitForEvent('download');
    await page.getByRole('button', { name: '양식 내려받기 (.xlsx)' }).click();
    expect((await down).suggestedFilename()).toBe('테이블설계_양식_ERP.xlsx');
    await expect(toastWith(page, '양식을 내려받았습니다 — ‘테이블 설계’ 시트에 한 행씩 쓰세요')).toBeVisible();
    await expect.poll(() => auditOf('테이블설계_양식_ERP')).toContain('테이블설계_양식_ERP.xlsx');
  });
});

// 403이 실제 서버로 확인하지 못한 것(T-P3-405) — 다른 사람이 먼저 바꿔 생기는 409와 서버의 400. 화면은 요청을 보낸 뒤에만 알 수 있게 두 계정 창을 먼저 열어 둔다
test.describe('두 계정이 함께 — 400 · 409', () => {
  const STALE = '그사이 다른 사람이 먼저 바꿨습니다 — 입력한 값은 그대로 두었습니다. 지금 값을 확인하고 다시 하세요';
  /** 등록 창을 열고 칸을 채운다 */
  async function fillAdd(p: Page, ab: string, name: string) {
    await gotoIdle(p, '/datatypes');
    await p.locator('#b-add').click();
    await p.locator('#t-ab').fill(ab);
    await p.locator('#t-n').fill(name);
    await p.locator('#tp-Oracle').fill(`X${ab}DOC`);
    await p.locator('#t-why').fill('함께 등록');
  }
  /** 첫 [저장] — 영향만 보고 멈춘다 */
  async function arm(p: Page) {
    await p.locator('#t-go').click();
    await expect(p.locator('#t-imp')).toBeVisible();
  }
  /** [확인하고 저장] → 응답 상태 · code */
  async function confirm(p: Page, method: 'POST' | 'PUT', path: string): Promise<{ status: number; code?: string }> {
    const [r] = await Promise.all([
      p.waitForResponse((x) => x.request().method() === method && new URL(x.url()).pathname === path),
      p.getByRole('button', { name: '확인하고 저장' }).click(),
    ]);
    return r.ok() ? { status: r.status() } : { status: r.status(), code: ((await r.json()) as { code: string }).code };
  }
  /** 두 사람 창(tda · 다른 계정)을 열어 주고 끝나면 닫는다 */
  async function twoDas(browser: Browser, other: string, fn: (a: Page, b: Page) => Promise<void>) {
    const [a, b] = [await pageAs(browser, base(), 'tda'), await pageAs(browser, base(), other)];
    try {
      await fn(a, b);
    } finally {
      await a.context().close();
      await b.context().close();
    }
  }

  test('[SC-19] 400 — 서버가 막으면 ‘저장하지 않았습니다 — <이유>’ · 창과 입력이 남고 고쳐 저장된다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda');
    await fillAdd(page, 'ZE', '막힌 문서');
    await arm(page);
    // 화면 검사를 지난 요청을 길에서 바꿔 서버 검사(1자는 표준 전용)를 실제로 걸리게 한다 — 응답은 실제 서버 것
    await page.route('**/api/v1/types', (r) => (r.request().method() === 'POST' ? r.continue({ postData: JSON.stringify({ ...(r.request().postDataJSON() as object), ab: 'Q' }) }) : r.continue()));
    expect(await confirm(page, 'POST', '/api/v1/types')).toEqual({ status: 400, code: 'VALIDATION_FORMAT' });
    await expect(toastWith(page, '저장하지 않았습니다 — 추가 · DBMS 전용 축약명은 영문 대문자 2~3자입니다(1자는 표준 전용)')).toBeVisible();
    await expect(page.locator('#t-ab')).toHaveValue('ZE');
    await expect(page.locator('#t-n')).toHaveValue('막힌 문서');
    await page.unroute('**/api/v1/types');
    expect(await confirm(page, 'POST', '/api/v1/types')).toEqual({ status: 201 });
    await expect(panel(page)).toContainText('ZE · 막힌 문서');
  });

  test('[SC-19] 409 겹침 — 다른 사람이 먼저 같은 축약명 · 같은 이름을 등록하면 이유를 알리고 입력이 남는다', async ({ browser }) => {
    test.setTimeout(120_000);
    await twoDas(browser, 'tda2', async (a, b) => {
      await fillAdd(a, 'ZF', '내 문서');
      await arm(a);
      await fillAdd(b, 'ZF', '남의 문서');
      await arm(b);
      expect(await confirm(b, 'POST', '/api/v1/types')).toEqual({ status: 201 });
      expect(await confirm(a, 'POST', '/api/v1/types')).toEqual({ status: 409, code: 'CONFLICT_DUPLICATE' });
      await expect(toastWith(a, '‘ZF’는 이미 있습니다 — 남의 문서')).toBeVisible();
      await expect(a.locator('#t-ab')).toHaveValue('ZF');
      await expect(a.locator('#t-n')).toHaveValue('내 문서');
      await expect(a.locator('#t-probs')).toContainText('‘ZF’는 이미 있습니다 — 남의 문서');

      await fillAdd(a, 'ZG', '겹친 이름');
      await arm(a);
      await fillAdd(b, 'ZH', '겹친 이름');
      await arm(b);
      expect(await confirm(b, 'POST', '/api/v1/types')).toEqual({ status: 201 });
      expect(await confirm(a, 'POST', '/api/v1/types')).toEqual({ status: 409, code: 'CONFLICT_DUPLICATE' });
      await expect(toastWith(a, '같은 이름의 타입이 있습니다')).toBeVisible();
      await expect(a.locator('#t-ab')).toHaveValue('ZG');
      // 이름만 고치면 같은 창에서 저장된다
      await a.locator('#t-n').fill('안 겹친 이름');
      await arm(a);
      expect(await confirm(a, 'POST', '/api/v1/types')).toEqual({ status: 201 });
    });
  });

  test('[SC-19] 409 rev — 다른 사람이 먼저 고치면 안내 · 지금 값 · 입력 남음 → 다시 확인하고 저장', async ({ browser }) => {
    test.setTimeout(120_000);
    await twoDas(browser, 'tda2', async (a, b) => {
      for (const [p, name] of [[a, '내가 고침'], [b, '남이 고침']] as const) {
        await gotoIdle(p, '/datatypes?sel=ZE');
        await p.locator('#d-edit').click();
        await p.locator('#t-n').fill(name);
        await p.locator('#t-why').fill('함께 고침');
        await arm(p);
      }
      expect(await confirm(b, 'PUT', '/api/v1/types/ZE')).toEqual({ status: 200 });
      expect(await confirm(a, 'PUT', '/api/v1/types/ZE')).toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION' });
      await expect(toastWith(a, STALE)).toBeVisible();
      await expect(a.locator('#t-stale')).toContainText('지금 저장된 값: 남이 고침');
      await expect(a.locator('#t-n')).toHaveValue('내가 고침');
      await expect(a.locator('#t-go')).toHaveText('저장');
      await arm(a);
      expect(await confirm(a, 'PUT', '/api/v1/types/ZE')).toEqual({ status: 200 });
      await expect(panel(a)).toContainText('ZE · 내가 고침');
      await gotoIdle(b, '/datatypes?sel=ZE');
      await expect(panel(b)).toContainText('ZE · 내가 고침');
    });
  });

  test('[SC-19] 409 요청 — 다른 담당자가 먼저 거절한 요청은 등록되지 않는다(rev 안내 → 이미 끝난 요청)', async ({ browser }) => {
    test.setTimeout(120_000);
    const mod = await apiLogin(base(), 'tmod');
    await ok(await mod.post('/api/v1/type-requests', { headers: { 'idempotency-key': 'e2e-405-zidoc' }, data: { system: 'ERP', phys: 'ZIDOC', where: '', why: '두 담당자 시험' } }), '타입 요청');
    await mod.dispose();
    // tmulti = 통합ERP를 함께 맡은 DA
    await twoDas(browser, 'tmulti', async (a, b) => {
      const req = (p: Page) => p.locator('#rq-rows tr').filter({ hasText: 'ZIDOC' });
      await gotoIdle(a, '/datatypes#reqs');
      await req(a).getByRole('button', { name: '등록하기' }).click();
      await a.locator('#t-ab').fill('ZI');
      await a.locator('#t-n').fill('늦은 등록');
      await arm(a);
      await gotoIdle(b, '/datatypes#reqs');
      await req(b).getByRole('button', { name: '거절' }).click();
      await b.locator('#j-why').fill('먼저 거절');
      await b.locator('#j-go').click();
      await expect(toastWith(b, /를 거절했습니다/)).toBeVisible();
      expect(await confirm(a, 'POST', '/api/v1/types')).toEqual({ status: 409, code: 'CONFLICT_STALE_REVISION' });
      await expect(toastWith(a, STALE)).toBeVisible();
      await expect(a.locator('#t-ab')).toHaveValue('ZI');
      await arm(a);
      expect(await confirm(a, 'POST', '/api/v1/types')).toEqual({ status: 409, code: 'CONFLICT_STATE' });
      await expect(toastWith(a, '처리하지 않았습니다. 이미 끝난 요청입니다. 목록을 새로고침하세요')).toBeVisible();
      await dlg(a, '타입 등록').getByRole('button', { name: '취소' }).click();
      await expect(req(a)).toContainText('먼저 거절');
      await tab(a, '논리 타입 · 축약명').click();
      await expect(row(a, 'ZI')).toHaveCount(0);
    });
  });
});
