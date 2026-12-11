import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readJudgeGens } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { reserveNorm } from '@neodb/rules';
import { lockApply } from '../../src/approvals/apply.sql.js';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-302 통합 — 도메인 그룹 · 분류(조각 domain-groups.openapi.json): 그룹 바로 고치기(잠금 안 재검사 · rev · 변경 기록 · 감사),
 * 분류 신청(결재 항목 종류 class) → 승인 → 반영, 사용 중지한 그룹 · 분류를 쓰는 항목.
 */
const ACCOUNTS: Record<string, Role[]> = { gda: ['da'], gown: ['owner'], gadm: ['admin'], gmod: ['modeler'], gmod2: ['modeler'], gview: [] };
type Cls = { id: string; ver: number; src: string; groupId: string; name: string; fw: string; description: string; status: string; domainCount: number; termCount: number; request: { doc: string | null; op: string } | null };
type Group = { id: string; rev: number; src: string; name: string; description: string; status: string; domainCount: number; termCount: number; classes: Cls[]; blocks: { edit: string | null; status: string | null; name: string | null } };
type List = { items: Group[]; pending: Array<{ doc: string | null; groupId: string; name: string; fw: string; description: string }> };

describe('통합: 도메인 그룹 · 분류(T-P3-302)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;
  const q = async <T = Record<string, unknown>>(text: string, v: unknown[] = []) => (await pg.owner.pool.query(text, v)).rows as T[];
  async function req(method: 'GET' | 'POST' | 'PATCH', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; key?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && ['/domain-groups', '/approvals'].includes(url)) headers['idempotency-key'] = o.key ?? `k-${randomUUID()}`;
    const r = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = r.json(); } catch { body = { raw: r.body }; }
    return { status: r.statusCode, body, cookie: null, headers: r.headers as Record<string, unknown>, raw: r.body };
  }
  const list = async (who = 'gda') => (await req('GET', '/domain-groups', { who })).body as unknown as List;
  const group = async (id: string, who = 'gda') => (await req('GET', `/domain-groups/${id}`, { who })).body as unknown as { group: Group; domains: Array<{ id: string; name: string }>; log: Array<{ act: string; target: string; detail: Record<string, [string, string]>; why: string; by: { id: string } }> };
  const cls = async (id: string, who = 'gda') => (await req('GET', `/domain-classes/${id}`, { who })).body as unknown as { class: Cls; group: { id: string; name: string; src: string }; domains: unknown[]; terms: unknown[]; history: Array<Record<string, unknown>> };
  const reason = (r: Reply) => [r.status, r.body.code, (r.body.detail as { reason?: string } | undefined)?.reason];
  const create = (name: string, who = 'gda', key?: string) => req('POST', '/domain-groups', { who, body: { name, description: `${name} 설명`, why: '시험' }, ...(key ? { key } : {}) });
  const newGroup = async (name: string) => { const r = await create(name); expect(r.status, r.raw).toBe(201); return r.body as unknown as Group; };
  const patch = (g: { id: string; rev: number }, body: object, who = 'gda') => req('PATCH', `/domain-groups/${g.id}`, { who, ifMatch: g.rev, body: { why: '고침', ...body } });
  const status = (g: { id: string; rev: number }, st: string, who = 'gda') => req('POST', `/domain-groups/${g.id}/status`, { who, ifMatch: g.rev, body: { status: st, why: '정리' } });
  const submit = (items: unknown[], who = 'gmod') => req('POST', '/approvals', { who, body: { type: 'dict', basket: `cl-${++seq}`, title: `분류 신청 ${seq}`, why: '시험', items } });
  const addCls = (name: string, groupId: string, fw = '번호') => ({ kind: 'class', op: 'add', name, after: { name, fw, groupId, description: `${name} 분류` } });
  const approve = async (id: string, who: string, rev: number) => req('POST', `/approvals/${id}/approve`, { who, ifMatch: rev, body: {} });
  async function applyAll(id: string): Promise<void> {
    const a = await approve(id, 'gda', 1);
    expect(a.status, a.raw).toBe(200);
    const b = await approve(id, 'gown', 2);
    expect([b.status, b.body.step], b.raw).toEqual([200, 'done']);
  }
  const submitOk = async (items: unknown[], who = 'gmod') => { const r = await submit(items, who); expect(r.status, r.raw).toBe(201); return String(r.body.id); };
  const classId = async (name: string) => (await q<{ id: string }>("select id from dict.domain_classes where name = $1 and status = 'active'", [name]))[0]!.id;
  const gens = () => readJudgeGens(pg.owner.db);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    await q(`insert into dict.domain_groups (id, src, name, description) values ('DG-C01', 'common', '공통그룹', ''), ('DG-X1', 'org', '식별', '번호 · 코드')`);
    await q(`insert into dict.domain_classes (id, src, group_id, name) values ('DC-C001', 'common', 'DG-C01', '금액'), ('DC-X1', 'org', 'DG-X1', '번호'), ('DC-X2', 'org', 'DG-X1', '빈분류')`);
    await q(`insert into dict.words (id, src, name, abbr, chosung, is_format, domain_class_id) values ('W-1', 'org', '번호', 'NO', '', true, 'DC-X1'), ('W-2', 'org', '금액', 'AMT', '', true, 'DC-C001'), ('W-3', 'org', '고객', 'CUST', '', false, null)`);
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-1', 'org', '번호V10', '', '', 'VARCHAR'), ('D-2', 'org', '번호V20', '', '', 'VARCHAR')`);
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type, group_id) values ('D-3', 'org', '이름없음', '', '', 'VARCHAR', 'DG-X1')`);
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type, status) values ('D-4', 'org', '번호V30', '', '', 'VARCHAR', 'retired')`);
    await q(`insert into dict.terms (id, src, name, abbr, chosung, domain_id, word_ids) values ('T-1', 'org', '고객번호', 'CUST_NO', '', 'D-1', '{W-3,W-1}')`);
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 180_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('목록 · 상세 — 공통 먼저, 분류의 도메인은 이름으로 · 그룹은 그룹 id를 가진 도메인까지 · 못 하는 이유', async () => {
    const l = await list('gview');
    expect(l.items.map((g) => g.id)).toEqual(['DG-C01', 'DG-X1']);
    const g = l.items[1]!;
    expect(g).toMatchObject({ rev: 1, src: 'org', status: 'active', domainCount: 3, termCount: 1 });
    expect(g.classes.map((c) => [c.id, c.fw, c.domainCount, c.termCount, c.request])).toEqual([['DC-X1', '번호', 2, 1, null], ['DC-X2', '', 0, 0, null]]);
    expect(l.items[0]!.blocks.edit).toContain('조회 전용');
    expect(g.blocks.edit).toBeNull();
    expect(g.blocks.status).toContain('사용 중인 분류 2개');
    expect(g.blocks.name).toContain('분류 2개 · 도메인 3개');
    expect(l.pending).toEqual([]);
    const d = await req('GET', '/domain-groups/DG-X1', { who: 'gview' });
    expect(d.headers.etag).toBe('1');
    expect(d.body).toMatchObject({ group: g, domains: [{ id: 'D-1' }, { id: 'D-2' }, { id: 'D-3' }], log: [] });
    expect(await cls('DC-X1', 'gview')).toMatchObject({ class: g.classes[0], group: { id: 'DG-X1', name: '식별', src: 'org' }, domains: [{ id: 'D-1', name: '번호V10' }, { id: 'D-2' }], terms: [{ id: 'T-1', name: '고객번호' }], history: [] });
    expect((await req('GET', '/domain-groups/nope', { who: 'gda' })).status).toBe(404);
    expect((await req('GET', '/domain-classes/nope', { who: 'gda' })).status).toBe(404);
  });

  it('권한 — 쓰기는 표준 담당자만(Admin · 모델러 · 조회자 403), 보기는 로그인한 모두, 로그인 안 하면 401', async () => {
    for (const who of ['gmod', 'gview', 'gadm', 'gown']) {
      expect((await create('권한없음', who)).status, who).toBe(403);
      expect((await patch({ id: 'DG-X1', rev: 1 }, { name: '식별', description: '바꿈' }, who)).status, who).toBe(403);
      expect((await status({ id: 'DG-X1', rev: 1 }, 'retired', who)).status, who).toBe(403);
      expect((await req('GET', '/domain-groups', { who })).status, who).toBe(200);
    }
    expect((await req('GET', '/domain-groups')).status).toBe(401);
    // 권한이 본문 검사보다 먼저
    expect((await req('POST', '/domain-groups', { who: 'gmod', body: {} })).status).toBe(403);
  });

  it('그룹 추가 — 새 id · 변경 기록 · 감사 한 줄, 같은 이름은 대소문자 없이 409, 같은 멱등 키는 한 번만', async () => {
    const key = `g-${randomUUID()}`;
    const r = await create('Alpha', 'gda', key);
    expect(r.status, r.raw).toBe(201);
    expect(r.headers.etag).toBe('1');
    expect(r.body).toMatchObject({ id: 'DG-O01', rev: 1, src: 'org', name: 'Alpha', description: 'Alpha 설명', status: 'active', classes: [], blocks: { edit: null, status: null, name: null } });
    expect((await create('Alpha', 'gda', key)).body.id).toBe('DG-O01');
    expect(await create('ALPHA')).toMatchObject({ status: 409, body: { code: 'CONFLICT_DUPLICATE', field: 'name', detail: { reason: 'name' } } });
    const d = await group('DG-O01');
    expect(d.log).toMatchObject([{ act: 'add', target: 'Alpha', why: '시험', by: { id: 'gda' } }]);
    expect(await q("select act, target, why, actor_id from audit.events where act = '그룹 추가'")).toEqual([{ act: '그룹 추가', target: 'Alpha', why: '시험', actor_id: 'gda' }]);
    for (const [field, body] of [['name', { name: '<b>', description: 'x', why: 'x' }], ['description', { name: 'x', description: ' ', why: 'x' }], ['why', { name: 'x', description: 'x', why: '' }], ['zz', { name: 'x', description: 'x', why: 'x', zz: 1 }]] as const) {
      expect(await req('POST', '/domain-groups', { who: 'gda', body })).toMatchObject({ status: 400, body: { field } });
    }
    // 같은 이름을 동시에 만들면 하나만
    const rs = await Promise.all([create('동시'), create('동시')]);
    expect(rs.map((x) => x.status).sort()).toEqual([201, 409]);
  });

  it('그룹 고치기 — 본문 400 → If-Match → 404 → 409(판 · 상태 · 이름), rev + 1 · 기록에 바뀐 칸 전후', async () => {
    const g = await newGroup('고칠그룹');
    expect(await req('PATCH', `/domain-groups/${g.id}`, { who: 'gda', body: { name: '', description: 'x', why: 'x' }, ifMatch: 99 })).toMatchObject({ status: 400, body: { field: 'name' } });
    expect(await req('PATCH', `/domain-groups/${g.id}`, { who: 'gda', body: { name: 'x', description: 'x', why: 'x' } })).toMatchObject({ status: 400, body: { field: 'If-Match' } });
    expect((await patch({ id: 'nope', rev: 1 }, { name: 'x', description: 'x' })).status).toBe(404);
    expect(await patch({ id: g.id, rev: 9 }, { name: 'x', description: 'x' })).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', detail: { rev: 1 } } });
    expect(reason(await patch(g, { name: g.name, description: g.description }))).toEqual([409, 'CONFLICT_STATE', 'same']);
    expect(reason(await patch(g, { name: 'alpha', description: 'x' }))).toEqual([409, 'CONFLICT_DUPLICATE', 'name']);
    expect(reason(await patch({ id: 'DG-C01', rev: 1 }, { name: '공통그룹', description: 'x' }))).toEqual([409, 'CONFLICT_STATE', 'common']);
    expect(reason(await patch({ id: 'DG-X1', rev: 1 }, { name: '다른이름', description: 'x' }))).toEqual([409, 'CONFLICT_STATE', 'name_locked']);
    const ok = await patch(g, { name: '고친그룹', description: '새 설명' });
    expect(ok.status, ok.raw).toBe(200);
    expect(ok.body).toMatchObject({ rev: 2, name: '고친그룹', description: '새 설명' });
    expect(ok.headers.etag).toBe('2');
    // 이름이 묶여 있어도 설명은 고친다
    const x = await patch({ id: 'DG-X1', rev: 1 }, { name: '식별', description: '번호만' });
    expect(x.status, x.raw).toBe(200);
    const d = await group(g.id);
    expect(d.log[0]).toMatchObject({ act: 'edit', target: '고칠그룹 → 고친그룹', detail: { name: ['고칠그룹', '고친그룹'], description: ['고칠그룹 설명', '새 설명'] }, why: '고침' });
    // 대소문자만 바꾸는 것은 자기 이름이라 막지 않는다
    const a = (await list()).items.find((y) => y.name === 'Alpha')!;
    expect((await patch(a, { name: 'ALPHA', description: a.description })).status).toBe(200);
    // 동시에 고치면 하나만
    const rs = await Promise.all([patch({ id: g.id, rev: 2 }, { name: '고친그룹', description: 'A' }), patch({ id: g.id, rev: 2 }, { name: '고친그룹', description: 'B' })]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('그룹 · 분류만 바뀌면 사전 판정 세대는 오르지 않는다(모델 판정이 그룹 · 분류를 쓰지 않는다)', async () => {
    const g0 = await gens();
    const g = await newGroup('세대그룹');
    expect((await status(g, 'retired')).status).toBe(200);
    expect(await gens()).toEqual(g0);
  });

  it('사용 중지 · 다시 사용 — 사용 중인 분류가 있으면 409 in_use, 감사를 못 쓰면 되돌린다', async () => {
    expect(reason(await status({ id: 'DG-X1', rev: 2 }, 'retired'))).toEqual([409, 'CONFLICT_STATE', 'in_use']);
    expect(reason(await status({ id: 'DG-C01', rev: 1 }, 'retired'))).toEqual([409, 'CONFLICT_STATE', 'common']);
    const g = await newGroup('중지그룹');
    expect(reason(await status(g, 'active'))).toEqual([409, 'CONFLICT_STATE', 'same']);
    await q('revoke insert on audit.events from neodb_app');
    const no = await status(g, 'retired');
    await q('grant insert on audit.events to neodb_app');
    expect([no.status, no.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
    expect((await group(g.id)).group).toMatchObject({ rev: 1, status: 'active' });
    const off = await status(g, 'retired');
    expect(off.body).toMatchObject({ rev: 2, status: 'retired' });
    expect((await status({ id: g.id, rev: 2 }, 'active')).body).toMatchObject({ rev: 3, status: 'active' });
    expect((await group(g.id)).log.map((x) => x.act)).toEqual(['reuse', 'retire', 'add']);
    expect((await req('POST', `/domain-groups/${g.id}/status`, { who: 'gda', ifMatch: 3, body: { status: 'x', why: 'y' } }))).toMatchObject({ status: 400, body: { field: 'status' } });
  });

  it('분류 추가 신청 → 결재 중에는 그룹을 사용 중지할 수 없다 → 승인하면 V1로 반영 · 이력 · 볼 수 없는 사람에겐 문서 번호를 숨긴다', async () => {
    const g = await newGroup('분류그룹');
    const r = await submit([addCls('일련', g.id)]);
    expect(r.status, r.raw).toBe(201);
    const id = String(r.body.id);
    expect(r.body.items).toMatchObject([{ kind: 'class', op: 'add', name: '일련' }]);
    expect((await list()).pending).toEqual([{ doc: id, groupId: g.id, name: '일련', fw: '번호', description: '일련 분류' }]);
    expect((await list('gmod2')).pending).toEqual([{ doc: null, groupId: g.id, name: '일련', fw: '', description: '' }]);
    expect((await group(g.id)).group.blocks.status).toContain('일련');
    expect(reason(await status(g, 'retired'))).toEqual([409, 'CONFLICT_STATE', 'pending']);
    // 같은 이름을 다른 그룹으로 신청해도 막힌다
    const g2 = await newGroup('분류그룹2');
    expect((await submit([addCls('일련', g2.id)], 'gmod2')).status).toBe(409);
    await applyAll(id);
    const cid = await classId('일련');
    expect(cid).toBe('DC-O001');
    const c = await cls(cid);
    expect(c.class).toMatchObject({ ver: 1, src: 'org', groupId: g.id, fw: '번호', description: '일련 분류', status: 'active', request: null });
    expect(c.history).toMatchObject([{ ver: 1, op: 'add', doc: id, by: { id: 'gmod' }, why: null }]);
    expect((await list()).pending).toEqual([]);
    expect(await q('select 1 from dict.item_reservations where doc_id = $1', [id])).toEqual([]);
  });

  it('분류 변경 · 사용 중지 — 버전 + 1, 이력에 바뀐 칸 · 사유, 옛 버전으로 신청하면 409', async () => {
    const g = await newGroup('바꿀그룹'), h = await newGroup('옮길그룹');
    await applyAll(await submitOk([addCls('바꿀분류', g.id)]));
    const id = await classId('바꿀분류');
    const ch = await submitOk([{ kind: 'class', op: 'change', id, ver: 1, name: '바꿀분류', after: { groupId: h.id, description: '옮김' } }]);
    expect((await list()).items.find((x) => x.id === g.id)!.classes[0]!.request).toEqual({ doc: ch, op: 'change' });
    expect((await list('gmod2')).items.find((x) => x.id === g.id)!.classes[0]!.request).toEqual({ doc: null, op: 'change' });
    // 옮겨 갈 그룹도 결재 중에는 사용 중지할 수 없다
    expect(reason(await status(h, 'retired'))).toEqual([409, 'CONFLICT_STATE', 'pending']);
    await applyAll(ch);
    expect((await cls(id)).class).toMatchObject({ ver: 2, groupId: h.id, description: '옮김' });
    expect((await cls(id)).history[0]).toMatchObject({ ver: 2, op: 'change', diff: [{ field: 'group', before: '바꿀그룹', after: '옮길그룹' }, { field: 'description', before: '바꿀분류 분류', after: '옮김' }] });
    expect((await submit([{ kind: 'class', op: 'retire', id, ver: 1, name: '바꿀분류', why: '안 씀' }])).status).toBe(409);
    expect((await submit([{ kind: 'class', op: 'retire', id, ver: 2, name: '바꿀분류' }])).status).toBe(400);
    const re = await submitOk([{ kind: 'class', op: 'retire', id, ver: 2, name: '바꿀분류', why: '더 쓰지 않음' }]);
    const doc = await req('GET', `/approvals/${re}`, { who: 'gda' });
    expect(doc.body.items).toMatchObject([{ kind: 'class', op: 'retire', why: '더 쓰지 않음' }]);
    await applyAll(re);
    expect((await cls(id)).class).toMatchObject({ ver: 3, status: 'retired' });
    expect((await cls(id)).history.map((x) => [x.op, x.why])).toEqual([['retire', '더 쓰지 않음'], ['change', null], ['add', null]]);
    // 변경 내역(SC-16)에도 분류 줄로 보인다 — 공표 대상은 아니다
    const hist = await req('GET', `/dictionary/changes?q=${encodeURIComponent('바꿀분류')}`, { who: 'gview' });
    expect(hist.status, hist.raw).toBe(200);
    expect((hist.body.items as Array<Record<string, unknown>>).map((x) => [x.kind, x.act, x.ver, x.use])).toEqual([['class', 'retire', 3, 0], ['class', 'change', 2, 0], ['class', 'add', 1, 0]]);
    const csv = await req('GET', `/dictionary/changes/export?q=${encodeURIComponent('바꿀분류')}`, { who: 'gda' });
    expect(csv.raw).toContain('도메인분류');
    expect(csv.raw).not.toContain('미공표');
    // 사용 중지한 분류만 남은 그룹은 사용 중지할 수 있고, 그 이름은 다시 추가할 수 있다
    expect((await status(h, 'retired')).status).toBe(200);
    expect((await submit([addCls('바꿀분류', g.id)])).status).toBe(201);
  });

  it('도메인이 쓰는 분류 · 공통 분류 · 사용 중지된 그룹 · 형식단어가 아닌 단어는 신청이 막힌다(400)', async () => {
    const g = await newGroup('막을그룹');
    await status(g, 'retired');
    const bad = async (item: object, text: string) => {
      const r = await submit([item]);
      expect([r.status, r.body.code], r.raw).toEqual([400, 'VALIDATION_FORMAT']);
      expect(r.raw).toContain(text);
    };
    await bad({ kind: 'class', op: 'retire', id: 'DC-X1', ver: 1, name: '번호', why: '정리' }, '이 분류를 써서');
    await bad({ kind: 'class', op: 'change', id: 'DC-C001', ver: 1, name: '금액', after: { description: 'x' } }, '공통 분류');
    await bad(addCls('새분류', g.id), '도메인 그룹을 고르세요');
    await bad(addCls('새분류', 'DG-X1', '고객'), '형식단어가 아님');
    await bad({ kind: 'class', op: 'change', id: 'DC-X2', ver: 1, name: '빈분류', after: { groupId: g.id } }, '사용 중인 도메인 그룹');
    // 분류는 key 없이 보낸다 — 항목 오류는 요청 순번으로(사전 항목은 key 그대로)
    const w = { key: 'w1', kind: 'word', op: 'add', name: '순번말', abbr: 'TOOLONGABBR', after: { eng: 'Seq word', description: '설명입니다' } };
    const two = await submit([w, addCls('새분류', g.id)]);
    expect(two.status, two.raw).toBe(400);
    expect((two.body.detail as { items: Array<Record<string, unknown>> }).items.map((x) => [x.key, x.index])).toEqual([['w1', undefined], [undefined, 1]]);
    const stale = await submit([{ ...w, abbr: 'SEQW' }, { kind: 'class', op: 'retire', id: 'DC-X2', ver: 9, name: '빈분류', why: '정리' }]);
    expect([stale.status, stale.body.code, (stale.body.detail as { items: unknown }).items]).toEqual([409, 'CONFLICT_STALE_REVISION', [1]]);
    expect(await submit([w, { kind: 'class', op: 'retire', id: 'DC-X2', ver: 1, name: '빈분류' }])).toMatchObject({ status: 400, body: { field: 'items[1].why' } });
    // 사용 중지된 그룹 · 분류를 고른 도메인도 막는다
    const dom = (after: object) => ({ key: 'd', kind: 'domain', op: 'add', name: '번호V77', after: { dataType: 'VARCHAR', length: 77, description: '번호 77자리', ...after } });
    await bad(dom({ groupId: g.id }), g.id);
    await q("insert into dict.domain_classes (id, src, group_id, name, status) values ('DC-R1', 'org', 'DG-X1', '옛분류', 'retired')");
    await bad(dom({ classId: 'DC-R1' }), 'DC-R1');
  });

  it('결재 중에 사전이 바뀌면 승인 재검사가 막는다 — 분류를 쓰는 도메인이 생김 · 같은 이름이 먼저 반영됨', async () => {
    const id = await submitOk([{ kind: 'class', op: 'retire', id: 'DC-X2', ver: 1, name: '빈분류', why: '정리' }]);
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-9', 'org', '빈분류V10', '', '', 'VARCHAR')`);
    const no = await approve(id, 'gda', 1);
    expect([no.status, no.body.code], no.raw).toEqual([409, 'CONFLICT_STATE']);
    expect(no.raw).toContain('이 분류를 써서');
    await q("update dict.domains set status = 'retired' where id = 'D-9'");
    // 신청 뒤 다른 경로로 버전이 오르면 막는다
    await q("update dict.domain_classes set ver = 2 where id = 'DC-X2'");
    const no2 = await approve(id, 'gda', 1);
    expect(no2.status).toBe(409);
    expect(no2.raw).toContain('다른 변경이 먼저');
    await q("update dict.domain_classes set ver = 1 where id = 'DC-X2'");
    await applyAll(id);
  });

  it('새 형식단어 + 그 단어를 쓰는 새 분류를 한 신청에 담으면 단어 → 분류 순서로 반영한다', async () => {
    const r = await submit([addCls('순번', 'DG-X1', '순번'), { key: 'w', kind: 'word', op: 'add', name: '순번', abbr: 'SEQ', after: { eng: 'Sequence', description: '차례 번호입니다', isFormat: true } }]);
    expect(r.status, r.raw).toBe(201);
    expect((r.body.items as Array<{ kind: string }>).map((x) => x.kind)).toEqual(['word', 'class']);
    await applyAll(String(r.body.id));
    expect((await cls(await classId('순번'))).class).toMatchObject({ fw: '순번', ver: 1 });
  });

  /* ---------- 수정 1 ---------- */
  const dom = (key: string, name: string, more: object = {}) => ({ key, kind: 'domain', op: 'add', name, after: { dataType: 'VARCHAR', length: 10, description: `${name} 도메인입니다`, ...more } });
  const reject = (id: string, rev: number) => req('POST', `/approvals/${id}/reject`, { who: 'gda', ifMatch: rev, body: { why: '반려' } });
  const undo = (id: string, rev: number) => req('POST', `/approvals/${id}/undo`, { who: 'gda', ifMatch: rev });
  /** 바로 반영한 분류 */
  async function liveClass(name: string, groupId: string): Promise<string> {
    await applyAll(await submitOk([addCls(name, groupId)]));
    return classId(name);
  }

  it('[수정 1 · 01] 한 신청 안의 도메인까지 반영한 뒤의 관계로 — 쓰는 도메인을 함께 추가 · 이름 변경하면 분류 사용 중지가 막히고, 함께 사용 중지하면 통과한다', async () => {
    const g = await newGroup('관계그룹');
    const c = await liveClass('관계', g.id);
    const retire = { kind: 'class', op: 'retire', id: c, ver: 1, name: '관계', why: '정리' };
    const blockedBy = (r: Reply) => {
      expect([r.status, r.body.code], r.raw).toEqual([400, 'VALIDATION_FORMAT']);
      const me = (r.body.detail as { items: Array<{ index?: number; problems: Array<{ msg: string }> }> }).items.find((x) => x.index === 0);
      expect(me?.problems.some((p) => p.msg.includes('이 분류를 써서')), r.raw).toBe(true);
    };
    blockedBy(await submit([retire, dom('d', '관계V10')]));
    // 이름으로는 다른 분류인데 분류 id로 이 분류를 고른 도메인도
    blockedBy(await submit([retire, dom('d', '번호V88', { classId: c })]));
    await q(`insert into dict.domains (id, src, name, abbr, chosung, data_type) values ('D-R1', 'org', '관계V30', '', '', 'VARCHAR'), ('D-R2', 'org', '번호V31', '', '', 'VARCHAR')`);
    blockedBy(await submit([retire, { key: 'x', kind: 'domain', op: 'retire', itemId: 'D-R1', itemVer: 1, name: '관계V30' }, { key: 'y', kind: 'domain', op: 'change', itemId: 'D-R2', itemVer: 1, name: '번호V31', after: { name: '관계V31' } }]));
    const ok = await submit([retire, { key: 'x', kind: 'domain', op: 'retire', itemId: 'D-R1', itemVer: 1, name: '관계V30' }]);
    expect(ok.status, ok.raw).toBe(201);
    await applyAll(String(ok.body.id));
    expect((await cls(c)).class.status).toBe('retired');
  });

  it('[수정 1 · 01] 다른 신청 — 분류 사용 중지와 그 분류를 쓰는 도메인 추가가 동시에 최종 승인되면 하나만 반영된다', async () => {
    const g = await newGroup('차례그룹');
    for (const name of ['차례가', '차례나', '차례다', '차례라']) {
      const c = await liveClass(name, g.id);
      const a = await submitOk([{ kind: 'class', op: 'retire', id: c, ver: 1, name, why: '정리' }]);
      const b = await submitOk([dom('d', `${name}V10`)], 'gmod2');
      for (const id of [a, b]) expect((await approve(id, 'gda', 1)).status).toBe(200);
      const rs = await Promise.all([approve(a, 'gown', 2), approve(b, 'gown', 2)]);
      expect(rs.map((r) => r.status).sort(), rs.map((r) => r.raw).join('\n')).toEqual([200, 409]);
    }
  });

  it('[수정 2 · 01] 추가 도메인의 잠금 이름은 반영할 이름(name)이다 — after.name이 달라도 그 분류의 잠금을 기다리고, 사용 중지와 동시에 승인되면 하나만 반영된다', async () => {
    const g = await newGroup('이름그룹');
    const other = (n: number) => ({ name: `번호V${n}` });
    const c = await liveClass('이름가', g.id);
    const wait = await submitOk([dom('d', '이름가V10', other(91))], 'gmod2');
    expect((await approve(wait, 'gda', 1)).status).toBe(200);
    let settled = false;
    const last = await pg.owner.db.transaction(async (tx) => {
      await lockApply(tx, [`dict.class:${reserveNorm('이름가')}`]);
      const p = approve(wait, 'gown', 2).then((r) => { settled = true; return r; });
      await new Promise((r) => setTimeout(r, 1_500));
      return { p, early: settled };
    });
    const r = await last.p;
    expect([last.early, r.status], r.raw).toEqual([false, 200]);
    expect(await q("select name from dict.domains where name in ('이름가V10', '번호V91')")).toEqual([{ name: '이름가V10' }]);
    expect((await cls(c)).domains).toHaveLength(1);
    for (const [i, name] of ['이름나', '이름다'].entries()) {
      const k = await liveClass(name, g.id);
      const a = await submitOk([{ kind: 'class', op: 'retire', id: k, ver: 1, name, why: '정리' }]);
      const b = await submitOk([dom('d', `${name}V10`, other(92 + i))], 'gmod2');
      for (const id of [a, b]) expect((await approve(id, 'gda', 1)).status).toBe(200);
      const rs = await Promise.all([approve(a, 'gown', 2), approve(b, 'gown', 2)]);
      expect(rs.map((x) => x.status).sort(), rs.map((x) => x.raw).join('\n')).toEqual([200, 409]);
    }
  });

  it('[수정 1 · 02] 반려 취소 — 그사이 그룹이 사용 중지됐거나 다른 신청이 그 이름을 쓰면 409 UNDO_CHANGED(문서 · 예약 그대로), 그대로면 되살린다', async () => {
    const g = await newGroup('취소그룹');
    // 반려 뒤 다른 문서를 결정하면 실행 취소할 수 없으므로(UNDO_LATER) 먼저 만들어 둔다
    const c = await liveClass('취소다른', g.id);
    await q(`update dict.domain_classes set status = 'retired' where id = $1`, [c]);
    const doc = await submitOk([addCls('취소분류', g.id)]);
    expect((await reject(doc, 1)).status).toBe(200);
    const off = await status(g, 'retired');
    expect(off.status, off.raw).toBe(200);
    const no = await undo(doc, 2);
    expect([no.status, (no.body.detail as { undo?: string }).undo], no.raw).toEqual([409, 'UNDO_CHANGED']);
    expect(await q('select 1 from dict.item_reservations where doc_id = $1', [doc])).toEqual([]);
    expect((await req('GET', `/approvals/${doc}`, { who: 'gda' })).body).toMatchObject({ step: 'rejected', rev: 2 });
    expect((await status({ id: g.id, rev: 2 }, 'active')).status).toBe(200);
    // 다른 신청이 이름 변경으로 같은 이름을 쓴다(예약 키는 다르다)
    await q(`update dict.domain_classes set status = 'active' where id = $1`, [c]);
    const other = await submitOk([{ kind: 'class', op: 'change', id: c, ver: 1, name: '취소다른', after: { name: '취소분류' } }], 'gmod2');
    expect((await undo(doc, 2)).status).toBe(409);
    expect((await req('POST', `/approvals/${other}/withdraw`, { who: 'gmod2', ifMatch: 1, body: { why: '회수' } })).status).toBe(200);
    const ok = await undo(doc, 2);
    expect([ok.status, ok.body.step], ok.raw).toEqual([200, 'da']);
    expect(await q('select kind from dict.item_reservations where doc_id = $1', [doc])).toEqual([{ kind: 'class' }]);
  });

  it('[수정 1 · 02] 반려 취소와 그룹 사용 중지가 동시에 오면 둘 다 성공하지 않는다', async () => {
    for (let i = 0; i < 4; i++) {
      const g = await newGroup(`취소경합${i}`);
      const doc = await submitOk([addCls(`취소경합${['가', '나', '다', '라'][i]}`, g.id)]);
      expect((await reject(doc, 1)).status).toBe(200);
      const [s, u] = await Promise.all([status(g, 'retired'), undo(doc, 2)]);
      expect([s.status, u.status].sort(), `${s.raw} ${u.raw}`).toEqual([200, 409]);
    }
  });

  it('그룹 사용 중지와 분류 신청이 동시에 오면 둘 다 성공하지 않는다', async () => {
    for (let i = 0; i < 4; i++) {
      const g = await newGroup(`경합${i}`);
      const [s, a] = await Promise.all([status(g, 'retired'), submit([addCls(`경합분류${['가', '나', '다', '라'][i]}`, g.id)])]);
      expect([s.status === 200, a.status === 201].filter(Boolean), `${s.raw} ${a.raw}`).toHaveLength(1);
    }
  });
});
