// T-P3-052 — 결재함 엑셀 일괄 문서 항목 탭(BH-approvals-075). 실제 API · 실제 읽기 작업(worker) · 실제 DB.
// 기대 = 목업 docs/ux/mockups/approvals.html 512 ~ 513줄 + docs/impl/trace/behaviors/approvals.json 문장(구현 코드에서 베끼지 않는다).
// 자료는 화면 · API로만(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다.
import type { ChildProcess } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { M, W, readyBatch, seedWords, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, search } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const FILE = '공오이_단어.xlsx';
let upload = { id: '', no: '', doc: '' };
let plain = { no: '', doc: '' };
let baseline = '';

test.beforeAll('worker · 기관 단어 · 편집용 엑셀 묶음 신청 둘(기준본 있음 · 없음)', async ({ baseURL }) => {
  test.setTimeout(300_000);
  worker = await startImportWorker();
  await seedWords(baseURL!);
  expect((await search(baseURL!, M)).length).toBeGreaterThan(0);
  const c = await apiLogin(baseURL!, 'tmodin');
  // 편집용 내려받기 — 서버가 기준본을 기록하고 번호를 머리로 준다
  const t = await c.post('/api/v1/dict-exports',{ data: { kind: 'word', scope: 'org' } });
  expect(t.status(), await t.text()).toBe(200);
  baseline = t.headers()['x-baseline-id'] ?? '';
  expect(baseline).toMatch(/^BL-\d{8}-\d{4}/);
  const a = await readyBatch(
    c,
    'word',
    FILE,
    await smallXlsx(WORD_HEAD, [
      [`${M}공오이`, 'ZXQK', 'new word', '새 단어'],
      [W.chg.name, W.chg.abbr, `${W.chg.abbr} word`, '파일에서 고친 설명'],
      // 나머지는 사전과 같은 행 — 제외로 센다(기준본에서 빠진 행이 없게 모두 싣는다)
      ...[W.same, W.wait, W.miss, W.stale].map((w) => [w.name, w.abbr, `${w.abbr} word`, w.description]),
    ]),
    { baselineId: baseline },
  );
  upload = { id: a.id, no: a.no, doc: await submitApi(c, a.id, '공오이 일괄') };
  const b = await readyBatch(c, 'word', '기준본없음.xlsx', await smallXlsx(WORD_HEAD, [[`${M}공오삼`, 'XKQZ', 'other word', '새 단어 둘']]), { mode: 'init' });
  plain = { no: b.no, doc: await submitApi(c, b.id, '공오이 새 단어') };
  await c.dispose();
});

const open = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string, doc: string) => {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, `/approvals?doc=${doc}`);
  const panel = page.getByRole('complementary', { name: '결재 문서' });
  const tab = panel.getByRole('tab', { name: /^항목/ });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  return panel.getByRole('tabpanel');
};

test('[BH-approvals-075] 엑셀 일괄 문서 항목 탭 — 고정 요약 수 · 업로드 링크 · ‘기준본 …’이 항목 카드 위에', async ({ page, accountAuth }) => {
  const pane = await open(page, accountAuth, 'tda', upload.doc);
  const sum = pane.locator('#batch-sum');
  for (const [k, n] of [['신규', 1], ['변경', 1], ['후보 확정', 0], ['사용 중지', 0], ['보류', 0], ['제외', 4]] as const) await expect(sum.getByText(`${n}${k}`, { exact: true }), k).toBeVisible();
  await expect(sum.getByRole('link', { name: upload.no })).toHaveAttribute('href', new RegExp(`^/uploads\\?.*${upload.id}`));
  await expect(sum).toContainText(`기준본 ${baseline}`);
  await expect(sum).toContainText(FILE);
  // 요약이 첫 항목보다 위
  const item = pane.getByText(`${M}공오이`, { exact: true }).first();
  await expect(item).toBeVisible();
  const [s, i] = [(await sum.boundingBox())!, (await item.boundingBox())!];
  expect(s.y + s.height).toBeLessThanOrEqual(i.y);
});

test('[BH-approvals-075] 기준본 없이 올린 묶음은 ‘기준본 없음’', async ({ page, accountAuth }) => {
  const pane = await open(page, accountAuth, 'tda', plain.doc);
  await expect(pane.locator('#batch-sum')).toContainText('기준본 없음');
});

test('[BH-approvals-075] 원본 파일 이름은 올린 사람 · DA만 — 업무 관리자에게는 요약만 보이고 이름은 응답에도 없다', async ({ page, accountAuth, baseURL }) => {
  const mine = await open(page, accountAuth, 'tmodin', upload.doc);
  await expect(mine.locator('#batch-sum')).toContainText(FILE);
  const pane = await open(page, accountAuth, 'town', upload.doc);
  await expect(pane.locator('#batch-sum')).toContainText(`기준본 ${baseline}`);
  await expect(pane.locator('#batch-sum')).not.toContainText(FILE);
  const c = await apiLogin(baseURL!, 'town');
  const d = (await (await c.get(`/api/v1/approvals/${upload.doc}`)).json()) as { batch: { id: string; fileName: string | null } };
  await c.dispose();
  expect(d.batch).toMatchObject({ id: upload.id, fileName: null });
});
