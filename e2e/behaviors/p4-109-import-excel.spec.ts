// T-P4-109 — 다른 화면에서 P4로 끌려온 엑셀 정의서 가져오기 행(D-123 ①) E2E: BH-import-excel-080 · 082 · 083.
// 기대 근거(목업 = 사양): docs/impl/trace/behaviors/import-excel.json 행 문장 + docs/ux/mockups/import-excel.html
//   278(exTxt ‘<영역> › <엔터티> <물리명>(<근거>)’) · 359(‘<물리명>(<논리명>) — 이미 있음 · 건너뜀: …’) · 437 · 453 ~ 456(요약 ‘제외 n(오류 n · 중복 n)’) ·
//   466 ~ 472(테이블 탭 ‘중복 — 등록 불가|제외’ · ‘건너뜀 — 이미 있음’ + 근거) · 480(‘기존 부모 참조(연결)’) + 문구 표 packages/domain intake.ts DUP_ENTITY_NAME · DUP_ATTR_NAME.
// - 행 문장과 지금 목업이 다른 곳은 목업을 따른다: 083 ‘추가 안 함’(빨강) → 목업 W-3 · WC-07 ‘이미 있음 · 건너뜀’(중립 회색 · 요약 ‘건너뜀 n’).
// - 실제 브라우저 · 실제 API · 실제 읽기 작업(worker). 자료는 파일 → 화면 · API로만(DB 직접 쓰기 없음). 파일 시작 · 끝에 DB를 시드 TEMPLATE으로 되돌린다.
// - 이 파일은 002b의 p4-008-excel-import.spec.ts와 따로 둔다(그 파일은 고치지 않는다).
// - 083의 ‘열람 권한 밖 영역’ · ‘원래 논리명 일치(표준화로 바뀐 이름)’ 갈래는 여기서 만들지 않는다(보고서에 남김).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { importArea } from '../fixtures/area-admin-data';
import { apiAs } from '../fixtures/dict-changes-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { acct } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ timeout: 180_000 });

const SYS = { code: 'ERP', name: '통합ERP' };
const RUN = randomUUID().slice(0, 4).toUpperCase();
let worker: ChildProcess | null = null;
let mod: APIRequestContext | null = null;

test.afterAll('worker 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  await mod?.dispose();
  mod = null;
});
resetScenarioBeforeAll();

test.beforeAll('읽기 worker · 시스템 ERP', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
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

async function openImport(page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }): Promise<void> {
  await auth.login(acct('tmod'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(`/import-excel?system=${SYS.code}`);
  await expect(page.locator('#xi-crumb')).toHaveText(SYS.name);
}
async function toPreview(page: Page): Promise<void> {
  const sawReading = page.locator('#xi-foot', { hasText: '읽는 중…' }).waitFor({ timeout: 30_000 });
  await page.locator('#xi-next').click();
  await sawReading;
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
}
// 물리명 칸(첫 칸)으로만 찾는다 — 빈 논리명 테이블은 논리명 칸에 물리명이 보여(목업 317줄 t.n) 다른 행의 논리명과 같을 수 있다(T-P4-109f · 조정자 허락)
const tblRow = (page: Page, phys: string) => page.locator('#xi-tbl tr').filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${phys}$`) }) });

test('[BH-import-excel-080][BH-import-excel-082] 엔터티명 · 속성명 중복(논리명, 빈 논리명은 물리명) — 막는 오류 문구(행 · 근거) · 두 테이블 모두 ‘중복 — 등록 불가’ · 빼고 가져오면 요약 ‘제외 n(오류 0 · 중복 n)’', async ({ page, accountAuth }) => {
  const P = `P109D${RUN}`;
  const rows: DefRow[] = [
    col(`${P}_DEPT_M`, '부서중복', 'DEPT_CD', '부서코드', 'VARCHAR2', PK), // 2행
    col(`${P}_DEPT2_M`, '부서중복', 'DEPT2_CD', '부서코드2', 'VARCHAR2', PK), // 3행 — 논리명 일치
    col(`${P}_BLANK_M`, '', 'BL_ID', '빈아이디', 'VARCHAR2', PK), // 4행 — 빈 논리명 → 물리명으로 저장
    col(`${P}_BLK2_M`, `${P}_BLANK_M`, 'BL2_ID', '빈아이디2', 'VARCHAR2', PK), // 5행 — 논리명이 4행 물리명과 같음
    col(`${P}_EMP_M`, '사원', 'EMP_NO', '사원번호', 'VARCHAR2', PK), // 6행
    col(`${P}_EMP_M`, '사원', 'EMP_NO2', '사원번호', 'VARCHAR2', { length: '10' }), // 7행 — 같은 테이블 속성 논리명 일치
    col(`${P}_OK_M`, '정상', 'OK_ID', '정상아이디', 'VARCHAR2', PK), // 8행
  ];
  await openImport(page, accountAuth);
  await page.locator('#xi-file').setInputFiles({ name: `P109중복${RUN}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) });
  await expect(step(page)).toContainText('가져올 위치');
  await page.locator('#xi-new').fill(`P109중복${RUN}`);
  await toPreview(page);
  const ENT = `엔터티명 부서중복 — 2행 · 3행 중복(논리명 일치 · ${P}_DEPT_M / ${P}_DEPT2_M)`;
  const BLANK = `엔터티명 ${P}_BLANK_M — 4행 · 5행 중복(논리명 일치 · ${P}_BLANK_M / ${P}_BLK2_M — 빈 논리명은 물리명으로 저장)`;
  const ATTR = `속성명 사원.사원번호 — 6행 · 7행 중복(논리명 일치 · EMP_NO / EMP_NO2)`;
  // 문제 탭 — 오류(막음)
  const iss = page.locator('#xi-iss');
  for (const m of [ENT, BLANK, ATTR]) {
    const tr = iss.locator('tr').filter({ hasText: m });
    await expect(tr, m).toHaveCount(1);
    await expect(tr.locator('td').first()).toHaveText('오류');
  }
  await expect(page.locator('#xi-state')).toContainText('막힌 테이블');
  await expect(page.locator('#xi-next')).toBeDisabled();
  // 테이블 탭 — 겹친 테이블마다 ‘중복 — 등록 불가’ + 같은 문구, 정상 테이블은 아님
  await page.locator('#xt-tbl').click();
  for (const [t, m] of [[`${P}_DEPT_M`, ENT], [`${P}_DEPT2_M`, ENT], [`${P}_BLANK_M`, BLANK], [`${P}_BLK2_M`, BLANK], [`${P}_EMP_M`, ATTR]] as const) {
    await expect.soft(tblRow(page, t), `${t} 점검`).toContainText('중복 — 등록 불가');
    await expect.soft(tblRow(page, t), `${t} 근거`).toContainText(m);
  }
  await expect(tblRow(page, `${P}_OK_M`)).not.toContainText('중복');
  // 막힌 테이블만 빼고 가져오기 — 요약은 중복으로 센다
  await page.locator('#xi-skipbad').check();
  await expect(page.locator('#xi-next')).toBeEnabled();
  await expect(page.locator('#xi-sum')).toContainText('제외 5(오류 0 · 중복 5)');
  await expect.soft(tblRow(page, `${P}_DEPT_M`)).toContainText('중복 — 제외');
  await page.locator('#xi-next').click();
  await expect(page.locator('#xi-done-t')).toHaveText(`가져왔습니다 — P109중복${RUN} v1 작업 중`, { timeout: 30_000 });
});

test('[BH-import-excel-083] 기존 영역 추가만 — 같은 시스템 영역에 논리명 · 물리명이 같은 엔터티가 있으면 막지 않고 그 테이블만 뺀다(근거 문구) · 그 테이블을 부모로 참조하는 행은 기존 엔터티로 잇는다', async ({ page, accountAuth }) => {
  const X = `P109X${RUN}`, Y = `P109Y${RUN}`;
  const other = `P109기존${RUN}`, target = `P109대상${RUN}`;
  await importArea(mod!, SYS.code, other, [col(`${X}_EMP_M`, '사원기존', 'EMP_NO', '사원번호', 'VARCHAR2', PK)]);
  await importArea(mod!, SYS.code, target, [col(`${Y}_EMP_M`, '사원대상', 'EMP_NO', '사원번호', 'VARCHAR2', PK)]);
  const rows: DefRow[] = [
    col(`${Y}_NEW_M`, '사원대상', 'EMP_NO', '사원번호', 'VARCHAR2', PK), // 대상 영역 엔터티와 논리명 일치
    col(`${X}_EMP_M`, '다른이름', 'EMP_NO', '사원번호', 'VARCHAR2', PK), // 다른 영역 엔터티와 물리명 일치
    col(`${Y}_CH_M`, '자식', 'CH_ID', '자식아이디', 'VARCHAR2', PK),
    col(`${Y}_CH_M`, '자식', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', fk_ref_table: `${Y}_NEW_M`, fk_ref_column: 'EMP_NO' }),
  ];
  await openImport(page, accountAuth);
  await page.locator('#xi-file').setInputFiles({ name: `P109추가${RUN}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) });
  await expect(step(page)).toContainText('가져올 위치');
  await page.locator('#xi-dst-cur').check();
  await page.locator('#xi-area').selectOption({ label: `${target} · v1` });
  await toPreview(page);
  const LOG = `${Y}_NEW_M(사원대상) — 이미 있음 · 건너뜀: ${target} › 사원대상 ${Y}_EMP_M(논리명 일치)`;
  const PHY = `${X}_EMP_M(다른이름) — 이미 있음 · 건너뜀: ${other} › 사원기존 ${X}_EMP_M(물리명 일치)`;
  // 막지 않는다 — 문제 탭 구분 ‘건너뜀’ + 근거, [가져오기] 가능
  const iss = page.locator('#xi-iss');
  for (const m of [LOG, PHY]) {
    const tr = iss.locator('tr').filter({ hasText: m });
    await expect(tr, m).toHaveCount(1);
    await expect(tr.locator('td').first()).toHaveText('건너뜀');
  }
  await expect(page.locator('#xi-next')).toBeEnabled();
  await expect(page.locator('#xi-sum')).toContainText('건너뜀 2(이미 있음)');
  // 테이블 탭 — ‘건너뜀 — 이미 있음’ + 근거(영역 › 엔터티 물리명 — 근거)
  await page.locator('#xt-tbl').click();
  await expect(tblRow(page, `${Y}_NEW_M`)).toContainText('건너뜀 — 이미 있음');
  await expect(tblRow(page, `${Y}_NEW_M`)).toContainText(`${target} › 사원대상 ${Y}_EMP_M — 논리명 일치`);
  await expect(tblRow(page, `${X}_EMP_M`)).toContainText('건너뜀 — 이미 있음');
  await expect(tblRow(page, `${X}_EMP_M`)).toContainText(`${other} › 사원기존 ${X}_EMP_M — 물리명 일치`);
  await expect(tblRow(page, `${Y}_CH_M`)).not.toContainText('이미 있음');
  // 관계 탭 — 뺀 테이블을 부모로 참조하는 행은 대상 영역의 기존 엔터티로 잇는다
  await page.locator('#xt-rel').click();
  await expect(page.locator('#xi-rel tr').filter({ hasText: `${Y}_CH_M` })).toContainText('기존 부모 참조(연결)');
  await expect(page.locator('#xi-foot')).toContainText('이미 있는 테이블 2개는 건너뛰고 1개를 추가합니다');
});
