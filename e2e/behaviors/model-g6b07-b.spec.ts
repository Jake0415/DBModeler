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
import { addAttr, addEntity, addRelation, addView, attrsOf, entitiesMap, liveItems, relationsMap, transactAtomic, viewsMap, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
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
interface Ver { ver: number; state: string; rev: number; docId?: string | null }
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
  pages.push(p);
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
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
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

  test('[BH-model-514] 지운 항목이 없을 때 — 더 보기 › 지운 항목 → ‘지운 항목이 없습니다’', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    await expect(mod.locator('#pn-work')).toBeVisible();
    await expect(mod.locator('#pn-work')).toContainText('지운 항목이 없습니다');
  });

  test('[BH-model-512][BH-model-513] 삭제 확인 창 — 되돌리기 범위 안내 · 자식 FK(자식 PK 포함) 라디오 기본 ‘일반 속성으로 남기기’ → 삭제하면 제자리 지움 표시(같은 묶음) · 캔버스 · 모델 검증에서 사라짐 · 트리 ‘지운 항목 n’', async () => {
    await openModel(mod, area);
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
    await expect(mod.locator('#pn-check [data-ckgo="' + E.p + '"]')).toHaveCount(0);
    // 트리에 ‘지운 항목 1’ 노드 · 더 보기 › 지운 항목 1묶음
    await expect(mod.getByRole('treeitem', { name: /지운 항목\s*1/ }), '트리 ‘지운 항목 n’ 노드').toBeVisible();
  });

  test('[BH-model-514] 지운 묶음 목록 — ‘엔터티 삭제 · 산출물’ · 개수 · 지운 때 · 지운 사람 · [되살리기] · [완전히 지우기…] / 편집 역할 없으면(tda) 버튼 없음', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const pn = mod.locator('#pn-work');
    await expect(pn).toBeVisible();
    const row = pn.locator('.wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(/\d+개/);
    await expect(row).toContainText('시험 모델러(외주)');
    await expect(row).toContainText(/\d{1,2}:\d{2}|\d{4}-\d{2}-\d{2}|방금/);
    await expect(row.getByRole('button', { name: '되살리기' })).toBeVisible();
    await expect(row.getByRole('button', { name: /^완전히 지우기/ })).toBeVisible();
    // 조회 전용(tda) — 목록은 보이고 버튼은 그리지 않음
    await openModel(da, area);
    const m2 = await moreMenu(da);
    await m2.getByRole('menuitem', { name: /지운 항목/ }).click();
    const pn2 = da.locator('#pn-work');
    await expect(pn2.locator('.wk-row').filter({ hasText: '엔터티 삭제 · 산출물' })).toHaveCount(1);
    await expect(pn2.getByRole('button', { name: '되살리기' })).toHaveCount(0);
    await expect(pn2.getByRole('button', { name: /^완전히 지우기/ })).toHaveCount(0);
  });

  test('[BH-model-515] [되살리기] — 같은 id로 · 함께 지운 관계 · 보기 배치가 돌아옴 · 토스트 ‘<묶음> — n개 항목을 같은 id로 되살렸습니다’ · 실행 취소 한 건', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const row = mod.locator('#pn-work .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await row.getByRole('button', { name: '되살리기' }).click();
    const t = toast(mod, /엔터티 삭제 · 산출물 — \d+개 항목을 같은 id로 되살렸습니다/);
    await expect(t).toBeVisible();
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

  test('[BH-model-516] [완전히 지우기…] — 확인 창 ‘완전히 지우기’(저장 뒤 되살릴 수 없음 · 감사) → 그 묶음을 문서에서 없애고 감사 ‘지운 항목 완전히 지우기’', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /지운 항목/ }).click();
    const row = mod.locator('#pn-work .wk-row').filter({ hasText: '엔터티 삭제 · 산출물' });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: /^완전히 지우기/ }).click();
    const dlg = mod.getByRole('dialog', { name: /완전히 지우기/ });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('되살릴 수 없');
    await expect(dlg).toContainText('감사 로그');
    await dlg.getByRole('button', { name: /완전히 지우기/ }).click();
    await waitSaved(mod);
    await expect.poll(() => readDoc(mod, area, (d) => entitiesMap(d).has(E.p))).toBe(false);
    await expect.poll(async () => (await auditRows(mod, '지운 항목 완전히 지우기')).some((x) => x.act === '지운 항목 완전히 지우기')).toBe(true);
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
    // 흐린 버튼은 눌려서 이유 토스트를 띄운다(disabled 아님 — 목업 whyNoEdit 토스트)
    await expect(btn, '흐린 버튼은 눌림(disabled 아님)').toBeEnabled({ timeout: 2_000 });
    await btn.click();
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
    await expect(dim, '흐린 버튼은 눌림(disabled 아님)').toBeEnabled({ timeout: 2_000 });
    await dim.click();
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
    await pn.locator('#ck-go').click();
    const cf = mod.locator('#pn-confirm');
    await expect(cf).toBeVisible();
    await expect(mod.getByRole('dialog', { name: /작업 완료/ }), '작업 완료를 묻지 않음(535)').toHaveCount(0);
    await cf.locator('#cf-why').fill('G6B07 신청 문서 시험');
    const resP = mod.waitForResponse((r) => r.request().method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname));
    await cf.locator('#cf-go').click();
    const res = await resP;
    expect(res.status(), `신청 — ${await res.text()}`).toBe(201);
    docId = ((await res.json()) as { docId: string }).docId;
    await expect(mod.locator('#ver')).toContainText('검토 중');
    // 문서(결재 상세 API) — 해시 · 신청 때 검사
    const { doc } = await getDoc(mod, docId);
    const d = doc as unknown as { snapshotHash?: string; check?: Record<string, unknown> | null };
    expect(d.snapshotHash ?? '', 'SHA-256 해시').toMatch(/^(sha256:)?[0-9a-f]{64}$/);
    const ck = d.check ?? {};
    expect(ck, '신청 때 검사 block · warn · rulesVer').toEqual(expect.objectContaining({ block: 0, warn: expect.any(Number), rulesVer: expect.any(Number) }));
    for (const g of ['struct', 'std', 'name', 'sync']) expect.soft(ck[g], `check.${g} = { block, warn }`).toEqual(expect.objectContaining({ block: expect.any(Number), warn: expect.any(Number) }));
    // 사본 — 타입 · 길이 · 소수점 분리 · 엔터티 · 속성 id
    const items = await mod.request.get(`/api/v1/approvals/${docId}/snapshot/items?limit=50`);
    expect(items.status(), `제출 사본 항목 — ${await items.text()}`).toBe(200);
    const txt = await items.text();
    expect(txt, '엔터티 id').toContain(ids.p);
    expect(txt, '속성 id').toContain('a-SBp1');
    expect(txt).toMatch(/"type"\s*:\s*"V"/);
    expect(txt).toMatch(/"len"\s*:\s*10/);
    expect(txt).toMatch(/"scale"\s*:/);
    // 사본에 물리 모델(pm)을 함께 넣음(502)
    expect(txt, '물리 모델 pm').toMatch(/"pm"/);
    // 결재 상세 화면이 같은 해시
    await mod.goto(`/approvals?doc=${docId}`);
    const h = (d.snapshotHash ?? '').replace(/^sha256:/, '');
    await expect(mod.getByText(new RegExp(h.slice(0, 12)))).toBeVisible({ timeout: 20_000 });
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
    await seedDoc(p, a2, (d) => { const a = attrsOf(d, ids2.c)!.get(added)!; a.set('desc', '비고 내용을 적는다'); a.set('s', 'ex'); a.set('exReason', 'G6B07 시험 — 표준 예외'); });
    const doc1 = await submitApi(p.request, a2, 'G6B07 id 1차');
    const t1 = await (await p.request.get(`/api/v1/approvals/${doc1}/snapshot/items?limit=50`)).text();
    expect(t1).toContain(added);
    expect(t1).toContain(ids2.p);
    // 승인 → 확정본, 다음 작업 버전에서 논리명 · 물리명을 함께 바꿈 → 비교는 ‘바뀜’ 1건(삭제 + 추가 아님)
    for (const who of ['tda', 'town']) {
      const api = await apiAs(BASE, who);
      apis.push(api);
      const g = await api.get(`/api/v1/approvals/${doc1}`);
      if (!g.ok()) continue;
      const dd = (await g.json()) as { rev: number; step: string };
      if (dd.step === 'done') break;
      const r = await api.post(`/api/v1/approvals/${doc1}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'G6B07 승인' } });
      expect([200, 403], `${who} 승인 — ${await r.text()}`).toContain(r.status());
    }
    await expect.poll(async () => (await versions(p.request, a2)).some((v) => v.state === 'edit' && v.ver === 2), { timeout: 30_000, message: '다음 작업 버전 v2' }).toBe(true);
    await seedDoc(p, a2, (d) => { const a = attrsOf(d, ids2.c)!.get(added)!; a.set('name', '비고설명'); a.set('phys', 'RMK_DESC'); });
    await openModel(p, a2);
    await waitSaved(p);
    const doc2 = await submitApi(p.request, a2, 'G6B07 id 2차');
    const ch = await (await p.request.get(`/api/v1/approvals/${doc2}/snapshot/items?changed=true&limit=50`)).json() as { items: Array<Record<string, unknown>> };
    const mine = ch.items.filter((x) => JSON.stringify(x).includes(added));
    expect(mine.length, '같은 속성으로 짝지어진 변경 1건').toBe(1);
    expect(JSON.stringify(mine[0]), '삭제 + 추가가 아님').not.toMatch(/"(op|change|kind)"\s*:\s*"(add|del|delete|removed|added)"/);
  });
});

/* ═════════════ 7. 논리 변경 대기 · 물리에 반영 (500 · 501 · 508) ═════════════ */
test.describe('논리 변경 대기 · 물리에 반영', () => {
  let area = '';
  let mod: Page;
  const E = { m: `e-sm-${RUN}` };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('G6B07 물리반영');
    mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => seedEntities(d, [{ id: E.m, name: '계약', phys: 'CTRT', desc: '계약을 관리한다', attrs: [A('a-s1', '계약번호', 'CTRT_NO', 'V', 10, { pk: true, nn: true }), A('a-s2', '계약금액', 'CTRT_AMT', 'N', 15), A('a-s3', '계약메모', 'CTRT_MEMO', 'V', 200)] }]));
  });
  /** 물리 보기로(보기 전환 Alt+2 — 목업 2196 ~ 2203) */
  async function physView(p: Page): Promise<void> {
    await p.locator('#cv').focus();
    await p.keyboard.press('Alt+2');
  }
  const ban = (p: Page): Locator => p.locator('.cv-banner').getByText(/논리 변경 \d+건 대기/).locator('xpath=ancestor::*[contains(@class,"banner")][1]');

  test('[BH-model-508][BH-model-501] 물리에 반영하지 않은 논리 변경 — 물리 보기는 마지막 반영 모델(바꾼 컬럼은 반영 전 값 · 지운 컬럼은 ‘삭제 대기’ · 새 컬럼 없음) · [변경 보기] → 모델 검증 ‘논리 · 물리 동기화’ 제목에 초점 · ‘물리에 반영 대기 n건’', async () => {
    await openModel(mod, area);
    await physView(mod);
    await waitSaved(mod);
    // 논리 변경 셋 — 바꿈(계약금액 길이) · 지움(계약메모) · 추가(계약일자)
    await seedDoc(mod, area, (d) => {
      const at = attrsOf(d, E.m)!;
      at.get('a-s2')!.set('len', 20);
      at.get('a-s3')!.set('del', { at: new Date().toISOString(), by: 'tmod', grp: `g-${RUN}` });
    });
    await expect(ban(mod)).toBeVisible({ timeout: 20_000 });
    await expect(ban(mod)).toContainText(/논리 변경 \d+건 대기/);
    // 508 — 물리 보기 상자
    const n = node(mod, E.m);
    await expect(n.getByText('CTRT_AMT').locator('xpath=ancestor::*[@data-a][1]'), '바꾼 컬럼은 반영 전 값').toContainText('15');
    await expect(n.getByText('CTRT_MEMO').locator('xpath=ancestor::*[@data-a][1]'), '지운 컬럼은 ‘삭제 대기’').toContainText('삭제 대기');
    // 501 — [변경 보기]
    await ban(mod).getByRole('button', { name: '변경 보기' }).click();
    const pn = mod.locator('#pn-check');
    await expect(pn).toBeVisible();
    const sync = pn.locator('details[data-g="sync"]');
    await expect(sync).toContainText('신청 때');
    await expect(sync).toContainText(/물리에 반영 대기 \d+건/);
    await expect(sync).toContainText('물리 보기 · 작업본 DDL은 마지막 [물리에 반영] 모델입니다');
    await expect(sync.locator('tr', { hasText: '계약.계약금액' })).toContainText('물리에 반영 대기');
    expect(await mod.evaluate(() => document.activeElement?.closest('details')?.getAttribute('data-g') ?? document.activeElement?.textContent ?? ''), '‘논리 · 물리 동기화’ 묶음 제목에 초점').toMatch(/sync|논리 · 물리 동기화/);
  });

  test('[BH-model-500] [물리에 반영] — 물리 모델을 지금 논리로 맞추고 띠가 사라짐 · 토스트 ‘논리 변경 n건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다’ + [실행 취소](되돌리면 다시 대기)', async () => {
    await openModel(mod, area);
    await physView(mod);
    await expect(ban(mod)).toBeVisible({ timeout: 20_000 });
    await ban(mod).getByRole('button', { name: '물리에 반영' }).click();
    const t = toast(mod, /논리 변경 \d+건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다/);
    await expect(t).toBeVisible();
    await expect(ban(mod)).toHaveCount(0);
    await expect(node(mod, E.m).getByText('CTRT_MEMO'), '지운 컬럼이 물리에서도 빠짐').toHaveCount(0);
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(ban(mod), '되돌리면 다시 대기').toBeVisible();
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

  test('[BH-model-518] [가져오기 취소] 창 — 가져온 그대로 줄 기본 고름 · 첫 클릭 ‘한 번 더 눌러 가져오기 취소’ · 두 번째에 고른 것만 지운 항목으로 · 서버 확인 뒤 감사 ‘모델 엑셀 가져오기 취소’ · 성공 토스트', async () => {
    await openModel(mod, area);
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: /^가져오기 취소/ }).click();
    const dlg = mod.getByRole('dialog', { name: /가져오기 취소/ });
    await expect(dlg).toBeVisible();
    const boxes = dlg.getByRole('checkbox');
    await expect(boxes).toHaveCount(2);
    for (const i of [0, 1]) await expect(boxes.nth(i), '가져온 그대로 — 기본 고름').toBeChecked();
    await expect(dlg).toContainText('가져온 그대로');
    const go = dlg.getByRole('button', { name: /가져오기 취소/ }).last();
    await go.click();
    await expect(dlg.getByRole('button', { name: '한 번 더 눌러 가져오기 취소' })).toBeVisible();
    expect((await liveCount()), '첫 클릭에는 아무것도 지우지 않음').toBe(2);
    await dlg.getByRole('button', { name: '한 번 더 눌러 가져오기 취소' }).click();
    await expect(toast(mod, /가져오기 취소/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(liveCount, { timeout: 20_000 }).toBe(0);
    await expect.poll(async () => (await auditRows(mod, '모델 엑셀 가져오기 취소')).some((x) => x.act === '모델 엑셀 가져오기 취소')).toBe(true);
    // 지운 항목으로 감(문서 통째 교체 없음 — 맵에 남고 지움 표시)
    expect(await readDoc(mod, area, (d) => [...entitiesMap(d).values()].filter((e) => e.get('del')).length)).toBe(2);
    async function liveCount(): Promise<number> { return readDoc(mod, area, (d) => liveItems(d).entities.length); }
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
    // 작업본 기록 — 첫 시점이 생길 때까지
    const m = await moreMenu(mod);
    await m.getByRole('menuitem', { name: '작업본 기록' }).click();
    const pn = mod.locator('#pn-work');
    await expect(pn).toBeVisible();
    const tab = pn.getByRole('tab', { name: /작업본 시점/ });
    if (await tab.count()) await tab.click();
    const cps = pn.locator('#wk-cps .wk-row').filter({ has: mod.getByRole('button', { name: /^비교/ }) });
    await expect(cps.first(), '작업본 시점').toBeVisible({ timeout: 30_000 });
    // 동료가 엔터티 하나를 더함
    await seedDoc(peer, area, (d) => seedEntities(d, [{ id: `e-rb2-${RUN}`, name: '동료추가', phys: 'PEER', desc: '동료 추가를 관리한다', attrs: [A('a-rb2', '동료번호', 'PEER_NO', 'V', 10, { pk: true, nn: true })] }]));
    await expect(node(mod, `e-rb2-${RUN}`)).toBeVisible({ timeout: 20_000 });
    await cps.last().getByRole('button', { name: /비교/ }).click();
    const all = mod.locator('#cp-all');
    await expect(all).toBeVisible();
    await all.click();
    const c1 = mod.getByRole('dialog', { name: '전체 되돌리기' });
    await expect(c1).toBeVisible();
    // 확인 버튼 이름은 행 문장에 없다 — 창의 마지막(확인) 버튼
    await c1.getByRole('button').last().click();
    // 두 번째 확인
    const c2 = mod.getByRole('dialog').filter({ hasNotText: /^$/ }).last();
    await expect(c2, '두 번째 확인').toBeVisible();
    await expect(c2).not.toHaveAccessibleName('전체 되돌리기');
    await c2.getByRole('button').last().click();
    await expect(toast(mod, /전체 되돌리기/)).toBeVisible({ timeout: 20_000 });
    await expect(node(mod, `e-rb2-${RUN}`), '남이 바꾼 항목까지 되돌림').toHaveCount(0);
    await expect.poll(async () => (await auditRows(mod, '작업본 전체 되돌리기')).some((x) => x.act === '작업본 전체 되돌리기')).toBe(true);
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
    // 용어 폐기(사전 신청 → 결재선 끝까지 승인)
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
    await expect(row).toContainText('연결 끊김', { timeout: 30_000 });
    await expect(row.locator('[title]').filter({ hasText: '연결 끊김' }).first()).toHaveAttribute('title', '표준 연결 끊김(재검토) — 사전에서 삭제된 용어');
    await selectEntity(mod, 'e-GWc-' + RUN);
    await mod.locator('#rp tr[data-a="a-term-w"]').click();
    await expect(mod.locator('.ag-det')).toContainText('표준 맞추기에서 다른 용어로 다시 연결하거나 예외로 둡니다');
    await openModel(mod, aWork, '&check=1');
    const blk = mod.locator('#pn-check details[data-g="std"] tr', { hasText: '표준 연결 끊김' });
    await expect(blk).toHaveCount(1);
    // 537 — 결재 중 사본(신청 때 사본은 바뀌지 않고 ‘당시 표준 · 지금 삭제됨’)
    await openModel(mod, aSnap);
    const r2 = mod.locator('[data-a="a-term-s"]');
    await expect(r2).toContainText('당시 표준 · 지금 삭제됨', { timeout: 30_000 });
    await expect(r2).toContainText(t.name);
    const items = await (await mod.request.get(`/api/v1/approvals/${docId}/snapshot/items?q=${encodeURIComponent(t.name)}`)).text();
    expect(items, '사본은 바뀌지 않음(용어 연결 그대로)').toContain(t.id);
  });
  const addAttrTo = (d: Y.Doc, eid: string, a: AttrInput): void => void addAttr(d, eid, a);
});
