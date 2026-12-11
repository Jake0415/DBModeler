// 표준 맞추기 E2E(T-P2-504) — SC-34 /standardize, 실제 API.
// 기대: docs/ux/mockups/standardize.html(머리 28 ~ 34 · 조회 전용 303 ~ 304 · 가져오기 띠 42 ~ 44 · 칩 292) + docs/impl/trace/behaviors/standardize.json 문장.
// - 시드에는 시스템이 없다 — 파일 시작에 tadm이 API로 시스템 ERP · RQMS와 업무 영역을 하나씩 만든다(DB 직접 삽입 없음).
// - 목록 · 미리보기 · 적용(stdAlign*)은 T-P2-503b가 서버에 만들었다(병합됨) — 파일 시작에 목록 API 200을 단언한다(403 · 404 · 500은 실패, F-627 — 건너뛰지 않음).
//   적용 E2E는 503c(collab bulk) 병합 뒤에만 의미가 있다(S-16 전체는 505).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import type { ChildProcess } from 'node:child_process';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
let erpArea = '';
let rqmsArea = '';

async function apiAs(id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const idem = () => ({ 'idempotency-key': `e2e504-${Date.now()}-${Math.random().toString(36).slice(2)}` });

test.beforeAll('시스템 · 업무 영역 만들기 · 목록 API 확인', async () => {
  test.setTimeout(120_000);
  const adm = await apiAs('tadm');
  for (const [code, name] of [
    ['ERP', '통합ERP'],
    ['RQMS', '요구사항관리'],
  ] as const) {
    const r = await adm.post('/api/v1/systems', { data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code }, headers: idem() });
    expect(r.status(), await r.text()).toBe(201);
  }
  const a1 = await adm.post('/api/v1/systems/ERP/areas', { data: { name: '인사관리', description: '' }, headers: idem() });
  expect(a1.status(), await a1.text()).toBe(201);
  erpArea = ((await a1.json()) as { id: string }).id;
  const a2 = await adm.post('/api/v1/systems/RQMS/areas', { data: { name: '요구사항', description: '' }, headers: idem() });
  expect(a2.status(), await a2.text()).toBe(201);
  rqmsArea = ((await a2.json()) as { id: string }).id;
  await adm.dispose();
  const mod = await apiAs('tmod');
  const l = await mod.get(`/api/v1/areas/${erpArea}/versions/1/std-align`);
  expect(l.status(), `목록 API(std-align) — ${await l.text()}`).toBe(200);
  await mod.dispose();
});

async function open(page: Page, auth: { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> }, id: string, url: string) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
}

test('[SC-34][BH-standardize-001][BH-standardize-002] tmod — 경로(시스템 / 영역) · 제목 · 영역 메뉴 ‘표준 맞추기’ 눌림', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}`);
  await expect(page.locator('h1')).toHaveText('표준 맞추기');
  await expect(page.locator('#crumb-sys')).toHaveText('통합ERP');
  await expect(page.locator('#crumb-area')).toHaveText('인사관리');
  await expect(page.getByRole('link', { name: '표준 맞추기', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#ro-band')).toHaveCount(0);
});

test('[BH-standardize-046] tview(역할 없음) — 조회 전용 띠 · 일괄 막대 없음', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tview', `/standardize?area=${erpArea}`);
  await expect(page.locator('#ro-band')).toContainText('조회 전용 — 표준 맞추기는 모델러 역할만 할 수 있습니다.');
  await expect(page.locator('#ro-band').getByRole('link', { name: '모델로' })).toHaveAttribute('href', `/model?area=${erpArea}`);
  await expect(page.locator('#sd-bar')).toHaveCount(0);
});

test('[BH-standardize-047] tmodin(담당 밖 시스템) — ‘내 담당 시스템에 요구사항관리가 없어’ + 추가 요청 링크', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmodin', `/standardize?area=${rqmsArea}`);
  await expect(page.locator('#ro-band')).toContainText('내 담당 시스템에 요구사항관리가 없어 조회만 할 수 있습니다.');
  await expect(page.getByRole('link', { name: '담당 시스템 추가 요청' })).toHaveAttribute('href', /\/mypage\?req=sys&sys=/);
});

test('[SC-34] tmod(외주 · 범위 밖 영역) — 403 화면', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${rqmsArea}`);
  await page.waitForURL(/\/error\?code=403/);
});

// F-605: 주소를 직접 열지 않고 엑셀 가져오기 ④ 완료 화면의 주 버튼 [표준 맞추기]로 들어온다(BH-import-excel-074 — 완료 → 표준 맞추기 연결).
//   가져오기는 화면(/import-excel)에서 실제 API · 읽기 worker로 한다(이 시험이 worker를 띄우고 끈다).
test('[BH-standardize-006][BH-import-excel-074] 가져오기 완료 화면 [표준 맞추기] — 주소(&from=import&imp=)로 이동 · 경로가 열리고 가져오기 띠', async ({ page, accountAuth }) => {
  test.setTimeout(180_000);
  const rows: DefRow[] = [
    { table_name: 'S504I_TB', table_logical_name: '연결시험', column_name: 'CUST_NO', column_logical_name: '고객번호', data_type: 'VARCHAR2', length: '10', pk_yn: 'Y', required: 'Y' },
    { table_name: 'S504I_TB', table_logical_name: '연결시험', column_name: 'CUST_NM', column_logical_name: '고객명', data_type: 'VARCHAR2', length: '50' },
  ];
  const w = await startImportWorker();
  try {
    await open(page, accountAuth, 'tmod', '/import-excel?system=ERP');
    await page.locator('#xi-file').setInputFiles({ name: '연결시험.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) });
    await expect(page.locator('#xi-new')).toHaveValue('연결시험');
    await page.locator('#xi-next').click();
    await expect(page.locator('#steps [aria-current="step"]')).toContainText('검사 · 미리보기', { timeout: 60_000 });
    await page.locator('#xi-next').click();
    await expect(page.locator('#xi-done-t')).toHaveText('가져왔습니다 — 연결시험 v1 작업 중', { timeout: 30_000 });
    const std = page.getByRole('link', { name: '표준 맞추기', exact: true });
    await expect(std).toHaveClass(/\bprimary\b/); // 주 버튼은 [표준 맞추기](BH-import-excel-074)
    const href = await std.getAttribute('href');
    expect(href).toMatch(/^\/standardize\?area=[^&]+&from=import&imp=[^&]+$/);
    await std.click();
    await page.waitForURL((u) => u.pathname === '/standardize');
    expect(`${new URL(page.url()).pathname}${new URL(page.url()).search}`).toBe(href);
    await expect(page.locator('h1')).toHaveText('표준 맞추기');
    await expect(page.locator('#crumb-sys')).toHaveText('통합ERP');
    await expect(page.locator('#crumb-area')).toHaveText('연결시험');
    // BH-standardize-006 — 완료 화면이 남긴 기록과 영역 · imp 짝이 맞으면 엑셀 출처 문구(테이블 1 · 컬럼 2)
    await expect(page.locator('#from-import-t')).toContainText('엑셀 정의서 가져오기가 끝나 열었습니다 — 테이블 1 · 컬럼 2');
  } finally {
    stopImportWorker(w);
  }
});

test('[BH-standardize-018][BH-standardize-017] 목록 — 칩 열 개 · 빈 영역 문구(또는 판정 만드는 중)', async ({ page, accountAuth }) => {
  await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}`);
  await expect(page.locator('#chips .chip')).toHaveCount(10);
  await expect(page.locator('#rows')).toContainText(/이 업무 영역에 분석할 속성이 없습니다\.|판정을 만드는 중입니다/);
});

// ---- ‘처음 표준화’ 진행 띠(T-P2-505w 수정 1 · TP2505w-04) — BH-standardize-054 · 060 ----
// 준비: tmod가 엑셀 정의서를 API로 가져와(새 업무 영역 v1 작업 중 · 확정한 적 없음) 판정 행을 만든다(DB 직접 삽입 없음 — 읽기 worker는 이 묶음이 띄우고 끈다).
// 열 이름은 공통 사전 단어로만 이뤄진 사전에 없는 용어(T-COMB) 둘 + 사전에 없는 단어(W-UNREG) 하나 — 사전에 있음이 없어 띠가 ③ 남은 용어 단계.
// 만들 수 없는 상태(시험 없음 — 보고): 판정 만드는 중(building)은 worker가 곧 끝내 고정할 수 없음 · 실패(failed)는 API로 만들 방법 없음 · 과거 판은 확정 결재 승인 흐름이 필요.
test.describe('처음 표준화 진행 띠', () => {
  let worker: ChildProcess | null = null;
  let bandArea = '';
  const BAND_AREA = '띠시험';
  const bandRows: DefRow[] = [
    { table_name: 'S16B_TB', table_logical_name: '띠시험', column_name: 'DEPT_CUST_AMT', column_logical_name: '부서고객금액', data_type: 'NUMBER', length: '15', pk_yn: 'Y', required: 'Y' },
    { table_name: 'S16B_TB', table_logical_name: '띠시험', column_name: 'ORD_DEPT_CD', column_logical_name: '주문부서코드', data_type: 'VARCHAR2', length: '10' },
    { table_name: 'S16B_TB', table_logical_name: '띠시험', column_name: 'BINGLE_CD', column_logical_name: '빙글코드', data_type: 'VARCHAR2', length: '10' },
  ];
  let n = 0;
  const key = () => ({ 'idempotency-key': `e2e505w-${Date.now()}-${n++}` });

  test.beforeAll('엑셀 가져오기로 확정한 적 없는 영역 · 판정 행 만들기', async () => {
    test.setTimeout(240_000);
    worker = await startImportWorker();
    const mod = await apiAs('tmod');
    const up = await mod.post('/api/v1/systems/ERP/model-imports', {
      headers: key(),
      multipart: { target: 'new_area', areaName: BAND_AREA, file: { name: `${BAND_AREA}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(bandRows) } },
    });
    expect(up.status(), await up.text()).toBe(202);
    const id = ((await up.json()) as { id: string }).id;
    let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
    await expect
      .poll(async () => {
        b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
        return b.status;
      }, { timeout: 60_000 })
      .toBe('ready');
    const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
    const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
    expect(c.status(), await c.text()).toBe(200);
    b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
    bandArea = b.areaId ?? '';
    expect(bandArea, '가져오기로 만든 영역 id').not.toBe('');
    // 판정 투영이 만들어질 때까지(목록 head.state fresh · 행 있음)
    await expect
      .poll(async () => {
        const l = (await (await mod.get(`/api/v1/areas/${bandArea}/versions/1/std-align`)).json()) as { head: { state: string; counts: { comb: number; unreg: number; okapply: number } } };
        return `${l.head.state} comb ${l.head.counts.comb} unreg ${l.head.counts.unreg} okapply ${l.head.counts.okapply}`;
      }, { timeout: 90_000 })
      // 조합 가능 3 = 속성 T-COMB 2 + 엔터티 행 ‘띠시험’ E-NAME 1(MD-54 엔터티 판정 — G6F29 · D-089, 목업 app.js 1889 띠 숫자 = 표준 맞추기 칩 건수)
      .toBe('fresh comb 3 unreg 1 okapply 0');
    await mod.dispose();
  });
  test.afterAll('worker 끄기', () => stopImportWorker(worker));

  test('[BH-standardize-054] 확정한 적 없는 영역 — 띠 ③ 남은 용어 · 건수 · [용어 자동분석] 주 버튼', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${bandArea}`);
    const band = page.locator('#flow-slot .flowband');
    await expect(band).toHaveAttribute('aria-label', '처음 표준화 진행 — 지금 3단계 남은 용어');
    await expect(band.locator('li')).toHaveText([/모델 등록 끝남엔터티 1 · 속성 3/, /표준 입히기 끝남사전에 있음 0/, /남은 용어조합 가능 3 · 미등록 단어 · 기준 위반 1/, /검증 · 신청/]);
    await expect(band.locator('li.cur')).toHaveAttribute('aria-current', 'step');
    const wiz = band.locator('a[data-flow-act="wiz"]');
    await expect(wiz).toHaveText('용어 자동분석');
    await expect(wiz).toHaveClass(/\bprimary\b/);
    // 배너 순서: 머리 다음 띠
    expect(await page.locator('#flow-slot').evaluate((el) => el.previousElementSibling?.className)).toBe('page-header');
  });

  test('[BH-standardize-054] 엔터티 없는 새 영역(확정한 적 없음)은 ① 모델 등록', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${erpArea}`);
    await expect(page.locator('#chips')).toBeVisible();
    await expect(page.locator('#flow-slot .flowband')).toHaveAttribute('aria-label', '처음 표준화 진행 — 지금 1단계 모델 등록');
    await expect(page.locator('#flow-slot li.cur')).toContainText('아직 엔터티가 없습니다');
  });

  test('[BH-standardize-060][BH-standardize-054] 용어 신청 행을 고르면 [선택 적용] 보조, 예외만 고르면 [선택 적용] 주 버튼 · 띠 버튼 보조', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${bandArea}`);
    const apply = page.locator('#sd-apply');
    const wiz = page.locator('#flow-slot a[data-flow-act="wiz"]');
    const rowOf = (name: string) => page.locator('#rows tr', { hasText: name });
    // 용어 신청(조합 가능)
    await rowOf('부서고객금액').locator('input[type=checkbox]').check();
    await expect(page.locator('#sd-n')).toHaveText('1건 선택');
    await expect(rowOf('부서고객금액').locator('select.sd-proc')).toHaveValue('request_term');
    await expect(apply).not.toHaveClass(/\bprimary\b/);
    await expect(wiz).toHaveClass(/\bprimary\b/);
    // 후보 등록(미등록 단어 — 처리 기본값) — 보조 버튼(F-644)
    await rowOf('부서고객금액').locator('input[type=checkbox]').uncheck();
    await rowOf('빙글코드').locator('input[type=checkbox]').check();
    const cand = rowOf('빙글코드').locator('select.sd-proc option[value="cand_register"]');
    await expect(cand).toBeEnabled();
    await expect(cand).toHaveText('후보 등록');
    await expect(rowOf('빙글코드').locator('select.sd-proc')).toHaveValue('cand_register');
    await expect(page.locator('#sd-prev')).toContainText('1후보 등록');
    await expect(apply).not.toHaveClass(/\bprimary\b/);
    await expect(wiz).toHaveClass(/\bprimary\b/);
    // 예외만 남기기
    await rowOf('빙글코드').locator('select.sd-proc').selectOption('keep_ex');
    await expect(page.locator('#sd-n')).toHaveText('1건 선택');
    await expect(apply).toHaveClass(/\bprimary\b/);
    await expect(wiz).not.toHaveClass(/\bprimary\b/);
  });

  test('[BH-standardize-060] 후보 등록만 골라 [선택 적용] — 실제로 후보가 등록되고(발생 위치 포함) 결과 알림에 보인다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${bandArea}`);
    await page.locator('#rows tr', { hasText: '빙글코드' }).locator('input[type=checkbox]').check();
    await page.locator('#sd-apply').click();
    const dlg = page.locator('#mo-apply');
    await expect(dlg).toContainText('후보 등록 1건');
    await dlg.locator('#ap-go').click();
    await expect(page.locator('#toasts')).toContainText('후보 발생 위치 1건 등록');
    const mod = await apiAs('tmod');
    const l = (await (await mod.get(`/api/v1/candidates?area=${bandArea}`)).json()) as { items: Array<{ kind: string; here: Array<{ ver: number; attrName: string }> }> };
    expect(l.items).toMatchObject([{ kind: 'word', here: [{ ver: 1, attrName: '빙글코드' }] }]);
    await mod.dispose();
  });

  test('[BH-standardize-054] [닫기] — 초점은 켜진 상태 칩, 다시 열어도 그 영역에서는 안 보임', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/standardize?area=${bandArea}&f=unreg`);
    await expect(page.locator('#chips .chip.on')).toHaveAttribute('data-filter', 'unreg');
    await page.locator('#flow-slot [data-flow-x]').click();
    await expect(page.locator('.flowband')).toHaveCount(0);
    await expect(page.locator('#chips .chip.on')).toBeFocused();
    await expect(page.locator('#toasts')).toContainText('‘처음 표준화’ 진행 띠를 닫았습니다');
    await page.reload();
    await expect(page.locator('#chips')).toBeVisible();
    await expect(page.locator('#rows tr').first()).toBeVisible();
    await expect(page.locator('.flowband')).toHaveCount(0);
  });
});
