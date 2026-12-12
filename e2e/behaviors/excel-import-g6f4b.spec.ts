// 사전 엑셀 일괄 — P3 G6 수정 ④ 이어서(T-P3-G6F4b): 단위 테스트만 · 테스트 없음이던 행을 실제 화면으로 단언한다.
// 기대 = 목업 docs/ux/mockups/excel-import.html + docs/impl/trace/behaviors/excel-import.json 문장. 자료는 화면 · API로만(DB 직접 쓰기 없음).
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. 읽기 작업(worker)은 이 파일이 띄우고 끈다.
import type { ChildProcess } from 'node:child_process';
import { expect, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { W, M, approveAll, changeWord, getRows, putFile, readyBatch, rowAt, seedWords, step, submitApi, toReview, type Seed } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { testPassword } from '../fixtures/dict-data';
import { acct, apiLogin, search, toastWith } from '../fixtures/p3cov-data';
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
const fileDt = (page: Page, name: string) =>
  page.evaluateHandle((n) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array([1, 2, 3])], n, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    return d;
  }, name);

test('[BH-excel-import-011][BH-excel-import-020] 1단계 띠 · 2단계 상자 — 클릭 · Enter · Space · [파일 선택]이 파일 선택 창(XLSX · XLS · CSV)을 연다', async ({ page, accountAuth }) => {
  page.on('filechooser', () => undefined); // 가로채기를 먼저 켠다(waitForEvent 경쟁 — G6F4 007)
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?kind=단어');
  const opens = async (act: () => Promise<unknown>) => {
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), act()]);
    expect(await fc.element().getAttribute('accept')).toBe('.xlsx,.xls,.csv');
    expect(fc.isMultiple()).toBe(false);
  };
  // 011 — 1단계 끌어 놓기 띠
  const d1 = page.locator('#drop1');
  await opens(() => d1.click({ position: { x: 20, y: 20 } }));
  await d1.focus();
  await opens(() => page.keyboard.press('Enter'));
  await d1.focus();
  await opens(() => page.keyboard.press(' '));
  await opens(() => d1.locator('[data-pickfile]').click());
  // 020 — 2단계 상자
  await page.locator('#next').click();
  const d2 = page.locator('#drop2');
  await expect(d2).toBeVisible();
  await opens(() => d2.click({ position: { x: 20, y: 20 } }));
  await d2.focus();
  await opens(() => page.keyboard.press('Enter'));
  await d2.focus();
  await opens(() => page.keyboard.press(' '));
  await opens(() => d2.locator('[data-pickfile]').click());
  // 020 — 끌어 놓은 파일을 받는다(읽기 · 검사 시작 = 파일 카드)
  const dt = await page.evaluateHandle(async (b) => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(b)], '놓기.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    return d;
  }, [...(await smallXlsx(WORD_HEAD, [[`${M}놓기`, 'WGBA', 'drop word', '놓은 파일']]))]);
  await d2.dispatchEvent('dragenter', { dataTransfer: dt });
  await d2.dispatchEvent('drop', { dataTransfer: dt });
  await expect(page.locator('#filecard')).toContainText('놓기.xlsx');
});

test('[BH-excel-import-026] 파일을 페이지 위로 끌면(1 · 2단계) 상자 강조 · 상자 위는 실선, 3단계 뒤에는 놓기 거부', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await page.goto('/excel-import?kind=단어');
  await page.locator('#next').click();
  const d2 = page.locator('#drop2');
  const dt = await fileDt(page, '강조.xlsx');
  // 페이지 위로 — 상자 강조(점선 그대로)
  await page.locator('h1').dispatchEvent('dragenter', { dataTransfer: dt });
  await expect(page.locator('body')).toHaveClass(/\bdragging\b/);
  await expect(d2).toHaveCSS('border-top-style', 'dashed');
  // 상자 위 — 실선
  await d2.dispatchEvent('dragover', { dataTransfer: dt });
  await expect(d2).toHaveClass(/\bover\b/);
  await expect(d2).toHaveCSS('border-top-style', 'solid');
  await page.locator('h1').dispatchEvent('dragleave', { dataTransfer: dt });
  await d2.dispatchEvent('dragleave', { dataTransfer: dt });
  // 5단계 — 놓기 커서 ‘없음’ · 놓아도 받지 않고 안내
  await putFile(page, '단계밖.xlsx', await smallXlsx(WORD_HEAD, [[`${M}단계밖`, 'WGBB', 'late word', '단계 밖']]));
  await page.locator('#next').click();
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 60_000 });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
  const late = await fileDt(page, '늦음.xlsx');
  // 놓기 커서(dropEffect none)는 합성 DataTransfer에서 읽을 수 없다 — 대신 끌어도 강조가 없고 놓으면 받지 않고 안내하는지 본다
  await page.locator('h1').dispatchEvent('dragenter', { dataTransfer: late });
  await expect(page.locator('body')).not.toHaveClass(/\bdragging\b/);
  await page.locator('h1').dispatchEvent('drop', { dataTransfer: late });
  await expect(toastWith(page, '파일은 1 · 2단계에서 올립니다 — [파일 바꾸기]로 돌아가세요')).toBeVisible();
  await expect(step(page)).toContainText('결과 검토');
});

test('[BH-excel-import-071] 칸 고치기 — 영문약어명이 검수 기준(차단)에 어긋나면 저장하지 않고 검수 기준 문구', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  // 오류 칸만 고칠 수 있다(목업 · 제품 — contenteditable) — 약어 중복(W-DUPABBR) 행을 만들어 그 칸을 검수 기준에 어긋나게 고친다
  const id = await toReview(page, '단어', '기준.xlsx', await smallXlsx(WORD_HEAD, [[`${M}기준`, W.same.abbr, 'rule word', '기준 위반 시험']]));
  const cell = rowAt(page, 2).locator('td[data-f="abbr"]');
  await cell.fill('WG#1');
  await cell.press('Enter');
  const msg = page.locator('#cellmsg');
  await expect(msg).toContainText('2행 영문약어명 ‘WG#1’ — ');
  // 검수 기준(P-CHARS) 문구와 판 — 목업 cellmsg ‘{행}행 {칸} ‘{값}’ — {규칙 문구}(검수 기준 vN)’
  await expect(msg).toContainText('단어 영문약어명에 허용되지 않은 문자 # — 허용: 영문 대문자 · 숫자(검수 기준 v');
  await expect(msg).toContainText('저장하지 않았습니다');
  await expect(cell).toHaveAttribute('aria-invalid', 'true');
  // 서버에 저장되지 않음
  const c = await apiLogin(baseURL!, 'tmodin');
  const rows = await getRows(c, id);
  await c.dispose();
  expect(rows.find((r) => r.r === 2)?.values.abbr).toBe(W.same.abbr);
});

test('[BH-excel-import-096] 자동 수정 미리보기 — 대상 규칙이 2개 이상이면 규칙 칩, 누르면 그 규칙 대상만 · 칩 초점 유지', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  const wide = (v: string) => [...v].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('');
  await toReview(page, '단어', '두규칙.xlsx', await smallXlsx(WORD_HEAD, [
    [`${M}전각`, wide('WGDA'), 'wide word', '약어 전각'],
    [`${M} 공백 `, 'WGDB', 'space word', '단어명 공백(T-SPACE)'],
  ]));
  await expect(page.locator('#auto-all')).toHaveText('자동 수정 제안 2건 미리보기');
  await page.locator('#auto-all').click();
  await expect(page.locator('#auto-body tr')).toHaveCount(2);
  const chips = page.locator('#auto-rules [data-ar]');
  const rules = (await chips.evaluateAll((xs) => xs.map((x) => x.getAttribute('data-ar') ?? ''))).filter(Boolean);
  test.info().annotations.push({ type: '관찰', description: `자동 수정 규칙 칩 = ${rules.join(' · ')}` });
  expect(rules.length, '대상 규칙 2개 이상 — 칩이 보인다').toBeGreaterThanOrEqual(2);
  await expect(page.locator('#auto-rules [data-ar=""]')).toHaveText('전체 2');
  const one = page.locator(`#auto-rules [data-ar="${rules[0]}"]`);
  await one.click();
  await expect(one).toHaveAttribute('aria-pressed', 'true');
  await expect(one).toBeFocused();
  await expect(page.locator('#auto-body tr')).toHaveCount(1);
  await page.locator('#auto-rules [data-ar=""]').click();
  await expect(page.locator('#auto-body tr')).toHaveCount(2);
});

test('[BH-excel-import-085] 행 상세 · 검수 기준 오류(P-CHARS)의 ‘기준 보기 · vN’ — 검수 기준 화면에서 그 규칙(단어 · 영문약어명)을 연 채 보여 준다', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  const wide = (v: string) => [...v].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('');
  await toReview(page, '단어', '기준보기.xlsx', await smallXlsx(WORD_HEAD, [[`${M}기준보기`, wide('WGIA'), 'ref word', '전각 약어']]));
  await rowAt(page, 2).click();
  const pn = page.locator('#pn-row');
  await expect(pn.locator('#pn-err')).toContainText('P-CHARS');
  const link = pn.getByRole('link', { name: /^기준 보기 · v\d+$/ });
  await expect(link).toHaveAttribute('href', '/rules?k=word&f=abbr');
  await link.click();
  await expect(page).toHaveURL((u) => u.pathname === '/rules' && u.searchParams.get('k') === 'word' && u.searchParams.get('f') === 'abbr');
  const row = page.locator('#row-word-abbr');
  await expect(row).toBeVisible();
  await expect(row).toHaveClass(/\bhl\b/);
  await expect(row).toBeInViewport();
});

test('[BH-excel-import-096] 대상 규칙이 1개면 규칙 칩이 없다', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '한규칙.xlsx', await smallXlsx(WORD_HEAD, [[`${M}소문자하나`, 'wgdc', 'lower word', '약어 소문자']]));
  await page.locator('#auto-all').click();
  await expect(page.locator('#auto-body tr')).toHaveCount(1);
  await expect(page.locator('#auto-rules [data-ar]')).toHaveCount(0);
});

test('[BH-excel-import-108] 찾아 바꾸기 — 바뀔 칸이 200칸을 넘으면 앞 200칸만 보여 주고 나머지 n칸 안내', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmodin');
  const rows = Array.from({ length: 205 }, (_, i) => {
    const s = String(i).padStart(3, '0');
    const ab = `WH${String.fromCharCode(65 + Math.floor(i / 26) % 26)}${String.fromCharCode(65 + (i % 26))}`;
    return [`${M}많음${s}`, ab, `many word ${s}`, `많은 행 ${s}`];
  });
  await toReview(page, '단어', '많음.xlsx', await smallXlsx(WORD_HEAD, rows));
  await page.keyboard.press('Control+h');
  await page.locator('#fr-find').fill('many');
  await page.locator('#fr-rep').fill('lots');
  await page.locator('#fr-col').selectOption('eng');
  await expect(page.locator('#fr-go')).toHaveText('205칸 바꾸기', { timeout: 30_000 });
  await expect(page.getByText('앞 200칸만 보여 줍니다 — 나머지 5칸도 같은 규칙으로 바뀝니다. 칸이나 필터로 범위를 좁혀 확인하세요')).toBeVisible();
  await expect(page.locator('#fr-body mark.xhit')).toHaveCount(200);
});

test('[BH-excel-import-126] 다른 탭에서 사용자가 바뀐 뒤 바구니로 보내기 — 처리하지 않고 토스트 + [새로고침], 저장 표시 ‘저장 안 함 · 사용자 바뀜’', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '사용자.xlsx', await smallXlsx(WORD_HEAD, [[`${M}사용자`, 'WGEA', 'user word', '사용자 바뀜']]));
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill('사용자 바뀜 시험');
  // 같은 브라우저(같은 세션 쿠키)에서 다른 계정으로 로그인 — 다른 탭에서 사용자가 바뀐 것과 같다
  const r = await page.request.post('/api/v1/auth/login', { headers: { origin: baseURL! }, data: { id: 'tmod', password: testPassword() } });
  expect(r.status(), await r.text()).toBe(200);
  let posted = 0;
  page.on('request', (q) => {
    if (q.method() === 'POST' && /\/dict-batches\/[^/]+\/(submit|basket)/.test(q.url())) posted++;
  });
  await page.locator('#to-basket').click();
  const t = toastWith(page, '다른 탭에서 사용자가 바뀌었습니다(지금 ');
  await expect(t).toContainText(`(지금 ${acct('tmod').name}) — 새로고침한 뒤 다시 처리하세요`);
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(page.locator('#saved')).toHaveText('저장 안 함 · 사용자 바뀜');
  expect(posted, '보내지 않음').toBe(0);
});

test('[BH-excel-import-132] 반영본 확인 ?verify= — 반영 뒤 사전이 다시 바뀌었으면 경고 배너 · 행 사유', async ({ page, accountAuth, baseURL }) => {
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await readyBatch(c, 'word', '반영뒤바뀜.xlsx', await smallXlsx(WORD_HEAD, [[`${M}반영뒤`, 'WGFA', 'after word', '반영 당시 설명']]));
  await approveAll(baseURL!, await submitApi(c, b.id, '반영 뒤 바뀜'));
  await c.dispose();
  const f = (await search(baseURL!, `${M}반영뒤`)).find((x) => x.kind === 'word' && x.name === `${M}반영뒤`);
  expect(f, '반영된 단어').toBeTruthy();
  await changeWord(baseURL!, f!, '반영 뒤 고친 설명');
  await login(page, accountAuth, 'tmodin');
  await page.goto(`/excel-import?verify=${b.id}`);
  await expect(page.locator('#resume-banner')).toContainText('1행이 현재 사전과 다릅니다 — 반영 뒤 사전이 다시 바뀌었습니다. 왕복 완료로 기록하지 않습니다. 최신 편집용 엑셀을 다시 내려받으세요.');
  await expect(page.locator('#resume-banner')).toContainText(`2행 ${M}반영뒤 — 반영본과 다름 — 설명: 반영본 반영 당시 설명 · 현재 반영 뒤 고친 설명`);
});

test('[BH-excel-import-122] 검증 뒤 사전이 바뀐 다음 [신청] — 신청하지 않고 토스트 + [새로고침] · 버튼 막힘', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmodin');
  await toReview(page, '단어', '사전바뀜.xlsx', await smallXlsx(WORD_HEAD, [[`${M}사전바뀜`, 'WGGA', 'stale word', '사전 바뀜 시험']]));
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill('사전 바뀜 시험');
  await expect(page.locator('#next')).toBeEnabled();
  await changeWord(baseURL!, seed.found.same, '검증 뒤 바뀐 설명');
  let posted = 0;
  page.on('request', (q) => {
    if (q.method() === 'POST' && /\/dict-batches\/[^/]+\/submit/.test(q.url())) posted++;
  });
  await page.locator('#next').click();
  const t = toastWith(page, '검증한 뒤');
  // 사전만 바뀐 경우 — 목업 문구 ‘검수 기준이 vX → vY로(또는 사전이) 바뀌었습니다’의 사전 갈래
  await expect(t).toContainText('검증한 뒤 사전이 바뀌었습니다 — 새로고침해서 [다시 검증]한 뒤 신청하세요');
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(page.locator('#next')).toBeDisabled();
  expect(posted).toBeLessThanOrEqual(1);
});

