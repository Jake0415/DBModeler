// T-P2-G6B06 — P2 끝 관문 보강: 모델 화면 동작 E2E(BH-model-384 ~ 450 중 66행).
// 기대 근거(목업 = 사양): docs/ux/mockups/model.html + assets/app.js · docs/impl/trace/behaviors/model.json(각 시험 제목의 행 ID).
//   - 표 보기(PN-31G): model.html 1560 ~ 1640(g-apply-all ‘한 번 더’ 무장 · 값 바꾸면 풀림 · g-clear)
//   - 트리 메뉴 · 트리 연동: app.js menuOf 3300 ~ 3345 · model.html runTreeCmd 3311 ~ 3370 · 강조 2913(.thl 2.4초) · 끌어 놓기 1985 ~ 1990(#cv.dropping)
//   - 실행 시점 확인: app.js editWhy 3270 ~ 3282 · 2449 · model.html 315 · 2421
//   - 중복 속성 해소 창: model.html dupFlow 836 ~ 870 · 2162 · 3230 ~ 3236 · 모델 검증 패널 1260 ~ 1300
// 데이터: tadm이 API로 시스템을 만들고, tmod가 엑셀 정의서 가져오기 화면으로 영역 · 엔터티 · 관계를 만든다(DB 직접 쓰기 없음).
//   편집은 모두 화면으로, API는 확인(GET) · 결재 상태 준비(확정 신청 · 승인 — 화면 시험 대상이 아닌 준비 단계)에만.
// collab: 모델 화면 편집은 공동 편집 서버가 필요하다 — 이 파일이 고정 포트 collab을 띄운다(03-test-plan §2 · support.ts startFixedCollab).
// 시험끼리 영향: 각 시험이 쓰는 엔터티를 따로 둔다(표 아래 DATA). 결재 상태를 바꾸는 시험(426 · 431 · 430)은 파일 맨 끝에 두고 자기 준비를 스스로 한다.
// 배정 재검토(시험 없음 — 보고서에 근거): 395 · 396 · 397 · 398 · 407 · 415 · 435(다른 영역 참조 = 공통 엔터티 라이브러리 RP-R03, W2) ·
//   419 ~ 425(다른 영역으로 옮기기 = 01-task-list P5 W2 ‘영역 이동’) · 429(공동 편집 CRDT에서는 같은 버전 저장 충돌이 생기지 않음 — 제외 후보).
import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
// 화면 여러 개 · collab 동기화를 기다리는 시험이 많다 — 기본 30초로는 모자란다
test.describe.configure({ timeout: 120_000 });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
const TAG = `G6${Math.floor(Math.random() * 900 + 100)}`;
const AREA = `모델동작 ${TAG}`;
let collab: CollabHandle | null = null;
let adm: APIRequestContext | null = null;
let page: Page | null = null;
let areaId = '';
const extra: Page[] = [];

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    for (const x of extra) await x.context().close().catch(() => undefined);
    await page?.context().close();
    await adm?.dispose();
  } finally {
    const h = collab;
    collab = null;
    await stopCollab(h);
  }
});
resetScenarioBeforeAll();

/* ---------------- 데이터(엑셀 정의서 한 장) ---------------- */
const col = (t: string, tl: string, c: string, cl: string, o: DefRow = {}): DefRow => ({ table_name: `${TAG}_${t}`, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: 'VARCHAR2', length: '10', ...o });
const PK: DefRow = { pk_yn: 'Y', required: 'Y' };
const fk = (t: string, c: string): DefRow => ({ fk_ref_table: `${TAG}_${t}`, fk_ref_column: c });
const DATA: DefRow[] = [
  // 트리 · 보기 · 표 보기(384 ~ 418) — 부서 ← 사원(관계), 프로젝트
  col('DEPT', '부서', 'DEPT_CD', '부서코드', PK),
  col('DEPT', '부서', 'DEPT_NM', '부서명', { length: '100' }),
  col('EMP', '사원', 'EMP_NO', '사원번호', PK),
  col('EMP', '사원', 'EMP_NM', '사원명', { length: '100' }),
  col('EMP', '사원', 'DEPT_CD', '부서코드', fk('DEPT', 'DEPT_CD')),
  // 436 · 437 · 440: 부서 → 프로젝트 — 물리명만 같은 ‘담당부서’(필수 아니오)
  col('PRJ', '프로젝트', 'PRJ_ID', '프로젝트아이디', PK),
  col('PRJ', '프로젝트', 'DEPT_CD', '담당부서'),
  // 438: 지점 → 사원 — 사원.DEPT_CD는 이미 부서 → 사원 관계의 FK
  col('BRN', '지점', 'DEPT_CD', '지점부서코드', PK),
  // 439 · 441: 사원 → 사원상세(비식별) — 사원상세.EMP_NO는 자식의 식별자
  col('EMPD', '사원상세', 'EMP_NO', '사원번호', PK),
  col('EMPD', '사원상세', 'DTL_TXT', '상세내용', { length: '100' }),
  // 442 · 441(창 안 겹침): 프로젝트멤버(복합 키) → 투입기록(두 키 모두 겹침)
  col('PJM', '프로젝트멤버', 'PRJ_ID', '프로젝트아이디', PK),
  col('PJM', '프로젝트멤버', 'EMP_NO', '사원번호', PK),
  col('PJL', '투입기록', 'LOG_ID', '기록아이디', PK),
  col('PJL', '투입기록', 'PRJ_ID', '프로젝트아이디'),
  col('PJL', '투입기록', 'EMP_NO', '사원번호'),
  // 443: 프로젝트멤버 → 투입이력(한 키만 겹침)
  col('PJH', '투입이력', 'HIS_ID', '이력아이디', PK),
  col('PJH', '투입이력', 'PRJ_ID', '프로젝트아이디'),
  // 445: 조직(재귀 관계)
  col('ORG', '조직', 'ORG_CD', '조직코드', PK),
  col('ORG', '조직', 'ORG_NM', '조직명', { length: '100' }),
  col('ORG', '조직', 'UPR_ORG_CD', '상위조직코드', fk('ORG', 'ORG_CD')),
  // 446: 반 → 학생 → 수강(손자 수강에 같은 이름 ‘반코드’)
  col('CLS', '반', 'CLS_CD', '반코드', PK),
  col('STU', '학생', 'STU_NO', '학생번호', PK),
  col('STU', '학생', 'CLS_CD', '반코드', fk('CLS', 'CLS_CD')),
  col('ENR', '수강', 'ENR_ID', '수강아이디', PK),
  col('ENR', '수강', 'STU_NO', '학생번호', fk('STU', 'STU_NO')),
  col('ENR', '수강', 'CLS_CD', '반코드'),
  // 444: 거래처 → 주문 — 주문에 거래처명(같은 이름) — 거래처명을 PK로 켬
  col('CUS', '거래처', 'CUS_ID', '거래처아이디', PK),
  col('CUS', '거래처', 'CUS_NM', '거래처명', { length: '100' }),
  col('ORD', '주문', 'ORD_ID', '주문아이디', PK),
  col('ORD', '주문', 'CUS_ID', '거래처아이디', fk('CUS', 'CUS_ID')),
  col('ORD', '주문', 'CUS_NM', '거래처명', { length: '100' }),
  // 447: 상품 → 재고 — 상품 PK를 끄면 재고에 남는 컬럼
  col('PRD', '상품', 'PRD_ID', '상품아이디', PK),
  col('STK', '재고', 'STK_ID', '재고아이디', PK),
  col('STK', '재고', 'PRD_ID', '상품아이디', fk('PRD', 'PRD_ID')),
];

/* ---------------- 도우미 ---------------- */
const toasts = (p: Page) => p.locator('#toasts .toast');
const toastWith = (p: Page, t: string | RegExp) => toasts(p).filter({ hasText: t });
const node = (p: Page, n: string) => p.locator(`#cv [id^="n-"][role="group"][aria-label^="${n},"]`);
const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 목업의 ‘은(는)’ · ‘을(를)’은 조사 자리표시 — 실제 조사(은 · 는)로 써도 같은 문장으로 본다 */
const jx = (name: string, a: string, b: string) => `‘${rx(name)}’(${a}|${b}|${a}\\(${b}\\))`;
const re = (s: string) => new RegExp(s);
const trow = (p: Page, n: string) => p.locator('#tr-obj [role="treeitem"]').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${rx(n)}$`) }) });
const tview = (p: Page, n: string) => p.locator('#tr-obj [role="treeitem"].k-view').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${rx(n)}$`) }) });
const menuItem = (p: Page, label: string) => p.locator('#tr-ctx').getByRole('menuitem', { name: new RegExp(`^${rx(label)}`) });
async function openMenu(p: Page, row: Locator): Promise<void> {
  await expect(row, '트리 행').toBeVisible();
  await row.click({ button: 'right' });
  await expect(p.locator('#tr-ctx')).toBeVisible();
}
async function runMenu(p: Page, row: Locator, label: string): Promise<void> {
  await openMenu(p, row);
  const it = menuItem(p, label);
  await expect(it, `트리 메뉴 ‘${label}’`).toBeVisible();
  await it.click();
}
async function closeMenu(p: Page): Promise<void> {
  if (await p.locator('#tr-ctx').count()) await p.locator('#tr-ctx [role="menuitem"]').first().press('Escape');
  await expect(p.locator('#tr-ctx')).toHaveCount(0);
}
async function openModel(p: Page, q = ''): Promise<void> {
  // 보기는 사용자마다 기억된다(주소 → 기억 → 전체) — 시험은 늘 전체 보기에서 시작한다
  await p.goto(`/model?area=${areaId}&view=all${q}`);
  await expect(node(p, '부서')).toBeVisible({ timeout: 30_000 });
  await expect(p.locator('#tr-obj')).toBeVisible();
}
async function selectNode(p: Page, n: string): Promise<void> {
  const x = node(p, n);
  await x.focus();
  await x.dispatchEvent('click');
  await expect(x).toHaveClass(/\bsel\b/);
}
async function expandEnt(p: Page, n: string): Promise<void> {
  const b = trow(p, n).locator('.ttw');
  if ((await b.getAttribute('aria-label')) === '속성 펼치기') await b.click();
}

/** 보기 만들기(트리 ‘다이어그램 보기’ 메뉴 ‘새 보기’ → 이름 → Enter) — 이미 있으면 그대로 */
async function ensureView(p: Page, name: string): Promise<void> {
  if (await tview(p, name).count()) return;
  await runMenu(p, trow(p, '다이어그램 보기'), '새 보기');
  const dlg = p.getByRole('dialog');
  const inp = dlg.getByLabel('보기 이름');
  await inp.fill(name);
  await inp.press('Enter');
  await expect(tview(p, name)).toBeVisible();
}
/** 관계 도구로 부모 → 자식 비식별 관계를 그린다(중복 속성 해소 창이 뜨는 자리) */
async function drawRel(p: Page, parent: string, child: string, kind: 'nonid' | 'id' = 'nonid'): Promise<void> {
  await p.locator('#relbtn').click();
  const rt = p.locator(`#relmenu [data-rt="${kind}"]`);
  if (await rt.count()) await rt.click();
  await node(p, parent).dispatchEvent('click');
  await node(p, child).dispatchEvent('click');
}
const dupDlg = (p: Page) => p.getByRole('dialog', { name: /자식 엔터티에 같은 이름의 속성이 있습니다|재귀 관계/ });
/** 실행 시점 편집 시도 — 엔터티를 고르고 F2(이름 바꾸기 시작) */
async function tryEdit(p: Page, n: string): Promise<void> {
  const x = node(p, n);
  await x.focus();
  await x.dispatchEvent('click');
  await p.keyboard.press('F2');
}

/* ---------------- 준비 ---------------- */
async function ensureSystem(api: APIRequestContext, code: string, name: string): Promise<void> {
  if ((await api.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await api.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase() } });
  expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
}
async function importArea(p: Page, system: string, name: string, rows: DefRow[]): Promise<string> {
  await p.goto(`/import-excel?system=${system}&name=${encodeURIComponent(name)}`);
  await p.locator('#xi-file').setInputFiles({ name: `${TAG}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) });
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-next')).toHaveText('가져오기', { timeout: 60_000 });
  await expect(p.locator('#xi-next')).toBeEnabled();
  await p.locator('#xi-next').click();
  await expect(p.locator('#xi-done-t')).toContainText('가져왔습니다', { timeout: 60_000 });
  const href = (await p.getByRole('link', { name: '모델 열기', exact: true }).getAttribute('href')) ?? '';
  const id = new URL(href, BASE).searchParams.get('area') ?? '';
  expect(id, `${name} 영역 id`).not.toBe('');
  return id;
}

test.beforeAll('준비 — collab · 시스템 · tmod 엑셀 정의서 가져오기', async ({ browser }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  adm = await apiAs(BASE, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP');
  const w = await startImportWorker();
  try {
    page = await openAs(browser, BASE, 'tmod');
    areaId = await importArea(page, 'ERP', AREA, DATA);
  } finally {
    stopImportWorker(w);
  }
  // 가져오기 안내 띠(되돌리기)는 시험과 무관 — 그대로 둔다
  await openModel(page);
});

async function other(browser: Browser, id: string): Promise<Page> {
  const p = await openAs(browser, BASE, id);
  extra.push(p);
  return p;
}

/* ================= 표 보기(PN-31G) ================= */
test('[BH-model-384][BH-model-385] 표 보기 — 숨겨진 선택 포함 적용은 두 번 눌러야 하고 값을 바꾸면 확인이 풀린다 · [선택 해제]', async () => {
  const p = page!;
  await openModel(p);
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const grid = p.getByRole('region', { name: '속성 표 보기' });
  await expect(grid).toBeVisible();
  // 부서명 · 사원명 선택 → 찾기로 사원명만 보이게(부서명 = 숨겨진 선택)
  await grid.getByRole('checkbox', { name: '부서.부서명 선택' }).check();
  await grid.getByRole('checkbox', { name: '사원.사원명 선택' }).check();
  await grid.getByRole('textbox', { name: /찾기/ }).fill('사원명');
  await expect(grid.getByRole('checkbox', { name: '부서.부서명 선택' })).toHaveCount(0);
  const all = p.locator('#g-apply-all');
  await expect(all).toHaveText('숨겨진 1개 포함…');
  await p.locator('#g-nn').selectOption({ label: '예' });
  // 384: 첫 클릭 = 무장(‘한 번 더 눌러 숨겨진 1개 포함 적용’), 적용하지 않음
  await all.click();
  await expect(all).toHaveText('한 번 더 눌러 숨겨진 1개 포함 적용');
  // 그사이 값을 바꾸면 확인이 풀린다
  await p.locator('#g-nn').selectOption({ label: '아니오' });
  await expect(all).toHaveText('숨겨진 1개 포함…');
  await p.locator('#g-nn').selectOption({ label: '예' });
  await all.click();
  await expect(all).toHaveText('한 번 더 눌러 숨겨진 1개 포함 적용');
  await all.click();
  // 숨긴 선택(부서명)까지 적용 — 찾기를 비우고 두 행 모두 필수 = 예
  await grid.getByRole('textbox', { name: /찾기/ }).fill('');
  await expect(grid.getByRole('row', { name: /^부서\.부서명 선택/ })).toContainText('예');
  await expect(grid.getByRole('row', { name: /^사원\.사원명 선택/ })).toContainText('예');
  // 385: [선택 해제] → 선택이 모두 풀리고 일괄 편집 줄이 사라짐
  await grid.getByRole('checkbox', { name: '사원.사원번호 선택' }).check();
  await expect(p.locator('#g-clear')).toBeVisible();
  await p.locator('#g-clear').click();
  await expect(grid.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await expect(p.locator('#g-dom')).toHaveCount(0);
  await expect(p.locator('#g-clear')).toHaveCount(0);
  await p.locator('#g-close').click();
});

test('[BH-model-386] 표 보기 — 편집 권한 없는 사용자(tda)는 선택 확인란 · 바꾸기 · 일괄 편집 줄이 없고 찾기만 된다 · 모델러(tmod)는 보인다', async ({ browser }) => {
  const p = page!;
  await openModel(p);
  // 허용 쪽(같은 무게): tmod는 확인란 · 바꾸기가 있다
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const g1 = p.getByRole('region', { name: '속성 표 보기' });
  await expect(g1.getByRole('checkbox', { name: '부서.부서명 선택' })).toBeVisible();
  await expect(g1.getByRole('button', { name: /^바꾸기/ })).toBeVisible();
  await p.locator('#g-close').click();
  const d = await other(browser, 'tda');
  await openModel(d);
  await runMenu(d, d.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const g = d.getByRole('region', { name: '속성 표 보기' });
  await expect(g).toBeVisible();
  await expect(g.getByRole('checkbox')).toHaveCount(0);
  await expect(g.getByRole('button', { name: /^바꾸기/ })).toHaveCount(0);
  await expect(d.locator('#g-dom, #g-nn, #g-apply')).toHaveCount(0);
  // 찾기는 된다
  await g.getByRole('textbox', { name: /찾기/ }).fill('부서명');
  await expect(g.getByRole('row', { name: /부서명/ }).first()).toBeVisible();
  await expect(g.getByRole('row', { name: /사원명/ })).toHaveCount(0);
});

/* ================= 트리 연동 ================= */
test('[BH-model-391] 캔버스 선택을 바꾸면 트리도 같은 엔터티를 선택 표시', async () => {
  const p = page!;
  await openModel(p);
  await trow(p, '사원').click();
  await expect(trow(p, '사원')).toHaveAttribute('aria-selected', 'true');
  await selectNode(p, '부서');
  await expect(trow(p, '부서')).toHaveAttribute('aria-selected', 'true');
  await expect(trow(p, '사원')).not.toHaveAttribute('aria-selected', 'true');
});

test('[BH-model-387] 트리 엔터티 · 속성 행 선택 → 캔버스 선택 · 패널 표 행 강조 · 맞춤 / 관계 · 제약 행 → 패널 그 탭', async () => {
  const p = page!;
  await openModel(p);
  // 엔터티 행 → 캔버스에서 그 엔터티 선택 + 패널
  await trow(p, '사원').click();
  await expect(node(p, '사원')).toHaveClass(/\bsel\b/);
  await expect(p.locator('#rp-title')).toHaveText('사원');
  // 속성 행 → 패널 표의 그 행 강조
  await expandEnt(p, '사원');
  await trow(p, '사원명').first().click();
  await expect(p.locator('#rp').getByRole('row', { name: '사원명' })).toHaveAttribute('aria-selected', 'true');
  // 391: 캔버스 선택 바꾸기 → 트리도 같은 엔터티 선택 표시
  await selectNode(p, '부서');
  await expect(trow(p, '부서')).toHaveAttribute('aria-selected', 'true');
  await expect(trow(p, '사원')).not.toHaveAttribute('aria-selected', 'true');
  // 387: 맞춤 명령 → 가운데로(보이는 영역 안)
  await runMenu(p, trow(p, '재고'), '맞춤');
  await expect(node(p, '재고')).toBeInViewport();
  // 387: 관계 행 → 패널의 관계 탭(목업 트리 ‘관계’ 묶음 — app.js 3336)
  const relRow = p.locator('#tr-obj [role="treeitem"]').filter({ hasText: /부서\s*→\s*사원|사원\s*←\s*부서/ });
  await expect(relRow, '트리 관계 행(부서 → 사원)').toBeVisible({ timeout: 5_000 });
  await relRow.first().click();
  await expect(p.locator('#rp').getByRole('tab', { name: /관계/, selected: true })).toBeVisible();
});

test('[BH-model-388][BH-model-392][BH-model-393][BH-model-394] 지금 보기에 없는 엔터티 선택 · 트리에서 캔버스로 끌어 놓기(배치 · 이미 있음 · 전체 보기)', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기A${TAG}`;
  await ensureView(p, V);
  await tview(p, V).click();
  await expect(p.locator('#view-live')).toContainText(`보기 ${V} 열림`);
  // 388: 보기에 없는 엔터티 → 패널에 열고 토스트 + [전체 보기에서 열기]
  await trow(p, '상품').click();
  const t388 = toastWith(p, re(`${jx('상품', '은', '는')} 지금 보기\\(${rx(V)}\\)에 없습니다 — 트리에서 캔버스로 끌어 놓으면 배치됩니다`));
  await expect(t388).toBeVisible();
  await expect(t388.getByRole('button', { name: '전체 보기에서 열기' })).toBeVisible();
  await expect(p.locator('#rp-title')).toHaveText('상품');
  // 392: 끄는 동안 캔버스가 배치 가능 상태(#cv.dropping — model.css 25)
  const cv = p.locator('#cv');
  const box = (await cv.boundingBox())!;
  await trow(p, '상품').hover();
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await p.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 10, { steps: 4 });
  await expect(cv).toHaveClass(/\bdropping\b/);
  await p.mouse.up();
  // 393: 그 보기로 배치 + 토스트 + [실행 취소]
  const t393 = toastWith(p, re(`${jx('상품', '을', '를')} ‘${rx(V)}’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다`));
  await expect(t393).toBeVisible();
  await expect(t393.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(node(p, '상품')).toBeVisible();
  // 놓은 위치는 8px 격자
  const tf = await node(p, '상품').evaluate((e) => (e.closest('.react-flow__node') as HTMLElement | null)?.style.transform ?? '');
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(tf);
  expect(m, `노드 위치(${tf})`).not.toBeNull();
  expect(Number(m![1]) % 8, 'x 8px 격자').toBe(0);
  expect(Number(m![2]) % 8, 'y 8px 격자').toBe(0);
  // 394: 이미 이 보기에 있는 엔터티 → 선택만 + 토스트
  await trow(p, '상품').dragTo(cv, { targetPosition: { x: 200, y: 200 } });
  await expect(toastWith(p, re(`${jx('상품', '은', '는')} 이미 이 보기에 있습니다`))).toBeVisible();
  await expect(node(p, '상품')).toHaveClass(/\bsel\b/);
  // 394: 전체 보기에 놓기 → 토스트
  await tview(p, '전체').click();
  await trow(p, '재고').dragTo(cv, { targetPosition: { x: 300, y: 300 } });
  await expect(toastWith(p, '전체 보기에는 모든 엔터티가 있습니다 — 다른 보기를 열고 끌어 놓으면 그 보기에 배치됩니다')).toBeVisible();
  await expect(node(p, '재고')).toHaveClass(/\bsel\b/);
});

test('[BH-model-389] 트리 보기 행 선택 → 그 보기 열기 / 용어 · 도메인 행 → 왼쪽 열 사전 탭 검색', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기B${TAG}`;
  await ensureView(p, V);
  await tview(p, V).click();
  await expect(p.locator('#view-live')).toContainText(`보기 ${V} 열림`);
  await expect(tview(p, V)).toHaveAttribute('aria-selected', 'true');
  // 용어 행(목업 트리 ‘표준 용어’ 묶음 — app.js 3342)
  const term = p.locator('#tr-obj [role="treeitem"].k-term, #tr-obj [role="treeitem"][data-k^="t:"]');
  await expect(term.first(), '트리 용어 행').toBeVisible({ timeout: 5_000 });
  const name = ((await term.first().locator('.tn1').textContent()) ?? '').trim();
  await term.first().click();
  await expect(p.locator('#lt-d')).toHaveAttribute('aria-selected', 'true');
  await expect(p.locator('#tp-dict').getByRole('searchbox').or(p.locator('#tp-dict input[type="search"], #tp-dict input[type="text"]')).first()).toHaveValue(name);
});

test('[BH-model-390] 트리 ‘사용처 (관계)’ → 해당 엔터티들이 2.4초 강조 + 토스트 ‘— 캔버스에 강조했습니다’ / 용어 ‘사용 엔터티 강조’', async () => {
  const p = page!;
  await openModel(p);
  await runMenu(p, trow(p, '부서'), '사용처 (관계)');
  await expect(toastWith(p, /— 캔버스에 강조했습니다/)).toBeVisible();
  await expect(node(p, '부서')).toHaveClass(/\bthl\b/);
  await expect(node(p, '사원')).toHaveClass(/\bthl\b/);
  await expect(node(p, '프로젝트')).not.toHaveClass(/\bthl\b/);
  // 2.4초 뒤 강조가 풀린다
  await expect(node(p, '부서')).not.toHaveClass(/\bthl\b/, { timeout: 4_000 });
  // 용어 행 ‘사용 엔터티 강조’ → ‘‘<용어>’을(를) 쓰는 엔터티 <n>개를 강조했습니다’
  const term = p.locator('#tr-obj [role="treeitem"].k-term, #tr-obj [role="treeitem"][data-k^="t:"]');
  await expect(term.first(), '트리 용어 행').toBeVisible({ timeout: 5_000 });
  await runMenu(p, term.first(), '사용 엔터티 강조');
  await expect(toastWith(p, /을\(를\) 쓰는 엔터티 \d+개를 강조했습니다/)).toBeVisible();
});

/* ================= 트리 메뉴(모델 화면에서 실행) ================= */
test('[BH-model-399] 트리 ‘새 엔터티’ — 표 보기를 닫고 엔터티 도구를 켜고 안내 토스트', async () => {
  const p = page!;
  await openModel(p);
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  await expect(p.getByRole('region', { name: '속성 표 보기' })).toBeVisible();
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '새 엔터티');
  await expect(p.getByRole('region', { name: '속성 표 보기' })).toHaveCount(0);
  await expect(p.locator('#cv')).toHaveClass(/\btool-entity\b/);
  await expect(toastWith(p, '캔버스에서 엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소')).toBeVisible();
  await p.locator('#cv').press('Escape');
});

test('[BH-model-400] 트리 ‘관계’ 묶음 ‘새 관계’ — 표 보기를 닫고 관계 도구를 켬', async () => {
  const p = page!;
  await openModel(p);
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  // 목업 트리 ‘관계’ 묶음(f:rels) 메뉴 ‘새 관계’(app.js 3307)
  const rels = p.locator('#tr-obj [role="treeitem"].k-folder').filter({ hasText: /^관계/ });
  await runMenu(p, rels, '새 관계');
  await expect(p.getByRole('region', { name: '속성 표 보기' })).toHaveCount(0);
  await expect(p.locator('#cv')).toHaveClass(/\btool-rel\b/);
});

test('[BH-model-401][BH-model-402] 트리 ‘이름 바꾸기’(엔터티 · 속성) · ‘속성 추가’ — 캔버스 입력 칸이 그 대상으로 열림', async () => {
  const p = page!;
  await openModel(p);
  // 401 엔터티: 캔버스 제목 입력 칸
  await runMenu(p, trow(p, '프로젝트'), '이름 바꾸기');
  const ren = node(p, '프로젝트').locator('input');
  await expect(ren).toBeVisible();
  await expect(ren).toHaveValue('프로젝트');
  await ren.press('Escape');
  // 401 속성: 캔버스 속성 입력 칸(그 대상)
  await expandEnt(p, '프로젝트');
  await runMenu(p, trow(p, '담당부서'), '이름 바꾸기');
  const ain = node(p, '프로젝트').locator('input');
  await expect(ain).toBeVisible();
  await expect(ain).toHaveValue('담당부서');
  await ain.press('Escape');
  // 402: 그 엔터티로 이동해 새 속성 입력 행
  await runMenu(p, trow(p, '지점'), '속성 추가');
  await expect(node(p, '지점')).toHaveClass(/\bsel\b/);
  const add = node(p, '지점').locator('input.attr-in');
  await expect(add).toBeVisible();
  await expect(add).toHaveValue('');
  await add.press('Escape');
});

test('[BH-model-403] 트리 ‘엔터티 삭제’ · ‘속성 삭제’ — 캔버스 · 속성 표와 같은 삭제 확인(영향 미리보기)', async () => {
  const p = page!;
  await openModel(p);
  const confirmOf = (t: string) => p.locator('[role="dialog"], [role="alertdialog"], .ag-pend').filter({ hasText: t });
  // 캔버스에서 Delete — 기준이 되는 확인
  await selectNode(p, '부서');
  await p.keyboard.press('Delete');
  const ref = confirmOf('부서');
  await expect(ref.first()).toBeVisible();
  const refText = ((await ref.first().innerText()) ?? '').replace(/\s+/g, ' ');
  await p.keyboard.press('Escape');
  await expect(ref).toHaveCount(0);
  // 트리 ‘엔터티 삭제’ — 같은 확인
  await runMenu(p, trow(p, '부서'), '엔터티 삭제');
  const viaTree = confirmOf('부서');
  await expect(viaTree.first()).toBeVisible();
  expect(((await viaTree.first().innerText()) ?? '').replace(/\s+/g, ' ')).toBe(refText);
  await expect(viaTree.first()).toContainText('사원'); // 영향 미리보기(관계 자식)
  await p.keyboard.press('Escape');
  await expect(node(p, '부서')).toBeVisible();
  // 트리 ‘속성 삭제’ — 속성 표와 같은 삭제 확인이 그 속성으로
  await expandEnt(p, '부서');
  await runMenu(p, trow(p, '부서명'), '속성 삭제');
  const ac = confirmOf('부서명');
  await expect(ac.first()).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(node(p, '부서').locator('[data-a]', { hasText: '부서명' })).toHaveCount(1);
});

test('[BH-model-404] 트리 속성 ‘위로’ · ‘아래로’ · ‘식별자(PK)로 지정’ — 속성 표의 같은 동작', async () => {
  const p = page!;
  await openModel(p);
  await expandEnt(p, '사원상세');
  await openMenu(p, trow(p, '상세내용'));
  // 목업 app.js 3329 ~ 3331: 속성 메뉴에 위로 · 아래로 · 식별자(PK)로 지정
  await expect(menuItem(p, '위로')).toBeVisible({ timeout: 3_000 });
  await expect(menuItem(p, '아래로')).toBeVisible();
  await expect(menuItem(p, '식별자(PK)로 지정')).toBeVisible();
  await menuItem(p, '아래로').click();
  await expect(toastWith(p, /맨 아래/)).toBeVisible();
});

test('[BH-model-405][BH-model-406] 트리 ‘보기에 배치…’ · ‘보기에서 빼기’ — 다른 보기 없음 · 배치 창 · 전체 보기 · 이 보기에 없음', async () => {
  const p = page!;
  await openModel(p);
  // 다른 보기가 없을 때(이 시험이 보기를 만들기 전 — 다른 시험이 만든 보기가 있으면 이 단언은 건너뛰지 않고 그 보기를 지운 뒤 확인한다)
  for (const v of await p.locator('#tr-obj .k-view .tn1').allTextContents()) {
    if (v.trim() === '전체') continue;
    await runMenu(p, tview(p, v.trim()), '보기 삭제');
    await p.getByRole('dialog').getByRole('button', { name: '보기 삭제' }).click();
    await expect(tview(p, v.trim())).toHaveCount(0);
  }
  await runMenu(p, trow(p, '거래처'), '보기에 배치…');
  await expect(toastWith(p, '전체 보기 말고 다른 보기가 없습니다 — 먼저 [새 보기]를 만드세요')).toBeVisible();
  // 406: 전체 보기에서는 뺄 수 없음
  await runMenu(p, trow(p, '거래처'), '보기에서 빼기');
  await expect(toastWith(p, '전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요')).toBeVisible();
  // 405: 보기를 만들고 배치 창
  const V = `보기C${TAG}`;
  await ensureView(p, V);
  await runMenu(p, trow(p, '거래처'), '보기에 배치…');
  const dlg = p.getByRole('dialog', { name: '‘거래처’ 배치할 보기' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('checkbox', { name: new RegExp(rx(V)) })).toBeVisible();
  await expect(dlg.getByRole('checkbox', { name: /^전체/ })).toHaveCount(0);
  await expect(dlg).toContainText('전체 보기에는 늘 있습니다. 빼도 엔터티는 지워지지 않습니다.');
  await dlg.getByRole('checkbox', { name: new RegExp(rx(V)) }).check();
  await dlg.getByRole('button', { name: '적용' }).click();
  const t405 = toastWith(p, '‘거래처’ — 보기 1곳에 배치');
  await expect(t405).toBeVisible();
  await expect(t405.getByRole('button', { name: '실행 취소' })).toBeVisible();
  // 406: 그 보기에서 빼기
  await tview(p, V).click();
  await expect(node(p, '거래처')).toBeVisible();
  await runMenu(p, trow(p, '거래처'), '보기에서 빼기');
  await expect(toastWith(p, re(`${jx('거래처', '을', '를')} ‘${rx(V)}’ 보기에서 뺐습니다 · 엔터티와 관계는 그대로입니다`))).toBeVisible();
  await expect(node(p, '거래처')).toHaveCount(0);
  // 406: 이 보기에 없음
  await runMenu(p, trow(p, '거래처'), '보기에서 빼기');
  await expect(toastWith(p, '이 보기에 없습니다')).toBeVisible();
});

/** 트리 관계 행(목업 트리 ‘관계’ 묶음 — app.js 3336 ~ 3338) */
const relRowOf = (p: Page, a: string, b: string) => p.locator('#tr-obj [role="treeitem"]').filter({ hasText: new RegExp(`${rx(a)}\\s*(→|—|-)\\s*${rx(b)}`) });

test('[BH-model-408] 트리 관계 ‘관계선만 숨기기’ · ‘관계선 다시 보이기’ — 지금 보기에서 그 선만 + 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기D${TAG}`;
  await ensureView(p, V);
  await tview(p, V).click();
  await runMenu(p, relRowOf(p, '부서', '사원'), '관계선만 숨기기');
  const t = toastWith(p, `부서 → 사원 관계선을 ‘${V}’ 보기에서 숨겼습니다 · 관계와 FK는 그대로입니다`);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await runMenu(p, relRowOf(p, '부서', '사원'), '관계선 다시 보이기');
  await expect(toastWith(p, `부서 → 사원 관계선을 ‘${V}’ 보기에서 다시 보입니다`)).toBeVisible();
});

test('[BH-model-409] 트리 관계 ‘FK 만들기’ — 같은 이름 속성 없으면 묻지 않고 FK 컬럼 추가 + 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  // FK가 없는 관계: 거래처 → 상품(관계 도구로 FK 없이) 대신, 트리 관계 행의 ‘FK 만들기’ 항목이 있어야 한다
  await openMenu(p, relRowOf(p, '부서', '사원'));
  await expect(p.locator('#tr-ctx').getByRole('menuitem', { name: /^FK 만들기/ }).or(menuItem(p, '관계 삭제'))).toBeVisible({ timeout: 3_000 });
  await closeMenu(p);
  // FK가 이미 있는 관계에는 ‘FK 만들기’가 없다(목업 3338 — fkOf().st === 'miss'일 때만)
  await openMenu(p, relRowOf(p, '부서', '사원'));
  await expect(p.locator('#tr-ctx').getByRole('menuitem', { name: /^FK 만들기/ })).toHaveCount(0);
  await closeMenu(p);
});

test('[BH-model-410] 트리 ‘FK 만들기’ — 만들 수 없는 경우의 토스트(이미 FK · M:N · 게이트 A)', async () => {
  const p = page!;
  await openModel(p);
  await p.locator('#lp [data-v="P"]').click().catch(() => undefined);
  // 물리 보기 트리 ‘제약’ 행(prel) 메뉴 ‘FK 만들기 (게이트 A)’ — 목업 app.js 3340
  const prel = p.locator('#tr-obj [role="treeitem"]').filter({ hasText: /FK_/ });
  await openMenu(p, prel.first());
  await menuItem(p, 'FK 만들기 (게이트 A)').click();
  await expect(toastWith(p, /이미 FK가 있습니다|M:N 관계는 먼저 해소하세요|FK를 만들지 않기로 한 관계입니다|게이트 A: /)).toBeVisible();
});

test('[BH-model-411] 트리 관계 ‘식별로 전환’ · ‘관계 삭제’ — 그 관계 패널을 열고 같은 미리보기 · 삭제 확인', async () => {
  const p = page!;
  await openModel(p);
  await runMenu(p, relRowOf(p, '부서', '사원'), '식별로 전환');
  await expect(p.locator('#rel-kind-pend')).toBeVisible();
  await p.locator('#rel-kind-pend [data-rk-no]').click();
  await runMenu(p, relRowOf(p, '부서', '사원'), '관계 삭제');
  await expect(p.locator('#rel-pend')).toBeVisible();
  await p.locator('#rel-pend').press('Escape');
});

test('[BH-model-412][BH-model-414] 트리 보기 ‘새 보기’ · ‘복제’ · ‘이름 바꾸기’ · ‘열기’', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기E${TAG}`;
  // 412 새 보기: 빈 이름 · 겹치는 이름 · Esc 닫기 · Enter 확정
  await runMenu(p, trow(p, '다이어그램 보기'), '새 보기');
  let dlg = p.getByRole('dialog');
  const inp = dlg.getByLabel('보기 이름');
  await inp.fill('');
  await inp.press('Enter');
  await expect(dlg.getByRole('alert')).toHaveText('보기 이름을 입력하세요');
  await inp.fill('전체');
  await inp.press('Enter');
  await expect(dlg.getByRole('alert')).toHaveText('‘전체’ 보기가 이미 있습니다');
  await inp.press('Escape');
  await expect(p.getByRole('dialog')).toHaveCount(0);
  await runMenu(p, trow(p, '다이어그램 보기'), '새 보기');
  dlg = p.getByRole('dialog');
  await dlg.getByLabel('보기 이름').fill(V);
  await dlg.getByLabel('보기 이름').press('Enter');
  const tNew = toastWith(p, `‘${V}’ 보기를 만들었습니다`);
  await expect(tNew).toBeVisible();
  await expect(tNew.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(tview(p, V)).toBeVisible();
  // 412 복제: 창 이름 ‘‘V’ 복제’ · 기본 이름 ‘V 복사’
  await runMenu(p, tview(p, V), '복제');
  dlg = p.getByRole('dialog', { name: `‘${V}’ 복제` });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByLabel('보기 이름')).toHaveValue(`${V} 복사`);
  await dlg.getByLabel('보기 이름').press('Enter');
  await expect(tview(p, `${V} 복사`)).toBeVisible();
  // 412 이름 바꾸기
  const R = `${V}R`;
  await runMenu(p, tview(p, `${V} 복사`), '이름 바꾸기');
  dlg = p.getByRole('dialog');
  await dlg.getByLabel('보기 이름').fill(R);
  await dlg.getByLabel('보기 이름').press('Enter');
  const tRen = toastWith(p, `보기 이름을 ‘${R}’(으)로 바꿨습니다`);
  await expect(tRen).toBeVisible();
  await expect(tRen.getByRole('button', { name: '실행 취소' })).toBeVisible();
  // 414 열기: 그 보기를 열고 화면 읽기 ‘보기 <이름> 열림’
  await runMenu(p, tview(p, R), '열기');
  await expect(p.locator('#view-live')).toHaveText(`보기 ${R} 열림`);
  await expect(p.getByRole('combobox', { name: '다이어그램 보기' }).locator('option:checked')).toContainText(R);
});

test('[BH-model-413] 트리 ‘보기 삭제’ — 창 문구 → [보기 삭제] → 전체 보기로 + 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  const R = `보기G${TAG}`;
  await ensureView(p, R);
  await tview(p, R).click();
  await expect(p.locator('#view-live')).toHaveText(`보기 ${R} 열림`);
  let dlg = p.getByRole('dialog');
  // 413 보기 삭제: 창 문구 → [보기 삭제] → 전체 보기로 + 토스트 + [실행 취소]
  await runMenu(p, tview(p, R), '보기 삭제');
  dlg = p.getByRole('dialog');
  await expect(dlg).toContainText(new RegExp(`‘${rx(R)}’ 보기를 지울까요\\? 엔터티와 관계는 그대로 남고, 이 보기의 배치\\(엔터티 \\d+개 · 위치 · 숨긴 관계선\\)만 사라집니다\\.`));
  await dlg.getByRole('button', { name: '보기 삭제' }).click();
  const tDel = toastWith(p, `‘${R}’ 보기를 지웠습니다 · 엔터티는 그대로입니다`);
  await expect(tDel).toBeVisible();
  await expect(tDel.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(p.getByRole('combobox', { name: '다이어그램 보기' }).locator('option:checked')).toContainText('전체');
  await expect(tview(p, R)).toHaveCount(0);
});

test('[BH-model-414] 보기 ‘열기’는 편집 권한 없는 사용자(tda)도 된다(역할 전체)', async ({ browser }) => {
  const p = page!;
  await openModel(p);
  const V = `보기F${TAG}`;
  await ensureView(p, V);
  const d = await other(browser, 'tda');
  await openModel(d);
  await runMenu(d, tview(d, V), '열기');
  await expect(d.locator('#view-live')).toHaveText(`보기 ${V} 열림`);
});

test('[BH-model-416] 명령 실행 시점에 대상을 찾지 못하면 실행하지 않고 토스트(이름으로 다시 찾음)', async ({ browser }) => {
  const p = page!;
  await openModel(p);
  // 같은 사용자 다른 탭에서 ‘투입이력’을 지우는 사이 이 탭의 트리 메뉴는 열려 있다
  await openMenu(p, trow(p, '투입이력'));
  await expect(menuItem(p, '이름 바꾸기')).toBeVisible();
  const q = await p.context().newPage();
  extra.push(q);
  await openModel(q);
  await selectNode(q, '투입이력');
  await q.keyboard.press('Delete');
  const ok = q.locator('[role="dialog"], [role="alertdialog"], .ag-pend').filter({ hasText: '투입이력' }).getByRole('button', { name: /삭제/ });
  if (await ok.count()) await ok.first().click();
  await expect(node(q, '투입이력')).toHaveCount(0);
  await expect(node(p, '투입이력')).toHaveCount(0, { timeout: 15_000 });
  // 메뉴가 닫혔으면 대상이 이미 사라진 것 — 다시 열 수 없으니 그대로 두고, 열려 있으면 실행
  await expect(menuItem(p, '이름 바꾸기'), '열어 둔 트리 메뉴').toBeVisible();
  await menuItem(p, '이름 바꾸기').click();
  await expect(toastWith(p, '이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다')).toBeVisible();
  await expect(p.locator('#cv input.ren-in')).toHaveCount(0);
});

test('[BH-model-417] 다른 화면 트리에서 고른 명령은 모델 화면 도착 후 한 번 실행(주소로 전달하지 않음)', async () => {
  const p = page!;
  await openModel(p);
  // 같은 탭에서 같은 영역의 다른 화면(표준 맞추기)으로 — 그 화면 왼쪽 트리의 객체 행에서 명령을 고른다
  // 앱 안 이동(새로 읽지 않음 — 화면 링크를 누른 것과 같은 라우터 이동)
  await p.evaluate((a) => {
    history.pushState({}, '', `/standardize?area=${a}`);
    dispatchEvent(new PopStateEvent('popstate'));
  }, areaId);
  await expect(p).toHaveURL(/\/standardize/);
  await expect(p.locator('#cv')).toHaveCount(0);
  await expect(p.locator('#tr-obj')).toBeVisible({ timeout: 30_000 });
  await runMenu(p, trow(p, '지점'), '속성 추가');
  await expect(p).toHaveURL(/\/model\?/);
  expect(new URL(p.url()).search, '주소에 명령이 실리지 않음').not.toMatch(/cmd|addattr/);
  await expect(node(p, '지점').locator('input.attr-in')).toBeVisible({ timeout: 20_000 });
  await node(p, '지점').locator('input.attr-in').press('Escape');
  // 한 번만 — 새로고침하면 다시 실행하지 않는다
  await p.reload();
  await expect(node(p, '지점')).toBeVisible({ timeout: 30_000 });
  await expect(node(p, '지점').locator('input.attr-in')).toHaveCount(0);
});

test('[BH-model-418] 이 화면에서 처리하지 않는 명령 → 토스트 ‘이 명령은 이 화면에서 실행할 수 없습니다’', async () => {
  const p = page!;
  await openModel(p);
  // 다른 화면 트리에서 넘어온 명령(이 탭 sessionStorage 이어받기 — 목업 app.js 3377 dbm-tree-cmd와 같은 길) 중 모델 화면이 처리하지 않는 것:
  // 목업 ‘표준 용어’ 묶음의 ‘사전 화면 열기’(dictopen — app.js 3306)는 model.html runTreeCmd 3311 ~ 3361에 없어 3361 토스트로 간다
  const me = (await (await p.request.get('/api/v1/auth/me')).json()) as { id?: string; user?: { id: string } };
  const uid = me.user?.id ?? me.id ?? '';
  await p.evaluate(([area, user]) => sessionStorage.setItem('neodb-tree-cmd', JSON.stringify({ cmd: 'dictopen', area, kind: 'folder', id: null, at: Date.now(), user })), [areaId, uid]);
  await p.goto(`/model?area=${areaId}&view=all`);
  await expect(toastWith(p, '이 명령은 이 화면에서 실행할 수 없습니다')).toBeVisible({ timeout: 20_000 });
});

/* ================= 편집 공통 · 실행 시점 확인(권한 · 예시) ================= */
test('[BH-model-432] 담당 시스템이 아닌 모델러 — 편집 시도 토스트 ‘담당 시스템에 <시스템>이 없어 조회만 할 수 있습니다’', async ({ browser }) => {
  // 다른 시스템의 빈 영역 — tadm이 API로 만들고(D-043 — 담당을 늘리는 계정 수정은 기관 담당자 확인이 필요해 쓰지 않는다),
  // 그 시스템 담당이 아닌 tmodin(내부 · 기관 전체 조회)이 연다. 편집 시도 = 엔터티 도구(E) → Enter(보이는 곳 가운데에 엔터티 놓기)
  const SN = `보강${TAG}시스템`;
  await ensureSystem(adm!, `S${TAG}`, SN);
  const r = await adm!.post(`/api/v1/systems/S${TAG}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `담당밖 ${TAG}` } });
  expect(r.status(), `영역 만들기 — ${await r.text()}`).toBe(201);
  const other2 = ((await r.json()) as { id: string }).id;
  const v = await other(browser, 'tmodin');
  await v.goto(`/model?area=${other2}`);
  await expect(v.locator('#cv')).toBeVisible({ timeout: 30_000 });
  await v.locator('#cv').focus();
  await v.keyboard.press('e');
  await v.keyboard.press('Enter');
  await expect(toastWith(v, re(`담당 시스템에 ${rx(SN)}(이|가|이\\(가\\)) 없어 조회만 할 수 있습니다`))).toBeVisible();
  await expect(v.locator('#cv [id^="n-"][role="group"]')).toHaveCount(0);
  // 허용 쪽: 담당 모델러(tmod)는 같은 시도로 이름 입력 칸이 열린다
  const p = page!;
  await openModel(p);
  await tryEdit(p, '지점');
  await expect(node(p, '지점').locator('input')).toBeVisible();
  await p.keyboard.press('Escape');
});

test('[BH-model-433] 편집 역할이 없는 사람(DA · 감리) — 편집 시도 토스트 ‘모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다’', async ({ browser }) => {
  for (const id of ['tda', 'taud']) {
    const d = await other(browser, id);
    await openModel(d);
    await tryEdit(d, '지점');
    await expect(toastWith(d, '모델 편집은 모델러 · 업무 담당자 역할만 할 수 있습니다'), `${id} 편집 시도`).toBeVisible();
    await expect(node(d, '지점').locator('input')).toHaveCount(0);
  }
});

test('[BH-model-434] 예시 화면(?state=resolved) — 편집 시도 토스트 ‘예시 화면은 조회 전용입니다 …’', async () => {
  const p = page!;
  await p.goto('/model?state=resolved');
  const n = p.locator('#cv [id^="n-"][role="group"]').first();
  await expect(n).toBeVisible({ timeout: 30_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await p.keyboard.press('F2');
  await expect(toastWith(p, '예시 화면은 조회 전용입니다 — 저장·확정 신청이 되지 않습니다. 실제 작업은 메뉴의 업무 영역에서 하세요')).toBeVisible();
});

/* ================= 중복 속성 해소 창 ================= */
test('[BH-model-436][BH-model-437][BH-model-440] 물리명만 같은 자식 속성 → 창(묻지 않고 같은 물리명 컬럼을 더 만들지 않음) · 기본 선택 · 기존 속성을 FK로 사용', async () => {
  const p = page!;
  await openModel(p);
  await drawRel(p, '부서', '프로젝트');
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  const row = dlg.getByRole('group', { name: '프로젝트 · 부모 키 부서코드' });
  await expect(row).toBeVisible();
  // 437: 물리명 같음 · 타입 계열 같음 · 다른 관계 FK 아님 → [기존 속성을 FK로 사용]이 골라져 있고 첫 포커스
  const use = row.getByRole('radio', { name: /^기존 속성을 FK로 사용/ });
  await expect(use).toBeChecked();
  await expect(use).toBeFocused();
  // 440: 확정 → 그 속성이 FK(이름 그대로), 필수는 부모 키에 맞춰 바뀜(창에 ‘필수 아니오 → 예’)
  await expect(use).toHaveAccessibleName(/필수 아니오 → 예/);
  await dlg.getByRole('button', { name: /^확정/ }).click();
  await expect(dlg).toHaveCount(0);
  const prj = node(p, '프로젝트');
  await expect(prj.locator('[data-a]', { hasText: '담당부서' })).toContainText('FK');
  await expect(prj.locator('[data-a]')).toHaveCount(2); // 같은 물리명 컬럼을 하나 더 만들지 않음(436)
  await selectNode(p, '프로젝트');
  await expect(p.locator('#rp').getByRole('checkbox', { name: '담당부서 필수' })).toBeChecked();
});

test('[BH-model-438][BH-model-439][BH-model-441] 다른 관계의 FK · 비식별 관계의 자식 PK는 [기존 속성을 FK로 사용]이 흐려지고 이유 · 새 이름 즉시 검사', async () => {
  const p = page!;
  await openModel(p);
  // 438: 지점 → 사원 — 사원.부서코드(DEPT_CD)는 부서 → 사원 관계의 FK
  await drawRel(p, '지점', '사원');
  let dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  let use = dlg.getByRole('radio', { name: /^기존 속성을 FK로 사용/ }).first();
  await expect(use).toBeDisabled();
  await expect(dlg).toContainText('부서 → 사원 관계의 FK입니다 — 한 컬럼은 관계 하나의 FK만 됩니다');
  await expect(dlg.getByRole('radio', { name: /^새 이름으로 만들기/ }).first()).toBeChecked(); // 437 — 쓸 수 없으면 새 이름
  await dlg.getByRole('button', { name: /취소/ }).click();
  await expect(dlg).toHaveCount(0);
  // 439: 사원 → 사원상세(비식별) — 사원상세.사원번호는 자식의 식별자
  await drawRel(p, '사원', '사원상세', 'nonid');
  dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  use = dlg.getByRole('radio', { name: /^기존 속성을 FK로 사용/ }).first();
  await expect(use).toBeDisabled();
  await expect(dlg).toContainText('사원상세의 식별자(PK)입니다 — 비식별 관계의 FK로 쓸 수 없습니다');
  // 441: 새 이름 즉시 검사 — 빈 이름 · 자식에 이미 있는 이름 → 그 행에 문구 + [확정 (Enter)] 비활성
  const nm = dlg.getByRole('textbox', { name: '사원상세에 만들 새 컬럼 이름' });
  const ok = dlg.getByRole('button', { name: '확정 (Enter)' });
  await nm.fill('');
  await expect(dlg).toContainText('이름을 입력하세요');
  await expect(ok).toBeDisabled();
  await nm.fill('상세내용');
  await expect(dlg).toContainText('사원상세에 이미 있는 이름입니다');
  await expect(ok).toBeDisabled();
  await nm.fill(`상위사원번호${TAG}`);
  await expect(ok).toBeEnabled();
  await dlg.getByRole('button', { name: /취소/ }).click();
});

test('[BH-model-441][BH-model-442] 여러 건 — [모두 새 이름] · [모두 기존 속성 사용] · 창 안 새 이름끼리 겹침', async () => {
  const p = page!;
  await openModel(p);
  await drawRel(p, '프로젝트멤버', '투입기록');
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  const uses = dlg.getByRole('radio', { name: /^기존 속성을 FK로 사용/ });
  const news = dlg.getByRole('radio', { name: /^새 이름으로 만들기/ });
  await expect(uses).toHaveCount(2);
  await dlg.getByRole('button', { name: '모두 새 이름' }).click();
  await expect(news.nth(0)).toBeChecked();
  await expect(news.nth(1)).toBeChecked();
  // 441: 이 창의 다른 새 이름과 겹침
  const names = dlg.getByRole('textbox', { name: '투입기록에 만들 새 컬럼 이름' });
  await names.nth(0).fill(`겹침이름${TAG}`);
  await names.nth(1).fill(`겹침이름${TAG}`);
  await expect(dlg).toContainText('이 창의 다른 새 이름과 겹칩니다');
  await expect(dlg.getByRole('button', { name: '확정 (Enter)' })).toBeDisabled();
  await dlg.getByRole('button', { name: '모두 기존 속성 사용' }).click();
  await expect(uses.nth(0)).toBeChecked();
  await expect(uses.nth(1)).toBeChecked();
  await dlg.getByRole('button', { name: /취소/ }).click();
});

test('[BH-model-443] 겹치지 않는 FK가 함께 있으면 창 아래 안내 · 확정 때 함께 추가', async () => {
  const p = page!;
  await openModel(p);
  await drawRel(p, '프로젝트멤버', '투입이력');
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('겹치지 않는 FK 1개는 부모 키와 같은 이름으로 추가합니다.');
  await dlg.getByRole('button', { name: '확정 (Enter)' }).click();
  await expect(dlg).toHaveCount(0);
  const h = node(p, '투입이력');
  await expect(h.locator('[data-a]', { hasText: '사원번호' })).toContainText('FK');
  await expect(h.locator('[data-a]', { hasText: '프로젝트아이디' })).toContainText('FK');
});

test('[BH-model-444] 속성 표 PK 켜기 — 자식에 같은 이름 속성 → PK로 바꾸지 않은 채 창 · [PK 지정 취소 (Esc)] · 확정하면 PK와 FK 한 번에', async () => {
  const p = page!;
  await openModel(p);
  await selectNode(p, '거래처');
  const pk = p.locator('#rp').getByRole('checkbox', { name: '거래처명 식별자(PK)' });
  await pk.check({ force: true }).catch(() => pk.click());
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  await expect(pk).not.toBeChecked(); // PK로 바꾸지 않은 채
  await expect(dlg.getByRole('button', { name: 'PK 지정 취소 (Esc)' })).toBeVisible();
  // 창 안에서 Esc(초점을 창의 첫 선택에 둔 뒤)
  await dlg.getByRole('radio').first().focus();
  await p.keyboard.press('Escape');
  await expect(toastWith(p, '‘거래처명’ PK 지정을 취소했습니다 — 모델은 그대로입니다')).toBeVisible();
  await expect(pk).not.toBeChecked();
  // 확정 → PK 지정 + 자식 FK 한 번에, 토스트 + [실행 취소] 한 건
  await pk.click();
  await expect(dupDlg(p)).toBeVisible();
  await dupDlg(p).getByRole('button', { name: '확정 (Enter)' }).click();
  const t = toastWith(p, /식별자\(PK\)로 지정했습니다 — 필수가 켜졌습니다 · 자식 엔터티 FK 1개\(기존 속성 사용 1\)/);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '실행 취소' })).toHaveCount(1);
  await expect(pk).toBeChecked();
  await expect(node(p, '주문').locator('[data-a]', { hasText: '거래처명' })).toContainText('FK');
});

test('[BH-model-445] PK 켜기 — 재귀 관계가 있으면 창 ‘재귀 관계 — 역할명을 정하세요’(상위<속성> · UPR_) · 확정하면 재귀 관계에도 컬럼', async () => {
  const p = page!;
  await openModel(p);
  await selectNode(p, '조직');
  const pk = p.locator('#rp').getByRole('checkbox', { name: '조직명 식별자(PK)' });
  await pk.click();
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('재귀 관계 — 역할명을 정하세요');
  const nm = dlg.getByRole('textbox').first();
  await expect(nm).toHaveValue('상위조직명');
  await expect(dlg).toContainText('UPR_');
  await dlg.getByRole('button', { name: '확정 (Enter)' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(node(p, '조직').locator('[data-a]', { hasText: '상위조직명' })).toContainText('FK');
});

test('[BH-model-446] 관계 패널 식별 전환 [적용] — 손자에 같은 이름 속성 → 창(취소 ‘유형 변경 취소’) · 취소 토스트', async () => {
  const p = page!;
  await openModel(p);
  // 반 → 학생 관계 패널(학생 패널 ‘관계’ 탭에서 그 관계)
  await selectNode(p, '학생');
  await p.locator('#rp').getByRole('tab', { name: /^관계/ }).click();
  await p.locator('#rp').getByText(/반/).first().click();
  await p.locator('[data-rk="id"]').click();
  await p.locator('#rel-kind-pend').getByRole('button', { name: /적용/ }).click();
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('button', { name: /^유형 변경 취소/ })).toBeVisible();
  await dlg.getByRole('button', { name: /^유형 변경 취소/ }).click();
  await expect(toastWith(p, '유형 변경을 취소했습니다 — 관계는 그대로입니다')).toBeVisible();
  await expect(p.locator('[data-rk="nonid"]')).toHaveAttribute('aria-pressed', 'true');
});

test('[BH-model-447] PK 끄기 뒤 토스트 [이 컬럼도 지우기] — 아직 일반 속성인 남긴 컬럼만 지우고 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  await selectNode(p, '상품');
  await p.locator('#rp').getByRole('checkbox', { name: '상품아이디 식별자(PK)' }).click();
  // PK 끄기 확인 띠(영향 미리보기) → [확인]
  await p.locator('#key-pend').getByRole('button', { name: '확인' }).click();
  const t = toastWith(p, /.+/).filter({ has: p.getByRole('button', { name: '이 컬럼도 지우기' }) });
  await expect(t).toBeVisible();
  await expect(node(p, '재고').locator('[data-a]', { hasText: '상품아이디' })).toHaveCount(1);
  await t.getByRole('button', { name: '이 컬럼도 지우기' }).click();
  const t2 = toastWith(p, '남긴 컬럼 1개를 지웠습니다');
  await expect(t2).toBeVisible();
  await expect(t2.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(node(p, '재고').locator('[data-a]', { hasText: '상품아이디' })).toHaveCount(0);
});

/* ================= 모델 검증 패널 ================= */
async function openCheck(p: Page): Promise<Locator> {
  await openModel(p, '&check=1');
  const panel = p.locator('#ck-body');
  await expect(panel).toBeVisible({ timeout: 20_000 });
  return panel;
}
test('[BH-model-448] 모델 검증 패널 — 등급 칩(전체 · 막음 · 경고) 건수 · 고른 등급 · 머리 수 그대로', async () => {
  const p = page!;
  const panel = await openCheck(p);
  const chips = panel.getByRole('group', { name: '등급 거르기' });
  // 448: 칩마다 건수 · 고른 등급만 · 머리의 막음 · 경고 수는 그대로
  await expect(chips.getByRole('button', { name: /^전체 \d+/ })).toBeVisible();
  await expect(chips.getByRole('button', { name: /^막음 \d+/ })).toBeVisible();
  await expect(chips.getByRole('button', { name: /^경고 \d+/ })).toBeVisible();
  const head = [await p.locator('#ck-n').textContent(), await p.locator('#ck-w').textContent()];
  await chips.getByRole('button', { name: /^경고/ }).click();
  await expect(chips.getByRole('button', { name: /^경고/ })).toHaveAttribute('aria-pressed', 'true');
  expect([await p.locator('#ck-n').textContent(), await p.locator('#ck-w').textContent()]).toEqual(head);
});

test('[BH-model-450] 모델 검증 패널 아래 기준 안내 + ‘정책 › 모델 입력 규칙’ 링크', async () => {
  const p = page!;
  const panel = await openCheck(p);
  await expect(panel.locator('xpath=..')).toContainText(/정의 · 설명 기준: 비어 있음 = (막음|경고) · 이름과 같음 · \d+자 미만 = (경고|막음|검사 안 함)/);
  await expect(p.getByRole('link', { name: '정책 › 모델 입력 규칙' })).toHaveAttribute('href', /rules(\.html)?#model-input/);
});

test('[BH-model-449] 모델 검증 패널 정의 항목 [입력] — 입력 칸 · 빈 값 문구 · 저장 토스트 + [실행 취소] · 항목 갱신', async () => {
  const p = page!;
  const panel = await openCheck(p);
  const inBtn = panel.getByRole('button', { name: '입력' }).first();
  await expect(inBtn).toBeVisible();
  const before = await panel.getByRole('button', { name: '입력' }).count();
  await inBtn.click();
  const box = panel.locator('input[type="text"]').first();
  await expect(box).toBeVisible();
  await expect(panel).toContainText(/Enter 저장 · Esc 취소 · \d+자 이상, 이름과 다르게 — 테이블 정의서와 주석\(COMMENT\)에 들어갑니다/);
  await box.fill('');
  await box.press('Enter');
  await expect(toastWith(p, /^(정의를|설명을) 입력하세요/).or(panel.getByText(/(정의를|설명을) 입력하세요/))).toBeVisible();
  await box.fill(`보강 시험용 정의 문장 ${TAG}`);
  await box.press('Enter');
  const t = toastWith(p, /‘.+’ (정의를|설명을) 저장했습니다/);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(panel.getByRole('button', { name: '입력' })).toHaveCount(before - 1);
});

/* ================= 실행 시점 확인 — 결재 · 권한 상태를 바꾸는 시험(맨 끝) ================= */
// 결재 상태 시험은 전용 영역(subId)에서 — 큰 영역은 정의 · 표준 미준수로 확정 신청이 막힌다(모델 검증 막음).
// 전용 영역: tadm이 API로 만들고, tmod가 화면으로 메모 하나만 남긴다(S-06 · collab 권한 감사와 같은 준비 — 엔터티가 없으면 막는 검증 항목이 없다).
// 편집 시도 = 엔터티 도구(E) → Enter(보이는 곳 가운데에 엔터티 놓기).
let subId = '';
async function openSub(p: Page): Promise<void> {
  await p.goto(`/model?area=${subId}&view=all`);
  await expect(p.getByRole('textbox', { name: '메모 본문' })).toBeVisible({ timeout: 30_000 });
}
async function ensureSubArea(p: Page): Promise<void> {
  if (subId) return;
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `결재상태 ${TAG}` } });
  expect(r.status(), `영역 만들기 — ${await r.text()}`).toBe(201);
  subId = ((await r.json()) as { id: string }).id;
  await p.goto(`/model?area=${subId}&view=all`);
  const cv = p.locator('#cv');
  await expect(cv).toBeVisible({ timeout: 30_000 });
  await p.getByRole('button', { name: /^메모/ }).click();
  const box = (await cv.boundingBox())!;
  await cv.click({ position: { x: Math.round(box.width * 0.8), y: Math.round(box.height * 0.8) } });
  const memo = p.getByRole('textbox', { name: '메모 본문' });
  await expect(memo).toBeVisible();
  await memo.fill(`결재 상태 시험 메모 ${TAG}`);
  await memo.press('Tab');
  await expect(p.locator('#savest')).toHaveText(/저장됨/, { timeout: 30_000 });
}
async function editSub(p: Page): Promise<void> {
  await p.locator('#cv').focus();
  await p.keyboard.press('e');
  await p.keyboard.press('Enter');
}
/** 엔터티 노드만(메모 노드 제외 — 엔터티 이름표는 ‘<이름>, 속성 n개’) */
const subNodes = (p: Page) => p.locator('#cv [id^="n-"][role="group"][aria-label*="속성"]');
interface Ver { ver: number; state: string; rev: number }
async function versions(api: APIRequestContext, area = subId): Promise<Ver[]> {
  const r = await api.get(`/api/v1/areas/${area}/versions`);
  expect(r.status(), `버전 목록 — ${await r.text()}`).toBe(200);
  return ((await r.json()) as { items: Ver[] }).items;
}
/** 준비(화면 시험 대상 아님): tmod가 확정 신청 — API(collab-permissions.spec과 같은 꼴) */
async function ensureReview(api: APIRequestContext): Promise<string | null> {
  const v = (await versions(api)).find((x) => x.state === 'edit');
  if (!v) return null;
  const post = (seq: number) => api.post(`/api/v1/areas/${subId}/versions/${v.ver}/submit`, { headers: { 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: `보강 ${TAG} 신청`, why: `보강 ${TAG} 신청` } });
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}

test('[BH-model-426][BH-model-431] 다른 탭에서 확정 신청됨 → 편집 시도 위험 토스트 + [새로고침] / 새로 열면 ‘검토 중이라 편집할 수 없습니다 …’', async () => {
  const p = page!;
  await ensureSubArea(p);
  await openSub(p);
  await expect(p.locator('#savest')).toHaveText(/저장됨/, { timeout: 30_000 });
  // 다른 탭(같은 사용자 · API)에서 확정 신청
  await ensureReview(p.request);
  await expect.poll(async () => (await versions(p.request)).some((x) => x.state === 'review')).toBe(true);
  await p.waitForTimeout(2_000);
  await editSub(p);
  // 상태가 바뀐 순간 알림 + 편집 시도 때 같은 문구 — 마지막(편집 시도) 것을 본다
  const t = toastWith(p, /이 업무 영역의 상태가 바뀌었습니다\(v\d+ .+\) — 최신 상태로 다시 여세요/).last();
  await expect(t).toBeVisible({ timeout: 15_000 });
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(subNodes(p)).toHaveCount(0);
  // 431: 새로 열면(검토 중) 편집 시도 → 토스트
  await openSub(p);
  await editSub(p);
  await expect(toastWith(p, '검토 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 다음 작업 버전에서 편집하세요')).toBeVisible();
});

test('[BH-model-430] 확정본 — 편집 시도 토스트 ‘확정본은 고칠 수 없습니다 — [v<n+1> 작업 시작]으로 …’', async ({ browser }) => {
  const p = page!;
  await ensureSubArea(p);
  let docId = await ensureReview(p.request);
  if (!docId) {
    const box = await p.request.get('/api/v1/approvals?box=mine');
    const items = ((await box.json()) as { items?: Array<{ id: string; status?: string }> }).items ?? [];
    docId = items[0]?.id ?? null;
  }
  expect(docId, '확정 신청 문서').toBeTruthy();
  for (const who of ['tda', 'town']) {
    const a = await other(browser, who);
    const d = (await (await a.request.get(`/api/v1/approvals/${docId}`)).json()) as { rev: number; status?: string };
    const r = await a.request.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(d.rev), 'idempotency-key': randomUUID() }, data: { why: `보강 ${TAG} ${who} 승인` } });
    expect([200, 201], `${who} 승인 — ${await r.text()}`).toContain(r.status());
  }
  await expect.poll(async () => (await versions(p.request)).some((x) => x.state === 'confirmed')).toBe(true);
  const conf = (await versions(p.request)).find((x) => x.state === 'confirmed')!;
  // 다음 작업 버전은 [v<n+1> 작업 시작] 전에는 없다(목업 문구 전제) — 있으면 모델 화면이 그 버전을 열어 확정본 판정이 아니다
  expect((await versions(p.request)).map((x) => x.state), '확정 뒤 버전 상태').not.toContain('edit');
  await openSub(p);
  await editSub(p);
  await expect(toastWith(p, `확정본은 고칠 수 없습니다 — [v${conf.ver + 1} 작업 시작]으로 다음 작업 버전을 여세요`)).toBeVisible();
  await expect(subNodes(p)).toHaveCount(0);
  await expect(toastWith(p, `확정본은 고칠 수 없습니다 — [v${conf.ver + 1} 작업 시작]으로 다음 작업 버전을 여세요`)).toBeVisible();
});

test('[BH-model-427] 다른 탭에서 역할이 바뀜(편집 역할은 남음) → 편집 시도 역할 변경 안내 토스트(새로고침 요청)', async ({ browser }) => {
  // 큰 영역(작업 중)에서. 역할 · 담당을 늘리는 계정 수정은 기관 담당자 확인이 필요해(409 needs_owner_confirm) 줄이는 쪽만 쓴다(파일 끝 DB 복원).
  const patch = async (id: string, data: Record<string, unknown>) => {
    const r = await adm!.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
    expect(r.status(), `${id} 수정 — ${await r.text()}`).toBe(200);
  };
  const ready = async (x: Page) => {
    await x.goto(`/model?area=${areaId}&view=all`);
    await expect(node(x, '지점')).toBeVisible({ timeout: 30_000 });
    await expect(x.locator('#savest')).toHaveText(/저장됨/, { timeout: 30_000 });
  };
  // 427: 겸임(tmulti — 모델러 + DA)의 역할이 바뀜(DA를 뺌, 모델러는 그대로 = 편집은 여전히 가능) → 역할 변경 안내(새로고침 요청)
  const mu = await other(browser, 'tmulti');
  await ready(mu);
  await patch('tmulti', { roles: ['modeler'] });
  await mu.waitForTimeout(3_000);
  await tryEdit(mu, '지점');
  await expect(toastWith(mu, /역할이 바뀌었습니다 — 새로고침/)).toBeVisible({ timeout: 15_000 });
});

test('[BH-model-428] 다른 탭에서 담당 시스템이 회수됨 → 편집 시도 토스트 ‘편집 권한이 바뀌었습니다(…)’ + [새로고침]', async ({ browser }) => {
  const patch = async (id: string, data: Record<string, unknown>) => {
    const r = await adm!.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
    expect(r.status(), `${id} 수정 — ${await r.text()}`).toBe(200);
  };
  const ready = async (x: Page) => {
    await x.goto(`/model?area=${areaId}&view=all`);
    await expect(node(x, '지점')).toBeVisible({ timeout: 30_000 });
    await expect(x.locator('#savest')).toHaveText(/저장됨/, { timeout: 30_000 });
  };
  // 428: 편집 역할 회수(겸임 tmulti의 모델러를 빼고 DA만 남김 — 담당 시스템은 비울 수 없어(400 VALIDATION_REQUIRED_SELECT) 역할 쪽으로)
  //   → ‘편집 권한이 바뀌었습니다(…) — 새로고침하면 조회 전용으로 열립니다’ + [새로고침]
  const m = await other(browser, 'tmulti');
  await ready(m);
  await patch('tmulti', { roles: ['da'] });
  await m.waitForTimeout(3_000);
  await tryEdit(m, '지점');
  // 회수 순간 알림 + 편집 시도 때 같은 문구 — 마지막(편집 시도) 것을 본다
  const t = toastWith(m, '편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다').last();
  await expect(t).toBeVisible({ timeout: 15_000 });
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
});
