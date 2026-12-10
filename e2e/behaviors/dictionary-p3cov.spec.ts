// T-P3-031 — P1 ~ P2 추적 행 시험 채우기(F-837 · D-093): 표준 사전(SC-10 · PN-11 · PN-12) · 사전 표(dict-grid 도메인분류) 행.
// 기대 = 목업 docs/ux/mockups/dictionary.html(머리 47 ~ 57 · 필터 75 ~ 82 · 공표 199 ~ 205 · 445 ~ 477 · 결과 줄 278 ~ 313 · 이력 377 ·
//   삭제 담기 397 · 변경 폼 552) · dict-grid.html + assets/app.js(1236 ~ 1238 도메인분류 검사) + docs/impl/trace/behaviors/*.json 문장.
//   구현 코드에서 기대를 베끼지 않는다. 단언은 행의 expected 그대로 — 제품이 아직 못 하는 행은 단언을 약하게 바꾸지 않고
//   본문 첫 줄 test.fixme(이유)로 둔다(F-837 분류: ‘제품 결함’ = P2 배정인데 화면 · 동작이 없음 / ‘P3 미룸’ = g6b-ledger 배정 재검토 · 조정자 결정으로 뒤 단계).
// - 실제 API · 실제 DB. 파일 시작에 worktree DB를 시드 TEMPLATE으로 되돌린다(behaviors = chromium-db 프로젝트, 차례로).
// - 시험 자료는 API로만 만든다(DB 직접 쓰기 없음): tmod 신청 → 결재선 승인 → 반영, 사용처는 엑셀 정의서 가져오기(새 영역).
import type { ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import {
  acct,
  basketRows,
  daysAgo,
  detailOf,
  expect,
  gotoIdle,
  importModel,
  makeSystem,
  pageAs,
  requestDict,
  search,
  sel,
  toastWith,
  waitUsage,
  type Found,
  type Item,
} from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

// afterAll은 등록 순서대로 돈다 — 워커 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다(ddl-ms-g6b15 방식, TP3031-04)
let worker: ChildProcess | null = null;
test.afterAll('가져오기 워커 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

// ── 시험 자료(이름 접두 ‘삼공일’ = T-P3-031) ──
const M = '삼공일';
const WA = { name: `${M}가`, abbr: 'SGIA' };
const WB = { name: `${M}나`, abbr: 'SGIB' }; // 진행 중 변경 신청이 걸린 단어
const WG = { name: `${M}마`, abbr: 'SGIG' };
const WH = { name: `${M}바`, abbr: 'SGIH' };
const WP = { name: `${M}라`, abbr: 'SGID' }; // 승인 전(진행 중 추가 신청) 단어
const TERM = { name: `${WA.name}${WB.name}`, abbr: `${WA.abbr}_${WB.abbr}` }; // 모델에서 안 쓰는 용어
const TU = { name: `${WG.name}${WH.name}`, abbr: `${WG.abbr}_${WH.abbr}` }; // 작업 모델에서 쓰는 용어(FB-4 · FB-5)
const SYS = 'ERP'; // tmod 담당 시스템(test-accounts systems: ['ERP']) — 시드에는 없어 tadm이 만든다
const AREA = '삼공일사용처';
const ENT = { phys: 'SGI_USE', name: '삼공일사용' };
const RECENT_FILL = [
  { name: '삼공팔가', abbr: 'SGPA' },
  { name: '삼공팔나', abbr: 'SGPB' },
  { name: '삼공팔다', abbr: 'SGPC' },
];
const P3 = (why: string) => test.fixme(true, `F-837 P3 미룸: ${why}`);
const DEFECT = (why: string) => test.fixme(true, `F-837 제품 결함: ${why}`);

let ids: Record<string, Found> = {};
let dom = ''; // TERM · TU 도메인(공통)
let dom2 = ''; // 109 변경 대상 도메인(공통, 다른 것)
const find = (name: string) => {
  const f = ids[name];
  if (!f) throw new Error(`시험 자료 없음: ${name}`);
  return f;
};
const base = () => test.info().project.use.baseURL!;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const doms = await search(base(), '', '&kind=domain&src=common');
  [dom, dom2] = [doms[0]?.name ?? '', doms[1]?.name ?? ''];
  if (!dom || !dom2) throw new Error('공통 도메인이 2개 이상 있어야 한다');
  const word = (k: string, w: { name: string; abbr: string }): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  await requestDict(base(), 'P3COV 단어', [word('a', WA), word('b', WB), word('g', WG), word('h', WH)]);
  await requestDict(base(), 'P3COV 용어', [
    { key: 't', kind: 'term', op: 'add', name: TERM.name, abbr: TERM.abbr, dom, parts: [WA.name, WB.name] },
    { key: 'u', kind: 'term', op: 'add', name: TU.name, abbr: TU.abbr, dom, parts: [WG.name, WH.name] },
  ]);
  // 최근 변경(BH-dictionary-031 · 032)은 기관 항목이 8건을 넘어야 ‘8건만’을 볼 수 있다 — 시드 기관 0건 + 위 6건 + 이 3건(다른 접두라 ‘삼공일’ 검색에 안 섞임)
  await requestDict(base(), 'P3COV 최근 변경 채움', RECENT_FILL.map((w, i) => word(`r${i}`, w)));
  ids =Object.fromEntries((await search(base(), M, '&src=org')).map((f) => [f.name, f]));
  const b = find(WB.name);
  await requestDict(base(), 'P3COV 진행 중 변경', [{ key: 'p', kind: 'word', op: 'change', name: WB.name, abbr: WB.abbr, itemId: b.id, itemVer: b.ver, after: { description: '진행 중 변경' } }], 'none');
  await requestDict(base(), 'P3COV 진행 중 추가', [word('d', WP)], 'none');
  worker = await startImportWorker();
  await makeSystem(base(), SYS, '통합ERP');
  await importModel(base(), SYS, AREA, [{ table_name: ENT.phys, table_logical_name: ENT.name, column_name: TU.abbr, column_logical_name: TU.name, data_type: 'VARCHAR2(20)' }]);
  await waitUsage(base(), find(TU.name));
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
const rowsOf = (p: Page) => main(p).locator('table').first().locator('tbody tr[data-id]');
const rowOf = (p: Page, name: string) => rowsOf(p).filter({ has: p.getByText(name, { exact: true }) });
const pubBtn = (p: Page) => main(p).getByRole('button', { name: '공표', exact: true });
const pubDlg = (p: Page) => p.getByRole('dialog', { name: /^제정 \d+차 공표$/ });
const dlBtn = (p: Page) => main(p).getByRole('button', { name: '내려받기' });
const dlMenu = (p: Page) => p.locator('#dl-menu');
const filterPop = (p: Page) => p.getByRole('dialog', { name: '상세 필터' });
const resultLine = (p: Page) => p.locator('#lh');
async function openFilter(p: Page) {
  await p.locator('#f-btn').click();
  await expect(filterPop(p)).toBeVisible();
}
/** 결과 표의 ‘변경일’ · ‘도메인’ 열 값(머리 이름으로 열 위치를 찾는다) */
async function columnValues(p: Page, head: string): Promise<string[]> {
  const heads = await main(p).locator('table').first().locator('thead th').allInnerTexts();
  const i = heads.findIndex((h) => h.trim() === head);
  if (i < 0) throw new Error(`열 없음: ${head} (${heads.join(' | ')})`);
  return rowsOf(p).locator(`td:nth-child(${i + 1})`).allInnerTexts();
}
/** 이름이 name인 결과 행의 head 열 칸 */
async function cellOf(p: Page, name: string, head: string) {
  await expect(rowOf(p, name), `결과 행 ${name}`).toHaveCount(1);
  const heads = await main(p).locator('table').first().locator('thead th').allInnerTexts();
  const i = heads.findIndex((h) => h.trim() === head);
  if (i < 0) throw new Error(`열 없음: ${head} (${heads.join(' | ')})`);
  return rowOf(p, name).locator(`td:nth-child(${i + 1})`);
}
/** 공표 창 제목의 n+1 */
async function nextCha(p: Page): Promise<number> {
  const t = (await pubDlg(p).getByRole('heading').first().innerText()).trim();
  const m = /^제정 (\d+)차 공표$/.exec(t);
  if (!m) throw new Error(`공표 창 제목 형식이 다름: ${t}`);
  return Number(m[1]);
}

// ─────────────────────────── 머리 · 공표(SC-16) ───────────────────────────
test.describe('머리 · 공표', () => {
  test('[BH-dictionary-002] tda(dict.publish, 임시 비밀번호 아님) — 사전 머리에 [공표] 버튼이 보인다', async ({ page, accountAuth }) => {
    P3('공표(제정차수) — g6b-ledger G6B08 배정 재검토 · 01-task-list SC-16 공표 P3(dictionary 화면 머리에 [공표] 없음)');
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(pubBtn(page)).toBeVisible();
  });

  test('[BH-dictionary-003] dict.publish가 없는 tmod · town · taud · tview — 사전 머리에 [공표] 버튼이 없다(권한 있는 tda에게는 보임)', async ({ page, accountAuth }) => {
    // 화면에 [공표]가 아예 없으면 ‘숨김’ 단언이 저절로 통과한다(TP3031-01) — 공표 구현까지 보류하고, 보임 · 숨김을 함께 본다
    P3('공표(제정차수) — g6b-ledger G6B08 배정 재검토 · 01-task-list SC-16 공표 P3(dictionary 화면 머리에 [공표] 없음 → 숨김 단언이 저절로 통과)');
    await open(page, accountAuth, 'tda', '/dictionary');
    await expect(main(page).getByRole('heading', { name: '표준 사전' })).toBeVisible();
    await expect(pubBtn(page), 'tda(dict.publish)에게 [공표]').toBeVisible();
    for (const id of ['tmod', 'town', 'taud', 'tview']) {
      await open(page, accountAuth, id, '/dictionary');
      await expect(main(page).getByRole('heading', { name: '표준 사전' })).toBeVisible();
      await expect(pubBtn(page), `${id}에게 [공표]`).toHaveCount(0);
    }
  });

  test('[BH-dictionary-004] tda [공표] — ‘제정 {n+1}차 공표’ 창: 직전 공표(차수 · 시각 · 처리자) · 항목 수 · 변경 기록 수 · 진행 중 제외 안내 · [대상 목록 보기] · 사유 칸 포커스', async ({ page, accountAuth }) => {
    P3('공표 창 — g6b-ledger G6B08 · SC-16 공표 P3');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const d = pubDlg(page);
    await expect(d).toBeVisible();
    const n1 = await nextCha(page);
    await expect(d).toContainText(new RegExp(`직전 공표: 제정 ${n1 - 1}차 · .+ · .+`));
    // 같은 항목 여러 번 변경은 1개 — 반영된 신청(단어 4 · 용어 2)은 항목 6개
    await expect(d).toContainText(/항목 6개/);
    await expect(d).toContainText(/변경 기록 \d+건/);
    await expect(d).toContainText(/추가 \d+/);
    await expect(d).toContainText('진행 중 신청은 포함하지 않습니다');
    await expect(d.getByRole('link', { name: '대상 목록 보기' })).toHaveAttribute('href', /\/dict-history\?(.*&)?unpub=1/);
    await expect(d.getByLabel(/공표 사유/)).toBeFocused();
  });

  test('[BH-dictionary-006] 공표 사유가 비거나 공백뿐 — 창의 [공표]가 흐려지고 ‘사유를 입력해야 합니다’', async ({ page, accountAuth }) => {
    P3('공표 창 — g6b-ledger G6B08 · SC-16 공표 P3');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const d = pubDlg(page);
    const go = d.getByRole('button', { name: '공표', exact: true });
    for (const v of ['', '   ']) {
      await d.getByLabel(/공표 사유/).fill(v);
      await expect(go).toHaveAttribute('aria-disabled', 'true');
      await expect(d).toContainText('사유를 입력해야 합니다');
    }
  });

  test('[BH-dictionary-010] 공표 창 [취소] · Esc — 창이 닫히고 아무것도 바뀌지 않으며 포커스는 [공표]로', async ({ page, accountAuth }) => {
    P3('공표 창 — g6b-ledger G6B08 · SC-16 공표 P3');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const n1 = await nextCha(page);
    await pubDlg(page).getByLabel(/공표 사유/).fill('취소할 사유');
    await pubDlg(page).getByRole('button', { name: '취소' }).click();
    await expect(pubDlg(page)).toHaveCount(0);
    await expect(pubBtn(page)).toBeFocused();
    await pubBtn(page).click();
    expect(await nextCha(page), '취소 뒤 차수 그대로').toBe(n1);
    await page.keyboard.press('Escape');
    await expect(pubDlg(page)).toHaveCount(0);
    await expect(pubBtn(page)).toBeFocused();
  });

  test('[BH-dictionary-011] tda가 /dictionary#publish로 열면 공표 창이 자동으로 열리고 #publish는 지워져 새로 고쳐도 다시 열리지 않는다', async ({ page, accountAuth }) => {
    P3('공표 창 · #publish — g6b-ledger G6B08 · SC-16 공표 P3');
    await open(page, accountAuth, 'tda', '/dictionary#publish');
    await expect(pubDlg(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(pubBtn(page)).toBeVisible();
    await expect(pubDlg(page)).toHaveCount(0);
  });

  test('[BH-dictionary-008] 창을 연 뒤 다른 DA(tmulti)가 먼저 공표 — [공표]는 공표하지 않고 ‘그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요’', async ({ page, accountAuth, browser }) => {
    P3('공표 경합 — g6b-ledger G6B08 · SC-16 공표 트랜잭션 P3(T-P3-202)');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const n1 = await nextCha(page);
    const other = await pageAs(browser, base(), 'tmulti');
    try {
      await gotoIdle(other, '/dictionary');
      await other.locator('main').getByRole('button', { name: '공표', exact: true }).click();
      await other.getByRole('dialog', { name: /^제정 \d+차 공표$/ }).getByLabel(/공표 사유/).fill('P3COV 먼저 공표');
      await other.getByRole('dialog', { name: /^제정 \d+차 공표$/ }).getByRole('button', { name: '공표', exact: true }).click();
      await expect(toastWith(other, `제정 ${n1}차를 공표했습니다`)).toBeVisible();
    } finally {
      await other.context().close();
    }
    await pubDlg(page).getByLabel(/공표 사유/).fill('P3COV 늦은 공표');
    await pubDlg(page).getByRole('button', { name: '공표', exact: true }).click();
    await expect(toastWith(page, '그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요')).toBeVisible();
    await expect(toastWith(page, `제정 ${n1 + 1}차를 공표했습니다`)).toHaveCount(0);
  });

  test('[BH-dictionary-009] 창을 연 뒤 새 승인이 반영되어 대상이 바뀜 — 공표하지 않고 ‘확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약을 다시 보여 드립니다’ · 요약 다시 계산', async ({ page, accountAuth }) => {
    P3('공표 대상 재확인 — g6b-ledger G6B08 · SC-16 공표 P3');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const before = Number(/항목 (\d+)개/.exec(await pubDlg(page).innerText())?.[1] ?? NaN);
    await requestDict(base(), 'P3COV 공표 중 새 반영', [{ key: 'n', kind: 'word', op: 'add', name: `${M}새반영`, abbr: 'SGINW' }]);
    await pubDlg(page).getByLabel(/공표 사유/).fill('P3COV 대상 바뀜');
    await pubDlg(page).getByRole('button', { name: '공표', exact: true }).click();
    await expect(toastWith(page, '확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약을 다시 보여 드립니다')).toBeVisible();
    await expect(pubDlg(page)).toBeVisible();
    await expect(pubDlg(page)).toContainText(`항목 ${before + 1}개`);
  });

  test('[BH-dictionary-007] 사유를 쓰고 [공표] — 차수 n+1 · 변경 내역 맨 위 ‘제정 {n+1}차 공표’ · 다른 사용자 알림 · ‘제정 {n+1}차를 공표했습니다 — 기준 시각 … · 감사 로그와 변경 내역에 기록’', async ({ page, accountAuth, browser }) => {
    P3('공표 실행 — g6b-ledger G6B08 · SC-16 공표 P3 · 알림 묶음 P3');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const n1 = await nextCha(page);
    await pubDlg(page).getByLabel(/공표 사유/).fill('P3COV 정기 공표');
    await pubDlg(page).getByRole('button', { name: '공표', exact: true }).click();
    await expect(toastWith(page, new RegExp(`^제정 ${n1}차를 공표했습니다 — 기준 시각 .+ · 감사 로그와 변경 내역에 기록`))).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expect(main(page)).toContainText(`기관 사전 제정 ${n1}차`);
    // 항목의 제정차수가 n+1
    await gotoIdle(page, sel(find(TU.name)));
    await expect(detailOf(page)).toContainText(new RegExp(`제정\\s*${n1}차`));
    // 변경 내역 맨 위 행
    await gotoIdle(page, '/dict-history');
    await expect(main(page).locator('table tbody tr').first()).toContainText(`제정 ${n1}차 공표`);
    // 다른 사용자 알림(사유 포함)
    const mod = await pageAs(browser, base(), 'tmod');
    try {
      await gotoIdle(mod, '/dictionary');
      await mod.locator('#btn-bell').click();
      await expect(mod.getByRole('menu').or(mod.getByRole('dialog')).filter({ hasText: `기관 사전 제정 ${n1}차 공표` })).toContainText('P3COV 정기 공표');
    } finally {
      await mod.context().close();
    }
  });

  test('[BH-dictionary-005] 직전 공표 이후 승인된 변경이 없을 때 — 창의 [공표]가 흐려지고 ‘직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다’', async ({ page, accountAuth }) => {
    P3('공표 창 — g6b-ledger G6B08 · SC-16 공표 P3(007 공표 뒤 상태를 쓴다)');
    await open(page, accountAuth, 'tda', '/dictionary');
    await pubBtn(page).click();
    const d = pubDlg(page);
    await d.getByLabel(/공표 사유/).fill('사유는 있음');
    await expect(d.getByRole('button', { name: '공표', exact: true })).toHaveAttribute('aria-disabled', 'true');
    await expect(d).toContainText('직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다');
  });
});

// ─────────────────────────── 내려받기 · 더 보기 ───────────────────────────
test.describe('내려받기 · 더 보기', () => {
  test('[BH-dictionary-013] [내려받기] — 메뉴가 열리고 흐리지 않은 첫 항목에 포커스 · 다시 누르기 · 바깥 클릭 · Esc(→ [내려받기] 포커스)로 닫힘 · 참고 시트 안내', async ({ page, accountAuth }) => {
    P3('사전 엑셀 내려받기 메뉴 — g6b-ledger G6B08 · SC-13 사전 엑셀 일괄 P3(DictionaryPage 머리 주석 ‘내려받기는 다른 작업 몫’)');
    await open(page, accountAuth, 'tmod', `/dictionary?q=${encodeURIComponent(M)}`);
    await dlBtn(page).click();
    await expect(dlMenu(page)).toBeVisible();
    await expect(dlBtn(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(dlMenu(page).locator('[role="menuitem"]:not([disabled]):not([aria-disabled="true"])').first()).toBeFocused();
    await expect(dlMenu(page)).toContainText('공통 항목은 ‘참고’ 시트(조회 전용)로만 들어갑니다. 신청 중 항목은 승인된 값 + ‘진행 중 신청’ 표시.');
    await dlBtn(page).click();
    await expect(dlMenu(page)).toBeHidden();
    await dlBtn(page).click();
    await main(page).getByRole('heading', { name: '표준 사전' }).click();
    await expect(dlMenu(page)).toBeHidden();
    await dlBtn(page).click();
    await page.keyboard.press('Escape');
    await expect(dlMenu(page)).toBeHidden();
    await expect(dlBtn(page)).toBeFocused();
  });

  test('[BH-dictionary-014] 내려받기 메뉴 — ‘편집용 엑셀 — 현재 검색 결과’ 아래 ‘기관 {n}건(공통 {m}건은 참고 시트) · 숨김 열(항목 ID·버전·기준본)’', async ({ page, accountAuth }) => {
    P3('사전 엑셀 내려받기 메뉴 — g6b-ledger G6B08 · SC-13 P3');
    await open(page, accountAuth, 'tmod', `/dictionary?q=${encodeURIComponent(M)}`);
    const org = (await search(base(), M, '&src=org')).length;
    const all = (await search(base(), M)).length;
    await dlBtn(page).click();
    const it = dlMenu(page).getByRole('menuitem', { name: /편집용 엑셀 — 현재 검색 결과/ });
    await expect(it).toContainText(`기관 ${org}건(공통 ${all - org}건은 참고 시트) · 숨김 열(항목 ID·버전·기준본)`);
  });

  test('[BH-dictionary-015] 현재 결과에 기관 항목이 없을 때(출처 = 공통) — ‘편집용 엑셀 — 현재 검색 결과’ 흐림 + ‘이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준은 기관에서 편집할 수 없습니다’', async ({ page, accountAuth }) => {
    P3('사전 엑셀 내려받기 메뉴 — g6b-ledger G6B08 · SC-13 P3');
    await open(page, accountAuth, 'tmod', '/dictionary?src=common');
    await dlBtn(page).click();
    const it = dlMenu(page).getByRole('menuitem', { name: /편집용 엑셀 — 현재 검색 결과/ });
    await expect(it).toHaveAttribute('aria-disabled', 'true');
    await expect(dlMenu(page)).toContainText('이 검색 결과에는 편집할 기관 항목이 없습니다 — 공통표준은 기관에서 편집할 수 없습니다');
  });

  test('[BH-dictionary-019] /dictionary#download로 열면 내려받기 메뉴가 자동으로 열리고 #download는 지워진다', async ({ page, accountAuth }) => {
    P3('사전 엑셀 내려받기 메뉴 — g6b-ledger G6B08 · SC-13 P3');
    await open(page, accountAuth, 'tmod', '/dictionary#download');
    await expect(dlMenu(page)).toBeVisible();
    await expect.poll(() => new URL(page.url()).hash).toBe('');
  });

  test('[BH-dictionary-020] [⋯ 더 보기] — ‘사전 엑셀 일괄’(/excel-import) · ‘변경 내역’(/dict-history) · ‘업로드 이력’(/uploads) 링크, 바깥 클릭 · Esc로 닫힘', async ({ page, accountAuth }) => {
    P3('머리 더 보기 메뉴 — g6b-ledger G6B08(사전 엑셀 일괄 SC-13 · 업로드 이력 SC-15 P3)');
    await open(page, accountAuth, 'tmod', '/dictionary');
    const more = main(page).locator('.page-header').getByRole('button', { name: '더 보기' });
    const menu = page.getByRole('menu').filter({ has: page.getByRole('menuitem', { name: '변경 내역' }).or(page.getByRole('link', { name: '변경 내역' })) });
    await more.click();
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link', { name: '사전 엑셀 일괄' }).or(menu.getByRole('menuitem', { name: '사전 엑셀 일괄' }))).toHaveAttribute('href', '/excel-import');
    await expect(menu.getByRole('link', { name: '변경 내역' }).or(menu.getByRole('menuitem', { name: '변경 내역' }))).toHaveAttribute('href', '/dict-history');
    await expect(menu.getByRole('link', { name: '업로드 이력' }).or(menu.getByRole('menuitem', { name: '업로드 이력' }))).toHaveAttribute('href', '/uploads');
    await main(page).getByRole('heading', { name: '표준 사전' }).click();
    await expect(menu).toBeHidden();
    await more.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });
});

// ─────────────────────────── 결과 줄 · 필터 팝오버 ───────────────────────────
test.describe('결과 줄 · 필터 팝오버', () => {
  test('[BH-dictionary-031] 검색어 · 종류 · 필터가 모두 없으면 기관 사전 최근 변경 8건만 변경일 순 · ‘검색어가 없어 기관 사전 최근 변경을 보여 줍니다’ + [전체 보기]', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await expect(resultLine(page)).toContainText('검색어가 없어 기관 사전 최근 변경을 보여 줍니다');
    await expect(resultLine(page).getByRole('button', { name: '전체 보기' })).toBeVisible();
    // 시험 자료로 기관 항목이 8개 넘게 바뀌었다(단어 4 · 용어 2 + 시드 기관 항목) — 8건만, 모두 기관, 변경일 내림차순
    await expect(rowsOf(page)).toHaveCount(8);
    const dates = await columnValues(page, '변경일');
    expect(dates, '변경일 내림차순').toEqual([...dates].sort().reverse());
    const srcs = await columnValues(page, '출처');
    expect(srcs.every((s) => s.includes('기관')), `출처가 모두 기관: ${srcs.join(',')}`).toBe(true);
  });

  test('[BH-dictionary-032] [전체 보기] — 전체 사전 · 결과 줄 ‘전체 사전(원본 폐기 · V0 삭제 보관 제외)’ · 주소 all=1', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary');
    await resultLine(page).getByRole('button', { name: '전체 보기' }).click();
    await expect(resultLine(page)).toContainText('전체 사전(원본 폐기 · V0 삭제 보관 제외)');
    await expect(page).toHaveURL((u) => u.searchParams.get('all') === '1');
    // 결과는 [전체 보기]를 누른 뒤 다시 받는다 — 결과 줄이 먼저 바뀌어도 행은 받은 뒤라 기다린다
    await expect.poll(() => rowsOf(page).count()).toBeGreaterThan(8);
  });

  test('[BH-dictionary-039] 상태 칩 — 하나만 고르고 다시 누르면 해제 · 신청 중(진행 중 걸린 항목) · 내 신청 중(새 이름 포함) · 안 씀(모델에서)', async ({ page, accountAuth }) => {
    DEFECT('‘내 신청 중’(st=mine)에 내가 올린 진행 중 추가 신청의 새 이름이 안 나옴 — API는 기존 항목의 편집 예약만 본다(apps/api/src/dict/dict.sql.ts 157 ~ 161 pend · item_reservations), 목업 · BH-039는 새 이름 포함(T-P3-038 재현: tmod 진행 중 추가 신청 삼공일라 → 필터 내 신청 중 → 행 0)');
    await open(page, accountAuth, 'tmod', `/dictionary?q=${encodeURIComponent(M)}`);
    await openFilter(page);
    const chip = (name: string) => filterPop(page).getByRole('button', { name, exact: true });
    await chip('신청 중').click();
    await expect(chip('신청 중')).toHaveAttribute('aria-pressed', 'true');
    await expect(rowOf(page, WB.name)).toHaveCount(1); // 진행 중 변경이 걸린 항목
    await expect(rowOf(page, TU.name)).toHaveCount(0);
    await chip('내 신청 중').click();
    await expect(chip('내 신청 중')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip('신청 중')).toHaveAttribute('aria-pressed', 'false');
    await expect(rowOf(page, WP.name)).toHaveCount(1); // 내가 올린 진행 중 추가 신청의 새 이름
    await expect(rowOf(page, WB.name)).toHaveCount(1);
    await chip('안 씀(모델에서)').click();
    await expect(rowOf(page, TERM.name)).toHaveCount(1);
    await expect(rowOf(page, TU.name)).toHaveCount(0); // 작업 모델에서 쓰는 용어(FB-5)
    await chip('안 씀(모델에서)').click();
    await expect(filterPop(page).locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(rowOf(page, TU.name)).toHaveCount(1);
  });

  test('[BH-dictionary-040] 도메인 그룹 — 도메인 그룹 · 분류 화면의 그룹 목록에서 고르고 그 그룹 항목만', async ({ page, accountAuth }) => {
    const doms = await search(base(), '', '&kind=domain&src=common');
    await open(page, accountAuth, 'tmod', `/dictionary?kind=domain&q=${encodeURIComponent(doms[0]!.name)}`);
    const a = await page.request.get(`/api/v1/dictionary/domain/${doms[0]!.id}`);
    const g = ((await a.json()) as { domain?: { group?: string } }).domain?.group ?? '';
    await openFilter(page);
    const pick = filterPop(page).getByLabel('도메인 그룹');
    expect(await pick.locator('option').allInnerTexts()).toContain(g);
    await pick.selectOption({ label: g });
    await expect(rowOf(page, doms[0]!.name)).toHaveCount(1);
    const other = (await pick.locator('option').allInnerTexts()).find((x) => x && x !== g && !/전체|모두/.test(x));
    if (!other) throw new Error('다른 도메인 그룹이 없다');
    await pick.selectOption({ label: other });
    await expect(rowOf(page, doms[0]!.name)).toHaveCount(0);
  });

  test('[BH-dictionary-041] 적용 범위 — ‘{시스템} 전용 + 기관 공통’ · ‘시스템 전용만’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/dictionary?q=${encodeURIComponent(M)}`);
    await openFilter(page);
    const pick = filterPop(page).getByLabel('적용 범위');
    await pick.selectOption({ label: '통합ERP 전용 + 기관 공통' });
    await expect(rowOf(page, TU.name)).toHaveCount(1); // 기관 공통 항목
    await pick.selectOption({ label: '시스템 전용만' });
    await expect(rowOf(page, TU.name)).toHaveCount(0);
  });

  test('[BH-dictionary-042] 변경일(최근 7일 · 최근 30일) — 오늘 기준 그 기간 안에 바뀐 항목만', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/dictionary?kind=word&q=${encodeURIComponent(M)}` /* 시드 공통 단어도 오늘 바뀐 것이라 수천 건 — 시험 단어가 가상 표 화면 안에 들도록 시험 접두로 좁힌다 */);
    await openFilter(page);
    for (const [label, n] of [['최근 7일', 7], ['최근 30일', 30]] as const) {
      await filterPop(page).getByLabel('변경일').selectOption({ label });
      await expect(rowOf(page, WA.name)).toHaveCount(1);
      const dates = await columnValues(page, '변경일');
      expect(dates.length).toBeGreaterThan(0);
      expect(dates.filter((d) => d.trim() < daysAgo(n)), `${label} 밖의 변경일`).toEqual([]);
    }
  });

  test('[BH-dictionary-043] 길이(10 이하 · 11~100 · 101 이상) — 도메인 / 형식의 숫자(길이)가 그 구간인 항목만', async ({ page, accountAuth }) => {
    DEFECT('목록 ‘도메인 / 형식’ 칸이 도메인 행에서 빈다 — 목업은 도메인 행에 ‘{그룹} · 타입(길이)’(app.js 1050 dom · dictionary.html 281 lenOf), 검색 결과 domainName은 연결 도메인 이름뿐(apps/api/src/dict/dict.sql.ts 213 · apps/web DictionaryPage.tsx 904) — 길이 구간을 화면 값으로 확인할 수 없다(T-P3-038 재현: /dictionary?kind=domain → 필터 길이 10 이하 → 칸 33개 모두 빈 값)');
    await open(page, accountAuth, 'tmod', '/dictionary?kind=domain');
    await openFilter(page);
    const ranges: Array<[string, (n: number) => boolean]> = [
      ['10 이하', (n) => n <= 10],
      ['11~100', (n) => n >= 11 && n <= 100],
      ['101 이상', (n) => n >= 101],
    ];
    for (const [label, inRange] of ranges) {
      await filterPop(page).getByLabel('길이').selectOption({ label });
      await page.waitForLoadState('networkidle');
      const vals = await columnValues(page, '도메인 / 형식');
      const lens = vals.map((v) => Number(/\((\d+)/.exec(v)?.[1] ?? NaN));
      expect(lens.filter((n) => !inRange(n)), `${label} 밖의 길이`).toEqual([]);
    }
  });

  test('[BH-dictionary-045] ‘원본 폐기 포함’ 체크 — 공통표준 원문에서 폐기된 항목도 보인다(기본은 숨김)', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', '/dictionary?src=common&kind=word');
    const before = Number(/(\d[\d,]*)건/.exec(await resultLine(page).innerText())?.[1]?.replace(/,/g, '') ?? NaN);
    await expect(main(page).getByText('원본 폐기', { exact: false }).locator('xpath=ancestor::tr')).toHaveCount(0);
    await openFilter(page);
    await filterPop(page).getByLabel('원본 폐기 포함').check();
    // 결과 줄은 다시 받는 동안 건수가 잠시 빈다 — 건수가 다시 그려질 때까지 기다린다
    const count = async () => Number(/(\d[\d,]*)건/.exec(await resultLine(page).innerText())?.[1]?.replace(/,/g, '') ?? NaN);
    expect(before).toBeGreaterThan(0);
    await expect.poll(count).toBeGreaterThan(before);
    await expect(page).toHaveURL((u) => u.searchParams.get('disc') === '1');
  });
});

// ─────────────────────────── 이력 탭 ───────────────────────────
test('[BH-dictionary-086] 이력 탭 — 버전의 [이 버전 엑셀] 클릭 → ‘{이름}_{버전}.xlsx — 그 버전의 값’ 알림', async ({ page, accountAuth }) => {
  P3('버전 엑셀 — g6b-ledger G6B08(사전 엑셀 SC-13 P3)');
  const w = find(WA.name);
  await open(page, accountAuth, 'tmod', sel(w));
  await detailOf(page).getByRole('tab', { name: /^이력/ }).click();
  await detailOf(page).getByRole('button', { name: '이 버전 엑셀' }).first().click();
  await expect(toastWith(page, new RegExp(`^${WA.name}_V${w.ver}\\.xlsx — 그 버전의 값`))).toBeVisible();
});

// ─────────────────────────── 모델에서 쓰는 용어(FB-4 · FB-5) ───────────────────────────
test.describe('모델에서 쓰는 용어', () => {
  test('[BH-dictionary-215] ‘사용 여부’ 열 = 저장된 작업 모델을 읽어 센 수 — 목록 · 사용처 탭 숫자가 같고, 모델에서 안 쓰는 용어는 ‘안 씀’, 다른 시스템 DA(tda2)도 같은 수', async ({ page, accountAuth }) => {
    for (const id of ['tmod', 'tda2']) {
      await open(page, accountAuth, id, `/dictionary?q=${encodeURIComponent(M)}`);
      // 셀 값을 정확히(‘사용 중 11’ 같은 값은 통과하지 않게, TP3031-02)
      await expect(await cellOf(page, TU.name, '사용 여부'), `${id} — ${TU.name} 사용 여부`).toHaveText('사용 중 1');
      await expect(await cellOf(page, TERM.name, '사용 여부'), `${id} — ${TERM.name} 사용 여부`).toHaveText('안 씀');
      await gotoIdle(page, sel(find(TU.name)));
      const use = detailOf(page).getByRole('tab', { name: /^사용처/ });
      await expect(use).toHaveText('사용처 1');
      await use.click();
      // 탭 안의 수도 목록 · 탭 머리와 같다
      await expect(detailOf(page).getByRole('tabpanel')).toContainText('사용처 1곳');
    }
  });

  test('[BH-dictionary-215] 사용처 탭 = 실제 사용처 목록(영역 › 엔터티.컬럼) · ‘안 씀(모델에서)’ 필터에 모델에서 안 쓰는 용어만', async ({ page, accountAuth }) => {
    // 행 전체를 위 시험 하나로 통과로 세지 않게 화면에 없는 부분을 나눴다(TP3031-02). 삭제 막힘 · 경고는 BH-dictionary-216 · 102, 표에서 고치기 수는 dict-grid-013 · 014가 본다.
    test.fixme(true, 'F-837 빠진 기능: 사용처 탭이 ‘사용처 n곳’ 수만 보이고 위치 · 엔터티 · 컬럼 목록이 없음(DictionaryPage 사용처 탭) · 상태 필터에 ‘안 씀(모델에서)’ 칩 없음');
    await open(page, accountAuth, 'tmod', sel(find(TU.name)));
    await detailOf(page).getByRole('tab', { name: /^사용처/ }).click();
    const list = detailOf(page).getByRole('tabpanel').getByRole('listitem');
    await expect(list).toHaveCount(1);
    await expect(list.first()).toContainText(`${AREA} › ${ENT.name}.${TU.name}`);
    // ‘안 씀(모델에서)’ 필터 — 모델에서 안 쓰는 용어는 들어가고 쓰는 용어는 빠진다
    await gotoIdle(page, `/dictionary?q=${encodeURIComponent(M)}`);
    await openFilter(page);
    await filterPop(page).getByRole('button', { name: '안 씀(모델에서)', exact: true }).click();
    await page.waitForLoadState('networkidle');
    await expect(rowOf(page, TERM.name)).toHaveCount(1);
    await expect(rowOf(page, TU.name)).toHaveCount(0);
  });

  test('[BH-dictionary-216] 모델에서 쓰는 기관 용어 [삭제 담기] — 확인 창 ‘모델에서 쓰는 용어 삭제’(작업본 · 결재 중 · 확정본 + 안내) · 취소면 그대로 · [경고를 확인하고 담기]면 삭제 행', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', sel(find(TU.name)));
    const del = detailOf(page).getByRole('button', { name: '삭제 담기' });
    const dlg = page.getByRole('dialog', { name: '모델에서 쓰는 용어 삭제' });
    await del.click();
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(/작업본 1/);
    await expect(dlg).toContainText(`${AREA} › ${ENT.name}`);
    await expect(dlg).toContainText(/결재 중 0/);
    await expect(dlg).toContainText(/확정본 0/);
    await expect(dlg).toContainText('작업본은 일괄로 고치지 않고 표준 연결 끊김(재검토)으로 판정');
    await expect(dlg).toContainText('결재 중 문서는 결재함에 경고가 뜨고');
    await expect(dlg).toContainText('확정본은 당시 표준 그대로');
    await dlg.getByRole('button', { name: '취소' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(basketRows(page)).toHaveCount(0);
    await del.click();
    await dlg.getByRole('button', { name: '경고를 확인하고 담기' }).click();
    await expect(basketRows(page).filter({ hasText: TU.name })).toContainText('삭제');
  });

  test('[BH-dictionary-109] 변경 폼 — 사용처가 있는 용어의 도메인을 바꾸면 ‘사용처 {n}곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토’', async ({ page, accountAuth }) => {
    DEFECT('변경 폼에 도메인 · 물리 타입 변경의 사용처 경고가 없음(apps/web dictionary 변경 폼)');
    await open(page, accountAuth, 'tmod', sel(find(TU.name)));
    await detailOf(page).getByRole('button', { name: '변경 담기' }).click();
    await expect(page.locator('#chg-body')).toBeVisible();
    await page.locator('#chg-body').getByLabel('도메인', { exact: true }).fill(dom2);
    await expect(page.locator('#chg-body')).toContainText('사용처 1곳의 타입이 바뀝니다 — 승인 뒤 모델에서 재검토');
    // 사용처가 없는 용어는 같은 변경에 경고가 없다
    await gotoIdle(page, sel(find(TERM.name)));
    await detailOf(page).getByRole('button', { name: '변경 담기' }).click();
    await page.locator('#chg-body').getByLabel('도메인', { exact: true }).fill(dom2);
    await expect(page.locator('#chg-body')).not.toContainText('곳의 타입이 바뀝니다');
  });
});

// ─────────────────────────── 도메인 폼 ───────────────────────────
test('[BH-dictionary-155] 도메인 폼 — 시스템 전용 타입인데 적용 범위가 다르면 ‘{X}는 {시스템} 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음’ 막힘', async ({ page, accountAuth }) => {
  P3('시스템 전용 논리 타입 — g6b-ledger G6B09(시드 · 만드는 화면/API 없음, 데이터 타입 화면 P3)');
  await open(page, accountAuth, 'tmod', '/dictionary?req=domain');
  const form = page.getByRole('complementary', { name: '바구니 · 신청하기' }).locator('.rq-form[data-rq="domain"]');
  await expect(form).toBeVisible();
  const type = form.getByLabel(/물리 타입|데이터 타입/).first();
  const opt = (await type.locator('option').allInnerTexts()).find((x) => /전용/.test(x));
  if (!opt) throw new Error('시스템 전용 타입 선택지가 없다');
  await type.selectOption({ label: opt });
  await form.getByLabel('적용 범위').selectOption({ label: '기관 공통' });
  await expect(form).toContainText(/는 .+ 전용 타입 — 도메인도 같은 시스템 전용으로만 만들 수 있음/);
  await expect(form.getByRole('button', { name: /담기/ })).toHaveAttribute('aria-disabled', 'true');
});

// ─────────────────────────── 사전 표(dict-grid) 도메인분류 탭 ───────────────────────────
test.describe('사전 표 — 도메인분류 탭(MD-02 · MD-03)', () => {
  test('[BH-dict-grid-013] 도메인분류 탭 — 열: 분류명 · 도메인그룹 · 연결 형식단어 · 설명', async ({ page, accountAuth }) => {
    DEFECT('dict-grid 도메인분류 탭이 없음(DictGridPage 머리 주석 ‘도메인분류 탭(계약 없음)은 만들지 않는다’)');
    await open(page, accountAuth, 'tmod', '/dict-grid');
    await page.getByRole('tab', { name: /^도메인분류/ }).click();
    const th = (await main(page).locator('table thead th').allInnerTexts()).map((x) => x.trim()).filter(Boolean);
    for (const h of ['분류명', '도메인그룹', '연결 형식단어', '설명']) expect(th, `열 ${h}`).toContain(h);
    expect(th.indexOf('분류명')).toBeLessThan(th.indexOf('도메인그룹'));
    expect(th.indexOf('도메인그룹')).toBeLessThan(th.indexOf('연결 형식단어'));
    expect(th.indexOf('연결 형식단어')).toBeLessThan(th.indexOf('설명'));
  });

  test('[BH-dict-grid-014] 도메인분류 — 같은 이름 분류 · 빈 형식단어 · 형식단어가 아닌 단어 · 그룹 없음 오류', async ({ page, accountAuth }) => {
    DEFECT('dict-grid 도메인분류 탭이 없음(계약 없음) — 오류 검사도 화면에 없음');
    await open(page, accountAuth, 'tmod', '/dict-grid');
    await page.getByRole('tab', { name: /^도메인분류/ }).click();
    const grid = main(page).locator('table').first();
    const firstName = (await grid.locator('tbody tr').first().locator('td').nth(1).innerText()).trim();
    await main(page).getByRole('button', { name: /행 추가/ }).click();
    const row = grid.locator('tbody tr').last();
    await row.getByLabel(/분류명/).fill(firstName);
    await expect(main(page)).toContainText('같은 이름의 분류가 있음');
    await expect(main(page)).toContainText('연결 형식단어가 비어 있음');
    await expect(main(page)).toContainText('도메인 그룹을 고르세요');
    await row.getByLabel(/연결 형식단어/).fill(WA.name);
    await expect(main(page)).toContainText(new RegExp(`['‘]${WA.name}['’]은 형식단어가 아님`));
  });
});
