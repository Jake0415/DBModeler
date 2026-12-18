// T-P2-G6B16 P2 끝 관문 보강 (B) — 모델 화면 · 패널 행(SC-31 · LG-R01 ~ 07 · PH-R01 ~ 04 · DG-R01 · DG-R03 · PN-31G · PN-32 · PN-33 · PN-35 · MD-50 · R-17 · RP-R01 · RP-R02) E2E.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않음): docs/ux/mockups/model.html
//   compbar 48 ~ 56(준수율 · 미준수 · 예외 · 비대상) · 우측 패널 탭 1229(속성 · 제약·인덱스(물리) · 엔터티 · 관계) · attrGrid 984 ~ 1004(상태 · PK · 이름 · 도메인 · 필수) ·
//   agDetail 1028 ~(도메인 고르기 · 기본값 숫자 검사 1091) · consRows 1179(PK · FK · IX 이름 = 명명 템플릿) · 게이트 A 1284 · 2203 · 사전 탭 63(#dict-q) ·
//   관계 만들기 2949 ~ 2966(부모 → 자식 두 번 클릭 · ‘… 관계 · FK n개 추가’ · 중복 속성 해소 창) · 보기 3147 ~ 3175(‘＋ 새 보기…’ · ‘… 보기를 만들었습니다’) ·
//   표 보기 1576(속성 표 · 거르기 칩 · 찾기 · 바꾸기) · 조회 전용 툴팁 app.js 3280(‘모델 편집은 모델러 역할만 …’) · 저장 표시 ‘저장됨(서버)’ · 작업본 기록 2427 ~ 2452.
// 동작 문장: docs/spec/da-feature-spec/20-priority.md LG-R01 ~ 07 · PH-R01 ~ 04 · DG-R01 · DG-R03 · RP-R01 · RP-R02, docs/ux/02-flows.md SC-31 · PN-31G · PN-32 · PN-33 · PN-35,
//   30-metadata-design.md MD-50, docs/ux/review/resolution-rbac-r2.md R-17.
// collab: 모델 편집은 공동 편집 서버가 필요하다 — 이 파일이 고정 포트로 collab을 띄운다(model-history.spec과 같은 방식, support.ts startFixedCollab).
// 데이터: tadm이 API로 시스템 ERP · 빈 영역을 만들고, tmod가 엑셀 정의서를 실제 가져오기 API로 넣는다(읽기 worker는 이 파일이 띄우고 끈다). DB 직접 쓰기 없음.
// 구현이 기대와 다르면 실패로 둔다(skip · fixme 없음).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, openAs, startFixedCollab, testPassword } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
let collab: CollabHandle | null = null;
let worker: ChildProcess | null = null;
let hrArea = '';
let drawArea = '';
let coArea = '';

// afterAll은 등록 순서대로 — collab · worker 종료를 DB 복원보다 먼저 등록한다
test.afterAll('collab · worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const key = () => ({ 'idempotency-key': randomUUID() });
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
async function importArea(mod: APIRequestContext, name: string, rows: DefRow[]): Promise<string> {
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: name, file: { name: `${name}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } } });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
  await expect.poll(async () => (b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch).status, { timeout: 60_000 }).toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
  expect(b.areaId, '가져오기로 만든 영역').toBeTruthy();
  return b.areaId!;
}
const HR_ROWS: DefRow[] = [
  // FK 쌍은 물리 타입 이름(VARCHAR2)으로 — 가져오기 FK 판정이 타입 계열을 견준다(논리 약어 V는 계열을 몰라 관계를 만들지 않음)
  col('G16_DEPT_M', '부서', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col('G16_DEPT_M', '부서', 'DEPT_NM', '부서명', 'V', { length: '100' }),
  col('G16_EMP_M', '사원', 'EMP_NO', '사원번호', 'V', { length: '10', pk_yn: 'Y', required: 'Y' }),
  col('G16_EMP_M', '사원', 'EMP_NM', '사원명', 'V', { length: '100' }),
  // D-182: 가져온 속성은 이름과 물리명이 모두 사전 용어(급여금액 · SLRY_AMT)와 같아야 표준(s=ok) — PH-R04가 표준 속성의 도메인 고정을 본다
  col('G16_EMP_M', '사원', 'SLRY_AMT', '급여금액', 'N', { length: '15' }),
  col('G16_EMP_M', '사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: 'G16_DEPT_M', fk_ref_column: 'DEPT_CD' }),
  // 타입이 시스템 매핑에 없는 컬럼 — 게이트 A ‘타입 미정’
  col('G16_EMP_M', '사원', 'ETC_TXT', '기타내용', 'VARCHAR2', { length: '20' }),
];

test.beforeAll('[F-785] 준비 — collab · worker · 시스템 · 영역(엑셀 가져오기 · 빈 영역 둘)', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const adm = await apiAs('tadm');
  // 시드(TEMPLATE)에 ERP가 이미 있을 수 있다 — 있으면 그대로 쓰고 없을 때만 만든다(F-755: 409 CONFLICT_DUPLICATE로 beforeAll이 멈추던 것)
  if (!(await adm.get('/api/v1/systems/ERP')).ok()) {
    // F-785 ②: 다른 코드의 시스템이 같은 이름(통합ERP)을 쓰고 있으면 고정 이름 POST가 409 — 그때는 이 실행 전용 이름으로(이 파일은 이름을 단언하지 않음)
    const post = (name: string) => adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name, dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
    let s = await post('통합ERP');
    if (s.status() === 409) s = await post(`통합ERP-${Date.now().toString(36)}`);
    expect(s.status(), await s.text()).toBe(201);
  }
  for (const [n, set] of [['G16 그리기', (v: string) => (drawArea = v)], ['G16 공동 편집', (v: string) => (coArea = v)]] as const) {
    const a = await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: n, description: '' } });
    expect(a.status(), await a.text()).toBe(201);
    set(((await a.json()) as { id: string }).id);
  }
  await adm.dispose();
  const mod = await apiAs('tmod');
  hrArea = await importArea(mod, 'G16 인사', HR_ROWS);
  // 판정 투영(속성 상태 점)이 만들어질 때까지
  await expect
    .poll(async () => ((await (await mod.get(`/api/v1/areas/${hrArea}/versions/1/std-align`)).json()) as { head: { state: string } }).head.state, { timeout: 90_000 })
    .toBe('fresh');
  await mod.dispose();
});

// ── 화면 도우미 ──
async function openModel(p: Page, area: string): Promise<void> {
  await p.goto(`/model?area=${area}`);
  await expect(p.locator('#ver')).toBeVisible({ timeout: 30_000 });
  await p.waitForLoadState('networkidle');
}
const node = (p: Page, title: string) => p.locator('.node', { has: p.locator('.nh .title', { hasText: title }) }).first();
/** 엔터티 고르기 — 키보드 초점 + click(캔버스 판이 포인터를 가로채는 문제와 상관없이 고르기 동작만 본다) */
async function selectEnt(p: Page, title: string): Promise<void> {
  const n = node(p, title);
  await expect(n).toBeVisible({ timeout: 30_000 });
  await n.focus();
  await n.dispatchEvent('click');
  await expect(p.locator('#rp-title')).toHaveText(new RegExp(title));
}
async function clickCenter(p: Page, l: Locator): Promise<void> {
  const b = (await l.boundingBox())!;
  await p.mouse.click(b.x + b.width / 2, b.y + Math.min(14, b.height / 2));
}
/** 빈 작업본에 엔터티 하나 그리기(시작 안내 [직접 그리기] 또는 도구 [엔터티]) → 캔버스 클릭 → 이름 → Enter */
async function drawEntity(p: Page, name: string, at: { x: number; y: number }): Promise<void> {
  if (await p.locator('#cv-start-draw').isVisible().catch(() => false)) await p.locator('#cv-start-draw').click();
  else await p.locator('[role=toolbar][aria-label="캔버스 도구"] button[data-edit][title^="엔터티"]').click();
  await p.locator('#cv').click({ position: at });
  const input = p.getByLabel('엔터티 이름', { exact: true });
  await expect(input).toBeVisible();
  await input.fill(name);
  await input.press('Enter');
  await p.keyboard.press('Escape');
  await expect(node(p, name)).toBeVisible();
}
const saved = (p: Page) => expect(p.locator('#savest')).toContainText('저장됨(서버)', { timeout: 30_000 });

test.describe('모델 화면 · 엔터티 패널', () => {
  test('[SC-31] tmod — 모델 화면 = ERD 캔버스(엔터티 노드) + 준수율 바(준수율 · 미준수 · 예외 · 비대상) + 우측 패널', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await expect(p.getByLabel('모델 캔버스')).toBeVisible();
    await expect(p.locator('.node')).toHaveCount(2);
    await expect(p.getByRole('complementary', { name: '우측 패널' })).toBeVisible();
    // 목업 48 ~ 56: 준수율 바
    for (const t of ['준수율', '미준수', '예외', '비대상']) await expect(p.locator('.compbar')).toContainText(t);
    await p.context().close();
  });

  test('[LG-R01] 엔터티 · 속성 편집은 우측 비모달 패널 — 엔터티를 고르면 패널이 바뀌고 다른 엔터티 · 탭으로 확인창 없이 옮겨 간다', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    // 우측 비모달 패널 — 대화상자가 아니다
    let dialogs = 0;
    p.on('dialog', async (d) => { dialogs++; await d.dismiss(); });
    await selectEnt(p, '사원');
    const rp = p.locator('#rp');
    await expect(rp).toBeVisible();
    expect(await rp.evaluate((e) => e.tagName)).toBe('ASIDE');
    await expect(p.locator('[role=dialog][aria-modal="true"]')).toHaveCount(0);
    for (const t of ['엔터티', '관계', '속성']) {
      await rp.getByRole('tab', { name: new RegExp(`^${t}`) }).click();
      await expect(rp.getByRole('tab', { name: new RegExp(`^${t}`) })).toHaveAttribute('aria-selected', 'true');
    }
    await selectEnt(p, '부서');
    await expect(p.locator('[role=dialog], [role=alertdialog]')).toHaveCount(0);
    expect(dialogs, '확인창 없음').toBe(0);
    await p.context().close();
  });

  test('[PN-33][LG-R02] 엔터티 패널 — 탭(속성 · 엔터티 · 관계, 물리는 제약·인덱스 추가) · 속성 그리드 열(상태 · PK · 이름 · 도메인 · 필수) · 행마다 표준 상태 배지', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await selectEnt(p, '사원');
    const rp = p.locator('#rp');
    // 목업 model.html 1229: 논리 모드 탭 = 속성 n · 보안 · 엔터티 · 관계 n(물리 · 함께는 제약·인덱스가 속성 다음)
    await expect(rp.getByRole('tab')).toHaveText([/^속성\s*5/, /^보안$/, /^엔터티/, /^관계\s*1/]);
    const grid = rp.getByRole('table', { name: /속성 편집/ });
    await expect(grid.locator('thead th')).toHaveText([/상태/, 'PK', /속성명/, '도메인', '필수']);
    // 상태 배지 — 판정 이름이 제목(목업 995 dot-i s-<상태> title)
    const rows = grid.locator('tbody tr[aria-label]');
    await expect(rows).toHaveCount(5);
    for (const r of await rows.all()) await expect(r.locator('.dot-i')).toHaveAttribute('title', /.+/);
    // LG-R02 내용 기준 열 폭 — 이름 칸이 글자를 자르지 않는다
    const cut = await grid.locator('tbody td:nth-child(3)').evaluateAll((tds) => tds.filter((td) => td.scrollWidth > td.clientWidth + 1).length);
    expect(cut, '잘린 이름 칸').toBe(0);
    await p.getByRole('button', { name: '물리', exact: true }).click();
    if (await p.locator('#gate-go').isVisible().catch(() => false)) await p.locator('#gate-go').click();
    await selectEnt(p, 'G16_EMP_M');
    // 목업 model.html 1229: 물리 모드 = 컬럼 · 제약·인덱스 · 보안 · 테이블 · 관계
    await expect(rp.getByRole('tab')).toHaveText([/^속성|^컬럼/, /^제약·인덱스/, /^보안$/, /^엔터티|^테이블/, /^관계/]);
    await p.context().close();
  });

  test('[LG-R03][MD-50] 속성명 자동완성 — 입력하면 용어 · 약어 · 도메인이 함께 나오고, 고르면 논리명 = 용어명 · 물리명 = 용어 약어 · 도메인이 붙는다', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await selectEnt(p, '부서');
    await p.keyboard.press('Enter');
    const inp = p.locator('input.attr-in');
    await expect(inp).toBeVisible();
    await inp.fill('고객번');
    const opt = p.getByRole('option').filter({ hasText: '고객번호' }).first();
    await expect(opt).toBeVisible({ timeout: 10_000 });
    await expect(opt).toContainText('CUST_NO');
    await expect(opt).toContainText('번호V10');
    // 첫 제안 = ‘고객번호’ — 방향키로 고르고 Enter
    await expect(p.getByRole('listbox', { name: '용어 제안' }).getByRole('option').first()).toContainText('고객번호');
    if ((await opt.getAttribute('aria-selected')) !== 'true') await inp.press('ArrowDown');
    await inp.press('Enter');
    await p.keyboard.press('Escape');
    const row = p.locator('#rp').getByRole('row', { name: /고객번호/ });
    await expect(row).toBeVisible();
    await expect(row).toContainText('CUST_NO');
    await expect(row).toContainText('번호V10');
    await saved(p);
    await p.context().close();
  });

  test('[LG-R05][PH-R03] 키 표시(IE · PK · FK) — 노드에 PK · (FK), 물리 제약·인덱스 탭 이름은 명명 템플릿(테이블명 기반 PK · FK 순번 · FK 인덱스)', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    const emp = node(p, '사원');
    await expect(emp).toContainText('PK');
    await expect(emp).toContainText('(FK)');
    // 관계선 끝 모양(IE marker)
    expect(await p.locator('svg marker, svg [marker-end], svg [marker-start]').count()).toBeGreaterThan(0);
    await p.getByRole('button', { name: '물리', exact: true }).click();
    if (await p.locator('#gate-go').isVisible().catch(() => false)) await p.locator('#gate-go').click();
    await selectEnt(p, 'G16_EMP_M');
    await p.locator('#rp').getByRole('tab', { name: /제약·인덱스/ }).click();
    const body = p.locator('#rp-body');
    await expect(body).toContainText('G16_EMP_M_PK');
    // 명명 템플릿 FK = %(ChildTable)_%(ParentTable)_FK%(Seq)(settings.html 104) — 부모 · 순번 · 컬럼 · ‘→ 부모’
    // 제약 이름 칸을 정확히 비교한다(FK10 같은 다른 순번이 통과하지 않게) — 이 두 테이블 사이 FK는 FK1 하나뿐
    const fk = body.getByRole('row').filter({ has: p.getByRole('cell', { name: 'G16_EMP_M_G16_DEPT_M_FK1', exact: true }) });
    await expect(fk).toHaveCount(1);
    await expect(body.getByRole('cell', { name: /^G16_EMP_M_G16_DEPT_M_FK\d+$/ })).toHaveText(['G16_EMP_M_G16_DEPT_M_FK1']);
    await expect(fk).toContainText('DEPT_CD');
    await expect(fk).toContainText('→ G16_DEPT_M');
    await expect(body).toContainText('IX');
    await expect(body).toContainText('명명 템플릿');
    await p.context().close();
  });

  test('[PN-35] 게이트 A — 처음 [물리]를 누르면 점검 패널(테이블명 · 미매핑 · 타입 미정) · [경고 확인 후 계속] → 물리, 통합 보기 노드에 ‘— 타입 미정’', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await p.getByRole('button', { name: '물리', exact: true }).click();
    await expect(p.locator('#rp-title')).toHaveText('모델 검증');
    await expect(p.locator('#rp-body')).toContainText('물리 반영 전 점검(게이트 A)');
    await expect(p.locator('#rp-body')).toContainText(/타입 미정/);
    await expect(p.locator('#gate-go')).toHaveText('경고 확인 후 계속');
    await p.locator('#gate-go').click();
    await expect(p.getByRole('button', { name: '물리', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await p.getByRole('button', { name: '통합', exact: true }).click();
    await expect(node(p, '사원')).toContainText('— 타입 미정');
    await p.context().close();
  });

  test('[PH-R04] 물리 컬럼 그리드 — 컬럼명 / 논리명 · 타입 · 도메인 · 표준 상태, 행 상세에 도메인 고르기(표준 도메인) · 숫자 타입 기본값 검사', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await p.getByRole('button', { name: '물리', exact: true }).click();
    if (await p.locator('#gate-go').isVisible().catch(() => false)) await p.locator('#gate-go').click();
    await selectEnt(p, 'G16_EMP_M');
    const grid = p.locator('#rp').getByRole('table', { name: /컬럼 편집/ });
    await expect(grid.locator('thead th')).toHaveText([/상태/, 'PK', /컬럼명.*논리명 · 타입/, '도메인', '필수']);
    const sal = grid.getByRole('row', { name: /급여금액/ });
    await expect(sal.locator('.dot-i')).toHaveAttribute('title', /.+/);
    await sal.click();
    // 가져온 ‘급여금액’은 사전 용어와 이름이 같아 표준(s=ok — 목업 import.html 253 stdOf, D-180) → 목업 model.html 841 lockWhy('dom'):
    //   도메인은 고르지 못하고(#ag-dom 없음) 고정 이유가 보인다
    await expect(p.locator('#ag-dom-why')).toContainText('표준 용어가 도메인을 정합니다 — 바꾸려면 용어를 바꾸거나 예외로 등록하세요');
    await expect(p.locator('#ag-dom')).toHaveCount(0);
    // 기본값(#ag-def) — 숫자 타입(N) 컬럼
    const def0 = await p.locator('#ag-def').inputValue();
    await p.locator('#ag-def').fill('abc');
    await p.locator('#ag-def').press('Tab');
    // 목업 model.html 1067 · 1091: 숫자 타입 기본값 오류는 위험 토스트(옛 .or()는 토스트 · 패널 두 요소에 걸려 strict 위반)
    await expect(p.locator('#toasts .toast').filter({ hasText: '숫자만 넣을 수 있습니다' }).last()).toBeVisible();
    // F-783(TP6G6B2-01) 목업 model.html 1097: 기존 값 복원 + 칸에 aria-invalid="true" + 포커스를 돌려준다
    await expect(p.locator('#ag-def')).toHaveValue(def0);
    await expect(p.locator('#ag-def')).toHaveAttribute('aria-invalid', 'true');
    await expect(p.locator('#ag-def')).toBeFocused();
    // 목업 1111: 올바른 값을 저장하면 aria-invalid를 푼다
    await p.locator('#ag-def').fill('0');
    await p.locator('#ag-def').press('Tab');
    await expect(p.locator('#ag-def')).not.toHaveAttribute('aria-invalid', 'true');
    await expect(p.locator('#ag-def')).toHaveValue('0');
    // 표준이 아닌 속성(‘기타내용’ — 사전 용어 아님 · FK 아님) → 목업 agDetail: 도메인 고르기(#ag-dom — ‘표준 도메인’ 묶음)
    await grid.getByRole('row', { name: /기타내용/ }).click();
    const dom = p.locator('#ag-dom');
    await expect(dom).toBeVisible();
    await expect(dom.locator('optgroup[label="표준 도메인"]')).toHaveCount(1);
    await expect(p.locator('#ag-dom-why')).toHaveCount(0);
    await p.context().close();
  });
});

test.describe('관계 · 보기 · 표 보기 · 사전 패널', () => {
  test('[LG-R04][PH-R01][DG-R03] 관계 2단계 생성 — [관계] 도구 → 부모 → 자식 클릭 = 묻지 않고 관계 + 부모 식별자 FK(토스트 ‘… 관계 · FK 1개 추가’), 자식 노드가 커지고 선이 그려지며, 물리 제약 탭에 부모 · 순번을 품은 FK 이름', async ({ browser }) => {
    test.setTimeout(180_000);
    // 이 시험만의 영역 — 관계 없는 두 테이블(부모 PK 하나)
    const mod = await apiAs('tmod');
    const area = await importArea(mod, 'G16 관계', [
      col('G16P_HDR_M', '거래처', 'HDR_CD', '거래처코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
      col('G16P_DTL_M', '거래명세', 'DTL_NO', '거래명세번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
    ]);
    await mod.dispose();
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, area);
    const child = node(p, '거래명세');
    const h0 = (await child.boundingBox())!.height;
    const edges0 = await p.locator('.react-flow__edge').count();
    await p.locator('#relbtn').click();
    // [관계]를 처음 누르면 관계 종류 메뉴(#relmenu — 목업 77 ~ 86)가 열린다. 가져오기의 FK 깊이 배치(G6F6)로 두 테이블이 위쪽 줄에 놓여
    //   메뉴가 부모 노드를 덮는다 — 메뉴에서 기본 종류 ‘1:N 비식별’을 고르면 메뉴가 닫히고 관계 도구는 켜진 채(목업 2313 relmenu click) 부모 → 자식을 누른다
    //   (Esc는 메뉴를 닫고 선택 도구로 돌아간다 — 목업 2161, 이 시험의 경로가 아님)
    const menu = p.locator('#relmenu');
    await expect(menu).toBeVisible();
    await menu.locator('[data-rt="nonid"]').filter({ hasText: '1:N 비식별' }).click();
    await expect(menu).toBeHidden();
    await expect(p.locator('#reltype')).toHaveText('1:N 비식별');
    await expect(p.locator('#relbtn')).toHaveAttribute('aria-pressed', 'true');
    await clickCenter(p, node(p, '거래처'));
    await clickCenter(p, child);
    await expect(p.locator('.toast').last()).toContainText(/거래처 → 거래명세 관계 · FK 1개 추가/);
    await expect(p.locator('.toast').last().getByRole('button', { name: /실행 취소/ })).toBeVisible();
    await expect(child).toContainText('(FK)');
    await expect(child).toContainText('거래처코드');
    await expect(p.locator('.react-flow__edge')).toHaveCount(edges0 + 1);
    expect((await child.boundingBox())!.height, '자동 크기 — FK 행만큼 커짐').toBeGreaterThan(h0);
    await saved(p);
    // PH-R01 · BH-model-291: 관계 = FK 제약 기본 생성 — 방금 만든 관계의 FK 이름(자식_부모_FK순번) · 컬럼 · ‘→ 부모’
    await p.getByRole('button', { name: '물리', exact: true }).click();
    if (await p.locator('#gate-go').isVisible().catch(() => false)) await p.locator('#gate-go').click();
    await selectEnt(p, 'G16P_DTL_M');
    await p.locator('#rp').getByRole('tab', { name: /제약·인덱스/ }).click();
    const fk = p.locator('#rp-body').getByRole('row').filter({ has: p.getByRole('cell', { name: 'G16P_DTL_M_G16P_HDR_M_FK1', exact: true }) });
    await expect(fk).toHaveCount(1);
    await expect(p.locator('#rp-body').getByRole('cell', { name: /^G16P_DTL_M_G16P_HDR_M_FK\d+$/ })).toHaveText(['G16P_DTL_M_G16P_HDR_M_FK1']);
    await expect(fk).toContainText('HDR_CD');
    await expect(fk).toContainText('→ G16P_HDR_M');
    await p.context().close();
  });

  test('[LG-R07] 같은 두 엔터티의 두 번째 관계 — 중복 속성 해소 창(역할명 · 새 이름)이 열리고, 열린 동안 모델은 그대로 · Esc는 아무것도 만들지 않는다', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    const emp = node(p, '사원');
    const edges0 = await p.locator('.react-flow__edge').count();
    await p.locator('#relbtn').click();
    await clickCenter(p, node(p, '부서'));
    await clickCenter(p, emp);
    const dlg = p.getByRole('dialog').filter({ hasText: /중복 속성|역할명|새 이름/ });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('부서코드');
    await p.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(p.locator('.react-flow__edge')).toHaveCount(edges0);
    await p.context().close();
  });

  test('[DG-R01] 주제영역 = 같은 모델의 여러 보기, 엔터티는 참조 배치 — 새 보기에 기존 엔터티를 끌어 놓아 배치하고, 그 보기에서 이름을 고치면 전체 보기의 같은 엔터티도 바뀐다(복사본 아님)', async ({ browser }) => {
    test.setTimeout(180_000);
    const mod = await apiAs('tmod');
    const area = await importArea(mod, 'G16 보기', [
      col('G16V_A_M', '보기가', 'A_CD', '가코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
      col('G16V_B_M', '보기나', 'B_CD', '나코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
    ]);
    await mod.dispose();
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, area);
    const sel = p.locator('#viewsel');
    await expect(sel.locator('option')).toHaveText([/^전체 · 2$/, '＋ 새 보기…']);
    await sel.selectOption('__new');
    const nm = p.getByRole('textbox', { name: '보기 이름' }).or(p.locator('.pop input[type=text]')).first();
    await expect(nm).toBeVisible();
    await nm.fill('G16 업무 보기');
    await p.getByRole('button', { name: '만들기', exact: true }).click();
    await expect(p.locator('.toast').last()).toContainText('‘G16 업무 보기’ 보기를 만들었습니다');
    await expect(p.locator('.node')).toHaveCount(0);
    // BH-model-393: 트리의 같은 영역 엔터티를 이 보기에 끌어 놓기 → 배치 + 안내 토스트
    const item = p.locator('[role="treeitem"][draggable="true"]').filter({ hasText: '보기가' }).first();
    await expect(item).toBeVisible();
    await item.dragTo(p.locator('#cv'), { targetPosition: { x: 400, y: 300 } });
    // 조사는 이름 끝 글자에 맞춘다(목업 app.js 117 ~ 118 josa — ‘보기가’ = 받침 없음 → ‘를’)
    await expect(p.locator('.toast').last()).toContainText('‘보기가’를 ‘G16 업무 보기’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다');
    await expect(p.locator('.node')).toHaveCount(1);
    await expect(sel.locator('option')).toHaveText([/^전체 · 2$/, /^G16 업무 보기 · 1$/, '＋ 새 보기…']);
    // 이 보기에서 이름 바꾸기 → 전체 보기에도 같은 엔터티 이름이 바뀌어 있다
    await node(p, '보기가').locator('.nh .title').dispatchEvent('dblclick');
    const ren = p.locator('input.ren-in');
    await expect(ren).toBeVisible();
    await ren.fill('보기가바뀜');
    await ren.press('Enter');
    await p.keyboard.press('Escape');
    await sel.selectOption({ index: 0 });
    await expect(p.locator('.node')).toHaveCount(2);
    await expect(node(p, '보기가바뀜')).toBeVisible();
    await p.context().close();
  });

  test('[PN-31G] 표 보기 — [표] = 속성 그리드(엔터티 순 · 속성 순 행) · 찾기 칸 초점 · 찾기/바꾸기 · 거르기(미준수 · 보안 · 비대상) · Esc = 다이어그램', async ({ browser }) => {
    test.setTimeout(180_000);
    // 이 시험만의 영역(표 보기에서 이름 · 비대상을 바꾼다) — 부서 2속성 + 사원 5속성
    const mod = await apiAs('tmod');
    const area = await importArea(mod, 'G16 표보기', HR_ROWS.map((r) => ({ ...r, table_name: r.table_name!.replace('G16_', 'G16G_'), fk_ref_table: r.fk_ref_table?.replace('G16_', 'G16G_') })));
    await mod.dispose();
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, area);
    await p.locator('#b-grid').click();
    const g = p.getByRole('region', { name: '속성 표 보기' });
    await expect(g).toBeVisible();
    await expect(p.locator('#g-find')).toBeFocused();
    await expect(g.locator('tbody tr')).toHaveCount(7);
    // 엔터티 순 · 속성 순 — 같은 엔터티의 행이 이어진다
    const ents = await g.locator('tbody tr').evaluateAll((trs) => trs.map((t) => (t.children[2]?.textContent ?? '').trim()));
    expect(ents.filter((e, i) => i > 0 && e !== ents[i - 1]).length, `엔터티 묶음 ${ents.join(',')}`).toBe(1);
    for (const c of ['미준수 속성', '보안', '비대상']) await expect(g.getByRole('button', { name: c, exact: true })).not.toHaveAttribute('aria-disabled', 'true');
    // 찾기/바꾸기(목업 1567 ~ 1568 · 1604): ‘기타내용’ → ‘기타설명’ — 보이는 행 논리명이 실제로 바뀐다
    await p.locator('#g-find').fill('기타내용');
    await expect(g).toContainText('찾은 행 1건');
    await p.locator('#g-rep-open').click();
    await p.getByLabel('바꿀 말').fill('기타설명');
    await g.getByRole('button', { name: '보이는 행 논리명 바꾸기' }).click();
    await expect(p.locator('.toast').last()).toContainText('보이는 행 1건에서 ‘기타내용’ → ‘기타설명’로 바꿨습니다');
    await p.locator('#g-find').fill('');
    await expect(g.locator('tbody tr').filter({ hasText: '기타설명' })).toHaveCount(1);
    // 일괄 편집(BH-model-381 ~ 383): 선택 없이 적용 → ‘바꿀 항목을 고르세요’, 표준 ‘비대상’ → 사유 칸 초점, 사유 없으면 막음, 사유 → n개 적용
    const pick = g.getByRole('checkbox', { name: '사원.급여금액 선택' });
    await pick.check();
    // BH-model-381: 바꿀 항목(도메인 · 필수 · 표준) 없이 적용 → ‘바꿀 항목을 고르세요’, 행은 그대로 선택돼 있다
    await g.getByRole('button', { name: /^표시된 1개 적용$/ }).click();
    await expect(p.locator('.toast').last()).toContainText('바꿀 항목을 고르세요');
    await expect(pick).toBeChecked();
    // BH-model-382: 비대상 사유 없이 적용 → 막고 사유 칸 초점
    await g.locator('#g-std').selectOption('na');
    await expect(p.getByLabel('비대상 사유')).toBeFocused();
    await g.getByRole('button', { name: /^표시된 1개 적용$/ }).click();
    await expect(p.locator('.toast').last()).toContainText('비대상 사유를 입력하세요 — 확정 결재에서 DA가 검토합니다'); // 목업 model.html 1613
    await expect(p.getByLabel('비대상 사유')).toBeFocused();
    await p.getByLabel('비대상 사유').fill('G6B16 급여는 표준 대상 아님');
    await g.getByRole('button', { name: /^표시된 1개 적용$/ }).click();
    // BH-model-383 · 목업 1620: 이름은 ‘엔터티.속성’
    await expect(p.locator('.toast').last()).toContainText('1개 속성에 일괄 적용했습니다(사원.급여금액)');
    await expect(p.locator('.toast').last()).toContainText('비대상은 준수율 계산에서 빠지고 사유가 남습니다');
    // 화면(행)의 결과: 적용한 행은 선택에서 빠지고, [비대상] 거르기에는 그 속성 한 행만 남는다(목업 1542)
    await expect(pick).not.toBeChecked();
    await g.getByRole('button', { name: '비대상', exact: true }).click();
    await expect(g.locator('tbody tr')).toHaveCount(1);
    await expect(g.locator('tbody tr')).toContainText('급여금액');
    await p.keyboard.press('Escape');
    await expect(g).toBeHidden();
    await expect(p.getByRole('button', { name: '다이어그램', exact: true })).toBeFocused();
    // 사유는 그 속성 상세에 ‘표준 비대상 — <사유>’로 남는다(목업 1033)
    await selectEnt(p, '사원');
    await p.locator('#rp').getByRole('row', { name: /급여금액/ }).click(); // 패널 속성 표 행(‘.ar’은 캔버스 노드 행)
    // 패널 상태는 서버 판정이 먼저(D-086 · AttrTab stOf) — 저장 → 재판정(worker)이 끝나 지문이 맞을 때까지 기다린다
    await expect(p.locator('#rp')).toContainText('표준 비대상 — G6B16 급여는 표준 대상 아님', { timeout: 60_000 });
    await p.context().close();
  });

  test('[PN-32] 사전 사이드 패널 — [사전] 탭 검색칸 초점 · 검색(용어 · 약어 · 도메인) · 용어를 엔터티에 끌어 놓으면 속성 추가(토스트 ‘… 속성으로 추가했습니다 · 약어’)', async ({ browser }) => {
    // 후보 등록(목업 221 #dict-cand)은 후보 큐(SC-14) P3 배정(장부 G6B01 017 · 067 · 078)이라 판정하지 않는다
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, hrArea);
    await p.locator('#lt-d').click();
    const q = p.locator('#dict-q');
    await expect(q).toBeVisible();
    await expect(q).toBeFocused();
    await q.fill('등록일자');
    const hit = p.locator('.dict-item').filter({ hasText: 'REG_YMD' }).first();
    await expect(hit).toBeVisible({ timeout: 10_000 });
    await expect(hit).toContainText('연월일C8');
    // 목업 1985 ~ 2000: 끌어 놓기 → ‘<용어>’을(를) <엔터티>에 속성으로 추가했습니다 · <약어>
    await hit.dragTo(node(p, '부서'));
    await expect(p.locator('.toast').last()).toContainText('‘등록일자’를 부서에 속성으로 추가했습니다 · REG_YMD');
    await expect(node(p, '부서')).toContainText('등록일자');
    await saved(p);
    await p.context().close();
  });

});

test.describe('조회 전용 · 저장 · 공동 편집', () => {
  test('[R-17] tview(역할 없음) — 편집 역할이 없으면 편집 도구를 숨김(D-084 ② · resolution-rbac-r2 79줄 · BH-model-096), 띠 없음 · [확정 신청]도 숨김(F-858)', async ({ browser }) => {
    const p = await openAs(browser, BASE, 'tview');
    await openModel(p, hrArea);
    const bar = p.getByRole('toolbar', { name: '캔버스 도구' });
    await expect(bar, '도구 막대 자체(선택 · 보기 전환)는 그려짐').toBeVisible();
    for (const name of [/^엔터티/, /^메모/]) {
      await expect(bar.getByRole('button', { name }), `${name} 도구 — 편집 역할 없음 = 숨김`).toHaveCount(0);
    }
    await expect(p.locator('#relbtn'), '관계 도구 숨김').toBeHidden();
    await expect(p.locator('#ro-band')).toHaveCount(0);
    // [확정 신청]도 신청 역할(model.submit)이 없으면 숨김(F-858 · BH-model-057 · D-092 덧붙임 5)
    await expect(p.locator('#ver'), '버전 배지 = 머리가 그려짐').toContainText(/v\d+/);
    await expect(p.locator('#confirm-btn'), 'tview = 확정 신청 숨김').toHaveCount(0);
    await expect(p.getByRole('button', { name: /^확정 신청/ })).toHaveCount(0);
    await p.context().close();
  });

  test('[RP-R01] 서버 저장 기본 · 변경 이력 · 시점 비교 · 되돌리기 — 그리면 ‘저장됨(서버)’, 새로 열어도 남고, 작업본 기록에서 시점을 비교해 되돌린다', async ({ browser }) => {
    test.setTimeout(120_000);
    const p = await openAs(browser, BASE, 'tmod');
    await openModel(p, coArea);
    await drawEntity(p, '이력시험', { x: 400, y: 260 });
    await saved(p);
    await p.reload();
    await expect(node(p, '이력시험')).toBeVisible({ timeout: 30_000 });
    await p.getByRole('button', { name: '더 보기' }).click();
    await p.locator('#mi-work').click();
    await expect(p.locator('#pn-work')).toBeVisible();
    await p.locator('#wk-tab-cps').click();
    const rows = p.locator('#wk-cps .wk-row:not(.wk-w2)');
    await expect(rows.first()).toContainText('하루 첫 저장');
    await p.locator('#wk-cps [data-wcp]').first().click();
    await expect(p.locator('#rc-t')).toContainText('시점 비교');
    const ent = p.getByRole('dialog').locator('tr[data-key^="E:"]');
    await expect(ent).toContainText('이력시험');
    const [res] = await Promise.all([
      p.waitForResponse((r) => /\/checkpoints\/[^/]+\/restore$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST'),
      p.locator('#rc-ok').click(),
    ]);
    expect(res.status(), await res.text()).toBe(200);
    await expect(node(p, '이력시험')).toHaveCount(0, { timeout: 15_000 });
    await p.context().close();
  });

  test('[RP-R02] 실시간 공동 편집 — tmod가 엔터티 이름을 바꾸면 같은 영역을 연 tmodin 화면에 몇 초 안에 반영되고, 접속자 표시가 2명', async ({ browser }) => {
    test.setTimeout(120_000);
    const a = await openAs(browser, BASE, 'tmod');
    const b = await openAs(browser, BASE, 'tmodin');
    await openModel(a, hrArea);
    await openModel(b, hrArea);
    await expect(a.locator('#avcap')).toContainText('2명 접속', { timeout: 20_000 });
    await node(a, '사원').locator('.nh .title').dispatchEvent('dblclick');
    const ren = a.locator('input.ren-in');
    await expect(ren).toBeVisible();
    await ren.fill('사원정보');
    await ren.press('Enter');
    await a.keyboard.press('Escape');
    await expect(node(b, '사원정보')).toBeVisible({ timeout: 15_000 });
    await a.context().close();
    await b.context().close();
  });
});
