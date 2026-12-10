// S-23 사전 엑셀 일괄 시나리오 도우미(T-P3-108) — s23-*.spec.ts만 쓴다. 자료는 파일(실행 중에 만든다) · 화면 · API로만 들어간다(DB 직접 쓰기 없음).
import { createWriteStream, mkdirSync, readFileSync } from 'node:fs';
import { finished } from 'node:stream/promises';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import ExcelJS from 'exceljs';
import { expect, type APIResponse, type Locator, type Page, type Response } from '@playwright/test';
import { approveInPanel, getDoc, openDoc } from './support';

export const ROOT = resolve(__dirname, '../..');
export const OUT = resolve(ROOT, 'test-results/s23');
mkdirSync(OUT, { recursive: true });
export const BASE = `http://localhost:${process.env.WEB_PORT || parseEnv(readFileSync(resolve(ROOT, '.env'), 'utf8')).WEB_PORT || 5173}`;

let keyN = 0;
export const idem = () => ({ origin: BASE, 'idempotency-key': `s23-${Date.now()}-${keyN++}` });
export async function json<T>(r: APIResponse, status = 200): Promise<T> {
  expect(r.status(), `${new URL(r.url()).pathname} — ${(await r.text()).slice(0, 300)}`).toBe(status);
  return (await r.json()) as T;
}

export interface Batch {
  id: string;
  no: string;
  status: string;
  state: string;
  rev: number;
  fixRev: number;
  rowsTotal: number;
  rowsDone: number;
  progress: number;
  counts: Record<string, number> | null;
  holdLeft: number;
  errorCode: string | null;
  errorMsg: string | null;
  baselineId: string | null;
  parentId: string | null;
  holdNext: string | null;
  dictRev: number;
  docs: Array<{ id: string; step: string; n: number; sub: Record<string, number> }>;
}
export interface BatchRow {
  n: number;
  r: number | null;
  st: string;
  rule: string | null;
  doc: string | null;
  values: Record<string, string>;
  fixed: Record<string, string> | null;
  choice: string | null;
  itemId: string | null;
}
export interface Detail {
  batch: Batch;
  stale: { what: string; msg: string } | null;
}
export const getBatch = async (p: Page, id: string): Promise<Detail> => json<Detail>(await p.request.get(`/api/v1/dict-batches/${id}`));
export const getRows = async (p: Page, id: string, q = ''): Promise<BatchRow[]> => (await json<{ items: BatchRow[] }>(await p.request.get(`/api/v1/dict-batches/${id}/rows?limit=200${q}`))).items;
/** 검증이 끝날 때까지(ready) 기다린다 — 다시 검증 · 새 묶음 */
export async function waitReady(p: Page, id: string, timeout = 60_000): Promise<Batch> {
  await expect.poll(async () => (await getBatch(p, id)).batch.status, { timeout, message: '묶음 검증 끝' }).not.toBe('reading');
  const b = (await getBatch(p, id)).batch;
  expect(b.status, `${b.errorCode} ${b.errorMsg}`).toBe('ready');
  return b;
}

/** 올리기(화면 1 ~ 2단계) → [열 매핑 확인] — 업로드 POST 202의 묶음. 3단계 머리글 표가 뜬 상태로 돌려준다 */
export async function uploadToMapping(p: Page, kind: '단어' | '코드', mode: '' | '&mode=init', file: string | { name: string; mimeType: string; buffer: Buffer }, timeout = 60_000): Promise<Batch> {
  await p.goto(`/excel-import?kind=${encodeURIComponent(kind)}${mode}`);
  await expect(p.locator('#next')).toHaveText('파일 올리기');
  await p.locator('#file-in').setInputFiles(file);
  await expect(p.locator('#filecard')).toBeVisible();
  const [res] = await Promise.all([waitUpload(p, timeout), p.locator('#next').click()]);
  expect(res.status(), await res.text()).toBe(202);
  await expect(p.locator('#map-body tr').first()).toBeVisible({ timeout });
  return (await res.json()) as Batch;
}
export const waitUpload = (p: Page, timeout = 60_000): Promise<Response> =>
  p.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/dict-batches' && r.request().method() === 'POST', { timeout });

/** 5단계 상태 칩의 건수(화면) */
export async function chipCount(p: Page, st: string): Promise<number> {
  return Number((await p.locator(`#chips [data-f="${st}"] .n`).textContent())?.replace(/,/g, ''));
}
/** [더보기…] 칸의 건수(동일 · 결재 중 · 선행 승인 · 빠짐) */
export async function moreCount(p: Page, st: string): Promise<number> {
  return Number(/(\d+)$/.exec(((await p.locator(`#more-f option[value="${st}"]`).textContent()) ?? '').replace(/,/g, ''))?.[1]);
}
/** 화면 5단계의 행 — 이름(또는 칸 글)으로 */
export const gridRow = (p: Page, text: string): Locator => p.locator('#grid-body tr[data-n]', { hasText: text });

/** 5단계 → [신청 준비] → 6단계 → 사유 → [n건 신청] → 201 · 결재함. 문서 번호 */
export async function submitStep(p: Page, why: string, label: string | RegExp, timeout = 60_000): Promise<string> {
  await expect(p.locator('#next')).toHaveText('신청 준비');
  await p.locator('#next').click();
  await expect(p.locator('#sum6')).toBeVisible({ timeout });
  await expect(p.locator('#next')).toHaveText(label);
  // 사유가 없으면 막힌다(WHY_NEED) — 채우면 열린다
  await expect(p.locator('#next')).toBeDisabled();
  if (await p.locator('#ack6').isVisible()) await p.locator('#ack6').check();
  await p.locator('#why6').fill(why);
  await expect(p.locator('#next')).toBeEnabled();
  const [res] = await Promise.all([
    p.waitForResponse((r) => /^\/api\/v1\/dict-batches\/[^/]+\/submit$/.test(new URL(r.url()).pathname), { timeout }),
    p.locator('#next').click(),
  ]);
  expect(res.status(), (await res.text()).slice(0, 400)).toBe(201);
  await expect(p).toHaveURL(/\/approvals\?/, { timeout });
  const docs = ((await res.json()) as { docs: Array<{ id: string }> }).docs;
  return docs[docs.length - 1]!.id;
}

/** tda 1단계 → town 최종 — 두 계정의 화면에서 승인 → done(반영) */
export async function approveBoth(da: Page, own: Page, id: string): Promise<void> {
  await openDoc(da, id);
  const a = await approveInPanel(da, id);
  expect(a.status(), `tda 승인 — ${(await a.text()).slice(0, 300)}`).toBe(200);
  expect((await getDoc(da, id)).doc!.step).toBe('final');
  await openDoc(own, id);
  const b = await approveInPanel(own, id);
  expect(b.status(), `town 최종 승인 — ${(await b.text()).slice(0, 300)}`).toBe(200);
  expect((await getDoc(own, id)).doc!.step).toBe('done');
}

/** API 신청(자료 준비) — tmodin 자기 화면 문맥으로 */
export async function requestByApi(p: Page, title: string, items: unknown[]): Promise<string> {
  const r = await p.request.post('/api/v1/approvals', { headers: idem(), data: { type: 'dict', basket: `s23-${Date.now()}-${keyN++}`, title, why: `${title} — 시나리오 S-23 자료`, items } });
  return (await json<{ id: string }>(r, 201)).id;
}

export interface DictHit { id: string; name: string; [k: string]: unknown }
/** 사전 항목 값(단어) — 검색 → 상세 본문 글 */
export async function searchWord(p: Page, name: string): Promise<string> {
  const r = await p.request.get(`/api/v1/dictionary/search?q=${encodeURIComponent(name)}&kind=word`);
  expect(r.status()).toBe(200);
  return r.text();
}

/** 큰 XLSX — 행을 흘려 쓴다(메모리에 10만 행을 들지 않음). test-results/s23 아래(git 제외) */
export async function writeBig(name: string, head: string[], n: number, row: (i: number) => string[]): Promise<string> {
  const file = resolve(OUT, name);
  const out = createWriteStream(file);
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: out, useStyles: false, useSharedStrings: false });
  const ws = wb.addWorksheet('자료');
  ws.addRow(head).commit();
  for (let i = 0; i < n; i++) {
    ws.addRow(row(i)).commit();
    if (i % 2000 === 1999) await new Promise((r) => setImmediate(r));
  }
  const done = finished(out);
  await wb.commit();
  await done;
  return file;
}
