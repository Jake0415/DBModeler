// 공표 · 사전 상세(연관 · 사용 중지 · 삭제 보관 · 영구 삭제) · 변경 내역의 공표 부분(T-P3-204) — SC-16 · SC-10 · PN-11.
// 기대 = 목업 docs/ux/mockups/dictionary.html(공표 199 ~ 205 · 446 ~ 478, 연관 353 ~ 373, 하단 391 ~ 402, 영구 삭제 855 ~ 870) · dict-history.html
//   + docs/impl/trace/behaviors/dictionary.json · dict-history.json 문장. BH-dictionary-002 ~ 011은 T-P3-031의 보류(fixme) 시험을 옮겨 온 것.
// - 실제 API · 실제 DB. 파일 시작 · 끝에 시드 TEMPLATE으로 되돌린다. 자료는 API로만 만든다(tmod 신청 → 결재선 승인 → 반영, 사용처는 엑셀 정의서 가져오기).
// - 순서가 있다(serial): 공표 전 → 공표(1 · 2차) → 변경 내역 → 바구니 → 삭제 보관 · 영구 삭제.
import type { ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { testPassword } from '../fixtures/dict-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, basketRows, detailOf, expect, gotoIdle, importModel, makeSystem, ok, pageAs, requestDict, search, sel, toastWith, waitUsage, type Found, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
test.afterAll('가져오기 워커 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

// ── 시험 자료(이름 접두 ‘이공사’ = T-P3-204) ──
const M = '이공사';
const W = { A: { name: `${M}가`, abbr: 'QZVA' }, B: { name: `${M}나`, abbr: 'QZVB' }, C: { name: `${M}다`, abbr: 'QZVC' }, D: { name: `${M}라`, abbr: 'QZVD' }, E: { name: `${M}마`, abbr: 'QZVE' }, F: { name: `${M}바`, abbr: 'QZVF' }, G: { name: `${M}사`, abbr: 'QZVG' } };
const term = (x: { name: string; abbr: string }, y: { name: string; abbr: string }) => ({ name: x.name + y.name, abbr: `${x.abbr}_${y.abbr}`, parts: [x.name, y.name] });
const T1 = term(W.A, W.B); // 연관 · 재검토
const T2 = term(W.D, W.E); // 삭제 보관 → 단어 D의 참조로 남음
const T3 = term(W.A, W.E); // 작업 모델에서 씀(FB-4)
const base = () => test.info().project.use.baseURL!;
let dom = '';
const word = (k: string, w: { name: string; abbr: string }): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
const termItem = (k: string, t: ReturnType<typeof term>): Item => ({ key: k, kind: 'term', op: 'add', name: t.name, abbr: t.abbr, dom, parts: t.parts });

/** 이름으로 지금 항목(버전 포함)을 찾는다 */
async function find(name: string): Promise<Found> {
  const f = (await search(base(), name, '&src=org')).find((x) => x.name === name);
  if (!f) throw new Error(`시험 자료 없음: ${name}`);
  return f;
}
/** 그 항목의 사용 중지 · 삭제를 신청해 반영까지 */
async function act(name: string, op: 'retire' | 'delete'): Promise<string> {
  const f = await find(name);
  return (await requestDict(base(), `204 ${op} ${name}`, [{ key: 'x', kind: f.kind as Item['kind'], op, name, abbr: f.abbr, itemId: f.id, itemVer: f.ver }])).id;
}
/** 모델 시험 준비(가져오기 워커 · 시스템 ERP) — 어느 시험이 먼저 돌아도 한 번만 */
let hasErp = false;
async function modelReady() {
  worker ??= await startImportWorker();
  if (!hasErp) await makeSystem(base(), 'ERP', '통합ERP');
  hasErp = true;
}
/** 지금 영구 삭제 로그 건수 */
async function purgeCount(): Promise<number> {
  const da = await apiLogin(base(), 'tda');
  try {
    return (await ok<{ total: number }>(await da.get('/api/v1/dictionary/purge-log'), '영구 삭제 로그')).total;
  } finally {
    await da.dispose();
  }
}

test.beforeAll(async () => {
  test.setTimeout(240_000);
  dom = (await search(base(), '', '&kind=domain&src=common'))[0]?.name ?? '';
  if (!dom) throw new Error('공통 도메인이 있어야 한다');
  await requestDict(base(), '204 단어', [word('a', W.A), word('b', W.B), word('c', W.C), word('d', W.D), word('e', W.E), word('f', W.F)]);
  await requestDict(base(), '204 용어', [termItem('1', T1), termItem('2', T2), termItem('3', T3)]);
  const a = await find(W.A.name);
  await requestDict(base(), '204 변경', [{ key: 'c', kind: 'word', op: 'change', name: a.name, abbr: a.abbr, itemId: a.id, itemVer: a.ver, after: { description: '두 번째 변경' } }]);
});

// ── 화면 도우미 ──
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const main = (p: Page) => p.locator('main');
const pubBtn = (p: Page) => main(p).getByRole('button', { name: '공표', exact: true });
const pubDlg = (p: Page) => p.getByRole('dialog', { name: /^제정 \d+차 공표$/ });
const go = (p: Page) => pubDlg(p).getByRole('button', { name: '공표', exact: true });
const pubWhy = (p: Page) => pubDlg(p).getByLabel(/공표 사유/);
const hist = (p: Page) => p.locator('#cb tr');
const lh = (p: Page) => p.locator('#lh');
const ck = (p: Page, name: string) => p.getByRole('checkbox', { name: `${name} 선택`, exact: true });
const bulk = (p: Page) => p.getByRole('region', { name: '선택한 항목 일괄 처리' });
const basketRow = (p: Page, name: string) => basketRows(p).filter({ has: p.getByText(name, { exact: true }) });
const foot = (p: Page) => detailOf(p).locator('.rp-foot');
/** 같은 브라우저의 다른 탭에서 tda 아닌 사람으로 다시 로그인 */
async function switchUser(page: Page, id: string) {
  const other = await page.context().newPage();
  await other.goto('/login');
  await other.getByLabel('ID', { exact: true }).fill(id);
  await other.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, testPassword());
  await other.getByRole('button', { name: '로그인', exact: true }).click();
  await other.waitForURL((u) => !u.pathname.startsWith('/login'));
  await other.close();
}
async function openPub(p: Page): Promise<number> {
  await pubBtn(p).click();
  const m = /^제정 (\d+)차 공표$/.exec((await pubDlg(p).getByRole('heading').first().innerText()).trim());
  if (!m) throw new Error('공표 창 제목');
  return Number(m[1]);
}

test.describe('공표 전', () => {
  test('[SC-16][MS-dict-history-1][BH-dict-history-002] tda 변경 내역 — 공표 전 배지 · [공표 (미공표 10건)] → 사전 화면의 공표 창', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(page.getByRole('heading', { name: '표준 사전 변경 내역' })).toBeVisible();
    await expect(page.locator('thead th')).toHaveText(['반영 시각', '항목', '종류', '변경', '반영 구분', '버전', '내용', '신청', '처리', '공표']);
    await expect(page.locator('#pubtag')).toHaveText('현재 제정 0차 · 공표 전');
    await expect(hist(page)).toHaveCount(10);
    await expect(hist(page).locator('td:last-child').first()).toHaveText('미공표');
    await page.getByRole('link', { name: '공표 (미공표 10건)' }).click();
    await expect(page).toHaveURL(/\/dictionary(\?.*)?$/);
    await expect(pubDlg(page)).toBeVisible();
  });

  test('[BH-dict-history-003][BH-dict-history-005][BH-dict-history-006] 역할별 단추 — [공표]는 dict.publish만, [영구 삭제 로그]는 dict.purge · audit.view만', async ({ page, accountAuth }) => {
    for (const [id, pub, log] of [['tda', 1, 1], ['tmod', 0, 0], ['tview', 0, 0], ['town', 0, 1], ['taud', 0, 1], ['tadm', 0, 1]] as const) {
      await open(page, accountAuth, id, '/dict-history');
      await expect(page.locator('#pubtag'), id).toBeVisible();
      await expect(main(page).getByRole('link', { name: /^공표 \(/ }), `${id} 공표`).toHaveCount(pub);
      await expect(page.getByRole('button', { name: '영구 삭제 로그' }), `${id} 로그`).toHaveCount(log);
      await expect(page.getByRole('button', { name: '내려받기 (10건)' }), `${id} 내려받기`).toBeEnabled();
    }
  });

  test('[BH-dictionary-002][BH-dictionary-003] 사전 머리 [공표] — tda에게 보이고 tmod · town · taud · tview · tadm에게는 없다', async ({ page, accountAuth }) => {
    for (const [id, n] of [['tda', 1], ['tmod', 0], ['town', 0], ['taud', 0], ['tview', 0], ['tadm', 0]] as const) {
      await open(page, accountAuth, id, '/dictionary');
      await expect(main(page).getByRole('heading', { name: '표준 사전' })).toBeVisible();
      await expect(pubBtn(page), id).toHaveCount(n);
    }
  });
});

test.describe('공표 창', () => {
  test('[BH-dictionary-004] 요약 — 항목 9개(여러 번 변경은 1개) · 변경 기록 10건 · 추가 9, 직전 공표, 진행 중 제외, 대상 목록 링크, 사유 칸 포커스', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    expect(await openPub(page)).toBe(1);
    const d = pubDlg(page);
    await expect(d.locator('.mline span')).toHaveText(['9추가', '0변경', '0사용 중지']);
    await expect(d).toContainText(/직전 공표: 제정 0차 · .+ · .+ — 그 뒤 승인된 항목 9개\(변경 기록 10건\)가 대상입니다\. 진행 중 신청은 포함하지 않습니다\./);
    await expect(d.getByRole('link', { name: '대상 목록 보기' })).toHaveAttribute('href', /\/dict-history\?unpub=1$/);
    await expect(pubWhy(page)).toBeFocused();
  });

  test('[BH-dictionary-006] 사유가 비거나 공백뿐 — 흐리게 + ‘사유를 입력해야 합니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await openPub(page);
    for (const v of ['', '   ']) {
      await pubWhy(page).fill(v);
      await expect(go(page)).toHaveAttribute('aria-disabled', 'true');
      await expect(pubDlg(page).getByText('사유를 입력해야 합니다')).toBeVisible();
    }
    await pubWhy(page).fill('사유');
    await expect(go(page)).not.toHaveAttribute('aria-disabled', 'true');
  });

  test('[BH-dictionary-010] [취소] · Esc — 닫히고 차수 그대로, 포커스는 [공표]로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    const n1 = await openPub(page);
    await pubWhy(page).fill('취소할 사유');
    await pubDlg(page).getByRole('button', { name: '취소' }).click();
    await expect(pubDlg(page)).toHaveCount(0);
    await expect(pubBtn(page)).toBeFocused();
    expect(await openPub(page), '취소 뒤 차수 그대로').toBe(n1);
    await page.keyboard.press('Escape');
    await expect(pubDlg(page)).toHaveCount(0);
    await expect(pubBtn(page)).toBeFocused();
  });

  test('[BH-dictionary-011] #publish로 열면 창이 열리고 해시는 지워져 새로 고쳐도 다시 열리지 않는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary#publish');
    await expect(pubDlg(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(pubBtn(page)).toBeVisible();
    await expect(pubDlg(page)).toHaveCount(0);
  });

  test('[BH-dictionary-012] 다른 탭에서 사용자가 바뀐 뒤 [공표] — 보내지 않고 알림 + [새로고침]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await openPub(page);
    await pubWhy(page).fill('다른 탭 시험');
    await switchUser(page, 'tmulti');
    let posted = 0;
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/v1/publications' && r.method() === 'POST') posted++;
    });
    await go(page).click();
    const t = page.getByRole('alert').filter({ hasText: '다른 탭에서 사용자가 바뀌었습니다' });
    await expect(t).toContainText(`다른 탭에서 사용자가 바뀌었습니다(지금 ${acct('tmulti').name}) — 새로고침한 뒤 다시 처리하세요`);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    expect(posted).toBe(0);
  });

  test('[BH-dictionary-009] 창을 연 뒤 새 승인이 반영됨 — 공표하지 않고 안내 · 요약을 다시 계산', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await openPub(page);
    await requestDict(base(), '204 공표 중 새 반영', [word('g', W.G)]);
    await pubWhy(page).fill('대상 바뀜');
    await go(page).click();
    await expect(toastWith(page, '확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약을 다시 보여 드립니다')).toBeVisible();
    await expect(pubDlg(page)).toContainText('항목 10개');
  });

  test('[BH-dictionary-008] 창을 연 뒤 다른 DA(tmulti)가 먼저 공표 — 공표하지 않고 안내', async ({ page, accountAuth, browser }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    const n1 = await openPub(page);
    const other = await pageAs(browser, base(), 'tmulti');
    try {
      await gotoIdle(other, '/dictionary');
      await openPub(other);
      await pubWhy(other).fill('먼저 공표');
      await go(other).click();
      await expect(toastWith(other, `제정 ${n1}차를 공표했습니다`)).toBeVisible();
    } finally {
      await other.context().close();
    }
    await pubWhy(page).fill('늦은 공표');
    await go(page).click();
    await expect(toastWith(page, '그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요')).toBeVisible();
    await expect(toastWith(page, `제정 ${n1 + 1}차를 공표했습니다`)).toHaveCount(0);
  });

  test('[BH-dictionary-007] 공표 — 차수 n+1 · 항목 제정차수 · 변경 내역 맨 위 행 · 다른 사용자 알림', async ({ page, accountAuth, browser }) => {
    const f = await find(W.F.name);
    await requestDict(base(), '204 둘째 공표 대상', [{ key: 'c', kind: 'word', op: 'change', name: f.name, abbr: f.abbr, itemId: f.id, itemVer: f.ver, after: { description: '둘째' } }]);
    await open(page, accountAuth, 'tda', '/dictionary');
    const n1 = await openPub(page);
    expect(n1).toBe(2);
    await pubWhy(page).fill('204 정기 공표');
    await go(page).click();
    await expect(toastWith(page, new RegExp(`^제정 ${n1}차를 공표했습니다 — 기준 시각 \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} · 감사 로그와 변경 내역에 기록`))).toBeVisible();
    await expect(page.locator('#dictver')).toHaveText(new RegExp(`· 기관 사전 제정 ${n1}차 \\(\\d{2}/\\d{2} 공표\\)$`));
    await gotoIdle(page, sel(f));
    await expect(detailOf(page)).toContainText(`제정차수${n1}차`);
    await gotoIdle(page, '/dict-history');
    await expect(hist(page).first()).toContainText(`제정 ${n1}차 공표`);
    await expect(hist(page).nth(1).locator('td:last-child')).toHaveText(`${n1}차`);
    const mod = await pageAs(browser, base(), 'tmod');
    try {
      await gotoIdle(mod, '/dictionary');
      await mod.locator('#btn-bell').click();
      const n = mod.getByRole('menu').or(mod.getByRole('dialog')).filter({ hasText: `기관 사전 제정 ${n1}차 공표` });
      await expect(n).toContainText('204 정기 공표');
    } finally {
      await mod.context().close();
    }
  });

  test('[BH-dictionary-005] 직전 공표 이후 변경이 없으면 사유가 있어도 흐리게 + 이유 · API도 403(권한 없음)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dictionary');
    await openPub(page);
    await pubWhy(page).fill('사유는 있음');
    await expect(go(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(pubDlg(page)).toContainText('직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다');
    const mod = await apiLogin(base(), 'tmod');
    try {
      const r = await mod.post('/api/v1/publications', { headers: { 'If-Match': '2', 'Idempotency-Key': 'e2e-204-denied' }, data: { why: 'x', targetHash: 'a'.repeat(64) } });
      expect(r.status()).toBe(403);
    } finally {
      await mod.dispose();
    }
  });
});

test.describe('변경 내역 — 공표 뒤', () => {
  test('[BH-dict-history-001][BH-dict-history-004] 배지 ‘현재 제정 2차 · 시각 공표’ · 미공표 0건이면 흐리게 · 눌러도 이동하지 않고 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await expect(page.locator('#pubtag')).toHaveText(/^현재 제정 2차 · \d{4}-\d{2}-\d{2} \d{2}:\d{2} 공표$/);
    const b = page.getByRole('link', { name: '공표 (미공표 0건)' });
    await expect(b).toHaveAttribute('aria-disabled', 'true');
    await b.click({ force: true });
    await expect(toastWith(page, '직전 공표 이후 승인된 변경이 없습니다')).toBeVisible();
    await expect(page).toHaveURL(/\/dict-history$/);
  });

  test('[SC-16][MS-dict-history-2][BH-dict-history-012] 미공표만(?unpub=1) — 직전 공표 이후 변경이 없음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history?unpub=1');
    await expect(page.locator('#per')).toHaveValue('pub');
    await expect(hist(page)).toHaveText(['직전 공표 이후 변경이 없습니다전체 기간 보기']);
  });

  test('[BH-dict-history-017][BH-dict-history-011] 종류 ‘공표’ — 공표 행만: 보라 배지 · 종류 사전 · 반영 구분 공표 · 사유 · 차수', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', '/dict-history?a=공표');
    await expect(hist(page)).toHaveCount(2);
    const c = page.locator('#pub-2 td');
    await expect(c.nth(1)).toHaveText('제정 2차 공표');
    await expect(c.nth(2)).toHaveText('사전');
    await expect(c.nth(3).locator('.badge')).toHaveClass(/b-violet/);
    await expect(c.nth(4)).toHaveText('공표');
    await expect(c.nth(6)).toHaveText('204 정기 공표');
    await expect(c.nth(8)).toHaveText(acct('tda').name);
    await expect(c.nth(9)).toHaveText('2차');
  });

  test('[BH-dict-history-021] ?pub=1 · #pub-1 — 전체 기간 · 그 공표 행 강조 · 포커스 · 결과 줄 · [표시 지우기], 목록에 없으면 그 차수의 변경 행', async ({ page, accountAuth }) => {
    for (const url of ['/dict-history?pub=1', '/dict-history#pub-1']) {
      await open(page, accountAuth, 'taud', url);
      await expect(page.locator('#per')).toHaveValue('all');
      await expect(page.locator('#pub-1')).toHaveClass(/\bsel\b/);
      await expect(page.locator('#pub-1')).toBeFocused();
      await expect(page.locator('#pub-1')).toBeInViewport();
      await expect(lh(page)).toContainText(new RegExp(`제정 1차 \\(\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} · ${acct('tmulti').name.replace(/[()+]/g, '\\$&')}\\) 공표 행을 표시했습니다 · 이 차수에 실린 변경 11건`));
    }
    await page.getByRole('link', { name: '표시 지우기' }).click();
    await expect(page).toHaveURL(/\/dict-history$/);
    await expect(lh(page)).not.toContainText('제정 1차');
    await expect(lh(page)).toContainText('최근 30일');
    await gotoIdle(page, '/dict-history?pub=1&a=변경');
    await expect(lh(page)).toContainText('이 차수에 실린 변경 11건을 표시했습니다');
    await expect(hist(page).filter({ hasText: W.A.name })).toHaveClass(/\bsel\b/);
    await expect(hist(page).filter({ hasText: W.F.name })).not.toHaveClass(/\bsel\b/);
    await gotoIdle(page, '/dict-history?pub=99');
    await expect(lh(page)).toContainText('이 차수의 기록이 지금 목록에 없습니다(필터 또는 이전 기록)');
  });

  test('[BH-dict-history-009] [내려받기] — 지금 필터의 CSV(BOM · 첫 줄 필터 · 열) · 알림, 목록이 비면 흐리게', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', `/dict-history?a=변경&q=${encodeURIComponent(M)}`);
    await expect(hist(page)).toHaveCount(2);
    const got = page.waitForEvent('download');
    await page.getByRole('button', { name: '내려받기 (2건)' }).click();
    const f = await got;
    expect(f.suggestedFilename()).toBe('표준사전_변경내역_최근30일_2건.csv');
    const text = readFileSync((await f.path())!, 'utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split('\r\n');
    expect(lines[0]).toContain('필터: 최근 30일');
    // 내용 칸 이름은 계약(dict-publish.openapi.json ‘칸별 전후’) — 목업 글자는 ‘필드별 전후’(보고)
    expect(lines[1]).toBe('반영 시각,항목,항목 ID,종류,변경,반영 구분,버전,내용(칸별 전후),신청,처리,공표,모델 사용처 수');
    expect(lines).toHaveLength(4);
    await expect(toastWith(page, `표준사전_변경내역_최근30일_2건.csv을(를) 내려받았습니다 — 2건 · 필터: 최근 30일 · 종류 변경 · 검색 ‘${M}’(파일 첫 줄) · 감사 로그에 기록`)).toBeVisible();
    await page.locator('#qq').fill('없는항목');
    await expect(page.getByRole('button', { name: '내려받기 (0건)' })).toBeDisabled();
  });
});

test.describe('필터 · 하단 · 바구니', () => {
  test('[BH-dictionary-044] 도메인 연결 필터 — 연결됨은 용어만, 연결 없음은 도메인이 사전에 있는 용어를 뺀다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tview', `/dictionary?q=${M}`);
    const names = page.locator('#rows tr[data-id] td:nth-child(4) b');
    await expect(names.filter({ hasText: new RegExp(`^${W.A.name}$`) })).toHaveCount(1);
    await page.locator('#f-btn').click();
    await page.locator('#fdom').selectOption('y');
    await expect(names).toHaveCount(3);
    expect((await names.allInnerTexts()).sort()).toEqual([T1.name, T2.name, T3.name].sort());
    await page.locator('#fdom').selectOption('n');
    await expect(names).toHaveCount(0);
  });

  test('[BH-dictionary-096][BH-dictionary-098] 상세 하단 단추 · [사용 중지 담기] · [삭제 담기]는 그 항목을 바구니에', async ({ page, accountAuth }) => {
    const f = await find(W.F.name);
    await open(page, accountAuth, 'tmod', sel(f));
    for (const b of ['삭제 담기', '복사해서 신규', '사용 중지 담기', '변경 담기']) await expect(foot(page).getByRole('button', { name: b })).toBeVisible();
    await foot(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(toastWith(page, '사용 중지 1건을 바구니에 담았습니다 — 사유를 적으세요')).toBeVisible();
    await expect(basketRow(page, W.F.name)).toContainText('사용 중지 · 단어');
    await gotoIdle(page, sel(await find(T1.name)));
    await foot(page).getByRole('button', { name: '삭제 담기' }).click();
    await expect(toastWith(page, '삭제 1건을 바구니에 담았습니다 — 사유를 적으세요')).toBeVisible();
    await expect(basketRow(page, T1.name)).toContainText('삭제 · 용어');
  });

  test('[BH-dictionary-074][BH-dictionary-178][BH-dictionary-188] 일괄 [사용 중지 담기] — 행마다 배지 · 사유 칸 · 사용처, 사유가 비면 [신청하기] 흐림 + 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/dictionary?q=${M}`);
    await ck(page, W.F.name).check();
    await ck(page, W.G.name).check();
    await bulk(page).getByRole('button', { name: '사용 중지 담기' }).click();
    await expect(toastWith(page, '사용 중지 2건을 바구니에 담았습니다 — 사유를 적으세요')).toBeVisible();
    await expect(bulk(page)).toHaveCount(0);
    for (const w of [W.F, W.G]) {
      await expect(basketRow(page, w.name)).toContainText('사용 중지 · 단어');
      await expect(basketRow(page, w.name)).toContainText('사용처 0곳');
      await expect(page.getByLabel(`${w.name} 사용 중지 사유`)).toHaveAttribute('placeholder', '사용 중지 사유 *');
    }
    await page.locator('#rq-why').fill('신청 사유');
    const go2 = page.locator('#rq-go');
    await page.getByLabel(`${W.F.name} 사용 중지 사유`).fill('안 씀');
    await expect(go2).toBeDisabled();
    await expect(go2).toHaveAttribute('title', '사용 중지 · 삭제 사유를 입력하세요');
    await page.getByLabel(`${W.G.name} 사용 중지 사유`).fill('안 씀');
    await expect(go2).toBeEnabled({ timeout: 15_000 });
  });

  test('[BH-dictionary-178][BH-dictionary-189] 담은 뒤 참조가 생긴 단어 삭제 — ‘삭제 불가’ + [신청하기] 흐림 + 이유', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(await find(W.G.name)));
    await foot(page).getByRole('button', { name: '삭제 담기' }).click();
    await page.getByLabel(`${W.G.name} 삭제 사유`).fill('정리');
    await requestDict(base(), '204 참조 생김', [termItem('g', term(W.F, W.G))]);
    await gotoIdle(page, '/dictionary?basket=1');
    const b = basketRow(page, W.G.name).locator('.badge.b-danger');
    await expect(b).toHaveText('삭제 불가');
    await expect(b).toHaveAttribute('title', /용어 1개/);
    await expect(page.locator('#rq-go')).toBeDisabled();
    await expect(page.locator('#rq-go')).toHaveAttribute('title', '참조가 남은 단어 · 도메인 · 코드는 삭제할 수 없습니다 — 사용 중지로 바꾸세요');
  });
});

test.describe('연관 · 사용 중지', () => {
  test('[MD-12][MD-35][BH-dictionary-087][BH-dictionary-088][BH-dictionary-090] 단어를 사용 중지하면 쓰는 용어가 ‘재검토’ · [재진단] 알림 · 이름을 누르면 그 항목', async ({ page, accountAuth }) => {
    await act(W.B.name, 'retire');
    await open(page, accountAuth, 'tview', sel(await find(W.B.name)));
    await expect(detailOf(page).locator('.rp-head')).toContainText('사용 중지');
    await detailOf(page).getByRole('tab', { name: '연관 1' }).click();
    const pane = detailOf(page).getByRole('tabpanel');
    await expect(pane).toContainText('재검토 1건');
    await expect(pane.locator('thead th')).toHaveText(['관계', '항목', '재검토 사유']);
    await expect(pane.locator('tbody tr')).toHaveText([new RegExp(`이 단어를 쓰는 용어\\s*${T1.name} 용어\\s*재검토 단어가 사용 중지 — 용어 재검토`)]);
    await pane.getByRole('button', { name: '재진단' }).click();
    await expect(toastWith(page, '재진단했습니다 — 연관 1건 중 재검토 1건')).toBeVisible();
    await expect(detailOf(page).getByRole('tab', { name: '연관 1' })).toHaveAttribute('aria-selected', 'true');
    await pane.getByRole('link', { name: T1.name }).click();
    await expect(detailOf(page).getByRole('heading', { level: 2, name: T1.name })).toBeVisible();
    // 용어 → 구성 단어 · 도메인
    await detailOf(page).getByRole('tab', { name: /^연관/ }).click();
    await expect(pane.locator('tbody tr').filter({ hasText: W.B.name })).toContainText('단어가 사용 중지');
    await expect(pane.locator('tbody tr').filter({ hasText: W.A.name })).toContainText('정상');
    await expect(pane.locator('tbody tr').filter({ hasText: dom })).toContainText('도메인');
  });

  test('[BH-dictionary-096] 사용 중지된 항목 — [사용 중지 담기] 없음, 나머지 단추는 그대로', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(await find(W.B.name)));
    await expect(foot(page).getByRole('button', { name: '변경 담기' })).toBeVisible();
    await expect(foot(page).getByRole('button', { name: '사용 중지 담기' })).toHaveCount(0);
  });
});

test.describe('삭제 보관 · 영구 삭제', () => {
  let c: Found;
  let d: Found;

  test('[BH-dictionary-033][BH-dictionary-058] V0 삭제 보관 항목은 목록에 없고 검색어를 넣으면 나온다(빨간 배지 · 고를 수 없음)', async ({ page, accountAuth }) => {
    await act(W.C.name, 'delete');
    await act(T2.name, 'delete');
    await act(W.D.name, 'delete');
    [c, d] = [await find(W.C.name), await find(W.D.name)];
    await open(page, accountAuth, 'tmod', '/dictionary?all=1&src=org');
    await expect(page.locator('#rows tr[data-id]').filter({ hasText: W.E.name }).first()).toBeVisible();
    await expect(page.locator(`#rows tr[data-id="word/${c.id}"]`)).toHaveCount(0);
    await gotoIdle(page, `/dictionary?q=${W.C.name}`);
    const row = page.locator(`#rows tr[data-id="word/${c.id}"]`);
    await expect(row.locator('.badge.b-danger')).toHaveText('V0 삭제 보관');
    await expect(ck(page, W.C.name)).toBeDisabled();
    await expect(ck(page, W.C.name)).toHaveAttribute('title', '고를 수 없는 상태');
  });

  test('[BH-dictionary-100][BH-dictionary-101] 하단 — tda는 ‘복원 없음’ + [영구 삭제], 그 밖은 안내만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', sel(c));
    await expect(foot(page)).toHaveText('V0 삭제 보관 — 복원 없음영구 삭제');
    for (const id of ['tmod', 'tview', 'tadm', 'town', 'taud']) {
      await open(page, accountAuth, id, sel(c));
      await expect(foot(page), id).toHaveText('V0 삭제 보관 — 영구 삭제는 DA만');
      await expect(foot(page).getByRole('button'), id).toHaveCount(0);
    }
    const mod = await apiLogin(base(), 'tmod');
    try {
      expect((await mod.get(`/api/v1/dictionary/word/${c.id}/purge`)).status()).toBe(403);
      expect((await mod.post(`/api/v1/dictionary/word/${c.id}/purge`, { headers: { 'If-Match': String(c.ver) }, data: { confirmName: c.name, why: 'x' } })).status()).toBe(403);
    } finally {
      await mod.dispose();
    }
  });

  test('[BH-dictionary-102] 참조가 남은 단어 — 확인 상자 없이 서버의 참조 글로 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', sel(d));
    await foot(page).getByRole('button', { name: '영구 삭제' }).click();
    await expect(toastWith(page, new RegExp(`^‘${W.D.name}’는 아직 .*1개에서 참조 중이라 영구 삭제할 수 없습니다 — 참조를 먼저 정리하세요`))).toBeVisible();
    await expect(page.locator('#pg-box')).toHaveCount(0);
  });

  test('[BH-dictionary-218] 확인 상자를 연 뒤 모델에 그 단어가 쓰임 — 실행을 서버가 409로 막고 항목은 남는다', async ({ page, accountAuth }) => {
    test.setTimeout(240_000);
    const H = { name: `${M}아`, abbr: 'QZVH' };
    await requestDict(base(), '204 참조 시험 단어', [word('h', H)]);
    await act(H.name, 'delete');
    const h = await find(H.name);
    await modelReady();
    await open(page, accountAuth, 'tda', sel(h));
    // 확인(GET)은 실제 서버 — 이때는 참조가 없어 상자가 열린다
    await foot(page).getByRole('button', { name: '영구 삭제' }).click();
    await page.getByLabel(/^확인하려면 이름/).fill(H.name);
    await page.getByLabel('사유 *', { exact: true }).fill('정리');
    // 상자를 연 뒤 모델 속성 이름에 그 단어를 쓴다(엑셀 정의서 가져오기)
    await importModel(base(), 'ERP', '이공사참조', [{ table_name: 'QZV_REF', table_logical_name: '이공사참조', column_name: H.abbr, column_logical_name: H.name, data_type: 'VARCHAR2(20)' }]);
    const res = page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/dictionary/word/${h.id}/purge` && r.request().method() === 'POST');
    await page.locator('#pg-go').click();
    const r = await res;
    expect(r.status()).toBe(409);
    expect(await r.json()).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'referenced', refs: { models: 1 } } });
    await expect(toastWith(page, `‘${H.name}’는 그사이 참조가 생겨 영구 삭제하지 않았습니다 — 참조를 먼저 정리하세요`)).toBeVisible();
    await expect(page.locator('#pg-box')).toHaveCount(0);
    expect((await find(H.name)).id).toBe(h.id);
  });

  test('[BH-dictionary-012] 다른 탭에서 사용자가 바뀐 뒤 [영구 삭제] — 보내지 않고 알림', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', sel(c));
    await foot(page).getByRole('button', { name: '영구 삭제' }).click();
    await page.getByLabel(/^확인하려면 이름/).fill(W.C.name);
    await page.getByLabel('사유 *', { exact: true }).fill('정리');
    await switchUser(page, 'tmulti');
    await page.locator('#pg-go').click();
    await expect(page.getByRole('alert').filter({ hasText: `다른 탭에서 사용자가 바뀌었습니다(지금 ${acct('tmulti').name}) — 새로고침한 뒤 다시 처리하세요` })).toBeVisible();
    expect((await find(W.C.name)).id).toBe(c.id);
  });

  test('[MD-24][BH-dictionary-103][BH-dictionary-104][BH-dict-history-007][BH-dict-history-008] 이름 · 사유 확인 → 영구 삭제 → 사전에서 사라지고 영구 삭제 로그 · 감사 로그에 남음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tda', '/dict-history');
    await page.getByRole('button', { name: '영구 삭제 로그' }).click();
    await expect(hist(page)).toHaveText(['영구 삭제 기록이 없습니다']);

    await gotoIdle(page, sel(c));
    await foot(page).getByRole('button', { name: '영구 삭제' }).click();
    const box = page.locator('#pg-box');
    await expect(box).toContainText('영구 삭제 — 되돌릴 수 없습니다. 항목과 개별 이력이 지워지고, 결재 기록과 삭제 로그만 남습니다.');
    const run = box.getByRole('button', { name: '영구 삭제' });
    const name = page.getByLabel(`확인하려면 이름 ‘${W.C.name}’를 그대로 입력하세요`);
    const why = page.getByLabel('사유 *', { exact: true });
    await expect(run).toBeDisabled();
    await name.fill(W.C.name);
    await expect(run).toBeDisabled();
    await why.fill('잘못 등록 <정리>');
    await name.fill(`${W.C.name} `);
    await expect(run).toBeDisabled();
    await name.fill(W.C.name);
    await run.click();
    await expect(toastWith(page, `‘${W.C.name}’를 영구 삭제했습니다 — 삭제 로그와 감사 로그에 기록`)).toBeVisible();
    await expect(detailOf(page)).toHaveCount(0);
    expect(await search(base(), W.C.name, '&src=org')).toEqual([]);
    // 지운 항목의 주소 — 찾을 수 없음
    await gotoIdle(page, sel(c));
    await expect(detailOf(page)).toContainText('찾을 수 없거나 볼 권한이 없습니다');

    await open(page, accountAuth, 'taud', '/dict-history');
    const before = await hist(page).count();
    await page.getByRole('button', { name: '영구 삭제 로그' }).click();
    await expect(lh(page)).toContainText('영구 삭제 로그 1건 · 수행자·사유·근거 결재 — 항목과 개별 이력은 지워지고 이 기록과 결재 기록만 남습니다');
    const td = hist(page).first().locator('td');
    await expect(td.nth(1)).toHaveText(`${W.C.name}${c.id}`);
    await expect(td.nth(2)).toHaveText('단어');
    await expect(td.nth(3)).toHaveText('영구 삭제');
    await expect(td.nth(4)).toHaveText('DA · Admin');
    await expect(td.nth(6)).toHaveText('사유: 잘못 등록 <정리>');
    await expect(td.nth(7)).toHaveText(/^REQ-/);
    await expect(td.nth(8)).toHaveText(acct('tda').name);
    await page.getByRole('button', { name: '변경 내역으로' }).click();
    await expect(hist(page)).toHaveCount(before);

    const adm = await apiLogin(base(), 'tda');
    try {
      const r = await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(W.C.name)}`);
      expect(r.status()).toBe(200);
      expect(JSON.stringify(await r.json())).toContain('영구 삭제');
    } finally {
      await adm.dispose();
    }
  });

  test('[BH-dictionary-217][BH-dictionary-178] 모델에서 쓰는 용어 — 바구니 경고(작업본 1곳) · 삭제 보관 뒤 [영구 삭제]를 막지 않고 경고 문구, 지워짐', async ({ page, accountAuth }) => {
    test.setTimeout(240_000);
    await modelReady();
    await importModel(base(), 'ERP', '이공사사용처', [{ table_name: 'QZV_USE', table_logical_name: '이공사사용', column_name: T3.abbr, column_logical_name: T3.name, data_type: 'VARCHAR2(20)' }]);
    const t = await find(T3.name);
    await waitUsage(base(), t);
    await open(page, accountAuth, 'tmod', sel(t));
    await foot(page).getByRole('button', { name: '삭제 담기' }).click();
    await page.getByRole('button', { name: '경고를 확인하고 담기' }).click();
    await expect(basketRow(page, T3.name)).toContainText('연결 끊김 경고 · 작업본 1곳 · 결재 중 0건 · 확정본 0버전');
    await act(T3.name, 'delete');
    const logged = await purgeCount();
    await open(page, accountAuth, 'tda', sel(t));
    await foot(page).getByRole('button', { name: '영구 삭제' }).click();
    await expect(page.locator('#pg-box')).toContainText('이 용어는 아직 작업본 1곳 · 결재 중 0건 · 확정본 0버전에서 씁니다 — 작업본은 표준 연결 끊김(재검토)으로 남고, 확정본은 당시 표준 그대로입니다.');
    await page.getByLabel(/^확인하려면 이름/).fill(T3.name);
    await page.getByLabel('사유 *', { exact: true }).fill('모델 정리 예정');
    await page.locator('#pg-go').click();
    await expect(toastWith(page, `‘${T3.name}’를 영구 삭제했습니다`)).toBeVisible();
    const da = await apiLogin(base(), 'tda');
    try {
      const L = await ok<{ total: number; items: Array<{ name: string; kind: string }> }>(await da.get('/api/v1/dictionary/purge-log'), '영구 삭제 로그');
      expect(L.total).toBe(logged + 1);
      expect(L.items[0]).toMatchObject({ name: T3.name, kind: 'term' });
    } finally {
      await da.dispose();
    }
  });
});
