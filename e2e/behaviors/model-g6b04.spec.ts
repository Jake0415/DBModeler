// T-P2-G6B04 — 모델 화면(model) 동작 E2E 보강(P2 끝 관문 G6 전 — D-069). 확대 막대 · 범례 · 미니맵 · 아래쪽 조작부 · 우측 패널 · 엔터티 패널(PN-33) ·
// 속성 편집 표 · 선택 행 상세 · 제약·인덱스 탭 · 관계 패널(BH-model-232 ~ 308 중 지시서 66행).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json 각 행의 expected 문장 ·
//   docs/ux/mockups/model.html(attrGrid 983 ~ 999 속성 표 · agPend 1008 ~ 1031 확인 띠 · agDetail 1033 ~ 1056 선택 행 상세 · 1045 타입 안내 ·
//   agEdit 1058 ~ 1075 토스트). 문구는 expected 문장의 자리표시(<속성> 등)를 시험 데이터 값으로 채운 것.
// 데이터: tadm이 API로 시스템 ERP · 시험마다 새 영역을 만든다(D-043). 모델 내용은 그 영역 작업본에 tmod가 collab 원자 연산(@neodb/model-doc
//   transactAtomic — 서버 쓰기 검증을 거침)으로 쓴다(s05 · s16과 같은 꼴, DB 직접 쓰기 없음). 동작은 실제 브라우저(시험 계정 로그인)로, 서버 반영은
//   새 collab 연결로 다시 읽어 확인. 확정본이 필요한 참조 갱신(249)은 s06과 같이 확정 신청 · 승인 API로 원본 영역 v1 · v2를 확정한다.
// collab: playwright.config.ts가 채운 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE로 이 파일이 collab을 띄운다(없으면 준비가 ‘환경’으로 실패).
// 계정(packages/domain test-accounts · packages/rules PERMS): tmod 모델러(ERP · type.request) · tmulti 모델러+DA(type.add) · tbiz 업무 담당자(model.edit,
//   type.add · type.request 없음 — 284 ‘그 밖의 사용자’) · tview 역할 없음(조회 전용) · tda · town 승인(249 준비만).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { addAttr, addEntity, addRelation, addView, liveItems, transactAtomic, type EntityInput, type RelationInput } from '../../packages/model-doc/src/index';
import type { ChildProcess } from 'node:child_process';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, getDoc, loginWith, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
type Acc = 'tmod' | 'tview' | 'tmulti' | 'tbiz' | 'tda' | 'town';
type Items = ReturnType<typeof liveItems>;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
const pages = new Map<Acc, Page>();
let areaN = 0;
const RUN = Date.now().toString(36).slice(-5);

// worker — 표준 판정 투영(std-align 머리)을 만든다. 없으면 머리가 building에 머물러 ‘처음 표준화’ 진행 띠가 그려지지 않는다(BH-model-232 — Playwright webServer에는 worker가 없음, s18과 같은 방식)
let worker: ChildProcess | null = null;
// 정리는 서로 막지 않게 finally로 겹친다 — 컨텍스트 · API 정리나 collab 끄기가 실패해도 worker는 늘 끈다(TPG6F35-06: 남은 worker가 DB 복원 · 다음 파일과 겹치지 않게)
test.afterAll('collab · worker 끄기 · 컨텍스트 닫기', async () => {
  try {
    try {
      for (const p of pages.values()) await p.context().close().catch(() => undefined);
      await adm?.dispose();
    } finally {
      const h = collab;
      collab = null;
      await stopCollab(h);
    }
  } finally {
    const w = worker;
    worker = null;
    stopImportWorker(w);
  }
});
resetScenarioBeforeAll();

test.beforeAll('준비 — collab · 시스템 ERP', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
});

/** 계정 브라우저(1920 × 1080 — 1920 이상이면 선택이 없어도 패널이 열린 채) — 로그인 화면을 실제로 거친다 */
async function pageOf(browser: Browser, id: Acc): Promise<Page> {
  let p = pages.get(id);
  if (!p) {
    p = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1920, height: 1080 } })).newPage();
    expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
    pages.set(id, p);
  }
  return p;
}
/** 창 크기를 바꾼 새 브라우저(같은 계정) — 시험이 끝나면 닫는다 */
async function freshPage(browser: Browser, id: Acc, viewport: { width: number; height: number }): Promise<Page> {
  const p = await (await browser.newContext({ baseURL: BASE, viewport })).newPage();
  expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
  return p;
}

// ── 시험 모델(영역마다 새로) ──
const A = (id: string, name: string, phys: string, type: string, len: number | null, o: Record<string, unknown> = {}) => ({ id, name, phys, type, len, scale: null, pk: false, nn: false, dom: null, desc: '', ...o });
const FKX = '외부 연계 테이블 — FK를 걸지 않음';
function sampleEntities(): EntityInput[] {
  return [
    { id: 'e-cust', name: '고객', phys: 'CUST', cls: 'M', uks:[['a-cnm']], attrs: [
      A('a-cno', '고객번호', 'CUST_NO', 'V', 10, { pk: true, nn: true }),
      A('a-cnm', '고객명', 'CUST_NM', 'V', 100, { s: 'unreg' }),
      // 후보 표시 속성 = 단어가 후보일 뿐이라 아직 미등록(목업 model.html 468 ~ 470 a.s === 'unreg' && a.cand) — 시드 사전에 없는 단어 ‘마일’(T-P5-G6F4:
      // ‘누적금액’은 시드 단어 누적 · 금액의 조합 가능(T-COMB) 판정이라 판정이 오면 ‘· 후보’가 없다 — 판정이 늦을 때만 통과하던 경합)
      A('a-amt', '마일금액', 'MILE_AMT', 'N', 15, { scale: 2, cand: true }),
    ] },
    { id: 'e-ord', name: '주문', phys: 'ORD', attrs: [
      A('a-ono', '주문번호', 'ORD_NO', 'V', 12, { pk: true, nn: true }),
      A('a-ocno', '고객번호', 'CUST_NO', 'V', 10, { nn: true }),
    ] },
    { id: 'e-dtl', name: '주문상세', phys: 'ORD_DTL', attrs: [
      A('a-dono', '주문번호', 'ORD_NO', 'V', 12, { pk: true, nn: true }),
      A('a-dseq', '상세순번', 'DTL_SEQ', 'N', 5, { pk: true, nn: true }),
    ] },
    { id: 'e-prod', name: '상품', phys: 'PROD', reqDoc: 'AP-G6B04', attrs: [] },
    { id: 'e-emp', name: '사원', phys: 'EMP', attrs: [
      A('a-eno', '사원번호', 'EMP_NO', 'V', 10, { pk: true, nn: true }),
      A('a-mgr', '상위사원번호', 'MGR_NO', 'V', 10),
      A('a-enm', '사원명', 'EMP_NM', 'V', 100, { s: 'ok', term: 'T-G6B04' }),
    ] },
    { id: 'e-log', name: '로그', phys: 'LOG', ix: [{ n: 'LOG_IX91', c: ['a-lno'] }], attrs: [A('a-lno', '로그번호', 'LOG_NO', 'N', 10, { pk: true, nn: true })] },
    { id: 'e-tmp', name: '임시', phys: '', attrs: [A('a-tid', '임시번호', 'TMP_NO', 'V', 10, { pk: true, nn: true })] },
  ];
}
function sampleRelations(): RelationInput[] {
  return [
    { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', name: '주문하다', card: '0n', opt: 'must', onDelete: 'cascade', fk: [{ child: 'a-ocno', parent: 'a-cno' }] },
    { id: 'r-od', from: 'e-ord', to: 'e-dtl', kind: 'id', name: '포함하다', card: '1n', opt: 'must', fk: [{ child: 'a-dono', parent: 'a-ono' }] },
    { id: 'r-ee', from: 'e-emp', to: 'e-emp', kind: 'nonid', name: '관리하다', card: '0n', opt: 'may', onDelete: 'setnull', fk: [{ child: 'a-mgr', parent: 'a-eno' }] },
    { id: 'r-miss', from: 'e-emp', to: 'e-log', kind: 'nonid', name: '기록하다', card: '0n', opt: 'may', fk: [] },
    { id: 'r-nofk', from: 'e-dtl', to: 'e-log', kind: 'nonid', name: '남기다', card: '0n', opt: 'may', noFk: FKX, fk: [] },
  ];
}
const POS: Record<string, [number, number]> = { 'e-cust': [40, 40], 'e-ord': [420, 40], 'e-dtl': [800, 40], 'e-prod': [40, 380], 'e-emp': [420, 380], 'e-log': [800, 380], 'e-tmp': [1180, 40] };

interface Model { areaId: string; ver: number; name: string; n: number }
async function editVersion(p: Page, areaId: string): Promise<{ ver: number; rev: number } | undefined> {
  const vr = await p.request.get(`/api/v1/areas/${areaId}/versions`);
  expect(vr.status(), `버전 목록 — ${await vr.text()}`).toBe(200);
  return ((await vr.json()) as { items: Array<{ ver: number; rev: number; state: string }> }).items.find((x) => x.state === 'edit');
}
/** 작업본에 collab 원자 연산으로 쓰고 서버 ACK까지 기다린다 */
async function writeDoc(browser: Browser, areaId: string, ver: number, fn: Parameters<typeof transactAtomic>[1]): Promise<void> {
  const mod = await pageOf(browser, 'tmod');
  const c = await CollabClient.open({ url: collab!.url, name: `model:${areaId}:${ver}`, sid: await sidOf(mod.context()) });
  try {
    transactAtomic(c.doc, fn);
    await waitUntil(() => c.acked > 0, 20_000, '시험 모델 저장 ACK');
  } finally {
    c.destroy();
  }
}
/** 새 영역(API) + 작업본에 시험 모델(collab) */
async function mkModel(browser: Browser, label: string, opts: { entities?: EntityInput[]; relations?: RelationInput[] } = {}): Promise<Model> {
  const name = `G6B04-${label}-${RUN}-${++areaN}`;
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
  const areaId = ((await r.json()) as { id: string }).id;
  const v = await editVersion(await pageOf(browser, 'tmod'), areaId);
  expect(v, '작업 버전(edit)').toBeTruthy();
  const ents = opts.entities ?? sampleEntities(), rels = opts.relations ?? sampleRelations();
  await writeDoc(browser, areaId, v!.ver, (w) => {
    for (const e of ents) addEntity(w, e);
    for (const x of rels) addRelation(w, x);
    addView(w, { id: 'all', name: '전체', pos: ents.map((e) => ({ entity: e.id!, x: (POS[e.id!] ?? [40, 700])[0], y: (POS[e.id!] ?? [40, 700])[1] })) });
  });
  // 처음 물리 기준을 미리 잡는다 = 편집자가 이미 한 번 연 작업본(목업 2764 · 2924). 작성 기록 없는 작업본은 화면이 열 때 기준을 잡고
  // 그동안 편집을 ‘물리 기준을 잡는 중’으로 막으므로(T-P6-R06 16a776fd · TP6R06-03), 연 직후 편집하는 시험이 그 보류에 걸리지 않게(G6 P6 1회차 BH-model-262 · 265 · 279 · 281)
  const pb = await (await pageOf(browser, 'tmod')).request.post(`/api/v1/areas/${areaId}/versions/${v!.ver}/phys-basis`, { headers: { 'idempotency-key': randomUUID() }, data: { expectHash: null } });
  expect(pb.status(), `처음 물리 기준 — ${await pb.text()}`).toBe(200);
  return { areaId, ver: v!.ver, name, n: ents.length };
}
let sharedModel: Model | null = null;
/** 읽기만 하는 시험이 함께 쓰는 모델(쓰는 시험은 mkModel로 따로) */
async function shared(browser: Browser): Promise<Model> {
  if (!sharedModel) sharedModel = await mkModel(browser, '공용');
  return sharedModel;
}
/** 서버본 다시 읽기(새 collab 연결) */
async function serverDoc(browser: Browser, m: Model): Promise<Items> {
  const mod = await pageOf(browser, 'tmod');
  const c = await CollabClient.open({ url: collab!.url, name: `model:${m.areaId}:${m.ver}`, sid: await sidOf(mod.context()) });
  try {
    return liveItems(c.doc);
  } finally {
    c.destroy();
  }
}
const ent = (d: Items, id: string) => d.entities.find((e) => e.id === id);
const attrOf = (d: Items, e: string, a: string) => ent(d, e)?.attrs.find((x) => x.id === a);
/** 서버본 조건을 기다림 */
async function serverPoll<T>(browser: Browser, m: Model, pick: (d: Items) => T, want: T, what: string): Promise<void> {
  await expect.poll(async () => pick(await serverDoc(browser, m)), { message: what, timeout: 15_000 }).toEqual(want);
}

/** 화면 열기 — 캔버스에 엔터티가 다 그려지고(문서 적재) 초점 엔터티 패널이 열릴 때까지 */
async function open(p: Page, m: Model, q = '', focusTitle?: string): Promise<void> {
  await p.goto(`/model?area=${m.areaId}${q}`);
  await expect(p.locator('#cv')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('.react-flow__node')).toHaveCount(m.n, { timeout: 30_000 });
  if (focusTitle) await expect(p.locator('#rp-title')).toHaveText(focusTitle, { timeout: 15_000 });
}
const toasts = (p: Page): Locator => p.locator('#toasts');
const row = (p: Page, a: string): Locator => p.locator(`tr[data-a="${a}"]`);
const det = (p: Page): Locator => p.locator('.ag-det');
const band = (p: Page): Locator => p.locator('#rpp-attrs [role="alert"]');
const box = async (l: Locator) => (await l.boundingBox())!;

// ───────────────────────── 확대 막대 · 범례 · 미니맵 · 아래쪽 조작부 ─────────────────────────
test.describe('확대 막대 · 범례 · 미니맵 · 아래쪽 조작부', () => {
  test('[BH-model-232] [맞춤] = 모든 엔터티가 도구 막대 아래 · 아래쪽 조작부 위 영역에 들어오게 확대 · 이동', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    for (let i = 0; i < 4; i++) await p.locator('#zi').click(); // 확대해 일부 엔터티를 화면 밖으로
    const cv0 = await box(p.locator('#cv'));
    const outside = async () => {
      let n = 0;
      for (const b of await p.locator('.react-flow__node').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))) if (b.right > cv0.x + cv0.width || b.bottom > cv0.y + cv0.height) n++;
      return n;
    };
    expect(await outside(), '확대 뒤 화면 밖 엔터티가 있어야 시험이 뜻이 있음').toBeGreaterThan(0);
    // 안내 띠(처음 표준화 진행 띠)와 도구 막대가 보이는 상태에서 맞춤 — 목업 viewRect 2095 ~ 2103(위 = 도구 막대 · 안내 띠 아래, 아래 = 범례 · 미니맵 · 확대 막대 위)
    const toolbar = p.locator('[role="toolbar"][aria-label="캔버스 도구"]');
    const bandEl = p.locator('.flowband');
    await expect(toolbar, '도구 막대').toBeVisible();
    await expect(bandEl, '안내 띠가 보이는 상태').toBeVisible();
    await p.locator('#zfit').click();
    await p.waitForTimeout(600);
    const cv = await box(p.locator('#cv'));
    const bottoms: number[] = [];
    for (const sel of ['.cv-zoom', '#cv-mini', '#cv-legend']) {
      const l = p.locator(sel);
      if (await l.isVisible()) bottoms.push((await box(l)).y);
    }
    const bottomBar = Math.min(...bottoms);
    const tb = await box(toolbar), bb = await box(bandEl);
    const top = Math.max(tb.y + tb.height, bb.y + bb.height);
    const rects = await p.locator('.react-flow__node').evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-id'), ...(e.getBoundingClientRect().toJSON() as DOMRect) })));
    expect(rects).toHaveLength(m.n);
    for (const r of rects) {
      expect.soft(r.left, `${r.id} 왼쪽`).toBeGreaterThanOrEqual(cv.x - 1);
      expect.soft(r.right, `${r.id} 오른쪽`).toBeLessThanOrEqual(cv.x + cv.width + 1);
      expect.soft(r.top, `${r.id} 위 — 도구 막대 · 안내 띠 아래`).toBeGreaterThanOrEqual(top - 1);
      expect.soft(r.bottom, `${r.id} 아래 — 아래쪽 조작부 위`).toBeLessThanOrEqual(bottomBar + 1);
    }
  });

  test('[BH-model-233] 범례 [ⓘ] = 열고/닫힘 · 3줄 내용 · 닫힌 상태는 사용자별 기억', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    const btn = p.locator('#lg-open'), lg = p.getByRole('region', { name: '범례' });
    if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(lg).toBeVisible();
    // 목업 model.html 131: 1줄 = 상태 점 다섯(표준 · 조합 가능 · 미등록 단어 · 예외 · 비대상) + 미니맵 색 둘, 2줄 = 관계 끝 4종 그림 · 식별(실선) · 비식별(점선) 그림 · PK 키 구역 · (FK), 3줄 = 재귀 · 배타
    const rows = lg.locator('.lg-row:visible');
    await expect(rows).toHaveCount(3);
    const r1 = rows.nth(0);
    for (const [st, lab] of [['ok', '표준'], ['comb', '조합 가능'], ['unreg', '미등록 단어'], ['ex', '예외'], ['na', '비대상']] as const) {
      await expect.soft(r1.locator(`.dot-i.s-${st}`), `상태 점 ${st}`).toHaveCount(1);
      await expect.soft(r1, `상태 라벨 ${lab}`).toContainText(lab);
    }
    await expect.soft(r1.locator('.lg-sw')).toHaveCount(2);
    await expect.soft(r1).toContainText('미준수 있음');
    await expect.soft(r1).toContainText('함께 편집 중');
    const r2 = rows.nth(1);
    for (const lab of ['정확히 1', /0 ?~ ?1/, '1 이상', '0 이상']) await expect.soft(r2, `관계 끝 ${lab}`).toContainText(lab);
    await expect.soft(r2.locator('svg'), '관계 끝 4종 + 식별 · 비식별 선 그림').toHaveCount(6);
    // 식별 라벨 바로 앞 그림 = 실선, 비식별 라벨 바로 앞 그림 = 점선
    const lineBefore = (label: string) => r2.evaluate((row, lab) => {
      const nodes = [...row.childNodes];
      const i = nodes.findIndex((n) => n.nodeType === 3 && (n.textContent ?? '').trim().startsWith(lab));
      let j = i - 1;
      while (j >= 0 && !(nodes[j] instanceof SVGElement)) j--;
      if (i < 0 || j < 0) return null;
      const path = (nodes[j] as SVGElement).querySelector('path');
      return path ? (path.getAttribute('stroke-dasharray') ?? (nodes[j] as SVGElement).getAttribute('stroke-dasharray') ?? '') : null;
    }, label);
    expect.soft(await lineBefore('식별'), '식별 = 실선(대시 없음)').toBe('');
    expect.soft(await lineBefore('비식별'), '비식별 = 점선').toMatch(/\d/);
    await expect.soft(r2.locator('.mono', { hasText: 'PK' })).toHaveCount(1);
    await expect.soft(r2).toContainText('키 구역');
    await expect.soft(r2).toContainText('(FK)');
    await expect.soft(rows.nth(2)).toContainText('재귀');
    await expect.soft(rows.nth(2)).toContainText('배타');
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await expect(lg).toBeHidden();
    await open(p, m); // 다시 열어도 닫힌 채(사용자별 기억)
    await expect(p.locator('#lg-open')).toHaveAttribute('aria-expanded', 'false');
    await expect(p.getByRole('region', { name: '범례' })).toBeHidden();
    await p.locator('#lg-open').click();
    await expect(p.getByRole('region', { name: '범례' })).toBeVisible();
    await open(p, m);
    await expect(p.locator('#lg-open')).toHaveAttribute('aria-expanded', 'true');
  });

  test('[BH-model-234] 범례 [×] · 범례 안에서 Esc = 닫히고 포커스가 [ⓘ]로 · 기억', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    const btn = p.locator('#lg-open'), lg = p.getByRole('region', { name: '범례' });
    if ((await btn.getAttribute('aria-expanded')) !== 'true') await btn.click();
    await lg.getByRole('button', { name: '범례 닫기' }).click();
    await expect(lg).toBeHidden();
    await expect(btn).toBeFocused();
    await btn.click();
    await expect(lg).toBeVisible();
    await lg.getByRole('button', { name: '범례 닫기' }).focus();
    await p.keyboard.press('Escape');
    await expect(lg).toBeHidden();
    await expect(btn).toBeFocused();
    await open(p, m);
    await expect(p.locator('#lg-open')).toHaveAttribute('aria-expanded', 'false');
    await p.locator('#lg-open').click(); // 다른 시험을 위해 연 채로 돌려 둠
  });

  test('[BH-model-235] 미니맵 = 엔터티 상자(미준수 호박색) · 보이는 범위 테두리 · 읽기 이름 ‘엔터티 n개 중 미준수 있음 n개(호박색) … 테두리 = 지금 보이는 범위’', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    const mini = p.locator('#cv-mini');
    if (!(await mini.locator('.react-flow__minimap').isVisible())) await p.getByRole('button', { name: /미니맵/ }).first().click();
    await expect(mini.locator('.react-flow__minimap-node')).toHaveCount(m.n);
    const mask = mini.locator('.react-flow__minimap-mask');
    await expect(mask).toHaveCount(1); // 지금 보이는 범위 테두리
    // 목업 model.html 768 ~ 769: 읽기 이름(aria-label)과 툴팁(title)이 둘 다 같은 문장 — 미준수 엔터티 = 미등록 속성이 있는 고객 1개
    const want = `미니맵 — 엔터티 ${m.n}개 중 미준수 있음 1개(호박색) · 테두리 = 지금 보이는 범위`;
    const names = await mini.evaluate((root) => {
      let aria = '', title = '';
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const by = el.getAttribute('aria-labelledby');
        const a = el.getAttribute('aria-label') ?? (by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : '');
        if (!aria && a.startsWith('미니맵 —')) aria = a;
        const t = el.getAttribute('title') ?? '';
        if (!title && t.startsWith('미니맵 —')) title = t;
      }
      return { aria, title };
    });
    expect.soft(names.aria, '읽기 이름').toMatch(new RegExp(`^${want.replace(/[().]/g, '\\$&')}`));
    expect.soft(names.title, '툴팁').toBe(want);
    // 미준수(고객) 상자 = 호박색(--warning), 나머지 = 다른 색
    const colors = await mini.locator('.react-flow__minimap-node').evaluateAll((els) => {
      const warn = (() => { const d = document.createElement('div'); d.style.color = 'var(--warning)'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })();
      const norm = (c: string) => { const d = document.createElement('div'); d.style.color = c; document.body.appendChild(d); const r = getComputedStyle(d).color; d.remove(); return r; };
      return { warn, fills: els.map((e) => norm(getComputedStyle(e).fill)) };
    });
    expect.soft(colors.fills.filter((f) => f === colors.warn).length, `호박색 상자 수(${colors.fills.join(' / ')} · 호박 ${colors.warn})`).toBe(1);
    // 캔버스 보기를 바꾸면(확대 — 엔터티를 옮기지 않는 보기 이동) 테두리(보이는 범위)도 바뀜
    const before = await mask.getAttribute('d');
    await p.locator('#zi').click();
    await p.locator('#zi').click();
    await expect.poll(async () => (await mask.getAttribute('d')) !== before, { message: '보기 이동 뒤 테두리 위치 · 크기가 바뀜' }).toBe(true);
  });

  test('[BH-model-236] 미니맵 [×] = 접힘 → [미니맵] 버튼으로 다시 펼침 · 사용자별 기억', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    const mm = p.locator('#cv-mini .react-flow__minimap');
    if (!(await mm.isVisible())) await p.getByRole('button', { name: /미니맵/ }).first().click();
    await p.locator('#mini-x').click();
    await expect(mm).toBeHidden();
    const reopen = p.getByRole('button', { name: '미니맵', exact: true });
    await expect(reopen).toBeVisible();
    await open(p, m);
    await expect(p.locator('#cv-mini .react-flow__minimap')).toBeHidden();
    await p.getByRole('button', { name: '미니맵', exact: true }).click();
    await expect(p.locator('#cv-mini .react-flow__minimap')).toBeVisible();
    await open(p, m);
    await expect(p.locator('#cv-mini .react-flow__minimap')).toBeVisible();
  });

  // [BH-model-237] 캔버스 760px 미만 미니맵 저절로 접기는 E2E에서 만들 수 없다 — 제품 최소 폭 1600px(frame-fit)에서 패널을 다 열어도 캔버스 ≥ 840px.
  // 판정은 단위 시험 apps/web/test/model-page.test.ts ‘[F-470][BH-model-237]’ 두 건이 덮는다(D-091 덧붙임 7 · UX 재판단 F-797).

  test('[BH-model-238] 창이 짧거나 스크롤되어 캔버스가 창 밖으로 나가도 범례 · 확대 막대 · 미니맵은 보이는 캔버스 아래쪽에 붙어 보임', async ({ browser }) => {
    const m = await shared(browser);
    const p = await freshPage(browser, 'tmod', { width: 1920, height: 560 });
    try {
      await open(p, m);
      if ((await p.locator('#lg-open').getAttribute('aria-expanded')) !== 'true') await p.locator('#lg-open').click();
      if (!(await p.locator('#cv-mini .react-flow__minimap').isVisible())) await p.getByRole('button', { name: /미니맵/ }).first().click();
      const vh = 560;
      const cv = await box(p.locator('#cv'));
      // 전제: 창이 짧아 캔버스 아래가 창 밖에 있음(목업 pinCtl 2033 ~ 2035 — cut = 캔버스 아래 − 창 높이 > 0)
      expect(cv.y + cv.height, '캔버스 아래 끝이 창(560px) 밖').toBeGreaterThan(vh);
      const visBottom = Math.min(cv.y + cv.height, vh);
      for (const [sel, what] of [['.cv-zoom', '확대 막대'], ['#cv-legend', '범례'], ['#cv-mini', '미니맵']] as const) {
        const l = p.locator(sel);
        await expect(l, what).toBeInViewport();
        const b = await box(l);
        expect.soft(b.y + b.height, `${what} 아래 끝 ≤ 보이는 캔버스 아래`).toBeLessThanOrEqual(visBottom + 1);
        expect.soft(visBottom - (b.y + b.height), `${what}이(가) 보이는 캔버스 아래쪽에 붙음`).toBeLessThan(80);
      }
    } finally {
      await p.context().close();
    }
  });
});

// ───────────────────────── 우측 패널 ─────────────────────────
test.describe('우측 패널', () => {
  test('[BH-model-239][BH-model-240] [×] = 패널 닫힘 · [패널] 탭 → 다시 열림(선택 없이 직접 연 패널은 닫을 때까지 고정)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await freshPage(browser, 'tmod', { width: 1600, height: 1000 });
    try {
      await open(p, m, '&focus=e-cust', '고객');
      await p.locator('#rp-close').click();
      await expect(p.locator('#rp')).toHaveCount(0);
      const tab = p.locator('#rp-tab');
      await expect(tab).toBeVisible();
      await expect(tab).toContainText('패널');
      // 선택 해제(빈 캔버스) 뒤 직접 연 패널은 고정
      await p.locator('.react-flow__pane').click({ position: { x: 20, y: 20 } });
      await tab.click();
      await expect(p.locator('#rp')).toBeVisible();
      await p.locator('.react-flow__pane').click({ position: { x: 30, y: 30 } });
      await p.waitForTimeout(300);
      await expect(p.locator('#rp')).toBeVisible();
    } finally {
      await p.context().close();
    }
  });

  test('[BH-model-241] [넓히기 · 좁히기] = 패널 폭이 넓어지고/좁아짐(캔버스 760px 이상 유지)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await freshPage(browser, 'tmod', { width: 1440, height: 1000 });
    try {
      await open(p, m, '&focus=e-cust', '고객');
      const w0 = (await box(p.locator('#rp'))).width;
      await p.locator('#rp-wide').click();
      await expect.poll(async () => (await box(p.locator('#rp'))).width, { message: '넓힌 폭' }).toBeGreaterThan(w0 + 20);
      expect((await box(p.locator('#cv'))).width, '캔버스 760px 이상').toBeGreaterThanOrEqual(760);
      await p.locator('#rp-wide').click();
      await expect.poll(async () => Math.round((await box(p.locator('#rp'))).width), { message: '좁힌 폭' }).toBe(Math.round(w0));
    } finally {
      await p.context().close();
    }
  });

  test('[BH-model-242] 창 폭 1920px 미만 = 선택하면 패널이 열리고, 선택이 없으면 접혀 캔버스가 넓어짐', async ({ browser }) => {
    const m = await shared(browser);
    const p = await freshPage(browser, 'tmod', { width: 1600, height: 1000 });
    try {
      await open(p, m);
      await expect(p.locator('#rp')).toHaveCount(0);
      const wide = (await box(p.locator('#cv'))).width;
      // 사용자처럼 엔터티 상자 가운데를 마우스로 누른다
      const nb = await box(p.locator('.react-flow__node[data-id="e-cust"]'));
      await p.mouse.click(nb.x + nb.width / 2, nb.y + Math.min(14, nb.height / 2));
      await expect(p.locator('#rp-title')).toHaveText('고객');
      const narrow = (await box(p.locator('#cv'))).width;
      expect(narrow).toBeLessThan(wide);
      await p.locator('.react-flow__pane').click({ position: { x: 20, y: 20 } });
      await expect(p.locator('#rp')).toHaveCount(0);
      await expect.poll(async () => (await box(p.locator('#cv'))).width).toBeGreaterThan(narrow);
    } finally {
      await p.context().close();
    }
  });

  test('[BH-model-244] 영역 요약의 ‘미준수 엔터티’ 항목 클릭 = 그 엔터티 선택 · 캔버스 가운데로', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m);
    await expect(p.locator('#rp-title')).toHaveText('업무 영역 요약');
    const sec = p.locator('#rp-body');
    await expect(sec).toContainText('미준수 엔터티');
    await sec.getByRole('link', { name: /고객/ }).or(sec.getByRole('button', { name: /고객/ })).first().click();
    await expect(p.locator('#rp-title')).toHaveText('고객');
    await expect(p.locator('.react-flow__node[data-id="e-cust"]')).toHaveClass(/selected|sel/);
    const cv = await box(p.locator('#cv')), n = await box(p.locator('.react-flow__node[data-id="e-cust"]'));
    expect(Math.abs(n.x + n.width / 2 - (cv.x + cv.width / 2)), '가로 가운데').toBeLessThan(60);
    expect(Math.abs(n.y + n.height / 2 - (cv.y + cv.height / 2)), '세로 가운데').toBeLessThan(60);
  });
});

// ───────────────────────── 엔터티 패널(PN-33) ─────────────────────────
test.describe('엔터티 패널(PN-33)', () => {
  test('[BH-model-246] 엔터티 선택 = 제목 · 부제 ‘<물리명> · 분류 <K|M|A>’ · 탭 속성 n · (제약·인덱스 물리만) · 보안 · 엔터티 · 관계 n — 탭 전환에 확인 창 없음', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await expect(p.locator('.rp-sub').first()).toHaveText('CUST · 분류 M'); // 시드 cls = 'M'(목업 의도) — 분류는 문서 값만 쓴다(T-P5-405 수정 1)
    const tabs = p.getByRole('tablist', { name: '엔터티 패널' }).getByRole('tab');
    await expect(tabs).toHaveText(['속성 3', '보안', '엔터티', '관계 1']);
    let dialogs = 0;
    p.on('dialog', () => dialogs++);
    for (const t of await tabs.all()) {
      await t.click();
      await expect(t).toHaveAttribute('aria-selected', 'true');
      await expect(p.getByRole('dialog')).toHaveCount(0);
    }
    expect(dialogs, '탭 전환에 확인 창 없음').toBe(0);
    await open(p, m, '&mode=P&focus=e-cust', 'CUST'); // 물리 보기 = 제목 물리명 · 제약·인덱스 탭
    await expect(p.getByRole('tablist', { name: '엔터티 패널' }).getByRole('tab')).toHaveText(['속성 3', '제약·인덱스', '보안', '엔터티', '관계 1']);
    await open(p, m, '&mode=L');
  });

  test('[BH-model-247] 탭 클릭 · ←→ · Home · End = 그 탭 내용으로 바뀌고 열린 탭이 읽힘', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    const tl = p.getByRole('tablist', { name: '엔터티 패널' });
    const first = tl.getByRole('tab').first(), last = tl.getByRole('tab').last();
    await first.click();
    await expect(p.locator(`#${await first.getAttribute('aria-controls')}`)).toBeVisible();
    await first.press('ArrowRight');
    const second = tl.getByRole('tab').nth(1);
    await expect(second).toHaveAttribute('aria-selected', 'true');
    await expect(second).toBeFocused();
    await expect(p.locator(`#${await second.getAttribute('aria-controls')}`)).toBeVisible();
    await second.press('End');
    await expect(last).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#rel-list')).toContainText('고객 → 주문');
    await last.press('Home');
    await expect(first).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#rpp-attrs table')).toBeVisible();
    await first.press('ArrowLeft'); // 처음에서 ← = 끝 탭(순환)
    await expect(last).toHaveAttribute('aria-selected', 'true');
  });

  test('[BH-model-248] 참조 엔터티 선택 = ‘<원본> v<n> 확정본의 참조입니다. …’ 배너 + [원본 열기] — 원본에 새 확정본이 있으면 경고 배너와 [원본 v<m>로 갱신](편집 가능할 때만)', async ({ browser }) => {
    test.setTimeout(300_000);
    const src = await confirmedSource(browser); // 원본 영역 v1 · v2 확정
    // ① 최신(v2) 참조 — 안내 배너만(경고 · 갱신 없음)
    const fresh = await mkModel(browser, '참조248최신', { entities: [refEntity(src.areaId, 2)], relations: [] });
    const p = await pageOf(browser, 'tmod');
    await open(p, fresh, '&focus=e-code', '공통코드');
    const banner = p.locator('#rp-body .banner', { hasText: '확정본의 참조' });
    await expect(banner).toContainText(`${src.name} v2 확정본의 참조입니다. 이 영역에서는 관계만 맺고, 수정은 원본 영역에서 합니다.`);
    await expect(banner).not.toHaveClass(/warning/);
    await expect(banner.getByRole('button', { name: /원본 v\d+로 갱신/ })).toHaveCount(0);
    const link = banner.getByRole('link', { name: '원본 열기' });
    await expect(link).toBeVisible();
    const href = new URL((await link.getAttribute('href'))!, BASE);
    expect(href.pathname).toMatch(/\/model(\.html)?$/);
    expect(href.searchParams.get('area')).toBe(src.areaId);
    expect(href.searchParams.get('focus')).toBe('e-code');
    // ② 낡은(v1) 참조 — 편집 계정(tmod): 경고 배너 + [원본 v2로 갱신]
    const stale = await mkModel(browser, '참조248낡음', { entities: [refEntity(src.areaId, 1)], relations: [] });
    await open(p, stale, '&focus=e-code', '공통코드');
    const wb = p.locator('#rp-body .banner', { hasText: '확정본의 참조' });
    await expect(wb).toContainText(`${src.name} v1 확정본의 참조입니다.`);
    await expect(wb).toHaveClass(/warning/);
    await expect(wb).toContainText('원본 v2 확정본이 나왔습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다.');
    await expect(wb.getByRole('button', { name: '원본 v2로 갱신' })).toBeVisible();
    // ③ 같은 낡은 참조 — 조회 계정(tview): 경고 배너는 보이고 [원본 v2로 갱신]은 없음
    const v = await pageOf(browser, 'tview');
    await open(v, stale, '&focus=e-code', '공통코드');
    const vb = v.locator('#rp-body .banner', { hasText: '확정본의 참조' });
    await expect(vb).toHaveClass(/warning/);
    await expect(vb).toContainText('원본 v2 확정본이 나왔습니다 — 갱신하면 속성이 새 확정본으로 바뀝니다.');
    await expect(vb.getByRole('button', { name: /원본 v\d+로 갱신/ })).toHaveCount(0);
    await expect(vb.getByRole('link', { name: '원본 열기' })).toBeVisible();
  });
});

// ───────────────────────── 원본 확정본 갱신(249) — 원본 영역 v1 · v2 확정 ─────────────────────────
async function confirmArea(browser: Browser, areaId: string, why: string): Promise<void> {
  const mod = await pageOf(browser, 'tmod');
  const post = async (seq: number) => {
    const v = await editVersion(mod, areaId);
    expect(v, '작업 버전(edit)').toBeTruthy();
    return mod.request.post(`/api/v1/areas/${areaId}/versions/${v!.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v!.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  const docId = ((await r.json()) as { docId: string }).docId;
  for (const who of ['tda', 'town'] as const) {
    const pg = await pageOf(browser, who);
    const d = (await getDoc(pg, docId)).doc!;
    const a = await pg.request.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: `${why} 승인` } });
    expect(a.status(), `${who} 승인 — ${await a.text()}`).toBe(200);
  }
}
/** 참조 엔터티(원본 영역의 e-code를 ver 판으로) — 속성은 v1 확정본과 같게 */
const refEntity = (area: string, ver: number): EntityInput => ({ id: 'e-code', name: '공통코드', phys: 'CMN_CD', ref: { area, id: 'e-code', ver }, attrs: [A('a-cd', '코드', 'CD', 'V', 10, { pk: true, nn: true })] });
let srcModel: Model | null = null;
/** 원본 영역 — v1(코드) · v2(코드 + 코드명) 확정(파일 안에서 한 번 만들어 248 · 249가 같이 쓴다 — 원본은 읽기만) */
async function confirmedSource(browser: Browser): Promise<Model> {
  if (srcModel) return srcModel;
  // 확정 신청의 모델 검증(막는 항목 — 정의 비어 있음 · 표준 미준수)을 통과하게 정의 · 예외 사유를 채운다
  const src = await mkModel(browser, '원본', { entities: [{ id: 'e-code', name: '공통코드', phys: 'CMN_CD', desc: '공통 코드 원본', attrs: [A('a-cd', '코드', 'CD', 'V', 10, { pk: true, nn: true, desc: '코드 값', s: 'ex', exReason: 'G6B04 시험 예외' })] }], relations: [] });
  await confirmArea(browser, src.areaId, 'G6B04 원본 v1 확정');
  let v2 = await editVersion(await pageOf(browser, 'tmod'), src.areaId);
  if (!v2) {
    // 확정 뒤 다음 버전은 자동으로 생기지 않고 [v<n+1> 작업 시작]으로 명시 시작(D-070 1) — 계약 POST areas/:areaId/versions/:ver/next
    const r = await (await pageOf(browser, 'tmod')).request.post(`/api/v1/areas/${src.areaId}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `새 작업 버전 — ${await r.text()}`).toContain(r.status());
    v2 = await editVersion(await pageOf(browser, 'tmod'), src.areaId);
  }
  expect(v2, '원본 새 작업 버전').toBeTruthy();
  await writeDoc(browser, src.areaId, v2!.ver, (w) => { addAttr(w, 'e-code', { id: 'a-cdnm', name: '코드명', phys: 'CD_NM', type: 'V', len: 100, desc: '코드의 이름', s: 'ex', exReason: 'G6B04 시험 예외' }); });
  await confirmArea(browser, src.areaId, 'G6B04 원본 v2 확정');
  srcModel = src;
  return src;
}
test.describe('참조 원본 갱신', () => {
  test('[BH-model-249] P3: [원본 v<m>로 갱신] = 참조를 새 확정본 속성으로 바꾸고 토스트 ‘‘<엔터티>’ 참조를 v<n> → v<m> 확정본으로 갱신했습니다’', async ({ browser }) => {
    test.setTimeout(300_000);
    const src = await confirmedSource(browser);
    const m = await mkModel(browser, '참조249', { entities: [refEntity(src.areaId, 1)], relations: [] });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&focus=e-code', '공통코드');
    const upd = p.locator('#rp-body').getByRole('button', { name: '원본 v2로 갱신' });
    await expect(upd).toBeVisible();
    await upd.click();
    await expect(toasts(p)).toContainText('‘공통코드’ 참조를 v1 → v2 확정본으로 갱신했습니다');
    await serverPoll(browser, m, (d) => ent(d, 'e-code')?.attrs.map((a) => a.name).sort(), ['코드', '코드명'], '참조가 v2 속성으로');
    // 갱신 뒤(TPG6F27-03): 패널 버튼은 새 확정본이 있을 때만 그린다(model.html 1224 — rst && canEdit()) → 사라짐.
    //   다시 갱신할 길은 트리 메뉴뿐이고 그 항목은 흐림 + 이유(app.js 3322 — ‘원본 v<n> 확정본과 같습니다 — 갱신할 것이 없습니다’, 3389 ~ 3397 aria-disabled · title)
    await expect(upd, '갱신 뒤 [원본 v2로 갱신] 버튼 없음').toHaveCount(0);
    const trow = p.locator('#tr-obj [role="treeitem"]').filter({ has: p.locator('.tn1', { hasText: /^공통코드$/ }) });
    await expect(trow, '트리의 참조 엔터티 행').toBeVisible();
    await trow.click({ button: 'right' });
    const menu = p.locator('#tr-ctx');
    await expect(menu).toBeVisible();
    const why = '원본 v2 확정본과 같습니다 — 갱신할 것이 없습니다';
    const refresh = menu.getByRole('menuitem', { name: /^갱신/ });
    await expect(refresh, '트리 메뉴 ‘갱신’ 항목 하나').toHaveCount(1);
    await expect(refresh, '새 확정본이 없으니 ‘· 원본 v<m> 확정본으로’가 붙지 않음').not.toContainText('확정본으로');
    await expect(refresh, '흐림').toHaveAttribute('aria-disabled', 'true');
    await expect(refresh, '이유 표시').toHaveAttribute('title', why);
    await refresh.press('Escape');
    // 닫힘 = 숨김(app.js closeMenu — ctx.hidden = true, 요소는 남음, TPG6F27-R1-03)
    await expect(menu, 'Esc로 트리 메뉴 닫힘').toBeHidden();
  });
});

// ───────────────────────── 엔터티 패널 · 속성 표(읽기) ─────────────────────────
test.describe('엔터티 패널 · 속성 표 — 표시', () => {
  test('[BH-model-250] 엔터티 용어 신청 중 = ‘엔터티 용어 신청 중’ 배지와 ‘분류어 ‘…’ → _<분류>’ 안내', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-prod', '상품');
    const body = p.locator('#rp-body');
    await expect(body.locator('.badge', { hasText: '엔터티 용어 신청 중' })).toBeVisible();
    await expect(body).toContainText(/분류어 ‘[^’]+’ → _[KMA]/);
  });

  test('[BH-model-251] 속성 탭 열 = 상태 점 · PK · 속성명(둘째 줄 물리명 · 물리는 컬럼명/논리명 · 타입) · 도메인 · 필수, FK ‘(FK)’ · 후보 ‘· 후보’ · 속성 없음', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    const head = p.locator('#rpp-attrs table.ag thead th');
    await expect(head).toHaveText(['상태', 'PK', /^속성명\s*\/ 물리명$/, '도메인', '필수']);
    await expect(row(p, 'a-cnm').locator('td').nth(0).locator('.dot-i')).toHaveCount(1); // 상태 점(미등록)
    await expect(row(p, 'a-cnm').locator('td.ag-n')).toContainText('고객명');
    await expect(row(p, 'a-cnm').locator('td.ag-n .s2')).toHaveText('CUST_NM');
    await expect(row(p, 'a-amt').locator('td.ag-n')).toContainText('· 후보');
    await expect(row(p, 'a-cno').getByRole('checkbox', { name: '고객번호 식별자(PK)' })).toBeChecked();
    await expect(row(p, 'a-cno').getByRole('checkbox', { name: '고객번호 필수' })).toBeChecked();
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    await expect(row(p, 'a-ocno').locator('td.ag-n')).toContainText('(FK)');
    await open(p, m, '&mode=L&focus=e-prod', '상품');
    await expect(p.locator('#rpp-attrs')).toContainText('속성이 없습니다');
    await open(p, m, '&mode=P&focus=e-cust', 'CUST');
    await expect(p.locator('#rpp-attrs table.ag thead th').nth(2)).toHaveText(/^컬럼명\s*\/ 논리명 · 타입$/);
    await expect(row(p, 'a-cnm').locator('td.ag-n')).toContainText('CUST_NM');
    await expect(row(p, 'a-cnm').locator('td.ag-n .s2')).toHaveText(/^고객명 · .+/);
    await open(p, m, '&mode=L');
  });

  test('[BH-model-253] 조회 전용(tview) · 참조 엔터티 = 확인란 · 도메인 고정, [속성 추가] · 상세 순서 · 이름 · 삭제 · 입력 칸 숨김, 정의 · 기본값은 읽기 글', async ({ browser }) => {
    const ents = sampleEntities();
    (ents[0]!.attrs![1] as { desc: string }).desc = '고객의 이름';
    const m = await mkModel(browser, '조회253', { entities: ents });
    const v = await pageOf(browser, 'tview');
    await open(v, m, '&mode=L&focus=e-cust&attr=2', '고객');
    await expect(row(v, 'a-cnm')).toHaveClass(/hl/);
    for (const cb of await v.locator('#rpp-attrs table.ag input[type="checkbox"]').all()) await expect(cb).toBeDisabled();
    await expect(v.locator('#rpp-attrs table.ag select')).toHaveCount(0);
    await expect(row(v, 'a-cnm').locator('td.ag-d .ag-fix')).toBeVisible();
    await expect(v.locator('#rp-add')).toBeHidden();
    for (const name of ['위로', '아래로']) await expect(det(v).getByRole('button', { name })).toHaveCount(0);
    await expect(det(v).getByRole('button', { name: /이름/ })).toHaveCount(0);
    await expect(det(v).getByRole('button', { name: /삭제/ })).toHaveCount(0);
    await expect(det(v).locator('input, textarea, select')).toHaveCount(0);
    await expect(det(v)).toContainText('정의');
    await expect(det(v)).toContainText('고객의 이름');
    // 참조 엔터티(편집 권한 있는 tmod라도) — 같은 고정
    const src = await mkModel(browser, '원본253', { entities: [{ id: 'e-code', name: '공통코드', phys: 'CMN_CD', attrs: [A('a-cd', '코드', 'CD', 'V', 10, { pk: true, nn: true })] }], relations: [] });
    const r = await mkModel(browser, '참조253', { entities: [{ id: 'e-code', name: '공통코드', phys: 'CMN_CD', ref: { area: src.areaId, id: 'e-code', ver: 1 }, attrs: [A('a-cd', '코드', 'CD', 'V', 10, { pk: true, nn: true })] }], relations: [] });
    const p = await pageOf(browser, 'tmod');
    await open(p, r, '&mode=L&focus=e-code&attr=1', '공통코드');
    for (const cb of await p.locator('#rpp-attrs table.ag input[type="checkbox"]').all()) await expect(cb).toBeDisabled();
    await expect(p.locator('#rp-add')).toBeHidden();
    await expect(det(p).locator('input, textarea, select')).toHaveCount(0);
    await expect(det(p).getByRole('button', { name: /삭제/ })).toHaveCount(0);
  });

  test('[BH-model-259][BH-model-261] FK 속성의 PK · 필수 확인란, PK 속성의 필수 확인란 = 비활성 + 툴팁 이유', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-ord&attr=2', '주문');
    const pkFk = row(p, 'a-ocno').getByRole('checkbox', { name: '고객번호 식별자(PK)' });
    await expect(pkFk).toBeDisabled();
    await expect(pkFk).toHaveAttribute('title', 'FK의 PK 여부는 관계 유형이 정합니다 — 관계선을 선택해 식별/비식별로 전환하세요');
    const nnFk = row(p, 'a-ocno').getByRole('checkbox', { name: '고객번호 필수' });
    await expect(nnFk).toBeDisabled();
    await expect(nnFk).toHaveAttribute('title', 'FK의 필수 여부는 관계의 선택성(부모가 반드시 있다 · 없어도 된다)이 정합니다 — 관계선을 선택해 바꾸세요');
    const nnPk = row(p, 'a-ono').getByRole('checkbox', { name: '주문번호 필수' });
    await expect(nnPk).toBeDisabled();
    await expect(nnPk).toHaveAttribute('title', 'PK는 항상 필수입니다');
  });

  test('[BH-model-263] FK · 표준 용어 속성의 도메인 = 목록 대신 고정 글자 + 자물쇠 + 이유', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-ord&attr=2', '주문');
    const domFk = row(p, 'a-ocno').locator('td.ag-d');
    await expect(domFk.locator('select')).toHaveCount(0);
    await expect(domFk.locator('.ag-fix')).toHaveAttribute('title', 'FK는 부모 PK의 도메인을 따릅니다');
    await expect(domFk.locator('.ag-fix svg, .ag-fix [data-ic="lock"], .ag-fix .lock, .ag-fix i')).not.toHaveCount(0);
    await expect(det(p)).toContainText('FK는 부모 PK의 도메인을 따릅니다');
    await open(p, m, '&mode=L&focus=e-emp&attr=3', '사원');
    const domStd = row(p, 'a-enm').locator('td.ag-d');
    await expect(domStd.locator('select')).toHaveCount(0);
    await expect(domStd.locator('.ag-fix')).toHaveAttribute('title', '표준 용어가 도메인을 정합니다 — 바꾸려면 용어를 바꾸거나 예외로 등록하세요');
    await expect(det(p)).toContainText('표준 용어가 도메인을 정합니다 — 바꾸려면 용어를 바꾸거나 예외로 등록하세요');
  });

  test('[BH-model-264] 행 클릭 · ↑↓ · Home · End = 그 행 선택 강조 + 아래 선택 행 상세(모델 트리도 따라감)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cnm').click();
    await expect(row(p, 'a-cnm')).toHaveClass(/hl/);
    await expect(row(p, 'a-cnm')).toHaveAttribute('aria-selected', 'true');
    await expect(det(p).locator('.ag-h')).toContainText('고객명');
    await row(p, 'a-cnm').press('ArrowDown');
    await expect(row(p, 'a-amt')).toHaveClass(/hl/);
    await expect(det(p).locator('.ag-h')).toContainText('마일금액');
    await row(p, 'a-amt').press('Home');
    await expect(row(p, 'a-cno')).toHaveClass(/hl/);
    await row(p, 'a-cno').press('End');
    await expect(row(p, 'a-amt')).toHaveClass(/hl/);
    await row(p, 'a-amt').press('ArrowUp');
    await expect(row(p, 'a-cnm')).toHaveClass(/hl/);
    // 모델 트리도 그 속성을 따라감
    await p.locator('#lt-m').click(); // 왼쪽 트리의 ‘모델’ 탭
    // 모델 트리(객체 트리 role=tree)의 선택 항목이 그 속성
    await expect(p.locator('[role="tree"] [role="treeitem"][aria-selected="true"]')).toContainText('고객명');
  });

  test('[BH-model-276] 선택 행 상세 = 머리 · 물리명 · 타입 · 표준 상태 문장 · ‘<부모>에서 받은 FK’', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-emp&attr=3', '사원');
    await expect(det(p).locator('.ag-h')).toContainText('사원명');
    await expect(det(p)).toContainText('물리명');
    await expect(det(p)).toContainText('EMP_NM');
    await expect(det(p)).toContainText('타입');
    await expect(det(p)).toContainText('사전의 표준 용어와 같습니다');
    await open(p, m, '&mode=L&focus=e-ord&attr=2', '주문');
    await expect(det(p).locator('.ag-h')).toContainText('고객번호');
    await expect(det(p)).toContainText('고객에서 받은 FK');
  });

  test('[BH-model-278][BH-model-290] 상세 도메인 목록 = ‘표준 도메인’ · ‘추가 · DBMS 전용 타입 — 표준 외’ 두 묶음, 상세 필수 잠김 = 비활성 + 옆 이유 글', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    // 278 — 도메인 목록: ‘표준 도메인’ · ‘추가 · DBMS 전용 타입 — 표준 외’(약어 · 이름 · DBMS 전용 표시)
    const sel = det(p).locator('select').first();
    await expect(sel.locator('optgroup')).toHaveCount(2);
    expect(await sel.locator('optgroup').evaluateAll((g) => g.map((x) => x.getAttribute('label')))).toEqual(['표준 도메인', '추가 · DBMS 전용 타입 — 표준 외']);
    // 목업 model.html 1043줄: DBMS 전용 타입은 ‘ (<DBMS 이름> 전용)’(dbmsKey — 예: Oracle), 시스템 범위 타입은 ‘ (시스템 전용)’.
    // F-818: 이 묶음의 시스템은 Oracle이고 시드의 DBMS 전용 타입(XML)도 Oracle용(목업 1043 · 1181줄) — ‘(Oracle 전용)’까지 단언한다(다른 DBMS 이름 · 시스템이면 실패).
    await expect(sel.locator('optgroup').nth(1).locator('option').first()).toHaveText(/^\S+ · .+ \(Oracle 전용\)$/);
    // 290 — 필수 잠김(PK): 확인란 비활성 + 옆 이유 글
    await open(p, m, '&mode=L&focus=e-cust&attr=1', '고객');
    await expect(p.locator('#ag-nn')).toBeDisabled();
    await expect(det(p).locator('.ag-nn')).toContainText('— PK는 항상 필수입니다');
  });

  test('[BH-model-282] type.add 있음(tmulti) = 맞는 타입이 없을 때 ‘타입 등록’ 링크(datatypes?add=1&sys&where&back)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmulti');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const a = det(p).getByRole('link', { name: '타입 등록' });
    await expect(a).toBeVisible();
    const u = new URL((await a.getAttribute('href'))!, BASE);
    expect(u.pathname).toMatch(/\/datatypes(\.html)?$/);
    expect(u.searchParams.get('add')).toBe('1');
    expect(u.searchParams.get('sys')).toBe('ERP');
    // 목업 model.html 802 typeHref: where = ‘<영역 이름> · <엔터티>.<속성>’, back = 출발 화면 + 지금 쿼리 그대로
    expect(u.searchParams.get('where'), 'where = 지금 영역 · 엔터티 · 속성').toBe(`${m.name} · 고객.고객명`);
    const back = u.searchParams.get('back') ?? '';
    const here = new URL(p.url());
    const bu = new URL(back, `${BASE}/`);
    expect(bu.pathname, 'back = 모델 화면').toMatch(/\/model(\.html)?$/);
    expect(bu.search, 'back = 출발 쿼리 보존(영역 · 보기 · 초점 · 속성)').toBe(here.search);
  });

  test('[BH-model-283] type.request 있음(tmod) = ‘타입 추가 요청’ 링크(datatypes?req=1…)와 ‘그동안 예외(사유)로 둘 수 있습니다’', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const a = det(p).getByRole('link', { name: '타입 추가 요청' });
    await expect(a).toBeVisible();
    const u = new URL((await a.getAttribute('href'))!, BASE);
    expect(u.pathname).toMatch(/\/datatypes(\.html)?$/);
    expect(u.searchParams.get('req')).toBe('1');
    await expect(det(p)).toContainText('그동안 예외(사유)로 둘 수 있습니다');
    await expect(det(p).getByRole('link', { name: '타입 등록' })).toHaveCount(0);
  });

  test('[BH-model-284] type.add · type.request 둘 다 없음(tbiz) = ‘DA에게 타입 추가를 요청하세요’ 글만', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tbiz');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    await expect(det(p)).toContainText('맞는 타입이 없으면 DA에게 타입 추가를 요청하세요');
    await expect(det(p).getByRole('link', { name: /타입 등록|타입 추가 요청/ })).toHaveCount(0);
  });

  test('[BH-model-291] 제약·인덱스 탭(물리) = PK(<테이블>_PK · 인덱스 자동) · UK · FK(→ 부모 · 재귀 · ON DELETE) · FK 누락 · FK 제외+이유 · FK 인덱스(_IXnn) · 직접 인덱스 · 명명 템플릿 링크', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=P&focus=e-ord', 'ORD');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    const cons = p.locator('#rpp-cons');
    const pk = cons.locator('tr', { hasText: 'ORD_PK' });
    await expect(pk).toContainText('ORD_NO');
    await expect(pk).toContainText('인덱스 자동');
    const fk = cons.locator('tr[data-kind="FK"]');
    await expect(fk).toHaveCount(1);
    await expect(fk).toContainText('CUST_NO');
    await expect(fk).toContainText('→ CUST · ON DELETE CASCADE');
    // FK 인덱스 행 하나 · 이름 칸 = <테이블>_IX<nn>(목업 model.html 1186 · app.js 789 padStart(2) — G6F38). 행 글자는 칸이 붙어(‘ORD_IX01CUST_NO’) \b가 안 걸려 이름 칸만 본다
    const ix = cons.locator('tr', { hasText: 'FK 인덱스' });
    await expect(ix).toHaveCount(1);
    await expect(ix.locator('td').nth(1)).toHaveText(/^ORD_IX\d{2}$/);
    await expect(cons.getByRole('link', { name: '이름은 명명 템플릿을 따릅니다' })).toBeVisible();
    await open(p, m, '&mode=P&focus=e-cust', 'CUST');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    await expect(p.locator('#rpp-cons tr', { hasText: 'CUST_UK1' })).toContainText('CUST_NM');
    await open(p, m, '&mode=P&focus=e-emp', 'EMP');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    await expect(p.locator('#rpp-cons tr[data-kind="FK"]', { hasText: 'MGR_NO' })).toContainText('→ EMP (재귀) · ON DELETE SET NULL');
    await open(p, m, '&mode=P&focus=e-log', 'LOG');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    const lc = p.locator('#rpp-cons');
    await expect(lc).toContainText('FK 누락');
    await expect(lc).toContainText('FK 제외');
    await expect(lc).toContainText(FKX);
    await expect(lc.locator('tr', { hasText: 'LOG_IX91' })).toContainText('LOG_NO');
    await open(p, m, '&mode=L');
  });

  test('[BH-model-292] 테이블 물리명이 없음 = 표 대신 경고 ‘테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고’', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=P&focus=e-tmp');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    await expect(p.locator('#rpp-cons')).toContainText('테이블 물리명이 정해지지 않아 제약조건 이름을 만들 수 없습니다 — 게이트 A 경고');
    await expect(p.locator('#rpp-cons table')).toHaveCount(0);
    await open(p, m, '&mode=L');
  });

  test('[BH-model-299] 관계 탭 = 관계마다 ‘<부모> → <자식> (1:N 비식별|1:N 식별|…)’, 없으면 ‘관계 없음’', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    await p.getByRole('tab', { name: /^관계/ }).click();
    const li = p.locator('#rel-list li');
    await expect(li).toHaveText(['고객 → 주문 (1:N 비식별)', '주문 → 주문상세 (1:N 식별)']);
    await open(p, m, '&mode=L&focus=e-prod', '상품');
    await p.getByRole('tab', { name: /^관계/ }).click();
    await expect(p.locator('#rpp-rels')).toContainText('관계 없음');
  });
});

// ───────────────────────── 속성 편집 — 쓰기(시험마다 새 모델) ─────────────────────────
test.describe('속성 편집 표 — 편집', () => {
  test('[BH-model-275] Alt+Enter · Insert · [속성 추가 (Alt+Enter)] = 캔버스에 새 속성 입력 행이 열림 · 버튼 옆 보기별 안내', async ({ browser }) => {
    const m = await mkModel(browser, '추가275');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await expect(p.locator('#rp-add')).toHaveText('속성 추가 (Alt+Enter)');
    await expect(p.locator('#rpp-attrs .caption').filter({ hasText: '입력하면 표준 용어를 바로 제안합니다' })).toHaveCount(1);
    for (const how of ['button', 'Alt+Enter', 'Insert'] as const) {
      if (how === 'button') await p.locator('#rp-add').click();
      else {
        await row(p, 'a-cno').click();
        await p.keyboard.press(how);
      }
      const inp = p.getByRole('combobox', { name: '속성 이름' });
      await expect.soft(inp, `${how} — 캔버스 입력 칸`).toBeVisible(); // 세 방법 모두 판정(soft)
      await expect.soft(inp.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " react-flow__node ")]'), `${how} — 캔버스(고객 상자) 안`).toHaveAttribute('data-id', 'e-cust');
      if (await inp.isVisible()) await inp.press('Escape');
      await expect(inp).toBeHidden();
    }
  });

  test('[BH-model-254] 입력 중인 새 속성 행 = 속성 표에 ‘입력 중 — 캔버스의 입력 칸에서 용어를 고르세요 · Enter 저장 · Esc 취소’', async ({ browser }) => {
    const m = await mkModel(browser, '입력중254');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await p.locator('#rp-add').click();
    await expect(p.getByRole('combobox', { name: '속성 이름' })).toBeVisible();
    await expect(p.locator('#rpp-attrs tr', { hasText: '입력 중 — 캔버스의 입력 칸에서 용어를 고르세요 · Enter 저장 · Esc 취소' })).toHaveCount(1);
  });

  test('[BH-model-255] PK 확인란 켜기(자식에 같은 이름 없음) = PK · 필수 · PK 묶음으로 · 자식 FK 퍼짐 · 토스트 + [실행 취소]', async ({ browser }) => {
    const m = await mkModel(browser, 'PK켜기255');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-amt').getByRole('checkbox', { name: '마일금액 식별자(PK)' }).check();
    const t = toasts(p).locator('.toast').filter({ hasText: '‘마일금액’을 식별자(PK)로 지정했습니다' }).last();
    await expect(t).toContainText(/‘마일금액’을 식별자\(PK\)로 지정했습니다 — 필수가 켜졌습니다 · 자식 엔터티 FK 1개 추가/);
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    expect(await p.locator('#rpp-attrs tbody tr[data-a]').evaluateAll((r) => r.map((x) => x.getAttribute('data-a')))).toEqual(['a-cno', 'a-amt', 'a-cnm']);
    await expect(row(p, 'a-amt').getByRole('checkbox', { name: '마일금액 필수' })).toBeChecked();
    await serverPoll(browser, m, (d) => ({ pk: attrOf(d, 'e-cust', 'a-amt')?.pk, nn: attrOf(d, 'e-cust', 'a-amt')?.nn, child: ent(d, 'e-ord')?.attrs.some((a) => a.name === '마일금액') }), { pk: true, nn: true, child: true }, 'PK · 필수 · 자식 FK');
  });

  test('[BH-model-256] PK 끄기(이 PK를 받은 자식 FK 없음) = PK에서 빠지고 토스트 ‘‘<속성>’을 식별자에서 뺐습니다’', async ({ browser }) => {
    const m = await mkModel(browser, 'PK끄기256');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-dtl', '주문상세');
    await row(p, 'a-dseq').getByRole('checkbox', { name: '상세순번 식별자(PK)' }).uncheck();
    await expect(band(p)).toHaveCount(0);
    await expect(toasts(p)).toContainText('‘상세순번’을 식별자에서 뺐습니다');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-dtl', 'a-dseq')?.pk, false, 'PK 해제');
  });

  test('[BH-model-257] PK 끄기(자식 FK 있음) = 바로 바꾸지 않고 확인 띠(FK만 풀림 · FK 대기 · 자식 식별자로 남음 · 영향 목록 · [자식 FK도 삭제] 없음)', async ({ browser }) => {
    const m = await mkModel(browser, 'PK끄기258');
    const p = await pageOf(browser, 'tmod');
    // 식별 관계 자식 — ‘자식 식별자(PK)로 남음’
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    await row(p, 'a-ono').getByRole('checkbox', { name: '주문번호 식별자(PK)' }).click(); // 확인 띠가 먼저 — 확인란은 그대로(uncheck 아님)
    await expect(band(p)).toContainText('‘주문번호’를 식별자에서 뺄까요?');
    await expect(band(p)).toContainText('자식 식별자(PK)로 남음');
    await band(p).getByRole('button', { name: '취소 (Esc)' }).click();
    await expect(band(p)).toHaveCount(0);
    // 마지막 식별자 · 비식별 자식
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cno').getByRole('checkbox', { name: '고객번호 식별자(PK)' }).click();
    const b = band(p);
    await expect(b).toContainText('‘고객번호’를 식별자에서 뺄까요?');
    await expect(b).toContainText('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다');
    await expect(b).toContainText('FK 대기');
    await expect(b.locator('li')).toContainText([/주문\.고객번호.*일반 속성으로 남음/]);
    await expect(b.getByRole('button', { name: '취소 (Esc)' })).toBeVisible();
    await expect(b.getByRole('button', { name: '자식 FK도 삭제' })).toHaveCount(0);
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cno')?.pk, true, '확인 전에는 바뀌지 않음');
  });

  test('[BH-model-258] PK 빼기 확인 띠 [확인] = 자식 FK는 일반 속성으로 · 관계 유지 · 토스트 + [실행 취소] · [이 컬럼도 지우기]', async ({ browser }) => {
    const m = await mkModel(browser, 'PK끄기258b');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cno').getByRole('checkbox', { name: '고객번호 식별자(PK)' }).click();
    await band(p).getByRole('button', { name: '확인', exact: true }).click();
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객번호’를 식별자에서 뺐습니다' }).last();
    await expect(t).toContainText('‘고객번호’를 식별자에서 뺐습니다 · 자식 FK 1개는 일반 속성으로 남김');
    await expect(t).toContainText('관계 유지');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(t.getByRole('button', { name: '이 컬럼도 지우기' })).toBeVisible();
    await serverPoll(browser, m, (d) => ({ pk: attrOf(d, 'e-cust', 'a-cno')?.pk, kept: !!attrOf(d, 'e-ord', 'a-ocno'), rel: d.relations.some((r) => r.id === 'r-co'), fk: d.relations.find((r) => r.id === 'r-co')?.fk.length }), { pk: false, kept: true, rel: true, fk: 0 }, '자식 속성 남김 · 관계 유지 · FK 짝 풀림');
  });

  test('[BH-model-260][BH-model-267] 필수 확인란 = 켬/끔 + 화면 읽기 ‘<속성> 필수 켬|끔’ · 행에서 Space = PK · N = 필수 · 못 바꾸면 이유 토스트', async ({ browser }) => {
    const m = await mkModel(browser, '필수260');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    const nn = row(p, 'a-cnm').getByRole('checkbox', { name: '고객명 필수' });
    await nn.check();
    await expect(p.locator('#ag-live')).toHaveText('고객명 필수 켬');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.nn, true, '필수 켬');
    await nn.uncheck();
    await expect(p.locator('#ag-live')).toHaveText('고객명 필수 끔');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.nn, false, '필수 끔');
    // 267 — N = 필수, Space = PK
    await row(p, 'a-cnm').click();
    await row(p, 'a-cnm').press('n');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.nn, true, 'N = 필수 켬');
    await row(p, 'a-cnm').press(' ');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.pk, true, 'Space = PK 켬');
    // 바꿀 수 없으면 이유 토스트 — PK 행의 N · FK 행의 Space
    await row(p, 'a-cno').click();
    await row(p, 'a-cno').press('n');
    await expect(toasts(p)).toContainText('PK는 항상 필수입니다');
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    await row(p, 'a-ocno').click();
    await row(p, 'a-ocno').press(' ');
    await expect(toasts(p)).toContainText('FK의 PK 여부는 관계 유형이 정합니다');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-ord', 'a-ocno')?.pk, false, 'FK는 PK로 바뀌지 않음');
  });

  test('[BH-model-262] 도메인 바꾸기 = 도메인 · 매핑 타입으로, PK면 자식 FK도 · 토스트 ‘‘<속성>’ 도메인을 <도메인>(으)로 바꿨습니다( · 타입 …)( · 자식 FK n개도 같이)’ + [실행 취소]', async ({ browser }) => {
    // 표준 도메인 둘(사전 — 시드 공통표준): 부모 PK · 자식 FK를 D1로 시작해 D2(다른 데이터 타입 · 길이)로 바꾼다
    const p = await pageOf(browser, 'tmod');
    const sr = await p.request.get('/api/v1/dictionary/search?kind=domain&limit=50');
    expect(sr.status(), `도메인 검색 — ${await sr.text()}`).toBe(200);
    const items = ((await sr.json()) as { items: Array<{ id: string; name: string; kind: string }> }).items.filter((x) => x.kind === 'domain');
    const detail = async (id: string) => {
      const r = await p.request.get(`/api/v1/dictionary/domain/${encodeURIComponent(id)}`);
      expect(r.status(), `도메인 상세 — ${await r.text()}`).toBe(200);
      return ((await r.json()) as { name: string; domain: { dataType: string; length: number | null } }) ;
    };
    const doms: Array<{ name: string; dataType: string; length: number | null }> = [];
    for (const it of items.slice(0, 40)) {
      const d = await detail(it.id);
      if (!doms.some((x) => x.dataType === d.domain.dataType && x.length === d.domain.length)) doms.push({ name: d.name, dataType: d.domain.dataType, length: d.domain.length });
      if (doms.length >= 2) break;
    }
    expect(doms.length, '데이터 타입 · 길이가 다른 표준 도메인 둘').toBe(2);
    const [d1, d2] = doms as [(typeof doms)[number], (typeof doms)[number]];
    const ents = sampleEntities();
    Object.assign(ents[0]!.attrs![0]!, { dom: d1.name });
    Object.assign(ents[1]!.attrs![1]!, { dom: d1.name });
    const m = await mkModel(browser, '도메인262', { entities: ents });
    const before = await serverDoc(browser, m);
    const t0 = { p: attrOf(before, 'e-cust', 'a-cno')!, c: attrOf(before, 'e-ord', 'a-ocno')! };
    await open(p, m, '&mode=L&focus=e-cust&attr=1', '고객');
    const sel = row(p, 'a-cno').getByRole('combobox', { name: '고객번호 도메인' });
    await expect(sel, '행의 도메인 목록(목업 988)').toBeVisible();
    await expect(sel.locator('option', { hasText: d2.name }), `목록에 표준 도메인 ${d2.name}`).toHaveCount(1);
    await sel.selectOption({ label: d2.name }); // 빈 값 옵션이 아니라 이름으로 고름
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객번호’ 도메인을' }).last();
    // 목업 1078: ‘‘<속성>’ 도메인을 <도메인>(으)로 바꿨습니다( · 타입 <매핑 타입>)( · 자식 FK n개도 같이)’
    await expect(t).toContainText(new RegExp(`‘고객번호’ 도메인을 ${d2.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\(으\\)로 바꿨습니다 · 타입 \\S+ · 자식 FK 1개도 같이`));
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    // 서버: 부모 PK · 자식 FK 모두 도메인 = D2, 타입 · 길이 = D2의 시스템 매핑(둘이 같고, D1 때 값에서 바뀜)
    await expect.poll(async () => {
      const d = await serverDoc(browser, m);
      const a = attrOf(d, 'e-cust', 'a-cno')!, c = attrOf(d, 'e-ord', 'a-ocno')!;
      return { pDom: a.dom, cDom: c.dom, sameType: a.type === c.type && a.len === c.len, changed: a.type !== t0.p.type || a.len !== t0.p.len, len: a.len };
    }, { message: '부모 PK · 자식 FK 도메인 · 타입', timeout: 15_000 }).toEqual({ pDom: d2.name, cDom: d2.name, sameType: true, changed: true, len: d2.length });
  });

  test('[BH-model-265] 행 두 번 클릭 · F2 · 상세 [이름] = 캔버스의 그 속성 이름 입력 칸(용어 제안)', async ({ browser }) => {
    const m = await mkModel(browser, '이름265');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    const inp = p.getByRole('combobox', { name: '속성 이름' });
    for (const how of ['dblclick', 'F2', 'button'] as const) {
      if (how === 'dblclick') await row(p, 'a-cnm').dblclick();
      else {
        await row(p, 'a-cnm').click();
        if (how === 'F2') await row(p, 'a-cnm').press('F2');
        else await det(p).getByRole('button', { name: '이름' }).click();
      }
      // 세 가지 방법을 모두 판정(soft) — 앞 방법의 실패가 뒤를 가리지 않게
      await expect.soft(inp, how).toBeVisible();
      if (!(await inp.isVisible())) continue;
      await expect.soft(inp, how).toHaveValue('고객명');
      await expect.soft(inp.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " react-flow__node ")]'), `${how} — 캔버스 안 입력 칸`).toHaveCount(1);
      await inp.press('Escape');
      await expect(inp).toBeHidden();
    }
  });

  test('[BH-model-266] Alt+↑↓ · 상세 [위로] · [아래로] = 같은 묶음 안에서 순서 · ‘<속성> <n>번째로 이동’ · 끝이면 버튼 비활성 · 토스트', async ({ browser }) => {
    const m = await mkModel(browser, '순서266');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cnm').click();
    await expect(det(p).getByRole('button', { name: '위로' })).toBeDisabled(); // 일반 속성 묶음의 맨 위
    await row(p, 'a-cnm').press('Alt+ArrowDown');
    await expect(p.locator('#ag-live')).toHaveText('고객명 3번째로 이동');
    await serverPoll(browser, m, (d) => ent(d, 'e-cust')?.attrs.map((a) => a.id), ['a-cno', 'a-amt', 'a-cnm'], 'Alt+↓ 순서');
    await expect(det(p).getByRole('button', { name: '아래로' })).toBeDisabled();
    await row(p, 'a-cnm').press('Alt+ArrowDown');
    await expect(toasts(p)).toContainText('일반 속성은 일반 속성끼리 순서를 바꿉니다 — 맨 아래입니다');
    await det(p).getByRole('button', { name: '위로' }).click();
    await serverPoll(browser, m, (d) => ent(d, 'e-cust')?.attrs.map((a) => a.id), ['a-cno', 'a-cnm', 'a-amt'], '[위로] 순서');
    // 식별자 묶음 — 맨 위에서 Alt+↑
    await row(p, 'a-cno').click();
    await row(p, 'a-cno').press('Alt+ArrowUp');
    await expect(toasts(p)).toContainText('식별자는 식별자끼리 순서를 바꿉니다 — 맨 위입니다');
  });

  test('[BH-model-268] 행에서 Enter = 선택 안 된 행이면 선택, 선택된 행이면 상세의 도메인 칸으로 포커스', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=1', '고객');
    await expect(row(p, 'a-cno')).toHaveClass(/hl/);
    await row(p, 'a-cnm').focus();
    await p.keyboard.press('Enter');
    await expect(row(p, 'a-cnm')).toHaveClass(/hl/);
    await expect(det(p).locator('.ag-h')).toContainText('고객명');
    await row(p, 'a-cnm').focus();
    await p.keyboard.press('Enter');
    const focused = p.locator(':focus');
    await expect(focused).toHaveCount(1);
    // 상세의 도메인 칸 = 상세 첫 목록(278의 ‘표준 도메인’ 묶음을 가진 목록)
    expect(await focused.evaluate((el) => !!el.closest('.ag-det') && el.tagName === 'SELECT' && el === el.closest('.ag-det')!.querySelector('select') && !!el.querySelector('optgroup[label="표준 도메인"]'))).toBe(true);
  });

  test('[BH-model-269] Delete · 상세 [삭제] — 영향 없는 속성 = 바로 지우고 토스트 ‘‘<속성>’을 삭제했습니다’ + [실행 취소]', async ({ browser }) => {
    const m = await mkModel(browser, '삭제269');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cnm').click();
    await row(p, 'a-cnm').press('Delete');
    await expect(band(p)).toHaveCount(0);
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객명’을 삭제했습니다' }).last();
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await serverPoll(browser, m, (d) => !!attrOf(d, 'e-cust', 'a-cnm'), false, '지움');
    await t.getByRole('button', { name: '실행 취소' }).click();
    await serverPoll(browser, m, (d) => !!attrOf(d, 'e-cust', 'a-cnm'), true, '실행 취소로 되살림');
    // 상세 [삭제]
    await row(p, 'a-amt').click();
    await det(p).getByRole('button', { name: '삭제' }).click();
    await expect(toasts(p)).toContainText('‘마일금액’을 삭제했습니다');
    await serverPoll(browser, m, (d) => !!attrOf(d, 'e-cust', 'a-amt'), false, '[삭제]');
  });

  test('[BH-model-270][BH-model-272][BH-model-274][BH-model-273] 자식 FK를 가진 마지막 PK Delete = 확인 띠(FK만 풀림 · 마지막 식별자 · [자식 FK도 삭제] 없음) · Esc = 닫고 그 행으로 · [확인] = 토스트', async ({ browser }) => {
    const m = await mkModel(browser, '삭제270');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust', '고객');
    await row(p, 'a-cno').click();
    await row(p, 'a-cno').press('Delete');
    const b = band(p);
    await expect(b).toContainText('‘고객번호’를 삭제할까요?');
    await expect(b).toContainText('이 PK를 받은 자식 FK 1개는 FK만 풀리고 속성은 남습니다. 관계는 그대로입니다');
    await expect(b.locator('li')).toContainText([/주문\.고객번호/]);
    await expect(b).toContainText('마지막 식별자입니다 — 지우면 이 엔터티는 식별자 없음이 되고, 자식 관계의 FK를 만들 수 없습니다.');
    await expect(b.getByRole('button', { name: '취소 (Esc)' })).toBeVisible();
    await expect(b.getByRole('button', { name: '확인', exact: true })).toBeVisible();
    await expect(b.getByRole('button', { name: '자식 FK도 삭제' })).toHaveCount(0);
    // 274 — Esc = 띠 닫힘 · 그 행으로 포커스
    await p.keyboard.press('Escape');
    await expect(b).toHaveCount(0);
    await expect(row(p, 'a-cno')).toBeFocused();
    // [취소 (Esc)] 버튼도 같음
    await row(p, 'a-cno').press('Delete');
    await band(p).getByRole('button', { name: '취소 (Esc)' }).click();
    await expect(band(p)).toHaveCount(0);
    await expect(row(p, 'a-cno')).toBeFocused();
    await serverPoll(browser, m, (d) => !!attrOf(d, 'e-cust', 'a-cno'), true, '취소 = 그대로');
    // 273 — [확인]
    await row(p, 'a-cno').press('Delete');
    await band(p).getByRole('button', { name: '확인', exact: true }).click();
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객번호’를 삭제했습니다' }).last();
    await expect(t).toContainText('‘고객번호’를 삭제했습니다 · 자식 FK 1개는 일반 속성으로 남김 · 관계 유지');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(t.getByRole('button', { name: '이 컬럼도 지우기' })).toBeVisible();
    await serverPoll(browser, m, (d) => ({ gone: !attrOf(d, 'e-cust', 'a-cno'), kept: !!attrOf(d, 'e-ord', 'a-ocno'), rel: d.relations.some((r) => r.id === 'r-co') }), { gone: true, kept: true, rel: true }, 'PK 지움 · 자식 속성 남김 · 관계 유지');
  });

  test('[BH-model-271][BH-model-273] 관계에 속한 FK Delete = 확인 띠 ‘관계 <부모 → 자식>의 FK입니다. …’ + [속성만 삭제 (관계 유지)] · [관계까지 삭제] → 고른 대로 · 토스트', async ({ browser }) => {
    const m = await mkModel(browser, 'FK삭제271');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-ord', '주문');
    await row(p, 'a-ocno').click();
    await row(p, 'a-ocno').press('Delete');
    const b = band(p);
    await expect(b).toContainText('‘고객번호’를 삭제할까요?');
    await expect(b).toContainText('관계 고객 → 주문의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다.');
    await expect(b.getByRole('button', { name: '속성만 삭제 (관계 유지)' })).toBeVisible();
    await expect(b.getByRole('button', { name: '관계까지 삭제' })).toBeVisible();
    await b.getByRole('button', { name: '속성만 삭제 (관계 유지)' }).click();
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객번호’를 삭제했습니다' }).last();
    await expect(t).toContainText('‘고객번호’를 삭제했습니다 · 관계는 FK 누락으로 남습니다');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await serverPoll(browser, m, (d) => ({ gone: !attrOf(d, 'e-ord', 'a-ocno'), rel: d.relations.some((r) => r.id === 'r-co') }), { gone: true, rel: true }, '속성만 지움 · 관계 남음');
    // [관계까지 삭제] — 새 모델
    const m2 = await mkModel(browser, 'FK삭제271b');
    await open(p, m2, '&mode=L&focus=e-ord', '주문');
    await row(p, 'a-ocno').click();
    await row(p, 'a-ocno').press('Delete');
    await band(p).getByRole('button', { name: '관계까지 삭제' }).click();
    await expect(toasts(p).locator('.toast').filter({ hasText: '‘고객번호’를 삭제했습니다' }).last()).toContainText('관계 1개 삭제');
    await serverPoll(browser, m2, (d) => ({ gone: !attrOf(d, 'e-ord', 'a-ocno'), rel: d.relations.some((r) => r.id === 'r-co') }), { gone: true, rel: false }, '속성 · 관계 지움');
  });

  test('[BH-model-277] 미등록 속성(편집 가능) 상세 = [표준 맞추기](standardize?area&f=todo&e&a) · [용어 자동분석] · [예외로 유지](예외 창)', async ({ browser }) => {
    const m = await mkModel(browser, '표준277');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const std = det(p).getByRole('link', { name: '표준 맞추기' });
    await expect(std).toBeVisible();
    const u = new URL((await std.getAttribute('href'))!, BASE);
    expect(u.pathname).toMatch(/\/standardize(\.html)?$/);
    expect(u.searchParams.get('area')).toBe(m.areaId);
    expect(u.searchParams.get('f')).toBe('todo');
    expect(u.searchParams.get('e')).toBe('e-cust');
    expect(u.searchParams.get('a')).toBe('a-cnm');
    await expect(det(p).getByRole('link', { name: '용어 자동분석' }).or(det(p).getByRole('button', { name: '용어 자동분석' }))).toBeVisible();
    await det(p).getByRole('button', { name: '예외로 유지' }).click();
    const dlg = p.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('고객명');
    await expect(dlg).toContainText('예외');
  });

  test('[BH-model-279][BH-model-276] 표준 외 타입 고르기 = 도메인 비우고 물리 타입 · 토스트 ‘‘<속성>’ 타입을 <약어>(<이름>)로 골랐습니다 — 표준 외 타입 · <물리 타입|매핑 없음>’ · 상세 ‘표준 외 타입 · <약어>’ 배지', async ({ browser }) => {
    // 도메인이 있는 속성에서 시작(도메인을 비우는지 보려고). 표준 외 타입은 시드의 DBMS 전용 타입 XML(XML 문서 · Oracle 물리 XMLTYPE · 길이 인자 없음)뿐 —
    // 길이 인자를 받는 표준 외 타입은 시드에 없고 등록 API · 화면도 없어 만들 수 없다(보고). 그래서 ‘길이 인자 없음 = 길이 칸 없음’을 단언한다(목업 1043).
    const ents = sampleEntities();
    Object.assign(ents[0]!.attrs![1]!, { dom: '명V100' });
    const m = await mkModel(browser, '표준외279', { entities: ents });
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.dom, '명V100', '시작 = 도메인 있음');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const sel = det(p).locator('select').first();
    const ext = sel.locator('optgroup[label="추가 · DBMS 전용 타입 — 표준 외"] option', { hasText: /^XML · / });
    await expect(ext, '표준 외 타입 XML').toHaveCount(1);
    await sel.selectOption((await ext.getAttribute('value'))!);
    // 목업 1075: ‘‘<속성>’ 타입을 <약어>(<이름>)로 골랐습니다 — 표준 외 타입 · <물리 타입|매핑 없음>’ — ERP = Oracle → XMLTYPE, 인자 없음이라 ‘길이를 입력하세요’ 없음
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객명’ 타입을' }).last();
    await expect(t).toContainText('‘고객명’ 타입을 XML(XML 문서)로 골랐습니다 — 표준 외 타입 · XMLTYPE');
    await expect(t).not.toContainText('길이를 입력하세요');
    await expect(det(p).locator('.badge', { hasText: '표준 외 타입 · XML' })).toBeVisible();
    await expect(det(p).getByLabel(/^(길이|초 아래 자릿수)$/), '길이 인자 없는 타입 = 길이 칸 없음').toHaveCount(0);
    await serverPoll(browser, m, (d) => ({ type: attrOf(d, 'e-cust', 'a-cnm')?.type, dom: attrOf(d, 'e-cust', 'a-cnm')?.dom ?? null }), { type: 'XML', dom: null }, '표준 외 타입 · 도메인 비움');
  });

  test('[BH-model-280][BH-model-281] 길이 칸 — 숫자 아님 = 토스트 ‘길이는 숫자로 입력하세요’ · 반영 안 함, 숫자 = 물리 타입 다시 계산 · 화면 읽기 ‘길이 <n> · <타입>’', async ({ browser }) => {
    const m = await mkModel(browser, '길이280');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const len = det(p).getByLabel('길이', { exact: true });
    await len.fill('1a');
    await len.blur();
    await expect(toasts(p)).toContainText('길이는 숫자로 입력하세요');
    await expect(len).toHaveValue('100');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.len, 100, '숫자 아님 = 반영 안 함');
    // 281 — 물리 보기에서 길이 전후 물리 타입(컬럼 행 둘째 줄 ‘<논리명> · <물리 타입>’)이 다시 계산되고 화면 읽기 ‘길이 <n> · <그 물리 타입>’
    await open(p, m, '&mode=P&focus=e-cust&attr=2', 'CUST');
    const physOf = async () => ((await row(p, 'a-cnm').locator('.s2').textContent()) ?? '').split(' · ').slice(1).join(' · ').trim();
    const before = await physOf();
    expect(before, '길이 100의 물리 타입').toMatch(/\(100\)/);
    const len2 = det(p).getByLabel('길이', { exact: true });
    await len2.fill('120');
    await len2.blur();
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.len, 120, '길이 120');
    await expect.poll(physOf, { message: '길이 120의 물리 타입' }).toMatch(/\(120\)/);
    const after = await physOf();
    expect(after).not.toBe(before);
    await expect(det(p).locator('[aria-live]').or(p.locator('#ag-live')).filter({ hasText: `길이 120 · ${after}` })).toHaveCount(1);
  });

  // ── F-673(T-P3-404): 길이 인자를 받는 표준 외 타입 — 데이터 타입 화면에서 tda가 등록 · 매핑한 뒤 모델 속성에서 고른다 ──
  /** 데이터 타입 화면에서 추가 타입(기관 공통)을 등록한다(다시 돌면 이미 있으니 건너뜀) */
  async function addType(browser: Browser, ab: string, name: string, arg: 'n' | 'f', oracle: string): Promise<void> {
    const q = await pageOf(browser, 'tda');
    await q.goto('/datatypes');
    await expect(q.locator('#rows tr[data-ab="V"]')).toBeVisible({ timeout: 20_000 });
    if (await q.locator(`#rows tr[data-ab="${ab}"]`).count()) return;
    await q.locator('#b-add').click();
    await q.locator('#t-ab').fill(ab);
    await q.locator('#t-n').fill(name);
    await q.locator('#t-arg').selectOption(arg);
    await q.locator('#tp-Oracle').fill(oracle);
    await q.locator('#t-why').fill('F-673 시험');
    await q.locator('#t-go').click();
    await expect(q.locator('#t-imp')).toBeVisible();
    await q.getByRole('button', { name: '확인하고 저장' }).click();
    await expect(toasts(q).locator('.toast').filter({ hasText: `${ab} ${name} 등록` }).first()).toBeVisible();
  }
  /** 길이 타입 WV(시드의 NV와 다른 것 — 화면 등록까지 확인) — 통합ERP 매핑 0 ~ 2000 NVARCHAR2(n) · 2001 ~ 4000 NCLOB(상한 4000) */
  async function lenType(browser: Browser): Promise<void> {
    await addType(browser, 'WV', '국가 문자', 'n', 'NVARCHAR2(n)');
    const q = await pageOf(browser, 'tda');
    await q.goto('/datatypes?sys=ERP#map');
    await expect(q.locator('#tm-WV-0-t')).toHaveValue('NVARCHAR2(n)', { timeout: 20_000 });
    if (await q.locator('#tm-WV-1-t').count()) return;
    await q.locator('[data-add="WV"]').click();
    await q.locator('#tm-WV-0-hi').fill('2000');
    await q.locator('#tm-WV-1-lo').fill('2001');
    await q.locator('#tm-WV-1-hi').fill('4000');
    await q.locator('#tm-WV-1-t').fill('NCLOB');
    await expect(q.locator('#tm-err')).toBeEmpty();
    await q.locator('#tm-save').click();
    await expect(toasts(q).locator('.toast').filter({ hasText: '매핑 1건을 저장했습니다' }).first()).toBeVisible();
  }
  const typeOption = (p: Page, ab: string) => det(p).locator(`#ag-dom option[value="@${ab}"]`);
  const pickType = (p: Page, ab: string) => det(p).locator('#ag-dom').selectOption(`@${ab}`);
  const live = (p: Page, text: string) => det(p).locator('[aria-live]').or(p.locator('#ag-live')).filter({ hasText: text });
  /** 고객명 = 도메인 있음 · 길이 없음 */
  const noLenEntities = () => {
    const ents = sampleEntities();
    Object.assign(ents[0]!.attrs![1]!, { dom: '명V100', len: null });
    return ents;
  };

  test('[BH-model-279] 길이 인자를 받는 표준 외 타입 고르기 = 도메인 비움 · 토스트 ‘… · 길이를 입력하세요’ · 길이 칸이 나옴', async ({ browser }) => {
    test.setTimeout(120_000);
    await lenType(browser);
    const m = await mkModel(browser, '길이279', { entities: noLenEntities() });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    await expect(typeOption(p, 'WV')).toHaveCount(1);
    await pickType(p, 'WV');
    const t = toasts(p).locator('.toast').filter({ hasText: '‘고객명’ 타입을' }).last();
    await expect(t).toContainText('‘고객명’ 타입을 WV(국가 문자)로 골랐습니다 — 표준 외 타입 · NVARCHAR2 · 길이를 입력하세요');
    await expect(det(p).locator('.badge', { hasText: '표준 외 타입 · WV' })).toBeVisible();
    await expect(det(p).getByLabel('길이', { exact: true })).toBeEditable();
    await expect(det(p).getByLabel('길이', { exact: true })).toHaveValue('');
    await serverPoll(browser, m, (d) => ({ type: attrOf(d, 'e-cust', 'a-cnm')?.type, dom: attrOf(d, 'e-cust', 'a-cnm')?.dom ?? null }), { type: 'WV', dom: null }, '표준 외 타입 · 도메인 비움');
  });

  test('[BH-model-281] 표준 외 타입의 길이 — 값에 따라 물리 타입이 다시 계산됨(NVARCHAR2(30) → NCLOB) · 화면 읽기 ‘길이 <n> · <타입>’', async ({ browser }) => {
    test.setTimeout(120_000);
    await lenType(browser);
    const m = await mkModel(browser, '길이281', { entities: noLenEntities() });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=P&focus=e-cust&attr=2', 'CUST');
    await pickType(p, 'WV');
    const len = det(p).getByLabel('길이', { exact: true });
    for (const [n, phys] of [['30', 'NVARCHAR2(30)'], ['2000', 'NVARCHAR2(2000)'], ['3000', 'NCLOB']] as const) {
      await len.fill(n);
      await len.blur();
      await expect(live(p, `길이 ${n} · ${phys}`)).toHaveCount(1);
      await expect(row(p, 'a-cnm').locator('.s2')).toHaveText(`고객명 · ${phys}`);
      await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.len, Number(n), `길이 ${n}`);
    }
    await len.fill('3x');
    await len.blur();
    await expect(toasts(p)).toContainText('길이는 숫자로 입력하세요');
    await expect(len).toHaveValue('3000');
  });

  test('[BH-model-281] 매핑 상한을 넘는 길이 = 범위 경고 토스트', async ({ browser }) => {
    test.setTimeout(120_000);
    await lenType(browser);
    const m = await mkModel(browser, '상한281', { entities: noLenEntities() });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    await pickType(p, 'WV');
    const len = det(p).getByLabel('길이', { exact: true });
    await len.fill('5000');
    await len.blur();
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.len, 5000, '길이 5000');
    // 목업 model.html 1104 — 물리 타입 경고(rules physType CLAMPED 문구)를 알림으로 보인다
    await expect(toasts(p)).toContainText('DBMS 상한 4000(으)로 줄임');
  });

  test('[BH-model-279] 초 아래 자릿수 인자(f)면 칸 이름이 ‘초 아래 자릿수’', async ({ browser }) => {
    test.setTimeout(120_000);
    await addType(browser, 'TZ', '시간대 일시', 'f', 'TIMESTAMP(p)');
    const m = await mkModel(browser, '자릿수279', { entities: noLenEntities() });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    await pickType(p, 'TZ');
    await expect(det(p).locator('.badge', { hasText: '표준 외 타입 · TZ' })).toBeVisible();
    // 목업 model.html 1071
    await expect(det(p).getByLabel('초 아래 자릿수', { exact: true })).toBeEditable();
    await expect(det(p).getByLabel('길이', { exact: true })).toHaveCount(0);
  });

  test('[BH-model-278] 도메인 칸 목록 — 기관 공통 추가 타입은 ‘<약어> · <이름>’뿐(전용 표시 없음)', async ({ browser }) => {
    test.setTimeout(120_000);
    await lenType(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, await shared(browser), '&mode=L&focus=e-cust&attr=2', '고객');
    // 목업 model.html 1070 — DBMS 전용 · 시스템 전용일 때만 괄호 표시
    await expect(typeOption(p, 'WV')).toHaveText('WV · 국가 문자');
  });

  test('[BH-model-285] 정의 입력 후 칸 밖 = 그 자리 저장(다시 그리지 않음) · 화면 읽기 ‘정의 저장됨’', async ({ browser }) => {
    const m = await mkModel(browser, '정의285');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const desc = det(p).getByLabel(/^정의/);
    await desc.evaluate((el) => ((el as HTMLElement & { __mark?: number }).__mark = 285));
    await desc.fill('고객의 이름');
    await desc.blur();
    await expect(det(p).locator('[aria-live]').or(p.locator('#ag-live')).filter({ hasText: '정의 저장됨' })).toHaveCount(1);
    expect(await desc.evaluate((el) => (el as HTMLElement & { __mark?: number }).__mark), '같은 입력 칸(다시 그리지 않음)').toBe(285);
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.desc, '고객의 이름', '정의 저장');
  });

  test('[BH-model-289] 정의 · 기본값 칸에서 Esc = 저장된 값으로 되돌리고 칸을 벗어남, 기본값 Enter = 확정', async ({ browser }) => {
    const ents = sampleEntities();
    (ents[0]!.attrs![1] as { desc: string }).desc = '고객의 이름';
    const m = await mkModel(browser, '정의289', { entities: ents });
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L&focus=e-cust&attr=2', '고객');
    const desc = det(p).getByLabel(/^정의/);
    await expect(desc).toHaveValue('고객의 이름');
    await desc.fill('버릴 글');
    await desc.press('Escape');
    await expect(desc).toHaveValue('고객의 이름');
    await expect(desc).not.toBeFocused();
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.desc, '고객의 이름', 'Esc = 저장 안 함');
    // 기본값 Enter = 확정
    const def = det(p).getByLabel(/^기본값/);
    await expect(def, '상세의 기본값 칸(목업 1053 ag-def)').toBeVisible();
    await def.fill("'N'");
    await def.press('Enter');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-cust', 'a-cnm')?.defaultValue, "'N'", '기본값 Enter 확정');
  });
});

// ───────────────────────── 제약·인덱스 [+ 인덱스] ─────────────────────────
test.describe('제약·인덱스 — 편집', () => {
  test('[BH-model-293] [+ 인덱스] = 명명 템플릿 이름(<테이블>_IX9n) 행 추가 · 탭 열린 채 · 토스트 ‘인덱스를 추가했습니다 · 이름은 명명 템플릿을 따릅니다’', async ({ browser }) => {
    const m = await mkModel(browser, '인덱스293');
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=P&focus=e-cust', 'CUST');
    await p.getByRole('tab', { name: '제약·인덱스' }).click();
    const add = p.locator('#rpp-cons').getByRole('button', { name: /\+?\s*인덱스/ });
    await expect(add, '[+ 인덱스] 버튼').toBeVisible();
    await add.click();
    await expect(toasts(p)).toContainText('인덱스를 추가했습니다 · 이름은 명명 템플릿을 따릅니다');
    await expect(p.getByRole('tab', { name: '제약·인덱스' })).toHaveAttribute('aria-selected', 'true');
    await expect(p.locator('#rpp-cons tr', { hasText: /CUST_IX9\d/ })).toHaveCount(1);
    await serverPoll(browser, m, (d) => (ent(d, 'e-cust')?.ix ?? []).some((x) => /^CUST_IX9\d$/.test(x.n)), true, '인덱스 저장');
    await open(p, m, '&mode=L');
  });
});

// ───────────────────────── 관계 패널 ─────────────────────────
async function openRel(p: Page, m: Model, e: string, title: string, r: string): Promise<void> {
  await open(p, m, `&mode=L&focus=${e}`, title);
  await p.getByRole('tab', { name: /^관계/ }).click();
  await p.locator(`#rel-list [data-rel="${r}"]`).click();
  await expect(p.locator('#rp-title')).toHaveText(/^관계/);
}
test.describe('관계 패널', () => {
  test('[BH-model-300] 캔버스 관계선 선택 = 제목 ‘관계’ · 부제 ‘<부모> → <자식>’ · 두 엔터티 그림 · 모델 묶음 · DB 반영(물리) 접이 · 모델에서 관계 삭제(재귀는 ‘관계 · 재귀’)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await open(p, m, '&mode=L');
    // 트리거 = 캔버스의 관계선을 마우스로 직접 누름(목업 721 path.hit 클릭 영역 — 선 가운데). 우회(force · 목록 링크) 없음
    const hit = p.locator('.react-flow__edge[data-id="r-co"] path.hit');
    await expect(hit, '관계선 클릭 영역').toHaveCount(1);
    const hb = await box(hit);
    await p.mouse.click(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await expect(p.locator('#rp-title')).toHaveText('관계');
    await expect(p.locator('#rp-sub')).toHaveText('고객 → 주문');
    const hd = p.locator('.relhd');
    await expect(hd).toContainText('고객');
    await expect(hd).toContainText('주문');
    await expect(hd.locator('svg')).toHaveCount(1);
    await expect(p.locator('.section-t', { hasText: '모델' })).toBeVisible();
    await expect(p.getByLabel('관계명')).toHaveValue('주문하다');
    await expect(p.getByRole('group', { name: '유형' })).toBeVisible();
    await expect(p.locator('[data-rcard]')).toBeVisible();
    await expect(p.locator('[data-ropt]')).toBeVisible();
    await expect(p.locator('#rel-pairs')).toContainText('CUST_NO');
    await expect(p.locator('details.reldb summary')).toContainText('DB 반영 (물리)');
    // 접이 = 펼치고 접을 수 있음(<details>의 요약 클릭으로 열림 상태가 바뀜)
    const wasOpen = await p.locator('details.reldb').evaluate((d) => (d as HTMLDetailsElement).open);
    await p.locator('details.reldb summary').click();
    expect(await p.locator('details.reldb').evaluate((d) => (d as HTMLDetailsElement).open)).toBe(!wasOpen);
    await expect(p.getByRole('button', { name: '모델에서 관계 삭제' })).toBeVisible();
    // 재귀 관계선도 캔버스에서 직접
    await open(p, m, '&mode=L');
    const hit2 = p.locator('.react-flow__edge[data-id="r-ee"] path.hit');
    // 다시 연 직후 캔버스가 아직 자리 잡는 중일 수 있다(맞춤 · 이동 — 관문 실행에서 잰 상자가 빗나감, F-1280) — 두 그림 틀 사이 상자가 같아질 때까지 본다
    // 고리의 오른쪽 세로 구간 가운데(엔터티 옆 — 위 가로 구간은 위 엔터티 · 도구 막대에 가려질 수 있다, F-1280)
    // F-1514 — 두 측정값이 모두 있고(관계선이 아직 안 그려져 null이면 null === null로 ‘멈춤’ 판정하지 않는다) 같으며, 그 점의 맨 위 요소가 r-ee일 때까지 기다린다
    let pt = { x: 0, y: 0 };
    await expect.poll(async () => {
      const a = await hit2.boundingBox();
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const b = await hit2.boundingBox();
      if (!a || !b) return '재귀 관계선 상자 없음';
      if (JSON.stringify(a) !== JSON.stringify(b)) return '재귀 관계선이 움직이는 중';
      pt = { x: b.x + b.width - 1, y: b.y + b.height / 2 };
      const top = await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.react-flow__edge')?.getAttribute('data-id') ?? null, pt);
      return top === 'r-ee' ? '' : `누를 점의 맨 위 관계선 = ${top}`;
    }, { message: '재귀 관계선 위치가 멈추고 누를 점 = 재귀 관계선' }).toBe('');
    // 그 점의 맨 위 요소가 이 관계선 클릭 영역인지 누르기 직전에 다시 본다
    expect(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.react-flow__edge')?.getAttribute('data-id') ?? null, pt), '누를 점 = 재귀 관계선').toBe('r-ee');
    await p.mouse.click(pt.x, pt.y);
    await expect(p.locator('#rp-title')).toHaveText('관계 · 재귀');
  });

  test('[BH-model-306] 재귀 관계 = 유형 버튼 두 개가 비활성(툴팁 ‘재귀 관계는 비식별입니다’)', async ({ browser }) => {
    const m = await shared(browser);
    const p = await pageOf(browser, 'tmod');
    await openRel(p, m, 'e-emp', '사원', 'r-ee');
    await expect(p.locator('#rp-title')).toHaveText('관계 · 재귀');
    const btns = p.getByRole('group', { name: '유형' }).getByRole('button');
    await expect(btns, '유형 버튼 비식별 · 식별(목업 3010)').toHaveText(['비식별', '식별']);
    for (const name of ['비식별', '식별']) {
      const b = p.getByRole('group', { name: '유형' }).getByRole('button', { name, exact: true });
      await expect(b).toBeDisabled();
      await expect(b).toHaveAttribute('title', '재귀 관계는 비식별입니다');
    }
  });

  test('[BH-model-301] 조회 전용(tview) = 관계 패널 모든 입력 비활성 + 이유 ‘조회 전용 — 이 영역을 고칠 권한이 없습니다.’', async ({ browser }) => {
    const m = await shared(browser);
    const v = await pageOf(browser, 'tview');
    await openRel(v, m, 'e-ord', '주문', 'r-co');
    const panel = v.locator('.relpanel');
    // 목업 3006 ~ 3025의 필수 컨트롤이 먼저 그려져 있어야 한다 — 관계명 · 유형 둘 · 카디널리티 · 선택성 · FK 짝 · ON DELETE · 관계 삭제
    const need: Array<[string, Locator]> = [
      ['관계명', panel.locator('#rel-name')],
      ['유형 비식별', panel.getByRole('group', { name: '유형' }).getByRole('button', { name: '비식별', exact: true })],
      ['유형 식별', panel.getByRole('group', { name: '유형' }).getByRole('button', { name: '식별', exact: true })],
      ['카디널리티', panel.locator('[data-rcard]')],
      ['선택성', panel.locator('[data-ropt]')],
      ['FK 짝', panel.locator('#rel-pairs select')],
      ['ON DELETE', panel.locator('#rel-ondel')],
      ['모델에서 관계 삭제', panel.getByRole('button', { name: '모델에서 관계 삭제' })],
    ];
    for (const [what, l] of need) {
      await expect.soft(l, `${what} 있음`).toHaveCount(1);
      if ((await l.count()) === 1) await expect.soft(l, `${what} 비활성`).toBeDisabled();
    }
    for (const el of await panel.locator('input, select, button').all()) await expect.soft(el).toBeDisabled();
    await expect(panel).toContainText('조회 전용 — 이 영역을 고칠 권한이 없습니다.');
  });

  test('[BH-model-302] 관계명 바꾸고 칸 밖 = 토스트 ‘관계명을 바꿨습니다’ + [실행 취소] · 선 위 글자 갱신 — 같은 값이면 아무 일 없음', async ({ browser }) => {
    const m = await mkModel(browser, '관계명302');
    const p = await pageOf(browser, 'tmod');
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    const name = p.locator('#rel-name');
    const before = await toasts(p).locator('.toast').count();
    await name.focus();
    await name.blur(); // 같은 값
    await p.waitForTimeout(400);
    expect(await toasts(p).locator('.toast').filter({ hasText: '관계명을 바꿨습니다' }).count(), '같은 값 = 토스트 없음').toBe(0);
    expect(await toasts(p).locator('.toast').count()).toBe(before);
    await name.fill('발주하다');
    await name.blur();
    const t = toasts(p).locator('.toast').filter({ hasText: '관계명을 바꿨습니다' }).last();
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(p.locator('.react-flow__edge[data-id="r-co"]')).toContainText('발주하다');
    await serverPoll(browser, m, (d) => d.relations.find((r) => r.id === 'r-co')?.name, '발주하다', '관계명 저장');
  });

  test('[BH-model-303][BH-model-304][BH-model-305] [식별] · [비식별] = 미리보기 띠(적용 0.3초 뒤 활성 · 포커스 취소) · [적용] = FK 고치고 토스트 · [취소] · Esc = 띠 닫고 지금 유형 버튼으로', async ({ browser }) => {
    const m = await mkModel(browser, '유형303');
    const p = await pageOf(browser, 'tmod');
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    const grp = p.getByRole('group', { name: '유형' });
    // 305 — 취소 버튼
    await grp.getByRole('button', { name: '식별', exact: true }).click();
    const pv = p.locator('.relpanel').getByText('식별 관계로 바꾸면').locator('xpath=ancestor-or-self::*[@role="alert" or contains(@class,"banner")][1]');
    await expect(pv).toBeVisible();
    await expect(pv.getByRole('button', { name: /취소/ })).toBeFocused();
    await pv.getByRole('button', { name: /취소/ }).click();
    await expect(p.locator('.relpanel').getByText('식별 관계로 바꾸면')).toHaveCount(0);
    await expect(grp.getByRole('button', { name: '비식별', exact: true })).toBeFocused();
    // 305 — Esc
    await grp.getByRole('button', { name: '식별', exact: true }).click();
    await expect(p.locator('.relpanel').getByText('식별 관계로 바꾸면')).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(p.locator('.relpanel').getByText('식별 관계로 바꾸면')).toHaveCount(0);
    await expect(grp.getByRole('button', { name: '비식별', exact: true })).toBeFocused();
    await serverPoll(browser, m, (d) => d.relations.find((r) => r.id === 'r-co')?.kind, 'nonid', '취소 = 그대로');
    // 303 — 미리보기(목업 3050 ~ 3054): 자식 키 변경 줄 · 손자(식별 관계 자식 주문상세) 영향 줄, [적용]은 0.3초 뒤 활성 · 포커스 취소
    await grp.getByRole('button', { name: '식별', exact: true }).click();
    const pv2 = p.locator('.relpanel').getByText('식별 관계로 바꾸면').locator('xpath=ancestor-or-self::*[@role="alert" or @role="group" or contains(@class,"banner")][1]');
    const apply = pv2.getByRole('button', { name: '적용' });
    await expect(apply).toBeDisabled();
    await expect(pv2.getByRole('button', { name: /취소/ })).toBeFocused();
    await expect(pv2.locator('li')).toContainText(['주문 · FK 1개 (고객번호)가 식별자(PK) · 필수가 됩니다', '손자 1개 테이블의 FK가 늘어납니다 (주문상세)']);
    // 적용 전에는 유형 · 자식 키 그대로
    await serverPoll(browser, m, (d) => ({ kind: d.relations.find((r) => r.id === 'r-co')?.kind, pk: attrOf(d, 'e-ord', 'a-ocno')?.pk }), { kind: 'nonid', pk: false }, '미리보기 중 = 그대로');
    await expect(apply).toBeEnabled({ timeout: 2000 });
    // 304 — [적용]: 자식 FK = PK · 필수, 손자(주문상세)에 FK 짝 하나 더(고객번호)
    await apply.click();
    await expect(toasts(p)).toContainText('식별 관계로 바꿨습니다 — FK 1개가 식별자 · 필수가 됐습니다 · 손자 엔터티에 FK 1개');
    const grandFk = (d: Items) => {
      const rod = d.relations.find((r) => r.id === 'r-od');
      const kids = (rod?.fk ?? []).map((f) => ({ parent: f.parent, child: ent(d, 'e-dtl')?.attrs.find((a) => a.id === f.child) }));
      return { pairs: kids.length, fromCust: kids.some((k) => k.parent === 'a-ocno' && k.child?.name === '고객번호' && k.child?.pk === true) };
    };
    await serverPoll(browser, m, (d) => ({ kind: d.relations.find((r) => r.id === 'r-co')?.kind, pk: attrOf(d, 'e-ord', 'a-ocno')?.pk, nn: attrOf(d, 'e-ord', 'a-ocno')?.nn, ...grandFk(d) }), { kind: 'id', pk: true, nn: true, pairs: 2, fromCust: true }, '식별 + 자식 FK PK · 필수 + 손자 FK 짝 추가');
    // 되돌림 — 비식별: 미리보기 줄 · 적용 뒤 손자 FK 정리
    await grp.getByRole('button', { name: '비식별', exact: true }).click();
    const pv3 = p.locator('.relpanel').getByText('비식별 관계로 바꾸면').locator('xpath=ancestor-or-self::*[@role="alert" or @role="group" or contains(@class,"banner")][1]');
    await expect(pv3.locator('li')).toContainText(['주문 · FK 1개 (고객번호)가 식별자에서 빠집니다', '손자 1개 테이블의 FK가 줄어듭니다 (주문상세)']);
    await serverPoll(browser, m, (d) => d.relations.find((r) => r.id === 'r-co')?.kind, 'id', '미리보기 중 = 그대로');
    await expect(pv3.getByRole('button', { name: '적용' })).toBeEnabled({ timeout: 2000 });
    await pv3.getByRole('button', { name: '적용' }).click();
    await expect(toasts(p)).toContainText('비식별 관계로 바꿨습니다 — FK 1개를 식별자에서 뺐습니다 · 손자 엔터티의 FK 1개 정리');
    // 비식별 + 선택성 ‘반드시 있다’ = 자식 FK는 PK에서 빠지고 필수는 유지, 손자 FK 짝은 처음(주문번호 하나)으로
    await serverPoll(browser, m, (d) => ({ kind: d.relations.find((r) => r.id === 'r-co')?.kind, pk: attrOf(d, 'e-ord', 'a-ocno')?.pk, nn: attrOf(d, 'e-ord', 'a-ocno')?.nn, ...grandFk(d) }), { kind: 'nonid', pk: false, nn: true, pairs: 1, fromCust: false }, '비식별 + 손자 FK 정리');
  });

  test('[BH-model-307] 카디널리티 바꾸기 = 선 끝 모양 · 정확히 1개면 1:1(UK 추가) · 아니면 UK 제거 · 토스트 · ‘최소 1개’는 FK로 강제할 수 없다는 안내', async ({ browser }) => {
    const m = await mkModel(browser, '카디307');
    const p = await pageOf(browser, 'tmod');
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    // 자식 쪽 선 끝(marker-end) — 목업 718: 0n = m-many0 · 1n = m-many · 01 = m-one0 · 1 = m-one
    const markerEnd = () => p.locator('.react-flow__edge[data-id="r-co"] path[marker-end]').first().getAttribute('marker-end');
    const wantEnd = async (id: string) => expect.poll(async () => ((await markerEnd()) ?? '').match(/#([\w-]+)/)?.[1] ?? '', { message: `자식 쪽 선 끝 = ${id}` }).toBe(id);
    await wantEnd('m-many0');
    await p.locator('[data-rcard]').selectOption({ label: '정확히 1개' });
    await expect(toasts(p)).toContainText('고객 1개는 주문을 정확히 1개 가집니다 · 1:1 보장 UK를 붙였습니다');
    await wantEnd('m-one');
    await serverPoll(browser, m, (d) => d.relations.find((r) => r.id === 'r-co')?.card, '1', '1:1 저장');
    // UK는 저장 방식이 아니라 보이는 결과로 — 물리 보기 제약·인덱스 탭에 자식 FK 컬럼의 UK 행
    const ukRow = async () => {
      await open(p, m, '&mode=P&focus=e-ord', 'ORD');
      await p.getByRole('tab', { name: '제약·인덱스' }).click();
      return p.locator('#rpp-cons tr', { hasText: /ORD_UK\d/ }).filter({ hasText: 'CUST_NO' });
    };
    await expect(await ukRow(), '1:1 보장 UK').toHaveCount(1);
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    await p.locator('[data-rcard]').selectOption({ label: '0개 이상' });
    await expect(toasts(p)).toContainText('고객 1개는 주문을 0개 이상 가집니다 · 1:1 보장 UK를 지웠습니다');
    await wantEnd('m-many0');
    await expect(await ukRow(), 'UK 지움').toHaveCount(0);
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    await p.locator('[data-rcard]').selectOption({ label: '1개 이상' });
    await expect(toasts(p)).toContainText('고객 1개는 주문을 1개 이상 가집니다');
    await wantEnd('m-many');
    // 목업 model.html 3015: 카디널리티 1 · 1n일 때 도움말 ‘자식 쪽 ‘최소 1개’는 FK로 강제할 수 없는 업무 규칙입니다’
    await expect(p.locator('.relpanel .help').filter({ hasText: '최소 1개' })).toContainText('자식 쪽 ‘최소 1개’는 FK로 강제할 수 없는 업무 규칙입니다');
    // 0~1개 — 선 끝 m-one0(UK 붙임 여부는 이 행 문장 밖이라 보지 않음)
    await p.locator('[data-rcard]').selectOption({ label: '0~1개' });
    await wantEnd('m-one0');
  });

  test('[BH-model-308] 선택성 바꾸기 = FK 필수 여부가 따라 바뀌고 토스트 ‘<자식>에는 <부모>이(가) <값> — FK 필수|비워 둘 수 있음( · ON DELETE를 ‘막기’로)’', async ({ browser }) => {
    const m = await mkModel(browser, '선택성308');
    const p = await pageOf(browser, 'tmod');
    await openRel(p, m, 'e-ord', '주문', 'r-co');
    await p.locator('[data-ropt]').selectOption('may');
    // 목업 model.html 3078: ‘— FK ${필수|비워 둘 수 있음}’
    await expect(toasts(p)).toContainText('주문에는 고객이 없어도 된다 — FK 비워 둘 수 있음');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-ord', 'a-ocno')?.nn, false, 'FK 필수 끔');
    await p.locator('[data-ropt]').selectOption('must');
    await expect(toasts(p)).toContainText('주문에는 고객이 반드시 있다 — FK 필수');
    await serverPoll(browser, m, (d) => attrOf(d, 'e-ord', 'a-ocno')?.nn, true, 'FK 필수 켬');
    // ON DELETE SET NULL인 관계(사원 재귀)를 필수로 = ‘막기’로 바꿈
    await openRel(p, m, 'e-emp', '사원', 'r-ee');
    await p.locator('[data-ropt]').selectOption('must');
    await expect(toasts(p).locator('.toast').filter({ hasText: '— FK 필수' }).last()).toContainText('FK가 필수라 ON DELETE를 ‘막기’로 바꿨습니다');
    await serverPoll(browser, m, (d) => ({ nn: attrOf(d, 'e-emp', 'a-mgr')?.nn, del: d.relations.find((r) => r.id === 'r-ee')?.onDelete }), { nn: true, del: 'none' }, 'FK 필수 · ON DELETE 막기');
  });
});
