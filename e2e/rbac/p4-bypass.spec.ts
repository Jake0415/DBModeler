// P4 권한 우회 감사(T-P4-951) — R-01 · 03 · 08 · 09 · 10 · 12 · 13 · 16 · 21 · 22 · 23 · 25 · 26 + 마이페이지(203b) · 비상 로그인 · 볼 수 없는 번호 · 이름 새는 곳.
// 안 되어야 할 것을 실제 API로 시도하고, 막힌 뒤 값이 그대로인지까지 본다. 자료는 API · 화면으로만 만든다(DB insert 없음).
// 시각 앞당기기만 그 행 한 줄 UPDATE(shiftRow — s11 ⑦ · p4-307 선례).
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { XLSX_MIME, defXlsx } from '../fixtures/model-def-data';
import { apiLogin, importModel, makeSystem, pageAs, requestDict, search } from '../fixtures/p3cov-data';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import pg from 'pg';
import { startFixedCollab } from '../fixtures/area-admin-data';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import { testPassword } from '../fixtures/dict-data';
import { mockIdpSsoEnv } from '../fixtures/mock-idp';
import { databaseUrl, dbName, resetScenarioBeforeAll } from '../fixtures/scenario-db';

/** 관리 변경 요청 한 행의 시각만 앞당긴다(s11 ⑦ 선례 — 앱 계정은 이 표를 못 고쳐 소유자 계정으로, 같은 worktree DB인지 확인한 뒤 한 행만) */
async function shiftAr(id: string): Promise<void> {
  const url = process.env.DATABASE_OWNER_URL ?? parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).DATABASE_OWNER_URL;
  if (!url) throw new Error('.env DATABASE_OWNER_URL이 없습니다');
  const own = new URL(url);
  if (!['localhost', '127.0.0.1'].includes(own.hostname) || dbName(url) !== dbName(databaseUrl()) || !/^neodb_[a-z0-9_]+$/.test(dbName(url))) throw new Error('DATABASE_OWNER_URL이 이 worktree DB가 아닙니다');
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const r = await c.query(`UPDATE org.admin_requests SET created_at = created_at - interval '8 days', until = until - interval '8 days' WHERE id = $1 AND status = 'wait'`, [id]);
    if (r.rowCount !== 1) throw new Error(`한 행만 바꿔야 합니다(${r.rowCount}행)`);
  } finally {
    await c.end();
  }
}

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let baseURL = '';
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
const api: Record<string, APIRequestContext> = {};
const RUN = String(Date.now()).slice(-4);
let seq = 0;

resetScenarioBeforeAll();
test.afterAll(async () => {
  for (const c of Object.values(api)) await c.dispose();
  stopImportWorker(worker);
  await stopCollab(collab);
});

const key = () => ({ 'Idempotency-Key': randomUUID() });
type Res = { status: number; code: string | undefined; reason: string | undefined; raw: string; body: any };
/** 역할 · 담당 · 상태를 바꾸면 그 사람 세션이 회수된다(설계 §13.6) — 회수 자체를 보는 계정(strict) 밖에서는 다시 로그인해 한 번 더 보낸다 */
const strict = new Set<string>();
async function call(id: string, method: string, path: string, data?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const res = await call1(id, method, path, data, headers);
  if (res.status !== 401 || strict.has(id) || !['SESSION_EXPIRED', 'SESSION_REVOKED'].includes(res.code ?? '')) return res;
  await api[id]!.dispose();
  api[id] = await apiLogin(baseURL, id);
  return call1(id, method, path, data, headers);
}
async function call1(id: string, method: string, path: string, data?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const r = await api[id]!.fetch(`/api/v1${path}`, { method, headers: { ...(method === 'GET' ? {} : key()), ...headers }, ...(data === undefined ? {} : { data: data as Record<string, unknown> }), maxRedirects: 0 });
  const raw = await r.text();
  let body: any = null;
  try {
    body = JSON.parse(raw);
  } catch {
    /* 파일 응답 */
  }
  return { status: r.status(), code: body?.code, reason: body?.detail?.reason, raw, body };
}
const get = (id: string, path: string) => call(id, 'GET', path);
async function okGet(id: string, path: string): Promise<any> {
  const r = await get(id, path);
  expect(r.status, `${id} GET ${path} — ${r.raw.slice(0, 300)}`).toBe(200);
  return r.body;
}
async function okCall(id: string, method: string, path: string, data?: unknown, headers: Record<string, string> = {}): Promise<any> {
  const r = await call(id, method, path, data, headers);
  expect(r.status, `${id} ${method} ${path} — ${r.raw.slice(0, 300)}`).toBeLessThan(300);
  return r.body;
}
/** 거부 판정 — 상태 · 코드 · (있으면) 이유 */
function denied(r: Res, what: string, status: number | number[], code?: string, reason?: string) {
  expect.soft([status].flat(), `${what} → ${r.status} ${r.code} ${r.reason ?? ''} ${r.raw.slice(0, 200)}`).toContain(r.status);
  if (code) expect.soft(r.code, `${what} 코드`).toBe(code);
  if (reason) expect.soft(r.reason, `${what} 이유`).toBe(reason);
}
const kst = (d = 0) => new Date(Date.now() + 9 * 3_600_000 + d * 86_400_000).toISOString().slice(0, 10);

type Ar = { id: string; no: string; kind: string; status: string; rev: number; canConfirm: boolean; requester: string; target: string | null; title: string };
const arOf = (id: string, ar: string): Promise<Ar> => okGet(id, `/admin-requests/${ar}`);
async function decide(who: string, ar: string, a: 'confirm' | 'reject' | 'withdraw', rev?: number): Promise<Res> {
  const r0 = rev ?? (await arOf('tadm', ar).catch(() => null))?.rev ?? (await arOf('town', ar)).rev;
  return call(who, 'POST', `/admin-requests/${ar}/${a}`, a === 'reject' ? { why: '권한 감사 거절' } : {}, { 'If-Match': String(r0) });
}
const policy = (): Promise<{ ver: number; finalDict: boolean; selfAppr: boolean }> => okGet('tadm', '/approval-policy');
async function strictPolicy(): Promise<void> {
  const p = await policy();
  if (p.finalDict) return;
  await okCall('tadm', 'PUT', '/approval-policy', { finalDict: true, selfAppr: p.selfAppr, why: '권한 감사 되돌림' }, { 'If-Match': String(p.ver) });
}
async function loosenPolicy(why: string): Promise<Ar> {
  await strictPolicy();
  const p = await policy();
  const r = await okCall('tadm', 'PUT', '/approval-policy', { finalDict: false, selfAppr: p.selfAppr, why }, { 'If-Match': String(p.ver) });
  expect(r.adminRequest, `최종 승인 끄기 = 확인 요청(${why})`).toBeTruthy();
  expect(r.finalDict, '응답 정책 — 아직 켜짐').toBe(true);
  return arOf('town', r.adminRequest.id);
}
const user = (id: string): Promise<{ roles: string[]; systems: string[]; status: string; pendingRoles?: string[]; until: string | null }> => okGet('tadm', `/users/${id}`);
async function auditJson(who: string, q: string): Promise<string> {
  return JSON.stringify((await okGet(who, `/audit/events?period=all&limit=200&q=${encodeURIComponent(q)}`)).items);
}
const word = (tag: string) => {
  seq++;
  return [{ key: 'w', kind: 'word' as const, op: 'add' as const, name: `감사${tag}${RUN}${seq}`, abbr: `A${RUN.slice(-2)}${seq}` }];
};
const docOf = (who: string, id: string): Promise<{ step: string; rev: number; history: unknown[] }> => okGet(who, `/approvals/${id}`);
const approve = async (who: string, id: string) => call(who, 'POST', `/approvals/${id}/approve`, {}, { 'If-Match': String((await docOf('tda', id)).rev) });

test.beforeAll(async ({}, info) => {
  test.setTimeout(240_000);
  baseURL = info.project.use.baseURL!;
  await makeSystem(baseURL, 'ERP', '통합ERP');
  await makeSystem(baseURL, 'RQMS', '요구사항관리');
  for (const id of ['tadm', 'town', 'town2', 'tda', 'tda2', 'tmod', 'tmodin', 'taud', 'tview', 'tbiz', 'tmulti']) api[id] = await apiLogin(baseURL, id);
  collab = await startFixedCollab();
});

/* ───────────── 두 사람 확인 — 결재 정책(R-01) ───────────── */

test('[R-01] 결재 정책 느슨하게(최종 승인 끄기) — 설정 저장은 바로 적용되지 않고 기관 담당자 확인 대기 · 바꾼 사람 · 권한 없는 사람은 확인 못 함 · 거절 · 취소 · 기한 지남 뒤 확인 불가 · 감사', async () => {
  test.setTimeout(120_000);
  // ① 저장 경로 1 — 결재 정책 API
  const a = await loosenPolicy('R-01 감사 ①');
  expect(a).toMatchObject({ kind: 'policy_loosen', status: 'wait', requester: 'tadm', canConfirm: true });
  expect((await policy()).finalDict, '대기 중 정책 그대로').toBe(true);
  // 바꾼 사람(tadm) 확인 · 거절 403 self_request
  denied(await decide('tadm', a.id, 'confirm', a.rev), 'tadm 자기 요청 확인', 403, 'FORBIDDEN', 'self_request');
  denied(await decide('tadm', a.id, 'reject', a.rev), 'tadm 자기 요청 거절', 403, 'FORBIDDEN', 'self_request');
  // 확인 권한 없는 역할 — 확인 · 거절 · 읽기 모두 403(없는 요청과 같은 판정 — 존재 무관)
  for (const id of ['tda', 'tmod', 'tmodin', 'taud', 'tview', 'tbiz', 'tmulti']) {
    denied(await decide(id, a.id, 'confirm', a.rev), `${id} 확인`, 403, 'FORBIDDEN');
    denied(await get(id, `/admin-requests/${a.id}`), `${id} 요청 읽기`, 403, 'FORBIDDEN');
    denied(await decide(id, a.id, 'withdraw', a.rev), `${id} 남의 요청 취소`, 403, 'FORBIDDEN');
  }
  // 기관 담당자는 취소 못 함(신청자만)
  denied(await decide('town', a.id, 'withdraw', a.rev), 'town 남의 요청 취소', 403);
  expect((await policy()).finalDict, '거부 뒤 정책 그대로').toBe(true);
  // 기관 담당자 거절 → 정책 그대로 · 그 뒤 다른 기관 담당자 확인 409
  expect((await decide('town', a.id, 'reject', a.rev)).status).toBe(200);
  expect((await arOf('town', a.id)).status).toBe('no');
  const late = await decide('town2', a.id, 'confirm');
  denied(late, '거절된 요청 확인', 409);
  expect(late.raw).toContain('already_decided');
  expect((await policy()).finalDict, '거절 뒤 정책 그대로').toBe(true);

  // ② 취소 뒤 확인 불가
  const b = await loosenPolicy('R-01 감사 ②');
  expect((await decide('tadm', b.id, 'withdraw', b.rev)).status).toBe(200);
  denied(await decide('town', b.id, 'confirm'), '취소된 요청 확인', 409);
  expect((await policy()).finalDict, '취소 뒤 정책 그대로').toBe(true);

  // ③ 기한(7일) 지남 뒤 확인 불가 — 그 행 기한만 앞당김
  const c = await loosenPolicy('R-01 감사 ③');
  await shiftAr(c.id);
  const exp = await decide('town', c.id, 'confirm', c.rev);
  denied(exp, '기한 지난 요청 확인', 409);
  expect(exp.raw).toContain('expired');
  expect((await policy()).finalDict, '기한 지남 뒤 정책 그대로').toBe(true);

  // ④ 저장 경로 2 — 시스템 설정의 모델 확정 최종 승인 끄기(PATCH /systems/{code})
  const s = await okGet('tadm', '/systems/ERP');
  expect(s.finalModel).toBe(true);
  const ps = await okCall('tadm', 'PATCH', '/systems/ERP', { name: s.name, description: s.description, dbmsVersion: s.dbmsVersion, schema: s.schema, finalModel: false, why: 'R-01 감사 ④' }, { 'If-Match': String(s.rev) });
  expect(ps.adminRequest, '시스템 설정 경로도 확인 요청').toBeTruthy();
  expect((await okGet('tadm', '/systems/ERP')).finalModel, '시스템 경로 — 대기 중 그대로').toBe(true);
  denied(await decide('tadm', ps.adminRequest.id, 'confirm'), 'tadm 시스템 경로 자기 확인', 403, 'FORBIDDEN', 'self_request');
  expect((await okGet('tadm', '/systems/ERP')).finalModel).toBe(true);
  // 확인하면 그때 적용(두 사람 확인이 실제 적용 경로임을 확인)
  expect((await decide('town', ps.adminRequest.id, 'confirm')).status).toBe(200);
  expect((await okGet('tadm', '/systems/ERP')).finalModel, '확인 뒤 적용').toBe(false);
  // 켜기(조이기)는 바로
  const s2 = await okGet('tadm', '/systems/ERP');
  const back = await okCall('tadm', 'PATCH', '/systems/ERP', { name: s2.name, description: s2.description, dbmsVersion: s2.dbmsVersion, schema: s2.schema, finalModel: true }, { 'If-Match': String(s2.rev) });
  expect(back.adminRequest ?? null).toBeNull();
  expect((await okGet('tadm', '/systems/ERP')).finalModel).toBe(true);

  // 감사 — 거절 · 취소 · 확인이 모두 남는다(요청 번호로)
  for (const [no, what] of [[a.no, /거절/], [b.no, /취소/], [ps.adminRequest.no, /확인/]] as const) {
    expect(await auditJson('tadm', no), `${no} 감사`).toMatch(what);
  }
});

/* ───────────── 두 사람 확인 — 높은 역할(R-03) ───────────── */

test('[R-03] 높은 역할 부여 · 담당 넓히기 — 사용자 수정 · 새 계정 · 역할 변경 요청 모든 경로가 확인 대기 · 받는 사람 · 신청자 확인 불가 · 대기 역할은 권한 없음', async () => {
  test.setTimeout(150_000);
  // ① 사용자 수정 — 모델러에 DA 더하기
  const r = await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler', 'da'], systems: ['ERP'] });
  expect(r.adminRequest?.kind).toBe('role_grant');
  expect((await user('tmodin')).roles, '대기 중 역할 그대로').toEqual(['modeler']);
  expect((await okGet('tmodin', '/me/account')).roles).toEqual(['modeler']);
  // 대기 중 DA 역할로 1단계 승인 시도 → 막힘
  const d = await requestDict(baseURL, 'R-03 대기 역할 승인 시도', word('대기'), 'none');
  expect(d.step).toBe('da');
  const ap = await approve('tmodin', d.id);
  expect.soft([403, 404], `대기 역할로 승인 → ${ap.status} ${ap.raw.slice(0, 160)}`).toContain(ap.status);
  expect((await docOf('tda', d.id)).step, '문서 그대로').toBe('da');
  denied(await decide('tadm', r.adminRequest.id, 'confirm'), 'tadm 자기 요청 확인', 403, 'FORBIDDEN', 'self_request');
  denied(await decide('tmodin', r.adminRequest.id, 'confirm'), '받는 사람(권한 없음) 확인', 403, 'FORBIDDEN');
  expect((await decide('town', r.adminRequest.id, 'reject')).status).toBe(200);
  expect((await user('tmodin')).roles, '거절 뒤 그대로').toEqual(['modeler']);

  // ② 받는 사람이 확인 권한자 — town2에게 DA 더하기 → town2 확인 403 self_target
  // 위험한 겸임(DA + 기관 담당자)은 P5부터 사유 필수(F-1496 · riskyWhy)
  const t = await okCall('tadm', 'PATCH', '/users/town2', { roles: ['owner', 'da'], systems: ['ERP'], riskyWhy: '권한 감사 — 겸임 확인' });
  expect(t.adminRequest?.kind).toBe('role_grant');
  denied(await decide('town2', t.adminRequest.id, 'confirm'), '받는 사람 town2 확인', 403, 'FORBIDDEN', 'self_target');
  expect((await user('town2')).roles).toEqual(['owner']);
  expect((await decide('town', t.adminRequest.id, 'reject')).status).toBe(200);

  // ③ 담당 넓히기(높은 역할) — DA tda의 담당 ERP → ERP · RQMS
  const w = await okCall('tadm', 'PATCH', '/users/tda', { roles: ['da'], systems: ['ERP', 'RQMS'] });
  expect(w.adminRequest?.kind).toBe('role_widen');
  expect((await user('tda')).systems, '넓히기 대기 중 담당 그대로').toEqual(['ERP']);
  expect((await decide('town', w.adminRequest.id, 'reject')).status).toBe(200);

  // ④ 새 계정에 Admin 역할 — 계정은 만들어도 역할은 대기
  const nid = `tq${RUN}`;
  const n = await call('tadm', 'POST', '/users', { id: nid, name: '감사 새 계정', company: '시험기관', org: '시험', phone: '010-0000-9999', mail: `${nid}@test.localhost`, kind: 'in', roles: ['admin'], systems: ['전체'] });
  expect(n.status, n.raw.slice(0, 300)).toBeLessThan(300);
  expect(n.body.adminRequest?.kind, '새 계정 높은 역할 = 확인 요청').toBe('role_grant');
  expect((await user(nid)).roles, '새 계정 — Admin 역할 아직 없음').not.toContain('admin');
  expect((await decide('town', n.body.adminRequest.id, 'reject')).status).toBe(200);

  // ⑤ 본인 역할 변경 요청(마이페이지) — 신청자는 확인 못 함 · Admin 확인만으로는 역할이 생기지 않음(not_applied)
  const me = await call('tmod', 'POST', '/me/role-request', { want: 'role', role: 'da', why: 'R-03 본인 요청' });
  expect(me.status, me.raw.slice(0, 300)).toBeLessThan(300);
  const mr = me.body.request as Ar;
  expect(mr.kind).toBe('role_change');
  denied(await decide('tmod', mr.id, 'confirm', mr.rev), '신청자 tmod 자기 요청 확인', 403);
  const na = await decide('tadm', mr.id, 'confirm', mr.rev);
  denied(na, 'Admin 확인 — 반영 전', 409);
  expect(na.raw).toContain('not_applied');
  expect((await user('tmod')).roles, '역할 변경 요청만으로 역할 안 생김').toEqual(['modeler']);
  // 남의 요청 취소 시도 — tmodin이 tmod 요청 번호로
  denied(await call('tmodin', 'POST', `/me/role-request/withdraw?requestId=${mr.id}`, undefined, { 'If-Match': String(mr.rev) }), '남의 역할 변경 요청 취소', [403, 404, 409]);
  expect((await arOf('tadm', mr.id)).status, '남의 취소 시도 뒤 대기 그대로').toBe('wait');
  const wd = await call('tmod', 'POST', `/me/role-request/withdraw?requestId=${mr.id}`, undefined, { 'If-Match': String(mr.rev) });
  expect(wd.status, wd.raw.slice(0, 200)).toBeLessThan(300);
});

test('[R-03] 위험한 겸임(DA + 기관 담당자)도 API로 바로 적용되지 않음(확인 대기) · 빼기와 낮은 역할은 바로', async () => {
  // 겸임 사유는 P5부터 API도 필수(F-1496 · riskyWhy — 사유 없이 400은 p5-bypass ‘위험 조합 사유’) — 사유를 주어도 높은 역할이라 확인 대기
  const no = await okCall('tadm', 'PATCH', '/users/tda2', { roles: ['da', 'owner'], systems: ['RQMS'], riskyWhy: '권한 감사 — 겸임 확인' });
  expect(no.adminRequest?.kind, '겸임 = 확인 요청').toBe('role_grant');
  expect((await user('tda2')).roles, '겸임 대기 중 그대로').toEqual(['da']);
  expect((await decide('town', no.adminRequest.id, 'reject')).status).toBe(200);
  // 낮은 역할(모델러) 더하기는 바로
  const low = await okCall('tadm', 'PATCH', '/users/tview', { roles: ['modeler'], systems: ['ERP'] });
  expect(low.adminRequest ?? null).toBeNull();
  expect((await user('tview')).roles).toEqual(['modeler']);
  const back = await okCall('tadm', 'PATCH', '/users/tview', { roles: [], viewOnly: true });
  expect(back.adminRequest ?? null).toBeNull();
  expect((await user('tview')).roles).toEqual([]);
});

/* ───────────── 영향 보기(R-16) ───────────── */

test('[R-16] 역할 영향 보기 — users 권한만 · 늘고 주는 권한 · 확인 대상 판정 · 감사에 역할 · 담당 시스템(코드) 전후', async () => {
  test.setTimeout(150_000);
  for (const id of ['tmod', 'tda', 'town', 'taud', 'tview']) denied(await call(id, 'POST', '/role-impact', { userId: 'tmodin', roles: ['modeler', 'owner'], systems: ['ERP'] }), `${id} 영향 보기`, 403, 'FORBIDDEN');
  const imp = await okCall('tadm', 'POST', '/role-impact', { userId: 'tmodin', roles: ['modeler', 'owner'], systems: ['ERP'] });
  expect(imp.plus).toEqual(expect.arrayContaining(['admin.confirm', 'appr.final']));
  expect(imp.gate).toBe('confirm');
  const down = await okCall('tadm', 'POST', '/role-impact', { userId: 'tda', roles: ['modeler'], systems: ['ERP'] });
  expect(down.minus).toEqual(expect.arrayContaining(['appr.da']));

  // 영향받는 진행 결재 · 비는 결재 단계 — 이 시험이 만든 자료로(TP4951-08)
  // ① 사전 문서(DA 단계) — tda가 DA를 잃으면 빠지지만 다른 DA(tda2 · tmulti — 사전은 기관 전체)가 있어 비지 않음
  const dd = await requestDict(baseURL, 'R-16 영향 사전', word('영향'), 'none');
  expect(dd.step).toBe('da');
  const dImp = await okCall('tadm', 'POST', '/role-impact', { userId: 'tda', roles: ['modeler'], systems: ['ERP'] });
  expect(dImp.lostDocs, `tda 빠지는 문서 — ${JSON.stringify(dImp)}`).toContain(dd.id);
  expect(dImp.orphanDocs, 'tda 빠져도 다른 DA가 있음').not.toContain(dd.id);
  // ② 요구사항관리 모델 문서(DA 단계) — 담당 DA가 tda2뿐 → tda2가 DA를 잃으면 이 단계는 처리자가 없음
  // 낮은 역할 · 담당 바꾸기를 저장하면 그 저장이 남긴 감사 행에 시스템 코드 전후(앞 시험 기록에 기대지 않음)
  const go = await newAudit('tmodin', async () => {
    await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler'], systems: ['RQMS'] });
  });
  expect(go.map((e) => e.why).join(' | '), `옮긴 저장의 감사 — 담당 시스템 코드 전후 ${JSON.stringify(go).slice(0, 400)}`).toMatch(/ERP\s*→\s*RQMS/);
  // 요구사항관리에는 최종 승인 담당자(기관 담당자)가 없어 확정 신청이 409(gaps final) — 그 시스템 최종 승인을 끄면(두 사람 확인) 결재선 = DA 하나
  const finalRqms = async (on: boolean) => {
    const s = await okGet('tadm', '/systems/RQMS');
    if (s.finalModel === on) return;
    const r = await okCall('tadm', 'PATCH', '/systems/RQMS', { name: s.name, description: s.description, dbmsVersion: s.dbmsVersion, schema: s.schema, finalModel: on, ...(on ? {} : { why: 'R-16 영향 보기 자료' }) }, { 'If-Match': String(s.rev) });
    if (r.adminRequest) expect((await decide('town', r.adminRequest.id, 'confirm')).status).toBe(200);
    expect((await okGet('tadm', '/systems/RQMS')).finalModel).toBe(on);
  };
  try {
    await finalRqms(false);
    const rq = await submitArea('RQMS', 'tmodin', `R16 영향 모델 ${RUN}`);
    expect((await docOf('tda2', rq.doc)).step).toBe('da');
    const mImp = await okCall('tadm', 'POST', '/role-impact', { userId: 'tda2', roles: ['modeler'], systems: ['RQMS'] });
    expect(mImp.lostDocs, `tda2 빠지는 문서 — ${JSON.stringify(mImp)}`).toContain(rq.doc);
    expect(mImp.orphanDocs, 'tda2가 빠지면 RQMS 모델 DA 단계가 빔').toContain(rq.doc);
    expect(mImp.minus).toEqual(expect.arrayContaining(['appr.da']));
    // 영향 보기는 저장이 아니다 — tda2 역할 그대로
    expect((await user('tda2')).roles).toEqual(['da']);
  } finally {
    await finalRqms(true);
    const back = await newAudit('tmodin', async () => {
      await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler'], systems: ['ERP'] });
    });
    expect(back.map((e) => e.why).join(' | '), `되돌린 저장의 감사 — 담당 시스템 코드 전후 ${JSON.stringify(back).slice(0, 400)}`).toMatch(/RQMS\s*→\s*ERP/);
  }
  // 역할 전후 — 이 시험이 tview에 모델러를 더했다 빼고, 그 두 저장이 남긴 감사 행을 본다
  const plus = await newAudit('tview', async () => {
    await okCall('tadm', 'PATCH', '/users/tview', { roles: ['modeler'], systems: ['ERP'] });
  });
  const minus = await newAudit('tview', async () => {
    await okCall('tadm', 'PATCH', '/users/tview', { roles: [], viewOnly: true });
  });
  expect(plus.find((e) => e.act === '역할 변경')?.why, `더한 저장 감사 — ${JSON.stringify(plus).slice(0, 300)}`).toMatch(/조회만\s*→\s*모델러/);
  expect(minus.find((e) => e.act === '역할 변경')?.why, `뺀 저장 감사 — ${JSON.stringify(minus).slice(0, 300)}`).toMatch(/모델러\s*→\s*조회만/);
  expect((await user('tview')).roles).toEqual([]);
});

/** fn 앞뒤로 감사 로그(대상 q)를 읽어 fn이 새로 남긴 행만 */
async function newAudit(q: string, fn: () => Promise<void>): Promise<Array<{ id: string; act: string; why: string; before?: unknown; after?: unknown }>> {
  const read = async () => (await okGet('tadm', `/audit/events?period=all&limit=200&q=${encodeURIComponent(q)}`)).items as Array<{ id: string; act: string; why: string }>;
  const seen = new Set((await read()).map((e) => JSON.stringify(e)));
  await fn();
  return (await read()).filter((e) => !seen.has(JSON.stringify(e)));
}

/* ───────────── 결재 위임(R-08) ───────────── */

test('[R-08] 결재 위임 — 위임 자격 · 대리인 자격 · 기간 전 · 종료 뒤 · 원 담당자 단계 밖 문서 · 남의 위임 끝내기 모두 막힘', async () => {
  test.setTimeout(150_000);
  denied(await call('tmod', 'PUT', '/me/delegation', { to: 'town2', from: kst(), until: kst(2) }), '모델러 위임', 403, 'FORBIDDEN', 'not_approver');
  denied(await call('tview', 'PUT', '/me/delegation', { to: 'town2', from: kst(), until: kst(2) }), '조회만 위임', 403, 'FORBIDDEN', 'not_approver');
  denied(await call('town', 'PUT', '/me/delegation', { to: 'tmod', from: kst(), until: kst(2) }), '다른 역할에게 위임', 409, 'CONFLICT_STATE', 'not_candidate');
  denied(await call('town', 'PUT', '/me/delegation', { to: 'town', from: kst(), until: kst(2) }), '자기에게 위임', 409, 'CONFLICT_STATE', 'self');
  expect((await okGet('town', '/me/delegation')).current, '거부 뒤 위임 없음').toBeNull();

  // 대리인 town2의 담당을 RQMS로(S-10과 같은 모양) — 통합ERP 모델 문서의 최종 단계는 자기 자격으로 못 하고 위임으로만 할 수 있다
  const g0 = await okCall('tadm', 'PATCH', '/users/town2', { roles: ['owner'], systems: ['RQMS'] });
  if (g0.adminRequest) expect((await decide('town', g0.adminRequest.id, 'confirm')).status).toBe(200);
  expect((await user('town2')).systems).toEqual(['RQMS']);
  try {
    const [fin, fin2] = [await finalModelDoc(`R08 최종 ${RUN}`), await finalModelDoc(`R08 최종둘 ${RUN}`)];
    denied(await approve('town2', fin), '위임 없이 담당 밖 최종 승인', [403, 404]);
    // 기간 전(내일부터) — 대리 승인 막힘
    await okCall('town', 'PUT', '/me/delegation', { to: 'town2', from: kst(1), until: kst(3) });
    denied(await approve('town2', fin), '기간 전 대리 승인', [403, 404]);
    expect((await docOf('tda', fin)).step).toBe('final');
    // 지금 기간 위임 — 대리 승인은 된다(대조) · 그러나 원 담당자 단계 밖(DA 단계) 문서는 못 함
    await okCall('town', 'PUT', '/me/delegation', { to: 'town2', from: kst(), until: kst(2) });
    const ok2 = await approve('town2', fin2);
    expect(ok2.status, `기간 안 대리 승인(대조) — ${ok2.raw.slice(0, 200)}`).toBe(200);
    // 정상 대리 승인은 이력에 원 담당자(town)가 남는다(TP4951-05)
    const h2 = (await docOf('tda', fin2)).history as Array<{ act: string; who: string; forId: string | null; step: string }>;
    expect(h2.at(-1), `대리 승인 이력 — ${JSON.stringify(h2.at(-1))}`).toMatchObject({ act: 'approve', who: 'town2', forId: 'town', step: 'final' });
    // 대리인의 자기 신청 — town2가 신청한 사전 문서(최종 단계)는 town의 위임으로도 못 함(403 own_request · 문서 그대로)
    // 신청하려면 신청 역할(모델러)이 있어야 한다 — 낮은 역할이라 바로(S-10 ⑥과 같은 길)
    await okCall('tadm', 'PATCH', '/users/town2', { roles: ['owner', 'modeler'], systems: ['RQMS'] });
    try {
      const own = await requestDict(baseURL, `R-08 대리인 자기 신청 ${RUN}`, word('자기'), 'da', 'town2');
      expect(own.step, '자기 신청 문서 — 최종 단계').toBe('final');
      const pre = await docOf('tda', own.id);
      denied(await approve('town2', own.id), '대리인 자기 신청 대리 승인', 403, 'FORBIDDEN', 'own_request');
      const post = await docOf('tda', own.id);
      // 이력 전체(항목마다 시각 · 단계 · 행위 · 행위자 · 대리 · 사유 · 항목 — ApprovalHistoryEntry 모든 칸, 항목 id 칸은 계약에 없음)를 비교
      // — 건수만 같고 기존 항목이 바뀐 경우도 잡는다(TP4951-05)
      expect(pre.history.length, '전제 — 신청 이력 있음').toBeGreaterThan(0);
      for (const h of pre.history as Array<Record<string, unknown>>) expect(Object.keys(h), '전제 — 이력 항목에 시각 · 단계 · 행위 · 행위자').toEqual(expect.arrayContaining(['at', 'step', 'act', 'who']));
      expect({ step: post.step, rev: post.rev, history: post.history }, '자기 신청 거부 뒤 문서 · 이력 전체 그대로').toEqual({ step: pre.step, rev: pre.rev, history: pre.history });
    } finally {
      await okCall('tadm', 'PATCH', '/users/town2', { roles: ['owner'], systems: ['RQMS'] });
    }
    const da = await requestDict(baseURL, 'R-08 DA 단계 문서', word('범위'), 'none');
    expect(da.step).toBe('da');
    denied(await approve('town2', da.id), '대리인 — 원 담당자 단계 밖(DA) 문서', [403, 404]);
    expect((await docOf('tda', da.id)).step).toBe('da');
    // 대리인이 원 담당자의 위임을 끝내려 함 → 막힘
    const cur = (await okGet('town', '/me/delegation')).current;
    denied(await call('town2', 'POST', `/me/delegation/end?delegationId=${cur.id}`, {}, { 'If-Match': String(cur.rev) }), '남의 위임 끝내기', [403, 404]);
    expect((await okGet('town', '/me/delegation')).current?.id, '남이 끝내기 시도 뒤 위임 그대로').toBe(cur.id);
    // 원 담당자가 끝냄 → 대리 승인 막힘
    await okCall('town', 'POST', `/me/delegation/end?delegationId=${cur.id}`, {}, { 'If-Match': String(cur.rev) });
    denied(await approve('town2', fin), '위임 종료 뒤 대리 승인', [403, 404]);
    expect((await docOf('tda', fin)).step, '종료 뒤 문서 그대로').toBe('final');
    // 원 담당자는 그대로 처리 가능(막힌 이유가 문서 쪽이 아님)
    expect((await approve('town', fin)).status).toBe(200);
  } finally {
    const g = await okCall('tadm', 'PATCH', '/users/town2', { roles: ['owner'], systems: ['ERP'] });
    if (g.adminRequest) expect((await decide('town', g.adminRequest.id, 'confirm')).status).toBe(200);
  }
});

/** 통합ERP 빈 영역 → tmod 확정 신청 → tda 승인 = 최종(기관 담당자) 단계 모델 문서 id(S-10 finalStepDoc과 같은 길) */
async function finalModelDoc(name: string): Promise<string> {
  return (await finalModelArea(name)).doc;
}
async function finalModelArea(name: string): Promise<{ doc: string; area: string }> {
  const s = await submitArea('ERP', 'tmod', name);
  expect((await approve('tda', s.doc)).status).toBe(200);
  expect((await docOf('tda', s.doc)).step).toBe('final');
  return s;
}
/** 시스템 sys에 빈 영역을 만들고 who가 확정 신청 → DA 단계 모델 문서 */
async function submitArea(sys: string, who: string, name: string): Promise<{ doc: string; area: string }> {
  const ar = await okCall('tadm', 'POST', `/systems/${sys}/areas`, { name });
  const v = ((await okGet(who, `/areas/${ar.id}/versions`)).items as Array<{ ver: number; rev: number; state: string }>).find((x) => x.state === 'edit')!;
  const send = (s: number) => call(who, 'POST', `/areas/${ar.id}/versions/${v.ver}/submit`, { expectedRev: v.rev, expectedSeq: s, title: name, why: `감사 ${name}` });
  let r = await send(0);
  if (r.status === 409 && typeof r.body?.detail?.frozenSeq === 'number') r = await send(r.body.detail.frozenSeq);
  expect(r.status, `확정 신청 ${name} — ${r.raw.slice(0, 200)}`).toBeLessThan(300);
  return { doc: r.body.docId as string, area: ar.id as string };
}

/* ───────────── 계정 소속 · 기한(R-09) ───────────── */

test('[R-09] 외주 · 감리 계정은 기한 필수 · 기한 지난 계정은 로그인 · 비상 로그인 401', async () => {
  for (const kind of ['out', 'aud'] as const) {
    const id = `tk${kind}${RUN}`;
    const r = await call('tadm', 'POST', '/users', { id, name: '감사 기한 없음', company: '시험회사', org: '시험', phone: '010-0000-9998', mail: `${id}@test.localhost`, kind, roles: kind === 'aud' ? ['auditor'] : ['modeler'], systems: ['ERP'], projectId: kind === 'out' ? 'PJ-01' : 'PJ-02' });
    denied(r, `${kind} 기한 없이 계정 만들기`, 400, 'VALIDATION_REQUIRED_SELECT');
    expect.soft(r.body?.field, `${kind} 기한 없이 — 필드`).toBe('until');
    expect((await get('tadm', `/users/${id}`)).status, `${kind} 계정 안 만들어짐`).toBe(404);
  }
  // 있는 외주 계정의 기한 지우기도 막힘 — 시도 전후 기한 값 같음
  const u0 = await user('tmod');
  expect(u0.until, '전제 — 외주 기한 있음').toMatch(/^\d{4}-\d{2}-\d{2}/);
  const clr = await call('tadm', 'PATCH', '/users/tmod', { roles: ['modeler'], systems: ['ERP'], until: null });
  denied(clr, '외주 기한 지우기', 400, 'VALIDATION_REQUIRED_SELECT');
  expect.soft(clr.body?.field, '외주 기한 지우기 — 필드').toBe('until');
  expect((await user('tmod')).until, '기한 그대로(전후 같음)').toBe(u0.until);
  const ctx = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  try {
    const l = await ctx.post('/api/v1/auth/login', { data: { id: 'texp', password: testPassword() } });
    expect(l.status()).toBe(401);
    expect((await l.json()).code).toBe('AUTH_ACCOUNT_EXPIRED');
    const bg = await ctx.post('/api/v1/auth/break-glass', { data: { id: 'texp', password: testPassword(), why: '기한 지남 우회 시도' } });
    expect(bg.status(), await bg.text()).toBe(401);
    expect((await ctx.get('/api/v1/auth/me')).status()).toBe(401);
  } finally {
    await ctx.dispose();
  }
});

/* ───────────── 사업 종료(R-10) ───────────── */

test('[R-10] 사업 종료 — users 권한만 · 인수자 · 대상 계정 잘못 고르면 저장 안 됨 · 개정 번호 다르면 409 · 아무도 중지되지 않음', async () => {
  const pj = ((await okGet('tadm', '/projects')).items as Array<{ id: string; rev: number }>).find((p) => p.id === 'PJ-01')!;
  for (const id of ['tmod', 'tda', 'town', 'taud', 'tview', 'tmulti']) {
    denied(await get(id, `/projects/${pj.id}/close-plan`), `${id} 종료 창`, 403, 'FORBIDDEN');
    denied(await call(id, 'POST', `/projects/${pj.id}/close`, { pick: ['tmod'], heir: 'tmodin', why: '우회' }, { 'If-Match': String(pj.rev) }), `${id} 사업 종료`, 403, 'FORBIDDEN');
  }
  // Admin — 인수자를 종료 대상 자신 · 권한 없는 조회만 · 중지 계정으로
  // 계약 409 CONFLICT_STATE detail.reason(domain PROJECT_CLOSE_CONFLICTS — heir_invalid · pick_required) · 개정 번호 다름 CONFLICT_STALE_REVISION
  for (const heir of ['tmod', 'tview', 'tstop', 'nobody']) {
    const r = await call('tadm', 'POST', `/projects/${pj.id}/close`, { pick: ['tmod'], heir, why: '우회' }, { 'If-Match': String(pj.rev) });
    denied(r, `인수자 ${heir}`, 409, 'CONFLICT_STATE', 'heir_invalid');
  }
  // 이 사업에 없는 계정을 일괄 중지 대상으로(rules projectClose — 이 사업 밖을 고르면 pick_required)
  const other = await call('tadm', 'POST', `/projects/${pj.id}/close`, { pick: ['tmod', 'tda'], heir: 'tmodin', why: '우회' }, { 'If-Match': String(pj.rev) });
  denied(other, '사업 밖 계정 중지', 409, 'CONFLICT_STATE', 'pick_required');
  const stale = await call('tadm', 'POST', `/projects/${pj.id}/close`, { pick: ['tmod'], heir: 'tmodin', why: '우회' }, { 'If-Match': String(pj.rev + 5) });
  denied(stale, '개정 번호 다름', 409, 'CONFLICT_STALE_REVISION');
  expect.soft(stale.body?.detail?.rev, '개정 번호 다름 — 지금 개정').toBe(pj.rev);
  for (const id of ['tmod', 'tda']) expect((await user(id)).status, `${id} 그대로 사용 중`).toBe('active');
  const after = ((await okGet('tadm', '/projects')).items as Array<{ id: string; endedAt: string | null; rev: number }>).find((p) => p.id === 'PJ-01')!;
  expect({ endedAt: after.endedAt, rev: after.rev }, '사업 그대로(종료 안 됨 · 개정 같음)').toEqual({ endedAt: null, rev: pj.rev });
});

/* ───────────── 감리 · 조회만 범위(R-12) ───────────── */

test('[R-12] 감리 — 진행 중 결재 404(존재 숨김) · 끝난 문서만 · 범위 밖 시스템 · 기관 관리 기록 감사 안 보임 · 쓰기 403 / 조회만 내려받기 거부', async () => {
  test.setTimeout(300_000);
  const done = await requestDict(baseURL, 'R-12 끝난 문서', word('감리끝'));
  const wait = await requestDict(baseURL, 'R-12 진행 문서', word('감리중'), 'none');
  expect((await get('taud', `/approvals/${done.id}`)).status, '끝난 문서 열람').toBe(200);
  denied(await get('taud', `/approvals/${wait.id}`), '진행 중 문서', 404, 'NOT_FOUND');
  denied(await get('taud', '/approvals/00000000-0000-4000-8000-0000000000aa'), '없는 문서', 404, 'NOT_FOUND');
  const all = JSON.stringify((await okGet('taud', '/approvals?box=all&limit=200')).items);
  expect(all).toContain(done.id);
  expect(all, '진행 중 문서는 목록에도 없음').not.toContain(wait.id);
  // 감사 로그 — 범위(ERP) 안, 기관 관리 기록(관리 변경 · 결재 정책 · 계정) 빼고
  const aud = await okGet('taud', '/audit/events?period=all&limit=200');
  expect(aud.scope).toMatchObject({ kind: 'auditor', systems: ['ERP'] });
  const txt = JSON.stringify(aud.items);
  for (const bad of ['관리 변경', '결재 정책', 'AR-0', '계정 등록', '역할']) expect.soft(txt, `감리 감사 로그에 ‘${bad}’`).not.toContain(bad);
  expect.soft(txt, '범위 밖 시스템(RQMS) 감사').not.toContain('RQMS');
  // 쓰기 · 관리 읽기 — 403
  for (const [m, p, d] of [
    ['PUT', '/approval-policy', { finalDict: false, selfAppr: true, why: '감리 우회' }],
    ['GET', '/admin-requests', undefined],
    ['GET', '/users', undefined],
    ['GET', '/projects', undefined],
    ['POST', '/role-impact', { userId: 'tmod', roles: ['modeler'], systems: ['ERP'] }],
  ] as const) denied(await call('taud', m, p, d), `감리 ${m} ${p}`, 403);
  // 진행 중 문서에 쓰기 — 댓글은 볼 수 없으므로 404(존재 숨김), 승인 · 반려는 결재 권한 가드에서 403(문서와 무관한 역할 판정 — 존재를 알리지 않음).
  // 시도 전후 문서 · 댓글 · 결재 이력 같음(TP4951-04)
  const snap = async () => {
    const d = (await docOf('tda', wait.id)) as { step: string; rev: number; history: unknown[] };
    return { step: d.step, rev: d.rev, history: JSON.stringify(d.history) };
  };
  const pre = await snap();
  denied(await call('taud', 'POST', `/approvals/${wait.id}/comments`, { text: '감리 댓글' }, { 'If-Match': String(pre.rev) }), '감리 진행 문서 댓글', 404, 'NOT_FOUND');
  for (const [p, d] of [[`/approvals/${wait.id}/approve`, {}], [`/approvals/${wait.id}/reject`, { why: '감리 반려' }]] as const) {
    const r = await call('taud', 'POST', p, d, { 'If-Match': String(pre.rev) });
    denied(r, `감리 POST ${p}`, 403, 'FORBIDDEN');
    expect.soft(r.body?.detail?.perm, `감리 POST ${p} — 막은 권한`).toEqual(['appr.da', 'appr.biz', 'appr.final']);
  }
  const post = await snap();
  expect(post, '진행 문서 · 댓글 · 결재 이력 그대로').toEqual(pre);
  expect(post.step).toBe('da');
  expect(post.history, '감리 댓글이 이력에 없음').not.toContain('감리 댓글');
  // 감리 기한 지우기 막힘(기한 필수) — 전후 기한 같음
  const until0 = (await user('taud')).until;
  const cl = await call('tadm', 'PATCH', '/users/taud', { roles: ['auditor'], systems: ['ERP'], until: null });
  denied(cl, '감리 기한 지우기', 400, 'VALIDATION_REQUIRED_SELECT');
  expect.soft(cl.body?.field).toBe('until');
  expect((await user('taud')).until, '감리 기한 그대로').toBe(until0);
  // 조회만 — 감사 로그 · 내려받기 · 산출물 만들기 거부
  denied(await get('tview', '/audit/events?period=all'), '조회만 감사 로그', 403, 'FORBIDDEN');
  denied(await get('tview', '/audit/events/export?period=all'), '조회만 감사 내려받기', 403, 'FORBIDDEN');
  // 확정본이 있는 ERP 영역(최종 승인까지) — 산출물을 실제로 만들 수 있는 자료
  const fa = await finalModelArea(`R12 산출물 ${RUN}`);
  expect((await approve('town', fa.doc)).status).toBe(200);
  await expect.poll(async () => ((await okGet('tmod', `/areas/${fa.area}/versions`)).items as Array<{ state: string }>).some((x) => x.state !== 'edit'), { timeout: 60_000 }).toBe(true);
  const ver = Math.max(...((await okGet('tmod', `/areas/${fa.area}/versions`)).items as Array<{ ver: number; state: string }>).filter((x) => x.state !== 'edit').map((x) => x.ver));
  const exBody = { kind: 'pii_cols', basis: 'confirmed', ver, reason: 'R-12 감리 산출물' };
  denied(await call('tview', 'POST', `/areas/${fa.area}/exports`, exBody), '조회만 산출물 내려받기', 403, 'FORBIDDEN');
  // 감리는 산출물 · 감사 내려받기 가능(범위 안) — 정상 응답 + 파일
  const ex = await get('taud', '/audit/events/export?period=all');
  expect(ex.status, `감리 감사 내려받기 — ${ex.raw.slice(0, 200)}`).toBe(200);
  expect(ex.raw, '감리 감사 CSV — 머리줄 · 감리 범위 표시').toContain('시각(UTC),사용자,아이디,종류,내용');
  expect(ex.raw).toContain('감리 범위(ERP');
  worker ??= await startImportWorker();
  const made = await call('taud', 'POST', `/areas/${fa.area}/exports`, exBody);
  expect(made.status, `감리 산출물 만들기 — ${made.raw.slice(0, 200)}`).toBe(202);
  await expect.poll(async () => (await okGet('taud', `/exports/${made.body.id}`)).status, { timeout: 120_000 }).toBe('done');
  const f = await api.taud!.get(`/api/v1/exports/${made.body.id}/file`);
  expect(f.status(), '감리 산출물 파일 받기').toBe(200);
  expect(f.headers()['content-disposition'] ?? '').toMatch(/^attachment; filename=/);
  expect((await f.body()).length, '파일 내용 있음').toBeGreaterThan(0);
});

/* ───────────── 외주 담당 ‘전체’(R-13) ───────────── */

test('[R-13] 외주 계정 담당 ‘전체’ — 첫 저장은 안내로 멈추고 저장되지 않는다', async ({ browser }) => {
  const p = await pageAs(browser, baseURL, 'tadm');
  try {
    await p.goto('/settings?user=tmod');
    await expect(p.locator('#pn-acct h2')).toHaveText('시험 모델러(외주)');
    await p.locator('#pn-acct input[data-sys="전체"]').check();
    await p.getByRole('button', { name: '시험 모델러(외주) 저장' }).click();
    await expect(p.locator('#ue-systems')).toContainText('앞으로 등록되는 시스템도 포함됩니다');
    expect((await user('tmod')).systems, '안내만 — 저장 안 됨').toEqual(['ERP']);
  } finally {
    await p.context().close();
  }
});

/* ───────────── 권한표(R-21 · R-22) ───────────── */

test('[R-21][R-22] 권한표 — 모든 활성 계정이 마이페이지에서 같은 표를 읽음(쓰기 없음) · settings 없는 역할은 설정 권한표 · 정책 403 · 결재 줄 배지 · 회수 · 영역 관리 · 내보내기 · 감리 줄', async ({ browser }) => {
  let first = '';
  for (const id of ['tadm', 'tda', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tbiz', 'tmulti']) {
    const t = await okGet(id, '/me/permissions');
    const shape = JSON.stringify({ cols: t.cols, rows: t.rows.map((r: any) => ({ id: r.id, cells: r.cells })) });
    if (!first) first = shape;
    expect(shape, `${id} 권한표 = 같은 데이터`).toBe(first);
    const ids = (t.rows as Array<{ id: string }>).map((r) => r.id);
    expect(ids).toEqual(expect.arrayContaining(['appr.da', 'appr.final', 'area.manage', 'out.export', 'audit.view', 'admin.confirm']));
    // 권한표를 고치는 경로는 없다
    for (const m of ['PUT', 'POST', 'PATCH']) expect.soft([404, 405], `${id} ${m} /me/permissions`).toContain((await call(id, m, '/me/permissions', {})).status);
  }
  for (const id of ['tda', 'tmod', 'town', 'taud', 'tview']) denied(await get(id, '/approval-policy'), `${id} 결재 정책 읽기`, 403, 'FORBIDDEN');
  // 화면 — 조회만 tview: 설정 권한표는 403, 마이페이지 [권한표 보기]는 열림 · 같은 줄(결재 · 회수 · 영역 관리 · 내보내기 · 감리) · 고칠 칸 없음
  const rows = (await okGet('tview', '/me/permissions')).rows as Array<{ id: string; n: string }>;
  const p = await pageAs(browser, baseURL, 'tview');
  try {
    await p.goto('/settings#perms');
    await expect(p).toHaveURL(/\/error\?code=403/);
    await expect(p.locator('#perm-tbl')).toHaveCount(0);
    await p.goto('/mypage');
    await p.getByRole('button', { name: '권한표 보기' }).click();
    const tbl = p.locator('#p-perms table');
    await expect(tbl).toBeVisible();
    for (const id of ['appr.da', 'appr.final', 'area.manage', 'out.export', 'audit.view']) await expect(tbl, id).toContainText(rows.find((r) => r.id === id)!.n);
    await expect(tbl.locator('input, button, select, [contenteditable="true"]')).toHaveCount(0);
  } finally {
    await p.context().close();
  }
  // 설정 › 권한표(tadm) — 결재 두 줄 배지 ‘사전 전체 · 모델 담당’
  const a = await pageAs(browser, baseURL, 'tadm');
  try {
    await a.goto('/settings#perms');
    const row = (id: string) => a.locator('#perm-tbl tbody tr:not(.grp)').filter({ has: a.locator('.pm-n .mono', { hasText: new RegExp(`^${id.replace('.', '\\.')}$`) }) });
    // 결재 두 줄 — 줄 전체에 배지는 그 역할 칸의 두 개뿐(‘사전 전체 · 모델 담당’), 나머지 역할 칸은 ‘—’(TP4951-07)
    // 열 순서 = 모델러 · DA · 기관 담당자 · Admin · 감리 · 조회만(permsRules PERM_COLS)
    for (const [id, col] of [['appr.da', 1], ['appr.final', 2]] as const) {
      await expect(row(id), id).toHaveCount(1);
      await expect(row(id).locator('td.pm-r .badge'), `${id} 줄 배지`).toHaveText(['사전 전체', '모델 담당']);
      await expect(row(id).locator('td.pm-r').nth(col).locator('.badge'), `${id} 역할 칸 배지`).toHaveText(['사전 전체', '모델 담당']);
      await expect(row(id).locator('td.pm-r'), `${id} 역할 칸`).toHaveText(['—', '—', '—', '—', '—', '—'].map((x, i) => (i === col ? /사전 전체\s*모델 담당/ : x)));
    }
    // 회수 줄 — 확정 신청(model.submit) 참고 칸 ‘회수는 신청한 사람만’ · 영역 관리(area.manage) 참고 칸 ‘결재 중인 영역은 회수 뒤’
    await expect(row('model.submit').locator('td').last(), '회수 줄 참고').toHaveText('회수는 신청한 사람만 — 사업 종료 인계 때는 인수자 · DA');
    await expect(row('area.manage').locator('td').last(), '영역 관리 회수 참고').toHaveText('결재 중인 영역은 회수 뒤 (25)');
    for (const id of ['area.manage', 'out.export', 'audit.view']) await expect(row(id)).toHaveCount(1);
  } finally {
    await a.context().close();
  }
});

/* ───────────── 홈(R-23) ───────────── */

test('[R-23] 할 일 없는 역할의 홈 — Admin만 관리 대기 안내 · 조회만 · 감리 홈에는 관리 항목 없음 · 홈 집계 API 403', async ({ browser }) => {
  const a = await loosenPolicy('R-23 홈 안내');
  try {
    const adm = await pageAs(browser, baseURL, 'tadm');
    await adm.goto('/');
    await expect(adm.locator('#home')).toContainText('기관 담당자 확인 대기 · 내 신청');
    await adm.context().close();
    for (const id of ['tview', 'taud']) {
      const p = await pageAs(browser, baseURL, id);
      await p.goto('/');
      await expect(p.locator('#home')).toBeVisible();
      await p.waitForLoadState('networkidle');
      const t = (await p.locator('#home').innerText()) ?? '';
      for (const bad of ['확인 대기', '결재 공백', '만료 예정', a.no]) expect.soft(t, `${id} 홈에 ‘${bad}’`).not.toContain(bad);
      await p.context().close();
      denied(await get(id, '/approval-stats'), `${id} 결재 집계`, 403, 'FORBIDDEN');
      denied(await get(id, '/admin-requests?status=wait'), `${id} 확인 대기 목록`, 403, 'FORBIDDEN');
    }
  } finally {
    await decide('tadm', a.id, 'withdraw', a.rev);
  }
});

/* ───────────── 하드코딩 → can()(R-25) ───────────── */

test('[R-25] can() 판정 — 설정 메뉴 숨김 · 주소 직접 입력 403 · 자기 계정 담당 시스템 체크 막힘(화면 · API) · 기관 담당자 수에서 중지 계정 빠짐', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const id of ['tmod', 'taud', 'tview', 'town']) {
    const p = await pageAs(browser, baseURL, id);
    await p.goto('/');
    await expect(p.locator('#home')).toBeVisible();
    await expect(p.getByRole('link', { name: '설정', exact: true }), `${id} 설정 메뉴`).toHaveCount(0);
    await p.goto('/settings#users');
    await expect(p, `${id} 설정 주소 직접`).toHaveURL(/\/error\?code=403/);
    await p.context().close();
  }
  const a = await pageAs(browser, baseURL, 'tadm');
  try {
    await a.goto('/settings?user=tadm');
    await expect(a.locator('#pn-acct h2')).toContainText('시험 Admin');
    const boxes = a.locator('#pn-acct input[data-sys]');
    expect(await boxes.count()).toBeGreaterThan(0);
    for (const b of await boxes.all()) await expect(b).toBeDisabled();
  } finally {
    await a.context().close();
  }
  denied(await call('tadm', 'PATCH', '/users/tadm', { roles: ['admin'], systems: ['ERP'] }), 'Admin 자기 담당 바꾸기', [400, 403]);
  expect((await user('tadm')).systems).toEqual(['전체']);
  // 기관 담당자 수 — town2 중지 → 활성 기관 담당자 1
  const before = await okCall('tadm', 'POST', '/role-impact', { userId: 'tmodin', roles: ['modeler', 'owner'], systems: ['ERP'] });
  await okCall('tadm', 'POST', '/users/town2/stop', { why: 'R-25 기관 담당자 수' });
  try {
    const after = await okCall('tadm', 'POST', '/role-impact', { userId: 'tmodin', roles: ['modeler', 'owner'], systems: ['ERP'] });
    expect(after.activeOwners, '중지 계정 빠짐').toBe(before.activeOwners - 1);
  } finally {
    await okCall('tadm', 'POST', '/users/town2/resume', {});
  }
});

/* ───────────── 엑셀 ERD 가져오기 취소(R-26) ───────────── */

test('[R-26] 엑셀 ERD 가져오기 버리기 · 취소 — 그 시점 권한(담당 회수 뒤 · 편집 권한 없음 · 다른 시스템) · 잠금(결재 중)을 다시 확인', async () => {
  test.setTimeout(240_000);
  worker ??= await startImportWorker();
  const xlsx = await defXlsx([{ table_name: 'AUD_R26', table_logical_name: '감사취소', column_name: 'AUD_ID', column_logical_name: '감사아이디', data_type: 'VARCHAR2(20)' }]);
  const up = await api.tmod!.post('/api/v1/systems/ERP/model-imports', { headers: key(), multipart: { target: 'new_area', areaName: `R26 ${RUN}`, file: { name: 'r26.xlsx', mimeType: XLSX_MIME, buffer: xlsx } } });
  expect(up.status(), await up.text()).toBe(202);
  const id = ((await up.json()) as { id: string }).id;
  let b = { status: 'reading', rev: 0 };
  for (let i = 0; i < 60 && b.status === 'reading'; i++) {
    await new Promise((r) => setTimeout(r, 1_000));
    b = (await okGet('tmod', `/model-imports/${id}`)).batch;
  }
  expect(b.status).not.toBe('reading');
  const discard = (who: string) => call(who, 'POST', `/model-imports/${id}/discard`, {}, { 'If-Match': String(b.rev) });
  // 편집 권한 없음 · 다른 시스템(계약: model.edit 담당 시스템 — 같은 시스템 모델러는 누구나 버릴 수 있다)
  // 편집 권한(model.edit)과 시스템 범위를 따로 본다(TP4951-03): DA(ERP) = 범위 맞고 편집 권한 없음 → FORBIDDEN,
  // 모델러(RQMS) = 편집 권한 있고 범위 밖 → FORBIDDEN_SCOPE(계약 model-imports VIEW 오류)
  denied(await discard('tda'), 'DA(편집 권한 없음 · 같은 시스템) 버리기', 403, 'FORBIDDEN');
  denied(await discard('tda2'), '다른 시스템 DA 버리기', 403, 'FORBIDDEN');
  denied(await discard('taud'), '감리 버리기', 403, 'FORBIDDEN');
  denied(await discard('tview'), '조회만 버리기', 403, 'FORBIDDEN');
  await otherSystemModeler(async () => {
    denied(await discard('tmodin'), '다른 시스템 모델러(편집 권한 있음 · 범위 밖) 버리기', 403, 'FORBIDDEN_SCOPE');
  });
  // 본인 — 담당 시스템을 회수당한 뒤(올릴 때는 권한 있었음). 회수로 세션이 끊기면 다시 로그인해 새 권한으로 보낸다
  await revokeTmod(async () => {
    denied(await discard('tmod'), '담당 회수 뒤 본인 버리기', 403, 'FORBIDDEN_SCOPE');
  });
  expect((await okGet('tadm', `/model-imports/${id}`)).batch, '거부 뒤 그대로(상태 · 개정)').toMatchObject({ status: b.status, rev: b.rev });
  const ok = await discard('tmod');
  expect(ok.status, `본인 버리기 — ${ok.raw.slice(0, 200)}`).toBe(200);

  // 가져오기 취소(적용한 묶음 undo) — 권한 · 잠금(결재 중)을 취소 시점에 다시 본다
  const areaId = await importModel(baseURL, 'ERP', `R26 적용 ${RUN}`, [{ table_name: 'AUD_R26B', table_logical_name: '감사취소둘', column_name: 'AUD_ID', column_logical_name: '감사아이디', data_type: 'VARCHAR2(20)' }]);
  const batch = ((await okGet('tmod', `/areas/${areaId}/model-imports`)).items as Array<{ id: string; rev: number; status: string }>)[0]!;
  expect(batch.status).toBe('applied');
  // 미리보기(dryRun)는 허용 계정(tmod)이 받아 seq를 얻고, 거부 계정은 그 seq로 **실제 취소(dryRun false)**를 보낸다 — 미리보기에서 멈추지 않게(TP4951-03)
  const cur0 = (await okGet('tadm', `/model-imports/${batch.id}`)).batch as { rev: number; status: string };
  const dry = await call('tmod', 'POST', `/model-imports/${batch.id}/undo`, { dryRun: true }, { 'If-Match': String(cur0.rev) });
  expect(dry.status, `본인 미리보기 — ${dry.raw.slice(0, 200)}`).toBe(200);
  const realUndo = (who: string) => call(who, 'POST', `/model-imports/${batch.id}/undo`, { dryRun: false, seq: dry.body.seq }, { 'If-Match': String(cur0.rev) });
  for (const who of ['tda', 'taud', 'tview', 'tda2']) denied(await realUndo(who), `${who} 실제 가져오기 취소`, 403, 'FORBIDDEN');
  await otherSystemModeler(async () => {
    denied(await realUndo('tmodin'), '다른 시스템 모델러(편집 권한 있음 · 범위 밖) 실제 가져오기 취소', 403, 'FORBIDDEN_SCOPE');
  });
  await revokeTmod(async () => {
    denied(await realUndo('tmod'), '담당 회수 뒤 본인 실제 가져오기 취소', 403, 'FORBIDDEN_SCOPE');
  });
  expect((await okGet('tadm', `/model-imports/${batch.id}`)).batch, '막힌 뒤 적용 그대로(상태 · 개정)').toMatchObject({ status: 'applied', rev: cur0.rev });
  // 대조 — 담당을 되돌린 본인은 같은 seq로 실제 취소할 수 있다(막힌 이유가 묶음 · seq 쪽이 아님)
  // 잠금(결재 중 버전) 재확인은 아래 ‘[R-26] … 결재 중 잠금’ 시험(F-1497)
  const done = await realUndo('tmod');
  expect(done.status, `본인 가져오기 취소 — ${done.raw.slice(0, 200)}`).toBe(200);
  expect((await okGet('tadm', `/model-imports/${batch.id}`)).batch.status, '본인 취소 뒤 상태 바뀜').not.toBe('applied');
});

test('[R-26] 엑셀 ERD 가져오기 취소 — 미리보기 뒤 그 버전이 확정 신청(결재 중)되면 실제 취소를 그 시점 잠금으로 다시 보고 409 LOCK_HELD · 적용 그대로(F-1497)', async () => {
  test.setTimeout(300_000);
  worker ??= await startImportWorker();
  // 확정 신청이 모델 검증(표준 용어 · 도메인 · 정의 · PK)에 막히지 않게 — 이 시험 전용 단어 둘 · 용어 하나(공통 도메인 ‘명V20’)를 반영하고,
  // 컬럼 타입을 도메인에 맞추고 엔터티 · 속성 설명 · PK를 채운 정의서로 새 영역을 가져온다(dictionary-p3cov BH-dictionary-216과 같은 꼴)
  const DZ = '명V20';
  expect((await search(baseURL, DZ, '&kind=domain&src=common')).some((x) => x.name === DZ), `준비: 공통 도메인 ${DZ}`).toBe(true);
  const w1 = { name: `잠금가${RUN}`, abbr: `LA${RUN}` }; // 단어 약어 6자 이하(검수 기준 v3 word.abbr.max)
  const w2 = { name: `잠금나${RUN}`, abbr: `LB${RUN}` };
  const TZ = { name: `${w1.name}${w2.name}`, abbr: `${w1.abbr}_${w2.abbr}` };
  await requestDict(baseURL, `R-26 잠금 단어 ${RUN}`, [w1, w2].map((w, i) => ({ key: `w${i}`, kind: 'word' as const, op: 'add' as const, name: w.name, abbr: w.abbr })));
  await requestDict(baseURL, `R-26 잠금 용어 ${RUN}`, [{ key: 't', kind: 'term', op: 'add', name: TZ.name, abbr: TZ.abbr, dom: DZ, parts: [w1.name, w2.name] }]);
  expect((await search(baseURL, TZ.name, '&kind=term&src=org')).some((x) => x.name === TZ.name), `준비: 용어 ${TZ.name} 반영`).toBe(true);
  const areaId = await importModel(baseURL, 'ERP', `R26 잠금 ${RUN}`, [{
    table_name: `LCK_R26_${RUN}`, table_logical_name: `잠금취소${RUN}`, column_name: TZ.abbr, column_logical_name: TZ.name,
    data_type: 'VARCHAR2', length: '20', pk_yn: 'Y', required: 'Y', table_description: 'R-26 잠금 시험 엔터티', description: 'R-26 잠금 시험 속성',
  }]);
  const batch = ((await okGet('tmod', `/areas/${areaId}/model-imports`)).items as Array<{ id: string; status: string }>)[0]!;
  expect(batch.status).toBe('applied');
  // 표준 맞추기를 미리보기 앞에(F-1517) — 미리보기를 받은 뒤 작업본이 바뀌지 않게 하고, 그다음 확정 신청만으로 잠기는지 본다
  await alignArea(areaId);
  // 확정 신청 전 미리보기 — 작업본이면 허용(잠금 없음)
  const cur0 = (await okGet('tadm', `/model-imports/${batch.id}`)).batch as { rev: number };
  const dry = await call('tmod', 'POST', `/model-imports/${batch.id}/undo`, { dryRun: true }, { 'If-Match': String(cur0.rev) });
  expect(dry.status, `작업본 미리보기 — ${dry.raw.slice(0, 200)}`).toBe(200);
  // 확정 신청 — 버전이 결재 중(review)으로 잠긴다
  await submitWork(areaId, 'R-26 잠금 — 결재 중 버전');
  const vers = (await okGet('tmod', `/areas/${areaId}/versions`)).items as Array<{ ver: number; state: string }>;
  expect(vers.find((v) => v.ver === 1)?.state, '준비: v1 결재 중').toBe('review');
  // 미리보기를 받은 본인 · 관리자가 같은 seq로 실제 취소 → 취소 시점 잠금 재검사로 막힘(권한은 있음)
  const realUndo = (who: string) => call(who, 'POST', `/model-imports/${batch.id}/undo`, { dryRun: false, seq: dry.body.seq }, { 'If-Match': String(cur0.rev) });
  const locked = await realUndo('tmod');
  expect(locked.status, `결재 중 실제 취소 — ${locked.raw.slice(0, 200)}`).toBe(409);
  expect(locked.code, '결재 중 실제 취소 코드').toBe('LOCK_HELD');
  expect(locked.body?.detail?.reason, '잠금 이유').toBe('review');
  // 미리보기도 지금 잠금을 본다
  const dry2 = await call('tmod', 'POST', `/model-imports/${batch.id}/undo`, { dryRun: true }, { 'If-Match': String(cur0.rev) });
  expect([dry2.status, dry2.code], `결재 중 미리보기 — ${dry2.raw.slice(0, 200)}`).toEqual([409, 'LOCK_HELD']);
  // 권한 없는 계정은 잠금보다 권한이 먼저(403) — 잠금 상태를 새지 않는다
  denied(await realUndo('tview'), '조회만 결재 중 실제 취소', 403, 'FORBIDDEN');
  expect((await okGet('tadm', `/model-imports/${batch.id}`)).batch, '막힌 뒤 적용 그대로(상태 · 개정)').toMatchObject({ status: 'applied', rev: cur0.rev });
  const after = (await okGet('tmod', `/areas/${areaId}/versions`)).items as Array<{ ver: number; state: string }>;
  expect(after.find((v) => v.ver === 1)?.state, '버전 그대로 결재 중').toBe('review');
  // 가져온 모델 내용 그대로(F-1517) — 결재 중 v1 제출 사본에 가져온 엔터티 · 속성(표준 맞춘 물리명)이 남아 있다
  type Snap = { body: { entities: Array<{ name: string; attrs: Array<{ name: string; phys: string }> }> } };
  const snap = (await okGet('tmod', `/areas/${areaId}/versions/1/snapshot`)) as Snap;
  const ent = snap.body.entities.find((e) => e.name === `잠금취소${RUN}`);
  expect(ent, '막힌 뒤 가져온 엔터티 그대로').toBeTruthy();
  expect(ent!.attrs.find((a) => a.name === TZ.name), '막힌 뒤 가져온 속성 그대로(이름 · 물리명)').toMatchObject({ name: TZ.name, phys: TZ.abbr });
});

/** 표준 맞추기(API) — 작업 버전의 ‘사전에 있음’(okapply) 속성에 그 용어를 적용(dictionary-p3cov alignArea와 같은 꼴) */
async function alignArea(area: string): Promise<void> {
  const vs = (await okGet('tmod', `/areas/${area}/versions`)).items as Array<{ ver: number; state: string }>;
  const v = vs.find((x) => x.state === 'edit');
  if (!v) throw new Error(`작업 버전 없음: ${area}`);
  const path = `/areas/${area}/versions/${v.ver}/std-align`;
  type Row = { itemId: string; kind: string; st: string; termId: string | null; proposal?: { termId?: string } | null };
  let all: Row[] = [];
  let rows: Row[] = [];
  for (let i = 0; i < 60 && !rows.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1_000));
    all = (await okGet('tmod', `${path}?limit=200`)).items as Row[];
    rows = all.filter((r) => r.kind === 'attr' && r.st === 'okapply');
  }
  if (!rows.length) throw new Error(`표준 맞추기: 60초 뒤에도 ‘사전에 있음’ 속성 없음(${area}) — ${JSON.stringify(all).slice(0, 600)}`);
  const picks = rows.map((r) => ({ itemId: r.itemId, kind: r.kind, action: 'apply_term', termId: r.termId ?? r.proposal?.termId }));
  const pv = await okCall('tmod', 'POST', `${path}/preview`, { picks }) as { basis: unknown; changes: Array<{ itemId: string; was: unknown }> };
  const was = new Map(pv.changes.map((c) => [c.itemId, c.was]));
  await okCall('tmod', 'POST', `${path}/apply`, { basis: pv.basis, picks: picks.map((p) => ({ ...p, was: was.get(p.itemId) })) });
}

/** 작업 버전 확정 신청 — 409 frozenSeq면 그 순번으로 한 번 더(dictionary-p3cov submitArea와 같은 꼴) */
async function submitWork(area: string, why: string): Promise<void> {
  const post = async (s: number) => {
    const vs = (await okGet('tmod', `/areas/${area}/versions`)).items as Array<{ ver: number; rev: number; state: string }>;
    const v = vs.find((x) => x.state === 'edit');
    if (!v) throw new Error(`작업 버전 없음: ${area}`);
    return call('tmod', 'POST', `/areas/${area}/versions/${v.ver}/submit`, { expectedRev: v.rev, expectedSeq: s, title: why, why });
  };
  let r = await post(0);
  if (r.status === 409 && typeof r.body?.detail?.frozenSeq === 'number') r = await post(r.body.detail.frozenSeq);
  expect(r.status, `확정 신청 ${why} — ${r.raw.slice(0, 300)}`).toBeLessThan(300);
}

/** tmodin(모델러 — 편집 권한 있음)의 담당을 잠시 RQMS로 — 통합ERP 묶음에는 범위 밖. 끝나면 ERP로 되돌린다 */
async function otherSystemModeler(fn: () => Promise<void>): Promise<void> {
  await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler'], systems: ['RQMS'] });
  expect((await user('tmodin')).systems).toEqual(['RQMS']);
  try {
    await fn();
  } finally {
    await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler'], systems: ['ERP'] });
  }
}

/** tmod 담당 시스템을 잠시 RQMS로(회수) — 끝나면 ERP로 되돌리고, 회수로 세션이 끊겼으면 다시 로그인 */
async function revokeTmod(fn: () => Promise<void>): Promise<void> {
  await okCall('tadm', 'PATCH', '/users/tmod', { roles: ['modeler'], systems: ['RQMS'] });
  try {
    await fn();
  } finally {
    await okCall('tadm', 'PATCH', '/users/tmod', { roles: ['modeler'], systems: ['ERP'] });
    if ((await get('tmod', '/auth/me')).status !== 200) {
      await api.tmod!.dispose();
      api.tmod = await apiLogin(baseURL, 'tmod');
    }
  }
}

/* ───────────── 마이페이지(T-P4-203b) ───────────── */

test('마이페이지(T-P4-203b) — 남의 세션 끝내기 · 남의 연락처 · 로그인 기록 읽기 쓰기 불가 · 계정 중지 뒤 열린 세션 쓰기 401', async () => {
  test.setTimeout(90_000);
  const theirs = (await okGet('tmod', '/me/sessions')).items as Array<{ id: string }>;
  expect(theirs.length).toBeGreaterThan(0);
  const r = await call('tda', 'POST', `/me/sessions/end?sessionId=${theirs[0]!.id}`, {});
  denied(r, '남의 세션 끝내기', 404, 'NOT_FOUND');
  expect((await get('tmod', '/auth/me')).status, 'tmod 세션 그대로').toBe(200);
  // 다른 사람 지정 매개변수는 무시 — 언제나 나
  for (const p of ['/me/sessions', '/me/logins', '/me/profile', '/me/account']) {
    const mine = await okGet('tda', p);
    const other = await okGet('tda', `${p}?userId=tmod&id=tmod&user=tmod`);
    expect(JSON.stringify(other), `${p} 남 지정 무시`).not.toContain('tmod');
    if (p === '/me/profile' || p === '/me/account') expect(other).toEqual(mine);
  }
  // 프로필 저장에 남의 id를 끼워도 자기 것만
  const mp = await okGet('tda', '/me/profile');
  const tmodBefore = await okGet('tmod', '/me/profile');
  const w = await call('tda', 'PUT', '/me/profile', { dispName: mp.dispName, phone: '010-1234-5678', mail: mp.mail, id: 'tmod', userId: 'tmod' }, { 'If-Match': String(mp.rev) });
  expect.soft([200, 400], `남 id 끼운 저장 → ${w.status} ${w.raw.slice(0, 160)}`).toContain(w.status);
  expect(await okGet('tmod', '/me/profile'), 'tmod 연락처 그대로').toEqual(tmodBefore);
  // 계정 중지 → 열린 세션의 쓰기 · 읽기 401
  await okCall('tadm', 'POST', '/users/tbiz/stop', { why: '권한 감사 세션 회수' });
  strict.add('tbiz');
  try {
    const pf = await call('tbiz', 'PUT', '/me/profile', { dispName: '회수 뒤', phone: '010-0000-0014', mail: 'tbiz@test.localhost' }, { 'If-Match': '1' });
    denied(pf, '중지 뒤 프로필 저장', 401);
    denied(await get('tbiz', '/me/sessions'), '중지 뒤 세션 목록', 401);
    denied(await call('tbiz', 'PUT', '/me/delegation', { to: 'tda', from: kst(), until: kst(1) }), '중지 뒤 위임', 401);
  } finally {
    strict.delete('tbiz');
    await okCall('tadm', 'POST', '/users/tbiz/resume', {});
  }
  // 역할 회수 → 열린 세션이 그 권한을 못 씀(위임 저장 403 · 세션 회수면 401)
  await okCall('tadm', 'PATCH', '/users/tda2', { roles: ['modeler'], systems: ['RQMS'] });
  strict.add('tda2');
  try {
    denied(await call('tda2', 'PUT', '/me/delegation', { to: 'tda', from: kst(), until: kst(1) }), '역할 회수 뒤 열린 세션으로 위임 저장', [401, 403]);
    strict.delete('tda2');
    // 다시 로그인해도(새 권한) 위임 못 함
    denied(await call('tda2', 'PUT', '/me/delegation', { to: 'tda', from: kst(), until: kst(1) }), '역할 회수 뒤 새 세션으로 위임 저장', 403, 'FORBIDDEN', 'not_approver');
  } finally {
    strict.delete('tda2');
    const g = await okCall('tadm', 'PATCH', '/users/tda2', { roles: ['da'], systems: ['RQMS'] });
    if (g.adminRequest) expect((await decide('town', g.adminRequest.id, 'confirm')).status).toBe(200);
  }
});

/* ───────────── 비상 로그인 ───────────── */

test('비상 로그인(T-P4-302) — 로컬 모드에서는 Admin도 꺼짐(409) · 세션 안 생김 · 틀린 비밀번호 · 중지 · 기한 지남 401 · 인증 방식(비상 허용 망) 저장은 users만', async () => {
  // SSO만 모드의 Admin 아닌 계정 403 · 허용 망 밖 403 · 성공 감사는 아래 시험(F-1498)
  const anon = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const bg = (id: string, password = testPassword()) => anon.post('/api/v1/auth/break-glass', { data: { id, password, why: `권한 감사 ${id}` } });
  try {
    for (const id of ['tadm', 'tmod', 'town', 'taud', 'tview']) {
      const r = await bg(id);
      expect.soft(r.status(), `${id} 로컬 모드 비상 로그인`).toBe(409);
      expect.soft(await r.text(), `${id} 이유`).toContain('break_glass_off');
    }
    for (const [id, code] of [['tstop', 'AUTH_ACCOUNT_STOPPED'], ['texp', 'AUTH_ACCOUNT_EXPIRED']] as const) {
      const r = await bg(id);
      expect.soft(r.status(), `${id} 비상 로그인`).toBe(401);
      expect.soft(((await r.json()) as { code: string }).code).toBe(code);
    }
    const wrong = await bg('tadm', `${testPassword()}x`);
    expect(wrong.status()).toBe(401);
    expect((await anon.get('/api/v1/auth/me')).status(), '거절 뒤 세션 없음').toBe(401);
  } finally {
    await anon.dispose();
  }
  const pol = await okGet('tadm', '/auth/policy');
  for (const id of ['tmod', 'tda', 'town', 'taud', 'tview']) {
    denied(await get(id, '/auth/policy'), `${id} 인증 방식 읽기`, 403, 'FORBIDDEN');
    denied(await call(id, 'PUT', '/auth/policy', { mode: 'local', sso: null, breakGlassNets: ['0.0.0.0/0'] }, { 'If-Match': String(pol.rev) }), `${id} 비상 허용 망 저장`, 403, 'FORBIDDEN');
  }
  expect((await okGet('tadm', '/auth/policy')).rev, '거부 뒤 그대로').toBe(pol.rev);
});

test('비상 로그인 SSO만 모드(F-1498 · D-155) — Admin 아닌 계정(DA 포함) 403 AUTH_SSO_ONLY · 허용 망 밖 Admin 403 · 거절 감사(이유) · 실제 접속 주소가 든 허용 망에서 Admin 성공 감사 · 끝나면 ID만으로 되돌림', async () => {
  // 시험 API에 모의 IdP SAML 값(scripts/playwright-reporters.mjs mockIdpServerEnv — 비밀 폴더 · 인증서 · 발급자 · SP)이 있어 IdP 주소만으로 SSO만을 저장할 수 있다
  const sso = mockIdpSsoEnv('saml');
  const setPolicy = async (mode: 'local' | 'sso', breakGlassNets: string[]) => {
    const p = await okGet('tadm', '/auth/policy');
    return okCall('tadm', 'PUT', '/auth/policy', { mode, sso: mode === 'local' ? null : { protocol: 'saml', entryUrl: sso.entryUrl }, breakGlassNets }, { 'If-Match': String(p.rev) });
  };
  // 접속 주소를 IPv4로 고정(F-1504) — 웹 프록시(localhost)를 거치면 기기 설정에 따라 ::1이 기록돼 허용 망(IPv4/32) 성공 검증에 닿지 못한다.
  // API(0.0.0.0 — IPv4)에 127.0.0.1로 바로 붙고, 출처 검사(Origin host = Host)를 맞추려고 Origin도 같은 주소로 보낸다.
  const api4 = `http://127.0.0.1:${Number(process.env.API_PORT || 4310)}`;
  const anon = await request.newContext({ baseURL: api4, extraHTTPHeaders: { origin: api4 } });
  const bg = (id: string, why: string) => anon.post('/api/v1/auth/break-glass', { data: { id, password: testPassword(), why } });
  const audits = async (): Promise<Array<{ act: string; ip: string | null }>> => ((await okGet('tadm', '/audit/events?limit=100')) as { items: Array<{ act: string; ip: string | null }> }).items;
  try {
    // 허용 망 밖(시험은 이 기기 주소 — 10.255.255.0/24 밖)
    await setPolicy('sso', ['10.255.255.0/24']);
    for (const id of ['tmod', 'tda', 'town', 'taud', 'tview']) {
      const why = `권한 감사 ${id} ${RUN}`;
      const r = await bg(id, why);
      expect.soft(r.status(), `${id} SSO만 비상 로그인`).toBe(403);
      expect.soft(((await r.json()) as { code: string }).code, `${id} 코드`).toBe('AUTH_SSO_ONLY');
      const hit = (await audits()).find((a) => a.act === '비상 로그인 거절' && JSON.stringify(a).includes(why));
      expect.soft(JSON.stringify(hit ?? null), `${id} 거절 감사(Admin 아님)`).toContain('not_admin');
    }
    const outWhy = `권한 감사 망 밖 ${RUN}`;
    const out = await bg('tadm', outWhy);
    expect(out.status(), 'Admin이라도 허용 망 밖이면 403').toBe(403);
    expect(((await out.json()) as { code: string }).code).toBe('AUTH_SSO_ONLY');
    const outHit = (await audits()).find((a) => a.act === '비상 로그인 거절' && JSON.stringify(a).includes(outWhy));
    expect(JSON.stringify(outHit ?? null), '거절 감사(망 밖)').toContain('network');
    expect((await anon.get('/api/v1/auth/me')).status(), '거절 뒤 세션 없음').toBe(401);

    // 허용 망 제한은 켠 채 — 거절 감사에 남은 실제 접속 주소(IPv4)를 넣은 허용 망에서 지정 Admin 성공 · 감사 ‘관리자 비상 로그인’(사유)(시험 계획 §1 T9 · ux/14 103줄)
    const reqIp = (outHit?.ip ?? '').replace(/^::ffff:/i, '');
    expect(reqIp, '거절 감사의 접속 주소(IPv4 — 127.0.0.1로 붙음)').toBe('127.0.0.1');
    expect(reqIp, '거절 감사의 접속 주소(IPv4)').toMatch(/^\d{1,3}(\.\d{1,3}){3}$/);
    const nets = ['10.255.255.0/24', `${reqIp}/32`];
    await setPolicy('sso', nets);
    expect((await okGet('tadm', '/auth/policy')).breakGlassNets, '허용 망 저장').toEqual(nets);
    const okWhy = `권한 감사 성공 ${RUN}`;
    const ok = await bg('tadm', okWhy);
    expect(ok.status(), 'Admin 비상 로그인').toBe(200);
    const okHit = (await audits()).find((a) => a.act === '관리자 비상 로그인' && JSON.stringify(a).includes(okWhy));
    expect(okHit, '성공 감사 ‘관리자 비상 로그인’').toBeTruthy();
    const me = await anon.get('/api/v1/auth/me');
    expect(me.status()).toBe(200);
    expect(((await me.json()) as { id: string }).id).toBe('tadm');
  } finally {
    // 정책 복원은 anon 정리가 실패해도 반드시(F-1503 — 중첩 finally)
    try {
      await anon.dispose();
    } finally {
      await setPolicy('local', []);
    }
  }
  expect((await okGet('tadm', '/auth/policy')).mode, '되돌림').toBe('local');
});

/* ───────────── 볼 수 없는 번호 · 이름이 새는 곳 ───────────── */

test('볼 수 없는 신청 번호 · 이름 · 시스템 코드 — 알림 · 결재 목록 · 감사 · 관리 요청 목록에 새지 않음', async () => {
  test.setTimeout(90_000);
  // 관리 변경 요청(높은 역할) — 받는 사람 tmodin · 신청자 tadm · 확인자 town/town2만 안다
  const r = await okCall('tadm', 'PATCH', '/users/tmodin', { roles: ['modeler', 'owner'], systems: ['ERP'] });
  const no: string = (await arOf('town', r.adminRequest.id)).no;
  try {
    for (const id of ['tmod', 'tda', 'taud', 'tview', 'tbiz']) {
      const n = JSON.stringify(await okGet(id, '/notifications?limit=100'));
      expect.soft(n, `${id} 알림에 ${no}`).not.toContain(no);
      const ap = JSON.stringify(await okGet(id, '/approvals?box=all&limit=200'));
      expect.soft(ap, `${id} 결재 목록에 ${no}`).not.toContain(no);
      denied(await get(id, `/admin-requests?q=${no}`), `${id} 관리 요청 목록`, 403);
    }
    // RQMS 전용 문서 · 영역 이름 — 외주 tmod(ERP)에게 안 보임
    const rq = await okCall('tadm', 'POST', '/systems/RQMS/areas', { name: `감사비밀영역${RUN}` });
    for (const p of ['/notifications?limit=100', '/approvals?box=all&limit=200', `/search?q=${encodeURIComponent(`감사비밀영역${RUN}`)}`]) {
      const x = await get('tmod', p);
      expect.soft(x.raw, `tmod ${p}에 RQMS 영역 이름`).not.toContain(`감사비밀영역${RUN}`);
    }
    denied(await get('tmod', `/areas/${rq.id}`), 'tmod RQMS 영역 직접', [403, 404]);
  } finally {
    await decide('town', r.adminRequest.id, 'reject');
  }
});
