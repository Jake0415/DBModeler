// T-P3-031(P1 ~ P2 추적 행 시험 채우기) 공용 준비 도우미 — 시험 자료는 API로만 만든다(DB 직접 쓰기 없음).
// - 사전 항목: tmod 신청 → 결재선 승인(tda · tbiz · town) → 반영(dictionary-g6b08과 같은 방식).
// - 사용처: tadm이 시스템을 만들고 tmod가 엑셀 정의서 가져오기(새 영역)로 작업 모델을 만든 뒤, worker 판정 투영이 사용처를 잡을 때까지 기다린다.
// 이 파일 이름에 .spec. · .test.을 쓰지 않는다(F-080 — Playwright가 시험으로 모으지 않게).
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { testPassword } from './dict-data';
import { XLSX_MIME, defXlsx, type DefRow } from './model-def-data';

export type Step = 'da' | 'biz' | 'final';
export const APPROVER: Readonly<Record<Step, string>> = { da: 'tda', biz: 'tbiz', final: 'town' };
export interface Item {
  key: string;
  kind: 'word' | 'term' | 'domain';
  op: 'add' | 'change' | 'retire' | 'delete';
  name: string;
  abbr?: string;
  itemId?: string;
  itemVer?: number;
  dom?: string;
  parts?: string[];
  after?: Record<string, unknown>;
}
export interface Found {
  id: string;
  kind: string;
  name: string;
  abbr: string;
  ver: number;
  src: string;
  status?: string;
}
export interface Doc {
  id: string;
  rev: number;
  step: string;
}

export async function apiLogin(baseURL: string, id: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const r = await ctx.post('/api/v1/auth/login', { data: { id, password: testPassword() } });
  if (r.status() !== 200) throw new Error(`${id} 로그인 실패 ${r.status()} ${await r.text()}`);
  return ctx;
}
export async function ok<T>(r: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  if (!r.ok()) throw new Error(`${what} 실패 ${r.status()} ${await r.text()}`);
  return (await r.json()) as T;
}

/** tmod 신청 — upTo 단계까지 승인('done' = 반영, 'none' = 진행 중으로 둠). 반환 = 문서 */
export async function requestDict(baseURL: string, title: string, items: Item[], upTo: 'done' | 'none' | Step = 'done', by = 'tmod'): Promise<Doc> {
  const ctxs = new Map<string, APIRequestContext>();
  const as = async (id: string) => {
    if (!ctxs.has(id)) ctxs.set(id, await apiLogin(baseURL, id));
    return ctxs.get(id)!;
  };
  try {
    let doc = await ok<Doc>(
      await (await as(by)).post('/api/v1/approvals', {
        headers: { 'Idempotency-Key': randomUUID() },
        data: { type: 'dict', basket: `P3COV-${randomUUID()}`, title, why: 'T-P3-031 시험 자료', items },
        timeout: 120_000,
      }),
      `${title} 신청`,
    );
    for (let i = 0; upTo !== 'none' && i < 5 && doc.step !== 'done'; i++) {
      const stepNow = doc.step as Step;
      const who = APPROVER[stepNow];
      if (!who) throw new Error(`${doc.id}: 모르는 단계 ${doc.step}`);
      doc = await ok<Doc>(
        await (await as(who)).post(`/api/v1/approvals/${doc.id}/approve`, { headers: { 'If-Match': String(doc.rev) }, data: {}, timeout: 120_000 }),
        `${doc.id} ${doc.step} 승인(${who})`,
      );
      if (upTo === stepNow) break;
    }
    if (upTo === 'done' && doc.step !== 'done') throw new Error(`${doc.id}: 반영되지 않음(${doc.step})`);
    return doc;
  } finally {
    for (const c of ctxs.values()) await c.dispose();
  }
}

export async function search(baseURL: string, q: string, extra = ''): Promise<Found[]> {
  const ctx = await apiLogin(baseURL, 'tda');
  try {
    return (await ok<{ items: Found[] }>(await ctx.get(`/api/v1/dictionary/search?q=${encodeURIComponent(q)}&limit=200${extra}`), `검색 ${q}`)).items;
  } finally {
    await ctx.dispose();
  }
}

/** tadm이 시스템을 만든다(시드에는 시스템이 없다) */
export async function makeSystem(baseURL: string, code: string, name: string): Promise<void> {
  const adm = await apiLogin(baseURL, 'tadm');
  try {
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    if (r.status() !== 201) throw new Error(`시스템 만들기 실패 ${r.status()} ${await r.text()}`);
  } finally {
    await adm.dispose();
  }
}

/** tmod 엑셀 정의서 가져오기(새 영역) → 반영. 반환 = 영역 id(시스템 영역 목록에서 이름으로) */
export async function importModel(baseURL: string, sys: string, areaName: string, rows: DefRow[]): Promise<string> {
  const mod = await apiLogin(baseURL, 'tmod');
  try {
    const xlsx = await defXlsx(rows);
    const up = await mod.post(`/api/v1/systems/${sys}/model-imports`, {
      headers: { 'idempotency-key': randomUUID() },
      multipart: { target: 'new_area', areaName, file: { name: 'p3cov.xlsx', mimeType: XLSX_MIME, buffer: xlsx } },
    });
    if (up.status() !== 202) throw new Error(`가져오기 올리기 실패 ${up.status()} ${await up.text()}`);
    const id = ((await up.json()) as { id: string }).id;
    let b = { status: 'reading', rev: 0 };
    for (let i = 0; i < 60 && b.status !== 'ready'; i++) {
      await new Promise((r) => setTimeout(r, 1_000));
      b = ((await (await mod.get(`/api/v1/model-imports/${id}`)).json()) as { batch: typeof b }).batch;
    }
    if (b.status !== 'ready') throw new Error(`가져오기 읽기가 끝나지 않음(${b.status})`);
    const plan = (await (await mod.get(`/api/v1/model-imports/${id}/plan`)).json()) as { planSeq: number };
    const c = await mod.post(`/api/v1/model-imports/${id}/commit`, { headers: { 'if-match': String(b.rev), 'idempotency-key': randomUUID() }, data: { planSeq: plan.planSeq } });
    if (c.status() !== 200) throw new Error(`가져오기 반영 실패 ${c.status()} ${await c.text()}`);
    const areas = await ok<{ items: Array<{ id: string; name: string }> }>(await mod.get(`/api/v1/systems/${sys}/areas`), '영역 목록');
    const a = areas.items.find((x) => x.name === areaName);
    if (!a) throw new Error(`영역 없음: ${areaName}`);
    return a.id;
  } finally {
    await mod.dispose();
  }
}

/** 사용처 수는 worker 판정 투영(judge)이 끝나야 잡힌다 — 상세 usageTotal이 잡힐 때까지 기다린다(전체 60초 상한, F-822) */
export async function waitUsage(baseURL: string, f: Found): Promise<number> {
  const mod = await apiLogin(baseURL, 'tmod');
  try {
    const LIMIT = 60_000;
    const t0 = Date.now();
    let use = 0;
    while (use === 0 && Date.now() - t0 < LIMIT) {
      const d = await mod.get(`/api/v1/dictionary/${f.kind}/${f.id}`, { timeout: Math.max(1_000, LIMIT - (Date.now() - t0)) });
      use = d.ok() ? (((await d.json()) as { usageTotal?: number }).usageTotal ?? 0) : 0;
      if (use === 0) await new Promise((r) => setTimeout(r, 1_000));
    }
    if (use === 0) throw new Error(`판정 투영 60초 뒤에도 ${f.name} 사용처가 0 — 가져오기 반영이 사용처에 잡히지 않음`);
    return use;
  } finally {
    await mod.dispose();
  }
}

// ── 화면 도우미 ──
export const acct = (id: string) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 없음: ${id}`);
  return a;
};
/** 새 브라우저 문맥(다른 계정)으로 로그인한 화면 */
/** onContext — 컨텍스트를 만든 직후 부른다(로그인이 실패해도 부른 쪽이 닫을 수 있게) */
export async function pageAs(browser: Browser, baseURL: string, id: string, onContext?: (c: BrowserContext) => void): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 } });
  onContext?.(ctx);
  const p = await ctx.newPage();
  await p.goto('/login');
  await p.getByLabel('ID', { exact: true }).fill(id);
  await p.getByLabel('비밀번호', { exact: true }).fill(testPassword());
  await p.getByRole('button', { name: '로그인', exact: true }).click();
  await p.waitForURL((u) => !u.pathname.startsWith('/login'));
  return p;
}
export async function gotoIdle(p: Page, url: string): Promise<void> {
  await p.goto(url);
  await p.waitForLoadState('networkidle');
}
// 개발 서버(React StrictMode)는 같은 알림을 두 번 띄울 수 있다 — 첫 알림만 본다
export const toastWith = (p: Page, text: string | RegExp) => p.locator('#toasts .toast').filter({ hasText: text }).first();
export const sel = (f: Found) => `/dictionary?sel=${encodeURIComponent(`${f.kind}/${f.id}`)}`;
export const detailOf = (p: Page) => p.getByRole('complementary', { name: '항목 상세' });
export const basketRows = (p: Page) => p.locator('#q-body tr[data-key]');

/** 오늘(이 기기 시간대) YYYY-MM-DD에서 n일 전 */
export function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export { expect };
