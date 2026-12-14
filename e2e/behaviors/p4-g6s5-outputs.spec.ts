// T-P4-G6S5 — 산출물(SC-38) E2E 보강(P4 G6 1회차 수정 ⑤): BH-outputs-019(단위 시험만이던 양식 · 표지)를 실제 화면으로 덮고,
// BH-outputs-008(결재 문서 없는 이전 확정본 — F-1275)은 만들 방법이 없어 fixme(사유) 그대로.
// 기대 근거(목업 = 사양): docs/ux/mockups/outputs.html 72 ~ 73줄(o-tpl 기관 양식 (KDA 산출물 양식 v2) · 기본 양식, o-cover 표지 기본 켬) ·
//   209줄(만들기 결과 토스트 꼬리 ‘ · {양식}’ + 표지면 ‘ · 표지 포함’) + docs/impl/trace/behaviors/outputs.json. 목업의 ‘시연’ 토스트는 제품에서 실제 만들기 결과 토스트다.
// - 데이터는 화면 · API로만(DB 직접 쓰기 없음): 엑셀 정의서 가져오기 → 표준 맞추기 → 확정 신청 → 승인(v1 확정본). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { makeSystem } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const AREA = 'G6S5 산출 양식';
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
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(((await g.json()) as { rev: number }).rev) }, data: { why: 'G6S5 준비 승인' } });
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
const ROWS: DefRow[] = [
  col('G6S5_CUST_M', '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk }),
  col('G6S5_CUST_M', '고객', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100' }),
];
async function importArea(name: string, rows: DefRow[]): Promise<string> {
  const mod = await apiAs('tmod');
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: name, file: { name: 'G6S5.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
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
/** 판정 최신 → 표준 맞추기(‘사전에 있음’ 적용) → 판정 최신 */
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
  const post = (seq: number) => mod.post(`/api/v1/areas/${a}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: `G6S5 v${v.ver} 확정`, why: `G6S5 v${v.ver} 확정` } });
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
  worker = await startImportWorker();
  await makeSystem(BASE, 'ERP', '통합ERP');
  area = await importArea(AREA, ROWS);
  await applyStd(browser, area);
  await approveAll(await submit(area));
});

const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t });

test('[BH-outputs-019] 양식 · 표지 — 기본은 ‘기관 양식’ · 표지 켬, 고른 양식 · 표지 여부가 만들기 결과 토스트에 반영(기관 양식 · 표지 포함 / 기본 양식 · 표지 없음)', async ({ browser }) => {
  test.setTimeout(300_000);
  const p = await openAs(browser, BASE, 'tmod');
  await p.goto(`/outputs?area=${area}`);
  await expect(p.locator('#o-title')).toBeVisible({ timeout: 30_000 });
  const tpl = p.locator('#o-tpl');
  const cover = p.locator('#o-cover');
  await expect(tpl.locator('option')).toHaveText(['기관 양식 (KDA 산출물 양식 v2)', '기본 양식']);
  await expect(tpl.locator('option:checked')).toHaveText('기관 양식 (KDA 산출물 양식 v2)');
  await expect(cover).toBeChecked();
  await expect(p.locator('label', { has: cover })).toHaveText('표지에 버전·확정일·승인자 넣기');
  const go = p.locator('#o-go');
  const made = /을\(를\) 만들었습니다 — 최근 만든 산출물에서 내려받으세요/;

  // ① 기본값 그대로 — ‘ · 기관 양식 · 표지 포함’
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await go.click();
  const t1 = toast(p, made).first();
  await expect(t1).toBeVisible({ timeout: 120_000 });
  await expect(t1).toContainText(' · 기관 양식 · 표지 포함');
  await expect(go).not.toHaveAttribute('aria-busy', 'true');
  const n1 = await toast(p, made).count();

  // ② 기본 양식 · 표지 끔 — ‘ · 기본 양식’(표지 포함 없음)
  await tpl.selectOption({ label: '기본 양식' });
  await cover.uncheck();
  await go.click();
  await expect(toast(p, made)).toHaveCount(n1 + 1, { timeout: 120_000 });
  const t2 = toast(p, made).filter({ hasText: '기본 양식' }).first();
  await expect(t2).toBeVisible();
  await expect(t2).not.toContainText('표지 포함');
  await expect(t2).not.toContainText('기관 양식');
  await p.context().close();
});

test.fixme('[BH-outputs-008] 기준 버전 — 결재 문서가 없는 이전 확정본(시드)은 ‘vN 확정본 (공식) · 결재 문서 기록 없음’으로 남음 — 만들 수 없음(F-1275): 확정본은 결재 완료(approvals model-effects)로만 생기고 시드 DB에도 없음 · 화면 · API로 만들 방법 없음(시드 또는 시험용 계약 필요)', () => {});
