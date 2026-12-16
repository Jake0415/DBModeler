// P2 · P3 권한 기준표 칸 — 실제 API로(T-P3-951 · F-270 · F-1170). 기준 = perm-matrix.json(고치지 않음), 요청 = surface-map.json(surface.spec = 이 파일).
// - 허용 칸: 401 · 403이 아니고 5xx도 아니다(입력 오류 400 · 404 · 409 · 412는 ‘가드 통과’). 거부 칸: 403 + 이유 코드 · 글.
// - 중지 · 기한 지남 = 로그인 401. 임시 비밀번호(tdatmp) = 바꾸기 전에는 모든 칸 403, 바꾼 뒤에는 역할대로(pwTemp 칸은 바꾸기 전으로 판정).
// - 대상 '-'(대상 없음)은 그 계정의 첫 담당 시스템으로 보낸다. 결재 칸(appr.*)은 p3-approvals.spec.ts.
// - 화면은 권한마다 한 벌(허용 계정 하나 · 거부 계정 하나). 자료는 API로만 만든다.
import { randomBytes, randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import openapi from '../../apps/api/openapi/openapi.json';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { setActorHeaderAuto } from '../fixtures/actor-header';
import { apiLogin, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const SPEC = 'e2e/rbac/p3-matrix.spec.ts';
const UNKNOWN = '00000000-0000-4000-8000-0000000000aa';
type Call = { method: string; path: string; body?: unknown; ifMatch?: string; query?: string; xperm?: string; more?: Call[] };
type Screen = { path: string; show?: string; hide?: string; as: string; not?: string; target?: 'ERP' | 'RQMS' } | null;
type Entry = { phase: string; why?: string; surface: { spec?: string; api: Call; screen: Screen } | null };
type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };

const entries = surfaceMap.perms as unknown as Record<string, Entry>;
const mine = Object.entries(entries).filter(([, e]) => e.surface?.spec === SPEC);
const perms = new Set(mine.map(([k]) => k));
const cells = (matrix.perms as Cell[]).filter((c) => perms.has(c.perm));
const accounts = new Map(TEST_ACCOUNTS.map((a) => [a.id, a]));
const paths = openapi.paths as unknown as Record<string, Record<string, { 'x-perm'?: string | string[] }>>;

const AREA: Record<string, string> = {};
let baseURL = '';
/** 칸마다 실제 답(보고용 — NEODB_RBAC_TABLE에 파일 이름을 주면 쓴다) */
const seen: string[] = [];
const ran = { allow: 0, deny: 0, login: 0, pwTemp: 0 };

const firstSystem = (a: TestAccount) => a.systems.find((s) => s in { ERP: 1, RQMS: 1 }) ?? 'ERP';
const systemOf = (a: TestAccount, target: string) => (target === '-' ? firstSystem(a) : target.replace('sys:', ''));

function fill(text: string, sys: string): string {
  const v: Record<string, string> = { system: sys, code: sys, areaId: AREA[sys]!, ver: '1', id: UNKNOWN, kind: 'word', ab: 'N', codeId: 'NONE' };
  return text.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? `{${k}}`);
}
async function send(ctx: APIRequestContext, c: Call, sys: string): Promise<APIResponse> {
  const id = c.path.includes('type-requests/{id}') ? c.path.replace('{id}', 'TR-2026-9999') : c.path.includes('impacts/{id}') || c.path.includes('proposals/{id}') ? c.path.replace('{id}', '999999') : c.path;
  return ctx.fetch(`${fill(id, sys)}${c.query ? `?${c.query}` : ''}`, {
    method: c.method,
    headers: { ...(c.ifMatch ? { 'If-Match': c.ifMatch } : {}), ...(c.method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) },
    ...(c.body === undefined ? {} : { data: JSON.parse(fill(JSON.stringify(c.body), sys)) as Record<string, unknown> }),
    maxRedirects: 0,
  });
}
async function judge(ctx: APIRequestContext, cell: Cell, call: Call): Promise<void> {
  const a = accounts.get(cell.account)!;
  const r = await send(ctx, call, systemOf(a, cell.target));
  const body = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
  const at = `${cell.account} · ${cell.perm} · ${cell.target} · ${call.method} ${call.path} → ${r.status()} ${body?.code ?? ''}`;
  seen.push(`${cell.account}|${cell.perm}|${cell.target}|${call.path.replace('/api/v1', '')}|${cell.allow ? '허용' : `거부:${cell.reason}`}|${r.status()} ${body?.code ?? ''}`);
  if (cell.allow) {
    ran.allow++;
    expect.soft([401, 403], `허용인데 막힘: ${at}`).not.toContain(r.status());
    expect.soft(r.status(), `허용인데 서버 오류: ${at}`).toBeLessThan(500);
  } else {
    ran.deny++;
    expect.soft(r.status(), `거부인데 통과: ${at}`).toBe(403);
    expect.soft(['FORBIDDEN', 'FORBIDDEN_SCOPE'], `거부 코드: ${at}`).toContain(body?.code);
    if (cell.reason === 'scope') expect.soft(body?.code, `범위 거부 코드: ${at}`).toBe('FORBIDDEN_SCOPE');
    expect.soft(body?.message ?? '', `거부 이유 글: ${at}`).toMatch(/\S/);
  }
}

test.beforeAll(async ({}, info) => {
  test.setTimeout(240_000);
  baseURL = info.project.use.baseURL!;
  const adm = await apiLogin(baseURL, 'tadm');
  for (const [code, name] of [['ERP', '통합ERP'], ['RQMS', '요구사항관리']] as const) {
    const s = await adm.post('/api/v1/systems', { headers: { 'idempotency-key': randomUUID() }, data: { code, name, dbms: 'Oracle', dbmsVersion: '19c', schema: code } });
    expect(s.status(), await s.text()).toBe(201);
    const r = await adm.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name: `권한감사 ${code}` } });
    expect(r.status(), await r.text()).toBe(201);
    AREA[code] = ((await r.json()) as { id: string }).id;
  }
  await adm.dispose();
});

test.afterAll(() => {
  console.log(`권한 칸 요청 ${JSON.stringify(ran)}`);
  if (process.env.NEODB_RBAC_TABLE) appendFileSync(process.env.NEODB_RBAC_TABLE, seen.map((x) => `${x}\n`).join(''));
});

test('연결표 — 기준표의 권한마다 API가 있거나(계약 x-perm에 그 권한) 비운 이유가 있다', () => {
  expect(Object.keys(entries).sort()).toEqual([...new Set((matrix.perms as Cell[]).map((c) => c.perm))].sort());
  for (const [perm, e] of Object.entries(entries)) {
    if (!e.surface) {
      expect.soft(e.why, `${perm} 비운 이유`).toMatch(/\S/);
      expect.soft(['P4', 'P5'], `${perm} 단계`).toContain(e.phase);
      continue;
    }
    for (const c of [e.surface.api, ...(e.surface.api.more ?? [])]) {
      const op = paths[c.path]?.[c.method.toLowerCase()];
      expect.soft(op, `${perm} ${c.method} ${c.path}`).toBeDefined();
      expect.soft([op?.['x-perm']].flat(), `${perm} ${c.method} ${c.path} x-perm`).toContain(c.xperm ?? perm);
    }
  }
});

for (const a of TEST_ACCOUNTS) {
  const own = cells.filter((c) => c.account === a.id);
  test(`기준표 칸 — ${a.id}(${a.name}) ${own.length}칸`, async () => {
    test.setTimeout(180_000);
    const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    try {
      const lr = await ctx.post('/api/v1/auth/login', { data: { id: a.id, password: testPassword() } });
      if (a.status === 'stopped' || (a.untilDays ?? 0) < 0) {
        expect(lr.status()).toBe(401);
        expect(await lr.json()).toMatchObject({ code: a.status === 'stopped' ? 'AUTH_ACCOUNT_STOPPED' : 'AUTH_ACCOUNT_EXPIRED' });
        for (const c of own) {
          ran.login++;
          expect.soft(c.allow, `${c.perm} 기준표`).toBe(false);
          const r = await send(ctx, entries[c.perm]!.surface!.api, systemOf(a, c.target));
          expect.soft(r.status(), `${a.id} 세션 없이 ${c.perm}`).toBe(401);
        }
        return;
      }
      expect(lr.status()).toBe(200);
      if (a.pwTemp) {
        for (const c of own) {
          const r = await send(ctx, entries[c.perm]!.surface!.api, systemOf(a, c.target));
          expect.soft(r.status(), `변경 전용 세션 ${c.perm}`).toBe(403);
          expect.soft(await r.json(), `변경 전용 세션 ${c.perm}`).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
          if (c.reason === 'pwTemp') ran.pwTemp++;
        }
        const ch = await ctx.post('/api/v1/auth/password', { data: { current: testPassword(), next: `A!7#${randomBytes(8).toString('hex').replace(/(.)\1{2,}/g, '$1')}` } });
        expect(ch.status(), `임시 비밀번호 변경 — ${(await ch.json().catch(() => ({})) as { code?: string }).code ?? ''}`).toBeLessThan(300);
      }
      for (const c of own) {
        if (c.reason === 'pwTemp') continue;
        const api = entries[c.perm]!.surface!.api;
        for (const call of [api, ...(api.more ?? [])]) await judge(ctx, c, call);
      }
    } finally {
      await ctx.dispose();
      test.info().annotations.push({ type: '누적 요청', description: JSON.stringify(ran) });
    }
  });
}

for (const [perm, e] of mine) {
  const s = e.surface!.screen;
  if (!s) continue;
  test(`화면 — ${perm}: ${s.as} 보임${s.not ? ` · ${s.not} 숨김` : ''} (${s.path})`, async ({ browser }) => {
    const url = fill(s.path, s.target ?? 'ERP');
    for (const [id, allowed] of [[s.as, true], ...(s.not ? [[s.not, false]] : [])] as Array<[string, boolean]>) {
      const p = await pageAs(browser, baseURL, id);
      try {
        await p.goto(url);
        await p.waitForLoadState('networkidle');
        if (s.hide) {
          await expect.soft(p.getByRole('heading', { level: 1 }).first(), `${id} ${url} 화면`).toBeVisible();
          await expect.soft(p.locator(s.hide), `${id} ${url} ${s.hide}`).toHaveCount(allowed ? 0 : 1);
        } else if (allowed) {
          await expect.soft(p.locator(s.show!).first(), `${id} ${url} ${s.show}`).toBeVisible();
        } else if (s.target) {
          await expect.soft(p.getByText('요구사항관리'), `${id} 범위 밖 시스템 이름`).toHaveCount(0);
        } else {
          await expect.soft(p.locator(s.show!), `${id} ${url} ${s.show}`).toHaveCount(0);
        }
      } finally {
        await p.context().close();
      }
    }
  });
}

// ── 계약의 모든 operation 훑기 — 권한표에 없는 새 경로(F-1170 — 도메인 그룹 · 검수 기준 · 일괄 · 공통표준 …)도 빠지지 않게 ──
type Op = { method: string; path: string; perms: string[] };
const OPS: Op[] = Object.entries(paths).flatMap(([path, ms]) =>
  Object.entries(ms).map(([m, op]) => ({ method: m.toUpperCase(), path, perms: [op['x-perm']].flat().filter((x): x is string => !!x) })),
);
const urlOf = (o: Op) => o.path.replace(/\{(\w+)\}/g, (_, k: string) => ({ areaId: AREA.ERP!, code: 'ERP', ver: '1', kind: 'word' })[k] ?? UNKNOWN);
const callOp = (ctx: APIRequestContext, o: Op, headers: Record<string, string> = {}) =>
  ctx.fetch(urlOf(o), { method: o.method, headers: { ...(o.method === 'GET' ? {} : { 'If-Match': '1', 'Idempotency-Key': randomUUID() }), ...headers }, ...(o.method === 'GET' ? {} : { data: {} }), maxRedirects: 0 });
const fresh = () => request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });

test('모든 API — 로그인하지 않으면 401(공개 표시한 것만 빼고)', async () => {
  const c = await fresh();
  let n = 0;
  for (const o of OPS.filter((x) => !x.perms.includes('@public'))) {
    n++;
    expect.soft((await callOp(c, o)).status(), `${o.method} ${o.path}`).toBe(401);
  }
  await c.dispose();
  expect(n).toBeGreaterThan(130);
  expect(OPS.filter((x) => x.perms.includes('@public')).map((o) => `${o.method} ${o.path}`).sort()).toEqual([
    // P4(T-P4-302 · 304) — 로그인 전 인증 방식 · SSO 시작 · 돌아오기 · 비상 로그인(계약 auth-sso @public)
    'GET /api/v1/auth/options',
    'GET /api/v1/auth/sso/oidc/callback',
    'GET /api/v1/auth/sso/start',
    'GET /api/v1/exports/{id}/render-input',
    'POST /api/v1/auth/break-glass',
    'POST /api/v1/auth/login',
    'POST /api/v1/auth/sso/saml/acs',
  ]);
  expect(OPS.filter((x) => !x.perms.length).map((o) => o.path), '권한 표시가 없는 operation').toEqual([]);
});

test('모든 쓰기 API — 행위자 헤더가 다르거나(다른 탭에서 계정이 바뀜) 없으면 권한보다 먼저 409', async () => {
  test.setTimeout(120_000);
  const writes = OPS.filter((o) => o.method !== 'GET' && !o.perms.includes('@public') && o.path !== '/api/v1/auth/logout');
  for (const id of ['tda', 'tview']) {
    const c = await apiLogin(baseURL, id);
    for (const o of writes) {
      const r = await callOp(c, o, { 'X-NeoDB-Actor': 'tmod' });
      expect.soft(r.status(), `${id} ${o.method} ${o.path}`).toBe(409);
      expect.soft(await r.json(), `${id} ${o.method} ${o.path}`).toMatchObject({ code: 'SESSION_ACTOR_MISMATCH' });
    }
    setActorHeaderAuto(c, false);
    for (const o of writes) expect.soft((await callOp(c, o)).status(), `헤더 없음 ${id} ${o.method} ${o.path}`).toBe(409);
    await c.dispose();
  }
  console.log(`행위자 불일치 ${writes.length}개 쓰기 × 2계정 × 2가지`);
});

test('모든 API — 그 권한이 하나도 없는 계정은 403(계약 x-perm × 로그인 세션의 can)', async () => {
  test.setTimeout(300_000);
  let n = 0;
  for (const a of TEST_ACCOUNTS.filter((x) => x.status !== 'stopped' && (x.untilDays ?? 0) >= 0 && !x.pwTemp)) {
    const c = await apiLogin(baseURL, a.id);
    const can = new Set(((await (await c.get('/api/v1/auth/me')).json()) as { can: string[] }).can);
    // 세션의 can이 기준표와 같다(대상 없음 칸)
    for (const x of (matrix.perms as Cell[]).filter((y) => y.account === a.id && y.target === '-')) expect.soft(can.has(x.perm), `${a.id} can ${x.perm}`).toBe(x.allow);
    for (const o of OPS.filter((x) => x.perms.length && !x.perms.some((p) => p.startsWith('@') || can.has(p)))) {
      n++;
      const r = await callOp(c, o);
      expect.soft(r.status(), `${a.id} ${o.method} ${o.path} (${o.perms.join(' · ')})`).toBe(403);
      // P5 계약이 따로 정한 역할 거부 코드(T-P5-951): DB 카탈로그 가져오기 = DBCAT_IMPORT_FORBIDDEN(detail.why), 보관 카탈로그 = DBCAT_ARCHIVE_FORBIDDEN(ArchiveDenyFilter)
      const want = o.perms.includes('dbcat.import') ? 'DBCAT_IMPORT_FORBIDDEN' : o.perms.includes('dbcat.archive') ? 'DBCAT_ARCHIVE_FORBIDDEN' : 'FORBIDDEN';
      expect.soft(((await r.json().catch(() => null)) as { code?: string } | null)?.code, `${a.id} ${o.method} ${o.path}`).toBe(want);
    }
    await c.dispose();
  }
  console.log(`역할 거부 훑기 ${n}건`);
  expect(n).toBeGreaterThan(300);
});
