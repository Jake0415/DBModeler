// P3 추적 채우기(T-P3-029 · F-837) — P1 ~ P2 모델 · DDL · 가져오기 행 중 ‘시험 없음’ · ‘단위 시험만’이던 행의 E2E.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/model.json · ddl.json · import-excel.json 행 문장 +
//   docs/ux/mockups/model.html 26(#mi-export) · 36 ~ 44(#expmenu · #ex-scope · #ex-fmt · #ex-official) · 45(#confirm-btn) · 53(후보 대기 #c-cand) ·
//   60 ~ 69(사전 패널 #dict-q · #dict-cand) · 1326 ~ 1332(검증 패널 한 번에 처리) · 1417 · 1458(정의 한 번에 입력 · 값 고르기) ·
//   assets/app.js 3647 · 3896(단축키 도움말 ‘한 글자 단축키(V·E·R·M)’ #kb-single · dbm-single-keys).
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), 모델 내용은 tmod 세션의 공동 편집(collab WS) 쓰기 또는 화면(DB 직접 쓰기 없음).
//   이름에 ‘P3COV <RUN>’을 붙인다. DB는 이 파일 시작 때 시드로 다시 만든다(resetScenarioBeforeAll — 끝나면 정리됨).
// 제품에 그 동작이 없어 실패하는 시험은 단언을 그대로 두고 test.fixme + ‘F-837 제품 결함: …’(D-091 — 단언 약화 금지).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { addAttr, addEntity, addRelation, addView, attrsOf, liveItems, physBasisOf, transactAtomic, viewsMap, type AttrInput, type EntityInput } from '../../packages/model-doc/src/index';
import { DEFAULT_TYPE_RULES } from '../../packages/domain/src/catalog';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { expandTreeFolders } from '../fixtures/tree';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = 'ERP';
const OTHER = 'P3CV';
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
const pages: Page[] = [];
/**
 * 테스트 안에서 연 페이지 — 그 테스트가 끝나면 닫는다(G6 P6 1회차 붕괴: 파일 끝까지 모델 화면 수십 개가 열린 채 쌓여
 * 렌더러 · 작업 프로세스가 죽었다 — p3cov:972 Target crashed). beforeAll에서 연 공용 페이지만 파일 끝(afterAll)에 닫는다.
 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('테스트에서 연 컨텍스트 닫기', async () => {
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

test.beforeAll('준비 — collab · tadm API · 시스템 ERP · 다른 시스템', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  for (const [code, name, schema] of [[SYS, '통합ERP', 'erp'], [OTHER, `P3COV 다른시스템 ${RUN}`, 'p3cv']] as const) {
    if ((await adm.get(`/api/v1/systems/${code}`)).ok()) continue;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema } });
    expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
  }
});

/* ───────── 도우미 ───────── */
async function mkArea(name: string, sys = SYS): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${sys}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `P3COV ${name} ${RUN}` } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
async function editVer(p: Page, area: string): Promise<number> {
  const r = await p.request.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  const v = ((await r.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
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
/** 서버본 — 새 공동 편집 접속이 받은 문서(edit 버전은 …/snapshot API가 404 — collab-permissions serverItems와 같은 방법). 반영 순번 알림까지 기다린다 */
async function serverItems(p: Page, area: string) {
  const ver = await editVer(p, area);
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    await waitUntil(() => ws.of('seq').length > 0, 15_000, '서버본 반영 순번');
    return liveItems(ws.doc);
  } finally {
    ws.destroy();
  }
}
/** 편집자가 작업본을 열어 물리 기준이 잡힐 때까지(목업 2764) */
async function waitBasis(p: Page, area: string): Promise<void> {
  const has = async () => {
    const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${await editVer(p, area)}`, sid: await sidOf(p.context()) });
    try {
      return !!physBasisOf(ws.doc);
    } finally {
      ws.destroy();
    }
  };
  await expect.poll(has, { timeout: 20_000, message: '물리 기준 잡힘' }).toBe(true);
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
/** 접혀 있는 왼쪽 열(모델 트리)을 펼친다 */
async function openTree(p: Page): Promise<void> {
  const exp = p.locator('#tr-exp');
  if (await exp.isVisible()) await exp.click();
  await expect(p.locator('#tr-obj')).toBeVisible();
}
async function openModel(p: Page, area: string, q = ''): Promise<void> {
  await p.goto(`/model?area=${area}${q}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
async function openDdl(p: Page, query: string): Promise<void> {
  await p.goto(`/ddl?${query}`);
  await expect(p.getByRole('heading', { name: 'DDL 출력', exact: true })).toBeAttached({ timeout: 20_000 });
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
}
async function openDict(p: Page): Promise<void> {
  if ((await p.locator('#tr-col').getAttribute('aria-expanded')) === 'false') await p.locator('#tr-exp').click();
  await p.locator('#lt-d').click();
  await expect(p.locator('#dict-q')).toBeVisible();
}
const toast = (p: Page, t: string | RegExp): Locator => p.locator('#toasts .toast').filter({ hasText: t }).last();
const node = (p: Page, eid: string): Locator => p.locator(`#cv [id="n-${eid}"]`);
async function selectEntity(p: Page, id: string): Promise<void> {
  const n = node(p, id);
  await expect(n, `엔터티 ${id} 그려짐`).toBeVisible({ timeout: 20_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await expect(p.locator('#rp')).toBeVisible();
}
/** 관계 만들기 — 키보드 경로(BH-model-203 · 205): 부모 선택 → R → 종류(1 비식별) → 자식 고르기 */
async function linkNonId(p: Page, from: string, toName: string): Promise<void> {
  await selectEntity(p, from);
  await node(p, from).focus();
  await p.keyboard.press('r');
  const dlg = p.locator('#cpick');
  await expect(dlg).toBeVisible();
  await p.keyboard.press('1');
  await dlg.getByRole('option', { name: toName, exact: true }).click();
}
async function moreMenu(p: Page): Promise<Locator> {
  await p.getByRole('button', { name: '더 보기' }).first().click();
  const m = p.getByRole('menu', { name: '더 보기' });
  await expect(m).toBeVisible();
  return m;
}
/** 막음 0 — 엔터티 둘(정의 · 설명 · PK · 관계)을 확정 신청할 수 있게(g6b07-b cleanModel과 같은 꼴) */
function cleanModel(d: Y.Doc, k: string): void {
  const p = `e-${k}p-${RUN}`, c = `e-${k}c-${RUN}`;
  const X = { s: 'ex' as const, exReason: 'P3COV 시험 — 표준 예외' };
  seedEntities(d, [
    { id: p, name: `${k}부모`, phys: `${k}_PRNT`, desc: `${k} 부모 정보를 관리한다`, attrs: [A(`a-${k}p1`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { pk: true, nn: true, ...X })] },
    { id: c, name: `${k}자식`, phys: `${k}_CHLD`, desc: `${k} 자식 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}자식번호`, `${k}_CHLD_NO`, 'V', 10, { pk: true, nn: true, ...X }), A(`a-${k}c2`, `${k}부모번호`, `${k}_PRNT_NO`, 'V', 10, { nn: true, ...X })] },
  ]);
  addRelation(d, { id: `r-${k}-${RUN}`, from: p, to: c, kind: 'nonid', name: '가지다', card: '0n', opt: 'must', fk: [{ child: `a-${k}c2`, parent: `a-${k}p1` }] });
}
/** 확정 신청 API(신청자 세션) — 저장 순번을 모르면 0으로 보내고 409 frozenSeq면 그 순번으로 다시. docId */
async function submitApi(req: APIRequestContext, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const vr = await req.get(`/api/v1/areas/${area}/versions`);
    const v = ((await vr.json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items.find((x) => x.state === 'edit')!;
    return req.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
/** 결재선 끝까지 승인(DA → 업무 검토 → 최종) */
async function approveAllModel(req: APIRequestContext, docId: string): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const dd = (await (await req.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; step: string };
    if (dd.step === 'done') return;
    const who = dd.step === 'da' ? 'tda' : dd.step === 'biz' ? 'tbiz' : 'town';
    const api = await apiAs(BASE, who);
    try {
      const r = await api.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(dd.rev) }, data: { why: 'P3COV 승인' } });
      expect(r.status(), `${who} 승인(${dd.step}) — ${await r.text()}`).toBe(200);
    } finally {
      await api.dispose();
    }
  }
  throw new Error('결재가 끝나지 않음');
}
/** 고객 · 주문 두 엔터티(관계 없음) — 한 영역 공용 */
function custOrd(d: Y.Doc, k: string): { c: string; o: string } {
  const c = `e-${k}c-${RUN}`, o = `e-${k}o-${RUN}`;
  seedEntities(d, [
    { id: c, name: `${k}고객`, phys: `${k}_CUST`, desc: `${k} 고객 정보를 관리한다`, attrs: [A(`a-${k}c1`, `${k}고객번호`, `${k}_CUST_NO`, 'V', 10, { pk: true, nn: true })] },
    { id: o, name: `${k}주문`, phys: `${k}_ORD`, desc: `${k} 주문 정보를 관리한다`, attrs: [A(`a-${k}o1`, `${k}주문번호`, `${k}_ORD_NO`, 'V', 12, { pk: true, nn: true })] },
  ]);
  return { c, o };
}

/* ═════════════ 1. DDL — 담당 시스템 밖 모델러 · 작업본 미리보기 ═════════════ */
test.describe('DDL 출력', () => {
  test('[BH-ddl-024] 담당 시스템 밖 모델러(tmodin — 다른 시스템 영역) — [내려받기 .sql] 흐리게 + 이유 ‘담당 시스템의 DDL만 내려받을 수 있습니다’ · 복사는 됨', async ({ browser }) => {
    test.setTimeout(300_000);
    // 내려받기 이유는 기준 먼저(작업본 = ‘승인된 확정본만’ — 목업 ddl 154 ~ 155) — 확정본이 있는 ERP 영역을 만들고 tmodin의 담당 시스템을 다른 시스템으로 바꾼다(파일 끝 DB 복원)
    const area = await mkArea('DDL담당밖');
    const mod = await newPage(browser, 'tmod');
    await seedDoc(mod, area, (d) => cleanModel(d, 'DO'));
    await approveAllModel(mod.request, await submitApi(mod.request, area, 'P3COV DDL 담당 밖 확정'));
    const r = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: [OTHER] } });
    expect(r.status(), `tmodin 담당 시스템 바꾸기 — ${await r.text()}`).toBe(200);
    try {
    const p = await newPage(browser, 'tmodin');
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    await openDdl(p, `area=${area}`);
    const dl = p.locator('#dl');
    const WHY = '담당 시스템의 DDL만 내려받을 수 있습니다';
    await expect(dl).toHaveAttribute('aria-disabled', 'true');
    // 툴팁(목업 ddl 311 — $('dl').title = dlWhy()) = 이유 문구 그대로 · 패널 아래 이유 줄
    await expect(dl, '내려받기 툴팁 = 이유').toHaveAttribute('title', WHY);
    await expect(p.locator('#dl-why')).toContainText(WHY);
    // 미리보기 = 준비한 확정본의 테이블 · 열(cleanModel DO — 부모 DO_PRNT(DO_PRNT_NO) · 자식 DO_CHLD(DO_CHLD_NO · DO_PRNT_NO))
    const sql = p.locator('#sql');
    await expect(sql).toBeVisible();
    await expect(sql).toContainText(/CREATE TABLE\s+\S*DO_PRNT\b/);
    await expect(sql).toContainText(/CREATE TABLE\s+\S*DO_CHLD\b/);
    // 열 이름은 각 CREATE TABLE 본문 안에서 확인(F-922) — 부모 본문에 DO_PRNT_NO, 자식 본문에 DO_CHLD_NO · DO_PRNT_NO
    const ddlText = await sql.locator('.ln').evaluateAll((ls) => ls.map((l) => { const c = l.cloneNode(true) as HTMLElement; c.querySelector('i')?.remove(); return c.textContent ?? ''; }).join('\n'));
    const body = (tbl: string) => {
      const m = new RegExp(`CREATE TABLE\\s+\\S*\\b${tbl}\\b[^;]*;`).exec(ddlText);
      return m ? m[0] : '';
    };
    const prntBody = body('DO_PRNT'), chldBody = body('DO_CHLD');
    expect(prntBody, '부모 CREATE TABLE 본문 있음').not.toBe('');
    expect(chldBody, '자식 CREATE TABLE 본문 있음').not.toBe('');
    // F-933: 열 줄 형식(목업 ddl.html 287 ~ 291 — `  <열 이름><공백><자료형>`) — 줄 시작 열 이름 + 자료형을 함께.
    // 자료형은 시험 시스템의 DBMS로 정확히(TP3037-03): 준비(beforeAll)의 Oracle 설정 확인 → 논리 V 10 = Oracle 규칙 VARCHAR2(n)(packages/domain catalog.ts ORACLE_RULES)
    const sysInfo = await adm!.get(`/api/v1/systems/${SYS}`);
    expect(sysInfo.status(), `시스템 ${SYS} 읽기`).toBe(200);
    expect(((await sysInfo.json()) as { dbms: string }).dbms, `시험 시스템 ${SYS} DBMS`).toBe('Oracle');
    const vType = DEFAULT_TYPE_RULES.Oracle.V[0].t.replace('(n)', '(10)');
    expect(vType, 'Oracle 논리 V 10 = VARCHAR2(10)').toBe('VARCHAR2(10)');
    const col = (name: string) => new RegExp(`^\\s+${name}\\s+${vType.replace(/[()]/g, '\\$&')}`, 'm');
    expect(prntBody, '부모 본문 열 줄 DO_PRNT_NO VARCHAR2(10)').toMatch(col('DO_PRNT_NO'));
    expect(chldBody, '자식 본문 열 줄 DO_CHLD_NO VARCHAR2(10)').toMatch(col('DO_CHLD_NO'));
    expect(chldBody, '자식 본문 열 줄 DO_PRNT_NO VARCHAR2(10)(FK 열)').toMatch(col('DO_PRNT_NO'));
    // 복사는 됨 — [복사]를 누르면 클립보드 = 미리보기 SQL(줄 번호 뺀 각 줄, 목업 sqlText 313) · 토스트 ‘SQL n줄을 클립보드에 복사했습니다’(목업 314)
    const copy = p.locator('#copy');
    await expect(copy).not.toHaveAttribute('aria-disabled', 'true');
    const preview = await sql.locator('.ln').evaluateAll((ls) => ls.map((l) => { const c = l.cloneNode(true) as HTMLElement; c.querySelector('i')?.remove(); return c.textContent ?? ''; }));
    expect(preview.length, '미리보기 줄 있음').toBeGreaterThan(2);
    await p.evaluate(() => navigator.clipboard.writeText(''));
    await copy.click();
    await expect(toast(p, `SQL ${preview.length}줄을 클립보드에 복사했습니다`)).toBeVisible();
    // Windows 시스템 클립보드는 읽을 때 줄바꿈을 CRLF로 돌려준다 — 줄바꿈만 맞추고 내용은 그대로 비교
    const clip = (await p.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
    expect(clip, '클립보드 = 미리보기 SQL').toBe(preview.join('\n'));
    // 눌러도 내려받지 않고 같은 이유
    let posted = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/ddl/download')) posted++;
    });
    await dl.click({ force: true });
    await expect(toast(p, WHY)).toBeVisible();
    expect(posted, '내려받기 요청 없음').toBe(0);
    } finally {
      await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: [SYS] } });
    }
  });

  test('[BH-ddl-042] 작업본 미리보기(?src=work) — 물리에 반영하지 않은 논리 변경 n건이면 경고 띠 ‘논리 변경 n건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다’ + [모델에서 반영](model.edit) · 머리 주석', async ({ browser }) => {
    const area = await mkArea('DDL작업본');
    const p = await newPage(browser, 'tmod');
    let ids = { c: '', o: '' };
    await seedDoc(p, area, (d) => (ids = custOrd(d, 'DS')));
    // 편집자가 모델을 열면 그때 내용이 물리 기준(목업 2764) — 그 뒤의 논리 변경이 ‘반영 전’
    await openModel(p, area);
    await waitBasis(p, area);
    await seedDoc(p, area, (d) => void attrsOf(d, ids.c)!.get('a-DSc1')!.set('len', 33));
    await openDdl(p, `area=${area}&src=work`);
    const band = p.locator('#sync-banner');
    await expect(band).toBeVisible();
    await expect(band).toContainText(/논리 변경 \d+건이 물리에 반영되지 않았습니다 — 이 DDL에는 빠져 있습니다/);
    await expect(band.getByRole('link', { name: '모델에서 반영' })).toHaveAttribute('href', new RegExp(`area=${area}.*mode=P`));
    await expect(p.locator('#sql')).toContainText('(마지막 [물리에 반영] 기준)');
  });

  test('[BH-ddl-044] 작업본 DDL — 논리에서 지웠지만 [물리에 반영] 전인 엔터티는 남고 ‘-- 논리에서 지움 — 물리에 반영 대기(반영하면 이 테이블이 빠집니다)’ 주석', async ({ browser }) => {
    const area = await mkArea('DDL지움대기');
    const p = await newPage(browser, 'tmod');
    const { o } = await (async () => {
      let ids = { c: '', o: '' };
      await seedDoc(p, area, (d) => (ids = custOrd(d, 'DW')));
      return ids;
    })();
    // 여는 순간의 내용이 물리 기준(목업 2764) — 그 뒤 논리 보기에서 지운다
    await openModel(p, area);
    await waitBasis(p, area);
    await selectEntity(p, o);
    await node(p, o).focus();
    await p.keyboard.press('Delete');
    await p.getByRole('dialog').getByRole('button', { name: /삭제/ }).last().click();
    await expect(node(p, o)).toHaveCount(0);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    await expect.poll(async () => (await serverItems(p, area)).entities.some((e) => e.id === o), { message: '지움이 서버에 저장됨' }).toBe(false);
    await openDdl(p, `area=${area}&src=work`);
    await expect(p.locator('#sql')).toContainText('DW_ORD');
    await expect(p.locator('#sql')).toContainText('-- DW_ORD DW주문 · 논리에서 지움 — 물리에 반영 대기(반영하면 이 테이블이 빠집니다)'); // 목업 ddl.html 268 — 테이블 주석 줄 끝
  });
});

/* ═════════════ 2. 머리 · 확정 신청 · 저장 상태 ═════════════ */
test.describe('머리 — 확정 신청 · 저장 상태', () => {
  test('[BH-model-055] 막음 0(정의 · PK · 관계를 갖춘 엔터티 둘)에서 머리 [확정 신청] 클릭 → 우측 ‘모델 확정 신청’ 패널', async ({ browser }) => {
    const area = await mkArea('확정신청');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => cleanModel(d, 'CF'));
    await openModel(p, area);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    const btn = p.locator('#confirm-btn');
    await expect(btn).toBeVisible();
    await expect(btn, `[확정 신청] 활성(이유: ${await btn.getAttribute('data-tip')})`).not.toHaveAttribute('aria-disabled', 'true');
    await btn.click();
    await expect(p.locator('#pn-confirm')).toBeVisible();
    await expect(p.locator('#pn-confirm #cf-t')).toHaveText('모델 확정 신청');
  });

  test('[BH-model-036] 중복 속성 해소 창이 열린 동안 저장하지 않고 상태 ‘저장 대기 · 중복 속성 확인 중’(서버본 그대로) — 취소하면 그대로 · 확정하면 관계와 FK를 한꺼번에 저장', async ({ browser }) => {
    const area = await mkArea('해소창저장');
    const p = await newPage(browser, 'tmod');
    const P = `e-up-${RUN}`, C = `e-uc-${RUN}`;
    await seedDoc(p, area, (d) =>
      seedEntities(d, [
        { id: P, name: '상품', phys: 'PRD', desc: '상품을 관리한다', attrs: [A('a-up1', '상품번호', 'PRD_NO', 'V', 10, { pk: true, nn: true })] },
        // 자식에 부모 키와 이름이 같은 속성 — 관계를 만들면 해소 창
        { id: C, name: '재고', phys: 'STCK', desc: '재고를 관리한다', attrs: [A('a-uc0', '재고번호', 'STCK_NO', 'V', 10, { pk: true, nn: true }), A('a-uc1', '상품번호', 'PRD_NO', 'V', 10)] },
      ]),
    );
    await openModel(p, area);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    // 기준 = 창을 열기 전 서버본(관계 목록 전체 · 자식 엔터티 속성 전체를 순서 그대로)
    const snap = (it: Awaited<ReturnType<typeof serverItems>>) => ({
      relations: it.relations,
      childAttrs: it.entities.find((e) => e.id === C)?.attrs ?? null,
    });
    const base = snap(await serverItems(p, area));
    expect(base.relations, '기준 — 관계 없음').toEqual([]);
    expect(base.childAttrs?.map((a) => [a.id, a.name, a.phys]), '기준 — 자식 속성(시드 그대로)').toEqual([['a-uc0', '재고번호', 'STCK_NO'], ['a-uc1', '상품번호', 'PRD_NO']]);
    await linkNonId(p, P, '재고');
    const dw = p.locator('#dw');
    await expect(dw).toBeVisible();
    await expect(p.locator('#savest')).toContainText('저장 대기 · 중복 속성 확인 중');
    // 창이 열린 동안 서버본은 그대로 — 관계 없음 · 자식 속성에 FK 없음(목업 model.html 860 holdSave)
    const fkOf = (it: Awaited<ReturnType<typeof serverItems>>) => it.relations.filter((r) => r.from === P && r.to === C);
    await p.waitForTimeout(1_500); // 편집 저장 주기(디바운스)보다 길게 — 열린 동안 쓰기가 나가지 않았음을 본다
    const open1 = await serverItems(p, area);
    // 창을 열기 전 기준과 완전히 같아야 한다 — 관계 목록 전체 · 자식 속성 전체(id · 이름 · phys · 순서 · 나머지 값)
    expect(fkOf(open1), '창이 열린 동안 — 서버본에 관계 없음').toEqual([]);
    expect(snap(open1), '창이 열린 동안 — 서버본 = 열기 전 기준(관계 · 자식 속성 전체)').toEqual(base);
    // 취소(Esc) → 아무것도 저장하지 않고 저장 상태로 돌아감(목업 970 close · cancel)
    await p.keyboard.press('Escape');
    await expect(dw).toHaveCount(0);
    await expect(p.locator('#savest')).not.toContainText('중복 속성 확인 중');
    await p.waitForTimeout(1_500); // 취소 뒤 늦게 나가는 쓰기(자식 속성만 저장 등)가 있으면 잡히도록 저장 주기보다 길게
    const cancel1 = await serverItems(p, area);
    expect(fkOf(cancel1), '취소 뒤 — 서버본에 관계 없음').toEqual([]);
    expect(snap(cancel1), '취소 뒤 — 서버본 = 열기 전 기준(관계 · 자식 속성 전체)').toEqual(base);
    // 창을 연 채 다른 편집(F-1770 · TP6404-01 · 02) — 먼저 부모를 옮겨 저장해 두고, 창이 열린 동안 [되돌리기]로 그 이동을 되돌린다
    const viewsOf = (it: Awaited<ReturnType<typeof serverItems>>) => JSON.stringify(it.views);
    const baseViews = viewsOf(cancel1);
    await selectEntity(p, P);
    await node(p, P).focus();
    await p.keyboard.press('Shift+ArrowRight');
    await expect.poll(async () => viewsOf(await serverItems(p, area)), { message: '부모 이동이 서버에 저장됨', timeout: 30_000 }).not.toBe(baseViews);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    const movedViews = viewsOf(await serverItems(p, area));
    // 다시 만들고 [확정 (Enter)] → 관계와 FK가 한 번에 저장(서버본에 둘 다 — 관계의 fk 짝이 부모 키 a-up1을 가리키고 그 자식 속성이 자식 엔터티에 있음)
    await linkNonId(p, P, '재고');
    await expect(dw).toBeVisible();
    await expect(p.locator('#b-undo')).not.toHaveAttribute('aria-disabled', 'true');
    await p.locator('#b-undo').click(); // 창이 열린 채 다른 편집(이동 되돌리기) — 쓰기는 막지 않음
    await expect(dw).toBeVisible();
    await expect(p.locator('#savest')).toContainText('저장 대기 · 중복 속성 확인 중');
    await p.waitForTimeout(1_500); // 저장 주기보다 길게 — 창이 열린 동안 그 편집이 나가지 않았음을 본다
    const open2 = await serverItems(p, area);
    expect(viewsOf(open2), '창이 열린 동안 — 다른 편집(되돌리기)도 서버에 저장하지 않음').toBe(movedViews);
    expect(fkOf(open2), '창이 열린 동안 — 서버본에 관계 없음').toEqual([]);
    await dw.getByRole('button', { name: '확정 (Enter)' }).click();
    await expect(dw).toHaveCount(0);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    const done = await serverItems(p, area);
    expect(viewsOf(done), '확정 뒤 — 창이 열린 동안의 다른 편집(되돌리기)도 저장됨').toBe(baseViews);
    const rel = fkOf(done);
    expect(rel.length, '확정 뒤 — 서버본에 관계 하나').toBe(1);
    expect(rel[0]!.fk.map((x) => x.parent), '확정 뒤 — 같은 관계에 FK 짝(부모 키 상품번호)').toEqual(['a-up1']);
    const child = done.entities.find((e) => e.id === C)!.attrs.find((a) => a.id === rel[0]!.fk[0]!.child);
    expect(child?.phys, '확정 뒤 — FK 자식 속성이 자식 엔터티에 있음').toBe('PRD_NO');
  });
});

/* ═════════════ 3. 참조 엔터티 — 고치기 · 자식 ═════════════ */
test.describe('참조 엔터티(다른 영역 원본)', () => {
  let area = '';
  let p: Page;
  const REF = `e-rf-${RUN}`, OWN = `e-ro-${RUN}`;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    const src = await mkArea('참조원본');
    area = await mkArea('참조대상');
    p = await newPage(browser, 'tmod');
    // 참조 가져오기 화면이 없어(BH-model-110 · 395 fixme) 참조 엔터티는 collab 쓰기(EntityRef { area, id, ver })로 만든다(g6b02 BH-model-157과 같은 방법)
    await seedDoc(p, area, (d) =>
      seedEntities(d, [
        { id: REF, name: '공통코드', phys: 'CMN_CD', desc: '공통코드를 관리한다', ref: { area: src, id: 'e-code', ver: 1 }, attrs: [A('a-rf1', '코드', 'CD', 'V', 10, { pk: true, nn: true })] },
        { id: OWN, name: '사원', phys: 'EMP', desc: '사원을 관리한다', attrs: [A('a-ro1', '사원번호', 'EMP_NO', 'V', 10, { pk: true, nn: true })] },
      ]),
    );
  });

  test('[BH-model-435] 참조 엔터티 고치기 시도(이름 · 속성 · 삭제 외 편집 — 제약·인덱스 탭 [+ 인덱스]) → 토스트 ‘‘공통코드’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다’ · 인덱스 안 생김', async () => {
    await openModel(p, area, '&mode=P');
    await selectEntity(p, REF);
    await p.locator('#rp').getByRole('tab', { name: '제약·인덱스' }).click();
    const rows = p.locator('#cons tr[data-kind="IX"]');
    await expect(rows).toHaveCount(0);
    await p.locator('#ix-add').click();
    // 문구는 목업 refGuard(550) 그대로 — 조사(‘은(는)’ · 자동 ‘는’) 차이는 F-911
    await expect(toast(p, '‘공통코드’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다')).toBeVisible();
    await expect(rows, '인덱스 안 생김').toHaveCount(0);
  });

  test('[BH-model-197] 관계 만들기 — 자식이 다른 영역의 참조 엔터티면 만들지 않고 토스트 ‘다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서 수정하세요’', async () => {
    await openModel(p, area);
    await expect(p.locator('#cv g[data-rel]')).toHaveCount(0);
    // 관계 도구(참조 엔터티를 고른 채 R — 자식 고르기 목록은 참조를 빼므로 도구로) → 부모 클릭 → 자식(참조) 클릭
    await selectEntity(p, REF);
    await p.locator('#cv').focus();
    await p.keyboard.press('r');
    await expect(p.locator('#cv')).toHaveClass(/\btool-rel\b/);
    await node(p, OWN).locator('.nh').click();
    await node(p, REF).locator('.nh').click();
    await expect(toast(p, '다른 영역에서 참조한 엔터티는 자식이 될 수 없습니다 — 원본 영역에서 수정하세요')).toBeVisible();
    await expect(p.locator('#cv g[data-rel]'), '관계 안 만들어짐').toHaveCount(0);
  });
});

/* ═════════════ 4. 캔버스 · 미니맵 · 단축키 · 관계선 숨기기 ═════════════ */
test.describe('캔버스 — 미니맵 · 한 글자 단축키 · 숨긴 관계선', () => {
  let area = '';
  let ids = { c: '', o: '' };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(180_000);
    area = await mkArea('캔버스');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => {
      ids = custOrd(d, 'CV');
      addRelation(d, { id: `r-cv-${RUN}`, from: ids.c, to: ids.o, kind: 'nonid', name: '주문하다', card: '0n', opt: 'may', fk: [] });
    });
  });

  test('[BH-model-237] 캔버스 폭이 900px보다 좁으면(넓은 작업 패널) 미니맵이 저절로 접히고 [미니맵] 툴팁 ‘캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기’', async ({ browser }) => {
    // 넓은 작업 패널 + 펼친 트리 — 캔버스 900px 미만
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await openTree(p);
    if (!(await p.locator('#cv-mini .react-flow__minimap').isVisible())) await p.getByRole('button', { name: /미니맵/ }).first().click();
    await selectEntity(p, ids.c);
    await p.locator('#rp-wide').click();
    const w = (await p.locator('#cv').boundingBox())!.width;
    expect(w, `전제 — 작업 패널을 연 캔버스 폭(${w}px)이 900px보다 좁음`).toBeLessThan(900);
    await expect(p.locator('#cv-mini .react-flow__minimap')).toBeHidden();
    await expect(p.locator('#mini-open')).toHaveAttribute('title', '캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기');
  });

  test('[BH-model-228] 단축키 도움말(?)에서 ‘한 글자 단축키(V·E·R·M)’를 끈 사용자 — 캔버스에서 E를 눌러도 엔터티 도구로 바뀌지 않음', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await p.locator('#cv').focus();
    await p.keyboard.press('Shift+?');
    const help = p.getByRole('dialog', { name: /단축키/ });
    await expect(help).toBeVisible();
    await help.getByLabel(/한 글자 단축키/).uncheck();
    // 창 머리 X와 아래 [닫기] 둘 다 ‘닫기’(목업 #mo-keys data-close 둘) — 아래 단추로
    await help.locator('.m-foot').getByRole('button', { name: '닫기' }).click();
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await expect(p.getByRole('button', { name: /엔터티/ }).first()).not.toHaveAttribute('aria-pressed', 'true');
  });

  test('[BH-model-190] 보기에서 숨긴 관계선 — 그 보기에서는 선이 그려지지 않음(관계와 FK는 그대로)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await openTree(p);
    await expect(p.locator('#cv g[data-rel]')).toHaveCount(1);
    const tree = p.getByRole('navigation', { name: '모델 트리' });
    await expandTreeFolders(p);
    await tree.getByRole('treeitem').filter({ hasText: '주문하다' }).first().click({ button: 'right' });
    await p.getByRole('menuitem', { name: '관계선만 숨기기' }).click();
    await expect(p.locator('#cv g[data-rel]')).toHaveCount(0);
    await expect(tree.getByRole('treeitem').filter({ hasText: '주문하다' }).first(), '관계는 그대로').toBeVisible();
  });
});

/* ═════════════ 5. 이미지 내보내기(ERD — T-P3-033) ═════════════ */
test.describe('이미지 내보내기(ERD)', () => {
  let area = '';
  test.beforeAll(async ({ browser }) => {
    area = await mkArea('내보내기');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => custOrd(d, 'EX'));
  });
  /** ⋯ ‘이미지로 내보내기’로 연다 — 머리 #b-export는 목업 model.css 135줄이 숨긴다(ERD P2-11 · T-P3-033 조정자 결정) */
  async function openExport(p: Page, a = area): Promise<Locator> {
    await openModel(p, a);
    await (await moreMenu(p)).getByRole('menuitem', { name: '이미지로 내보내기' }).click();
    const m = p.locator('#expmenu');
    await expect(m).toBeVisible();
    return m;
  }

  test('[BH-model-042] ⋯ 더 보기 ‘이미지로 내보내기’ → ⋯ 메뉴가 닫히고 내보내기 메뉴가 열림', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    const m = await moreMenu(p);
    await m.getByRole('menuitem', { name: '이미지로 내보내기' }).click();
    await expect(m).toBeHidden();
    await expect(p.locator('#expmenu')).toBeVisible();
  });

  test('[BH-model-046] [내보내기 ▾] — 열고 닫힘 · 메뉴 밖 클릭 · Esc · [취소]면 닫힘', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    let m = await openExport(p);
    await p.keyboard.press('Escape');
    await expect(m).toBeHidden();
    m = await openExport(p);
    await m.getByRole('button', { name: '취소' }).click();
    await expect(m).toBeHidden();
    m = await openExport(p);
    await p.locator('#cv').click({ position: { x: 5, y: 5 } });
    await expect(m).toBeHidden();
  });

  test('[BH-model-047] 범위(보이는 영역 · 전체) · 형식(PNG · SVG · PDF) — 누른 버튼 하나만 켜짐', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    await m.locator('#ex-scope').getByRole('button', { name: '전체' }).click();
    await expect(m.locator('#ex-scope button.on')).toHaveText(['전체']);
    await m.locator('#ex-fmt').getByRole('button', { name: 'SVG' }).click();
    await expect(m.locator('#ex-fmt button.on')).toHaveText(['SVG']);
  });

  test('[BH-model-049] 확정본이 없는 영역 — ‘공식 산출물’ 확인란 비활성 · 설명 ‘이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    await expect(m.locator('#ex-official')).toBeDisabled();
    await expect(m.locator('#ex-official-t')).toHaveText('이 업무 영역에는 아직 확정본이 없어 공식 산출물을 만들 수 없습니다');
  });

  test('[BH-model-050] [내보내기](out.export) — 메뉴 닫힘 · 토스트 ‘<범위> · <형식>로 내보냈습니다 — 통합ERP_<영역>_논리_ERD.png’ · 감사 ‘내려받기 — ERD’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const m = await openExport(p);
    const dl = p.waitForEvent('download');
    await m.locator('#ex-go').click();
    await expect(m).toBeHidden();
    expect((await dl).suggestedFilename()).toMatch(/_논리_ERD\.png$/);
    await expect(toast(p, /보이는 영역 · PNG로 내보냈습니다 — .+_논리_ERD\.png/)).toBeVisible();
    const r = await adm!.get(`/api/v1/audit/events?q=${encodeURIComponent('ERD')}&limit=50`);
    expect(((await r.json()) as { items: Array<{ act: string }> }).items.map((x) => x.act)).toContain('내려받기 — ERD');
  });

  test('[BH-model-051] [내보내기] — 담당 시스템이 아닌 모델러(tmodin · 다른 시스템 영역) → 내보내지 않고 ‘담당 시스템의 ERD만 내보낼 수 있습니다’', async ({ browser }) => {
    const other = await mkArea('내보내기담당밖', OTHER);
    const p = await newPage(browser, 'tmodin');
    await (await openExport(p, other)).locator('#ex-go').click();
    await expect(toast(p, '담당 시스템의 ERD만 내보낼 수 있습니다')).toBeVisible();
  });

  test('[BH-model-052] [내보내기] — 내보내기 역할 없음(tadm) → ‘ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tadm');
    await (await openExport(p)).locator('#ex-go').click();
    await expect(toast(p, 'ERD 내보내기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다')).toBeVisible();
  });
});

/* ═════════════ 6. 단어 후보 · 사전 패널(T-P3-203) · 표준 맞추기 결과 · 용어 신청 결과(제품에 없음) ═════════════ */
test.describe('단어 후보 · 표준 맞추기 · 용어 신청 결과', () => {
  let area = '';
  let ids = { c: '', o: '' };
  test.beforeAll(async ({ browser }) => {
    area = await mkArea('후보');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => (ids = custOrd(d, 'CD')));
  });

  test('[BH-model-067] 준수율 막대 ‘후보 대기 <n>’ 클릭 → candidates 화면(이 영역에서 나온 처리 대기 후보 수)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    const st = p.getByRole('link', { name: /후보 대기/ });
    const r = await p.request.get(`/api/v1/candidates?area=${area}`);
    expect(r.status()).toBe(200);
    await expect(st).toHaveText(`후보 대기 ${((await r.json()) as { counts: { open: number } }).counts.open}`);
    await st.click();
    await expect(p).toHaveURL(/\/candidates/);
    await expect(p.locator('h1')).toHaveText('후보 큐');
  });

  test('[BH-model-078] 사전 패널 [후보 등록] — 검색창이 비었을 때 토스트 ‘후보로 올릴 단어를 검색창에 입력하세요’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await openDict(p);
    await p.getByRole('textbox', { name: '사전 용어 검색' }).fill('');
    await p.getByRole('button', { name: '후보 등록' }).click();
    await expect(toast(p, '후보로 올릴 단어를 검색창에 입력하세요')).toBeVisible();
  });

  test('[BH-model-080] 사전 패널 [후보 등록] — 검색어를 단어 후보로 등록 · 토스트 ‘‘<단어>’을 단어 후보로 등록했습니다 — 발생 위치 <n>곳 · DA가 후보 큐에서 처리합니다’ + [후보 큐 열기]', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await selectEntity(p, ids.c);
    await openDict(p);
    await expect(p.locator('#c-cand')).toHaveText(/^\d+$/);
    const before = Number(await p.locator('#c-cand').textContent());
    await p.getByRole('textbox', { name: '사전 용어 검색' }).fill('P3후보');
    await p.getByRole('button', { name: '후보 등록' }).click();
    const t = toast(p, '‘P3후보’을 단어 후보로 등록했습니다 — 발생 위치 1곳 · DA가 후보 큐에서 처리합니다');
    await expect(t).toBeVisible();
    await expect(p.locator('#c-cand')).toHaveText(String(before + 1));
    await t.getByRole('button', { name: '후보 큐 열기' }).click();
    await expect(p.locator('#cd-name')).toHaveText('P3후보');
    await expect(p.locator('#cd-places')).toContainText('CD고객번호');
  });

  test('[BH-model-170] 자동완성 ‘단어 후보 등록 — ‘<단어>’’ 고르기 → 속성은 입력대로 남고 후보 등록 · 토스트 ‘… ‘<엔터티.속성>’은 승인될 때까지 대기(미준수로 집계)’ + [후보 큐 열기]', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await selectEntity(p, ids.c);
    await node(p, ids.c).focus();
    await p.keyboard.press('Enter');
    const inp = node(p, ids.c).locator('.attr-in');
    await inp.fill('삼텐후보값');
    await p.getByRole('option', { name: /단어 후보 등록 — ‘삼텐후보값’/ }).click();
    const t = toast(p, /‘삼텐후보값’을 단어 후보로 등록했습니다 — ‘CD고객\.삼텐후보값’은 승인될 때까지 대기\(미준수로 집계\)/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '후보 큐 열기' })).toBeVisible();
    // 속성은 입력한 대로 남고, 서버의 후보에 그 속성이 발생 위치로 있다
    await expect(node(p, ids.c)).toContainText('삼텐후보값');
    const r = await p.request.get(`/api/v1/candidates?area=${area}`);
    const c = ((await r.json()) as { items: Array<{ name: string; here: Array<{ entId: string; attrName: string }> }> }).items.find((x) => x.name === '삼텐후보값');
    expect(c?.here).toMatchObject([{ entId: ids.c, attrName: '삼텐후보값' }]);
  });

  test('[BH-model-125][BH-model-126] 단어 승인 대기 띠 ‘단어 승인 대기 <n> — …’ + 안내 문장 · 띠의 속성 이름 클릭 → 그 속성 하나의 ‘표준 예외로 유지’ 창', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    await selectEntity(p, ids.c);
    // 사전 패널에서 아무 단어나 등록 — 발생 위치는 적히지만 속성 이름에 없는 단어라 기다리는 것으로 세지 않는다
    await openDict(p);
    await p.getByRole('textbox', { name: '사전 용어 검색' }).fill('P3대기');
    await p.getByRole('button', { name: '후보 등록' }).click();
    await expect(toast(p, '‘P3대기’을 단어 후보로 등록했습니다')).toBeVisible();
    // 이름에 든 단어는 기다린다
    const attr = (await serverItems(p, area)).entities.find((e) => e.id === ids.c)!.attrs[0]!;
    const reg = await p.request.post('/api/v1/candidates', { headers: { 'idempotency-key': randomUUID() }, data: { items: [{ kind: 'word', name: 'CD고객', places: [{ areaId: area, ver: await editVer(p, area), entId: ids.c, entName: 'CD고객', attrId: attr.id, attrName: attr.name }] }] } });
    expect(reg.status(), await reg.text()).toBe(200);
    await openModel(p, area);
    const band = p.locator('.banner').filter({ hasText: '단어 승인 대기' });
    await expect(band).toContainText(/단어 승인 대기 \d+ — /);
    await expect(band).toContainText(/단어 ‘CD고객’ 후보 대기: CD고객\./);
    await expect(band).not.toContainText('P3대기');
    await expect(band).toContainText('승인되면 표준이 됩니다. 기다리지 않고 확정 신청하려면 속성을 눌러 건마다 사유를 남기고 예외로 유지하세요.');
    const more = p.locator('#ban-toggle');
    if ((await more.count()) && (await more.getAttribute('aria-expanded')) === 'false') await more.click();
    const link = band.getByRole('button', { name: /^CD고객\./ }).last();
    const name = (await link.textContent())!;
    await link.click();
    const dlg = p.getByRole('dialog', { name: /표준 예외로 유지/ });
    await expect(dlg).toContainText(name);
    await dlg.getByLabel('사유 *').fill('P3COV 예외');
    await dlg.getByRole('button', { name: '예외 기록' }).click();
    await expect(toast(p, '예외로 기록했습니다')).toBeVisible();
    // 그 속성은 더는 기다리지 않는다
    await expect(p.locator('#ban-left').getByRole('button', { name, exact: true })).toHaveCount(0);
  });

  test('[BH-model-015] 표준 맞추기 결과를 가지고 도착 — 다른 영역 결과면 반영하지 않고 위험 토스트 ‘… 결과를 반영하지 않았습니다 —다른 업무 영역. 선택은 보존돼 있으니 표준 맞추기에서 다시 적용하세요’', async ({ browser }) => {
    test.fixme(true, '제외 행(D-070 · D-094 덧붙임 1): 화면 사이 넘겨받기(dbm-apply)가 없다 — 표준 맞추기 적용은 서버가 그 화면에서 바로 하므로(BH-067 · s16) 다른 영역 결과가 도착하는 일이 없음(T-P3-042 확인)');
    const other = await mkArea('후보다른영역');
    const p = await newPage(browser, 'tmod');
    await p.goto(`/standardize?area=${other}`);
    await p.getByRole('button', { name: /모델에 적용|적용/ }).first().click();
    await openModel(p, area);
    await expect(toast(p, /결과를 반영하지 않았습니다 —다른 업무 영역\. 선택은 보존돼 있으니 표준 맞추기에서 다시 적용하세요/)).toBeVisible();
  });

  test('[BH-model-526] 넘어온 적용(dbm-apply)을 읽은 뒤 동료가 같은 속성을 바꿨으면 그 행은 덮지 않고 ‘그사이 동료가 바꿔 덮지 않고 재검토로 남긴 n건’ + [표준 맞추기에서 재검토]', async ({ browser }) => {
    test.fixme(true, '제외 행(D-070 · D-094 덧붙임 1): 화면 사이 넘겨받기(dbm-apply)가 없다 — 그사이 바뀐 행의 재검토는 표준 맞추기 화면이 서버 적용 결과로 알린다(s16 ‘재검토로 남김’)(T-P3-042 확인)');
    const p = await newPage(browser, 'tmod');
    await p.goto(`/standardize?area=${area}`);
    await p.getByRole('button', { name: /모델에 적용|적용/ }).first().click();
    await seedDoc(p, area, (d) => custOrd(d, 'CD'));
    await openModel(p, area);
    const t = toast(p, /그사이 동료가 바꿔 덮지 않고 재검토로 남긴 \d+건/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '표준 맞추기에서 재검토' })).toBeVisible();
  });

  test('[BH-model-016] 열 때 — 연결된 용어 신청이 승인되면 토스트 ‘용어 신청 승인 — 속성 <n>건이 표준이 됐습니다’ · 반려 · 회수면 ‘용어 신청 반려·회수 — 속성 <n>건을 다시 맞춰야 합니다’', async ({ browser }) => {
    test.setTimeout(300_000);
    const p = await newPage(browser, 'tmod');
    const a016 = await mkArea('신청결과');
    const k = RUN.slice(0, 3);
    // 용어 신청 셋 — 승인(반영까지) · 반려(DA) · 회수(신청자). 속성은 그 신청에 연결(s = req · reqDoc)
    const term = (key: string, abbr: string) => requestDict(BASE, `${key} 용어 신청`, [{ key: 'w', kind: 'word', op: 'add', name: key, abbr, after: { eng: `P3COV ${abbr}` } }, { key: 't', kind: 'term', op: 'add', name: `${key}여부`, abbr: `${abbr}_YN`, dom: '여부C1', parts: [key, '여부'], after: {} }], 'none');
    const name = { ok: `신청승인${k}`, rej: `신청반려${k}`, wd: `신청회수${k}` };
    const doc = { ok: await term(name.ok, `QO${k}`), rej: await term(name.rej, `QR${k}`), wd: await term(name.wd, `QW${k}`) };
    const eid = `e-016-${RUN}`;
    await seedDoc(p, a016, (d) =>
      seedEntities(d, [{ id: eid, name: '신청결과', phys: 'REQ_RSLT', attrs: [A('a-016ok', `${name.ok}여부`, 'OK_YN', 'C', 1, { s: 'req', reqDoc: doc.ok.id }), A('a-016rej', `${name.rej}여부`, 'REJ_YN', 'C', 1, { s: 'req', reqDoc: doc.rej.id }), A('a-016wd', `${name.wd}여부`, 'WD_YN', 'C', 1, { s: 'req', reqDoc: doc.wd.id })] }]),
    );
    await approveAllModel(p.request, doc.ok.id);
    const da = await apiAs(BASE, 'tda');
    try {
      const r = await da.post(`/api/v1/approvals/${doc.rej.id}/reject`, { headers: { 'If-Match': String(doc.rej.rev) }, data: { why: 'P3COV 반려 시험 사유' } });
      expect(r.status(), `반려 — ${await r.text()}`).toBe(200);
    } finally {
      await da.dispose();
    }
    const w = await p.request.post(`/api/v1/approvals/${doc.wd.id}/withdraw`, { headers: { 'If-Match': String(doc.wd.rev) }, data: { why: 'P3COV 회수' } });
    expect(w.status(), `회수 — ${await w.text()}`).toBe(200);
    // 판정은 worker가 만든다 — 세 속성이 끝난 결과(T-DONE 1 · T-ENDED 2)로 판정된 뒤 연다
    const worker = await startImportWorker();
    try {
      const ver = await editVer(p, a016);
      const codes = async () => ((await (await p.request.get(`/api/v1/areas/${a016}/versions/${ver}/std-align?limit=200`)).json()) as { items: Array<{ kind: string; itemId: string; code: string }> }).items.filter((x) => x.kind === 'attr').map((x) => `${x.itemId}:${x.code}`).sort();
      await expect.poll(codes, { timeout: 120_000, message: '끝난 신청 판정' }).toEqual(['a-016ok:T-DONE', 'a-016rej:T-ENDED', 'a-016wd:T-ENDED']);
      await openModel(p, a016);
      await expect(toast(p, '용어 신청 승인 — 속성 1건이 표준이 됐습니다 · 용어 신청 반려·회수 — 속성 2건을 다시 맞춰야 합니다')).toBeVisible();
    } finally {
      stopImportWorker(worker);
    }
  });

  test('[BH-model-017] 열 때 — 기다리던 단어 후보가 승인되면 토스트 ‘후보 ‘<단어>’ 승인 — 속성 <n>건을 표준 맞추기에서 다시 판정하세요’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const a017 = await mkArea('후보승인');
    let e017 = '';
    await seedDoc(p, a017, (d) => (e017 = custOrd(d, 'CE').c));
    const ver = await editVer(p, a017);
    const word = 'CE고객';
    const attr = (await serverItems(p, a017)).entities.find((e) => e.id === e017)!.attrs[0]!;
    const reg = await p.request.post('/api/v1/candidates', { headers: { 'idempotency-key': randomUUID() }, data: { items: [{ kind: 'word', name: word, places: [{ areaId: a017, ver, entId: e017, entName: 'CE고객', attrId: attr.id, attrName: attr.name }] }] } });
    expect(reg.status(), await reg.text()).toBe(200);
    const cand = ((await reg.json()) as { items: Array<{ candidate: { id: string; rev: number } }> }).items[0]!.candidate;
    // 신청 → DA가 후보를 그 신청에 연결 → 결재선 승인(실제 API)
    let doc = await requestDict(BASE, `${word} 신청`, [{ key: 'i1', kind: 'word', op: 'add', name: word, abbr: 'ZQAP', after: { eng: 'ZQ approve', description: '시험 단어' } }], 'none');
    const da = await apiAs(BASE, 'tda');
    const own = await apiAs(BASE, 'town');
    try {
      const l = await da.post(`/api/v1/candidates/${cand.id}/link`, { headers: { 'if-match': String(cand.rev) }, data: { docId: doc.id, itemKey: 'i1' } });
      expect(l.status(), await l.text()).toBe(200);
      for (let i = 0; i < 4 && doc.step !== 'done'; i++) {
        const r = await (doc.step === 'da' ? da : own).post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'if-match': String(doc.rev) }, data: {} });
        expect(r.status(), await r.text()).toBe(200);
        doc = (await r.json()) as typeof doc;
      }
    } finally {
      await da.dispose();
      await own.dispose();
    }
    expect(doc.step).toBe('done');
    await openModel(p, a017);
    await expect(toast(p, `후보 ‘${word}’ 승인 — 속성 1건을 표준 맞추기에서 다시 판정하세요`)).toBeVisible();
    // 속성은 ‘조합 가능’이 된다
    await expect.poll(async () => (await serverItems(p, a017)).entities.find((e) => e.id === e017)!.attrs[0]!.s, { timeout: 20_000 }).toBe('comb');
  });
});

/* ═════════════ 7. 참조 가져오기 · 트리 끌어 놓기 · 트리 메뉴(T-P5-105) ═════════════ */
// 원본(src) = 확정본 v1(RS부모 · RS자식) + 작업 v2에 새 엔터티 RS신규, 확정본 없는 영역(nc) = RN부모, 공통 영역(com — 이름에 ‘공통’) = 확정본 v1(RC부모 · RC자식),
// 대상(dst) = 빈 작업본 + RC자식과 같은 물리명의 자기 엔터티. 다른 시스템(OTHER) 영역 = 끌어 놓기 자료만(트리는 같은 시스템만 보인다 — 놓기 이벤트를 직접 보낸다).
test.describe('참조 가져오기', () => {
  let src = '', nc = '', com = '', dst = '', far = '';
  // 영역 이름 끝에 ‘P5’ — 4절(참조 갱신)의 ‘참조원본’ · ‘참조대상’과 겹치지 않게
  const nm = (k: string) => `P3COV ${k}P5 ${RUN}`;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(400_000);
    src = await mkArea('참조원본P5');
    nc = await mkArea('참조미확정P5');
    com = await mkArea('공통코드');
    dst = await mkArea('참조대상P5');
    far = await mkArea('참조다른시스템', OTHER);
    const p = await newPage(browser, 'tmod');
    for (const [a, k] of [[src, 'RS'], [com, 'RC']] as const) {
      await seedDoc(p, a, (d) => cleanModel(d, k));
      await approveAllModel(p.request, await submitApi(p.request, a, `P3COV 참조 원본 ${k} v1`));
    }
    const next = await p.request.post(`/api/v1/areas/${src}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `원본 새 작업 버전 — ${await next.text()}`).toContain(next.status());
    await seedDoc(p, src, (d) => seedEntities(d, [{ id: `e-RSn-${RUN}`, name: 'RS신규', phys: 'RS_NEW', desc: 'RS 신규 정보를 관리한다', attrs: [A('a-RSn1', 'RS신규번호', 'RS_NEW_NO', 'V', 10, { pk: true, nn: true })] }]));
    await seedDoc(p, nc, (d) => cleanModel(d, 'RN'));
    await seedDoc(p, dst, (d) => seedEntities(d, [{ id: `e-RDo-${RUN}`, name: 'RD자식', phys: 'RC_CHLD', desc: 'RD 자식 정보를 관리한다', attrs: [A('a-RDo1', 'RD자식번호', 'RD_CHLD_NO', 'V', 10, { pk: true, nn: true })] }]));
  });
  const tree = (p: Page) => p.getByRole('navigation', { name: '모델 트리' });
  /** 다른 영역 엔터티 행 — 그 영역 · 엔터티 묶음을 펼쳐서 */
  async function otherEnt(p: Page, areaId: string, areaName: string, entName: string): Promise<Locator> {
    await openTree(p);
    const ar = p.locator('#tr-obj .k-area').filter({ hasText: areaName }).first();
    await expect(ar).toBeVisible({ timeout: 20_000 });
    if ((await ar.getAttribute('aria-expanded')) !== 'true') await ar.click();
    const grp = p.locator(`#tr-obj [data-k="${areaId}|egrp"]`);
    await expect(grp).toBeVisible({ timeout: 20_000 });
    if ((await grp.getAttribute('aria-expanded')) !== 'true') await grp.click();
    // 그 영역의 행만(지금 영역에 같은 이름의 참조 사본 행이 생길 수 있다) — 다른 영역 행 열쇠는 `<영역>|<열쇠>`
    const row = p.locator(`#tr-obj .k-entity[data-k^="${areaId}|"]`).filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${entName}$`) }) }).first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    return row;
  }
  const refsIn = async (p: Page, area: string) => (await serverItems(p, area)).entities.filter((e) => e.ref).map((e) => ({ name: e.name, ref: e.ref }));

  test('[BH-model-110] 시스템 전체 ERD 공통 카드 [참조로 가져오기] → 참조 엔터티를 넣고 캔버스로 돌아가 선택 · 토스트 ‘공통 영역의 ‘<엔터티>’을(를) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst, '&sys=1');
    const card = p.getByRole('group', { name: '공통 카드' });
    const row = card.locator('.refrow').filter({ hasText: 'RC부모' });
    await row.getByRole('button', { name: '참조로 가져오기' }).click();
    await expect(toast(p, '공통 영역의 ‘RC부모’을(를) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다')).toBeVisible();
    // 캔버스로 돌아가(시스템 전체 ERD 닫힘) 그 참조를 고른다
    await expect(card).toBeHidden();
    const id = `e-RCp-${RUN}`;
    await expect(node(p, id)).toBeVisible();
    await expect(p.locator('#rp')).toContainText('RC부모');
    // 서버본 — 공통 영역 v1 확정본 기준 참조 사본(조회 전용)
    await expect.poll(() => refsIn(p, dst), { timeout: 20_000 }).toEqual([{ name: 'RC부모', ref: { area: com, id, ver: 1 } }]);
  });

  test('[BH-model-111] 이미 이 영역에 같은 엔터티가 있으면 가져오지 않는다 — 참조 중 = ‘이미 이 영역에서 참조 중입니다’ · 같은 엔터티가 이 영역에 = ‘이 업무 영역에 ‘<엔터티>’이(가) 이미 있어 참조로 가져올 필요가 없습니다’ · 서버본 그대로', async ({ browser }) => {
    // TP5105-08 — 이 시험이 중복 상태를 직접 만든다(110에 기대지 않음). 목업 카드(1954)는 연 때 그린 그대로라 그 뒤 생긴 중복에 [참조로 가져오기]를 누르면 토스트로 막는다.
    // 화면이 아직 받지 못한 다른 접속자의 편집 = 이 페이지의 collab 받기(서버 → 페이지)만 붙잡아 만든다(510과 같은 방법 — DB 직접 쓰기 없음)
    const area = await mkArea('참조카드중복P5');
    const cp = `e-RCp-${RUN}`, cc = `e-RCc-${RUN}`;
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
    const hold = { in: false };
    await ctx.routeWebSocket(/\/collab/, (ws) => {
      const srv = ws.connectToServer();
      ws.onMessage((m) => srv.send(m));
      srv.onMessage((m) => (hold.in ? undefined : ws.send(m)));
      ws.onClose((code, reason) => void srv.close({ code, reason }).catch(() => undefined));
      srv.onClose((code, reason) => void ws.close({ code, reason }).catch(() => undefined));
    });
    const lr = await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
    expect(lr.status(), 'tmod 로그인').toBe(200);
    const p = await ctx.newPage();
    track(p);
    await openModel(p, area, '&sys=1');
    const card = p.getByRole('group', { name: '공통 카드' });
    const parent = card.locator('.refrow').filter({ hasText: 'RC부모' });
    const child = card.locator('.refrow').filter({ hasText: 'RC자식' });
    await expect(parent.getByRole('button', { name: '참조로 가져오기' })).toBeVisible({ timeout: 20_000 });
    await expect(child.getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
    // 다른 접속자가 중복 상태를 만든다 — RC부모 참조 사본(공통 v1 확정본 그대로) · RC자식과 같은 엔터티(같은 id)를 이 영역 자기 엔터티로
    hold.in = true;
    const other = await newPage(browser, 'tmod');
    const X = { s: 'ex' as const, exReason: 'P3COV 시험 — 표준 예외' };
    await seedDoc(other, area, (d) =>
      seedEntities(d, [
        { id: cp, name: 'RC부모', phys: 'RC_PRNT', desc: 'RC 부모 정보를 관리한다', ref: { area: com, id: cp, ver: 1 }, attrs: [A('a-RCp1', 'RC부모번호', 'RC_PRNT_NO', 'V', 10, { pk: true, nn: true, ...X })] },
        { id: cc, name: 'RC자식', phys: 'RK_SELF', desc: 'RK 자기 정보를 관리한다', attrs: [A('a-RKs1', 'RK자기번호', 'RK_SELF_NO', 'V', 10, { pk: true, nn: true, ...X })] },
      ]),
    );
    const before = async () => (await serverItems(other, area)).entities.map((e) => [e.id, e.name, e.ref?.area ?? null]).sort();
    const want = [[cc, 'RC자식', null], [cp, 'RC부모', com]].sort();
    await expect.poll(before, { timeout: 20_000 }).toEqual(want);
    // 서버 참조 후보도 그 상태를 안다(RC부모 = already_ref · RC자식 = 다른 localId)
    const judged = async () => {
      const r = await other.request.get(`/api/v1/areas/${area}/ref-candidates`);
      const it = ((await r.json()) as { items: Array<{ areaId: string; entities: Array<{ id: string; reason: string | null; localId: string | null }> }> }).items.find((a) => a.areaId === com);
      return it?.entities.filter((e) => e.id === cp || e.id === cc).map((e) => [e.id, e.reason, e.localId === e.id]).sort();
    };
    await expect.poll(judged, { timeout: 20_000 }).toEqual([[cc, null, false], [cp, 'already_ref', false]].sort());
    // 이 페이지는 아직 모른다(단추 그대로) — 누르면 서버 판정으로 막는다
    await expect(parent.getByRole('button', { name: '참조로 가져오기' })).toBeVisible();
    await parent.getByRole('button', { name: '참조로 가져오기' }).click();
    await expect(toast(p, '이미 이 영역에서 참조 중입니다')).toBeVisible();
    await p.locator('#b-sys').click();
    await child.getByRole('button', { name: '참조로 가져오기' }).click();
    await expect(toast(p, '이 업무 영역에 ‘RC자식’이(가) 이미 있어 참조로 가져올 필요가 없습니다')).toBeVisible();
    // 서버본 그대로(아무것도 더 넣지 않음)
    hold.in = false;
    await p.waitForTimeout(1500);
    expect(await before(), '서버본 그대로').toEqual(want);
  });

  test('[BH-model-395] 트리 끌어 놓기 — 같은 시스템 확정본 있는 영역 엔터티 → 참조로 놓고 ‘… v<n> 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다’ + [실행 취소]', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await (await otherEnt(p, src, nm('참조원본'), 'RS부모')).dragTo(p.locator('#cv'));
    const t = toast(p, `‘RS부모’을(를) ${nm('참조원본')} v1 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다`);
    await expect(t).toBeVisible();
    const id = `e-RSp-${RUN}`;
    await expect(node(p, id)).toBeVisible();
    await expect.poll(() => refsIn(p, dst), { timeout: 20_000 }).toContainEqual({ name: 'RS부모', ref: { area: src, id, ver: 1 } });
    // [실행 취소] = 가져오기 한 번이 한 단계(서버본에서도 빠진다)
    await t.getByRole('button', { name: '실행 취소' }).click();
    await expect(node(p, id)).toHaveCount(0);
    await expect.poll(async () => (await refsIn(p, dst)).map((x) => x.name), { timeout: 20_000 }).toEqual(['RC부모']);
  });

  test('[BH-model-396] 트리 끌어 놓기 — 다른 시스템 영역 엔터티 → ‘다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    // 모델 트리는 같은 시스템 영역만 보인다 — 다른 시스템 영역 엔터티의 끌기 자료(ENT_MIME)를 캔버스에 직접 놓는다
    await p.locator('#cv').evaluate((cv, data) => {
      const dt = new DataTransfer();
      dt.setData('application/x-neodb-ent', data);
      const r = cv.getBoundingClientRect();
      for (const type of ['dragover', 'drop']) cv.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.x + 200, clientY: r.y + 200 }));
    }, JSON.stringify({ area: far, id: 'e-far' }));
    await expect(toast(p, '다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다')).toBeVisible();
    expect((await refsIn(p, dst)).map((x) => x.name), '아무것도 넣지 않음').toEqual(['RC부모']);
  });

  test('[BH-model-397] 트리 끌어 놓기 — 확정본이 없는 영역 엔터티 → ‘<영역>에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await (await otherEnt(p, nc, nm('참조미확정'), 'RN부모')).dragTo(p.locator('#cv'));
    await expect(toast(p, `${nm('참조미확정')}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다`)).toBeVisible();
    // 원본 작업 v2에 새로 만든 엔터티 — v1 확정본에 없음
    await (await otherEnt(p, src, nm('참조원본'), 'RS신규')).dragTo(p.locator('#cv'));
    await expect(toast(p, `${nm('참조원본')} v1 확정본에 이 엔터티가 없습니다 — 작업 중에 새로 만든 엔터티는 확정된 뒤 참조할 수 있습니다`)).toBeVisible();
    expect((await refsIn(p, dst)).map((x) => x.name), '아무것도 넣지 않음').toEqual(['RC부모']);
  });

  test('[BH-model-398] 트리 끌어 놓기 — 이미 참조 중인 엔터티 → 그 참조로 이동 · ‘이미 참조하고 있습니다 — ‘<엔터티>’’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    const row = await otherEnt(p, src, nm('참조원본'), 'RS부모');
    await row.dragTo(p.locator('#cv'));
    await expect(toast(p, /‘RS부모’을\(를\) .+ v1 확정본에서 참조로 가져왔습니다/)).toBeVisible();
    const id = `e-RSp-${RUN}`;
    await expect.poll(async () => (await refsIn(p, dst)).map((x) => x.name).sort(), { timeout: 20_000 }).toEqual(['RC부모', 'RS부모']);
    // 다시 놓으면 넣지 않고 그 참조로 이동(선택) + 토스트
    await row.dragTo(p.locator('#cv'));
    await expect(toast(p, '이미 참조하고 있습니다 — ‘RS부모’')).toBeVisible();
    await expect(p.locator('#rp')).toContainText('RS부모');
    await expect(node(p, id)).toBeVisible();
    expect((await refsIn(p, dst)).filter((x) => x.name === 'RS부모'), '한 번만').toHaveLength(1);
  });

  test('[BH-model-398] 사용자 보기 — 이미 그 보기에 놓인 참조 = 배치하지 않고 ‘이미 참조하고 있습니다’ · 그 보기에 없는 참조 = 그 보기에 배치', async ({ browser }) => {
    // TP5105-06 — 목업 3391(curView !== 'all' && !inView → placeHere, 아니면 focusEnt + 토스트). 사용자 보기는 공동 편집 쓰기로 만든다(DB 직접 쓰기 없음)
    const p = await newPage(browser, 'tmod');
    const VID = `v398-${RUN}`, rs = `e-RSp-${RUN}`, rc = `e-RCp-${RUN}`;
    await seedDoc(p, dst, (d) => addView(d, { id: VID, name: 'P3COV 398보기', pos: [{ entity: rs, x: 120, y: 120 }] }));
    const vpos = async () => Object.fromEntries((await serverItems(p, dst)).views.find((v) => v.id === VID)!.pos.map((q) => [q.entity, [q.x, q.y]]));
    expect(await vpos()).toEqual({ [rs]: [120, 120] });
    await openModel(p, dst);
    await p.getByLabel('다이어그램 보기').selectOption(VID);
    await expect(node(p, rs)).toBeVisible();
    await expect(node(p, rc)).toHaveCount(0);
    // 이미 이 보기에 있는 참조 — 다시 놓지 않고 안내 + 위치 맞춤(선택)
    await (await otherEnt(p, src, nm('참조원본'), 'RS부모')).dragTo(p.locator('#cv'));
    await expect(toast(p, '이미 참조하고 있습니다 — ‘RS부모’')).toBeVisible();
    await expect(p.locator('#rp')).toContainText('RS부모');
    // 이 보기에 없는 참조(전체 보기에는 있음) — 넣지 않고 이 보기에 배치
    await (await otherEnt(p, com, `P3COV 공통코드 ${RUN}`, 'RC부모')).dragTo(p.locator('#cv'));
    await expect(toast(p, '‘RC부모’를 ‘P3COV 398보기’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다')).toBeVisible();
    await expect(node(p, rc)).toBeVisible();
    await expect.poll(async () => Object.keys(await vpos()).sort(), { timeout: 20_000 }).toEqual([rc, rs].sort());
    expect((await vpos())[rs], '이미 놓인 참조 자리 그대로').toEqual([120, 120]);
    expect((await refsIn(p, dst)).map((x) => x.name).sort(), '참조 사본은 더 넣지 않음').toEqual(['RC부모', 'RS부모']);
  });

  test('[BH-model-415] 트리 메뉴 ‘지금 영역(<영역>)에 참조 추가’ — 끌어 놓기와 같은 참조 추가(같은 시스템 · 확정본 조건)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    const label = `지금 영역(${nm('참조대상')})에 참조 추가`;
    // 확정본에 있는 엔터티 — 끌어 놓기와 같은 참조 추가
    await (await otherEnt(p, src, nm('참조원본'), 'RS자식')).click({ button: 'right' });
    await p.getByRole('menuitem', { name: label }).click();
    await expect(toast(p, `‘RS자식’을(를) ${nm('참조원본')} v1 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다`)).toBeVisible();
    await expect.poll(async () => (await refsIn(p, dst)).map((x) => x.name).sort(), { timeout: 20_000 }).toEqual(['RC부모', 'RS부모', 'RS자식']);
    // 확정본 조건 — 확정본 없는 영역: 메뉴를 열 때 이미 흐리게(aria-disabled) + 이유(TP5105-07 · app.js 3359)
    const noBase = `${nm('참조미확정')}에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다`;
    await (await otherEnt(p, nc, nm('참조미확정'), 'RN자식')).click({ button: 'right' });
    const nb = p.getByRole('menuitem', { name: new RegExp(`^${label.replace(/[()]/g, '\\$&')}`) });
    await expect(nb).toHaveAttribute('aria-disabled', 'true');
    await expect(nb).toHaveAttribute('title', noBase);
    await nb.click({ force: true });
    await expect(toast(p, noBase)).toBeVisible();
    expect((await refsIn(p, dst)).map((x) => x.name), 'RN자식 넣지 않음').not.toContain('RN자식');
    // 이미 참조 확인 — 항목이 흐리고 이유
    await (await otherEnt(p, src, nm('참조원본'), 'RS부모')).click({ button: 'right' });
    const dim = p.getByRole('menuitem', { name: new RegExp(`^${label.replace(/[()]/g, '\\$&')}`) });
    await expect(dim).toHaveAttribute('aria-disabled', 'true');
    // 흐린 항목도 누를 수 있다(이유 토스트 — D-070 2) · aria-disabled라 force
    await dim.click({ force: true });
    await expect(toast(p, '이미 지금 영역에서 참조하고 있습니다')).toBeVisible();
  });

  test('[BH-model-407] 트리 메뉴 ‘갱신 · 원본 v<n> 확정본으로’ — 엔터티 패널 [원본 v<n>로 갱신]과 같음', async ({ browser }) => {
    test.setTimeout(300_000);
    const p = await newPage(browser, 'tmod');
    // 원본 영역 v1 확정 → 다음 버전에 속성 하나 더해 v2 확정
    const origin = await mkArea('갱신원본');
    await seedDoc(p, origin, (d) => cleanModel(d, 'RF'));
    await approveAllModel(p.request, await submitApi(p.request, origin, 'P3COV 원본 v1'));
    const next = await p.request.post(`/api/v1/areas/${origin}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `새 작업 버전 — ${await next.text()}`).toContain(next.status());
    const id = `e-RFp-${RUN}`;
    await seedDoc(p, origin, (d) => void addAttr(d, id, A('a-RFp2', 'RF부모명', 'RF_PRNT_NM', 'V', 100, { s: 'ex', exReason: 'P3COV 시험 — 표준 예외' })));
    await approveAllModel(p.request, await submitApi(p.request, origin, 'P3COV 원본 v2'));
    // 대상 영역 — v1 참조 사본(참조 가져오기 화면이 없어 공동 편집 쓰기로)
    const at = await mkArea('갱신대상');
    await seedDoc(p, at, (d) => seedEntities(d, [{ id, name: 'RF부모', phys: 'RF_PRNT', desc: 'RF 부모 정보를 관리한다', ref: { area: origin, id, ver: 1 }, attrs: [A('a-RFp1', 'RF부모번호', 'RF_PRNT_NO', 'V', 10, { pk: true, nn: true })] }]));
    await openModel(p, at);
    // 갱신 전 편집 하나 — 되돌리기 기록을 만든다. E → Enter(보이는 영역 가운데) → 이름(g6b02 150과 같은 키보드 경로)
    const names = async () => (await serverItems(p, at)).entities.map((e) => e.name);
    const addOne = async (name: string) => {
      await p.locator('#cv').focus();
      await p.keyboard.press('e');
      await p.keyboard.press('Enter');
      const ren = p.locator('#cv .ren-in');
      await expect(ren).toBeVisible();
      await ren.fill(name);
      await ren.press('Enter');
      await expect.poll(names, { timeout: 20_000, message: `${name} 저장됨` }).toContain(name);
    };
    await addOne('갱신앞편집');
    await openTree(p);
    // 참조 엔터티는 ‘다른 영역에서 참조’ 묶음 안에 있고 그 묶음은 처음에 접혀 있다(목업 app.js 3113 f:refs def:false) — 펼친 뒤 고른다(g6b02 157과 같은 경로)
    const refGrp = p.locator('#tr-obj [role="treeitem"]').filter({ hasText: '다른 영역에서 참조' }).first();
    await expect(refGrp, '참조 묶음 처음엔 접힘(목업 def:false)').toHaveAttribute('aria-expanded', 'false');
    await refGrp.click();
    await expect(refGrp, '참조 묶음 펼침').toHaveAttribute('aria-expanded', 'true');
    await p.locator('#tr-obj [role="treeitem"]').filter({ hasText: 'RF부모' }).first().click({ button: 'right' });
    await p.getByRole('menuitem', { name: /갱신 · 원본 v2 확정본으로/ }).click();
    const t = toast(p, '‘RF부모’ 참조를 v1 → v2 확정본으로 갱신했습니다');
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' }), '갱신은 되돌리기 대상이 아님(F-1144)').toHaveCount(0);
    const copy = async () => (await serverItems(p, at)).entities.filter((e) => e.ref).map((e) => [e.name, e.ref!.ver, e.attrs.map((a) => a.name)]);
    const v2 = [['RF부모', 2, ['RF부모번호', 'RF부모명']]];
    await expect.poll(copy, { timeout: 20_000 }).toEqual(v2);
    // F-1144 — Ctrl+Z는 갱신이 아니라 그 앞 편집을 되돌리고, Ctrl+Shift+Z로 다시 실행되며, 모두 서버에 저장된다(참조는 v2 그대로)
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect.poll(names, { timeout: 20_000, message: '되돌리기가 저장됨' }).not.toContain('갱신앞편집');
    expect(await copy(), '되돌린 뒤 참조').toEqual(v2);
    await p.keyboard.press('Control+Shift+z');
    await expect.poll(names, { timeout: 20_000, message: '다시 실행이 저장됨' }).toContain('갱신앞편집');
    expect(await copy(), '다시 실행한 뒤 참조').toEqual(v2);
    await addOne('갱신뒤편집');
  });
});

/* ═════════════ 8. 다른 영역으로 옮기기(T-P5-105 — 실제 api 이동 · 실제 collab 두 문서 반영) ═════════════ */
// 원본(area) = MV고객 → MV주문(비식별, FK MV고객번호) · MV상품, 대상(dst) = 빈 작업본, 결재 중(rv) = 확정 신청한 영역(‘(불가)’).
test.describe('다른 영역으로 옮기기', () => {
  let area = '', dst = '', rv = '';
  let ids = { c: '', o: '' };
  const goods = `e-MVg-${RUN}`;
  const nm = (k: string) => `P3COV ${k} ${RUN}`;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    area = await mkArea('옮기기');
    dst = await mkArea('옮기기대상');
    rv = await mkArea('옮기기결재중');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => {
      ids = custOrd(d, 'MV');
      addAttr(d, ids.o, A('a-MVo2', 'MV고객번호', 'MV_CUST_NO', 'V', 10, { nn: true }));
      addRelation(d, { id: `r-MV-${RUN}`, from: ids.c, to: ids.o, kind: 'nonid', name: '주문하다', card: '0n', opt: 'must', fk: [{ child: 'a-MVo2', parent: 'a-MVc1' }] });
      seedEntities(d, [{ id: goods, name: 'MV상품', phys: 'MV_GDS', desc: 'MV 상품 정보를 관리한다', attrs: [A('a-MVg1', 'MV상품번호', 'MV_GDS_NO', 'V', 10, { pk: true, nn: true })] }]);
    });
    await seedDoc(p, rv, (d) => cleanModel(d, 'MW'));
    await submitApi(p.request, rv, 'P3COV 옮기기 결재 중');
  });
  const treeRow = (p: Page, name: string) => p.locator('#tr-obj .k-entity').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${name}$`) }) }).first();
  async function openMove(p: Page, name = 'MV고객', a = area, load = true): Promise<Locator> {
    if (load) await openModel(p, a);
    await openTree(p);
    await treeRow(p, name).click({ button: 'right' });
    await p.getByRole('menuitem', { name: '다른 영역으로 옮기기…' }).click();
    const dlg = p.getByRole('dialog', { name: `‘${name}’ 다른 영역으로 옮기기` });
    await expect(dlg).toBeVisible();
    // 대상 목록을 다 읽을 때까지
    await expect(dlg.getByLabel('옮길 업무 영역')).toBeEnabled();
    return dlg;
  }
  const docOf = async (p: Page, a: string) => (await serverItems(p, a)).entities.map((e) => e.name).sort();

  test('[BH-model-419] 창 ‘‘<엔터티>’ 다른 영역으로 옮기기’ — 같은 시스템 다른 영역 목록 · 영향 목록 · ‘Ctrl+Z로 되돌릴 수 없습니다 …’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    // TP5105-02 — 고른 대상의 영향 목록(move-plan?to=)을 읽기 전엔 [옮기기]를 막는다: 그 요청을 붙잡아 둔다
    const WITH_TO = /\/move-plan\?(.*&)?to=/;
    const held: Array<() => void> = [];
    await p.route(WITH_TO, (r) => new Promise<void>((ok) => void held.push(() => void r.continue().then(ok, ok))));
    const dlg = await openMove(p);
    const sel = dlg.getByLabel('옮길 업무 영역');
    await expect.poll(() => held.length, { message: '영향 목록 요청' }).toBeGreaterThan(0);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    await expect(dlg).not.toContainText('이 영역에 남는 엔터티와의 관계');
    await p.unroute(WITH_TO);
    held.splice(0).forEach((f) => f());
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeEnabled();
    // 같은 시스템의 다른 영역 — 결재 중은 ‘(불가)’로 비활성, 기본 = 첫 가능 영역
    const opts = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ t: o.textContent, off: (o as HTMLOptionElement).disabled, v: (o as HTMLOptionElement).value })));
    expect(opts).toContainEqual({ t: nm('옮기기대상'), off: false, v: dst });
    expect(opts).toContainEqual({ t: `${nm('옮기기결재중')} (불가)`, off: true, v: rv });
    expect(opts.map((o) => o.v)).not.toContain(area);
    await expect(sel).toHaveValue(opts.find((o) => !o.off)!.v);
    // 영향 목록(대상을 고르면 서버 move-plan?to=)
    await sel.selectOption(dst);
    await expect(dlg).toContainText('속성 1개가 함께 옮겨집니다');
    await expect(dlg).toContainText('이 영역에 남는 엔터티와의 관계 1개는 끊깁니다: MV고객 → MV주문');
    await expect(dlg).toContainText('끊기는 관계의 FK 속성 1개는 일반 속성으로 남습니다: MV주문.MV고객번호 — 대상 영역이 확정된 뒤 참조로 다시 이으면 FK가 됩니다');
    await expect(dlg).toContainText('두 영역의 다음 확정 결재 변경 내역에 이동으로 보이고 DA가 확인합니다 · 감사 로그에 남습니다');
    await expect(dlg).toContainText('Ctrl+Z로 되돌릴 수 없습니다 — 되돌리려면 대상 영역에서 다시 옮깁니다');
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeEnabled();
    // 대상을 바꾸면 이전 대상의 영향은 지우고, 새 대상의 영향을 읽지 못하면 이유 + [옮기기] 막음
    const other = opts.find((o) => !o.off && o.v !== dst);
    expect(other, '다른 가능 영역').toBeTruthy();
    await p.route(WITH_TO, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVER_INTERNAL', message: '읽지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' }) }));
    await sel.selectOption(other!.v);
    await expect(dlg.getByRole('status')).toHaveText('옮길 때의 영향을 읽지 못했습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요');
    await expect(dlg).not.toContainText('MV고객 → MV주문');
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    await p.unroute(WITH_TO);
  });

  test('[BH-model-420] 같은 시스템에 다른 영역이 없을 때 — 안내 ‘같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.’ · [옮기기] 비활성 · 포커스 [취소]', async ({ browser }) => {
    // 영역이 하나뿐인 새 시스템 — tmodin의 담당 시스템을 그 시스템으로 바꿔(끝나면 ERP로 되돌림) 그 영역 엔터티를 옮기려 한다
    const code = `M${RUN.slice(0, 3)}`;
    const s = await adm!.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name: `P3COV 혼자 ${RUN}`, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase() } });
    expect(s.status(), `시스템 ${code} — ${await s.text()}`).toBe(201);
    const solo = await mkArea('혼자영역', code);
    const r = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: [code] } });
    expect(r.status(), `tmodin 담당 시스템 — ${await r.text()}`).toBe(200);
    try {
      const p = await newPage(browser, 'tmodin');
      await seedDoc(p, solo, (d) => void custOrd(d, 'MS'));
      const dlg = await openMove(p, 'MS고객', solo);
      await expect(dlg).toContainText('같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.');
      await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
      await expect(dlg.getByRole('button', { name: '취소' })).toBeFocused();
    } finally {
      const back = await adm!.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { systems: [SYS] } });
      expect(back.status(), `tmodin 담당 시스템 되돌리기 — ${await back.text()}`).toBe(200);
    }
  });

  test('[BH-model-421] 불가 영역 고르기 — 이유(편집 권한 없음 · 결재 진행 중 · 확정본) · [옮기기] 비활성', async ({ browser }) => {
    // 고른 영역이 창을 연 뒤 결재에 들어감 — [옮기기]가 실행 직전 다시 판정해 이유를 띄우고 흐린다(옮기지 않음)
    const late = await mkArea('옮기기늦은결재');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, late, (d) => cleanModel(d, 'ML'));
    const dlg = await openMove(p, 'MV상품');
    const sel = dlg.getByLabel('옮길 업무 영역');
    await sel.selectOption(late);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeEnabled();
    const moves: string[] = [];
    p.on('request', (r) => void (r.method() === 'POST' && /\/entities\/[^/]+\/move$/.test(r.url()) && moves.push(r.url())));
    await submitApi(p.request, late, 'P3COV 옮기기 늦은 결재');
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(dlg.getByRole('status')).toHaveText('결재가 진행 중입니다 — 회수한 뒤 옮깁니다');
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    await expect(sel.locator(`option[value="${late}"]`)).toHaveText(`${nm('옮기기늦은결재')} (불가)`);
    expect(await docOf(p, area), '원본 그대로').toContain('MV상품');
    // 결재 중 영역은 작업본이 없다 — 실행 직전 판정에서 막혀 옮기기 요청 자체를 보내지 않았다
    expect(moves, '옮기기 요청 없음').toEqual([]);
  });

  test('[BH-model-422] [옮기기] — 대상 영역에 넣고 토스트 ‘‘<엔터티>’을(를) <영역>(으)로 옮겼습니다’ + [<영역> 열기] · 감사 ‘엔터티 영역 이동’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    await openModel(p, area);
    // 옮기기 전 편집 하나(되돌리기 기록) — 옮긴 뒤 Ctrl+Z로 되돌릴 수 없어야 한다(되돌리기 경계 X-01)
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await p.keyboard.press('Enter');
    const ren = p.locator('#cv .ren-in');
    await expect(ren).toBeVisible();
    await ren.fill('MV앞편집');
    await ren.press('Enter');
    await expect.poll(() => docOf(p, area), { timeout: 20_000 }).toContain('MV앞편집');
    const dlg = await openMove(p, 'MV고객', area, false);
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await expect(dlg).toContainText('관계 1개는 끊깁니다');
    await dlg.getByRole('button', { name: '옮기기' }).click();
    const t = toast(p, `‘MV고객’을(를) ${nm('옮기기대상')}(으)로 옮겼습니다 · 관계 1개 끊김`);
    await expect(t).toBeVisible({ timeout: 30_000 });
    await expect(dlg).toBeHidden();
    // 두 영역 서버본 — 원본에서 빠지고(관계도) 대상에 들어감 · 끊긴 관계의 FK는 일반 속성으로 남음
    await expect(node(p, ids.c)).toHaveCount(0);
    await expect.poll(() => docOf(p, area), { timeout: 20_000 }).not.toContain('MV고객');
    expect(await docOf(p, dst)).toContain('MV고객');
    const src = await serverItems(p, area);
    expect(src.relations.filter((x) => x.from === ids.c || x.to === ids.c), '끊긴 관계').toEqual([]);
    expect(src.entities.find((e) => e.id === ids.o)!.attrs.map((a) => a.name), 'FK → 일반 속성').toContain('MV고객번호');
    // TP5105-04 — 관계에 묶이지 않은 일반 속성(X-02): 그 속성 그대로(이름 · 물리명 · 타입 · NOT NULL)이고 어느 관계의 FK 쌍(자식 쪽)에도 없다(원본 · 대상 모두)
    const fkAttr = src.entities.find((e) => e.id === ids.o)!.attrs.find((a) => a.name === 'MV고객번호')!;
    expect([fkAttr.phys, fkAttr.type, fkAttr.nn, fkAttr.pk], '속성 그대로 · PK 아님').toEqual(['MV_CUST_NO', 'V', true, false]);
    const tgt = await serverItems(p, dst);
    for (const [k, d] of [['원본', src], ['대상', tgt]] as const) {
      expect(d.relations.flatMap((x) => x.fk.map((f) => f.child)), `${k} — FK 쌍에 없음`).not.toContain(fkAttr.id);
      expect(d.relations.flatMap((x) => x.fk.map((f) => f.parent)), `${k} — 옮긴 엔터티 키와 묶인 쌍 없음`).not.toContain('a-MVc1');
    }
    // 감사 ‘엔터티 영역 이동’
    const da = await apiAs(BASE, 'tda');
    try {
      const r = await da.get(`/api/v1/audit/events?q=${encodeURIComponent('MV고객')}`);
      expect(r.status(), `감사 — ${await r.text()}`).toBe(200);
      expect(((await r.json()) as { items: Array<{ act: string }> }).items.map((x) => x.act)).toContain('엔터티 영역 이동');
    } finally {
      await da.dispose();
    }
    // 되돌리기 기록이 비었다 — 앞 편집도 되돌리지 않는다
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect(toast(p, '되돌릴 내 편집이 없습니다')).toBeVisible();
    expect(await docOf(p, area)).toContain('MV앞편집');
    // [<영역> 열기] = 대상 영역 모델 화면 · 옮긴 엔터티
    await t.getByRole('button', { name: `${nm('옮기기대상')} 열기` }).click();
    await expect(p).toHaveURL(new RegExp(`area=${dst}&focus=${ids.c}`));
    await expect(node(p, ids.c)).toBeVisible({ timeout: 30_000 });
  });

  test('[BH-model-422] 응답을 못 받은 옮기기(503) — 같은 Idempotency-Key로 다시 보내 한 번만 옮긴다', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p, 'MV주문');
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    const keys: string[] = [];
    let first = true;
    await p.route('**/entities/*/move', async (r) => {
      keys.push(r.request().headers()['idempotency-key'] ?? '');
      if (!first) return r.continue();
      first = false;
      // 서버는 옮겼지만 응답이 오지 않은 상황 — 실제 응답을 버리고 503
      await r.fetch();
      await r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'SERVER_INTERNAL', message: '일시적인 오류입니다.' }) });
    });
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, `‘MV주문’을(를) ${nm('옮기기대상')}(으)로 옮겼습니다`)).toBeVisible({ timeout: 30_000 });
    expect(keys.length, '다시 보냄').toBeGreaterThanOrEqual(2);
    expect(new Set(keys).size, '같은 키').toBe(1);
    expect((await docOf(p, dst)).filter((n) => n === 'MV주문'), '대상에 한 번만').toHaveLength(1);
    expect(await docOf(p, area)).not.toContain('MV주문');
  });

  test('[BH-model-422] 참조가 있는 엔터티 옮기기 — 대상의 참조는 실체로 · 작업 중 영역의 참조는 새 원본으로 · 잠긴 영역은 다음 버전 안내(X-03)', async ({ browser }) => {
    // TP5105-03 — 원본(mr) v1 확정 → v2 작업, 그 v1 확정본의 MR부모를 참조하는 영역 셋: 대상(to · 작업 중) · 따라감(fol · 작업 중) · 잠김(lk · 결재 중)
    test.setTimeout(400_000);
    const mr = await mkArea('옮기기참조원본'), to = await mkArea('옮기기참조대상'), fol = await mkArea('옮기기참조따라감'), lk = await mkArea('옮기기참조잠김');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, mr, (d) => cleanModel(d, 'MR'));
    await approveAllModel(p.request, await submitApi(p.request, mr, 'P3COV 옮기기 참조 원본 v1'));
    const next = await p.request.post(`/api/v1/areas/${mr}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `원본 새 작업 버전 — ${await next.text()}`).toContain(next.status());
    const rid = `e-MRp-${RUN}`;
    const X = { s: 'ex' as const, exReason: 'P3COV 시험 — 표준 예외' };
    const refCopy: EntityInput = { id: rid, name: 'MR부모', phys: 'MR_PRNT', desc: 'MR 부모 정보를 관리한다', ref: { area: mr, id: rid, ver: 1 }, attrs: [A('a-MRp1', 'MR부모번호', 'MR_PRNT_NO', 'V', 10, { pk: true, nn: true, ...X })] };
    for (const a of [to, fol]) await seedDoc(p, a, (d) => seedEntities(d, [refCopy]));
    await seedDoc(p, lk, (d) => (cleanModel(d, 'MK'), seedEntities(d, [refCopy])));
    await submitApi(p.request, lk, 'P3COV 옮기기 참조 잠김');
    // 화면 — 영향 목록에 참조 영역 · [옮기기]
    const dlg = await openMove(p, 'MR부모', mr);
    await dlg.getByLabel('옮길 업무 영역').selectOption(to);
    await expect(dlg).toContainText(/이 엔터티를 참조하는 영역 .+ — 옮기는 영역의 참조는 실체로 바뀌고, 다른 작업 중 영역의 참조는 새 원본을 가리킵니다\(잠긴 영역은 다음 버전에서\)/);
    for (const a of ['옮기기참조대상', '옮기기참조따라감', '옮기기참조잠김']) await expect(dlg).toContainText(nm(a));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, `‘MR부모’을(를) ${nm('옮기기참조대상')}(으)로 옮겼습니다 · 관계 1개 끊김 · ${nm('옮기기참조따라감')}의 참조는 새 원본을 가리킴 · ${nm('옮기기참조잠김')}의 참조는 다음 버전에서 갱신`)).toBeVisible({ timeout: 30_000 });
    // 실제 collab 문서 — 대상: 참조 사본이 같은 id의 실체로(X-03) · 따라감: 참조가 대상 영역을 가리킴 · 원본: 빠짐
    const tdoc = await serverItems(p, to);
    const real = tdoc.entities.filter((e) => e.id === rid);
    expect(real.map((e) => [e.name, e.ref]), '대상 — 실체 하나').toEqual([['MR부모', null]]);
    expect(real[0]!.attrs.map((a) => a.name)).toContain('MR부모번호');
    const fdoc = await serverItems(p, fol);
    expect(fdoc.entities.filter((e) => e.name === 'MR부모').map((e) => [e.id, e.ref?.area, e.ref?.id]), '따라감 — 새 원본').toEqual([[rid, to, rid]]);
    expect((await serverItems(p, mr)).entities.map((e) => e.id), '원본에서 빠짐').not.toContain(rid);
    // 잠긴 영역(결재 중 v1) — 그대로 옛 원본을 가리킨다(다음 버전에서 갱신)
    const ls = await p.request.get(`/api/v1/areas/${lk}/versions/1/snapshot`);
    expect(ls.status(), `잠긴 영역 사본 — ${await ls.text()}`).toBe(200);
    const lent = ((await ls.json()) as { body: { entities: Array<{ id: string; ref?: { area: string } | null }> } }).body.entities.find((e) => e.id === rid);
    expect(lent?.ref?.area, '잠김 — 옛 원본 그대로').toBe(mr);
    // 화면 — 따라간 영역을 열면 참조가 새 원본(대상 영역)을 가리킨다
    await openModel(p, fol);
    await selectEntity(p, rid);
    await expect(p.locator('#rp')).toContainText(nm('옮기기참조대상'));
  });

  test('[BH-model-421] 권한 — 실제 API 403과 이유 · 편집 역할이 없으면 메뉴 숨김 · 작업 상태(결재 중)면 흐리게 + 이유', async ({ browser }) => {
    // TP5105-05 — 조회 역할(tview)의 실제 옮기기 요청은 403. 화면은 그 응답(detail.msg가 없으면)을 권한 거절 이유로 창 안에 띄운다(원본 저장 실패 문구 아님)
    const vw = await newPage(browser, 'tview');
    const real = await vw.request.post(`/api/v1/areas/${area}/entities/${goods}/move`, { headers: { 'idempotency-key': randomUUID() }, data: { to: dst, baseSeq: 0 } });
    expect(real.status(), `조회 역할 옮기기 — ${await real.text()}`).toBe(403);
    const body = (await real.json()) as { code: string; detail?: { msg?: string } };
    expect(['FORBIDDEN', 'FORBIDDEN_SCOPE']).toContain(body.code);
    const why = body.detail?.msg ?? (body.code === 'FORBIDDEN_SCOPE' ? '내 업무 범위 밖의 영역이라 옮기지 않았습니다 — 관리자에게 범위를 요청하세요' : '두 영역 모두 모델 편집 권한이 있어야 옮길 수 있습니다 — 권한이 없어 옮기지 않았습니다');
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p, 'MV상품');
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeEnabled();
    // 창을 연 사이 권한이 회수된 경우 — 실제 서버 403 응답 그대로를 돌려준다
    await p.route('**/entities/*/move', (r) => r.fulfill({ status: real.status(), contentType: 'application/json', body: JSON.stringify(body) }));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(dlg.getByRole('status')).toHaveText(why);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    await expect(toast(p, '이 영역을 저장하지 못해 옮기지 않았습니다')).toHaveCount(0);
    await p.unroute('**/entities/*/move');
    expect(await docOf(p, area), '원본 그대로').toContain('MV상품');
    // 편집 역할이 없으면 메뉴 숨김
    await openModel(vw, area);
    await openTree(vw);
    await treeRow(vw, 'MV상품').click({ button: 'right' });
    await expect(vw.getByRole('menuitem', { name: '선택' })).toBeVisible();
    await expect(vw.getByRole('menuitem', { name: /다른 영역으로 옮기기/ })).toHaveCount(0);
    // 결재 중 영역 — 흐리게 + 이유
    await openModel(p, rv);
    await openTree(p);
    await treeRow(p, 'MW부모').click({ button: 'right' });
    const mv = p.getByRole('menuitem', { name: /^다른 영역으로 옮기기…/ });
    await expect(mv).toHaveAttribute('aria-disabled', 'true');
    await expect(mv).toHaveAttribute('title', /.+/);
  });

  test('[BH-model-423] [옮기기] — 이 영역 저장 실패 → 아무것도 옮기지 않고 ‘이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침한 뒤 다시 하세요’', async ({ browser }) => {
    // 원본 반영 실패 응답(collab이 원본 쓰기를 거절 — 409 CONFLICT_STATE collab_rejected)을 받은 경우. 실패를 실제로 만들 수 없어 응답만 바꾼다
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p, 'MV상품');
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await p.route('**/entities/*/move', (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: 'CONFLICT_STATE', message: '옮기지 않았습니다. 상태가 바뀌었습니다. 새로고침한 뒤 다시 시도하세요', detail: { reason: 'collab_rejected', issues: [] } }) }));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, '이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침한 뒤 다시 하세요')).toBeVisible();
    await expect(dlg).toBeHidden();
    await expect(node(p, goods)).toBeVisible();
    expect(await docOf(p, area)).toContain('MV상품');
    expect(await docOf(p, dst)).not.toContain('MV상품');
  });

  test('[BH-model-424] [옮기기] — 대상 영역 저장 실패 → 이 영역을 원래대로 되돌리고 ‘대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다’', async ({ browser }) => {
    // 대상 반영 실패 응답(서버가 원본을 되돌리고 500 SERVER_INTERNAL — 계약 X-01). 실패를 실제로 만들 수 없어 응답만 바꾼다
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p, 'MV상품');
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await p.route('**/entities/*/move', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'SERVER_INTERNAL', message: '저장하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요', detail: { collabStatus: 500 } }) }));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, '대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다')).toBeVisible();
    await expect(dlg).toBeHidden();
    await expect(node(p, goods)).toBeVisible();
    expect(await docOf(p, area)).toContain('MV상품');
  });

  test('[BH-model-425] [취소] · Esc — 창이 닫히고 연 곳으로 포커스', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    let dlg = await openMove(p, 'MV상품');
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(treeRow(p, 'MV상품')).toBeFocused();
    dlg = await openMove(p, 'MV상품', area, false);
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    await expect(treeRow(p, 'MV상품')).toBeFocused();
    expect(await docOf(p, area)).toContain('MV상품');
  });

  test('[BH-model-425] 실행 직전 계획을 다시 읽는 중 [취소] — 요청을 멈추고 창을 닫으며 옮기지 않음 · 옮기기 요청을 보낸 뒤엔 결과까지 [취소] · Esc 막힘', async ({ browser }) => {
    // TP5105-01 — model.html 3460 ~ 3465. 다시 읽는 계획 요청(세 번째 move-plan)을 붙잡아 두고 [취소]
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p, 'MV상품');
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeEnabled();
    const moves: string[] = [];
    p.on('request', (r) => void (r.method() === 'POST' && /\/entities\/[^/]+\/move$/.test(r.url()) && moves.push(r.url())));
    let release: (() => void) | null = null;
    await p.route(/\/move-plan(\?|$)/, (r) => new Promise<void>((ok) => (release = () => void r.continue().then(ok, ok))));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect.poll(() => !!release, { message: '계획 다시 읽기 요청' }).toBe(true);
    await expect(dlg.getByRole('button', { name: '취소' })).toBeEnabled();
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    (release as (() => void) | null)?.();
    await p.unroute(/\/move-plan(\?|$)/);
    await p.waitForTimeout(1500);
    expect(moves, '닫힌 뒤 옮기기 요청 없음').toEqual([]);
    expect(await docOf(p, area), '원본 그대로').toContain('MV상품');
    expect(await docOf(p, dst), '대상에 없음').not.toContain('MV상품');
    // 옮기기 요청을 보낸 뒤 — 결과가 올 때까지 [취소] 흐리게 · Esc도 닫지 않는다(응답은 대상 실패로 돌려 실제로 옮기지 않는다)
    const d2 = await openMove(p, 'MV상품', area, false);
    await d2.getByLabel('옮길 업무 영역').selectOption(dst);
    await expect(d2.getByRole('button', { name: '옮기기' })).toBeEnabled();
    let answer: (() => void) | null = null;
    await p.route('**/entities/*/move', (r) => new Promise<void>((ok) => (answer = () => void r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'SERVER_INTERNAL', message: '저장하지 않았습니다. 일시적인 오류입니다. 잠시 후 다시 시도하세요' }) }).then(ok, ok))));
    await d2.getByRole('button', { name: '옮기기' }).click();
    await expect.poll(() => !!answer, { message: '옮기기 요청' }).toBe(true);
    await expect(d2.getByRole('button', { name: '취소' })).toBeDisabled();
    // 단추 · 칸이 모두 흐려 포커스가 창 밖일 수 있다 — 창에 Esc를 직접 보낸다
    await d2.dispatchEvent('keydown', { key: 'Escape', bubbles: true });
    await p.waitForTimeout(300);
    await expect(d2).toBeVisible();
    (answer as (() => void) | null)?.();
    await expect(toast(p, '대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다')).toBeVisible();
    await expect(d2).toBeHidden();
    await p.unroute('**/entities/*/move');
  });

  test('[BH-model-510] 연결이 끊겼거나 서버 미저장 편집이 있을 때 [옮기기] → 옮기지 않고 ‘연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요’', async ({ browser }) => {
    // collab WebSocket의 페이지 → 서버 쓰기를 붙잡아 ‘서버에 저장되지 않은 편집’을 만든다(model-g6b01 033과 같은 방법)
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
    const hold = { on: false };
    await ctx.routeWebSocket(/\/collab/, (ws) => {
      const srv = ws.connectToServer();
      ws.onMessage((m) => (hold.on ? undefined : srv.send(m)));
      srv.onMessage((m) => ws.send(m));
      ws.onClose((code, reason) => void srv.close({ code, reason }).catch(() => undefined));
      srv.onClose((code, reason) => void ws.close({ code, reason }).catch(() => undefined));
    });
    const lr = await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
    expect(lr.status(), 'tmod 로그인').toBe(200);
    const p = await ctx.newPage();
    track(p);
    const moves: string[] = [];
    p.on('request', (r) => void (r.method() === 'POST' && /\/entities\/[^/]+\/move$/.test(r.url()) && moves.push(r.url())));
    await openModel(p, area);
    hold.on = true;
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await p.keyboard.press('Enter');
    const ren = p.locator('#cv .ren-in');
    await expect(ren).toBeVisible();
    await ren.fill('MV미저장');
    await ren.press('Enter');
    await openTree(p);
    await treeRow(p, 'MV상품').click({ button: 'right' });
    await p.getByRole('menuitem', { name: '다른 영역으로 옮기기…' }).click();
    const dlg = p.getByRole('dialog', { name: '‘MV상품’ 다른 영역으로 옮기기' });
    await expect(dlg.getByLabel('옮길 업무 영역')).toBeEnabled();
    await dlg.getByLabel('옮길 업무 영역').selectOption(dst);
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(dlg.getByRole('status')).toHaveText('연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요');
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    // 원본 저장이 확인되지 않았으니 서버에 옮기기를 보내지 않았다 — 대상에도 이력에도 없음
    expect(moves, '옮기기 요청 없음').toEqual([]);
    const other = await newPage(browser, 'tmod');
    expect(await docOf(other, area)).toContain('MV상품');
    expect(await docOf(other, dst)).not.toContain('MV상품');
  });
});

/* ═════════════ 9. 검증 패널 한 번에 처리 · 정의 한 번에 입력 · 엑셀 불일치 — 제품에 없음 ═════════════ */
test.describe('검증 패널 한 번에 처리 · 정의 한 번에 입력', () => {
  let area = '';
  let ids = { c: '', o: '' };
  test.beforeAll(async ({ browser }) => {
    area = await mkArea('한번에');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => {
      ids = custOrd(d, 'BK');
      // FK 후보 — 주문에 고객번호(부모 키 물리명 그대로 · 타입 다름), 부모를 못 찾는 컬럼(없는 테이블)
      addEntity(d, { id: `e-bkx-${RUN}`, name: 'BK배송', phys: 'BK_DLVR', desc: 'BK 배송을 관리한다', attrs: [A('a-bkx1', 'BK배송번호', 'BK_DLVR_NO', 'V', 10, { pk: true, nn: true, desc: '' }), A('a-bkx2', 'BK고객번호', 'BK_CUST_NO', 'N', 5, { desc: '', fkCand: { table: 'BK_CUST', column: 'BK_CUST_NO' } }), A('a-bkx3', '없는부모번호', 'BK_NONE_NO', 'V', 10, { desc: '', fkCand: { table: 'BK_NONE', column: null } })] });
      // 이미 이어진 관계의 자식 컬럼 타입이 부모 키(V10)와 다름(484) · 엑셀 불일치 표시(489)
      addEntity(d, { id: `e-bky-${RUN}`, name: 'BK반품', phys: 'BK_RTN', desc: 'BK 반품을 관리한다', xDiff: { n: ['BK회수'], d: [] }, attrs: [A('a-bky1', 'BK반품번호', 'BK_RTN_NO', 'V', 10, { pk: true, nn: true }), A('a-bky2', 'BK고객번호', 'BK_CUST_NO', 'N', 5)] });
      addRelation(d, { id: `r-bky-${RUN}`, from: ids.c, to: `e-bky-${RUN}`, kind: 'nonid', name: '반품하다', card: '0n', opt: 'may', fk: [{ child: 'a-bky2', parent: 'a-BKc1' }] });
      placeAll(d, [`e-bkx-${RUN}`, `e-bky-${RUN}`]);
    });
  });
  async function openCheck(p: Page): Promise<Locator> {
    await openModel(p, area, '&check=1');
    const pn = p.locator('#pn-check');
    await expect(pn).toBeVisible();
    return pn;
  }

  test('[BH-model-483] [관계 한 번에 만들기] — 처리하지 못한 후보는 만들지 않고 구조 묶음에 후보마다 이유 한 줄(‘… 부모 테이블 ‘<테이블>’(물리명)을 이 영역에서 찾지 못했습니다’)', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const pn = await openCheck(p);
    await pn.getByRole('button', { name: '관계 한 번에 만들기' }).click();
    await expect(pn).toContainText(/부모 테이블 ‘BK_NONE’\(물리명\)을 이 영역에서 찾지 못했습니다/);
  });

  test('[BH-model-484] [부모 키 타입으로 맞추기] — FK 컬럼 타입 · 길이 · 도메인을 부모 키와 같게 · 토스트 ‘FK <n>개의 타입 · 길이 · 도메인을 부모 키에 맞췄습니다’ + [실행 취소]', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const pn = await openCheck(p);
    await pn.getByRole('button', { name: '부모 키 타입으로 맞추기' }).click();
    const t = toast(p, /FK \d+개의 타입 · 길이 · 도메인을 부모 키에 맞췄습니다/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  });

  async function openDefBulk(p: Page): Promise<Locator> {
    const pn = await openCheck(p);
    await pn.getByRole('button', { name: /정의 · 설명 한 번에 입력|한 번에 입력/ }).first().click();
    const dlg = p.getByRole('dialog', { name: /정의 · 설명 한 번에 입력/ });
    await expect(dlg).toBeVisible();
    return dlg;
  }

  test('[BH-model-486] 정의 · 설명 한 번에 입력 — 여러 줄 붙여 넣기(엑셀 규칙) · 한 열이면 아래로 채움 · 안내 ‘붙여 넣은 <n>줄 중 <n>칸을 채웠습니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const dlg = await openDefBulk(p);
    const first = dlg.getByRole('textbox').first();
    await first.focus();
    await p.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', '첫 정의\n\n셋째 정의');
      document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(dlg).toContainText(/붙여 넣은 3줄 중 2칸을 채웠습니다 · 빈 줄 1개는 그 칸을 그대로 두었습니다/);
  });

  test('[BH-model-487] [정의 채울 엑셀 받기] — 모든 엔터티 · 속성을 ‘엔터티명 · 속성명 · 정의’ 양식으로 내려받음 · 안내 ‘<파일> — <n>행을 받았습니다 …’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const dlg = await openDefBulk(p);
    const dl = p.waitForEvent('download');
    await dlg.getByRole('button', { name: '정의 채울 엑셀 받기' }).click();
    // 양식 파일은 CSV(목업 model.html 1432 — ‘…_정의입력_v<버전>.csv’)
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/_정의입력_v.+\.csv$/);
    // 내용 — 머리글 + 엔터티(속성 칸 빔) · 속성 행. 첫 글자는 엑셀이 UTF-8로 열게 하는 표식
    const csv = readFileSync(await file.path(), 'utf8');
    expect(csv.charCodeAt(0), 'UTF-8 표식').toBe(0xfeff);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('엔터티명,속성명,정의');
    expect(lines.slice(1).sort()).toEqual(
      [
        'BK고객,,BK 고객 정보를 관리한다', 'BK고객,BK고객번호,BK고객번호을 나타내는 값입니다',
        'BK주문,,BK 주문 정보를 관리한다', 'BK주문,BK주문번호,BK주문번호을 나타내는 값입니다',
        'BK배송,,BK 배송을 관리한다', 'BK배송,BK배송번호,', 'BK배송,BK고객번호,', 'BK배송,없는부모번호,',
        'BK반품,,BK 반품을 관리한다', 'BK반품,BK반품번호,BK반품번호을 나타내는 값입니다', 'BK반품,BK고객번호,BK고객번호을 나타내는 값입니다',
      ].sort(),
    );
    await expect(dlg).toContainText(/— \d+행을 받았습니다/);
  });

  test('[BH-model-488] [채운 엑셀 올리기] — 정의 칸만 이름으로 짝지어 채움 · ‘올린 파일에서 정의 <n>건을 읽었습니다 … — [저장]하면 반영됩니다’', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const dlg = await openDefBulk(p);
    const fc = p.waitForEvent('filechooser');
    await dlg.getByRole('button', { name: '채운 엑셀 올리기' }).click();
    await (await fc).setFiles({ name: 'def.csv', mimeType: 'text/csv', buffer: Buffer.from('엔터티명,속성명,정의\nBK고객,BK고객번호,고객 식별 번호\n') });
    await expect(dlg).toContainText(/올린 파일에서 정의 \d+건을 읽었습니다.* — \[저장\]하면 반영됩니다/);
  });

  test('[BH-model-489] 엑셀 불일치 [값 고르기] → 행마다 고르고 [고른 값으로 정리] — 불일치 표시 지움 · 토스트 ‘엑셀 불일치 <n>건을 고른 값으로 정리했습니다 …’ + [실행 취소]', async ({ browser }) => {
    const p = await newPage(browser, 'tmod');
    const pn = await openCheck(p);
    await pn.getByRole('button', { name: '값 고르기' }).click();
    const dlg = p.getByRole('dialog', { name: /값 고르기|불일치/ });
    await dlg.getByRole('radio').first().check();
    await dlg.getByRole('button', { name: '고른 값으로 정리' }).click();
    const t = toast(p, /엑셀 불일치 \d+건을 고른 값으로 정리했습니다/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  });
});

/* ═════════════ 10. 삭제(30일 보관)된 영역 ═════════════ */
test('[BH-model-527] 삭제(30일 보관)된 업무 영역을 열 때 — 조회 전용 · 안내 ‘…되살리려면 시스템 홈 보관함에서 [되살리기]’ · 편집 버튼 흐리게 + ‘사용 중지 · 삭제한 업무 영역입니다’', async ({ browser }) => {
  // T-P6-405 · D-190 · F-1836: areasGet이 보관 중 영역을 lifeState deleted · purgeDate로 주고, collab은 조회 전용으로 연다(화면 판정 modelRules deletedAreaOf)
  const area = await mkArea('삭제영역');
  const g = await adm!.get(`/api/v1/areas/${area}`);
  const rev = ((await g.json()) as { rev: number }).rev;
  const r = await adm!.post(`/api/v1/areas/${area}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind: 'delete', why: '' } });
  expect(r.ok(), `영역 삭제(30일 보관) — ${await r.text()}`).toBe(true);
  const p = await newPage(browser, 'tmod');
  await openModel(p, area);
  await expect(p.getByText(/되살리려면 시스템 홈 보관함에서 \[되살리기\]/).first()).toBeVisible();
  await expect(p.locator('[aria-disabled="true"][title*="사용 중지 · 삭제한 업무 영역입니다"]').first()).toBeVisible();
});

/* ═════════════ 11. 저장 때 영역이 정리됨 ═════════════ */
test('[BH-model-035][F-1837] 저장 시 — 영역이 다른 곳에서 사용 중지됐으면 서버에 쓰지 않고 브라우저 복구 사본 · 상태 ‘영역 정리됨’ · 토스트', async ({ browser }) => {
  // 화면 쪽 복구 사본(dbm-recover:<사용자>:<영역>:v<버전>) · 문구는 단위 시험(model-collab-* [BH-model-035])이 본다.
  // T-P6-G7B(F-1837): state 알림에 areaClosed(off · deleted)를 싣고 화면이 그것으로 ‘영역 정리됨’ 잠김을 건다 — fixme 해제.
  // ‘저장하려는 순간’ = 이 페이지 → 서버 쓰기만 붙잡아(서버 → 페이지 알림은 그대로) 편집이 서버에 닿기 전에 다른 곳(관리자 API)에서 사용 중지
  // T-P6-G6B2 확인(F-1837 ③): collab은 정리를 저장 거절이 아니라 즉시 조회 전용 state 알림으로 따른다(T-P6-407 · D-194) — 알림에 이유가 없어 화면이 ‘영역 정리됨’으로 가지 못한다(켜면 ‘조회 전용’만 보이고 실패)
  const area = await mkArea('정리저장');
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const hold = { on: false };
  await ctx.routeWebSocket(/\/collab/, (ws) => {
    const srv = ws.connectToServer();
    ws.onMessage((m) => (hold.on ? undefined : srv.send(m)));
    srv.onMessage((m) => ws.send(m));
    ws.onClose((code, reason) => void srv.close({ code, reason }).catch(() => undefined));
    srv.onClose((code, reason) => void ws.close({ code, reason }).catch(() => undefined));
  });
  const lr = await ctx.request.post('/api/v1/auth/login', { data: { id: 'tmod', password: testPassword() } });
  expect(lr.status(), 'tmod 로그인').toBe(200);
  const p = await ctx.newPage();
  track(p);
  await openModel(p, area);
  // 저장하려는 편집 — 메모 하나(쓰기는 서버에 닿지 않는다)
  hold.on = true;
  const tool = p.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="메모"]');
  await expect(tool, '메모 도구').toBeVisible({ timeout: 30_000 });
  await tool.click();
  await p.locator('#cv').click({ position: { x: 160, y: 200 } });
  const ta = p.locator('.memo textarea').first();
  await ta.fill(`P3COV 정리 전 메모 ${RUN}`);
  await ta.press('Escape');
  await expect(p.locator('#savest')).not.toContainText('저장됨(서버)');
  const g = await adm!.get(`/api/v1/areas/${area}`);
  const rev = ((await g.json()) as { rev: number }).rev;
  const r = await adm!.post(`/api/v1/areas/${area}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind: 'off', why: `P3COV 저장 중 정리 ${RUN}` } });
  expect(r.ok(), `영역 사용 중지 — ${await r.text()}`).toBe(true);
  await p.keyboard.press('Control+s');
  await expect(p.getByText('이 업무 영역이 다른 곳에서 삭제되거나 사용 중지되어 서버에 저장하지 않았습니다').first()).toBeVisible({ timeout: 30_000 });
  await expect(p.getByText('영역 정리됨').first()).toBeVisible();
  await expect(p.getByText('편집은 이 브라우저에 보관했습니다').first()).toBeVisible();
  // 복구 사본은 IndexedDB neodb-recover(recover/store.ts — 목업 localStorage 대신 Q-S2) — 키 dbm-recover:<사용자>:<영역>:v<버전>:<열기 id>
  const keys = () => p.evaluate(async () => {
    const dbs = await indexedDB.databases();
    if (!dbs.some((d) => d.name === 'neodb-recover')) return [] as string[];
    return new Promise<string[]>((ok) => {
      const req = indexedDB.open('neodb-recover');
      req.onerror = () => ok([]);
      req.onsuccess = () => {
        const db = req.result;
        const names = [...db.objectStoreNames];
        if (!names.length) { db.close(); ok([]); return; }
        const tx = db.transaction(names, 'readonly');
        const out: string[] = [];
        let left = names.length;
        for (const s of names) {
          const c = tx.objectStore(s).getAllKeys();
          c.onsuccess = () => { out.push(...c.result.map(String)); if (--left === 0) { db.close(); ok(out); } };
        }
      };
    });
  });
  await expect.poll(async () => (await keys()).some((k) => k.startsWith('dbm-recover:') && k.includes(`:${area}:v`)), { timeout: 30_000, message: '브라우저 복구 사본' }).toBe(true);
});

