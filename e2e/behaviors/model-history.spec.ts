// 작업본 기록(T-P2-406r2 — BH-model-519 · 520 · 521) — 실제 API(406kb)와 collab 묶음 checkpoint_restore로 목록 · 고른 항목 되돌리기 1건.
// 기대 근거(목업 = 사양): model.html drawWork 2427 ~ 2452(작업본 시점 목록 · ‘하루 첫 저장’) · cpCompare 2532 ~ 2580(시점 비교 · 고른 항목 되돌리기 ·
//   ‘지운 항목으로’) · behaviors/model.json BH-model-519 ~ 521 · 설계 §13.1(되돌리기 = 서버 한 트랜잭션 · ‘되돌리기 직전’ 시점).
// collab: 되돌리기는 collab 내부 RPC가 필요하다(Playwright webServer에는 collab이 없다). s25와 같은 꼴 — 이 파일이 collab을 띄우고,
//   API · 웹은 실행 환경 변수 COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE(test-results/ 아래 절대 경로)을 받는다. 변수가 없으면 준비 단계가
//   ‘환경: collab RPC 미설정’으로 실패한다(건너뛰지 않는다). collab-server.ts(407 몫)는 고치지 않고 끄기만 가져다 쓴다.
// 데이터: tadm이 API로 시스템 · 영역을 만든다(D-043). 모델 내용 · 되돌리기는 화면으로, API는 확인(GET)에만.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { openAs } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
// 직렬(serial)로 묶지 않는다 — 공통 준비(collab · 영역 · 그리기)는 beforeAll이 하고, 목록 · 되돌리기 시험은 각각 실행된다(TP2406r2-06).
// 한 시험이 실패하면 Playwright가 작업자를 새로 띄워 beforeAll(DB 초기화 · 준비)부터 다시 하므로 다음 시험도 건너뛰지 않는다.

const ROOT = resolve(__dirname, '../..');
const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let page: Page | null = null;
let areaId = '';

// afterAll은 등록 순서대로 돈다 — collab 종료를 DB 복원(resetScenarioBeforeAll의 afterAll)보다 먼저 등록한다(s05 TP2407-01)
test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    await page?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/** 실행 환경 변수 확인 — 없거나 틀리면 이유 문장 */
function collabEnvProblem(): string | null {
  const url = process.env.COLLAB_RPC_URL, file = process.env.COLLAB_RPC_SECRET_FILE, ws = process.env.COLLAB_PORT;
  if (!url || !file || !ws) return '환경: collab RPC 미설정 — COLLAB_PORT · COLLAB_RPC_URL · COLLAB_RPC_SECRET_FILE을 실행 명령에 주어야 합니다(API · 웹이 같은 값을 받아야 함)';
  const u = new URL(url);
  if (!['127.0.0.1', 'localhost'].includes(u.hostname) || !u.port) return `환경: COLLAB_RPC_URL은 이 컴퓨터의 고정 포트여야 합니다(${u.host})`;
  // API는 apps/api 폴더에서 돈다 — 상대 경로면 다른 파일을 읽어 collab이 401로 거절한다
  if (!isAbsolute(file)) return '환경: COLLAB_RPC_SECRET_FILE은 절대 경로여야 합니다(API는 apps/api 폴더에서 읽음)';
  const rel = relative(resolve(ROOT, 'test-results'), resolve(file));
  if (rel.startsWith('..') || resolve(file) === resolve(ROOT, 'test-results')) return '환경: COLLAB_RPC_SECRET_FILE은 test-results/ 아래여야 합니다';
  return null;
}
/** API가 시작 때 받은 고정 포트 · 비밀 파일로 collab을 띄운다 */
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

async function ensureSystem(api: APIRequestContext, code: string, name: string, dbms: string) {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} 만들기 — ${await r.text()}`).toBe(201);
}
async function mkArea(api: APIRequestContext, code: string, name: string): Promise<string> {
  const r = await api.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } });
  expect(r.status(), `영역 ${name} 만들기 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { id: string }).id;
}
interface CpList { items: Array<{ id: string; kind: string; stats: { entities: number } | null }>; confirmed: unknown }
/** 작업 버전 번호 */
async function editVer(p: Page): Promise<number> {
  const r = await p.request.get(`/api/v1/areas/${areaId}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  const v = ((await r.json()) as { items: Array<{ ver: number; state: string }> }).items.find((x) => x.state === 'edit');
  expect(v, '작업 버전(edit)').toBeTruthy();
  return v!.ver;
}
async function checkpoints(p: Page): Promise<CpList> {
  const r = await p.request.get(`/api/v1/areas/${areaId}/versions/${await editVer(p)}/checkpoints`);
  expect(r.status(), `작업본 시점 목록 — ${await r.text()}`).toBe(200);
  return (await r.json()) as CpList;
}
/** 빈 작업본에 화면으로 엔터티 하나 — 시작 안내 [직접 그리기] → 캔버스 클릭 → 이름 → Enter → 저장 확인(서버) */
async function drawEntity(p: Page, name: string): Promise<void> {
  await p.locator('#cv-start-draw').click();
  const cv = p.locator('#cv');
  const box = (await cv.boundingBox())!;
  await cv.click({ position: { x: Math.round(box.width / 3), y: Math.round(box.height / 3) } });
  const input = p.getByLabel('엔터티 이름', { exact: true });
  await expect(input).toBeVisible();
  await input.fill(name);
  await input.press('Enter');
  await expect(p.locator('.toast').last()).toContainText(name);
  await p.keyboard.press('Escape');
  await expect(p.getByText(/저장됨\(서버\)/).first()).toBeVisible({ timeout: 30_000 });
}
async function openWork(p: Page): Promise<void> {
  await p.getByRole('button', { name: '더 보기' }).click();
  await p.locator('#mi-work').click();
  await expect(p.locator('#pn-work')).toBeVisible();
  await p.locator('#wk-tab-cps').click();
}

// 공통 준비(resetScenarioBeforeAll의 DB 초기화 뒤) — 환경 확인 실패는 건너뛰지 않고 실패로(문구 그대로)
test.beforeAll('준비 — collab · 영역 · tmod가 엔터티 그리기(daily_first)', async ({ browser }) => {
  test.setTimeout(240_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP', 'Oracle');
  areaId = await mkArea(adm, 'ERP', '작업본 기록 시험');
  page = await openAs(browser, BASE, 'tmod');
  await page.goto(`/model?area=${areaId}`);
  await drawEntity(page, '고객');
  // 서버 확인(GET) — 오늘 첫 쓰기 직전 상태(빈 작업본)가 daily_first로 남았다
  await expect.poll(async () => (await checkpoints(page!)).items.map((c) => c.kind), { timeout: 30_000 }).toContain('daily_first');
});

test('[BH-model-519][W-4] tmod가 엔터티를 그리면 ‘하루 첫 저장’ 시점이 작업본 기록 목록에 보인다', async () => {
  const p = page!;
  await p.goto(`/model?area=${areaId}`);
  await openWork(p);
  const rows = p.locator('#wk-cps .wk-row:not(.wk-w2)');
  await expect(rows.first()).toContainText('하루 첫 저장');
  await expect(rows.first()).toContainText('엔터티 0 · 속성 0 · 관계 0');
  await expect(p.locator('#wk-name')).toHaveAttribute('aria-disabled', 'true'); // 이름 붙이기 = W2
});

test('[BH-model-520][BH-model-521][W-5] 시점 비교 → 고른 항목 되돌리기 = 서버(collab 묶음)가 되돌린다 · 엔터티는 지운 항목으로 · ‘되돌리기 직전’ 시점이 남는다', async () => {
  const p = page!;
  // 목록 시험과 따로 — 화면을 새로 연다
  await p.goto(`/model?area=${areaId}`);
  await openWork(p);
  await expect(p.locator('#wk-cps .wk-row:not(.wk-w2)').first()).toContainText('하루 첫 저장');
  await p.locator('#wk-cps [data-wcp]').first().click();
  const dlg = p.getByRole('dialog');
  await expect(p.locator('#rc-t')).toContainText('시점 비교 — ‘하루 첫 저장’');
  const ent = dlg.locator('tr[data-key^="E:"]');
  await expect(ent).toHaveCount(1);
  await expect(ent).toContainText('고객');
  await expect(ent).toContainText('지운 항목으로');
  await expect(ent.locator('input[type="checkbox"]')).toBeChecked();
  const entKey = (await ent.getAttribute('data-key'))!;
  const [res] = await Promise.all([
    p.waitForResponse((r) => /\/checkpoints\/[^/]+\/restore$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST'),
    p.locator('#rc-ok').click(),
  ]);
  expect(res.status(), await res.text()).toBe(200);
  const body = res.request().postDataJSON() as { mode: string; keys: string[]; baseSeq: number };
  expect(body.mode).toBe('pick');
  expect(body.keys).toContain(entKey);
  expect(body.baseSeq).toBeGreaterThan(0);
  expect(res.request().headers()['idempotency-key']).toBeTruthy();
  await expect(p.locator('.toast').last()).toContainText(/시점으로 되돌리기 — \d+개 항목을 ‘하루 첫 저장’ 시점 값으로 고쳤습니다/);
  await expect(p.locator('#rc-t')).toHaveCount(0);
  // 공동 편집 갱신으로 화면 문서에 반영 — 지운 항목 탭에 엔터티 묶음 1개
  await expect(p.locator('#wk-n-trash')).toHaveText('1', { timeout: 15_000 });
  // 서버 확인 — ‘되돌리기 직전’ 시점(직전 상태 = 엔터티 1개)
  await expect.poll(async () => (await checkpoints(p)).items.find((c) => c.kind === 'before_restore')?.stats?.entities ?? null, { timeout: 15_000 }).toBe(1);
  // 목록이 다시 읽혀 새 시점이 보인다(묶음 사건)
  await expect(p.locator('#wk-cps .wk-row:not(.wk-w2)').first()).toContainText('되돌리기 직전');
});
