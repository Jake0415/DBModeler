// 표준화 흐름 · 결재 집계 — T-P4-008: G6F4 시간 상한으로 E2E를 못 쓴 MD 행(F-1274)을 실제 화면으로 단언한다.
// 기대 = docs/spec/da-feature-spec/30-metadata-design.md MD-37 · 42 · 56 + 목업 standardize.html · term-wizard.html · approvals.html(집계) · model.html(후보 대기).
// 자료는 API(시스템 · 엑셀 정의서 가져오기 · 사전 신청 · 반려)와 화면으로만(DB 직접 쓰기 없음). 읽기 worker · 공동 편집(collab)은 이 파일이 띄우고 끈다.
// 파일 시작 · 끝에 DB를 시드 TEMPLATE에서 다시 만든다. 사례는 차례로(serial) — 표준 맞추기 판정 행을 앞 사례가 바꾸지 않게 넘김(MD-56)을 먼저 보고, 판정 행을 바꾸는 후보 등록(MD-42)은 맨 끝.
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


/** 저장한 분석(term-draft)을 비운다 — 넘긴 행이 ‘하던 분석 이어서’ 선택 없이 ②로 바로 가게 */
async function clearDraft(baseURL: string): Promise<void> {
  const c = await apiLogin(baseURL, 'tmod');
  const me = await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '내 정보');
  await c.delete(`/api/v1/areas/${area}/term-draft`, { headers: { 'x-neodb-actor': me.id } });
  await c.dispose();
}
/** ② 분석 결과 표의 행(속성 논리명) */
const resRow = (page: Page, name: string) => page.locator('#r-rows tr').filter({ has: page.locator(`td.tw-nm[title="${name}"]`) });
const COMB = ['부서고객금액', '주문부서코드'];
const UNREG = '빙글코드';
/** ② 에서 넘긴 행만 포함 — 포함 n건 · 넘긴 행은 체크 · 넘기지 않은 행은 표에 있어도 체크 없음 */
async function onlyPassed(page: Page, n: number, passed: string[], other: string[]) {
  await expect(page.locator('#p2')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#ctx-t')).toHaveText(`표준 맞추기에서 넘겨받은 사전에 없는 단어 · 용어 ${n}건(엔터티 1개) — ② 분석 결과에서 이 행들만 포함해 둡니다.`);
  await expect(page.locator('#foot-note')).toContainText(`포함 ${n}건`);
  for (const n of passed) await expect(resRow(page, n).getByRole('checkbox'), `${n}은 넘긴 행 — 포함`).toBeChecked();
  for (const n of other) {
    await expect(resRow(page, n), `${n}은 같은 엔터티의 분석 대상 행`).toHaveCount(1);
    await expect(resRow(page, n).getByRole('checkbox'), `${n}은 넘기지 않은 행 — 미포함`).not.toBeChecked();
  }
}

/* ───────────── MD-56 표준 맞추기 → 용어 자동분석 ───────────── */

test('[MD-56] 용어 자동분석 진입 — 고른 행이 없으면 지금 필터의 행만 ① 대상(ents · rows)으로 넘겨 ②로 바로 분석, 같은 엔터티의 다른 행은 포함하지 않음', async ({ page, accountAuth, baseURL }) => {
  await clearDraft(baseURL!);
  await login(page, accountAuth, 'tmod');
  await page.goto(`/standardize?area=${area}&f=comb`);
  // 필터 ‘조합 가능’ — 사전에 없는 용어(속성 둘 + 엔터티 이름)만 보이고, 사전에 없는 단어 행(빙글코드)은 필터 밖
  for (const n of COMB) await expect(rowOf(page, n)).toHaveCount(1, { timeout: 30_000 });
  await expect(rowOf(page, UNREG)).toHaveCount(0);
  const vis = await page.locator('#rows tr[data-id]').count();
  expect(vis, '필터의 행').toBeGreaterThanOrEqual(COMB.length);
  await page.locator('#nodict').getByRole('button', { name: '용어 자동분석으로 한 번에' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('area') === area && !!u.searchParams.get('ents') && !!u.searchParams.get('rows'));
  await onlyPassed(page, vis, COMB, [UNREG]);
});

test('[MD-56] 용어 자동분석 진입 — 고른 행이 있으면 그 행만 넘겨 ②에서 그 행만 포함', async ({ page, accountAuth, baseURL }) => {
  await clearDraft(baseURL!);
  await login(page, accountAuth, 'tmod');
  await page.goto(`/standardize?area=${area}`);
  await expect(rowOf(page, UNREG)).toHaveCount(1, { timeout: 30_000 });
  await rowOf(page, UNREG).locator('input[type=checkbox]').check();
  await page.locator('#nodict').getByRole('button', { name: '용어 자동분석으로 한 번에' }).click();
  await expect(page).toHaveURL((u) => u.pathname === '/term-wizard' && u.searchParams.get('area') === area && !!u.searchParams.get('rows'));
  await onlyPassed(page, 1, [UNREG], COMB);
});

/* ───────────── MD-37 신청 · 결재 집계 ───────────── */

interface Stats {
  docs: number;
  all: number | null;
  live: number;
  done: number;
  rejected: number;
  withdrawn: number;
  ended: number;
  items: number;
  byReq: string[];
}
/** 결재함 › 집계 화면을 읽는다(그 기간 · ‘표준 사전’) — 문서 0건이면 KPI 대신 빈 상태 */
async function readStats(page: Page): Promise<Stats> {
  const st = page.locator('#stats');
  const text = await st.innerText();
  const m = /신청일 기준 · 문서 (\d+)건(?: \(전체 기간 (\d+)건\))?/.exec(text);
  expect(m, `집계 머리 문장: ${text.slice(0, 200)}`).toBeTruthy();
  const docs = Number(m![1]);
  const all = m![2] ? Number(m![2]) : null;
  const none = ['0', '0', '0', '0', '0', '0', '0'];
  if (!docs) return { docs, all, live: 0, done: 0, rejected: 0, withdrawn: 0, ended: 0, items: 0, byReq: none };
  const n = await st.locator('.kpi .kpi-n').allInnerTexts();
  const sub = await st.locator('.kpi .kpi-s').allInnerTexts();
  const [rej, wd] = n[2]!.split('·').map((x) => Number(x.trim()));
  const ended = /끝난 문서 (\d+)건 기준/.exec(sub[3]!);
  const req = page.getByRole('region', { name: '요청자별' }).locator('tbody tr').filter({ hasText: acct('tmodin').name });
  const byReq = (await req.count()) ? (await req.locator('td').allInnerTexts()).slice(1, 8).map((x) => x.trim()) : none;
  return { docs, all, live: Number(n[0]), done: Number(n[1]), rejected: rej!, withdrawn: wd!, ended: ended ? Number(ended[1]) : 0, items: Number(n[4]), byReq };
}
type Period = '이번 주' | '이번 달' | '전체';
async function openStats(page: Page, accountAuth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) {
  await login(page, accountAuth, id);
  await page.goto('/approvals');
  const box = page.locator('#boxes').getByRole('button', { name: '집계' });
  await expect(box, `${id}에게 집계`).toBeVisible();
  await box.click();
  await page.locator('#stats').getByRole('button', { name: '표준 사전', exact: true }).click();
}
async function periodStats(page: Page, p: Period): Promise<Stats> {
  const st = page.locator('#stats');
  await st.getByRole('group', { name: '집계 기간' }).getByRole('button', { name: p }).click();
  await expect(st.getByRole('group', { name: '집계 기간' }).getByRole('button', { name: p })).toHaveAttribute('aria-pressed', 'true');
  await expect(st.getByRole('button', { name: '표준 사전', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // 그 기간의 응답이 온 뒤(aria-busy 풀림) — 전체는 ‘전체 기간 · …’, 이번 주 · 이번 달은 ‘m/d ~ 오늘 · … (전체 기간 n건)’
  await expect(st).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(st.locator('.st-bar .caption')).toHaveText(p === '전체' ? /^전체 기간 · 신청일 기준 · 문서 \d+건$/ : /^\d+\/\d+ ~ 오늘 · 신청일 기준 · 문서 \d+건 \(전체 기간 \d+건\)$/);
  return readStats(page);
}

/** 목업 approvals.html 278줄 dur — 평균 처리 시간 표시(분 · 시간 · 일) */
const dur = (ms: number) => (ms < 36e5 ? `${Math.max(1, Math.round(ms / 6e4))}분` : ms < 48 * 36e5 ? `${(ms / 36e5).toFixed(1)}시간` : `${(ms / 864e5).toFixed(1)}일`);
const PERIOD_Q: Record<Period, string> = { '이번 주': 'week', '이번 달': 'month', 전체: 'all' };
/** 그 사람 · 그 기간의 끝난 문서 수와 평균(ms) — 기준값(신청 전)으로만 쓴다 */
async function rawAvg(baseURL: string, id: string): Promise<Record<Period, { ended: number; avgMs: number | null }>> {
  const c = await apiLogin(baseURL, id);
  const out = {} as Record<Period, { ended: number; avgMs: number | null }>;
  for (const p of ['이번 주', '이번 달', '전체'] as const) {
    const s = await ok<{ ended: number; avgMs: number | null }>(await c.get(`/api/v1/approval-stats?period=${PERIOD_Q[p]}&type=dict`), `${id} ${p} 집계`);
    out[p] = { ended: s.ended, avgMs: s.avgMs };
  }
  await c.dispose();
  return out;
}

test('[MD-37] 신청 · 결재 집계 — 결재함 ‘집계’(DA · 기관 담당자 · Admin): 기간별 상태 건수 · 처리 항목 수 · 평균 처리 시간 · 반려 사유 · 신청자별이 실제 문서대로, Admin은 볼 수 있는 사전 문서가 없어 0건', async ({ page, accountAuth, baseURL }) => {
  const VIEWERS = ['tda', 'town'] as const;
  // 신청 전 — 각 기간의 값
  const before = new Map<string, Record<Period, Stats>>();
  for (const id of VIEWERS) {
    await openStats(page, accountAuth, id);
    before.set(id, { '이번 주': await periodStats(page, '이번 주'), '이번 달': await periodStats(page, '이번 달'), 전체: await periodStats(page, '전체') });
  }
  const avgBefore = new Map<string, Awaited<ReturnType<typeof rawAvg>>>();
  for (const id of VIEWERS) avgBefore.set(id, await rawAvg(baseURL!, id));
  // 알려진 문서 둘 — 진행 중(항목 2) · 반려(항목 1, 사유)
  const word = (c: string) => ({ key: `k${c}`, kind: 'word' as const, op: 'add' as const, name: `집계시험${c}`, abbr: `ZQJ${c}`, after: { eng: 'stats test' } });
  await requestDict(baseURL!, '집계 진행 중', [word('A'), word('C')], 'none', 'tmodin');
  const rj: Doc = await requestDict(baseURL!, '집계 반려', [word('B')], 'none', 'tmodin');
  const da: APIRequestContext = await apiLogin(baseURL!, 'tda');
  // 경과 시간을 시험이 만든다 — 신청 뒤 6초 기다렸다 반려(처리 시간 ≥ 6초인 끝난 문서)
  await page.waitForTimeout(6_000);
  await ok(await da.post(`/api/v1/approvals/${rj.id}/reject`, { headers: { 'If-Match': String(rj.rev) }, data: { why: 'MD-37 집계 반려 사유' } }), '반려');
  // 이 문서의 처리 시간 = 신청(createdAt) → 마지막 처리(doneAt)
  const rjDoc = await ok<{ createdAt: string; doneAt: string | null; step: string }>(await da.get(`/api/v1/approvals/${rj.id}`), '반려 문서');
  await da.dispose();
  expect(rjDoc.step).toBe('rejected');
  const took = Date.parse(rjDoc.doneAt!) - Date.parse(rjDoc.createdAt);
  expect(took, '반려 문서 처리 시간(ms)').toBeGreaterThanOrEqual(6_000);

  // DA · 기관 담당자 — 기간마다 두 문서만큼 늘어난다(진행 중 +1 · 반려 +1 · 항목 +3 · 끝난 문서 +1 · 신청자 행)
  for (const id of VIEWERS) {
    await openStats(page, accountAuth, id);
    await expect(page.locator('#stats .kpi .kpi-l')).toHaveText(['진행 중', '완료', '반려 · 회수', '평균 처리 시간', '처리 항목']);
    const b = before.get(id)!;
    const total = b['전체'].docs + 2;
    for (const p of ['이번 주', '이번 달', '전체'] as const) {
      const x = b[p];
      await expect(async () => {
        const a = await periodStats(page, p);
        expect(a, `${id} ${p}`).toMatchObject({ docs: x.docs + 2, live: x.live + 1, done: x.done, rejected: x.rejected + 1, withdrawn: x.withdrawn, ended: x.ended + 1, items: x.items + 3 });
        // 기간 필터 — 이번 주 · 이번 달은 전체 기간 건수를 함께, 전체는 따로 적지 않음
        expect(a.all, `${id} ${p} 전체 기간 건수`).toBe(p === '전체' ? null : total);
        expect(a.docs, `${id} ${p} ≤ 전체`).toBeLessThanOrEqual(total);
        // 신청자별 — tmodin 행: 전체 +2 · 진행 중 +1 · 기한 넘김 같음 · 완료 같음 · 반려 +1 · 회수 같음 · 항목 +3
        const d = [2, 1, 0, 0, 1, 0, 3];
        expect(a.byReq, `${id} ${p} 요청자별 ${acct('tmodin').name}`).toEqual(x.byReq.map((v, i) => String(Number(v) + d[i]!)));
        // 평균 처리 시간 — 기존 끝난 문서 n건의 합 + 이 반려 문서의 처리 시간을 n+1로 나눈 값(목업 표시 dur). 기존 평균의 반올림(±0.5ms × n)만 허용
        const v = avgBefore.get(id)![p];
        const sum = (v.avgMs ?? 0) * v.ended + took;
        const lo = (sum - 0.5 * v.ended) / (v.ended + 1) - 0.5;
        const hi = (sum + 0.5 * v.ended) / (v.ended + 1) + 0.5;
        const shown = await page.locator('#stats .kpi').nth(3).locator('.kpi-n').innerText();
        expect([dur(Math.ceil(lo)), dur(Math.floor(hi))], `${id} ${p} 평균 처리 시간 — 기존 ${v.ended}건 평균 ${v.avgMs}ms + 반려 ${took}ms`).toContain(shown.trim());
        if (v.ended === 0) expect(shown.trim(), `${id} ${p} 끝난 문서가 이 반려 하나`).toBe(dur(took));
      }).toPass({ timeout: 30_000 });
    }
    // 화면은 분 단위라 값 자체도 — 기간마다 끝난 문서 n+1건 · 평균(ms)이 위 계산 범위 안
    const after = await rawAvg(baseURL!, id);
    for (const p of ['이번 주', '이번 달', '전체'] as const) {
      const v = avgBefore.get(id)![p];
      const sum = (v.avgMs ?? 0) * v.ended + took;
      expect(after[p].ended, `${id} ${p} 끝난 문서`).toBe(v.ended + 1);
      expect(after[p].avgMs!, `${id} ${p} 평균(ms)`).toBeGreaterThanOrEqual((sum - 0.5 * v.ended) / (v.ended + 1) - 0.5);
      expect(after[p].avgMs!, `${id} ${p} 평균(ms)`).toBeLessThanOrEqual((sum + 0.5 * v.ended) / (v.ended + 1) + 0.5);
    }
    await expect(page.locator('#stats .kpi').nth(3).locator('.kpi-s')).toHaveText(`끝난 문서 ${b['전체'].ended + 1}건 기준`);
    await expect(page.locator('#stats .kpi').nth(4).locator('.kpi-s')).toHaveText(`문서 ${total}건에 든 항목`);
    await expect(page.getByRole('region', { name: '상태 분포' }).getByRole('row').filter({ hasText: 'MD-37 집계 반려 사유' })).toContainText('문서 반려');
  }

  // Admin — 집계 상자는 있으나 PERMS appr.viewall(DA · 기관 담당자 · 감리)이 없고 품의자 · 결재선도 아니라 사전 문서 0건(15-rbac §1 결재 · §2)
  await openStats(page, accountAuth, 'tadm');
  for (const p of ['이번 주', '이번 달', '전체'] as const) {
    const a = await periodStats(page, p);
    expect(a.docs, `Admin ${p} 문서`).toBe(0);
    expect(a.all, `Admin ${p} 전체 기간 건수`).toBe(p === '전체' ? null : 0);
    await expect(page.locator('#stats .kpi')).toHaveCount(0);
    await expect(page.locator('#stats')).toContainText(`${p === '전체' ? '전체' : p}에 들어온 표준 사전 문서가 없습니다. 기간을 넓혀 보세요.`);
  }
  // 모델러에게는 집계가 없다
  await login(page, accountAuth, 'tmodin');
  await page.goto('/approvals?box=stats');
  await expect(page.locator('#boxes').getByRole('button', { name: '집계' })).toHaveCount(0);
});

/* ───────────── MD-42 모델링 중 후보 등록 ───────────── */

test('[MD-42] 모델링 중 후보 등록 — 표준 맞추기 ‘미등록 단어 포함’ 행 → [후보 등록] → 후보 큐(그 속성이 발생 위치), 사전에는 반영되지 않고 그 모델 속성에 ‘후보 대기’', async ({ page, accountAuth, baseURL }) => {
  // 등록 전 — 그 속성의 안정 id · 판정(미등록 단어)
  const m = await apiLogin(baseURL!, 'tmod');
  const list = await ok<{ items: Array<{ itemId: string; entityId: string; name: string; code: string }> }>(await m.get(`/api/v1/areas/${area}/versions/1/std-align?limit=500`), '표준 맞추기 목록');
  await m.dispose();
  const attr = list.items.find((x) => x.name === UNREG)!;
  expect(attr, '빙글코드 속성').toBeTruthy();
  expect(attr.code).toBe('W-UNREG');

  await login(page, accountAuth, 'tmod');
  await page.goto(`/standardize?area=${area}`);
  const r = rowOf(page, UNREG);
  await expect(r).toContainText('미등록 단어 ‘빙글’', { timeout: 30_000 });
  await r.locator('input[type=checkbox]').check();
  await expect(r.locator('select.sd-proc')).toHaveValue('cand_register');
  await page.locator('#sd-apply').click();
  const dlg = page.locator('#mo-apply');
  await expect(dlg).toContainText('후보 등록 1건');
  await dlg.locator('#ap-go').click();
  await expect(page.locator('#toasts')).toContainText('후보 발생 위치 1건 등록');

  // 후보 큐 — 단어 후보 ‘빙글’ 하나, 발생 위치는 이 영역의 바로 그 속성(id)
  const c = await apiLogin(baseURL!, 'tda');
  type Cand = { id: string; kind: string; name: string; state: string; here: Array<{ attrId: string | null; attrName: string | null; entId: string }> };
  const q = await ok<{ items: Cand[]; counts: { open: number } }>(await c.get(`/api/v1/candidates?area=${area}`), '후보 큐');
  const mine = q.items.filter((x) => x.here.some((h) => h.attrId === attr.itemId));
  expect(mine, '그 속성에서 나온 후보는 하나').toHaveLength(1);
  expect(mine[0]).toMatchObject({ kind: 'word', name: '빙글', state: 'open' });
  expect(mine[0]!.here).toEqual([expect.objectContaining({ attrId: attr.itemId, attrName: UNREG, entId: attr.entityId })]);
  expect(q.counts.open, '이 영역에서 나온 대기 후보').toBe(1);
  // 사전에는 반영되지 않음
  const s = await ok<{ items: Array<{ kind: string; name: string }> }>(await c.get(`/api/v1/dictionary/search?q=${encodeURIComponent('빙글')}`), '사전 찾기');
  await c.dispose();
  expect(s.items.filter((x) => x.name === '빙글'), '후보는 사전에 없다').toEqual([]);

  // 그 속성 자체 — 표준 맞추기 판정이 ‘단어 ‘빙글’ 후보 대기’(W-CAND)
  await page.goto(`/standardize?area=${area}`);
  const all = page.getByRole('group', { name: '판정 상태' }).getByRole('button', { name: /^전체/ });
  await all.click({ timeout: 30_000 }).catch(async (e: Error) => {
    throw new Error(`${e.message}\n주소 ${page.url()}\n${(await page.locator('body').innerText()).slice(0, 1500)}`);
  });
  // soft — 실패해도 시험은 실패로 끝나고, 아래 모델 화면 단언까지 확인한다
  await expect.soft(rowOf(page, UNREG)).toContainText('단어 ‘빙글’ 후보 대기', { timeout: 30_000 });
  // 모델 — 준수율 막대 ‘후보 대기 1’ + 그 엔터티 패널의 빙글코드 행 ‘· 후보’
  await page.goto(`/model?area=${area}`);
  await expect(page.getByRole('link', { name: /후보 대기/ })).toHaveText('후보 대기 1', { timeout: 30_000 });
  await page.locator('.react-flow__node-entity .node .nh .title', { hasText: /^흐름시험$/ }).click();
  await expect(page.locator('#rp-title')).toHaveText('흐름시험');
  const ar = page.locator('#rp').getByRole('row', { name: new RegExp(`^${UNREG}`) });
  await expect(ar).toContainText('· 후보');
  for (const n of COMB) await expect(page.locator('#rp').getByRole('row', { name: new RegExp(`^${n}`) })).not.toContainText('· 후보');
});
