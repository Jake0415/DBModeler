// 사전 엑셀 일괄 — T-P5-002 · F-1575(F-1273 · BH-excel-import-124): 검증(계획 토큰)과 [신청] 사이에 다른 계정이 같은 항목을 신청하면
// 내 신청은 409 DICT_BATCH_CHANGED + detail.overlap(행 번호 · 이름)이다. 시드 없이 두 계정의 API 순서로만 재현한다(DB 직접 쓰기 없음).
// 기대 = 계약 iam-users.openapi.json DictBatchOverlap · @neodb/domain dictBatchOverlapRows · 목업 excel-import.html 1027줄(토스트 글은 domain dictBatchOverlapToast).
// 화면 토스트는 FE(T-P5-003)가 붙인다 — 여기서는 서버가 토스트에 쓸 값(overlap)을 실제 스택(api + 읽기 worker)으로 단언하고, 토스트 글을 domain 함수로 만든다.
// 화면 동작(토스트 표시 · 결과 검토에서 그 행 열기)은 아직 단언하지 않으므로 동작 태그 BH-excel-import-124는 붙이지 않는다(TP5002-09) — 화면 단언이 생길 때(F-1600) 붙인다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import { dictBatchOverlapToast } from '@neodb/domain';
import { test } from '../fixtures/account-auth';
import { getBatch, readyBatch } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { startImportWorker, stopImportWorkerAndWait } from '../fixtures/import-worker';
import { apiLogin, ok, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

const P = '겹오이';
const WORD = { name: `${P}가`, abbr: 'ZQVO', eng: 'zqvo word' };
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
  await requestDict(baseURL!, `${P} 기관 단어`, [{ key: 'w', kind: 'word', op: 'add', name: WORD.name, abbr: WORD.abbr, after: { eng: WORD.eng, description: '처음 설명' } }]);
});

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
