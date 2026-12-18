// P6 권한 기준표 칸 — 실제 API로(T-P6-951). 기준 = perm-matrix.json(고치지 않음), 요청 = 아래 P6 표(계약 x-perm이 그 권한 하나인 operation만).
// - area.manage(업무 영역 정리 — 사용 중지 · 삭제 · 다시 사용 · 되살리기 · 영구 삭제 · 옮기기 미리보기)는 기관 단위(대상 ‘-’).
// - settings(P6 API — 시스템 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제, 운영 상태 SC-OPS 조회 · 알림 · 확인)는 기관 단위.
// - model.view(P6 — 보관 중 영역 GET /areas/{id}(D-190) · 그 영역의 모델 버전 목록 · 시스템 보관함)는 대상 시스템(sys:ERP · sys:RQMS)마다 그 시스템의 삭제(30일 보관) 영역으로.
//   대상 ‘-’ = 그 계정의 담당 시스템(없거나 ‘전체’면 ERP).
// - 허용 칸 = 읽기는 200 + 본문 키(보관 중 영역은 lifeState deleted까지), 쓰기는 낡은 If-Match로 보내 409 CONFLICT_STALE_REVISION(가드 · 실행자 재검사 뒤 rev 판정에서만 나옴)
//   또는 없는 알림 404 — 값은 바뀌지 않는다(끝에 영역 · 시스템 rev · 상태 그대로).
// - 거부 칸 = 403. 이유 role = FORBIDDEN, scope = FORBIDDEN_SCOPE. 중지 · 기한 지남 = 로그인 401 · 세션 없이 401. 임시 비밀번호 = 바꾸기 전 403.
// 자료: 시스템 · 업무 영역은 Admin API(DB 직접 insert 없음). DB는 시나리오 훅이 시드 TEMPLATE에서 되돌린다.
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import openapi from '../../apps/api/openapi/openapi.json';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { apiLogin, ok as okJson, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { ensureSystem } from '../scenarios/dbcat-support';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
/** ok = 허용 계정이 받는 계약 응답 — 상태 · (오류면) 코드, (200이면) 본문에 있어야 할 키 · 값 */
type Ok = { status: number; code?: string; has?: string; eq?: Record<string, unknown> };
type Call = { method: string; path: string; body?: unknown; ifMatch?: string; ok: Ok };
const SYSS = ['ERP', 'RQMS'] as const;
type Sys = (typeof SYSS)[number];
const TAG = `P6M${Math.floor(Math.random() * 9000 + 1000)}`;
/** 업무 영역: live = ERP 사용 중 · off = ERP 사용 중지 · del = 시스템마다 삭제(30일 보관) */
const area = { live: '', off: '', del: { ERP: '', RQMS: '' } as Record<Sys, string> };
/** 상태를 바꿔 볼 시스템(영역 없음) — 사용 중 · 사용 중지 · 삭제(30일 보관) */
const SX = { live: `X${TAG}`, off: `Y${TAG}`, del: `Z${TAG}` };
const STALE = '999999';
const why = '권한 감사 — 낡은 rev(바뀌지 않음)';

const P6: Record<string, (s: Sys) => Call[]> = {
  'area.manage': () => [
    { method: 'GET', path: `/api/v1/areas/${area.live}/cleanup`, ok: { status: 200, has: 'kind' } },
    { method: 'POST', path: `/api/v1/areas/${area.live}/cleanup`, ifMatch: STALE, body: { kind: 'off', why }, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/areas/${area.off}/restore`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/areas/${area.del.ERP}/revive`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/areas/${area.del.ERP}/purge`, ifMatch: STALE, body: { confirm: true }, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'GET', path: `/api/v1/areas/${area.live}/move-preview?target=RQMS`, ok: { status: 200, has: 'mode' } },
  ],
  settings: () => [
    { method: 'GET', path: '/api/v1/ops/status', ok: { status: 200, has: 'cards' } },
    { method: 'GET', path: '/api/v1/ops/alerts', ok: { status: 200, has: 'items' } },
    { method: 'POST', path: `/api/v1/ops/alerts/${randomUUID()}/ack`, ifMatch: '1', ok: { status: 404, code: 'NOT_FOUND' } },
    { method: 'POST', path: `/api/v1/systems/${SX.live}/stop`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/systems/${SX.off}/resume`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/systems/${SX.live}/delete`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/systems/${SX.del}/restore`, ifMatch: STALE, body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
    { method: 'POST', path: `/api/v1/systems/${SX.del}/purge`, ifMatch: STALE, body: { confirm: true }, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
  ],
  // D-190: 보관 중(삭제 30일 보관) 영역도 model.view 범위 안이면 200 + lifeState deleted, 범위 밖은 403 FORBIDDEN_SCOPE 그대로
  'model.view': (s) => [
    { method: 'GET', path: `/api/v1/areas/${area.del[s]}`, ok: { status: 200, has: 'lifeState', eq: { lifeState: 'deleted' } } },
    { method: 'GET', path: `/api/v1/areas/${area.del[s]}/versions`, ok: { status: 200, has: 'items' } },
    { method: 'GET', path: `/api/v1/systems/${s}/areas/archive`, ok: { status: 200, has: 'deleted' } },
  ],
};
const paths = openapi.paths as unknown as Record<string, Record<string, { 'x-perm'?: string | string[] }>>;
const cells = (matrix.perms as Cell[]).filter((c) => c.perm in P6);
const ran = { allow: 0, deny: 0, login: 0, pwTemp: 0, cells: 0 };
let baseURL = '';
let adm: APIRequestContext;

const homeSys = (id: string): Sys => {
  const s = TEST_ACCOUNTS.find((a) => a.id === id)!.systems[0];
  return s === 'RQMS' ? 'RQMS' : 'ERP';
};
const sysOf = (c: Cell): Sys => (c.target === 'sys:RQMS' ? 'RQMS' : c.target === 'sys:ERP' ? 'ERP' : homeSys(c.account));

async function send(ctx: APIRequestContext, c: Call): Promise<APIResponse> {
  const headers = { ...(c.ifMatch ? { 'If-Match': c.ifMatch } : {}), ...(c.method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) };
  return ctx.fetch(c.path, { method: c.method, headers, ...(c.body === undefined ? {} : { data: c.body as Record<string, unknown> }), maxRedirects: 0 });
}
type AreaState = { rev: number; lifeState: string };
/** 시스템 관리 목록 한 줄(SystemAdminDto) */
type SysState = { system: { code: string; rev: number }; state: string; deletedAt: string | null };
/** 영역 · 시스템의 rev · 상태(Admin) — 거부 · 낡은 rev 뒤 그대로인지 본다 */
async function snapshot(): Promise<{ areas: Record<string, AreaState>; systems: Record<string, unknown> }> {
  const areas: Record<string, AreaState> = {};
  for (const id of [area.live, area.off, area.del.ERP, area.del.RQMS]) {
    const a = await okJson<AreaState>(await adm.get(`/api/v1/areas/${id}`), `영역 ${id}`);
    areas[id] = { rev: a.rev, lifeState: a.lifeState };
  }
  const list = (await okJson<{ items: SysState[] }>(await adm.get('/api/v1/system-admin/systems'), '시스템 관리 목록')).items;
  const systems: Record<string, unknown> = {};
  for (const code of Object.values(SX)) {
    const s = list.find((x) => x.system.code === code);
    systems[code] = s ? { rev: s.system.rev, state: s.state, deletedAt: s.deletedAt } : null;
  }
  return { areas, systems };
}
let before: Awaited<ReturnType<typeof snapshot>>;

/** 업무 영역을 만들고(Admin) kind에 따라 사용 중지 · 삭제(30일 보관)한다 */
async function mkArea(code: Sys, name: string, kind?: 'off' | 'delete'): Promise<string> {
  const id = (await okJson<{ id: string }>(await adm.post(`/api/v1/systems/${code}/areas`, { headers: { 'idempotency-key': randomUUID() }, data: { name } }), `영역 ${name}`)).id;
  if (!kind) return id;
  const pv = await okJson<{ rev: number; kind: string }>(await adm.get(`/api/v1/areas/${id}/cleanup`), `정리 미리보기 ${name}`);
  const r = await adm.post(`/api/v1/areas/${id}/cleanup`, { headers: { 'If-Match': String(pv.rev), 'idempotency-key': randomUUID() }, data: { kind, why: `권한 감사 준비 ${TAG}` } });
  expect(r.status(), `${name} ${kind} — ${await r.text()}`).toBe(200);
  return id;
}
async function sysRev(code: string): Promise<string> {
  const list = (await okJson<{ items: SysState[] }>(await adm.get('/api/v1/system-admin/systems'), '시스템 관리 목록')).items;
  const s = list.find((x) => x.system.code === code);
  expect(s, `시스템 ${code}`).toBeTruthy();
  return String(s!.system.rev);
}
async function sysAct(code: string, act: 'stop' | 'delete'): Promise<void> {
  const r = await adm.post(`/api/v1/systems/${code}/${act}`, { headers: { 'If-Match': await sysRev(code), 'idempotency-key': randomUUID() }, data: {} });
  expect(r.status(), `시스템 ${code} ${act} — ${await r.text()}`).toBe(200);
}

test.beforeAll(async ({}, info) => {
  test.setTimeout(180_000);
  baseURL = info.project.use.baseURL!;
  adm = await apiLogin(baseURL, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP');
  await ensureSystem(adm, 'RQMS', '요구사항관리');
  area.live = await mkArea('ERP', `감사사용 ${TAG}`);
  area.off = await mkArea('ERP', `감사중지 ${TAG}`, 'off');
  area.del.ERP = await mkArea('ERP', `감사삭제 ${TAG}`, 'delete');
  area.del.RQMS = await mkArea('RQMS', `요구삭제 ${TAG}`, 'delete');
  for (const [k, code] of Object.entries(SX)) await ensureSystem(adm, code, `감사시스템${k} ${TAG}`);
  await sysAct(SX.off, 'stop');
  await sysAct(SX.del, 'delete');
  before = await snapshot();
});
test.afterAll(async () => {
  console.log(`P6 권한 칸 ${JSON.stringify(ran)}`);
  await adm?.dispose();
});

test('연결표 — P6 표의 API는 계약에 있고 x-perm이 그 권한 하나 · surface-map의 area.manage 대표 API도 그 권한 · 기준표 칸 수', () => {
  for (const [perm, mk] of Object.entries(P6)) {
    for (const c of mk('ERP')) {
      const tpl = c.path
        .replace(/\?.*$/, '')
        .replace(/\/areas\/[0-9a-f-]{36}/, '/areas/{areaId}')
        .replace(/\/alerts\/[0-9a-f-]{36}/, '/alerts/{alertId}')
        .replace(/\/systems\/[A-Z0-9]+\//, '/systems/{code}/');
      const op = paths[tpl]?.[c.method.toLowerCase()];
      expect.soft(op, `${perm} ${c.method} ${tpl}`).toBeDefined();
      expect.soft([op?.['x-perm']].flat(), `${perm} ${c.method} ${tpl} x-perm`).toEqual([perm]);
    }
  }
  const sm = surfaceMap.perms as unknown as Record<string, { surface: { spec?: string; api: { method: string; path: string } } | null }>;
  const e = sm['area.manage']?.surface;
  expect.soft(e?.spec, 'surface-map area.manage').toBe('e2e/rbac/p6-matrix.spec.ts');
  if (e) expect.soft([paths[e.api.path]?.[e.api.method.toLowerCase()]?.['x-perm']].flat(), 'surface-map area.manage x-perm').toEqual(['area.manage']);
  const n = (p: string) => cells.filter((c) => c.perm === p).length;
  expect([n('area.manage'), n('settings'), n('model.view')]).toEqual([14, 14, 42]);
});

for (const a of TEST_ACCOUNTS) {
  const own = cells.filter((c) => c.account === a.id);
  if (own.length === 0) continue;
  test(`P6 기준표 칸 — ${a.id}(${a.name}) ${own.length}칸`, async () => {
    test.setTimeout(180_000);
    const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    try {
      const calls = (c: Cell): Call[] => P6[c.perm]!(sysOf(c));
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
          expect.soft((await send(ctx, call)).status(), `변경 전용 세션 ${c.perm} ${call.path}`).toBe(403);
          ran.pwTemp++;
        }
        const ch = await ctx.post('/api/v1/auth/password', { data: { current: testPassword(), next: `A!7#${randomBytes(8).toString('hex').replace(/(.)\1{2,}/g, '$1')}` } });
        expect(ch.status()).toBeLessThan(300);
      }
      for (const c of own) {
        ran.cells++;
        for (const call of calls(c)) {
          const r = await send(ctx, call);
          const raw = await r.text();
          type Body = { code?: string; message?: string } & Record<string, unknown>;
          let body: Body | null = null;
          try {
            body = JSON.parse(raw) as Body;
          } catch {
            body = null;
          }
          const at = `${a.id} · ${c.perm} · ${c.target} · ${call.method} ${call.path} → ${r.status()} ${body?.code ?? ''} ${raw.slice(0, 200)}`;
          if (c.allow) {
            ran.allow++;
            expect.soft(r.status(), `허용 — 계약 응답 상태: ${at}`).toBe(call.ok.status);
            if (call.ok.code) expect.soft(body?.code, `허용 — 가드 뒤 판정 코드: ${at}`).toBe(call.ok.code);
            if (call.ok.has) expect.soft(Object.keys(body ?? {}), `허용 — 200 본문 모양: ${at}`).toContain(call.ok.has);
            for (const [k, v] of Object.entries(call.ok.eq ?? {})) expect.soft(body?.[k], `허용 — 본문 ${k}: ${at}`).toEqual(v);
          } else {
            ran.deny++;
            expect.soft(r.status(), `거부인데 통과: ${at}`).toBe(403);
            expect.soft(body?.code, `거부 코드(이유 ${c.reason}): ${at}`).toBe(c.reason === 'scope' ? 'FORBIDDEN_SCOPE' : 'FORBIDDEN');
            expect.soft(body?.message ?? '', `거부 이유 글: ${at}`).toMatch(/\S/);
            // 범위 밖 거부 본문에 그 영역 이름이 실리지 않는다(존재를 알리지 않음)
            expect.soft(raw, `거부 본문에 영역 이름 없음: ${at}`).not.toContain(TAG);
          }
        }
      }
      // 거부 · 낡은 rev 뒤 영역 · 시스템 rev · 상태가 그대로
      expect(await snapshot()).toEqual(before);
    } finally {
      await ctx.dispose();
    }
  });
}

test('화면 — area.manage 없음(tmod) = 보관함 행에 [되살리기] · [영구 삭제] · [다시 사용] 없음 · Admin은 있음 / settings 없음(tda) = 운영 상태 대신 403 안내', async ({ browser }) => {
  const archive = (p: import('@playwright/test').Page) => p.locator('#content details').filter({ has: p.locator('summary', { hasText: '보관함' }) });
  const open = async (id: string) => {
    const p = await pageAs(browser, baseURL, id);
    await p.goto('/system?system=ERP');
    await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
    await archive(p).locator('summary').click();
    return p;
  };
  const m = await open('tmod');
  try {
    await archive(m).getByRole('button', { name: /^삭제된 영역/ }).click();
    await expect(archive(m)).toContainText(`감사삭제 ${TAG}`);
    await expect(archive(m).getByRole('button', { name: /되살리기|영구 삭제|다시 사용/ })).toHaveCount(0);
  } finally {
    await m.context().close();
  }
  const ad = await open('tadm');
  try {
    await archive(ad).getByRole('button', { name: /^삭제된 영역/ }).click();
    const row = archive(ad).getByRole('row').filter({ hasText: `감사삭제 ${TAG}` });
    await expect(row.getByRole('button', { name: /되살리기/ })).toBeVisible();
    await expect(row.getByRole('button', { name: /영구 삭제/ })).toBeVisible();
  } finally {
    await ad.context().close();
  }
  const d = await pageAs(browser, baseURL, 'tda');
  try {
    await d.goto('/ops-status');
    await expect(d).toHaveURL(/\/error\?code=403&need=Admin&what=/);
  } finally {
    await d.context().close();
  }
});
