// 사전 엑셀 일괄 — P3 G6 수정 ④(T-P3-G6F4): 단위 테스트만 있던 행을 실제 화면으로 단언한다.
// 기대 = 목업 docs/ux/mockups/excel-import.html + docs/impl/trace/behaviors/excel-import.json 문장. 자료는 화면 · API로만(DB 직접 쓰기 없음).
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. 읽기 작업(worker)은 이 파일이 띄우고 끈다.
import type { ChildProcess } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { W, M, chip, seedWords, step, toReview } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 기관 단어', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  await seedWords(baseURL!);
});
test.beforeEach(() => test.setTimeout(120_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};

test('[BH-excel-import-050][BH-excel-import-060] 오류 · 확인 행이 없는 파일 — [오류 가이드]는 토스트만, 오류 필터는 빈 표 · 빈 패널 안내', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  // 새 단어 1행만(오류 · 확인 필요 없음)
  await toReview(page, '단어', '오류없음.xlsx', await smallXlsx(WORD_HEAD, [[`${M}오류없음`, 'WGFA', 'clean word', '오류 없는 새 단어']]));
  // 050 — 내려받기 없이 토스트
  let downloaded = false;
  page.on('download', () => (downloaded = true));
  await page.locator('#dl-err').click();
  await expect(toastWith(page, '남은 오류도 확인할 행도 없습니다 — 내려받을 가이드가 없습니다')).toBeVisible();
  expect(downloaded, '가이드 파일을 내려받지 않음').toBe(false);
  // 060 — 오류 칩(0건)을 켜면 표 · 패널 모두 빈 안내
  await chip(page, 'err').click();
  await expect(chip(page, 'err')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#grid-body tr.none')).toHaveText('이 조건의 행이 없습니다');
  await expect(page.getByText('이 조건에 맞는 행이 없습니다 — 필터를 바꾸세요', { exact: true })).toBeVisible();
});

test('[BH-excel-import-119] 신청 대상 · 사용 중지가 0건(모두 사전과 동일) — 6단계 [신청] 막힘 + ‘신청할 행이 없습니다’', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '모두동일.xlsx', await smallXlsx(WORD_HEAD, [[W.same.name, W.same.abbr, `${W.same.abbr} word`, W.same.description]]));
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill('신청할 행 없음 시험');
  await expect(page.locator('.needs-msg[data-btn="next"]')).toHaveText('신청할 행이 없습니다');
  await expect(page.locator('#next')).toBeDisabled();
});
