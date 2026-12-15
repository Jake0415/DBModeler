// DB 카탈로그 역할 시나리오 도우미(T-P5-212) — s21 · s22 · s29만 쓴다. 자료는 화면 · API로만 만든다(DB 직접 insert 금지).
// 준비 방법은 e2e/behaviors/p5-205 · 206 · 210 시험과 같다(시스템 · 원천은 Admin API, 판은 미리보기 → 저장 API, 모델은 p5-206 자료 도우미).
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { APIRequestContext, Page } from '@playwright/test';
import { acct, apiLogin, expect, gotoIdle, ok } from '../fixtures/p3cov-data';

export type Login = { login: (a: ReturnType<typeof acct>) => Promise<unknown> };
export type Api = APIRequestContext;

/** 쓰기 요청 머리 — 멱등 키 · 행위자(X-NeoDB-Actor) */
export async function hdr(c: Api): Promise<Record<string, string>> {
  return { 'idempotency-key': randomUUID(), 'x-neodb-actor': (await ok<{ id: string }>(await c.get('/api/v1/auth/me'), '나')).id };
}
/** API 계정으로 잠깐 일하고 닫는다 */
export async function asApi<T>(base: string, id: string, fn: (c: Api) => Promise<T>): Promise<T> {
  const c = await apiLogin(base, id);
  try {
    return await fn(c);
  } finally {
    await c.dispose();
  }
}
/** 시험 시스템 — 있으면 그대로, 없으면 Admin API로 만든다 */
export async function ensureSystem(adm: Api, code: string, name: string, schema = code): Promise<void> {
  if ((await adm.get(`/api/v1/systems/${code}`)).ok()) return;
  const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema } });
  expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
}
/** 원천(Admin API) — 반환 = 원천 id */
export async function mkSource(adm: Api, code: string, schemas: string[], env = '운영'): Promise<string> {
  return (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${code}/dbcat/sources`, { headers: await hdr(adm), data: { env, schemas } }), '원천 만들기')).id;
}
/** 원천에 판 하나를 API로 저장(미리보기 → 저장) — 반환 = 판 id */
export async function saveFiles(c: Api, src: string, files: { name: string; text: string }[]): Promise<string> {
  const fd = new FormData();
  for (const f of files) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/plain' }), f.name);
  let pv = await ok<{ id: string; fingerprint: string; status: string }>(await c.post(`/api/v1/dbcat/sources/${src}/previews`, { headers: await hdr(c), multipart: fd }), '미리보기');
  for (let i = 0; pv.status === 'reading' && i < 50; i++) {
    await new Promise((r) => setTimeout(r, 200));
    pv = await ok(await c.get(`/api/v1/dbcat/previews/${pv.id}`), '미리보기 상태');
  }
  return (await ok<{ snapshot: { id: string } }>(await c.post(`/api/v1/dbcat/sources/${src}/snapshots`, { headers: await hdr(c), data: { previewId: pv.id, fingerprint: pv.fingerprint } }), '판 저장')).snapshot.id;
}
export interface AuditEv { act: string; target: string; why?: string; actor: { id: string | null }; at: string }
/** 감사 로그(Admin 조회) — 검색어로 좁힌 행 */
export async function audit(base: string, q: string): Promise<AuditEv[]> {
  return asApi(base, 'tadm', async (a) => (await ok<{ items: AuditEv[] }>(await a.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=100`), '감사 로그')).items);
}
/** 오류 응답 → [상태, 코드] */
export async function errOf(r: Awaited<ReturnType<Api['get']>>): Promise<[number, string]> {
  const t = await r.text();
  let code = '';
  try {
    code = (JSON.parse(t) as { code?: string }).code ?? '';
  } catch {
    code = t.slice(0, 120);
  }
  return [r.status(), code];
}

// ── 화면 ──
/** 계정 바꾸기 — 쿠키를 지우고 그 계정으로 로그인한 뒤 주소를 연다 */
export async function openAs(page: Page, auth: Login, id: string, url: string): Promise<void> {
  await page.context().clearCookies();
  await auth.login(acct(id));
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await gotoIdle(page, url);
}
export const q = (p: Page) => new URL(p.url()).searchParams;
export const pane = (p: Page) => p.locator('#dc-pane');
export const srcSel = (p: Page) => p.getByRole('combobox', { name: '수집 원천' });
export const tab = (p: Page, name: string | RegExp) => p.getByRole('tablist', { name: 'DB 카탈로그' }).getByRole('tab', { name, exact: typeof name === 'string' });
/** 표 행 → 칸 글(앞뒤 공백 뺌) */
export const rowsOf = (p: Page, sel: string) => p.locator(`${sel} tbody tr`).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent ?? '').trim())));
/** 흐린 단추의 이유(aria-describedby) */
export async function whyOf(p: Page, sel: string): Promise<string> {
  const id = await p.locator(sel).getAttribute('aria-describedby');
  return id ? ((await p.locator(`#${id}`).textContent()) ?? '') : '';
}
export const csvFile = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') });
/** [파일 고르기]로 파일을 올린다 */
export async function pickFiles(p: Page, files: { name: string; mimeType: string; buffer: Buffer }[]): Promise<void> {
  const chooser = p.waitForEvent('filechooser');
  await p.locator('#dc-pick').click();
  await (await chooser).setFiles(files);
}
/** 화면 단추로 파일을 받는다 — 이름 · 바이트 */
export async function download(p: Page, sel: string): Promise<{ name: string; buf: Buffer }> {
  const [d] = await Promise.all([p.waitForEvent('download'), p.locator(sel).click()]);
  return { name: d.suggestedFilename(), buf: await readFile((await d.path())!) };
}
export const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
/** 미리보기 [판으로 저장] → 확인 창 [판으로 저장] */
export async function saveSnapshot(p: Page): Promise<void> {
  await p.locator('#dc-save').click();
  await p.getByRole('dialog', { name: '판으로 저장' }).getByRole('button', { name: '판으로 저장' }).click();
}
export const NO_VIEW = 'DB 카탈로그를 볼 권한이 없습니다';
/**
 * 수집 이력 [두 판 비교]를 화면에서 고른다 — 이전 칸을 최신 판으로(같은 판 → 안내), 이후 칸을 옛 판으로 고르면 순번 작은 판이 ‘이전’으로 맞춰진다(F-039).
 * 결과 = 비교 표 행 [구분, 대상, 이전, 이후]
 */
export async function pickCompare(p: Page, older: string, newer: string): Promise<string[][]> {
  await p.locator('#dc-ca').selectOption(newer);
  await expect(p.locator('#dc-cmp')).toHaveText('서로 다른 두 판을 고르세요');
  await p.locator('#dc-cb').selectOption(older);
  await expect(p.locator('#dc-ca')).toHaveValue(older);
  await expect(p.locator('#dc-cb')).toHaveValue(newer);
  await expect(p.locator('#dc-cmp tbody tr').first()).toBeVisible({ timeout: 20_000 });
  return rowsOf(p, '#dc-cmp');
}
/** 원천 관리 패널이 잠겼는지 — 입력 · 저장 · 새 원천 모두 흐림 + 같은 이유(BH-db-catalog-039) */
export async function expectSourcePanelLocked(p: Page, why: string): Promise<void> {
  await p.getByRole('button', { name: '원천 관리', exact: true }).click();
  for (const s of ['#sf-env', '#sf-sch', '#sf-st', '#sf-ext', '#sf-exc', '#sf-exv']) await expect(p.locator(s), s).toBeDisabled();
  for (const s of ['#sf-save', '#sf-new']) {
    await expect(p.locator(s), s).toHaveAttribute('aria-disabled', 'true');
    expect(await whyOf(p, s), s).toBe(why);
  }
}
export const pct = (r: number | null | undefined) => (r == null ? '—' : `${Number(r).toFixed(1)}%`);
