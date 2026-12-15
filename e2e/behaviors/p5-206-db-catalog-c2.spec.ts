// DB 카탈로그 C2(T-P5-206) — 탭 ④ 모델 비교 · ⑤ 표준 준수 · 원천 관리 제외 규칙 · 주소 basis · mf · cf. 기대 = 목업 db-catalog.html + docs/impl/trace/behaviors/db-catalog.json 문장.
// - 실제 API · 실제 DB · 실제 collab. 자료는 화면 · API로만 만든다(DB 직접 insert 금지) — 영역은 Admin API, 엔터티는 공동 편집, 확정은 결재 API, 판은 CSV 미리보기 → 저장 API.
// - 목업 RQMS 시드 숫자(56.7% · 17/30, 30.4% · 8.7%)는 목업 자료라 제품 시드에 없다 — 같은 규칙을 이 시험 자료(p5-206-db-catalog-c2-data.ts)의 계산 값으로 확인한다.
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startFixedCollab } from '../fixtures/area-admin-data';
import { acct, apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem } from '../scenarios/support';
import { C2_FILES, SCH, buildModel, type C2Model } from './p5-206-db-catalog-c2-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });
resetScenarioBeforeAll();

const SYS = 'ERP';
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
let collab: CollabHandle | null = null;
let M: C2Model;
let SRC = '';
let SNAP = '';

async function meId(c: APIRequestContext): Promise<string> {
  return (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id;
}
/** 원천(운영 · ERP)을 Admin API로 만들고 판 하나를 CSV로 저장 */
async function buildSnap(adm: APIRequestContext): Promise<{ src: string; snap: string }> {
  const actor = await meId(adm);
  const s = await ok<{ id: string }>(await adm.post(`/api/v1/systems/${SYS}/dbcat/sources`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { env: '운영', schemas: [SCH] } }), '원천 만들기');
  const fd = new FormData();
  for (const f of C2_FILES()) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/csv' }), f.name);
  let pv = await ok<{ id: string; fingerprint: string; status: string }>(await adm.post(`/api/v1/dbcat/sources/${s.id}/previews`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, multipart: fd }), '미리보기');
  for (let i = 0; pv.status === 'reading' && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    pv = await ok(await adm.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
  }
  const saved = await ok<{ snapshot: { id: string } }>(await adm.post(`/api/v1/dbcat/sources/${s.id}/snapshots`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { previewId: pv.id, fingerprint: pv.fingerprint } }), '판 저장');
  return { src: s.id, snap: saved.snapshot.id };
}

test.beforeAll('준비 — collab · ERP · 영역 A(v1 확정 · v2 작업) · 영역 B(확정본 없음) · 원천 · 판', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    if (!(await adm.get(`/api/v1/systems/${SYS}`)).ok()) {
      const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS, name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: SCH } });
      expect(r.status(), `시스템 — ${await r.text()}`).toBe(201);
    }
    const sid = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    M = await buildModel(base(), collab.url, adm, mod, sid, SYS, RUN);
    ({ src: SRC, snap: SNAP } = await buildSnap(adm));
  } finally {
    await adm.dispose();
    await mod.dispose();
  }
});
test.afterAll('collab 끄기', async () => {
  const h = collab;
  collab = null;
  await stopCollab(h);
});

async function open(page: Page, auth: Login, id: string, url: string) {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
const q = (p: Page) => new URL(p.url()).searchParams;
const pane = (p: Page) => p.locator('#dc-pane');
/** 표 행 → 칸 글(앞뒤 공백 뺌) */
const rowsOf = (p: Page, sel: string) => p.locator(`${sel} tbody tr`).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())));
const chips = (p: Page) => pane(p).locator('.chip').allTextContents();
const chip = (p: Page, name: string) => pane(p).locator('.chip').filter({ hasText: new RegExp(`^${name} `) });
const MATCH = (extra = '') => `/db-catalog?system=${SYS}&tab=match${extra}`;
const CONF = (extra = '') => `/db-catalog?system=${SYS}&tab=conform${extra}`;
async function mReady(p: Page) {
  await expect(p.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
}
async function cReady(p: Page) {
  await expect(p.locator('#dc-csum')).toBeVisible({ timeout: 20_000 });
}
/** 화면 단추로 파일을 받는다 — 이름 · 바이트 */
async function download(p: Page, sel: string): Promise<{ name: string; buf: Buffer }> {
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator(sel).click()]);
  return { name: d.suggestedFilename(), buf: await readFile((await d.path())!) };
}
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const EX_LINE = '비교 제외 규칙 — 테이블 *_BAK, *_TMP, TMP_*, *_YYYYMMDD · 시스템 컬럼 REG_DT, REGR_ID, MDFCN_DT, MDFR_ID · 뷰 제외';

/* ───────────── ④ 모델 비교 ───────────── */

test('[MS-db-catalog-7][BH-db-catalog-043][BH-db-catalog-045] 모델 비교(확정본) — 판(최신) · 기준 모델 · 두 내려받기 · 요약(일치율 57.1% · 4/7 · 다름 · 모델에만 · DB에만 · 제외) · 비교 기준 줄 · 업무 영역 표(마지막 줄 영역 미배정)', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH());
  await mReady(page);
  await expect(page.locator('#dc-snap')).toHaveValue(SNAP);
  await expect(page.locator('#dc-snap option').first()).toHaveText(new RegExp(`^${SNAP} · \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} \\(최신\\)$`));
  await expect(page.locator('#dc-basis')).toHaveValue('conf');
  expect(await page.locator('#dc-basis option').allTextContents()).toEqual(['확정본', '작업본']);
  await expect(page.locator('#dc-mcsv')).toHaveText('결과 내려받기');
  await expect(page.locator('#dc-alter')).toHaveText('ALTER 초안 내려받기');
  await expect(page.locator('#dc-mrate')).toHaveText('57.1%');
  const kpi = (await page.locator('#dc-msum .dc-kpi').textContent()) ?? '';
  for (const t of ['일치율', '4/ 7 컬럼 일치', '1다름', '0모델에만', '2DB에만', '제외 컬럼 3 (테이블 1 · 뷰 1)']) expect(kpi).toContain(t);
  await expect(page.locator('#dc-mused')).toHaveText(
    `판 ${SNAP} ↔ ${M.aName} v1 확정본 · 짝 = 물리 테이블명 · 컬럼명(대소문자 무시) · 비교 = 타입 · 길이 · 소수점 · NULL · PK · FK (단위는 모델에 없어 보지 않음)`,
  );
  expect(await page.locator('#dc-areas thead th').allTextContents()).toEqual(['업무 영역', '테이블', '컬럼', '일치', '일치율']);
  expect(await rowsOf(page, '#dc-areas')).toEqual([
    [`${M.aName} v1`, '2', '5', '4', '80.0%'],
    ['영역 미배정 DB에만 있는 테이블', '2', '2', '0', '0.0%'],
  ]);
});

test('[BH-db-catalog-044] 짝 · 항목 비교 — EMP_M.EMP_NM 길이(VARCHAR2(100) ↔ VARCHAR2(200 BYTE)), 단위(BYTE)는 보지 않아 나머지는 일치', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH('&mf=diff'));
  await mReady(page);
  expect(await rowsOf(page, '#dc-mrows')).toEqual([[M.aName, 'EMP_M', 'EMP_NM', '다름', 'VARCHAR2(100)', 'VARCHAR2(200 BYTE)', '길이']]);
  await expect(page.locator('#dc-mrows tbody tr .badge.b-warning')).toHaveText(['다름', '길이']);
  // VARCHAR2(10) ↔ VARCHAR2(10 BYTE) — 단위만 다르면 일치
  await chip(page, '일치').click();
  await expect(chip(page, '일치')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => rowsOf(page, '#dc-mrows')).toContainEqual([M.aName, 'EMP_M', 'DEPT_CD', '일치', 'VARCHAR2(10)', 'VARCHAR2(10 BYTE)', '']);
});

test('[BH-db-catalog-046] 칩 · 찾기 — 거르고 건수 표시 · 주소 mf · mq(새로 고침해도 같은 화면), 맞는 것이 없으면 ‘조건에 맞는 컬럼이 없습니다’ + [필터 지우기]', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH());
  await mReady(page);
  expect(await chips(page)).toEqual(['전체 10', '다름 1', '모델에만 0', 'DB에만 2', '일치 4', '제외 3']);
  await expect(page.locator('#dc-mlh')).toHaveText('10개 · 컬럼 단위');
  await chip(page, 'DB에만').click();
  await expect.poll(() => q(page).get('mf')).toBe('db');
  await expect(chip(page, 'DB에만')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#dc-mlh')).toHaveText('10개 중 2개 · 컬럼 단위');
  expect(await rowsOf(page, '#dc-mrows')).toEqual([
    ['영역 미배정', 'CD_M', 'CD', 'DB에만', '없음', 'VARCHAR2(20 BYTE) NOT NULL PK', ''],
    ['영역 미배정', 'PRJ_M', 'PRJ_ID', 'DB에만', '없음', 'NUMBER(15) NOT NULL PK', ''],
  ]);
  await page.locator('#dc-mq').fill('prj');
  await expect.poll(() => q(page).get('mq')).toBe('prj');
  await expect(page.locator('#dc-mlh')).toHaveText('10개 중 1개 · 컬럼 단위');
  // 새로 고침 · 공유 주소 — 같은 칩 · 찾기로 복원
  await page.reload();
  await mReady(page);
  await expect(page.locator('#dc-mq')).toHaveValue('prj');
  await expect(chip(page, 'DB에만')).toHaveAttribute('aria-pressed', 'true');
  expect((await rowsOf(page, '#dc-mrows')).map((r) => r[1])).toEqual(['PRJ_M']);
  await page.locator('#dc-mq').fill('없는이름');
  await expect(page.locator('#dc-mrows')).toContainText('조건에 맞는 컬럼이 없습니다');
  await page.getByRole('button', { name: '필터 지우기' }).click();
  await expect.poll(() => [q(page).get('mf'), q(page).get('mq')]).toEqual([null, null]);
  await expect(page.locator('#dc-mq')).toHaveValue('');
  await expect(page.locator('#dc-mrows tbody tr')).toHaveCount(10);
});

test('[BH-db-catalog-047] [기준 모델] 작업본 — 다시 계산(주소 basis=work) · 확정본이 없어 뺀 영역 안내는 확정본 기준에서만 · 두 영역 같은 테이블은 앞 영역으로 · 실제 기준 글', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH());
  await mReady(page);
  await expect(page.locator('#dc-msum')).toContainText(`확정본이 없어 뺀 업무 영역: ${M.bName} — [기준 모델]을 작업본으로 바꾸면 함께 비교합니다`);
  await page.locator('#dc-basis').selectOption('work');
  await expect.poll(() => q(page).get('basis')).toBe('work');
  await expect(page.locator('#dc-mrate')).toHaveText('55.6%');
  await expect(page.locator('#dc-mused')).toContainText(`${M.aName} v2 작업본 · ${M.bName} v1 작업본`);
  await expect(page.locator('#dc-msum')).not.toContainText('확정본이 없어 뺀 업무 영역');
  await expect(page.locator('#dc-msum')).toContainText(`같은 물리 테이블이 두 업무 영역에 있어 앞 영역으로 비교: DEPT_M — ‘${M.aName}’로 비교, ‘${M.bName}’ 것은 뺌`);
  expect((await rowsOf(page, '#dc-areas')).map((r) => r[0])).toEqual([`${M.aName} v2`, `${M.bName} v1`, '영역 미배정 DB에만 있는 테이블']);
  // 다른 탭으로 옮기면 주소의 basis가 빠지고, 돌아오면 확정본(목업 urlSync)
  await page.getByRole('tab', { name: '표준 준수' }).click();
  await expect.poll(() => q(page).get('tab')).toBe('conform');
  expect(q(page).get('basis')).toBeNull();
});

test('[MS-db-catalog-8] 모델 비교(작업본 · 다름만) — 주소 basis=work&mf=diff로 열면 같은 화면', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH('&basis=work&mf=diff'));
  await mReady(page);
  await expect(page.locator('#dc-basis')).toHaveValue('work');
  await expect(page.locator('#dc-mrate')).toHaveText('55.6%');
  await expect(chip(page, '다름')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#dc-mlh')).toHaveText('12개 중 1개 · 컬럼 단위');
  expect(await rowsOf(page, '#dc-mrows')).toEqual([[M.aName, 'EMP_M', 'EMP_NM', '다름', 'VARCHAR2(100)', 'VARCHAR2(200 BYTE)', '길이']]);
});

test('[BH-db-catalog-048] 제외 규칙 줄 — 다른 역할은 ‘(Admin이 원천 관리에서 바꿉니다)’, 제외된 것은 구분 ‘제외’ + 사유(시스템 컬럼 · 테이블 패턴 · 뷰), Admin은 [바꾸기] → 원천 관리 패턴 칸', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', MATCH('&mf=ex'));
  await mReady(page);
  await expect(page.locator('#dc-exline')).toHaveText(`${EX_LINE} (Admin이 원천 관리에서 바꿉니다)`);
  await expect(page.locator('#dc-exline .badge')).toHaveCount(0);
  expect(await rowsOf(page, '#dc-mrows')).toEqual([
    [M.aName, 'EMP_M', 'REG_DT', '제외', '없음', 'DATE', '시스템 컬럼'],
    ['영역 미배정', 'EMP_M_BAK', 'EMP_NO', '제외', '없음', 'VARCHAR2(20 BYTE) NOT NULL', '테이블 패턴 *_BAK'],
    ['영역 미배정', 'V_EMP', 'EMP_NO', '제외', '없음', 'VARCHAR2(20 BYTE)', '뷰'],
  ]);
  await open(page, accountAuth, 'tadm', MATCH());
  await mReady(page);
  await expect(page.locator('#dc-exline')).toHaveText(`${EX_LINE} 바꾸기`);
  await page.locator('#dc-exedit').click();
  await expect(page.locator('#sf-ext')).toBeFocused();
  await expect(page.locator('#sf-ext')).toHaveValue('*_BAK, *_TMP, TMP_*, *_YYYYMMDD');
  await expect(page.locator('#sf-exc')).toHaveValue('REG_DT, REGR_ID, MDFCN_DT, MDFR_ID');
  await expect(page.locator('#sf-exv')).toBeChecked();
});

test('[BH-db-catalog-049][BH-db-catalog-050] [결과 내려받기] CSV(BOM) · [ALTER 초안 내려받기] SQL(BOM 없음 · MODIFY · DROP은 주석 · 작업본은 CREATE TABLE) · 토스트', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', MATCH());
  await mReady(page);
  const c = await download(page, '#dc-mcsv');
  expect(c.name).toBe(`neodb-model-db-match-${SNAP}-conf.csv`);
  expect(c.buf.subarray(0, 3).equals(BOM)).toBe(true);
  const lines = c.buf.subarray(3).toString('utf8').split(/\r?\n/);
  expect(lines[0]).toBe('업무 영역,스키마,테이블,컬럼,구분,모델,DB,다른 항목,제외 이유');
  expect(lines.some((l) => l.includes('EMP_M,EMP_NM,다름') && l.includes('길이'))).toBe(true);
  expect(lines.some((l) => l.includes('V_EMP,EMP_NO,제외') && l.endsWith(',뷰'))).toBe(true);
  await expect(toastWith(page, '모델-DB 일치 검증 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다')).toBeVisible();
  const a = await download(page, '#dc-alter');
  expect(a.name).toBe(`neodb-alter-${SNAP}.sql`);
  expect(a.buf.subarray(0, 3).equals(BOM)).toBe(false);
  const sql = a.buf.toString('utf8');
  expect(sql).toContain('실행 전 DBA 검토');
  expect(sql).toMatch(/MODIFY[^\n]*EMP_NM[^\n]*VARCHAR2\(100\)/);
  const drops = sql.split('\n').filter((l) => /DROP/.test(l));
  expect(drops.length).toBeGreaterThan(0);
  for (const l of drops) expect(l.trimStart().startsWith('--'), l).toBe(true);
  await expect(toastWith(page, 'ALTER 초안을 내려받았습니다 — DBA가 검토한 뒤 실행하세요(지우는 문장은 주석)')).toBeVisible();
  // 작업본 기준 — 모델에만 있는 테이블은 CREATE TABLE(PK)
  await page.locator('#dc-basis').selectOption('work');
  await expect(page.locator('#dc-mrate')).toHaveText('55.6%');
  const w = await download(page, '#dc-alter');
  expect(w.buf.toString('utf8')).toMatch(/CREATE TABLE[^\n]*EMP_ADDR_D/);
  const wc = await download(page, '#dc-mcsv');
  expect(wc.name).toBe(`neodb-model-db-match-${SNAP}-work.csv`);
});

/* ───────────── ⑤ 표준 준수 ───────────── */

test('[MS-db-catalog-9][BH-db-catalog-051][BH-db-catalog-052] 표준 준수 — 판 · [결과 내려받기] · 요약(전체 사전 기준 14.3% · 표준 1 / 판정 7 · 그중 공통표준 · 제외 3) · 판정(표준 · 도메인 다름 · 용어 미등록 · 단어 미등록 · 제외)', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', CONF());
  await cReady(page);
  await expect(page.locator('#dc-snap')).toHaveValue(SNAP);
  await expect(page.locator('#dc-ccsv')).toHaveText('결과 내려받기');
  await expect(page.locator('#dc-crate')).toHaveText('14.3%');
  await expect(page.locator('#dc-csum .dc-kpi')).toContainText('전체 사전 기준(공통 + 기관) 표준 1 / 판정 7');
  await expect(page.locator('#dc-ccommon')).toHaveText('그중 공통표준 14.3% 표준 1 / 판정 7');
  await expect(page.locator('#dc-csum .dc-kpi')).toContainText('제외 3');
  await expect(page.locator('#dc-csum')).toContainText('이름이 표준 용어의 영문약어와 같고 타입 · 길이가 그 용어 도메인과 같으면 ‘표준’');
  const R = await rowsOf(page, '#dc-crows');
  expect(R).toContainEqual(['EMP_M', 'EMP_NO', 'VARCHAR2(20 BYTE)', '표준', '직원번호 공통 · VARCHAR2(20)', '코멘트 ‘사원번호’']);
  expect(R).toContainEqual(['EMP_M', 'EMP_NM', 'VARCHAR2(200 BYTE)', '도메인 다름', '직원명 공통 · VARCHAR2(100)', '코멘트 ‘사원명’']);
  expect(R).toContainEqual(['DEPT_M', 'DEPT_NM', 'VARCHAR2(100 BYTE)', '도메인 다름', '부서명 공통 · VARCHAR2(200)', '코멘트 ‘부서명’ 코멘트 일치']);
  expect(R).toContainEqual(['CD_M', 'CD', 'VARCHAR2(20 BYTE)', '용어 미등록', '단어는 모두 표준 — 용어로 신청할 후보', '코멘트 ‘코드’']);
  expect(R).toContainEqual(['PRJ_M', 'PRJ_ID', 'NUMBER(15)', '단어 미등록', '', '없는 단어 PRJ · 코멘트 ‘프로젝트ID’']);
  expect(R).toContainEqual(['EMP_M', 'REG_DT', 'DATE', '제외', '시스템 컬럼', '코멘트 ‘등록일시’']);
  await expect(page.locator('#dc-crows .badge.b-success').filter({ hasText: '코멘트 일치' })).toHaveCount(1);
});

test('[BH-db-catalog-053] 판정 칩 + 건수 · 찾기(테이블 · 컬럼 · 코멘트) — 주소 cf · cq(새로 고침 복원), [결과 내려받기] neodb-db-conform-<판>.csv', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmulti', CONF());
  await cReady(page);
  expect(await chips(page)).toEqual(['전체 10', '표준 1', '도메인 다름 2', '용어 미등록 3', '단어 미등록 1', '제외 3']);
  await chip(page, '용어 미등록').click();
  await expect.poll(() => q(page).get('cf')).toBe('term');
  await expect.poll(async () => (await rowsOf(page, '#dc-crows')).map((r) => `${r[0]}.${r[1]}`)).toEqual(['CD_M.CD', 'DEPT_M.DEPT_CD', 'EMP_M.DEPT_CD']);
  await page.locator('#dc-cq').fill('부서코드');
  await expect.poll(() => q(page).get('cq')).toBe('부서코드');
  await expect(page.locator('#dc-clh')).toHaveText(`10개 중 2개 · 판 ${SNAP} 기준`);
  await page.reload();
  await cReady(page);
  await expect(page.locator('#dc-cq')).toHaveValue('부서코드');
  await expect(chip(page, '용어 미등록')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#dc-crows tbody tr')).toHaveCount(2);
  const c = await download(page, '#dc-ccsv');
  expect(c.name).toBe(`neodb-db-conform-${SNAP}.csv`);
  expect(c.buf.subarray(0, 3).equals(BOM)).toBe(true);
  const text = c.buf.subarray(3).toString('utf8');
  expect(text).toContain('EMP_NO');
  expect(text).toContain('PRJ');
  await expect(toastWith(page, 'DB 표준 준수 진단 결과(CSV)를 내려받았습니다 — 엑셀에서 열 수 있습니다')).toBeVisible();
});

test('[BH-db-catalog-054] 판이 없는 원천 — 모델 비교 · 표준 준수 모두 ‘아직 수집한 판이 없습니다’ + [수집으로]', async ({ page, accountAuth }) => {
  const adm = await apiLogin(base(), 'tadm');
  let qa = '';
  try {
    const r = await adm.post(`/api/v1/systems/${SYS}/dbcat/sources`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': await meId(adm) }, data: { env: '검증', schemas: [SCH] } });
    qa = r.status() === 201 ? ((await r.json()) as { id: string }).id : 'SRC-ERP-QA';
  } finally {
    await adm.dispose();
  }
  for (const tab of ['match', 'conform']) {
    await open(page, accountAuth, 'tmulti', `/db-catalog?system=${SYS}&src=${qa}&tab=${tab}`);
    await expect(pane(page)).toContainText('아직 수집한 판이 없습니다');
    await expect(pane(page)).toContainText('판을 저장하면 모델과 비교하고 DB 기준 표준 준수를 진단할 수 있습니다.');
  }
  await page.getByRole('button', { name: '수집으로' }).click();
  await expect.poll(() => q(page).get('tab')).toBe('collect');
});

/* ───────────── 원천 관리 — 비교 제외 규칙(Admin) ───────────── */

test('[BH-db-catalog-055] 사용 중지 시스템이면 제외 규칙 칸 · 뷰 체크가 흐림', async ({ page, accountAuth }) => {
  const code = 'DCEXOFF';
  const adm = await apiLogin(base(), 'tadm');
  try {
    const actor = await meId(adm);
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name: '제외규칙중지', dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(r.status(), await r.text()).toBe(201);
    await ok(await adm.post(`/api/v1/systems/${code}/dbcat/sources`, { headers: { 'idempotency-key': randomUUID(), 'x-neodb-actor': actor }, data: { env: '운영', schemas: [code] } }), '원천');
    const s = await ok<{ rev: number }>(await adm.get(`/api/v1/systems/${code}`), '시스템');
    await ok(await adm.post(`/api/v1/systems/${code}/stop`, { headers: { 'if-match': String(s.rev), 'x-neodb-actor': actor }, data: {} }), '사용 중지');
  } finally {
    await adm.dispose();
  }
  await open(page, accountAuth, 'tadm', `/db-catalog?system=${code}`);
  await page.getByRole('button', { name: '원천 관리', exact: true }).click();
  for (const id of ['#sf-ext', '#sf-exc', '#sf-exv']) await expect(page.locator(id)).toBeDisabled();
  await expect(page.locator('#pn-dc .banner.warning')).toContainText('사용 중지한 시스템입니다 — 수집 · 원천 변경을 할 수 없습니다');
});

test('[BH-db-catalog-055][BH-db-catalog-048] Admin이 제외 규칙을 바꿔 [저장] — 글자 규칙 폼 오류 · 감사 ‘비교 제외 규칙 변경’(원천 변경 감사 없음) · 토스트 · 비교 다시 계산(기본값과 다름)', async ({ page, accountAuth }) => {
  const adm = await apiLogin(base(), 'tadm');
  const audit = async () => JSON.stringify(await ok<unknown>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(SRC)}`), '감사 로그'));
  try {
    const before = await audit();
    const srcChanges = (s: string) => (s.match(/DB 카탈로그 원천 (등록 · )?변경/g) ?? []).length;
    await open(page, accountAuth, 'tadm', `/db-catalog?system=${SYS}&src=${SRC}`);
    await page.getByRole('button', { name: '원천 관리', exact: true }).click();
    await expect(page.locator('#sf-ext')).toHaveValue('*_BAK, *_TMP, TMP_*, *_YYYYMMDD');
    // 글자 규칙 — 폼 오류 · 저장 안 함
    await page.locator('#sf-ext').fill('*_BAK, 임시-*');
    await page.locator('#sf-save').click();
    await expect(page.locator('#sf-err')).toHaveText('테이블 패턴은 영문 · 숫자 · _ $ # 와 * 만 씁니다 — 임시-*');
    // *_BAK 빼고 뷰 포함으로
    await page.locator('#sf-ext').fill('*_tmp, TMP_*');
    await page.locator('#sf-exv').uncheck();
    await page.locator('#sf-save').click();
    await expect(toastWith(page, '비교 제외 규칙을 바꿨습니다 — 감사 로그에 남았습니다')).toBeVisible();
    await expect(page.locator('#sf-ext')).toHaveCount(0);
    await expect.poll(audit).toContain('DB 카탈로그 비교 제외 규칙 변경');
    const after = await audit();
    expect(after).toContain('테이블 *_TMP, TMP_* · 컬럼 REG_DT, REGR_ID, MDFCN_DT, MDFR_ID · 뷰 포함');
    expect(srcChanges(after)).toBe(srcChanges(before));
    // 비교 다시 계산 — EMP_M_BAK · V_EMP가 DB에만, 제외는 시스템 컬럼 하나, 기본값과 다름
    await page.getByRole('tab', { name: '모델 비교' }).click();
    await mReady(page);
    await expect(page.locator('#dc-exline')).toContainText('비교 제외 규칙 — 테이블 *_TMP, TMP_* · 시스템 컬럼 REG_DT, REGR_ID, MDFCN_DT, MDFR_ID · 뷰 포함 기본값과 다름');
    await expect(page.locator('#dc-exline .badge.b-warning')).toHaveText('기본값과 다름');
    await expect(page.locator('#dc-mrate')).toHaveText('44.4%');
    expect(await chips(page)).toEqual(['전체 10', '다름 1', '모델에만 0', 'DB에만 4', '일치 4', '제외 1']);
  } finally {
    await adm.dispose();
  }
});
