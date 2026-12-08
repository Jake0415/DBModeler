// P2 끝 관문 보강(T-P2-G6B01 · D-069) — 모델 화면(model) 동작 E2E. 실제 브라우저 · 실제 API · 공동 편집(collab) 서버.
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html + assets/app.js · docs/impl/trace/behaviors/model.json(행 문장). 구현에서 기대를 베끼지 않는다.
// 데이터: tadm이 API로 시스템 · 영역을 만들고(D-043), 모델 내용은 화면(엔터티 · 속성 · 메모)으로, 확정 신청 · 승인은 신청자 · 결재자 세션 API로 만든다
//   (s06과 같은 꼴 — 확정 신청 화면 흐름 자체는 이 파일의 대상이 아니다). DB 직접 쓰기 없음.
// collab: model-history.spec.ts와 같은 꼴 — 이 파일이 API가 받은 고정 포트 · 비밀 파일로 collab을 띄운다(환경 변수가 없으면 준비 단계가 실패 — 건너뛰지 않음).
// 묶음마다 자기 영역을 만든다(describe 단위 beforeAll). 한 시험이 실패하면 작업자가 새로 떠 DB 초기화부터 다시 하므로, 묶음 준비도 그 묶음 안에서 다시 한다.
// 구현이 기대와 다르면 시험을 실패로 둔다(skip · fixme · 기대 완화 없음).
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { getDoc, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });

const ROOT = resolve(__dirname, '../..');
const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
const contexts: BrowserContext[] = [];

// afterAll은 등록 순서대로 돈다 — collab 종료를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록한다(s05 TP2407-01)
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const c of contexts.splice(0)) await c.close().catch(() => undefined);
    await adm?.dispose();
    adm = null;
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
// 모델 화면은 열 때마다 공동 편집 연결 · 판정을 기다린다 — 시험 하나에 30초(기본)는 모자란다
test.beforeEach(() => test.setTimeout(120_000));

/* ───────── collab · 계정 도우미 ───────── */
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE을 실행 명령에 주어야 합니다(API · 웹이 같은 값을 받아야 함)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  if (!isAbsolute(file)) return '환경: COLLAB_RPC_SECRET_FILE은 절대 경로여야 합니다(API는 apps/api 폴더에서 읽음)';
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..') || resolve(file) === resolve(ROOT, 'test-results')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
async function startFixedCollab(): Promise<CollabHandle> {
  const win = process.platform === 'win32';
  execFileSync(win ? 'npx.cmd' : 'npx', ['tsc', '-b', 'apps/collab'], { cwd: ROOT, stdio: 'ignore', shell: win });
  const secretFile = resolve(process.env.COLLAB_RPC_SECRET_FILE!);
  mkdirSync(resolve(secretFile, '..'), { recursive: true });
  writeFileSync(secretFile, `${randomBytes(24).toString('hex')}\n`, { mode: 0o600 });
  const proc = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/collab/dist/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COLLAB_HOST: '127.0.0.1', COLLAB_RPC_PORT: new URL(process.env.COLLAB_RPC_URL!).port, COLLAB_RPC_SECRET_FILE: secretFile },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let err = '';
  proc.stderr!.on('data', (b: Buffer) => (err = (err + b.toString()).slice(-2000)));
  try {
    await new Promise<void>((ok, bad) => {
      const t = setTimeout(() => bad(new Error(`collab이 90초 안에 듣기 시작하지 않았습니다 — ${err.slice(-300)}`)), 90_000);
      let out = '';
      proc.stdout!.on('data', (b: Buffer) => {
        out += b.toString();
        if (/COLLAB_LISTENING \d+/.test(out)) {
          clearTimeout(t);
          ok();
        }
      });
      proc.on('exit', (code) => {
        clearTimeout(t);
        bad(new Error(`collab이 끝났습니다(종료 코드 ${code}) — ${err.slice(-300)}`));
      });
    });
  } catch (e) {
    await stopCollab({ proc, port: 0, url: '', secretFile });
    throw e;
  }
  const port = Number(process.env.COLLAB_PORT);
  return { proc, port, url: `ws://127.0.0.1:${port}`, secretFile };
}

test.beforeAll('준비 — collab · tadm API · ERP · RQMS 시스템', async () => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
  await ensureSystem(adm, 'RQMS', '요구사항관리', 'PostgreSQL');
});

async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(code: string, name: string): Promise<string> {
  const r = await adm!.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
/** 로그인 상태(쿠키)만 가진 컨텍스트 — 로그인 화면 자체는 이 파일의 대상이 아니다. route = collab WebSocket 가로채기(저장 상태 묶음) */
async function openCtx(browser: Browser, id: string, route?: (ctx: BrowserContext) => Promise<void>): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1600, height: 1000 } });
  contexts.push(ctx);
  const r = await ctx.request.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인 상태 만들기`).toBe(200);
  if (route) await route(ctx);
  return ctx.newPage();
}

interface Ver { ver: number; state: string; rev: number; docId: string | null; baseVer?: number | null }
async function versions(api: APIRequestContext, area: string): Promise<Ver[]> {
  const r = await api.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
/** 확정 신청(신청자 세션 API — s06 submitApi와 같음: 저장 순번을 모르니 0으로 보내고 409 frozenSeq면 그 순번으로 다시) */
async function submitApi(api: APIRequestContext, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versions(api, area)).find((x) => x.state === 'edit');
    expect(v, '작업 버전(edit)').toBeTruthy();
    return api.post(`/api/v1/areas/${area}/versions/${v!.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v!.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}
async function approveApi(page: Page, id: string, why: string): Promise<string> {
  const d = (await getDoc(page, id)).doc!;
  const r = await page.request.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why } });
  expect(r.status(), `승인 API — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { step: string }).step;
}

/* ───────── 모델 화면 도우미 ───────── */
const TOOLS = '[role=toolbar][aria-label="캔버스 도구"]';
const toasts = (p: Page) => p.locator('#toasts .toast');
const nodes = (p: Page) => p.locator('#cv [id^="n-"][role="group"]');
const node = (p: Page, eid: string) => p.locator(`#cv [id="n-${eid}"]`);

async function openModel(p: Page, query: string): Promise<void> {
  await p.goto(`/model?${query}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
async function waitSaved(p: Page): Promise<void> {
  await expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });
}
/** 빈 작업본에 화면으로 엔터티 하나 — 시작 안내 [직접 그리기] → 캔버스 클릭 → 이름 → Enter → 저장(서버). 엔터티 id를 돌려준다 */
async function drawFirstEntity(p: Page, name: string): Promise<string> {
  await p.locator('#cv-start-draw').click();
  const cv = p.locator('#cv');
  const box = (await cv.boundingBox())!;
  await cv.click({ position: { x: Math.round(box.width / 3), y: Math.round(box.height / 3) } });
  const input = p.getByLabel('엔터티 이름', { exact: true });
  await expect(input).toBeVisible();
  await input.fill(name);
  await input.press('Enter');
  await expect(toasts(p).last()).toContainText(name);
  await p.keyboard.press('Escape');
  await waitSaved(p);
  const n = nodes(p).first();
  await expect(n).toBeVisible();
  return ((await n.getAttribute('id')) ?? '').slice(2);
}
/** 엔터티 선택 — React Flow 판이 포인터를 가로채는 자리가 있어 노드에 초점 + click 이벤트(s05와 같음) */
async function selectEnt(p: Page, eid: string): Promise<void> {
  const n = node(p, eid);
  await n.focus();
  await n.dispatchEvent('click');
}
async function addAttr(p: Page, eid: string, name: string): Promise<void> {
  await selectEnt(p, eid);
  await p.keyboard.press('Enter');
  const inp = p.locator('input.attr-in');
  await expect(inp).toBeVisible();
  await inp.fill(name);
  await inp.press('Enter');
  await expect(node(p, eid).locator('[data-a]', { hasText: name })).toHaveCount(1);
  await p.keyboard.press('Escape');
  await waitSaved(p);
}
async function addMemo(p: Page, text: string): Promise<void> {
  const tool = p.locator(`${TOOLS} button[data-edit][title^="메모"]`);
  await expect(tool, '메모 도구').toBeVisible({ timeout: 30_000 });
  const memos = p.locator('.memo');
  const before = await memos.count();
  await tool.click();
  await p.locator('#cv').click({ position: { x: 160 + before * 260, y: 200 } });
  await expect(memos).toHaveCount(before + 1);
  const vals = () => p.locator('.memo textarea').evaluateAll((xs) => xs.map((x) => (x as HTMLTextAreaElement).value));
  const idx = (await vals()).indexOf('');
  expect(idx, '새 메모(빈 본문)').toBeGreaterThanOrEqual(0);
  const ta = p.locator('.memo textarea').nth(idx);
  await ta.fill(text);
  await ta.press('Escape');
  await expect.poll(vals).toContain(text);
}
async function openMore(p: Page): Promise<Locator> {
  await p.getByRole('button', { name: '더 보기' }).click();
  const menu = p.getByRole('menu', { name: '더 보기' });
  await expect(menu).toBeVisible();
  return menu;
}
/** 왼쪽 열 [사전] 탭 — 왼쪽 칸이 접혀 있으면(아이콘만) 먼저 펼친다(Ctrl+B와 같은 [접기] 단추) */
async function openDict(p: Page): Promise<void> {
  await expect(p.locator('#lt-d')).toBeAttached({ timeout: 30_000 });
  const col = p.locator('#tr-col');
  if ((await col.getAttribute('aria-expanded')) === 'false') await col.click();
  await openDict(p);
}
const areaOf = (p: Page) => new URL(p.url()).searchParams.get('area');

/* ═════════ 1. 작업 영역 — tmod가 그린 엔터티 하나(속성 2) · 확정본 없음 ═════════ */
test.describe('작업 영역(v1 작업 중 · 확정본 없음)', () => {
  const W_NAME = 'G6B01 작업 영역';
  let W = '';
  let E = ''; // 엔터티 id
  const ENT = 'G6B고객';
  let mod: Page;

  test.beforeAll('준비 — 영역 W · tmod가 엔터티 + 속성 2개를 그린다', async ({ browser }) => {
    test.setTimeout(180_000);
    W = await mkArea('ERP', W_NAME);
    mod = await openCtx(browser, 'tmod');
    await openModel(mod, `area=${W}`);
    E = await drawFirstEntity(mod, ENT);
    await addAttr(mod, E, '비고첫째');
    await addAttr(mod, E, '비고둘째');
  });

  test('[BH-model-001] area=<영역>이면 그 영역 · area가 없거나 모르는 값이면 내가 편집할 수 있는 첫 영역으로 열린다', async () => {
    await openModel(mod, `area=${W}`);
    await expect(mod.locator('h1.crumb')).toHaveText(W_NAME);
    for (const q of ['', 'area=g6b01-unknown-area']) {
      await mod.goto(`/model${q ? `?${q}` : ''}`);
      await expect(mod.locator('#ver'), `‘${q || '(area 없음)'}’ → 모델 화면이 열림(403 · 오류 화면 아님)`).toBeVisible({ timeout: 30_000 });
      const picked = areaOf(mod);
      expect(picked, `‘${q || '(area 없음)'}’ → 주소에 고른 영역`).toBeTruthy();
      expect(picked).not.toBe('g6b01-unknown-area');
      const a = (await (await mod.request.get(`/api/v1/areas/${picked}`)).json()) as { systemCode: string; off: boolean; version: { state: string } };
      // tmod = 외주 모델러 · 담당 ERP → 편집할 수 있는 영역 = ERP · 사용 중 · 작업 중
      expect({ sys: a.systemCode, off: a.off, state: a.version.state }, `‘${q || '(area 없음)'}’ → 편집할 수 있는 첫 영역`).toEqual({ sys: 'ERP', off: false, state: 'edit' });
    }
  });

  test('[BH-model-009] ?focus=<엔터티>&attr=1 — 그 엔터티 선택 · 캔버스 가운데 · 우측 패널 · 속성 행 강조', async () => {
    await openModel(mod, `area=${W}&focus=${E}&attr=1`);
    const n = node(mod, E);
    await expect(n).toHaveClass(/\bsel\b/);
    await expect(mod.locator('#rp-title')).toHaveText(ENT);
    await expect(mod.locator('#sel-info')).toHaveText(`선택: ${ENT}`);
    await expect(mod.locator('#rp-body tr[data-a]').first()).toHaveClass(/\bhl\b/);
    await expect(mod.locator('#rp-body tr[data-a]').nth(1)).not.toHaveClass(/\bhl\b/);
    // 가운데로 — 노드 중심이 캔버스 중심 가까이(가로 · 세로 각각 캔버스 크기의 20% 안)
    await expect
      .poll(async () => {
        const cb = (await mod.locator('#cv').boundingBox())!, nb = (await n.boundingBox())!;
        return Math.abs(nb.x + nb.width / 2 - (cb.x + cb.width / 2)) / cb.width < 0.2 && Math.abs(nb.y + nb.height / 2 - (cb.y + cb.height / 2)) / cb.height < 0.2;
      }, { message: '엔터티가 캔버스 가운데로 옴' })
      .toBe(true);
  });

  test('[BH-model-010] ?sys=1 — 시스템 전체 ERD(영역 묶음 보기)가 바로 열린다', async () => {
    await mod.goto(`/model?area=${W}&sys=1`);
    await expect(mod.locator('#sysview')).toBeVisible({ timeout: 30_000 });
    await expect(mod.locator('#b-sys')).toHaveAttribute('aria-pressed', 'true');
    await expect(mod.locator(`#sysview [data-area="${W}"]`)).toBeVisible();
  });

  test('[BH-model-011] ?view=<보기> 열기 · 주소에 없으면 마지막으로 연 보기 · 모르는 보기면 전체', async () => {
    await openModel(mod, `area=${W}`);
    await selectEnt(mod, E);
    await mod.locator('#viewsel').selectOption('__new');
    const pop = mod.getByRole('dialog', { name: '새 보기' });
    await expect(pop).toBeVisible();
    await pop.locator('input[type=text]').fill('G6B 보기');
    await pop.getByRole('button', { name: '만들기', exact: true }).click();
    await waitSaved(mod);
    const vid = await mod.locator('#viewsel').inputValue();
    expect(vid, '새 보기 id').not.toBe('all');
    // 전체를 연 뒤 주소로 그 보기를 연다
    await openModel(mod, `area=${W}&view=all`);
    await expect(mod.locator('#viewsel')).toHaveValue('all');
    await openModel(mod, `area=${W}&view=${encodeURIComponent(vid)}`);
    await expect(mod.locator('#viewsel')).toHaveValue(vid);
    // 주소에 없으면 마지막으로 연 보기(이 브라우저 기억)
    await openModel(mod, `area=${W}`);
    await expect(mod.locator('#viewsel')).toHaveValue(vid);
    // 모르는 보기 → 전체
    await openModel(mod, `area=${W}&view=g6b-gone`);
    await expect(mod.locator('#viewsel')).toHaveValue('all');
  });

  test('[BH-model-012] ?mode=A — 통합 보기로 전환 안내 토스트 없이 열리고, 주소에 없으면 마지막으로 쓴 보기', async () => {
    await mod.goto(`/model?area=${W}&mode=A`);
    const a = mod.locator('#lp button[data-v="A"]');
    await expect(a).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    await mod.waitForTimeout(1000);
    const texts = await toasts(mod).allTextContents();
    expect(texts.filter((t) => /캔버스 —|보기로 바꿨습니다|전환/.test(t)), '전환 안내 토스트 없음').toEqual([]);
    await openModel(mod, `area=${W}`);
    await expect(a, '주소에 mode가 없으면 마지막으로 쓴 보기(통합)').toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
    // 다음 시험을 위해 논리로 되돌린다
    await mod.locator('#lp button[data-v="L"]').click();
    await expect(mod.locator('#lp button[data-v="L"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('[BH-model-013] 처음 열림 — 배율 100%, 다이어그램 왼쪽 위가 캔버스 왼쪽 위(도구 막대 · 안내 띠 아래)', async () => {
    await openModel(mod, `area=${W}&view=all`);
    const n = node(mod, E);
    await expect(n).toBeVisible();
    await expect(mod.locator('#zl')).toHaveText('100%');
    const cb = (await mod.locator('#cv').boundingBox())!;
    const tb = (await mod.locator(TOOLS).boundingBox())!;
    const ban = mod.locator('#cv-banner');
    const bb = (await ban.isVisible()) ? await ban.boundingBox() : null;
    const top = Math.max(tb.y + tb.height, bb ? bb.y + bb.height : 0);
    const nb = (await n.boundingBox())!;
    expect(nb.x - cb.x, '왼쪽 여백(캔버스 왼쪽 끝 가까이)').toBeGreaterThanOrEqual(0);
    expect(nb.x - cb.x, '왼쪽 여백(캔버스 왼쪽 끝 가까이)').toBeLessThan(80);
    expect(nb.y - top, '위 여백(도구 막대 · 안내 띠 바로 아래)').toBeGreaterThanOrEqual(0);
    expect(nb.y - top, '위 여백(도구 막대 · 안내 띠 바로 아래)').toBeLessThan(80);
  });

  test('[BH-model-018] 닫힌 탭이 남긴 입력 중 속성 — 다시 열면 새로 입력하던 행은 모델에 남지 않는다', async ({ browser }) => {
    const p = await openCtx(browser, 'tmod');
    await openModel(p, `area=${W}`);
    await waitSaved(p);
    await selectEnt(p, E);
    await p.keyboard.press('Enter');
    const inp = p.locator('input.attr-in');
    await expect(inp).toBeVisible();
    await inp.pressSequentially('G6B입력중', { delay: 30 });
    await p.waitForTimeout(1500);
    await p.close();
    await openModel(mod, `area=${W}`);
    await waitSaved(mod);
    await expect(node(mod, E).locator('[data-a]', { hasText: '비고첫째' })).toHaveCount(1);
    await expect(node(mod, E).locator('[data-a]', { hasText: 'G6B입력중' })).toHaveCount(0);
    await expect(mod.locator('body')).not.toContainText('G6B입력중');
  });

  test('[BH-model-024] 경로 ‘<시스템>’ 링크 → 시스템 홈', async () => {
    await openModel(mod, `area=${W}`);
    await mod.getByRole('navigation', { name: '경로' }).getByRole('link', { name: '통합ERP', exact: true }).click();
    await expect(mod).toHaveURL((u) => u.pathname === '/system');
  });

  test('[BH-model-025] 머리 — 영역 이름(제목 · 브라우저 제목 ‘모델 · <영역>’) · 마우스를 올리면 전체 글자 툴팁', async () => {
    await openModel(mod, `area=${W}`);
    const h1 = mod.locator('h1.crumb');
    await expect(h1).toHaveText(W_NAME);
    await expect(h1).toHaveAttribute('title', W_NAME);
    await expect(mod).toHaveTitle(new RegExp(`^모델 · ${W_NAME} · `));
  });

  test('[BH-model-026] 영역 화면 메뉴 — 모델(지금 화면) · 표준 맞추기 · DDL · 산출물은 같은 영역의 그 화면으로', async () => {
    await openModel(mod, `area=${W}`);
    const nav = mod.getByRole('navigation', { name: `${W_NAME} 화면` });
    await expect(nav.getByRole('link', { name: '모델', exact: true })).toHaveAttribute('aria-current', 'page');
    for (const [label, path] of [['표준 맞추기', '/standardize'], ['DDL', '/ddl'], ['산출물', '/outputs']] as const) {
      await openModel(mod, `area=${W}`);
      await mod.getByRole('navigation', { name: `${W_NAME} 화면` }).getByRole('link', { name: label, exact: true }).click();
      await expect(mod, `${label} → ${path}?area=<영역>`).toHaveURL((u) => u.pathname === path && u.searchParams.get('area') === W);
    }
  });

  test('[BH-model-027] 편집할 때마다 ‘표준 맞추기’ 메뉴 숫자 배지 = 준수율 막대의 미준수 수(0이면 숨김)', async () => {
    await openModel(mod, `area=${W}`);
    const bar = mod.getByText(/미준수 \d+/).first();
    await expect(bar, '준수율 막대의 ‘미준수 <n>’').toBeVisible({ timeout: 10_000 });
    const n = Number(/미준수 (\d+)/.exec((await bar.textContent()) ?? '')![1]);
    const badge = mod.getByRole('navigation', { name: `${W_NAME} 화면` }).getByRole('link', { name: /표준 맞추기/ });
    if (n) await expect(badge).toContainText(String(n));
    // 미준수 속성 하나를 더하면 바로 바뀐다
    await addAttr(mod, E, '비고셋째');
    await expect(mod.getByText(new RegExp(`미준수 ${n + 1}`)).first()).toBeVisible();
    await expect(badge).toContainText(String(n + 1));
  });

  test('[BH-model-028] 버전 배지 — 첫 작업 버전 ‘v1 작업 중’ · 툴팁 ‘확정본 없음 — 첫 작업 버전’', async () => {
    await openModel(mod, `area=${W}`);
    await expect(mod.locator('#ver')).toHaveText('v1 작업 중');
    await expect(mod.locator('#ver')).toHaveAttribute('title', /확정본 없음 — 첫 작업 버전/);
  });

  test('[BH-model-039] [⋯] — 열면 첫 항목에 포커스 · 다시 누르기 · 바깥 클릭 · Esc(포커스 복귀)로 닫힘', async () => {
    await openModel(mod, `area=${W}`);
    const btn = mod.getByRole('button', { name: '더 보기' });
    const menu = await openMore(mod);
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await btn.click();
    await expect(menu).toBeHidden();
    await openMore(mod);
    await mod.locator('h1.crumb').click();
    await expect(menu).toBeHidden();
    await openMore(mod);
    await mod.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(btn).toBeFocused();
  });

  test('[BH-model-040] ⋯ ‘모델 엑셀 가져오기’ → import-excel?area=<영역>', async () => {
    await openModel(mod, `area=${W}`);
    await (await openMore(mod)).getByRole('menuitem', { name: '모델 엑셀 가져오기' }).click();
    await expect(mod).toHaveURL((u) => u.pathname === '/import-excel' && u.searchParams.get('area') === W);
  });

  test('[BH-model-041] ⋯ ‘DDL 가져오기’ → import?area=<영역>', async () => {
    await openModel(mod, `area=${W}`);
    await (await openMore(mod)).getByRole('menuitem', { name: 'DDL 가져오기' }).click();
    await expect(mod).toHaveURL((u) => u.pathname === '/import' && u.searchParams.get('area') === W);
  });

  test('[BH-model-044] 확정본이 없는 영역 — ⋯ 메뉴에 ‘확정본과 비교’ 항목이 없다', async () => {
    await openModel(mod, `area=${W}`);
    const menu = await openMore(mod);
    await expect(menu.getByRole('menuitem').first()).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /확정본과 비교/ })).toHaveCount(0);
    await mod.keyboard.press('Escape');
  });

  test('[BH-model-054] 막음이 있으면 [확정 신청 <n>] 배지 · 툴팁 · 누르면 ‘모델 검증’ 패널', async () => {
    await openModel(mod, `area=${W}`);
    await waitSaved(mod);
    const b = mod.locator('#confirm-btn');
    await expect(b).toBeVisible();
    await expect(b).toContainText('확정 신청');
    const badge = b.locator('.cb-n');
    await expect(badge).toHaveText(/^\d+$/, { timeout: 30_000 });
    const n = Number(await badge.textContent());
    expect(n, '막음 수 > 0(PK · 정의 없음 · 미준수)').toBeGreaterThan(0);
    // 목업 model.html 496줄 — ‘신청 전에 풀 것 <n>건 … — 눌러서 모델 검증을 엽니다’
    await expect(b).toHaveAttribute('title', new RegExp(`${n}건.*눌러서 모델 검증을 엽니다`));
    await b.click();
    const pn = mod.locator('#pn-check');
    await expect(pn).toBeVisible();
    await expect(pn).toContainText('모델 검증');
  });

  test('[BH-model-057] 모델러 역할이 없는 DA — [확정 신청] 흐리게 · 툴팁 · 누르면 같은 문구 토스트', async ({ browser }) => {
    const p = await openCtx(browser, 'tda');
    await openModel(p, `area=${W}`);
    const b = p.locator('#confirm-btn');
    await expect(b, 'DA에게도 버튼이 흐리게 보인다(목업 — 숨김 아님)').toBeVisible({ timeout: 30_000 });
    await expect(b).toHaveAttribute('aria-disabled', 'true');
    const tip = '확정 신청은 모델러 역할만 할 수 있습니다';
    expect(`${await b.getAttribute('title')} ${await b.getAttribute('data-tip')}`).toContain(tip);
    await b.click({ force: true }); // aria-disabled = Playwright가 ‘사용 불가’로 보고 기다린다 — 사람이 누르는 것과 같게 강제

    await expect(toasts(p).last()).toContainText(tip);
    await p.context().close();
  });

  test('[BH-model-064] 준수율 막대 — 준수율 % · 미준수 · 예외 · 비대상 수, 엔터티 없는 영역은 ‘미산정’ 배지', async ({ browser }) => {
    await openModel(mod, `area=${W}`);
    await expect(mod.getByText(/준수율\s*\d+%/).first(), '준수율 <n>%').toBeVisible({ timeout: 10_000 });
    for (const k of ['미준수', '예외', '비대상']) await expect(mod.getByText(new RegExp(`${k} \\d+`)).first(), `‘${k} <n>’`).toBeVisible();
    const empty = await mkArea('ERP', 'G6B01 빈 영역');
    const p = await openCtx(browser, 'tmod');
    await openModel(p, `area=${empty}`);
    const na = p.getByText('미산정', { exact: true }).first();
    await expect(na, '엔터티 없는 영역 = ‘미산정’').toBeVisible({ timeout: 10_000 });
    await expect(na).toHaveAttribute('title', '엔터티 · 속성이 없어 준수율을 계산하지 않았습니다');
    await p.context().close();
  });

  test('[BH-model-065] ‘미준수 <n>’ 클릭 — 미준수 속성이 있는 첫 엔터티로 이동 · 선택 · 토스트', async () => {
    await openModel(mod, `area=${W}`);
    await mod.getByText(/미준수 \d+/).first().click({ timeout: 10_000 });
    await expect(node(mod, E)).toHaveClass(/\bsel\b/);
    await expect(toasts(mod).last()).toContainText(`미준수 속성이 있는 ‘${ENT}’`);
  });

  test('[BH-model-066] ‘예외 <n>’ · ‘비대상 <n>’ 클릭 → standardize?f=ex|na&area=<영역>', async () => {
    for (const [k, f] of [['예외', 'ex'], ['비대상', 'na']] as const) {
      await openModel(mod, `area=${W}`);
      await mod.getByText(new RegExp(`^${k} \\d+$`)).first().click({ timeout: 10_000 });
      await expect(mod, `${k} → standardize?f=${f}`).toHaveURL((u) => u.pathname === '/standardize' && u.searchParams.get('f') === f && u.searchParams.get('area') === W);
    }
  });

  test('[BH-model-068] 준수율 막대 ‘모델 검증 막음 <n> · 경고 <n>’ 클릭 — 모델 검증 패널 · 막음 수 = [확정 신청] 배지', async () => {
    await openModel(mod, `area=${W}`);
    await waitSaved(mod);
    const badge = mod.locator('#confirm-btn .cb-n');
    await expect(badge).toHaveText(/^\d+$/, { timeout: 30_000 });
    const item = mod.getByText(/모델 검증 막음 \d+ · 경고 \d+/).first();
    await expect(item, '‘모델 검증 막음 <n> · 경고 <n>’').toBeVisible({ timeout: 10_000 });
    expect(Number(/막음 (\d+)/.exec((await item.textContent()) ?? '')![1]), '막음 수 = [확정 신청] 배지').toBe(Number(await badge.textContent()));
    await item.click();
    await expect(mod.locator('#pn-check')).toBeVisible();
  });

  test('[BH-model-069] 엔터티 선택 · 해제 — 오른쪽 끝 ‘선택: <엔터티>’ / ‘선택 없음’', async () => {
    await openModel(mod, `area=${W}`);
    await expect(mod.locator('#sel-info')).toHaveText('선택 없음');
    await selectEnt(mod, E);
    await expect(mod.locator('#sel-info')).toHaveText(`선택: ${ENT}`);
    // 해제 = 캔버스 빈 곳 클릭(오른쪽 아래 — 엔터티 · 미니맵 · 도구에서 떨어진 자리)
    const cb = (await mod.locator('#cv').boundingBox())!;
    await mod.mouse.click(cb.x + cb.width * 0.6, cb.y + cb.height * 0.75);
    await expect(mod.locator('#sel-info')).toHaveText('선택 없음');
  });

  test('[BH-model-070] 왼쪽 열 [사전] 탭 — 사전 칸이 열리고 검색창에 포커스', async () => {
    await openModel(mod, `area=${W}`);
    await openDict(mod);
    await expect(mod.locator('#dict-q')).toBeVisible();
    await expect(mod.locator('#dict-q')).toBeFocused();
  });

  test('[BH-model-071] 사전 검색 — 용어명 · 약어(대문자 비교)로 바로 거름, 처음 80건 · 더 있으면 ‘<n>건 중 80건 — …’', async () => {
    await openModel(mod, `area=${W}`);
    await openDict(mod);
    const q = mod.locator('#dict-q');
    const items = mod.locator('#dict .dict-item');
    await q.fill('번호');
    await expect(items).toHaveCount(80, { timeout: 15_000 });
    await expect(mod.locator('#dict')).toContainText(/\d+건 중 80건 — 이름이나 약어를 더 입력하세요/);
    for (const t of await items.locator('.l1 b').allTextContents()) expect(t, '용어명에 ‘번호’').toContain('번호');
    // 약어(소문자로 입력해도 대문자로 비교)
    const abbr = ((await items.first().locator('.l2').textContent()) ?? '').split(' · ')[0]!.trim();
    const name = ((await items.first().locator('.l1 b').textContent()) ?? '').trim();
    expect(abbr).toMatch(/^[A-Z0-9_]+$/);
    await q.fill(abbr.toLowerCase());
    await expect(items.filter({ has: mod.locator('.l1 b', { hasText: new RegExp(`^${name}$`) }) }).first(), `약어 ${abbr.toLowerCase()} → ${name}`).toBeVisible({ timeout: 15_000 });
  });

  test('[BH-model-072] 맞는 용어가 없으면 ‘‘<검색어>’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.’', async () => {
    await openModel(mod, `area=${W}`);
    await openDict(mod);
    await mod.locator('#dict-q').fill('뷁뷁없는말');
    await expect(mod.locator('#dict')).toContainText('‘뷁뷁없는말’에 맞는 표준 용어가 없습니다 — 아래 [후보 등록]으로 후보 큐에 올리세요.', { timeout: 15_000 });
    await expect(mod.locator('#dict .dict-item')).toHaveCount(0);
  });

  test('[BH-model-073] 사전 목록 항목 — 용어명 · 출처 배지, 둘째 줄 ‘약어 · 도메인’', async () => {
    await openModel(mod, `area=${W}`);
    await openDict(mod);
    await mod.locator('#dict-q').fill('고객명');
    const it = mod.locator('#dict .dict-item').first();
    await expect(it).toBeVisible({ timeout: 15_000 });
    await expect(it.locator('.l1 b')).toHaveText(/고객명/);
    await expect(it.locator('.l1 .badge').first()).toHaveText(/^(공통|기관|신청 중 · .+)$/);
    await expect(it.locator('.l2')).toHaveText(/^[A-Z0-9_]+ · \S.*$/);
  });

  test('[BH-model-074] 사전 ‘용어 · 단어 · 도메인’ 칩 — 누른 칩 하나만 켜짐', async () => {
    await openModel(mod, `area=${W}`);
    await openDict(mod);
    const grp = mod.getByRole('group', { name: '사전 종류' });
    for (const c of ['단어', '도메인', '용어']) {
      await grp.getByRole('button', { name: c, exact: true }).click();
      for (const o of ['용어', '단어', '도메인']) await expect(grp.getByRole('button', { name: o, exact: true }), `${c} 누름 → ${o}`).toHaveAttribute('aria-pressed', String(o === c));
    }
  });

  /** 사전 항목을 HTML 끌어 놓기로 — dragstart(항목) → dragover/drop(대상). 같은 DataTransfer를 쓴다(Playwright 문서의 dispatchEvent 꼴) */
  async function dragTerm(p: Page, q: string) {
    await openDict(p);
    await p.locator('#dict-q').fill(q);
    const it = p.locator('#dict .dict-item').first();
    await expect(it).toBeVisible({ timeout: 15_000 });
    const name = ((await it.locator('.l1 b').textContent()) ?? '').trim();
    const abbr = ((await it.locator('.l2').textContent()) ?? '').split(' · ')[0]!.trim();
    const dt = await p.evaluateHandle(() => new DataTransfer());
    await it.dispatchEvent('dragstart', { dataTransfer: dt });
    return { name, abbr, dt };
  }

  test('[BH-model-075] 용어를 엔터티 위로 끄는 동안 — 캔버스가 놓기 상태 · 마우스 아래 엔터티 강조', async () => {
    await openModel(mod, `area=${W}`);
    const { dt } = await dragTerm(mod, '고객명');
    await expect(mod.locator('#cv'), '캔버스 놓기 상태').toHaveClass(/\bdropping\b/);
    await node(mod, E).dispatchEvent('dragover', { dataTransfer: dt });
    await expect(node(mod, E), '마우스 아래 엔터티 강조').toHaveClass(/\bdrop\b/);
    await mod.locator('#dict .dict-item').first().dispatchEvent('dragend', { dataTransfer: dt });
    await expect(mod.locator('#cv')).not.toHaveClass(/\bdropping\b/);
  });

  test('[BH-model-076] 용어를 엔터티 위에 놓기 — 그 용어의 속성 추가 · 선택 · 우측 패널 · 토스트', async () => {
    await openModel(mod, `area=${W}`);
    const { name, abbr, dt } = await dragTerm(mod, '고객명');
    const n = node(mod, E);
    await n.dispatchEvent('dragover', { dataTransfer: dt });
    await n.dispatchEvent('drop', { dataTransfer: dt });
    await expect(toasts(mod).last()).toContainText(`‘${name}’`);
    await expect(toasts(mod).last()).toContainText(`${ENT}에 속성으로 추가했습니다 · ${abbr}`);
    await expect(n.locator('[data-a]', { hasText: name })).toHaveCount(1);
    await expect(mod.locator('#rp-title'), '선택 · 우측 패널').toHaveText(ENT);
    await waitSaved(mod);
  });

  test('[BH-model-077] 용어를 엔터티가 아닌 곳에 놓기 — 추가하지 않고 ‘엔터티 위에 놓으세요’', async () => {
    await openModel(mod, `area=${W}`);
    const before = await node(mod, E).locator('[data-a]').count();
    const { dt } = await dragTerm(mod, '주문번호');
    const pane = mod.locator('#cv .react-flow__pane');
    await pane.dispatchEvent('dragover', { dataTransfer: dt });
    await pane.dispatchEvent('drop', { dataTransfer: dt });
    await expect(toasts(mod).last()).toContainText('엔터티 위에 놓으세요');
    await expect(node(mod, E).locator('[data-a]')).toHaveCount(before);
  });
});

/* ═════════ 2. 담당 밖 모델러 ═════════ */
test.describe('담당 시스템 밖', () => {
  test('[BH-model-056] 담당 시스템이 아닌 모델러(tmodin → RQMS 영역) — [확정 신청] 흐리게 · 툴팁 · 누르면 같은 문구 토스트', async ({ browser }) => {
    const R = await mkArea('RQMS', 'G6B01 담당 밖 영역');
    const p = await openCtx(browser, 'tmodin');
    await openModel(p, `area=${R}`);
    const b = p.locator('#confirm-btn');
    await expect(b).toBeVisible({ timeout: 30_000 });
    await expect(b).toHaveAttribute('aria-disabled', 'true');
    const tip = '담당 시스템이 아니라 확정 신청할 수 없습니다';
    expect(`${await b.getAttribute('title')} ${await b.getAttribute('data-tip')}`).toContain(tip);
    await b.click({ force: true });
    await expect(toasts(p).last()).toContainText(tip);
  });
});

/* ═════════ 3. 확정 · 검토 · 사본 — C(v1 확정) · D(v1 확정 → v2 작업) · R(v1 검토 중) ═════════ */
test.describe('확정 · 검토 · 사본', () => {
  let C = '', D = '', R = '', W2 = '';
  let docD1 = '', docR = '';
  let mod: Page, da: Page, own: Page;

  test.beforeAll('준비 — 영역 C · D · R · W2를 메모로 만들고 C · D는 확정(D는 v2 작업 시작) · R은 신청만', async ({ browser }) => {
    test.setTimeout(300_000);
    C = await mkArea('ERP', 'G6B01 확정 영역');
    D = await mkArea('ERP', 'G6B01 다음 버전 영역');
    R = await mkArea('ERP', 'G6B01 검토 영역');
    W2 = await mkArea('ERP', 'G6B01 다른 작업 영역');
    mod = await openCtx(browser, 'tmod');
    da = await openCtx(browser, 'tda');
    own = await openCtx(browser, 'town');
    await da.goto('/approvals');
    await own.goto('/approvals');
    for (const [a, t] of [[C, 'G6B 확정 메모'], [D, 'G6B 다음 메모'], [R, 'G6B 검토 메모']] as const) {
      await openModel(mod, `area=${a}`);
      await addMemo(mod, t);
      await waitSaved(mod);
    }
    for (const a of [C, D]) {
      const d = await submitApi(mod.request, a, 'G6B01 준비 — v1 확정 신청');
      expect(await approveApi(da, d, 'G6B01 DA 승인')).toBe('final');
      expect(await approveApi(own, d, 'G6B01 최종 승인')).toBe('done');
      if (a === D) docD1 = d;
    }
    const nx = await mod.request.post(`/api/v1/areas/${D}/versions/1/next`, { headers: { 'idempotency-key': randomUUID() } });
    expect([200, 201], `D 다음 작업 버전 v2 — ${await nx.text()}`).toContain(nx.status());
    docR = await submitApi(mod.request, R, 'G6B01 준비 — 검토 중으로');
    expect((await versions(mod.request, C)).find((x) => x.ver === 1)?.state).toBe('confirmed');
    expect((await versions(mod.request, D)).find((x) => x.ver === 2)?.state).toBe('edit');
    expect((await versions(mod.request, R)).find((x) => x.ver === 1)?.state).toBe('review');
  });

  // 확정 배지 ‘v<n> 확정본’은 사본(?snap=) 시험(004 · 045 · 005)에서 본다 — 확정하면 서버가 다음 작업 버전을 바로 연다(060 실패 참고)
  test('[BH-model-028] 버전 배지 — 검토 중 ‘v1 · 검토 중…’(목업 2843줄 v<n> · workLabel) · 다음 작업 ‘v2 작업 중’(툴팁 ‘v1 확정본 기준’)', async () => {
    await openModel(mod, `area=${R}`);
    await expect(mod.locator('#ver')).toHaveText(/^v1 · 검토 중/);
    await openModel(mod, `area=${D}`);
    await expect(mod.locator('#ver')).toHaveText('v2 작업 중');
    await expect(mod.locator('#ver')).toHaveAttribute('title', /v1 확정본 기준/);
  });

  test('[BH-model-058] 검토 중 · 내가 신청자 — 버튼이 [회수] · 누르면 ‘확정 신청 회수 · <문서>’ 창', async () => {
    await openModel(mod, `area=${R}`);
    const b = mod.locator('#confirm-btn');
    await expect(b).toHaveText('회수', { timeout: 30_000 });
    await b.click();
    const dlg = mod.getByRole('dialog');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole('heading').first()).toHaveText(`확정 신청 회수 · ${docR}`);
    await mod.keyboard.press('Escape');
  });

  test('[BH-model-059] 검토 중 · 신청자가 아닌 사람(tmodin) — [확정 신청] 버튼이 숨겨진다', async ({ browser }) => {
    const p = await openCtx(browser, 'tmodin');
    await openModel(p, `area=${R}`);
    await p.waitForTimeout(1500);
    await expect(p.locator('#confirm-btn')).toHaveCount(0);
    await p.context().close();
  });

  test('[BH-model-060] 확정본(다음 작업 버전 없음) — 버튼이 [v2 작업 시작](주 버튼)', async () => {
    await openModel(mod, `area=${C}`);
    const b = mod.locator('#confirm-btn');
    await expect(b).toHaveText('v2 작업 시작', { timeout: 30_000 });
    await expect(b).toHaveClass(/\bprimary\b/);
  });

  test('[BH-model-062] [v2 작업 시작] — 편집 권한 없는 DA: 시작하지 않고 이유 토스트', async () => {
    await openModel(da, `area=${C}`);
    const b = da.locator('#confirm-btn');
    await expect(b).toHaveText('v2 작업 시작', { timeout: 30_000 });
    await b.click();
    await expect(toasts(da).last()).toContainText('모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다');
    expect((await versions(da.request, C)).map((v) => `${v.ver}:${v.state}`), '다음 버전이 생기지 않음').toEqual(['1:confirmed']);
  });

  test('[BH-model-043] ⋯ ‘v1 확정본과 비교’ — 확정본 대비 바뀐 수 토스트', async () => {
    await openModel(mod, `area=${D}`);
    const menu = await openMore(mod);
    const it = menu.getByRole('menuitem', { name: 'v1 확정본과 비교' });
    await expect(it).toBeVisible();
    await it.click();
    await expect(toasts(mod).last()).toContainText(/v1 확정본 대비: 엔터티 \+\d+ −\d+, 속성 \+\d+ −\d+, 변경 \d+|v1 확정본과 같습니다 — 바뀐 곳이 없습니다/);
  });

  test('[BH-model-045] ⋯ ‘v1 확정본 보기’ → model?area=<영역>&snap=<확정 문서> 조회 전용', async () => {
    await openModel(mod, `area=${D}`);
    await (await openMore(mod)).getByRole('menuitem', { name: 'v1 확정본 보기' }).click();
    await expect(mod).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === D && u.searchParams.get('snap') === docD1);
    await expect(mod.locator('#ver')).toContainText('v1 확정본');
    await expect(mod.locator('#ban-lock'), '조회 전용 배너').toContainText('조회 전용');
  });

  test('[BH-model-004] ?snap=<이 영역 확정 문서> — 사본 조회 전용 · 배지 ‘v1 확정본’ · 잠금 배너(작업 버전이 다르면 ‘지금 작업 버전은 v2입니다.’)', async () => {
    await openModel(mod, `area=${D}&snap=${docD1}`);
    await expect(mod.locator('#ver')).toHaveText('v1 확정본');
    const ban = mod.locator('#ban-lock');
    await expect(ban).toContainText(`${docD1} · v1`);
    await expect(ban).toContainText('신청 시점에 저장된 사본 그대로 조회 전용으로 보여 줍니다.');
    await expect(ban).toContainText('지금 작업 버전은 v2입니다.');
    await expect(mod.locator('.memo textarea').first()).toHaveValue('G6B 다음 메모', { timeout: 30_000 });
  });

  test('[BH-model-063] 이전 확정본 사본을 보는 중 · 더 새 작업 버전 — [v2 작업 버전 열기] → 작업본 주소', async () => {
    await openModel(mod, `area=${D}&snap=${docD1}`);
    const b = mod.locator('#confirm-btn');
    await expect(b).toHaveText('v2 작업 버전 열기', { timeout: 30_000 });
    await b.click();
    await expect(mod).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === D && !u.searchParams.has('snap'));
    await expect(mod.locator('#ver')).toHaveText('v2 작업 중');
  });

  test('[BH-model-026] 제출 사본을 보는 중 — 영역 메뉴 DDL · 산출물도 그 사본 기준(&snap=)', async () => {
    await openModel(mod, `area=${D}&snap=${docD1}`);
    const nav = mod.getByRole('navigation', { name: /화면$/ });
    await expect(nav.getByRole('link', { name: '모델', exact: true })).toHaveAttribute('aria-current', 'page');
    for (const label of ['DDL', '산출물']) {
      const href = (await nav.getByRole('link', { name: label, exact: true }).getAttribute('href')) ?? '';
      const u = new URL(href, BASE);
      expect({ area: u.searchParams.get('area'), snap: u.searchParams.get('snap') }, `${label} 링크 = 사본 기준`).toEqual({ area: D, snap: docD1 });
    }
  });

  test('[BH-model-005] ?snap=<다른 영역의 모델 문서> — 그 문서의 영역 주소로 바뀐다', async () => {
    await mod.goto(`/model?area=${W2}&snap=${docD1}`);
    await expect(mod).toHaveURL((u) => u.searchParams.get('area') === D && u.searchParams.get('snap') === docD1, { timeout: 30_000 });
    await expect(mod.locator('#ver')).toHaveText('v1 확정본');
  });

  test('[BH-model-006] ?snap=<없는 문서> — 작업본을 대신 보여 주지 않음 · ‘열 수 없음’ · 위험 배너 · [결재함] · [확정 신청] 숨김', async () => {
    const bad = 'REQ-0000';
    await openModel(mod, `area=${D}&snap=${bad}`);
    await expect(mod.locator('#ver')).toHaveText('열 수 없음');
    const ban = mod.locator('#ban-lock');
    await expect(ban).toContainText(`${bad} — 이 업무 영역의 모델 확정 문서가 아니거나, 없거나 볼 수 없는 문서입니다. 작업본을 대신 보여 주지 않습니다.`);
    await expect(ban.getByRole('link', { name: '결재함' })).toBeVisible();
    await expect(mod.locator('#confirm-btn')).toHaveCount(0);
    await mod.waitForTimeout(1500);
    await expect(mod.locator('.memo'), '작업본(메모)을 그리지 않음').toHaveCount(0);
    // <값>은 글자로만 — 태그로 해석하지 않는다
    const xss = '<img src=x onerror="window.__g6b=1">';
    await openModel(mod, `area=${D}&snap=${encodeURIComponent(xss)}`);
    await expect(mod.locator('#ban-lock')).toContainText(xss);
    expect(await mod.evaluate(() => (window as unknown as { __g6b?: number }).__g6b ?? 0)).toBe(0);
  });

  test('[BH-model-061] [v2 작업 시작] 클릭 — 다음 작업 버전을 열고 알림 ‘v2 작업 버전을 시작했습니다 — v1 확정본을 기준으로 변경을 기록합니다’', async () => {
    await openModel(mod, `area=${C}`);
    const b = mod.locator('#confirm-btn');
    await expect(b).toHaveText('v2 작업 시작', { timeout: 30_000 });
    await expect(b, '시작할 수 있음(흐리게 아님)').not.toHaveAttribute('aria-disabled', 'true');
    await b.click();
    await expect(toasts(mod).last()).toContainText('v2 작업 버전을 시작했습니다 — v1 확정본을 기준으로 변경을 기록합니다');
    await expect(mod.locator('#ver')).toHaveText('v2 작업 중', { timeout: 30_000 });
    expect((await versions(mod.request, C)).find((v) => v.ver === 2)?.state).toBe('edit');
  });
});

/* ═════════ 4. 저장 상태 — 다른 탭에서 확정 신청(쓰기 보류 중) ═════════ */
test.describe('저장 상태', () => {
  test('[BH-model-033] 저장 시 — 다른 탭에서 이 버전이 확정 신청됨: 쓰지 않고 ‘v1은 다른 탭에서 확정 신청됐습니다 — 이 탭의 편집은 저장하지 않았습니다’ + [새로고침]', async ({ browser }) => {
    test.setTimeout(120_000);
    const S = await mkArea('ERP', 'G6B01 저장 상태 영역');
    // collab WebSocket을 가로채 페이지 → 서버 쓰기만 잠시 붙잡는다(서버 → 페이지 알림은 그대로) — ‘저장하려는 순간’에 다른 탭 신청이 먼저 끝난 상황
    const hold = { on: false, buf: [] as Array<string | Buffer>, srv: [] as WebSocketRoute[] };
    const p = await openCtx(browser, 'tmod', (ctx) =>
      ctx.routeWebSocket(/\/collab/, (ws) => {
        const srv = ws.connectToServer();
        hold.srv.push(srv);
        ws.onMessage((m) => (hold.on ? hold.buf.push(m) : srv.send(m)));
        srv.onMessage((m) => ws.send(m));
        ws.onClose((code, reason) => void srv.close({ code, reason }).catch(() => undefined));
        srv.onClose((code, reason) => void ws.close({ code, reason }).catch(() => undefined));
      }),
    );
    await openModel(p, `area=${S}`);
    await addMemo(p, 'G6B 저장된 메모');
    await waitSaved(p);
    hold.on = true;
    await addMemo(p, 'G6B 보류된 메모');
    // 다른 탭(같은 사용자 세션 API) — 확정 신청
    await submitApi(p.request, S, 'G6B01 다른 탭 신청');
    const t = toasts(p).filter({ hasText: '다른 탭에서' }).last();
    await expect(t).toContainText('v1은 다른 탭에서 확정 신청됐습니다 — 이 탭의 편집은 저장하지 않았습니다', { timeout: 30_000 });
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    hold.on = false;
    await p.context().close();
  });
});

/* ═════════ 5. 표준 맞추기에서 [모델에 반영] 뒤 도착 ═════════ */
test.describe('표준 맞추기 반영 도착', () => {
  // 표준 맞추기 판정(머리 · 행)은 worker(judge)가 만든다 — Playwright webServer에는 worker가 없어 이 묶음이 띄운다(s16과 같음)
  let worker: ChildProcess | null = null;
  test.beforeAll('worker 띄우기', async () => {
    test.setTimeout(120_000);
    worker = await startImportWorker();
  });
  test.afterAll('worker 끄기', () => {
    stopImportWorker(worker);
    worker = null;
  });
  test('[BH-model-014] 표준 맞추기 [선택 적용] → 모델 도착 — 고른 행만 반영하고 ‘표준 맞추기 반영 — 모델 변경 <n>건’ + [실행 취소]', async ({ browser }) => {
    test.setTimeout(180_000);
    const A = await mkArea('ERP', 'G6B01 표준 반영 영역');
    const p = await openCtx(browser, 'tmod');
    await openModel(p, `area=${A}`);
    const e = await drawFirstEntity(p, 'G6B주문');
    // 사전에 있는 용어 이름을 고르지 않고 입력 → ‘사전에 있음’(적용 가능) 행
    await addAttr(p, e, '고객명');
    await p.goto(`/standardize?area=${A}`);
    await expect(p.locator('#rows tr[data-id]').first()).toBeVisible({ timeout: 60_000 });
    const n = Number(/(\d+)건 선택/.exec((await p.locator('#sd-n').textContent()) ?? '')?.[1] ?? '0');
    expect(n, '기본 선택(사전에 있음) 행 수').toBeGreaterThan(0);
    await p.locator('#sd-apply').click();
    const dlg = p.locator('#mo-apply');
    await expect(dlg).toBeVisible();
    await dlg.locator('#ap-go').click();
    await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === A, { timeout: 60_000 });
    const t = toasts(p).filter({ hasText: '표준 맞추기' }).first();
    await expect(t).toContainText(`표준 맞추기 반영 — 모델 변경 ${n}건`, { timeout: 30_000 });
    await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  });
});
