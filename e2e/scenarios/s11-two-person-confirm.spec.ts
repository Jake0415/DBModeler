// S-11 두 사람 확인(T-P4-108, 역할 시나리오 QA) — tadm(Admin)이 신청 → town · town2(기관 담당자)가 확인.
// 정의: docs/impl/01-task-list.md S-11 — 느슨해지는 정책 · 높은 역할 부여 · 높은 역할의 담당 넓히기 → 두 사람 확인 /
//   거부: 신청자 · 받는 사람 확인 불가 · 확인 직전 값이 바뀌면 적용 안 함 · 7일 자동 취소(+ 거절 · 취소).
// 기대 근거(목업 = 사양): settings.html(기관 › 결재 저장 → 확인 요청 사유 창 · #ar-ban 띠 · 계정 패널 #uf-preview · 553줄 ‘… 기관 담당자 확인 뒤 적용됩니다’),
//   approvals.html 205 ~ 248줄(확인 요청 탭 canARbox · drawAR · decide), 결정 D-123 ⑥(7일 자동 취소) · D-130 ④(값 바뀜 = stale),
//   권한: org.openapi.json orgConfirmAdminRequest(admin.confirm · users + 서비스 재검사 adminConfirmDeny — self_request · self_target 403).
// - 신청 · 확인 · 거절 · 취소는 실제 화면 조작, 결과는 화면 + API(정책 · 사용자 값 · 요청 상태) + 감사 · 알림으로 본다.
// - 시험마다 스스로 시작 상태를 만든다(앞 시험 실패가 뒤 시험을 건너뛰게 하지 않게 serial이 아님 — 실패 뒤 새 worker면 파일 시작 DB 복원이 다시 돈다).
// - 7일 경과: API · 시험 도구에 시각을 앞당기는 방법이 없다(기한 = org.admin_requests.until, 신청 때 고정 · 설정 NEODB_ADMIN_REQUEST_TTL_DAYS는 서버 전체에 걸림).
//   그래서 그 요청 한 행의 신청 시각 · 기한 칸만 8일 앞당기는 UPDATE 한 줄을 쓴다(insert 없음 — login.spec 029 · p4-304 선례). 그 뒤 판정은 모두 서버가 한다.
//   두 칸은 앱 계정(neodb_app)에 UPDATE 권한이 없어(0036 열 단위 GRANT) 이 worktree 개발 DB의 소유 계정(.env DATABASE_OWNER_URL)으로 한다 —
//   그 주소의 서버 · 포트 · DB 이름이 이 시나리오가 잠그고 복원하는 DB(scenario-db databaseUrl = .env DATABASE_URL)와 같을 때만 연결한다(TP4108-02).
// - 자동 취소는 worker 정기 작업(org.admin_requests_expire — D-123 ⑥ · 매시 정각)이 확정한다. 시험은 정각을 기다릴 수 없어 그 작업 본문
//   (apps/worker/dist jobs/expiry.js expireAdminRequests — 등록표가 부르는 같은 함수)을 지금 시각으로 한 번 부르고, **확인 POST 전에**
//   worker가 남긴 결과(처리 1건 · 감사 · 신청자 알림)를 먼저 단언한다(TP4108-01 — api 늦은 만료 길이 대신 확정해도 통과하지 않게).
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, test, type APIRequestContext, type Browser, type Page, type Request, type Response } from '@playwright/test';
import { apiLogin, ok } from '../fixtures/p3cov-data';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { databaseUrl, resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { openAs, shot } from './support';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });
test.describe.configure({ timeout: 180_000 });
resetScenarioBeforeAll();

type Ar = { id: string; no: string; kind: string; title: string; status: string; rev: number; until: string; canConfirm: boolean; deny: string | null; requester: string; target: string | null };
type Pending = { id: string; no: string; kind: string; until: string };
type UserDto = { id: string; roles: string[]; systems: string[]; pendingRoles?: string[] };
type Policy = { ver: number; finalDict: boolean; selfAppr: boolean };

const pages: Page[] = [];
const apis: APIRequestContext[] = [];
async function as(browser: Browser, baseURL: string, id: string): Promise<Page> {
  const p = await openAs(browser, baseURL, id);
  await p.setViewportSize({ width: 1600, height: 1000 });
  pages.push(p);
  return p;
}
async function api(baseURL: string, id: string): Promise<APIRequestContext> {
  const c = await apiLogin(baseURL, id);
  apis.push(c);
  return c;
}
test.afterEach(async () => {
  for (const p of pages.splice(0)) await p.context().close().catch(() => undefined);
  for (const c of apis.splice(0)) await c.dispose().catch(() => undefined);
});

const toast = (p: Page, text: string) => p.locator('.toast', { hasText: text });
const row = (p: Page, no: string) => p.locator(`#ar-rows tr[data-ar="${no}"]`);
const det = (p: Page) => p.locator('#ar-detail');
const isRes = (path: string, method: string) => (r: Response) => new URL(r.url()).pathname === path && r.request().method() === method;

/** 기한 칸(until · created_at)은 앱 계정(neodb_app)에 UPDATE 권한이 없다(0036 열 단위 GRANT) — 이 worktree 개발 DB의 소유 계정 주소(.env DATABASE_OWNER_URL)로 한 줄만 */
function ownerUrl(): string {
  const url = process.env.DATABASE_OWNER_URL ?? parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).DATABASE_OWNER_URL;
  const u = url ? new URL(url) : null;
  if (!u || !['localhost', '127.0.0.1'].includes(u.hostname) || u.port !== '55432' || !/^neodb_[a-z0-9_]+$/.test(u.pathname.slice(1)) || u.search) throw new Error('.env DATABASE_OWNER_URL이 이 worktree 개발 DB(localhost:55432/neodb_*)가 아닙니다');
  // 이 시나리오가 잠그고 복원하는 DB(databaseUrl)와 서버 · 포트 · DB 이름이 모두 같아야 한다 — 다른 worktree · 관문 DB에는 연결하지 않는다(TP4108-02)
  const app = new URL(databaseUrl());
  const target = (x: URL) => `${x.hostname}:${x.port || '5432'}/${decodeURIComponent(x.pathname.slice(1))}`;
  if (target(u) !== target(app)) throw new Error(`DATABASE_OWNER_URL(${target(u)})이 이 시나리오 DB(${target(app)})와 다릅니다 — 연결하지 않습니다`);
  return url!;
}
/** worker 정기 작업 org.admin_requests_expire 본문을 지금 시각으로 한 번(머리 주석) — 앱 계정(DATABASE_URL = 이 시나리오 DB)으로. 처리한 요청 수 */
async function runWorkerAdminExpiry(): Promise<number> {
  const root = resolve(__dirname, '../..');
  const win = process.platform === 'win32';
  // 시험이 띄우는 worker와 같은 빌드(e2e/fixtures/import-worker.ts startImportWorker — worker:install = tsc -b apps/worker + 설치)
  execFileSync(win ? 'npm.cmd' : 'npm', ['run', 'worker:install'], { cwd: root, stdio: 'ignore', shell: win });
  const { expireAdminRequests } = (await import(resolve(root, 'apps/worker/dist/jobs/expiry.js'))) as { expireAdminRequests: (db: unknown, now: Date) => Promise<number> };
  const { createDb } = (await import('@neodb/db')) as { createDb: (url: string, max: number) => { db: unknown; pool: { end(): Promise<void> } } };
  const { db, pool } = createDb(databaseUrl(), 1);
  try {
    return await expireAdminRequests(db, new Date());
  } finally {
    await pool.end();
  }
}
async function policy(c: APIRequestContext): Promise<Policy> {
  return ok<Policy>(await c.get('/api/v1/approval-policy'), '결재 정책');
}
async function user(c: APIRequestContext, id: string): Promise<UserDto> {
  return ok<UserDto>(await c.get(`/api/v1/users/${id}`), `사용자 ${id}`);
}
async function arOf(c: APIRequestContext, id: string): Promise<Ar> {
  return ok<Ar>(await c.get(`/api/v1/admin-requests/${id}`), `확인 요청 ${id}`);
}
async function auditActs(c: APIRequestContext, q: string): Promise<string[]> {
  const ev = await ok<{ items: Array<{ act: string }> }>(await c.get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=100`), '감사');
  return ev.items.map((x) => x.act);
}
async function notices(c: APIRequestContext): Promise<string> {
  return JSON.stringify(await ok<unknown>(await c.get('/api/v1/notifications?limit=100'), '알림'));
}

/** 시드에는 시스템이 없다(D-043) — 담당 넓히기 대상 RQMS와 ERP를 tadm이 API로 만든다 */
async function ensureSystems(adm: APIRequestContext): Promise<void> {
  for (const [code, name] of [['ERP', '통합ERP'], ['RQMS', '요구사항관리']] as const) {
    if ((await adm.get(`/api/v1/systems/${code}`)).ok()) continue;
    const r = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'PostgreSQL', dbmsVersion: '16', schema: code.toLowerCase() } });
    expect(r.status(), `시스템 ${code} — ${await r.text()}`).toBe(201);
  }
}
/** 결재 정책을 조이는 쪽(최종 승인 켬 · 자기 승인 비허용)으로 — 조이기는 확인 없이 바로 적용된다 */
async function ensureStrict(adm: APIRequestContext): Promise<void> {
  const cur = await policy(adm);
  if (cur.finalDict && !cur.selfAppr) return;
  const r = await adm.put('/api/v1/approval-policy', { headers: { 'if-match': String(cur.ver) }, data: { finalDict: true, selfAppr: false, why: 'S-11 시작 상태' } });
  expect(r.status(), `정책 준비 — ${await r.text()}`).toBe(200);
  expect(((await r.json()) as { adminRequest: unknown }).adminRequest, '조이기는 확인 요청 없음').toBeNull();
}

/** tadm: 설정 › 기관 › 결재에서 느슨해지는 변경을 저장 → 사유 창 → 확인 요청(저장 응답의 adminRequest) */
async function loosenPolicyUi(p: Page, change: 'selfOn' | 'finalOff', why: string): Promise<Pending> {
  await p.goto('/settings#org');
  await p.waitForLoadState('networkidle');
  if (change === 'selfOn') {
    await expect(p.locator('#self-off')).toBeChecked();
    await p.locator('#self-on').check();
  } else {
    await expect(p.locator('#fin-dict')).toBeChecked();
    await p.locator('#fin-dict').uncheck();
  }
  await p.getByRole('button', { name: '저장', exact: true }).click();
  const dlg = p.getByRole('dialog', { name: '결재 정책 — 기관 담당자 확인 요청' });
  await expect(dlg).toBeVisible();
  await dlg.getByLabel(/^사유/).fill(why);
  const [res] = await Promise.all([p.waitForResponse(isRes('/api/v1/approval-policy', 'PUT')), dlg.getByRole('button', { name: '확인' }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  const ar = ((await res.json()) as { adminRequest: Pending | null }).adminRequest;
  expect(ar?.no, '느슨해지는 정책 = 확인 요청').toMatch(/^AR-\d+$/);
  await expect(toast(p, '기관 담당자 확인을 요청했습니다 — 확인되면 적용됩니다(7일 안)')).toBeVisible();
  return ar!;
}

/**
 * tadm: 설정 › 사용자 계정 패널에서 바꾸고 저장 → 영향 띠(#uf-preview) → 사유 → [이대로 저장] — PATCH 응답.
 * 사유란(목업 settings.html 548줄 — 위험한 겸임 · 기관 담당자 확인 대기(gate.req) · 첫 기관 담당자일 때만 ‘부여 사유 *’ · 686줄 비우면 저장 안 함):
 *  why = 문자열 → 높은 역할 부여 · 높은 역할의 담당 넓히기 — 필수 사유란을 단언하고, 비운 채 [이대로 저장]은 PATCH 없이 aria-invalid인지 본 뒤 채운다.
 *  why = null → 사유가 필요 없는 일반 변경(모델러 담당 시스템 바꾸기) — 사유란이 없어야 한다(TP4108-03).
 */
async function saveUserUi(p: Page, id: string, name: string, change: (p: Page) => Promise<void>, why: string | null): Promise<{ status: number; adminRequest: Pending | null }> {
  await p.goto(`/settings?user=${id}`);
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#pn-acct h2')).toHaveText(name);
  await change(p);
  await p.getByRole('button', { name: `${name} 저장` }).click();
  const band = p.locator('#uf-preview');
  await expect(band).toBeVisible();
  const whyIn = p.locator('#pv-why');
  if (why === null) {
    await expect(band.locator('#pv-yes')).toBeVisible();
    await expect(whyIn, '일반 변경 = 사유란 없음').toHaveCount(0);
  } else {
    await expect(whyIn, '확인이 필요한 변경 = 사유란').toBeVisible();
    await expect(whyIn).toHaveAttribute('aria-required', 'true');
    await expect(p.locator('label[for="pv-why"]')).toHaveText(/부여 사유 \*$/);
    const patched: Request[] = [];
    const spy = (r: Request) => {
      if (new URL(r.url()).pathname === `/api/v1/users/${id}` && r.method() === 'PATCH') patched.push(r);
    };
    p.on('request', spy);
    await p.locator('#pv-yes').click();
    await expect(whyIn, '사유를 비우면 저장 안 함').toHaveAttribute('aria-invalid', 'true');
    await expect(whyIn).toBeFocused();
    await expect(band).toBeVisible();
    p.off('request', spy);
    expect(patched, '사유 없이 PATCH 없음').toHaveLength(0);
    await whyIn.fill(why);
  }
  const [res] = await Promise.all([p.waitForResponse(isRes(`/api/v1/users/${id}`, 'PATCH')), p.locator('#pv-yes').click()]);
  const body = (await res.json()) as { adminRequest?: Pending | null };
  return { status: res.status(), adminRequest: body.adminRequest ?? null };
}

/** 결재함 › 확인 요청 탭에서 그 요청을 연다 */
async function openConfirm(p: Page, ar: { id: string; no: string }): Promise<void> {
  await p.goto(`/approvals?box=confirm&ar=${ar.id}`);
  await p.waitForLoadState('networkidle');
  await expect(p.locator('#ar-rows')).toBeVisible();
  await expect(det(p).locator('h3')).toContainText(`${ar.no} · `);
}
/** 확인하고 적용(화면) — 확인 POST 응답 */
async function confirmUi(p: Page, ar: { id: string; no: string }): Promise<Response> {
  await openConfirm(p, ar);
  await expect(row(p, ar.no).locator('.badge')).toHaveText('확인 대기');
  const [res] = await Promise.all([p.waitForResponse(isRes(`/api/v1/admin-requests/${ar.id}/confirm`, 'POST')), p.locator('#ar-ok').click()]);
  return res;
}
/** 신청자 · 받는 사람의 API 확인 시도 — 403 + 이유 */
async function expectConfirmDenied(c: APIRequestContext, ar: Ar, reason: 'self_request' | 'self_target'): Promise<void> {
  const r = await c.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'if-match': String(ar.rev) } });
  const text = await r.text();
  expect(r.status(), `확인 거부 ${reason} — ${text}`).toBe(403);
  expect(text, '거부 이유').toContain(reason);
}

test.beforeAll('시스템 ERP · RQMS(API)', async ({ baseURL }) => {
  const adm = await apiLogin(baseURL!, 'tadm');
  try {
    await ensureSystems(adm);
  } finally {
    await adm.dispose();
  }
});

test('[S-11] ① 느슨해지는 정책(자기 승인 허용) — 바로 적용 안 됨 → 신청자 tadm은 확인 불가(화면 · 403) → town이 확인하면 적용', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  await ensureStrict(adm);
  const a = await as(browser, baseURL!, 'tadm');
  const ar = await loosenPolicyUi(a, 'selfOn', 'S-11 겸임자 업무 지원');
  // 바로 적용되지 않음 — 화면 값 그대로 · 확인 대기 띠 · API 값 그대로
  await expect(a.locator('#self-off')).toBeChecked();
  await expect(a.locator('#ar-ban .banner')).toContainText(`기관 담당자 확인 대기 · ${ar.no} — 결재 정책 — 자기 승인 허용`);
  expect((await policy(adm)).selfAppr, '확인 전 정책 그대로').toBe(false);
  expect(ar.kind).toBe('policy_loosen');
  // 신청자 본인은 확인할 수 없다 — 화면(버튼 없음 · 문구) + API 403 self_request
  await openConfirm(a, ar);
  await expect(det(a)).toContainText('내가 신청한 변경은 확인할 수 없습니다');
  await expect(a.locator('#ar-ok')).toHaveCount(0);
  await expect(a.locator('#ar-wd')).toHaveText('확인 요청 취소');
  await shot(a, 's11-1-tadm-self-request');
  const x = await arOf(adm, ar.id);
  expect({ canConfirm: x.canConfirm, deny: x.deny }).toEqual({ canConfirm: false, deny: 'self_request' });
  await expectConfirmDenied(adm, x, 'self_request');
  expect((await arOf(adm, ar.id)).status, '거부 뒤 대기 그대로').toBe('wait');
  // 다른 사람(town)이 확인 → 적용
  const o = await as(browser, baseURL!, 'town');
  const res = await confirmUi(o, ar);
  expect(res.status(), await res.text()).toBe(200);
  await expect(toast(o, `${ar.no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다`)).toBeVisible();
  await expect(row(o, ar.no).locator('.badge')).toHaveText('확인됨 · 적용');
  await shot(o, 's11-1-town-confirmed');
  expect((await policy(adm)).selfAppr, '확인 뒤 정책 적용').toBe(true);
  await a.goto('/settings#org');
  await a.waitForLoadState('networkidle');
  await expect(a.locator('#self-on')).toBeChecked();
  await expect(a.locator('#ar-ban .banner')).toHaveCount(0);
  const acts = await auditActs(await api(baseURL!, 'town'), ar.no);
  expect(acts).toEqual(expect.arrayContaining(['관리 변경 확인 요청', '관리 변경 확인 — 적용']));
  expect(await notices(adm)).toContain(`${ar.no} 확인됨 · 적용`);
});

test('[S-11] ② 높은 역할 부여(tmodin에 DA) — 확인 대기 → 받는 사람 tmodin은 확인 불가 → town2가 확인하면 역할 적용', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  expect((await user(adm, 'tmodin')).roles).toEqual(['modeler']);
  const a = await as(browser, baseURL!, 'tadm');
  const saved = await saveUserUi(a, 'tmodin', '시험 모델러(내부)', (p) => p.locator('#pn-acct input[data-role="da"]').check(), 'S-11 2단계 사업 DA');
  expect(saved.status).toBe(200);
  expect(saved.adminRequest?.kind, '높은 역할 = 확인 요청').toBe('role_grant');
  const ar = saved.adminRequest!;
  await expect(toast(a, '시험 모델러(내부): DA는 기관 담당자 확인 뒤 적용됩니다')).toBeVisible();
  await expect(a.locator('#uf-pending')).toContainText('역할 확인 대기');
  const before = await user(adm, 'tmodin');
  expect({ roles: before.roles, pendingRoles: before.pendingRoles }, '확인 전 역할 그대로 · 대기 역할 DA').toEqual({ roles: ['modeler'], pendingRoles: ['da'] });
  // 받는 사람(확인 권한 없는 모델러) — 박스는 보이지만 확인할 수 없다
  const t = await as(browser, baseURL!, 'tmodin');
  await openConfirm(t, ar);
  await expect(det(t)).toContainText('나에게 주는 역할은 내가 확인할 수 없습니다');
  await expect(t.locator('#ar-ok')).toHaveCount(0);
  await shot(t, 's11-2-tmodin-self-target');
  // 다른 사람(town2)이 확인 → 적용
  const o2 = await as(browser, baseURL!, 'town2');
  const res = await confirmUi(o2, ar);
  expect(res.status(), await res.text()).toBe(200);
  await expect(toast(o2, `${ar.no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다`)).toBeVisible();
  await expect(row(o2, ar.no).locator('.badge')).toHaveText('확인됨 · 적용');
  const after = await user(adm, 'tmodin');
  expect(after.roles.sort(), '확인 뒤 DA 적용').toEqual(['da', 'modeler']);
  expect(after.pendingRoles ?? []).toEqual([]);
  // 화면: 사용자 목록에서 확인 대기 배지가 사라지고 DA가 체크됨
  await a.goto('/settings?user=tmodin');
  await a.waitForLoadState('networkidle');
  await expect(a.locator('#pn-acct input[data-role="da"]')).toBeChecked();
  await expect(a.locator('#u-rows tr[data-u="tmodin"] .badge.b-warning', { hasText: '확인 대기' })).toHaveCount(0);
  const done = await arOf(adm, ar.id);
  expect(done.status).toBe('ok');
  expect(await auditActs(await api(baseURL!, 'town'), ar.no)).toEqual(expect.arrayContaining(['관리 변경 확인 요청', '관리 변경 확인 — 적용']));
});

test('[S-11] ③ 높은 역할의 담당 넓히기(기관 담당자 town2에 RQMS) — 받는 사람 town2는 확인 불가(화면 · 403) → town이 확인하면 적용', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  expect((await user(adm, 'town2')).systems).toEqual(['ERP']);
  const a = await as(browser, baseURL!, 'tadm');
  const saved = await saveUserUi(a, 'town2', '시험 기관 담당자2', (p) => p.locator('#pn-acct input[data-sys="RQMS"]').check(), 'S-11 요구사항관리 겸임');
  expect(saved.status).toBe(200);
  expect(saved.adminRequest?.kind, '높은 역할의 담당 넓히기 = 확인 요청').toBe('role_widen');
  const ar = saved.adminRequest!;
  await expect(toast(a, '시험 기관 담당자2: 담당 시스템 넓히기는 기관 담당자 확인 뒤 적용됩니다')).toBeVisible();
  expect((await user(adm, 'town2')).systems, '확인 전 담당 그대로').toEqual(['ERP']);
  // 받는 사람이 확인 권한자(기관 담당자)여도 자기 요청은 확인할 수 없다 — 화면 + API 403 self_target
  const t = await as(browser, baseURL!, 'town2');
  await openConfirm(t, ar);
  await expect(det(t)).toContainText('나에게 주는 역할은 내가 확인할 수 없습니다');
  await expect(t.locator('#ar-ok')).toHaveCount(0);
  await shot(t, 's11-3-town2-self-target');
  const t2 = await api(baseURL!, 'town2');
  const x = await arOf(t2, ar.id);
  expect({ canConfirm: x.canConfirm, deny: x.deny }).toEqual({ canConfirm: false, deny: 'self_target' });
  await expectConfirmDenied(t2, x, 'self_target');
  expect((await arOf(adm, ar.id)).status).toBe('wait');
  // town이 확인 → 적용
  const o = await as(browser, baseURL!, 'town');
  const res = await confirmUi(o, ar);
  expect(res.status(), await res.text()).toBe(200);
  await expect(toast(o, `${ar.no}를 확인하고 적용했습니다 · 감사 로그에 남았습니다`)).toBeVisible();
  expect((await user(adm, 'town2')).systems.sort(), '확인 뒤 담당 넓힘 적용').toEqual(['ERP', 'RQMS']);
  expect((await arOf(adm, ar.id)).status).toBe('ok');
  expect(await auditActs(await api(baseURL!, 'town'), ar.no)).toContain('관리 변경 확인 — 적용');
});

test('[S-11] ④ 확인 직전 값이 바뀜 — tmod DA 신청 뒤 tadm이 담당을 바로 바꾸면 town의 확인은 적용 안 함(값 바뀜)', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  const a = await as(browser, baseURL!, 'tadm');
  const saved = await saveUserUi(a, 'tmod', '시험 모델러(외주)', (p) => p.locator('#pn-acct input[data-role="da"]').check(), 'S-11 외주 DA');
  expect(saved.status).toBe(200);
  expect(saved.adminRequest?.kind).toBe('role_grant');
  const ar = saved.adminRequest!;
  // 확인 화면을 먼저 연 채로 — 그 사이 신청자가 모델러 담당 시스템을 바꾼다(높은 역할이 아니라 바로 적용) → 요청의 시작 값과 달라짐
  const o = await as(browser, baseURL!, 'town');
  await openConfirm(o, ar);
  await expect(o.locator('#ar-ok')).toBeVisible();
  const ch = await saveUserUi(a, 'tmod', '시험 모델러(외주)', (p) => p.locator('#pn-acct input[data-sys="RQMS"]').check(), null);
  expect(ch.status, '모델러 담당 바꾸기 저장').toBe(200);
  expect((await user(adm, 'tmod')).systems.sort(), '담당 바로 적용').toEqual(['ERP', 'RQMS']);
  const [res] = await Promise.all([o.waitForResponse(isRes(`/api/v1/admin-requests/${ar.id}/confirm`, 'POST')), o.locator('#ar-ok').click()]);
  expect(res.status(), '값 바뀜 = 409').toBe(409);
  expect(await res.text()).toContain('stale');
  await expect(toast(o, '신청 뒤 값이 바뀌어 적용하지 않았습니다 — 신청자에게 다시 신청하도록 알렸습니다')).toBeVisible();
  await expect(row(o, ar.no).locator('.badge')).toHaveText('값이 바뀌어 적용 안 함');
  await expect(o.locator('#ar-ok')).toHaveCount(0);
  await shot(o, 's11-4-town-stale');
  expect((await user(adm, 'tmod')).roles, 'DA 적용 안 됨').not.toContain('da');
  expect((await arOf(adm, ar.id)).status).toBe('stale');
  expect(await auditActs(await api(baseURL!, 'town'), ar.no)).toContain('관리 변경 적용 안 함 — 값이 바뀜');
  expect(await notices(adm)).toContain(`${ar.no} 적용 안 함 — 값이 바뀜`);
});

test('[S-11] ⑤ 거절 — town2가 사유를 적어 거절하면 역할은 그대로 · 상태 거절 · 신청자 알림', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  const a = await as(browser, baseURL!, 'tadm');
  const saved = await saveUserUi(a, 'tbiz', '시험 업무 담당자', (p) => p.locator('#pn-acct input[data-role="da"]').check(), 'S-11 업무 담당자 DA 겸임');
  expect(saved.status).toBe(200);
  expect(saved.adminRequest?.kind).toBe('role_grant');
  const ar = saved.adminRequest!;
  const o2 = await as(browser, baseURL!, 'town2');
  await openConfirm(o2, ar);
  await o2.locator('#ar-no').click();
  const dlg = o2.getByRole('dialog', { name: `${ar.no} 거절` });
  await expect(dlg).toBeVisible();
  await dlg.getByLabel(/거절 사유/).fill('S-11 겸임 불필요');
  const [res] = await Promise.all([o2.waitForResponse(isRes(`/api/v1/admin-requests/${ar.id}/reject`, 'POST')), dlg.getByRole('button', { name: '확인' }).click()]);
  expect(res.status(), await res.text()).toBe(200);
  await expect(toast(o2, `${ar.no}를 거절했습니다`)).toBeVisible();
  await expect(row(o2, ar.no).locator('.badge')).toHaveText('거절');
  await expect(det(o2)).toContainText('S-11 겸임 불필요');
  await shot(o2, 's11-5-town2-reject');
  expect((await user(adm, 'tbiz')).roles, '역할 그대로').toEqual(['biz']);
  expect((await arOf(adm, ar.id)).status).toBe('no');
  expect(await auditActs(await api(baseURL!, 'town'), ar.no)).toContain('관리 변경 거절');
  expect(await notices(adm)).toContain(`${ar.no} 거절됨`);
  // 거절된 요청은 다시 확인할 수 없다
  const own = await api(baseURL!, 'town');
  const again = await own.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'if-match': String((await arOf(own, ar.id)).rev) } });
  expect(again.status(), await again.text()).toBe(409);
  expect((await user(adm, 'tbiz')).roles).toEqual(['biz']);
});

test('[S-11] ⑥ 취소 — tadm이 최종 승인 끄기 확인 요청을 취소하면 정책 그대로 · 상태 요청 취소 · 그 뒤 town 확인은 409', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  await ensureStrict(adm);
  const a = await as(browser, baseURL!, 'tadm');
  const ar = await loosenPolicyUi(a, 'finalOff', 'S-11 최종 승인 끄기');
  await expect(a.locator('#fin-dict')).toBeChecked();
  await openConfirm(a, ar);
  const [res] = await Promise.all([a.waitForResponse(isRes(`/api/v1/admin-requests/${ar.id}/withdraw`, 'POST')), a.locator('#ar-wd').click()]);
  expect(res.status(), await res.text()).toBe(200);
  await expect(toast(a, `${ar.no} 확인 요청을 취소했습니다`)).toBeVisible();
  await expect(row(a, ar.no).locator('.badge')).toHaveText('요청 취소');
  await shot(a, 's11-6-tadm-withdraw');
  expect((await arOf(adm, ar.id)).status).toBe('withdrawn');
  expect((await policy(adm)).finalDict, '정책 그대로').toBe(true);
  const own = await api(baseURL!, 'town');
  const late = await own.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'if-match': String((await arOf(own, ar.id)).rev) } });
  expect(late.status(), await late.text()).toBe(409);
  expect(await late.text()).toContain('already_decided');
  expect((await policy(adm)).finalDict).toBe(true);
  expect(await auditActs(own, ar.no)).toContain('관리 변경 확인 요청 취소');
});

test('[S-11] ⑦ 7일 자동 취소 — 기한이 지난 대기 요청은 ‘7일 지나 자동 취소’ · 버튼 없음 · 확인하면 409 · 적용 안 함 · 감사 · 신청자 알림', async ({ browser, baseURL }) => {
  const adm = await api(baseURL!, 'tadm');
  // 신청(화면은 ②에서 봄 — 여기서는 API로 신청을 만든다)
  const r = await adm.patch('/api/v1/users/tmodin', { headers: { 'idempotency-key': randomUUID() }, data: { roles: ['modeler', 'owner'], systems: ['ERP'] } });
  expect(r.status(), await r.text()).toBe(200);
  const ar = ((await r.json()) as { adminRequest: Pending | null }).adminRequest;
  expect(ar?.kind, '기관 담당자 부여(tmodin) = 확인 요청').toBe('role_grant');
  const fresh = await arOf(adm, ar!.id);
  expect(fresh.status).toBe('wait');
  expect(Date.parse(fresh.until) - Date.now(), '기한 약 7일').toBeGreaterThan(6.9 * 86_400_000);
  // 시각 앞당기기 — 이 요청 한 행의 신청 시각 · 기한만 8일 앞으로(UPDATE 한 줄 — 위 머리 주석)
  const c = new pg.Client({ connectionString: ownerUrl() });
  await c.connect();
  try {
    const u = await c.query(`UPDATE org.admin_requests SET created_at = created_at - interval '8 days', until = until - interval '8 days' WHERE id = $1 AND status = 'wait'`, [ar!.id]);
    expect(u.rowCount, '앞당긴 행').toBe(1);
  } finally {
    await c.end();
  }
  // worker 정기 작업이 확정 — 확인 POST 전에 worker가 남긴 처리 · 감사 · 신청자 알림을 먼저 본다(D-123 ⑥ · TP4108-01)
  expect(await runWorkerAdminExpiry(), 'worker가 자동 취소한 요청 = 이 요청 1건').toBe(1);
  const own = await api(baseURL!, 'town');
  expect((await arOf(own, ar!.id)).status, 'worker 처리 뒤 expired').toBe('expired');
  const expiredActs = async () => (await auditActs(own, ar!.no)).filter((x) => x === '관리 변경 확인 자동 취소').length;
  expect(await expiredActs(), 'worker 감사 ‘관리 변경 확인 자동 취소’ 한 행').toBe(1);
  expect(await notices(adm), 'worker 신청자 알림').toContain(`${ar!.no} 자동 취소 — 확인 기한 지남`);
  // 기관 담당자 화면 — 자동 취소 배지 · 안내 없음 · 버튼 없음
  const o = await as(browser, baseURL!, 'town');
  await openConfirm(o, ar!);
  await expect(row(o, ar!.no).locator('.badge')).toHaveText('7일 지나 자동 취소');
  await expect(det(o)).not.toContainText('자동 취소됩니다.');
  await expect(o.locator('#ar-ok')).toHaveCount(0);
  await expect(o.locator('#ar-no')).toHaveCount(0);
  await shot(o, 's11-7-town-expired');
  // 확인 시도 — 409 already_decided · 적용 안 됨
  const late = await own.post(`/api/v1/admin-requests/${ar!.id}/confirm`, { headers: { 'if-match': String(fresh.rev) } });
  expect(late.status(), await late.text()).toBe(409);
  expect(await late.text()).toContain('already_decided');
  const u = await user(adm, 'tmodin');
  expect(u.roles, '기관 담당자 적용 안 됨').not.toContain('owner');
  expect(u.pendingRoles ?? []).toEqual([]);
  expect(await expiredActs(), '늦은 확인 시도가 감사를 다시 남기지 않음').toBe(1);
});
