// P5 권한 기준표 칸 — 실제 API로(T-P5-951). 기준 = perm-matrix.json(고치지 않음), 요청 = 아래 P5 표(계약 x-perm이 그 권한 하나인 operation만).
// - dbcat.view · collect · import는 대상 시스템(sys:ERP · sys:RQMS)마다 그 시스템의 원천 · 판으로 보낸다. 대상 ‘-’ = 그 계정의 담당 시스템(없거나 ‘전체’면 ERP).
// - dbcat.source · archive · settings는 기관 단위(대상 ‘-’). model.edit는 P5에 생긴 DDL 가져오기(시스템 단위)로 본다.
// - 허용 칸 = 있는 대상으로 보내 읽기는 200 + 본문 키, 쓰기는 계약에 적힌 입력 오류(가드 뒤 입력 검사에서만 나오는 400 코드 · 필드) — 경로 없음 404 · 가드 막힘과 구별한다.
//   쓰기는 빈 · 틀린 본문이나 낡은 If-Match로 보내 값이 바뀌지 않는다(끝에 원천 · 시스템 컬럼 세트 rev 그대로).
// - 거부 칸 = 403. 이유 role = FORBIDDEN, scope = FORBIDDEN_SCOPE(계약 — 범위 밖 시스템). 중지 · 기한 지남 = 로그인 401 · 세션 없이 401. 임시 비밀번호 = 바꾸기 전 403.
// 자료: 원천 · 판은 Admin API(미리보기 → 저장, DB 직접 insert 없음).
import { randomBytes, randomUUID } from 'node:crypto';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import openapi from '../../apps/api/openapi/openapi.json';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { apiLogin, ok as okJson, pageAs } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { C2_FILES, SCH } from '../behaviors/p5-206-db-catalog-c2-data';
import { ensureSystem, mkSource, saveFiles } from '../scenarios/dbcat-support';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
/** ok = 허용 계정이 받는 계약 응답 — 상태 · (오류면) 코드 · 필드, (200이면) 본문에 있어야 할 키 */
type Ok = { status: number; code?: string; field?: string; has?: string; text?: string };
/** deny = 계약이 정한 거부 코드(없으면 role FORBIDDEN · scope FORBIDDEN_SCOPE) · csv = 그 시스템 스키마의 정상 CSV를 multipart로 */
type Call = { method: string; path: string; body?: unknown; ifMatch?: string; csv?: Sys; ok: Ok; deny?: { role?: string; scope?: string } };
const SYSS = ['ERP', 'RQMS'] as const;
type Sys = (typeof SYSS)[number];
const src: Record<Sys, string> = { ERP: '', RQMS: '' };
const snap: Record<Sys, string> = { ERP: '', RQMS: '' };
let srcRev = 0;
let colsRev = 0;

/** P5 권한 — 대상 시스템을 받아 요청을 만든다 */
const P5: Record<string, (s: Sys) => Call[]> = {
  'dbcat.view': (s) => [
    { method: 'GET', path: `/api/v1/systems/${s}/dbcat/sources`, ok: { status: 200, has: 'items' } },
    { method: 'GET', path: `/api/v1/dbcat/snapshots/${snap[s]}/tables`, ok: { status: 200, has: 'items' } },
    { method: 'GET', path: `/api/v1/dbcat/snapshots/${snap[s]}/import-candidates`, ok: { status: 200, has: 'items' } },
  ],
  'dbcat.collect': (s) => [
    { method: 'GET', path: `/api/v1/dbcat/sources/${src[s]}/extract-sql`, ok: { status: 200, text: `NeoDB DB 카탈로그 추출 SQL (형식 v1) — 원천 ${src[s]}` } },
    // 정상 CSV — 허용 = 미리보기 201(저장하지 않는 임시 자료 · 만든 사람만 · 1시간 뒤 사라짐), 거부 = 403.
    // 틀린 파일로는 범위 판정보다 파일 검사가 먼저라 범위 밖 계정도 400이 나온다(P5A-1) — 그래서 정상 파일로 판정한다.
    { method: 'POST', path: `/api/v1/dbcat/sources/${src[s]}/previews`, csv: s, ok: { status: 201, has: 'fingerprint' } },
  ],
  'dbcat.source': () => [
    { method: 'POST', path: '/api/v1/systems/ERP/dbcat/sources', body: {}, ok: { status: 400, code: 'VALIDATION_REQUIRED_SELECT', field: 'env' } },
    { method: 'PATCH', path: `/api/v1/dbcat/sources/${src.ERP}`, ifMatch: '999999', body: { schemas: [] }, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'schemas' } },
    { method: 'POST', path: `/api/v1/dbcat/sources/${src.ERP}/stop`, ifMatch: '999999', body: {}, ok: { status: 409, code: 'CONFLICT_STALE_REVISION' } },
  ],
  // 거부 코드는 계약대로 DBCAT_IMPORT_FORBIDDEN(역할 없음 · 담당 밖 모두 — detail.why)
  'dbcat.import': (s) => [{ method: 'POST', path: `/api/v1/dbcat/snapshots/${snap[s]}/import-preview`, body: {}, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'areaId' }, deny: { role: 'DBCAT_IMPORT_FORBIDDEN', scope: 'DBCAT_IMPORT_FORBIDDEN' } }],
  // 거부 = 계약 403 DBCAT_ARCHIVE_FORBIDDEN(ArchiveDenyFilter)
  'dbcat.archive': () => [{ method: 'GET', path: '/api/v1/dbcat/archive/sources', ok: { status: 200, has: 'items' }, deny: { role: 'DBCAT_ARCHIVE_FORBIDDEN' } }],
  settings: () => [
    { method: 'GET', path: '/api/v1/system-admin/systems', ok: { status: 200, has: 'items' } },
    { method: 'GET', path: '/api/v1/system-codes/reserved', ok: { status: 200, has: 'items' } },
    { method: 'GET', path: '/api/v1/system-columns/candidates', ok: { status: 200, has: 'items' } },
    { method: 'PUT', path: '/api/v1/system-columns', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_MALFORMED' } },
    { method: 'POST', path: '/api/v1/system-columns/cols', ifMatch: '999999', body: {}, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'termId' } },
    // 없는 컬럼 빼기 = 쓰지 않고 200 지금 세트(F-1658 — 재시도 안전), 빼기 기록 없는 컬럼 되돌리기 = 404
    { method: 'DELETE', path: '/api/v1/system-columns/cols/RBAC_NO_COL', ifMatch: '999999', ok: { status: 200, has: 'rev' } },
    { method: 'POST', path: '/api/v1/system-columns/cols/RBAC_NO_COL/restore', ifMatch: '999999', ok: { status: 404, code: 'NOT_FOUND' } },
  ],
  'model.edit': (s) => [{ method: 'POST', path: `/api/v1/systems/${s}/model-imports/ddl`, body: { target: 'existing_area' }, ok: { status: 400, code: 'VALIDATION_REQUIRED_INPUT', field: 'sql' } }],
};
const paths = openapi.paths as unknown as Record<string, Record<string, { 'x-perm'?: string | string[] }>>;
const cells = (matrix.perms as Cell[]).filter((c) => c.perm in P5);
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
  if (c.csv) {
    const fd = new FormData();
    for (const f of filesFor(c.csv)) fd.append('files', new Blob([Buffer.from(f.text, 'utf8')], { type: 'text/csv' }), f.name);
    return ctx.fetch(c.path, { method: c.method, headers, multipart: fd, maxRedirects: 0 });
  }
  return ctx.fetch(c.path, { method: c.method, headers, ...(c.body === undefined ? {} : { data: c.body as Record<string, unknown> }), maxRedirects: 0 });
}

const filesFor = (schema: string) => C2_FILES().map((f) => ({ name: f.name, text: f.text.replaceAll(`${SCH},`, `${schema},`) }));
async function readRevs(): Promise<{ src: number; cols: number }> {
  const list = await okJson<{ items: { id: string; rev: number }[] }>(await adm.get('/api/v1/systems/ERP/dbcat/sources'), '원천 목록');
  const cols = await okJson<{ rev: number }>(await adm.get('/api/v1/system-columns'), '시스템 컬럼');
  return { src: list.items.find((x) => x.id === src.ERP)!.rev, cols: cols.rev };
}

test.beforeAll(async ({}, info) => {
  test.setTimeout(180_000);
  baseURL = info.project.use.baseURL!;
  adm = await apiLogin(baseURL, 'tadm');
  await ensureSystem(adm, 'ERP', '통합ERP', SCH);
  await ensureSystem(adm, 'RQMS', '요구사항관리', 'RQMS');
  src.ERP = await mkSource(adm, 'ERP', [SCH]);
  snap.ERP = await saveFiles(adm, src.ERP, C2_FILES());
  src.RQMS = await mkSource(adm, 'RQMS', ['RQMS']);
  snap.RQMS = await saveFiles(adm, src.RQMS, filesFor('RQMS'));
  ({ src: srcRev, cols: colsRev } = await readRevs());
});
test.afterAll(async () => {
  console.log(`P5 권한 칸 ${JSON.stringify(ran)}`);
  await adm?.dispose();
});

test('연결표 — P5 표의 API는 계약에 있고 x-perm이 그 권한 하나 · surface-map의 P5 권한 대표 API도 그 권한', () => {
  for (const [perm, mk] of Object.entries(P5)) {
    for (const c of mk('ERP')) {
      const tpl = c.path
        .replace(src.ERP, '{sourceId}')
        .replace(snap.ERP, '{snapshotId}')
        .replace('/systems/ERP/', '/systems/{code}/')
        .replace(/cols\/RBAC_NO_COL/, 'cols/{name}');
      const op = paths[tpl]?.[c.method.toLowerCase()];
      expect.soft(op, `${perm} ${c.method} ${tpl}`).toBeDefined();
      expect.soft([op?.['x-perm']].flat(), `${perm} ${c.method} ${tpl} x-perm`).toEqual([perm]);
    }
  }
  const sm = surfaceMap.perms as unknown as Record<string, { surface: { spec?: string; api: { method: string; path: string } } | null }>;
  for (const perm of ['dbcat.view', 'dbcat.collect', 'dbcat.source', 'dbcat.import', 'dbcat.archive']) {
    const e = sm[perm]?.surface;
    expect.soft(e?.spec, `surface-map ${perm}`).toBe('e2e/rbac/p5-matrix.spec.ts');
    if (e) expect.soft([paths[e.api.path]?.[e.api.method.toLowerCase()]?.['x-perm']].flat(), `surface-map ${perm} x-perm`).toEqual([perm]);
  }
  // 기준표에 P5 권한 칸이 빠짐없이 있다(view · collect · import 42 · source · archive 14 · settings 14 · model.edit 42)
  const n = (p: string) => cells.filter((c) => c.perm === p).length;
  expect([n('dbcat.view'), n('dbcat.collect'), n('dbcat.import'), n('dbcat.source'), n('dbcat.archive'), n('settings'), n('model.edit')]).toEqual([42, 42, 42, 14, 14, 14, 42]);
});

for (const a of TEST_ACCOUNTS) {
  const own = cells.filter((c) => c.account === a.id);
  if (own.length === 0) continue;
  test(`P5 기준표 칸 — ${a.id}(${a.name}) ${own.length}칸`, async () => {
    test.setTimeout(180_000);
    const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    try {
      const calls = (c: Cell): Call[] => P5[c.perm]!(sysOf(c));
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
          type Body = { code?: string; message?: string; field?: string } & Record<string, unknown>;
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
            if (call.ok.code) expect.soft({ code: body?.code, ...(call.ok.field ? { field: body?.field } : {}) }, `허용 — 가드 뒤 입력 검사 코드 · 필드: ${at}`).toEqual({ code: call.ok.code, ...(call.ok.field ? { field: call.ok.field } : {}) });
            if (call.ok.has) expect.soft(Object.keys(body ?? {}), `허용 — 200 본문 모양: ${at}`).toContain(call.ok.has);
            if (call.ok.text) expect.soft(raw, `허용 — 본문: ${at}`).toContain(call.ok.text);
          } else {
            ran.deny++;
            expect.soft(r.status(), `거부인데 통과: ${at}`).toBe(403);
            expect.soft(body?.code, `거부 코드(이유 ${c.reason}): ${at}`).toBe(c.reason === 'scope' ? (call.deny?.scope ?? 'FORBIDDEN_SCOPE') : (call.deny?.role ?? 'FORBIDDEN'));
            expect.soft(body?.message ?? '', `거부 이유 글: ${at}`).toMatch(/\S/);
          }
        }
      }
      // 거부 · 허용(틀린 본문) 뒤 원천 · 시스템 컬럼 세트가 그대로
      expect(await readRevs()).toEqual({ src: srcRev, cols: colsRev });
    } finally {
      await ctx.dispose();
    }
  });
}

test('화면 — dbcat.view 없음(tview) = 화면 대신 ‘볼 권한 없음’ · 원천 관리(dbcat.source)는 Admin만 보임', async ({ browser }) => {
  const v = await pageAs(browser, baseURL, 'tview');
  try {
    await v.goto('/db-catalog?system=ERP');
    await expect(v.getByText('DB 카탈로그를 볼 권한이 없습니다')).toBeVisible();
    await expect(v.locator('#dc-pane')).toHaveCount(0);
  } finally {
    await v.context().close();
  }
  const m = await pageAs(browser, baseURL, 'tmod');
  try {
    await m.goto('/db-catalog?system=ERP');
    await expect(m.getByRole('combobox', { name: '수집 원천' })).toBeVisible();
    await expect(m.getByRole('button', { name: '원천 관리' })).toHaveCount(0);
  } finally {
    await m.context().close();
  }
  const ad = await pageAs(browser, baseURL, 'tadm');
  try {
    await ad.goto('/db-catalog?system=ERP');
    await expect(ad.getByRole('button', { name: '원천 관리' })).toBeVisible();
  } finally {
    await ad.context().close();
  }
});
