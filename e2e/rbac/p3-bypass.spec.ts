// P3 권한 우회 감사(T-P3-951) — R-04 · R-19 · R-24 · R-27 · R-28 + 엑셀 묶음 · 공통표준 · 후보 · 공표 · 개인정보 목록 · 알림 · 코드 · 세션 회수 · 볼 수 없는 신청 번호.
// 안 되어야 할 것을 실제 API로 시도하고, 막힌 뒤 값이 그대로인지까지 본다. 자료는 API · 화면으로만 만든다(DB 직접 쓰기 없음).
// 맨 끝 ‘발견’ 묶음은 감사에서 찾은 문제의 재현이다 — 고쳐질 때까지 실패로 둔다.
import { randomUUID } from 'node:crypto';
import type { ChildProcess } from 'node:child_process';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { readyBatch, settled, type Batch } from '../fixtures/dict-batch-data';
import { WORD_HEAD, smallXlsx } from '../fixtures/dict-batch-xlsx';
import { bookXlsx, seedRows, wordRow } from '../fixtures/common-book';
import { startImportWorker, stopImportWorker } from '../fixtures/import-worker';
import { confirmArea, mkArea, startFixedCollab } from '../fixtures/area-admin-data';
import { apiLogin, makeSystem, pageAs, requestDict, search, type Item } from '../fixtures/p3cov-data';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { stopCollab, type CollabHandle } from '../scenarios/collab-server';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

let baseURL = '';
let worker: ChildProcess | null = null;
let collab: CollabHandle | null = null;
const api: Record<string, APIRequestContext> = {};
const AREA: Record<string, string> = {};
const ID: Record<string, string> = {};

test.afterAll(async () => {
  for (const c of Object.values(api)) await c.dispose();
  stopImportWorker(worker);
  await stopCollab(collab);
});
resetScenarioBeforeAll();

const key = () => ({ 'Idempotency-Key': randomUUID() });
type Res = { status: number; code: string | undefined; raw: string; body: any };
async function call(id: string, method: string, path: string, data?: unknown, headers: Record<string, string> = {}): Promise<Res> {
  const r = await api[id]!.fetch(`/api/v1${path}`, { method, headers: { ...(method === 'GET' ? {} : key()), ...headers }, ...(data === undefined ? {} : { data: data as Record<string, unknown> }), timeout: 120_000 });
  const raw = await r.text();
  let body: any = null;
  try {
    body = JSON.parse(raw);
  } catch {
    /* 파일 응답 */
  }
  return { status: r.status(), code: body?.code, raw, body };
}
const get = (id: string, path: string) => call(id, 'GET', path);
async function okGet(id: string, path: string): Promise<any> {
  const r = await get(id, path);
  expect(r.status, `${id} GET ${path} — ${r.raw.slice(0, 200)}`).toBe(200);
  return r.body;
}
function denied(r: Res, statuses: number[], what: string, code?: string) {
  expect.soft(statuses, `${what} → ${r.status} ${r.code}`).toContain(r.status);
  if (code) expect.soft(r.code, what).toBe(code);
}
const dictItem = (x: Record<string, unknown>) => x as unknown as Item;
const post = (id: string, title: string, items: unknown[]) => call(id, 'POST', '/approvals', { type: 'dict', basket: `RB-${randomUUID()}`, title, why: '권한 감사', items });
const patchUser = async (id: string, data: Record<string, unknown>) => {
  const r = await call('tadm', 'PATCH', `/users/${id}`, data);
  expect(r.status, `${id} 바꾸기 — ${r.raw}`).toBe(200);
};
const relogin = async (id: string) => {
  await api[id]?.dispose();
  api[id] = await apiLogin(baseURL, id);
};
const newType = (ab: string, name: string, scope: string) => ({ kind: 'add', dbms: null, scope, ab, name, arg: '', phys: { Oracle: `${ab}DOC` }, description: '', why: '권한 감사' });
async function typeOf(id: string, ab: string): Promise<Res> {
  return get(id, `/types/${ab}`);
}

test.beforeAll(async ({}, info) => {
  test.setTimeout(420_000);
  baseURL = info.project.use.baseURL!;
  worker = await startImportWorker();
  collab = await startFixedCollab();
  await makeSystem(baseURL, 'ERP', '통합ERP');
  await makeSystem(baseURL, 'RQMS', '요구사항관리');
  for (const id of ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tmulti', 'tbiz']) api[id] = await apiLogin(baseURL, id);
  AREA.erp = await mkArea(api.tadm!, 'ERP', { name: '권우회 ERP' });
  // 사전: 공통 단어(변경 신청 대상) · 요구사항관리 전용 코드 · 전용 도메인
  await requestDict(baseURL, '권우회 준비', [dictItem({ key: 'w', kind: 'word', op: 'add', name: '권우회단어', abbr: 'QZWH', after: { eng: 'QZWH', description: '앞 설명' } })]);
  await requestDict(baseURL, '권우회 전용', [
    dictItem({ key: 'c', kind: 'code', op: 'add', name: '권우회비밀코드', abbr: 'QZSEC_CD', after: { scope: 'system', targetSystem: 'RQMS', ownType: 'CHAR', ownLength: 1, values: [{ value: 'A', meaning: '권우회비밀값' }] } }),
    dictItem({ key: 'd', kind: 'domain', op: 'add', name: '금액N27', after: { dataType: 'NUMERIC', length: 27, scope: 'system', targetSystem: 'RQMS' } }),
  ], 'done', 'tda2');
  const f = await search(baseURL, '권우회');
  ID.word = f.find((x) => x.kind === 'word')!.id;
  ID.code = f.find((x) => x.kind === 'code')!.id;
});

// ── R-04 ──
test('[R-04] Admin은 표준 내용을 바꾸지 못한다 — 실제 타입 · 도메인 그룹 · 사전 항목에 올바른 버전으로 보내도 403, 값 그대로 · DA는 된다', async () => {
  const g = await call('tda', 'POST', '/domain-groups', { name: '권우회그룹', description: '앞', why: '준비' });
  expect(g.status, g.raw).toBeLessThan(300);
  const gid = g.body.id as string, grev = String(g.body.rev);
  const t = await call('tda', 'POST', '/types', newType('ZQ', '권우회타입', '공통'));
  expect(t.status, t.raw).toBe(201);
  const rev = String(t.body.type.rev);
  const before = [(await typeOf('tda', 'ZQ')).raw, (await get('tda', `/domain-groups/${gid}`)).raw, (await get('tda', `/dictionary/word/${ID.word}`)).raw];
  const edit = { ab: 'ZQ', name: '바뀜', arg: '', phys: { Oracle: 'X' }, description: '', why: '우회' };
  const tries: Array<[string, string, unknown, string?]> = [
    ['POST', '/types', newType('ZP', '우회타입', '공통')],
    ['PUT', '/types/ZQ', edit, rev],
    ['POST', '/types/ZQ/status', { status: '중지', why: '우회' }, rev],
    ['POST', '/types/ZQ/move', { to: 'ZR', why: '우회' }, rev],
    ['POST', '/types/ZQ/promote', { to: 'Y', why: '우회' }, rev],
    ['POST', '/domain-groups', { name: '우회그룹', description: '우회', why: '우회' }],
    ['PATCH', `/domain-groups/${gid}`, { name: '우회이름', description: '우회', why: '우회' }, grev],
    ['POST', `/domain-groups/${gid}/status`, { status: 'retired', why: '우회' }, grev],
    ['POST', `/dictionary/word/${ID.word}/purge`, { confirmName: '권우회단어', why: '우회' }, '1'],
    ['POST', '/approvals', { type: 'dict', basket: 'x', title: '우회', why: '우회', items: [] }],
    ['POST', '/publications', { why: '우회', targetHash: '0'.repeat(64) }, '0'],
  ];
  for (const id of ['tadm', 'tmod', 'tbiz', 'town', 'taud', 'tview']) {
    for (const [m, p, b, v] of tries) {
      if (p === '/approvals' && ['tmod', 'tbiz'].includes(id)) continue; // 신청 권한이 있는 역할
      denied(await call(id, m, p, b, v ? { 'If-Match': v } : {}), [403], `${id} ${m} ${p}`, 'FORBIDDEN');
    }
  }
  expect([(await typeOf('tda', 'ZQ')).raw, (await get('tda', `/domain-groups/${gid}`)).raw, (await get('tda', `/dictionary/word/${ID.word}`)).raw]).toEqual(before);
  expect((await typeOf('tda', 'ZP')).status).toBe(404);
  const done = await call('tda', 'PUT', '/types/ZQ', { ...edit, name: '권우회타입이' }, { 'If-Match': rev });
  expect(done.status, `DA는 고친다 — ${done.raw}`).toBe(200);
});

// ── R-19 ──
test('[R-19] 검수 기준은 DA · Admin만 저장한다(모두 읽기) · DA는 담당 시스템에만 영역을 만든다 · 설정 화면은 Admin만', async ({ browser }) => {
  test.setTimeout(180_000);
  const save = async (id: string) => {
    const cur = await okGet(id, '/rule-policy');
    const body = structuredClone(cur.body);
    let imp = await call(id, 'POST', '/rule-policy/impacts', { body });
    if (imp.status >= 400) return imp;
    for (let i = 0; i < 60 && imp.body.state !== 'done'; i++) {
      await new Promise((r) => setTimeout(r, 1_000));
      imp = await get(id, `/rule-policy/impacts/${imp.body.id}`);
    }
    return call(id, 'PUT', '/rule-policy', { body, impactId: imp.body.id, ack: true }, { 'If-Match': String(cur.ver) });
  };
  const ver = (await okGet('tda', '/rule-policy')).ver as number;
  for (const id of ['tmod', 'tmodin', 'tbiz', 'town', 'taud', 'tview']) {
    const cur = await okGet(id, '/rule-policy');
    denied(await call(id, 'PUT', '/rule-policy', { body: cur.body, impactId: '1', ack: true }, { 'If-Match': String(cur.ver) }), [403], `${id} 저장`, 'FORBIDDEN');
    denied(await call(id, 'POST', '/rule-policy/impacts', { body: cur.body }), [403], `${id} 영향`, 'FORBIDDEN');
  }
  expect((await okGet('tda', '/rule-policy')).ver, '거부 뒤 판 그대로').toBe(ver);
  // 바뀐 것이 없는 저장이라 판을 올리지 않을 수 있다 — 권한으로 막히지 않는 것만 본다
  for (const id of ['tda', 'tadm']) {
    const r = await save(id);
    expect([401, 403], `${id} 저장 ${r.status} ${r.raw.slice(0, 150)}`).not.toContain(r.status);
    expect(r.status).toBeLessThan(500);
  }
  const mk = (id: string, sys: string) => call(id, 'POST', `/systems/${sys}/areas`, { name: `권우회 ${id}` });
  expect((await mk('tda', 'ERP')).status, 'DA 담당 시스템 영역').toBe(201);
  denied(await mk('tda', 'RQMS'), [403], 'tda 담당 밖 영역', 'FORBIDDEN_SCOPE');
  denied(await mk('town', 'ERP'), [403], 'town 영역', 'FORBIDDEN');
  // 화면 — DA는 검수 기준을 고치고, 설정(/settings)은 Admin만(resolution-rbac-r2 최종 결정)
  for (const [id, readOnly, settings] of [['tda', false, false], ['tadm', false, true], ['tmod', true, false]] as const) {
    const p = await pageAs(browser, baseURL, id);
    await p.goto('/rules');
    await expect(p.getByRole('heading', { level: 1, name: '검수 기준' })).toBeVisible();
    await expect(p.locator('#r-ro'), `${id} 조회 전용 띠`).toHaveCount(readOnly ? 1 : 0);
    await p.goto('/settings');
    if (settings) await expect(p.getByRole('tab', { name: '시스템', exact: true })).toBeVisible();
    else await expect(p, `${id} 설정 주소`).toHaveURL(/\/error\?code=403/);
    await p.context().close();
  }
});

// ── R-24 ──
test('[R-24] 타입 요청 권한이 없으면 ‘타입 추가 요청’ 탭이 없다 — 주소(#reqs)로도 열리지 않고 API도 403', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [id, shown] of [['tmod', true], ['tda', true], ['tview', false], ['tbiz', false], ['town', false], ['tadm', false]] as const) {
    const p = await pageAs(browser, baseURL, id);
    await p.goto('/datatypes#reqs');
    const tabs = p.getByRole('tablist', { name: '데이터 타입 화면' });
    await expect(tabs.getByRole('tab', { name: '논리 타입 · 축약명' })).toBeVisible();
    await expect(tabs.getByRole('tab', { name: /타입 추가 요청/ }), `${id} 탭`).toHaveCount(shown ? 1 : 0);
    if (!shown) {
      await expect(tabs.getByRole('tab', { name: '논리 타입 · 축약명' }), `${id} #reqs → 첫 탭`).toHaveAttribute('aria-selected', 'true');
      await expect(p.locator('#rq-rows')).toHaveCount(0);
      denied(await get(id, '/type-requests'), [403], `${id} 요청 목록`, 'FORBIDDEN');
    }
    await p.context().close();
  }
});

// ── R-27 · R-28 ──
test('[R-27] 시스템 전용 타입은 그 시스템을 맡은 DA만 — 등록 · 수정 · 중지 · 옮기기 · 올리기 · 영향 · 요청 처리 모두 대상 시스템으로 막는다', async () => {
  denied(await call('tda', 'POST', '/types', newType('ZT', '남의타입', 'RQMS')), [403], 'tda RQMS 전용 등록', 'FORBIDDEN_SCOPE');
  const made = await call('tda2', 'POST', '/types', newType('ZT', '요구전용타입', 'RQMS'));
  expect(made.status, made.raw).toBe(201);
  const rev = String(made.body.type.rev);
  const edit = { ab: 'ZT', name: '우회', arg: '', phys: { Oracle: 'X' }, description: '', why: '우회' };
  for (const [m, p, b] of [
    ['PUT', '/types/ZT', edit],
    ['POST', '/types/ZT/status', { status: '중지', why: '우회' }],
    ['POST', '/types/ZT/move', { to: 'ZU', why: '우회' }],
    ['POST', '/types/ZT/promote', { to: 'Y', why: '우회' }],
  ] as const) denied(await call('tda', m, p, b, { 'If-Match': rev }), [403], `tda ${m} ${p}`, 'FORBIDDEN_SCOPE');
  denied(await call('tda', 'POST', '/type-impacts', { act: 'edit', ab: 'ZT', phys: {} }), [403], 'tda 영향', 'FORBIDDEN_SCOPE');
  // 본문에 적용 범위를 끼워 넣어도 저장된 값으로 본다
  const trick = await call('tda', 'PUT', '/types/ZT', { ...edit, scope: 'ERP' }, { 'If-Match': rev });
  denied(trick, [400, 403], 'tda 본문 scope 끼워 넣기');
  expect((await typeOf('tda2', 'ZT')).body.type).toMatchObject({ name: '요구전용타입', rev: Number(rev), scope: 'RQMS' });
  // 요청 — 담당 밖 시스템으로 보내기 · 담당 밖 요청 처리
  denied(await call('tmod', 'POST', '/type-requests', { system: 'RQMS', phys: 'QZD', where: '', why: '우회' }), [403], 'tmod RQMS 요청', 'FORBIDDEN_SCOPE');
  const mine = await call('tmod', 'POST', '/type-requests', { system: 'ERP', phys: 'QZD', where: '권우회', why: '필요' });
  expect(mine.status, mine.raw).toBe(201);
  const rq = mine.body as { id: string; rev: number };
  denied(await call('tda2', 'POST', `/type-requests/${rq.id}/reject`, { why: '우회' }, { 'If-Match': String(rq.rev) }), [403], 'tda2 ERP 요청 거절', 'FORBIDDEN_SCOPE');
  denied(await call('tda2', 'POST', '/types', { ...newType('ZV', '요청우회', '공통'), requestId: rq.id, requestRev: rq.rev }), [403], 'tda2 ERP 요청을 공통 타입 등록으로 닫기', 'FORBIDDEN_SCOPE');
  denied(await call('tmodin', 'POST', `/type-requests/${rq.id}/withdraw`, {}, { 'If-Match': String(rq.rev) }), [404], '남의 요청 회수', 'NOT_FOUND');
  expect((await get('tmodin', '/type-requests')).raw, '남의 요청이 목록에').not.toContain(rq.id);
  expect((await okGet('tda', '/type-requests')).items.find((x: { id: string }) => x.id === rq.id)).toMatchObject({ state: 'open', rev: rq.rev });
  expect((await typeOf('tda', 'ZV')).status).toBe(404);
});

test('[R-28] 참조 영향 · 쓰는 곳은 볼 수 있는 것만 — 남의 시스템 전용 타입 · 도메인은 이름도 수도 없고 ‘일부만’으로 알린다', async () => {
  // 외주 모델러(통합ERP만 보임): 요구사항관리 전용 타입 · 도메인 · 시스템
  const list = (await get('tmod', '/types')).raw;
  expect.soft(list, '전용 타입 이름').not.toContain('요구전용타입');
  denied(await typeOf('tmod', 'ZT'), [404], 'tmod 전용 타입 상세', 'NOT_FOUND');
  expect.soft((await get('tmod', '/type-log')).raw, '변경 기록').not.toContain('요구전용타입');
  expect((await get('tda', '/type-log')).raw, '대조 — 기관 범위는 본다').toContain('요구전용타입');
  const n = await okGet('tda', '/types/N');
  expect(n.domains, '대조 — 기관 범위는 전용 도메인을 본다').toContain('금액N27');
  const seen = await okGet('tmod', '/types/N');
  expect(JSON.stringify(seen)).not.toContain('금액N27');
  expect(JSON.stringify(seen), '시스템 이름').not.toMatch(/요구사항관리|RQMS/);
  expect(seen.partial, '일부만 셌다').toBe(true);
  // 저장 전 영향 미리보기는 DA만 부른다 — 조회 범위를 담당 시스템으로 좁힌 DA(tda → 통합ERP)로
  await patchUser('tda', { viewScope: 'sys', viewWhy: '권한 감사' });
  try {
    await relogin('tda');
    const imp = await call('tda', 'POST', '/type-impacts', { act: 'edit', ab: 'N', phys: { Oracle: 'NUMBER' } });
    expect(imp.status, imp.raw).toBe(200);
    expect(imp.body.partial).toBe(true);
    expect(imp.raw).not.toMatch(/금액N27|요구사항관리|RQMS/);
    expect(imp.body.domains.length, '보이는 도메인 수').toBe(n.domains.length - 1);
  } finally {
    await patchUser('tda', { viewScope: null });
    await relogin('tda');
  }
  const wide = await call('tda', 'POST', '/type-impacts', { act: 'edit', ab: 'N', phys: { Oracle: 'NUMBER' } });
  expect(wide.body.domains, '대조 — 되돌린 뒤').toContain('금액N27');
});

test('남의 시스템 전용 코드 — 외주 모델러에게 목록 · 상세 · 연관 · 코드 그룹 · 다시 진단 · 검사에 이름이 나오지 않는다', async () => {
  for (const p of [`/dictionary/search?kind=all&q=${encodeURIComponent('권우회비밀')}`, '/dictionary/code-groups?system=ERP', '/dictionary/code-groups?system=RQMS']) {
    expect.soft((await get('tmod', p)).raw, `tmod ${p}`).not.toContain('권우회비밀');
  }
  denied(await get('tmod', `/dictionary/code/${ID.code}`), [404], '상세', 'NOT_FOUND');
  for (const p of [`/dictionary/code/${ID.code}/related`]) {
    const r = await get('tmod', p);
    expect.soft(r.raw, p).not.toContain('권우회비밀');
  }
  expect.soft((await call('tmod', 'POST', `/dictionary/code/${ID.code}/rediagnose`, {}, { 'If-Match': '1' })).raw, '다시 진단').not.toContain('권우회비밀');
  const chk = await call('tmod', 'POST', '/dictionary/check', { items: [{ key: 'x', kind: 'code', op: 'change', id: ID.code, name: '짐작', abbr: 'QZG_CD' }] });
  expect.soft(chk.raw, '검사').not.toMatch(/권우회비밀/);
  expect((await get('tmodin', `/dictionary/code/${ID.code}`)).status, '대조 — 기관 범위').toBe(200);
});

// ── 사전 엑셀 일괄 ──
test('남의 엑셀 업로드 묶음 — 본인 · DA만 읽고(원본 · 보정본 · 가이드 · 행 · 계획), 쓰기는 본인만', async () => {
  test.setTimeout(120_000);
  const file = await smallXlsx(WORD_HEAD, [['권우회엑셀', 'QZXL', 'QZXL word', '설명']]);
  const batch: Batch = await readyBatch(api.tmod!, 'word', '권우회.xlsx', file);
  const reads = ['', '/rows', '/plan', '/files/original', '/files/fixed', '/files/guide', '/files/applied'];
  for (const id of ['tmodin', 'tadm', 'tview', 'tbiz', 'town', 'taud']) {
    for (const r of reads) denied(await get(id, `/dict-batches/${batch.id}${r}`), [404], `${id} 읽기 ${r}`, 'NOT_FOUND');
    denied(await get(id, '/dict-batches?who=all'), [403], `${id} 모두 보기`, 'FORBIDDEN');
    expect.soft((await get(id, '/dict-batches')).raw, `${id} 목록`).not.toContain(batch.id);
  }
  for (const r of reads.slice(0, 6)) expect.soft((await get('tda', `/dict-batches/${batch.id}${r}`)).status, `tda 읽기 ${r}`).toBe(200);
  const v = { 'If-Match': String(batch.rev) };
  for (const id of ['tda', 'tda2', 'tmulti', 'tmodin', 'tbiz']) {
    for (const [p, b] of [
      ['fixes', { source: 'cell', edits: [{ n: 1, values: { desc: '우회' } }] }],
      ['submit', { token: '0'.repeat(64), why: '우회', ackWarn: true }],
      ['basket', { n: 1 }],
      ['discard', {}],
      ['revalidate', { holds: false }],
      ['verify', {}],
    ] as const) denied(await call(id, 'POST', `/dict-batches/${batch.id}/${p}`, b, v), [404], `${id} 쓰기 ${p}`, 'NOT_FOUND');
  }
  expect((await okGet('tmod', `/dict-batches/${batch.id}`)).batch).toMatchObject({ rev: batch.rev, status: 'ready' });
});

test('조회만(tview) — 엑셀을 올려 검사는 되지만 고치기 · 바구니 · 신청은 403, 어떤 신청도 못 한다', async () => {
  test.setTimeout(120_000);
  const b = await readyBatch(api.tview!, 'word', '권우회조회.xlsx', await smallXlsx(WORD_HEAD, [['권우회조회', 'QZXV', 'QZXV word', '설명']]));
  const plan = await okGet('tview', `/dict-batches/${b.id}/plan`);
  const v = { 'If-Match': String(b.rev) };
  for (const [p, d] of [['submit', { token: plan.token, why: '우회', ackWarn: true }], ['fixes', { source: 'cell', edits: [{ n: 1, values: { desc: '우회' } }] }], ['basket', { n: 1 }], ['revalidate', { holds: false }], ['verify', {}]] as const) {
    denied(await call('tview', 'POST', `/dict-batches/${b.id}/${p}`, d, v), [403], `tview ${p}`, 'FORBIDDEN');
  }
  denied(await post('tview', '우회', [{ key: 'k', kind: 'word', op: 'add', name: '우회', abbr: 'QZXX' }]), [403], 'tview 표로 등록 · 신청', 'FORBIDDEN');
  denied(await call('tview', 'POST', '/candidates', { items: [{ kind: 'word', name: '우회후보', abbr: '', why: '', places: [] }] }), [403], 'tview 후보 등록', 'FORBIDDEN');
});

// ── 공통표준 새 판 ──
test('공통표준 새 판 — 올리기는 누구나, 고르기 · 보완 · 신청은 DA · Admin의 자기 묶음만. 남의 묶음은 신청 전에는 보이지 않는다', async () => {
  test.setTimeout(240_000);
  const rows = seedRows();
  rows.word.push(wordRow('9차(2026-08)', '권우회공통', 'QZCMN'));
  const book = await bookXlsx(rows);
  const up = async (id: string) => {
    const r = await api[id]!.post('/api/v1/common-batches', { headers: key(), multipart: { ver: '2026.08', file: { name: '공통.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: book } }, timeout: 120_000 });
    expect(r.status(), `${id} 올리기 — ${await r.text()}`).toBe(202);
    const id2 = ((await r.json()) as { id: string }).id;
    await expect.poll(async () => (await okGet(id, `/common-batches/${id2}`)).status, { timeout: 120_000 }).toBe('ready');
    return id2;
  };
  const byMod = await up('tmod');
  ID.common = await up('tadm');
  const cur = await okGet('tadm', `/common-batches/${ID.common}`);
  for (const id of ['tda', 'tmod', 'tview', 'town']) {
    for (const p of ['', '/rows', '/conflicts']) denied(await get(id, `/common-batches/${ID.common}${p}`), [404], `${id} 남의 묶음 ${p}`, 'NOT_FOUND');
    expect.soft((await get(id, '/common-batches')).raw, `${id} 목록`).not.toContain(ID.common);
  }
  const v = { 'If-Match': String(cur.rev) };
  const all = { all: {}, picked: true };
  denied(await call('tda', 'PUT', `/common-batches/${ID.common}/picks`, all, v), [404], 'tda 남의 묶음 고르기', 'NOT_FOUND');
  denied(await call('tda', 'POST', `/common-batches/${ID.common}/submit`, { round: 9, why: '우회' }, v), [404], 'tda 남의 묶음 신청', 'NOT_FOUND');
  denied(await call('tda', 'POST', `/common-batches/${ID.common}/discard`, {}, v), [404], 'tda 남의 묶음 취소', 'NOT_FOUND');
  const m = await okGet('tmod', `/common-batches/${byMod}`);
  for (const [meth, p, b] of [['PUT', 'picks', all], ['POST', 'submit', { round: 9, why: '우회' }]] as const) denied(await call('tmod', meth, `/common-batches/${byMod}/${p}`, b, { 'If-Match': String(m.rev) }), [403], `tmod 자기 묶음 ${p}`, 'FORBIDDEN');
  // 일반 신청으로 공통 항목 바꾸기(공통 잠금)
  const common = (await search(baseURL, '가격')).find((x) => x.kind === 'word' && x.src === 'common')!;
  const lock = await post('tda', '공통 우회', [{ key: 'k', kind: 'word', op: 'change', itemId: common.id, itemVer: common.ver, name: common.name, abbr: common.abbr, after: { description: '우회' } }]);
  expect(lock.status, `공통 항목 변경 신청 — ${lock.raw.slice(0, 200)}`).toBeGreaterThanOrEqual(400);
  expect(lock.status).toBeLessThan(500);
  // 본인은 신청할 수 있다
  const rowsDto = (await okGet('tadm', `/common-batches/${ID.common}/rows?change=add&limit=50`)).items as Array<{ key: string; name: string }>;
  const k = rowsDto.find((x) => x.name === '권우회공통')!;
  const none = await call('tadm', 'PUT', `/common-batches/${ID.common}/picks`, { all: {}, picked: false }, v);
  expect(none.status, none.raw).toBe(200);
  const one = await call('tadm', 'PUT', `/common-batches/${ID.common}/picks`, { keys: [k.key], picked: true }, { 'If-Match': String(none.body.rev) });
  expect(one.status, one.raw).toBe(200);
  const sub = await call('tadm', 'POST', `/common-batches/${ID.common}/submit`, { round: one.body.baseRound + 1, why: '권한 감사' }, { 'If-Match': String(one.body.rev) });
  expect(sub.status, sub.raw).toBe(201);
  ID.commonDoc = sub.body.docId;
  // 신청 뒤: 볼 수 없는 사람에게 문서 번호가 나오지 않는다(묶음 자체는 신청하면 모두에게 — 계약)
  for (const id of ['tview', 'tmod']) {
    for (const p of [`/common-batches/${ID.common}`, '/common-batches', '/common-editions/compare']) expect.soft((await get(id, p)).raw, `${id} ${p}`).not.toContain(ID.commonDoc);
    denied(await get(id, `/approvals/${ID.commonDoc}`), [404], `${id} 문서`, 'NOT_FOUND');
  }
});

// ── 볼 수 없는 신청 번호 · 이름 ──
test('볼 수 없는 신청 — 번호와 제목이 결재 · 검색 · 사전 · 검사 · 후보 · 업로드 · 알림 · 도메인 그룹 응답에 없다', async () => {
  test.setTimeout(120_000);
  const cur = (await search(baseURL, '권우회단어')).find((x) => x.kind === 'word')!;
  const title = '권우회 감춘 제목';
  const d = await post('tmodin', title, [
    { key: 'c', kind: 'word', op: 'change', itemId: cur.id, itemVer: cur.ver, name: cur.name, abbr: cur.abbr, after: { description: '감춘 설명' } },
    { key: 'n', kind: 'word', op: 'add', name: '감춘단어', abbr: 'QZHID', after: { eng: 'hidden', description: '감춘 새 설명' } },
  ]);
  expect(d.status, d.raw).toBe(201);
  ID.hidden = d.body.id;
  const own = await readyBatch(api.tmod!, 'word', '권우회겹침.xlsx', await smallXlsx(WORD_HEAD, [['감춘단어', 'QZHID', 'hidden', '다른 설명'], ['권우회단어', 'QZWH', 'QZWH', '다른 설명']]));
  await call('tmod', 'POST', '/candidates', { items: [{ kind: 'word', name: '감춘단어', abbr: 'QZHID', why: '시험', places: [] }] });
  const q = encodeURIComponent('감춘');
  const paths = [
    '/approvals', '/approvals?box=all', '/approvals?box=mine', '/approvals?box=done', `/search?q=${q}`, `/search?q=${ID.hidden}`,
    `/dictionary/search?q=${encodeURIComponent('권우회')}&kind=all`, `/dictionary/search?q=${q}&kind=all`, `/dictionary/word/${cur.id}`, `/dictionary/word/${cur.id}/related`,
    '/dictionary/changes', '/candidates', `/dict-batches/${own.id}`, `/dict-batches/${own.id}/rows`, `/dict-batches/${own.id}/plan`, '/dict-batches', '/notifications', '/domain-groups',
    '/publication-state', '/publications', '/dictionary/check-context', '/rule-policy/proposals', '/type-log',
  ];
  for (const id of ['tmod', 'tview', 'tadm', 'town2x'].filter((x) => api[x])) {
    for (const p of paths) {
      const r = await get(id, p);
      expect.soft(r.status, `${id} ${p}`).toBeLessThan(500);
      expect.soft(r.raw, `${id} ${p} 신청번호`).not.toContain(ID.hidden);
      expect.soft(r.raw, `${id} ${p} 제목`).not.toContain(title);
      expect.soft(r.raw, `${id} ${p} 신청 내용`).not.toMatch(/감춘 설명|감춘 새 설명/);
    }
    for (const [m, p, b] of [
      ['GET', `/approvals/${ID.hidden}`, undefined], ['POST', `/approvals/${ID.hidden}/comments`, { text: '우회' }], ['POST', `/approvals/${ID.hidden}/recheck`, { exclude: [] }],
    ] as const) denied(await call(id, m, p, b), [404], `${id} ${m} ${p}`, 'NOT_FOUND');
    denied(await call(id, 'POST', `/approvals/${ID.hidden}/withdraw`, { why: '우회' }, { 'If-Match': String(d.body.rev) }), [403, 404], `${id} 회수`);
  }
  for (const p of [`/dict-batches/${own.id}/files/guide`, `/dict-batches/${own.id}/files/fixed`]) expect.soft((await get('tmod', p)).status, p).toBe(200);
  const chk = await call('tmod', 'POST', '/dictionary/check', { items: [{ key: 'x', kind: 'word', op: 'add', name: '감춘단어', abbr: 'QZHID' }, { key: 'y', kind: 'word', op: 'change', id: cur.id, name: cur.name, abbr: cur.abbr }] });
  expect(chk.status, chk.raw).toBe(200);
  expect(chk.raw).not.toContain(ID.hidden);
  const dup = await post('tmod', '겹치는 신청', [{ key: 'c', kind: 'word', op: 'change', itemId: cur.id, itemVer: cur.ver, name: cur.name, abbr: cur.abbr, after: { description: '겹침' } }]);
  expect(dup.status, dup.raw).toBeGreaterThanOrEqual(400);
  expect(dup.raw).not.toContain(ID.hidden);
  expect(dup.raw).not.toContain(title);
  // 감사 로그는 권한 있는 사람만(대조: DA는 문서를 본다)
  for (const id of ['tmod', 'tview', 'tbiz']) denied(await get(id, '/audit/events'), [403], `${id} 감사`, 'FORBIDDEN');
  expect((await get('tda', `/approvals/${ID.hidden}`)).status).toBe(200);
});

// ── 후보 · 공표 ──
test('후보 결정 · 공표는 DA만 — 실제 후보와 올바른 rev · 공표 상태로 보내도 403, 담당 밖 영역의 후보 · 발생 위치는 못 쓴다', async () => {
  const c = await call('tmod', 'POST', '/candidates', { items: [{ kind: 'word', name: '권우회후보', abbr: 'QZCD', why: '시험', places: [] }] });
  const id0 = c.status < 300 ? (c.body.items[0].candidate as { id: string; rev: number }) : ((await okGet('tda', '/candidates')).items[0] as { id: string; rev: number } | undefined);
  expect(id0, `후보 준비 ${c.status} ${c.raw.slice(0, 200)}`).toBeTruthy();
  const before = (await get('tda', `/candidates/${id0!.id}`)).raw;
  const st = await okGet('tda', '/publication-state');
  for (const id of ['tadm', 'tmod', 'tbiz', 'town', 'taud', 'tview']) {
    const v = { 'If-Match': String(id0!.rev) };
    for (const [a, b] of [['reject', { why: '우회' }], ['guide', { why: '우회', itemId: ID.word }], ['link', { docId: ID.hidden ?? 'REQ-2026-0001', itemKey: 'n' }], ['reopen', {}]] as const) denied(await call(id, 'POST', `/candidates/${id0!.id}/${a}`, b, v), [403], `${id} 후보 ${a}`, 'FORBIDDEN');
    denied(await call(id, 'POST', '/publications', { why: '우회', targetHash: st.targetHash ?? '0'.repeat(64) }, { 'If-Match': String(st.round ?? 0) }), [403], `${id} 공표`, 'FORBIDDEN');
  }
  expect((await get('tda', `/candidates/${id0!.id}`)).raw).toBe(before);
  expect((await okGet('tda', '/publication-state')).round).toEqual(st.round);
  denied(await get('tmod', `/candidates?area=${randomUUID()}`), [403], '없는 영역의 후보', 'FORBIDDEN_SCOPE');
});

// ── 영구 삭제 ──
test('영구 삭제 — 살아 있는 항목은 DA도 못 지우고, 삭제 기록은 DA · 감사 권한만 본다', async () => {
  const w = (await search(baseURL, '권우회단어')).find((x) => x.kind === 'word')!;
  const r = await call('tda', 'POST', `/dictionary/word/${w.id}/purge`, { confirmName: w.name, why: '우회' }, { 'If-Match': String(w.ver) });
  denied(r, [409], 'tda 살아 있는 항목');
  expect((await get('tda', `/dictionary/word/${w.id}`)).status).toBe(200);
  for (const id of ['tmod', 'tbiz', 'tview']) denied(await get(id, '/dictionary/purge-log'), [403], `${id} 삭제 기록`, 'FORBIDDEN');
  for (const id of ['tda', 'tadm', 'town', 'taud']) expect.soft((await get(id, '/dictionary/purge-log')).status, `${id} 삭제 기록`).toBe(200);
});

// ── 개인정보 컬럼 목록 ──
test('개인정보 컬럼 목록 — DA · 기관 담당자 · 감리만 만들고 받는다(모델러는 만들기도 받기도 403, 감리 담당 밖 403)', async () => {
  test.setTimeout(180_000);
  const area = await mkArea(api.tadm!, 'ERP', { name: '권우회 확정' });
  await confirmArea(baseURL, api.tmod!, area, '권우회 확정');
  const body = { kind: 'pii_cols', format: 'xlsx', basis: 'confirmed', ver: 1 };
  for (const id of ['tmod', 'tmodin']) {
    const r = await call(id, 'POST', `/areas/${area}/exports`, { ...body, reason: '우회' });
    denied(r, [403], `${id} 만들기`, 'FORBIDDEN');
    expect.soft(r.body?.detail).toMatchObject({ reason: 'piiRole' });
  }
  for (const id of ['tview', 'tadm', 'tbiz']) denied(await call(id, 'POST', `/areas/${area}/exports`, { ...body, reason: '우회' }), [403], `${id} 만들기`, 'FORBIDDEN');
  const noWhy = await call('tda', 'POST', `/areas/${area}/exports`, body);
  denied(noWhy, [400], '사유 없음', 'VALIDATION_REQUIRED_INPUT');
  const made = await call('tda', 'POST', `/areas/${area}/exports`, { ...body, reason: '권한 감사' });
  expect(made.status, made.raw).toBeLessThan(300);
  const x = made.body.id as string;
  await expect.poll(async () => (await okGet('tda', `/exports/${x}`)).status, { timeout: 60_000 }).toBe('done');
  for (const id of ['tmod', 'tmodin', 'tview', 'tadm', 'tbiz']) denied(await get(id, `/exports/${x}/file`), [403], `${id} 받기`, 'FORBIDDEN');
  expect((await get('taud', `/exports/${x}/file`)).status, '감리 받기').toBe(200);
  expect((await get('tda', '/audit/events')).raw, '거절도 감사에').toContain('거절: 역할 제한');
  denied(await get('tda', `/exports/${x}/render-input`), [401], '토큰 없는 렌더 입력');
  // 감리 담당 밖(요구사항관리)
  const rq = await mkArea(api.tadm!, 'RQMS', { name: '권우회 RQMS' });
  denied(await call('taud', 'POST', `/areas/${rq}/exports`, { ...body, reason: '우회' }), [403], '감리 담당 밖', 'FORBIDDEN_SCOPE');
});

// ── 알림 ──
test('알림 — 남의 알림 ID를 보내도 읽음이 되지 않고, 목록 · 설정은 자기 것만', async () => {
  const mine = (await okGet('tda', '/notifications')).items as Array<{ id: string; unread?: boolean; readAt?: string | null }>;
  expect(mine.length, '준비 — tda 알림').toBeGreaterThan(0);
  const unread = (await okGet('tda', '/notifications')).unread as number;
  expect(unread).toBeGreaterThan(0);
  for (const id of ['tmod', 'tview', 'tadm']) {
    const r = await call(id, 'POST', '/notifications/read', { ids: mine.map((x) => x.id) });
    expect.soft(r.status, `${id} 남의 알림 읽음`).toBe(200);
    const theirs = (await okGet(id, '/notifications')).items as Array<{ id: string }>;
    expect.soft(theirs.filter((x) => mine.some((m) => m.id === x.id)), `${id} 목록에 남의 알림`).toEqual([]);
  }
  await call('tmod', 'POST', '/notifications/read', { upTo: '999999999' });
  expect((await okGet('tda', '/notifications')).unread, 'tda 안 읽음 그대로').toBe(unread);
  const p = await okGet('tda', '/notify-prefs');
  await call('tmod', 'PUT', '/notify-prefs', { appOff: ['cand'], mailOff: [], userId: 'tda' }, { 'If-Match': '0' });
  expect(await okGet('tda', '/notify-prefs'), 'tda 설정 그대로').toEqual(p);
});

// ── 열린 세션 ──
test('역할 회수 · 담당 변경 — 열려 있던 세션의 쓰기는 401, 다시 로그인하면 줄어든 권한으로 403', async () => {
  const batch = await readyBatch(api.tmod!, 'word', '권우회회수.xlsx', await smallXlsx(WORD_HEAD, [['권우회회수', 'QZXR', 'QZXR word', '설명']]));
  expect((await get('tmulti', `/dict-batches/${batch.id}`)).status, '회수 전 — DA는 남의 묶음을 본다').toBe(200);
  const c = await call('tmulti', 'POST', '/domain-groups', { name: '권우회회수', description: '회수 전', why: '전' });
  expect(c.status, `회수 전 DA 권한 — ${c.raw}`).toBeLessThan(300);
  await patchUser('tmulti', { roles: ['modeler'] });
  denied(await call('tmulti', 'POST', '/domain-groups', { name: '권우회회수2', description: '회수 뒤', why: '뒤' }), [401], '역할 회수 뒤 열린 세션');
  await relogin('tmulti');
  denied(await call('tmulti', 'POST', '/domain-groups', { name: '권우회회수2', description: '회수 뒤', why: '뒤' }), [403], '다시 로그인', 'FORBIDDEN');
  denied(await get('tmulti', `/dict-batches/${batch.id}`), [404], 'DA를 잃으면 남의 묶음', 'NOT_FOUND');
  // 담당 변경 — 통합ERP → 요구사항관리
  await patchUser('tmodin', { systems: ['RQMS'] });
  denied(await call('tmodin', 'POST', '/type-requests', { system: 'ERP', phys: 'QZE', where: '', why: '우회' }), [401], '담당 변경 뒤 열린 세션');
  await relogin('tmodin');
  denied(await call('tmodin', 'POST', '/type-requests', { system: 'ERP', phys: 'QZE', where: '', why: '우회' }), [403], '다시 로그인', 'FORBIDDEN_SCOPE');
  denied(await call('tmodin', 'POST', `/areas/${AREA.erp}/versions/1/trash/purge`, {}), [403], '담당 밖 편집', 'FORBIDDEN_SCOPE');
  await patchUser('tmodin', { systems: ['ERP'] });
  await relogin('tmodin');
});

test('멱등 재생 — 역할을 잃은 사람이 같은 키로 다시 보내도 저장된 응답을 주지 않는다', async () => {
  const k = key();
  const first = await call('tmod', 'POST', '/type-requests', { system: 'ERP', phys: 'QZI', where: '', why: '멱등' }, k);
  expect(first.status, first.raw).toBe(201);
  const other = await call('tmodin', 'POST', '/type-requests', { system: 'ERP', phys: 'QZI', where: '', why: '멱등' }, k);
  expect(other.raw, '남의 멱등 키로 남의 응답').not.toContain(first.body.id);
  await patchUser('tmod', { systems: ['RQMS'] });
  await relogin('tmod');
  const again = await call('tmod', 'POST', '/type-requests', { system: 'ERP', phys: 'QZI', where: '', why: '멱등' }, k);
  denied(again, [403], '담당을 잃은 뒤 같은 키', 'FORBIDDEN_SCOPE');
  expect(again.raw).not.toContain(first.body.id);
  await patchUser('tmod', { systems: ['ERP'] });
  await relogin('tmod');
});

// ── 발견(재현) — 고쳐질 때까지 실패로 둔다 ──
test('[발견] 다른 사람의 엑셀 묶음 ‘보기’(excel.viewall) 권한으로 남의 묶음의 열 매핑을 바꿔 저장된 행 · 보정을 지울 수 없다', async () => {
  test.setTimeout(120_000);
  const b = await readyBatch(api.tmod!, 'word', '권우회매핑.xlsx', await smallXlsx(WORD_HEAD, [['권우회매핑', 'QZXM', 'QZXM word', '앞 설명']]));
  const fx = await call('tmod', 'POST', `/dict-batches/${b.id}/fixes`, { source: 'cell', edits: [{ n: 1, values: { desc: '공들여 고친 설명' } }] }, { 'If-Match': String(b.rev) });
  expect(fx.status, fx.raw).toBe(200);
  const r = await call('tda', 'PUT', `/dict-batches/${b.id}/mapping`, { overrides: {} }, { 'If-Match': String(fx.body.rev) });
  expect.soft([403, 404], `DA가 남의 묶음 열 매핑 저장 → ${r.status} ${r.raw.slice(0, 120)}`).toContain(r.status);
  await settled(api.tmod!, b.id);
  const rows = (await okGet('tmod', `/dict-batches/${b.id}/rows`)).items as Array<{ values: Record<string, string> }>;
  expect.soft(rows[0]?.values.desc, '본인이 고친 값이 남아 있다').toBe('공들여 고친 설명');
});

test('[발견] 볼 수 없는 시스템 전용 코드는 ID를 알아도 변경 · 사용 중지 · 삭제를 신청할 수 없고, 답에 저장된 이름이 없다(외주 모델러)', async () => {
  denied(await get('tmod', `/dictionary/code/${ID.code}`), [404], '전제 — 볼 수 없음', 'NOT_FOUND');
  for (const op of ['change', 'retire', 'delete']) {
    const r = await post('tmod', '남의 코드 우회', [{ key: 'k', kind: 'code', op, itemId: ID.code, itemVer: 1, name: '짐작', abbr: 'QZG_CD', ...(op === 'change' ? { after: { values: [{ value: 'B', meaning: '우회' }] } } : {}) }]);
    expect.soft(r.raw, `신청 ${op}`).not.toMatch(/권우회비밀/);
    expect.soft(r.status, `볼 수 없는 코드 ${op} 신청 — ${r.raw.slice(0, 300)}`).toBeGreaterThanOrEqual(400);
    if (r.status < 300) await call('tmod', 'POST', `/approvals/${r.body.id}/withdraw`, { why: '감사 정리' }, { 'If-Match': String(r.body.rev) });
  }
});
