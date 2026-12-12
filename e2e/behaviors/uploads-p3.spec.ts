// 업로드 이력(SC-15) · 엑셀 일괄 결재 E2E — T-P3-109. 실제 API · worker · DB.
// 기대 = 목업 docs/ux/mockups/uploads.html + docs/impl/trace/behaviors/uploads.json · approvals.json 문장.
// 자료는 API · 화면으로만. 제품이 사양과 다르게 하는 행은 단언을 낮추지 않고 test.fixme(이유)로 둔다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { M, W, approveAll, changeWord, getBatch, getRows, readyBatch, seedWords, settled, submitApi, type Batch, type Seed } from '../fixtures/dict-batch-data';
import { WORD_HEAD, readXlsx, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, makeSystem, ok, search, toastWith, type Found } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { testPassword } from '../fixtures/dict-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
let seed: Seed;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 기관 단어', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  seed = await seedWords(baseURL!);
  // [모델 엑셀 가져오기]는 지금 보는 시스템의 model.edit로 판정한다(목업 approvals.html 678줄 curSys) — 시드에는 시스템이 없으므로 신청자의 담당 시스템을 만든다
  await makeSystem(baseURL!, 'ERP', '통합ERP');
});
test.beforeEach(() => test.setTimeout(150_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
const one = (name: string, abbr: string) => smallXlsx(WORD_HEAD, [[`${M}${name}`, abbr, `${abbr} word`, `${name} 설명`]]);
/** 보류 1행(다른 내용 결재 중) + 신청할 새 단어 2행 — 보류 행은 파일 3행(묶음 순번 2) */
const withHold = (p: string, ab: string) =>
  smallXlsx(WORD_HEAD, [
    [`${M}${p}하나`, `${ab}A`, 'one word', '첫째'],
    [W.wait.name, W.wait.abbr, `${W.wait.abbr} word`, '보류될 설명'],
    [`${M}${p}둘`, `${ab}B`, 'two word', '둘째'],
  ]);
const tr = (page: Page, b: Pick<Batch, 'id'>) => page.locator(`#ub tr[data-b="${b.id}"]`);
const pn = (page: Page) => page.locator('#pn-up');

test('[SC-15][BH-uploads-001][BH-uploads-015] 올린 것이 없으면 빈 안내와 [사전 엑셀 일괄]', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/uploads');
  await expect(page).toHaveTitle('업로드 이력 · NeoDB');
  await expect(page.locator('#ub')).toContainText('아직 업로드가 없습니다');
  await expect(page.locator('#ub')).toContainText('사전에서 편집용 엑셀을 내려받아 고친 뒤 올리면 여기에 묶음으로 남습니다.');
  await expect(page.locator('#ub').getByRole('link', { name: '사전 엑셀 일괄' })).toBeVisible();
  await page.locator('.page-header').getByRole('link', { name: '사전 엑셀 일괄' }).click();
  await expect(page).toHaveURL(/\/excel-import/);
});

let mine: Batch;
let others: Batch;
test('[BH-uploads-002][BH-uploads-003][BH-uploads-009][BH-uploads-017] 내 묶음만 · DA는 전체 · 없는 ID', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  mine = await readyBatch(a, 'word', '내것.xlsx', await one('내것', 'WJAA'));
  const m = await apiLogin(baseURL!, 'tmod');
  others = await readyBatch(m, 'word', '남의것.xlsx', await one('남의것', 'WJBA'));
  // 남의 묶음은 404, 전체 조회는 403(excel.viewall 없음)
  expect((await a.get(`/api/v1/dict-batches/${others.id}`)).status()).toBe(404);
  expect((await a.get('/api/v1/dict-batches?who=all')).status()).toBe(403);
  await a.dispose();
  await m.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto('/uploads');
  await expect(tr(page, mine)).toContainText(mine.no);
  await expect(tr(page, mine).locator('td')).toHaveText([new RegExp(mine.no), '내것.xlsx', '단어', '시험 모델러(내부)', '—', '1', '신규 1 · 변경 0 · 후보 0 · 동일 0 · 보류 0 · 오류 0', '—', '임시 저장']);
  await expect(tr(page, others)).toHaveCount(0);
  await page.goto('/uploads?b=UP-1999-0001');
  await expect(pn(page)).toContainText('UP-1999-0001 업로드를 찾을 수 없습니다.');
  await login(page, accountAuth, 'tda');
  await page.goto('/uploads');
  await expect(tr(page, mine)).toBeVisible();
  await expect(tr(page, others)).toBeVisible();
  // 최근 업로드 순
  expect(await page.locator('#ub tr[data-b]').evaluateAll((t) => t.map((x) => x.getAttribute('data-b')))).toEqual([others.id, mine.id]);
});

test('[BH-uploads-018] 볼 권한 없는 남의 묶음 ID — 있는지 알리지 않고(없는 번호와 같은 안내) 올린 사람 · DA만 볼 수 있다고 안내', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  for (const id of [others.id, '00000000-0000-4000-8000-000000000000']) {
    await page.goto(`/uploads?b=${id}`);
    await expect(pn(page)).toContainText(`${id} 업로드를 찾을 수 없습니다. 다른 사람이 올린 업로드는 올린 사람과 DA만 볼 수 있습니다.`);
  }
});

test('[BH-uploads-004][BH-uploads-005][BH-uploads-006][BH-uploads-007][BH-uploads-008][BH-uploads-013][BH-uploads-014][BH-uploads-016][BH-uploads-019][BH-uploads-020][BH-uploads-021][BH-uploads-023][BH-uploads-033] 검색 · 상태 칩 · 상세 패널', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const gone = await readyBatch(a, 'word', '버린것.xlsx', await one('버린것', 'WJCA'));
  await ok(await a.post(`/api/v1/dict-batches/${gone.id}/discard`, { headers: { 'If-Match': String(gone.rev) } }), '버리기');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto('/uploads');
  await expect(page.locator('#ulh')).toHaveText(/^2건 · 최근 업로드 순/);
  await expect(pn(page)).not.toHaveClass(/open/);
  // 상세
  await tr(page, mine).click();
  await expect(page).toHaveURL(new RegExp(`sel=${mine.id}`));
  await expect(pn(page).getByRole('heading')).toHaveText('내것.xlsx');
  await expect(pn(page).locator('.rp-sub')).toHaveText(/^시험 모델러\(내부\) · \d\d\/\d\d \d\d:\d\d · 기준본 없음$/);
  await expect(pn(page).locator('dl')).toContainText('신규1');
  await expect(pn(page).locator('dt')).toHaveText(['신규', '변경', '동일', '동일 내용 대기', '다른 내용 대기(보류)', '버전 충돌', '후보 선택', '선행 승인(보류)', '오류', '파일에서 빠짐']);
  await expect(pn(page)).toContainText('아직 신청하지 않았습니다');
  await expect(pn(page).getByRole('link', { name: '이어서 작업' })).toHaveAttribute('href', `/excel-import?resume=${mine.id}`);
  await page.getByRole('button', { name: '상세 닫기 — 묶음은 그대로' }).click();
  await expect(page).not.toHaveURL(/sel=/);
  await expect(tr(page, mine)).toBeFocused();
  await page.waitForLoadState('networkidle');
  // 검색
  const q = page.locator('#uq');
  await q.fill('내것');
  await expect(page.locator('#ulh')).toContainText('2건 중 1건');
  await expect(page).toHaveURL(/q=/);
  await expect(page.locator('#ulh')).toContainText('검색: 내것');
  await q.press('ArrowDown');
  await expect(tr(page, mine)).toBeFocused();
  await tr(page, mine).press('Enter');
  await expect(pn(page)).toHaveClass(/open/);
  await q.focus();
  await q.press('Escape');
  await expect(q).toHaveValue('');
  // 상태 칩 — 선택이 풀린다
  await page.locator('[data-uf="취소"]').click();
  await expect(page).toHaveURL(/f=/);
  await expect(page.locator('#ub tr[data-b]')).toHaveCount(1);
  await expect(tr(page, gone)).toContainText('취소');
  await expect(pn(page)).not.toHaveClass(/open/);
  await page.locator('[data-uf="반영됨"]').click();
  await expect(page.locator('#ub')).toContainText('필터에 맞는 업로드가 없습니다');
  await page.locator('#ub [data-uclr="all"]').click();
  await expect(page.locator('#ub tr[data-b]')).toHaveCount(2);
  await expect(q).toBeFocused();
  // 주소 b= 별칭(업로드 번호)
  await page.goto(`/uploads?b=${mine.no}`);
  await expect(pn(page).getByRole('heading')).toHaveText('내것.xlsx');
});

let held: Batch;
test('[BH-uploads-010][BH-uploads-012][BH-uploads-022][BH-uploads-026][BH-uploads-034][BH-uploads-035] 신청한 묶음 — 보류 · 연결 신청 · 원본 · 보정본', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  held = await readyBatch(a, 'word', '보류.xlsx', await withHold('보류', 'WJD'));
  expect(held.counts).toMatchObject({ new: 2, waitDiff: 1 });
  const doc = await submitApi(a, held.id, '보류 시험');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/uploads?sel=${held.id}`);
  await expect(tr(page, held)).toContainText('신청됨');
  await expect(tr(page, held).getByText('보류 1 남음')).toHaveAttribute('title', '앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청');
  await expect(tr(page, held).getByRole('link', { name: doc })).toHaveAttribute('href', `/approvals?doc=${doc}`);
  await expect(pn(page)).toContainText('신규 2 · 변경 0 · 후보 0 · 사용 중지 0 — 보류 1 · 제외 0');
  await expect(pn(page)).toContainText('보류 1행 — 앞선 신청이 끝나면 다시 검증해 새 업로드 묶음으로 이어서 신청합니다.');
  await expect(page.locator('#hold-re')).toBeVisible();
  const [o] = await Promise.all([page.waitForEvent('download'), pn(page).getByRole('button', { name: '원본' }).click()]);
  expect(o.suggestedFilename()).toBe('보류.xlsx');
  expect((await readXlsx(readFileSync(await o.path())))['단어']).toHaveLength(4);
  const [f] = await Promise.all([page.waitForEvent('download'), pn(page).getByRole('button', { name: '보정본' }).click()]);
  expect(Object.keys(await readXlsx(readFileSync(await f.path())))).toContain('변경점');
  // 다른 사람(DA)에게는 [보류 행 다시 검증]이 없다
  await login(page, accountAuth, 'tda');
  await page.goto(`/uploads?sel=${held.id}`);
  await expect(pn(page)).toContainText('보류 1행');
  await expect(page.locator('#hold-re')).toHaveCount(0);
});

test('[BH-uploads-028] [보류 행 다시 검증] — 모두 아직 대기면 새 묶음을 만들지 않는다', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '모두대기.xlsx', await withHold('대기', 'WJE'));
  await submitApi(a, b.id, '모두 대기');
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/uploads?sel=${b.id}`);
  await page.locator('#hold-re').click();
  await expect(toastWith(page, '보류 1행 모두 아직 앞선 신청이 진행 중입니다 — 끝나면 다시 검증하세요')).toBeVisible();
  expect((await getBatch(a, b.id)).holdNext).toBeNull();
  await a.dispose();
});

test('[BH-uploads-027] [보류 행 다시 검증] 새 묶음에는 보류 행만 들어간다', async ({ baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '보류만.xlsx', await withHold('보만', 'WJF'));
  await submitApi(a, b.id, '보류만');
  // 앞선 신청을 끝낸다(반려) — 모두 결재 중이면 새 묶음을 만들지 않는다(BH-uploads-028)
  const d = await apiLogin(baseURL!, 'tda');
  const wait = await ok<{ rev: number }>(await d.get(`/api/v1/approvals/${seed.waitDoc.id}`), seed.waitDoc.id);
  await ok(await d.post(`/api/v1/approvals/${seed.waitDoc.id}/reject`, { headers: { 'If-Match': String(wait.rev) }, data: { why: '앞선 신청 정리' } }), '앞선 신청 반려');
  await d.dispose();
  const cur = await getBatch(a, b.id);
  const r = await a.post(`/api/v1/dict-batches/${b.id}/revalidate`, { headers: { 'If-Match': String(cur.rev), 'idempotency-key': `t109-${b.id}` }, data: { holds: true } });
  const nb = await settled(a, (await ok<Batch>(r, '보류 다시 검증')).id);
  const rows = await getRows(a, nb.id);
  expect(rows.map((x) => x.values.name)).toEqual([W.wait.name]);
  expect(nb.rowsTotal).toBe(1);
  await a.dispose();
});

test('[BH-uploads-027][BH-uploads-031] 앞선 신청이 끝난 뒤 [보류 행 다시 검증]으로 새 묶음을 이어 받는다', async ({ page, accountAuth, baseURL }) => {
  // 앞 시험이 seed.waitDoc을 끝냈으니 앞선 신청을 새로 낸다. 신청된 묶음의 보류 수는 이력으로 남는다(T-P3-111)
  const waitDoc = await changeWord(baseURL!, await curWait(baseURL!), '다시 먼저 신청한 설명', 'none', 'tmodin');
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '이어받기.xlsx', await withHold('이어', 'WJL'));
  expect(b.counts?.waitDiff).toBe(1);
  await submitApi(a, b.id, '이어 받기');
  await approveAll(baseURL!, waitDoc.id);
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/uploads?sel=${b.id}`);
  await page.locator('#hold-re').click({ timeout: 10_000 });
  const t = toastWith(page, '보류 1행 다시 검증 — 신청 가능 1 · 아직 대기 0. 새 묶음');
  await expect(t).toContainText('에서 이어서 신청하세요');
  const next = (await getBatch(a, b.id)).holdNext!;
  await expect(page).toHaveURL(new RegExp(`sel=${next}`));
  await expect(pn(page)).toContainText('의 보류 행입니다.');
  await t.getByRole('button', { name: '이어서 작업' }).click();
  await expect(page).toHaveURL(new RegExp(`/excel-import\\?resume=${next}`));
  await a.dispose();
});

/** 보류 단어의 지금 판(ver) — 앞 시험이 변경을 승인해 반영하면 시드 때 받은 ver는 낡아 변경 신청이 409(F-1282) */
async function curWait(baseURL: string): Promise<Found> {
  const f = (await search(baseURL, W.wait.name)).find((x) => x.kind === 'word' && x.name === W.wait.name);
  if (!f) throw new Error(`보류 단어 없음: ${W.wait.name}`);
  return f;
}

/** 보류 1행이 이제 신청 가능해진(앞선 신청 완료) 신청된 묶음 — 029 · 030 준비 */
async function readyHeld(baseURL: string, file: string, p: string, ab: string): Promise<Batch> {
  // 앞선 신청: 시드의 대기 문서가 아직 결재 중이면 그것을(이 시험만 돌릴 때), 끝났으면 새로 낸다
  const d = await apiLogin(baseURL, 'tda');
  const sd = await ok<{ step: string }>(await d.get(`/api/v1/approvals/${seed.waitDoc.id}`), seed.waitDoc.id);
  await d.dispose();
  const waitDoc = ['done', 'rejected', 'withdrawn'].includes(sd.step) ? await changeWord(baseURL, await curWait(baseURL), `${p} 먼저 신청한 설명`, 'none', 'tmodin') : seed.waitDoc;
  const a = await apiLogin(baseURL, 'tmodin');
  const b = await readyBatch(a, 'word', file, await withHold(p, ab));
  expect(b.counts?.waitDiff).toBe(1);
  await submitApi(a, b.id, file);
  await a.dispose();
  await approveAll(baseURL, waitDoc.id);
  return b;
}

test('[BH-uploads-030] 다른 탭에서 사용자가 바뀐 뒤 [보류 행 다시 검증] → 처리하지 않고 ‘사용자가 바뀌었습니다(지금 {이름})’ + [새로고침]', async ({ page, accountAuth, baseURL }) => {
  const b = await readyHeld(baseURL!, '탭바뀜.xlsx', '탭바', 'WJN');
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/uploads?sel=${b.id}`);
  await expect(page.locator('#hold-re')).toBeVisible();
  // 같은 브라우저의 다른 탭에서 tda로 로그인
  const q = await page.context().newPage();
  await q.goto('/login');
  await q.getByLabel('ID', { exact: true }).fill('tda');
  await q.getByLabel('비밀번호', { exact: true }).fill(testPassword());
  await q.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(q.getByRole('banner')).toBeVisible();
  const sent: string[] = [];
  page.on('request', (x) => {
    if (x.method() === 'POST' && x.url().includes('/revalidate')) sent.push(x.url());
  });
  await page.locator('#hold-re').click();
  const t = toastWith(page, `다른 탭에서 사용자가 바뀌었습니다(지금 ${acct('tda').name}) — 새로고침한 뒤 다시 처리하세요`);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(sent, '처리하지 않음(요청 없음)').toEqual([]);
  const a = await apiLogin(baseURL!, 'tmodin');
  expect((await getBatch(a, b.id)).holdNext, '새 묶음 없음').toBeNull();
  await a.dispose();
  await q.close();
});

test('[BH-approvals-049][BH-approvals-100][BH-uploads-025] 반려된 엑셀 일괄 — 보완 배너 · 이어서 작업 · 결재함에서 다시 신청', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '반려될것.xlsx', await one('반려', 'WJGA'));
  const doc = await submitApi(a, b.id, '반려될 신청');
  const d = await apiLogin(baseURL!, 'tda');
  const cur = await ok<{ rev: number }>(await d.get(`/api/v1/approvals/${doc}`), doc);
  await ok(await d.post(`/api/v1/approvals/${doc}/reject`, { headers: { 'If-Match': String(cur.rev) }, data: { why: '보완 필요' } }), '반려');
  await d.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/uploads?sel=${b.id}`);
  await expect(tr(page, b)).toContainText('반려·회수 — 보완 필요');
  await expect(pn(page)).toContainText('반려·회수됐습니다. 이어서 보정한 뒤 다시 신청하면 새 신청번호가 만들어지고 이 묶음에 연결됩니다.');
  await page.goto(`/approvals?doc=${doc}`);
  await expect(page.locator('#batch-sum').getByRole('link', { name: b.no })).toHaveAttribute('href', `/uploads?sel=${b.id}`);
  // BH-approvals-100(TP4006-04): 누르기 전 결재 상세 바닥 — ‘신청자로서’ + [보완해서 다시 신청](excel-import?resume=) + ‘새 신청번호로 만들어집니다’
  const zone = page.getByRole('complementary', { name: '결재 문서' }).locator('.rp-foot .foot-zone');
  await expect(zone).toHaveCount(1);
  await expect(zone.locator('.zl')).toHaveText('신청자로서');
  const redo = zone.getByRole('link', { name: '보완해서 다시 신청', exact: true });
  await expect(redo).toHaveAttribute('href', `/excel-import?resume=${b.id}`);
  await expect(zone.locator('.caption')).toHaveText('새 신청번호로 만들어집니다');
  await redo.click();
  await expect(page).toHaveURL(new RegExp(`/excel-import\\?resume=${b.id}$`));
  await expect(page.locator('#resume-banner')).toContainText('보완해서 다시 신청하면 새 신청번호가 만들어집니다');
  // 다시 신청 — 새 신청번호
  const doc2 = await submitApi(a, b.id, '보완해 다시 신청');
  expect(doc2).not.toBe(doc);
  expect((await getBatch(a, b.id)).docs.map((x) => x.id)).toEqual([doc, doc2]);
  await a.dispose();
});

test('[BH-approvals-122][BH-approvals-163][BH-uploads-036][BH-uploads-037][BH-excel-import-139] 일괄 결정 — 결재 화면에서 승인 · 최종 승인 → 반영됨, 반영본 내려받기', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '결정.xlsx', await smallXlsx(WORD_HEAD, [1, 2, 3].map((i) => [`${M}결정${'가나다'[i - 1]}`, `WJH${'ABC'[i - 1]}`, `decide ${i}`, `결정 ${i}`])));
  const doc = await submitApi(a, b.id, '일괄 결정');
  // 한 문서의 3건을 한 번에 결정 — DA → (업무 검토) → 최종
  for (const [step, who] of [['da', 'tda'], ['biz', 'tbiz'], ['final', 'town']] as const) {
    const now = await ok<{ step: string }>(await a.get(`/api/v1/approvals/${doc}`), doc);
    if (now.step !== step) continue;
    await login(page, accountAuth, who);
    await gotoIdle(page, `/approvals?doc=${doc}`);
    await page.locator('#btn-apr').click();
    const dlg = page.locator('#mo-apr');
    await expect(dlg).toBeVisible();
    const [res] = await Promise.all([
      page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/approvals/${doc}/approve` && r.request().method() === 'POST'),
      dlg.getByRole('button', { name: '승인', exact: true }).click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
  }
  const done = await ok<{ step: string; items: Array<{ status: string }> }>(await a.get(`/api/v1/approvals/${doc}`), doc);
  expect(done.step).toBe('done');
  expect(done.items.map((i) => i.status)).toEqual(['applied', 'applied', 'applied']);
  // 신청자 — 완료 띠 · 업로드 이력 · 반영본
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/approvals?doc=${doc}`);
  // BH-approvals-163(TP4006-03): 초록 띠 문구 + 띠 안 [모델 엑셀 가져오기] → import-excel
  const next = page.locator('#batch-next');
  await expect(next).toHaveClass(/\bbanner\b.*\bsuccess\b/);
  await expect(next.locator('.grow')).toHaveText('사전이 준비됐습니다 — 이제 모델을 가져오세요.');
  const imp = next.getByRole('link', { name: '모델 엑셀 가져오기', exact: true });
  await expect(imp).toHaveAttribute('href', '/import-excel');
  await imp.click();
  await expect(page).toHaveURL(/\/import-excel$/);
  await page.goto(`/uploads?sel=${b.id}`);
  await expect(tr(page, b)).toContainText('반영됨');
  const [d] = await Promise.all([page.waitForEvent('download'), pn(page).getByRole('button', { name: '반영본', exact: true }).click()]);
  // ‘반영본_{ID}.xlsx’ — 반영 시점의 새 버전 · ID(BH-uploads-036, 목업 uploads.html 84줄)
  expect(d.suggestedFilename()).toBe(`반영본_${b.no}.xlsx`);
  const sheet = (await readXlsx(readFileSync(await d.path())))['단어']!;
  const names = [1, 2, 3].map((i) => `${M}결정${'가나다'[i - 1]}`);
  expect(sheet.slice(1).map((r) => r[0])).toEqual(names);
  // 실제 반영 결과(사전의 지금 항목 ID · 버전)와 대조
  const applied = await Promise.all(names.map(async (n) => (await search(baseURL!, n)).filter((f) => f.kind === 'word' && f.name === n)));
  for (const f of applied) expect(f, '반영된 단어 한 건').toHaveLength(1);
  const [hId, hVer, hBl] = ['항목 ID', '버전', '기준본'].map((h) => sheet[0]!.indexOf(h));
  expect([hId, hVer, hBl].every((i) => i >= 0), '숨김 열 머리글').toBe(true);
  expect(sheet.slice(1).map((r) => [String(r[hId!]), Number(r[hVer!])])).toEqual(applied.map(([f]) => [f!.id, f!.ver]));
  // 새 기준본 하나(왕복 다음 차례)
  expect(new Set(sheet.slice(1).map((r) => String(r[hBl!] ?? ''))).size).toBe(1);
  expect(String(sheet[1]![hBl!] ?? '')).not.toBe('');
  await pn(page).getByRole('link', { name: '반영본 다시 올려 확인' }).click();
  await expect(page).toHaveURL(new RegExp(`/excel-import\\?verify=${b.id}`));
  await expect(page.locator('#resume-banner')).toContainText('사전이 준비됐습니다 — 이제 모델을 가져오세요.');
  await a.dispose();
});

test('[BH-uploads-011][BH-uploads-024] 검증 뒤 사전이 바뀐 임시 저장 묶음 — 재검증 필요', async ({ page, accountAuth, baseURL }) => {
  await changeWord(baseURL!, seed.found.stale, '재검증을 부르는 변경');
  await login(page, accountAuth, 'tmodin');
  // 상세를 열지 않은 목록에서도 보인다(F-1025)
  await page.goto('/uploads');
  await expect(tr(page, mine).getByText('재검증 필요')).toBeVisible();
  await page.goto(`/uploads?sel=${mine.id}`);
  await expect(tr(page, mine).getByText('재검증 필요')).toHaveAttribute('title', '검증 뒤 검수 기준·사전이 바뀜');
  await expect(pn(page)).toContainText('검증 뒤 검수 기준 또는 사전이 바뀌었습니다 — [이어서 작업]에서 다시 검증해야 신청할 수 있습니다. 화면에서 고친 값은 유지됩니다.');
});

test('[BH-approvals-162] 신청 직후 결재함 — 다음 단계 ‘사전이 준비되면(승인 뒤) 모델을 가져오세요.’', async ({ page, accountAuth, baseURL }) => {
  const a = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(a, 'word', '다음단계.xlsx', await one('다음단계', 'WJKA'));
  const doc = await submitApi(a, b.id, '다음 단계');
  await a.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/approvals?new=1&doc=${doc}`);
  const nb = page.locator('#new-banner');
  await expect(nb.locator('.u-mt-8')).toHaveText('사전이 준비되면(승인 뒤) 모델을 가져오세요. 모델 엑셀 가져오기');
  const imp = nb.getByRole('link', { name: '모델 엑셀 가져오기', exact: true });
  await expect(imp).toHaveAttribute('href', '/import-excel');
  await expect(nb.getByRole('link', { name: '표준 맞추기에서 반영' })).toHaveCount(0);
  await imp.click();
  await expect(page).toHaveURL(/\/import-excel$/);
});

/** 표준 맞추기에서 낸 용어 신청(계약 ApprovalCreate.area — F-729)과 같은 본문을 준비 단계 API로 — 문서 번호 */
async function termReq(baseURL: string, who: string, area: string | null, name: string, abbr: string): Promise<string> {
  const c = await apiLogin(baseURL, who);
  try {
    const data = { type: 'dict', basket: `std-${randomUUID()}`, title: `다음 단계 용어 ${name}`, why: `다음 단계 용어 ${name}`, ...(area ? { area } : {}), items: [{ key: 't1', kind: 'term', op: 'add', name, abbr, dom: '코드C2' }] };
    return (await ok<{ id: string }>(await c.post('/api/v1/approvals', { headers: { 'idempotency-key': randomUUID() }, data }), `용어 신청 ${who}`)).id;
  } finally {
    await c.dispose();
  }
}

test('[BH-approvals-162] 신청 직후 결재함 — 모델에서 온 용어 신청은 ‘승인되면 표준 맞추기에서 모델에 반영합니다.’ + [표준 맞추기에서 반영] · model.edit 없음 · 그 밖의 사전 신청은 숨김', async ({ page, accountAuth, baseURL }) => {
  // TP4006-02: ?new=1&doc=ID 화면의 용어 신청 갈래. 영역은 신청자의 담당 시스템(ERP) 안에 만든다
  const adm = await apiLogin(baseURL!, 'tadm');
  const area = (await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `다음단계영역-${Date.now() % 100000}` } }), '영역')).id;
  await adm.dispose();
  const nb = page.locator('#new-banner');
  // 보임 — 모델러(model.edit) 본인이 업무 영역에서 낸 용어 신청
  const std = await termReq(baseURL!, 'tmodin', area, '구분코드', 'SE_CD');
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/approvals?new=1&doc=${std}`);
  await expect(nb.locator('.u-mt-8')).toHaveText('승인되면 표준 맞추기에서 모델에 반영합니다. 표준 맞추기에서 반영');
  const go = nb.getByRole('link', { name: '표준 맞추기에서 반영', exact: true });
  await expect(go).toHaveAttribute('href', `/standardize?area=${area}&f=todo`);
  await expect(nb.getByRole('link', { name: '모델 엑셀 가져오기' })).toHaveCount(0);
  await go.click();
  await expect(page).toHaveURL(new RegExp(`/standardize\\?area=${area}&f=todo$`));
  // 숨김 — 그 밖의 사전 신청(영역 없는 용어 신청). 띠(신청 완료)가 그려진 뒤에는 다음 단계가 이미 정해져 있다(같은 렌더)
  const plain = await termReq(baseURL!, 'tmodin', null, '부서코드', 'DEPT_CD');
  await page.goto(`/approvals?new=1&doc=${plain}`);
  await expect(nb.locator('.banner')).toContainText(`${plain} 신청됨`);
  await expect(nb.locator('.u-mt-8')).toHaveCount(0);
  await expect(nb.getByRole('link')).toHaveCount(0);
  // 숨김 — model.edit 없음(DA — dict.request는 있음)이 낸 같은 꼴의 용어 신청
  const noEdit = await termReq(baseURL!, 'tda', area, '부서구분코드', 'DEPT_SE_CD');
  await login(page, accountAuth, 'tda');
  await page.goto(`/approvals?new=1&doc=${noEdit}`);
  await expect(nb.locator('.banner')).toContainText(`${noEdit} 신청됨`);
  await expect(nb.locator('.u-mt-8')).toHaveCount(0);
  await expect(nb.getByRole('link', { name: '표준 맞추기에서 반영' })).toHaveCount(0);
});

test('검색창에 연달아 빠르게 쳐도 글자가 남는다(결함 재현 — 추적 태그 없음)', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await gotoIdle(page, '/uploads');
  const q = page.locator('#uq');
  for (let i = 0; i < 5; i++) {
    await q.fill('');
    await q.pressSequentially('abcdefghij0123456789');
    await expect(q).toHaveValue('abcdefghij0123456789');
  }
});
