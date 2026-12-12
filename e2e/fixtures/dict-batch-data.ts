// 사전 엑셀 일괄 E2E 공용 준비 · 화면 도우미 — T-P3-109. 자료는 API · 화면으로만 만든다(DB 직접 쓰기 없음).
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080).
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { DictBatchCounts, DictBatchKind } from '../../packages/domain/src/dict-batch';
import { APPROVER, apiLogin, ok, requestDict, search, type Doc, type Found, type Step } from './p3cov-data';
import { XLSX_MIME } from './dict-batch-xlsx';

export interface Batch {
  id: string;
  no: string;
  status: 'reading' | 'ready' | 'failed' | 'submitted' | 'discarded';
  state: string;
  rowsTotal: number;
  rowsDone: number;
  progress: number;
  rev: number;
  fixRev: number;
  counts: DictBatchCounts | null;
  errorCode: string | null;
  errorMsg: string | null;
  holdNext: string | null;
  parentId: string | null;
  fileName: string;
  docs: Array<{ id: string; step: string; n: number }>;
  /** 반영본 재업로드 왕복 완료 시각(없으면 null) — BH-uploads-032 */
  roundTripAt?: string | null;
}
export interface BatchRow {
  n: number;
  r: number | null;
  st: string;
  rule: string | null;
  why: string;
  values: Record<string, string>;
}

/* ---------- 사전 자료(이름 접두 ‘일공구’ = T-P3-109) ---------- */

export const M = '일공구';
/** 앞 4자 · 앞 3자가 공통표준 약어와 겹치지 않는 약어(비슷한 약어 경고가 섞이지 않게 ZQ 계열) */
export const W = {
  same: { name: `${M}가`, abbr: 'ZQKA', description: '바뀌지 않는 설명' },
  chg: { name: `${M}나`, abbr: 'YXVB', description: '고치기 전 설명' },
  wait: { name: `${M}다`, abbr: 'VQXC', description: '진행 중 변경이 걸린 단어' },
  miss: { name: `${M}라`, abbr: 'XJKD', description: '파일에서 빠질 단어' },
  stale: { name: `${M}마`, abbr: 'QWZE', description: '기준 바꾸기용 단어' },
  /** 승인 전(진행 중 추가) 단어 — 같은 내용 결재 중 · 선행 승인 */
  pend: { name: `${M}대기`, abbr: 'KQZW', description: '승인 전 단어' },
} as const;

export interface Seed {
  found: Record<'same' | 'chg' | 'wait' | 'miss' | 'stale', Found>;
  waitDoc: Doc;
  pendDoc: Doc;
}
/** 진행 중 신청 둘은 tmodin이 낸다(신청번호는 그 문서를 볼 수 있는 사람에게만 보인다). 기관 단어 5건 반영 + 진행 중 변경 1 · 진행 중 추가 1 */
export async function seedWords(baseURL: string): Promise<Seed> {
  const keys = ['same', 'chg', 'wait', 'miss', 'stale'] as const;
  await requestDict(
    baseURL,
    `${M} 기관 단어`,
    keys.map((k, i) => ({ key: `w${i}`, kind: 'word' as const, op: 'add' as const, name: W[k].name, abbr: W[k].abbr, after: { eng: `${W[k].abbr} word`, description: W[k].description } })),
  );
  const items = await search(baseURL, M);
  const found = Object.fromEntries(
    keys.map((k) => {
      const f = items.find((x) => x.kind === 'word' && x.name === W[k].name);
      if (!f) throw new Error(`반영된 단어 없음: ${W[k].name}`);
      return [k, f];
    }),
  ) as Seed['found'];
  const waitDoc = await changeWord(baseURL, found.wait, '먼저 신청한 설명', 'none', 'tmodin');
  const pendDoc = await requestDict(baseURL, `${M} 승인 전 단어`, [{ key: 'p', kind: 'word', op: 'add', name: W.pend.name, abbr: W.pend.abbr }], 'none', 'tmodin');
  return { found, waitDoc, pendDoc };
}
/** tmod가 단어 설명 변경 신청(upTo까지 승인) */
export const changeWord = (baseURL: string, f: Found, description: string, upTo: 'done' | 'none' = 'done', by = 'tmod'): Promise<Doc> =>
  requestDict(baseURL, `${f.name} 변경`, [{ key: 'c', kind: 'word', op: 'change', name: f.name, abbr: f.abbr, itemId: f.id, itemVer: f.ver, after: { description } }], upTo, by);

/** 진행 중 문서를 끝까지 승인(결재선 단계별 계정) */
export async function approveAll(baseURL: string, docId: string): Promise<void> {
  let step = '';
  for (let i = 0; i < 5 && step !== 'done'; i++) {
    const tda = await apiLogin(baseURL, 'tda');
    const cur = await ok<Doc>(await tda.get(`/api/v1/approvals/${docId}`), `${docId} 조회`);
    await tda.dispose();
    step = cur.step;
    if (step === 'done') break;
    const who = APPROVER[step as Step];
    if (!who) throw new Error(`${docId}: 승인할 수 없는 단계 ${step}`);
    const c = await apiLogin(baseURL, who);
    const d = await ok<Doc>(await c.post(`/api/v1/approvals/${docId}/approve`, { headers: { 'If-Match': String(cur.rev) }, data: { why: 'T-P3-109 시험 승인' }, timeout: 120_000 }), `${docId} ${step} 승인(${who})`);
    await c.dispose();
    step = d.step;
  }
  if (step !== 'done') throw new Error(`${docId}: 반영되지 않음(${step})`);
}

/* ---------- 일괄 API ---------- */

export async function uploadApi(c: APIRequestContext, kind: DictBatchKind, name: string, file: Buffer, extra: Record<string, string> = {}) {
  return c.post('/api/v1/dict-batches', { headers: { 'idempotency-key': randomUUID() }, multipart: { kind, ...extra, file: { name, mimeType: XLSX_MIME, buffer: file } } });
}
export const getBatch = async (c: APIRequestContext, id: string): Promise<Batch> => (await ok<{ batch: Batch }>(await c.get(`/api/v1/dict-batches/${id}`), `묶음 ${id}`)).batch;
export const getRows = async (c: APIRequestContext, id: string): Promise<BatchRow[]> => (await ok<{ items: BatchRow[] }>(await c.get(`/api/v1/dict-batches/${id}/rows?limit=1000`), `묶음 ${id} 행`)).items;
/** 검증이 끝날 때까지(읽는 중이 아닐 때까지) */
export async function settled(c: APIRequestContext, id: string, timeout = 60_000): Promise<Batch> {
  let b = await getBatch(c, id);
  const t0 = Date.now();
  while (b.status === 'reading') {
    if (Date.now() - t0 > timeout) throw new Error(`묶음 ${b.no} 검증이 ${timeout / 1000}초 안에 끝나지 않음`);
    await new Promise((r) => setTimeout(r, 500));
    b = await getBatch(c, id);
  }
  return b;
}
/** API로 올리고 검증까지 — ready 묶음 */
export async function readyBatch(c: APIRequestContext, kind: DictBatchKind, name: string, file: Buffer, extra: Record<string, string> = {}): Promise<Batch> {
  const r = await uploadApi(c, kind, name, file, extra);
  expect(r.status(), await r.text()).toBe(202);
  const b = await settled(c, ((await r.json()) as Batch).id);
  expect(b.status, b.errorMsg ?? '').toBe('ready');
  return b;
}
/** API로 신청까지 — 신청번호 */
export async function submitApi(c: APIRequestContext, id: string, why: string): Promise<string> {
  const b = await getBatch(c, id);
  const p = await ok<{ token: string; blocks: string[] }>(await c.get(`/api/v1/dict-batches/${id}/plan`), '신청 계획');
  const r = await c.post(`/api/v1/dict-batches/${id}/submit`, { headers: { 'If-Match': String(b.rev), 'idempotency-key': randomUUID() }, data: { token: p.token, why, ackWarn: true }, timeout: 120_000 });
  expect(r.status(), `${p.blocks.join(' / ')} ${await r.text()}`).toBe(201);
  return ((await r.json()) as { docs: Array<{ id: string }> }).docs.at(-1)!.id;
}

/* ---------- 화면 ---------- */

export const step = (page: Page): Locator => page.locator('#steps [aria-current="step"]');
export const rowAt = (page: Page, r: number): Locator => page.locator(`#grid-body tr[data-r="${r}"]`);
export const chip = (page: Page, st: string): Locator => page.locator(`#chips [data-f="${st}"]`);
export const putFile = (page: Page, name: string, buffer: Buffer, mimeType = XLSX_MIME): Promise<void> => page.locator('#file-in').setInputFiles({ name, mimeType, buffer });

/** 새 업로드 — 1단계 → 5단계 결과 검토. 반환 = 묶음 ID(주소 ?resume=) */
export async function toReview(page: Page, ko: '단어' | '도메인' | '용어' | '코드', name: string, buffer: Buffer): Promise<string> {
  await page.goto(`/excel-import?kind=${encodeURIComponent(ko)}`);
  await page.locator('#next').click();
  await putFile(page, name, buffer);
  await page.locator('#next').click();
  await expect(page.locator('#map-ok')).toBeVisible({ timeout: 60_000 });
  await page.locator('#next').click();
  await expect(step(page)).toContainText('결과 검토', { timeout: 60_000 });
  await expect(page.locator('#grid-body tr[data-n]').first()).toBeVisible();
  await expect(page).toHaveURL(/resume=/);
  return new URL(page.url()).searchParams.get('resume')!;
}
