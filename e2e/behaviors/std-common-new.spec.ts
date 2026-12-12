// 공통표준 새 판(SC-18) E2E — T-P3-604. 실제 API · 실제 worker(읽기 · 비교 · 반영) · 실제 DB. 새 판 올리기 → 비교 → 고르기 → 신청 → 결재 → 반영 → 이전 판 보기.
// 기대 = 목업 docs/ux/mockups/std-common.html + docs/impl/trace/behaviors/std-common.json 문장.
// - 자료는 화면 · API로만(DB 직접 쓰기 없음): 기관 단어 · 용어는 결재로 만들고, 원본 엑셀은 시드(2025.11 판)에 줄을 더해 만든다(e2e/fixtures/common-book.ts).
// - 앞 시험이 만든 상태를 뒤 시험이 잇는다(serial). 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. worker는 이 파일이 띄우고 끝에 끈다.
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, type Browser, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { bookXlsx, seedRows, termRow, wordRow } from '../fixtures/common-book';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, gotoIdle, ok, pageAs, requestDict, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const R9 = '9차(2026-05)';
const DOM = '명V100';
/** 기관 항목 — 새 판과 부딪치는 것 */
const ORG = { word: { name: '이이산출', abbr: 'ZQOUT' }, term: { name: '가격확인명', abbr: 'PRC_IDNTY_NM' } };
const FILE9 = '공공데이터 공통표준(2026.05월).xlsx';

let worker: ChildProcess | null = null;
let book9: Buffer;
let book10: Buffer;
let docId = '';
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 기관 항목 · 원본 엑셀', async ({ baseURL }) => {
  test.setTimeout(300_000);
  worker = await startImportWorker();
  await requestDict(baseURL!, 'T-P3-604 기관 단어', [{ key: 'w', kind: 'word', op: 'add', ...ORG.word }]);
  await requestDict(baseURL!, 'T-P3-604 기관 용어', [{ key: 't', kind: 'term', op: 'add', ...ORG.term, dom: DOM, parts: ['가격', '확인', '명'] }]);
  const r = seedRows();
  // 바뀜: 첫 단어의 설명 · 폐기: 1회섭취참고량명(용어) · 빠짐: 코드가 없는 마지막 산 용어
  r.word[0]![4] = '이이고친설명';
  const gone = r.term.findIndex((x) => x[1] === '1회섭취참고량명');
  r.term[gone]![0] = '5차(2022-07)(폐기)';
  const miss = r.term.findLastIndex((x) => x[6] === '-' && !String(x[0]).includes('폐기'));
  missing = String(r.term[miss]![1]);
  r.term.splice(miss, 1);
  // 신규: 이이탄소(문제없음) · 이이산출(① 같은 이름 · 다른 약어) · 이이납품(② 같은 약어) · 이이탄소명 · 확인가격명(③ 같은 단어 조합)
  r.word.push(wordRow(R9, '이이탄소', 'ZQCBN'), wordRow(R9, ORG.word.name, 'ZQOX'), wordRow(R9, '이이납품', ORG.word.abbr));
  r.term.push(termRow(R9, '이이탄소명', 'ZQCBN_NM', DOM), termRow(R9, '확인가격명', 'IDNTY_PRC_NM', DOM));
  book9 = await bookXlsx(r);
  r.word.push(wordRow('10차(2026-11)', '이이감축', 'ZQRDC'));
  book10 = await bookXlsx(r);
});
let missing = '';
test.beforeEach(() => test.setTimeout(180_000));

type Auth = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Auth, id: string, url = '/std-common?tab=new') {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const up = (page: Page, name: string, buffer: Buffer) => page.locator('#nv-file').setInputFiles({ name, mimeType: XLSX, buffer });
const compared = (page: Page) => expect(page.locator('#st2-sub')).toContainText('차이', { timeout: 120_000 });
const rowOf = (page: Page, name: string) => page.locator('.diff-tbl tbody tr[data-key]').filter({ has: page.locator('td:nth-child(4) > b', { hasText: new RegExp(`^${name}$`) }) });
const chip = (page: Page, group: '#f-g' | '#f-k', name: string | RegExp) => page.locator(group).getByRole('button', { name });
const picked = async (page: Page) => Number((await page.locator('#nv-picked b').innerText()).replace(/,/g, ''));
const submitBtn = (page: Page) => page.getByRole('button', { name: '신청하기', exact: true });

test('[SC-18][BH-std-common-030] tmod — 원본을 올려 비교는 보지만 고르기 · 사유는 흐리고 [신청하기]가 없다', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod');
  // 판 카드 — 수치가 붙지 않고 설명은 다음 줄(목업 .ed-card)
  await expect(page.locator('#ed-card')).toHaveCSS('display', 'flex');
  await expect(page.locator('#ed-card .ed-sub')).toHaveCSS('flex-basis', '100%');
  await expect(page.locator('#nv-block .banner.violet')).toContainText(`공통표준 새 판 신청은 DA · Admin만 작성합니다(지금 ${acct('tmod').name}) — 내용은 읽기만 할 수 있습니다 원본 비교는 볼 수 있지만 항목 고르기와 신청은 할 수 없습니다.`);
  await up(page, FILE9, book9);
  await compared(page);
  await expect(rowOf(page, '이이탄소')).toBeVisible();
  for (const c of await page.locator('.diff-tbl input[type=checkbox]').all()) await expect(c).toBeDisabled();
  await expect(page.locator('#nv-reason')).toBeDisabled();
  await expect(submitBtn(page)).toHaveCount(0);
});

test('[SC-18][BH-std-common-031][BH-std-common-035] tda — 올리기 전: 1단계가 현재, 2 · 3은 흐리고 안내', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tda');
  await expect(page.locator('#nv-steps .step.cur')).toContainText('원본 올리기');
  await expect(page.locator('#st2')).toHaveClass(/\bdim\b/);
  await expect(page.locator('#st3')).toHaveClass(/\bdim\b/);
  await expect(page.locator('#st2-body')).toContainText('원본을 올리면 지금 판과 다른 항목이 여기에 나옵니다.');
  await expect(page.locator('#st3-body')).toContainText('비교 결과에서 반영할 항목을 고르면 신청을 올릴 수 있습니다.');
  // tmod가 남겨 둔 신청 전 묶음은 올린 사람에게만 보인다
  await expect(page.locator('#fname')).toHaveCount(0);
  // 지금 판과 같은 판
  await up(page, '공통표준(2025.11월).xlsx', Buffer.from('x'));
  await expect(page.locator('#nv-block')).toContainText('공통표준 2025.11는 이미 현재 판입니다');
  await up(page, '메모.txt', Buffer.from('x'));
  await expect(toastWith(page, '엑셀(.xlsx) 파일만 올릴 수 있습니다')).toBeVisible();
});

test('[SC-18][BH-std-common-017][BH-std-common-018][BH-std-common-024][BH-std-common-025][BH-std-common-026][BH-std-common-032][BH-std-common-036][BH-std-common-038][BH-std-common-040][BH-std-common-051][BH-std-common-054] tda — 보완을 담고 원본을 올리면 비교 · 충돌 검토가 나온다', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tda', '/std-common?sel=C-S001');
  await page.getByRole('button', { name: /코드값 보완 담기/ }).click();
  const dlg = page.getByRole('dialog', { name: '코드값 보완 — 가족관계' });
  const area = dlg.getByRole('textbox');
  await expect(dlg).toContainText('공통 항목은 일반 바구니(기관 신청)로 바꿀 수 없습니다.');
  await expect(area).toBeFocused();
  // Esc는 담지 않고 닫는다
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(page.locator('#rows tr.sel')).not.toContainText('보완 담음');
  await page.getByRole('button', { name: /코드값 보완 담기/ }).click();
  const before = await area.inputValue();
  await area.fill('꼴이 아닌 줄');
  await expect(dlg).toContainText('‘값 : 이름’ 꼴이 아닙니다');
  await expect(dlg.getByRole('button', { name: '새 판 반영에 담기' })).toHaveAttribute('aria-disabled', 'true');
  await area.fill(before);
  await expect(dlg).toContainText('지금 코드값과 같습니다');
  await area.fill(`${await area.inputValue()}\n777 : 이이관계`);
  await expect(dlg.getByText('검사 통과 — 새 판 반영에 담을 수 있습니다')).toBeVisible();
  await dlg.getByRole('button', { name: '새 판 반영에 담기' }).click();
  await expect(toastWith(page, /‘가족관계’ 코드값 \d+개를 새 판 반영에 담았습니다 — 일반 바구니가 아니라 공통표준 신청으로 올라갑니다/)).toBeVisible();
  await expect(page.locator('#rows tr.sel')).toContainText('보완 담음');
  await page.getByRole('complementary', { name: '행정표준코드 상세' }).getByRole('button', { name: '새 판 반영 보기' }).click();
  await expect(page.locator('#supp-band')).toContainText('행정표준코드 원본 보완 1건(가족관계)이 담겨 있습니다 — 원본을 올리면 비교 결과에 함께 나오고 같은 신청으로 올라갑니다.');

  await up(page, FILE9, book9);
  await compared(page);
  await expect(toastWith(page, `${FILE9} — 머리글 검사 통과 · 판 비교를 만들었습니다`)).toBeVisible();
  await expect(page.locator('#fname')).toHaveText(FILE9);
  await expect(page.locator('#hchk li')).toHaveCount(4);
  await expect(page.locator('#hchk')).toContainText('판 표기 2026.05 — 지금 판 2025.11보다 새 판');
  await expect(page.getByRole('button', { name: '다시 고르기' })).toBeVisible();
  await expect(page.locator('#st2-sub')).toContainText('8차(2025.11) → 9차(2026.05) · 차이');
  await expect(page.locator('#st2-sum')).toContainText('신규 단어 3 · 신규 용어 2 · 신규 도메인 0');
  // 보완이 비교에 들어갔다
  await expect(rowOf(page, '가족관계')).toContainText('원본 보완');
  await expect(rowOf(page, '가족관계')).toContainText('+777 이이관계');
  await expect(rowOf(page, '가족관계').getByRole('checkbox')).toBeChecked();

  // 처음 고른 상태 — 문제없는 신규는 고름 · 빠진 항목은 안 고름(이유)
  await expect(rowOf(page, '이이탄소')).toContainText('신규');
  await expect(rowOf(page, '이이탄소').getByRole('checkbox')).toBeChecked();
  await expect(rowOf(page, '이이탄소명')).toContainText(`ZQCBN_NM · ${DOM}`);
  await expect(rowOf(page, missing)).toContainText('원본에 없는 항목입니다');
  await expect(rowOf(page, missing).getByRole('checkbox')).not.toBeChecked();

  // 충돌 ① ② = 막음, ③ = 경고
  const block = page.locator('#st2-body .banner.warning').filter({ hasText: 'DA 처리 목록' });
  await expect(block).toContainText('기관 항목과 충돌 2건 — DA 처리 목록');
  await expect(block.locator('li').filter({ hasText: '이이산출' }).first()).toContainText('기관 ZQOUT');
  await expect(block.locator('li').filter({ hasText: '이이산출' }).first()).toContainText('↔ 공통 새 판 ZQOX');
  await expect(block.getByRole('link', { name: '사전에서 열기' }).first()).toHaveAttribute('href', /\/dictionary\?q=/);
  for (const [n, mark] of [['이이산출', '①'], ['이이납품', '②']] as const) {
    const tr = rowOf(page, n);
    await expect(tr).toHaveClass(/\bcf\b/);
    await expect(tr).toContainText(`기관 충돌 ${mark}`);
    await expect(tr.getByRole('checkbox')).toBeDisabled();
    await expect(tr.getByRole('checkbox')).not.toBeChecked();
    await expect(tr.getByRole('checkbox')).toHaveAttribute('title', '기관 항목과 충돌 — DA가 먼저 정리한 뒤 고를 수 있습니다');
  }
  await expect(page.locator('#st2-body .banner.info')).toContainText('충돌 검토 경고');
  await expect(page.locator('#st2-body .banner.info')).toContainText('확인가격명');
  await expect(rowOf(page, '확인가격명')).toContainText('확인 ③');
  await expect(rowOf(page, '확인가격명').getByRole('checkbox')).toBeEnabled();
});

test('[SC-18][BH-std-common-033][BH-std-common-039][BH-std-common-041][BH-std-common-055] tda — 남겨 둔 비교를 이어서: 거르기 · 고르기 · 낡은 화면의 409 · 보고서', async ({ page, accountAuth, browser, baseURL }) => {
  await open(page, accountAuth, 'tda');
  await compared(page);
  await chip(page, '#f-g', /^폐기/).click();
  await expect(rowOf(page, missing)).toBeVisible();
  await expect(rowOf(page, '이이탄소')).toHaveCount(0);
  await chip(page, '#f-g', /^신규/).click();
  await chip(page, '#f-k', '도메인').click();
  await expect(page.getByText('필터에 맞는 차이가 없습니다')).toBeVisible();
  await page.locator('.diff-tbl').getByRole('button', { name: '모두 지우기' }).click();
  await expect(rowOf(page, '이이탄소')).toBeVisible();

  const n = await picked(page);
  await rowOf(page, '확인가격명').getByRole('checkbox').uncheck();
  await expect(page.locator('#nv-picked b')).toHaveText(String(n - 1));
  expect(await page.locator('#ck-all').evaluate((e) => (e as HTMLInputElement).indeterminate)).toBe(true);
  await page.reload();
  await compared(page);
  await expect(rowOf(page, '확인가격명').getByRole('checkbox')).not.toBeChecked();

  // 다른 창에서 먼저 바꾸면 이 창의 고르기는 409 — 다시 읽고 알린다
  const other = await pageAs(browser, baseURL!, 'tda');
  await gotoIdle(other, '/std-common?tab=new');
  await compared(other);
  await rowOf(other, '확인가격명').getByRole('checkbox').check();
  await expect(other.locator('#nv-picked b')).toHaveText(String(n));
  await other.context().close();
  await rowOf(page, '이이탄소명').getByRole('checkbox').uncheck();
  await expect(toastWith(page, '최신 내용을 다시 불러왔습니다')).toBeVisible();
  await expect(rowOf(page, '이이탄소명').getByRole('checkbox')).toBeChecked();
  await expect(rowOf(page, '확인가격명').getByRole('checkbox')).toBeChecked();
  await expect(page.locator('#nv-picked b')).toHaveText(String(n));

  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '충돌 검토 보고서(CSV)' }).click()]);
  expect(dl.suggestedFilename()).toBe('충돌검토_공통표준_9차_2026.05.csv');
  const csv = readFileSync(await dl.path(), 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);
  expect(csv.slice(1).split('\r\n')[0]).toBe('"번호","수준","구분","종류","이름","항목 ID","내용"');
  expect(csv).toContain('"①","막음","신규","단어","이이산출"');
  expect(csv).toContain('"③","경고","신규","용어","확인가격명"');
  await expect(toastWith(page, /충돌 검토 보고서를 내려받았습니다 — \d+건/)).toBeVisible();

  // [다시 고르기] — 원본을 다시 읽으면 고른 항목이 처음 상태로 돌아간다
  await rowOf(page, '이이탄소명').getByRole('checkbox').uncheck();
  await expect(page.locator('#nv-picked b')).toHaveText(String(n - 1));
  await expect(page.getByRole('button', { name: '다시 고르기' })).toBeVisible();
  await up(page, FILE9, book9);
  await expect(toastWith(page, '원본을 다시 읽었습니다 — 고른 항목을 처음 상태로 되돌렸습니다')).toBeVisible({ timeout: 120_000 });
  await expect(rowOf(page, '이이탄소명').getByRole('checkbox')).toBeChecked();
});

test('[SC-18][BH-std-common-043][BH-std-common-044][BH-std-common-045][BH-std-common-046][BH-std-common-047][BH-std-common-052] tda — 차수 · 사유 · 서버 검사 · 신청', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tda');
  await compared(page);
  const round = page.getByLabel('제정 차수 *');
  await expect(round).toHaveValue('9');
  await expect(page.locator('#st3-body')).toContainText('반영되면 ‘9차(2026.05)’로 표기하고 지금 판은 적재 이력에 읽기 전용으로 보관합니다');
  await expect(page.locator('#st3-body')).toContainText('공통표준 신청도 일반 사전 신청과 같은 결재선을 탑니다. 최종 승인되면 공통 항목이 반영되고 현재 판이 2026.05로 바뀝니다.');
  await round.fill('8');
  await expect(page.locator('#nv-round-h')).toHaveText('제정 차수는 지금 차수(8차)보다 커야 합니다');
  await round.fill('9');
  await expect(submitBtn(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(submitBtn(page)).toHaveAttribute('title', '신청 사유를 입력해야 올릴 수 있습니다');
  // aria-disabled 단추도 누르면 이유를 알린다(Playwright는 흐린 단추를 기다리므로 force)
  await submitBtn(page).click({ force: true });
  await expect(toastWith(page, '신청 사유를 입력하세요')).toBeVisible();
  await expect(page.locator('#nv-reason')).toBeFocused();
  await page.locator('#nv-reason').fill('행정안전부 공공데이터 공통표준 2026.05 개정 반영');

  // 구성 단어를 빼고 용어만 고르면 서버 검사에서 막힌다
  const n = await picked(page);
  await rowOf(page, '이이탄소').getByRole('checkbox').uncheck();
  await expect(page.locator('#nv-picked b')).toHaveText(String(n - 1));
  await submitBtn(page).click();
  await expect(page.locator('#st3-body .banner.danger')).toContainText(/검사에서 막힌 항목 \d+건/);
  await expect(page.locator('#st3-body .banner.danger')).toContainText('이이탄소명');
  await expect(submitBtn(page)).toHaveAttribute('title', /검사에서 막힌 항목 \d+건이 있습니다/);
  await rowOf(page, '이이탄소').getByRole('checkbox').check();
  await expect(page.locator('#st3-body .banner.danger')).toHaveCount(0);

  await expect(page.locator('#nv-picked b')).toHaveText(String(n));
  await expect(page.locator('#st3-body')).toContainText(`담기는 항목 ${n}건`);
  await submitBtn(page).click();
  await page.waitForURL(/\/approvals\?/, { timeout: 120_000 });
  docId = /REQ-\d{4}-\d{4,}/.exec(page.url())![0];
  const pn = page.locator('#pn-doc');
  await expect(pn.getByRole('heading', { level: 2 })).toHaveText(`공통표준 9차(2026.05) 반영 — ${n}건`);
  await expect(pn.locator('#common-doc')).toContainText('공통표준 9차(2026.05)');
  await expect(pn).toContainText('행정안전부 공공데이터 공통표준 2026.05 개정 반영');
});

test('[SC-18][BH-std-common-016][BH-std-common-029] 신청이 진행 중이면 — tda는 신청번호 · [신청 보기]로 막히고, 볼 수 없는 tadm은 번호 없이 알리고 올리기를 막는다', async ({ page, accountAuth, browser, baseURL }) => {
  await open(page, accountAuth, 'tda');
  const msg = `공통표준 신청 ${docId}(DA 승인 차례)가 진행 중입니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.`;
  await expect(page.locator('#nv-block')).toContainText(msg);
  await expect(page.locator('#nv-block').getByRole('link', { name: '신청 보기' })).toHaveAttribute('href', `/approvals?doc=${docId}`);
  await expect(page.getByRole('button', { name: '원본 파일 고르기' })).toHaveAttribute('aria-disabled', 'true');
  // 이 신청에 없는 코드도 같은 신청으로 막힌다(F-1208)
  await gotoIdle(page, '/std-common?sel=C-S002');
  await expect(page.getByRole('button', { name: /코드값 보완 담기/ })).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('button', { name: /코드값 보완 담기/ })).toHaveAttribute('title', `공통표준 신청 ${docId}가 결재 중이라 새로 담을 수 없습니다`);

  const adm = await pageAs(browser, baseURL!, 'tadm');
  await gotoIdle(adm, '/std-common?tab=new');
  // 결재 중 문서를 볼 수 없는 사람(F-856) — 번호 없는 안내 + [원본 파일 고르기] 흐림으로 먼저 막는다(newEdition uploadBlock hidden)
  await expect(adm.locator('#nv-block')).toContainText('진행 중인 공통표준 신청이 있습니다 — 끝날 때까지 새 신청을 올릴 수 없습니다.');
  await expect(adm.locator('#nv-block').getByRole('link', { name: '신청 보기' }), '볼 수 없는 문서 — 신청 보기 없음').toHaveCount(0);
  await expect(adm.getByRole('button', { name: '원본 파일 고르기' })).toHaveAttribute('aria-disabled', 'true');
  // 파일 칸에 직접 넣어도 올리지 않는다(비교 단계로 가지 않음)
  const sent: string[] = [];
  adm.on('request', (q) => {
    if (q.method() === 'POST' && q.url().includes('/common-batches')) sent.push(q.url());
  });
  await up(adm, FILE9, book9);
  await adm.waitForTimeout(1000);
  expect(sent, '올리기 요청 없음').toEqual([]);
  await expect(adm.locator('#st2-sub')).not.toContainText('차이');
  await expect(adm.locator('body')).not.toContainText(docId);
  await adm.context().close();
});

/** 화면에서 승인한다 */
async function approve(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await pageAs(browser, baseURL, id);
  await gotoIdle(p, `/approvals?doc=${docId}`);
  await p.locator('#pn-doc #btn-apr').click();
  await p.getByRole('dialog', { name: '승인' }).getByRole('button', { name: '승인', exact: true }).click();
  return p;
}

test('[SC-18][SC-20][BH-std-common-050][BH-std-common-053] 최종 승인 → worker 반영 → 지금 판 9차 · 적재 이력 · 이전 판 보기', async ({ page, accountAuth, browser, baseURL }) => {
  test.setTimeout(300_000);
  const da = await approve(browser, baseURL!, 'tda2');
  await expect(toastWith(da, /DA 승인|승인/)).toBeVisible();
  await da.context().close();
  // 열어 둔 화면이 반영을 알아챈다
  await open(page, accountAuth, 'tda');
  await expect(page.locator('#nv-block')).toContainText('최종 승인 차례');
  const own = await approve(browser, baseURL!, 'town');
  await expect(toastWith(own, '공통표준 반영을 시작했습니다')).toBeVisible();
  await expect(page.locator('#nv-block')).toHaveText('', { timeout: 120_000 });
  await expect(page.locator('#ed-card')).toContainText('공공데이터 공통표준 9차(2026.05)', { timeout: 30_000 });
  await expect(page.locator('#ed-card')).toContainText(`이전 판 8차(2025.11)(적재 이력에 보관) · 반영 문서 ${docId}`);
  await expect(page.locator('#sum')).toHaveText('공통표준 9차(2026.05)');
  await gotoIdle(own, `/approvals?doc=${docId}`);
  await expect(own.locator('#pn-doc .rp-head .badge').first()).toHaveText('완료');
  await own.context().close();

  // 사전에 들어갔다
  const c = await apiLogin(baseURL!, 'tda');
  const found = await ok<{ items: Array<{ name: string; src: string }> }>(await c.get(`/api/v1/dictionary/search?q=${encodeURIComponent('이이')}&limit=50`), '사전 검색');
  await c.dispose();
  expect(found.items.filter((x) => x.src === 'common').map((x) => x.name).sort()).toEqual(['이이탄소', '이이탄소명']);

  await page.getByRole('tab', { name: /^적재 이력/ }).click();
  const req = page.locator('#h-rows tr').filter({ hasText: '새 판 신청' });
  await expect(req).toContainText('9차(2026.05)');
  await expect(req).toContainText('반영됨');
  await expect(req.getByRole('link', { name: docId })).toHaveAttribute('href', `/approvals?doc=${docId}`);
  const first = page.locator('#h-rows tr').last();
  await expect(first).toContainText('초기 적재');
  await expect(first).toContainText('이전 판');
  await expect(first.getByRole('link', { name: '다음 판(2026.05)에서 바뀐 것' })).toHaveAttribute('href', `/dict-history?per=all&q=${docId}`);

  await first.getByRole('button', { name: '8차(2025.11) 항목 보기' }).click();
  const dlg = page.getByRole('dialog', { name: '공통표준 8차(2025.11) — 읽기 전용' });
  await dlg.getByRole('searchbox').fill('이이탄소');
  await expect(dlg).toContainText('맞는 항목이 없습니다');
  await dlg.getByRole('searchbox').fill('탄소');
  await expect(dlg.getByRole('row').filter({ hasText: 'CRBN' }).first()).toBeVisible();
  await dlg.getByRole('button', { name: '9차(2026.05)와 비교' }).click();
  await expect(dlg).toContainText(/신규 3 · 변경 \d+ · 폐기 \d+/);
  await expect(dlg.getByRole('row').filter({ hasText: '이이탄소명' })).toBeVisible();
  await dlg.getByRole('button', { name: '닫기' }).click();
  await expect(dlg).toBeHidden();
});

test('[SC-18][BH-std-common-028] 반영된 판(2026.05)을 다시 올리면 — ‘이미 현재 판입니다(반영 문서 …) — 더 새 판 파일을 다시 고르세요.’ 경고 · 같은 문구 알림 · ✕ 판 표기 줄, [원본 파일 고르기]는 흐리지 않고(다시 고르기) 올리지 않음(T-P4-010 F-1263)', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tda');
  await expect(page.locator('#ed-card')).toContainText('공공데이터 공통표준 9차(2026.05)');
  const sent: string[] = [];
  page.on('request', (q) => {
    if (q.method() === 'POST' && q.url().includes('/common-batches')) sent.push(q.url());
  });
  await up(page, FILE9, book9);
  const msg = `공통표준 2026.05는 이미 현재 판입니다(반영 문서 ${docId}) — 더 새 판 파일을 다시 고르세요.`;
  await expect(page.locator('#nv-block .banner.warning')).toHaveText(msg);
  await expect(toastWith(page, `${FILE9} — ${msg}`)).toBeVisible();
  await expect(page.locator('#fname')).toHaveText(FILE9);
  await expect(page.locator('#hchk li').first()).toHaveText('✕판 표기 2026.05 — 지금 판 2026.05보다 새 판이 아님(신청할 수 없음 · 다시 고르기)');
  // 목업 pickWhy = 진행 중 신청뿐 — 현재 판 파일은 고르기를 막지 않는다(더 새 판을 다시 고른다)
  const pick = page.locator('#b-pick');
  await expect(pick).not.toHaveAttribute('aria-disabled', 'true');
  await expect(pick).toHaveText('다시 고르기');
  await page.waitForTimeout(500);
  expect(sent, '서버에 올리지 않음').toEqual([]);
});

test('[SC-18] 반려된 공통표준 신청은 신청자 바구니로 돌아오지 않고, 다시 신청은 새 판 반영으로 간다', async ({ page, accountAuth, browser, baseURL }) => {
  await open(page, accountAuth, 'tda');
  await up(page, '공공데이터 공통표준(2026.11월).xlsx', book10);
  await compared(page);
  await expect(page.locator('#st2-sub')).toContainText('9차(2026.05) → 10차(2026.11)');
  await page.locator('#nv-reason').fill('10차 반영');
  await submitBtn(page).click();
  await page.waitForURL(/\/approvals\?/, { timeout: 120_000 });
  docId = /REQ-\d{4}-\d{4,}/.exec(page.url())![0];
  const p = await pageAs(browser, baseURL!, 'tda2');
  await gotoIdle(p, `/approvals?doc=${docId}`);
  await p.locator('#pn-doc [data-open="mo-reject"]').click();
  await p.locator('#rej-why').fill('다시 확인하세요');
  await p.getByRole('dialog').getByRole('button', { name: '반려', exact: true }).click();
  await expect(toastWith(p, '반려했습니다')).toBeVisible();
  await p.context().close();

  await gotoIdle(page, '/dictionary');
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => Object.entries(localStorage).filter(([k, v]) => /basket/.test(k) && v.includes('이이감축')).length)).toBe(0);
  await gotoIdle(page, `/approvals?box=mine&doc=${docId}`);
  await expect(page.locator('#pn-doc').getByRole('link', { name: '보완해서 다시 신청' })).toHaveAttribute('href', '/std-common?tab=new');
  // 끝난 신청은 새 신청을 막지 않는다
  await gotoIdle(page, '/std-common?tab=new');
  await expect(page.locator('#nv-block')).toHaveText('');
  await expect(page.getByRole('button', { name: '원본 파일 고르기' })).not.toHaveAttribute('aria-disabled', 'true');
});
