// T-P5-105 — 자동 배치(DG-R02 · BH-model-105 ~ 107): 확인 창(접속자) · 계산 중(단추 · 토스트 · 취소) · 모든 접속자에게 반영 · Ctrl+Z 한 단계로 되돌리기.
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html 2350 ~ 2365(b-layout) · docs/impl/trace/behaviors/model.json 105 ~ 107.
// 데이터: tadm이 API로 영역을 만들고 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기(DB 직접 쓰기 없음). DB는 파일 시작 때 시드로 되돌린다.
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { addEntity, addRelation, addView, liveItems, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial' });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let area = '';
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

resetScenarioBeforeAll();
test.afterAll(async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});

async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
async function editVer(p: Page): Promise<number> {
  const r = await p.request.get(`/api/v1/areas/${area}/versions`);
  return ((await r.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit')!.ver;
}
/** 서버본 ‘전체’ 보기 좌표 */
async function serverPos(p: Page): Promise<Record<string, { x: number; y: number }>> {
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await editVer(p)}`, sid: await sidOf(p.context()) });
  try {
    await waitUntil(() => ws.of('seq').length > 0, 15_000, '서버본 반영 순번');
    const v = liveItems(ws.doc).views.find((x) => x.id === 'all')!;
    return Object.fromEntries(v.pos.map((q) => [q.entity, { x: q.x, y: q.y }]));
  } finally {
    ws.destroy();
  }
}
const A = (id: string, name: string, phys: string, o: Partial<AttrInput> = {}): AttrInput => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name}을 나타내는 값입니다`, ...o });
const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t }).last();
const IDS = ['e-la', 'e-lb', 'e-lc', 'e-ld'].map((x) => `${x}-${RUN}`);

test.beforeAll('준비 — collab · 영역 · 엔터티 4개(한 줄로 겹쳐 놓음)', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'erp' } });
    expect(r.status(), await r.text()).toBe(201);
  }
  const a = await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `P5105 자동배치 ${RUN}` } });
  expect(a.status(), await a.text()).toBe(201);
  area = ((await a.json()) as { id: string }).id;
  const p = await newPage(browser, 'tmod');
  const ws = await CollabClient.open({ url: collab.url, name: `model:${area}:${await editVer(p)}`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, (d) => {
      ['고객', '주문', '상품', '배송'].forEach((n, i) => addEntity(d, { id: IDS[i]!, name: `LA${n}`, phys: `LA_${i}`, desc: `LA ${n}`, attrs: [A(`a-l${i}-${RUN}`, `LA${n}번호`, `LA_${i}_NO`, { pk: true, nn: true })] }));
      addRelation(d, { id: `r-l1-${RUN}`, from: IDS[0]!, to: IDS[1]!, kind: 'nonid', name: '주문하다', card: '0n', opt: 'may', fk: [] });
      addRelation(d, { id: `r-l2-${RUN}`, from: IDS[1]!, to: IDS[3]!, kind: 'nonid', name: '배송하다', card: '0n', opt: 'may', fk: [] });
      addView(d, { id: 'all', name: '전체', pos: IDS.map((entity, i) => ({ entity, x: 40 + i * 24, y: 40 })) });
    });
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '저장 ACK');
    expect(ws.of('reject')).toEqual([]);
  } finally {
    ws.destroy();
  }
});

async function openModel(p: Page): Promise<void> {
  await p.goto(`/model?area=${area}`);
  await expect(p.locator(`#cv [id="n-${IDS[0]}"]`)).toBeVisible({ timeout: 30_000 });
}
/** 자동 배치 단추의 글 · 흐림 변화를 모두 적어 둔다(계산 중 상태는 짧다) */
async function watchLayoutBtn(p: Page): Promise<void> {
  await p.evaluate(() => {
    const b = document.getElementById('b-layout')!;
    const w = window as unknown as { __lb: Array<[string, boolean]> };
    w.__lb = [];
    // 흐린 도구 = aria-disabled(누르면 막힘 — EditButton)
    new MutationObserver(() => w.__lb.push([b.textContent ?? '', b.getAttribute('aria-disabled') === 'true'])).observe(b, { attributes: true, childList: true, subtree: true, characterData: true });
  });
}
/** ‘계산 중’ 토스트가 뜨는 순간 한 번 — 취소 단추 · 논리/물리 전환(계산이 끝나기 전) */
async function onCalcToast(p: Page, act: 'cancel' | 'view'): Promise<void> {
  await p.evaluate((how) => {
    const host = document.getElementById('toasts') ?? document.body;
    const o = new MutationObserver(() => {
      const t = [...document.querySelectorAll('#toasts .toast')].find((x) => x.textContent?.includes('자동 배치 계산 중'));
      if (!t) return;
      o.disconnect();
      if (how === 'cancel') [...t.querySelectorAll('button')].find((b) => b.textContent === '취소')!.click();
      else document.querySelector<HTMLButtonElement>('#lp button[data-v="P"]')!.click();
    });
    o.observe(host, { childList: true, subtree: true });
  }, act);
}

test('[BH-model-105] [자동 배치] → 확인 창 ‘계층 자동 배치’ — 접속 중인 사람(이름) 화면도 같이 바뀜 · Ctrl+Z로 되돌릴 수 있음 · [자동 배치 적용]', async ({ browser }) => {
  const other = await newPage(browser, 'tmodin');
  await openModel(other);
  const p = await newPage(browser, 'tmod');
  await openModel(p);
  await expect(p.locator('#b-layout')).toHaveText('자동 배치');
  await p.locator('#b-layout').click();
  const dlg = p.getByRole('dialog', { name: '계층 자동 배치' });
  await expect(dlg).toContainText(/엔터티 위치를 계층에 맞춰 다시 놓습니다\. 접속 중인 \d+명\(.*시험 모델러\(내부\).*\)의 화면도 같이 바뀝니다\. 적용 뒤 Ctrl\+Z로 되돌릴 수 있습니다\./, { timeout: 20_000 });
  await expect(dlg.getByRole('button', { name: '자동 배치 적용' })).toBeVisible();
  // 닫으면 위치 그대로
  const before = await serverPos(p);
  await dlg.getByRole('button', { name: '취소' }).click();
  await expect(dlg).toBeHidden();
  expect(await serverPos(p)).toEqual(before);
});

test('[BH-model-106][DG-R02] 적용 → ‘배치 계산 중…’ 비활성 · 계산 중 토스트 + [취소] → 위치를 다시 놓고 ‘…모든 접속자에게 반영 · Ctrl+Z로 되돌리기’ · 다른 접속자 화면도 · Ctrl+Z 한 번에 원래대로', async ({ browser }) => {
  const other = await newPage(browser, 'tmodin');
  await openModel(other);
  const p = await newPage(browser, 'tmod');
  await openModel(p);
  const before = await serverPos(p);
  const otherBox = await other.locator(`#cv [id="n-${IDS[3]}"]`).boundingBox();
  await watchLayoutBtn(p);
  await p.locator('#b-layout').click();
  await p.getByRole('dialog', { name: '계층 자동 배치' }).getByRole('button', { name: '자동 배치 적용' }).click();
  await expect(toast(p, '계층 자동 배치를 적용했습니다 · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기')).toBeVisible({ timeout: 30_000 });
  const calc = p.locator('#toasts .toast').filter({ hasText: '자동 배치 계산 중 — 엔터티 4개 · 별도 작업자에서 계산해 편집은 막지 않습니다' });
  await expect(calc).toHaveCount(1);
  await expect(calc.getByRole('button', { name: '취소' })).toHaveCount(1);
  const seen = await p.evaluate(() => (window as unknown as { __lb: Array<[string, boolean]> }).__lb);
  expect(seen, '계산 중 단추').toContainEqual(['배치 계산 중…', true]);
  await expect(p.locator('#b-layout')).toHaveText('자동 배치');
  await expect(p.locator('#b-layout')).not.toHaveAttribute('aria-disabled', 'true');
  // 서버본 좌표가 바뀌고(겹친 한 줄 → 계층) 다른 접속자 화면에도
  await expect.poll(async () => JSON.stringify(await serverPos(p)) !== JSON.stringify(before), { timeout: 20_000 }).toBe(true);
  const after = await serverPos(p);
  await expect.poll(async () => JSON.stringify(await other.locator(`#cv [id="n-${IDS[3]}"]`).boundingBox()) !== JSON.stringify(otherBox), { timeout: 20_000, message: '다른 접속자 화면 반영' }).toBe(true);
  // Ctrl+Z 한 번 = 자동 배치 전체가 한 단계(모든 엔터티 원래 좌표)
  await p.locator('#cv').focus();
  await p.keyboard.press('Control+z');
  await expect(toast(p, '내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다')).toBeVisible();
  await expect.poll(() => serverPos(p), { timeout: 20_000 }).toEqual(before);
  expect(after).not.toEqual(before);
});

test('[BH-model-106] 통합 보기에서 자동 배치 → ‘… · 논리 배치에 저장(물리 배치는 그대로) · …’ · 서버본 논리 좌표(전체 보기) 반영 · 물리 좌표(물리 보기) 그대로', async ({ browser }) => {
  // TP5105-10 — 목업 model.html 2363(m0 === 'A'). 물리 배치(예약 보기 phys)를 공동 편집 쓰기로 먼저 놓는다(DB 직접 쓰기 없음)
  const p = await newPage(browser, 'tmod');
  const PHYS = IDS.map((entity, i) => ({ entity, x: 600 + i * 40, y: 500 }));
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await editVer(p)}`, sid: await sidOf(p.context()) });
  try {
    await waitUntil(() => ws.of('seq').length > 0, 15_000, '서버본 반영 순번');
    const before = ws.acked;
    transactAtomic(ws.doc, (d) => {
      if (!liveItems(d).views.some((v) => v.id === 'phys')) addView(d, { id: 'phys', name: '물리', pos: PHYS });
    });
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '물리 배치 저장 ACK');
    expect(ws.of('reject')).toEqual([]);
  } finally {
    ws.destroy();
  }
  const viewPos = async (id: string) => {
    const c = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await editVer(p)}`, sid: await sidOf(p.context()) });
    try {
      await waitUntil(() => c.of('seq').length > 0, 15_000, '서버본 반영 순번');
      return Object.fromEntries((liveItems(c.doc).views.find((x) => x.id === id)?.pos ?? []).map((q) => [q.entity, { x: q.x, y: q.y }]));
    } finally {
      c.destroy();
    }
  };
  const physBefore = await viewPos('phys');
  expect(Object.keys(physBefore).length, '물리 배치가 놓임').toBe(IDS.length);
  await openModel(p);
  // 논리 좌표를 한 줄로 겹쳐 놓아 자동 배치가 반드시 바꾸게 한다(앞 시험이 Ctrl+Z로 되돌려 두었다)
  const logicalBefore = await serverPos(p);
  await p.getByRole('button', { name: '통합', exact: true }).click();
  await expect(p.getByRole('button', { name: '통합', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await p.locator('#b-layout').click();
  await p.getByRole('dialog', { name: '계층 자동 배치' }).getByRole('button', { name: '자동 배치 적용' }).click();
  await expect(toast(p, '계층 자동 배치를 적용했습니다 · 논리 배치에 저장(물리 배치는 그대로) · 모든 접속자에게 반영 · Ctrl+Z로 되돌리기')).toBeVisible({ timeout: 30_000 });
  // 논리 좌표(전체 보기)는 바뀌고 물리 좌표(물리 보기)는 그대로
  await expect.poll(async () => JSON.stringify(await serverPos(p)) !== JSON.stringify(logicalBefore), { timeout: 20_000, message: '논리 좌표 반영' }).toBe(true);
  expect(await viewPos('phys'), '물리 좌표 그대로').toEqual(physBefore);
  // 되돌려 다음 시험의 출발점을 같게
  await p.locator('#cv').focus();
  await p.keyboard.press('Control+z');
  await expect.poll(() => serverPos(p), { timeout: 20_000 }).toEqual(logicalBefore);
});

test('[BH-model-107] 계산 중 [취소] → 위치 그대로 · ‘자동 배치를 취소했습니다 — 위치는 그대로입니다’', async ({ browser }) => {
  const p = await newPage(browser, 'tmod');
  await openModel(p);
  const before = await serverPos(p);
  await onCalcToast(p, 'cancel');
  await p.locator('#b-layout').click();
  await p.getByRole('dialog', { name: '계층 자동 배치' }).getByRole('button', { name: '자동 배치 적용' }).click();
  await expect(toast(p, '자동 배치를 취소했습니다 — 위치는 그대로입니다')).toBeVisible({ timeout: 20_000 });
  await expect(toast(p, '계층 자동 배치를 적용했습니다')).toHaveCount(0);
  await expect(p.locator('#b-layout')).toHaveText('자동 배치');
  await p.waitForTimeout(1500);
  expect(await serverPos(p)).toEqual(before);
});

test('[BH-model-107] 계산 중 보기 전환(논리 → 물리) → ‘보기가 바뀌어 자동 배치를 취소했습니다 — 위치는 그대로입니다’', async ({ browser }) => {
  const p = await newPage(browser, 'tmod');
  await openModel(p);
  const before = await serverPos(p);
  await onCalcToast(p, 'view');
  await p.locator('#b-layout').click();
  await p.getByRole('dialog', { name: '계층 자동 배치' }).getByRole('button', { name: '자동 배치 적용' }).click();
  await expect(toast(p, '보기가 바뀌어 자동 배치를 취소했습니다 — 위치는 그대로입니다')).toBeVisible({ timeout: 20_000 });
  await expect(toast(p, '계층 자동 배치를 적용했습니다')).toHaveCount(0);
  await p.waitForTimeout(1500);
  expect(await serverPos(p)).toEqual(before);
});
