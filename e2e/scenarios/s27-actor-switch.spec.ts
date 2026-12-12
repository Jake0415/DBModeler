// S-27 덧붙임 — 공통표준 새 판을 신청하려는데 같은 브라우저의 다른 탭에서 사용자가 바뀐 때(T-P3-605). 기대 = docs/impl/trace/behaviors/std-common.json BH-std-common-049.
// 흐름 시험(s27-common-edition)과 파일을 나눈다: 실패해도 흐름이 멈추지 않고, worker를 따로 띄운다.
import type { ChildProcess } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { bookXlsx, seedRows, wordRow } from '../fixtures/common-book';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, ok, pageAs, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { testPassword } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async () => {
  test.setTimeout(180_000);
  worker = await startImportWorker();
});

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

test('[S-27][BH-std-common-049] 같은 브라우저의 다른 탭에서 사용자가 바뀌면 신청하지 않고 [새로고침]을 준다', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const r = seedRows();
  r.word.push(wordRow('9차(2030-01)', '이이교대', 'ZQSWP'));
  const buffer = await bookXlsx(r);
  const p = await pageAs(browser, baseURL!, 'tda');
  try {
    await gotoIdle(p, '/std-common?tab=new');
    await p.locator('#nv-file').setInputFiles({ name: '공공데이터 공통표준(2030.01월).xlsx', mimeType: XLSX, buffer });
    await expect(p.locator('#st2-sub')).toContainText('차이', { timeout: 120_000 });
    await expect(p.locator('#fname')).toHaveText('공공데이터 공통표준(2030.01월).xlsx');
    await p.locator('#nv-reason').fill('다른 사람이 올리면 안 되는 사유');
    const login = await p.context().request.post('/api/v1/auth/login', { data: { id: 'tda2', password: testPassword() } });
    expect(login.status()).toBe(200);
    await p.getByRole('button', { name: '신청하기', exact: true }).click();
    const t = toastWith(p, `다른 탭에서 사용자가 바뀌었습니다(지금 ${acct('tda2').name}) — 새로고침한 뒤 다시 처리하세요`);
    await expect(t).toBeVisible();
    // [TP3054-01] 새로고침을 누르기 전에 이전 계정의 원본 파일명 · 비교 목록 · 신청 사유가 사라진다(D-056)
    await expect(p.locator('#fname')).toHaveCount(0);
    await expect(p.locator('.diff-tbl tbody tr[data-key]')).toHaveCount(0);
    await expect(p.getByText('다른 사람이 올리면 안 되는 사유')).toHaveCount(0);
    await t.getByRole('button', { name: '새로고침' }).click();
    await expect(p.locator('#fname')).toHaveCount(0);
  } finally {
    await p.context().close();
  }
  const c = await apiLogin(baseURL!, 'tda');
  try {
    const l = await ok<{ items: Array<{ ver: string; status: string }> }>(await c.get('/api/v1/common-batches?limit=50'), '묶음 목록');
    expect(l.items.filter((x) => x.ver === '2030.01').map((x) => x.status), '신청되지 않음').toEqual(['ready']);
  } finally {
    await c.dispose();
  }
});
