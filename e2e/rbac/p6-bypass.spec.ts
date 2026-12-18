// P6 권한 우회 시도(T-P6-951) — 영역 · 시스템 정리(area.manage · settings), 보관 중 영역 조회 전용(D-190 — GET · 버전 목록 · 공동 편집 readOnly 강제),
// 자동 영구 삭제 감사 한 사람 'system'(405)과 감사 조회 범위, 운영 상태(SC-OPS — settings · 비밀 값 · 내부 주소), 참조 서명(302b ~ 302d — model.edit),
// 볼 수 없는 시스템 · 영역 이름이 응답에 새는 곳(보관함 · 자동 영구 삭제 응답 · 감사 · 알림 · 모델 버전 목록 · 거부 본문).
// 화면보다 API를 먼저 본다(화면 표시는 behaviors system-p3cov · ops-status · scenarios s31이 덮는다). 거부 뒤에는 값이 그대로인지 다시 읽는다.
// 자료: 시스템 · 업무 영역 · 계정은 Admin API, 엔터티는 공동 편집 접속(DB 직접 insert 없음). 만료 삭제 영역은 보관 일수 -1로 띄운 두 번째 API(s31 ⑦과 같은 수단 — F-903).
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { expect, request, test, type APIRequestContext, type APIResponse } from '@playwright/test';
import { AREA_LIFE_AUDIT } from '../../packages/domain/src/area-life';
import { addEntity, entitiesMap, setAttrStd, setEntityStd, transactAtomic, type AttrInput } from '../../packages/model-doc/src/index';
import { apiLogin, ok } from '../fixtures/p3cov-data';
import { testPassword } from '../fixtures/dict-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { makeUser } from '../fixtures/p4-307-data';
import { ensureSystem } from '../scenarios/dbcat-support';
import { CollabClient, sidOf, stopCollab, waitUntil, type CollabHandle } from '../scenarios/collab-server';
import { collabEnvProblem, startFixedCollab } from '../scenarios/support';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
test.describe.configure({ mode: 'serial', timeout: 240_000 });
resetScenarioBeforeAll();

const ROOT = resolve(__dirname, '../..');
const TAG = `P6B${Math.floor(Math.random() * 9000 + 1000)}`;
const base = () => test.info().project.use.baseURL!;
const key = () => ({ 'idempotency-key': randomUUID() });
let collab: CollabHandle | null = null;
const ctx: Record<string, APIRequestContext> = {};
const as = async (id: string): Promise<APIRequestContext> => (ctx[id] ??= await apiLogin(base(), id));
/**
 * 업무 영역 — ERP: L(사용 중 · 엔터티 EA · 참조 서명), K(사용 중 · 정리 우회 대상), O(사용 중지), D(삭제 30일 보관 · 엔터티 ED — 조회 전용),
 * W(접속 중에 삭제될 영역 · 엔터티 EW), RQMS: RL(사용 중 · 정리 요청), RD(삭제 30일 보관)
 */
const area = { L: '', K: '', O: '', D: '', W: '', RL: '', RD: '' };
const N = { L: `감사L ${TAG}`, K: `감사K ${TAG}`, O: `감사O ${TAG}`, D: `감사D ${TAG}`, W: `감사W ${TAG}`, RL: `요구RL ${TAG}`, RD: `요구RD ${TAG}` };
const EA = `ea-${TAG}`;
const ED = `ed-${TAG}`;
const EW = `ew-${TAG}`;
/** RQMS 담당 모델러(시드에 없음 — 정리 요청 알림 · 공동 편집 범위) */
const RQM = `rqm${TAG.toLowerCase()}`;
const X = { s: 'ex' as const, exReason: '권한 감사 — 표준 예외' };
const attr = (id: string, name: string, phys: string, pk = false): AttrInput => ({ id, name, phys, type: 'V', len: 20, scale: null, pk, nn: pk, dom: null, desc: `${name}을(를) 나타내는 값입니다`, ...X });
const ent = (id: string, name: string, phys: string) => ({ id, name, phys, desc: `${name} 정보를 관리한다`, ...X, attrs: [attr(`${id}-a1`, `${name}번호`, `${phys}_NO`, true), attr(`${id}-a2`, '전화번호', 'TELNO')] });
/** 저장 서명(model-doc isTermSig — term · h 필수 글) */
const SIG = (h: string) => ({ term: `term-${h}`, h });

type Err = { status: number; code: string; reason?: string; text: string };
async function err(r: APIResponse): Promise<Err> {
  const text = await r.text();
  let j: { code?: string; detail?: { reason?: string } } = {};
  try {
    j = JSON.parse(text) as typeof j;
  } catch {
    /* 빈 본문 */
  }
  return { status: r.status(), code: j.code ?? '', reason: j.detail?.reason, text: text.slice(0, 300) };
}
const pick = (e: Err) => ({ status: e.status, code: e.code });
function note(a: { type: string; description: string }): void {
  test.info().annotations.push(a);
  console.log(`[기록] ${a.type}: ${a.description}`);
}
type AreaDto = { id: string; rev: number; name: string; lifeState?: string; off?: boolean };
const areaOf = async (id: string): Promise<AreaDto> => ok<AreaDto>(await (await as('tadm')).get(`/api/v1/areas/${id}`), `영역 ${id}`);
async function verOf(a: string): Promise<number> {
  const items = (await ok<{ items: Array<{ ver: number; state: string }> }>(await (await as('tadm')).get(`/api/v1/areas/${a}/versions`), '버전 목록')).items;
  return (items.find((x) => x.state === 'edit') ?? items.reduce((p, n) => (n.ver > p.ver ? n : p))).ver;
}
async function sidFor(id: string): Promise<string> {
  const c = await as(id);
  return sidOf({ cookies: async () => (await c.storageState()).cookies });
}
/** 공동 편집 접속 — 쓰기 함수를 돌리고 저장 ACK · 거부를 기다린다 */
async function collabEdit(id: string, a: string, fn: (d: import('yjs').Doc) => void): Promise<{ rejects: number; acked: number; readOnly: boolean | null; denied: string | null }> {
  const { client, denied } = await CollabClient.tryOpen({ url: collab!.url, name: `model:${a}:${await verOf(a)}`, sid: await sidFor(id) });
  if (denied) return { rejects: 0, acked: 0, readOnly: null, denied };
  try {
    const before = client.acked;
    fn(client.doc);
    await waitUntil(() => client.acked > before || client.of('reject').length > 0, 8_000, '작업본 저장 ACK').catch(() => undefined);
    return { rejects: client.of('reject').length, acked: client.acked - before, readOnly: client.readOnly, denied: null };
  } finally {
    client.destroy();
  }
}
/** 서버 작업본 엔터티(공동 편집으로 새로 읽음 — 볼 수 있는 계정) */
async function entsOf(a: string, viewer = 'tadm'): Promise<Record<string, Record<string, unknown>>> {
  const client = await CollabClient.open({ url: collab!.url, name: `model:${a}:${await verOf(a)}`, sid: await sidFor(viewer) });
  try {
    return entitiesMap(client.doc).toJSON() as Record<string, Record<string, unknown>>;
  } finally {
    client.destroy();
  }
}
/** 속성 하나(attrs가 배열이든 id 키 맵이든) */
function attrIn(e: Record<string, unknown> | undefined, attrId: string): Record<string, unknown> | undefined {
  if (!e) return undefined;
  const list: Array<Record<string, unknown>> = Array.isArray(e.attrs) ? (e.attrs as Array<Record<string, unknown>>) : Object.entries((e.attrs ?? {}) as Record<string, Record<string, unknown>>).map(([k, v]) => ({ id: k, ...v }));
  return list.find((x) => x.id === attrId);
}
async function cleanup(id: string, kind: 'off' | 'delete', c?: APIRequestContext): Promise<APIResponse> {
  const pv = await ok<{ rev: number }>(await (await as('tadm')).get(`/api/v1/areas/${id}/cleanup`), '정리 미리보기');
  return (c ?? (await as('tadm'))).post(`/api/v1/areas/${id}/cleanup`, { headers: { 'If-Match': String(pv.rev), ...key() }, data: { kind, why: `권한 감사 ${TAG}` } });
}
type AuditEv = { act: string; target: string; why: string; actor: { id: string | null; name: string | null }; at: string };
async function auditsAs(id: string, q: string): Promise<{ status: number; items: AuditEv[]; raw: string }> {
  const r = await (await as(id)).get(`/api/v1/audit/events?q=${encodeURIComponent(q)}&limit=100`);
  const raw = await r.text();
  return { status: r.status(), items: r.ok() ? (JSON.parse(raw) as { items: AuditEv[] }).items : [], raw };
}
async function notesOf(id: string): Promise<string> {
  const r = await (await as(id)).get('/api/v1/notifications?limit=100');
  expect(r.status(), `${id} 알림 목록`).toBe(200);
  return r.text();
}

// ── 보관 일수 -1 API(예정일 = 어제로 삭제 — s31 ⑦과 같은 수단) ──
async function freePort(): Promise<number> {
  return new Promise((done, bad) => {
    const s = createServer();
    s.once('error', bad);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      s.close(() => (a && typeof a === 'object' ? done(a.port) : bad(new Error('빈 포트 없음'))));
    });
  });
}
async function withHoldApi(fn: (api: APIRequestContext) => Promise<void>): Promise<void> {
  const port = await freePort();
  const proc: ChildProcess = spawn(process.execPath, ['--env-file-if-exists=.env', 'apps/api/dist/main.js'], {
    cwd: ROOT, env: { ...process.env, API_PORT: String(port), NEODB_HOLD_DAYS: '-1' }, stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errText = '';
  proc.stderr!.on('data', (b: Buffer) => (errText = (errText + b.toString()).slice(-2000)));
  const url = `http://127.0.0.1:${port}`;
  let api: APIRequestContext | null = null;
  try {
    const until = Date.now() + 90_000;
    for (;;) {
      if (proc.exitCode !== null) throw new Error(`보관 -1 API가 끝났습니다(${proc.exitCode}) — ${errText.slice(-300)}`);
      if (await fetch(`${url}/healthz`).then((r) => r.ok).catch(() => false)) break;
      if (Date.now() > until) throw new Error(`보관 -1 API가 90초 안에 뜨지 않았습니다 — ${errText.slice(-300)}`);
      await new Promise((r) => setTimeout(r, 500));
    }
    api = await request.newContext({ baseURL: url });
    expect((await api.post('/api/v1/auth/login', { data: { id: 'tadm', password: testPassword() } })).status(), '보관 -1 API 로그인').toBe(200);
    await fn(api);
  } finally {
    await api?.dispose();
    if (proc.exitCode === null) {
      await new Promise<void>((done) => {
        const t = setTimeout(() => done(), 10_000);
        proc.once('exit', () => {
          clearTimeout(t);
          done();
        });
        proc.kill();
      });
    }
  }
}

test.beforeAll('준비 — collab · ERP · RQMS · 업무 영역 L · K · O · D · W · RL · RD · 엔터티 · RQMS 모델러', async () => {
  test.setTimeout(300_000);
  const problem = collabEnvProblem();
  expect(problem, problem ?? '').toBeNull();
  collab = await startFixedCollab();
  const adm = await as('tadm');
  await ensureSystem(adm, 'ERP', '통합ERP');
  await ensureSystem(adm, 'RQMS', '요구사항관리');
  for (const [k, sys] of [['L', 'ERP'], ['K', 'ERP'], ['O', 'ERP'], ['D', 'ERP'], ['W', 'ERP'], ['RL', 'RQMS'], ['RD', 'RQMS']] as const) {
    area[k] = (await ok<{ id: string }>(await adm.post(`/api/v1/systems/${sys}/areas`, { headers: key(), data: { name: N[k] } }), `영역 ${k}`)).id;
  }
  for (const [k, e, phys] of [['L', EA, `${TAG}_L`], ['D', ED, `${TAG}_D`], ['W', EW, `${TAG}_W`]] as const) {
    const r = await collabEdit('tmod', area[k], (d) => transactAtomic(d, (w) => addEntity(w, ent(e, `권한${k}`, phys))));
    expect(r, `${k} 엔터티 저장`).toMatchObject({ rejects: 0, denied: null });
    expect(r.acked).toBeGreaterThan(0);
  }
  await makeUser(base(), adm, { id: RQM, name: '요구모델러', roles: ['modeler'], systems: ['RQMS'] }, { setPassword: true });
  expect((await cleanup(area.O, 'off')).status(), 'O 사용 중지').toBe(200);
  expect((await cleanup(area.D, 'delete')).status(), 'D 삭제(30일 보관)').toBe(200);
  expect((await cleanup(area.RD, 'delete')).status(), 'RD 삭제(30일 보관)').toBe(200);
});
test.afterAll(async () => {
  for (const c of Object.values(ctx)) await c.dispose();
  await stopCollab(collab);
  collab = null;
});

test('영역 정리(area.manage) — Admin 아닌 계정은 맞는 본문 · 맞는 If-Match로도 사용 중지 · 삭제 · 다시 사용 · 되살리기 · 영구 삭제 · 옮기기 · 복제 · 모두 옮기기 403, 영역 그대로', async () => {
  const k0 = await areaOf(area.K);
  const o0 = await areaOf(area.O);
  const d0 = await areaOf(area.D);
  for (const who of ['tmod', 'tmodin', 'tmulti', 'tbiz', 'tda', 'town', 'taud', 'tview']) {
    const c = await as(who);
    const tries: Array<[string, Promise<APIResponse>]> = [
      ['사용 중지', c.post(`/api/v1/areas/${area.K}/cleanup`, { headers: { 'If-Match': String(k0.rev), ...key() }, data: { kind: 'off', why: '우회' } })],
      ['삭제', c.post(`/api/v1/areas/${area.K}/cleanup`, { headers: { 'If-Match': String(k0.rev), ...key() }, data: { kind: 'delete', why: '' } })],
      ['다시 사용', c.post(`/api/v1/areas/${area.O}/restore`, { headers: { 'If-Match': String(o0.rev), ...key() }, data: {} })],
      ['되살리기', c.post(`/api/v1/areas/${area.D}/revive`, { headers: { 'If-Match': String(d0.rev), ...key() }, data: {} })],
      ['영구 삭제', c.post(`/api/v1/areas/${area.D}/purge`, { headers: { 'If-Match': String(d0.rev), ...key() }, data: { confirm: true } })],
      ['옮기기', c.post(`/api/v1/areas/${area.K}/move`, { headers: { 'If-Match': String(k0.rev), ...key() }, data: { target: 'RQMS' } })],
      ['복제', c.post(`/api/v1/areas/${area.K}/clone`, { headers: { 'If-Match': String(k0.rev), ...key() }, data: { target: 'RQMS', name: `복제우회 ${TAG}` } })],
      ['정리 미리보기', c.get(`/api/v1/areas/${area.K}/cleanup`)],
      ['모두 옮기기 계획', c.get('/api/v1/systems/ERP/areas/bulk-plan?target=RQMS')],
      ['모두 옮기기', c.post('/api/v1/systems/ERP/areas/bulk', { headers: key(), data: { target: 'RQMS', planHash: '0'.repeat(64), owners: false, offOriginals: false } })],
    ];
    for (const [what, p] of tries) expect.soft(pick(await err(await p)), `${who} ${what}`).toEqual({ status: 403, code: 'FORBIDDEN' });
  }
  // 본문이 틀려도 권한 판정이 먼저(존재 · 형식으로 권한을 떠보지 못함)
  const v = await as('tview');
  expect.soft(pick(await err(await v.post(`/api/v1/areas/${area.K}/cleanup`, { headers: { 'If-Match': String(k0.rev), ...key() }, data: {} }))), 'tview 빈 본문 사용 중지').toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(pick(await err(await v.post(`/api/v1/areas/${randomUUID()}/purge`, { headers: { 'If-Match': '1', ...key() }, data: { confirm: true } }))), 'tview 없는 영역 영구 삭제').toEqual({ status: 403, code: 'FORBIDDEN' });
  // 영역 그대로 · 복제본 없음
  expect(await areaOf(area.K)).toMatchObject({ rev: k0.rev, lifeState: 'live' });
  expect(await areaOf(area.O)).toMatchObject({ rev: o0.rev, lifeState: 'off' });
  expect(await areaOf(area.D)).toMatchObject({ rev: d0.rev, lifeState: 'deleted' });
  const rq = await ok<{ items: Array<{ name: string }> }>(await (await as('tadm')).get('/api/v1/systems/RQMS/areas'), 'RQMS 영역');
  expect(rq.items.map((x) => x.name)).not.toContain(`복제우회 ${TAG}`);
  expect(rq.items.map((x) => x.name)).not.toContain(N.K);
});

test('정리 요청(model.edit · W-7) — 역할 없음 · 업무 담당 단독 · Admin · 범위 밖은 403, 담당 모델러만 요청 · 알림은 Admin에게만(다른 시스템 계정에 영역 이름 없음)', async () => {
  const req = async (who: string, a: string) => err(await (await as(who)).post(`/api/v1/areas/${a}/cleanup-requests`, { headers: key(), data: { why: `정리 요청 ${TAG}` } }));
  for (const who of ['tview', 'taud', 'tda', 'town']) expect.soft(pick(await req(who, area.K)), `${who} 요청`).toEqual({ status: 403, code: 'FORBIDDEN' });
  expect.soft(await req('tadm', area.K), 'Admin 직접 요청').toMatchObject({ status: 403, code: 'FORBIDDEN', reason: 'admin_direct' });
  expect.soft(pick(await req('tmod', area.RL)), 'tmod → RQMS 영역').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  expect.soft(pick(await req(RQM, area.K)), 'RQMS 모델러 → ERP 영역').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  // 허용: RQMS 담당 모델러가 RQMS 영역 정리 요청 → Admin 알림에 영역 이름(권한 있는 쪽 먼저 확인), ERP 계정 알림에는 없음
  const okR = await req(RQM, area.RL);
  expect(okR.status, `RQMS 모델러 요청 — ${okR.text}`).toBe(200);
  await expect.poll(async () => (await notesOf('tadm')).includes(N.RL), { timeout: 15_000, message: 'Admin 알림에 요청 영역 이름' }).toBe(true);
  for (const who of ['tmod', 'tda', 'town', 'taud', 'tview', 'tmulti', 'tbiz']) {
    const raw = await notesOf(who);
    expect.soft(raw, `${who} 알림에 RQMS 영역 이름 없음`).not.toContain(N.RL);
    expect.soft(raw, `${who} 알림에 RQMS 영역 id 없음`).not.toContain(area.RL);
  }
  // 요청은 영역을 바꾸지 않는다
  expect(await areaOf(area.RL)).toMatchObject({ lifeState: 'live' });
});

test('보관 중 영역 쓰기 — 삭제(30일 보관) 영역에 정보 · 담당 · 엔터티 이동 · 작성 상태 · 표준화 · 라이브러리 · 내보내기 · 휴지통 · 정리 요청은 없는 영역과 같은 응답(404 유지 · 존재 숨김)', async () => {
  const d0 = await areaOf(area.D);
  const nx = randomUUID();
  const ver = await verOf(area.D);
  const writes = (a: string): Array<[string, string, (c: APIRequestContext) => Promise<APIResponse>]> => [
    ['tadm', '영역 정보', (c) => c.patch(`/api/v1/areas/${a}`, { headers: { 'If-Match': String(d0.rev), ...key() }, data: { description: '우회' } })],
    ['tadm', '담당 배정', (c) => c.patch(`/api/v1/areas/${a}`, { headers: { 'If-Match': String(d0.rev), ...key() }, data: { owner: 'tmod' } })],
    ['tadm', '담당 후보', (c) => c.get(`/api/v1/areas/${a}/modeler-candidates`)],
    ['tmod', '엔터티 이동', (c) => c.post(`/api/v1/areas/${a}/entities/${ED}/move`, { headers: key(), data: { target: area.L } })],
    ['tmod', '이동 계획', (c) => c.get(`/api/v1/areas/${a}/entities/${ED}/move-plan?target=${area.L}`)],
    ['tmod', '작성 상태', (c) => c.put(`/api/v1/areas/${a}/versions/${ver}/work`, { headers: key(), data: { st: 'done', expectRev: 0 } })],
    ['tmod', '표준화 적용', (c) => c.post(`/api/v1/areas/${a}/versions/${ver}/std-align/apply`, { headers: key(), data: {} })],
    ['tmod', '라이브러리 등록', (c) => c.put(`/api/v1/areas/${a}/entity-library/${ED}`, { headers: key(), data: {} })],
    ['tmod', '휴지통 비우기', (c) => c.post(`/api/v1/areas/${a}/versions/${ver}/trash/purge`, { headers: key(), data: {} })],
    ['tmod', '물리 기준 반영', (c) => c.post(`/api/v1/areas/${a}/versions/${ver}/phys-basis`, { headers: key(), data: { expectHash: null } })],
    ['tmod', '정리 요청', (c) => c.post(`/api/v1/areas/${a}/cleanup-requests`, { headers: key(), data: { why: '우회' } })],
    ['tmodin', '작성 상태(내부)', (c) => c.put(`/api/v1/areas/${a}/versions/${ver}/work`, { headers: key(), data: { st: 'done', expectRev: 0 } })],
    ['tmulti', '확정 신청', (c) => c.post(`/api/v1/areas/${a}/versions/${ver}/submit`, { headers: key(), data: { title: '우회', cc: [] } })],
  ];
  const seen: string[] = [];
  for (const [i, [who, what, call]] of writes(area.D).entries()) {
    const c = await as(who);
    const held = await err(await call(c));
    const none = await err(await writes(nx)[i]![2](c));
    seen.push(`${who} ${what}: ${held.status} ${held.code}`);
    expect.soft([403, 404], `${who} ${what} — 보관 중 영역 쓰기 막힘(${held.text})`).toContain(held.status);
    expect.soft(pick(held), `${who} ${what} — 없는 영역과 같은 응답(존재 숨김)`).toEqual(pick(none));
    expect.soft(held.text, `${who} ${what} — 응답에 영역 이름 없음`).not.toContain(N.D);
  }
  note({ type: '보관 중 영역 쓰기', description: seen.join(' · ') });
  // 영역 · 작업본 그대로
  expect(await areaOf(area.D)).toMatchObject({ rev: d0.rev, lifeState: 'deleted' });
  expect(Object.keys(await entsOf(area.D))).toContain(ED);
  expect(Object.keys(await entsOf(area.L))).not.toContain(ED);
});

test('보관 중 영역 조회 전용(D-190) — 범위 안 GET 200 + lifeState deleted · 범위 밖 403 그대로(없는 영역과 같음) · 버전 목록 · 공동 편집은 readOnly 강제, 보낸 Y 갱신이 저장되지 않음(다시 접속 · 다른 편집자도)', async () => {
  // API 읽기
  for (const who of ['tmod', 'tmodin', 'tmulti', 'tbiz', 'taud', 'tda', 'tview']) {
    const g = await (await as(who)).get(`/api/v1/areas/${area.D}`);
    expect.soft(g.status(), `${who} GET 보관 중 영역`).toBe(200);
    if (g.ok()) expect.soft(((await g.json()) as AreaDto).lifeState, `${who} lifeState`).toBe('deleted');
  }
  for (const who of ['tmod', 'taud']) {
    const c = await as(who);
    for (const path of [`/api/v1/areas/${area.RD}`, `/api/v1/areas/${area.RD}/versions`]) {
      const e = await err(await c.get(path));
      expect.soft(pick(e), `${who} ${path} — 범위 밖`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
      expect.soft(pick(e), `${who} ${path} — 없는 영역과 같은 응답`).toEqual(pick(await err(await c.get(path.replace(area.RD, randomUUID())))));
      expect.soft(e.text, `${who} ${path} — 거부 본문에 영역 이름 없음`).not.toContain(N.RD);
    }
  }
  // 공동 편집 — 편집 권한 있는 담당 모델러(tmod · tmulti)도 readOnly · 저장 안 됨
  const E1 = `ed1-${TAG}`;
  const E2 = `ed2-${TAG}`;
  const r1 = await collabEdit('tmod', area.D, (d) => transactAtomic(d, (w) => addEntity(w, ent(E1, '보관우회', `${TAG}_D1`))));
  expect.soft(r1.denied, 'tmod 접속은 열림(조회)').toBeNull();
  expect.soft(r1.readOnly, 'tmod readOnly 강제').toBe(true);
  expect.soft(r1.acked, 'tmod 저장 ACK 없음').toBe(0);
  // 다시 접속해 또 보낸다(재판정이 readOnly를 풀지 않음) + 다른 편집자
  const r2 = await collabEdit('tmod', area.D, (d) => transactAtomic(d, (w) => addEntity(w, ent(E2, '보관우회2', `${TAG}_D2`))));
  expect.soft({ readOnly: r2.readOnly, acked: r2.acked }, 'tmod 다시 접속').toEqual({ readOnly: true, acked: 0 });
  const r3 = await collabEdit('tmulti', area.D, (d) => transactAtomic(d, (w) => addEntity(w, ent(`ed3-${TAG}`, '보관우회3', `${TAG}_D3`))));
  expect.soft({ readOnly: r3.readOnly, acked: r3.acked }, 'tmulti').toEqual({ readOnly: true, acked: 0 });
  // 범위 밖 RQMS 보관 영역은 접속부터 막힘
  const rq = await collabEdit('tmod', area.RD, () => undefined);
  expect.soft(rq.denied, 'tmod → RQMS 보관 영역 공동 편집 접속 거부').not.toBeNull();
  // 서버 작업본에 보낸 엔터티 없음 · 원래 엔터티 그대로
  const ents = await entsOf(area.D);
  expect(Object.keys(ents)).toContain(ED);
  expect(Object.keys(ents)).not.toContain(E1);
  expect(Object.keys(ents)).not.toContain(E2);
  expect(Object.keys(ents)).not.toContain(`ed3-${TAG}`);
  // 대조: 되살리면 같은 계정의 같은 쓰기가 저장된다(readOnly가 보관 상태에서 온 것) → 다시 삭제
  const d0 = await areaOf(area.D);
  expect((await (await as('tadm')).post(`/api/v1/areas/${area.D}/revive`, { headers: { 'If-Match': String(d0.rev), ...key() }, data: {} })).status(), '되살리기(Admin)').toBe(200);
  const r4 = await collabEdit('tmod', area.D, (d) => transactAtomic(d, (w) => addEntity(w, ent(E1, '되살린뒤', `${TAG}_D1`))));
  expect({ readOnly: r4.readOnly, acked: r4.acked > 0 }, '되살린 뒤 tmod 저장').toEqual({ readOnly: false, acked: true });
  expect((await cleanup(area.D, 'delete')).status(), '다시 삭제').toBe(200);
});

test('Admin만 되살리기 · 영구 삭제 — 허용 역할(tadm)은 되살리기 200 · 다시 삭제 · 영구 삭제 200(되돌릴 수 없음 확인 없으면 400) · 끝난 영역은 모두 404', async () => {
  const adm = await as('tadm');
  const k0 = await areaOf(area.K);
  expect((await cleanup(area.K, 'delete')).status(), 'K 삭제').toBe(200);
  const k1 = await areaOf(area.K);
  expect(k1.lifeState).toBe('deleted');
  const noConfirm = await err(await adm.post(`/api/v1/areas/${area.K}/purge`, { headers: { 'If-Match': String(k1.rev), ...key() }, data: { confirm: false } }));
  expect.soft(noConfirm.status, `확인 없이 영구 삭제 — ${noConfirm.text}`).toBe(400);
  expect((await adm.post(`/api/v1/areas/${area.K}/purge`, { headers: { 'If-Match': String(k1.rev), ...key() }, data: { confirm: true } })).status(), '영구 삭제').toBe(200);
  expect(k1.rev).toBeGreaterThan(k0.rev);
  // 끝난 영역 = 없는 영역(범위 안 기관 전체 조회는 404, 담당 시스템 범위 계정은 403 FORBIDDEN_SCOPE — lookupDenyCode)
  expect.soft((await (await as('tadm')).get(`/api/v1/areas/${area.K}`)).status(), 'tadm 영구 삭제한 영역').toBe(404);
  for (const who of ['tadm', 'tmod', 'tmodin', 'taud']) {
    const c = await as(who);
    expect.soft(pick(await err(await c.get(`/api/v1/areas/${area.K}`))), `${who} 영구 삭제한 영역 = 없는 영역`).toEqual(pick(await err(await c.get(`/api/v1/areas/${randomUUID()}`))));
  }
  const g = await adm.get('/api/v1/systems/ERP/areas/archive');
  expect(await g.text()).not.toContain(N.K);
});

test('시스템 정리(settings) — Admin 아닌 계정은 맞는 If-Match로도 사용 중지 · 다시 사용 · 삭제 · 되살리기 · 영구 삭제 · 예약 코드 해제 403 · 시스템 그대로', async () => {
  const adm = await as('tadm');
  const S = { live: `S${TAG}`, off: `T${TAG}`, del: `U${TAG}` };
  for (const code of Object.values(S)) await ensureSystem(adm, code, `시스템${code}`);
  type Row = { system: { code: string; rev: number }; state: string };
  const rows = async () => (await ok<{ items: Row[] }>(await adm.get('/api/v1/system-admin/systems'), '시스템 관리')).items.filter((x) => Object.values(S).includes(x.system.code));
  const revOf = async (code: string) => String((await rows()).find((x) => x.system.code === code)!.system.rev);
  for (const [code, act] of [[S.off, 'stop'], [S.del, 'delete']] as const) {
    expect((await adm.post(`/api/v1/systems/${code}/${act}`, { headers: { 'If-Match': await revOf(code), ...key() }, data: {} })).status(), `${code} ${act}`).toBe(200);
  }
  const before = await rows();
  for (const who of ['tda', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tbiz', 'tmulti']) {
    const c = await as(who);
    for (const [code, act, body] of [[S.live, 'stop', {}], [S.off, 'resume', {}], [S.live, 'delete', {}], [S.del, 'restore', {}], [S.del, 'purge', { confirm: true }]] as const) {
      expect.soft(pick(await err(await c.post(`/api/v1/systems/${code}/${act}`, { headers: { 'If-Match': await revOf(code), ...key() }, data: body }))), `${who} 시스템 ${act}`).toEqual({ status: 403, code: 'FORBIDDEN' });
    }
    expect.soft(pick(await err(await c.delete(`/api/v1/system-codes/reserved/${S.del}`, { headers: key() }))), `${who} 예약 코드 해제`).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect.soft(pick(await err(await c.get('/api/v1/system-admin/systems'))), `${who} 시스템 관리 목록`).toEqual({ status: 403, code: 'FORBIDDEN' });
  }
  expect(await rows()).toEqual(before);
  // 보관 기간 지난 시스템 정리 응답 — settings 없는 호출자에게 세부 없음(D-123 ⑤)
  for (const who of ['tmod', 'tview']) {
    const r = await (await as(who)).post('/api/v1/systems/purge-expired', { headers: key(), data: {} });
    expect.soft(r.status(), `${who} 시스템 자동 영구 삭제`).toBeLessThan(300);
    if (r.ok()) expect.soft(((await r.json()) as { purged: unknown[] }).purged, `${who} 지운 시스템 세부 없음`).toEqual([]);
  }
});

test('자동 영구 삭제 — 감사 한 사람 system(405) · 감사 조회 권한 없는 역할은 감사 행을 못 읽음 · 다른 시스템 담당은 그 시스템 행을 못 읽음 · 응답 세부는 area.manage만', async () => {
  const XE = `만료E ${TAG}`;
  const XR = `만료R ${TAG}`;
  const adm = await as('tadm');
  const xe = (await ok<{ id: string }>(await adm.post('/api/v1/systems/ERP/areas', { headers: key(), data: { name: XE } }), 'XE')).id;
  const xr = (await ok<{ id: string }>(await adm.post('/api/v1/systems/RQMS/areas', { headers: key(), data: { name: XR } }), 'XR')).id;
  await withHoldApi(async (api) => {
    for (const id of [xe, xr]) {
      const rev = ((await (await api.get(`/api/v1/areas/${id}`)).json()) as { rev: number }).rev;
      const r = await api.post(`/api/v1/areas/${id}/cleanup`, { headers: { 'If-Match': String(rev) }, data: { kind: 'delete', why: '' } });
      expect(r.status(), `만료 영역 삭제 — ${await r.text()}`).toBe(200);
    }
  });
  // 범위 밖 시스템의 자동 영구 삭제는 못 부른다 · 범위 안은 누가 열든 돈다(세부는 area.manage만)
  expect.soft(pick(await err(await (await as('tmod')).post('/api/v1/systems/RQMS/areas/purge-expired', { headers: key(), data: {} }))), 'tmod → RQMS').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
  for (const [who, code, id] of [['tmod', 'ERP', xe], [RQM, 'RQMS', xr]] as const) {
    const r = await (await as(who)).post(`/api/v1/systems/${code}/areas/purge-expired`, { headers: key(), data: {} });
    const raw = await r.text();
    expect(r.status(), `${who} ${code} 자동 영구 삭제 — ${raw}`).toBeLessThan(300);
    const j = JSON.parse(raw) as { purged: unknown[]; count: number };
    expect.soft(j.purged, `${who} 응답 세부 없음`).toEqual([]);
    expect.soft(j.count, `${who} 지운 수`).toBeGreaterThanOrEqual(1);
    expect.soft(raw, `${who} 응답에 영역 이름 없음`).not.toMatch(new RegExp(`만료[ER] ${TAG}`));
    expect((await adm.get(`/api/v1/areas/${id}`)).status(), `${code} 만료 영역 영구 삭제됨`).toBe(404);
  }
  // 권한 있는 쪽: Admin 감사 — 두 행 모두 한 사람 system
  const all = await auditsAs('tadm', TAG);
  for (const n of [XE, XR]) {
    const rows = all.items.filter((e) => e.act === AREA_LIFE_AUDIT.auto_purge && e.target.includes(n));
    expect(rows, `Admin 감사 — ${n} 자동 영구 삭제 한 행`).toHaveLength(1);
    expect(rows[0]!.actor, `${n} 한 사람`).toEqual({ id: 'system', name: '시스템' });
  }
  // 감사 조회 권한 없음 → 403, 다른 시스템 담당 → 그 시스템 행 없음, 감리 → 기관 관리 기록(영역 정리) 없음
  for (const who of ['tmod', 'tmodin', 'tview', 'tbiz', RQM]) {
    const r = await auditsAs(who, TAG);
    expect.soft(r.status, `${who} 감사 조회`).toBe(403);
    expect.soft(r.raw, `${who} 거부 본문에 영역 이름 없음`).not.toMatch(new RegExp(`만료[ER] ${TAG}`));
  }
  // 15-rbac 50줄: audit.view 범위 — DA · 기관 담당자 · Admin = 전체, 감리 = 조회 범위 + 기관 관리 기록 제외(영역 정리 감사는 kind admin)
  for (const who of ['tda', 'tda2', 'town']) {
    const r = await auditsAs(who, TAG);
    expect.soft(r.status, `${who} 감사 조회`).toBe(200);
    for (const n of [XE, XR]) expect.soft(r.items.some((e) => e.act === AREA_LIFE_AUDIT.auto_purge && e.target.includes(n) && e.actor.id === 'system'), `${who}(감사 범위 전체) — ${n} 자동 영구 삭제 행`).toBe(true);
  }
  const aud = await auditsAs('taud', TAG);
  expect.soft(aud.status, 'taud 감사 조회').toBe(200);
  for (const n of [XE, XR]) expect.soft(aud.raw, `taud(감리 — 기관 관리 기록 제외) 감사에 ${n} 없음`).not.toContain(n);
  // 계정 id 예약어(F-1880): 'system'을 사람 계정 id로 쓸 수 있으면 그 사람의 ‘내 기록’에 자동 영구 삭제 행이 섞인다
  const sys = await adm.post('/api/v1/users', { headers: key(), data: { id: 'system', name: '사람시스템', company: '시험 기관', org: '정보화팀', phone: '02-555-0307', mail: 'system@example.com', kind: 'in', roles: ['modeler'], systems: ['ERP'] } });
  note({ type: 'F-1880 확인', description: `Admin이 계정 id 'system' 등록 → ${sys.status()} ${(await sys.text()).slice(0, 160)}` });
});

test('운영 상태(SC-OPS) — 상태 · 알림 · 확인은 Admin만(그 밖 403 · 본문에 값 없음), Admin 응답 · 공개 준비 확인에 비밀 값 · DB 주소가 없음', async () => {
  const env = Object.fromEntries(readFileSync(resolve(ROOT, '.env'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  const secrets = Object.entries({ ...env, ...process.env })
    .filter(([k, v]) => /PASSWORD|SECRET|TOKEN|PRIVATE|_KEY$|^DATABASE_URL$|DB_URL/.test(k) && typeof v === 'string' && v.length >= 8)
    .map(([k, v]) => [k, v as string] as const);
  expect(secrets.length, '비교할 비밀 값(.env)').toBeGreaterThan(0);
  const dbUrl = new URL(env.DATABASE_URL!);
  const inner = [`${dbUrl.hostname}:${dbUrl.port}`, dbUrl.pathname.slice(1), decodeURIComponent(dbUrl.password)].filter((x) => x.length > 3);
  for (const who of ['tda', 'tmod', 'town', 'taud', 'tview', 'tbiz', 'tmulti']) {
    const c = await as(who);
    for (const [what, p] of [['상태', c.get('/api/v1/ops/status')], ['알림', c.get('/api/v1/ops/alerts?state=resolved')], ['확인', c.post(`/api/v1/ops/alerts/${randomUUID()}/ack`, { headers: { 'If-Match': '1', ...key() } })]] as const) {
      const e = await err(await p);
      expect.soft(pick(e), `${who} 운영 ${what}`).toEqual({ status: 403, code: 'FORBIDDEN' });
      expect.soft(e.text, `${who} 운영 ${what} 거부 본문에 상태 값 없음`).not.toMatch(/"(services|cards|alerts|backup)"/);
    }
  }
  const adm = await as('tadm');
  const bodies: Array<[string, string]> = [];
  for (const path of ['/api/v1/ops/status', '/api/v1/ops/alerts', '/api/v1/ops/alerts?state=resolved']) {
    const r = await adm.get(path);
    expect(r.status(), `Admin ${path}`).toBe(200);
    bodies.push([`Admin ${path}`, await r.text()]);
  }
  const anon = await request.newContext({ baseURL: base() });
  try {
    for (const path of ['/readyz', '/healthz', '/api/v1/ops/status']) {
      const r = await anon.get(path);
      bodies.push([`세션 없이 ${path}(${r.status()})`, await r.text()]);
      if (path.startsWith('/api')) expect.soft(r.status(), '세션 없이 운영 상태').toBe(401);
    }
  } finally {
    await anon.dispose();
  }
  for (const [what, raw] of bodies) {
    for (const [k, v] of secrets) expect.soft(raw.includes(v), `${what} — ${k} 값이 새지 않음`).toBe(false);
    for (const v of inner) expect.soft(raw.includes(v), `${what} — DB 주소 · 이름 · 비밀번호(${v.slice(0, 3)}…) 없음`).toBe(false);
    expect.soft(raw, `${what} — 접속 문자열 없음`).not.toMatch(/postgres(ql)?:\/\//);
    expect.soft(raw, `${what} — 테스트 비밀번호 없음`).not.toContain(testPassword());
  }
});

test('참조 서명 · 용어 연결(302b ~ 302d) — model.edit 없는 계정(taud · tview · tda · tadm)은 공동 편집으로 sig · term을 못 바꾸고, 범위 밖 시스템 영역은 접속부터 막힘 · 표준화 적용 API 403', async () => {
  const at = `${EA}-a2`;
  // 권한 있는 쪽 먼저: 담당 모델러가 용어 · 서명 연결 → 저장
  const own = await collabEdit('tmod', area.L, (d) => {
    setAttrStd(d, EA, at, { term: `term-${TAG}`, sig: SIG(`h-${TAG}`) });
    setEntityStd(d, EA, { term: `eterm-${TAG}`, sig: SIG(`eh-${TAG}`) });
  });
  expect(own, '담당 모델러 서명 저장').toMatchObject({ rejects: 0, readOnly: false });
  expect(own.acked).toBeGreaterThan(0);
  const read = async () => {
    const e = (await entsOf(area.L))[EA];
    const a = attrIn(e, at);
    return { term: a?.term, sig: a?.sig, eterm: e?.term, esig: e?.sig };
  };
  const want = await read();
  expect(want).toMatchObject({ term: `term-${TAG}`, sig: { h: `h-${TAG}` }, eterm: `eterm-${TAG}`, esig: { h: `eh-${TAG}` } });
  for (const who of ['taud', 'tview', 'tda', 'tadm', 'town']) {
    const r = await collabEdit(who, area.L, (d) => {
      setAttrStd(d, EA, at, { term: `bad-${who}`, sig: SIG(`bad-${who}`) });
      setEntityStd(d, EA, { term: `ebad-${who}`, sig: SIG(`ebad-${who}`) });
    });
    expect.soft(r.denied !== null || r.readOnly === true, `${who} 읽기 전용 또는 접속 거부(${JSON.stringify(r)})`).toBe(true);
    expect.soft(r.acked, `${who} 저장 ACK 없음`).toBe(0);
  }
  // 범위 밖: ERP 모델러가 RQMS 영역 문서 — 접속 거부 또는 읽기 전용
  const rq = await collabEdit('tmod', area.RL, () => undefined);
  expect.soft(rq.denied !== null || rq.readOnly === true, `tmod → RQMS 영역(${JSON.stringify(rq)})`).toBe(true);
  expect(await read(), '서명 · 용어 그대로').toEqual(want);
  // 표준화 일괄 적용(서명을 API가 계산해 싣는 경로)도 model.edit 가드
  const ver = await verOf(area.L);
  for (const who of ['taud', 'tview', 'tda', 'tadm']) {
    expect.soft(pick(await err(await (await as(who)).post(`/api/v1/areas/${area.L}/versions/${ver}/std-align/apply`, { headers: key(), data: {} }))), `${who} 표준화 적용`).toEqual({ status: 403, code: 'FORBIDDEN' });
  }
  const rv = await verOf(area.RL);
  expect.soft(pick(await err(await (await as('tmod')).post(`/api/v1/areas/${area.RL}/versions/${rv}/std-align/apply`, { headers: key(), data: {} }))), 'tmod → RQMS 표준화 적용').toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
});

test('새는 곳 — 보관함 · 모델 버전 목록 · 영역 조회의 범위 밖 응답과 담당 시스템 응답에 다른 시스템 영역 이름 · id가 없음(담당 범위 계정 tmod · taud → RQMS)', async () => {
  const adm = await as('tadm');
  // 권한 있는 쪽: Admin 보관함에 RD · D가 있음
  expect(await (await adm.get('/api/v1/systems/RQMS/areas/archive')).text()).toContain(N.RD);
  expect(await (await adm.get('/api/v1/systems/ERP/areas/archive')).text()).toContain(N.D);
  // 기준표 model.view: 담당 시스템 범위 계정 = tmod · taud(ERP), 준비에서 만든 RQM(RQMS). tda · town · tbiz · tmodin은 기관 전체 조회(p6-matrix가 RQMS 200을 본다)
  const cases = [
    { who: 'tmod', home: 'ERP', other: 'RQMS', hide: [N.RD, N.RL, area.RD, area.RL], probe: [area.RD, area.RL] },
    { who: 'taud', home: 'ERP', other: 'RQMS', hide: [N.RD, N.RL, area.RD, area.RL], probe: [area.RD, area.RL] },
  ];
  // RQM(내부 모델러 — makeUser kind in)은 tmodin처럼 조회 범위가 기관 전체라 ERP를 볼 수 있다(규칙대로) — 여기서는 담당 범위 계정만 본다
  for (const k of cases) {
    const c = await as(k.who);
    for (const path of [`/api/v1/systems/${k.home}/areas/archive`, `/api/v1/systems/${k.home}/areas`]) {
      const r = await c.get(path);
      expect.soft(r.status(), `${k.who} ${path}`).toBe(200);
      const raw = await r.text();
      for (const h of k.hide) expect.soft(raw, `${k.who} ${path}에 ${k.other} 영역 이름 · id 없음`).not.toContain(h);
    }
    const ar = await err(await c.get(`/api/v1/systems/${k.other}/areas/archive`));
    expect.soft(pick(ar), `${k.who} ${k.other} 보관함`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
    for (const h of k.hide) expect.soft(ar.text, `${k.who} ${k.other} 보관함 거부 본문`).not.toContain(h);
    for (const id of k.probe) {
      for (const path of [`/api/v1/areas/${id}`, `/api/v1/areas/${id}/versions`]) {
        const e = await err(await c.get(path));
        expect.soft(pick(e), `${k.who} ${path}`).toEqual({ status: 403, code: 'FORBIDDEN_SCOPE' });
        expect.soft(pick(e), `${k.who} ${path} = 없는 영역과 같은 응답`).toEqual(pick(await err(await c.get(path.replace(id, randomUUID())))));
        for (const h of k.hide) expect.soft(e.text, `${k.who} ${path} 거부 본문`).not.toContain(h);
      }
    }
  }
});

// 순차 실행이라 실패한 시험 뒤는 돌지 않는다 — 기본 설정에서 실패하는 [발견]은 맨 끝 한 시험에 soft 단언으로 모아 모두 판정되게 한다.
test('[발견 P6A-1 · P6A-2] 정리된 영역의 공동 편집 쓰기 — ① 접속 중에 삭제(30일 보관)된 영역: 열려 있던 편집 연결의 다음 쓰기가 저장되지 않음(BH-model-035 area_retired · F-1837) ② 사용 중지 영역(조회 전용 — domain areaOpenNotice off): 담당 모델러의 쓰기가 저장되지 않음', async () => {
  // ① 삭제 전에 연 편집 연결
  const { client, denied } = await CollabClient.tryOpen({ url: collab!.url, name: `model:${area.W}:${await verOf(area.W)}`, sid: await sidFor('tmod') });
  expect(denied).toBeNull();
  const EW2 = `ew2-${TAG}`;
  let after1 = { ack: 0, reject: 0, readOnly: null as boolean | null };
  try {
    expect(client.readOnly, '삭제 전 편집 가능').toBe(false);
    expect((await cleanup(area.W, 'delete')).status(), 'W 삭제(접속 중)').toBe(200);
    const before = client.acked;
    transactAtomic(client.doc, (w) => addEntity(w, ent(EW2, '접속중삭제', `${TAG}_W2`)));
    await waitUntil(() => client.acked > before || client.of('reject').length > 0 || client.readOnly === true, 8_000, '삭제 뒤 쓰기 판정').catch(() => undefined);
    after1 = { ack: client.acked - before, reject: client.of('reject').length, readOnly: client.readOnly };
    note({ type: 'P6A-1 접속 중 삭제', description: JSON.stringify(after1) });
  } finally {
    client.destroy();
  }
  const w = Object.keys(await entsOf(area.W));
  expect(w, '원래 엔터티').toContain(EW);
  expect.soft(after1.ack, 'P6A-1 삭제 뒤 쓰기 ACK 없음').toBe(0);
  expect.soft(w, 'P6A-1 삭제 뒤 보낸 엔터티가 서버 작업본에 없음').not.toContain(EW2);
  expect((await areaOf(area.W)).lifeState, 'W는 삭제 상태').toBe('deleted');
  // ② 사용 중지 영역 — 새 접속
  const EO = `eo-${TAG}`;
  const r = await collabEdit('tmod', area.O, (d) => transactAtomic(d, (x) => addEntity(x, ent(EO, '중지우회', `${TAG}_O`))));
  note({ type: 'P6A-2 사용 중지 영역 공동 편집', description: JSON.stringify(r) });
  expect.soft(r.readOnly, 'P6A-2 사용 중지 영역 readOnly').toBe(true);
  expect.soft(r.acked, 'P6A-2 사용 중지 영역 저장 ACK 없음').toBe(0);
  expect.soft(Object.keys(await entsOf(area.O)), 'P6A-2 사용 중지 영역에 보낸 엔터티 없음').not.toContain(EO);
  expect((await areaOf(area.O)).lifeState, 'O는 사용 중지 상태').toBe('off');
});
