// T-P4-003 사전 엑셀 일괄 · ERD 엑셀 가져오기 남은 화면 — 화면 · API로만(DB 직접 넣기 없음).
// 서버 계약이 T-P4-002 병합 뒤에 생기는 행(BH-std-common-004 ~ 008 · BH-excel-import-003 · 052)은 여기 없다 — 단위 시험(apps/web/test/p4-003-*)과 002 병합 뒤 E2E.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { M, readyBatch, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, makeSystem } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 시스템', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  await makeSystem(baseURL!, 'ERP', '통합ERP');
});
test.beforeEach(() => test.setTimeout(150_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
/** 모델 트리가 기록한 마지막 시스템(treeStore neodb-tree3-<사용자 id>.sys) */
const treeSys = (page: Page, uid: string) =>
  page.evaluate((k) => (JSON.parse(localStorage.getItem(k) ?? '{}') as { sys?: string }).sys ?? '', `neodb-tree3-${uid}`);
const NEXT = '사전이 준비되면(승인 뒤) 모델을 가져오세요.';

test('[BH-excel-import-139] ?resume={결재 중 묶음} — model.edit가 있는 모델러는 배너에 ‘사전이 준비되면(승인 뒤) 모델을 가져오세요.’ + [모델 엑셀 가져오기], 없는 DA는 그 줄 숨김', async ({ page, accountAuth, baseURL }) => {
  // 모델러(model.edit) — 결재 중 묶음
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '이어서모델러.xlsx', await smallXlsx(WORD_HEAD, [[`${M}이어가`, 'PFTA', 'pft a', '이어서 작업']]));
  await submitApi(a, b.id, '결재 중 이어서');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', '/import-excel');
  // DA(dict.request는 있고 model.edit는 없음) — 자기 결재 중 묶음이라도 다음 단계 줄은 숨김
  const d = await apiLogin(baseURL!, 'tda');
  const b2 = await readyBatch(d, 'word', '이어서DA.xlsx', await smallXlsx(WORD_HEAD, [[`${M}이어나`, 'PFTB', 'pft b', '이어서 작업']]));
  await submitApi(d, b2.id, '결재 중 이어서');
  await d.dispose();
  await login(page, accountAuth, 'tda');
  await page.goto(`/excel-import?resume=${b2.id}`);
  await expect(page.locator('#resume-banner')).toContainText(b2.no);
  await expect(page.locator('#resume-banner')).not.toContainText(NEXT);
  await expect(page.locator('#resume-banner').getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
});

test('[BH-excel-import-139] 지금 시스템이 담당 밖(MES)이면 — model.edit 역할이 있는 모델러라도 다음 단계 줄 · [모델 엑셀 가져오기]를 숨기고, 담당 시스템(ERP)으로 돌아오면 다시 보인다(TP4003-04)', async ({ page, baseURL, accountAuth }) => {
  await makeSystem(baseURL!, 'MES', '생산MES');
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '담당밖모델러.xlsx', await smallXlsx(WORD_HEAD, [[`${M}담당밖`, 'PFTC', 'pft c', '담당 밖 시스템']]));
  await submitApi(a, b.id, '결재 중 담당 밖');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  // 시스템 홈에서 MES를 연다 — 모델 트리가 지금 시스템을 MES로 기억한다(목업 curSys)
  await page.goto('/system?system=MES');
  await expect(page.locator('#content')).toContainText('생산MES');
  // 새로 읽기 전에 모델 트리가 그 시스템을 기록할 때까지(새로 읽은 화면은 이 기록으로 지금 시스템을 정한다)
  await expect.poll(() => treeSys(page, 'tmodin')).toBe('MES');
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(b.no);
  await expect(banner).not.toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  // 담당 시스템(ERP)을 열고 돌아오면 안내 · 링크가 보인다
  await page.goto('/system?system=ERP');
  await expect(page.locator('#content')).toContainText('통합ERP');
  // 새로 읽기 전에 모델 트리가 그 시스템을 기록할 때까지(새로 읽은 화면은 이 기록으로 지금 시스템을 정한다)
  await expect.poll(() => treeSys(page, 'tmodin')).toBe('ERP');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(banner).toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', '/import-excel');
});

test('[BH-excel-import-139] 앱 안 이동 — ERP 시스템 홈 → MES 모델을 열고 사전 엑셀 일괄로 오면 지금 시스템은 가장 최근에 연 MES(다음 단계 줄 숨김, TP4003-R11)', async ({ page, accountAuth, baseURL }) => {
  // MES는 앞 시험이 만들었다(직렬). 내부 모델러(tmodin)는 MES 모델을 볼 수 있지만 편집은 ERP만
  const adm = await apiLogin(baseURL!, 'tadm');
  const mk = await adm.post('/api/v1/systems/MES/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `${M}생산관리` } });
  expect(mk.status(), `MES 영역 만들기 — ${await mk.text()}`).toBe(201);
  await adm.dispose();
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '앱안이동.xlsx', await smallXlsx(WORD_HEAD, [[`${M}앱안이`, 'PFTD', 'pft d', '앱 안 이동']]));
  await submitApi(a, b.id, '결재 중 앱 안 이동');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  // 한 번만 주소로 연다 — 이후는 모두 앱 안 이동(링크 · 메뉴 클릭 · 앱 기록 이동). 새로 읽으면 이 표시가 사라진다
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(b.no);
  await page.evaluate(() => ((window as unknown as { __spa: number }).__spa = 1));
  const content = page.locator('main#content');
  const pickSys = async (name: string) => {
    await page.getByRole('button', { name: '시스템 바꾸기', exact: true }).click();
    await page.getByRole('menu', { name: '시스템 바꾸기' }).getByRole('menuitem', { name: new RegExp(name) }).click();
    await expect(content).toContainText(name);
  };
  // 기록: [0 엑셀 일괄] → [1 시스템 홈] → [2 ERP 시스템 홈] → [3 MES 시스템 홈] → [4 MES 모델]
  await page.getByRole('link', { name: '모델', exact: true }).first().click();
  await page.waitForURL(/\/system/);
  await pickSys('통합ERP');
  await pickSys('생산MES');
  await content.getByRole('link', { name: `${M}생산관리` }).first().click();
  await page.waitForURL(/\/model\?area=/);
  // ERP 시스템 홈으로 돌아가(셸의 지금 시스템 ERP) → MES 시스템 홈을 거치지 않고 MES 모델로 바로(앱 기록 +2)
  await page.evaluate(() => history.go(-2));
  await page.waitForURL(/\/system\?system=ERP/);
  await expect(content).toContainText('통합ERP');
  await page.evaluate(() => history.go(2));
  await page.waitForURL(/\/model\?area=/);
  await expect(page.locator('a[href="/system?system=MES"]').first()).toBeVisible();
  // 앱 기록으로 엑셀 일괄(결재 중 묶음)로 — 지금 시스템 MES는 담당 밖이라 다음 단계 줄 · 링크를 숨긴다
  await page.evaluate(() => history.go(-4));
  await page.waitForURL(/\/excel-import\?resume=/);
  await expect(banner).toContainText(b.no);
  await expect(banner).not.toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __spa?: number }).__spa), '새로 읽지 않은 앱 안 이동').toBe(1);
});

test('[BH-import-excel-100] model.edit 역할이 아예 없는 계정 — 끌어 놓기 영역 대신 ‘2. 파일 올리기’ 조회 전용 안내, [양식 내려받기]는 그대로', async ({ page, accountAuth }) => {
  for (const id of ['tview', 'tda']) {
    await login(page, accountAuth, id);
    await page.goto('/import-excel?system=ERP');
    const ro = page.locator('#xi-ro');
    await expect(ro.locator('.card-t')).toHaveText('2. 파일 올리기');
    await expect(ro.locator('.banner')).toHaveText('조회 전용 — ERD 엑셀 가져오기는 담당 시스템의 모델러 · 업무 담당자만 할 수 있습니다. 양식은 내려받을 수 있습니다.');
    await expect(page.locator('#xi-drop')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /양식 내려받기/ })).toBeVisible();
  }
  // 역할이 있는 모델러는 안내 없이 올리기 영역
  await login(page, accountAuth, 'tmodin');
  await page.goto('/import-excel?system=ERP');
  await expect(page.locator('#xi-drop')).toBeVisible();
  await expect(page.locator('#xi-ro')).toHaveCount(0);
});
