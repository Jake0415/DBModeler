// T-P4-G6S5 — 산출물(SC-38) E2E 보강(P4 G6 1회차 수정 ⑤): BH-outputs-019(단위 시험만이던 양식 · 표지)를 실제 화면으로 덮고,
// BH-outputs-008(결재 문서 없는 이전 확정본 — F-1275)은 화면 · API로 만들 수 없어 선택 시드 legacy(T-P5-001 · T-P5-952 — 시험 시작 때 시드 도구 호출, e2e/fixtures/legacy-seed.ts)로 준비해 확인한다.
// 기대 근거(목업 = 사양): docs/ux/mockups/outputs.html 72 ~ 73줄(o-tpl 기관 양식 (KDA 산출물 양식 v2) · 기본 양식, o-cover 표지 기본 켬) ·
//   209줄(만들기 결과 토스트 꼬리 ‘ · {양식}’ + 표지면 ‘ · 표지 포함’) + docs/impl/trace/behaviors/outputs.json. 목업의 ‘시연’ 토스트는 제품에서 실제 만들기 결과 토스트다.
// - 데이터는 화면 · API로만(DB 직접 쓰기 없음): 엑셀 정의서 가져오기 → 표준 맞추기 → 확정 신청 → 승인(v1 확정본). 파일 시작에 DB를 시드 TEMPLATE으로 되돌린다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { makeSystem } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { ensureLegacySeed } from '../fixtures/legacy-seed';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const AREA = 'G6S5 산출 양식';
let collab: CollabHandle | null = null;
let area = '';
// 가져오기 worker — 만든 즉시(준비 대기 전) 담고, DB를 되돌리기 전(beforeRestore)에 모두 끝난 것을 확인한다(p4-008-excel-import.spec.ts 선례 · TP4G6S5-08).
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
// worker 끄기는 별도 afterAll이 아니라 DB 되돌리기 훅 안의 관문으로 — 끝난 것을 확인하지 못하면 DB를 되돌리지 않는다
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
  await startImportWorker(undefined, track, isClosing);
  await makeSystem(BASE, 'ERP', '통합ERP');
  area = await importArea(AREA, ROWS);
  await applyStd(browser, area);
  await approveAll(await submit(area));
  // worker는 산출물 만들기(내보내기 작업)에도 쓰므로 켜 둔다 — 파일 끝 beforeRestore에서 끄고 끝난 것을 확인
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
  const doneText = '을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요';
  const made = new RegExp(doneText.replace(/[()]/g, '\\$&'));
  /** 토스트 글(.tx — 닫기 · 동작 버튼 글 빼고) */
  const madeTexts = () => toast(p, made).locator('.tx').allTextContents();
  /** 옵션을 하나씩 바꿔 만들기 → 새로 뜬 결과 토스트의 꼬리가 정확히 그 조합(목업 209줄 ‘ · {양식}{ · 표지 포함}’)인지 */
  async function makeAndTail(tail: string): Promise<void> {
    const before = await madeTexts();
    const cnt = (l: string[], t: string) => l.filter((x) => x === t).length;
    /** 누르기 전보다 개수가 늘어난 문구 = 이번 만들기의 결과 토스트(앞 토스트가 사라져도 늘지 않는다) */
    const freshNow = async () => {
      const now = await madeTexts();
      return [...new Set(now)].filter((t) => cnt(now, t) > cnt(before, t));
    };
    await expect(go).not.toHaveAttribute('aria-disabled', 'true');
    await go.click();
    await expect.poll(async () => (await freshNow()).length, { timeout: 120_000, message: `새 결과 토스트(${tail})` }).toBeGreaterThan(0);
    const fresh = await freshNow();
    expect(fresh.length, '새 결과 토스트 하나').toBeGreaterThanOrEqual(1);
    // F-1519 — 첫 정규식 일치만 보면 ‘ · 기본 양식 · 기관 양식’도 통과한다. 완료 문구 뒤 전체를 비교한다
    const tailOf = (t: string) => t.slice(t.indexOf(doneText) + doneText.length);
    for (const t of new Set(fresh)) expect(tailOf(t), t).toBe(tail);
    await expect(go).not.toHaveAttribute('aria-busy', 'true');
  }

  // ① 기본값 그대로 — 기관 양식 · 표지 켬
  await makeAndTail(' · 기관 양식 · 표지 포함');
  // ② 표지만 끔(양식은 기관 양식 그대로) — 표지 문구가 체크박스를 따른다
  await cover.uncheck();
  await makeAndTail(' · 기관 양식');
  // ③ 표지 다시 켜고 양식만 기본 양식으로 — 양식 이름이 선택을 따르고 표지 문구는 그대로
  await cover.check();
  await tpl.selectOption({ label: '기본 양식' });
  await makeAndTail(' · 기본 양식 · 표지 포함');
  // ④ 양식 기본 그대로 표지만 끔
  await cover.uncheck();
  await makeAndTail(' · 기본 양식');
  await p.context().close();
});

// 결재 문서 없는 확정본은 화면 · API로 만들 수 없어 선택 시드 legacy(@neodb/db seedFixtures — 시스템 LEGACY · 영역 ‘이전 확정 영역’ v1 · v2 확정, 결재 문서 없음)로 준비한다.
// 공용 TEMPLATE에는 넣지 않고(TP5952-03) 이 시험이 시작할 때 시드 도구를 불러 시나리오 DB에 넣는다 — 기본 TEMPLATE(legacy 없음)으로 시작하는 관문 · worktree · ci:e2e 모두 같은 준비(TP5952-01).
// 파일 끝 종료 정리가 DB를 TEMPLATE에서 다시 만들므로 다음 파일에 남지 않는다.
test('[BH-outputs-008] 기준 버전 — 결재 문서가 없는 이전 확정본(시드)은 버전마다 ‘vN 확정본 (공식) · 결재 문서 기록 없음’(최신순 · 다음 버전이 확정돼도 남음)이고 최신 확정본이 기본 · 이전 확정본도 고를 수 있음 (F-1275)', async ({ browser }) => {
  await ensureLegacySeed();
  const da = await apiAs('tda');
  const list = await da.get('/api/v1/systems/LEGACY/areas');
  expect(list.status(), `선택 시드 legacy 준비 뒤 시스템 LEGACY 영역 목록 — ${await list.text()}`).toBe(200);
  const legacy = ((await list.json()) as { items: Array<{ id: string; name: string }> }).items.find((x) => x.name === '이전 확정 영역');
  expect(legacy, '선택 시드 legacy 영역 ‘이전 확정 영역’').toBeTruthy();
  const vers = ((await (await da.get(`/api/v1/areas/${legacy!.id}/versions`)).json()) as { items: Array<{ ver: number; state: string; docId: string | null }> }).items;
  await da.dispose();
  expect(vers.filter((v) => v.state === 'confirmed').map((v) => [v.ver, v.docId ?? null]).sort()).toEqual([[1, null], [2, null]]);
  const p = await openAs(browser, BASE, 'tda');
  await p.goto(`/outputs?area=${legacy!.id}`);
  await expect(p.locator('#o-title')).toBeVisible({ timeout: 30_000 });
  const ver = p.locator('#o-ver');
  await expect(ver.locator('option')).toHaveText(['v2 확정본 (공식) · 결재 문서 기록 없음', 'v1 확정본 (공식) · 결재 문서 기록 없음']);
  await expect(ver.locator('option:checked')).toHaveText('v2 확정본 (공식) · 결재 문서 기록 없음');
  // 미리보기 머리(목업 P.tbl — ‘{카드} · vN 확정본’)가 최신 확정본 v2 기준
  const head = p.locator('#o-prev .ph').first();
  await expect(head).toContainText('v2 확정본');
  // TP5952-02: v1을 고르면 서버에 v1 확정본 기준(basis=confirmed&ver=1)으로 묻고 성공해야 하며, 응답 기준이 v1 확정본이고 화면도 v1 기준으로 바뀐다
  const v1Res = p.waitForResponse((r) => {
    const u = new URL(r.url());
    return /\/areas\/[^/]+\/compliance$/.test(u.pathname) && u.searchParams.get('basis') === 'confirmed' && u.searchParams.get('ver') === '1';
  }, { timeout: 30_000 });
  await ver.selectOption({ label: 'v1 확정본 (공식) · 결재 문서 기록 없음' });
  const res = await v1Res;
  expect(res.status(), `v1 확정본 기준 준수율 조회 — ${await res.text()}`).toBe(200);
  const basis = ((await res.json()) as { basis: { kind: string; ver: number } }).basis;
  expect({ kind: basis.kind, ver: basis.ver }, '서버가 돌려준 기준 = v1 확정본').toEqual({ kind: 'confirmed', ver: 1 });
  await expect(ver.locator('option:checked')).toHaveText('v1 확정본 (공식) · 결재 문서 기록 없음');
  await expect(head).toContainText('v1 확정본');
  await expect(head).not.toContainText('v2 확정본');
  await expect(p.locator('#o-note')).toContainText('공식 산출물은 확정본으로만 만듭니다.');
  await expect(p.locator('#o-snap-err')).toHaveCount(0);
  await p.context().close();
});
