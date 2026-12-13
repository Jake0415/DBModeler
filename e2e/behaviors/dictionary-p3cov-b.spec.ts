// T-P3-031 — P1 ~ P2 추적 행 시험 채우기(F-837 · D-093): 결재함(SC-20 · PN-21) · 표준 맞추기(SC-34) 행.
// 기대 = 목업 docs/ux/mockups/approvals.html(박스 248 ~ 249 · 통계 307 · 915 · 삭제 표준 경고 544) · standardize.html(비대상 창 74 · 미반영 띠 126 ·
//   적용 요약 352 · 399) + docs/impl/trace/behaviors/approvals.json · standardize.json 문장. 구현 코드에서 기대를 베끼지 않는다.
//   제품이 아직 못 하는 행은 단언을 약하게 바꾸지 않고 본문 첫 줄 test.fixme(이유)로 둔다(F-837 분류: ‘제품 결함’ / ‘P3 미룸’).
// - 실제 API · 실제 DB. 파일 시작에 worktree DB를 시드 TEMPLATE으로 되돌린다(behaviors = chromium-db 프로젝트, 차례로).
// - 시험 자료는 API로만 만든다(DB 직접 쓰기 없음): tmod 신청 → 결재선 승인 → 반영, 사용처는 엑셀 정의서 가져오기(새 영역).
import { execFileSync, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { approveAll, readyBatch, submitApi } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, expect, gotoIdle, importModel, makeSystem, ok, pageAs, requestDict, search, toastWith, waitUsage, type Found, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

// afterAll은 등록 순서대로 돈다 — 워커 종료를 DB 복원(resetScenarioBeforeAll)보다 먼저 등록한다(ddl-ms-g6b15 방식, TP3031-04)
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
test.afterAll('가져오기 워커 · collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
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
/** 확정 신청할 수 있게(모델 검증 — 정의 · 설명 · PK) 채우는 칸 */
const DEF = { pk_yn: 'Y', required: 'Y', table_description: 'P3COVB 시험 엔터티', description: 'P3COVB 시험 속성' };
const NS_N = 12; // 표준 맞추기 일괄 요약(10건 이상 — BH-standardize-056)
const P3 = (why: string) => test.fixme(true, `F-837 P3 미룸: ${why}`);
const DEFECT = (why: string) => test.fixme(true, `F-837 제품 결함: ${why}`);

let ids: Record<string, Found> = {};
let area1 = '';
let area2 = '';
let area3 = '';
let excelFinal = '';
let excelDa = '';
let excelBaseline = '';
const find = (name: string) => {
  const f = ids[name];
  if (!f) throw new Error(`시험 자료 없음: ${name}`);
  return f;
};
const base = () => test.info().project.use.baseURL!;

test.beforeAll(async () => {
  test.setTimeout(300_000);
  const dom = '명V20'; // 가져오는 컬럼(VARCHAR2 20)과 같은 규격 — 확정 신청의 표준 판정을 넘기려고
  if (!(await search(base(), dom, '&kind=domain&src=common')).some((x) => x.name === dom)) throw new Error(`공통 도메인 ${dom}이 없다`);
  const word = (k: string, w: { name: string; abbr: string }): Item => ({ key: k, kind: 'word', op: 'add', name: w.name, abbr: w.abbr });
  const term = (k: string, t: { name: string; abbr: string }, parts: string[]): Item => ({ key: k, kind: 'term', op: 'add', name: t.name, abbr: t.abbr, dom, parts });
  await requestDict(base(), 'P3COVB 단어', [word('a', WA), word('g', WG), word('h', WH)]);
  await requestDict(base(), 'P3COVB 용어', [term('u', TU, [WG.name, WH.name]), term('v', TU2, [WH.name, WG.name]), term('w', TU3, [WA.name, WG.name])]);
  ids = Object.fromEntries((await search(base(), M, '&src=org')).map((f) => [f.name, f]));
  worker = await startImportWorker();
  // 확정 신청은 공동 편집 서버(collab)에서 제출 사본을 받는다
  const envProblem = collabEnvProblem();
  expect(envProblem, envProblem ?? '').toBeNull();
  collab = await startFixedCollab();
  await makeSystem(base(), SYS, '통합ERP');
  const col = (c: string, cl: string) => ({ table_name: ENT.phys, table_logical_name: ENT.name, column_name: c, column_logical_name: cl, data_type: 'VARCHAR2(20)' });
  area1 = await importModel(base(), SYS, AREA1, [
    col(TU.abbr, TU.name),
    col(TU3.abbr, TU3.name),
    // 사전에 없는 이름(미준수) — 표준 맞추기 일괄 처리 대상
    ...Array.from({ length: NS_N }, (_, i) => col(`SGB_NS${String(i).padStart(2, '0')}`, `삼공비미등록${String.fromCharCode(0xac00 + i * 28)}값`)),
  ]);
  area2 = await importModel(base(), SYS, AREA2, [{ table_name: 'SGB_CF', table_logical_name: '삼공비확정', column_name: TU2.abbr, column_logical_name: TU2.name, data_type: 'VARCHAR2', length: '20', ...DEF }]);
  area3 = await importModel(base(), SYS, AREA3, [{ table_name: 'SGB_ST', table_logical_name: '삼공비통계', column_name: TU3.abbr, column_logical_name: TU3.name, data_type: 'VARCHAR2', length: '20', ...DEF }]);
  for (const t of [TU, TU2, TU3]) await waitUsage(base(), find(t.name));
  // 엑셀 일괄 문서 둘 — tmod이 올려 신청. 최종 승인이 있는 것(049 — 결재선의 town도 본다) · 없는 것(122 — DA 승인으로 반영, 결재선은 낼 때 굳는다)
  const m = await apiLogin(base(), 'tmod');
  const excel = async (tail: string, abbr: string, extra: Record<string, string> = {}) =>
    submitApi(m, (await readyBatch(m, 'word', `P3COVB-${abbr}.xlsx`, await smallXlsx(WORD_HEAD, [[`${M}${tail}`, abbr, `${abbr} word`, '엑셀로 올린 단어']]), extra)).id, `P3COVB 엑셀 ${tail}`);
  try {
    await finalDict(true);
    // 편집용 내려받기 — 서버가 기준본을 기록하고 번호를 머리로 준다(075 ‘기준본 …’). 파일에 없는 기관 단어는 기본 무시(BH-excel-import-089)
    const ex = await m.post('/api/v1/dict-exports', { data: { kind: 'word', scope: 'org' } });
    expect(ex.status(), ex.ok() ? '' : await ex.text()).toBe(200);
    excelBaseline = ex.headers()['x-baseline-id'] ?? '';
    expect(excelBaseline).toMatch(/^BL-\d{8}-\d{4}/);
    excelFinal = await excel('엑셀가', 'SGBX', { baselineId: excelBaseline });
    await finalDict(false);
    excelDa = await excel('엑셀나', 'SGBY');
  } finally {
    await m.dispose();
    await finalDict(true);
  }
});

/** 사전 신청 최종 승인 사용(설정 › 기관) */
async function finalDict(on: boolean): Promise<void> {
  const adm = await apiLogin(base(), 'tadm');
  try {
    const p = await ok<{ ver: number; selfAppr: boolean }>(await adm.get('/api/v1/approval-policy'), '결재 정책');
    const saved = await ok<{ adminRequest?: { id: string } | null }>(
      await adm.put('/api/v1/approval-policy', { headers: { 'If-Match': String(p.ver) }, data: { finalDict: on, selfAppr: p.selfAppr, why: 'P3COVB 시험 준비' } }), '결재 정책 저장');
    // 끄기(느슨해짐)는 저장 200이어도 바로 적용되지 않는다 — 기관 담당자(town · 다른 계정)가 관리 변경 확인 요청을 확인해야 적용(T-P4-102 · R-01)
    if (saved.adminRequest) {
      const own = await apiLogin(base(), 'town');
      try {
        const c = await ok<{ applied: boolean }>(await own.post(`/api/v1/admin-requests/${saved.adminRequest.id}/confirm`, { headers: { 'If-Match': '1' } }), '관리 변경 확인');
        expect(c.applied, '확인 요청 적용').toBe(true);
      } finally {
        await own.dispose();
      }
    }
    // 정책을 다시 읽어 실제로 적용됐는지 확인
    const now = await ok<{ finalDict: boolean }>(await adm.get('/api/v1/approval-policy'), '결재 정책 다시 읽기');
    expect(now.finalDict, `최종 승인 ${on ? '켬' : '끔'} 적용`).toBe(on);
  } finally {
    await adm.dispose();
  }
}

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
/** 엑셀 일괄 문서(사전 엑셀 일괄 SC-13 신청)의 신청자 · 업로드 묶음 */
async function excelDoc(req: APIRequestContext, id: string): Promise<{ id: string; upload: string; uploadId: string; req: string; baselineId: string | null; fileName: string | null }> {
  const d = await ok<{ req: string; batch?: { id: string; no: string; baselineId: string | null; fileName: string | null } | null }>(await req.get(`/api/v1/approvals/${id}`), '엑셀 일괄 문서');
  if (!d.batch) throw new Error(`${id}: 업로드 묶음이 없다`);
  return { id, upload: d.batch.no, uploadId: d.batch.id, req: d.req, baselineId: d.batch.baselineId, fileName: d.batch.fileName };
}
async function versionsOf(req: APIRequestContext, area: string): Promise<Array<{ ver: number; rev: number; state: string }>> {
  return (await ok<{ items: Array<{ ver: number; rev: number; state: string }> }>(await req.get(`/api/v1/areas/${area}/versions`), '버전 목록')).items;
}
/** 표준 맞추기(API) — 작업 버전의 ‘사전에 있음’(okapply) 속성에 그 용어를 적용(조회 → 미리보기 → 적용). 가져온 속성은 이걸 거쳐야 확정 검증의 표준 판정을 통과한다 */
async function alignArea(req: APIRequestContext, area: string): Promise<void> {
  const v = (await versionsOf(req, area)).find((x) => x.state === 'edit');
  if (!v) throw new Error(`작업 버전 없음: ${area}`);
  const path = `/api/v1/areas/${area}/versions/${v.ver}/std-align`;
  type Row = { itemId: string; kind: string; st: string; termId: string | null; proposal?: { termId?: string } | null };
  // 목록은 worker 판정 투영이 그 영역을 돈 뒤에 채워진다 — 행이 잡힐 때까지 기다린다(60초 상한)
  let all: Row[] = [];
  let rows: Row[] = [];
  for (let i = 0; i < 60 && !rows.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1_000));
    all = (await ok<{ items: Row[] }>(await req.get(`${path}?limit=200`), '표준 맞추기 목록')).items;
    rows = all.filter((r) => r.kind === 'attr' && r.st === 'okapply');
  }
  if (!rows.length) throw new Error(`표준 맞추기: 60초 뒤에도 ‘사전에 있음’ 속성 없음(${area}) — ${JSON.stringify(all).slice(0, 600)}`);
  const picks = rows.map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'apply_term', termId: r.termId ?? r.proposal?.termId }));
  const pv = await ok<{ basis: unknown; changes: Array<{ itemId: string; was: unknown }> }>(await req.post(`${path}/preview`, { data: { picks } }), '표준 맞추기 미리보기');
  const was = new Map(pv.changes.map((c) => [c.itemId, c.was]));
  await ok(
    await req.post(`${path}/apply`, { headers: { 'idempotency-key': randomUUID() }, data: { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: was.get(p.itemId) })) } }),
    '표준 맞추기 적용',
  );
}
/** 작업 버전 확정 신청(API) — 반환 = 결재 문서 id */
async function submitArea(req: APIRequestContext, area: string, why: string): Promise<string> {
  await alignArea(req, area);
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
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da, excelFinal).finally(() => da.dispose());
    for (const id of [doc.req, 'tda']) {
      await open(page, accountAuth, id, `/approvals?doc=${doc.id}`);
      await expect(docPanel(page).getByRole('link', { name: `업로드 ${doc.upload}` })).toHaveAttribute('href', `/uploads?sel=${doc.uploadId}`);
    }
    await open(page, accountAuth, 'town', `/approvals?doc=${doc.id}`);
    await expect(docPanel(page).getByRole('link', { name: /업로드 UP-/ })).toHaveCount(0);
    await expect(docPanel(page)).toContainText(`업로드 ${doc.upload}: 원본 파일은 올린 사람과 DA만 볼 수 있습니다`);
  });

  test('[BH-approvals-075] 엑셀 일괄 문서 항목 탭 — 고정 요약 ‘신규 · 변경 · 후보 확정 · 사용 중지 · 보류 · 제외’ 수 · 업로드 링크 · ‘기준본 …’이 항목 카드 위에', async ({ page, accountAuth }) => {
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da, excelFinal).finally(() => da.dispose());
    await open(page, accountAuth, 'tda', `/approvals?doc=${doc.id}`);
    const pane = await docTab(page, /^항목/);
    // 요약 칸 — 목업 approvals.html 512 ~ 513줄 `<span><b>수</b>이름</span>`(숫자 → 이름). 칸마다 따로 단언한다(이어 붙인 글 정규식은 이웃 칸 숫자에 우연히 맞음)
    const cells = pane.locator('#batch-sum .mline > span');
    const KS = ['신규', '변경', '후보 확정', '사용 중지', '보류', '제외'];
    for (const [i, k] of KS.entries()) {
      await expect(cells.nth(i), `${i + 1}번째 칸 = 수 + ‘${k}’`).toHaveText(new RegExp(`^\\d+${k}$`));
      await expect(cells.nth(i).locator('b'), `‘${k}’ 수`).toHaveText(/^\d+$/);
    }
    await expect(pane.getByRole('link', { name: new RegExp(doc.upload) })).toBeVisible();
    // 기준본 번호 — 결재 응답의 묶음 칸(ApprovalBatchRef.baselineId, 052)이 올린 파일의 기준본. DA는 파일 이름도 받는다
    expect([doc.baselineId, doc.fileName]).toEqual([excelBaseline, 'P3COVB-SGBX.xlsx']);
    const line2 = pane.locator('#batch-sum .mline').nth(1);
    const spans = line2.locator(':scope > span');
    await expect(spans.filter({ hasText: /^기준본 / })).toHaveText(`기준본 ${excelBaseline}`);
    await expect(spans.last(), '파일 이름은 기준본 다음 자리').toHaveText('P3COVB-SGBX.xlsx');
    // 요약이 항목 카드보다 위
    const sumY = (await cells.nth(2).boundingBox())!.y;
    const cardY = (await pane.getByRole('list', { name: '신청 항목' }).getByRole('listitem').first().boundingBox())!.y;
    expect(sumY).toBeLessThan(cardY);

    // 파일 이름을 받지 못한 사람(결재선의 최종 승인자 town — fileName null)에게는 이름 자리가 없다. 기준본 번호는 보인다(단위 시험 075와 같은 기대)
    const o = await apiLogin(base(), 'town');
    const od = await excelDoc(o, excelFinal).finally(() => o.dispose());
    expect([od.baselineId, od.fileName]).toEqual([excelBaseline, null]);
    await open(page, accountAuth, 'town', `/approvals?doc=${doc.id}`);
    const tl = (await docTab(page, /^항목/)).locator('#batch-sum .mline').nth(1);
    await expect(tl.locator(':scope > span').last(), '마지막 자리가 기준본 — 이름 자리 없음').toHaveText(`기준본 ${excelBaseline}`);
    await expect(tl).not.toContainText('P3COVB-SGBX.xlsx');
  });

  test('[BH-approvals-122] 엑셀 일괄 문서 반영 — 업로드 묶음 ‘반영됨’ · 알림 [반영본 내려받기](‘반영본_UP-….xlsx. 새 버전·ID가 들어간 편집용 엑셀’) · 신청자 알림 ‘엑셀 원본을 반영본으로 맞추세요’', async ({ page, accountAuth, browser }) => {
    const da = await apiLogin(base(), 'tda');
    const doc = await excelDoc(da, excelDa).finally(() => da.dispose());
    await open(page, accountAuth, 'tda', `/approvals?doc=${doc.id}`);
    await docPanel(page).getByRole('button', { name: '승인', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: '승인', exact: true }).click();
    const [file] = await Promise.all([page.waitForEvent('download'), toastWith(page, '최종 승인. 사전에').getByRole('button', { name: '반영본 내려받기' }).click()]);
    expect(file.suggestedFilename()).toBe(`반영본_${doc.upload}.xlsx`);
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
    const t = find(TU3.name);
    const doc = await requestDict(base(), 'P3COVB 사용 중 변경', [{ key: 'c', kind: 'term', op: 'change', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver, after: { description: '사용 중 항목 변경' } }]);
    for (const id of ['tmod', 'tmodin']) {
      const p = await pageAs(browser, base(), id);
      try {
        await gotoIdle(p, '/approvals');
        await p.locator('#btn-bell').click();
        // 알림 센터(PN-52) — 이 문서의 알림은 한 건, 누르면 표준 맞추기로
        const n = p.getByRole('dialog', { name: '알림', exact: true }).locator('.ni').filter({ hasText: `${doc.id} 사전 반영. 사용 중인 항목 1건 변경` });
        await expect(n, `${id} 알림`).toHaveCount(1, { timeout: 20_000 });
        await n.click();
        await expect(p).toHaveURL((u) => u.pathname === '/standardize');
      } finally {
        await p.context().close();
      }
    }
  });

  test('[BH-approvals-172] 결재 통계 — 단계별 대기에 ‘업무 검토 대기’(업무 검토 단계 문서가 있을 때) · 대기 일수 기준(업무 검토 = DA 승인부터 · 최종 = 앞 단계 승인부터)', async ({ page, accountAuth }) => {
    // 업무 검토 단계는 모델 확정 문서에만 붙는다(결재선 line에 biz) — 확정 신청 → DA 승인
    // 업무 담당자가 할당된 영역이어야 결재선에 업무 검토가 붙는다 — 할당 시드 명령(D-044, S-25와 같음)
    execFileSync(process.execPath, ['scripts/e2e-seed-user-areas.mjs', '--user', 'tbiz', '--area', area3], { cwd: resolve(__dirname, '../..'), stdio: 'pipe' });
    const mod = await apiLogin(base(), 'tmod');
    const docId = await submitArea(mod, area3, 'P3COVB 업무 검토 대기').finally(() => mod.dispose());
    const da = await apiLogin(base(), 'tda');
    try {
      const d0 = await ok<{ rev: number }>(await da.get(`/api/v1/approvals/${docId}`), '문서');
      const after = await ok<{ step: string }>(await da.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d0.rev) }, data: {} }), 'DA 승인');
      expect(after.step, 'DA 승인 뒤 업무 검토 단계').toBe('biz');
    } finally {
      await da.dispose();
    }
    await open(page, accountAuth, 'tda', '/approvals?box=stats');
    // 목업 drawStats 307줄 — 단계 · 처리할 사람 · 건수 · 기한 넘김. 이 파일에서 업무 검토에 머문 문서는 이 한 건
    const wait = page.getByRole('region', { name: '진행 중 — 어디서 기다리나' });
    await expect(wait.getByRole('row').filter({ hasText: '업무 검토 대기' }).getByRole('cell')).toHaveText(['업무 검토 대기', '업무 담당자', '1', '0']);
    // 대기 일수는 앞 단계(DA) 승인일부터 — 방금 승인했으므로 0일(날을 넘긴 계산은 rules appr-stats 단위 시험)
    await expect(wait.locator('.st-old li').filter({ hasText: docId }).locator('.num')).toHaveText('0일');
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
    const mod = await apiLogin(base(), 'tmod');
    const docId = await submitArea(mod, area2, 'P3COVB 확정 신청').finally(() => mod.dispose());
    const t = find(TU2.name);
    await requestDict(base(), 'P3COVB 확정 중 용어 삭제', [{ key: 'd', kind: 'term', op: 'delete', name: t.name, abbr: t.abbr, itemId: t.id, itemVer: t.ver }]);
    await open(page, accountAuth, 'tda', `/approvals?doc=${docId}`);
    await expect(docPanel(page)).toContainText(new RegExp(`신청 뒤 삭제된 표준 1건 — .*삼공비확정\\.${TU2.name}`));
    await expect(docPanel(page)).toContainText('지금 기준으로 표준 연결 끊김(미준수)입니다 — 반려해 다시 맞추게 하거나, 승인하면 확정본에 그대로 남습니다');
    // 재검사 미준수 수에 포함 — 신청 때는 0건이던 막음이 1건(표준 묶음)
    const check = await docTab(page, '검사 결과');
    await expect(check.getByRole('row').filter({ hasText: '모델 검증 막음' }).getByRole('cell')).toHaveText(['모델 검증 막음', '0건', '1건']);
    await expect(check.getByRole('row').filter({ hasText: '· 표준 막음' }).getByRole('cell').last()).toHaveText('1건');
    await expect(check).toContainText(/신청 뒤 삭제된 표준 1건/);
    // 승인은 막지 않는다 — 결재선 끝까지 승인하면 확정되고 확정본에 그 속성이 그대로 남는다(FB-4 F4-03)
    await approveAll(base(), docId);
    const m2 = await apiLogin(base(), 'tmod');
    try {
      expect((await ok<{ step: string }>(await m2.get(`/api/v1/approvals/${docId}`), '문서')).step).toBe('done');
      const v1 = (await versionsOf(m2, area2)).find((v) => v.ver === 1);
      expect(v1?.state, '확정본 v1').toBe('confirmed');
      type Snap = { body: { entities: Array<{ name: string; attrs: Array<{ name: string; phys: string; s?: string }> }> } };
      const snap = await ok<Snap>(await m2.get(`/api/v1/areas/${area2}/versions/1/snapshot`), '확정 사본');
      const attr = snap.body.entities.find((e) => e.name === '삼공비확정')?.attrs.find((a) => a.name === TU2.name);
      expect(attr, '확정 사본의 속성 — 이름 · 물리명 · 표준 표시 그대로').toMatchObject({ name: TU2.name, phys: TU2.abbr, s: 'ok' });
    } finally {
      await m2.dispose();
    }
  });
});

// ─────────────────────────── 표준 맞추기 ───────────────────────────
test.describe('표준 맞추기', () => {
  const rowsSel = (p: Page) => p.locator('#rows input[type="checkbox"]:not([disabled])');

  test('[BH-standardize-035] 비대상으로 지정 창 — ‘표준 제외 규칙에 추가 신청’ 체크 후 지정 → ‘같은 이름 패턴의 표준 제외 규칙 추가도 함께 신청했습니다 — DA가 [설정 › 표준 제외 규칙]에서 검토합니다’', async ({ page, accountAuth }) => {
    // T-P3-056 — 검수 기준 제안이 속성 · 표준 제외 규칙 이름 패턴(naPattern) 칸을 받는다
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
    // 검수 기준 제안이 실제로 만들어졌다 — 신청자 · DA 모두 목록에서 본다(속성 · 표준 제외 규칙 이름 패턴, 검토 대기)
    type Prop = { k: string; f: string; label: string; want: string; why: string; state: string; by: { id: string } };
    const mine = (who: APIRequestContext) => who.get('/api/v1/rule-policy/proposals').then((r) => ok<{ items: Prop[] }>(r, '제안 목록')).then((x) => x.items.filter((p) => p.f === 'naPattern' && p.why.endsWith('P3COVB 코드성 칸')));
    const [m, da] = [await apiLogin(base(), 'tmod'), await apiLogin(base(), 'tda')];
    try {
      const got = await mine(m);
      expect(got, '신청자 목록에 제안 하나').toHaveLength(1);
      expect(got[0]).toMatchObject({ k: 'attr', f: 'naPattern', label: '속성(모델) · 표준 제외 규칙 이름 패턴', state: 'open', by: { id: 'tmod' }, why: '연계·이관용 임시 컬럼 · P3COVB 코드성 칸' });
      expect(got[0]!.want, '이름 패턴 = 고른 컬럼 물리명(대문자)').toMatch(/^[A-Z0-9_가-힣]+(, [A-Z0-9_가-힣]+)*$/);
      expect((await mine(da)).map((p) => p.want), 'DA도 같은 제안을 본다').toEqual([got[0]!.want]);
    } finally {
      await m.dispose();
      await da.dispose();
    }
  });

  test('[BH-standardize-056] 고른 행 중 용어 신청 묶음 · 후보 등록이 합쳐 10건 이상 — 요약 줄 ‘많을 때는 용어 자동분석이 … — [그쪽으로]’(마법사로) · 신청 · 후보 등록은 그대로 가능', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${area1}`);
    // 사전에 없는 이름 12건을 후보 등록으로
    for (const s of await page.locator('#rows select[aria-label$="처리 방법"]').all()) {
      const opts = await s.locator('option').allInnerTexts();
      const cand = opts.find((o) => /후보 등록/.test(o));
      if (cand) await s.selectOption({ label: cand });
    }
    await page.locator('#sd-all').check();
    // 요약 줄 = 일괄 처리 줄의 숫자(목업 standardize.html 352줄 #sd-prev)
    const sum = page.locator('#sd-prev');
    await expect(sum).toContainText(new RegExp(`${NS_N}\\s*후보 등록`));
    await expect(sum).toContainText('많을 때는 용어 자동분석이 단어 분해 · 새 단어 지정까지 한 번에 합니다 —');
    await expect(page.locator('#sd-apply')).toBeEnabled();
    await sum.getByRole('button', { name: '그쪽으로' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('area') === area1);
  });

  test('[BH-standardize-058] 용어 자동분석 결과가 아직 모델에 반영되지 않은 채 열면 — 경고 띠 ‘용어 자동분석 결과 N건이 아직 모델에 반영되지 않았습니다 — …’ + [모델에 반영](모델 화면으로)', async ({ page, accountAuth }) => {
    P3('미반영 결과가 생기지 않는다 — 목업은 마법사가 브라우저에 결과를 남기고 모델 화면이 반영하지만, 제품의 [모델에 반영]은 서버가 그 자리에서 반영한다(stdAlignApply). 사양 판정 필요');
    await open(page, accountAuth, 'tmod', `/term-wizard?area=${area1}`);
    await page.getByRole('button', { name: /모델에 반영/ }).click();
    await gotoIdle(page, `/standardize?area=${area1}`);
    const band = page.locator('.banner.warning').filter({ hasText: '아직 모델에 반영되지 않았습니다' });
    await expect(band).toContainText(/용어 자동분석 결과 \d+건이 아직 모델에 반영되지 않았습니다 — 모델 화면을 열면 반영되고, 그 뒤 이 화면의 분석에도 들어갑니다\./);
    await band.getByRole('link', { name: '모델에 반영' }).click();
    await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === area1);
  });
});
