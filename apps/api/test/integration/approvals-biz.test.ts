import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { PoolClient } from 'pg';
import { schema } from '@neodb/db';
import { decodeModelVersionStateNotice, defaultCheckPolicy, type ModelVersionStateNotice, type Role } from '@neodb/domain';
import { daIds } from '@neodb/rules';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { loadDoc, loadHist, toApprovalDoc } from '../../src/approvals/approvals.sql.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-605 통합 — 업무 검토 단계(FB-7): 할당 업무 영역 저장(설정 › 사용자) · 판정 입력 areas · 업무 검토 차례 · 할당 필요 이력 · 자기 승인 이력 행(F-438) ·
// 모델 문서 부수 효과(확정 · 편집 복귀 · NOTIFY). 모델 문서는 602(확정 신청) 전이라 시험이 DB에 직접 만든다(영역 · 버전 review · 스냅샷 · 문서).
// 할당은 넓히기가 기관 담당자 확인(D-017 — 409)이라 시험 준비는 iam.user_areas에 직접 넣는다.

const D = schema.documents, H = schema.docHistory, O = schema.outboxEvents, AE = schema.auditEvents, MV = schema.modelVersions, UA = schema.userAreas;
type Method = 'GET' | 'POST' | 'PATCH';
interface MkUser { roles: Role[]; systems: string[] }
const ACCOUNTS: Record<string, MkUser> = {
  tda: { roles: ['da'], systems: ['ERP'] },
  tda2: { roles: ['da'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP', 'RQMS'] },
  town: { roles: ['owner'], systems: ['ERP', 'RQMS'] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
  tmulti: { roles: ['modeler', 'da'], systems: ['ERP'] },
  // 독립성(BH-171) — 신청자 · DA 승인자 · 업무 검토 승인자가 업무 담당자를 겸할 때
  tmb: { roles: ['modeler', 'biz'], systems: ['ERP'] },
  tdb: { roles: ['da', 'biz'], systems: ['ERP'] },
  tob: { roles: ['owner', 'biz'], systems: ['ERP'] },
};

describe('통합: 업무 검토 단계 · 할당 업무 영역 · 모델 부수 효과(T-P2-605)', () => {
  let pg: TestPg;
  let api: TestApi;
  let listener: PoolClient;
  const notes: ModelVersionStateNotice[] = [];
  const ck: Record<string, string> = {};
  let seq = 0;

  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: number } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (method === 'POST' && url.startsWith('/systems')) headers['idempotency-key'] = `k-${randomUUID()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  async function login(id: string) {
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function mkUser(id: string, o: MkUser) {
    await addUser(pg.db, { id, roles: o.roles });
    await pg.db.update(schema.users).set({ name: `시험 ${id}`, company: '시험회사', org: '시험팀', phone: '010-1234-5678' }).where(eq(schema.users.id, id));
    for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
    await login(id);
  }
  async function mkArea(code: string, name: string): Promise<string> {
    const r = await req('POST', `/systems/${code}/areas`, { who: 'tadm', body: { name } });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }
  const assign = (userId: string, areaId: string) => pg.owner.db.insert(UA).values({ userId, areaId, by: 'tadm' });
  /** 모델 문서 — 영역 ver 1(영역을 만들 때 edit로 생김)을 review + 제출 스냅샷으로 바꾸고 문서 · 신청 이력을 넣는다(602 신청 대신) */
  async function mkModelDoc(o: { area: string; system: string; req: string; line: string[] }): Promise<string> {
    const hash = createHash('sha256').update(`snap-${++seq}`).digest('hex');
    const [snap] = await pg.owner.db.insert(schema.snapshots).values({ areaId: o.area, ver: 1, hash, body: {}, seq: 0, by: o.req, origin: 'submit', checkVer: defaultCheckPolicy().ver }).returning({ id: schema.snapshots.id });
    await pg.owner.db.update(MV).set({ state: 'review', snapshotId: snap!.id }).where(and(eq(MV.areaId, o.area), eq(MV.ver, 1)));
    const id = `REQ-2099-${String(9000 + seq).padStart(4, '0')}`;
    await pg.owner.db.insert(D).values({
      id, type: 'model', step: 'da', line: o.line, systemCode: o.system, req: o.req, key: `model:${o.area}`, area: o.area, modelVer: 1,
      title: `모델 확정 ${seq}`, why: '모델 확정 신청', snapshotId: snap!.id, snapshotHash: hash,
    } as never);
    await pg.owner.db.insert(H).values({ docId: id, step: 'da', act: 'submit', who: o.req, why: '모델 확정 신청' });
    return id;
  }
  const act = (who: string, id: string, kind: 'approve' | 'reject' | 'withdraw', rev: number, body: unknown = {}) => req('POST', `/approvals/${id}/${kind}`, { who, ifMatch: rev, body });
  const docRow = async (id: string) => (await pg.db.select({ step: D.step, rev: D.rev, line: D.line, snapshotId: D.snapshotId }).from(D).where(eq(D.id, id)))[0]!;
  const histOf = async (id: string) => pg.db.select({ act: H.act, step: H.step, who: H.who, self: H.self, why: H.why }).from(H).where(eq(H.docId, id)).orderBy(H.id);
  const verOf = async (area: string) => pg.db.select({ ver: MV.ver, state: MV.state, snapshotId: MV.snapshotId, baseVer: MV.baseVer }).from(MV).where(eq(MV.areaId, area)).orderBy(MV.ver);
  const outboxOf = async (id: string) => pg.db.select({ key: O.bizKey, payload: O.payload }).from(O).where(sql`${O.bizKey} like ${`appr:${id}:%`}`).orderBy(O.bizKey);
  const notesFor = (docId: string) => notes.filter((n) => n.docId === docId);
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10)); };

  let eHr = '', rq = '';

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await login('tadm');
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    await pg.db.insert(schema.userSystems).values({ userId: 'tadm', systemCode: '전체' });
    for (const [id, o] of Object.entries(ACCOUNTS)) await mkUser(id, o);
    eHr = await mkArea('ERP', '인사관리');
    rq = await mkArea('RQMS', '요구사항');
    await assign('tbiz', eHr);
    listener = await pg.pool.connect();
    listener.on('notification', (m) => { const n = m.payload ? decodeModelVersionStateNotice(m.payload) : null; if (n) notes.push(n); });
    await listener.query('listen model_version_state');
  });

  afterAll(async () => {
    listener?.release();
    await api?.close();
    await pg?.stop();
  });

  describe('업무 검토 차례 · 할당 필요(BH-approvals-169)', () => {
    it('[BH-approvals-169][FB-7] e_hr 모델 문서 DA 승인 → 업무 검토 단계 · 알림 outbox에 업무 담당자 · 이력 DA 승인', async () => {
      const id = await mkModelDoc({ area: eHr, system: 'ERP', req: 'tmod', line: ['da', 'biz', 'final'] });
      const r = await act('tda', id, 'approve', 1);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'biz' });
      expect((await histOf(id)).map((h) => h.act)).toEqual(['submit', 'approve']);
      const hist = r.body.history as Array<{ act: string; label: string }>;
      expect(hist.map((h) => h.label)).toEqual(['신청', 'DA 승인']);
      const ob = await outboxOf(id);
      expect(ob).toHaveLength(1);
      expect(ob[0]!.payload).toMatchObject({ docId: id, act: 'approve', from: 'da', to: 'biz', req: 'tmod', recipients: ['tbiz'] });
    });

    it('[BH-approvals-169][FB-7] 할당자 0명 영역(RQMS) 문서를 업무 검토 결재선으로 만든 뒤 DA 승인 → 이력 biz_unassigned · 감사', async () => {
      const id = await mkModelDoc({ area: rq, system: 'RQMS', req: 'tmod', line: ['da', 'biz'] });
      const r = await act('tda2', id, 'approve', 1);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'biz' });
      const h = await histOf(id);
      expect(h.map((x) => [x.act, x.step, x.who])).toEqual([['submit', 'da', 'tmod'], ['approve', 'da', 'tda2'], ['biz_unassigned', 'biz', 'tda2']]);
      expect((r.body.history as Array<{ label: string }>).map((x) => x.label)).toEqual(['신청', 'DA 승인', '업무 검토 담당자 없음 — 할당 필요']);
      const au = await pg.db.select({ act: AE.act, target: AE.target }).from(AE).where(and(eq(AE.act, '업무 검토 담당자 없음 — 할당 필요'), sql`${AE.target} like ${`%${id}%`}`));
      expect(au).toHaveLength(1);
      expect((await outboxOf(id))[0]!.payload).toMatchObject({ to: 'biz', recipients: [] });
    });
  });

  describe('업무 검토 승인 · 반려 · 마지막 승인(BH-approvals-170 · 모델 부수 효과)', () => {
    it('[BH-approvals-170][ARCH-13.4] tbiz 대기함 1건 · 승인 → 최종 → 기관 담당자 승인 → 버전 confirmed · 다음 버전 만들지 않음(D-070 1) · NOTIFY confirmed', async () => {
      const area = await mkArea('ERP', `급여-${++seq}`);
      await assign('tbiz', area);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da', 'biz', 'final'] });
      expect((await act('tda', id, 'approve', 1)).status).toBe(200);
      const q = await req('GET', '/approvals?box=queue', { who: 'tbiz' });
      expect(q.status).toBe(200);
      expect((q.body.items as Array<{ id: string; myTurn: boolean }>).filter((x) => x.id === id)).toEqual([expect.objectContaining({ id, myTurn: true })]);
      const g = await req('GET', `/approvals/${id}`, { who: 'tbiz' });
      expect(g.body.actions).toMatchObject({ approve: true, reject: true });
      const b = await act('tbiz', id, 'approve', 2);
      expect(b.status, JSON.stringify(b.body)).toBe(200);
      expect(b.body).toMatchObject({ step: 'final' });
      expect((b.body.history as Array<{ label: string }>).map((x) => x.label)).toEqual(['신청', 'DA 승인', '업무 담당자 승인']); // F-1509 — 목업 STEP_ROLE.biz
      const f = await act('town', id, 'approve', 3);
      expect(f.status, JSON.stringify(f.body)).toBe(200);
      expect(f.body).toMatchObject({ step: 'done' });
      const v = await verOf(area);
      expect(v.map((x) => [x.ver, x.state, x.baseVer])).toEqual([[1, 'confirmed', null]]);
      expect(v[0]!.snapshotId).toBe((await docRow(id)).snapshotId);
      await settle();
      expect(notesFor(id)).toEqual([expect.objectContaining({ areaId: area, ver: 1, event: 'confirmed', state: 'confirmed', docId: id })]);
    });

    it('[BH-approvals-170][ARCH-13.4] 업무 검토 반려 → 문서 rejected · 버전 edit · snapshot_id 비움 · 문서 스냅샷 유지 · NOTIFY edit', async () => {
      const area = await mkArea('ERP', `근태-${++seq}`);
      await assign('tbiz', area);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da', 'biz', 'final'] });
      expect((await act('tda', id, 'approve', 1)).status).toBe(200);
      expect((await act('tbiz', id, 'reject', 2, {})).status).toBe(400); // 사유 필수
      const r = await act('tbiz', id, 'reject', 2, { why: '업무 규칙과 다름' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'rejected' });
      const v = await verOf(area);
      expect(v.map((x) => [x.ver, x.state, x.snapshotId])).toEqual([[1, 'edit', null]]);
      expect((await docRow(id)).snapshotId).not.toBeNull();
      await settle();
      expect(notesFor(id)).toEqual([expect.objectContaining({ areaId: area, ver: 1, event: 'edit', state: 'edit', docId: id })]);
    });

    it('[BH-approvals-170] 업무 검토로 끝나는 결재선(최종 없음) — tbiz 승인이 마지막 승인 → done · confirmed · 다음 버전 없음(D-070 1)', async () => {
      const area = await mkArea('ERP', `복리-${++seq}`);
      await assign('tbiz', area);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da', 'biz'] });
      expect((await act('tda', id, 'approve', 1)).status).toBe(200);
      const r = await act('tbiz', id, 'approve', 2);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'done' });
      expect((await verOf(area)).map((x) => [x.ver, x.state])).toEqual([[1, 'confirmed']]);
    });

    it('[ARCH-13.4] 신청자 회수 → 버전 edit · snapshot_id 비움 · 문서 스냅샷 유지', async () => {
      const area = await mkArea('ERP', `교육-${++seq}`);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da', 'final'] });
      const r = await act('tmod', id, 'withdraw', 1, { why: '다시 고쳐 신청' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'withdrawn' });
      expect((await verOf(area)).map((x) => [x.ver, x.state, x.snapshotId])).toEqual([[1, 'edit', null]]);
      expect((await docRow(id)).snapshotId).not.toBeNull();
      await settle();
      expect(notesFor(id).map((n) => n.event)).toEqual(['edit']);
    });

    it('[ARCH-13.4] 버전 행이 이미 review가 아니면 409 CONFLICT_STATE — 문서 · 이력 그대로(전부 롤백)', async () => {
      const area = await mkArea('ERP', `평가-${++seq}`);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da'] });
      // 다른 경로가 버전을 바꾼 상황(같은 버전을 edit로 — 제약상 snapshot_id도 비움)
      await pg.owner.db.update(MV).set({ state: 'edit', snapshotId: null }).where(and(eq(MV.areaId, area), eq(MV.ver, 1)));
      const r = await act('tda', id, 'approve', 1);
      expect(r.status, JSON.stringify(r.body)).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE' });
      expect(await docRow(id)).toMatchObject({ step: 'da', rev: 1 });
      expect((await histOf(id)).map((h) => h.act)).toEqual(['submit']);
    });
  });

  describe('업무 검토 처리자 독립성 · 실행 때 다시 읽기(BH-approvals-171 · F7-03)', () => {
    it('[BH-approvals-171][FB-7] 할당 밖 영역 · 신청자 · DA 승인자는 업무 검토 불가, 업무 검토 승인자는 최종 승인 불가', async () => {
      const area = await mkArea('ERP', `회계-${++seq}`);
      for (const u of ['tmb', 'tdb', 'tob']) await assign(u, area);
      // 할당 밖: tbiz는 이 영역 할당이 없어 문서가 보이지 않는다 — 없는 문서와 같은 404(R-07 · 기존 열람 판정)
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmb', line: ['da', 'biz', 'final'] });
      expect((await act('tdb', id, 'approve', 1)).status).toBe(200);
      expect((await act('tbiz', id, 'approve', 2)).status).toBe(404);
      expect((await req('GET', `/approvals/${id}`, { who: 'tbiz' })).status).toBe(404);
      for (const who of ['tmb', 'tdb']) {
        const r = await act(who, id, 'approve', 2);
        expect(r.status, `${who} ${JSON.stringify(r.body)}`).toBe(403);
        expect((await req('GET', `/approvals/${id}`, { who })).body.actions).toMatchObject({ approve: false, reject: false });
      }
      expect((await act('tob', id, 'approve', 2)).status).toBe(200); // 업무 검토 = tob
      const f = await act('tob', id, 'approve', 3);
      expect(f.status, JSON.stringify(f.body)).toBe(403); // 업무 검토 승인자는 최종 승인 불가
      expect(await docRow(id)).toMatchObject({ step: 'final', rev: 3 });
    });

    it('[F7-03][FB-7] 승인 직전 할당을 줄이면(다른 트랜잭션) 업무 검토 승인 거부 · 문서 그대로', async () => {
      const area = await mkArea('ERP', `총무-${++seq}`);
      await assign('tbiz', area);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmod', line: ['da', 'biz', 'final'] });
      expect((await act('tda', id, 'approve', 1)).status).toBe(200);
      await pg.owner.db.delete(UA).where(and(eq(UA.userId, 'tbiz'), eq(UA.areaId, area)));
      const r = await act('tbiz', id, 'approve', 2);
      expect(r.status, JSON.stringify(r.body)).toBe(404); // 할당이 없어지면 그 문서도 안 보인다(실행 때 DB에서 다시 읽음)
      expect(await docRow(id)).toMatchObject({ step: 'biz', rev: 2 });
      expect((await histOf(id)).map((h) => h.act)).toEqual(['submit', 'approve']);
    });
  });

  describe('자기 승인 이력 행(F-438 · BH-approvals-107)', () => {
    it('[F-438][BH-approvals-107][R-02] 최종 없는 결재선의 자기 승인 → 이력 ‘DA 승인(자기 승인)’ 다음 ‘자기 승인 — 최종 승인 단계 추가’ · daIds 한 명', async () => {
      const area = await mkArea('ERP', `자산-${++seq}`);
      const id = await mkModelDoc({ area, system: 'ERP', req: 'tmulti', line: ['da'] });
      const r = await act('tmulti', id, 'approve', 1, { why: '자기 승인 사유' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ step: 'final', line: { steps: ['da', 'final'] } });
      const h = await histOf(id);
      expect(h.map((x) => [x.act, x.step, x.who, x.self])).toEqual([['submit', 'da', 'tmulti', false], ['approve', 'da', 'tmulti', true], ['attach_final', 'da', 'tmulti', true]]);
      expect(h[2]!.why).toBe('자기 승인한 문서는 최종 승인을 거칩니다(R-02)');
      const labels = (r.body.history as Array<{ label: string; self: boolean }>).map((x) => [x.label, x.self]);
      expect(labels).toEqual([['신청', false], ['DA 승인', true], ['자기 승인 — 최종 승인 단계 추가', true]]);
      const d = (await loadDoc(pg.db, id))!;
      expect(daIds(toApprovalDoc(d, (await loadHist(pg.db, [id])).get(id)!))).toEqual(['tmulti']);
      // 최종 승인은 기관 담당자가 — 자기 승인자는 다시 못 한다
      expect((await act('tmulti', id, 'approve', 2)).status).toBe(403);
      expect((await act('town', id, 'approve', 2)).status).toBe(200);
    });
  });

  describe('설정 › 사용자 할당 업무 영역(BH-settings-155)', () => {
    const patch = (id: string, body: unknown) => req('PATCH', `/users/${id}`, { who: 'tadm', body });
    const sessRev = async (id: string) => (await pg.db.select({ r: schema.users.sessRev }).from(schema.users).where(eq(schema.users.id, id)))[0]!.r;
    const areasOf = async (id: string) => (await pg.db.select({ a: UA.areaId }).from(UA).where(eq(UA.userId, id))).map((x) => x.a).sort();

    it('[BH-settings-155][FB-7] 조회 응답에 areas · 업무 담당자 아님 400 · 담당 시스템 밖 400 · 없는 영역 400', async () => {
      const u = await req('GET', '/users/tbiz', { who: 'tadm' });
      expect(u.status).toBe(200);
      expect(u.body.areas).toContain(eHr);
      const list = await req('GET', '/users?q=tbiz', { who: 'tadm' });
      expect((list.body.items as Array<{ id: string; areas: string[] }>).find((x) => x.id === 'tbiz')!.areas).toContain(eHr);
      const a = await patch('tmod', { areas: [eHr] });
      expect(a.status).toBe(400);
      expect(a.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas', message: '할당 업무 영역은 업무 담당자 역할에만 둡니다' });
      const b = await patch('tbiz', { areas: [rq] });
      expect(b.status).toBe(400);
      expect(b.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas', message: '담당 시스템 밖 업무 영역은 할당할 수 없습니다 — 요구사항' });
      const c = await patch('tbiz', { areas: [randomUUID()] });
      expect(c.status).toBe(400);
      expect(c.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas' });
    });

    it('[BH-settings-155][F7-01] 넓히기는 기관 담당자 확인 요청(role_widen — after.areas에 넓힌 영역) — 할당은 그대로 · 같이 보낸 칸은 저장(T-P4-102)', async () => {
      const extra = await mkArea('ERP', `넓힘-${++seq}`);
      const before = await areasOf('tbiz');
      const r = await patch('tbiz', { areas: [...before, extra], phone: '010-9999-0000' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ adminRequest: { kind: 'role_widen' } });
      const [q] = await pg.db.select().from(schema.adminRequests).where(and(eq(schema.adminRequests.target, 'tbiz'), eq(schema.adminRequests.status, 'wait')));
      expect(q).toMatchObject({ kind: 'role_widen', before: { areas: before }, after: { areas: [...before, extra].sort() } });
      expect(await areasOf('tbiz')).toEqual(before);
      expect((await req('GET', '/users/tbiz', { who: 'tadm' })).body.phone).toBe('010-9999-0000');
      // 다음 시험이 같은 사람을 다시 넓히지 않게 요청을 취소한다(신청자 tadm)
      const w = await req('POST', `/admin-requests/${q!.id}/withdraw`, { who: 'tadm', ifMatch: q!.rev });
      expect(w.status, JSON.stringify(w.body)).toBe(200);
      expect(w.body).toMatchObject({ status: 'withdrawn' });
    });

    it('[BH-settings-155][TP2605-03] 지운 영역 — 새로 넣기 400(unknown_area) · 이미 할당된 지운 영역 빼기 200', async () => {
      const gone = await mkArea('ERP', `지움-${++seq}`);
      const other = await mkArea('ERP', `지움-${++seq}`);
      await assign('tbiz', gone);
      await pg.owner.db.update(schema.areas).set({ deletedAt: sql`now()`, purgeAt: sql`now() + interval '30 days'`, off: true, offAt: sql`now()` }).where(sql`${schema.areas.id} in (${gone}, ${other})`);
      const before = await areasOf('tbiz');
      expect(before).toContain(gone);
      const add = await patch('tbiz', { areas: [...before, other] });
      expect(add.status, JSON.stringify(add.body)).toBe(400);
      expect(add.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas', detail: { reason: 'unknown_area', areas: [other] } });
      // 지운 영역을 그대로 둔 채 다른 칸을 바꿔도 된다(keep) — 빼기는 언제나 된다
      const rm = await patch('tbiz', { areas: before.filter((a) => a !== gone) });
      expect(rm.status, JSON.stringify(rm.body)).toBe(200);
      expect(await areasOf('tbiz')).toEqual(before.filter((a) => a !== gone));
    });

    it('[BH-settings-155][F7-03][F7-05] 줄이기 · 비우기는 바로 저장 + 세션 회수(sess_rev 오름) + 감사 ‘할당 업무 영역 전 → 후’', async () => {
      const keep = await mkArea('ERP', `유지-${++seq}`);
      await assign('tbiz', keep);
      const before = await areasOf('tbiz');
      const rev0 = await sessRev('tbiz');
      const r = await patch('tbiz', { areas: [keep] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ changed: true, user: { areas: [keep] } });
      expect(await areasOf('tbiz')).toEqual([keep]);
      expect(await sessRev('tbiz')).toBeGreaterThan(rev0);
      const [au] = await pg.db.select({ act: AE.act, why: AE.why }).from(AE).where(and(eq(AE.target, '시험 tbiz (tbiz)'), sql`${AE.why} like '할당 업무 영역%'`)).orderBy(sql`${AE.at} desc`).limit(1);
      expect(au!.act).toBe('사용자 정보 수정');
      expect(au!.why).toMatch(/^할당 업무 영역 .*인사관리.* → 유지-\d+$/);
      expect(before.length).toBeGreaterThan(1);
      // 업무 담당자 역할을 빼면 할당도 비운다
      const s = await patch('tbiz', { roles: ['modeler'] });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      expect(await areasOf('tbiz')).toEqual([]);
    });
  });
});
