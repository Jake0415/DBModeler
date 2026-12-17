// T-P5-302 산출물 부록 화면 E2E — 오른쪽 패널 ‘부록’(OUT-R05 · BH-outputs-034 ~ 038) · 같은 결과 옵션 중복 제거(OUT-R03) · 준수검사 미리보기 머리(BH-outputs-013).
// 기대 근거(목업 = 사양): docs/ux/mockups/outputs.html 75 ~ 78줄(o-apx · o-apx-why · o-apx-prev) · 194 ~ 206줄(drawApx) · 209줄(결과 토스트 ‘ · 부록: …’) ·
//   assets/w2.js w2ApxWhy · w2Unmapped, docs/ux/33-w2-mockup.md §1 #8 · §2(산출물 부록 — 미리보기 model.view, 만들기 out.export) + docs/impl/trace/behaviors/outputs.json.
// 서버 값과 화면 값 대조: 화면 부록 미리보기 · 준수검사 머리 ↔ 준수율 API(outputsGetCompliance) ↔ 만든 파일(xlsx 부록 시트 · ERD PDF 부록 쪽).
// 데이터는 화면 · API로만(DB 직접 쓰기 없음): 엑셀 정의서 가져오기 → 표준 맞추기 → 확정 신청 → 승인(v1 확정본). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import ExcelJS from 'exceljs';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { makeSystem } from '../fixtures/p3cov-data';
import { pdfText } from '../fixtures/pdf-text';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 240_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const AREA = 'P5302 산출 부록';
const WHY_IMAGE = '이미지 형식에는 부록을 붙일 수 없습니다 — PDF를 고르세요';
const WHY_RATE = '표준 준수검사 결과 본문과 같은 내용이라 넣지 않습니다(같은 결과 옵션 중복 제거)';
const WHY_UNMAP = '표준 준수검사 결과 본문에 속성별 상태가 이미 있어 넣지 않습니다(같은 결과 옵션 중복 제거)';
let collab: CollabHandle | null = null;
let area = '';
// 가져오기 · 산출물 worker — DB를 되돌리기 전(beforeRestore)에 모두 끝난 것을 확인한다(p4-g6s5-outputs.spec.ts 선례)
const spawned = new Set<ChildProcess>();
let closing = false;
const isClosing = () => closing;
const track = (w: ChildProcess) => {
  spawned.add(w);
  if (closing) stopImportWorker(w);
};
async function stopAllWorkers(): Promise<void> {
  closing = true;
  while (spawned.size) {
    const batch = [...spawned];
    const res = await Promise.allSettled(batch.map((w) => stopImportWorkerAndWait(w)));
    const failed = res.flatMap((r) => (r.status === 'rejected' ? [r.reason instanceof Error ? r.reason.message : String(r.reason)] : []));
    if (failed.length) throw new Error(`worker ${failed.length}개가 끝난 것을 확인하지 못했습니다 — ${failed.join(' / ')}`);
    for (const w of batch) spawned.delete(w);
  }
}
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll({ beforeRestore: stopAllWorkers });

async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const key = () => ({ 'idempotency-key': randomUUID() });
async function approveAll(id: string): Promise<void> {
  for (const who of ['tda', 'town']) {
    const c = await apiAs(who);
    const g = await c.get(`/api/v1/approvals/${id}`);
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(((await g.json()) as { rev: number }).rev) }, data: { why: 'P5302 준비 승인' } });
    expect(r.status(), `${who} 승인 — ${await r.text()}`).toBe(200);
    const step = ((await r.json()) as { step: string }).step;
    await c.dispose();
    if (step === 'done') return;
  }
  throw new Error(`문서 ${id} 승인이 끝나지 않음`);
}
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({
  table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, table_description: `${tl} 정보를 관리한다`, description: `${tl}의 ${cl}`, ...o,
});
const pk: DefRow = { pk_yn: 'Y', required: 'Y' };
// 속성은 표준 용어만(사전에 없는 단어는 확정 신청을 막는다 — 모델 검증 attrStd block). 미매핑은 엔터티 용어를 잇지 않은 엔터티 행(‘<이름> (엔터티)’)으로 생긴다
const ROWS: DefRow[] = [
  col('P5302_CUST_M', '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk }),
  col('P5302_CUST_M', '고객', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100' }),
  col('P5302_CUSTH_M', '고객이력', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk }),
];
/** 엑셀 정의서 가져오기 — 새 영역(이름) 또는 기존 영역(id — 작업본이 생긴다, outputs-p3 선례) */
async function importArea(target: { areaName: string } | { areaId: string }, rows: DefRow[]): Promise<string> {
  const mod = await apiAs('tmod');
  const to: Record<string, string> = 'areaName' in target ? { target: 'new_area', areaName: target.areaName } : { target: 'existing_area', areaId: target.areaId };
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { ...to, file: { name: 'P5302.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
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
/** 뒤 시험이 사전에서 지울 기관 용어(작업본 표준 속성이 쓴다) */
const GONE = { name: '부록검증', abbr: 'APXCHK' };
type Doc = { id: string; rev: number; step: string };
async function dictReq(c: APIRequestContext, title: string, items: Array<Record<string, unknown>>): Promise<Doc> {
  const r = await c.post('/api/v1/approvals', { headers: key(), data: { type: 'dict', basket: `P5302-${randomUUID()}`, title, why: 'P5302 부록 시험', items } });
  expect(r.status(), `${title} 신청 — ${await r.text()}`).toBe(201);
  return (await r.json()) as Doc;
}
/** 사전 신청을 결재선 끝까지 승인(DA → 업무 담당 → 기관 담당) */
async function dictApprove(d1: Doc): Promise<void> {
  let d = d1;
  for (let i = 0; i < 5 && d.step !== 'done'; i++) {
    const a = await apiAs(d.step === 'da' ? 'tda' : d.step === 'biz' ? 'tbiz' : 'town');
    const r = await a.post(`/api/v1/approvals/${d.id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: {} });
    expect(r.status(), `승인 — ${await r.text()}`).toBe(200);
    d = (await r.json()) as Doc;
    await a.dispose();
  }
  expect(d.step, `${d1.id} 반영`).toBe('done');
}
type Ver = { ver: number; rev: number; state: string };
async function versions(a: string): Promise<Ver[]> {
  const mod = await apiAs('tmod');
  const v = ((await (await mod.get(`/api/v1/areas/${a}/versions`)).json()) as { items: Ver[] }).items;
  await mod.dispose();
  return v;
}
async function judged(a: string): Promise<void> {
  const mod = await apiAs('tmod');
  const ver = (await versions(a)).find((x) => x.state === 'edit')!.ver;
  await expect
    .poll(async () => {
      const l = (await (await mod.get(`/api/v1/areas/${a}/versions/${ver}/std-align?limit=200`)).json()) as { head: { state: string; stale: boolean } };
      return l.head.state === 'fresh' && !l.head.stale;
    }, { timeout: 90_000, message: `판정 최신 ${a}` })
    .toBe(true);
  await mod.dispose();
}
async function applyStd(browser: Browser, a: string): Promise<void> {
  await judged(a);
  const p = await openAs(browser, BASE, 'tmod');
  await p.goto(`/standardize?area=${a}`);
  const chip = p.locator('#chips').getByRole('button', { name: /^사전에 있음 [1-9]/ });
  if (await chip.waitFor({ state: 'visible', timeout: 30_000 }).then(() => true, () => false)) {
    await chip.click();
    await expect(p.locator('#rows tr').first()).toBeVisible();
    await p.locator('#sd-apply').click();
    await p.getByRole('dialog', { name: '표준 맞추기 적용' }).getByRole('button', { name: '적용', exact: true }).click();
    await expect(p.locator('.toast').filter({ hasText: /표준 맞추기 — 적용 [1-9]/ }).last()).toBeVisible({ timeout: 30_000 });
  }
  await p.context().close();
  await judged(a);
}
async function submit(a: string): Promise<string> {
  const mod = await apiAs('tmod');
  const v = (await versions(a)).find((x) => x.state === 'edit')!;
  const post = (seq: number) => mod.post(`/api/v1/areas/${a}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: `P5302 v${v.ver} 확정`, why: `P5302 v${v.ver} 확정` } });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `v${v.ver} 확정 신청 — ${await r.text()}`).toBe(201);
  const d = ((await r.json()) as { docId: string }).docId;
  await mod.dispose();
  return d;
}

test.beforeAll('준비 — collab · worker · 영역 v1 확정본', async ({ browser }) => {
  test.setTimeout(420_000);
  const why = collabEnvProblem();
  if (why) throw new Error(why);
  collab = await startFixedCollab();
  await startImportWorker(undefined, track, isClosing);
  await makeSystem(BASE, 'ERP', '통합ERP');
  area = await importArea({ areaName: AREA }, ROWS);
  await applyStd(browser, area);
  await approveAll(await submit(area));
  // 최종 승인이 다음 작업 버전을 함께 연다 — 없으면 연다(outputs-p3 confirm 선례)
  if (!(await versions(area)).some((x) => x.state === 'edit')) {
    const mod = await apiAs('tmod');
    const n = await mod.post(`/api/v1/areas/${area}/versions/1/next`, { headers: key() });
    expect([200, 201], await n.text()).toContain(n.status());
    await mod.dispose();
  }
  // v2 작업본 — 테이블 하나 더(기준 버전을 바꾸면 그 사본으로 다시 센다 — BH-outputs-035) + 그 기관 용어를 쓸 속성(TP5302-02 시험이 표준 맞추기로 연결).
  // 용어 반영보다 먼저 가져온다(D-180): 가져온 속성은 이름 기준 표준 상태를 가지므로(목업 import.html 143 stdOf) 용어가 있으면 바로 ok가 되어
  // ‘사전에 있음’ 행이 생기지 않는다. 사전에 없을 때 가져오면 미등록(unreg)이고, 단어 · 용어 반영 뒤 ‘사전에 있음’이 된다
  await importArea({ areaId: area }, [
    col('P5302_ORD_M', '주문', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk }),
    col('P5302_ORD_M', '주문', GONE.abbr, GONE.name, 'VARCHAR2', { length: '10' }),
  ]);
  // 기관 용어 하나(사전 신청 → 결재선 끝까지 승인) — 작업본의 표준 속성이 쓰고, 뒤 시험이 지운다(TP5302-02 · 공통 표준은 기관에서 지울 수 없음)
  const mod = await apiAs('tmod');
  const doms = ((await (await mod.get('/api/v1/dictionary/search?kind=domain&limit=5')).json()) as { items: Array<{ name: string }> }).items;
  expect(doms.length, '도메인').toBeGreaterThan(0);
  await dictApprove(await dictReq(mod, 'P5302 용어 추가', [
    { key: 'w1', kind: 'word', op: 'add', name: GONE.name, abbr: GONE.abbr },
    { key: 't1', kind: 'term', op: 'add', name: GONE.name, abbr: GONE.abbr, dom: doms[0]!.name, parts: [GONE.name] },
  ]));
  await mod.dispose();
});

// ── 서버 값 ──
interface Comp { rate: number | null; bad: number; gone: number; ex: number; req: number; na: number; off: number; tot: number; entities?: Array<{ entityId: string; name: string; tot: number; bad: number }> }
interface Apx { rate: boolean; unmap: boolean; dropped: { rate?: string; unmap?: string } }
interface Exp { id: string; status: string; kind: string; format: string; appendix?: Apx; renderMeta: { pages?: number } | null }
async function compOf(c: APIRequestContext, q: string): Promise<Comp> {
  const r = await c.get(`/api/v1/areas/${area}/compliance?${q}`);
  expect(r.status(), await r.text()).toBe(200);
  return (await r.json()) as Comp;
}
async function doneOf(c: APIRequestContext, id: string): Promise<Exp> {
  await expect.poll(async () => ((await (await c.get(`/api/v1/exports/${id}`)).json()) as Exp).status, { timeout: 150_000, message: `산출물 ${id} 완료` }).toBe('done');
  return (await (await c.get(`/api/v1/exports/${id}`)).json()) as Exp;
}
async function fileOf(c: APIRequestContext, id: string): Promise<Buffer> {
  const r = await c.get(`/api/v1/exports/${id}/file`);
  expect(r.status()).toBe(200);
  return Buffer.from(await r.body());
}
async function createApi(c: APIRequestContext, data: Record<string, unknown>): Promise<Exp> {
  const r = await c.post(`/api/v1/areas/${area}/exports`, { headers: key(), data: { basis: 'confirmed', ver: 1, ...data } });
  expect(r.status(), await r.text()).toBe(202);
  return (await r.json()) as Exp;
}
async function sheetsOf(b: Buffer): Promise<Record<string, string[][]>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(b as unknown as ArrayBuffer);
  return Object.fromEntries(wb.worksheets.map((w) => [w.name, w.getSheetValues().slice(1).map((r) => ((r ?? []) as unknown[]).slice(1).map((v) => String(v ?? '')))]));
}
/** 시트에서 머리 줄(첫 칸 = head) 다음 데이터 줄 */
const bodyAfter = (rows: string[][], head: string) => {
  const at = rows.findIndex((r) => r[0] === head);
  expect(at, `머리 ‘${head}’`).toBeGreaterThanOrEqual(0);
  return rows.slice(at + 1).filter((r) => r.some((v) => v !== ''));
};
const rateText = (r: number | null) => (r === null ? '미산정' : `${r}%`);
/** PDF 실제 쪽 수 — 쪽 객체(/Type /Page) 수와 쪽 트리 뿌리(/Type /Pages … /Count n)가 같아야 한다 */
function pdfPages(pdf: Buffer): number {
  const s = pdf.toString('latin1');
  const n = (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length;
  const counts = [...s.matchAll(/\/Type\s*\/Pages\b[^>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages\b/g)].map((m) => Number(m[1] ?? m[2]));
  expect(n, 'PDF 쪽 객체').toBeGreaterThan(0);
  expect(Math.max(...counts, 0), 'PDF 쪽 트리 Count = 쪽 객체 수').toBe(n);
  return n;
}
/** 부록 A 머리(목업 drawApx) — 서버 준수율 값으로 */
const apxRateHead = (L: string, c: Comp) => `부록 ${L} · 표준 준수율 — ${rateText(c.rate)} (미준수 ${c.bad} · 예외 ${c.ex} · 신청 중 ${c.req} · 비대상 ${c.na}) · 모델 화면과 같은 계산`;
const box = (p: Page, k: 'rate' | 'unmap') => p.locator(`#o-apx-${k}`);
const apxHeads = (p: Page) => p.locator('#o-apx-prev .ph');
const apxRows = (p: Page) => p.locator('#o-apx-prev tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')));
const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t });
async function openOutputs(browser: Browser, who: string, k = 'tbl'): Promise<Page> {
  const p = await openAs(browser, BASE, who);
  await p.goto(`/outputs?area=${area}&k=${k}`);
  await expect(p.locator('#o-title')).toBeVisible({ timeout: 30_000 });
  // 확정본 선택지 — 준수율 조회가 결재 문서 번호를 알려 주면 ‘ · REQ-…’가 붙는다(읽은 때에 따라 다름)
  await expect(p.locator('#o-ver option').first()).toHaveText(/^v1 확정본 \(공식\)( · REQ-\d{4}-\d{4})?$/, { timeout: 30_000 });
  return p;
}
/** [만들기] → 보낸 본문 · 만든 행 id */
async function makeOnScreen(p: Page): Promise<{ body: Record<string, unknown>; id: string }> {
  const posted = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === `/api/v1/areas/${area}/exports`, { timeout: 30_000 });
  await expect(p.locator('#o-go')).not.toHaveAttribute('aria-disabled', 'true');
  await p.locator('#o-go').click();
  const res = await posted;
  expect(res.status(), await res.text()).toBe(202);
  return { body: res.request().postDataJSON() as Record<string, unknown>, id: ((await res.json()) as Exp).id };
}

test('[BH-outputs-034][OUT-R05] 부록 칸 — ‘표준 준수율 요약’ · ‘미매핑 목록(표준 미준수 엔터티 · 속성)’ 체크(처음엔 꺼짐), 조회 전용(model.view)에게도 보임', async ({ browser }) => {
  for (const who of ['tmod', 'tview']) {
    const p = await openOutputs(browser, who);
    await expect(p.locator('#o-apx legend')).toHaveText('부록');
    await expect(p.locator('#o-apx label')).toHaveText(['표준 준수율 요약', '미매핑 목록(표준 미준수 엔터티 · 속성)']);
    await expect(box(p, 'rate')).not.toBeChecked();
    await expect(box(p, 'unmap')).not.toBeChecked();
    await expect(box(p, 'rate')).toBeEnabled();
    await expect(box(p, 'unmap')).toBeEnabled();
    await expect(p.locator('#o-apx-why')).toHaveText('');
    await expect(p.locator('#o-apx-prev')).toBeHidden();
    await p.context().close();
  }
});

test('[BH-outputs-035][BH-outputs-038][OUT-R05] 부록 미리보기 = 준수율 API = 만든 파일의 부록 시트 · 하나만이면 부록 A · 기준 버전을 바꾸면 다시 셈 · 결과 토스트 끝 부록', async ({ browser }) => {
  const c = await apiAs('tmod');
  const conf = await compOf(c, 'basis=confirmed&ver=1');
  expect(conf.bad, '미매핑이 있는 모델(엔터티 용어 미연결)').toBeGreaterThan(0);
  const p = await openOutputs(browser, 'tmod');
  await box(p, 'rate').check();
  await expect(p.locator('#o-apx-prev')).toBeVisible();
  await expect(apxHeads(p)).toHaveText([apxRateHead('A', conf)]);
  await box(p, 'unmap').check();
  await expect(apxHeads(p)).toHaveText([apxRateHead('A', conf), `부록 B · 미매핑 목록 — ${conf.bad}건`], { timeout: 30_000 });
  await expect(p.locator('#o-apx-prev th')).toHaveText(['엔터티.속성', '물리명', '상태', '비고']);
  const shown = await apxRows(p);
  expect(shown.length, '6행까지').toBe(Math.min(6, conf.bad));
  for (const r of shown) expect(['미준수', '미등록', '규칙 위반', '삭제된 용어'], r.join(' | ')).toContain(r[2]);
  expect(shown.map((r) => r[0]).join(' / ')).toMatch(/(고객|고객이력) \(엔터티\)/);
  // 하나만 고르면 그것이 부록 A
  await box(p, 'rate').uncheck();
  await expect(apxHeads(p)).toHaveText([`부록 A · 미매핑 목록 — ${conf.bad}건`]);
  await box(p, 'rate').check();
  await expect(apxHeads(p)).toHaveText([apxRateHead('A', conf), `부록 B · 미매핑 목록 — ${conf.bad}건`]);

  // 만들기(확정본) — 요청 appendix { rate, unmap } · 결과 토스트 끝(목업 209줄)
  const made = await makeOnScreen(p);
  expect(made.body.appendix).toEqual({ rate: true, unmap: true });
  await expect(toast(p, '을(를) 만들었습니다').last()).toContainText(' · 기관 양식 · 표지 포함 · 부록: 표준 준수율 · 미매핑 목록', { timeout: 150_000 });
  const exp = await doneOf(c, made.id);
  expect(exp.appendix).toEqual({ rate: true, unmap: true, dropped: {} });
  // 파일의 부록 시트 = 화면(서버 부록 값과 화면 값 대조)
  const sh = await sheetsOf(await fileOf(c, made.id));
  const names = Object.keys(sh);
  const aName = names.find((n) => n.startsWith('부록 A'))!, bName = names.find((n) => n.startsWith('부록 B'))!;
  expect(aName, names.join(', ')).toBeTruthy();
  expect(bName, names.join(', ')).toBeTruthy();
  expect(sh[aName]!.flat().join(' | ')).toContain(`준수율 ${conf.rate ?? '—'}% (미준수 ${conf.bad}, 예외 ${conf.ex}, 신청 중 ${conf.req}, 비대상 ${conf.na}`);
  const fileRows = bodyAfter(sh[bName]!, '대상');
  expect(fileRows.length, '파일 미매핑 수 = 화면 건수 = 준수율 미준수').toBe(conf.bad);
  // 엑셀은 끝의 빈 칸(비고 없음)을 행에 싣지 않는다 — 4칸으로 채워 견준다
  expect(fileRows.slice(0, 6).map((r) => [0, 1, 2, 3].map((i) => r[i] ?? ''))).toEqual(shown);

  // 기준 버전을 다른 선택지(작업본)로 — 그 기준의 준수율 API 응답(화면이 새로 부른 것)으로 다시 셈
  const opts = await p.locator('#o-ver option').allTextContents();
  expect(opts.length, opts.join(', ')).toBeGreaterThan(1);
  const again = p.waitForResponse((r) => r.request().method() === 'GET' && new URL(r.url()).pathname === `/api/v1/areas/${area}/compliance` && new URL(r.url()).searchParams.get('basis') !== 'confirmed', { timeout: 30_000 });
  await p.locator('#o-ver').selectOption({ index: 1 });
  const res = await again;
  expect(res.status()).toBe(200);
  const work = (await res.json()) as Comp;
  await expect(apxHeads(p)).toHaveText([apxRateHead('A', work), new RegExp(`^부록 B · 미매핑 목록 — ${work.bad}건$`)], { timeout: 30_000 });
  await p.context().close();
  await c.dispose();
});

test('[BH-outputs-013][ST-R08] 준수검사 미리보기 머리 ‘— 모델 화면과 같은 계산 · 검수 기준 vN’ · 엔터티별 행 = 준수율 API = 만든 파일의 엔터티별 시트', async ({ browser }) => {
  const c = await apiAs('tmod');
  const conf = await compOf(c, 'basis=confirmed&ver=1');
  const pol = (await (await c.get('/api/v1/rule-policy')).json()) as { ver: number };
  const p = await openOutputs(browser, 'tmod', 'cmp');
  const head = `요약 · 준수율 ${rateText(conf.rate)} (미준수 ${conf.bad}, 예외 ${conf.ex}, 신청 중 ${conf.req}, 비대상 ${conf.na}${conf.off ? `, 미적용 규칙 ${conf.off}개` : ''}) — 모델 화면과 같은 계산 · 검수 기준 v${pol.ver}`;
  await expect(p.locator('#o-prev .ph')).toHaveText(head, { timeout: 30_000 });
  await expect(p.locator('#o-prev th')).toHaveText(['엔터티', '대상', '미준수', '예외', '비대상', '준수율']);
  const rowsLoc = p.locator('#o-prev tbody tr');
  await expect(rowsLoc).toHaveCount(Math.min(6, conf.entities!.length), { timeout: 30_000 });
  const shown = await rowsLoc.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')));
  // 엔터티별 행은 엔터티 하나만 든 모델로 같은 complianceOf(목업 compOf({ E: [e] }) — 엔터티 자신도 대상). 준수율 API entities[]는 속성만 세므로(계약 ‘대상 속성 수’) 이름 · 순서만 견주고,
  // 엔터티가 6개 이하이면 열의 합 = 전체 요약(API)
  expect(shown.map((r) => r[0])).toEqual(conf.entities!.slice(0, 6).map((e) => e.name));
  expect(conf.entities!.length).toBeLessThanOrEqual(6);
  const sum = (i: number) => shown.reduce((n, r) => n + Number(r[i]), 0);
  expect([sum(1), sum(2), sum(3), sum(4)], '대상 · 미준수 · 예외 · 비대상 합 = 요약').toEqual([conf.tot, conf.bad, conf.ex, conf.na]);
  // 만든 파일(worker complianceSheets)의 엔터티별 시트와 같은 값
  const made = await makeOnScreen(p);
  expect(made.body).not.toHaveProperty('appendix');
  await doneOf(c, made.id);
  const sh = await sheetsOf(await fileOf(c, made.id));
  const ent = bodyAfter(sh['엔터티별']!, '엔터티');
  expect(ent.slice(0, 6).map((r) => r.slice(0, 6))).toEqual(shown);
  expect(sh['요약']!.flat().join(' | ')).toContain(`준수율 ${conf.rate ?? '—'}% (미준수 ${conf.bad}, 예외 ${conf.ex}, 신청 중 ${conf.req}, 비대상 ${conf.na}`);
  await p.context().close();
  await c.dispose();
});

test('[BH-outputs-036][OUT-R03] 표준 준수검사 결과 카드 — 두 칸 흐리게 + 중복 제거 이유 · 부록 미리보기 없음 · 요청에 부록 없음, 서버도 같은 판정(dropped dupRate · dupUnmap)', async ({ browser }) => {
  const p = await openOutputs(browser, 'tmod');
  await box(p, 'rate').check();
  await box(p, 'unmap').check();
  await expect(p.locator('#o-apx-prev')).toBeVisible();
  await p.locator('#cards .ocard[data-k="cmp"]').click();
  await expect(box(p, 'rate')).toBeDisabled();
  await expect(box(p, 'unmap')).toBeDisabled();
  await expect(p.locator('label', { has: box(p, 'rate') })).toHaveAttribute('title', WHY_RATE);
  await expect(p.locator('label', { has: box(p, 'unmap') })).toHaveAttribute('title', WHY_UNMAP);
  await expect(p.locator('#o-apx-why')).toHaveText(`${WHY_RATE} · ${WHY_UNMAP}`);
  await expect(p.locator('#o-apx-prev')).toBeHidden();
  const made = await makeOnScreen(p);
  expect(made.body).not.toHaveProperty('appendix');
  // 다른 카드로 돌아오면 고른 값이 다시 살아난다(목업 apxOn — 흐린 칸만 뺀다)
  await p.locator('#cards .ocard[data-k="tbl"]').click();
  await expect(box(p, 'rate')).toBeEnabled();
  await expect(apxHeads(p)).toHaveCount(2);
  await p.context().close();
  // 서버(같은 rules exportAppendixWhy) — 본문과 같은 결과는 넣지 않고 이유를 행에 남긴다
  const c = await apiAs('tmod');
  const x = await createApi(c, { kind: 'compliance', appendix: { rate: true, unmap: true } });
  expect(x.appendix).toEqual({ rate: false, unmap: false, dropped: { rate: 'dupRate', unmap: 'dupUnmap' } });
  await doneOf(c, x.id);
  await c.dispose();
});

test('[BH-outputs-037][OUT-R03][OUT-R05] ERD png · svg — 두 칸 흐리게 + 이미지 이유, PDF로 바꾸면 다시 고름 · ERD PDF 부록은 새 쪽부터(쪽 수 = 부록 포함 최종)', async ({ browser }) => {
  test.setTimeout(400_000);
  const p = await openOutputs(browser, 'tmod', 'erd');
  for (const f of ['png', 'svg']) {
    await p.locator('#o-fmt').selectOption(f);
    await expect(box(p, 'rate')).toBeDisabled();
    await expect(box(p, 'unmap')).toBeDisabled();
    await expect(p.locator('#o-apx-why')).toHaveText(WHY_IMAGE);
    await expect(p.locator('label', { has: box(p, 'rate') })).toHaveAttribute('title', WHY_IMAGE);
  }
  await p.locator('#o-fmt').selectOption('pdf');
  await expect(box(p, 'rate')).toBeEnabled();
  await expect(box(p, 'unmap')).toBeEnabled();
  await expect(p.locator('#o-apx-why')).toHaveText('');
  await box(p, 'rate').check();
  await box(p, 'unmap').check();
  const made = await makeOnScreen(p);
  // pdf는 ERD의 첫 형식이라 요청에 format 칸을 싣지 않는다(exportBodyOf — 서버 기본값)
  expect(made.body).toMatchObject({ kind: 'erd', appendix: { rate: true, unmap: true } });
  expect(made.body.format ?? 'pdf').toBe('pdf');
  // 인쇄 왕복 — 부록 없는 같은 ERD PDF보다 쪽이 많고(부록이 새 쪽에서 시작), PDF 글자에 부록 머리가 있다
  const c = await apiAs('tmod');
  const withApx = await doneOf(c, made.id);
  const plain = await doneOf(c, (await createApi(c, { kind: 'erd', format: 'pdf' })).id);
  expect(withApx.renderMeta?.pages, '부록 포함 최종 쪽 수').toBeGreaterThan(plain.renderMeta!.pages!);
  const pdf = await fileOf(c, made.id);
  // TP5302-04 — 내려받은 PDF의 실제 쪽 수 = 서버 renderMeta.pages = 화면(최근 만든 산출물 행)에 보인 쪽 수
  const pages = pdfPages(pdf);
  expect(pages, '내려받은 PDF 실제 쪽 수 = renderMeta.pages').toBe(withApx.renderMeta!.pages);
  await p.reload();
  // 최근 행(새것이 위) — 부록 없는 ERD(방금 API로 만든 것) · 부록 포함 ERD 순, 쪽 수는 각 행의 renderMeta.pages
  await expect(p.locator('#recent tr td:nth-child(2)').filter({ hasText: /^ERD/ })).toHaveText([`ERD (공식) · ${plain.renderMeta!.pages}쪽`, `ERD (공식) · ${pages}쪽`], { timeout: 30_000 });
  await p.context().close();
  const t = pdfText(pdf);
  expect(t.text.replace(/\s+/g, '')).toContain('부록A');
  expect(t.text.replace(/\s+/g, '')).toContain('부록B');
  // 서버도 이미지 형식에는 넣지 않는다(dropped image)
  const png = await createApi(c, { kind: 'erd', format: 'png', appendix: { rate: true } });
  expect(png.appendix).toEqual({ rate: false, unmap: false, dropped: { rate: 'image' } });
  await doneOf(c, png.id);
  await c.dispose();
});

test('[BH-outputs-038][OUT-R05] 만들기 권한 · 흐리게 규칙은 그대로(out.export) — 조회 전용은 부록을 골라 미리볼 수 있지만 만들기 흐리게, 서버는 403', async ({ browser }) => {
  const p = await openOutputs(browser, 'tview');
  await box(p, 'rate').check();
  await expect(apxHeads(p).first()).toHaveText(/^부록 A · 표준 준수율 — /, { timeout: 30_000 });
  await expect(p.locator('#o-go')).toHaveAttribute('aria-disabled', 'true');
  let posts = 0;
  p.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/exports')) posts++;
  });
  // 흐린 버튼(aria-disabled)도 누르면 이유를 알린다(R-17) — Playwright는 aria-disabled를 누를 수 없는 것으로 보므로 force
  await p.locator('#o-go').click({ force: true });
  await expect(p.locator('#toasts .toast').last()).toContainText('조회 전용 계정은 미리보기만');
  expect(posts).toBe(0);
  await p.context().close();
  const v = await apiAs('tview');
  const r = await v.post(`/api/v1/areas/${area}/exports`, { headers: key(), data: { kind: 'table_def', basis: 'confirmed', ver: 1, appendix: { rate: true, unmap: true } } });
  expect(r.status(), await r.text()).toBe(403);
  await v.dispose();
});

// ── 리뷰 1 수정(TP5302-01 · 02 · 03) — 미리보기 = 서버 · 파일 값 ──
/** 화면 부록 B 표(6행까지)와 파일 부록 B 행 — 엑셀은 끝의 빈 칸을 싣지 않아 4칸으로 채운다 */
const four = (rows: string[][]) => rows.map((r) => [0, 1, 2, 3].map((i) => r[i] ?? ''));

test('[OUT-R05][BH-outputs-035] 선택한 테이블 — 부록 미리보기 요약 · 미매핑은 고른 테이블만 = 만든 파일의 부록 시트(TP5302-03)', async ({ browser }) => {
  const c = await apiAs('tmod');
  const conf = await compOf(c, 'basis=confirmed&ver=1');
  const p = await openOutputs(browser, 'tmod');
  await p.locator('#o-scope').selectOption('pick');
  await p.locator('#o-pick').getByText('P5302_CUST_M', { exact: true }).click();
  await expect(p.locator('#o-pick input[type="checkbox"]:checked')).toHaveCount(1);
  await box(p, 'rate').check();
  await box(p, 'unmap').check();
  await expect(apxHeads(p)).toHaveCount(2);
  await expect(apxHeads(p).nth(1)).toHaveText(/^부록 B · 미매핑 목록 — \d+건$/, { timeout: 30_000 });
  const heads = await apxHeads(p).allTextContents();
  const n = Number(/— (\d+)건$/.exec(heads[1]!)![1]);
  expect(n, '고른 테이블만 — 영역 전체보다 적다').toBeLessThan(conf.bad);
  const shown = await apxRows(p);
  expect(shown.map((r) => r[0]).every((x) => x.startsWith('고객 ') || x.startsWith('고객.')), shown.map((r) => r[0]).join(' / ')).toBe(true);
  const made = await makeOnScreen(p);
  expect(made.body).toMatchObject({ appendix: { rate: true, unmap: true } });
  await doneOf(c, made.id);
  const sh = await sheetsOf(await fileOf(c, made.id));
  const names = Object.keys(sh);
  const aName = names.find((x) => x.startsWith('부록 A'))!, bName = names.find((x) => x.startsWith('부록 B'))!;
  const fileRows = bodyAfter(sh[bName]!, '대상');
  expect(fileRows.length, '파일 미매핑 수 = 화면 건수').toBe(n);
  expect(four(fileRows.slice(0, 6))).toEqual(shown);
  // 부록 A — 화면 머리의 값(고른 테이블만 센 것)이 파일 요약 줄과 같다
  const m = /— (\S+) \(미준수 (\d+) · 예외 (\d+) · 신청 중 (\d+) · 비대상 (\d+)\)/.exec(heads[0]!)!;
  expect(sh[aName]!.flat().join(' | ')).toContain(`준수율 ${m[1] === '미산정' ? '—%' : m[1]} (미준수 ${m[2]}, 예외 ${m[3]}, 신청 중 ${m[4]}, 비대상 ${m[5]}`);
  await p.context().close();
  await c.dispose();
});

test('[BH-outputs-035][OUT-R05] 작업본 — 연결 용어가 사전에서 삭제되면 부록 미매핑 표 건수 · 행 = 준수율 API 미준수(같은 사전 상태 — TP5302-02)', async ({ browser }) => {
  const c = await apiAs('tmod');
  type Hit = { id: string; name: string; abbr: string; ver: number; kind: string };
  const t = ((await (await c.get(`/api/v1/dictionary/search?kind=term&q=${encodeURIComponent(GONE.name)}&limit=10`)).json()) as { items: Hit[] }).items.find((x) => x.kind === 'term' && x.name === GONE.name)!;
  expect(t, '기관 용어').toBeTruthy();
  // 그 용어를 쓰는 속성(주문.부록검증)을 표준으로 — 표준 맞추기 화면에서 그 행만 골라 적용(사전에 있음 → 표준 ok + 용어 연결)
  const wv = (await versions(area)).find((x) => x.state === 'edit')!.ver;
  const stdOf = async () => ((await (await c.get(`/api/v1/areas/${area}/versions/${wv}/std-align?limit=200`)).json()) as { items: Array<{ name: string; s: string | null }> }).items.find((x) => x.name === GONE.name)?.s;
  const sp = await openAs(browser, BASE, 'tmod');
  await sp.goto(`/standardize?area=${area}`);
  const cb = sp.getByRole('checkbox', { name: `주문.${GONE.name} 선택`, exact: true });
  await expect(cb).toBeVisible({ timeout: 60_000 });
  if (!(await cb.isChecked())) await cb.check();
  await sp.locator('#sd-apply').click();
  await expect(sp.locator('#mo-apply')).toBeVisible();
  await sp.locator('#ap-go').click();
  await expect(sp).toHaveURL(/\/model\?/, { timeout: 60_000 });
  await sp.context().close();
  await expect.poll(stdOf, { timeout: 90_000, message: '주문.부록검증 표준' }).toBe('ok');
  const before = await compOf(c, 'basis=work');
  await dictApprove(await dictReq(c, 'P5302 용어 삭제', [{ key: 'k1', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }]));
  await expect.poll(async () => (await compOf(c, 'basis=work')).gone, { timeout: 30_000, message: '연결 끊김이 준수율에 반영' }).toBeGreaterThan(before.gone);
  const work = await compOf(c, 'basis=work');
  const p = await openOutputs(browser, 'tmod');
  await p.locator('#o-ver').selectOption('work');
  await box(p, 'unmap').check();
  await expect(apxHeads(p)).toHaveText([`부록 A · 미매핑 목록 — ${work.bad}건`], { timeout: 30_000 });
  // 6행 넘게 있어도 삭제된 용어 행은 그 엔터티(주문) 쪽 — 미리보기가 그 행을 보이는지 앞쪽 행으로 확인할 수 없으면 건수로만 본다
  const shown = await apxRows(p);
  expect(shown.length).toBe(Math.min(6, work.bad));
  if (work.bad <= 6) expect(shown.map((r) => r[2])).toContain('삭제된 용어');
  await p.context().close();
  await c.dispose();
});

test('[BH-outputs-013][BH-outputs-035] 사본을 만든 뒤 검수 기준이 바뀌어도 — 확정본 미리보기 머리 · 엔터티별 행 · 미매핑 = 서버 요약 = 만든 파일(사본의 검수 기준 판, TP5302-01)', async ({ browser }) => {
  const c = await apiAs('tmod');
  const snap = (await (await c.get(`/api/v1/areas/${area}/versions/1/snapshot`)).json()) as { meta: { checkVer?: number | null } };
  const snapVer = snap.meta.checkVer!;
  expect(snapVer, '사본의 검수 기준 판').toBeGreaterThan(0);
  // 검수 기준 바꾸기(DA) — 엔터티 접미 규칙을 막음으로(고객 · 고객이력은 ‘정보’로 끝나지 않는다)
  const da = await apiAs('tda');
  const cur = (await (await da.get('/api/v1/rule-policy')).json()) as { ver: number; body: { model: { entitySuffix: Array<{ w: string; a: string }>; entitySuffixLvl: string } } };
  const body = structuredClone(cur.body);
  body.model.entitySuffix = [{ w: '정보', a: 'INFO' }];
  body.model.entitySuffixLvl = 'block';
  let imp = (await (await da.post('/api/v1/rule-policy/impacts', { headers: key(), data: { body } })).json()) as { id: string; state: string };
  await expect.poll(async () => (imp = (await (await da.get(`/api/v1/rule-policy/impacts/${imp.id}`)).json()) as typeof imp).state, { timeout: 60_000 }).toBe('done');
  const saved = await da.put('/api/v1/rule-policy', { headers: { 'If-Match': String(cur.ver) }, data: { body, impactId: imp.id, ack: true } });
  expect(saved.status(), await saved.text()).toBe(200);
  const nowVer = ((await saved.json()) as { policy: { ver: number } }).policy.ver;
  await da.dispose();
  expect(nowVer).not.toBe(snapVer);
  const conf = await compOf(c, 'basis=confirmed&ver=1');
  // 준수검사 카드 — 머리의 판 = 사본의 판, 엔터티별 행 = 파일
  const p = await openOutputs(browser, 'tmod', 'cmp');
  await expect(p.locator('#o-prev .ph')).toHaveText(`요약 · 준수율 ${rateText(conf.rate)} (미준수 ${conf.bad}, 예외 ${conf.ex}, 신청 중 ${conf.req}, 비대상 ${conf.na}${conf.off ? `, 미적용 규칙 ${conf.off}개` : ''}) — 모델 화면과 같은 계산 · 검수 기준 v${snapVer}`, { timeout: 30_000 });
  const rowsLoc = p.locator('#o-prev tbody tr');
  await expect(rowsLoc).toHaveCount(Math.min(6, conf.entities!.length), { timeout: 30_000 });
  const ents = await rowsLoc.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')));
  const made = await makeOnScreen(p);
  await doneOf(c, made.id);
  const sh = await sheetsOf(await fileOf(c, made.id));
  expect(bodyAfter(sh['엔터티별']!, '엔터티').slice(0, 6).map((r) => r.slice(0, 6))).toEqual(ents);
  expect(sh['요약']!.flat().join(' | ')).toContain(`검수 기준 v${snapVer}`);
  // 테이블 정의서 + 부록 B — 미매핑 행(상태 이름까지) = 파일
  await p.locator('#cards .ocard[data-k="tbl"]').click();
  await box(p, 'unmap').check();
  await expect(apxHeads(p)).toHaveText([`부록 A · 미매핑 목록 — ${conf.bad}건`], { timeout: 30_000 });
  const shown = await apxRows(p);
  const m2 = await makeOnScreen(p);
  await doneOf(c, m2.id);
  const sh2 = await sheetsOf(await fileOf(c, m2.id));
  const aName = Object.keys(sh2).find((x) => x.startsWith('부록 A'))!;
  expect(four(bodyAfter(sh2[aName]!, '대상').slice(0, 6))).toEqual(shown);
  await p.context().close();
  await c.dispose();
});
