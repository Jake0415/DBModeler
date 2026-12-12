// S-28 알림(T-P3-707, 역할 시나리오): 신청 → 결재선 알림 → 승인 → 다음 단계 · 신청자 알림 → 최종 승인 → 집계
// 계정: tmodin(모델러 — 신청) → tda(DA 승인) → town(기관 담당자 — 최종 승인). 관찰: tmod(결재선에 없는 모델러) · tview(조회만) · taud(감리 — 읽기 전용).
// 기대 근거: 목업 approvals.html 776 · 867 · 885 ~ 944(알림 문구) · 276 ~ 342(집계) · assets/app.js 3575(상단 내 차례 건수) · 3703 ~ 3718(알림 패널) ·
//   설계 §13.2(볼 수 없는 사람에게 보내지 않음) · D-106(집계는 볼 수 있는 문서만). 데이터는 화면 조작으로만, API는 확인(GET)에만.
// 화면마다 표시(window.__s28)를 남겨 ‘새로고침 없이’를 단언한다. 알림은 worker가 만든다 — 이 파일이 띄운다.
// 홈(home.html 내 결재 · 오늘 할 일)의 결재 숫자는 제품이 아직 없다(HomePage NotYet) — 상단 숫자와 결재함 집계만 본다.
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { approveInPanel, getDoc, openAs, requestWords } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker를 끈 뒤 DB 복원
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const LIVE = { timeout: 20_000 };
const WORD = { name: 'S28알림단어', abbr: 'XSNT', eng: 'Scenario Notify' };
const WHY = 'S-28 알림 시나리오 신청';
const WATCHERS = ['tmod', 'tview', 'taud'] as const;

interface Noti { id: string; title: string }
const notis = async (p: Page): Promise<{ items: Noti[]; unread: number }> => {
  const r = await p.request.get('/api/v1/notifications?limit=50');
  expect(r.status(), '알림 목록(확인용 GET)').toBe(200);
  return (await r.json()) as { items: Noti[]; unread: number };
};
const mark = (p: Page) => p.evaluate(() => void ((window as unknown as { __s28?: number }).__s28 = 1));
const expectNoReload = async (p: Page, who: string) =>
  expect(await p.evaluate(() => (window as unknown as { __s28?: number }).__s28), `${who} 화면을 새로고침하지 않음`).toBe(1);
const panel = (p: Page) => p.getByRole('dialog', { name: '알림', exact: true });
const item = (p: Page, text: string) => panel(p).locator('.ni').filter({ hasText: text });
async function expectBell(p: Page, n: number, who: string): Promise<void> {
  await expect(p.locator('#btn-bell'), `${who} 종 숫자`).toHaveAttribute('aria-label', `알림 ${n}건`, LIVE);
  await expect(p.locator('#btn-bell .dot')).toHaveCount(n ? 1 : 0);
  if (n) await expect(p.locator('#btn-bell .dot')).toHaveText(String(n));
}
async function expectTop(p: Page, n: number, who: string): Promise<void> {
  const a = p.locator('#tm-appr');
  await expect(a, `${who} 상단 ‘결재함’ 내 차례 숫자`).toHaveAttribute('aria-label', n ? `결재함 내 차례 ${n}건` : '결재함', LIVE);
  await expect(a.locator('.tcount')).toHaveCount(n ? 1 : 0);
  if (n) await expect(a.locator('.tcount')).toHaveText(String(n));
}
async function openBell(p: Page): Promise<void> {
  await p.locator('#btn-bell').click();
  await expect(panel(p)).toBeVisible();
}

/* ── 결재함 › 집계 화면의 숫자(화면 글에서 읽음) ── */
interface Agg { da: number; final: number; live: number; done: number }
const waitRow = (p: Page, step: string) => p.getByRole('region', { name: '진행 중 — 어디서 기다리나' }).getByRole('row').filter({ hasText: step });
const noDocs = (p: Page) => p.locator('#stats').getByText('문서가 없습니다. 기간을 넓혀 보세요.');
async function readAgg(p: Page): Promise<Agg> {
  // 문서가 하나도 없으면 표 대신 빈 문구(BH-approvals-142) — 모두 0
  if (await noDocs(p).isVisible()) return { da: 0, final: 0, live: 0, done: 0 };
  const num = async (step: string) => Number(await waitRow(p, step).getByRole('cell').nth(2).textContent());
  const mix = (await p.getByRole('region', { name: '상태 분포' }).getByRole('img').getAttribute('aria-label')) ?? '';
  const m = /진행 중 (\d+)건, 완료 (\d+)건/.exec(mix);
  return { da: await num('DA 승인 대기'), final: await num('최종 승인 대기'), live: Number(m?.[1]), done: Number(m?.[2]) };
}
const expectAgg = (p: Page, want: Agg, when: string) => expect.poll(() => readAgg(p), { ...LIVE, message: `${when} — 열어 둔 집계 화면` }).toEqual(want);

test.describe.serial('S-28 알림 — 신청 → 결재선 알림 → 승인 → 집계', () => {
  test.setTimeout(120_000);
  let req: Page, da: Page, own: Page, agg: Page;
  const watch = new Map<string, Page>();
  const base: Record<string, number> = {};
  let top0 = { da: 0, own: 0 };
  let agg0: Agg;
  let doc = '';

  test.beforeAll('worker 띄우기', async () => {
    test.setTimeout(120_000);
    worker = await startImportWorker();
  });
  test.afterAll(async () => {
    for (const p of [req, da, own, ...watch.values()]) await p?.context().close();
  });

  /** 결재선에 없는 사람 — 종 숫자 그대로 · 목록에 이 문서가 없음. 같은 사건의 알림이 결재선 사람에게 도착한 것을 본 뒤에만 부른다(한 트랜잭션에서 만든다) */
  async function expectWatchersQuiet(when: string): Promise<void> {
    for (const [id, p] of watch) {
      expect((await notis(p)).items.filter((x) => x.title.includes(doc)), `${when} — ${id}에게 알림 없음`).toEqual([]);
      await expectBell(p, base[id]!, id);
      await expectNoReload(p, id);
    }
  }
  const topN = async (p: Page): Promise<number> => {
    const r = await p.request.get('/api/v1/approvals?box=queue&limit=100');
    expect(r.status()).toBe(200);
    return ((await r.json()) as { items: Array<{ myTurn: boolean }> }).items.filter((x) => x.myTurn).length;
  };

  test('0. 여섯 계정 로그인 · 시작 숫자 · 집계 화면을 열어 둔다', async ({ browser, baseURL }) => {
    req = await openAs(browser, baseURL, 'tmodin');
    da = await openAs(browser, baseURL, 'tda');
    own = await openAs(browser, baseURL, 'town');
    for (const id of WATCHERS) watch.set(id, await openAs(browser, baseURL, id));
    for (const [id, p] of [['tmodin', req], ['tda', da], ['town', own], ...watch] as Array<[string, Page]>) {
      base[id] = (await notis(p)).unread;
      await expectBell(p, base[id]!, id);
      await mark(p);
    }
    top0 = { da: await topN(da), own: await topN(own) };
    await expectTop(da, top0.da, 'tda');
    await expectTop(own, top0.own, 'town');
    agg = await da.context().newPage();
    await agg.goto('/approvals?box=stats');
    await expect(waitRow(agg, 'DA 승인 대기').or(noDocs(agg))).toBeVisible();
    agg0 = await readAgg(agg);
    await mark(agg);
  });

  test('[S-28][BH-_shell-008][BH-_shell-030] 1. tmodin 신청 → tda 화면에 새로고침 없이 알림 · 종 숫자 · 상단 내 차례 +1, 집계 DA 대기 +1 · 최종 담당 · 관찰자에게는 없음', async () => {
    doc = await requestWords(req, [WORD], WHY);
    await mark(req);
    expect((await getDoc(req, doc)).doc, '결재선 DA → 최종').toMatchObject({ step: 'da', line: { steps: ['da', 'final'] } });
    await expectBell(da, base.tda! + 1, 'tda');
    await expectTop(da, top0.da + 1, 'tda');
    await expectNoReload(da, 'tda');
    await openBell(da);
    await expect(item(da, `${doc} 사전 신청 — DA 승인 차례`)).toHaveClass(/unread/);
    await expectAgg(agg, { ...agg0, da: agg0.da + 1, live: agg0.live + 1 }, '신청 뒤');
    await expectNoReload(agg, '집계');
    // 아직 차례가 아닌 최종 담당 · 신청한 본인
    expect((await notis(own)).items.filter((x) => x.title.includes(doc)), 'town — 아직 차례가 아님').toEqual([]);
    await expectBell(own, base.town!, 'town');
    await expectTop(own, top0.own, 'town');
    await expectBell(req, base.tmodin!, 'tmodin');
    await expectWatchersQuiet('신청 뒤');
  });

  test('[S-28][BH-_shell-034] 2. tda 알림을 눌러 그 문서로 → 승인 → town에게 최종 승인 차례 · tmodin에게 결과 알림, 숫자가 옮겨 감', async () => {
    await item(da, `${doc} 사전 신청 — DA 승인 차례`).click();
    await expect(da).toHaveURL(/\/approvals\?/);
    await expect(da.getByRole('complementary', { name: '결재 문서' })).toContainText(doc);
    await expectBell(da, base.tda!, 'tda');
    expect((await approveInPanel(da, doc)).status(), 'DA 승인').toBe(200);
    await expectBell(own, base.town! + 1, 'town');
    await expectTop(own, top0.own + 1, 'town');
    await expectTop(da, top0.da, 'tda');
    await openBell(own);
    await expect(item(own, `${doc}. 최종 승인 차례`)).toHaveClass(/unread/);
    await expectBell(req, base.tmodin! + 1, 'tmodin');
    await openBell(req);
    await expect(item(req, `${doc} DA 승인됨. 최종 승인 대기`)).toHaveClass(/unread/);
    await req.keyboard.press('Escape');
    await expectAgg(agg, { ...agg0, final: agg0.final + 1, live: agg0.live + 1 }, 'DA 승인 뒤');
    for (const [p, who] of [[own, 'town'], [req, 'tmodin'], [da, 'tda'], [agg, '집계']] as const) await expectNoReload(p, who);
    await expectWatchersQuiet('DA 승인 뒤');
  });

  test('[S-28] 3. town 알림을 눌러 그 문서로 → 최종 승인 → tmodin에게 반영 알림 · 집계 완료 +1 · 관찰자에게는 끝까지 없음', async () => {
    await item(own, `${doc}. 최종 승인 차례`).click();
    await expect(own.getByRole('complementary', { name: '결재 문서' })).toContainText(doc);
    await expectBell(own, base.town!, 'town');
    expect((await approveInPanel(own, doc)).status(), '최종 승인').toBe(200);
    await expectBell(req, base.tmodin! + 2, 'tmodin');
    await expectTop(own, top0.own, 'town');
    await expectAgg(agg, { ...agg0, done: agg0.done + 1 }, '최종 승인 뒤');
    await openBell(req);
    const done = item(req, `${doc} 반영됨 — 반영 1`);
    await expect(done).toHaveClass(/unread/);
    // 최신이 위
    await expect(panel(req).locator('.ni .t').first()).toContainText(`${doc} 반영됨`);
    for (const [p, who] of [[own, 'town'], [req, 'tmodin'], [agg, '집계']] as const) await expectNoReload(p, who);
    await done.click();
    await expect(req.getByRole('complementary', { name: '결재 문서' })).toContainText(doc);
    await expectBell(req, base.tmodin! + 1, 'tmodin');
    expect((await getDoc(req, doc)).doc?.step).toBe('done');
    // 중간 · 끝 결과는 신청자만 — DA에게 더 온 것이 없다
    expect((await notis(da)).items.filter((x) => x.title.includes(doc)).map((x) => x.title), 'tda는 차례 알림 하나뿐').toEqual([`${doc} 사전 신청 — DA 승인 차례`]);
    await expectWatchersQuiet('최종 승인 뒤');
  });
});
