// 결재 권한 기준표 칸(appr.da · appr.biz · appr.final · appr.viewall)과 결재 행위 사례(acts) — 실제 문서 · 실제 API(T-P3-951 · F-270).
// 기준 = perm-matrix.json(고치지 않음). 단계마다 문서를 하나씩 만들어 두고 계정마다 판정한다:
//  - 허용 칸: 문서를 볼 수 있고(GET 200) actions.approve = true. 서버는 이 값을 승인과 같은 함수로 쓰기 없이 판정한다(approvals.service actionsOf).
//    실제 승인은 문서를 다음 단계로 올리는 준비(advance)가 tda · tda2 · tbiz · town으로 한다.
//  - 거부 칸: 지금 rev로 실제 승인을 보낸다 → 403(권한 · 결재선) 또는 404(볼 수 없는 문서 — 설계 §13.2 존재 숨김). 끝나고 문서가 그대로인지 본다.
//  - appr.viewall: 끝난 문서 GET 200 / 404. 신청자라서 보이는 것과 섞이지 않게 신청자는 허용 칸의 계정(tmulti)이다.
// 요구사항관리 문서: 담당이 요구사항관리인 모델러가 시험 계정에 없어 tmodin · tmulti의 담당을 잠깐 넓혀 신청한 뒤 되돌린다.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { mkArea, startFixedCollab, submitArea } from '../fixtures/area-admin-data';
import { apiLogin, makeSystem, requestDict } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';
import matrix from './perm-matrix.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

type Cell = { account: string; perm: string; target: string; allow: boolean; reason?: string };
type Act = { account: string; case: string; allow: boolean };
type Step = 'da' | 'biz' | 'final';
const ROOT = resolve(__dirname, '../..');
/** 로그인해 쓸 수 있는 계정(중지 · 기한 지남 · 임시 비밀번호는 따로) */
const BLOCKED: Record<string, { status: number; code: string }> = {
  tstop: { status: 401, code: 'AUTH_ACCOUNT_STOPPED' },
  texp: { status: 401, code: 'AUTH_ACCOUNT_EXPIRED' },
};
const LIVE = TEST_ACCOUNTS.map((a) => a.id).filter((id) => !BLOCKED[id] && id !== 'tdatmp');

let baseURL = '';
let collab: CollabHandle | null = null;
const doc: Record<string, string> = {};
const ran = { allow: 0, deny: 0, blocked: 0 };

test.afterAll(async () => {
  console.log(`결재 칸 요청 ${JSON.stringify(ran)}`);
  await stopCollab(collab);
});
resetScenarioBeforeAll();

const login = (id: string): Promise<APIRequestContext> => apiLogin(baseURL, id);
async function withUser<T>(id: string, fn: (c: APIRequestContext) => Promise<T>): Promise<T> {
  const c = await login(id);
  try {
    return await fn(c);
  } finally {
    await c.dispose();
  }
}
type DocDto = { id: string; step: string; rev: number; line?: string[]; actions: { approve: boolean } };
const read = (c: APIRequestContext, id: string) => c.get(`/api/v1/approvals/${id}`);
async function advance(id: string, who: string): Promise<DocDto> {
  return withUser(who, async (c) => {
    const d = (await (await read(c, id)).json()) as DocDto;
    const r = await c.post(`/api/v1/approvals/${id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { why: '권한 감사 준비' }, timeout: 120_000 });
    expect(r.status(), `${id} ${d.step} 승인(${who}) — ${await r.text()}`).toBe(200);
    return (await r.json()) as DocDto;
  });
}
const patchUser = (id: string, data: Record<string, unknown>) =>
  withUser('tadm', async (c) => {
    const r = await c.patch(`/api/v1/users/${id}`, { headers: { 'idempotency-key': randomUUID() }, data });
    expect(r.status(), `${id} 바꾸기 ${JSON.stringify(data)} — ${await r.text()}`).toBe(200);
  });
const word = (n: string, abbr: string) => [{ key: 'k', kind: 'word' as const, op: 'add' as const, name: `권감${n}`, abbr, after: { eng: abbr, description: '권한 감사' } }];

test.beforeAll(async ({}, info) => {
  test.setTimeout(420_000);
  baseURL = info.project.use.baseURL!;
  collab = await startFixedCollab();
  await makeSystem(baseURL, 'ERP', '통합ERP');
  await makeSystem(baseURL, 'RQMS', '요구사항관리');
  // 사전 문서
  doc['dict@da'] = (await requestDict(baseURL, '권감 da', word('가', 'QZXA'), 'none')).id;
  doc['dict@final'] = (await requestDict(baseURL, '권감 final', word('나', 'QZXB'), 'da')).id;
  doc['dict@done'] = (await requestDict(baseURL, '권감 done', word('다', 'QZXC'), 'done', 'tmulti')).id;
  // town2가 신청한 사전 문서 — 기관 담당자는 신청 권한이 없어 잠깐 모델러를 겸한다
  await patchUser('town2', { roles: ['owner', 'modeler'] });
  doc['dict@final:town2'] = (await requestDict(baseURL, '권감 town2', word('라', 'QZXD'), 'none', 'town2')).id;
  await patchUser('town2', { roles: ['owner'] });
  expect((await advance(doc['dict@final:town2'], 'tda')).step).toBe('final');

  // 모델 문서
  const area: Record<string, string> = {};
  await withUser('tadm', async (adm) => {
    for (const k of ['biz1', 'biz2', 'biz3', 'plain', 'done']) area[k] = await mkArea(adm, 'ERP', { name: `권감 ERP ${k}` });
    for (const k of ['r1', 'r2', 'rdone']) area[k] = await mkArea(adm, 'RQMS', { name: `권감 RQMS ${k}` });
    // 요구사항관리는 최종 승인을 할 기관 담당자가 없다(시험 계정 모두 통합ERP) — 끝낼 문서를 위해 이 시스템의 최종 승인을 끈다
    const s = await adm.get('/api/v1/systems/RQMS');
    const r = await adm.patch('/api/v1/systems/RQMS', { headers: { 'If-Match': String(((await s.json()) as { rev: number }).rev), 'idempotency-key': randomUUID() }, data: { finalModel: false, why: '권한 감사 — RQMS 기관 담당자 없음' } });
    expect(r.status(), `RQMS 최종 승인 끔 — ${await r.text()}`).toBe(200);
    // P4(R-01): 끄기는 느슨해지는 변경 — 기관 담당자 확인 뒤 적용
    const ar = ((await r.json()) as { adminRequest: { id: string } | null }).adminRequest;
    expect(ar, 'RQMS 최종 승인 끄기 = 확인 요청').toBeTruthy();
    await withUser('town', async (own) => {
      const x = (await (await own.get(`/api/v1/admin-requests/${ar!.id}`)).json()) as { rev: number };
      const c = await own.post(`/api/v1/admin-requests/${ar!.id}/confirm`, { headers: { 'If-Match': String(x.rev) } });
      expect(c.status(), `RQMS 최종 승인 끄기 확인 — ${await c.text()}`).toBe(200);
    });
    expect(((await (await adm.get('/api/v1/systems/RQMS')).json()) as { finalModel: boolean }).finalModel).toBe(false);
  });
  // tbiz 할당 = biz1 ~ biz3(E2E 시드 명령 — D-044)
  execFileSync(process.execPath, ['scripts/e2e-seed-user-areas.mjs', '--user', 'tbiz', '--area', [area.biz1, area.biz2, area.biz3].join(',')], { cwd: ROOT, stdio: 'pipe' });
  const submit = (who: string, k: string) => withUser(who, (c) => submitArea(c, area[k]!, `권감 ${k}`)).then((d) => d.id);
  doc['ERP@da'] = await submit('tmod', 'biz1');
  doc['ERP@biz'] = await submit('tmod', 'biz2');
  expect((await advance(doc['ERP@biz'], 'tda')).step).toBe('biz');
  doc['ERP@final'] = await submit('tmod', 'biz3');
  expect((await advance(doc['ERP@final'], 'tda')).step).toBe('biz');
  expect((await advance(doc['ERP@final'], 'tbiz')).step).toBe('final');
  doc['ERP@da:tmulti'] = await submit('tmulti', 'plain');
  doc['ERP@done'] = await submit('tmulti', 'done');
  expect((await advance(doc['ERP@done'], 'tda')).step).toBe('final');
  expect((await advance(doc['ERP@done'], 'town')).step).toBe('done');
  await patchUser('tmodin', { systems: ['ERP', 'RQMS'] });
  doc['RQMS@da'] = await submit('tmodin', 'r1');
  await patchUser('tmodin', { systems: ['ERP'] });
});

/** 계정이 이 문서의 이 단계를 승인할 수 있나 — 허용은 actions.approve, 거부는 실제 승인 요청 */
async function judge(c: APIRequestContext, id: string, docKey: string, step: Step, allow: boolean, at: string): Promise<void> {
  const g = await read(c, doc[docKey]!);
  const d = g.status() === 200 ? ((await g.json()) as DocDto) : null;
  if (allow) {
    ran.allow++;
    expect.soft(g.status(), `${at}: 허용인데 문서가 안 보임`).toBe(200);
    expect.soft(d?.step, `${at}: 단계`).toBe(step);
    expect.soft(d?.actions.approve, `${at}: 승인할 수 있음`).toBe(true);
    return;
  }
  ran.deny++;
  const rev = await withUser('tda', async (t) => ((await (await read(t, doc[docKey]!)).json()) as DocDto).rev).catch(() => undefined);
  const r = await c.post(`/api/v1/approvals/${doc[docKey]}/approve`, { headers: { 'If-Match': String(rev ?? d?.rev ?? 1) }, data: { step, why: '권한 감사 — 막혀야 함' } });
  const body = (await r.json().catch(() => null)) as { code?: string; message?: string } | null;
  const hidden = g.status() === 404;
  // 볼 수 없는 문서는 없는 문서와 같다(404) · 승인 권한이 아예 없는 역할은 가드가 먼저 403 · 단계가 다르면(그 단계가 없는 문서) 409
  const step409 = d !== null && d.step !== step;
  if (!step409) expect.soft(d?.actions.approve ?? false, `${at}: 승인 단추`).toBe(false);
  expect.soft(hidden ? [403, 404] : step409 ? [403, 409] : [403], `${at}: 거부인데 ${r.status()} ${body?.code}`).toContain(r.status());
  expect.soft(body?.message ?? '', `${at}: 이유`).toMatch(/\S/);
}
async function blocked(id: string): Promise<boolean> {
  const b = BLOCKED[id];
  if (!b) return false;
  const c = await request.newContext({ baseURL });
  const r = await c.post('/api/v1/auth/login', { data: { id, password: process.env.TEST_PASSWORD ?? '' } });
  expect(r.status(), `${id} 로그인`).toBe(b.status);
  expect(await r.json()).toMatchObject({ code: b.code });
  for (const k of Object.keys(doc)) expect((await c.post(`/api/v1/approvals/${doc[k]}/approve`, { headers: { 'If-Match': '1' }, data: {} })).status()).toBe(401);
  await c.dispose();
  return true;
}

const TARGET: Record<string, Record<string, [string, Step]>> = {
  'appr.da': { 'doc:dict': ['dict@da', 'da'], 'doc:model:ERP': ['ERP@da', 'da'], 'doc:model:RQMS': ['RQMS@da', 'da'] },
  'appr.biz': { 'doc:dict': ['dict@da', 'biz'], 'doc:model:ERP': ['ERP@biz', 'biz'], 'doc:model:RQMS': ['RQMS@da', 'biz'] },
  'appr.final': { 'doc:dict': ['dict@final', 'final'], 'doc:model:ERP': ['ERP@final', 'final'], 'doc:model:RQMS': ['RQMS@da', 'final'] },
};
const ACTS: Record<string, [string, Step]> = {
  'da:model:ERP:req=tmod': ['ERP@da', 'da'],
  'da:model:ERP:req=tmulti': ['ERP@da:tmulti', 'da'],
  'final:model:ERP:req=tmod,da=tda': ['ERP@final', 'final'],
  'final:dict:req=town2,da=tda': ['dict@final:town2', 'final'],
  'biz:model:ERP:req=tmod,da=tda': ['ERP@biz', 'biz'],
};

test('표가 빠짐없다 — 기준표의 결재 칸 · 결재 행위 사례가 모두 시험에 있다', () => {
  const cells = (matrix.perms as Cell[]).filter((c) => /^appr\.(da|biz|final)$/.test(c.perm));
  for (const c of cells) expect(TARGET[c.perm]?.[c.target], `${c.perm} ${c.target}`).toBeDefined();
  const cases = new Set((matrix.acts as Act[]).map((c) => c.case));
  const later = ['da:model:ERP:req=tmulti:selfOff', 'biz:model:RQMS:req=tmodin,da=tda2', 'final:model:RQMS:req=tmodin,da=tda2'];
  expect([...cases].sort()).toEqual([...Object.keys(ACTS), ...later].sort());
});

for (const id of LIVE) {
  test(`결재 칸 · 행위 — ${id}`, async () => {
    test.setTimeout(120_000);
    await withUser(id, async (c) => {
      for (const x of (matrix.perms as Cell[]).filter((y) => y.account === id && TARGET[y.perm])) {
        const [k, step] = TARGET[x.perm]![x.target]!;
        await judge(c, id, k, step, x.allow, `${id} · ${x.perm} · ${x.target}`);
      }
      for (const x of (matrix.acts as Act[]).filter((y) => y.account === id && ACTS[y.case])) {
        const [k, step] = ACTS[x.case]!;
        await judge(c, id, k, step, x.allow, `${id} · ${x.case}`);
      }
      for (const x of (matrix.perms as Cell[]).filter((y) => y.account === id && y.perm === 'appr.viewall' && y.target !== 'done:model:RQMS')) {
        const s = (await read(c, doc[x.target === 'done:dict' ? 'dict@done' : 'ERP@done']!)).status();
        if (x.allow) ran.allow++;
        else ran.deny++;
        expect.soft(s, `${id} · 끝난 문서 ${x.target}`).toBe(x.allow ? 200 : 404);
      }
    });
  });
}

test('결재 칸 · 행위 — tstop · texp 로그인 거부 · tdatmp 변경 전용 세션', async () => {
  for (const id of Object.keys(BLOCKED)) expect(await blocked(id)).toBe(true);
  await withUser('tdatmp', async (c) => {
    for (const k of Object.keys(doc)) {
      ran.blocked++;
      const r = await c.post(`/api/v1/approvals/${doc[k]}/approve`, { headers: { 'If-Match': '1' }, data: {} });
      expect.soft(r.status(), `tdatmp ${k}`).toBe(403);
      expect.soft(await r.json()).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
      expect.soft((await read(c, doc[k]!)).status(), `tdatmp ${k} 보기`).toBe(403);
    }
  });
});

test('자기 승인 끔 — 신청자 tmulti는 자기 문서를 승인하지 못하고 tda만 할 수 있다(da:model:ERP:req=tmulti:selfOff)', async () => {
  await withUser('tadm', async (adm) => {
    const p = (await (await adm.get('/api/v1/approval-policy')).json()) as { ver: number; finalDict: boolean };
    const r = await adm.put('/api/v1/approval-policy', { headers: { 'If-Match': String(p.ver), 'idempotency-key': randomUUID() }, data: { finalDict: p.finalDict, selfAppr: false, why: '권한 감사 — 자기 승인 끔' } });
    expect(r.status(), await r.text()).toBe(200);
  });
  for (const id of LIVE) {
    const x = (matrix.acts as Act[]).find((y) => y.account === id && y.case === 'da:model:ERP:req=tmulti:selfOff')!;
    await withUser(id, (c) => judge(c, id, 'ERP@da:tmulti', 'da', x.allow, `${id} · ${x.case}`));
  }
});

test('요구사항관리 문서 — tda2 승인 뒤 업무 검토 · 최종 승인은 아무도 못 한다(biz · final:model:RQMS) · 끝난 문서 보기(appr.viewall)', async () => {
  const d = await advance(doc['RQMS@da']!, 'tda2');
  expect(d.step, '최종 승인을 끈 시스템 — DA 승인으로 끝').toBe('done');
  for (const id of LIVE) {
    await withUser(id, async (c) => {
      const x = (matrix.perms as Cell[]).find((y) => y.account === id && y.perm === 'appr.viewall' && y.target === 'done:model:RQMS')!;
      if (id !== 'tmodin') expect.soft((await read(c, doc['RQMS@da']!)).status(), `${id} · 끝난 요구사항관리 문서`).toBe(x.allow ? 200 : 404);
      for (const step of ['biz', 'final'] as const) {
        expect.soft((matrix.acts as Act[]).find((y) => y.account === id && y.case === `${step}:model:RQMS:req=tmodin,da=tda2`)!.allow).toBe(false);
        ran.deny++;
        const r = await c.post(`/api/v1/approvals/${d.id}/approve`, { headers: { 'If-Match': String(d.rev) }, data: { step, why: '권한 감사' } });
        expect.soft([403, 404, 409], `${id} · ${step}:model:RQMS → ${r.status()}`).toContain(r.status());
      }
    });
  }
});

test('거부만 받은 문서는 그대로다 — 단계 · 신청번호', async () => {
  await withUser('tda', async (c) => {
    for (const [k, step] of [['dict@da', 'da'], ['dict@final', 'final'], ['dict@final:town2', 'final'], ['ERP@da', 'da'], ['ERP@biz', 'biz'], ['ERP@final', 'final'], ['ERP@da:tmulti', 'da']] as const) {
      expect.soft(((await (await read(c, doc[k]!)).json()) as DocDto).step, k).toBe(step);
    }
  });
});
