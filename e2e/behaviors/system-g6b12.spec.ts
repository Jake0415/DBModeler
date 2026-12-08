// 시스템 홈(SC-30 · system.html) 화면 동작 E2E — T-P2-G6B12(P2 끝 관문 보강, D-069).
// 기대 근거(목업 = 사양): docs/ux/mockups/system.html(머리 129 ~ 141 · 표 142 ~ 152 · 칩 39 · ⋯ 메뉴 175 ~ 200 · 영역 정보 수정 249 · 250 · 주소 345)
//   + assets/app.js(liveRoleChanged 1424 · staleRoleToast 1428 · areaActWhy 286 ~ 292 · workLabel 710 ~ 713) + behaviors/system.json.
// - 실제 브라우저 · 실제 API. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). 시험 자료는 tadm이 API로 만든다(D-043 — 시드에 catalog 없음).
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
// - W1 밖 행(옮기기 · 복제 · 사용 중지 · 삭제 · 보관함 · 30일 보관 · 모두 옮기기 — T-P2-405 지시서 10줄 · T-P2-401 결정)은 이 파일에서 시험하지 않는다(보고 ‘배정 재검토’).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { loginWith, openAs, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
// 계정마다 로그인 화면을 한 번 거치고 칸별 soft 판정이 있어 기본 30초보다 길게
test.describe.configure({ timeout: 90_000 });

resetScenarioBeforeAll();

const S = Date.now().toString(36).slice(-4).toUpperCase();
const ERP = { code: 'ERP', name: '통합ERP', dbms: 'Oracle', ver: '19c', schema: 'ERP' };
const RQ = { code: 'RQMS', name: '요구사항관리', dbms: 'PostgreSQL', ver: '16', schema: 'RQMS' };
const NOMO = { code: 'NOMO', name: '무담당시스템', dbms: 'Oracle', ver: '19c', schema: 'NOMO' };
const HR_DESC = '인사 정보 관리';
const A = { hr: `인사${S}`, pay: `급여${S}`, rq: `요구${S}` };
const id = { hr: '', pay: '', rq: '' };
let adm: APIRequestContext;

async function mkSystem(api: APIRequestContext, s: typeof ERP) {
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: s.code, name: s.name, dbms: s.dbms, dbmsVersion: s.ver, schema: s.schema } });
  expect(r.status(), `시스템 ${s.code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(api: APIRequestContext, code: string, data: { name: string; description?: string; owner?: string | null }): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data });
  expect(r.status(), `영역 ${data.name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface AreaRow { id: string; name: string; description: string; owner: string | null; off: boolean; systemCode: string; version: { ver: number; state: string } }
async function areasOf(code: string): Promise<AreaRow[]> {
  const r = await adm.get(`/api/v1/systems/${code}/areas`);
  expect(r.status(), `영역 목록 ${code}`).toBe(200);
  return ((await r.json()) as { items: AreaRow[] }).items;
}

// 계정별 브라우저 컨텍스트(로그인 화면을 실제로 한 번) — 같은 작업자 안에서 다시 쓴다
const pages = new Map<string, Page>();
async function as(browser: Browser, baseURL: string | undefined, who: string): Promise<Page> {
  const p = pages.get(who);
  if (p && !p.isClosed()) return p;
  const np = await openAs(browser, baseURL, who);
  pages.set(who, np);
  return np;
}
/** 시스템 홈을 열고 다 그려질 때까지(머리 · 칩 · 표) */
async function home(page: Page, code: string, rest = ''): Promise<void> {
  await page.goto(`/system?system=${code}${rest}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: '작성 상태' })).toBeVisible();
  await page.waitForLoadState('networkidle');
}
const addBtn = (p: Page) => p.getByRole('button', { name: '업무 영역', exact: true });
// 머리의 [시스템 전체 ERD](왼쪽 모델 트리에도 같은 이름 링크가 있어 본문으로 좁힌다)
const erdLink = (p: Page) => p.locator('#content').getByRole('link', { name: '시스템 전체 ERD', exact: true });
const newDlg = (p: Page) => p.getByRole('dialog', { name: '새 업무 영역' });
const editDlg = (p: Page) => p.getByRole('dialog', { name: '영역 정보 수정' });
const toasts = (p: Page) => p.locator('#toasts');
const row = (p: Page, areaId: string) => p.locator(`#area-${areaId}`);
const menuBtn = (p: Page, areaId: string) => row(p, areaId).getByRole('button', { name: /관리$/ });
async function openMenu(p: Page, areaId: string): Promise<Locator> {
  await menuBtn(p, areaId).click();
  const m = p.getByRole('menu');
  await expect(m).toBeVisible();
  return m;
}
/** aria-describedby가 가리키는 글 */
async function describedText(el: Locator): Promise<string> {
  const ids = (await el.getAttribute('aria-describedby')) ?? '';
  expect(ids, 'aria-describedby').not.toBe('');
  return el.page().evaluate((list) => list.split(/\s+/).map((x) => document.getElementById(x)?.textContent?.trim() ?? '').join(' ').trim(), ids);
}

test.beforeAll(async ({ baseURL }) => {
  adm = await apiAs(baseURL!, 'tadm');
  await mkSystem(adm, ERP);
  await mkSystem(adm, RQ);
  await mkSystem(adm, NOMO);
  id.hr = await mkArea(adm, ERP.code, { name: A.hr, description: HR_DESC, owner: 'tmod' });
  id.pay = await mkArea(adm, ERP.code, { name: A.pay });
  id.rq = await mkArea(adm, RQ.code, { name: A.rq });
});
test.afterAll(async () => {
  for (const p of pages.values()) await p.context().close().catch(() => undefined);
  pages.clear();
  await adm?.dispose();
});

test.describe('시스템 홈 — 머리', () => {
  test('[BH-system-001] 주소 열기 — 제목 = 시스템 이름 · 배지 ‘DBMS 버전 · 스키마’ · 브라우저 제목 ‘<시스템> · 시스템 홈’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(ERP.name);
    await expect(p.locator('#sys-badge')).toHaveText(`${ERP.dbms} ${ERP.ver} · ${ERP.schema}`);
    await expect(p).toHaveTitle(new RegExp(`^${ERP.name} · 시스템 홈`));
    const a = await as(browser, baseURL, 'tadm');
    await home(a, RQ.code);
    await expect(a.getByRole('heading', { level: 1 })).toHaveText(RQ.name);
    await expect(a.locator('#sys-badge')).toHaveText(`${RQ.dbms} ${RQ.ver} · ${RQ.schema}`);
    await expect(a).toHaveTitle(new RegExp(`^${RQ.name} · 시스템 홈`));
  });

  test('[BH-system-002] settings 가진 Admin — [시스템 설정]이 보이고 누르면 설정 › 시스템(#sys)으로', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const link = p.getByRole('link', { name: '시스템 설정', exact: true });
    await expect(link).toBeVisible();
    await link.click();
    await expect(p).toHaveURL((u) => u.pathname === '/settings' && u.hash === '#sys');
  });

  test('[BH-system-003] settings 없는 역할 — [시스템 설정] 링크 숨김(DA · 모델러 · 기관 담당자 · 감리 · 업무 담당자)', async ({ browser, baseURL }) => {
    for (const who of ['tda', 'tmod', 'town', 'taud', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(erdLink(p), `${who} 머리 그려짐`).toBeVisible();
      await expect(p.getByRole('link', { name: '시스템 설정', exact: true }), `${who} 시스템 설정 숨김`).toHaveCount(0);
    }
  });

  test('[BH-system-004] [시스템 전체 ERD] — model?sys=1로 이동해 영역 묶음 보기(이 시스템 영역 카드)가 열림', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await erdLink(p).click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('sys') === '1');
    const view = p.getByRole('region', { name: '시스템 전체 ERD' });
    await expect(view).toBeVisible({ timeout: 20_000 });
    await expect(view).toContainText(A.hr);
    await expect(view).toContainText(A.pay);
  });

  test('[BH-system-005] [+ 업무 영역] — area.create 있는 담당 모델러 · DA · Admin: ‘새 업무 영역’ 창 · 이름 칸 포커스', async ({ browser, baseURL }) => {
    for (const who of ['tmod', 'tda', 'tadm']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(addBtn(p), `${who} 버튼`).not.toHaveAttribute('aria-disabled', 'true');
      await addBtn(p).click();
      await expect(newDlg(p), `${who} 창`).toBeVisible();
      await expect(newDlg(p).getByLabel('이름')).toBeFocused();
      await newDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(newDlg(p)).toBeHidden();
    }
  });

  test('[BH-system-006] [+ 업무 영역] — 역할은 있지만 담당 시스템이 아님: 흐리게 + 이유(툴팁 · aria-describedby) · 누르면 같은 토스트 · 창 안 열림', async ({ browser, baseURL }) => {
    // 모델러(내부 tmodin — 담당 ERP)가 요구사항관리를 열 때
    const p = await as(browser, baseURL, 'tmodin');
    await home(p, RQ.code);
    const why = `내 담당 시스템에 ${RQ.name}가 없어 업무 영역을 만들 수 없습니다`;
    await expect(addBtn(p)).toHaveAttribute('aria-disabled', 'true');
    await expect(addBtn(p)).toHaveAttribute('title', why);
    expect(await describedText(addBtn(p))).toBe(why);
    // aria-disabled 단추는 Playwright가 ‘사용 가능’을 기다리므로 force로 누른다(사용자 클릭과 같음)
    await addBtn(p).click({ force: true });
    await expect(toasts(p)).toContainText(why);
    await expect(newDlg(p)).toHaveCount(0);
    // DA(tda2 — 담당 요구사항관리)가 통합ERP를 열 때
    const d = await as(browser, baseURL, 'tda2');
    await home(d, ERP.code);
    const whyD = new RegExp(`^내 담당 시스템에 ${ERP.name}(이|가) 없어 업무 영역을 만들 수 없습니다$`);
    await expect(addBtn(d)).toHaveAttribute('aria-disabled', 'true');
    await expect(addBtn(d)).toHaveAttribute('title', whyD);
    expect(await describedText(addBtn(d))).toMatch(whyD);
    await addBtn(d).click({ force: true });
    await expect(toasts(d)).toContainText(`내 담당 시스템에 ${ERP.name}`);
    await expect(newDlg(d)).toHaveCount(0);
  });

  test('[BH-system-007] [+ 업무 영역] — 모델러 · DA · Admin 역할이 없음(기관 담당자 · 감리 · 조회만 · 업무 담당자): 버튼 숨김', async ({ browser, baseURL }) => {
    for (const who of ['town', 'taud', 'tview', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(p.getByRole('heading', { level: 1 }), `${who} 머리`).toHaveText(ERP.name);
      await expect(addBtn(p), `${who} [+ 업무 영역] 숨김`).toHaveCount(0);
    }
  });
});

test.describe('새 업무 영역 창', () => {
  test('[BH-system-010] 이름이 비었거나 공백만 — [만들기] 비활성, 글자가 있으면 활성', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    const go = newDlg(p).getByRole('button', { name: '만들기', exact: true });
    await expect(go).toBeDisabled();
    await newDlg(p).getByLabel('이름').fill('   ');
    await expect(go).toBeDisabled();
    await newDlg(p).getByLabel('이름').fill('가');
    await expect(go).toBeEnabled();
  });

  test('[BH-system-011] 이름 입력 후 [만들기] — v1 작업 버전 빈 영역 · model?area=<새 id>로 이동 · 알림', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const nm = `새영역${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && !!u.searchParams.get('area'));
    await expect(toasts(p)).toContainText(`업무 영역 ‘${nm}’을(를) 만들었습니다 — v1 작업 버전`);
    const made = (await areasOf(ERP.code)).find((a) => a.name === nm);
    expect(made, '만든 영역').toBeTruthy();
    expect(new URL(p.url()).searchParams.get('area')).toBe(made!.id);
    expect(made!.version).toMatchObject({ ver: 1, state: 'edit' });
  });

  test('[BH-system-012] [만들기] — 다른 탭에서 사용자가 바뀐 뒤: 만들지 않고 역할 변경 안내 토스트(새로고침 요청)', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await home(p, ERP.code);
      const nm = `탭바뀜${S}`;
      await addBtn(p).click();
      await newDlg(p).getByLabel('이름').fill(nm);
      // 같은 브라우저(같은 세션 쿠키)의 다른 탭에서 다른 계정으로 로그인
      const other = await p.context().newPage();
      expect((await loginWith(other, 'tda', testPassword())).status()).toBe(200);
      await other.close();
      await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
      await expect(toasts(p)).toContainText('다른 탭에서 사용자가 바뀌었습니다');
      await expect(toasts(p)).toContainText('새로고침');
      await expect(p).toHaveURL((u) => u.pathname === '/system');
      expect((await areasOf(ERP.code)).some((a) => a.name === nm), '만들지 않음').toBe(false);
    } finally {
      await p.context().close();
    }
  });

  test('[BH-system-014] [만들기] — 이 시스템을 맡은 모델러가 없음: 영역은 만들고 ‘담당 지정이 필요합니다’ 토스트', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, NOMO.code);
    const nm = `무담당영역${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('button', { name: '만들기', exact: true }).click();
    await expect(toasts(p)).toContainText(`${NOMO.name}을 맡은 모델러가 없어 아무도 이 영역을 편집할 수 없습니다 — 담당 지정이 필요합니다`);
    await expect.poll(async () => (await areasOf(NOMO.code)).some((a) => a.name === nm), { message: '영역은 만들어짐' }).toBe(true);
  });

  test('[BH-system-015] [엑셀로 만들기] — 입력한 이름으로 import-excel?name=<이름>, 이름이 비면 import-excel', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const nm = `엑셀${S}`;
    await addBtn(p).click();
    await newDlg(p).getByLabel('이름').fill(nm);
    await newDlg(p).getByRole('link', { name: '엑셀로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('name') === nm);
    await home(p, ERP.code);
    await addBtn(p).click();
    await newDlg(p).getByRole('link', { name: '엑셀로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import-excel' && !u.searchParams.has('name'));
  });

  test('[BH-system-016] [DDL로 만들기] — import로 이동', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    await newDlg(p).getByRole('link', { name: 'DDL로 만들기', exact: true }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/import');
  });

  test('[BH-system-017] [취소] 또는 Esc — 창이 닫힘', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await addBtn(p).click();
    await expect(newDlg(p)).toBeVisible();
    await newDlg(p).getByRole('button', { name: '취소', exact: true }).click();
    await expect(newDlg(p)).toBeHidden();
    await addBtn(p).click();
    await expect(newDlg(p)).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(newDlg(p)).toBeHidden();
  });

  test('[BH-system-018] system#new — area.create 있으면 창 자동 열림 · #new 지워져 새로고침해도 안 열림, 숨김 · 흐리게면 창 없음', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code, '#new');
    await expect(newDlg(p)).toBeVisible();
    await expect(p).toHaveURL((u) => u.hash === '');
    await p.reload();
    await expect(p.getByRole('heading', { level: 1 })).toHaveText(ERP.name);
    await p.waitForLoadState('networkidle');
    await expect(newDlg(p)).toHaveCount(0);
    // 흐리게(담당 밖 모델러) · 숨김(기관 담당자)
    for (const [who, code] of [['tmodin', RQ.code], ['town', ERP.code]] as const) {
      const q = await as(browser, baseURL, who);
      await home(q, code, '#new');
      await expect(q.getByRole('heading', { level: 1 }), `${who} 머리`).toBeVisible();
      await expect(newDlg(q), `${who} 창 없음`).toHaveCount(0);
    }
  });
});

test.describe('업무 영역 표', () => {
  test('[BH-system-019][BH-system-076] 표 — 영역마다 한 행: 이름 링크 · 설명 · 상태 배지 · ‘v1 (확정본 없음)’ · 테이블 수 · 준수율 · 미준수 · 예외 · 담당 · 수정일', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    const r = row(p, id.hr);
    await expect(r).toBeVisible();
    const td = r.locator('td');
    await expect(td.nth(0).getByRole('link', { name: A.hr })).toBeVisible();
    await expect(td.nth(0)).toContainText(HR_DESC);
    // 076 — 작성 상태와 결재 상태를 한 배지로: 엔터티 없는 작업 버전 = ‘작업 전’(app.js workLabel 713)
    // 칸마다 따로 판정(soft) — 어긋난 칸을 모두 보고에 남긴다
    await expect.soft(td.nth(1).locator('.badge'), '상태 배지').toHaveText('작업 전');
    await expect.soft(td.nth(2), '작업 버전').toHaveText('v1 (확정본 없음)');
    await expect.soft(td.nth(3), '테이블 수(빈 영역 0)').toHaveText('0');
    await expect.soft(td.nth(4), '준수율').toHaveText('—');
    await expect.soft(td.nth(5), '미준수').toHaveText('—');
    await expect.soft(td.nth(6), '예외').toHaveText('—');
    // 담당 = 사용자 이름(system.html 150 areaOwnerName)
    await expect.soft(td.nth(7), '담당 이름').toHaveText('시험 모델러(외주)');
    // 수정 = 결재 문서 날짜, 문서 없으면 ‘—’(system.html 150)
    await expect.soft(td.nth(8), '수정일').toHaveText('—');
    // 사용 중인 영역마다 한 행 — 통합ERP 영역 수와 표 행 수가 같다
    const live = (await areasOf(ERP.code)).filter((a) => !a.off);
    await expect(p.locator('#areas tr[id^="area-"]')).toHaveCount(live.length);
  });

  test('[BH-system-020] 아직 모델 화면을 열지 않은 영역 — 준수율 · 미준수 · 예외 ‘—’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const td = row(p, id.pay).locator('td');
    await expect(td.nth(4)).toHaveText('—');
    await expect(td.nth(5)).toHaveText('—');
    await expect(td.nth(6)).toHaveText('—');
  });

  test('[BH-system-021] 이름 링크 · 행 빈 곳 클릭 → model?area=<id>, 행의 버튼(⋯)을 누르면 이동하지 않음', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    const atModel = (u: URL) => u.pathname === '/model' && u.searchParams.get('area') === id.hr;
    await home(p, ERP.code);
    await row(p, id.hr).getByRole('link', { name: A.hr }).click();
    await expect(p).toHaveURL(atModel);
    await home(p, ERP.code);
    await row(p, id.hr).locator('td').nth(3).click();
    await expect(p).toHaveURL(atModel);
    await home(p, ERP.code);
    await menuBtn(p, id.hr).click();
    await expect(p.getByRole('menu')).toBeVisible();
    await expect(p).toHaveURL((u) => u.pathname === '/system');
  });

  test('[BH-system-022] system#area-<id>로 도착 — 그 행이 강조 배경 · 왼쪽 띠', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code, `#area-${id.hr}`);
    await expect(row(p, id.hr)).toBeVisible();
    const style = (areaId: string) =>
      row(p, areaId).evaluate((tr) => {
        const c = tr.querySelectorAll('td');
        return { bg: getComputedStyle(c[1]).backgroundColor, band: getComputedStyle(c[0]).boxShadow + ' ' + getComputedStyle(c[0]).borderLeftWidth + ' ' + getComputedStyle(tr).boxShadow };
      });
    const hl = await style(id.hr), plain = await style(id.pay);
    expect(hl.bg, '강조 배경').not.toBe(plain.bg);
    expect(hl.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(hl.band, '왼쪽 띠').toMatch(/inset|[1-9]px/);
    expect(plain.band).not.toMatch(/inset/);
  });

  test('[BH-system-077] 작성 상태 칩 · ?ws= — 그 상태의 영역만 · ‘{n}개’, ?ws=todo로 열면 그 칩이 켜진 채', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const chips = p.getByRole('group', { name: '작성 상태' }).getByRole('button');
    // system.html 39줄 칩 순서
    await expect.soft(chips, '칩 목록').toHaveText(['전체', '작업 전', '작업 중', '작업 완료 · 결재 전', '검토 중', '확정']);
    const live = (await areasOf(ERP.code)).filter((a) => !a.off).length;
    await expect(chips.filter({ hasText: '작업 전' }), '‘작업 전’ 칩').toHaveCount(1);
    await chips.filter({ hasText: '작업 전' }).click();
    await expect(p.locator('#areas tr[id^="area-"]')).toHaveCount(live);
    await expect(p.locator('#ws-n')).toHaveText(`${live}개`);
    await home(p, ERP.code, '&ws=todo');
    await expect(chips.filter({ hasText: '작업 전' })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#ws-n')).toHaveText(`${live}개`);
    await home(p, ERP.code, '&ws=doing');
    await expect(chips.filter({ hasText: '작업 중' })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#areas tr[id^="area-"]')).toHaveCount(0);
    await expect(p.locator('#ws-n')).toHaveText('0개');
  });

  test('[BH-system-053] 사용 중지한 영역이 없음 — ‘보관함’ 접이 영역 숨김', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tadm');
    await home(p, ERP.code);
    expect((await areasOf(ERP.code)).some((a) => a.off), '사용 중지 영역 없음').toBe(false);
    await expect(p.getByText(/^보관함/)).toHaveCount(0);
    await expect(p.locator('details', { hasText: '보관함' })).toHaveCount(0);
  });
});

test.describe('업무 영역 ⋯ 메뉴', () => {
  test('[BH-system-023] ⋯ — 모델러는 ‘영역 정보 수정’만, Admin도 ‘영역 정보 수정’, 모델러 · Admin 역할이 없으면 ⋯ 자체가 없음', async ({ browser, baseURL }) => {
    const m = await as(browser, baseURL, 'tmod');
    await home(m, ERP.code);
    const mm = await openMenu(m, id.hr);
    await expect(mm.getByRole('menuitem')).toHaveText(['영역 정보 수정']);
    const a = await as(browser, baseURL, 'tadm');
    await home(a, ERP.code);
    const am = await openMenu(a, id.hr);
    await expect(am.getByRole('menuitem', { name: '영역 정보 수정' })).toBeVisible();
    for (const who of ['tda', 'town', 'taud', 'tbiz']) {
      const p = await as(browser, baseURL, who);
      await home(p, ERP.code);
      await expect(row(p, id.hr), `${who} 행`).toBeVisible();
      await expect(menuBtn(p, id.hr), `${who} ⋯ 없음`).toHaveCount(0);
    }
  });

  test('[BH-system-024] ‘영역 정보 수정’ — 담당 밖 모델러: 흐리게 + 이유(툴팁 · aria-describedby) · 누르면 같은 토스트 · ⋯로 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmodin');
    await home(p, RQ.code);
    const why = '이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)';
    const m = await openMenu(p, id.rq);
    const it = m.getByRole('menuitem', { name: '영역 정보 수정' });
    await expect(it).toHaveAttribute('aria-disabled', 'true');
    await expect(it).toHaveAttribute('title', why);
    expect(await describedText(it)).toBe(why);
    await it.click({ force: true });
    await expect(toasts(p)).toContainText(why);
    await expect(menuBtn(p, id.rq)).toBeFocused();
    await expect(editDlg(p)).toHaveCount(0);
  });

  test('[BH-system-025] Admin 아님 — ‘다른 시스템으로 옮기기 · 복제’ · ‘사용 중지 · 삭제’ 없음, act=move|off 주소로도 실행 안 됨', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const m = await openMenu(p, id.hr);
    await expect(m.getByRole('menuitem', { name: /옮기기|복제/ })).toHaveCount(0);
    await expect(m.getByRole('menuitem', { name: /사용 중지|삭제/ })).toHaveCount(0);
    await p.keyboard.press('Escape');
    for (const act of ['move', 'off']) {
      await p.goto(`/system?system=${ERP.code}&area=${id.hr}&act=${act}`);
      await expect(p.getByRole('heading', { level: 1 })).toHaveText(ERP.name);
      await p.waitForLoadState('networkidle');
      await expect(p.getByRole('dialog'), `act=${act} 창 없음`).toHaveCount(0);
    }
    const hr = (await areasOf(ERP.code)).find((a) => a.id === id.hr);
    expect(hr, '영역이 그대로 통합ERP에').toBeTruthy();
    expect(hr!.off).toBe(false);
  });

  test('[BH-system-026] ⋯ 항목 실행 — 다른 탭에서 사용자가 바뀐 뒤: ‘권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요’', async ({ browser, baseURL }) => {
    const p = await openAs(browser, baseURL, 'tmod');
    try {
      await home(p, ERP.code);
      const m = await openMenu(p, id.hr);
      const other = await p.context().newPage();
      expect((await loginWith(other, 'tmodin', testPassword())).status()).toBe(200);
      await other.close();
      await p.bringToFront();
      await m.getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await expect(toasts(p)).toContainText('권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요');
      await expect(editDlg(p)).toHaveCount(0);
    } finally {
      await p.context().close();
    }
  });
});

test.describe('영역 정보 수정 창 · 창 공통', () => {
  test('[BH-system-027] ‘영역 정보 수정’ — 이름 · 설명 · 담당 모델러(편집 가능한 사용자 + ‘(정하지 않음)’)가 지금 값, 이름 칸 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    await expect(d).toBeVisible();
    await expect(d.getByLabel('이름')).toHaveValue(A.hr);
    await expect(d.getByLabel('이름')).toBeFocused();
    await expect(d.getByLabel('설명')).toHaveValue(HR_DESC);
    const owner = d.getByLabel('담당 모델러');
    await expect(owner).toHaveValue('tmod');
    const labels = (await owner.locator('option').allTextContents()).map((t) => t.trim());
    expect(labels[0]).toBe('(정하지 않음)');
    // 통합ERP를 편집할 수 있는 사용자(model.edit — 모델러 · 업무 담당자)가 모두 나온다(system.html 197)
    for (const nm of ['시험 모델러(외주)', '시험 모델러(내부)', '시험 겸임(모델러+DA)', '시험 업무 담당자']) expect.soft(labels.some((l) => l.startsWith(nm)), `담당 후보 ${nm} — 지금 목록 ${labels.join(' / ')}`).toBe(true);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-028] 이름을 비우고 [저장] — 칸 아래 ‘이름을 입력하세요’ · 오류 표시 · 포커스', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    const nm = d.getByLabel('이름');
    await nm.fill('');
    await d.getByRole('button', { name: '저장', exact: true }).click();
    await expect(d).toBeVisible();
    expect(await describedText(nm)).toBe('이름을 입력하세요');
    await expect(nm).toHaveAttribute('aria-invalid', 'true');
    await expect(nm).toBeFocused();
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-029] 같은 시스템에 있는 이름으로 [저장] — ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    const d = editDlg(p);
    await d.getByLabel('이름').fill(A.pay);
    await d.getByRole('button', { name: '저장', exact: true }).click();
    await expect(d).toBeVisible();
    await expect.poll(() => describedText(d.getByLabel('이름'))).toBe('이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)');
    expect((await areasOf(ERP.code)).find((a) => a.id === id.hr)?.name).toBe(A.hr);
    await d.getByRole('button', { name: '취소', exact: true }).click();
  });

  test('[BH-system-030] 아무것도 바꾸지 않고 [저장] — 창이 닫히고 ‘바뀐 내용이 없습니다’', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    await editDlg(p).getByRole('button', { name: '저장', exact: true }).click();
    await expect(editDlg(p)).toBeHidden();
    await expect(toasts(p)).toContainText('바뀐 내용이 없습니다');
  });

  test('[BH-system-051] 영역 창 Esc · [취소] — 창이 닫히고 포커스가 창을 연 ⋯로', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    for (const how of ['Escape', '취소']) {
      await (await openMenu(p, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await expect(editDlg(p)).toBeVisible();
      if (how === 'Escape') await p.keyboard.press('Escape');
      else await editDlg(p).getByRole('button', { name: '취소', exact: true }).click();
      await expect(editDlg(p), how).toBeHidden();
      await expect(menuBtn(p, id.hr), `${how} 뒤 포커스`).toBeFocused();
    }
  });

  test('[BH-system-052] system?area=<id>&act=edit — 그 영역의 수정 창이 바로 열림, 항목이 흐리면 이유 토스트만', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await p.goto(`/system?area=${id.hr}&act=edit`);
    await expect(editDlg(p)).toBeVisible();
    await expect(editDlg(p).getByLabel('이름')).toHaveValue(A.hr);
    await editDlg(p).getByRole('button', { name: '취소', exact: true }).click();
    const q = await as(browser, baseURL, 'tmodin');
    await q.goto(`/system?area=${id.rq}&act=edit`);
    await expect(toasts(q)).toContainText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)');
    await expect(q.getByRole('heading', { level: 1 })).toHaveText(RQ.name);
    await expect(editDlg(q)).toHaveCount(0);
  });

  test('[BH-system-031] 바꾼 뒤 [저장] — 결재 없이 바로 반영 · ‘업무 영역 정보를 바꿨습니다 · <n>건 · 감사 로그에 기록’ · 감사 ‘업무 영역 정보 수정’(전/후)', async ({ browser, baseURL }) => {
    const p = await as(browser, baseURL, 'tmod');
    await home(p, ERP.code);
    const desc = `급여 정산 ${S}`;
    await (await openMenu(p, id.pay)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
    await editDlg(p).getByLabel('설명').fill(desc);
    await editDlg(p).getByRole('button', { name: '저장', exact: true }).click();
    await expect(editDlg(p)).toBeHidden();
    await expect(toasts(p)).toContainText('업무 영역 정보를 바꿨습니다 · 1건 · 감사 로그에 기록');
    await expect(row(p, id.pay).locator('td').first()).toContainText(desc);
    expect((await areasOf(ERP.code)).find((a) => a.id === id.pay)?.description).toBe(desc);
    const r = await adm.get(`/api/v1/audit/events?period=30&q=${encodeURIComponent(A.pay)}`);
    expect(r.status(), `감사 로그 — ${await r.text()}`).toBe(200);
    const items = ((await r.json()) as { items: Array<Record<string, unknown>> }).items;
    const hit = items.find((e) => JSON.stringify(e).includes('업무 영역 정보 수정'));
    expect(hit, '감사 ‘업무 영역 정보 수정’').toBeTruthy();
    expect(JSON.stringify(hit), '바뀐 항목 후 값').toContain(desc);
  });
});

// 실행 시점 권한 — 열어 둔 화면에서 Admin이 그 사람의 사용 기한을 어제로 바꾼다(세션은 그대로 · 권한만 없어짐). 파일 끝 DB 복원이 되돌린다.
test.describe('실행 시점 권한 다시 판정', () => {
  test('[BH-system-013][BH-system-032] 열어 둔 창에서 권한이 없어진 뒤 [만들기] · [저장] — 실행하지 않고 이유 토스트', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ baseURL });
    try {
      const a = await ctx.newPage();
      expect((await loginWith(a, 'tmod', testPassword())).status()).toBe(200);
      await home(a, ERP.code);
      const nm = `기한만료${S}`;
      await addBtn(a).click();
      await newDlg(a).getByLabel('이름').fill(nm);
      const b = await ctx.newPage();
      await home(b, ERP.code);
      await (await openMenu(b, id.hr)).getByRole('menuitem', { name: '영역 정보 수정' }).click();
      await editDlg(b).getByLabel('설명').fill(`기한 뒤 ${S}`);
      // 사용 기한을 어제로(외주 tmod)
      const y = new Date(Date.now() - 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
      const cur = await adm.get('/api/v1/users/tmod');
      const rev = ((await cur.json()) as { rev?: number }).rev;
      const up = await adm.patch('/api/v1/users/tmod', { headers: rev ? { 'If-Match': String(rev) } : {}, data: { until: y } });
      expect(up.status(), `사용 기한 바꾸기 — ${await up.text()}`).toBe(200);
      await a.bringToFront();
      await newDlg(a).getByRole('button', { name: '만들기', exact: true }).click();
      await expect(toasts(a)).toContainText('이 시스템에 업무 영역을 만들 권한이 없습니다');
      await expect(a).toHaveURL((u) => u.pathname === '/system');
      expect((await areasOf(ERP.code)).some((x) => x.name === nm), '만들지 않음').toBe(false);
      await b.bringToFront();
      await editDlg(b).getByRole('button', { name: '저장', exact: true }).click();
      await expect(toasts(b)).toContainText('이 영역을 바꿀 권한이 없습니다(담당 모델러 · Admin)');
      expect((await areasOf(ERP.code)).find((x) => x.id === id.hr)?.description, '저장하지 않음').toBe(HR_DESC);
    } finally {
      await ctx.close();
    }
  });
});
