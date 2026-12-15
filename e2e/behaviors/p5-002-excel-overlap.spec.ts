// 사전 엑셀 일괄 — T-P5-002 · F-1575(F-1273 · BH-excel-import-124): 검증(계획 토큰)과 [신청] 사이에 다른 계정이 같은 항목을 신청하면
// 내 신청은 409 DICT_BATCH_CHANGED + detail.overlap(행 번호 · 이름)이다. 시드 없이 두 계정의 API 순서로만 재현한다(DB 직접 쓰기 없음).
// 기대 = 계약 iam-users.openapi.json DictBatchOverlap · @neodb/domain dictBatchOverlapRows · 목업 excel-import.html 1027줄(토스트 글은 domain dictBatchOverlapToast).
// 첫 시험은 서버가 토스트에 쓸 값(overlap)을 실제 스택(api + 읽기 worker)으로 단언하고, 토스트 글을 domain 함수로 만든다.
// 둘째 시험(T-P5-006 · F-1600)은 화면 — 6단계에서 [신청]하기 직전에 다른 계정이 같은 항목을 신청하면 토스트가 뜨고 결과 검토에서 그 행이 열린다(BH-excel-import-124).
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { dictBatchOverlapToast } from '@neodb/domain';
import { test } from '../fixtures/account-auth';
import { getBatch, readyBatch, step, toReview } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { acct, apiLogin, ok, requestDict, toastWith } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const P = '겹오이';
const WORD = { name: `${P}가`, abbr: 'ZQVO', eng: 'zqvo word' };
/** 화면 시험(F-1600) 몫 — 첫 시험이 WORD를 결재 중으로 묶어 두므로 따로 */
const WORD2 = { name: `${P}다`, abbr: 'ZQVD', eng: 'zqvd word' };
let worker: ChildProcess | null = null;
const spawned = new Set<ChildProcess>();
let closing = false;

resetScenarioBeforeAll({
  beforeRestore: async () => {
    closing = true;
    for (const w of spawned) await stopImportWorkerAndWait(w);
    spawned.clear();
    worker = null;
  },
});
test.beforeAll('읽기 worker · 기관 단어 하나(신청 → 승인, API)', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker(undefined, (w) => spawned.add(w), () => closing);
  await requestDict(baseURL!, `${P} 기관 단어`, [
    { key: 'w', kind: 'word', op: 'add', name: WORD.name, abbr: WORD.abbr, after: { eng: WORD.eng, description: '처음 설명' } },
    { key: 'w2', kind: 'word', op: 'add', name: WORD2.name, abbr: WORD2.abbr, after: { eng: WORD2.eng, description: '처음 설명' } },
  ]);
});

/** B — 그 단어를 바구니로 먼저 신청(결재 진행 중 — 항목 예약). 신청 문서 번호 */
async function basketFirst(b: APIRequestContext, word: { name: string; abbr: string }): Promise<string> {
  const item = await ok<{ items: Array<{ id: string; kind: string; name: string; ver: number }> }>(await b.get(`/api/v1/dictionary/search?q=${encodeURIComponent(word.name)}&kind=word`), '단어 찾기');
  const w = item.items.find((x) => x.name === word.name)!;
  const bk = await b.post('/api/v1/approvals', {
    headers: { 'idempotency-key': randomUUID() },
    data: { type: 'dict', basket: `bk-${randomUUID().slice(0, 8)}`, title: '겹침 먼저', why: '먼저 신청', items: [{ key: 'a', kind: 'word', op: 'change', itemId: w.id, itemVer: w.ver, name: word.name, abbr: word.abbr, after: { description: '다른 계정 설명' } }] },
  });
  expect(bk.status(), await bk.text()).toBe(201);
  return ((await bk.json()) as { id: string }).id;
}

test('[F-1575][F-1273] API — 검증 뒤 다른 계정이 같은 항목을 먼저 신청하면 신청 API는 409 DICT_BATCH_CHANGED · detail.overlap = 그 행(번호 · 이름), 겹치지 않은 행은 없음 · 토스트 문구 함수 값(화면 표시는 F-1600)', async ({ baseURL }) => {
  test.setTimeout(180_000);
  expect(worker).not.toBeNull();
  const a: APIRequestContext = await apiLogin(baseURL!, 'tmod');
  const b: APIRequestContext = await apiLogin(baseURL!, 'tmodin');
  try {
    // ① A — 그 단어의 설명을 고친 행 + 새 단어 행을 올려 검증(읽기 worker), 계획 토큰을 받는다
    const file = await smallXlsx(WORD_HEAD, [[WORD.name, WORD.abbr, WORD.eng, '고친 설명'], [`${P}나`, 'ZQVN', 'zqvn word', '새 단어']]);
    const batch = await readyBatch(a, 'word', `${P}.xlsx`, file);
    const plan = await ok<{ token: string; blocks: string[]; sub: Record<string, number> }>(await a.get(`/api/v1/dict-batches/${batch.id}/plan`), '신청 계획');
    expect(plan.blocks).toEqual([]);
    expect(plan.sub).toMatchObject({ chg: 1, new: 1 });

    // ② B — 같은 단어를 바구니로 먼저 신청(결재 진행 중 — 항목 예약)
    const item = await ok<{ items: Array<{ id: string; kind: string; name: string; ver: number }> }>(await b.get(`/api/v1/dictionary/search?q=${encodeURIComponent(WORD.name)}&kind=word`), '단어 찾기');
    const w = item.items.find((x) => x.name === WORD.name)!;
    const bk = await b.post('/api/v1/approvals', {
      headers: { 'idempotency-key': randomUUID() },
      data: { type: 'dict', basket: `bk-${randomUUID().slice(0, 8)}`, title: '겹침 먼저', why: '먼저 신청', items: [{ key: 'a', kind: 'word', op: 'change', itemId: w.id, itemVer: w.ver, name: WORD.name, abbr: WORD.abbr, after: { description: '다른 설명' } }] },
    });
    expect(bk.status(), await bk.text()).toBe(201);
    const otherDoc = ((await bk.json()) as { id: string }).id;

    // ③ A — 받은 토큰 그대로 [신청] → 409, overlap = 결재 대기로 바뀐 그 행
    const rev = (await getBatch(a, batch.id)).rev;
    const sb = await a.post(`/api/v1/dict-batches/${batch.id}/submit`, { headers: { 'If-Match': String(rev), 'idempotency-key': randomUUID() }, data: { token: plan.token, why: '신청', ackWarn: true } });
    expect(sb.status(), await sb.text()).toBe(409);
    const body = (await sb.json()) as { code: string; detail: { what: string; rows: number[]; overlap: Array<{ n: number; name: string }> } };
    expect(body.code).toBe('DICT_BATCH_CHANGED');
    expect(body.detail.overlap).toEqual([{ n: 1, name: WORD.name }]);
    expect(body.detail.rows).toContain(1);
    expect(JSON.stringify(body.detail)).not.toContain(otherDoc); // 남의 문서 번호는 싣지 않는다
    // 화면 토스트 글(FE가 이 값으로 띄운다 — 목업 excel-import.html 1027줄)
    expect(dictBatchOverlapToast(body.detail.overlap.map((x) => x.name))).toBe(`진행 중인 다른 신청과 겹치는 행이 있습니다 — ${WORD.name}. 결과 검토에서 그 행을 다시 확인하세요`);
    // 신청 문서는 만들어지지 않았다 — 묶음은 신청 전 그대로
    expect((await getBatch(a, batch.id)).status).toBe('ready');
  } finally {
    await a.dispose();
    await b.dispose();
  }
});

test('[BH-excel-import-124][F-1600] 화면 — 6단계 [신청] 직전에 다른 계정이 같은 항목을 신청하면 토스트 ‘진행 중인 다른 신청과 겹치는 행이 있습니다 — {항목}. 결과 검토에서 그 행을 다시 확인하세요’ · 결과 검토에서 그 행이 열린다 · 신청 문서 없음', async ({ page, accountAuth, baseURL }) => {
  test.setTimeout(240_000);
  expect(worker).not.toBeNull();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await accountAuth.login(acct('tmod'));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // ① A(tmod) — 화면으로 올려 검증 → 결과 검토 → 6단계(계획 토큰을 받는다) · 신청 사유
  const file = await smallXlsx(WORD_HEAD, [[`${P}라`, 'ZQVL', 'zqvl word', '새 단어'], [WORD2.name, WORD2.abbr, WORD2.eng, '고친 설명']]);
  const id = await toReview(page, '단어', `${P}화면.xlsx`, file);
  await page.locator('#next').click();
  await expect(step(page)).toContainText('신청');
  await page.locator('#why6').fill('겹침 화면 시험');
  if (await page.locator('#ack6').count()) await page.locator('#ack6').check();
  await expect(page.locator('#next')).toBeEnabled();

  // ② B(tmodin) — 같은 단어를 먼저 신청
  const b = await apiLogin(baseURL!, 'tmodin');
  try {
    await basketFirst(b, WORD2);
  } finally {
    await b.dispose();
  }

  // ③ A — [신청] → 409 DICT_BATCH_CHANGED + overlap(그 행) → 토스트 + 결과 검토에서 그 행 열림
  const res = page.waitForResponse((r) => r.request().method() === 'POST' && /\/dict-batches\/[^/]+\/submit/.test(r.url()));
  await page.locator('#next').click();
  const r = await res;
  expect(r.status()).toBe(409);
  const body = (await r.json()) as { code: string; detail: { overlap: Array<{ n: number; name: string }> } };
  expect(body.code).toBe('DICT_BATCH_CHANGED');
  expect(body.detail.overlap.map((x) => x.name)).toEqual([WORD2.name]);
  const n = body.detail.overlap[0]!.n;
  await expect(toastWith(page, '진행 중인 다른 신청과 겹치는 행이 있습니다')).toContainText(`진행 중인 다른 신청과 겹치는 행이 있습니다 — ${WORD2.name}. 결과 검토에서 그 행을 다시 확인하세요`);
  await expect(step(page)).toContainText('결과 검토');
  const row = page.locator(`#grid-body tr[data-n="${n}"]`);
  await expect(row).toHaveAttribute('aria-selected', 'true');
  await expect(row).toContainText(WORD2.name);
  await expect(row).toBeFocused();
  // 신청 문서는 만들어지지 않았다 — 주소는 그대로 이 묶음 · 묶음은 신청 전
  await expect(page).toHaveURL(new RegExp(`resume=${id}`));
  const a = await apiLogin(baseURL!, 'tmod');
  try {
    expect((await getBatch(a, id)).status).toBe('ready');
  } finally {
    await a.dispose();
  }
});
