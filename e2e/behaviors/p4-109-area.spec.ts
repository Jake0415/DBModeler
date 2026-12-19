// T-P4-109 — 다른 화면에서 P4로 끌려온 업무 영역 행(D-123 ①) E2E: BH-ddl-002 · BH-ddl-033 · BH-outputs-006 · BH-model-497.
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/ddl.json · outputs.json · model.json 행 문장 +
//   docs/ux/mockups/ddl.html 24 · 158(h1 title ‘<DB> · 스키마 <스키마>’) · 26 · 133(#vbadge 글 · 확정본 b-success, 나머지 b-warning) · 135 ~ 144(기준 선택지) ·
//   docs/ux/mockups/outputs.html 123(#o-ver 선택지) · 151(DDL 카드 href — 확정본 · 제출 사본 &snap=<문서>, 문서 없는 확정본 &ver=, 작업본 &src=work).
// - 데이터: tadm이 API로 시스템 · 빈 업무 영역을 만들고, tmod가 확정 신청 → 결재선 승인(API — fixtures/area-admin-data)으로 v1 · v2 확정본을 만든다.
//   모델 내용(BH-model-497)은 tmod 세션의 공동 편집(collab WS) 쓰기로 넣는다(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
// - ‘결재 문서가 없는 확정본’(시드 확정본) 갈래는 API로 만들 수 없어 여기서 보지 않는다(보고서에 남김).
// - 기대와 구현이 다르면 시험을 실패로 둔다(skip · fixme 없음 — D-094 §6).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { addEntity, addView, transactAtomic, viewsMap, type AttrInput } from '../../packages/model-doc/src/index';
import { confirmArea, mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 }, actionTimeout: 10_000 });
test.describe.configure({ mode: 'serial', timeout: 180_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const SYS = { code: 'ERP', name: '통합ERP', schema: 'ERP' };
const RUN = randomUUID().slice(0, 6).toUpperCase();
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let mod: APIRequestContext | null = null;
const pages: Page[] = [];
/** 시험 안에서 연 화면 — 그 시험이 끝나면 닫는다(G6 P6 붕괴: 파일 끝까지 쌓이면 렌더러 · 작업 프로세스가 죽는다). beforeAll에서 연 공용 화면만 afterAll에서 닫는다 */
const testPages: Page[] = [];
let inTest = false;
const track = (p: Page): void => void (inTest ? testPages : pages).push(p);
test.beforeEach(() => { inTest = true; });
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  inTest = false;
  for (const p of testPages.splice(0)) await p.context().close().catch(() => undefined);
});

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
    await adm?.dispose();
    await mod?.dispose();
    adm = mod = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/** 영역 A — v1 확정(D1) → v2 확정(D2) → v3 작업 중 */
const A = { id: '', name: `P109 DDL ${RUN}`, d1: '', d2: '', d3: '' };

async function versions(area: string): Promise<Array<{ ver: number; state: string; docId?: string | null; rev: number }>> {
  const r = await mod!.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Array<{ ver: number; state: string; docId?: string | null; rev: number }> }).items;
}
async function startNext(area: string, ver: number): Promise<void> {
  const r = await mod!.post(`/api/v1/areas/${area}/versions/${ver}/next`, { headers: { 'idempotency-key': randomUUID() } });
  expect([200, 201], `v${ver} 다음 작업 버전 — ${await r.text()}`).toContain(r.status());
}

test.beforeAll('준비 — collab · 시스템 ERP · 영역 A(v1 · v2 확정본, v3 작업 중)', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  mod = await apiAs(BASE, 'tmod');
  if (!(await adm.get(`/api/v1/systems/${SYS.code}`)).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS.code, name: SYS.name, dbms: 'Oracle', dbmsVersion: '19c', schema: SYS.schema } });
    expect(r.status(), `시스템 — ${await r.text()}`).toBe(201);
  }
  A.id = await mkArea(adm, SYS.code, { name: A.name });
  await confirmArea(BASE, mod, A.id, `P109 v1 확정 ${RUN}`);
  await startNext(A.id, 1);
  await confirmArea(BASE, mod, A.id, `P109 v2 확정 ${RUN}`);
  await startNext(A.id, 2);
  const vs = await versions(A.id);
  A.d1 = vs.find((v) => v.ver === 1)?.docId ?? '';
  A.d2 = vs.find((v) => v.ver === 2)?.docId ?? '';
  expect(A.d1 && A.d2, 'v1 · v2 결재 문서').toBeTruthy();
  expect(vs.find((v) => v.ver === 3)?.state, 'v3 작업 중').toBe('edit');
});

async function newPage(browser: Browser, id: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
async function openDdl(p: Page, query: string): Promise<void> {
  await p.goto(`/ddl?${query}`);
  await expect(p.getByRole('heading', { name: 'DDL 출력', exact: true })).toBeAttached({ timeout: 20_000 });
  await expect(p.locator('#sql')).not.toHaveAttribute('aria-busy', 'true', { timeout: 20_000 });
}
const badge = (p: Page) => p.locator('#vbadge');
const basisLabels = (p: Page) => p.locator('#basis option').allTextContents();

test('[BH-ddl-002][BH-ddl-033] 머리 · 기준 선택 — 경로(시스템 · 영역) · 제목 툴팁 ‘<DB> · 스키마’ · 확정본 배지(성공 색) · 기준 선택지(최신 확정본 · 이전 확정본 · 문서 · 작업본) · 고르면 주소(&snap= · &src=work) · ?ver=N', async ({ browser }) => {
  const p = await newPage(browser, 'tmod');
  await openDdl(p, `area=${A.id}`);
  // 경로 — 시스템 · 영역 이름, 영역 칸은 시스템 홈 그 영역으로
  await expect(p.locator('#crumb-sys')).toHaveText(SYS.name);
  await expect(p.locator('#crumb-area')).toHaveText(A.name);
  await expect(p.locator('#crumb-area').locator('xpath=..')).toHaveAttribute('href', `/system?system=${SYS.code}#area-${A.id}`);
  await expect(p.getByRole('heading', { name: 'DDL 출력', exact: true })).toHaveAttribute('title', `Oracle 19c · 스키마 ${SYS.schema}`);
  // 기본 = 최신 확정본 ‘vN 확정본 · <결재 문서>’(성공 색)
  await expect(badge(p)).toHaveText(`v2 확정본 · ${A.d2}`);
  await expect(badge(p)).toHaveClass(/\bb-success\b/);
  // 기준 선택지 — 최신 확정본 · 이전 확정본(문서) · 작업본(작업 중)
  await expect.poll(() => basisLabels(p)).toEqual(['v2 확정본 (공식)', `v1 확정본 (공식) · ${A.d1}`, 'v3 작업본 — 미리보기(승인 전)']);
  // 이전 확정본 고르기 → &snap=<문서>
  await p.locator('#basis').selectOption({ label: `v1 확정본 (공식) · ${A.d1}` });
  await expect(p).toHaveURL(new RegExp(`[?&]area=${A.id}.*[?&]snap=${A.d1}`));
  await expect(badge(p)).toHaveText(`v1 확정본 · ${A.d1}`);
  await expect(badge(p)).toHaveClass(/\bb-success\b/);
  // 작업본 고르기 → &src=work, ‘vN 작업본 — 미리보기 · 승인 전(비공식)’(경고 색)
  await p.locator('#basis').selectOption({ label: 'v3 작업본 — 미리보기(승인 전)' });
  await expect(p).toHaveURL(/[?&]src=work/);
  await expect(badge(p)).toHaveText('v3 작업본 — 미리보기 · 승인 전(비공식)');
  await expect(badge(p)).toHaveClass(/\bb-warning\b/);
  // ?ver=N — 그 버전 확정본을 엶
  await openDdl(p, `area=${A.id}&ver=1`);
  await expect(badge(p)).toHaveText(`v1 확정본 · ${A.d1}`);
  await expect(badge(p)).toHaveClass(/\bb-success\b/);
});

test('[BH-outputs-006] 산출물 DDL 카드 [DDL 화면] — 고른 기준을 붙여 이동: 확정본 &snap=<문서> · 작업본 &src=work (카드 선택은 그대로)', async ({ browser }) => {
  const p = await newPage(browser, 'tmod');
  await p.goto(`/outputs?area=${A.id}&k=tbl`);
  const ver = p.locator('#o-ver');
  await expect(ver).toBeVisible({ timeout: 20_000 });
  const link = p.locator('.ocard[data-k="ddl"] a');
  const pick = async (start: string) => {
    const labels = await ver.locator('option').allTextContents();
    const l = labels.find((x) => x.startsWith(start));
    expect(l, `기준 선택지 ${start} — ${labels.join(' | ')}`).toBeTruthy();
    await ver.selectOption({ label: l! });
  };
  await pick('v2 확정본');
  await expect(link).toHaveAttribute('href', `/ddl?area=${A.id}&snap=${A.d2}`);
  await pick('v1 확정본');
  await expect(link).toHaveAttribute('href', `/ddl?area=${A.id}&snap=${A.d1}`);
  await pick('v3 작업본');
  await expect(link).toHaveAttribute('href', `/ddl?area=${A.id}&src=work`);
  await expect(p.locator('.ocard[data-k="tbl"]')).toHaveAttribute('aria-pressed', 'true');
  await link.click();
  await expect(p).toHaveURL(new RegExp(`/ddl\\?area=${A.id}&src=work`));
  await expect(badge(p)).toHaveText('v3 작업본 — 미리보기 · 승인 전(비공식)');
});

test('[BH-ddl-002][BH-ddl-033] 결재 중 제출 사본 — 신청자: ‘vN 제출 사본 · <문서> — 검토용’(경고 색) + 선택지 ‘검토용(결재 중)’, 볼 수 없는 사람(tview) 선택지에 없음 · 반려 뒤 ‘(반려됨)’', async ({ browser }) => {
  const d3 = await submitArea(mod!, A.id, `P109 v3 신청 ${RUN}`);
  A.d3 = d3.id;
  const p = await newPage(browser, 'tmod');
  await openDdl(p, `area=${A.id}&snap=${A.d3}`);
  await expect(badge(p)).toHaveText(`v3 제출 사본 · ${A.d3} — 검토용`);
  await expect(badge(p)).toHaveClass(/\bb-warning\b/);
  await expect.poll(() => basisLabels(p)).toContain('v3 제출 사본 — 검토용(결재 중)');
  // 신청자 · 결재 담당자가 아닌 조회만 계정 — 제출 사본 선택지 없음
  const v = await newPage(browser, 'tview');
  await openDdl(v, `area=${A.id}`);
  // D-146 — 결재 문서를 볼 수 없는 계정: 배지에 확정본 문서 번호를 숨긴다(F-449)
  await expect(badge(v)).toHaveText('v2 확정본');
  await expect(badge(v)).not.toContainText(A.d2);
  expect((await basisLabels(v)).some((x) => x.includes('제출 사본')), 'tview 선택지에 제출 사본 없음').toBe(false);
  // 반려 → 반려 사본 배지
  const da = await apiAs(BASE, 'tda');
  try {
    const r = await da.post(`/api/v1/approvals/${A.d3}/reject`, { headers: { 'If-Match': String(d3.rev) }, data: { why: 'P109 반려' } });
    expect(r.status(), `반려 — ${await r.text()}`).toBe(200);
  } finally {
    await da.dispose();
  }
  await openDdl(p, `area=${A.id}&snap=${A.d3}`);
  await expect(badge(p)).toHaveText(`v3 제출 사본 · ${A.d3} (반려됨)`);
  await expect(badge(p)).toHaveClass(/\bb-warning\b/);
});

test('[BH-model-497] 엔터티명 · 속성명 · 정의에 HTML 같은 글자 — 캔버스 · 트리 · 속성 그리드에서 글자 그대로(스크립트 실행 · 요소 해석 없음)', async ({ browser }) => {
  const area = await mkArea(adm!, SYS.code, { name: `P109 XSS ${RUN}` });
  const p = await newPage(browser, 'tmod');
  const ver = (await versions(area)).find((x) => x.state === 'edit')!.ver;
  const EN = `사원<img src=x onerror="window.__x497=1">`;
  const AN = `이름<script>window.__x497=2</script>`;
  const DESC = `<b data-x497="1">정의</b> & "따옴"`;
  const eid = `e-p109-${RUN}`;
  const attr: AttrInput = { id: `a-p109-${RUN}`, name: AN, phys: 'EMP_NM', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: DESC };
  const ws = await CollabClient.open({ url: collab!.url, name: `model:${area}:${ver}`, sid: await sidOf(p.context()) });
  try {
    const before = ws.acked;
    transactAtomic(ws.doc, (d) => {
      addEntity(d, { id: eid, name: EN, phys: 'P109_EMP', desc: DESC, attrs: [attr] });
      const pos = [{ entity: eid, x: 80, y: 80 }];
      if (!viewsMap(d).get('all')) addView(d, { id: 'all', name: '전체', pos });
    });
    await waitUntil(() => ws.acked > before || ws.of('reject').length > 0, 20_000, '공동 편집 저장 ACK');
    expect(ws.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    ws.destroy();
  }
  await p.goto(`/model?area=${area}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
  // 캔버스 노드 — 엔터티명 · 속성명 글자 그대로
  const node = p.locator(`#cv [id="n-${eid}"]`);
  await expect(node).toContainText(EN);
  await expect(node).toContainText(AN);
  // 트리 — 엔터티명 글자 그대로
  const exp = p.locator('#tr-exp');
  if (await exp.isVisible()) await exp.click();
  await expect(p.locator('#tr-obj')).toContainText(EN);
  // 엔터티를 골라 속성 그리드 · 패널 — 정의 글자 그대로(F-1406 · D-146 ③).
  // 목업 model.html 1009 · 1068 ~ 1074 · 1260 ~ 1261: 엔터티 머리를 누르면 속성 탭(그리드엔 정의 열 없음) — 속성 정의는 행을 고른 상세(ag-desc),
  // 엔터티 정의는 ‘엔터티’ 탭(ent-desc). 편집 권한(tmod)이면 두 곳 모두 입력 칸이라 칸의 값이 글자 그대로인지 본다.
  await node.locator('.nh').click();
  const panel = p.getByRole('complementary', { name: '우측 패널' });
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(EN);
  await panel.locator('tbody tr').filter({ hasText: AN }).first().locator('td').nth(2).click();
  await expect(panel.locator('#ag-desc')).toHaveValue(DESC);
  await panel.getByRole('tab', { name: '엔터티' }).click();
  await expect(panel.locator('#ent-desc')).toHaveValue(DESC);
  expect(await p.evaluate(() => (window as unknown as { __x497?: unknown }).__x497), '스크립트가 실행되지 않음').toBeUndefined();
  await expect(p.locator('img[src="x"], [data-x497]'), '끼워 넣은 요소 없음').toHaveCount(0);
});
