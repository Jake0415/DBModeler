// P2 끝 관문 보강(T-P2-G6B07 · D-069) — 모델 화면(model) 동작 E2E 앞 묶음: 빈 모델 · 진입 · 작성 상태(FB-3) · 모델 검증 패널 · 엔터티/속성 표시.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json BH-model-451 ~ 537 중 지시서 행 문장 +
//   docs/ux/mockups/model.html 44(#work-done) · 327 ~ 344(작업 완료 표시 · 풀기) · 477 ~ 495(머리 ‘신청 전 풀 것’ · [확정 신청] 이유) ·
//   1255 ~ 1300(drawCheck — 묶음 · 코드 이름 · [입력] · [예외…] · [관계 열기]) · assets/app.js 2021 ~ 2060(MODEL_CHECK_CODES · modelCheck).
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기 또는 화면으로 넣는다(DB 직접 쓰기 없음).
//   describe마다 고유 이름의 영역을 따로 만든다.
// collab: 이 파일이 고정 포트로 collab을 띄운다(e2e/scenarios/support.ts startFixedCollab — playwright.config가 채운 COLLAB_* 변수).
// 구현이 기대와 다르면 시험은 실패로 둔다(skip · fixme · 기대 완화 없음).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute } from '@playwright/test';
import type * as Y from 'yjs';
import { addAttr, addEntity, addRelation, addView, attrsOf, liveItems, transactAtomic, viewsMap, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import type { ChildProcess } from 'node:child_process';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

/** 감사 조회(확인용 GET) — 감사 열람 권한이 있는 tadm 세션으로(모델러는 403). 첫 인자는 호출 자리 표시용 */
async function auditRows(_who: Page, q: string): Promise<Array<{ act: string }>> {
  const r = await adm!.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=100`);
  expect(r.status(), '감사 조회(tadm)').toBe(200);
  return ((await r.json()) as { items: Array<{ act: string }> }).items;
}

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
// 표준 판정(std-align) 투영을 짓는 worker — 없으면 모델 검증 ‘표준’ 묶음이 늘 ‘판정 준비 중’(453 · Playwright webServer에는 worker가 없다)
let worker: ChildProcess | null = null;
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

// afterAll은 등록 순서대로 — collab 종료 · 컨텍스트 닫기를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록한다
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  // worker · collab 종료는 컨텍스트 · API 정리 실패와 무관하게 finally로(TPG6F36-05 — 관문에 남는 프로세스 없게)
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
  } finally {
    adm = null;
    try {
      stopImportWorker(worker);
    } finally {
      worker = null;
      const h = collab;
      collab = null;
      await stopCollab(h);
    }
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(120_000));

test.beforeAll('준비 — collab · tadm API · 시스템 ERP', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get(`/api/v1/systems/${SYS}`)).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 만들기 — ${await r.text()}`).toBe(201);
  }
});

/* ───────── 도우미 ───────── */
async function mkArea(name: string, owner?: string): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${SYS}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `${name} ${RUN}`, ...(owner ? { owner } : {}) } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface Ver { ver: number; state: string; rev: number }
async function versions(p: Page, area: string): Promise<Ver[]> {
  const r = await p.request.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
async function editVer(p: Page, area: string): Promise<number> {
  const v = (await versions(p, area)).find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  return v!.ver;
}
async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
/** 공동 편집 쓰기(그 세션 WS) — 서버 저장 ACK까지 */
/** 작업 버전의 작성 상태를 ‘작업 완료’로(PUT …/work — 이미 작업 완료면 그대로). 시험 준비 단계 — 화면 시험 대상이 아니다 */
async function markWorkDone(p: Page, area: string): Promise<void> {
  const vs = (await (await p.request.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string; work?: { ver: number; rev: number; st: string } | null }> };
  const v = vs.items.find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  const w = v!.work && v!.work.ver === v!.ver ? v!.work : null;
  if (w?.st === 'done') return;
  const r = await p.request.put(`/api/v1/areas/${area}/versions/${v!.ver}/work`, { headers: { 'idempotency-key': randomUUID() }, data: { st: 'done', expectRev: w?.rev ?? 0 } });
  expect(r.status(), `작업 완료 표시(준비) — ${await r.text()}`).toBe(200);
}
async function seedDoc(p: Page, area: string, fn: (d: Y.Doc) => void): Promise<void> {
  const ver = await editVer(p, area);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, fn);
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
    expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    ws.destroy();
  }
}
/** 서버(collab) 문서 읽기 — 화면 동작이 실제로 저장됐는지 확인용 */
async function readDoc<T>(p: Page, area: string, pick: (d: Y.Doc) => T): Promise<T> {
  const ver = await editVer(p, area);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    return pick(ws.doc);
  } finally {
    ws.destroy();
  }
}
function placeAll(d: Y.Doc, ids: string[]): void {
  const pos = ids.map((entity, i) => ({ entity, x: 40 + (i % 4) * 300, y: 40 + Math.floor(i / 4) * 260 }));
  const v = viewsMap(d).get('all');
  if (!v) addView(d, { id: 'all', name: '전체', pos });
  else for (const q of pos) (v.get('pos') as Y.Map<{ x: number; y: number }>).set(q.entity, { x: q.x, y: q.y });
}
const A = (id: string, name: string, phys: string, type: string, len: number | null, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type, len, scale: null, pk: false, nn: false, dom: null, desc: `${name} 설명입니다`, ...o });
function seedEntities(d: Y.Doc, ents: EntityInput[]): void {
  for (const e of ents) addEntity(d, e);
  placeAll(d, ents.map((e) => e.id!));
}
/** 막음 0 — 엔터티 둘(정의 · 설명 · PK · 관계, 미등록 이름은 표준 예외)을 확정 신청할 수 있게 */
function cleanModel(d: Y.Doc, k: string): { p: string; c: string } {
  const p = `e-${k}p-${RUN}`, c = `e-${k}c-${RUN}`;
  const X = { s: 'ex' as const, exReason: 'G6B07 시험 — 표준 예외' };
  seedEntities(d, [
    { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { pk: true, nn: true, ...X })] },
    { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, 'V', 10, { pk: true, nn: true, ...X }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { nn: true, ...X })] },
  ]);
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
  return { p, c };
}
/** 확정 신청 API(그 세션) — 결과를 그대로. 저장 순번을 모르면 0으로 보내고 409 frozenSeq면 그 순번으로 다시 */
async function submitRaw(p: Page, area: string, why: string): Promise<{ status: number; text: string; docId: string | null }> {
  const post = async (seq: number) => {
    const v = (await versions(p, area)).find((x) => x.state === 'edit')!;
    return p.request.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json().catch(() => ({}))) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  const text = await r.text();
  return { status: r.status(), text, docId: r.status() === 201 ? ((JSON.parse(text) as { docId: string }).docId) : null };
}
/** 결재선 끝까지 승인(DA → 업무 검토 → 최종) — 마지막 단계 */
async function approveAllModel(p: Page, docId: string): Promise<string> {
  let step = '';
  for (let i = 0; i < 5; i++) {
    const dd = (await (await p.request.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; step: string };
    step = dd.step;
    if (step === 'done') break;
    const who = step === 'da' ? 'tda' : step === 'biz' ? 'tbiz' : 'town';
    const api = await apiAs(BASE, who);
    const r = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'G6B07 승인' } });
    expect(r.status(), `${who} 승인(${step}) — ${await r.text()}`).toBe(200);
    await api.dispose();
  }
  return step;
}
async function openModel(p: Page, area: string, q = ''): Promise<void> {
  await p.goto(`/model?area=${area}${q}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
async function waitSaved(p: Page): Promise<void> {
  await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
}
const toast = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t }).last();
const nodeOf = (p: Page, eid: string): Locator => p.locator(`.react-flow__node[data-id="${eid}"]`);
/** 엔터티 선택 — React Flow 판이 포인터를 가로채는 자리가 있어 노드에 초점 + click 이벤트(s05 · G6B01과 같음) */
async function selectEntity(p: Page, id: string): Promise<void> {
  const n = p.locator(`#cv [id="n-${id}"]`);
  await expect(n, `엔터티 ${id} 그려짐`).toBeVisible({ timeout: 20_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await expect(p.locator('#rp')).toBeVisible();
}
/** 모델 검증 패널 — 주소 ?check=1로 열고(BH-478) 패널을 돌려준다 */
async function openCheck(p: Page, area: string): Promise<Locator> {
  await openModel(p, area, '&check=1');
  const pn = p.locator('#pn-check');
  await expect(pn).toBeVisible({ timeout: 20_000 });
  return pn;
}
const grp = (pn: Locator, g: 'std' | 'name' | 'struct' | 'sync'): Locator => pn.locator(`details[data-g="${g}"]`);
/**
 * 묶음 › 코드 이름 › 행 — 목업 drawCheck 1289줄: 묶음 안에서 코드마다 제목(.mc-c ‘<등급> <코드 이름> <n>’)과 그 코드의 표(aria-label = 코드 이름).
 * 코드 제목은 expect.soft로 확인해(실패로 남김) 행 내용 · 등급 단언까지 이어서 본다. 행은 묶음 안에서 찾는다.
 */
async function codeRow(pn: Locator, g: 'std' | 'name' | 'struct' | 'sync', code: string, text: string | RegExp): Promise<Locator> {
  await expect.soft(grp(pn, g).getByRole('table', { name: code, exact: true }), `${g} › ‘${code}’ 코드 표(목업 .mc-c 제목 · aria-label)`).toHaveCount(1);
  return grp(pn, g).locator('tr', { hasText: text });
}
/** 그 등급(막음 = block · 경고 = warn)만 거른 채 행이 보이는지 */
async function rowLevel(pn: Locator, row: Locator): Promise<'block' | 'warn' | 'none'> {
  for (const k of ['block', 'warn'] as const) {
    await pn.locator(`[data-mcf="${k}"]`).click();
    if (await row.count()) {
      await pn.locator('[data-mcf="all"]').click();
      return k;
    }
  }
  await pn.locator('[data-mcf="all"]').click();
  return 'none';
}

/* ═════════════ 1. 빈 모델 · 진입 · [확정 신청] (479 · 480 · 494 · 478) ═════════════ */
test.describe('빈 모델 · 진입', () => {
  let area = '';
  let mod: Page;
  let da: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 빈모델');
    mod = await newPage(browser, 'tmod');
    da = await newPage(browser, 'tda');
  });

  test('[BH-model-494] 엔터티 0 — [확정 신청]이 흐리게 + 이유 ‘엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요’ · 띠 ①은 안내만(주 버튼은 캔버스의 하나)', async () => {
    await openModel(mod, area);
    const btn = mod.locator('#confirm-btn');
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-disabled', 'true');
    const why = '엔터티가 없어 확정 신청할 수 없습니다 — 먼저 모델을 등록하세요';
    // 이유는 버튼에 연결된 글(title · 접근 이름 · aria-describedby) 어디든
    const tip = `${(await btn.getAttribute('title')) ?? ''} ${(await btn.getAttribute('aria-label')) ?? ''} ${await btn.evaluate((b) => b.getAttribute('aria-describedby') ? document.getElementById(b.getAttribute('aria-describedby')!)?.textContent ?? '' : '')}`;
    expect(tip, '[확정 신청] 이유').toContain(why);
    await btn.focus();
    await mod.keyboard.press('Enter');
    await expect(toast(mod, why)).toBeVisible();
    await expect(mod.locator('#pn-confirm')).toHaveCount(0);
    // 띠 ① — 안내 ‘캔버스 가운데 [모델 엑셀로 시작]에서 시작합니다’만, 띠에 주 버튼 없음 · 화면의 주 버튼은 캔버스 [모델 엑셀로 시작] 하나
    const band = mod.getByRole('group', { name: /^처음 표준화 진행/ });
    await expect(band).toContainText('캔버스 가운데 [모델 엑셀로 시작]에서 시작합니다');
    await expect(band.locator('.btn.primary')).toHaveCount(0);
    await expect(mod.locator('.btn.primary:visible')).toHaveCount(1);
    await expect(mod.locator('#cv-start .btn.primary')).toHaveText('모델 엑셀로 시작');
  });

  test('[BH-model-479] 빈 영역 — 캔버스 가운데 ‘아직 엔터티가 없습니다 — 어떻게 시작할까요?’ + [모델 엑셀로 시작] · [DDL로 시작] 주소 · [직접 그리기] = 엔터티 도구 — 엔터티가 생기면 사라짐', async () => {
    await openModel(mod, area);
    const st = mod.locator('#cv-start');
    await expect(st).toBeVisible();
    await expect(st).toContainText('아직 엔터티가 없습니다 — 어떻게 시작할까요?');
    await expect(st.getByRole('link', { name: '모델 엑셀로 시작' })).toHaveAttribute('href', `/import-excel?area=${area}`);
    await expect(st.getByRole('link', { name: 'DDL로 시작' })).toHaveAttribute('href', `/import?area=${area}`);
    await st.getByRole('button', { name: '직접 그리기' }).click();
    // 엔터티 도구 — 캔버스를 누르면 그 자리에 새 엔터티 이름 칸
    const cv = mod.locator('#cv');
    const box = (await cv.boundingBox())!;
    await mod.mouse.click(box.x + box.width / 3, box.y + box.height / 3);
    const nm = mod.getByRole('combobox', { name: '엔터티 이름' });
    await expect(nm).toBeVisible();
    await nm.fill(`첫엔터티${RUN}`);
    await nm.press('Enter');
    await expect(mod.locator('.react-flow__node-entity')).toHaveCount(1, { timeout: 15_000 });
    await mod.keyboard.press('Escape');
    await expect(st, '엔터티가 생기면 시작 안내가 사라짐').toHaveCount(0);
    await waitSaved(mod);
  });

  test('[BH-model-480] 편집 권한 없는 사용자(tda) — 빈 영역은 시작 버튼 없이 ‘아직 엔터티가 없습니다’만', async () => {
    const a2 = await mkArea('G6B07 빈모델조회');
    await openModel(da, a2);
    const st = da.locator('#cv-start');
    await expect(st).toBeVisible();
    await expect(st).toHaveText('아직 엔터티가 없습니다');
    await expect(st.getByRole('link')).toHaveCount(0);
    await expect(st.getByRole('button')).toHaveCount(0);
  });

  test('[BH-model-478] 주소 ?check=1 — 열리자마자 모델 검증 패널이 열림', async () => {
    await openModel(mod, area, '&check=1');
    await expect(mod.locator('#pn-check')).toBeVisible({ timeout: 20_000 });
    await expect(mod.locator('#ck-t')).toContainText('모델 검증');
    // 주소 없이 열면 패널이 열리지 않는다(대조)
    await openModel(mod, area);
    await expect(mod.locator('#pn-check')).toHaveCount(0);
  });
});

/* ═════════════ 2. 작성 상태(FB-3) — 배지 · 작업 완료 표시 · 풀기 · 확정 신청 (528 · 530 ~ 535) ═════════════ */
test.describe('작성 상태(작업 전 · 작업 중 · 작업 완료)', () => {
  let area = '';
  let mod: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    // 영역 담당 = tmodin(531 참조 알림 받는 사람)
    area = await mkArea('G6B07 작성상태', 'tmodin');
    mod = await newPage(browser, 'tmod');
  });

  test('[BH-model-530] 서버에 저장되지 않은 편집이 있을 때 [작업 완료 표시] — 확인 창 없이 오류 ‘저장된 뒤 작업 완료로 표시하세요’', async ({ browser }) => {
    const a2 = await mkArea('G6B07 미저장완료');
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
    expect((await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } })).status()).toBe(200);
    const net = { off: false, routes: [] as Array<{ ws: WebSocketRoute; srv: WebSocketRoute }> };
    await ctx.routeWebSocket(/\/collab/, (ws) => {
      if (net.off) return void ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      net.routes.push({ ws, srv: ws.connectToServer() });
    });
    const p = await ctx.newPage();
    track(p);
    const eid = `e-ws-${RUN}`;
    await seedDoc(p, a2, (d) => seedEntities(d, [{ id: eid, name: '미저장', phys: 'UNSV', desc: '미저장을 관리한다', attrs: [A('a-ws1', '미저장번호', 'UNSV_NO', 'V', 10, { pk: true, nn: true })] }]));
    await openModel(p, a2);
    await waitSaved(p);
    net.off = true;
    for (const x of net.routes.splice(0)) {
      await x.srv.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      await x.ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
    }
    await selectEntity(p, eid);
    await p.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    await p.locator('#ent-desc').fill('저장되지 않은 정의');
    await p.locator('#ent-desc').blur();
    await expect(p.locator('#savest')).toHaveText(/^브라우저에 보관됨/, { timeout: 20_000 });
    const done = p.locator('#work-done');
    await expect(done).toHaveText('작업 완료 표시');
    await done.click();
    await expect(toast(p, '저장된 뒤 작업 완료로 표시하세요')).toBeVisible();
    await expect(p.getByRole('dialog', { name: '작업 완료 표시' }), '확인 창 없음').toHaveCount(0);
  });

  test('[BH-model-528][BH-model-534] 버전 배지 — 기록 없음 · 엔터티 0 = ‘v1 · 작업 전’(툴팁 확정본 기준) → 첫 편집이 서버에 저장되면 ‘v1 · 작업 중’(툴팁에 작업 시작일)', async () => {
    await openModel(mod, area);
    const ver = mod.locator('#ver');
    await expect(ver).toHaveText(/^v1 · 작업 전$/);
    await expect(ver).toHaveAttribute('title', /확정본/);
    // 첫 편집(화면) — 엔터티 하나
    await mod.locator('#cv-start-draw').click();
    const box = (await mod.locator('#cv').boundingBox())!;
    await mod.mouse.click(box.x + 300, box.y + 250);
    const nm = mod.getByRole('combobox', { name: '엔터티 이름' });
    await nm.fill(`작성상태${RUN}`);
    await nm.press('Enter');
    await mod.keyboard.press('Escape');
    await waitSaved(mod);
    await expect(ver).toHaveText(/^v1 · 작업 중$/);
    await expect(ver).toHaveAttribute('title', /작업 시작/);
    // 새로 열어도 작업 중(서버에 기록됨)
    await openModel(mod, area);
    await expect(mod.locator('#ver')).toHaveText(/^v1 · 작업 중$/);
  });

  test('[BH-model-530] [작업 완료 표시] — 확인 창(엔터티 · 준수율 · 미준수 · 막는 항목 수 · ‘결재는 시작되지 않습니다’) → 배지 ‘작업 완료 · 결재 전’ · 감사 ‘작업 완료 표시’', async () => {
    await openModel(mod, area);
    const done = mod.locator('#work-done');
    await expect(done).toHaveText('작업 완료 표시');
    await done.click();
    const dlg = mod.getByRole('dialog', { name: '작업 완료 표시' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('엔터티');
    await expect(dlg).toContainText('준수율');
    await expect(dlg).toContainText('미준수');
    await expect(dlg).toContainText('결재는 시작되지 않습니다 — [확정 신청]을 따로 하세요');
    await expect(dlg, '막는 항목이 남아 있음(PK 없음)').toContainText('막는 항목');
    await dlg.getByRole('button', { name: '작업 완료 표시' }).click();
    await expect(toast(mod, /v1 작업을 작업 완료로 표시했습니다/)).toBeVisible();
    await expect(mod.locator('#ver')).toHaveText(/^v1 · 작업 완료 · 결재 전$/);
    await expect(mod.locator('#ver')).toHaveAttribute('title', /작업 완료/);
    await expect(done).toHaveText('작업 완료 풀기');
    const ev = await auditRows(mod, '작업 완료 표시');
    expect(ev.some((x) => x.act === '작업 완료 표시'), '감사 ‘작업 완료 표시’').toBe(true);
  });

  // 위 530 시험에서 뗀 알림 단언(D-091 덧붙임 14) — 알림 통로(T-P3-702) · 알림 센터(T-P3-703)가 들어와 되살림
  test('[BH-model-531] [작업 완료 표시] — DA · 영역 담당 참조 알림 ‘<영역> v1 작업 완료 — 확정 신청 전’', async ({ browser }) => {
    for (const who of ['tda', 'tmodin']) {
      const q = await newPage(browser, who);
      await q.goto('/');
      await q.getByRole('button', { name: /알림/ }).first().click();
      await expect(q.getByText(`G6B07 작성상태 ${RUN} v1 작업 완료 — 확정 신청 전`).first(), `${who} 참조 알림`).toBeVisible({ timeout: 15_000 });
    }
  });

  test('[BH-model-532] 작업 완료 버전에서 편집 시작 — ‘작업 완료를 풀까요?’ 확인 · [작업 중으로 돌리기] → 작업 중 · 감사 ‘작업 완료 풀기’ · ‘하려던 편집을 다시 하세요’ / 취소 → 그대로', async () => {
    // 자기 준비(D-091 덧붙임 14) — 앞 시험(528 · 530)이 만든 상태에 기대지 않는다: 엔터티 하나 + 작성 상태 ‘작업 완료’를 API로(PUT …/work)
    const own = `e-wd-${RUN}`;
    const has = await readDoc(mod, area, (d) => liveItems(d).entities.some((e) => e.id === own));
    if (!has) await seedDoc(mod, area, (d) => seedEntities(d, [{ id: own, name: '완료준비', phys: 'DONE_PREP', desc: '작업 완료 준비를 관리한다', attrs: [A('a-wd1', '완료준비번호', 'DONE_PREP_NO', 'V', 10, { pk: true, nn: true })] }]));
    await markWorkDone(mod, area);
    await openModel(mod, area);
    await expect(mod.locator('#ver')).toHaveText(/작업 완료/);
    const eid = own;
    // 취소 — 그대로
    await selectEntity(mod, eid);
    await mod.keyboard.press('Enter');
    let ask = mod.getByRole('dialog', { name: '작업 완료를 풀까요?' });
    await expect(ask).toBeVisible();
    await expect(ask).toContainText('고치면 작업 완료를 풀고 작업 중으로 돌아갑니다');
    await ask.getByRole('button', { name: '취소' }).click();
    await expect(mod.locator('#ver')).toHaveText(/작업 완료 · 결재 전/);
    await expect(mod.getByRole('combobox', { name: '속성 이름' }), '편집이 막힘').toHaveCount(0);
    // 작업 중으로 돌리기
    await selectEntity(mod, eid);
    await mod.keyboard.press('Enter');
    ask = mod.getByRole('dialog', { name: '작업 완료를 풀까요?' });
    await ask.getByRole('button', { name: '작업 중으로 돌리기' }).click();
    await expect(toast(mod, '하려던 편집을 다시 하세요')).toBeVisible();
    await expect(mod.locator('#ver')).toHaveText(/^v1 · 작업 중$/);
    const ev = await auditRows(mod, '작업 완료 풀기');
    expect(ev.some((x) => x.act === '작업 완료 풀기'), '감사 ‘작업 완료 풀기’').toBe(true);
  });

  test('[BH-model-533] [작업 완료 풀기] — 확인 없이 작업 중으로 · 감사 ‘작업 완료 풀기’ · 버튼이 [작업 완료 표시]로', async () => {
    await openModel(mod, area);
    const done = mod.locator('#work-done');
    await expect(done).toHaveText('작업 완료 표시');
    await done.click();
    await mod.getByRole('dialog', { name: '작업 완료 표시' }).getByRole('button', { name: '작업 완료 표시' }).click();
    await expect(done).toHaveText('작업 완료 풀기');
    const n0 = (await auditRows(mod, '작업 완료 풀기')).length;
    await done.click();
    await expect(mod.getByRole('dialog'), '확인 창 없음').toHaveCount(0);
    await expect(done).toHaveText('작업 완료 표시');
    await expect(mod.locator('#ver')).toHaveText(/^v1 · 작업 중$/);
    await expect.poll(async () => (await auditRows(mod, '작업 완료 풀기')).length).toBe(n0 + 1);
  });
});

/* ═════════════ 3. 모델 검증 패널 — 구조 · 이름 묶음 (451 · 465 · 471 · 490 · 495 · 453 · 525) ═════════════ */
test.describe('모델 검증 패널 — 구조 · 이름', () => {
  let area = '';
  let mod: Page;
  let da: Page;
  const E = { cust: `e-cust-${RUN}`, ord: `e-ord-${RUN}`, ship: `e-ship-${RUN}`, wh: `e-wh-${RUN}`, prod: `e-prod-${RUN}`, prod2: `e-prod2-${RUN}`, cust2: `e-cust2-${RUN}` };
  const R = { co: `r-co-${RUN}`, os: `r-os-${RUN}`, cw: `r-cw-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 검증');
    mod = await newPage(browser, 'tmod');
    da = await newPage(browser, 'tda');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        { id: E.cust, name: '고객', phys: 'CUST', desc: '고객 정보를 관리한다', attrs: [A('a-cno', '고객번호', 'CUST_NO', 'V', 10, { pk: true, nn: true }), A('a-cnm', '고객애칭', 'CUST_NCKNM', 'V', 100, { s: 'unreg' })] },
        // FK 짝(a-ocno ← a-cno)의 타입이 부모 키와 다름(N 5 ↔ V 10) · 엑셀 행마다 논리명 · 설명이 달랐음(xDiff)
        { id: E.ord, name: '주문', phys: 'ORD', desc: '', xDiff: { n: ['주문서'], d: ['주문 정보 테이블'] }, attrs: [A('a-ono', '주문번호', 'ORD_NO', 'V', 12, { pk: true, nn: true }), A('a-ocno', '고객번호', 'CUST_NO', 'N', 5)] },
        // 관계는 있지만 FK가 성립하지 않음(짝 없음) — 그 컬럼(ORD_NO N 3)은 부모 키(V 12)와 타입이 달라도 타입 불일치로 세지 않는다(495)
        { id: E.ship, name: '배송', phys: 'SHIP', desc: '배송 정보를 관리한다', attrs: [A('a-sno', '배송번호', 'SHIP_NO', 'V', 10, { pk: true, nn: true }), A('a-sono', '주문번호', 'ORD_NO', 'N', 3)] },
        // 관계 없이 들어온 FK 후보 컬럼(엑셀 가져오기의 참조 오류 컬럼 = fkCand)
        { id: E.wh, name: '창고', phys: 'WH', desc: '창고 정보를 관리한다', attrs: [A('a-wno', '창고번호', 'WH_NO', 'V', 10, { pk: true, nn: true }), A('a-wcno', '관리고객번호', 'CUST_NO', 'V', 10, { fkCand: { table: 'CUST', column: 'CUST_NO' } })] },
        // 엔터티 안 컬럼 물리명 중복(대소문자 무시)
        { id: E.prod, name: '상품', phys: 'PROD', desc: '상품 정보를 관리한다', attrs: [A('a-pno', '상품번호', 'PROD_NO', 'V', 10, { pk: true, nn: true }), A('a-pnm', '상품명', 'PROD_NM', 'V', 100), A('a-pnm2', '상품이름', 'prod_nm', 'V', 100)] },
        // 영역 안 테이블 물리명 중복(대소문자 무시)
        { id: E.prod2, name: '상품이력', phys: 'prod', desc: '상품 이력을 관리한다', attrs: [A('a-hno', '이력번호', 'HIST_NO', 'V', 10, { pk: true, nn: true })] },
        // 엔터티명 중복
        { id: E.cust2, name: '고객', phys: 'CUST_BAK', desc: '고객 백업을 관리한다', attrs: [A('a-bno', '백업번호', 'BAK_NO', 'V', 10, { pk: true, nn: true })] },
      ]);
      addRelation(d, { id: R.co, from: E.cust, to: E.ord, kind: 'nonid', name: '주문하다', card: '0n', opt: 'must', fk: [{ child: 'a-ocno', parent: 'a-cno' }] });
      addRelation(d, { id: R.os, from: E.ord, to: E.ship, kind: 'nonid', name: '배송하다', card: '0n', opt: 'may', fk: [] });
    });
  });

  test('[BH-model-451] 관계 없는 FK 후보 컬럼 — 구조 › ‘관계 없는 FK 후보 컬럼’ 경고 ‘참조 CUST.CUST_NO — 관계가 없어 FK가 아님’ — 그 컬럼이 관계의 FK가 되면 사라짐', async () => {
    const pn = await openCheck(mod, area);
    const row = await codeRow(pn, 'struct', '관계 없는 FK 후보 컬럼', '참조 CUST.CUST_NO — 관계가 없어 FK가 아님');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('창고.관리고객번호');
    expect(await rowLevel(pn, row), '경고').toBe('warn');
    // 그 컬럼을 관계의 FK로 — 행이 사라짐
    await seedDoc(mod, area, (d) => addRelation(d, { id: R.cw, from: E.cust, to: E.wh, kind: 'nonid', name: '관리하다', card: '0n', opt: 'may', fk: [{ child: 'a-wcno', parent: 'a-cno' }] }));
    await pn.locator('#rev-run').click();
    await expect(pn.locator('tr', { hasText: '참조 CUST.CUST_NO — 관계가 없어 FK가 아님' })).toHaveCount(0);
  });

  test('[BH-model-465] 관계의 FK 누락 — 구조 › ‘관계의 FK 누락’ 막음 ‘주문 → 배송 — <이유>’ + [관계 열기](그 관계 패널)', async () => {
    const pn = await openCheck(mod, area);
    // 목업 modelCheck fkMiss: ‘<부모> → <자식> (<관계명>) — <이유>’
    const row = await codeRow(pn, 'struct', '관계의 FK 누락', /^배송\s*주문 → 배송( \(배송하다\))? — \S/);
    await expect(row).toHaveCount(1);
    expect(await rowLevel(pn, row), '막음').toBe('block');
    await row.getByRole('button', { name: '관계 열기' }).click();
    const rp = mod.locator('#rp');
    await expect(rp.locator('#rel-name')).toHaveValue('배송하다');
  });

  test('[BH-model-490][BH-model-495] FK 타입이 부모 키와 다름(경고 — fkOf 짝만: 짝 없는 관계의 컬럼은 세지 않음) · 엑셀 논리명 · 설명 불일치(경고)', async () => {
    const pn = await openCheck(mod, area);
    // 목업 fkType: ‘<타입> — 부모 키 <부모>.<키>은/는 <타입>’
    const r1 = await codeRow(pn, 'struct', 'FK 타입이 부모 키와 다름', '부모 키 고객.고객번호는 V(10)');
    await expect(r1).toHaveCount(1);
    await expect(r1).toContainText('주문.고객번호');
    expect(await rowLevel(pn, r1), 'FK 타입 — 경고').toBe('warn');
    // 495 — FK가 성립하지 않은 관계(주문 → 배송)의 컬럼(배송.주문번호 N(3) ↔ V(12))은 타입 불일치로 세지 않는다(‘관계의 FK 누락’으로만)
    await expect(grp(pn, 'struct').locator('tr', { hasText: '부모 키 주문.주문번호' })).toHaveCount(0);
    await expect(grp(pn, 'struct').locator('tr', { hasText: '배송.주문번호' })).toHaveCount(0);
    await expect(grp(pn, 'struct').locator('tr', { hasText: '주문 → 배송' })).toHaveCount(1);
    // 엔터티 xDiff — 목업: ‘엔터티명 <다른 이름…> · 설명 <n>가지 — 엑셀 행마다 달랐음’
    const r2 = await codeRow(pn, 'name', '엑셀 논리명 · 설명 불일치', '엑셀 행마다 달랐음');
    await expect(r2).toHaveCount(1);
    await expect(r2).toContainText('주문');
    await expect(r2).toContainText('엔터티명 주문서 · 설명 1가지');
    expect(await rowLevel(pn, r2), '엑셀 불일치 — 경고').toBe('warn');
  });

  test('[BH-model-471] 컬럼 물리명 중복 · 테이블 물리명 중복(대소문자 무시) · 엔터티명 중복 — 구조 막음 행(겹치는 상대 이름) · 확정 신청 재검사도 막음', async () => {
    const pn = await openCheck(mod, area);
    // 목업 modelInvariants 1914 ~ 1917줄 문구(겹치는 상대 이름 포함)
    const rc = await codeRow(pn, 'struct', '컬럼 물리명 중복', '컬럼 물리명 prod_nm — ‘상품명’(PROD_NM)과 같음(대소문자 무시)');
    await expect(rc).toHaveCount(1);
    await expect(rc).toContainText('상품.상품이름');
    expect(await rowLevel(pn, rc)).toBe('block');
    const tb = await codeRow(pn, 'struct', '테이블 물리명 중복', '테이블 물리명 prod — ‘상품’과 같음(대소문자 무시)');
    await expect(tb).toHaveCount(1);
    await expect(tb).toContainText('상품이력');
    expect(await rowLevel(pn, tb)).toBe('block');
    const en = await codeRow(pn, 'struct', '엔터티명 중복', '같은 이름의 엔터티가 이 영역에 또 있음');
    await expect(en).toHaveCount(1);
    await expect(en).toContainText('고객');
    expect(await rowLevel(pn, en)).toBe('block');
  });

  test('[BH-model-471] 세 중복 종류 각각(그것만 있는 막음 0 모델) — 확정 신청 재검사가 그 중복으로 막음(422 · 그 코드 하나만)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const cases: Array<{ code: 'dupCol' | 'dupTable' | 'dupEnt'; label: string; extra: (d: Y.Doc, ids: { p: string; c: string }, k: string) => void }> = [
      { code: 'dupCol', label: '컬럼', extra: (d, ids, k) => void addAttr(d, ids.c, A(`a-${k}dx`, `${k}자식이름`, `${k.toLowerCase()}_chld_no`, 'V', 10, { s: 'ex', exReason: 'G6B07 시험' })) },
      { code: 'dupTable', label: '테이블', extra: (d, ids, k) => {
        addEntity(d, { id: `e-${k}t-${RUN}`, name: `${k}다른표`, phys: `${k.toLowerCase()}_prnt`, desc: `${k} 다른 표를 관리한다`, attrs: [A(`a-${k}t1`, `${k}다른번호`, `${k}_OTH_NO`, 'V', 10, { pk: true, nn: true, s: 'ex', exReason: 'G6B07 시험' })] });
        addRelation(d, { id: `r-${k}t-${RUN}`, from: ids.p, to: `e-${k}t-${RUN}`, kind: 'nonid', name: '두다', card: '0n', opt: 'may', fk: [] });
        placeAll(d, [ids.p, ids.c, `e-${k}t-${RUN}`]);
      } },
      { code: 'dupEnt', label: '엔터티명', extra: (d, ids, k) => {
        addEntity(d, { id: `e-${k}e-${RUN}`, name: `${k}부모`, phys: `${k}_PRNT2`, desc: `${k} 부모 둘째를 관리한다`, attrs: [A(`a-${k}e1`, `${k}둘째번호`, `${k}_SND_NO`, 'V', 10, { pk: true, nn: true, s: 'ex', exReason: 'G6B07 시험' })] });
        addRelation(d, { id: `r-${k}e-${RUN}`, from: ids.p, to: `e-${k}e-${RUN}`, kind: 'nonid', name: '두다', card: '0n', opt: 'may', fk: [] });
        placeAll(d, [ids.p, ids.c, `e-${k}e-${RUN}`]);
      } },
    ];
    for (const c of cases) {
      const k = c.code === 'dupCol' ? 'DC' : c.code === 'dupTable' ? 'DT' : 'DE';
      const a = await mkArea(`G6B07 중복${c.label}`);
      await seedDoc(p, a, (d) => c.extra(d, cleanModel(d, k), k));
      const r = await submitRaw(p, a, `G6B07 ${c.label} 중복`);
      expect(r.status, `${c.label} 중복 — 신청 막음(${r.text.slice(0, 200)})`).toBe(422);
      const codes = [...r.text.matchAll(/"code":"(dup(?:Col|Table|Ent))"/g)].map((m) => m[1]);
      expect([...new Set(codes)], `${c.label} 중복 — 그 코드만`).toEqual([c.code]);
    }
  });

  test('[BH-model-453] 편집할 수 없을 때(tda) — [입력] · [예외…] 없음, 목록과 [고치기] 링크는 그대로 · [확정 신청 계속]은 확정 신청 권한이 없어 보이지 않음 / 편집자(tmod)는 [입력] · [예외…] 보임', async () => {
    // 편집자 — 대조(목업 drawCheck act: 정의 · 설명 항목 [입력], 표준 항목 [고치기] + [예외…]) — 대조는 soft로 남기고 조회 전용 단언까지 본다
    let pn = await openCheck(mod, area);
    await expect.soft(grp(pn, 'name').locator('tr', { hasText: '정의가 비어 있음' }).getByRole('button', { name: '입력' }), '편집자: 정의 항목 [입력]').toHaveCount(1);
    await expect.soft(grp(pn, 'std').locator('tr', { hasText: '고객.고객애칭' }).getByRole('button', { name: '예외…' }), '편집자: 표준 항목 [예외…]').toHaveCount(1);
    await expect(pn.locator('#ck-go')).toBeVisible();
    // 조회 전용(DA — model.edit · model.submit 없음)
    pn = await openCheck(da, area);
    await expect(grp(pn, 'name').locator('tr', { hasText: '정의가 비어 있음' }), '목록은 그대로').toHaveCount(1);
    // 미등록 단어 속성(고객애칭 — ‘애칭’은 사전에 없는 단어)은 표준 묶음 막음 행 + [고치기] 링크(목업 modelCheck attrStd). 표준 판정은 서버 판정(G6F29 준수율 판정 한 곳) — 문서 표시 s만으로는 정해지지 않아 사전에 정말 없는 이름을 쓴다(‘고객명’은 사전 용어라 ok)
    await expect(grp(pn, 'std').locator('tr', { hasText: '고객.고객애칭' }).getByRole('link', { name: '고치기' }), '[고치기] 링크는 그대로').toHaveCount(1);
    await expect(pn.getByRole('button', { name: '입력' })).toHaveCount(0);
    await expect(pn.getByRole('button', { name: '예외…' })).toHaveCount(0);
    await expect(pn.locator('#ck-go')).toBeHidden();
  });

});

/* ═════════════ 3-1. 머리 ‘신청 전 풀 것’ = 막음 + 물리 반영 대기 (525) ═════════════ */
test.describe('머리 신청 전 풀 것', () => {
  // P3로 미룸(D-091 덧붙임 6 · F-454 · F-498): 머리 ‘신청 전 풀 것 2’ · aria ‘물리 반영 대기 1건 포함’ 등 이 시험의 수가 모두 물리 반영 대기(pm 기준)에 기댄다 — pm이 계약에 없어 동기화 묶음이 늘 0건.
  test('[BH-model-525] 막음 1(PK 없음) + 물리 반영 대기 1(연 뒤 논리 변경) — 머리 ‘신청 전 풀 것 2’(중립 색) · ‘ · 경고 n’ · [확정 신청] aria ‘확정 신청 — 신청 전 풀 것 2건(물리 반영 대기 1건 포함), 모델 검증 열기’ — 편집 · 저장은 막지 않음', async ({ browser }) => {
    const a2 = await mkArea('G6B07 풀것');
    const p = await newPage(browser, 'tmod');
    const X = { ok: `e-hk-${RUN}`, np: `e-hn-${RUN}` };
    const ex = { s: 'ex' as const, exReason: 'G6B07 시험' };
    await seedDoc(p, a2, (d) => {
      seedEntities(d, [
        { id: X.ok, name: '머리', phys: 'HEAD', desc: '머리를 관리한다', attrs: [A('a-hk1', '머리번호', 'HEAD_NO', 'V', 10, { pk: true, nn: true, ...ex })] },
        // 막음 1 — PK 없음(noPk)
        { id: X.np, name: '꼬리', phys: 'TAIL', desc: '꼬리를 관리한다', attrs: [A('a-hn1', '꼬리값', 'TAIL_VAL', 'V', 10, ex)] },
      ]);
      addRelation(d, { id: `r-hk-${RUN}`, from: X.ok, to: X.np, kind: 'nonid', name: '잇다', card: '0n', opt: 'may', noFk: 'G6B07 — FK를 걸지 않음', fk: [] });
    });
    await openModel(p, a2);
    await waitSaved(p);
    // 연 뒤의 논리 변경(타입 길이) — 물리에 반영하지 않음 = 물리 반영 대기 1
    await seedDoc(p, a2, (d) => attrsOf(d, X.ok)!.get('a-hk1')!.set('len', 20));
    const pn = await openCheck(p, a2);
    const warn = Number(((await pn.locator('[data-mcf="warn"] .n').innerText()) || '0').trim());
    await expect(pn.locator('details[data-g="struct"] tr', { hasText: 'PK 지정 필요' }), '막음 1').toHaveCount(1);
    await expect.soft(pn.locator('details[data-g="sync"] tr', { hasText: '머리.머리번호' }), '물리 반영 대기 1').toHaveCount(1);
    await expect.soft(p.locator('#confirm-btn')).toHaveAttribute('aria-label', '확정 신청 — 신청 전 풀 것 2건(물리 반영 대기 1건 포함), 모델 검증 열기');
    // 머리 줄(목업 준수율 막대 #b-review 54 · 480줄)
    const bar = p.locator('#b-review');
    await expect(bar, '머리 줄(#b-review)').toBeVisible();
    await expect(bar).toContainText(/신청 전 풀 것\s*2/);
    await expect(bar).toContainText(`경고 ${warn - 1}`);
    expect(await bar.evaluate((e) => getComputedStyle(e).color), '중립 색(위험 빨강 아님)').not.toMatch(/rgb\(2[0-5]\d, [0-9]{1,2}, [0-9]{1,2}\)/);
    // 편집 · 저장은 막지 않음
    await p.locator('#pn-check button[aria-label="닫기"]').click();
    await selectEntity(p, X.np);
    await p.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    await p.locator('#ent-desc').fill('꼬리 정보를 관리한다');
    await p.locator('#ent-desc').blur();
    await waitSaved(p);
  });
});

/* ═════════════ 4. PK 필수 꺼짐 (466) ═════════════ */
test.describe('모델 검증 — PK 필수 꺼짐', () => {
  test('[BH-model-466] PK인데 필수가 꺼진 속성 — 조회(tda)는 구조 › ‘PK 필수 꺼짐’ 막음 ‘PK인데 필수(NOT NULL)가 꺼져 있음’ / 편집할 수 있는 작업본을 열면 PK 필수를 자동으로 켜서 저장', async ({ browser }) => {
    const area = await mkArea('G6B07 PK필수');
    const mod = await newPage(browser, 'tmod');
    const da = await newPage(browser, 'tda');
    const eid = `e-stk-${RUN}`;
    await seedDoc(mod, area, (d) => seedEntities(d, [{ id: eid, name: '재고', phys: 'STK', desc: '재고 정보를 관리한다', attrs: [A('a-kno', '재고번호', 'STK_NO', 'V', 10, { pk: true, nn: false })] }]));
    const pn = await openCheck(da, area);
    const row = await codeRow(pn, 'struct', 'PK 필수 꺼짐', 'PK인데 필수(NOT NULL)가 꺼져 있음');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('재고.재고번호');
    expect(await rowLevel(pn, row)).toBe('block');
    // 편집자가 열면 자동으로 켜서 저장
    await openModel(mod, area);
    await waitSaved(mod);
    await expect.poll(() => readDoc(mod, area, (d) => liveItems(d).entities.find((e) => e.id === eid)?.attrs.find((a) => a.id === 'a-kno')?.nn ?? null), { timeout: 20_000 }).toBe(true);
    const pn2 = await openCheck(da, area);
    await expect(pn2.locator('tr', { hasText: 'PK인데 필수(NOT NULL)가 꺼져 있음' })).toHaveCount(0);
  });
});

/* ═════════════ 5. 엔터티 · 속성 표시 (454 · 455 · 456 · 457 · 458 · 461) ═════════════ */
test.describe('엔터티 · 속성 표시', () => {
  let area = '';
  let mod: Page;
  let da: Page;
  const E = { a: `e-pa-${RUN}`, b: `e-pb-${RUN}`, c: `e-pc-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 표시');
    mod = await newPage(browser, 'tmod');
    da = await newPage(browser, 'tda');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        { id: E.a, name: '회원', phys: 'MBR', desc: '', attrs: [A('a-mno', '회원번호', 'MBR_NO', 'V', 10, { pk: true, nn: true }), A('a-amt', '포인트금액', 'PNT_AMT', 'N', 15, { scale: 2 }), A('a-memo', '비고', 'RMK', 'CLOB', null)] },
        { id: E.b, name: '회원상세', phys: 'MBR_DTL', desc: '회원 상세를 관리한다', attrs: [A('a-dno', '상세번호', 'DTL_NO', 'V', 10, { pk: true, nn: true }), A('a-dmno', '회원번호', 'MBR_NO', 'V', 10, { nn: true })] },
        { id: E.c, name: '회원설정', phys: 'MBR_CFG', desc: '', attrs: [A('a-cno', '설정번호', 'CFG_NO', 'V', 10, { pk: true, nn: true })] },
      ]);
      // 1:1 비식별(one) — 점선 · 1:N 식별(id) — 실선
      addRelation(d, { id: `r-one-${RUN}`, from: E.a, to: E.b, kind: 'one', name: '가지다', card: '01', opt: 'may', fk: [{ child: 'a-dmno', parent: 'a-mno' }] });
    });
  });

  test('[BH-model-454] ‘정의’ 칸 입력 후 벗어남 — 그 자리에서 저장(다시 그리지 않음) · 모델 검증 수 갱신 · 안내 문구 / Esc는 저장된 값으로 되돌림', async () => {
    await openModel(mod, area);
    await selectEntity(mod, E.a);
    await mod.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    const def = mod.locator('#ent-desc');
    await expect(def).toBeEditable();
    await expect(mod.locator('#rp')).toContainText(/엑셀 정의서로 가져온 테이블 설명도 여기에 들어옵니다 · 비어 있으면 모델 검증에서 (막음|경고)/);
    const btn = mod.locator('#confirm-btn');
    const before = (await btn.getAttribute('aria-label')) ?? '';
    await def.fill('회원 정보를 관리한다');
    await def.blur();
    await expect(def, '다시 그리지 않고 입력 그대로').toHaveValue('회원 정보를 관리한다');
    await waitSaved(mod);
    await expect.poll(() => readDoc(mod, area, (d) => liveItems(d).entities.find((e) => e.id === E.a)?.desc)).toBe('회원 정보를 관리한다');
    await expect.poll(async () => (await btn.getAttribute('aria-label')) ?? '', { message: '모델 검증 수 갱신(정의 없음 1건 줄어듦)' }).not.toBe(before);
    // Esc — 저장된 값으로
    await def.fill('바꾸다 만 정의');
    await def.press('Escape');
    await expect(def).toHaveValue('회원 정보를 관리한다');
    await expect.poll(() => readDoc(mod, area, (d) => liveItems(d).entities.find((e) => e.id === E.a)?.desc)).toBe('회원 정보를 관리한다');
  });

  test('[BH-model-455] 조회 전용(tda) — ‘정의’가 입력 칸이 아니라 글로 보임(없으면 ‘없음’)', async () => {
    await openModel(da, area);
    await selectEntity(da, E.c);
    const rp = da.locator('#rp');
    await rp.getByRole('tab', { name: '엔터티' }).click();
    await expect(rp.getByRole('textbox', { name: '정의' }), '입력 칸 아님').toHaveCount(0);
    await expect(rp.locator('dt', { hasText: /^정의$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText('없음');
    await selectEntity(da, E.b);
    await rp.getByRole('tab', { name: '엔터티' }).click();
    await expect(rp.locator('dt', { hasText: /^정의$/ }).locator('xpath=following-sibling::dd[1]')).toHaveText('회원 상세를 관리한다');
  });

  test('[BH-model-456] 속성 행 선택 — 상세에 타입(타입명 · 도메인)과 ‘길이 · 소수점’이 따로(없으면 ‘—’)', async () => {
    await openModel(mod, area);
    await selectEntity(mod, E.a);
    const det = mod.locator('.ag-det');
    await mod.locator('tr[data-a="a-amt"]').click();
    await expect(det).toBeVisible();
    const kv = (label: string) => det.locator('dt', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd[1]');
    // 목업 1040줄: <dt>타입</dt><dd>타입 · 도메인</dd> 와 <dt>길이 · 소수점</dt><dd>len · scale</dd>(빈 값은 각각 ‘—’)
    await expect(kv('타입')).toHaveText(/^N\b/);
    await expect(kv('길이 · 소수점')).toHaveText(/^15\s*·\s*2$/);
    await mod.locator('tr[data-a="a-memo"]').click();
    await expect(kv('타입')).toHaveText(/^CLOB\b/);
    await expect(kv('길이 · 소수점')).toHaveText(/^—\s*·\s*—$/);
  });

  test('[BH-model-457] 표 보기 — PK 속성은 이름 앞 작은 ‘PK’ 글자, 타입은 타입 · 길이 · 소수점 세 열', async () => {
    await openModel(mod, area);
    await mod.locator('#b-grid').click();
    const g = mod.getByRole('region', { name: '속성 표 보기' }).or(mod.locator('#grid')).first();
    await expect(g).toBeVisible();
    const heads = await g.locator('thead th').allInnerTexts();
    const hi = (t: string) => heads.findIndex((h) => h.trim() === t);
    expect(hi('타입'), '타입 열').toBeGreaterThanOrEqual(0);
    expect(hi('길이'), '길이 열').toBeGreaterThanOrEqual(0);
    expect(hi('소수점'), '소수점 열').toBeGreaterThanOrEqual(0);
    const pkRow = g.locator('tbody tr', { hasText: '회원번호' }).first();
    // PK 속성은 이름 앞 작은 ‘PK’ 글자(목업 표 보기 이름 칸) — 이름 칸 글이 ‘PK’로 시작
    const nameIdx = heads.findIndex((h) => /속성명|이름|논리명/.test(h.trim()));
    expect(nameIdx, '이름 열').toBeGreaterThanOrEqual(0);
    await expect(pkRow.locator('td').nth(nameIdx)).toHaveText(/^\s*PK\s*회원번호/);
    const amt = g.locator('tbody tr', { hasText: '포인트금액' }).first();
    const cells = await amt.locator('td').allInnerTexts();
    expect(cells[hi('타입')]?.trim()).toBe('N');
    expect(cells[hi('길이')]?.trim()).toBe('15');
    expect(cells[hi('소수점')]?.trim()).toBe('2');
    await expect(amt.locator('td').nth(nameIdx), 'PK 아닌 속성에는 ‘PK’ 글자 없음').toHaveText(/^\s*포인트금액/);
  });

  test('[BH-model-458] 1:1 비식별 관계 — 점선(식별이면 실선) · 관계 패널 머리의 작은 선도 같음', async () => {
    await openModel(mod, area);
    const path = mod.locator(`g[data-rel="r-one-${RUN}"] path.rel-path`);
    await expect(path).toBeVisible();
    const dash = await path.evaluate((e) => getComputedStyle(e).strokeDasharray);
    expect(dash, '점선').not.toMatch(/^(none|0(px)?)$/);
    // 관계 패널 머리의 작은 선
    await selectEntity(mod, E.a);
    await mod.getByRole('tab', { name: /관계/ }).click();
    await mod.locator(`#rp [data-rel="r-one-${RUN}"]`).click();
    // 관계 패널 머리(목업 3007줄 .relhd — 부모 <작은 선> 자식)
    // 가로 직선 path는 높이 0이라 ‘보임’ 판정이 안 된다 — 보이는 svg 안의 선이 있는지만 확인하고 선 모양을 본다
    const mini = mod.locator('#rp-body svg:visible path').first();
    await expect(mini).toHaveCount(1);
    expect(await mini.evaluate((e) => getComputedStyle(e).strokeDasharray), '패널 머리 선도 점선').not.toMatch(/^(none|0(px)?)$/);
    // 대조 — 식별 관계로 바꾸면 실선
    await seedDoc(mod, area, (d) => addRelation(d, { id: `r-id-${RUN}`, from: E.a, to: E.c, kind: 'id', name: '정하다', card: '1n', opt: 'must', fk: [] }));
    const solid = mod.locator(`g[data-rel="r-id-${RUN}"] path.rel-path`);
    await expect(solid).toBeVisible({ timeout: 15_000 });
    expect(await solid.evaluate((e) => getComputedStyle(e).strokeDasharray), '식별 = 실선').toMatch(/^(none|0(px)?)$/);
  });

  test('[BH-model-461] 캔버스 밀도 — 속성 한 줄 높이 촘촘 16 · 기본 20 · 넓게 24px(글자 12px 그대로) · 촘촘에서 줄에 마우스를 올리면 강조', async () => {
    const rowH = async () => {
      const r = nodeOf(mod, E.a).locator('.ar[data-a]').first();
      await expect(r).toBeVisible();
      return r.evaluate((e) => ({ h: Math.round(e.getBoundingClientRect().height / (Number(getComputedStyle(e.closest('.react-flow__viewport')!).transform.split(',')[3]) || 1)), fs: getComputedStyle(e).fontSize }));
    };
    // 설정 화면(마이페이지 › 환경)은 P4 — 이 브라우저 저장값(그 설정이 쓰는 곳)을 바꿔 열기
    const want: Array<[string, number]> = [['compact', 16], ['default', 20], ['comfy', 24]];
    for (const [v, px] of want) {
      await mod.goto('/');
      await mod.evaluate((x) => localStorage.setItem('neodb-cv-density', x), v);
      await openModel(mod, area);
      await mod.locator('#zl').click().catch(() => undefined);
      const m = await rowH();
      expect(m.h, `${v} 줄 높이`).toBe(px);
      expect(m.fs, '글자 12px 그대로').toBe('12px');
      if (v === 'compact') {
        const r = nodeOf(mod, E.a).locator('.ar[data-a]').nth(1);
        const bg0 = await r.evaluate((e) => getComputedStyle(e).backgroundColor);
        const b = (await r.boundingBox())!;
        await mod.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await expect.poll(() => r.evaluate((e) => getComputedStyle(e).backgroundColor), { message: '촘촘 — 마우스를 올리면 강조' }).not.toBe(bg0);
      }
    }
    await mod.evaluate(() => localStorage.removeItem('neodb-cv-density'));
  });
});

/* ═════════════ 6. 모델을 열 때 만료된 보관본 정리 (511) ═════════════ */
test.describe('보관본 만료 정리', () => {
  /** 막음 0 모델(확정 신청 가능)을 넣고, collab을 끊은 채 정의를 고쳐 ‘브라우저에 보관됨’ 보관본을 만든다 — 연결은 다시 켠 컨텍스트 */
  async function copyOn(browser: Browser, label: string, k: string): Promise<{ area: string; ctx: BrowserContext; ids: { p: string; c: string } }> {
    const area = await mkArea(label);
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
    expect((await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } })).status()).toBe(200);
    const net = { off: false, routes: [] as Array<{ ws: WebSocketRoute; srv: WebSocketRoute }> };
    await ctx.routeWebSocket(/\/collab/, (ws) => {
      if (net.off) return void ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      net.routes.push({ ws, srv: ws.connectToServer() });
    });
    const p = await ctx.newPage();
    track(p);
    let ids = { p: '', c: '' };
    await seedDoc(p, area, (d) => (ids = cleanModel(d, k)));
    await openModel(p, area);
    await waitSaved(p);
    net.off = true;
    for (const x of net.routes.splice(0)) {
      await x.srv.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      await x.ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
    }
    await selectEntity(p, ids.p);
    await p.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    await p.locator('#ent-desc').fill('끊긴 채 고친 정의');
    await p.locator('#ent-desc').blur();
    await expect(p.locator('#savest')).toHaveText(/^브라우저에 보관됨/, { timeout: 20_000 });
    net.off = false;
    await p.close();
    return { area, ctx, ids };
  }

  test('[BH-model-511] 결재 중인 버전의 보관본은 정리하지 않고 비교만 — 확정된 버전의 보관본은 30일 전이라도 열 때 정리', async ({ browser }) => {
    const { area, ctx } = await copyOn(browser, 'G6B07 보관결재', 'RC');
    const api = await ctx.newPage();
    track(api);
    const s = await submitRaw(api, area, 'G6B07 보관본 결재 중');
    expect(s.status, `확정 신청 — ${s.text.slice(0, 200)}`).toBe(201);
    // 결재 중 — 보관본은 남고(‘보관본 있음’) 비교만: [적용] 없음 · [비교] 있음
    const p1 = await ctx.newPage();
    track(p1);
    await openModel(p1, area);
    // 결재 중에는 머리 저장 상태가 잠금 표시(‘검토 중 · 조회 전용’)라 ‘ · 보관본 있음’ 꼬리를 붙이지 않는다(목업 model.html 2273 — 저장 상태가 ok일 때만).
    // 보관본이 남았는지는 복구 띠(#ban-rec — 결재 중 · 비교만)로 본다.
    await expect(p1.locator('#savest')).toContainText('검토 중', { timeout: 30_000 });
    const band = p1.locator('#ban-rec');
    await expect(band).toBeVisible({ timeout: 15_000 });
    await expect(band).toContainText('결재 중');
    await expect(band.getByRole('button', { name: '적용' }), '결재 중 — [적용] 없음').toHaveCount(0);
    await expect(band.getByRole('button', { name: /비교/ })).toBeVisible();
    // 확정(결재선 끝까지 승인) — 30일 전이지만 열면 정리
    expect(await approveAllModel(api, s.docId!), '확정').toBe('done');
    const p2 = await ctx.newPage();
    track(p2);
    await openModel(p2, area);
    // 확정 뒤 다음 작업 버전을 열지 않았으니 확정본 조회 전용으로 열린다(‘v1 확정본 · 조회 전용’) — 저장됨(서버)를 기다리지 않고 그 표시를 기다림
    await expect(p2.locator('#savest')).toContainText('확정본', { timeout: 30_000 });
    await expect(p2.locator('#savest'), '확정된 버전의 보관본은 정리').not.toContainText('보관본 있음');
    await expect(p2.locator('#ban-rec')).toHaveCount(0);
  });

  test('[BH-model-511] 모델을 열 때 이 영역의 만료된 보관본(30일 지남)을 정리 — 30일 안이면 남고(마이페이지 › 복구 사본 · ‘보관본 있음’), 30일이 지나 열면 사라짐', async ({ browser }) => {
    const name = 'G6B07 보관본';
    const area = await mkArea(name);
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
    const r = await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
    expect(r.status()).toBe(200);
    // collab WebSocket 끊기 스위치(s19와 같은 꼴 — 실제 끊김으로 ‘브라우저에 보관됨’을 만든다)
    const net = { off: false, routes: [] as Array<{ ws: WebSocketRoute; srv: WebSocketRoute }> };
    await ctx.routeWebSocket(/\/collab/, (ws) => {
      if (net.off) return void ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      net.routes.push({ ws, srv: ws.connectToServer() });
    });
    const p = await ctx.newPage();
    track(p);
    const eid = `e-rc-${RUN}`;
    await seedDoc(p, area, (d) => seedEntities(d, [{ id: eid, name: '보관', phys: 'KEEP', desc: '보관을 관리한다', attrs: [A('a-rc1', '보관번호', 'KEEP_NO', 'V', 10, { pk: true, nn: true })] }]));
    await openModel(p, area);
    await waitSaved(p);
    net.off = true;
    for (const x of net.routes.splice(0)) {
      await x.srv.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
      await x.ws.close({ code: 1000, reason: 'g6b07 끊김' }).catch(() => undefined);
    }
    await selectEntity(p, eid);
    await p.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
    await p.locator('#ent-desc').fill('끊긴 채 고친 정의');
    await p.locator('#ent-desc').blur();
    await expect(p.locator('#savest')).toHaveText(/^브라우저에 보관됨/, { timeout: 20_000 });
    // 끊긴 페이지를 닫은 뒤 연결을 켠다 — 열어 둔 채 켜면 그 페이지가 다시 붙어 보관본을 서버로 보내고 지워 아래 ‘30일 안’ 확인과 경합한다(copyOn과 같은 순서)
    await p.close();
    net.off = false;
    // 30일 안 — 다시 열면 보관본이 남음
    const p2 = await ctx.newPage();
    track(p2);
    await openModel(p2, area);
    await expect(p2.locator('#savest'), '30일 안 — 보관본이 남음').toContainText('보관본 있음', { timeout: 30_000 });
    // 31일 뒤 — 모델을 열면 만료(30일 지남) 보관본을 정리
    const p3 = await ctx.newPage();
    track(p3);
    await p3.clock.install({ time: new Date(Date.now() + 31 * 864e5) });
    await openModel(p3, area);
    await waitSaved(p3);
    await expect(p3.locator('#savest'), '만료 보관본이 정리됨').not.toContainText('보관본 있음');
    // 실제 시각으로 다시 열어도 없음(저장소에서 지워짐 — 숨긴 것이 아님)
    const p4 = await ctx.newPage();
    track(p4);
    await openModel(p4, area);
    await waitSaved(p4);
    await expect(p4.locator('#savest')).not.toContainText('보관본 있음');
  });
});
