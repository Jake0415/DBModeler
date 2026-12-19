// ③ E2E — 사용 기한 만료 작업(worker iam.users_expire) 실행 뒤 로그인 거절 · 열린 세션(API · SSE · 공동 편집 · 화면) 끊김(T-P4-307).
// 기대 근거: behaviors/login.json BH-login-014(‘사용 기한({날짜})이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요’) · BH-login-006(계정 상태가 바뀌어 로그아웃) ·
//   목업 ops-status.html 113줄(사용 기한 만료 처리 매일 00:05) · 설계 §13.6(세션 회수 전파 — sess_rev LISTEN/NOTIFY가 api · collab · SSE에 닿는다) ·
//   p4-task-list §4-3 ‘만료 전파’ · 계약 notify eventsSubscribe(bye 뒤 닫힘 — 기한 지남은 SESSION_EXPIRED, F-1242) · model-doc protocol DenyReason.
// - 실제 브라우저 · 실제 API · worker · collab(고정 포트 — e2e/fixtures/area-admin-data.ts startFixedCollab). 자료는 API로만(DB insert 없음).
// - 시각 앞당기기: 시험 전용 계정(t307exp — 등록 API)의 사용 기한(until)을 어제(KST)로 그 행 한 줄 UPDATE(login.spec 029 · p4-304 선례).
//   작업 실행: 시험이 띄운 worker의 pg-boss 큐로 iam.users_expire 한 건(예약이 하는 일과 같다 — e2e/fixtures/p4-307-data.ts runWorkerJob).
// - 공동 편집이 닫는 이유: T-P4-305(F-1239 · F-1425)가 ‘사용 기한 지남’을 session-revoked와 나눈 account-expired(model-doc protocol DenyReason ·
//   apps/collab server goneWhy — 만료 작업이 세션 행을 지울 때 다시 읽은 사용자가 기한 지남이면 account-expired). 옛 쿠키로 다시 붙으면 세션 행이 없어
//   session-expired(apps/collab auth/session — 행 없음이 기한 검사보다 먼저).
//   화면의 기한 만료 잠금 안내(모델 편집기 lockNow('expired'))는 이 시험에서 보이지 않는다 — 화면은 SSE bye로 로그인 화면으로 가므로 편집기에 머물지 않는다.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type BrowserContext, type Page, type Route } from '@playwright/test';
import { EXPIRY_JOBS } from '../../packages/domain/src/expiry';
import { test } from '../fixtures/account-auth';
import { startFixedCollab } from '../fixtures/area-admin-data';
import { testPassword } from '../fixtures/dict-data';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { makeSystem, pageAs } from '../fixtures/p3cov-data';
import { apiLoginAs, auditItems, eventually, makeUser, runWorkerJob, shiftRow, SseProbe } from '../fixtures/p4-307-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { CollabClient, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';

test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1600, height: 1000 } });

/** 공동 편집 연결을 닫는 이유 — ‘사용 기한 지남’ 전용 값(T-P4-305 · F-1425) */
const COLLAB_EXPIRED_REASON = 'account-expired';
const USER = 't307exp';
const API = `http://localhost:${process.env.API_PORT || 4310}`;

let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
const clients: CollabClient[] = [];
const probes: SseProbe[] = [];
const ctxs: APIRequestContext[] = [];
/** 시험 안에서 연 화면 컨텍스트 — 만든 직후 등록하고 그 시험이 끝나면 닫는다(전에는 닫는 경로가 없었다 — TP6G6R4-01) */
const testCtxs: BrowserContext[] = [];
test.afterEach('시험에서 연 컨텍스트 닫기', async () => {
  for (const c of testCtxs.splice(0)) await c.close().catch(() => undefined);
});
// afterAll은 등록 순서대로 — worker · collab을 끈 뒤 DB 복원(resetScenarioBeforeAll의 afterAll)
test.afterAll('worker · collab 끄기', async () => {
  for (const c of clients.splice(0)) c.destroy();
  for (const p of probes.splice(0)) p.close();
  for (const c of ctxs.splice(0)) await c.dispose().catch(() => undefined);
  stopImportWorker(worker);
  worker = null;
  const h = collab;
  collab = null;
  await stopCollab(h);
});
resetScenarioBeforeAll();

let admin: APIRequestContext;
let AREA = '';
test.beforeAll('준비 — worker · collab · 시스템 · 영역 · 시험 전용 계정', async ({ baseURL }) => {
  test.setTimeout(240_000);
  worker = await startImportWorker();
  collab = await startFixedCollab();
  admin = await apiLoginAs(baseURL!, 'tadm');
  ctxs.push(admin);
  await makeSystem(baseURL!, 'ERP', '통합ERP');
  const a = await admin.post('/api/v1/systems/ERP/areas', { headers: { 'idempotency-key': randomUUID() }, data: { name: '만료 시험 영역' } });
  expect(a.status(), `영역 — ${await a.text()}`).toBe(201);
  AREA = ((await a.json()) as { id: string }).id;
  await makeUser(baseURL!, admin, { id: USER, name: '시험 기한 만료 예정', roles: ['modeler'], systems: ['ERP'] }, { setPassword: true });
});

/** 로그인한 API 세션 + 그 세션 쿠키 값 */
async function session(baseURL: string): Promise<{ ctx: APIRequestContext; sid: string }> {
  const ctx = await apiLoginAs(baseURL, USER);
  ctxs.push(ctx);
  const sid = (await ctx.storageState()).cookies.find((c) => c.name === 'neodb_sid')?.value;
  expect(sid, 'neodb_sid 쿠키').toBeTruthy();
  return { ctx, sid: sid! };
}
const yesterdayKst = (): string => new Date(Date.now() + 9 * 3600_000 - 86_400_000).toISOString().slice(0, 10);

test('사용 기한이 지난 뒤 만료 작업 실행 — 감사 ‘사용 기한 만료’ · 열린 API 세션 401 · SSE bye SESSION_EXPIRED 뒤 닫힘 · 공동 편집 연결 닫힘 · 화면은 로그인으로 · 새 로그인 거절(AUTH_ACCOUNT_EXPIRED · 문구)', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  // 1) 열린 세션 셋 — API(그 세션으로 SSE · 공동 편집), 화면(브라우저 — 셸이 SSE를 연다)
  const s = await session(baseURL!);
  expect((await s.ctx.get('/api/v1/auth/me')).status(), '만료 전 API 세션').toBe(200);
  const sse = await SseProbe.open(`${API}/api/v1/events`, s.sid);
  probes.push(sse);
  expect(sse.status, 'SSE 연결').toBe(200);
  await waitUntil(() => sse.of('ready').length > 0, 15_000, 'SSE ready');
  const name = `model:${AREA}:1`;
  const open = await CollabClient.tryOpen({ url: collab!.url, name, sid: s.sid });
  expect(open.denied, '만료 전 공동 편집 접속').toBeNull();
  clients.push(open.client);
  const page: Page = await pageAs(browser, baseURL!, USER, (c) => void testCtxs.push(c));
  await page.goto('/');
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.locator('#btn-user')).toHaveAttribute('aria-label', /시험 기한 만료 예정/);
  // 화면의 첫 요청이 다 끝난 뒤 기한을 바꾼다 — 기한이 지난 뒤 화면이 보낸 요청은 api의 상태 기반 회수(작업과 별개)를 일으킨다
  await page.waitForLoadState('networkidle');
  // F-1433: 기한을 바꾼 뒤 만료 작업 감사가 생길 때까지 화면이 새로 보내는 API 요청(목록 · 알림 · SSE 다시 연결 등)을 붙잡아 둔다 —
  // 그 사이 요청이 api의 상태 기반 회수를 일으키면 끊김이 작업 때문인지 가릴 수 없다. 이미 열린 SSE 연결은 그대로(붙잡지 않음).
  const held: Route[] = [];
  const hold = (r: Route) => void held.push(r);
  await page.route('**/api/v1/**', hold);

  // 2) 사용 기한을 어제(KST)로 — 그 행 한 줄. 작업 전에는 처리 표시가 없다
  expect((await auditItems(admin, USER)).filter((x) => x.act === '사용 기한 만료'), '작업 전 감사 없음').toHaveLength(0);
  const until = yesterdayKst();
  await shiftRow(`UPDATE iam.users SET until = $2::date WHERE id = $1`, [USER, until]);
  // 기한 칸만 바뀐 지금 열린 SSE · 공동 편집 연결은 그대로다. 이 사람의 세션으로 요청을 보내지 않는다 — api도 요청 때 기한 지남을 보면 그 사람의 세션을 회수한다
  // (apps/api session.service 상태 기반 회수 — 작업과 별개의 길). 그래서 끊김이 만료 작업(sess_rev 전파) 때문인지 보려고 작업 직전에 연결이 살아 있음을 확인한다.
  await new Promise((r) => setTimeout(r, 2_000)); // 기한 칸만으로는 열린 연결이 닫히지 않는다(2초 지켜봄)
  expect(sse.ended, `작업 전 SSE 그대로 — 받은 것 ${JSON.stringify(sse.events)} · 화면 ${page.url()}`).toBe(false);
  expect(open.client.closeReasons.filter((x) => x !== ''), '작업 전 공동 편집 그대로').toEqual([]);

  // 3) 만료 작업 실행(worker) → 감사 ‘사용 기한 만료’(세션 회수)
  await runExpire();
  const audit = await eventually(
    async () => (await auditItems(admin, USER)).filter((x) => x.act === '사용 기한 만료'),
    (l) => l.length === 1, '감사 ‘사용 기한 만료’가 생기지 않았다', 30_000,
  );
  expect(String(audit[0].target)).toContain(`(${USER})`);
  expect(audit[0].why).toBe(`사용 기한 ${until} 지남 — 세션 회수`);
  // 붙잡아 둔 화면 요청을 놓아 준다(작업이 이미 세션을 지웠다 — 이후 요청은 401)
  await page.unroute('**/api/v1/**', hold);
  for (const r of held.splice(0)) await r.continue().catch(() => undefined);

  // 4) 열린 세션 끊김 — API 401 · SSE bye SESSION_EXPIRED 뒤 스트림 끝 · 공동 편집 연결 닫힘(이유) · 화면은 로그인 화면으로
  //    사용 기한 지남의 회수 이유는 만료(판정 ① · T-P6-205 F-1242 — 회수 알림을 확인한 DB 읽기가 이유를 정해 SSE bye도 SESSION_EXPIRED, 다시 붙지 않음)
  await eventually(async () => (await s.ctx.get('/api/v1/auth/me')).status(), (st) => st === 401, '열린 API 세션이 끊기지 않았다', 15_000);
  await waitUntil(() => sse.ended, 15_000, 'SSE 스트림 닫힘');
  expect(sse.of('bye'), 'SSE bye').toEqual([expect.objectContaining({ code: 'SESSION_EXPIRED', reconnect: false })]);
  await waitUntil(() => open.client.closeReasons.some((x) => x !== ''), 15_000, '공동 편집 연결 닫힘');
  expect(open.client.closeReasons.find((x) => x !== ''), '공동 편집 닫는 이유(사용 기한 지남)').toBe(COLLAB_EXPIRED_REASON);
  await expect(page).toHaveURL((u) => u.pathname === '/login', { timeout: 30_000 });
  // BH-_shell-060: 사용 기한 지남 → login?expired=1(세션 만료 안내) — 회수(revoked=1 · ‘계정 상태나 비밀번호가 바뀌어’)가 아니다(F-1242)
  await expect(page).toHaveURL((u) => u.searchParams.get('expired') === '1' && !u.searchParams.has('revoked'));
  await expect(page.locator('#lg-banner')).toHaveText('세션이 만료됐습니다. 편집 중이던 내용은 이 브라우저에 보관돼 있고, 로그인하면 홈 화면으로 돌아가 이어서 작업합니다.');
  // 옛 쿠키로 다시 붙기 — 세션 행이 지워졌다(session-expired = 세션 행 없음)
  const again = await CollabClient.tryOpen({ url: collab!.url, name, sid: s.sid });
  expect(again.denied, '옛 쿠키로 공동 편집 재접속').toBe('session-expired');

  // 5) 새 로그인 거절 — API 401 AUTH_ACCOUNT_EXPIRED, 화면 문구(BH-login-014)
  const anon = await request.newContext({ baseURL });
  ctxs.push(anon);
  const l = await anon.post('/api/v1/auth/login', { data: { id: USER, password: testPassword() } });
  expect(l.status()).toBe(401);
  expect(((await l.json()) as { code: string }).code).toBe('AUTH_ACCOUNT_EXPIRED');
  await page.goto('/login');
  await page.getByLabel('ID', { exact: true }).fill(USER);
  await page.getByLabel('비밀번호', { exact: true }).evaluate((i: HTMLInputElement, v) => {
    i.value = v;
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, testPassword());
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.request().method() === 'POST'),
    page.getByRole('button', { name: '로그인', exact: true }).click(),
  ]);
  expect(res.status()).toBe(401);
  await expect(page.locator('#lg-err')).toHaveText(`사용 기한(${until})이 지난 계정입니다. 사업 담당자나 관리자에게 기한 연장을 요청하세요`);
  await expect(page).toHaveURL(/\/login/);

  // 6) 같은 날 다시 실행해도 또 처리하지 않는다(멱등 — 감사 1건 그대로)
  await runExpire();
  await new Promise((r) => setTimeout(r, 3_000));
  expect((await auditItems(admin, USER)).filter((x) => x.act === '사용 기한 만료'), '다시 실행 — 감사 1건').toHaveLength(1);
});

async function runExpire(): Promise<void> {
  await runWorkerJob(EXPIRY_JOBS.usersExpire);
}
