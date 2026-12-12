// T-P4-003 사전 엑셀 일괄 · ERD 엑셀 가져오기 남은 화면 — 화면 · API로만(DB 직접 넣기 없음).
// 서버 계약이 T-P4-002 병합 뒤에 생기는 행(BH-std-common-004 ~ 008 · BH-excel-import-003 · 052)은 여기 없다 — 단위 시험(apps/web/test/p4-003-*)과 002 병합 뒤 E2E.
import type { ChildProcess } from 'node:child_process';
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
  await page.goto(`/excel-import?resume=${b.id}`);
  const banner = page.locator('#resume-banner');
  await expect(banner).toContainText(b.no);
  await expect(banner).not.toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  // 담당 시스템(ERP)을 열고 돌아오면 안내 · 링크가 보인다
  await page.goto('/system?system=ERP');
  await expect(page.locator('#content')).toContainText('통합ERP');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(banner).toContainText(NEXT);
  await expect(banner.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveAttribute('href', '/import-excel');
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
