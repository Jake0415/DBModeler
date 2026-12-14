// P4 권한 기준표 칸 — 실제 API로(T-P4-951). 기준 = perm-matrix.json(고치지 않음), 요청 = surface-map.json(admin.confirm) + P4에 생긴 API(아래 P4_MORE).
// - admin.confirm: tadm이 낸 결재 정책 느슨하게(policy_loosen) 요청 하나로 판정한다. 허용 = 상세 canConfirm true · deny null(서버가 확인과 같은 함수로 판정),
//   마지막에 허용 계정 하나가 실제로 거절(200). 거부 = 실제 확인 요청 → 403 + 이유 글(요청 · 정책 그대로).
//   tadm은 확인 경로 가드(admin.confirm · users 중 하나)를 users로 통과하지만, 정책 · 역할 요청의 확인 권한은 admin.confirm이라 막힌다 — 판정 이유는 self_request.
// - P4_MORE(settings · users · audit.view): P4에 생긴 API도 기준표 칸대로 막히는지. 허용 칸 = 401 · 403 · 5xx 아님(입력 오류 400 · 404 · 409 = 가드 통과).
// - 중지 · 기한 지남 = 로그인 401 · 세션 없이 401. 임시 비밀번호(tdatmp) = 바꾸기 전 403, 바꾼 뒤 역할대로.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import openapi from '../../apps/api/openapi/openapi.json';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { apiLogin, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
type Call = { method: string; path: string; body?: unknown; ifMatch?: string };
const UNKNOWN = '00000000-0000-4000-8000-0000000000aa';
/** P4에 생긴 API — 권한마다(계약 x-perm에 그 권한 하나만 있는 operation만) */
const P4_MORE: Record<string, Call[]> = {
  settings: [
    { method: 'PUT', path: '/api/v1/org/info', ifMatch: '999999', body: {} },
    { method: 'POST', path: '/api/v1/projects', body: {} },
    { method: 'PATCH', path: '/api/v1/projects/PJ-99', ifMatch: '999999', body: {} },
    { method: 'GET', path: '/api/v1/projects/PJ-99/period-plan' },
    { method: 'GET', path: '/api/v1/org/mail' },
    { method: 'PUT', path: '/api/v1/org/mail', ifMatch: '999999', body: {} },
  ],
  users: [
    { method: 'GET', path: '/api/v1/projects/PJ-99/close-plan' },
    { method: 'POST', path: '/api/v1/projects/PJ-99/close', ifMatch: '999999', body: {} },
    { method: 'POST', path: '/api/v1/role-impact', body: {} },
    { method: 'GET', path: '/api/v1/auth/policy' },
    { method: 'PUT', path: '/api/v1/auth/policy', ifMatch: '999999', body: {} },
    { method: 'POST', path: `/api/v1/users/${'tview'}/stop`, body: {} },
  ],
  'audit.view': [{ method: 'GET', path: '/api/v1/audit/events/export?period=all' }],
};
const paths = openapi.paths as unknown as Record<string, Record<string, { 'x-perm'?: string | string[] }>>;
const cells = (matrix.perms as Cell[]).filter((c) => c.perm === 'admin.confirm' || c.perm in P4_MORE);
const ran = { allow: 0, deny: 0, login: 0, pwTemp: 0, cells: 0 };
let baseURL = '';
let adm: APIRequestContext;
let ar: { id: string; no: string; rev: number };

async function send(ctx: APIRequestContext, c: Call): Promise<APIResponse> {
  return ctx.fetch(c.path, {
    method: c.method,
    headers: { ...(c.ifMatch ? { 'If-Match': c.ifMatch } : {}), ...(c.method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) },
    ...(c.body === undefined ? {} : { data: c.body as Record<string, unknown> }),
    maxRedirects: 0,
  });
}
const confirmCall = (): Call => ({ method: 'POST', path: `/api/v1/admin-requests/${ar.id}/confirm`, ifMatch: String(ar.rev), body: {} });

test.beforeAll(async ({}, info) => {
  baseURL = info.project.use.baseURL!;
  adm = await apiLogin(baseURL, 'tadm');
  const p = (await (await adm.get('/api/v1/approval-policy')).json()) as { ver: number; selfAppr: boolean };
  const r = await adm.put('/api/v1/approval-policy', { headers: { 'If-Match': String(p.ver), 'Idempotency-Key': randomUUID() }, data: { finalDict: false, selfAppr: p.selfAppr, why: '권한 감사 기준표' } });
  expect(r.status(), await r.text()).toBe(200);
  const id = ((await r.json()) as { adminRequest: { id: string } }).adminRequest.id;
  ar = (await (await adm.get(`/api/v1/admin-requests/${id}`)).json()) as typeof ar;
});
test.afterAll(async () => {
  console.log(`P4 권한 칸 ${JSON.stringify(ran)}`);
  await adm?.dispose();
});

test('연결표 — P4_MORE의 API는 계약에 있고 x-perm이 그 권한 하나 · admin.confirm 확인 경로 x-perm에 admin.confirm', () => {
  for (const [perm, calls] of Object.entries(P4_MORE)) {
    for (const c of calls) {
      const tpl = c.path.split('?')[0]!.replace(/PJ-99/, '{id}').replace('/users/tview/', '/users/{id}/');
      const op = paths[tpl]?.[c.method.toLowerCase()];
      expect.soft(op, `${perm} ${c.method} ${tpl}`).toBeDefined();
      expect.soft([op?.['x-perm']].flat(), `${perm} ${c.method} ${tpl} x-perm`).toEqual([perm]);
    }
  }
  const e = (surfaceMap.perms as unknown as Record<string, { surface: { spec: string; api: Call } | null }>)['admin.confirm']!;
  expect(e.surface?.spec).toBe('e2e/rbac/p4-matrix.spec.ts');
  expect([paths[e.surface!.api.path]?.post?.['x-perm']].flat()).toContain('admin.confirm');
});

for (const a of TEST_ACCOUNTS) {
  const own = cells.filter((c) => c.account === a.id);
  test(`P4 기준표 칸 — ${a.id}(${a.name}) ${own.length}칸`, async () => {
    test.setTimeout(120_000);
    const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    try {
      const calls = (c: Cell): Call[] => (c.perm === 'admin.confirm' ? [confirmCall()] : P4_MORE[c.perm]!);
      const lr = await ctx.post('/api/v1/auth/login', { data: { id: a.id, password: testPassword() } });
      if (a.status === 'stopped' || (a.untilDays ?? 0) < 0) {
        expect(lr.status()).toBe(401);
        for (const c of own) {
          ran.cells++;
          expect.soft(c.allow, `${c.perm} 기준표`).toBe(false);
          for (const call of calls(c)) {
            ran.login++;
            expect.soft((await send(ctx, call)).status(), `${a.id} 세션 없이 ${c.perm} ${call.path}`).toBe(401);
          }
        }
        return;
      }
      expect(lr.status()).toBe(200);
      if (a.pwTemp) {
        for (const c of own) for (const call of calls(c)) {
          const r = await send(ctx, call);
          expect.soft(r.status(), `변경 전용 세션 ${c.perm} ${call.path}`).toBe(403);
          ran.pwTemp++;
        }
        const ch = await ctx.post('/api/v1/auth/password', { data: { current: testPassword(), next: `A!7#${randomBytes(8).toString('hex').replace(/(.)\1{2,}/g, '$1')}` } });
        expect(ch.status()).toBeLessThan(300);
      }
      for (const c of own) {
        ran.cells++;
        if (c.perm === 'admin.confirm' && c.allow) {
          // 허용 — 서버 판정(canConfirm · deny)만 본다. 실제 확인은 정책을 바꾸므로 마지막 시험에서 거절로
          const d = (await (await ctx.get(`/api/v1/admin-requests/${ar.id}`)).json()) as { canConfirm: boolean; deny: string | null };
          ran.allow++;
          expect.soft(d, `${a.id} admin.confirm 허용`).toMatchObject({ canConfirm: true, deny: null });
          continue;
        }
        for (const call of calls(c)) {
          const r = await send(ctx, call);
          const body = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
          const at = `${a.id} · ${c.perm} · ${call.method} ${call.path} → ${r.status()} ${body?.code ?? ''}`;
          if (c.allow) {
            ran.allow++;
            expect.soft([401, 403], `허용인데 막힘: ${at}`).not.toContain(r.status());
            expect.soft(r.status(), `허용인데 서버 오류: ${at}`).toBeLessThan(500);
          } else {
            ran.deny++;
            expect.soft(r.status(), `거부인데 통과: ${at}`).toBe(403);
            expect.soft(body?.code, `거부 코드: ${at}`).toBe('FORBIDDEN');
            expect.soft(body?.message ?? '', `거부 이유 글: ${at}`).toMatch(/\S/);
          }
        }
      }
      // 거부 뒤 요청 · 정책 그대로
      const now = (await (await adm.get(`/api/v1/admin-requests/${ar.id}`)).json()) as { status: string; rev: number };
      expect(now).toMatchObject({ status: 'wait', rev: ar.rev });
      expect(((await (await adm.get('/api/v1/approval-policy')).json()) as { finalDict: boolean }).finalDict).toBe(true);
    } finally {
      await ctx.dispose();
    }
  });
}

test('화면 — admin.confirm: 기관 담당자 결재함 › 확인 요청에 요청 행 · 모델러는 확인 요청 칸 없음 · 주소 직접 열어도 행 없음', async ({ browser }) => {
  const own = await pageAs(browser, baseURL, 'town');
  try {
    await own.goto('/approvals?box=confirm');
    await expect(own.locator(`#ar-rows tr[data-ar="${ar.no}"]`)).toBeVisible();
  } finally {
    await own.context().close();
  }
  const m = await pageAs(browser, baseURL, 'tmod');
  try {
    await m.goto('/approvals?box=confirm');
    await m.waitForLoadState('networkidle');
    await expect(m.locator('#boxes button[data-box="confirm"]')).toHaveCount(0);
    await expect(m.locator(`#ar-rows tr[data-ar="${ar.no}"]`)).toHaveCount(0);
  } finally {
    await m.context().close();
  }
});

test('허용 계정의 실제 동작 — town 거절 200 · 그 뒤 town2 확인 409 · 정책 그대로', async () => {
  const own = await apiLogin(baseURL, 'town');
  const t2 = await apiLogin(baseURL, 'town2');
  try {
    const r = await own.post(`/api/v1/admin-requests/${ar.id}/reject`, { headers: { 'If-Match': String(ar.rev) }, data: { why: '권한 감사 기준표 끝' } });
    expect(r.status(), await r.text()).toBe(200);
    const late = await t2.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'If-Match': String(ar.rev + 1) }, data: {} });
    expect(late.status()).toBe(409);
    expect(((await (await adm.get('/api/v1/approval-policy')).json()) as { finalDict: boolean }).finalDict).toBe(true);
  } finally {
    await own.dispose();
    await t2.dispose();
  }
});
