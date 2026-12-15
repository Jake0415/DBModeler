// T-P5-106 — 다른 화면에서 P5로 끌려온 엑셀 정의서 가져오기 행(단위만 · 시험 없음) E2E:
//   BH-import-excel-002 · 027 · 039 · 051 · 053 · 054 · 064 · 065.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/import-excel.json 행 문장 + docs/ux/mockups/import-excel.html
//   337(PK 없음 경고 ‘<물리명>에 PK가 없습니다’) · 464 ~ 465(문제 탭 [행 보기] · ‘접기’, Z-10) · 466 ~ 474(테이블 탭 점검 배지 — W-3 · WC-07 ‘건너뜀 — 이미 있음’,
//   기존 부모를 잇는 정상 테이블은 ‘기존 부모 참조(연결)’ 하나만) · 164 · 799 ~ 808(‘검사 요약’ 시트 건너뜀 · ‘<원본>_검사결과.xlsx’ 내려받기 · 토스트).
// - 행 문장과 지금 목업이 다른 곳은 목업을 따른다: 054 ‘이미 있음 — 추가 안 함’(빨강) → 목업 W-3 · WC-07 ‘건너뜀 — 이미 있음’(p4-109-import-excel.spec.ts와 같음).
// - 실제 브라우저 · 실제 API · 실제 읽기 작업(worker). 자료는 파일 → 화면 · API로만(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
// - 027 ‘다른 영역 참조’ 갈래는 확정본이 있는 다른 영역이 필요하다 — collab을 띄워 작업본을 공동 편집으로 채우고(모델 검증 막는 항목을 피하려고 정의 · 예외 사유),
//   API로 확정 신청 · 승인(준비 단계)한다(model-g6f08.spec.ts와 같은 방식 — DB 직접 쓰기 없음).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { MODEL_DEF_HEADER_SPEC } from '../../packages/domain/src/intake';
import { test } from '../fixtures/account-auth';
import { addEntity, addView, transactAtomic } from '../../packages/model-doc/src/index';
import { confirmArea, importArea, mkArea, startFixedCollab } from '../fixtures/area-admin-data';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { acct } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ timeout: 180_000 });

const SYS = { code: 'ERP', name: '통합ERP' };
const RUN = randomUUID().slice(0, 4).toUpperCase();
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
let mod: APIRequestContext | null = null;
let BASEURL = '';

test.afterAll('worker · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  await mod?.dispose();
  mod = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

test.beforeAll('읽기 worker · collab · 시스템 ERP', async ({ baseURL }) => {
  test.setTimeout(300_000);
  BASEURL = baseURL!;
  worker = await startImportWorker();
  collab = await startFixedCollab();
  const adm = await apiAs(baseURL!, 'tadm');
  try {
    if (!(await adm.get(`/api/v1/systems/${SYS.code}`)).ok()) {
      const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code: SYS.code, name: SYS.name, dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
      expect(r.status(), `시스템 — ${await r.text()}`).toBe(201);
    }
  } finally {
    await adm.dispose();
  }
  mod = await apiAs(baseURL!, 'tmod');
});

const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
const PK = { length: '10', pk_yn: 'Y', required: 'Y' };
const step = (page: Page) => page.locator('#steps [aria-current="step"]');
const tab = (page: Page, k: string) => page.locator(`#xt-${k}`);
// 물리명 칸(첫 칸)으로만 찾는다(p4-109-import-excel.spec.ts와 같은 이유)
const tblRow = (page: Page, phys: string) => page.locator('#xi-tbl tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${phys}$`) }) });

async function openImport(page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, q = ''): Promise<void> {
  await auth.login(acct('tmod'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(`/import-excel?system=${SYS.code}${q}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
}
async function put(page: Page, name: string, buffer: Buffer): Promise<void> {
  await page.locator('#xi-file').setInputFiles({ name, mimeType: XLSX_MIME, buffer });
  await expect(step(page)).toContainText('가져올 위치');
}
/** 내려받은 xlsx → 시트마다 [이름, 행(글자 — 시트 폭까지 빈 칸 '')] (exceljs로 읽는다 — 화면 코드와 다른 읽기 도구) */
async function sheetsOf(buf: Buffer): Promise<Array<{ name: string; rows: string[][] }>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const w = ws.columnCount;
    const rows: string[][] = [];
    ws.eachRow({ includeEmpty: true }, (r) => {
      rows.push(Array.from({ length: w }, (_, i) => { const v = r.getCell(i + 1).value; return v === null || v === undefined ? '' : String(v); }));
    });
    return { name: ws.name, rows };
  });
}
async function toPreview(page: Page): Promise<void> {
  const sawReading = page.locator('#xi-foot', { hasText: '읽는 중…' }).waitFor({ timeout: 30_000 });
  await page.locator('#xi-next').click();
  await sawReading;
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
}

test('[BH-import-excel-002] 머리 ‘가져올 형식’ — ‘모델 엑셀(정의서)’가 눌린 상태 · [DDL] → /import(들어온 영역이 있으면 ?area= 유지)', async ({ page, accountAuth }) => {
  const area = await importArea(mod!, SYS.code, `P106형식${RUN}`, [col(`P106F${RUN}_A_M`, '형식가', 'A_ID', '형식아이디', 'VARCHAR2', PK)]);
  await openImport(page, accountAuth, `&area=${area}`);
  const seg = page.getByRole('group', { name: '가져올 형식' });
  await expect(seg.getByRole('button', { name: '모델 엑셀(정의서)' })).toHaveAttribute('aria-pressed', 'true');
  await expect(seg.getByRole('button', { name: 'DDL' })).toHaveAttribute('aria-pressed', 'false');
  await seg.getByRole('button', { name: 'DDL' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/import');
  expect(new URL(page.url()).searchParams.get('area')).toBe(area);
  // 들어온 영역이 없으면 ?area= 없이
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await page.getByRole('group', { name: '가져올 형식' }).getByRole('button', { name: 'DDL' }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/import');
  expect(new URL(page.url()).search).toBe('');
});

/** 다른 영역(확정본) — 부모 테이블 `${O}_DEPT_M`. 작업본은 지금 로그인 세션으로 공동 편집에 쓰고 API로 확정한다(DB 직접 쓰기 없음) */
async function otherConfirmedArea(page: Page, O: string, name: string): Promise<void> {
  const adm = await apiAs(BASEURL, 'tadm');
  const other = await mkArea(adm, SYS.code, { name }).finally(() => adm.dispose());
  const vs = (await (await mod!.get(`/api/v1/areas/${other}/versions`)).json()) as { items: Array<{ ver: number; state: string }> };
  const ver = vs.items.find((x) => x.state === 'edit')!.ver;
  const c = await CollabClient.open({ url: collab!.url, name: `model:${other}:${ver}`, sid: await sidOf(page.context()) });
  const eid = `e-${O.toLowerCase()}`;
  try {
    transactAtomic(c.doc, (w) => {
      addEntity(w, { id: eid, name: '다른부서', phys: `${O}_DEPT_M`, desc: '다른 영역 부서 정의', attrs: [{ id: `a-${O.toLowerCase()}`, name: '부서코드', phys: 'DEPT_CD', type: 'V', len: 10, scale: null, pk: true, nn: true, dom: null, desc: '부서 코드 설명', s: 'ex', exReason: 'P106 시험 예외' }] });
      addView(w, { id: 'all', name: '전체', pos: [{ entity: eid, x: 160, y: 320 }] });
    });
    await waitUntil(() => c.acked > 0, 20_000, '다른 영역 작업본 저장 ACK');
  } finally {
    c.destroy();
  }
  await confirmArea(BASEURL, mod!, other, `P106 다른 영역 확정 ${name}`);
}

test('[BH-import-excel-027] ② [다음: 검사 · 미리보기] — 고른 위치 기준으로 검사해 ③ ‘문제’ 탭으로 열고, 오류 없이 다른 영역 참조가 있으면 ‘관계’ 탭으로', async ({ page, accountAuth }) => {
  test.setTimeout(300_000);
  const O = `P106O${RUN}`, N = `P106N${RUN}`;
  await openImport(page, accountAuth);
  await otherConfirmedArea(page, O, `P106다른${RUN}`);
  // 1) 다른 영역 참조 없음 — 새 영역 · 문제 탭
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106기본${RUN}.xlsx`, await defXlsx([col(`${N}_A_M`, '기본가', 'A_ID', '기본아이디', 'VARCHAR2', PK)]));
  await page.locator('#xi-new').fill(`P106기본${RUN}`);
  await toPreview(page);
  await expect(page.locator('#xi-dst-line')).toHaveText(`P106기본${RUN}.xlsx → 새 업무 영역 ‘P106기본${RUN}’`);
  await expect(tab(page, 'iss')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#xp-iss')).toBeVisible();
  // 2) 오류 없이 다른 영역 테이블을 부모로 참조 — 관계 탭
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106참조${RUN}.xlsx`, await defXlsx([
    col(`${N}_EMP_M`, '참조사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK),
    col(`${N}_EMP_M`, '참조사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${O}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
  ]));
  await page.locator('#xi-new').fill(`P106참조${RUN}`);
  await toPreview(page);
  await expect(tab(page, 'rel')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#xp-rel')).toBeVisible();
  await expect(page.locator('#xi-rel')).toContainText(`${O}_DEPT_M`);
  // 다른 영역 참조 수 · 만들 관계 수(목업 449 others · 455 [다른 영역 참조 n — 고르기] · made) — 부모를 찾은 참조는 기본 ‘참조로 가져오기’
  await expect(page.locator('#xi-go-rel')).toHaveText('다른 영역 참조 1 — 고르기');
  expect((await cardsOf(page)).find((x) => x[0] === '만들 관계'), '만들 관계').toEqual(['만들 관계', '1', '']);
  // 가져오기 → 완료 목록 ‘만든 관계 1’(정확한 수 — 10 등은 실패). ‘다른 영역 참조 엔터티 1’ 줄은 아래 073 시험
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — P106참조${RUN} v1 작업 중`, { timeout: 30_000 });
  await expect(page.locator('#xi-done .xi-card ul.xi-ul > li').first()).toHaveText(/^새 업무 영역 · 테이블 1개 추가 · 만든 관계 1( · |$)/);
});

test('[BH-import-excel-073] 완료 목록 · 다른 영역 참조 엔터티 수 — ‘… · 만든 관계 1 · 다른 영역 참조 엔터티 1 · ‘가져온 테이블’ 보기’', async ({ page, accountAuth }) => {
  test.setTimeout(300_000);
  const O = `P106Q${RUN}`, N = `P106R${RUN}`;
  await openImport(page, accountAuth);
  await otherConfirmedArea(page, O, `P106다른참조${RUN}`);
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106참조수${RUN}.xlsx`, await defXlsx([
    col(`${N}_EMP_M`, '참조수사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK),
    col(`${N}_EMP_M`, '참조수사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${O}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
  ]));
  await page.locator('#xi-new').fill(`P106참조수${RUN}`);
  await toPreview(page);
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — P106참조수${RUN} v1 작업 중`, { timeout: 30_000 });
  await expect(page.locator('#xi-done .xi-card ul.xi-ul > li').first()).toHaveText('새 업무 영역 · 테이블 1개 추가 · 만든 관계 1 · 다른 영역 참조 엔터티 1 · ‘가져온 테이블’ 보기');
});

test('[BH-import-excel-073] 완료 목록 · FK 후보 — 참조 테이블이 어디에도 없으면 관계 0 · ‘관계 없는 FK 후보 컬럼 1개’(노랑) · 경고 1', async ({ page, accountAuth }) => {
  const P = `P106F${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106후보${RUN}.xlsx`, await defXlsx([
    col(`${P}_EMP_M`, '후보사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK), // 2행
    col(`${P}_EMP_M`, '후보사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${P}_NONE_M`, fk_ref_column: 'DEPT_CD' }), // 3행
  ]));
  await page.locator('#xi-new').fill(`P106후보${RUN}`);
  await toPreview(page);
  // 목업 385 — 부모 없음 → 경고(참조 테이블) + FK 후보, 관계는 만들지 않는다
  expect((await cardsOf(page)).filter((x) => ['만들 관계', '경고'].includes(x[0]))).toEqual([['만들 관계', '0', ''], ['경고', '1', 'warn']]);
  const iss = await issuesOf(page);
  expect(iss.map((r) => r.slice(0, 4))).toEqual([['경고', '테이블 설계', '3', '참조 테이블']]);
  // 목업 385 · 281(jo — ‘이름’ + 조사) · 283(NOREL), 새 영역이라 ‘대상 영역에도’ 없음
  expect(iss[0]![4]).toBe(`참조 테이블 ‘${P}_NONE_M’이 이 파일에도 같은 시스템의 다른 영역에도 없습니다 — 관계 없이 컬럼만 가져옵니다(모델 검증에서 ‘관계 없는 FK 후보’로 다시 봅니다)`);
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — P106후보${RUN} v1 작업 중`, { timeout: 30_000 });
  const li = page.locator('#xi-done .xi-card ul.xi-ul > li');
  await expect(li.first()).toHaveText(/^새 업무 영역 · 테이블 1개 추가 · 만든 관계 0( · |$)/);
  const cand = li.filter({ hasText: '관계 없는 FK 후보' });
  await expect(cand).toHaveText(['관계 없는 FK 후보 컬럼 1개 — 모델 검증에서 다시 보고 ERD에서 관계를 맺으세요']);
  await expect(cand).toHaveClass(/\bu-warning\b/);
  await expect(li.filter({ hasText: /^경고 / })).toHaveText(['경고 1건 — 가져온 뒤 모델 검증에서 다시 봅니다']);
});

test('[BH-import-excel-039] 검사 규칙 · PK — PK 컬럼이 없는 테이블 → 경고 ‘<표>에 PK가 없습니다’(가져오기는 막지 않음)', async ({ page, accountAuth }) => {
  const P = `P106K${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106PK${RUN}.xlsx`, await defXlsx([
    col(`${P}_OK_M`, '키있음', 'OK_ID', '키있음아이디', 'VARCHAR2', PK), // 2행
    col(`${P}_NOPK_M`, '키없음', 'NP_ID', '키없음아이디', 'VARCHAR2', { length: '10' }), // 3행
    col(`${P}_NOPK_M`, '키없음', 'NP_NM', '키없음명', 'VARCHAR2', { length: '100' }), // 4행
  ]));
  await page.locator('#xi-new').fill(`P106PK${RUN}`);
  await toPreview(page);
  const tr = page.locator('#xi-iss tr').filter({ hasText: `${P}_NOPK_M에 PK가 없습니다` });
  await expect(tr).toHaveCount(1);
  // 마지막 칸 = [행 보기](목업 464)
  await expect(tr.locator('td')).toHaveText(['경고', '테이블 설계', '3', 'PK', `${P}_NOPK_M에 PK가 없습니다`, '행 보기']);
  await expect(page.locator('#xi-iss')).not.toContainText(`${P}_OK_M에 PK가 없습니다`);
  await expect(page.locator('#xi-next')).toBeEnabled();
});

test('[BH-import-excel-051] 탭 — 클릭 또는 ← → Home End로 ‘문제 N · 테이블 N · 관계 N’(기존 영역이면 ‘추가 계획’) 전환, 화살표로 옮기면 그 탭에 초점', async ({ page, accountAuth }) => {
  const P = `P106T${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106탭${RUN}.xlsx`, await defXlsx([
    col(`${P}_DEPT_M`, '탭부서', 'DEPT_CD', '부서코드', 'VARCHAR2', PK),
    col(`${P}_EMP_M`, '탭사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK),
    col(`${P}_EMP_M`, '탭사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${P}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
  ]));
  await page.locator('#xi-new').fill(`P106탭${RUN}`);
  await toPreview(page);
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', '관계 1']);
  // 클릭
  await tab(page, 'tbl').click();
  await expect(tab(page, 'tbl')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#xp-tbl')).toBeVisible();
  await expect(page.locator('#xp-iss')).toBeHidden();
  // → : 테이블 → 관계(초점도)
  await tab(page, 'tbl').press('ArrowRight');
  await expect(tab(page, 'rel')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'rel')).toBeFocused();
  await expect(page.locator('#xp-rel')).toBeVisible();
  // → : 끝에서 처음으로
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'iss')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'iss')).toBeFocused();
  // ← : 처음에서 끝으로
  await page.keyboard.press('ArrowLeft');
  await expect(tab(page, 'rel')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'rel')).toBeFocused();
  // Home · End
  await page.keyboard.press('Home');
  await expect(tab(page, 'iss')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'iss')).toBeFocused();
  await page.keyboard.press('End');
  await expect(tab(page, 'rel')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'rel')).toBeFocused();
  await expect(page.locator('#xp-iss')).toBeHidden();
  // 기존 영역이면 ‘추가 계획’ 탭이 더해지고 End가 그 탭으로
  const target = await importArea(mod!, SYS.code, `P106탭대상${RUN}`, [col(`${P}_X_M`, '탭대상', 'X_ID', '탭대상아이디', 'VARCHAR2', PK)]);
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106탭추가${RUN}.xlsx`, await defXlsx([col(`${P}_Y_M`, '탭추가', 'Y_ID', '탭추가아이디', 'VARCHAR2', PK)]));
  await page.locator('#xi-dst-cur').check();
  await page.locator('#xi-area').selectOption({ label: `P106탭대상${RUN} · v1` });
  await toPreview(page);
  expect(target).not.toBe('');
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 1', /^관계 \d+$/, '추가 계획']);
  await tab(page, 'iss').click();
  await page.keyboard.press('End');
  await expect(tab(page, 'plan')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'plan')).toBeFocused();
  await expect(page.locator('#xp-plan')).toBeVisible();
});

test('[BH-import-excel-054] 테이블 탭 — ‘테이블 물리명 · 논리명 · 컬럼 · PK · 참조 · 점검’, 점검 = 정상 / PK 없음 / 중복 — 등록 불가 + 묶음 문구 / 오류 — 등록 불가', async ({ page, accountAuth }) => {
  const P = `P106B${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106표${RUN}.xlsx`, await defXlsx([
    col(`${P}_DEPT_M`, '표부서', 'DEPT_CD', '부서코드', 'VARCHAR2', PK), // 2행
    col(`${P}_DEPT_M`, '표부서', 'DEPT_NM', '부서명', 'VARCHAR2', { length: '100' }), // 3행
    col(`${P}_EMP_M`, '표사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK), // 4행
    col(`${P}_EMP_M`, '표사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${P}_DEPT_M`, fk_ref_column: 'DEPT_CD' }), // 5행
    col(`${P}_LOG_M`, '표기록', 'LOG_ID', '기록아이디', 'VARCHAR2', { length: '10' }), // 6행 — PK 없음
    col(`${P}_NT_M`, '표타입빈', 'NT_ID', '타입빈아이디', '', { pk_yn: 'Y' }), // 7행 — 필수 칸(타입) 빈 = 오류
    col(`${P}_DUP_M`, '표중복', 'DUP_ID', '중복아이디', 'VARCHAR2', PK), // 8행
    col(`${P}_DUP_M`, '표중복', 'DUP_ID', '중복아이디2', 'VARCHAR2', { length: '10' }), // 9행 — 컬럼 물리명 중복
  ]));
  await page.locator('#xi-new').fill(`P106표${RUN}`);
  await toPreview(page);
  await tab(page, 'tbl').click();
  await expect(page.locator('#xp-tbl thead th')).toHaveText(['테이블 물리명', '논리명', '컬럼', 'PK', '참조', '점검']);
  await expect(tblRow(page, `${P}_DEPT_M`).locator('td')).toHaveText([`${P}_DEPT_M`, '표부서', '2', 'DEPT_CD', '—', '정상']);
  await expect(tblRow(page, `${P}_EMP_M`).locator('td')).toHaveText([`${P}_EMP_M`, '표사원', '2', 'EMP_NO', '1', '정상']);
  await expect(tblRow(page, `${P}_LOG_M`).locator('td')).toHaveText([`${P}_LOG_M`, '표기록', '1', '—', '—', 'PK 없음']);
  await expect(tblRow(page, `${P}_NT_M`).locator('td').last()).toHaveText('오류 — 등록 불가');
  const dup = tblRow(page, `${P}_DUP_M`).locator('td').last();
  await expect(dup.locator('.badge').first()).toHaveText('중복 — 등록 불가');
  await expect(dup).toContainText(/8행 · 9행 중복/);
  // 배지 색 — 정상 = 성공, PK 없음 = 경고, 등록 불가 = 위험
  await expect(tblRow(page, `${P}_DEPT_M`).locator('.badge')).toHaveClass(/b-success/);
  await expect(tblRow(page, `${P}_LOG_M`).locator('.badge')).toHaveClass(/b-warning/);
  await expect(tblRow(page, `${P}_NT_M`).locator('.badge')).toHaveClass(/b-danger/);
});

test('[BH-import-excel-054] 테이블 탭 · 기존 영역 — 이미 있는 테이블은 ‘건너뜀 — 이미 있음’ + 근거, 대상 영역 기존 엔터티를 부모로 잇는 정상 테이블은 ‘정상’ 대신 ‘기존 부모 참조(연결)’ 배지 하나만', async ({ page, accountAuth }) => {
  const P = `P106E${RUN}`;
  const target = `P106기존${RUN}`;
  await importArea(mod!, SYS.code, target, [col(`${P}_DEPT_M`, '기존부서', 'DEPT_CD', '부서코드', 'VARCHAR2', PK)]);
  await openImport(page, accountAuth);
  await put(page, `P106기존추가${RUN}.xlsx`, await defXlsx([
    col(`${P}_DEPT_M`, '기존부서', 'DEPT_CD', '부서코드', 'VARCHAR2', PK), // 이미 있음
    col(`${P}_EMP_M`, '기존사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK),
    col(`${P}_EMP_M`, '기존사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${P}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
  ]));
  await page.locator('#xi-dst-cur').check();
  await page.locator('#xi-area').selectOption({ label: `${target} · v1` });
  await toPreview(page);
  await tab(page, 'tbl').click();
  const skip = tblRow(page, `${P}_DEPT_M`).locator('td').last();
  await expect(skip.locator('.badge').first()).toHaveText('건너뜀 — 이미 있음');
  await expect(skip).toContainText(`${target} › 기존부서 ${P}_DEPT_M — 물리명 일치 · 논리명 일치`);
  const link = tblRow(page, `${P}_EMP_M`).locator('td').last();
  await expect(link.locator('.badge')).toHaveText(['기존 부모 참조(연결)']);
});

test('[BH-import-excel-053] 문제 탭 · [행 보기] → 그 엑셀 행의 채워진 값(‘열 이름 값’)이 펼쳐지고 버튼이 ‘접기’ — 다시 누르면 접힘', async ({ page, accountAuth }) => {
  const P = `P106V${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106행${RUN}.xlsx`, await defXlsx([
    col(`${P}_OK_M`, '행정상', 'OK_ID', '행정상아이디', 'VARCHAR2', PK), // 2행
    col(`${P}_LOG_M`, '행기록', 'LOG_ID', '행기록아이디', 'VARCHAR2', { length: '10', description: '기록 아이디' }), // 3행 — PK 없음
  ]));
  await page.locator('#xi-new').fill(`P106행${RUN}`);
  await toPreview(page);
  const tr = page.locator('#xi-iss tr').filter({ hasText: `${P}_LOG_M에 PK가 없습니다` });
  // 목업 464 — 버튼의 접근 가능한 이름은 ‘<시트> <행>행 값 보기’(F-1552)
  const btn = tr.getByRole('button', { name: '테이블 설계 3행 값 보기', exact: true });
  await expect(btn).toHaveText('행 보기');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  const detail = page.locator('#xi-iss tr:has(.xi-rowv)');
  await expect(detail).toHaveCount(1);
  await expect(detail).toBeHidden();
  await btn.click();
  await expect(btn).toHaveText('접기');
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  await expect(detail).toBeVisible();
  // 펼친 행 = 그 엑셀 행(3행)의 채워진 칸만 ‘열 이름 값’(양식 열 순서, 빈 칸은 없음 — 목업 465 KEYS.filter(rr.v[k]))
  await expect(detail.locator('.xi-rowv > span')).toHaveText([
    `테이블 물리명 ${P}_LOG_M`, '테이블 논리명 행기록', '컬럼 물리명 LOG_ID', '컬럼 논리명 행기록아이디', '컬럼 타입 VARCHAR2', '길이 10', '컬럼 설명 기록 아이디',
  ]);
  await expect(detail.locator('.xi-rowv > span').first().locator('b')).toHaveText(`${P}_LOG_M`);
  await btn.click();
  await expect(btn).toHaveText('행 보기');
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await expect(detail).toBeHidden();
});

test('[BH-import-excel-064][BH-import-excel-065] [검사 결과 표시된 엑셀 내려받기] → ‘<원본>_검사결과.xlsx’ + 토스트, 그 파일을 다시 내려받아도 ‘_검사결과’가 겹쳐 붙지 않음', async ({ page, accountAuth }) => {
  const P = `P106D${RUN}`;
  const MSG = `${P}_LOG_M에 PK가 없습니다`;
  await openImport(page, accountAuth);
  await put(page, `P106결과${RUN}.xlsx`, await defXlsx(
    [col(`${P}_OK_M`, '결과정상', 'OK_ID', '결과정상아이디', 'VARCHAR2', PK), col(`${P}_LOG_M`, '결과기록', 'LOG_ID', '결과아이디', 'VARCHAR2', { length: '10' })],
    [{ name: '작성가이드', aoa: [['안내'], ['원본 그대로']] }],
  ));
  await page.locator('#xi-new').fill(`P106결과${RUN}`);
  await toPreview(page);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '검사 결과 표시된 엑셀 내려받기' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe(`P106결과${RUN}_검사결과.xlsx`);
  await expect(page.locator('#toasts .toast', { hasText: '각 시트 끝에 ‘검사 결과’ 열을 붙인 파일을 내려받았습니다 — 고친 뒤 [다른 파일 올리기](검사 결과 열 · 요약 시트는 무시합니다)' })).toBeVisible();
  // 내려받은 파일 내용(F-1553 · 목업 800 ~ 808): 원본 시트는 값 그대로 + 데이터 시트 끝 ‘검사 결과’ 열(행마다 그 행의 문제) · 데이터 아닌 시트는 그대로 · 마지막 ‘검사 요약’ 시트
  const buf = await readFile((await file.path())!);
  const book = await sheetsOf(buf);
  expect(book.map((s) => s.name)).toEqual(['테이블 설계', '작성가이드', '검사 요약']);
  const [design, memo, summary] = book;
  const labels = MODEL_DEF_HEADER_SPEC.keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
  expect(design!.rows[0]).toEqual([...labels, '검사 결과']);
  expect(design!.rows[1]!.slice(0, 6)).toEqual([`${P}_OK_M`, '결과정상', '', 'OK_ID', '결과정상아이디', 'VARCHAR2']);
  expect(design!.rows[1]![labels.length]).toBe('');
  expect(design!.rows[2]!.slice(0, 7)).toEqual([`${P}_LOG_M`, '결과기록', '', 'LOG_ID', '결과아이디', 'VARCHAR2', '10']);
  expect(design!.rows[2]![labels.length]).toBe(`[경고] PK: ${MSG}`);
  expect(design!.rows).toHaveLength(3);
  expect(memo!.rows).toEqual([['안내'], ['원본 그대로']]);
  expect(summary!.rows).toEqual([['구분', '시트', '행', '열', '내용'], ['경고', '테이블 설계', '3', 'PK', MSG]]);
  // 그 파일을 그대로 다시 올리면(065) — 새 영역 이름에 ‘_검사결과’가 붙지 않고, ‘검사 요약’ 시트 · ‘검사 결과’ 열은 무시, 같은 경고 하나
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106결과${RUN}_검사결과.xlsx`, buf);
  await expect(page.locator('#xi-new')).toHaveValue(`P106결과${RUN}`);
  await page.locator('#xi-new').fill(`P106결과재${RUN}`);
  await toPreview(page);
  await expect(page.locator('#xi-map .mapsum')).toHaveCount(1);
  await expect(page.locator('#xi-map .mapsum').first()).toHaveAttribute('data-sheet', '테이블 설계');
  expect(await issuesOf(page)).toEqual([['경고', '테이블 설계', '3', 'PK', MSG]]);
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', /^관계 \d+$/]);
  // 다시 내려받아도 ‘_검사결과’가 겹쳐 붙지 않는다
  const dl2 = page.waitForEvent('download');
  await page.getByRole('button', { name: '검사 결과 표시된 엑셀 내려받기' }).click();
  const file2 = await dl2;
  expect(file2.suggestedFilename()).toBe(`P106결과${RUN}_검사결과.xlsx`);
  const again = await sheetsOf(await readFile((await file2.path())!));
  expect(again.map((s) => s.name)).toEqual(['테이블 설계', '작성가이드', '검사 요약']);
  // 원본 시트는 받은 그대로(앞 결과 열 포함 — 목업 803 sh.aoa 복사) + 끝에 새 ‘검사 결과’ 열
  expect(again[0]!.rows[0]).toEqual([...labels, '검사 결과', '검사 결과']);
  expect(again[0]!.rows[2]!.slice(labels.length)).toEqual([`[경고] PK: ${MSG}`, `[경고] PK: ${MSG}`]);
  expect(again[2]!.rows).toEqual([['구분', '시트', '행', '열', '내용'], ['경고', '테이블 설계', '3', 'PK', MSG]]);
});

test('[BH-import-excel-065] 검사 결과 파일을 다시 올리면 — ‘검사 요약’ 시트는 건너뛰고 원래 시트만 다시 검사(새 영역 이름에 ‘_검사결과’가 붙지 않음)', async ({ page, accountAuth }) => {
  const P = `P106R${RUN}`;
  const rows = [col(`${P}_A_M`, '재검사', 'A_ID', '재검사아이디', 'VARCHAR2', PK), col(`${P}_LOG_M`, '재검사기록', 'LOG_ID', '재검사기록아이디', 'VARCHAR2', { length: '10' })];
  // 결과 파일 모양 — 원래 시트 + 마지막 ‘검사 요약’ 시트(목업 807 머리 · 행)
  const summary = { name: '검사 요약', aoa: [['구분', '시트', '행', '열', '내용'], ['경고', '테이블 설계', '3', 'PK', `${P}_LOG_M에 PK가 없습니다`]] };
  await openImport(page, accountAuth);
  await put(page, `P106재${RUN}_검사결과.xlsx`, await defXlsx(rows, [summary]));
  await expect(page.locator('#xi-new')).toHaveValue(`P106재${RUN}`);
  await toPreview(page);
  // 읽은 시트는 ‘테이블 설계’ 하나 — ‘검사 요약’은 연결 요약 · 문제 목록에 없다
  await expect(page.locator('#xi-map .mapsum')).toHaveCount(1);
  await expect(page.locator('#xi-map .mapsum').first()).toHaveAttribute('data-sheet', '테이블 설계');
  const iss = page.locator('#xi-iss tr');
  await expect(iss.filter({ hasText: '검사 요약' })).toHaveCount(0);
  // 원래 시트는 다시 검사된다 — 같은 경고 하나 · 테이블 2
  await expect(iss.filter({ hasText: `${P}_LOG_M에 PK가 없습니다` })).toHaveCount(1);
  await expect(page.locator('#xi-tabs [role="tab"]')).toHaveText([/^문제 \d+$/, '테이블 2', /^관계 \d+$/]);
});

/* ---------- T-P5-010 수정 1 — TP5010-04: 숫자 서식이 있는 원본(목업 787 sheet_to_json raw:false — 엑셀에 보이던 글자) ---------- */
test('[BH-import-excel-053][BH-import-excel-064][BH-import-excel-065] 숫자 서식(00000 · 경과 시간 [h]:mm:ss) 원본 — [행 보기] · 내려받은 결과 파일 · 그 파일을 다시 올린 [행 보기]가 모두 보이던 글자(00010 · 36:00:00) 그대로', async ({ page, accountAuth }) => {
  const P = `P106N${RUN}`;
  const MSG = `${P}_LOG_M에 PK가 없습니다`;
  const keys = MODEL_DEF_HEADER_SPEC.keys;
  const labels = keys.map((k) => MODEL_DEF_HEADER_SPEC.labels[k]);
  const L = keys.indexOf('length');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('테이블 설계');
  ws.addRow(labels);
  ws.addRow(keys.map((k) => col(`${P}_OK_M`, '서식정상', 'OK_ID', '서식정상아이디', 'VARCHAR2', PK)[k] ?? ''));
  const r3 = ws.addRow(keys.map((k) => col(`${P}_LOG_M`, '서식기록', 'LOG_ID', '서식기록아이디', 'VARCHAR2')[k] ?? ''));
  r3.getCell(L + 1).value = 10;
  r3.getCell(L + 1).numFmt = '00000';
  // T-P5-010 수정 2 — TP5010-04: 경과 시간 서식 [h]:mm:ss의 1.5(일) → 36:00:00(누적 — 12:00:00 아님)
  const DV = keys.indexOf('default_value');
  r3.getCell(DV + 1).value = 1.5;
  r3.getCell(DV + 1).numFmt = '[h]:mm:ss';
  const original = Buffer.from(await wb.xlsx.writeBuffer());
  /** 3행 [행 보기]를 펼쳐 ‘열 이름 값’ 목록 */
  const rowView = async () => {
    const b = page.getByRole('button', { name: '테이블 설계 3행 값 보기' }).first();
    await b.click();
    const d = page.locator(`[id="${await b.getAttribute('aria-controls')}"]`);
    await expect(d).toBeVisible();
    return d.locator('.xi-rowv > span').allTextContents();
  };
  await openImport(page, accountAuth);
  await put(page, `P106서식${RUN}.xlsx`, original);
  await page.locator('#xi-new').fill(`P106서식${RUN}`);
  await toPreview(page);
  const first = await rowView();
  expect(first).toContain('길이 00010');
  expect(first).toContain('기본값 36:00:00');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: '검사 결과 표시된 엑셀 내려받기' }).click();
  const buf = await readFile((await (await dl).path())!);
  expect(buf.length).toBeLessThan(original.length * 3); // 압축(TP5010-03)
  const [design] = await sheetsOf(buf);
  expect(design!.rows[2]![L]).toBe('00010');
  expect(design!.rows[2]![DV]).toBe('36:00:00');
  expect(design!.rows[2]![labels.length]).toBe(`[경고] PK: ${MSG}`);
  // 그 파일을 다시 올려도(065) 행 보기는 같은 글자
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
  await put(page, `P106서식${RUN}_검사결과.xlsx`, buf);
  await page.locator('#xi-new').fill(`P106서식재${RUN}`);
  await toPreview(page);
  const again = await rowView();
  expect(again).toContain('길이 00010');
  expect(again).toContain('기본값 36:00:00');
});

/* ---------- T-P5-106 수정 1 — 049 · 052 · 061 · 073(TP5106-01 ~ 04): 상태 배지 · 요약 카드(수치 · 색) · 문제 탭 정렬 · 막힘 사유 · 기존 영역 완료 ---------- */
// 기대: 목업 import-excel.html 409 ~ 416(foot) · 448(xi-state) · 452 ~ 456(xi-sum · xi-line) · 22(.v.bad = --danger-deep · .v.warn = --ds-amber-900) ·
//   460 ~ 465(문제 탭 — 오류 → 오류 · 제외 → 건너뜀 → 경고, 같은 구분은 행 순) · 657 ~ 661(완료 목록).
// 행 문장과 지금 목업이 다른 곳은 목업을 따른다: 카드 ‘등록 불가’ → ‘제외’(U-16 · 26 §8-3), 문제 구분 ‘추가 안 함’(빨강) → ‘건너뜀’(W-3 · 중립 배지).
const cards = (page: Page) => page.locator('#xi-sum > div:has(> .k)');
/** 요약 카드 ‘이름 → 값(괄호 포함) · 색 class’ */
async function cardsOf(page: Page): Promise<Array<[string, string, string]>> {
  return cards(page).evaluateAll((els) =>
    els.map((d) => {
      const v = d.querySelector('.v') as HTMLElement;
      return [d.querySelector('.k')!.textContent!.trim(), v.textContent!.replace(/\s+/g, ' ').trim(), ['bad', 'warn'].find((c) => v.classList.contains(c)) ?? ''];
    }),
  );
}
/** 디자인 토큰의 계산된 색 */
const tokenColor = (page: Page, v: string) =>
  page.evaluate((name) => {
    const d = document.createElement('span');
    d.style.color = `var(${name})`;
    document.body.appendChild(d);
    const c = getComputedStyle(d).color;
    d.remove();
    return c;
  }, v);
async function expectCardColor(page: Page, k: string, token: string): Promise<void> {
  const v = cards(page).filter({ has: page.locator('.k', { hasText: new RegExp(`^${k}$`) }) }).locator('.v');
  expect(await v.evaluate((el) => getComputedStyle(el).color), `카드 ‘${k}’ 색 = ${token}`).toBe(await tokenColor(page, token));
}
/** 상태 배지 줄 — [글자, class(b-*) 또는 ''] */
const stateOf = (page: Page) => page.locator('#xi-state .badge').evaluateAll((els) => els.map((e) => [e.textContent!.trim(), [...e.classList].find((c) => c.startsWith('b-')) ?? '']));
/**
 * 문제 탭 요약 행 — [구분, 시트, 행, 열, 내용](목업 464). 구분 칸에 배지가 있는 행만 읽는다 — 목업 464의 숨은 상세 행(`<tr hidden data-rowd>`,
 * 첫 칸 비어 있음 · [행 보기]로 펼침)이 구현돼도 요약 목록이 그대로이게.
 */
const issRows = (page: Page) => page.locator('#xi-iss tr:has(> td:first-child .badge)');
async function issuesOf(page: Page): Promise<Array<[string, string, string, string, string]>> {
  await tab(page, 'iss').click();
  return issRows(page).evaluateAll((trs) => trs.map((tr) => { const td = [...tr.querySelectorAll(':scope > td')].map((d) => d.textContent!.trim()); return [td[0] ?? '', td[1] ?? '', td[2] ?? '', td[3] ?? '', td[4] ?? '']; }));
}
// 파일 오류 사유(목업 import-excel.html 416 foot why) — 앞부분 + 끝 내려받기 안내
const WHY_HEAD = '막는 오류 1건(파일 형식)을 엑셀에서 고친 뒤 다시 올리세요';
const WHY_TAIL = ' — [검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다';

test('[BH-import-excel-049][BH-import-excel-052] ③ 경고만 — 상태 배지 ‘경고만 있음’(노랑) · 경고 카드 노랑 · 아래 줄 ‘경고 N — 가져온 뒤 모델 검증에서 다시 봅니다’ · 문제 탭 ‘경고’', async ({ page, accountAuth }) => {
  const P = `P106W${RUN}`;
  await openImport(page, accountAuth);
  await put(page, `P106경고${RUN}.xlsx`, await defXlsx([col(`${P}_LOG_M`, '경고기록', 'LOG_ID', '경고아이디', 'VARCHAR2', { length: '10' })]));
  await page.locator('#xi-new').fill(`P106경고${RUN}`);
  await toPreview(page);
  expect(await stateOf(page)).toEqual([['경고만 있음', 'b-warning']]);
  expect(await cardsOf(page)).toEqual([
    ['등록 가능', '1', ''],
    ['제외', '0', ''],
    ['컬럼', '1', ''],
    ['만들 관계', '0', ''],
    ['막는 오류', '0', ''],
    ['경고', '1', 'warn'],
  ]);
  await expectCardColor(page, '경고', '--ds-amber-900');
  await expect(page.locator('#xi-sum .xi-line')).toHaveText('등록 가능 1 · 제외 0 · 경고 1 — 가져온 뒤 모델 검증에서 다시 봅니다');
  expect(await issuesOf(page)).toEqual([['경고', '테이블 설계', '2', 'PK', `${P}_LOG_M에 PK가 없습니다`]]);
  await expect(page.locator('#xi-next')).toBeEnabled();
  await expect(page.locator('#xi-foot')).toHaveText('1개를 추가합니다 · 경고 1건은 표시만 하고 가져옵니다');
});

/** 데이터 없는 파일(머리글만 — NO_DATA 파일 오류)을 새 영역 · 기존 영역에 올려 ③까지 */
async function emptyFileTo(page: Page, dst: 'new' | string): Promise<void> {
  await put(page, `P106빈${RUN}.xlsx`, await defXlsx([]));
  if (dst === 'new') await page.locator('#xi-new').fill(`P106빈${RUN}`);
  else {
    await page.locator('#xi-dst-cur').check();
    await page.locator('#xi-area').selectOption({ label: `${dst} · v1` });
  }
  await toPreview(page);
}

test('[BH-import-excel-049][BH-import-excel-052][BH-import-excel-061] ③ 파일 오류(데이터 없음) — 새 영역 · 기존 영역 모두 ‘막는 오류 있음 — 가져올 수 없음’(빨강) · 막는 오류 카드 빨강 · [가져오기] 흐리게 + 빨간 사유', async ({ page, accountAuth }) => {
  const P = `P106E${RUN}`;
  const target = `P106빈대상${RUN}`;
  await importArea(mod!, SYS.code, target, [col(`${P}_X_M`, '빈대상', 'X_ID', '빈대상아이디', 'VARCHAR2', PK)]);
  const NO_DATA = '테이블 데이터가 없습니다 — ‘테이블 설계’ 시트에 한 행 이상 쓰세요';
  await openImport(page, accountAuth);
  for (const dst of ['new', target] as const) {
    if (dst !== 'new') {
      await page.goto(`/import-excel?system=${SYS.code}`);
      await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
    }
    await emptyFileTo(page, dst);
    expect(await stateOf(page), `${dst} 상태 배지`).toEqual([['막는 오류 있음 — 가져올 수 없음', 'b-danger']]);
    const cs = await cardsOf(page);
    expect(cs.find((c) => c[0] === '등록 가능'), `${dst} 등록 가능`).toEqual(['등록 가능', '0 (전체 막힘)', '']);
    expect(cs.find((c) => c[0] === '막는 오류'), `${dst} 막는 오류`).toEqual(['막는 오류', '1', 'bad']);
    expect(cs.find((c) => c[0] === '경고'), `${dst} 경고`).toEqual(['경고', '0', '']);
    await expectCardColor(page, '막는 오류', '--danger-deep');
    await expect(page.locator('#xi-sum .xi-line')).toHaveText(/^등록 가능 0\(파일 형식 · 시스템 테이블명 중복 — 전체 막힘\) · /);
    // 파일 오류는 시트 · 열이 없다(목업 252 — sheet '' · col '' · row 0 → ‘—’)
    expect(await issuesOf(page), `${dst} 문제 탭`).toEqual([['오류', '', '—', '', NO_DATA]]);
    // 061 — [가져오기] 흐리게 + 빨간 사유(새 영역 · 기존 영역 같은 문구 — 목업 foot 411)
    await expect(page.locator('#xi-next'), `${dst} 가져오기 흐리게`).toBeDisabled();
    await expect(page.locator('#xi-next')).toHaveAttribute('aria-describedby', 'xi-foot');
    // 사유 = 앞부분 + 끝의 내려받기 안내(목업 411 · 416)
    await expect(page.locator('#xi-foot')).toHaveText(WHY_HEAD + WHY_TAIL);
    await expect(page.locator('#xi-foot')).toHaveClass(/\bu-danger\b/);
  }
});

test('[BH-import-excel-061] ③ 파일 오류 사유 끝 ‘— [검사 결과 표시된 엑셀 내려받기]로 위치를 확인할 수 있습니다’', async ({ page, accountAuth }) => {
  await openImport(page, accountAuth);
  await emptyFileTo(page, 'new');
  await expect(page.locator('#xi-foot')).toHaveText(WHY_HEAD + WHY_TAIL);
  await expect(page.getByRole('button', { name: '검사 결과 표시된 엑셀 내려받기' })).toBeVisible();
});

/**
 * 기존 영역 추가 — 대상 영역에 부서(P_DEPT_M)가 있다. 파일 행 순서(정렬 확인용): 2 경고(PK 없는 LOG) · 3 건너뜀(이미 있는 DEPT) ·
 * 4 ~ 5 정상(EMP — DEPT_CD가 기존 부모 DEPT를 참조) · 6 오류(타입 빈 BAD — 그 테이블만 제외)
 */
async function mixedToPreview(page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, P: string, target: string): Promise<void> {
  // 논리명도 시험마다 다르게(P106X → 혼부서X) — 앞 시험이 가져온 같은 논리명 테이블과 ‘논리명 일치’로 건너뜀이 되지 않게
  const t = P.slice(4, 5);
  await importArea(mod!, SYS.code, target, [col(`${P}_DEPT_M`, `혼부서${t}`, 'DEPT_CD', '부서코드', 'VARCHAR2', PK)]);
  await openImport(page, auth);
  await put(page, `P106혼합${RUN}.xlsx`, await defXlsx([
    col(`${P}_LOG_M`, `혼기록${t}`, 'LOG_ID', '혼기록아이디', 'VARCHAR2', { length: '10' }),
    col(`${P}_DEPT_M`, `혼부서${t}`, 'DEPT_CD', '부서코드', 'VARCHAR2', PK),
    col(`${P}_EMP_M`, `혼사원${t}`, 'EMP_NO', '사원번호', 'VARCHAR2', PK),
    col(`${P}_EMP_M`, `혼사원${t}`, 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', fk_ref_table: `${P}_DEPT_M`, fk_ref_column: 'DEPT_CD' }),
    col(`${P}_BAD_M`, `혼오류${t}`, 'BAD_ID', '혼오류아이디', '', { pk_yn: 'Y' }),
  ]));
  await page.locator('#xi-dst-cur').check();
  await page.locator('#xi-area').selectOption({ label: `${target} · v1` });
  await toPreview(page);
}

test('[BH-import-excel-049][BH-import-excel-052][BH-import-excel-073] 기존 영역 · 건너뜀 + 오류 제외 + 경고 — 배지 ‘제외 1 — 빼고 추가’(노랑) + ‘건너뜀 1’ · 카드 수치 · 색 · 문제 탭 정렬 → 가져오기 → 완료 목록', async ({ page, accountAuth }) => {
  const P = `P106X${RUN}`, target = `P106혼합대상${RUN}`;
  await mixedToPreview(page, accountAuth, P, target);
  await expect(page.locator('#xi-dst-line')).toHaveText(`P106혼합${RUN}.xlsx → ${target} · 추가만`);
  // 049 상태 배지 · 카드 · 아래 줄
  expect(await stateOf(page)).toEqual([['제외 1 — 빼고 추가', 'b-warning'], ['건너뜀 1', '']]);
  expect(await cardsOf(page)).toEqual([
    ['등록 가능', '2', ''],
    ['건너뜀', '1 (이미 있음)', ''],
    ['제외', '1 (오류 1 · 중복 0)', 'bad'],
    ['컬럼', '4', ''], // 목업 449 cols — 이미 있지 않은 테이블 전부(LOG 1 · EMP 2 · 제외된 BAD 1)
    ['만들 관계', '1', ''],
    ['막는 오류', '0', ''],
    ['경고', '1', 'warn'],
  ]);
  await expectCardColor(page, '제외', '--danger-deep');
  await expectCardColor(page, '경고', '--ds-amber-900');
  await expect(page.locator('#xi-sum .xi-line')).toHaveText('등록 가능 2 · 건너뜀 1(이미 있음) · 제외 1(오류 1 · 중복 0) · 경고 1 — 가져온 뒤 모델 검증에서 다시 봅니다');
  // 052 문제 탭 — 오류 · 제외(행 6) → 건너뜀(행 3) → 경고(행 2): 파일 행 순서와 반대
  const iss = await issuesOf(page);
  // [구분, 시트, 행, 열] — 열 칸은 목업 325(컬럼 타입) · 359(테이블) · 337(PK)
  expect(iss.map((r) => r.slice(0, 4))).toEqual([['오류 · 제외', '테이블 설계', '6', '컬럼 타입'], ['건너뜀', '테이블 설계', '3', '테이블'], ['경고', '테이블 설계', '2', 'PK']]);
  expect(iss[0]![4]).toContain('컬럼 타입이 비어 있습니다');
  expect(iss[1]![4]).toMatch(new RegExp(`^${P}_DEPT_M\\(혼부서X\\) — 이미 있음 · 건너뜀: `));
  expect(iss[2]![4]).toBe(`${P}_LOG_M에 PK가 없습니다`);
  const lvCls = await issRows(page).locator(':scope > td:first-child .badge').evaluateAll((els) => els.map((e) => [...e.classList].find((c) => c.startsWith('b-')) ?? ''));
  expect(lvCls, '오류 · 제외 빨강 · 건너뜀 중립 · 경고 노랑').toEqual(['b-danger', '', 'b-warning']);
  await expect(page.locator('#xi-foot')).toHaveText('이미 있는 테이블 1개는 건너뛰고, 막힌 테이블 1개는 빼고 2개를 추가합니다 · 경고 1건은 표시만 하고 가져옵니다');
  // 073 가져오기 → 완료
  await page.locator('#xi-next').click();
  await expect(step(page)).toHaveText('4완료', { timeout: 30_000 });
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${target} v1 작업 중`);
  const li = page.locator('#xi-done .xi-card ul.xi-ul > li');
  await expect(li.first()).toHaveText(new RegExp(`^추가만 · 테이블 2개 추가 · 이미 있어 건너뜀 1\\(${P}_DEPT_M\\) · 막혀서 뺀 테이블 1\\(${P}_BAD_M\\) — 고친 파일을 이 영역에 다시 올리면 남은 것만 더합니다 · 만든 관계 1(\\(기존 부모 연결 1\\))?( · |$)`));
  await expect(li.filter({ hasText: /^경고 / })).toHaveText(['경고 1건 — 가져온 뒤 모델 검증에서 다시 봅니다']);
  await expect(li.filter({ hasText: '관계 없는 FK 후보' }), 'FK 후보 없음(참조는 관계가 됨)').toHaveCount(0);
  await expect(page.getByRole('link', { name: '표준 맞추기' })).toHaveClass(/\bprimary\b/);
  await expect(page.getByRole('link', { name: '모델 열기' })).toHaveAttribute('href', /^\/model\?area=/);
});

test('[BH-import-excel-073] 완료 목록 · 기존 부모 연결 수 · ‘가져온 테이블’ 보기 · ‘관계명은 비어 있습니다 — ERD 관계 패널에서 명사로 입력하세요(소속 · 담당)’', async ({ page, accountAuth }) => {
  const P = `P106Y${RUN}`, target = `P106연결대상${RUN}`;
  await mixedToPreview(page, accountAuth, P, target);
  await expect(page.locator('#xi-foot')).toHaveText('이미 있는 테이블 1개는 건너뛰고, 막힌 테이블 1개는 빼고 2개를 추가합니다 · 경고 1건은 표시만 하고 가져옵니다');
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — ${target} v1 작업 중`, { timeout: 30_000 });
  const li = page.locator('#xi-done .xi-card ul.xi-ul > li');
  await expect(li.first()).toHaveText(`추가만 · 테이블 2개 추가 · 이미 있어 건너뜀 1(${P}_DEPT_M) · 막혀서 뺀 테이블 1(${P}_BAD_M) — 고친 파일을 이 영역에 다시 올리면 남은 것만 더합니다 · 만든 관계 1(기존 부모 연결 1) · ‘가져온 테이블’ 보기`);
  await expect(li.last()).toHaveText('관계명은 비어 있습니다 — ERD 관계 패널에서 명사로 입력하세요(소속 · 담당)');
});
