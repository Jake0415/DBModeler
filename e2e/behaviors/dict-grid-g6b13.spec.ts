// 직접 등록(사전 그리드 · SC-11) 화면 동작 E2E — T-P2-G6B13(P2 끝 관문 보강, D-069).
// 기대 근거(목업 = 사양): docs/ux/mockups/dict-grid.html(머리 85 ~ 100 · 종류 탭 · khint 501 ~ 503 · 막대 106 ~ 115 · 찾기 117 ~ 126 · 아래 막대 136 ~ 142 ·
//   COLS 283 ~ · cellHTML 482 · 행 표 513 · actHTML 516 ~ 521 · cnt 572 ~ 574 · 담기 894 ~ 905 · 단축키 931 ~ 933 · 자동 저장 978) +
//   docs/impl/trace/behaviors/dict-grid.json 의 expected 문장. 구현 코드에서 기대를 베끼지 않는다.
// - 선택자: 목업에 있는 id(#crumb · #ktabs · #gb · #gh · #cnt · #b-send …)와 역할 · 이름. 칸은 머리글(#gh th) 이름으로 열 위치를 찾는다.
// - 시험 자료: 화면 · API로만 만든다. 승인된 기관 항목(고치기 방식)은 실제 결재 API(e2e/fixtures/dict-changes-data.ts applyRequest)로 만든다.
//   DB 직접 쓰기 없음. 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다(resetScenarioBeforeAll).
// - 바구니 · 작성 표는 브라우저 저장소(사용자별)라 시험마다 새 브라우저 문맥에서 깨끗하게 시작한다.
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme · 기대 완화 없음).
// - P2에 기능이 없는 행(도메인분류 탭 — 목업 COLS.class, 도메인 그룹 · 분류 화면 domain-groups.html = P3)은 시험을 두지 않는다: BH-dict-grid-013 · 014(보고 ‘배정 재검토’).
import { expect as baseExpect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { defaultCheckPolicy } from '../../packages/domain/src/dict-check';
import { permOf } from '../../packages/rules/src/perms';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs, applyRequest, type ReqItem } from '../fixtures/dict-changes-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 }, actionTimeout: 5_000 });
test.setTimeout(20_000);
// 기대가 맞지 않을 때 오래 기다리지 않게(실패는 실패로 — 기다림만 줄임)
const expect = baseExpect.configure({ timeout: 4_000 });

resetScenarioBeforeAll();

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
const ME = TEST_ACCOUNTS.find((a) => a.id === 'tmod')!;

async function open(page: Page, auth: Login, url = '/dict-grid', id = 'tmod') {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: '직접 등록', level: 1 })).toBeVisible();
  await expect(page.locator('#gb')).toBeAttached();
  // 주소에 작성 방식 · 탭이 없으면 첫 탭은 도메인분류(목업 fresh() — F-1325 · F-1236) — 확인한 뒤 단어 탭에서 시작한다
  if (!url.includes('?')) {
    await expect(page.locator('#ktabs [role="tab"][aria-selected="true"]')).toHaveAttribute('data-k', 'class');
    await page.locator('#ktabs [data-k="word"]').click();
    await expect(page.locator('#ktabs [data-k="word"]')).toHaveAttribute('aria-selected', 'true');
  }
}

// ── 표 도우미 ─────────────────────────────────────────────
const rowsOf = (page: Page) => page.locator('#gb tr.gr');
const rowOf = (page: Page, i: number) => rowsOf(page).nth(i);
const statusOf = (page: Page, i: number) => rowOf(page, i).locator('td.c-st');
/** 머리글 이름 목록(상태 · # · 행 작업 열 제외) */
async function headers(page: Page): Promise<string[]> {
  const all = (await page.locator('#gh th').allTextContents()).map((s) => s.trim());
  return all.filter((s, i) => i > 1 && s !== '' && s !== '행 작업');
}
async function colIndex(page: Page, label: string): Promise<number> {
  const all = (await page.locator('#gh th').allTextContents()).map((s) => s.trim());
  const i = all.indexOf(label);
  if (i < 0) throw new Error(`머리글 없음: ${label} — 지금 머리글: ${all.join(' | ')}`);
  return i;
}
/** i행 · 열 이름의 td */
async function td(page: Page, i: number, label: string): Promise<Locator> {
  return rowOf(page, i).locator('td').nth(await colIndex(page, label));
}
/** i행 · 열 이름의 입력 칸(.gi) */
async function cell(page: Page, i: number, label: string): Promise<Locator> {
  return (await td(page, i, label)).locator('.gi');
}
async function setCell(page: Page, i: number, label: string, value: string) {
  const c = await cell(page, i, label);
  const tag = await c.evaluate((el) => el.tagName);
  if (tag === 'SELECT') await c.selectOption(value);
  else await c.fill(value);
}
/** 칸의 값(입력 칸이면 값, 자동 칸이면 글자) */
async function cellValue(page: Page, i: number, label: string): Promise<string> {
  const t = await td(page, i, label);
  const gi = t.locator('.gi');
  if (await gi.count()) return (await gi.inputValue()).trim();
  return ((await t.textContent()) ?? '').trim();
}
const tabOf = (page: Page, name: string) => page.locator('#ktabs [role="tab"]').filter({ hasText: new RegExp(`^\\s*\\d+\\s*${name}(\\s|$)`) });
async function goTab(page: Page, name: string) {
  await tabOf(page, name).click();
  await expect(tabOf(page, name)).toHaveAttribute('aria-selected', 'true');
}
/** 붙여넣기(클립보드 사건 — 탭 · 줄바꿈 글) */
async function pasteInto(loc: Locator, text: string) {
  await loc.focus();
  await loc.evaluate((el, t) => {
    const dt = new DataTransfer();
    dt.setData('text/plain', t);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}
/** td의 box-shadow(목업 칸 표시 — 안쪽 테두리) 색 */
async function insetColor(loc: Locator): Promise<{ inset: boolean; r: number; g: number; b: number; raw: string }> {
  const raw = await loc.evaluate((el) => getComputedStyle(el).boxShadow);
  const [r = 0, g = 0, b = 0] = (/rgba?\((\d+), (\d+), (\d+)/.exec(raw) ?? []).slice(1).map(Number);
  return { inset: raw.includes('inset'), r, g, b, raw };
}
const isFocused = (loc: Locator) => loc.evaluate((el) => el === document.activeElement);
/** 단어 탭 정상 행 하나 */
async function writeWord(page: Page, i: number, name: string, abbr: string) {
  await setCell(page, i, '단어명', name);
  await setCell(page, i, '영문약어명', abbr);
  await setCell(page, i, '영문명', 'Grid Word');
}
/** 첫 칸(이름) 입력 값이 name인 행 번호 */
async function rowByName(page: Page, name: string): Promise<number> {
  const names = await rowsOf(page).evaluateAll((trs) => trs.map((tr) => (tr.querySelector('.gi') as HTMLInputElement | null)?.value ?? ''));
  const i = names.indexOf(name);
  if (i < 0) throw new Error(`행 없음: ${name} — 지금 행: ${names.join(' | ')}`);
  return i;
}
/** 여러 탭에 나눠 쓴 정상 · 경고 · 오류 행(BH-076 · 078) — 단어 정상, 엔터티 용어 경고(분류어로 끝나지 않음 — 검수 기준 warn), 용어 오류(미등록 조각) */
const THREE = { word: '격자막대', abbr: 'QGMD', entity: '격자막대', term: '격자막대뷁쀍' };
async function threeTabs(page: Page) {
  await goTab(page, '단어');
  await writeWord(page, 0, THREE.word, THREE.abbr);
  await expect(statusOf(page, 0)).toHaveText('정상');
  await goTab(page, '엔터티 용어');
  await setCell(page, 0, '엔터티명', THREE.entity);
  await expect(statusOf(page, 0)).toHaveText(/^경고 \d+$/);
  await goTab(page, '용어');
  await setCell(page, 0, '용어명', THREE.term);
  await expect(statusOf(page, 0)).toHaveText(/^오류 \d+$/);
}
const toast = (page: Page, text: string | RegExp) => page.locator('#toasts').getByText(text).first();
const sendBtn = (page: Page) => page.locator('#b-send');
/** 고치기 찾기 결과에서 이름 칸이 정확히 name인 행 */
const resultRow = (page: Page, name: string) => page.locator('#eres tr').filter({ has: page.locator('td', { hasText: new RegExp('^' + name + '$') }) });

/**
 * 시험 자료(시드 사전)에서 기대값 정하기 — 읽기만 한다(쓰기 없음).
 * 단어의 분류(words.domain_class_id)에 속한 도메인 중 그 도메인을 쓰는 용어 수가 가장 많은 것. 1위가 둘이면 자료가 기대를 정하지 못하므로 멈춘다.
 */
async function topDomainOfWordClass(word: string): Promise<string> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    const r = await c.query<{ dom: string; n: number }>(
      `select d.name dom, count(t.id)::int n from dict.words w join dict.domains d on d.class_id = w.domain_class_id
         left join dict.terms t on t.domain_id = d.id where w.name = $1 group by d.name order by n desc limit 2`,
      [word],
    );
    if (!r.rows[0] || (r.rows[1] && r.rows[1].n === r.rows[0].n)) throw new Error(`‘${word}’ 분류의 사용량 1위 도메인을 자료로 정할 수 없음: ${JSON.stringify(r.rows)}`);
    return r.rows[0].dom;
  } finally {
    await c.end();
  }
}

// ── 승인된 기관 항목(고치기 방식 자료 — 실제 결재 API) ───────
const W1 = { name: '격자고객', abbr: 'QGKA' };
const W2 = { name: '격자주문', abbr: 'QGJB' };
const TERM = { name: '격자고객번호' };
const BULK = 51;
const bulkName = (n: number) => `격자대량${String(n).padStart(2, '0')}`;
const bulkAbbr = (n: number) => `QBL${String.fromCharCode(65 + Math.floor(n / 26))}${String.fromCharCode(65 + (n % 26))}`;
let ids: Record<string, string> = {};

async function orgIds(ctx: APIRequestContext): Promise<Record<string, string>> {
  const r = await ctx.get(`/api/v1/dictionary/changes?per=all&q=${encodeURIComponent('격자')}&limit=200`);
  if (!r.ok()) throw new Error(`변경 내역 실패 ${r.status()} ${await r.text()}`);
  const p = (await r.json()) as { items: { item: string; itemId: string | null; act: string }[] };
  return Object.fromEntries(p.items.filter((x) => x.act === 'add' && x.itemId).map((x) => [x.item, x.itemId!]));
}

async function seedOrgItems(baseURL: string) {
  const words: ReqItem[] = [W1, W2].map((w, i) => ({ key: `w${i}`, kind: 'word', op: 'add', name: w.name, abbr: w.abbr }));
  for (let n = 1; n <= BULK; n++) words.push({ key: `b${n}`, kind: 'word', op: 'add', name: bulkName(n), abbr: bulkAbbr(n) });
  await applyRequest(baseURL, '격자 단어', words);
  // W1을 쓰는 용어(단어 이름 · 약어 변경의 연쇄 용어 — BH-dict-grid-072)
  const term = { key: 't1', kind: 'term', op: 'add', name: TERM.name, abbr: `${W1.abbr}_NO`, after: { dom: '번호C9', parts: [W1.name, '번호'] } } as unknown as ReqItem;
  await applyRequest(baseURL, '격자 용어', [term]);
  const ctx = await apiAs(baseURL, 'tda');
  try {
    ids = await orgIds(ctx);
  } finally {
    await ctx.dispose();
  }
  for (const n of [W1.name, W2.name, TERM.name]) if (!ids[n]) throw new Error(`승인된 항목 ID 없음: ${n}`);
}

// ════════════════════════════════════════════════════════
test.describe('머리 · 작성 방식 · 권한', () => {
  test('[BH-dict-grid-001] 제목 옆 배지가 작성 방식에 따라 바뀐다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 신규 작성');
    await page.locator('#mode').getByRole('button', { name: '기존 항목 고치기' }).click();
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 기존 항목 고치기');
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 바구니 표 편집');
  });

  test('[BH-dict-grid-002] [사전 바구니] — 건수 배지가 바구니를 따라가고, 누르면 dictionary?basket=1로 간다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const btn = page.locator('#b-basket');
    await expect(btn).toBeVisible();
    await expect(page.locator('#bk-n')).toBeHidden(); // 비면 숨김
    await writeWord(page, 0, '격자배지', 'QGBJ');
    await sendBtn(page).click();
    await expect(page.locator('#bk-n')).toHaveText('1'); // 바로 따라감
    await btn.click();
    await page.waitForURL((u) => u.pathname === '/dictionary' && u.searchParams.get('basket') === '1');
    await page.waitForLoadState('networkidle');
    // 바구니 목록이 먼저 보이고 신규 입력 폼은 [새 항목 쓰기] 단추 뒤로 접힘(dictionary.html 116 · 181 · 840 ~ 843)
    await expect(page.locator('#q-body')).toBeVisible();
    await expect(page.locator('#q-body')).toContainText('격자배지');
    await expect(page.locator('#bk-newform')).toBeVisible();
    await expect(page.locator('#bk-newform')).toContainText('새 항목 쓰기');
  });

  test('[BH-dict-grid-002] dict.request가 없으면 [사전 바구니] 단추가 보이지 않는다(B-02)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid', 'tview');
    await expect(page.locator('#b-basket')).toBeHidden(); // 목업은 숨김(dict-grid.html 151) — 없어도 숨김으로 본다
  });

  test('[BH-dict-grid-003] 조회 전용 — 안내 문구 · 모든 칸과 단추 흐림 · 행 작업 없음 · 붙여넣기 무시', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid', 'tview');
    const perm = permOf('dict.request')!.n;
    await expect(page.locator('#ro-banner')).toContainText(`조회 전용 — 사전 신청 권한(${perm})이 없어 내용을 보기만 할 수 있습니다.`);
    for (const id of ['#b-add1', '#b-add5', '#b-clear', '#b-send']) await expect(page.locator(id), id).toBeDisabled();
    const gis = page.locator('#gb .gi');
    expect(await gis.count()).toBeGreaterThan(0);
    for (const g of await gis.all()) await expect(g).toBeDisabled();
    await expect(page.locator('#gb button')).toHaveCount(0); // 행 작업 버튼 없음
    const first = page.locator('#gb .gi').first();
    await first.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', '가\t나\n다\t라');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('#paste-banner')).toBeHidden();
    await expect(first).toHaveValue('');
  });

  test('[BH-dict-grid-075] ?mode · ?tab 주소로 그 작성 방식 · 종류 탭이 열린다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 기존 항목 고치기');
    await expect(page.locator('#mode').getByRole('button', { name: '기존 항목 고치기' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/dict-grid?mode=new&tab=term');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 신규 작성');
    await expect(tabOf(page, '용어')).toHaveAttribute('aria-selected', 'true');
    expect(await headers(page)).toContain('용어명');
  });

  test('[BH-dict-grid-006] 작성 방식 단추 — 표가 바뀌고 눌림 표시, 붙여넣기 결과 안내는 닫힌다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const mode = page.locator('#mode');
    await expect(mode.getByRole('button', { name: '신규 작성' })).toHaveAttribute('aria-pressed', 'true');
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자나\tQGNA');
    await expect(page.locator('#paste-banner')).toBeVisible();
    await mode.getByRole('button', { name: '기존 항목 고치기' }).click();
    await expect(mode.getByRole('button', { name: '기존 항목 고치기' })).toHaveAttribute('aria-pressed', 'true');
    await expect(mode.getByRole('button', { name: '신규 작성' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#esearch')).toBeVisible(); // 고치기 표(찾기 칸)로 바뀜
    await expect(page.locator('#paste-banner')).toBeHidden();
    await mode.getByRole('button', { name: '신규 작성' }).click();
    await expect(page.locator('#gbar')).toBeVisible();
    await expect(page.locator('#esearch')).toBeHidden();
  });
});

test.describe('자동 저장 · 비우기', () => {
  test('[BH-dict-grid-004] 담지 않은 행이 있는 채 다시 열면 불러왔다는 안내 + [비우기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자저장', 'QGJJ');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#restore-t')).toHaveText(`이전에 쓰던 1행을 불러왔습니다 — 자동 저장(이 브라우저 · ${ME.name})`);
    await expect(page.locator('#b-restore-clear')).toHaveText('비우기');
    expect(await cellValue(page, 0, '단어명')).toBe('격자저장');
  });

  test('[BH-dict-grid-005] [비우기] — 처음 상태로 비우고 안내를 닫음, 알림 + [실행 취소]로 되살림', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자비움', 'QGBU');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'true'); // 복원은 단어 탭에서 열림
    await page.locator('#b-restore-clear').click();
    await expect(page.locator('#restore-banner')).toBeHidden();
    // [비우기] = 처음 상태(목업 968 fresh()) — 첫 탭 도메인분류가 골라졌는지 먼저 확인(TP4003b-02)
    await expect(tabOf(page, '도메인분류')).toHaveAttribute('aria-selected', 'true');
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'false');
    expect(await headers(page)).toContain('분류명');
    await goTab(page, '단어'); // [비우기]는 처음 상태로 — 첫 탭 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await expect(statusOf(page, 0)).toHaveText('빈 행');
    expect(await cellValue(page, 0, '단어명')).toBe('');
    await expect(toast(page, '이전에 쓰던 행을 비웠습니다')).toBeVisible();
    await page.locator('#toasts').getByRole('button', { name: '실행 취소' }).click();
    await expect.poll(() => cellValue(page, 0, '단어명')).toBe('격자비움');
  });
});

test.describe('종류 탭', () => {
  test('[BH-dict-grid-007] 탭 — 순서 번호 · 빈 행을 뺀 행 수 · 오류 행 수(빨간 글씨)', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const names = (await page.locator('#ktabs [role="tab"]').allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());
    const order = ['단어', '도메인', '용어', '엔터티 용어', '코드 · 코드값'].map((n) => names.findIndex((t) => new RegExp(`^\\d+ ?${n}( |$)`).test(t)));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order); // 목업 순서(도메인분류 · 단어 · 도메인 · 용어 · 엔터티 용어 · 코드)
    const nums = names.map((t) => Number(/^(\d+)/.exec(t)?.[1]));
    expect(nums).toEqual(nums.map((_, i) => nums[0]! + i)); // 순서 번호가 차례로
    await writeWord(page, 0, '격자하나', 'QGHN');
    await setCell(page, 1, '단어명', '격자!@');
    await expect(tabOf(page, '단어')).toContainText(/ 2/); // 빈 행 1개는 세지 않음
    const err = tabOf(page, '단어').getByText('오류 1');
    await expect(err).toBeVisible();
    const color = await err.evaluate((el) => getComputedStyle(el).color);
    const [r, g, b] = (color.match(/\d+/g) ?? []).map(Number);
    expect(r! > g! && r! > b!).toBe(true);
  });

  test('[BH-dict-grid-008] 탭 클릭 · ← → 순환 이동, 칸을 떠나며 다시 검사해도 첫 클릭이 먹힌다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const c = await cell(page, 0, '단어명');
    await c.fill('격자!@'); // 칸에 포커스가 있는 채로 바로 탭 클릭
    await tabOf(page, '용어').click();
    await expect(tabOf(page, '용어')).toHaveAttribute('aria-selected', 'true');
    expect(await headers(page)).toContain('용어명');
    await tabOf(page, '용어').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabOf(page, '엔터티 용어')).toHaveAttribute('aria-selected', 'true');
    expect(await isFocused(tabOf(page, '엔터티 용어'))).toBe(true);
    const tabs = page.locator('#ktabs [role="tab"]');
    // ← · →는 보고 있는 탭 기준(목업 ktabs 930 · F-1236) — 끝 탭을 골라(보고) 포커스를 둔 뒤
    await tabs.last().click();
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    // 포커스만 다른 탭(용어)으로 옮긴다 — 선택은 끝 탭 그대로(TP4003b-01: 포커스 기준이면 엔터티 용어가 골라짐)
    await tabOf(page, '용어').focus();
    expect(await isFocused(tabOf(page, '용어'))).toBe(true);
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowRight'); // 보고 있는 끝 탭에서 → 처음으로
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    expect(await isFocused(tabs.first())).toBe(true);
    await expect(tabOf(page, '엔터티 용어')).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowLeft'); // 처음에서 ← 끝으로
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    expect(await isFocused(tabs.last())).toBe(true);
  });

  test('[BH-dict-grid-009] 단어 탭 안내 — 형식단어는 Y/N만 · 분류 연결은 도메인 그룹 · 분류 화면에서', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '단어');
    await expect(page.locator('#khint')).toHaveText('형식단어는 Y/N만 씁니다 — 분류 연결은 도메인 그룹 · 분류 화면(또는 1번 도메인분류 탭의 연결 형식단어)에서 합니다');
    await goTab(page, '용어');
    await expect(page.locator('#khint')).toBeHidden();
    await goTab(page, '코드 · 코드값');
    await expect(page.locator('#khint')).toHaveText('코드 행을 고르면 아래 표에서 그 코드의 값을 씁니다 · 코드 하나(값 포함)가 바구니 1건입니다');
  });

  test('[BH-dict-grid-010] 빈 탭을 열면 빈 행 3개', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    for (const k of ['단어', '도메인', '용어', '엔터티 용어', '코드 · 코드값']) {
      await goTab(page, k);
      await expect(rowsOf(page), k).toHaveCount(3);
      for (let i = 0; i < 3; i++) await expect(statusOf(page, i)).toHaveText('빈 행');
    }
  });
});

test.describe('코드 · 코드값 탭', () => {
  const val = (page: Page, l: string, i: number) => page.getByLabel(`코드값 ${l} ${i}행`, { exact: true });
  const title = (page: Page) => page.locator('#v-title');

  test('[BH-dict-grid-030][BH-dict-grid-031] 열 구성 · 도메인 목록은 코드 · 여부 · 구분만 · 대상 시스템은 시스템 코드일 때만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=code');
    expect(await headers(page)).toEqual(['코드명(한글)', '영문 코드명', '도메인', '적용 범위', '대상 시스템', '코드 타입', '값 수', '설명']);
    await expect.poll(() => page.locator('#dl-cdom option').count()).toBeGreaterThan(0);
    const doms = await page.locator('#dl-cdom option').evaluateAll((L) => L.map((o) => (o as HTMLOptionElement).value));
    expect(doms.every((d) => /^(코드|여부|구분)/.test(d))).toBe(true);
    const sys = await cell(page, 0, '대상 시스템');
    await expect(sys).toBeDisabled();
    await setCell(page, 0, '적용 범위', '시스템');
    await expect(sys).toBeEnabled();
    await setCell(page, 0, '대상 시스템', 'ERP');
    await setCell(page, 0, '적용 범위', '공통');
    await expect(sys).toBeDisabled();
    await expect(sys).toHaveValue('');
  });

  test('[BH-dict-grid-032][BH-dict-grid-033][BH-dict-grid-034] 도메인 · 대상 시스템 · 빈 코드값 막음 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=code');
    await setCell(page, 0, '코드명(한글)', '격자코드');
    const m = page.locator('#gb tr.mrow').first();
    await expect(m).toContainText('도메인이 비어 있음');
    await setCell(page, 0, '도메인', '코드C99');
    await expect(m).toContainText('도메인 ‘코드C99’이 사전에 없음 — 코드 · 여부 · 구분 도메인을 고르세요');
    await setCell(page, 0, '적용 범위', '시스템');
    await expect(m).toContainText('시스템 코드인데 대상 시스템이 없음');
    await val(page, '값', 1).fill('01');
    await val(page, '이름', 2).fill('이름만');
    await expect(m).toContainText('이름이 빈 코드값: 01');
    await expect(m).toContainText('값이 빈 코드값이 있음');
    await expect(statusOf(page, 0)).toContainText('오류');
  });

  test('[BH-dict-grid-043] 행 번호 칸 클릭 · Enter · Space — 고른 코드의 값이 아래 표에 보이고, 다른 탭에서는 다시 눌러 해제', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=code');
    // 값이 서로 다른 두 코드
    for (const [i, name, v, nm] of [[0, '첫째코드', '01', '문서'], [1, '둘째코드', '77', '그림']] as const) {
      await setCell(page, i, '코드명(한글)', name);
      await rowOf(page, i).locator('.c-no').click();
      await val(page, '값', 1).fill(v);
      await val(page, '이름', 1).fill(nm);
    }
    const no = (i: number) => rowOf(page, i).locator('.c-no');
    const shows = async (i: number, name: string, v: string, nm: string) => {
      await expect(title(page)).toContainText(name);
      await expect(val(page, '값', 1)).toHaveValue(v);
      await expect(val(page, '이름', 1)).toHaveValue(nm);
      await expect(rowOf(page, i)).toHaveClass(/(^| )sel( |$)/);
      await expect(page.locator('#gb tr.gr.sel')).toHaveCount(1);
    };
    await shows(1, '둘째코드', '77', '그림');
    await no(0).focus();
    await page.keyboard.press('Enter');
    await shows(0, '첫째코드', '01', '문서');
    await no(1).focus();
    await page.keyboard.press('Space');
    await shows(1, '둘째코드', '77', '그림');
    await no(0).click();
    await shows(0, '첫째코드', '01', '문서');
    // 코드 탭은 값 표가 늘 한 코드를 보여 준다 — 다시 눌러도 그 코드가 남는다(목업 723줄)
    await no(0).click();
    await shows(0, '첫째코드', '01', '문서');
    // 다른 탭은 Enter · Space로 고르고 다시 누르면 해제
    await goTab(page, '단어');
    for (const key of ['Enter', 'Space']) {
      await no(0).focus();
      await page.keyboard.press(key);
      await expect(rowOf(page, 0)).toHaveClass(/(^| )sel( |$)/);
      await page.keyboard.press(key);
      await expect(rowOf(page, 0)).not.toHaveClass(/(^| )sel( |$)/);
    }
  });

  test('[BH-dict-grid-057][BH-dict-grid-059][BH-dict-grid-060][BH-dict-grid-061] 값 표 — 빈 줄 3개 · 제목 · 줄 검사 · 키보드 · 추가 · 삭제', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=code');
    await expect(page.locator('#vb tr.gr')).toHaveCount(3);
    await expect(title(page)).toHaveText('코드값 — (코드명 없음) · 도메인 미지정');
    await setCell(page, 1, '코드명(한글)', '둘째코드');
    await setCell(page, 1, '도메인', '코드C2');
    await expect(title(page)).toHaveText('코드값 — 둘째코드 · 도메인 코드C2 (길이 2)');
    await rowOf(page, 0).locator('.c-no').click();
    await expect(title(page)).toContainText('(코드명 없음)');
    await rowOf(page, 1).locator('.c-no').click();
    await val(page, '값', 1).click();
    await page.keyboard.type('1');
    await expect(page.locator('#vmsg')).toContainText('도메인 코드C2 길이 2자와 다름(1자)');
    await page.keyboard.press('Tab');
    expect(await isFocused(val(page, '이름', 1))).toBe(true);
    await page.keyboard.type('문서');
    await val(page, '값', 1).fill('01');
    await expect(page.locator('#vmsg')).toHaveText('값 1개 · 길이 · 중복 · 이름 정상');
    await val(page, '값', 3).focus();
    await page.keyboard.press('Enter'); // 끝 줄 → 새 줄
    await expect(page.locator('#vb tr.gr')).toHaveCount(4);
    expect(await isFocused(val(page, '값', 4))).toBe(true);
    await page.keyboard.press('Delete'); // 빈 줄
    await expect(page.locator('#vb tr.gr')).toHaveCount(3);
    await page.locator('#b-vadd').click();
    await expect(page.locator('#vb tr.gr')).toHaveCount(4);
    await page.getByRole('button', { name: '값 1행 삭제' }).click();
    await expect(page.locator('#vb tr.gr')).toHaveCount(3);
    expect(await cellValue(page, 1, '값 수')).toBe('—');
  });

  test('[BH-dict-grid-062][BH-dict-grid-063][BH-dict-grid-078] 줄 붙여넣기(앞자리 0) → 정상 → 담기: 코드 하나 = 바구니 1건, 담긴 뒤 값 표 잠김', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=code');
    await setCell(page, 0, '코드명(한글)', '격자시험코드');
    await setCell(page, 0, '영문 코드명', 'QGCD');
    await setCell(page, 0, '도메인', '코드C2');
    await pasteInto(val(page, '값', 1), '01\t문서\n02\t그림\t2\t미사용');
    await expect(page.locator('#toasts')).toContainText('코드값 2행을 붙여 넣었습니다 — 길이 · 중복을 바로 검사했습니다');
    await expect(val(page, '값', 1)).toHaveValue('01');
    await expect(val(page, '사용', 2)).toHaveValue('N');
    expect(await cellValue(page, 0, '값 수')).toBe('2개');
    await expect(statusOf(page, 0)).toContainText('정상');
    await page.locator('#b-send').click();
    await expect(statusOf(page, 0)).toHaveText('담김');
    await expect(page.locator('#bk-n')).toHaveText('1');
    await expect(val(page, '값', 1)).toBeDisabled();
    await expect(page.locator('#b-vadd')).toHaveCount(0);
    await page.goto('/dictionary?basket=1');
    await expect(page.locator('#q-body')).toContainText('QGCD · 코드값 2개');
  });
});

test.describe('신규 작성 표 — 막대 · 열', () => {
  test('[BH-dict-grid-011] [행 추가] · [5행 추가] — 끝에 빈 행이 붙고 새 첫 행 첫 칸에 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await page.locator('#b-add1').click();
    await expect(rowsOf(page)).toHaveCount(4);
    await expect.poll(() => isFocused(rowOf(page, 3).locator('.gi').first())).toBe(true);
    await page.locator('#b-add5').click();
    await expect(rowsOf(page)).toHaveCount(9);
    await expect.poll(() => isFocused(rowOf(page, 4).locator('.gi').first())).toBe(true);
  });

  test('[BH-dict-grid-012] [⌨ 단축키] — 안내가 열리고 다시 누르기 · 바깥 클릭 · Esc로 닫힌다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const tg = page.locator('#kb-tg');
    const help = page.locator('#kb-help');
    await expect(tg).toHaveText('⌨ 단축키');
    await tg.click();
    await expect(help).toBeVisible();
    for (const s of ['Tab', 'Shift+Tab', 'Enter', 'Ctrl+Enter', 'Delete', '붙여 넣']) await expect(help).toContainText(s);
    await tg.click();
    await expect(help).toBeHidden();
    await tg.click();
    await expect(help).toBeVisible();
    await page.locator('#cnt').click();
    await expect(help).toBeHidden();
    await tg.click();
    await expect(help).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(help).toBeHidden();
  });

  test('[BH-dict-grid-015] 단어 탭 열 · 같은 화면 행끼리 이름 · 약어 겹침 검사', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    expect(await headers(page)).toEqual(['단어명', '영문약어명', '영문명', '형식단어', '이음동의어', '금칙어', '적용 범위', '설명']);
    await writeWord(page, 0, '격자겹침', 'QGGC');
    await writeWord(page, 1, '격자겹침', 'QGGC');
    await expect(statusOf(page, 1)).toHaveText(/오류 \d+/);
  });

  test('[BH-dict-grid-016] 형식단어 Y인데 분류 연결이 없으면 경고', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자형식', 'QGHS');
    await setCell(page, 0, '형식단어', 'Y');
    await expect(statusOf(page, 0)).toHaveText('경고 1');
    await expect(page.locator('#gb')).toContainText('형식단어 — 분류 연결은 도메인 그룹 · 분류 화면(또는 도메인분류 탭의 연결 형식단어)에서 합니다');
  });

  test('[BH-dict-grid-017] 도메인 탭 열', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?tab=domain');
    await goTab(page, '도메인');
    expect(await headers(page)).toEqual(['도메인분류', '타입', '길이', '소수점', '도메인명', '물리 타입', '도메인그룹', '허용 값', '보안 속성', '적용 범위', '설명']);
  });

  test('[BH-dict-grid-018] 타입 선택 — D · T면 길이 · 소수점 흐림, N이 아니면 소수점 흐림, 도메인명 · 물리 타입 다시 계산', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '도메인');
    // 도메인명 = 분류명 + 타입 + 길이(C · V · N) + ‘,소수점’(N), 물리 타입 = PHYS[타입](길이[,소수점]) · D → DATE · T → TIMESTAMP(목업 162 · 237 ~ 238). 분류 ‘번호’는 시드의 사용 분류
    await setCell(page, 0, '도메인분류', '번호');
    await page.keyboard.press('Tab');
    const filledN = async () => {
      await setCell(page, 0, '타입', 'N');
      await setCell(page, 0, '길이', '10');
      await setCell(page, 0, '소수점', '2');
      await expect.poll(() => cellValue(page, 0, '도메인명')).toBe('번호N10,2');
      await expect.poll(() => cellValue(page, 0, '물리 타입')).toBe('NUMBER(10,2)');
    };
    await filledN();
    await setCell(page, 0, '타입', 'V'); // N이 아니면 소수점만 비우고 흐림
    await expect(await cell(page, 0, '소수점')).toBeDisabled();
    await expect(await cell(page, 0, '소수점')).toHaveValue('');
    await expect(await cell(page, 0, '길이')).toBeEnabled();
    await expect.poll(() => cellValue(page, 0, '도메인명')).toBe('번호V10');
    await expect.poll(() => cellValue(page, 0, '물리 타입')).toBe('VARCHAR2(10)');
    for (const [ty, phys] of [['D', 'DATE'], ['T', 'TIMESTAMP']] as const) {
      await filledN(); // 길이 · 소수점을 채운 채로
      await setCell(page, 0, '타입', ty);
      for (const f of ['길이', '소수점']) {
        await expect(await cell(page, 0, f), `${ty} ${f}`).toBeDisabled();
        await expect(await cell(page, 0, f), `${ty} ${f}`).toHaveValue('');
      }
      await expect.poll(() => cellValue(page, 0, '도메인명')).toBe(`번호${ty}`);
      await expect.poll(() => cellValue(page, 0, '물리 타입')).toBe(phys);
    }
  });

  test('[BH-dict-grid-019] 용어 탭 열', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '용어');
    expect(await headers(page)).toEqual(['용어명', '영문약어명', '도메인', '영문명', '적용 범위', '설명']);
    await expect(await cell(page, 0, '영문약어명')).toHaveAttribute('placeholder', '용어명에서 자동');
  });

  test('[BH-dict-grid-029] 엔터티 용어 탭 열 · 물리명 자동', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '엔터티 용어');
    expect(await headers(page)).toEqual(['엔터티명', '물리명', '적용 범위', '설명']);
    // 물리명 = 앞 단어 약어 조합 + 구분자 + 분류어 접미(검수 기준 model.entitySuffix · naming.sep — 목업 161 · 236 · 547, app.js 1217)
    const pol = defaultCheckPolicy();
    const sep = pol.naming.sep;
    const suf = pol.model.entitySuffix.find((x) => x.w === '정보')!;
    await goTab(page, '단어');
    await writeWord(page, 0, '갑을', 'QAB');
    await writeWord(page, 1, '병정', 'QCD');
    await goTab(page, '엔터티 용어');
    await setCell(page, 0, '엔터티명', `갑을병정${suf.w}`);
    await expect.poll(() => cellValue(page, 0, '물리명')).toBe(`QAB${sep}QCD${sep}${suf.a}`);
    const anl = rowOf(page, 0).locator('xpath=following-sibling::tr[1]');
    await expect(anl).toContainText('단어 분석');
    await expect(anl.locator('.wchip').filter({ hasText: /^갑을/ })).toContainText('QAB');
    await expect(anl.locator('.wchip').filter({ hasText: new RegExp(`^${suf.w}`) })).toContainText(`${sep}${suf.a}`); // 분류어 · 접미 칩
    await setCell(page, 1, '엔터티명', '갑을병정');
    const words = pol.model.entitySuffix.map((x) => x.w).join(' · ');
    await expect(page.locator('#gb')).toContainText(`엔터티 분류어(${words})로 끝나지 않음`);
    await expect(statusOf(page, 1)).toHaveText(/경고 \d+/);
  });
});

test.describe('용어 탭 — 단어 분석', () => {
  async function wordsAndTerm(page: Page, term: string) {
    await writeWord(page, 0, '갑을', 'QAB');
    await writeWord(page, 1, '병정', 'QCD');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', term);
  }

  test('[BH-dict-grid-020] 용어명 입력 — 단어 분석 칩(작성 중 단어 · 미등록 조각 + [＋ 단어 탭에 추가])', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await wordsAndTerm(page, '갑을병정뷁쀍');
    const gb = page.locator('#gb');
    await expect(gb).toContainText('단어 분석');
    await expect(gb).toContainText(/갑을\s*·?\s*QAB\s*·\s*작성 중/);
    await expect(gb).toContainText(/병정\s*·?\s*QCD\s*·\s*작성 중/);
    await expect(gb).toContainText(/뷁쀍\s*·\s*미등록/);
    await expect(gb.getByRole('button', { name: /단어 탭에 추가/ })).toBeVisible();
  });

  test('[BH-dict-grid-021] 영문약어명이 구성 단어 약어 조합으로 따라 채워지고, 직접 쓰면 멈추고 비우면 다시 따라간다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await wordsAndTerm(page, '갑을병정');
    await expect.poll(() => cellValue(page, 0, '영문약어명')).toBe('QAB_QCD');
    await setCell(page, 0, '영문약어명', 'MYABBR');
    await setCell(page, 0, '용어명', '병정갑을');
    await page.waitForTimeout(800);
    expect(await cellValue(page, 0, '영문약어명')).toBe('MYABBR');
    await setCell(page, 0, '영문약어명', '');
    await expect.poll(() => cellValue(page, 0, '영문약어명')).toBe('QCD_QAB');
  });

  test('[BH-dict-grid-022] 미등록 조각이 있으면 오류', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await wordsAndTerm(page, '갑을뷁쀍');
    await expect(page.locator('#gb')).toContainText('미등록 단어: 뷁쀍 — 단어 탭에 같이 작성하세요');
    await expect(statusOf(page, 0)).toHaveText(/오류 \d+/);
  });

  test('[BH-dict-grid-023] 작성 중인 단어의 약어가 비면 경고', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await setCell(page, 0, '단어명', '갑을');
    await writeWord(page, 1, '병정', 'QCD');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을병정');
    await expect(page.locator('#gb')).toContainText('작성 중인 단어의 영문약어명이 비어 있음: 갑을');
  });

  test('[BH-dict-grid-026] 도메인이 비면 끝 단어 분류의 추천 도메인을 흐린 예시로 · 경고, Tab으로 확정', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '갑을', 'QAB');
    await goTab(page, '용어');
    // 기대값은 시험 자료에서 정한다(화면 값을 베끼지 않음): 끝 단어 ‘번호’의 분류에 속한 도메인 중 용어가 가장 많이 쓰는 것(목업 sugDom 254 ~ 262)
    const rec = await topDomainOfWordClass('번호');
    await setCell(page, 0, '용어명', '갑을번호');
    const gb = page.locator('#gb');
    await expect(gb).toContainText(`추천 도메인 ${rec}(끝 단어의 분류) — 도메인 칸에서 Tab · Enter로 확정하거나 다른 값을 쓰세요`);
    const dom = await cell(page, 0, '도메인');
    await expect(dom).toHaveAttribute('placeholder', rec); // 흐린 예시
    await dom.focus();
    await page.keyboard.press('Tab');
    await expect(dom).toHaveValue(rec); // Tab으로 확정
    await setCell(page, 1, '용어명', '갑을번호');
    const dom2 = await cell(page, 1, '도메인');
    await expect(dom2).toHaveAttribute('placeholder', rec);
    await dom2.focus();
    await page.keyboard.press('Enter');
    await expect(dom2).toHaveValue(rec); // Enter로 확정
    // 비운 채 담으면 추천값으로 담김(목업 349) — 바구니 표에서 저장 값 확인
    await page.locator('#b-clear').click();
    await goTab(page, '단어');
    await writeWord(page, 0, '갑을', 'QAB');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을번호');
    await expect(await cell(page, 0, '도메인')).toHaveAttribute('placeholder', rec);
    await expect(sendBtn(page)).toBeEnabled();
    await sendBtn(page).click();
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await goTab(page, '용어');
    expect(await cellValue(page, 0, '용어명')).toBe('갑을번호');
    expect(await cellValue(page, 0, '도메인')).toBe(rec);
  });

  test('[BH-dict-grid-027] 도메인이 없거나 사전에 없으면 오류', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '갑을', 'QAB');
    await writeWord(page, 1, '병정', 'QCD');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을병정');
    await expect(page.locator('#gb')).toContainText('도메인이 비어 있음');
    await setCell(page, 0, '도메인', '없는도메인ZZ');
    await page.keyboard.press('Tab');
    await expect(page.locator('#gb')).toContainText('도메인 ‘없는도메인ZZ’이 사전에 없음');
  });

  test('[BH-dict-grid-028] [＋ 단어 탭에 추가] — 단어 탭 빈 행에 넣고 알림 + [단어 탭으로], 이미 있으면 그 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await wordsAndTerm(page, '갑을뷁쀍');
    const add = page.locator('#gb').getByRole('button', { name: /단어 탭에 추가/ });
    await add.click();
    await expect(toast(page, '단어 탭에 ‘뷁쀍’ 행을 추가했습니다 — 영문약어명을 채우세요')).toBeVisible();
    await page.locator('#toasts').getByRole('button', { name: '단어 탭으로' }).click();
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'true');
    expect(await cellValue(page, 2, '단어명')).toBe('뷁쀍'); // 빈 행(3번째)에
    await expect.poll(async () => isFocused(await cell(page, 2, '영문약어명'))).toBe(true);
    // 넣은 뒤 용어 탭으로 돌아오면 그 조각은 아는 단어(단어 탭에 쓴 단어 — BH-020)라 미등록 칩 · 단추가 없다
    await goTab(page, '용어');
    await expect(page.locator('#gb')).not.toContainText(/뷁쀍\s*·\s*미등록/);
    await expect(page.locator('#gb').getByRole('button', { name: /단어 탭에 추가/ })).toHaveCount(0);
  });
});

test.describe('표 공통 · 키보드', () => {
  test('[BH-dict-grid-035] 목록 칸에 목록에 없는 값을 두고 떠나면 값은 두고 오류, 비우면 기본값', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '도메인');
    const c = await cell(page, 0, '도메인분류');
    await c.fill('없는분류ZZ');
    await expect(page.locator('#gb')).not.toContainText('선택할 수 없는 값'); // 입력하는 동안은 판정하지 않음
    await page.keyboard.press('Tab');
    await expect(c).toHaveValue('없는분류ZZ');
    await expect(page.locator('#gb')).toContainText('선택할 수 없는 값 ‘없는분류ZZ’ — 목록에서 고르세요');
    await c.fill('');
    await page.keyboard.press('Tab');
    await expect(page.locator('#gb')).not.toContainText('선택할 수 없는 값');
  });

  test('[BH-dict-grid-037] 칸을 바꿀 때마다 행 다시 판정 — 상태 칸(빈 행 · 정상 · 오류 n) · 문제 칸 빨강 · 행 아래 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await expect(statusOf(page, 0)).toHaveText('빈 행');
    await writeWord(page, 0, '격자정상', 'QGJS');
    await expect(statusOf(page, 0)).toHaveText('정상');
    await setCell(page, 0, '단어명', '격자!@');
    await expect(statusOf(page, 0)).toHaveText(/^오류 \d+$/);
    // 문제 칸: td 안쪽 box-shadow 빨강 테두리(목업 42 td.cc.er) · 마우스를 올리면 문구(title) · 입력 칸 aria-invalid
    const bad = await td(page, 0, '단어명');
    const sh = await insetColor(bad);
    expect(sh, `box-shadow ${sh.raw}`).toMatchObject({ inset: true });
    expect(sh.r > sh.g && sh.r > sh.b, `빨강 계열 ${sh.raw}`).toBe(true);
    await expect(bad).toHaveAttribute('title', /\S/);
    await expect(bad.locator('.gi')).toHaveAttribute('aria-invalid', 'true');
    await expect(rowOf(page, 0).locator('xpath=following-sibling::tr[1]')).toContainText(/단어명 \S/); // 행 아래 ‘{열 이름} {문구}’
  });

  test('[BH-dict-grid-038] Tab · Shift+Tab — 흐린 칸을 건너뛰며 이동하고 값을 선택', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자이동', 'QGID');
    const name = await cell(page, 0, '단어명');
    const abbr = await cell(page, 0, '영문약어명');
    await name.focus();
    await page.keyboard.press('Tab');
    expect(await isFocused(abbr)).toBe(true);
    expect(await abbr.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 4]);
    await page.keyboard.press('Shift+Tab');
    expect(await isFocused(name)).toBe(true);
    await goTab(page, '도메인');
    await setCell(page, 0, '타입', 'D');
    await (await cell(page, 0, '타입')).focus();
    await page.keyboard.press('Tab');
    const focused = page.locator('#gb .gi:focus');
    await expect(focused).toHaveCount(1);
    await expect(focused).toBeEnabled();
    expect(await isFocused(await cell(page, 0, '길이'))).toBe(false);
  });

  test('[BH-dict-grid-039] Enter — 다음 행 같은 열(Tab을 시작한 열), 마지막 행이면 새 행', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await (await cell(page, 0, '단어명')).focus();
    await page.keyboard.press('Tab'); // 단어명에서 시작 → 영문약어명
    await page.keyboard.press('Enter');
    await expect.poll(async () => isFocused(await cell(page, 1, '단어명'))).toBe(true); // 이 행에서 Tab을 시작한 열
    await (await cell(page, 2, '영문명')).focus();
    await page.keyboard.press('Enter');
    await expect(rowsOf(page)).toHaveCount(4);
    await expect.poll(async () => isFocused(await cell(page, 3, '영문명'))).toBe(true);
  });

  test('[BH-dict-grid-040] Ctrl+Enter — 현재 행 아래에 빈 행을 넣고 첫 칸 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await setCell(page, 1, '단어명', '둘째');
    await (await cell(page, 0, '영문명')).focus();
    await page.keyboard.press('Control+Enter');
    await expect(rowsOf(page)).toHaveCount(4);
    expect(await cellValue(page, 1, '단어명')).toBe(''); // 현재 행 바로 아래
    expect(await cellValue(page, 2, '단어명')).toBe('둘째');
    await expect.poll(async () => isFocused(rowOf(page, 1).locator('.gi').first())).toBe(true);
  });

  test('[BH-dict-grid-041] 빈 행에서 Delete — 행이 2개 이상이면 그 빈 행을 지우고 같은 열로 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await setCell(page, 0, '단어명', '첫째');
    await (await cell(page, 1, '영문명')).focus();
    await page.keyboard.press('Delete');
    await expect(rowsOf(page)).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('td')?.cellIndex ?? -1)).toBe(await colIndex(page, '영문명'));
    expect(await cellValue(page, 0, '단어명')).toBe('첫째');
  });

  test('[BH-dict-grid-042] 목록 칸에서 글자 한 개로 바로 고른다(타입 · 형식단어)', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await (await cell(page, 0, '형식단어')).focus();
    await page.keyboard.press('y');
    await expect.poll(() => cellValue(page, 0, '형식단어')).toBe('Y');
    await goTab(page, '도메인');
    await (await cell(page, 0, '타입')).focus();
    await page.keyboard.press('d');
    await expect.poll(() => cellValue(page, 0, '타입')).toMatch(/^D/);
    await page.waitForTimeout(1_200); // 앞 글자와 이어 친 것으로 보지 않게(한 글자 고르기만 확인)
    await page.keyboard.press('n');
    await expect.poll(() => cellValue(page, 0, '타입')).toMatch(/^N/);
  });

  test('[BH-dict-grid-043] 행 번호 칸 클릭 · Enter · Space로 행 선택 표시, 다시 누르면 해제', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    const no = rowOf(page, 0).locator('td.c-no');
    const selected = () => rowOf(page, 0).evaluate((el) => el.classList.contains('sel') || el.getAttribute('aria-selected') === 'true');
    await no.click();
    await expect.poll(selected).toBe(true);
    await no.click();
    await expect.poll(selected).toBe(false);
    await no.focus();
    expect(await isFocused(no)).toBe(true);
    await page.keyboard.press('Enter');
    await expect.poll(selected).toBe(true);
    await page.keyboard.press('Space');
    await expect.poll(selected).toBe(false);
  });

  test('[BH-dict-grid-044] 행 번호 칸 Delete — 빈 행은 지우고 다음 번호 칸 포커스, 내용이 있으면 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await setCell(page, 0, '단어명', '내용');
    await rowOf(page, 1).locator('td.c-no').focus();
    await page.keyboard.press('Delete');
    await expect(rowsOf(page)).toHaveCount(2);
    await expect.poll(() => page.evaluate(() => document.activeElement?.classList.contains('c-no') ?? false)).toBe(true);
    await rowOf(page, 0).locator('td.c-no').focus();
    await page.keyboard.press('Backspace');
    await expect(toast(page, '내용이 있는 행은 행 끝의 삭제 버튼으로 지우세요')).toBeVisible();
    await expect(rowsOf(page)).toHaveCount(2);
  });
});

test.describe('행 작업', () => {
  test('[BH-dict-grid-045] [행 복제] — 바로 아래에 같은 값 새 행, 첫 칸 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자복제', 'QGBJ');
    await rowOf(page, 0).getByRole('button', { name: /행 복제/ }).click();
    await expect(rowsOf(page)).toHaveCount(4);
    expect(await cellValue(page, 1, '단어명')).toBe('격자복제');
    expect(await cellValue(page, 1, '영문약어명')).toBe('QGBJ');
    await expect.poll(async () => isFocused(rowOf(page, 1).locator('.gi').first())).toBe(true);
  });

  test('[BH-dict-grid-046] [행 삭제] — 내용이 있던 행이면 알림 + [실행 취소], 마지막 행이면 빈 행 하나', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자삭제', 'QGSJ');
    await rowOf(page, 0).getByRole('button', { name: /행 삭제/ }).click();
    await expect(rowsOf(page)).toHaveCount(2);
    await expect(toast(page, /\d+행을 지웠습니다/)).toBeVisible();
    await page.locator('#toasts').getByRole('button', { name: '실행 취소' }).click();
    await expect.poll(() => cellValue(page, 0, '단어명')).toBe('격자삭제');
    for (let n = 0; n < 3; n++) await rowOf(page, 0).getByRole('button', { name: /행 삭제/ }).click();
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(statusOf(page, 0)).toHaveText('빈 행');
  });

  test('[BH-dict-grid-047] 담긴 행 — 칸이 흐려지고 상태 ‘담김’, 작업 칸에 [다시 고치기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자담김', 'QGDG');
    await sendBtn(page).click();
    await expect(statusOf(page, 0)).toHaveText('담김');
    for (const g of await rowOf(page, 0).locator('.gi').all()) await expect(g).toBeDisabled();
    await expect(rowOf(page, 0).getByRole('button', { name: '다시 고치기' })).toBeVisible();
  });

  test('[BH-dict-grid-048] [다시 고치기] — 바구니에서 빼고 잠금을 푼다', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자풀기', 'QGPG');
    await sendBtn(page).click();
    await expect(page.locator('#bk-n')).toHaveText('1');
    await rowOf(page, 0).getByRole('button', { name: '다시 고치기' }).click();
    await expect(toast(page, '바구니에서 뺐습니다 — 고친 뒤 다시 담으세요')).toBeVisible();
    await expect(await cell(page, 0, '단어명')).toBeEnabled();
    await expect(statusOf(page, 0)).toHaveText('정상');
    await expect(page.locator('#bk-n')).toBeHidden();
  });
});

test.describe('붙여넣기', () => {
  test('[BH-dict-grid-049] 탭 · 줄바꿈 글 — 그 칸부터 채우고 모자란 행은 새로, 안내 ‘{n}행 붙임’; 한 줄 글은 보통 붙여넣기', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자나\tQGNA\n격자다\tQGDA\n격자라\tQGRA');
    await expect(rowsOf(page)).toHaveCount(4);
    expect(await cellValue(page, 3, '단어명')).toBe('격자라');
    expect(await cellValue(page, 3, '영문약어명')).toBe('QGRA');
    await expect(page.locator('#paste-t')).toContainText('4행 붙임 · 칸마다 바로 검사했습니다');
    await expect(statusOf(page, 0)).toHaveText('정상'); // 칸마다 바로 검사
    await page.locator('#b-paste-x').click();
    // 한 줄 글은 보통 붙여넣기(목업 683 — 브라우저 기본 동작): 실제 클립보드에 넣고 Ctrl+V → 그 칸에 들어가고 표 붙여넣기 안내는 없음
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() => navigator.clipboard.writeText('Single Line'));
    const eng = await cell(page, 0, '영문명');
    await eng.fill('');
    await eng.focus();
    await page.keyboard.press('Control+V');
    await expect(eng).toHaveValue('Single Line');
    await expect(page.locator('#paste-banner')).toBeHidden();
    expect(await cellValue(page, 1, '영문명')).toBe(''); // 아래 행으로 퍼지지 않음
  });

  test('[BH-dict-grid-050] 목록 칸에 붙인 값 — y · 아니오를 Y · N으로, 맞는 게 없으면 그대로 두고 오류 + 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\tGa\ty\n격자나\tQGNA\tNa\t아니오\n격자다\tQGDA\tDa\t모름');
    await expect.poll(() => cellValue(page, 0, '형식단어')).toBe('Y');
    expect(await cellValue(page, 1, '형식단어')).toBe('N');
    expect(await cellValue(page, 2, '형식단어')).toBe('모름');
    await expect(statusOf(page, 2)).toHaveText(/오류 \d+/);
    await expect(page.locator('#paste-t')).toContainText('선택 값 오류 1칸 — 목록에 없는 값은 그대로 두고 오류로 표시했습니다');
  });

  test('[BH-dict-grid-051] 마지막 열을 넘는 값은 넣지 않고 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '설명'), '설명값\t넘침1\t넘침2');
    await expect.poll(() => cellValue(page, 0, '설명')).toBe('설명값');
    await expect(page.locator('#paste-t')).toContainText(/범위를 넘친 2칸\(.+\) — 표의 마지막 열을 넘어 넣지 않았습니다/);
  });

  test('[BH-dict-grid-053] 문제가 있으면 노란 안내 + [첫 오류로], 없으면 파란 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자나\tQGNA');
    await expect(page.locator('#paste-banner')).toHaveClass(/info/);
    await expect(page.locator('#b-paste-err')).toBeHidden();
    await page.locator('#b-paste-x').click();
    // 노란 안내 ① 목록 값 오류(형식단어 칸에 목록에 없는 값 — 목업 699 · 704): 오류 칸이 생겨 [첫 오류로]가 보임
    await pasteInto(await cell(page, 0, '형식단어'), '모름\nY');
    await expect(page.locator('#paste-banner')).toHaveClass(/warning/);
    await expect(page.locator('#paste-banner')).not.toHaveClass(/(^|\s)info(\s|$)/);
    await expect(page.locator('#paste-t')).toContainText('선택 값 오류 1칸');
    await expect(page.locator('#b-paste-err')).toBeVisible();
    await page.locator('#b-paste-x').click();
    // 노란 안내 ② 열 초과만(오류 칸 없음): 노랑이지만 [첫 오류로]는 숨김
    await page.locator('#b-clear').click();
    await writeWord(page, 0, '격자넘침', 'QGNC');
    await expect(statusOf(page, 0)).toHaveText('정상');
    await pasteInto(await cell(page, 0, '설명'), '설명값\t넘침');
    await expect(page.locator('#paste-banner')).toHaveClass(/warning/);
    await expect(page.locator('#paste-t')).toContainText('범위를 넘친 1칸');
    await expect(page.locator('#b-paste-err')).toBeHidden();
  });

  test('[BH-dict-grid-054] [첫 오류로] — 붙인 범위의 첫 오류 칸으로 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자!@\tQGNA');
    await goTab(page, '용어');
    await page.locator('#b-paste-err').click();
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'true');
    await expect.poll(async () => isFocused(await cell(page, 1, '단어명'))).toBe(true);
  });

  test('[BH-dict-grid-055] [붙여넣기 되돌리기] — 붙이기 전으로 한 번에, 안내 닫힘 · 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await setCell(page, 0, '단어명', '원래');
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자나\tQGNA\n격자다\tQGDA\n격자라\tQGRA');
    await expect(rowsOf(page)).toHaveCount(4);
    await page.locator('#b-paste-undo').click();
    await expect(page.locator('#paste-banner')).toBeHidden();
    await expect(rowsOf(page)).toHaveCount(3);
    expect(await cellValue(page, 0, '단어명')).toBe('원래');
    await expect(toast(page, '붙여넣기를 되돌렸습니다')).toBeVisible();
  });

  test('[BH-dict-grid-056] [× 닫기] — 안내만 닫히고 붙인 내용은 그대로', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await pasteInto(await cell(page, 0, '단어명'), '격자가\tQGGA\n격자나\tQGNA');
    await page.locator('#b-paste-x').click();
    await expect(page.locator('#paste-banner')).toBeHidden();
    expect(await cellValue(page, 1, '단어명')).toBe('격자나');
  });
});

test.describe('아래 막대 · 담기', () => {
  test('[BH-dict-grid-076] 아래 막대 — 정상 · 경고 · 오류 · 담김 수와 기준 문구', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await threeTabs(page); // 단어 탭 정상 · 엔터티 용어 탭 경고 · 용어 탭 오류
    const cnt = page.locator('#cnt');
    await expect(cnt).toHaveAttribute('role', 'status');
    await expect(cnt).toContainText('정상 1');
    await expect(cnt).toContainText('경고 1');
    await expect(cnt).toContainText('오류 1');
    await expect(cnt).not.toContainText('담김');
    await expect(cnt).toContainText('6종 전체 기준 · 경고는 담을 수 있고 오류 행은 남습니다');
    await sendBtn(page).click();
    await expect(cnt).toContainText('담김 2');
  });

  test('[BH-dict-grid-077] 담기 버튼 글자 ‘정상 행 바구니에 담기 (n)’(n = 정상 + 경고), 0이면 흐림', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await expect(page.locator('#b-send-t')).toHaveText('정상 행 바구니에 담기 (0)');
    await expect(sendBtn(page)).toBeDisabled();
    await writeWord(page, 0, '격자버튼', 'QGBT');
    await writeWord(page, 1, '격자경고', 'QGKG');
    await setCell(page, 1, '형식단어', 'Y'); // 경고 행
    await expect(page.locator('#b-send-t')).toHaveText('정상 행 바구니에 담기 (2)');
    await expect(sendBtn(page)).toBeEnabled();
    await page.locator('#mode').getByRole('button', { name: '기존 항목 고치기' }).click();
    await expect(page.locator('#b-send-t')).toHaveText('변경 행 바구니에 담기 (0)');
    await expect(sendBtn(page)).toBeDisabled();
  });

  test('[BH-dict-grid-078] [정상 행 바구니에 담기] — 정상 · 경고 행만 담고 잠금, 알림 + [바구니 열기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await threeTabs(page); // 지금 탭은 용어(오류 행) — 다른 탭의 정상 · 경고 행도 함께 담겨야 함(6종 전체)
    await sendBtn(page).click();
    await expect(toast(page, /^2건을 바구니에 담았습니다 · 오류 1행은 남겨 두었습니다$/)).toBeVisible();
    await expect(page.locator('#toasts').getByRole('button', { name: '바구니 열기' })).toBeVisible();
    await expect(page.locator('#bk-n')).toHaveText('2');
    // 행 상태: 정상 · 경고 행은 잠긴 ‘담김’, 오류 행은 그대로 남음
    await expect(statusOf(page, 0)).toHaveText(/오류 \d+/);
    await expect(await cell(page, 0, '용어명')).toBeEnabled();
    for (const k of ['단어', '엔터티 용어']) {
      await goTab(page, k);
      await expect(statusOf(page, 0), k).toHaveText('담김');
      await expect(rowOf(page, 0).locator('.gi').first(), k).toBeDisabled();
    }
    // 바구니 항목: 단어 · 엔터티 용어는 있고 오류였던 용어는 없음(바구니 표로 확인)
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await goTab(page, '단어');
    expect(await cellValue(page, 0, '단어명')).toBe(THREE.word);
    await goTab(page, '엔터티 용어');
    expect(await cellValue(page, 0, '엔터티명')).toBe(THREE.entity);
    await goTab(page, '용어');
    const termNames = await page.locator('#gb .gi').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(termNames).not.toContain(THREE.term);
  });

  test('[BH-dict-grid-079] 담을 행이 없는데 담기 실행 — ‘담을 행이 없습니다 — 오류 n행을 먼저 고치세요’', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    // 담을 행이 없으면 담기 실행 자체가 막힌다(목업 574 — 흐림). 흐림을 풀고 누르는 우회는 하지 않는다.
    // 실행 때 다시 계산하는 알림(목업 903)은 화면 정상 경로로 닿을 수 없어(흐림이 늘 먼저 걸림) 이 시험은 흐림까지만 판정한다 — 보고 ‘판정 없음’.
    await writeWord(page, 0, '격자정상', 'QGJS');
    await expect(sendBtn(page)).toBeEnabled();
    await setCell(page, 0, '단어명', '격자!@'); // 정상 행을 오류로 바꾸면 곧바로 흐려짐
    await expect(statusOf(page, 0)).toHaveText(/^오류 \d+$/);
    await expect(sendBtn(page)).toBeDisabled();
    await expect(page.locator('#b-send-t')).toHaveText('정상 행 바구니에 담기 (0)');
  });

  test('[BH-dict-grid-080] [모두 지우기] — 작성 행을 모두 비우고 알림 + [실행 취소], 바구니 표에서는 숨김', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자지움', 'QGJU');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '격자용어');
    const termRows = await rowsOf(page).count(); // 지우기 직전 용어 탭 작성 행 수
    await page.locator('#b-clear').click();
    await expect(toast(page, '작성 중인 행을 모두 지웠습니다')).toBeVisible();
    expect(await cellValue(page, 0, '용어명')).toBe('');
    await goTab(page, '단어');
    expect(await cellValue(page, 0, '단어명')).toBe('');
    // [실행 취소]는 지우기 직전 상태 전체를 되살린다(목업 `S = JSON.parse(keep)`) — 탭도 지울 때 보던 ‘용어’로 돌아온다
    await page.locator('#toasts').getByRole('button', { name: '실행 취소' }).click();
    await expect(tabOf(page, '용어')).toHaveAttribute('aria-selected', 'true');
    await expect(rowsOf(page)).toHaveCount(termRows);
    await expect.poll(() => cellValue(page, 0, '용어명')).toBe('격자용어');
    // 다른 탭(단어)의 작성 행도 되살아났다
    await goTab(page, '단어');
    await expect.poll(() => cellValue(page, 0, '단어명')).toBe('격자지움');
    expect(await cellValue(page, 0, '영문약어명')).toBe('QGJU');
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await expect(page.locator('#b-clear')).toBeHidden();
  });
});

test.describe('바구니 표', () => {
  test('[BH-dict-grid-081] 바구니 열기 · ?mode=basket — 빈 바구니 / 담긴 바구니 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=basket');
    await expect(page.locator('#bk-t')).toContainText('바구니가 비어 있습니다 — 표에 새로 쓴 뒤 [바구니에 반영]하면 담깁니다');
    await page.goto('/dict-grid');
    await page.waitForLoadState('networkidle');
    await goTab(page, '단어'); // 첫 탭은 도메인분류(목업 fresh — F-1325) → 단어 탭으로
    await writeWord(page, 0, '격자바구', 'QGBG');
    await sendBtn(page).click();
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await expect(page.locator('#bk-t')).toContainText('바구니 1건을 표로 열었습니다 — 고친 뒤 [바구니에 반영]');
    expect(await cellValue(page, 0, '단어명')).toBe('격자바구');
  });

  test('[BH-dict-grid-082] [추가 항목 n] · [변경 항목 n] — 신규 행 표 / 변경 행 표', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자추가', 'QGCG');
    await sendBtn(page).click();
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    const add = page.locator('#bview').getByRole('button', { name: '추가 항목 1' });
    const chg = page.locator('#bview').getByRole('button', { name: '변경 항목 0' });
    await expect(add).toHaveAttribute('aria-pressed', 'true');
    await chg.click();
    await expect(chg).toHaveAttribute('aria-pressed', 'true');
    // 변경 보기: 변경 항목이 없으니 편집 행이 없고, 신규 행(입력 값 ‘격자추가’)은 표에서 빠짐 — 입력 값으로 확인(textContent에는 값이 없다)
    const values = () => page.locator('#gb .gi').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    await expect.poll(values).not.toContain('격자추가');
    await expect(page.locator('#gb tr.gr')).toHaveCount(0);
    await add.click();
    await expect(add).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(values).toContain('격자추가');
    expect(await cellValue(page, 0, '단어명')).toBe('격자추가');
  });

  test('[BH-dict-grid-083] [다시 불러오기] — 반영하지 않은 고침을 버리고 바구니를 다시 읽음 + [실행 취소]', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await writeWord(page, 0, '격자다시', 'QGDS');
    await sendBtn(page).click();
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await setCell(page, 0, '영문명', '고친 값');
    await page.locator('#b-bk-reload').click();
    await expect(toast(page, '바구니를 다시 불러왔습니다 — 반영하지 않은 표의 고침은 버렸습니다')).toBeVisible();
    expect(await cellValue(page, 0, '영문명')).toBe('Grid Word');
    await page.locator('#toasts').getByRole('button', { name: '실행 취소' }).click();
    await expect.poll(() => cellValue(page, 0, '영문명')).toBe('고친 값');
  });

  test('[BH-dict-grid-084] [바구니에 반영] — 고친 행은 바꾸고 새로 쓴 행은 더함, 알림 + [바구니 열기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    // 바구니에 세 건: 고칠 것 · 지울 것 · 오류로 만들 것
    await writeWord(page, 0, '격자고침', 'QGGC');
    await writeWord(page, 1, '격자뺌', 'QGBB');
    await writeWord(page, 2, '격자오류', 'QGOR');
    await sendBtn(page).click();
    await expect(page.locator('#bk-n')).toHaveText('3');
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await setCell(page, await rowByName(page, '격자고침'), '영문명', 'Reflected'); // 고침
    await rowOf(page, await rowByName(page, '격자뺌')).getByRole('button', { name: /행 삭제/ }).click(); // 뺌
    const errRow = await rowByName(page, '격자오류');
    await setCell(page, errRow, '단어명', '격자!@'); // 오류 → 바구니 원래 내용 유지
    await expect(statusOf(page, errRow)).toHaveText(/^오류 \d+$/);
    await page.locator('#b-add1').click(); // 표에 새로 쓴 행은 더함
    await writeWord(page, (await rowsOf(page).count()) - 1, '격자새로', 'QGSR');
    await sendBtn(page).click();
    await expect(toast(page, /^바구니에 반영했습니다 — 고침 1 · 새로 1 · 뺌 1 · 오류 1행은 바구니의 원래 내용 유지/)).toBeVisible();
    // 동작이 붙은 알림은 12초 남아 앞 [담기] 알림의 [바구니 열기]도 있을 수 있다 — 이번 반영 알림 글로 좁혀 그 안의 버튼만 본다
    const reflectToast = page.locator('#toasts .toast').filter({ hasText: '바구니에 반영했습니다 — 고침 1 · 새로 1 · 뺌 1' });
    await expect(reflectToast).toHaveCount(1);
    await expect(reflectToast.getByRole('button', { name: '바구니 열기' })).toBeVisible();
    await expect(page.locator('#bk-n')).toHaveText('3');
    // 이번 반영 알림의 [바구니 열기] → 사전 화면 바구니(목업 890: dictionary.html?basket=1)
    await reflectToast.getByRole('button', { name: '바구니 열기' }).click();
    await expect(page).toHaveURL(/\/dictionary\?basket=1/);
    // 바구니를 다시 열어 항목별 확인
    await page.goto('/dict-grid?mode=basket');
    await page.waitForLoadState('networkidle');
    await goTab(page, '단어');
    const names = await page.locator('#gb tr.gr').evaluateAll((trs) => trs.map((tr) => (tr.querySelector('.gi') as HTMLInputElement | null)?.value ?? ''));
    expect([...names].sort()).toEqual(['격자고침', '격자새로', '격자오류'].sort()); // 뺀 ‘격자뺌’ 없음
    expect(await cellValue(page, await rowByName(page, '격자고침'), '영문명')).toBe('Reflected'); // 저장된 고침
    expect(await cellValue(page, await rowByName(page, '격자오류'), '영문약어명')).toBe('QGOR'); // 오류 행은 원래 내용 그대로
    expect(await cellValue(page, await rowByName(page, '격자새로'), '영문약어명')).toBe('QGSR');
  });

  test('[BH-dict-grid-085] 바구니에 담긴 새 도메인 — 도메인 목록에 ‘(바구니)’, 용어 검사에서 있는 것으로 봄', async ({ page, accountAuth }) => {
    await open(page, accountAuth);
    await goTab(page, '도메인');
    // 시드의 사용 분류 ‘번호’로 새 도메인(번호V77 — 시드에 없는 길이)을 만들어 담는다(목업 237 · 1219 ~ 1229: 분류가 있어야 담김)
    const domName = '번호V77';
    await setCell(page, 0, '도메인분류', '번호');
    await page.keyboard.press('Tab');
    await setCell(page, 0, '타입', 'V');
    await setCell(page, 0, '길이', '77');
    await expect.poll(() => cellValue(page, 0, '도메인명')).toBe(domName);
    await expect(statusOf(page, 0)).toHaveText(/^(정상|경고 \d+)$/);
    await sendBtn(page).click();
    await expect(statusOf(page, 0)).toHaveText('담김');
    await page.locator('#b-clear').click(); // 작성 표를 비워도 바구니 도메인은 남음
    await goTab(page, '단어');
    await writeWord(page, 0, '갑을', 'QAB');
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을번호');
    const dom = await cell(page, 0, '도메인');
    const listId = await dom.getAttribute('list');
    expect(listId).toBeTruthy();
    const opts = await page.locator(`datalist#${listId} option`).evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: `${(o as HTMLOptionElement).label} ${o.textContent ?? ''}` })));
    const mine = opts.filter((o) => o.v === domName);
    expect(mine, JSON.stringify(opts.slice(0, 5))).toHaveLength(1);
    expect(mine[0]!.t).toContain('바구니'); // ‘(바구니)’ 표시
    await dom.fill(domName);
    await page.keyboard.press('Tab');
    await expect(dom).toHaveValue(domName);
    const anl = rowOf(page, 0).locator('xpath=following-sibling::tr[1]');
    await expect(anl).not.toContainText('도메인이 비어 있음');
    await expect(anl).not.toContainText(`도메인 ‘${domName}’이 사전에 없음`);
    await expect(statusOf(page, 0)).toHaveText(/^(정상|경고 \d+)$/); // 도메인 검사 통과
  });
});

test.describe('기존 항목 고치기', () => {
  test.beforeAll(async ({ baseURL }) => {
    test.setTimeout(180_000);
    await seedOrgItems(baseURL!);
  });

  test('[BH-dict-grid-064] 고치기 방식 — 찾기 칸 · 종류 거르기 · [고칠 항목 추가] · 안내 · 결과 표 머리, 탭을 바꾸면 종류 거르기도', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await expect(page.locator('#gbar')).toBeHidden();
    await expect(page.locator('#q')).toHaveAttribute('placeholder', '이름 · 영문약어명 · 초성 찾기');
    const kinds = (await page.locator('#qk option').allTextContents()).map((s) => s.trim());
    expect(kinds).toEqual(['전체 종류', '단어', '용어', '엔터티 용어', '도메인', '코드 · 코드값']);
    await expect(page.locator('#b-pick')).toContainText('고칠 항목 추가');
    await expect(page.locator('#esearch')).toContainText('기관 사전의 승인된 항목만 고칠 수 있습니다 — 신청 중 · 공통 · 삭제 보관 제외. 공통(행정표준) 코드는 원문이라 보기만 합니다.');
    const th = (await page.locator('#esearch thead th').allTextContents()).map((s) => s.trim()).filter(Boolean);
    expect(th).toEqual(['ID', '종류', '이름', '영문약어명', '사용처']);
    await goTab(page, '용어');
    await expect(page.locator('#qk')).toHaveValue('term');
  });

  test('[BH-dict-grid-065] 찾기 — 초성으로 이름을 찾고, 이미 넣은 항목은 ‘추가됨’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await page.locator('#q').fill('ㄱㅈㄱㄱ');
    const hit = resultRow(page, W1.name);
    await expect(hit).toHaveCount(1);
    await hit.getByRole('checkbox').check();
    await page.locator('#b-pick').click();
    await page.locator('#q').fill('격자 고객'); // 띄어쓰기 무시
    await expect(resultRow(page, W1.name)).toContainText('추가됨');
  });

  test('[BH-dict-grid-066] 결과가 50건을 넘으면 앞 50건과 안내, 없으면 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await page.locator('#q').fill('격자대량');
    // 결과 행(고르기 체크 칸이 있는 행) 50개 + 초과 안내 행 1개(목업 942 ~ 948 — 결과 표 안의 별도 행)
    await expect(page.locator('#eres tr').filter({ has: page.getByRole('checkbox') })).toHaveCount(50);
    const more = page.locator('#eres tr').filter({ hasNot: page.getByRole('checkbox') });
    await expect(more).toHaveCount(1);
    await expect(more).toHaveText(`${BULK}건 중 앞 50건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 좁히세요`);
    // 화면 낭독기에 건수(목업 liveCount — app.js 3882 #list-live)
    await expect(page.locator('#list-live')).toHaveText(`${BULK}건, 앞 50건 표시`);
    await page.locator('#q').fill('없는항목쀍쀍');
    await expect(page.locator('#eres tr').filter({ has: page.getByRole('checkbox') })).toHaveCount(0);
    await expect(page.locator('#eres')).toContainText(/고칠 수 있는 항목이 없습니다 \(신청 중 · 공통 · 삭제 보관 제외\)/);
    await expect(page.locator('#list-live')).toHaveText('0건');
  });

  test('[BH-dict-grid-067] 결과 행 체크 — [고칠 항목 추가 (n)], 0이면 흐림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await page.locator('#q').fill('격자');
    await expect(page.locator('#b-pick')).toBeDisabled();
    const r1 = resultRow(page, W1.name);
    const r2 = resultRow(page, W2.name);
    await r1.getByRole('checkbox').check();
    await r2.getByRole('checkbox').check();
    await expect(page.locator('#b-pick')).toHaveText(/고칠 항목 추가 \(2\)/);
    await r1.getByRole('checkbox').uncheck();
    await r2.getByRole('checkbox').uncheck();
    await expect(page.locator('#b-pick')).toBeDisabled();
  });

  test('[BH-dict-grid-068] [고칠 항목 추가] — 고칠 행으로 넣고 그 종류 탭으로, 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await goTab(page, '용어');
    await page.locator('#qk').selectOption('');
    await page.locator('#q').fill(W2.name);
    await resultRow(page, W2.name).getByRole('checkbox').check();
    await page.locator('#b-pick').click();
    await expect(toast(page, '1건을 고칠 행으로 넣었습니다 — 바꾼 칸만 변경 신청이 됩니다')).toBeVisible();
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'true');
    await expect(rowsOf(page)).toHaveCount(1);
    expect(await cellValue(page, 0, '단어명')).toBe(W2.name);
  });

  test('[BH-dict-grid-069] 고칠 행이 없을 때 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, '/dict-grid?mode=edit');
    await goTab(page, '단어');
    await expect(page.locator('#gb')).toContainText('위에서 검색해 고칠 단어를 고르고 [고칠 항목 추가]를 누르세요. 사전 화면의 여러 항목 선택에서도 넘어옵니다.');
  });

  test('[BH-dict-grid-070] 고칠 행 — 원래 값과 다른 칸은 ‘원래 값’ 설명, 상태 ‘정상 n칸’ / ‘변경 없음’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W2.name]}`);
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(statusOf(page, 0)).toHaveText('변경 없음');
    // 원래 값이 빈 칸(영문명 — 자료에서 비워 둠): 바꾸면 파란 변경 표시 + ‘원래 값: (빈 값)’(목업 40 td.cc.chg · 530)
    expect(await cellValue(page, 0, '영문명')).toBe('');
    await setCell(page, 0, '영문명', 'Changed Order');
    await expect(statusOf(page, 0)).toHaveText('정상 1칸');
    const eng = await td(page, 0, '영문명');
    const sh = await insetColor(eng);
    expect(sh, `box-shadow ${sh.raw}`).toMatchObject({ inset: true });
    expect(sh.b > sh.r && sh.b > sh.g, `파랑 계열 ${sh.raw}`).toBe(true);
    await expect(eng).toHaveAttribute('title', /^원래 값: \(빈 값\)/);
    // 원래 값이 있는 칸(영문약어명 W2.abbr)
    await setCell(page, 0, '영문약어명', 'QGJC');
    await expect(statusOf(page, 0)).toHaveText('정상 2칸');
    await expect(await td(page, 0, '영문약어명')).toHaveAttribute('title', new RegExp(`^원래 값: ${W2.abbr}`));
    // 원래 값으로 되돌리면 변경 표시가 없어지고 ‘변경 없음’
    await setCell(page, 0, '영문약어명', W2.abbr);
    await setCell(page, 0, '영문명', '');
    await expect(statusOf(page, 0)).toHaveText('변경 없음');
    await expect(eng).not.toHaveAttribute('title', /원래 값/);
  });

  test('[BH-dict-grid-071] 이름을 바꾸면 ‘과거 이름으로 남습니다 · 사용처 n곳 재검토’ 경고, 자기 이름과 겹침은 문제 아님', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W2.name]}`);
    await setCell(page, 0, '설명', '설명만 바꿈');
    await expect(statusOf(page, 0)).toHaveText('정상 1칸'); // 자기 이름 · 약어와의 겹침은 문제로 보지 않음
    await setCell(page, 0, '단어명', '격자주문서');
    await expect(page.locator('#gb')).toContainText(/과거 이름으로 남습니다 · 사용처 \d+곳 재검토/);
    await expect(statusOf(page, 0)).toHaveText(/경고 \d+/);
  });

  test('[BH-dict-grid-072] 단어 약어를 바꾸면 그 단어를 쓰는 용어 n건 안내와 ‘이전 → 이후’ 칩', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W1.name]}`);
    await setCell(page, 0, '영문약어명', 'QGKZ');
    await expect(page.locator('#gb')).toContainText('이 단어를 쓰는 용어 1건도 함께 바뀝니다 — 같은 신청에 자동으로 들어갑니다');
    // 그 용어의 칩 안에서 약어 이전 → 이후(목업 465 — 이름이 그대로면 용어명, 약어는 mono ‘이전 → 이후’)
    const chip = page.locator('#gb .wchip').filter({ hasText: TERM.name });
    await expect(chip).toHaveCount(1);
    await expect(chip.locator('.mono')).toHaveText(`${W1.abbr}_NO → QGKZ_NO`);
  });

  test('[BH-dict-grid-073] [× 목록에서 빼기] — 그 행이 고치기 목록에서 빠짐', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W1.name]},${ids[W2.name]}`);
    await expect(rowsOf(page)).toHaveCount(2);
    await rowOf(page, 0).getByRole('button', { name: '목록에서 빼기' }).click();
    await expect(rowsOf(page)).toHaveCount(1);
    expect(await cellValue(page, 0, '단어명')).toBe(W2.name);
  });

  test('[BH-dict-grid-074] ?ids= — 고칠 행으로 넣고 첫 항목 종류 탭, 고칠 수 없는 항목은 이유와 함께 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W1.name]},NOPE999`);
    await expect(page.locator('#crumb')).toHaveText('기관 사전 · 기존 항목 고치기');
    await expect(tabOf(page, '단어')).toHaveAttribute('aria-selected', 'true');
    await expect(rowsOf(page)).toHaveCount(1);
    expect(await cellValue(page, 0, '단어명')).toBe(W1.name);
    await expect(toast(page, '고칠 수 없는 항목은 넣지 않았습니다: NOPE999(없음)')).toBeVisible();
  });

  test('[BH-dict-grid-052] 고치기 표에서 행이 모자라면 남는 줄은 넣지 않고 안내', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W2.name]}`);
    await pasteInto(await cell(page, 0, '설명'), '첫 줄 설명\n둘째 줄 설명');
    await expect.poll(() => cellValue(page, 0, '설명')).toBe('첫 줄 설명');
    await expect(rowsOf(page)).toHaveCount(1);
    await expect(page.locator('#paste-t')).toContainText(/고칠 행이 모자라 넣지 못한 1행\(.+\) — 고칠 항목을 먼저 추가하세요/);
  });

  test('[BH-dict-grid-082] 변경 항목만 있는 바구니는 변경 항목 보기가 처음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, `/dict-grid?ids=${ids[W2.name]}`);
    await setCell(page, 0, '설명', '바구니 변경');
    await sendBtn(page).click();
    await page.locator('#mode').getByRole('button', { name: '바구니 열기' }).click();
    await expect(page.locator('#bview').getByRole('button', { name: '변경 항목 1' })).toHaveAttribute('aria-pressed', 'true');
  });
});
