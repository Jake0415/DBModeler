// 표준 사전(SC-10 · PN-11 · PN-12) 동작 E2E 보강 — T-P2-G6B08(P2 끝 관문 전 보강, D-069).
// 기대 근거(목업 = 사양): docs/ux/mockups/dictionary.html(머리 47 · 57줄 · 일괄 막대 90 ~ 91 · 바구니 패널 106 ~ 193 · 목록 draw 318 ~ 337 ·
//   상세 하단 rp-foot 391 ~ 395 · 일괄 담기 528 · 변경 폼 539 ~ 564 · 복사해서 신규 573 ~ 578 · 담기 590 ~ 597 · 용어 분석 643 ~ 660 ·
//   같은 값 일괄 변경 746 ~ 762 · 저장한 검색 링크 775 · 바구니 먼저 841 ~ 842) + assets/app.js EDIT_FIELDS(1100) +
//   docs/impl/trace/behaviors/dictionary.json 문장. 구현 코드에서 기대를 베끼지 않았다.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - 시험 자료는 화면 · API로만 만든다(DB 직접 쓰기 없음): tmod 신청 → 결재선 승인(tda · tbiz · town) → 반영. 진행 중 신청은 승인하지 않고 둔다.
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { testPassword } from '../fixtures/dict-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

// ── 시험 자료 ──
const M = '지육팔';
const WA = { name: `${M}가`, abbr: 'GYPA' }; // 용어 TERM이 쓰는 단어(참조 남음)
const WB = { name: `${M}나`, abbr: 'GYPB' }; // 진행 중 변경 신청이 걸린 단어
const WC = { name: `${M}고아`, abbr: 'GYPC' }; // 참조 없는 단어(삭제 가능)
const WE = { name: `${M}가나`, abbr: 'GYPE' }; // 앞부분 일치(짧은 것)
const WF = { name: `나${M}가`, abbr: 'GYPF' }; // 가운데 포함
const WP = { name: `${M}라`, abbr: 'GYPD' }; // 승인 전(진행 중 추가 신청) 단어
const WY = { name: `${M}형식`, abbr: 'GYPY' }; // 형식단어(Y)
const TERM = { name: `${WA.name}${WB.name}`, abbr: `${WA.abbr}_${WB.abbr}` };
const WG = { name: `${M}마`, abbr: 'GYPG' };
const WH = { name: `${M}바`, abbr: 'GYPH' };
const TU = { name: `${WG.name}${WH.name}`, abbr: `${WG.abbr}_${WH.abbr}` }; // 작업 모델(엑셀 정의서 가져오기)에서 쓰는 용어(FB-4)
const DOM = { name: '번호V77' }; // 기관 도메인(종류 섞기 — BH-069) — 도메인명 = 기존 도메인분류(번호) + 타입 + 길이
const BULK = '팔량'; // 목업 CAP = 500(dictionary.html 297줄) — 필터 결과가 그린 500행보다 많을 때(BH-062 · 064)
const BULK_N = 510;
const CAP = 500;
const USE_SYS = 'ERP'; // 사용처 모델을 둘 시스템 — tmod 담당 시스템 코드(test-accounts systems: ['ERP']), 시드에는 없어 tadm이 만든다

type Step = 'da' | 'biz' | 'final';
const APPROVER: Readonly<Record<Step, string>> = { da: 'tda', biz: 'tbiz', final: 'town' };
interface Item {
  key: string;
  kind: 'word' | 'term' | 'domain';
  op: 'add' | 'change' | 'retire' | 'delete';
  name: string;
  abbr?: string;
  itemId?: string;
  itemVer?: number;
  dom?: string;
  parts?: string[];
  after?: Record<string, unknown>;
}
interface Found {
  id: string;
  kind: string;
  name: string;
  abbr: string;
  ver: number;
  src: string;
}

const baseURL = () => test.info().project.use.baseURL!;
async function apiLogin(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: baseURL() });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  if (r.status() !== 200) throw new Error(`${id} 로그인 실패 ${r.status()} ${await r.text()}`);
  return ctx;
}
async function ok<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  if (!r.ok()) throw new Error(`${what} 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}
/** tmod 신청 — done이 참이면 결재선 끝까지 승인(반영), 거짓이면 진행 중으로 둔다. 반환 = 신청번호 */
async function requestDict(title: string, items: Item[], done = true): Promise<string> {
  const ctxs = new Map<string, APIRequestContext>();
  const as = async (id: string) => {
    if (!ctxs.has(id)) ctxs.set(id, await apiLogin(id));
    return ctxs.get(id)!;
  };
  try {
    let doc = await ok<{ id: string; rev: number; step: string }>(
      await (await as('tmod')).post('/api/v1/approvals', {
        headers: { 'Idempotency-Key': randomUUID() },
        data: { type: 'dict', basket: `G6B08-${randomUUID()}`, title, why: 'G6B08 시험 자료', items },
        timeout: 120_000,
      }),
      `${title} 신청`,
    );
    for (let i = 0; done && i < 5 && doc.step !== 'done'; i++) {
      const who = APPROVER[doc.step as Step];
      if (!who) throw new Error(`${doc.id}: 모르는 단계 ${doc.step}`);
      doc = await ok<typeof doc>(
        await (await as(who)).post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: {}, timeout: 120_000 }),
        `${doc.id} ${doc.step} 승인(${who})`,
      );
    }
    if (done && doc.step !== 'done') throw new Error(`${doc.id}: 반영되지 않음(${doc.step})`);
    return doc.id;
  } finally {
    for (const c of ctxs.values()) await c.dispose();
  }
}
async function search(q: string, extra = ''): Promise<Found[]> {
  const ctx = await apiLogin('tda');
  try {
    return (await ok<{ items: Found[] }>(await ctx.get(`/api/v1/dictionary/search?q=${encodeURIComponent(q)}&limit=200${extra}`), `검색 ${q}`)).items;
  } finally {
    await ctx.dispose();
  }
}

let ids: Record<string, Found> = {};
let pendingChg = '';
let pendingAdd = '';
const sel = (f: Found) => `/dictionary?sel=${encodeURIComponent(`${f.kind}/${f.id}`)}`;
const find = (name: string) => {
  const f = ids[name];
  if (!f) throw new Error(`시험 자료 없음: ${name}`);
  return f;
};

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const dom = (await search('', '&kind=domain&src=common'))[0]?.name;
  if (!dom) throw new Error('공통 도메인이 없다');
  const word = (k: string, w: { name: string; abbr: string }): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  await requestDict('G6B08 단어', [word('a', WA), word('b', WB), word('c', WC), word('e', WE), word('f', WF), { ...word('y', WY), after: { isFormat: true } }]);
  await requestDict('G6B08 단어2', [word('g', WG), word('h', WH)]);
  await requestDict('G6B08 용어', [
    { key: 't', kind: 'term', op: 'add', name: TERM.name, abbr: TERM.abbr, dom, parts: [WA.name, WB.name] },
    { key: 'u', kind: 'term', op: 'add', name: TU.name, abbr: TU.abbr, dom, parts: [WG.name, WH.name] },
  ]);
  await requestDict('G6B08 도메인', [{ key: 'm', kind: 'domain', op: 'add', name: DOM.name, after: { dataType: 'VARCHAR2', length: 77 } }]);
  ids = Object.fromEntries([...(await search(M, '&src=org')), ...(await search(DOM.name, '&src=org'))].map((f) => [f.name, f]));
  const b = find(WB.name);
  pendingChg = await requestDict('G6B08 진행 중 변경', [{ key: 'p', kind: 'word', op: 'change', name: WB.name, abbr: WB.abbr, itemId: b.id, itemVer: b.ver, after: { description: '진행 중 변경' } }], false);
  pendingAdd = await requestDict('G6B08 진행 중 추가', [word('d', WP)], false);
});

// ── 화면 도우미 ──
type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
const acct = (id: string) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};
async function open(page: Page, auth: Login, id: string, url: string) {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const main = (page: Page) => page.locator('main');
const searchBox = (page: Page) => main(page).getByRole('textbox', { name: '사전 검색' });
const rowsOf = (page: Page) => main(page).locator('table').first().locator('tbody tr[data-id]');
const rowOf = (page: Page, name: string) => rowsOf(page).filter({ has: page.getByRole('checkbox', { name: `${name} 선택`, exact: true }) });
const ck = (page: Page, name: string) => page.getByRole('checkbox', { name: `${name} 선택`, exact: true });
const detail = (page: Page) => page.getByRole('complementary', { name: '항목 상세' });
const panel = (page: Page) => page.getByRole('complementary', { name: '바구니 · 신청하기' });
const bulk = (page: Page) => page.getByRole('region', { name: '선택한 항목 일괄 처리' });
// 개발 서버(React StrictMode)는 같은 알림을 두 번 띄울 수 있다 — 첫 알림만 본다
const toastWith = (page: Page, text: string | RegExp) => page.locator('#toasts .toast').filter({ hasText: text }).first();
const basketRows = (page: Page) => page.locator('#q-body tr[data-key]');
/** 바구니 행 중 이름이 정확히 같은 행(‘지육팔가’가 ‘지육팔가나’ 행에 걸리지 않게) */
const basketRow = (page: Page, name: string) => basketRows(page).filter({ has: page.getByText(name, { exact: true }) });
async function typeSearch(page: Page, q: string) {
  const res = page.waitForResponse((r) => {
    const u = new URL(r.url());
    return u.pathname === '/api/v1/dictionary/search' && u.searchParams.get('q') === q;
  });
  await searchBox(page).fill(q);
  expect((await res).status()).toBe(200);
}
/** 상세의 [변경 담기] → 변경 폼 */
async function openChange(page: Page, f: Found) {
  await page.goto(sel(f));
  await expect(detail(page)).toBeVisible();
  await detail(page).getByRole('button', { name: '변경 담기' }).click();
  await expect(page.locator('#chg-body')).toBeVisible();
}
const chgField = (page: Page, label: string) => page.locator('#chg-body').getByLabel(label, { exact: true });

// ─────────────────────────── 머리 · 바구니 버튼 · 다른 탭 사용자 ───────────────────────────
test.describe('머리 · 바구니 버튼(PN-12)', () => {
  test('[BH-dictionary-021][BH-dictionary-022] tmod — 바구니가 비면 배지 숨김, 담으면 건수 배지 · [바구니 · 신청]은 상세를 닫고 바구니 목록을 먼저(폼 접힘)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    const bReq = page.locator('#b-req');
    await expect(bReq).toBeVisible();
    await expect(page.locator('#bk-n')).toBeHidden();
    // 상세 하단 [사용 중지 담기]로 하나 담는다
    await detail(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(page.locator('#bk-n')).toHaveText('1');
    await expect(page.locator('#bk-n')).toBeVisible();
    // 다시 상세를 열고 [바구니 · 신청] — 상세가 닫히고 바구니 패널, 바구니 목록 먼저(입력 폼 · 종류 칩 접힘)
    await page.goto(sel(find(WA.name)));
    await expect(detail(page)).toBeVisible();
    await bReq.click();
    await expect(detail(page)).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(page.locator('#tm-name')).toBeHidden();
    await expect(panel(page).getByRole('group', { name: '새 항목 종류' })).toBeHidden();
  });

  test('[BH-dictionary-012] tmod — P2 분기 [신청하기]만(공표 · 영구 삭제 분기는 P3 배정 재검토) — 다른 탭에서 tda로 바뀐 뒤 [신청하기]: 처리하지 않고 ‘다른 탭에서 사용자가 바뀌었습니다(지금 {이름})…’ 오류 + [새로고침]', async ({ page, accountAuth }) => {
    // 새 단어 하나를 담는다(사용 중지 행은 행마다 사유가 따로 필요해 [신청하기]가 흐리다)
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    await panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: '단어', exact: true }).click();
    await page.locator('#wd-name').fill(`${M}탭전환`);
    await page.locator('#wd-abbr').fill('GYPT');
    await page.locator('#add-word').click();
    await expect(basketRows(page)).toHaveCount(1);
    await page.locator('#rq-why').fill('다른 탭 사용자 전환 시험');
    // 같은 브라우저의 다른 탭에서 tda로 다시 로그인
    const other = await page.context().newPage();
    await other.goto('/login');
    await other.getByLabel('ID', { exact: true }).fill('tda');
    await other.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, v) => {
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, testPassword());
    await other.getByRole('button', { name: '로그인', exact: true }).click();
    await other.waitForURL((u) => !u.pathname.startsWith('/login'));
    await other.close();
    let posted = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/approvals' && r.method() === 'POST') posted++;
    });
    const go = page.locator('#rq-go');
    await expect(go, `[신청하기] 흐림 이유: ${await go.getAttribute('title')}`).toBeEnabled({ timeout: 15_000 });
    await go.click();
    const t = page.getByRole('alert').filter({ hasText: '다른 탭에서 사용자가 바뀌었습니다' });
    await expect(t).toContainText(`다른 탭에서 사용자가 바뀌었습니다(지금 ${acct('tda').name}) — 새로고침한 뒤 다시 처리하세요`);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    expect(posted).toBe(0);
    await expect(basketRows(page)).toHaveCount(1);
  });
});

// ─────────────────────────── 검색 결과 목록 ───────────────────────────
test.describe('검색 결과 목록(SC-10)', () => {
  test('[BH-dictionary-028] tda — 검색어가 있으면 정확 일치 → 앞부분 일치(짧은 것 먼저) → 포함 순', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await typeSearch(page, WA.name);
    const names = page.locator('tbody tr[data-id]');
    await expect(names).toHaveCount(4);
    const got = await names.evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-id')));
    expect(got).toEqual([find(WA.name), find(WE.name), find(TERM.name), find(WF.name)].map((f) => expect.stringContaining(f.id)));
  });

  test('[BH-dictionary-025] tda — 금칙어로 찾으면 그 표준이 맨 위 · ‘‘{금칙어}’ 대신 이 표준을 쓰세요’ 빨간 글씨', async ({ page, accountAuth }) => {
    // 공통표준의 금칙어 하나를 API로 찾는다(종업원 → 직원 — 공통표준 원문)
    await open(page, accountAuth, 'tda', '/dictionary');
    await typeSearch(page, '종업원');
    const first = rowsOf(page).first();
    await expect(first).toContainText('직원');
    const note = first.getByText('‘종업원’ 대신 이 표준을 쓰세요');
    await expect(note).toBeVisible();
    const color = await note.evaluate((el) => getComputedStyle(el).color);
    const [r, g, b] = color.match(/\d+/g)!.map(Number);
    expect(r!).toBeGreaterThan(150);
    expect(g!).toBeLessThan(110);
    expect(b!).toBeLessThan(110);
  });

  test('[BH-dictionary-058] tmod — 행 표시: 상태 배지 · 진행 중이면 ‘신청 중’ 보조 · 내 신청 배지 · 종류 · 출처 · 이름 · 약어 · 도메인 · 버전 · 변경일 · 사용 여부', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    const heads = (await main(page).locator('table').first().locator('thead th').allInnerTexts()).map((h) => h.trim()).filter(Boolean);
    // 열 이름은 목업 dictionary.html 95줄 그대로(‘사용 여부’)
    expect(heads).toEqual(expect.arrayContaining(['상태', '종류', '출처', '이름', '영문약어', '도메인 / 형식', '버전', '변경일', '사용 여부']));
    const a = rowOf(page, WA.name);
    await expect(a).toContainText('유효');
    await expect(a).toContainText('단어');
    await expect(a).toContainText('기관');
    await expect(a).toContainText(WA.abbr);
    await expect(a).toContainText('V1');
    await expect(a).toContainText('안 씀');
    const b = rowOf(page, WB.name);
    await expect(b).toContainText('신청 중');
    await expect(b).toContainText('내 신청');
    const t = rowOf(page, TERM.name);
    await expect(t).toContainText('용어');
    await expect(t).toContainText(TERM.abbr);
  });

  test('[BH-dictionary-050] tmod — 빈 결과의 [‘{검색어}’ 등록 신청]: 상세가 닫히고 바구니 패널 · 용어 폼 용어명에 검색어', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WA.name)));
    await expect(detail(page)).toBeVisible();
    const q = '없는표준어지육팔';
    await typeSearch(page, q);
    await main(page).getByRole('button', { name: `‘${q}’ 등록 신청` }).click();
    await expect(detail(page)).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#tm-name')).toHaveValue(q);
  });

  test('[BH-dictionary-046] tda — [필터 초기화]: 화면에 있는 필터 조건(출처 · 상태 · 그룹 · 적용 범위 · 변경일 · 길이 · 도메인 연결 · 원본 폐기)을 실제로 바꾼 뒤 모두 처음으로, 검색어는 그대로 · 상세 닫힘', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', `/dictionary?q=${encodeURIComponent(M)}&sel=${encodeURIComponent(`word/${find(WA.name).id}`)}`);
    await expect(detail(page)).toBeVisible();
    await page.locator('#f-btn').click();
    const pop = page.getByRole('dialog', { name: '상세 필터' });
    await expect(pop).toBeVisible();
    // 목업 필터 칸(dictionary.html 403줄 clearAll): 출처 칩 · 상태 칩 data-st · 선택 칸 dg · since · flen · fdom · fscope · fcha · 체크 fdisc
    const missing: string[] = [];
    // 출처 — ‘공통’을 끈다(화면 조작)
    await pop.locator('[data-src="공통"]').click();
    await expect(page).toHaveURL(/src=/);
    await expect(pop.locator('[data-src="공통"]')).toHaveAttribute('aria-pressed', 'false');
    // 상태 칩
    const st = pop.locator('[data-st="신청 중"]');
    if (await st.count()) await st.click();
    else missing.push('상태 칩');
    // 선택 칸 — 처음 값이 아닌 두 번째 선택지로
    const selects: Array<[string, string]> = [['dg', '도메인 그룹'], ['fscope', '적용 범위'], ['since', '변경일'], ['flen', '길이'], ['fdom', '도메인 연결'], ['fcha', '제정 차수']];
    const firstVal: Record<string, string> = {};
    for (const [id, label] of selects) {
      const s = pop.locator(`#${id}`);
      if (!(await s.count())) {
        missing.push(label);
        continue;
      }
      firstVal[id] = await s.inputValue();
      await s.selectOption({ index: 1 });
      await expect(s).not.toHaveValue(firstVal[id]!);
    }
    const disc = pop.locator('#fdisc');
    if (await disc.count()) await disc.check();
    else missing.push('원본 폐기 포함');
    test.info().annotations.push({ type: '화면에 없는 필터 칸(F-305 · P3로 옮김)', description: missing.join(' · ') || '없음' });
    await expect(page.locator('#f-n')).toBeVisible();
    // [필터 초기화]
    await pop.getByRole('button', { name: '필터 초기화' }).click();
    await expect(page).not.toHaveURL(/src=/);
    await expect(pop.locator('[data-src="공통"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(pop.locator('[data-src="기관"]')).toHaveAttribute('aria-pressed', 'true');
    if (await st.count()) await expect(st).not.toHaveClass(/\bon\b/);
    for (const [id] of selects) if (firstVal[id] !== undefined) await expect(pop.locator(`#${id}`)).toHaveValue(firstVal[id]!);
    if (await disc.count()) await expect(disc).not.toBeChecked();
    await expect(page.locator('#f-n')).toHaveCount(0);
    await expect(searchBox(page)).toHaveValue(M);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(M)}`));
    await expect(detail(page)).toBeHidden();
  });

  test('[BH-dictionary-056] tda — 저장한 검색 [링크]: 그 조건 주소를 클립보드에 · ‘검색 링크를 복사했습니다 — 같은 조건으로 열립니다’', async ({ page, accountAuth, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, accountAuth, 'tda', `/dictionary?q=${encodeURIComponent(M)}&kind=word`);
    await page.locator('#ss-btn').click();
    await page.locator('#ss-name').fill('지육팔 단어');
    await page.locator('#ss-add').click();
    await page.getByRole('textbox', { name: '사전 검색' }).fill('');
    if (!(await page.locator('#ss-menu').isVisible())) await page.locator('#ss-btn').click();
    await page.getByRole('button', { name: '지육팔 단어 링크 복사' }).click();
    await expect(toastWith(page, '검색 링크를 복사했습니다 — 같은 조건으로 열립니다')).toBeVisible();
    const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(url.pathname).toBe('/dictionary');
    expect(url.searchParams.get('q')).toBe(M);
    expect(url.searchParams.get('kind')).toBe('word');
  });
});

// ─────────────────────────── 체크 칸 · 일괄 처리 막대 ───────────────────────────
test.describe('체크 칸 · 일괄 처리 막대(MD-16)', () => {
  test('[BH-dictionary-061] tmod — 기관 · 승인 · 진행 중 없음만 고를 수 있고, 공통 · 진행 중은 흐리게 + 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    await expect(ck(page, WA.name)).toBeEnabled();
    await expect(ck(page, TERM.name)).toBeEnabled();
    await expect(ck(page, WB.name)).toBeDisabled();
    await expect(ck(page, WB.name)).toHaveAttribute('title', `${pendingChg} 진행 중`);
    // 공통 항목
    await typeSearch(page, '고객');
    const commonCk = rowsOf(page).filter({ hasText: '공통' }).first().getByRole('checkbox');
    await expect(commonCk).toBeDisabled();
    await expect(commonCk).toHaveAttribute('title', '공통 표준은 신청할 수 없습니다');
  });

  test('[BH-dictionary-062][BH-dictionary-063][BH-dictionary-065] tmod — 머리 체크 칸(전체 · 중간 · 해제) · 막대 ‘{n}건 선택’ · 안내 · 숨은 선택 · [선택 해제]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    // 진행 중 신청이 없는 결과(BH-061과 따로 보려고) — ‘지육팔가’: 지육팔가 · 지육팔가나 · 용어 · 나지육팔가 4건 모두 고를 수 있다
    await typeSearch(page, WA.name);
    await expect(rowsOf(page)).toHaveCount(4);
    const all = page.getByRole('checkbox', { name: '보이는 기관 항목 모두 선택' });
    await expect(bulk(page)).toBeHidden();
    await all.check();
    await expect(bulk(page)).toBeVisible();
    await expect(bulk(page).locator('#bulk-n')).toHaveText('4건 선택');
    await expect(bulk(page)).toContainText('기관 항목만 고를 수 있습니다 · 진행 중 신청이 있는 항목은 제외');
    for (const n of [WA.name, WE.name, TERM.name, WF.name]) await expect(ck(page, n)).toBeChecked();
    await ck(page, WE.name).uncheck();
    await expect(all).toHaveJSProperty('indeterminate', true);
    await expect(bulk(page).locator('#bulk-n')).toHaveText('3건 선택');
    await all.check(); // 일부만 고른 상태에서 누르면 모두 고름
    await expect(bulk(page).locator('#bulk-n')).toHaveText('4건 선택');
    await all.uncheck();
    await expect(bulk(page)).toBeHidden();
    // 하나 고른 뒤 다른 검색 — 필터로 숨은 선택
    await ck(page, WA.name).check();
    await typeSearch(page, '고객');
    await expect(bulk(page).locator('#bulk-n')).toHaveText('1건 선택(필터로 숨은 1건 포함)');
    // 고를 행이 없으면 머리 체크 칸 흐림(공통만)
    await expect(all).toBeDisabled();
    await bulk(page).getByRole('button', { name: '선택 해제' }).click();
    await expect(bulk(page)).toBeHidden();
    await typeSearch(page, WA.name);
    await expect(ck(page, WA.name)).not.toBeChecked();
  });

  test('[BH-dictionary-066][BH-dictionary-067] tmod — [표에서 고치기] → dict-grid?mode=edit&ids, [변경 담기] 1건은 변경 폼 · 여러 건은 dict-grid', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    // 1건 [변경 담기] → 변경 폼
    await bulk(page).getByRole('button', { name: '변경 담기' }).click();
    await expect(page.locator('#chg-body')).toBeVisible();
    await expect(page.locator('#chg-body')).toContainText(WA.name);
    // 여러 건
    await page.goto('/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    await ck(page, WC.name).check();
    await bulk(page).getByRole('button', { name: '변경 담기' }).click();
    await page.waitForURL((u) => u.pathname === '/dict-grid');
    let u = new URL(page.url());
    expect(u.searchParams.get('mode')).toBe('edit');
    expect(u.searchParams.get('ids')).toContain(find(WA.name).id);
    expect(u.searchParams.get('ids')).toContain(find(WC.name).id);
    // [표에서 고치기]
    await page.goto('/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    await ck(page, TERM.name).check();
    await bulk(page).getByRole('button', { name: '표에서 고치기' }).click();
    await page.waitForURL((x) => x.pathname === '/dict-grid');
    u = new URL(page.url());
    expect(u.searchParams.get('mode')).toBe('edit');
    expect(u.searchParams.get('ids')).toContain(find(WA.name).id);
    expect(u.searchParams.get('ids')).toContain(find(TERM.name).id);
  });

  test('[BH-dictionary-069] tmod — [같은 값 일괄 변경…]: 창 · ‘{n}건 · {종류} — 공통 칸만 고를 수 있습니다’ · 바꿀 칸 = 고른 종류의 공통 편집 칸 · 값 칸 포커스', async ({ page, accountAuth }) => {
    // 목업 app.js 1100줄 EDIT_FIELDS — 바꿀 칸 = 고른 종류 편집 칸의 교집합(코드값 제외, dictionary.html 746줄 sameFields)
    // 목업 app.js 1104줄 EDIT_FIELDS 그대로 — ‘적용 범위’는 T-P3-008 · 009로 계약(after.scope) · 화면이 생겨 다시 넣었다(F-801 · T-P3-038)
    const EDIT = {
      word: ['단어명', '영문약어명', '영문명', '형식단어', '적용 범위', '설명', '이음동의어', '금칙어'],
      term: ['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명'],
      domain: ['도메인명', '물리 타입', '허용 값', '도메인그룹', '보안 속성', '법정 근거', '적용 범위', '설명'],
    };
    const inter = (...sets: string[][]) => sets[0]!.filter((f) => sets.every((s) => s.includes(f))).sort();
    const cases: Array<{ names: string[]; sub: string; want: string[] }> = [
      { names: [WA.name, WC.name], sub: '2건 · 단어 — 공통 칸만 고를 수 있습니다', want: [...EDIT.word].sort() },
      { names: [WA.name, TERM.name], sub: '2건 · 단어 · 용어 — 공통 칸만 고를 수 있습니다', want: inter(EDIT.word, EDIT.term) },
      { names: [WA.name, TERM.name, DOM.name], sub: '3건 · 단어 · 용어 · 도메인 — 공통 칸만 고를 수 있습니다', want: inter(EDIT.word, EDIT.term, EDIT.domain) },
    ];
    await open(page, accountAuth, 'tmod', '/dictionary');
    for (const c of cases) {
      await page.goto('/dictionary');
      await typeSearch(page, M);
      for (const n of c.names) {
        // 도메인은 다른 검색어로 찾아 고른다(고른 항목은 검색을 바꿔도 남는다 — BH-063)
        if (n === DOM.name) await typeSearch(page, DOM.name);
        await ck(page, n).check();
      }
      await bulk(page).getByRole('button', { name: '같은 값 일괄 변경…' }).click();
      await expect(page.locator('#mo-same')).toBeVisible();
      await expect(page.locator('#same-sub')).toHaveText(c.sub);
      await expect(page.locator('#same-v')).toBeFocused();
      const fields = (await page.locator('#same-f option').evaluateAll((os) => os.map((o) => (o.textContent ?? '').trim()))).sort();
      expect(fields, `바꿀 칸 — ${c.names.join(' + ')}`).toEqual(c.want);
      await page.keyboard.press('Escape');
    }
  });

  test('[BH-dictionary-070][BH-dictionary-071][BH-dictionary-073] tmod — 같은 값 일괄 변경 창: 방식(찾아 바꾸기만 찾을 글자) · 미리보기 · 담을 행 없음 · 규칙 제외 · 취소', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    await ck(page, WC.name).check();
    await bulk(page).getByRole('button', { name: '같은 값 일괄 변경…' }).click();
    const dlg = page.locator('#mo-same');
    await expect(dlg).toBeVisible();
    // 방식
    const modes = (await page.locator('#same-m option').allInnerTexts()).map((s) => s.trim());
    expect(modes).toEqual(['이 값으로 바꾸기', '앞에 붙이기', '뒤에 붙이기', '찾아 바꾸기']);
    await expect(page.locator('#same-find')).toBeHidden();
    await page.locator('#same-m').selectOption({ label: '찾아 바꾸기' });
    await expect(page.locator('#same-find')).toBeVisible();
    // 바뀌는 행 없음(찾을 글자가 어디에도 없음) → [바구니에 담기] 흐림 + ‘바뀌는 항목이 없습니다’
    await page.locator('#same-f').selectOption({ label: '설명' });
    await page.locator('#same-find').fill('없는글자');
    await page.locator('#same-v').fill('x');
    await expect(page.locator('#same-go')).toBeDisabled();
    await expect(page.locator('#same-prev')).toContainText('바뀌는 항목이 없습니다');
    // 이 값으로 바꾸기 — 두 행이 이름 · 지금 · 바뀐 값으로 미리보기, 배지 ‘2 · 제외 0’
    await page.locator('#same-m').selectOption({ label: '이 값으로 바꾸기' });
    await page.locator('#same-v').fill('일괄 설명');
    await expect(page.locator('#same-prev tr')).toHaveCount(2);
    await expect(page.locator('#same-prev')).toContainText(WA.name);
    await expect(page.locator('#same-prev')).toContainText('일괄 설명');
    await expect(page.locator('#same-n')).toHaveText('2');
    await expect(page.locator('#same-go')).toBeEnabled();
    // 규칙에 걸리는 값(영문약어명 — 영문 대문자 규칙 위반) → 모든 행이 걸리면 ‘모든 행이 규칙에 걸려 담을 수 없습니다’
    await page.locator('#same-f').selectOption({ label: '영문약어명' });
    await page.locator('#same-v').fill('한글약어');
    await expect(page.locator('#same-prev')).toContainText('— 제외');
    await expect(page.locator('#same-n')).toHaveText('0 · 제외 2');
    await expect(page.locator('#same-go')).toBeDisabled();
    await expect(dlg).toContainText('모든 행이 규칙에 걸려 담을 수 없습니다');
    // 이름 변경 — 사전에 이미 있는 이름(WE)으로 바꾸면 자기 자신을 뺀 사전 대조로 두 행 모두 제외(목업 samePrev 749 ~ 755 · TPG6F34-04)
    await page.locator('#same-f').selectOption({ label: '단어명' });
    await page.locator('#same-v').fill(WE.name);
    await expect(page.locator('#same-n')).toHaveText('0 · 제외 2');
    await expect(page.locator('#same-go')).toBeDisabled();
    // 자기 자신은 대조에서 빠진다 — WA 이름으로 바꾸면 WA는 바뀌지 않아 빠지고, WC만 WA와 겹쳐 제외
    await page.locator('#same-v').fill(WA.name);
    await expect(page.locator('#same-n')).toHaveText('0 · 제외 1');
    // 취소(Esc) — 창이 닫히고 바구니는 그대로
    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(page.locator('#bk-n')).toBeHidden();
    await bulk(page).getByRole('button', { name: '같은 값 일괄 변경…' }).click();
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    await expect(page.locator('#bk-n')).toBeHidden();
  });

  test('[BH-dictionary-072] tmod — 같은 값 [바구니에 담기]: 변경 행으로 담기고 사용 중지로 담긴 항목은 건너뜀 · 창 닫힘 · 선택 풀림 · 바구니 패널 · 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(page.locator('#bk-n')).toHaveText('1');
    await page.goto('/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    await ck(page, WC.name).check();
    await ck(page, WE.name).check();
    await bulk(page).getByRole('button', { name: '같은 값 일괄 변경…' }).click();
    await page.locator('#same-f').selectOption({ label: '설명' });
    await page.locator('#same-m').selectOption({ label: '이 값으로 바꾸기' });
    await page.locator('#same-v').fill('같은 값 담기');
    await page.locator('#same-go').click();
    await expect(page.locator('#mo-same')).toBeHidden();
    await expect(bulk(page)).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await expect(toastWith(page, '설명을 2건 바꾸는 변경을 바구니에 담았습니다 · 사용 중지 · 삭제로 담긴 1건 제외')).toBeVisible();
    await expect(basketRows(page)).toHaveCount(3);
    await expect(basketRow(page, WA.name)).toContainText('변경');
    await expect(basketRow(page, WE.name)).toContainText('변경');
    await expect(basketRow(page, WC.name)).toContainText('사용 중지');
  });

  test('[BH-dictionary-075] tmod — [삭제 담기]: 담을 수 있는 것만 삭제 행(참조 남은 단어는 빠지고 용어는 담김) · 바구니 패널 · ‘삭제 {n}건을 바구니에 담았습니다 …’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    await ck(page, WA.name).check();
    await ck(page, WC.name).check();
    await ck(page, TERM.name).check();
    await bulk(page).getByRole('button', { name: '삭제 담기' }).click();
    await expect(panel(page)).toBeVisible();
    await expect(toastWith(page, /^삭제 2건을 바구니에 담았습니다/)).toBeVisible();
    await expect(basketRows(page)).toHaveCount(2);
    await expect(basketRow(page, WC.name)).toContainText('삭제');
    await expect(basketRow(page, TERM.name)).toContainText('삭제');
    await expect(basketRow(page, WA.name)).toHaveCount(0);
  });

  test('[BH-dictionary-076] tmod — 참조가 남은 단어를 고르면 [삭제 담기] 설명 ‘참조가 남은 … {n}건은 삭제할 수 없어 빠집니다(사용 중지를 쓰세요)’, 모두 그러면 흐림 · 용어는 빠지지 않음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    const del = bulk(page).getByRole('button', { name: '삭제 담기' });
    // 용어만 — 모델에서 쓰든 아니든 빠지지 않는다(FB-4): 설명 없음 · 누를 수 있음
    await ck(page, TERM.name).check();
    await expect(del).toBeEnabled();
    await expect(del).not.toHaveAttribute('title', /참조가 남은/);
    await ck(page, TERM.name).uncheck();
    // 참조가 남은 단어(지육팔가 — 용어가 씀)만 → 흐림 + 설명
    await ck(page, WA.name).check();
    await expect(del).toHaveAttribute('title', /참조가 남은 단어 · 도메인 · 코드 1건은 삭제할 수 없어 빠집니다\(사용 중지를 쓰세요\)/);
    await expect(del).toBeDisabled();
    // 참조 없는 단어를 더하면 누를 수 있고 설명은 그대로
    await ck(page, WC.name).check();
    await expect(del).toBeEnabled();
    await expect(del).toHaveAttribute('title', /참조가 남은 단어 · 도메인 · 코드 1건은 삭제할 수 없어 빠집니다/);
  });

  test('[BH-dictionary-077] 사전 신청 권한 — 없는 tview · taud는 일괄 버튼 · 체크 칸 · [바구니 · 신청]이 없고, tmod는 보인다', async ({ page, accountAuth }) => {
    for (const id of ['tview', 'taud']) {
      await page.context().clearCookies();
      await open(page, accountAuth, id, '/dictionary');
      await typeSearch(page, M);
      await expect(rowsOf(page).first()).toBeVisible();
      await expect(page.getByRole('button', { name: /바구니 · 신청/ })).toHaveCount(0);
      await expect(page.getByRole('checkbox', { name: '보이는 기관 항목 모두 선택' })).toHaveCount(0);
      await expect(ck(page, WA.name)).toHaveCount(0);
      for (const b of ['표에서 고치기', '변경 담기', '같은 값 일괄 변경…', '사용 중지 담기', '삭제 담기']) await expect(page.getByRole('button', { name: b, exact: true })).toHaveCount(0);
    }
    await page.context().clearCookies();
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    await expect(page.locator('#b-req')).toBeVisible();
    await ck(page, WA.name).check();
    for (const b of ['표에서 고치기', '변경 담기', '같은 값 일괄 변경…', '사용 중지 담기', '삭제 담기']) await expect(bulk(page).getByRole('button', { name: b, exact: true })).toBeVisible();
  });
});

// ─────────────────────────── 모델에서 쓰는 용어(FB-4) ───────────────────────────
// 작업 모델 준비: tadm이 시스템을 만들고 tmod가 엑셀 정의서 가져오기 API로 TU 용어명 · 약어를 쓰는 컬럼이 든 영역 v1(작업 중)을 만든다(화면 · API만).
test.describe('모델에서 쓰는 용어 — 삭제 담기 예외(FB-4)', () => {
  let worker: ChildProcess | null = null;
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    worker = await startImportWorker();
    const adm = await apiLogin('tadm');
    try {
      const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: USE_SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: USE_SYS } });
      if (r.status() !== 201) throw new Error(`시스템 만들기 실패 ${r.status()} ${await r.text()}`);
    } finally {
      await adm.dispose();
    }
    const mod = await apiLogin('tmod');
    try {
      const xlsx = await defXlsx([{ table_name: 'GYP_USE', table_logical_name: '지육팔사용', column_name: TU.abbr, column_logical_name: TU.name, data_type: 'VARCHAR2(20)' }]);
      const up = await mod.post(`/api/v1/systems/${USE_SYS}/model-imports`, {
        headers: { 'idempotency-key': randomUUID() },
        multipart: { target: 'new_area', areaName: '지육팔사용처', file: { name: 'g6b08.xlsx', mimeType: XLSX_MIME, buffer: xlsx } },
      });
      if (up.status() !== 202) throw new Error(`가져오기 올리기 실패 ${up.status()} ${await up.text()}`);
      const id = ((await up.json()) as { id: string }).id;
      let b = { status: 'reading', rev: 0 };
      for (let i = 0; i < 60 && b.status !== 'ready'; i++) {
        await new Promise((r) => setTimeout(r, 1_000));
        b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
      }
      if (b.status !== 'ready') throw new Error(`가져오기 읽기가 끝나지 않음(${b.status})`);
      const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
      const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq: plan.planSeq } });
      if (c.status() !== 200) throw new Error(`가져오기 반영 실패 ${c.status()} ${await c.text()}`);
      // 사용처 수는 worker 판정 투영(judge)이 끝나야 잡힌다 — 반영 직후 화면을 열면 0으로 보인다. 상세 usageTotal이 잡힐 때까지 기다린다(고정 대기 없음).
      // F-822: 상한은 횟수가 아니라 전체 경과 시간 60초(응답 시간 포함) — 요청마다 남은 시간만큼만 기다린다.
      const tu = find(TU.name);
      const JUDGE_LIMIT_MS = 60_000;
      const t0 = Date.now();
      let use = 0;
      while (use === 0) {
        const left = JUDGE_LIMIT_MS - (Date.now() - t0);
        if (left <= 0) break;
        const d = await mod.get(`/api/v1/dictionary/${tu.kind}/${tu.id}`, { timeout: left });
        use = d.ok() ? (((await d.json()) as { usageTotal?: number }).usageTotal ?? 0) : 0;
        if (use === 0) await new Promise((r) => setTimeout(r, Math.min(1_000, Math.max(0, JUDGE_LIMIT_MS - (Date.now() - t0)))));
      }
      if (use === 0) throw new Error(`판정 투영 ${(Date.now() - t0) / 1000}초 뒤에도 ${TU.name} 사용처가 0(상한 ${JUDGE_LIMIT_MS / 1000}초) — 가져오기 반영이 사용처에 잡히지 않음`);
    } finally {
      await mod.dispose();
    }
  });
  test.afterAll(() => {
    stopImportWorker(worker);
    worker = null;
  });

  test('[BH-dictionary-097] tmod — 모델에서 쓰는 용어: 상세 [삭제 담기]는 흐리지 않고 풍선 ‘모델에서 쓰는 용어 — 담기 전에 영향(작업본 · 결재 중 · 확정본)을 확인합니다’, 참조 남은 단어는 흐림 + 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(TU.name)));
    const del = detail(page).getByRole('button', { name: '삭제 담기' });
    await expect(del).toBeEnabled();
    await expect(del).toHaveAttribute('title', '모델에서 쓰는 용어 — 담기 전에 영향(작업본 · 결재 중 · 확정본)을 확인합니다');
    await page.goto(sel(find(WG.name)));
    const wdel = detail(page).getByRole('button', { name: '삭제 담기' });
    await expect(wdel).toBeDisabled();
    await expect(wdel).toHaveAttribute('title', '용어 1개가 이 단어를 써서 삭제할 수 없습니다(사용 중지를 쓰세요)');
  });

  test('[BH-dictionary-075][BH-dictionary-076] tmod — 모델에서 쓰는 용어 + 참조 남은 단어를 골라 [삭제 담기]: 용어는 빠지지 않고 삭제 행으로 담기며 ‘연결 끊김 경고’, 단어만 빠짐', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, M);
    const del = bulk(page).getByRole('button', { name: '삭제 담기' });
    // 용어만 — 모델에서 써도 막지 않는다(076 · FB-4)
    await ck(page, TU.name).check();
    await expect(del).toBeEnabled();
    await expect(del).not.toHaveAttribute('title', /참조가 남은/);
    // 참조 남은 단어를 더해도 누를 수 있다(단어의 빠짐 설명은 위 BH-076 시험이 본다)
    await ck(page, WG.name).check();
    await expect(del).toBeEnabled();
    await del.click();
    await expect(panel(page)).toBeVisible();
    await expect(toastWith(page, /^삭제 1건을 바구니에 담았습니다/)).toBeVisible();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(basketRow(page, TU.name)).toContainText('삭제');
    await expect(basketRow(page, TU.name)).toContainText('연결 끊김 경고');
    await expect(basketRow(page, WG.name)).toHaveCount(0);
  });
});

test.describe('필터에 맞는 전체 고르기(BH-062 · 064)', () => {
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    const items: Item[] = Array.from({ length: BULK_N }, (_, i) => {
      const n = String(i + 1).padStart(3, '0');
      return { key: `m${n}`, kind: 'word', op: 'add', name: `${BULK}${n}`, abbr: `PRL${n}` };
    });
    await requestDict('G6B08 대량', items);
  });

  test(`[BH-dictionary-062][BH-dictionary-064] tmod — 고를 수 있는 결과 ${BULK_N}건: 머리 체크는 그린 앞 ${CAP}행만 고르고(L-10), [필터에 맞는 전체 ${BULK_N}건 고르기]가 나머지까지 고른다`, async ({ page, accountAuth }) => {
    // 510건을 세 쪽에 받아 그리고 전체 고르기까지 — 기본 30초로는 부하가 큰 실행에서 모자란다(단언은 그대로)
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod', '/dictionary');
    await typeSearch(page, BULK);
    const all = page.getByRole('checkbox', { name: '보이는 기관 항목 모두 선택' });
    // 화면은 200건씩 받아 그린 행이 CAP(500)이 될 때까지 이어 받는다 — 다 받은 뒤(받은 행 수 = 목록 data-loaded) 머리 체크를 누른다(고정 대기 없음)
    const loaded = async () => Number(await page.locator('#rows').getAttribute('data-loaded'));
    await expect.poll(loaded, { timeout: 30_000 }).toBeGreaterThanOrEqual(CAP);
    // 검색 직후 칩 건수 · 목록 조회가 이어진다 — 조회가 멎은 뒤에도 CAP 이상인지 다시 본다(다시 받는 중이면 그 사이 행 수가 줄어 있다)
    await page.waitForLoadState('networkidle');
    await expect.poll(loaded, { timeout: 30_000 }).toBeGreaterThanOrEqual(CAP);
    await all.check();
    // 머리 체크 = 화면에 그린 행(앞 500행 — 목업 dictionary.html 297 · 326 ~ 328줄) 중 고를 수 있는 것만
    await expect(bulk(page).locator('#bulk-n')).toHaveText(`${CAP}건 선택`);
    await expect(all).toBeChecked();
    const more = bulk(page).getByRole('button', { name: `필터에 맞는 전체 ${BULK_N}건 고르기` });
    await expect(more).toBeVisible();
    await more.click();
    await expect(toastWith(page, `필터에 맞는 기관 항목 ${BULK_N}건을 골랐습니다 — 화면에 그리지 않은 항목도 포함됩니다`)).toBeVisible();
    await expect(bulk(page).locator('#bulk-n')).toHaveText(`${BULK_N}건 선택`);
    await expect(more).toBeHidden();
    // 머리 체크를 풀면 모두 풀린다
    await all.uncheck();
    await expect(bulk(page)).toBeHidden();
  });
});

// ─────────────────────────── 상세 하단 ───────────────────────────
test.describe('상세 패널 하단(PN-11)', () => {
  test('[BH-dictionary-094][BH-dictionary-099] tmod — 공통 항목: ‘공통 표준은 신청할 수 없습니다’ + [복사해서 신규] → 같은 종류 폼에 값 · 이름 칸 선택 · 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    // 공통 용어 ‘고객번호’(도메인 번호V10) — 끝 단어 추천 도메인과 다른 원본이라 분석이 추천값으로 덮으면 드러난다(F-1277)
    const name = '고객번호';
    await typeSearch(page, name);
    const common = rowsOf(page).filter({ hasText: '공통' }).filter({ hasText: '용어' }).filter({ has: page.locator('td b', { hasText: new RegExp(`^${name}$`) }) }).first();
    await common.click();
    await expect(detail(page)).toBeVisible();
    await expect(detail(page)).toContainText('공통 표준은 신청할 수 없습니다');
    await detail(page).getByRole('button', { name: '복사해서 신규' }).click();
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#tm-name')).toHaveValue(name);
    await expect(page.locator('#tm-name')).toBeFocused();
    const selected = await page.locator('#tm-name').evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd]);
    expect(selected).toEqual([0, name.length]);
    await expect(toastWith(page, `‘${name}’ 값으로 새 신청을 시작합니다 — 이름을 바꾸고 [바구니에 담기]를 누르세요`)).toBeVisible();
    // 도메인 값이 그대로(목업 573줄 setTmDom(d.dom)) · 복사 직후 분석이 돈다(analyse()) — 공통 용어는 공통 단어로 분해되어 약어가 원본과 같다
    const src = (await search(name, '&kind=term&src=common')).find((f) => f.name === name) as (Found & { domainName: string | null }) | undefined;
    expect(src?.domainName, '공통 용어의 도메인').toBeTruthy();
    // 분석이 끝난 뒤(후보 · 약어가 채워진 뒤)에 도메인을 본다 — 분석 전에 보면 분석이 추천 도메인으로 덮어써도 통과한다(F-1277)
    await expect(page.locator('#tm-n')).toHaveText('후보 1');
    await expect(page.locator('#tm-cands')).toContainText(' + ');
    await expect(page.locator('#tm-abbr')).toHaveValue(src!.abbr);
    await expect(page.locator('#tm-dom')).toHaveValue(src!.domainName!);
    // 분석 결과가 그려진 다음 화면이 한 번 더 그려져도(늦게 오는 추천) 원본 도메인이 남는다
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#tm-dom')).toHaveValue(src!.domainName!);
    // 이 원본이 시험을 가르는지 — 이름을 다시 입력하면(새 분석 회차) 추천 도메인이 들어오고, 그 값은 원본 도메인과 다르다
    await page.locator('#tm-name').fill('');
    await page.locator('#tm-name').fill(name);
    await expect(page.locator('#tm-n')).toHaveText('후보 1');
    await expect(page.locator('#tm-dom')).not.toHaveValue(src!.domainName!);
  });

  test('[BH-dictionary-099] tmod — 기관 단어 [복사해서 신규]: 단어 폼에 단어명 · 약어가 채워짐', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '복사해서 신규' }).click();
    await expect(page.locator('#wd-name')).toHaveValue(WC.name);
    await expect(page.locator('#wd-abbr')).toHaveValue(WC.abbr);
    await expect(page.locator('#wd-name')).toBeFocused();
    await expect(toastWith(page, `‘${WC.name}’ 값으로 새 신청을 시작합니다`)).toBeVisible();
  });

  test('[BH-dictionary-095] tmod — 진행 중 신청이 걸린 기관 항목: ‘{신청번호} 진행 중이라 새 신청 불가’ + [복사해서 신규]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WB.name)));
    await expect(detail(page)).toContainText(`${pendingChg} 진행 중이라 새 신청 불가`);
    await expect(detail(page).getByRole('button', { name: '복사해서 신규' })).toBeVisible();
    await expect(detail(page).getByRole('button', { name: '변경 담기' })).toHaveCount(0);
  });

  test('[BH-dictionary-097] tmod — 참조가 남은 단어는 [삭제 담기] 흐림 + 이유, 모델에서 안 쓰는 용어는 흐리지 않음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WA.name)));
    const del = detail(page).getByRole('button', { name: '삭제 담기' });
    await expect(del).toBeDisabled();
    await expect(del).toHaveAttribute('title', '용어 1개가 이 단어를 써서 삭제할 수 없습니다(사용 중지를 쓰세요)');
    await page.goto(sel(find(WC.name)));
    await expect(detail(page).getByRole('button', { name: '삭제 담기' })).toBeEnabled();
    await page.goto(sel(find(TERM.name)));
    await expect(detail(page).getByRole('button', { name: '삭제 담기' })).toBeEnabled();
  });
});

// ─────────────────────────── 변경 폼 ───────────────────────────
test.describe('변경 폼(MD-15)', () => {
  test('[BH-dictionary-105] tmod — 상세 [변경 담기]: 변경 폼 머리 ‘{이름} 단어 · {ID} · V{n}’ · 안내 · 단어 편집 칸 · 칸마다 ‘지금: {값}’ · 첫 칸 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    await expect(body).toBeVisible();
    await expect(body).toContainText(`${WC.name} 단어 · ${find(WC.name).id} · V1`);
    await expect(body).toContainText('바꾸고 싶은 칸만 고치세요 — 바뀐 칸만 신청에 담깁니다.');
    await expect(chgField(page, '단어명')).toBeFocused();
    await expect(body).toContainText(`지금: ${WC.name}`);
    await expect(body).toContainText(`지금: ${WC.abbr}`);
    // 단어 편집 칸(목업 app.js 1100줄 EDIT_FIELDS.word). ‘적용 범위’는 계약에 칸이 없어 P3(F-801 · D-091 덧붙임 13) — 나머지 칸을 본다
    for (const l of ['단어명', '영문약어명', '영문명', '형식단어', '설명', '이음동의어', '금칙어']) await expect(chgField(page, l), `편집 칸 ‘${l}’`).toBeVisible();
  });

  test('[BH-dictionary-106][BH-dictionary-111] tmod — 변경 폼: 바뀐 칸 없이 반영은 ‘바뀐 칸이 없습니다’(담지 않음), 바꾼 칸 강조 · ‘바뀐 칸 {n}개’ / ‘바뀐 칸 없음’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    await expect(body).toBeVisible();
    await page.locator('#cf-ok').click();
    await expect(toastWith(page, '바뀐 칸이 없습니다')).toBeVisible();
    await expect(basketRows(page)).toHaveCount(0);
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 없음');
    await chgField(page, '설명').fill('새 설명');
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 1개');
    await expect(body.locator('.mod')).toHaveCount(1);
    await expect(body.locator('.mod')).toContainText('설명');
    await chgField(page, '영문명').fill('New Eng');
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 2개');
    await expect(body.locator('.mod')).toHaveCount(2);
    await chgField(page, '설명').fill('');
    await chgField(page, '영문명').fill('');
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 없음');
    await expect(body.locator('.mod')).toHaveCount(0);
  });

  test('[BH-dictionary-115] tmod — 변경 폼 [닫기]: 담지 않고 이전에 보던 종류의 입력 폼(처음 = 용어)으로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    await expect(body).toBeVisible();
    // 바뀐 칸 없이 반영
    await page.locator('#cf-ok').click();
    await expect(toastWith(page, '바뀐 칸이 없습니다')).toBeVisible();
    await expect(basketRows(page)).toHaveCount(0);
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 없음');
    // 칸을 바꾸면 테두리 강조 · ‘바뀐 칸 1개’
    await chgField(page, '설명').fill('새 설명');
    await expect(page.locator('#cf-n')).toHaveText('바뀐 칸 1개');
    await expect(body.locator('.mod')).toHaveCount(1);
    await expect(body.locator('.mod')).toContainText('설명');
    // [닫기] — 담지 않고 이전 종류 폼(처음 = 용어)으로
    await page.locator('#cf-cancel').click();
    await expect(body).toBeHidden();
    await expect(basketRows(page)).toHaveCount(0);
    await expect(page.locator('#tm-name'), `닫은 뒤 패널: ${(await panel(page).innerText().catch(() => '(패널 없음)')).slice(0, 300)}`).toBeVisible();
  });

  test('[BH-dictionary-107] tmod — 단어명을 바꿀 때: 같은 이름이 있으면 ‘‘{새 이름}’은 이미 있습니다’, 아니면 과거 이름 · 쓰는 용어 이름도 함께 담김 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WA.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    // 같은 종류에 같은 이름(조사는 받침에 따라 은/는 — 목업 jo)
    await chgField(page, '단어명').fill(WC.name);
    await expect(body).toContainText(new RegExp(`‘${WC.name}’(은|는|은\\(는\\)) 이미 있습니다`));
    // 새 이름 — 과거 이름 · 쓰는 용어 함께 담김
    await chgField(page, '단어명').fill(`${M}신가`);
    await expect(body).toContainText(new RegExp(`‘${WA.name}’(은|는|은\\(는\\)) 과거 이름으로 남아 검색됩니다`));
    await expect(body).toContainText(`이 단어를 쓰는 용어 1건(${TERM.name}`);
    await expect(body).toContainText('의 이름도 같은 신청에 함께 담깁니다');
  });

  test('[BH-dictionary-108] tmod — 단어 영문약어명을 바꾸면 ‘이 단어를 쓰는 용어 {n}건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: {이전 → 이후}’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WA.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    await chgField(page, '영문약어명').fill('GYPZ');
    await expect(page.locator('#chg-body')).toContainText(`이 단어를 쓰는 용어 1건의 영문약어명도 같은 신청에 함께 담깁니다 — 예: ${TERM.abbr} → GYPZ_${WB.abbr}`);
  });

  test('[BH-dictionary-114] tmod — 약어 변경 [바구니에 반영]: 단어 변경 행(영문약어명 GYPA → GYPZ만) + 쓰는 용어 변경 행 자동(영문약어명 GYPA_GYPB → GYPZ_GYPB만) · 이전 폼 · 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WA.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    await chgField(page, '영문약어명').fill('GYPZ');
    const toastSeen = toastWith(page, `‘${WA.name}’ 변경 — 칸 1개를 바구니에 반영했습니다 · 이 단어를 쓰는 용어 1건도 함께 담김`).waitFor({ timeout: 10_000 }).then(() => true, () => false);
    await page.locator('#cf-ok').click();
    await expect(basketRows(page)).toHaveCount(2);
    // 변경 행의 칸 줄 = ‘<b>{칸}</b> <span class=old-v>{전}</span> → {후}’(목업 503줄) — 바뀐 칸만, 전 · 후 값까지 정확히
    const diff = async (name: string) =>
      basketRow(page, name).locator('.caption').filter({ has: page.locator('b') }).evaluateAll((els) => els.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()));
    await expect.poll(() => diff(WA.name)).toEqual([`영문약어명 ${WA.abbr} → GYPZ`]);
    await expect.poll(() => diff(TERM.name)).toEqual([`영문약어명 ${TERM.abbr} → GYPZ_${WB.abbr}`]);
    await expect(basketRow(page, WA.name)).toContainText('변경');
    await expect(basketRow(page, TERM.name)).toContainText('변경 · 자동');
    await expect(body).toBeHidden();
    await expect(page.locator('#tm-name')).toBeVisible();
    expect(await toastSeen, '알림 ‘… 칸 1개를 바구니에 반영했습니다 · 이 단어를 쓰는 용어 1건도 함께 담김’').toBe(true);
  });

  test('[BH-dictionary-110] tmod — 형식단어를 Y로(형식단어 아닌 단어) · N으로(형식단어) 바꾸면 각각 안내 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    const body = page.locator('#chg-body');
    await chgField(page, '형식단어').selectOption('Y');
    await expect(body).toContainText('형식단어가 되면 도메인분류와 연결할 수 있습니다(도메인 그룹 · 분류 화면)');
    await page.locator('#cf-cancel').click();
    await page.goto(sel(find(WY.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    await expect(body).toContainText('지금: Y');
    await chgField(page, '형식단어').selectOption('N');
    await expect(body).toContainText('형식단어를 해제하면 이 단어로 끝나는 용어는 ‘형식단어로 끝나지 않음’ 경고를 받습니다');
  });

  test('[BH-dictionary-113] tmod — 사용 중지로 담긴 항목의 변경을 반영하면 ‘‘{이름}’은 이미 바구니에 사용 중지로 있습니다 — 먼저 빼세요’, 담지 않음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(page.locator('#bk-n')).toHaveText('1');
    await page.goto(sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '변경 담기' }).click();
    await chgField(page, '설명').fill('사용 중지와 겹침');
    await page.locator('#cf-ok').click();
    // 조사 표기(는 · 은(는), 로 · (으)로)는 갈래로 보지 않는다 — 핵심은 거부 문구와 담지 않음
    await expect(toastWith(page, new RegExp(`‘${WC.name}’(은|는|은\\(는\\)) 이미 바구니에 사용 중지(로|\\(으\\)로) 있습니다 — 먼저 빼세요`))).toBeVisible();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(basketRows(page).first()).toContainText('사용 중지');
  });
});

// ─────────────────────────── 바구니 · 신청 패널 ───────────────────────────
test.describe('바구니 · 신청 패널(PN-12)', () => {
  test('[BH-dictionary-116][BH-dictionary-117] tmod — ?basket=1: 제목 · [× 닫기] 풍선 · 비었을 때 ‘바구니가 비어 있습니다’ · 담은 뒤 ‘자동 저장됨 · {시각} …’, 종류 칩(처음은 용어)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    const p = panel(page);
    await expect(p).toBeVisible();
    await expect(p.getByRole('heading', { name: '바구니 · 신청하기' })).toBeVisible();
    const close = p.getByRole('button', { name: '바구니 닫기 — 담은 항목은 그대로' });
    await expect(close).toHaveAttribute('title', '바구니 닫기 — 담은 항목은 그대로');
    await expect(page.locator('#bk-saved')).toHaveText('바구니가 비어 있습니다');
    // 종류 칩 — 처음은 용어, 누르면 그 폼
    const kinds = p.getByRole('group', { name: '새 항목 종류' });
    for (const k of ['단어', '도메인', '용어', '엔터티 용어', '코드 · 코드값']) await expect(kinds.getByRole('button', { name: k, exact: true })).toBeVisible();
    await expect(kinds.getByRole('button', { name: '용어', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#tm-name')).toBeVisible();
    await kinds.getByRole('button', { name: '단어', exact: true }).click();
    await expect(page.locator('#wd-name')).toBeVisible();
    await expect(page.locator('#tm-name')).toBeHidden();
    await kinds.getByRole('button', { name: '엔터티 용어', exact: true }).click();
    await expect(page.locator('#en-name')).toBeVisible();
    await kinds.getByRole('button', { name: '도메인', exact: true }).click();
    await expect(page.locator('#dm-name')).toBeVisible();
    await kinds.getByRole('button', { name: '코드 · 코드값', exact: true }).click();
    await expect(page.locator('#cd-name')).toBeVisible();
    // 하나 담으면 저장 상태
    await kinds.getByRole('button', { name: '단어', exact: true }).click();
    await page.locator('#wd-name').fill(`${M}새말`);
    await page.locator('#wd-abbr').fill('GYPN');
    await page.locator('#add-word').click();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(page.locator('#bk-saved')).toHaveText(/^자동 저장됨 · .+ · 다른 화면에서 담은 항목도 여기 모입니다$/);
    await close.click();
    await expect(p).toBeHidden();
    await expect(page.locator('#bk-n')).toHaveText('1');
  });

  test('[BH-dictionary-118] tmod — ‘새 항목 적용 범위’: 기관 공통 · 시스템 선택지와 안내, 시스템을 고르면 새로 담는 단어의 적용 범위가 됨', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    const scope = page.getByLabel('새 항목 적용 범위');
    await expect(scope).toBeVisible();
    await expect(panel(page)).toContainText('기관 사전은 하나 — 시스템 전용 항목도 이름 · 약어는 기관 전체에서 겹칠 수 없습니다');
    // 시스템 선택지는 시스템 목록 응답을 받은 뒤 채워진다 — 선택지 수로 기다린다(고정 대기 없음)
    await expect.poll(() => scope.locator('option').count()).toBeGreaterThan(1);
    const opts = (await scope.locator('option').allInnerTexts()).map((s) => s.trim());
    expect(opts[0]).toBe('기관 공통');
    expect(opts.length).toBeGreaterThan(1);
    const sys = opts[1]!;
    await scope.selectOption({ label: sys });
    await panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: '단어', exact: true }).click();
    await page.locator('#wd-name').fill(`${M}범위`);
    await page.locator('#wd-abbr').fill('GYPS');
    await page.locator('#add-word').click();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(toastWith(page, `적용 범위 ${sys}`)).toBeVisible();
    // 저장된 바구니를 다시 연다(새로 고침) — 행에 ‘{시스템} 전용’(목업 506줄)이 남아 있어야 한다
    await page.reload();
    await page.waitForLoadState('networkidle');
    if (!(await panel(page).isVisible())) await page.locator('#b-req').click();
    await expect(basketRows(page)).toHaveCount(1);
    await expect(basketRow(page, `${M}범위`)).toContainText(`${sys} 전용`);
  });

  test('[BH-dictionary-119] tmod — 바구니에 항목이 있으면 ?basket=1은 폼을 접고 [＋ 새 항목 쓰기 …] → 누르면 폼 · 첫 칸 포커스, 비었으면 폼이 바로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    await expect(page.locator('#tm-name')).toBeVisible();
    await expect(page.getByRole('button', { name: /새 항목 쓰기/ })).toBeHidden();
    await page.goto(sel(find(WC.name)));
    await detail(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(page.locator('#bk-n')).toHaveText('1');
    await page.goto('/dictionary?basket=1');
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('#tm-name')).toBeHidden();
    const nb = page.getByRole('button', { name: '새 항목 쓰기 (단어 · 도메인 · 용어 · 엔터티 용어 · 코드)' });
    await expect(nb).toBeVisible();
    await expect(panel(page)).toContainText('바구니 1');
    await nb.click();
    await expect(page.locator('#tm-name')).toBeVisible();
    await expect(page.locator('#tm-name')).toBeFocused();
  });

  test('[BH-dictionary-120] tmod — ?req=domain: 바구니 패널이 열리고 도메인 폼이 선택됨', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?req=domain');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: '도메인', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#dm-name')).toBeVisible();
    await expect(page.locator('#tm-name')).toBeHidden();
  });
});

// ─────────────────────────── 용어 폼 분석 ───────────────────────────
test.describe('용어 폼 분석(MD-04)', () => {
  test('[BH-dictionary-121] tmod — 용어명 입력: 0.5초 전에는 ‘분석 중…’ · 약어 빈칸 · 결과 없음, 0.5초 멈춘 뒤 분석 결과 · 약어, 비우면 결과 · 약어가 지워짐', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    // 0.5초 경계를 실제 시간과 무관하게 보려고 페이지 시계를 멈춰 둔다(목업 655줄 setTimeout(analyse, 500))
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1_000);
    const name = page.locator('#tm-name');
    await name.fill(TERM.name);
    await expect(page.locator('#tm-n')).toHaveText('분석 중…');
    await expect(page.locator('#tm-abbr')).toHaveValue('');
    await page.clock.runFor(400);
    // 400ms — 아직 분석 전
    await expect(page.locator('#tm-n')).toHaveText('분석 중…');
    await expect(page.locator('#tm-abbr')).toHaveValue('');
    await expect(page.locator('#tm-cands')).not.toContainText(TERM.abbr);
    await page.clock.runFor(200);
    // 600ms — 분석 끝
    await expect(page.locator('#tm-n')).toHaveText('후보 1');
    await expect(page.locator('#tm-abbr')).toHaveValue(TERM.abbr);
    await name.fill('');
    await page.clock.runFor(600);
    await expect(page.locator('#tm-abbr')).toHaveValue('');
    await expect(page.locator('#tm-cands')).toHaveText('');
    await expect(page.locator('#tm-n')).toHaveText('—');
  });

  test('[BH-dictionary-122] tmod — 분석 결과: ‘단어 + 단어’ · 약어 · ‘후보 1’ + 체크 아이콘, 1음절은 ‘? 의심 · 1음절’, 미등록 단어는 빨간 ‘{단어}?’ · ‘미등록 단어’, 승인 전 · 바구니 새 단어 표시', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?basket=1');
    const name = page.locator('#tm-name');
    const cands = page.locator('#tm-cands');
    // 정상 — 구분자 ‘ + ’ · 체크 아이콘(목업 dictionary.html 646 · 648줄 · app.js 2571 아이콘 check)
    await name.fill(TERM.name);
    await expect(page.locator('#tm-n')).toHaveText('후보 1');
    await expect(cands.locator('.cand .grow')).toHaveText(`${WA.name} + ${WB.name}`);
    await expect(cands.locator('.cand .mono')).toHaveText(TERM.abbr);
    await expect(cands.locator('[data-ic="check"]')).toHaveCount(1);
    // 1음절 단어(공통 ‘수’)로 분해되면 ‘? 의심 · 1음절’ 배지(체크 대신). ‘명’ · ‘자’는 의심에서 뺀다(목업 app.js 1641줄 decompose sus)
    await name.fill(`${WA.name}수`);
    await expect(cands.locator('.cand .grow')).toHaveText(`${WA.name} + 수`);
    await expect(cands).toContainText('? 의심 · 1음절');
    await expect(cands.locator('[data-ic="check"]')).toHaveCount(0);
    // 승인 전 단어(진행 중 추가 신청)
    await name.fill(`${WA.name}${WP.name}`);
    await expect(cands).toContainText(`${WP.name}(승인 전 · ${pendingAdd})`);
    await expect(cands).toContainText('구성 단어 승인 전');
    // 미등록 단어
    await name.fill(`${WA.name}뷁뷁`);
    await expect(cands).toContainText('뷁뷁?');
    await expect(cands).toContainText('미등록 단어');
    const bad = cands.getByText('뷁뷁?', { exact: false }).first();
    const color = await bad.evaluate((el) => getComputedStyle(el).color);
    const [r, g] = color.match(/\d+/g)!.map(Number);
    expect(r!).toBeGreaterThan(150);
    expect(g!).toBeLessThan(110);
    // 바구니에 담은 새 단어는 아는 단어로
    await panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: '단어', exact: true }).click();
    await page.locator('#wd-name').fill('뷁뷁');
    await page.locator('#wd-abbr').fill('BWK');
    await page.locator('#add-word').click();
    await expect(basketRows(page)).toHaveCount(1);
    await panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: '용어', exact: true }).click();
    await page.locator('#tm-name').fill(`${WA.name}뷁뷁`);
    await expect(cands).toContainText('뷁뷁(바구니)');
    await expect(cands).not.toContainText('미등록 단어');
  });
});
