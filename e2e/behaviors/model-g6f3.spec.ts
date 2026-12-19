// P3 G6 수정 ③(T-P3-G6F3) — 모델 화면 행 중 E2E가 없던 것(G6 1회차 ‘테스트 없음 · 단위 테스트만’):
//   BH-model-048(공식 산출물 확인란) · 053([산출물] 링크 — 제출 사본이면 &snap=) · 085([사전 엑셀 일괄]) · 086([용어 자동분석] 주소)
//   · 491(&then=std) · 538(통합 보기에서 속성 이름 · 물리명만 길게 고치면 다시 펼침).
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html 35 ~ 44(#expmenu) · 70(사전 칸 버튼) · 229(dict-wiz) · 262 ~ 266(ctxQ · wizUrl) · 286 · 635(spreadKey · spreadDirty)
//   · 2785 · 3405 · 3407(then=std · 산출물 링크 snap), docs/impl/trace/behaviors/model.json 행 문장.
// 데이터: tadm이 API로 영역을 만들고, 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기, 확정 · 신청은 결재 API(DB 직접 쓰기 없음). 이름에 ‘G6F3 <RUN>’.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addEntity, addRelation, addView, setAttr, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let sysName = '';
/** W = 작업 중(확정본 없음) · C = v1 확정 · R = v1 확정 신청(검토 중 — 제출 사본 docR) */
let W = { id: '', name: '' }, C = { id: '', name: '' }, R = { id: '', name: '' };
let docR = '';
let mod: Page;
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

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
    adm = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(150_000));

test.beforeAll('준비 — collab · 영역 W(작업 중) · C(v1 확정) · R(v1 신청 중)', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get(`/api/v1/systems/${SYS}`)).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 ${SYS} 만들기 — ${await r.text()}`).toBe(201);
  }
  sysName = ((await (await adm.get(`/api/v1/systems/${SYS}`)).json()) as { name: string }).name;
  mod = await newPage(browser, 'tmod');
  W = await mkArea('작업');
  C = await mkArea('확정');
  R = await mkArea('신청');
  await seedDoc(mod, W.id, (d) => model(d, 'W'));
  await seedDoc(mod, C.id, (d) => model(d, 'C'));
  await seedDoc(mod, R.id, (d) => model(d, 'R'));
  await approveAll(mod.request, await submit(mod.request, C.id, 'G6F3 확정'));
  docR = await submit(mod.request, R.id, 'G6F3 신청 중');
});

/* ───────── 도우미 ───────── */
async function mkArea(name: string): Promise<{ id: string; name: string }> {
  const full = `G6F3 ${name} ${RUN}`;
  const r = await adm!.post(`/api/v1/systems/${SYS}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: full } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return { id: ((await r.json()) as { id: string }).id, name: full };
}
async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
async function editVer(req: APIRequestContext, areaId: string): Promise<{ ver: number; rev: number }> {
  const r = await req.get(`/api/v1/areas/${areaId}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items.find((x) => x.state === 'edit')!;
}
async function seedDoc(p: Page, areaId: string, fn: (d: Y.Doc) => void): Promise<void> {
  const { ver } = await editVer(p.request, areaId);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, fn);
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
    expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    ws.destroy();
  }
}
const A = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name}을 나타낸다`, s: 'ex', exReason: 'G6F3 시험 — 표준 예외', ...o });
const pid = (k: string) => `e-${k}p-${RUN}`;
const cid = (k: string) => `e-${k}c-${RUN}`;
/** 확정 신청할 수 있는 엔터티 둘(막음 0) + 관계 */
function model(d: Y.Doc, k: string): void {
  const p = pid(k), c = cid(k);
  addEntity(d, { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, { pk: true, nn: true })] });
  addEntity(d, { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, { pk: true, nn: true }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, { nn: true })] });
  addView(d, { id: 'all', name: '전체', pos: [{ entity: p, x: 60, y: 60 }, { entity: c, x: 420, y: 60 }] });
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
}
/** 확정 신청(신청자 세션) — 409 frozenSeq면 그 순번으로 다시. docId */
async function submit(req: APIRequestContext, areaId: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = await editVer(req, areaId);
    return req.post(`/api/v1/areas/${areaId}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
/** 결재선 끝까지 승인(준비 — 화면 시험 대상 아님) */
async function approveAll(req: APIRequestContext, docId: string): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const dd = (await (await req.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; step: string };
    if (dd.step === 'done') return;
    const api = await apiAs(BASE, dd.step === 'da' ? 'tda' : dd.step === 'biz' ? 'tbiz' : 'town');
    try {
      const a = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'G6F3 승인' } });
      expect(a.status(), `승인(${dd.step}) — ${await a.text()}`).toBe(200);
    } finally {
      await api.dispose();
    }
  }
  throw new Error('결재가 끝나지 않음');
}
async function openModel(p: Page, q: string): Promise<void> {
  await p.goto(`/model?${q}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
/** 내보내기 메뉴 — ⋯ ‘이미지로 내보내기’(model-erd-export.spec과 같은 경로) */
async function openExport(p: Page): Promise<Locator> {
  await p.getByRole('button', { name: '더 보기' }).first().click();
  await p.getByRole('menu', { name: '더 보기' }).getByRole('menuitem', { name: '이미지로 내보내기' }).click();
  const m = p.locator('#expmenu');
  await expect(m).toBeVisible();
  return m;
}
async function openDict(p: Page): Promise<void> {
  await expect(p.locator('#lt-d')).toBeAttached({ timeout: 30_000 });
  if ((await p.locator('#tr-col').getAttribute('aria-expanded')) === 'false') await p.locator('#tr-exp').click();
  await p.locator('#lt-d').click();
  await expect(p.locator('#dict-q')).toBeVisible();
}
const node = (p: Page, eid: string): Locator => p.locator(`#cv [id="n-${eid}"]`);

/* ═════════ 내보내기 메뉴 ═════════ */
test('[BH-model-048] ‘공식 산출물’ 켜기(확정본 있는 영역) → 표제란 미리보기(‘<시스템> › <영역> · 논리 ERD’ / ‘v1 · 확정 <날짜> · 승인 <이름> · <문서>’) · 범위 ‘전체’, 끄면 미리보기 숨김', async () => {
  await openModel(mod, `area=${C.id}`);
  const m = await openExport(mod);
  const on = m.locator('#ex-scope button.on');
  await expect(on, '처음 범위 = 보이는 영역(전체 아님)').not.toHaveText('전체');
  await expect(m.locator('#ex-title'), '켜기 전에는 미리보기 없음').toHaveCount(0);
  await m.locator('#ex-official').check();
  await expect(m.locator('#ex-title')).toBeVisible();
  await expect(m.locator('#ex-title-1')).toHaveText(`${sysName} › ${C.name} · 논리 ERD`);
  await expect(m.locator('#ex-title-2')).toHaveText(/^v1 · 확정 \d{4}-\d{2}-\d{2} · 승인 \S.* · REQ-\S+$/);
  await expect(on, '범위가 전체로 바뀜').toHaveText(['전체']);
  await m.locator('#ex-official').uncheck();
  await expect(m.locator('#ex-title'), '끄면 미리보기 숨김').toHaveCount(0);
});

test('[BH-model-053] ‘[산출물]’ 링크 → outputs?area=<영역>(제출 사본이면 &snap=<문서>)으로 이동', async () => {
  // 작업본
  await openModel(mod, `area=${W.id}`);
  let m = await openExport(mod);
  let link = m.getByRole('link', { name: '[산출물]' });
  await expect(link).toHaveAttribute('href', `/outputs?area=${W.id}`);
  await link.click();
  await expect(mod).toHaveURL(new RegExp(`/outputs\\?area=${W.id}$`));
  // 제출 사본(?snap=<신청 문서>) — 산출물도 그 사본 기준(목업 3405)
  await openModel(mod, `area=${R.id}&snap=${docR}`);
  m = await openExport(mod);
  link = m.getByRole('link', { name: '[산출물]' });
  await expect(link).toHaveAttribute('href', `/outputs?area=${R.id}&snap=${docR}`);
  await link.click();
  await expect(mod).toHaveURL(new RegExp(`/outputs\\?area=${R.id}&snap=${docR}$`));
});

/* ═════════ 사전 칸(PN-32) ═════════ */
test('[BH-model-085] 사전 칸 [사전 엑셀 일괄] → excel-import로 이동', async () => {
  await openModel(mod, `area=${W.id}`);
  await openDict(mod);
  await mod.getByRole('link', { name: '사전 엑셀 일괄' }).click();
  await expect(mod).toHaveURL(/\/excel-import$/);
});

test('[BH-model-086] 사전 칸 [용어 자동분석] → 선택 없으면 term-wizard?area&from=model, 엔터티 선택 시 &ents=<엔터티>&e=<엔터티>(문맥)', async () => {
  await openModel(mod, `area=${W.id}`);
  await openDict(mod);
  const wiz = mod.locator('#dict-wiz');
  await expect(wiz).toHaveText('용어 자동분석');
  await expect(wiz, '선택 없음').toHaveAttribute('href', `/term-wizard?area=${W.id}&from=model`);
  await wiz.click();
  await expect(mod).toHaveURL(new RegExp(`/term-wizard\\?area=${W.id}&from=model$`));
  // 엔터티 선택 → 주소에 그 엔터티(&ents) + 문맥(&e)
  await openModel(mod, `area=${W.id}`);
  const n = node(mod, pid('W'));
  await expect(n).toBeVisible({ timeout: 20_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await expect(mod.locator('#rp')).toBeVisible();
  await openDict(mod);
  const href = `/term-wizard?area=${W.id}&from=model&ents=${pid('W')}&e=${pid('W')}`;
  await expect(wiz, '엔터티 선택').toHaveAttribute('href', href);
  await wiz.click();
  await expect(mod).toHaveURL(new RegExp(`${href.replace(/[?]/g, '\\?')}$`));
  // 속성을 고른 채(&focus · &attr=1 = 첫 속성) → 문맥에 &a(그 속성 — 목업 ctxQ 262, F-1265 04)
  await openModel(mod, `area=${W.id}&focus=${pid('W')}&attr=1`);
  await expect(mod.locator('#rp')).toBeVisible({ timeout: 20_000 });
  await openDict(mod);
  const hrefA = `${href}&a=a-Wp1`;
  await expect(wiz, '속성 선택 — 문맥 &a').toHaveAttribute('href', hrefA);
  await wiz.click();
  await expect(mod).toHaveURL(new RegExp(`${hrefA.replace(/[?]/g, '\\?')}$`));
});

/* ═════════ 주소 ═════════ */
test('[BH-model-491] 주소에 &then=std — (넘겨받은 결과 없이) 도착하면 저장 확인 뒤 곧바로 표준 맞추기(f=todo)로 · 제출 사본이면 넘어가지 않음', async () => {
  await mod.goto(`/model?area=${W.id}&then=std`);
  await expect(mod).toHaveURL(new RegExp(`/standardize\\?area=${W.id}&f=todo`), { timeout: 30_000 });
  // 뒤로 가도 다시 넘어가지 않게 주소를 바꿔 넣었다(then=std 주소가 기록에 남지 않음)
  expect(await mod.evaluate(() => history.length > 0 && !location.search.includes('then=std'))).toBe(true);
  // 사본(?snap=)이면 넘어가지 않고 모델 화면에 남는다(목업 3407 !SNAP)
  await openModel(mod, `area=${R.id}&snap=${docR}&then=std`);
  await mod.waitForTimeout(3_000);
  await expect(mod, '사본은 모델 화면에 남음').toHaveURL(/\/model\?/);
  await expect(mod.locator('#ver')).toBeVisible();
  // G6F3-01: ?snap= 없이 검토 중 버전(처음부터 조회 전용 세션 — 잠김 아님)을 열어도 넘어가지 않는다 — 491은 편집 가능한 작업본에만
  await openModel(mod, `area=${R.id}&then=std`);
  await expect(mod.locator('#ver'), '검토 중 버전 배지').toContainText('검토 중', { timeout: 30_000 });
  await mod.waitForTimeout(3_000);
  await expect(mod, '검토 중 버전은 모델 화면에 남음').toHaveURL(new RegExp(`/model\\?area=${R.id}&then=std`));
});

/* ═════════ 통합 보기 배율 ═════════ */
test('[BH-model-538] 통합 보기에서 속성 이름 · 물리명만 길게 고침(엔터티 수 · 속성 수 · 엔터티 이름 그대로) → 다시 재어 펼침(배율 갱신) — 노드가 겹치지 않음', async ({ browser }) => {
  const S = await mkArea('배율');
  await seedDoc(mod, S.id, (d) => model(d, 'S'));
  const p = await newPage(browser, 'tmod');
  await openModel(p, `area=${S.id}`);
  await expect(node(p, pid('S'))).toBeVisible({ timeout: 20_000 });
  await p.getByRole('button', { name: '통합', exact: true }).click();
  await expect(p.getByRole('button', { name: '통합', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const box = async (id: string) => (await node(p, id).boundingBox())!;
  const gap = async () => {
    const a = await box(pid('S')), b = await box(cid('S'));
    return b.x - (a.x + a.width);
  };
  /** 두 엔터티 왼쪽 끝 사이 화면 거리 = 논리 거리 × 가로 배율 × 확대 — 배율이 갱신되면 바뀐다 */
  const dist = async () => (await box(cid('S'))).x - (await box(pid('S'))).x;
  /** 화면 확대(뷰포트 배율) — 화면 거리를 이것으로 나누면 확대 · 맞춤과 상관없는 논리 배치 거리(F-1265 05: 거리 변화가 확대 때문이 아니라 다시 잰 배율 때문인지) */
  const zoom = () => p.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  const flowDist = async () => (await dist()) / (await zoom());
  await expect.poll(gap, { message: '처음 통합 — 두 노드가 겹치지 않음' }).toBeGreaterThan(0);
  const w0 = (await box(pid('S'))).width;
  const d0 = await dist();
  const f0 = await flowDist();
  // 같은 사용자의 다른 탭(공동 편집)에서 부모 속성의 이름 · 물리명만 길게 — 엔터티 수 · 속성 수 · 엔터티 이름은 그대로
  const LONG = 'S부모번호아주아주길게고친속성이름으로노드폭을넓힘';
  await seedDoc(p, S.id, (d) => void setAttr(d, pid('S'), 'a-Sp1', { name: LONG, phys: 'S_PRNT_NO_VERY_VERY_LONG_PHYSICAL_NAME_WIDENS' }));
  await expect(node(p, pid('S'))).toContainText(LONG, { timeout: 20_000 });
  await expect.poll(async () => (await box(pid('S'))).width, { message: '부모 노드 폭이 넓어짐' }).toBeGreaterThan(w0 + 40);
  // 다시 재어 펼침 — 바뀐 노드 폭으로 배율을 다시 재 엔터티 사이 거리가 달라진다(재지 않으면 그대로 — G6 1회차 전 제품)
  await expect.poll(async () => Math.abs((await dist()) - d0), { message: '배율 갱신 — 엔터티 사이 거리가 다시 잰 배율로 바뀜', timeout: 10_000 }).toBeGreaterThan(2);
  // 확대를 걷어낸 논리 거리도 바뀐다 — 배치 배율을 다시 잼(확대 · 맞춤만 바뀐 것이 아님)
  await expect.poll(async () => Math.abs((await flowDist()) - f0), { message: '다시 잰 배율 — 확대와 상관없는 엔터티 사이 논리 거리가 바뀜', timeout: 10_000 }).toBeGreaterThan(2);
  await expect.poll(gap, { message: '다시 펼친 뒤 겹치지 않음', timeout: 10_000 }).toBeGreaterThan(0);
});
