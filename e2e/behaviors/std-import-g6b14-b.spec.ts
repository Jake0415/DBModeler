// P2 끝 관문 보강(T-P2-G6B14) — 모델 엑셀 가져오기(정의서, SC-36a /import-excel) 동작 E2E. 실제 브라우저 · 실제 API · 실제 읽기 worker · collab.
// 기대 근거(목업 = 사양 — 구현에서 베끼지 않는다): docs/impl/trace/behaviors/import-excel.json 각 행의 expected 문장 + docs/ux/mockups/import-excel.html · assets/app.js.
// 데이터: 시드에는 시스템이 없다 — tadm이 API로 시스템 ERP · SCM과 영역을 만든다. 엑셀 파일은 실행 중에 만든다(e2e/fixtures/model-def-data.ts defXlsx).
//   기존 영역 · 부모 영역은 tmod가 엑셀을 API로 가져와 만든다. ‘그사이 바뀜’은 다른 연결(collab · 가져오기 API)로 만든다(DB 직접 쓰기 없음).
// 실행 방식: 파일은 기본 모드(시험 하나가 실패해도 다음 시험이 돈다 — 실패 뒤 새 worker는 DB를 다시 만들고 beforeAll이 데이터를 다시 만든다).
//   ‘편집할 수 있는 영역 0개’(BH-023) 사례는 영역이 하나도 없어야 해서 맨 앞 묶음에 둔다. 앞 시험 결과를 쓰는 묶음만 serial.
// 구현이 기대와 다르면 시험은 실패로 남긴다(skip · fixme · 기대 완화 없음).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { attrsOf, deleteEntity, transactAtomic } from '../../packages/model-doc/src/index';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const ENV = parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8'));
const BASE = `http://localhost:${process.env.WEB_PORT || ENV.WEB_PORT || 5173}`;
const SYS = { code: 'ERP', name: '통합ERP' };
const SCM = { code: 'SCM', name: '공급망' };
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
let n = 0;
const key = () => ({ origin: BASE, 'idempotency-key': `g6b14b-${Date.now()}-${n++}` });

type Id = (typeof TEST_ACCOUNTS)[number]['id'];
type Auth = { login: (a: (typeof TEST_ACCOUNTS)[number]) => Promise<unknown> };
interface Row { itemId: string; kind: 'attr' | 'entity'; entityId: string; entityName: string; name: string; phys: string }

const nameOf = (id: Id) => TEST_ACCOUNTS.find((a) => a.id === id)!.name;
async function apiAs(id: Id): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: ENV.TEST_PASSWORD } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return ctx;
}
const col = (t: string, tl: string, c: string, cl: string, type: string, o: DefRow = {}): DefRow => ({ table_name: t, table_logical_name: tl, column_name: c, column_logical_name: cl, data_type: type, ...o });
const one = (t: string, tl: string, c = 'ID', cl = `${tl}아이디`): DefRow[] => [col(t, tl, c, cl, 'NUMBER', { length: '10', pk_yn: 'Y', required: 'Y' })];

/** 엑셀을 API로 올리고(새 영역 또는 기존 영역) 반영 — 새 영역이면 영역 id */
async function importApi(ctx: APIRequestContext, target: { areaName: string } | { areaId: string }, rows: DefRow[]): Promise<string> {
  const mp = 'areaName' in target ? { target: 'new_area', areaName: target.areaName } : { target: 'existing_area', areaId: target.areaId };
  const up = await ctx.post(`/api/v1/systems/${SYS.code}/model-imports`, {
    headers: key(),
    multipart: { ...mp, file: { name: `g6b14-${n}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
  });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
  await expect
    .poll(async () => {
      b = ((await (await ctx.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
      return b.status;
    }, { timeout: 60_000 })
    .toBe('ready');
  const plan = (await (await ctx.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  const c = await ctx.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  b = ((await (await ctx.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
  return b.areaId ?? ('areaId' in target ? target.areaId : '');
}
/** 표준 맞추기 목록으로 엔터티 · 속성 id 찾기(판정이 최신이 될 때까지) */
async function itemsOf(ctx: APIRequestContext, area: string): Promise<Row[]> {
  let items: Row[] = [];
  await expect
    .poll(async () => {
      const r = await ctx.get(`/api/v1/areas/${area}/versions/1/std-align`);
      if (r.status() !== 200) return false;
      const l = (await r.json()) as { head: { state: string; stale: boolean }; items: Row[] };
      items = l.items;
      return l.head.state === 'fresh' && !l.head.stale && items.length > 0;
    }, { timeout: 90_000 })
    .toBe(true);
  return items;
}
async function collabEdit(page: Page, area: string, fn: (work: Parameters<Parameters<typeof transactAtomic>[1]>[0]) => void): Promise<void> {
  const r = await CollabClient.tryOpen({ url: collab!.url, name: `model:${area}:1`, sid: await sidOf(page.context()) });
  expect(r.denied, 'collab 연결').toBeNull();
  const c = r.client;
  try {
    expect(c.readOnly, 'collab 쓰기 가능').toBe(false);
    transactAtomic(c.doc, fn);
    await waitUntil(() => c.acked > 0 || c.of('reject').length > 0, 20_000, 'collab 저장 ACK');
    expect(c.of('reject'), 'collab 저장 거부 없음').toEqual([]);
  } finally {
    c.destroy();
  }
}
async function versionOf(ctx: APIRequestContext, area: string): Promise<{ ver: number; state: string; rev: number }> {
  const vs = ((await (await ctx.get(`/api/v1/areas/${area}/versions`)).json()) as { items: Array<{ ver: number; state: string; rev: number }> }).items;
  const v = vs.find((x) => x.state === 'edit') ?? vs[0];
  expect(v, '작업 버전').toBeTruthy();
  return v!;
}
async function submitVersion(ctx: APIRequestContext, area: string): Promise<string> {
  const post = async (seq: number) => {
    const v = await versionOf(ctx, area);
    return ctx.post(`/api/v1/areas/${area}/versions/${v.ver}/submit`, { headers: { origin: BASE, 'idempotency-key': randomUUID() }, data: { expectedRev: v.rev, expectedSeq: seq, title: 'G6B14 확정 신청', why: 'G6B14 확정 신청' } });
  };
  let r = await post(0);
  if (r.status() === 409) {
    const b = (await r.json()) as { code?: string; detail?: { frozenSeq?: number } };
    if (b.code === 'CONFLICT_STALE_REVISION' && typeof b.detail?.frozenSeq === 'number') r = await post(b.detail.frozenSeq);
  }
  expect(r.status(), `확정 신청 API — ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docId: string }).docId;
}

async function open(page: Page, auth: Auth, id: Id, url = `/import-excel?system=${SYS.code}`) {
  const account = TEST_ACCOUNTS.find((a) => a.id === id);
  if (!account) throw new Error(`시험 계정 없음: ${id}`);
  await auth.login(account);
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto(url);
  await expect(page.locator('h1')).toBeVisible();
}
const step = (page: Page) => page.locator('#steps [aria-current="step"]');
const put = async (page: Page, name: string, buffer: Buffer, mimeType = XLSX_MIME) => page.locator('#xi-file').setInputFiles({ name, mimeType, buffer });
const toastOf = (page: Page, text: string | RegExp) => page.locator('#toasts .toast', { hasText: text }).last();
const dimmed = (l: Locator) => l.evaluate((el) => (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true');
const card = (page: Page, k: string) => page.locator('#xi-sum > div', { has: page.locator('.k', { hasText: k }) }).locator('.v');
/** ② 새 영역 이름 → [다음] → ③ */
async function toPreviewNew(page: Page, file: string, rows: DefRow[], areaName: string) {
  await put(page, file, await defXlsx(rows));
  await expect(step(page)).toContainText('가져올 위치');
  await page.locator('#xi-new').fill(areaName);
  await page.locator('#xi-next').click();
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
}
/** ② 기존 영역 고르기 → [다음] → ③ */
async function toPreviewCur(page: Page, file: string, rows: DefRow[], areaLabel: string) {
  await put(page, file, await defXlsx(rows));
  await expect(step(page)).toContainText('가져올 위치');
  await page.locator('#xi-dst-cur').check();
  await page.locator('#xi-area').selectOption({ label: areaLabel });
  await page.locator('#xi-next').click();
  await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
}

test.beforeAll('읽기 worker · collab · 시스템 ERP · SCM(API)', async () => {
  test.setTimeout(300_000);
  const envProblem = collabEnvProblem();
  if (envProblem) throw new Error(envProblem);
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const adm = await apiAs('tadm');
  for (const s of [SYS, SCM]) {
    const r = await adm.post('/api/v1/systems', { data: { code: s.code, name: s.name, dbms: 'Oracle', dbmsVersion: '19c', schema: s.code }, headers: key() });
    expect(r.status(), await r.text()).toBe(201);
  }
  await adm.dispose();
});
test.afterAll('worker · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  await stopCollab(collab);
  collab = null;
});

// ───────────────────────── ① 영역이 하나도 없을 때(파일 맨 앞) ─────────────────────────
test.describe('영역 없음', () => {
  test('[BH-import-excel-023] 편집할 수 있는 영역이 하나도 없으면 — ‘기존 업무 영역’ 흐리게 + ‘편집할 수 있는 업무 영역이 없습니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    const r = await page.request.get(`/api/v1/systems/${SYS.code}/areas`);
    expect(((await r.json()) as { items: unknown[] }).items.length, 'ERP 영역 0개(파일 맨 앞)').toBe(0);
    await put(page, 'G14없음.xlsx', await defXlsx(one('G14Z_A_M', '없음')));
    await expect(step(page)).toContainText('가져올 위치');
    await expect(page.locator('#xi-dst-cur')).toBeDisabled();
    await expect(page.locator('section[data-step="2"]')).toContainText('편집할 수 있는 업무 영역이 없습니다');
  });
});

// ───────────────────────── ② 단계 이동 · 이름 검사 · 취소 ─────────────────────────
test.describe('단계 · 이름', () => {
  let dupArea = '';
  test.beforeAll('이름이 겹칠 영역(API)', async () => {
    const adm = await apiAs('tadm');
    const a = await adm.post(`/api/v1/systems/${SYS.code}/areas`, { data: { name: 'G14중복', description: '' }, headers: key() });
    expect(a.status(), await a.text()).toBe(201);
    dupArea = ((await a.json()) as { id: string }).id;
    await adm.dispose();
  });

  test('[BH-import-excel-024] 새 이름을 비우고 [다음] — ‘이름을 입력하세요’ · 칸 오류 표시 · 초점, 단계 이동 없음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    await put(page, 'G14이름.xlsx', await defXlsx(one('G14N_A_M', '이름')));
    await expect(step(page)).toContainText('가져올 위치');
    await page.locator('#xi-new').fill('');
    await page.locator('#xi-next').click();
    await expect(page.locator('#xi-new-e')).toHaveText('이름을 입력하세요');
    await expect(page.locator('#xi-new')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#xi-new')).toBeFocused();
    await expect(step(page)).toContainText('가져올 위치');
  });

  test('[BH-import-excel-025] 같은 이름(보관함 포함)이 있을 때 [다음] — ‘이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)’, 단계 이동 없음', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    await put(page, 'G14이름.xlsx', await defXlsx(one('G14N_A_M', '이름')));
    await page.locator('#xi-new').fill('G14중복');
    await page.locator('#xi-next').click();
    await expect(page.locator('#xi-new-e')).toHaveText('이 시스템에 같은 이름의 업무 영역이 있습니다(보관함 포함)', { timeout: 30_000 });
    await expect(step(page)).toContainText('가져올 위치');
  });

  test('[BH-import-excel-028][BH-import-excel-055] [이전] — ③→② · ②→①, 참조 행이 없으면 관계 탭 ‘참조 테이블 · 참조 컬럼이 적힌 행이 없습니다 — …’', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14이전.xlsx', one('G14B_A_M', '이전'), 'G14이전');
    // BH-055 — 참조 행 없음
    await page.locator('#xt-rel').click();
    await expect(page.locator('#xi-rel')).toContainText('참조 테이블 · 참조 컬럼이 적힌 행이 없습니다 — 관계는 가져온 뒤 ERD에서 맺습니다');
    // BH-028
    await page.locator('#xi-back').click();
    await expect(step(page)).toContainText('가져올 위치');
    await page.locator('#xi-back').click();
    await expect(step(page)).toContainText('파일');
  });

  test('[BH-import-excel-004] 아래 고정 줄 — [취소]는 model(?area=)로, ①에서는 [이전] · [다음] 숨김', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/import-excel?system=${SYS.code}&area=${dupArea}`);
    await expect(step(page)).toContainText('파일');
    await expect(page.locator('#xi-back')).toBeHidden();
    await expect(page.locator('#xi-next')).toBeHidden();
    await expect(page.locator('#xi-cancel')).toBeVisible();
    await page.locator('#xi-cancel').click();
    await expect(page).toHaveURL((u) => u.pathname === '/model' && u.searchParams.get('area') === dupArea);
  });
});

// ───────────────────────── ③ 파일 고르기 · 끌어 놓기 · 읽기 ─────────────────────────
test.describe('파일 · 읽기', () => {
  test('[BH-import-excel-007] 올리기 영역에 초점을 두고 Enter · Space — 파일 고르기 창(.xlsx만), 고른 파일을 읽는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    const drop = page.locator('#xi-drop');
    await drop.focus();
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
    expect(fc.isMultiple()).toBe(false);
    expect(await fc.element().getAttribute('accept')).toBe('.xlsx');
    await drop.focus();
    const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press(' ')]);
    await fc2.setFiles({ name: 'G14고르기.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(one('G14F_A_M', '고르기')) });
    await expect(step(page)).toContainText('가져올 위치');
    await expect(page.locator('#xi-file-nm2')).toHaveText('— G14고르기.xlsx');
    // 클릭도 같은 창
    await page.locator('#xi-back').click();
    const [fc3] = await Promise.all([page.waitForEvent('filechooser'), drop.click()]);
    expect(await fc3.element().getAttribute('accept')).toBe('.xlsx');
  });

  test('[BH-import-excel-008] 파일 끌어 오기 · 놓기 — 끌어 오는 동안 영역 강조 · 벗어나면 해제, 놓으면 첫 파일을 읽는다', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod');
    const bytes = [...(await defXlsx(one('G14D_A_M', '끌기')))];
    const dt = await page.evaluateHandle((b) => {
      const d = new DataTransfer();
      d.items.add(new File([new Uint8Array(b)], 'G14끌기.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      d.items.add(new File([new Uint8Array(b)], 'G14둘째.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      return d;
    }, bytes);
    const drop = page.locator('#xi-drop');
    await drop.dispatchEvent('dragenter', { dataTransfer: dt });
    await drop.dispatchEvent('dragover', { dataTransfer: dt });
    await expect(drop).toHaveClass(/\bover\b/);
    await drop.dispatchEvent('dragleave', { dataTransfer: dt });
    await expect(drop).not.toHaveClass(/\bover\b/);
    await drop.dispatchEvent('dragenter', { dataTransfer: dt });
    await drop.dispatchEvent('drop', { dataTransfer: dt });
    await expect(drop).not.toHaveClass(/\bover\b/);
    await expect(step(page)).toContainText('가져올 위치');
    await expect(page.locator('#xi-file-nm2')).toHaveText('— G14끌기.xlsx');
  });

  test('[BH-import-excel-011] 읽는 중 — ‘‘<파일>’ 읽는 중…’, 읽는 사이 다른 파일을 고르면 늦게 끝난 앞 파일 결과는 버린다', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await put(page, 'G14먼저.xlsx', await defXlsx(one('G14S_A_M', '먼저')));
    await page.locator('#xi-new').fill('G14먼저');
    const saw = page.locator('#xi-foot', { hasText: '‘G14먼저.xlsx’ 읽는 중…' }).waitFor({ timeout: 30_000 });
    await page.locator('#xi-next').click();
    await saw;
    // 읽는 사이 다른 파일 — ①로 돌아가 고른다
    await page.locator('#xi-back').click();
    if ((await step(page).textContent())?.includes('가져올 위치')) await page.locator('#xi-back').click();
    await expect(step(page)).toContainText('파일');
    await put(page, 'G14나중.xlsx', await defXlsx(one('G14T_A_M', '나중')));
    await page.locator('#xi-new').fill('G14나중');
    await page.locator('#xi-next').click();
    await expect(step(page)).toContainText('검사 · 미리보기', { timeout: 60_000 });
    await expect(page.locator('#xi-dst-line')).toHaveText('G14나중.xlsx → 새 업무 영역 ‘G14나중’');
    await page.waitForTimeout(3000);
    await expect(page.locator('#xi-dst-line')).toHaveText('G14나중.xlsx → 새 업무 영역 ‘G14나중’');
    await expect(page.locator('#xi-tbl')).not.toContainText('G14S_A_M');
  });

  test('[BH-import-excel-012] 엑셀로 해석할 수 없는 파일 — 오류 배너 ‘‘<파일>’은(는) 엑셀 파일로 읽을 수 없습니다 — .xlsx로 다시 저장해 올리세요’', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    // zip 형식(.xlsx 겉모양)이지만 엑셀 내용이 없는 파일 — 화면 형식 검사는 지나고 해석에서 실패한다
    const zip = new JSZip();
    zip.file('readme.txt', '엑셀이 아닙니다');
    await put(page, 'G14깨짐.xlsx', await zip.generateAsync({ type: 'nodebuffer' }));
    await page.locator('#xi-new').fill('G14깨짐');
    await page.locator('#xi-next').click();
    await expect(page.locator('#xi-ferr')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('#xi-ferr')).toContainText('‘G14깨짐.xlsx’은(는) 엑셀 파일로 읽을 수 없습니다 — .xlsx로 다시 저장해 올리세요');
  });
});

// ───────────────────────── ④ 미리보기 — 다른 영역 참조 · 다른 파일 · 실행 순간 이름 겹침 · 사용자 바뀜 · 표준 예상 ─────────────────────────
test.describe('미리보기', () => {
  test.beforeAll('부모 영역(엑셀 API)', async () => {
    test.setTimeout(240_000);
    const mod = await apiAs('tmod');
    await importApi(mod, { areaName: 'G14부모' }, [col('G14P_DEPT_M', '부모부서', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' })]);
    await mod.dispose();
  });
  const childRows: DefRow[] = [
    col('G14C_EMP_M', '자식사원', 'EMP_NO', '사원번호', 'VARCHAR2', { length: '10', pk_yn: 'Y', required: 'Y' }),
    col('G14C_EMP_M', '자식사원', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10', required: 'Y', fk_ref_table: 'G14P_DEPT_M', fk_ref_column: 'DEPT_CD' }),
  ];

  test('[BH-import-excel-050][BH-import-excel-055] 다른 영역 참조 — ‘다른 영역 참조 N — 고르기’ → 관계 탭 · 탭 초점, 관계 탭 열(부모(다른 영역 ›) → 자식 · FK · 유형 · 선택성 · 처리)', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14자식.xlsx', childRows, 'G14자식');
    const go = page.locator('#xi-sum').getByRole('button', { name: '다른 영역 참조 1 — 고르기' });
    await go.click();
    await expect(page.locator('#xt-rel')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#xt-rel')).toBeFocused();
    const heads = page.locator('#xp-rel thead th');
    await expect(heads.nth(0)).toHaveText('부모');
    await expect(heads.nth(2)).toHaveText('자식');
    await expect(heads.nth(3)).toHaveText('FK 컬럼');
    await expect(heads.nth(4)).toHaveText('유형');
    await expect(heads.nth(5)).toHaveText('선택성');
    await expect(heads.nth(6)).toHaveText('처리');
    const r = page.locator('#xi-rel tr').first();
    await expect(r.locator('td').nth(0)).toContainText('G14부모 ›');
    await expect(r.locator('td').nth(2)).toContainText('G14C_EMP_M');
    await expect(r.locator('td').nth(3)).toHaveText('DEPT_CD→DEPT_CD');
    await expect(r.locator('td').nth(4)).toHaveText('비식별');
    await expect(r.locator('td').nth(5)).toHaveText('반드시 있다');
    await expect(r.getByRole('checkbox', { name: /참조로 가져오기/ })).toBeVisible();
  });

  test('[BH-import-excel-056] ‘참조로 가져오기’ 체크 변경 — 선택을 기억한 채 다시 검사해 ‘만들 관계’ 수가 바뀌고 관계 탭에 머문다(초점 유지)', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14자식2.xlsx', childRows, 'G14자식2');
    await page.locator('#xt-rel').click();
    const box = page.locator('#xi-rel').getByRole('checkbox', { name: /참조로 가져오기/ });
    const was = await box.isChecked();
    const relBefore = (await card(page, '만들 관계').textContent())?.trim();
    const choices = page.waitForResponse((r) => /\/model-imports\/[^/]+\/choices$/.test(new URL(r.url()).pathname) && r.request().method() === 'PUT', { timeout: 30_000 });
    await box.setChecked(!was);
    expect((await choices).status(), '선택 저장 · 다시 검사').toBe(200);
    await expect(card(page, '만들 관계')).not.toHaveText(relBefore ?? '');
    await expect(page.locator('#xt-rel')).toHaveAttribute('aria-selected', 'true');
    await expect(box).toBeFocused();
    await expect(box).toBeChecked({ checked: !was });
  });

  test('[BH-import-excel-066] ③ [다른 파일 올리기] — 읽은 내용 · 검사 결과를 비우고 ①로, 올리기 영역에 초점', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14다른.xlsx', one('G14A_A_M', '다른'), 'G14다른');
    await page.locator('#xi-again').click();
    await expect(step(page)).toContainText('파일');
    await expect(page.locator('#xi-drop')).toBeFocused();
    await expect(page.locator('#xi-file-nm2')).toHaveText('');
    await expect(page.locator('#xi-sum')).toHaveCount(0);
  });

  test('[BH-import-excel-069] 실행 순간 이름이 겹치면 — ②로 돌아가 ‘이름이 겹치거나 만들 권한이 없습니다’', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14경합.xlsx', one('G14X_A_M', '경합'), 'G14경합');
    const adm = await apiAs('tadm');
    const a = await adm.post(`/api/v1/systems/${SYS.code}/areas`, { data: { name: 'G14경합', description: '' }, headers: key() });
    expect(a.status(), await a.text()).toBe(201);
    await adm.dispose();
    await page.locator('#xi-next').click();
    await expect(step(page)).toContainText('가져올 위치', { timeout: 30_000 });
    await expect(page.locator('#xi-new-e')).toHaveText('이름이 겹치거나 만들 권한이 없습니다');
  });

  test('[BH-import-excel-071] 다른 탭에서 로그인 사용자가 바뀐 뒤 [가져오기] — 토스트 ‘다른 탭에서 사용자가 바뀌었습니다(지금 <이름>)…’ + [새로고침], 가져오지 않음', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewNew(page, 'G14바뀜.xlsx', one('G14Y_A_M', '바뀜'), 'G14바뀜');
    const lg = await page.request.post('/api/v1/auth/login', { headers: { origin: BASE }, data: { id: 'tmodin', password: ENV.TEST_PASSWORD } });
    expect(lg.status()).toBe(200);
    await page.locator('#xi-next').click();
    const t = toastOf(page, '다른 탭에서 사용자가 바뀌었습니다');
    await expect(t).toContainText(`다른 탭에서 사용자가 바뀌었습니다(지금 ${nameOf('tmodin')}) — 새로고침한 뒤 다시 처리하세요`);
    await expect(t.getByRole('button', { name: '새로고침' })).toBeVisible();
    await expect(step(page)).toContainText('검사 · 미리보기');
    const areas = ((await (await page.request.get(`/api/v1/systems/${SYS.code}/areas`)).json()) as { items: Array<{ name: string }> }).items;
    expect(areas.map((a) => a.name), '가져오지 않음 — 영역 없음').not.toContain('G14바뀜');
  });

  test('[BH-import-excel-090] 검사가 끝나면 — 띠 ‘사전 기준 표준 예상 n%(가져올 컬럼 N개 중 m개가 사전 용어) · 사전에 없는 용어 n개 · 미등록 단어 n개…’, 50% 미만이면 경고 + [사전 엑셀 일괄]', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    // 고객명 = 사전 용어 · 부서코드 = 사전 단어로만(용어 없음) · 빙글코드 = 미등록 단어 ‘빙글’
    await toPreviewNew(page, 'G14예상.xlsx', [
      col('G14Q_A_M', '예상', 'CUST_NM', '고객명', 'VARCHAR2', { length: '100', pk_yn: 'Y', required: 'Y' }),
      col('G14Q_A_M', '예상', 'DEPT_CD', '부서코드', 'VARCHAR2', { length: '10' }),
      col('G14Q_A_M', '예상', 'BG_CD', '빙글코드', 'VARCHAR2', { length: '10' }),
    ], 'G14예상');
    const body = page.locator('section[data-step="3"]');
    await expect(body).toContainText('사전 기준 표준 예상 33%(가져올 컬럼 3개 중 1개가 사전 용어)');
    await expect(body).toContainText('사전에 없는 용어(단어는 있음) 1개');
    await expect(body).toContainText('미등록 단어 1개');
    await expect(body).toContainText('빙글');
    await expect(body).toContainText('가져온 뒤 표준 맞추기 → 용어 자동분석');
    await expect(body).toContainText('예상 표준률이 50% 미만입니다 — 사전을 먼저 채우면 표준 맞추기에서 더 많이 해결됩니다.');
    await expect(body.getByRole('link', { name: '사전 엑셀 일괄' })).toHaveAttribute('href', /excel-import/);
  });
});

// ───────────────────────── ⑤ 기존 영역 추가만 — 다시 검사 · 추가할 것 없음 · 그사이 바뀜 · 완료 뒤 취소 막힘 ─────────────────────────
test.describe('기존 영역', () => {
  let area = '';
  const LABEL = 'G14기존 · v1';
  test.beforeAll('기존 영역(엑셀 API) — 테이블 둘', async () => {
    test.setTimeout(240_000);
    const mod = await apiAs('tmod');
    area = await importApi(mod, { areaName: 'G14기존' }, [...one('G14E_A_M', '기존가'), ...one('G14E_B_M', '기존나')]);
    await itemsOf(mod, area);
    await mod.dispose();
  });

  test('[BH-import-excel-086] 막는 오류는 없지만 추가할 테이블이 없을 때 — [가져오기] 흐리게 + ‘추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있습니다’', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewCur(page, 'G14없음추가.xlsx', one('G14E_A_M', '기존가'), LABEL);
    expect(await dimmed(page.locator('#xi-next')), '[가져오기] 흐리게').toBe(true);
    await expect(page.locator('#xi-foot')).toContainText('추가할 테이블이 없습니다 — 모두 이 시스템에 이미 있습니다');
  });

  test('[BH-import-excel-085] 이미 있음 띠 [다시 검사] — 같은 파일을 지금 모델로 다시 판정(다른 탭에서 지운 엔터티는 ‘이미 있음’에서 빠짐) · 보던 탭 유지 · 토스트 · 초점', async ({ page, accountAuth }) => {
    test.setTimeout(150_000);
    await open(page, accountAuth, 'tmod');
    // 이미 있는 G14E_A_M + 새 G14E_N1_M
    await toPreviewCur(page, 'G14다시.xlsx', [...one('G14E_A_M', '기존가'), ...one('G14E_N1_M', '새하나')], LABEL);
    await expect(page.locator('#xi-exist')).toBeVisible();
    await page.locator('#xt-tbl').click();
    await expect(page.locator('#xi-tbl tr', { hasText: 'G14E_A_M' })).toContainText('이미 있음');
    // 다른 연결에서 G14E_A_M 엔터티를 지운다
    const ent = (await itemsOf(page.request, area)).find((r) => r.entityName === '기존가');
    expect(ent, '엔터티 기존가').toBeTruthy();
    await collabEdit(page, area, (w) => {
      deleteEntity(w, ent!.entityId, { by: 'tmod' });
    });
    await page.locator('#xi-recheck').click();
    await expect(toastOf(page, '같은 파일을 지금 모델 기준으로 다시 검사했습니다')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#xt-tbl')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#xi-tbl tr', { hasText: 'G14E_A_M' })).not.toContainText('이미 있음');
    // 띠가 없어지면 제목, 남으면 [다시 검사]에 초점
    if (await page.locator('#xi-recheck').count()) await expect(page.locator('#xi-recheck')).toBeFocused();
    else await expect(page.locator('#xi-h3')).toBeFocused();
  });

  test('[BH-import-excel-070][BH-import-excel-004] 기존 영역 [가져오기] — 그사이 바뀌면 추가 계획 탭 · 초점 · 토스트로 멈춤, 다시 누르면 새 테이블만 추가(수정 번호 +1) → ④ · 감사 로그 ‘추가만 · 테이블 N · 추가 안 함 n · 관계 n’, ④에서 고정 줄 버튼 숨김', async ({ page, accountAuth }) => {
    test.setTimeout(180_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewCur(page, 'G14추가.xlsx', [...one('G14E_B_M', '기존나'), ...one('G14E_N2_M', '새둘'), ...one('G14E_N3_M', '새셋')], LABEL);
    // 그사이 다른 가져오기(API)가 G14E_N2_M을 먼저 추가
    const other = await apiAs('tmodin');
    await importApi(other, { areaId: area }, one('G14E_N2_M', '새둘'));
    await other.dispose();
    await page.locator('#xi-next').click();
    await expect(toastOf(page, '그사이 모델이 바뀌어')).toContainText('그사이 모델이 바뀌어 추가 · 제외 · 되살릴 대상이나 부모 연결이 달라졌습니다 — 바뀐 추가 계획을 확인한 뒤 다시 누르세요', { timeout: 30_000 }); // 목업 import-excel.html 문구(동작 문장은 ‘되살릴’을 줄여 씀)
    await expect(page.locator('#xt-plan')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#xt-plan')).toBeFocused();
    await expect(step(page)).toContainText('검사 · 미리보기');
    const revBefore = (await versionOf(page.request, area)).rev;
    await page.locator('#xi-next').click();
    await expect(step(page)).toContainText('완료', { timeout: 60_000 });
    expect((await versionOf(page.request, area)).rev, '수정 번호 +1').toBe(revBefore + 1);
    const names = (await itemsOf(page.request, area)).map((r) => r.entityName);
    expect(names).toContain('새셋');
    expect(names.filter((x) => x === '새둘').length, '새둘은 한 번만').toBe(1);
    // BH-004 — ④ 완료에서는 [취소] · [이전] · [다음] 숨김
    await expect(page.locator('#xi-cancel')).toBeHidden();
    await expect(page.locator('#xi-back')).toBeHidden();
    await expect(page.locator('#xi-next')).toBeHidden();
    // 감사 로그
    const adm = await apiAs('tadm');
    const ev = ((await (await adm.get('/api/v1/audit/events?limit=100&kind=model')).json()) as { items: unknown[] }).items;
    await adm.dispose();
    expect(JSON.stringify(ev)).toMatch(/추가만 · 테이블 1 · 추가 안 함 2 · 관계 0/);
  });

  test('[BH-import-excel-078] ④ [가져오기 취소] — 가져온 뒤 다른 편집이 있었으면 흐리게 + ‘가져온 뒤 다른 편집이 있어 되돌릴 수 없습니다 — 모델에서 직접 고치세요.’', async ({ page, accountAuth }) => {
    test.setTimeout(150_000);
    await open(page, accountAuth, 'tmod');
    await toPreviewCur(page, 'G14취소막힘.xlsx', one('G14E_N4_M', '새넷'), LABEL);
    await page.locator('#xi-next').click();
    await expect(step(page)).toContainText('완료', { timeout: 60_000 });
    // 가져온 뒤 다른 편집(다른 연결)
    const it = (await itemsOf(page.request, area)).find((r) => r.entityName === '기존나' && r.kind === 'attr');
    expect(it, '기존나 속성').toBeTruthy();
    await collabEdit(page, area, (w) => attrsOf(w, it!.entityId)!.get(it!.itemId)!.set('desc', '가져온 뒤 편집'));
    await page.locator('#xi-undo').click();
    await expect(page.locator('#xi-undo-t')).toContainText('가져온 뒤 다른 편집이 있어 되돌릴 수 없습니다 — 모델에서 직접 고치세요.', { timeout: 30_000 });
    expect(await dimmed(page.locator('#xi-undo')), '[가져오기 취소] 흐리게').toBe(true);
  });
});

// ───────────────────────── ⑥ 잠긴 영역 — 들어온 영역 · 고른 영역 ─────────────────────────
test.describe('잠긴 영역', () => {
  let area = '';
  test.beforeAll('잠글 영역(엑셀 API · 설명 있음) · 화면으로 표준 적용(확정 신청의 모델 검증을 지나게)', async ({ browser }) => {
    test.setTimeout(300_000);
    const mod = await apiAs('tmod');
    area = await importApi(mod, { areaName: 'G14잠긴' }, [
      { table_name: 'G14L_A_M', table_logical_name: '잠긴고객', table_description: '잠긴고객 정보를 관리하는 시험용 테이블입니다', column_name: 'CUST_NO', column_logical_name: '고객번호', data_type: 'VARCHAR2', length: '10', pk_yn: 'Y', required: 'Y', description: '고객번호 값을 담는 시험용 컬럼입니다' },
    ]);
    await itemsOf(mod, area);
    await mod.dispose();
    const ctx = await browser.newContext({ baseURL: BASE, viewport: { width: 1920, height: 1080 } });
    expect((await ctx.request.post('/api/v1/auth/login', { headers: { origin: BASE }, data: { id: 'tmod', password: ENV.TEST_PASSWORD } })).status()).toBe(200);
    const p = await ctx.newPage();
    await p.goto(`/standardize?area=${area}`);
    const row = p.locator('#rows tr[data-id]', { hasText: '고객번호' });
    await row.locator('input[type=checkbox]').check();
    await p.locator('#sd-apply').click();
    await p.locator('#mo-apply #ap-go').click();
    await expect(p).toHaveURL((u) => u.pathname === '/model', { timeout: 60_000 });
    await ctx.close();
  });
  /** 아직 작업 중이면 확정 신청으로 잠근다(다른 연결) */
  async function lock() {
    const mod = await apiAs('tmod');
    if ((await versionOf(mod, area)).state === 'edit') await submitVersion(mod, area);
    await mod.dispose();
  }

  test('[BH-import-excel-026] 고른 기존 영역을 지금 올릴 수 없을 때 [다음] — ‘이 업무 영역은 지금 올릴 수 없습니다’, 영역 선택으로 초점', async ({ page, accountAuth }) => {
    test.setTimeout(120_000);
    await open(page, accountAuth, 'tmod');
    await put(page, 'G14잠금.xlsx', await defXlsx(one('G14L_B_M', '잠금')));
    await page.locator('#xi-dst-cur').check();
    await page.locator('#xi-area').selectOption({ label: 'G14잠긴 · v1' });
    // 고른 뒤 확정 신청으로 잠긴다(다른 연결)
    await lock();
    await page.locator('#xi-next').click();
    await expect(page.locator('#xi-area-e')).toContainText('이 업무 영역은 지금 올릴 수 없습니다', { timeout: 30_000 });
    await expect(page.locator('#xi-area')).toBeFocused();
    await expect(step(page)).toContainText('가져올 위치');
  });

  test('[BH-import-excel-022] 들어온 영역이 잠겨 있으면 — 경고 ‘들어온 영역 ‘<이름>’은(는) <이유>이라 올릴 수 없습니다 — 새 업무 영역이나 다른 영역을 고르세요’', async ({ page, accountAuth }) => {
    await lock();
    await open(page, accountAuth, 'tmod', `/import-excel?system=${SYS.code}&area=${area}`);
    await put(page, 'G14들어온.xlsx', await defXlsx(one('G14L_C_M', '들어온')));
    await expect(step(page)).toContainText('가져올 위치');
    await expect(page.locator('#xi-from-lock')).toBeVisible();
    await expect(page.locator('#xi-from-lock')).toHaveText(/^들어온 영역 ‘G14잠긴’은\(는\) .+이라 올릴 수 없습니다 — 새 업무 영역이나 다른 영역을 고르세요$/);
  });
});

// ───────────────────────── ⑦ 대상 시스템 · 영역 — 주소의 시스템과 다른 시스템으로 열림 ─────────────────────────
test.describe('대상 시스템', () => {
  let erpArea = '';
  test.beforeAll('ERP 영역(API)', async () => {
    const adm = await apiAs('tadm');
    const a = await adm.post(`/api/v1/systems/${SYS.code}/areas`, { data: { name: 'G14대상', description: '' }, headers: key() });
    expect(a.status(), await a.text()).toBe(201);
    erpArea = ((await a.json()) as { id: string }).id;
    await adm.dispose();
  });

  test('[BH-import-excel-099] 주소의 요청 시스템(SCM)이 다른 시스템(ERP)으로 바뀌어 열리면 — 가져오기를 막고 ‘요청한 시스템(X)은 … — 가져올 수 없습니다. 지금 시스템은 Y입니다’', async ({ page, accountAuth }) => {
    await open(page, accountAuth, 'tmod', `/import-excel?system=${SCM.code}&area=${erpArea}`);
    await expect(page.locator('body')).toContainText(`요청한 시스템(${SCM.name})은`, { timeout: 30_000 });
    await expect(page.locator('body')).toContainText('가져올 수 없습니다');
    await expect(page.locator('body')).toContainText(`지금 시스템은 ${SYS.name}입니다`);
    // 가져오기를 막는다 — 올리기 영역이 없거나 흐리게
    const drop = page.locator('#xi-drop');
    if (await drop.count()) expect(await dimmed(drop), '올리기 영역 흐리게').toBe(true);
  });
});
