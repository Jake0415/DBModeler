import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { Role } from '@neodb/domain';
import { canUserAct, canUserSeeDoc, inReview } from '@neodb/rules';
import { ModuleRef, Reflector } from '@nestjs/core';
import { ApprovalsController } from '../../src/approvals/approvals.controller.js';
import { ApprovalsService, SELF_NO_FINAL_MSG, SELF_OFF_MSG } from '../../src/approvals/approvals.service.js';
import { idempotencyScopeCheck } from '../../src/common/idempotency.interceptor.js';
import type { ApplyInput, ApplyRecheck, ApplyResult, ApprApplyPort } from '../../src/approvals/apply.port.js';
import { loadDoc, loadHist, loadRulesCtx, toApprovalDoc } from '../../src/approvals/approvals.sql.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-202 통합 — 결재 API(신청 · 목록 · 상세 · 승인 · 반려 · 항목별 반려 · 회수 · 결재 정책)를 실제 DB(Testcontainers · 앱 계정 neodb_app)로.
// 추적: MD-20 결재선 진행 · MD-21 회수 · 재신청 · MD-25 자기 승인 · MD-26 참조자 · MD-28 항목별 반려 · R-02 · R-06 · R-07 · ARCH-13.4

const D = schema.documents, I = schema.docItems, H = schema.docHistory, R = schema.itemReservations, O = schema.outboxEvents, AE = schema.auditEvents;
type Method = 'GET' | 'POST' | 'PUT';
type J = Record<string, unknown>;
interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' | 'aud'; temp?: boolean }
/** 9개 시험 계정(@neodb/domain TEST_ACCOUNTS와 같은 역할 · 담당) + 결재 시나리오용 */
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tda2: { roles: ['da'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  tview: { roles: [], systems: [] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  town2: { roles: ['owner'], systems: ['ERP'] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
};
const NINE = ['tadm', 'tda', 'tda2', 'tmod', 'tmodin', 'town', 'taud', 'tview', 'tbiz'];

/** 시험용 반영 포트(T-P2-203 대신) — 받은 입력을 기록하고 정한 결과를 돌려준다 */
class FakeApply implements ApprApplyPort {
  calls: ApplyInput[] = [];
  next: ApplyResult = { ok: true, applied: [], impacts: [] };
  async applyFinal(_tx: unknown, input: ApplyInput): Promise<ApplyResult> { this.calls.push(input); return this.next; }
  /** 마지막이 아닌 승인의 재검사(T-P2-G6F11) — 이 가짜는 늘 통과 */
  async recheck(): Promise<ApplyRecheck> { return { problems: [] }; }
}

describe('통합: 결재 API(T-P2-202)', () => {
  let pg: TestPg;
  let api: TestApi;
  const fake = new FakeApply();
  const ck: Record<string, string> = {};
  let seq = 0;

  async function mk(id: string, o: MkUser): Promise<void> {
    await addUser(pg.db, { id, roles: o.roles ?? [], temp: o.temp });
    await pg.db.update(schema.users).set({ kind: o.kind ?? 'in', name: `시험 ${id}` }).where(eq(schema.users.id, id));
    for (const systemCode of o.systems ?? []) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
  }
  async function login(id: string, o?: MkUser) {
    if (o) await mk(id, o);
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; idem?: string | false } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem !== false && method === 'POST' && (url === '/approvals' || url === '/systems')) headers['idempotency-key'] = o.idem ?? `k-${Math.random()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const word = (name: string, o: Record<string, unknown> = {}) => ({ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `A${++seq}`, ...o });
  const newBody = (items: unknown[], o: Record<string, unknown> = {}) => ({ type: 'dict', basket: `b-${++seq}`, title: `신청 ${seq}`, why: '업무 용어 추가', items, ...o });
  async function submit(who: string, items: unknown[], o: Record<string, unknown> = {}) {
    const r = await req('POST', '/approvals', { who, body: newBody(items, o) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; rev: number; step: string; line: { steps: string[] } };
  }
  const act = (who: string, id: string, kind: 'approve' | 'reject' | 'reject-items' | 'withdraw', rev: number, body: unknown = {}) =>
    req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: rev, body });
  const resOf = async (id: string) => (await pg.db.select({ key: R.itemKey }).from(R).where(eq(R.docId, id))).map((r) => r.key).sort();
  const docRow = async (id: string) => (await pg.db.select({ step: D.step, rev: D.rev, line: D.line, doneAt: D.doneAt }).from(D).where(eq(D.id, id)))[0]!;
  const histOf = async (id: string) => pg.db.select({ act: H.act, step: H.step, who: H.who, self: H.self, why: H.why, items: H.items }).from(H).where(eq(H.docId, id)).orderBy(H.id);
  async function setPolicy(finalDict: boolean, selfAppr: boolean) {
    const g = await req('GET', '/approval-policy', { who: 'tadm' });
    const p = g.body as { ver: number; finalDict: boolean; selfAppr: boolean };
    if (p.finalDict === finalDict && p.selfAppr === selfAppr) return;
    const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p.ver, body: { finalDict, selfAppr, why: '시험 정책' } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // 느슨해지는 칸은 관리 변경 확인 요청(T-P4-102 · R-01) — 기관 담당자(town)가 확인해야 적용된다
    const ar = r.body.adminRequest as { id: string } | null;
    if (ar) {
      const c = await req('POST', `/admin-requests/${ar.id}/confirm`, { who: 'town', ifMatch: 1 });
      expect(c.status, c.raw).toBe(200);
      expect(c.body).toMatchObject({ applied: true });
    }
  }
  async function insertWord(id: string, name: string, ver = 1, abbr = id) {
    await pg.owner.db.insert(schema.words).values({ id, src: 'org', name, abbr, chosung: '', ver } as never).onConflictDoNothing();
  }
  /** 신청 검사(T-P2-202b — rules checkItem)가 용어 도메인을 사전에서 찾는다 — 시험용 반영된 도메인 */
  async function insertDomain(id: string, name: string) {
    await pg.owner.db.insert(schema.domains).values({ id, src: 'org', name, chosung: '', dataType: 'V' } as never).onConflictDoNothing();
  }
  /** 다른 연결이 문서 행 잠금을 잡은 동안 요청들을 보내고, 요청들이 그 잠금을 기다리는 것을 pg_blocking_pids로 확인한 뒤 between() → 잠금 해제 */
  async function whileDocLocked(id: string, sends: Array<() => Promise<Reply>>, between: () => Promise<unknown> = async () => undefined): Promise<Reply[]> {
    const holder = await pg.pool.connect();
    try {
      await holder.query('begin');
      const holderPid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
      await holder.query('select 1 from appr.documents where id = $1 for update', [id]);
      const ps = sends.map((s) => s());
      // 막힌 세션 — 보유 세션에 직접 막혔거나, 이미 막힌 요청(같은 행 잠금 대기열 앞)에 막힌 세션(전이적으로 이 시험의 잠금을 기다림)
      const blocked = async () => {
        const rows = (await pg.pool.query<{ pid: number; b: number[] }>('select pid, pg_blocking_pids(pid) as b from pg_stat_activity where cardinality(pg_blocking_pids(pid)) > 0')).rows;
        const got = new Set<number>([holderPid]);
        for (let grew = true; grew;) { grew = false; for (const r of rows) if (!got.has(r.pid) && r.b.some((x) => got.has(x))) { got.add(r.pid); grew = true; } }
        got.delete(holderPid);
        return [...got];
      };
      for (let i = 0; i < 200 && (await blocked()).length < sends.length; i++) await new Promise((r) => setTimeout(r, 25));
      const pids = await blocked();
      expect(pids.length, '요청들이 시험의 문서 잠금을 기다려야 한다').toBe(sends.length);
      // 적어도 하나는 보유 세션에 직접 막혀 있다
      const direct = await Promise.all(pids.map(async (p) => (await pg.pool.query<{ b: number[] }>('select pg_blocking_pids($1) as b', [p])).rows[0]!.b.includes(holderPid)));
      expect(direct).toContain(true);
      await between();
      await holder.query('commit');
      return await Promise.all(ps);
    } finally {
      await holder.query('rollback').catch(() => undefined);
      holder.release();
    }
  }

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    (api.app.get(ApprovalsService) as unknown as { apply: ApprApplyPort }).apply = fake;
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await login('tadm');
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    await pg.db.insert(schema.userSystems).values({ userId: 'tadm', systemCode: '전체' }).catch(() => undefined);
    for (const [id, o] of Object.entries(ACCOUNTS)) if (id !== 'tadm') await login(id, o);
    await mk('tdatmp', { roles: ['da'], systems: ['ERP'], temp: true });
    ck.tdatmp = (await api.login('tdatmp', PW)).cookie!;
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('신청(approvalsCreate)', () => {
    it('[MD-20][ARCH-13.4] 신청 201 → 문서 · 항목(의존 순서) · 예약 · 신청 이력 · 감사 · 알림 outbox 한 트랜잭션, 결재선 스냅샷(정책 판 0)', async () => {
      await insertDomain('D-IT-NO', '번호V20');
      const r = await req('POST', '/approvals', { who: 'tmod', body: newBody([
        { key: 't1', kind: 'term', op: 'add', name: '고객번호', abbr: 'CUST_NO', parts: ['고객', '번호'], dom: '번호V20' },
        { key: 'w1', kind: 'word', op: 'add', name: '고객', abbr: 'CUST' },
        { key: 'w2', kind: 'word', op: 'add', name: '번호', abbr: 'NO' },
      ], { cc: ['taud'] }) });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const b = r.body as J;
      expect(b).toMatchObject({ type: 'dict', step: 'da', req: 'tmod', rev: 1, line: { steps: ['da', 'final'], systemCode: null, policyVer: 0 }, cc: ['taud'], myTurn: false });
      expect(b.id).toMatch(/^REQ-\d{4}-\d{4}$/);
      expect(r.headers.etag).toBe('1');
      expect((b.items as J[]).map((x) => [x.key, x.seq, x.dep])).toEqual([['w1', 1, []], ['w2', 2, []], ['t1', 3, ['고객', '번호']]]);
      expect(b.history).toMatchObject([{ act: 'submit', label: '신청', who: 'tmod', step: 'da' }]);
      expect(b.actions).toEqual({ approve: false, reject: false, rejectItems: false, withdraw: true });
      expect(await resOf(b.id)).toEqual(['t1', 'w1', 'w2']);
      const [o] = await pg.db.select().from(O).where(eq(O.bizKey, `appr:${b.id}:1:notify`));
      expect(o).toMatchObject({ topic: 'appr.notify', payload: { docId: b.id, act: 'submit', to: 'da', rev: 1 } });
      const a = await pg.db.select({ act: AE.act, actorId: AE.actorId }).from(AE).where(eq(AE.target, `${b.title}(${b.id})`));
      expect(a).toEqual([{ act: '신청', actorId: 'tmod' }]);
    });

    it('[ARCH-13.4] 감사 쓰기 실패 주입 → 500 SERVER_AUDIT_FAILED · 문서 · 항목 · 예약 · 이력 · outbox 모두 없음', async () => {
      const before = (await pg.db.select({ id: D.id }).from(D)).length;
      await pg.owner.pool.query('revoke insert on audit.events from neodb_app');
      try {
        const r = await req('POST', '/approvals', { who: 'tmod', body: newBody([word('실패주입')]) });
        expect(r.status, JSON.stringify(r.body)).toBe(500);
        expect(r.body).toMatchObject({ code: 'SERVER_AUDIT_FAILED' });
      } finally {
        await pg.owner.pool.query('grant insert on audit.events to neodb_app');
      }
      expect((await pg.db.select({ id: D.id }).from(D)).length).toBe(before);
      expect(await pg.db.select().from(R).where(eq(R.nameKey, '실패주입'))).toHaveLength(0);
      expect(await pg.db.select().from(I).where(eq(I.name, '실패주입'))).toHaveLength(0);
    });

    it('[ARCH-13.4] 같은 신규 항목을 두 바구니가 동시에 → 하나만 201, 다른 하나 409 CONFLICT_DUPLICATE(detail.items)', async () => {
      const [a, b] = await Promise.all([
        req('POST', '/approvals', { who: 'tmod', body: newBody([{ key: 'x', kind: 'word', op: 'add', name: '동시단어', abbr: 'SAME' }]) }),
        req('POST', '/approvals', { who: 'tmodin', body: newBody([{ key: 'y', kind: 'word', op: 'add', name: '동시단어', abbr: 'SAME' }]) }),
      ]);
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const lost = a.status === 409 ? a : b;
      expect(lost.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'items', detail: { items: [a.status === 409 ? 'x' : 'y'] } });
      expect(await pg.db.select().from(R).where(eq(R.nameKey, '동시단어'))).toHaveLength(1);
    });

    it('[MD-21] 같은 바구니 진행 중 두 번째 신청 409(field basket) · 회수 뒤에는 같은 바구니 · 같은 항목으로 재신청 201(새 문서)', async () => {
      const body = newBody([word('바구니단어')]);
      const first = await req('POST', '/approvals', { who: 'tmod', body });
      expect(first.status).toBe(201);
      const again = await req('POST', '/approvals', { who: 'tmod', body: { ...body, items: [word('다른바구니단어')] } });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'basket' });
      const w = await act('tmod', String(first.body.id), 'withdraw', 1, { why: '다시 낼게요' });
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      const re = await req('POST', '/approvals', { who: 'tmod', body });
      expect(re.status, JSON.stringify(re.body)).toBe(201);
      expect(re.body.id).not.toBe(first.body.id);
    });

    it('[A-1 · T-P3-055 · TP3055-01 · TP3055-03][R-28] 볼 수 없는 시스템 전용 코드는 ID로 변경 · 사용 중지 · 삭제 신청해도 상세와 같은 404 — 이름이 새지 않고 예약도 없다', async () => {
      await pg.owner.pool.query(`insert into dict.codes (id, src, name, abbr, chosung, description, own_type, own_length, scope, target_system) values
        ('C-HID1', 'org', '숨은코드이름', 'HID_CD', '', '숨은설명', 'CHAR', 1, 'system', 'RQMS'), ('C-OPN1', 'org', '공개코드', 'OPN_CD', '', '', 'CHAR', 1, 'common', null) on conflict do nothing`);
      await pg.owner.pool.query("insert into dict.code_values (code_id, value, meaning, sort) values ('C-HID1', 'A', '숨은값', 1), ('C-OPN1', 'A', '공개값', 1) on conflict do nothing");
      expect((await req('GET', '/dictionary/code/C-HID1', { who: 'tmod' })).body).toMatchObject({ code: 'NOT_FOUND' });
      const ask = (op: string, id = 'C-HID1', who = 'tmod', idem?: string, kind = 'code') => req('POST', '/approvals', { who, ...(idem ? { idem } : {}), body: { ...newBody([{ key: 'k', kind, op, itemId: id, itemVer: 1, name: '짐작', abbr: 'GUESS_CD', ...(op === 'change' ? { after: { values: [{ value: 'B', meaning: '우회' }] } } : {}) }]), ...(idem ? { basket: `b-${idem}`, title: `신청 ${idem}` } : {}) } });
      // 응답에서 요청마다 다른 칸을 빼고 견준다
      const same = (r: Reply) => ({ status: r.status, code: r.body.code, message: r.body.message, field: r.body.field, detail: r.body.detail });
      for (const op of ['change', 'retire', 'delete']) {
        const r = await ask(op);
        expect([op, r.status, r.body.code], r.raw).toEqual([op, 404, 'NOT_FOUND']);
        expect(r.raw).not.toMatch(/숨은코드이름|숨은설명|HID_CD/);
        // [TP3055-01] 없는 코드와 응답이 같다 — 응답 코드로 숨긴 코드가 있는지 알 수 없다
        expect(same(await ask(op, 'C-NONE9'))).toEqual(same(r));
      }
      // 다른 종류도 없는 ID는 같은 404(버전 충돌 409가 아님)
      for (const kind of ['word', 'term', 'domain']) expect(same(await ask('retire', 'X-NONE9', 'tmod', undefined, kind)), kind).toEqual(same(await ask('retire')));
      expect(await pg.db.select().from(R).where(eq(R.itemId, 'C-HID1'))).toHaveLength(0);
      // 볼 수 있는 사람(RQMS 담당 DA)은 그대로 신청한다 · 공개 코드는 누구나
      const ok = await ask('retire', 'C-HID1', 'tda2', 'hid-retire');
      expect(ok.status, ok.raw).toBe(201);
      expect((await act('tda2', String(ok.body.id), 'withdraw', 1, { why: '시험 끝' })).status).toBe(200);
      // [TP3055-03] 열람권을 잃은 뒤 같은 키로 다시 보내면 저장된 201 대신 404 — 외주 모델러에게 RQMS를 맡겼다가 거둔다
      await pg.owner.pool.query("insert into iam.user_systems (user_id, system_code) values ('tmod', 'RQMS')");
      const lent = await ask('retire', 'C-HID1', 'tmod', 'hid-lent');
      expect(lent.status, lent.raw).toBe(201);
      expect((await act('tmod', String(lent.body.id), 'withdraw', 1, { why: '시험 끝' })).status).toBe(200);
      await pg.owner.pool.query("delete from iam.user_systems where user_id = 'tmod' and system_code = 'RQMS'");
      const again = await ask('retire', 'C-HID1', 'tmod', 'hid-lent');
      expect([again.status, again.body.code], again.raw).toEqual([404, 'NOT_FOUND']);
      expect(again.raw).not.toMatch(/숨은코드이름|HID_CD/);
      const pub = await ask('retire', 'C-OPN1');
      expect(pub.status, pub.raw).toBe(201);
      expect((await act('tmod', String(pub.body.id), 'withdraw', 1, { why: '시험 끝' })).status).toBe(200);
    });

    it('[TP3055-01 · A-1][R-28] 이미 쓴 멱등 키를 다른 본문으로 다시 보내도 없는 ID와 숨긴 ID 응답이 같다(키 충돌 409보다 범위 검사가 먼저)', async () => {
      await pg.owner.pool.query(`insert into dict.codes (id, src, name, abbr, chosung, description, own_type, own_length, scope, target_system) values
        ('C-HID1', 'org', '숨은코드이름', 'HID_CD', '', '숨은설명', 'CHAR', 1, 'system', 'RQMS'), ('C-OPN1', 'org', '공개코드', 'OPN_CD', '', '', 'CHAR', 1, 'common', null) on conflict do nothing`);
      const send = (id: string, kind = 'code') => req('POST', '/approvals', { who: 'tmod', idem: 'reuse-k', body: { ...newBody([{ key: 'k', kind, op: 'retire', itemId: id, itemVer: 1, name: '짐작' }]), basket: 'reuse-k', title: 'reuse-k' } });
      const first = await send('C-OPN1');
      expect(first.status, first.raw).toBe(201);
      expect((await act('tmod', String(first.body.id), 'withdraw', 1, { why: '시험 끝' })).status).toBe(200);
      const same = (r: Reply) => ({ status: r.status, code: r.body.code, message: r.body.message, field: r.body.field, detail: r.body.detail });
      const hid = await send('C-HID1');
      expect([hid.status, hid.body.code], hid.raw).toEqual([404, 'NOT_FOUND']);
      expect(hid.raw).not.toMatch(/숨은코드이름|숨은설명|HID_CD/);
      expect(same(await send('C-NONE9'))).toEqual(same(hid));
      for (const kind of ['word', 'term', 'domain']) expect(same(await send('X-NONE9', kind)), kind).toEqual(same(hid));
      // 같은 본문(볼 수 있는 원본)은 지금처럼 저장된 201 재생
      const pub = await send('C-OPN1');
      expect([pub.status, pub.body.id], pub.raw).toEqual([201, first.body.id]);
    });

    it('수정 항목 — 기대 버전이 지금과 다르면 409 CONFLICT_STALE_REVISION(detail.items) · 맞으면 before 값 · 예약(edit)', async () => {
      await insertWord('W-STALE', '버전단어', 3, 'WSTALE');
      await pg.owner.db.update(schema.words).set({ description: '옛 설명', eng: 'Version Word' } as never).where(eq(schema.words.id, 'W-STALE'));
      const bad = await req('POST', '/approvals', { who: 'tmod', body: newBody([{ key: 'c', kind: 'word', op: 'change', itemId: 'W-STALE', itemVer: 2, name: '버전단어' }]) });
      expect(bad.status).toBe(409);
      expect(bad.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION', detail: { items: ['c'] } });
      const ok = await submit('tmod', [{ key: 'c', kind: 'word', op: 'change', itemId: 'W-STALE', itemVer: 3, name: '버전단어', abbr: 'WSTALE', after: { description: '새 설명' } }]);
      const d = await req('GET', `/approvals/${ok.id}`, { who: 'tmod' });
      expect((d.body.items as J[])[0]).toMatchObject({ op: 'change', itemId: 'W-STALE', itemVer: 3, before: { name: '버전단어', ver: 3 }, after: { description: '새 설명' } });
      // G6F37(PN-21): before에 바뀌는 칸의 지금 값(이전 값) — 결재 문서 상세 ‘이전 → 이후’. 바꾸지 않는 칸(eng)은 싣지 않는다
      const b = (d.body.items as J[])[0]!.before as J;
      expect(b.description).toBe('옛 설명');
      expect(b).not.toHaveProperty('eng');
      expect(Object.keys(b).sort()).toEqual(['abbr', 'description', 'name', 'status', 'ver']);
      const dup =await req('POST', '/approvals', { who: 'tmodin', body: newBody([{ key: 'r', kind: 'word', op: 'retire', itemId: 'W-STALE', itemVer: 3, name: '버전단어' }]) });
      expect(dup.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { items: ['r'] } });
    });

    it('[PN-21] before 범위 — 허용 목록에 없는 키(내부 칸)는 싣지 않는다 · 사용 중지 · 삭제는 머리 칸만(TPG6F37-02)', async () => {
      await insertWord('W-BEF1', '범위단어', 1, 'WBEF1');
      await insertWord('W-BEF2', '중지단어', 1, 'WBEF2');
      await insertWord('W-BEF3', '삭제단어', 1, 'WBEF3');
      await pg.owner.db.update(schema.words).set({ description: '옛 설명' } as never).where(inArray(schema.words.id, ['W-BEF1', 'W-BEF2', 'W-BEF3']));
      const ch = await submit('tmod', [{ key: 'c', kind: 'word', op: 'change', itemId: 'W-BEF1', itemVer: 1, name: '범위단어', abbr: 'WBEF1', after: { description: '새 설명', domainClassId: 'X', source: 'common', createdBy: 'x', nameKey: 'x' } }]);
      const dc = await req('GET', `/approvals/${ch.id}`, { who: 'tmod' });
      expect(Object.keys((dc.body.items as J[])[0]!.before as J).sort()).toEqual(['abbr', 'description', 'name', 'status', 'ver']);
      const rt = await submit('tmod', [
        { key: 'r', kind: 'word', op: 'retire', itemId: 'W-BEF2', itemVer: 1, name: '중지단어', abbr: 'WBEF2', after: { description: '바꾸지 않음' } },
        { key: 'd', kind: 'word', op: 'delete', itemId: 'W-BEF3', itemVer: 1, name: '삭제단어', abbr: 'WBEF3', after: { description: '바꾸지 않음' } },
      ]);
      const dr = await req('GET', `/approvals/${rt.id}`, { who: 'tmod' });
      for (const it of dr.body.items as J[]) expect(Object.keys(it.before as J).sort(), String(it.op)).toEqual(['abbr', 'name', 'status', 'ver']);
    });

    it('[R-06] 결재선 공백 —신청자 말고 처리할 DA가 없으면(자기 승인 비허용) 409 CONFLICT_STATE detail.gaps · 문서 없음', async () => {
      await setPolicy(true, false);
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(inArray(schema.users.id, ['tda2', 'tmulti', 'tdatmp']));
      try {
        const r = await req('POST', '/approvals', { who: 'tda', body: newBody([word('공백단어')]) });
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { gaps: ['da', 'final'] } });
        expect(String(r.body.message)).toMatch(/결재가 멈춥니다/);
        expect(await pg.db.select().from(I).where(eq(I.name, '공백단어'))).toHaveLength(0);
      } finally {
        await pg.db.update(schema.users).set({ status: 'active' }).where(inArray(schema.users.id, ['tda2', 'tmulti', 'tdatmp']));
        await setPolicy(true, true);
      }
      // 재로그인(중지 → 세션 회수)
      for (const id of ['tda2', 'tmulti']) await login(id);
    });

    it('[F-351] Idempotency-Key 없음 · 꼴이 틀림 → 400 VALIDATION_MALFORMED(공용 인터셉터 — T-P2-011) · 문서 없음', async () => {
      const before = (await pg.db.select({ id: D.id }).from(D)).length;
      for (const idem of [false, 'k'.repeat(129)] as const) {
        const r = await req('POST', '/approvals', { who: 'tmod', body: newBody([word(`키없음${String(idem).length}`)]), idem });
        expect([r.status, r.body.code, r.body.field], JSON.stringify(r.body)).toEqual([400, 'VALIDATION_MALFORMED', 'Idempotency-Key']);
      }
      expect((await pg.db.select({ id: D.id }).from(D)).length).toBe(before);
    });

    it('[F-351] 같은 키 재전송 → 첫 201 응답 그대로(문서 하나) · 같은 키 다른 본문 → 409 CONFLICT_DUPLICATE(idempotency_key_reused)', async () => {
      const key = `appr-replay-${++seq}`;
      const body = newBody([word('멱등단어')]);
      const a = await req('POST', '/approvals', { who: 'tmod', body, idem: key });
      expect(a.status, JSON.stringify(a.body)).toBe(201);
      const b = await req('POST', '/approvals', { who: 'tmod', body, idem: key });
      expect(b.status).toBe(201);
      expect(b.body).toEqual(a.body);
      expect(b.headers.etag).toBe(a.headers.etag);
      expect(await pg.db.select({ id: D.id }).from(D).where(eq(D.key, `dict:${body.basket}`))).toHaveLength(1);
      const c = await req('POST', '/approvals', { who: 'tmod', body: { ...body, why: '다른 사유' }, idem: key });
      expect([c.status, c.body.code], JSON.stringify(c.body)).toEqual([409, 'CONFLICT_DUPLICATE']);
      expect(c.body.detail).toMatchObject({ reason: 'idempotency_key_reused' });
    });

    it('[F-351] 신청 권한 회수 뒤 같은 키 → 저장된 201 · 문서 본문을 다시 주지 않고 403(재생 · 차지 전에 대상 범위 검사 — @IdempotencyScope)', async () => {
      await login('tmod6', { roles: ['modeler'], systems: ['ERP'], kind: 'out' });
      const key = `appr-scope-${++seq}`;
      const body = newBody([word('범위회수')]);
      const a = await req('POST', '/approvals', { who: 'tmod6', body, idem: key });
      expect(a.status, JSON.stringify(a.body)).toBe(201);
      await pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tmod6'));
      // HTTP: 가드가 지금 역할을 보므로 가드에서 403 FORBIDDEN — 저장된 201 · 본문은 다시 오지 않는다
      const b = await req('POST', '/approvals', { who: 'tmod6', body, idem: key });
      expect([b.status, b.body.code], JSON.stringify(b.body)).toEqual([403, 'FORBIDDEN']);
      expect(b.body.id).toBeUndefined();
      expect(b.headers.etag).toBeUndefined();
      // 가드를 지난 뒤(가드가 본 계정이 회수 전 값) — 핸들러에 등록된 대상 범위 검사가 지금 DB로 다시 보고 403 FORBIDDEN_STALE_PERMISSION(차지 · 재생 전)
      const check = idempotencyScopeCheck(api.app.get(Reflector), ApprovalsController.prototype.create);
      expect(check, '@IdempotencyScope 등록').toBeTypeOf('function');
      const staleActor = { id: 'tmod6', name: '시험 tmod6', roles: ['modeler'], systems: ['ERP'], status: 'active', kind: 'out', pwTemp: false } as never;
      const moduleRef = api.app.get(ModuleRef);
      const denied = await check!({ req: { body } as never, actor: staleActor, moduleRef }).then(() => null, (e: { getResponse(): J; getStatus(): number }) => [e.getStatus(), e.getResponse().code]);
      expect(denied).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
      // 권한이 있는 계정은 통과
      await expect(check!({ req: { body } as never, actor: { ...(staleActor as object), id: 'tmod' } as never, moduleRef })).resolves.toBeUndefined();
      expect(await pg.db.select({ id: D.id }).from(D).where(eq(D.req, 'tmod6'))).toHaveLength(1);
    });

    it('[TP2202-R1-02] dict.request만 있는 계정(biz)이 새 키로 type:"model" → 403이 아니라 400 VALIDATION_FORMAT(field type) · 문서 없음', async () => {
      const r = await req('POST', '/approvals', { who: 'tbiz', body: newBody([word('모델종류')], { type: 'model' }), idem: `appr-type-${++seq}` });
      expect([r.status, r.body.code, r.body.field], JSON.stringify(r.body)).toEqual([400, 'VALIDATION_FORMAT', 'type']);
      expect(await pg.db.select({ id: D.id }).from(D).where(eq(D.req, 'tbiz'))).toHaveLength(0);
    });
  });

  describe('전이(승인 · 반려 · 항목별 반려 · 회수)', () => {
    it('[MD-20] DA 승인 → final 단계 · rev 2 · 이력 · outbox(appr:<id>:2:notify) · 최종 승인(가짜 포트) → done · 포트 입력', async () => {
      const d = await submit('tmod', [word('진행단어')]);
      const a = await act('tda', d.id, 'approve', 1, { step: 'da' });
      expect(a.status, JSON.stringify(a.body)).toBe(200);
      expect(a.body).toMatchObject({ step: 'final', rev: 2 });
      expect(a.headers.etag).toBe('2');
      expect(await pg.db.select({ k: O.bizKey }).from(O).where(eq(O.bizKey, `appr:${d.id}:2:notify`))).toHaveLength(1);
      // 1단계 승인자(tda)는 최종 승인 불가 · 신청자도 불가 → owner만
      const f = await act('town', d.id, 'approve', 2);
      expect(f.status, JSON.stringify(f.body)).toBe(200);
      expect(f.body).toMatchObject({ step: 'done', rev: 3 });
      expect((await docRow(d.id)).doneAt).not.toBeNull();
      // [TP2202-06] 최종 승인 성공의 예약 해제는 반영 포트(203) 몫 — 가짜 포트는 해제하지 않으므로 202가 지우지 않았으면 그대로
      expect(await resOf(d.id)).toEqual(['w-진행단어']);
      const call = fake.calls.at(-1)!;
      expect(call).toMatchObject({ doc: { id: d.id, rev: 2, type: 'dict' }, actor: { id: 'town' }, items: [{ key: 'w-진행단어', status: 'pending' }] });
      expect((await histOf(d.id)).map((h) => [h.act, h.step, h.who])).toEqual([['submit', 'da', 'tmod'], ['approve', 'da', 'tda'], ['approve', 'final', 'town']]);
      // 끝난 문서에 다시 승인 → 409 CONFLICT_STATE(rev 맞음)
      expect((await act('town2', d.id, 'approve', 3)).body).toMatchObject({ code: 'CONFLICT_STATE' });
    });

    it('[TP4107-01][MD-37] 목록 stepAt — 첫 단계는 신청 시각, 앞 단계 승인 뒤에는 그 승인 시각(오래전 신청이어도) · 끝난 문서는 칸 없음', async () => {
      const d = await submit('tmod', [word('진입단어')]);
      await pg.owner.db.update(D).set({ createdAt: sql`'2026-01-05T00:00:00Z'::timestamptz` } as never).where(eq(D.id, d.id));
      const row = async (who: string, box: string) => ((await req('GET', `/approvals?box=${box}&limit=200`, { who })).body.items as J[]).find((x) => x.id === d.id)!;
      expect(await row('tda', 'queue')).toMatchObject({ step: 'da', createdAt: '2026-01-05T00:00:00.000Z', stepAt: '2026-01-05T00:00:00.000Z' });
      expect((await act('tda', d.id, 'approve', 1, { step: 'da' })).status).toBe(200);
      const at = (await pg.db.select({ at: H.at }).from(H).where(and(eq(H.docId, d.id), eq(H.act, 'approve'))))[0]!.at.toISOString();
      const fin = await row('town', 'queue');
      expect(fin).toMatchObject({ step: 'final', createdAt: '2026-01-05T00:00:00.000Z', stepAt: at });
      expect(Date.parse(fin.stepAt as string)).toBeGreaterThan(Date.parse('2026-12-01T00:00:00Z'));
      expect(((await req('GET', `/approvals/${encodeURIComponent(d.id)}`, { who: 'town' })).body as J).stepAt).toBe(at);
      expect((await act('town', d.id, 'approve', 2)).status).toBe(200);
      expect(await row('tmod', 'mine')).not.toHaveProperty('stepAt');
    });

    it('[MD-20] 판정 순서 — rev 어긋남 409 STALE → 단계 다름 409 STATE → 결재선 밖 404 · 볼 수 있지만 처리 못함 403', async () => {
      const d = await submit('tmod', [word('순서단어')]);
      expect((await act('tda', d.id, 'approve', 9)).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      expect((await act('tda', d.id, 'approve', 1, { step: 'final' })).body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'STEP_MISMATCH' } });
      const own = await act('town', d.id, 'approve', 1); // owner는 결재선(최종) 위라 보이지만 DA 단계는 처리 못함
      expect(own.status).toBe(403);
      expect(own.body).toMatchObject({ code: 'FORBIDDEN' });
      const bz = await act('tbiz', d.id, 'approve', 1); // 업무 담당자는 사전 문서 결재선 밖 → 404
      expect(bz.status).toBe(404);
      expect((await docRow(d.id)).rev).toBe(1);
    });

    it('[MD-25][R-02][R-06] 자기 승인 — 허용: 사유 필수 · 최종 단계 자동 부착(사전 최종 승인을 끈 정책이어도) / 비허용: 대기함에 없음 · 403', async () => {
      await setPolicy(false, true);
      const d = await submit('tmulti', [word('자기단어')]);
      expect(d.line.steps).toEqual(['da']);
      expect((await act('tmulti', d.id, 'approve', 1)).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      const ok = await act('tmulti', d.id, 'approve', 1, { why: '급한 반영' });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ step: 'final', line: { steps: ['da', 'final'] } });
      // 자기 승인 이력 다음에 서버 이력 attach_final(F-438 · T-P2-605)
      expect((await histOf(d.id)).slice(-2)).toMatchObject([{ act: 'approve', self: true, why: '급한 반영' }, { act: 'attach_final', step: 'da', self: true }]);

      await setPolicy(true, false);
      const d2 = await submit('tmulti', [word('자기단어2')]);
      const q = await req('GET', '/approvals?box=queue&limit=200', { who: 'tmulti' });
      expect((q.body.items as J[]).map((x) => x.id)).not.toContain(d2.id);
      const no = await act('tmulti', d2.id, 'approve', 1, { why: '자기 승인' });
      expect(no.status).toBe(403);
      expect(no.body.message).toBe(SELF_OFF_MSG);
      expect((await req('GET', '/approvals?box=queue&limit=200', { who: 'tda' })).body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: d2.id, myTurn: true })]));
      await setPolicy(true, true);
    });

    it('[MD-25][R-02] 자기 승인인데 신청자가 아닌 최종 승인자가 없으면 403 — 목업 문구 · 문서 그대로', async () => {
      const d = await submit('tmulti', [word('최종없음')]);
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(inArray(schema.users.id, ['town', 'town2']));
      try {
        const r = await act('tmulti', d.id, 'approve', 1, { why: '자기 승인' });
        expect(r.status, JSON.stringify(r.body)).toBe(403);
        expect(r.body.message).toBe(SELF_NO_FINAL_MSG);
        expect(await docRow(d.id)).toMatchObject({ step: 'da', rev: 1 });
      } finally {
        await pg.db.update(schema.users).set({ status: 'active' }).where(inArray(schema.users.id, ['town', 'town2']));
      }
      for (const id of ['town', 'town2']) await login(id);
    });

    it('[ARCH-13.4] 반영 포트가 recheck_fail → 409 CONFLICT_STATE(detail.recheck) · 반영 없이 이력만 · 단계 · rev · 예약 그대로', async () => {
      const d = await submit('tmod', [word('재검사단어')]);
      await act('tda', d.id, 'approve', 1);
      fake.next = { ok: false, reason: 'recheck_fail', problems: [{ key: 'w-재검사단어', message: '같은 이름이 이미 반영됨' }] };
      try {
        const r = await act('town', d.id, 'approve', 2);
        expect(r.status).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { recheck: [{ key: 'w-재검사단어' }] } });
      } finally {
        fake.next = { ok: true, applied: [], impacts: [] };
      }
      expect(await docRow(d.id)).toMatchObject({ step: 'final', rev: 2 });
      expect((await histOf(d.id)).at(-1)).toMatchObject({ act: 'recheck_fail', step: 'final', who: 'town', why: 'w-재검사단어: 같은 이름이 이미 반영됨' });
      expect(await resOf(d.id)).toEqual(['w-재검사단어']);
    });

    it('[MD-21] 반려(사유 필수) · 회수(신청자만 — 남은 403) → 예약 모두 해제 · 끝남', async () => {
      const d = await submit('tmod', [word('반려단어'), word('반려단어2')]);
      expect((await act('tda', d.id, 'reject', 1, { why: '  ' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      const r = await act('tda', d.id, 'reject', 1, { why: '표준 아님' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ step: 'rejected', rev: 2 });
      expect(await resOf(d.id)).toEqual([]);

      const d2 = await submit('tmod', [word('회수단어')]);
      const other = await act('tmodin', d2.id, 'withdraw', 1, { why: '남의 회수' }); // tmodin은 결재 중 남의 문서를 못 봄 → 404
      expect(other.status).toBe(404);
      const da = await act('tda', d2.id, 'withdraw', 1, { why: '남의 회수' }); // DA는 결재선 위라 보임 → 신청자 아님 403
      expect(da.status).toBe(403);
      expect(da.body.message).toBe('신청자만 회수할 수 있습니다');
      expect((await act('tmod', d2.id, 'withdraw', 1, {})).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      const w = await act('tmod', d2.id, 'withdraw', 1, { why: '보완 뒤 다시' });
      expect(w.body).toMatchObject({ step: 'withdrawn', rev: 2 });
      expect(await resOf(d2.id)).toEqual([]);
    });

    it('[MD-28] 항목별 반려 — 그 항목 예약만 해제 · 항목 rejected · 의존 항목 재검사 표시(감사 · outbox) · 남은 항목 모두 반려면 문서 반려', async () => {
      await insertWord('W-IT-CD', '코드', 1, 'CD');
      await insertDomain('D-IT-CD', '코드C3');
      const d = await submit('tmod', [
        { key: 'w', kind: 'word', op: 'add', name: '부분단어', abbr: 'PART' },
        { key: 't', kind: 'term', op: 'add', name: '부분단어코드', abbr: 'PART_CD', parts: ['부분단어'], dom: '코드C3' },
        { key: 'x', kind: 'word', op: 'add', name: '독립단어', abbr: 'INDEP' },
      ]);
      expect((await act('tda', d.id, 'reject-items', 1, { why: '분해 오류', items: ['zz'] })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'items' });
      expect((await act('tda', d.id, 'reject-items', 1, { why: '분해 오류' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'items' });
      const r = await act('tda', d.id, 'reject-items', 1, { why: '분해 오류', items: ['w'] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'da', rev: 2 });
      expect((r.body.items as J[]).find((x) => x.key === 'w')).toMatchObject({ status: 'rejected', rejectWhy: '분해 오류' });
      expect(await resOf(d.id)).toEqual(['t', 'x']);
      const [o] = await pg.db.select({ p: O.payload }).from(O).where(eq(O.bizKey, `appr:${d.id}:2:notify`));
      expect(o!.p).toMatchObject({ act: 'reject_items', items: ['w'], recheck: ['t'] });
      const all = await act('tda', d.id, 'reject-items', 2, { why: '나머지도', items: ['t', 'x'] });
      expect(all.body).toMatchObject({ step: 'rejected', rev: 3 });
      expect(await resOf(d.id)).toEqual([]);
    });

    it('[ARCH-13.4] 같은 rev로 승인 ‖ 회수 동시 → 하나만 성공, 진 쪽 409 CONFLICT_STALE_REVISION(둘 다 문서 잠금을 기다린 것을 확인)', async () => {
      const d = await submit('tmod', [word('경합단어')]);
      const [a, w] = await whileDocLocked(d.id, [() => act('tda', d.id, 'approve', 1), () => act('tmod', d.id, 'withdraw', 1, { why: '경합 회수' })]);
      expect([a!.status, w!.status].sort()).toEqual([200, 409]);
      expect((a!.status === 409 ? a : w)!.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      expect((await docRow(d.id)).rev).toBe(2);
      expect((await histOf(d.id)).filter((h) => h.act !== 'submit')).toHaveLength(1);
    });

    it('[ARCH-13.4][R-07] 문서 잠금 대기 중 실행자 역할 회수 → 그 문서를 더는 못 보면 없는 문서와 같은 404(존재 숨김) · 쓰기 없음', async () => {
      await login('tda3', { roles: ['da'], systems: ['ERP'] });
      const d = await submit('tmod', [word('회수경합')]);
      // 가드를 통과한 요청이 없는 문서를 만났을 때의 응답(회수 뒤에는 가드가 먼저 403 — 경합 창 안의 응답만 비교한다)
      const none = await act('tda3', 'REQ-1999-9999', 'approve', 1);
      const [r] = await whileDocLocked(d.id, [() => act('tda3', d.id, 'approve', 1)], () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tda3')));
      expect([r!.status, r!.body.code], JSON.stringify(r!.body)).toEqual([404, 'NOT_FOUND']);
      expect([none.status, none.body.code]).toEqual([r!.status, r!.body.code]);
      expect(await docRow(d.id)).toMatchObject({ step: 'da', rev: 1 });
      expect(await histOf(d.id)).toHaveLength(1);
    });

    it('[ARCH-13.4][R-07] 잠금 대기 중 회수 — 볼 수 있는 문서만 403(권한) · 401(세션), 못 보는 문서는 세션 회수여도 404', async () => {
      // 권한 회수: 신청자는 역할을 잃어도 자기 문서를 본다 → 403 FORBIDDEN_STALE_PERMISSION
      await login('tmod3', { roles: ['modeler'], systems: ['ERP'], kind: 'out' });
      const d = await submit('tmod3', [word('신청자회수')]);
      const [w] = await whileDocLocked(d.id, [() => act('tmod3', d.id, 'withdraw', 1, { why: '회수' })], () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tmod3')));
      expect([w!.status, w!.body.code], JSON.stringify(w!.body)).toEqual([403, 'FORBIDDEN_STALE_PERMISSION']);
      expect(await docRow(d.id)).toMatchObject({ step: 'da', rev: 1 });
      // 세션 회수: 볼 수 있는 문서(결재선 위 DA) → 401 SESSION_REVOKED
      await login('tda4', { roles: ['da'], systems: ['ERP'] });
      const d2 = await submit('tmod', [word('세션회수')]);
      const bump = (id: string) => async () => { const u = (await pg.db.select({ r: schema.users.sessRev }).from(schema.users).where(eq(schema.users.id, id)))[0]!; await pg.db.update(schema.users).set({ sessRev: u.r + 1 }).where(eq(schema.users.id, id)); };
      const [s] = await whileDocLocked(d2.id, [() => act('tda4', d2.id, 'approve', 1)], bump('tda4'));
      expect([s!.status, s!.body.code], JSON.stringify(s!.body)).toEqual([401, 'SESSION_REVOKED']);
      // 세션 회수: 못 보는 문서(사전 문서 결재선 밖 — 업무 담당자) → 404, 없는 문서와 같음
      await login('tbiz2', { roles: ['biz'], systems: ['ERP'] });
      const d3 = await submit('tmod', [word('세션회수2')]);
      const [h] = await whileDocLocked(d3.id, [() => act('tbiz2', d3.id, 'approve', 1)], bump('tbiz2'));
      expect([h!.status, h!.body.code], JSON.stringify(h!.body)).toEqual([404, 'NOT_FOUND']);
      expect(await docRow(d2.id)).toMatchObject({ step: 'da', rev: 1 });
      expect(await docRow(d3.id)).toMatchObject({ step: 'da', rev: 1 });
    });

    it('[TP2202-05][MD-20] 최종 승인 독립성 — owner를 겸한 신청자 · owner를 겸한 DA 승인자는 각각 403 · 문서 · 예약 그대로', async () => {
      await setPolicy(true, true);
      await login('townreq', { roles: ['modeler', 'owner'], systems: ['ERP'] });
      await login('tdaown', { roles: ['da', 'owner'], systems: ['ERP'] });
      try {
        // 신청자 = owner
        const a = await submit('townreq', [word('독립신청자')]);
        expect((await act('tda', a.id, 'approve', 1, { step: 'da' })).status).toBe(200);
        const ra = await act('townreq', a.id, 'approve', 2);
        expect([ra.status, ra.body.code], JSON.stringify(ra.body)).toEqual([403, 'FORBIDDEN']);
        expect(await docRow(a.id)).toMatchObject({ step: 'final', rev: 2 });
        expect(await resOf(a.id)).toEqual(['w-독립신청자']);
        // 1단계 DA 승인자 = owner
        const b = await submit('tmod', [word('독립승인자')]);
        expect((await act('tdaown', b.id, 'approve', 1, { step: 'da' })).status).toBe(200);
        const rb = await act('tdaown', b.id, 'approve', 2);
        expect([rb.status, rb.body.code], JSON.stringify(rb.body)).toEqual([403, 'FORBIDDEN']);
        expect(await docRow(b.id)).toMatchObject({ step: 'final', rev: 2 });
        expect(await resOf(b.id)).toEqual(['w-독립승인자']);
        // 상세 버튼도 같은 판정
        expect((await req('GET', `/approvals/${b.id}`, { who: 'tdaown' })).body.actions).toMatchObject({ approve: false });
        expect((await histOf(b.id)).map((h) => h.act)).toEqual(['submit', 'approve']);
      } finally {
        await pg.db.delete(schema.userRoles).where(inArray(schema.userRoles.userId, ['townreq', 'tdaown']));
      }
    });
  });

  describe('목록 · 상세 · 열람(R-07)', () => {
    it('[R-07][MD-26] box 4종 × 9계정 = canUserSeeDoc · canUserAct(목록 SQL과 판정 함수가 같은 답, 볼 수 없는 문서는 빠짐)', async () => {
      // 참조자 문서(끝난 · 결재 중) 한 쌍
      const c1 = await submit('tmod', [word('참조끝')], { cc: ['tview', 'tbiz'] });
      await act('tda', c1.id, 'reject', 1, { why: '끝내기' });
      await submit('tmod', [word('참조중')], { cc: ['tview'] });
      const { ctx, users } = await loadRulesCtx(pg.db);
      const ids = (await pg.db.select({ id: D.id }).from(D)).map((r) => r.id);
      const hist = await loadHist(pg.db, ids);
      const docs = await Promise.all(ids.map(async (id) => { const r = (await loadDoc(pg.db, id))!; return { r, d: toApprovalDoc(r, hist.get(id) ?? []) }; }));
      for (const who of NINE) {
        const me = users.get(who)!;
        const expect4 = {
          all: docs.filter((x) => canUserSeeDoc(ctx, me, x.d)),
          mine: docs.filter((x) => x.r.req === who),
          cc: docs.filter((x) => x.r.cc.includes(who) && canUserSeeDoc(ctx, me, x.d)),
          queue: docs.filter((x) => inReview(x.d) && canUserAct(ctx, me, x.d, x.d.step)),
        };
        for (const [box, list] of Object.entries(expect4)) {
          const r = await req('GET', `/approvals?box=${box}&limit=200`, { who });
          expect(r.status, `${who} ${box}`).toBe(200);
          expect((r.body.items as J[]).map((x) => x.id).sort(), `${who} ${box}`).toEqual(list.map((x) => x.r.id).sort());
        }
      }
      // 참조자: 결재 중 문서는 안 보이고 끝난 문서만(FC-08)
      const cc = await req('GET', '/approvals?box=cc&limit=200', { who: 'tview' });
      expect((cc.body.items as J[]).map((x) => x.id)).toEqual([c1.id]);
    });

    it('[R-07] 상세 — 결재선 밖 결재 중 문서 404(없는 번호와 같음) · 끝난 문서는 da · owner · auditor 200 · tview 404', async () => {
      const d = await submit('tmod', [word('열람단어')]);
      for (const who of ['taud', 'tview', 'tmodin', 'tbiz', 'tadm']) {
        const r = await req('GET', `/approvals/${d.id}`, { who });
        expect([r.status, r.body.code], who).toEqual([404, 'NOT_FOUND']);
      }
      expect((await req('GET', '/approvals/REQ-1999-9999', { who: 'taud' })).body).toMatchObject({ code: 'NOT_FOUND' });
      for (const who of ['tmod', 'tda', 'tda2', 'town']) expect((await req('GET', `/approvals/${d.id}`, { who })).status, who).toBe(200);
      const da = await req('GET', `/approvals/${d.id}`, { who: 'tda' });
      expect(da.body.actions).toEqual({ approve: true, reject: true, rejectItems: true, withdraw: false });
      expect(da.headers.etag).toBe('1');
      await act('tda', d.id, 'reject', 1, { why: '끝' });
      for (const who of ['tda', 'town', 'taud']) expect((await req('GET', `/approvals/${d.id}`, { who })).status, who).toBe(200);
      expect((await req('GET', `/approvals/${d.id}`, { who: 'tview' })).status).toBe(404);
    });

    it('[TP2202-03] 신청 권한을 잃은 신청자 — 상세 actions.withdraw false(실제 회수 403과 같은 판정)', async () => {
      await login('tmod5', { roles: ['modeler'], systems: ['ERP'], kind: 'out' });
      const d = await submit('tmod5', [word('버튼회수')]);
      expect((await req('GET', `/approvals/${d.id}`, { who: 'tmod5' })).body.actions).toMatchObject({ withdraw: true });
      await pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'tmod5'));
      const g = await req('GET', `/approvals/${d.id}`, { who: 'tmod5' });
      expect(g.status, JSON.stringify(g.body)).toBe(200);
      expect(g.body.actions).toMatchObject({ withdraw: false });
      expect((await act('tmod5', d.id, 'withdraw', 1, { why: '회수' })).status).toBe(403);
    });

    it('[TP2202-01] 목록 커서 — 같은 밀리초(같은 마이크로초 포함)에 만든 문서들도 쪽을 넘겨 빠짐 · 중복 없음(all · queue)', async () => {
      const ds: string[] = [];
      for (let i = 0; i < 6; i++) ds.push((await submit('tmod', [word(`같은시각${i}`)])).id);
      // 앞으로 올 시각 하나의 같은 밀리초 안 — 두 쌍은 같은 마이크로초
      const at = ['2099-01-01 00:00:00.123456+00', '2099-01-01 00:00:00.123456+00', '2099-01-01 00:00:00.123457+00', '2099-01-01 00:00:00.123999+00', '2099-01-01 00:00:00.123001+00', '2099-01-01 00:00:00.123001+00'];
      for (let i = 0; i < ds.length; i++) await pg.owner.db.update(D).set({ createdAt: sql`${at[i]}::timestamptz` } as never).where(eq(D.id, ds[i]!));
      for (const box of ['all', 'queue']) {
        const full = ((await req('GET', `/approvals?box=${box}&limit=200`, { who: 'tda' })).body.items as J[]).map((x) => x.id as string);
        for (const id of ds) expect(full, box).toContain(id);
        for (const limit of [1, 2]) {
          const got: string[] = [];
          let cur: string | null = null;
          do {
            const r: Reply = await req('GET', `/approvals?box=${box}&limit=${limit}${cur ? `&cursor=${cur}` : ''}`, { who: 'tda' });
            expect(r.status, JSON.stringify(r.body)).toBe(200);
            got.push(...(r.body.items as J[]).map((x) => x.id as string));
            cur = r.body.nextCursor as string | null;
          } while (cur && got.length <= full.length);
          expect(got, `${box} limit ${limit}`).toEqual(full);
        }
        // [TP2202-R1-01] 옛 밀리초 커서(.123Z · 소수 없음)는 400 VALIDATION_FORMAT(field cursor) — .123000Z로 맞추면 .123001Z 문서가 빠진다
        for (const at of ['2099-01-01T00:00:00.123Z', '2099-01-01T00:00:00Z']) {
          const old = Buffer.from(JSON.stringify({ a: at, i: ds[0] }), 'utf8').toString('base64url');
          const r = await req('GET', `/approvals?box=${box}&limit=1&cursor=${old}`, { who: 'tda' });
          expect([r.status, r.body.code, r.body.field], `${box} ${at}`).toEqual([400, 'VALIDATION_FORMAT', 'cursor']);
        }
      }
    });

    it('목록 쪽 나눔 — limit · nextCursor로 빠짐 · 겹침 없이 전체 · 잘못된 커서 400', async () => {
      const all = (await req('GET', '/approvals?box=all&limit=200', { who: 'tda' })).body.items as J[];
      const got: string[] = [];
      let cur: string | null = null;
      do {
        const r: Reply = await req('GET', `/approvals?box=all&limit=3${cur ? `&cursor=${cur}` : ''}`, { who: 'tda' });
        got.push(...(r.body.items as J[]).map((x) => x.id));
        cur = r.body.nextCursor as string | null;
      } while (cur);
      expect(got).toEqual(all.map((x) => x.id));
      expect((await req('GET', '/approvals?box=all&cursor=bad', { who: 'tda' })).body).toMatchObject({ code: 'VALIDATION_FORMAT' });
    });

    it('[R-07] 사전 상세 pending — 수정 예약한 결재 중 문서: 볼 수 있으면 번호 · 단계, 못 보면 visible false만(번호 · 신청자 숨김)', async () => {
      await insertWord('W-PEND', '대기단어', 1, 'WPEND');
      const d = await submit('tmod', [{ key: 'p', kind: 'word', op: 'change', itemId: 'W-PEND', itemVer: 1, name: '대기단어', abbr: 'WPEND' }]);
      const seen = await req('GET', '/dictionary/word/W-PEND', { who: 'tda' });
      expect(seen.status, JSON.stringify(seen.body)).toBe(200);
      expect(seen.body.pending).toEqual([{ visible: true, docId: d.id, step: 'da', op: 'change', req: 'tmod', reqName: '시험 tmod' }]);
      const hidden = await req('GET', '/dictionary/word/W-PEND', { who: 'taud' });
      expect(hidden.body.pending).toEqual([{ visible: false, docId: null, step: null, op: null, req: null, reqName: null }]);
      await act('tmod', d.id, 'withdraw', 1, { why: '취소' });
      expect((await req('GET', '/dictionary/word/W-PEND', { who: 'tda' })).body.pending).toEqual([]);
    });
  });

  describe('결재 정책 · 역할별 · 세션', () => {
    it('[R-02] 정책 GET(저장 전 ver 0 기본 — 허용) · PUT 새 판 · 감사 · If-Match 어긋남 409 · admin만(그 밖 403)', async () => {
      const g = await req('GET', '/approval-policy', { who: 'tadm' });
      expect(g.status).toBe(200);
      const v = (g.body as { ver: number }).ver;
      const stale = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: v + 5, body: { finalDict: true, selfAppr: true, why: '경합' } });
      expect(stale.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      // 사전 최종 승인 끄기는 느슨해지는 변경 — 바로 적용하지 않고 관리 변경 확인 요청(T-P4-102 · R-01). 자기 승인 끄기(조이기)는 바로
      await setPolicy(true, true);
      const v1 = ((await req('GET', '/approval-policy', { who: 'tadm' })).body as { ver: number }).ver;
      const p = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: v1, body: { finalDict: false, selfAppr: false, why: '정책 바꿈' } });
      expect(p.status, JSON.stringify(p.body)).toBe(200);
      expect(p.body).toMatchObject({ ver: v1 + 1, finalDict: true, selfAppr: false, updatedBy: 'tadm', adminRequest: { kind: 'policy_loosen' } });
      expect(p.headers.etag).toBe(String(v1 + 1));
      expect((await pg.db.select({ act: AE.act }).from(AE).where(eq(AE.why, '자기 승인: 허용 → 비허용 — 정책 바꿈'))).map((a) => a.act)).toEqual(['설정 변경 — 자기 승인']);
      expect(await pg.db.select({ act: AE.act }).from(AE).where(eq(AE.why, '결재선: 사전 최종 승인 끔 — 정책 바꿈'))).toEqual([]);
      const c = await req('POST', `/admin-requests/${(p.body.adminRequest as { id: string }).id}/confirm`, { who: 'town', ifMatch: 1 });
      expect(c.status, c.raw).toBe(200);
      expect((await req('GET', '/approval-policy', { who: 'tadm' })).body).toMatchObject({ ver: v1 + 2, finalDict: false, selfAppr: false });
      const acts = (await pg.db.select({ act: AE.act, actor: AE.actorId }).from(AE).where(eq(AE.why, '결재선: 사전 최종 승인 끔 — 정책 바꿈')));
      expect(acts).toEqual([{ act: '설정 변경 — 결재선', actor: 'town' }]);
      await setPolicy(true, true);
      for (const who of NINE.filter((x) => x !== 'tadm')) {
        expect((await req('GET', '/approval-policy', { who })).status, who).toBe(403);
        expect((await req('PUT', '/approval-policy', { who, ifMatch: 0, body: { finalDict: true, selfAppr: true, why: 'x' } })).status, who).toBe(403);
      }
    });

    it('9계정 신청 — modeler · biz · da 201, admin · owner · auditor · 조회만 403', async () => {
      const got: Record<string, number> = {};
      for (const who of NINE) got[who] = (await req('POST', '/approvals', { who, body: newBody([word(`역할${who}`)]) })).status;
      expect(got).toEqual({ tadm: 403, tda: 201, tda2: 201, tmod: 201, tmodin: 201, town: 403, taud: 403, tview: 403, tbiz: 201 });
    });

    it('9계정 DA 승인 — DA 단계는 da만(남의 문서) 200, 볼 수 없는 계정 404 · 보지만 처리 못함 403', async () => {
      const d = await submit('tmod', [word('역할승인')]);
      const got: Record<string, number> = {};
      for (const who of NINE.filter((x) => x !== 'tda' && x !== 'tda2')) got[who] = (await act(who, d.id, 'approve', 1)).status;
      expect(got).toEqual({ tadm: 403, tmod: 403, tmodin: 403, town: 403, taud: 403, tview: 403, tbiz: 404 });
      expect((await act('tda2', d.id, 'approve', 1)).status).toBe(200); // 사전 문서는 기관 전체(담당 시스템 무관)
    });

    it('미로그인 401 AUTH_REQUIRED · 비밀번호 변경 세션 403 SESSION_PASSWORD_CHANGE_REQUIRED', async () => {
      expect((await req('GET', '/approvals')).body).toMatchObject({ code: 'AUTH_REQUIRED' });
      const r = await req('GET', '/approvals', { who: 'tdatmp' });
      expect(r.status).toBe(403);
      expect(r.body).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
    });
  });
});
