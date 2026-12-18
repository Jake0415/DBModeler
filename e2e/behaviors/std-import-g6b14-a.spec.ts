// P2 끝 관문 보강(T-P2-G6B14) — 표준 맞추기(SC-34 /standardize) 동작 E2E. 실제 브라우저 · 실제 API · 실제 collab · 읽기 worker.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/standardize.json 각 행의 expected 문장 + docs/ux/mockups/standardize.html · assets/app.js.
// 데이터: 시드에는 시스템이 없다 — tadm이 API로 시스템 ERP를 만들고, 모델 내용은 엑셀 정의서(실행 중에 만든 파일)를 API로 가져와서만 만든다(DB 직접 쓰기 없음).
//   판정을 바꾸는 편집(물리명 · 이름 없는 엔터티)은 S-16처럼 collab(서버 쓰기 검증을 거치는 실제 경로)으로, 용어 신청 · 반려 · 용어 삭제는 화면 · 결재 API로 한다.
//   사전(공통표준 2025.11) 근거 — 용어: 고객번호(CUST_NO) · 고객명(CUST_NM) · 주문금액(ORDR_AMT), 단어: 부서 · 코드(용어 부서코드 없음), ‘빙글’ · ‘사원’ 미등록 단어(S-16과 같은 값).
// 실행 방식: 파일은 기본 모드(시험 하나가 실패해도 다음 시험이 돈다 — 실패 뒤 새 worker는 DB를 다시 만들고 beforeAll이 데이터를 다시 만든다).
//   앞 시험 결과를 쓰는 묶음만 serial. 행 하나의 기대가 다른 행의 결과를 가리지 않게 시험을 행 단위로 나눴다.
// 구현이 기대와 다르면 시험은 실패로 남긴다(skip · fixme · 기대 완화 없음).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { addEntity, attrsOf, entitiesMap, transactAtomic } from '../../packages/model-doc/src/index';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { requestDict, search } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const VIEW = { width: 1920, height: 1080 };
const SYS = 'ERP';
const VER = 1;
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
let n = 0;
const key = () => ({ origin: BASE, 'idempotency-key': `g6b14a-${Date.now()}-${n++}` });

type Id = (typeof TEST_ACCOUNTS)[number]['id'];
type Auth = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
interface Row { itemId: string; kind: 'attr' | 'entity'; entityId: string; entityName: string; name: string; phys: string; st: string; code: string; actions: string[] }
interface List { head: { state: string; stale: boolean; counts: Record<string, number> }; items: Row[] }

const nameOf = (id: Id) => TEST_ACCOUNTS.find((a) => a.id === id)!.name;
async function apiAs(id: Id): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
/** beforeAll에서 쓰는 로그인한 브라우저 페이지(쿠키는 컨텍스트에) */
async function pageAs(browser: Browser, id: Id): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: VIEW });
  const r = await ctx.request.post('/api/v1/auth/login', { headers: { origin: BASE }, data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return { ctx, page: await ctx.newPage() };
}
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
const stdPath = (area: string, tail = '') => `/api/v1/areas/${area}/versions/${VER}/std-align${tail}`;

/** 판정 목록 — 머리가 최신(fresh · stale 아님)이 될 때까지 다시 읽는다 */
async function freshList(ctx: APIRequestContext, area: string, until: (l: List) => boolean = () => true): Promise<List> {
  let last: List | null = null;
  await expect
    .poll(
      async () => {
        const r = await ctx.get(stdPath(area));
        if (r.status() !== 200) return `HTTP ${r.status()}`;
        last = (await r.json()) as List;
        return last.head.state === 'fresh' && !last.head.stale && until(last);
      },
      { timeout: 90_000, message: `판정 목록 최신(${area})` },
    )
    .toBe(true)
    .catch((e: unknown) => {
      // 실패 원인을 남긴다(F-1763 — 전체 실행에서만 실패): 마지막 응답의 상태 · 낡음 · 판정이 남은 행
      const l = last as List | null;
      const left = l ? l.items.filter((x) => x.st && x.st !== 'ok').map((x) => `${x.kind}:${x.name}=${x.st}/${x.code}`).slice(0, 12).join(', ') : '-';
      throw new Error(`${(e as Error).message}\n마지막 목록: state=${l?.head.state} stale=${l?.head.stale} 남은 행=${left}`);
    });
  return last!;
}
const attrOf = (l: List, name: string): Row => {
  const r = l.items.find((x) => x.kind === 'attr' && x.name === name);
  if (!r) throw new Error(`판정 목록에 속성 ‘${name}’ 없음 — ${l.items.map((x) => x.name).join(', ')}`);
  return r;
};

/** tmod(ERP 모델러)가 엑셀 정의서를 API로 가져와 새 업무 영역을 만든다 — 영역 id */
async function importArea(areaName: string, rows: DefRow[]): Promise<string> {
  const mod = await apiAs('tmod');
  try {
    const up = await mod.post(`/api/v1/systems/${SYS}/model-imports`, {
      headers: key(),
      multipart: { target: 'new_area', areaName, file: { name: `${areaName}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
    });
    expect(up.status(), await up.text()).toBe(202);
    const id = ((await up.json()) as { id: string }).id;
    let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
    await expect
      .poll(async () => {
        b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
        return b.status;
      }, { timeout: 60_000 })
      .toBe('ready');
    const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
    const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
    expect(c.status(), await c.text()).toBe(200);
    b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
    expect(b.areaId, '가져오기로 만든 영역 id').toBeTruthy();
    await freshList(mod, b.areaId!, (l) => l.items.length > 0);
    return b.areaId!;
  } finally {
    await mod.dispose();
  }
}

async function open(page: Page, auth: Auth, id: Id, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await expect(page.locator('h1')).toHaveText('표준 맞추기');
}
const rowOf = (page: Page, name: string) => page.locator('#rows tr[data-id]', { hasText: name });
const toastOf = (page: Page, text: string | RegExp) => page.locator('#toasts .toast', { hasText: text }).last();
/** 흐리게 = disabled 또는 aria-disabled="true"(목업 ‘흐리게’) */
const dimmed = (l: Locator) => l.evaluate((el) => (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true');
/** 판정 행이 그려질 때까지 — 화면이 처음에 골라 둔 행(사전에 있음)은 [선택 해제]로 풀고 시작한다(시험마다 고른 행만 다루게) */
async function ready(page: Page): Promise<void> {
  await expect(page.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 30_000 });
  const c = page.locator('#sd-clear');
  if ((await c.count()) && !(await dimmed(c))) await c.click();
}
/** 설명이 있는 정의서 행(확정 신청의 모델 검증 — 엔터티 · 속성 정의 — 을 지나게) */
const dcol = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow =>
  ({ table_name: t, table_logical_name: tl, table_description: `${tl} 정보를 관리하는 시험용 테이블입니다`, column_name: c, column_logical_name: cl, data_type: type, description: `${cl} 값을 담는 시험용 컬럼입니다`, ...o });
/** 결재 문서 머리(rev · step) — 응답이 { doc } 또는 문서 그대로 */
async function docOf(ctx: APIRequestContext, docId: string): Promise<{ id: string; rev: number; step: string }> {
  const r = await ctx.get(`/api/v1/approvals/${docId}`);
  expect(r.status(), `결재 문서 ${docId}`).toBe(200);
  const j = (await r.json()) as { doc?: { id: string; rev: number; step: string }; id: string; rev: number; step: string };
  return j.doc ?? j;
}
/** 지금 떠 있는 토스트 글자 전부(실패 때 무엇이 떴는지 보이게) */
const toastsText = (page: Page) => page.locator('#toasts .toast').allTextContents().then((a) => a.join(' | '));
/** 결재선 끝까지 승인(결재 API) */
async function approveAll(docId: string): Promise<void> {
  const by: Record<string, Id> = { da: 'tda', biz: 'tbiz', final: 'town' };
  const any = await apiAs('tda');
  let doc = await docOf(any, docId);
  await any.dispose();
  for (let i = 0; i < 5 && doc.step !== 'done'; i++) {
    const who = by[doc.step];
    expect(who, `모르는 단계 ${doc.step}`).toBeTruthy();
    const c = await apiAs(who!);
    const a = await c.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: {} });
    expect(a.status(), `${doc.step} 승인(${who}) — ${await a.text()}`).toBe(200);
    doc = { ...doc, ...((await a.json()) as { rev: number; step: string }) };
    await c.dispose();
  }
  expect(doc.step, `${docId} 반영`).toBe('done');
}
const clearChip = (page: Page) => page.locator('#slh').getByRole('button', { name: /상태/ }).click();

/** collab 문서에 편집 하나를 보내고 ACK를 기다린다(그 계정 세션) */
async function collabEdit(page: Page, area: string, fn: (work: Parameters<Parameters<typeof transactAtomic>[1]>[0]) => void): Promise<void> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${area}:${VER}`, sid: await sidOf(page.context()) });
  expect(r.denied, 'collab 연결').toBeNull();
  const c = r.client;
  try {
    expect(c.readOnly, 'collab 쓰기 가능').toBe(false);
    transactAtomic(c.doc, fn);
    await waitUntil(() => c.acked > 0 || c.of('reject').length > 0, 20_000, 'collab 저장 ACK');
    expect(c.of('reject'), 'collab 저장 거부 없음').toEqual([]);
  } finally {
    c.destroy();
  }
}

/** 화면으로 표준 맞추기 적용 — 행마다 처리 방법을 고르고 [선택 적용] → 창 [적용] → 모델 화면 */
async function uiApply(page: Page, area: string, picks: Array<[string, string]>, why = '시험 신청 사유'): Promise<void> {
  await page.goto(`/standardize?area=${area}`);
  await ready(page);
  for (const [name, act] of picks) {
    const r = rowOf(page, name);
    await r.locator('input[type=checkbox]').check();
    const sel = r.locator('select.sd-proc');
    if (await sel.count()) await sel.selectOption(act);
  }
  await page.locator('#sd-apply').click();
  const dlg = page.locator('#mo-apply');
  await expect(dlg).toBeVisible();
  if (await dlg.locator('#ap-why').count()) await dlg.locator('#ap-why').fill(why);
  if (await dlg.locator('#ap-exwhy').count()) await dlg.locator('#ap-exwhy').fill(why);
  await dlg.locator('#ap-go').click();
  await expect(page).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
}

/**
 * 엔터티 용어 만들기(F-751 · D-083) — 시드에 엔터티 용어가 없어 사전 화면 바구니로 신청(사전 › 신청 › 엔터티 용어) → 결재 승인(API).
 * page = 로그인한 tmod 화면. phys = 사전이 계산한 물리명(구성 단어 약어 + 분류어 접미) — 화면에 나올 때까지 기다린다.
 */
async function makeEntityTerm(page: Page, name: string, phys: string): Promise<void> {
  // 앞 시험이 반려한 내 신청(BH-standardize-049 등)은 사전 화면을 열면 이 브라우저 바구니로 한 번 돌아온다(F-782 복원 — 비동기).
  // 복원이 끝나기 전에 바구니를 비우면, 늦게 끝난 복원이 엔터티 항목을 담은 바구니를 덮어써 반려 항목만 신청됐다(F-1763 — 전체 실행에서만).
  // 그래서 API로 반려된 내 사전 문서를 알아 두고, 사전 화면의 복원 표지(neodb-basket-restored:<사용자>)에 모두 적힌 뒤에 비운다
  const mine = await page.request.get('/api/v1/approvals?box=mine&type=dict&limit=200');
  expect(mine.status(), `내 신청 목록 — ${await mine.text()}`).toBe(200);
  const rejected = ((await mine.json()) as { items: Array<{ id: string; step: string }> }).items.filter((x) => x.step === 'rejected').map((x) => x.id);
  await page.goto('/dictionary');
  if (rejected.length) {
    await expect
      .poll(
        () => page.evaluate((ids) => {
          const k = Object.keys(localStorage).find((x) => x.startsWith('neodb-basket-restored:'));
          const seen = k ? (JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, unknown>) : {};
          return ids.filter((id) => !(id in seen));
        }, rejected),
        { timeout: 30_000, message: `반려 항목 바구니 복원 끝남(${rejected.join(', ')})` },
      )
      .toEqual([]);
  }
  await page.locator('#b-req').click();
  // 바구니에 앞 시험에서 남은 · 반려되어 돌아온(F-782) 항목이 있으면 새 항목 폼이 [새 항목 쓰기](#bk-newform) 뒤로 접힌다(목업 dictionary.html 116) —
  // 패널이 그려질 때까지 기다린 뒤 빼기 단추가 있는 행을 모두 빼고 폼을 편다(G6F4 재실행에서 칩 클릭 시간 초과)
  const nf = page.locator('#bk-newform');
  const ent = page.locator('#pn-request .chip[data-rq="entity"]');
  await expect.poll(async () => (await nf.isVisible()) || (await ent.isVisible()), { message: '바구니 패널 — 새 항목 폼 또는 [새 항목 쓰기]' }).toBe(true);
  const dels = page.locator('#q-body button[aria-label$=" 바구니에서 빼기"]');
  while ((await dels.count()) > 0) {
    const n = await dels.count();
    await dels.first().click();
    await expect(dels).toHaveCount(n - 1);
  }
  await expect(page.locator('#q-body tr[data-key]')).toHaveCount(0);
  if (await nf.isVisible()) await nf.click();
  await ent.click();
  await page.locator('#en-name').fill(name);
  await expect(page.locator('#en-res')).toContainText(phys, { timeout: 10_000 });
  await page.locator('#add-entity').click();
  await expect(page.locator('#q-body tr[data-key]')).toHaveCount(1);
  await page.locator('#rq-why').fill(`F-751 엔터티 용어 준비 ${name}`);
  const created = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 30_000 });
  const go = page.locator('#rq-go');
  await expect(go).toBeEnabled({ timeout: 15_000 });
  await go.click();
  // 신청이 나가거나(POST) 버튼이 ‘경고 확인 후 신청하기’로 바뀔 때까지 기다린다 — 예전 ‘0.5초 뒤 확인’은 경고가 늦게 뜨면
  // 두 번째 누름을 건너뛰어 신청이 나가지 않고 30초 초과로 실패했다(G6 1회차 BH-standardize-061)
  const first = await Promise.race([created.then(() => 'sent' as const), expect(go).toContainText('경고 확인', { timeout: 30_000 }).then(() => 'warn' as const, () => 'none' as const)]);
  if (first === 'warn') await go.click();
  const res = await created;
  expect(res.status(), `엔터티 용어 신청 — ${await res.text()}`).toBe(201);
  const body = (await res.json()) as { id: string; items: Array<{ name: string }> };
  // 신청된 것은 이 엔터티 용어 하나뿐이어야 한다(바구니에 남은 · 돌아온 다른 항목이 섞이거나 덮어쓰지 않음)
  expect(body.items.map((x) => x.name), `엔터티 용어 신청 ${body.id} 항목`).toEqual([name]);
  await approveAll(body.id);
}

/** 작업 버전 확정 신청(API — S-06 submitApi와 같은 방식) — 문서 번호 */
async function submitVersion(ctx: APIRequestContext, area: string): Promise<string> {
  const post = async (seq: number) => {
    const vs = ((await (await ctx.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items;
    const v = vs.find((x) => x.state === 'edit');
    expect(v, '작업 버전(edit)').toBeTruthy();
    return ctx.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, { headers: { origin: BASE, 'idempotency-key': randomUUID() }, data: { expectedRev: v!.rev, expectedSeq: seq, title: 'G6B14 확정 신청', why: 'G6B14 확정 신청' } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}

test.beforeAll('collab · 읽기 worker · 시스템 ERP(API)', async () => {
  test.setTimeout(300_000);
  const envProblem = collabEnvProblem();
  if (envProblem) throw new Error(envProblem);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const adm = await apiAs('tadm');
  const r = await adm.post('/api/v1/systems', { data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: SYS }, headers: key() });
  expect(r.status(), await r.text()).toBe(201);
  await adm.dispose();
});
test.afterAll('worker · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  await stopCollab(collab);
  collab = null;
});

// ───────────────────────── ① 목록 · 필터 · 예외 / 비대상 기록(화면 기록만 — 시험끼리 영향 없음) ─────────────────────────
test.describe('목록 · 필터 · 기록', () => {
  let area = '';
  let emptyArea = '';
  let list: List;
  const ROWS: DefRow[] = [
    col('G14L_CUST_M', '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
    col('G14L_CUST_M', '고객', 'CUST_NAME', '고객명', 'VARCHAR2', { length: '100' }),
    col('G14L_CUST_M', '고객', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10' }),
    col('G14L_CUST_M', '고객', 'BG_CD', '빙글코드', 'VARCHAR2', { length: '10' }),
    col('G14L_EMP_M', '사원', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
    col('G14L_EMP_M', '사원', 'ORD_AMT', '주문금액', 'NUMBER', { length: '15' }),
  ];
  const ent = (name: string) => `${attrOf(list, name).entityName}.${name}`;
  /** 예외 기록(창) — 지금 고른 보이는 행 */
  async function recordEx(page: Page, why: string) {
    await page.locator('#sd-ex').click();
    await page.locator('#sx-why').fill(why);
    await page.locator('#sx-go').click();
    await expect(page.locator('#mo-ex')).toHaveCount(0);
  }

  test.beforeAll('엑셀로 영역 만들기 · 빈 영역 만들기', async () => {
    test.setTimeout(240_000);
    area = await importArea('G14목록', ROWS);
    const mod = await apiAs('tmod');
    list = await freshList(mod, area);
    await mod.dispose();
    const adm = await apiAs('tadm');
    const a = await adm.post(`/api/v1/systems/${SYS}/areas`, { data: { name: 'G14빈영역', description: '' }, headers: key() });
    expect(a.status(), await a.text()).toBe(201);
    emptyArea = ((await a.json()) as { id: string }).id;
    await adm.dispose();
  });

  test('[BH-standardize-003] 머리 범위 배지 ‘범위: 영역 전체 · 테이블 N개 · 속성 M개’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', `/standardize?area=${area}`);
    await ready(page);
    // 엑셀: 테이블 2 · 컬럼 6(참조 엔터티 없음)
    await expect(page.locator('#scope')).toHaveText('범위: 영역 전체 · 테이블 2개 · 속성 6개');
  });

  test('[BH-standardize-019] 상태 칩 줄 오른쪽 ‘분석 <시각> · 사전 기준 현재(제정 N차 + 승인 반영분)’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', `/standardize?area=${area}`);
    await ready(page);
    await expect(page.locator('#chips')).toContainText(/분석 .+ · 사전 기준 현재\(제정 \d+차 \+ 승인 반영분\)/);
  });

  test('[BH-standardize-022][BH-standardize-020] 주소 ?f=ex — 그 칩이 켜진 채 열림 · 빈 필터 ‘필터에 맞는 항목이 없습니다’ + [모두 지우기] → 전체 칩, 맞는 칩 없는 f는 기본 보기', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}&f=ex`);
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', 'ex');
    const empty = page.locator('#rows tr').first();
    await expect(empty).toContainText('필터에 맞는 항목이 없습니다');
    await empty.getByRole('button', { name: '모두 지우기' }).click();
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', '');
    await expect(page.locator('#rows tr[data-id]')).toHaveCount(list.items.length);
    // f 값은 칩 값과 글자로 비교 — 맞는 칩이 없으면 기본 보기
    await page.goto(`/standardize?area=${area}&f=EX`);
    await ready(page);
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', '');
  });

  test('[BH-standardize-021] 건수 줄 — 필터 없으면 ‘N건 · 테이블 순’, 있으면 ‘N건 중 M건 · 테이블 순’ + 칩 ‘상태: <이름> ×’(× = 해제) · 낭독기 건수', async ({ page, accountAuth }) => {
    const total = list.items.length;
    const unreg = list.items.filter((r) => r.st === 'unreg').length;
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await expect(page.locator('#slh')).toContainText(`${total}건 · 테이블 순`);
    await expect(page.locator('#slh [role="status"]')).toHaveText(`${total}건`);
    await page.locator('#chips .chip[data-filter="unreg"]').click();
    await expect(page.locator('#slh')).toContainText(`${total}건 중 ${unreg}건 · 테이블 순`);
    await expect(page.locator('#slh').getByRole('button', { name: /상태/ })).toHaveText('상태: 미등록 단어 ×');
    await expect(page.locator('#slh [role="status"]')).toHaveText(`${unreg}건`);
    await clearChip(page);
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', '');
    await expect(page.locator('#slh')).toContainText(`${total}건 · 테이블 순`);
    await expect(page.locator('#slh')).not.toContainText('건 중');
  });

  test('[BH-standardize-022] f=todo인데 할 일이 0건 — 전체 목록 + 토스트 ‘남은 미준수가 없어 전체 목록을 보여 줍니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${emptyArea}&f=todo`);
    await expect(toastOf(page, '남은 미준수가 없어 전체 목록을 보여 줍니다')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', '');
  });

  test('[BH-standardize-028][BH-standardize-029] [예외로 표시] — 선택 없으면 흐리게, 창 ‘예외로 유지 (선택 N건)’ · 배지 목록 · 사유 칸, 빈 사유면 [예외 기록] 흐리게 + 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    expect(await dimmed(page.locator('#sd-ex')), '선택 없음 — [예외로 표시] 흐리게').toBe(true);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    expect(await dimmed(page.locator('#sd-ex'))).toBe(false);
    await page.locator('#sd-ex').click();
    const dlg = page.locator('#mo-ex');
    await expect(dlg.getByRole('heading').first()).toHaveText('예외로 유지 (선택 2건)');
    await expect(dlg).toContainText(ent('빙글코드'));
    await expect(dlg).toContainText(ent('사원번호'));
    await expect(dlg.locator('#sx-why')).toBeVisible();
    // BH-029 — 비었을 때 · 공백만일 때
    expect(await dimmed(dlg.locator('#sx-go')), '빈 사유 — [예외 기록] 흐리게').toBe(true);
    await dlg.locator('#sx-why').fill('   ');
    expect(await dimmed(dlg.locator('#sx-go')), '공백 사유 — [예외 기록] 흐리게').toBe(true);
    await expect(dlg).toContainText('사유를 입력해야 합니다');
    await expect(dlg.locator('#sx-why')).toHaveAttribute('aria-invalid', 'true');
    await dlg.locator('#sx-go').click({ force: true });
    await expect(dlg).toBeVisible();
  });

  test('[BH-standardize-030][BH-standardize-064] [예외 기록] — 창 닫힘 · 행 ‘예외’ + ‘사유: <사유>’ · 토스트 + [실행 취소] · 모델은 그대로 · 초점은 [선택 적용]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    await recordEx(page, '외부 연계 컬럼');
    for (const nm of ['빙글코드', '사원번호']) {
      await expect(rowOf(page, nm).locator('.badge').first()).toHaveText('예외');
      await expect(rowOf(page, nm)).toContainText('사유: 외부 연계 컬럼');
    }
    const t = toastOf(page, '예외로 기록했습니다');
    await expect(t).toContainText('2건을 예외로 기록했습니다. 아래 줄의 [적용]을 누르면 사유와 함께 모델에 반영됩니다');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    // BH-064 — 기록 뒤 초점은 일괄 처리 줄의 [선택 적용]
    await expect(page.locator('#sd-apply')).toBeFocused();
    // 아직 모델에는 저장되지 않음 — 서버 판정 그대로
    const now = await freshList(page.request, area);
    expect(attrOf(now, '빙글코드').st).toBe('unreg');
    expect(attrOf(now, '사원번호').st).toBe('unreg');
  });

  test('[BH-standardize-031] 기록 토스트 [실행 취소] — 행이 원래 상태로 · 토스트 ‘N건을 되돌렸습니다’(예외 · 비대상)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    await recordEx(page, '되돌릴 사유');
    await toastOf(page, '예외로 기록했습니다').getByRole('button', { name: '실행 취소' }).click();
    await expect(toastOf(page, '건을 되돌렸습니다')).toContainText('2건을 되돌렸습니다');
    for (const nm of ['빙글코드', '사원번호']) {
      await expect(rowOf(page, nm).locator('.badge').first()).toHaveText('미등록 단어');
      await expect(rowOf(page, nm)).not.toContainText('사유: 되돌릴 사유');
    }
    // 비대상 기록도 같은 방식
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    await page.locator('#na-why').fill('되돌릴 비대상');
    await page.locator('#na-go').click();
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('비대상');
    await toastOf(page, '비대상으로 지정했습니다').getByRole('button', { name: '실행 취소' }).click();
    await expect(page.locator('#toasts .toast', { hasText: '1건을 되돌렸습니다' })).toBeVisible();
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('미등록 단어');
  });

  test('[BH-standardize-053] 기록 · 실행 취소로 다시 그릴 때 — 다른 행의 체크 · 처리 방법 선택 유지, 칩 건수 · 미리보기 다시 계산', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    const dept = rowOf(page, '부서코드');
    await dept.locator('select.sd-proc').selectOption('keep_ex');
    await expect(dept.locator('input[type=checkbox]')).toBeChecked();
    const exChip = page.locator('#chips .chip[data-filter="ex"] .n');
    const exBefore = Number(await exChip.textContent());
    const modBefore = Number(await page.locator('#sd-prev span').first().locator('b').textContent());
    // 미등록 칩으로 거른 뒤(부서코드는 가려짐) 두 행을 예외로 기록
    await page.locator('#chips .chip[data-filter="unreg"]').click();
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    await recordEx(page, '다른 행 유지 시험');
    // 칩 건수 다시 계산(예외 +2)
    await expect(exChip).toHaveText(String(exBefore + 2));
    await clearChip(page);
    // 상태가 바뀌지 않은 다른 행은 그대로
    await expect(dept.locator('input[type=checkbox]')).toBeChecked();
    await expect(dept.locator('select.sd-proc')).toHaveValue('keep_ex');
    // 미리보기 다시 계산 — 기록 2건이 모델 변경에 더해진다
    await expect(page.locator('#sd-prev span').first().locator('b')).toHaveText(String(modBefore + 2));
    // 실행 취소로 다시 그려도 그대로, 칩 건수 원래대로
    await toastOf(page, '예외로 기록했습니다').getByRole('button', { name: '실행 취소' }).click();
    await expect(exChip).toHaveText(String(exBefore));
    await expect(dept.locator('input[type=checkbox]')).toBeChecked();
    await expect(dept.locator('select.sd-proc')).toHaveValue('keep_ex');
  });

  test('[BH-standardize-026] 필터로 가려진 행이 선택돼 있으면 — ‘숨긴 선택 N건 제외’(툴팁) · 가려진 행은 예외 대상에서 빠진다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '부서코드').locator('input[type=checkbox]').check();
    await page.locator('#chips .chip[data-filter="unreg"]').click();
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    const hidden = page.locator('#sd-prev span', { hasText: '숨긴 선택 1건 제외' });
    await expect(hidden).toBeVisible();
    await expect(hidden).toHaveAttribute('title', '필터로 숨긴 행의 선택은 적용하지 않습니다');
    await page.locator('#sd-ex').click();
    const dlg = page.locator('#mo-ex');
    await expect(dlg.getByRole('heading').first()).toHaveText('예외로 유지 (선택 1건)');
    await expect(dlg).toContainText(ent('빙글코드'));
    await expect(dlg).not.toContainText(ent('부서코드'));
    await dlg.locator('#sx-why').fill('가려진 행 제외');
    await dlg.locator('#sx-go').click();
    await clearChip(page);
    await expect(rowOf(page, '부서코드').locator('.badge').first()).toHaveText('조합 가능');
    await expect(rowOf(page, '부서코드')).not.toContainText('사유: 가려진 행 제외');
  });

  test('[BH-standardize-027] [선택 해제] — 가려진 행 포함 모두 해제, 선택이 없으면 흐리게', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    expect(await dimmed(page.locator('#sd-clear')), '선택 없음 — 흐리게').toBe(true);
    await rowOf(page, '부서코드').locator('input[type=checkbox]').check();
    await page.locator('#chips .chip[data-filter="unreg"]').click();
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    expect(await dimmed(page.locator('#sd-clear'))).toBe(false);
    await page.locator('#sd-clear').click();
    await clearChip(page);
    await expect(page.locator('#rows input[type=checkbox]:checked')).toHaveCount(0);
    expect(await dimmed(page.locator('#sd-clear')), '해제 뒤 — 흐리게').toBe(true);
  });

  test('[BH-standardize-033] 비대상으로 지정 창 — 사유가 비면 [비대상 지정] 흐리게 + ‘사유를 입력해야 합니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    const dlg = page.locator('#mo-na');
    await expect(dlg).toBeVisible();
    expect(await dimmed(dlg.locator('#na-go')), '빈 사유 — [비대상 지정] 흐리게').toBe(true);
    await expect(dlg).toContainText('사유를 입력해야 합니다');
    await dlg.locator('#na-why').fill('  ');
    expect(await dimmed(dlg.locator('#na-go')), '공백 사유 — 흐리게').toBe(true);
    await dlg.locator('#na-go').click({ force: true });
    await expect(dlg).toBeVisible();
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('미등록 단어');
  });

  test('[BH-standardize-032] ⋯ ‘비대상으로 지정’ — 선택 없으면 흐리게 · Esc · 바깥 클릭으로 메뉴 닫힘, 창(선택 목록 · 구분 · 사유 · 규칙 신청 체크)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await page.locator('#sd-more').click();
    const item = page.getByRole('menuitem', { name: '비대상으로 지정' });
    await expect(item).toBeVisible();
    expect(await dimmed(item), '선택 없음 — 메뉴 항목 흐리게').toBe(true);
    await page.keyboard.press('Escape');
    await expect(item).toHaveCount(0);
    await page.locator('#sd-more').click();
    await expect(item).toBeVisible();
    await page.locator('h1').click();
    await expect(item).toHaveCount(0);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    expect(await dimmed(item)).toBe(false);
    await item.click();
    const dlg = page.locator('#mo-na');
    await expect(dlg.getByRole('heading').first()).toHaveText('비대상으로 지정 (선택 1건)');
    await expect(dlg).toContainText(ent('빙글코드'));
    await expect(dlg.locator('#na-kind option')).toHaveText(['연계·이관용 임시 컬럼', '외부 시스템 소유 컬럼', '기타']);
    await expect(dlg.locator('#na-why')).toBeVisible();
    await expect(dlg).toContainText('같은 이름 패턴을 표준 제외 규칙에 추가 신청');
    await expect(dlg.getByRole('checkbox')).toHaveCount(1);
  });

  test('[BH-standardize-034] [비대상 지정] — 창 닫힘 · 행 ‘비대상’ · 사유 ‘<구분> · <사유>’ · 토스트 + [실행 취소] · 창 입력 비움', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    const dlg = page.locator('#mo-na');
    await dlg.locator('#na-kind').selectOption('외부 시스템 소유 컬럼');
    await dlg.locator('#na-why').fill('외부 소유');
    await dlg.locator('#na-go').click();
    await expect(dlg).toHaveCount(0);
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('비대상');
    await expect(rowOf(page, '빙글코드')).toContainText('사유: 외부 시스템 소유 컬럼 · 외부 소유');
    const t = toastOf(page, '비대상으로 지정했습니다');
    await expect(t).toContainText('1건을 비대상으로 지정했습니다. 아래 줄의 [적용]을 누르면 사유와 함께 모델에 반영됩니다');
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
    // 창 입력은 비워진다 — 다시 열면 빈 칸
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    await expect(dlg.locator('#na-why')).toHaveValue('');
    await expect(dlg.locator('#na-kind')).toHaveValue('연계·이관용 임시 컬럼');
  });

  test('[BH-standardize-036] 창(예외 · 비대상 · 적용) [취소] · Esc — 닫히고 초점은 연 버튼, 열린 동안 Tab은 창 안에서만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    // 비대상 창 — Tab 가두기 · Esc
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    const na = page.locator('#mo-na');
    await expect(na).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#mo-na')), `Tab ${i + 1}번째 — 초점이 창 안`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(na).toHaveCount(0);
    await expect(page.locator('#sd-more')).toBeFocused();
    // 예외 창 — [취소]
    await page.locator('#sd-ex').click();
    const ex = page.locator('#mo-ex');
    await expect(ex).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('#mo-ex')), `Shift+Tab ${i + 1}번째 — 초점이 창 안`).toBe(true);
    }
    await ex.getByRole('button', { name: '취소' }).click();
    await expect(ex).toHaveCount(0);
    await expect(page.locator('#sd-ex')).toBeFocused();
    // 적용 창 — [취소] · Esc
    await page.locator('#sd-apply').click();
    const ap = page.locator('#mo-apply');
    await expect(ap).toBeVisible();
    await ap.getByRole('button', { name: '취소' }).click();
    await expect(ap).toHaveCount(0);
    await expect(page.locator('#sd-apply')).toBeFocused();
    await page.locator('#sd-apply').click();
    await expect(ap).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(ap).toHaveCount(0);
    await expect(page.locator('#sd-apply')).toBeFocused();
  });

  test('[BH-standardize-040] 적용 창 — 용어 신청 행이 있으면 ‘용어 신청 사유 *’, 비면 [적용] 흐리게 + 문구, 용어 신청 행이 없으면 칸 숨김', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    const sel = rowOf(page, '부서코드').locator('select.sd-proc');
    await sel.selectOption('request_term');
    await page.locator('#sd-apply').click();
    const dlg = page.locator('#mo-apply');
    await expect(dlg.locator('label[for="ap-why"]')).toContainText('용어 신청 사유 *');
    expect(await dimmed(dlg.locator('#ap-go')), '용어 신청 사유 빔 — [적용] 흐리게').toBe(true);
    await expect(dlg).toContainText('용어 신청 사유·예외 사유를 입력해야 합니다');
    await dlg.locator('#ap-why').fill('부서 기준 용어 필요');
    expect(await dimmed(dlg.locator('#ap-go'))).toBe(false);
    await expect(dlg).not.toContainText('용어 신청 사유·예외 사유를 입력해야 합니다');
    await page.keyboard.press('Escape');
    // 용어 신청 행이 없으면 칸 숨김
    await sel.selectOption('keep_ex');
    await page.locator('#sd-apply').click();
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#ap-why')).toHaveCount(0);
  });

  test('[BH-standardize-041] 적용 창 — ‘예외로 유지’ 행이 있으면 ‘‘예외로 유지’ 행의 사유 *’(대상 목록), 비면 [적용] 흐리게 + 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('select.sd-proc').selectOption('keep_ex');
    await page.locator('#sd-apply').click();
    const dlg = page.locator('#mo-apply');
    const lab = dlg.locator('label[for="ap-exwhy"]');
    await expect(lab).toContainText('‘예외로 유지’ 행의 사유 *');
    await expect(lab).toContainText(ent('빙글코드'));
    expect(await dimmed(dlg.locator('#ap-go')), '예외 사유 빔 — [적용] 흐리게').toBe(true);
    await expect(dlg).toContainText('용어 신청 사유·예외 사유를 입력해야 합니다');
    await dlg.locator('#ap-exwhy').fill('연계 유지');
    expect(await dimmed(dlg.locator('#ap-go'))).toBe(false);
  });

  test('[BH-standardize-004] [다시 분석] — 잠깐 진행 중 표시 후 다시 판정, 기록만 한 예외 · 비대상은 사라진다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await recordEx(page, '잠시 기록');
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('예외');
    await rowOf(page, '사원번호').locator('input[type=checkbox]').check();
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    await page.locator('#na-why').fill('잠시 비대상');
    await page.locator('#na-go').click();
    await expect(rowOf(page, '사원번호').locator('.badge').first()).toHaveText('비대상');
    // 진행 중 표시 = aria-busy="true" 또는 loading 클래스(목업 app.js 2628 ~ 2629 — standardize.html 33줄 data-busy="800"은 시간 설정이라 표시로 치지 않음)
    const re = page.locator('#reanalyze');
    const busyNow = () => re.evaluate((b) => b.getAttribute('aria-busy') === 'true' || b.classList.contains('loading'));
    expect(await busyNow(), '클릭 전 — 진행 표시 없음').toBe(false);
    await re.evaluate((b) => {
      const w = window as unknown as { __busy: boolean };
      w.__busy = false;
      new MutationObserver(() => {
        if (b.getAttribute('aria-busy') === 'true' || b.classList.contains('loading')) w.__busy = true;
      }).observe(b, { attributes: true, attributeFilter: ['aria-busy', 'class'] });
    });
    const refetch = page.waitForResponse((r) => new URL(r.url()).pathname === stdPath(area) && r.request().method() === 'GET');
    await re.click();
    await refetch;
    await expect.poll(() => page.evaluate(() => (window as unknown as { __busy: boolean }).__busy), { message: '[다시 분석] 진행 중 표시가 나타남' }).toBe(true);
    await expect.poll(busyNow, { message: '[다시 분석] 진행 표시 해제', timeout: 10_000 }).toBe(false);
    await expect(rowOf(page, '빙글코드').locator('.badge').first()).toHaveText('미등록 단어');
    await expect(rowOf(page, '빙글코드')).not.toContainText('사유: 잠시 기록');
    await expect(rowOf(page, '사원번호').locator('.badge').first()).toHaveText('미등록 단어');
  });

  test('[BH-standardize-051] ‘모델에서 보기’ · ‘모델로’ — model?area=(&focus=<엔터티>)로 이동, 검토 모드(&audit=1&as=) 유지', async ({ page, accountAuth }) => {
    const e = attrOf(list, '사원번호').entityId;
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}&e=${e}`);
    const back = page.locator('#ctx-back');
    await expect(back).toHaveText('모델에서 보기');
    await expect(back).toHaveAttribute('href', `/model?area=${area}&focus=${e}`);
    await back.click();
    await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area && u.searchParams.get('focus') === e);
    // tview — 조회 전용 띠의 [모델로]
    await open(page, accountAuth, 'tview', `/standardize?area=${area}`);
    await expect(page.locator('#ro-band').getByRole('link', { name: '모델로' })).toHaveAttribute('href', `/model?area=${area}`);
    // 검토 모드는 유지
    await page.goto(`/standardize?area=${area}&e=${e}&audit=1&as=tmod`);
    await expect(page.locator('#ctx-back')).toHaveAttribute('href', /[?&]audit=1(&|$)/);
    await expect(page.locator('#ctx-back')).toHaveAttribute('href', /[?&]as=tmod(&|$)/);
  });

  test('[BH-standardize-052] 모델 트리에서 엔터티 선택 — 그 엔터티 행 강조 · 첫 행으로 스크롤, 필터에 모두 가려지면 안내 토스트', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    const empName = attrOf(list, '사원번호').entityName;
    const emp = list.items.filter((r) => r.entityName === empName);
    const tree = page.getByRole('treeitem', { name: new RegExp(empName) }).first();
    await tree.click();
    for (const r of emp) await expect(page.locator(`#rows tr[data-id="${r.itemId}"]`)).toHaveClass(/\bthl\b/);
    await expect(page.locator(`#rows tr[data-id="${emp[0]!.itemId}"]`)).toBeInViewport();
    await page.locator('#chips .chip[data-filter="na"]').click();
    await tree.click();
    await expect(toastOf(page, '지금 필터에 가려져 있습니다')).toContainText(`이 엔터티의 행 ${emp.length}개가 지금 필터에 가려져 있습니다 — [전체]를 누르세요`);
  });
});

// ───────────────────────── ①-2 실제 적용 — 처리 방법 선택 · 숨긴 선택 제외(시험마다 자기 영역 — 적용이 모델을 바꾼다) ─────────────────────────
test.describe('적용 반영', () => {
  const rows = (p: string): DefRow[] => [
    col(`${p}_CUST_M`, `${p}고객`, 'CUST_NAME', '고객명', 'VARCHAR2', { length: '100', pk_yn: 'Y', required: 'Y' }),
    col(`${p}_CUST_M`, `${p}고객`, 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10' }),
    col(`${p}_CUST_M`, `${p}고객`, 'BG_CD', '빙글코드', 'VARCHAR2', { length: '10' }),
  ];
  /** 이 페이지에서 결재 문서 만들기(POST /approvals)가 몇 번 나갔는지 */
  const countApprovals = (page: Page) => {
    const box = { n: 0 };
    page.on('request', (r) => {
      if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/approvals') box.n++;
    });
    return box;
  };

  test('[BH-standardize-015] 처리 방법이 둘 이상인 행 — 선택 상자, 고른 값이 일괄 줄 미리보기 · 적용 결과에 반영(신청 → 예외로 바꿔 적용하면 예외로 저장 · 결재 문서 없음)', async ({ page, accountAuth }) => {
    test.setTimeout(240_000);
    const area = await importArea('G14처리', rows('G14P1'));
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    const posts = countApprovals(page);
    const sel = rowOf(page, '부서코드').getByRole('combobox', { name: /처리 방법/ });
    await expect(sel).toBeVisible();
    await sel.selectOption('request_term');
    await expect(page.locator('#sd-prev')).toContainText('1결재 신청 (용어 1)');
    await sel.selectOption('keep_ex');
    await expect(page.locator('#sd-prev')).toContainText('0결재 신청');
    await page.locator('#sd-apply').click();
    const dlg = page.locator('#mo-apply');
    await expect(dlg.locator('#ap-sum')).toContainText('결재 신청 0건');
    await expect(dlg.locator('#ap-why')).toHaveCount(0);
    await dlg.locator('#ap-exwhy').fill('처리 방법 바꿔 예외');
    await dlg.locator('#ap-go').click();
    await expect(page).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
    // 최종 선택(예외로 유지)대로 저장 — 결재 문서는 만들지 않음
    const l = await freshList(page.request, area, (x) => attrOf(x, '부서코드').st !== 'comb');
    expect(attrOf(l, '부서코드').st, '부서코드 = 예외').toBe('ex');
    expect(posts.n, '용어 신청 문서 없음').toBe(0);
  });

  test('[BH-standardize-026] 가려진 선택은 비대상 지정 · 적용 대상에서도 빠진다 — ‘숨긴 선택 N건 제외’, 저장되는 것은 보이는 행뿐', async ({ page, accountAuth }) => {
    test.setTimeout(240_000);
    const area = await importArea('G14숨김', rows('G14P2'));
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    const posts = countApprovals(page);
    // 부서코드(조합 가능) 선택 → 미등록 칩으로 가림 → 빙글코드 선택
    await rowOf(page, '부서코드').locator('input[type=checkbox]').check();
    await page.locator('#chips .chip[data-filter="unreg"]').click();
    await rowOf(page, '빙글코드').locator('input[type=checkbox]').check();
    await expect(page.locator('#sd-prev span', { hasText: '숨긴 선택 1건 제외' })).toBeVisible();
    // 비대상 지정 — 보이는 빙글코드만
    await page.locator('#sd-more').click();
    await page.getByRole('menuitem', { name: '비대상으로 지정' }).click();
    const na = page.locator('#mo-na');
    await expect(na.getByRole('heading').first()).toHaveText('비대상으로 지정 (선택 1건)');
    await expect(na).not.toContainText('.부서코드');
    await na.locator('#na-why').fill('외부 소유 컬럼');
    await na.locator('#na-go').click();
    // 기록된 행은 ‘비대상’이 되어 미등록 칩에서 빠진다 — 토스트로 1건만 기록됐는지 확인
    await expect(page.locator('#toasts .toast', { hasText: '1건을 비대상으로 지정했습니다' })).toBeVisible();
    // 적용 — 부서코드는 여전히 선택돼 있지만 가려져 있다
    await page.locator('#sd-apply').click();
    const dlg = page.locator('#mo-apply');
    await expect(dlg).toBeVisible();
    await expect(dlg.locator('#ap-why'), '가려진 부서코드(용어 신청)는 적용 대상 아님').toHaveCount(0);
    await expect(dlg).not.toContainText('부서코드');
    await dlg.locator('#ap-go').click();
    await expect(page).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
    const l = await freshList(page.request, area, (x) => attrOf(x, '빙글코드').st !== 'unreg');
    expect(attrOf(l, '빙글코드').st, '보이는 행 = 비대상 저장').toBe('na');
    expect(attrOf(l, '부서코드').st, '가려진 행 = 그대로').toBe('comb');
    expect(posts.n, '가려진 행의 용어 신청 없음').toBe(0);
  });
});

// ───────────────────────── ② 용어 신청 겹침(다른 사용자 · 같은 용어 — 경합) ─────────────────────────
test.describe('용어 신청 겹침', () => {
  let areaA = '';
  let areaB = '';
  test.beforeAll('엑셀로 영역 둘(같은 이름 부서고객금액 — 사전 단어로만 이뤄진 사전에 없는 용어)', async () => {
    test.setTimeout(240_000);
    areaA = await importArea('G14겹침가', [col('G14O_A_M', '겹침가', 'DEPT_CUST_AMT', '부서고객금액', 'NUMBER', { length: '15', pk_yn: 'Y', required: 'Y' })]);
    areaB = await importArea('G14겹침나', [col('G14O_B_M', '겹침나', 'DEPT_CUST_AMT', '부서고객금액', 'NUMBER', { length: '15', pk_yn: 'Y', required: 'Y' })]);
  });

  test('[BH-standardize-044] 같은 용어가 그사이 진행 중인 신청에 들어가면 — 창 닫힘 · 토스트 ‘이미 진행 중인 신청과 겹칩니다 — <용어>. 그 행은 선택에서 빼고 다시 적용하세요’, 모델 변경 없음', async ({ page, browser, accountAuth }) => {
    test.setTimeout(180_000);
    // tmodin(다른 사용자)이 영역 B 적용 창을 먼저 열어 둔다
    const b = await pageAs(browser, 'tmodin');
    const pb = b.page;
    await pb.goto(`/standardize?area=${areaB}`);
    await ready(pb);
    await rowOf(pb, '부서고객금액').locator('select.sd-proc').selectOption('request_term');
    await pb.locator('#sd-apply').click();
    await expect(pb.locator('#mo-apply')).toBeVisible();
    await pb.locator('#ap-why').fill('겹침 시험');
    // tmod — 영역 A에서 같은 용어 신청을 적용(신청 문서 생김)
    await open(page, accountAuth, 'tmod', `/standardize?area=${areaA}`);
    await ready(page);
    const made = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 60_000 });
    await rowOf(page, '부서고객금액').locator('select.sd-proc').selectOption('request_term');
    await page.locator('#sd-apply').click();
    await page.locator('#mo-apply #ap-why').fill('먼저 신청');
    await page.locator('#mo-apply #ap-go').click();
    expect((await made).status(), '영역 A 용어 신청 문서').toBe(201);
    await expect(page).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
    // 영역 B [적용] — 겹침
    // 두 번째 적용 전후 비교 — tmodin의 결재 문서 목록 · 영역 B 작업본(수정 번호 · 판정)
    const docs = async () => ((await (await b.ctx.request.get('/api/v1/approvals?box=mine&limit=100')).json()) as { items: Array<{ id: string }> }).items.map((d) => d.id).sort();
    const revB = async () => ((await (await b.ctx.request.get(`/api/v1/areas/${areaB}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items.find((v) => v.ver === VER)!.rev;
    const before = await freshList(b.ctx.request, areaB);
    const docs0 = await docs();
    const rev0 = await revB();
    const sent = pb.waitForResponse((r) => r.request().method() === 'POST' && ['/api/v1/approvals', stdPath(areaB, '/apply')].includes(new URL(r.url()).pathname), { timeout: 30_000 }).catch(() => null);
    await pb.locator('#mo-apply #ap-go').click();
    await sent;
    await pb.waitForTimeout(3000);
    // 문서 · 모델 변경 없음 — 토스트 단언보다 먼저(토스트가 없어도 저장 여부는 판정)
    expect(await docs(), '결재 문서 목록 그대로').toEqual(docs0);
    expect(await revB(), '작업본 수정 번호 그대로').toBe(rev0);
    const after = await freshList(b.ctx.request, areaB);
    expect(attrOf(after, '부서고객금액').phys, '물리명 그대로').toBe(attrOf(before, '부서고객금액').phys);
    await expect.poll(() => toastsText(pb), { timeout: 30_000, message: '겹침 토스트' }).toContain('이미 진행 중인 신청과 겹칩니다 — 부서고객금액. 그 행은 선택에서 빼고 다시 적용하세요');
    await expect(pb.locator('#mo-apply')).toHaveCount(0);
    await b.ctx.close();
  });
});

// ───────────────────────── ③ 용어 신청 — 결재 대기 링크 · 반려 뒤 다시 적용 · 사용자 바뀜 ─────────────────────────
test.describe('용어 신청 문서', () => {
  let area = '';
  let docId = '';
  const WHY = '부서 기준 용어가 필요합니다';
  test.beforeAll('엑셀로 영역 · 화면으로 용어 신청 적용(문서 생김)', async ({ browser }) => {
    test.setTimeout(300_000);
    area = await importArea('G14신청', [
      col('G14R_A_M', '신청가', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
      col('G14R_A_M', '신청가', 'BG_CD', '빙글코드', 'VARCHAR2', { length: '10' }),
    ]);
    const m = await pageAs(browser, 'tmod');
    const made = m.page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 90_000 });
    await uiApply(m.page, area, [['부서코드', 'request_term']], WHY);
    const mr = await made;
    expect(mr.status(), `용어 신청 문서 — ${await mr.text()}`).toBe(201);
    docId = ((await mr.json()) as { id: string }).id;
    await freshList(m.ctx.request, area, (l) => attrOf(l, '부서코드').st === 'req');
    await m.ctx.close();
  });

  test('[BH-standardize-015] 결재 대기 행 — 처리 칸 ‘· <문서 번호>’ 링크(approvals?doc=)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    const r = rowOf(page, '부서코드');
    await expect(r.locator('.badge').first()).toHaveText('신청 중', { timeout: 30_000 });
    const link = r.getByRole('link', { name: docId });
    await expect(link).toHaveAttribute('href', new RegExp(`/approvals\\?doc=${docId}$`));
    await expect(r).toContainText(`· ${docId}`);
  });

  test('[BH-standardize-045] 다른 탭에서 로그인 사용자가 바뀐 뒤 [적용] — 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>)…’ + [새로고침], 적용 안 함', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, '빙글코드').locator('select.sd-proc').selectOption('keep_ex');
    await page.locator('#sd-apply').click();
    await expect(page.locator('#mo-apply')).toBeVisible();
    await page.locator('#mo-apply #ap-exwhy').fill('사용자 바뀜 시험');
    // 같은 브라우저(쿠키 공유)에서 다른 사용자로 로그인 — 다른 탭과 같다
    const lg = await page.request.post('/api/v1/auth/login', { headers: { origin: BASE }, data: { id: 'tmodin', password: ENV.TEST_PASSWORD } });
    expect(lg.status()).toBe(200);
    await page.locator('#mo-apply #ap-go').click();
    await expect.poll(() => toastsText(page), { timeout: 30_000, message: '사용자 바뀜 토스트' }).toContain(`다른 탭에서 사용자가 바뀌었습니다(지금 ${nameOf('tmodin')}) — 새로고침한 뒤 다시 처리하세요`);
    const t = toastOf(page, '다른 탭에서 사용자가 바뀌었습니다');
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    const l = await freshList(page.request, area);
    expect(attrOf(l, '빙글코드').st, '적용하지 않음 — 미등록 그대로').toBe('unreg');
  });

  test('[BH-standardize-049] ?redo=<반려된 용어 신청 문서> — 경고 배너(단계 · 의견 · 그때 신청한 용어) · 적용 창 용어 신청 사유에 예전 사유', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    const da = await apiAs('tda');
    const d = await docOf(da, docId);
    const rj = await da.post(`/api/v1/approvals/${docId}/reject`, { headers: { 'If-Match': String(d.rev) }, data: { why: '도메인을 다시 보세요' } });
    expect(rj.status(), `반려 — ${await rj.text()}`).toBe(200);
    await da.dispose();
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}&redo=${docId}`);
    const band = page.locator('#redo-band');
    await expect(band).toContainText(`${docId} 보완해서 다시 적용`);
    await expect(band).toContainText('반려 · 의견: 도메인을 다시 보세요');
    await expect(band).toContainText('그때 신청한 용어: 부서코드');
    await expect(band).toContainText('다시 적용하면 새 신청번호가 만들어집니다.');
    const r = rowOf(page, '부서코드');
    await expect(r.locator('input[type=checkbox]')).toBeEnabled({ timeout: 30_000 });
    await r.locator('select.sd-proc').selectOption('request_term');
    await page.locator('#sd-apply').click();
    await expect(page.locator('#mo-apply #ap-why')).toHaveValue(WHY);
  });
});

// ───────────────────────── ④ 확정 결재 — 적용 순간 잠김 ─────────────────────────
test.describe('적용 순간 잠김', () => {
  let area = '';
  /** 사전 단어(고객 + 성명)로만 된 이름 — 가져올 때는 사전에 용어가 없어 조합 가능(comb), 가져온 뒤 용어를 만들면 ‘사전에 있음’(okapply) */
  const HAVE = { name: '고객성명', abbr: 'CUST_FLNM', parts: ['고객', '성명'] };
  test.beforeAll('엑셀로 영역(사전 용어 · 조합 이름 · 설명 있음) · 가져온 뒤 조합 이름의 용어 만들기', async () => {
    test.setTimeout(240_000);
    area = await importArea('G14잠김', [
      dcol('G14K_CUST_M', '잠김고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
      dcol('G14K_CUST_M', '잠김고객', 'CUST_NAME', HAVE.name, 'VARCHAR2', { length: '100' }),
    ]);
    // 가져온 속성의 표준 상태는 그때 사전 기준(목업 import-excel stdOf — D-180): 고객번호 = 용어 이름 → 이미 표준(ok), 고객성명 = 조합 가능.
    // ‘사전에 있음’ 행이 있어야 적용 창을 연다 — 가져온 뒤 용어를 만든다(판정은 지금 사전 기준 → T-HAVE)
    const mod = await apiAs('tmod');
    try {
      expect(attrOf(await freshList(mod, area), '고객번호').st, '가져온 고객번호 = 이미 표준(이름이 사전 용어)').toBe('ok');
      const dom = (await search(BASE, '', '&kind=domain&src=common'))[0]?.name;
      expect(dom, '공통 도메인').toBeTruthy();
      await requestDict(BASE, 'G14 잠김 용어', [{ key: 't', kind: 'term', op: 'add', name: HAVE.name, abbr: HAVE.abbr, dom, parts: HAVE.parts }]);
      await freshList(mod, area, (x) => attrOf(x, HAVE.name).st === 'okapply');
    } finally {
      await mod.dispose();
    }
  });

  test('[BH-standardize-043] 적용 창을 연 뒤 버전이 확정 결재로 잠기면 — 창 닫힘 · 토스트 ‘지금은 적용할 수 없습니다 — <문서> <단계>. 선택은 그대로 두었습니다’ + [새로고침], 저장 없음', async ({ page, browser, accountAuth }) => {
    test.setTimeout(180_000);
    // 두 사람이 적용 창을 열어 둔다 — tmod(결재선 · 신청자 밖)와 tmodin(곧 확정 신청할 신청자)
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await ready(page);
    await rowOf(page, HAVE.name).locator('input[type=checkbox]').check();
    await page.locator('#sd-apply').click();
    await expect(page.locator('#mo-apply')).toBeVisible();
    const s = await pageAs(browser, 'tmodin');
    await s.page.goto(`/standardize?area=${area}`);
    await ready(s.page);
    await rowOf(s.page, HAVE.name).locator('input[type=checkbox]').check();
    await s.page.locator('#sd-apply').click();
    await expect(s.page.locator('#mo-apply')).toBeVisible();
    // 그사이 tmodin(다른 탭)이 표준을 적용하고(모델 검증을 지나게 — 고객번호는 이미 표준) 확정 신청 → 버전 잠김
    const o = await s.ctx.newPage();
    await uiApply(o, area, [[HAVE.name, 'apply_term']]);
    await freshList(s.ctx.request, area, (x) => attrOf(x, HAVE.name).st === 'ok' && attrOf(x, '고객번호').st === 'ok');
    const docId = await submitVersion(s.ctx.request, area);
    await o.close();
    const revOf = async () => ((await (await page.request.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; rev: number }> }).items.find((v) => v.ver === VER)!.rev;
    const rev = await revOf();
    // ① 결재선 · 신청자 밖(tmod) — 결재 중인 문서 번호는 볼 수 없다(설계 §13.2 문서 열람) → 번호 없이 ‘결재 중입니다’
    await page.locator('#mo-apply #ap-go').click();
    await expect.poll(() => toastsText(page), { timeout: 30_000, message: '잠김 토스트(tmod)' }).toContain('지금은 적용할 수 없습니다 — 결재 중입니다');
    const t = toastOf(page, '지금은 적용할 수 없습니다');
    await expect(t).toContainText('선택은 그대로 두었습니다');
    await expect(t).not.toContainText(docId);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    await expect(page.locator('#mo-apply')).toHaveCount(0);
    // ② 신청자(tmodin)는 문서를 볼 수 있다 — 목업 437 ‘지금은 적용할 수 없습니다 — <문서> <단계>’
    await s.page.locator('#mo-apply #ap-go').click();
    await expect.poll(() => toastsText(s.page), { timeout: 30_000, message: '잠김 토스트(신청자)' }).toContain(`지금은 적용할 수 없습니다 — ${docId}`);
    const t2 = toastOf(s.page, '지금은 적용할 수 없습니다');
    await expect(t2).toContainText('선택은 그대로 두었습니다');
    await expect(t2.getByRole('button', { name: '새로고침' })).toBeVisible();
    await expect(s.page.locator('#mo-apply')).toHaveCount(0);
    await s.ctx.close();
    // 아무것도 저장되지 않음 — 버전 수정 번호 그대로
    expect(await revOf(), '수정 번호 그대로').toBe(rev);
  });
});

// ───────────────────────── ⑤ 확정 결재 중 — 조회 전용 · 열람 제한 ─────────────────────────
test.describe('확정 결재 중', () => {
  let area = '';
  let docId = '';
  test.beforeAll('엑셀로 영역(가져올 때 이미 표준) · 확정 신청(API)', async ({ browser }) => {
    test.setTimeout(300_000);
    area = await importArea('G14결재중', [dcol('G14W_CUST_M', '결재고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' })]);
    const m = await pageAs(browser, 'tmod');
    // 가져온 속성의 표준 상태는 이름 기준(목업 import-excel stdOf — D-180): 고객번호 = 사전 용어 이름 → 이미 표준. 표준 맞추기 없이 확정 신청(모델 검증을 지난다)
    expect(attrOf(await freshList(m.ctx.request, area), '고객번호').st, '가져온 고객번호 = 이미 표준').toBe('ok');
    docId = await submitVersion(m.ctx.request, area);
    await m.ctx.close();
  });

  test('[BH-standardize-048] 작업 버전이 확정 결재 중 — 배너 ‘조회 전용 — <문서> 확정 결재 중이라 고칠 수 없습니다.’ + [모델로], 편집 요소 숨김', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    const band = page.locator('#ro-band');
    await expect(band).toContainText(`조회 전용 — ${docId} 확정 결재 중이라 고칠 수 없습니다.`);
    await expect(band.getByRole('link', { name: '모델로' })).toHaveAttribute('href', `/model?area=${area}`);
    await expect(page.locator('#sd-bar')).toHaveCount(0);
    await expect(page.locator('#rows input[type=checkbox]')).toHaveCount(0);
    await expect(page.locator('select.sd-proc')).toHaveCount(0);
  });

  test('[BH-standardize-062] 결재 중인 버전을 결재선 · 신청자 밖 사용자(tview)가 열면 — 행 없음 · 열람 제한 띠 + [모델로] · 빈 줄 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', `/standardize?area=${area}`);
    await expect(page.locator('body')).toContainText('v1은 결재 중이라 신청자와 결재 담당자만 볼 수 있습니다. 표준 맞추기는 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.', { timeout: 30_000 });
    await expect(page.getByRole('link', { name: '모델로' }).first()).toHaveAttribute('href', `/model?area=${area}`);
    await expect(page.locator('#rows')).toContainText('결재 중인 버전이라 열람이 제한됩니다.');
    await expect(page.locator('#rows tr[data-id]')).toHaveCount(0);
  });
});

// ───────────────────────── ⑥ 판정 — 검수 기준 위반 · 테이블명 미정 · 삭제된 용어 ─────────────────────────
test.describe('판정 갈래', () => {
  let area = '';
  test.beforeAll('엑셀로 영역(사전 용어만 — 가져올 때 이미 표준)', async () => {
    test.setTimeout(300_000);
    area = await importArea('G14판정', [
      col('G14J_ORD_M', '판정주문', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100', pk_yn: 'Y', required: 'Y' }),
      col('G14J_ORD_M', '판정주문', 'ORDR_AMT', '주문금액', 'NUMBER', { length: '15' }),
    ]);
    // 가져온 속성의 표준 상태는 이름 · 물리명이 모두 사전 용어와 같아야 ok(D-182 · F-1763 — 이름만 같으면 comb → T-HAVE okapply):
    // 사전 용어 고객명 CUST_NM · 주문금액 ORDR_AMT 그대로 → 이미 표준(ok). 표준 맞추기로 입힐 것이 없다
    const mod = await apiAs('tmod');
    try {
      const l = await freshList(mod, area);
      expect([attrOf(l, '고객명').st, attrOf(l, '주문금액').st], '가져온 고객명 · 주문금액 = 이미 표준').toEqual(['ok', 'ok']);
    } finally {
      await mod.dispose();
    }
  });

  test('[BH-standardize-009] 표준 속성이 검수 기준(차단)에 걸리면 — ‘검수 기준 위반’ · ‘P-RULE <위반 문구>’ · 처리 ‘예외로 유지 · 모델에서 이름 고치기’(model?area=) · 할 일로 셈', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    const r = attrOf(await freshList(page.request, area), '고객명');
    // 다른 연결(collab)에서 표준 속성의 물리명을 차단 규칙(구분자 연속)에 걸리게 바꾼다
    await collabEdit(page, area, (w) => attrsOf(w, r.entityId)!.get(r.itemId)!.set('phys', 'CUST__NM'));
    await freshList(page.request, area, (x) => attrOf(x, '고객명').st === 'rule');
    await page.reload();
    const row = rowOf(page, '고객명');
    await expect(row.locator('.badge').first()).toHaveText('검수 기준 위반');
    await expect(row.locator('td.dx')).toContainText(/P-RULE \S/);
    await expect(row).toContainText('예외로 유지');
    const fix = row.getByRole('link', { name: '모델에서 이름 고치기' });
    await expect(fix).toHaveAttribute('href', new RegExp(`^/model\\?area=${area}`));
    await page.locator('#chips .chip[data-filter="todo"]').click();
    await expect(row).toBeVisible();
    // 할 일 = 위반 속성 1 + 테이블명은 있지만 엔터티 용어에 연결되지 않은 엔터티(판정주문) 1 — 설계 MD-54 · D-074(목업 updateComp 대신 설계를 따름)
    await expect(page.locator('#chips .chip[data-filter="todo"] .n')).toHaveText('2');
    await fix.click();
    await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area);
  });

  test('[BH-standardize-061] 검수 기준 위반만 남았을 때 — ‘검수 기준 위반 N건 — 이름을 고치거나 예외로’ + [행 보기](칩 켜고 첫 행 체크 칸 초점) · 남는 미준수에 셈', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    // F-751 · D-083 준비: ‘위반만 남음’이 되려면 엔터티도 준수여야 한다(MD-54 · D-074 — 엔터티 용어 미지정은 할 일).
    // 엔터티 용어 ‘고객기본’(CUST_M)을 사전 신청 · 승인으로 만들고, 이 영역 엔터티를 그 이름 · 테이블명으로 맞춘다(009는 앞에서 미연결 엔터티를 센다)
    // 엔터티 행: 테이블명이 엔터티 용어 물리명과 같으면 판정 칸이 비어 목록에 나오지 않는다(설계 MD-54 · 투영 rows entityReasonOf)
    const entRow = (l: List) => l.items.find((x) => x.kind === 'entity' && !!x.st && x.st !== 'ok');
    const e0 = entRow(await freshList(page.request, area));
    if (e0) {
      await makeEntityTerm(page, '고객기본', 'CUST_M');
      await collabEdit(page, area, (w) => {
        const e = entitiesMap(w).get(e0.entityId)!;
        e.set('name', '고객기본');
        e.set('phys', 'CUST_M');
      });
      await freshList(page.request, area, (x) => !entRow(x));
      await page.goto(`/standardize?area=${area}`);
    }
    const l0 = await freshList(page.request, area);
    if (attrOf(l0, '고객명').st !== 'rule') {
      const r = attrOf(l0, '고객명');
      await collabEdit(page, area, (w) => attrsOf(w, r.entityId)!.get(r.itemId)!.set('phys', 'CUST__NM'));
      await freshList(page.request, area, (x) => attrOf(x, '고객명').st === 'rule');
      await page.reload();
    }
    await ready(page);
    const left = page.locator('#ruleleft');
    await expect(left).toContainText('검수 기준 위반 1건 — 이름을 고치거나 예외로');
    // 용어 자동분석으로 보내지 않는다
    await expect(left.getByRole('link', { name: /용어 자동분석/ })).toHaveCount(0);
    // 적용 전 요약 ‘남는 미준수’에 위반을 센다
    await expect(page.locator('#sd-prev')).toContainText('1남는 미준수');
    await left.getByRole('button', { name: '행 보기' }).click();
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', 'rule');
    await expect(rowOf(page, '고객명').locator('input[type=checkbox]')).toBeFocused();
  });

  test('[BH-standardize-007] 테이블 물리명이 없는 엔터티 — ‘테이블명’ 행 · 조합 가능 · ‘E-NAME 테이블명 미정 — 엔터티 용어 신청’', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    await collabEdit(page, area, (w) => {
      addEntity(w, { name: 'G14미정', phys: '' });
    });
    await freshList(page.request, area, (x) => x.items.some((i) => i.kind === 'entity' && i.entityName === 'G14미정'));
    await page.reload();
    const row = page.locator('#rows tr[data-id]', { hasText: 'G14미정' }).filter({ hasText: '테이블명' });
    await expect(row).toHaveCount(1);
    await expect(row.locator('td').nth(2)).toContainText('G14미정 · 테이블명');
    await expect(row.locator('.badge').first()).toHaveText('조합 가능');
    await expect(row.locator('td.dx')).toContainText('E-NAME 테이블명 미정 — 엔터티 용어 신청');
  });

});

// ───────────────────────── ⑦ 사전에서 삭제된 용어(T-GONE) ─────────────────────────
// 공통표준 용어는 기관에서 지울 수 없다(서버 VALIDATION_FORMAT ‘공통 표준은 기관에서 바꿀 수 없음’) — 기관 용어를 만들어 표준으로 입힌 뒤 지운다:
// 화면 용어 신청(주문부서코드) → 결재 끝까지 승인 → 화면 ‘승인된 용어 반영’ → 표준 → 삭제 신청 → 승인.
test.describe('삭제된 용어', () => {
  let area = '';
  let phys = '';
  const TERM = '주문부서코드';
  test.beforeAll('기관 용어 만들기 · 표준으로 입히기 · 사전에서 삭제', async ({ browser }) => {
    test.setTimeout(420_000);
    area = await importArea('G14삭제', [col('G14G_ORD_M', '삭제주문', 'ORD_DEPT_CD', TERM, 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' })]);
    const m = await pageAs(browser, 'tmod');
    const made = m.page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/approvals' && r.request().method() === 'POST', { timeout: 90_000 });
    await uiApply(m.page, area, [[TERM, 'request_term']], '주문 부서 용어 신청');
    const mr = await made;
    expect(mr.status(), `용어 신청 — ${await mr.text()}`).toBe(201);
    await approveAll(((await mr.json()) as { id: string }).id);
    // 화면 — 승인된 용어 반영
    await m.page.goto(`/standardize?area=${area}`);
    // 분석 뒤 바뀐 대상이 없으면 창 없이 바로 반영하고 모델 화면으로(F-860 · 목업 standardize.html 471 ~ 490)
    await m.page.locator('#done-apply').click();
    await expect(m.page).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
    const l = await freshList(m.ctx.request, area, (x) => attrOf(x, TERM).st === 'ok');
    phys = attrOf(l, TERM).phys;
    // 사전에서 삭제 — 삭제 신청 → 승인
    const s = (await (await m.ctx.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(TERM)}&kind=term&limit=20`)).json()) as { items: Array<{ id: string; ver: number; name: string; abbr?: string }> };
    const term = s.items.find((x) => x.name === TERM);
    expect(term, `사전 용어 ${TERM} — ${JSON.stringify(s).slice(0, 300)}`).toBeTruthy();
    const del = await m.ctx.request.post('/api/v1/approvals', {
      headers: { origin: BASE, 'Idempotency-Key': randomUUID() },
      data: { type: 'dict', basket: `G6B14-${randomUUID()}`, title: 'G6B14 용어 삭제', why: '시험 — 표준 연결 끊김', items: [{ key: 'd1', kind: 'term', op: 'delete', name: TERM, abbr: term!.abbr ?? phys, itemId: term!.id, itemVer: term!.ver }] },
    });
    expect(del.status(), `삭제 신청 — ${await del.text()}`).toBe(201);
    await approveAll(((await del.json()) as { id: string }).id);
    await m.ctx.close();
  });

  test('[BH-standardize-068] 표준 속성이 쓰는 용어가 사전에서 삭제되면 — ‘조합 가능’ · ‘T-GONE 표준 연결 끊김 — 사전에서 삭제된 용어 ‘{이름}’(재검토)…’ · 미준수, 작업본 그대로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area}`);
    const l = await freshList(page.request, area, (x) => attrOf(x, TERM).code === 'T-GONE');
    const row = rowOf(page, TERM);
    await expect(row.locator('.badge').first()).toHaveText('조합 가능', { timeout: 30_000 });
    await expect(row.locator('td.dx')).toContainText(`T-GONE 표준 연결 끊김 — 사전에서 삭제된 용어 ‘${TERM}’(재검토) · 다른 용어로 다시 연결하거나 예외로`);
    // 미준수로 셈
    await page.locator('#chips .chip[data-filter="todo"]').click();
    await expect(row).toBeVisible();
    // 저장된 작업본은 바뀌지 않음(읽을 때 판정) — 표준 적용 때 물리명 그대로
    expect(attrOf(l, TERM).phys).toBe(phys);
  });
});
