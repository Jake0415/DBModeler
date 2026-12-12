// T-P3-G6F5 — 산출물(SC-38) 실제 화면 E2E 채우기: 테스트 없음이던 행(머리 · 카드 · 기준 버전 · 범위 · 미리보기 · 안내 · 만들기 · 최근 · 트리 · 열람 제한 · 담당 밖).
// 기대 근거(목업 = 사양): docs/ux/mockups/outputs.html + docs/impl/trace/behaviors/outputs.json. 목업의 ‘만들기(시연)’ · ‘내려받기 시연’은 제품에서 실제 만들기 · 내려받기다.
// 데이터: 화면 · API로만(DB 직접 쓰기 없음) — 엑셀 정의서 가져오기 → 표준 맞추기 → 확정(v1) → 다음 작업 버전(v2), 확정 신청(결재 중) · 회수, 담당 시스템 바꾸기(관리자 API — 파일 끝에 DB를 시드로 되돌린다).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { makeSystem } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
/** 업무 영역 이름에 기호 — 글자 그대로 보여야 한다(BH-outputs-032) */
const AREA = `G6F5 산출 <b>&"'`;
const AREA_N = 'G6F5 미확정';
const CUST = 'G6F5_CUST_M', ORD = 'G6F5_ORD_M';
/** 정의에 기호 */
const DEF = `고객을 <i>구별</i> & "번호" 'ID'`;
let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let area = '';
let areaN = '';
let doc1 = '';
let doc2 = '';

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
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(((await g.json()) as { rev: number }).rev) }, data: { why: 'G6F5 준비 승인' } });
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
const ROWS = (t1: string, t2: string): DefRow[] => [
  col(t1, '고객', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', ...pk, description: DEF }),
  col(t1, '고객', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100' }),
  col(t2, '주문', 'ORDR_NO', '주문번호', 'VARCHAR2', { length: '50', ...pk }),
  col(t2, '주문', 'ORDR_YMD', '주문일자', 'VARCHAR2', { length: '8' }),
  col(t2, '주문', 'CUST_NO', '고객번호', 'VARCHAR2', { length: '10', fk_ref_table: t1, fk_ref_column: 'CUST_NO' }),
];
async function importArea(name: string, rows: DefRow[]): Promise<string> {
  const mod = await apiAs('tmod');
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: name, file: { name: 'G6F5.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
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
/** 판정 최신 → 표준 맞추기(‘사전에 있음’ 적용) → 판정 최신 */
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
/** 작업 버전 확정 신청 — 문서 번호 */
async function submit(a: string): Promise<string> {
  const mod = await apiAs('tmod');
  const v = (await versions(a)).find((x) => x.state === 'edit')!;
  const post = (seq: number) => mod.post(`/api/v1/areas/${a}/versions/${v.ver}/submit`, { headers: key(), data: { expectedRev: v.rev, expectedSeq: seq, title: `G6F5 v${v.ver} 확정`, why: `G6F5 v${v.ver} 확정` } });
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

test.beforeAll('준비 — collab · worker · 영역 v1 확정 → v2 작업, 확정본 없는 영역', async ({ browser }) => {
  test.setTimeout(420_000);
  const why = collabEnvProblem();
  if (why) throw new Error(why);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  await makeSystem(BASE, 'ERP', '통합ERP');
  area = await importArea(AREA, ROWS(CUST, ORD));
  await applyStd(browser, area);
  doc1 = await submit(area);
  await approveAll(doc1);
  if (!(await versions(area)).some((x) => x.state === 'edit')) {
    const mod = await apiAs('tmod');
    const n = await mod.post(`/api/v1/areas/${area}/versions/1/next`, { headers: key() });
    expect([200, 201], await n.text()).toContain(n.status());
    await mod.dispose();
  }
  areaN = await importArea(AREA_N, ROWS('G6F5_CUST_N', 'G6F5_ORD_N'));
});

async function openOut(browser: Browser, id: string, q: string): Promise<Page> {
  const p = await openAs(browser, BASE, id);
  await p.goto(`/outputs?${q}`);
  await expect(p.locator('#o-title')).toBeVisible({ timeout: 30_000 });
  return p;
}
const toast = (p: Page, t: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: t }).first();
const card = (p: Page, k: string) => p.locator(`#cards button.ocard[data-k="${k}"]`);
const tree = (p: Page) => p.getByRole('navigation', { name: '모델 트리' });

test('[BH-outputs-002][BH-outputs-003][BH-outputs-004][BH-outputs-007][BH-outputs-011][BH-outputs-012][BH-outputs-015][BH-outputs-017][BH-outputs-025] 확정본 기준 — 머리 · 메뉴 · 카드 · 범위 · 정의서 시트 · ERD · 안내 · 빈 최근 목록', async ({ browser }) => {
  const p = await openOut(browser, 'tmod', `area=${area}&snap=${doc1}`);
  // 002 — 경로: 시스템 · 영역(시스템 홈 그 영역), 배지 → 설정
  await expect(p.locator('#crumb-sys')).toHaveText('통합ERP');
  await expect(p.locator('#crumb-area')).toHaveText(AREA);
  await expect(p.locator('#crumb-area').locator('xpath=..')).toHaveAttribute('href', new RegExp(`#area-${area}$`));
  const badge = p.getByRole('link', { name: '양식 KDA v2' });
  await expect(badge).toHaveAttribute('title', '기관 산출물 양식 · 설정에서 바꿉니다');
  // 003 — 메뉴에서 ‘산출물’ 눌림, ?snap= 유지(모델 · DDL · 산출물)
  const nav = p.getByRole('navigation', { name: `${AREA} 화면` });
  await expect(nav.getByRole('link', { name: '산출물' })).toHaveAttribute('aria-current', 'page');
  for (const n of ['모델', 'DDL', '산출물']) await expect(nav.getByRole('link', { name: n, exact: true })).toHaveAttribute('href', new RegExp(`snap=${doc1}`));
  await expect(nav.getByRole('link', { name: '표준 맞추기' })).not.toHaveAttribute('href', /snap=/);
  // 004 — 카드는 버튼(aria-pressed), 기본 테이블 정의서
  await expect(p.locator('#cards button.ocard')).toHaveCount(7);
  await expect(card(p, 'tbl')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#o-title')).toHaveText('테이블 정의서');
  // 007 — 변경 이력 설명(v최신 확정 → v작업 버전)
  await expect(card(p, 'chg')).toContainText('버전 간 엔터티·속성·관계 변경 내역 (v1 → v2)');
  // 011 — 범위 ‘업무 영역 · <영역> (테이블 수)’ · ‘선택한 테이블’
  await expect(p.locator('#o-scope option').first()).toHaveText(`업무 영역 · ${AREA} (2)`);
  await expect(p.locator('#o-scope option').nth(1)).toHaveText('선택한 테이블');
  // 012 — 첫 시트 머리 · 열 전체(목업 머리 8칸 + 개인정보 열 3칸 — T-P3-803, 파일과 같은 열) · 첫 6개 컬럼
  const prev = p.locator('#o-prev');
  await expect(prev.locator('.ph')).toHaveText(/^테이블 정의서 · v1 확정본 · 시트 \d\/2 · G6F5_(CUST|ORD)_M (고객|주문)$/);
  await expect(prev.locator('thead th')).toHaveText(['컬럼명', '논리명', '타입', 'PK', '필수', '기본값', '도메인', '정의', '개인정보 구분', '암호화', '출처']);
  await expect(prev.locator('tbody tr').first().locator('td')).toHaveCount(11);
  // 017 — 확정본 안내
  await expect(p.locator('#o-note')).toHaveText('공식 산출물은 확정본으로만 만듭니다.');
  // 025 — 최근 만든 산출물 없음
  await expect(p.locator('#recent')).toContainText('이 업무 영역에서 만든 산출물이 아직 없습니다 — 왼쪽 카드를 고르고 [만들기]를 누르세요');
  // 004 — 초점에서 Enter · Space가 클릭과 같은 선택, 주소 ?k=
  await card(p, 'cmp').focus();
  await p.keyboard.press('Enter');
  await expect(card(p, 'cmp')).toHaveAttribute('aria-pressed', 'true');
  await expect(card(p, 'tbl')).toHaveAttribute('aria-pressed', 'false');
  await expect(p.locator('#o-title')).toHaveText('표준 준수검사 결과');
  await expect(p).toHaveURL(/[?&]k=cmp/);
  await card(p, 'erd').focus();
  await p.keyboard.press('Space');
  await expect(card(p, 'erd')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#o-fmt option')).toHaveText(['pdf', 'png', 'svg']);
  // 015 — ERD 머리 · 표제란
  await expect(prev.locator('.ph')).toHaveText('논리 ERD · v1 확정본 배치 · A3 가로 1쪽');
  await expect(prev.locator('tbody tr').nth(0)).toHaveText(`시스템 › 영역통합ERP › ${AREA}`);
  await expect(prev.locator('tbody tr').nth(1)).toHaveText(new RegExp(`^버전v1 확정본 · ${doc1}$`));
  await expect(prev.locator('tbody tr').nth(2)).toHaveText('승인—');
  // ?k= 로 처음 선택 카드
  await p.goto(`/outputs?area=${area}&k=chg`);
  await expect(card(p, 'chg')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#o-title')).toHaveText('변경 이력');
  // 002 — 배지를 누르면 설정
  await badge.click();
  await expect(p).toHaveURL(/\/settings/);
  await p.context().close();
});

test('[BH-outputs-010][BH-outputs-029][BH-outputs-017][BH-outputs-015] 기준 버전 → 작업본 — 미리보기 · 트리 다시, 만들기 흐리게 + 이유, 눌러도 알림만', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await openOut(browser, 'tmod', `area=${area}`);
  await expect(p.locator('#o-ver option')).toHaveText([`v1 확정본 (공식) · ${doc1}`, 'v2 작업본 — 미리보기(승인 전)'], { timeout: 30_000 });
  await expect(p.locator('#o-prev .ph')).toContainText('v1 확정본');
  // 트리 · 미리보기가 고른 기준을 다시 읽는다(준수율 · 테이블 목록 — 작업본 기준)
  const again = p.waitForResponse((r) => r.url().includes('/compliance') && r.url().includes('basis=work') && r.ok(), { timeout: 30_000 });
  await p.locator('#o-ver').selectOption({ label: 'v2 작업본 — 미리보기(승인 전)' });
  await again;
  // 010 — 미리보기가 고른 버전으로 다시(머리 · 작업본 안내), 트리도 그 버전
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v2 작업본');
  await expect(p.locator('#o-prev')).toContainText('작업본은 컬럼 미리보기가 없습니다');
  await expect(tree(p).getByRole('treeitem').filter({ hasText: CUST }).first()).toBeVisible();
  // 017 — 작업본 안내
  await expect(p.locator('#o-note')).toHaveText('미리보기 — 승인 전(비공식). 작업본은 미리보기만 할 수 있습니다 — 공식 산출물은 승인된 확정본에서 만드세요.');
  // 029 — 흐리게 + 툴팁, 눌러도 알림만(요청 없음)
  const go = p.locator('#o-go');
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '승인된 확정본만 내려받을 수 있습니다');
  let posted = 0;
  p.on('request', (r) => {
    if (r.method() === 'POST' && /\/exports$/.test(new URL(r.url()).pathname)) posted++;
  });
  // 흐린 단추(aria-disabled)도 누를 수 있다 — 누르면 이유 알림
  await go.click({ force: true });
  await expect(toast(p, '승인된 확정본만 내려받을 수 있습니다 — 미리보기는 볼 수 있습니다')).toBeVisible();
  expect(posted).toBe(0);
  // 015 — ERD 작업 중 배치 · 표제란
  await card(p, 'erd').click();
  await expect(p.locator('#o-prev .ph')).toHaveText('논리 ERD · 작업 중 배치(미리보기 — 승인 전) · A3 가로 1쪽');
  await expect(p.locator('#o-prev tbody tr').nth(1)).toHaveText('버전v2 작업 중 — 초안(공식 아님)');
  await p.context().close();
});

test('[BH-outputs-018][BH-outputs-025][BH-outputs-027][BH-outputs-032] 만들기 — 흐리게(aria-busy) + ‘만드는 중… (v1 확정본)’, 다시 눌러도 하나, 끝나면 알림 · 최근 맨 위 · 내려받기는 이동 없이 · 기호 그대로(시트 · 최근 · 토스트 파일명)', async ({ browser }) => {
  test.setTimeout(180_000);
  const p = await openOut(browser, 'tmod', `area=${area}`);
  let posted = 0;
  p.on('request', (r) => {
    if (r.method() === 'POST' && /\/exports$/.test(new URL(r.url()).pathname)) posted++;
  });
  // 진행 상태 조회(exportsGet)를 잠시 붙잡아 ‘만드는 중’인 동안 다시 누르고 카드를 바꾼다(결정적으로)
  let hold = true;
  await p.route((u) => /^\/api\/v1\/exports\/[^/]+$/.test(u.pathname), async (route) => {
    while (hold) await new Promise((r) => setTimeout(r, 200));
    await route.continue();
  });
  // 032 — 기호가 든 정의(고객 시트)는 글자 그대로(마크업으로 해석하지 않음)
  await tree(p).getByRole('treeitem').filter({ hasText: CUST }).first().click();
  await expect(p.locator('#o-prev .ph')).toHaveText(/^테이블 정의서 · v1 확정본 · 시트 \d\/2 · G6F5_CUST_M 고객$/, { timeout: 30_000 });
  await expect(p.locator('#o-prev tbody tr').filter({ hasText: 'CUST_NO' }).locator('td').nth(7)).toHaveText(DEF);
  await expect(p.locator('#o-prev i')).toHaveCount(0);
  const go = p.locator('#o-go');
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  await go.click();
  await expect(go).toHaveAttribute('aria-busy', 'true');
  await expect(p.locator('#o-prog')).toHaveText('만드는 중… (v1 확정본)');
  await go.click({ force: true });
  // 카드를 바꿔도 진행 표시는 그대로
  await card(p, 'term').click();
  await expect(go).toHaveAttribute('aria-busy', 'true');
  await expect(p.locator('#o-prog')).toHaveText('만드는 중… (v1 확정본)');
  expect(posted, '만드는 동안 다시 눌러도 시작하지 않음').toBe(1);
  hold = false;
  // 032 — 토스트의 파일 이름: 파일 이름에 못 쓰는 글자(< > ")만 서버가 _로 바꾸고(safeFilePart) 나머지 기호(& ')는 글자 그대로
  const fname = `G6F5 산출 _b_&_'_테이블 정의서_v1.xlsx`;
  const done = toast(p, `${fname}을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요`);
  await expect(done).toBeVisible({ timeout: 120_000 });
  expect(posted, '다시 눌러도 한 번만').toBe(1);
  await expect(go).not.toHaveAttribute('aria-busy', 'true');
  await expect(p.locator('#o-prog')).toHaveText('');
  const top = p.locator('#recent tr').first();
  await expect(top).toContainText('테이블 정의서');
  await expect(top.locator('td').nth(2)).toHaveText(`${AREA} · v1 확정본`);
  await expect(p.locator('#recent b')).toHaveCount(0);
  await expect(done.locator('b')).toHaveCount(0);
  await expect(top).toContainText('시험 모델러(외주)');
  await expect(p.locator('#recent')).not.toContainText('이 업무 영역에서 만든 산출물이 아직 없습니다');
  // 027 — 내려받기: 이동 없음 · 받은 파일 알림
  const url = p.url();
  const dl = p.waitForEvent('download');
  await top.getByRole('button', { name: '내려받기' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/_v1\.xlsx$/);
  await expect(toast(p, `${file.suggestedFilename()}을(를) 내려받았습니다 — 감사 로그에 기록`)).toBeVisible();
  expect(p.url()).toBe(url);
  await p.context().close();
});

test('[BH-outputs-028][BH-outputs-016] 트리에서 테이블 → 테이블 정의서 그 시트, 개인정보 미리보기 머리 · 실을 항목 없음', async ({ browser }) => {
  const p = await openOut(browser, 'tda', `area=${area}&k=sec`);
  // 016 — 개인정보 지정 컬럼이 없으면 머리 ‘개인정보 0 · 암호화 0’ + ‘이 산출물에 실을 항목이 없습니다’
  await expect(p.locator('#o-prev .ph')).toHaveText('개인정보 컬럼 목록 · v1 확정본 · 개인정보 0 · 암호화 0', { timeout: 30_000 });
  await expect(p.locator('#o-prev tbody')).toHaveText('이 산출물에 실을 항목이 없습니다');
  // 028 — 트리(물리 · 고른 버전)에서 주문 테이블
  await tree(p).getByRole('treeitem').filter({ hasText: ORD }).first().click();
  await expect(card(p, 'tbl')).toHaveAttribute('aria-pressed', 'true');
  await expect(p.locator('#o-prev .ph')).toHaveText(/^테이블 정의서 · v1 확정본 · 시트 \d\/2 · G6F5_ORD_M 주문$/);
  await expect(p.locator('#o-prev tbody')).toContainText('ORDR_NO');
  await expect(p.locator('#o-scope')).toHaveValue('pick');
  await p.context().close();
});

test('[BH-outputs-030][BH-outputs-017][BH-outputs-009][BH-outputs-031][BH-outputs-015] 결재 중 제출 사본 — 신청자는 검토용으로, 결재선 밖은 확정본만 · 알림, 연 뒤 회수되면 만들지 않음', async ({ browser }) => {
  test.setTimeout(240_000);
  await applyStd(browser, area);
  doc2 = await submit(area);
  // 030 — 신청자: 제출 사본 선택 · 검토용 안내 · 만들기 가능
  const p = await openOut(browser, 'tmod', `area=${area}&snap=${doc2}`);
  const ver = p.locator('#o-ver');
  // 목업 123줄 — 확정본은 ‘vN 확정본 (공식) · <결재 문서>’(신청자는 그 문서를 볼 수 있다), 결재 중 제출 사본
  await expect(ver.locator('option')).toHaveText([`v1 확정본 (공식) · ${doc1}`, 'v2 제출 사본 — 검토용(결재 중)'], { timeout: 30_000 });
  await expect(ver).toHaveValue(`snap:${doc2}`);
  // G6F5-03 — 주소에 snap이 없어도 신청자에게는 결재 중 제출 사본 선택지(기본 선택은 확정본)
  const p0 = await openOut(browser, 'tmod', `area=${area}`);
  await expect(p0.locator('#o-ver option')).toHaveText([`v1 확정본 (공식) · ${doc1}`, 'v2 제출 사본 — 검토용(결재 중)'], { timeout: 30_000 });
  await expect(p0.locator('#o-ver')).toHaveValue('conf');
  await p0.locator('#o-ver').selectOption(`snap:${doc2}`);
  await expect(p0.locator('#o-prev .ph')).toContainText('테이블 정의서 · v2 제출 사본 — 검토용');
  await expect(p0.locator('#o-note')).toContainText(`결재 중인 제출 사본(${doc2})입니다.`);
  // G6F5-02 — 만들기가 사본 열람 거절(403 detail.reason snapshot — 결재선에서 빠짐)이면 열람 제한 문구, 권한 문구가 아님 · 그 사본을 빼고 확정본으로
  await p0.route((u) => /\/exports$/.test(u.pathname), (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: '신청자 · 결재 담당자만 이 제출 사본을 열람할 수 있습니다', detail: { reason: 'snapshot' } }) })
      : route.continue(),
  );
  // G6F5-R1-02 — 결재선에서 빠지면 그 사본의 준수율 재조회도 열람 거절(403)이다. 버전 목록에는 아직 남아 있어도 오류 화면으로 가지 않는다
  let deniedReads = 0;
  await p0.route(
    (u) => /\/compliance$/.test(u.pathname) && u.searchParams.get('snap') === doc2,
    (route) => {
      deniedReads++;
      return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: '신청자 · 결재 담당자만 이 제출 사본을 열람할 수 있습니다', detail: { reason: 'snapshot' } }) });
    },
  );
  await p0.locator('#o-go').click();
  await expect(toast(p0, '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다 — 지금 권한으로 다시 열었습니다')).toBeVisible({ timeout: 20_000 });
  await expect(toast(p0, '내려받기 권한이 바뀌어')).toHaveCount(0);
  // 목록에서 고른 사본이라도 바로 선택지에서 빠지고 확정본으로 — 미리보기 · 안내도 확정본
  await expect(p0.locator('#o-ver option')).toHaveText([`v1 확정본 (공식) · ${doc1}`], { timeout: 20_000 });
  await expect(p0.locator('#o-ver')).toHaveValue('conf');
  await expect(p0.locator('#o-prev .ph')).toContainText('테이블 정의서 · v1 확정본');
  await expect(p0.locator('#o-note')).toHaveText('공식 산출물은 확정본으로만 만듭니다.');
  await p0.waitForTimeout(1_000);
  expect(new URL(p0.url()).pathname, '오류 화면으로 가지 않음').toBe('/outputs');
  await expect(p0.locator('#o-title')).toBeVisible();
  expect(deniedReads, '거절된 사본은 다시 묻지 않음').toBe(0);
  await p0.context().close();
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v2 제출 사본 — 검토용');
  await expect(p.locator('#o-note')).toHaveText(`검토용 — 승인 전. 결재 중인 제출 사본(${doc2})입니다. 신청자와 결재 담당자만 보고 내려받을 수 있고, 모든 시트에 ‘검토용 — 승인 전’ 표시가 붙습니다. 승인되면 이 사본이 확정본(공식)이 됩니다.`);
  await expect(p.locator('#o-go')).not.toHaveAttribute('aria-disabled', 'true');
  await card(p, 'erd').click();
  await expect(p.locator('#o-prev .ph')).toHaveText('논리 ERD · v2 제출 사본 배치(검토용 — 승인 전) · A3 가로 1쪽');
  await expect(p.locator('#o-prev tbody tr').nth(1)).toHaveText(`버전v2 제출 사본 · ${doc2} — 검토용 · 승인 전(공식 아님)`);
  await card(p, 'tbl').click();
  // 009 — 결재선 밖 모델러: 제출 사본 선택지 없음 · 알림
  const q = await openOut(browser, 'tmodin', `area=${area}&snap=${doc2}`);
  await expect(toast(q, '결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다')).toBeVisible({ timeout: 30_000 });
  await expect(q.locator('#o-ver option')).toHaveText(['v1 확정본 (공식)']);
  await expect(q.locator('#o-note')).toHaveText('공식 산출물은 확정본으로만 만듭니다.');
  await q.context().close();
  // 031 — 연 뒤 회수 → 만들지 않고 지금 상태로 다시
  const mod = await apiAs('tmod');
  const g = await mod.get(`/api/v1/approvals/${doc2}`);
  const w = await mod.post(`/api/v1/approvals/${doc2}/withdraw`, { headers: { 'If-Match': String(((await g.json()) as { rev: number }).rev) }, data: { why: 'G6F5 회수' } });
  expect(w.status(), await w.text()).toBe(200);
  await mod.dispose();
  let created = 0;
  p.on('response', (r) => {
    if (r.request().method() === 'POST' && /\/exports$/.test(new URL(r.url()).pathname) && r.status() < 300) created++;
  });
  await p.locator('#o-go').click();
  await expect(toast(p, `${doc2}의 상태가 바뀌어(회수됨) 만들지 않았습니다 — 지금 상태로 다시 열었습니다`)).toBeVisible({ timeout: 20_000 });
  expect(created, '만들지 않음').toBe(0);
  // 지금 상태(회수된 제출 사본 — 미리보기만)로 다시 열림
  await expect(p.locator('#o-go')).toHaveAttribute('title', '반려 · 회수된 제출 사본은 내려받을 수 없습니다 — 미리보기만', { timeout: 20_000 });
  await p.context().close();
});

test('[BH-outputs-020][BH-outputs-009] 고를 기준 버전이 없음(확정본 없음 · 결재 중 · 열람 제한) — 안내 · 흐리게 + 이유, 누르면 ‘기준 버전을 고르세요’', async ({ browser }) => {
  test.setTimeout(240_000);
  await applyStd(browser, areaN);
  await submit(areaN);
  const p = await openOut(browser, 'tmodin', `area=${areaN}`);
  await expect(p.locator('#o-ver option')).toHaveCount(0);
  await expect(p.locator('#o-note')).toHaveText('v1 결재 중 · 열람 제한. 결재 중인 제출본은 신청자와 결재 담당자만 볼 수 있습니다.');
  const go = p.locator('#o-go');
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '결재 중인 제출 사본은 신청자와 결재 담당자만 내려받을 수 있습니다');
  // 흐린 단추(aria-disabled)도 누를 수 있다 — 누르면 이유 알림
  await go.click({ force: true });
  await expect(toast(p, '기준 버전을 고르세요')).toBeVisible();
  await expect(card(p, 'chg')).toContainText('버전 간 엔터티·속성·관계 변경 내역 — 이전 확정본이 생기면 만듭니다');
  await p.context().close();
});

test('[BH-outputs-021] 담당 시스템 밖 모델러 — 만들기 흐리게 + ‘담당 시스템의 산출물만 내려받을 수 있습니다’, 누르면 미리보기 안내', async ({ browser }) => {
  // 관리자가 tmodin의 담당 시스템을 다른 시스템으로 바꾼다(파일 끝에 DB 복원)
  const adm = await apiAs('tadm');
  const s = await adm.post('/api/v1/systems', { headers: key(), data: { code: 'G6F5S', name: 'G6F5 다른 시스템', dbms: 'Oracle', dbmsVersion: '19c', schema: 'G6F5S' } });
  expect(s.status(), await s.text()).toBe(201);
  const r = await adm.patch('/api/v1/users/tmodin', { headers: key(), data: { systems: ['G6F5S'] } });
  expect(r.status(), await r.text()).toBe(200);
  await adm.dispose();
  const p = await openOut(browser, 'tmodin', `area=${area}`);
  const go = p.locator('#o-go');
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '담당 시스템의 산출물만 내려받을 수 있습니다');
  // 흐린 단추(aria-disabled)도 누를 수 있다 — 누르면 이유 알림
  await go.click({ force: true });
  await expect(toast(p, '담당 시스템의 산출물만 내려받을 수 있습니다 — 미리보기는 볼 수 있습니다')).toBeVisible();
  // 미리보기는 볼 수 있다
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v1 확정본');
  await p.context().close();
});

test('[BH-outputs-031] 만들기 403 out.export 회수(가드 detail.perm) — 권한 문구 · 계정 정보를 다시 읽어 [만들기] 흐리게 + 조회 전용 이유(G6F5-02)', async ({ browser }) => {
  // 역할을 실제로 빼면 서버가 세션을 끊는다(401 — 로그인으로) — 그사이 바뀐 권한으로 가드가 막은 응답(403 detail.perm)과 다시 읽은 계정 정보는 경로로 흉내 낸다
  const p = await openOut(browser, 'tmod', `area=${area}`);
  const go = p.locator('#o-go');
  await expect(go).not.toHaveAttribute('aria-disabled', 'true');
  let revoked = false;
  let meReads = 0;
  await p.route((u) => u.pathname === '/api/v1/auth/me', async (route) => {
    if (!revoked) return route.continue();
    meReads++;
    const r = await route.fetch();
    const me = (await r.json()) as Record<string, unknown>;
    await route.fulfill({ response: r, json: { ...me, roles: ['biz'], roleNames: ['업무 담당자'] } });
  });
  await p.route((u) => /\/exports$/.test(u.pathname), (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    revoked = true;
    return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'FORBIDDEN', message: '모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — DDL · ERD · 산출물 내려받기', detail: { perm: 'out.export' } }) });
  });
  await go.click();
  await expect(toast(p, '내려받기 권한이 바뀌어 만들지 않았습니다 — 지금 권한으로 다시 열었습니다')).toBeVisible({ timeout: 20_000 });
  await expect(toast(p, '결재 중인 제출 사본은')).toHaveCount(0);
  await expect.poll(() => meReads, { message: '계정 정보를 다시 읽음' }).toBeGreaterThan(0);
  await expect(go).toHaveAttribute('aria-disabled', 'true');
  await expect(go).toHaveAttribute('title', '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리');
  await p.context().close();
});

// BH-outputs-008 태그는 뗐다(G6F5-R1-03): 그 행의 ‘결재 문서 없는 확정본(시드)’은 화면 · API로 만들 수 없다 — 확정본은 결재 완료(approvals model-effects)로만 생기고 시드 DB에도 없다
test('[BH-outputs-017] 여러 확정본 — 확정본마다 ‘vN 확정본 (공식) · 결재 문서’, 완료 문서 주소로 열면 그 확정본(검토용 아님)(G6F5-03)', async ({ browser }) => {
  test.setTimeout(300_000);
  // v2를 다시 신청해 승인 → v1 · v2 확정본(각자 결재 문서)
  await applyStd(browser, area);
  const doc3 = await submit(area);
  await approveAll(doc3);
  if (!(await versions(area)).some((x) => x.state === 'edit')) {
    const mod = await apiAs('tmod');
    const n = await mod.post(`/api/v1/areas/${area}/versions/2/next`, { headers: key() });
    expect([200, 201], await n.text()).toContain(n.status());
    await mod.dispose();
  }
  const p = await openOut(browser, 'tmod', `area=${area}`);
  const ver = p.locator('#o-ver');
  await expect(ver.locator('option')).toHaveText([`v2 확정본 (공식) · ${doc3}`, `v1 확정본 (공식) · ${doc1}`, 'v3 작업본 — 미리보기(승인 전)'], { timeout: 30_000 });
  await expect(ver).toHaveValue('conf');
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v2 확정본');
  // 이전 확정본을 고르면 그 버전으로 미리보기 · DDL 링크
  await ver.selectOption('ver:1');
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v1 확정본');
  await expect(p.locator('#o-note')).toHaveText('공식 산출물은 확정본으로만 만듭니다.');
  // 완료 문서(이전 확정본의 결재 문서) 주소 — ‘검토용(결재 중)’이 아니라 그 확정본으로
  await p.goto(`/outputs?area=${area}&snap=${doc1}`);
  await expect(ver.locator('option')).toHaveText([`v2 확정본 (공식) · ${doc3}`, `v1 확정본 (공식) · ${doc1}`, 'v3 작업본 — 미리보기(승인 전)'], { timeout: 30_000 });
  await expect(ver).toHaveValue('ver:1');
  await expect(ver.locator('option', { hasText: '검토용' })).toHaveCount(0);
  await expect(p.locator('#o-prev .ph')).toContainText('테이블 정의서 · v1 확정본');
  await expect(p.locator('#o-note')).toHaveText('공식 산출물은 확정본으로만 만듭니다.');
  await p.context().close();
});
