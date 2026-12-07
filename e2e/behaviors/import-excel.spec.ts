// 엑셀 정의서 가져오기 E2E(T-P2-303) — SC-36a /import-excel, 실제 API · 실제 읽기 작업(worker).
// 기대: docs/ux/mockups/import-excel.html(① 56 ~ 78 · ② 83 ~ 90 · ③ 96 ~ 108 · foot 409 ~ 416 · done 649 ~ 662 · 올리기 775 ~ 787) +
//   docs/impl/trace/behaviors/import-excel.json 문장.
// - 시드에는 시스템이 없다 — 파일 시작에 tadm이 API로 시스템 ERP(통합ERP)를 만든다(DB 직접 삽입 없음). 엑셀 파일은 e2e/fixtures/model-def-data.ts가
//   실행 중에 exceljs로 만든다. 업로드 뒤 읽기는 worker(intake.read_model_def)가 한다 — Playwright webServer에 worker가 없어 이 파일이 띄우고 끝에 끈다.
// - 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll). 사례는 차례로(serial) — 기존 영역 사례가 새 영역 사례의 결과를 쓴다.
// - 기존 영역 [가져오기](적용)는 T-P2-403b 전이라 서버가 409로 막는다(D-038) — 이 파일은 기존 영역의 미리보기까지 본다.
import { spawn, execFileSync, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { XLSX_MIME, addRows, badRows, defXlsx, okRows } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const SYS = { code: 'ERP', name: '통합ERP' };
let worker: ChildProcess | null = null;

/** API로 로그인한 요청 문맥(쓰기는 같은 출처 Origin) */
async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}

test.beforeAll('읽기 작업 worker 준비 · 시스템 만들기', async () => {
  test.setTimeout(240_000);
  // pg-boss 스키마(새로 만든 시나리오 DB에는 없다) → worker 띄우기(건강 확인 포트는 아무 빈 포트)
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'worker:install'], { cwd: ROOT, stdio: 'ignore', shell: process.platform === 'win32' });
  worker = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/worker/dist/main.js'], { cwd: ROOT, env: { ...process.env, WORKER_HEALTH_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error('worker가 60초 안에 준비되지 않았습니다')), 60_000);
    worker!.stdout!.on('data', (b: Buffer) => {
      if (b.toString().includes('worker 준비됨')) {
        clearTimeout(t);
        ok();
      }
    });
    worker!.on('exit', (code) => bad(new Error(`worker가 끝났습니다(종료 코드 ${code})`)));
  });
  const adm = await apiAs('tadm');
  const r = await adm.post('/api/v1/systems', { data: { code: SYS.code, name: SYS.name, dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' }, headers: { 'idempotency-key': `e2e303-sys-${Date.now()}` } });
  expect(r.status(), await r.text()).toBe(201);
  await adm.dispose();
});

test.afterAll('worker 끄기', async () => {
  if (worker?.pid) {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(worker.pid), '/T', '/F'], { stdio: 'ignore' });
      else worker.kill('SIGTERM');
    } catch {
      // 이미 끝난 worker
    }
  }
  worker = null;
});

async function open(page: Page, auth: { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> }, id: string, url = `/import-excel?system=${SYS.code}`) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
}
const step = (page: Page) => page.locator('#steps [aria-current="step"]');
const put = async (page: Page, name: string, buffer: Buffer, mimeType = XLSX_MIME) => page.locator('#xi-file').setInputFiles({ name, mimeType, buffer });

/** ① 파일 → ② (새 영역 이름) → [다음] → ③ 미리보기. 읽는 중 진행 문구를 본다(UIR-04) */
async function toPreview(page: Page, file: string, buffer: Buffer, areaName?: string) {
  await put(page, file, buffer);
  await expect(step(page)).toContainText('가져올 위치');
  if (areaName !== undefined) await page.locator('#xi-new').fill(areaName);
  const sawReading = page.locator('#xi-foot', { hasText: '읽는 중…' }).waitFor({ timeout: 30_000 });
  await page.locator('#xi-next').click();
  await sawReading;
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
  await expect(page.locator('#xi-sum .k').first()).toHaveText('등록 가능');
}

test('[SC-36a][RV-R02][UIR-04][UIR-05][BH-import-excel-001][BH-import-excel-003][BH-import-excel-014][BH-import-excel-049][BH-import-excel-073][BH-import-excel-074][BH-import-excel-096][MS-import-excel-1] 새 영역 정상 — tmod: 진행률 → 요약 · 탭 → 가져오기 → 완료 · [표준 맞추기] 주소에 imp=', async ({ page, accountAuth }) => {
  test.setTimeout(120_000);
  await open(page, accountAuth, 'tmod');
  await expect(page).toHaveTitle('모델 엑셀 가져오기(정의서) · NeoDB');
  await expect(page.locator('#xi-crumb')).toHaveAttribute('href', `/system?system=${SYS.code}`);
  await expect(step(page)).toHaveText('1파일');
  await put(page, 'E2E인사_양식.xlsx', await defXlsx(okRows()));
  await expect(page.locator('#xi-file-nm2')).toHaveText('— E2E인사_양식.xlsx');
  await expect(page.locator('#xi-new')).toHaveValue('E2E인사');
  const sawReading = page.locator('#xi-foot', { hasText: '읽는 중…' }).waitFor({ timeout: 30_000 });
  await page.locator('#xi-next').click();
  await sawReading;
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
  await expect(page.locator('#xi-dst-line')).toHaveText('E2E인사_양식.xlsx → 새 업무 영역 ‘E2E인사’');
  const card = (k: string) => page.locator('#xi-sum > div', { has: page.locator('.k', { hasText: k }) }).locator('.v');
  await expect(card('등록 가능')).toHaveText('2');
  await expect(card('만들 관계')).toHaveText('1');
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', '관계 1']);
  await page.locator('#xt-rel').click();
  await expect(page.locator('#xi-rel tr').first()).toContainText('E2E303_DEPT_M');
  await expect(page.locator('#xi-foot')).toContainText('2개를 추가합니다');
  await page.locator('#xi-next').click();
  await expect(step(page)).toHaveText('4완료', { timeout: 30_000 });
  await expect(page.locator('#xi-done-t')).toHaveText('가져왔습니다 — E2E인사 v1 작업 중');
  await expect(page.locator('#xi-done')).toContainText('새 업무 영역 · 테이블 2개 추가');
  const std = page.getByRole('link', { name: '표준 맞추기' });
  await expect(std).toHaveAttribute('href', /^\/standardize\?area=[^&]+&from=import&imp=[^&]+$/);
  await expect(page.getByRole('link', { name: '모델 열기' })).toHaveAttribute('href', /^\/model\?area=/);
  await expect(page.locator('#xi-done-hist tbody tr')).toHaveCount(1);
});

test('[BH-import-excel-095][BH-import-excel-063][BH-import-excel-061][BH-import-excel-052][BH-import-excel-034][BH-import-excel-033] 막는 오류 — tmodin: 문제 탭 오류(서버 문구) · [막힌 테이블만 빼고 가져오기] 고르면 가져오기 가능', async ({ page, accountAuth }) => {
  test.setTimeout(120_000);
  await open(page, accountAuth, 'tmodin');
  await toPreview(page, 'E2E오류.xlsx', await defXlsx(badRows()));
  await expect(page.locator('#xi-state')).toContainText('막힌 테이블');
  await expect(page.locator('#xi-next')).toBeDisabled();
  await expect(page.locator('#xi-foot')).toContainText('[막힌 테이블만 빼고 가져오기]를 고르세요');
  const iss = page.locator('#xi-iss');
  await expect(iss).toContainText('컬럼 타입이 비어 있습니다');
  await expect(iss).toContainText('E2E303B_DUP_M');
  await expect(iss.locator('tr').first().locator('td').first()).toHaveText('오류');
  await page.locator('#xi-skipbad').check();
  await expect(page.locator('#xi-next')).toBeEnabled();
  await expect(page.locator('#xi-foot')).toContainText('막힌 테이블 2개는 빼고 1개를 추가합니다');
  await expect(page.locator('#xi-state')).toContainText('제외 2 — 빼고 추가');
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText('가져왔습니다 — E2E오류 v1 작업 중', { timeout: 30_000 });
  await expect(page.locator('#xi-done')).toContainText('막혀서 뺀 테이블 2');
});

test('[RV-R02][BH-import-excel-020][BH-import-excel-057][BH-import-excel-094][BH-import-excel-084][BH-import-excel-062][F-014][MS-import-excel-2] 기존 영역 추가만 — tbiz: ‘새 업무 영역’ 흐리게 + 이유 · 추가 계획 탭 · 건너뜀 배지', async ({ page, accountAuth }) => {
  test.setTimeout(120_000);
  await open(page, accountAuth, 'tbiz');
  await put(page, 'E2E추가.xlsx', await defXlsx(addRows('E2E303_DEPT_M')));
  await expect(page.locator('#xi-dst-new')).toBeDisabled();
  await expect(page.locator('#xi-new-why')).toHaveText('업무 영역을 만들 권한이 없습니다');
  await expect(page.locator('#xi-dst-cur')).toBeChecked();
  await page.locator('#xi-area').selectOption({ label: 'E2E인사 · v1' });
  await expect(page.locator('#xi-mode-add')).toContainText('추가만 — 엑셀의 새 테이블만 추가합니다');
  await page.locator('#xi-next').click();
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
  await expect(page.locator('#xi-dst-line')).toHaveText('E2E추가.xlsx → E2E인사 · 추가만');
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', /^관계 \d+$/, '추가 계획']);
  await expect(page.locator('#xi-exist')).toContainText('이미 있는 테이블 1개는 건너뜁니다');
  await expect(page.locator('#xi-state')).toContainText('건너뜀 1');
  await page.locator('#xt-tbl').click();
  await expect(page.locator('#xi-tbl tr', { hasText: 'E2E303_DEPT_M' })).toContainText('건너뜀 — 이미 있음');
  await page.locator('#xt-plan').click();
  await expect(page.locator('#xi-plan')).toContainText('추가 계획 — E2E인사 v1');
  await expect(page.locator('#xi-plan')).toContainText('추가할 테이블 1 (E2E303A_NEW_M)');
  await expect(page.locator('#xi-foot')).toHaveText('이미 있는 테이블 1개는 건너뛰고 1개를 추가합니다');
});

test('[BH-import-excel-009][BH-import-excel-010] 파일 형식 · 크기 — tmod: ① 오류 배너, 단계 그대로', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod');
  await put(page, '인사.csv', Buffer.from('a,b\n1,2'), 'text/csv');
  await expect(page.locator('#xi-ferr')).toContainText('‘인사.csv’ — .xlsx 파일만 올릴 수 있습니다. 엑셀에서 ‘Excel 통합 문서(*.xlsx)’로 저장하세요');
  await put(page, '큰파일.xlsx', Buffer.alloc(10 * 1024 * 1024 + 1, 1));
  await expect(page.locator('#xi-ferr')).toContainText('‘큰파일.xlsx’ — 10MB를 넘습니다. 불필요한 시트를 지워 주세요');
  await expect(step(page)).toHaveText('1파일');
});

test('[BH-import-excel-075][BH-import-excel-076][BH-import-excel-098][BH-import-excel-097] 가져오기 취소 — tmod: 완료 → [가져오기 취소] 두 번 → 영역째 삭제됨(30일 보관)', async ({ page, accountAuth }) => {
  test.setTimeout(120_000);
  await open(page, accountAuth, 'tmod');
  await toPreview(page, 'E2E취소.xlsx', await defXlsx(okRows('E2E303U')));
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText('가져왔습니다 — E2E취소 v1 작업 중', { timeout: 30_000 });
  await expect(page.locator('#xi-undo-t')).toContainText('[가져오기 취소]는 이 버전을 확정 신청하기 전이면 언제든 됩니다');
  await page.locator('#xi-undo').click();
  await expect(page.locator('#xi-undo')).toHaveText('취소 확인');
  await expect(page.locator('#xi-undo-t')).toContainText('한 번 더 누르면 업무 영역 ‘E2E취소’을(를) 지웁니다');
  await page.locator('#xi-undo').click();
  await expect(page.locator('#xi-done-t')).toHaveText('가져오기를 취소했습니다 — 업무 영역 ‘E2E취소’은(는) 삭제됨(30일 보관)', { timeout: 30_000 });
  await expect(page.locator('#xi-undo-t')).toContainText('삭제됨(30일 보관)으로 옮겼습니다');
});

for (const id of ['tview', 'tda']) {
  test(`[BH-import-excel-060][F-014] 권한 없음 — ${id}: 주소로 열면 올리기 영역 · [다음] 없음 + 안내`, async ({ page, accountAuth }) => {
    await open(page, accountAuth, id);
    await expect(page.locator('#xi-norole')).toHaveText('모델러가 담당 시스템에서만 가져올 수 있습니다');
    await expect(page.locator('#xi-drop')).toHaveCount(0);
    await expect(page.locator('#xi-next')).toBeHidden();
  });
}

test('[F-416][TP2303-09] 감사 로그 종류 — 올리기 · 가져오기(반영) · 버리기 · 가져오기 취소를 각각 하고 각 감사 행이 model 종류', async () => {
  test.setTimeout(120_000);
  const mod = await apiAs('tmod');
  let n = 0;
  const upload = async (areaName: string, rows: Parameters<typeof defXlsx>[0]) => {
    const r = await mod.post(`/api/v1/systems/${SYS.code}/model-imports`, {
      headers: { 'idempotency-key': `e2e303-f416-${Date.now()}-${n++}` },
      multipart: { target: 'new_area', areaName, file: { name: `${areaName}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
    });
    expect(r.status(), await r.text()).toBe(202);
    const id = ((await r.json()) as { id: string }).id;
    let b: { status: string; rev: number } = { status: 'reading', rev: 0 };
    await expect
      .poll(async () => {
        b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: { status: string; rev: number } }).batch;
        return b.status;
      }, { timeout: 60_000 })
      .toBe('ready');
    return { id, rev: b.rev };
  };
  const key = () => ({ 'idempotency-key': `e2e303-f416-${Date.now()}-${n++}` });
  // 올리기 → 가져오기(반영) → 가져오기 취소
  const a = await upload('E2E감사', okRows('E2E303K'));
  const plan = (await (await mod.get(`/api/v1/model-imports/${a.id}/plan`)).json()) as { planSeq: number };
  const c = await mod.post(`/api/v1/model-imports/${a.id}/commit`, { headers: { 'if-match': String(a.rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  const revA = ((await (await mod.get(`/api/v1/model-imports/${a.id}`)).json()) as { batch: { rev: number } }).batch.rev;
  const dry = await mod.post(`/api/v1/model-imports/${a.id}/undo`, { headers: { 'if-match': String(revA), ...key() }, data: { dryRun: true } });
  expect(dry.status(), await dry.text()).toBe(200);
  const u = await mod.post(`/api/v1/model-imports/${a.id}/undo`, { headers: { 'if-match': String(revA), ...key() }, data: { dryRun: false, seq: ((await dry.json()) as { seq: number }).seq } });
  expect(u.status(), await u.text()).toBe(200);
  // 올리기 → 버리기
  const d = await upload('E2E감사버림', okRows('E2E303D'));
  const x = await mod.post(`/api/v1/model-imports/${d.id}/discard`, { headers: { 'if-match': String(d.rev) } });
  expect(x.status(), await x.text()).toBe(200);
  await mod.dispose();

  const adm = await apiAs('tadm');
  const r = await adm.get('/api/v1/audit/events?limit=100');
  expect(r.status()).toBe(200);
  const items = ((await r.json()) as { items: Array<{ act: string; kind: string | null; target: string }> }).items;
  // 대상 글자: 올리기 · 버리기 = ‘<파일> (<묶음 id>)’, 새 영역 가져오기 · 영역째 취소 = ‘<영역 이름> (<영역 id>)’(apps/api model-imports)
  const of = (act: string, key: string) => items.filter((it) => it.act === act && (it.target.includes(key) || it.target.startsWith(`${key} (`)));
  for (const [act, id] of [
    ['모델 엑셀 올리기', a.id],
    ['모델 엑셀 가져오기', 'E2E감사'],
    ['모델 엑셀 가져오기 취소', 'E2E감사'],
    ['모델 엑셀 올리기', d.id],
    ['모델 엑셀 가져오기 버리기', d.id],
  ] as const) {
    const rows = of(act, id);
    expect(rows.length, `${act} (${id})`).toBeGreaterThan(0);
    for (const row of rows) expect(row.kind, `${act} (${id})`).toBe('model');
  }
  // 모델 칩(kind=model) 질의에도 든다
  const m = await adm.get('/api/v1/audit/events?limit=100&kind=model');
  expect(m.status()).toBe(200);
  const mk = ((await m.json()) as { items: Array<{ act: string }> }).items.map((it) => it.act);
  expect(mk).toEqual(expect.arrayContaining(['모델 엑셀 올리기', '모델 엑셀 가져오기', '모델 엑셀 가져오기 버리기', '모델 엑셀 가져오기 취소']));
  await adm.dispose();
});
