// T11 성능 — 사전 엑셀 일괄 3만 행(T-P3-109 · 2026-12-11 사용자 지시로 성능 기준을 10만 → 3만 행으로 낮춤, 올리기 상한 10만 행은 그대로). 따로 돌린다: npx playwright test e2e/perf/dict-batch-perf.spec.ts
// 합격값(03-test-plan §3-1 · 23-performance-spike §6): 엑셀 업로드 20MB · 10만 행 = 스트리밍 읽기 · 상한 초과 안내 · 진행률 / 가상화 표 = 그리는 행 약 40개.
//   시간 · 메모리에는 확정 합격 숫자가 없다 → 재서 기록만 한다(콘솔 표 · annotations ‘perf’).
// - 파일은 시험 출력 폴더에 실행 중에 만든다. 기관 사전 · 공통표준 시드 그대로(DB 직접 쓰기 없음), worker는 이 파일이 띄운다.
// - 메모리: worker(직접 띄운 프로세스) · api(API_PORT를 듣는 프로세스)의 최대 작업 집합(프로세스 시작 뒤 최대값)을 시험 앞 · 뒤로 잰다.
import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import pg from 'pg';
import { DICT_BATCH_LIMITS } from '../../packages/domain/src/dict-batch';
import { test } from '../fixtures/account-auth';
import { approveAll, chip, getBatch, getRows, step, submitApi } from '../fixtures/dict-batch-data';
import { BIG_ERR_EVERY, bigAbbr, bigErrors, bigName, writeBigWordXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { defXlsx, XLSX_MIME, type DefRow } from '../fixtures/model-def-data';
import { acct, apiLogin, makeSystem, ok } from '../fixtures/p3cov-data';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });
test.describe.configure({ mode: 'serial' });

const ROWS = 30_000;
/**
 * 검증 중 취소 시험의 행 수 — 올리기 상한 바로 아래. 3만 행 판정이 약 3.6초(T-P3-952 보고 1-a)라 2만 행(약 2.4초)은 진행률을 두 번 확인하는
 * 사이 검증이 끝나 버렸다(T-P3-117 fixme ①). 상한 가까이면 판정만 10초 넘게 걸려 [취소]를 누를 때 worker가 판정 중이다(G6F1 수정 1)
 */
const CANCEL_ROWS = DICT_BATCH_LIMITS.rows - 1;
/** 올리기 상한(행) — 성능 기준(ROWS)과 따로 */
const LIMIT_ROWS = DICT_BATCH_LIMITS.rows;
/** 결과 화면이 행을 다 받는 제한 시간 */
const LOAD_MS = 60_000;
/** 23 §6 #3 ‘약 40개’ — dict-search-perf.spec.ts(F-824)와 같은 판정값(약 40 + 20%) */
const DOM_MAX = 48;
const API_PORT = Number(process.env.API_PORT || 4310);

let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();
test.beforeAll('worker', async () => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
});

/** 프로세스의 최대 작업 집합(MB) — 못 재면 null */
function peakMb(pid: number | null): number | null {
  if (!pid) return null;
  try {
    const bytes =
      process.platform === 'win32'
        ? Number(execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${pid}).PeakWorkingSet64`], { encoding: 'utf8' }).trim())
        : Number(/VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))?.[1] ?? NaN) * 1024;
    return Number.isFinite(bytes) ? Math.round(bytes / 1024 / 1024) : null;
  } catch {
    return null;
  }
}
/** api 프로세스(API_PORT를 듣는 쪽) — 못 찾으면 null */
function apiPid(): number | null {
  try {
    const out =
      process.platform === 'win32'
        ? execFileSync('powershell', ['-NoProfile', '-Command', `(Get-NetTCPConnection -LocalPort ${API_PORT} -State Listen | Select-Object -First 1).OwningProcess`], { encoding: 'utf8' })
        : execFileSync('sh', ['-c', `lsof -tiTCP:${API_PORT} -sTCP:LISTEN | head -1`], { encoding: 'utf8' });
    const n = Number(out.trim());
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
const note = (type: string, description: string) => {
  console.log(`[${type}] ${description}`);
  test.info().annotations.push({ type: `perf ${type}`, description });
};
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}초`;

async function login(page: Page, auth: { login: (a: ReturnType<typeof acct>) => Promise<unknown> }, id: string) {
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
/** 2단계까지 — 파일을 고르고 [열 매핑 확인]을 누른다. 반환 = 만든 묶음 ID · 올리기(202)까지 걸린 시간 */
async function upload(page: Page, file: string, beforeStart?: () => Promise<void>): Promise<{ id: string; ms: number }> {
  await page.goto('/excel-import?kind=단어');
  await beforeStart?.();
  await page.locator('#next').click();
  await page.locator('#file-in').setInputFiles(file);
  const t0 = Date.now();
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/dict-batches' && r.request().method() === 'POST', { timeout: 120_000 }),
    page.locator('#next').click(),
  ]);
  expect(res.status()).toBe(202);
  return { id: ((await res.json()) as { id: string }).id, ms: Date.now() - t0 };
}

/**
 * F-1256-04 — 화면 진행 막대(#prog-bar aria-valuenow)가 바뀔 때마다 브라우저 안에서 적는다(처리 시작 전에 등록 — 250ms 표본 사이 값을 놓치지 않게).
 * 막대가 새로 그려지는 것(childList)과 값이 바뀌는 것(attributes) 둘 다 본다.
 */
async function watchProgress(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __prog: number[] };
    w.__prog = [];
    const take = () => {
      const v = Number(document.querySelector('#prog-bar')?.getAttribute('aria-valuenow') ?? NaN);
      if (Number.isFinite(v) && v !== w.__prog.at(-1)) w.__prog.push(v);
    };
    new MutationObserver(take).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-valuenow'] });
    take();
  });
}
/**
 * F-1256-06 — 결과 표 스크롤 한 번(브라우저 안에서 돈다 — evaluate에 그대로 넘긴다). scrollTop을 바꾼 뒤 프레임마다 확인:
 * - last 없음: 보이는 칸 가운데 자리에 결과 행(tr[data-n])이 그려질 때까지. want = 그 자리에 와야 할 행 번호(data-r — 첫 결과 행이 2)
 * - last 있음: 그 data-r 행이 보이는 칸 안에 다 들어올 때까지(끝 행 도달)
 * - 가운데가 끝 행(maxR) 아래 여백이면 끝 행이 보이는 칸 안에 그려질 때까지
 * 10초 안에 못 찾으면 r = null.
 */
function scrollProbe(e: HTMLElement, a: { top: number | 'end'; last: string | null; maxR: number }): Promise<{ ms: number; r: number | null; want: number | null; why?: string }> {
  return new Promise((done) => {
    const t0 = performance.now();
    e.scrollTop = a.top === 'end' ? e.scrollHeight : a.top;
    const tick = () => {
      const box = e.getBoundingClientRect();
      let hit: HTMLElement | null = null;
      let want: number | null = null;
      const lastIn = (r: string) => {
        const tr = e.querySelector<HTMLElement>(`#grid-body tr[data-r="${r}"]`);
        const rb = tr?.getBoundingClientRect();
        return tr && rb && rb.height > 0 && rb.top >= box.top && rb.bottom <= box.top + e.clientHeight + 1 ? tr : null;
      };
      if (a.last) {
        hit = lastIn(a.last);
        want = Number(a.last);
      } else {
        const head = e.querySelector('#grid-head')?.getBoundingClientRect().height ?? 0;
        const rowH = e.querySelector<HTMLElement>('#grid-body tr[data-n]')?.getBoundingClientRect().height ?? 0;
        // 상자와 창이 겹치는 부분(실제로 보이는 칸)의 가운데 — 상자가 창 아래로 넘칠 수 있다
        const y = (Math.max(box.top + head, 0) + Math.min(box.top + e.clientHeight, window.innerHeight)) / 2;
        if (rowH > 0) want = Math.floor((e.scrollTop + (y - box.top) - head) / rowH) + 2;
        // 맨 끝에서는 표 아래 여백이 가운데에 올 수 있다 — 그때 목표 = 끝 행이 보이는 칸 안에 그려질 것
        if (want !== null && want > a.maxR) {
          want = a.maxR;
          hit = lastIn(String(a.maxR));
        } else {
          // 그 높이를 덮는 그려진 결과 행(배치 상자 기준 — 점 찍기는 칸 사이 틈에서 표를 집는다)
          hit = [...e.querySelectorAll<HTMLElement>('#grid-body tr[data-n]')].find((tr) => { const rb = tr.getBoundingClientRect(); return rb.height > 0 && rb.top <= y && rb.bottom > y; }) ?? null;
        }
      }
      if (hit) return done({ ms: performance.now() - t0, r: Number(hit.dataset['r']), want });
      if (performance.now() - t0 > 10_000) {
        // 못 찾음 — 실패 메시지에 상자 · 창 크기와 그 자리의 요소를 남긴다
        const trs = [...e.querySelectorAll<HTMLElement>('#grid-body tr[data-n]')];
        const span = (tr?: HTMLElement) => (tr ? `${tr.dataset['r']}@${Math.round(tr.getBoundingClientRect().top)}~${Math.round(tr.getBoundingClientRect().bottom)}` : '-');
        const at = [`그린 행 ${trs.length}개 ${span(trs[0])} … ${span(trs.at(-1))} · scrollTop ${e.scrollTop}/${e.scrollHeight}`, ...document.elementsFromPoint(box.left + 20, (box.top + Math.min(box.bottom, window.innerHeight)) / 2).slice(0, 4).map((x) => `${x.tagName}#${x.id}.${x.className}`)];
        return done({ ms: performance.now() - t0, r: null, want, why: `상자 ${JSON.stringify(box)} · 보이는 높이 ${e.clientHeight} · 창 ${window.innerWidth}x${window.innerHeight} · 그 자리 ${at.join(' > ')}` });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
}
const readProgress =(page: Page) => page.evaluate(() => [...((window as unknown as { __prog?: number[] }).__prog ?? [])]);

let batchId = '';
/** 첫 시험이 잰 화면 진행 막대(aria-valuenow) 표본 */
const uiProgress: number[] = [];
/** 첫 시험의 검증 · 분류 시간(ms) — 진행률 표본 수 기대의 근거(F-1279) */
let verifyMs = 0;
/**
 * 진행률 중간 표본 최소 수(F-1279) — 작업기는 rows_done을 1초 · 5% 간격으로만 쓴다(apps/worker dict-batch.ts progressEvery { ms: 1000, pct: 5 }).
 * 검증이 3초 이상 걸렸으면 중간 쓰기가 둘 이상 있어야 하고, 그보다 빠르면(관문 실행 0 → 14000 → 끝) 설계상 하나만 있을 수 있다 — 하나는 언제나 있어야 한다.
 */
const midNeed = (ms: number) => (ms >= 3000 ? 2 : 1);

async function sql<T extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: databaseUrl() });
  await c.connect();
  try {
    return (await c.query<T>(text, values)).rows;
  } finally {
    await c.end();
  }
}
const dictGen = async () => Number((await sql<{ gen: string }>(`select gen from model.judge_gens where kind = 'dict'`))[0]?.gen ?? 0);
/** 영역 판정 머리가 사전 세대 gen 이상 · fresh가 될 때까지(from부터 ms) */
async function judgeFresh(areaId: string, gen: number, from: number, limitMs = 600_000): Promise<number> {
  for (;;) {
    const h = await sql<{ state: string; dict_gen: string }>(`select state, dict_gen from model.judge_heads where area_id = $1 order by ver desc limit 1`, [areaId]);
    if (h[0] && h[0].state === 'fresh' && Number(h[0].dict_gen) >= gen) return Date.now() - from;
    expect(Date.now() - from, `판정 ${limitMs / 1000}초 이내 — ${JSON.stringify(h[0] ?? null)} · 세대 ${gen}`).toBeLessThan(limitMs);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** 영역의 최신 판정 머리 판의 컬럼 판정(지운 것 빼고) — 상태별 수 · 행들의 사전 세대 최소값 */
async function attrJudge(areaId: string): Promise<{ st: Record<string, number>; minGen: number }> {
  const r = await sql<{ st: string; n: string; g: string }>(
    `select a.st, count(*) n, min(a.dict_gen) g from model.attr_idx a
      where a.area_id = $1 and not a.gone and a.ver = (select max(ver) from model.judge_heads where area_id = $1) group by a.st`,
    [areaId],
  );
  return { st: Object.fromEntries(r.map((x) => [x.st, Number(x.n)])), minGen: Math.min(...r.map((x) => Number(x.g))) };
}

test('[T11] 3만 행 올리기 → 검증 · 분류 완료, 진행률이 실제로 오른다', async ({ page, accountAuth, baseURL }, info) => {
  test.setTimeout(900_000);
  const file = info.outputPath('3만행.xlsx');
  const size = await writeBigWordXlsx(file, ROWS);
  const api = apiPid();
  const mem0 = { worker: peakMb(worker?.pid ?? null), api: peakMb(api) };
  await login(page, accountAuth, 'tmodin');
  const c = await apiLogin(baseURL!, 'tmodin');
  // F-1256-04: 화면 진행 막대 관찰은 올리기(처리 시작) 전에 등록한다
  const up = await upload(page, file, () => watchProgress(page));
  batchId = up.id;
  // 화면 — 열 매핑 확인 → 3단계 검증 · 비교(진행 막대). T-P3-952: 화면 진행률이 움직이는지도 함께 본다
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 30_000 });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('검증·비교');
  // 서버 진행률 표본 — 묶음이 ready가 될 때까지
  const t0 = Date.now();
  const samples: number[] = [];
  /** 서버 값이 바뀐 것을 본 시점(검증 단계 시작부터 ms) — 기록 시점 근거(TP4003-03) */
  const sampleAt: number[] = [];
  let b = await getBatch(c, up.id);
  while (b.status === 'reading') {
    expect(Date.now() - t0, '검증이 10분 안에 끝나야 한다').toBeLessThan(600_000);
    if (b.rowsDone !== samples.at(-1)) {
      samples.push(b.rowsDone);
      sampleAt.push(Date.now() - t0);
    }
    await new Promise((r) => setTimeout(r, 250));
    b = await getBatch(c, up.id);
  }
  const ms = Date.now() - t0;
  verifyMs = ms;
  const ui = await readProgress(page);
  note('화면 진행률', `진행 막대 aria-valuenow 표본(관찰 — 바뀔 때마다) ${ui.join(' → ')}`);
  await c.dispose();
  const mem1 = { worker: peakMb(worker?.pid ?? null), api: peakMb(api) };
  note('3만 행',`파일 ${(size / 1024 / 1024).toFixed(1)}MB · 올리기(202) ${secs(up.ms)} · 검증 · 분류 ${secs(ms)} · 진행률 표본 ${samples.map((n, i) => `${n}@${sampleAt[i]}ms`).join(' → ')}`);
  note('메모리', `worker 최대 ${mem0.worker ?? '못 잼'} → ${mem1.worker ?? '못 잼'}MB · api 최대 ${mem0.api ?? '못 잼'} → ${mem1.api ?? '못 잼'}MB(프로세스 최대 작업 집합, 시험 앞 → 뒤)`);
  expect(b.status, b.errorMsg ?? '').toBe('ready');
  expect(b.rowsTotal).toBe(ROWS);
  expect(b.counts).toMatchObject({ new: ROWS - bigErrors(ROWS), err: bigErrors(ROWS) });
  // 진행률 — 0과 전체 사이 값이 둘 이상, 줄지 않는다
  const mid = samples.filter((n) => n > 0 && n < ROWS);
  expect(mid.length, `중간 진행률 표본 ${samples.join(' → ')} · 검증 ${secs(ms)}`).toBeGreaterThanOrEqual(midNeed(ms));
  expect([...samples].sort((x, y) => x - y), '줄지 않음').toEqual(samples);
  // 화면 진행 막대 판정은 맨 끝 시험이 한다(뒤 시험이 이 묶음을 쓰므로 여기서 멈추지 않게)
  uiProgress.push(...ui);
});

test('[T11][BH-excel-import-036][BH-excel-import-038][BH-excel-import-039] 새로 올린 큰 파일 — 4단계 진행 막대가 검증 중에 보이고 오른다 · 판정 중 [취소]는 묶음을 버리고 worker를 멈춘다', async ({ page, accountAuth, baseURL }, info) => {
  test.setTimeout(900_000);
  const file = info.outputPath('취소.xlsx');
  await writeBigWordXlsx(file, CANCEL_ROWS);
  await login(page, accountAuth, 'tmodin');
  // 취소 직전 확인에 시간이 들지 않게 미리 로그인해 둔다(그 사이 검증이 끝나면 취소할 것이 없다)
  const c = await apiLogin(baseURL!, 'tmodin');
  const { id } = await upload(page, file);
  // 머리글만 읽으면 되므로 전체 검증보다 먼저 나온다 — 고정 5초가 아니라(outbox → 작업 큐 픽업 지연이 끼어 흔들렸다, T-P3-117 fixme ②)
  // 머리글이 보이는 때 묶음이 아직 검증 중인지로 본다
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 120_000 });
  expect((await getBatch(c, id)).status, '머리글이 검증 끝보다 먼저 보인다').toBe('reading');
  await page.locator('#next').click();
  await expect(step(page)).toContainText('검증·비교');
  await expect(page.locator('#prev')).toBeDisabled();
  await expect(page.locator('#next')).toBeDisabled();
  await expect(page.locator('#hint')).toHaveText('검증이 끝나면 결과 검토로 넘어갑니다');
  await expect(page.locator('#val-note')).toContainText('검증은 서버에서 계속됩니다');
  const now = () => page.locator('#prog-bar').getAttribute('aria-valuenow').then(Number);
  await expect.poll(now, { timeout: 120_000 }).toBeGreaterThan(0);
  const first = await now();
  await expect.poll(now, { timeout: 120_000 }).toBeGreaterThan(first);
  await expect(page.locator('#prog-t')).toHaveText(new RegExp(`^[\\d,]+ / ${CANCEL_ROWS.toLocaleString('en-US')}행 확인 · \\d+% · `));
  // 취소 — 누르는 때 worker가 판정하는 중이었다(취소 직전 · 직후 진행률이 0보다 크고 전체보다 작다). 직전 조회와 취소 응답 둘 다 본다
  const before = await getBatch(c, id);
  expect(before.status).toBe('reading');
  expect(before.rowsDone).toBeGreaterThan(0);
  expect(before.rowsDone).toBeLessThan(CANCEL_ROWS);
  const [dres] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/api/v1/dict-batches/${id}/discard` && r.request().method() === 'POST'),
    page.locator('#cancel-val').click(),
  ]);
  expect(dres.status()).toBe(200);
  expect(((await dres.json()) as { rowsDone: number }).rowsDone, '취소한 때 판정 중(전체보다 적게 확인)').toBeLessThan(CANCEL_ROWS);
  await expect(page.getByText('검증을 취소했습니다 — 열 매핑으로 돌아왔습니다(저장한 것 없음)').first()).toBeVisible();
  await expect(step(page)).toContainText('열 매핑');
  const after = await getBatch(c, id);
  expect(after.status).toBe('discarded');
  // worker가 멈춘다 — 남은 판정을 마쳤을 시간이 지나도 취소 그대로 · 결과 행 없음 · 진행률이 더 오르지 않는다
  await page.waitForTimeout(10_000);
  const late = await getBatch(c, id);
  expect({ status: late.status, rowsDone: late.rowsDone, counts: late.counts }).toEqual({ status: 'discarded', rowsDone: after.rowsDone, counts: null });
  expect(await getRows(c, id)).toEqual([]);
  await c.dispose();
});

test('[T11][BH-excel-import-058] 결과 표 3만 행 — 그리는 행 약 40개(가상화), 끝까지 스크롤해도 유지', async ({ page, accountAuth }) => {
  test.setTimeout(300_000);
  expect(batchId, '앞 시험의 3만 행 묶음').not.toBe('');
  await login(page, accountAuth, 'tmodin');
  // 행 쪽(1,000행) 응답 — 서버 몫(요청 → 응답 끝)과 화면 몫(응답 끝 → 다음 요청)을 나눠 적는다
  const api: number[] = [];
  page.on('requestfinished', (r) => {
    if (new URL(r.url()).pathname.endsWith('/rows')) api.push(r.timing().responseEnd);
  });
  const t0 = Date.now();
  await page.goto(`/excel-import?resume=${batchId}`);
  await expect(step(page)).toContainText('결과 검토');
  const rows = page.locator('#grid-body tr[data-n]');
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  const firstMs = Date.now() - t0;
  // 행을 끝까지 받는 동안에도 · 다 받은 뒤에도
  const dom: number[] = [await rows.count()];
  while (await page.locator('#rows-loading').isVisible()) {
    dom.push(await rows.count());
    expect(Date.now() - t0, '3만 행을 60초 안에 다 받는다').toBeLessThan(LOAD_MS);
    await page.waitForTimeout(500);
  }
  const allMs = Date.now() - t0;
  expect(allMs, '3만 행을 60초 안에 다 받는다').toBeLessThan(LOAD_MS);
  await expect(page.locator('#rows-failed')).toHaveCount(0);
  await expect(chip(page, '').locator('.n')).toHaveText(String(ROWS));
  const scroller = page.locator('#grid-scroll');
  const maxTop = await scroller.evaluate((e) => e.scrollHeight - e.clientHeight);
  // F-1256-06: 스크롤 시간 = scrollTop을 바꾼 때부터 그 위치(보이는 칸 가운데)의 행이 실제로 그려질 때까지 — 브라우저 안에서 프레임마다 확인
  const heights: number[] = [];
  for (let k = 0; k <= 20; k++) {
    const hit = await scroller.evaluate(scrollProbe, { top: Math.round((maxTop * k) / 20), last: null, maxR: ROWS + 1 });
    expect(hit.r, `스크롤 ${k * 5}% — 가운데 자리의 행이 10초 안에 그려진다(기대 data-r ${hit.want}) ${hit.why ?? ''}`).not.toBeNull();
    expect(Math.abs(hit.r! - hit.want!), `스크롤 ${k * 5}% — 그려진 행 data-r ${hit.r}이 목표 위치 행 ${hit.want}`).toBeLessThanOrEqual(1);
    heights.push(hit.ms);
    const n = await rows.count();
    expect(n, `스크롤 ${k * 5}% — 빈 화면이 아님`).toBeGreaterThan(5);
    dom.push(n);
  }
  // 맨 끝 = 마지막 행 — 맨 위로 돌아간 뒤(첫 행이 그려진 것 확인) 한 번에 끝으로: 끝 행이 보이는 칸 안에 그려질 때까지 따로 잰다
  const home = await scroller.evaluate(scrollProbe, { top: 0, last: null, maxR: ROWS + 1 });
  expect(home.r, '맨 위로 — 첫 결과 행 근처가 그려진다').not.toBeNull();
  expect(home.r!, '맨 위로 — 첫 결과 행 근처').toBeLessThanOrEqual(20);
  const end = await scroller.evaluate(scrollProbe, { top: 'end' as const, last: String(ROWS + 1) as string | null, maxR: ROWS + 1 });
  expect(end.r, `끝 행(data-r ${ROWS + 1})이 10초 안에 그려진다`).toBe(ROWS + 1);
  await expect(page.locator(`#grid-body tr[data-r="${ROWS + 1}"]`)).toBeVisible();
  const endMs = Math.round(end.ms);
  // 거르기 — 오류만
  const tf = Date.now();
  await chip(page, 'err').click();
  await expect(page.locator('#grid-body tr[data-n]').first()).toContainText('P-CHARS');
  const filterMs = Date.now() - tf;
  dom.push(await rows.count());
  const max = Math.max(...dom);
  note('결과 표', `그린 행 최대 ${max}(합격 ≤ ${DOM_MAX}) · 첫 행 ${secs(firstMs)} · 3만 행 다 받기 ${secs(allMs)}(쪽 응답 ${api.length}번 · 합 ${secs(api.reduce((x, y) => x + y, 0))} · 최대 ${Math.round(Math.max(...api))}ms) · 스크롤 한 번(목표 위치 행이 그려질 때까지) 최대 ${Math.round(Math.max(...heights))} · 중앙 ${Math.round([...heights].sort((x, y) => x - y)[10]!)}ms · 끝 행 도달 ${endMs}ms · 오류 거르기 ${filterMs}ms`);
  expect(max, `DOM 결과 행 최대 ${max} — 가상화(23 §6 #3 약 40행 · ≤ ${DOM_MAX})`).toBeLessThanOrEqual(DOM_MAX);
});

test('[T11][F-1126] 3만 행 신청 → DA · 최종 승인 → 반영, 영향받는 모델 컬럼 3,000개 재판정 시간', async ({ baseURL }) => {
  test.setTimeout(3_600_000);
  expect(batchId, '앞 시험의 3만 행 묶음').not.toBe('');
  const base = baseURL!;
  // 영향받을 모델 — 이 묶음의 새 단어를 이름으로 쓰는 컬럼 3,000개(30 테이블 × 100). 반영 전에는 미등록 단어
  const COLS = 3_000;
  const rows: DefRow[] = [];
  for (let i = 1; rows.length < COLS; i++) {
    if (i % BIG_ERR_EVERY === 0) continue;
    const t = Math.floor(rows.length / 100) + 1;
    rows.push({ table_name: `PF_T${String(t).padStart(2, '0')}`, table_logical_name: `성능 표 ${t}`, column_name: bigAbbr(i), column_logical_name: bigName(i), data_type: 'VARCHAR2(100)' });
  }
  // 시드에 ERP가 이미 있으면(main 시드) 그대로 쓴다
  await makeSystem(base, 'ERP', '통합ERP').catch((e: Error) => { if (!e.message.includes('CONFLICT_DUPLICATE')) throw e; });
  const mod = await apiLogin(base, 'tmod');
  let area = '';
  const ti = Date.now();
  try {
    const up = await mod.post('/api/v1/systems/ERP/model-imports', {
      headers: { 'idempotency-key': randomUUID() },
      multipart: { target: 'new_area', areaName: '성능 영향 3000', file: { name: '영향3000.xlsx', mimeType: XLSX_MIME, buffer: await defXlsx(rows) } },
      timeout: 120_000,
    });
    expect(up.status(), await up.text()).toBe(202);
    const id = ((await up.json()) as { id: string }).id;
    let b = { status: 'reading', rev: 0, errorMsg: null as string | null };
    while (b.status === 'reading') {
      expect(Date.now() - ti, '가져오기 읽기 10분 이내').toBeLessThan(600_000);
      await new Promise((r) => setTimeout(r, 1_000));
      b = (await ok<{ batch: typeof b }>(await mod.get(`/api/v1/model-imports/${id}`), '가져오기')).batch;
    }
    expect(b.status, b.errorMsg ?? '').toBe('ready');
    const plan = await ok<{ planSeq: number }>(await mod.get(`/api/v1/model-imports/${id}/plan`), '계획');
    const cm = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq: plan.planSeq }, timeout: 300_000 });
    expect(cm.status(), await cm.text()).toBe(200);
    area = (await ok<{ items: Array<{ id: string; name: string }> }>(await mod.get('/api/v1/systems/ERP/areas'), '영역')).items.find((x) => x.name === '성능 영향 3000')?.id ?? '';
    expect(area).not.toBe('');
  } finally {
    await mod.dispose();
  }
  const importMs = Date.now() - ti;
  const j0 = await judgeFresh(area, await dictGen(), Date.now());
  // F-1255: 승인 전 판정 — 대상 컬럼 3,000개는 아직 미등록 단어(unreg)
  const before = await attrJudge(area);
  expect(before.st, `승인 전 대상 컬럼 판정 ${JSON.stringify(before.st)}`).toEqual({ unreg: COLS });
  // 신청(tmodin) — 계획 → 신청
  const c = await apiLogin(base, 'tmodin');
  let docs: string[] = [];
  const tp = Date.now();
  try {
    const b = await getBatch(c, batchId);
    const p = await ok<{ token: string; blocks: string[]; sub: unknown }>(await c.get(`/api/v1/dict-batches/${batchId}/plan`, { timeout: 300_000 }), '신청 계획');
    expect(p.blocks).toEqual([]);
    const planMs = Date.now() - tp;
    const ts = Date.now();
    const r = await c.post(`/api/v1/dict-batches/${batchId}/submit`, { headers: { 'If-Match': String(b.rev), 'idempotency-key': randomUUID() }, data: { token: p.token, why: 'T-P3-952 3만 행 성능', ackWarn: true }, timeout: 600_000 });
    expect(r.status(), await r.text()).toBe(201);
    docs = ((await r.json()) as { docs: Array<{ id: string }> }).docs.map((d) => d.id);
    note('3만 행 신청', `계획 ${secs(planMs)} · 신청 ${secs(Date.now() - ts)} · 문서 ${docs.length}개`);
  } finally {
    await c.dispose();
  }
  // 승인 — 문서마다 결재선 끝까지(DA tda → 업무 tbiz → 최종 town). 최종 승인 응답 = 사전 반영(같은 트랜잭션)
  const g0 = await dictGen();
  const ta = Date.now();
  for (const d of docs) await approveAll(base, d);
  const fin = Date.now();
  const approveMs = fin - ta;
  const n = Number((await sql<{ n: string }>(`select count(*) n from dict.words where name like '큰표본%' and status = 'active'`))[0]!.n);
  expect(n, '반영된 새 단어').toBe(ROWS - bigErrors(ROWS));
  const g = await dictGen();
  // F-1255: 최종 승인(반영)이 사전 세대를 올렸어야 한다 — 같으면 아래 fresh는 승인 전 판정을 읽은 것
  expect(g, `사전 세대 승인 전 ${g0} → 뒤 ${g}`).toBeGreaterThan(g0);
  const j1 = await judgeFresh(area, g, fin);
  // F-1255: 대상 컬럼 판정이 실제로 바뀌었다 — 새 세대로 다시 판정한 행이고 미등록 → 조합 가능(comb)
  const after = await attrJudge(area);
  expect(after.minGen, `다시 판정한 컬럼의 사전 세대(최소) ${after.minGen} ≥ ${g}`).toBeGreaterThanOrEqual(g);
  expect(after.st, `승인 뒤 대상 컬럼 판정 ${JSON.stringify(after.st)}`).toEqual({ comb: COLS });
  const counts = (await sql<{ counts: unknown }>(`select counts from model.judge_heads where area_id = $1 order by ver desc limit 1`, [area]))[0]?.counts;
  note('3만 행 반영', `승인(DA → 최종, 반영 포함) ${secs(approveMs)} · 최종 승인 → 영향 컬럼 ${COLS.toLocaleString('en-US')}개 재판정 fresh ${secs(j1)} · (참고) 가져오기 ${secs(importMs)} · 첫 판정 ${secs(j0)} · 판정 집계 ${JSON.stringify(counts)} · 사전 세대 ${g0} → ${g} · 대상 컬럼 ${JSON.stringify(before.st)} → ${JSON.stringify(after.st)}(행 세대 ≥ ${after.minGen})`);
});

test('[T11][BH-excel-import-023] 10만 1행 — 상한 초과 안내, 묶음을 쓸 수 없다', async ({ page, accountAuth, baseURL }, info) => {
  test.setTimeout(300_000);
  const file = info.outputPath('10만1행.xlsx');
  const size = await writeBigWordXlsx(file, LIMIT_ROWS + 1);
  await login(page, accountAuth, 'tmodin');
  const t0 = Date.now();
  const up = await upload(page, file);
  await expect(page.locator('#big-err')).toContainText(
    `올릴 수 없습니다 — 100,001행 · 상한 10만 행을 넘었습니다(파일 ${(size / 1024 / 1024).toFixed(1)}MB). 시트를 나누거나 필터로 범위를 줄여 다시 내려받은 편집용 파일을 쓰세요.`,
    { timeout: 180_000 },
  );
  note('10만 1행', `거부까지 ${secs(Date.now() - t0)}`);
  await expect(step(page)).toContainText('업로드');
  await expect(page.locator('#next')).toBeDisabled();
  const c = await apiLogin(baseURL!, 'tmodin');
  const b = await getBatch(c, up.id);
  expect([b.status, b.errorCode]).toEqual(['failed', 'FILE_TOO_MANY_ROWS']);
  expect(b.counts, '저장한 결과 없음').toBeNull();
  await c.dispose();
});

test('[T11] 3만 행 검증 중 화면 진행 막대가 오른다(첫 시험 표본 판정)', () => {
  expect(uiProgress.length, '첫 시험이 화면 진행 막대를 쟀다').toBeGreaterThan(0);
  // TP4003-03: 서로 다른 중간값 둘 이상(같은 값을 두 번 본 것은 세지 않는다)
  const mid = [...new Set(uiProgress.filter((n) => n > 0 && n < 100))];
  expect(mid.length, `화면 진행 막대 표본 ${uiProgress.join(' → ')} — 0과 100 사이 서로 다른 값(검증 ${secs(verifyMs)} → ${midNeed(verifyMs)}개 이상)`).toBeGreaterThanOrEqual(midNeed(verifyMs));
  expect([...uiProgress].sort((x, y) => x - y), '줄지 않음').toEqual(uiProgress);
});
