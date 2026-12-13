import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { kstDate, mailTestBizKey } from '@neodb/domain';
import { ADMIN_REQUEST_EXPIRED_AUDIT_ACT, expireAdminRequests, expireUsers } from '../../../worker/src/jobs/expiry.js';
import { loadRulesCtx } from '../../src/approvals/approvals.sql.js';
import { todayStr } from '../../src/auth/session.service.js';
import { expireAdminRequestRow } from '../../src/org/org-store.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-303 통합 — ① 사용 기한 만료 작업(worker iam.users_expire)이 올린 sess_rev가 LISTEN/NOTIFY로 api에 닿아 세션이 끝난다(설계 §13.6 · 만료 전파).
// ② 메일 설정 API(GET/PUT /org/mail · POST /org/mail/test — D-143 ③, 계약 auth-sso.openapi.json): 권한 settings(가드 + 서비스 재검사),
//    비밀번호는 참조만, 시험 발송은 Idempotency-Key 첫 결과 재사용(TP4301-07 · R07). ③ 관리 변경 확인 요청을 만든 트랜잭션이 outbox org.admin_request를 쓴다(N-07 메일).
const AE = schema.auditEvents, M = schema.mails, OB = schema.outboxEvents;
describe('통합: T-P4-303 만료 전파 · 메일 설정', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};
  const req = (method: 'GET' | 'POST' | 'PUT', url: string, o: { who: string; body?: unknown; ifMatch?: number | string; key?: string | null }): Promise<Reply> => {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.key) headers['idempotency-key'] = o.key;
    return api.call(method, `/api/v1${url}`, { cookie: ck[o.who]!, ...(o.body !== undefined ? { body: o.body } : {}), headers });
  };
  const login = async (id: string) => {
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    ck[id] = r.cookie!;
  };

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'tadm', roles: ['admin'] });
    await addUser(pg.db, { id: 'town', roles: ['owner'] });
    await addUser(pg.db, { id: 'tmod', roles: ['modeler'] });
    await addUser(pg.db, { id: 'tlast', roles: ['modeler'], until: kstDate(new Date()) }); // 오늘이 마지막 날
    for (const id of ['tadm', 'town', 'tmod', 'tlast']) await login(id);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[BH-_shell-060] 사용 기한 만료 작업 →sess_rev + NOTIFY → api가 세션을 끝낸다(다음 요청 401 SESSION_REVOKED)', async () => {
    expect((await api.me(ck.tlast!)).status).toBe(200); // api가 이 사용자를 추적한다
    const heard = api.heard('tlast', 1);
    // 시계를 이틀 앞당겨 작업을 돌린다(시험용 경로 없이 — 작업 함수에 시각을 넘긴다)
    expect(await expireUsers(pg.db, new Date(Date.now() + 2 * 86_400_000))).toBe(1);
    await heard;
    expect(api.revs.latest('tlast')).toBe(1);
    const r = await api.me(ck.tlast!);
    expect(r.status).toBe(401);
    expect(r.body.code).toBe('SESSION_REVOKED');
    // 다른 사람의 세션은 그대로
    expect((await api.me(ck.tmod!)).status).toBe(200);
  });

  describe('[BH-settings-030] 메일 설정 API(D-143 ③)', () => {
    it('GET — 저장 전이면 모두 null · rev 0 · ETag 0, settings 없는 사람은 403', async () => {
      const r = await req('GET', '/org/mail', { who: 'tadm' });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({ host: null, port: null, security: null, from: null, user: null, passwordRef: null, rev: 0, updatedAt: null, updatedBy: null });
      expect(r.headers.etag).toBe('0');
      const no = await req('GET', '/org/mail', { who: 'tmod' });
      expect(no.status).toBe(403);
      expect(no.body.code).toBe('FORBIDDEN');
    });

    it('PUT — 저장 · 발신 주소 소문자 · 감사(참조 문자열만, 값 없음) · 같은 값은 그대로 · 낡은 rev 409 · 값으로 넣은 비밀번호 400 · password 칸 400 · 403', async () => {
      const body = { host: 'smtp.example.org', port: 587, security: 'starttls', from: 'NeoDB@Example.org', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD' };
      const r = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 0, body });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ host: 'smtp.example.org', port: 587, security: 'starttls', from: 'neodb@example.org', user: 'neodb', passwordRef: 'env:SMTP_PASSWORD', rev: 1, updatedBy: 'tadm' });
      expect(r.headers.etag).toBe('1');
      const [a] = await pg.db.select({ act: AE.act, kind: AE.kind, actorId: AE.actorId, after: AE.after }).from(AE).where(eq(AE.act, '설정 변경 — 메일')).orderBy(desc(AE.id));
      expect(a).toMatchObject({ act: '설정 변경 — 메일', kind: 'admin', actorId: 'tadm', after: { host: 'smtp.example.org', passwordRef: 'env:SMTP_PASSWORD' } });
      const same = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 1, body });
      expect(same.status).toBe(200);
      expect(same.body.rev).toBe(1);
      const stale = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 0, body: { ...body, port: 2525 } });
      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe('CONFLICT_STALE_REVISION');
      const plain = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 1, body: { ...body, passwordRef: 'hunter2' } });
      expect(plain.status).toBe(400);
      expect(plain.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'passwordRef' });
      const scope = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 1, body: { ...body, passwordRef: 'env:HOME' } });
      expect(scope.status).toBe(400);
      expect(scope.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'passwordRef' });
      const pw = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 1, body: { ...body, password: 'x' } });
      expect(pw.status).toBe(400);
      expect(pw.body.code).toBe('VALIDATION_MALFORMED');
      const no = await req('PUT', '/org/mail', { who: 'tmod', ifMatch: 1, body });
      expect(no.status).toBe(403);
    });

    it('[BH-settings-031] POST /org/mail/test —받는 사람 = 요청한 사람 · 202 · 같은 키는 처음 줄 그대로(주소가 바뀌어도) · 키 없음 400 · 403', async () => {
      const key = `k-${randomUUID()}`;
      const r = await req('POST', '/org/mail/test', { who: 'tadm', key });
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      expect(r.body).toEqual({ mailId: expect.any(String), to: 'tadm@example.test' });
      const rows = await pg.db.select({ id: M.id, bizKey: M.bizKey, topic: M.topic, toUser: M.toUser, status: M.status }).from(M);
      expect(rows).toEqual([{ id: Number(r.body.mailId), bizKey: mailTestBizKey('tadm', key), topic: 'test', toUser: 'tadm', status: 'queued' }]);
      await pg.db.update(schema.users).set({ mail: 'tadm-new@example.test' }).where(eq(schema.users.id, 'tadm'));
      const again = await req('POST', '/org/mail/test', { who: 'tadm', key });
      expect(again.status).toBe(202);
      expect(again.body).toEqual(r.body);
      expect(await pg.db.select({ id: M.id }).from(M)).toHaveLength(1);
      const nokey = await req('POST', '/org/mail/test', { who: 'tadm', key: null });
      expect(nokey.status).toBe(400);
      expect(nokey.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'Idempotency-Key' }); // TP4303-06 — 없음과 형식 오류를 나눈다(계약 x-errors)
      const bad = await req('POST', '/org/mail/test', { who: 'tadm', key: 'x'.repeat(129) });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'Idempotency-Key' });
      const no = await req('POST', '/org/mail/test', { who: 'tmod', key: `k-${randomUUID()}` });
      expect(no.status).toBe(403);
    });

    it('메일을 끄면(host null) 시험 발송은 409 CONFLICT_STATE mail_off', async () => {
      const off = await req('PUT', '/org/mail', { who: 'tadm', ifMatch: 1, body: { host: null } });
      expect(off.status, JSON.stringify(off.body)).toBe(200);
      expect(off.body).toMatchObject({ host: null, port: null, security: null, from: null, user: null, passwordRef: null, rev: 2 });
      const r = await req('POST', '/org/mail/test', { who: 'tadm', key: `k-${randomUUID()}` });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'mail_off' } });
    });
  });

  it('[N-07] 관리 변경 확인 요청을 만든 트랜잭션이 outbox org.admin_request를 쓴다(확인 요청 메일)', async () => {
    const p0 = (await req('GET', '/approval-policy', { who: 'tadm' })).body as { ver: number; selfAppr: boolean };
    const r = await req('PUT', '/approval-policy', { who: 'tadm', ifMatch: p0.ver, body: { finalDict: false, selfAppr: p0.selfAppr, why: '사전 결재를 빠르게' } });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const ar = r.body.adminRequest as { id: string; no: string };
    const [e] = await pg.db.select({ topic: OB.topic, bizKey: OB.bizKey, payload: OB.payload }).from(OB).where(eq(OB.topic, 'org.admin_request'));
    expect(e).toEqual({ topic: 'org.admin_request', bizKey: `org:admin_request:${ar.id}:wait`, payload: { requestId: ar.id, no: ar.no, kind: 'policy_loosen', requester: 'tadm', title: expect.stringContaining('사전 신청 최종 승인') } });
  });

  describe('[TP4303-03] 확인 기한 지남 — api가 먼저 expired로 확정해도 감사 · 신청자 알림 한 번(정기 작업은 0건)', () => {
    const AR = schema.adminRequests, NT = schema.notifications;
    const audits = async (no: string) => (await pg.db.select({ id: AE.id }).from(AE).where(and(eq(AE.act, ADMIN_REQUEST_EXPIRED_AUDIT_ACT), like(AE.target, `${no} %`))));
    const notes = async (id: string) => pg.db.select({ userId: NT.userId, kind: NT.kind, title: NT.title }).from(NT).where(like(NT.eventKey, `admin-req:${id}:expired%`));
    const due = (id: string) => pg.owner.db.update(AR).set({ createdAt: new Date(Date.now() - 8 * 86_400_000), until: new Date(Date.now() - 60_000) }).where(eq(AR.id, id));

    it('[BH-approvals-147] [S-11] 기한이 지난 뒤 정기 작업 전에 확인을 누르면 409 already_decided(expired) — 감사 1 · 신청자 알림 1, 뒤이은 작업 0건', async () => {
      const [r] = await pg.db.select({ id: AR.id, no: AR.no, rev: AR.rev, requester: AR.requester }).from(AR).where(and(eq(AR.kind, 'policy_loosen'), eq(AR.status, 'wait')));
      expect(r, '앞 시험이 만든 정책 완화 요청').toBeDefined();
      await due(r!.id);
      const c = await req('POST', `/admin-requests/${r!.id}/confirm`, { who: 'town', ifMatch: r!.rev });
      expect(c.status, JSON.stringify(c.body)).toBe(409);
      expect((await pg.db.select({ status: AR.status }).from(AR).where(eq(AR.id, r!.id)))[0]!.status).toBe('expired');
      expect(await audits(r!.no)).toHaveLength(1);
      expect(await notes(r!.id)).toEqual([{ userId: r!.requester, kind: 'res', title: `${r!.no} 자동 취소 — 확인 기한 지남` }]);
      expect(await expireAdminRequests(pg.db, new Date())).toBe(0);
      expect(await audits(r!.no)).toHaveLength(1);
    });

    it('[BH-approvals-147] [S-11] 기한이 지난 뒤 새 이름 · 부서 수정을 신청하면 앞 요청을 expired로 — 감사 1 · 알림 1, 뒤이은 작업 0건', async () => {
      const first = await req('POST', '/me/profile-request', { who: 'tmod', key: `k-${randomUUID()}`, body: { name: '새 이름', org: '새 부서', why: '부서 이동' } });
      expect(first.status, JSON.stringify(first.body)).toBe(201);
      const id = first.body.request.id as string, no = first.body.request.no as string;
      await due(id);
      const again = await req('POST', '/me/profile-request', { who: 'tmod', key: `k-${randomUUID()}`, body: { name: '새 이름 2', org: '새 부서', why: '부서 이동' } });
      expect(again.status, JSON.stringify(again.body)).toBe(201);
      expect((await pg.db.select({ status: AR.status }).from(AR).where(eq(AR.id, id)))[0]!.status).toBe('expired');
      expect(await audits(no)).toHaveLength(1);
      expect(await notes(id)).toEqual([{ userId: 'tmod', kind: 'res', title: `${no} 자동 취소 — 확인 기한 지남` }]);
      expect(await expireAdminRequests(pg.db, new Date())).toBe(0);
      expect(await audits(no)).toHaveLength(1);
    });

    it('[BH-approvals-147] UTC 서버 · KST 자정 직후(TP4303-R02) —전날 기한이 끝난 신청자에게는 api가 먼저 확정하든 worker가 먼저 확정하든 알림이 없다(상태 · 감사는 같다)', async () => {
      const tz = process.env.TZ;
      process.env.TZ = 'UTC';
      try {
        await addUser(pg.db, { id: 'tgone', roles: ['modeler'], until: '2026-05-10' });
        const mk = async (no: string, target: string) => (await pg.owner.db.insert(AR).values({
          no, kind: 'role_grant', requester: 'tgone', target, title: '역할 부여 — DA', why: '업무 변경', before: {}, after: {},
          createdAt: new Date('2026-05-03T15:00:00Z'), until: new Date('2026-05-10T15:00:00Z'),
        }).returning({ id: AR.id }))[0]!.id;
        const a = await mk('AR-0951', 'tadm'), b = await mk('AR-0952', 'town'); // 대상마다 대기 요청 하나(admin_requests_role_open_uq)
        // 2026-05-10 15:30Z = 5월 11일 00:30(KST) — tgone의 기한(5월 10일)이 지났다. 서버(UTC) 날짜로는 아직 5월 10일
        const t = new Date('2026-05-10T15:30:00Z');
        const apiExpire = (id: string) => pg.db.transaction(async (tx) => {
          const [r] = await tx.select().from(AR).where(eq(AR.id, id)).for('update');
          // api 프로세스가 시각 t에 만드는 판정 문맥(loadRulesCtx — 서버 날짜 todayStr)을 그대로 흉내 낸다
          const { ctx } = await loadRulesCtx(tx);
          return expireAdminRequestRow(tx, { ...ctx, today: todayStr(t) }, r!, t);
        });
        expect(await apiExpire(a)).not.toBeNull(); // a: api가 먼저
        expect(await expireAdminRequests(pg.db, t)).toBe(1); // b: worker가 먼저(a는 이미 끝남)
        expect(await apiExpire(b)).toBeNull();
        for (const [id, no] of [[a, 'AR-0951'], [b, 'AR-0952']] as const) {
          expect((await pg.db.select({ status: AR.status }).from(AR).where(eq(AR.id, id)))[0]!.status, no).toBe('expired');
          expect(await audits(no), no).toHaveLength(1);
          expect(await notes(id), no).toEqual([]);
        }
      } finally {
        if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
      }
    });
  });
});
