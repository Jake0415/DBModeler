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
    // 다시 만들고 [확정 (Enter)] → 관계와 FK가 한 번에 저장(서버본에 둘 다 — 관계의 fk 짝이 부모 키 a-up1을 가리키고 그 자식 속성이 자식 엔터티에 있음)
    await linkNonId(p, P, '재고');
    await expect(dw).toBeVisible();
    await dw.getByRole('button', { name: '확정 (Enter)' }).click();
    await expect(dw).toHaveCount(0);
    await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
    const done = await serverItems(p, area);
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

/* ═════════════ 7. 참조 가져오기 · 트리 끌어 놓기 · 트리 메뉴 — 제품에 없음 ═════════════ */
const NO_REF = 'P5 배정(D-094 덧붙임 1 — P5:모델링 완성도 W2): 다른 영역 엔터티를 참조로 가져오는 경로(시스템 전체 ERD [참조로 가져오기] · 모델 트리 끌어 놓기 · 트리 ‘지금 영역에 참조 추가’)가 아직 없음(T-P3-042 확인 — 가져온 참조의 갱신만 있음)';
test.describe('참조 가져오기', () => {
  let src = '', dst = '';
  test.beforeAll(async ({ browser }) => {
    src = await mkArea('참조가져오기원본');
    dst = await mkArea('참조가져오기대상');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, src, (d) => custOrd(d, 'RS'));
  });
  const tree = (p: Page) => p.getByRole('navigation', { name: '모델 트리' });

  test('[BH-model-110] 시스템 전체 ERD 공통 카드 [참조로 가져오기] → 참조 엔터티를 넣고 캔버스로 돌아가 선택 · 토스트 ‘공통 영역의 ‘<엔터티>’을(를) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다’', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst, '&sys=1');
    await p.getByRole('button', { name: '참조로 가져오기' }).first().click();
    await expect(toast(p, /공통 영역의 ‘.+’을\(를\) 참조로 가져왔습니다 — 원본은 공통 영역에서만 수정됩니다/)).toBeVisible();
    await expect(p.locator('#rp')).toBeVisible();
  });

  test('[BH-model-111] 이미 이 영역에 같은 엔터티가 있으면 ‘이미 이 영역에서 참조 중입니다’ · ‘… 참조로 가져올 필요가 없습니다’', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst, '&sys=1');
    await p.getByRole('button', { name: '참조로 가져오기' }).first().click();
    await openModel(p, dst, '&sys=1');
    await expect(p.getByText('참조 중', { exact: true }).first()).toBeVisible();
  });

  test('[BH-model-395] 트리 끌어 놓기 — 같은 시스템 확정본 있는 영역 엔터티 → 참조로 놓고 ‘… v<n> 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다’ + [실행 취소]', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await tree(p).getByRole('treeitem').filter({ hasText: 'RS고객' }).first().dragTo(p.locator('#cv'));
    const t = toast(p, /‘RS고객’을\(를\) .+ v\d+ 확정본에서 참조로 가져왔습니다 — 관계만 맺을 수 있고, 준수율에는 세지 않습니다/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  });

  test('[BH-model-396] 트리 끌어 놓기 — 다른 시스템 영역 엔터티 → ‘다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다’', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await tree(p).getByRole('treeitem').filter({ hasText: OTHER }).first().dragTo(p.locator('#cv'));
    await expect(toast(p, '다른 시스템의 엔터티는 참조할 수 없습니다 — 같은 시스템 안에서만 참조합니다')).toBeVisible();
  });

  test('[BH-model-397] 트리 끌어 놓기 — 확정본이 없는 영역 엔터티 → ‘<영역>에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다’', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await tree(p).getByRole('treeitem').filter({ hasText: 'RS고객' }).first().dragTo(p.locator('#cv'));
    await expect(toast(p, /에는 아직 확정본이 없어 참조할 수 없습니다 — 원본이 확정된 뒤 참조합니다/)).toBeVisible();
  });

  test('[BH-model-398] 트리 끌어 놓기 — 이미 참조 중인 엔터티 → 그 참조로 이동 · ‘이미 참조하고 있습니다 — ‘<엔터티>’’', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    for (let i = 0; i < 2; i++) await tree(p).getByRole('treeitem').filter({ hasText: 'RS고객' }).first().dragTo(p.locator('#cv'));
    await expect(toast(p, '이미 참조하고 있습니다 — ‘RS고객’')).toBeVisible();
  });

  test('[BH-model-415] 트리 메뉴 ‘지금 영역(<영역>)에 참조 추가’ — 끌어 놓기와 같은 참조 추가(같은 시스템 · 확정본 조건)', async ({ browser }) => {
    test.fixme(true, NO_REF);
    const p = await newPage(browser, 'tmod');
    await openModel(p, dst);
    await tree(p).getByRole('treeitem').filter({ hasText: 'RS고객' }).first().click({ button: 'right' });
    await p.getByRole('menuitem', { name: /지금 영역\(.+\)에 참조 추가/ }).click();
    await expect(toast(p, /아직 확정본이 없어 참조할 수 없습니다|확정본에서 참조로 가져왔습니다/)).toBeVisible();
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

/* ═════════════ 8. 다른 영역으로 옮기기 — 제품에 없음 ═════════════ */
const NO_MOVE = 'P5 배정(D-094 덧붙임 1 — P5:영역 이동): 엔터티 ‘다른 영역으로 옮기기…’(트리 메뉴 · 창 · 이동 API)가 아직 없음(T-P3-042 확인)';
test.describe('다른 영역으로 옮기기', () => {
  let area = '';
  let ids = { c: '', o: '' };
  test.beforeAll(async ({ browser }) => {
    area = await mkArea('옮기기');
    await mkArea('옮기기대상');
    const p = await newPage(browser, 'tmod');
    await seedDoc(p, area, (d) => (ids = custOrd(d, 'MV')));
  });
  async function openMove(p: Page, a = area): Promise<Locator> {
    await openModel(p, a);
    await p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: 'MV고객' }).first().click({ button: 'right' });
    await p.getByRole('menuitem', { name: '다른 영역으로 옮기기…' }).click();
    const dlg = p.getByRole('dialog', { name: /‘MV고객’ 다른 영역으로 옮기기/ });
    await expect(dlg).toBeVisible();
    return dlg;
  }

  test('[BH-model-419] 창 ‘‘<엔터티>’ 다른 영역으로 옮기기’ — 같은 시스템 다른 영역 목록 · 영향 목록 · ‘Ctrl+Z로 되돌릴 수 없습니다 …’', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await expect(dlg.getByRole('radio', { name: /옮기기대상/ })).toBeChecked();
    await expect(dlg).toContainText('Ctrl+Z로 되돌릴 수 없습니다');
  });

  test('[BH-model-420] 같은 시스템에 다른 영역이 없을 때 — 안내 ‘같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.’ · [옮기기] 비활성 · 포커스 [취소]', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmodin');
    const dlg = await openMove(p);
    await expect(dlg).toContainText('같은 시스템에 다른 업무 영역이 없습니다 — 시스템 홈에서 영역을 먼저 만듭니다.');
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
    await expect(dlg.getByRole('button', { name: '취소' })).toBeFocused();
  });

  test('[BH-model-421] 불가 영역 고르기 — 이유(편집 권한 없음 · 결재 진행 중 · 확정본) · [옮기기] 비활성', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await dlg.getByRole('radio', { name: /\(불가\)/ }).first().check({ force: true });
    await expect(dlg).toContainText(/편집 권한이 없습니다|결재가 진행 중입니다 — 회수한 뒤 옮깁니다|확정본입니다 — 그 영역에서 새 작업 버전을 먼저 시작합니다/);
    await expect(dlg.getByRole('button', { name: '옮기기' })).toBeDisabled();
  });

  test('[BH-model-422] [옮기기] — 대상 영역에 넣고 토스트 ‘‘<엔터티>’을(를) <영역>(으)로 옮겼습니다’ + [<영역> 열기] · 감사 ‘엔터티 영역 이동’', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await dlg.getByRole('button', { name: '옮기기' }).click();
    const t = toast(p, /‘MV고객’을\(를\) .+옮기기대상.+\(으\)로 옮겼습니다/);
    await expect(t).toBeVisible();
    await expect(t.getByRole('button', { name: /열기/ })).toBeVisible();
    const r = await adm!.get(`/api/v1/audit/events?q=${encodeURIComponent('엔터티 영역 이동')}&limit=20`);
    expect(((await r.json()) as { items: Array<{ act: string }> }).items.map((x) => x.act)).toContain('엔터티 영역 이동');
  });

  test('[BH-model-423] [옮기기] — 이 영역 저장 실패 → 아무것도 옮기지 않고 ‘이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침한 뒤 다시 하세요’', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await p.route('**/move**', (r) => r.fulfill({ status: 500, body: '{}' }));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, '이 영역을 저장하지 못해 옮기지 않았습니다 — 새로고침한 뒤 다시 하세요')).toBeVisible();
    await expect(node(p, ids.c)).toBeVisible();
  });

  test('[BH-model-424] [옮기기] — 대상 영역 저장 실패 → 이 영역을 원래대로 되돌리고 ‘대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다’', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await p.route('**/move**', (r) => r.fulfill({ status: 409, body: '{}' }));
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(toast(p, '대상 영역에 저장하지 못해 옮기지 않았습니다 — 이 영역은 원래대로 되돌렸습니다')).toBeVisible();
    await expect(node(p, ids.c)).toBeVisible();
  });

  test('[BH-model-425] [취소] · Esc — 창이 닫히고 연 곳으로 포커스', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    let dlg = await openMove(p);
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    dlg = await openMove(p);
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toBeHidden();
    await expect(p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: 'MV고객' }).first()).toBeFocused();
  });

  test('[BH-model-510] 연결이 끊겼거나 서버 미저장 편집이 있을 때 [옮기기] → 옮기지 않고 ‘연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요’', async ({ browser }) => {
    test.fixme(true, NO_MOVE);
    const p = await newPage(browser, 'tmod');
    const dlg = await openMove(p);
    await p.context().setOffline(true);
    await dlg.getByRole('button', { name: '옮기기' }).click();
    await expect(p.getByText('연결이 끊겼거나 서버에 저장되지 않은 편집이 있어 지금은 옮길 수 없습니다 — 서버 저장이 확인된 뒤 옮기세요')).toBeVisible();
    await p.context().setOffline(false);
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
  test.fixme(true, 'P6 배정(D-094 덧붙임 1 · D-070): 업무 영역 삭제(30일 보관) · 사용 중지 기능(area.manage — API · 시스템 홈 보관함)이 없어 삭제된 영역을 만들 수 없음 · 안내 문구도 없음');
  const area = await mkArea('삭제영역');
  const r = await adm!.delete(`/api/v1/areas/${area}`, { headers: { 'idempotency-key': randomUUID() } });
  expect(r.ok(), `영역 삭제 — ${await r.text()}`).toBe(true);
  const p = await newPage(browser, 'tmod');
  await openModel(p, area);
  await expect(p.getByText(/되살리려면 시스템 홈 보관함에서 \[되살리기\]/).first()).toBeVisible();
  await expect(p.locator('[aria-disabled="true"][title*="사용 중지 · 삭제한 업무 영역입니다"]').first()).toBeVisible();
});

