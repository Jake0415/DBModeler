// DB 카탈로그 C3(T-P5-210) — DDL 파일 수집 · DB에만 있는 테이블 → 업무 영역 가져오기 창 · 삭제한 시스템 보관 · 권한 표시 + 설정 [예약 풀기] CAT-9(F-1646).
// 기대 = 목업 db-catalog.html(C3) + docs/impl/trace/behaviors/db-catalog.json · settings.json 문장 · 계약 12-c3-contract §1 ~ §5.
// - 실제 API · 실제 DB · 실제 collab. 자료는 화면 · API로만 만든다(DB 직접 insert 금지) — 모델은 T-P5-206 자료(영역 A 확정 → 작업 · 영역 B 작업),
//   판은 CSV 미리보기 → 저장 API, DDL 판은 화면의 [파일 고르기], 보관 원천은 시스템 삭제 → 영구 삭제 API.
// - 가져온 테이블 보기(‘가져온 테이블 (DB 카탈로그 <판>)’) 생성은 T-P5-214 몫(D-168 §4) — 여기서 보기를 단언하지 않는다.
import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { acct, apiLogin, expect, gotoIdle, ok, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem } from '../scenarios/support';
import { C2_FILES, ENT_A1, SCH, buildModel, putEntities, type C2Model } from './p5-206-db-catalog-c2-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial', timeout: 180_000 });
resetScenarioBeforeAll();

const SYS = 'ERP';
const HRS = 'HRS'; // 담당 밖 시스템(tmodin은 볼 수 있으나 담당이 아님)
const OLD = 'OLDC'; // 영구 삭제해 보관으로 남길 시스템
const OLD_NAME = '구 민원관리';
const RUN = randomUUID().slice(0, 6).toUpperCase();
const base = () => test.info().project.use.baseURL!;
type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
let collab: CollabHandle | null = null;
let M: C2Model;
let REV = ''; // 결재 중 영역(흐린 선택지)
let SRC = '';
let SNAP1 = ''; // CSV 판(옛 판)
let SNAP2 = ''; // DDL 판(최신 — 화면에서 저장)
let HSNAP = '';
let HRS_AREA = '';
let OLD_SRC = '';
let OLD_SNAP = '';
let SID = '';

const DDL = [
  '-- C3 시험 DDL(Oracle)',
  'CREATE TABLE ERP.CD_M (',
  '  CD VARCHAR2(20) NOT NULL,',
  '  CD_NM VARCHAR2(100),',
  '  PRIMARY KEY (CD)',
  ');',
  "COMMENT ON TABLE ERP.CD_M IS '공통코드';",
  'CREATE TABLE GRD_M (',
  '  GRD_CD VARCHAR2(10) PRIMARY KEY,',
  '  GRD_NM VARCHAR2(50)',
  ');',
  "COMMENT ON TABLE GRD_M IS '등급';",
  'CREATE TABLE ERP.EMP_M (EMP_NO VARCHAR2(20) NOT NULL, EMP_NM VARCHAR2(200), DEPT_CD VARCHAR2(10), REG_DT DATE, CONSTRAINT PK_EMP_M PRIMARY KEY (EMP_NO));',
  'CREATE TABLE ERP.DEPT_M (DEPT_CD VARCHAR2(10) NOT NULL, DEPT_NM VARCHAR2(100), CONSTRAINT PK_DEPT_M PRIMARY KEY (DEPT_CD));',
  'CREATE TABLE ERP.EMP_GRD_D (',
  '  EMP_NO VARCHAR2(20) NOT NULL,',
  '  GRD_CD VARCHAR2(10) NOT NULL,',
  '  PRIMARY KEY (EMP_NO, GRD_CD),',
  '  FOREIGN KEY (GRD_CD) REFERENCES GRD_M (GRD_CD),',
  '  FOREIGN KEY (EMP_NO) REFERENCES ERP.EMP_M (EMP_NO)',
  ');',
  "COMMENT ON TABLE ERP.EMP_GRD_D IS '사원등급';",
  'CREATE INDEX IX_EMP_NM ON ERP.EMP_M (EMP_NM);',
  'CREATE SEQUENCE SQ_EMP;',
  'CREATE VIEW ERP.V_EMP AS SELECT EMP_NO FROM ERP.EMP_M;',
  '',
].join('\n');

const hdr = async (c: APIRequestContext) => ({ 'idempotency-key': randomUUID(), 'x-neodb-actor': (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id });
/** 원천을 Admin API로 만들고 CSV 판 하나를 저장 */
async function csvSnap(adm: APIRequestContext, code: string, schemas: string[], files: { name: string; text: string }[]): Promise<{ src: string; snap: string }> {
  const s = await ok<{ id: string }>(await adm.post(`/api/v1/systems/${code}/dbcat/sources`, { headers: await hdr(adm), data: { env: '운영', schemas } }), '원천 만들기');
  return { src: s.id, snap: await saveFiles(adm, s.id, files) };
}
async function saveFiles(c: APIRequestContext, src: string, files: { name: string; text: string }[]): Promise<string> {
  const fd = new FormData();
  for (const f of files) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/plain' }), f.name);
  let pv = await ok<{ id: string; fingerprint: string; status: string }>(await c.post(`/api/v1/dbcat/sources/${src}/previews`, { headers: await hdr(c), multipart: fd }), '미리보기');
  for (let i = 0; pv.status === 'reading' && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    pv = await ok(await c.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
  }
  const saved = await ok<{ snapshot: { id: string } }>(await c.post(`/api/v1/dbcat/sources/${src}/snapshots`, { headers: await hdr(c), data: { previewId: pv.id, fingerprint: pv.fingerprint } }), '판 저장');
  return saved.snapshot.id;
}
async function ensureSystem(adm: APIRequestContext, code: string, name: string, schema: string) {
  if ((await adm.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema } });
  expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
}
const sysRev = async (c: APIRequestContext, code: string) => String((await ok<{ rev: number }>(await c.get(`/api/v1/systems/${code}`), '시스템')).rev);

test.beforeAll('준비 — collab · ERP 영역 A · B · 결재 중 영역 · CSV 판 · HRS 판 · 영구 삭제한 OLDC 원천', async () => {
  test.setTimeout(400_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await apiLogin(base(), 'tadm');
  const mod = await apiLogin(base(), 'tmod');
  try {
    await ensureSystem(adm, SYS, '통합ERP', SCH);
    SID = (await mod.storageState()).cookies.find((c) => c.name === 'neodb_sid')!.value;
    M = await buildModel(base(), collab.url, adm, mod, SID, SYS, RUN);
    // 결재 중 영역 — 가져오기 창의 흐린 선택지(BH-db-catalog-066)
    REV = await mkArea(adm, SYS, { name: `C3결재 ${RUN}` });
    const vs = (await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${REV}/versions`), '버전')).items;
    await putEntities(collab.url, SID, REV, vs.find((x) => x.state === 'edit')!.ver, [{ ...ENT_A1[1]!, phys: 'REVW_M', name: '결재시험' }]);
    await submitArea(mod, REV, `C3 결재 중 ${RUN}`);
    ({ src: SRC, snap: SNAP1 } = await csvSnap(adm, SYS, [SCH], C2_FILES()));
    // 담당 밖 시스템 HRS — 판에 DB에만 있는 테이블 하나
    await ensureSystem(adm, HRS, '인사급여', 'HRS');
    const hf = C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, 'HRS,') }));
    ({ snap: HSNAP } = await csvSnap(adm, HRS, ['HRS'], hf));
    HRS_AREA = await mkArea(adm, HRS, { name: `C3인사 ${RUN}` });
    // 영구 삭제할 시스템 — 원천 · 판을 남기고 삭제 → 영구 삭제(보관 · CAT-9)
    await ensureSystem(adm, OLD, OLD_NAME, OLD);
    const of = C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, `${OLD},`) }));
    ({ src: OLD_SRC, snap: OLD_SNAP } = await csvSnap(adm, OLD, [OLD], of));
    // 삭제한 시스템은 조회(GET)에 없다 — 영구 삭제의 If-Match는 삭제 응답(SystemAdmin)의 rev
    const del = await ok<{ system: { rev: number } }>(await adm.post(`/api/v1/systems/${OLD}/delete`, { headers: { ...(await hdr(adm)), 'if-match': await sysRev(adm, OLD) } }), '시스템 삭제');
    const pr = await adm.post(`/api/v1/systems/${OLD}/purge`, { headers: { ...(await hdr(adm)), 'if-match': String(del.system.rev) }, data: { confirm: true } });
    expect(pr.ok(), `영구 삭제 — ${await pr.text()}`).toBe(true);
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
const rowsOf = (p: Page, sel: string) => p.locator(`${sel} tbody tr`).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())));
const MATCH = (code = SYS, extra = '') => `/db-catalog?system=${code}&tab=match${extra}`;
const box = (p: Page) => p.locator('#dc-dbonly');
const panel = (p: Page) => p.locator('#pn-dc');
async function boxReady(p: Page) {
  await expect(p.locator('#dc-msum')).toBeVisible({ timeout: 20_000 });
  await expect(box(p)).toBeVisible({ timeout: 20_000 });
}
const IMP_HINT = '업무 영역에 추가만 합니다 — 같은 시스템에 같은 물리명이 있으면 건너뜁니다';
const ROLE_NO = '모델로 가져오기는 이 시스템 업무 영역의 편집 권한이 있는 사람(모델러 · 업무 담당자)이 합니다.';
const SCOPE_NO = '담당 시스템이 아니어서 가져올 수 없습니다 — 모델로 가져오기는 담당 시스템의 업무 영역에서만 합니다';
const NOT_LATEST = '최신 판에서만 가져올 수 있습니다 — 판을 최신으로 바꾸세요';
const STALE = '그사이 모델이나 판이 바뀌어 가져올 대상이 달라졌습니다 — 다시 확인한 뒤 누르세요';
const LOST = '응답을 받지 못했습니다 — 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)';
const IN_FLIGHT = '앞서 보낸 가져오기를 아직 처리하고 있습니다 — 잠시 뒤 다시 누르면 같은 요청으로 결과를 확인합니다(두 번 가져오지 않습니다)';

test.describe('① DDL 파일 수집', () => {
  test('[BH-db-catalog-056][BH-db-catalog-060] 수집 탭 DDL 안내 · CSV와 DDL을 함께 고르면 읽지 않음 · 그 밖 확장자 안내', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=collect`);
    await expect(page.locator('#dc-ddlnote')).toHaveText(
      'DDL 파일로도 수집할 수 있습니다 — 추출 SQL을 돌릴 수 없으면 DBA가 준 테이블 정의 파일(.sql · .ddl, CREATE TABLE · 제약 · COMMENT)을 [파일 고르기]로 올리세요. 같은 미리보기 · 판 저장을 거치고, 행 수 · 통계는 비어 있습니다. CSV와 함께 올릴 수는 없습니다.',
    );
    await expect(page.locator('#dc-ddlnote b')).toHaveText('DDL 파일로도 수집할 수 있습니다');
    const sent: string[] = [];
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().includes('/previews')) sent.push(r.url());
    });
    await page.locator('#dc-file').setInputFiles([
      { name: 'tables.csv', mimeType: 'text/csv', buffer: Buffer.from(C2_FILES()[0]!.text) },
      { name: 'catalog.sql', mimeType: 'application/sql', buffer: Buffer.from(DDL) },
    ]);
    await expect(toastWith(page, 'CSV와 DDL 파일을 함께 올릴 수 없습니다 — 한 가지 방식만 고르세요')).toBeVisible();
    await expect(page.locator('#dc-prev')).toHaveCount(0);
    await page.locator('#dc-file').setInputFiles([{ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }]);
    await expect(toastWith(page, 'notes.txt은(는) 올릴 수 없습니다 — CSV · 엑셀(.xlsx) · DDL(.sql · .ddl) 파일만 받습니다')).toBeVisible();
    expect(sent).toEqual([]);
    // 수집을 못 하는 계정(기관 담당자)도 안내는 보이고 [파일 고르기]는 흐림(BH-db-catalog-010과 같음)
    await open(page, auth, 'town', `/db-catalog?system=${SYS}&src=${SRC}&tab=collect`);
    await expect(page.locator('#dc-ddlnote')).toBeVisible();
    await expect(page.locator('#dc-pick')).toHaveAttribute('aria-disabled', 'true');
  });

  test('[BH-db-catalog-058][BH-db-catalog-061][MS-db-catalog-10] .sql 고르기 → 미리보기 배지 ‘DDL 파일’ · 건수 · 경고 → 판 저장(방식 ‘DDL 파일’ · 감사)', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmod', `/db-catalog?system=${SYS}&src=${SRC}&tab=collect`);
    await page.locator('#dc-file').setInputFiles([{ name: 'catalog.sql', mimeType: 'application/sql', buffer: Buffer.from(DDL) }]);
    const prev = page.locator('#dc-prev');
    await expect(prev.locator('#dc-ddlbadge')).toHaveText('DDL 파일', { timeout: 20_000 });
    await expect(prev.locator('h3')).toHaveText('미리보기 — 아직 저장하지 않았습니다 DDL 파일');
    await expect(prev).toContainText('파일: catalog.sql (');
    await expect(prev.locator('.dc-kv')).toContainText('5테이블');
    await expect(prev.locator('.dc-kv')).toContainText(`이전 판(${SNAP1}) 대비`);
    const warn = await prev.textContent();
    for (const w of ['스키마 없는 이름', '이름 없는 제약', 'INDEX', '읽지 않은 문장', '행 수']) expect(warn, `경고 ${w}`).toContain(w);
    await expect(prev).not.toContainText('저장할 수 없습니다');
    await page.getByRole('button', { name: '판으로 저장' }).click();
    await page.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
    await expect(toastWith(page, /^판 .+을\(를\) 저장했습니다/)).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => new URL(page.url()).searchParams.get('tab')).toBe('hist');
    SNAP2 = new URL(page.url()).searchParams.get('snap')!;
    expect(SNAP2).not.toBe(SNAP1);
    const hist = await rowsOf(page, 'table.dc-hist');
    expect(hist[0]!.slice(0, 1)).toEqual([SNAP2]);
    expect(hist[0]![3]).toBe('DDL 파일');
    expect(hist[0]![4]).toBe('catalog.sql');
    expect(hist[1]![3]).toBe('파일');
    const adm = await apiLogin(base(), 'tadm');
    try {
      const ev = JSON.stringify(await ok<unknown>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(SNAP2)}`), '감사'));
      expect(ev).toContain('DB 카탈로그 판 저장');
      expect(ev).toContain('DDL 파일');
    } finally {
      await adm.dispose();
    }
  });
});

test.describe('④ DB에만 있는 테이블 → 업무 영역', () => {
  test('[BH-db-catalog-063][BH-db-catalog-064][MS-db-catalog-12] 상자 — 후보(판 전체 · 뷰 · 모델에 있는 것 뺌), 역할 없으면 고르기 · 버튼 숨김 + 안내', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmod', MATCH());
    await boxReady(page);
    await expect(box(page).locator('h3')).toHaveText('DB에만 있는 테이블 3개 — 모델(어느 업무 영역의 작업본 · 확정본)에도 없는 테이블 · 뷰와 제외 규칙에 걸린 것은 뺌');
    // 후보 = 판 테이블 중 TABLE · 제외 규칙 밖 · 같은 시스템 어느 영역(작업본 · 확정본)에도 없는 물리명 — EMP_M · DEPT_M(영역 A) · V_EMP(뷰)는 빠짐
    expect((await rowsOf(page, '#dc-dbonly')).map((r) => r.slice(1))).toEqual([
      ['CD_M', '공통코드', '2'],
      ['EMP_GRD_D', '사원등급', '2'],
      ['GRD_M', '등급', '2'],
    ]);
    await expect(page.locator('#dc-impwhy')).toHaveText(IMP_HINT);
    await expect(page.locator('#dc-imp')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('#dc-imp')).toHaveAttribute('title', '가져올 테이블을 고르세요');
    // 비교 행 안내 — 가져올 수 있는 줄만
    const cd = (await rowsOf(page, '#dc-mrows')).find((r) => r[1] === 'CD_M')!;
    expect(cd[6]).toBe('위 ‘DB에만 있는 테이블’에서 모델로 가져올 수 있음');
    // 기준 모델을 작업본으로 바꿔도 후보는 같다(판 전체로 정함)
    await page.locator('#dc-basis').selectOption('work');
    await expect(page.locator('#dc-mused')).toContainText('작업본');
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 3개');
    for (const id of ['town', 'tadm']) {
      await open(page, auth, id, MATCH());
      await boxReady(page);
      await expect(box(page).locator('input[type=checkbox]')).toHaveCount(0);
      await expect(page.locator('#dc-imp')).toHaveCount(0);
      await expect(page.locator('#dc-improle')).toHaveText(ROLE_NO);
    }
    // 서버도 막는다(403)
    const own = await apiLogin(base(), 'town');
    try {
      const r = await own.post(`/api/v1/dbcat/snapshots/${SNAP2}/import-preview`, { headers: await hdr(own), data: { areaId: M.b, tables: ['ERP.CD_M'] } });
      expect([r.status(), ((await r.json()) as { code: string }).code]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN']);
    } finally {
      await own.dispose();
    }
  });

  test('[BH-db-catalog-065] 흐림 + 이유 — 담당 밖 시스템 · 최신 판이 아님(서버 403 · 409)', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmodin', MATCH(HRS));
    await boxReady(page);
    await expect(page.locator('#dc-impwhy')).toHaveText(SCOPE_NO);
    await expect(box(page).locator('input[type=checkbox]').first()).toBeDisabled();
    await expect(page.locator('#dc-imp')).toHaveAttribute('aria-disabled', 'true');
    // 서버도 미리보기 · 실행 모두 담당 범위로 막는다 — 같은 시스템(HRS)의 유효한 영역을 대상으로, 이유는 화면 문구와 같다(C3 §1 · §7, TP5210-06)
    const mi = await apiLogin(base(), 'tmodin');
    try {
      const body = { areaId: HRS_AREA, tables: ['HRS.CD_M'] };
      const pv = await mi.post(`/api/v1/dbcat/snapshots/${HSNAP}/import-preview`, { headers: await hdr(mi), data: body });
      const run = await mi.post(`/api/v1/dbcat/snapshots/${HSNAP}/import`, { headers: await hdr(mi), data: { ...body, sig: 'x', rev: 0 } });
      for (const r of [pv, run]) {
        const j = (await r.json()) as { code: string; detail?: { why?: string } };
        expect([r.status(), j.code, j.detail?.why]).toEqual([403, 'DBCAT_IMPORT_FORBIDDEN', SCOPE_NO]);
      }
    } finally {
      await mi.dispose();
    }
    // 옛 판(CSV) — 최신 판에서만
    await open(page, auth, 'tmod', MATCH(SYS, `&snap=${SNAP1}`));
    await boxReady(page);
    await expect(page.locator('#dc-impwhy')).toHaveText(NOT_LATEST);
    await expect(box(page).locator('input[type=checkbox]').first()).toBeDisabled();
    const mod = await apiLogin(base(), 'tmod');
    try {
      const r = await mod.post(`/api/v1/dbcat/snapshots/${SNAP1}/import-preview`, { headers: await hdr(mod), data: { areaId: M.b, tables: ['ERP.CD_M'] } });
      expect([r.status(), ((await r.json()) as { code: string }).code]).toEqual([409, 'DBCAT_SNAPSHOT_NOT_LATEST']);
      // 판의 시스템과 다른 시스템 영역 → 422 DBCAT_AREA_MISMATCH
      const x = await mod.post(`/api/v1/dbcat/snapshots/${SNAP2}/import-preview`, { headers: await hdr(mod), data: { areaId: HRS_AREA, tables: ['ERP.CD_M'] } });
      expect([x.status(), ((await x.json()) as { code: string }).code]).toEqual([422, 'DBCAT_AREA_MISMATCH']);
    } finally {
      await mod.dispose();
    }
  });

  test('[BH-db-catalog-066][BH-db-catalog-067][BH-db-catalog-069][MS-db-catalog-11] 창 — 대상 영역(흐린 선택지) · 서버 판정 · 건수, 미리보기 뒤 모델이 바뀌면 409 STALE + 다시 계산(건너뜀)', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmod', MATCH());
    await boxReady(page);
    for (const t of ['CD_M', 'GRD_M', 'EMP_GRD_D']) await box(page).getByRole('checkbox', { name: `${t} 고르기` }).check();
    await expect(page.locator('#dc-imp')).toHaveText('모델로 가져오기 (3)');
    await page.locator('#dc-imp').click();
    await expect(panel(page)).toHaveClass(/open/);
    await expect(panel(page).locator('h2')).toHaveText('모델로 가져오기');
    await expect(panel(page).locator('.rp-head .caption')).toHaveText(`판 ${SNAP2} · 고른 테이블 3개 · DDL 가져오기와 같은 규칙(추가만)`);
    // 영역 목록을 받기 전(‘업무 영역 없음’ 한 줄)에 읽지 않는다 — evaluateAll은 다시 시도하지 않는다
    await expect(page.locator('#im-area option', { hasText: M.aName })).toHaveCount(1);
    const opts = await page.locator('#im-area option').evaluateAll((os) => os.map((o) => [(o.textContent ?? '').trim(), (o as HTMLOptionElement).disabled]));
    expect(opts).toContainEqual([`${M.aName} v2`, false]);
    expect(opts).toContainEqual([`${M.bName} v1`, false]);
    expect(opts.find((o) => String(o[0]).startsWith(`C3결재 ${RUN}`))).toEqual([`C3결재 ${RUN} v1 — 결재 중에는 바꿀 수 없습니다 — 신청을 회수한 뒤 하세요`, true]);
    await page.locator('#im-area').selectOption(M.b);
    await expect(page.locator('#im-counts')).toHaveText(/^3추가0건너뜀0뺌1관계관계 없는 FK 후보 1$/, { timeout: 20_000 });
    expect(await rowsOf(page, '#im-rows')).toEqual([
      ['CD_M', '공통코드', '2', '추가'],
      ['EMP_GRD_D', '사원등급', '2', '추가'],
      ['GRD_M', '등급', '2', '추가'],
    ]);
    await expect(panel(page).locator('.dc-list li')).toHaveCount(3);
    await expect(page.locator('#im-go')).toHaveText('가져오기 (3)');
    // 영역을 바꾸면 다시 계산
    await page.locator('#im-area').selectOption(M.a);
    await expect(page.locator('#im-counts')).toContainText('3추가', { timeout: 20_000 });
    await page.locator('#im-area').selectOption(M.b);
    await expect(page.locator('#im-counts')).toContainText('3추가', { timeout: 20_000 });
    // 미리보기 뒤 영역 A 작업본에 CD_M이 생김 → 실행은 409 STALE, 창은 다시 계산해 CD_M을 건너뜀으로
    const mod = await apiLogin(base(), 'tmod');
    try {
      const v = (await ok<{ items: Array<{ ver: number; state: string }> }>(await mod.get(`/api/v1/areas/${M.a}/versions`), '버전')).items.find((x) => x.state === 'edit')!.ver;
      await putEntities(collab!.url, SID, M.a, v, [{ ...ENT_A1[1]!, phys: 'CD_M', name: '코드(먼저 넣음)' }]);
    } finally {
      await mod.dispose();
    }
    await page.locator('#im-go').click();
    await page.getByRole('dialog', { name: '모델로 가져오기' }).getByRole('button', { name: '가져오기' }).click();
    await expect(page.locator('#im-err')).toHaveText(STALE, { timeout: 20_000 });
    await expect(toastWith(page, STALE)).toBeVisible();
    await expect(page.locator('#im-counts')).toHaveText(/^2추가1건너뜀0뺌1관계/, { timeout: 20_000 });
    const rows = await rowsOf(page, '#im-rows');
    expect(rows[0]).toEqual(['CD_M', '공통코드', '2', `건너뜀 같은 물리명이 업무 영역 ‘${M.aName}’에 있습니다`]);
    await expect(page.locator('#im-go')).toHaveText('가져오기 (2)');
  });

  test('[BH-db-catalog-068][RV-R05] 가져오기 — 응답 유실 뒤 같은 키 재시도(한 번만 씀) · 처리 중 409도 계획 유지(TP5210-08) → 완료 화면 · 알림 · 이력 · 감사', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tmod', MATCH());
    await boxReady(page);
    // CD_M은 이제 영역 A에 있어 후보가 아니다(DB에만 2개)
    await expect(box(page).locator('h3')).toContainText('DB에만 있는 테이블 2개');
    for (const t of ['GRD_M', 'EMP_GRD_D']) await box(page).getByRole('checkbox', { name: `${t} 고르기` }).check();
    await page.locator('#dc-imp').click();
    await page.locator('#im-area').selectOption(M.b);
    await expect(page.locator('#im-counts')).toHaveText(/^2추가0건너뜀0뺌1관계관계 없는 FK 후보 1$/, { timeout: 20_000 });
    // 첫 실행: 서버는 처리하지만 응답을 잃음(네트워크 끊김) → 같은 Idempotency-Key로 다시 보내 결과만 받는다
    // 두 번째 재전송은 ‘앞 요청 처리 중’(409 CONFLICT_DUPLICATE · idempotency_in_progress) 흉내 — 서버로 보내지 않음(계약 §1, TP5210-08)
    const keys: string[] = [];
    const bodies: string[] = [];
    let n = 0;
    await page.route('**/api/v1/dbcat/snapshots/*/import', async (route) => {
      keys.push(route.request().headers()['idempotency-key'] ?? '');
      bodies.push(route.request().postData() ?? '');
      n++;
      if (n === 2) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: 'CONFLICT_DUPLICATE', message: '같은 요청을 처리하고 있습니다', detail: { reason: 'idempotency_in_progress' } }) });
      const res = await route.fetch();
      if (n === 1) {
        expect(res.status()).toBe(201);
        return route.abort('connectionreset');
      }
      return route.fulfill({ response: res });
    });
    await page.locator('#im-go').click();
    await page.getByRole('dialog', { name: '모델로 가져오기' }).getByRole('button', { name: '가져오기' }).click();
    await expect(page.locator('#im-err')).toHaveText(LOST, { timeout: 20_000 });
    await page.locator('#im-go').click();
    await page.getByRole('dialog', { name: '모델로 가져오기' }).getByRole('button', { name: '가져오기' }).click();
    await expect(page.locator('#im-err')).toHaveText(IN_FLIGHT, { timeout: 20_000 });
    // 계획을 막지 않는다 — 같은 계획 · 같은 키로 다시 누를 수 있다
    await expect(page.locator('#im-go')).not.toHaveAttribute('aria-disabled', 'true');
    await page.locator('#im-go').click();
    await page.getByRole('dialog', { name: '모델로 가져오기' }).getByRole('button', { name: '가져오기' }).click();
    await expect(page.locator('#im-done-t')).toHaveText(`가져왔습니다 — ${M.bName} v1 작업 중`, { timeout: 30_000 });
    expect(keys).toHaveLength(3);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(bodies[1]).toBe(bodies[0]);
    expect(bodies[2]).toBe(bodies[0]);
    await expect(toastWith(page, `테이블 2개를 ‘${M.bName}’에 가져왔습니다 — 감사 로그에 남았습니다`)).toBeVisible();
    const lis = await panel(page).locator('.dc-list li').allTextContents();
    expect(lis[0]).toBe('테이블 2개 추가 · 관계 1');
    expect(lis.at(-1)).toBe('모델 비교는 기준이 확정본이면 확정할 때까지 ‘DB에만’으로 남습니다 — [기준 모델]을 작업본으로 바꾸면 바로 보입니다.');
    await expect(panel(page)).toContainText('다음 순서: 모델 등록 ✓ → 표준 입히기 → 남은 용어 → 검증 · 신청');
    await expect(page.locator('#im-std')).toHaveAttribute('href', new RegExp(`^/standardize\\?area=${M.b}&from=import&imp=`));
    await expect(page.locator('#im-model')).toHaveAttribute('href', `/model?area=${M.b}`);
    await expect(page.locator('#im-hist')).toHaveAttribute('href', `/import?area=${M.b}`);
    const mod = await apiLogin(base(), 'tmod');
    const adm = await apiLogin(base(), 'tadm');
    try {
      // 가져오기 이력은 한 건(같은 키 재시도로 두 번 쓰지 않음) — 출처 dbcat · 파일 ‘DB 카탈로그 <판>’
      const h = await ok<{ items: Array<{ kind: string; fileName: string }> }>(await mod.get(`/api/v1/areas/${M.b}/model-imports`), '가져오기 이력');
      expect(h.items.filter((x) => x.kind === 'dbcat').map((x) => x.fileName)).toEqual([`DB 카탈로그 ${SNAP2}`]);
      // 작업본 비교에 두 테이블이 영역 B로 잡힌다
      const m = await ok<{ tables: Array<{ t: string; area: string | null }> }>(await mod.get(`/api/v1/dbcat/snapshots/${SNAP2}/match?basis=work`), '비교');
      expect(m.tables.filter((t) => ['GRD_M', 'EMP_GRD_D'].includes(t.t)).map((t) => t.area)).toEqual([M.b, M.b]);
      const ev = JSON.stringify(await ok<unknown>(await adm.get(`/api/v1/audit/events?q=${encodeURIComponent(M.bName)}`), '감사'));
      expect(ev).toContain('DB 카탈로그에서 모델로 가져오기');
      expect(ev).toContain(`${SNAP2}(${SRC}) → ${M.bName} v1 작업 중 · 테이블 2 · 건너뜀 0 · 뺌 0 · 관계 1`);
    } finally {
      await mod.dispose();
      await adm.dispose();
    }
  });
});

test.describe('보관 · 권한 표시', () => {
  test('[BH-db-catalog-070] 머리 [삭제한 시스템 보관] — Admin · 감리만', async ({ page, accountAuth: auth }) => {
    for (const id of ['tadm', 'taud']) {
      await open(page, auth, id, `/db-catalog?system=${SYS}`);
      await expect(page.locator('#dc-arch')).toHaveText('삭제한 시스템 보관');
      await expect(page.locator('#dc-arch')).toHaveAttribute('href', '/db-catalog?archive=1');
    }
    for (const id of ['tmod', 'town']) {
      await open(page, auth, id, `/db-catalog?system=${SYS}`);
      await expect(page.locator('#dc-sys')).toBeVisible();
      await expect(page.locator('#dc-arch')).toHaveCount(0);
    }
  });

  test('[BH-db-catalog-071][MS-db-catalog-13] 보관 화면 — 제목 · 배지 · 원천 · 안내 띠 · 탭 2개 · 판 · 테이블 상세(읽기 전용)', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', `/db-catalog?system=${SYS}`);
    await page.locator('#dc-arch').click();
    await expect(page.locator('h1')).toHaveText('DB 카탈로그 보관');
    await expect(page.locator('#dc-arch')).toHaveCount(0);
    await expect(page.locator('#dc-sys')).toHaveText('삭제한 시스템 보관 · 읽기 전용');
    await expect(page.locator('#dc-src option', { hasText: `${OLD_NAME}(${OLD})` })).toHaveText(`${OLD_NAME}(${OLD}) · 운영 · ${OLD}`);
    await page.locator('#dc-src').selectOption(OLD_SRC);
    await expect(page.locator('#dc-archw')).toHaveText(
      new RegExp(`^영구 삭제한 시스템 ‘${OLD_NAME}’\\(${OLD}\\)의 카탈로그입니다 — \\d{4}-\\d{2}-\\d{2} 영구 삭제\\. 읽기 전용 보관입니다 — 판 저장 · 모델 비교 · 원천 변경은 할 수 없습니다\\. 이 원천이 남아 있어 그 시스템 코드는 다시 쓸 수 없습니다\\(CAT-9\\)\\.$`),
    );
    expect(await page.locator('#dc-tabs [role=tab]').allTextContents()).toEqual(['수집 이력 1', '테이블 · 컬럼']);
    await expect(page.locator('#dc-srcmgr')).toHaveCount(0);
    await expect(page.locator('#dc-back')).toHaveText('DB 카탈로그로');
    expect(new URL(page.url()).searchParams.get('archive')).toBe('1');
    const hist = await rowsOf(page, 'table.dc-hist');
    expect(hist.map((r) => r[0])).toEqual([OLD_SNAP]);
    await expect(page.locator('.listhead')).toContainText('보관(읽기 전용)');
    await page.locator(`[data-view="${OLD_SNAP}"]`).click();
    await expect(page.locator('#dt-tables')).toHaveAttribute('aria-selected', 'true');
    await page.locator('tr[data-t]').filter({ hasText: 'CD_M' }).first().click();
    await expect(panel(page)).toHaveClass(/open/);
    await expect(panel(page)).toContainText('CD');
    await open(page, auth, 'taud', '/db-catalog?archive=1');
    await expect(page.locator('h1')).toHaveText('DB 카탈로그 보관');
    await expect(page.locator('#dc-src option', { hasText: `${OLD_NAME}(${OLD})` })).toHaveCount(1);
  });

  test('[BH-db-catalog-072][MS-db-catalog-14] 보관 — Admin · 감리가 아니면 안내만(서버 403)', async ({ page, accountAuth: auth }) => {
    for (const id of ['tmod', 'tmulti']) {
      await open(page, auth, id, '/db-catalog?archive=1');
      await expect(page.locator('#dc-gate .et')).toHaveText('삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다');
      await expect(page.locator('#dc-gate')).toContainText('영구 삭제한 시스템의 수집 원천 · 판은 지우지 않고 보관합니다(CAT-9). 필요하면 Admin에게 요청하세요.');
      await expect(page.locator('#dc-gate-back')).toHaveText('DB 카탈로그로');
      await expect(page.locator('#dc-src')).toHaveCount(0);
      await expect(page.locator('#dc-tabs')).toHaveCount(0);
    }
    const mod = await apiLogin(base(), 'tmod');
    try {
      const r = await mod.get('/api/v1/dbcat/archive/sources');
      expect([r.status(), ((await r.json()) as { code: string }).code]).toEqual([403, 'DBCAT_ARCHIVE_FORBIDDEN']);
    } finally {
      await mod.dispose();
    }
  });

  test('[BH-settings-154] 설정 [예약 풀기] — 그 코드의 DB 카탈로그 원천이 남아 있으면 실제 서버 409로 풀지 않고 이유', async ({ page, accountAuth: auth }) => {
    await open(page, auth, 'tadm', '/settings#sys');
    await expect(page.locator('#resv-list .badge', { hasText: OLD })).toHaveCount(1, { timeout: 20_000 });
    const sent: number[] = [];
    page.on('response', (r) => {
      if (r.request().method() === 'DELETE' && r.url().endsWith(`/system-codes/reserved/${OLD}`)) sent.push(r.status());
    });
    await page.getByRole('button', { name: `코드 ${OLD} 예약 풀기` }).click();
    await page.getByRole('dialog', { name: `코드 ${OLD} 예약 풀기` }).getByRole('button', { name: '예약 풀기' }).click();
    await expect(toastWith(page, /^이 코드의 DB 카탈로그 원천( \d+개)?이 남아 있습니다 — 영구 삭제한 시스템의 카탈로그는 보관하므로 이 코드는 다시 쓸 수 없습니다×?$/)).toBeVisible({ timeout: 20_000 });
    expect(sent).toEqual([409]);
    await expect(page.locator('#resv-list .badge', { hasText: OLD })).toHaveCount(1);
  });
});
