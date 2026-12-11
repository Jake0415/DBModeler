// T-P3-904 — 개인정보(R5) · 코드 E2E 공용 도우미. 자료는 API(결재 포함)와 공동 편집 쓰기로만 만든다(DB 직접 쓰기 없음).
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import type * as Y from 'yjs';
import { transactAtomic } from '../../packages/model-doc/src/index';
import { CollabClient, sidOf, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { loginWith, testPassword } from '../scenarios/support';

export const BASE = `http://localhost:${process.env.WEB_PORT || 5173}`;
export const idem = () => ({ 'idempotency-key': randomUUID() });

export async function apiOf(id: string): Promise<APIRequestContext> {
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  expect(r.status(), `${id} 로그인`).toBe(200);
  return c;
}
export async function withApi<T>(id: string, fn: (c: APIRequestContext) => Promise<T>): Promise<T> {
  const c = await apiOf(id);
  try {
    return await fn(c);
  } finally {
    await c.dispose();
  }
}
/** 계정마다 새 브라우저 문맥 — 부른 쪽이 문맥을 닫는다 */
export async function pageOf(browser: Browser, id: string): Promise<Page> {
  const p = await (await browser.newContext({ baseURL: BASE, viewport: { width: 1920, height: 1080 } })).newPage();
  expect((await loginWith(p, id, testPassword())).status(), `${id} 로그인`).toBe(200);
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return p;
}

export async function ensureSystem(code: string, name: string): Promise<void> {
  await withApi('tadm', async (c) => {
    if ((await c.get(`/api/v1/systems/${code}`)).ok()) return;
    const r = await c.post('/api/v1/systems', { headers: idem(), data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(r.status(), await r.text()).toBe(201);
  });
}
export async function makeArea(sys: string, name: string): Promise<{ id: string; ver: number }> {
  return withApi('tadm', async (c) => {
    const r = await c.post(`/api/v1/systems/${sys}/areas`, { headers: idem(), data: { name } });
    expect(r.status(), await r.text()).toBe(201);
    const { id } = (await r.json()) as { id: string };
    const vs = (await (await c.get(`/api/v1/areas/${id}/versions`)).json()) as { items: Array<{ ver: number; state: string }> };
    return { id, ver: vs.items.find((x) => x.state === 'edit')!.ver };
  });
}

export type Json = Record<string, unknown>;
/** 사전 신청(API) → 문서 ID */
export async function requestDict(title: string, items: Json[], by = 'tmod'): Promise<string> {
  return withApi(by, async (c) => {
    const r = await c.post('/api/v1/approvals', { headers: idem(), data: { type: 'dict', basket: `P904-${randomUUID()}`, title, why: 'P904 시험 자료', items } });
    expect(r.status(), `${title} — ${await r.text()}`).toBe(201);
    return ((await r.json()) as { id: string }).id;
  });
}
/** 한 사람의 승인 — 상태 · 본문 그대로 */
export async function approveBy(who: string, id: string): Promise<{ status: number; body: Json }> {
  return withApi(who, async (c) => {
    const d = (await (await c.get(`/api/v1/approvals/${id}`)).json()) as { rev: number };
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: 'P904 승인' } });
    return { status: r.status(), body: (await r.json()) as Json };
  });
}
/** 끝까지 승인(DA → 기관 담당자) */
export async function approveAll(id: string, by: readonly string[] = ['tda', 'town']): Promise<void> {
  for (const who of by) {
    const r = await approveBy(who, id);
    expect(r.status, `${who} 승인 — ${JSON.stringify(r.body)}`).toBe(200);
    if (r.body.step === 'done') return;
  }
  throw new Error(`문서 ${id} 승인이 끝나지 않았다`);
}
export const applyDict = async (title: string, items: Json[]): Promise<void> => approveAll(await requestDict(title, items));

export interface Hit { id: string; kind: string; name: string; ver: number }
/** 이름이 꼭 같은 사전 항목 */
export async function findItem(who: string, kind: string, name: string): Promise<Hit | null> {
  return withApi(who, async (c) => {
    const r = await c.get(`/api/v1/dictionary/search?kind=${kind}&q=${encodeURIComponent(name)}&limit=50`);
    expect(r.status(), await r.text()).toBe(200);
    return ((await r.json()) as { items: Hit[] }).items.find((x) => x.name === name) ?? null;
  });
}
export async function mustFind(kind: string, name: string): Promise<Hit> {
  const f = await findItem('tda', kind, name);
  if (!f) throw new Error(`사전에 없음: ${kind} ${name}`);
  return f;
}

/** 공동 편집 문서에 쓴다(tmod 세션) — 저장 ACK까지 */
export async function writeDoc(h: CollabHandle, tmod: Page, area: { id: string; ver: number }, fn: (doc: Y.Doc) => void): Promise<void> {
  const c = await CollabClient.open({ url: h.url, name: `model:${area.id}:${area.ver}`, sid: await sidOf(tmod.context()) });
  try {
    const n = c.acked;
    transactAtomic(c.doc, fn);
    await waitUntil(() => c.acked > n || c.of('reject').length > 0, 20_000, '시험 모델 저장 ACK');
    expect(c.of('reject').map((x) => x.reason), '공동 편집 쓰기 거부 없음').toEqual([]);
  } finally {
    c.destroy();
  }
}
/** 서버본을 새 접속으로 읽는다 */
export async function readDoc<T>(h: CollabHandle, tmod: Page, area: { id: string; ver: number }, fn: (doc: Y.Doc) => T): Promise<T> {
  const c = await CollabClient.open({ url: h.url, name: `model:${area.id}:${area.ver}`, sid: await sidOf(tmod.context()) });
  try {
    return fn(c.doc);
  } finally {
    c.destroy();
  }
}
export const attrOf = (id: string, name: string, phys: string, len: number, o: Json = {}) => ({ id, name, phys, type: 'V', len, scale: null, pk: false, nn: false, dom: null, desc: `${name} 값을 관리한다`, ...o });
