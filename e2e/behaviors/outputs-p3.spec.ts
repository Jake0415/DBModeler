// T-P3-504 산출물(SC-38) E2E — 나머지 카드 만들기 → 완료 → 내려받기, 개인정보 사유 창 · 역할 막음 · 403, 공식 ERD(PDF · PNG · SVG) 한글 렌더.
// 기대 근거(목업 = 사양): outputs.html 40 ~ 46(카드 · 형식) · 140 ~ 149(goWhy — 개인정보 역할) · 167 ~ 178(카드 내용 · 열) · 195 ~ 210(만들기 · 사유 창 · 최근 만든 산출물),
//   docs/impl/trace/behaviors/outputs.json BH-outputs-005 · 014 · 022 ~ 024, 결정 D-095 ②(개인정보 = da · owner · auditor), 29-rbac-r2 R-14(거절도 감사).
// 데이터: 화면 · API로만(DB 직접 쓰기 없음) — 개인정보 도메인 · 용어 신청 → 승인, 엑셀 정의서 가져오기 → 표준 맞추기 → 확정(v1) → 테이블 하나 더 → 확정(v2).
// PNG는 고정 기준 그림과 비교하지 않는다(글꼴 차이로 흔들림) — 크기 · 그려진 픽셀만 보고, 한글은 PDF 글자 추출 · SVG 글자로 확인한다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import ExcelJS from 'exceljs';
import { expect, request, test, type APIRequestContext, type Browser, type Download, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { pdfText } from '../fixtures/pdf-text';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { auditRows, collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, acceptDownloads: true });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const AREA = 'O504 산출물';
const CUST = 'O504_CUST_M', ORD = 'O504_ORD_M', HIST = 'O504_ORDH_M';
const WA = { name: '산출검가', abbr: 'SCGA' }, WB = { name: '산출검나', abbr: 'SCGB' };
/** 개인정보 도메인을 쓰는 기관 용어 */
const PII = { name: `${WA.name}${WB.name}`, abbr: `${WA.abbr}_${WB.abbr}`, dom: '번호V87', method: '양방향' };
const PII_WHY = '개인정보 컬럼 목록은 DA · 기관 담당자 · 감리만 내려받을 수 있습니다';

let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let area = '';

test.afterAll('collab · worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

// ── 준비(API · 표준 맞추기 화면) ──
async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const key = () => ({ 'idempotency-key': randomUUID() });
/** 결재 승인: tda → (남으면) town */
async function approveAll(id: string): Promise<void> {
  let step = '';
  for (const who of ['tda', 'town']) {
    const c = await apiAs(who);
    const g = await c.get(`/api/v1/approvals/${id}`);
    expect(g.status(), await g.text()).toBe(200);
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(((await g.json()) as { rev: number }).rev) }, data: { why: 'O504 준비 승인' } });
    expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
    step = ((await r.json()) as { step: string }).step;
    await c.dispose();
    if (step === 'done') return;
  }
  throw new Error(`문서 ${id} 승인이 끝나지 않음(${step})`);
}
async function requestDict(title: string, items: Array<Record<string, unknown>>): Promise<void> {
  const c = await apiAs('tmod');
  const r = await c.post('/api/v1/approvals', { headers: key(), data: { type: 'dict', basket: `O504-${randomUUID()}`, title, why: 'O504 시험 자료', items } });
  expect(r.status(), `${title} — ${await r.text()}`).toBe(201);
  const id = ((await r.json()) as { id: string }).id;
  await c.dispose();
  await approveAll(id);
}
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({
  table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, table_description: `${tl} 정보를 관리한다`, description: `${tl}의 ${cl}`, ...o,
});
const pk: DefRow = { pk_yn: 'Y', required: 'Y' };
const V1_ROWS: DefRow[] = [
  col(CUST, '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk }),
  col(CUST, '고객', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100' }),
  col(CUST, '고객', PII.abbr, PII.name, 'VARCHAR2', { length: '87' }),
  col(ORD, '주문', 'ORDR_NO', '주문번호', 'VARCHAR2', { length: '50', ...pk }),
  col(ORD, '주문', 'ORDR_YMD', '주문일자', 'VARCHAR2', { length: '8' }),
  col(ORD, '주문', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', fk_ref_table: CUST, fk_ref_column: 'CUST_NO' }),
];
const V2_ROWS: DefRow[] = [
  col(HIST, '주문이력', 'ORDR_NO', '주문번호', 'VARCHAR2', { length: '50', ...pk }),
  col(HIST, '주문이력', 'ORDR_YMD', '주문일자', 'VARCHAR2', { length: '8' }),
];
async function importRows(target: { areaName: string } | { areaId: string }, rows: DefRow[]): Promise<string> {
  const mod = await apiAs('tmod');
  const to: Record<string, string> = 'areaName' in target ? { target: 'new_area', areaName: target.areaName } : { target: 'existing_area', areaId: target.areaId };
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { ...to, file: { name: 'O504.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  type Batch = { status: string; rev: number; areaId: string | null };
  const batch = async () => ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: Batch }).batch;
  await expect.poll(async () => (await batch()).status, { timeout: 60_000 }).toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String((await batch()).rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  const made = (await batch()).areaId!;
  await mod.dispose();
  return made;
}
type StdHead = { head: { state: string; stale: boolean }; items: Array<{ kind: string; st: string }> };
/** 작업 버전 ver의 판정이 최신이고 속성이 attrs개일 때까지 */
async function judged(ver: number, attrs: number): Promise<void> {
  const mod = await apiAs('tmod');
  await expect
    .poll(async () => {
      const l = (await (await mod.get(`/api/v1/areas/${area}/versions/${ver}/std-align?limit=200`)).json()) as StdHead;
      return l.head.state === 'fresh' && !l.head.stale && l.items.filter((x) => x.kind === 'attr').length >= attrs;
    }, { timeout: 90_000, message: `v${ver} 판정 최신 · 속성 ${attrs}` })
    .toBe(true);
  await mod.dispose();
}
/** 표준 맞추기 — ‘사전에 있음’ 행(기본으로 모두 체크)을 적용 */
async function applyStd(browser: Browser): Promise<void> {
  const p = await openAs(browser, BASE, 'tmod');
  await p.goto(`/standardize?area=${area}`);
  await p.locator('#chips').getByRole('button', { name: /^사전에 있음 [1-9]/ }).click({ timeout: 60_000 });
  await expect(p.locator('#rows tr').first()).toBeVisible();
  const on = p.locator('#rows input[type="checkbox"]:checked'), can = p.locator('#rows input[type="checkbox"]:not([disabled])');
  await expect.poll(async () => [(await can.count()) > 0, (await on.count()) === (await can.count())], { timeout: 15_000, message: '사전에 있음 행 기본 체크' }).toEqual([true, true]);
  await p.locator('#sd-apply').click();
  await p.getByRole('dialog', { name: '표준 맞추기 적용' }).getByRole('button', { name: '적용', exact: true }).click();
  await expect(p.locator('.toast').filter({ hasText: /표준 맞추기 — 적용 [1-9]/ }).last()).toBeVisible({ timeout: 30_000 });
  await p.context().close();
}
type Ver = { ver: number; rev: number; state: string; docId?: string | null; docVisible?: boolean };
/** 버전별 확정 신청 응답의 문서 번호(docId) */
const confDocs: Record<number, string> = {};
async function confirm(ver: number): Promise<void> {
  const mod = await apiAs('tmod');
  const now = async () => ((await (await mod.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Ver[] }).items;
  const v = (await now()).find((x) => x.state === 'edit')!;
  expect(v.ver, '작업 버전').toBe(ver);
  const post = (seq: number) => mod.post(`/api/v1/areas/${area}/versions/${ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: `O504 v${ver} 확정`, why: `O504 v${ver} 확정` } });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `v${ver} 확정 신청 — ${await r.text()}`).toBe(201);
  const doc = ((await r.json()) as { docId: string }).docId;
  confDocs[ver] = doc;
  await approveAll(doc);
  // 최종 승인이 다음 작업 버전을 함께 연다 — 없으면 연다
  if (!(await now()).some((x) => x.state === 'edit')) {
    const n = await mod.post(`/api/v1/areas/${area}/versions/${ver}/next`, { headers: key() });
    expect([200, 201], await n.text()).toContain(n.status());
  }
  await mod.dispose();
}

test.beforeAll('준비 — collab · worker · 시스템 · 개인정보 용어 · 영역 v1 · v2 확정', async ({ browser }) => {
  test.setTimeout(420_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const adm = await apiAs('tadm');
  const s = await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
  expect(s.status(), await s.text()).toBe(201);
  await adm.dispose();
  await requestDict('O504 단어', [WA, WB].map((w, i) => ({ key: `w${i}`, kind: 'word', op: 'add', name: w.name, abbr: w.abbr })));
  await requestDict('O504 도메인', [{ key: 'd', kind: 'domain', op: 'add', name: PII.dom, after: { dataType: 'VARCHAR2', length: 87, personal: true, encrypted: true, encryptMethod: PII.method } }]);
  // 가져온 속성은 이름 기준 표준 상태를 갖는다(D-180 — 목업 import.html 143 stdOf: 용어 이름이면 ok · 분해되면 comb).
  // 개인정보 속성이 ‘사전에 있음’(표준 맞추기로 용어 · 도메인 연결)을 거치게 — 단어만 있는 조합 이름(comb)으로 가져온 뒤 용어를 반영한다.
  // 공통 용어와 같은 이름(고객번호 · 주문일자 등)은 가져올 때 이미 표준(ok)이라 v2는 맞출 것이 없다(확정 신청 준비는 그대로 진행)
  area = await importRows({ areaName: AREA }, V1_ROWS);
  await requestDict('O504 용어', [{ key: 't', kind: 'term', op: 'add', name: PII.name, abbr: PII.abbr, dom: PII.dom, parts: [WA.name, WB.name] }]);
  await judged(1, 5); // FK 컬럼(주문.고객번호)은 판정 목록에 없을 수 있다
  await applyStd(browser);
  await confirm(1);
  await importRows({ areaId: area }, V2_ROWS);
  await judged(2, 7);
  await confirm(2);
});

// ── 화면 도우미 ──
async function openOutputs(browser: Browser, id: string): Promise<Page> {
  const p = await openAs(browser, BASE, id);
  await p.goto(`/outputs?area=${area}`);
  // 목업 outputs.html 126: ‘vN 확정본 (공식) · <문서 번호>’ — 버전 목록을 받은 뒤 열람 가능한 문서면 번호가 붙는다(outputsRules verOptionsOf · D-094 §6)
  // 이 계정이 v2 확정 문서를 열람할 수 있나 — 서버 버전 목록의 docVisible(F-449). tmod는 v2 확정 신청자라 반드시 열람한다
  const api = await apiAs(id);
  const rows = ((await (await api.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Ver[] }).items;
  await api.dispose();
  const v2 = rows.find((x) => x.ver === 2 && x.state !== 'edit');
  const v1 = rows.find((x) => x.ver === 1 && x.state !== 'edit');
  expect(v2, 'v2 확정본').toBeTruthy();
  expect(v1, 'v1 확정본').toBeTruthy();
  const seen = v2!.docVisible !== false;
  if (id === 'tmod') expect(seen, 'tmod는 v2 확정 신청자 — 문서 번호 열람').toBe(true);
  if (seen) expect(v2!.docId, 'v2 문서 번호 = 확정 신청 응답의 docId').toBe(confDocs[2]);
  // TP6602-01: 조회 전용(tview)은 확정 문서 결재선 밖 — 문서는 있으나(docId) 열람 불가(docVisible false)를 응답에서 명시 단언하고,
  // 화면 라벨은 서버 응답에서 만들지 않고 고정값(번호 없는 ‘vN 확정본 (공식)’ 두 줄)으로 확인한다
  if (id === 'tview') {
    expect([v2!.docId, v1!.docId], 'tview — v2 · v1 확정 문서 번호는 있다(확정을 만든 문서)').toEqual([confDocs[2], confDocs[1]]);
    expect([v2!.docVisible, v1!.docVisible], 'tview — v2 · v1 확정 문서 열람 불가').toEqual([false, false]);
    await expect(p.locator('#o-ver option').filter({ hasText: '확정본 (공식)' })).toHaveText(['v2 확정본 (공식)', 'v1 확정본 (공식)'], { timeout: 30_000 });
    await expect(p.locator('#o-ver option:checked')).toHaveText('v2 확정본 (공식)');
    return p;
  }
  // F-1764: 버전 목록을 받기 전에도 최신 확정본 한 줄(‘v2 확정본 (공식)’)은 그려진다 — 이전 확정본(v1)은 목록을 받은 뒤에만 생기므로
  // 확정본 선택지 전체(v2 · v1, 최신부터)를 기다려 목록 반영을 확인한 뒤 고른 값을 단언한다.
  // 꼬리: 열람 가능한 문서 = ‘ · <문서 번호>’, 문서는 있으나 열람 불가(docVisible false) = 꼬리 없음, 문서 기록 없음 = ‘ · 결재 문서 기록 없음’(목업 117 docTxt · outputsRules verOptionsOf)
  const tail = (r: Ver, doc: string | undefined): string => (!r.docId ? ' · 결재 문서 기록 없음' : r.docVisible !== false ? ` · ${doc}` : '');
  const v2Txt = `v2 확정본 (공식)${tail(v2!, confDocs[2])}`;
  await expect(p.locator('#o-ver option').filter({ hasText: '확정본 (공식)' })).toHaveText([v2Txt, `v1 확정본 (공식)${tail(v1!, confDocs[1])}`], { timeout: 30_000 });
  await expect(p.locator('#o-ver option:checked')).toHaveText(v2Txt);
  return p;
}
const cardOf = (p: Page, title: string) => p.locator('#cards button.ocard').filter({ has: p.locator('b', { hasText: new RegExp(`^${title}$`) }) });
async function pickCard(p: Page, title: string, fmt?: string): Promise<void> {
  await cardOf(p, title).click();
  await expect(p.locator('#o-title')).toHaveText(title);
  if (fmt) await p.locator('#o-fmt').selectOption(fmt);
}
interface Exp { id: string; status: string; fileName: string; format: string; renderMeta: Record<string, unknown> | null }
const bytesOf = async (d: Download): Promise<Buffer> => Buffer.concat((await (await d.createReadStream()).toArray()) as Buffer[]);
/** [만들기](사유가 있으면 사유 창) → 완료 알림 → 최근 만든 산출물 맨 위 행 [내려받기] */
async function makeAndGet(p: Page, row: RegExp, fileName: string, reason?: string): Promise<{ exp: Exp; bytes: Buffer }> {
  const list = `/api/v1/areas/${area}/exports`;
  const posted = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === list && r.ok(), { timeout: 30_000 });
  // 지금 있는 행에 표시한다 — 화면은 행을 작업 ID로 구분해 그리므로(key) 이번에 새로 생긴 행만 표시가 없다(TP3504-01)
  await expect(p.locator('#recent tr').first(), '최근 만든 산출물 목록').toBeVisible({ timeout: 30_000 });
  await p.locator('#recent tr').evaluateAll((trs) => trs.forEach((t) => t.setAttribute('data-e2e-before', '')));
  await p.locator('#o-go').click();
  if (reason) {
    const dlg = p.getByRole('dialog').filter({ hasText: '사유' });
    await dlg.locator('#rsn-in').fill(reason);
    await dlg.getByRole('button', { name: '확인', exact: true }).click();
  }
  const id = ((await (await posted).json()) as Exp).id;
  // 화면이 다시 부른 목록에 이 작업이 완료로 실릴 때까지 — 그 목록에서의 자리
  let at = -1;
  const listed = p.waitForResponse(async (r) => {
    if (r.request().method() !== 'GET' || new URL(r.url()).pathname !== list || !r.ok()) return false;
    at = ((await r.json()) as { items: Exp[] }).items.findIndex((x) => x.id === id && x.status === 'done');
    return at >= 0;
  }, { timeout: 120_000 });
  await expect(p.locator('.toast').filter({ hasText: `${fileName}을(를) 만들` }).last(), '만들기 끝 알림').toContainText(`${fileName}을(를) 만들었습니다`, { timeout: 120_000 });
  await listed;
  expect(at, '방금 만든 작업이 목록 맨 위').toBe(0);
  await expect(p.locator('#recent tr:not([data-e2e-before])'), `작업 ${id}의 새 행`).toHaveCount(1);
  const made = p.locator('#recent tr').nth(at).and(p.locator(':not([data-e2e-before])'));
  await expect(made).toContainText(row);
  await expect(made).toContainText(`${AREA} · v2 확정본`);
  const get = made.getByRole('button', { name: '내려받기', exact: true });
  await expect(get).toBeVisible();
  const [dl, res] = await Promise.all([p.waitForEvent('download'), p.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/exports/${id}/file`), get.click()]);
  expect(res.status()).toBe(200);
  expect(dl.suggestedFilename()).toBe(fileName);
  await expect(p.locator('.toast').last()).toContainText(/내려받았습니다 — 감사 로그에 기록/);
  const g = await p.request.get(`/api/v1/exports/${id}`);
  return { exp: (await g.json()) as Exp, bytes: await bytesOf(dl) };
}
/** xlsx → 시트 이름 → 행(글자) */
async function sheetsOf(b: Buffer): Promise<Record<string, string[][]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(b as unknown as ArrayBuffer);
  return Object.fromEntries(wb.worksheets.map((w) => [w.name, w.getSheetValues().slice(1).map((r) => ((r ?? []) as unknown[]).slice(1).map((v) => String(v ?? '')))]));
}

// ── 카드 · 형식 ──
test('[BH-outputs-005] 카드를 고르면 형식 목록이 그 산출물 것으로 — 정의서 xlsx · pdf, 준수검사 · 용어 · 검토 xlsx, 개인정보 xlsx · pdf, ERD pdf · png · svg, 변경 이력 xlsx · html', async ({ browser }) => {
  const p = await openOutputs(browser, 'tmod');
  const want: Array<[string, string[]]> = [
    ['테이블 정의서', ['xlsx', 'pdf']], ['표준 준수검사 결과', ['xlsx']], ['용어 사용 현황', ['xlsx']], ['개인정보 컬럼 목록', ['xlsx', 'pdf']],
    ['ERD', ['pdf', 'png', 'svg']], ['모델 검토 결과', ['xlsx']], ['변경 이력', ['xlsx', 'html']],
  ];
  for (const [title, fmts] of want) {
    await pickCard(p, title);
    await expect(p.locator('#o-fmt option'), title).toHaveText(fmts);
  }
  await p.context().close();
});

test.describe('나머지 카드 — 만들기 → 완료 → 내려받기 → 파일 내용', () => {
  test.describe.configure({ timeout: 240_000 });

  const complianceSums = async (browser: Browser) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '표준 준수검사 결과');
    const { bytes } = await makeAndGet(p, /표준 준수검사 결과/, `${AREA}_표준 준수검사 결과_v2.xlsx`);
    const c = (await (await p.request.get(`/api/v1/areas/${area}/compliance?basis=confirmed&ver=2`)).json()) as { rate: number; bad: number; ex: number; req: number; na: number; tot: number };
    await p.context().close();
    return { s: await sheetsOf(bytes), c };
  };

  test('표준 준수검사 결과 — 요약이 준수율 API와 같은 값 · 엔터티별 표의 열과 행', async ({ browser }) => {
    const { s, c } = await complianceSums(browser);
    expect(Object.keys(s)).toEqual(['요약', '엔터티별', '속성별', '예외 사유']);
    expect(c.tot, '대상이 있는 모델').toBeGreaterThan(0);
    const sum = s['요약']!.flat().join('\n');
    expect(sum).toContain(`준수율 ${c.rate}% (미준수 ${c.bad}, 예외 ${c.ex}, 신청 중 ${c.req}, 비대상 ${c.na}`);
    expect(sum).toContain('v2 확정본');
    expect(s['엔터티별']![1]).toEqual(['엔터티', '대상', '미준수', '예외', '비대상', '준수율']);
    expect(s['엔터티별']!.slice(2).map((r) => r[0])).toEqual(['고객', '주문', '주문이력']);
  });

  // T-P3-505 — 목업 outputs.html 168 compOf({ E: [e] }): 엔터티 자신도 대상 · 미준수에 센다
  test('표준 준수검사 결과 — 엔터티별 대상 · 미준수 · 예외 · 비대상의 합 = 요약(엔터티 자신도 센다)', async ({ browser }) => {
    const { s, c } = await complianceSums(browser);
    const n = (i: number) => s['엔터티별']!.slice(2).reduce((a, r) => a + Number(r[i]), 0);
    expect([n(1), n(2), n(3), n(4)]).toEqual([c.tot, c.bad, c.ex, c.na]);
  });

  test('용어 사용 현황 — 용어 · 물리명 · 도메인 · 사용 위치 수(많이 쓴 순)와 사용 위치', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '용어 사용 현황');
    const { bytes } = await makeAndGet(p, /용어 사용 현황/, `${AREA}_용어 사용 현황_v2.xlsx`);
    const s = await sheetsOf(bytes);
    const rows = s['용어 사용 현황']!;
    expect(rows[1]).toEqual(['용어', '물리명', '도메인', '사용 위치 수']);
    const counts = rows.slice(2).map((r) => Number(r[3]));
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(rows.find((r) => r[0] === '주문번호')).toEqual(['주문번호', 'ORDR_NO', expect.stringMatching(/\S/), '2']);
    expect(rows.find((r) => r[0] === PII.name)).toEqual([PII.name, PII.abbr, PII.dom, '1']);
    const where = s['사용 위치']!;
    expect(where).toContainEqual(['주문번호', ORD, 'ORDR_NO']);
    expect(where).toContainEqual(['주문번호', HIST, 'ORDR_NO']);
    await p.context().close();
  });

  test('모델 검토 결과 — 구분 · 위치 · 내용, 관계가 없는 주문이력만 관계 항목에(관계가 있는 고객 · 주문은 없음)', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '모델 검토 결과');
    const { bytes } = await makeAndGet(p, /모델 검토 결과/, `${AREA}_모델 검토 결과_v2.xlsx`);
    const s = await sheetsOf(bytes);
    const rows = s['모델 검토 결과']!;
    expect(rows[1]).toEqual(['구분', '위치', '내용']);
    expect(rows.slice(2).filter((r) => r[0] === '관계').map((r) => r[1])).toEqual(['주문이력']);
    await p.context().close();
  });

  test('변경 이력 — v1 대비 추가된 엔터티 한 건(xlsx · html 둘 다)', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '변경 이력', 'xlsx');
    const x = await makeAndGet(p, /변경 이력/, `${AREA}_변경 이력_v2.xlsx`);
    const rows = (await sheetsOf(x.bytes))['변경 이력']!;
    expect(rows[0]!.join(' ')).toContain('v1 확정본 대비 1건');
    expect(rows.slice(1)).toEqual([['구분', '대상', '변경'], ['추가', '주문이력', '엔터티 추가']]);
    await pickCard(p, '변경 이력', 'html');
    const h = await makeAndGet(p, /변경 이력/, `${AREA}_변경 이력_v2.html`);
    const html = h.bytes.toString('utf8');
    expect(html).toContain('<meta charset="utf-8">');
    expect(html).toContain('<td>추가</td><td>주문이력</td><td>엔터티 추가</td>');
    await p.context().close();
  });

  test('선택한 테이블 — 용어 사용 현황을 주문 하나로 만들면 다른 테이블 위치가 없다', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '용어 사용 현황');
    await p.locator('#o-scope').selectOption({ label: '선택한 테이블' });
    await expect(p.locator('#o-go')).toHaveAttribute('aria-disabled', 'true');
    await p.locator('#o-pick').getByText(ORD, { exact: true }).click();
    await expect(p.locator('#o-pick-n')).toHaveText('고른 테이블 1 / 3');
    const { bytes } = await makeAndGet(p, /용어 사용 현황/, `${AREA}_용어 사용 현황_v2.xlsx`);
    const where = (await sheetsOf(bytes))['사용 위치']!.slice(2);
    expect(where.length).toBeGreaterThan(0);
    expect([...new Set(where.map((r) => r[1]))]).toEqual([ORD]);
    await p.context().close();
  });
});

// ── 개인정보 ──
test.describe('개인정보 컬럼 목록 — 사유 창 · 역할 막음 · 403', () => {
  test.describe.configure({ timeout: 240_000 });

  test('[BH-outputs-024] 사유 창 — 비우면 오류 · [취소] · Esc는 요청 없음, 사유를 넣으면 만들어지고 감사 사유에 남는다 → xlsx · pdf에 개인정보 컬럼', async ({ browser }) => {
    const why = `O504 개인정보 점검 ${randomUUID().slice(0, 8)}`;
    const p = await openOutputs(browser, 'tda');
    const posts: string[] = [];
    p.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/exports')) posts.push(r.url());
    });
    await pickCard(p, '개인정보 컬럼 목록', 'xlsx');
    const go = p.locator('#o-go');
    await expect(go).not.toHaveAttribute('aria-disabled', 'true');
    const dlg = p.getByRole('dialog', { name: '개인정보 컬럼 목록 내려받기' });
    await go.click();
    await expect(dlg).toContainText('내려받기 기록과 함께 감사 로그에 남습니다');
    await dlg.getByRole('button', { name: '확인', exact: true }).click();
    await expect(dlg.locator('#rsn-e')).toHaveText('사유을(를) 적어 주세요');
    await expect(dlg.locator('#rsn-in')).toHaveAttribute('aria-invalid', 'true');
    await dlg.getByRole('button', { name: '취소', exact: true }).click();
    await expect(dlg).toBeHidden();
    await go.click();
    await expect(dlg).toBeVisible();
    await p.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    expect(posts, '취소 · Esc는 만들기 요청을 보내지 않는다').toEqual([]);

    const x = await makeAndGet(p, /개인정보 컬럼 목록/, `${AREA}_개인정보 컬럼 목록_v2.xlsx`, why);
    const rows = (await sheetsOf(x.bytes))['개인정보 컬럼']!;
    expect(rows[0]!.join(' ')).toContain('개인정보 1 · 암호화 1');
    expect(rows.slice(1)).toEqual([['테이블.컬럼', '개인정보 구분', '암호화', '출처'], [`${CUST}.${PII.abbr}`, '일반 개인정보', PII.method, `도메인 상속(${PII.dom})`]]);

    await p.locator('#o-fmt').selectOption('pdf');
    const d = await makeAndGet(p, /개인정보 컬럼 목록/, `${AREA}_개인정보 컬럼 목록_v2.pdf`, why);
    const t = pdfText(d.bytes);
    expect(t.missing, 'PDF에서 깨진 글자').toBe(0);
    for (const w of ['개인정보 컬럼 목록', `${CUST}.${PII.abbr}`, '도메인 상속', PII.method]) expect(t.text.replace(/\s+/g, '')).toContain(w.replace(/\s+/g, ''));
    await p.context().close();

    // 감사 — 만들기 · 내려받기 두 번씩, 사유가 남는다
    const adm = await openAs(browser, BASE, 'tadm');
    const ev = (await auditRows(adm, why)).filter((e) => e.actor.id === 'tda' && e.why.includes(why)).map((e) => e.act).sort();
    expect(ev).toEqual(['내려받기 — 개인정보 컬럼 목록', '내려받기 — 개인정보 컬럼 목록', '산출물 만들기 — 개인정보 컬럼 목록', '산출물 만들기 — 개인정보 컬럼 목록']);
    await adm.context().close();
  });

  test('[BH-outputs-023] 모델러 — 개인정보 컬럼 목록은 처음부터 흐리게 + 이유, 눌러도 같은 문구 알림만, 다른 산출물을 만드는 중에 바꿔도 끝난 뒤 흐린 채', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    let posts = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/exports')) posts++;
    });
    const go = p.locator('#o-go');
    await pickCard(p, '개인정보 컬럼 목록');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', PII_WHY);
    await go.click({ force: true });
    await expect(p.locator('.toast').last()).toContainText(PII_WHY);
    await expect(p.getByRole('dialog')).toHaveCount(0);
    expect(posts).toBe(0);
    // 용어 사용 현황을 만드는 중에 개인정보 카드로
    // 완료 상태 응답을 붙잡아 두었다가 카드를 바꾼 뒤에 푼다 — 먼저 끝나 버리면 ‘만드는 중에 바꿈’을 보지 못한다(TP3504-03)
    let release = () => {};
    const gate = new Promise<void>((ok) => (release = ok));
    let held = 0;
    await p.route((u) => /^\/api\/v1\/exports\/[^/]+$/.test(u.pathname), async (route) => {
      const res = await route.fetch();
      if (((await res.json()) as Exp).status === 'done') {
        held++;
        await gate;
      }
      await route.fulfill({ response: res });
    });
    await pickCard(p, '용어 사용 현황');
    await expect(go).not.toHaveAttribute('aria-disabled', 'true');
    await go.click();
    await expect(go).toHaveAttribute('aria-busy', 'true');
    await pickCard(p, '개인정보 컬럼 목록');
    const doneToast = p.locator('.toast').filter({ hasText: '용어 사용 현황_v2.xlsx을(를) 만들었습니다' });
    // 전환 직후 — 아직 만드는 중 · 흐리게 + 이유
    await expect(go).toHaveAttribute('aria-busy', 'true');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', PII_WHY);
    await expect.poll(() => held, { timeout: 120_000, message: '완료 상태 응답을 붙잡음' }).toBeGreaterThan(0);
    await expect(doneToast, '완료 응답을 풀기 전').toHaveCount(0);
    await expect(go).toHaveAttribute('aria-busy', 'true');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    release();
    // 완료 후 — 만드는 중은 풀리고 지금 카드의 권한대로 흐린 채
    await expect(doneToast).toBeVisible({ timeout: 30_000 });
    await expect(go).not.toHaveAttribute('aria-busy', 'true');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', PII_WHY);
    expect(posts).toBe(1);
    await p.context().close();
  });

  test('[BH-outputs-022] 조회만 계정 — 만들기 흐리게 + 이유, 눌러도 알림만(요청 없음)', async ({ browser }) => {
    const p = await openOutputs(browser, 'tview');
    let posts = 0;
    p.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/exports')) posts++;
    });
    const go = p.locator('#o-go');
    await expect(go).toHaveAttribute('aria-disabled', 'true');
    await expect(go).toHaveAttribute('title', '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
    await go.click({ force: true });
    await expect(p.locator('.toast').last()).toContainText('산출물 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만');
    expect(posts).toBe(0);
    await p.context().close();
  });

  test('서버 — 개인정보 만들기는 da · owner · auditor 202(사유 없으면 400), 모델러 · 조회만 403, 만든 파일 받기도 모델러 403 · 화면 행 흐리게 + 이유 · 거절 감사', async ({ browser }) => {
    const create = (c: APIRequestContext, reason?: string) =>
      c.post(`/api/v1/areas/${area}/exports`, { headers: key(), data: { kind: 'pii_cols', basis: 'confirmed', ver: 2, ...(reason ? { reason } : {}) } });
    const why = `O504 역할 확인 ${randomUUID().slice(0, 8)}`;
    let made = '';
    for (const who of ['tda', 'town', 'taud']) {
      const c = await apiAs(who);
      const no = await create(c);
      expect(no.status(), `${who} 사유 없음 — ${await no.text()}`).toBe(400);
      expect(await no.json()).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
      const r = await create(c, why);
      expect(r.status(), `${who} — ${await r.text()}`).toBe(202);
      made = ((await r.json()) as Exp).id;
      await expect.poll(async () => ((await (await c.get(`/api/v1/exports/${made}`)).json()) as Exp).status, { timeout: 120_000 }).toBe('done');
      const f = await c.get(`/api/v1/exports/${made}/file`);
      expect(f.status(), `${who} 받기`).toBe(200);
      await c.dispose();
    }
    const mod = await apiAs('tmod');
    const no = await create(mod, why);
    expect(no.status()).toBe(403);
    expect(await no.json()).toMatchObject({ code: 'FORBIDDEN', detail: { reason: 'piiRole' } });
    const nf = await mod.get(`/api/v1/exports/${made}/file`);
    expect(nf.status()).toBe(403);
    expect(await nf.json()).toMatchObject({ code: 'FORBIDDEN', detail: { reason: 'piiRole' } });
    await mod.dispose();
    const view = await apiAs('tview');
    expect((await create(view, why)).status()).toBe(403);
    expect((await view.get(`/api/v1/exports/${made}/file`)).status()).toBe(403);
    await view.dispose();

    const p = await openOutputs(browser, 'tmod');
    const row = p.locator('#recent tr').filter({ hasText: '개인정보 컬럼 목록' }).first();
    const get = row.getByRole('button', { name: '내려받기', exact: true });
    await expect(get).toHaveAttribute('aria-disabled', 'true');
    await expect(get).toHaveAttribute('title', PII_WHY);
    await p.context().close();

    const adm = await openAs(browser, BASE, 'tadm');
    const denied = (await auditRows(adm, '거절: 역할 제한')).filter((e) => e.actor.id === 'tmod' && e.result === 'denied').map((e) => e.act).sort();
    expect(denied).toEqual(['내려받기 — 개인정보 컬럼 목록', '산출물 만들기 — 개인정보 컬럼 목록']);
    await adm.context().close();
  });

  test('개인정보 컬럼이 든 테이블 정의서 — 모델러가 만들면 서버가 사유를 요구하고(사유 창 · 컬럼 1개), 사유를 넣으면 만들어진다', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, '테이블 정의서');
    await p.locator('#o-go').click();
    const dlg = p.getByRole('dialog', { name: '개인정보 컬럼이 든 테이블 정의서 만들기' });
    await expect(dlg).toContainText('개인정보 컬럼 1개가 들어 있습니다');
    await dlg.getByRole('button', { name: '취소', exact: true }).click();
    await expect(dlg).toBeHidden();
    const { bytes } = await makeAndGet(p, /테이블 정의서/, `${AREA}_테이블 정의서_v2.xlsx`, 'O504 정의서 사유');
    expect(Object.keys(await sheetsOf(bytes)).filter((n) => n.startsWith('O504_'))).toHaveLength(3);
    await p.context().close();
  });
});

// ── 공식 ERD ──
test.describe('공식 ERD(논리 · A3 가로) — 한글 글꼴 렌더', () => {
  test.describe.configure({ timeout: 240_000 });
  const ENTS = ['고객', '주문', '주문이력'];
  const ATTRS = ['고객번호', '고객명', PII.name, '주문번호', '주문일자'];
  const BLOCK = ['시스템 › 영역', '통합ERP', AREA, 'v2 확정본'];
  const A3 = { w: Math.round((420 * 96) / 25.4), h: Math.round((297 * 96) / 25.4) };
  const squash = (s: string) => s.replace(/\s+/g, '');

  test('PDF — 글자 추출: 엔터티 · 속성 · 표제란 한글이 그대로(깨진 글자 · 빈 네모 0)', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, 'ERD', 'pdf');
    const { exp, bytes } = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.pdf`);
    expect(exp.renderMeta).toMatchObject({ pages: 1, paper: 'A3', orient: 'landscape', widthMm: 420, heightMm: 297 });
    const t = pdfText(bytes);
    expect(t.glyphs, '그린 글자').toBeGreaterThan(40);
    expect(t.missing, `깨진 글자 — 추출: ${t.text}`).toBe(0);
    for (const w of [...ATTRS, ...BLOCK]) expect(squash(t.text), `PDF 글자 ‘${w}’`).toContain(squash(w));
    // 엔터티 제목 — ‘고객’ · ‘주문’은 속성 이름에도 들어 있다. 표제란 앞(그림 자리)의 글을 속성 줄로 끊고 남은 항목이 제목 셋과 정확히 같아야 한다(TP3504-02)
    const drawn = squash(t.text).split(squash(BLOCK[0]!))[0]!;
    const titles = drawn.split(new RegExp(`(?:🔑)?(?:${ATTRS.map(squash).join('|')})`, 'u')).filter(Boolean);
    expect(titles.sort(), `엔터티 제목 — 추출: ${t.text}`).toEqual([...ENTS].sort());
    // 논리 ERD — 물리명은 없다
    expect(t.text).not.toContain(CUST);
    await p.context().close();
  });

  // T-P3-505 — 인라인 svg 글줄 여백(4px)으로 PDF가 2쪽 · PNG가 1128px이던 결함
  test('PDF는 A3 가로 1쪽 · PNG는 A3 가로 96dpi(1587 × 1123) — 목업 ‘A3 가로 1쪽’', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, 'ERD', 'pdf');
    const pdf = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.pdf`);
    expect((pdf.bytes.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length, 'PDF 실제 쪽 수').toBe(1);
    await p.locator('#o-fmt').selectOption('png');
    const png = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.png`);
    expect([png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)]).toEqual([A3.w, A3.h]);
    await p.context().close();
  });

  test('PNG — 기록된 크기와 같은 그림, 상자 · 표제란 자리에 그려진 픽셀', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, 'ERD', 'png');
    const { exp, bytes } = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.png`);
    expect(bytes.subarray(1, 4).toString()).toBe('PNG');
    const px = await p.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      /** 영역 안 어두운 픽셀(글자 · 선) 수 */
      const dark = (x: number, y: number, w: number, h: number) => {
        const d = g.getImageData(x, y, w, h).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 128 && d[i]! + d[i + 1]! + d[i + 2]! < 384) n++;
        return n;
      };
      const W = c.width, H = c.height;
      return { W, H, all: dark(0, 0, W, H), top: dark(0, 0, W, Math.floor(H * 0.7)), block: dark(Math.floor(W * 0.7), Math.floor(H * 0.8), Math.floor(W * 0.3), Math.floor(H * 0.2)) };
    }, bytes.toString('base64'));
    expect(px.W).toBe(A3.w);
    expect(exp.renderMeta).toMatchObject({ widthPx: px.W, heightPx: px.H });
    expect(px.top, '그림 자리의 픽셀').toBeGreaterThan(2000);
    expect(px.block, '표제란의 픽셀').toBeGreaterThan(500);
    expect(px.all / (px.W * px.H), '온통 검지 않다').toBeLessThan(0.3);
    await p.context().close();
  });

  test('SVG — 올바른 XML · 한글 글자 그대로 · 엔터티 상자 3개 · 관계선 1개', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, 'ERD', 'svg');
    const { bytes } = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.svg`);
    const svg = await p.evaluate((xml) => {
      const d = new DOMParser().parseFromString(xml, 'image/svg+xml');
      const texts = (s: string) => [...d.querySelectorAll(s)].map((e) => (e.textContent ?? '').trim());
      return { bad: d.querySelectorAll('parsererror').length, root: d.documentElement.localName, ents: texts('g.ent text.ent-t'), rows: texts('g.ent text.row'), rels: d.querySelectorAll('path.rel').length, block: texts('g.title-block text').join(' '), scripts: d.querySelectorAll('script').length };
    }, bytes.toString('utf8'));
    expect([svg.bad, svg.root, svg.scripts]).toEqual([0, 'svg', 0]);
    expect([...svg.ents].sort()).toEqual([...ENTS].sort());
    for (const a of ATTRS) expect(svg.rows.some((r) => r.endsWith(a)), `속성 ${a}`).toBe(true);
    expect(svg.rels).toBe(1);
    for (const w of BLOCK) expect(svg.block).toContain(w);
    await p.context().close();
  });

  test('[OUT-R04] 선택한 테이블 ERD — 주문만 그린다(SVG)', async ({ browser }) => {
    const p = await openOutputs(browser, 'tmod');
    await pickCard(p, 'ERD', 'svg');
    await p.locator('#o-scope').selectOption({ label: '선택한 테이블' });
    await p.locator('#o-pick').getByText(ORD, { exact: true }).click();
    const { bytes } = await makeAndGet(p, /ERD \(공식\)/, `${AREA}_ERD_v2.svg`);
    const ents = await p.evaluate((xml) => [...new DOMParser().parseFromString(xml, 'image/svg+xml').querySelectorAll('g.ent text.ent-t')].map((e) => e.textContent), bytes.toString('utf8'));
    expect(ents).toEqual(['주문']);
    await p.context().close();
  });
});
