// T-P3-031 — P1 ~ P2 추적 행 시험 채우기(F-837 · D-093): 결재함(SC-20 · PN-21) · 표준 맞추기(SC-34) 행.
// 기대 = 목업 docs/ux/mockups/approvals.html(박스 248 ~ 249 · 통계 307 · 915 · 삭제 표준 경고 544) · standardize.html(비대상 창 74 · 미반영 띠 126 ·
//   적용 요약 352 · 399) + docs/impl/trace/behaviors/approvals.json · standardize.json 문장. 구현 코드에서 기대를 베끼지 않는다.
//   제품이 아직 못 하는 행은 단언을 약하게 바꾸지 않고 본문 첫 줄 test.fixme(이유)로 둔다(F-837 분류: ‘제품 결함’ / ‘P3 미룸’).
// - 실제 API · 실제 DB. 파일 시작에 worktree DB를 시드 TEMPLATE으로 되돌린다(behaviors = chromium-db 프로젝트, 차례로).
// - 시험 자료는 API로만 만든다(DB 직접 쓰기 없음): tmod 신청 → 결재선 승인 → 반영, 사용처는 엑셀 정의서 가져오기(새 영역).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, expect, gotoIdle, importModel, makeSystem, ok, pageAs, requestDict, search, toastWith, waitUsage, type Found, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

// afterAll은 등록 순서대로 돈다 — 워커 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다(ddl-ms-g6b15 방식, TP3031-04)
let worker: ChildProcess | null = null;
test.afterAll('가져오기 워커 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

// ── 시험 자료(이름 접두 ‘삼공비’ = T-P3-031 b) ──
const M = '삼공비';
const WA = { name: `${M}가`, abbr: 'SGBA' };
const WG = { name: `${M}마`, abbr: 'SGBG' };
const WH = { name: `${M}바`, abbr: 'SGBH' };
const TU = { name: `${WG.name}${WH.name}`, abbr: `${WG.abbr}_${WH.abbr}` }; // 174 — 삭제 신청(진행 중)
const TU2 = { name: `${WH.name}${WG.name}`, abbr: `${WH.abbr}_${WG.abbr}` }; // 173 — 확정 신청 뒤 삭제 반영
const TU3 = { name: `${WA.name}${WG.name}`, abbr: `${WA.abbr}_${WG.abbr}` }; // 121 — 변경 반영
const SYS = 'ERP';
const AREA1 = '삼공비사용처';
const AREA2 = '삼공비확정';
const AREA3 = '삼공비통계'; // 172 — 확정 신청 → DA 승인 → 업무 검토 단계
const ENT = { phys: 'SGB_USE', name: '삼공비사용' };
const NS_N = 12; // 표준 맞추기 일괄 요약(10건 이상 — BH-standardize-056)
const P3 = (why: string) => test.fixme(true, `F-837 P3 미룸: ${why}`);
const DEFECT = (why: string) => test.fixme(true, `F-837 제품 결함: ${why}`);

let ids: Record<string, Found> = {};
let area1 = '';
let area2 = '';
let area3 = '';
const find = (name: string) => {
  const f = ids[name];
  if (!f) throw new Error(`시험 자료 없음: ${name}`);
  return f;
};
const base = () => test.info().project.use.baseURL!;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const dom = (await search(base(), '', '&kind=domain&src=common'))[0]?.name;
  if (!dom) throw new Error('공통 도메인이 없다');
  const word = (k: string, w: { name: string; abbr: string }): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  const term = (k: string, t: { name: string; abbr: string }, parts: string[]): Item => ({ key: k, kind: 'term', op: 'add', name: t.name, abbr: t.abbr, dom, parts });
  await requestDict(base(), 'P3COVB 단어', [word('a', WA), word('g', WG), word('h', WH)]);
  await requestDict(base(), 'P3COVB 용어', [term('u', TU, [WG.name, WH.name]), term('v', TU2, [WH.name, WG.name]), term('w', TU3, [WA.name, WG.name])]);
  ids = Object.fromEntries((await search(base(), M, '&src=org')).map((f) => [f.name, f]));
  worker = await startImportWorker();
  await makeSystem(base(), SYS, '통합ERP');
  const col = (c: string, cl: string) => ({ table_name: ENT.phys, table_logical_name: ENT.name, column_name: c, column_logical_name: cl, data_type: 'VARCHAR2(20)' });
  area1 = await importModel(base(), SYS, AREA1, [
    col(TU.abbr, TU.name),
    col(TU3.abbr, TU3.name),
    // 사전에 없는 이름(미준수) — 표준 맞추기 일괄 처리 대상
    ...Array.from({ length: NS_N }, (_, i) => col(`SGB_NS${String(i).padStart(2, '0')}`, `삼공비미등록${String.fromCharCode(0xac00 + i * 28)}값`)),
  ]);
  area2 = await importModel(base(), SYS, AREA2, [{ table_name: 'SGB_CF', table_logical_name: '삼공비확정', column_name: TU2.abbr, column_logical_name: TU2.name, data_type: 'VARCHAR2(20)' }]);
  area3 = await importModel(base(), SYS, AREA3, [{ table_name: 'SGB_ST', table_logical_name: '삼공비통계', column_name: TU3.abbr, column_logical_name: TU3.name, data_type: 'VARCHAR2(20)' }]);
  for (const t of [TU, TU2, TU3]) await waitUsage(base(), find(t.name));
});

// ── 화면 도우미 ──
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const docPanel = (p: Page) => p.getByRole('complementary', { name: '결재 문서' });
const boxBtn = (p: Page, box: string) => p.locator(`main [data-box="${box}"]`);
async function docTab(p: Page, name: string | RegExp) {
  const t = docPanel(p).getByRole('tab', { name });
  await t.click();
  await expect(t).toHaveAttribute('aria-selected', 'true');
  return docPanel(p).getByRole('tabpanel');
}
/** 엑셀 일괄 문서(사전 엑셀 일괄 SC-13 신청) — 결재함 전체 상자에서 type = excel 문서 */
async function excelDoc(req: APIRequestContext): Promise<{ id: string; upload: string; req: string }> {
  const l = await ok<{ items: Array<{ id: string; type: string; upload?: string; req: string }> }>(await req.get('/api/v1/approvals?box=all&limit=100'), '결재 문서 목록');
  const d = l.items.find((x) => x.type === 'excel');
  if (!d?.upload) throw new Error('엑셀 일괄 문서 없음 — 사전 엑셀 일괄(SC-13) 신청을 먼저 만들어야 한다');
  return { id: d.id, upload: d.upload, req: d.req };
}
async function versionsOf(req: APIRequestContext, area: string): Promise<Array<{ ver: number; rev: number; state: string }>> {
  return (await ok<{ items: Array<{ ver: number; rev: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
}
/** 작업 버전 확정 신청(API) — 반환 = 결재 문서 id */
async function submitArea(req: APIRequestContext, area: string, why: string): Promise<string> {
  const post = async (seq: number) => {
    const v = (await versionsOf(req, area)).find((x) => x.state === 'edit')!;
    return req.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: why, why } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  return (await ok<{ docId: string }>(r, '확정 신청')).docId;
}

// ─────────────────────────── 결재함 ───────────────────────────
test.describe('결재함', () => {
  test('[BH-approvals-005] ‘집계’ 박스 — tda · town · tadm에게 보이고 tmod · taud · tview는 숨김, 그 사람의 box=stats는 ‘내 신청’으로 열림', async ({ page, accountAuth }) => {
    P3('집계 박스 — g6b-ledger G6B10(01-task-list MD-37 P3) · ApprovalsPage 머리 주석 ‘만들지 않음: 집계(P3)’');
    for (const id of ['tda', 'town', 'tadm']) {
      await open(page, accountAuth, id, '/approvals');
      await expect(boxBtn(page, 'stats'), `${id}에게 집계`).toBeVisible();
      await expect(boxBtn(page, 'stats')).toContainText('집계');
    }
    for (const id of ['tmod', 'taud', 'tview']) {
      await open(page, accountAuth, id, '/approvals?box=stats');
      await expect(boxBtn(page, 'stats'), `${id}에게 집계 숨김`).toHaveCount(0);
      await expect(boxBtn(page, 'mine'), `${id} box=stats → 내 신청`).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('[BH-approvals-049] 엑셀 일괄 문서 상세 머리 — 올린 사람 · DA에게는 ‘업로드 UP-…’ 링크(/uploads), 그 밖의 사람에게는 ‘원본 파일은 올린 사람과 DA만 볼 수 있습니다’', async ({ page, accountAuth }) => {
    P3('엑셀 일괄 문서 — g6b-ledger G6B10(사전 엑셀 일괄 S-23 P3)');
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da).finally(() => da.dispose());
    for (const id of [doc.req, 'tda']) {
      await open(page, accountAuth, id, `/approvals?doc=${doc.id}`);
      await expect(docPanel(page).getByRole('link', { name: `업로드 ${doc.upload}` })).toHaveAttribute('href', new RegExp(`^/uploads.*${doc.upload}`));
    }
    await open(page, accountAuth, 'town', `/approvals?doc=${doc.id}`);
    await expect(docPanel(page).getByRole('link', { name: /업로드 UP-/ })).toHaveCount(0);
    await expect(docPanel(page)).toContainText(`업로드 ${doc.upload}: 원본 파일은 올린 사람과 DA만 볼 수 있습니다`);
  });

  test('[BH-approvals-075] 엑셀 일괄 문서 항목 탭 — 고정 요약 ‘신규 · 변경 · 후보 확정 · 사용 중지 · 보류 · 제외’ 수 · 업로드 링크 · ‘기준본 …’이 항목 카드 위에', async ({ page, accountAuth }) => {
    P3('엑셀 일괄 문서 — g6b-ledger G6B10(사전 엑셀 일괄 S-23 P3)');
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da).finally(() => da.dispose());
    await open(page, accountAuth, 'tda', `/approvals?doc=${doc.id}`);
    const pane = await docTab(page, /^항목/);
    for (const k of ['신규', '변경', '후보 확정', '사용 중지', '보류', '제외']) await expect(pane).toContainText(new RegExp(`${k}\\s*\\d+`));
    await expect(pane.getByRole('link', { name: new RegExp(doc.upload) })).toBeVisible();
    await expect(pane).toContainText(/기준본 /);
    // 요약이 항목 카드보다 위
    const sumY = (await pane.getByText('후보 확정').first().boundingBox())!.y;
    const cardY = (await pane.locator('.card, [data-item]').first().boundingBox())!.y;
    expect(sumY).toBeLessThan(cardY);
  });

  test('[BH-approvals-122] 엑셀 일괄 문서 반영 — 업로드 묶음 ‘반영됨’ · 알림 [반영본 내려받기](‘반영본_UP-….xlsx. 새 버전·ID가 들어간 편집용 엑셀’) · 신청자 알림 ‘엑셀 원본을 반영본으로 맞추세요’', async ({ page, accountAuth, browser }) => {
    P3('엑셀 일괄 문서 반영 · 업로드 이력 · 알림 — g6b-ledger G6B10(S-23 P3) · 알림 묶음 P3');
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da).finally(() => da.dispose());
    await open(page, accountAuth, 'tda', `/approvals?doc=${doc.id}`);
    await docPanel(page).getByRole('button', { name: '승인', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '승인', exact: true }).click();
    await expect(toastWith(page, '반영본 내려받기')).toBeVisible();
    await expect(toastWith(page, `반영본_${doc.upload}.xlsx. 새 버전·ID가 들어간 편집용 엑셀`)).toBeVisible();
    await gotoIdle(page, '/uploads');
    await expect(page.locator('main tr').filter({ hasText: doc.upload })).toContainText('반영됨');
    const r = await pageAs(browser, base(), doc.req);
    try {
      await gotoIdle(r, '/approvals');
      await r.locator('#btn-bell').click();
      await expect(r.getByText('엑셀 원본을 반영본으로 맞추세요')).toBeVisible();
    } finally {
      await r.context().close();
    }
  });

  test('[BH-approvals-121] 사용 중인 기존 항목 변경이 반영되면 모델러 전원(tmod · tmodin)에게 문서당 한 건 ‘{문서} 사전 반영. 사용 중인 항목 1건 변경’ 알림(표준 맞추기 링크)', async ({ browser }) => {
    P3('알림 — 서버 알림 통로 없음(apply.service outbox ‘W1 처리기 없음 = 전달 표시만’) · D-091 덧붙임 알림 묶음 P3');
    const t = find(TU3.name);
    const doc = await requestDict(base(), 'P3COVB 사용 중 변경', [{ key: 'c', kind: 'term', op: 'change', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver, after: { description: '사용 중 항목 변경' } }]);
    for (const id of ['tmod', 'tmodin']) {
      const p = await pageAs(browser, base(), id);
      try {
        await gotoIdle(p, '/approvals');
        await p.locator('#btn-bell').click();
        const n = p.getByText(`${doc.id} 사전 반영. 사용 중인 항목 1건 변경`);
        await expect(n, `${id} 알림`).toHaveCount(1);
        await expect(p.getByRole('link', { name: /표준 맞추기/ }).filter({ has: n }).or(p.locator('a[href^="/standardize"]').filter({ hasText: doc.id }))).toHaveCount(1);
      } finally {
        await p.context().close();
      }
    }
  });

  test('[BH-approvals-172] 결재 통계 — 단계별 대기에 ‘업무 검토 대기’(업무 검토 단계 문서가 있을 때) · 대기 일수 기준(업무 검토 = DA 승인부터 · 최종 = 앞 단계 승인부터)', async ({ page, accountAuth }) => {
    P3('결재 통계(집계 박스) — g6b-ledger G6B10 집계 P3 · ApprovalsPage ‘만들지 않음: 집계(P3)’');
    // 업무 검토 단계는 모델 확정 문서에만 붙는다(결재선 line에 biz) — 확정 신청 → DA 승인
    const mod = await apiLogin(base(), 'tmod');
    const docId = await submitArea(mod, area3, 'P3COVB 업무 검토 대기').finally(() => mod.dispose());
    const da = await apiLogin(base(), 'tda');
    try {
      const d0 = await ok<{ doc: { rev: number } }>(await da.get(`/api/v1/approvals/${docId}`), '문서');
      const after = await ok<{ step: string }>(await da.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d0.doc.rev) }, data: {} }), 'DA 승인');
      expect(after.step, 'DA 승인 뒤 업무 검토 단계').toBe('biz');
    } finally {
      await da.dispose();
    }
    await open(page, accountAuth, 'tda', '/approvals?box=stats');
    const stats = page.locator('main');
    await expect(stats).toContainText(/업무 검토 대기\s*1/);
    await expect(stats).toContainText('업무 검토 = DA 승인부터');
    await expect(stats).toContainText('최종 = 앞 단계 승인부터');
  });

  test('[BH-approvals-174] 사전 신청 영향 탭 — 모델에서 쓰는 용어의 삭제 항목 아래 ‘삭제되면 작업본 1곳 · 결재 중 0건 · 확정본 0버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로’', async ({ page, accountAuth }) => {
    const t = find(TU.name);
    const doc = await requestDict(base(), 'P3COVB 사용 중 용어 삭제', [{ key: 'd', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }], 'none');
    await open(page, accountAuth, 'tda', `/approvals?doc=${doc.id}`);
    const pane = await docTab(page, /^영향/);
    // 해당 용어의 삭제 행 안에서 본다(TP3031-03) — 목업 approvals.html 494 문구 전체
    const row = pane.getByRole('listitem').filter({ has: page.locator('.it-nm').getByText(t.name, { exact: true }) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(`용어 삭제`);
    const warns = row.locator('.u-warning');
    await expect(warns).toHaveCount(1);
    await expect(warns.first()).toBeVisible();
    await expect(warns.first()).toHaveText('삭제되면 작업본 1곳 · 결재 중 0건 · 확정본 0버전 — 작업본은 표준 연결 끊김(재검토)으로 바뀌고 확정본은 그대로(FB-4)');
    // 일반 삭제 경고는 함께 나오지 않는다
    await expect(row).not.toContainText('삭제 대상인데 아직 쓰는 곳이 있음');
  });

  test('[BH-approvals-173] 모델 확정 문서 — 제출 사본이 신청 뒤 삭제된 용어를 쓰면 항목 탭 위 ‘신청 뒤 삭제된 표준 1건 — {엔터티.속성} … 표준 연결 끊김(미준수)’ 경고 · 재검사 미준수 수에 포함', async ({ page, accountAuth }) => {
    P3('제품에 없음 — 결재 문서 화면에 ‘신청 뒤 삭제된 표준 n건’ 경고가 없다(apps/web · apps/api에 문구 없음, 2026-12-11 확인). 모델 화면의 연결 끊김은 T-P3-015a로 들어왔다 · F-809');
    const mod = await apiLogin(base(), 'tmod');
    const docId = await submitArea(mod, area2, 'P3COVB 확정 신청').finally(() => mod.dispose());
    const t = find(TU2.name);
    await requestDict(base(), 'P3COVB 확정 중 용어 삭제', [{ key: 'd', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }]);
    await open(page, accountAuth, 'tda', `/approvals?doc=${docId}`);
    await expect(docPanel(page)).toContainText(new RegExp(`신청 뒤 삭제된 표준 1건 — .*삼공비확정\\.${TU2.name}`));
    await expect(docPanel(page)).toContainText('지금 기준으로 표준 연결 끊김(미준수)입니다 — 반려해 다시 맞추게 하거나, 승인하면 확정본에 그대로 남습니다');
    await expect(docPanel(page)).toContainText(/미준수 [1-9]\d*/);
  });
});

// ─────────────────────────── 표준 맞추기 ───────────────────────────
test.describe('표준 맞추기', () => {
  const rowsSel = (p: Page) => p.locator('#rows input[type="checkbox"]:not([disabled])');

  test('[BH-standardize-035] 비대상으로 지정 창 — ‘표준 제외 규칙에 추가 신청’ 체크 후 지정 → ‘같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다’', async ({ page, accountAuth }) => {
    DEFECT('비대상 창의 ‘표준 제외 규칙에 추가 신청’ 체크가 흐림(‘준비 중’) — StdDialogs na-rule disabled');
    await open(page, accountAuth, 'tmod', `/standardize?area=${area1}`);
    await rowsSel(page).first().check();
    await page.locator('#sd-more').click();
    await page.getByRole('menu').getByRole('menuitem', { name: '비대상으로 지정' }).or(page.locator('#sd-na')).first().click();
    const dlg = page.locator('#mo-na');
    await expect(dlg).toBeVisible();
    await dlg.locator('#na-why').fill('P3COVB 코드성 칸');
    await dlg.locator('#na-rule').check();
    await dlg.locator('#na-go').click();
    await expect(toastWith(page, '같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다')).toBeVisible();
  });

  test('[BH-standardize-056] 고른 행 중 용어 신청 묶음 · 후보 등록이 합쳐 10건 이상 — 요약 줄 ‘많을 때는 용어 자동분석이 … — [그쪽으로]’(마법사로) · 신청 · 후보 등록은 그대로 가능', async ({ page, accountAuth }) => {
    P3('[그쪽으로] = 용어 자동분석 마법사(SC-35, 01-task-list P3 · T-P3-603) — 요약 줄 안내도 함께 없음');
    await open(page, accountAuth, 'tmod', `/standardize?area=${area1}`);
    // 사전에 없는 이름 12건을 후보 등록으로
    for (const s of await page.locator('#rows select[aria-label$="처리 방법"]').all()) {
      const opts = await s.locator('option').allInnerTexts();
      const cand = opts.find((o) => /후보 등록/.test(o));
      if (cand) await s.selectOption({ label: cand });
    }
    await page.locator('#sd-all').check();
    await page.locator('#sd-apply').click();
    const dlg = page.getByRole('dialog', { name: '표준 맞추기 적용' });
    await expect(dlg).toContainText(new RegExp(`${NS_N}\\s*후보 등록`));
    await expect(dlg).toContainText('많을 때는 용어 자동분석이 단어 분해 · 새 단어 지정까지 한 번에 합니다 —');
    await expect(dlg.getByRole('button', { name: '적용', exact: true })).toBeEnabled();
    await dlg.getByRole('button', { name: '그쪽으로' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('area') === area1);
  });

  test('[BH-standardize-058] 용어 자동분석 결과가 아직 모델에 반영되지 않은 채 열면 — 경고 띠 ‘용어 자동분석 결과 N건이 아직 모델에 반영되지 않았습니다 — …’ + [모델에 반영](모델 화면으로)', async ({ page, accountAuth }) => {
    P3('용어 자동분석 마법사(SC-35, 01-task-list P3 · T-P3-603) — 미반영 결과를 만들 화면이 없음');
    await open(page, accountAuth, 'tmod', `/term-wizard?area=${area1}`);
    await page.getByRole('button', { name: /모델에 반영/ }).click();
    await gotoIdle(page, `/standardize?area=${area1}`);
    const band = page.locator('.banner.warning').filter({ hasText: '아직 모델에 반영되지 않았습니다' });
    await expect(band).toContainText(/용어 자동분석 결과 \d+건이 아직 모델에 반영되지 않았습니다 — 모델 화면을 열면 반영되고, 그 뒤 이 화면의 분석에도 들어갑니다\./);
    await band.getByRole('link', { name: '모델에 반영' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area1);
  });
});
