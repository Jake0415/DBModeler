// T-P2-G6B16 P2 끝 관문 보강 (A) — 사전 신청 · 바구니 · 결재 · 사전 보기 행(MD · PN · SC · ST · MO · DG-R05) 동작 E2E. 실제 API · 실제 브라우저.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음):
// - docs/ux/mockups/dictionary.html: 바구니 · 신청 패널 105 ~ 180(종류 칩 111 · 폼 118 ~ 175 · 바구니 180), 상세 바닥 391 ~ 399(변경 · 사용 중지 · 삭제 담기 ·
//   복사해서 신규 · ‘진행 중이라 새 신청 불가’), 일괄 막대 89 ~ 91, 의존 순서 507(‘함께 올린 … 다음에 판정’), basketAct 528(‘… n건을 바구니에 담았습니다’),
//   copyNew 571 ~ 579(같은 종류 폼 · 토스트 · 이름 선택), 초안 711 ~ 735.
// - docs/ux/mockups/approvals.html: 상자 189(대기함 · 내 신청 · 참조함) · 상세 718(신청 · 참조) · MO-22 · MO-23.
// - docs/ux/mockups/dict-grid.html(직접 등록) · std-common.html(행정표준코드) · settings.html 기관 › 결재 65.
// - 동작 문장: docs/spec/da-feature-spec/30-metadata-design.md MD-01 ~ 41 표(117 ~ 189) · 20-priority.md ST-R01 · 05 · 06 · 10 · docs/ux/02-flows.md PN-12 · SC-11 · SC-18 · SC-20 · PN-21 · MO-22 · MO-23.
// 데이터: 시드 사전(공통표준 8차)에 기관 항목은 없다 — 기관 단어는 tmod가 화면으로 신청하고 tda · town이 API로 승인해 만든다(DB 직접 쓰기 없음).
// 파일 시작에 DB를 시드 TEMPLATE으로 다시 만들고 끝에 되돌린다(resetScenarioBeforeAll — behaviors = chromium-db 프로젝트).
// 구현이 기대와 다르면 실패로 둔다(skip · fixme 없음).
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { basketWords, getDoc, loginWith, openAs, openDoc, readPolicy, rejectInPanel, restorePolicy, savePolicy, testPassword, type NewWord, type Policy } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const panelOf = (p: Page) => p.getByRole('complementary', { name: '바구니 · 신청하기' });
const qRows = (p: Page) => p.locator('#q-body tr[data-key]');
const detailOf = (p: Page) => p.getByRole('complementary', { name: '항목 상세' });
const isApprPost = (r: { url(): string; request(): { method(): string } }) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST';

/**
 * 사전 목록 상태 — 건수 표시(목업 dictionary.html 313 #lh ‘n건’) · 첫 행 · 끝까지 스크롤한 뒤 마지막 행.
 * 목록이 가상화라 그려진 DOM 행 수로 비교하지 않는다(F-698 ③). 읽은 뒤 목록을 맨 위로 되돌린다.
 */
async function listState(p: Page): Promise<{ count: number; first: string; last: string }> {
  const head = p.locator('#lh b').first();
  await expect(head).toHaveText(/^[\d,]+건$/, { timeout: 5_000 });
  const count = Number(((await head.textContent()) ?? '').replace(/[^\d]/g, ''));
  // 데이터 행만 — 가상화 여백(tr.vpad) · 다음 페이지 감시 행(tr.more)은 data-id 가 없다(TPG6F28-02)
  const rows = p.locator('#rows tr[data-id]');
  await expect(rows.first()).toBeVisible({ timeout: 5_000 });
  const first = (await rows.first().getAttribute('data-id')) ?? '';
  expect(first, '첫 행 id').not.toBe('');
  // 스크롤 상자를 끝까지 내려 마지막 페이지까지 다 받는다 — 마지막 데이터 행의 순번(aria-rowindex − 1, 머리 줄 = 1)이 건수 표시와 같아질 때까지
  await expect
    .poll(
      async () => {
        await rows.last().evaluate((el) => {
          let n: HTMLElement | null = el.parentElement;
          while (n && n.scrollHeight <= n.clientHeight) n = n.parentElement;
          if (n) n.scrollTop = n.scrollHeight;
        });
        return Number(await rows.last().getAttribute('aria-rowindex')) - 1;
      },
      { message: '끝까지 스크롤하면 마지막 데이터 행 순번 = 건수 표시', timeout: 60_000, intervals: [150] },
    )
    .toBe(count);
  await expect(p.locator('#rows tr.more'), '마지막 페이지까지 받음 — 다음 페이지 감시 행 없음').toHaveCount(0);
  const last = (await rows.last().getAttribute('data-id')) ?? '';
  expect(last, '마지막 행 id').not.toBe('');
  await rows.first().evaluate((el) => {
    let n: HTMLElement | null = el.parentElement;
    while (n && n.scrollHeight <= n.clientHeight) n = n.parentElement;
    if (n) n.scrollTop = 0;
  });
  return { count, first, last };
}

async function openPanel(p: Page): Promise<Locator> {
  if (!/\/dictionary/.test(p.url())) await p.goto('/dictionary');
  const panel = panelOf(p);
  if (!(await panel.isVisible())) await p.locator('#b-req').click();
  await expect(panel).toBeVisible();
  return panel;
}
async function chip(p: Page, k: 'word' | 'domain' | 'term' | 'entity' | 'code'): Promise<Locator> {
  const panel = await openPanel(p);
  await panel.locator(`.chip[data-rq="${k}"]`).click();
  const form = p.locator(`.rq-form[data-rq="${k}"]`);
  await expect(form).toBeVisible();
  return form;
}
/** 로그인 화면을 거쳐 로그인 */
async function signIn(p: Page, id: string): Promise<void> {
  expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
}
/** 바구니 → 사유(행 사유 · 약어 중복 사유 포함) → 신청(경고면 한 번 더) — 응답과 보낸 본문 */
async function submit(p: Page, why: string) {
  await p.locator('#rq-why').fill(why);
  // 서버 검사 결과(비슷한 약어 → 중복 허용 사유 칸)는 늦게 붙는다 — 잠깐 기다려 본다
  await p.locator('#dup-why').waitFor({ state: 'visible', timeout: 3_000 }).catch(() => undefined);
  if (await p.locator('#dup-why').isVisible()) await p.locator('#dup-why').fill('시험용 새 약어');
  // 삭제 · 사용 중지 행의 행 사유 칸
  for (const inp of await qRows(p).locator('input[type="text"], input:not([type]), textarea').all()) if (await inp.isVisible()) await inp.fill(`${why} — 행 사유`);
  const created = p.waitForResponse(isApprPost);
  const go = p.locator('#rq-go');
  await expect(go).toBeEnabled({ timeout: 15_000 });
  // 경고가 있으면 첫 누름은 신청을 보내지 않고 버튼이 ‘경고 확인 후 신청하기’로 바뀐다(목업 rq-go) — 고정 대기 대신
  // 신청 POST가 시작되거나 · 경고 확인 상태가 될 때까지 본다(POST 뒤 결재함으로 옮겨 버튼이 사라져도 기다리지 않음)
  let posted = false;
  const onReq = (q: { method(): string; url(): string }) => {
    if (q.method() === 'POST' && new URL(q.url()).pathname === '/api/v1/approvals') posted = true;
  };
  p.on('request', onReq);
  try {
    await go.click();
    const warned = async () => /경고 확인/.test((await go.textContent({ timeout: 1_000 }).catch(() => '')) ?? '');
    await expect.poll(async () => posted || (await warned()), { timeout: 30_000, message: '신청 POST 시작 또는 경고 확인 상태' }).toBe(true);
    if (!posted) await go.click();
  } finally {
    p.off('request', onReq);
  }
  const res = await created;
  const body = res.request().postDataJSON() as { items: Array<{ kind: string; op: string; name: string; itemId?: string; after?: Record<string, unknown> }>; cc?: string[] };
  return { res, body };
}
/** 새 단어를 담아 신청 → 문서 번호 */
async function reqWords(p: Page, words: readonly NewWord[], why: string): Promise<string> {
  await p.goto('/dictionary');
  await basketWords(p, words);
  const { res } = await submit(p, why);
  expect(res.status(), `신청 — ${await res.text()}`).toBe(201);
  return ((await res.json()) as { id: string }).id;
}
/** 결재 승인(API — 준비 단계) : tda → (최종 단계가 남으면) town */
async function approveAll(browser: Browser, id: string): Promise<string> {
  let step = '';
  for (const who of ['tda', 'town']) {
    const p = await openAs(browser, BASE, who);
    const d = (await getDoc(p, id)).doc;
    if (d && d.actions && (d.actions.approve || d.myTurn)) {
      const r = await p.request.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'G6B16 준비 승인' } });
      expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
      step = ((await r.json()) as { step: string }).step;
    }
    await p.context().close();
    if (step === 'done') break;
  }
  expect(step, `문서 ${id} 승인 완료`).toBe('done');
  return step;
}
/** 설명(이전 값)이 있는 새 기관 단어를 만들고(신청 → 승인) 설명을 이후 값으로 바꾸는 변경 신청 → 변경 문서 번호 */
async function changeDescDoc(browser: Browser, mod: Page, name: string, abbr: string, before: string, after: string): Promise<string> {
  const f = await chip(mod, 'word');
  await f.locator('#wd-name').fill(name);
  await f.locator('#wd-abbr').fill(abbr);
  await f.locator('#wd-eng').fill(`${abbr} Word`);
  await f.locator('#wd-desc').fill(before);
  await mod.locator('#add-word').click();
  await expect(qRows(mod)).toHaveCount(1);
  const s1 = await submit(mod, `${name} 준비`);
  expect(s1.res.status(), await s1.res.text()).toBe(201);
  await approveAll(browser, ((await s1.res.json()) as { id: string }).id);
  const d = await openItem(mod, name);
  await expect(d).toContainText(before);
  await d.getByRole('button', { name: '변경 담기' }).click();
  await mod.locator('#chg-body').getByLabel('설명').fill(after);
  await mod.locator('#cf-ok').click();
  const s2 = await submit(mod, `${name} 설명 변경`);
  expect(s2.res.status(), await s2.res.text()).toBe(201);
  return ((await s2.res.json()) as { id: string }).id;
}
/** 기관 단어를 찾아 상세를 연다 */
async function openItem(p: Page, name: string): Promise<Locator> {
  await p.goto(`/dictionary?q=${encodeURIComponent(name)}`);
  const row = p.locator('#rows tr').filter({ hasText: name }).first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.click();
  const d = detailOf(p);
  await expect(d).toBeVisible();
  return d;
}

// ── 기관 단어(이 파일 공용) — 파일 시작에 화면 신청 + API 승인으로 만든다 ──
const ORG = [
  { name: '보강첫말', abbr: 'QWPLM', eng: 'Gbsx First' },
  { name: '보강둘말', abbr: 'ZXKVB', eng: 'Gbsx Second' },
  { name: '보강셋말', abbr: 'JHGTR', eng: 'Gbsx Third' },
  { name: '보강넷말', abbr: 'YUWQZ', eng: 'Gbsx Fourth' },
];
let firstBody: Record<string, unknown> | null = null;

test.beforeAll('기관 단어 4개 — tmod 화면 신청 → tda · town API 승인', async ({ browser }) => {
  test.setTimeout(180_000);
  const p = await openAs(browser, BASE, 'tmod');
  await p.goto('/dictionary');
  await basketWords(p, ORG);
  const { res, body } = await submit(p, 'G6B16 기관 단어 준비');
  expect(res.status(), await res.text()).toBe(201);
  const id = ((await res.json()) as { id: string }).id;
  firstBody = body as unknown as Record<string, unknown>;
  await p.context().close();
  await approveAll(browser, id);
});

test.describe('사전 신청 패널 · 바구니(PN-12 · MD-01 ~ 07 · MD-13 · 14 · 18 · 19 · 34 · ST-R05 · 06 · DG-R05)', () => {
  test('[PN-12] tmod — 사전 등록 신청 패널: P2 종류 칩(단어 · 도메인 · 용어 · 엔터티 용어)마다 그 종류 폼이 열린다(‘코드’ 칩은 P3 — 장부 G6B16 결정)', async ({ page }) => {
    await signIn(page, 'tmod');
    const panel = await openPanel(page);
    await expect(panel).toBeVisible();
    // 목업 111: 단어 · 도메인 · 용어 · 엔터티 용어(· 코드 = P3)
    const chips = page.locator('#pn-request .chip[data-rq]');
    for (const [k, label, field] of [['word', '단어', '#wd-name'], ['domain', '도메인', '#dm-len'], ['term', '용어', '#tm-name'], ['entity', '엔터티 용어', '#en-name']] as const) {
      await expect(chips.filter({ hasText: new RegExp(`^${label}$`) })).toHaveCount(1);
      const f = await chip(page, k);
      await expect(f.locator(field)).toBeVisible();
    }
  });

  test('[MD-01] tmod — 단어 담기 → 바구니 ‘신규 · 단어’ → 사유와 신청 → 201 · 결재함으로(신청번호) · 그 문서에 단어', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'word');
    await f.locator('#wd-name').fill('보강신청말');
    await f.locator('#wd-abbr').fill('PLMKO');
    await f.locator('#wd-eng').fill('Gbsx Apply');
    await page.locator('#add-word').click();
    await expect(qRows(page)).toHaveCount(1);
    await expect(qRows(page).first()).toContainText('보강신청말');
    await expect(qRows(page).first()).toContainText('단어');
    const { res, body } = await submit(page, 'MD-01 단어 신청 시험');
    expect(res.status(), await res.text()).toBe(201);
    expect(body.items).toEqual([expect.objectContaining({ kind: 'word', op: 'add', name: '보강신청말' })]);
    const id = ((await res.json()) as { id: string }).id;
    expect(id).toBeTruthy();
    await expect(page).toHaveURL(/\/approvals\?/);
    // 신청번호가 생겼고 그 문서를 열 수 있다
    const pn = await openDoc(page, id);
    await expect(pn).toContainText('보강신청말');
  });

  test('[MD-02] tmod — 형식단어 ‘예’ → 도메인분류 연결 안내 · 신청 본문 isFormat true(분류 없이 형식단어로 신청)', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'word');
    await f.locator('#wd-name').fill('보강형식');
    await f.locator('#wd-abbr').fill('GBFMT');
    await f.locator('#wd-eng').fill('Gbsx Format');
    await f.locator('#wd-fmt').selectOption('Y');
    // 목업 160: 형식단어를 도메인분류에 잇는 일은 도메인 그룹 · 분류에서
    await expect(page.locator('#wd-cls-f')).toBeVisible();
    await expect(page.locator('#wd-cls-f')).toContainText('도메인 그룹 · 분류');
    await page.locator('#add-word').click();
    await expect(qRows(page)).toHaveCount(1);
    const { res, body } = await submit(page, 'MD-02 형식단어 최초 등록');
    expect(res.status(), await res.text()).toBe(201);
    expect(body.items[0]).toMatchObject({ kind: 'word', op: 'add', name: '보강형식' });
    expect(body.items[0]!.after).toMatchObject({ isFormat: true });
  });

  test('[MD-03] tmod — 도메인 폼: 논리 타입 · 길이를 고르면 도메인명(형식단어 + 축약명 + 길이)이 자동으로 만들어지고 그 이름으로 바구니에 담긴다', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'domain');
    // 목업 135 ~ 155: 그룹 · 분류 · 논리 타입 · 길이 · 자동 생성 이름(dm-name)
    // 목업 137 · 138: 도메인 그룹 · 도메인분류는 고르기 상자(기존 그룹 · 분류에서 고름)
    for (const id of ['#dm-grp', '#dm-fw']) {
      const el = f.locator(id);
      await expect(el).toBeVisible();
      expect(await el.evaluate((e) => e.tagName), `${id} 고르기 상자`).toBe('SELECT');
      await el.selectOption({ index: 1 });
    }
    const types = await f.locator('#dm-type option').allTextContents();
    expect(types.length, '논리 타입 목록').toBeGreaterThan(0);
    await f.locator('#dm-type').selectOption({ index: 1 });
    await f.locator('#dm-len').fill('37');
    const fw = ((await f.locator('#dm-fw option:checked').textContent()) ?? '').trim();
    await expect(f.locator('#dm-name')).toContainText('37');
    const name = ((await f.locator('#dm-name').textContent()) ?? '').trim();
    // 도메인명 = 형식단어(분류) + 축약명 + 길이
    expect(name.startsWith(fw.split(/\s/)[0]!), `‘${name}’이 분류 ‘${fw}’로 시작`).toBe(true);
    expect(name).toMatch(/V37$/);
    await page.locator('#add-domain').click();
    await expect(qRows(page)).toHaveCount(1);
    await expect(qRows(page).first()).toContainText(name);
    await expect(qRows(page).first()).toContainText('도메인');
  });

  test('[MD-04] tmod — 용어 폼: 용어명 · 도메인 → 바구니 ‘용어’ → 신청 201(kind term)', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'term');
    await f.locator('#tm-name').fill(`${ORG[0]!.name}${ORG[1]!.name}`);
    // 목업 167 ~ 175 · MD-04: 약어는 구성 단어 약어 결합(자동) — 읽기 전용 칸
    await expect(f.locator('#tm-abbr')).toHaveValue(`${ORG[0]!.abbr}_${ORG[1]!.abbr}`, { timeout: 10_000 });
    await f.locator('#tm-dom').selectOption({ index: 1 });
    await page.locator('#add-term').click();
    await expect(qRows(page)).toHaveCount(1);
    const { res, body } = await submit(page, 'MD-04 용어 신청');
    expect(res.status(), await res.text()).toBe(201);
    expect(body.items[0]).toMatchObject({ kind: 'term', op: 'add', name: `${ORG[0]!.name}${ORG[1]!.name}` });
  });

  test('[ST-R05] tmod — 분해기: 구성 단어 · 결합 약어, 사전에 없는 단어는 ‘미등록 단어’ 표시', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'term');
    await f.locator('#tm-name').fill('고객뷁쀍');
    // BH-dictionary-122 · 목업 643 ~ 660: 사전에 없는 단어는 ‘{단어}?’ + ‘미등록 단어’
    await expect(page.locator('#tm-cands')).toContainText('고객', { timeout: 10_000 });
    await expect(page.locator('#tm-cands')).toContainText('뷁쀍?');
    await expect(page.locator('#tm-cands')).toContainText('미등록 단어');
    await expect(f.locator('#tm-abbr')).toHaveAttribute('readonly', '');
  });

  test('[MD-06] tmod — 분해 의심: 등록 단어로만 분해되지만 1음절(층)을 품으면 ‘? 의심 · 1음절’ 배지 · 자동으로 채우지 않고, 분해 결과를 눌러 확인하면 결합 약어(CUST_FLR)', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'term');
    // 고객(CUST) + 층(공통 1음절 단어) — 둘 다 공통표준 단어
    await f.locator('#tm-name').fill('고객층');
    await expect(page.locator('#tm-cands')).toContainText('고객', { timeout: 10_000 });
    await expect(page.locator('#tm-cands')).toContainText('의심 · 1음절');
    // F-798 UX 판단(목업 dictionary.html 648 · 660줄, 2026-12-10 변경 — 설계 MD-06과 같아짐): 의심이면 후보를 고르지 않은 채 두고 약어를 비운다,
    // 분해 결과를 눌러 확인하면 결합값으로 채운다(D-091 덧붙임 9의 옛 목업 649줄 기준은 이 변경으로 바뀜)
    await expect(f.locator('#tm-abbr')).toHaveValue('');
    await expect(page.locator('#tm-cands .cand.on')).toHaveCount(0);
    await page.locator('#tm-cands .cand').click();
    await expect(f.locator('#tm-abbr')).toHaveValue('CUST_FLR');
    await expect(page.locator('#tm-cands .cand.on .mono')).toHaveText('CUST_FLR');
  });

  // MD-07(T-P3-601 — rules compoundOf): 경고만(막지 않음)
  test('[MD-07] tmod — 복합어 중복 경고: 새 단어가 기존 단어 조합(고객+번호)으로 분해되면 경고 + 기존 표기 제시', async ({ page }) => {
    await signIn(page, 'tmod');
    const f = await chip(page, 'word');
    await f.locator('#wd-name').fill('고객번호');
    await f.locator('#wd-abbr').fill('GKBH');
    await f.locator('#wd-eng').fill('Customer Number Word');
    await page.locator('#add-word').click();
    // 목업 #wd-sim(경고 띠) 또는 바구니 행 경고 — 기존 단어 ‘고객’ · ‘번호’를 제시
    const warn = page.locator('#wd-sim, #q-body tr[data-key]').filter({ hasText: /고객.*번호/ });
    await expect(warn.first()).toBeVisible();
    await expect(page.locator('#pn-request')).toContainText(/조합|분해/);
  });

  test('[ST-R06][MD-34][MD-05] 용어 유형 분리 — 속성 용어 폼은 도메인 필수, 엔터티 용어 폼은 도메인 칸 없음 · 엔터티 분류어(기본) 접미 _M', async ({ page }) => {
    await signIn(page, 'tmod');
    const t = await chip(page, 'term');
    await expect(t.locator('label[for="tm-dom"]')).toContainText('도메인 *');
    const e = await chip(page, 'entity');
    await expect(e.locator('select, [id*="dom"]')).toHaveCount(0);
    await e.locator('#en-name').fill('고객기본');
    // 목업 118 ~ 123 · MD-05: 마지막 단어가 엔터티 분류어(기본)면 물리명 = 앞 단어 약어 + _M
    await expect(page.locator('#en-res')).toContainText('CUST_M', { timeout: 10_000 });
    await page.locator('#add-entity').click();
    await expect(qRows(page)).toHaveCount(1);
    await expect(qRows(page).first()).toContainText('엔터티 용어');
    await expect(qRows(page).first()).toContainText('CUST_M');
  });

  test('[MD-13] 바구니 — 담으면 머리 바구니 배지 · 패널 건수가 늘고, 새로고침해도 그대로, 빼면 0', async ({ page }) => {
    await signIn(page, 'tmod');
    await page.goto('/dictionary');
    await basketWords(page, [{ name: '보강바구니', abbr: 'BSKTQ' }]);
    await expect(page.locator('#btn-basket')).toHaveAttribute('aria-label', /바구니 1건/);
    await expect(page.locator('#q-n')).toHaveText('1');
    await page.reload();
    await openPanel(page);
    await expect(qRows(page)).toHaveCount(1);
    await expect(page.locator('#btn-basket')).toHaveAttribute('aria-label', /바구니 1건/);
    await qRows(page).first().getByRole('button', { name: /빼기|삭제|제거/ }).first().click();
    await expect(qRows(page)).toHaveCount(0);
    await expect(page.locator('#btn-basket')).toHaveAttribute('aria-label', /바구니 0건/);
  });

  test('[MD-14] 의존 순서 — 변경 · 단어 · 용어 순으로 담아도 바구니는 단어 → 용어 → 변경, 새 단어를 쓰는 용어 줄에 ‘함께 올린 … 다음에 판정’', async ({ page }) => {
    await signIn(page, 'tmod');
    // 변경 행(기관 단어 보강넷말 설명) 먼저
    const d = await openItem(page, ORG[3]!.name);
    await d.getByRole('button', { name: '변경 담기' }).click();
    await page.locator('#chg-body').getByLabel('설명').fill('MD-14 순서 시험');
    await page.locator('#cf-ok').click();
    await expect(qRows(page)).toHaveCount(1);
    await basketWords(page, [{ name: '보강새말', abbr: 'GBNWQ' }]);
    const t = await chip(page, 'term');
    await t.locator('#tm-name').fill('고객보강새말');
    // 장부 G6B09 · G6B16 결정(dictionary.html 659): 분석(0.5초)이 끝나 결합 약어가 찬 뒤에 [담기]
    await expect(page.locator('#tm-cands')).toContainText('보강새말', { timeout: 10_000 });
    await expect(t.locator('#tm-abbr')).toHaveValue('CUST_GBNWQ');
    await t.locator('#tm-dom').selectOption({ index: 1 });
    await page.locator('#add-term').click();
    await expect(qRows(page)).toHaveCount(3);
    await expect(qRows(page).nth(0)).toContainText('보강새말');
    await expect(qRows(page).nth(1)).toContainText('고객보강새말');
    await expect(qRows(page).nth(1)).toContainText(/함께 올린 .*보강새말.* 다음에 판정/);
    await expect(qRows(page).nth(2)).toContainText(ORG[3]!.name);
    await expect(qRows(page).nth(2)).toContainText('변경');
  });

  test('[MD-18] 초안 — [초안으로 보관](이름) → 바구니 비움 · [초안]에서 불러오기 → 돌아옴', async ({ page }) => {
    await signIn(page, 'tmod');
    await page.goto('/dictionary');
    await basketWords(page, [{ name: '보강초안말', abbr: 'DRFTQ' }]);
    await page.locator('#dr-save').click();
    await expect(page.locator('#dr-name')).toBeVisible();
    await page.locator('#dr-name').fill('G6B16 초안');
    await page.locator('#dr-ok').click();
    await expect(page.locator('.toast').last()).toContainText('초안으로 보관했습니다');
    await expect(qRows(page)).toHaveCount(0);
    await page.locator('#dr-open').click();
    const menu = page.locator('#dr-menu');
    await expect(menu).toContainText('G6B16 초안');
    await menu.getByRole('button', { name: '불러오기' }).first().click();
    await expect(qRows(page)).toHaveCount(1);
    await expect(qRows(page).first()).toContainText('보강초안말');
    await expect(page.locator('.toast').last()).toContainText('초안 ‘G6B16 초안’');
  });

  test('[MD-19][DG-R05] 공통 용어 상세 [복사해서 신규] → 같은 종류(용어) 폼에 값 · 안내 토스트 · 이름 칸이 전체 선택된다', async ({ page }) => {
    await signIn(page, 'tmod');
    const d = await openItem(page, '고객번호');
    await expect(d).toContainText('공통 표준은 신청할 수 없습니다');
    await d.getByRole('button', { name: '복사해서 신규' }).click();
    await expect(panelOf(page)).toBeVisible();
    await expect(page.locator('.rq-form[data-rq="term"]')).toBeVisible();
    await expect(page.locator('#tm-name')).toHaveValue('고객번호');
    await expect(page.locator('.toast').last()).toContainText('‘고객번호’ 값으로 새 신청을 시작합니다');
    // DG-R05 · 목업 579: 첫 입력 칸에 초점 + 전체 선택
    const sel = await page.locator('#tm-name').evaluate((el: HTMLInputElement) => ({ focus: document.activeElement === el, s: el.selectionStart, e: el.selectionEnd, n: el.value.length }));
    expect(sel).toEqual({ focus: true, s: 0, e: 4, n: 4 });
  });
});

test.describe('기관 항목 변경 · 삭제 · 일괄(MD-10 · 15 · 16 · 17 · 29)', () => {
  test('[MD-10][MD-15] 기관 단어 [변경 담기] → 지금 값이 열린 변경 폼 → 두 칸만 고쳐 반영 → 바구니 ‘변경’ · 신청 본문 after = 바꾼 두 칸만', async ({ page }) => {
    await signIn(page, 'tmod');
    const d = await openItem(page, ORG[0]!.name);
    await d.getByRole('button', { name: '변경 담기' }).click();
    const chg = page.locator('#chg-body');
    await expect(chg).toBeVisible();
    // MD-15: 편집 가능한 칸이 모두 열리고 지금 값이 보인다
    await expect(chg).toContainText(ORG[0]!.eng);
    await chg.getByLabel('영문명').fill('Gbsx First Changed');
    await chg.getByLabel('설명').fill('G6B16 변경 설명');
    await page.locator('#cf-ok').click();
    await expect(qRows(page)).toHaveCount(1);
    await expect(qRows(page).first()).toContainText('변경');
    const { res, body } = await submit(page, 'MD-10 수정 신청');
    expect(res.status(), await res.text()).toBe(201);
    expect(body.items[0]).toMatchObject({ kind: 'word', op: 'change', name: ORG[0]!.name });
    expect(Object.keys(body.items[0]!.after ?? {}).sort()).toEqual(['description', 'eng']);
  });

  test('[MD-29][MD-10] 진행 중 신청이 있는 기관 단어 — 다른 모델러(tmodin)의 상세는 ‘… 진행 중이라 새 신청 불가’ + 문서 링크, 그 문서를 읽기 전용으로 연다', async ({ page, browser }) => {
    test.setTimeout(120_000);
    // 준비: tmod가 보강둘말 설명 변경을 신청(진행 중)
    const mod = await openAs(browser, BASE, 'tmod');
    const d0 = await openItem(mod, ORG[1]!.name);
    await d0.getByRole('button', { name: '변경 담기' }).click();
    await mod.locator('#chg-body').getByLabel('설명').fill('MD-29 진행 중');
    await mod.locator('#cf-ok').click();
    const { res } = await submit(mod, 'MD-29 진행 중 신청');
    expect(res.status(), await res.text()).toBe(201);
    const docId = ((await res.json()) as { id: string }).id;
    await mod.context().close();
    // tmodin — 같은 항목
    await signIn(page, 'tmodin');
    const d = await openItem(page, ORG[1]!.name);
    await expect(d).toContainText('진행 중이라 새 신청 불가');
    await expect(d.getByRole('button', { name: '변경 담기' })).toHaveCount(0);
    // MD-29 + 열람 규칙(목업 app.js 1680 canUserSeeDoc · R-07): 진행 중 문서는 신청자 · 결재선만 — 다른 모델러가 주소로 열면 ‘찾을 수 없음’(존재를 숨김) + 신청번호 찾기 · 내 신청으로
    await page.goto(`/approvals?doc=${encodeURIComponent(docId)}`);
    await expect(page.getByText('문서를 찾을 수 없습니다')).toBeVisible();
    await expect(page.getByRole('button', { name: '내 신청으로' }).or(page.getByRole('link', { name: '내 신청으로' }))).toBeVisible();
    await expect(page.locator('#btn-apr')).toHaveCount(0);
    // 결재선(DA tda)은 같은 문서를 연다
    const da = await openAs(browser, BASE, 'tda');
    const pn = await openDoc(da, docId);
    await expect(pn).toContainText(ORG[1]!.name);
    await da.context().close();
  });

  test('[MD-16][MD-17] 기관 항목 두 개 체크 → 일괄 막대 ‘2’ · [삭제 담기] → 바구니 삭제 2줄 · 사유 없으면 신청 흐리게 → 사유 → 신청 201(op delete)', async ({ page }) => {
    await signIn(page, 'tmod');
    await page.goto(`/dictionary?q=${encodeURIComponent('보강')}`);
    for (const w of [ORG[2]!, ORG[3]!]) await page.getByRole('checkbox', { name: `${w.name} 선택` }).check();
    const bulk = page.getByRole('region', { name: '선택한 항목 일괄 처리' });
    await expect(bulk).toBeVisible();
    await expect(page.locator('#bulk-n')).toContainText('2');
    await bulk.getByRole('button', { name: '삭제 담기' }).click();
    await expect(page.locator('.toast').last()).toContainText(/2건을 바구니에 담았습니다/);
    await expect(qRows(page)).toHaveCount(2);
    for (const w of [ORG[2]!, ORG[3]!]) await expect(qRows(page).filter({ hasText: w.name })).toContainText('삭제');
    // MD-17 · 목업 184: 사유가 없으면 신청 흐리게 + 이유
    await page.locator('#rq-why').fill('');
    const go = page.locator('#rq-go');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    const { res, body } = await submit(page, 'MD-17 삭제 신청');
    expect(res.status(), await res.text()).toBe(201);
    expect(body.items.map((x) => x.op)).toEqual(['delete', 'delete']);
  });
});

test.describe('상위 변경 영향(MD-11)', () => {
  test('[MD-11] 단어를 쓰는 용어가 있으면 — 상세 연관에 ‘이 단어를 쓰는 용어’, 단어 영문약어명을 바꾸면 그 용어 n건의 영문약어명도 함께 담긴다는 경고', async ({ page, browser }) => {
    test.setTimeout(180_000);
    // 준비: 기관 단어 두 개 + 그 둘로 된 기관 용어(화면 신청 → API 승인)
    const mod = await openAs(browser, BASE, 'tmod');
    await mod.goto('/dictionary');
    await basketWords(mod, [{ name: '보강영향가', abbr: 'IMPKA' }, { name: '보강영향나', abbr: 'IMPKB' }]);
    const t = await chip(mod, 'term');
    await t.locator('#tm-name').fill('보강영향가보강영향나');
    // 장부 G6B09 · G6B16 결정(dictionary.html 659): 분석(0.5초)이 끝나 결합 약어가 찬 뒤에 [담기]
    await expect(mod.locator('#tm-cands')).toContainText('보강영향나', { timeout: 10_000 });
    await expect(t.locator('#tm-abbr')).toHaveValue('IMPKA_IMPKB');
    await t.locator('#tm-dom').selectOption({ index: 1 });
    await mod.locator('#add-term').click();
    await expect(qRows(mod)).toHaveCount(3);
    const { res } = await submit(mod, 'MD-11 준비');
    expect(res.status(), await res.text()).toBe(201);
    await approveAll(browser, ((await res.json()) as { id: string }).id);
    await mod.context().close();
    await signIn(page, 'tmod');
    const d = await openItem(page, '보강영향가');
    await d.getByRole('tab', { name: /연관/ }).click();
    await expect(d).toContainText('이 단어를 쓰는 용어');
    await expect(d).toContainText('보강영향가보강영향나');
    await d.getByRole('button', { name: '변경 담기' }).click();
    const chg = page.locator('#chg-body');
    await chg.getByLabel('영문약어명').fill('IMPKZ');
    // 목업 551: ‘이 단어를 쓰는 용어 1건의 영문약어명도 같은 신청에 함께 담깁니다’
    await expect(chg).toContainText('이 단어를 쓰는 용어 1건의 영문약어명도 같은 신청에 함께 담깁니다');
    await page.locator('#cf-ok').click();
    await expect(page.locator('.toast').last()).toContainText('이 단어를 쓰는 용어 1건도 함께 담김');
  });
});

test.describe('직접 등록 · 검색 · 사전 보기(SC-11 · MD-36 · ST-R01 · ST-R10 · SC-18)', () => {
  test('[SC-11] 직접 등록 — 단어 표에 한 행을 쓰면 ‘정상 1’ → [정상 행 바구니에 담기 (1)] → 사전 바구니에 그 단어', async ({ page }) => {
    await signIn(page, 'tmod');
    await page.goto('/dict-grid');
    await expect(page.locator('#crumb')).toContainText('기관 사전');
    await page.getByRole('tab', { name: /단어/ }).click();
    await page.locator('input[aria-label="단어명 1행"]:visible').fill('보강표말');
    await page.locator('input[aria-label="영문약어명 1행"]:visible').fill('GRIDQ');
    await page.locator('input[aria-label="영문명 1행"]:visible').fill('Gbsx Grid');
    await page.keyboard.press('Tab');
    await expect(page.locator('#cnt')).toContainText('정상 1');
    await expect(page.locator('#b-send')).toContainText('정상 행 바구니에 담기 (1)');
    await page.locator('#b-send').click();
    // 담기는 최신 서버 검사가 끝난 뒤에 된다(TPG6F04-06) — 목업 dict-grid.html 909 알림 ‘n건을 바구니에 담았습니다’를 본 뒤 옮긴다
    await expect(page.locator('.toast').last()).toContainText('1건을 바구니에 담았습니다');
    await page.goto('/dictionary');
    await openPanel(page);
    await expect(qRows(page).filter({ hasText: '보강표말' })).toHaveCount(1);
  });

  test('[MD-36] 검색 조건 보존 · 저장 — 검색어 · 종류가 주소에 남아 새로고침해도 같은 목록, [저장한 검색]에 이름을 붙여 저장하면 목록 맨 위', async ({ page }) => {
    await signIn(page, 'tmod');
    await page.goto('/dictionary');
    await page.locator('#q').fill('시작일자');
    await page.locator('#q').press('Enter');
    await page.locator('#kind-chips').getByRole('button', { name: /^용어/ }).click();
    await expect(page).toHaveURL(/q=%EC%8B%9C%EC%9E%91%EC%9D%BC%EC%9E%90(&|$)/);
    await expect(page).toHaveURL(/kind=/);
    // 목록은 가상화라 그려진 DOM 행 수는 화면 높이에 따라 다르다(F-698 ③) — 건수 표시(목업 313 #lh ‘n건’) · 첫 행 · 끝까지 스크롤한 뒤 마지막 행으로 같은 목록인지 본다
    const n1 = await listState(page);
    expect(n1.count, '검색 결과가 한 페이지(200건)를 넘어 스크롤 · 다음 페이지가 필요').toBeGreaterThan(200);
    await page.reload();
    await expect(page.locator('#q')).toHaveValue('시작일자');
    await expect(page.locator('#kind-chips button.on')).toContainText('용어');
    await expect.poll(() => listState(page), { message: '새로고침 뒤 같은 목록', timeout: 20_000 }).toEqual(n1);
    // 목업 766 · BH-dictionary-053 · 054: [저장한 검색] 메뉴 안의 이름 칸 + [저장] → 맨 위 · 알림
    // 이름 끝을 받침 있는 한글로 둔다(조사 ‘을’ — 숫자로 끝나면 조사 판단이 갈린다)
    const NAME = `G6B16 ${Date.now() % 100000} 검색`;
    await page.locator('#ss-btn').click();
    const menu = page.locator('#ss-menu');
    await expect(menu).toBeVisible();
    await menu.getByLabel('저장할 검색 이름').fill(NAME);
    await menu.getByRole('button', { name: '저장', exact: true }).click();
    await expect(page.locator('.toast').last()).toContainText(`검색 ‘${NAME}’을 저장했습니다`);
    // 조건을 지운 새 화면에서 맨 위 저장 항목을 다시 열면 같은 조건이 돌아온다
    await page.goto('/dictionary');
    await expect(page.locator('#q')).toHaveValue('');
    await page.locator('#ss-btn').click();
    const first = page.locator('#ss-menu [data-ss]').first();
    await expect(first).toContainText(NAME);
    await expect(first).toContainText('2개 조건');
    await first.click();
    await expect(page.locator('#q')).toHaveValue('시작일자');
    await expect(page.locator('#kind-chips button.on')).toContainText('용어');
    await expect.poll(() => listState(page), { message: '저장한 검색으로 같은 목록', timeout: 20_000 }).toEqual(n1);
  });

  test('[ST-R01] 사전은 서버 하나 — 모델러 · 조회만 계정 모두 연결 단계 없이 같은 공통표준 판 · 같은 건수를 본다', async ({ page, browser }) => {
    await signIn(page, 'tmod');
    await page.goto('/dictionary');
    await expect(page.locator('#dictver')).toHaveText('공통표준 8차(2025.11)');
    await expect(page.locator('#kind-chips button').first()).toHaveText(/^전체 [\d,]+$/);
    const total = (await page.locator('#kind-chips button').first().textContent())?.trim();
    await expect(page.getByRole('button', { name: /사전 연결|사전 불러오기|연결하기/ })).toHaveCount(0);
    const v = await openAs(browser, BASE, 'tview');
    await v.goto('/dictionary');
    await expect(v.locator('#dictver')).toHaveText('공통표준 8차(2025.11)');
    await expect(v.locator('#kind-chips button').first()).toHaveText(total!);
    await v.context().close();
  });

  test('[ST-R10] 사전 데이터 모델 — 단어 상세에 금칙어 · 이음동의어 · 버전(개정 이력), 도메인 상세에 보안 속성', async ({ page }) => {
    await signIn(page, 'tmod');
    const w = await openItem(page, ORG[0]!.name);
    await expect(w).toContainText('금칙어');
    await expect(w).toContainText('이음동의어');
    await expect(w).toContainText(/V\d|버전/);
    await expect(w).toContainText('항목 버전');
    // 도메인 보안 속성(목업 151을 D-111 6 · T-P3-803에서 구분 · 암호화로 나눔)
    const f = await chip(page, 'domain');
    await expect(f.locator('#dm-sec option')).toHaveText(['없음', '일반 개인정보', '고유식별정보', '민감정보']);
    await expect(f.locator('#dm-enc option')).toHaveText(['없음', '양방향', '단방향']);
  });

  test('[SC-18] 공통표준 · 행정표준코드 — 탭(행정표준코드 · 새 판 반영 · 적재 이력) · 코드 검색 · 코드 상세(코드값)', async ({ page }) => {
    await signIn(page, 'tda');
    await page.goto('/std-common');
    await expect(page.getByRole('heading', { level: 1, name: '공통표준 · 행정표준코드' })).toBeVisible();
    await expect(page.getByRole('tab')).toHaveText([/행정표준코드/, /새 판 반영/, /적재 이력/]);
    const all = await page.locator('#rows tr').count();
    expect(all).toBeGreaterThan(1);
    await page.locator('#q').fill('계급');
    await expect.poll(() => page.locator('#rows tr').count()).toBeLessThan(all);
    await page.locator('#rows tr').filter({ hasText: '계급' }).first().click();
    const code = page.getByRole('complementary', { name: '행정표준코드 상세' });
    await expect(code).toBeVisible();
    await expect(code).toContainText('코드값');
  });
});

test.describe('결재(SC-20 · MD-22 · MD-23 · PN-21 · MO-22 · MO-23 · MD-26 · MD-41)', () => {
  test('[SC-20][MD-22] 결재함 — DA는 대기함 · 내 신청 · 참조함, 모델러는 대기함 없이 내 신청에 자기 문서(진행 단계)', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const mod = await openAs(browser, BASE, 'tmod');
    const id = await reqWords(mod, [{ name: '보강현황말', abbr: 'STATQ' }], 'MD-22 신청 현황');
    await mod.goto('/approvals?box=mine');
    await expect(mod.locator('#boxes button')).toHaveText([/내 신청/, /참조함/]);
    await expect(mod.locator('#boxes button.on')).toContainText('내 신청');
    const mine = mod.locator(`#rows tr[data-id="${id}"]`);
    await expect(mine).toBeVisible();
    await expect(mine).toContainText(/DA|검토|대기/);
    await mod.context().close();
    await signIn(page, 'tda');
    await page.goto('/approvals');
    await expect(page.locator('#boxes button')).toHaveText([/대기함 \d+/, /내 신청 \d+/, /참조함 \d+/, /집계/]);
    await expect(page.locator('#boxes button.on')).toContainText('대기함');
    await expect(page.locator(`#rows tr[data-id="${id}"]`)).toBeVisible();
  });

  test('[PN-21] 결재 문서 상세 — 변경 항목의 이전 값 → 이후 값(둘 다) · 결재선 진행 · 검사 결과 탭 · 처리 이력', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const mod = await openAs(browser, BASE, 'tmod');
    // 이 시험만의 새 단어(설명 = 이전 값) → 승인 → 설명 변경 신청(이후 값)
    const chgId = await changeDescDoc(browser, mod, '보강이력말', 'HISTQ', 'PN-21 이전 설명', 'PN-21 이후 설명');
    await mod.context().close();
    await signIn(page, 'tda');
    const pn = await openDoc(page, chgId);
    // 02-flows PN-21 · 목업 approvals.html 441: 항목 카드에 칸 · 이전 값 → 이후 값
    const item = pn.locator('.diff-old').filter({ hasText: 'PN-21 이전 설명' });
    await expect(item).toBeVisible();
    await expect(pn.locator('.diff-new').filter({ hasText: 'PN-21 이후 설명' })).toBeVisible();
    // 결재선(DA 승인 → 최종 승인) 진행
    await expect(pn).toContainText('DA');
    await expect(pn).toContainText('최종');
    // 검사 결과 탭(목업 726 · 460 ~ 477): 검수 기준(신청 시점 · 현재) + 항목별 현재 사전 기준 결과
    await pn.getByRole('button', { name: /^검사 결과/ }).or(pn.getByRole('tab', { name: /^검사 결과/ })).first().click();
    await expect(pn).toContainText('검수 기준: 신청 시점');
    await expect(pn).toContainText('현재 사전 기준');
    // 목업 478: 항목마다 한 행 — 이름 · 구분(변경) · 현재 사전 기준 결과(설명만 바꾼 유효한 단어 = 통과)
    const chk = pn.getByRole('row').filter({ has: page.getByRole('cell', { name: '보강이력말', exact: true }) });
    await expect(chk).toHaveCount(1);
    await expect(chk.getByRole('cell').nth(1)).toHaveText('변경');
    await expect(chk.getByRole('cell').nth(2)).toContainText('통과');
    // 처리 이력 탭 — 신청 행
    await pn.getByRole('button', { name: /^처리 이력/ }).or(pn.getByRole('tab', { name: /^처리 이력/ })).first().click();
    await expect(pn).toContainText('신청');
  });

  test('[MD-23] 버전별 이력 — 변경 승인 뒤 항목 버전 V1 → V2, 변경 내역에 칸별 이전 값 → 이후 값(둘 다)', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const mod = await openAs(browser, BASE, 'tmod');
    const chgId = await changeDescDoc(browser, mod, '보강버전말', 'VERSQ', 'MD-23 이전 설명', 'MD-23 이후 설명');
    await mod.context().close();
    await approveAll(browser, chgId);
    await signIn(page, 'tmod');
    // 사전 상세 이력: V2(변경) · V1(추가) 두 판
    const d = await openItem(page, '보강버전말');
    await expect(d).toContainText('V2');
    await d.getByRole('button', { name: /^이력/ }).or(d.getByRole('tab', { name: /^이력/ })).first().click();
    await expect(d.locator('.ev')).toHaveCount(2);
    await expect(d.locator('.ev').first()).toContainText('V2');
    await expect(d.locator('.ev').last()).toContainText('V1');
    // 변경 내역(목업 dict-history.html 74): 화면은 ‘설명: <span class="old-v">이전</span>이후’(이전 값 = 취소선, app.css 789) — ‘→’는 보고서 글(95줄)에만 · 버전 V2
    await page.goto(`/dict-history?q=${encodeURIComponent('보강버전말')}`);
    const row = page.locator('#cb tr').filter({ hasText: '보강버전말' }).filter({ hasText: '변경' }).first();
    await expect(row).toContainText('설명: MD-23 이전 설명MD-23 이후 설명');
    await expect(row.locator('.old-v')).toHaveText('MD-23 이전 설명');
    await expect(row).toContainText('V2');
  });

  test('[MO-23] 반려 의견 입력 — 사유가 비면 [반려] 흐리게, 사유를 쓰면 반려 200 · 문서 반려', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const mod = await openAs(browser, BASE, 'tmod');
    const id = await reqWords(mod, [{ name: '보강반려말', abbr: 'REJTQ' }], 'MO-23 반려 시험');
    await mod.context().close();
    await signIn(page, 'tda');
    await openDoc(page, id);
    const { res, blockedEmpty } = await rejectInPanel(page, id, 'MO-23 약어 규칙 확인 필요');
    expect(blockedEmpty, '빈 사유 = 반려 흐리게').toBe(true);
    expect(res.status(), await res.text()).toBe(200);
    expect((await getDoc(page, id)).doc!.step).toBe('rejected');
  });

  test('[MD-41] 기관 사전 설정 — Admin이 기관 사전 이름 · 사전 신청 최종 승인 사용 여부를 저장하면 다시 열어도 그 값, DA는 정책 저장 403', async ({ page, browser }) => {
    test.setTimeout(150_000);
    // D-074(F-698 ①): P2는 토글 저장 · 다시 열어 확인까지 — 결재선 템플릿 두 장 · 단계별 문구는 P4 배정이라 단언하지 않는다.
    // F-799(T-P4-109): 기관 사전 이름 저장 · 다시 열어 확인을 되살린다(T-P4-103 화면 · T-P4-102 orgUpdateInfo). 메일(SMTP · 발신 주소)은 T-P4-304 뒤에 다시 넣는다.
    // 기관 공용 최종 승인 설정은 시험이 어디서 실패해도 시작 값으로 되돌린다(finally)
    await signIn(page, 'tadm');
    const start = await readPolicy(page);
    let failed = false;
    try {
      // 최종 승인 끄기는 느슨해지는 변경이라 기관 담당자 확인 뒤 적용된다(목업 settings.html 478 ~ 506 — 다른 창 · 확인 요청).
      // 이 시험은 ‘저장하면 바로 그 값’인 켜기(조이는 변경)를 본다 — 시작 값이 켬이면 도우미로 끄고(town 확인) 시작한다(앞 시험 상태에 기대지 않음)
      if (start.finalDict) {
        const st = await savePolicy(page, { finalDict: false }, 'G6B16 기관 사전 설정 — 시험 준비(최종 승인 끔)');
        if (st !== null) expect(st, '준비 정책 저장').toBe(200);
      }
      await page.goto('/settings#org');
      // town이 확인해 적용한 정책을 화면에 — 같은 주소 goto는 해시 이동이라 다시 읽지 않는다
      await page.reload();
      const pane = page.locator('#st-pane-org');
      // settings.html 59: 기관명 · 기관 사전 이름은 필수 — 앞 시험이 기관명을 비웠으면 채운다(저장 바 ‘기관명 · 기관 사전 이름을 입력하세요’)
      const orgName = pane.getByLabel('기관명', { exact: true });
      if (!(await orgName.inputValue()).trim()) await orgName.fill('시험기관');
      // settings.html 59: 기관 사전 이름(기관 정보) — 바꿔 결재 정책과 함께 저장한다
      const DICT = `G6B16 표준사전 ${Date.now() % 10000}`;
      await pane.getByLabel('기관 사전 이름').fill(DICT);
      // 사전 신청 최종 승인 사용 여부(settings.html 64)를 끔 → 켬으로 바꿔 저장한다
      const fin = page.locator('#fin-dict');
      await expect(fin).toBeVisible();
      const was = await fin.isChecked();
      expect(was, '시작 값 끔').toBe(false);
      await fin.setChecked(!was);
      await page.locator('#sb-save').click();
      // 계약이 사유를 요구해 저장할 때 사유 창을 한 번 묻는다(OrgTab — 목업 저장 바에는 사유 칸 없음)
      const dlg = page.getByRole('dialog');
      await expect(dlg).toBeVisible();
      await dlg.getByLabel(/사유/).fill('G6B16 기관 사전 설정');
      await dlg.getByRole('button', { name: '저장', exact: true }).click();
      // 목업 settings.html 499: ‘저장했습니다 — 결재선: 사전 최종 승인 켬|끔. …’
      // 제품은 같이 저장한 기관 정보도 앞에 적는다(‘저장했습니다 — 기관 정보 · 결재선: …’ — T-P4-103, 목업과 작은 차이는 followups) — 두 부분을 모두 본다
      const saved = page.locator('.toast').filter({ hasText: '저장했습니다 — ' }).last();
      await expect(saved).toContainText(`저장했습니다 — 기관 정보 · 결재선: 사전 최종 승인 ${was ? '끔' : '켬'}`);
      await page.reload();
      await expect(page.locator('#st-pane-org').getByLabel('기관 사전 이름')).toHaveValue(DICT);
      // 다시 열어도 최종 승인 사용 여부가 저장한 값(서버 정책도 같은 값)
      await expect(page.locator('#fin-dict')).toBeChecked({ checked: !was });
      expect((await readPolicy(page)).finalDict, '저장된 사전 신청 최종 승인').toBe(!was);
      // 결재 정책 저장은 Admin만(DA 403)
      const da = await openAs(browser, BASE, 'tda');
      const cur = await readPolicy(da).catch(() => null);
      const put = await da.request.put('/api/v1/approval-policy', { headers: { 'If-Match': String(cur?.ver ?? 1) }, data: { finalDict: true, selfAppr: false, why: 'DA 시도' } });
      expect(put.status()).toBe(403);
      await da.context().close();
    } catch (e) {
      failed = true;
      throw e;
    } finally {
      // 뒤 시험에 영향이 없게 최종 승인 · 자기 승인 설정을 시작 값으로 되돌린다(실패해도 실행). 본문이 이미 실패했으면 되돌리기 실패가 본문 실패를 가리지 않게 한다
      try {
        const adm = await openAs(browser, BASE, 'tadm');
        try {
          await restorePolicy(adm, start, 'G6B16 기관 사전 설정 되돌림');
        } finally {
          await adm.context().close();
        }
      } catch (e) {
        if (!failed) throw e;
        console.warn(`MD-41 정책 되돌리기 실패(본문 실패 뒤): ${String(e).split('\n')[0]}`);
      }
    }
  });

  test('[MO-22] 자기 승인 사유 입력 — 기관 정책 자기 승인 허용 · 겸임 tmulti [자기 승인] → 빈 사유 막힘 → 사유 → 자기 승인 이력에 사유', async ({ page, browser }) => {
    test.setTimeout(180_000);
    const adm = await openAs(browser, BASE, 'tadm');
    let start: Policy | undefined;
    try {
      start = await readPolicy(adm);
      const st = await savePolicy(adm, { selfAppr: true }, 'G6B16 MO-22 자기 승인 허용');
      if (st !== null) expect(st).toBe(200);
      // 겸임 tmulti 신청 → 자기 승인
      await signIn(page, 'tmulti');
      const id = await reqWords(page, [{ name: '보강자기말', abbr: 'SELFQ' }], 'MO-22 자기 승인 신청');
      await openDoc(page, id);
      const btn = page.locator('#btn-apr');
      await expect(btn).toHaveText('자기 승인');
      await btn.click();
      const dlg = page.locator('#mo-self');
      await expect(dlg).toBeVisible();
      await dlg.locator('#self-why').fill('');
      const ok = dlg.getByRole('button', { name: /자기 승인|승인/ }).last();
      await expect(ok).toHaveAttribute('aria-disabled', 'true');
      await dlg.locator('#self-why').fill('MO-22 겸임 DA 직접 검토');
      const [res] = await Promise.all([page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/approvals/${id}/approve`), ok.click()]);
      expect(res.status(), await res.text()).toBe(200);
      const doc = (await getDoc(page, id)).doc!;
      expect(doc.history.find((h) => h.self)?.why).toBe('MO-22 겸임 DA 직접 검토');
    } finally {
      await restorePolicy(adm, start, 'G6B16 정책 되돌리기');
      await adm.context().close();
    }
  });

  test('[MD-26] 참조자 — 신청에 참조자를 넣으면 그 사람의 참조함에 보이고(결재 버튼 없음) 상세에 ‘참조 …’', async ({ page, browser }) => {
    test.setTimeout(120_000);
    expect(firstBody, '앞서 화면이 보낸 신청 본문').toBeTruthy();
    const mod = await openAs(browser, BASE, 'tmod');
    const body = { ...(firstBody as Record<string, unknown>) };
    const items = (body.items as Array<Record<string, unknown>>).slice(0, 1).map((x) => ({ ...x, name: '보강참조말', after: { ...(x.after as object), eng: 'Gbsx Cc' }, abbr: 'CCREF' }));
    const r = await mod.request.post('/api/v1/approvals', {
      headers: { 'idempotency-key': `g6b16-cc-${Date.now()}` },
      data: { ...body, basket: `g6b16-cc-${Date.now()}`, title: 'MD-26 참조자', why: 'MD-26 참조자 시험', items, cc: ['tmodin'] },
    });
    expect(r.status(), await r.text()).toBe(201);
    const id = ((await r.json()) as { id: string }).id;
    await mod.context().close();
    // 목업 app.js 1680 · approvals.html 189(FC-08 · R-07): 검토 중 문서는 참조자에게 보이지 않는다 → 끝난 뒤 참조함에
    await signIn(page, 'tmodin');
    await page.goto('/approvals?box=cc');
    await expect(page.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
    await expect(page.locator(`#rows tr[data-id="${id}"]`)).toHaveCount(0);
    await approveAll(browser, id);
    await page.goto('/approvals?box=cc');
    await expect(page.locator(`#rows tr[data-id="${id}"]`)).toBeVisible();
    const pn = await openDoc(page, id);
    await expect(pn).toContainText(/참조 .*시험/);
    await expect(page.locator('#btn-apr')).toHaveCount(0);
  });
});
