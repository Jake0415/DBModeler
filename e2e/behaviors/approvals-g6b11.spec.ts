// T-P2-G6B11 P2 끝 관문 보강 — 결재함(approvals) 사전 문서 동작 E2E(QA). 모델 확정 문서 행은 approvals-g6b11-b.spec.ts.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/approvals.json 각 행 expected ·
//   docs/ux/mockups/approvals.html(바닥 701 ~ 711 · 검사 결과 466 ~ 479 · 결과 알림 905 ~ 960 · 자기 승인 창 143 · 757) · assets/app.js(STEP_ROLE 49 · STEP_NAME 209).
// 데이터: 화면(사전 바구니 → 신청 · 결재함 처리)으로 만든다. API는 확인(GET) · 거부 경로(403) · 준비 단계 결재 · ‘다른 사람’ 동작(경쟁 · 계정 중지)에만.
// 계정: tmod · tmodin(모델러 — 신청) · tmulti(모델러 + DA — 자기 승인) · tda(DA) · town · town2(기관 담당자 — 최종 승인) · tadm(설정 · 계정).
// 시험 하나 = 행 하나(또는 같은 화면 상태를 보는 몇 행) · 자기 문서(고유 이름 · 약어) — 한 시험의 실패가 다른 행 판정을 가리지 않게.
//   실패하면 작업자가 다시 떠 DB를 시드로 되돌린다(resetScenarioBeforeAll).
// 구현이 기대와 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { auditRows, basketWords, getDoc, openDoc, openNewForm, savePolicy, testPassword, type NewWord } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', actionTimeout: 15_000 });
test.setTimeout(180_000);
resetScenarioBeforeAll();

const TAG = 'G6B11';
type Id = 'tadm' | 'tmod' | 'tmodin' | 'tmulti' | 'tda' | 'town' | 'town2';
const opened: Page[] = [];
test.afterEach(async () => {
  for (const p of opened.splice(0)) await p.context().close().catch(() => undefined);
});

/** 로그인 상태(쿠키)만 가진 컨텍스트 — 로그인 화면 자체는 다른 시험이 본다 */
async function as(browser: Browser, baseURL: string | undefined, ids: Id[]): Promise<Record<Id, Page>> {
  const out = {} as Record<Id, Page>;
  for (const id of ids) {
    const ctx = await browser.newContext({ baseURL, viewport: { width: 1600, height: 1000 } });
    const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
    expect(r.status(), `${id} 로그인`).toBe(200);
    // 앞 시험에서 반려된 항목이 새 브라우저의 바구니로 돌아와(basketRestore — 표지가 브라우저 저장소에만 있음) 이 시험의 신청에 섞이지 않게,
    // 이미 있던 내 신청은 ‘돌려받음’으로 표시해 둔다. 이 시험 안에서 반려되는 문서는 그대로 돌아온다.
    const mine = await ctx.request.get('/api/v1/approvals?box=mine&type=dict&limit=200');
    expect(mine.status(), `${id} 내 신청 목록`).toBe(200);
    const list = ((await mine.json()) as { items: Array<{ id: string; rev: number }> }).items;
    const mark = JSON.stringify(Object.fromEntries(list.map((d) => [d.id, { rev: d.rev, keys: [] }])));
    await ctx.addInitScript(([k, v]) => {
      if (localStorage.getItem(k!) === null) localStorage.setItem(k!, v!);
    }, [`neodb-basket-restored:${id}`, mark]);
    const p = await ctx.newPage();
    opened.push(p);
    out[id] = p;
  }
  return out;
}
/** 결재 정책(설정 › 기관 › 결재 화면) — 바뀔 것이 없으면 그대로 */
async function policy(adm: Page, want: { finalDict?: boolean; selfAppr?: boolean }): Promise<void> {
  const st = await savePolicy(adm, want, `${TAG} 시험 준비 — ${JSON.stringify(want)}`);
  if (st !== null) expect(st, '정책 저장').toBe(200);
}

const isAct = (id: string, act: string) => (r: { url(): string; request(): { method(): string } }) =>
  new URL(r.url()).pathname === `/api/v1/approvals/${id}/${act}` && r.request().method() === 'POST';
let seq = 0;
const salt = String.fromCharCode(65 + Math.floor(Math.random() * 26));
/** 고유 단어 — 이름 · 약어(영문 대문자 5자, 시험마다 다름) */
const W = (n: string, fmt = false): NewWord & { fmt: boolean } => {
  seq++;
  const abbr = `GB${salt}${String.fromCharCode(65 + (Math.floor(seq / 26) % 26))}${String.fromCharCode(65 + (seq % 26))}`;
  return { name: `${TAG}${n}${salt}${seq}`, abbr, eng: `${abbr} Word`, fmt };
};
/** 새 단어(형식단어 여부 선택)를 바구니에 담아 신청 — 문서 번호 */
async function request(page: Page, words: Array<NewWord & { fmt?: boolean }>, why: string): Promise<string> {
  await page.goto('/dictionary');
  for (const w of words) {
    const panel = page.getByRole('complementary', { name: '바구니 · 신청하기' });
    if (!(await panel.isVisible())) await page.locator('#b-req').click();
    await openNewForm(page);
    if (await panel.locator('.rq-form[data-rq="word"]').isHidden()) await panel.locator('[data-rq="word"].chip').click();
    await page.locator('#wd-fmt').selectOption(w.fmt ? 'Y' : 'N');
    await basketWords(page, [w]);
  }
  return submitDoc(page, `${TAG} ${why}`);
}
/**
 * 바구니 신청(목업 rq-go) — 경고가 있으면 버튼이 ‘경고 확인 후 신청하기’로 바뀌고 한 번 더 눌러야 한다(중복 의심이면 사유 칸).
 * support.ts submitBasket은 0.5초 뒤 한 번만 다시 봐서 느린 화면에서 놓친다 — 여기서는 상태가 바뀔 때까지 기다렸다가 누른다(요청이 나간 뒤에는 다시 누르지 않음).
 */
async function submitDoc(page: Page, why: string): Promise<string> {
  await page.locator('#rq-why').fill(why);
  let res: import('@playwright/test').Response | null = null;
  const created = page
    .waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 60_000 })
    .then((r) => (res = r));
  const go = page.locator('#rq-go');
  const dup = page.locator('#dup-why');
  /** 다시 눌러야 하는 상태 — 빈 중복 사유 칸이 떴거나 버튼이 ‘경고 확인 …’으로 바뀜 */
  const needsClick = async (before: string) => {
    if (res) return false;
    // 그 사이 신청이 끝나 결재함으로 넘어가면 칸 · 버튼이 사라진다 — 오래 기다리지 않고 다음 확인에서 주소로 판정한다
    if ((await dup.isVisible().catch(() => false)) && !(await dup.inputValue({ timeout: 1_000 }).catch(() => 'x'))) return true;
    const t = (await go.textContent({ timeout: 1_000 }).catch(() => '')) ?? '';
    return t !== before && /경고 확인/.test(t) && (await go.isEnabled({ timeout: 1_000 }).catch(() => false));
  };
  for (let i = 0; i < 3 && !res; i++) {
    // 서버 미리 검사가 늦게 와서 중복 사유 칸이 나중에 뜰 수 있다 — 누를 수 있을 때까지 빈 칸이면 채운다
    await expect(async () => {
      if ((await dup.isVisible()) && !(await dup.inputValue())) await dup.fill('시험용 새 단어', { timeout: 2_000 });
      await expect(go).toBeEnabled({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    const before = (await go.textContent()) ?? '';
    await go.click();
    // 응답이 오거나 · 다시 눌러야 하는 상태가 될 때까지
    // 응답 · 결재함 이동(신청 성공 뒤 ?new=1&doc=) · 다시 눌러야 하는 상태 중 하나가 될 때까지
    await expect.poll(async () => !!res || /\/approvals\?/.test(page.url()) || (await needsClick(before)), { timeout: 30_000 }).toBe(true);
    if (/\/approvals\?/.test(page.url())) break;
  }
  // 신청 뒤 결재함 주소 — ?new=1&doc=ID(화면이 곧 ?sel=ID로 바꿔 끼움)
  await expect(page).toHaveURL(/\/approvals\?.*(doc|sel)=REQ-/);
  const q = new URL(page.url()).searchParams;
  const fromUrl = q.get('doc') ?? q.get('sel') ?? '';
  if (res) {
    expect((res as import('@playwright/test').Response).status(), '신청 POST').toBe(201);
    return ((await (res as import('@playwright/test').Response).json()) as { id: string }).id;
  }
  void created.catch(() => undefined);
  return fromUrl;
}
const panelOf = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const foot = (p: Page) => panelOf(p).locator('.rp-foot');
const toastOf = (p: Page, text: string | RegExp) => p.locator('.toast', { hasText: text }).last();
async function tab(p: Page, name: string | RegExp): Promise<Locator> {
  const t = panelOf(p).getByRole('tab', { name });
  await t.click();
  await expect(t).toHaveAttribute('aria-selected', 'true');
  return panelOf(p).getByRole('tabpanel');
}
async function itemKey(p: Page, id: string, name: string): Promise<string> {
  const d = (await getDoc(p, id)).doc!;
  const it = d.items.find((x) => x.name === name);
  expect(it, `${id} 항목 ${name}`).toBeTruthy();
  return it!.key;
}
/** 항목 탭에서 항목 하나에 반려 표시(사유 · Enter) */
async function markReject(p: Page, key: string, why: string): Promise<void> {
  await tab(p, /^항목/);
  await panelOf(p).locator(`[data-rej="${key}"]`).click();
  await panelOf(p).locator('#rej-in').fill(why);
  await panelOf(p).locator('#rej-in').press('Enter');
  await expect(panelOf(p).locator(`[data-unrej="${key}"]`)).toBeVisible();
}
/** 화면 승인(MO-24) */
async function approveUi(p: Page, id: string): Promise<number> {
  await panelOf(p).locator('#btn-apr').click();
  const dlg = p.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  const [res] = await Promise.all([p.waitForResponse(isAct(id, 'approve')), dlg.getByRole('button', { name: '승인', exact: true }).click()]);
  return res.status();
}
async function rejectUi(p: Page, id: string, why: string): Promise<number> {
  await panelOf(p).locator('[data-open="mo-reject"]').first().click();
  const dlg = p.locator('#mo-reject');
  await dlg.locator('#rej-why').fill(why);
  const [res] = await Promise.all([p.waitForResponse(isAct(id, 'reject')), dlg.getByRole('button', { name: '반려', exact: true }).click()]);
  return res.status();
}
/** 준비 · 다른 사람의 결재 — API, If-Match = 지금 rev */
async function actApi(p: Page, id: string, act: 'approve' | 'reject' | 'withdraw', why: string): Promise<number> {
  const d = (await getDoc(p, id)).doc!;
  const r = await p.request.post(`/api/v1/approvals/${id}/${act}`, { headers: { 'If-Match': String(d.rev) }, data: { why } });
  return r.status();
}
const approveApi = (p: Page, id: string, why: string) => actApi(p, id, 'approve', why);
async function dictHas(p: Page, name: string): Promise<{ status: string; ver: number } | null> {
  const r = await p.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(name)}&limit=20`);
  expect(r.status()).toBe(200);
  const it = ((await r.json()) as { items: Array<{ name: string; status: string; ver: number }> }).items.find((x) => x.name === name);
  return it ? { status: it.status, ver: it.ver } : null;
}
/** 같은 약어 두 단어 — 먼저 것(tmodin)을 반영해 뒤 문서(tmod)가 현재 사전 기준 실패하게. extra = 뒤 문서에 같이 담는 정상 단어(거르기 시험용) */
async function failingDoc(P: Record<Id, Page>, extra: Array<NewWord & { fmt?: boolean }> = []): Promise<{ id: string; name: string; abbr: string }> {
  await policy(P.tadm, { finalDict: true });
  const first = W('약어가');
  const second = { ...W('약어나'), abbr: first.abbr, eng: `${first.abbr} Two` };
  const d5 = await request(P.tmodin, [first], '먼저 반영');
  const d6 = await request(P.tmod, [second, ...extra], '뒤에 실패');
  expect(await approveApi(P.tda, d5, `${TAG} 먼저 DA`)).toBe(200);
  expect(await approveApi(P.town, d5, `${TAG} 먼저 최종`)).toBe(200);
  return { id: d6, name: second.name, abbr: first.abbr };
}
/** 기관 단어 하나를 사전에 반영(tmodin 신청 → DA → 최종, 준비라 API 승인) — id */
async function orgWord(P: Record<Id, Page>, n: string): Promise<NewWord & { id: string }> {
  await policy(P.tadm, { finalDict: true });
  const w = W(n);
  const d = await request(P.tmodin, [w], `기관 항목 준비 ${n}`);
  expect(await approveApi(P.tda, d, `${TAG} 준비 DA`)).toBe(200);
  expect(await approveApi(P.town, d, `${TAG} 준비 최종`)).toBe(200);
  const r = await P.tda.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(w.name)}&limit=20`);
  const it = ((await r.json()) as { items: Array<{ id: string; name: string }> }).items.find((x) => x.name === w.name);
  expect(it, `반영된 기관 단어 ${w.name}`).toBeTruthy();
  return { ...w, id: it!.id };
}
/** 사전 화면 — 항목 상세 [변경 담기] → 영문약어명 바꿈 → 바구니에 반영(신청은 하지 않음) */
async function basketChange(p: Page, w: NewWord, newAbbr: string): Promise<void> {
  // 검색어를 주소로 연다 — 빈 /dictionary(최근 변경 8건)에 같은 이름 행이 먼저 보여, 검색 결과가 오기 전에 그 행을 누르면 선택이 풀린다(F-971)
  await p.goto(`/dictionary?q=${encodeURIComponent(w.name)}`);
  await p.getByRole('row', { name: new RegExp(w.name) }).first().click();
  await p.locator('#chg-req').click();
  await p.locator('.chgrow[data-l="영문약어명"]').locator('input').fill(newAbbr);
  // 바구니 건수(목업 dictionary.html 57 #bk-n)가 늘 때까지 — 반영 전에 다른 화면으로 넘어가면 신청에 변경이 빠진다(F-725 ②)
  const bk = p.locator('#bk-n');
  const n0 = (await bk.isVisible()) ? Number((await bk.textContent())?.replace(/\D/g, '') || 0) : 0;
  await p.locator('#cf-ok').click();
  await expect(bk).toHaveText(String(n0 + 1));
}
/** 사전 항목의 ‘진행 중’(결재 중 신청) 문서 번호 — 없으면 null */
async function pendingOf(p: Page, id: string): Promise<string | null> {
  const r = await p.request.get(`/api/v1/dictionary/word/${encodeURIComponent(id)}`);
  expect(r.status(), `사전 항목 ${id} 조회`).toBe(200);
  // pending = 진행 중 신청 목록(DictPending[] — visible · docId · step)
  const list = ((await r.json()) as { pending: Array<{ docId: string | null }> }).pending ?? [];
  return list.find((x) => x.docId)?.docId ?? null;
}
/** 바구니에 용어를 담는다(용어 폼 — 이름을 넣으면 자동 분석이 약어를 채움) */
async function basketTerm(p: Page, name: string, abbr: string, dom: string): Promise<void> {
  const panel = p.getByRole('complementary', { name: '바구니 · 신청하기' });
  if (!(await panel.isVisible())) await p.locator('#b-req').click();
  await openNewForm(p);
  const chip = panel.locator('[data-rq="term"].chip');
  if ((await chip.getAttribute('aria-pressed')) !== 'true') await chip.click();
  await p.locator('#tm-name').fill(name);
  // 약어는 자동 분석이 채운다(읽기 전용 — 목업 dictionary.html 172 `readonly` · 649 `$('tm-abbr').value = dc.ok ? dc.abbr : ''`)
  await expect(p.locator('#tm-abbr'), `${name} 약어(구성 단어 약어 _ 결합)`).toHaveValue(abbr, { timeout: 10_000 });
  await p.locator('#tm-dom').selectOption(dom);
  const rows = p.locator('#q-body tr[data-key]');
  const before = await rows.count();
  await p.locator('#add-term').click();
  await expect(rows, `${name} 바구니에 담김`).toHaveCount(before + 1);
}

// ── 바닥(내 차례 아님 · 완료 · 끝난 문서 · 신청자) ──
test('[BH-approvals-092][BH-approvals-099] 진행 중 · 내 차례 아님 — 승인 · 반려 숨김 + ‘지금은 DA 차례입니다’(역할 없으면 ‘· 내 역할로는 조회만 가능’) · 신청자는 ‘신청자로서’ + 회수', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'town']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('차례')], '차례 문서');
  let pn = await openDoc(P.town, d);
  await expect(pn.locator('#btn-apr')).toHaveCount(0);
  await expect(pn.locator('[data-open="mo-reject"]')).toHaveCount(0);
  await expect(foot(P.town)).toContainText('지금은 DA 차례입니다 · 내 역할로는 조회만 가능');
  pn = await openDoc(P.tmod, d);
  await expect(pn.locator('#btn-apr')).toHaveCount(0);
  await expect(foot(P.tmod)).toContainText('지금은 DA 차례입니다 · 내 역할로는 조회만 가능');
  await expect(foot(P.tmod)).toContainText('신청자로서');
  await expect(foot(P.tmod).getByRole('button', { name: '회수', exact: true })).toBeVisible();
});

test('[BH-approvals-097] 완료 문서 바닥 — ‘완료 · 마지막 처리 일시 이름’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('완료바닥')], '완료 바닥');
  expect(await approveApi(P.tda, d, `${TAG} DA`)).toBe(200);
  expect(await approveApi(P.town, d, `${TAG} 최종`)).toBe(200);
  await openDoc(P.tda, d);
  await expect(foot(P.tda)).toContainText(/완료 · .*\d{2}:\d{2}.*시험 기관 담당자/);
});

test('[BH-approvals-098][BH-approvals-100] 반려됨 — 남은 ‘반려됨. 더 처리할 일이 없습니다’ · 신청자 ‘신청자로서’ + ‘보완해서 다시 신청’(dictionary?redo=) + ‘새 신청번호로 만들어집니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda', 'town']);
  const d = await request(P.tmod, [W('반려바닥')], '반려 바닥');
  expect(await actApi(P.tda, d, 'reject', `${TAG} 반려(준비)`)).toBe(200);
  await openDoc(P.town, d);
  await expect(foot(P.town)).toContainText('반려됨. 더 처리할 일이 없습니다');
  await openDoc(P.tmod, d);
  await expect(foot(P.tmod)).toContainText('신청자로서');
  await expect(foot(P.tmod).getByRole('link', { name: '보완해서 다시 신청' })).toHaveAttribute('href', new RegExp(`/dictionary\\?redo=${d}`));
  await expect(foot(P.tmod)).toContainText('새 신청번호로 만들어집니다');
});

test('[BH-approvals-098][BH-approvals-100] 회수됨 — 남은 ‘회수됨. 더 처리할 일이 없습니다’ · 신청자 ‘보완해서 다시 신청’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'town']);
  const d = await request(P.tmod, [W('회수바닥')], '회수 바닥');
  expect(await actApi(P.tmod, d, 'withdraw', `${TAG} 회수(준비)`)).toBe(200);
  await openDoc(P.town, d);
  await expect(foot(P.town)).toContainText('회수됨. 더 처리할 일이 없습니다');
  await openDoc(P.tmod, d);
  await expect(foot(P.tmod)).toContainText('신청자로서');
  await expect(foot(P.tmod).getByRole('link', { name: '보완해서 다시 신청' })).toHaveAttribute('href', new RegExp(`/dictionary\\?redo=${d}`));
});

// ── 검사 결과 탭 ──
test('[BH-approvals-079] 검사 결과 탭 — 항목 · 구분 · 현재 사전 기준 표, 막는 문제 없는 항목은 ‘통과’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const ok = W('정상');
  const d = await request(P.tmod, [ok], '검사 통과');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '검사 결과');
  await expect(pane.locator('thead')).toHaveText(/항목\s*구분\s*현재 사전 기준/);
  // 셋째 칸(현재 사전 기준) — 막는 문제 없는 새 단어는 ‘통과’, ‘검사 제외’는 이유가 있을 때만
  await expect(pane.locator('tbody tr', { hasText: ok.name }).locator('td').nth(2)).toHaveText(/^통과/);
});

test('[BH-approvals-079][BH-approvals-080][BH-approvals-083] 검사 결과 탭 · 실패 — ‘n건 + 문제’ · 실패 안내 · 이름 버튼 → 항목 탭 · [이 항목 반려] 포커스', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda', 'town']);
  const ok = W('함께');
  const f = await failingDoc(P, [ok]);
  await openDoc(P.tda, f.id);
  // 080 준비 — 항목 탭에서 거르기(검색)로 실패 행을 숨긴다
  await tab(P.tda, /^항목/);
  const failKey = await itemKey(P.tda, f.id, f.name);
  const failRow = panelOf(P.tda).locator('.it-row', { has: P.tda.locator(`[data-rej="${failKey}"]`) });
  await panelOf(P.tda).locator('#itf-q').fill(ok.name);
  await expect(failRow, '거르기로 실패 행이 숨음').toBeHidden();
  const pane = await tab(P.tda, '검사 결과');
  const row = pane.locator('tbody tr', { hasText: f.name });
  await expect(row).toContainText('1건');
  await expect(row).toContainText(f.abbr);
  await expect(pane).toContainText('1건 실패. DA 승인과 최종 승인 모두 이 검사를 다시 하며, 실패가 있으면 승인하지 않고 이력에 남깁니다. 반려해 보완을 요청하세요.');
  // 080 — 이름 버튼: 항목 탭 · 거르기 풀림 · 행 보임 + 강조(목업 goItem flash) · [이 항목 반려] 포커스
  await row.getByRole('button', { name: new RegExp(f.name) }).click();
  await expect(panelOf(P.tda).getByRole('tab', { name: /^항목/ })).toHaveAttribute('aria-selected', 'true');
  await expect(panelOf(P.tda).locator('#itf-q'), '거르기 풀림').toHaveValue('');
  await expect(failRow).toBeVisible();
  await expect(failRow, '강조').toHaveClass(/flash/);
  await expect(failRow).toBeInViewport();
  await expect(panelOf(P.tda).getByRole('button', { name: new RegExp(`${f.name} 항목 반려`) })).toBeFocused();
});

// F-842: 사전 문서도 신청 시점 판을 싣는다(T-P3-302). 두 판이 다른 갈래는 rules-consumers.spec.ts
test('[BH-approvals-081] 검사 결과 탭 — ‘검수 기준: 신청 시점 vA · 현재 vB’ 같은 판이면 두 값이 같다', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('기준판')], '검수 기준 판');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '검사 결과');
  await expect(pane.locator('.caption', { hasText: /^\s*검수 기준:/ })).toHaveText(/^검수 기준: 신청 시점 v(\d+) · 현재 v\1 · 기준 보기$/);
});

test('[BH-approvals-081] 검사 결과 탭 — ‘검수 기준: … · 현재 vB’(같은 판이면 ‘바뀌어’ 안내 · 비교 링크 없음) · [기준 보기] 링크', async ({ browser, baseURL }) => {
  // 기준이 바뀐 갈래(두 판 다름 · ‘신청 뒤 기준이 바뀌어 …’ · rules?from=vA)는 검수 기준 판을 바꾸는 화면 · API가 P3(SC-43)라 만들 수 없다 — 보고에 ‘준비 불가’
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('기준')], '검수 기준');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '검사 결과');
  // F-862 · TP4006-01: 기준 표시 줄 하나를 처음부터 끝까지 — 새 신청은 서버가 신청 시점 판을 저장하므로(‘기록 없음’ 아님) 현재 판과 같은 vN.
  // 꼬리 문구(‘현재 v3오류’) · 다른 판 · 빠진 [기준 보기]를 모두 거부한다
  const basis = pane.locator('.caption', { hasText: /^\s*검수 기준:/ });
  await expect(basis).toHaveCount(1);
  await expect(basis).toHaveText(/^검수 기준: 신청 시점 v(\d+) · 현재 v\1 · 기준 보기$/);
  await expect(pane).not.toContainText('신청 뒤 기준이 바뀌어');
  await expect(pane.getByRole('link', { name: '무엇이 바뀌었나' })).toHaveCount(0);
  await expect(pane.getByRole('link', { name: '기준 보기' })).toHaveAttribute('href', /\/rules(\?|$)/);
});

test('[BH-approvals-082] 검사 결과 탭 — 경고 수준 문제(형식단어 분류 없음)가 있는 행 끝 ‘경고 n · 내용’(노랑)', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  // 약어는 다른 시험 단어(GB…)와 두 글자 이상 다르게 — ‘비슷한 약어’ 경고가 함께 붙으면 경고 수가 실행 순서에 따라 달라진다
  const w0 = W('형식', true);
  const fw = { ...w0, abbr: `FX${w0.abbr.slice(2)}`, eng: `FX${w0.abbr.slice(2)} Word` };
  const d = await request(P.tmod, [fw], '경고');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '검사 결과');
  await expect(pane.locator('tbody tr', { hasText: fw.name }).locator('.u-warning')).toContainText(/경고 1 · 형식단어/);
});

test('[BH-approvals-083] 검사 결과 탭 — 실패가 없으면 ‘승인할 때마다(DA·최종) 현재 사전 기준으로 다시 검사합니다.’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('안내')], '실패 없음 안내');
  await openDoc(P.tda, d);
  await expect(await tab(P.tda, '검사 결과')).toContainText('승인할 때마다(DA·최종) 현재 사전 기준으로 다시 검사합니다.');
});

test('[BH-approvals-084] 검사 결과 탭 · 완료 문서 — 다시 검사하지 않고 ‘최종 승인 때 검사를 통과해 반영했습니다. 반영 N건 …’ + 변경 내역 링크', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('완료검사')], '완료 검사');
  expect(await approveApi(P.tda, d, `${TAG} DA`)).toBe(200);
  expect(await approveApi(P.town, d, `${TAG} 최종`)).toBe(200);
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '검사 결과');
  await expect(pane).toContainText('최종 승인 때 검사를 통과해 반영했습니다. 반영 1건');
  await expect(pane).toContainText('반영 뒤 바뀐 내용은 표준 사전 변경 내역에서 확인하세요.');
  await expect(pane.getByRole('link', { name: /변경 내역/ })).toBeVisible();
  // 완료 문서는 오늘 사전으로 다시 검사하지 않는다 — 현재 기준 재검사 표 · 실패 안내가 없어야 함(목업 468 ~ 469)
  await expect(pane.locator('table'), '재검사 표 없음').toHaveCount(0);
  await expect(pane).not.toContainText('현재 사전 기준');
  await expect(pane).not.toContainText('승인할 때마다');
});

test('[BH-approvals-085] 검사 결과 탭 — 모든 항목을 반려 표시하면 ‘검사할 항목이 없습니다.’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const a = W('없음');
  const d = await request(P.tmod, [a], '검사할 항목 없음');
  await openDoc(P.tda, d);
  await markReject(P.tda, await itemKey(P.tda, d, a.name), '사유');
  await expect(await tab(P.tda, '검사 결과')).toContainText('검사할 항목이 없습니다.');
});

// ── 영향 탭 ──
test('[BH-approvals-087] 영향 탭(사전) — 합계 줄 ‘모델 컬럼 · 기대는 항목 · 주의’ · 신규 ‘사용하는 모델 컬럼 0곳’ · 단어를 쓰는 용어 n건과 이름', async ({ browser, baseURL }) => {
  // 새 단어 + 그 단어로 된 새 용어를 한 문서로 — 단어 행은 ‘이 단어를 쓰는 용어 1건 — <용어> (이 신청)’, 합계 0 · 1 · 0(목업 impactOf · impact)
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const w = W('영향');
  const term = `${w.name}코드`;
  // 단어를 먼저 담고(용어가 기대는 단어) 그 다음 용어
  await P.tmod.goto('/dictionary');
  await basketWords(P.tmod, [w]);
  await basketTerm(P.tmod, term, `${w.abbr}_CD`, '코드C2');
  const d = await submitDoc(P.tmod, `${TAG} 영향 탭`);
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '영향');
  await expect(pane.locator('.mline').first(), '합계 줄').toHaveText(/^\s*0\s*모델 컬럼\s*1\s*기대는 항목\s*0\s*주의\s*$/);
  const wordRow = pane.locator('.it-row', { hasText: w.name }).filter({ hasText: '이 단어를 쓰는 용어' });
  await expect(wordRow).toContainText('신규 — 사용하는 모델 컬럼 0곳');
  await expect(wordRow).toContainText(`이 단어를 쓰는 용어 1건 — ${term} (이 신청)`);
});

test('[BH-approvals-088] 영향 탭(사전) — 기존 항목의 약어가 바뀌는 변경 신청이면 ‘이름·약어·규격이 바뀜 — 사용처 다시 판정 필요’ 경고', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  const w = W('변경대상');
  const d0 = await request(P.tmod, [w], '변경 대상 반영');
  expect(await approveApi(P.tda, d0, `${TAG} 준비 DA`)).toBe(200);
  expect(await approveApi(P.town, d0, `${TAG} 준비 최종`)).toBe(200);
  expect(await dictHas(P.tmod, w.name)).toMatchObject({ status: 'active' });
  // 경고는 사용처가 있을 때만(목업 approvals.html 493 `(use.n || deps.length)`) — 이 단어로 된 용어를 먼저 사전에 반영한다
  const term = `${w.name}코드`;
  await P.tmod.goto('/dictionary');
  await basketTerm(P.tmod, term, `${w.abbr}_CD`, '코드C2');
  const d1 = await submitDoc(P.tmod, `${TAG} 변경 대상 용어 반영`);
  expect(await approveApi(P.tda, d1, `${TAG} 준비 DA`)).toBe(200);
  expect(await approveApi(P.town, d1, `${TAG} 준비 최종`)).toBe(200);
  expect(await dictHas(P.tmod, term)).toMatchObject({ status: 'active' });
  // 사전 화면 — 항목 상세 [변경 담기] → 영문약어명 바꿈 → 바구니에 반영 → 신청
  await P.tmod.goto(`/dictionary?q=${encodeURIComponent(w.name)}`); // 최근 변경 목록의 같은 이름 행을 누르지 않게 검색어를 주소로(F-971)
  await P.tmod.getByRole('row', { name: new RegExp(w.name) }).filter({ hasNotText: term }).first().click(); // 단어 행(같은 이름으로 시작하는 용어 행 제외)
  await P.tmod.locator('#chg-req').click();
  await P.tmod.locator('.chgrow[data-l="영문약어명"]').locator('input').fill(`${w.abbr}X`);
  await P.tmod.locator('#cf-ok').click();
  const d = await submitDoc(P.tmod, `${TAG} 약어 변경 신청`);
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '영향');
  await expect(pane).toContainText('이름·약어·규격이 바뀜 — 사용처 다시 판정 필요');
});

// ── 창 · 단축키 ──
test('[BH-approvals-104][BH-approvals-125][BH-approvals-126][BH-approvals-157] 창 취소 · Esc는 연 버튼으로 포커스 · 반려 창 머리 · 빈 의견 막힘 · 한글 조합 · Meta 단축키 무시', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('창')], '창 문서');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&doc=${d}`);
  await expect(panelOf(da)).toBeVisible();
  const rej = panelOf(da).locator('[data-open="mo-reject"]');
  await rej.click();
  const dlg = da.locator('#mo-reject');
  await expect(dlg).toBeVisible();
  // 125 — ‘반려 · ID’ · ‘반려 의견 *(신청자에게 앱 알림으로 전달됩니다)’
  await expect(dlg).toContainText(`반려 · ${d}`);
  await expect(dlg).toContainText('반려 의견 *');
  await expect(dlg).toContainText('신청자에게 앱 알림으로 전달됩니다');
  // 126 — 빈 의견: [반려] 흐림 + ‘반려 의견을 입력해야 합니다’
  await dlg.locator('#rej-why').fill('');
  await expect(dlg.getByRole('button', { name: '반려', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await expect(dlg).toContainText('반려 의견을 입력해야 합니다');
  // 104 — Esc: 창 닫힘 · 포커스가 연 버튼으로
  await da.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(rej).toBeFocused();
  // 104 — 승인 창 [취소]
  await panelOf(da).locator('#btn-apr').click();
  const apr = da.locator('#mo-apr');
  await expect(apr).toBeVisible();
  await apr.getByRole('button', { name: '취소', exact: true }).click();
  await expect(apr).toBeHidden();
  await expect(panelOf(da).locator('#btn-apr')).toBeFocused();
  // 157 — Meta + A · 한글 조합 중 A는 단축키가 아니다(대조: 맨 A는 승인 창을 연다)
  await da.locator(`#rows tr[data-id="${d}"]`).focus();
  await da.keyboard.press('Meta+a');
  await da.evaluate(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', isComposing: true, bubbles: true, cancelable: true })));
  await da.evaluate(() => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', code: 'KeyA', keyCode: 229, bubbles: true, cancelable: true })));
  await expect(apr).toBeHidden();
  await da.locator(`#rows tr[data-id="${d}"]`).focus();
  await da.keyboard.press('a');
  await expect(apr, '대조 — 맨 A는 승인 창').toBeVisible();
});

test('[BH-approvals-128] 회수 창 — ‘회수 · ID’ · 안내 · 사유 칸 포커스 · 빈 사유면 [회수] 흐림 + ‘사유를 입력해야 합니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod']);
  const d = await request(P.tmod, [W('회수창')], '회수 창');
  await openDoc(P.tmod, d);
  await panelOf(P.tmod).locator('#btn-wd').click();
  const dlg = P.tmod.locator('#mo-wd');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(`회수 · ${d}`);
  await expect(dlg).toContainText('회수하면 결재가 취소되고, 모델 확정이면 업무 영역 잠금이 풀려 다시 편집할 수 있습니다.');
  await expect(dlg.locator('#wd-why')).toBeFocused();
  await expect(dlg.getByRole('button', { name: '회수', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await expect(dlg).toContainText('사유를 입력해야 합니다');
});

// ── 실행 결과 ──
test('[BH-approvals-129] 회수 실행 — 회수됨 · 이력 ‘회수’ · 사전 항목 ‘진행 중’ 해제 · ‘회수했습니다 · 사전 항목 n건의 ‘진행 중’을 풀었습니다’ + [보완해서 다시 신청]', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda', 'town']);
  // 기존 기관 단어의 변경을 담은 문서 — 신청하면 그 항목이 ‘진행 중’(결재 중)이 된다
  const o = await orgWord(P, '회수기존');
  await basketChange(P.tmod, o, `${o.abbr}W`);
  const d = await request(P.tmod, [W('회수')], '회수 실행');
  expect(await pendingOf(P.tmod, o.id), '신청 뒤 기존 항목 진행 중').toBe(d);
  await openDoc(P.tmod, d);
  await panelOf(P.tmod).locator('#btn-wd').click();
  const dlg = P.tmod.locator('#mo-wd');
  await dlg.locator('#wd-why').fill(`${TAG} 회수 사유`);
  const [res] = await Promise.all([P.tmod.waitForResponse(isAct(d, 'withdraw')), dlg.getByRole('button', { name: '회수', exact: true }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  expect((await getDoc(P.tmod, d)).doc!.step).toBe('withdrawn');
  const t = toastOf(P.tmod, '회수했습니다');
  await expect(t).toBeVisible();
  expect(await pendingOf(P.tmod, o.id), '회수 뒤 기존 항목 ‘진행 중’ 해제').toBeNull();
  await expect.soft(t).toContainText('회수했습니다 · 사전 항목 1건의 ‘진행 중’을 풀었습니다');
  await expect.soft(t.getByRole('button', { name: '보완해서 다시 신청' })).toBeVisible();
  await openDoc(P.tmod, d);
  // 이력 ‘회수’ 줄(사유 포함) — 신청 사유와 섞이지 않게 회수 사유로 찾는다
  await expect((await tab(P.tmod, '처리 이력')).getByText(`${TAG} 회수 사유`).locator('..')).toContainText('회수');
});

test('[BH-approvals-130] 신청자가 아닌 사람의 회수 — 버튼 없음 · 실행하면 ‘신청자만 회수할 수 있습니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('남회수')], '남의 회수');
  await openDoc(P.tda, d);
  await expect(panelOf(P.tda).locator('#btn-wd')).toHaveCount(0);
  const rev = (await getDoc(P.tda, d)).doc!.rev;
  const r = await P.tda.request.post(`/api/v1/approvals/${d}/withdraw`, { headers: { 'If-Match': String(rev) }, data: { why: `${TAG} 남의 문서 회수 시도` } });
  expect(r.status(), await r.text()).toBe(403);
  expect(((await r.json()) as { message?: string }).message ?? '').toContain('신청자만 회수할 수 있습니다');
});

test('[BH-approvals-127] 반려 실행 — 반려됨 · 이력 ‘반려’ · 사전 항목 ‘진행 중’ 해제 · ‘반려했습니다 … · 사전 항목 n건의 ‘진행 중’을 풀었습니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda', 'town']);
  // 새 단어 + 기존 기관 단어 변경 — 기존 항목은 신청 동안 ‘진행 중’
  const o = await orgWord(P, '반려기존');
  await basketChange(P.tmod, o, `${o.abbr}R`);
  const w = W('반려');
  const d = await request(P.tmod, [w], '반려 문서');
  expect(await pendingOf(P.tda, o.id), '신청 뒤 기존 항목 진행 중').toBe(d);
  await openDoc(P.tda, d);
  expect(await rejectUi(P.tda, d, `${TAG} 문서 반려 의견`)).toBe(200);
  const t = toastOf(P.tda, '반려했습니다');
  await expect(t).toContainText('반려했습니다. 신청자에게 의견과 함께 알렸습니다');
  // 알림이 사라지기 전에 먼저 확인한다
  await expect.soft(t, '진행 중 해제 수').toContainText('사전 항목 1건의 ‘진행 중’을 풀었습니다');
  expect(await pendingOf(P.tda, o.id), '반려 뒤 기존 항목 ‘진행 중’ 해제').toBeNull();
  expect((await getDoc(P.tda, d)).doc!.step).toBe('rejected');
  await openDoc(P.tda, d);
  await expect.soft((await tab(P.tda, '처리 이력')).getByText(`${TAG} 문서 반려 의견`).locator('..')).toContainText('반려');
  // 신청자 쪽 복원(사전 화면에서 반려 항목이 바구니로 돌아옴)은 G6F03 연결 회차 뒤에 단언을 붙인다(D-072) — 결재자 화면은 신청자 바구니를 쓰지 않는다
});

test('[BH-approvals-117] DA 승인(최종 있는 결재선) — 최종 승인 단계로 · ‘DA 승인. 최종 승인 담당자 n명에게 알렸습니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('DA승인')], 'DA 승인');
  await openDoc(P.tda, d);
  expect(await approveUi(P.tda, d)).toBe(200);
  await expect(toastOf(P.tda, 'DA 승인')).toContainText(/DA 승인\. 최종 승인 담당자 \d+명에게 알렸습니다/);
  expect((await getDoc(P.tda, d)).doc!.step).toBe('final');
});

test('[BH-approvals-123] 반려 표시가 있는 채 승인 — 항목 반려 기록(사유) · 이력 ‘항목 n건 반려’ · 사전 항목 ‘진행 중’ 해제 · 결과 알림 ‘· 항목 n건 반려’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  // 반려 표시할 항목 = 기존 기관 단어의 변경(신청 동안 ‘진행 중’) · 남길 항목 = 새 단어
  const o = await orgWord(P, '표시기존');
  await basketChange(P.tmod, o, `${o.abbr}M`);
  const keep = W('남김');
  const d = await request(P.tmod, [keep], '항목 반려 후 승인');
  const rej = { name: o.name };
  expect(await pendingOf(P.tda, o.id), '신청 뒤 기존 항목 진행 중').toBe(d);
  await openDoc(P.tda, d);
  await markReject(P.tda, await itemKey(P.tda, d, rej.name), `${TAG} 항목 반려 사유`);
  expect(await approveUi(P.tda, d)).toBe(200);
  await expect.soft(toastOf(P.tda, 'DA 승인')).toContainText('항목 1건 반려');
  expect(await pendingOf(P.tda, o.id), '반려된 기존 항목 ‘진행 중’ 해제').toBeNull();
  const it = (await getDoc(P.tda, d)).doc!.items.find((x) => x.name === rej.name)!;
  expect(it.status).toMatch(/rej/);
  expect(it.rejectWhy ?? '').toContain(`${TAG} 항목 반려 사유`);
  await openDoc(P.tda, d);
  await expect.soft(await tab(P.tda, '처리 이력')).toContainText('항목 1건 반려');
  // 신청자 쪽 복원(사전 화면에서 반려 항목이 바구니로 돌아옴)은 G6F03 연결 회차 뒤에 단언을 붙인다(D-072) — 결재자 화면은 신청자 바구니를 쓰지 않는다
});

test('[BH-approvals-120] 최종 승인(사전 완료) — 반려 안 된 항목 사전 반영(V1) · ‘최종 승인. 사전에 n건 반영 … 항목 버전이 올라갔습니다(제정차수는 DA 공표 때만)’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  const w = W('반영');
  const d = await request(P.tmod, [w], '최종 반영');
  expect(await approveApi(P.tda, d, `${TAG} DA(준비)`)).toBe(200);
  await openDoc(P.town, d);
  expect(await approveUi(P.town, d)).toBe(200);
  const f = toastOf(P.town, '최종 승인');
  await expect(f).toContainText('최종 승인. 사전에 1건 반영');
  await expect(f).toContainText('항목 버전이 올라갔습니다(제정차수는 DA 공표 때만)');
  expect(await dictHas(P.town, w.name), '반영 · V1').toMatchObject({ status: 'active', ver: 1 });
});

test('[BH-approvals-096] 모든 항목 반려 표시 — 바닥 ‘모든 항목을 반려해 문서 반려로 처리합니다’ + ‘문서 반려 (항목 N건)’ · 누르면 의견 ‘항목 전체 반려 — 이름: 사유 · …’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const a = W('전체가'), b = W('전체나');
  const d = await request(P.tmod, [a, b], '모두 반려');
  await openDoc(P.tda, d);
  await markReject(P.tda, await itemKey(P.tda, d, a.name), '사유가');
  await markReject(P.tda, await itemKey(P.tda, d, b.name), '사유나');
  await expect(foot(P.tda)).toContainText('모든 항목을 반려해 문서 반려로 처리합니다');
  const btn = foot(P.tda).getByRole('button', { name: '문서 반려 (항목 2건)' });
  await btn.click();
  const dlg = P.tda.locator('#mo-reject');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('#rej-why')).toHaveValue(`항목 전체 반려 — ${a.name}: 사유가 · ${b.name}: 사유나`);
  await expect(dlg.locator('#rej-why')).toBeEditable();
});

test('[BH-approvals-116] 모든 항목이 반려 표시된 채 승인(단축키 A) — ‘모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요’ · 승인 안 됨', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const a = W('단축');
  const d = await request(P.tmod, [a], '모두 반려 승인');
  await P.tda.goto(`/approvals?box=queue&doc=${d}`);
  await expect(panelOf(P.tda)).toBeVisible();
  await markReject(P.tda, await itemKey(P.tda, d, a.name), '사유');
  await P.tda.locator(`#rows tr[data-id="${d}"]`).focus();
  await P.tda.keyboard.press('a');
  await expect(toastOf(P.tda, '모든 항목이 반려돼')).toContainText('모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요');
  expect((await getDoc(P.tda, d)).doc!.step, '승인 안 됨').toBe('da');
});

test('[BH-approvals-115] 승인 실행 · 사전 — 현재 사전 기준 재검사 실패 → 이력 ‘재검사 실패. 승인 취소’ + ‘재검사 실패 n건. 사전에 반영하지 않았습니다 …’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda', 'town']);
  const f = await failingDoc(P);
  await openDoc(P.tda, f.id);
  const st = await approveUi(P.tda, f.id);
  await P.tda.locator('.toast').first().waitFor({ timeout: 10_000 }).catch(() => undefined);
  const seen = `응답 ${st} · 본 알림: ${(await P.tda.locator('.toast').allTextContents()).join(' | ')} · 문서 단계: ${(await getDoc(P.tda, f.id)).doc!.step}`;
  const t = toastOf(P.tda, '재검사 실패');
  await expect(t, seen).toContainText('재검사 실패 1건. 사전에 반영하지 않았습니다.');
  await expect(t).toContainText('검사 결과');
  expect((await getDoc(P.tda, f.id)).doc!.step).toBe('da');
  await openDoc(P.tda, f.id);
  await expect(await tab(P.tda, '처리 이력')).toContainText('재검사 실패. 승인 취소');
});

test('[BH-approvals-110] 실행 순간 단계가 바뀜 — ‘ID의 상태가 바뀌어 처리하지 않았습니다(지금 최종 승인)…’ · 다시 그림', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'tmulti']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('경쟁')], '경쟁');
  await openDoc(P.tda, d);
  await panelOf(P.tda).locator('#btn-apr').click();
  const dlg = P.tda.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  expect(await approveApi(P.tmulti, d, `${TAG} 다른 DA가 먼저`)).toBe(200);
  await dlg.getByRole('button', { name: '승인', exact: true }).click();
  await expect(toastOf(P.tda, '상태가 바뀌어')).toContainText(`${d}의 상태가 바뀌어 처리하지 않았습니다(지금 최종 승인). 최신 상태를 다시 확인하세요`);
  await expect(foot(P.tda)).toContainText('지금은 기관 담당자 차례입니다');
});

test('[BH-approvals-112] 다른 탭에서 로그인 사용자가 바뀐 뒤 실행 — ‘다른 탭에서 사용자가 바뀌었습니다(지금 이름) — 새로고침한 뒤 다시 처리하세요’ + 새로고침', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda', 'tmulti']);
  const d = await request(P.tmod, [W('탭')], '다른 탭');
  await openDoc(P.tda, d);
  await panelOf(P.tda).locator('#btn-apr').click();
  const dlg = P.tda.locator('#mo-apr');
  await expect(dlg).toBeVisible();
  // 같은 브라우저(쿠키 공유)의 다른 탭에서 tmulti로 로그인
  const other = await P.tda.context().newPage();
  const r = await other.request.post('/api/v1/auth/login', { data: { id: 'tmulti', password: testPassword() } });
  expect(r.status()).toBe(200);
  await dlg.getByRole('button', { name: '승인', exact: true }).click();
  const t = toastOf(P.tda, '다른 탭에서 사용자가 바뀌었습니다');
  await expect(t).toContainText('다른 탭에서 사용자가 바뀌었습니다(지금 시험 겸임(모델러+DA)) — 새로고침한 뒤 다시 처리하세요');
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  expect((await getDoc(P.tmulti, d)).doc!.step, '처리되지 않음').toBe('da');
});

// ── 대기함 연속 처리 ──
test('[BH-approvals-131] 대기함 연속 처리 — 다음 문서 자동 열기 · 합친 알림 ‘(결과) · 다음 문서(ID)를 열었습니다’ + 실행 취소 · 포커스 선택 행', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const a = await request(P.tmod, [W('연속가')], '연속 가');
  await request(P.tmodin, [W('연속나')], '연속 나');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&doc=${a}`);
  await expect(da.locator(`#rows tr[data-id="${a}"]`)).toBeVisible();
  expect(await approveUi(da, a)).toBe(200);
  const t = toastOf(da, /다음 문서\(REQ-[\d-]+\)를 열었습니다/);
  await expect(t).toContainText(/^DA 승인.* · 다음 문서\(REQ-[\d-]+\)를 열었습니다/);
  const next = /다음 문서\((REQ-[\d-]+)\)/.exec((await t.textContent()) ?? '')![1];
  expect(next).not.toBe(a);
  await expect(panelOf(da)).toContainText(next);
  await expect(da.locator(`#rows tr[data-id="${next}"]`)).toBeFocused();
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
});

test('[BH-approvals-131] 대기함 — 필터에 맞는 마지막 문서 처리 — ‘… · 필터에 맞는 대기 문서가 없습니다 · 남은 대기 n건’(또는 ‘대기함을 모두 처리했습니다’) + 실행 취소', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const a = await request(P.tmod, [W('마지막')], '마지막');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&q=${a}&doc=${a}`);
  await expect(da.locator('#rows tr[data-id]')).toHaveCount(1);
  expect(await approveUi(da, a)).toBe(200);
  const t = toastOf(da, /필터에 맞는 대기 문서가 없습니다|대기함을 모두 처리했습니다/);
  await expect(t).toContainText(/DA 승인.* · (필터에 맞는 대기 문서가 없습니다 · 남은 대기 \d+건|대기함을 모두 처리했습니다)/);
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
});

test('[BH-approvals-132] 대기함 알림의 ‘실행 취소’ — 그 결정 전 상태로 되돌리고 그 문서를 다시 엶', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const a = await request(P.tmod, [W('취소')], '실행 취소');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&doc=${a}`);
  expect(await approveUi(da, a)).toBe(200);
  const t = toastOf(da, 'DA 승인');
  await t.getByRole('button', { name: '실행 취소' }).click();
  await expect.poll(async () => (await getDoc(da, a)).doc!.step, { message: 'DA 단계로 되돌림' }).toBe('da');
  await expect(panelOf(da)).toContainText(a);
});

test('[BH-approvals-132] 실행 취소 거부 · 이후에 다른 결재를 처리함 — ‘이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다’ · 앞 결정 그대로', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tmodin', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const a = await request(P.tmod, [W('후속가')], '실행 취소 후속 가');
  const b = await request(P.tmodin, [W('후속나')], '실행 취소 후속 나');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&doc=${a}`);
  expect(await approveUi(da, a)).toBe(200);
  const first = toastOf(da, 'DA 승인').first();
  await expect(first).toBeVisible();
  // 이어서 다른 결재(b)를 처리 — 화면 안에서 고른다(주소로 다시 열면 앞 결정의 알림이 사라진다. 목업 948 ~ 958줄의 알림은 같은 화면에 남은 것)
  await da.locator(`#rows tr[data-id="${b}"]`).click();
  await expect(panelOf(da)).toContainText(b);
  expect(await approveUi(da, b)).toBe(200);
  // 앞 결정(a)의 알림 [실행 취소]
  await da.locator('.toast', { hasText: 'DA 승인' }).first().getByRole('button', { name: '실행 취소' }).click();
  await expect(toastOf(da, '되돌릴 수 없습니다')).toContainText('이후에 다른 결재를 처리해 이 결정은 되돌릴 수 없습니다');
  expect((await getDoc(da, a)).doc!.step, '앞 결정 그대로').toBe('final');
  expect((await getDoc(da, b)).doc!.step, '뒤 결정 그대로').toBe('final');
});

test('[BH-approvals-132] 실행 취소 거부 · 그사이 다른 화면에서 같은 데이터가 바뀜 — ‘그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다’ · 최신 상태 그대로', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda', 'town']);
  await policy(P.tadm, { finalDict: true });
  const a = await request(P.tmod, [W('그사이')], '실행 취소 그사이');
  const da = P.tda;
  await da.goto(`/approvals?box=queue&doc=${a}`);
  expect(await approveUi(da, a)).toBe(200);
  const t = toastOf(da, 'DA 승인');
  await expect(t).toBeVisible();
  // 다른 화면(기관 담당자)이 같은 문서를 최종 승인
  expect(await approveApi(P.town, a, `${TAG} 그사이 최종 승인`)).toBe(200);
  await t.getByRole('button', { name: '실행 취소' }).click();
  await expect(toastOf(da, '되돌리지 않았습니다')).toContainText('그사이 다른 화면에서 바뀐 내용이 있어 되돌리지 않았습니다');
  expect((await getDoc(da, a)).doc!.step, '최신 상태(완료) 그대로').toBe('done');
});

// ── 자기 승인 ──
test('[BH-approvals-093] 신청자가 그 단계 결재자이고 자기 승인 허용 — 승인 버튼 이름이 ‘자기 승인’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { selfAppr: true });
  const d = await request(P.tmulti, [W('자기버튼')], '자기 승인 버튼');
  await openDoc(P.tmulti, d);
  await expect(panelOf(P.tmulti).locator('#btn-apr')).toHaveText('자기 승인');
});

test('[BH-approvals-105][BH-approvals-106] 자기 승인 창 — ‘본인이 신청한 문서를 ID · DA (항목 n건 반려 · N건 승인) 단계에서 승인합니다 …’ · 사유 비워진 채 포커스 · 빈 사유(공백만 포함) 막힘', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { selfAppr: true });
  const m = P.tmulti;
  const a = W('자기창가'), b = W('자기창나');
  const d = await request(m, [a, b], '자기 승인 창');
  await openDoc(m, d);
  await markReject(m, await itemKey(m, d, a.name), '사유');
  await panelOf(m).locator('#btn-apr').click();
  const dlg = m.locator('#mo-self');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText(`본인이 신청한 문서를 ${d} · DA (항목 1건 반려 · 1건 승인) 단계에서 승인합니다.`);
  await expect(dlg).toContainText('사유는 결재 이력과 감사 로그에 ‘자기 승인’으로 남습니다.');
  await expect(dlg.locator('#self-why')).toHaveValue('');
  await expect(dlg.locator('#self-why')).toBeFocused();
  // 106
  const ok = dlg.getByRole('button', { name: '사유 남기고 승인', exact: true });
  await expect(ok).toHaveAttribute('aria-disabled', 'true');
  await expect(dlg).toContainText('사유를 입력해야 합니다');
  await dlg.locator('#self-why').fill('   ');
  await expect(ok, '공백만은 빈 값').toHaveAttribute('aria-disabled', 'true');
});

test('[BH-approvals-107] 자기 승인 실행 — 이력 ‘(자기 승인)’ + 사유 · 감사 ‘자기 승인’ · 최종 없던 결재선에 최종 승인 단계 추가(R-02) · 최종 승인 단계로', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { finalDict: false, selfAppr: true });
  const m = P.tmulti;
  const d = await request(m, [W('자기')], '자기 승인 실행');
  await openDoc(m, d);
  await panelOf(m).locator('#btn-apr').click();
  const dlg = m.locator('#mo-self');
  const why = `${TAG} 자기 승인 사유 ${d}`;
  await dlg.locator('#self-why').fill(why);
  const [res] = await Promise.all([m.waitForResponse(isAct(d, 'approve')), dlg.getByRole('button', { name: '사유 남기고 승인', exact: true }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  const doc = (await getDoc(m, d)).doc!;
  expect(doc.step, '최종 승인 단계로').toBe('final');
  expect(doc.line.steps).toContain('final');
  await openDoc(m, d);
  const hist = await tab(m, '처리 이력');
  await expect.soft(hist).toContainText('(자기 승인)');
  await expect.soft(hist).toContainText(why);
  await expect.soft(hist).toContainText('자기 승인 — 최종 승인 단계 추가');
  await expect.soft(hist).toContainText('자기 승인한 문서는 최종 승인을 거칩니다(R-02)');
  const ev = (await auditRows(P.tadm, d)).filter((e) => e.target.includes(d));
  expect.soft(ev.some((e) => e.act.includes('자기 승인')), `감사 종류 ‘자기 승인’ — ${ev.map((e) => e.act).join(' | ')}`).toBe(true);
  await policy(P.tadm, { finalDict: true });
});

test('[BH-approvals-109] 창을 연 사이 자기 승인 비허용 — ‘자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다 …’ · 승인 안 됨', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { selfAppr: true });
  const m = P.tmulti;
  const d = await request(m, [W('비허용')], '비허용 경쟁');
  await openDoc(m, d);
  await panelOf(m).locator('#btn-apr').click();
  const dlg = m.locator('#mo-self');
  await dlg.locator('#self-why').fill(`${TAG} 비허용 경쟁 사유`);
  await policy(P.tadm, { selfAppr: false });
  try {
    await dlg.getByRole('button', { name: '사유 남기고 승인', exact: true }).click();
    await expect(toastOf(m, '자기 승인이 비허용으로 바뀌었습니다')).toContainText('자기 승인이 비허용으로 바뀌었습니다 — 승인하지 않았습니다. 같은 단계의 다른 결재자가 승인합니다');
    expect((await getDoc(m, d)).doc!.step).toBe('da');
  } finally {
    await policy(P.tadm, { selfAppr: true });
  }
});

test('[BH-approvals-094] 자기 승인 비허용인데 신청자에게 승인 버튼이 그려질 때 — ‘자기 승인’ 흐림 + 툴팁(설정 › 기관 › 자기 승인)', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { selfAppr: true });
  const m = P.tmulti;
  const d = await request(m, [W('흐림')], '비허용 흐림');
  await policy(P.tadm, { selfAppr: false });
  try {
    await openDoc(m, d);
    const self = panelOf(m).getByRole('button', { name: '자기 승인' });
    await expect(self).toHaveAttribute('aria-disabled', 'true');
    await expect(self).toHaveAttribute('title', '자기 승인이 비허용으로 설정돼 있습니다 — 같은 단계의 다른 결재자가 승인합니다(설정 › 기관 › 자기 승인)');
  } finally {
    await policy(P.tadm, { selfAppr: true });
  }
});

/** 최종 승인할 수 있는 기관 담당자 둘을 사용 중지 · 다시 사용(Admin API) — 파일 끝 DB 복원으로도 되돌아감 */
async function owners(adm: Page, act: 'stop' | 'resume'): Promise<void> {
  for (const id of ['town', 'town2']) {
    const r = await adm.request.post(`/api/v1/users/${id}/${act}`, { headers: { 'idempotency-key': randomUUID() }, data: act === 'stop' ? { why: `${TAG} 최종 승인자 없음 상황` } : {} });
    expect(r.status(), `${id} ${act} — ${await r.text()}`).toBeLessThan(300);
  }
}

test('[BH-approvals-108] 신청자가 아닌 최종 승인자가 없을 때 자기 승인 — ‘자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 …’ · 승인 안 됨', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmulti']);
  await policy(P.tadm, { finalDict: true, selfAppr: true });
  const d = await request(P.tmulti, [W('담당없음')], '최종 승인자 없음 자기');
  await owners(P.tadm, 'stop');
  try {
    await openDoc(P.tmulti, d);
    await panelOf(P.tmulti).locator('#btn-apr').click();
    await P.tmulti.locator('#self-why').fill(`${TAG} 최종 승인자 없음 자기 승인`);
    await P.tmulti.locator('#mo-self').getByRole('button', { name: '사유 남기고 승인', exact: true }).click();
    await expect(toastOf(P.tmulti, '자기 승인은')).toContainText('자기 승인은 신청자가 아닌 최종 승인자가 있을 때만 할 수 있습니다 — 다른 DA가 승인하거나 기관 담당자를 지정하세요');
    expect((await getDoc(P.tmulti, d)).doc!.step).toBe('da');
  } finally {
    await owners(P.tadm, 'resume');
  }
});

test('[BH-approvals-118] DA 승인 뒤 최종 승인할 수 있는 사람이 없음 — 이력 ‘최종 승인 담당자 없음 — 담당 지정 필요’ + 멈춤 오류 알림', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tadm', 'tmod', 'tda']);
  await policy(P.tadm, { finalDict: true });
  const d = await request(P.tmod, [W('멈춤')], '최종 승인자 없음 DA');
  await owners(P.tadm, 'stop');
  try {
    await openDoc(P.tda, d);
    expect(await approveUi(P.tda, d)).toBe(200);
    await expect(toastOf(P.tda, '최종 승인자가 없어')).toContainText('DA 승인. 이 시스템을 맡은 최종 승인자가 없어 결재가 멈춰 있습니다 — Admin에게 담당 지정을 요청하세요');
    await openDoc(P.tda, d);
    await expect(await tab(P.tda, '처리 이력')).toContainText('최종 승인 담당자 없음 — 담당 지정 필요');
  } finally {
    await owners(P.tadm, 'resume');
  }
});

// ── 의견 ──
test('[BH-approvals-090] 의견 남기기 — 빈 값은 포커스만(최대 200자) · 저장 → 이력 ‘의견’ · ‘의견을 남겼습니다. 처리 이력에 보이며 결재에는 영향이 없습니다’', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('의견')], '의견');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '처리 이력');
  const input = pane.getByRole('textbox');
  const go = pane.getByRole('button', { name: '의견 남기기' });
  await expect(go).toBeVisible();
  await expect(input).toHaveAttribute('maxlength', '200');
  await go.click();
  await expect(input).toBeFocused();
  await input.fill(`${TAG} 결재 의견`);
  await go.click();
  await expect(toastOf(P.tda, '의견을 남겼습니다')).toContainText('의견을 남겼습니다. 처리 이력에 보이며 결재에는 영향이 없습니다');
  await expect(panelOf(P.tda).getByRole('tabpanel')).toContainText(`${TAG} 결재 의견`);
  expect((await getDoc(P.tda, d)).doc!.step, '결재에는 영향 없음').toBe('da');
});

test('[BH-approvals-158] 의견 저장 직후 ‘처리 이력’ 탭이 열리고 포커스가 의견 입력 칸으로', async ({ browser, baseURL }) => {
  const P = await as(browser, baseURL, ['tmod', 'tda']);
  const d = await request(P.tmod, [W('의견포커스')], '의견 포커스');
  await openDoc(P.tda, d);
  const pane = await tab(P.tda, '처리 이력');
  await pane.getByRole('textbox').fill(`${TAG} 포커스 의견`);
  await pane.getByRole('button', { name: '의견 남기기' }).click();
  await expect(panelOf(P.tda).getByRole('tab', { name: '처리 이력' })).toHaveAttribute('aria-selected', 'true');
  await expect(panelOf(P.tda).getByRole('tabpanel').getByRole('textbox')).toBeFocused();
});
