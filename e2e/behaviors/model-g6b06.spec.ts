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
import { expandTreeFolders } from '../fixtures/tree';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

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
/** 시험 안에서 연 화면(other · 공용 컨텍스트의 새 탭) — 그 시험이 끝나면 닫는다(afterEach) */
const extra: Page[] = [];
/**
 * 시험에서 연 화면을 닫는다 — 따로 연 컨텍스트(other)는 컨텍스트째, 공용 화면(page)의 컨텍스트에 연 새 탭은 그 탭만.
 * G6(P6) 1 · 2회차 붕괴: afterAll에서만 닫아 파일 끝까지 모델 화면이 쌓였고 model-g6b06:1412에서 Target crashed → 작업 프로세스 0xC0000142.
 */
async function closeExtra(): Promise<void> {
  for (const x of extra.splice(0)) {
    if (page && x.context() === page.context()) await x.close().catch(() => undefined);
    else await x.context().close().catch(() => undefined);
  }
}
test.afterEach('시험에서 연 화면 닫기', closeExtra);

test.afterAll('collab 끄기 · 컨텍스트 닫기', async () => {
  try {
    await closeExtra();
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
  // 440: 부모 키(VARCHAR2 10 · 필수)와 다르게 — 길이 20 · 필수 아니오 · 설명 있음
  col('PRJ', '프로젝트', 'DEPT_CD', '담당부서', { length: '20', description: '담당 부서 설명 원문' }),
  // 438: 지점 → 사원 — 사원.DEPT_CD는 이미 부서 → 사원 관계의 FK
  col('BRN', '지점', 'DEPT_CD', '지점부서코드', PK),
  col('BRN', '지점', 'BRN_NM', '지점명', { length: '100' }), // 417: 작업본에서 지울 속성
  // 439 · 441: 사원 → 사원상세(비식별) — 사원상세.EMP_NO는 자식의 식별자
  col('EMPD', '사원상세', 'EMP_NO', '사원번호', PK),
  // D-182: 이름과 물리명이 모두 사전 용어(상세내용 · DTL_CN)와 같아야 표준(s=ok) — 389가 표준 속성의 도메인 묶음을 본다
  col('EMPD', '사원상세', 'DTL_CN', '상세내용', { length: '100' }),
  // 442 · 441(창 안 겹침): 프로젝트멤버(복합 키) → 투입기록(두 키 모두 겹침)
  col('PJM', '프로젝트멤버', 'PRJ_ID', '프로젝트아이디', PK),
  col('PJM', '프로젝트멤버', 'EMP_NO', '사원번호', PK),
  col('PJL', '투입기록', 'LOG_ID', '기록아이디', PK),
  col('PJL', '투입기록', 'PRJ_ID', '프로젝트아이디'),
  col('PJL', '투입기록', 'EMP_NO', '사원번호'),
  // 442: 프로젝트멤버 → 근무기록 — 사원번호는 이미 사원 → 근무기록 관계의 FK(기존 속성 사용 불가 행)
  col('WRK', '근무기록', 'WRK_ID', '근무아이디', PK),
  col('WRK', '근무기록', 'PRJ_ID', '프로젝트아이디'),
  col('WRK', '근무기록', 'EMP_NO', '사원번호', fk('EMP', 'EMP_NO')),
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
  // 409: 창고 → 적재 — 적재의 FK 컬럼을 지워 FK 없는 관계를 만든다
  col('WH', '창고', 'WH_ID', '창고아이디', PK),
  col('LOD', '적재', 'LOD_ID', '적재아이디', PK),
  col('LOD', '적재', 'WH_ID', '창고아이디', fk('WH', 'WH_ID')),
  // 410: 하역장 → 하역 — 하역장 PK를 꺼 게이트 A(부모 PK 없음)
  col('DOC', '하역장', 'DOC_ID', '하역장아이디', PK),
  col('UNL', '하역', 'UNL_ID', '하역아이디', PK),
  col('UNL', '하역', 'DOC_ID', '하역장아이디', fk('DOC', 'DOC_ID')),
  // 447: 상품 → 재고 — 상품 PK를 끄면 재고에 남는 컬럼
  col('PRD', '상품', 'PRD_ID', '상품아이디', PK),
  col('STK', '재고', 'STK_ID', '재고아이디', PK),
  col('STK', '재고', 'PRD_ID', '상품아이디', fk('PRD', 'PRD_ID')),
  col('ODT', '주문상세', 'ODT_ID', '주문상세아이디', PK),
  col('ODT', '주문상세', 'PRD_ID', '상품아이디', fk('PRD', 'PRD_ID')),
  // 416: 실행 시점 대상 없음 — 이 시험이 지우는 자기 엔터티(443이 쓰는 투입이력을 지우지 않게 — 시험끼리 엔터티를 나눔)
  col('DELT', '삭제대상', 'DEL_ID', '삭제아이디', PK),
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
/** 엔터티 행 아래(펼친 뒤)의 그 속성 행 — 같은 이름 속성이 다른 엔터티에도 있을 때 */
const arow = (p: Page, ent: string, attr: string) => trow(p, ent).locator(`xpath=following-sibling::div[contains(@class,"k-attr")][.//span[contains(@class,"tn1") and normalize-space()="${attr}"]]`).first();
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
  // 논리 · 물리 보기도 사용자마다 기억된다 — 물리 보기를 쓴 시험 뒤에도 논리 보기에서 시작
  const L = p.locator('#lp [data-v="L"]');
  await expect(L).toBeVisible({ timeout: 30_000 });
  await expect(node(p, '부서')).toBeVisible({ timeout: 30_000 });
  // 기억된 보기(물리)는 화면이 다 그려진 뒤에 적용될 수 있다 — 노드가 보인 뒤 논리 보기가 눌린 상태가 될 때까지(누르고 다시 확인)
  await expect
    .poll(async () => {
      if ((await L.getAttribute('aria-pressed')) !== 'true') await L.click();
      return L.getAttribute('aria-pressed');
    }, { message: '논리 보기에서 시작', timeout: 15_000 })
    .toBe('true');
  // 왼쪽 칸은 마지막 탭을 기억한다(BH-_shell-113) — 트리를 쓰는 시험은 모델 탭에서
  const lt = p.locator('#lt-m');
  if ((await lt.getAttribute('aria-selected')) !== 'true') await lt.click();
  await expect(p.locator('#tr-obj')).toBeVisible();
  await expandTreeFolders(p);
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
  await runMenu(p, trow(p, '다이어그램'), '새 보기');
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
/** 속성 삭제 확인 — 영향이 있는 속성만 묻는다(model.html agDelAsk 1097). 띠가 뜨면 [삭제], 안 뜨면 바로 지워진 것 */
async function confirmIfAsked(x: Page): Promise<void> {
  const b = x.locator('#rp .ag-pend, #rp #key-pend').getByRole('button', { name: /삭제|지우기/ }).first();
  await b.waitFor({ state: 'visible', timeout: 2_000 }).then(() => b.click()).catch(() => undefined);
}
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
  // 표 머리 순서: 선택 · 상태 · 엔터티 · 속성명 · 물리명 · 타입 · 길이 · 소수점 · 필수 · 보안 — 필수 셀 = 9번째
  const nnCell = (name: string) => grid.getByRole('row', { name: new RegExp(`^${rx(name)} 선택`) }).getByRole('cell').nth(8);
  await expect(nnCell('사원.사원명')).toHaveText('아니오');
  await all.click();
  await expect(all).toHaveText('한 번 더 눌러 숨겨진 1개 포함 적용');
  await expect(nnCell('사원.사원명'), '첫 클릭은 적용하지 않음').toHaveText('아니오');
  // 그사이 값을 바꾸면 확인이 풀린다
  await p.locator('#g-nn').selectOption({ label: '아니오' });
  await expect(all).toHaveText('숨겨진 1개 포함…');
  await p.locator('#g-nn').selectOption({ label: '예' });
  await all.click();
  await expect(all).toHaveText('한 번 더 눌러 숨겨진 1개 포함 적용');
  await all.click();
  // 숨긴 선택(부서명)까지 적용 — 찾기를 비우고 두 행 모두 필수 = 예
  await grid.getByRole('textbox', { name: /찾기/ }).fill('');
  await expect(nnCell('부서.부서명')).toHaveText('예');
  await expect(nnCell('사원.사원명')).toHaveText('예');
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
test('[BH-model-391] 캔버스 선택을 바꾸면 트리도 같은 엔터티를 선택 표시 · 트리에서 고른 속성은 유지', async () => {
  const p = page!;
  await openModel(p);
  await trow(p, '사원').click();
  await expect(trow(p, '사원')).toHaveAttribute('aria-selected', 'true');
  await selectNode(p, '부서');
  await expect(trow(p, '부서')).toHaveAttribute('aria-selected', 'true');
  await expect(trow(p, '사원')).not.toHaveAttribute('aria-selected', 'true');
  // 트리에서 속성(사원.사원명)을 고른 뒤 캔버스에서 같은 엔터티(사원)를 고르면 속성 선택은 그대로
  await expandEnt(p, '사원');
  await trow(p, '사원명').first().click();
  await expect(trow(p, '사원명').first()).toHaveAttribute('aria-selected', 'true');
  await selectNode(p, '사원');
  await expect(trow(p, '사원명').first(), '트리에서 고른 속성 유지').toHaveAttribute('aria-selected', 'true');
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
  // 387: 맞춤 명령 → 그 엔터티가 캔버스 가운데로(노드 중심 ≈ 캔버스 중심)
  await runMenu(p, trow(p, '재고'), '위치 맞춤');
  await expect
    .poll(async () => {
      const c = (await p.locator('#cv').boundingBox())!, n = (await node(p, '재고').boundingBox())!;
      return Math.round(Math.hypot(n.x + n.width / 2 - (c.x + c.width / 2), n.y + n.height / 2 - (c.y + c.height / 2)));
    }, { message: '노드 중심과 캔버스 중심의 거리(px)' })
    .toBeLessThan(Math.round(((await p.locator('#cv').boundingBox())!.width) * 0.05)); // 가운데 = 캔버스 너비의 5% 안
  // 387: 표 보기는 열린 채 — 트리에서 엔터티를 골라도 표 보기를 닫지 않는다
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  await expect(p.getByRole('region', { name: '속성 표 보기' })).toBeVisible();
  await trow(p, '부서').click();
  await expect(p.getByRole('region', { name: '속성 표 보기' }), '표 보기 유지').toBeVisible();
  await p.locator('#g-close').click();
  // 387: 관계 행 → 패널의 관계 탭(목업 트리 ‘관계’ 묶음 — app.js 3336) · 제약 행 → 패널의 제약 탭(물리 보기 ‘제약조건’ 묶음 — app.js 3341)
  const relRow = p.locator('#tr-obj [role="treeitem"]').filter({ hasText: /부서\s*→\s*사원|사원\s*←\s*부서/ });
  await expect(relRow, '트리 관계 행(부서 → 사원)').toBeVisible({ timeout: 5_000 });
  await relRow.first().click();
  await expect(p.locator('#rp').getByRole('tab', { name: /관계/, selected: true })).toBeVisible();
  await p.locator('#lp [data-v="P"]').click();
  // 게이트 A 경고가 있으면 [경고 확인 후 계속](목업 BH-model-336 · 339) — 물리 보기로 바뀐 뒤에 트리 ‘제약조건’ 묶음이 생긴다
  const physOn = p.locator('#lp [data-v="P"][aria-pressed="true"]'), gateGo = p.locator('#gate-go');
  await expect(physOn.or(gateGo).first()).toBeVisible({ timeout: 10_000 });
  if (await gateGo.isVisible()) await gateGo.click();
  await expect(physOn, '물리 보기').toBeVisible({ timeout: 10_000 });
  await expandTreeFolders(p);
  // 목업 app.js 788 · 3075: PK 제약 이름 = %(TableName)_PK — 시험 테이블 부서의 물리명(정의서 table_name `${TAG}_DEPT`)으로 계산해 그 행 하나를 정확히(TPG6F27-06)
  const pkName = `${TAG}_DEPT_PK`;
  const consRow = p.locator('#tr-obj [role="treeitem"]').filter({ has: p.locator('.tn1', { hasText: new RegExp(`^${rx(pkName)}$`) }) });
  await expect(consRow, `트리 제약 행 ${pkName} 하나`).toHaveCount(1, { timeout: 5_000 });
  await consRow.click();
  await expect(p.locator('#rp').getByRole('tab', { name: /제약|키/, selected: true })).toBeVisible();
});

test('[BH-model-388][BH-model-393][BH-model-394] 지금 보기에 없는 엔터티 선택 · 트리에서 캔버스로 끌어 놓기(배치 · 이미 있음 · 전체 보기)', async () => {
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
  // 트리에서 끌어 캔버스에 놓기(배치 가능 표시는 392 시험이 따로 본다)
  const cv = p.locator('#cv');
  const box = (await cv.boundingBox())!;
  const dropX = Math.round(box.x + box.width / 2 + 13), dropY = Math.round(box.y + box.height / 2 + 7);
  await trow(p, '상품').hover();
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await p.mouse.move(dropX, dropY, { steps: 4 });
  // 놓을 지점의 캔버스 좌표(React Flow 뷰포트 변환) → 8px 격자 보정 = 배치 좌표(model.html 3194)
  const want = await p.evaluate(([cx, cy]) => {
    const pane = document.querySelector('#cv .react-flow') as HTMLElement, vp = document.querySelector('#cv .react-flow__viewport') as HTMLElement;
    const r = pane.getBoundingClientRect();
    const m = new DOMMatrixReadOnly(getComputedStyle(vp).transform);
    const fx = (cx - r.left - m.e) / m.a, fy = (cy - r.top - m.f) / m.d;
    return [Math.round(fx / 8) * 8, Math.round(fy / 8) * 8];
  }, [dropX, dropY]);
  await p.mouse.up();
  // 393: 그 보기로 배치 + 토스트 + [실행 취소]
  const t393 = toastWith(p, re(`${jx('상품', '을', '를')} ‘${rx(V)}’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다`));
  await expect(t393).toBeVisible();
  await expect(t393.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(node(p, '상품')).toBeVisible();
  // 놓은 위치(8px 격자 보정) = 실제 배치 좌표
  const tf = await node(p, '상품').evaluate((e) => (e.closest('.react-flow__node') as HTMLElement | null)?.style.transform ?? '');
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(tf);
  expect(m, `노드 위치(${tf})`).not.toBeNull();
  expect([Number(m![1]), Number(m![2])], '배치 좌표 = 놓은 지점의 격자 보정 좌표').toEqual(want);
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

test('[BH-model-392] 트리 엔터티를 끄는 동안 캔버스 배치 가능 표시(#cv.placing) · 시스템 전체 ERD에서는 표시 없음', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기H${TAG}`;
  await ensureView(p, V);
  await tview(p, V).click();
  // 끄는 동안 #cv.placing(model.html 3240 · model.css 231 — 사전 끌기의 dropping과 다름), 캔버스 밖에서 놓아 배치하지 않는다
  {
    const cv0 = p.locator('#cv');
    const b0 = (await cv0.boundingBox())!;
    await trow(p, '재고').hover();
    await p.mouse.down();
    await p.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2, { steps: 8 });
    await p.mouse.move(b0.x + b0.width / 2 + 10, b0.y + b0.height / 2 + 10, { steps: 4 });
    await expect(cv0).toHaveClass(/\bplacing\b/);
    await p.keyboard.press('Escape');
    await p.mouse.move(5, 5, { steps: 4 });
    await p.mouse.up();
  }
  // 시스템 전체 ERD(dataset.sys = 1)에서는 표시하지 않는다
  await p.goto('/model?sys=1');
  const cv = p.locator('#cv');
  await expect(cv).toBeVisible({ timeout: 30_000 });
  const row = p.locator('#tr-obj [role="treeitem"].k-entity').first();
  await expect(row, '시스템 전체 ERD 화면의 트리 엔터티 행').toBeVisible();
  const box = (await cv.boundingBox())!;
  await row.hover();
  await p.mouse.down();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await p.mouse.move(box.x + box.width / 2 + 10, box.y + box.height / 2 + 10, { steps: 4 });
  await expect(cv).not.toHaveClass(/\bplacing\b/);
  await p.mouse.up();
});

test('[BH-model-389] 트리 보기 행 선택 → 그 보기 열기 / 용어 · 도메인 행 → 왼쪽 열 사전 탭 검색', async () => {
  const p = page!;
  await openModel(p);
  // 도메인 행 준비(D-180): 가져온 속성은 이름 기준 표준(s=ok)이고 도메인이 비어 있다(목업 import.html 253 attrOf — dom 없음).
  //   트리 ‘도메인’ 묶음은 표준 속성의 도메인에서 나온다 — 표준 속성 사원상세.상세내용(공통 용어 상세내용 → 도메인 내용V4000)에
  //   표 보기 일괄 편집으로 그 용어의 도메인을 입힌다(440 준비와 같은 방법). 목업 app.js 3151은 사전 용어 도메인을 먼저 쓴다 — 제품 차이는 보고로
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const grid = p.getByRole('region', { name: '속성 표 보기' });
  await grid.getByRole('checkbox', { name: '사원상세.상세내용 선택' }).check();
  await p.locator('#g-dom').selectOption({ label: '내용V4000' });
  await p.locator('#g-apply').click();
  await p.locator('#g-close').click();
  // 새로 생긴 ‘도메인’ 묶음은 닫힌 채로 나온다(목업 folder open 기본 false) — openModel처럼 닫힌 묶음을 편다
  await expect(p.locator('#tr-obj').getByRole('treeitem', { name: /^도메인 [1-9]/ })).toBeVisible({ timeout: 15_000 });
  await expandTreeFolders(p);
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
  // 왼쪽 열 사전 탭 검색 칸(목업 model.html 63 — #dict-q, type 없음 = textbox ‘사전 용어 검색’)
  const dictQ = p.locator('#tp-dict').getByRole('textbox', { name: '사전 용어 검색' });
  await expect(p.locator('#lt-d')).toHaveAttribute('aria-selected', 'true');
  await expect(dictQ).toHaveValue(name);
  // 도메인 행(목업 트리 ‘도메인’ 묶음 — app.js 3343) → 사전 탭을 그 도메인 이름으로 검색
  await p.locator('#lt-m').click();
  const dom = p.locator('#tr-obj [role="treeitem"].k-dom, #tr-obj [role="treeitem"][data-k^="d:"]');
  await expect(dom.first(), '트리 도메인 행').toBeVisible({ timeout: 5_000 });
  const dn = ((await dom.first().locator('.tn1').textContent()) ?? '').trim();
  await dom.first().click();
  await expect(p.locator('#lt-d')).toHaveAttribute('aria-selected', 'true');
  await expect(dictQ).toHaveValue(dn);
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
  const tn = ((await term.first().locator('.tn1').textContent()) ?? '').trim();
  // 그 용어를 속성 이름으로 쓰는 엔터티(캔버스 노드의 속성 줄에서) = 강조 대상
  const users = await p.locator('#cv [id^="n-"][role="group"]').evaluateAll(
    (ns, t) => ns.filter((n) => [...n.querySelectorAll('[data-a]')].some((a) => (a.textContent ?? '').trim().startsWith(t as string))).map((n) => n.id),
    tn,
  );
  expect(users.length, `‘${tn}’을(를) 쓰는 엔터티`).toBeGreaterThan(0);
  await runMenu(p, term.first(), '사용 엔터티 강조');
  await expect(toastWith(p, re(`${jx(tn, '을', '를')} 쓰는 엔터티 ${users.length}개를 강조했습니다`))).toBeVisible();
  for (const id of users) await expect(p.locator(`#cv [id="${id}"]`)).toHaveClass(/\bthl\b/);
  await expect(p.locator('#cv [id^="n-"][role="group"].thl')).toHaveCount(users.length);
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
  // 트리 ‘속성 삭제’ — 속성 표의 삭제 확인(영향 미리보기)과 같은 내용이 그 속성으로
  // 확인은 영향이 있는 속성만 묻는다(model.html agDelAsk 1095 ~ 1098 — 자식이 받는 PK · FK) → 부서.부서코드(자식 사원이 받는 PK)
  // 기준: 속성 표(패널)에서 같은 속성을 Delete → 확인 띠 문구
  await selectNode(p, '부서');
  const prow = p.locator('#rp').getByRole('row', { name: /^부서코드/ });
  await prow.click();
  await prow.press('Delete');
  const gridConfirm = p.locator('#rp .ag-pend[role="alert"], #rp #key-pend');
  await expect(gridConfirm.first(), '속성 표 삭제 확인').toBeVisible();
  const gridText = ((await gridConfirm.first().innerText()) ?? '').replace(/\s+/g, ' ');
  await gridConfirm.first().press('Escape');
  await expect(gridConfirm).toHaveCount(0);
  await expandEnt(p, '부서');
  await runMenu(p, arow(p, '부서', '부서코드'), '속성 삭제');
  const ac = confirmOf('부서코드');
  await expect(ac.first(), '트리 ‘속성 삭제’ 확인').toBeVisible();
  expect(((await ac.first().innerText()) ?? '').replace(/\s+/g, ' ')).toBe(gridText);
  await p.keyboard.press('Escape');
  await expect(node(p, '부서').locator('[data-a]', { hasText: '부서코드' })).toHaveCount(1);
});

test('[BH-model-404] 트리 속성 ‘위로’ · ‘아래로’ · ‘식별자(PK)로 지정’ — 속성 표의 같은 동작(순서 · PK 전후 · 실행 취소)', async () => {
  const p = page!;
  await openModel(p);
  // 투입기록: 기록아이디(PK) · 프로젝트아이디 · 사원번호
  const order = async () => (await p.locator('#rp table tbody tr[aria-label]').evaluateAll((rs) => rs.map((r) => (r.getAttribute('aria-label') ?? '').split(',')[0]!.trim())));
  const pkBox = (n: string) => p.locator('#rp').getByRole('checkbox', { name: `${n} 식별자(PK)` });
  await selectNode(p, '투입기록');
  expect(await order()).toEqual(['기록아이디', '프로젝트아이디', '사원번호']);
  await expandEnt(p, '투입기록');
  // 목업 app.js 3329 ~ 3331: 속성 메뉴에 위로 · 아래로 · 식별자(PK)로 지정
  await openMenu(p, arow(p, '투입기록', '프로젝트아이디'));
  await expect(menuItem(p, '위로')).toBeVisible({ timeout: 3_000 });
  await expect(menuItem(p, '식별자(PK)로 지정')).toBeVisible();
  await menuItem(p, '아래로').click();
  await expect.poll(order, { message: '아래로 뒤 순서' }).toEqual(['기록아이디', '사원번호', '프로젝트아이디']);
  await p.locator('#cv').focus();
  await p.keyboard.press('Control+z');
  // 목업 model.html 554: 실행 취소는 선택을 푼다(sel = null) → 다시 골라 속성 표를 본다
  await expect(node(p, '투입기록'), '실행 취소 뒤 선택 풀림').not.toHaveClass(/\bsel\b/);
  await selectNode(p, '투입기록');
  await expect.poll(order, { message: '실행 취소 뒤 순서' }).toEqual(['기록아이디', '프로젝트아이디', '사원번호']);
  // 식별자(PK)로 지정 → PK 켜짐(필수 포함) · 실행 취소 → 원래대로
  await expect(pkBox('사원번호')).not.toBeChecked();
  await runMenu(p, arow(p, '투입기록', '사원번호'), '식별자(PK)로 지정');
  await expect(pkBox('사원번호')).toBeChecked();
  await p.locator('#cv').focus();
  await p.keyboard.press('Control+z');
  await expect(node(p, '투입기록'), '실행 취소 뒤 선택 풀림').not.toHaveClass(/\bsel\b/);
  await selectNode(p, '투입기록');
  await expect(pkBox('사원번호')).not.toBeChecked();
});

test('[BH-model-405] 트리 ‘보기에 배치…’ — 다른 보기 없음 토스트 · 배치 창 · 적용 토스트 + [실행 취소]', async () => {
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
  // 보기를 만들고 배치 창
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
  await tview(p, V).click();
  await expect(node(p, '거래처')).toBeVisible();
});

test('[BH-model-406][F-785] 트리 ‘보기에서 빼기’ — 전체 보기 · 이 보기에 없음은 흐리게 + 이유, 빼면 토스트 · 전체 보기에 엔터티 · 관계 그대로', async () => {
  const p = page!;
  await openModel(p);
  const gone = async (why: string) => {
    // 목업 app.js 3318 ~ 3320 · 3389 ~ 3397: 못 쓰는 항목 = aria-disabled + 툴팁(이유) + 이름에 ‘사용할 수 없음: 이유’, 눌러도 실행하지 않음
    await openMenu(p, trow(p, '거래처'));
    const it = menuItem(p, '보기에서 빼기');
    await expect(it).toHaveAttribute('aria-disabled', 'true');
    await expect(it).toHaveAttribute('title', why);
    await expect(it).toHaveAccessibleName(new RegExp(`사용할 수 없음: ${rx(why)}`));
    // aria-disabled 항목은 Playwright click이 ‘사용 불가’로 기다리기만 한다 → 클릭 사건을 직접 보내 반응 없음을 단언
    const before = await node(p, '거래처').count(), shown = await toastWith(p, '보기에서 뺐습니다').count();
    await it.dispatchEvent('click');
    await p.waitForTimeout(300); // 실행했다면 토스트 · 노드 변화가 이 안에 그려진다
    expect(await toastWith(p, '보기에서 뺐습니다').count(), '흐린 항목은 실행하지 않음(새 토스트 없음)').toBeLessThanOrEqual(shown);
    await expect(node(p, '거래처')).toHaveCount(before);
    // [F-785 ①] 목업 app.js 3396: 흐린 항목을 누르면 메뉴는 열린 채 · 그 항목에 초점(이유는 이름 · 툴팁에 있음)
    await expect(p.locator('#tr-ctx'), '흐린 항목 클릭 뒤에도 메뉴 유지').toBeVisible();
    await expect(it, '흐린 항목에 초점').toBeFocused();
    await closeMenu(p);
  };
  const ida = await node(p, '거래처').getAttribute('id'), idb = await node(p, '주문').getAttribute('id');
  const edge = p.locator(`#cv [aria-label="Edge from ${ida!.replace(/^n-/, '')} to ${idb!.replace(/^n-/, '')}"]`);
  await expect(edge, '거래처 → 주문 관계선(전체 보기)').toHaveCount(1);
  // 전체 보기에서는 뺄 수 없음
  await gone('전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요');
  await expect(node(p, '거래처')).toBeVisible();
  // 보기에 배치한 뒤 빼기 → 토스트, 그 보기에서만 빠짐
  const V = `보기I${TAG}`;
  await ensureView(p, V);
  await runMenu(p, trow(p, '거래처'), '보기에 배치…');
  const dlg = p.getByRole('dialog', { name: '‘거래처’ 배치할 보기' });
  await dlg.getByRole('checkbox', { name: new RegExp(rx(V)) }).check();
  await dlg.getByRole('button', { name: '적용' }).click();
  await tview(p, V).click();
  await expect(node(p, '거래처')).toBeVisible();
  await runMenu(p, trow(p, '거래처'), '보기에서 빼기');
  await expect(toastWith(p, re(`${jx('거래처', '을', '를')} ‘${rx(V)}’ 보기에서 뺐습니다 · 엔터티와 관계는 그대로입니다`))).toBeVisible();
  await expect(node(p, '거래처')).toHaveCount(0);
  // 이 보기에 없음 → 흐리게 + 이유
  await gone('이 보기에 없습니다');
  // 전체 보기에는 엔터티와 관계가 그대로
  await tview(p, '전체').click();
  await expect(node(p, '거래처')).toBeVisible();
  await expect(edge).toHaveCount(1);
});

/** 트리 관계 행(목업 트리 ‘관계’ 묶음 — app.js 3336 ~ 3338) */
const relRowOf = (p: Page, a: string, b: string) => p.locator('#tr-obj [role="treeitem"]').filter({ hasText: new RegExp(`${rx(a)}\\s*(→|—|-)\\s*${rx(b)}`) });

test('[BH-model-408] 트리 관계 ‘관계선만 숨기기’ · ‘관계선 다시 보이기’ — 지금 보기에서 그 선만 + 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  const V = `보기D${TAG}`;
  await ensureView(p, V);
  // 부서 · 사원을 그 보기에 배치 → 관계선이 보인다
  for (const n of ['부서', '사원']) {
    await runMenu(p, trow(p, n), '보기에 배치…');
    const dlg = p.getByRole('dialog', { name: `‘${n}’ 배치할 보기` });
    await dlg.getByRole('checkbox', { name: new RegExp(rx(V)) }).check();
    await dlg.getByRole('button', { name: '적용' }).click();
  }
  await tview(p, V).click();
  const ida = (await node(p, '부서').getAttribute('id'))!.replace(/^n-/, ''), idb = (await node(p, '사원').getAttribute('id'))!.replace(/^n-/, '');
  const edge = p.locator(`#cv [aria-label="Edge from ${ida} to ${idb}"]`);
  await expect(edge, '부서 → 사원 관계선 표시').toHaveCount(1);
  // 숨기기 → 선이 사라지고 토스트 + [실행 취소], 관계 · FK는 그대로
  await runMenu(p, relRowOf(p, '부서', '사원'), '관계선만 숨기기');
  const t = toastWith(p, `부서 → 사원 관계선을 ‘${V}’ 보기에서 숨겼습니다 · 관계와 FK는 그대로입니다`);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(edge).toHaveCount(0);
  await expect(node(p, '사원').locator('[data-a]', { hasText: '부서코드' })).toContainText('FK');
  // 다시 보이기 → 선 복원
  await runMenu(p, relRowOf(p, '부서', '사원'), '관계선 다시 보이기');
  await expect(toastWith(p, `부서 → 사원 관계선을 ‘${V}’ 보기에서 다시 보입니다`)).toBeVisible();
  await expect(edge).toHaveCount(1);
  await expect(node(p, '사원').locator('[data-a]', { hasText: '부서코드' })).toContainText('FK');
});

// 토스트의 컬럼 · 부모는 물리명(목업 model.html 3263 now.cols · p.p — app.js fkOf cols = 컬럼 물리명)
test('[BH-model-409] 트리 관계 ‘FK 만들기’ — 같은 이름 속성 없으면 묻지 않고 FK 컬럼 추가 + 토스트 + [실행 취소]', async () => {
  const p = page!;
  await openModel(p);
  // 준비: 적재의 FK 컬럼(창고아이디)을 속성 표에서 지운다 → 창고 → 적재는 FK 없는 관계
  await selectNode(p, '적재');
  const prow = p.locator('#rp').getByRole('row', { name: /^창고아이디/ });
  await prow.click();
  await prow.press('Delete');
  await confirmIfAsked(p);
  await expect(node(p, '적재').locator('[data-a]', { hasText: '창고아이디' })).toHaveCount(0);
  // FK가 있는 관계(부서 → 사원)에는 ‘FK 만들기’가 없다(목업 app.js 3338 — FK 없음일 때만)
  await openMenu(p, relRowOf(p, '부서', '사원'));
  await expect(p.locator('#tr-ctx').getByRole('menuitem', { name: /^FK 만들기/ })).toHaveCount(0);
  await closeMenu(p);
  // 같은 이름 속성 없음 → 묻지 않고 FK 컬럼 추가 + 토스트 + [실행 취소](model.html 3228 ~ 3237)
  await runMenu(p, relRowOf(p, '창고', '적재'), 'FK 만들기');
  const t = toastWith(p, /^FK \S+를 만들었습니다 · WH_ID → \S*WH/);
  await expect(t).toBeVisible();
  await expect(t.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(node(p, '적재').locator('[data-a]', { hasText: '창고아이디' })).toContainText('FK');
  // 실행 취소 → 다시 FK 없음, 자식에 같은 이름 속성(창고아이디)을 만든 뒤 → 중복 속성 해소 창(취소 문구 ‘FK 만들기 취소’)
  await t.getByRole('button', { name: '실행 취소' }).click();
  await expect(node(p, '적재').locator('[data-a]', { hasText: '창고아이디' })).toHaveCount(0);
  await selectNode(p, '적재');
  await p.keyboard.press('Enter');
  const ain = node(p, '적재').locator('input.attr-in');
  await ain.fill('창고아이디');
  await ain.press('Enter');
  await p.keyboard.press('Escape');
  await expect(node(p, '적재').locator('[data-a]', { hasText: '창고아이디' })).toHaveCount(1);
  // 속성 이름을 입력하면 왼쪽 열이 사전 탭으로 바뀐다(목업 model.html 690 openDictTab) — 트리 명령 전에 모델 탭으로
  await p.locator('#lt-m').click();
  await runMenu(p, relRowOf(p, '창고', '적재'), 'FK 만들기');
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('button', { name: /^FK 만들기 취소/ })).toBeVisible();
  await dlg.getByRole('button', { name: /^FK 만들기 취소/ }).click();
  await expect(dlg).toHaveCount(0);
});

test('[BH-model-410] 트리 ‘FK 만들기’ — 만들 수 없는 경우의 토스트(이미 FK · M:N · 게이트 A)', async () => {
  const p = page!;
  await openModel(p);
  // 준비: 하역장 PK를 끈다(FK만 끊김 — 하역장에 PK 없음 · 하역장 → 하역은 FK 없는 관계)
  await selectNode(p, '하역장');
  await p.locator('#rp').getByRole('checkbox', { name: '하역장아이디 식별자(PK)' }).click();
  await p.locator('#key-pend').getByRole('button', { name: '확인' }).click();
  await expect(p.locator('#rp').getByRole('checkbox', { name: '하역장아이디 식별자(PK)' })).not.toBeChecked();
  const before = await node(p, '하역').locator('[data-a]').count();
  // 물리 보기로(게이트 A 점검 패널이 뜨면 [경고 확인 후 계속])
  await p.locator('#lp [data-v="P"]').click();
  const go = p.locator('#gate-go');
  if (await go.isVisible().catch(() => false)) await go.click();
  await expect(p.locator('#lp [data-v="P"]')).toHaveAttribute('aria-pressed', 'true');
  await expandTreeFolders(p);
  // 물리 보기 트리 ‘제약’ 행(prel — 하역장 → 하역) 메뉴 ‘FK 만들기 (게이트 A)’ — 목업 app.js 3340 · model.html 3228 ~ 3233
  const prel = p.locator('#tr-obj [role="treeitem"]').filter({ hasText: new RegExp(`${TAG}_UNL|하역`) }).filter({ hasText: /FK|→/ });
  await runMenu(p, prel.first(), 'FK 만들기 (게이트 A)');
  await expect(toastWith(p, '게이트 A: 하역장에 PK가 없습니다 — 부모의 식별자를 먼저 정하세요')).toBeVisible();
  await expect(node(p, '하역').locator('[data-a]'), 'FK를 만들지 않음').toHaveCount(before);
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
  // 412 새 보기: 빈 이름 · 겹치는 이름 → 별도 토스트(model.html 3151 vName — 창은 열린 채) · Esc 닫기 · Enter 확정
  await runMenu(p, trow(p, '다이어그램'), '새 보기');
  let dlg = p.getByRole('dialog');
  const inp = dlg.getByLabel('보기 이름');
  await inp.fill('');
  await inp.press('Enter');
  await expect(toastWith(p, '보기 이름을 입력하세요')).toBeVisible();
  await expect(dlg).toBeVisible();
  await inp.fill('전체');
  await inp.press('Enter');
  await expect(toastWith(p, '‘전체’ 보기가 이미 있습니다')).toBeVisible();
  await expect(dlg).toBeVisible();
  await inp.press('Escape');
  await expect(p.getByRole('dialog')).toHaveCount(0);
  await runMenu(p, trow(p, '다이어그램'), '새 보기');
  dlg = p.getByRole('dialog');
  await dlg.getByLabel('보기 이름').fill(V);
  await dlg.getByLabel('보기 이름').press('Enter');
  const tNew = toastWith(p, `‘${V}’ 보기를 만들었습니다`);
  await expect(tNew).toBeVisible();
  await expect(tNew.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(tview(p, V)).toBeVisible();
  // 복제할 보기 준비: 부서 · 사원 배치 + 부서 위치 옮기기(Shift+→ 16px)
  // (숨긴 관계선 복사는 트리 관계 행이 없어 화면으로 준비할 수 없다 — 408 실패에 포함)
  for (const n of ['부서', '사원']) {
    await runMenu(p, trow(p, n), '보기에 배치…');
    const pd = p.getByRole('dialog', { name: `‘${n}’ 배치할 보기` });
    await pd.getByRole('checkbox', { name: new RegExp(`^${rx(V)}`) }).check();
    await pd.getByRole('button', { name: '적용' }).click();
  }
  await tview(p, V).click();
  await selectNode(p, '부서');
  await p.keyboard.press('Shift+ArrowRight');
  const posOf = async () =>
    Object.fromEntries(
      await Promise.all(['부서', '사원'].map(async (n) => [n, await node(p, n).evaluate((e) => (e.closest('.react-flow__node') as HTMLElement | null)?.style.transform ?? '')] as const)),
    );
  const before = await posOf();
  // 412 복제: 창 이름 ‘‘V’ 복제’ · 기본 이름 ‘V 복사’ · 배치 · 위치 복사
  await runMenu(p, tview(p, V), '복제');
  dlg = p.getByRole('dialog', { name: `‘${V}’ 복제` });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByLabel('보기 이름')).toHaveValue(`${V} 복사`);
  await dlg.getByLabel('보기 이름').press('Enter');
  await expect(tview(p, `${V} 복사`)).toBeVisible();
  await tview(p, `${V} 복사`).click();
  await expect(p.locator('#cv [id^="n-"][role="group"]')).toHaveCount(2);
  expect(await posOf(), '복제본의 배치 · 위치').toEqual(before);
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
  // 전체 맞춤 — 그 보기의 엔터티가 모두 캔버스 안에 보인다
  const inside = async (n: string) => {
    const c = (await p.locator('#cv').boundingBox())!, b = (await node(p, n).boundingBox())!;
    return b.x >= c.x && b.y >= c.y && b.x + b.width <= c.x + c.width && b.y + b.height <= c.y + c.height;
  };
  for (const n of ['부서', '사원']) await expect.poll(() => inside(n), { message: `${n}이(가) 캔버스 안에(전체 맞춤)` }).toBe(true);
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
  await expect(dlg).toContainText(new RegExp(`‘${rx(R)}’ 보기를 지울까요\\?\\s*엔터티와 관계는 그대로 남고, 이 보기의 배치\\(엔터티 \\d+개 · 위치 · 숨긴 관계선\\)만 지운 항목으로 갑니다 — 이 버전을 확정하기 전까지 되살릴 수 있습니다\\.`)); // 목업 model.html 3181
  await dlg.getByRole('button', { name: '보기 삭제' }).click();
  const tDel = toastWith(p, `‘${R}’ 보기를 지웠습니다 · 엔터티는 그대로입니다 — 지운 항목에서 되살릴 수 있습니다`); // 목업 model.html 3182
  await expect(tDel).toBeVisible();
  await expect(tDel.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(tDel.getByRole('button', { name: '지운 항목 보기' })).toBeVisible();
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
  // 같은 사용자 다른 탭에서 ‘삭제대상’을 지우는 사이 이 탭의 트리 메뉴는 열려 있다
  await openMenu(p, trow(p, '삭제대상'));
  await expect(menuItem(p, '이름 바꾸기')).toBeVisible();
  const q = await p.context().newPage();
  extra.push(q);
  await openModel(q);
  await selectNode(q, '삭제대상');
  await q.keyboard.press('Delete');
  const ok = q.locator('[role="dialog"], [role="alertdialog"], .ag-pend').filter({ hasText: '삭제대상' }).getByRole('button', { name: /삭제/ });
  if (await ok.count()) await ok.first().click();
  await expect(node(q, '삭제대상')).toHaveCount(0);
  await expect(node(p, '삭제대상')).toHaveCount(0, { timeout: 15_000 });
  // 대상 행이 사라지면 열어 둔 메뉴도 닫힌다(T-P3-706 리뷰 1 [03]) — 실행할 길이 없다. 토스트 문구는 단위 시험(model-grid-units · 이어받은 명령)이 본다
  await expect(p.locator('#tr-ctx'), '열어 둔 트리 메뉴').toHaveCount(0);
  await expect(trow(p, '삭제대상')).toHaveCount(0);
  await expect(p.locator('#cv input.ren-in')).toHaveCount(0);
});

test('[BH-model-416] 속성 · 관계 순서가 바뀐 뒤에도 대상을 위치가 아니라 이름으로 다시 찾는다(model.html 3328 ~ 3330)', async () => {
  const p = page!;
  await openModel(p);
  // 사원: 사원번호(PK) · 사원명 · 부서코드 — 트리 메뉴를 ‘부서코드’에 열어 둔 사이 다른 탭에서 부서코드를 위로 옮긴다
  await expandEnt(p, '사원');
  await openMenu(p, arow(p, '사원', '부서코드'));
  await expect(menuItem(p, '이름 바꾸기')).toBeVisible();
  const q = await p.context().newPage();
  extra.push(q);
  await openModel(q);
  await selectNode(q, '사원');
  await q.locator('#rp').getByRole('row', { name: /^부서코드/ }).click();
  await q.locator('#rp').getByRole('button', { name: '위로' }).click();
  await expect
    .poll(async () => (await node(p, '사원').locator('[data-a]').allTextContents()).map((t) => t.trim()).findIndex((t) => t.startsWith('부서코드')), { message: '이 탭에도 순서 반영', timeout: 15_000 })
    .toBe(1);
  await expect(menuItem(p, '이름 바꾸기'), '열어 둔 트리 메뉴').toBeVisible();
  await menuItem(p, '이름 바꾸기').click();
  // 같은 위치의 다른 속성(사원명)이 아니라 이름이 같은 ‘부서코드’가 대상
  const ain = node(p, '사원').locator('input');
  await expect(ain).toBeVisible();
  await expect(ain).toHaveValue('부서코드');
  await ain.press('Escape');
  // 관계: 트리 관계 행 메뉴를 연 사이 관계가 바뀌어도 두 끝(이름)으로 다시 찾는다 — 트리 관계 행(app.js 3336)이 있어야 한다
  await openMenu(p, relRowOf(p, '부서', '사원'));
  await expect(menuItem(p, '관계선만 숨기기')).toBeVisible();
  await closeMenu(p);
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

// BH-model-418(처리하지 않는 명령 토스트)은 시험하지 않는다 — 목업에서도 사용자 메뉴로는 닿지 않는 대비 경로다
// (app.js 3364의 NAV가 dictopen · cand 등을 화면 이동으로 처리하고, 나머지 객체 명령은 model.html runTreeCmd가 모두 처리한다). 보고서 ‘배정 재검토’.

/** 같은 탭에서 앱 안 이동(새로 읽지 않음)으로 같은 영역의 표준 맞추기 화면 — 왼쪽 트리 객체 행은 남는다 */
async function toStandardize(x: Page): Promise<void> {
  await x.evaluate((a) => {
    history.pushState({}, '', `/standardize?area=${a}`);
    dispatchEvent(new PopStateEvent('popstate'));
  }, areaId);
  await expect(x).toHaveURL(/\/standardize/);
  await expect(x.locator('#tr-obj')).toBeVisible({ timeout: 30_000 });
}
async function freshModel(browser: Browser, id = 'tmod'): Promise<Page> {
  const x = await other(browser, id);
  await openModel(x);
  return x;
}

test('[BH-model-417] 이어받기 거부 — 15초가 지났거나 · 다른 사용자 · 다른 영역이면 실행하지 않는다(model.html 3368)', async ({ browser }) => {
  // 15초 만료: 시계를 멈춘 채 명령을 고르고(도착 뒤 0.26초 타이머가 남음) 16초를 보낸 뒤 → 실행하지 않음
  const a = await freshModel(browser);
  await a.clock.install();
  await toStandardize(a);
  await runMenu(a, trow(a, '지점'), '속성 추가');
  await expect(a).toHaveURL(/\/model\?/);
  await a.clock.fastForward(16_000);
  await a.clock.resume();
  await expect(node(a, '지점')).toBeVisible({ timeout: 30_000 });
  await a.waitForTimeout(1_500);
  await expect(node(a, '지점').locator('input.attr-in'), '15초가 지난 명령은 실행하지 않음').toHaveCount(0);
  // 다른 사용자: 고른 뒤(시계 멈춤) 같은 탭에서 tmodin으로 바꿔 도착 → 실행하지 않음
  const b = await freshModel(browser);
  await b.clock.install();
  await toStandardize(b);
  await runMenu(b, trow(b, '지점'), '속성 추가');
  await expect(b).toHaveURL(/\/model\?/);
  const W = { headers: { 'idempotency-key': randomUUID() } };
  await b.request.post('/api/v1/auth/logout', W);
  const li = await b.request.post('/api/v1/auth/login', { headers: { 'idempotency-key': randomUUID() }, data: { id: 'tmodin', password: testPassword() } });
  expect(li.status(), 'tmodin 로그인').toBe(200);
  await b.goto(`/model?area=${areaId}&view=all`);
  await b.clock.fastForward(1_000);
  await b.clock.resume();
  await expect(node(b, '지점')).toBeVisible({ timeout: 30_000 });
  await b.waitForTimeout(1_500);
  await expect(node(b, '지점').locator('input.attr-in'), '다른 사용자 명령은 실행하지 않음').toHaveCount(0);
  // 다른 영역: 고른 뒤(시계 멈춤) 다른 영역 모델 화면에 도착 → 실행하지 않고 버림, 원래 영역으로 와도 다시 실행하지 않음
  const r = await adm!.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: `이어받기 ${TAG}` } });
  expect(r.status(), `영역 만들기 — ${await r.text()}`).toBe(201);
  const otherArea = ((await r.json()) as { id: string }).id;
  const c = await freshModel(browser);
  await c.clock.install();
  await toStandardize(c);
  await runMenu(c, trow(c, '지점'), '속성 추가');
  await expect(c).toHaveURL(/\/model\?/);
  await c.goto(`/model?area=${otherArea}&view=all`);
  await c.clock.fastForward(1_000);
  await c.clock.resume();
  await expect(c.locator('#cv')).toBeVisible({ timeout: 30_000 });
  await expect(c.locator('#cv input.attr-in')).toHaveCount(0);
  await openModel(c);
  await c.waitForTimeout(1_500);
  await expect(node(c, '지점').locator('input.attr-in'), '다른 영역에 도착한 명령은 버림').toHaveCount(0);
});

test('[BH-model-417] 이어받은 명령의 대상이 작업본에 없으면 실행하지 않고 ‘작업본에서 ‘<속성>’ 속성을 찾지 못해 실행하지 않았습니다’', async ({ browser }) => {
  const a = await freshModel(browser);
  await expandEnt(a, '지점');
  await expect(arow(a, '지점', '지점명')).toBeVisible();
  await toStandardize(a);
  // 그사이 다른 탭에서 지점.지점명을 지운다(이 탭의 트리는 표준 맞추기 화면에 남아 예전 행을 보여 줌)
  const q = await freshModel(browser);
  await selectNode(q, '지점');
  const prow = q.locator('#rp').getByRole('row', { name: /^지점명/ });
  await prow.click();
  await prow.press('Delete');
  await confirmIfAsked(q);
  await expect(node(q, '지점').locator('[data-a]', { hasText: '지점명' })).toHaveCount(0);
  await runMenu(a, arow(a, '지점', '지점명'), '이름 바꾸기');
  await expect(a).toHaveURL(/\/model\?/);
  await expect(toastWith(a, re(`작업본에서 ‘지점명’ 속성을 찾지 못해 실행하지 않았습니다`))).toBeVisible({ timeout: 20_000 });
  await expect(node(a, '지점').locator('input')).toHaveCount(0);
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
  // 440 준비: 부모 키 부서.부서코드에 도메인(코드C10)을 표 보기 일괄 편집으로 — 자식 담당부서는 도메인 없음 · 길이 20 · 필수 아니오 · 설명 있음
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const grid = p.getByRole('region', { name: '속성 표 보기' });
  await grid.getByRole('checkbox', { name: '부서.부서코드 선택' }).check();
  await p.locator('#g-dom').selectOption({ label: '코드C10' });
  await p.locator('#g-apply').click();
  await p.locator('#g-close').click();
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
  // 440: 타입 · 길이 · 도메인은 부모 키에 맞춰 바뀌고(VARCHAR2 · 10 · 코드C10), 이름 · 정의(설명)는 그대로
  const r = p.locator('#rp').getByRole('row', { name: /^담당부서/ });
  await expect(r.getByRole('cell').nth(3), '도메인').toContainText('코드C10');
  await r.click();
  await expect(p.locator('#ag-desc')).toHaveValue('담당 부서 설명 원문');
  // 타입 · 길이는 표 보기 행에서(타입 = 6번째 · 길이 = 7번째 셀)
  await runMenu(p, p.locator('#tr-obj .k-folder').nth(1), '표 보기 · 일괄 편집');
  const g2 = p.getByRole('region', { name: '속성 표 보기' });
  const gr = g2.getByRole('row', { name: /^프로젝트\.담당부서 선택/ });
  const pr = g2.getByRole('row', { name: /^부서\.부서코드 선택/ });
  const pType = ((await pr.getByRole('cell').nth(5).textContent()) ?? '').trim(), pLen = ((await pr.getByRole('cell').nth(6).textContent()) ?? '').trim();
  expect(pLen, '부모 키 길이').toBe('10');
  await expect(gr.getByRole('cell').nth(5), '타입 = 부모 키 타입').toHaveText(pType);
  await expect(gr.getByRole('cell').nth(6), '길이 = 부모 키 길이(20 → 10)').toHaveText(pLen);
  await p.locator('#g-close').click();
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

test('[BH-model-441][BH-model-442] 여러 건 — [모두 새 이름] · [모두 기존 속성 사용](쓸 수 없는 행은 새 이름 그대로) · 창 안 새 이름끼리 겹침', async () => {
  const p = page!;
  await openModel(p);
  // 프로젝트멤버(프로젝트아이디 · 사원번호) → 근무기록: 프로젝트아이디 = 쓸 수 있음, 사원번호 = 사원 → 근무기록 관계의 FK라 쓸 수 없음(흐림)
  await drawRel(p, '프로젝트멤버', '근무기록');
  const dlg = dupDlg(p);
  await expect(dlg).toBeVisible();
  const rowOf = (k: string) => dlg.getByRole('group', { name: `근무기록 · 부모 키 ${k}` });
  const useP = rowOf('프로젝트아이디').getByRole('radio', { name: /^기존 속성을 FK로 사용/ });
  const newP = rowOf('프로젝트아이디').getByRole('radio', { name: /^새 이름으로 만들기/ });
  const useE = rowOf('사원번호').getByRole('radio', { name: /^기존 속성을 FK로 사용/ });
  const newE = rowOf('사원번호').getByRole('radio', { name: /^새 이름으로 만들기/ });
  await expect(useE).toBeDisabled();
  await expect(useP).toBeEnabled();
  await dlg.getByRole('button', { name: '모두 새 이름' }).click();
  await expect(newP).toBeChecked();
  await expect(newE).toBeChecked();
  // 441: 이 창의 다른 새 이름과 겹침
  const names = dlg.getByRole('textbox', { name: '근무기록에 만들 새 컬럼 이름' });
  await names.nth(0).fill(`겹침이름${TAG}`);
  await names.nth(1).fill(`겹침이름${TAG}`);
  await expect(dlg).toContainText('이 창의 다른 새 이름과 겹칩니다');
  await expect(dlg.getByRole('button', { name: '확정 (Enter)' })).toBeDisabled();
  // 442: [모두 기존 속성 사용] → 쓸 수 있는 행만 기존 속성, 흐린 행(사원번호)은 새 이름 그대로
  await dlg.getByRole('button', { name: '모두 기존 속성 사용' }).click();
  await expect(useP).toBeChecked();
  await expect(newE).toBeChecked();
  await expect(useE).not.toBeChecked();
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
  await expect(node(p, '수강').locator('[data-a]', { hasText: '반코드' })).not.toContainText('FK');
  // 같은 조건에서 확정 → 식별 전환(학생 식별자에 반코드)과 손자(수강) FK가 한 번에
  await p.locator('[data-rk="id"]').click();
  await p.locator('#rel-kind-pend').getByRole('button', { name: /적용/ }).click();
  await expect(dupDlg(p)).toBeVisible();
  await dupDlg(p).getByRole('button', { name: '확정 (Enter)' }).click();
  await expect(dupDlg(p)).toHaveCount(0);
  await expect(p.locator('[data-rk="id"]')).toHaveAttribute('aria-pressed', 'true');
  await selectNode(p, '학생');
  await expect(p.locator('#rp').getByRole('checkbox', { name: '반코드 식별자(PK)' })).toBeChecked();
  await expect(node(p, '수강').locator('[data-a]', { hasText: '반코드' })).toContainText('FK');
  await expect(node(p, '수강').locator('[data-a]', { hasText: '반코드' })).toHaveCount(1);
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
  await expect(node(p, '주문상세').locator('[data-a]', { hasText: '상품아이디' })).toHaveCount(1);
  // 누르기 전에 재고에 남은 상품아이디를 PK로 바꾼다 — 누르는 순간 다시 확인해 그 컬럼은 그대로 둬야 한다
  await selectNode(p, '재고');
  await p.locator('#rp').getByRole('checkbox', { name: '상품아이디 식별자(PK)' }).click();
  await expect(p.locator('#rp').getByRole('checkbox', { name: '상품아이디 식별자(PK)' })).toBeChecked();
  await t.getByRole('button', { name: '이 컬럼도 지우기' }).click();
  const t2 = toastWith(p, '남긴 컬럼 1개를 지웠습니다 · 1개는 그사이 PK · FK가 됐거나 없어져 그대로 둡니다');
  await expect(t2).toBeVisible();
  await expect(t2.getByRole('button', { name: '실행 취소' })).toBeVisible();
  await expect(node(p, '주문상세').locator('[data-a]', { hasText: '상품아이디' })).toHaveCount(0);
  await expect(node(p, '재고').locator('[data-a]', { hasText: '상품아이디' }), 'PK가 된 컬럼은 그대로').toHaveCount(1);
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
  // 준비된 모델: 정의 빈 엔터티(막음) · 관계 없는 엔터티(사원상세 등 — 경고)가 함께 있다
  // 448: 칩마다 건수 · 고른 등급의 항목만 · 묶음 머리(막음 n · 경고 n)는 그대로 (model.html 1264 ~ 1287)
  const chip = (l: string) => chips.getByRole('button', { name: new RegExp(`^${l} \\d+`) });
  await expect(chip('전체')).toBeVisible();
  await expect(chip('막음')).toBeVisible();
  await expect(chip('경고')).toBeVisible();
  const n = async (l: string) => Number(/(\d+)/.exec((await chip(l).textContent()) ?? '')?.[1] ?? NaN);
  const [nAll, nBlock, nWarn] = [await n('전체'), await n('막음'), await n('경고')];
  expect(nBlock, '막음 항목 준비').toBeGreaterThan(0);
  expect(nWarn, '경고 항목 준비').toBeGreaterThan(0);
  expect(nAll).toBe(nBlock + nWarn);
  const rows = panel.locator('details.mc-g tbody tr:not(.mc-edit)');
  const heads = async () => (await panel.locator('details.mc-g > summary').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
  await expect(rows).toHaveCount(nAll);
  const head0 = await heads();
  await chip('경고').click();
  await expect(chip('경고')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows, '경고만 보임').toHaveCount(nWarn);
  expect(await heads(), '묶음 머리 건수는 그대로').toEqual(head0);
  await chip('막음').click();
  await expect(rows, '막음만 보임').toHaveCount(nBlock);
  expect(await heads()).toEqual(head0);
  await chip('전체').click();
  await expect(rows).toHaveCount(nAll);
});

test('[BH-model-450] 모델 검증 패널 아래 기준 안내 — 기본값(막음 · 경고 · 5자) + ‘정책 › 모델 입력 규칙’ 링크', async () => {
  const p = page!;
  const panel = await openCheck(p);
  // 저장한 정책이 없으면 기본값(app.js 1899 MODEL_INPUT_RULES0)
  await expect(panel.locator('xpath=..')).toContainText('정의 · 설명 기준: 비어 있음 = 막음 · 이름과 같음 · 5자 미만 = 경고');
  await expect(p.getByRole('link', { name: '정책 › 모델 입력 규칙' })).toHaveAttribute('href', /rules(\.html)?#model-input/);
});

// 검수 기준 화면(T-P3-304) · 서버(T-P3-302)가 있어야 돈다 — 영향 확인은 worker 작업이라 이 시험 동안만 worker를 띄운다.
test('[BH-model-450] 모델 검증 패널 아래 기준 안내 — 정책 › 모델 입력 규칙에 저장한 값을 따른다', async ({ browser }) => {
  const p = page!;
  const d = await other(browser, 'tda');
  const worker = await startImportWorker();
  const save = async () => {
    await d.locator('#r-save').click();
    const ack = d.locator('#rc-ack'), go = d.locator('#rc-ok');
    await expect(go.and(d.locator(':enabled')).or(ack)).toBeVisible({ timeout: 60_000 });
    if (await ack.isVisible()) await ack.check();
    await go.click();
    await expect(d.getByRole('dialog')).toBeHidden({ timeout: 20_000 });
  };
  try {
    await d.goto('/rules#model-input');
    await expect(d.locator('#sec-input')).toBeInViewport({ timeout: 20_000 });
    await d.getByRole('radiogroup', { name: '정의 비어 있음' }).getByRole('radio', { name: '경고' }).click();
    await d.getByRole('radiogroup', { name: '이름과 같음 · 짧음' }).getByRole('radio', { name: '막음' }).click();
    await d.locator('#mi-len').fill('8');
    await save();
    const panel2 = await openCheck(p);
    await expect(panel2.locator('#ck-basis')).toContainText('정의 · 설명 기준: 비어 있음 = 경고 · 이름과 같음 · 8자 미만 = 막음');
  } finally {
    // 뒤 시험은 기본 기준을 본다
    await d.goto('/rules');
    await d.locator('#t-def').click();
    if (await d.locator('#r-bar').isVisible()) await save();
    stopImportWorker(worker);
  }
});

test('[BH-model-449] 모델 검증 패널 정의 항목 [입력] — 입력 칸 · 빈 값 문구 · 저장 토스트 + [실행 취소] · 항목 갱신', async () => {
  const p = page!;
  const panel = await openCheck(p);
  const inBtn = panel.getByRole('button', { name: '입력', exact: true }).first();
  await expect(inBtn).toBeVisible();
  const before = await panel.getByRole('button', { name: '입력', exact: true }).count();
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
  await expect(panel.getByRole('button', { name: '입력', exact: true })).toHaveCount(before - 1);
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

test('[BH-model-426] 다른 탭에서 확정 신청됨 → 편집 시도 위험 토스트(신청 문서 ID + 단계) + [새로고침]', async () => {
  const p = page!;
  await ensureSubArea(p);
  await openSub(p);
  await expect(p.locator('#savest')).toHaveText(/저장됨/, { timeout: 30_000 });
  // 다른 탭(같은 사용자 · API)에서 확정 신청
  const docId = await ensureReview(p.request);
  expect(docId, '확정 신청 문서 ID').toBeTruthy();
  await expect.poll(async () => (await versions(p.request)).some((x) => x.state === 'review')).toBe(true);
  await p.waitForTimeout(2_000);
  await editSub(p);
  // 목업 model.html 312: 결재 중이면 괄호 안 = ‘<신청 문서 ID> <단계 이름>’ — 상태가 바뀐 순간 알림과 겹칠 수 있어 마지막(편집 시도) 것을 본다
  const t = toastWith(p, re(`이 업무 영역의 상태가 바뀌었습니다\\(${rx(docId!)} [^)]+\\) — 최신 상태로 다시 여세요`)).last();
  await expect(t).toBeVisible({ timeout: 15_000 });
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  await expect(subNodes(p)).toHaveCount(0);
});

test('[BH-model-431] 검토 중(확정 신청된) 영역을 새로 열고 편집 시도 → ‘검토 중이라 편집할 수 없습니다 …’ · 편집하지 않음', async () => {
  const p = page!;
  await ensureSubArea(p);
  await ensureReview(p.request);
  await expect.poll(async () => (await versions(p.request)).some((x) => x.state === 'review')).toBe(true);
  await openSub(p);
  await editSub(p);
  await expect(toastWith(p, '검토 중이라 편집할 수 없습니다 — 회수하거나 결재가 끝난 뒤 다음 작업 버전에서 편집하세요')).toBeVisible();
  await expect(subNodes(p)).toHaveCount(0);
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
  // 회수 순간 알림 + 편집 시도 때 같은 문구 — 마지막(편집 시도) 것을 본다(427과 같이 바로 편집 — 곧 로그인 화면으로 보내짐, T-P3-703)
  const told = toastWith(m, '편집 권한이 바뀌었습니다(다른 탭에서 역할 · 담당 시스템이 회수됨) — 새로고침하면 조회 전용으로 열립니다');
  await expect(told.first(), '회수 순간 알림').toBeVisible({ timeout: 15_000 });
  const n = await told.count();
  await tryEdit(m, '지점');
  await expect(told, '편집 시도로 새로 뜬 안내').toHaveCount(n + 1);
  const t = told.last();
  await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
  // 알림과 함께 편집하지 않는다 — F2 이름 입력 칸이 열리지 않음
  await expect(node(m, '지점').locator('input')).toHaveCount(0);
});

// 428 뒤에 둔다 — 427이 DA를 빼면 다시 줄 수 없어(높은 역할 = 409 needs_owner_confirm) 428이 겸임으로 시작하지 못한다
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
  // 428이 남긴 DA에 모델러(높은 역할 아님)를 다시 더해 겸임으로
  await patch('tmulti', { roles: ['modeler', 'da'] });
  const mu = await other(browser, 'tmulti');
  await ready(mu);
  await patch('tmulti', { roles: ['modeler'] });
  // 바뀐 순간의 알림과 별개로, 편집 시도(F2)가 안내를 하나 더 띄운다.
  // 기다리지 않고 바로 편집한다 — 역할이 바뀌면 세션이 회수되어 알림 연결(SSE bye, T-P3-703)이 곧 로그인 화면으로 보낸다
  const told = toastWith(mu, /역할이 바뀌었습니다 — 새로고침/);
  await expect(told.first(), '바뀐 순간 알림').toBeVisible({ timeout: 15_000 });
  const n = await told.count();
  await tryEdit(mu, '지점');
  await expect(told, 'F2 편집 시도로 새로 뜬 안내').toHaveCount(n + 1);
  // 알림과 함께 편집하지 않는다 — F2 이름 입력 칸이 열리지 않음
  await expect(node(mu, '지점').locator('input')).toHaveCount(0);
});

