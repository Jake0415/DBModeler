// P2 끝 관문 보강(T-P2-G6B07 · D-069) — 모델 화면(model) 동작 E2E 뒤 묶음: 식별 관계 순환 · 중복 속성 해소 창 · 엔터티 삭제 · 지운 항목 ·
// 처음 표준화 진행 띠 · 확정 신청 문서(사본 · 검사 · 해시) · 논리 → 물리 반영 · 가져오기 취소 · 시점 비교 · 사전에서 삭제된 용어.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json 행 문장 + docs/ux/mockups/model.html
//   109(#ban-sync) · 110(#ban-imp) · 836 ~ 870(dupFlow — 이유 문구) · 2469 ~ 2472(drawImpBand) · 2607 ~ 2613(drawSync · 물리에 반영) ·
//   3007(관계 패널 머리) · 3228 ~ 3236(makeFk) · assets/app.js 1889(진행 띠 ③ ‘남은 용어’) · 1842(stdNaMatch) · 2021 ~ 2060(modelCheck).
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기 또는 화면, 가져오기는 tmod 가져오기 API,
//   확정 신청 · 사전 신청 · 승인은 그 역할 세션 API(DB 직접 쓰기 없음). describe마다 고유 이름의 영역을 따로 만든다.
// collab · 가져오기 작업자: 이 파일이 띄우고 끈다. 구현이 기대와 다르면 시험은 실패로 둔다(skip · fixme · 기대 완화 없음).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addAttr, addEntity, addRelation, addView, attrsOf, entitiesMap, liveItems, physBasisOf, relationsMap, transactAtomic, viewsMap, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { workStateOf } from '../../packages/rules/src/work-state';
import type { WorkState } from '../../packages/domain/src/work-state';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { reflectPhysFor } from '../fixtures/phys-basis';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, getDoc, startFixedCollab, testPassword } from '../scenarios/support';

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
let worker: ChildProcess | null = null;
let adm: APIRequestContext | null = null;
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
/** 다음 시험에 넘기는 화면 — 시험 끝에 닫지 않고 파일 끝(afterAll)까지 둔다 */
const keep = (p: Page): Page => {
  const i = testPages.indexOf(p);
  if (i >= 0) pages.push(...testPages.splice(i, 1));
  return p;
};
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});
const apis: APIRequestContext[] = [];

test.afterAll('collab · 가져오기 작업자 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    for (const a of apis.splice(0)) await a.dispose().catch(() => undefined);
    await adm?.dispose();
    adm = null;
    stopImportWorker(worker);
    worker = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(150_000));

test.beforeAll('준비 — collab · 가져오기 작업자 · tadm API · 시스템 ERP', async () => {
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
async function mkArea(name: string): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${SYS}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `${name} ${RUN}` } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface Ver { ver: number; state: string; rev: number; docId?: string | null; work?: WorkState | null }
async function versions(req: APIRequestContext, area: string): Promise<Ver[]> {
  const r = await req.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
async function editVer(p: Page, area: string): Promise<number> {
  const v = (await versions(p.request, area)).find((x) => x.state === 'edit');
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
async function readDoc<T>(p: Page, area: string, pick: (d: Y.Doc) => T, ver?: number): Promise<T> {
  const v = ver ?? (await editVer(p, area));
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${v}`, sid: await sidOf(p.context()) });
  try {
    return pick(ws.doc);
  } finally {
    ws.destroy();
  }
}
/** 편집자가 작업본을 열어 물리 기준이 잡힐 때까지(목업 2764 — 첫 기준은 여는 순간 한 번) — 그 뒤의 논리 변경이 ‘물리에 반영 대기’가 된다 */
async function waitBasis(p: Page, area: string): Promise<void> {
  await expect.poll(() => readDoc(p, area, (d) => !!physBasisOf(d)), { timeout: 20_000, message: '물리 기준 잡힘' }).toBe(true);
}
function placeAll(d: Y.Doc, ids: string[]): void {
  const pos = ids.map((entity, i) => ({ entity, x: 60 + (i % 4) * 320, y: 60 + Math.floor(i / 4) * 280 }));
  const v = viewsMap(d).get('all');
  if (!v) addView(d, { id: 'all', name: '전체', pos });
  else for (const q of pos) (v.get('pos') as Y.Map<{ x: number; y: number }>).set(q.entity, { x: q.x, y: q.y });
}
const A = (id: string, name: string, phys: string, type: string, len: number | null, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type, len, scale: null, pk: false, nn: false, dom: null, desc: `${name}을 나타내는 값입니다`, ...o });
function seedEntities(d: Y.Doc, ents: EntityInput[]): void {
  for (const e of ents) addEntity(d, e);
  placeAll(d, ents.map((e) => e.id!));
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
const node = (p: Page, eid: string): Locator => p.locator(`#cv [id="n-${eid}"]`);
const edges = (p: Page): Locator => p.locator('#cv g[data-rel]');
async function selectEntity(p: Page, id: string): Promise<void> {
  const n = node(p, id);
  await expect(n, `엔터티 ${id} 그려짐`).toBeVisible({ timeout: 20_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await expect(p.locator('#rp')).toBeVisible();
}
/** 관계 만들기 — 키보드 경로(BH-model-203 · 205): 부모 선택 → R → 종류(1 비식별 · 2 식별 · 3 1:1) → 자식 고르기 */
async function link(p: Page, kind: 'nonid' | 'id' | 'one', from: string, fromName: string, toName: string): Promise<void> {
  await selectEntity(p, from);
  await node(p, from).focus();
  await p.keyboard.press('r');
  const dlg = p.locator('#cpick');
  await expect(dlg).toBeVisible();
  await p.keyboard.press(kind === 'nonid' ? '1' : kind === 'id' ? '2' : '3');
  await dlg.getByRole('option', { name: fromName === toName ? `${toName} (재귀)` : toName, exact: true }).click();
  await expect(dlg).toHaveCount(0);
}
async function moreMenu(p: Page): Promise<Locator> {
  await p.getByRole('button', { name: '더 보기' }).first().click();
  const m = p.getByRole('menu', { name: '더 보기' });
  await expect(m).toBeVisible();
  return m;
}
/** 막음 0 — 엔터티 둘(정의 · 설명 · PK · 관계)을 확정 신청할 수 있게 */
function cleanModel(d: Y.Doc, k: string): { p: string; c: string } {
  const p = `e-${k}p-${RUN}`, c = `e-${k}c-${RUN}`;
  // 미등록 단어 이름이라 표준 예외(사유)로 둔다 — 예외는 막음이 아님
  const X = { s: 'ex' as const, exReason: 'G6B07 시험 — 표준 예외' };
  seedEntities(d, [
    { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { pk: true, nn: true, ...X })] },
    { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, 'V', 10, { pk: true, nn: true, ...X }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { nn: true, ...X })] },
  ]);
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
  return { p, c };
}
/** 확정 신청 API(신청자 세션) — 저장 순번을 모르면 0으로 보내고 409 frozenSeq면 그 순번으로 다시. docId */
async function submitApi(req: APIRequestContext, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(req, area)).find((x) => x.state === 'edit')!;
    return req.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  await reflectPhysFor(req, area, (await versions(req, area)).find((x) => x.state === 'edit')!.ver);
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
/** 확정 신청 API — 결과를 그대로(상태 · 본문) */
async function submitRaw(req: APIRequestContext, area: string, why: string): Promise<{ status: number; text: string }> {
  const post = async (seq: number) => {
    const v = (await versions(req, area)).find((x) => x.state === 'edit')!;
    return req.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json().catch(() => ({}))) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return { status: r.status(), text: await r.text() };
}
/** 결재선 끝까지 승인(DA → 업무 검토 → 최종) — 마지막 단계 */
async function approveAllModel(req: APIRequestContext, docId: string): Promise<string> {
  let step = '';
  for (let i = 0; i < 5; i++) {
    const g = await req.get(`/api/v1/approvals/${docId}`);
    const dd = (await g.json()) as { rev: number; step: string };
    step = dd.step;
    if (step === 'done') break;
    const who = step === 'da' ? 'tda' : step === 'biz' ? 'tbiz' : 'town';
    const api = await apiAs(BASE, who);
    apis.push(api);
    const r = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'G6B07 승인' } });
    expect(r.status(), `${who} 승인(${step}) — ${await r.text()}`).toBe(200);
  }
  return step;
}

/* ═════════════ 1. 식별 관계 순환 (464 · 470) ═════════════ */
test.describe('식별 관계 순환', () => {
  let area = '';
  let mod: Page;
  const E = { a: `e-la-${RUN}`, b: `e-lb-${RUN}`, c: `e-lc-${RUN}`, d: `e-ld-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 순환');
    mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        { id: E.a, name: '갑', phys: 'GAP', desc: '갑을 관리한다', attrs: [A('a-ga', '갑번호', 'GAP_NO', 'V', 10, { pk: true, nn: true })] },
        { id: E.b, name: '을', phys: 'EUL', desc: '을을 관리한다', attrs: [A('a-eu', '을번호', 'EUL_NO', 'V', 10, { pk: true, nn: true }), A('a-eu-ga', '갑번호', 'GAP_NO', 'V', 10, { pk: true, nn: true })] },
        { id: E.c, name: '병', phys: 'BYUNG', desc: '병을 관리한다', attrs: [A('a-by', '병번호', 'BYUNG_NO', 'V', 10, { pk: true, nn: true }), A('a-by-eu', '을번호', 'EUL_NO', 'V', 10, { pk: true, nn: true }), A('a-by-ga', '갑번호', 'GAP_NO', 'V', 10, { pk: true, nn: true })] },
        { id: E.d, name: '정', phys: 'JUNG', desc: '정을 관리한다', attrs: [A('a-ju', '정번호', 'JUNG_NO', 'V', 10, { pk: true, nn: true })] },
      ]);
      addRelation(d, { id: `r-ab-${RUN}`, from: E.a, to: E.b, kind: 'id', name: '낳다', card: '1n', opt: 'must', fk: [{ child: 'a-eu-ga', parent: 'a-ga' }] });
      addRelation(d, { id: `r-bc-${RUN}`, from: E.b, to: E.c, kind: 'id', name: '잇다', card: '1n', opt: 'must', fk: [{ child: 'a-by-eu', parent: 'a-eu' }, { child: 'a-by-ga', parent: 'a-eu-ga' }] });
      // 병 → 갑 비식별(470: 식별로 바꾸면 고리가 닫힘)
      addAttrOf(d, E.a, A('a-ga-by', '병번호', 'BYUNG_NO', 'V', 10));
      addRelation(d, { id: `r-ca-${RUN}`, from: E.c, to: E.a, kind: 'nonid', name: '되돌다', card: '0n', opt: 'may', fk: [] });
    });
  });
  const addAttrOf = (d: Y.Doc, eid: string, a: AttrInput): void => void addAttr(d, eid, a);

  test('[BH-model-464] 식별 관계가 되돌아오는 연결(병 → 갑 식별) — 아무것도 만들지 않고 위험 토스트 ‘식별 관계가 돌아옵니다(…) — … 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요’ / 순환이 없으면 몇 단계든 끝까지 FK', async () => {
    await openModel(mod, area);
    const n0 = await edges(mod).count();
    await link(mod, 'id', E.c, '병', '갑');
    const t = toast(mod, '식별 관계가 돌아옵니다(');
    await expect(t).toBeVisible();
    await expect(t).toContainText(/식별 관계가 돌아옵니다\((갑|을|병) → (갑|을|병) → (갑|을|병)/);
    await expect(t).toContainText('키를 끝없이 내려보내게 되어 계획을 만들지 못했습니다. 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요');
    await expect(t, '위험 토스트(role=alert)').toHaveAttribute('role', 'alert');
    await expect(edges(mod), '아무것도 만들지 않음').toHaveCount(n0);
    await expect(mod.locator('#dw'), '해소 창도 열지 않음').toHaveCount(0);
    // 순환 없음 — 병 → 정 식별: 병의 식별자 셋(병번호 · 을번호 · 갑번호)이 모두 정으로 내려감
    await link(mod, 'id', E.c, '병', '정');
    const dw = mod.locator('#dw');
    if (await dw.isVisible().catch(() => false)) await dw.locator('[data-ok]').click();
    await expect(edges(mod)).toHaveCount(n0 + 1);
    await waitSaved(mod);
    await expect.poll(() => readDoc(mod, area, (d) => (liveItems(d).entities.find((e) => e.id === E.d)?.attrs ?? []).filter((a) => a.pk).map((a) => a.phys).sort().join(',')), { timeout: 20_000 })
      .toBe(['BYUNG_NO', 'EUL_NO', 'GAP_NO', 'JUNG_NO'].join(','));
  });

  test('[BH-model-464] 순환이 없으면 식별 관계가 몇 단계든 끝까지 FK — 사슬(가 → 나 → 다, 식별) 상류 ‘가’에 PK를 더하면 중간 ‘나’와 마지막 ‘다’까지 같은 키가 PK로 내려감', async ({ browser }) => {
    const a2 = await mkArea('G6B07 전파');
    const p = await newPage(browser, 'tmod');
    const X = { a: `e-ca-${RUN}`, b: `e-cb-${RUN}`, c: `e-cc-${RUN}` };
    await seedDoc(p, a2, (d) => {
      seedEntities(d, [
        { id: X.a, name: '가', phys: 'GA', desc: '가를 관리한다', attrs: [A('a-g1', '가번호', 'GA_NO', 'V', 10, { pk: true, nn: true }), A('a-g2', '가구분', 'GA_DV', 'V', 2, { nn: true })] },
        { id: X.b, name: '나', phys: 'NA', desc: '나를 관리한다', attrs: [A('a-n1', '나번호', 'NA_NO', 'V', 10, { pk: true, nn: true }), A('a-n-g1', '가번호', 'GA_NO', 'V', 10, { pk: true, nn: true })] },
        { id: X.c, name: '다', phys: 'DA', desc: '다를 관리한다', attrs: [A('a-d1', '다번호', 'DA_NO', 'V', 10, { pk: true, nn: true }), A('a-d-n1', '나번호', 'NA_NO', 'V', 10, { pk: true, nn: true }), A('a-d-g1', '가번호', 'GA_NO', 'V', 10, { pk: true, nn: true })] },
      ]);
      addRelation(d, { id: `r-gn-${RUN}`, from: X.a, to: X.b, kind: 'id', name: '이루다', card: '1n', opt: 'must', fk: [{ child: 'a-n-g1', parent: 'a-g1' }] });
      addRelation(d, { id: `r-nd-${RUN}`, from: X.b, to: X.c, kind: 'id', name: '잇다', card: '1n', opt: 'must', fk: [{ child: 'a-d-n1', parent: 'a-n1' }, { child: 'a-d-g1', parent: 'a-n-g1' }] });
    });
    await openModel(p, a2);
    await selectEntity(p, X.a);
    // 상류 ‘가’의 ‘가구분’을 PK로(행의 PK 칸 — 화면 조작)
    await p.locator('#rp tr[data-a="a-g2"] input[aria-label$="식별자(PK)"]').click();
    const dw = p.locator('#dw');
    if (await dw.isVisible().catch(() => false)) await dw.locator('[data-ok]').click();
    await waitSaved(p);
    const pkPhys = (eid: string) => readDoc(p, a2, (d) => (liveItems(d).entities.find((e) => e.id === eid)?.attrs ?? []).filter((x) => x.pk).map((x) => x.phys).sort().join(','));
    await expect.poll(() => pkPhys(X.b), { timeout: 20_000, message: '중간 자식 ‘나’에 GA_DV가 PK로' }).toBe('GA_DV,GA_NO,NA_NO');
    await expect.poll(() => pkPhys(X.c), { timeout: 20_000, message: '마지막 자식 ‘다’까지 GA_DV가 PK로' }).toBe('DA_NO,GA_DV,GA_NO,NA_NO');
    // FK 짝도 사슬대로(다의 GA_DV ← 나의 GA_DV)
    const fkOk = await readDoc(p, a2, (d) => {
      const it = liveItems(d);
      const nGa = it.entities.find((e) => e.id === X.b)!.attrs.find((x) => x.phys === 'GA_DV')!.id;
      const dGa = it.entities.find((e) => e.id === X.c)!.attrs.find((x) => x.phys === 'GA_DV')!.id;
      return { ab: it.relations.find((r) => r.id === `r-gn-${RUN}`)!.fk.some((f) => f.child === nGa && f.parent === 'a-g2'), bc: it.relations.find((r) => r.id === `r-nd-${RUN}`)!.fk.some((f) => f.child === dGa && f.parent === nGa) };
    });
    expect(fkOk).toEqual({ ab: true, bc: true });
  });

  test('[BH-model-470] 식별 전환으로 고리를 닫음(병 → 갑 비식별 → 식별) — 바꾸지 않고 위험 토스트 ‘식별 관계가 돌아옵니다(…) — … 아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요’', async () => {
    await openModel(mod, area);
    await selectEntity(mod, E.c);
    await mod.locator('#rp').getByRole('tab', { name: /관계/ }).click();
    await mod.locator(`#rp [data-rel="r-ca-${RUN}"]`).click();
    await expect(mod.locator('#rel-name')).toHaveValue('되돌다');
    await mod.locator('#rp [data-rk="id"]').click();
    const t = toast(mod, '식별 관계가 돌아옵니다(');
    await expect(t).toBeVisible();
    await expect(t).toContainText('아무것도 바꾸지 않았습니다 — 순환하는 관계 하나를 비식별로 바꾼 뒤 다시 하세요');
    await expect(mod.locator('#rp [data-rk="nonid"]'), '비식별 그대로').toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => readDoc(mod, area, (d) => liveItems(d).relations.find((r) => r.id === `r-ca-${RUN}`)?.kind)).toBe('nonid');
  });
});

/* ═════════════ 2. 중복 속성 해소 창 — 한 속성은 부모 키 하나만 (463 · 469) ═════════════ */
test.describe('중복 속성 해소 창', () => {
  let area = '';
  let mod: Page;
  const E = { p: `e-dp-${RUN}`, c: `e-dc-${RUN}`, q: `e-dq-${RUN}`, k: `e-dk-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 해소창');
    mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        // 463: 복합 PK(고객번호 CUST_NO · 주문번호 ORD_NO) — 자식 속성 ‘주문번호’(CUST_NO)는 한 키에는 물리명, 다른 키에는 논리명으로 맞음
        { id: E.p, name: '주문', phys: 'ORD', desc: '주문을 관리한다', attrs: [A('a-p1', '고객번호', 'CUST_NO', 'V', 10, { pk: true, nn: true }), A('a-p2', '주문번호', 'ORD_NO', 'V', 12, { pk: true, nn: true })] },
        { id: E.c, name: '배송지', phys: 'DLVR', desc: '배송지를 관리한다', attrs: [A('a-c0', '배송지번호', 'DLVR_NO', 'V', 10, { pk: true, nn: true }), A('a-cx', '주문번호', 'CUST_NO', 'V', 10)] },
        // 469: 관계 짝(a-kx ← a-q1)이 있는 자식 속성 ‘주문번호’ — 부모에 PK ‘주문번호’(a-q2)를 더하면 그 속성이 논리명으로 맞지만 이미 다른 키의 짝
        { id: E.q, name: '청구', phys: 'BILL', desc: '청구를 관리한다', attrs: [A('a-q1', '청구번호', 'BILL_NO', 'V', 10, { pk: true, nn: true }), A('a-q2', '주문번호', 'ORD_NO', 'V', 12, { nn: true })] },
        { id: E.k, name: '청구상세', phys: 'BILL_DTL', desc: '청구 상세를 관리한다', attrs: [A('a-k0', '상세번호', 'DTL_NO', 'V', 10, { pk: true, nn: true }), A('a-kx', '주문번호', 'BILL_NO', 'V', 10)] },
      ]);
      addRelation(d, { id: `r-qk-${RUN}`, from: E.q, to: E.k, kind: 'nonid', name: '포함하다', card: '0n', opt: 'may', fk: [{ child: 'a-kx', parent: 'a-q1' }] });
    });
  });
  const useOpt = (row: Locator): Locator => row.locator('.dw-opt').filter({ hasText: '기존 속성을 FK로 사용' });
  const newOpt = (row: Locator): Locator => row.locator('.dw-opt').filter({ hasText: '새 이름' });

  test('[BH-model-463] 복합 PK — 자식 속성 하나가 두 부모 키에 맞을 때 먼저 쓰기로 한 행만 [기존 속성을 FK로 사용] · 다른 행은 흐리게 + 이유 · 앞 행을 [새 이름]으로 바꾸면 풀림', async () => {
    await openModel(mod, area);
    await link(mod, 'nonid', E.p, '주문', '배송지');
    const dw = mod.locator('#dw');
    await expect(dw).toBeVisible();
    const rows = dw.locator('.dw-row');
    await expect(rows).toHaveCount(2);
    const r1 = rows.nth(0), r2 = rows.nth(1);
    await useOpt(r1).locator('input[type="radio"]').check();
    const k1 = (await r1.innerText()).includes('고객번호') ? '고객번호' : '주문번호';
    await expect(useOpt(r2), '다른 행은 흐리게').toHaveClass(/\bdis\b/);
    await expect(useOpt(r2)).toContainText(`이 창에서 부모 키 ‘${k1}’이(가) 이미 이 속성을 쓰기로 했습니다 — 한 속성은 부모 키 하나만 받습니다`);
    await expect(useOpt(r2).locator('input[type="radio"]')).toBeDisabled();
    // 앞 행을 [새 이름]으로 — 뒤 행이 풀림
    await newOpt(r1).locator('input[type="radio"]').check();
    await expect(useOpt(r2)).not.toHaveClass(/\bdis\b/);
    await expect(useOpt(r2).locator('input[type="radio"]')).toBeEnabled();
    await mod.keyboard.press('Escape');
    await expect(dw).toHaveCount(0);
  });

  test('[BH-model-469] 겹치는 자식 속성이 이 관계에서 이미 다른 부모 키의 짝 — [기존 속성을 FK로 사용] 흐리게 + 이유 ‘이 관계에서 이미 부모 키 ‘청구번호’의 짝입니다 — 한 속성은 부모 키 하나만 받습니다’ · 이미 맞춘 짝은 그대로', async () => {
    await openModel(mod, area);
    // 부모(청구)에 PK ‘주문번호’를 더함 → 관계의 FK 복구(빠진 키 짝) 계획이 해소 창으로
    await selectEntity(mod, E.q);
    await mod.locator('#rp tr[data-a="a-q2"] input[aria-label$="식별자(PK)"]').click({ force: true });
    const dw = mod.locator('#dw');
    await expect(dw).toBeVisible();
    const row = dw.locator('.dw-row').filter({ hasText: '주문번호' }).first();
    await expect(useOpt(row)).toHaveClass(/\bdis\b/);
    await expect(useOpt(row)).toContainText('이 관계에서 이미 부모 키 ‘청구번호’의 짝입니다 — 한 속성은 부모 키 하나만 받습니다');
    await mod.keyboard.press('Escape');
    await expect(dw).toHaveCount(0);
    // 이미 맞춘 짝은 바뀌지 않음
    await expect.poll(() => readDoc(mod, area, (d) => JSON.stringify(liveItems(d).relations.find((r) => r.id === `r-qk-${RUN}`)?.fk))).toBe(JSON.stringify([{ child: 'a-kx', parent: 'a-q1' }]));
  });
});

/* ═════════════ 3. 엔터티 삭제 · 지운 항목 (512 · 513 · 514 · 515 · 516) ═════════════ */
test.describe('엔터티 삭제 · 지운 항목', () => {
  let area = '';
  let mod: Page;
  let da: Page;
  const E = { p: `e-tp-${RUN}`, c: `e-tc-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 지운항목');
    mod = await newPage(browser, 'tmod');
    da = await newPage(browser, 'tda');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        { id: E.p, name: '산출물', phys: 'OUTPUT', desc: '산출물을 관리한다', attrs: [A('a-o1', '산출물번호', 'OUTPUT_NO', 'V', 10, { pk: true, nn: true })] },
        // 자식 FK가 자식 PK에도 들어 있음(식별)
        { id: E.c, name: '산출물이력', phys: 'OUTPUT_HIST', desc: '산출물 이력을 관리한다', attrs: [A('a-h1', '이력번호', 'HIST_NO', 'V', 10, { pk: true, nn: true }), A('a-h2', '산출물번호', 'OUTPUT_NO', 'V', 10, { pk: true, nn: true })] },
      ]);
      addRelation(d, { id: `r-oh-${RUN}`, from: E.p, to: E.c, kind: 'id', name: '남기다', card: '1n', opt: 'must', fk: [{ child: 'a-h2', parent: 'a-o1' }] });
    });
  });
  const delDlg = (p: Page): Locator => p.getByRole('dialog').filter({ hasText: '삭제할까요?' });
  /** 앞 시험 결과에 기대지 않기 — 실패 뒤 작업자가 다시 뜨면 beforeAll이 새 영역을 만들므로, 지운 묶음이 필요한 시험은 스스로 만든다(있으면 그대로) */
  const ensureDeleted = async (): Promise<void> => {
    await openModel(mod, area);
    if (!(await node(mod, E.p).count())) return;
    await selectEntity(mod, E.p);
    await mod.locator('#cv').focus();
    await node(mod, E.p).focus();
    await mod.keyboard.press('Delete');
    await delDlg(mod).getByRole('button', { name: '삭제', exact: true }).click();
    await expect(node(mod, E.p)).toHaveCount(0);
    await waitSaved(mod);
  };
  /** 1600 폭에서는 모델 화면 트리가 처음에 접혀 있다(목업 app.js 3551 — 1920 미만) → [왼쪽 칸 펼치기](app.js 3165 · 3123) */
  const expandTree = async (p: Page): Promise<void> => {
    const open = p.getByRole('button', { name: /^(왼쪽 칸|모델 트리) 펼치기/ }).first();
    if (await open.isVisible()) await open.click();
    await expect(p.getByRole('button', { name: /^(왼쪽 칸|모델 트리) 접기/ }).first()).toBeVisible();
  };

  test('[BH-model-514] 지운 항목이 없을 때 — 더 보기 › 지운 항목 → ‘지운 항목이 없습니다’', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    await expect(mod.locator('#pn-work')).toBeVisible();
    // 빈 상태와 목록은 서로 다른 분기(model.html 2435 — G.length ? 행들 : 빈 안내) — 안내만 있고 묶음 행은 0개(TPG6F27-05)
    await expect(mod.locator('#wk-trash .wk-empty')).toContainText('지운 항목이 없습니다');
    await expect(mod.locator('#wk-trash .wk-row'), '빈 상태에 묶음 행 없음').toHaveCount(0);
  });

  test('[BH-model-512][BH-model-513] 삭제 확인 창 — 되돌리기 범위 안내 · 자식 FK(자식 PK 포함) 라디오 기본 ‘일반 속성으로 남기기’ → 삭제하면 제자리 지움 표시(같은 묶음) · 캔버스 · 모델 검증에서 사라짐 · 트리 ‘지운 항목 n’', async () => {
    await openModel(mod, area);
    await waitBasis(mod, area);
    await selectEntity(mod, E.p);
    await mod.locator('#cv').focus();
    await node(mod, E.p).focus();
    await mod.keyboard.press('Delete');
    const d = delDlg(mod);
    await expect(d).toBeVisible();
    await expect(d).toContainText('되돌리기 — 이 버전을 확정하기 전까지 지운 항목(트리 · 더 보기)에서 같은 id로 되살릴 수 있습니다');
    const keep = d.getByRole('radio', { name: /일반 속성으로 남기기/ });
    await expect(keep, '기본 = 일반 속성으로 남기기').toBeChecked();
    await expect(d.getByRole('radio', { name: /FK.*(함께 )?(지우기|삭제)/ })).not.toBeChecked();
    await d.getByRole('button', { name: '삭제', exact: true }).click();
    await expect(d).toHaveCount(0);
    await expect(node(mod, E.p), '캔버스에서 사라짐').toHaveCount(0);
    await waitSaved(mod);
    // 서버 문서: 맵에서 지우지 않고 지움 표시(시각 · 사람 · 묶음) — 닿은 관계 · 보기 배치가 같은 묶음, 자식 PK는 자식 식별자로 남음
    const st = await readDoc(mod, area, (doc) => {
      const e = entitiesMap(doc).get(E.p);
      const r = relationsMap(doc).get(`r-oh-${RUN}`);
      const ed = e?.get('del') as { at?: string; by?: string; grp?: string } | undefined;
      const rd = r?.get('del') as { grp?: string } | undefined;
      const child = liveItems(doc).entities.find((x) => x.id === E.c);
      return { inMap: !!e, at: !!ed?.at, by: !!ed?.by, grp: ed?.grp ?? null, relGrp: rd?.grp ?? null, childPk: child?.attrs.find((a) => a.id === 'a-h2')?.pk ?? null, live: liveItems(doc).entities.map((x) => x.id) };
    });
    expect(st.inMap, '맵에서 지우지 않음').toBe(true);
    expect(st.at && st.by, '지운 시각 · 사람').toBe(true);
    expect(st.grp, '지움 묶음').toBeTruthy();
    expect(st.relGrp, '닿은 관계가 같은 묶음').toBe(st.grp);
    expect(st.live).not.toContain(E.p);
    expect(st.childPk, '자식 PK는 자식 식별자로 남음(일반 속성으로)').toBe(true);
    // 모델 검증에서 사라짐
    await openModel(mod, area, '&check=1');
    await expect(mod.locator('#pn-check')).toBeVisible();
    // 표준 · 이름 · 구조 묶음에는 없고, 동기화 묶음에는 ‘삭제 — 물리에 반영 대기’로만 남는다(BH-model-501 · 목업 1293 · app.js 2117)
    await expect(mod.locator('#pn-check details:not([data-g="sync"]) [data-ckgo="' + E.p + '"]')).toHaveCount(0);
    const left = mod.locator('#pn-check details[data-g="sync"] tr', { has: mod.locator('[data-ckgo="' + E.p + '"]') });
    await expect(left.filter({ hasText: '엔터티 삭제 — 물리에 반영 대기' }), '동기화 묶음 — 지운 엔터티 한 행').toHaveCount(1);
    for (const t of await left.allInnerTexts()) expect(t, '동기화 묶음 — 그 엔터티의 행은 모두 삭제 대기').toMatch(/삭제 — 물리에 반영 대기/);
    await expect(mod.locator('#pn-check details[data-g="sync"] tr', { hasText: '관계 산출물 → 산출물이력 삭제 — 물리에 반영 대기' }), '함께 지운 관계도 대기').toHaveCount(1);
    // 트리에 ‘지운 항목 1’ 노드 · 더 보기 › 지운 항목 1묶음
    await expandTree(mod);
    await expect(mod.getByRole('treeitem', { name: /지운 항목\s*1/ }), '트리 ‘지운 항목 n’ 노드').toBeVisible();
  });

  test('[BH-model-514] 지운 묶음 목록 — ‘엔터티 삭제 · 산출물’ · 개수 · 지운 때 · 지운 사람 · [되살리기] · [완전히 지우기…] / 편집 역할 없으면(tda) 버튼 없음', async () => {
    await ensureDeleted();
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const pn = mod.locator('#pn-work');
    await expect(pn).toBeVisible();
    // 이 영역에서 지운 것은 512의 엔터티 하나(닿은 관계 하나와 한 묶음)뿐 — 전체 행 1개 · 개수 cnt4(model.html 2423 · 2435) ‘엔터티 1 · 관계 1’ 정확히, 빈 안내 없음(TPG6F27-05)
    await expect(pn.locator('#wk-trash .wk-row'), '지운 묶음 행 전체 1개').toHaveCount(1);
    await expect(pn.locator('#wk-trash .wk-empty')).toHaveCount(0);
    const row = pn.locator('#wk-trash .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('.caption.muted').first(), '개수 = 엔터티 1 · 관계 1').toContainText(/^엔터티 1 · 관계 1( · |$)/);
    await expect(row).toContainText('시험 모델러(외주)');
    await expect(row).toContainText(/\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}|방금/);
    await expect(row.getByRole('button', { name: '되살리기' })).toBeVisible();
    // [완전히 지우기…] 버튼은 아래 fixme 시험으로 뗌(D-091 덧붙임 6 · F-529)
    // 편집 역할 없음(tda) — 더 보기에 ‘지운 항목’ 자체가 없다(목업 model.html 2458 drawMore: t.hidden = … || noEditRole) → [되살리기] · [완전히 지우기…]도 없음
    await openModel(da, area);
    const m2 = await moreMenu(da);
    await expect(m2.getByRole('menuitem', { name: /지운 항목/ }), 'tda — 지운 항목 메뉴 숨김').toHaveCount(0);
    await expect(da.getByRole('button', { name: '되살리기' })).toHaveCount(0);
    await expect(da.getByRole('button', { name: /^완전히 지우기/ })).toHaveCount(0);
  });

  test('[BH-model-514] 지운 묶음 행의 [완전히 지우기…] 버튼(편집 역할)', async () => {
    await ensureDeleted();
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const row = mod.locator('#pn-work #wk-trash .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await expect(row.getByRole('button', { name: /^완전히 지우기/ })).toBeVisible();
  });

  test('[BH-model-515] [되살리기] — 같은 id로 · 함께 지운 관계 · 보기 배치가 돌아옴 · 토스트 ‘<묶음> — n개 항목을 같은 id로 되살렸습니다’ · 실행 취소 한 건', async () => {
    await ensureDeleted();
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const row = mod.locator('#pn-work .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await row.getByRole('button', { name: '되살리기' }).click();
    const t = toast(mod, /엔터티 삭제 · 산출물 — \d+개 항목을 같은 id로 되살렸습니다/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' }), '토스트 [실행 취소](model.html 2477 undoAction)').toBeVisible();
    await expect(node(mod, E.p), '같은 id로 캔버스에').toBeVisible();
    await expect(mod.locator(`#cv g[data-rel="r-oh-${RUN}"]`), '관계도 돌아옴').toHaveCount(1);
    await waitSaved(mod);
    await expect.poll(() => readDoc(mod, area, (d) => ({ e: liveItems(d).entities.some((x) => x.id === E.p), r: liveItems(d).relations.some((x) => x.id === `r-oh-${RUN}`), pos: !!(viewsMap(d).get('all')?.get('pos') as Y.Map<unknown> | undefined)?.get(E.p) })))
      .toEqual({ e: true, r: true, pos: true });
    // 실행 취소 한 건 — 다시 지운 상태
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(node(mod, E.p)).toHaveCount(0);
    await expect(mod.locator(`#cv g[data-rel="r-oh-${RUN}"]`)).toHaveCount(0);
  });

});

/* ═════════════ 3-1. 완전히 지우기 (516) — 자기 영역에서 묶음을 만든다 ═════════════ */
test.describe('지운 항목 완전히 지우기', () => {
  test('[BH-model-516] [완전히 지우기…] — 확인 창(되살릴 수 없음 · 감사) · 창이 열린 동안 저장본이 바뀌면 최신 내용을 다시 보여 주고 멈춤 → 다시 확인하면 묶음 전체(엔터티 · 관계 · 자식 FK · 보기 배치)를 문서에서 없애고 감사', async ({ browser }) => {
    const a2 = await mkArea('G6B07 완전삭제');
    const p = await newPage(browser, 'tmod');
    const P = `e-wp-${RUN}`, C = `e-wc-${RUN}`, R = `r-wpc-${RUN}`;
    await seedDoc(p, a2, (d) => {
      seedEntities(d, [
        { id: P, name: '원본', phys: 'ORGN', desc: '원본을 관리한다', attrs: [A('a-w1', '원본번호', 'ORGN_NO', 'V', 10, { pk: true, nn: true })] },
        { id: C, name: '사본', phys: 'CPY', desc: '사본을 관리한다', attrs: [A('a-w2', '사본번호', 'CPY_NO', 'V', 10, { pk: true, nn: true }), A('a-w3', '원본번호', 'ORGN_NO', 'V', 10)] },
      ]);
      addRelation(d, { id: R, from: P, to: C, kind: 'nonid', name: '베끼다', card: '0n', opt: 'may', fk: [{ child: 'a-w3', parent: 'a-w1' }] });
    });
    // 화면으로 지움 — 자식 FK도 함께(같은 묶음)
    await openModel(p, a2);
    await selectEntity(p, P);
    await node(p, P).focus();
    await p.keyboard.press('Delete');
    const del = p.getByRole('dialog').filter({ hasText: '삭제할까요?' });
    await del.getByRole('radio', { name: /FK.*(함께 )?(지우기|삭제)/ }).check();
    await del.getByRole('button', { name: '삭제', exact: true }).click();
    await waitSaved(p);
    const grpOf = () => readDoc(p, a2, (d) => (entitiesMap(d).get(P)?.get('del') as { grp?: string } | undefined)?.grp ?? null);
    const grp = await grpOf();
    expect(grp, '지운 묶음').toBeTruthy();
    const m = await moreMenu(p);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const row = p.locator('#pn-work .wk-row').filter({ hasText: '원본' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: /^완전히 지우기/ }).click();
    const dlg = p.getByRole('dialog', { name: /완전히 지우기/ });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('되살릴 수 없');
    await expect(dlg).toContainText('이전 확정본');
    await expect(dlg).toContainText('감사 로그');
    // 창이 열린 동안 동료가 저장본을 바꿈 → 누르면 최신 내용을 다시 보여 주고 멈춤(지우지 않음)
    const peer = await newPage(browser, 'tmodin');
    await seedDoc(peer, a2, (d) => attrsOf(d, C)!.get('a-w2')!.set('desc', '그사이 바뀐 설명'));
    await dlg.getByRole('button', { name: /완전히 지우기/ }).last().click();
    await expect(p.getByRole('dialog', { name: /완전히 지우기/ }), '다시 보여 주고 멈춤').toBeVisible();
    expect(await grpOf(), '멈춘 동안은 묶음이 그대로').toBe(grp);
    // 다시 확인 → 묶음 전체 제거
    await p.getByRole('dialog', { name: /완전히 지우기/ }).getByRole('button', { name: /완전히 지우기/ }).last().click();
    await waitSaved(p);
    await expect.poll(() => readDoc(p, a2, (d) => ({
      ent: entitiesMap(d).has(P),
      rel: relationsMap(d).has(R),
      fk: !!attrsOf(d, C)?.has('a-w3'),
    })), { timeout: 20_000 }).toEqual({ ent: false, rel: false, fk: false });
    await expect.poll(async () => (await auditRows(p, '지운 항목 완전히 지우기')).some((x) => x.act === '지운 항목 완전히 지우기')).toBe(true);
    purged = { p: keep(p), area: a2, id: P };
  });
  let purged: { p: Page; area: string; id: string } | null = null;
  // 앞 시험에 이어서 — collab edit/trash.ts가 지운 엔터티의 보기 배치(views.pos)도 없앤다(T-P3-053)
  test('[BH-model-516] 완전히 지운 엔터티의 보기 배치도 문서에서 없앰', async () => {
    expect(purged, '앞 시험의 완전히 지우기').toBeTruthy();
    const { p, area, id } = purged!;
    expect(await readDoc(p, area, (d) => !!(viewsMap(d).get('all')?.get('pos') as Y.Map<unknown> | undefined)?.get(id))).toBe(false);
  });
});

/* ═════════════ 4. 결재 중 — 되살리기 · 가져오기 취소 흐리게 (523) ═════════════ */
test.describe('결재 중 작업본 기록 · 지운 항목', () => {
  test('[BH-model-523] 버전이 결재 중 — [되살리기] 흐리게 + 이유 ‘결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요’(aria-describedby)', async ({ browser }) => {
    const area = await mkArea('G6B07 결재중');
    const mod = await newPage(browser, 'tmod');
    let ids = { p: '', c: '' };
    await seedDoc(mod, area, (d) => {
      ids = cleanModel(d, 'RV');
      seedEntities(d, [{ id: `e-rvx-${RUN}`, name: 'RV지울것', phys: 'RV_DEL', desc: 'RV 지울 엔터티를 관리한다', attrs: [A('a-rvx', 'RV지울번호', 'RV_DEL_NO', 'V', 10, { pk: true, nn: true })] }]);
      addRelation(d, { id: `r-rvx-${RUN}`, from: ids.p, to: `e-rvx-${RUN}`, kind: 'nonid', name: '두다', card: '0n', opt: 'may', fk: [] });
    });
    // 화면으로 하나 지움(지운 항목 1묶음)
    await openModel(mod, area);
    await selectEntity(mod, `e-rvx-${RUN}`);
    await node(mod, `e-rvx-${RUN}`).focus();
    await mod.keyboard.press('Delete');
    await mod.getByRole('dialog').filter({ hasText: '삭제할까요?' }).getByRole('button', { name: '삭제', exact: true }).click();
    await waitSaved(mod);
    await submitApi(mod.request, area, 'G6B07 결재 중 되살리기 시험');
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const btn = mod.locator('#pn-work').getByRole('button', { name: '되살리기' }).first();
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute('aria-disabled', 'true');
    const why = await btn.evaluate((b) => (b.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    expect(why).toContain('결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요');
    // aria-disabled 안내 패턴(장부 결정 · D-070 2): HTML disabled 속성 없이 흐리게 — 키보드로 눌러 이유 토스트(목업 whyNoEdit 2421 · 2437)
    await expect.soft(btn, 'HTML disabled 속성 없음(aria-disabled만)').not.toHaveAttribute('disabled');
    await btn.focus();
    await mod.keyboard.press('Enter');
    await expect(toast(mod, '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요')).toBeVisible();
    await expect(node(mod, `e-rvx-${RUN}`)).toHaveCount(0);
  });
});

/* ═════════════ 5. 처음 표준화 진행 띠 (475 · 492 · 496 · 498) ═════════════ */
test.describe('처음 표준화 진행 띠', () => {
  let area = '';
  let mod: Page;
  const band = (p: Page): Locator => p.getByRole('group', { name: /^처음 표준화 진행/ });
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 진행띠');
    mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => {
      seedEntities(d, [
        // 496: 비대상 규칙(REG_DT · *_TMP)에 맞는 미등록 속성 둘 + 규칙 밖 미등록 속성 하나
        { id: `e-fb-${RUN}`, name: '진행', phys: 'PRGS', desc: '진행을 관리한다', attrs: [
          A('a-f1', '진행번호', 'PRGS_NO', 'V', 10, { pk: true, nn: true }),
          A('a-f2', '등록일시', 'REG_DT', 'D', null, { s: 'unreg' }),
          A('a-f3', '작업임시', 'WORK_TMP', 'V', 10, { s: 'unreg' }),
          A('a-f4', '쿼즈값', 'QZX_VAL', 'V', 10, { s: 'unreg' }),
        ] },
      ]);
    });
  });

  test('[BH-model-498] 띠의 지금 단계에 주 버튼이 있으면 머리 [확정 신청]은 보조 버튼(한 화면에 주 버튼 하나) — 띠를 닫으면 다시 주 버튼', async ({ browser }) => {
    const a2 = await mkArea('G6B07 주버튼');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, a2, (d) => seedEntities(d, [{ id: `e-pb-${RUN}`, name: '주버튼', phys: 'PBTN', desc: '주 버튼을 관리한다', attrs: [A('a-pb1', '주버튼번호', 'PBTN_NO', 'V', 10, { pk: true, nn: true }), A('a-pb2', '쿼즈명', 'QZX_NM', 'V', 10, { s: 'unreg' })] }]));
    await openModel(p, a2, '&flow=1');
    const b = band(p);
    await expect(b).toBeVisible({ timeout: 30_000 });
    await expect(b.locator('.btn.primary'), '띠 지금 단계의 주 버튼').toHaveCount(1);
    await expect(p.locator('#confirm-btn'), '머리 [확정 신청]은 보조').not.toHaveClass(/\bprimary\b/);
    await b.getByRole('button', { name: /닫기|×/ }).last().click();
    await expect(b).toHaveCount(0);
    await expect(p.locator('#confirm-btn'), '띠를 닫으면 다시 주 버튼').toHaveClass(/\bprimary\b/);
  });

  test('[BH-model-496] 비대상 규칙(REG_DT · *_TMP)에 맞는 미준수 속성 — 띠 ③ ‘남은 용어’ · 모델 검증 ‘표준이 아닌 속성’에 세지 않음(규칙 밖 미등록 1건만)', async () => {
    await openModel(mod, area);
    const b = band(mod);
    await expect(b).toBeVisible({ timeout: 30_000 });
    const s3 = b.locator('li').nth(2);
    await expect(s3).toContainText('남은 용어');
    await expect(s3).toContainText('미등록 단어 · 기준 위반 1');
    await openModel(mod, area, '&check=1');
    const pn = mod.locator('#pn-check');
    await expect(pn).toBeVisible();
    const std = pn.locator('details[data-g="std"]');
    await expect(std.locator('tr', { hasText: '진행.쿼즈값' }), '규칙 밖 미등록은 표준이 아닌 속성(막음)').toHaveCount(1);
    await expect(std.locator('tr', { hasText: '진행.등록일시' })).toHaveCount(0);
    await expect(std.locator('tr', { hasText: '진행.작업임시' })).toHaveCount(0);
    await expect(pn.locator('details[data-g="struct"] tr', { hasText: /등록일시|작업임시/ }), '물리 정보 경고로도 세지 않음').toHaveCount(0);
  });

  test('[BH-model-492] 편집 권한 없음(tda) — 단계 버튼 없이 지금 단계 ‘모델러가 처리할 단계’ / 모델러인데 결재 중 — 버튼 흐리게 + 이유 ‘확정 결재 중이라 지금은 바꿀 수 없습니다’(aria-describedby) · 누르면 이유 토스트', async ({ browser }) => {
    const da = await newPage(browser, 'tda');
    await openModel(da, area);
    const b = band(da);
    await expect(b).toBeVisible({ timeout: 30_000 });
    await expect(b.locator('li[aria-current="step"]')).toContainText('모델러가 처리할 단계');
    await expect(b.getByRole('button').filter({ hasNotText: /닫기|×/ })).toHaveCount(0);
    await expect(b.getByRole('link').filter({ hasNotText: '모델 검증 보기' })).toHaveCount(0);
    // 모델러 · 결재 중
    const a2 = await mkArea('G6B07 띠결재중');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, a2, (d) => cleanModel(d, 'FB'));
    await submitApi(p.request, a2, 'G6B07 띠 결재 중 시험');
    await openModel(p, a2);
    const b2 = band(p);
    await expect(b2).toBeVisible({ timeout: 30_000 });
    const dim = b2.locator('[aria-disabled="true"]').first();
    await expect(dim, '버튼이 흐리게').toBeVisible();
    const why = await dim.evaluate((x) => (x.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
    expect(why).toContain('확정 결재 중이라 지금은 바꿀 수 없습니다');
    // aria-disabled 안내 패턴: HTML disabled 없이 흐리게 — 키보드로 눌러 이유 토스트(app.js flowBand 1883 · 1895)
    await expect.soft(dim, 'HTML disabled 속성 없음(aria-disabled만)').not.toHaveAttribute('disabled');
    await dim.focus();
    await p.keyboard.press('Enter');
    await expect(toast(p, '확정 결재 중이라 지금은 바꿀 수 없습니다')).toBeVisible();
  });

  test('[BH-model-475] 띠 [닫기] — 띠가 사라지고 토스트 ‘‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이지 › 환경에서 다시 켤 수 있습니다’ — 이 영역 · 이 사용자에게만 기억', async ({ browser }) => {
    await openModel(mod, area);
    const b = band(mod);
    await expect(b).toBeVisible({ timeout: 30_000 });
    await b.getByRole('button', { name: /닫기|×/ }).last().click();
    await expect(b).toHaveCount(0);
    await expect(toast(mod, '‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이지 › 환경에서 다시 켤 수 있습니다')).toBeVisible();
    await openModel(mod, area);
    await expect(band(mod), '다시 열어도 안 보임').toHaveCount(0);
    // 다른 사용자(tmodin)에게는 그대로
    const other = await newPage(browser, 'tmodin');
    await openModel(other, area);
    await expect(band(other), '다른 사용자에게는 보임').toBeVisible({ timeout: 30_000 });
  });
});

/* ═════════════ 6. 확정 신청 문서 — 사본 · 검사 · 해시 · id (467 · 502 · 468 · 535) ═════════════ */
test.describe('확정 신청 문서', () => {
  let area = '';
  let mod: Page;
  let docId = '';
  let ids = { p: '', c: '' };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 신청문서');
    mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => (ids = cleanModel(d, 'SB')));
  });

  test('[BH-model-535][BH-model-467][BH-model-502] 작업 완료 표시 없이 [확정 신청] — 묻지 않고 신청 · 배지 ‘검토 중’ · 문서에 사본(타입 · 길이 · 소수점 분리, 엔터티 · 속성 id) · 신청 기준 검사(block · warn · rulesVer · struct · std · name · sync) · SHA-256 — 결재 상세도 같은 해시', async () => {
    await openModel(mod, area, '&check=1');
    const pn = mod.locator('#pn-check');
    await expect(pn).toBeVisible();
    // 신청 직전 패널의 경고 수(신청 때 검사값과 대조)
    const atWarn = Number((await pn.locator('[data-mcf="warn"] .n').innerText()).trim());
    await pn.locator('#ck-go').click();
    const cf = mod.locator('#pn-confirm');
    await expect(cf).toBeVisible();
    await expect(mod.getByRole('dialog', { name: /작업 완료/ }), '작업 완료를 묻지 않음(535)').toHaveCount(0);
    // 신청 직전 저장본(마지막 서버 저장 리비전)
    const saved = await readDoc(mod, area, (doc) => liveItems(doc).entities.flatMap((e) => e.attrs.map((a) => ({ e: e.id, id: a.id, name: a.name, phys: a.phys, type: a.type ?? null, len: a.len ?? null, scale: a.scale ?? null }))));
    await cf.locator('#cf-why').fill('G6B07 신청 문서 시험');
    const resP = mod.waitForResponse((r) => r.request().method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname));
    await cf.locator('#cf-go').click();
    const res = await resP;
    expect(res.status(), `신청 — ${await res.text()}`).toBe(201);
    docId = ((await res.json()) as { docId: string }).docId;
    await expect(mod.locator('#ver')).toContainText('검토 중');
    // 535 — 신청 뒤 작성 상태는 작업 완료로 ‘친다’(behaviors model.json 535 · 목업 app.js 704: 잠긴 버전은 기록과 상관없이 done, auto).
    //   서버는 기록(work)을 바꾸지 않고, 판정은 packages/rules workStateOf 한 곳(D-091 덧붙임 6) — 저장된 버전 정보 + 그 판정으로 확인한다.
    const v1 = (await versions(mod.request, area)).find((v) => v.ver === 1)!;
    expect(v1.state, '신청 뒤 버전 상태 = 결재 중').toBe('review');
    expect(workStateOf(v1.work ?? null, { state: 'review', ver: 1 }, saved.length).st, '신청 뒤 작성 상태 = 작업 완료(done)').toBe('done');
    // 문서(결재 상세 API) — 신청 때 검사값을 그때 패널 수와 대조
    const { doc } = await getDoc(mod, docId);
    const d = doc as unknown as { snapshotHash?: string; check?: Record<string, unknown> | null };
    expect(d.snapshotHash ?? '', 'SHA-256 해시').toMatch(/^(sha256:)?[0-9a-f]{64}$/);
    const ck = d.check ?? {};
    expect(ck, '신청 때 검사 = 그때 패널(막음 0 · 경고 n) · rulesVer').toEqual(expect.objectContaining({ block: 0, warn: atWarn, rulesVer: expect.any(Number) }));
    for (const g of ['struct', 'std', 'name', 'sync']) expect.soft(ck[g], `check.${g} = { block, warn }`).toEqual(expect.objectContaining({ block: expect.any(Number), warn: expect.any(Number) }));
    // 사본 = 마지막 저장 리비전 — 속성마다 id · 이름 · 컬럼 · 타입 · 길이 · 소수점이 저장본과 같음
    const items = await mod.request.get(`/api/v1/approvals/${docId}/snapshot/items?limit=100`);
    expect(items.status(), `제출 사본 항목 — ${await items.text()}`).toBe(200);
    const snap = ((await items.json()) as { items: Array<Record<string, unknown>> }).items;
    for (const a of saved) {
      const it = snap.find((x) => x.attrId === a.id);
      expect(it, `사본에 속성 ${a.id}`).toBeTruthy();
      expect({ entityId: it!.entityId, attr: it!.attr, column: it!.column, type: it!.type, len: it!.len ?? null, scale: it!.scale ?? null }, `사본 ${a.id} = 저장본`).toEqual({ entityId: a.e, attr: a.name, column: a.phys, type: a.type, len: a.len, scale: a.scale });
    }
    expect(snap.length, '사본 속성 수 = 저장본 속성 수').toBe(saved.length);
    // 같은 사본 해시 — 결재 상세 · DDL(결재 중 사본) · 산출물(준수율)
    const h = (d.snapshotHash ?? '').replace(/^sha256:/, '');
    const ddl = (await (await mod.request.get(`/api/v1/areas/${area}/ddl?basis=review`)).json()) as { basis?: { snapshotHash?: string | null } };
    expect((ddl.basis?.snapshotHash ?? '').replace(/^sha256:/, ''), 'DDL 기준 사본 해시').toBe(h);
    const cmp = await (await mod.request.get(`/api/v1/areas/${area}/compliance?basis=review`)).text();
    expect(cmp, '산출물(준수율) 기준 사본 해시').toContain(h);
    await mod.goto(`/approvals?doc=${docId}`);
    // 결재 상세의 내용 해시는 숨김 칸(목업 approvals.html 520 ‘<span hidden>내용 해시 …’) — 보임이 아니라 그 칸의 값으로 대조
    await expect(mod.locator('[data-hash]').first(), '결재 상세 화면 — 내용 해시').toContainText(h.slice(0, 12), { timeout: 20_000 });
  });

  test('[BH-model-502] 제출 사본에 물리 모델(pm)을 함께 넣음', async () => {
    expect(docId, '앞 시험의 확정 신청 문서').toBeTruthy();
    expect(JSON.stringify(await (await mod.request.get(`/api/v1/areas/${area}/versions/1/snapshot`)).json()), '사본의 물리 모델 pm').toMatch(/"pm"/);
  });

  test('[BH-model-502] 물리 반영 대기가 있는 작업본 — 신청 기준 검사에서 동기화는 막음(편집 중 경고) · 신청하지 않음', async ({ browser }) => {
    const a2 = await mkArea('G6B07 동기화신청');
    const p = await newPage(browser, 'tmod');
    let ids3 = { p: '', c: '' };
    await seedDoc(p, a2, (d) => (ids3 = cleanModel(d, 'SY')));
    await openModel(p, a2);
    await waitSaved(p);
    await waitBasis(p, a2);
    // 연 뒤의 논리 변경(타입 길이) — 물리에 반영하지 않음 → 편집 중 경고, 신청에서는 막음
    await seedDoc(p, a2, (d) => attrsOf(d, ids3.c)!.get('a-SYc1')!.set('len', 20));
    await openModel(p, a2, '&check=1');
    const pn = p.locator('#pn-check');
    await expect(pn.locator('details[data-g="sync"] tr', { hasText: 'SY자식.SY자식번호' }), '동기화 묶음에 대기 항목(편집 중 경고)').toHaveCount(1);
    const r = await submitRaw(p.request, a2, 'G6B07 동기화 대기 신청');
    expect(r.status, `동기화 대기는 신청 막음 — ${r.text.slice(0, 300)}`).toBe(422);
    expect(r.text).toMatch(/syncPend|물리에 반영 대기/);
  });

  test('[BH-model-468] 엔터티 · 속성은 다시 쓰이지 않는 id로 저장 · 제출 사본에 그대로 — 화면에서 새로 만든 속성도 id를 갖고, 논리명 · 물리명을 함께 바꿔도 같은 속성으로 짝지어짐', async ({ browser }) => {
    const a2 = await mkArea('G6B07 id');
    const p = await newPage(browser, 'tmod');
    let ids2 = { p: '', c: '' };
    await seedDoc(p, a2, (d) => (ids2 = cleanModel(d, 'ID')));
    // 화면으로 속성 하나 추가
    await openModel(p, a2);
    await selectEntity(p, ids2.c);
    await p.keyboard.press('Enter');
    const inp = p.getByRole('combobox', { name: '속성 이름' });
    await expect(inp).toBeVisible();
    await inp.fill('비고내용');
    const raw = p.getByRole('listbox', { name: '용어 제안' }).getByRole('option').filter({ hasText: '그대로 입력' });
    if (await raw.count()) await raw.first().dispatchEvent('mousedown');
    else await inp.press('Enter');
    await p.keyboard.press('Escape');
    await waitSaved(p);
    const added = await readDoc(p, a2, (d) => liveItems(d).entities.find((e) => e.id === ids2.c)?.attrs.find((a) => a.name === '비고내용')?.id ?? '');
    expect(added, '새 속성 id').toMatch(/\S{8,}/);
    // 확정 신청 → 사본에 그 id 그대로
    // 미등록 단어라 표준 예외(사유)로 — 신청 막음만 풀고 id는 그대로
    await seedDoc(p, a2, (d) => { const a = attrsOf(d, ids2.c)!.get(added)!; a.set('desc', '비고 내용을 적는다'); a.set('phys', 'RMK_CN'); a.set('s', 'ex'); a.set('exReason', 'G6B07 시험 — 표준 예외'); });
    const doc1 = await submitApi(p.request, a2, 'G6B07 id 1차');
    const t1 = await (await p.request.get(`/api/v1/approvals/${doc1}/snapshot/items?limit=50`)).text();
    expect(t1).toContain(added);
    expect(t1).toContain(ids2.p);
    // 승인 → 확정본, 다음 작업 버전에서 논리명 · 물리명을 함께 바꿈 → 비교는 같은 id 행의 ‘변경’ 1건(삭제 + 추가 아님)
    expect(await approveAllModel(p.request, doc1), '확정').toBe('done');
    // D-070 1 — 다음 작업 버전은 자동으로 생기지 않는다: 확정본 v1에서 명시적으로 연다(modelVersionsStartNext)
    const nx = await p.request.post(`/api/v1/areas/${a2}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `다음 버전 시작 응답 ${nx.status()} ${(await nx.text()).slice(0, 200)}`).toContain(nx.status());
    const nxb = (await nx.json()) as { ver: number; baseVer: number; state: string; created: boolean };
    expect(nxb.ver, '다음 작업 버전 = v2').toBe(2);
    expect(nxb.state).toBe('edit');
    expect(nxb.created, '201이면 새로 만듦 · 200이면 이미 열린 것').toBe(nx.status() === 201);
    expect((await versions(p.request, a2)).some((v) => v.state === 'edit' && v.ver === 2), '목록에 v2 작업 버전').toBe(true);
    const oldPhys = await readDoc(p, a2, (d) => liveItems(d).entities.find((e) => e.id === ids2.c)!.attrs.find((a) => a.id === added)!.phys);
    expect(oldPhys, '바꾸기 전 물리명').toBeTruthy();
    await seedDoc(p, a2, (d) => { const a = attrsOf(d, ids2.c)!.get(added)!; a.set('name', '비고설명'); a.set('phys', 'RMK_DESC'); });
    await openModel(p, a2);
    await waitSaved(p);
    const doc2 = await submitApi(p.request, a2, 'G6B07 id 2차');
    const ch = await (await p.request.get(`/api/v1/approvals/${doc2}/snapshot/items?changed=true&limit=50`)).json() as { items: Array<Record<string, unknown>> };
    const mine = ch.items.filter((x) => x.attrId === added);
    expect(mine.length, '같은 id로 짝지어진 행 1건').toBe(1);
    const row = mine[0]!;
    const kind = Object.entries(row).find(([k, v]) => /^(op|change|changeKind|diff|kind|status)$/.test(k) && typeof v === 'string')?.[1];
    expect(kind, `변경 종류 칸(행 ${JSON.stringify(row).slice(0, 300)})`).toMatch(/^(mod|modified|change|changed|update|updated|변경|바뀜)$/);
    const js = JSON.stringify(row);
    expect(js, '바꾼 뒤 이름').toContain('비고설명');
    expect(js, '바꾼 뒤 컬럼').toContain('RMK_DESC');
    expect(js, '바꾸기 전 이름(전 → 후)').toContain('비고내용');
    expect(js, '바꾸기 전 컬럼(전 → 후)').toContain(oldPhys);
    // ALTER DDL — 같은 컬럼의 이름 바꾸기(삭제 + 추가 아님)
    const ddl = (await (await p.request.get(`/api/v1/areas/${a2}/ddl?basis=review&preset=alter`)).json()) as { sql?: string };
    const sql = ddl.sql ?? '';
    expect(sql, 'ALTER DDL — RENAME COLUMN').toMatch(new RegExp(`RENAME\\s+COLUMN\\s+"?${oldPhys}"?\\s+TO\\s+"?RMK_DESC"?`, 'i'));
    expect(sql, '삭제 + 추가가 아님').not.toMatch(new RegExp(`DROP\\s+(COLUMN\\s+)?\\(?"?${oldPhys}"?`, 'i'));
  });
});

/* ═════════════ 7. 논리 변경 대기 · 물리에 반영 (500 · 501 · 508) ═════════════ */
test.describe('논리 변경 대기 · 물리에 반영', () => {
  const E = { m: `e-sm-${RUN}` };
  /** 시험마다 자기 영역 — 엔터티 하나를 넣고 열어 물리 기준을 잡은 뒤 논리 변경 셋(바꿈 · 지움 · 추가)을 직접 만든다(F-676 — 앞 시험에 기대지 않음) */
  async function prepare(browser: Browser, label: string): Promise<{ area: string; p: Page }> {
    const area = await mkArea(label);
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => seedEntities(d, [{ id: E.m, name: '계약', phys: 'CTRT', desc: '계약을 관리한다', attrs: [A('a-s1', '계약번호', 'CTRT_NO', 'V', 10, { pk: true, nn: true }), A('a-s2', '계약금액', 'CTRT_AMT', 'N', 15), A('a-s3', '계약메모', 'CTRT_MEMO', 'V', 200)] }]));
    await openModel(p, area);
    await physView(p);
    await waitSaved(p);
    await seedDoc(p, area, (d) => {
      const at = attrsOf(d, E.m)!;
      at.get('a-s2')!.set('len', 20);
      at.get('a-s3')!.set('del', { at: new Date().toISOString(), by: 'tmod', grp: `g-${RUN}` });
      addAttr(d, E.m, A('a-s4', '계약일자', 'CTRT_DT', 'D', null));
    });
    return { area, p };
  }
  /** 작업본 DDL(미리보기) — 물리 보기와 같은 ‘마지막 반영 모델’ */
  async function workSql(p: Page, area: string): Promise<string> {
    const r = await p.request.get(`/api/v1/areas/${area}/ddl?basis=work`);
    expect(r.status(), `작업본 DDL — ${(await r.text()).slice(0, 200)}`).toBe(200);
    return ((await r.json()) as { sql: string }).sql;
  }
  const colRow = (p: Page, phys: string): Locator => node(p, E.m).locator('[data-a]').filter({ hasText: phys });
  /** 물리 보기로(보기 전환 Alt+2 — 목업 2196 ~ 2203) */
  async function physView(p: Page): Promise<void> {
    await p.locator('#cv').focus();
    await p.keyboard.press('Alt+2');
  }
  const ban = (p: Page): Locator => p.locator('.cv-banner').getByText(/논리 변경 \d+건 대기/).locator('xpath=ancestor::*[contains(@class,"banner")][1]');

  test('[BH-model-508][BH-model-501] 물리에 반영하지 않은 논리 변경(바꿈 · 지움 · 추가) — 물리 보기 · 작업본 DDL은 마지막 반영 모델(바꾼 컬럼 반영 전 값 · 지운 컬럼 ‘삭제 대기’ · 추가 컬럼 없음) · [변경 보기] → 동기화 묶음 제목(summary)에 초점 · ‘물리에 반영 대기 n건’', async ({ browser }) => {
    const { area, p } = await prepare(browser, 'G6B07 물리대기');
    await expect(ban(p)).toBeVisible({ timeout: 20_000 });
    await expect(ban(p)).toContainText('논리 변경 3건 대기');
    // 508 — 물리 보기 상자
    await expect(colRow(p, 'CTRT_AMT'), '바꾼 컬럼은 반영 전 값(15)').toContainText('15');
    await expect(colRow(p, 'CTRT_AMT')).not.toContainText('20');
    await expect(colRow(p, 'CTRT_MEMO'), '지운 컬럼은 ‘삭제 대기’').toContainText('삭제 대기');
    await expect(colRow(p, 'CTRT_DT'), '추가한 컬럼은 아직 없음').toHaveCount(0);
    // 작업본 DDL(반영 전 값)은 아래 ‘작업본 DDL’ 시험에서 본다
    // 501 — [변경 보기]
    await ban(p).getByRole('button', { name: '변경 보기' }).click();
    const pn = p.locator('#pn-check');
    await expect(pn).toBeVisible();
    const sync = pn.locator('details[data-g="sync"]');
    await expect(sync.locator('summary')).toContainText('신청 때');
    await expect(sync).toContainText('물리에 반영 대기 3건');
    await expect(sync).toContainText('물리 보기 · 작업본 DDL은 마지막 [물리에 반영] 모델입니다');
    await expect(sync.locator('tr', { hasText: '계약.계약금액' })).toContainText('물리에 반영 대기');
    await expect(pn.locator('.banner', { hasText: '게이트 A' }), '게이트 A 안내 없이').toHaveCount(0);
    await expect(sync.locator('summary'), '초점 = 동기화 묶음 제목(summary)').toBeFocused();
  });

  test('[BH-model-500] [물리에 반영] — 물리 보기 · 작업본 DDL이 지금 논리로(바꿈 · 지움 · 추가 모두) · 띠 사라짐 · 토스트 ‘논리 변경 3건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다’ · [실행 취소] → 반영 전으로 · 다시 대기', async ({ browser }) => {
    const { area, p } = await prepare(browser, 'G6B07 물리반영');
    await expect(ban(p)).toBeVisible({ timeout: 20_000 });
    await ban(p).getByRole('button', { name: '물리에 반영' }).click();
    const t = toast(p, '논리 변경 3건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다');
    await expect(t).toBeVisible();
    await expect(ban(p)).toHaveCount(0);
    // 반영 뒤 — 물리 보기 · 작업본 DDL = 지금 논리
    await expect(colRow(p, 'CTRT_AMT')).toContainText('20');
    await expect(colRow(p, 'CTRT_MEMO'), '지운 컬럼이 빠짐').toHaveCount(0);
    await expect(colRow(p, 'CTRT_DT'), '추가 컬럼이 생김').toHaveCount(1);
    const sql = await workSql(p, area);
    expect(sql).toMatch(/CTRT_AMT\s+NUMBER\(20\)/);
    expect(sql).not.toContain('CTRT_MEMO');
    expect(sql).toContain('CTRT_DT');
    // 실행 취소 — 반영 전으로 · 다시 대기(작업본 DDL은 아래 시험)
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(ban(p), '되돌리면 다시 대기').toBeVisible();
    await expect(colRow(p, 'CTRT_AMT')).toContainText('15');
    await expect(colRow(p, 'CTRT_DT')).toHaveCount(0);
  });

  test('[BH-model-508][BH-model-500] 작업본 DDL = 마지막 반영 모델 — 반영 전 값 · [실행 취소] 뒤에도 반영 전 값', async ({ browser }) => {
    const { area, p } = await prepare(browser, 'G6B07 물리DDL');
    await expect(ban(p)).toBeVisible({ timeout: 20_000 });
    let sql = await workSql(p, area);
    expect(sql).toMatch(/CTRT_AMT\s+NUMBER\(15\)/);
    expect(sql).toContain('CTRT_MEMO');
    expect(sql).not.toContain('CTRT_DT');
    await ban(p).getByRole('button', { name: '물리에 반영' }).click();
    const t = toast(p, '논리 변경 3건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다');
    await expect(t).toBeVisible();
    sql = await workSql(p, area);
    expect(sql).toMatch(/CTRT_AMT\s+NUMBER\(20\)/);
    expect(sql).not.toContain('CTRT_MEMO');
    expect(sql).toContain('CTRT_DT');
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(ban(p), '되돌리면 다시 대기').toBeVisible();
    sql = await workSql(p, area);
    expect(sql).toMatch(/CTRT_AMT\s+NUMBER\(15\)/);
    expect(sql).not.toContain('CTRT_DT');
  });
});

/* ═════════════ 8. 가져오기 취소 (517 · 518) ═════════════ */
test.describe('가져오기 취소', () => {
  let area = '';
  let mod: Page;
  let modApi: APIRequestContext;
  const rows = (p: string): DefRow[] => [
    { table_name: `${p}_DEPT`, table_logical_name: '부서', table_description: '부서를 관리한다', column_name: 'DEPT_CD', column_logical_name: '부서코드', column_description: '부서 코드', data_type: 'VARCHAR2', length: '10', pk_yn: 'Y', required: 'Y' } as DefRow,
    { table_name: `${p}_EMP`, table_logical_name: '사원', table_description: '사원을 관리한다', column_name: 'EMP_NO', column_logical_name: '사원번호', column_description: '사원 번호', data_type: 'VARCHAR2', length: '10', pk_yn: 'Y', required: 'Y' } as DefRow,
  ];
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    mod = await newPage(browser, 'tmod');
    modApi = await apiAs(BASE, 'tmod');
    apis.push(modApi);
    const up = await modApi.post(`/api/v1/systems/${SYS}/model-imports`, {
      headers: { 'idempotency-key': randomUUID() },
      multipart: { target: 'new_area', areaName: `G6B07 가져오기 ${RUN}`, file: { name: `g6b07-${RUN}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows(`G7${RUN}`)) } },
    });
    expect(up.status(), `가져오기 올리기 — ${await up.text()}`).toBe(202);
    const { id } = (await up.json()) as { id: string };
    let b = { status: '', rev: 0, areaId: null as string | null };
    await expect.poll(async () => (b = ((await (await modApi.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch).status, { timeout: 180_000 }).toBe('ready');
    const plan = (await (await modApi.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
    const c = await modApi.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq: plan.planSeq } });
    expect(c.status(), `가져오기 반영 — ${await c.text()}`).toBe(200);
    b = ((await (await modApi.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
    area = b.areaId!;
    expect(area).toBeTruthy();
  });

  test('[BH-model-517] 취소하지 않은 가져오기 묶음 — 머리 띠 ‘<가져오기> — 엔터티 n개가 남아 있습니다(파일). 잘못 가져왔으면 …’ + [가져오기 취소] · [닫기](닫으면 안내) · 더 보기 ‘가져오기 취소(시각 · n개)…’ / 조회 전용(tda)은 띠 없음', async ({ browser }) => {
    await openModel(mod, area);
    const b = mod.locator('.cv-banner').getByText(/엔터티 2개가 남아 있습니다/).locator('xpath=ancestor::*[contains(@class,"banner")][1]');
    await expect(b).toBeVisible({ timeout: 20_000 });
    await expect(b).toContainText(`(g6b07-${RUN}.xlsx)`);
    await expect(b).toContainText('잘못 가져왔으면 이 가져오기가 만든 것만 되돌릴 수 있습니다 — 이 버전 확정 전까지, 다른 편집을 한 뒤에도.');
    await expect(b.getByRole('button', { name: /^가져오기 취소/ })).toBeVisible();
    const m = await moreMenu(mod);
    await expect(m.getByRole('menuitem', { name: /^가져오기 취소\(.+ · 2개\)…/ })).toBeVisible();
    await mod.keyboard.press('Escape');
    await b.getByRole('button', { name: '닫기' }).click();
    await expect(b).toHaveCount(0);
    await expect(toast(mod, '더 보기 › 가져오기 취소에서 언제든 할 수 있습니다')).toBeVisible();
    const da = await newPage(browser, 'tda');
    await openModel(da, area);
    await expect(da.getByText(/엔터티 2개가 남아 있습니다/), '조회 전용은 띠 없음').toHaveCount(0);
  });

  test('[BH-model-518] [가져오기 취소] 창 — 가져온 그대로 줄은 기본 고름 · 가져온 뒤 고친 줄은 기본 남김 · 첫 클릭 ‘한 번 더 눌러 가져오기 취소’ · 두 번째에 고른 id만 지운 항목으로(나머지 유지) · 감사 ‘모델 엑셀 가져오기 취소’', async () => {
    // 가져온 엔터티 둘 — 사원(EMP)은 가져온 뒤 고침
    const ids = await readDoc(mod, area, (d) => Object.fromEntries(liveItems(d).entities.map((e) => [e.phys.endsWith('_EMP') ? 'emp' : 'dept', e.id]))) as { emp: string; dept: string };
    expect(ids.emp && ids.dept, '가져온 엔터티 둘').toBeTruthy();
    await seedDoc(mod, area, (d) => entitiesMap(d).get(ids.emp)!.set('desc', '가져온 뒤 고친 사원 정의'));
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /^가져오기 취소/ }).click();
    const dlg = mod.getByRole('dialog', { name: /가져오기 취소/ });
    await expect(dlg).toBeVisible();
    const rowOf = (name: string) => dlg.locator('label, tr, li').filter({ hasText: name }).filter({ has: mod.getByRole('checkbox') }).first();
    await expect(rowOf('부서').getByRole('checkbox'), '가져온 그대로 — 기본 고름').toBeChecked();
    await expect(rowOf('사원'), '가져온 뒤 고침 표시').toContainText('가져온 뒤 고침');
    await expect(rowOf('사원').getByRole('checkbox'), '가져온 뒤 고침 — 기본 남김').not.toBeChecked();
    await dlg.getByRole('button', { name: /가져오기 취소/ }).last().click();
    await expect(dlg.getByRole('button', { name: '한 번 더 눌러 가져오기 취소' })).toBeVisible();
    expect(await liveIds(), '첫 클릭에는 아무것도 지우지 않음').toEqual([ids.dept, ids.emp].sort());
    await dlg.getByRole('button', { name: '한 번 더 눌러 가져오기 취소' }).click();
    await expect(toast(mod, /가져오기 취소/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(liveIds, { timeout: 20_000, message: '고른 부서만 지움 · 사원 유지' }).toEqual([ids.emp]);
    expect(await readDoc(mod, area, (d) => ({ dept: !!entitiesMap(d).get(ids.dept)?.get('del'), emp: !!entitiesMap(d).get(ids.emp)?.get('del') })), '지운 항목으로(맵에 남고 지움 표시)').toEqual({ dept: true, emp: false });
    await expect.poll(async () => (await auditRows(mod, '모델 엑셀 가져오기 취소')).some((x) => x.act === '모델 엑셀 가져오기 취소')).toBe(true);
    async function liveIds(): Promise<string[]> { return readDoc(mod, area, (d) => liveItems(d).entities.map((e) => e.id).sort()); }
  });
});

/* ═════════════ 9. 시점 비교 — 전체 되돌리기 (522) ═════════════ */
test.describe('시점 비교 · 전체 되돌리기', () => {
  test('[BH-model-522] [전체 되돌리기…] — 두 번 확인 뒤 남이 바꾼 항목까지 모두 되돌림 · 감사 ‘작업본 전체 되돌리기’', async ({ browser }) => {
    const area = await mkArea('G6B07 전체되돌리기');
    const mod = await newPage(browser, 'tmod');
    const peer = await newPage(browser, 'tmodin');
    await openModel(mod, area);
    await seedDoc(mod, area, (d) => seedEntities(d, [{ id: `e-rb-${RUN}`, name: '되돌림', phys: 'RBK', desc: '되돌림을 관리한다', attrs: [A('a-rb1', '되돌림번호', 'RBK_NO', 'V', 10, { pk: true, nn: true })] }]));
    await openModel(mod, area);
    await waitSaved(mod);
    await expect(node(mod, `e-rb-${RUN}`)).toBeVisible({ timeout: 20_000 });
    // 작업본 기록 — 첫 시점이 생길 때까지
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: '작업본 기록' }).click();
    const pn = mod.locator('#pn-work');
    await expect(pn).toBeVisible();
    const tab = pn.getByRole('tab', { name: /작업본 시점/ });
    if (await tab.count()) await tab.click();
    const cps = pn.locator('#wk-cps .wk-row').filter({ has: mod.getByRole('button', { name: /^비교/ }) });
    await expect(cps.first(), '작업본 시점').toBeVisible({ timeout: 30_000 });
    // 시점 행 [비교] → [전체 되돌리기…] → 두 번 확인
    const restoreAll = async (row: Locator) => {
      await row.getByRole('button', { name: /비교/ }).click();
      const all = mod.locator('#cp-all');
      await expect(all).toBeVisible();
      await all.click();
      // 정확 일치 — 되돌리기 직전 시점의 비교 창 이름에도 ‘전체 되돌리기’가 든다(‘작업본 전체 되돌리기 전’)
      const c1 = mod.getByRole('dialog', { name: '전체 되돌리기', exact: true });
      await expect(c1).toBeVisible();
      // 확인 버튼 이름은 행 문장에 없다 — 창의 마지막(확인) 버튼
      await c1.getByRole('button').last().click();
      // 두 번째 확인
      const c2 = mod.getByRole('dialog').filter({ hasNotText: /^$/ }).last();
      await expect(c2, '두 번째 확인').toBeVisible();
      await expect(c2).not.toHaveAccessibleName('전체 되돌리기');
      await c2.getByRole('button').last().click();
      await expect(toast(mod, /전체 되돌리기/)).toBeVisible({ timeout: 20_000 });
    };
    // 준비(TPG6F36-02): ‘하루 첫 저장’ 시점은 e-rb를 그리기 전(빈 작업본 — apps/collab doc-ctl.ts 552)이라 그리로 되돌리면 두 화면이 비어도 통과한다.
    //   한 번 되돌려 e-rb가 든 ‘되돌리기 직전’ 시점을 만들고, 본 단언은 그 시점으로 되돌린다(빈 상태로는 통과하지 않음).
    await restoreAll(cps.filter({ hasText: '하루 첫 저장' }).first());
    await expect(node(mod, `e-rb-${RUN}`), '준비 — 빈 작업본으로').toHaveCount(0);
    await toast(mod, /전체 되돌리기/).waitFor({ state: 'detached', timeout: 15_000 }).catch(() => undefined);
    const target = cps.filter({ hasText: '되돌리기 직전' });
    await expect(target, '되돌리기 직전 시점').toHaveCount(1, { timeout: 30_000 });
    // 복원 전에 선택한 시점의 기대 상태를 서버에서 확정(GET 시점 스냅샷) — 엔터티 · 속성 이름이 있어야 한다
    type Snap = { entities: Array<{ id: string; name: string; attrs: Array<{ name: string }> }> };
    const ver = await editVer(mod, area);
    const cpList = (await (await mod.request.get(`/api/v1/areas/${area}/versions/${ver}/checkpoints`)).json()) as { items: Array<{ id: string; kind: string }> };
    const cpBr = cpList.items.filter((c) => c.kind === 'before_restore');
    expect(cpBr.length, '되돌리기 직전 시점 하나').toBe(1);
    const cpRes = await mod.request.get(`/api/v1/areas/${area}/versions/${ver}/checkpoints/${cpBr[0]!.id}`);
    expect(cpRes.ok(), '시점 스냅샷').toBe(true);
    const want = ((await cpRes.json()) as { snapshot: Snap }).snapshot.entities;
    expect(want.map((e) => ({ id: e.id, name: e.name, attrs: e.attrs.map((a) => a.name) })), '선택한 시점 = e-rb(되돌림 · 되돌림번호)만').toEqual([{ id: `e-rb-${RUN}`, name: '되돌림', attrs: ['되돌림번호'] }]);
    // 동료가 엔터티 하나를 더함
    await seedDoc(peer, area, (d) => seedEntities(d, [{ id: `e-rb2-${RUN}`, name: '동료추가', phys: 'PEER', desc: '동료 추가를 관리한다', attrs: [A('a-rb2', '동료번호', 'PEER_NO', 'V', 10, { pk: true, nn: true })] }]));
    await expect(node(mod, `e-rb2-${RUN}`)).toBeVisible({ timeout: 20_000 });
    // 동료는 이 모델을 연 채로 있음(공동 편집자)
    await openModel(peer, area);
    await expect(node(peer, `e-rb2-${RUN}`)).toBeVisible({ timeout: 20_000 });
    await expect(node(peer, `e-rb-${RUN}`), '되돌리기 전 동료 화면에 e-rb 없음').toHaveCount(0);
    await restoreAll(target);
    // 두 화면을 각각 선택한 시점 값과 대조 — 엔터티 집합 · 이름 · 속성 이름, 남이 더한 e-rb2는 없음
    // 동료에게 알림 ‘<모델> v1 — 작업본 전체 되돌리기’(목업 model.html 2582 pushNotif)는 아래에서 — F-811 되살림(T-P3-707)
    for (const [p, who] of [[mod, '내 화면'], [peer, '동료 화면']] as const) {
      await expect(node(p, `e-rb2-${RUN}`), `${who} — 남이 바꾼 항목까지 되돌림`).toHaveCount(0, { timeout: 20_000 });
      await expect(p.locator('#cv [id^="n-"]'), `${who} — 엔터티 수 = 시점`).toHaveCount(want.length, { timeout: 20_000 });
      for (const e of want) {
        await expect(node(p, e.id), `${who} — ${e.name}`).toBeVisible();
        // 제목 요소 · 속성 이름 요소를 따로 찾아 정확한 글자로 대조(TPG6F36-R1-02 — 노드 전체 글자 포함 검사는 ‘되돌림번호’만으로 통과함)
        await expect(node(p, e.id).locator('.nh .title'), `${who} — 엔터티 제목`).toHaveText(e.name);
        await expect
          .poll(async () => (await node(p, e.id).locator('.ar[data-a] > .n').allTextContents()).map((t) => t.trim()).sort(), { message: `${who} — ${e.name} 속성 이름` })
          .toEqual(e.attrs.map((a) => a.name).sort());
      }
    }
    await expect.poll(async () => (await auditRows(mod, '작업본 전체 되돌리기')).filter((x) => x.act === '작업본 전체 되돌리기').length).toBeGreaterThanOrEqual(2);
    // 알림 — 그때 접속해 있던 공동 편집자(동료)에게 하나. 첫 되돌리기(준비) 때는 동료가 이 모델을 열지 않았다. 되돌린 본인에게는 없음
    const title = `G6B07 전체되돌리기 ${RUN} v${ver} — 작업본 전체 되돌리기`;
    await peer.locator('#btn-bell').click();
    const got = peer.getByRole('dialog', { name: '알림', exact: true }).locator('.ni').filter({ hasText: title });
    await expect(got, '동료의 알림').toHaveCount(1, { timeout: 20_000 });
    await expect(got).toHaveClass(/unread/);
    await expect(got.locator('.m')).toContainText('시험 모델러(외주) · ‘');
    await expect(got.locator('.m')).toContainText('시점으로');
    const mine = await mod.request.get('/api/v1/notifications?limit=50');
    expect(mine.status()).toBe(200);
    expect(((await mine.json()) as { items: Array<{ title: string }> }).items.filter((x) => x.title === title), '되돌린 본인에게는 없음').toEqual([]);
  });
});

/* ═════════════ 10. 사전에서 삭제된 용어 (536 · 537) ═════════════ */
test.describe('사전에서 삭제된 용어', () => {
  test('[BH-model-536][BH-model-537] 삭제된 용어를 쓰는 표준 속성 — 작업 버전: ‘연결 끊김’(툴팁) · 상세 설명 · 미준수 · 모델 검증 막음 ‘표준 연결 끊김 …’ / 결재 중 사본: 그대로 + ‘당시 표준 · 지금 삭제됨’', async ({ browser }) => {
    const mod = await newPage(browser, 'tmod');
    // 사전의 용어 하나(공통표준 아닌 기관 용어 우선)
    // 기관 용어 하나를 사전 신청(단어 + 용어 추가 → 결재선 끝까지 승인)으로 만든다 — 공통 표준은 기관에서 지울 수 없음
    type Hit = { id: string; name: string; abbr: string; ver: number; status: string; src: string; kind: string };
    const doms = ((await (await mod.request.get(`/api/v1/dictionary/search?kind=domain&limit=5`)).json()) as { items: Hit[] }).items;
    expect(doms.length, '도메인').toBeGreaterThan(0);
    const w = `지비${RUN.slice(0, 3)}`, ab = `ZBX${RUN.slice(0, 3)}`;
    await approveAll(await dictReq('G6B07 용어 추가', [
      { key: 'w1', kind: 'word', op: 'add', name: w, abbr: ab },
      { key: 't1', kind: 'term', op: 'add', name: w, abbr: ab, dom: doms[0]!.name, parts: [w] },
    ]));
    const s = await mod.request.get(`/api/v1/dictionary/search?kind=term&q=${encodeURIComponent(w)}&limit=10`);
    expect(s.status(), `용어 검색 — ${await s.text()}`).toBe(200);
    const terms = ((await s.json()) as { items: Hit[] }).items.filter((x) => x.kind === 'term' && x.name === w);
    const t = terms[0];
    expect(t, '기관 용어(공통 표준은 기관에서 바꿀 수 없음)').toBeTruthy();
    if (!t) return;
    // 결재 중 사본용 영역(신청) · 작업 버전용 영역
    const aSnap = await mkArea('G6B07 끊김사본');
    const aWork = await mkArea('G6B07 끊김작업');
    for (const a of [aSnap, aWork]) {
      await seedDoc(mod, a, (d) => {
        const ids = cleanModel(d, a === aSnap ? 'GS' : 'GW');
        addAttrTo(d, ids.c, { id: `a-term-${a === aSnap ? 's' : 'w'}`, name: t.name, phys: t.abbr, type: 'V', len: 10, s: 'ok', term: t.id, desc: `${t.name} 값입니다` });
      });
    }
    const docId = await submitApi(mod.request, aSnap, 'G6B07 끊김 사본');
    // 삭제 전 — 사본의 그 속성 전체 · 작업 버전 준수율(미준수 수)
    const snapItem = async () => ((await (await mod.request.get(`/api/v1/approvals/${docId}/snapshot/items?limit=100`)).json()) as { items: Array<Record<string, unknown>> }).items.find((x) => x.attrId === 'a-term-s');
    const before = await snapItem();
    expect(before, '사본에 그 속성').toBeTruthy();
    const comp = async () => (await (await mod.request.get(`/api/v1/areas/${aWork}/compliance?basis=work`)).json()) as { bad: number; gone: number; tot: number };
    const c0 = await comp();
    // 용어 삭제(사전 신청 → 결재선 끝까지 승인)
    await approveAll(await dictReq('G6B07 용어 삭제', [{ key: 'k1', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }]));
    async function dictReq(title: string, items: Array<Record<string, unknown>>): Promise<{ id: string; rev: number; step: string }> {
      const req = await mod.request.post('/api/v1/approvals', {
        headers: { 'Idempotency-Key': randomUUID() },
        data: { type: 'dict', basket: `G6B07-${randomUUID()}`, title, why: 'G6B07 연결 끊김 시험', items },
      });
      expect(req.status(), `${title} 신청 — ${await req.text()}`).toBe(201);
      return (await req.json()) as { id: string; rev: number; step: string };
    }
    async function approveAll(d1: { id: string; rev: number; step: string }): Promise<void> {
      let d0 = d1;
      for (let i = 0; i < 5 && d0.step !== 'done'; i++) {
        const who = d0.step === 'da' ? 'tda' : d0.step === 'biz' ? 'tbiz' : 'town';
        const api = await apiAs(BASE, who);
        apis.push(api);
        const r = await api.post(`/api/v1/approvals/${d0.id}/approve`, { headers: { 'If-Match': String(d0.rev) }, data: {} });
        expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
        d0 = (await r.json()) as typeof d0;
      }
      expect(d0.step, `${d1.id} 반영`).toBe('done');
    }
    // 536 — 작업 버전
    await openModel(mod, aWork);
    const row = node(mod, 'e-GWc-' + RUN).locator('[data-a="a-term-w"]');
    // 화면 표시는 soft — 실패로 남기고 아래 집계 · 신청 막음까지 본다
    await expect.soft(row, '속성 행 ‘연결 끊김’').toContainText('연결 끊김', { timeout: 30_000 });
    await expect.soft(row.locator('[title="표준 연결 끊김(재검토) — 사전에서 삭제된 용어"]'), '툴팁').toHaveCount(1);
    await selectEntity(mod, 'e-GWc-' + RUN);
    await mod.locator('#rp tr[data-a="a-term-w"]').click();
    await expect.soft(mod.locator('.ag-det'), '상세 설명').toContainText('표준 맞추기에서 다른 용어로 다시 연결하거나 예외로 둡니다');
    // 서버 준수율 미준수 +1 · 확정 신청 422는 아래 시험(앞 시험에 이어서)
    gone536 = { mod: keep(mod), area: aWork, bad: c0.bad };
    // 모델 검증 막음 + 확정 신청 막힘
    await openModel(mod, aWork, '&check=1');
    const pn = mod.locator('#pn-check');
    const blk = pn.locator('details[data-g="std"] tr', { hasText: '표준 연결 끊김' });
    await expect(blk).toHaveCount(1);
    await pn.locator('[data-mcf="block"]').click();
    await expect(blk, '막음 등급').toHaveCount(1);
    // 537 — 결재 중 사본: 그 속성 전체가 삭제 전과 같고 ‘당시 표준 · 지금 삭제됨’ 표시 · 상세도 같은 설명
    expect(await snapItem(), '사본의 그 속성은 바뀌지 않음(전체 비교)').toEqual(before);
    await openModel(mod, aSnap);
    const r2 = mod.locator('[data-a="a-term-s"]');
    await expect(r2).toContainText('당시 표준 · 지금 삭제됨', { timeout: 30_000 });
    await expect(r2).toContainText(t.name);
    await selectEntity(mod, 'e-GSc-' + RUN);
    await mod.locator('#rp tr[data-a="a-term-s"]').click();
    await expect(mod.locator('.ag-det'), '상세도 같은 설명').toContainText('당시 표준 · 지금 삭제됨');
  });
  let gone536: { mod: Page; area: string; bad: number } | null = null;
  test('[BH-model-536] 삭제된 용어 — 서버 준수율 미준수 +1 · 확정 신청 422(attrGone)', async () => {
    expect(gone536, '앞 시험의 용어 삭제').toBeTruthy();
    const { mod, area, bad } = gone536!;
    await expect.poll(async () => ((await (await mod.request.get(`/api/v1/areas/${area}/compliance?basis=work`)).json()) as { bad: number }).bad, { timeout: 30_000, message: '미준수 +1' }).toBe(bad + 1);
    const sr = await submitRaw(mod.request, area, 'G6B07 끊김 신청');
    expect(sr.status, `확정 신청 막힘 — ${sr.text.slice(0, 200)}`).toBe(422);
    expect(sr.text).toMatch(/attrGone|표준 연결 끊김/);
  });
  const addAttrTo = (d: Y.Doc, eid: string, a: AttrInput): void => void addAttr(d, eid, a);
});
