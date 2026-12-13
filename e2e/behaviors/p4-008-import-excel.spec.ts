// 모델 엑셀 가져오기(정의서, SC-36a) 읽기 규칙 — T-P4-008: 단위 시험만 있던 BH-import-excel-015 · 017을 실제 화면으로 단언한다(F-1274).
// 기대 = docs/impl/trace/behaviors/import-excel.json 문장 + 목업 docs/ux/mockups/import-excel.html(읽기 규칙 236 ~ 245줄). 구현에서 기대를 베끼지 않는다.
// 시험 파일은 실행 중에 exceljs로 만든다. 읽기는 worker(intake.read_model_def) — 이 파일이 띄우고 끈다. 시스템은 tadm이 API로 만든다(DB 직접 쓰기 없음).
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { expect, type Page } from '@playwright/test';
import { MODEL_DEF_HEADER_SPEC } from '../../packages/domain/src/intake';
import { test } from '../fixtures/account-auth';
import { XLSX_MIME } from '../fixtures/model-def-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { acct, apiLogin, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

const SYS = { code: 'ERP', name: '통합ERP' };
let worker: ChildProcess | null = null;
// afterAll은 등록 순서대로 — worker 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · 시스템', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  const adm = await apiLogin(baseURL!, 'tadm');
  if (!(await adm.get(`/api/v1/systems/${SYS.code}`)).ok()) {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS.code, name: SYS.name, dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
    expect(r.status(), await r.text()).toBe(201);
  }
  await adm.dispose();
});
test.beforeEach(() => test.setTimeout(150_000));

type Key = (typeof MODEL_DEF_HEADER_SPEC.keys)[number];
const L = MODEL_DEF_HEADER_SPEC.labels as Readonly<Record<Key, string>>;
/** 여러 시트 통합 문서 — 시트마다 [이름, 행들(1행 = 머리글)] */
async function book(sheets: Array<[string, string[][]]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, aoa] of sheets) {
    const ws = wb.addWorksheet(name);
    for (const a of aoa) ws.addRow(a);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function open(page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
}
const step = (page: Page) => page.locator('#steps [aria-current="step"]');
/** ① 파일 → ② 새 영역 → ③ 검사 · 미리보기 */
async function toPreview(page: Page, file: string, buffer: Buffer, area: string) {
  await page.locator('#xi-file').setInputFiles({ name: file, mimeType: XLSX_MIME, buffer });
  await expect(step(page)).toContainText('가져올 위치');
  await page.locator('#xi-new').fill(area);
  await page.locator('#xi-next').click();
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
}
/** 관계 줄 — FK 컬럼 칸이 꼭 그 값인 줄 */
const relRow = (page: Page, fk: string) => page.locator('#xi-rel tr').filter({ has: page.locator('td', { hasText: new RegExp(`^${fk}$`) }) });

test('[BH-import-excel-015] 읽기 규칙 — ERD · 작성가이드 · 검사 요약(머리글에 테이블 물리명 없음) · 빈 시트는 건너뛰고, 머리글은 양식 이름 · 영문 키 · 별칭(NOT NULL → 필수, ‘NULL 허용 여부’ N → 필수)으로 읽는다', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod');
  const P = 'P4R015';
  // 시트 1 — 양식 이름 머리글, 단 ‘필수’ 열은 별칭 ‘NOT NULL’
  const s1Head = [L.table_name, L.table_logical_name, L.column_name, L.column_logical_name, L.data_type, L.length, L.pk_yn, 'NOT NULL', L.fk_ref_table, L.fk_ref_column];
  const s1 = [
    s1Head,
    [`${P}_DEPT_M`, '부서', 'DEPT_CD', '부서코드', 'VARCHAR2', '10', 'Y', 'Y', '', ''],
    [`${P}_EMP_M`, '사원', 'EMP_NO', '사원번호', 'VARCHAR2', '10', 'Y', 'Y', '', ''],
    [`${P}_EMP_M`, '사원', 'DEPT_CD', '부서코드', 'VARCHAR2', '10', '', 'Y', `${P}_DEPT_M`, 'DEPT_CD'],
    [`${P}_EMP_M`, '사원', 'SUB_DEPT_CD', '보조부서코드', 'VARCHAR2', '10', '', '', `${P}_DEPT_M`, 'DEPT_CD'],
  ];
  // 시트 2 — 영문 키 머리글 + 예전 양식 ‘NULL 허용 여부’(N = 필수)
  const s2 = [
    ['table_name', 'table_logical_name', 'column_name', 'column_logical_name', 'data_type', 'length', 'pk_yn', 'NULL 허용 여부', 'fk_ref_table', 'fk_ref_column'],
    [`${P}_ORD_M`, '주문', 'ORD_NO', '주문번호', 'VARCHAR2', '10', 'Y', 'N', '', ''],
    [`${P}_ORD_M`, '주문', 'DEPT_CD', '부서코드', 'VARCHAR2', '10', '', 'N', `${P}_DEPT_M`, 'DEPT_CD'],
  ];
  const buf = await book([
    ['ERD', [['그림 자리'], [`${P}_ERD_X`, '읽으면 안 되는 행']]],
    ['작성가이드', [['작성 방법', L.column_name], [`${P}_GUIDE_X`, '한 행 = 한 컬럼']]],
    ['검사 요약', [['구분', L.column_name, '건수'], ['오류', 'X_COL', '3']]],
    ['빈 시트', []],
    ['테이블 설계', s1],
    ['주문 설계', s2],
  ]);
  await toPreview(page, 'P4읽기규칙.xlsx', buf, 'P4읽기규칙');
  // 데이터 시트 둘만 읽는다 — 머리글 요약에 그 둘만, 건너뛴 시트는 없다
  await expect(page.locator('#xi-map .mapsum')).toHaveCount(2);
  await expect(page.locator('#xi-map .mapsum[data-sheet="테이블 설계"]')).toContainText('필수 항목');
  await expect(page.locator('#xi-map .mapsum[data-sheet="주문 설계"]')).toBeVisible();
  for (const skip of ['ERD', '작성가이드', '검사 요약', '빈 시트']) await expect(page.locator(`#xi-map .mapsum[data-sheet="${skip}"]`)).toHaveCount(0);
  // 별칭 열은 ‘가져오지 않음’이 아니라 항목으로 읽힌다
  await expect(page.locator('#xi-map')).not.toContainText('‘NOT NULL’');
  await expect(page.locator('#xi-map')).not.toContainText('‘NULL 허용 여부’');
  // 테이블 = 세 데이터 테이블만(건너뛴 시트의 행은 읽지 않음)
  const card = (k: string) => page.locator('#xi-sum > div', { has: page.locator('.k', { hasText: k }) }).locator('.v');
  await expect(card('등록 가능')).toHaveText('3');
  await expect(page.locator('main')).not.toContainText(`${P}_ERD_X`);
  await expect(page.locator('main')).not.toContainText(`${P}_GUIDE_X`);
  // 필수로 읽힌 FK 컬럼 → 관계 선택성 ‘반드시 있다’ / 필수 아님 → ‘없어도 된다’
  await page.locator('#xt-rel').click();
  const emp = relRow(page, 'DEPT_CD→DEPT_CD').filter({ hasText: `${P}_EMP_M` });
  await expect(emp).toContainText('반드시 있다');
  await expect(relRow(page, 'SUB_DEPT_CD→DEPT_CD')).toContainText('없어도 된다');
  await expect(relRow(page, 'DEPT_CD→DEPT_CD').filter({ hasText: `${P}_ORD_M` })).toContainText('반드시 있다');
});

test('[BH-import-excel-017] 읽기 규칙 — 필수 열(테이블 물리명 · 컬럼 물리명 · 컬럼 논리명 · 컬럼 타입)이 없는 시트는 빠진 열마다 오류, 그 시트 행은 읽지 않음', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod');
  const P = 'P4R017';
  const good = [
    [L.table_name, L.table_logical_name, L.column_name, L.column_logical_name, L.data_type, L.length, L.pk_yn],
    [`${P}_OK_M`, '정상', 'OK_ID', '정상아이디', 'NUMBER', '10', 'Y'],
  ];
  // 컬럼 논리명 · 컬럼 타입 열이 없는 시트
  const bad = [
    [L.table_name, L.table_logical_name, L.column_name, L.length, L.pk_yn],
    [`${P}_BAD_M`, '빠짐', 'BAD_ID', '10', 'Y'],
  ];
  await toPreview(page, 'P4필수열.xlsx', await book([['테이블 설계', good], ['빠진 열', bad]]), 'P4필수열');
  const iss = page.locator('#xi-iss');
  for (const col of [L.column_logical_name, L.data_type]) await expect(iss).toContainText(`필수 열 ‘${col}’이 없습니다 — 1행 머리글을 양식대로 두세요`);
  await expect(iss).not.toContainText(`필수 열 ‘${L.table_name}’이 없습니다`);
  await expect(iss).not.toContainText(`필수 열 ‘${L.column_name}’이 없습니다`);
  // 그 시트 행은 읽지 않음 — 그 테이블이 테이블 목록에 없다
  await expect(page.locator('main')).not.toContainText(`${P}_BAD_M`);
});

test('[BH-import-excel-089] ① 파일 — 사전 준비도 띠 ‘사전(공통표준 + 기관): 단어 n(기관 n) · 용어 n(기관 n) · 결재 중인 단어 · 용어 추가 n’, 단어 추가 신청 · 반영에 따라 수가 바뀐다', async ({ page, accountAuth, baseURL }) => {
  const band = page.locator('#xi-dict');
  const nums = async () => {
    await expect(band).toHaveText(/^사전\(공통표준 \+ 기관\): 단어 [\d,]+\(기관 [\d,]+\) · 용어 [\d,]+\(기관 [\d,]+\) · 결재 중인 단어 · 용어 추가 [\d,]+$/);
    const t = (await band.textContent()) ?? '';
    const [words, wordsOrg, terms, termsOrg, pend] = [...t.matchAll(/[\d,]+/g)].map((m) => Number(m[0].replace(/,/g, '')));
    return { words: words!, wordsOrg: wordsOrg!, terms: terms!, termsOrg: termsOrg!, pend: pend! };
  };
  await open(page, accountAuth, 'tmod');
  const n0 = await nums();
  expect(n0.wordsOrg).toBeLessThanOrEqual(n0.words);
  expect(n0.termsOrg).toBeLessThanOrEqual(n0.terms);
  // 단어 추가 신청(결재 중) — 결재 중인 추가 +1, 사용 중 단어 수는 그대로
  await requestDict(baseURL!, '준비도 결재 중', [{ key: 'a', kind: 'word', op: 'add', name: '준비도대기', abbr: 'ZQRDA' }], 'none', 'tmod');
  await page.reload();
  const n1 = await nums();
  expect(n1).toEqual({ ...n0, pend: n0.pend + 1 });
  // 다른 단어 추가를 끝까지 반영 — 단어 · 기관 단어 +1(결재 중 수는 그대로)
  await requestDict(baseURL!, '준비도 반영', [{ key: 'a', kind: 'word', op: 'add', name: '준비도반영', abbr: 'ZQRDB' }], 'done', 'tmod');
  await page.reload();
  expect(await nums()).toEqual({ ...n1, words: n1.words + 1, wordsOrg: n1.wordsOrg + 1 });
});
