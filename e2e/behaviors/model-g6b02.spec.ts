// P2 끝 관문 보강(T-P2-G6B02 · D-069) — 모델 화면(model) 동작 E2E: 사전 패널 · 도구 막대 · 시스템 전체 ERD · 다이어그램 보기 · 되돌리기 ·
// 안내 띠 · 캔버스 선택/이동/확대 · 새 엔터티 · 엔터티 이름.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음): docs/ux/mockups/model.html
//   75 ~ 99(도구 막대 · 관계 종류 메뉴) · 100 ~ 117(안내 띠 #ban-*) · 225 ~ 240(#dict-cand · #dict-bk) · 295(NO_EDIT_ROLE) · 304(통합 옮김 토스트) ·
//   309 ~ 323(guard — 실행 시점 확인) · 428(undoAction) · 472(크기 경고) · 529(refGuard) · 561(redoFn) · 1483 ~ 1487(openCheck 게이트 A · aria-live) ·
//   1639 ~ 1648(setTool · hint) · 1704 ~ 1721(commitRename — 새 엔터티 · 이름 바꾸기) · 1860 ~ 1865(새 엔터티) · 1972(F2) · 2196 ~ 2203(보기 전환 · Alt+1/2/3) ·
//   2618 ~ 2627(drawGate · 다음 미매핑 · 점검 보기) · 2634 ~ 2655(안내 띠 접기 · 외 n건 · 자세히) · 2658(물리 메모) · 2684 ~ 2692(시스템 전체 ERD) ·
//   2841 ~ 2880(잠금 띠 · 조회 전용) · 3146 ~ 3170(보기 선택 · 새 보기 · 빈 보기) · 3333 ~ 3335(통합 미리보기 · 두 번 클릭) · assets/app.js 3488(트리 Alt+1/2).
//   동작 문장 docs/impl/trace/behaviors/model.json(BH-model-079 ~ 159), 권한 packages/rules PERMS(model.edit = modeler · biz, dict.request = modeler · biz · da).
// 데이터: 화면 · API로만(DB 직접 쓰기 없음). tadm이 시스템 · 영역(API), tmod가 엑셀 정의서 가져오기(API)로 엔터티, 사전 신청 · 확정 신청 · 승인은 API.
//   describe마다 자기 영역(고유 이름)을 만든다. collab · 가져오기 작업자는 이 파일이 띄우고 끈다.
// 구현이 기대와 다르면 시험은 실패로 남긴다(skip · fixme 없음). 예외: [PH-R02] 논리 변경 대기 띠 하나 — 제품에 기능이 없어 fixme(T-P3-030 · F-904).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { PERMS } from '../../packages/rules/src/perms';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, okRows, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { addEntity, liveItems, transactAtomic } from '../../packages/model-doc/src/index';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { ROLE_NAME, collabEnvProblem, startFixedCollab, testPassword } from '../scenarios/support';

const VIEW = { width: 1920, height: 1080 };
test.use({ trace: 'off', screenshot: 'only-on-failure', video: 'off', viewport: VIEW, actionTimeout: 15_000 });

let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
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
const apis: APIRequestContext[] = [];
// afterAll은 등록 순서대로 돈다 — collab · 작업자 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다
test.afterAll('collab · 작업자 끄기 · 컨텍스트 닫기', async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const a of apis.splice(0)) await a.dispose().catch(() => undefined);
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

// ── 목업 문구(근거 줄) ──
const EDIT_ROLES = (PERMS.find((p) => p.id === 'model.edit')?.roles ?? []).map((r) => ROLE_NAME[r]).join(' · ');
/** model.html 295 */
const NO_EDIT_ROLE = `모델 편집은 ${EDIT_ROLES} 역할만 할 수 있습니다`;
/** model.html 1644 ~ 1647 */
const HINT = {
  rel: '부모 엔터티를 클릭하세요 · Esc 취소',
  xor: '같은 부모에서 나간 관계선 2개를 차례로 클릭하세요 · Esc 취소',
  entity: '엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소',
  memo: '메모를 놓을 곳을 클릭하세요',
  name: '엔터티 이름을 입력하세요 · Enter 다음(식별자) · Esc 취소',
};
/** model.html 320 */
const SYS_RO = '시스템 전체 ERD는 조회 전용입니다 — 업무 영역으로 돌아가 편집하세요';
const ERP = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };

// ── 준비 도우미(API) ──
let keyN = 0;
const key = () => ({ 'idempotency-key': `g6b02-${Date.now()}-${keyN++}-${randomUUID().slice(0, 8)}` });
const acct = (id: string) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};
async function apiAs(baseURL: string, id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인(API)`).toBe(200);
  apis.push(ctx);
  return ctx;
}
/** 로그인한 1920×1080 화면(세션은 API 로그인 쿠키) */
async function pageAs(browser: Browser, baseURL: string, id: string, viewport = VIEW): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport });
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  const p = await ctx.newPage();
  track(p);
  return p;
}
async function json<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string, ok = [200, 201]): Promise<T> {
  const body = await r.text();
  expect(ok, `${what} — ${r.status()} ${body.slice(0, 300)}`).toContain(r.status());
  return JSON.parse(body) as T;
}
async function ensureSystem(adm: APIRequestContext, s: { code: string; name: string }): Promise<void> {
  const r = await adm.post('/api/v1/systems', { headers: key(), data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code } });
  expect([201, 409], `시스템 ${s.code} — ${await r.text()}`).toContain(r.status());
}
async function mkArea(adm: APIRequestContext, sys: string, name: string): Promise<string> {
  return (await json<{ id: string }>(await adm.post(`/api/v1/systems/${sys}/areas`, { headers: key(), data: { name, description: '', owner: null } }), `영역 ${name}`)).id;
}
/** 엑셀 정의서 가져오기(새 영역) — 반환 = 영역 id */
async function importArea(mod: APIRequestContext, name: string, rows: DefRow[]): Promise<string> {
  const up = await mod.post(`/api/v1/systems/${ERP.code}/model-imports`, {
    headers: key(),
    multipart: { target: 'new_area', areaName: name, file: { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
  });
  const { id } = await json<{ id: string }>(up, `가져오기 올리기 ${name}`, [202]);
  let b = { status: 'reading', rev: 0, areaId: null as string | null };
  await expect
    .poll(async () => {
      b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
      return b.status;
    }, { timeout: 180_000, message: `가져오기 ${name} 준비` })
    .toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  await json(await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } }), `가져오기 반영 ${name}`, [200]);
  b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
  expect(b.areaId, `가져오기로 만든 영역 ${name}`).toBeTruthy();
  return b.areaId!;
}
type Ver = { ver: number; rev: number; state: string };
async function versions(api: APIRequestContext, area: string): Promise<Ver[]> {
  return (await json<{ items: Ver[] }>(await api.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
}
/** 확정 신청(신청자 API) — s06과 같은 꼴: 저장 순번은 모르니 0, 409 frozenSeq면 그 순번으로 한 번 더 */
async function submitApi(api: APIRequestContext, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(api, area)).find((x) => x.state === 'edit');
    expect(v, '작업 버전(edit)').toBeTruthy();
    return api.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, { headers: key(), data: { expectedRev: v!.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await json<{ docId: string }>(r, `확정 신청 ${why}`, [201])).docId;
}
/** 결재선 끝까지 승인(단계 = da · biz · final) */
async function approveAll(baseURL: string, docId: string): Promise<void> {
  const who: Record<string, string> = { da: 'tda', biz: 'tbiz', final: 'town' };
  const ctx: Record<string, APIRequestContext> = {};
  for (let i = 0; i < 5; i++) {
    const any = ctx.tda ?? (ctx.tda = await apiAs(baseURL, 'tda'));
    const d = await json<{ step: string; rev: number }>(await any.get(`/api/v1/approvals/${docId}`), `문서 ${docId}`);
    if (d.step === 'done') return;
    const id = who[d.step];
    expect(id, `${docId} 모르는 단계 ${d.step}`).toBeTruthy();
    const a = ctx[id] ?? (ctx[id] = await apiAs(baseURL, id));
    await json(await a.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'G6B02 준비 승인' } }), `${docId} ${d.step} 승인`, [200]);
  }
  throw new Error(`${docId} 결재가 끝나지 않음`);
}
/** 단어 약어(사전 검색 API) */
async function wordAbbr(api: APIRequestContext, w: string): Promise<string | null> {
  const r = await json<{ items: Array<{ name: string; abbr: string; status: string }> }>(await api.get(`/api/v1/dictionary/search?kind=word&q=${encodeURIComponent(w)}&limit=20`), `단어 ${w}`);
  return r.items.find((x) => x.name === w && x.status === 'active')?.abbr ?? null;
}
/** 엔터티 용어 신청(tmod) — approve=true면 결재선 끝까지 */
async function requestEntityTerm(baseURL: string, mod: APIRequestContext, parts: string[], approve: boolean): Promise<{ name: string; abbr: string; doc: string }> {
  const abbrs: string[] = [];
  for (const w of parts) {
    const a = await wordAbbr(mod, w);
    expect(a, `준비: 단어 ‘${w}’가 사전(시드)에 있어야 함`).toBeTruthy();
    abbrs.push(a!);
  }
  const name = parts.join('');
  let abbr = abbrs.join('_');
  const send = () =>
    mod.post('/api/v1/approvals', {
      headers: key(),
      data: { type: 'dict', basket: `G6B02-${randomUUID()}`, title: `엔터티 용어 ${name}`, why: 'G6B02 엔터티 용어 준비', items: [{ key: randomUUID(), kind: 'entity-term', op: 'add', name, abbr, parts, after: { description: `${name} 시험용 엔터티 용어` } }] },
    });
  let r = await send();
  // 엔터티 접미 단어의 약어 규칙(검수 기준)은 서버 신청 검사가 알려 준다 — ‘단어 약어 조합 <약어>여야 함’이면 그 약어로 한 번 더(준비 데이터)
  if (r.status() === 400) {
    const m = /단어 약어 조합 ([A-Z0-9_]+)여야 함/.exec(await r.text());
    if (m) {
      abbr = m[1];
      r = await send();
    }
  }
  const made = await json<{ id: string }>(r, `엔터티 용어 ${name} 신청`);
  if (approve) await approveAll(baseURL, made.id);
  return { name, abbr, doc: made.id };
}
/** 테이블 n개(테이블마다 PK 하나) 정의서 행 */
const tables = (p: string, n: number, logical = (i: number) => `대형${i}`): DefRow[] =>
  Array.from({ length: n }, (_, i) => ({ table_name: `${p}_T${i}`, table_logical_name: logical(i), column_name: 'ID', column_logical_name: '아이디', data_type: 'NUMBER', length: '10', pk_yn: 'Y', required: 'Y' }) as DefRow);

// ── 화면 도우미 ──
const TB = '.cv-toolbar';
const toolBtn = (p: Page, name: '엔터티' | '관계' | '메모') => p.locator(`${TB} .tb[title^="${name}"]`);
const selBtn = (p: Page) => p.locator(`${TB} .tb[data-tool="select"]`);
const editTools = (p: Page) => p.locator(`${TB} .tb[data-edit]`);
const nodes = (p: Page) => p.locator('.react-flow__node-entity');
const node = (p: Page, name: string) => nodes(p).filter({ has: p.locator('.nh', { hasText: name }) });
const newNode = (p: Page) => p.locator('.react-flow__node-entity:has(.ren-in)');
const toast = (p: Page, t: string | RegExp) => p.locator('.toast').filter({ hasText: t }).last();
async function openModel(p: Page, area: string, q = ''): Promise<void> {
  await p.goto(`/model?area=${area}${q}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
async function cvBox(p: Page) {
  const b = await p.locator('#world').boundingBox();
  expect(b, '캔버스 영역').toBeTruthy();
  return b!;
}
/** 캔버스 빈 곳(오른쪽 아래 쪽) 화면 좌표 */
async function emptySpot(p: Page, fx = 0.7, fy = 0.7) {
  const b = await cvBox(p);
  return { x: Math.round(b.x + b.width * fx), y: Math.round(b.y + b.height * fy) };
}
const viewport = (p: Page) => p.locator('.react-flow__viewport').evaluate((e) => (e as HTMLElement).style.transform);
const nodePos = (l: Locator) => l.evaluate((e) => (e as HTMLElement).style.transform);
async function drag(p: Page, from: { x: number; y: number }, dx: number, dy: number): Promise<void> {
  await p.mouse.move(from.x, from.y);
  await p.mouse.down();
  await p.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 5 });
  await p.mouse.move(from.x + dx, from.y + dy, { steps: 5 });
  await p.mouse.up();
}
async function centerOf(l: Locator) {
  const b = await l.boundingBox();
  expect(b).toBeTruthy();
  return { x: b!.x + b!.width / 2, y: b!.y + b!.height / 2 };
}
/** 사용자가 누르는 지점(요소 가운데)에 실제 마우스 클릭 — 동작 가능 검사를 건너뛰는 force 클릭은 쓰지 않는다(조정자 수정 1 판정) */
async function clickAt(l: Locator, dbl = false): Promise<void> {
  const c = await centerOf(l);
  if (dbl) await l.page().mouse.dblclick(c.x, c.y);
  else await l.page().mouse.click(c.x, c.y);
}
/** 화면으로 새 엔터티 —엔터티 도구 → 빈 곳 클릭 → 이름 → Enter → 식별자 행은 Esc */
async function drawEntity(p: Page, name: string, at: { x: number; y: number }): Promise<void> {
  await toolBtn(p, '엔터티').click();
  await p.mouse.click(at.x, at.y);
  const inp = newNode(p).locator('.ren-in');
  await expect(inp, `새 엔터티 이름 칸(${name})`).toBeVisible();
  await inp.fill(name);
  await inp.press('Enter');
  await expect(node(p, name), `엔터티 ${name}`).toHaveCount(1);
  await p.keyboard.press('Escape');
}

let BASE = '';
let adm: APIRequestContext;
let mod: APIRequestContext;

test.beforeAll('collab · 가져오기 작업자 · 시스템(ERP · SCM)', async ({ baseURL }) => {
  test.setTimeout(240_000);
  BASE = baseURL!;
  const envProblem = collabEnvProblem();
  expect(envProblem, envProblem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  adm = await apiAs(BASE, 'tadm');
  mod = await apiAs(BASE, 'tmod');
  await ensureSystem(adm, ERP);
  await ensureSystem(adm, SCM);
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('사전 패널(PN-32) — [바구니에 담기] · [후보 등록]', () => {
  let area = '';
  test.beforeAll(async () => {
    area = await mkArea(adm, ERP.code, 'G6B02사전');
  });
  async function openDict(p: Page): Promise<void> {
    await openModel(p, area);
    await p.getByRole('tab', { name: '사전' }).click();
    await expect(p.locator('#dict-q')).toBeVisible();
  }

  test('[BH-model-081][BH-model-083][BH-model-084] tmod: 빈 검색창 → 안내 · 이미 사전에 있는 용어 · 새 용어 바구니 담기(이미 담김)', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tmod');
    await openDict(p);
    await p.locator('#dict-q').fill('');
    await p.locator('#dict-bk').click();
    await expect(toast(p, '담을 용어를 검색창에 입력하세요'), '081 — model.html 231').toBeVisible();
    // 083 — 시드 공통 용어 ‘부서명’(사전 검색 API로 있는지 먼저 확인)
    const has = await json<{ items: Array<{ name: string }> }>(await mod.get('/api/v1/dictionary/search?kind=term&q=부서명&limit=5'), '용어 부서명');
    expect(has.items.map((x) => x.name), '준비: 시드 용어 부서명').toContain('부서명');
    await p.locator('#dict-q').fill('부서명');
    await p.locator('#dict-bk').click();
    await expect.soft(toast(p, '‘부서명’은 이미 사전에 있습니다 — 끌어다 놓아 쓰세요'), '083 — model.html 233').toBeVisible();
    // 084 — 사전에 없는 새 용어: 바구니에 ‘추가’ 신청으로 담김 + [바구니 열기]
    // 구성 단어가 모두 시드에 있는 새 용어: 고객(CUST) · 관리(MNG) · 명(NM) — 분류어 ‘명’ 기준 도메인(model.html 234 ~ 239)
    const term = '고객관리명';
    await p.locator('#dict-q').fill(term);
    await p.locator('#dict-bk').click();
    // 목업 문구의 조사(를 · 은)는 받침에 따라 을/를 · 은/는 — 둘 다 받는다
    const t = toast(p, new RegExp(`‘${term}’[을를] 바구니에 담았습니다`));
    await expect(t, '084 — 담음 토스트').toBeVisible();
    await expect(t, '084 — 바구니 건수').toContainText(/바구니 \d+건/);
    await p.locator('#dict-bk').click();
    await expect(toast(p, new RegExp(`‘${term}’[은는] 이미 바구니에 있습니다`)), '084 — 이미 바구니에 있음').toBeVisible();
    // [바구니 열기] → 사전 화면 바구니: 그 행 = 용어 ‘추가’ 신청 · 약어 CUST_MNG_NM · 도메인 명V<n>
    const open = t.getByRole('button', { name: '바구니 열기' }).or(t.getByRole('link', { name: '바구니 열기' }));
    await expect(open, '084 — [바구니 열기]').toBeVisible();
    await open.click();
    await expect(p, '084 — 사전 화면 바구니로 이동').toHaveURL(/\/dictionary\?.*basket=1/);
    const row = p.locator('tr, [role="row"], li').filter({ hasText: term }).first();
    await expect(row, '084 — 바구니에 그 용어 행').toBeVisible({ timeout: 15_000 });
    // ‘추가’ 신청(저장 값)은 바구니 행에 ‘신규 · <종류>’로 표시한다(목업 dictionary.html 507 — R(i, `신규 · ${KN(it)}`))
    await expect.soft(row, '084 — 신청 유형 ‘추가’ = 표시 ‘신규 · 용어’').toContainText('신규 · 용어');
    await expect.soft(row, '084 — 분해한 약어').toContainText('CUST_MNG_NM');
    await expect.soft(row, '084 — 분류어(명) 기준 도메인').toContainText(/명V\d+/);
  });

  test('[BH-model-082] taud(dict.request 없음): [바구니에 담기] → ‘사전 신청 권한이 없습니다 — [후보 등록]을 쓰세요’', async ({ browser }) => {
    expect(PERMS.find((x) => x.id === 'dict.request')?.roles, '권한표: 감리는 dict.request 없음').not.toContain('auditor');
    const p = await pageAs(browser, BASE, 'taud');
    await openDict(p);
    await p.locator('#dict-q').fill('부서시험명');
    await p.locator('#dict-bk').click();
    await expect(toast(p, '사전 신청 권한이 없습니다 — [후보 등록]을 쓰세요'), '082 — model.html 232').toBeVisible();
  });

  test('[BH-model-079] tview · taud(편집 권한 없음): [후보 등록] → 등록하지 않고 편집 불가 이유 토스트', async ({ browser }) => {
    for (const id of ['tview', 'taud']) {
      const p = await pageAs(browser, BASE, id);
      await openDict(p);
      await p.locator('#dict-q').fill('시험후보단어');
      await expect(p.locator('#dict-cand'), `079 ${id} [후보 등록] 버튼`).toBeVisible();
      // 목업 223: 버튼은 눌리고(guard) 이유 토스트 — 흐리게(aria-disabled)여도 사용자가 누르는 그대로 좌표 클릭
      await clickAt(p.locator('#dict-cand'));
      // model.html 223 · 316: 조회 전용이면 guard() — NO_EDIT_ROLE(역할 없음) 또는 담당 밖 문구, 후보 등록 토스트는 없음
      await expect(toast(p, NO_EDIT_ROLE), `079 ${id} 편집 불가 이유`).toBeVisible();
      await expect(p.locator('.toast').filter({ hasText: '단어 후보로 등록했습니다' }), `079 ${id} 등록하지 않음`).toHaveCount(0);
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('도구 막대 — 도구 · 관계 종류 · 보기 · 논리/물리/통합(tmod · 편집 가능)', () => {
  let area = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    area = await importArea(mod, 'G6B02도구', okRows('G6B02T'));
    p = await pageAs(browser, BASE, 'tmod');
  });

  test('[BH-model-087][BH-model-088][BH-model-093] [엔터티] · E · [메모] · M · [선택] · V — 켜짐 · 안내 · 캔버스 포커스 · 풀림', async () => {
    await openModel(p, area);
    await toolBtn(p, '엔터티').click();
    await expect(toolBtn(p, '엔터티'), '088 엔터티 도구 켜짐').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#hint'), '088 안내').toHaveText(HINT.entity);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id), { message: '088 포커스가 캔버스로' }).toBe('cv');
    await p.keyboard.press('v');
    await expect(selBtn(p), '087 V — 선택 도구').toHaveAttribute('aria-pressed', 'true');
    await expect(toolBtn(p, '엔터티'), '087 다른 도구 풀림').toHaveAttribute('aria-pressed', 'false');
    await expect(p.locator('#hint'), '087 안내 풀림').toBeHidden();
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await expect(toolBtn(p, '엔터티'), '088 E 키').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#hint')).toHaveText(HINT.entity);
    await toolBtn(p, '메모').click();
    await expect(toolBtn(p, '메모'), '093 메모 도구').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#hint'), '093 안내').toHaveText(HINT.memo);
    await selBtn(p).click();
    await expect(selBtn(p), '087 [선택] 클릭').toHaveAttribute('aria-pressed', 'true');
    await expect(toolBtn(p, '메모')).toHaveAttribute('aria-pressed', 'false');
    await p.locator('#cv').focus();
    await p.keyboard.press('m');
    await expect(toolBtn(p, '메모'), '093 M 키').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#hint')).toHaveText(HINT.memo);
    // 관계 메뉴가 열린 채 V → 메뉴도 풀림(model.html 1641)
    await p.locator('#cv').focus();
    await p.keyboard.press('r');
    await expect(p.locator('#relmenu'), '087 준비 — 관계 종류 메뉴 열림').toBeVisible();
    await p.locator('#cv').focus();
    await p.keyboard.press('v');
    await expect(p.locator('#relmenu'), '087 관계 종류 메뉴 풀림').toBeHidden();
    await expect(toolBtn(p, '관계')).toHaveAttribute('aria-pressed', 'false');
  });

  test('[BH-model-089][BH-model-090][BH-model-091] [관계] · R — 종류 메뉴 열림/닫힘 · 종류 고르기', async () => {
    await openModel(p, area);
    await p.locator('#cv').focus();
    await p.keyboard.press('r');
    await expect(toolBtn(p, '관계'), '089 관계 도구 켜짐').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#relmenu'), '089 관계 종류 메뉴 열림').toBeVisible();
    await expect(p.locator('#hint'), '089 안내').toHaveText(HINT.rel);
    await toolBtn(p, '관계').click();
    await expect(p.locator('#relmenu'), '090 다시 클릭 — 닫힘').toBeHidden();
    await expect(toolBtn(p, '관계'), '090 관계 도구 유지').toHaveAttribute('aria-pressed', 'true');
    await toolBtn(p, '관계').click();
    await expect(p.locator('#relmenu'), '090 다시 클릭 — 열림').toBeVisible();
    for (const [label, txt] of [['1:N 식별', '1:N 식별'], ['1:1', '1:1'], ['M:N', 'M:N'], ['1:N 비식별', '1:N 비식별']] as const) {
      if (!(await p.locator('#relmenu').isVisible())) await toolBtn(p, '관계').click();
      const item = p.locator('#relmenu').getByText(label, { exact: false }).first();
      await item.click();
      await expect(p.locator('#reltype'), `091 버튼 글자 ${txt}`).toHaveText(txt);
      await expect(toolBtn(p, '관계'), `091 관계 도구 유지(${txt})`).toHaveAttribute('aria-pressed', 'true');
      await toolBtn(p, '관계').click();
      await expect(p.locator('#relmenu')).toBeVisible();
      const on = p.locator('#relmenu .mi.on, #relmenu [aria-checked="true"]');
      await expect(on, `091 고른 항목이 켜짐(${txt})`).toContainText(txt);
      await toolBtn(p, '관계').click();
    }
  });

  test('[BH-model-092] 관계 종류 메뉴 ‘배타 관계 묶기’ → 배타 도구 · 안내', async () => {
    await openModel(p, area);
    await p.locator('#cv').focus();
    await p.keyboard.press('r');
    await expect(p.locator('#relmenu')).toBeVisible();
    await p.locator('#relmenu').getByText('배타 관계 묶기').click();
    await expect(p.locator('#hint'), '092 배타 도구 안내(model.html 1645)').toHaveText(HINT.xor);
    await expect(toolBtn(p, '관계'), '092 배타 도구 = 관계 버튼 켜짐(model.html 1642)').toHaveAttribute('aria-pressed', 'true');
    await p.keyboard.press('Escape');
  });

  test('[BH-model-098] [표] → 표 보기 열림 · [다이어그램] → 닫힘 · 눌린 상태가 바뀜', async () => {
    await openModel(p, area);
    const erd = p.locator('#vw button[data-v="erd"]'), grid = p.locator('#b-grid');
    await grid.click();
    await expect(grid, '098 [표] 눌림').toHaveAttribute('aria-pressed', 'true');
    await expect(erd).toHaveAttribute('aria-pressed', 'false');
    await expect(p.locator('#grid'), '098 표 보기 열림').toBeVisible();
    await erd.click();
    await expect(erd, '098 [다이어그램] 눌림').toHaveAttribute('aria-pressed', 'true');
    await expect(grid).toHaveAttribute('aria-pressed', 'false');
    await expect(p.locator('#grid'), '098 표 보기 닫힘').toBeHidden();
  });

  test('[BH-model-102] [통합] · Alt+3 → 게이트 창 없이 통합 — 속성 한 줄 ‘논리명 │ 물리명 │ 타입’ · 논리 배치를 가로 · 세로로 펼침 · 토스트 · 범례', async () => {
    await openModel(p, area);
    const lp = (v: string) => p.locator(`#lp button[data-v="${v}"]`);
    if ((await lp('L').getAttribute('aria-pressed')) !== 'true') await lp('L').click();
    // 논리 배치(흐름 좌표)에서 두 엔터티 사이 간격
    const flowXY = async (name: string) => {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(await nodePos(node(p, name).first()));
      expect(m, `${name} 위치 읽기`).toBeTruthy();
      return { x: Number(m![1]), y: Number(m![2]) };
    };
    const [d0, e0] = [await flowXY('부서'), await flowXY('사원')];
    await p.locator('#cv').focus();
    await p.keyboard.press('Alt+3');
    await expect(lp('A'), '102 통합 눌림').toHaveAttribute('aria-pressed', 'true');
    await expect(toast(p, '논리 · 물리 통합를 함께 봅니다 · 배치는 논리 배치를 펼쳐 보여 줍니다'), '102 토스트(model.html 2199)').toBeVisible();
    await expect(p.locator('#pn-check'), '102 게이트 A 창 없음').toBeHidden();
    // 세 필드 한 줄(model.html 2190 ~ 2199) — 값이 알려진 속성: 부서코드 · DEPT_CD · 타입(가져온 정의서는 타입이 비어 ‘—’일 수 있음)
    // 목업 model.html 600: 한 줄은 칸 세 개(.n 논리명 · .pp 물리명 · 타입 — 타입이 없으면 ‘— 타입 미정’), ‘│’는 범례(131) 표기일 뿐 행 글자가 아니다
    const r102 = node(p, '부서').first().locator('.ar').filter({ has: p.locator('.n', { hasText: /^부서코드$/ }) });
    await expect.soft(r102, '102 한 줄 — 부서코드 행 하나').toHaveCount(1);
    await expect.soft(r102.locator('.n'), '102 한 줄 ① 논리명').toHaveText('부서코드');
    await expect.soft(r102.locator('.pp'), '102 한 줄 ② 물리명').toHaveText('DEPT_CD');
    await expect.soft(r102.locator('.p'), '102 한 줄 ③ 타입(없으면 ‘— 타입 미정’ — model.html 600)').toHaveText(/^(VARCHAR2\(10\)|— 타입 미정)$/);
    // 논리 배치를 펼침(model.html 299 ~ 301 — 통합 위치 = 논리 위치 × SX · SY)
    const [d1, e1] = [await flowXY('부서'), await flowXY('사원')];
    const dx0 = Math.abs(e0.x - d0.x), dy0 = Math.abs(e0.y - d0.y), dx1 = Math.abs(e1.x - d1.x), dy1 = Math.abs(e1.y - d1.y);
    expect(dx0 + dy0, '102 준비 — 두 엔터티가 떨어져 있음').toBeGreaterThan(0);
    if (dx0 > 0) expect.soft(dx1, `102 가로로 펼침(논리 ${dx0} → 통합 ${dx1})`).toBeGreaterThan(dx0);
    if (dy0 > 0) expect.soft(dy1, `102 세로로 펼침(논리 ${dy0} → 통합 ${dy1})`).toBeGreaterThan(dy0);
    await p.locator('#lg-open').click();
    await expect.soft(p.locator('#cv-legend'), '102 범례에 통합 줄').toContainText('통합');
    await p.locator('#lg-open').click();
  });

  test('[BH-model-099] [논리] · Alt+1 → 논리 캔버스 · 선택한 엔터티 제자리 · 토스트 · 마지막 보기 기억', async () => {
    await openModel(p, area);
    const lp = (v: string) => p.locator(`#lp button[data-v="${v}"]`);
    if ((await lp('A').getAttribute('aria-pressed')) !== 'true') await lp('A').click();
    // 099 — 선택한 엔터티가 제자리 · 토스트 · 기억(엔터티 선택은 실제 사용자 지점 클릭 — 137 결함이면 여기서 실패)
    await expect(lp('A')).toHaveAttribute('aria-pressed', 'true');
    // 통합은 논리 배치를 펼쳐 그린다 — 앞 시험이 남긴 화면 위치에 따라 엔터티가 보이는 범위 밖(트리 밑)에 놓일 수 있어, 누르기 전에 [맞춤]으로 화면 안에 둔다(시험 준비)
    await p.locator('#zfit').click();
    await expect(node(p, '부서').first()).toBeInViewport();
    await clickAt(node(p, '부서').first().locator('.nh'));
    await expect(node(p, '부서').first().locator('.node'), '099 준비 — 엔터티 선택').toHaveClass(/sel/);
    const before = await centerOf(node(p, '부서').first());
    await p.locator('#cv').focus();
    await p.keyboard.press('Alt+1');
    await expect(lp('L'), '099 논리 눌림').toHaveAttribute('aria-pressed', 'true');
    await expect(toast(p, /^논리 캔버스$/), '099 토스트 ‘논리 캔버스’').toBeVisible();
    await p.waitForTimeout(400);
    const after = await centerOf(node(p, '부서').first());
    expect(Math.abs(after.x - before.x) + Math.abs(after.y - before.y), '099 선택한 엔터티가 제자리(±30px)').toBeLessThan(30);
    // 기억: 통합으로 바꾼 뒤 새로 열면 통합, 논리로 바꾼 뒤 새로 열면 논리
    await lp('A').click();
    await openModel(p, area);
    await expect(lp('A'), '099 마지막 보기 기억(통합)').toHaveAttribute('aria-pressed', 'true');
    await lp('L').click();
    await expect(toast(p, /^논리 캔버스$/), '099 [논리] 클릭 토스트').toBeVisible();
    await openModel(p, area);
    await expect(lp('L'), '099 마지막 보기 기억(논리)').toHaveAttribute('aria-pressed', 'true');
  });

  test('[BH-model-103] Alt+1/2/3 — 입력 칸 · 시스템 전체 ERD에서는 지금과 다른 보기 키를 눌러도 보기 · 게이트 패널 그대로', async () => {
    // 이 영역은 가져온 속성이 ‘타입 미정’이라 게이트 A 경고가 있다 — Alt+2가 새면 게이트 패널이 열린다(model.html 2201 ~ 2204)
    await openModel(p, area);
    const lp = (v: string) => p.locator(`#lp button[data-v="${v}"]`);
    const same = async (want: 'L' | 'A', label: string) => {
      await expect(lp(want), `${label} — 보기 그대로(${want})`).toHaveAttribute('aria-pressed', 'true');
      for (const v of ['L', 'P', 'A'].filter((x) => x !== want)) await expect(lp(v), `${label} — ${v} 아님`).toHaveAttribute('aria-pressed', 'false');
      await expect(p.locator('#pn-check'), `${label} — 게이트 패널 열리지 않음`).toBeHidden();
    };
    if ((await lp('L').getAttribute('aria-pressed')) !== 'true') await lp('L').click();
    // ① 논리 + 입력 칸: Alt+2 · Alt+3
    await p.getByRole('tab', { name: '사전' }).click();
    await p.locator('#dict-q').focus();
    for (const k of ['Alt+2', 'Alt+3']) {
      await p.keyboard.press(k);
      await same('L', `103 입력 칸(논리) ${k}`);
    }
    // ② 통합 + 입력 칸: Alt+1 · Alt+2
    await lp('A').click();
    await expect(lp('A')).toHaveAttribute('aria-pressed', 'true');
    await p.locator('#dict-q').focus();
    for (const k of ['Alt+1', 'Alt+2']) {
      await p.keyboard.press(k);
      await same('A', `103 입력 칸(통합) ${k}`);
    }
    // ③ 통합 + 시스템 전체 ERD: Alt+1 · Alt+2
    await p.getByRole('tab', { name: '모델' }).click();
    await p.locator('#b-sys').click();
    await expect(p.locator('#sysview')).toBeVisible();
    for (const k of ['Alt+1', 'Alt+2']) {
      await p.keyboard.press(k);
      await same('A', `103 시스템 전체 ERD(통합) ${k}`);
    }
    await p.locator('#b-sys').click();
    // ④ 논리 + 시스템 전체 ERD: Alt+2 · Alt+3
    await lp('L').click();
    await expect(lp('L')).toHaveAttribute('aria-pressed', 'true');
    await p.locator('#b-sys').click();
    await expect(p.locator('#sysview')).toBeVisible();
    for (const k of ['Alt+2', 'Alt+3']) {
      await p.keyboard.press(k);
      await same('L', `103 시스템 전체 ERD(논리) ${k}`);
    }
    await p.locator('#b-sys').click();
  });

  test('[BH-model-131] 물리 — 경고 없는 영역(엔터티 없음 = 점검할 것 없음)은 바로 물리 · 성공 띠 ‘게이트 A · 통과’', async () => {
    // 가져온 정의서는 속성 타입이 ‘타입 미정’으로 들어와 경고가 생긴다 — 경고 0을 만들 수 있는 빈 영역으로 본다
    const empty = await mkArea(adm, ERP.code, 'G6B02게이트통과');
    await openModel(p, empty);
    await p.locator('#lp button[data-v="P"]').click();
    await expect(p.locator('#lp button[data-v="P"]'), '131 물리 보기(경고 없으면 바로)').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#ban-gate'), '131 성공 띠(model.html 2620)').toContainText('게이트 A · 통과 — 물리 반영 전 점검에서 남은 경고가 없습니다.');
    await expect(p.locator('#ban-gate'), '131 성공 띠 색').toHaveClass(/success/);
    await p.locator('#lp button[data-v="L"]').click();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('게이트 A · 다음 미매핑 · 물리 메모(tmod)', () => {
  let area = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    area = await mkArea(adm, ERP.code, 'G6B02게이트');
    p = await pageAs(browser, BASE, 'tmod');
  });

  test('[BH-model-100][BH-model-131][BH-model-134][BH-model-132][BH-model-133][PH-R02] 처음 [물리] — 게이트 A 창 · [경고 확인 후 계속] · 경고 띠 · [점검 보기] · 통합 [다음 미매핑으로] · 물리 메모', async () => {
    // PH-R02 덮는 범위(T-P3-030 수정 1 · D-094 5): 게이트 A — 미매핑 · 타입 미정 경고와 그 수(창 · aria-live · 경고 띠)만.
    //   ‘논리 → 물리 변경 로그’(model.html 109 #ban-sync · 2631 ~ 2640)는 아래 fixme 시험 [PH-R02] 논리 변경 대기 띠가 맡는다(F-904).
    await openModel(p, area);
    // 미매핑(물리명 · 타입 없음) 엔터티 둘 — 화면으로 그림(사전에 없는 이름)
    await drawEntity(p, '게이트점검가', await emptySpot(p, 0.3, 0.4));
    await drawEntity(p, '게이트점검나', await emptySpot(p, 0.6, 0.4));
    await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
    // 100 — 처음 물리: 바로 바꾸지 않고 모델 검증 패널 + [경고 확인 후 계속] 포커스 + aria-live
    await p.locator('#lp button[data-v="P"]').click();
    await expect(p.locator('#lp button[data-v="L"]'), '100 바로 바꾸지 않음').toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#pn-check'), '100 ‘모델 검증’ 패널').toBeVisible();
    await expect(p.locator('#gate-go'), '100 [경고 확인 후 계속]').toHaveText('경고 확인 후 계속');
    await expect(p.locator('#gate-go'), '100 초점').toBeFocused();
    await expect(p.locator('#pn-check [aria-live]').filter({ hasText: '게이트 A' }).first(), '100 aria-live 안내(model.html 1487)').toHaveText(
      /^물리 반영 전 점검\(게이트 A\) — 경고 \d+건\. \[경고 확인 후 계속\]을 누르면 물리 모델이 열립니다$/,
    );
    // 패널이 열린 채 다시 [물리] — 초점이 다시 [경고 확인 후 계속]
    await p.locator('#lp button[data-v="P"]').click();
    await expect(p.locator('#gate-go'), '100 패널이 이미 열려 있어도 초점').toBeFocused();
    await p.locator('#gate-go').click();
    await expect(p.locator('#lp button[data-v="P"]'), '100 계속 → 물리').toHaveAttribute('aria-pressed', 'true');
    // 131 — 물리: 경고 띠
    await expect(p.locator('#ban-gate'), '131 경고 띠(model.html 2620)').toContainText(/게이트 A · 경고 \d+ — 미매핑 \d+ · 타입 미정 \d+\. 진행은 막지 않습니다\./);
    await expect(p.locator('#ban-gate')).toHaveClass(/warning/);
    // 134 — [점검 보기]: 물리에서는 ‘경고 확인 후 계속’
    await p.locator('#b-gate').click();
    await expect(p.locator('#pn-check'), '134 모델 검증 패널').toBeVisible();
    await expect(p.locator('#gate-go'), '134 물리 — 버튼 글자').toHaveText('경고 확인 후 계속');
    // 물리 메모 하나(133 준비) — 메모 도구 → 빈 곳 클릭 → 글
    await toolBtn(p, '메모').click();
    const spot = await emptySpot(p, 0.5, 0.8);
    await p.mouse.click(spot.x, spot.y);
    const ta = p.locator('.memo textarea').last();
    await expect(ta, '133 준비 — 물리 메모').toBeVisible();
    await ta.fill('물리메모G6B02');
    await ta.press('Escape');
    await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
    // 통합 — 띠 문구 · [점검 보기] 글자 · [다음 미매핑으로] · [물리 메모 n]
    await p.locator('#lp button[data-v="A"]').click();
    await expect(p.locator('#lp button[data-v="A"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(p.locator('#ban-gate'), '131 통합 띠').toContainText('[다음 미매핑으로]로 차례로 보세요.');
    await p.locator('#b-gate').click();
    await expect(p.locator('#gate-go'), '134 통합 — ‘물리 보기로 열기’').toHaveText('물리 보기로 열기');
    await expect(p.locator('#b-nextum'), '132 [다음 미매핑으로] 보임(통합)').toBeVisible();
    await p.locator('#b-nextum').click();
    const t1 = toast(p, /^‘게이트점검(가|나)’ — 미매핑 \d+개 · 1\/2$/);
    await expect(t1, '132 첫 미매핑(위→아래, 왼→오른쪽)').toBeVisible();
    await expect(t1, '132 같은 높이면 왼쪽 먼저').toContainText('게이트점검가');
    await expect(node(p, '게이트점검가').locator('.node'), '132 선택').toHaveClass(/sel/);
    await p.locator('#b-nextum').click();
    await expect(toast(p, /^‘게이트점검나’ — 미매핑 \d+개 · 2\/2$/), '132 다음').toBeVisible();
    await p.locator('#b-nextum').click();
    await expect(toast(p, /^‘게이트점검가’ — 미매핑 \d+개 · 1\/2$/), '132 끝나면 처음으로').toBeVisible();
    // 133 — 통합 + 물리 메모 → 띠 버튼, 누르면 물리
    await expect(p.locator('#b-pmemo'), '133 [물리 메모 1 — 물리에서 보기]').toHaveText('물리 메모 1 — 물리에서 보기');
    await p.locator('#b-pmemo').click();
    await expect(p.locator('#lp button[data-v="P"]'), '133 물리 보기로 전환').toHaveAttribute('aria-pressed', 'true');
    // 물리에서는 [다음 미매핑으로] 숨김
    await expect(p.locator('#b-nextum'), '132 통합에서만 보임').toBeHidden();
    await p.locator('#lp button[data-v="L"]').click();
  });

  // PH-R02 ‘논리 → 물리 변경 로그’ — 목업 model.html 109(#ban-sync · [변경 보기] · [물리에 반영]) · 2631 ~ 2640(drawSync · syncApply).
  // 제품에 논리 변경 대기 띠가 없다 — 20-priority.md 58(PH-R02) · g6b-ledger.md 233(G6B16 PH-R02 → P3 ‘논리 변경 대기 띠’, D-071 4) 보류.
  test('[PH-R02] 논리 → 물리 변경 로그 — 물리를 연 뒤 논리에서 바꾸면 ‘논리 변경 n건 대기’ 띠 · [물리에 반영] → 토스트 · 띠 사라짐', async () => {
    await openModel(p, area);
    // 앞 시험에서 게이트 A를 지나 물리를 한 번 열었다(물리 기준 = 그때 모델). 논리에서 엔터티 하나를 더 그린다.
    await p.locator('#lp button[data-v="L"]').click();
    await drawEntity(p, '게이트변경로그', await emptySpot(p, 0.45, 0.6));
    await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
    // 논리 보기에서는 띠가 없다(drawSync — mode === 'L'이면 빈 목록)
    await expect(p.locator('#ban-sync'), '논리 보기 — 띠 없음').toBeHidden();
    await p.locator('#lp button[data-v="P"]').click();
    // 화면을 다시 열었으므로 게이트 A(미매핑 경고)를 한 번 지난다
    await p.locator('#gate-go').click();
    await expect(p.locator('#lp button[data-v="P"]')).toHaveAttribute('aria-pressed', 'true');
    const band = p.locator('#ban-sync');
    await expect(band, '물리 — 논리 변경 대기 띠').toBeVisible();
    await expect(band).toContainText(/^논리 변경 1건 대기 — 물리에 자동 반영하지 않습니다\(엔터티 1\)\. 반영 전에는 확정 신청이 막힙니다\./);
    await expect(band.getByRole('button', { name: '변경 보기', exact: true })).toBeVisible();
    await band.getByRole('button', { name: '물리에 반영', exact: true }).click();
    await expect(toast(p, '논리 변경 1건을 물리에 반영했습니다 — 물리 보기 · DDL이 지금 논리 모델과 같습니다'), '반영 토스트').toBeVisible();
    await expect(band, '반영 뒤 띠 사라짐').toBeHidden();
    await p.locator('#lp button[data-v="L"]').click();
  });

  test('[BH-model-132] 미매핑이 없는 통합 — [다음 미매핑으로] → ‘미매핑 항목이 없습니다’', async ({ browser }) => {
    const a2 = await mkArea(adm, ERP.code, 'G6B02매핑끝');
    const q = await pageAs(browser, BASE, 'tmod');
    await openModel(q, a2);
    await q.locator('#lp button[data-v="A"]').click();
    await expect(q.locator('#lp button[data-v="A"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(q.locator('#ban-gate'), '131 통합 · 경고 없음 → 성공 띠').toContainText('게이트 A · 통과');
    const nx = q.locator('#b-nextum');
    if (await nx.isVisible()) {
      await nx.click();
      await expect(toast(q, '미매핑 항목이 없습니다'), '132 없음').toBeVisible();
    } else {
      // 목업 2618 ~ 2625: 버튼은 통합에서 보이고(경고 0이어도) 누르면 ‘미매핑 항목이 없습니다’
      await expect(nx, '132 통합에서 [다음 미매핑으로] 보임(경고 0)').toBeVisible();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('시스템 전체 ERD(tmod)', () => {
  let areaA = '', areaB = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    areaA = await importArea(mod, 'G6B02전체가', okRows('G6B02S'));
    areaB = await mkArea(adm, ERP.code, 'G6B02전체나');
    p = await pageAs(browser, BASE, 'tmod');
  });

  const treeItem = (name: string) => p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: name }).first();
  /** 모든 카드(.grp)가 시스템 전체 보기 안에 들어와 있는지(전체 맞춤) */
  const allCardsInside = async () => {
    const box = (await p.locator('#sysview').boundingBox())!;
    const cards = await p.locator('#sysview .sys-area, #sysview .sys-common').evaluateAll((xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    return cards.length > 0 && cards.every(([l, t, r, b]) => l >= box.x - 1 && t >= box.y - 1 && r <= box.x + box.width + 1 && b <= box.y + box.height + 1);
  };

  test('[BH-model-108] [시스템 전체] — 들어가기 전 켠 도구 · 선택이 풀림 · 띠 · 영역 카드 · 공통 카드 · 범례 · 카드 전체 맞춤 · 다시 누르면 복귀', async () => {
    await openModel(p, areaA);
    // 들어가기 전: 트리에서 엔터티 선택 · 엔터티 도구 켬(model.html 2684 ~ 2687 — 진입 때 선택 · 도구 · 표 보기를 푼다)
    await treeItem('부서').click();
    await expect(node(p, '부서').first().locator('.node'), '108 준비 — 엔터티 선택').toHaveClass(/sel/);
    await toolBtn(p, '엔터티').click();
    await expect(toolBtn(p, '엔터티'), '108 준비 — 엔터티 도구 켜짐').toHaveAttribute('aria-pressed', 'true');
    await p.locator('#b-sys').click();
    const sv = p.locator('#sysview');
    await expect(sv, '108 영역 묶음 보기').toBeVisible();
    await expect(toolBtn(p, '엔터티'), '108 도구 풀림').toHaveAttribute('aria-pressed', 'false');
    await expect(selBtn(p), '108 선택 도구로').toHaveAttribute('aria-pressed', 'true');
    await expect.poll(allCardsInside, { message: '108 카드 전체 맞춤(모든 카드가 보이는 범위 안)' }).toBe(true);
    await expect.soft(sv.locator('.sys-ban, #sys-ban').first(), '108 띠(model.html 2688)').toContainText(`시스템 전체 ERD · 조회 전용 — ${ERP.name}의 모든 업무 영역.`);
    const cardA = sv.locator('.sys-area').filter({ hasText: 'G6B02전체가' });
    await expect(cardA, '108 지금 영역 배지').toContainText('지금 영역');
    // 카드 요약 글 전체를 정확히 비교 — ‘엔터티 20’ 등이 통과하지 않게(TP3024-03 · D-091)
    await expect(cardA.locator('.caption'), '108 엔터티 수 · 미준수 수 · 상태(model.html 2713)').toHaveText(/^엔터티 2 · 미준수 \d+ · v1 작업 중$/);
    const cardB = sv.locator('.sys-area').filter({ hasText: 'G6B02전체나' });
    await expect(cardB.locator('.caption'), '108 다른 영역 카드 엔터티 수 · 미준수 수 · 상태').toHaveText(/^엔터티 0 · 미준수 0 · v1 작업 중$/);
    await expect.soft(sv.locator('.sys-common'), '108 공통 카드').toBeVisible();
    await p.locator('#lg-open').click();
    await expect.soft(p.locator('#cv-legend'), '108 범례 ‘영역 묶음 보기 …’').toContainText('영역 묶음 보기');
    await p.locator('#lg-open').click();
    // 다시 누르면 캔버스로 — 선택은 풀린 채
    await p.locator('#b-sys').click();
    await expect(sv, '108 다시 누르면 복귀').toBeHidden();
    await expect(node(p, '부서').first(), '108 캔버스 복귀').toBeVisible();
    await expect(node(p, '부서').first().locator('.node'), '108 선택 풀림').not.toHaveClass(/sel/);
  });

  // 영역 카드 미준수 수(model.html 2713 compOf(mo).bad)
  test('[BH-model-108] [시스템 전체] 영역 카드 ‘엔터티 n · 미준수 n · 상태’ — 지금 영역은 준수율 막대와 같은 수', async () => {
    await openModel(p, areaA);
    const bad = await p.locator('#c-bad').innerText();
    await p.locator('#b-sys').click();
    await expect(p.locator('#sysview .sys-area').filter({ hasText: 'G6B02전체가' }).locator('.caption'), '108 막대와 같은 수').toHaveText(`엔터티 2 · 미준수 ${bad} · v1 작업 중`);
    const sv = p.locator('#sysview');
    await expect(sv.locator('.sys-area').filter({ hasText: 'G6B02전체가' }), '108 엔터티 수 · 미준수 수 · 상태').toContainText(/엔터티 2 · 미준수 \d+ · v1 작업 중/);
    await expect(sv.locator('.sys-area').filter({ hasText: 'G6B02전체나' }), '108 다른 영역 카드').toContainText(/엔터티 0 · 미준수 \d+ · v1 작업 중/);
    await p.locator('#b-sys').click();
  });

  test('[BH-model-108] [표] 보기를 연 채 [시스템 전체] → 표 보기가 풀림', async () => {
    await openModel(p, areaA);
    await p.locator('#b-grid').click();
    await expect(p.locator('#grid')).toBeVisible();
    // 목업 model.css 162: 표 보기에서는 도구 막대에 [다이어그램 | 표]만 남는다 — [시스템 전체]는 숨김
    await expect(p.locator('#b-sys'), '108 표 보기에서 [시스템 전체] 숨김').toBeHidden();
    // 숨은 단추를 코드가 누르는 경로(목업 model.html 1776 참조 가져오기 · 3376 ?sys=1)도 표 보기를 푼다 — 클릭 사건을 직접 보낸다
    await p.locator('#b-sys').dispatchEvent('click');
    await expect(p.locator('#sysview'), '108 영역 묶음 보기').toBeVisible();
    await expect(p.locator('#grid'), '108 표 보기 풀림').toBeHidden();
    await expect(p.locator('#b-grid'), '108 [표] 눌림 풀림').toHaveAttribute('aria-pressed', 'false');
  });

  test('[BH-model-112] 시스템 전체 ERD — 편집 키 · 트리에서 끌어 놓기 → 조회 전용 토스트 · 모델 바뀌지 않음', async () => {
    await openModel(p, areaA);
    await expect(nodes(p)).toHaveCount(2);
    await p.locator('#b-sys').click();
    const sv = p.locator('#sysview');
    await expect(sv).toBeVisible();
    await p.keyboard.press('e');
    await expect(toast(p, SYS_RO), '112 편집 키 → 조회 전용 토스트(model.html 320)').toBeVisible();
    await expect(toolBtn(p, '엔터티'), '112 편집 키 — 도구 켜지지 않음').toHaveAttribute('aria-pressed', 'false');
    // 트리 항목을 시스템 전체 보기에 실제로 끌어 놓기(model.html 1992 — ‘시스템 전체 ERD는 조회 전용입니다’)
    const before = await p.locator('.toast').filter({ hasText: SYS_RO }).count();
    await treeItem('부서').dragTo(sv, { targetPosition: { x: 400, y: 400 } });
    const dropToast = p.locator('.toast').filter({ hasText: '시스템 전체 ERD는 조회 전용입니다' }).filter({ hasNotText: '업무 영역으로 돌아가' });
    await expect(dropToast.last(), '112 끌어 놓기 → 전용 토스트').toBeVisible();
    expect(await p.locator('.toast').filter({ hasText: SYS_RO }).count(), '112 끌어 놓기는 편집 키 문구가 아님').toBeLessThanOrEqual(before);
    await p.locator('#b-sys').click();
    await expect(sv).toBeHidden();
    await expect(nodes(p), '112 모델 바뀌지 않음(엔터티 2)').toHaveCount(2);
    await openModel(p, areaA);
    await expect(nodes(p), '112 서버본도 그대로(엔터티 2)').toHaveCount(2);
  });

  test('[BH-model-113] 시스템 전체 ERD — 휠 이동 · Ctrl+휠 확대 · 확대 막대 30 ~ 200% · 맞춤 · 미니맵', async () => {
    await openModel(p, areaA);
    await p.locator('#b-sys').click();
    const sv = p.locator('#sysview');
    await expect(sv).toBeVisible();
    const world = sv.locator('#sysworld');
    const zl = p.locator('#sys-zl');
    const t0 = await world.evaluate((e) => (e as HTMLElement).style.transform);
    const c = await centerOf(sv);
    await p.mouse.move(c.x, c.y);
    await p.mouse.wheel(0, 200);
    await expect.poll(() => world.evaluate((e) => (e as HTMLElement).style.transform), { message: '113 휠 → 이동' }).not.toBe(t0);
    const z0 = await zl.textContent();
    await p.keyboard.down('Control');
    await p.mouse.wheel(0, -300);
    await p.keyboard.up('Control');
    await expect.poll(() => zl.textContent(), { message: '113 Ctrl+휠 → 확대' }).not.toBe(z0);
    // Ctrl+휠 한계 30 ~ 200%
    await p.keyboard.down('Control');
    for (let i = 0; i < 25; i++) await p.mouse.wheel(0, -400);
    await p.keyboard.up('Control');
    await expect.soft(zl, '113 Ctrl+휠 최대 200%').toHaveText('200%');
    await p.keyboard.down('Control');
    for (let i = 0; i < 30; i++) await p.mouse.wheel(0, 400);
    await p.keyboard.up('Control');
    await expect.soft(zl, '113 Ctrl+휠 최소 30%').toHaveText('30%');
    // 미니맵(model.html 2046 ~ 2051): 카드마다 도형 + 지금 영역은 진하게(다른 색) + 지금 보이는 범위 도형 하나
    const mini = p.locator('#sys-mini');
    await expect(mini, '113 미니맵').toBeVisible();
    const cardN = await sv.locator('.sys-area, .sys-common').count();
    const shapes = await mini.locator('rect').evaluateAll((xs) => xs.map((x) => ({ fill: x.getAttribute('fill') ?? getComputedStyle(x).fill, stroke: x.getAttribute('stroke') ?? '' })));
    expect.soft(shapes.length, `113 미니맵 도형 = 카드 ${cardN} + 보이는 범위 1`).toBeGreaterThanOrEqual(cardN + 1);
    expect.soft(new Set(shapes.slice(0, cardN).map((s) => s.fill)).size, '113 지금 영역 카드는 다른 색(진하게)').toBeGreaterThanOrEqual(2);
    expect.soft(shapes.filter((s) => s.stroke && s.stroke !== 'none').length, '113 보이는 범위(테두리 도형)').toBeGreaterThanOrEqual(1);
    // 확대 막대(같은 막대 — 30 ~ 200%) · 맞춤
    for (let i = 0; i < 20; i++) await p.locator('#sys-zi').click();
    await expect(zl, '113 [+] 최대 200%').toHaveText('200%');
    for (let i = 0; i < 25; i++) await p.locator('#sys-zo').click();
    await expect(zl, '113 [−] 최소 30%').toHaveText('30%');
    await p.locator('#sys-fit').click();
    await expect(zl, '113 맞춤 → 배율 바뀜').not.toHaveText('30%');
    await expect.poll(allCardsInside, { message: '113 맞춤 → 모든 카드가 보이는 범위 안' }).toBe(true);
    await p.locator('#b-sys').click();
  });

  test('[BH-model-109] 영역 카드 두 번 클릭 · ‘열기’ → 그 업무 영역 모델 화면', async () => {
    await openModel(p, areaA);
    await p.locator('#b-sys').click();
    await p.locator('#sysview .sys-area').filter({ hasText: 'G6B02전체나' }).dblclick();
    await expect(p, '109 두 번 클릭 → 영역 B').toHaveURL(new RegExp(`/model\\?area=${areaB}`));
    await expect(p.locator('h1'), '109 영역 B 모델 화면').toHaveText('G6B02전체나', { timeout: 15_000 });
    await p.locator('#b-sys').click();
    await p.locator('#sysview .sys-area').filter({ hasText: 'G6B02전체가' }).getByRole('link', { name: '열기' }).click();
    await expect(p, '109 ‘열기’ → 영역 A').toHaveURL(new RegExp(`/model\\?area=${areaA}`));
    await expect(p.locator('h1')).toHaveText('G6B02전체가', { timeout: 15_000 });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('다이어그램 보기 · 되돌리기 · 다시 실행 · 토스트 [실행 취소](tmod)', () => {
  let area = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    area = await importArea(mod, 'G6B02보기', okRows('G6B02V'));
    p = await pageAs(browser, BASE, 'tmod');
  });

  test('[BH-model-114][BH-model-117][BH-model-115][BH-model-116] 보기 목록 · ＋ 새 보기(선택 하나 · 빈 보기) · 보기 바꾸기 · 기억 · 빈 보기 안내', async ({ browser }) => {
    await openModel(p, area);
    const vs = p.locator('#viewsel');
    // 114 — ‘<이름> · <엔터티 수>’ + 편집 가능이면 맨 끝 ‘＋ 새 보기…’
    const opts = () => vs.locator('option').allTextContents();
    await expect.poll(opts, { message: '114 보기 목록' }).toEqual(['전체 · 2', '＋ 새 보기…']);
    // 117 — 선택한 엔터티 하나로 새 보기(선택은 모델 트리에서 — 캔버스 클릭 결함 137과 떼어 본다)
    await p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: '부서' }).first().click();
    await expect(node(p, '부서').first().locator('.node'), '117 준비 — 부서 선택').toHaveClass(/sel/);
    await vs.selectOption('__new');
    const pop = p.getByRole('dialog').filter({ hasText: '새 보기' });
    await expect(pop, '117 캔버스 위 작은 창 ‘새 보기’').toBeVisible();
    await expect(pop.getByRole('textbox', { name: '보기 이름' }), '117 이름 기본 ‘보기 1’').toHaveValue('보기 1');
    await pop.getByRole('button', { name: '만들기' }).click();
    const t = toast(p, '‘보기 1’ 보기를 만들었습니다');
    await expect(t, '117 토스트').toBeVisible();
    await expect(t.getByRole('button', { name: '실행 취소' }), '117 [실행 취소]').toBeVisible();
    await expect(vs, '117 새 보기 열림').toHaveValue(/.+/);
    expect(await vs.locator('option:checked').textContent(), '117 열린 보기 = 보기 1 · 1').toBe('보기 1 · 1');
    await expect(nodes(p), '117 · 115 그 보기에 배치된 엔터티만').toHaveCount(1);
    await expect(node(p, '부서'), '117 선택한 엔터티 하나').toHaveCount(1);
    await expect.poll(opts, { message: '114 보기마다 이름 · 엔터티 수' }).toEqual(['전체 · 2', '보기 1 · 1', '＋ 새 보기…']);
    // 115 — 전체로 바꾸고 사원 선택 → 보기 1로 바꾸면 보기에 없는 선택은 풀림
    await vs.selectOption({ label: '전체 · 2' });
    await expect(nodes(p)).toHaveCount(2);
    await p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: '사원' }).first().click();
    await expect(p.locator('#rp-title'), '115 준비 — 사원 선택').toContainText('사원');
    await vs.selectOption({ label: '보기 1 · 1' });
    await expect(nodes(p), '115 그 보기의 엔터티만').toHaveCount(1);
    await expect(p.locator('#rp-title'), '115 보기에 없는 선택은 풀림').not.toContainText('사원');
    // 115 — 마지막 보기로 기억(다시 열면 보기 1)
    await openModel(p, area);
    expect(await vs.locator('option:checked').textContent(), '115 이 영역의 마지막 보기 기억').toBe('보기 1 · 1');
    // 116 — 선택 없이 새 보기 → 빈 보기 안내
    await vs.selectOption({ label: '전체 · 2' });
    await p.locator('.react-flow__pane').click({ position: { x: 900, y: 600 } });
    await vs.selectOption('__new');
    const pop2 = p.getByRole('dialog').filter({ hasText: '새 보기' });
    await expect(pop2.getByRole('textbox', { name: '보기 이름' }), '117 다음 이름 ‘보기 2’').toHaveValue('보기 2');
    await pop2.getByRole('button', { name: '만들기' }).click();
    await expect(nodes(p), '117 선택 없으면 빈 보기').toHaveCount(0);
    await expect(p.locator('#vempty'), '116 빈 보기 안내(model.html 3150)').toContainText(
      '‘보기 2’ 보기가 비어 있습니다',
    );
    await expect(p.locator('#vempty')).toContainText('왼쪽 트리에서 엔터티를 이 캔버스로 끌어 놓으면 배치됩니다.');
    await expect(p.locator('#vempty')).toContainText('다른 업무 영역의 엔터티를 끌어 놓으면 참조로 가져옵니다');
    // 114 — 편집할 수 없는 사람(tda)에게는 ‘＋ 새 보기…’ 없음
    const da = await pageAs(browser, BASE, 'tda');
    await openModel(da, area);
    // 보기 순서는 model-doc 계약(순서 칸 없는 문서 = id 순 — T-P3-012 F-694)이라 만든 순서와 다를 수 있다 — 114 행 사양(이름 · 엔터티 수 · 편집 가능하면 끝에 ‘＋ 새 보기…’)만 본다
    await expect.poll(async () => { const o = await da.locator('#viewsel option').allTextContents(); return [o[0], ...o.slice(1).sort()]; }, { message: '114 tda — 새 보기 없음' }).toEqual(['전체 · 2', '보기 1 · 1', '보기 2 · 0']);
  });

  test('[BH-model-115] 같은 엔터티를 두 보기의 다른 위치에 — 보기를 바꾸면 그 보기의 위치로 그리고 전체 맞춤', async () => {
    // 근거 model.html 299 ~ 301(보기마다 자기 위치) · 3151(setView → fit)
    await openModel(p, area);
    const vs = p.locator('#viewsel');
    await vs.selectOption('all');
    await expect(nodes(p)).toHaveCount(2);
    await p.getByRole('navigation', { name: '모델 트리' }).getByRole('treeitem').filter({ hasText: '부서' }).first().click();
    await vs.selectOption('__new');
    const pop = p.getByRole('dialog').filter({ hasText: '새 보기' });
    await pop.getByRole('textbox', { name: '보기 이름' }).fill('위치보기');
    await pop.getByRole('button', { name: '만들기' }).click();
    await expect.poll(() => vs.locator('option:checked').textContent(), { message: '115 준비 — 위치보기(부서 하나)' }).toBe('위치보기 · 1');
    const inWorld = async () => {
      const w = (await p.locator('#world').boundingBox())!;
      const bs = await nodes(p).evaluateAll((xs) => xs.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
      return bs.length > 0 && bs.every(([l, t, r, b]) => l >= w.x - 1 && t >= w.y - 1 && r <= w.x + w.width + 1 && b <= w.y + w.height + 1);
    };
    const pos = () => nodePos(node(p, '부서').first());
    await vs.selectOption('all');
    await expect(nodes(p)).toHaveCount(2);
    const allPos = await pos();
    await vs.selectOption({ label: '위치보기 · 1' });
    await expect(nodes(p)).toHaveCount(1);
    // 위치보기에서만 부서를 옮김 — 사용자 지점 머리 끌기(137 결함이면 여기서 실패)
    await drag(p, await centerOf(node(p, '부서').first().locator('.nh')), 160, 96);
    await expect.poll(pos, { message: '115 준비 — 위치보기에서 부서 옮김' }).not.toBe(allPos);
    const viewPos = await pos();
    await vs.selectOption('all');
    await expect.poll(pos, { message: '115 전체 보기 — 전체의 위치 그대로' }).toBe(allPos);
    await expect.poll(inWorld, { message: '115 전체 보기 — 전체 맞춤' }).toBe(true);
    await vs.selectOption({ label: '위치보기 · 1' });
    await expect.poll(pos, { message: '115 위치보기 — 그 보기의 위치' }).toBe(viewPos);
    await expect.poll(inWorld, { message: '115 위치보기 — 전체 맞춤' }).toBe(true);
  });

  test('[BH-model-149] 보기를 연 상태에서 엔터티 도구로 만든 엔터티는 그 보기에도 배치', async () => {
    await openModel(p, area);
    const vs = p.locator('#viewsel');
    // 이 시험의 빈 보기(선택 없이 만듦)
    await vs.selectOption('all');
    await p.keyboard.press('Escape');
    await vs.selectOption('__new');
    const pop = p.getByRole('dialog').filter({ hasText: '새 보기' });
    await pop.getByRole('textbox', { name: '보기 이름' }).fill('배치보기');
    await pop.getByRole('button', { name: '만들기' }).click();
    await expect.poll(() => vs.locator('option:checked').textContent(), { message: '149 준비 — 빈 보기' }).toBe('배치보기 · 0');
    await drawEntity(p, '보기배치시험', await emptySpot(p, 0.5, 0.5));
    await expect.poll(() => vs.locator('option:checked').textContent(), { message: '149 그 보기에도 배치' }).toBe('배치보기 · 1');
  });

  test('[BH-model-119][BH-model-120] 다시 실행(Ctrl+Y · Ctrl+Shift+Z · 버튼) · 없을 때 · 토스트 [실행 취소] — 마지막이면 되돌림 / 뒤에 편집이 있으면 거부', async () => {
    await openModel(p, area);
    const vs = p.locator('#viewsel');
    await vs.selectOption('all');
    // 새 보기 하나 = 되돌릴 수 있는 편집(model.html 3165 snap) — 캔버스 클릭 결함(137)과 떼어 본다
    const newView = async (name: string) => {
      await vs.selectOption('__new');
      const pop = p.getByRole('dialog').filter({ hasText: '새 보기' });
      await pop.getByRole('textbox', { name: '보기 이름' }).fill(name);
      await pop.getByRole('button', { name: '만들기' }).click();
      const t = toast(p, `‘${name}’ 보기를 만들었습니다`);
      await expect(t, `준비 — 보기 ${name}`).toBeVisible();
      return t;
    };
    const hasView = (name: string) => vs.locator('option', { hasText: name });
    // 119 — 다시 실행할 것이 없을 때: Ctrl+Y(model.html 557 ~ 560 — 이때 버튼은 흐리게라 키로 본다)
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+y');
    await expect(toast(p, '다시 실행할 편집이 없습니다'), '119 없음(model.html 560)').toBeVisible();
    // 편집 하나 → 되돌리기 → Ctrl+Y
    await newView('다시보기');
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect(hasView('다시보기'), '119 준비 — 되돌림').toHaveCount(0);
    await p.keyboard.press('Control+y');
    await expect(hasView('다시보기'), '119 Ctrl+Y — 다시 실행').toHaveCount(1);
    await expect(toast(p, '되돌린 편집을 다시 실행했습니다'), '119 토스트(model.html 561)').toBeVisible();
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect(hasView('다시보기')).toHaveCount(0);
    await p.keyboard.press('Control+Shift+z');
    await expect(hasView('다시보기'), '119 Ctrl+Shift+Z — 다시 실행').toHaveCount(1);
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect(hasView('다시보기')).toHaveCount(0);
    // 되돌린 편집이 있을 때 [다시 실행] 버튼
    await expect(p.locator('#b-redo'), '119 되돌린 편집이 있으면 [다시 실행] 누를 수 있음').not.toHaveAttribute('aria-disabled', 'true');
    await p.locator('#b-redo').click();
    await expect(hasView('다시보기'), '119 [다시 실행] 버튼').toHaveCount(1);
    // 120 — 새 보기(토스트 T1) → 다른 편집(새 보기 T2) → T1 [실행 취소] = 거부
    const t1 = await newView('되돌림보기');
    await vs.selectOption('all');
    await newView('뒤편집보기');
    await vs.selectOption('all');
    await t1.getByRole('button', { name: '실행 취소' }).click();
    await expect(toast(p, '이후에 다른 편집이 있어 이 작업만 따로 되돌릴 수 없습니다 — Ctrl+Z로 차례대로 되돌리세요'), '120 뒤에 다른 편집 → 거부(model.html 428)').toBeVisible();
    await expect(vs.locator('option', { hasText: '되돌림보기' }), '120 보기는 그대로').toHaveCount(1);
    // 마지막 편집이면 되돌림
    const t2 = await newView('바로취소보기');
    await t2.getByRole('button', { name: '실행 취소' }).click();
    await expect(vs.locator('option', { hasText: '바로취소보기' }), '120 마지막 편집 → 되돌림').toHaveCount(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('캔버스 — 선택 · 이동 · 끌기 · 확대(tmod)', () => {
  let area = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    area = await importArea(mod, 'G6B02캔버스', okRows('G6B02C'));
    p = await pageAs(browser, BASE, 'tmod');
  });

  test('[BH-model-137][BH-model-138] 엔터티 클릭 → 선택 · 엔터티 패널 · 트리 따라 선택 · 최근 본 엔터티 / 빈 곳 클릭 → 선택 풀림 · 영역 요약 · 끌면 이동', async () => {
    await openModel(p, area);
    const n = node(p, '부서').first();
    await clickAt(n.locator('.nh'));
    await expect(n.locator('.node'), '137 선택 표시').toHaveClass(/sel/);
    await expect(p.locator('#rp-title'), '137 우측 패널 = 엔터티 패널').toContainText('부서');
    await expect(p.getByRole('navigation', { name: '모델 트리' }).locator('[aria-selected="true"]').filter({ hasText: '부서' }).first(), '137 모델 트리도 같은 엔터티 선택').toBeVisible();
    // 138 — 빈 곳 클릭
    const spot = await emptySpot(p, 0.8, 0.8);
    await p.mouse.click(spot.x, spot.y);
    await expect(n.locator('.node'), '138 선택 풀림').not.toHaveClass(/sel/);
    // 목업 model.html 1227: 제목 = ‘업무 영역 요약’, 그 아래 줄(rp-sub) = ‘<영역 이름> · <보기>’
    await expect(p.locator('#rp-title'), '138 우측 패널 = 영역 요약').toHaveText('업무 영역 요약');
    await expect(p.locator('#rp .rp-sub').first(), '138 영역 요약 — 영역 이름').toContainText('G6B02캔버스');
    const v0 = await viewport(p);
    await drag(p, spot, -120, -80);
    await expect.poll(() => viewport(p), { message: '138 빈 곳 끌기 → 화면 이동' }).not.toBe(v0);
  });

  // 최근 본 엔터티 기록(목업 app.js 3007 ~ 3009 noteRecent · 3232 #tr-rec · model.html 819)
  test('[BH-model-137] 엔터티 클릭 → 모델 트리 ‘최근 연 엔터티’에 기록', async () => {
    await openModel(p, area);
    await clickAt(node(p, '부서').first().locator('.nh'));
    await expect(p.getByRole('navigation', { name: '모델 트리' }).locator('#tr-rec'), '137 최근 본 엔터티로 기록').toContainText('부서');
  });

  test('[BH-model-139][BH-model-140] 엔터티 몸통 끌기 → 화면 이동(엔터티 그대로) / 머리 끌기 → 8px 격자 이동 · 관계선 따라옴 · 저장 · 되돌리기 한 건', async ({ browser }) => {
    await openModel(p, area);
    const n = node(p, '사원').first();
    // 139 — 몸통(속성 줄)
    const p0 = await nodePos(n), v0 = await viewport(p);
    const body = await n.locator('.node').boundingBox();
    await drag(p, { x: body!.x + body!.width / 2, y: body!.y + body!.height - 8 }, 90, 60);
    await expect.poll(() => viewport(p), { message: '139 몸통 끌기 → 화면이 따라 움직임' }).not.toBe(v0);
    expect(await nodePos(n), '139 엔터티는 움직이지 않음').toBe(p0);
    const selTxt = await p.evaluate(() => String(window.getSelection() ?? ''));
    expect(selTxt, '139 글자 선택 안 됨').toBe('');
    // 140 — 머리
    const edge0 = await p.locator('.react-flow__edge path').first().getAttribute('d');
    const h = await centerOf(n.locator('.nh'));
    await drag(p, h, 77, 45);
    await expect.poll(() => nodePos(n), { message: '140 엔터티 이동' }).not.toBe(p0);
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(await nodePos(n));
    expect(m, '140 위치 읽기').toBeTruthy();
    expect([Number(m![1]) % 8, Number(m![2]) % 8], '140 8px 격자').toEqual([0, 0]);
    expect(await p.locator('.react-flow__edge path').first().getAttribute('d'), '140 관계선이 따라옴').not.toBe(edge0);
    const moved = await nodePos(n);
    await expect(p.locator('#savest')).toContainText('저장됨', { timeout: 30_000 });
    // 저장 위치는 다른 화면(같은 계정의 새 페이지)에서 확인 — 되돌리기 기록은 페이지마다라 새로 열면 비어 있다(model.html 533 ~ 540)
    const other = await pageAs(browser, BASE, 'tmod');
    await openModel(other, area);
    await expect.poll(() => nodePos(node(other, '사원').first()), { message: '140 놓으면 위치 저장(다른 화면)' }).toBe(moved);
    await other.context().close();
    // 끌었던 원래 화면에서 Ctrl+Z 한 번 → 원위치(되돌리기 한 건)
    await p.locator('#cv').focus();
    await p.keyboard.press('Control+z');
    await expect.poll(() => nodePos(n), { message: '140 되돌리기 한 건 → 원위치' }).toBe(p0);
  });

  test('[BH-model-139] 조회 전용(tda)에서 엔터티 머리 끌기 → 엔터티는 그대로 · 화면 이동', async ({ browser }) => {
    const q = await pageAs(browser, BASE, 'tda');
    await openModel(q, area);
    const n = node(q, '부서').first();
    const p0 = await nodePos(n), v0 = await viewport(q);
    await drag(q, await centerOf(n.locator('.nh')), 80, 40);
    expect(await nodePos(n), '139 조회 전용 — 엔터티 움직이지 않음').toBe(p0);
    await expect.poll(() => viewport(q), { message: '139 조회 전용 — 화면이 따라 움직임' }).not.toBe(v0);
  });

  test('[BH-model-142] 휠 → 화면 이동 · Ctrl+휠 → 마우스 위치 중심 확대 · 축소(15 ~ 200%)', async () => {
    await openModel(p, area);
    const spot = await emptySpot(p, 0.6, 0.6);
    await p.mouse.move(spot.x, spot.y);
    const v0 = await viewport(p), z0 = await p.locator('#zl').textContent();
    await p.mouse.wheel(0, 250);
    await expect.poll(() => viewport(p), { message: '142 휠 → 이동' }).not.toBe(v0);
    expect(await p.locator('#zl').textContent(), '142 휠은 배율 그대로').toBe(z0);
    // Ctrl+휠 — 화면 가운데에서 벗어난 포인터 아래의 흐름 좌표가 확대 · 축소 뒤에도 같은 화면 위치(model.html 2009 ~ 2011)
    const vp = async () => {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(await viewport(p));
      expect(m, '뷰포트 읽기').toBeTruthy();
      return { x: Number(m![1]), y: Number(m![2]), z: Number(m![3]) };
    };
    const w = await cvBox(p);
    const ptr = { x: Math.round(w.x + w.width * 0.8), y: Math.round(w.y + w.height * 0.3) };
    await p.mouse.move(ptr.x, ptr.y);
    const a = await vp();
    const flow = { x: (ptr.x - w.x - a.x) / a.z, y: (ptr.y - w.y - a.y) / a.z };
    for (const dy of [-400, 300]) {
      await p.keyboard.down('Control');
      await p.mouse.wheel(0, dy);
      await p.keyboard.up('Control');
      await expect.poll(async () => (await vp()).z, { message: `142 Ctrl+휠(${dy}) → 배율 바뀜` }).not.toBe(a.z);
      await p.waitForTimeout(300);
      const b = await vp();
      const sx = w.x + b.x + flow.x * b.z, sy = w.y + b.y + flow.y * b.z;
      expect.soft(Math.abs(sx - ptr.x) + Math.abs(sy - ptr.y), `142 포인터 아래 지점 고정(Ctrl+휠 ${dy}, 배율 ${b.z})`).toBeLessThan(4);
    }
    // Ctrl+휠 자체의 한계 15 ~ 200%
    await p.keyboard.down('Control');
    for (let i = 0; i < 30; i++) await p.mouse.wheel(0, -500);
    await p.keyboard.up('Control');
    await expect.soft(p.locator('#zl'), '142 Ctrl+휠 최대 200%').toHaveText('200%');
    await p.keyboard.down('Control');
    for (let i = 0; i < 40; i++) await p.mouse.wheel(0, 500);
    await p.keyboard.up('Control');
    await expect.soft(p.locator('#zl'), '142 Ctrl+휠 최소 15%').toHaveText('15%');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('새 엔터티 · 엔터티 이름(tmod)', () => {
  let area = '';
  let p: Page;
  const et = { ok: { name: '', abbr: '' }, pend: { name: '', doc: '', abbr: '' } };
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(300_000);
    area = await mkArea(adm, ERP.code, 'G6B02새엔터티');
    p = await pageAs(browser, BASE, 'tmod');
    // 시드 공통 단어: 직원(EMP) · 고객(CUST) · 기본(BSC) — ‘사원’은 ‘직원’의 금칙 동의어라 쓰지 않는다
    const ok = await requestEntityTerm(BASE, mod, ['직원', '기본'], true);
    et.ok = { name: ok.name, abbr: ok.abbr };
    const pend = await requestEntityTerm(BASE, mod, ['고객', '기본'], false);
    et.pend = { name: pend.name, doc: pend.doc, abbr: pend.abbr };
  });

  test('[BH-model-149][BH-model-153][BH-model-154] 엔터티 도구로 빈 곳 클릭 → 이름 칸(제안 예시) · 안내 / 사전에 없는 이름 Enter → 식별자 행 · 토스트 / 비우거나 Esc → 취소', async () => {
    await openModel(p, area);
    await toolBtn(p, '엔터티').click();
    const spot = await emptySpot(p, 0.35, 0.35);
    await p.mouse.click(spot.x, spot.y);
    const inp = newNode(p).locator('.ren-in');
    await expect(inp, '149 제목에 이름 입력 칸').toBeVisible();
    await expect(inp, '149 예시 ‘산출물검수기본’').toHaveAttribute('placeholder', /산출물검수기본/);
    await expect(p.locator('#hint'), '149 안내(model.html 1864)').toHaveText(HINT.name);
    const b = await newNode(p).boundingBox();
    expect(Math.abs(b!.x - spot.x) < 60 && Math.abs(b!.y - spot.y) < 60, '149 그 자리에 엔터티').toBe(true);
    await inp.fill('사전없는엔터티');
    await inp.press('Enter');
    await expect(toast(p, '‘사전없는엔터티’ 엔터티를 만들었습니다 — 식별자를 입력하세요 · 엔터티 용어는 [표준 맞추기]에서 신청합니다'), '153 토스트(model.html 1717)').toBeVisible();
    const made = node(p, '사전없는엔터티');
    await expect(made, '153 엔터티 만듦').toHaveCount(1);
    await expect(made.locator('input:not(.ren-in)').first(), '153 식별자 행이 열림').toBeVisible();
    await p.keyboard.press('Escape');
    // 154 — 비우고 Enter
    await toolBtn(p, '엔터티').click();
    const s2 = await emptySpot(p, 0.6, 0.35);
    await p.mouse.click(s2.x, s2.y);
    await newNode(p).locator('.ren-in').fill('');
    await newNode(p).locator('.ren-in').press('Enter');
    await expect(toast(p, '엔터티 추가를 취소했습니다'), '154 빈 이름 → 취소').toBeVisible();
    await expect(newNode(p), '154 새 엔터티 없음').toHaveCount(0);
    // 154 — Esc
    await toolBtn(p, '엔터티').click();
    await p.mouse.click(s2.x, s2.y);
    await newNode(p).locator('.ren-in').fill('쓰다만이름');
    await newNode(p).locator('.ren-in').press('Escape');
    await expect(newNode(p), '154 Esc → 취소').toHaveCount(0);
    await expect(node(p, '쓰다만이름'), '154 Esc → 엔터티 없음').toHaveCount(0);
    // 154 — ‘새엔터티’ 그대로
    await toolBtn(p, '엔터티').click();
    await p.mouse.click(s2.x, s2.y);
    await newNode(p).locator('.ren-in').fill('새엔터티');
    await newNode(p).locator('.ren-in').press('Enter');
    await expect(toast(p, '엔터티 추가를 취소했습니다'), '154 ‘새엔터티’ 그대로 → 취소').toBeVisible();
    await expect(node(p, '새엔터티'), '154 ‘새엔터티’ 남지 않음').toHaveCount(0);
  });

  test('[BH-model-143][BH-model-150] 빈 곳 두 번 클릭 → 그 자리 새 엔터티 · 엔터티 도구 Enter → 보이는 곳 가운데(겹치면 대각선으로 비켜)', async () => {
    await openModel(p, area);
    const spot = await emptySpot(p, 0.75, 0.75);
    await p.mouse.dblclick(spot.x, spot.y);
    await expect(newNode(p).locator('.ren-in'), '143 이름 입력 칸').toBeVisible();
    const b = await newNode(p).boundingBox();
    expect(Math.abs(b!.x - spot.x) < 60 && Math.abs(b!.y - spot.y) < 60, '143 그 자리에 새 엔터티').toBe(true);
    await newNode(p).locator('.ren-in').press('Escape');
    // 150 — E → Enter (두 번 — 두 번째는 비켜 놓음)
    const box = await cvBox(p);
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await p.keyboard.press('Enter');
    await expect(newNode(p).locator('.ren-in'), '150 이름 입력 칸').toBeVisible();
    const c1 = await centerOf(newNode(p));
    expect(Math.abs(c1.x - mid.x) < 200 && Math.abs(c1.y - mid.y) < 200, `150 보이는 영역 가운데(${Math.round(c1.x)},${Math.round(c1.y)} / ${Math.round(mid.x)},${Math.round(mid.y)})`).toBe(true);
    await newNode(p).locator('.ren-in').fill('가운데하나');
    await newNode(p).locator('.ren-in').press('Enter');
    await expect(node(p, '가운데하나')).toHaveCount(1);
    await p.keyboard.press('Escape');
    const first = await node(p, '가운데하나').boundingBox();
    await p.locator('#cv').focus();
    await p.keyboard.press('e');
    await p.keyboard.press('Enter');
    await expect(newNode(p).locator('.ren-in')).toBeVisible();
    const second = await newNode(p).boundingBox();
    expect(second!.x > first!.x && second!.y > first!.y, '150 겹치면 대각선으로 비켜 놓음').toBe(true);
    await newNode(p).locator('.ren-in').press('Escape');
  });

  test('[BH-model-151][BH-model-152] 사전 엔터티 용어 → 물리명 = 약어 · 식별자 행 · 토스트 / 신청 중 엔터티 용어 → 물리명 비움 · 토스트', async () => {
    await openModel(p, area);
    await toolBtn(p, '엔터티').click();
    const s0 = await emptySpot(p, 0.3, 0.6);
    await p.mouse.click(s0.x, s0.y);
    await newNode(p).locator('.ren-in').fill(et.ok.name);
    await newNode(p).locator('.ren-in').press('Enter');
    await expect(node(p, et.ok.name).locator('input:not(.ren-in)').first(), '151 식별자 입력 행').toBeVisible();
    await expect.soft(toast(p, new RegExp(`엔터티 용어 ‘${et.ok.name}’[을를] 적용했습니다 · ${et.ok.abbr} — 식별자를 입력하세요`)), '151 토스트(model.html 1717)').toBeVisible();
    await expect(node(p, et.ok.name).first(), '151 물리명 = 용어 약어').toContainText(et.ok.abbr);
    await p.keyboard.press('Escape');
    await toolBtn(p, '엔터티').click();
    const s = await emptySpot(p, 0.55, 0.6);
    await p.mouse.click(s.x, s.y);
    await newNode(p).locator('.ren-in').fill(et.pend.name);
    await newNode(p).locator('.ren-in').press('Enter');
    await expect.soft(toast(p, new RegExp(`‘${et.pend.name}’[은는] 엔터티 용어 신청 중입니다\\(.+\\) — 식별자를 입력하세요`)), '152 토스트(model.html 1717)').toBeVisible();
    const n = node(p, et.pend.name).first();
    await expect(n.locator('input:not(.ren-in)').first(), '152 식별자 행').toBeVisible();
    // 152 — 물리명은 비운 채(model.html 1713 ~ 1717 — 사용 중인 용어에만 약어를 채움): 신청 중 약어가 들어가지 않고 물리명 칸은 미지정
    await expect.soft(n, `152 신청 중 약어(${et.pend.abbr})가 물리명에 들어가지 않음`).not.toContainText(et.pend.abbr);
    await expect.soft(n.locator('.nh .sub'), '152 물리명 칸 미지정(— 또는 빈 값)').toHaveText(/^(—|-|)$/);
    await p.keyboard.press('Escape');
  });

  test('[BH-model-157][BH-model-158][BH-model-159] 제목 두 번 클릭 · F2 → 이름 칸(전체 선택) · Enter/칸 밖 → 바뀜 · 토스트 · 같은 이름/빈 값 그대로 · Esc → 원래 이름', async () => {
    // 이름 칸이 열리면 머리(.nh)에 이름 글자가 없어(입력 값) node(이름)으로는 못 찾는다 — 엔터티 묶음의 접근 이름(‘<이름>, 속성 …’)으로 찾는다
    const ren = (name: string) => p.locator(`#cv [role="group"][aria-label^="${name},"] .ren-in`);
    await openModel(p, area);
    await drawEntity(p, '이름바꿀것', await emptySpot(p, 0.3, 0.8));
    const n = node(p, '이름바꿀것').first();
    await clickAt(n.locator('.nh'), true);
    const inp = ren('이름바꿀것');
    await expect(inp, '157 이름 입력 칸').toBeVisible();
    expect(await inp.evaluate((e) => [(e as HTMLInputElement).selectionStart, (e as HTMLInputElement).selectionEnd, (e as HTMLInputElement).value.length]), '157 전체 선택').toEqual([0, 5, 5]);
    // 159 — Esc
    await inp.fill('취소될이름');
    await inp.press('Escape');
    await expect(node(p, '이름바꿀것'), '159 원래 이름').toHaveCount(1);
    await expect(node(p, '취소될이름')).toHaveCount(0);
    // 157 — 선택 후 F2
    await clickAt(n.locator('.nh'));
    await p.keyboard.press('F2');
    await expect(ren('이름바꿀것'), '157 F2 → 이름 입력 칸').toBeVisible();
    expect(await ren('이름바꿀것').evaluate((e) => [(e as HTMLInputElement).selectionStart, (e as HTMLInputElement).selectionEnd]), '157 F2 전체 선택').toEqual([0, 5]);
    // 158 — Enter
    await ren('이름바꿀것').fill('이름바꾼것');
    await ren('이름바꿀것').press('Enter');
    await expect(node(p, '이름바꾼것'), '158 이름 바뀜').toHaveCount(1);
    await expect(toast(p, '이름을 바꿨습니다 · 엔터티 용어를 다시 확인합니다'), '158 토스트(model.html 1720)').toBeVisible();
    // 158 — 칸 밖 클릭
    const m = node(p, '이름바꾼것').first();
    await clickAt(m.locator('.nh'), true);
    await ren('이름바꾼것').fill('칸밖이름');
    const sp = await emptySpot(p, 0.85, 0.2);
    await p.mouse.click(sp.x, sp.y);
    await expect(node(p, '칸밖이름'), '158 칸 밖 클릭 → 바뀜').toHaveCount(1);
    // 158 — 같은 이름 · 빈 값 → 그대로(새 토스트 없음)
    const cnt = await p.locator('.toast').filter({ hasText: '이름을 바꿨습니다' }).count();
    const k = node(p, '칸밖이름').first();
    await clickAt(k.locator('.nh'), true);
    await ren('칸밖이름').fill('칸밖이름');
    await ren('칸밖이름').press('Enter');
    await clickAt(k.locator('.nh'), true);
    await ren('칸밖이름').fill('');
    await ren('칸밖이름').press('Enter');
    await expect(node(p, '칸밖이름'), '158 같은 이름 · 빈 값 → 그대로').toHaveCount(1);
    expect(await p.locator('.toast').filter({ hasText: '이름을 바꿨습니다' }).count(), '158 바꾸지 않았으니 토스트 없음').toBeLessThanOrEqual(cnt);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('참조 엔터티 이름(tmod)', () => {
  let src = '', dst = '';
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    // 참조 가져오기 화면은 아직 없다(601 대기 — 110 · 111 배정 재검토). 참조 엔터티는 collab 쓰기(공동 편집 프로토콜 = API)로 만든다:
    // 원본 영역(가져오기)의 엔터티를 가리키는 EntityRef { area, id }를 가진 엔터티를 대상 영역 문서에 쓴다.
    src = await importArea(mod, 'G6B02참조원본', okRows('G6B02F'));
    dst = await mkArea(adm, ERP.code, 'G6B02참조대상');
    const p = await pageAs(browser, BASE, 'tmod');
    await openModel(p, src);
    const sid = await sidOf(p.context());
    const read = await CollabClient.open({ url: collab!.url, name: `model:${src}:1`, sid });
    const srcEnt = liveItems(read.doc).entities.find((e) => e.name === '부서');
    read.destroy();
    expect(srcEnt, '준비 — 원본 영역의 부서 엔터티').toBeTruthy();
    const w = await CollabClient.open({ url: collab!.url, name: `model:${dst}:1`, sid });
    transactAtomic(w.doc, (work) => addEntity(work, { name: '부서', phys: srcEnt!.phys, ref: { area: src, id: srcEnt!.id } }));
    await waitUntil(() => w.acked > 0 || w.of('reject').length > 0, 15_000, '참조 엔터티 쓰기 응답').catch(() => undefined);
    const rejected = w.of('reject').map((r) => r.reason);
    w.destroy();
    expect(rejected, '준비 — 참조 엔터티 쓰기 거부 없음').toEqual([]);
    await p.context().close();
  });

  test('[BH-model-157] 참조 엔터티 — 제목 두 번 클릭 · 선택 후 F2 → 이름 칸이 열리지 않고 ‘원본(공통)에서만 수정’ 이유 토스트', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tmod');
    await openModel(p, dst);
    const n = node(p, '부서').first();
    await expect(n, '157 준비 — 참조 엔터티 보임').toBeVisible({ timeout: 15_000 });
    const why = /‘부서’은\(는\) 공통 영역의 참조 엔터티입니다 — 원본\(공통\)에서만 수정할 수 있습니다/;
    // 선택(트리) 후 F2 — model.html 1972 · 529 refGuard
    // 참조 엔터티는 ‘다른 영역에서 참조’ 묶음 안에 있고 그 묶음은 처음에 접혀 있다(app.js 3113 f:refs def:false) — 펼친 뒤 고른다
    const tree = p.getByRole('navigation', { name: '모델 트리' });
    const refGrp = tree.getByRole('treeitem').filter({ hasText: '다른 영역에서 참조' }).first();
    await expect(refGrp, '157 준비 — 참조 묶음 처음엔 접힘(목업 def:false)').toHaveAttribute('aria-expanded', 'false');
    await refGrp.click();
    await expect(refGrp, '157 준비 — 참조 묶음 펼침').toHaveAttribute('aria-expanded', 'true');
    await tree.getByRole('treeitem').filter({ hasText: '부서' }).first().click();
    await p.locator('#cv').focus();
    await p.keyboard.press('F2');
    await expect(n.locator('.ren-in'), '157 F2 — 이름 칸 열리지 않음').toHaveCount(0);
    await expect.soft(toast(p, why), '157 F2 — 이유 토스트(model.html 529)').toBeVisible();
    // 제목 두 번 클릭(사용자 지점)
    await clickAt(n.locator('.nh'), true);
    await expect(n.locator('.ren-in'), '157 두 번 클릭 — 이름 칸 열리지 않음').toHaveCount(0);
    await expect(toast(p, why), '157 두 번 클릭 — 이유 토스트').toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('통합 보기 — 새 엔터티 미리보기 · 처음 옮김 안내(tmod)', () => {
  let area = '';
  let p: Page;
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    area = await importArea(mod, 'G6B02통합', okRows('G6B02A'));
    p = await pageAs(browser, BASE, 'tmod');
  });

  test('[BH-model-155] 통합 보기에서 이름 입력 → ‘물리 → <약어>’ 미리보기 · 비었으면 ‘물리명은 이름에서 만듭니다’', async () => {
    await openModel(p, area);
    await p.locator('#lp button[data-v="A"]').click();
    await expect(p.locator('#lp button[data-v="A"]')).toHaveAttribute('aria-pressed', 'true');
    await toolBtn(p, '엔터티').click();
    const s = await emptySpot(p, 0.7, 0.7);
    await p.mouse.click(s.x, s.y);
    const inp = newNode(p).locator('.ren-in');
    await expect(inp).toBeVisible();
    const pv = newNode(p).locator('.pv');
    await expect.soft(pv, '155 비었을 때').toHaveText('물리명은 이름에서 만듭니다');
    // 구성 단어의 약어가 알려진 이름: 고객(CUST) · 관리(MNG) → ‘물리 → CUST_MNG’(model.html 1902 · 3333)
    await inp.fill('고객관리');
    await expect(pv, '155 ‘물리 → <분해한 약어>’ 전체 문구').toHaveText('물리 → CUST_MNG');
    await inp.press('Escape');
  });

  test('[BH-model-141] 통합 보기에서 엔터티를 처음 옮길 때 안내 토스트(사용자당 한 번)', async () => {
    await openModel(p, area);
    await p.locator('#lp button[data-v="A"]').click();
    const n = node(p, '부서').first();
    // 통합은 논리 배치를 펼쳐 그린다 — 앞 시험이 남긴 화면 위치에 따라 엔터티가 보이는 범위 밖(트리 밑)에 놓일 수 있어, 누르기 전에 [맞춤]으로 화면 안에 둔다(시험 준비)
    await p.locator('#zfit').click();
    await expect(n).toBeInViewport();
    const aMove = p.locator('.toast').filter({ hasText: '통합에서 옮긴 위치는 논리 배치에도 반영됩니다 · 물리 배치는 그대로입니다' });
    const p0 = await nodePos(n);
    await drag(p, await centerOf(n.locator('.nh')), 64, 32);
    await expect.poll(() => nodePos(n), { message: '141 준비 — 처음 옮김(머리 끌기 — 137 결함이면 실패)' }).not.toBe(p0);
    await expect(aMove.last(), '141 처음 옮김 안내(model.html 304)').toBeVisible();
    // 첫 안내가 닫힌 뒤(닫기 버튼 또는 시간이 지나 사라짐) 같은 사용자가 다시 옮김 → 위치는 바뀌고 새 안내는 없음(model.html 302 ~ 306 사용자당 한 번)
    const close = aMove.last().getByRole('button', { name: /닫기|×/ });
    if (await close.count()) await close.first().click();
    await expect(aMove, '141 준비 — 첫 안내 닫힘').toHaveCount(0, { timeout: 15_000 });
    const p1 = await nodePos(n);
    await drag(p, await centerOf(n.locator('.nh')), 32, 32);
    await expect.poll(() => nodePos(n), { message: '141 다시 옮김 — 위치 바뀜' }).not.toBe(p1);
    await p.waitForTimeout(1_000);
    await expect(aMove, '141 다시 옮김 — 새 안내 없음').toHaveCount(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('편집할 수 없을 때 — 도구 숨김 · 흐리게 · 띠 · 실행 시점 확인', () => {
  let erdArea = '', scmArea = '';
  test.beforeAll(async () => {
    test.setTimeout(240_000);
    erdArea = await importArea(mod, 'G6B02권한', okRows('G6B02R'));
    scmArea = await mkArea(adm, SCM.code, 'G6B02구매');
  });

  test('[BH-model-096][BH-model-128] 편집 역할 없음(DA · 기관 담당자 · 감리 · Admin · 역할 없음) — 편집 도구 숨김 · 캔버스 띠 없음 · 머리 ‘조회 전용’ + 이유 툴팁', async ({ browser }) => {
    for (const id of ['tda', 'town', 'taud', 'tadm', 'tview']) {
      const editRoles: readonly string[] = PERMS.find((x) => x.id === 'model.edit')?.roles ?? [];
      expect(acct(id).roles.filter((r) => editRoles.includes(r)), `권한표: ${id} 편집 역할 없음`).toEqual([]);
      const p = await pageAs(browser, BASE, id);
      await openModel(p, erdArea);
      await expect(editTools(p), `096 ${id} 편집 도구 숨김(흐리게 남기지 않음)`).toHaveCount(0);
      for (const t of ['엔터티', '관계', '메모'] as const) await expect(toolBtn(p, t), `096 ${id} [${t}] 없음`).toHaveCount(0);
      await expect(p.locator('#b-layout, #b-undo, #b-redo'), `096 ${id} 자동 배치 · 되돌리기 · 다시 실행 없음`).toHaveCount(0);
      await expect(p.locator('#ban-view'), `128 ${id} 캔버스 위 띠 없음`).toBeHidden();
      await expect(p.locator('#savest'), `128 ${id} 머리 ‘조회 전용’`).toHaveText('조회 전용');
      const roles = acct(id).roles.map((r) => ROLE_NAME[r]).join(' · ') || '없음';
      await expect(p.locator('#savest'), `128 ${id} 이유 툴팁(model.html 2878)`).toHaveAttribute('title', `조회 전용 — ${NO_EDIT_ROLE} · 지금 역할: ${roles}`);
      await p.context().close();
    }
  });

  test('[BH-model-094] 편집 도구 키(E · R · M) — 실행 시점 확인에 걸리면 도구가 켜지지 않고(선택 유지) 이유 토스트(tview)', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tview');
    await openModel(p, erdArea);
    for (const k of ['e', 'r', 'm']) {
      await p.locator('#cv').focus();
      await p.keyboard.press(k);
      await expect(selBtn(p), `094 ${k} — 선택 도구 유지`).toHaveAttribute('aria-pressed', 'true');
      await expect(p.locator('#hint'), `094 ${k} — 도구 안내 없음`).toBeHidden();
    }
    await expect(toast(p, NO_EDIT_ROLE), '094 편집 불가 이유 토스트(model.html 319)').toBeVisible();
  });

  test('[BH-model-095][BH-model-127] 담당 시스템 밖 모델러(tmodin · SCM) — 편집 도구 흐리게 · 탭 제외 · 툴팁 이유 · 조회 전용 띠 + 담당 시스템 추가 요청', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await pageAs(browser, BASE, 'tmodin');
    await openModel(p, scmArea);
    const tools = editTools(p);
    await expect(tools, '095 엔터티 · 관계 · 메모 · 자동 배치 · 되돌리기 · 다시 실행 6개').toHaveCount(6);
    for (let i = 0; i < 6; i++) {
      const t = tools.nth(i);
      await expect(t, `095 흐리게 ${i}`).toHaveAttribute('aria-disabled', 'true');
      await expect.soft(t, `095 탭 이동 제외 ${i}`).toHaveAttribute('tabindex', '-1');
      await expect.soft(t, `095 툴팁 끝 이유 ${i}(model.html 2877)`).toHaveAttribute('title', /— 담당 시스템이 아니라 편집할 수 없습니다$/);
    }
    await clickAt(toolBtn(p, '엔터티'));
    await expect(selBtn(p), '095 클릭 안 됨(선택 유지)').toHaveAttribute('aria-pressed', 'true');
    const ban = p.locator('#ban-view');
    await expect(ban, '127 띠(model.html 2880)').toContainText(`조회 전용 — 내 담당 시스템(${ERP.name})에 ${SCM.name}이 없습니다.`);
    const link = ban.getByRole('link', { name: '담당 시스템 추가 요청' });
    await expect(link, '127 링크').toBeVisible();
    // 장부 결정(G6B02 · 127): sys=코드 유지(이름보다 안정) — 코드 · 이름 둘 다 받는다
    await expect(link, '127 링크 주소').toHaveAttribute('href', new RegExp(`mypage(\\.html)?\\?req=sys&sys=(${SCM.code}|${encodeURIComponent(SCM.name)})$`));
  });

  test('[BH-model-121] 안내 띠 2건 이상 → 맨 위 한 줄 · [외 n건](안내 2건 모두 펼치기) · 펼치기/접기 · 기억', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await pageAs(browser, BASE, 'tmodin');
    await openModel(p, scmArea);
    await p.locator('#lp button[data-v="P"]').click();
    await expect(p.locator('#lp button[data-v="P"]')).toHaveAttribute('aria-pressed', 'true');
    const box = p.locator('#cv-banner');
    const bans = box.locator('.banner:visible');
    await expect(bans, '121 맨 위 안내 한 줄만 보임').toHaveCount(1);
    // 목업 2651: 보이는 글 ‘외 1건 · <접힌 안내 이름>’, 접근 가능한 이름 ‘안내 2건 모두 펼치기 — 접힌 안내: …’
    const tg = box.getByRole('button', { name: /^안내 2건 모두 펼치기/ });
    await expect(tg, '121 [외 1건] 버튼(접근 가능한 이름 ‘안내 2건 모두 펼치기 — 접힌 안내: …’)').toBeVisible();
    await expect.soft(tg, '121 보이는 글 ‘외 1건 · …’').toContainText(/^외 1건/);
    await expect.soft(bans.first().locator('.grow'), '121 접힌 줄은 툴팁에 전체 글(model.html 2647)').toHaveAttribute('title', /.+/);
    await tg.click();
    await expect(box.locator('.banner:visible'), '121 모두 펼침').toHaveCount(2);
    await expect(box.getByRole('button', { name: '안내 접기' }), '121 [접기](접근 가능한 이름 ‘안내 접기’)').toBeVisible();
    await openModel(p, scmArea);
    await p.locator('#lp button[data-v="P"]').click();
    await expect(p.locator('#cv-banner .banner:visible'), '121 선택은 사용자별로 기억(펼침)').toHaveCount(2);
    await p.locator('#cv-banner').getByRole('button', { name: '안내 접기' }).click();
    await expect(p.locator('#cv-banner .banner:visible')).toHaveCount(1);
  });

  test('[BH-model-122] 안내 1건 · 글이 잘릴 때 → [자세히](안내 자세히 보기) → 잘렸던 전체 문구가 보임', async ({ browser }) => {
    test.setTimeout(120_000);
    // 목업 2645 ~ 2653: 접힌 상태(min)는 안내 1건도 한 줄 — 넘치면 [자세히]. 담당 밖 띠(긴 글) 하나(논리)
    // 창 폭은 최소 1600(디자인 가이드 127 — 더 좁으면 가로 스크롤이라 글이 잘리지 않는다). 1600에서도 넘치도록 이름이 긴 담당 밖 시스템의 영역을 쓴다
    const LONG = { code: 'G6BLONG', name: '보강시험용담당밖업무시스템이름이아주길어서한줄안내가캔버스폭을넘치게만드는시스템'.repeat(3).slice(0, 100) }; // 이름 100자까지(API)
    await ensureSystem(adm, LONG);
    const longArea = await mkArea(adm, LONG.code, `G6B02긴이름${Date.now()}`);
    const q = await pageAs(browser, BASE, 'tmodin', { width: 1600, height: 900 });
    await openModel(q, longArea);
    await q.locator('#lp button[data-v="L"]').click();
    const box = q.locator('#cv-banner');
    await expect(box.locator('.banner:visible'), '122 준비 — 안내 1건').toHaveCount(1);
    const g = box.locator('.banner:visible .grow').first();
    const full = ((await g.textContent()) ?? '').trim();
    const cut = () => g.evaluate((e) => e.scrollWidth > e.clientWidth + 1);
    await expect.poll(cut, { message: '122 안내 1건도 한 줄로 접혀 글이 잘림(목업 min)' }).toBe(true);
    const more = box.getByRole('button', { name: '안내 자세히 보기' });
    await expect(more, '122 [자세히](접근 가능한 이름 ‘안내 자세히 보기’)').toBeVisible();
    await expect.soft(more, '122 보이는 글 ‘자세히’').toHaveText('자세히');
    await more.click();
    await expect.poll(cut, { message: '122 [자세히] 뒤 — 잘리지 않음' }).toBe(false);
    await expect(g, '122 [자세히] 뒤 — 전체 문구').toHaveText(full);
    await expect(g, '122 전체 문구에 담당 시스템 추가 요청까지').toContainText('담당 시스템 추가 요청');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('잠금 — 검토 중 · 확정본 · 제출 사본(tmod)', () => {
  let rev = '', revDoc = '', conf = '', confDoc = '', stale = '';
  test.beforeAll(async () => {
    test.setTimeout(300_000);
    rev = await mkArea(adm, ERP.code, 'G6B02검토');
    revDoc = await submitApi(mod, rev, 'G6B02 검토 중 준비');
    conf = await mkArea(adm, ERP.code, 'G6B02확정');
    confDoc = await submitApi(mod, conf, 'G6B02 확정본 준비');
    await approveAll(BASE, confDoc);
    expect((await versions(mod, conf)).find((x) => x.ver === 1)?.state, '준비: 확정').toBe('confirmed');
    stale = await mkArea(adm, ERP.code, 'G6B02실행시점');
  });

  test('[BH-model-123][BH-model-097] 검토 중 영역 — 정보 띠 + [결재 보기] · 편집 도구 흐리게', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tmod');
    await openModel(p, rev);
    const lock = p.locator('#ban-lock');
    await expect(lock, '123 정보 띠(model.html 2845)').toContainText(new RegExp(`검토 중 · ${revDoc} \\(.+\\) — 확정 신청으로 이 업무 영역은 모든 접속자에게 조회 전용입니다\\.`));
    const a = lock.getByRole('link', { name: '결재 보기' });
    await expect(a, '123 [결재 보기]').toBeVisible();
    await expect(a, '123 [결재 보기] 주소').toHaveAttribute('href', new RegExp(`approvals(\\.html)?\\?doc=${revDoc}`));
    const tools = editTools(p);
    expect(await tools.count(), '097 편집 도구가 남아 있음(흐리게)').toBeGreaterThan(0);
    for (let i = 0; i < (await tools.count()); i++) await expect(tools.nth(i), `097 검토 중 흐리게 ${i}`).toHaveAttribute('aria-disabled', 'true');
    await clickAt(toolBtn(p, '엔터티'));
    await expect(toolBtn(p, '엔터티'), '097 눌리지 않음').not.toHaveAttribute('aria-pressed', 'true');
    // 097 — 제출 사본(?snap=)
    await openModel(p, rev, `&snap=${encodeURIComponent(revDoc)}`);
    const st = editTools(p);
    expect(await st.count(), '097 제출 사본 — 편집 도구(흐리게)').toBeGreaterThan(0);
    for (let i = 0; i < (await st.count()); i++) await expect(st.nth(i), `097 제출 사본 흐리게 ${i}`).toHaveAttribute('aria-disabled', 'true');
  });

  test('[BH-model-124][BH-model-097] 확정본 — 띠 ‘v1 확정본 · <문서> — 확정된 모델은 고칠 수 없습니다. …’ + [결재 이력] · 편집 도구 흐리게', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tmod');
    // 목업 2849 · 2857: 확정 뒤 다음 작업 버전은 사람이 [v2 작업 시작]으로 연다 — 화면을 열기 전 버전 상태를 기록해 둔다
    const vs0 = (await versions(mod, conf)).map((v) => `v${v.ver} ${v.state}`).join(', ');
    test.info().annotations.push({ type: '관찰', description: `화면 열기 전 버전: ${vs0}` });
    await openModel(p, conf);
    const vs1 = (await versions(mod, conf)).map((v) => `v${v.ver} ${v.state}`).join(', ');
    test.info().annotations.push({ type: '관찰', description: `화면 연 뒤 버전: ${vs1}` });
    console.info(`[124 관찰] 열기 전 ${vs0} / 연 뒤 ${vs1}`);
    const lock = p.locator('#ban-lock');
    await expect(lock, '124 띠(model.html 2853)').toContainText(`v1 확정본 · ${confDoc} — 확정된 모델은 고칠 수 없습니다. 이어서 작업하려면 다음 작업 버전을 여세요.`);
    await expect(lock.getByRole('link', { name: '결재 이력' }).or(lock.getByRole('button', { name: '결재 이력' })), '124 [결재 이력]').toBeVisible();
    const tools = editTools(p);
    expect(await tools.count(), '097 확정본 — 편집 도구(흐리게)').toBeGreaterThan(0);
    for (let i = 0; i < (await tools.count()); i++) await expect(tools.nth(i), `097 확정본 흐리게 ${i}`).toHaveAttribute('aria-disabled', 'true');
  });

  test('[BH-model-156] 이름 확정 직전에 다른 곳에서 확정 신청 → 이름을 반영하지 않고 새 엔터티 제거 · 이유 토스트', async ({ browser }) => {
    const p = await pageAs(browser, BASE, 'tmod');
    await openModel(p, stale);
    await toolBtn(p, '엔터티').click();
    const s = await emptySpot(p, 0.5, 0.5);
    await p.mouse.click(s.x, s.y);
    const inp = newNode(p).locator('.ren-in');
    await expect(inp).toBeVisible();
    await inp.fill('늦은이름');
    // 다른 탭(같은 계정의 API 세션)에서 확정 신청 — 이름 칸이 열린 채 영역 상태가 바뀐다(model.html 1702 ~ 1708: 확정 때 다시 검사)
    const doc = await submitApi(mod, stale, 'G6B02 실행 시점 확인');
    expect(doc).toBeTruthy();
    await p.waitForTimeout(2_000);
    await expect(inp, '156 상태가 바뀐 뒤에도 이름 칸이 열린 채 — Enter로 이름 확정 경로를 실행해야 함').toBeVisible();
    await expect(inp, '156 입력한 이름 그대로').toHaveValue('늦은이름');
    await inp.press('Enter');
    await expect(node(p, '늦은이름'), '156 이름 반영 안 함(새 엔터티 제거)').toHaveCount(0);
    await expect(newNode(p), '156 새 엔터티 제거').toHaveCount(0);
    await expect(p.locator('.toast').filter({ hasText: /상태가 바뀌었습니다|검토 중이라 편집할 수 없습니다/ }).last(), '156 이유 토스트(model.html 312 · 318)').toBeVisible();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
test.describe('크기 경고(300 엔터티 초과)', () => {
  let area = '';
  test.beforeAll(async () => {
    test.setTimeout(400_000);
    area = await importArea(mod, 'G6B02대형', tables('G6B02B', 301));
  });

  test('[BH-model-135] 엔터티 301개 — 경고 띠(막지 않음)', async ({ browser }) => {
    test.setTimeout(180_000);
    const p = await pageAs(browser, BASE, 'tmod');
    await openModel(p, area);
    await expect(p.locator('#ban-big'), '135 경고 띠(model.html 472)').toContainText(
      '엔터티 301개 — 업무 영역 권장 상한 300개를 넘었습니다. 계속 편집할 수 있지만 화면이 느려질 수 있습니다. 영역을 나누는 것을 검토하세요.',
      { timeout: 60_000 },
    );
    await expect(toolBtn(p, '엔터티'), '135 막지 않음 — 편집 도구 그대로').not.toHaveAttribute('aria-disabled', 'true');
  });
});
