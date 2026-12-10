// T-P2-G6F08 — 참조 엔터티 화면 경로(BH-model-180 · 217 — 보강 시험이 없던 행. 197은 보고: 마우스 관계 도구 경로만 있고 키보드 자식 고르기는 참조를 목록에서 뺀다, D-071 · G6B03 장부 행 ‘시험은 그 FE 작업에서 함께 작성’).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json 180 · 197 · 217 expected ·
//   docs/ux/mockups/model.html 593(참조 태그 ‘<원본> v<n> · 참조’ · 툴팁 ‘…확정본을 조회 전용으로 가져온 참조’ · ‘· 원본 v<m> 확정 — 갱신’) ·
//   relOps 자식 참조 토스트(model.html 866 · expected 197) · 1790 ~ 1795(참조 엔터티 Delete = ‘참조 해제’ 창 · 버튼).
// 데이터: tadm이 API로 시스템 ERP · 영역을 만든다(D-043). 원본 영역은 확정 신청 · 승인 API로 v1 · v2 확정(g6b04 249와 같은 꼴), 참조 엔터티는
//   작업본에 tmod가 collab 원자 연산으로 쓴다(새 참조 사본 더하기는 collab 쓰기 검증이 받는다 — model-doc validate 249줄).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { addAttr, addEntity, addView, transactAtomic, type EntityInput } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, getDoc, loginWith, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
type Acc = 'tmod' | 'tda' | 'town';
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
const pages = new Map<Acc, Page>();
const RUN = Date.now().toString(36).slice(-5);
let n = 0;

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.values()) await p.context().close().catch(() => undefined);
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

test.beforeAll('준비 — collab · 시스템 ERP', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19', schema: 'erp' } });
    expect(r.status(), `시스템 ERP — ${await r.text()}`).toBe(201);
  }
});

async function pageOf(browser: Browser, id: Acc): Promise<Page> {
  let p = pages.get(id);
  if (!p) {
    p = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1920, height: 1080 } })).newPage();
    expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
    pages.set(id, p);
  }
  return p;
}
async function editVersion(p: Page, areaId: string): Promise<{ ver: number; rev: number } | undefined> {
  const vr = await p.request.get(`/api/v1/areas/${areaId}/versions`);
  expect(vr.status(), `버전 목록 — ${await vr.text()}`).toBe(200);
  return ((await vr.json()) as { items: Array<{ ver: number; rev: number; state: string }> }).items.find((x) => x.state === 'edit');
}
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
const A = (id: string, name: string, phys: string, o: Record<string, unknown> = {}) => ({ id, name, phys, type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: `${name} 설명`, ...o });
/** 새 영역 + 작업본에 엔터티(위치는 왼쪽부터 차례로 — 캔버스 위쪽 안내 띠 · 참조 띠 아래) */
async function mkArea(browser: Browser, label: string, ents: EntityInput[]): Promise<{ areaId: string; name: string }> {
  const name = `G6F08-${label}-${RUN}-${++n}`;
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} — ${await r.text()}`).toBe(201);
  const areaId = ((await r.json()) as { id: string }).id;
  const v = await editVersion(await pageOf(browser, 'tmod'), areaId);
  expect(v, '작업 버전(edit)').toBeTruthy();
  await writeDoc(browser, areaId, v!.ver, (w) => {
    for (const e of ents) addEntity(w, e);
    addView(w, { id: 'all', name: '전체', pos: ents.map((e, i) => ({ entity: e.id!, x: 160 + i * 420, y: 320 })) });
  });
  return { areaId, name };
}
/** 확정 신청(API) → DA · 기관 담당자 승인 */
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
let src: { areaId: string; name: string } | null = null;
/** 원본 영역 — 공통코드(e-code) v1 · v2 확정(검증의 막는 항목을 피하려고 정의 · 예외 사유를 채움) */
async function source(browser: Browser): Promise<{ areaId: string; name: string }> {
  if (src) return src;
  const s = await mkArea(browser, '원본', [{ id: 'e-code', name: '공통코드', phys: 'CMN_CD', desc: '공통 코드 원본', attrs: [A('a-cd', '코드', 'CD', { pk: true, nn: true, s: 'ex', exReason: 'G6F08 시험 예외' })] }]);
  await confirmArea(browser, s.areaId, 'G6F08 원본 v1 확정');
  let v2 = await editVersion(await pageOf(browser, 'tmod'), s.areaId);
  if (!v2) {
    // 확정 뒤 다음 버전은 자동으로 생기지 않고 [v<n+1> 작업 시작]으로 명시 시작(D-070 1) — 계약 POST areas/:areaId/versions/:ver/next
    const r = await (await pageOf(browser, 'tmod')).request.post(`/api/v1/areas/${s.areaId}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `새 작업 버전 — ${await r.text()}`).toContain(r.status());
    v2 = await editVersion(await pageOf(browser, 'tmod'), s.areaId);
  }
  expect(v2, '원본 새 작업 버전').toBeTruthy();
  await writeDoc(browser, s.areaId, v2!.ver, (w) => {
    addAttr(w, 'e-code', { id: 'a-cdnm', name: '코드명', phys: 'CD_NM', type: 'V', len: 100, desc: '코드의 이름', s: 'ex', exReason: 'G6F08 시험 예외' });
  });
  await confirmArea(browser, s.areaId, 'G6F08 원본 v2 확정');
  src = s;
  return s;
}
const refEnt = (area: string, ver: number): EntityInput => ({ id: 'e-code', name: '공통코드', phys: 'CMN_CD', ref: { area, id: 'e-code', ver }, attrs: [A('a-cd', '코드', 'CD', { pk: true, nn: true })] });
const ord = (): EntityInput => ({ id: 'e-ord', name: '주문', phys: 'ORD', attrs: [A('a-ono', '주문번호', 'ORD_NO', { pk: true, nn: true })] });

const node = (p: Page, id: string): Locator => p.locator(`.react-flow__node[data-id="${id}"]`);
async function open(p: Page, areaId: string, count: number): Promise<void> {
  await p.goto(`/model?area=${areaId}&mode=L`);
  await expect(p.locator('#cv')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('.react-flow__node')).toHaveCount(count, { timeout: 30_000 });
}
async function clickHead(p: Page, l: Locator): Promise<void> {
  const b = (await l.locator('.nh').boundingBox())!;
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

test.describe('참조 엔터티 — 캔버스 표시 · 지움', () => {
  test('[BH-model-180] 참조 엔터티 머리 위 ‘<원본 영역> v<n> · 참조’ 태그(툴팁 …확정본을 조회 전용으로 가져온 참조) — 원본에 새 확정본이 있으면 ‘· 원본 v<m> 확정 — 갱신’', async ({ browser }) => {
    test.setTimeout(300_000);
    const s = await source(browser);
    const p = await pageOf(browser, 'tmod');
    // ① 최신(v2) 참조 — 판 표시만
    const fresh = await mkArea(browser, '참조최신', [refEnt(s.areaId, 2)]);
    await open(p, fresh.areaId, 1);
    const tag = node(p, 'e-code').locator('.rtag');
    await expect(tag).toHaveText(`${s.name} v2 · 참조`);
    await expect(tag).toHaveAttribute('title', `${s.name} v2 확정본을 조회 전용으로 가져온 참조`);
    // ② 낡은(v1) 참조 — 새 확정본 안내가 태그 끝에
    const stale = await mkArea(browser, '참조낡음', [refEnt(s.areaId, 1)]);
    await open(p, stale.areaId, 1);
    await expect(node(p, 'e-code').locator('.rtag')).toHaveText(`${s.name} v1 · 참조 · 원본 v2 확정 — 갱신`);
  });

  test('[BH-model-217] 참조 엔터티 선택 후 Delete — 같은 지움 창이 ‘참조 해제’ 문구와 버튼으로', async ({ browser }) => {
    test.setTimeout(300_000);
    const s = await source(browser);
    const m = await mkArea(browser, '참조해제', [ord(), refEnt(s.areaId, 2)]);
    const p = await pageOf(browser, 'tmod');
    await open(p, m.areaId, 2);
    await clickHead(p, node(p, 'e-code'));
    await expect(p.locator('#rp-title')).toHaveText('공통코드');
    await node(p, 'e-code').locator('.node').focus();
    await p.keyboard.press('Delete');
    const dlg = p.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('참조 해제');
    await expect(dlg.getByRole('button', { name: '참조 해제' })).toBeVisible();
    await expect(dlg.getByRole('button', { name: /^삭제$/ })).toHaveCount(0);
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(node(p, 'e-code')).toHaveCount(1);
  });
});
