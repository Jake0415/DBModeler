// T-P6-G7A1(F-1159 · D-198) — 사전 바뀜 SSE 신호. 결재를 볼 수 없는 모델러의 열린 모델 화면도, 다른 사람의 용어 삭제가 승인되면
// 새로 고침 없이 그 용어를 쓰는 속성 행에 ‘연결 끊김’이 뜬다.
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/model.json BH-model-536(사전에서 삭제된 용어 — ‘연결 끊김’ · 툴팁) + docs/ux/mockups/model.html.
// 데이터: tadm이 API로 시스템 · 영역을 만들고, 사전 신청 · 승인은 tda · town 세션 API(DB 직접 쓰기 없음), 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기.
// 신청자는 tda — 모델러 tmod는 신청자 · 결재선 · 참조가 아니라 그 결재 문서를 볼 수 없다(결재 changed 신호를 받지 못함).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addAttr, addEntity, addView, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
/** 시험 안에서 연 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다. 로그인 실패 때도 닫힘) */
const testCtxs: BrowserContext[] = [];
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});
const apis: APIRequestContext[] = [];

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const a of apis.splice(0)) await a.dispose().catch(() => undefined);
    await adm?.dispose();
    adm = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

test.beforeAll('준비 — collab · tadm API · 시스템 ERP', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get(`/api/v1/systems/${SYS}`)).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), `시스템 만들기 — ${await r.text()}`).toBe(201);
  }
});

async function as(who: string): Promise<APIRequestContext> {
  const a = await apiAs(BASE, who);
  apis.push(a);
  return a;
}
async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  testCtxs.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  return ctx.newPage();
}
type Doc = { id: string; rev: number; step: string };
async function dictReq(api: APIRequestContext, title: string, items: Array<Record<string, unknown>>): Promise<Doc> {
  const r = await api.post('/api/v1/approvals', { headers: { 'Idempotency-Key': randomUUID() }, data: { type: 'dict', basket: `G7A1-${randomUUID()}`, title, why: 'G7A1 사전 바뀜 신호 시험', items } });
  expect(r.status(), `${title} 신청 — ${await r.text()}`).toBe(201);
  return (await r.json()) as Doc;
}
async function approveAll(d1: Doc): Promise<void> {
  let d = d1;
  for (let i = 0; i < 5 && d.step !== 'done'; i++) {
    const who = d.step === 'da' ? 'tda' : d.step === 'biz' ? 'tbiz' : 'town';
    const r = await (await as(who)).post(`/api/v1/approvals/${d.id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'G7A1 시험 승인' } }); // 신청자 본인 승인(tda)은 사유가 필요하다
    expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
    d = (await r.json()) as Doc;
  }
  expect(d.step, `${d1.id} 반영`).toBe('done');
}
async function editVer(p: Page, area: string): Promise<number> {
  const r = await p.request.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  const v = ((await r.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  return v!.ver;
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

test('[F-1159][BH-model-536] 결재를 볼 수 없는 모델러의 열린 모델 화면 — 다른 사람의 용어 삭제가 승인되면 새로 고침 없이 ‘연결 끊김’', async ({ browser }) => {
  test.setTimeout(180_000);
  const da = await as('tda');
  // 기관 용어 하나(단어 + 용어 추가 → 끝까지 승인) — 신청자는 tda
  type Hit = { id: string; name: string; abbr: string; ver: number; kind: string };
  const doms = ((await (await da.get('/api/v1/dictionary/search?kind=domain&limit=5')).json()) as { items: Hit[] }).items;
  expect(doms.length, '도메인').toBeGreaterThan(0);
  const w = `지칠${RUN.slice(0, 3)}`, ab = `ZGA${RUN.slice(0, 3)}`;
  await approveAll(await dictReq(da, 'G7A1 용어 추가', [
    { key: 'w1', kind: 'word', op: 'add', name: w, abbr: ab },
    { key: 't1', kind: 'term', op: 'add', name: w, abbr: ab, dom: doms[0]!.name, parts: [w] },
  ]));
  const t = ((await (await da.get(`/api/v1/dictionary/search?kind=term&q=${encodeURIComponent(w)}&limit=10`)).json()) as { items: Hit[] }).items.find((x) => x.kind === 'term' && x.name === w);
  expect(t, '기관 용어').toBeTruthy();
  if (!t) return;

  // 영역 · 그 용어를 쓰는 표준 속성(모델러 tmod의 공동 편집)
  const ar = await adm!.post(`/api/v1/systems/${SYS}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `G7A1 사전신호 ${RUN}` } });
  expect(ar.status(), `영역 만들기 — ${await ar.text()}`).toBe(201);
  const area = ((await ar.json()) as { id: string }).id;
  const mod = await newPage(browser, 'tmod');
  const eid = `e-g7a1-${RUN}`;
  const X = { s: 'ex' as const, exReason: 'G7A1 시험 — 표준 예외' };
  const attr = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name} 값입니다`, ...o });
  await seedDoc(mod, area, (d) => {
    addEntity(d, { id: eid, name: 'G7A1고객', phys: 'G7A1_CUST', desc: 'G7A1 고객 정보를 관리한다', attrs: [attr('a-g7a1-pk', 'G7A1번호', 'G7A1_NO', { pk: true, nn: true, ...X })] });
    addView(d, { id: 'all', name: '전체', pos: [{ entity: eid, x: 80, y: 80 }] });
    addAttr(d, eid, attr('a-g7a1-term', t.name, t.abbr, { s: 'ok', term: t.id }));
  });

  // 모델러가 모델 화면을 연다 — 아직 연결 끊김 없음
  await mod.goto(`/model?area=${area}`);
  await expect(mod.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await mod.waitForLoadState('networkidle');
  const row = mod.locator(`#cv [id="n-${eid}"]`).locator('[data-a="a-g7a1-term"]');
  await expect(row, '용어를 쓰는 속성 행').toBeVisible({ timeout: 30_000 });
  await expect(row).not.toContainText('연결 끊김');
  // 새로 고침(문서 다시 읽기)이 없었는지 — 이 표시가 남아 있어야 한다
  await mod.evaluate(() => { (window as unknown as { __g7a1: number }).__g7a1 = 1; });
  // 모델러는 이 결재 문서를 볼 수 없다(신청자 tda · 결재선 tda → town)
  const del = await dictReq(da, 'G7A1 용어 삭제', [{ key: 'k1', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }]);
  expect((await mod.request.get(`/api/v1/approvals/${del.id}`)).status(), '모델러는 이 결재를 못 본다').not.toBe(200);
  await approveAll(del);

  await expect(row, '새로 고침 없이 ‘연결 끊김’').toContainText('연결 끊김', { timeout: 30_000 });
  await expect(row.locator('[title="표준 연결 끊김(재검토) — 사전에서 삭제된 용어"]'), '툴팁').toHaveCount(1);
  expect(await mod.evaluate(() => (window as unknown as { __g7a1?: number }).__g7a1), '페이지를 새로 고치지 않음').toBe(1);
});
