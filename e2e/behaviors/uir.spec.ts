// 공통 UI 규칙 E2E(T-P1-23) — UIR-01 · 03 · 06 · 07 · 08 · 09 · RP-R04 를 P1 화면(로그인 · 오류 · 마이페이지 · 설정 › 사용자 · 감사 로그)에서 확인
// 규칙: docs/spec/da-feature-spec/20-priority.md §2.2(UIR-01 ~ 09) · RP-R04(비활성 기능은 사유와 해결 동작)
// 기대 문구는 목업에서: login.html · error.html · mypage.html(프로필 aside) · settings.html(648줄 자기 계정 배너 · 사용자 찾기 · 사용 중지 확인) · audit.html(필터 · 0건)
// P1에 그 규칙을 쓰는 화면이 없는 UIR-02 · 04 · 05 · DG-R05 는 시험을 만들지 않는다(완료 보고 ‘배정 재검토’).
// DB를 바꾸지 않는다 — 사용 중지 확인은 [취소]로 닫고, 저장하지 않은 입력은 버린다.
import { expect, type Locator, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

const acct = (id: string) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};

async function signIn(page: Page, login: (a: ReturnType<typeof acct>) => Promise<unknown>, id: string) {
  await login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await expect(page.getByRole('banner')).toBeVisible();
}

// 개발자용 원시 오류 표지 — 상태 코드 이름 · 예외 이름 · JSON · 스택 · undefined/null 이 사용자 글에 나오면 안 된다
const RAW = /Internal Server Error|Unauthorized|Bad Request|TypeError|ReferenceError|Exception|\bstack\b|undefined|\bnull\b|[{}]|"code"\s*:|at \w+ \(|ECONN|fetch failed/i;

test.describe('UIR-06 원시 오류 금지 — 원인 · 조치 문장', () => {
  test('[UIR-06] 로그인 실패: ‘ID 또는 비밀번호가 맞지 않습니다’ + 계속 틀리면 잠김 · 관리자 초기화 안내, 원시 오류 없음', async ({ page }) => {
    await page.goto('/login');
    // 없는 ID — 시드 계정의 실패 횟수(시드 지문)를 바꾸지 않는다. 있는 ID와 같은 문구여야 한다(계정 존재 노출 금지)
    await page.getByLabel('ID', { exact: true }).fill('nouser-t-p1-23');
    await page.getByLabel('비밀번호', { exact: true }).fill('not-the-password-1');
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login'),
      page.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    expect(res.status()).toBe(401);
    const alert = page.getByRole('alert').filter({ hasText: 'ID 또는 비밀번호가 맞지 않습니다' });
    await expect(alert).toBeVisible();
    // 원인(맞지 않음) + 조치(계속 틀리면 잠김 → 관리자에게 초기화 요청)
    await expect(page.getByText(/관리자에게 초기화를 요청하세요/)).toBeVisible();
    expect(await page.locator('main, #root').first().innerText()).not.toMatch(RAW);
    expect(await page.locator('#root').innerText()).not.toMatch(/\b401\b/);
  });

  test('[UIR-06] 없는 주소: 404 안내 — 원인(삭제 · 이동) + 조치(검색 · 홈 · 이전 화면) 버튼, 원시 오류 없음', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tda');
    await page.goto('/no-such-screen-t-p1-23');
    await expect(page.getByRole('heading', { name: '찾는 화면이나 문서가 없습니다' })).toBeVisible();
    await expect(page.getByText(/삭제됐거나 다른 곳으로 옮겨졌을 수 있습니다/)).toBeVisible();
    await expect(page.getByRole('link', { name: '홈으로' })).toBeVisible();
    await expect(page.getByRole('button', { name: '검색으로 찾기' }).or(page.getByRole('link', { name: '검색으로 찾기' }))).toBeVisible();
    expect(await page.getByRole('main').innerText()).not.toMatch(RAW);
  });

  test('[UIR-06] 서버 오류(감사 로그 목록 500 · 개발자용 본문): 화면에는 원인 · 조치 문장만, 서버 원문은 보이지 않음', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    const leak = 'TypeError: Cannot read properties of undefined (reading rows) at AuditService.list';
    await page.route('**/api/v1/audit/events**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ statusCode: 500, error: 'Internal Server Error', message: leak, stack: leak }) }),
    );
    // 목록 요청이 실제로 500을 받았는지 확인
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname.startsWith('/api/v1/audit/events')),
      page.goto('/audit'),
    ]);
    expect(res.status()).toBe(500);
    await expect(page.getByRole('heading', { name: '감사 로그' })).toBeVisible();
    const main = page.getByRole('main');
    // 결과 · 원인 · 조치를 각각(messages error.server.internal — 목업 error.html 40줄 문장 구조)
    const fail = main.getByRole('row').filter({ hasText: '불러오지 못했습니다' });
    await expect(fail).toBeVisible();
    await expect(fail).toContainText('일시적인 오류입니다');
    await expect(fail).toContainText('잠시 후 다시 시도하세요');
    await expect(fail.getByRole('button', { name: '다시 시도' })).toBeVisible();
    const text = await page.locator('#root').innerText();
    expect(text).not.toContain('AuditService');
    expect(text).not.toMatch(RAW);
  });
});

test.describe('UIR-09 성공은 토스트 · 경고 아이콘 금지', () => {
  async function copyToast(page: Page) {
    await page.goto('/error?code=500&rid=req-t-p1-23-uir09');
    await page.getByRole('button', { name: '오류 ID 복사' }).click();
    const toast = page.locator('#toasts').getByRole('status').filter({ hasText: '복사했습니다' });
    await expect(toast).toBeVisible();
    return toast;
  }
  // 목업 app.js 2571 · 2573 · 2574줄 아이콘 path(경고 · 오류는 첫 path 앞부분)
  const CHECK_D = 'M20 6 9 17l-5-5';
  const WARN_D = 'm21.73 18-8-14';
  const ERR_D = 'M15.31 2';
  const markColors = (toast: Locator) =>
    toast.evaluate((el) => {
      const probe = (v: string) => {
        const s = document.createElement('span');
        s.style.color = `var(${v})`;
        document.body.appendChild(s);
        const c = getComputedStyle(s).color;
        s.remove();
        return c;
      };
      const svgs = [...el.querySelectorAll('svg')];
      const marks = svgs.map((s) => getComputedStyle(s).color);
      // 아이콘 모양 — 각 svg의 path d 목록(색과 별개로 어떤 기호인지)
      const shapes = svgs.map((s) => [...s.querySelectorAll('path')].map((p) => p.getAttribute('d') ?? ''));
      return { marks, shapes, success: probe('--success'), warning: probe('--warning'), danger: probe('--danger') };
    });

  test('[UIR-09] 오류 ID 복사 성공: 토스트(상태 알림)로 뜨고 경고 색 · 경고 기호가 없으며, 닫기 없이 잠시 뒤 사라진다', async ({ page, accountAuth, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page, accountAuth.login, 'tda');
    const toast = await copyToast(page);
    await expect(toast).toContainText('req-t-p1-23-uir09');
    const c = await markColors(toast);
    expect(c.marks.length, '토스트 표지 아이콘').toBeGreaterThan(0);
    for (const m of c.marks) {
      expect(m).not.toBe(c.warning);
      expect(m).not.toBe(c.danger);
    }
    // 모양: 성공 체크(목업 app.js 2571줄 check)가 보이고, 경고 삼각형(2573줄 warn) · 오류 팔각형(2574줄 err)은 없다
    expect(c.shapes.some((ds) => ds.includes(CHECK_D)), '성공 체크 아이콘').toBe(true);
    for (const ds of c.shapes) {
      expect(ds.some((d) => d.startsWith(WARN_D)), '경고 아이콘').toBe(false);
      expect(ds.some((d) => d.startsWith(ERR_D)), '오류 아이콘').toBe(false);
    }
    await expect(toast.locator('svg').filter({ has: page.locator(`path[d="${CHECK_D}"]`) }).first()).toBeVisible();
    expect(await toast.innerText()).not.toMatch(/[⚠❗]|경고|주의/);
    await expect(toast.getByRole('button', { name: '닫기' })).toHaveCount(0);
    await page.mouse.move(0, 0);
    await expect(toast).toHaveCount(0, { timeout: 8000 });
  });

  test('[UIR-09] 성공 토스트의 표지 아이콘은 성공 색(목업 app.js 3722줄 — 초록 선 아이콘, 채운 원 없음)', async ({ page, accountAuth, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page, accountAuth.login, 'tda');
    const c = await markColors(await copyToast(page));
    expect(c.marks.length, '토스트 표지 아이콘').toBeGreaterThan(0);
    for (const m of c.marks) expect(m, '성공 표지 색').toBe(c.success);
  });
});

test.describe('UIR-03 · RP-R04 비활성 = 사유 + 해결 동작', () => {
  test('[UIR-03][RP-R04] 마이페이지 프로필: 이름 · ID는 조회 전용이고, 옆에 사유(관리자가 바꿈)와 해결 동작(관리자에게 수정 요청)이 보인다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tmodin');
    await page.goto('/mypage');
    const name = page.getByLabel('이름', { exact: true });
    await expect(name).toHaveAttribute('readonly', '');
    await expect(page.getByLabel('ID', { exact: true })).toHaveAttribute('readonly', '');
    const panel = page.getByRole('tabpanel');
    await expect(panel.getByText('회사 · 부서 · 이름은 관리자가 바꿉니다.')).toBeVisible();
    await expect(panel.getByText('틀렸으면 관리자에게 수정을 요청하세요.')).toBeVisible();
    await expect(panel.getByText('자기 역할은 스스로 바꿀 수 없습니다.')).toBeVisible();
  });

  test('[UIR-03][RP-R04] 설정 › 자기 계정: 역할 · 소속 · 담당 시스템은 흐리게(비활성) + 사유를 읽을 수 있고, 바꿀 수 있는 연락처는 열려 있다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/settings#users');
    await page.getByRole('row').filter({ hasText: 'tadm' }).click();
    const panel = page.getByRole('complementary', { name: '계정' });
    await expect(panel.getByRole('heading', { name: '시험 Admin' })).toBeVisible();
    // 사유 배너(목업 settings.html 648줄)
    await expect(panel.getByText('자기 역할과 계정 상태는 스스로 바꿀 수 없습니다.')).toBeVisible();
    // 흐린 컨트롤마다 사유가 접근 가능한 설명으로 연결
    const adminRole = panel.getByRole('checkbox', { name: /Admin/ });
    await expect(adminRole).toBeDisabled();
    await expect(adminRole).toHaveAccessibleDescription(/스스로 바꿀 수 없습니다/);
    const kind = panel.getByRole('combobox', { name: /소속/ });
    await expect(kind).toBeDisabled();
    await expect(kind).toHaveAccessibleDescription(/스스로 바꿀 수 없습니다/);
    // 해결 동작: 연락처는 바꿀 수 있다
    await expect(panel.getByLabel(/전화번호/)).toBeEditable();
    await expect(panel.getByLabel(/이메일/)).toBeEditable();
  });
});

test.describe('UIR-08 편집은 패널 · 확인창은 파괴적 동작만', () => {
  test('[UIR-08] 사용자 편집은 오른쪽 패널(모달 아님), 필터 · 검색 같은 비파괴 동작은 확인창이 없다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/settings#users');
    await page.getByRole('row').filter({ hasText: 'tview' }).click();
    await expect(page.getByRole('complementary', { name: '계정' }).getByRole('heading', { name: '시험 조회만' })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // 상태 칩 · 검색 = 확인 없이 바로
    await page.getByRole('button', { name: '중지', exact: true }).or(page.getByRole('radio', { name: '중지', exact: true })).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('searchbox', { name: '사용자 찾기' }).fill('tda');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('[UIR-08] 파괴적 동작(사용 중지)은 확인(대상 · 결과 설명 + 사유 필수 + 취소)을 거친다 — 취소하면 아무것도 바뀌지 않음', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/settings#users');
    await page.getByRole('row').filter({ hasText: 'tview' }).click();
    const panel = page.getByRole('complementary', { name: '계정' });
    await panel.getByRole('button', { name: '사용 중지', exact: true }).click();
    await expect(panel.getByText(/시험 조회만 계정 사용 중지/)).toBeVisible();
    await expect(panel.getByText(/로그인이 막히고/)).toBeVisible();
    // 사유 필수 입력칸 + 확정 버튼(누르지 않는다 — DB를 바꾸지 않음)
    await expect(panel.getByLabel(/사유/)).toBeVisible();
    await expect(panel.getByText('사유 *')).toBeVisible();
    await expect(panel.getByRole('button', { name: '사용 중지', exact: true })).toHaveCount(2);
    await panel.getByRole('button', { name: '취소' }).click();
    await expect(panel.getByText(/로그인이 막히고/)).toHaveCount(0);
    await expect(page.getByRole('row').filter({ hasText: 'tview' })).toContainText('사용');
    await expect(page.getByRole('row').filter({ hasText: 'tview' })).not.toContainText('사용 중지');
  });

  test('[UIR-08] 저장하지 않은 입력을 버리는 이동은 확인창 ‘저장하지 않은 입력’을 띄우고, [취소]면 그대로 남는다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/settings#users');
    await page.getByRole('row').filter({ hasText: 'tview' }).click();
    const panel = page.getByRole('complementary', { name: '계정' });
    await panel.getByLabel(/부서명/).fill('시험-바뀜');
    await page.getByRole('row').filter({ hasText: 'tmodin' }).click();
    const dlg = page.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('저장하지 않은 입력');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(panel.getByLabel(/부서명/)).toHaveValue('시험-바뀜');
  });
});

// 한글 한 글자 입력 — Playwright keyboard.press는 한글 키 이름을 모른다. CDP keyDown(text)는 실제 키 입력처럼 문자 이벤트를 만든다(선택 상자 type-ahead).
async function typeChar(page: Page, ch: string) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch, unmodifiedText: ch });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
  await cdp.detach();
}

test.describe('UIR-07 선택 컨트롤 — 검색 가능 · 고르면 즉시 반영', () => {
  test('[UIR-07] 감사 로그 ‘기간’을 고르면 [적용] 없이 바로 다시 조회되고 요약 · 주소가 바뀐다', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/audit');
    await expect(page.getByRole('heading', { name: '감사 로그' })).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByText(/최근 30일 · 최근 순/)).toBeVisible();
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/v1/audit/events') && r.url().includes('period=all')),
      page.getByRole('combobox', { name: '기간' }).selectOption({ label: '전체 기간' }),
    ]);
    expect(req.method()).toBe('GET');
    await expect(main.getByText(/전체 기간 · 최근 순/)).toBeVisible();
    await expect(page).toHaveURL(/per=0/);
    await expect(main.getByRole('button', { name: /^적용$/ })).toHaveCount(0);
  });

  test('[UIR-07] 선택 상자는 입력으로 찾는다 — 감사 로그 ‘기간’ · ‘종류 더보기’에 글자를 치면 맞는 항목이 골라지고 [적용] 없이 바로 다시 조회된다 (F-273)', async ({ page, accountAuth }) => {
    // P1의 선택 컨트롤은 짧은 목록의 기본 선택 상자(목업 audit.html 31 · 71줄 select) — 검색 = 입력한 글자로 후보 찾기(type-ahead).
    // 긴 목록 검색 콤보(F-26 분류 · F-40 그리드 드롭다운)는 P1 화면에 없다(완료 보고에 적음).
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/audit');
    const main = page.getByRole('main');
    await expect(main.getByText(/최근 30일 · 최근 순/)).toBeVisible();
    const per = page.getByRole('combobox', { name: '기간' });
    await per.focus();
    const [req] = await Promise.all([
      page.waitForRequest((r) => r.url().includes('/api/v1/audit/events') && r.url().includes('period=all')),
      typeChar(page, '전'),
    ]);
    expect(req.method()).toBe('GET');
    await expect(per).toHaveValue('0');
    await expect(main.getByText(/전체 기간 · 최근 순/)).toBeVisible();
    await expect(page).toHaveURL(/per=0/);
    // 종류 더보기: ‘모’ → 모델 확정 — kind=model 로 바로 다시 조회되고(요청 쿼리) 걸러진 목록에는 종류(act 셀)가 모델인 행만 남는다(F-273)
    const rows = main.getByRole('table').first().locator('tbody tr');
    // 거르기 전: 모델이 아닌 기록(방금 로그인한 기록)이 보인다 — 걸러진 뒤 빠졌는지 비교하려고
    await expect(rows.filter({ hasText: '로그인' }).first()).toBeVisible();
    const more = page.getByRole('combobox', { name: '종류 더보기' });
    await more.focus();
    const [kindRes] = await Promise.all([
      page.waitForResponse((r) => {
        const u = new URL(r.url());
        return u.pathname === '/api/v1/audit/events' && u.searchParams.get('kind') === 'model' && r.request().method() === 'GET';
      }),
      typeChar(page, '모'),
    ]);
    expect(kindRes.status()).toBe(200);
    const kindUrl = new URL(kindRes.url());
    expect(kindUrl.searchParams.get('period')).toBe('all'); // 앞에서 고른 기간은 그대로
    await expect(more).toHaveValue('model');
    await expect(page).toHaveURL(/f=model/);
    // 응답 행(첫 페이지)도 모두 모델 종류 — 목업 audit.html 70줄 KN.model = ‘모델 확정’
    const items = ((await kindRes.json()) as { items: { act: string }[] }).items;
    for (const it of items) expect(it.act).toMatch(/모델/);
    // 화면: 모델이 아닌 기록은 빠지고, 남은 데이터 행의 종류(act) 셀은 모두 모델. 모델 기록이 없으면 빈 결과 안내(목업 86줄)
    await expect(rows.filter({ hasText: '로그인' })).toHaveCount(0);
    const dataRows = rows.filter({ has: page.locator('td:nth-child(3)') }).filter({ hasNot: page.locator('td[colspan]') });
    await expect(dataRows).toHaveCount(items.length);
    for (const act of await dataRows.locator('td:nth-child(3)').allInnerTexts()) expect(act).toMatch(/모델/);
    if (items.length === 0) await expect(main.getByText('필터에 맞는 기록이 없습니다')).toBeVisible();
    await expect(main.getByRole('button', { name: /^적용$/ })).toHaveCount(0);
  });
});

test.describe('UIR-01 처리 결과는 항상 표시(0건도) + 요약', () => {
  test('[UIR-01] 감사 로그 검색 0건: ‘N건 중 0건’ 요약 · 검색 조건 · ‘필터에 맞는 기록이 없습니다’ + [모두 지우기]', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/audit');
    await page.getByRole('textbox', { name: /사용자, 대상, 내용/ }).fill('zz-없는-검색어-t-p1-23');
    const main = page.getByRole('main');
    await expect(main.getByText(/건 중 0건/)).toBeVisible();
    await expect(main.getByText('필터에 맞는 기록이 없습니다')).toBeVisible();
    await expect(main.getByText(/검색: zz-없는-검색어-t-p1-23/)).toBeVisible();
    // [모두 지우기] → 다시 결과가 보인다
    await main.getByRole('button', { name: '모두 지우기' }).first().click();
    await expect(main.getByText('필터에 맞는 기록이 없습니다')).toHaveCount(0);
    await expect(main.getByText(/^\d+건$/).first()).toBeVisible();
  });

  test('[UIR-01] 설정 › 사용자 찾기 0명: ‘N명 중 0명’ 요약 · ‘필터에 맞는 사용자가 없습니다’ + [모두 지우기]', async ({ page, accountAuth }) => {
    await signIn(page, accountAuth.login, 'tadm');
    await page.goto('/settings#users');
    await page.getByRole('searchbox', { name: '사용자 찾기' }).fill('zz-없는-사용자');
    const main = page.getByRole('main');
    await expect(main.getByText(/명 중 0명/)).toBeVisible();
    await expect(main.getByText('필터에 맞는 사용자가 없습니다')).toBeVisible();
    await main.getByRole('button', { name: '모두 지우기' }).first().click();
    await expect(page.getByRole('searchbox', { name: '사용자 찾기' })).toHaveValue('');
    await expect(page.getByRole('row').filter({ hasText: 'tview' })).toBeVisible();
  });
});
