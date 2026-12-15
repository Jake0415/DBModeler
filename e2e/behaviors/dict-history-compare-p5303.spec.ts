// 사전 변경 내역 — 기준 시각 비교 E2E(T-P5-303 · SC-16 W2 · D-159 ⑪) — 목업 docs/ux/mockups/dict-history.html openCmp · assets/w2.js w2Dlg
//   + docs/impl/trace/behaviors/dict-history.json BH-dict-history-013 · 023 ~ 027 · docs/ux/33-w2-mockup.md §2 · §3-4 · §3-5.
// - 실제 API · 실제 DB. 파일 시작에 시드 TEMPLATE에서 DB를 다시 만든다(resetScenarioBeforeAll).
// - 자료는 API로만 만든다(DB 직접 넣기 없음): tmod 신청 → 결재선 승인 → 반영(e2e/fixtures/dict-changes-data applyRequest · seedChanges), 공표는 publicationsCreate(tda).
// - 순서가 있다(serial): 반영 없음(빈 결과) → 단어 둘 추가 → 1차 공표 → 공표 뒤 변경 · 사용 중지 + 표지 자료(추가 · 추가 후 사용 중지) → 비교 · 주소 · 내려받기.
// - 기대와 구현이 다르면 실패로 둔다(skip · fixme 없음).
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { apiAs, applyRequest, seedChanges } from '../fixtures/dict-changes-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const M = 'E2E303';
const GA = { name: `${M}가`, abbr: 'QZYA' };
const NA = { name: `${M}나`, abbr: 'QZYB' };
const ORDER = '앞 시점(A)이 뒤 시점(B)보다 늦거나 같습니다 — 시점을 바꾸세요';
const NONE = '두 시점 사이에 반영된 변경이 없습니다';
let doc = { add: '', chg: '' };

type Login = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await page.context().clearCookies();
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}
async function json<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  if (!r.ok()) throw new Error(`${what} 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}
/** 반영된 단어의 항목 ID(변경 내역 API — 전체 기간) */
async function itemIdOf(baseURL: string, name: string): Promise<string> {
  const ctx = await apiAs(baseURL, 'tda');
  try {
    const p = await json<{ items: Array<{ item: string; itemId: string | null; act: string }> }>(await ctx.get(`/api/v1/dictionary/changes?per=all&q=${encodeURIComponent(name)}&limit=50`), '변경 내역');
    const id = p.items.find((x) => x.item === name && x.act === 'add')?.itemId;
    if (!id) throw new Error(`반영된 항목 ID 없음: ${name}`);
    return id;
  } finally {
    await ctx.dispose();
  }
}

const dlg = (page: Page) => page.getByRole('dialog', { name: '기준 시각 비교' });
const selA = (page: Page) => dlg(page).getByLabel('시점 A (앞)');
const selB = (page: Page) => dlg(page).getByLabel('시점 B (뒤)');
const xls = (page: Page) => dlg(page).getByRole('button', { name: '비교 결과 내려받기' });
const sum = (page: Page) => dlg(page).locator('#cmp-sum');
const bodyRows = (page: Page) => dlg(page).locator('tbody tr');
const rowOf = (page: Page, name: string) => bodyRows(page).filter({ has: page.locator('td:first-child b', { hasText: new RegExp(`^${name}$`) }) });
const cmpParam = (page: Page) => new URL(page.url()).searchParams.get('cmp');

test.describe('[SC-16] 기준 시각 비교(W2)', () => {
  test('[SC-16][BH-dict-history-013][BH-dict-history-023][BH-dict-history-027] 반영 전 — [기준 시각 비교]가 [영구 삭제 로그] · [내려받기] 앞, 창의 시점 목록 · 기본값(공표 전이면 처음 → 지금) · 빈 결과면 내려받기 흐리게', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    const ids = await page.locator('.page-header .actions > *').evaluateAll((els) => els.map((e) => e.id));
    expect(ids.slice(0, 3)).toEqual(['b-cmp', 'b-purge', 'b-xls']);
    await page.getByRole('button', { name: '기준 시각 비교' }).click();
    await expect(dlg(page)).toBeVisible();
    await expect(selA(page)).toBeFocused();
    await expect(selA(page).locator('option')).toHaveText(['처음(기록 시작)', '30일 전', '7일 전', '지금']);
    await expect(selA(page)).toHaveValue('start');
    await expect(selB(page)).toHaveValue('now');
    await expect(dlg(page).locator('tbody')).toHaveText(NONE);
    await expect(sum(page)).toHaveText('0개 항목 · 추가 0 · 추가 후 사용 중지 0 · 변경 0 · 사용 중지 0 · 삭제 보관 0 · 처음(기록 시작) → 지금');
    await expect(xls(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(xls(page)).toHaveAttribute('title', '내려받을 변경이 없습니다');
    await xls(page).click({ force: true }); // aria-disabled — Playwright는 사용 불가로 보고 기다린다(사람이 누르는 것과 같게)
    await expect(dlg(page).getByRole('status')).toHaveText('내려받을 변경이 없습니다');
    await expect.poll(() => cmpParam(page)).toBe('start~now');
  });

  test('자료 — 단어 둘 추가(결재 반영) → 1차 공표 → 가 변경 · 나 사용 중지 + 표지 자료(고객 추가 · 변경, 주문 추가 · 사용 중지)', async ({ baseURL }) => {
    test.setTimeout(240_000);
    doc.add = await applyRequest(baseURL!, `${M} 추가`, [
      { key: 'a', kind: 'word', op: 'add', name: GA.name, abbr: GA.abbr },
      { key: 'b', kind: 'word', op: 'add', name: NA.name, abbr: NA.abbr },
    ]);
    const da = await apiAs(baseURL!, 'tda');
    try {
      const st = await json<{ round: number; pending: { targetHash: string; changes: number } }>(await da.get('/api/v1/publication-state'), '공표 상태');
      expect(st.round).toBe(0);
      const pub = await da.post('/api/v1/publications', {
        headers: { 'Idempotency-Key': randomUUID(), 'If-Match': String(st.round), 'X-NeoDB-Actor': 'tda' },
        data: { why: `${M} 시점 비교 시험 공표`, targetHash: st.pending.targetHash },
      });
      expect(pub.status(), await pub.text()).toBeLessThan(300);
    } finally {
      await da.dispose();
    }
    const ga = await itemIdOf(baseURL!, GA.name);
    const na = await itemIdOf(baseURL!, NA.name);
    doc.chg = await applyRequest(baseURL!, `${M} 변경`, [
      { key: 'c', kind: 'word', op: 'change', name: GA.name, abbr: GA.abbr, itemId: ga, itemVer: 1, after: { description: '공표 뒤 설명' } },
      { key: 'r', kind: 'word', op: 'retire', name: NA.name, abbr: NA.abbr, itemId: na, itemVer: 1 },
    ]);
    await seedChanges(baseURL!);
  });

  test('[SC-16][BH-dict-history-023][BH-dict-history-024] 기본 A = 제정 1차 공표 · B = 지금 — 공표 뒤 반영만 항목 · 종류별로(결과 다섯 가지 · 요약 · 신청 링크), 시점을 바꾸면 다시 비교 · 주소', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/dict-history');
    await page.getByRole('button', { name: '기준 시각 비교' }).click();
    await expect(selA(page).locator('option')).toHaveText(['처음(기록 시작)', '30일 전', '7일 전', '제정 1차 공표', '지금']);
    await expect(selA(page)).toHaveValue('pub1');
    await expect(selB(page)).toHaveValue('now');
    await expect(sum(page)).toHaveText('4개 항목 · 추가 1 · 추가 후 사용 중지 1 · 변경 1 · 사용 중지 1 · 삭제 보관 0 · 제정 1차 공표 → 지금');
    await expect(dlg(page).locator('thead th')).toHaveText(['항목', '종류', '결과', 'A → B', '변경 수', '마지막 반영', '신청']);
    await expect(bodyRows(page)).toHaveCount(4);
    const ga = rowOf(page, GA.name).locator('td');
    await expect(ga.nth(1)).toHaveText('단어');
    await expect(ga.nth(2)).toHaveText('변경');
    await expect(ga.nth(3)).toContainText('공표 뒤 설명');
    await expect(ga.nth(4)).toHaveText('1');
    await expect(ga.nth(5)).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    await expect(ga.nth(6).getByRole('link', { name: doc.chg })).toHaveAttribute('href', `/approvals?doc=${doc.chg}`);
    await expect(rowOf(page, NA.name).locator('td').nth(2)).toHaveText('사용 중지');
    await expect(rowOf(page, 'E2E205B고객').locator('td').nth(2)).toHaveText('추가');
    await expect(rowOf(page, 'E2E205B고객').locator('td').nth(4)).toHaveText('2');
    await expect(rowOf(page, 'E2E205B주문').locator('td').nth(2)).toHaveText('추가 후 사용 중지');
    await expect.poll(() => cmpParam(page)).toBe('pub1~now');
    // A를 처음으로 — 공표 전 추가도 구간에 들어와 가 · 나도 ‘추가’ 쪽으로 합쳐진다
    await selA(page).selectOption('start');
    await expect(sum(page)).toHaveText('4개 항목 · 추가 2 · 추가 후 사용 중지 2 · 변경 0 · 사용 중지 0 · 삭제 보관 0 · 처음(기록 시작) → 지금');
    await expect(rowOf(page, GA.name).locator('td').nth(4)).toHaveText('2');
    await expect(rowOf(page, GA.name).locator('td').nth(6).getByRole('link')).toHaveText([doc.add, doc.chg]);
    await expect.poll(() => cmpParam(page)).toBe('start~now');
  });

  test('[BH-dict-history-025] A ≥ B — 경고 띠(서버 이유) · 결과 표 없음 · [비교 결과 내려받기] 흐리게 + 같은 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/dict-history');
    await page.getByRole('button', { name: '기준 시각 비교' }).click();
    await expect(selA(page)).toHaveValue('pub1');
    await selA(page).selectOption('now');
    await selB(page).selectOption('pub1');
    await expect(dlg(page).locator('.banner.warning')).toHaveText(ORDER);
    await expect(dlg(page).locator('table')).toHaveCount(0);
    await expect(xls(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(xls(page)).toHaveAttribute('title', ORDER);
    await xls(page).click({ force: true }); // aria-disabled — 사람이 누르는 것과 같게
    await expect(dlg(page).getByRole('status')).toHaveText(ORDER);
    await expect.poll(() => cmpParam(page)).toBe('now~pub1');
  });

  test('[BH-dict-history-026] 주소로 열기 · 닫기 — ?cmp= 그대로 같은 창, Esc · [닫기]면 cmp가 빠지고 [기준 시각 비교]로 포커스(?pub=과 함께 열어도), Tab은 창 안에서만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history?cmp=start~now');
    await expect(dlg(page)).toBeVisible();
    await expect(selA(page)).toHaveValue('start');
    await expect(sum(page)).toContainText('처음(기록 시작) → 지금');
    await page.keyboard.press('Escape');
    await expect(dlg(page)).toHaveCount(0);
    await expect(page.locator('#b-cmp')).toBeFocused();
    await expect.poll(() => cmpParam(page)).toBeNull();

    await page.goto('/dict-history?pub=1&cmp=start~now');
    await page.waitForLoadState('networkidle');
    await expect(dlg(page)).toBeVisible();
    await expect(sum(page)).toBeVisible();
    await xls(page).focus();
    await page.keyboard.press('Tab');
    await expect(selA(page)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(xls(page)).toBeFocused();
    await dlg(page).getByRole('button', { name: '닫기' }).click();
    await expect(dlg(page)).toHaveCount(0);
    await expect(page.locator('#b-cmp')).toBeFocused();
    const q = new URL(page.url()).searchParams;
    expect(q.get('cmp')).toBeNull();
    expect(q.get('pub')).toBe('1');
  });

  test('[BH-dict-history-026] 시점 값은 글자 그대로 — 마이크로초만 다른 두 시각도 A < B(빈 결과), 없는 차수는 그 칸 오류(400) 뒤 목록에서 고쳐 비교', async ({ page, accountAuth }) => {
    const a = '2099-01-01T00:00:00.000100Z';
    const b = '2099-01-01T00:00:00.000900Z';
    await open(page, accountAuth, 'tview', `/dict-history?cmp=${encodeURIComponent(`${a}~${b}`)}`);
    await expect(dlg(page).locator('tbody')).toHaveText(NONE);
    await expect(dlg(page).locator('.banner.warning')).toHaveCount(0);
    await expect(selA(page)).toHaveValue(a);
    await expect(selB(page)).toHaveValue(b);
    await expect.poll(() => cmpParam(page)).toBe(`${a}~${b}`);

    await page.goto('/dict-history?cmp=pub99~now');
    await page.waitForLoadState('networkidle');
    await expect(selA(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(dlg(page).locator('#cmp-a-err')).toHaveText(/시점 값이 올바르지 않습니다/);
    await expect(selB(page)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(xls(page)).toHaveAttribute('aria-disabled', 'true');
    await selA(page).selectOption('pub1');
    await expect(selA(page)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(sum(page)).toContainText('4개 항목');
  });

  test('[SC-16][BH-dict-history-027] [비교 결과 내려받기] — CSV(BOM · 첫 줄 시점 · 열) · 파일 이름 · 알림, 감사 ‘내려받기 — 사전 시점 비교’', async ({ page, accountAuth, baseURL }) => {
    await open(page, accountAuth, 'tview', '/dict-history');
    await page.getByRole('button', { name: '기준 시각 비교' }).click();
    await expect(sum(page)).toContainText('4개 항목');
    await expect(xls(page)).not.toHaveAttribute('aria-disabled', 'true');
    const got = page.waitForEvent('download');
    await xls(page).click();
    const f = await got;
    expect(f.suggestedFilename()).toBe('표준사전_시점비교_4건.csv');
    const text = readFileSync((await f.path())!, 'utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('시점 비교: 제정 1차 공표 → 지금');
    expect(lines[1]).toBe('항목,항목 ID,종류,결과,A → B,변경 수,마지막 반영,신청');
    expect(lines).toHaveLength(6);
    expect(lines.some((l) => l.startsWith(`${GA.name},`) && l.includes(doc.chg))).toBe(true);
    await expect(page.locator('#toasts .toast').filter({ hasText: '표준사전_시점비교_4건.csv을(를) 내려받았습니다 — 제정 1차 공표 → 지금 · 감사 로그에 기록' })).toBeVisible();

    const da = await apiAs(baseURL!, 'tda');
    try {
      const r = await da.get(`/api/v1/audit/events?q=${encodeURIComponent('표준사전 시점 비교 4건')}`);
      expect(r.status()).toBe(200);
      const { items } = (await r.json()) as { items: Array<{ act: string; target: string; actor: { id: string }; result: string; changed: string[] }> };
      const ev = items.find((x) => x.act === '내려받기 — 사전 시점 비교');
      expect(ev).toBeTruthy();
      expect(ev!.actor.id).toBe('tview');
      expect(ev!.target).toBe('표준사전 시점 비교 4건');
      expect(ev!.result).toBe('ok');
      expect(ev!.changed).toEqual(['a', 'aAt', 'b', 'bAt', 'rows']);
    } finally {
      await da.dispose();
    }
  });
});
