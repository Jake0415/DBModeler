import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readJudgeGens } from '@neodb/db';
import { defaultPolicyBody, type PolicyBody, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import type { ApprApplyPort } from '../../src/approvals/apply.port.js';
import { ApprovalsService } from '../../src/approvals/approvals.service.js';
import { ModelEffectsService } from '../../src/approvals/model-effects.js';
import { checkModelOf, runModelCheck } from '../../src/model-versions/model-check.ctx.js';
import { loadCheckPolicy } from '../../src/rules-policy/policy-read.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P3-302 통합 — 검수 기준 API(조각 rules.openapi.json): 조회 · 저장(판 · 경합 · 재판정 세대) · 영향 미리보기 · 변경 제안,
 * 저장된 판이 사전 검사 · 신청 · 승인에 쓰이는가(이미 낸 신청은 낸 때의 판).
 */
const ACCOUNTS: Record<string, Role[]> = { rda: ['da'], rda2: ['da'], radm: ['admin'], rmod: ['modeler'], rmod2: ['modeler'], rown: ['owner'], rview: [] };
type Policy = { ver: number; at: string | null; by: { id: string; name: string | null } | null; body: PolicyBody };
type Impact = { id: string; baseVer: number; state: string; changes: unknown[]; conflicts: Array<{ lvl: string }>; needsAck: boolean | null; result: unknown };
const RESULT = { dict: { block: 0, warn: 0, pass: 0, exempt: 0, examples: [] }, separator: null, openItems: 0, attrs: { block: 0, examples: [] }, batches: 0, modelInput: null };

describe('통합: 검수 기준 API(T-P3-302)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  let seq = 0;
  const q = async <T = Record<string, unknown>>(text: string, v: unknown[] = []) => (await pg.owner.pool.query(text, v)).rows as T[];

  async function req(method: 'GET' | 'POST' | 'PUT', url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; key?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && ['/rule-policy/impacts', '/rule-policy/proposals', '/approvals'].includes(url)) headers['idempotency-key'] = o.key ?? `k-${randomUUID()}`;
    const r = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.body !== undefined ? { payload: o.body as object } : {}), ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = r.json(); } catch { body = { raw: r.body }; }
    return { status: r.statusCode, body, cookie: null, headers: r.headers as Record<string, unknown>, raw: r.body };
  }
  const policy = async (who = 'rda'): Promise<Policy> => (await req('GET', '/rule-policy', { who })).body as unknown as Policy;
  const edit = (b: PolicyBody, f: (x: PolicyBody) => void): PolicyBody => { const x = structuredClone(b); f(x); return x; };
  /** worker가 끝낸 것으로 — 영향 계산은 worker 시험(rules-impact)이 본다 */
  const finish = (id: string, result: unknown = RESULT) => q("update policy.rule_impacts set state = 'done', result = $2, done_at = now() where id = $1", [id, JSON.stringify(result)]);
  async function impact(body: PolicyBody, who = 'rda', done = true): Promise<Impact> {
    const r = await req('POST', '/rule-policy/impacts', { who, body: { body } });
    expect(r.status, r.raw).toBe(202);
    const x = r.body as unknown as Impact;
    if (done) await finish(x.id);
    return x;
  }
  const put = (body: unknown, impactId: string, ifMatch: string | number | undefined, o: Record<string, unknown> = {}, who = 'rda') =>
    req('PUT', '/rule-policy', { who, ...(ifMatch !== undefined ? { ifMatch } : {}), body: { body, impactId, ...o } });
  /** 지금 판에서 하나 고쳐 저장 */
  async function save(f: (x: PolicyBody) => void, o: Record<string, unknown> = {}): Promise<Policy> {
    const now = await policy();
    const body = edit(now.body, f);
    const r = await put(body, (await impact(body)).id, now.ver, o);
    expect(r.status, r.raw).toBe(200);
    return (r.body as { policy: Policy }).policy;
  }
  const bump = (x: PolicyBody) => { x.fields.word.eng.max = (x.fields.word.eng.max ?? 100) + 1; };
  const gen = async () => (await readJudgeGens(pg.owner.db)).policy;
  const codeOf = (r: Reply) => [r.status, r.body.code, (r.body.detail as { reason?: string } | undefined)?.reason];

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      const r = await api.login(id, PW);
      expect(r.status, id).toBe(200);
      ck[id] = r.cookie!;
    }
  }, 180_000);
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('저장한 적이 없으면 판 3 = 기본값 · 누구나 본다 · 변경 이력은 기본 판 한 줄', async () => {
    const r = await req('GET', '/rule-policy', { who: 'rview' });
    expect(r.status, r.raw).toBe(200);
    expect(r.headers.etag).toBe('3');
    expect(r.body).toEqual({ ver: 3, at: null, by: null, body: defaultPolicyBody() });
    const v = await req('GET', '/rule-policy/versions', { who: 'rview' });
    expect(v.body).toEqual({ items: [{ ver: 3, at: null, by: null, what: '기본 검수 기준', why: '', changes: [], current: true }], nextCursor: null });
  });

  it('권한 — 조회만 하는 사람 · 모델러는 저장 · 미리보기 · 제안 처리가 403, 로그인 안 하면 401', async () => {
    for (const who of ['rview', 'rmod']) {
      expect((await put(defaultPolicyBody(), randomUUID(), 3, {}, who)).status, who).toBe(403);
      expect((await req('POST', '/rule-policy/impacts', { who, body: { body: defaultPolicyBody() } })).status, who).toBe(403);
      expect((await req('GET', `/rule-policy/impacts/${randomUUID()}`, { who })).status, who).toBe(403);
      expect((await req('POST', '/rule-policy/proposals/1/decide', { who, ifMatch: 1, body: { state: 'applied' } })).status, who).toBe(403);
    }
    expect((await req('GET', '/rule-policy')).status).toBe(401);
  });

  it('저장 차례 — 본문 400 → If-Match 400 · 409(detail.ver) → CONFLICT_STATE', async () => {
    const now = await policy();
    const bad = { ...now.body, dbms: 'mssql' };
    // 본문 오류가 판 어긋남보다 먼저
    expect(await put(bad, randomUUID(), 99)).toMatchObject({ status: 400, body: { code: 'VALIDATION_FORMAT', field: 'dbms' } });
    expect(await put(now.body, 'x', now.ver)).toMatchObject({ status: 400, body: { field: 'impactId' } });
    expect(await put(now.body, randomUUID(), undefined)).toMatchObject({ status: 400, body: { code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' } });
    // 판 어긋남이 상태 충돌보다 먼저
    expect(await put(now.body, randomUUID(), now.ver + 5)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', detail: { ver: now.ver } } });
    const clash = edit(now.body, (x) => { x.fields.term.abbr.special = []; });
    const c = await put(clash, randomUUID(), now.ver);
    expect(codeOf(c)).toEqual([409, 'CONFLICT_STATE', 'conflicts']);
    expect((c.body.detail as { conflicts: Array<{ lvl: string }> }).conflicts.every((x) => x.lvl === 'block')).toBe(true);
    expect(codeOf(await put(now.body, randomUUID(), now.ver))).toEqual([409, 'CONFLICT_STATE', 'same']);
    expect(codeOf(await put(edit(now.body, bump), randomUUID(), now.ver))).toEqual([409, 'CONFLICT_STATE', 'impact']);
    expect((await policy()).ver).toBe(now.ver);
  });

  it('영향 미리보기 — 같은 판 · 같은 본문 · 끝난 것 · 내가 만든 것만 저장에 쓸 수 있다', async () => {
    const now = await policy();
    const body = edit(now.body, bump);
    const queued = await impact(body, 'rda', false);
    expect(queued).toMatchObject({ baseVer: now.ver, state: 'queued', needsAck: null, result: null, conflicts: [] });
    expect(queued.changes).toHaveLength(1);
    expect(codeOf(await put(body, queued.id, now.ver))).toEqual([409, 'CONFLICT_STATE', 'impact']);
    expect((await req('GET', `/rule-policy/impacts/${queued.id}`, { who: 'rda2' })).status).toBe(404);
    await finish(queued.id);
    expect((await req('GET', `/rule-policy/impacts/${queued.id}`, { who: 'rda' })).body).toMatchObject({ state: 'done', needsAck: false, result: RESULT });
    // 다른 본문
    expect(codeOf(await put(edit(body, bump), queued.id, now.ver))).toEqual([409, 'CONFLICT_STATE', 'impact']);
    // 다른 사람이 만든 미리보기
    expect(codeOf(await put(body, queued.id, now.ver, {}, 'rda2'))).toEqual([409, 'CONFLICT_STATE', 'impact']);
    // 새로 막히는 것이 많으면 확인 표시가 필요하다
    await q("update policy.rule_impacts set result = $2 where id = $1", [queued.id, JSON.stringify({ ...RESULT, dict: { ...RESULT.dict, block: 15 }, attrs: { block: 6, examples: [] } })]);
    expect(codeOf(await put(body, queued.id, now.ver))).toEqual([409, 'CONFLICT_STATE', 'ack']);
    expect((await put(body, queued.id, now.ver, { ack: true })).status).toBe(200);
  });

  it('저장 — 판 + 1 · 감사 한 줄 · 판정 세대가 올라 전체를 다시 판정 · 옛 판은 그대로 읽힌다', async () => {
    const before = await policy();
    const g0 = await gen();
    const p = await save(bump);
    expect(p).toMatchObject({ ver: before.ver + 1, by: { id: 'rda' } });
    expect(await gen()).toBe(g0 + 1);
    expect(await q("select ref_kind, ref_key from model.judge_dirty where kind = 'policy' and gen = $1", [g0 + 1])).toEqual([{ ref_kind: 'policy', ref_key: '*' }]);
    const [a] = await q<{ act: string; target: string; who: string }>("select act, target, actor_id as who from audit.events where act like '검수 기준 v%' order by at desc limit 1");
    expect(a).toEqual({ act: `검수 기준 v${p.ver}`, target: '검수 기준', who: 'rda' });
    expect((await req('GET', `/rule-policy/versions/${before.ver}`, { who: 'rview' })).body).toMatchObject({ ver: before.ver, body: before.body });
    expect((await req('GET', '/rule-policy/versions/3', { who: 'rview' })).body).toMatchObject({ ver: 3, at: null });
    expect((await req('GET', '/rule-policy/versions/999', { who: 'rview' })).status).toBe(404);
    const v1 = (await req('GET', '/rule-policy/versions?limit=1', { who: 'rview' })).body as { items: Array<{ ver: number; current: boolean }>; nextCursor: string };
    expect(v1.items).toMatchObject([{ ver: p.ver, current: true }]);
    const rest = (await req('GET', `/rule-policy/versions?cursor=${encodeURIComponent(v1.nextCursor)}`, { who: 'rview' })).body as { items: Array<{ ver: number }>; nextCursor: null };
    expect(rest.items.map((x) => x.ver)).toEqual(Array.from({ length: p.ver - 3 }, (_, i) => p.ver - 1 - i));
    expect(rest.nextCursor).toBeNull();
  });

  it('저장 경합 — 같은 판에서 시작한 둘 중 하나만 저장되고 다른 하나는 409, 미리보기와 저장 사이에 판이 바뀌어도 409', async () => {
    const now = await policy();
    const a = edit(now.body, bump), b = edit(now.body, (x) => { x.fields.word.desc.max = 777; });
    const ia = await impact(a), ib = await impact(b, 'rda2');
    const rs = await Promise.all([put(a, ia.id, now.ver), put(b, ib.id, now.ver, {}, 'rda2')]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rs.find((r) => r.status === 409)!.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { ver: now.ver + 1 } });
    // 새 판에서 저장하려 해도 옛 판과 견준 미리보기는 쓸 수 없다
    const loser = rs[0]!.status === 409 ? { body: a, id: ia.id, who: 'rda' } : { body: b, id: ib.id, who: 'rda2' };
    expect(codeOf(await put(loser.body, loser.id, now.ver + 1, {}, loser.who))).toEqual([409, 'CONFLICT_STATE', 'impact']);
  });

  it('Admin도 저장한다 · 감사를 못 쓰면 판도 저장되지 않는다', async () => {
    const now = await policy();
    const body = edit(now.body, bump), i = await impact(body, 'radm');
    await q('revoke insert on audit.events from neodb_app');
    const denied = await put(body, i.id, now.ver, {}, 'radm');
    await q('grant insert on audit.events to neodb_app');
    expect([denied.status, denied.body.code]).toEqual([500, 'SERVER_AUDIT_FAILED']);
    expect((await policy()).ver).toBe(now.ver);
    expect((await put(body, i.id, now.ver, {}, 'radm')).status).toBe(200);
  });

  it('저장한 판으로 미리 검사 · 검사 문맥이 판정한다(소수점 기호 포함)', async () => {
    const item = { key: 'a', kind: 'word', op: 'add', name: '가나다라마바사', abbr: 'TOOLONGABBR', eng: 'x', desc: '설명입니다' };
    const chk = async () => (await req('POST', '/dictionary/check', { who: 'rmod', body: { items: [item] } })).body as { policyVer: number; results: Array<{ problems: Array<{ rule?: string; lvl: string; ver?: number }> }> };
    expect((await chk()).results[0]!.problems.some((p) => p.rule === 'word.abbr.max' && p.lvl === 'block')).toBe(true);
    const p = await save((x) => { x.fields.word.abbr.max = 12; x.naming.scaleSep = '_'; x.fields.domain.name.special = [',', '_']; });
    const r = await chk();
    expect(r.policyVer).toBe(p.ver);
    expect(r.results[0]!.problems.some((x) => x.rule === 'word.abbr.max')).toBe(false);
    const ctx = (await req('GET', '/dictionary/check-context', { who: 'rmod' })).body as { policy: { ver: number; naming: { scaleSep?: string } } };
    expect([ctx.policy.ver, ctx.policy.naming.scaleSep]).toEqual([p.ver, '_']);
  });

  it('승인 재검사는 최신 기준 — 상세 recheck와 같은 판, 막히면 반영 없이 이유 · 판을 돌려주고 이력에 신청 판 · 판정 판을 남긴다(31 §5)', async () => {
    const word = (name: string, abbr: string) => ({ key: name, kind: 'word', op: 'add', name, abbr, after: { eng: `Eng ${abbr}`, description: `${name} 설명입니다` } });
    const submit = (items: unknown[]) => req('POST', '/approvals', { who: 'rmod', body: { type: 'dict', basket: `rp-${++seq}`, title: `기준 신청 ${seq}`, why: '시험', items } });
    const was = await policy();
    const d = await submit([word('가람말', 'GARAMWORD')]); // 9자 — 지금 판(12자)에서는 통과
    expect(d.status, d.raw).toBe(201);
    const id = String(d.body.id);
    const now = await save((x) => { x.fields.word.abbr.max = 6; });
    const view = (await req('GET', `/approvals/${id}`, { who: 'rda' })).body as { rev: number; rulesVerAtSubmit: number; recheck: { rulesVer: number; items: Array<{ problems: Array<{ lvl: string }> }> } };
    // 상세는 낸 때의 판과 오늘의 판을 함께 보여 준다(조각 ApprovalRecheckDict — 오늘 기준)
    expect([view.rulesVerAtSubmit, view.recheck.rulesVer]).toEqual([was.ver, now.ver]);
    expect(view.recheck.items[0]!.problems.some((p) => p.lvl === 'block')).toBe(true);
    const approve = (who: string, rev: number) => req('POST', `/approvals/${id}/approve`, { who, ifMatch: rev, body: {} });
    const no = await approve('rda', view.rev);
    expect([no.status, no.body.code], no.raw).toEqual([409, 'CONFLICT_STATE']);
    const det = no.body.detail as { recheck: Array<{ key: string; message: string }>; rulesVerAtSubmit: number; rulesVer: number };
    expect(det).toMatchObject({ recheck: [{ key: '가람말', message: expect.stringContaining(`검수 기준 v${now.ver}`) }], rulesVerAtSubmit: was.ver, rulesVer: now.ver });
    const after = (await req('GET', `/approvals/${id}`, { who: 'rda' })).body as { step: string; rev: number; history: Array<{ act: string; why: string }> };
    expect([after.step, after.rev]).toEqual(['da', view.rev]);
    expect(after.history.at(-1)).toMatchObject({ act: 'recheck_fail', why: expect.stringContaining(`신청 v${was.ver} · 판정 v${now.ver}`) });
    // 기준을 느슨하게 되돌리면 같은 신청이 승인된다 — 감사에 신청 판 · 판정 판
    const loose = await save((x) => { x.fields.word.abbr.max = 12; });
    expect(((await req('GET', `/approvals/${id}`, { who: 'rda' })).body.recheck as { rulesVer: number }).rulesVer).toBe(loose.ver);
    expect((await approve('rda', view.rev)).status).toBe(200);
    // 마지막 승인도 최신 기준
    const tight = await save((x) => { x.fields.word.abbr.max = 6; });
    const last = await approve('rown', view.rev + 1);
    expect([last.status, (last.body.detail as { rulesVer?: number }).rulesVer], last.raw).toEqual([409, tight.ver]);
    expect(await q("select 1 from dict.words where name = '가람말'")).toEqual([]);
    const end = await save((x) => { x.fields.word.abbr.max = 12; });
    const done = await approve('rown', view.rev + 1);
    expect([done.status, done.body.step], done.raw).toEqual([200, 'done']);
    const [a] = await q<{ after: Record<string, unknown> }>("select after from audit.events where target like $1 and after ? 'rulesVer' order by at desc limit 1", [`%(${id})`]);
    expect(a!.after).toMatchObject({ rulesVer: `신청 v${was.ver} · 판정 v${end.ver}` });
  });

  it('[수정 2] 판정 뒤 기준이 또 바뀌어도 응답 · 이력 · 감사에는 재검사에 실제로 쓴 판을 남긴다 — 실패 · 중간 승인 · 최종 승인', async () => {
    const svc = api.app.get(ApprovalsService) as unknown as { apply: ApprApplyPort };
    const real = svc.apply;
    /** 재검사가 끝난 직후(기록 전) 다른 사람이 새 판을 저장한다 */
    const after = <T>(r: T): Promise<T> => save(bump).then(() => r);
    svc.apply = { recheck: (tx, x) => real.recheck(tx, x).then(after), applyFinal: (tx, x) => real.applyFinal(tx, x).then(after) };
    try {
      const was = await save((x) => { bump(x); x.fields.word.abbr.max = 12; });
      const d = await req('POST', '/approvals', { who: 'rmod', body: { type: 'dict', basket: `rp-${++seq}`, title: `기준 신청 ${seq}`, why: '시험', items: [{ key: 'w', kind: 'word', op: 'add', name: '나람말', abbr: 'NARAMWORD', after: { eng: 'Naram', description: '나람말 설명입니다' } }] } });
      expect(d.status, d.raw).toBe(201);
      const id = String(d.body.id);
      const approve = (who: string, rev: number) => req('POST', `/approvals/${id}/approve`, { who, ifMatch: rev, body: {} });
      const audited = async (ver: number) => q("select 1 from audit.events where target like $1 and after->>'rulesVer' = $2", [`%(${id})`, `신청 v${was.ver} · 판정 v${ver}`]);
      const tight = await save((x) => { x.fields.word.abbr.max = 6; });
      const no = await approve('rda', 1);
      expect([no.status, (no.body.detail as { rulesVerAtSubmit: number }).rulesVerAtSubmit, (no.body.detail as { rulesVer: number }).rulesVer], no.raw).toEqual([409, was.ver, tight.ver]);
      expect((await policy()).ver).toBe(tight.ver + 1);
      const doc = (await req('GET', `/approvals/${id}`, { who: 'rda' })).body as { history: Array<{ act: string; why: string }> };
      expect(doc.history.at(-1)).toMatchObject({ act: 'recheck_fail', why: expect.stringContaining(`신청 v${was.ver} · 판정 v${tight.ver} — `) });
      const mid = await save((x) => { x.fields.word.abbr.max = 12; });
      expect((await approve('rda', 1)).status).toBe(200);
      const end = (await policy()).ver;
      expect(end).toBe(mid.ver + 1);
      const last = await approve('rown', 2);
      expect([last.status, last.body.step], last.raw).toEqual([200, 'done']);
      expect([await audited(mid.ver), await audited(end), await audited(end + 1)].map((x) => x.length)).toEqual([1, 1, 0]);
    } finally {
      svc.apply = real;
    }
  });

  it('모델 확정 — 승인 재검사는 제출 사본을 최신 기준으로 판정한다(사본의 판이 아니라)', async () => {
    const area = await ensureArea(pg.owner.pool, { system: 'RPM' });
    const body = { schemaVer: 1, entities: [{ id: 'e1', name: '고객', phys: 'TB_CUST', desc: '', attrs: [] }], relations: [], views: [], memos: [] };
    const [s] = await q<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'rmod', 3) returning id`, [area, 'c'.repeat(64), JSON.stringify(body)]);
    const run = async () => {
      const r = await pg.db.transaction((tx) => new ModelEffectsService().recheckBeforeConfirm(tx, { id: 'REQ-M', area, modelVer: 1, snapshotId: s!.id, snapshotHash: 'c'.repeat(64) }));
      // 판정에 쓴 판을 결과에 싣는다(수정 2)
      expect(r.rulesVer).toBe((await policy()).ver);
      return r.ok ? [] : r.problems.map((p) => p.message);
    };
    expect(await run()).toContain('정의가 비어 있음'); // 기본 판 3 = 막음
    await save((x) => { x.modelInput.defEmpty = 'warn'; });
    expect(await run()).not.toContain('정의가 비어 있음');
  });

  it('[BH-approvals-173] 모델 확정 — 신청 뒤 사전에서 삭제된 용어(연결 끊김)는 조회 재검사에는 막음으로 세지만 승인은 막지 않는다(FB-4 F4-03)', async () => {
    const area = await ensureArea(pg.owner.pool, { system: 'RPG' });
    const attr = { id: 'g1', name: '없앤용어', phys: 'GONE_TERM', type: 'V', len: 10, pk: true, nn: true, desc: '삭제될 용어를 쓰는 속성', s: 'ok' };
    const body = { schemaVer: 1, entities: [{ id: 'e1', name: '고객정보', phys: 'TB_GONE', desc: '고객의 기본 정보를 관리한다', attrs: [attr] }], relations: [], views: [], memos: [] };
    const [s] = await q<{ id: string }>(`insert into model.snapshots (area_id, ver, hash, body, seq, by, check_ver) values ($1, 1, $2, $3, 1, 'rmod', 3) returning id`, [area, 'd'.repeat(64), JSON.stringify(body)]);
    await q("insert into appr.documents (id, type, step, line, req, key, why, done_at) values ('DOC-G51', 'dict', 'done', '{da}', 'rmod', 'DOC-G51', '삭제', now())");
    await q("insert into appr.doc_items (doc_id, key, seq, kind, op, item_id, item_ver, name, abbr, status) values ('DOC-G51', 'g', 1, 'term', 'delete', 'T-GONE-51', 1, '없앤용어', 'GONE_TERM', 'applied')");
    const run = await runModelCheck(pg.db, checkModelOf(body), await loadCheckPolicy(pg.db), 'Oracle', { areaId: area });
    const gone = run.result.items.filter((i) => i.code === 'attrGone');
    expect(gone.map((i) => [i.lvl, i.en, i.a])).toEqual([['block', '고객정보', '없앤용어']]);
    const r = await pg.db.transaction((tx) => new ModelEffectsService().recheckBeforeConfirm(tx, { id: 'REQ-G', area, modelVer: 1, snapshotId: s!.id, snapshotHash: 'd'.repeat(64) }));
    const others = run.result.items.filter((i) => i.lvl === 'block' && i.code !== 'attrGone').map((i) => i.msg);
    expect(r.ok ? [] : r.problems.map((p) => p.message)).toEqual(others);
  });

  it('변경 제안 — 누구나 보내고 자기 것만 본다, DA는 모두 보고 처리한다(한 번만) · 규칙은 바뀌지 않는다', async () => {
    const now = await policy();
    const body = { k: 'word', f: 'abbr', want: '8자', why: '약어가 짧아 겹칩니다' };
    const key = `pp-${randomUUID()}`;
    const r = await req('POST', '/rule-policy/proposals', { who: 'rmod', body, key });
    expect(r.status, r.raw).toBe(201);
    expect(r.body).toMatchObject({ no: expect.stringMatching(/^PP-\d{3,}$/), rev: 1, label: '단어 · 단어 영문약어명', baseVer: now.ver, want: '8자', state: 'open', by: { id: 'rmod' }, doneBy: null });
    // 같은 멱등 키 다시 = 같은 제안
    expect((await req('POST', '/rule-policy/proposals', { who: 'rmod', body, key })).body.id).toBe(r.body.id);
    expect(await req('POST', '/rule-policy/proposals', { who: 'rmod', body: { ...body, f: 'nope' } })).toMatchObject({ status: 400, body: { field: 'f' } });
    const mine = async (who: string) => ((await req('GET', '/rule-policy/proposals', { who })).body as { items: Array<{ id: number }> }).items.map((x) => x.id);
    expect(await mine('rmod')).toEqual([r.body.id]);
    expect(await mine('rmod2')).toEqual([]);
    expect(await mine('rda')).toEqual([r.body.id]);
    const decide = (rev: number, state = 'applied') => req('POST', `/rule-policy/proposals/${String(r.body.id)}/decide`, { who: 'rda', ifMatch: rev, body: { state } });
    expect(await decide(7)).toMatchObject({ status: 409, body: { code: 'CONFLICT_STALE_REVISION', detail: { rev: 1 } } });
    const ok = await decide(1);
    expect(ok.body).toMatchObject({ state: 'applied', rev: 2, doneBy: { id: 'rda' } });
    expect(ok.headers.etag).toBe('2');
    expect(codeOf(await decide(2, 'rejected'))).toEqual([409, 'CONFLICT_STATE', 'decided']);
    expect((await req('POST', '/rule-policy/proposals/99999/decide', { who: 'rda', ifMatch: 1, body: { state: 'applied' } })).status).toBe(404);
    expect((await policy()).ver).toBe(now.ver);
    expect((await q<{ act: string }>("select act from audit.events where act like '검수 기준 변경 제안' or act like '검수 기준 제안 %' order by at, id")).map((x) => x.act)).toEqual(['검수 기준 변경 제안', '검수 기준 제안 반영']);
  });

  it('[BH-standardize-035] 표준 제외 규칙 추가 신청 — 속성 · naPattern 제안이 만들어지고 DA 목록에 ‘속성(모델) · 표준 제외 규칙 이름 패턴’으로 보인다, 다른 종류는 400', async () => {
    const body = { k: 'attr', f: 'naPattern', want: 'ETL_LOAD_DT, TMP_SEQ', why: '연계·이관용 임시 컬럼 · 적재용' };
    const r = await req('POST', '/rule-policy/proposals', { who: 'rmod2', body });
    expect(r.status, r.raw).toBe(201);
    expect(r.body).toMatchObject({ k: 'attr', f: 'naPattern', label: '속성(모델) · 표준 제외 규칙 이름 패턴', want: 'ETL_LOAD_DT, TMP_SEQ', state: 'open', by: { id: 'rmod2' } });
    const all = (await req('GET', '/rule-policy/proposals', { who: 'rda' })).body as { items: Array<{ id: number; label: string }> };
    expect(all.items.find((x) => x.id === r.body.id)?.label).toBe('속성(모델) · 표준 제외 규칙 이름 패턴');
    expect(await req('POST', '/rule-policy/proposals', { who: 'rmod2', body: { ...body, k: 'word' } })).toMatchObject({ status: 400, body: { field: 'f' } });
    expect((await q<{ after: { rule: string } }>("select after from audit.events where act = '검수 기준 변경 제안' order by id desc limit 1"))[0]!.after.rule).toBe('속성(모델) · 표준 제외 규칙 이름 패턴');
  });

  it('[수정 1 · 06] 변경 제안의 멱등 재생 — 지금 계정이 볼 수 없으면 저장된 응답을 주지 않는다', async () => {
    const key = `pp-${randomUUID()}`, body = { k: 'word', f: 'name', want: '10자', why: '재생 시험' };
    expect((await req('POST', '/rule-policy/proposals', { who: 'rmod2', body, key })).status).toBe(201);
    // 가드가 세션을 확인한 바로 뒤 계정이 중지된다 — 저장된 201을 돌려주기 전에 다시 본다
    const cut = api.interleave('after', /from "[a-z]+"\."sessions"/, () => pg.owner.pool.query("update iam.users set status = 'stopped' where id = 'rmod2'"));
    const again = await req('POST', '/rule-policy/proposals', { who: 'rmod2', body, key });
    cut.off();
    await q("update iam.users set status = 'active' where id = 'rmod2'");
    expect(cut.fired).toBe(true);
    expect([again.status, again.body.code], again.raw).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
  });
});
