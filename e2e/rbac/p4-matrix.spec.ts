// P4 권한 기준표 칸 — 실제 API로(T-P4-951). 기준 = perm-matrix.json(고치지 않음), 요청 = surface-map.json(admin.confirm) + P4에 생긴 API(아래 P4_MORE).
// - admin.confirm: tadm이 낸 결재 정책 느슨하게(policy_loosen) 요청 하나로 판정한다. 허용 = 상세 canConfirm true · deny null(서버가 확인과 같은 함수로 판정),
//   마지막에 허용 계정 둘(town · town2)이 각각 대기 중인 요청을 실제로 확인(200) → 정책 반영. 거부 = 실제 확인 요청 → 403 + 이유 글(요청 · 정책 그대로).
//   tadm은 확인 경로 가드(admin.confirm · users 중 하나)를 users로 통과하지만, 정책 · 역할 요청의 확인 권한은 admin.confirm이라 막힌다 — 판정 이유는 self_request.
// - P4_MORE(settings · users · audit.view): P4에 생긴 API도 기준표 칸대로 막히는지. 허용 칸 = 있는 대상(PJ-01 · tview)으로 보내 읽기는 200 + 본문 모양,
//   쓰기는 계약에 적힌 입력 오류(400 코드 · 필드 — 가드 뒤 입력 검사에서만 나온다)를 그대로 단언한다(경로 없음 404 · 가드 막힘과 구별 — TP4951-01).
//   쓰기를 빈 본문으로 보내 값이 바뀌지 않는다(정지 · 종료 · 정책 저장이 실제로 일어나지 않음).
// - 중지 · 기한 지남 = 로그인 401 · 세션 없이 401. 임시 비밀번호(tdatmp) = 바꾸기 전 403, 바꾼 뒤 역할대로.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import openapi from '../../apps/api/openapi/openapi.json';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { apiLogin, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { makeUser } from '../fixtures/p4-307-data';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
/** ok = 허용 계정이 받는 계약 응답 — 상태 · (오류면) 코드 · 필드, (200이면) 본문에 있어야 할 키 · 내려받기면 파일 종류 */
type Ok = { status: number; code?: string; field?: string; has?: string; file?: string };
type Call = { method: string; path: string; body?: unknown; ifMatch?: string; ok?: Ok };
const UNKNOWN = '00000000-0000-4000-8000-0000000000aa';
/** P4에 생긴 API — 권한마다(계약 x-perm에 그 권한 하나만 있는 operation만) */
const P4_MORE: Record<string, Call[]> = {
  settings: [
    { method: 'PUT', path: '/api/v1/org/info', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'name' } },
    { method: 'POST', path: '/api/v1/projects', body: {}, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'name' } },
    { method: 'PATCH', path: '/api/v1/projects/PJ-01', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'to' } },
    { method: 'GET', path: '/api/v1/projects/PJ-01/period-plan', ok: { status: 200, has: 'usersFollow' } },
    { method: 'GET', path: '/api/v1/org/mail', ok: { status: 200, has: 'passwordRef' } },
    { method: 'PUT', path: '/api/v1/org/mail', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_MALFORMED' } },
    // 계약(orgUpdateMail 설명 — 비밀번호 참조가 값이면 400 VALIDATION_FORMAT field passwordRef): 나머지 칸은 맞고 비밀번호만 값으로.
    // 입력 검사가 rev 비교보다 먼저라 저장되지 않는다(If-Match 999999 — 통과했다면 409).
    { method: 'PUT', path: '/api/v1/org/mail', ifMatch: '999999', body: { host: 'smtp.example.test', port: 587, security: 'starttls', from: 'noreply@example.test', user: null, passwordRef: 'plain-secret-value' }, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'passwordRef' } },
  ],
  users: [
    { method: 'GET', path: '/api/v1/projects/PJ-01/close-plan', ok: { status: 200, has: 'stop' } },
    { method: 'POST', path: '/api/v1/projects/PJ-01/close', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'pick' } },
    { method: 'POST', path: '/api/v1/role-impact', body: {}, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'userId' } },
    { method: 'GET', path: '/api/v1/auth/policy', ok: { status: 200, has: 'breakGlassNets' } },
    { method: 'PUT', path: '/api/v1/auth/policy', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_FORMAT', field: 'mode' } },
    { method: 'POST', path: `/api/v1/users/${'tview'}/stop`, body: {}, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'why' } },
  ],
  'audit.view': [{ method: 'GET', path: '/api/v1/audit/events/export?period=all', ok: { status: 200, file: 'text/csv' } }],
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
      const tpl = c.path.split('?')[0]!.replace(/PJ-01/, '{id}').replace('/users/tview/', '/users/{id}/');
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
          const raw = await r.text();
          type Body = { code?: string; message?: string; field?: string } & Record<string, unknown>;
          const body = ((): Body | null => {
            try {
              return JSON.parse(raw) as Body;
            } catch {
              return null; // 파일 응답
            }
          })();
          const at = `${a.id} · ${c.perm} · ${call.method} ${call.path} → ${r.status()} ${body?.code ?? ''} ${raw.slice(0, 160)}`;
          if (c.allow) {
            ran.allow++;
            const ok = call.ok!;
            expect.soft(r.status(), `허용 — 계약 응답 상태: ${at}`).toBe(ok.status);
            if (ok.code) expect.soft({ code: body?.code, field: body?.field }, `허용 — 가드 뒤 입력 검사 코드 · 필드: ${at}`).toEqual({ code: ok.code, field: ok.field });
            if (ok.has) expect.soft(Object.keys(body ?? {}), `허용 — 200 본문 모양: ${at}`).toContain(ok.has);
            if (ok.file) {
              expect.soft(r.headers()['content-type'] ?? '', `허용 — 파일 종류: ${at}`).toContain(ok.file);
              expect.soft(r.headers()['content-disposition'] ?? '', `허용 — 내려받기 머리: ${at}`).toMatch(/^attachment; filename=/);
              expect.soft(raw, `허용 — 감사 CSV 머리줄: ${at}`).toContain('시각(UTC),사용자,아이디,종류,내용');
            }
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

/** tadm이 최종 승인 끄기 요청을 새로 낸다(정책이 켜져 있어야 요청이 된다) */
async function loosen(why: string): Promise<{ id: string; no: string; rev: number }> {
  const p = (await (await adm.get('/api/v1/approval-policy')).json()) as { ver: number; selfAppr: boolean; finalDict: boolean };
  expect(p.finalDict, '요청 전 정책 켜짐').toBe(true);
  const r = await adm.put('/api/v1/approval-policy', { headers: { 'If-Match': String(p.ver), 'Idempotency-Key': randomUUID() }, data: { finalDict: false, selfAppr: p.selfAppr, why } });
  expect(r.status(), await r.text()).toBe(200);
  const id = ((await r.json()) as { adminRequest: { id: string } }).adminRequest.id;
  return (await (await adm.get(`/api/v1/admin-requests/${id}`)).json()) as { id: string; no: string; rev: number };
}
/** 확인으로 꺼진 정책을 tadm이 다시 켠다(조이기는 바로 — 확인 요청 없음) */
async function restrict(): Promise<void> {
  const p = (await (await adm.get('/api/v1/approval-policy')).json()) as { ver: number; selfAppr: boolean };
  const r = await adm.put('/api/v1/approval-policy', { headers: { 'If-Match': String(p.ver), 'Idempotency-Key': randomUUID() }, data: { finalDict: true, selfAppr: p.selfAppr, why: '권한 감사 되돌림' } });
  expect(r.status(), await r.text()).toBe(200);
  expect(((await r.json()) as { adminRequest?: unknown }).adminRequest ?? null, '켜기는 바로 적용').toBeNull();
}
const finalDict = async () => ((await (await adm.get('/api/v1/approval-policy')).json()) as { finalDict: boolean }).finalDict;

test('허용 계정의 실제 동작 — town · town2가 각각 대기 중인 요청을 확인해 정책에 반영 · 끝난 요청 다시 확인 409 already_decided', async () => {
  const own = await apiLogin(baseURL, 'town');
  const t2 = await apiLogin(baseURL, 'town2');
  try {
    // town — 기준표 요청(대기 중) 확인 → 정책이 그때 꺼진다
    expect(await finalDict(), '확인 전 정책 켜짐').toBe(true);
    const r = await own.post(`/api/v1/admin-requests/${ar.id}/confirm`, { headers: { 'If-Match': String(ar.rev), 'Idempotency-Key': randomUUID() }, data: {} });
    expect(r.status(), await r.text()).toBe(200);
    expect(((await (await adm.get(`/api/v1/admin-requests/${ar.id}`)).json()) as { status: string }).status, 'town 확인 뒤 요청 상태').toBe('ok');
    expect(await finalDict(), 'town 확인 → 정책 반영').toBe(false);
    await restrict();
    // town2 — 새 대기 요청 확인 → 정책 반영
    const b = await loosen('권한 감사 기준표 town2');
    expect(await finalDict(), '대기 중 정책 그대로').toBe(true);
    const r2 = await t2.post(`/api/v1/admin-requests/${b.id}/confirm`, { headers: { 'If-Match': String(b.rev), 'Idempotency-Key': randomUUID() }, data: {} });
    expect(r2.status(), await r2.text()).toBe(200);
    expect(((await (await adm.get(`/api/v1/admin-requests/${b.id}`)).json()) as { status: string }).status, 'town2 확인 뒤 요청 상태').toBe('ok');
    expect(await finalDict(), 'town2 확인 → 정책 반영').toBe(false);
    await restrict();
    // 끝난 요청을 다른 허용 계정이 다시 확인 → 409 already_decided · 정책 그대로(켜짐)
    const cur = (await (await adm.get(`/api/v1/admin-requests/${b.id}`)).json()) as { rev: number };
    const late = await own.post(`/api/v1/admin-requests/${b.id}/confirm`, { headers: { 'If-Match': String(cur.rev), 'Idempotency-Key': randomUUID() }, data: {} });
    const lb = (await late.json()) as { code: string; detail?: { reason?: string } };
    expect([late.status(), lb.code, lb.detail?.reason], JSON.stringify(lb)).toEqual([409, 'CONFLICT_STATE', 'already_decided']);
    expect(await finalDict(), '끝난 요청 다시 확인 뒤 정책 그대로').toBe(true);
  } finally {
    await own.dispose();
    await t2.dispose();
  }
});

/*
 * F-1499(G6S6) — tadm의 admin.confirm 칸(기준표: 거부 · 이유 role). 위 기준표 칸 시험은 tadm 자신이 낸 요청으로 판정해 서버 이유가 self_request다.
 * 두 번째 관리자를 시드 없이 API로 만든다: tadm이 Admin 계정 등록 → 높은 역할 확인 요청 → 기관 담당자(town)가 확인 → 임시 비밀번호를 바꾼다(p4-307-data makeUser).
 * 그 관리자가 낸 높은 역할 부여 요청(신청자 ≠ tadm · 받는 사람 ≠ tadm)에서 tadm은 역할 때문에 확인 · 거절할 수 없어야 한다.
 * 서버는 admin.confirm이 없고 신청자 · 받는 사람도 아닌 계정에게 요청을 숨긴다(계약 orgGetAdminRequest — 볼 수 없는 요청은 404 · canReachAdminRequest).
 * 그래서 상세 · 목록 · 확인 · 거절 모두 404 NOT_FOUND이고, 요청은 대기 그대로다(F-1537: 두 번째 관리자 등록에 담당 시스템 필수).
 */
test('[F-1499] admin.confirm — tadm은 다른 관리자가 낸 요청도 역할 때문에(no_perm) 확인할 수 없다: 상세 · 목록에 없음 · 확인 · 거절 404(숨김) · 요청 그대로', async () => {
  test.setTimeout(120_000);
  const cell = (matrix.perms as Cell[]).find((c) => c.account === 'tadm' && c.perm === 'admin.confirm')!;
  expect(cell, '기준표 tadm admin.confirm 칸').toMatchObject({ allow: false, reason: 'role' });
  const S = Date.now().toString(36).slice(-5);
  // 사용자 등록은 담당 시스템 하나 이상이 필수(VALIDATION_REQUIRED_SELECT systems — F-1537). 시드 계정 tmod의 담당 시스템을 쓴다
  const SYS2 = [...(TEST_ACCOUNTS.find((t) => t.id === 'tmod')?.systems ?? [])];
  expect(SYS2.length, '시드 tmod 담당 시스템').toBeGreaterThan(0);
  const adm2 = `tadm2${S}`;
  const made = await makeUser(baseURL, adm, { id: adm2, name: `시험 Admin 둘 ${S}`, roles: ['admin'], systems: SYS2 }, { confirmBy: 'town', setPassword: true });
  expect(made.adminRequest, '관리자 역할 부여는 확인 요청을 거친다').toBeTruthy();
  const second = await apiLogin(baseURL, adm2);
  const me2 = (await (await second.get('/api/v1/auth/me')).json()) as { roles?: string[] };
  expect(me2.roles, '확인 뒤 두 번째 관리자').toContain('admin');
  try {
    // 두 번째 관리자가 높은 역할 부여 요청을 낸다(받는 사람 = 새 계정 — tadm 아님)
    const r = await second.post('/api/v1/users', {
      headers: { 'idempotency-key': randomUUID() },
      data: { id: `tgr${S}`, name: `역할 부여 대상 ${S}`, company: '시험 기관', org: '정보화팀', phone: '02-555-1499', mail: `tgr${S}@example.com`, kind: 'in', roles: ['admin'], systems: SYS2 },
    });
    expect([200, 201], `두 번째 관리자의 사용자 등록 — ${await r.text()}`).toContain(r.status());
    const req = ((await r.json()) as { adminRequest: { id: string } | null }).adminRequest;
    expect(req, '높은 역할 부여 확인 요청').toBeTruthy();
    // 기준 상태 — 신청자(두 번째 관리자)가 보는 요청
    const before = (await (await second.get(`/api/v1/admin-requests/${req!.id}`)).json()) as { status: string; rev: number; canConfirm: boolean; deny: string | null };
    expect(before.status, '신청자가 보는 요청 상태').toBe('wait');
    expect({ canConfirm: before.canConfirm, deny: before.deny }, '신청자 자신 — self_request').toEqual({ canConfirm: false, deny: 'self_request' });
    // tadm — 신청자도 받는 사람도 아니고 admin.confirm(기준표 칸 거부 · 이유 role)이 없다.
    // 계약(orgGetAdminRequest): 볼 수 없는 요청은 404(있는지 알리지 않는다) — 상세 · 목록 · 확인 · 거절 모두 막힌다(F-1537)
    const br = await adm.get(`/api/v1/admin-requests/${req!.id}`);
    const bb = (await br.json()) as { code?: string };
    expect([br.status(), bb.code], `tadm 요청 상세 — ${JSON.stringify(bb)}`).toEqual([404, 'NOT_FOUND']);
    const lr = await adm.get('/api/v1/admin-requests');
    expect(lr.status(), 'tadm 요청 목록').toBe(200);
    const ids = ((await lr.json()) as { items: { id: string }[] }).items.map((i) => i.id);
    expect(ids, 'tadm 목록에 다른 관리자의 역할 요청 없음').not.toContain(req!.id);
    for (const act of ['confirm', 'reject'] as const) {
      const x = await adm.post(`/api/v1/admin-requests/${req!.id}/${act}`, { headers: { 'If-Match': String(before.rev), 'Idempotency-Key': randomUUID() }, data: act === 'reject' ? { why: 'F-1499 거절 시도' } : {} });
      const b = (await x.json()) as { code?: string; message?: string };
      expect([x.status(), b.code], `tadm ${act} — ${JSON.stringify(b)}`).toEqual([404, 'NOT_FOUND']);
      expect(b.message ?? '', `${act} 거부 글`).toMatch(/\S/);
    }
    const after = (await (await second.get(`/api/v1/admin-requests/${req!.id}`)).json()) as { status: string; rev: number };
    expect(after, '거부 뒤 요청 그대로').toMatchObject({ status: 'wait', rev: before.rev });
    // 대조 — 기관 담당자(town)는 같은 요청을 확인할 수 있다(막힌 이유가 요청 쪽이 아님)
    const own = await apiLogin(baseURL, 'town');
    try {
      const d = (await (await own.get(`/api/v1/admin-requests/${req!.id}`)).json()) as { canConfirm: boolean; deny: string | null };
      expect(d, 'town 판정').toMatchObject({ canConfirm: true, deny: null });
    } finally {
      await own.dispose();
    }
    // 정리 — 신청자가 거둬들인다(뒤 시험 · 관문이 대기 요청에 기대지 않게)
    const w = await second.post(`/api/v1/admin-requests/${req!.id}/withdraw`, { headers: { 'If-Match': String(after.rev), 'Idempotency-Key': randomUUID() }, data: {} });
    expect(w.status(), `요청 회수 — ${await w.text()}`).toBe(200);
  } finally {
    await second.dispose();
  }
});
