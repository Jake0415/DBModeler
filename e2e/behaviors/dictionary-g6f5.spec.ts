// T-P3-G6F5 — 표준 사전 · 직접 등록(사전 표) 실제 화면 E2E 채우기: 단위 테스트만 · 테스트 없음이던 행.
// 기대 = 목업 docs/ux/mockups/dictionary.html · dict-grid.html + docs/impl/trace/behaviors/dictionary.json · dict-grid.json.
// 시험 자료는 API로만(신청 → 승인 · 검수 기준 저장). 파일 시작 · 끝에 worktree DB를 시드로 되돌린다(검수 기준 변경도 되돌아간다).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import type { Locator, Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { test } from '../fixtures/account-auth';
import { acct, apiLogin, basketRows, detailOf, expect, ok, requestDict, search, toastWith, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const A = { name: '육공오사가', abbr: 'YGSGA' };
const B = { name: '육공오사나', abbr: 'YGSNA' };
/** 쓰다가 사용 중지할 도메인 · 그 도메인을 쓰는 용어 */
const DOM = '번호V83';
const T = { name: `${A.name}${B.name}`, abbr: `${A.abbr}_${B.abbr}` };
let base = '';
/** 사전에 있는 1음절 단어(‘명’ · ‘자’ 제외) */
let one = '';

test.beforeAll(async () => {
  test.setTimeout(300_000);
  base = test.info().project.use.baseURL!;
  for (const w of ['층', '수', '값', '일', '량', '율', '액']) {
    if ((await search(base, w, '&kind=word')).some((f) => f.name === w)) {
      one = w;
      break;
    }
  }
  const word = (k: string, w: typeof A): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  await requestDict(base, 'G6F5 사전 단어', [word('a', A), word('b', B)]);
  await requestDict(base, 'G6F5 사전 도메인', [{ key: 'd', kind: 'domain', op: 'add', name: DOM, after: { dataType: 'VARCHAR2', length: 83 } }]);
  await requestDict(base, 'G6F5 사전 용어', [{ key: 't', kind: 'term', op: 'add', name: T.name, abbr: T.abbr, dom: DOM, parts: [A.name, B.name] }]);
  // 용어가 쓰는 도메인을 사용 중지 — 용어의 연관 탭에 ‘도메인이 사전에 없음’ 쪽 안내
  const d = (await search(base, DOM, '&kind=domain')).find((f) => f.name === DOM)!;
  await requestDict(base, 'G6F5 도메인 중지', [{ key: 'x', kind: 'domain', op: 'retire', name: DOM, abbr: d.abbr, itemId: d.id, itemVer: d.ver }]);
});

type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, url: string, id = 'tmod') {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
const panel = (page: Page) => page.getByRole('complementary', { name: '바구니 · 신청하기' });
const kindBtn = (page: Page, k: string) => panel(page).getByRole('group', { name: '새 항목 종류' }).getByRole('button', { name: k, exact: true });
type Policy = { ver: number; body: { fields: { word: { abbr: { max?: number | null } } } } };
async function policy(): Promise<Policy> {
  const c = await apiLogin(base, 'tmod');
  const p = await ok<Policy>(await c.get('/api/v1/rule-policy'), '검수 기준');
  await c.dispose();
  return p;
}

test('[BH-dictionary-018] 내려받기 메뉴 · ‘빈 양식’ — 기준본 기록 없이 종류 칩의 한 종류(전체면 용어) ‘KDA표준사전_용어_{시각}_빈양식.xlsx — 안내·용어·목록 시트’ 알림 · 파일 내려받음', async ({ page, accountAuth }) => {
  await open(page, accountAuth, '/dictionary');
  await page.locator('main').getByRole('button', { name: '내려받기' }).click();
  const dl = page.waitForEvent('download');
  await page.locator('#dl-menu [data-dl="blank"]').click();
  const f = await dl;
  // 파일 이름은 서버 내려받기 이름 규칙(KDA표준사전_<종류>_<시각>_빈양식.xlsx — dict-export 단위 시험과 같음, T-P4-010 목업 정정 F-1267 · 한 파일 한 종류)
  const name = f.suggestedFilename();
  expect(name, name).toMatch(/^KDA표준사전_용어_\d{8}-\d{4}_빈양식\.xlsx$/);
  const t = toastWith(page, `${name} — 안내·용어·목록 시트`);
  await expect(t).toBeVisible();
  await expect(t).not.toContainText('기준본');
});

test('[BH-dictionary-134][BH-dictionary-143][BH-dictionary-128] 단어 폼 — 영문약어명 옆 검수 기준(길이 · 허용 문자), 소문자는 대문자로 담음, 칸 규칙에 걸리면 첫 막는 문구 + 그 칸 포커스', async ({ page, accountAuth }) => {
  const pol = await policy();
  await open(page, accountAuth, '/dictionary?basket=1');
  await kindBtn(page, '단어').click();
  // 134 — 검수 기준의 길이 · 허용 문자
  const max = pol.body.fields.word.abbr.max;
  await expect(page.locator('#wd-lim')).toHaveText(new RegExp(`^${max ? `${max}자 이내` : '길이 제한 없음'} · \\S.*`));
  // 128 — 공백이 든 약어 → 첫 막는 규칙 문구로 알림 · 그 칸 포커스, 담지 않음
  const before = await basketRows(page).count();
  await page.locator('#wd-name').fill('육공오사다');
  await page.locator('#wd-abbr').fill('YG SD');
  await page.locator('#wd-eng').fill('Six Zero Five Word');
  await page.locator('#add-word').click();
  await expect(toastWith(page, /영문약어명에 공백/)).toBeVisible();
  await expect(page.locator('#wd-abbr')).toBeFocused();
  await expect(basketRows(page)).toHaveCount(before);
  // 143 — 소문자를 허용하지 않는 기준이면 대문자로 바꿔 담음
  await page.locator('#wd-abbr').fill('ygsd');
  await page.locator('#add-word').click();
  await expect(basketRows(page)).toHaveCount(before + 1);
  await expect(basketRows(page).filter({ hasText: '육공오사다' })).toContainText('YGSD');
  await expect(basketRows(page).filter({ hasText: '육공오사다' })).not.toContainText('ygsd');
});

test('[BH-dictionary-220][BH-dictionary-221] 새 용어 폼 — 1음절 분해 의심이면 후보를 고르지 않고 약어를 비움 · 도움말, 확인 전 담기 막음, 눌러 확인하면 결합 약어', async ({ page, accountAuth }) => {
  expect(one, '사전(공통표준)의 1음절 단어').toBeTruthy();
  await open(page, accountAuth, '/dictionary?basket=1');
  await kindBtn(page, '용어').click();
  await page.locator('#tm-name').fill(`${A.name}${one}`);
  const cands = page.locator('#tm-cands');
  await expect(cands).toContainText('? 의심 · 1음절', { timeout: 10_000 });
  // 220 — 고르지 않은 채 · 약어 비움 · 도움말
  await expect(cands.locator('.cand.on')).toHaveCount(0);
  await expect(cands.getByRole('radio', { name: '분해 결과' })).not.toBeChecked();
  await expect(page.locator('#tm-abbr')).toHaveValue('');
  await expect(page.locator('#tm-abbr-h')).toHaveText('1음절 분해 의심 — 자동으로 채우지 않습니다. 분해 결과가 맞으면 눌러 확인하고, 아니면 단어부터 신청하세요');
  // 221 — 확인 전 [바구니에 담기] → 오류 알림 · 담지 않음
  const before = await basketRows(page).count();
  await page.locator('#add-term').click();
  await expect(toastWith(page, '1음절 분해 의심 — 분해 결과를 눌러 확인한 뒤 담으세요(맞지 않으면 단어부터 신청)')).toBeVisible();
  await expect(basketRows(page)).toHaveCount(before);
  // 220 — 후보를 누르면 골라지고 결합 약어 · 도움말 ‘구성 단어 약어를 _로 결합 · n/30자’
  await cands.locator('.cand').click();
  await expect(cands.locator('.cand.on')).toHaveCount(1);
  const abbr = (await cands.locator('.cand .mono').innerText()).trim();
  expect(abbr.startsWith(`${A.abbr}_`)).toBe(true);
  await expect(page.locator('#tm-abbr')).toHaveValue(abbr);
  await expect(page.locator('#tm-abbr-h')).toHaveText(`구성 단어 약어를 _로 결합 · ${abbr.length}/30자`);
});

test('[BH-dictionary-089] 연관 탭 — 용어의 도메인이 사용 중지되어 사전에 없으면 ‘같은 이름의 도메인 후보: 없음 — 도메인부터 신청하세요’', async ({ page, accountAuth }) => {
  const t = (await search(base, T.name, '&kind=term')).find((f) => f.name === T.name)!;
  await open(page, accountAuth, `/dictionary?sel=${encodeURIComponent(`term/${t.id}`)}`);
  const d = detailOf(page);
  await d.getByRole('tab', { name: /^연관/ }).click();
  await expect(d).toContainText('재검토');
  await expect(d).toContainText('같은 이름의 도메인 후보: 없음 — 도메인부터 신청하세요');
});

test.describe('직접 등록(사전 표)', () => {
  const rowsOf = (page: Page) => page.locator('#gb tr.gr');
  async function colIndex(page: Page, label: string): Promise<number> {
    const all = (await page.locator('#gh th').allTextContents()).map((s) => s.trim());
    const i = all.indexOf(label);
    if (i < 0) throw new Error(`머리글 없음: ${label} — ${all.join(' | ')}`);
    return i;
  }
  const cell = async (page: Page, i: number, label: string): Promise<Locator> => rowsOf(page).nth(i).locator('td').nth(await colIndex(page, label)).locator('.gi');
  async function setCell(page: Page, i: number, label: string, value: string) {
    const c = await cell(page, i, label);
    if ((await c.evaluate((el) => el.tagName)) === 'SELECT') await c.selectOption(value);
    else await c.fill(value);
  }
  const tabOf = (page: Page, name: string) => page.locator('#ktabs [role="tab"]').filter({ hasText: new RegExp(`^\\s*\\d+\\s*${name}(\\s|$)`) });
  async function goTab(page: Page, name: string) {
    await tabOf(page, name).click();
    await expect(tabOf(page, name)).toHaveAttribute('aria-selected', 'true');
  }
  async function openGrid(page: Page, auth: Login) {
    await open(page, auth, '/dict-grid');
    await expect(page.getByRole('heading', { name: '직접 등록', level: 1 })).toBeVisible();
    // 첫 탭은 도메인분류(목업 fresh() — F-1325 · F-1236) — 확인한 뒤 단어 탭에서 시작한다
    await expect(page.locator('#ktabs [role="tab"][aria-selected="true"]')).toHaveAttribute('data-k', 'class');
    await goTab(page, '단어');
  }
  async function words(page: Page) {
    for (const [i, n, a] of [[0, '갑을', 'QAB'], [1, '병정', 'QCD']] as const) {
      await setCell(page, i, '단어명', n);
      await setCell(page, i, '영문약어명', a);
      await setCell(page, i, '영문명', 'Grid Word');
    }
  }

  test('[BH-dict-grid-024] 용어 탭 — 영문약어명이 단어 약어 조합과 다르면 ‘영문약어명은 단어 약어 조합 {조합}여야 함’(기준 수준 — 막힘) + 규칙 링크', async ({ page, accountAuth }) => {
    const sep = '_';
    await openGrid(page, accountAuth);
    await words(page);
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을병정');
    await setCell(page, 0, '영문약어명', 'WRONG');
    await page.keyboard.press('Tab');
    const msg = page.locator('#gb .msg').filter({ hasText: `영문약어명은 단어 약어 조합 QAB${sep}QCD여야 함` });
    await expect(msg).toBeVisible();
    // 기본 검수 기준의 수준 = 막힘(block) → 오류 문구
    await expect(msg).toHaveClass(/\ber\b/);
    const link = msg.getByRole('link', { name: '기준 보기' });
    await expect(link).toHaveAttribute('href', '/rules?sec=naming');
    await setCell(page, 0, '영문약어명', `QAB${sep}QCD`);
    await page.keyboard.press('Tab');
    await expect(page.locator('#gb')).not.toContainText('영문약어명은 단어 약어 조합');
  });

  test('[BH-dict-grid-025] 용어 탭 — 끝 단어가 형식단어가 아니면 ‘형식단어로 끝나지 않음(끝 단어 ‘병정’)’(경고), 단어 탭에서 형식단어 Y면 사라짐', async ({ page, accountAuth }) => {
    await openGrid(page, accountAuth);
    await words(page);
    await goTab(page, '용어');
    await setCell(page, 0, '용어명', '갑을병정');
    const msg = page.locator('#gb .msg').filter({ hasText: /형식단어로 끝나지 않음\(끝 단어 ['‘]병정['’]\)/ });
    await expect(msg).toBeVisible({ timeout: 10_000 });
    await expect(msg).toHaveClass(/\bwn\b/);
    await goTab(page, '단어');
    await setCell(page, 1, '형식단어', 'Y');
    await goTab(page, '용어');
    await expect(page.locator('#gb')).not.toContainText('형식단어로 끝나지 않음');
  });

  test('[BH-dict-grid-036] 영문약어명 · 영문 코드명 칸을 떠나면 — 소문자를 허용하지 않는 기준이면 대문자로', async ({ page, accountAuth }) => {
    await openGrid(page, accountAuth);
    const ab = await cell(page, 0, '영문약어명');
    await ab.fill('qab');
    await expect(ab).toHaveValue('qab');
    await page.keyboard.press('Tab');
    await expect(ab).toHaveValue('QAB');
    await goTab(page, '코드 · 코드값');
    const cd = await cell(page, 0, '영문 코드명');
    await cd.fill('cdx');
    await page.keyboard.press('Tab');
    await expect(cd).toHaveValue('CDX');
  });
});

test('[BH-dictionary-079] 상세 패널 — 공통 항목이 기관 검수 기준의 막는 규칙에 걸리면 머리에 ‘기관 기준 예외’ 배지 · 마우스를 올리면 걸린 규칙 문구', async ({ page, accountAuth }) => {
  test.setTimeout(180_000);
  // 단어 영문약어명 최대 2자로(DA 저장 — 영향 작업(worker) 뒤). 파일 끝에 DB를 시드로 되돌린다
  worker ??= await startImportWorker();
  const c = await apiLogin(base, 'tda');
  const cur = await ok<{ ver: number; body: Record<string, unknown> & Policy['body'] }>(await c.get('/api/v1/rule-policy'), '검수 기준');
  const body = structuredClone(cur.body);
  body.fields.word.abbr.max = 2;
  let imp = await ok<{ id: string; state: string }>(await c.post('/api/v1/rule-policy/impacts', { headers: { 'Idempotency-Key': randomUUID() }, data: { body } }), '영향 시작');
  for (let i = 0; i < 60 && imp.state !== 'done'; i++) {
    expect(imp.state, '영향 작업').not.toBe('failed');
    await new Promise((r) => setTimeout(r, 1_000));
    imp = await ok(await c.get(`/api/v1/rule-policy/impacts/${imp.id}`), '영향');
  }
  await ok(await c.put('/api/v1/rule-policy', { headers: { 'If-Match': String(cur.ver) }, data: { body, impactId: imp.id, ack: true } }), '저장');
  await c.dispose();
  const common = (await search(base, '', '&kind=word&src=common')).find((f) => (f.abbr ?? '').length > 2)!;
  expect(common, '약어가 2자를 넘는 공통 단어').toBeTruthy();
  await open(page, accountAuth, `/dictionary?sel=${encodeURIComponent(`word/${common.id}`)}`);
  const badge = detailOf(page).locator('.rp-head .badge', { hasText: '기관 기준 예외' });
  await expect(badge).toBeVisible({ timeout: 15_000 });
  await expect(badge).toHaveAttribute('title', /영문약어명/);
  // 기관 항목은 배지 없음(기관 항목은 막힘으로 판정 — 예외가 아님)
  const org = (await search(base, A.name, '&kind=word')).find((f) => f.name === A.name)!;
  await page.goto(`/dictionary?sel=${encodeURIComponent(`word/${org.id}`)}`);
  await expect(detailOf(page).locator('.rp-head')).toContainText(A.name);
  await expect(detailOf(page).locator('.rp-head .badge', { hasText: '기관 기준 예외' })).toHaveCount(0);
});
