// P2 끝 관문 보강(T-P2-G6B05) — 모델 화면 동작 E2E: 관계 패널 · 표준 예외 창 · 모델 검증 패널 · 확정 신청(PN-38) · 회수 창 · 표 보기(PN-31G).
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json BH-model-309 ~ 383 문장 +
//   docs/ux/mockups/model.html 147 ~ 150(모델 검증 머리 · 바닥 ‘엑셀로 내려받기’) · 173 ~ 181(연결된 용어 신청 · 참조자) · 192 ~ 193(회수 창) ·
//   1258 ~ 1292(검증 묶음 · ‘막음이 없습니다’ · [확정 신청 계속] 이유) · 1471(다시 검사 토스트) · 1493(닫기) · 1499 ~ 1504(참조자 칩) · 1511(제출 직전 재검사) · 2846(회수).
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기로 넣는다(화면 · API로만 — DB 직접 쓰기 없음).
//   describe마다 고유 이름의 영역을 따로 만든다. 확정 신청 · 회수 · 결재는 화면으로, 준비(용어 신청 · 회수)만 API.
// collab: 이 파일이 고정 포트로 collab을 띄운다(e2e/scenarios/support.ts startFixedCollab — 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE).
// 구현이 기대와 다르면 시험은 실패로 둔다(skip · fixme · 기대 완화 없음).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addEntity, addMemo, addRelation, addView, transactAtomic, viewsMap } from '../../packages/model-doc/src/index';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let worker: ChildProcess | null = null;
const pages: Page[] = [];
/**
 * 테스트 안에서 연 페이지 — 그 테스트가 끝나면 닫는다(G6 P6 1회차 붕괴: 파일 끝까지 모델 화면이 열린 채 쌓여
 * 단독 실행에서도 chrome 18 → 32개 · 작업 메모리 2.1 → 6.8GB). beforeAll에서 연 공용 페이지만 파일 끝(afterAll)에 닫는다.
 */
const testPages: Page[] = [];
let inTest = false;
test.beforeEach(() => { inTest = true; });
test.afterEach('테스트에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});

// afterAll은 등록 순서대로 — collab 종료 · 컨텍스트 닫기를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록한다
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
    adm = null;
  } finally {
    stopImportWorker(worker);
    worker = null;
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

test.beforeAll('준비 — collab · tadm API', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  // 표준 판정(judge · 투영)은 worker가 만든다 — Playwright webServer에는 worker가 없어 이 파일이 띄운다(B01과 같은 방식)
  worker = await startImportWorker();
  adm = await apiAs(BASE, 'tadm');
  await ensureSystem(adm, SYS, '통합ERP', 'Oracle');
});

// ── 도우미 ──
async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(name: string, sys = SYS): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface Ver { ver: number; state: string; rev: number }
async function versions(who: Page | APIRequestContext, area: string): Promise<Ver[]> {
  const req = 'request' in who && typeof (who as Page).goto === 'function' ? (who as Page).request : (who as APIRequestContext);
  const r = await req.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
async function editVer(p: Page, area: string): Promise<number> {
  const v = (await versions(p, area)).find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  return v!.ver;
}
/** 공동 편집 쓰기(tmod 세션 WS) — 서버 저장 ACK까지 */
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
/** 서버 문서 읽기(공동 편집 WS 첫 동기화 — 쓰지 않음) — 속성 값 확인용 */
async function readAttr(p: Page, area: string, entityId: string, attrId: string): Promise<Record<string, unknown> | null> {
  const ver = await editVer(p, area);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    const e = ws.doc.getMap('entities').get(entityId) as Y.Map<unknown> | undefined;
    const a = (e?.get('attrs') as Y.Map<Y.Map<unknown>> | undefined)?.get(attrId);
    return a ? (a.toJSON() as Record<string, unknown>) : null;
  } finally {
    ws.destroy();
  }
}
/** 공동 편집으로 속성 칸 바꾸기 */
async function setAttr(p: Page, area: string, entityId: string, attrId: string, vals: Record<string, unknown>): Promise<void> {
  await seedDoc(p, area, (d) => {
    const a = ((d.getMap('entities').get(entityId) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get(attrId)!;
    for (const [k, v] of Object.entries(vals)) a.set(k, v);
  });
}
/** ‘전체’ 보기에 엔터티를 격자로 놓는다(화면 안에서 고를 수 있게) — 보기가 없으면 만든다 */
function placeAll(d: Y.Doc, ids: string[]): void {
  const pos = ids.map((entity, i) => ({ entity, x: 40 + (i % 4) * 280, y: 40 + Math.floor(i / 4) * 240 }));
  const v = viewsMap(d).get('all');
  if (!v) addView(d, { id: 'all', name: '전체', pos });
  else for (const q of pos) (v.get('pos') as Y.Map<{ x: number; y: number }>).set(q.entity, { x: q.x, y: q.y });
}
async function newPage(browser: Browser, id: string, viewport = { width: 1600, height: 1000 }): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  const p = await ctx.newPage();
  (inTest ? testPages : pages).push(p);
  return p;
}
async function openModel(p: Page, area: string, q = ''): Promise<void> {
  await p.goto(`/model?area=${area}${q}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
const toast = (p: Page): Locator => p.locator('.toast').last();
/** 캔버스에서 엔터티 선택 — React Flow 판이 포인터를 가로채는 자리가 있어 노드에 초점 + click 이벤트(s05 · B01과 같음) */
async function selectEntity(p: Page, id: string): Promise<void> {
  const n = p.locator(`#n-${id}`);
  await expect(n, `엔터티 ${id} 그려짐`).toBeVisible({ timeout: 20_000 });
  await n.focus();
  await n.dispatchEvent('click');
}
/** 엔터티 패널 › 관계 탭에서 관계를 골라 관계 패널을 연다 */
async function openRel(p: Page, entityId: string, relId: string): Promise<Locator> {
  await selectEntity(p, entityId);
  await p.getByRole('tab', { name: /관계/ }).click();
  await p.locator(`#rel-list [data-rel="${relId}"]`).click();
  const rp = p.locator('#rp');
  await expect(rp.locator('#rel-name')).toBeVisible();
  return rp;
}
/** 모델 검증 패널 열기 — 머리 [확정 신청 <n>](막음이 있으면 검증 패널로) */
async function openCheck(p: Page): Promise<Locator> {
  await p.locator('#confirm-btn').click();
  const pn = p.locator('#pn-check');
  await expect(pn).toBeVisible();
  return pn;
}

// ═════════════ 1. 관계 패널(BH-model-309 ~ 324) ═════════════
test.describe('관계 패널', () => {
  let area = '';
  let p: Page;
  // id 고정 — 화면에서 고르기 위해
  const E = { cust: `e-cust-${RUN}`, ord: `e-ord-${RUN}`, det: `e-det-${RUN}`, wh: `e-wh-${RUN}`, stk: `e-stk-${RUN}`, emp: `e-emp-${RUN}`, ship: `e-ship-${RUN}`, park: `e-park-${RUN}`, pt: `e-pt-${RUN}`, cp: `e-cp-${RUN}` };
  const A = { custNo: `a-cno-${RUN}`, ordNo: `a-ono-${RUN}`, ordCust: `a-ocno-${RUN}`, ordMemo: `a-omemo-${RUN}`, ordEmp: `a-oemp-${RUN}`, detOrd: `a-dono-${RUN}`, detSeq: `a-dseq-${RUN}`, empNo: `a-eno-${RUN}`, shipNo: `a-sno-${RUN}`, shipEmp: `a-semp-${RUN}`, parkNo: `a-pno-${RUN}`, parkEmp: `a-pemp-${RUN}`, ptNo: `a-ptno-${RUN}`, ptCust: `a-ptc-${RUN}`, stkNo: `a-stno-${RUN}`, cpNo: `a-cpno-${RUN}`, cpCust: `a-cpc-${RUN}` };
  const R = { custOrd: `r-co-${RUN}`, ordDet: `r-od-${RUN}`, whStk: `r-ws-${RUN}`, ordWh: `r-ow-${RUN}`, empOrd: `r-eo-${RUN}`, empShip: `r-es-${RUN}`, empPark: `r-ep-${RUN}`, custPt: `r-cp-${RUN}`, custCp: `r-ccp-${RUN}` };

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea(`G6B05 관계 ${RUN}`);
    p = await newPage(browser, 'tmod');
    await openModel(p, area);
    const v = (n: string, phys: string, o: Record<string, unknown> = {}) => ({ name: n, phys, type: 'VARCHAR2', len: 10, desc: `${n} 시험 설명입니다`, ...o });
    await seedDoc(p, area, (d) => {
      addEntity(d, { id: E.cust, name: '고객', phys: 'TB_CUST', desc: '고객 정보 시험', attrs: [v('고객번호', 'CUST_NO', { id: A.custNo, pk: true, nn: true, dom: 'D-C055' })] });
      addEntity(d, {
        id: E.ord, name: '주문', phys: 'TB_ORDR', desc: '주문 정보 시험',
        attrs: [
          v('주문번호', 'ORDR_NO', { id: A.ordNo, pk: true, nn: true }),
          v('고객번호', 'CUST_NO', { id: A.ordCust, nn: true }),
          v('비고내용', 'RMRK_CN', { id: A.ordMemo, type: 'NUMBER', len: 5 }),
          v('사원번호', 'EMP_NO', { id: A.ordEmp }),
        ],
      });
      addEntity(d, { id: E.det, name: '주문상세', phys: 'TB_ORDR_DTL', desc: '주문 상세 시험', attrs: [v('주문번호', 'ORDR_NO', { id: A.detOrd, pk: true, nn: true }), v('상세순번', 'DTL_SN', { id: A.detSeq, pk: true, nn: true })] });
      addEntity(d, { id: E.wh, name: '창고', phys: 'TB_WH', desc: '식별자 없는 창고 시험', attrs: [] });
      addEntity(d, { id: E.stk, name: '재고', phys: 'TB_STCK', desc: '재고 정보 시험', attrs: [v('재고번호', 'STCK_NO', { id: A.stkNo, pk: true, nn: true })] });
      addEntity(d, { id: E.emp, name: '사원', phys: 'TB_EMP', desc: '사원 정보 시험', attrs: [v('사원번호', 'EMP_NO', { id: A.empNo, pk: true, nn: true })] });
      addEntity(d, { id: E.ship, name: '배송지', phys: 'TB_SHIP', desc: '배송지 정보 시험', attrs: [v('배송지번호', 'SHIP_NO', { id: A.shipNo, pk: true, nn: true }), v('사원번호', 'EMP_NO', { id: A.shipEmp })] });
      addEntity(d, { id: E.park, name: '주차권', phys: 'TB_PARK', desc: '주차권 정보 시험', attrs: [v('주차권번호', 'PARK_NO', { id: A.parkNo, pk: true, nn: true }), v('사원번호', 'EMP_NO', { id: A.parkEmp })] });
      addEntity(d, { id: E.pt, name: '포인트', phys: 'TB_PNT', desc: '포인트 정보 시험', attrs: [v('포인트번호', 'PNT_NO', { id: A.ptNo, pk: true, nn: true }), v('고객번호', 'CUST_NO', { id: A.ptCust, nn: true })] });
      addRelation(d, { id: R.custOrd, from: E.cust, to: E.ord, kind: 'nonid', name: '주문함', opt: 'must', fk: [{ child: A.ordCust, parent: A.custNo }] });
      addRelation(d, { id: R.ordDet, from: E.ord, to: E.det, kind: 'id', name: '포함', fk: [{ child: A.detOrd, parent: A.ordNo }] });
      addRelation(d, { id: R.whStk, from: E.wh, to: E.stk, kind: 'nonid', name: '보관', opt: 'may' });
      addRelation(d, { id: R.ordWh, from: E.ord, to: E.wh, kind: 'mn', name: '출고' });
      addRelation(d, { id: R.empOrd, from: E.emp, to: E.ord, kind: 'nonid', name: '담당', opt: 'may', xg: `X-${RUN}`, fk: [{ child: A.ordEmp, parent: A.empNo }] });
      addRelation(d, { id: R.empShip, from: E.emp, to: E.ship, kind: 'nonid', name: '관리', opt: 'may', xg: `X-${RUN}`, fk: [{ child: A.shipEmp, parent: A.empNo }] });
      addRelation(d, { id: R.empPark, from: E.emp, to: E.park, kind: 'one', name: '보유', opt: 'may', fk: [{ child: A.parkEmp, parent: A.empNo }] });
      addRelation(d, { id: R.custPt, from: E.cust, to: E.pt, kind: 'nonid', name: '적립', opt: 'must', fk: [{ child: A.ptCust, parent: A.custNo }] });
      // BH-model-323 재확인용 — 남긴 컬럼을 그사이 PK로 바꿀 관계
      addEntity(d, { id: E.cp, name: '쿠폰', phys: 'TB_CPN', desc: '쿠폰 정보 시험', attrs: [v('쿠폰번호', 'CPN_NO', { id: A.cpNo, pk: true, nn: true }), v('고객번호', 'CUST_NO', { id: A.cpCust, nn: true })] });
      addRelation(d, { id: R.custCp, from: E.cust, to: E.cp, kind: 'nonid', name: '발급', opt: 'must', fk: [{ child: A.cpCust, parent: A.custNo }] });
      placeAll(d, Object.values(E));
    });
  });

  test.beforeEach(async () => {
    await openModel(p, area);
  });

  test('[BH-model-309] 식별 관계 — 선택성 목록이 비활성(툴팁 ‘식별 관계는 부모가 반드시 있습니다’) · 안내 ‘식별 관계는 반드시 있음으로 고정’', async () => {
    const rp = await openRel(p, E.det, R.ordDet);
    const opt = rp.locator('[data-ropt]');
    await expect(opt).toBeDisabled();
    await expect(opt).toHaveAttribute('title', '식별 관계는 부모가 반드시 있습니다');
    await expect(rp).toContainText('식별 관계는 반드시 있음으로 고정');
  });

  test('[BH-model-310] FK 짝 바꾸기 — 짝을 맞추고 토스트(‘FK 짝을 맞췄습니다 · …’ + 타입 · 도메인 맞춤) · 아래 ‘FK 반영 · <제약 이름>’', async () => {
    const rp = await openRel(p, E.ord, R.custOrd);
    const sel = rp.locator(`select[data-rmap="${A.custNo}"]`);
    await expect(sel).toHaveValue(A.ordCust);
    await sel.selectOption(A.ordMemo);
    await expect(toast(p)).toContainText(/FK 짝을 (맞췄|바꿨)습니다/);
    await expect(toast(p)).toContainText('타입 · 도메인을 부모 키에 맞춤');
    await expect(sel).toHaveValue(A.ordMemo);
    await expect(rp).toContainText(/FK 반영 · \S+/);
    // 새로 짝이 된 컬럼(NUMBER(5) · 도메인 없음)의 타입 · 도메인이 부모 키(VARCHAR2(10) · D-C055)와 같아짐 — 서버 문서로 확인
    await expect.poll(async () => {
      const a = await readAttr(p, area, E.ord, A.ordMemo);
      return a && { type: a.type, len: a.len, dom: a.dom };
    }, { timeout: 15_000 }).toEqual({ type: 'VARCHAR2', len: 10, dom: 'D-C055' });
    // 되돌려 다른 시험에 영향이 없게
    await sel.selectOption(A.ordCust);
    await expect(sel).toHaveValue(A.ordCust);
  });

  test('[BH-model-311] 다른 관계의 FK 컬럼 — FK 짝 목록에서 비활성 ‘(<부모> 관계의 FK)’', async () => {
    const rp = await openRel(p, E.ord, R.custOrd);
    const opt = rp.locator(`select[data-rmap="${A.custNo}"] option[value="${A.ordEmp}"]`);
    await expect(opt).toBeDisabled();
    await expect(opt).toContainText('(사원 관계의 FK)');
  });

  test('[BH-model-312] 부모에 식별자가 없을 때 — 경고 ‘FK 대기 — <부모>에 식별자가 없습니다 …’ + [식별자 지정](부모 엔터티로 이동 · 선택)', async () => {
    const rp = await openRel(p, E.stk, R.whStk);
    const ban = rp.locator('#rel-wait');
    await expect(ban).toContainText('FK 대기 — 창고에 식별자가 없습니다. 식별자를 정하면 FK가 채워집니다.');
    const go = ban.getByRole('button', { name: '식별자 지정' }).or(ban.getByRole('link', { name: '식별자 지정' }));
    await go.click();
    await expect(p.locator('#rp-title')).toContainText('창고');
    await expect(p.locator(`#n-${E.wh}`)).toHaveClass(/selected|sel/);
  });

  test('[BH-model-313] [배타 해제] — 묶음이 풀리고 토스트 ‘배타 관계를 해제했습니다’', async () => {
    const rp = await openRel(p, E.ord, R.empOrd);
    await rp.getByRole('button', { name: '배타 해제' }).click();
    await expect(toast(p)).toContainText('배타 관계를 해제했습니다');
    await expect(rp.getByRole('button', { name: '배타 해제' })).toHaveCount(0);
  });

  test('[BH-model-316][BH-model-318] ON DELETE 바꾸기 — 토스트 ‘부모 행을 지울 때: 자식 행도 지우기 (CASCADE) — DDL에만 반영됩니다’ · 접이 펼침 · CASCADE 경고', async () => {
    const rp = await openRel(p, E.ord, R.custOrd);
    const det = rp.locator('details.reldb');
    // 논리 보기 · ‘막기’ = 접혀 있음 → 열고 바꾼다
    await expect(det).not.toHaveAttribute('open', '');
    await det.locator('summary').click();
    await rp.locator('#rel-ondel').selectOption('cascade');
    await expect(toast(p)).toContainText('부모 행을 지울 때: 자식 행도 지우기 (CASCADE) — DDL에만 반영됩니다');
    // ‘막기’가 아니면 펼쳐져 있음 — 다시 열어도
    await openModel(p, area);
    const rp2 = await openRel(p, E.ord, R.custOrd);
    await expect(rp2.locator('details.reldb')).toHaveAttribute('open', '');
    // BH-model-318: CASCADE 경고 ‘<부모> 1행을 지우면 <n>개 테이블의 참조 행이 함께 지워집니다: …’
    await expect(rp2.locator('#rel-cascade')).toContainText(/고객 1행을 지우면 \d+개 테이블의 참조 행이 함께 지워집니다: /);
    await expect(rp2.locator('#rel-cascade')).toContainText('주문');
    // 그 아래 ‘막기’ 관계로 삭제가 실패할 수 있는 테이블 · 부모 삭제를 막는 다른 관계 안내 — 고객 → 포인트(막기)
    await expect(rp2.locator('#rel-cascade')).toContainText('포인트');
    // 되돌림
    await rp2.locator('#rel-ondel').selectOption('none');
    await expect(toast(p)).toContainText('부모 행을 지울 때: 자식이 있으면 막기 (기본 · NO ACTION) — DDL에만 반영됩니다');
  });

  test('[BH-model-317] FK가 필수일 때 SET NULL — 항목 비활성 ‘— FK가 필수라 쓸 수 없음’', async () => {
    const rp = await openRel(p, E.ord, R.custOrd);
    await rp.locator('details.reldb summary').click();
    const opt = rp.locator('#rel-ondel option[value="setnull"]');
    await expect(opt).toBeDisabled();
    await expect(opt).toContainText('— FK가 필수라 쓸 수 없음');
  });

  test('[BH-model-319] DB 반영 접이 열기 — FK 제약 이름 · FK 인덱스(‘자동으로 만듦’) · 1:1 보장 UK', async () => {
    const rp = await openRel(p, E.ord, R.custOrd);
    await rp.locator('details.reldb summary').click();
    await expect(rp.locator('#rel-fkname')).toHaveText(/\S+/);
    await expect(rp.locator('details.reldb')).toContainText('FK 인덱스');
    await expect(rp.locator('details.reldb')).toContainText('자동으로 만듦');
    // 1:1 관계는 UK 표시
    await openModel(p, area);
    const rp2 = await openRel(p, E.park, R.empPark);
    await rp2.locator('details.reldb summary').click();
    await expect(rp2.locator('details.reldb')).toContainText(/UK/);
  });

  test('[BH-model-320] FK 컬럼이 없는 관계(M:N) [모델에서 관계 삭제] — 바로 삭제 · 토스트 ‘<부모> → <자식> 관계를 삭제했습니다’ + [실행 취소]', async () => {
    const rp = await openRel(p, E.wh, R.ordWh);
    await rp.locator('#rel-del').click();
    await expect(p.locator('#rel-pend')).toHaveCount(0);
    await expect(toast(p)).toContainText('주문 → 창고 관계를 삭제했습니다');
    await expect(toast(p).getByRole('button', { name: '실행 취소' })).toBeVisible();
  });

  test('[BH-model-321][BH-model-324] FK 컬럼이 있는 관계 삭제 — 확인 띠(안내 · 영향 · 자세히 · 선택 버튼 · [취소 (Esc)], 0.3초 뒤 활성, 포커스 [취소]) · Esc로 닫고 [모델에서 관계 삭제]로 포커스', async () => {
    const rp = await openRel(p, E.pt, R.custPt);
    await rp.locator('#rel-del').click();
    const band = p.locator('#rel-pend');
    await expect(band).toBeVisible();
    const keep = band.getByRole('button', { name: '일반 컬럼으로 남김' });
    const del = band.getByRole('button', { name: 'FK 컬럼도 삭제' });
    const cancel = band.getByRole('button', { name: '취소 (Esc)' });
    // 띠가 뜬 직후(0.3초 안) 선택 버튼은 비활성 — 실수로 Enter 두 번 막기(목업 3127)
    await keep.waitFor();
    expect(await keep.isDisabled(), '띠가 뜬 직후 [일반 컬럼으로 남김] 비활성').toBe(true);
    expect(await del.isDisabled(), '띠가 뜬 직후 [FK 컬럼도 삭제] 비활성').toBe(true);
    await expect(band).toContainText('모델에서 고객 → 포인트 관계를 삭제합니다');
    // 운영 DB 행은 바뀌지 않는다는 안내
    await expect(band).toContainText('관계와 FK 제약을 모델에서 뺍니다. 운영 DB의 행은 바뀌지 않습니다');
    // 영향 — 자식 · 이 관계의 컬럼(포인트 · 컬럼 1개 고객번호) · DDL FK 변화
    await expect(band).toContainText(/포인트 · 이 관계의 컬럼 1개 \(고객번호\)/);
    await expect(band).toContainText(/DDL: .*FK/);
    await expect(band.locator('details summary', { hasText: '자세히' })).toBeVisible();
    await expect(keep).toBeVisible();
    await expect(del).toBeVisible();
    await expect(cancel).toBeFocused();
    await expect(keep).toBeEnabled({ timeout: 2_000 });
    // BH-model-324: Esc → 띠가 닫히고 [모델에서 관계 삭제]로 포커스
    await p.keyboard.press('Escape');
    await expect(band).toHaveCount(0);
    await expect(rp.locator('#rel-del')).toBeFocused();
  });

  test('[BH-model-322][BH-model-323] 삭제 방식 [일반 컬럼으로 남김] — 토스트 ‘… 관계를 삭제했습니다 · 일반 컬럼으로 남김’ + [실행 취소] · [이 컬럼도 지우기] → ‘남긴 컬럼 1개를 지웠습니다’', async () => {
    const rp = await openRel(p, E.pt, R.custPt);
    await rp.locator('#rel-del').click();
    const band = p.locator('#rel-pend');
    const keep = band.getByRole('button', { name: '일반 컬럼으로 남김' });
    await expect(keep).toBeEnabled({ timeout: 2_000 });
    await keep.click();
    const t = toast(p);
    await expect(t).toContainText('고객 → 포인트 관계를 삭제했습니다');
    await expect(t).toContainText('일반 컬럼으로 남김');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    await t.getByRole('button', { name: '이 컬럼도 지우기' }).click();
    await expect(toast(p)).toContainText('남긴 컬럼 1개를 지웠습니다');
    await expect(toast(p).getByRole('button', { name: '실행 취소' })).toBeVisible();
    await expect(p.locator(`#n-${E.pt} [data-a="${A.ptCust}"]`)).toHaveCount(0);
    // 서버 문서에서도 지워짐 — 제자리 지움 표시(del, 설계 §13.1) 또는 없음
    const gone = await readAttr(p, area, E.pt, A.ptCust);
    expect(gone === null || !!gone.del, '서버 문서에서도 지워짐(del 표시)').toBe(true);
  });

  test('[BH-model-323] [이 컬럼도 지우기] — 누르는 순간 다시 확인해 그사이 PK가 된 남긴 컬럼은 지우지 않음', async () => {
    const rp = await openRel(p, E.cp, R.custCp);
    await rp.locator('#rel-del').click();
    const keep = p.locator('#rel-pend').getByRole('button', { name: '일반 컬럼으로 남김' });
    await expect(keep).toBeEnabled({ timeout: 2_000 });
    await keep.click();
    const t = p.locator('.toast', { hasText: '고객 → 쿠폰 관계를 삭제했습니다' }).first();
    await expect(t.getByRole('button', { name: '이 컬럼도 지우기' })).toBeVisible();
    // 토스트를 누르기 전에 다른 접속에서 남긴 컬럼(쿠폰.고객번호)을 PK로 바꾼다
    await setAttr(p, area, E.cp, A.cpCust, { pk: true, nn: true });
    await p.waitForTimeout(1_000); // 공동 편집 갱신이 이 탭에 닿을 시간
    await t.getByRole('button', { name: '이 컬럼도 지우기' }).click();
    // PK가 된 컬럼은 남는다(화면 · 서버 문서)
    await expect(p.locator(`#n-${E.cp} [data-a="${A.cpCust}"]`)).toHaveCount(1);
    await expect.poll(async () => { const a = await readAttr(p, area, E.cp, A.cpCust); return a && { pk: a.pk, deleted: !!a.del }; }, { timeout: 10_000 }).toEqual({ pk: true, deleted: false });
  });
});

// ═════════════ 2. 모델 검증 패널 · 표준 예외 창(BH-model-326 ~ 349) ═════════════
test.describe('모델 검증 패널 · 표준 예외 창', () => {
  let area = '';
  let p: Page;
  const E = { bad: `e-bad-${RUN}`, ok: `e-ok-${RUN}`, req: `e-req-${RUN}` };
  const A = { nonStd: `a-ns-${RUN}`, pk: `a-pk-${RUN}`, nophys: `a-np-${RUN}` };
  const V2 = `v-req-${RUN}`;
  const num = async (l: Locator) => Number(((await l.textContent()) ?? '').replace(/\D/g, ''));

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea(`G6B05 검증 ${RUN}`);
    p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await seedDoc(p, area, (d) => {
      // 표준이 아닌 속성(막음) · PK 없음(막음) · 물리명 없는 속성(물리 정보 경고) — 이름 · 설명은 채워 ‘이름 · 설명’ 묶음은 문제 없음
      addEntity(d, {
        id: E.bad, name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
        attrs: [
          { id: A.nonStd, name: '고객가나다라', phys: 'CUST_GNDR', type: 'VARCHAR2', len: 10, desc: '표준이 아닌 시험 속성' },
          { id: A.nophys, name: '고객명', phys: '', type: 'VARCHAR2', len: 100, desc: '고객의 이름 시험 설명' },
        ],
      });
      // 엔터티 용어 신청 중인 테이블명(물리명 없음 + reqDoc)
      addEntity(d, { id: E.req, name: '가맹점', phys: '', desc: '가맹점 정보 시험 설명', reqDoc: 'D-G6B05-ENT', attrs: [{ id: A.pk, name: '고객번호', phys: 'CUST_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호' }] });
      placeAll(d, [E.bad, E.req]);
      // BH-model-343: ‘고객’이 없는 보기(가맹점만)
      addView(d, { id: V2, name: '가맹점만', pos: [{ entity: E.req, x: 40, y: 40 }] });
    });
  });

  /** 표준 묶음의 그 속성 행 — 판정이 없으면 행이 없어 실패(표준이 아닌 속성 = 막음, BH-model-330) */
  async function stdRow(pn: Locator, text: string): Promise<Locator> {
    const row = pn.locator('details.mc-g[data-g="std"] tr', { hasText: text }).first();
    await expect(row, `표준 묶음에 ‘${text}’ 행(표준이 아닌 속성 · 막음)`).toBeVisible();
    return row;
  }

  test.beforeEach(async () => {
    await openModel(p, area);
  });

  test('[BH-model-342] [확정 신청 <n>]으로 열기 — 검증 패널 · 첫 항목 버튼에 포커스 · 머리 ‘막음 <n>’ = [확정 신청] 배지', async () => {
    const btn = p.locator('#confirm-btn');
    const badge = (await btn.locator('.cb-n').textContent())?.trim() ?? '';
    expect(badge, '[확정 신청] 배지 수').toMatch(/^\d+$/);
    const pn = await openCheck(p);
    await expect(pn.locator('#ck-n')).toHaveText(`막음 ${badge}`);
    await expect(pn.locator('[data-ckgo]').first()).toBeFocused();
  });

  test('[BH-model-330] 패널 열기 — 머리 ‘막음 <n>’ · ‘경고 <n>’ · 묶음 셋(표준 · 이름 · 설명 · 구조)과 항목 표 · 항목 없는 묶음은 ‘문제 없음’', async () => {
    const pn = await openCheck(p);
    await expect(pn.locator('#ck-n')).toHaveText(/^막음 \d+$/);
    await expect(pn.locator('#ck-w')).toHaveText(/^경고 \d+$/);
    const std = pn.locator('details.mc-g[data-g="std"]');
    const name = pn.locator('details.mc-g[data-g="name"]');
    const struct = pn.locator('details.mc-g[data-g="struct"]');
    await expect(std.locator('summary')).toContainText(/표준.*막음 \d+.*경고 \d+/);
    await expect(struct.locator('summary')).toContainText(/구조.*막음 \d+.*경고 \d+/);
    // 표준 › 표준이 아닌 속성(막음) 행
    await expect(std.locator('tr', { hasText: '고객.고객가나다라' })).toBeVisible();
    // 구조 › 식별자 없음(막음) 행
    await expect(struct.locator('tr', { hasText: '고객' }).first()).toBeVisible();
    // 이름 · 설명 묶음은 항목 없음
    await expect(name).toContainText('문제 없음');
  });

  test('[BH-model-332] [다시 검사] — 패널을 연 뒤 막음이 새로 생기면 다시 계산 · 토스트 ‘모델 검증을 다시 실행했습니다 — 막음 <n> · 경고 <n>’', async () => {
    const pn = await openCheck(p);
    const b0 = await num(pn.locator('#ck-n'));
    // 패널을 연 뒤 다른 접속에서 PK 없는 엔터티(막음 1 — 식별자 없음)를 더한다(이름 · 설명은 채움)
    await seedDoc(p, area, (d) => addEntity(d, { name: '추가막음', phys: 'TB_ADD_BLK', desc: '다시 검사 시험 엔터티', attrs: [{ name: '추가값', phys: 'ADD_V', type: 'VARCHAR2', len: 10, desc: '다시 검사 시험 속성' }] }));
    await expect(p.locator('.react-flow__node', { hasText: '추가막음' })).toHaveCount(1, { timeout: 15_000 });
    await pn.getByRole('button', { name: '다시 검사' }).click();
    // 항목 · 집계 갱신(문구와 따로 숫자로)
    await expect.poll(() => num(pn.locator('#ck-n')), { timeout: 10_000 }).toBe(b0 + 1);
    await expect(pn.locator('details.mc-g[data-g="struct"] tr', { hasText: '추가막음' }).first()).toBeVisible();
    const w = await num(pn.locator('#ck-w'));
    await expect(toast(p)).toContainText(`모델 검증을 다시 실행했습니다 — 막음 ${b0 + 1} · 경고 ${w}`);
  });

  test('[BH-model-333] [엑셀로 내려받기] — 검증 결과 엑셀 내려받기 · 토스트 ‘모델 검증 결과를 엑셀로 내려받았습니다 — <시스템>_<영역>_모델검증_v<n>.xlsx’', async () => {
    const pn = await openCheck(p);
    const btn = pn.getByRole('button', { name: '엑셀로 내려받기' });
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15_000 }), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/_모델검증_v\d+\.xlsx$/);
    await expect(toast(p)).toContainText(/모델 검증 결과를 엑셀로 내려받았습니다 — .+_모델검증_v\d+\.xlsx/);
  });

  test('[BH-model-343] 항목 이름 클릭 — 보기에 없는 엔터티의 속성 항목이면 전체 보기로 · 그 엔터티 · 속성 행 선택 · 가운데로 · 검증 패널은 열린 채', async () => {
    // ‘고객’이 없는 보기로 바꾼 뒤
    await p.locator('#viewsel').selectOption(V2);
    await expect(p.locator(`#n-${E.bad}`)).toHaveCount(0);
    const pn = await openCheck(p);
    // 고객.고객명(물리명 없음 — 구조 › 물리 정보) 속성 항목
    await pn.locator(`[data-ckgo="${E.bad}"][data-ckai="${A.nophys}"]`).first().click();
    await expect(p.locator('#viewsel'), '전체 보기로 전환').toHaveValue('all');
    const node = p.locator(`#n-${E.bad}`);
    await expect(node).toHaveClass(/selected|sel/);
    // 속성 행 선택 = 그 속성(treeAttr — 목업 model.html 1472 data-ckai)이 선택 속성: 모델 트리가 그 엔터티를 펼쳐 속성 행을 고른다(dbm-canvas-select ai — app.js 3424 ~ 3433).
    //   오른쪽 자리는 검증 패널이 차지한 채(속성 표 993줄은 엔터티 패널에서만), 캔버스 속성 줄(.ar)에는 선택 표시가 없다(목업 581줄)
    await expect(p.locator(`#tr-obj [role="treeitem"][data-k="a:${A.nophys}"]`), '그 속성 행도 선택').toHaveAttribute('aria-selected', 'true');
    // 가운데로 — 노드 가운데가 캔버스 가운데 근처(가로 · 세로 각 30% 안)
    await expect.poll(async () => {
      const cv = (await p.locator('#cv').boundingBox())!, nb = (await node.boundingBox())!;
      return Math.abs(nb.x + nb.width / 2 - (cv.x + cv.width / 2)) < cv.width * 0.3 && Math.abs(nb.y + nb.height / 2 - (cv.y + cv.height / 2)) < cv.height * 0.3;
    }, { timeout: 5_000 }).toBe(true);
    await expect(pn).toBeVisible();
  });

  test('[BH-model-344] 표준 항목 [고치기] — 표준 맞추기의 그 항목(standardize?area&f=todo&e&a)으로 이동', async () => {
    const pn = await openCheck(p);
    await (await stdRow(pn, '고객.고객가나다라')).getByRole('link', { name: '고치기' }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === area && u.searchParams.get('f') === 'todo' && u.searchParams.get('e') === E.bad && u.searchParams.get('a') === A.nonStd);
  });

  test('[BH-model-348] 표준 묶음 ‘표준 맞추기에서 한꺼번에’ — standardize?area=<영역>&f=todo로 이동', async () => {
    const pn = await openCheck(p);
    await pn.locator('details.mc-g[data-g="std"]').getByRole('link', { name: '표준 맞추기에서 한꺼번에' }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === area && u.searchParams.get('f') === 'todo');
  });

  test('[BH-model-346] 막음이 남아 있을 때 — [확정 신청 계속 (막음 <n>건)] 흐리게 · 이유 ‘막음 <n>건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다’(aria-describedby)', async () => {
    const pn = await openCheck(p);
    const go = pn.locator('#ck-go');
    // 배지(#ck-n)와 버튼 숫자는 검증이 끝난 뒤 같은 값이어야 한다 — 패널을 연 직후 배지가 앞선 검증 값(공유 모델을 앞 시험이 바꾼 뒤)일 수 있어
    // 한 번 읽은 값에 묶지 않고, 배지를 다시 읽어 버튼과 같아질 때까지 본다(값이 끝내 다르면 실패)
    let n = '';
    await expect(async () => {
      n = ((await pn.locator('#ck-n').textContent()) ?? '').replace(/\D/g, '');
      expect(n, '배지 막음 수').toMatch(/^[1-9]\d*$/);
      await expect(go).toHaveText(`확정 신청 계속 (막음 ${n}건)`, { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
    await expect(go).toHaveClass(/disabled/);
    const why = pn.locator('#ck-go-why');
    await expect(why).toBeVisible();
    await expect(why).toHaveText(`막음 ${n}건이 남아 있습니다 — 모두 풀면 신청할 수 있습니다`);
    await expect(go).toHaveAttribute('aria-describedby', 'ck-go-why');
  });

  test('[BH-model-345][BH-model-326][BH-model-329] 속성 행 [예외…] — ‘표준 예외로 유지’ 창 · 사유가 비면 [예외 기록] 비활성 · [취소] · Esc로 닫힘', async () => {
    const pn = await openCheck(p);
    const row = await stdRow(pn, '고객.고객가나다라');
    await row.getByRole('button', { name: /예외/ }).click();
    const dlg = p.getByRole('dialog', { name: /표준 예외로 유지/ });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('고객가나다라');
    // 326: 사유가 비어 있으면 [예외 기록] 비활성
    await expect(dlg.getByRole('button', { name: '예외 기록' })).toBeDisabled();
    // 329: [취소]
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    // 329: Esc
    await row.getByRole('button', { name: /예외/ }).click();
    await expect(dlg).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
  });

  test('[BH-model-327] 사유 입력 후 [예외 기록] — 속성이 예외 · 창 닫힘 · 토스트 ‘‘고객.고객가나다라’을 예외로 기록했습니다 — 남은 미준수 <n>건 · …’ + [실행 취소]', async () => {
    const pn = await openCheck(p);
    const stdRows = pn.locator('details.mc-g[data-g="std"] tr');
    await (await stdRow(pn, '고객.고객가나다라')).getByRole('button', { name: /예외/ }).click();
    const bad0 = await stdRows.count();
    const dlg = p.getByRole('dialog', { name: /표준 예외로 유지/ });
    await dlg.getByRole('textbox').first().fill('외부 기관 연계 컬럼이라 이름을 유지합니다');
    await dlg.getByRole('button', { name: '예외 기록' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toast(p)).toContainText(`‘고객.고객가나다라’을 예외로 기록했습니다 — 남은 미준수 ${bad0 - 1}건 · 확정 결재에서 DA가 검토합니다`);
    await expect(toast(p).getByRole('button', { name: '실행 취소' })).toBeVisible();
    // 실행 취소 전: 속성이 예외(서버 문서 s = ex · 사유) · 표준 미준수 항목에서 빠짐(준수율 갱신)
    await expect.poll(async () => { const a = await readAttr(p, area, E.bad, A.nonStd); return a && { s: a.s, why: a.exReason }; }, { timeout: 10_000 })
      .toEqual({ s: 'ex', why: '외부 기관 연계 컬럼이라 이름을 유지합니다' });
    await expect(stdRows.filter({ hasText: '고객.고객가나다라' })).toHaveCount(0);
    await expect(stdRows).toHaveCount(bad0 - 1);
    await toast(p).getByRole('button', { name: '실행 취소' }).click();
  });

  test('[BH-model-328] [예외 기록] — 그사이 속성 이름이 바뀜 → 창 닫힘 · 토스트 ‘예외로 둘 속성을 찾지 못했습니다(<속성>) — 이름이 바뀌었거나 삭제됐습니다’', async () => {
    const pn = await openCheck(p);
    await (await stdRow(pn, '고객.고객가나다라')).getByRole('button', { name: /예외/ }).click();
    const dlg = p.getByRole('dialog', { name: /표준 예외로 유지/ });
    await dlg.getByRole('textbox').first().fill('이름 바뀜 시험');
    // 다른 접속(공동 편집)에서 속성 이름을 바꾼다
    await seedDoc(p, area, (d) => {
      const attrs = (d.getMap('entities').get(E.bad) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>;
      attrs.get(A.nonStd)!.set('name', '고객가나다라변경');
    });
    await dlg.getByRole('button', { name: '예외 기록' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(toast(p)).toContainText('예외로 둘 속성을 찾지 못했습니다(고객가나다라) — 이름이 바뀌었거나 삭제됐습니다');
    await seedDoc(p, area, (d) => {
      const attrs = (d.getMap('entities').get(E.bad) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>;
      attrs.get(A.nonStd)!.set('name', '고객가나다라');
    });
  });

  test('[BH-model-349] [×] 닫기 — 1920px보다 좁고 선택이 없으면 우측 패널을 모두 접음 · 선택이 있으면 엔터티 패널로', async () => {
    const pn = await openCheck(p);
    await pn.getByRole('button', { name: '닫기' }).click();
    await expect(p.locator('#pn-check')).toHaveCount(0);
    await expect(p.locator('#rp'), '우측 패널을 모두 접음').toBeHidden();
    await expect(p.locator('#rp-tab'), '[패널] 탭').toBeVisible();
    // 선택이 있으면 엔터티 패널
    await selectEntity(p, E.bad);
    await openCheck(p);
    await p.locator('#pn-check').getByRole('button', { name: '닫기' }).click();
    await expect(p.locator('#pn-check')).toHaveCount(0);
    await expect(p.locator('#rp-title')).toContainText('고객');
  });

  test('[BH-model-339][BH-model-336][BH-model-337][BH-model-338] 물리 보기 — 게이트 A [경고 확인 후 계속]/[물리 보기로 열기] 토스트 · 다시 묻지 않음 · 물리 정보 [맞추기] · [예외…] · 엔터티 용어 신청 중 테이블명', async () => {
    // 339: 게이트 A
    const lp = p.locator('#lp');
    await lp.getByRole('button', { name: '물리' }).click();
    const gateGo = p.getByRole('button', { name: /경고 확인 후 계속|물리 보기로 열기/ }).first();
    await expect(gateGo).toBeVisible();
    await gateGo.click();
    await expect(toast(p)).toContainText(/경고 \d+건을 남긴 채 물리 모델을 열었습니다|점검 통과 — 물리 모델을 열었습니다/);
    await expect(lp.getByRole('button', { name: '물리' })).toHaveAttribute('aria-pressed', 'true');
    // 이 화면에서는 다시 묻지 않음 — 논리 → 물리
    await lp.getByRole('button', { name: '논리' }).click();
    await lp.getByRole('button', { name: '물리' }).click();
    await expect(p.locator('#pn-check[data-gate]')).toHaveCount(0);
    await expect(lp.getByRole('button', { name: '물리' })).toHaveAttribute('aria-pressed', 'true');
    // 338: 표준 › 테이블명 미정 — 이유 ‘엔터티 용어 신청 중’(막음) + [고치기]
    const pn = await openCheck(p);
    const reqRow = await stdRow(pn, '가맹점');
    await expect(reqRow).toContainText('엔터티 용어 신청 중');
    await expect(reqRow.getByRole('link', { name: '고치기' })).toBeVisible();
    // 337: 표준이 아닌 속성 행의 [예외…] → ‘표준 예외로 유지’ 창
    await pn.locator('tr', { hasText: '고객.고객가나다라' }).first().getByRole('button', { name: /예외/ }).click();
    const dlg = p.getByRole('dialog', { name: /표준 예외로 유지/ });
    await expect(dlg).toBeVisible();
    await p.keyboard.press('Escape');
    // 336: 구조 › 물리 정보 행 [맞추기] → standardize?area&f=todo&e(&a)
    await pn.locator('details.mc-g[data-g="struct"] tr', { hasText: '고객.고객명' }).getByRole('link', { name: '맞추기' }).click();
    await expect(p).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('area') === area && u.searchParams.get('f') === 'todo' && u.searchParams.get('e') === E.bad && u.searchParams.get('a') === A.nophys);
  });
});

// ═════════════ 3. 확정 신청 패널(BH-model-347 · 350 ~ 364) ═════════════
test.describe('확정 신청 패널', () => {
  let area = '';
  let p: Page;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea(`G6B05 신청 ${RUN}`);
    p = await newPage(browser, 'tmod');
    await openModel(p, area);
    // 막음 0 — 메모만 있는 작업본(엔터티 없음)
    await seedDoc(p, area, (d) => {
      addMemo(d, { text: `G6B05 신청 메모 ${RUN}`, x: 200, y: 200 });
    });
  });

  /**
   * [확정 신청 계속]이 눌릴 수 있을 때까지 기다린다 — 흐리면 그 이유 · 서버 판정 투영 머리를 실패 메시지에 남긴다.
   * G6(P6) 2회차 BH-model-347: 막음 0(성공 띠)인데 5초 동안 흐림 — 막 저장한 작업본의 표준 판정(worker)을 기다리는 동안은 흐린 것이 사양(TPG6F02-02 judgeNone).
   * 부하가 큰 관문에서 판정이 늦게 오면 5초로는 모자란다(F-1280 회수 시험과 같은 대기).
   */
  async function waitGo(pg: Page, a = area): Promise<void> {
    const go = pg.locator('#pn-check #ck-go');
    await expect
      .poll(
        async () => {
          if ((await go.getAttribute('aria-disabled')) !== 'true') return '누를 수 있음';
          const h = await pg.request.get(`/api/v1/areas/${a}/versions/1/std-align?limit=1`);
          return `흐림: ${await pg.locator('#ck-go-why').textContent()} · 투영 ${h.status()} ${JSON.stringify(((await h.json()) as { head?: unknown }).head ?? null)}`;
        },
        { message: '[확정 신청 계속]', timeout: 30_000 },
      )
      .toBe('누를 수 있음');
  }

  /** 검증 패널(막음 0) → [확정 신청 계속] → 확정 신청 패널 */
  async function openConfirm(pg: Page, a = area): Promise<Locator> {
    await openModel(pg, a, '&check=1');
    const pn = pg.locator('#pn-check');
    await expect(pn).toBeVisible();
    await waitGo(pg, a);
    await pn.locator('#ck-go').click();
    const cf = pg.locator('#pn-confirm');
    await expect(cf).toBeVisible();
    return cf;
  }

  test('[BH-model-347] 막음을 모두 풀었을 때 — 성공 띠 ‘막음이 없습니다 — 확정 신청을 이어서 할 수 있습니다.’ · [확정 신청 계속] 활성 → ‘모델 확정 신청’ 패널', async () => {
    await openModel(p, area, '&check=1');
    const pn = p.locator('#pn-check');
    await expect(pn).toBeVisible();
    await expect(pn.locator('.banner.success')).toContainText('막음이 없습니다 — 확정 신청을 이어서 할 수 있습니다.');
    const go = pn.locator('#ck-go');
    await expect(go).toHaveText('확정 신청 계속');
    await waitGo(p);
    await expect(go).not.toHaveClass(/disabled/);
    await go.click();
    await expect(p.locator('#pn-confirm #cf-t')).toHaveText('모델 확정 신청');
  });

  test('[BH-model-350][BH-model-351][BH-model-352][BH-model-356] 패널 열기 — 부제 · 준수율 · 예외 수 · 확정본 없으면 엔터티 수 · 연결된 용어 신청 ‘없음’ · 결재선(DA 승인(필수) · 최종 승인 (기관 담당자)) · 사유가 비면 [확정 신청] 비활성', async () => {
    const cf = await openConfirm(p);
    await expect(cf.locator('#cf-sub')).toContainText(/통합ERP › G6B05 신청 \S+ · v1/);
    await expect(cf).toContainText('준수율');
    await expect(cf).toContainText('예외');
    await expect(cf.locator('#cf-diff')).toHaveText('엔터티 0');
    // 351: 연결된 용어 신청 — 없으면 ‘없음’
    await expect(cf).toContainText('연결된 용어 신청');
    await expect(cf.locator('#cf-req')).toContainText('없음');
    // 352: 결재선 — DA 승인(필수) + 최종 승인(시스템 설정 사용 중)
    await expect(cf).toContainText(/DA 승인\s*\(?필수\)?/);
    await expect(cf).toContainText('최종 승인 (기관 담당자)');
    // 356: 사유가 비면 [확정 신청] 비활성
    await expect(cf.locator('#cf-why')).toHaveValue('');
    await expect(cf.locator('#cf-go')).toBeDisabled();
    await cf.locator('#cf-why').fill('사유 있음');
    await expect(cf.locator('#cf-go')).toBeEnabled();
    await cf.locator('#cf-why').fill('');
    await expect(cf.locator('#cf-go')).toBeDisabled();
  });

  test('[BH-model-353][BH-model-354][BH-model-355] 참조자 — 기본값 = 나를 뺀 기관 담당자 한 명 칩 · [+ 참조자] 고르면 칩 추가 · 칩(✕) 클릭하면 빠짐', async () => {
    const cf = await openConfirm(p);
    const chips = cf.locator('#cf-ccl [data-cc]');
    await expect(chips).toHaveCount(1);
    await expect(chips.first()).toContainText(/시험 기관 담당자2?/);
    const add = cf.locator('#cf-cc-add');
    await expect(add).toBeEnabled();
    await add.click();
    const sel = cf.locator('select#cf-cc');
    await expect(sel).toBeVisible();
    const opts = sel.locator('option:not([value=""])');
    expect(await opts.count(), '고를 사람').toBeGreaterThan(0);
    const v = (await opts.first().getAttribute('value'))!;
    await sel.selectOption(v);
    await expect(chips).toHaveCount(2);
    await expect(sel).toBeHidden();
    // 355: 칩 ✕ → 빠짐
    await cf.locator(`#cf-ccl [data-cc="${v}"]`).click();
    await expect(chips).toHaveCount(1);
  });

  test('[BH-model-364] [취소] · [×] — 패널이 닫히고 [패널] 탭 표시', async () => {
    let cf = await openConfirm(p);
    await cf.getByRole('button', { name: '취소' }).click();
    await expect(p.locator('#pn-confirm')).toHaveCount(0);
    await expect(p.locator('#rp-tab')).toBeVisible();
    cf = await openConfirm(p);
    await cf.getByRole('button', { name: '닫기' }).click();
    await expect(p.locator('#pn-confirm')).toHaveCount(0);
    await expect(p.locator('#rp-tab')).toBeVisible();
  });

  test('[BH-model-359] 제출 직전 재검사에서 막음 — 신청하지 않고 위험 토스트 ‘제출 직전 재검사: 막음 <n>건 — 확정 신청할 수 없습니다. 모델 검증에서 확인하세요’ + [모델 검증 열기]', async ({ browser }) => {
    const a = await mkArea(`G6B05 재검사 ${RUN}`);
    const pg = await newPage(browser, 'tmod');
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => addMemo(d, { text: '재검사 메모', x: 100, y: 100 }));
    const cf = await openConfirm(pg, a);
    await cf.locator('#cf-why').fill('재검사 시험');
    // 패널을 연 뒤 다른 접속에서 막음이 생기는 엔터티(PK 없음)를 더한다
    await seedDoc(pg, a, (d) => addEntity(d, { name: '막음엔터티', phys: 'TB_BLK', desc: '막음 시험 엔터티', attrs: [{ name: '아무값', phys: 'ANY_V', type: 'VARCHAR2', len: 10, desc: '설명 시험입니다' }] }));
    await expect(pg.locator('.react-flow__node', { hasText: '막음엔터티' })).toHaveCount(1, { timeout: 15_000 });
    let posted = false;
    pg.on('request', (r) => { if (r.method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname)) posted = true; });
    await cf.locator('#cf-go').click();
    await expect(toast(pg)).toContainText(/제출 직전 재검사: 막음 \d+건(\(미준수 \d+건 포함\))? — 확정 신청할 수 없습니다\. 모델 검증에서 확인하세요/);
    await expect(toast(pg).getByRole('button', { name: '모델 검증 열기' })).toBeVisible();
    expect(posted, '신청 요청을 보내지 않음').toBe(false);
    expect((await versions(pg, a)).find((x) => x.ver === 1)?.state, '버전 그대로 작업 중').toBe('edit');
  });

  test('[BH-model-360] 다른 탭이 더 최근에 저장 — 신청하지 않고 토스트 ‘다른 탭에서 이 버전이 더 최근에 저장됐습니다 — …’ + [새로고침]', async ({ browser }) => {
    const a = await mkArea(`G6B05 다른탭 ${RUN}`);
    const pg = await newPage(browser, 'tmod');
    // 이 탭은 공동 편집 소식을 받지 못하게(연결은 살아 있게) — 서버 → 탭 방향 메시지를 신청 직전에 끊는다
    let freeze = false;
    await pg.routeWebSocket(/:\d+/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => server.send(m));
      server.onMessage((m) => { if (!freeze) ws.send(m); });
    });
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => addMemo(d, { text: '다른탭 메모1', x: 100, y: 100 }));
    const cf = await openConfirm(pg, a);
    await cf.locator('#cf-why').fill('다른 탭 시험');
    freeze = true;
    await seedDoc(pg, a, (d) => addMemo(d, { text: '다른탭 메모2', x: 300, y: 100 }));
    await cf.locator('#cf-go').click();
    await expect(toast(pg)).toContainText('다른 탭에서 이 버전이 더 최근에 저장됐습니다 — 이 탭의 내용으로는 확정 신청하지 않았습니다. 새로고침해서 최신 내용을 확인하세요');
    await expect(toast(pg).getByRole('button', { name: '새로고침' })).toBeVisible();
    expect((await versions(pg, a)).find((x) => x.ver === 1)?.state, '신청하지 않음 — 작업 중 그대로').toBe('edit');
  });

  test('[BH-model-351][BH-model-361] 연결된 용어 신청 표(속성 · 문서 링크 · 단계) · 그 신청이 회수됨 — 신청하지 않고 토스트 ‘용어 신청이 반려·회수된 속성 <n>건이 있습니다(<목록>) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요’', async ({ browser }) => {
    const a = await mkArea(`G6B05 용어회수 ${RUN}`);
    const pg = await newPage(browser, 'tmod');
    // tmod가 단어 · 용어 신청(API) → 회수(API). 연결 판정(서버 std-judge linkState · 화면 reqEnded — TPG6F02-R1-01)은 문서에 속성과 같은 이름의 용어(term) 항목이 있어야 그 신청을 원인으로 본다
    const w = `지비${RUN.slice(0, 3)}`;
    const mk = await pg.request.post('/api/v1/approvals', {
      headers: { 'Idempotency-Key': randomUUID() },
      data: { type: 'dict', basket: `G6B05-${randomUUID()}`, title: 'G6B05 용어 신청', why: 'G6B05 회수 시험', items: [{ key: 'k1', kind: 'word', op: 'add', name: w, abbr: `ZB${RUN.slice(0, 3)}` }, { key: 'k2', kind: 'term', op: 'add', name: `고객${w}`, abbr: `CUST_ZB${RUN.slice(0, 3)}`, dom: '명V100', parts: ['고객', w] }] },
    });
    expect(mk.status(), `용어 신청 — ${await mk.text()}`).toBe(201);
    const doc = (await mk.json()) as { id: string; rev: number };
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => {
      addEntity(d, {
        name: '고객', phys: 'TB_CUST', desc: '서비스를 쓰는 고객 정보',
        attrs: [
          { name: '고객번호', phys: 'CUST_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true, desc: '고객을 구별하는 번호', s: 'ok', term: 'T-C01120' },
          { name: `고객${w}`, phys: 'CUST_ZB', type: 'VARCHAR2', len: 10, desc: '신청 중 용어로 준수에 들어간 속성', s: 'req', reqDoc: doc.id },
        ],
      });
    });
    const cf = await openConfirm(pg, a);
    // 351: 연결된 용어 신청 표 — 문서 링크 approvals?doc=
    // 351: 연결된 용어 신청 <n> 표 — 속성(엔터티.속성) · 문서 링크 approvals?doc=<문서> · 단계(목업 517 · app.js STEP_NAME)
    await expect(cf).toContainText(/연결된 용어 신청\s*1/);
    const reqRow = cf.locator('#cf-req tr', { hasText: `고객.고객${w}` });
    await expect(reqRow).toHaveCount(1);
    await expect(reqRow.locator('a')).toHaveText(doc.id);
    expect(new URL((await reqRow.locator('a').getAttribute('href'))!, BASE).searchParams.get('doc'), '문서 링크 doc 값').toBe(doc.id);
    await expect(reqRow).toContainText('DA 승인');
    await expect(cf).toContainText('반려·회수된 신청이 있으면 확정할 수 없습니다');
    const wd = await pg.request.post(`/api/v1/approvals/${doc.id}/withdraw`, { headers: { 'If-Match': String(doc.rev) }, data: { why: 'G6B05 회수' } });
    expect(wd.status(), `용어 신청 회수 — ${await wd.text()}`).toBe(200);
    await cf.locator('#cf-why').fill('용어 회수 시험');
    await cf.locator('#cf-go').click();
    await expect(toast(pg)).toContainText(new RegExp(`용어 신청이 반려·회수된 속성 1건이 있습니다\\(.*고객${w}.*\\) — 표준 맞추기에서 다시 맞춘 뒤 신청하세요`), { timeout: 20_000 }); // 신청 직전 판정 다시 읽기(judgeNow) + 연결 문서 조회 뒤 — 부하 때 5초를 넘음(G6F35 전체 실행)
    expect((await versions(pg, a)).find((x) => x.ver === 1)?.state, '신청하지 않음').toBe('edit');
  });

  test('[BH-model-362] model.submit 없음(신청 직전 역할 회수) — 신청하지 않고 토스트 ‘확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다’', async ({ browser }) => {
    const a = await mkArea(`G6B05 권한 ${RUN}`);
    const pg = await newPage(browser, 'tmodin');
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => addMemo(d, { text: '권한 메모', x: 100, y: 100 }));
    const cf = await openConfirm(pg, a);
    await cf.locator('#cf-why').fill('권한 회수 시험');
    // tadm이 tmodin의 모델러 역할을 뺀다(파일 끝 DB 복원으로 원상)
    const r = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['RQMS'] } });
    expect(r.status(), `역할 회수 — ${await r.text()}`).toBe(200);
    try {
      // 장부 결정(g6b-ledger 15 · D-070 2와 같은 꼴): 흐리게(aria-disabled) + 누르면 이유 토스트
      const go = cf.locator('#cf-go');
      await expect(go, '신청 범위가 빠지면 [확정 신청] 흐리게(aria-disabled)').toHaveAttribute('aria-disabled', 'true', { timeout: 10_000 });
      await expect(go).toHaveClass(/disabled/);
      await go.click({ force: true }); // aria-disabled = Playwright가 사용 불가로 보고 기다린다 — 사람이 누르는 것과 같게
      await expect(toast(pg)).toContainText('확정 신청 권한이 없습니다 — 담당 시스템의 모델러만 신청합니다');
      expect((await versions(adm!, a)).find((x) => x.ver === 1)?.state, '신청하지 않음').toBe('edit');
    } finally {
      await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['ERP'] } });
    }
  });

  test('[BH-model-363] 결재선 담당자가 없을 때 — 신청하지 않고 토스트 ‘<시스템> 모델을 처리할 <단계> 담당자가 없습니다 — 신청하면 결재가 멈춥니다. Admin에게 담당 지정을 요청하세요’', async ({ browser }) => {
    // DA 담당이 없는 새 시스템 + tmodin을 그 시스템 모델러로(파일 끝 DB 복원으로 원상)
    const code = `G5${RUN.slice(0, 4)}`;
    await ensureSystem(adm!, code, `담당없음${RUN.slice(0, 4)}`, 'Oracle');
    const r = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: ['ERP', code] } });
    expect(r.status(), `담당 시스템 추가 — ${await r.text()}`).toBe(200);
    const a = await mkArea(`G6B05 담당없음 ${RUN}`, code);
    const pg = await newPage(browser, 'tmodin');
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => addMemo(d, { text: '담당 없음 메모', x: 100, y: 100 }));
    const cf = await openConfirm(pg, a);
    await cf.locator('#cf-why').fill('담당 없음 시험');
    await cf.locator('#cf-go').click();
    await expect(toast(pg)).toContainText(/모델을 처리할 .+ 담당자가 없습니다 — 신청하면 결재가 멈춥니다\. Admin에게 담당 지정을 요청하세요/);
    await expect(toast(pg)).toContainText(`담당없음${RUN.slice(0, 4)}`);
    expect((await versions(pg, a)).find((x) => x.ver === 1)?.state, '신청하지 않음').toBe('edit');
  });

  test('[BH-model-357][BH-model-358] [확정 신청] 정상 — 결재 문서 · 검토 중(조회 전용) · 알림 ‘확정 신청 <문서> — 1단계 담당 <n>명에게 알렸습니다 …’ · 다른 접속자도 조회 전용 · 진행 중이면 ‘이미 진행 중인 확정 신청 <문서>이 있습니다’', async ({ browser }) => {
    const a = await mkArea(`G6B05 정상신청 ${RUN}`);
    const pg = await newPage(browser, 'tmod');
    await openModel(pg, a);
    await seedDoc(pg, a, (d) => addMemo(d, { text: '정상 신청 메모', x: 100, y: 100 }));
    // 358용 두 번째 탭 — 패널을 미리 열어 두고, 공동 편집 소식(잠김)을 받지 못하게 한다
    const stale = await newPage(browser, 'tmod');
    let freeze = false;
    await stale.routeWebSocket(/:\d+/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((m) => server.send(m));
      server.onMessage((m) => { if (!freeze) ws.send(m); });
    });
    const cf2 = await openConfirm(stale, a);
    await cf2.locator('#cf-why').fill('두 번째 탭 신청');
    freeze = true;
    // 다른 접속자(tda — 결재선) 화면
    const other = await newPage(browser, 'tda');
    await openModel(other, a);
    // 정상 신청
    const cf = await openConfirm(pg, a);
    await cf.locator('#cf-why').fill('G6B05 정상 확정 신청');
    const ccShown = await cf.locator('#cf-ccl [data-cc]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.cc ?? ''));
    const [res] = await Promise.all([pg.waitForResponse((r) => r.request().method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname)), cf.locator('#cf-go').click()]);
    expect(res.status(), await res.text()).toBe(201);
    const docId = ((await res.json()) as { docId: string }).docId;
    // 새 결재 문서 = 참조자 · 사유 · 제출 시점 모델 사본(문서 조회 · 사본 조회)
    const dr = await pg.request.get(`/api/v1/approvals/${docId}`);
    expect(dr.status(), `문서 조회 — ${await dr.text()}`).toBe(200);
    const doc = (await dr.json()) as { type: string; area: string | null; ver?: number; why: string; cc: string[]; snapshotHash?: string };
    expect({ type: doc.type, area: doc.area, ver: doc.ver, why: doc.why }).toEqual({ type: 'model', area: a, ver: 1, why: 'G6B05 정상 확정 신청' });
    expect([...doc.cc].sort(), '참조자 = 패널에서 고른 사람').toEqual([...ccShown].sort());
    expect(doc.snapshotHash, '제출 사본 해시').toBeTruthy();
    const sr = await pg.request.get(`/api/v1/areas/${a}/versions/1/snapshot`);
    expect(sr.status(), `제출 사본 — ${await sr.text()}`).toBe(200);
    const snapMemos = (((await sr.json()) as { body: { memos?: Array<{ text: string }> } }).body.memos ?? []).map((m) => m.text);
    expect(snapMemos, '제출 시점 모델 사본 = 메모 그대로').toEqual(['정상 신청 메모']);
    // 알림 문구는 soft — 실패해도 뒤(조회 전용 · 358) 판정을 이어 간다(시험은 실패로 남음)
    await expect.soft(pg.locator('.toast', { hasText: `확정 신청 ${docId}` }).first()).toContainText(new RegExp(`확정 신청 ${docId} — 1단계 담당 \\d+명에게 알렸습니다\\. 결재가 끝날 때까지 이 업무 영역은 조회 전용입니다`));
    // 다시 열려 검토 중(조회 전용)
    await expect(pg.locator('#pn-confirm')).toHaveCount(0);
    await expect(pg.getByText(/검토 중/).first()).toBeVisible({ timeout: 15_000 });
    expect((await versions(pg, a)).find((x) => x.ver === 1)?.state).toBe('review');
    // 다른 접속자 화면도 조회 전용
    await expect(other.getByText(/검토 중|조회 전용/).first()).toBeVisible({ timeout: 20_000 });
    // 358: 진행 중인데 두 번째 탭에서 [확정 신청] — 새 문서를 만들지 않고 알림
    await cf2.locator('#cf-go').click();
    await expect.soft(toast(stale)).toContainText(`이미 진행 중인 확정 신청 ${docId}이 있습니다`);
    // 새 문서를 만들지 않음 — 같은 영역 · 버전의 모델 신청 문서는 1건
    const lr = await pg.request.get('/api/v1/approvals?box=mine&limit=100');
    expect(lr.status()).toBe(200);
    const mine = ((await lr.json()) as { items: Array<{ id: string; type: string; area: string | null }> }).items.filter((x) => x.type === 'model' && x.area === a);
    expect(mine.map((x) => x.id), '같은 영역 · 버전 신청 문서 1건').toEqual([docId]);
  });
});

// ═════════════ 4. 확정 신청 회수 창(BH-model-365 ~ 368) ═════════════
test.describe('확정 신청 회수 창', () => {
  let area = '';
  let p: Page;
  let docId = '';

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea(`G6B05 회수 ${RUN}`);
    p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await seedDoc(p, area, (d) => addMemo(d, { text: '회수 메모', x: 100, y: 100 }));
    // 신청은 화면으로(검증 → 계속 → 신청)
    await openModel(p, area, '&check=1');
    await p.locator('#pn-check #ck-go').click();
    await p.locator('#pn-confirm #cf-why').fill('회수 시험 신청');
    const [res] = await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname)), p.locator('#pn-confirm #cf-go').click()]);
    expect(res.status(), await res.text()).toBe(201);
    docId = ((await res.json()) as { docId: string }).docId;
  });

  async function openWithdraw(pg: Page): Promise<Locator> {
    await openModel(pg, area);
    const b = pg.locator('#confirm-btn');
    await expect(b).toHaveText(/회수/);
    await b.click();
    const dlg = pg.getByRole('dialog');
    await expect(dlg).toBeVisible();
    return dlg;
  }

  test('[BH-model-365][BH-model-366] [회수](검토 중 · 내 신청) — 창 ‘확정 신청 회수 · <문서>’ · 설명 · ‘회수 사유 *’ · 사유가 비면 [회수] 비활성', async () => {
    const dlg = await openWithdraw(p);
    await expect(dlg.locator('#wd-t')).toHaveText(`확정 신청 회수 · ${docId}`);
    await expect(dlg.locator('#wd-desc')).toHaveText(`${docId} 결재가 취소되고, 이 업무 영역의 잠금이 풀려 모든 접속자가 다시 편집할 수 있습니다.`);
    await expect(dlg.getByText('회수 사유 *')).toBeVisible();
    await expect(dlg.locator('#wd-why')).toHaveValue('');
    await expect(dlg.locator('#wd-go')).toBeDisabled();
    await dlg.locator('#wd-why').fill('사유');
    await expect(dlg.locator('#wd-go')).toBeEnabled();
    await dlg.locator('#wd-why').fill('');
    await expect(dlg.locator('#wd-go')).toBeDisabled();
  });

  test('[BH-model-368] [회수] — 이미 결재가 끝났거나 내 신청이 아님 → 토스트 ‘회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다’', async ({ browser }) => {
    // 창을 연 뒤 다른 탭에서 먼저 회수(API — 상태 바뀜)
    const dlg = await openWithdraw(p);
    await dlg.locator('#wd-why').fill('늦은 회수');
    const d = await p.request.get(`/api/v1/approvals/${docId}`);
    const rev = ((await d.json()) as { rev: number }).rev;
    const first = await p.request.post(`/api/v1/approvals/${docId}/withdraw`, { headers: { 'If-Match': String(rev) }, data: { why: '다른 탭 회수' } });
    expect(first.status(), `다른 탭 회수 — ${await first.text()}`).toBe(200);
    await dlg.locator('#wd-go').click();
    await expect(toast(p)).toContainText('회수할 수 있는 신청이 아닙니다 — 상태가 바뀌었을 수 있습니다');
    // 다음 시험(367)을 위해 다시 신청(화면)
    await openModel(p, area, '&check=1');
    // 회수 직후 다시 연 화면 — 흐리게면 그 이유를 실패 메시지에 남긴다(F-1280: G6에서 [확정 신청 계속]이 10초 넘게 흐렸음)
    const go = p.locator('#pn-check #ck-go');
    await expect
      .poll(
        async () => {
          if ((await go.getAttribute('aria-disabled')) !== 'true') return '누를 수 있음';
          // 흐린 이유 + 서버 판정 투영 머리(F-1280 — 판정을 기다리는 중인지 · 투영이 멈췄는지)
          const h = await p.request.get(`/api/v1/areas/${area}/versions/1/std-align?limit=1`);
          return `흐림: ${await p.locator('#ck-go-why').textContent()} · 투영 ${h.status()} ${JSON.stringify(((await h.json()) as { head?: unknown }).head ?? null)}`;
        },
        { message: '회수 뒤 [확정 신청 계속]', timeout: 30_000 },
      )
      .toBe('누를 수 있음');
    await go.click();
    await p.locator('#pn-confirm #cf-why').fill('회수 시험 재신청');
    const [res] = await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST' && /\/submit$/.test(new URL(r.url()).pathname)), p.locator('#pn-confirm #cf-go').click()]);
    expect(res.status(), await res.text()).toBe(201);
    docId = ((await res.json()) as { docId: string }).docId;
    void browser;
  });

  test('[BH-model-367] 사유 입력 후 [회수] — 문서 회수(이력에 사유) · 다시 열려 편집 가능 · 알림 ‘<문서> 확정 신청을 회수했습니다 — 다시 편집할 수 있습니다’', async () => {
    const dlg = await openWithdraw(p);
    await dlg.locator('#wd-why').fill('G6B05 회수 사유');
    await dlg.locator('#wd-go').click();
    await expect(toast(p)).toContainText(`${docId} 확정 신청을 회수했습니다 — 다시 편집할 수 있습니다`);
    await expect(p.getByRole('dialog')).toHaveCount(0);
    expect((await versions(p, area)).find((x) => x.ver === 1)?.state, '다시 작업 중').toBe('edit');
    const d = (await (await p.request.get(`/api/v1/approvals/${docId}`)).json()) as { step: string; history: Array<{ act: string; why: string }> };
    expect(d.step, '문서 = 회수 상태').toBe('withdrawn');
    const wd = d.history.filter((h) => h.act === 'withdraw');
    expect(wd.length, '회수 이력 항목 1건').toBe(1);
    expect(wd[0]!.why, '회수 이력의 사유').toBe('G6B05 회수 사유');
    await expect(p.locator('#confirm-btn')).toHaveText(/확정 신청/);
  });
});

// ═════════════ 5. 표 보기(BH-model-369 ~ 383) ═════════════
test.describe('표 보기', () => {
  let area = '';
  let p: Page;
  const E = { a: `e-ga-${RUN}`, b: `e-gb-${RUN}`, big: `e-gbig-${RUN}` };
  const bulkId = (n: number) => `a-bulk-${RUN}-${n}`;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea(`G6B05 표 ${RUN}`);
    p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await seedDoc(p, area, (d) => {
      // 표준 속성 = 사전 용어로 연결한 속성(s ok + term — 모델 화면에서 용어로 넣은 것과 같음). 이름만 같고 연결이 없으면 서버 판정은 okapply(용어 적용 필요 · 미준수)라 ‘표준 속성’ 전제가 깨진다(G6F35)
      const pk = addEntity(d, {
        id: E.a, name: '고객', phys: 'TB_CUST', desc: '고객 정보 시험',
        attrs: [
          { name: '고객번호', phys: 'CUST_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true, desc: '고객 번호 시험', s: 'ok', term: 'T-C01120' },
          { name: '고객명', phys: 'CUST_NM', type: 'VARCHAR2', len: 100, desc: '고객 이름 시험', s: 'ok', term: 'T-C01119' },
          { name: '고객전화', phys: 'CUST_TEL', type: 'VARCHAR2', len: 20, desc: '고객 전화 시험' },
        ],
      });
      void pk;
      addEntity(d, { id: E.b, name: '주문', phys: 'TB_ORDR', desc: '주문 정보 시험', attrs: [{ name: '주문번호', phys: 'ORDR_NO', type: 'VARCHAR2', len: 10, pk: true, nn: true, desc: '주문 번호 시험', s: 'ok', term: 'T-C09889' }, { name: '주문고객메모', phys: 'ORDR_MEMO', type: 'VARCHAR2', len: 100, desc: '메모 시험' }] });
      // 300행 초과(표시 행 제한)
      addEntity(d, { id: E.big, name: '대량', phys: 'TB_BULK', desc: '대량 속성 시험', attrs: Array.from({ length: 320 }, (_, i) => ({ id: bulkId(i + 1), name: `대량속성${String(i + 1).padStart(3, '0')}`, phys: `BULK_${i + 1}`, type: 'VARCHAR2', len: 10, desc: '대량 속성 시험 설명' })) });
    });
  });

  const grid = (pg: Page) => pg.getByRole('region', { name: '속성 표 보기' }).or(pg.locator('#grid'));
  async function openGrid(pg: Page): Promise<Locator> {
    await openModel(pg, area);
    await pg.locator('#b-grid').click();
    const g = grid(pg);
    await expect(g).toBeVisible();
    return g;
  }

  test('[BH-model-369][BH-model-370] [표] · Ctrl+F — ‘속성 표 보기’가 열리고(사전 패널 접힘 · 확대 막대 숨김) 찾기 칸 포커스 · Esc · [다이어그램으로 (Esc)] · [다이어그램]으로 닫으면 포커스 복귀', async () => {
    await openModel(p, area);
    const side = p.locator('#side'), zoom = p.locator('.cv-zoom').first(), band = p.locator('#cv-banner');
    // 열기 전: 왼쪽 열 [사전] 탭을 연다(접혀 있으면 펼침 — B01 openDict와 같은 방식)
    await expect(p.locator('#lt-d')).toBeAttached({ timeout: 30_000 });
    if ((await p.locator('#tr-col').getAttribute('aria-expanded')) === 'false') await p.locator('#tr-exp').click();
    await p.locator('#lt-d').click();
    await expect(side, '사전 패널이 열린 상태에서 시작').toBeVisible();
    await expect(zoom).toBeVisible();
    const bandShown = await band.isVisible();
    const btn = p.locator('#b-grid');
    await btn.focus();
    await btn.click();
    const g = grid(p);
    await expect(g).toBeVisible();
    await expect(p.locator('#g-find')).toBeFocused();
    // 369: 표가 캔버스를 덮고 사전 패널 접힘 · 안내 띠 · 확대 막대 숨김
    await expect(side, '사전 패널 접힘').toBeHidden();
    await expect(zoom, '확대 막대 숨김').toBeHidden();
    await expect(band, '안내 띠 숨김').toBeHidden();
    // 370: Esc → 닫히고 사전 패널 상태 복원 · 열기 전 위치로 포커스
    await p.keyboard.press('Escape');
    await expect(grid(p)).toHaveCount(0);
    await expect(side, '사전 패널 상태 복원(열림)').toBeVisible();
    await expect(zoom).toBeVisible();
    if (bandShown) await expect(band).toBeVisible();
    // 열기 전 위치가 보기 전환(#vw) 안의 [표]면 [다이어그램]으로(목업 model.html 1592 — !gridFrom.closest('#vw') 아니면 #vw [data-v="erd"])
    await expect(p.locator('#vw [data-v="erd"]')).toBeFocused();
    // Ctrl+F로 열기
    await p.locator('#cv').click({ position: { x: 50, y: 50 } });
    await p.keyboard.press('Control+f');
    await expect(grid(p)).toBeVisible();
    await expect(p.locator('#g-find')).toBeFocused();
    // [다이어그램으로 (Esc)]
    await p.getByRole('button', { name: '다이어그램으로 (Esc)' }).click();
    await expect(grid(p)).toHaveCount(0);
    // [다이어그램]
    await btn.click();
    await expect(grid(p)).toBeVisible();
    await p.locator('[data-v="erd"]').click();
    await expect(grid(p)).toHaveCount(0);
  });

  test('[BH-model-371][BH-model-375] 표 열림 — 열(선택 · 상태 · 엔터티 · 속성명(PK #) · 물리명 · 타입 · 필수 · 보안) · 개수 · 300행만 그리고 [다음 <n>개 보기]', async () => {
    const g = await openGrid(p);
    const heads = (await g.locator('thead th').allTextContents()).map((s) => s.trim()).filter(Boolean);
    for (const h of ['상태', '엔터티', '속성명', '물리명', '타입', '필수', '보안']) expect(heads.join('|'), `열 ${h}`).toContain(h);
    await expect(p.locator('#g-count')).toHaveText(/^325개( · .+)?$/);
    // PK 표시 — 목업 model.html 1577: 속성명 칸 앞에 ‘PK’ 글자(<span class="kc">PK</span>)
    await expect(g.locator('tbody tr', { hasText: 'CUST_NO' })).toContainText('PK');
    await expect(g.locator('tbody tr', { hasText: 'CUST_NM' }).first(), 'PK 아닌 행은 ‘PK’ 없음').not.toContainText('PK');
    // 375: 300행만 + [다음 25개 보기] · ‘남은 25개 · 찾기나 거르기로 좁히면 빠릅니다’
    await expect(g.locator('tbody tr[data-a]')).toHaveCount(300);
    await expect(g).toContainText('남은 25개 · 찾기나 거르기로 좁히면 빠릅니다');
    await g.getByRole('button', { name: '다음 25개 보기' }).click();
    await expect(g.locator('tbody tr[data-a]')).toHaveCount(325);
  });

  test('[BH-model-372] 거르기 칩 — 그 조건의 속성만 보이고 칩이 눌림 표시 · 표시 행 수 300으로 초기화', async () => {
    const g = await openGrid(p);
    const rows = g.locator('tbody tr[data-a]');
    // 300행을 넘겨 표시해 둔다
    await g.getByRole('button', { name: /다음 \d+개 보기/ }).click();
    await expect(rows).toHaveCount(325);
    const bad = g.locator('[data-gf="bad"]');
    await expect(bad, '‘미준수 속성’ 칩 사용 가능').toBeEnabled();
    await expect(bad).not.toHaveAttribute('aria-disabled', 'true');
    await bad.click();
    await expect(bad).toHaveAttribute('aria-pressed', 'true');
    // 맞는 행만 — 미준수(사전에 없는 이름 ‘대량속성…’)는 보이고, 표준 용어 이름(고객번호 · 고객명 · 주문번호)은 안 보임
    await expect(rows.filter({ hasText: '대량속성001' })).toHaveCount(1);
    for (const ok of ['CUST_NO', 'CUST_NM', 'ORDR_NO']) await expect(rows.filter({ hasText: ok }), `표준 속성 ${ok} 숨김`).toHaveCount(0);
    await expect(p.locator('#g-count')).toHaveText(/^\d+개 \/ 전체 325개( · .+)?$/);
    // 칩을 바꾸면 표시 한도 300으로
    await g.locator('[data-gf="all"]').first().click();
    await expect(g.locator('[data-gf="all"]').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(rows, '표시 행 수 300으로 초기화').toHaveCount(300);
  });

  test('[BH-model-373][BH-model-374] 찾기 — 논리명에 든 행만 · 맞는 글자 강조 · ‘찾은 행 <n>건’ · 없으면 ‘조건에 맞는 속성이 없습니다.’ + [거르기 해제]', async () => {
    const g = await openGrid(p);
    await p.locator('#g-find').fill('고객');
    await expect(g.locator('tbody tr[data-a]')).toHaveCount(4);
    await expect(g.locator('tbody mark').first()).toHaveText('고객');
    await expect(p.locator('#g-hits')).toContainText(/찾은 행 4건/);
    await p.locator('#g-find').fill('없는말ZZ');
    await expect(g).toContainText('조건에 맞는 속성이 없습니다.');
    await g.getByRole('button', { name: '거르기 해제' }).click();
    await expect(g.locator('tbody tr[data-a]').first()).toBeVisible();
  });

  test('[BH-model-376][BH-model-377] [바꾸기…] — ‘바꿀 말’ 칸 · [보이는 행 논리명 바꾸기](찾은 행 · 바꿀 말이 있어야 활성) → 토스트 ‘보이는 행 <n>건에서 ‘<찾기>’ → ‘<바꿀 말>’로 바꿨습니다(숨긴 행은 그대로) — 표준 매칭을 다시 확인합니다’ + [실행 취소]', async () => {
    const g = await openGrid(p);
    await g.getByRole('button', { name: /바꾸기/ }).first().click();
    const rep = p.getByRole('textbox', { name: '바꿀 말' });
    await expect(rep).toBeVisible();
    const go = p.getByRole('button', { name: '보이는 행 논리명 바꾸기' });
    await expect(go).toBeDisabled();
    // ‘대량속성’ = 320행 중 300행만 보임(나머지 20행은 숨긴 행)
    await p.locator('#g-find').fill('대량속성');
    await expect(go).toBeDisabled();
    await rep.fill('대량항목');
    await expect(go).toBeEnabled();
    await go.click();
    await expect(toast(p)).toContainText('보이는 행 300건에서 ‘대량속성’ → ‘대량항목’로 바꿨습니다(숨긴 행은 그대로) — 표준 매칭을 다시 확인합니다');
    await expect(toast(p).getByRole('button', { name: '실행 취소' })).toBeVisible();
    // 바뀐 논리명 · 표준 상태(조합 가능으로) · 숨긴 행은 그대로 — 서버 문서
    await expect.poll(async () => { const a = await readAttr(p, area, E.big, bulkId(1)); return a && { name: a.name, s: a.s }; }, { timeout: 10_000 }).toEqual({ name: '대량항목001', s: 'comb' });
    const hidden = await readAttr(p, area, E.big, bulkId(320));
    expect(hidden?.name, '숨긴 행(301번째 이후)은 그대로').toBe('대량속성320');
    await toast(p).getByRole('button', { name: '실행 취소' }).click();
    await expect.poll(async () => (await readAttr(p, area, E.big, bulkId(1)))?.name, { timeout: 10_000 }).toBe('대량속성001');
  });

  test('[BH-model-378][BH-model-379][BH-model-381] 확인란 — 행 선택 · 일괄 편집 줄(‘표시된 선택 <n>’ · 도메인 · 필수 · 표준 목록 · [선택 해제] · [표시된 <n>개 적용]) · 머리 확인란 모두/일부(중간) · 바꿀 항목 없이 적용 → ‘바꿀 항목을 고르세요’', async () => {
    const g = await openGrid(p);
    await p.locator('#g-find').fill('고객');
    const rows = g.locator('tbody tr[data-a]');
    await expect(rows).toHaveCount(4);
    await rows.nth(0).locator('input[type="checkbox"]').check();
    // 379: 일괄 편집 줄
    await expect(g).toContainText('표시된 선택 1');
    await expect(p.getByRole('combobox', { name: '도메인' })).toBeVisible();
    await expect(p.getByRole('combobox', { name: '필수' })).toBeVisible();
    await expect(p.getByRole('combobox', { name: '표준' })).toBeVisible();
    await expect(p.getByRole('button', { name: '선택 해제' })).toBeVisible();
    await expect(p.getByRole('button', { name: '표시된 1개 적용' })).toBeEnabled();
    // 378: 머리 확인란 — 일부만이면 중간 표시 · 누르면 보이는 행 모두
    const all = p.locator('#g-all');
    expect(await all.evaluate((el) => (el as HTMLInputElement).indeterminate), '일부 선택 = 중간 표시').toBe(true);
    await all.check();
    for (let i = 0; i < 4; i++) await expect(rows.nth(i).locator('input[type="checkbox"]')).toBeChecked();
    await expect(g).toContainText('표시된 선택 4');
    // 찾기를 바꿔 선택한 행을 숨겨도 선택은 그 속성을 따라감 — 숨겨진 선택
    await p.locator('#g-find').fill('주문');
    await expect(g).toContainText(/숨겨진 선택 \d+/);
    await p.locator('#g-find').fill('고객');
    await expect(g).toContainText('표시된 선택 4');
    // 381: 바꿀 항목 없이 적용
    await p.getByRole('button', { name: '표시된 4개 적용' }).click();
    await expect(toast(p)).toContainText('바꿀 항목을 고르세요');
    await all.uncheck();
    await expect(rows.nth(0).locator('input[type="checkbox"]')).not.toBeChecked();
  });

  test('[BH-model-382] 비대상 사유 없이 적용 — 위험 토스트 ‘비대상 사유를 입력하세요 — 확정 결재에서 DA가 검토합니다’ · 사유 칸 포커스', async () => {
    const g = await openGrid(p);
    await p.locator('#g-find').fill('고객명');
    await g.locator('tbody tr[data-a]').first().locator('input[type="checkbox"]').check();
    await p.getByRole('combobox', { name: '표준' }).selectOption({ label: '비대상' });
    await p.getByRole('button', { name: '표시된 1개 적용' }).click();
    await expect(toast(p)).toContainText('비대상 사유를 입력하세요 — 확정 결재에서 DA가 검토합니다'); // 목업 1613(동작 문장과 다르면 목업 우선)
    await expect(p.getByRole('textbox', { name: /사유/ })).toBeFocused();
  });

  test('[BH-model-383] [표시된 <n>개 적용] — 필수 적용 · 선택에서 뺌 · 토스트 ‘<n>개 속성에 일괄 적용했습니다(<이름 3개> 외 <n>개)’ + [실행 취소]', async () => {
    const g = await openGrid(p);
    await p.locator('#g-find').fill('대량속성00');
    const rows = g.locator('tbody tr[data-a]');
    await expect(rows).toHaveCount(9);
    await p.locator('#g-all').check();
    await p.getByRole('combobox', { name: '필수' }).selectOption({ label: '예' });
    await p.getByRole('button', { name: '표시된 9개 적용' }).click();
    await expect(toast(p)).toContainText(/9개 속성에 일괄 적용했습니다\(대량\.대량속성00\d, 대량\.대량속성00\d, 대량\.대량속성00\d 외 6개\)/);
    await expect(toast(p).getByRole('button', { name: '실행 취소' })).toBeVisible();
    // 9행 모두 선택에서 빠지고 필수 = 예(화면 · 서버 문서)
    for (let i = 0; i < 9; i++) await expect(rows.nth(i).locator('input[type="checkbox"]')).not.toBeChecked();
    await expect.poll(async () => {
      const out: unknown[] = [];
      for (let n = 1; n <= 9; n++) out.push((await readAttr(p, area, E.big, bulkId(n)))?.nn ?? null);
      return out;
    }, { timeout: 15_000 }).toEqual(Array(9).fill(true));
    // 대상 밖(010)은 그대로
    expect((await readAttr(p, area, E.big, bulkId(10)))?.nn, '대상 밖 행은 그대로').toBe(false);
  });
});
