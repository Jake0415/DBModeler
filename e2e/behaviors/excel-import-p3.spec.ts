// 사전 엑셀 일괄(SC-13) E2E — T-P3-109. 실제 API · 실제 읽기 작업(worker) · 실제 DB.
// 기대 = 목업 docs/ux/mockups/excel-import.html + docs/impl/trace/behaviors/excel-import.json 문장(구현 코드에서 베끼지 않는다).
// - 자료는 화면 · API로만(DB 직접 쓰기 없음): 기관 단어 5 + 진행 중 신청 2(e2e/fixtures/dict-batch-data.ts), 파일은 실행 중에 만든다(dict-batch-xlsx.ts).
// - 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. worker는 이 파일이 띄우고 끝에 끈다(Playwright webServer에 worker가 없다).
// - 제품이 사양과 다르게 하는 행은 단언을 낮추지 않고 test.fixme(이유)로 둔다.
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, type Download, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { W, M, approveAll, changeWord, chip, getBatch, getRows, putFile, readyBatch, rowAt, seedWords, step, submitApi, toReview, uploadApi, type Seed } from '../fixtures/dict-batch-data';
import { TERM_HEAD, WORD_HEAD, WORD_HEAD_ALIAS, XLSX_MIME, readXlsx, smallXlsx, writeOversizeWordXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, requestDict, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let worker: ChildProcess | null = null;
let seed: Seed;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 기관 단어', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  seed = await seedWords(baseURL!);
});
test.beforeEach(() => test.setTimeout(120_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
const bytes = async (d: Download): Promise<Buffer> => readFileSync(await d.path());
const eng = (abbr: string) => `${abbr} word`;

/** 영문 대문자 → 전각(엑셀에서 흔한 입력 실수) */
const fullWidth = (v: string) => [...v].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('');
/** 섞인 단어 파일 — 2 신규 · 3 동일 · 4 변경 · 5 · 6 오류(약어가 전각 글자 — P-CHARS, 자동 수정 대상) · 7 오류(약어 중복) · 8 같은 내용 결재 중 · 9 다른 내용 결재 중 */
const mixed = (p: string, ab: string) =>
  smallXlsx(WORD_HEAD, [
    [`${M}${p}새`, `${ab}N`, 'new word', '새 단어'],
    [W.same.name, W.same.abbr, eng(W.same.abbr), W.same.description],
    [W.chg.name, W.chg.abbr, eng(W.chg.abbr), `파일에서 고친 설명 ${p}`],
    [`${M}${p}전각`, fullWidth(`${ab}F`), 'wide word', '약어 전각'],
    [`${M}${p}반각`, fullWidth(`${ab}G`), 'wide word', '약어 전각 둘'],
    [`${M}${p}겹침`, W.same.abbr, 'dup word', '약어 겹침'],
    [W.pend.name, W.pend.abbr, eng(W.pend.abbr), W.pend.description],
    [W.wait.name, W.wait.abbr, eng(W.wait.abbr), '파일에서 다르게 고친 설명'],
  ]);

test('[SC-13][BH-excel-import-001][BH-excel-import-002][BH-excel-import-006][BH-excel-import-007][BH-excel-import-010][BH-excel-import-017][BH-excel-import-019][BH-excel-import-021][BH-excel-import-024][BH-excel-import-031][BH-excel-import-032][BH-excel-import-034][BH-excel-import-140] 1 ~ 3단계 — 종류 · 파일 형식 거부 · 머리글이 다른 파일의 매핑 미리보기', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?kind=단어');
  await expect(page).toHaveTitle('사전 엑셀 일괄 · NeoDB');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('사전 엑셀 일괄');
  await expect(step(page)).toContainText('방식·종류');
  await expect(page.locator('#recent')).toContainText('최근 업로드가 없습니다');
  await expect(page.locator('#prev')).toBeDisabled();
  await expect(page.getByRole('button', { name: '표준단어' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#crumb')).toHaveText('기관 사전 · 표준단어');
  await expect(page.locator('#kind-note')).toContainText('영문약어명 중복(W-DUPABBR)·비슷한 약어(W-SIMABBR, 경고)·약어 길이(W-ABBRLEN)');
  await page.getByRole('button', { name: '표준도메인' }).click();
  await expect(page.locator('#kind-note')).toContainText('데이터 타입(D-BADTYPE');
  await page.getByRole('button', { name: '표준용어' }).click();
  await expect(page.locator('#kind-note')).toHaveCount(0);
  await page.getByRole('button', { name: '표준단어' }).click();

  await page.locator('#next').click();
  await expect(step(page)).toContainText('업로드');
  await expect(page.locator('#next')).toBeDisabled();
  await expect(page.locator('#hint')).toHaveText('파일을 선택하세요');
  await putFile(page, '메모.txt', Buffer.from('x'), 'text/plain');
  await expect(page.locator('#type-err')).toContainText('올릴 수 없습니다 — ‘메모.txt’ · XLSX · XLS · CSV 파일만 올릴 수 있습니다. 사전에서 내려받은 편집용 엑셀이나 빈 양식을 쓰세요.');
  await expect(page.locator('#filecard')).toHaveCount(0);
  await expect(page.locator('#next')).toBeDisabled();

  const buf = await smallXlsx(WORD_HEAD_ALIAS, [['별칭 설명', `${M}별칭`, '버릴 값', 'alias word', 'WPQA']]);
  await putFile(page, '구양식.xlsx', buf);
  await expect(page.locator('#fc-name')).toHaveText('구양식.xlsx');
  await expect(toastWith(page, '‘구양식.xlsx’ 올림')).toBeVisible();
  await expect(page.locator('#bl-ok')).toBeVisible();
  await page.locator('#next').click();
  await expect(step(page)).toContainText('열 매핑');
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#map-req')).toHaveText('3/3');
  const tr = (h: string) => page.locator('#map-body tr').filter({ has: page.getByRole('cell', { name: h, exact: true }).first() });
  await expect(page.locator('#map-body tr')).toHaveCount(5);
  // 위치가 아니라 머리글 이름으로 — 첫 열 ‘단어설명’은 설명, 다섯째 열 ‘영문약어’는 영문약어명
  await expect(tr('단어설명')).toContainText('설명');
  await expect(tr('단어설명')).toContainText('(구 양식 별칭)');
  await expect(tr('영문약어')).toContainText('영문약어명 *');
  await expect(tr('영문약어')).toContainText('자동');
  await expect(tr('비고')).toContainText('확인 필요');
  await expect(tr('비고').getByRole('combobox')).toHaveValue('');
  await expect(page.locator('#map-note')).toContainText('비고 열은 가져오지 않음으로 둡니다');
  // 지난 단계 단추 · [파일 바꾸기]
  await expect(page.locator('#steps [data-goto="1"]')).toBeVisible();
  await page.locator('#map-repick').click();
  await expect(step(page)).toContainText('업로드');
  await page.locator('#steps [data-goto="1"]').click();
  await expect(step(page)).toContainText('방식·종류');
  await expect(page.getByRole('heading', { name: '가져오는 방식 · 종류 고르기' })).toBeFocused();
});

test('[BH-excel-import-004][BH-excel-import-008][BH-excel-import-012][BH-excel-import-025][BH-excel-import-027] 방식 · 종류 바꾸기와 끌어 놓기', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?mode=init&kind=단어');
  await expect(page.locator('.modecard[data-mode="new"]')).toHaveClass(/\bon\b/);
  const buf = await smallXlsx(WORD_HEAD, [[`${M}끌기`, 'WPQB', 'drop word', '끌어 놓기']]);
  const drop = async (n: number) => {
    const dt = await page.evaluateHandle(
      ([b64, count, mime]) => {
        const t = new DataTransfer();
        const bin = Uint8Array.from(atob(b64 as string), (c) => c.charCodeAt(0));
        for (let i = 1; i <= (count as number); i++) t.items.add(new File([bin], `끌기${i}.xlsx`, { type: mime as string }));
        return t;
      },
      [buf.toString('base64'), n, XLSX_MIME] as const,
    );
    await page.dispatchEvent('body', 'drop', { dataTransfer: dt });
  };
  await drop(2);
  await expect(toastWith(page, '파일 2개 중 첫 파일만 올립니다 — 한 번에 한 파일')).toBeVisible();
  await expect(step(page)).toContainText('업로드');
  await expect(page.locator('#fc-name')).toHaveText('끌기1.xlsx');
  await expect(page.locator('#bl-t')).toHaveText('초기 적재 — 기준본 없이 새 항목만 등록합니다. 빠짐·충돌 판정은 하지 않습니다.');
  // 종류를 바꾸면 고른 파일이 풀린다
  await page.locator('#steps [data-goto="1"]').click();
  await page.getByRole('button', { name: '표준용어' }).click();
  await expect(toastWith(page, '종류를 표준용어로 바꿨습니다 — 그 양식 파일을 다시 선택하세요')).toBeVisible();
  await page.getByRole('button', { name: '표준단어' }).click();
  await drop(1);
  await page.locator('#next').click();
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 30_000 });
  await drop(1);
  await expect(toastWith(page, '파일은 1 · 2단계에서 올립니다 — [파일 바꾸기]로 돌아가세요')).toBeVisible();
  await expect(step(page)).toContainText('열 매핑');
});

test('[BH-excel-import-022] 20MB 넘는 파일 — 화면에서 막고 서버도 거부(요청을 보내지 않음)', async ({ page, accountAuth, baseURL }, info) => {
  await login(page, accountAuth, 'tmodin');
  const file = info.outputPath('20MB초과.xlsx');
  const size = await writeOversizeWordXlsx(file);
  await page.goto('/excel-import?kind=단어');
  await page.locator('#next').click();
  let posted = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v1/dict-batches') posted++;
  });
  await page.locator('#file-in').setInputFiles(file);
  await expect(page.locator('#big-err')).toContainText(
    `올릴 수 없습니다 — ${(size / 1024 / 1024).toFixed(1)}MB · 상한 20MB를 넘었습니다. 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.`,
  );
  await expect(page.locator('#next')).toBeDisabled();
  expect(posted, '올리기 요청을 보내지 않음').toBe(0);
  // 화면을 거치지 않아도 서버가 같은 상한으로 거부한다
  const c = await apiLogin(baseURL!, 'tmodin');
  const r = await uploadApi(c, 'word', '20MB초과.xlsx', readFileSync(file));
  expect(r.status(), await r.text()).toBe(413);
  expect(((await r.json()) as { code: string }).code).toBe('VALIDATION_FILE_TOO_LARGE');
  await c.dispose();
});

test('[BH-excel-import-035][BH-excel-import-037][BH-excel-import-040][BH-excel-import-041][BH-excel-import-042][BH-excel-import-053][BH-excel-import-054][BH-excel-import-056][BH-excel-import-058][BH-excel-import-059][BH-excel-import-061][BH-excel-import-062][BH-excel-import-079][BH-excel-import-081][BH-excel-import-084][BH-excel-import-093] 검증 · 분류 — 신규 · 변경 · 동일 · 결재 중 · 오류가 나뉘고 거를 수 있다', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?kind=단어');
  await page.locator('#next').click();
  await putFile(page, '분류.xlsx', await mixed('분류', 'WKA'));
  await page.locator('#next').click();
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 30_000 });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
  const id = new URL(page.url()).searchParams.get('resume')!;
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await getBatch(c, id);
  await c.dispose();
  await expect(toastWith(page, `검증·비교 완료 — ${b.no}로 임시 저장했습니다`)).toBeVisible();
  await expect(page.locator('#crumb')).toHaveText(`기관 사전 · 표준단어 · ${b.no}`);
  await expect(page.locator('#saved')).toHaveText(new RegExp(`^${b.no} · 임시 저장 \\d\\d:\\d\\d$`));
  await expect(page.locator('#chips')).toBeFocused();
  for (const [st, n] of [['', 8], ['err', 3], ['conflict', 0], ['pick', 0], ['new', 1], ['chg', 1]] as const) await expect(chip(page, st).locator('.n')).toHaveText(String(n));
  await expect(chip(page, 'conflict')).toHaveClass(/zero/);
  const st = (r: number) => rowAt(page, r).locator('.st .badge');
  for (const [r, t] of [[2, '신규'], [3, '동일'], [4, '변경'], [5, '오류'], [6, '오류'], [7, '오류'], [8, '같은 내용 결재 중'], [9, '다른 내용 결재 중']] as const) await expect(st(r)).toHaveText(t);
  // 바뀐 칸 — 옛 값 취소선 + 새 값
  await expect(rowAt(page, 4).locator('.cell-chg .old-v')).toHaveText(W.chg.description);
  await expect(rowAt(page, 4).locator('.cell-chg')).toContainText('파일에서 고친 설명 분류');
  await expect(page.locator('#legend')).toHaveText(/녹색 신청.*회색 제외.*파랑 같은 내용 결재 중.*주황 확인·선택·보류.*붉은색 오류.*경고\(신청 가능, 기록\).*= 바뀐 칸/s);
  // 칩 · 더보기 거르기
  await chip(page, 'err').click();
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(3);
  await expect(chip(page, 'err')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip(page, 'err')).toBeFocused();
  await page.locator('#more-f').selectOption('same');
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(1);
  await expect(page.locator('#more-f option').first()).toHaveText('다른 상태 해제');
  // 규칙 단추
  await expect(page.locator('#errbar')).toContainText('오류 3');
  const rule = page.locator('#errbar [data-rule="W-DUPABBR"]');
  await rule.click();
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(1);
  await expect(rule).toBeFocused();
  await rule.click();
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(8);
  // 행 상세
  await rowAt(page, 4).click();
  const pn = page.locator('#pn-row');
  await expect(pn.getByRole('heading')).toHaveText(`4행 · ${W.chg.name}`);
  await expect(pn).toContainText('처리: 변경 신청');
  await expect(pn.locator('#pn-cmp')).toContainText(W.chg.description);
  await rowAt(page, 9).click();
  await expect(pn.locator('#pn-wait')).toContainText(`${seed.waitDoc.id} 진행 중 — 고친 값은 보류로 보존됩니다. 그 신청이 끝나면 [보류 행 다시 검증]으로 이어갑니다.`);
  await rowAt(page, 8).click();
  await expect(pn.locator('#pn-wait')).toContainText(`${seed.pendDoc.id} 진행 중 — 같은 내용이라 제외합니다.`);
  await expect(pn.getByRole('link', { name: '결재 보기' })).toHaveAttribute('href', `/approvals?doc=${seed.pendDoc.id}`);
  // F8 다음 오류
  await page.keyboard.press('F8');
  await expect(rowAt(page, 5)).toHaveAttribute('aria-selected', 'true');
  await expect(rowAt(page, 5).locator('td[contenteditable="true"]')).toBeFocused();
  await expect(pn.locator('#pn-err')).toContainText('무엇이 틀렸나 · P-CHARS');
  await expect(pn.locator('#pn-err')).toContainText('표에서 붉은 칸(영문약어명)을 바로 고치면 즉시 다시 검증합니다(Enter 확인 · Esc 파일 값).');
  await expect(page.locator('#hint')).toHaveText('오류 3행은 신청에서 빠집니다 · F8 다음 오류');
  await expect(page.locator('#next')).toHaveText('신청 준비');
});

test('[BH-excel-import-043][BH-excel-import-044][BH-excel-import-045][BH-excel-import-046][BH-excel-import-063][BH-excel-import-064][BH-excel-import-072][BH-excel-import-073][BH-excel-import-074][BH-excel-import-086][BH-excel-import-030] 칸 보정 · 수정 제안 · 실행 취소', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '보정.xlsx', await mixed('보정', 'WKB'));
  const cell = rowAt(page, 7).locator('td[data-f="abbr"]');
  await expect(cell).toHaveClass(/cell-err/);
  await expect(cell).toHaveAttribute('title', /^W-DUPABBR: /);
  // 실패 — 저장하지 않고 붉게
  await cell.fill('abc');
  await cell.press('Enter');
  await expect(page.locator('#cellmsg')).toContainText('7행 영문약어명 ‘abc’ — ');
  await expect(page.locator('#cellmsg')).toContainText('저장하지 않았습니다 · 고친 뒤 Enter, 파일 값으로 되돌리려면 Esc');
  await expect(rowAt(page, 7).locator('td[data-f="abbr"]')).toHaveAttribute('aria-invalid', 'true');
  // Esc — 파일 값
  await rowAt(page, 7).locator('td[data-f="abbr"]').press('Escape');
  await expect(page.locator('#cellmsg')).toBeHidden();
  await expect(rowAt(page, 7).locator('td[data-f="abbr"]')).toHaveText(W.same.abbr);
  // 통과 — 다시 판정 + [실행 취소]
  await rowAt(page, 7).locator('td[data-f="abbr"]').fill('WKBH');
  await rowAt(page, 7).locator('td[data-f="abbr"]').press('Enter');
  const t1 = toastWith(page, '7행 다시 검증 — 통과 · 신규');
  await expect(t1).toBeVisible();
  await expect(rowAt(page, 7).locator('.st .badge')).toHaveText('신규');
  await expect(rowAt(page, 7).locator('.cell-fix')).toHaveAttribute('title', `파일 값: ${W.same.abbr}`);
  await expect(chip(page, 'err').locator('.n')).toHaveText('2');
  await expect(page.locator('#undo-last')).toHaveText(/^마지막 작업: 7행 영문약어명 고침 · \d\d:\d\d$/);
  await expect(page.locator('#undo-btn')).toHaveText('되돌리기 (1)');
  await t1.getByRole('button', { name: '실행 취소' }).click();
  await expect(toastWith(page, '되돌렸습니다 — 7행 영문약어명 고침')).toBeVisible();
  await expect(rowAt(page, 7).locator('.st .badge')).toHaveText('오류');
  await expect(page.locator('#undo-btn')).toHaveText('되돌리기 (0)');
  // 수정 제안
  await rowAt(page, 5).click();
  await expect(page.locator('#pn-sug')).toContainText('검사: 통과 · 신규');
  await page.locator('#apply-fix').click();
  await expect(toastWith(page, '5행을 보정했습니다 — 통과 · 신규')).toBeVisible();
  await expect(rowAt(page, 5).locator('.cell-fix')).toContainText('WKBF');
  // 방금 바꾼 행만 · Ctrl+Z
  await page.locator('#recent-f').click();
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(1);
  await page.locator('#recent-f').click();
  await rowAt(page, 2).click();
  await page.keyboard.press('Control+z');
  await expect(toastWith(page, '되돌렸습니다 — 5행 수정 제안 적용')).toBeVisible();
  await expect(rowAt(page, 5).locator('.st .badge')).toHaveText('오류');
  await page.locator('#undo-btn').click({ force: true });
  await expect(toastWith(page, '되돌릴 작업이 없습니다')).toBeVisible();
  // 보정이 있는 묶음에서 파일 바꾸기
  const no = (await page.locator('#saved').innerText()).split(' ')[0]!;
  await page.locator('#steps [data-goto="2"]').click();
  await page.locator('#repick').click();
  await expect(toastWith(page, `새 파일은 새 업로드 묶음으로 검증합니다 — ${no}의 보정·선택은 그 묶음에 그대로 남습니다(업로드 이력에서 이어서 작업)`)).toBeVisible();
  await expect(page.locator('#filecard')).toHaveCount(0);
});

test('[BH-excel-import-057][BH-excel-import-095][BH-excel-import-097][BH-excel-import-098][BH-excel-import-099][BH-excel-import-100] 자동 수정 미리보기 — 고른 행만 적용, 실행 취소', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '자동.xlsx', await mixed('자동', 'WKC'));
  await page.locator('#auto-all').click();
  await expect(page.locator('#auto-sub')).toHaveText('지금 표에 보이는 오류 행 중 자동으로 고칠 수 있는 2건입니다. 적용할 행만 고르세요.');
  await expect(page.locator('#auto-body input[type="checkbox"]').first()).toBeFocused();
  await expect(page.locator('#auto-body tr').first()).toContainText('통과 · 신규');
  await page.keyboard.press('Escape');
  await expect(page.locator('#mo-auto')).toHaveCount(0);
  await expect(page.locator('#auto-all')).toBeFocused();
  await expect(chip(page, 'err').locator('.n')).toHaveText('3');
  await page.locator('#auto-all').click();
  const ck = page.locator('#auto-ck');
  await page.locator('#auto-body input[type="checkbox"]').first().uncheck();
  await expect.poll(() => ck.evaluate((e: HTMLInputElement) => e.indeterminate)).toBe(true);
  await expect(page.locator('#auto-go')).toHaveText('1건 적용');
  await ck.check();
  await ck.uncheck();
  await expect(page.locator('#auto-go')).toHaveText('적용할 행을 고르세요');
  await expect(page.locator('#auto-go')).toBeDisabled();
  await ck.check();
  await page.locator('#auto-go').click();
  const t = toastWith(page, '자동 수정 2건 적용');
  await expect(t).toBeVisible();
  // 2건 이상 — ‘방금 바꾼 행만’ 보기
  await expect(page.locator('#recent-f')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#grid-body tr[data-n]')).toHaveCount(2);
  await expect(rowAt(page, 6).locator('.cell-fix')).toContainText('WKCG');
  await t.getByRole('button', { name: '실행 취소' }).click();
  await expect(toastWith(page, '되돌렸습니다 — 자동 수정 2건')).toBeVisible();
  await expect(chip(page, 'err').locator('.n')).toHaveText('3');
});

test('[BH-excel-import-048][BH-excel-import-101][BH-excel-import-102][BH-excel-import-103][BH-excel-import-109][BH-excel-import-110] 찾아 바꾸기 — 미리보기 · Enter로는 바꾸지 않음 · 적용 · 실행 취소', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '바꾸기.xlsx', await mixed('바꿈', 'WKD'));
  await page.keyboard.press('Control+h');
  await expect(page.locator('#fr-find')).toBeFocused();
  await expect(page.locator('#fr-scope')).toContainText('지금 표에 보이는 6행이 대상입니다. 결재 중·충돌·파일에서 빠짐 2행은 바꾸지 않습니다.');
  await expect(page.locator('#fr-sum')).toContainText('찾을 값을 입력하면 바뀔 칸과 검사 결과를 미리 보여 줍니다');
  await page.locator('#fr-find').fill('없는글자없음');
  await expect(page.locator('#fr-sum')).toContainText('‘없는글자없음’ — 보이는 행에서 찾지 못했습니다');
  await page.locator('#fr-find').fill('WORD');
  await page.locator('#fr-rep').fill('term');
  await page.locator('#fr-col').selectOption('eng');
  await expect(page.locator('#fr-sum')).toContainText('범위: 영문명 칸 · 일부 일치 · 대소문자 무시');
  await expect(page.locator('#fr-go')).toHaveText('6칸 바꾸기', { timeout: 15_000 });
  await expect(page.locator('#fr-body mark.xhit').first()).toHaveText('word');
  await page.locator('#fr-case').check();
  await expect(page.locator('#fr-sum')).toContainText('대소문자 구분');
  await expect(page.locator('#fr-go')).toBeDisabled();
  await page.locator('#fr-case').uncheck();
  await expect(page.locator('#fr-go')).toHaveText('6칸 바꾸기', { timeout: 15_000 });
  let saved = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/fixes') && !(r.postData() ?? '').includes('"preview":true')) saved++;
  });
  await page.locator('#fr-find').press('Enter');
  await expect(page.locator('#fr-find')).toBeVisible();
  expect(saved, 'Enter로는 저장하지 않음').toBe(0);
  await page.locator('#fr-go').click();
  const t = toastWith(page, '찾아 바꾸기 — 6칸(6행) 바꿨습니다');
  await expect(t).toBeVisible();
  await expect(rowAt(page, 2).locator('.cell-fix')).toContainText('new term');
  await expect(page.locator('#recent-f')).toHaveAttribute('aria-pressed', 'true');
  await t.getByRole('button', { name: '실행 취소' }).click();
  await expect(toastWith(page, '되돌렸습니다 — 찾아 바꾸기 6칸')).toBeVisible();
});

test('[BH-excel-import-049][BH-excel-import-051] 오류 가이드 · 보정본 내려받기 — 필터와 관계없이 전체', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '내려받기.xlsx', await mixed('받기', 'WKE'));
  await chip(page, 'new').click();
  const [g] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-err').click()]);
  expect(g.suggestedFilename()).toBe('내려받기_오류가이드.xlsx');
  const guide = Object.values(await readXlsx(await bytes(g)))[0]!;
  expect(guide.slice(1).map((r) => r[0])).toEqual(expect.arrayContaining(['5', '6', '7']));
  await expect(toastWith(page, '화면 필터와 관계없이 전체 오류 3행 + 확인 필요')).toBeVisible();
  const [f] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-fix').click()]);
  const sheets = await readXlsx(await bytes(f));
  expect(Object.keys(sheets)).toContain('변경점');
  expect(Object.values(sheets)[0]!.length - 1, '파일의 모든 행').toBe(8);
});

test('[BH-excel-import-015][BH-excel-import-016][BH-excel-import-055][BH-excel-import-111][BH-excel-import-112][BH-excel-import-115][BH-excel-import-116][BH-excel-import-121][BH-excel-import-127][BH-excel-import-128][BH-excel-import-133][BH-approvals-075] 한 줄기 — 보정하고 나갔다가 업로드 이력에서 이어서 작업 → 신청 → 결재 → 반영', async ({ page, accountAuth, baseURL }) => {
  test.setTimeout(240_000);
  await login(page, accountAuth, 'tmodin');
  const id = await toReview(page, '단어', '한줄기.xlsx', await mixed('줄기', 'WKF'));
  await page.locator('#auto-all').click();
  await page.locator('#auto-go').click();
  await expect(toastWith(page, '자동 수정 2건 적용')).toBeVisible();
  const no = (await page.locator('#saved').innerText()).split(' ')[0]!;
  // 나갔다가 — 1단계 최근 업로드에도, 업로드 이력에도 임시 저장으로 남는다
  await page.goto('/excel-import');
  const recent = page.locator('#recent tr').filter({ hasText: no });
  await expect(recent).toContainText('임시 저장');
  await expect(recent.getByRole('link', { name: '이어서 작업' })).toBeVisible();
  await page.goto('/uploads');
  await page.locator('#ub tr').filter({ hasText: no }).click();
  await page.locator('#pn-up').getByRole('link', { name: '이어서 작업' }).click();
  await expect(page).toHaveURL(new RegExp(`/excel-import\\?resume=${id}`));
  await expect(step(page)).toContainText('결과 검토');
  await expect(page.locator('#resume-banner')).toContainText(`${no} · 한줄기.xlsx 이어서 작업`);
  await expect(rowAt(page, 5).locator('.cell-fix')).toContainText('WKFF');
  await expect(chip(page, 'err').locator('.n')).toHaveText('1');
  await rowAt(page, 7).locator('td[data-f="abbr"]').fill('WKFH');
  await rowAt(page, 7).locator('td[data-f="abbr"]').press('Enter');
  await expect(page.locator('#errbar')).toContainText('오류 없음');
  await expect(page.locator('#errbar')).toContainText('남은 확인: 보류 1');
  // 6단계
  await page.locator('#next').click();
  await expect(page.locator('#sum6')).toBeVisible();
  const sum = (h: string) => page.locator('#sum6 tr').filter({ hasText: h }).first();
  await expect(sum('신청 대상')).toContainText('5');
  await expect(sum('신청 대상')).toContainText(`4행 ${W.chg.name}`);
  await expect(sum('보류')).toContainText(`9행 ${W.wait.name}`);
  await expect(page.locator('#basket-cap')).toContainText('[바구니로 보내기]는 신청할 행을 내 바구니에 담습니다');
  await expect(page.locator('#selfnote')).toHaveCount(0);
  await expect(page.getByRole('list', { name: '결재선 미리보기' })).toContainText(/신청.*DA 승인.*최종 승인/s);
  await expect(page.locator('#next')).toHaveText('5건 신청');
  await expect(page.locator('#next')).toBeDisabled();
  await expect(page.locator('.needs-msg')).toHaveText('사유를 입력해야 합니다');
  await page.locator('#why6').fill('   ');
  await expect(page.locator('#why6')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#next')).toBeDisabled();
  await page.locator('#why6').fill('T-P3-109 한 줄기 신청');
  await page.locator('#next').click();
  await expect(page).toHaveURL(/\/approvals\?(.*&)?(doc|sel)=/, { timeout: 60_000 });
  const doc = new URL(page.url()).searchParams.get('doc') ?? new URL(page.url()).searchParams.get('sel')!; // 결재함은 doc을 sel로 옮긴다
  // 결재함 — 엑셀 일괄 문서 요약
  await page.goto(`/approvals?doc=${doc}`);
  await expect(page.locator('#batch-sum')).toContainText('4신규');
  await expect(page.locator('#batch-sum')).toContainText('1변경');
  await expect(page.locator('#batch-sum')).toContainText('1보류');
  await expect(page.locator('#batch-sum').getByRole('link', { name: no })).toHaveAttribute('href', `/uploads?sel=${id}`);
  // 신청된 묶음은 조회 전용
  await page.goto(`/excel-import?resume=${id}`);
  await expect(page.locator('#resume-banner')).toContainText('신청된 묶음은 조회 전용입니다(결재 문서 내용을 바꾸지 않음). 보완하려면 반려·회수 뒤에 다시 여세요.');
  await expect(page.locator('#next')).toHaveCount(0);
  await page.goto(`/excel-import?verify=${id}`);
  await expect(page.locator('#resume-banner')).toContainText(`${no}는 아직 반영 완료된 묶음이 아닙니다`);
  // 결재 → 반영
  await approveAll(baseURL!, doc);
  await page.goto('/uploads?f=반영됨');
  await expect(page.locator('#ub tr').filter({ hasText: no })).toContainText('반영됨');
  await page.goto(`/dictionary?q=${encodeURIComponent(`${M}줄기`)}`);
  for (const n of ['새', '전각', '반각', '겹침']) await expect(page.locator('main table').first()).toContainText(`${M}줄기${n}`);
});

test('[BH-excel-import-131][BH-uploads-032] 반영본 확인 — 현재 사전과 같으면 ‘n행 모두 동일 → 왕복 완료’, 업로드 이력 상세에 ‘왕복 완료 — 반영본 재업로드 n행 모두 동일 ({시각})’', async ({ page, accountAuth, baseURL }) => {
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(c, 'word', '왕복.xlsx', await smallXlsx(WORD_HEAD, [[`${M}왕복`, 'WKGA', 'round word', '왕복']]));
  await approveAll(baseURL!, await submitApi(c, b.id, '왕복'));
  await c.dispose();
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?verify=${b.id}`);
  await expect(page.locator('#resume-banner')).toContainText('1행 모두 동일 → 왕복 완료.');
  // 서버가 왕복 완료로 기록했다 — 업로드 이력에도 보인다
  await page.goto(`/uploads?sel=${b.id}`);
  await expect(page.getByText('왕복 완료 — 반영본 재업로드 1행 모두 동일')).toBeVisible();
  // 기록 시각은 서버 roundTripAt — 목업 b.at 꼴 ‘MM/DD HH:mm’(이 기기 시간대)
  const c2 = await apiLogin(baseURL!, 'tmodin');
  const at = (await getBatch(c2, b.id)).roundTripAt;
  await c2.dispose();
  expect(at, '서버가 왕복 완료 시각을 기록').toBeTruthy();
  const t = new Date(at!);
  const two = (n: number) => String(n).padStart(2, '0');
  await expect(page.getByText(`왕복 완료 — 반영본 재업로드 1행 모두 동일 (${two(t.getMonth() + 1)}/${two(t.getDate())} ${two(t.getHours())}:${two(t.getMinutes())})`)).toBeVisible();
});

test('[BH-excel-import-047][BH-excel-import-092][BH-excel-import-094][BH-excel-import-135] 조회만 — 검증 결과는 보지만 고치기 · 신청은 화면과 API 모두 막힌다', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tview');
  await page.goto('/excel-import?kind=단어');
  await expect(page.locator('#ro-banner')).toContainText('사전 신청 권한이 없어 검증 결과 보기까지만 할 수 있습니다');
  await expect(page.locator('#ro-banner')).toContainText('신청은 DA·모델러에게 요청하세요.');
  await expect(page.locator('#ro-banner').getByRole('link', { name: '업로드 이력' })).toHaveAttribute('href', '/uploads');
  await page.locator('#next').click();
  await putFile(page, '조회만.xlsx', await mixed('조회', 'WKH'));
  await page.locator('#next').click();
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 30_000 });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
  await expect(page.locator('#saved')).toHaveText('조회 전용');
  await expect(page.locator('#next')).toHaveCount(0);
  for (const s of ['#undo-btn', '#fr-open', '#auto-all']) {
    await expect(page.locator(s)).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator(s)).toHaveAttribute('title', /^조회 전용 — /);
  }
  await page.locator('#fr-open').click({ force: true });
  await expect(page.locator('#mo-fr')).toHaveCount(0);
  await expect(toastWith(page, '조회 전용 — ')).toBeVisible();
  await expect(page.locator('#grid-body td[contenteditable="true"]')).toHaveCount(0);
  await expect(page.locator('#pn-ro')).toContainText('고치기·선택은 할 수 없습니다.');
  // API도 403
  const id = new URL(page.url()).searchParams.get('resume')!;
  const c = await apiLogin(baseURL!, 'tview');
  const b = await getBatch(c, id);
  const h = { 'If-Match': String(b.rev) };
  const fix = await c.post(`/api/v1/dict-batches/${id}/fixes`, { headers: h, data: { source: 'cell', edits: [{ n: 4, values: { abbr: 'WKHF' } }] } });
  const sub = await c.post(`/api/v1/dict-batches/${id}/submit`, { headers: { ...h, 'idempotency-key': `t109-${id}` }, data: { token: 'x'.repeat(64), why: '조회만', ackWarn: true } });
  expect([fix.status(), sub.status()]).toEqual([403, 403]);
  expect((await getBatch(c, id)).rev, '바뀐 것 없음').toBe(b.rev);
  await c.dispose();
});

test('[BH-excel-import-129][BH-excel-import-130] 다른 사람 묶음 · 없는 묶음으로 열기', async ({ page, accountAuth, baseURL }) => {
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(c, 'word', '남의묶음.xlsx', await smallXlsx(WORD_HEAD, [[`${M}남의`, 'WKIA', 'other word', '남의 것']]));
  await c.dispose();
  // DA(excel.viewall) — 열람만
  await login(page, accountAuth, 'tda');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(page.locator('#resume-banner')).toContainText('열람만 할 수 있습니다');
  await expect(page.locator('#next')).toHaveCount(0);
  // 모델러 — 볼 수 없음 = 없는 ID와 같다
  await page.context().clearCookies();
  await login(page, accountAuth, 'tmod');
  await page.goto(`/excel-import?resume=${b.id}`);
  await expect(page.locator('#resume-banner')).toContainText('업로드를 찾을 수 없거나 열람 권한이 없습니다. 새 업로드는 1단계부터 시작하세요 — 이 화면은 아무것도 저장하지 않습니다.');
  await expect(page.locator('#resume-banner').getByRole('link')).toHaveText(['업로드 이력', '새 업로드']);
  await expect(step(page)).toContainText('방식·종류');
});

test('[BH-excel-import-005][BH-excel-import-009] 저장된 묶음은 방식 · 종류를 바꿀 수 없다', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '잠김.xlsx', await smallXlsx(WORD_HEAD, [[`${M}잠김`, 'WKJA', 'lock word', '잠김']]));
  const no = (await page.locator('#saved').innerText()).split(' ')[0]!;
  await page.locator('#steps [data-goto="1"]').click();
  await page.locator('.modecard[data-mode="new"]').click();
  await expect(toastWith(page, '이미 저장된 묶음은 방식을 바꿀 수 없습니다 — 새 업로드로 시작하세요')).toBeVisible();
  await expect(page.locator('.modecard[data-mode="round"]')).toHaveClass(/\bon\b/);
  await page.getByRole('button', { name: '표준용어' }).click();
  await expect(toastWith(page, `${no}는 단어 묶음이라 종류를 바꿀 수 없습니다 — 새 업로드로 시작하세요`)).toBeVisible();
  await expect(page.getByRole('button', { name: '표준단어' })).toHaveAttribute('aria-pressed', 'true');
});

test('[BH-excel-import-125] 다른 탭에서 먼저 저장된 묶음 — 이 탭은 저장하지 않고 알린다', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  const id = await toReview(page, '단어', '두탭.xlsx', await mixed('두탭', 'WKK'));
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await getBatch(c, id);
  const other = await c.post(`/api/v1/dict-batches/${id}/fixes`, { headers: { 'If-Match': String(b.rev) }, data: { source: 'cell', edits: [{ n: 4, values: { abbr: 'WKKF' } }] } });
  expect(other.status(), await other.text()).toBe(200);
  await rowAt(page, 7).locator('td[data-f="abbr"]').fill('WKKH');
  await rowAt(page, 7).locator('td[data-f="abbr"]').press('Enter');
  const t = toastWith(page, `${b.no}가 다른 탭에서 바뀌었습니다`);
  await expect(t).toContainText('이 탭의 내용은 저장하지 않았습니다. 새로고침하세요');
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(page.locator('#saved')).toHaveText('저장 안 함 · 다른 탭 변경');
  const rows = await getRows(c, id);
  expect(rows.find((r) => r.r === 7)?.values.abbr, '이 탭의 값은 저장되지 않음').toBe(W.same.abbr);
  await c.dispose();
});

test('[BH-excel-import-082][BH-excel-import-083] 용어 — 분해 후보 선택 · 선행 승인 필요', async ({ page, accountAuth, baseURL }) => {
  // ‘뷁톳숍뎅’은 같은 조각 수로 두 가지로 나뉜다: 뷁톳+숍뎅 / 뷁+톳숍뎅(1음절 의심)
  await requestDict(baseURL!, '분해 후보 단어', [['뷁톳', 'JXAQ'], ['숍뎅', 'KXBQ'], ['뷁', 'GXCQ'], ['톳숍뎅', 'HXDQ']].map(([name, abbr], i) => ({ key: `d${i}`, kind: 'word' as const, op: 'add' as const, name: name!, abbr: abbr! })));
  await login(page, accountAuth, 'tmodin');
  await toReview(
    page,
    '용어',
    '용어.xlsx',
    await smallXlsx(TERM_HEAD, [
      [`${W.pend.name}${W.same.name}`, '여부C1', '선행 승인 필요'],
      [`${W.same.name} ${W.chg.name}`, '여부C1', '이름에 공백'],
      [`${W.same.name}없는말쀍`, '여부C1', '미등록 단어'],
      ['뷁톳숍뎅', '여부C1', '분해 후보 둘'],
    ], '용어'),
  );
  await expect(rowAt(page, 2).locator('.st .badge')).toHaveText('선행 승인 필요');
  await rowAt(page, 2).click();
  await expect(page.locator('#pn-pre')).toContainText(`다른 신청(${seed.pendDoc.id})의 새 단어 ‘${W.pend.name}’가 아직 승인 전입니다. 이 행은 보류되고, 단어가 승인되면 업로드 이력에서 다시 검증해 이어서 신청합니다.`);
  await expect(page.locator('#pn-pre').getByRole('link', { name: '결재 보기' })).toHaveAttribute('href', `/approvals?doc=${seed.pendDoc.id}`);
  await expect(rowAt(page, 3).locator('.st .badge')).toHaveText('오류');
  await expect(rowAt(page, 4)).toContainText('T-UNKWORD');
  await expect(rowAt(page, 5).locator('.st .badge')).toHaveText('후보 선택');
  await rowAt(page, 5).click();
  const cands = page.locator('#pn-row .cand');
  await expect(cands).toHaveCount(2);
  await expect(page.locator('#pn-row input[name="pk"]:checked')).toHaveCount(0);
  await cands.filter({ hasText: '뷁+톳숍뎅' }).click();
  await expect(toastWith(page, '1음절 분해는 의심 — 확인 후 선택했습니다')).toBeVisible();
  await page.locator('#next').click();
  await expect(page.locator('#sum6 tr').filter({ hasText: '신청 대상' })).toContainText('5행 뷁톳숍뎅');
});

test('[BH-excel-import-089][BH-excel-import-090][BH-excel-import-118] 파일에서 빠진 항목 — 기본 무시, 사용 중지 신청은 사유 필수', async ({ page, accountAuth, baseURL }) => {
  const c = await apiLogin(baseURL!, 'tmodin');
  // 편집용 내려받기(기관 사전 전체) → 한 행을 지워 다시 올린다
  const ex = await c.post('/api/v1/dict-exports', { data: { kind: 'word', scope: 'org' } });
  expect(ex.status(), ex.ok() ? '' : await ex.text()).toBe(200);
  const bl = ex.headers()['x-baseline-id']!;
  const sheet = (await readXlsx(await ex.body()))['단어']!;
  const body = sheet.slice(1).filter((r) => r[0] !== W.miss.name).map((r) => r.slice(0, 4));
  expect(body.length, '기관 단어를 내려받음').toBeGreaterThan(2);
  const b = await readyBatch(c, 'word', '빠짐.xlsx', await smallXlsx(WORD_HEAD, body), { baselineId: bl });
  await c.dispose();
  expect(b.counts?.missing, JSON.stringify(b.counts)).toBe(1);
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?resume=${b.id}`);
  await page.locator('#more-f').selectOption('missing');
  const tr = page.locator('#grid-body tr[data-n]');
  await expect(tr).toHaveCount(1);
  await tr.click();
  const pn = page.locator('#pn-row');
  await expect(pn.getByRole('radio', { name: /무시/ })).toBeChecked();
  await expect(pn).toContainText('삭제(V0)는 W2 — 여기서는 하지 않습니다.');
  await pn.getByRole('radio', { name: /사용 중지 신청/ }).click();
  await expect(pn.getByLabel('사용 중지 사유 *')).toBeVisible();
  await page.locator('#next').click();
  await expect(page.locator('.needs-msg')).toHaveText('사용 중지 신청 행의 사유를 입력하세요(결과 검토 단계)');
  await expect(page.locator('#next')).toBeDisabled();
  await page.locator('#steps [data-goto="5"]').click();
  await page.locator('#more-f').selectOption('missing');
  await tr.click();
  const saved = page.waitForResponse((r) => r.url().endsWith('/fixes') && r.request().method() === 'POST');
  await pn.getByLabel('사용 중지 사유 *').fill('더 쓰지 않음');
  expect((await saved).status()).toBe(200);
  await gotoIdle(page, `/excel-import?resume=${b.id}`);
  await page.locator('#more-f').selectOption('missing');
  await tr.click();
  await expect(pn.getByLabel('사용 중지 사유 *')).toHaveValue('더 쓰지 않음');
});

test('[BH-excel-import-080] 버전 충돌 — 현재 값 유지(기본) / 파일 값으로 변경 신청', async ({ page, accountAuth, baseURL }) => {
  // 행 서명 키(DICT_ROW_SIG_KEY)가 있어야 파일의 항목 ID · 버전을 믿고 3방향 비교를 한다(F-991). 값이 없으면 playwright.config.ts가 시험 전용 키를 넣는다.
  const c = await apiLogin(baseURL!, 'tmodin');
  const ex = await c.post('/api/v1/dict-exports', { data: { kind: 'word', scope: 'org' } });
  const sheet = (await readXlsx(await ex.body()))['단어']!;
  const head = sheet[0]!;
  const row = [...sheet.find((r) => r[0] === W.stale.name)!];
  row[head.indexOf('설명')] = '파일에서 고친 설명';
  const before = seed.found.stale;
  await changeWord(baseURL!, before, '그사이 바뀐 설명');
  const b = await readyBatch(c, 'word', '충돌.xlsx', await smallXlsx(head, [row]));
  await c.dispose();
  expect(b.counts?.conflict, JSON.stringify(b.counts)).toBe(1);
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?resume=${b.id}`);
  await chip(page, 'conflict').click();
  const pn = page.locator('#pn-row');
  await expect(pn).toContainText('칸 단위 3방향 비교 · 설명');
  await expect(pn.locator('table.three')).toHaveText(/내려받은 값.*현재 사전.*그사이 바뀐 설명.*파일 값.*파일에서 고친 설명/s);
  await expect(pn.getByRole('radio', { name: /현재 값 유지/ })).toBeChecked();
  await page.locator('#next').click();
  await expect(page.locator('.needs-msg')).toHaveText('신청할 행이 없습니다');
  await page.locator('#steps [data-goto="5"]').click();
  await rowAt(page, 2).click();
  await pn.getByRole('radio', { name: /파일 값으로 변경 신청/ }).click();
  await expect(page.locator('#undo-btn')).toHaveText('되돌리기 (1)');
  await page.locator('#next').click();
  await expect(page.locator('#next')).toHaveText('1건 신청');
});

test('[BH-excel-import-117][BH-excel-import-136][BH-excel-import-137] 검증 뒤 사전이 바뀐 묶음 — 신청 막힘 → 다시 검증(고친 값 유지)', async ({ page, accountAuth, baseURL }) => {
  test.setTimeout(180_000);
  await login(page, accountAuth, 'tmodin');
  const id = await toReview(page, '단어', '재검증.xlsx', await mixed('재검', 'WKL'));
  await rowAt(page, 7).locator('td[data-f="abbr"]').fill('WKLH');
  await rowAt(page, 7).locator('td[data-f="abbr"]').press('Enter');
  await expect(toastWith(page, '7행 다시 검증 — 통과 · 신규')).toBeVisible();
  // 그사이 다른 신청이 반영돼 사전이 바뀐다
  const c = await apiLogin(baseURL!, 'tmod');
  const o = await readyBatch(c, 'word', '그사이.xlsx', await smallXlsx(WORD_HEAD, [[`${M}그사이`, 'WKMA', 'mean word', '그사이']]));
  await approveAll(baseURL!, await submitApi(c, o.id, '사전 바꾸기'));
  await c.dispose();
  await page.goto(`/excel-import?resume=${id}`);
  await expect(page.locator('#stale-banner')).toContainText('다시 검증하세요 — 이 묶음을 검증한 뒤 사전이 바뀌었습니다. 화면에서 고친 값은 그대로 두고 현재 기준으로 다시 검증합니다.');
  await page.locator('#next').click();
  await expect(page.locator('#sum6')).toBeVisible();
  await expect(page.locator('.needs-msg')).toHaveText('검증 뒤 기준이 바뀌었습니다 — [다시 검증] 후 신청하세요');
  await expect(page.locator('#next')).toBeDisabled();
  await page.locator('#revalidate').click();
  await expect(toastWith(page, '현재 기준으로 다시 검증했습니다 — 고친 값은 유지')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#stale-banner')).toHaveCount(0);
  await page.locator('#steps [data-goto="5"]').click();
  await expect(rowAt(page, 7).locator('.cell-fix')).toContainText('WKLH');
  await expect(rowAt(page, 7).locator('.st .badge')).toHaveText('신규');
});

test('[BH-excel-import-113][BH-excel-import-114][BH-excel-import-091][BH-excel-import-120] 경고 확인 · DA 겸임 자기 승인 안내 · 바구니로 보내기', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmulti');
  // 공통표준 · 기관 사전의 약어와 앞 4자가 같은 약어 = 비슷한 약어 경고(W-SIMABBR, 신청 가능)
  await toReview(page, '단어', '경고.xlsx', await smallXlsx(WORD_HEAD, [[`${M}경고`, `${W.same.abbr}X`, 'warn word', '비슷한 약어']]));
  await expect(rowAt(page, 2).getByLabel('경고')).toBeVisible();
  await rowAt(page, 2).click();
  await expect(page.locator('#pn-warn')).toContainText(`비슷한 약어 ${W.same.name} ${W.same.abbr}`);
  await page.locator('#next').click();
  await expect(page.locator('#selfnote')).toContainText('자기 승인');
  await expect(page.locator('#ack6-t')).toContainText(`경고 1건을 확인했습니다 — 2행 ${M}경고: 비슷한 약어`);
  await page.locator('#why6').fill('경고 확인 시험');
  await expect(page.locator('.needs-msg')).toHaveText('경고 행을 확인했다고 표시하세요');
  await expect(page.locator('#next')).toBeDisabled();
  await page.locator('#ack6').check();
  await expect(page.locator('#next')).toBeEnabled();
  await page.locator('#to-basket').click();
  const t = toastWith(page, '바구니에 1건 담음(중복 0건 제외)');
  await expect(t).toBeVisible();
  await t.getByRole('button', { name: '바구니 열기' }).click();
  await expect(page).toHaveURL(/\/dictionary\?.*basket=1/);
  await expect(page.locator('#q-body')).toContainText(`${M}경고`);
});

test('[BH-dictionary-016][BH-dictionary-017][BH-dictionary-014] 사전 [편집용 엑셀] — 기준본 기록 · 다시 올리면 모두 동일', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await gotoIdle(page, `/dictionary?q=${encodeURIComponent(M)}&kind=word`);
  await page.locator('#b-dl').click();
  await expect(page.locator('#dl-n')).toContainText(/기관 \d+건.*숨김 열\(항목 ID·버전·기준본\)/);
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-menu [data-dl="filter"]').click()]);
  await expect(toastWith(page, /기관 \d+건 · 기준본 BL-\d{8}-\d{4}.* 기록\(빠짐·충돌 판정 기준\)/)).toBeVisible();
  await expect(page.locator('#dl-menu')).toBeHidden();
  await expect(page.locator('#b-dl')).toBeFocused();
  const buf = await bytes(d);
  const sheet = (await readXlsx(buf))['단어']!;
  expect(sheet.slice(1).every((r) => r[0]!.includes(M)), '현재 검색 결과만').toBe(true);
  // 그대로 다시 올리면 바뀐 것이 없다
  await toReview(page, '단어', '왕복그대로.xlsx', buf);
  await expect(chip(page, '').locator('.n')).toHaveText(String(sheet.length - 1));
  for (const st of ['err', 'new', 'chg', 'conflict']) await expect(chip(page, st).locator('.n')).toHaveText('0');
  await page.goto('/dictionary');
  await page.locator('#b-dl').click();
  const [all] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-menu [data-dl="all"]').click()]);
  await expect(toastWith(page, /기준본 BL-.* 기록\(빠짐·충돌 판정 기준\)/).last()).toBeVisible();
  expect(all.suggestedFilename()).toMatch(/_기준\.xlsx$/);
});

test('[BH-excel-import-013][BH-excel-import-014][BH-excel-import-018][BH-excel-import-140] 1단계 링크 · 빈 양식 내려받기', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?kind=단어');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#dl-blank').click()]);
  const sheets = await readXlsx(await bytes(d));
  expect(Object.keys(sheets)).toEqual(expect.arrayContaining(['안내', '단어']));
  expect(sheets['단어']![0]).toEqual(expect.arrayContaining(['단어명', '영문약어명', '영문명', '설명']));
  await expect(page.getByRole('link', { name: '업로드 이력 전체' })).toHaveAttribute('href', '/uploads');
  await page.getByRole('link', { name: '편집용 엑셀 (사전에서)' }).click();
  await expect(page).toHaveURL(/\/dictionary/);
  await expect(page.locator('#dl-menu')).toBeVisible();
});

test('[BH-excel-import-057] 소문자 영문약어 — 자동 수정(대문자로) 제안이 나온다', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '소문자.xlsx', await smallXlsx(WORD_HEAD, [[`${M}소문자`, 'wkza', 'lower word', '소문자']]));
  await expect(page.locator('#auto-all')).toHaveText('자동 수정 제안 1건 미리보기');
  // 미리보기 — 그 행의 영문약어명이 파일 값 wkza → 바뀔 값 WKZA
  await page.locator('#auto-all').click();
  const rows = page.locator('#auto-body tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('td.num')).toHaveText('2');
  await expect(rows).toContainText('영문약어명');
  await expect(rows.locator('td.from')).toHaveText('wkza');
  await expect(rows.locator('td.to')).toHaveText('WKZA');
  await expect(rows.locator('td.chk')).toContainText('통과 · 신규');
});

// F-1534(P4 G6 2회차 — 284줄 시험이 올리기 한 번의 일시 오류로 ‘올리지 못했습니다’에 멈춤): 서버는 처리했지만 응답을 잃은 경우(5xx)를 만든다.
// 화면은 같은 Idempotency-Key로 다시 보내 3단계로 가고, 서버는 같은 키라 묶음을 하나만 만든다(결과를 지어내지 않고 실제 응답을 503으로 바꿀 뿐).
// 자동 수정 미리보기(BH-057 · 095)를 열지 않는 시험이라 행 태그를 달지 않는다(TP5003-02 · D-094 §6)
test('올리기 응답이 일시 오류(503)면 같은 키로 다시 보내 열 매핑으로 — 묶음은 하나', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  const keys: string[] = [];
  await page.route('**/api/v1/dict-batches', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push((await route.request().allHeaders())['idempotency-key'] ?? '');
    const real = await route.fetch();
    if (keys.length === 1) return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: '일시적인 오류입니다' }) });
    return route.fulfill({ response: real });
  });
  const id = await toReview(page, '단어', '일시오류.xlsx', await mixed('일시', 'WKE'));
  expect(keys).toHaveLength(2);
  expect(keys[0]).not.toBe('');
  expect(keys[1]).toBe(keys[0]);
  await expect(page.locator('#toasts')).not.toContainText('올리지 못했습니다');
  const c = await apiLogin(baseURL!, 'tmodin');
  const list = (await (await c.get('/api/v1/dict-batches?who=me&limit=100')).json()) as { items: Array<{ id: string; fileName: string }> };
  await c.dispose();
  expect(list.items.filter((b) => b.fileName === '일시오류.xlsx').map((b) => b.id)).toEqual([id]);
});

test('[F-987] town(사전 신청 권한 없음) — 조회 전용 배너 · 결과 검토 단계에 [다음](신청 준비) DOM 없음', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'town');
  await toReview(page, '단어', 'town조회.xlsx', await smallXlsx(WORD_HEAD, [[`${M}town`, 'WTWN', 'town word', '조회 전용']]));
  await expect(page.locator('#ro-banner')).toContainText('사전 신청 권한이 없어');
  await expect(page.locator('#hint')).toContainText('조회 전용');
  await expect(page.locator('#next'), '[신청 준비] 없음').toHaveCount(0);
});

test('[F-987] tmod(외부 모델러) — 5단계 결과 검토 분류 건수 · 행 상태가 tmodin과 같다', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmod');
  await toReview(page, '단어', 'tmod분류.xlsx', await mixed('외부', 'WKM'));
  await expect(step(page)).toContainText('결과 검토');
  await expect(page.locator('#ro-banner')).toHaveCount(0);
  for (const [st, n] of [['', 8], ['err', 3], ['conflict', 0], ['pick', 0], ['new', 1], ['chg', 1]] as const) await expect(chip(page, st).locator('.n')).toHaveText(String(n));
  const st = (r: number) => rowAt(page, r).locator('.st .badge');
  for (const [r, t] of [[2, '신규'], [3, '동일'], [4, '변경'], [5, '오류'], [6, '오류'], [7, '오류'], [8, '같은 내용 결재 중'], [9, '다른 내용 결재 중']] as const) await expect(st(r)).toHaveText(t);
  await expect(page.locator('#errbar')).toContainText('오류 3');
});

test('[F-987] tda(excel.viewall) — 1단계 최근 업로드는 who=all로 묻는다 · tmodin은 who=me', async ({ page, accountAuth }) => {
  const whoOf = (p: Page) => p.waitForRequest((r) => r.method() === 'GET' && new URL(r.url()).pathname === '/api/v1/dict-batches').then((r) => new URL(r.url()).searchParams.get('who'));
  await login(page, accountAuth, 'tda');
  const tda = whoOf(page);
  await page.goto('/excel-import?kind=단어');
  expect(await tda).toBe('all');
  await expect(page.locator('#recent')).toBeVisible();
  await login(page, accountAuth, 'tmodin');
  const me = whoOf(page);
  await page.goto('/excel-import?kind=단어');
  expect(await me).toBe('me');
});
