// S-23 사전 엑셀 일괄 왕복 — 10만 행(T-P3-108, 역할 시나리오 QA). 작은 자료 줄기 · 거부는 s23-dict-excel.spec.ts.
// ① 코드값 10만 행(코드 그룹 100개 × 1,000값 = 결재 항목 100건): 올리기 → 열 매핑 → 비동기 검증(다른 화면으로 갔다 옴 · 진행률) → 분류 → 보정 → 이어서 →
//    신청 → tda · town 결재 → 반영 → 사전 확인. 업로드부터 사전 확인까지 전부 10만 행 그대로.
// ② 단어 10만 행(행 하나 = 결재 항목 하나): 검증 · 분류 · 6단계 신청 준비까지. 신청은 F-1016(예약 키마다 권고 잠금 10만 개 → 잠금 표 초과) 때문에 fixme.
// 단계별 걸린 시간은 test annotations와 출력(‘[10만]’)에 남긴다.
import { statSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type Page, type Response } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { getDoc, openAs } from './support';
import { approveBoth, chipCount, getBatch, getRows, gridRow, moreCount, requestByApi, submitStep, uploadToMapping, writeBig } from './s23-support';

test.use({ trace: 'off', video: 'off' });
let worker: ChildProcess | null = null;
test.afterAll('worker 끄기', () => {
  stopImportWorker(worker);
  worker = null;
});
resetScenarioBeforeAll();

const P = {} as Record<'tmodin' | 'tda' | 'town', Page>;
test.beforeAll('worker · 세 계정 로그인 화면', async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  for (const id of ['tmodin', 'tda', 'town'] as const) P[id] = await openAs(browser, baseURL, id);
});
test.afterAll('컨텍스트 닫기', async () => {
  for (const p of Object.values(P)) await p.context().close().catch(() => undefined);
});

const ROWS = 100_000;
const LONG = 600_000;
/** 단계 시간 — 출력 + annotation */
async function timed<T>(what: string, run: () => Promise<T>): Promise<T> {
  const t = Date.now();
  const r = await run();
  const s = `${what} ${((Date.now() - t) / 1000).toFixed(1)}초`;
  test.info().annotations.push({ type: '10만 행', description: s });
  console.log(`[10만] ${s}`);
  return r;
}
/** 이 화면이 받은 묶음 조회 응답의 진행률(검증 중인 것만) */
function watchProgress(p: Page, id: string): Set<number> {
  const seen = new Set<number>();
  p.on('response', (r: Response) => {
    if (new URL(r.url()).pathname !== `/api/v1/dict-batches/${id}`) return;
    void r.json().then((d: { batch?: { status: string; progress: number } }) => d.batch?.status === 'reading' && seen.add(d.batch.progress)).catch(() => undefined);
  });
  return seen;
}

test.describe.serial('S-23 10만 행 — 코드값(100 그룹 × 1,000값) 끝까지', () => {
  test.setTimeout(1_800_000);
  const GROUPS = 100;
  const PER = ROWS / GROUPS;
  const ERRS = 5;
  const grp = (g: number) => `에스이삼코드${String(g).padStart(3, '0')}`;
  const val = (v: number) => String(v).padStart(4, '0');
  let batchId = '', docId = '';

  test('[S-23] 1. 자료 — 코드 그룹 100개(값 둘씩) 사전 반영', async () => {
    const items = Array.from({ length: GROUPS }, (_, g) => ({
      key: `g${g}`, kind: 'code', op: 'add', name: grp(g), abbr: `ZQCD${String(g).padStart(3, '0')}_CD`,
      after: { values: [{ value: val(0), meaning: '같은 값', sort: 1 }, { value: val(1), meaning: '고칠 값', sort: 2 }] },
    }));
    await approveBoth(P.tda, P.town, await requestByApi(P.tmodin, 'S-23 10만 행 코드 그룹', items));
  });

  test('[S-23] 2. 10만 행 올리기 → 열 매핑 → 검증 중에 다른 화면 → 업로드 이력에서 이어서 → 진행률 → 분류', async () => {
    const p = P.tmodin;
    // 그룹마다 0000 = 동일 · 0001 = 이름 변경 · 나머지 신규, 첫 그룹의 마지막 5행은 같은 값이 겹치는 오류
    const file = await timed('파일 만들기', () =>
      writeBig('s23-코드-10만.xlsx', ['코드', '코드값', '코드값명', '순서'], ROWS, (i) => {
        const g = Math.floor(i / PER);
        const v = i % PER;
        const dup = g === 0 && v >= PER - ERRS;
        return [grp(g), val(dup ? v - ERRS : v), v === 0 ? '같은 값' : v === 1 ? '고친 값' : `값 ${g}-${v}`, String(v + 1)];
      }),
    );
    console.log(`[10만] 코드 파일 ${(statSync(file).size / 1024 / 1024).toFixed(1)}MB`);
    const b = await timed('올리기 → 머리글', () => uploadToMapping(p, '코드', '', file, 120_000));
    batchId = b.id;
    for (const h of ['코드', '코드값', '코드값명', '순서']) await expect(p.locator('#map-body tr').filter({ has: p.locator('td:first-child').getByText(h, { exact: true }) })).toContainText('자동');
    await timed('검증(비동기)', async () => {
      await p.locator('#next').click();
      // 검증은 서버에서 계속된다 — 다른 화면으로 갔다가 업로드 이력에서 이어서
      await p.goto('/uploads');
      await expect(p.locator(`#ub tr[data-b="${batchId}"]`)).toBeVisible();
      await p.goto(`/excel-import?resume=${batchId}`);
      await expect(p.locator('#chips')).toBeVisible({ timeout: LONG });
    });
    const { batch } = await getBatch(p, batchId);
    expect(batch).toMatchObject({ status: 'ready', rowsTotal: ROWS, rowsDone: ROWS });
    expect(batch.counts).toMatchObject({ same: GROUPS, chg: GROUPS, err: ERRS, new: ROWS - 2 * GROUPS - ERRS, conflict: 0, missing: 0 });
    expect(await chipCount(p, '')).toBe(ROWS);
    expect([await chipCount(p, 'new'), await chipCount(p, 'chg'), await chipCount(p, 'err'), await moreCount(p, 'same')]).toEqual([ROWS - 2 * GROUPS - ERRS, GROUPS, ERRS, GROUPS]);
    // 가상화 — 10만 행이어도 그리는 행은 화면만큼
    await timed('결과 행 모두 받기', () => expect(p.locator('#rows-loading')).toHaveCount(0, { timeout: LONG }));
    expect(await p.locator('#grid-body tr[data-n]').count()).toBeLessThan(80);
  });

  test('[S-23] 3. 보정 — 오류 5행을 고침 → 나갔다가 이어서 작업해도 그대로', async () => {
    const p = P.tmodin;
    await p.locator('#chips [data-f="err"]').click();
    await expect(p.locator('#grid-body tr[data-n]')).toHaveCount(ERRS);
    await timed(`오류 ${ERRS}행 고치기`, async () => {
      for (let k = 0; k < ERRS; k++) {
        const cell = p.locator('#grid-body td.cell-err').first();
        await cell.fill(val(PER + k));
        await cell.press('Enter');
        await expect.poll(() => chipCount(p, 'err'), { timeout: 120_000 }).toBe(ERRS - 1 - k);
      }
    });
    await p.goto('/uploads');
    await p.locator(`#ub tr[data-b="${batchId}"]`).click();
    await p.locator('#pn-up').getByRole('link', { name: '이어서 작업' }).click();
    await expect(p.locator('#chips')).toBeVisible({ timeout: 60_000 });
    expect([await chipCount(p, 'err'), await chipCount(p, 'new')]).toEqual([0, ROWS - 2 * GROUPS]);
  });

  test('[S-23] 4. 10만 행 신청 → 201(결재 항목 100건)', async () => {
    const p = P.tmodin;
    await expect(p.locator('#rows-loading')).toHaveCount(0, { timeout: LONG });
    docId = await timed('신청 준비 + 신청', () => submitStep(p, 'S-23 10만 행 코드값 신청', `${ROWS - GROUPS}행(결재 항목 ${GROUPS}) 신청`, LONG));
    expect((await getDoc(p, docId)).doc!.items).toHaveLength(GROUPS);
    expect((await getBatch(p, batchId)).batch.docs.at(-1)).toMatchObject({ id: docId, step: 'da', n: ROWS - GROUPS });
  });

  test('[S-23] 5. tda → town 결재 → 10만 행 반영 → 사전에서 확인', async () => {
    P.tda.setDefaultTimeout(LONG);
    P.town.setDefaultTimeout(LONG);
    await timed('두 단계 결재 + 반영', () => approveBoth(P.tda, P.town, docId));
    const p = P.tmodin;
    expect((await getBatch(p, batchId)).batch.state).toBe('반영됨');
    // 사전에 실제로 10만 값이 있나 — 편집용 엑셀(사전 현재 값)이 아니라 같은 자료를 코드 그룹별로 확인
    const doc = (await getDoc(p, docId)).doc as unknown as { items: Array<{ name: string; status: string; after: { values?: Array<{ value: string; meaning: string; status?: string }> } | null }> };
    expect(doc.items.every((x) => x.status === 'applied')).toBe(true);
    const vals = doc.items.flatMap((x) => x.after?.values ?? []);
    expect(vals.length, '반영된 코드값 수').toBe(ROWS);
    expect(doc.items.find((x) => x.name === grp(7))!.after!.values!.find((v) => v.value === val(1))!.meaning).toBe('고친 값');
    await p.goto(`/dictionary?kind=code&q=${encodeURIComponent(grp(7))}`);
    await p.locator('main').getByText(grp(7), { exact: true }).first().click();
    await expect(p.getByRole('complementary', { name: '항목 상세' })).toContainText('고친 값');
  });
});

// 결함(2026-12-11 실행: 3단계에서 15 ~ 19초 기다린 뒤 4단계는 이미 끝남 — 화면이 본 중간 진행률 0개): worker가 머리글 매핑(header_map)을 검증이
// 다 끝나는 마감에서만 저장해(apps/worker/src/jobs/dict-batch.ts 266 ~ 268줄) 화면은 ‘머리글을 읽는 중’에 머물고, 열 매핑을 볼 때는 검증이 이미 끝나 있다
// — 매핑을 확인하고 [검증 시작]하는 순서 · 4단계 진행률이 실제로는 없다. 사양: 목업 excel-import.html 3 → 4단계(startValidate).
test.fixme('[S-23] 10만 행 — 열 매핑을 먼저 보여 주고 [검증 시작] 뒤 4단계에서 중간 진행률이 보인다', async () => {
  test.setTimeout(LONG);
  const p = P.tmodin;
  const file = await writeBig('s23-진행률.xlsx', ['단어명', '영문약어명', '영문명', '설명'], ROWS, (i) => [`에스이삼진행${i}`, `ZJ${i.toString(36).toUpperCase().padStart(4, '0')}`, `Prog ${i}`, '']);
  const b = await uploadToMapping(p, '단어', '&mode=init', file, 120_000);
  const seen = watchProgress(p, b.id);
  await p.locator('#next').click();
  await expect(p.locator('#chips')).toBeVisible({ timeout: LONG });
  expect([...seen].some((x) => x > 0 && x < 100), `검증 중 진행률이 화면에 온다 — 본 값 ${[...seen].join(' · ')}`).toBe(true);
});

test.describe.serial('S-23 10만 행 — 단어(행 하나 = 결재 항목 하나)', () => {
  test.setTimeout(1_800_000);
  let batchId = '';

  test('[S-23] 1. 단어 10만 행 올리기 → 검증 → 신규 10만 → 신청 준비(6단계 요약 · 결재선)까지', async () => {
    const p = P.tmodin;
    const file = await writeBig('s23-단어-10만.xlsx', ['단어명', '영문약어명', '영문명', '설명'], ROWS, (i) => [`에스이삼대량${i}`, `ZK${i.toString(36).toUpperCase().padStart(4, '0')}`, `Bulk ${i}`, `설명 ${i}`]);
    console.log(`[10만] 단어 파일 ${(statSync(file).size / 1024 / 1024).toFixed(1)}MB`);
    batchId = (await timed('단어 올리기 → 머리글', () => uploadToMapping(p, '단어', '&mode=init', file, 120_000))).id;
    await timed('단어 검증(비동기)', async () => {
      await p.locator('#next').click();
      await expect(p.locator('#chips')).toBeVisible({ timeout: LONG });
    });
    const c = (await getBatch(p, batchId)).batch.counts!;
    expect(c).toMatchObject({ new: ROWS, err: 0 });
    expect(await chipCount(p, 'new')).toBe(ROWS);
    await expect(p.locator('#rows-loading')).toHaveCount(0, { timeout: LONG });
    await timed('단어 신청 준비(계획 + 행 다시 받기)', async () => {
      await p.locator('#next').click();
      await expect(p.locator('#sum6')).toBeVisible({ timeout: LONG });
    });
    await expect(p.locator('#next')).toHaveText(`${ROWS}건 신청`);
    await p.locator('#why6').fill('S-23 10만 단어');
    await expect(p.locator('#next')).toBeEnabled();
    expect(await getRows(p, batchId)).toHaveLength(200);
  });

  // 결함 F-1016(높음): 신청 트랜잭션이 예약 키마다 권고 잠금을 잡는다(apps/api/src/approvals/approvals.service.ts 239 ~ 242 lockTexts) — 10만 개 > 잠금 표
  // (max_locks_per_transaction 64 × max_connections 100 = 6,400자리) → ‘out of shared memory’. 그 순간 같은 DB 서버를 쓰는 다른 worktree도
  // 잠금을 못 잡으므로(공용 개발 DB) 고쳐지기 전에는 돌리지 않는다.
  test.fixme('[S-23] 2. 단어 10만 행 신청 → 결재 → 반영(F-1016)', async () => {
    const p = P.tmodin;
    await p.goto(`/excel-import?resume=${batchId}`);
    await expect(p.locator('#chips')).toBeVisible({ timeout: 60_000 });
    const doc = await submitStep(p, 'S-23 10만 단어', `${ROWS}건 신청`, LONG);
    P.tda.setDefaultTimeout(LONG);
    P.town.setDefaultTimeout(LONG);
    await approveBoth(P.tda, P.town, doc);
    await p.goto(`/dictionary?kind=word&q=${encodeURIComponent('에스이삼대량99999')}`);
    await expect(p.locator('main').getByText('에스이삼대량99999', { exact: true }).first()).toBeVisible();
  });
});
