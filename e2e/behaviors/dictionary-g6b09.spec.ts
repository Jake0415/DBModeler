// P2 끝 관문 보강(T-P2-G6B09 · D-069) — 표준 사전 등록 신청 패널(바구니 · 입력 폼 · 신청 · 초안 · 보완 신청) 동작 E2E.
// 기대 = 목업 docs/ux/mockups/dictionary.html(+ assets/app.js checkItem) · 동작 목록 docs/impl/trace/behaviors/dictionary.json. 구현에서 기대를 베끼지 않는다.
// 시험 데이터는 화면 · API로만 만든다(DB 직접 쓰기 없음). 파일 시작에 worktree DB를 시드 TEMPLATE으로 되돌린다(behaviors = chromium-db 프로젝트, 차례로).
import { expect, type Browser, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

// ───────── 도우미 ─────────
type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
function account(id: string) {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
}
async function loginAs(page: Page, auth: Login, id: string) {
  await page.context().clearCookies();
  await auth.login(account(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
/** 새 브라우저 문맥(다른 계정 · 다른 사람)으로 로그인한 화면 */
async function pageAs(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const p = await ctx.newPage();
  const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD!;
  await p.goto('/login');
  await p.getByLabel('ID', { exact: true }).fill(id);
  await p.getByLabel('비밀번호', { exact: true }).fill(password);
  await p.getByRole('button', { name: '로그인', exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return p;
}

const panelOf = (p: Page) => p.getByRole('complementary', { name: '바구니 · 신청하기' });
const rowsOf = (p: Page) => p.locator('#q-body tr[data-key]');
const toastOf = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text });
const formOf = (p: Page, k: 'word' | 'domain' | 'term' | 'entity') => panelOf(p).locator(`.rq-form[data-rq="${k}"]`);
const focusedId = (p: Page) => p.evaluate(() => document.activeElement?.id ?? '');

async function openPanel(p: Page, query = '') {
  await p.goto(`/dictionary?basket=1${query}`);
  await expect(panelOf(p)).toBeVisible();
}
async function chip(p: Page, k: 'word' | 'domain' | 'term' | 'entity') {
  await panelOf(p).locator(`button.chip[data-rq="${k}"]`).click();
  await expect(formOf(p, k)).toBeVisible();
}
type WordIn = { name: string; abbr: string; eng?: string; fmt?: 'Y' | 'N'; syn?: string; forbid?: string; desc?: string };
async function fillWord(p: Page, w: WordIn) {
  await chip(p, 'word');
  await p.locator('#wd-name').fill(w.name);
  await p.locator('#wd-abbr').fill(w.abbr);
  if (w.eng !== undefined) await p.locator('#wd-eng').fill(w.eng);
  if (w.fmt) await p.locator('#wd-fmt').selectOption(w.fmt);
  if (w.syn !== undefined) await p.locator('#wd-syn').fill(w.syn);
  if (w.forbid !== undefined) await p.locator('#wd-forbid').fill(w.forbid);
  if (w.desc !== undefined) await p.locator('#wd-desc').fill(w.desc);
}
/** 단어를 폼으로 담고 바구니 행이 늘었는지 확인 */
async function addWord(p: Page, w: WordIn) {
  const before = await rowsOf(p).count();
  await fillWord(p, w);
  await p.locator('#add-word').click();
  await expect(rowsOf(p)).toHaveCount(before + 1);
}
const rowOf = (p: Page, name: string) => rowsOf(p).filter({ hasText: name });
/** 시험 준비용 초안 보관 — 이름 상자(목업)가 뜨면 [보관], 뜨지 않으면 그대로(이름 상자 자체는 BH-204 · 205가 따로 확인). 바구니가 비워졌는지만 본다 */
async function saveDraft(p: Page) {
  await p.locator('#dr-save').click();
  const box = p.getByLabel('초안 이름');
  if (await box.waitFor({ state: 'visible', timeout: 1_500 }).then(() => true, () => false)) await panelOf(p).getByRole('button', { name: '보관', exact: true }).click();
  await expect(rowsOf(p)).toHaveCount(0);
}

/** API로 사전 신청 문서를 만든다(tmod 등 dict.request 계정의 화면 세션) — 문서 ID */
type ReqItem = { key: string; kind: string; op: string; name: string; abbr?: string; dom?: string; parts?: string[]; itemId?: string; itemVer?: number; after?: Record<string, unknown> };
async function createDoc(p: Page, title: string, items: ReqItem[]): Promise<string> {
  const res = await p.request.post('/api/v1/approvals', {
    headers: { 'idempotency-key': `g6b09-${Date.now()}-${Math.random().toString(36).slice(2)}` },
    data: { type: 'dict', basket: `g6b09-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title, why: '보강 시험 데이터', items },
  });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}
async function docOf(p: Page, id: string): Promise<{ id: string; rev?: number; ver?: number; version?: number; step: string; title: string; why?: string } & Record<string, unknown>> {
  const r = await p.request.get(`/api/v1/approvals/${id}`);
  expect(r.status(), await r.text()).toBe(200);
  return r.json();
}
/** 결재 문서에서 신청 시점 경고 목록(목업 warnAtSubmit — [{ name, problems }])을 찾는다. 이름은 구현마다 달라 ‘warn’이 든 배열 칸을 본다 */
function findWarnAtSubmit(doc: Record<string, unknown>): Array<{ name: string; problems: string[] }> | null {
  for (const [k, v] of Object.entries(doc)) {
    if (/warn/i.test(k) && Array.isArray(v)) {
      return v.map((x: Record<string, unknown>) => ({
        name: String(x.name ?? x.item ?? ''),
        problems: (Array.isArray(x.problems) ? x.problems : [x.msg ?? x.problem ?? '']).map((m: unknown) => (typeof m === 'string' ? m : String((m as { msg?: string }).msg ?? ''))),
      }));
    }
  }
  return null;
}
const verOf =(d: { rev?: number; ver?: number; version?: number }) => String(d.rev ?? d.ver ?? d.version ?? 1);
async function approve(p: Page, id: string) {
  const d = await docOf(p, id);
  const r = await p.request.post(`/api/v1/approvals/${id}/approve`, { headers: { 'if-match': verOf(d) }, data: {} });
  expect(r.status(), await r.text()).toBe(200);
}
async function reject(p: Page, id: string, why: string) {
  const d = await docOf(p, id);
  const r = await p.request.post(`/api/v1/approvals/${id}/reject`, { headers: { 'if-match': verOf(d) }, data: { why } });
  expect(r.status(), await r.text()).toBe(200);
}
/**
 * 지금까지의 내 반려 항목을 이 브라우저가 이미 돌려받은 것으로 둔다(T-P3-049) — 시험마다 새 브라우저라, 준비로 만든 반려 문서의 항목이
 * 사전 화면을 열 때마다 바구니로 돌아와(BH-approvals-127 — 제품 동작 그대로) 바구니 수를 세는 시험에 섞인다.
 */
async function markReturned(p: Page, uid: string) {
  const r = await p.request.get('/api/v1/approvals?box=mine&type=dict&limit=200');
  expect(r.status(), await r.text()).toBe(200);
  const marks: Record<string, { rev: number; keys: string[] }> = {};
  for (const { id } of ((await r.json()) as { items: Array<{ id: string }> }).items) {
    const d = (await docOf(p, id)) as unknown as { rev: number; step: string; items: Array<{ key: string; status: string }> };
    const keys = d.items.filter((x) => d.step === 'rejected' || x.status === 'rejected').map((x) => x.key);
    if (keys.length) marks[id] = { rev: d.rev, keys };
  }
  await p.evaluate(([k, v]) => localStorage.setItem(k!, v!), [`neodb-basket-restored:${uid}`, JSON.stringify(marks)]);
}
async function findId(p: Page, kind: string, name: string): Promise<string> {
  const r = await p.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(name)}`);
  expect(r.status()).toBe(200);
  const body = (await r.json()) as { items: Array<{ id: string; kind: string; name: string }> };
  const hit = body.items.find((x) => x.name === name && x.kind === kind);
  if (!hit) throw new Error(`사전에 없음: ${kind} ${name} — ${JSON.stringify(body).slice(0, 300)}`);
  return hit.id;
}
/** 신청 검사 API(결재 단계 · 신청 때와 같은 판정) — 항목 하나의 문제 문구들 */
async function checkMsgs(p: Page, item: Record<string, unknown>): Promise<Array<{ msg: string; lvl: string }>> {
  const r = await p.request.post('/api/v1/dictionary/check', { data: { items: [{ key: 'k1', ...item }] } });
  expect(r.status(), await r.text()).toBe(200);
  const body = (await r.json()) as { results: Array<{ key: string; problems: Array<{ msg: string; lvl: string }> }> };
  return body.results[0]!.problems;
}

// ───────── 용어 폼 ─────────
test.describe('용어 폼(tmod — dict.request 모델러)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
    await chip(page, 'term');
  });

  test('[BH-dictionary-123] 분석 결과에 미등록 단어 — ‘사전에 없는 단어입니다 — 단어부터 신청하세요.’ · 확인 필요 배지 · 약어 비움', async ({ page }) => {
    await page.locator('#tm-name').fill('고객뷁뷁');
    const form = formOf(page, 'term');
    await expect(form).toContainText(/‘[^’]*뷁[^’]*’(은|는) 사전에 없는 단어입니다 — 단어부터 신청하세요\./, { timeout: 5_000 });
    await expect(form.getByText('확인 필요', { exact: true })).toBeVisible();
    await expect(page.locator('#tm-abbr')).toHaveValue('');
  });

  test('[BH-dictionary-125] 분석이 끝나면 끝 단어로 도메인 추천(일자 · 명 · ID · 코드 · 내용 · 금액 · 순번 · 여부 · 그 밖 → 명V100)', async ({ page }) => {
    const cases: Array<[string, string]> = [
      ['주문일자', '연월일C8'], ['고객명', '명V100'], ['고객ID', 'ID V10'], ['주문코드', '코드C2'], ['처리내용', '내용V1000'],
      ['주문금액', '금액N15'], ['처리순번', '일련번호N10'], ['주문여부', '여부C1'], ['고객경로', '명V100'],
    ];
    for (const [name, dom] of cases) {
      await page.locator('#tm-name').fill(name);
      await expect(page.locator('#tm-dom'), name).toHaveValue(dom, { timeout: 5_000 });
      await expect(page.locator('#tm-dom option:checked'), name).toHaveText(dom);
    }
    // 분석이 끝나면 약어도 정해진다(분해 결과 — 목업 analyse: 구성 단어 약어를 _로 결합)
    await page.locator('#tm-name').fill('주문일자');
    await expect(page.locator('#tm-abbr')).toHaveValue('ORDR_YMD', { timeout: 5_000 });
  });

  test('[BH-dictionary-126] 분석이 안 끝났거나 분해할 수 없을 때 [바구니에 담기] — 오류 알림, 담지 않음', async ({ page }) => {
    await page.locator('#tm-name').fill('고객뷁뷁');
    await page.waitForTimeout(1_200);
    await page.locator('#add-term').click();
    await expect(toastOf(page, '용어명을 바꾼 뒤 분석이 끝나지 않았거나 분해할 수 없습니다 — 분석 결과를 확인하세요')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });
});

// ───────── 입력 폼 공통 · 단어 폼 ─────────
test.describe('입력 폼 공통 · 단어 폼(tmod)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
  });

  test('[BH-dictionary-127] 단어명이 비면 ‘단어명을 입력하세요’ + 단어명 칸 오류 표시 · 포커스', async ({ page }) => {
    await chip(page, 'word');
    await page.locator('#add-word').click();
    await expect(toastOf(page, '단어명을 입력하세요')).toBeVisible();
    await expect(page.locator('#wd-name')).toHaveAttribute('aria-invalid', 'true');
    expect(await focusedId(page)).toBe('wd-name');

    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-127] 용어명이 비면 ‘용어명을 입력하세요’ + 용어명 칸 오류 표시 · 포커스', async ({ page }) => {
    await chip(page, 'term');
    await page.locator('#add-term').click();
    await expect(toastOf(page, '용어명을 입력하세요')).toBeVisible();
    await expect(page.locator('#tm-name')).toHaveAttribute('aria-invalid', 'true');
    expect(await focusedId(page)).toBe('tm-name');
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-127] 엔터티명이 비면 ‘엔터티명을 입력하세요’ + 엔터티명 칸 오류 표시 · 포커스', async ({ page }) => {
    await chip(page, 'entity');
    await page.locator('#add-entity').click();
    await expect(toastOf(page, '엔터티명을 입력하세요')).toBeVisible();
    await expect(page.locator('#en-name')).toHaveAttribute('aria-invalid', 'true');
    expect(await focusedId(page)).toBe('en-name');
    await expect(rowsOf(page)).toHaveCount(0);
  });

  // D-091 덧붙임 13 — 코드 · 코드값 신청 폼(T-P3-903에서 fixme를 풀었다)
  test('[BH-dictionary-127] 코드명이 비면 ‘코드명을 입력하세요’ + 코드명 칸 오류 표시 · 포커스(목업 코드 폼 cd-name)', async ({ page }) => {
    await expect(panelOf(page).locator('button.chip[data-rq="code"]')).toBeVisible(); // 목업 ‘코드 · 코드값’ 종류
    await panelOf(page).locator('button.chip[data-rq="code"]').click();
    await page.locator('#add-code').click();
    await expect(toastOf(page, '코드명을 입력하세요')).toBeVisible();
    await expect(page.locator('#cd-name')).toHaveAttribute('aria-invalid', 'true');
    expect(await focusedId(page)).toBe('cd-name');
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-127] 도메인 길이가 비면 ‘도메인 규격이 올바르지 않습니다 — 길이는 1 이상 정수’ + 길이 칸 오류 표시 · 포커스', async ({ page }) => {
    await chip(page, 'domain');
    await page.locator('#dm-type').selectOption('V');
    await page.locator('#dm-len').fill('');
    await page.locator('#add-domain').click();
    await expect(toastOf(page, '도메인 규격이 올바르지 않습니다 — 길이는 1 이상 정수')).toBeVisible();
    await expect(page.locator('#dm-len')).toHaveAttribute('aria-invalid', 'true');
    expect(await focusedId(page)).toBe('dm-len');
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-129] 같은 종류 · 이름이 이미 바구니에 있으면 ‘이미 바구니에 있습니다’, 담지 않음', async ({ page }) => {
    await addWord(page, { name: '시험중복말', abbr: 'ZQDB' });
    await fillWord(page, { name: '시험중복말', abbr: 'ZQDB' });
    await page.locator('#add-word').click();
    await expect(toastOf(page, '‘시험중복말’은 이미 바구니에 있습니다')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(1);
  });

  test('[BH-dictionary-130] 같은 이름이 공통 사전에 있으면 ‘이미 공통 사전에 있습니다({ID}) — 공통 표준을 쓰세요’', async ({ page }) => {
    await fillWord(page, { name: '고객', abbr: 'CUSTQ' });
    await page.locator('#add-word').click();
    await expect(toastOf(page, /‘고객’은 이미 공통 사전에 있습니다\([^)]+\) — 공통 표준을 쓰세요/)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-132] 검사를 통과해 담으면 신규 행 · 폼 비움 · 첫 칸 포커스 · ‘을 바구니에 담았습니다’', async ({ page }) => {
    await addWord(page, { name: '시험담말', abbr: 'ZQDM', eng: 'Test Put' });
    await expect(rowOf(page, '시험담말')).toContainText('신규 · 단어');
    await expect(rowOf(page, '시험담말')).toContainText('ZQDM');
    await expect(page.locator('#wd-name')).toHaveValue('');
    await expect(page.locator('#wd-abbr')).toHaveValue('');
    await expect(page.locator('#wd-eng')).toHaveValue('');
    expect(await focusedId(page)).toBe('wd-name');
    // 공통 범위 항목 — 알림 뒷부분(적용 범위)은 시스템 전용일 때만
    await expect(toastOf(page, /^‘시험담말’을 바구니에 담았습니다$/)).toBeVisible();
  });

  test('[BH-dictionary-133] 폼에 입력하고 담지 않은 채 떠나면 떠나기 확인, 담은 뒤에는 확인 없음', async ({ page }) => {
    // 담은 뒤(폼이 비워짐) — 확인 없음
    const ctx = page.context();
    const p2 = await ctx.newPage();
    await openPanel(p2);
    await addWord(p2, { name: '시험떠말', abbr: 'ZQTM' });
    let asked2 = false;
    p2.on('dialog', (d) => {
      asked2 = true;
      void d.accept();
    });
    await p2.close({ runBeforeUnload: true });
    await expect.poll(() => p2.isClosed()).toBe(true);
    expect(asked2).toBe(false);

    // 입력만 하고 떠남 — 브라우저 떠나기 확인
    await chip(page, 'word');
    await page.locator('#wd-name').click();
    await page.locator('#wd-name').pressSequentially('시험안담말');
    const dialog = page.waitForEvent('dialog', { timeout: 5_000 });
    await page.close({ runBeforeUnload: true });
    const d = await dialog;
    expect(d.type()).toBe('beforeunload');
    await d.accept();
  });

  test('[BH-dictionary-135] 형식단어 ‘예’면 도메인 그룹 · 분류 안내와 링크, ‘아니오’면 숨김', async ({ page }) => {
    await chip(page, 'word');
    const note = formOf(page, 'word').getByText(/형식단어를 도메인분류에 잇는 일은/);
    await page.locator('#wd-fmt').selectOption('Y');
    await expect(note).toBeVisible();
    await expect(note).toContainText('연결 형식단어');
    await expect(note).toContainText('같은 신청에 함께 담으면 순서대로 반영');
    await expect(formOf(page, 'word').getByRole('link', { name: '도메인 그룹 · 분류' })).toBeVisible();
    await page.locator('#wd-fmt').selectOption('N');
    await expect(note).toBeHidden();
  });

  test('[BH-dictionary-136] 약어 3자 이상 · 앞 4자가 겹치는 다른 단어 약어가 있으면 ‘비슷한 표준이 있습니다’ 경고', async ({ page }) => {
    await fillWord(page, { name: '시험새말', abbr: 'CUSTO' });
    await expect(formOf(page, 'word')).toContainText(/비슷한 표준이 있습니다: .+ CUST[A-Z0-9_]*\(공통\)\. 같은 뜻이면 기존 단어를 쓰세요\. 다르면 바구니에서 중복 허용 사유를 적습니다\./);
    // 약어가 겹치지 않으면 경고가 없다
    await page.locator('#wd-abbr').fill('ZQXQ');
    await expect(formOf(page, 'word').getByText('비슷한 표준이 있습니다')).toBeHidden();
  });

  test('[BH-dictionary-137] 막는 규칙에 걸리면 폼 아래 빨간 글씨로 바로(단어명이 있을 때만, 여러 개는 ‘ · ’)', async ({ page }) => {
    await fillWord(page, { name: '시험말', abbr: 'CUST' });
    const err = page.locator('#wd-err');
    await expect(err).toContainText(/약어 CUST를 .고객.(이|가) 씀/);
    // 단어명이 없으면 보이지 않는다
    await page.locator('#wd-name').fill('');
    await expect(err).toHaveText('');
    // 여러 규칙 — 금칙어(‘패스’ = 공통 ‘경로’의 금칙어) + 약어 겹침
    await page.locator('#wd-name').fill('패스');
    await expect(err).toContainText(/금칙어 — .경로.을\(를\) 쓰세요 · 약어 CUST를|약어 CUST를 .고객.(이|가) 씀 · 금칙어/);
  });

  test('[BH-dictionary-139] 다른 단어가 쓰는 영문약어명 — 입력 중 ‘약어 {X}를 ‘{단어}’가 씀’, 담을 때 막힘(같은 바구니의 새 단어와 겹쳐도)', async ({ page }) => {
    const err = page.locator('#wd-err');
    await fillWord(page, { name: '시험말', abbr: 'CUST' });
    await page.locator('#add-word').click();
    await expect(toastOf(page, '영문약어명 CUST는 다른 단어(고객)가 씁니다 — 다른 약어를 쓰세요')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
    // 같은 바구니의 새 단어와 겹침
    await addWord(page, { name: '시험가말', abbr: 'ZQGA' });
    await fillWord(page, { name: '시험나말', abbr: 'ZQGA' });
    await expect(err).toContainText(/약어 ZQGA를 .시험가말.(이|가) 씀/);
    await page.locator('#add-word').click();
    await expect(rowsOf(page)).toHaveCount(1);
  });

  test('[BH-dictionary-138] 영문약어명이 비면 입력 중 ‘영문약어명이 비어 있음’, 담을 때 ‘영문약어명을 입력하세요’ + 약어 칸 포커스', async ({ page }) => {
    await fillWord(page, { name: '시험빈말', abbr: '' });
    await expect(page.locator('#wd-err')).toContainText('영문약어명이 비어 있음');
    await page.locator('#add-word').click();
    await expect(toastOf(page, '영문약어명을 입력하세요')).toBeVisible();
    expect(await focusedId(page)).toBe('wd-abbr');
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-140] 단어명이 다른 단어의 금칙어면 ‘금칙어 — ‘{표준 단어}’을(를) 쓰세요’ 막힘', async ({ page }) => {
    await fillWord(page, { name: '패스', abbr: 'PSSQ' });
    await expect(page.locator('#wd-err')).toContainText(/금칙어 — .경로.을\(를\) 쓰세요/);
    await page.locator('#add-word').click();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-141] 이음동의어 · 금칙어가 다른 단어의 이름 · 금칙어와 같으면 ‘다른 단어와 겹침’ 막힘', async ({ page }) => {
    await fillWord(page, { name: '시험동말', abbr: 'ZQDN', syn: '고객' });
    await expect(page.locator('#wd-err')).toContainText(/동의어 · 금칙어 .고객.가 다른 단어와 겹침/);
    await page.locator('#wd-syn').fill('');
    await page.locator('#wd-forbid').fill('디폴트'); // 공통 ‘기본’의 금칙어
    await expect(page.locator('#wd-err')).toContainText(/동의어 · 금칙어 .디폴트.가 다른 단어와 겹침/);
    await page.locator('#add-word').click();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-142] 입력 중 같은 이름이 사전 · 같이 담는 행에 있으면 막는 문구', async ({ page }) => {
    await fillWord(page, { name: '고객', abbr: 'CUSTQ' });
    await expect(page.locator('#wd-err')).toContainText(/같은 이름이 사전에 있음\([^)]+\) — 변경으로/);
    await page.locator('#wd-name').fill('');
    await addWord(page, { name: '시험배말', abbr: 'ZQBM' });
    await fillWord(page, { name: '시험배말', abbr: 'ZQBN' });
    await expect(page.locator('#wd-err')).toContainText('같이 작성 중인 행과 이름이 겹침');
  });
});

// ───────── 도메인 폼 ─────────
test.describe('도메인 폼(tmod)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
    await chip(page, 'domain');
  });
  const optTexts = (p: Page, id: string) => p.locator(`#${id} option`).allInnerTexts();
  /** 그룹 · 분류 고르기 — 목업은 선택 목록(144가 따로 확인), 칸 값만 정하면 되는 시험은 입력 방식이 달라도 같은 값을 넣는다 */
  const pick = async (p: Page, id: string, label: string) => {
    const el = p.locator(`#${id}`);
    if ((await el.evaluate((x) => x.tagName)) === 'SELECT') {
      const opts = await optTexts(p, id);
      await el.selectOption({ index: opts.findIndex((t) => t === label || t.startsWith(`${label} `)) });
    } else await el.fill(label);
  };

  test('[BH-dictionary-144] 도메인 그룹(기본 ‘코드’)을 고르면 도메인분류 목록이 그 그룹의 사용 분류로 바뀜', async ({ page }) => {
    const grp = page.locator('#dm-grp');
    await expect(grp.locator('option:checked')).toHaveText('코드');
    const codeCls = (await optTexts(page, 'dm-fw')).join('|');
    expect(codeCls).toContain('코드');
    expect(codeCls).toContain('여부');
    await grp.selectOption({ label: '금액' });
    await expect.poll(async () => (await optTexts(page, 'dm-fw')).join('|')).toContain('요금');
    const amt = (await optTexts(page, 'dm-fw')).join('|');
    for (const c of ['가격', '금액', '비용']) expect(amt).toContain(c);
    expect(amt).not.toContain('여부');
  });

  test('[BH-dictionary-146] 논리 타입에 따라 길이 · 소수점 칸 · 라벨 · 도움말이 바뀜', async ({ page }) => {
    const lenLabel = formOf(page, 'domain').locator('label[for="dm-len"]');
    await page.locator('#dm-type').selectOption('N');
    await expect(lenLabel).toHaveText('정밀도 *');
    await expect(page.locator('#dm-sc')).toBeEnabled();
    await page.locator('#dm-type').selectOption('D');
    await expect(lenLabel).toHaveText('길이 — 쓰지 않음');
    await expect(page.locator('#dm-len')).toBeDisabled();
    await expect(page.locator('#dm-sc')).toBeDisabled();
    await page.locator('#dm-type').selectOption('T');
    await expect(lenLabel).toHaveText('초 아래 자릿수 (0~9)');
    await expect(formOf(page, 'domain')).toContainText('0이면 초 단위(이름에 숫자 안 붙음) · 1~9면 밀리초 등');
    await page.locator('#dm-type').selectOption('V');
    await expect(lenLabel).toHaveText('길이 *');
    await expect(page.locator('#dm-len')).toBeEnabled();
    await expect(page.locator('#dm-sc')).toBeDisabled();
  });

  // D-111 6 · T-P3-803: 목업의 한 목록(없음 · 개인정보 · 암호화 …)을 구분 넷 + 암호화로 나누고 법정 근거를 더했다
  test('[BH-dictionary-158] 보안 속성 — 구분(없음 · 일반 · 고유식별 · 민감) · 암호화(없음 · 양방향 · 단방향) · 법정 근거 + 상속 안내, 고유식별인데 암호화가 없으면 경고', async ({ page }) => {
    expect(await optTexts(page, 'dm-sec')).toEqual(['없음', '일반 개인정보', '고유식별정보', '민감정보']);
    expect(await optTexts(page, 'dm-enc')).toEqual(['없음', '양방향', '단방향']);
    // 구분이 ‘없음’이면 법정 근거는 흐리게 + 이유(TP3803-04)
    const basis = formOf(page, 'domain').getByLabel('법정 근거');
    await expect(basis).toHaveAttribute('aria-disabled', 'true');
    await expect(basis).toHaveAccessibleDescription(/개인정보 구분이 ‘없음’이면/);
    await page.locator('#dm-sec').selectOption('unique');
    await expect(basis).toBeEditable();
    await expect(page.locator('#dm-sec-w')).toHaveText('고유식별정보인데 암호화가 없음');
    await page.locator('#dm-enc').selectOption('two');
    await expect(page.locator('#dm-sec-w')).toHaveText('');
    await expect(formOf(page, 'domain')).toContainText('이 도메인을 쓰는 속성이 상속합니다');
  });

  test('[BH-dictionary-154][BH-dictionary-159] 초 아래 자릿수 타입 길이 9 초과 — 막는 문구, [바구니에 담기]면 첫 문구로 오류 알림 · 담지 않음', async ({ page }) => {
    await pick(page, 'dm-grp', '날짜/시간');
    await pick(page, 'dm-fw', '연월일시분초');
    await page.locator('#dm-type').selectOption('T');
    await page.locator('#dm-len').fill('10');
    await expect(page.locator('#dm-err')).toContainText('T 타입의 길이는 초 아래 자릿수 0~9');
    await page.locator('#add-domain').click();
    await expect(toastOf(page, 'T 타입의 길이는 초 아래 자릿수 0~9')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-148] 자동 생성 이름 검사 배지 — 통과(초록) · 이미 있음(노랑) · 규칙 확인(빨강)', async ({ page }) => {
    const form = formOf(page, 'domain');
    await pick(page, 'dm-grp', '금액');
    await pick(page, 'dm-fw', '금액');
    await page.locator('#dm-type').selectOption('N');
    // 사전에 있는 이름 — 노랑
    await page.locator('#dm-len').fill('15');
    await expect(form).toContainText('금액N15');
    await expect(form.getByText('이미 있음 · 기존 도메인 사용')).toBeVisible();
    // 없는 이름 — 초록
    await page.locator('#dm-len').fill('29');
    await expect(form).toContainText('금액N29');
    await expect(form.getByText('중복 없음 · 규칙 통과')).toBeVisible();
    // 다른 규칙 위반 — 빨강 + 아래 빨간 문구(BH-154)
    await pick(page, 'dm-grp', '날짜/시간');
    await pick(page, 'dm-fw', '연월일시분초');
    await page.locator('#dm-type').selectOption('T');
    await page.locator('#dm-len').fill('10');
    await expect(form.getByText('규칙 확인', { exact: true })).toBeVisible();
    await expect(page.locator('#dm-err')).toContainText('T 타입의 길이는 초 아래 자릿수 0~9');
  });

  test('[BH-dictionary-149][BH-dictionary-152][BH-dictionary-153][BH-dictionary-156][BH-dictionary-157] 도메인 막는 규칙(신청 검사 API — 신청 · 결재 단계와 같은 판정)', async ({ page }) => {
    const block = async (item: Record<string, unknown>, msg: string) => {
      const ps = await checkMsgs(page, item);
      expect(ps.filter((x) => x.lvl === 'block').map((x) => x.msg), JSON.stringify(item)).toContain(msg);
    };
    await block({ kind: 'domain', name: '금액Q15' }, '도메인명은 분류명 + 축약명(데이터 타입 · 축약명에 등록된 것) + 길이[,소수점] — 예: 금액N15, 금액N18,2, 일시T3');
    await block({ kind: 'domain', name: '금액V15,2' }, '소수점은 정밀도 · 소수점(p,s) 타입만');
    await block({ kind: 'domain', name: '금액D8' }, 'D 타입은 길이를 쓰지 않음');
    await block({ kind: 'domain', name: '없는분류N15' }, "도메인분류 '없는분류'가 없음 — 분류를 같이 작성하세요");
    await block({ kind: 'domain', name: '금액N29', dg: '코드' }, "분류 '금액'의 그룹은 '금액'");
    // 화면 폼(BH-156 · 149): 자동 생성 이름은 분류 + 축약명 + 길이 — 형식이 맞는 이름만 만들어진다
    await pick(page, 'dm-grp', '금액');
    await pick(page, 'dm-fw', '금액');
    await page.locator('#dm-type').selectOption('N');
    await page.locator('#dm-len').fill('29');
    await expect(formOf(page, 'domain')).toContainText('금액N29');
  });
});

// ───────── 엔터티 용어 폼 ─────────
test.describe('엔터티 용어 폼(tmod)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
  });

  test('[BH-dictionary-160] 엔터티명 입력(0.4초 멈춤) — 분석 결과에 구성 단어(바구니 ‘(바구니)’) · 분류어 접미 · 물리명 · 도메인 없음, 비우면 ‘—’', async ({ page }) => {
    await addWord(page, { name: '시험엔말', abbr: 'ZQEN' });
    await chip(page, 'entity');
    const res = page.locator('#en-res');
    await page.locator('#en-name').fill('고객기본');
    await expect(res).toContainText('고객', { timeout: 5_000 });
    await expect(res).toContainText(/엔터티 분류어 → _[A-Z]+/);
    await expect(res).toContainText(/물리명 CUST_[A-Z]+ · 도메인 없음\(엔터티 용어\)/);
    // 바구니 단어는 ‘(바구니)’
    await page.locator('#en-name').fill('시험엔말기본');
    await expect(res).toContainText('시험엔말(바구니)', { timeout: 5_000 });
    // 비우면 ‘—’
    await page.locator('#en-name').fill('');
    await expect(res).toHaveText('—', { timeout: 5_000 });
  });

  test('[BH-dictionary-160] 미등록 구성 단어는 분석 결과에 빨간 ‘{단어}?’', async ({ page }) => {
    await chip(page, 'entity');
    await page.locator('#en-name').fill('고객뷁뷁기본');
    const unk = page.locator('#en-res').getByText(/뷁뷁\?/);
    await expect(unk).toBeVisible({ timeout: 5_000 });
    // 빨간 글씨(목업 dictionary.html 621줄 <b class="u-danger"> — app.css 868줄 .u-danger { color:var(--danger-deep) })
    await expect(unk).toHaveCSS('color', await page.evaluate(() => {
      const p = document.createElement('span');
      p.style.color = 'var(--danger-deep)';
      document.body.appendChild(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    }));
  });

  test('[BH-dictionary-163] 엔터티 용어 [바구니에 담기] 통과 — 물리명(구성 단어 약어 + 분류어 접미)을 약어로, 도메인 ‘엔터티 용어’로 담음', async ({ page }) => {
    await chip(page, 'entity');
    await page.locator('#en-name').fill('고객주문기본');
    await page.waitForTimeout(1_000); // 0.4초 멈춤 뒤 분석
    await page.locator('#add-entity').click();
    const row = rowOf(page, '고객주문기본');
    await expect(row).toContainText(/CUST_ORDR_[A-Z]+/);
    await expect(row).toContainText('엔터티 용어');
  });

  test('[BH-dictionary-161] 엔터티 분류어로 끝나지 않으면 ‘엔터티 분류어로 끝나지 않음’ 경고 배지', async ({ page }) => {
    await chip(page, 'entity');
    await page.locator('#en-name').fill('고객주문');
    await expect(formOf(page, 'entity').getByText('엔터티 분류어로 끝나지 않음')).toBeVisible({ timeout: 5_000 });
  });

  test('[BH-dictionary-162] 사전에 없는 단어 — 안내 문구, [바구니에 담기]면 ‘모르는 단어가 있습니다’ 오류 알림', async ({ page }) => {
    await chip(page, 'entity');
    await page.locator('#en-name').fill('뷁뷁기본');
    await expect(formOf(page, 'entity')).toContainText(/‘[^’]*뷁[^’]*’(은|는) 사전에 없는 단어 — 단어를 같은 바구니에 먼저 담으면 함께 판정합니다/, { timeout: 5_000 });
    await page.locator('#add-entity').click();
    await expect(toastOf(page, '모르는 단어가 있습니다 — 단어를 먼저 바구니에 담으세요')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });
});

// ───────── 바구니 목록 · 신청 영역 ─────────
test.describe('바구니 목록 · 신청 영역(tmod)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
  });

  test('[BH-dictionary-183][BH-dictionary-186][BH-dictionary-174][BH-dictionary-190] 빈 바구니 안내 · [신청하기] 흐림 + ‘바구니가 비어 있습니다’ → 신규 행(배지 · 이름 · 약어 · 통과) · ‘n건 신청하기’', async ({ page }) => {
    const go = page.locator('#rq-go');
    await expect(page.locator('#q-body')).toContainText('위에서 입력하고 [바구니에 담기]를 누르거나, 목록에서 항목을 골라 담으세요');
    await expect(go).toBeDisabled();
    await expect(panelOf(page).locator('[data-btn="rq-go"]')).toHaveText('바구니가 비어 있습니다');
    await expect(go).toHaveText('신청하기');

    await addWord(page, { name: '시험목말', abbr: 'ZQMK', eng: 'Test List' });
    const row = rowOf(page, '시험목말');
    await expect(row).toContainText('신규 · 단어');
    await expect(row).toContainText('ZQMK');
    await expect(row).toContainText('통과');
    await expect(go).toHaveText('1건 신청하기');
    await addWord(page, { name: '시험목둘말', abbr: 'ZQMD' });
    await expect(go).toHaveText('2건 신청하기');
  });

  test('[BH-dictionary-185] 신청 사유가 비면 [신청하기] 흐림 + ‘신청 사유·중복 사유를 입력해야 올릴 수 있습니다’, 사유는 바구니와 함께 자동 저장', async ({ page }) => {
    const go = page.locator('#rq-go');
    await addWord(page, { name: '시험목말', abbr: 'ZQMK' });
    await expect(go).toBeDisabled();
    await expect(panelOf(page).locator('[data-btn="rq-go"]')).toHaveText('신청 사유·중복 사유를 입력해야 올릴 수 있습니다');
    await page.locator('#rq-why').fill('보강 시험 사유');
    await expect(go).toBeEnabled();
    // 사유는 바구니와 함께 자동 저장 — 새로 고침해도 남음
    await page.reload();
    await expect(panelOf(page)).toBeVisible();
    await expect(page.locator('#rq-why')).toHaveValue('보강 시험 사유');
    await expect(rowsOf(page)).toHaveCount(1);
  });

  test('[BH-dictionary-174] 비슷한 약어의 새 단어 행 — 상태 ‘약어 중복 사유’', async ({ page }) => {
    await addWord(page, { name: '시험비말', abbr: 'CUSTO' });
    await expect(rowOf(page, '시험비말')).toContainText('신규 · 단어');
    await expect(rowOf(page, '시험비말')).toContainText('약어 중복 사유');
  });

  test('[BH-dictionary-182] 비슷한 약어의 새 단어 — ‘약어 중복 허용 사유 *’ 칸이 생기고 비면 [신청하기] 흐림', async ({ page }) => {
    await addWord(page, { name: '시험비말', abbr: 'CUSTO' });
    const dup = page.locator('#dup-why');
    await expect(dup).toBeVisible();
    await expect(panelOf(page)).toContainText('약어 중복 허용 사유 *');
    await expect(panelOf(page)).toContainText('비슷한 기존 약어가 있습니다');
    await page.locator('#rq-why').fill('보강 시험 사유');
    await expect(page.locator('#rq-go')).toBeDisabled();
    await dup.fill('뜻이 다른 새 단어');
    await expect(page.locator('#rq-go')).toBeEnabled();
  });

  test('[BH-dictionary-182] 중복 허용 사유는 신청 뒤 결재 문서의 그 단어 항목에 ‘약어 중복 허용 — {사유}’로 담김', async ({ page }) => {
    await addWord(page, { name: '시험비말', abbr: 'CUSTO' });
    await addWord(page, { name: '시험보통말', abbr: 'ZQBT' });
    await page.locator('#dup-why').fill('뜻이 다른 새 단어');
    await page.locator('#rq-why').fill('중복 사유 저장 시험');
    const go = page.locator('#rq-go');
    await go.click();
    if ((await go.textContent())?.includes('경고 확인')) await go.click();
    await page.waitForURL(/\/approvals\?new=1&doc=/);
    const doc = await docOf(page, new URL(page.url()).searchParams.get('doc')!);
    const items = (doc.items as Array<Record<string, unknown>>) ?? [];
    const sim = items.find((x) => x.name === '시험비말');
    expect(sim, JSON.stringify(items)).toBeTruthy();
    expect(JSON.stringify(sim)).toContain('약어 중복 허용 — 뜻이 다른 새 단어');
    // 비슷하지 않은 단어에는 붙지 않음
    expect(JSON.stringify(items.find((x) => x.name === '시험보통말'))).not.toContain('약어 중복 허용');
  });

  test('[BH-dictionary-174] 신규 도메인 행 — ‘신규 · 도메인’ · 이름 · 물리 타입', async ({ page }) => {
    await chip(page, 'domain');
    await page.locator('#dm-grp').evaluate((el) => el.tagName).then(async (tag) => {
      if (tag === 'SELECT') await page.locator('#dm-grp').selectOption({ label: '금액' });
      else await page.locator('#dm-grp').fill('금액');
    });
    await page.locator('#dm-fw').evaluate((el) => el.tagName).then(async (tag) => {
      if (tag === 'SELECT') {
        const opts = await page.locator('#dm-fw option').allInnerTexts();
        await page.locator('#dm-fw').selectOption({ index: opts.findIndex((t) => t.startsWith('금액')) });
      } else await page.locator('#dm-fw').fill('금액');
    });
    await page.locator('#dm-type').selectOption('N');
    await page.locator('#dm-len').fill('29');
    await page.locator('#add-domain').click();
    const row = rowOf(page, '금액N29');
    await expect(row).toContainText('신규 · 도메인');
    await expect(row).toContainText(/[A-Z]+\(29\)/); // 목업: 약어 자리 · 물리 타입(dom)
  });

  test('[BH-dictionary-174] 신규 용어 행 — ‘신규 · 용어’ · 약어 · 도메인', async ({ page }) => {
    // ‘고객명’은 공통 사전에 이미 있는 용어(T-C01119)라 담기가 막힌다(BH-130) — 공통에 없는 용어 이름으로(공통 단어 고객 · 거래처 · 명 조합)
    await chip(page, 'term');
    await page.locator('#tm-name').fill('고객거래처명');
    await expect(page.locator('#tm-abbr')).toHaveValue('CUST_CNPT_NM', { timeout: 5_000 });
    await page.locator('#add-term').click();
    const row = rowOf(page, '고객거래처명');
    await expect(row).toContainText('신규 · 용어');
    await expect(row).toContainText('CUST_CNPT_NM · 명V100');
  });

  // D-091 덧붙임 13 — 코드 · 코드값 신청 폼(T-P3-903에서 fixme를 풀었다)
  test('[BH-dictionary-174] 신규 코드 행 — ‘신규 · 코드’ · ‘{약어} · 코드값 {n}개’', async ({ page }) => {
    await expect(panelOf(page).locator('button.chip[data-rq="code"]')).toBeVisible(); // 목업 ‘코드 · 코드값’ 종류
    await panelOf(page).locator('button.chip[data-rq="code"]').click();
    await page.locator('#cd-name').fill('시험코드');
    await page.locator('#cd-abbr').fill('ZQCD');
    await page.locator('#cd-dom').selectOption('코드C2'); // 목업 127줄 ‘도메인 *’ — 코드값 길이를 정한다(규격 없이는 담지 못함, F-1184)
    await page.locator('#cd-scope').selectOption({ label: '공통' }); // 처음 값은 ‘시스템’(목업 128줄) — 이 묶음에는 등록한 시스템이 없다
    await page.locator('#cd-vals').fill('01 하나\n02 둘');
    await page.locator('#add-code').click();
    const row = rowOf(page, '시험코드');
    await expect(row).toContainText('신규 · 코드');
    await expect(row).toContainText('ZQCD · 코드값 2개');
  });

  test('[BH-dictionary-179] 행의 [× 바구니에서 빼기] — 그 행이 빠지고 자동 저장', async ({ page }) => {
    await addWord(page, { name: '시험빼말', abbr: 'ZQBB' });
    await addWord(page, { name: '시험남말', abbr: 'ZQNM' });
    await rowOf(page, '시험빼말').getByRole('button', { name: /바구니에서 빼기/ }).click();
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowOf(page, '시험빼말')).toHaveCount(0);
    await page.reload();
    await expect(panelOf(page)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowOf(page, '시험남말')).toHaveCount(1);
  });

  test('[BH-dictionary-181] 신규 행 [폼으로 불러와 고치기] — 행이 빠지고 단어 폼에 모든 값, 알림', async ({ page }) => {
    const w = { name: '시험불말', abbr: 'ZQBR', eng: 'Test Load', fmt: 'Y' as const, syn: '시험불러말', forbid: '시험불금말', desc: '불러오기 설명' };
    await addWord(page, w);
    await rowOf(page, w.name).getByRole('button', { name: /폼으로 불러와 고치기/ }).click();
    await expect(rowsOf(page)).toHaveCount(0);
    await expect(formOf(page, 'word')).toBeVisible();
    await expect(page.locator('#wd-name')).toHaveValue(w.name);
    await expect(page.locator('#wd-abbr')).toHaveValue(w.abbr);
    await expect(page.locator('#wd-eng')).toHaveValue(w.eng);
    await expect(page.locator('#wd-fmt')).toHaveValue('Y');
    await expect(page.locator('#wd-syn')).toHaveValue(w.syn);
    await expect(page.locator('#wd-forbid')).toHaveValue(w.forbid);
    await expect(page.locator('#wd-desc')).toHaveValue(w.desc);
    await expect(toastOf(page, '‘시험불말’을 폼으로 불러왔습니다 — 고친 뒤 [바구니에 담기]')).toBeVisible();
  });

  test('[BH-dictionary-184] 다른 탭에서 바구니가 바뀌면 이 화면 목록과 머리 배지가 따라감', async ({ page }) => {
    const other = await page.context().newPage();
    await openPanel(other);
    await addWord(other, { name: '시험탭말', abbr: 'ZQTB' });
    await expect(rowOf(page, '시험탭말')).toHaveCount(1);
    await expect(page.locator('#q-n')).toHaveText('1');
    await expect(page.locator('#b-req')).toContainText('1');
    await other.close();
  });

  test('[BH-dictionary-199] [취소] — 바구니 패널이 닫히고 담은 항목은 그대로', async ({ page }) => {
    await addWord(page, { name: '시험취말', abbr: 'ZQCS' });
    await panelOf(page).getByRole('button', { name: '취소', exact: true }).click();
    await expect(panelOf(page)).toBeHidden();
    await page.locator('#b-req').click();
    await expect(panelOf(page)).toBeVisible();
    await expect(rowOf(page, '시험취말')).toHaveCount(1);
  });

  /** 기관 결재 정책의 사전 신청 최종 승인(finalDict)을 켜고 끈다 — tadm(settings) API */
  async function setFinalDict(browser: Browser, baseURL: string, on: boolean) {
    const adm = await pageAs(browser, baseURL, 'tadm');
    const cur = await adm.request.get('/api/v1/approval-policy');
    expect(cur.status(), await cur.text()).toBe(200);
    const pol = (await cur.json()) as { ver: number; finalDict: boolean; selfAppr: boolean };
    if (pol.finalDict !== on) {
      const r = await adm.request.put('/api/v1/approval-policy', { headers: { 'if-match': String(pol.ver) }, data: { finalDict: on, selfAppr: pol.selfAppr, why: `보강 시험 — 최종 승인 ${on ? '켬' : '끔'}` } });
      expect(r.status(), await r.text()).toBe(200);
      // 끄기(느슨해짐)는 저장 200이어도 바로 적용되지 않는다 — 관리 변경 확인 요청을 기관 담당자(town · 다른 계정)가 확인해야 적용(T-P4-102 · R-01)
      const ar = ((await r.json()) as { adminRequest?: { id: string } | null }).adminRequest;
      if (ar) {
        const own = await pageAs(browser, baseURL, 'town');
        const c = await own.request.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'if-match': '1' } });
        expect(c.status(), await c.text()).toBe(200);
        expect(((await c.json()) as { applied: boolean }).applied, '확인 요청 적용').toBe(true);
        await own.context().close();
      }
      // 정책을 다시 읽어 실제로 적용됐는지 확인
      const now = (await (await adm.request.get('/api/v1/approval-policy')).json()) as { finalDict: boolean };
      expect(now.finalDict, `최종 승인 ${on ? '켬' : '끔'} 적용`).toBe(on);
    }
    await adm.context().close();
  }
  const daStep = (p: Page) => panelOf(p).locator('.al-step, li, div').filter({ hasText: /^DA 승인/ }).last();

  test('[BH-dictionary-191] 결재선 — 기관 설정이 켜져 있으면 DA 승인(필수 · 템플릿 · DA 역할 n명 중 먼저 처리) + 최종 승인(기관 설정 사용 중 · 기관 담당자 역할 n명)', async ({ page, browser, baseURL }) => {
    await setFinalDict(browser, baseURL!, true);
    await page.reload();
    const p = panelOf(page);
    await expect(p).toBeVisible();
    await expect(daStep(page)).toContainText('필수 · 템플릿');
    await expect(p).toContainText(/DA 역할 \d+명 중 먼저 처리/);
    await expect(p).toContainText('최종 승인 (기관 담당자)');
    await expect(p).toContainText('기관 설정 사용 중');
    await expect(p).toContainText(/기관 담당자 역할 \d+명/);
  });

  test('[BH-dictionary-191] 결재선 — 기관 설정에서 최종 승인을 끄면 DA 승인 단계만, 최종 승인 단계는 보이지 않음', async ({ page, browser, baseURL }) => {
    await setFinalDict(browser, baseURL!, false);
    try {
      await page.reload();
      const p = panelOf(page);
      await expect(p).toBeVisible();
      await expect(daStep(page)).toContainText('필수 · 템플릿');
      await expect(p).toContainText(/DA 역할 \d+명 중 먼저 처리/);
      await expect(p.getByText('최종 승인 (기관 담당자)')).toBeHidden();
      await expect(p.getByText('기관 설정 사용 중')).toBeHidden();
    } finally {
      await setFinalDict(browser, baseURL!, true);
    }
  });

  /** 바구니에 [막힐 단어, 통과 단어]를 담고 다른 사람(tda)이 막힐 단어를 먼저 신청 → 이 바구니 항목은 ‘신청 중’으로 막힌다(checkDictDoc) */
  async function blockedBasket(page: Page, browser: Browser, baseURL: string, bad: WordIn, ok: WordIn) {
    await addWord(page, bad);
    await addWord(page, ok);
    await page.locator('#rq-why').fill('막는 문제 시험');
    // 같은 이름을 먼저 올린 다른 신청 — 신청번호는 호출자가 그 문서를 볼 수 있을 때만 문구에 실린다(rules dict-check.ts 332줄 · check-context 계약).
    // tda의 문서는 tmod가 볼 수 없어 번호 없는 문구가 맞다 → 번호까지 보려고 tmod 자신의 다른 신청으로 만든다(T-P2-G6F34)
    await createDoc(page, `단어 ${bad.name} 등록`, [{ key: 'w1', kind: 'word', op: 'add', name: bad.name, abbr: `${bad.abbr}X` }]);
    void browser;
    void baseURL;
    await page.reload();
    await expect(panelOf(page)).toBeVisible();
  }

  test('[BH-dictionary-194] 막는 문제가 있으면 빨간 배너 ‘고쳐야 올릴 수 있습니다 — n건’ · 항목별 문제 목록, 문서를 만들지 않음', async ({ page, browser, baseURL }) => {
    await blockedBasket(page, browser, baseURL!, { name: '시험막말', abbr: 'ZQMG' }, { name: '시험통말', abbr: 'ZQTT' });
    let posted = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/approvals' && r.method() === 'POST') posted++;
    });
    await page.locator('#rq-go').click();
    const warn = page.locator('#rq-warn');
    await expect(warn).toBeVisible();
    await expect(warn).toContainText('고쳐야 올릴 수 있습니다 — 1건');
    await expect(warn).toContainText('(결재 단계에서도 같은 검사로 막힙니다)');
    // 빨간(위험) 배너 — 목업 'banner danger'
    await expect(warn).toHaveClass(/danger/);
    await expect(warn).not.toHaveClass(/warning/);
    // 항목별 문제 — ‘{이름}: {검사 사유}’(다른 신청 REQ-…에서 같은 이름을 신청 중)
    await expect(warn.getByRole('listitem').filter({ hasText: '시험막말' })).toContainText(/시험막말: REQ-[\d-]+에서 같은 이름을 신청 중/);
    await expect(warn).not.toContainText('시험통말');
    expect(posted).toBe(0);
    await expect(page).toHaveURL(/\/dictionary/);
  });

  test('[BH-dictionary-196] 배너의 항목 이름 링크 — 화면 밖 바구니 행으로 스크롤 · 잠시 강조 · 그 행의 [고치기]에 포커스', async ({ page, browser, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    // 막힐 행을 맨 앞에 두고 뒤로 행을 많이 쌓은 뒤, 목록을 맨 아래로 내려 그 행을 화면 밖으로 보낸다
    await addWord(page, { name: '시험링말', abbr: 'ZQLM' });
    const filler = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계', '자', '축'];
    for (const [i, f] of filler.entries()) await addWord(page, { name: `시험채${f}말`, abbr: `ZQF${String.fromCharCode(65 + i)}` });
    await page.locator('#rq-why').fill('막는 문제 시험');
    const da = await pageAs(browser, baseURL!, 'tda');
    await createDoc(da, '단어 시험링말 등록', [{ key: 'w1', kind: 'word', op: 'add', name: '시험링말', abbr: 'ZQLX' }]);
    await da.context().close();
    await page.reload();
    await expect(panelOf(page)).toBeVisible();
    await page.locator('#rq-go').click();
    const warn = page.locator('#rq-warn');
    await expect(warn).toBeVisible();
    const target = rowOf(page, '시험링말');
    await target.evaluate((tr) => {
      // 행이 든 스크롤 영역을 맨 아래로
      let el: HTMLElement | null = tr.parentElement;
      while (el && el.scrollHeight <= el.clientHeight) el = el.parentElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
    const link = warn.getByRole('link', { name: '시험링말' });
    await expect(link).toBeVisible();
    await link.scrollIntoViewIfNeeded();
    await expect(target).not.toBeInViewport();
    await link.click();
    await expect(target).toBeInViewport();
    // 잠시 강조(목업 tr.sel — 1.8초 뒤 풀림)
    await expect(target).toHaveClass(/\bsel\b/);
    await expect(target).not.toHaveClass(/\bsel\b/, { timeout: 5_000 });
    // 지정 컨트롤 — 그 행의 [고치기](신규 행은 ‘폼으로 불러와 고치기’)
    const focused = await page.evaluate(() => ({ name: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '', tag: document.activeElement?.tagName }));
    expect(await target.evaluate((tr) => tr.contains(document.activeElement))).toBe(true);
    expect(focused.tag).toBe('BUTTON');
    expect(focused.name).toMatch(/고치기/);
  });

  test('[BH-dictionary-197] [신청하기] 통과(경고는 두 번째 누름) — 결재 문서(제목 · 사유 · 바구니 순서 · 신청 시점 경고) · 바구니 · 사유 비움 · 결재함 이동', async ({ page }) => {
    await addWord(page, { name: '시험형말', abbr: 'ZQHM', fmt: 'Y' });
    await addWord(page, { name: '시험올말', abbr: 'ZQOL' });
    await page.locator('#rq-why').fill('통과 시험 사유');
    const go = page.locator('#rq-go');
    await go.click();
    await expect(go).toHaveText('경고 확인 후 신청하기');
    await go.click();
    await page.waitForURL(/\/approvals\?new=1&doc=/);
    const docId = new URL(page.url()).searchParams.get('doc')!;
    const doc = await docOf(page, docId);
    expect(doc.title).toBe('단어 시험형말 외 1건 등록');
    expect(doc.why).toBe('통과 시험 사유');
    expect(((doc.items as Array<{ name: string }>) ?? []).map((x) => x.name)).toEqual(['시험형말', '시험올말']);
    await openPanel(page);
    await expect(rowsOf(page)).toHaveCount(0);
    await expect(page.locator('#rq-why')).toHaveValue('');
    // 신청 시점 경고가 문서에 남음(목업 createDoc warnAtSubmit: [{ name, problems }]) — 대상 항목과 문제 문구를 직접 본다
    const warnList = findWarnAtSubmit(doc);
    expect(warnList, `문서에 신청 시점 경고 목록이 없음: ${Object.keys(doc).join(', ')}`).not.toBeNull();
    const w = warnList!.find((x) => x.name === '시험형말');
    expect(w, JSON.stringify(warnList)).toBeTruthy();
    expect(w!.problems.join(' · ')).toContain('형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다');
    expect(warnList!.some((x) => x.name === '시험올말')).toBe(false);
  });

  test('[BH-dictionary-195] 경고만 있으면(첫 누름) 노란 배너 · 목록 · ‘경고 확인 후 신청하기’, 중복 사유로 답한 경고는 빠지고 바구니가 바뀌면 처음부터', async ({ page }) => {
    await addWord(page, { name: '시험형식말', abbr: 'ZQHS', fmt: 'Y' }); // 형식단어인데 연결할 분류 없음 → 경고(818줄 시험이 ‘시험형말’로 신청을 올려 두어 다른 이름 — 결재 중 같은 이름은 막힘)
    await addWord(page, { name: '시험비슷말', abbr: 'CUSTO' }); // 비슷한 약어 — 중복 허용 사유로 답하면 경고에서 빠짐
    await page.locator('#dup-why').fill('뜻이 다른 새 단어');
    await page.locator('#rq-why').fill('경고 시험 사유');
    const go = page.locator('#rq-go');
    await go.click();
    const warn = page.locator('#rq-warn');
    await expect(warn).toContainText('경고 1건 — 확인했으면 한 번 더 누르세요');
    await expect(warn).toContainText('(결재 문서에 ‘올릴 때 경고’로 남습니다)');
    // 노란(경고) 배너 — 목업 'banner warning'
    await expect(warn).toHaveClass(/warning/);
    await expect(warn).not.toHaveClass(/danger/);
    // 항목별 경고 사유 — ‘{이름}: {경고}’
    await expect(warn.getByRole('listitem').filter({ hasText: '시험형식말' })).toContainText('시험형식말: 형식단어 — 연결할 도메인분류를 고르면 도메인 등록 때 바로 씁니다');
    await expect(warn).not.toContainText('비슷한 약어');
    await expect(go).toHaveText('경고 확인 후 신청하기');
    // 바구니가 바뀌면 다시 처음부터
    await addWord(page, { name: '시험추말', abbr: 'ZQCM' });
    await expect(go).toHaveText('3건 신청하기');
    await rowOf(page, '시험추말').getByRole('button', { name: /바구니에서 빼기/ }).click();
    await go.click();
    await expect(go).toHaveText('경고 확인 후 신청하기');
  });

  test('[BH-dictionary-198] 같은 항목이 다른 신청에 먼저 들어가면 ‘다른 신청이 먼저 들어왔습니다’ 오류 알림, 문서 없음', async ({ page, browser, baseURL }) => {
    await addWord(page, { name: '시험충말', abbr: 'ZQCC' });
    await page.locator('#rq-why').fill('충돌 시험');
    const da = await pageAs(browser, baseURL!, 'tda');
    // 이 화면의 신청 요청이 서버에 닿기 직전에 다른 사람의 신청이 먼저 들어가게 한다(실제 API · 가짜 응답 없음)
    let created = 0;
    page.on('response', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST' && r.status() === 201) created++;
    });
    await page.route('**/api/v1/approvals', async (route) => {
      if (route.request().method() === 'POST') {
        await createDoc(da, '단어 시험충말 등록', [{ key: 'w1', kind: 'word', op: 'add', name: '시험충말', abbr: 'ZQCD' }]);
      }
      await route.continue();
    });
    const go = page.locator('#rq-go');
    await go.click();
    if ((await go.textContent())?.includes('경고 확인')) await go.click();
    await expect(toastOf(page, '다른 신청이 먼저 들어왔습니다 — 시험충말. 그 항목을 바구니에서 빼고 다시 신청하세요')).toBeVisible();
    expect(created).toBe(0);
    await expect(page).toHaveURL(/\/dictionary/);
    await da.context().close();
  });
});

// ───────── 권한 — 사전 신청 권한이 없는 계정 ─────────
test.describe('바구니 · 신청 패널 — dict.request 없는 역할', () => {
  for (const id of ['town', 'taud']) {
    test(`[BH-dictionary-192] ${id} — 바구니 패널: 조회 전용 안내 · 신청 · 초안 버튼 숨김([닫기] · [취소]는 보임)`, async ({ page, accountAuth }) => {
      await loginAs(page, accountAuth, id);
      await openPanel(page);
      const p = panelOf(page);
      // 목업 780줄 문구 대신 PERMS dict.request(이름 · 역할)로 만든 한 문구 — G6F03 재리뷰 R1-08(커밋 32b3193d: 조회 전용 바구니 · 검사 403 · 신청 403이 같은 글)
      await expect(p).toContainText('조회 전용 — ‘사전 신청 · 사전 엑셀 일괄 · 후보 등록’ 권한이 없습니다 — 모델러 · 업무 담당자 · DA만 할 수 있습니다');
      await expect(page.locator('#rq-go')).toHaveCount(0);
      await expect(p.getByRole('button', { name: '초안으로 보관' })).toHaveCount(0);
      await expect(p.getByRole('button', { name: /^초안/ })).toHaveCount(0);
      await expect(p.getByRole('button', { name: /바구니에 담기/ })).toHaveCount(0);
      await expect(p.getByRole('button', { name: '취소', exact: true })).toBeVisible();
      await expect(p.getByRole('button', { name: /바구니 닫기/ })).toBeVisible();
    });

    test(`[BH-dictionary-193] ${id} — 권한 없이 신청 실행(방어): 화면에는 [신청하기]가 없어 닿을 수 없고, 직접 실행하면 서버가 403 · 이유로 거부 · 문서를 만들지 않음`, async ({ page, accountAuth }) => {
      await loginAs(page, accountAuth, id);
      // 화면 경로: 바구니 패널을 열어도 [신청하기]가 숨겨져 실행할 수 없음(목업 780 — 역할 없음 = 숨김)
      await page.goto('/dictionary?basket=1');
      await expect(page.locator('main')).toContainText('표준 사전');
      await expect(page.getByRole('button', { name: /신청하기/ })).toHaveCount(0);
      const before = await page.request.get('/api/v1/approvals?mine=1');
      const res = await page.request.post('/api/v1/approvals', {
        data: { type: 'dict', basket: `g6b09-deny-${id}`, title: '단어 시험거말 등록', why: '권한 없음 시험', items: [{ key: 'w1', kind: 'word', op: 'add', name: '시험거말', abbr: 'ZQGM' }] },
      });
      expect(res.status()).toBe(403);
      const body = (await res.json()) as { code: string; message: string };
      expect(body.code).toMatch(/^FORBIDDEN/);
      expect(body.message.length).toBeGreaterThan(0); // 이유 문장
      const after = await page.request.get('/api/v1/approvals?mine=1');
      expect(await after.text()).toBe(await before.text());
    });
  }

  test('[BH-dictionary-192] 허용 경로 — tmod는 조회 전용 안내 없이 신청 · 초안 버튼이 보임', async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
    await expect(panelOf(page)).not.toContainText('조회 전용 — 사전 신청은');
    await expect(page.locator('#rq-go')).toBeVisible();
    await expect(page.locator('#dr-save')).toBeVisible();
    await expect(page.locator('#dr-open')).toBeVisible();
  });
});

// ───────── 초안 ─────────
test.describe('초안(tmod)', () => {
  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await openPanel(page);
  });

  test('[BH-dictionary-203] 바구니가 빈 채 [초안으로 보관] — ‘보관할 것이 없습니다’', async ({ page }) => {
    await page.locator('#dr-save').click();
    await expect(toastOf(page, '바구니가 비어 있어 보관할 것이 없습니다')).toBeVisible();
  });

  test('[BH-dictionary-206] [초안] — 없으면 ‘보관한 초안이 없습니다’ · 바깥 클릭으로 닫힘, 있으면 이름 · n건 · 시각과 [불러오기] · [바구니에 합치기] · [지우기]', async ({ page }) => {
    await page.locator('#dr-open').click();
    const menu = page.locator('#dr-menu');
    await expect(menu).toContainText('보관한 초안이 없습니다');
    await page.locator('#q-body').click();
    await expect(menu).toBeHidden();
    await addWord(page, { name: '시험목초말', abbr: 'ZQMC' });
    await addWord(page, { name: '시험목초둘말', abbr: 'ZQMT' });
    await saveDraft(page);
    await page.locator('#dr-open').click();
    await expect(menu).toBeVisible();
    const item = menu.getByRole('menuitem').first();
    await expect(item).toContainText(/2건 · /);
    for (const b of ['불러오기', '바구니에 합치기', '지우기']) await expect(item.getByRole('button', { name: new RegExp(b) }).first()).toBeVisible();
  });

  test('[BH-dictionary-209] [지우기] — 그 초안이 지워지고 ‘초안을 지웠습니다’', async ({ page }) => {
    await addWord(page, { name: '시험지초말', abbr: 'ZQJC' });
    await saveDraft(page);
    await expect(page.locator('#dr-n')).toHaveText('1');
    await page.locator('#dr-open').click();
    await page.locator('#dr-menu').getByRole('menuitem').first().getByRole('button', { name: /지우기/ }).click();
    await expect(toastOf(page, '초안을 지웠습니다')).toBeVisible();
    await expect(page.locator('#dr-n')).not.toHaveText('1');
    await page.locator('#dr-open').click();
    await expect(page.locator('#dr-menu')).toContainText('보관한 초안이 없습니다');
  });

  test('[BH-dictionary-204] [초안으로 보관] — ‘초안 이름’ 상자 · 기본 이름 ‘{첫 항목} 외 {n}건 · {시각}’ 선택됨 · 안내, [취소]면 상자만 닫힘', async ({ page }) => {
    await addWord(page, { name: '시험초말', abbr: 'ZQCO' });
    await addWord(page, { name: '시험초둘말', abbr: 'ZQCT' });
    await page.locator('#rq-why').fill('초안 사유');
    // BH-204 상자 · 기본 이름 선택됨 · 취소
    await page.locator('#dr-save').click();
    const nm = page.getByLabel('초안 이름');
    await expect(nm).toBeVisible();
    await expect(nm).toHaveValue(/^시험초말 외 1건 · /);
    expect(await nm.evaluate((el: HTMLInputElement) => el.selectionStart === 0 && el.selectionEnd === el.value.length)).toBe(true);
    await expect(panelOf(page)).toContainText('보관하면 바구니는 비워집니다');
    // 상자(초안 이름 칸을 가진 가장 안쪽 묶음)의 [취소]
    await nm.locator('xpath=ancestor::*[.//button[normalize-space()="취소"]][1]').getByRole('button', { name: '취소', exact: true }).click();
    await expect(nm).toHaveCount(0);
    await expect(rowsOf(page)).toHaveCount(2);
  });

  test('[BH-dictionary-205] 초안 상자 [보관] — 바구니 · 사유가 초안으로 저장되고 비워짐 · 알림 · [초안] 건수 증가, 이름이 비면 ‘이름 없는 초안’', async ({ page }) => {
    await addWord(page, { name: '시험초말', abbr: 'ZQCO' });
    await addWord(page, { name: '시험초둘말', abbr: 'ZQCT' });
    await page.locator('#rq-why').fill('초안 사유');
    await page.locator('#dr-save').click();
    await page.getByLabel('초안 이름').fill('시험초안갑');
    await panelOf(page).getByRole('button', { name: '보관', exact: true }).click();
    await expect(toastOf(page, '초안으로 보관했습니다 — [초안]에서 다시 불러옵니다')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
    await expect(page.locator('#rq-why')).toHaveValue('');
    await expect(page.locator('#dr-n')).toHaveText('1');
    // 이름이 비면 ‘이름 없는 초안’
    await addWord(page, { name: '시험무명말', abbr: 'ZQMM' });
    await page.locator('#dr-save').click();
    await page.getByLabel('초안 이름').fill('');
    await panelOf(page).getByRole('button', { name: '보관', exact: true }).click();
    await expect(page.locator('#dr-n')).toHaveText('2');
    await page.locator('#dr-open').click();
    const menu = page.locator('#dr-menu');
    await expect(menu.getByRole('menuitem').filter({ hasText: '시험초안갑' })).toContainText(/2건 · /);
    await expect(menu.getByRole('menuitem').filter({ hasText: '이름 없는 초안' })).toHaveCount(1);
  });

  test('[BH-dictionary-207] [불러오기] — 지금 바구니는 ‘자동 보관 · {시각}’ 초안으로 보관 · 고른 초안의 항목 · 사유로 교체 · 그 초안은 목록에서 빠짐 · 알림', async ({ page }) => {
    await addWord(page, { name: '시험갑말', abbr: 'ZQGB' });
    await addWord(page, { name: '시험을말', abbr: 'ZQUL' });
    await page.locator('#rq-why').fill('초안 갑 사유');
    await saveDraft(page);
    await addWord(page, { name: '시험병말', abbr: 'ZQBY' }); // 지금 바구니에 다른 항목
    await page.locator('#dr-open').click();
    const menu = page.locator('#dr-menu');
    await expect(menu.getByRole('menuitem')).toHaveCount(1);
    await menu.getByRole('menuitem').first().getByRole('button', { name: '불러오기' }).click();
    await expect(toastOf(page, /^초안 ‘[^’]+’(을|를) 불러왔습니다 — 지금 바구니는 초안으로 보관했습니다$/)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(rowOf(page, '시험갑말')).toHaveCount(1);
    await expect(rowOf(page, '시험병말')).toHaveCount(0);
    await expect(page.locator('#rq-why')).toHaveValue('초안 갑 사유');
    await page.locator('#dr-open').click();
    await expect(menu.getByRole('menuitem')).toHaveCount(1); // 불러온 초안은 빠지고 자동 보관 초안만
    await expect(menu.getByRole('menuitem').first()).toContainText(/자동 보관 · /);
    await expect(menu.getByRole('menuitem').first()).toContainText('1건');
  });

  test('[BH-dictionary-208] [바구니에 합치기] — 초안 항목을 지금 바구니에 더하고 같은 항목은 건너뜀 · ‘{n}건을 합쳤습니다 · 중복 {m}건 제외’', async ({ page }) => {
    await addWord(page, { name: '시험갑말', abbr: 'ZQGB' });
    await addWord(page, { name: '시험을말', abbr: 'ZQUL' });
    await addWord(page, { name: '시험병말', abbr: 'ZQBY' });
    await saveDraft(page);
    await addWord(page, { name: '시험갑말', abbr: 'ZQGB' }); // 초안에도 있는 항목
    await page.locator('#dr-open').click();
    await page.locator('#dr-menu').getByRole('menuitem').first().getByRole('button', { name: '바구니에 합치기' }).click();
    await expect(toastOf(page, /^초안 ‘[^’]+’에서 2건을 합쳤습니다 · 중복 1건 제외$/)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(rowOf(page, '시험갑말')).toHaveCount(1);
  });
});

// ───────── 기호가 든 값 ─────────
test.describe('기호(< > & 따옴표)가 든 값은 글자 그대로', () => {
  test('[BH-dictionary-213] 주소 q · 빈 결과 문구 · 검색 줄 · 초안 이름(본문 · aria-label) · 이름이 든 토스트가 글자 그대로', async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    const q = `<b>뷁x</b>&"'`;
    await page.goto(`/dictionary?q=${encodeURIComponent(q)}`);
    const main = page.locator('main');
    await expect(main).toContainText(q);
    await expect(main.locator('b', { hasText: '뷁x' })).toHaveCount(0);
    await expect(main.getByLabel('사전 검색', { exact: true })).toHaveValue(q);
    // 초안 이름 · 토스트
    await openPanel(page);
    await addWord(page, { name: '시험기호말', abbr: 'ZQKH' });
    const dn = `<i>초안</i>&"'`;
    await page.locator('#dr-save').click();
    await expect(page.getByLabel('초안 이름')).toBeVisible();
    await page.getByLabel('초안 이름').fill(dn);
    await panelOf(page).getByRole('button', { name: '보관', exact: true }).click();
    await page.locator('#dr-open').click();
    const menu = page.locator('#dr-menu');
    await expect(menu).toContainText(dn);
    await expect(menu.locator('i', { hasText: '초안' })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: `${dn} 초안 지우기` })).toBeVisible();
    await menu.getByRole('menuitem').filter({ hasText: dn }).getByRole('button', { name: '불러오기' }).click();
    // 조사 = 목업 jo(dictionary.html 227줄 → josa): 끝 글자가 한글이 아니면(’) ‘를’
    await expect(toastOf(page, `초안 ‘${dn}’를 불러왔습니다`)).toBeVisible();
  });
});

// ───────── 기관 항목 · 진행 중 · 반려 문서가 필요한 행 ─────────
test.describe('기관 사전 항목 · 진행 중 신청 · 반려 문서(API로 준비)', () => {
  const ORG = { word: '지투구말', abbr: 'GTGM', term: '지투구말명', termAbbr: 'GTGM_NM' };
  const OPEN_WORD = '지투진말'; // 진행 중 신청(D3)
  const REJ_WORD = '지투반말'; // 반려된 신청(D2)
  const REJ_WHY = '약어를 바꾸세요';
  const REJ_TERM = { name: '지투반말번호', abbr: 'GTBM_NO', dom: '번호V15' }; // 용어 폼 짧은 목록에 없는 도메인
  const ORG_DESC = '지투 설명 원본';
  const SYM = { word: '지투기호말', abbr: 'GTKH', eng: `G&T "Two" <W>`, desc: `<b>기호</b> & '설명' "따옴표"` };
  let openDoc = '';
  let rejDoc = '';
  let orgWordId = '';
  let orgTermId = '';
  let symWordId = '';

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const mod = await pageAs(browser, baseURL!, 'tmod');
    const da = await pageAs(browser, baseURL!, 'tda');
    const own = await pageAs(browser, baseURL!, 'town');
    // 기관 단어 · 용어 — tmod 신청 → tda 승인 → town 최종 승인
    const d1 = await createDoc(mod, `단어·용어 ${ORG.word} 외 2건 등록`, [
      { key: 'w1', kind: 'word', op: 'add', name: ORG.word, abbr: ORG.abbr, after: { eng: 'G Two Word', description: ORG_DESC, synonyms: [], forbidden: [], isFormat: false } },
      { key: 'w2', kind: 'word', op: 'add', name: SYM.word, abbr: SYM.abbr, after: { eng: SYM.eng, description: SYM.desc, synonyms: [], forbidden: [], isFormat: false } },
      // 구성 단어(parts)를 넣어야 단어 상세 연관 ‘쓰는 용어’에 잡혀 약어 변경이 용어로 이어진다(BH-177 — g6b08 용어 자료와 같은 방식)
      { key: 't1', kind: 'term', op: 'add', name: ORG.term, abbr: ORG.termAbbr, dom: '명V100', parts: [ORG.word, '명'] },
    ]);
    await approve(da, d1);
    const s = await docOf(da, d1);
    if (s.step !== 'done') await approve(own, d1);
    expect((await docOf(mod, d1)).step).toBe('done');
    orgWordId = await findId(mod, 'word', ORG.word);
    orgTermId = await findId(mod, 'term', ORG.term);
    symWordId = await findId(mod, 'word', SYM.word);
    // 진행 중 신청
    openDoc = await createDoc(mod, `단어 ${OPEN_WORD} 등록`, [{ key: 'w1', kind: 'word', op: 'add', name: OPEN_WORD, abbr: 'GTJM' }]);
    // 반려된 신청(단어 + 짧은 목록에 없는 도메인을 쓰는 용어)
    rejDoc = await createDoc(mod, `단어·용어 ${REJ_WORD} 외 1건 등록`, [
      { key: 'w1', kind: 'word', op: 'add', name: REJ_WORD, abbr: 'GTBM' },
      { key: 't1', kind: 'term', op: 'add', name: REJ_TERM.name, abbr: REJ_TERM.abbr, dom: REJ_TERM.dom },
    ]);
    await reject(da, rejDoc, REJ_WHY);
    for (const p of [mod, da, own]) await p.context().close();
  });

  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await markReturned(page, 'tmod');
  });

  test('[BH-dictionary-130] 같은 이름이 기관 사전에 있으면 ‘이미 기관 사전에 있습니다({ID}) — [변경 담기]를 쓰세요’', async ({ page }) => {
    await openPanel(page);
    await fillWord(page, { name: ORG.word, abbr: 'GTGQ' });
    await page.locator('#add-word').click();
    await expect(toastOf(page, `‘${ORG.word}’은 이미 기관 사전에 있습니다(${orgWordId}) — [변경 담기]를 쓰세요`)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-142] 입력 중 같은 이름이 진행 중 신청에 있으면 ‘{신청번호}에서 같은 이름을 신청 중’ 막힘', async ({ page }) => {
    await openPanel(page);
    await fillWord(page, { name: OPEN_WORD, abbr: 'GTJQ' });
    await expect(page.locator('#wd-err')).toContainText(`${openDoc}에서 같은 이름을 신청 중`);
  });

  test('[BH-dictionary-131] 같은 이름이 다른 진행 중 신청에 있을 때 [바구니에 담기] — ‘{신청번호}에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)’', async ({ page }) => {
    await openPanel(page);
    await fillWord(page, { name: OPEN_WORD, abbr: 'GTJQ' });
    await page.locator('#add-word').click();
    await expect(toastOf(page, `‘${OPEN_WORD}’은 ${openDoc}에서 신청 중입니다 — 그 신청 내용을 열어 보세요(조회 전용)`)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-123] 분석 결과에 승인 전 단어 — ‘단어가 아직 승인 전입니다 — 승인 뒤 다시 분석됩니다.’ · 확인 필요 · 약어 비움', async ({ page }) => {
    await openPanel(page);
    await chip(page, 'term');
    await page.locator('#tm-name').fill(`${OPEN_WORD}명`);
    await expect(formOf(page, 'term')).toContainText(`‘${OPEN_WORD}’ 단어가 아직 승인 전입니다 — 승인 뒤 다시 분석됩니다.`, { timeout: 5_000 });
    await expect(formOf(page, 'term').getByText('확인 필요', { exact: true })).toBeVisible();
    await expect(page.locator('#tm-abbr')).toHaveValue('');
  });

  test('[BH-dictionary-176][BH-dictionary-180] 변경 행 — ‘변경 · 단어’ · 칸별 이전 → 이후 · ‘칸 n’, [고치기]로 그 행 값의 변경 폼', async ({ page }) => {
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${orgWordId}`)}`);
    await page.getByRole('button', { name: '변경 담기' }).first().click();
    const chg = page.locator('#chg-body');
    await expect(chg).toBeVisible();
    await chg.getByLabel('설명').fill('바꾼 설명');
    await page.locator('#cf-ok').click();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    const row = rowOf(page, ORG.word);
    // BH-176 칸별 이전 → 이후 · 상태 ‘칸 1’
    await expect(row).toContainText('변경 · 단어');
    await expect(row).toContainText(new RegExp(`설명\\s*${ORG_DESC}\\s*→\\s*바꾼 설명`));
    await expect(row).toContainText('칸 1');
    await page.locator('#rq-why').fill('변경 시험');
    await expect(page.locator('#rq-go')).toBeEnabled();
    // BH-180 [고치기] → 그 행 값으로 변경 폼
    await row.getByRole('button', { name: /고치기/ }).click();
    await expect(chg).toBeVisible();
    await expect(chg.getByLabel('영문약어명')).toHaveValue(ORG.abbr);
    await expect(chg.getByLabel('설명')).toHaveValue('바꾼 설명');
  });

  test('[BH-dictionary-176][BH-dictionary-187] 바꾼 칸이 없는 변경 행 — ‘바꾼 칸이 없습니다 — [고치기]’ · 상태 ‘확인’ · [신청하기] 흐림 + 이유', async ({ page }) => {
    // 화면으로는 바꾼 칸 없는 변경 행을 담을 수 없다(목업 dictionary.html 561줄 — 변경 폼은 ‘바뀐 칸이 없습니다’로 담지 않음,
    // 742 ~ 743줄 — 여러 항목 [변경 담기]는 직접 등록 표로). 이 행은 저장된 바구니(이전 판 · 다른 탭)에서만 생기므로
    // 브라우저에 저장된 바구니(DB 아님 — 화면이 쓰는 neodb-basket-{계정})를 그 모양으로 준비한다(T-P2-G6F34)
    await page.goto('/dictionary');
    await page.evaluate(
      ([key, row]) => localStorage.setItem(key, JSON.stringify({ items: [row], reason: '', dupWhy: '', at: new Date().toISOString() })),
      ['neodb-basket-tmod', { key: 'g6f34-nochg', kind: 'word', op: 'change', id: orgWordId, ver: 1, name: ORG.word, abbr: ORG.abbr, chg: {} }] as const,
    );
    await openPanel(page);
    const row = rowOf(page, ORG.word);
    await expect(row).toContainText('변경 · 단어');
    await expect(row).toContainText('바꾼 칸이 없습니다 — [고치기]');
    await expect(row).toContainText('확인');
    await page.locator('#rq-why').fill('변경 시험');
    await expect(page.locator('#rq-go')).toBeDisabled();
    await expect(panelOf(page).locator('[data-btn="rq-go"]')).toHaveText('변경 행에 바꾼 칸이 없습니다 — [고치기]로 값을 바꾸세요');
  });

  test('[BH-dictionary-177] 단어 약어 변경에 따라 자동으로 담긴 용어 행 — ‘변경 · 자동’ · 함께 반영 · 단어 행을 빼면 함께 빠짐', async ({ page }) => {
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${orgWordId}`)}`);
    await page.getByRole('button', { name: '변경 담기' }).first().click();
    const chg = page.locator('#chg-body');
    await expect(chg).toBeVisible();
    await chg.getByLabel('영문약어명').fill('GTGX');
    await page.locator('#cf-ok').click();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    const auto = rowOf(page, ORG.term);
    await expect(auto).toContainText('변경 · 자동');
    await expect(auto).toContainText(`단어 ‘${ORG.word}’ 변경에 따름`);
    await expect(auto).toContainText('함께 반영');
    await expect(auto).toContainText('자동');
    await expect(auto.getByRole('button', { name: /바구니에서 빼기/ })).toHaveCount(0);
    await rowsOf(page).filter({ hasText: '변경 · 단어' }).getByRole('button', { name: /바구니에서 빼기/ }).click();
    await expect(rowsOf(page)).toHaveCount(0);
  });

  test('[BH-dictionary-208] [바구니에 합치기] — 같은 항목의 변경끼리는 칸별로 합쳐 두 값이 모두 남음', async ({ page }) => {
    const openChange = async () => {
      await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${orgWordId}`)}`);
      await page.getByRole('button', { name: '변경 담기' }).first().click();
      await expect(page.locator('#chg-body')).toBeVisible();
    };
    // 변경 A(설명) → 초안으로 보관
    await openChange();
    await page.locator('#chg-body').getByLabel('설명').fill('합치기 설명');
    await page.locator('#cf-ok').click();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    await expect(rowOf(page, ORG.word)).toContainText('칸 1');
    await saveDraft(page);
    // 변경 B(영문명) → 지금 바구니
    await openChange();
    await page.locator('#chg-body').getByLabel('영문명').fill('Merged Eng');
    await page.locator('#cf-ok').click();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    await page.locator('#dr-open').click();
    await page.locator('#dr-menu').getByRole('menuitem').first().getByRole('button', { name: '바구니에 합치기' }).click();
    await expect(toastOf(page, /^초안 ‘[^’]+’에서 1건을 합쳤습니다/)).toBeVisible();
    const row = rowOf(page, ORG.word);
    await expect(rowsOf(page).filter({ hasText: '변경 · 단어' })).toHaveCount(1);
    await expect(row).toContainText(/설명\s*지투 설명 원본\s*→\s*합치기 설명/);
    await expect(row).toContainText(/영문명\s*G Two Word\s*→\s*Merged Eng/);
    await expect(row).toContainText('칸 2');
  });

  test('[BH-dictionary-177] 자동으로 담긴 용어가 다른 신청에서 진행 중이면 ‘{신청번호} 진행 중’(함께 반영 아님)', async ({ page }) => {
    // 그 용어의 변경 신청을 먼저 진행 중으로 만든다(tmod — 실제 API)
    const pend = await createDoc(page, `용어 ${ORG.term} 변경`, [
      { key: 't1', kind: 'term', op: 'change', name: ORG.term, abbr: ORG.termAbbr, itemId: orgTermId, itemVer: 1, after: { description: '진행 중 변경' } },
    ]);
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${orgWordId}`)}`);
    await page.getByRole('button', { name: '변경 담기' }).first().click();
    const chg = page.locator('#chg-body');
    await expect(chg).toBeVisible();
    await chg.getByLabel('영문약어명').fill('GTGY');
    await page.locator('#cf-ok').click();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    const auto = rowOf(page, ORG.term);
    await expect(auto).toContainText('변경 · 자동');
    await expect(auto).toContainText(`${pend} 진행 중`);
    await expect(auto).not.toContainText('함께 반영');
  });

  test('[BH-dictionary-125] 목록에 없는 도메인(바구니에서 불러온 값)은 도메인 목록에 더해 고름', async ({ page }) => {
    await page.goto(`/dictionary?redo=${encodeURIComponent(rejDoc)}`);
    await expect(panelOf(page)).toBeVisible();
    await rowOf(page, REJ_TERM.name).getByRole('button', { name: /폼으로 불러와 고치기/ }).click();
    await expect(page.locator('#tm-name')).toHaveValue(REJ_TERM.name);
    await expect(page.locator('#tm-dom')).toHaveValue(REJ_TERM.dom, { timeout: 5_000 });
    await expect(page.locator('#tm-dom option', { hasText: REJ_TERM.dom })).toHaveCount(1);
  });

  test('[BH-dictionary-160] 승인 전 구성 단어는 분석 결과에 ‘{단어}(승인 전)’', async ({ page }) => {
    await openPanel(page);
    await chip(page, 'entity');
    await page.locator('#en-name').fill(`${OPEN_WORD}기본`);
    await expect(page.locator('#en-res')).toContainText(`${OPEN_WORD}(승인 전)`, { timeout: 5_000 });
  });

  // D-091 덧붙임 22 — 목록 영문명 eng(F-814) — T-P3-008 · 009로 계약 · 화면이 생겨 T-P3-038에서 풀었다
  test('[BH-dictionary-213] 기호가 든 영문명 · 설명 — 목록 행 · 검색어 강조 · 상세에서 글자 그대로', async ({ page }) => {
    await page.goto(`/dictionary?q=${encodeURIComponent('G&T')}`);
    const main = page.locator('main');
    const row = main.getByRole('row').filter({ hasText: SYM.word });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(SYM.eng); // 강조로 글자가 나뉘어도 원문 그대로
    await expect(row.locator('w, b:text-is("기호")')).toHaveCount(0);
    await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${symWordId}`)}`);
    const pane = page.getByRole('complementary', { name: '항목 상세' });
    await expect(pane).toContainText(SYM.eng);
    await expect(pane).toContainText(SYM.desc);
    await expect(pane.locator('b', { hasText: /^기호$/ })).toHaveCount(0);
  });

  test('[BH-dictionary-213] 저장한 검색 이름의 기호 — 메뉴 본문 · aria-label 글자 그대로', async ({ page }) => {
    const nm = `<s>검색</s>&"'`;
    await page.goto(`/dictionary?q=${encodeURIComponent(SYM.word)}`);
    await page.getByRole('button', { name: '저장한 검색' }).click();
    await page.getByLabel('저장할 검색 이름').fill(nm);
    await page.locator('#ss-menu').getByRole('button', { name: '저장', exact: true }).click();
    const menu = page.locator('#ss-menu');
    if (!(await menu.isVisible())) await page.getByRole('button', { name: '저장한 검색' }).click();
    await expect(menu).toContainText(nm);
    await expect(menu.locator('s', { hasText: '검색' })).toHaveCount(0);
    await expect(menu.getByRole('button', { name: new RegExp(`^${nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} 링크`) })).toHaveCount(1);
  });

  // D-091 덧붙임 23 — 제정 차수 필터(F-819 · F-305) — T-P3-008 · 009로 생겨 T-P3-038에서 풀었다
  test('[BH-dictionary-219] 필터 팝오버에서 ‘제정 차수’ 고르기 — 그 차수에 제정된 항목만, 다른 차수 · 차수 없는 항목(기관 미공표 · 행정코드)은 빠짐', async ({ page }) => {
    await page.goto('/dictionary');
    await page.getByRole('button', { name: /^필터/ }).click();
    await expect(page.getByLabel('제정 차수')).toBeVisible();
    await page.getByLabel('제정 차수').selectOption({ label: '8차에 제정' });
    await expect(page.locator('main')).toContainText('제정 차수: 8차에 제정');
    await expect(page).toHaveURL(/fcha=8/);
    const q = page.getByLabel('사전 검색', { exact: true });
    const rowsNamed = (n: string) => page.locator('main').getByRole('row').filter({ hasText: n });
    // 검색어마다 그 검색어 · fcha=8 응답을 받고, 그 응답이 화면에 그려진 것(결과 줄 ‘{응답 total}건 · ‘검색어’’)을 확인한 뒤 부재를 본다 —
    // 새 응답을 기다리는 동안 이전 결과(placeholderData)가 남아 있어 그 틈에 0건 단언이 먼저 통과하지 않게(TP3038-07 · TP3038-R1-01).
    // 결과 줄 건수는 이전 결과를 보이는 동안 비워 두고(DictionaryPage ct — refetching이면 null) 새 응답의 total로만 채운다
    const search = async (v: string) => {
      const resp = page.waitForResponse((r) => {
        const u = new URL(r.url());
        return u.pathname === '/api/v1/dictionary/search' && u.searchParams.get('q') === v && u.searchParams.get('fcha') === '8';
      });
      await q.fill(v);
      const r = await resp;
      expect(r.ok(), `검색 ${v} 응답`).toBe(true);
      const total = Number(((await r.json()) as { total?: number }).total);
      expect(Number.isFinite(total), `검색 ${v} 응답 total`).toBe(true);
      await expect(page.locator('#lh'), `${v} 결과가 그려짐(결과 줄 ‘${total}건 · ‘${v}’’)`).toContainText(`${total.toLocaleString('en-US')}건 · ‘${v}’`);
    };
    await search('가계수표'); // 공통 8차(2025-11)
    await expect(rowsNamed('가계수표').first()).toBeVisible();
    // 이름이 정확히 그 검색어인 행(‘감가상각’ 검색은 8차 용어 ‘감가상각연월’ 등도 걸린다 — 그 행은 남아야 맞다)
    const rowExact = (n: string) => page.locator('main table').first().locator('tbody tr[data-id]').filter({ has: page.locator('td b', { hasText: new RegExp(`^${n}$`) }) });
    for (const v of ['감가상각' /* 공통 7차(2024-11) */, '가족관계' /* 행정표준코드 — 차수 없음 */, ORG.word /* 기관 — 아직 공표 차수 없음 */]) {
      await search(v);
      await expect(rowExact(v), `${v} 빠짐`).toHaveCount(0);
    }
    // 조건을 빼면 같은 검색어로 다시 보임 — 위 부재가 검색어 탓이 아니라 차수 조건 탓
    for (const v of ['감가상각', '가족관계', ORG.word]) {
      await page.goto(`/dictionary?q=${encodeURIComponent(v)}`);
      await expect(rowExact(v), `${v} 조건 없이 보임`).toHaveCount(1);
    }
  });

  test('[BH-dictionary-201] ?redo=회수한 내 문서 — 그 문서의 항목 · 사유로 바구니가 채워지고 보완 안내', async ({ page }) => {
    const wd = await createDoc(page, '단어 지투회말 등록', [{ key: 'w1', kind: 'word', op: 'add', name: '지투회말', abbr: 'GTHM' }]);
    const d = await docOf(page, wd);
    const r = await page.request.post(`/api/v1/approvals/${wd}/withdraw`, { headers: { 'if-match': verOf(d) }, data: { why: '회수 시험' } });
    expect(r.status(), await r.text()).toBe(200);
    await page.goto(`/dictionary?redo=${encodeURIComponent(wd)}`);
    await expect(panelOf(page)).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowOf(page, '지투회말')).toHaveCount(1);
    await expect(page.locator('#rq-why')).toHaveValue('보강 시험 데이터');
    await expect(panelOf(page)).toContainText(`${wd} 보완해서 다시 신청`);
  });

  test('[BH-dictionary-201] 반려로 돌아온 그 문서 항목뿐인 바구니에서 ?redo — 초안으로 보관하지 않음(초안 수 그대로)', async ({ page, browser, baseURL }) => {
    const bd = await createDoc(page, '단어 지투항말 등록', [{ key: 'w1', kind: 'word', op: 'add', name: '지투항말', abbr: 'GTHG' }]);
    // tda 항목별 반려 → 그 항목이 신청자 바구니로 돌아옴(목업 approvals.html 857 — back: ‘{문서} 항목 반려: {사유}’)
    const da = await pageAs(browser, baseURL!, 'tda');
    const d = await docOf(da, bd);
    const itemKey = String(((d.items as Array<{ key: string }>) ?? [])[0]?.key ?? 'w1');
    const r = await da.request.post(`/api/v1/approvals/${bd}/reject-items`, { headers: { 'if-match': verOf(d) }, data: { why: '항목 반려 시험', items: [itemKey] } });
    expect(r.status(), await r.text()).toBe(200);
    await da.context().close();
    // 바구니는 브라우저에 있어 서버가 반려 항목을 밀어 넣을 수 없다 — 제품은 반려 알림의 ?redo 링크로 돌려받는다(목업 approvals.html 857 back과 같은 결과).
    // 그 링크로 바구니를 ‘그 문서 항목뿐’으로 만든 뒤(T-P2-G6F34), 다시 ?redo를 열 때 초안으로 보관하지 않는지 본다
    await page.goto(`/dictionary?redo=${encodeURIComponent(bd)}`);
    await expect(panelOf(page)).toBeVisible();
    await expect(rowOf(page, '지투항말')).toContainText('반려되어 돌아옴');
    const draftsBefore = (await page.locator('#dr-n').textContent())?.trim() ?? '';
    await page.goto(`/dictionary?redo=${encodeURIComponent(bd)}`);
    await expect(panelOf(page)).toBeVisible();
    await expect(panelOf(page)).toContainText(`${bd} 보완해서 다시 신청`);
    await expect(toastOf(page, '보완 신청을 열면서 지금 바구니는 초안으로 보관했습니다')).toHaveCount(0);
    await expect(page.locator('#dr-n')).toHaveText(draftsBefore);
  });

  test('[BH-dictionary-175] 반려되어 돌아온 행 — 행 아래 ‘반려되어 돌아옴 · {사유}’', async ({ page }) => {
    await page.goto(`/dictionary?redo=${encodeURIComponent(rejDoc)}`);
    await expect(panelOf(page)).toBeVisible();
    await expect(rowOf(page, REJ_WORD).filter({ hasNotText: REJ_TERM.name })).toContainText(`반려되어 돌아옴 · ${REJ_WHY}`);
  });

  test('[BH-dictionary-201] ?redo=내 반려 문서 — 그 문서 항목 · 사유로 바구니 채움 · 패널 열림 · 지금 바구니 자동 보관 + 알림 · 보완 안내', async ({ page }) => {
    await openPanel(page);
    await addWord(page, { name: '시험보관말', abbr: 'ZQBG' });
    await page.goto(`/dictionary?redo=${encodeURIComponent(rejDoc)}`);
    await expect(panelOf(page)).toBeVisible();
    await expect(toastOf(page, '보완 신청을 열면서 지금 바구니는 초안으로 보관했습니다')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(rowOf(page, REJ_WORD).filter({ hasNotText: REJ_TERM.name })).toHaveCount(1);
    await expect(rowOf(page, REJ_TERM.name)).toHaveCount(1);
    await expect(rowOf(page, '시험보관말')).toHaveCount(0);
    await expect(page.locator('#rq-why')).toHaveValue('보강 시험 데이터');
    const p = panelOf(page);
    await expect(p).toContainText(`${rejDoc} 보완해서 다시 신청`);
    await expect(p).toContainText(`의견: ${REJ_WHY}`);
    await expect(p).toContainText('새 신청번호가 만들어집니다');
    await page.locator('#dr-open').click();
    await expect(page.locator('#dr-menu').getByRole('menuitem').filter({ hasText: /자동 보관 · / })).toContainText('1건');
  });

  test('[BH-dictionary-202] ?redo=보완할 수 없는 문서(진행 중) — ‘보완할 수 있는 상태가 아닙니다’, 바구니 그대로', async ({ page }) => {
    await openPanel(page);
    await addWord(page, { name: '시험그대말', abbr: 'ZQGD' });
    await page.goto(`/dictionary?redo=${encodeURIComponent(openDoc)}`);
    await expect(toastOf(page, new RegExp(`^${openDoc}는 내가 보완할 수 있는 상태가 아닙니다\\(.+\\)$`))).toBeVisible();
    if (!(await panelOf(page).isVisible())) await page.locator('#b-req').click();
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(rowOf(page, '시험그대말')).toHaveCount(1);
  });
});

// ───────── 필터 — 제정 차수 ─────────
test.describe('필터 팝오버 — 제정 차수(FB-6)', () => {
  // D-091 덧붙임 23 — 제정 차수 필터(F-819 · F-305) — T-P3-008 · 009로 생겨 T-P3-038에서 풀었다
  test('[BH-dictionary-219] ?fcha=8 — ‘8차에 제정’ 항목만, 조건 칩 ‘제정 차수: 8차에 제정’, 주소에 fcha', async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tview');
    await page.goto('/dictionary?all=1'); // 빈 검색은 최근 변경 8건(목업 isRecent) — 전체 수는 [전체 보기](all=1)
    const status = page.locator('main').getByRole('status');
    await expect(status).toHaveText(/[\d,]+건/);
    const all = Number((await status.innerText()).replace(/[^\d]/g, ''));
    await page.goto('/dictionary?fcha=8');
    await expect(page.locator('main')).toContainText('제정 차수: 8차에 제정');
    await expect(page).toHaveURL(/fcha=8/);
    await expect(status).toHaveText(/[\d,]+건/);
    const n = Number((await status.innerText()).replace(/[^\d]/g, ''));
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(all);
    // 필터 팝오버의 선택지 — ‘{n}차에 제정’
    await expect(page.locator('#fcha option', { hasText: '8차에 제정' })).toHaveCount(1);
  });
});

// ───────── 시스템이 있어야 하는 행(적용 범위 · DBMS 전용 타입) — 파일 끝에서 시스템을 API로 만든다 ─────────
test.describe('시스템 전용 적용 범위 · DBMS 전용 타입(tadm이 Oracle 시스템을 API로 등록)', () => {
  // 시스템 코드는 tmod 담당 시스템(test-accounts systems: ['ERP']) — 외주 모델러는 담당 시스템만 보여(시스템 목록 열람 범위) 다른 코드면 적용 범위 선택지에 없다(시드에는 시스템이 없다)
  const SYS = { code: 'ERP', name: '시험오라클', dbms: 'Oracle', schema: 'ERP' };

  test.beforeAll(async ({ browser, baseURL }) => {
    const adm = await pageAs(browser, baseURL!, 'tadm');
    const r = await adm.request.post('/api/v1/systems', { headers: { 'idempotency-key': `g6b09-sys-${Date.now()}` }, data: SYS });
    expect([200, 201], await r.text()).toContain(r.status());
    await adm.context().close();
  });

  test.beforeEach(async ({ page, accountAuth }) => {
    await loginAs(page, accountAuth, 'tmod');
    await markReturned(page, 'tmod');
    await openPanel(page);
  });

  test('[BH-dictionary-132] 새 항목 적용 범위를 시스템으로 두면 그 범위로 담기고 알림 뒤에 ‘· 적용 범위 {시스템}’', async ({ page }) => {
    await expect(page.getByLabel('새 항목 적용 범위')).toBeVisible(); // 목업 rq-scope
    await page.locator('#rq-scope').selectOption({ label: SYS.name });
    await addWord(page, { name: '시험범말', abbr: 'ZQBO' });
    await expect(toastOf(page, `‘시험범말’을 바구니에 담았습니다 · 적용 범위 ${SYS.name}`)).toBeVisible();
    await expect(rowOf(page, '시험범말')).toContainText(`${SYS.name} 전용`); // BH-174 신규 행의 전용 범위
  });

  test('[BH-dictionary-174] 신규 행 — 시스템 전용 항목은 ‘{시스템} 전용’', async ({ page }) => {
    await expect(page.getByLabel('새 항목 적용 범위')).toBeVisible();
    await page.locator('#rq-scope').selectOption({ label: SYS.name });
    await addWord(page, { name: '시험전용말', abbr: 'ZQJY' });
    await expect(rowOf(page, '시험전용말')).toContainText(`${SYS.name} 전용`);
  });

  test('[BH-dictionary-146] DBMS 전용 타입을 고르면 ‘{DBMS} 전용 — 다른 DBMS 시스템에서는 변환 불가’', async ({ page }) => {
    await chip(page, 'domain');
    const opt = page.locator('#dm-type option', { hasText: 'XML' });
    await expect(opt).toHaveCount(1);
    await page.locator('#dm-type').selectOption({ value: (await opt.getAttribute('value'))! });
    await expect(formOf(page, 'domain')).toContainText('Oracle 전용 — 다른 DBMS 시스템에서는 변환 불가');
  });
});
