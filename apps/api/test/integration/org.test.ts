import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, userRow, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-102 통합 — org 모듈(기관 정보 · 사업 · 사업 종료 · 관리 변경 확인 요청 · 역할 변경 영향 · 이름 · 부서 수정)과
// 모든 저장 경로(결재 정책 · 시스템 모델 확정 최종 승인 · 사용자 등록 · 수정)의 ‘확인 대기’를 실제 DB(앱 계정 neodb_app)로.
// 권한: 가드 403 · 신청자 · 받는 사람 자기 확인 403(self_request · self_target) · 볼 수 없는 요청 404 · 남의 내 요청 경로 없음.

const AR = schema.adminRequests, AE = schema.auditEvents, N = schema.notifications, U = schema.users, UR = schema.userRoles, PJ = schema.projects;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
interface MkUser { roles: Role[]; systems: string[]; kind?: 'in' | 'out' | 'aud' }
const ACCOUNTS: Record<string, MkUser> = {
  tadm2: { roles: ['admin'], systems: ['전체'] },
  town: { roles: ['owner'], systems: ['ERP', 'RQMS'] },
  town2: { roles: ['owner'], systems: ['ERP'] },
  tmod: { roles: ['modeler'], systems: ['ERP', 'RQMS'] },
  tmod2: { roles: ['modeler'], systems: ['ERP'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tview: { roles: [], systems: ['ERP'] },
  tpro: { roles: ['modeler'], systems: ['ERP'] },
};

describe('통합: org — 관리 변경 확인 요청 · 사업 · 기관 정보(T-P4-102)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  /** 실행일(KST) 기준 날짜(F-1382 — 고정 날짜는 그 날이 지나면 기한 지남으로 실패한다) */
  const kstDay = (days: number): string => new Date(Date.now() + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
  const PJ_FROM = kstDay(-30); // 사업 시작(지난 날)
  const PJ_TO = kstDay(60); // 사업 종료 = 외주 계정 기한(아직 남음 — 로그인 가능)
  const PJ_EXT = kstDay(240); // 기간 연장 뒤 종료
  const EXT2_UNTIL = kstDay(-14); // 이미 지난 기한(로그인 불가)

  async function req(method: Method, url: string, o: { who: string; body?: unknown; ifMatch?: number | string; idem?: boolean } = { who: 'tadm' }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem) headers['idempotency-key'] = `k-${randomUUID()}`;
    return api.call(method, `/api/v1${url}`, { cookie: ck[o.who]!, ...(o.body !== undefined ? { body: o.body } : {}), headers });
  }
  async function login(id: string) {
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  }
  async function mkUser(id: string, o: MkUser) {
    await addUser(pg.db, { id, roles: o.roles });
    await pg.db.update(U).set({ name: `시험 ${id}`, company: '시험회사', org: '시험팀', phone: '010-1234-5678', kind: o.kind ?? 'in', ...(o.kind && o.kind !== 'in' ? { until: '2099-12-31' } : {}) }).where(eq(U.id, id));
    for (const systemCode of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode });
    await login(id);
  }
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;
  const arRow = async (id: string) => (await pg.db.select().from(AR).where(eq(AR.id, id)))[0]!;
  const rolesOf = async (id: string) => (await pg.db.select({ r: UR.role }).from(UR).where(eq(UR.userId, id))).map((x) => x.r).sort();
  const acts = async (act: string) => pg.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, actorId: AE.actorId }).from(AE).where(eq(AE.act, act)).orderBy(desc(AE.id));
  const notes = async (userId: string) => pg.db.select({ kind: N.kind, title: N.title, href: N.href }).from(N).where(eq(N.userId, userId)).orderBy(desc(N.id));
  const policy = async (who = 'tadm') => (await req('GET', '/approval-policy', { who })).body as { ver: number; finalDict: boolean; selfAppr: boolean };
  const confirm = (who: string, id: string, rev: number) => req('POST', `/admin-requests/${id}/confirm`, { who, ifMatch: rev });

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await pg.db.update(U).set({ name: '관리자', company: '시험회사', org: '시험팀', phone: '010-1234-5678' }).where(eq(U.id, 'tadm'));
    await login('tadm');
    for (const [code, dbms] of [['ERP', 'Oracle'], ['RQMS', 'PostgreSQL']] as const) {
      const r = await req('POST', '/systems', { who: 'tadm', idem: true, body: { code, name: `${code} 시스템`, dbms, dbmsVersion: '1', schema: code.toLowerCase() } });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    }
    await pg.db.insert(schema.userSystems).values({ userId: 'tadm', systemCode: '전체' });
    for (const [id, o] of Object.entries(ACCOUNTS)) await mkUser(id, o);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('결재 정책 느슨해짐(R-01)', () => {
    it('[R-01][BH-approvals-151] 사전 최종 승인 끄기 → 지금 정책은 그대로 + 확인 요청(adminRequest) · 확인할 기관 담당자에게 알림 · 감사', async () => {
      const p0 = await policy();
      const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: false, selfAppr: p0.selfAppr, why: '사전 결재를 빠르게' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ finalDict: true, adminRequest: { kind: 'policy_loosen', no: expect.stringMatching(/^AR-\d{3}$/) } });
      const id = (r.body.adminRequest as { id: string }).id;
      expect(await arRow(id)).toMatchObject({ status: 'wait', requester: 'tadm', target: null, before: { finalDict: true }, after: { finalDict: false }, why: '사전 결재를 빠르게' });
      expect((await acts('관리 변경 확인 요청'))[0]).toMatchObject({ kind: 'admin', actorId: 'tadm' });
      for (const o of ['town', 'town2']) expect((await notes(o))[0]).toMatchObject({ kind: 'appr', title: expect.stringContaining('확인 요청 — 결재 정책 — 사전 신청 최종 승인 끔') });
      expect(await notes('tadm')).toEqual([]);

      // 신청자는 확인할 수 없다(가드는 users로 통과 — 서비스가 self_request)
      const self = await confirm('tadm', id, 1);
      expect(self.status).toBe(403);
      expect(self.body).toMatchObject({ code: 'FORBIDDEN', message: '내가 신청한 변경은 확인할 수 없습니다', detail: { reason: 'self_request' } });
      // 기관 담당자 아닌 사람(DA)은 가드에서 403
      expect((await confirm('tda', id, 1)).status).toBe(403);

      const ok = await confirm('town', id, 1);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ applied: true, request: { status: 'ok', decidedBy: 'town', decidedByName: '시험 town', rev: 2 } });
      expect((await policy()).finalDict).toBe(false);
      expect((await acts('관리 변경 확인 — 적용'))[0]).toMatchObject({ actorId: 'town', kind: 'admin' });
      expect((await notes('tadm'))[0]).toMatchObject({ kind: 'res', title: expect.stringContaining('확인됨 · 적용') });

      // 이미 처리됨 재확인 — 다른 기관 담당자가 옛 화면으로 다시 확인하면 409 already_decided(지금 상태)
      const again = await confirm('town2', id, 1);
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'already_decided', status: 'ok' } });
    });

    it('[R-01] 조이기는 바로(요청 없음) · 확인할 기관 담당자(나 말고)가 없으면 409 no_confirmer — 아무것도 저장하지 않는다', async () => {
      const p0 = await policy();
      const tight = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: true, selfAppr: p0.selfAppr, why: '다시 조임' } });
      expect(tight.status).toBe(200);
      expect(tight.body).toMatchObject({ finalDict: true, adminRequest: null, ver: p0.ver + 1 });
      // 기관 담당자 둘을 잠시 중지
      for (const o of ['town', 'town2']) expect((await req('POST', `/users/${o}/stop`, { who: 'tadm', body: { why: '시험' } })).status).toBe(200);
      const p1 = await policy();
      const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p1.ver, body: { finalDict: false, selfAppr: p1.selfAppr, why: '확인자 없음' } });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'no_confirmer' } });
      expect(await policy()).toMatchObject({ ver: p1.ver, finalDict: true });
      expect(await pg.db.select().from(AR).where(eq(AR.why, '확인자 없음'))).toEqual([]);
      for (const o of ['town', 'town2']) {
        expect((await req('POST', `/users/${o}/resume`, { who: 'tadm' })).status).toBe(200);
        await login(o);
      }
    });
  });

  describe('결재 정책 변경 알림(BH-settings-039 · 목업 settings.html 501)', () => {
    const changed = async (id: string) => (await pg.db.select({ kind: N.kind, title: N.title, body: N.body, href: N.href }).from(N).where(eq(N.userId, id)).orderBy(desc(N.id))).filter((n) => n.title === '결재 정책이 바뀌었습니다');
    it('[BH-settings-039][R-01] 결재선 · 자기 승인이 바로 바뀌면 다른 활성 기관 담당자에게 ‘결재 정책이 바뀌었습니다’ — 저장한 본인 · 중지 계정 · 기관 담당자 아닌 사람은 받지 않음', async () => {
      expect((await req('POST', '/users/town2/stop', { who: 'tadm', body: { why: '시험' } })).status).toBe(200);
      try {
        const p0 = await policy();
        if (p0.selfAppr === false) {
          // 비허용 → 허용은 느슨해짐 — 먼저 확인받아 허용으로 만든다
          const lo = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: p0.finalDict, selfAppr: true, why: '준비' } });
          const ar = lo.body.adminRequest as { id: string };
          expect((await confirm('town', ar.id, 1)).status).toBe(200);
        }
        const p1 = await policy();
        expect(p1.selfAppr).toBe(true);
        // 앞 시험의 조이기(R-01)로 이미 받은 알림이 있을 수 있다 — 이번 저장 전후 수로 본다
        const others = ['town2', 'tda', 'tmod', 'tview'];
        const n0 = (await changed('town')).length;
        const base: Record<string, number> = {};
        for (const id of others) base[id] = (await changed(id)).length;
        // 자기 승인 비허용(조이는 변경 — 바로 적용)
        const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p1.ver, body: { finalDict: p1.finalDict, selfAppr: false, why: '알림 시험' } });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(r.body).toMatchObject({ selfAppr: false, adminRequest: null });
        const got = await changed('town');
        expect(got.length).toBe(n0 + 1);
        expect(got[0]).toEqual({ kind: 'sys', title: '결재 정책이 바뀌었습니다', body: '자기 승인: 허용 → 비허용', href: '/audit' });
        for (const id of others) expect((await changed(id)).length, id).toBe(base[id]);
        expect(await changed('tadm')).toEqual([]);
        // 운영 목표만 바뀌면(결재선 · 자기 승인 그대로) 알리지 않는다(목업 — lineChg · 자기 승인만)
        const p2 = await policy();
        expect((await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p2.ver, body: { finalDict: p2.finalDict, selfAppr: false, slaDays: 6, why: '목표' } })).status).toBe(200);
        expect((await changed('town')).length).toBe(n0 + 1);
        // TP4G6S7-05 — 운영 목표와 자기 승인을 함께 바꾸면 본문에 즉시 적용된 변경 전부(목업 494 ~ 501: 운영 목표 · 자기 승인 · 결재선 순)
        const lo = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: (await policy()).ver, body: { finalDict: p2.finalDict, selfAppr: true, why: '준비' } });
        expect((await confirm('town', (lo.body.adminRequest as { id: string }).id, 1)).status).toBe(200);
        const p3 = await policy();
        expect(p3).toMatchObject({ selfAppr: true, slaDays: 6 });
        const both = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p3.ver, body: { finalDict: p3.finalDict, selfAppr: false, slaDays: 7, why: '함께' } });
        expect(both.status, JSON.stringify(both.body)).toBe(200);
        const got2 = await changed('town');
        expect(got2.length).toBe(n0 + 2);
        expect(got2[0]).toEqual({ kind: 'sys', title: '결재 정책이 바뀌었습니다', body: '운영 목표: 결재 기한 6일 → 7일 · 자기 승인: 허용 → 비허용', href: '/audit' });
      } finally {
        expect((await req('POST', '/users/town2/resume', { who: 'tadm' })).status).toBe(200);
        await login('town2');
      }
    });
    it('[BH-settings-039] 시스템 모델 확정 최종 승인 켜기(바로 적용) → 기관 담당자 알림 ‘결재선: 모델 최종 승인 (시스템 이름) 켬’', async () => {
      const s = (await req('GET', '/systems/RQMS', { who: 'tadm' })).body as { rev: number; finalModel: boolean };
      if (s.finalModel) {
        const off = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: s.rev, body: { finalModel: false, why: '준비' } });
        expect((await confirm('town', (off.body.adminRequest as { id: string }).id, 1)).status).toBe(200);
      }
      const n0 = (await changed('town2')).length;
      const rev = ((await req('GET', '/systems/RQMS', { who: 'tadm' })).body as { rev: number }).rev;
      const on = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: rev, body: { finalModel: true } });
      expect(on.status, JSON.stringify(on.body)).toBe(200);
      const got = await changed('town2');
      expect(got.length).toBe(n0 + 1);
      expect(got[0]).toEqual({ kind: 'sys', title: '결재 정책이 바뀌었습니다', body: '결재선: 모델 최종 승인 RQMS 시스템 켬', href: '/audit' });
      expect(await changed('tadm')).toEqual([]);
    });
  });

  describe('시스템 모델 확정 최종 승인 끄기(F-322)', () => {
    it('[F-322][R-01] 사유 없이 끄면 400 field why · 사유와 함께면 확인 요청(다른 칸은 바로) · 같은 칸 대기면 409 pending_exists · 확인되면 꺼짐', async () => {
      const s0 = await req('GET', '/systems/ERP', { who: 'tadm' });
      const rev0 = s0.body.rev as number;
      const noWhy = await req('PATCH', '/systems/ERP', { who: 'tadm', ifMatch: rev0, body: { finalModel: false } });
      expect(noWhy.status).toBe(400);
      expect(noWhy.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      const r = await req('PATCH', '/systems/ERP', { who: 'tadm', ifMatch: rev0, body: { finalModel: false, description: '인사 · 급여', why: '소규모 시스템' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ finalModel: true, description: '인사 · 급여', adminRequest: { kind: 'policy_loosen' } });
      const id = (r.body.adminRequest as { id: string }).id;
      expect(await arRow(id)).toMatchObject({ before: { finalModel: { ERP: true } }, after: { finalModel: { ERP: false } }, title: '결재 정책 — 모델 확정 최종 승인 끔(ERP 시스템)' });
      const dup = await req('PATCH', '/systems/ERP', { who: 'tadm', ifMatch: r.body.rev as number, body: { finalModel: false, why: '다시' } });
      expect(dup.status).toBe(409);
      expect(reason(dup)).toBe('pending_exists');
      const ok = await confirm('town', id, 1);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect((await req('GET', '/systems/ERP', { who: 'tadm' })).body).toMatchObject({ finalModel: false });
      // 켜기는 바로
      const on = await req('PATCH', '/systems/ERP', { who: 'tadm', ifMatch: (await req('GET', '/systems/ERP', { who: 'tadm' })).body.rev as number, body: { finalModel: true } });
      expect(on.body).toMatchObject({ finalModel: true, adminRequest: null });
    });
  });

  describe('높은 역할 부여 확인(R-03 · D-017)', () => {
    it('[R-03][BH-approvals-152] 받는 사람은 자기 역할을 확인할 수 없다(self_target) · 확인되면 역할 적용 + 받는 사람 세션 끝남(sess_rev)', async () => {
      // F-1496 · T-P5-002 — owner + da는 위험한 겸임이라 새로 생기면 사유(riskyWhy)가 필수다
      const r = await req('PATCH', '/users/town2', { who: 'tadm', body: { roles: ['owner', 'da'], riskyWhy: '시험 — 역할 확인 흐름' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ adminRequest: { kind: 'role_grant' }, user: { roles: ['owner'], pendingRoles: ['da'] } });
      const id = (r.body.adminRequest as { id: string }).id;
      // 확인 대기 역할은 결재 판정 밖 — 지금 역할에 없다
      expect(await rolesOf('town2')).toEqual(['owner']);
      const self = await confirm('town2', id, 1);
      expect(self.status).toBe(403);
      expect(self.body).toMatchObject({ message: '나에게 주는 역할은 내가 확인할 수 없습니다', detail: { reason: 'self_target' } });
      const rev0 = (await userRow(pg.db, 'town2')).sessRev;
      const ok = await confirm('town', id, 1);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(await rolesOf('town2')).toEqual(['da', 'owner']);
      expect((await userRow(pg.db, 'town2')).sessRev).toBeGreaterThan(rev0);
      expect((await api.me(ck.town2!)).status).toBe(401);
      await login('town2');
      // 받는 사람 · 신청자 모두 결과 알림
      expect((await notes('town2'))[0]).toMatchObject({ kind: 'res', title: expect.stringContaining('확인됨 · 적용') });
    });

    it('[R-03][TP4101-01] 확인 직전 시작 값이 바뀌면 적용하지 않고 stale 저장 + 감사 + 신청자 알림을 남긴 뒤 409 CONFLICT_STATE(detail stale)', async () => {
      const r = await req('PATCH', '/users/tmod', { who: 'tadm', body: { roles: ['modeler', 'da'] } });
      const id = (r.body.adminRequest as { id: string }).id;
      // 그사이 담당을 줄임(바로 적용)
      expect((await req('PATCH', '/users/tmod', { who: 'tadm', body: { systems: ['ERP'] } })).status).toBe(200);
      const st = await confirm('town', id, 1);
      expect(st.status).toBe(409);
      expect(st.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'stale', status: 'stale' } });
      expect(await arRow(id)).toMatchObject({ status: 'stale', decidedBy: 'town' });
      expect(await rolesOf('tmod')).toEqual(['modeler']);
      expect((await acts('관리 변경 적용 안 함 — 값이 바뀜'))[0]).toMatchObject({ actorId: 'town', why: expect.stringMatching(/^AR-/) });
      expect((await notes('tadm'))[0]).toMatchObject({ title: expect.stringContaining('적용 안 함 — 값이 바뀜') });
    });

    it('[R-03] 거절 — 사유 없으면 400 · 사유와 함께 no + 신청자 · 받는 사람 알림. 볼 수 없는 Admin의 취소는 404 · rev 어긋남 409', async () => {
      const r = await req('PATCH', '/users/tmod2', { who: 'tadm', body: { roles: ['modeler', 'da'] } });
      const id = (r.body.adminRequest as { id: string }).id;
      const no = await req('POST', `/admin-requests/${id}/reject`, { who: 'town', ifMatch: 1, body: { why: '  ' } });
      expect(no.status).toBe(400);
      expect(no.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      // 다른 Admin(확인 권한 없음 · 신청자 · 받는 사람 아님)에게는 요청이 없는 것과 같다(존재 숨김)
      expect((await req('POST', `/admin-requests/${id}/withdraw`, { who: 'tadm2', ifMatch: 1 })).status).toBe(404);
      const stale = await req('POST', `/admin-requests/${id}/reject`, { who: 'town', ifMatch: 9, body: { why: '겸임 불가' } });
      expect(stale.status).toBe(409);
      expect(stale.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const rj = await req('POST', `/admin-requests/${id}/reject`, { who: 'town', ifMatch: 1, body: { why: '겸임 불가' } });
      expect(rj.status, JSON.stringify(rj.body)).toBe(200);
      expect(rj.body).toMatchObject({ applied: false, request: { status: 'no', rejectWhy: '겸임 불가' } });
      expect((await notes('tmod2'))[0]).toMatchObject({ kind: 'res', title: expect.stringContaining('거절됨') });
      expect(await rolesOf('tmod2')).toEqual(['modeler']);
    });

    it('[D-123⑥] 기한이 지난 요청은 처리 요청이 오면 expired로 저장한 뒤 409 already_decided(status expired)', async () => {
      const r = await req('PATCH', '/users/tview', { who: 'tadm', body: { roles: ['da'] } });
      const id = (r.body.adminRequest as { id: string }).id;
      await pg.owner.db.update(AR).set({ until: new Date(Date.now() - 1000), createdAt: new Date(Date.now() - 2000) }).where(eq(AR.id, id));
      const x = await confirm('town', id, 1);
      expect(x.status).toBe(409);
      expect(x.body).toMatchObject({ detail: { reason: 'already_decided', status: 'expired' } });
      expect(await arRow(id)).toMatchObject({ status: 'expired', decidedBy: null });
    });

    it('[R-03] 보기 — 목록은 행마다 다시 판정(신청자 · 받는 사람 · 확인 권한), 볼 수 없는 요청은 404 · 권한 없는 역할은 403', async () => {
      const r = await req('PATCH', '/users/tmod2', { who: 'tadm', body: { roles: ['modeler', 'auditor'] } });
      const id = (r.body.adminRequest as { id: string }).id;
      const own = await req('GET', '/admin-requests?status=wait', { who: 'town' });
      expect(own.status).toBe(200);
      expect((own.body.items as Array<{ id: string; canConfirm: boolean }>).find((x) => x.id === id)).toMatchObject({ canConfirm: true });
      expect(own.body.waitMine).toBeGreaterThanOrEqual(1);
      // 다른 Admin(확인 권한 없음 · 신청자 · 받는 사람 아님)은 그 요청을 못 본다
      expect((await req('GET', `/admin-requests/${id}`, { who: 'tadm2' })).status).toBe(404);
      expect(((await req('GET', '/admin-requests', { who: 'tadm2' })).body.items as Array<{ id: string }>).some((x) => x.id === id)).toBe(false);
      expect((await req('POST', `/admin-requests/${id}/confirm`, { who: 'tadm2', ifMatch: 1 })).status).toBe(404);
      // 신청자는 보고 deny = self_request
      expect((await req('GET', `/admin-requests/${id}`, { who: 'tadm' })).body).toMatchObject({ canConfirm: false, deny: 'self_request' });
      // DA(admin.confirm · users · settings 없음)는 가드 403
      expect((await req('GET', '/admin-requests', { who: 'tda' })).status).toBe(403);
      // 받는 사람의 내 요청(세션 전용)
      const mine = await req('GET', '/me/admin-requests', { who: 'tmod2' });
      expect((mine.body.items as Array<{ id: string }>).map((x) => x.id)).toContain(id);
      expect((await req('POST', `/admin-requests/${id}/withdraw`, { who: 'tadm', ifMatch: 1 })).body).toMatchObject({ status: 'withdrawn' });
    });

    it('[D-142][TP4106-R01] 상세는 요청 번호(AR-…)로도 찾는다 — 알림 링크 ar=번호. 열람 범위는 id와 같다(범위 밖 · 없는 번호 404)', async () => {
      const r = await req('PATCH', '/users/tda', { who: 'tadm', body: { roles: ['da', 'auditor'] } });
      const a = r.body.adminRequest as { id: string; no: string };
      expect(a.no).toMatch(/^AR-/);
      const byNo = await req('GET', `/admin-requests/${encodeURIComponent(a.no)}`, { who: 'town' });
      expect(byNo.status).toBe(200);
      expect(byNo.body).toMatchObject({ id: a.id, no: a.no, canConfirm: true });
      expect((await req('GET', `/admin-requests/${encodeURIComponent(a.no)}`, { who: 'tadm2' })).status).toBe(404);
      expect((await req('GET', '/admin-requests/AR-NOPE-999', { who: 'town' })).status).toBe(404);
    });

    it('[R-16] 영향 보기 — 늘어나는 일 · 위험한 겸임 · gate confirm · 확인할 사람 수(읽기만), 없는 사용자 404 · Admin 아니면 403', async () => {
      const r = await req('POST', '/role-impact', { who: 'tadm', body: { userId: 'tmod', roles: ['modeler', 'da', 'owner'], systems: ['ERP'] } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ gate: 'confirm', confirm: { roles: ['da', 'owner'] }, risky: expect.stringContaining('DA + 기관 담당자'), activeOwners: 2 });
      expect(r.body.confirmers).toBeGreaterThanOrEqual(1);
      expect((r.body.plus as string[])).toContain('admin.confirm');
      expect((await req('POST', '/role-impact', { who: 'tadm', body: { userId: 'nobody', roles: [], systems: ['ERP'] } })).status).toBe(404);
      expect((await req('POST', '/role-impact', { who: 'town', body: { userId: null, roles: [], systems: ['ERP'] } })).status).toBe(403);
    });
  });

  describe('이름 · 부서 수정 요청(BH-mypage-074 ~ 076 · D-123⑦)', () => {
    it('[BH-mypage-074][BH-mypage-075] 만들기 → 대기 하나 · 두 번째 409 pending_exists → Admin이 확인하면 이름 · 부서 바뀜, Admin 자기 요청은 self_request · 남의 요청 취소는 not_requester', async () => {
      await login('tmod'); // 앞 시험에서 담당을 줄여 세션이 끝났다
      const prevRev = (await userRow(pg.db, 'tmod')).profileRev;
      const c = await req('POST', '/me/profile-request', { who: 'tmod', idem: true, body: { name: '모델러새이름', org: '시험팀', why: '개명' } });
      expect(c.status, JSON.stringify(c.body)).toBe(201);
      expect(c.body).toMatchObject({ request: { kind: 'profile', target: 'tmod', before: { name: '시험 tmod', org: '시험팀' }, after: { name: '모델러새이름', org: '시험팀' } } });
      expect(c.body.confirmers).toBe(2);
      // 감사 = 목업 mypage.html 204줄 ‘이름 · 부서 수정 요청’ · 대상 ‘이름 (id)’ · 사유 ‘바뀐 칸 · 신청 사유’(T-P4-203 수정 2 — ‘관리 변경 확인 요청’이 아님)
      expect((await acts('이름 · 부서 수정 요청'))[0]).toMatchObject({ kind: 'admin', actorId: 'tmod', target: '시험 tmod (tmod)', why: '이름 시험 tmod → 모델러새이름 · 개명' });
      expect((await acts('관리 변경 확인 요청')).filter((x) => x.actorId === 'tmod')).toEqual([]);
      const g = await req('GET', '/me/profile-request', { who: 'tmod' });
      expect(g.status).toBe(200);
      expect(g.headers.etag).toBe('1');
      const dup = await req('POST', '/me/profile-request', { who: 'tmod', idem: true, body: { name: '또', org: '시험팀', why: '또' } });
      expect(dup.status).toBe(409);
      expect(reason(dup)).toBe('pending_exists');
      // 기관 담당자(admin.confirm)는 이름 · 부서를 확인하지 않는다(users 권한) — 볼 수도 없다
      const id = (c.body.request as { id: string }).id;
      expect((await confirm('town', id, 1)).status).toBe(404);
      // 볼 수 있는 Admin이라도 신청자가 아니면 취소할 수 없다
      const nr = await req('POST', `/admin-requests/${id}/withdraw`, { who: 'tadm2', ifMatch: 1 });
      expect(nr.status).toBe(403);
      expect(nr.body).toMatchObject({ code: 'FORBIDDEN', message: '신청한 사람만 요청을 취소할 수 있습니다', detail: { reason: 'not_requester' } });
      // 상태별 열람(TP4102-04 · org.openapi.json orgListAdminRequests) — 대기: 확인할 수 있는 Admin(users)은 보고, 기관 담당자(확인 못 함)는 목록에도 없다
      const ids = async (who: string, q = '') => ((await req('GET', `/admin-requests${q}`, { who })).body.items as Array<{ id: string }>).map((x) => x.id);
      expect(await ids('tadm')).toContain(id);
      expect(await ids('town')).not.toContain(id);
      expect((await req('GET', `/admin-requests/${id}`, { who: 'town' })).status).toBe(404);
      const ok = await confirm('tadm2', id, 1);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect((await userRow(pg.db, 'tmod')).name).toBe('모델러새이름');
      // 이름은 표시 이름 기본값 — 확인으로 바뀌면 마이페이지 프로필 rev도 오른다(TP4203b-01 If-Match)
      expect((await userRow(pg.db, 'tmod')).profileRev).toBe(prevRev + 1);
      // [BH-settings-157] F-1387 — 승인 감사 이름은 목업(settings.html 753) 그대로
      expect((await acts('이름 · 부서 수정(본인 요청 승인)'))[0]).toMatchObject({ actorId: 'tadm2', target: '모델러새이름 (tmod)', why: '이름 시험 tmod → 모델러새이름 · 개명' });
      // 끝난 뒤: 무관한 Admin(tadm)은 목록 · 상세 모두 못 보고(없는 것과 같은 404), 기관 담당자(admin.confirm)는 끝난 것을 모두 본다. 받는 사람은 그대로 본다
      expect(await ids('tadm')).not.toContain(id);
      expect(await ids('tadm', '?status=done')).not.toContain(id);
      expect((await req('GET', `/admin-requests/${id}`, { who: 'tadm' })).status).toBe(404);
      expect(await ids('town', '?status=done')).toContain(id);
      expect((await req('GET', `/admin-requests/${id}`, { who: 'town' })).body).toMatchObject({ id, status: 'ok', canConfirm: false, deny: null });
      expect(((await req('GET', '/me/admin-requests', { who: 'tmod' })).body.items as Array<{ id: string }>).map((x) => x.id)).toContain(id);
      // 건수 · 커서는 거른 뒤에 — 한 쪽씩 넘겨도 보이지 않는 요청이 끼지 않는다
      const p1 = await req('GET', '/admin-requests?limit=1', { who: 'tadm' });
      const all = await ids('tadm', '?limit=100');
      expect((p1.body.items as unknown[]).length).toBe(Math.min(1, all.length));
      if (all.length > 1) expect(p1.body.nextCursor).not.toBeNull();
      expect((await req('GET', '/me/profile-request', { who: 'tmod' })).status).toBe(204);

      const mine = await req('POST', '/me/profile-request', { who: 'tadm', idem: true, body: { name: '관리자', org: '새 부서', why: '전보' } });
      expect(mine.status).toBe(201);
      const s = await confirm('tadm', (mine.body.request as { id: string }).id, 1);
      expect(s.status).toBe(403);
      expect(s.body).toMatchObject({ detail: { reason: 'self_request' } });
    });

    it('[BH-mypage-076][TP4101-02] 취소는 요청 id + If-Match — 끝난 요청 A의 화면에서 새 요청 B를 취소하면 409 request_changed, requestId 없으면 400', async () => {
      const a = await req('POST', '/me/profile-request', { who: 'tda', idem: true, body: { name: 'DA가', org: '시험팀', why: 'A' } });
      const aid = (a.body.request as { id: string }).id;
      const wa = await req('POST', `/me/profile-request/withdraw?requestId=${aid}`, { who: 'tda', ifMatch: 1 });
      expect(wa.status, JSON.stringify(wa.body)).toBe(200);
      expect(wa.body).toMatchObject({ status: 'withdrawn' });
      expect((await acts('이름 · 부서 수정 요청 취소'))[0]).toMatchObject({ actorId: 'tda' });
      const b = await req('POST', '/me/profile-request', { who: 'tda', idem: true, body: { name: 'DA나', org: '시험팀', why: 'B' } });
      expect(b.status).toBe(201);
      const wrong = await req('POST', `/me/profile-request/withdraw?requestId=${aid}`, { who: 'tda', ifMatch: 1 });
      expect(wrong.status).toBe(409);
      expect(wrong.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'request_changed' } });
      expect((await req('POST', '/me/profile-request/withdraw', { who: 'tda', ifMatch: 1 })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'requestId' });
      // 남의 요청 id를 넣어도 내 대기 요청과 다르면 같은 409(경로에 남의 id 없음 — 존재를 알리지 않음)
      const other = await req('POST', '/me/profile-request', { who: 'tmod2', idem: true, body: { name: '다른', org: '시험팀', why: 'C' } });
      const oid = (other.body.request as { id: string }).id;
      expect(reason(await req('POST', `/me/profile-request/withdraw?requestId=${oid}`, { who: 'tda', ifMatch: 1 }))).toBe('request_changed');
      expect((await arRow(oid)).status).toBe('wait');
      // [BH-settings-158] F-1387 — 거절 감사 이름은 목업(settings.html 744) 그대로, 다른 종류의 ‘관리 변경 거절’이 아니다
      const before = (await acts('관리 변경 거절')).length;
      const rj = await req('POST', `/admin-requests/${oid}/reject`, { who: 'tadm', ifMatch: 1, body: { why: '근거 없음' } });
      expect(rj.status, JSON.stringify(rj.body)).toBe(200);
      expect((await acts('이름 · 부서 수정 요청 거절'))[0]).toMatchObject({ actorId: 'tadm', target: '시험 tmod2 (tmod2)', why: '이름 시험 tmod2 → 다른 · 근거 없음' });
      expect((await acts('관리 변경 거절')).length).toBe(before);
    });

    it('[BH-settings-158][TP4102f-01][TP4102f-02] 요청 뒤 이름이 바뀌면 거절 · 값이 바뀜 감사 대상 = 처리 시점 이름, 요청 당시 이름은 변경 내역(before)에 — 감사 로그 설정 칩에 든다', async () => {
      const r1 = await req('POST', '/me/profile-request', { who: 'tpro', idem: true, body: { name: '요청이름', org: '시험팀', why: '개명' } });
      expect(r1.status, JSON.stringify(r1.body)).toBe(201);
      const id1 = (r1.body.request as { id: string }).id;
      const ren = await req('PATCH', '/users/tpro', { who: 'tadm', body: { name: '중간이름' } });
      expect(ren.status, JSON.stringify(ren.body)).toBe(200);
      const rj = await req('POST', `/admin-requests/${id1}/reject`, { who: 'tadm', ifMatch: 1, body: { why: '근거 없음' } });
      expect(rj.status, JSON.stringify(rj.body)).toBe(200);
      expect((await acts('이름 · 부서 수정 요청 거절'))[0]).toMatchObject({ actorId: 'tadm', target: '중간이름 (tpro)', why: '이름 시험 tpro → 요청이름 · 근거 없음' });
      const [ev1] = await pg.db.select({ before: AE.before, after: AE.after }).from(AE).where(eq(AE.act, '이름 · 부서 수정 요청 거절')).orderBy(desc(AE.id)).limit(1);
      expect(ev1).toMatchObject({ before: { name: '시험 tpro' }, after: { name: '요청이름' } });

      const r2 = await req('POST', '/me/profile-request', { who: 'tpro', idem: true, body: { name: '두번째', org: '시험팀', why: '개명' } });
      expect(r2.status, JSON.stringify(r2.body)).toBe(201);
      const id2 = (r2.body.request as { id: string }).id;
      expect((await req('PATCH', '/users/tpro', { who: 'tadm', body: { name: '마지막이름' } })).status).toBe(200);
      const st = await confirm('tadm', id2, 1);
      expect(st.status, JSON.stringify(st.body)).toBe(409);
      expect(reason(st)).toBe('stale');
      expect((await acts('이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜'))[0]).toMatchObject({ actorId: 'tadm', target: '마지막이름 (tpro)', why: '이름 중간이름 → 두번째' });

      // 감사 로그 ‘설정’ 칩(kind=set)에 두 기록이 든다
      const ev = await req('GET', '/audit/events?kind=set&limit=100', { who: 'tadm' });
      expect(ev.status, JSON.stringify(ev.body)).toBe(200);
      const got = (ev.body.items as Array<{ act: string; target: string }>).map((x) => `${x.act}|${x.target}`);
      expect(got).toEqual(expect.arrayContaining(['이름 · 부서 수정 요청 거절|중간이름 (tpro)', '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜|마지막이름 (tpro)']));
    });

    it('[F-050][D-004] 승인 감사 쓰기 실패 → 500 · 프로필(이름 · 부서 · profile rev)도 요청(대기 · rev)도 그대로 — 프로필 변경과 요청 완료는 한 트랜잭션', async () => {
      // 앞 시험이 끝낸(거절 · 적용 안 함) 신청자 — 대기 요청 없음
      const before = await userRow(pg.db, 'tpro');
      const c = await req('POST', '/me/profile-request', { who: 'tpro', idem: true, body: { name: 'F050새이름', org: 'F050부서', why: '개명' } });
      expect(c.status, JSON.stringify(c.body)).toBe(201);
      const id = (c.body.request as { id: string }).id;
      await pg.owner.pool.query(`
        create function audit.it_f050_fail() returns trigger language plpgsql as $$
        begin if new.act = '이름 · 부서 수정(본인 요청 승인)' then raise exception '감사 쓰기 실패(F-050 시험)'; end if; return new; end $$;
        create trigger it_f050_fail before insert on audit.events for each row execute function audit.it_f050_fail();`);
      try {
        const r = await confirm('tadm2', id, 1);
        expect(r.status, JSON.stringify(r.body)).toBe(500);
        expect(r.body).toMatchObject({ code: 'SERVER_AUDIT_FAILED' });
      } finally {
        await pg.owner.pool.query('drop trigger it_f050_fail on audit.events; drop function audit.it_f050_fail();');
      }
      const after = await userRow(pg.db, 'tpro');
      expect({ name: after.name, org: after.org, profileRev: after.profileRev }).toEqual({ name: before.name, org: before.org, profileRev: before.profileRev });
      expect(await arRow(id)).toMatchObject({ status: 'wait', rev: 1, decidedAt: null, decidedBy: null });
      expect((await acts('이름 · 부서 수정(본인 요청 승인)')).filter((x) => x.target.includes('(tpro)'))).toEqual([]);
      // 감사가 고쳐지면 같은 요청을 다시 확인해 둘 다 함께 바뀐다
      const ok = await confirm('tadm2', id, 1);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(await userRow(pg.db, 'tpro')).toMatchObject({ name: 'F050새이름', org: 'F050부서' });
      expect(await arRow(id)).toMatchObject({ status: 'ok', rev: 2 });
    });
  });

  describe('기관 정보 · 사업 · 사업 종료(N-03 · R-10 · S-12)', () => {
    it('[F-779] 기관 정보 — 저장 전 rev 0 · 저장(If-Match 0) · 어긋난 rev 409 · 누구나 읽기(dict.view)', async () => {
      expect((await req('GET', '/org/info', { who: 'tview' })).body).toMatchObject({ name: '', dictName: '', rev: 0 });
      const s = await req('PUT', '/org/info', { who: 'tadm', ifMatch: 0, body: { name: '한국데이터', dictName: 'KDA 표준사전' } });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      expect(s.body).toMatchObject({ name: '한국데이터', rev: 1, updatedBy: 'tadm' });
      expect((await req('PUT', '/org/info', { who: 'tadm', ifMatch: 0, body: { name: 'x', dictName: 'y' } })).status).toBe(409);
      expect((await req('PUT', '/org/info', { who: 'tmod', ifMatch: 1, body: { name: 'x', dictName: 'y' } })).status).toBe(403);
      expect((await acts('설정 변경 — 기관 정보'))[0]).toMatchObject({ kind: 'admin' });
      // [BH-settings-005] F-1386 — 사전 이름만 바꾸면 감사의 바뀐 칸은 dictName 하나(name은 같은 값 — 빠진다)
      const d = await req('PUT', '/org/info', { who: 'tadm', ifMatch: 1, body: { name: '한국데이터', dictName: 'KDA 표준사전 2판' } });
      expect(d.status, JSON.stringify(d.body)).toBe(200);
      const ev = await req('GET', `/audit/events?q=${encodeURIComponent('기관 정보')}&limit=5`, { who: 'tadm' });
      expect(ev.status, JSON.stringify(ev.body)).toBe(200);
      const top = (ev.body.items as Array<{ act: string; changed: string[] }>).find((i) => i.act === '설정 변경 — 기관 정보')!;
      expect(top.changed).toEqual(['dictName']);
    });

    it('[N-03][R-10][S-12] 사업 등록 · 기간 연장(같은 종료일 계정 기한 함께) · 종료(인계 → 일괄 중지 → sess_rev · 내부 계정 연결 풂)', async () => {
      const bad = await req('POST', '/projects', { who: 'tadm', idem: true, body: { name: '차세대', vendor: '용역사', kind: 'out', from: PJ_FROM, to: PJ_TO, systems: ['NOPE'] } });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ field: 'systems' });
      const c = await req('POST', '/projects', { who: 'tadm', idem: true, body: { name: '차세대', vendor: '용역사', kind: 'out', from: PJ_FROM, to: PJ_TO, systems: ['ERP'] } });
      expect(c.status, JSON.stringify(c.body)).toBe(201);
      const pj = c.body.id as string;
      expect(pj).toMatch(/^PJ-\d{2}$/);
      // 외주 계정 2 · 내부 연결 1 — 계정 사업은 API로(TP4102-01 · 등록 · 수정의 projectId, 목업 settings.html 620 · 682줄)
      const extBody = (id: string, until: string, projectId: unknown) => ({
        id, company: '용역사', org: '개발팀', name: `시험 ${id}`, phone: '010-1234-5678', mail: `${id}@example.test`, roles: ['modeler'], systems: ['ERP'], kind: 'out', until, projectId,
      });
      const noPj = await req('POST', '/users', { who: 'tadm', body: extBody('ext0', PJ_TO, 'PJ-99') });
      expect(noPj.status).toBe(400);
      expect(noPj.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'projectId' });
      expect((await req('POST', '/users', { who: 'tadm', body: extBody('ext0', PJ_TO, 'x') })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'projectId' });
      for (const [id, until] of [['ext1', PJ_TO], ['ext2', EXT2_UNTIL]] as const) {
        const r = await req('POST', '/users', { who: 'tadm', body: extBody(id, until, pj) });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        expect(r.body).toMatchObject({ user: { id, projectId: pj, kind: 'out', until } });
        if (id !== 'ext1') continue; // ext2는 기한(EXT2_UNTIL — 실행일 14일 전)이 지나 로그인할 수 없다 — 세션은 ext1만(중지 뒤 401 확인)
        const l = await api.login(id, r.body.tempPassword as string);
        expect(l.status, `${id} 로그인`).toBe(200);
        ck[id] = l.cookie!;
      }
      expect((await acts('사용자 등록'))[0]).toMatchObject({ target: '시험 ext2 (ext2)', why: expect.stringContaining(`사업 ${pj}`) });
      // 자기 계정의 사업은 바꿀 수 없다(소속 칸 — 목업 703줄)
      expect((await req('PATCH', '/users/tadm', { who: 'tadm', body: { projectId: pj } })).body).toMatchObject({ code: 'FORBIDDEN_SELF_ROLE_CHANGE' });
      const link = await req('PATCH', '/users/tmod2', { who: 'tadm', body: { projectId: pj } });
      expect(link.status, JSON.stringify(link.body)).toBe(200);
      expect(link.body).toMatchObject({ changed: true, user: { projectId: pj } });
      expect((await acts('소속 · 기한 · 조회 범위 변경'))[0]).toMatchObject({ target: '시험 tmod2 (tmod2)', why: `사업 없음 → ${pj}` });
      // 같은 사업을 다시 보내면 바뀐 것 없음
      expect((await req('PATCH', '/users/tmod2', { who: 'tadm', body: { projectId: pj } })).body).toMatchObject({ changed: false });
      const ext = await req('PATCH', `/projects/${pj}`, { who: 'tadm', ifMatch: 1, body: { to: PJ_EXT } });
      expect(ext.status, JSON.stringify(ext.body)).toBe(200);
      expect(ext.body).toMatchObject({ usersUpdated: 1, project: { to: PJ_EXT, accounts: 3 } });
      expect((await userRow(pg.db, 'ext1')).until).toBe(PJ_EXT);
      expect((await userRow(pg.db, 'ext2')).until).toBe(EXT2_UNTIL);
      expect((await req('PATCH', `/projects/${pj}`, { who: 'tadm', ifMatch: 2, body: { to: kstDay(-400) } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'to' });

      // ext1이 담당한 업무 영역 — 인계 대상
      const area = await req('POST', '/systems/ERP/areas', { who: 'tadm', idem: true, body: { name: '인계영역' } });
      expect(area.status, JSON.stringify(area.body)).toBe(201);
      await pg.owner.db.update(schema.areas).set({ owner: 'ext1' }).where(eq(schema.areas.id, area.body.id as string));

      const plan = await req('GET', `/projects/${pj}/close-plan`, { who: 'tadm' });
      expect(plan.status, JSON.stringify(plan.body)).toBe(200);
      expect((plan.body.stop as Array<{ id: string }>).map((x) => x.id).sort()).toEqual(['ext1', 'ext2']);
      expect((plan.body.inner as Array<{ id: string }>).map((x) => x.id)).toEqual(['tmod2']);
      expect((plan.body.areas as Array<{ owner: string }>)).toEqual([expect.objectContaining({ owner: 'ext1', name: '인계영역' })]);
      expect((plan.body.heirs as Array<{ id: string }>).map((x) => x.id)).toContain('tmod');

      // 인계할 일이 있는데 인수자 없음 → 409 heir_required(아무것도 안 바뀜)
      const noHeir = await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 2, idem: true, body: { pick: ['ext1', 'ext2'], heir: null, why: '사업 끝' } });
      expect(noHeir.status).toBe(409);
      expect(reason(noHeir)).toBe('heir_required');
      expect((await userRow(pg.db, 'ext1')).status).toBe('active');
      // 고를 수 없는 계정 → pick_required, 사유 없음 400
      expect(reason(await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 2, idem: true, body: { pick: ['tmod2'], heir: 'tmod', why: 'x' } }))).toBe('pick_required');
      expect((await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 2, idem: true, body: { pick: ['ext1'], heir: 'tmod', why: ' ' } })).body).toMatchObject({ field: 'why' });
      // users 없는 기관 담당자는 가드 403
      expect((await req('POST', `/projects/${pj}/close`, { who: 'town', ifMatch: 2, idem: true, body: { pick: ['ext1'], heir: 'tmod', why: 'x' } })).status).toBe(403);

      const extRev = (await userRow(pg.db, 'ext1')).sessRev;
      const done = await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 2, idem: true, body: { pick: ['ext1', 'ext2'], heir: 'tmod', why: '사업 끝' } });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect(done.body).toMatchObject({ stopped: ['ext1', 'ext2'], unlinked: ['tmod2'], areas: 1, docs: 0, batches: 0, heir: 'tmod', project: { endedAt: expect.any(String), endWhy: '사업 끝', accounts: 0 } });
      expect(await userRow(pg.db, 'ext1')).toMatchObject({ status: 'stopped' });
      expect((await userRow(pg.db, 'ext1')).sessRev).toBeGreaterThan(extRev);
      expect((await api.me(ck.ext1!)).status).toBe(401);
      expect((await userRow(pg.db, 'tmod2')).projectId).toBeNull();
      expect((await pg.db.select({ o: schema.areas.owner }).from(schema.areas).where(eq(schema.areas.id, area.body.id as string)))[0]!.o).toBe('tmod');
      expect((await acts('사업 종료 — 계정 일괄 중지'))[0]).toMatchObject({ kind: 'admin', target: '차세대', why: '시험 ext1, 시험 ext2 · 신청 0건 인계 · 영역 1 · 엑셀 0 → 모델러새이름 · 사업 끝' });
      expect((await notes('tmod'))[0]).toMatchObject({ kind: 'sys', title: '인계 — 차세대' });
      // 끝난 사업은 다시 못 끝내고 기간도 못 바꾼다
      expect(reason(await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 3, idem: true, body: { pick: ['ext1'], heir: null, why: 'x' } }))).toBe('project_ended');
      expect(reason(await req('PATCH', `/projects/${pj}`, { who: 'tadm', ifMatch: 3, body: { to: '2028-01-01' } }))).toBe('project_ended');
      // 끝난 사업에는 계정을 새로 잇지 못한다(TP4102-01 — 409 project_ended)
      const late = await req('PATCH', '/users/tmod2', { who: 'tadm', body: { projectId: pj } });
      expect(late.status).toBe(409);
      expect(reason(late)).toBe('project_ended');
      // 계정별 중지 사유(TP4102-07) — 한 사람씩 중지와 같은 감사 행
      expect((await acts('계정 사용 중지')).filter((a) => a.why === `사업 종료 — 차세대 · 사업 끝`).map((a) => a.target).sort()).toEqual(['시험 ext1 (ext1)', '시험 ext2 (ext2)']);
      const list = await req('GET', '/projects?ended=false', { who: 'tadm' });
      expect((list.body.items as Array<{ id: string }>).some((x) => x.id === pj)).toBe(false);
      expect((await pg.db.select({ e: PJ.endedAt }).from(PJ).where(and(eq(PJ.id, pj))))[0]!.e).not.toBeNull();
    });

    it('[S-12][CI-14][TP4102-02][TP4102-03][TP4102-06] 진행 중 신청 인계 — 대리 승인 원 담당자는 인수자 불가 · 종료 중 새 신청 · 결재 완료가 끼어도 중지된 신청자의 진행 중 신청이 남지 않는다 · 인계 이력에 forId를 쓰지 않는다', async () => {
      const D = schema.documents, H = schema.docHistory;
      let seq = 0;
      const submit = (who: string, name: string) => req('POST', '/approvals', {
        who, idem: true, body: { type: 'dict', basket: `pj-b-${name}`, title: `신청 ${name}`, why: '업무 용어 추가', items: [{ key: `w-${name}`, kind: 'word', op: 'add', name, abbr: `PJW${++seq}` }] },
      });
      const docOf = async (id: string) => (await pg.db.select({ req: D.req, step: D.step, rev: D.rev }).from(D).where(eq(D.id, id)))[0]!;
      // 사전 최종 승인 켜기(조이기는 바로) — DA 승인 뒤에도 진행 중(final)
      const p0 = await policy();
      if (!p0.finalDict) expect((await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: true, selfAppr: p0.selfAppr, why: '시험 — 최종 승인 켬' } })).status).toBe(200);
      expect((await policy()).finalDict).toBe(true);

      const c = await req('POST', '/projects', { who: 'tadm', idem: true, body: { name: '고도화', vendor: '용역사', kind: 'out', from: PJ_FROM, to: PJ_TO, systems: ['ERP'] } });
      expect(c.status, JSON.stringify(c.body)).toBe(201);
      const pj = c.body.id as string;
      for (const id of ['ext3', 'ext4']) {
        await mkUser(id, { roles: ['modeler'], systems: ['ERP'], kind: 'out' });
        expect((await req('PATCH', `/users/${id}`, { who: 'tadm', body: { projectId: pj } })).body).toMatchObject({ changed: true, user: { projectId: pj } });
      }
      const a = await submit('ext3', '인계단어가');
      expect(a.status, JSON.stringify(a.body)).toBe(201);
      const b = await submit('ext4', '인계단어나');
      expect(b.status, JSON.stringify(b.body)).toBe(201);
      const A = a.body.id as string, B = b.body.id as string;
      // B: DA 승인 — tda가 tmod를 대신해 승인한 것으로(대리 승인 이력: who = 실제 승인자, forId = 원 담당자)
      const da = await req('POST', `/approvals/${B}/approve`, { who: 'tda', ifMatch: (await docOf(B)).rev, body: {} });
      expect(da.status, JSON.stringify(da.body)).toBe(200);
      expect((await docOf(B)).step).toBe('final');
      await pg.owner.db.update(H).set({ forId: 'tmod' }).where(and(eq(H.docId, B), eq(H.who, 'tda'), eq(H.step, 'da')));

      // CI-14 — 원 담당자(forId)였던 tmod는 B의 인수자가 될 수 없다(실제 승인자만 보던 판정 — TP4102-03)
      const inLine = await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 1, idem: true, body: { pick: ['ext3', 'ext4'], heir: 'tmod', why: '고도화 끝' } });
      expect(inLine.status, JSON.stringify(inLine.body)).toBe(409);
      expect(inLine.body).toMatchObject({ detail: { reason: 'heir_in_line', docs: [B] } });
      expect(await docOf(B)).toMatchObject({ req: 'ext4' });

      // 경합(TP4102-02) — 종료가 인계 대상을 읽은 직후 ext3의 새 신청 C와 town의 B 최종 승인이 들어온다(기다리지 않고 0.5초 뒤 종료를 이어 간다)
      let cRes: Promise<Reply> | null = null, bRes: Promise<Reply> | null = null;
      const bRev = (await docOf(B)).rev;
      const hook = api.interleave('after', /"documents"[\s\S]*"req" in/, async () => {
        cRes = submit('ext3', '인계단어다');
        bRes = req('POST', `/approvals/${B}/approve`, { who: 'town', ifMatch: bRev, body: {} });
        await new Promise((r) => setTimeout(r, 500));
      });
      const done = await req('POST', `/projects/${pj}/close`, { who: 'tadm', ifMatch: 1, idem: true, body: { pick: ['ext3', 'ext4'], heir: 'tmod2', why: '고도화 끝' } });
      hook.off();
      expect(hook.fired).toBe(true);
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      const cr = await cRes!, br = await bRes!;
      expect([200, 201, 401, 403, 409]).toContain(cr.status);
      expect([200, 409]).toContain(br.status);
      // 중지된 신청자(ext3 · ext4)의 진행 중 신청은 하나도 남지 않는다
      const left = (await pg.db.select({ id: D.id, req: D.req, step: D.step }).from(D)).filter((d) => ['ext3', 'ext4'].includes(d.req) && ['da', 'biz', 'final'].includes(d.step));
      expect(left, `C ${cr.status} ${JSON.stringify(cr.body)} · B ${br.status}`).toEqual([]);
      // 결재가 끝난 문서의 신청자는 바꾸지 않는다 — B는 끝났으면 ext4 그대로, 아니면 인수자
      const bNow = await docOf(B);
      expect(bNow.req).toBe(['da', 'biz', 'final'].includes(bNow.step) ? 'tmod2' : 'ext4');
      // 새 신청 C가 만들어졌으면 인수자에게 넘어갔다
      if (cr.status === 201) expect((await docOf(cr.body.id as string)).req).toBe('tmod2');
      const moved = [A, B, ...(cr.status === 201 ? [cr.body.id as string] : [])].filter(Boolean);
      const handed = (await pg.db.select({ id: D.id, req: D.req }).from(D)).filter((d) => moved.includes(d.id) && d.req === 'tmod2').map((d) => d.id).sort();
      expect(done.body).toMatchObject({ stopped: ['ext3', 'ext4'], heir: 'tmod2', docs: handed.length });
      expect(handed).toContain(A);

      // 인계 이력(TP4102-06) — forId(대리 처리의 원 담당자)에 원래 신청자를 넣지 않고, 원래 신청자 · 인수자는 why와 감사에
      const hA = await pg.db.select({ act: H.act, who: H.who, forId: H.forId, why: H.why }).from(H).where(eq(H.docId, A)).orderBy(desc(H.id));
      // 인계 이력 act = handover(0038 · F-1372 · D-135 ③ — T-P4-202가 의견(comment)에서 바꿈)
      expect(hA[0]).toMatchObject({ act: 'handover', who: 'tadm', forId: null, why: expect.stringContaining('인계 — 원래 신청자 시험 ext3(ext3) → 인수자 시험 tmod2(tmod2)') });
      const au = (await pg.db.select({ after: AE.after }).from(AE).where(eq(AE.act, '사업 종료 — 계정 일괄 중지')).orderBy(desc(AE.id)))[0]!;
      expect((au.after as { handover: unknown[] }).handover).toContainEqual({ doc: A, from: 'ext3', to: 'tmod2' });
    });
  });
});
