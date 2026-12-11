// T-P3-708 전체 검색 창(Ctrl+K) E2E — BH-_shell-021 ~ 026.
// 기대 = docs/impl/trace/behaviors/_shell.json 문장 + 목업 docs/ux/mockups/assets/app.js gsearchOpen(2966 ~ 2995줄). 주소는 제품 경로.
// 시험 자료는 API로만 만든다(DB 직접 쓰기 없음): 단어 = 신청 → 승인 → 반영, 결재 문서 = 신청만, 모델 = 엑셀 정의서 가져오기. 검색어 ‘결재함’은 화면 이름이기도 해 네 묶음에 모두 걸린다.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { apiLogin, importModel, makeSystem, pageAs, requestDict, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
// afterAll은 등록 순서대로 — 프로세스 종료를 DB 복원보다 먼저
test.afterAll('worker · collab 끄기', async () => {
  try {
    stopImportWorker(worker);
  } finally {
    worker = null;
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();
test.beforeEach(() => test.setTimeout(120_000));

const K = '결재함';
const base = () => test.info().project.use.baseURL!;
let area = '';
let docs: Doc[] = [];

test.beforeAll('준비 — 단어 · 결재 문서 · 모델', async () => {
  test.setTimeout(300_000);
  expect(collabEnvProblem()).toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const names = [`새${K}`, ...[...'가나다라마바사'].map((c) => `${K}${c}`), K];
  await requestDict(base(), '단어 준비', names.map((name, i) => ({ key: `w${i}`, kind: 'word' as const, op: 'add' as const, name, abbr: `QGS${'ABCDEFGHI'[i]}` })));
  for (let i = 1; i <= 6; i++) docs.push(await requestDict(base(), `${K} 시험 ${i}`, [{ key: 'd', kind: 'word', op: 'add', name: `문서시험${'가나다라마바'[i - 1]}`, abbr: `QGD${'ABCDEF'[i - 1]}` }], 'none'));
  await makeSystem(base(), 'ERP', '통합ERP');
  area = await importModel(base(), 'ERP', '검색영역', Array.from({ length: 9 }, (_, i) => ({ table_name: 'QGS_BOX', table_logical_name: `${K}상자`, column_name: `QGS_COL${i}`, column_logical_name: `${K}속성${i}`, data_type: 'VARCHAR2(20)' })));
  // 판정 투영이 지어져야 모델 묶음에 나온다
  const api = await apiLogin(base(), 'tda');
  await expect
    .poll(async () => ((await (await api.get(`/api/v1/search?q=${encodeURIComponent(`${K}속성`)}`)).json()) as { models: { items: unknown[] } }).models.items.length, { timeout: 60_000 })
    .toBe(8);
  await api.dispose();
});

const dlg = (p: Page) => p.getByRole('dialog', { name: '전체 검색' });
const box = (p: Page) => dlg(p).getByRole('searchbox', { name: '검색어' });
const opts = (p: Page) => dlg(p).getByRole('option');
async function openSearch(p: Page): Promise<void> {
  await p.locator('#gsearch').click();
  await expect(box(p)).toBeFocused();
}
/** 묶음 이름 → 그 아래 줄들 */
const grouped = (p: Page) =>
  dlg(p).locator('#gs-list').evaluate((el) => {
    const out: Array<[string, string[]]> = [];
    for (const c of el.children) {
      if (c.classList.contains('gs-g')) out.push([c.textContent!, []]);
      else if (c.classList.contains('gs-it')) out[out.length - 1]![1].push(c.querySelector('span')!.textContent!);
    }
    return out;
  });
const settled = async (p: Page) => expect(dlg(p).locator('#gs-list')).toHaveAttribute('aria-busy', 'false');

test('[BH-_shell-021][BH-_shell-024][BH-_shell-026] 빈 검색어 안내 · 결과 없음 · Esc와 바깥 클릭으로 닫고 검색 단추로 초점', async ({ browser }) => {
  const p = await pageAs(browser, base(), 'tda');
  await openSearch(p);
  await expect(dlg(p).locator('.gs-empty')).toHaveText('검색어를 입력하세요. 최근 연 화면·문서는 여기에 보입니다(실제 제품).');
  await box(p).fill('없는말임');
  await expect(dlg(p).locator('.gs-empty')).toHaveText('‘없는말임’ 결과가 없습니다. 사전에 없는 단어면 모델에서 후보 등록을 하세요.');
  await p.keyboard.press('Escape');
  await expect(dlg(p)).toHaveCount(0);
  await expect(p.locator('#gsearch')).toBeFocused();
  await p.keyboard.press('Control+k');
  await expect(box(p)).toHaveValue('');
  // 창 안을 눌러도 닫히지 않고, 창 바깥(가림막)을 누르면 닫힌다
  await dlg(p).locator('.gs-foot').click();
  await expect(dlg(p)).toBeVisible();
  await p.mouse.click(40, 900);
  await expect(dlg(p)).toHaveCount(0);
  await expect(p.locator('#gsearch')).toBeFocused();
  await p.context().close();
});

test('[BH-_shell-022] 네 묶음의 순서 · 최대 수 · 사전 순위 · 첫 결과 선택, 볼 수 없는 문서는 나오지 않음', async ({ browser }) => {
  const p = await pageAs(browser, base(), 'tda');
  await openSearch(p);
  await box(p).fill(K);
  await settled(p);
  await expect.poll(async () => (await grouped(p)).map(([g, xs]) => [g, xs.length])).toEqual([['표준 사전', 6], ['결재 문서', 5], ['모델', 8], ['화면', 1]]);
  const g = new Map(await grouped(p));
  // 정확 일치 → 앞부분 일치(‘새결재함’은 나머지라 6건 밖)
  expect(g.get('표준 사전')![0]).toBe(`${K} QGSI`);
  for (const t of g.get('표준 사전')!) expect(t.startsWith(K)).toBe(true);
  for (const t of g.get('결재 문서')!) expect(t).toMatch(/^REQ-\S+ 결재함 시험 \d$/);
  expect(g.get('모델')![0]).toBe(`${K}상자 QGS_BOX`);
  expect(g.get('모델')![1]).toBe(`${K}상자.${K}속성0`);
  expect(g.get('화면')).toEqual(['결재함']);
  await expect(opts(p).first()).toHaveAttribute('aria-selected', 'true');
  await expect(dlg(p).locator('[aria-selected="true"]')).toHaveCount(1);
  // 나머지(포함) 일치도 찾는다
  await box(p).fill(`새${K}`);
  await expect.poll(async () => new Map(await grouped(p)).get('표준 사전')).toEqual([`새${K} QGSA`]);
  // 화면 최대 4
  await box(p).fill('SC-');
  await expect.poll(async () => new Map(await grouped(p)).get('화면')?.length).toBe(4);
  await p.context().close();

  const v = await pageAs(browser, base(), 'tview');
  await openSearch(v);
  await box(v).fill(K);
  await settled(v);
  await expect.poll(async () => (await grouped(v)).map(([x]) => x)).toEqual(['표준 사전', '모델', '화면']);
  await v.context().close();
});

test('[BH-_shell-025] ↑ ↓ 선택 이동 · Enter로 사전 · 문서 · 모델 · 화면 주소로', async ({ browser }) => {
  const p = await pageAs(browser, base(), 'tda');
  const find = async (q: string, group: string) => {
    await p.locator('#gsearch').click();
    await box(p).fill(q);
    await settled(p);
    await expect.poll(async () => new Map(await grouped(p)).has(group)).toBe(true);
  };
  await find(K, '화면');
  const on = () => opts(p).evaluateAll((xs) => xs.findIndex((x) => x.getAttribute('aria-selected') === 'true'));
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('ArrowDown');
  expect(await on()).toBe(2);
  await p.keyboard.press('ArrowUp');
  expect(await on()).toBe(1);
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL((u) => u.pathname === '/dictionary' && u.searchParams.get('q') === K && u.searchParams.get('sel')!.startsWith('word/'));
  await expect(dlg(p)).toHaveCount(0);

  const d = docs[0]!.id;
  await find(d, '결재 문서');
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL((u) => u.pathname === '/approvals' && [u.searchParams.get('doc'), u.searchParams.get('sel')].includes(d));
  await expect(p.getByRole('complementary', { name: '결재 문서' })).toContainText(d);

  await find('DDL 출력', '화면');
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL((u) => u.pathname === '/ddl');

  await find('QGS_BOX', '모델');
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area && !!u.searchParams.get('focus'));
  await p.context().close();
});

test('모델에 서버 저장 전 편집이 있으면 나가기 길(브라우저 보관)을 지나 이동한다', async ({ browser }) => {
  const p = await pageAs(browser, base(), 'tmod');
  const net = { off: false, routes: [] as Array<{ ws: WebSocketRoute; srv: WebSocketRoute }> };
  await p.context().routeWebSocket(/\/collab/, (ws) => {
    if (net.off) return void ws.close({ code: 1000, reason: '끊김' }).catch(() => undefined);
    net.routes.push({ ws, srv: ws.connectToServer() });
  });
  await openSearch(p);
  await box(p).fill('QGS_BOX');
  await settled(p);
  await expect(opts(p).first()).toContainText('QGS_BOX');
  await p.keyboard.press('Enter');
  await p.locator('#rp').getByRole('tab', { name: '엔터티' }).click();
  await expect(p.locator('#savest')).toHaveText(/저장됨/, { timeout: 20_000 });
  net.off = true;
  for (const x of net.routes.splice(0)) {
    await x.srv.close({ code: 1000, reason: '끊김' }).catch(() => undefined);
    await x.ws.close({ code: 1000, reason: '끊김' }).catch(() => undefined);
  }
  await p.locator('#ent-desc').fill('저장되지 않은 정의');
  await p.locator('#ent-desc').blur();
  await expect(p.locator('#savest')).toHaveText(/^브라우저에 보관됨/, { timeout: 20_000 });
  await p.locator('#gsearch').click();
  await box(p).fill('마이페이지');
  await expect(opts(p)).toHaveCount(1);
  await p.keyboard.press('Enter');
  await expect(p).toHaveURL((u) => u.pathname === '/mypage');
  await expect(p.locator('#toasts .toast').filter({ hasText: /서버에 저장되지 않은 편집 \d+건을 이 브라우저에 보관했습니다/ }).first()).toBeVisible();
  await p.context().close();
});
