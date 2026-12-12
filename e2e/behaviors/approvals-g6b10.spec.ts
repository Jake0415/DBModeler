// T-P2-G6B10 P2 끝 관문 보강 — 결재함(SC-20 · PN-21) 동작 E2E. 행: docs/impl/trace/behaviors/approvals.json.
// 기대 근거(목업 = 사양): docs/ux/mockups/approvals.html — 박스 · 띠(1000 ~ 1012) · 목록(250 ~ 275) · 결재선 line()(343 ~ 368) · 요약 줄 sumLine()(631 ~ 648) ·
//   항목 탭(420 ~ 470) · 모델 항목(510 ~ 525) · 단축키(985 ~ 995), assets/app.js 3596(한 글자 단축키 설정 dbm-single-keys).
// 시험 데이터는 실제 API(로그인 요청 문맥)와 화면으로만 만든다 — DB 직접 쓰기 없음. 파일 시작 · 끝에 시드 TEMPLATE으로 DB를 되돌린다(behaviors = chromium-db, 차례로).
// 묶음(describe)마다 자기 문서를 고유 제목(G6B10 …)으로 만든다 — 다른 묶음의 문서가 목록에 함께 보여도 단언이 흔들리지 않게 API 목록과 비교하거나 자기 문서만 본다.
// 구현이 목업과 다르면 시험을 실패로 둔다(fixme · skip 없음).
import { randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, readPolicy, restorePolicy, savePolicy, startFixedCollab, testPassword, type Policy } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
resetScenarioBeforeAll();

/* ───────────── 도우미(이 파일 안 — 공용 도우미 파일은 고치지 않는다) ───────────── */

async function apiAs(baseURL: string, id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 — ${await r.text()}`).toBe(200);
  return ctx;
}
/** 로그인 상태(쿠키)를 가진 브라우저 페이지 — 로그인 화면 자체는 login · S-01 시험이 본다 */
async function pageAs(browser: Browser, baseURL: string | undefined, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  return ctx.newPage();
}

interface Item { key: string; kind: 'word' | 'term'; op: 'add' | 'change'; name: string; abbr?: string; itemId?: string; itemVer?: number; parts?: string[]; dom?: string; after?: Record<string, unknown> }
interface Doc { id: string; rev: number; step: string; type: string; title: string; req: string; myTurn: boolean; items: Array<{ key: string; name: string; status: string; itemId: string | null; abbr: string }> }
interface Sum { id: string; step: string; type: string; title: string }

async function okJson<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string, want = 200): Promise<T> {
  const t = await r.text();
  expect(r.status(), `${what} — ${t}`).toBe(want);
  return JSON.parse(t) as T;
}
let seq = 0;
const LET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** 겹치지 않는 단어 이름 · 약어(이름 = 한글 · 영문 · 숫자만, 약어 6자 이하) */
function uw(): { name: string; abbr: string } {
  const n = seq++;
  const a = LET[Math.floor(n / 676) % 26]! + LET[Math.floor(n / 26) % 26]! + LET[n % 26]!;
  return { name: `지비시험${a}`, abbr: `QG${a}` };
}
const word = (key: string, w: { name: string; abbr: string }): Item => ({ key, kind: 'word', op: 'add', name: w.name, abbr: w.abbr, after: { eng: 'G6b Word' } });
/** 같은 신청의 단어에 기대는 용어(분해 [단어, 여부] · 도메인 여부C1 — 공통 표준 시드) */
const termOn = (key: string, w: { name: string; abbr: string }): Item => ({ key, kind: 'term', op: 'add', name: `${w.name}여부`, abbr: `${w.abbr}_YN`, parts: [w.name, '여부'], dom: '여부C1', after: {} });

async function mkDoc(c: APIRequestContext, title: string, items: Item[], why = 'G6B10 결재함 동작 시험 사유'): Promise<Doc> {
  return okJson<Doc>(await c.post('/api/v1/approvals', { headers: { 'Idempotency-Key': randomUUID() }, data: { type: 'dict', basket: `g6b10-${randomUUID()}`, title, why, items } }), `${title} 신청`, 201);
}
const getDoc = async (c: APIRequestContext, id: string) => okJson<Doc>(await c.get(`/api/v1/approvals/${id}`), `${id} 상세`);
async function act(c: APIRequestContext, id: string, a: 'approve' | 'reject' | 'withdraw', data: Record<string, unknown>): Promise<Doc> {
  const d = await getDoc(c, id);
  return okJson<Doc>(await c.post(`/api/v1/approvals/${id}/${a}`, { headers: { 'If-Match': String(d.rev) }, data }), `${id} ${a}`);
}
async function rejectItems(c: APIRequestContext, id: string, keys: string[], why: string): Promise<Doc> {
  const d = await getDoc(c, id);
  return okJson<Doc>(await c.post(`/api/v1/approvals/${id}/reject-items`, { headers: { 'If-Match': String(d.rev) }, data: { items: keys, why, step: d.step } }), `${id} 항목 반려`);
}
async function box(c: APIRequestContext, b: 'queue' | 'mine' | 'cc' | 'all'): Promise<Sum[]> {
  return (await okJson<{ items: Sum[] }>(await c.get(`/api/v1/approvals?box=${b}&limit=100`), `상자 ${b}`)).items;
}
const ids = (L: Sum[]) => L.map((x) => x.id);

async function openAppr(page: Page, qs = ''): Promise<void> {
  await page.goto(`/approvals${qs}`);
  await expect(page.locator('#rows')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('#rows')).not.toHaveAttribute('aria-busy', 'true');
}
const rowIds = (page: Page) => page.locator('#rows tr[data-id]').evaluateAll((trs) => trs.map((t) => t.getAttribute('data-id') ?? ''));
const row = (page: Page, id: string) => page.locator(`#rows tr[data-id="${id}"]`);
const boxBtn = (page: Page, label: string) => page.locator('#boxes').getByRole('button', { name: new RegExp(`^${label}`) });
const pn = (page: Page) => page.getByRole('complementary', { name: '결재 문서' });
const qp = (page: Page, k: string) => new URL(page.url()).searchParams.get(k);
const banner = (page: Page) => page.locator('#new-banner .banner');
const lastToast = (page: Page) => page.locator('.toast').last();
const listhead = (page: Page) => page.locator('#alh');
/** 상세 패널을 문서로 열기 — 머리(h2) 제목까지 */
async function openDoc(page: Page, id: string, title?: string): Promise<Locator> {
  await openAppr(page, `?doc=${id}`);
  const p = pn(page);
  if (title) await expect(p.getByRole('heading', { level: 2 })).toHaveText(title);
  else await expect(p.getByRole('heading', { level: 2 })).toBeVisible();
  return p;
}
/** 항목 카드(목업 it-row) — 이름으로 */
const card = (p: Locator, name: string) => p.getByRole('listitem').filter({ has: p.page().getByText(name, { exact: true }) });
/** 결재선 단계(목업 al-step) — 단계 이름으로 */
const step = (p: Locator, label: RegExp) => p.locator('ol.approval-line > li').filter({ has: p.page().locator('b', { hasText: label }) });
/** 목업 날짜 표기 ‘MM/DD HH:mm’(assets/app.js 190 ~ 192 date) — 오늘의 ‘MM/DD’ */
const ymd = () => {
  const d = new Date();
  return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};
/** 목업 approvals.html 32 `.it-row.rej { background:var(--ds-red-100) }` · assets/app.css 20(밝은 테마) --ds-red-100 = #fff0f0 */
const RED_100 = 'rgb(255, 240, 240)';
const closePages = async (...ps: Array<Page | undefined>) => {
  for (const p of ps) await p?.context().close();
};

/* ═════════════ 1. 박스 · 새 신청 띠 · 검색 · 필터 · 목록 · 빈 상태 · 단축키 · 막다른 곳 ═════════════ */
test.describe('결재함 목록 · 박스 · 띠 · 단축키(G6B10-1)', () => {
  test.setTimeout(120_000);
  let tmod: APIRequestContext, tda: APIRequestContext, town: APIRequestContext;
  let D0: Doc, Dw: Doc, Dr: Doc, Q1: Doc, Q2: Doc, Q3: Doc, Cd: Doc, Cp: Doc;
  const T = { d0: 'G6B10 완료 문서', dw: 'G6B10 회수 문서', dr: 'G6B10 반려 문서', q1: 'G6B10 Alpha 신청', q2: 'G6B10 베타 신청', q3: 'G6B10 감마 신청', cd: 'G6B10 참조 완료 문서', cp: 'G6B10 참조 진행 문서' };

  test.beforeAll(async ({ baseURL }) => {
    tmod = await apiAs(baseURL!, 'tmod');
    tda = await apiAs(baseURL!, 'tda');
    town = await apiAs(baseURL!, 'town');
    // D0: 신청 → DA(tda) → 최종(town) 완료 — town은 처리 이력이 생긴다(027). town2는 처리 이력이 없다(028)
    D0 = await mkDoc(tmod, T.d0, [word('a', uw())]);
    await act(tda, D0.id, 'approve', {});
    D0 = await act(town, D0.id, 'approve', {});
    expect(D0.step, 'D0 완료').toBe('done');
    Dw = await mkDoc(tmod, T.dw, [word('a', uw())]);
    Dw = await act(tmod, Dw.id, 'withdraw', { why: 'G6B10 회수 사유' });
    Dr = await mkDoc(tmod, T.dr, [word('a', uw())]);
    Dr = await act(tda, Dr.id, 'reject', { why: 'G6B10 반려 사유' });
    Q1 = await mkDoc(tmod, T.q1, [word('a', uw())]);
    Q2 = await mkDoc(tmod, T.q2, [word('a', uw()), word('b', uw())]);
    Q3 = await mkDoc(tmod, T.q3, [word('a', uw()), word('b', uw()), word('c', uw())]);
    // 참조(cc) 문서 2건 — tmulti 신청 · 참조 tmod. 끝난 Cd는 tmod에게 보이고(참조자), 결재 중 Cp는 신청자 · 결재선만 보여 tmod에게 숨겨진다
    // (목업 app.js 1677 ~ 1681 canSeeDoc · 15-rbac 열람: 결재 중 = 신청자 · 결재선, 끝난 문서 = 참조자 포함)
    const multi = await apiAs(baseURL!, 'tmulti');
    Cd = await okJson<Doc>(await multi.post('/api/v1/approvals', { headers: { 'Idempotency-Key': randomUUID() }, data: { type: 'dict', basket: `g6b10-${randomUUID()}`, title: T.cd, why: 'G6B10 참조 완료', items: [word('a', uw())], cc: ['tmod'] } }), 'Cd 신청', 201);
    await act(tda, Cd.id, 'approve', {});
    Cd = await act(town, Cd.id, 'approve', {});
    expect(Cd.step).toBe('done');
    Cp = await okJson<Doc>(await multi.post('/api/v1/approvals', { headers: { 'Idempotency-Key': randomUUID() }, data: { type: 'dict', basket: `g6b10-${randomUUID()}`, title: T.cp, why: 'G6B10 참조 진행', items: [word('a', uw())], cc: ['tmod'] } }), 'Cp 신청', 201);
    expect(Cp.step).toBe('da');
    await multi.dispose();
  });
  test.afterAll(async () => {
    for (const c of [tmod, tda, town]) await c?.dispose();
  });
  /** 준비한 자료로 정한 기대 — tmod 내 신청 6건 · 참조함 1건(Cd), tda 대기함 4건(Q1 · Q2 · Q3 · Cp) */
  const tmodMine = () => [D0.id, Dw.id, Dr.id, Q1.id, Q2.id, Q3.id];
  const tdaQueue = () => [Q1.id, Q2.id, Q3.id, Cp.id];

  test('[BH-approvals-002] 결재 역할 · 위임이 없는 사람(tmod 모델러 · tview 조회만)은 대기함 버튼이 없고 box=queue 주소도 내 신청으로 열린다', async ({ browser, baseURL }) => {
    for (const id of ['tmod', 'tview']) {
      const page = await pageAs(browser, baseURL, id);
      await openAppr(page, '?box=queue');
      await expect(page.locator('#boxes'), `${id} 박스 줄`).toBeVisible();
      await expect(boxBtn(page, '대기함'), `${id} 대기함 버튼 숨김`).toHaveCount(0);
      await expect(boxBtn(page, '내 신청'), `${id} box=queue → 내 신청`).toHaveAttribute('aria-pressed', 'true');
      await closePages(page);
    }
  });

  test('[BH-approvals-003] 대기함 · 내 신청 · 참조함 버튼에 그 박스 문서 수(볼 수 있는 것만), 누른 버튼은 aria-pressed', async ({ browser, baseURL }) => {
    // tda(DA) — 기대는 준비한 자료에서: 대기함 = DA 단계 문서 4건, 내 신청 · 참조함 0
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page);
    for (const [l, n] of [['대기함', 4], ['내 신청', 0], ['참조함', 0]] as const) await expect(boxBtn(page, l), `tda ${l} 건수`).toHaveText(new RegExp(`^${l}\\s*${n}$`));
    expect(new Set(await rowIds(page)), 'tda 대기함 문서').toEqual(new Set(tdaQueue()));
    await expect(boxBtn(page, '대기함')).toHaveAttribute('aria-pressed', 'true');
    await expect(boxBtn(page, '내 신청')).toHaveAttribute('aria-pressed', 'false');
    await expect(boxBtn(page, '참조함')).toHaveAttribute('aria-pressed', 'false');
    // tmod(모델러) — 참조함 건수는 볼 수 있는 문서만: 끝난 Cd 1건(결재 중 Cp는 숨김)
    const mod = await pageAs(browser, baseURL, 'tmod');
    await openAppr(mod);
    await expect(boxBtn(mod, '내 신청'), 'tmod 내 신청 6').toHaveText(/^내 신청\s*6$/);
    await expect(boxBtn(mod, '참조함'), 'tmod 참조함 1(결재 중 참조 문서 제외)').toHaveText(/^참조함\s*1$/);
    expect(new Set(await rowIds(mod)), 'tmod 내 신청 문서').toEqual(new Set(tmodMine()));
    await boxBtn(mod, '참조함').click();
    await expect(boxBtn(mod, '참조함')).toHaveAttribute('aria-pressed', 'true');
    await expect(boxBtn(mod, '내 신청')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => rowIds(mod), '참조함 = Cd만').toEqual([Cd.id]);
    await closePages(page, mod);
  });

  test('[BH-approvals-006] 박스 버튼 — 목록이 바뀌고 대기함만 첫 문서를 자동으로 연다, box=는 뒤로 가기 이력에 쌓인다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page);
    const q = await rowIds(page);
    await expect.poll(() => qp(page, 'sel'), { message: '대기함 첫 문서 자동 선택' }).toBe(q[0]);
    await expect(pn(page).getByRole('heading', { level: 2 })).toBeVisible();
    await boxBtn(page, '내 신청').click();
    await expect.poll(() => qp(page, 'box')).toBe('mine');
    expect(qp(page, 'sel'), '내 신청은 상세를 닫은 채').toBeNull();
    await expect(pn(page).getByRole('heading', { level: 2 })).toHaveCount(0);
    expect(new Set(await rowIds(page))).toEqual(new Set(ids(await box(tda, 'mine'))));
    await boxBtn(page, '참조함').click();
    await expect.poll(() => qp(page, 'box')).toBe('cc');
    expect(qp(page, 'sel'), '참조함도 상세를 닫은 채').toBeNull();
    await page.goBack();
    await expect.poll(() => qp(page, 'box'), '뒤로 → 내 신청').toBe('mine');
    await expect(boxBtn(page, '내 신청')).toHaveAttribute('aria-pressed', 'true');
    await boxBtn(page, '대기함').click();
    await expect.poll(() => qp(page, 'sel'), '대기함을 누르면 첫 문서를 다시 연다').toBe(q[0]);
    await closePages(page);
  });

  test('[BH-approvals-007] box=all — 눌린 박스 없음 · 도구 줄 오른쪽 안내 · 목록 = 볼 수 있는 전체 문서', async ({ browser, baseURL }) => {
    // tmod — 볼 수 있는 전체 = 내 신청 6건 + 끝난 참조 문서 Cd. 결재 중인 남의 문서 Cp(참조만)는 빠진다
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, '?box=all');
    await expect(page.locator('#boxes button[aria-pressed="true"]')).toHaveCount(0);
    await expect(page.locator('#tb')).toContainText('볼 수 있는 전체 문서 — 대기함 · 내 신청 · 참조함에 없는 문서도 함께 보입니다');
    const L = await rowIds(page);
    expect(new Set(L), 'tmod 전체 = 준비한 볼 수 있는 문서').toEqual(new Set([...tmodMine(), Cd.id]));
    expect(L, '결재 중 참조 문서 숨김').not.toContain(Cp.id);
    // tda — DA는 사전 신청을 모두 본다(신청 · 결재선): 준비한 8건 모두
    const da = await pageAs(browser, baseURL, 'tda');
    await openAppr(da, '?box=all');
    expect(new Set(await rowIds(da)), 'tda 전체').toEqual(new Set([...tmodMine(), Cd.id, Cp.id]));
    await closePages(page, da);
  });

  test('[BH-approvals-008] 뒤로 · 앞으로 — 주소의 box · q · type · step · sel로 박스 · 검색 · 필터 · 선택 문서가 되돌아간다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, `?box=all&q=G6B10&type=dict&step=da&sel=${Q2.id}`);
    await expect(pn(page).getByRole('heading', { level: 2 })).toHaveText(T.q2);
    await boxBtn(page, '내 신청').click();
    await expect.poll(() => qp(page, 'box')).toBe('mine');
    await page.goBack();
    await expect.poll(() => qp(page, 'box'), '뒤로 → box=all').toBe('all');
    await expect(page.locator('#f-q'), '검색어 되돌아감').toHaveValue('G6B10');
    expect([qp(page, 'type'), qp(page, 'step'), qp(page, 'sel')]).toEqual(['dict', 'da', Q2.id]);
    await page.locator('#af-btn').click();
    await expect(page.locator('#f-type')).toHaveValue('dict');
    await expect(page.locator('#f-step')).toHaveValue('da');
    await page.keyboard.press('Escape');
    await expect(pn(page).getByRole('heading', { level: 2 }), '선택 문서 되돌아감').toHaveText(T.q2);
    await expect(row(page, Q2.id)).toHaveAttribute('aria-selected', 'true');
    await page.goForward();
    await expect.poll(() => qp(page, 'box'), '앞으로 → 내 신청').toBe('mine');
    await expect(boxBtn(page, '내 신청')).toHaveAttribute('aria-pressed', 'true');
    await closePages(page);
  });

  test('[BH-approvals-010] 새 신청 띠 — 1단계를 내가 처리할 수 있는 내 신청(tmulti 겸임)이면 ‘바로 대기함에 들어왔습니다 … 자기 승인’ 띠 + 대기함', async ({ browser, baseURL }) => {
    const multi = await apiAs(baseURL!, 'tmulti');
    const d = await mkDoc(multi, 'G6B10 겸임 신청', [word('a', uw())]);
    await multi.dispose();
    const page = await pageAs(browser, baseURL, 'tmulti');
    await openAppr(page, `?new=1&doc=${d.id}`);
    await expect(banner(page)).toContainText(`${d.id} 신청됨. G6B10 겸임 신청. 1단계를 내가 처리할 수 있어 바로 대기함에 들어왔습니다. 직접 승인하면 ‘자기 승인’으로 남습니다.`);
    await expect(boxBtn(page, '대기함')).toHaveAttribute('aria-pressed', 'true');
    await closePages(page);
  });

  test('[BH-approvals-011] 새 신청 띠 — 1단계를 내가 처리할 수 없는 내 신청(tmod)이면 ‘1단계 담당 n명에게 알렸습니다.’ + 내 신청', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, `?new=1&doc=${Q1.id}`);
    // 사전 신청 DA 단계 담당 = appr.da(기관 전체) · 결재 가능한 계정: tda · tda2 · tmulti(tdatmp는 임시 비밀번호 — 차례 없음, 034) = 3명
    await expect(banner(page)).toContainText(`${Q1.id} 신청됨. ${T.q1}. 1단계 담당 3명에게 알렸습니다.`);
    await expect(boxBtn(page, '내 신청')).toHaveAttribute('aria-pressed', 'true');
    await closePages(page);
  });

  test('[BH-approvals-012] 새 신청 띠 — dup=1이면 ‘이미 신청돼 있습니다 … 새로 만들지 않았습니다.’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, `?new=1&dup=1&doc=${Q1.id}`);
    await expect(banner(page)).toContainText(`${Q1.id} 이미 신청돼 있습니다`);
    await expect(banner(page)).toContainText('같은 내용의 진행 중 신청이 있어 새로 만들지 않았습니다.');
    await expect(banner(page)).not.toContainText('신청됨.');
    await closePages(page);
  });

  test('[BH-approvals-013] 새 신청 띠 — 내 진행 중 신청이 아니면 ‘지금 (단계) 상태입니다’, 없거나 볼 수 없으면 빨간 띠', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, `?new=1&doc=${D0.id}`);
    await expect(banner(page)).toContainText(`${D0.id}는 지금 완료 상태입니다. 새 신청 결과 화면이 아닙니다.`);
    await expect(banner(page)).not.toHaveClass(/danger/);
    await openAppr(page, '?new=1&doc=REQ-2099-0001');
    await expect(banner(page)).toContainText('REQ-2099-0001 신청을 찾을 수 없거나 볼 수 없습니다. 신청이 만들어지지 않았을 수 있습니다. 내 신청에서 확인하세요.');
    await expect(banner(page)).toHaveClass(/danger/);
    await closePages(page);
  });

  test('[BH-approvals-014][BH-approvals-015] 검색 — 신청번호 · 제목 · 요청자 이름을 대소문자 없이, 입력마다 목록 · 주소 q=, Esc는 검색어를 지운다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all');
    const all = await rowIds(page);
    const q = page.locator('#f-q');
    const num = Q3.id.slice(-2); // 신청번호 일부(‘12’로 REQ-2026-0012)
    await q.fill(num);
    await expect.poll(() => qp(page, 'q'), '주소 q=').toBe(num);
    await expect.poll(() => rowIds(page)).toContain(Q3.id);
    for (const id of await rowIds(page)) expect(id.includes(num) || (await row(page, id).textContent())!.includes(num), `${id}가 ‘${num}’에 맞음`).toBe(true);
    await q.fill('alpha'); // 제목 ‘G6B10 Alpha 신청’ — 소문자로
    await expect.poll(() => rowIds(page), '제목 대소문자 무시').toEqual([Q1.id]);
    await expect(listhead(page)).toContainText(`${all.length}건 중 1건`);
    await q.fill('모델러(외주)'); // 요청자 이름
    await expect.poll(async () => (await rowIds(page)).length).toBeGreaterThanOrEqual(6);
    expect(await rowIds(page)).toEqual(expect.arrayContaining([D0.id, Q1.id, Q2.id, Q3.id]));
    // 015: Esc
    await q.press('Escape');
    await expect(q).toHaveValue('');
    await expect.poll(async () => (await rowIds(page)).length, 'Esc 뒤 목록 다시').toBe(all.length);
    await closePages(page);
  });

  test('[BH-approvals-016] 필터 팝오버 — 열면 첫 선택 상자에 포커스, 다시 누름 · 닫기 · 바깥 클릭 · Esc로 닫히고 포커스는 필터 버튼', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all');
    const btn = page.locator('#af-btn');
    const pop = page.getByRole('dialog', { name: '결재함 필터' });
    await btn.click();
    await expect(pop).toBeVisible();
    await expect(page.locator('#f-type'), '첫 선택 상자 포커스').toBeFocused();
    await btn.click();
    await expect(pop, '다시 누르면 닫힘').toBeHidden();
    await btn.click();
    await page.keyboard.press('Escape');
    await expect(pop, 'Esc').toBeHidden();
    await expect(btn).toBeFocused();
    await btn.click();
    await pop.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(pop, '닫기').toBeHidden();
    await expect(btn).toBeFocused();
    await btn.click();
    await page.getByRole('heading', { level: 1, name: '결재함' }).click();
    await expect(pop, '바깥 클릭').toBeHidden();
    await closePages(page);
  });

  test('[BH-approvals-017][BH-approvals-018][BH-approvals-019][BH-approvals-020] 문서 유형 · 단계 필터 — 목록 · 주소 type= · step=, 버튼 배지 1 ~ 2, 필터 초기화는 검색어를 남긴다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all&q=G6B10');
    const all = await box(tda, 'all');
    // 같은 묶음의 다른 시험(010 · 032 등)이 만든 ‘G6B10 …’ 문서가 목록에 함께 보인다 — 이 묶음 준비(beforeAll)에서 만든 문서 8건만 id로 좁혀 정확히 센다.
    // 섞여 보이는 남의 문서는 세지 않되, 보이는 행마다 API 목록의 유형 · 단계가 건 조건에 맞는지 따로 단언한다(조건 밖 문서가 남으면 실패).
    const own = [D0, Dw, Dr, Q1, Q2, Q3, Cd, Cp].map((d) => d.id);
    const ownSet = new Set(own);
    const byId = new Map(all.map((x) => [x.id, x] as const));
    const ownRows = async () => (await rowIds(page)).filter((id) => ownSet.has(id));
    const ownBy = (pred: (x: Sum) => boolean) => all.filter((x) => ownSet.has(x.id) && pred(x)).map((x) => x.id);
    const everyRow = async (label: string, pred: (x: Sum) => boolean) => {
      for (const id of await rowIds(page)) {
        const s = byId.get(id);
        expect(s, `${label} — ${id}는 tda가 볼 수 있는 문서`).toBeTruthy();
        expect(s!.title, `${label} — ${id} 검색어 G6B10`).toContain('G6B10');
        expect(pred(s!), `${label} — ${id}(${s!.type} · ${s!.step})는 조건에 맞는 문서`).toBe(true);
      }
    };
    const btn = page.locator('#af-btn');
    await expect(btn, '필터 없음 — 배지 없음').toHaveText(/^\s*필터\s*$/);
    await btn.click();
    // 017 유형
    await page.locator('#f-type').selectOption({ label: '사전 신청' });
    await expect.poll(() => qp(page, 'type')).toBe('dict');
    await expect(btn, '배지 1').toHaveText(/필터\s*1$/);
    // 준비한 사전 문서(제목 G6B10 · 8건)가 모두 남아야 한다 — 빈 목록으로 통과하지 않게 문서 ID를 직접 단언
    await expect.poll(async () => new Set(await ownRows()), '사전 신청 필터 뒤 준비한 사전 문서 8건').toEqual(new Set(own));
    await everyRow('사전 신청', (x) => x.type === 'dict');
    for (const id of await rowIds(page)) await expect(row(page, id).locator('td').nth(1), `${id} 유형`).toHaveText('사전 신청');
    await page.locator('#f-type').selectOption({ label: '모델 확정' });
    await expect.poll(() => qp(page, 'type')).toBe('model');
    await expect.poll(() => ownRows(), '이 묶음 준비 문서에 모델 확정 문서 없음').toEqual([]);
    await everyRow('모델 확정', (x) => x.type === 'model');
    for (const id of await rowIds(page)) await expect(row(page, id).locator('td').nth(1), `${id} 유형`).toHaveText('모델 확정');
    await page.locator('#f-type').selectOption({ label: '전체' });
    // 018 단계
    await page.locator('#f-step').selectOption({ label: '완료' });
    await expect.poll(() => qp(page, 'step')).toBe('done');
    const doneIds = ownBy((x) => x.step === 'done');
    expect(new Set(doneIds), '준비한 완료 문서 = D0 · Cd').toEqual(new Set([D0.id, Cd.id]));
    await expect.poll(() => ownRows(), '완료만').toEqual(doneIds);
    await everyRow('완료', (x) => x.step === 'done');
    await page.locator('#f-step').selectOption({ label: '회수됨' });
    await expect.poll(() => qp(page, 'step')).toBe('withdrawn');
    await expect.poll(() => ownRows(), '회수됨만').toEqual([Dw.id]);
    await everyRow('회수됨', (x) => x.step === 'withdrawn');
    await page.locator('#f-step').selectOption({ label: '반려됨' });
    await expect.poll(() => qp(page, 'step')).toBe('rejected');
    await expect.poll(() => ownRows(), '반려됨만').toEqual([Dr.id]);
    await everyRow('반려됨', (x) => x.step === 'rejected');
    await page.locator('#f-step').selectOption({ label: 'DA 승인' });
    await expect.poll(() => qp(page, 'step')).toBe('da');
    const daIds = ownBy((x) => x.step === 'da');
    expect(daIds.length, '준비한 DA 승인 단계 문서가 있다').toBeGreaterThan(0);
    await expect.poll(async () => new Set(await ownRows()), 'DA 승인만').toEqual(new Set(daIds));
    await everyRow('DA 승인', (x) => x.step === 'da');
    // 019 배지 2
    await page.locator('#f-type').selectOption({ label: '사전 신청' });
    await expect(btn, '배지 2').toHaveText(/필터\s*2$/);
    // 020 초기화 — 유형 · 단계만
    await page.getByRole('dialog', { name: '결재함 필터' }).getByRole('button', { name: '필터 초기화' }).click();
    await expect(page.locator('#f-type')).toHaveValue('');
    await expect(page.locator('#f-step')).toHaveValue('');
    await expect(page.locator('#f-q'), '검색어는 그대로').toHaveValue('G6B10');
    expect([qp(page, 'type'), qp(page, 'step'), qp(page, 'q')]).toEqual([null, null, 'G6B10']);
    await expect(btn, '배지 숨김').toHaveText(/^\s*필터\s*$/);
    await closePages(page);
  });

  test('[BH-approvals-021] 개수 줄 — ‘전체 N건 중 M건 · 내 차례 우선 · 오래 머문 순’ + 조건 칩(×는 그것만) + 모두 지우기, 조건 없으면 ‘M건’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all&q=G6B10&type=dict&step=da');
    const N = (await box(tda, 'all')).length;
    const M = (await rowIds(page)).length;
    const h = listhead(page);
    // 목업 269줄 — `${tot}건 중 ${L.length}건` (행 문장의 ‘전체 N건’ = 거르지 않은 전체 수)
    await expect(h).toContainText(`${N}건 중 ${M}건 · 내 차례 우선 · 오래 머문 순`);
    for (const c of ['검색: G6B10', '유형: 사전 신청', '단계: DA 승인']) await expect(h.getByRole('button', { name: new RegExp(c) }), `칩 ${c}`).toBeVisible();
    await h.getByRole('button', { name: /검색: G6B10/ }).click();
    await expect.poll(() => [qp(page, 'q'), qp(page, 'type'), qp(page, 'step')], '× 는 그 조건만').toEqual([null, 'dict', 'da']);
    await expect(page.locator('#f-q')).toHaveValue('');
    await h.getByRole('button', { name: '모두 지우기' }).click();
    await expect.poll(() => [qp(page, 'q'), qp(page, 'type'), qp(page, 'step')]).toEqual([null, null, null]);
    await expect(h).toHaveText(new RegExp(`^\\s*${N}건 · 내 차례 우선 · 오래 머문 순\\s*$`));
    await closePages(page);
  });

  test('[BH-approvals-023] 목록 행 — 신청번호 · 유형 · 제목 · 요청자(내 신청이면 ‘(나)’) · 단계 표시 · 머문 일 · 건수 · 신청일, 끝난 문서는 흐리게', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, '?box=mine');
    const td = row(page, Q3.id).locator('td');
    await expect(td).toHaveCount(8);
    await expect(td.nth(0)).toHaveText(Q3.id);
    await expect(td.nth(1)).toHaveText('사전 신청');
    await expect(td.nth(2)).toHaveText(T.q3);
    await expect(td.nth(3)).toHaveText('시험 모델러(외주) (나)');
    // 작은 단계 표시(목업 app.js 2662 docSteps — 점 3개 + 화면 낭독 ‘3단계 중 2단계, ’ + 단계 배지)
    await expect(td.nth(4), '작은 단계 표시 신청 → DA 승인 → 최종 승인').toContainText('3단계 중 2단계');
    await expect(td.nth(4)).toContainText('DA 승인');
    await expect(td.nth(5)).toHaveText(/^0일/);
    await expect(td.nth(6), '건수 = 항목 수 3').toHaveText('3');
    await expect(td.nth(7)).toContainText(ymd());
    // 끝난 문서 흐리게 = 목업 approvals.html 23줄 `#rows tr.dim td { color:var(--fg-2) }`(불투명도가 아니라 글자색) — 제목 칸(따로 색 없는 칸)으로 본다
    const fg2 = await page.evaluate(() => {
      const e = document.createElement('span');
      e.style.color = 'var(--fg-2)';
      document.body.append(e);
      const c = getComputedStyle(e).color;
      e.remove();
      return c;
    });
    const titleColor = (id: string) => row(page, id).locator('td').nth(2).evaluate((e) => getComputedStyle(e).color);
    for (const id of [D0.id, Dw.id, Dr.id]) expect(await titleColor(id), `${id} 흐리게(--fg-2)`).toBe(fg2);
    expect(await titleColor(Q3.id), '진행 중은 흐리지 않음').not.toBe(fg2);
    await closePages(page);
  });

  test('[BH-approvals-025] 행 클릭 · Enter — 상세 패널이 열리고 행 선택 표시, Enter는 포커스를 행에, ↑ · ↓로 행 사이 이동', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, '?box=mine');
    await row(page, Q2.id).click();
    await expect(pn(page).getByRole('heading', { level: 2 })).toHaveText(T.q2);
    await expect(row(page, Q2.id)).toHaveAttribute('aria-selected', 'true');
    const L = await rowIds(page);
    const i = L.indexOf(Q2.id);
    const next = L[i + 1]!;
    await page.keyboard.press('ArrowDown');
    await expect(row(page, next), '↓ 다음 행 포커스').toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(row(page, Q2.id), '↑ 이전 행 포커스').toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect.poll(() => qp(page, 'sel'), 'Enter → 상세').toBe(next);
    await expect(row(page, next)).toHaveAttribute('aria-selected', 'true');
    await expect(row(page, next), 'Enter는 포커스를 행에').toBeFocused();
    await closePages(page);
  });

  test('[BH-approvals-026] 대기함 문서가 필터에 모두 가려지면 ‘필터에 맞는 대기 문서가 없습니다 · 대기 N건이 필터에 가려져 있습니다.’ + 모두 지우기', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=queue&step=done');
    const n = (await box(tda, 'queue')).length;
    const er = page.locator('#rows tr').first();
    await expect(er).toContainText('필터에 맞는 대기 문서가 없습니다');
    await expect(er).toContainText(`대기 ${n}건이 필터에 가려져 있습니다.`);
    await er.getByRole('button', { name: '모두 지우기' }).click();
    await expect.poll(async () => (await rowIds(page)).length).toBe(n);
    await closePages(page);
  });

  test('[BH-approvals-027] 대기함이 비었고 처리 이력이 있으면(town — D0 최종 승인) ‘처리할 결재를 모두 마쳤습니다’ + 내 신청 보기', async ({ browser, baseURL }) => {
    expect(ids(await box(town, 'queue')), 'town 대기함 비어 있음(최종 단계 문서 없음)').toEqual([]);
    const page = await pageAs(browser, baseURL, 'town');
    await openAppr(page);
    const er = page.locator('#rows tr').first();
    await expect(er).toContainText('처리할 결재를 모두 마쳤습니다');
    const link = er.getByRole('link', { name: '내 신청 보기' });
    await expect(link).toBeVisible();
    await link.click();
    await expect.poll(() => qp(page, 'box')).toBe('mine');
    await closePages(page);
  });

  test('[BH-approvals-028] 대기함이 비었고 처리 이력도 없으면(town2) ‘지금 처리할 결재가 없습니다 · 새 신청이 들어오면 알림으로 알려 드립니다.’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'town2');
    await openAppr(page);
    await expect(boxBtn(page, '대기함')).toHaveAttribute('aria-pressed', 'true');
    const er = page.locator('#rows tr').first();
    await expect(er).toContainText('지금 처리할 결재가 없습니다');
    await expect(er).toContainText('새 신청이 들어오면 알림으로 알려 드립니다.');
    await expect(er).not.toContainText('모두 마쳤습니다');
    await closePages(page);
  });

  test('[BH-approvals-029] 대기함 밖 박스에서 맞는 문서가 없으면 ‘필터에 맞는 문서가 없습니다’(조건이 있으면 모두 지우기)', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    await openAppr(page, '?box=mine&q=없는검색어ZZ');
    const er = page.locator('#rows tr').first();
    await expect(er).toContainText('필터에 맞는 문서가 없습니다');
    await expect(er.getByRole('button', { name: '모두 지우기' })).toBeVisible();
    await closePages(page);
    // 조건 없는 빈 박스 — tview(신청한 문서 없음)의 내 신청
    const view = await pageAs(browser, baseURL, 'tview');
    await openAppr(view, '?box=mine');
    await expect(view.locator('#rows tr').first()).toContainText('필터에 맞는 문서가 없습니다');
    await expect(view.locator('#rows tr').first().getByRole('button', { name: '모두 지우기' }), '조건 없으면 버튼 없음').toHaveCount(0);
    await closePages(view);
  });

  test('[BH-approvals-035][BH-approvals-036][BH-approvals-037] 단축키 J · K(다음 · 이전 문서 + 행 포커스) · A(승인 창) · R(반려 창)', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page);
    const L = await rowIds(page);
    expect(L.length).toBeGreaterThanOrEqual(3);
    await expect.poll(() => qp(page, 'sel')).toBe(L[0]);
    await row(page, L[0]!).focus();
    await page.keyboard.press('j');
    await expect.poll(() => qp(page, 'sel'), 'J 다음 문서').toBe(L[1]);
    await expect(row(page, L[1]!)).toBeFocused();
    await page.keyboard.press('j');
    await expect.poll(() => qp(page, 'sel')).toBe(L[2]);
    // J 뒤 그 행으로 포커스가 옮겨진 것(목업 990 — r.focus())까지 본 다음 K를 누른다 — 그리기 전에 누른 키로 판정이 흔들리지 않게
    await expect(row(page, L[2]!)).toBeFocused();
    await page.keyboard.press('k');
    await expect.poll(() => qp(page, 'sel'), 'K 이전 문서').toBe(L[1]);
    await expect(row(page, L[1]!)).toBeFocused();
    await expect(pn(page).locator('#btn-apr'), '승인 버튼 켜짐').toBeEnabled();
    await page.keyboard.press('a');
    const apr = page.getByRole('dialog', { name: '승인' });
    await expect(apr, 'A → 승인 창').toBeVisible();
    await page.keyboard.press('Escape');
    await expect(apr).toBeHidden();
    await row(page, L[1]!).focus();
    await page.keyboard.press('r');
    const rej = page.getByRole('dialog', { name: `반려 · ${L[1]}` });
    await expect(rej, 'R → 반려 창(MO-23)').toBeVisible();
    await page.keyboard.press('Escape');
    await expect(rej).toBeHidden();
    await closePages(page);
  });

  test('[BH-approvals-038] 입력 칸 · 창이 열렸을 때 · Ctrl 조합 · 한 글자 단축키 설정 끔이면 J · K · A · R가 동작하지 않는다', async ({ browser, baseURL }) => {
    // 양옆에 행이 있는 문서(가운데 행)를 고르고, 키를 하나 누를 때마다 선택 · 창 상태를 확인한다(두 키가 서로 되돌려 통과하지 않게)
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page);
    const L = await rowIds(page);
    expect(L.length, '양옆에 행이 있게 3건 이상').toBeGreaterThanOrEqual(3);
    const mid = L[1]!;
    await row(page, mid).click();
    await expect.poll(() => qp(page, 'sel')).toBe(mid);
    const dlg = page.getByRole('dialog');
    const still = async (why: string) => {
      await page.waitForTimeout(250);
      expect(qp(page, 'sel'), `${why} — 선택 그대로`).toBe(mid);
      await expect(dlg, `${why} — 창 없음`).toHaveCount(0);
    };
    // 입력 칸
    const q = page.locator('#f-q');
    for (const k of ['j', 'k', 'a', 'r']) {
      await q.focus();
      await page.keyboard.press(k);
      await expect(q).toHaveValue(k);
      await still(`입력 칸 ${k.toUpperCase()}`);
      await q.fill('');
      await page.waitForTimeout(300);
    }
    // 창이 열렸을 때 — 키마다 선택 그대로 · 승인 창만 열려 있음
    await pn(page).locator('#btn-apr').click();
    const apr = page.getByRole('dialog', { name: '승인' });
    await expect(apr).toBeVisible();
    for (const k of ['j', 'k', 'r']) {
      await page.keyboard.press(k);
      await page.waitForTimeout(250);
      expect(qp(page, 'sel'), `창 열림 ${k.toUpperCase()} — 선택 그대로`).toBe(mid);
      await expect(dlg, `창 열림 ${k.toUpperCase()} — 다른 창 없음`).toHaveCount(1);
      await expect(apr).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(apr).toBeHidden();
    // Ctrl · Alt 조합 — 하나씩
    for (const mod of ['Control', 'Alt']) {
      for (const k of ['j', 'k', 'a', 'r']) {
        await row(page, mid).focus();
        await page.keyboard.press(`${mod}+${k}`);
        if (mod === 'Control' && k === 'k') {
          // Ctrl+K는 셸 전체 검색(목업 app.js 2999 · buildShell #gsearch 3594) — 결재함 K(이전 문서)는 동작하지 않고, 열린 창은 전체 검색 하나뿐
          await page.waitForTimeout(250);
          expect(qp(page, 'sel'), 'Control+K — 선택 그대로').toBe(mid);
          await expect(dlg, 'Control+K — 전체 검색 창 하나만').toHaveCount(1);
          await expect(page.getByRole('dialog', { name: '전체 검색' })).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(dlg, 'Control+K — Esc로 닫힘').toHaveCount(0);
          continue;
        }
        await still(`${mod}+${k.toUpperCase()}`);
      }
    }
    // 대조: 조합 없는 J는 동작(다음 행)
    await row(page, mid).focus();
    await page.keyboard.press('j');
    await expect.poll(() => qp(page, 'sel'), '대조 — J 동작').toBe(L[2]);
    await row(page, L[2]!).click();
    await row(page, mid).click();
    await expect.poll(() => qp(page, 'sel')).toBe(mid);
    // 한 글자 단축키 끔(목업 app.js 3596 · mypage — dbm-single-keys = '0') — 하나씩
    await page.evaluate(() => localStorage.setItem('dbm-single-keys', '0'));
    await openAppr(page, `?sel=${mid}`);
    await expect.poll(() => qp(page, 'sel')).toBe(mid);
    for (const k of ['j', 'k', 'a', 'r']) {
      await row(page, mid).focus();
      await page.keyboard.press(k);
      await still(`설정 끔 ${k.toUpperCase()}`);
    }
    await page.evaluate(() => localStorage.removeItem('dbm-single-keys'));
    await closePages(page);
  });

  test('[BH-approvals-039][BH-approvals-042] 없는 신청번호(?doc= · ?sel=) — ‘문서를 찾을 수 없습니다’ + 신청번호 찾기(빈 값 포커스 · 없음 문구 · 대문자로 찾아 박스 바꾸고 제목 포커스)', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    for (const qs of ['?doc=REQ-2099-0001', '?sel=REQ-2099-0001']) {
      await openAppr(page, qs);
      const p = pn(page);
      await expect(p.getByRole('heading', { level: 2 }), qs).toHaveText('문서를 찾을 수 없습니다');
      await expect(p).toContainText('REQ-2099-0001 결재 문서가 없거나 볼 수 없습니다. 신청번호로 다시 찾거나 목록으로 돌아가세요.');
      await expect(p.getByRole('textbox')).toBeVisible();
    }
    const p = pn(page);
    const input = p.getByRole('textbox');
    const find = p.getByRole('button', { name: '찾기' });
    await page.locator('#f-q').focus();
    await find.click();
    await expect(input, '빈 값이면 칸에 포커스만').toBeFocused();
    await input.fill('req-2099-0003');
    await find.click();
    await expect(p).toContainText('REQ-2099-0003 신청을 찾을 수 없거나 볼 수 없습니다.');
    await input.fill(Q1.id.toLowerCase());
    await find.click();
    await expect(p.getByRole('heading', { level: 2 }), '찾으면 상세').toHaveText(T.q1);
    await expect(boxBtn(page, '내 신청'), '문서가 속한 박스(내 신청)').toHaveAttribute('aria-pressed', 'true');
    await expect(p.getByRole('heading', { level: 2 }), '제목에 포커스').toBeFocused();
    await closePages(page);
  });

  test('[BH-approvals-043] 막다른 곳 버튼 — ‘내 신청으로’ · ‘결재함 목록으로’는 그 박스로 바꾸고 첫 문서를 연다, ‘결재함 목록으로’는 대기함이 있는 사람에게만', async ({ browser, baseURL }) => {
    const mod = await pageAs(browser, baseURL, 'tmod');
    await openAppr(mod, '?doc=REQ-2099-0001');
    await expect(pn(mod).getByRole('button', { name: '결재함 목록으로' }), 'tmod — 대기함 없음 → 숨김').toHaveCount(0);
    await pn(mod).getByRole('button', { name: '내 신청으로' }).click();
    await expect(boxBtn(mod, '내 신청')).toHaveAttribute('aria-pressed', 'true');
    await expect(mod.locator('#rows tr[data-id]').first()).toBeVisible();
    const mine = await rowIds(mod);
    await expect.poll(() => qp(mod, 'sel'), '내 신청 첫 문서를 연다').toBe(mine[0]);
    const da = await pageAs(browser, baseURL, 'tda');
    await openAppr(da, '?doc=REQ-2099-0001');
    await pn(da).getByRole('button', { name: '결재함 목록으로' }).click();
    await expect.poll(() => qp(da, 'box') ?? 'queue').toBe('queue');
    await expect(boxBtn(da, '대기함')).toHaveAttribute('aria-pressed', 'true');
    const q = await rowIds(da);
    await expect.poll(() => qp(da, 'sel'), '대기함 첫 문서를 연다').toBe(q[0]);
    await closePages(mod, da);
  });

  test('[BH-approvals-044] 상세 닫기(×) — 패널이 닫히고 선택이 풀린다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    const p = await openDoc(page, Q1.id, T.q1);
    await p.getByRole('button', { name: '닫기' }).click();
    await expect(p.getByRole('heading', { level: 2 })).toHaveCount(0);
    expect(qp(page, 'sel')).toBeNull();
    await expect(page.locator('#rows tr[aria-selected="true"]')).toHaveCount(0);
    await closePages(page);
  });
});

/* ═════════════ 2. 상세 패널 · 결재선 · 항목 탭 · 항목 반려 · 결재 차례 ═════════════ */
test.describe('결재 문서 상세 · 항목 반려(G6B10-2)', () => {
  test.setTimeout(120_000);
  let tmod: APIRequestContext, tda: APIRequestContext, town: APIRequestContext, tmulti: APIRequestContext;
  let B0: Doc, P1: Doc, P2: Doc, P3: Doc, P4: Doc, P5: Doc, Pw: Doc, Pr: Doc;
  let base: { id: string; name: string; ver: number };
  const wA = uw();
  const wX = uw();
  const wY = uw();
  const NEW_DESC = 'G6B10 바뀐 설명';
  const T = { p1: 'G6B10 항목 검토 문서', p2: 'G6B10 둘째 문서', p3: 'G6B10 권한 바뀜 문서', p4: 'G6B10 최종 단계 문서', p5: 'G6B10 자기 승인 문서', pw: 'G6B10 상세 회수', pr: 'G6B10 상세 반려', b0: 'G6B10 바탕 단어' };

  test.beforeAll(async ({ baseURL }) => {
    tmod = await apiAs(baseURL!, 'tmod');
    tda = await apiAs(baseURL!, 'tda');
    town = await apiAs(baseURL!, 'town');
    tmulti = await apiAs(baseURL!, 'tmulti');
    // 바꿀 대상 기관 단어(설명 없음)를 결재로 반영
    const bw = uw();
    B0 = await mkDoc(tmod, T.b0, [{ key: 'a', kind: 'word', op: 'add', name: bw.name, abbr: bw.abbr, after: { eng: 'G6b Base' } }]);
    await act(tda, B0.id, 'approve', {});
    B0 = await act(town, B0.id, 'approve', {});
    expect(B0.step).toBe('done');
    const s = await okJson<{ items: Array<{ id: string; name: string; ver: number }> }>(await tmod.get(`/api/v1/dictionary/search?kind=word&q=${encodeURIComponent(bw.name)}&limit=5`), '바탕 단어 찾기');
    base = s.items.find((x) => x.name === bw.name)!;
    expect(base, '반영된 바탕 단어').toBeTruthy();
    P1 = await mkDoc(tmod, T.p1, [word('w1', wA), termOn('t1', wA), { key: 'c1', kind: 'word', op: 'change', name: base.name, abbr: bw.abbr, itemId: base.id, itemVer: base.ver, after: { description: NEW_DESC } }], 'G6B10 항목 검토 사유');
    P2 = await mkDoc(tmod, T.p2, [word('a', uw()), word('b', uw())]);
    P3 = await mkDoc(tmod, T.p3, [word('a', uw()), word('b', uw())]);
    P4 = await mkDoc(tmod, T.p4, [word('x', wX), word('y', wY)]);
    await rejectItems(tda, P4.id, ['y'], 'G6B10 중복 의심');
    P4 = await act(tda, P4.id, 'approve', {});
    expect(P4.step, 'P4 최종 단계').toBe('final');
    P5 = await mkDoc(tmulti, T.p5, [word('a', uw())]);
    P5 = await act(tmulti, P5.id, 'approve', { why: 'G6B10 겸임 자기 승인 사유' });
    Pw = await mkDoc(tmod, T.pw, [word('a', uw())]);
    Pw = await act(tmod, Pw.id, 'withdraw', { why: 'G6B10 회수' });
    Pr = await mkDoc(tmod, T.pr, [word('a', uw())]);
    Pr = await act(tda, Pr.id, 'reject', { why: 'G6B10 반려' });
  });
  test.afterAll(async () => {
    for (const c of [tmod, tda, town, tmulti]) await c?.dispose();
  });

  test('[BH-approvals-045] 상세 머리 — 신청번호 · 유형 · 상태 배지(DA 승인 · 내 차례 / 완료 / 반려됨 / 회수됨) · 제목 · ‘신청 이름 · 일시’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const want: Array<[Doc, string, string]> = [[P1, T.p1, 'DA 승인 · 내 차례'], [B0, T.b0, '완료'], [Pr, T.pr, '반려됨'], [Pw, T.pw, '회수됨']];
    for (const [d, title, badge] of want) {
      const p = await openDoc(page, d.id, title);
      const head = p.locator('.rp-head');
      await expect(head, `${d.id} 신청번호`).toContainText(d.id);
      await expect(head).toContainText('사전 신청');
      await expect(head.locator('.badge').first(), `${d.id} 상태 배지`).toHaveText(badge);
      await expect(head, `${d.id} 신청 줄`).toContainText(new RegExp(`신청 시험 모델러\\(외주\\) · ${ymd()}`));
    }
    await closePages(page);
  });

  test('[BH-approvals-046] 요약 줄(진행 중 사전 문서) — 내 차례 / (단계) 대기 · 확인할 항목 N건 · 검사 통과 또는 검사 실패 n건(검사 결과 탭) · N일째', async ({ browser, baseURL }) => {
    // 기대는 준비한 자료에서: P1 = 항목 3건(신청 때 서버 검사의 막는 문제 없음 → 검사 통과) · 반려 없음 · 오늘 신청(0일째 · 기한 넘김 없음)
    const da = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(da, P1.id, T.p1);
    const sum = p.locator('.sumline');
    await expect(sum).toContainText('내 차례');
    await expect(sum).toContainText('확인할 항목 3건');
    await expect(sum, '반려 없음').not.toContainText('반려');
    await expect(sum.getByRole('button', { name: /검사 실패/ }), '실패 버튼 없음').toHaveCount(0);
    await expect(sum).toContainText('0일째');
    await expect(sum, '오늘 신청 — 기한 넘김 아님').not.toContainText('기한 넘김');
    // 항목 하나를 반려 표시하면 ‘· 반려 1’
    const c = card(p, base.name);
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    await c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').fill('G6B10 요약 줄 반려');
    await c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').press('Enter');
    await expect(sum, '반려 표시 1').toContainText('확인할 항목 3건 · 반려 1');
    // 이전 결재에서 반려된 항목 1건이 있는 최종 단계 문서(P4, town) — ‘확인할 항목 2건 · 반려 1’
    const own = await pageAs(browser, baseURL, 'town');
    const p4 = await openDoc(own, P4.id, T.p4);
    await expect(p4.locator('.sumline')).toContainText('내 차례');
    await expect(p4.locator('.sumline')).toContainText('확인할 항목 2건 · 반려 1');
    const mod = await pageAs(browser, baseURL, 'tmod');
    const p2 = await openDoc(mod, P1.id, T.p1);
    await expect(p2.locator('.sumline')).toContainText('DA 승인 대기');
    await expect(p2.locator('.sumline')).not.toContainText('내 차례');
    // 검사 부분은 마지막에(다른 표시 판정이 먼저 끝나게): 막는 문제 없는 신청 → 검사 통과
    await expect(sum, 'P1 검사 통과(막는 문제 없는 신청)').toContainText('검사 통과');
    await expect(p4.locator('.sumline'), 'P4 검사 통과').toContainText('검사 통과');
    await closePages(da, mod, own);
  });

  test('[BH-approvals-050] 결재선 — 신청 → DA 승인 → 최종 승인 3단계, 처리 ‘이름 · 일시’, 반려 ‘반려 · 이름 · 일시’, 지금 단계 내 차례 / (역할) 처리 대기, 회수 · 종료 뒤 ‘진행 안 함’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmod');
    let p = await openDoc(page, B0.id, T.b0);
    await expect(p.locator('ol.approval-line > li')).toHaveCount(3);
    await expect(step(p, /^신청$/)).toContainText(`시험 모델러(외주) · ${ymd()}`);
    await expect(step(p, /^DA 승인/)).toContainText(`시험 DA · ${ymd()}`);
    await expect(step(p, /^최종 승인/)).toContainText(`시험 기관 담당자 · ${ymd()}`);
    await expect(step(p, /^DA 승인/)).toContainText('완료');
    p = await openDoc(page, Pw.id, T.pw);
    await expect(step(p, /^신청$/), '회수면 신청 칸에 회수 일시').toContainText(new RegExp(`회수 ${ymd()}`));
    await expect(step(p, /^DA 승인/)).toContainText('진행 안 함 · 회수');
    await expect(step(p, /^최종 승인/)).toContainText('진행 안 함 · 회수');
    p = await openDoc(page, Pr.id, T.pr);
    await expect(step(p, /^DA 승인/)).toContainText(`반려 · 시험 DA · ${ymd()}`);
    await expect(step(p, /^최종 승인/)).toContainText('진행 안 함 · 반려로 종료');
    p = await openDoc(page, P1.id, T.p1);
    await expect(step(p, /^DA 승인/), 'tmod — 차례 아님').toContainText('DA 처리 대기');
    await expect(step(p, /^DA 승인/)).toContainText('진행 중');
    await expect(step(p, /^최종 승인/)).toContainText('대기');
    const da = await pageAs(browser, baseURL, 'tda');
    const q = await openDoc(da, P1.id, T.p1);
    await expect(step(q, /^DA 승인/), 'tda — 내 차례').toContainText('내 차례');
    await closePages(page, da);
  });

  test('[BH-approvals-051][BH-approvals-052] 자기 승인한 단계 옆 ‘자기 승인’ 배지 · 결재선 각주 ‘결재선은 신청 당시 설정 기준 — 기관 설정: 사전 신청 최종 승인 사용’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tmulti');
    const p = await openDoc(page, P5.id, T.p5);
    await expect(step(p, /^DA 승인/).locator('.badge'), 'DA 단계 자기 승인 배지').toHaveText(/자기 승인/);
    await expect(step(p, /^최종 승인/).getByText('자기 승인'), '최종 단계는 배지 없음').toHaveCount(0);
    await expect(p).toContainText('결재선은 신청 당시 설정 기준 — 기관 설정: 사전 신청 최종 승인 사용');
    const q = await openDoc(page, B0.id, T.b0);
    await expect(q).toContainText('결재선은 신청 당시 설정 기준 — 기관 설정: 사전 신청 최종 승인 사용');
    await expect(step(q, /^최종 승인/)).toBeVisible();
    await closePages(page);
  });

  test('[BH-approvals-053] 본문 — 신청 사유 · 탭 항목 N · 검사 결과 · 영향(항목 있는 사전 문서) · 처리 이력 N(제출 사본 항목은 모델 문서만)', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    await expect(p.getByText('신청 사유', { exact: true })).toBeVisible();
    await expect(p).toContainText('G6B10 항목 검토 사유');
    const tabs = p.getByRole('tablist', { name: '문서 내용' }).getByRole('tab');
    await expect(tabs.nth(0)).toHaveText(/^항목\s*3$/);
    await expect(p.getByRole('tab', { name: '검사 결과' })).toBeVisible();
    await expect(p.getByRole('tab', { name: /^처리 이력\s*1$/ })).toBeVisible();
    await expect(p.getByRole('tab', { name: '제출 사본 항목' }), '사전 문서는 제출 사본 항목 탭 없음').toHaveCount(0);
    await expect(p.getByRole('tab', { name: '영향' }), '영향 탭(항목이 있는 사전 문서)').toBeVisible();
    await closePages(page);
  });

  test('[BH-approvals-054] 항목이 있는 사전 문서를 열면 패널이 넓어지고 목록의 유형 · 신청일 열이 숨는다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all');
    await expect(page.getByRole('columnheader', { name: '유형' }), '패널 닫힘 — 유형 열 보임').toBeVisible();
    await expect(page.getByRole('columnheader', { name: '신청일' })).toBeVisible();
    const narrow = await page.locator('#pn-doc').evaluate((e) => e.getBoundingClientRect().width);
    const p = await openDoc(page, P1.id, T.p1);
    expect(await p.evaluate((e) => e.getBoundingClientRect().width), '넓은 패널(목업 680px)').toBeGreaterThanOrEqual(680);
    expect(narrow).toBeLessThan(680);
    await expect(page.getByRole('columnheader', { name: '유형' }), '유형 열 숨김').toBeHidden();
    await expect(page.getByRole('columnheader', { name: '신청일' }), '신청일 열 숨김').toBeHidden();
    await expect(page.getByRole('columnheader', { name: '신청번호' })).toBeVisible();
    await closePages(page);
  });

  test('[BH-approvals-056] 사전 항목 카드 — 번호 · ‘종류 작업’ 배지 · 이름 · 기존 ID · 의존 안내 / 변경 필드 ‘전 → 후’((빈 값)) 또는 약어 · 도메인 · 영문명', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const w = card(p, wA.name);
    await expect(w).toContainText('1');
    await expect(w.locator('.badge').first()).toHaveText('단어 추가');
    await expect(w, '약어 · 영문명').toContainText(wA.abbr);
    await expect(w).toContainText('G6b Word');
    const t = card(p, `${wA.name}여부`);
    await expect(t.locator('.badge').first()).toHaveText('용어 추가');
    await expect(t).toContainText(`함께 신청한 단어 ${wA.name}에 의존`);
    await expect(t, '도메인').toContainText('여부C1');
    const c = card(p, base.name);
    await expect(c.locator('.badge').first()).toHaveText('단어 변경');
    await expect(c, '기존 ID').toContainText(base.id);
    await expect(c, '변경 필드 (빈 값) → 후').toContainText(new RegExp(`\\(빈 값\\)\\s*→\\s*${NEW_DESC}`));
    await closePages(page);
  });

  test('[BH-approvals-032] 최종 승인 단계 문서 — 신청자와 1단계(DA) 승인자에게는 최종 승인 차례가 오지 않는다(appr.final 가진 기관 담당자만)', async ({ browser, baseURL }) => {
    // ① appr.final을 가진 신청자: tadm이 사용자 API로 town(기관 담당자)에게 모델러 역할을 더한다(신청 권한 — 낮은 역할이라 확인 없이 바로 적용).
    //    같은 문서에서 신청자 town은 최종 차례 · 승인이 없고, 독립 승인자 town2는 차례가 있다. 끝나면 역할을 되돌린다.
    //    (DA 승인자에게 appr.final을 주는 쪽 — town2에 DA 더하기 · tda에 기관 담당자 더하기 — 는 409 needs_owner_confirm(높은 역할 확인 대기, Q-6)이라 화면 · API로 준비할 수 없다)
    const adm = await apiAs(baseURL!, 'tadm');
    const patch = async (roles: string[]) => adm.patch('/api/v1/users/town', { headers: { 'Idempotency-Key': randomUUID() }, data: { roles } });
    const r0 = await patch(['owner', 'modeler']);
    expect(r0.status(), `town 모델러 역할 더하기 — ${await r0.text()}`).toBe(200);
    try {
      const own = await apiAs(baseURL!, 'town');
      const R = await mkDoc(own, 'G6B10 기관 담당자 신청', [word('a', uw())]);
      const atFinal = await act(tda, R.id, 'approve', {});
      expect(atFinal.step, '최종 단계').toBe('final');
      expect(ids(await box(own, 'queue')), '신청자(appr.final 있음) town — 최종 차례 없음').not.toContain(R.id);
      expect((await getDoc(own, R.id)).myTurn).toBe(false);
      const deny = await own.post(`/api/v1/approvals/${R.id}/approve`, { headers: { 'If-Match': String(atFinal.rev) }, data: {} });
      expect(deny.status(), `신청자 최종 승인 거부 — ${await deny.text()}`).toBe(403);
      expect((await getDoc(tda, R.id)).step, '거부 뒤 그대로 최종 단계').toBe('final');
      const t2 = await apiAs(baseURL!, 'town2');
      expect(ids(await box(t2, 'queue')), '독립 승인자 town2 — 차례 있음').toContain(R.id);
      expect((await getDoc(t2, R.id)).myTurn).toBe(true);
      await t2.dispose();
      await own.dispose();
      const ownPage = await pageAs(browser, baseURL, 'town');
      const op = await openDoc(ownPage, R.id, 'G6B10 기관 담당자 신청');
      await expect(op.locator('#btn-apr'), '신청자 town 화면 — 승인 버튼 없음').toHaveCount(0);
      await expect(op.locator('.sumline')).toContainText('최종 승인 대기');
      await closePages(ownPage);
    } finally {
      const r1 = await patch(['owner']);
      expect(r1.status(), 'town 역할 되돌림').toBe(200);
      await adm.dispose();
    }
    // ② 1단계 승인자 tda · 신청자 tmod(appr.final 없음)에게도 P4 최종 차례 없음, 기관 담당자 town · town2에게만
    await town.dispose(); // 역할 변경으로 끝났을 수 있는 세션 — 새로 로그인
    town = await apiAs(baseURL!, 'town');
    expect(ids(await box(town, 'queue'))).toContain(P4.id);
    const town2 = await apiAs(baseURL!, 'town2');
    expect(ids(await box(town2, 'queue'))).toContain(P4.id);
    await town2.dispose();
    expect(ids(await box(tda, 'queue')), '1단계 승인자 tda').not.toContain(P4.id);
    expect(ids(await box(tmod, 'queue')), '신청자 tmod').not.toContain(P4.id);
    expect((await getDoc(tda, P4.id)).myTurn).toBe(false);
    const da = await pageAs(browser, baseURL, 'tda');
    const q = await openDoc(da, P4.id, T.p4);
    await expect(step(q, /^최종 승인/)).toContainText('기관 담당자 처리 대기');
    await expect(q.locator('#btn-apr'), 'tda — 최종 승인 버튼 없음').toHaveCount(0);
    await closePages(da);
  });

  test('[BH-approvals-057] 이전 결재에서 반려된 항목 — 빨간 바탕 · 취소선 · 반려 태그 + 사유 + ‘반려자 · 단계’, 결재자 아니면 안내', async ({ browser, baseURL }) => {
    const own = await pageAs(browser, baseURL, 'town');
    const p = await openDoc(own, P4.id, T.p4);
    const y = card(p, wY.name);
    await expect(y.locator('.badge', { hasText: /^반려$/ })).toBeVisible();
    await expect(y).toContainText('G6B10 중복 의심');
    expect(await y.getByText(wY.name, { exact: true }).evaluate((e) => getComputedStyle(e).textDecorationLine), '이름 취소선').toContain('line-through');
    expect(await y.evaluate((e) => getComputedStyle(e).backgroundColor), '빨간 바탕 = 목업 --ds-red-100(#fff0f0)').toBe(RED_100);
    const da = await pageAs(browser, baseURL, 'tda');
    const q = await openDoc(da, P4.id, T.p4);
    await expect(q, '결재자 아님 — 안내').toContainText('항목 1건은 결재 중 반려돼 반영하지 않습니다(신청자 바구니로 돌아감).');
    await expect(y, '반려자 · 단계(목업 447 rejBy · rejStep)').toContainText('시험 DA · DA');
    await closePages(own, da);
  });

  test('[BH-approvals-058][BH-approvals-059][BH-approvals-060] 항목 거르기 — 칩 건수 · 고른 칩만, 이름 · 약어 찾기(포커스 유지 · Esc), 개수 줄 · 조건 칩 · 빈 결과 모두 지우기', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const chips = p.getByRole('group', { name: '항목 거르기' });
    const cards = p.getByRole('list', { name: '신청 항목' }).getByRole('listitem');
    const meta = p.locator('#itf-m');
    await expect(meta).toHaveText(/^\s*항목 3건 · 신청 순\s*$/);
    for (const [l, n] of [['전체', 3], ['추가', 2], ['변경', 1], ['사용 중지/삭제', 0], ['반려 표시', 0]] as const) await expect(chips.getByRole('button', { name: new RegExp(`^${l}\\s*${n}$`) }), `칩 ${l} ${n}`).toBeVisible();
    await expect(chips.getByRole('button', { name: /^검사 실패\s*\d+$/ })).toBeVisible();
    await chips.getByRole('button', { name: /^변경/ }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText(base.name);
    await expect(meta).toContainText('3건 중 1건 · 신청 순');
    await expect(meta.getByRole('button', { name: /변경/ }), '조건 칩').toBeVisible();
    await meta.getByRole('button', { name: /변경/ }).click();
    await expect(cards).toHaveCount(3);
    // 059 찾기 — 약어 소문자
    const q = p.locator('#itf-q');
    await q.click();
    await page.keyboard.type(wA.abbr.toLowerCase());
    await expect(cards, '약어로 거름(단어 + 그 단어 약어를 쓰는 용어)').toHaveCount(2);
    await expect(q, '입력해도 포커스 유지').toBeFocused();
    await expect(meta).toContainText(`3건 중 2건 · 신청 순`);
    await expect(meta.getByRole('button', { name: /검색/ })).toContainText(`검색: ${wA.abbr.toLowerCase()}`);
    await q.fill(base.name);
    await expect(cards, '이름으로').toHaveCount(1);
    await q.press('Escape');
    await expect(q).toHaveValue('');
    await expect(cards).toHaveCount(3);
    // 060 빈 결과
    await q.fill('없는항목ZZ');
    await expect(p).toContainText('필터에 맞는 항목이 없습니다');
    await p.getByRole('button', { name: '모두 지우기' }).click();
    await expect(cards).toHaveCount(3);
    await expect(meta).toHaveText(/^\s*항목 3건 · 신청 순\s*$/);
    await closePages(page);
  });

  test('[BH-approvals-058] 항목 칩은 항목만 거른다 — ‘변경’ 칩 적용 전후 영향 탭 행(이름)이 같다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const impactRows = async () => {
      await expect(p.getByRole('tab', { name: '영향' }), '영향 탭(053과 같은 원인이면 여기서 실패)').toBeVisible();
      await p.getByRole('tab', { name: '영향' }).click();
      const pane = p.getByRole('tabpanel');
      await expect(pane).toBeVisible();
      return pane.locator('tr, [role=listitem]').allInnerTexts();
    };
    const before = await impactRows();
    await p.getByRole('tab', { name: /^항목/ }).click();
    await p.getByRole('group', { name: '항목 거르기' }).getByRole('button', { name: /^변경/ }).click();
    await expect(p.getByRole('list', { name: '신청 항목' }).getByRole('listitem')).toHaveCount(1);
    expect(await impactRows(), '영향 탭 행은 거르지 않음').toEqual(before);
    await closePages(page);
  });

  test('[BH-approvals-061] 다른 문서를 열면 항목 거르기 · 검색이 전체로 초기화', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all');
    await row(page, P1.id).click();
    const p = pn(page);
    await expect(p.getByRole('heading', { level: 2 })).toHaveText(T.p1);
    await p.getByRole('group', { name: '항목 거르기' }).getByRole('button', { name: /^추가/ }).click();
    await p.locator('#itf-q').fill(wA.name);
    await row(page, P2.id).click();
    await expect(p.getByRole('heading', { level: 2 })).toHaveText(T.p2);
    await expect(p.getByRole('group', { name: '항목 거르기' }).getByRole('button', { name: /^전체/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#itf-q')).toHaveValue('');
    await expect(p.getByRole('list', { name: '신청 항목' }).getByRole('listitem')).toHaveCount(2);
    await closePages(page);
  });

  test('[BH-approvals-062][BH-approvals-063][BH-approvals-064] 항목 반려 — 내 차례면 안내 + ‘이 항목 반려’(아니면 숨김), 사유 칸(80자 · 포커스), 빈 사유는 오류',async ({ browser, baseURL }) => {
    const mod = await pageAs(browser, baseURL, 'tmod');
    const m = await openDoc(mod, P1.id, T.p1);
    await expect(m.getByRole('button', { name: /항목 반려$/ }), '차례 아님 — 버튼 숨김').toHaveCount(0);
    await expect(m).not.toContainText('일부 항목만 문제가 있으면');
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    await expect(p).toContainText('일부 항목만 문제가 있으면 항목마다 [이 항목 반려]로 빼고 나머지를 승인할 수 있습니다. 반려한 항목은 반영하지 않고 신청자 바구니로 돌려보냅니다.');
    await expect(p.getByRole('button', { name: /항목 반려$/ }), '항목마다 버튼').toHaveCount(3);
    const c = card(p, base.name);
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    const why = c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)');
    await expect(why).toBeFocused();
    await expect(why).toHaveAttribute('maxlength', '80');
    await expect(c.getByRole('button', { name: '반려', exact: true })).toBeVisible();
    await expect(c.getByRole('button', { name: '취소', exact: true })).toBeVisible();
    // 064 빈 사유
    await why.press('Enter');
    await expect(lastToast(page)).toContainText('반려 사유를 입력해야 합니다');
    await expect(why).toBeFocused();
    await c.getByRole('button', { name: '반려', exact: true }).click();
    await expect(why, '반려 버튼도 같은 오류 · 포커스').toBeFocused();
    await expect(c.getByText('반려 표시')).toHaveCount(0);
    await closePages(mod, page);
  });

  test('[BH-approvals-066] 사유 칸에서 취소 · Esc — 사유 칸이 닫히고 ‘이 항목 반려’ 버튼에 포커스', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const c = card(p, base.name);
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    const why = c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)');
    await expect(why).toBeFocused();
    await why.press('Escape');
    await expect(why).toHaveCount(0);
    await expect(c.getByRole('button', { name: /항목 반려$/ }), 'Esc → 이 항목 반려에 포커스').toBeFocused();
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    await c.getByRole('button', { name: '취소', exact: true }).click();
    await expect(c.getByRole('button', { name: /항목 반려$/ }), '취소 → 이 항목 반려에 포커스').toBeFocused();
    await closePages(page);
  });

  test('[BH-approvals-065][BH-approvals-067] 사유를 넣고 반려 — 빨간 바탕 · 취소선 · 반려 표시 + 사유 · 반려 취소, 바닥 ‘문서 전체 반려’ · ‘N건 승인 · n건 반려’, 새로고침 뒤에도 남음 / 반려 취소', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const c = card(p, base.name);
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    await c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').fill('G6B10 설명 근거 부족');
    await c.getByRole('button', { name: '반려', exact: true }).click();
    await expect(c.locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    await expect(c).toContainText('G6B10 설명 근거 부족');
    expect(await c.getByText(base.name, { exact: true }).evaluate((e) => getComputedStyle(e).textDecorationLine)).toContain('line-through');
    expect(await c.evaluate((e) => getComputedStyle(e).backgroundColor), '임시 반려 표시 바탕 = 목업 --ds-red-100(#fff0f0)').toBe(RED_100);
    await expect(c.getByRole('button', { name: /반려 취소$/ })).toBeVisible();
    const foot = p.locator('.rp-foot');
    await expect(foot.getByRole('button', { name: '문서 전체 반려' })).toBeVisible();
    await expect(foot.getByRole('button', { name: '2건 승인 · 1건 반려' })).toBeVisible();
    // 새로고침 뒤에도 표시가 남는다(같은 탭 — 남은 표시 띠로 되살림, 072)
    await page.reload();
    await expect(pn(page).getByRole('heading', { level: 2 })).toHaveText(T.p1);
    await expect(pn(page), '새로고침 뒤 남은 표시').toContainText(`반려 표시 1건`);
    await pn(page).getByRole('button', { name: '이어서' }).click();
    const c2 = card(pn(page), base.name);
    await expect(c2.locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    // 067 반려 취소
    await c2.getByRole('button', { name: /반려 취소$/ }).click();
    await expect(c2.locator('.badge', { hasText: '반려 표시' })).toHaveCount(0);
    await expect(c2.getByRole('button', { name: /항목 반려$/ }), '반려 취소 → 이 항목 반려에 포커스').toBeFocused();
    await expect(pn(page).locator('.rp-foot').getByRole('button', { name: '승인', exact: true })).toBeVisible();
    await closePages(page);
  });

  test('[BH-approvals-067] 반려 취소는 그 항목의 ‘그대로 둠’ 선택도 지운다 — 그대로 둠 → 반려 취소 → 다시 표시하면 의존 경고 · 미처리 수가 돌아온다', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P1.id, T.p1);
    const w = card(p, wA.name);
    const mark = async () => {
      await w.getByRole('button', { name: /항목 반려$/ }).click();
      await w.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').fill('G6B10 그대로 둠 시험');
      await w.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').press('Enter');
      await expect(w.locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    };
    await mark();
    await expect(p.locator('.rp-foot')).toContainText('의존 미처리 1');
    await w.getByRole('status').getByRole('button', { name: '그대로 둠' }).click();
    await expect(w.getByRole('status'), '그대로 둠 → 경고 없음').toHaveCount(0);
    await expect(p.locator('.rp-foot')).not.toContainText('의존 미처리');
    await w.getByRole('button', { name: /반려 취소$/ }).click();
    await expect(w.locator('.badge', { hasText: '반려 표시' })).toHaveCount(0);
    await expect(w.getByRole('button', { name: /항목 반려$/ }), '반려 취소 → 이 항목 반려에 포커스').toBeFocused();
    await mark();
    const warn = w.getByRole('status');
    await expect(warn, '다시 표시 — 의존 경고가 돌아옴(그대로 둠 지워짐)').toContainText(`이 단어에 기대는 1건(${wA.name}여부)`);
    await expect(warn.getByRole('button', { name: '함께 반려 1건' })).toBeVisible();
    await expect(p.locator('.rp-foot'), '미처리 수 돌아옴').toContainText('의존 미처리 1');
    await closePages(page);
  });

  test('[BH-approvals-068][BH-approvals-069][BH-approvals-070] 의존 항목 — 단어를 반려 표시하면 기대는 용어 경고 띠 + 함께 반려 n건 · 그대로 둠, 바닥 의존 미처리 n', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    let p = await openDoc(page, P1.id, T.p1);
    const markWord = async (pp: Locator) => {
      const w = card(pp, wA.name);
      await w.getByRole('button', { name: /항목 반려$/ }).click();
      await w.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').fill('G6B10 단어 보류');
      await w.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').press('Enter');
      return w;
    };
    let w = await markWord(p);
    const warn = w.getByRole('status');
    await expect(warn).toContainText(`이 단어에 기대는 1건(${wA.name}여부) — 함께 반려하지 않으면 승인 재검사에서 걸립니다`);
    await expect(warn.getByRole('button', { name: '함께 반려 1건' })).toBeVisible();
    await expect(warn.getByRole('button', { name: '그대로 둠' })).toBeVisible();
    await expect(p.locator('.rp-foot')).toContainText('의존 미처리 1');
    // 069 함께 반려
    await warn.getByRole('button', { name: '함께 반려 1건' }).click();
    const t = card(p, `${wA.name}여부`);
    await expect(t.locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    await expect(t).toContainText(`‘${wA.name}’ 반려에 따름 — G6B10 단어 보류`);
    await expect(lastToast(page)).toContainText(`‘${wA.name}’에 기대는 1건(${wA.name}여부)을 함께 반려 표시했습니다`);
    await expect(p.locator('.rp-foot')).not.toContainText('의존 미처리');
    // 070 그대로 둠 — 새 페이지(표시 없는 상태)
    const page2 = await pageAs(browser, baseURL, 'tda');
    p = await openDoc(page2, P1.id, T.p1);
    w = await markWord(p);
    await expect(p.locator('.rp-foot')).toContainText('의존 미처리 1');
    await w.getByRole('status').getByRole('button', { name: '그대로 둠' }).click();
    await expect(w.getByRole('status'), '경고 띠 사라짐').toHaveCount(0);
    await expect(p.locator('.rp-foot'), '미처리 수에서 빠짐').not.toContainText('의존 미처리');
    await expect(card(p, `${wA.name}여부`).locator('.badge', { hasText: '반려 표시' }), '그대로 둔 용어는 표시 없음').toHaveCount(0);
    await closePages(page, page2);
  });

  test('[BH-approvals-071] 결재 권한이 없어진 뒤(다른 사람이 그 단계를 처리) 들어온 항목 반려 조작 — ‘지금 역할로는 이 문서의 항목을 반려할 수 없습니다’, 아무것도 바뀌지 않음', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, P3.id, T.p3);
    const c = p.getByRole('list', { name: '신청 항목' }).getByRole('listitem').first();
    await c.getByRole('button', { name: /항목 반려$/ }).click();
    const why = c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)');
    await why.fill('G6B10 늦게 들어온 반려');
    // 다른 탭(다른 결재자 tmulti)이 DA 단계를 승인 — tda는 더 이상 이 문서의 항목을 반려할 수 없다
    const after = await act(tmulti, P3.id, 'approve', {});
    expect(after.step).toBe('final');
    await why.press('Enter');
    await expect(lastToast(page)).toContainText('지금 역할로는 이 문서의 항목을 반려할 수 없습니다');
    await expect(pn(page).locator('.badge', { hasText: '반려 표시' }), '아무것도 바뀌지 않음').toHaveCount(0);
    await closePages(page);
  });

  test('[BH-approvals-072][BH-approvals-073] 새로고침 뒤 남은 반려 표시 — 경고 띠 + 이어서(되살림 · 알림) · 지우기(버림 · 알림), 답하지 않고 새로 표시하면 합쳐서 이어감', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    let p = await openDoc(page, P1.id, T.p1);
    const mark = async (pp: Locator, name: string, why: string) => {
      const c = card(pp, name);
      await c.getByRole('button', { name: /항목 반려$/ }).click();
      await c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').fill(why);
      await c.getByPlaceholder('반려 사유 (필수 · Enter 반려 · Esc 취소)').press('Enter');
      await expect(c.locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    };
    await mark(p, base.name, 'G6B10 남김 1');
    await page.reload();
    p = pn(page);
    await expect(p.getByRole('heading', { level: 2 })).toHaveText(T.p1);
    const left = p.getByRole('status').filter({ hasText: '저장되지 않은' });
    await expect(left).toContainText(`이 문서에 저장되지 않은 반려 표시 1건이 남아 있습니다 (${base.name}).`);
    await left.getByRole('button', { name: '이어서' }).click();
    await expect(lastToast(page)).toContainText('반려 표시 1건을 이어서 처리합니다');
    await expect(card(p, base.name).locator('.badge', { hasText: '반려 표시' })).toBeVisible();
    await page.reload();
    p = pn(page);
    await p.getByRole('status').filter({ hasText: '저장되지 않은' }).getByRole('button', { name: '지우기' }).click();
    await expect(lastToast(page)).toContainText('남아 있던 반려 표시를 지웠습니다');
    await expect(p.getByRole('status').filter({ hasText: '저장되지 않은' })).toHaveCount(0);
    await expect(card(p, base.name).locator('.badge', { hasText: '반려 표시' })).toHaveCount(0);
    await page.reload();
    await expect(pn(page).getByRole('heading', { level: 2 })).toHaveText(T.p1);
    await expect(pn(page).getByRole('status').filter({ hasText: '저장되지 않은' }), '지운 뒤에는 띠 없음').toHaveCount(0);
    // 073 — 남은 표시에 답하지 않고 새 항목을 표시하면 합친다
    p = pn(page);
    await mark(p, base.name, 'G6B10 남김 2');
    await page.reload();
    p = pn(page);
    await expect(p.getByRole('status').filter({ hasText: '저장되지 않은' })).toBeVisible();
    const t = `${wA.name}여부`;
    await mark(p, t, 'G6B10 새 표시');
    await expect(card(p, base.name).locator('.badge', { hasText: '반려 표시' }), '남아 있던 표시도 이어감').toBeVisible();
    await expect(p.locator('.rp-foot').getByRole('button', { name: '1건 승인 · 2건 반려' })).toBeVisible();
    await closePages(page);
  });

  test('[BH-approvals-034] 임시 비밀번호 DA(tdatmp) · 사용 중지(tstop) · 기한 만료(texp) 계정에는 결재 차례가 오지 않는다', async ({ browser, baseURL }) => {
    const tmp = await apiAs(baseURL!, 'tdatmp');
    const q = await tmp.get('/api/v1/approvals?box=queue&limit=100');
    expect(q.status(), '임시 비밀번호 — 대기함 거부').toBe(403);
    expect(((await q.json()) as { code: string }).code).toBe('SESSION_PASSWORD_CHANGE_REQUIRED');
    const ap = await tmp.post(`/api/v1/approvals/${P2.id}/approve`, { headers: { 'If-Match': String((await getDoc(tda, P2.id)).rev) }, data: {} });
    expect(ap.status(), '임시 비밀번호 — 승인 거부').toBe(403);
    await tmp.dispose();
    expect((await getDoc(tda, P2.id)).step, '승인되지 않음').toBe('da');
    const page = await pageAs(browser, baseURL, 'tdatmp');
    await page.goto('/approvals');
    await expect(page, '결재함 대신 비밀번호 변경').not.toHaveURL(/\/approvals/);
    await expect(page.locator('#rows tr[data-id]')).toHaveCount(0);
    await closePages(page);
    for (const id of ['tstop', 'texp']) {
      const c = await request.newContext({ baseURL });
      const r = await c.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
      expect(r.status(), `${id} 로그인 거부 — 결재 차례 없음`).not.toBe(200);
      expect((await c.get('/api/v1/approvals?box=queue')).status(), `${id} 대기함 거부`).toBe(401);
      await c.dispose();
    }
  });
});

/* ═════════════ 3. 결재 정책(자기 승인 비허용 · 최종 승인 끔) ═════════════ */
test.describe.serial('결재 정책에 따른 대기함 · 결재선(G6B10-3)', () => {
  test.setTimeout(150_000);
  let adm: Page | undefined;
  let start: Policy | undefined;
  test.afterAll(async () => {
    try {
      await restorePolicy(adm, start, 'G6B10 — 시작 정책으로 되돌림');
    } finally {
      await adm?.context().close();
    }
  });

  test('[BH-approvals-031][BH-approvals-052] 자기 승인 비허용이면 겸임자의 내 신청은 대기함에 없고(다른 DA가 처리), 최종 승인 끔이면 각주 ‘최종 승인 없음, DA 승인으로 완료’', async ({ browser, baseURL }) => {
    adm = await pageAs(browser, baseURL, 'tadm');
    start = await readPolicy(adm);
    expect(await savePolicy(adm, { selfAppr: false, finalDict: false }, 'G6B10 자기 승인 비허용 · 최종 승인 끔 시험')).toBe(200);
    const multi = await apiAs(baseURL!, 'tmulti');
    const tda = await apiAs(baseURL!, 'tda');
    const d = await mkDoc(multi, 'G6B10 비허용 겸임 신청', [word('a', uw())]);
    expect(d.step).toBe('da');
    expect(ids(await box(multi, 'queue')), 'tmulti 대기함에 내 신청 없음').not.toContain(d.id);
    expect(ids(await box(tda, 'queue')), '같은 단계 다른 결재자 tda').toContain(d.id);
    const page = await pageAs(browser, baseURL, 'tmulti');
    await openAppr(page, '?box=queue');
    expect(await rowIds(page), '화면 대기함').not.toContain(d.id);
    const p = await openDoc(page, d.id, 'G6B10 비허용 겸임 신청');
    await expect(p.locator('.sumline')).toContainText('DA 승인 대기');
    await expect(p.locator('#btn-apr'), '자기 승인 버튼 없음').toHaveCount(0);
    // 052 — 최종 승인 끔으로 만든 문서
    await expect(p).toContainText('결재선은 신청 당시 설정 기준 — 최종 승인 없음, DA 승인으로 완료');
    await expect(p.locator('ol.approval-line > li').nth(2)).toContainText('최종 승인 없음');
    await expect(p.locator('ol.approval-line > li').nth(2)).toContainText('DA 승인으로 완료');
    await multi.dispose();
    await tda.dispose();
    await closePages(page);
  });
});

/* ═════════════ 4. 모델 확정 문서(collab — 확정 신청은 신청자 세션 API) ═════════════ */
// 준비(collab · 영역 · 메모 · 확정 신청)는 beforeAll 한 번 — 행마다 따로 판정되게 시험을 나눈다(직렬로 두지 않아 한 행 실패가 다른 행을 건너뛰게 하지 않음)
test.describe('모델 확정 문서 상세(G6B10-4)', () => {
  test.setTimeout(120_000);
  let collab: CollabHandle | null = null;
  let docId = '';
  test.afterAll(async () => {
    await stopCollab(collab);
  });

  test.beforeAll(async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const problem = collabEnvProblem();
    expect(problem, problem ?? '').toBeNull();
    collab = await startFixedCollab();
    const adm = await apiAs(baseURL!, 'tadm');
    if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
      const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '1', schema: 'erp' } });
      expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
    }
    const ar = await okJson<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: 'G6B10 확정 영역' } }), '영역', 201);
    await adm.dispose();
    // tmod — 모델 화면에서 메모 하나(S-06과 같은 방법) → 확정 신청(API)
    const mod = await pageAs(browser, baseURL, 'tmod');
    await mod.goto(`/model?area=${ar.id}`);
    await expect(mod.locator('#ver')).toBeVisible({ timeout: 30_000 });
    await mod.waitForLoadState('networkidle');
    const tool = mod.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="메모"]');
    await expect(tool).toBeVisible({ timeout: 30_000 });
    await tool.click();
    await mod.locator('#cv').click({ position: { x: 200, y: 200 } });
    const ta = mod.locator('.memo textarea').first();
    await ta.fill('G6B10 메모');
    await ta.press('Escape');
    await expect(mod.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    const submit = async (s: number) => {
      const vs = await okJson<{ items: Array<{ ver: number; state: string; rev: number }> }>(await mod.request.get(`/api/v1/areas/${ar.id}/versions`), '버전');
      const v = vs.items.find((x) => x.state === 'edit')!;
      return mod.request.post(`/api/v1/areas/${ar.id}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: s, title: 'G6B10 모델 확정', why: 'G6B10 모델 확정 사유' } });
    };
    let r = await submit(0);
    if (r.status() === 409) {
      const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
      if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await submit(b.detail.frozenSeq);
    }
    expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
    docId = ((await r.json()) as { docId: string }).docId;
    await closePages(mod);
  });

  test('[BH-approvals-047] 진행 중 모델 확정 문서 요약 줄 — 내 차례 · 확인할 변경 N건 · 검사 통과 또는 검사 실패 n건', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, docId, 'G6B10 모델 확정');
    await expect(p.locator('.rp-head')).toContainText('모델 확정');
    // 기대는 준비한 자료에서: 첫 버전(v1 — 직전 확정본 없음) · 메모 하나 · 엔터티 없음 · 연결 신청 없음 · 오늘 신청
    //   → 목업 sumLine 635 ~ 646: 확인할 변경 0건(비교 행 없음) · 배치만 없음 · 확정 차단 · 진행 중 연결 신청 없음 · 검사 통과(실패 0) · 0일째
    const sum = p.locator('.sumline');
    await expect(sum).toContainText('내 차례');
    await expect(sum).toContainText('확인할 변경 0건');
    await expect(sum, '배치 변경 없음').not.toContainText('배치만');
    await expect(sum.getByRole('button', { name: /확정 차단|진행 중 연결 신청/ }), '연결 신청 없음').toHaveCount(0);
    await expect(sum.getByRole('button', { name: /검사 실패/ })).toHaveCount(0);
    await expect(sum).toContainText('0일째');
    await expect(sum).not.toContainText('기한 넘김');
    await expect(sum, '검사 통과(엔터티 없음 — 실패 0)').toContainText('검사 통과');
    await closePages(page);
  });

  test('[BH-approvals-053][BH-approvals-052] 모델 확정 문서 본문 탭(항목 · 제출 사본 항목 · 검사 결과 · 처리 이력, 영향 없음) · 결재선 각주 ‘시스템 설정: 모델 확정 최종 승인 사용’', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, docId, 'G6B10 모델 확정');
    await expect(p.getByText('신청 사유', { exact: true })).toBeVisible();
    await expect(p).toContainText('G6B10 모델 확정 사유');
    await expect(p.getByRole('tab', { name: /^항목/ })).toBeVisible();
    await expect(p.getByRole('tab', { name: '제출 사본 항목' })).toBeVisible();
    await expect(p.getByRole('tab', { name: '검사 결과' })).toBeVisible();
    await expect(p.getByRole('tab', { name: /^처리 이력/ })).toBeVisible();
    await expect(p.getByRole('tab', { name: '영향' }), '모델 문서는 영향 탭 없음').toHaveCount(0);
    // 052 각주
    await expect(p).toContainText('결재선은 신청 당시 설정 기준 — 시스템 설정: 모델 확정 최종 승인 사용');
    await closePages(page);
  });

  test('[BH-approvals-076] 모델 확정 문서 항목 탭 — 준수율(신청 시점) · 미준수 · 예외 · vN-1 대비 변경, 제출 사본 판정 문구 + 제출 사본 보기, 표준 예외 목록(예외 없음)', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    const p = await openDoc(page, docId, 'G6B10 모델 확정');
    // 기대는 제출 자료에서: 신청 때 문서에 고정된 값(준수율 rate · 미준수 bad · 예외 exList · 사본 해시 snapshotHash),
    // 엔터티 없는 메모 하나 → 평가 대상 없음이라 준수율 미산정(null — F-792, 화면 ‘—’) · 미준수 0 · 예외 0, 첫 버전 → ‘첫 판 · 비교할 직전 판 없음’(목업 518 · F-677)
    const da = await apiAs(baseURL!, 'tda');
    const rec = await okJson<{ ver: number; rate: number | null; bad: number | null; exList: unknown[] | null; snapshotHash?: string }>(await da.get(`/api/v1/approvals/${docId}`), '모델 문서');
    await da.dispose();
    expect(rec.ver, '첫 버전').toBe(1);
    expect(rec.rate, '평가 대상 없음 — 신청 시점 준수율 미산정(F-792)').toBeNull();
    expect(rec.bad ?? 0, '엔터티 없음 — 미준수 0').toBe(0);
    expect(rec.exList ?? [], '예외 없음').toEqual([]);
    expect(rec.snapshotHash, '사본 해시').toBeTruthy();
    const pane = p.getByRole('tabpanel');
    await expect(pane.locator('.mline'), '준수율(신청 시점) 칸 — 미산정은 ‘—’').toContainText(/—\s*준수율\(신청 시점\)/);
    await expect(pane).toContainText(/(^|[^0-9])0\s*미준수/);
    await expect(pane).toContainText(/(^|[^0-9])0\s*예외/);
    await expect(pane).toContainText(/승인은 제출 사본\(.+\)으로 판정합니다\./);
    // 숨긴 내용 해시 = 문서 hash(sha256: 붙임 — 목업 551 fmtHash) — DOM에 있되 보이지 않음
    const want = /^sha256:/.test(rec.snapshotHash!) ? rec.snapshotHash! : `sha256:${rec.snapshotHash}`;
    const hashEl = pane.getByText(want, { exact: true });
    await expect(hashEl, '숨긴 내용 해시가 문서 hash와 같음').toHaveCount(1);
    await expect(hashEl, '해시는 숨김').toBeHidden();
    await expect(pane.getByRole('link', { name: '제출 사본 보기' })).toBeVisible();
    await expect(pane).toContainText('표준 예외 목록');
    await expect(pane).toContainText('예외 없음');
    // 비교 칸은 목업 518 — v1 문서는 ‘첫 판 · 비교할 직전 판 없음’(F-677), ‘v0’(없는 판)을 쓰지 않는다
    await expect(pane.locator('.mline')).toContainText(/첫 판\s*비교할 직전 판 없음/);
    await expect(pane, '없는 판 v0 표시 없음').not.toContainText('v0 대비 변경');
    await closePages(page);
  });

  test('[BH-approvals-017] 문서 유형 ‘모델 확정’ 필터 — 모델 확정 문서만 남고 주소에 type=model', async ({ browser, baseURL }) => {
    const page = await pageAs(browser, baseURL, 'tda');
    await openAppr(page, '?box=all');
    await page.locator('#af-btn').click();
    await page.locator('#f-type').selectOption({ label: '모델 확정' });
    await expect.poll(() => qp(page, 'type')).toBe('model');
    await expect.poll(() => rowIds(page)).toContain(docId);
    for (const id of await rowIds(page)) await expect(row(page, id).locator('td').nth(1)).toHaveText('모델 확정');
    await closePages(page);
  });
});
