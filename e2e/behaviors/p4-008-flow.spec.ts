// 표준화 흐름 · 결재 집계 — T-P4-008: G6F4 시간 상한으로 E2E를 못 쓴 MD 행(F-1274)을 실제 화면으로 단언한다.
// 기대 = docs/spec/da-feature-spec/30-metadata-design.md MD-37 · 42 · 56 + 목업 standardize.html · term-wizard.html · approvals.html(집계) · model.html(후보 대기).
// 자료는 API(시스템 · 엑셀 정의서 가져오기 · 사전 신청 · 반려)와 화면으로만(DB 직접 쓰기 없음). 읽기 worker · 공동 편집(collab)은 이 파일이 띄우고 끈다.
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. 사례는 차례로(serial) — 표준 맞추기 판정 행을 앞 사례가 바꾸지 않게 넘김(MD-56)을 먼저 본다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { test } from '../fixtures/account-auth';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx, type DefRow } from '../fixtures/model-def-data';
import { acct, apiLogin, ok, requestDict, type Doc } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
let area = '';
const AREA = 'P4흐름';
// 공통 단어로만 된 사전에 없는 용어(T-COMB) 둘 + 사전에 없는 단어(W-UNREG) 하나
const ROWS: DefRow[] = [
  { table_name: 'P4F_TB', table_logical_name: '흐름시험', column_name: 'DEPT_CUST_AMT', column_logical_name: '부서고객금액', data_type: 'NUMBER', length: '15', pk_yn: 'Y', required: 'Y' },
  { table_name: 'P4F_TB', table_logical_name: '흐름시험', column_name: 'ORD_DEPT_CD', column_logical_name: '주문부서코드', data_type: 'VARCHAR2', length: '10' },
  { table_name: 'P4F_TB', table_logical_name: '흐름시험', column_name: 'BINGLE_CD', column_logical_name: '빙글코드', data_type: 'VARCHAR2', length: '10' },
];
// afterAll은 등록 순서대로 — worker · collab 끄기가 DB 되돌리기보다 먼저
test.afterAll('worker · collab 끄기', async () => {
  stopImportWorker(worker);
  worker = null;
  await stopCollab(collab);
  collab = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker · collab · 시스템 · 엑셀 정의서로 영역 만들기', async ({ baseURL }) => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  worker = await startImportWorker();
  const key = () => ({ 'idempotency-key': randomUUID() });
  const adm = await apiLogin(baseURL!, 'tadm');
  const s = await adm.post('/api/v1/systems', { headers: key(), data: { code: 'ERP', name: '통합ERP', dbms: 'Oracle', dbmsVersion: '19c', schema: 'ERP' } });
  expect(s.status(), await s.text()).toBe(201);
  await adm.dispose();
  const mod = await apiLogin(baseURL!, 'tmod');
  const up = await mod.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: AREA, file: { name: `${AREA}.xlsx`, mimeType: XLSX_MIME, buffer: await defXlsx(ROWS) } } });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  let b: { status: string; rev: number; areaId: string | null } = { status: 'reading', rev: 0, areaId: null };
  await expect.poll(async () => (b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch).status, { timeout: 60_000 }).toBe('ready');
  const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
  const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), ...key() }, data: { planSeq: plan.planSeq } });
  expect(c.status(), await c.text()).toBe(200);
  b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
  area = b.areaId ?? '';
  expect(area, '가져오기로 만든 영역').not.toBe('');
  await expect
    .poll(async () => {
      const l = (await (await mod.get(`/api/v1/areas/${area}/versions/1/std-align`)).json()) as { head: { state: string; counts: { unreg: number } } };
      return `${l.head.state} unreg ${l.head.counts.unreg}`;
    }, { timeout: 90_000 })
    .toBe('fresh unreg 1');
  await mod.dispose();
});
test.beforeEach(() => test.setTimeout(150_000));

const login = async (page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) => {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
};
const rowOf = (page: Page, name: string) => page.locator('#rows tr', { hasText: name });

/* ───────────── MD-56 표준 맞추기 → 용어 자동분석 ───────────── */

test('[MD-56] 용어 자동분석 진입 — 표준 맞추기 할 일 옆 ‘사전에 없는 단어 · 용어 n건 — [용어 자동분석으로 한 번에]’ → 지금 필터의 행을 ① 대상으로(ents · rows) 넘기고 넘겨받은 행 띠', async ({ page, accountAuth }) => {
  await login(page, accountAuth, 'tmod');
  await page.goto(`/standardize?area=${area}`);
  const nodict = page.locator('#nodict');
  await expect(nodict).toBeVisible({ timeout: 30_000 });
  const n = Number(await nodict.locator('b').innerText());
  expect(n, '사전에 없는 단어 · 용어 건수').toBeGreaterThan(0);
  await nodict.getByRole('button', { name: '용어 자동분석으로 한 번에' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('area') === area && !!u.searchParams.get('ents'));
  await expect(page.locator('#ctx-t')).toContainText(`표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 ${n}건(엔터티 1개)`);
});

/* ───────────── MD-42 모델링 중 후보 등록 ───────────── */

test('[MD-42] 모델링 중 후보 등록 — 표준 맞추기 ‘미등록 단어 포함’ 행 → [후보 등록] → 후보 큐(발생 위치), 사전에는 반영되지 않고 모델에 ‘후보 대기’', async ({ page, accountAuth, baseURL }) => {
  await login(page, accountAuth, 'tmod');
  await page.goto(`/standardize?area=${area}`);
  const r = rowOf(page, '빙글코드');
  await r.locator('input[type=checkbox]').check();
  await expect(r.locator('select.sd-proc')).toHaveValue('cand_register');
  await page.locator('#sd-apply').click();
  const dlg = page.locator('#mo-apply');
  await expect(dlg).toContainText('후보 등록 1건');
  await dlg.locator('#ap-go').click();
  await expect(page.locator('#toasts')).toContainText('후보 발생 위치 1건 등록');
  // 후보 큐 — 단어 후보 · 발생 위치(이 영역의 그 속성)
  const c = await apiLogin(baseURL!, 'tda');
  const q = await ok<{ items: Array<{ kind: string; name: string; state: string; here: Array<{ attrName: string }> }>; counts: { open: number } }>(await c.get(`/api/v1/candidates?area=${area}`), '후보 큐');
  const cand = q.items.find((x) => x.here.some((h) => h.attrName === '빙글코드'));
  expect(cand, '그 속성에서 나온 후보').toMatchObject({ kind: 'word', state: 'open' });
  // 사전에는 반영되지 않음
  const s = await ok<{ items: Array<{ kind: string; name: string }> }>(await c.get(`/api/v1/dictionary/search?q=${encodeURIComponent(cand!.name)}`), '사전 찾기');
  await c.dispose();
  expect(s.items.filter((x) => x.name === cand!.name), '후보는 사전에 없다').toEqual([]);
  // 모델 — 준수율 막대 ‘후보 대기 n’(이 영역에서 나온 처리 대기 후보)
  await page.goto(`/model?area=${area}`);
  await expect(page.getByRole('link', { name: /후보 대기/ })).toHaveText(`후보 대기 ${q.counts.open}`, { timeout: 30_000 });
  expect(q.counts.open).toBeGreaterThan(0);
});

/* ───────────── MD-37 신청 · 결재 집계 ───────────── */

test('[MD-37] 신청 · 결재 집계 — 결재함 ‘집계’(DA · 기관 담당자 · Admin만): 상태 건수 · 처리 항목 수 · 평균 처리 시간 · 반려 사유 · 신청자별', async ({ page, accountAuth, baseURL }) => {
  const word = (c: string) => [{ key: 'k', kind: 'word' as const, op: 'add' as const, name: `집계시험${c}`, abbr: `ZQJ${c}`, after: { eng: 'stats test' } }];
  await requestDict(baseURL!, '집계 진행 중', word('A'), 'none', 'tmodin');
  const rj: Doc = await requestDict(baseURL!, '집계 반려', word('B'), 'none', 'tmodin');
  const da: APIRequestContext = await apiLogin(baseURL!, 'tda');
  await ok(await da.post(`/api/v1/approvals/${rj.id}/reject`, { headers: { 'If-Match': String(rj.rev) }, data: { why: 'MD-37 집계 반려 사유' } }), '반려');
  await da.dispose();
  for (const id of ['tda', 'town', 'tadm']) {
    await login(page, accountAuth, id);
    await page.goto('/approvals');
    const box = page.locator('#boxes').getByRole('button', { name: '집계' });
    await expect(box, `${id}에게 집계`).toBeVisible();
    await box.click();
    const st = page.locator('#stats');
    await st.getByRole('group', { name: '집계 기간' }).getByRole('button', { name: '이번 달' }).click();
    await st.getByRole('button', { name: '표준 사전', exact: true }).click();
    await expect(st).toContainText(/신청일 기준 · 문서 \d+건/);
    // 집계는 그 사람이 볼 수 있는 문서만 센다(서버 approval-stats) — Admin은 사전 문서를 볼 수 없어 상자 · 기간 · 유형만 본다
    if (id === 'tadm') continue;
    await expect(st.locator('.kpi .kpi-l')).toHaveText(['진행 중', '완료', '반려 · 회수', '평균 처리 시간', '처리 항목']);
    await expect(st.locator('.kpi').nth(2).locator('.kpi-n')).toHaveText(/^[1-9]\d* · \d+$/);
    await expect(st.locator('.kpi').nth(3).locator('.kpi-s')).toHaveText(/^끝난 문서 [1-9]\d*건 기준$/);
    await expect(st.locator('.kpi').nth(4).locator('.kpi-s')).toHaveText(/^문서 [1-9]\d*건에 든 항목$/);
    await expect(page.getByRole('region', { name: '상태 분포' }).getByRole('row').filter({ hasText: 'MD-37 집계 반려 사유' })).toBeVisible();
    await expect(page.getByRole('region', { name: '요청자별' }).locator('tbody tr').filter({ hasText: acct('tmodin').name })).toHaveCount(1);
  }
  // 모델러에게는 집계가 없다
  await login(page, accountAuth, 'tmodin');
  await page.goto('/approvals?box=stats');
  await expect(page.locator('#boxes').getByRole('button', { name: '집계' })).toHaveCount(0);
});
