import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { roleChangeRejectedTitle, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, startApi, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-002 통합 — 관리 요청 목록 kind · target 필터 · 역할 변경 요청 거절(why 선택 · 알림 · 감사, BH-settings-121 ~ 122) · 운영 목표 400 detail.fields(029) ·
// 감사 목록 act · target 정확 일치(F-1529) · 후보 본인 참여 mine(F-1531) · 홈 집계(homeGetSummary — @session, 볼 수 있는 것만).
// 결재 문서 · 후보는 시험 준비라 소유 계정으로 넣는다(시험 대상은 읽기 · 판정).

const U = schema.users, AR = schema.adminRequests, AE = schema.auditEvents, D = schema.documents, H = schema.docHistory;

describe('[T-P5-002] 통합: 관리 요청 · 운영 목표 · 감사 필터 · 후보 mine · 홈 집계', () => {
  let pg: TestPg;
  let api: TestApi;
  const cookies = new Map<string, string>();

  async function mk(id: string, roles: Role[], o: { systems?: string[]; until?: string | null; name?: string } = {}): Promise<void> {
    await addUser(pg.db, { id, roles, until: o.until ?? null });
    await pg.db.update(U).set({ company: '시험회사', org: '시험팀', phone: '010-0000-0000', name: o.name ?? `시험 ${id}`, pwTemp: false, pwTempUntil: null }).where(eq(U.id, id));
    for (const systemCode of o.systems ?? ['전체']) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode }).onConflictDoNothing();
    const r = await api.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    cookies.set(id, r.cookie!);
  }
  const call = (who: string, method: 'GET' | 'POST' | 'PUT', url: string, o: { body?: unknown; headers?: Record<string, string> } = {}) =>
    api.call(method, `/api/v1${url}`, { cookie: cookies.get(who), ...(o.body !== undefined ? { body: o.body } : {}), ...(o.headers ? { headers: o.headers } : {}) });
  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
  let seq = 0;
  const doc = async (o: { req: string; step: string; title?: string; ageDays?: number; type?: 'dict' | 'model' }) => {
    const id = `REQ-2026-${String(8000 + ++seq)}`;
    await pg.owner.db.insert(D).values({ id, type: o.type ?? 'dict', step: o.step as never, line: ['da', 'final'], req: o.req, key: `dict:${id}`, why: '시험', title: o.title ?? id, createdAt: daysAgo(o.ageDays ?? 0), doneAt: ['rejected', 'withdrawn', 'done'].includes(o.step) ? daysAgo(1) : null });
    return id;
  };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await mk('adm1', ['admin'], { name: '관리자일' });
    await mk('mod1', ['modeler'], { systems: ['RQMS'], name: '모델러일' });
    await mk('da1', ['da'], { name: '디에이일' });
    await mk('own1', ['owner'], { name: '담당자일' });
    await mk('view1', [], { name: '조회일' });
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('[BH-settings-121][BH-settings-122] 관리 요청 목록 필터 · 역할 변경 요청 거절', () => {
    it('kind · target 정확 일치 — 보이는 행 규칙을 거친 뒤 적용, 틀린 kind는 400', async () => {
      const until = new Date(Date.now() + 86_400_000);
      await pg.owner.db.insert(AR).values([
        { no: 'AR-801', kind: 'role_change', requester: 'mod1', target: 'mod1', title: '역할 · 담당 변경 요청 — 모델러일: 담당 시스템 추가 — ERP', why: '업무 이동', before: { roles: ['modeler'], systems: ['RQMS'], areas: [] }, after: { want: 'system', system: 'ERP' }, until },
        { no: 'AR-802', kind: 'profile', requester: 'da1', target: 'da1', title: '이름 · 부서 수정 — x', why: 'w', before: { name: 'a', org: 'b' }, after: { name: 'c', org: 'd' }, until },
      ]);
      const all = await call('adm1', 'GET', '/admin-requests?status=wait');
      expect(all.status).toBe(200);
      const f = await call('adm1', 'GET', '/admin-requests?kind=role_change&target=mod1&status=wait');
      expect((f.body.items as Array<{ no: string }>).map((x) => x.no)).toEqual(['AR-801']);
      expect(((await call('adm1', 'GET', '/admin-requests?target=da1')).body.items as Array<{ no: string }>).map((x) => x.no)).toEqual(['AR-802']);
      expect((await call('adm1', 'GET', '/admin-requests?kind=bogus')).status).toBe(400);
      expect((await call('adm1', 'GET', `/admin-requests?target=${'x'.repeat(21)}`)).status).toBe(400);
    });

    it('역할 변경 요청은 사유 없이 거절된다 — 감사 ‘역할 요청 거절’(target 이름 · why 라벨) · 본인 알림 roleChangeRejectedTitle. 다른 종류는 사유 없으면 400', async () => {
      const [rc] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-801'));
      const r = await call('adm1', 'POST', `/admin-requests/${rc!.id}/reject`, { body: {}, headers: { 'if-match': String(rc!.rev) } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await pg.db.select().from(AR).where(eq(AR.no, 'AR-801')))[0]).toMatchObject({ status: 'no', decidedBy: 'adm1', rejectWhy: '(사유 없음)' }); // DB 제약 admin_requests_reject_ck — 계약 ‘빈 글’과 다름(보고)
      const [a] = await pg.db.select().from(AE).where(eq(AE.act, '역할 요청 거절'));
      expect(a).toMatchObject({ target: '모델러일', why: '담당 시스템 추가 — ERP', actorId: 'adm1' });
      const n = await pg.db.select().from(schema.notifications).where(eq(schema.notifications.userId, 'mod1'));
      expect(n.map((x) => x.title)).toContain(roleChangeRejectedTitle('담당 시스템 추가 — ERP'));
      const [pf] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-802'));
      const bad = await call('adm1', 'POST', `/admin-requests/${pf!.id}/reject`, { body: {}, headers: { 'if-match': String(pf!.rev) } });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    });
  });

  it('[BH-settings-029] 운영 목표 저장 — 틀린 칸 전부를 detail.fields로(field = 첫 칸), 아무것도 저장하지 않음', async () => {
    const g = await call('adm1', 'GET', '/approval-policy');
    const ver = g.body.ver as number;
    const r = await call('adm1', 'PUT', '/approval-policy', { body: { finalDict: g.body.finalDict, selfAppr: g.body.selfAppr, why: '시험', goalPct: 120, slaDays: 0 }, headers: { 'if-match': String(ver) } });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'goalPct', detail: { fields: ['goalPct', 'slaDays'] } });
    const one = await call('adm1', 'PUT', '/approval-policy', { body: { finalDict: g.body.finalDict, selfAppr: g.body.selfAppr, why: '시험', goalPct: 90, slaDays: 31 }, headers: { 'if-match': String(ver) } });
    expect(one.body).toMatchObject({ field: 'slaDays', detail: { fields: ['slaDays'] } });
    expect((await call('adm1', 'GET', '/approval-policy')).body.ver).toBe(ver);
  });

  it('[F-1529] 감사 목록 · 내보내기 act · target 정확 일치(검색 부분 일치와 다름)', async () => {
    await pg.owner.db.insert(AE).values([
      { actorId: 'adm1', actorName: '관리자일', act: '사용자 삭제', target: '홍길동 (hong)', kind: 'admin' },
      { actorId: 'adm1', actorName: '관리자일', act: '사용자 삭제', target: '홍길동 (hong2)', kind: 'admin' },
      { actorId: 'adm1', actorName: '관리자일', act: '사용자 삭제 취소', target: '홍길동 (hong)', kind: 'admin' },
    ]);
    const r = await call('adm1', 'GET', `/audit/events?act=${encodeURIComponent('사용자 삭제')}&target=${encodeURIComponent('홍길동 (hong)')}`);
    expect(r.status).toBe(200);
    expect((r.body.items as Array<{ act: string; target: string }>).map((x) => [x.act, x.target])).toEqual([['사용자 삭제', '홍길동 (hong)']]);
    const byAct = await call('adm1', 'GET', `/audit/events?act=${encodeURIComponent('사용자 삭제')}`);
    expect((byAct.body.items as unknown[]).length).toBe(2);
    const csv = await api.call('GET', `/api/v1/audit/events/export?act=${encodeURIComponent('사용자 삭제 취소')}`, { cookie: cookies.get('adm1') });
    expect(csv.status).toBe(200);
    expect(csv.raw).toContain('내용 ‘사용자 삭제 취소’');
    expect(csv.raw.split('\n').filter((l) => l.includes('홍길동')).length).toBe(1);
    expect((await call('adm1', 'GET', '/audit/events?act=')).status).toBe(400);
  });

  it('[F-1531] 후보 목록 mine — 등록했거나 발생 위치를 남긴 사람만 true(상세에는 칸 없음)', async () => {
    const C = schema.candidates, PL = schema.candidatePlaces;
    const [c1] = await pg.owner.db.insert(C).values({ kind: 'word', name: '본인후보', nameKey: '본인후보', createdBy: 'da1' } as never).returning({ id: C.id });
    const [c2] = await pg.owner.db.insert(C).values({ kind: 'word', name: '위치후보', nameKey: '위치후보', createdBy: 'adm1' } as never).returning({ id: C.id });
    await pg.owner.db.insert(PL).values({ candId: c2!.id, ver: 1, entId: 'e1', entName: '엔터티', by: 'da1' });
    const [c3] = await pg.owner.db.insert(C).values({ kind: 'word', name: '남의후보', nameKey: '남의후보', createdBy: 'adm1' } as never).returning({ id: C.id });
    const r = await call('da1', 'GET', '/candidates');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mine = new Map((r.body.items as Array<{ id: string; mine: boolean }>).map((x) => [x.id, x.mine]));
    expect([mine.get(c1!.id), mine.get(c2!.id), mine.get(c3!.id)]).toEqual([true, true, false]);
    const other = await call('own1', 'GET', '/candidates');
    expect((other.body.items as Array<{ id: string; mine: boolean }>).every((x) => x.mine === false)).toBe(true);
    const detail = await call('da1', 'GET', `/candidates/${c1!.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body).not.toHaveProperty('mine');
  });

  describe('[BH-home-004] 홈 집계', () => {
    it('[BH-home-005][BH-home-022][BH-home-033] 모델러 — 내 신청(보완 필요 먼저) · 반려 수, 내 차례 · 통계는 null', async () => {
      const liveId = await doc({ req: 'mod1', step: 'da', ageDays: 1 });
      const rejId = await doc({ req: 'mod1', step: 'rejected', ageDays: 3 });
      await pg.owner.db.insert(H).values({ docId: rejId, step: 'da', act: 'reject', who: 'da1', why: "용어 '고객번호' 형식 오류(10자)" });
      const r = await call('mod1', 'GET', '/home/summary');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ slaDays: 3, queue: null, orgLate: null, recheckFail: null, flow: null, stale: null, blocks: null, viewOnly: null, account: null, myFix: { n: 1, first: rejId }, linkPending: { n: 0, first: null } });
      expect((r.body.myLive as Array<{ id: string; step: string }>).map((x) => [x.id, x.step])).toEqual([[rejId, 'rejected'], [liveId, 'da']]);
    });

    it('[BH-home-010][BH-home-012][BH-home-038][BH-home-040] DA — 내 차례(기한 넘김 먼저) · 재검사 실패 · 흐름 · 막힘 사유(같은 유형 한 줄)', async () => {
      const lateId = await doc({ req: 'mod1', step: 'da', ageDays: 9, title: '늦은 신청' });
      await pg.owner.db.insert(H).values({ docId: lateId, step: 'da', act: 'recheck_fail', who: 'da1', why: "용어 '주문번호' 형식 오류(12자)" });
      const r = await call('da1', 'GET', '/home/summary');
      expect(r.status).toBe(200);
      const q = r.body.queue as { n: number; late: number; oldestDays: number; top: Array<{ id: string; late: boolean; days: number }>; more: number };
      expect(q.top[0]).toMatchObject({ id: lateId, late: true, days: 9 });
      expect(q).toMatchObject({ late: 1, oldestDays: 9, more: 0 });
      expect(q.n).toBeGreaterThanOrEqual(2);
      expect(r.body.recheckFail).toEqual({ n: 1, first: lateId });
      expect(r.body.orgLate).toBeNull();
      const flow = r.body.flow as { stages: Array<{ step: string; n: number; avgDays: number | null }>; ended: number; bottleneck: unknown };
      expect(flow.stages.map((s) => s.step)).toEqual(['da', 'final']);
      expect(flow.ended).toBeGreaterThanOrEqual(1);
      expect((r.body.stale as Array<{ id: string }>)[0]!.id).toBe(lateId);
      const blocks = r.body.blocks as Array<{ kind: string; n: number; texts: Array<{ text: string; docs: string[] }> }>;
      expect(blocks.map((b) => b.kind).sort()).toEqual(['반려 사유', '재검사 실패 규칙']);
    });

    it('[BH-home-006][BH-home-017] Admin — 기관 전체 기한 넘김 칸이 있다(볼 수 있는 문서만 센다)', async () => {
      const r = await call('adm1', 'GET', '/home/summary');
      expect(r.status).toBe(200);
      const o = r.body.orgLate as { n: number; top: unknown[] };
      expect(o).not.toBeNull();
      expect(o.top.length).toBeLessThanOrEqual(5);
      expect(r.body.queue).toBeNull();
    });

    it('[BH-home-018][BH-home-019][N-04] 계정 기한 14일 이하 · 역할 없음은 조회만 칸', async () => {
      const until = new Date(Date.now() + 9 * 3600_000 + 5 * 86_400_000).toISOString().slice(0, 10);
      await mk('due1', ['modeler'], { systems: ['RQMS'], until });
      const r = await call('due1', 'GET', '/home/summary');
      expect(r.body.account).toEqual({ until, daysLeft: 5, openRequests: 0 });
      const v = await call('view1', 'GET', '/home/summary');
      expect(v.body.viewOnly).toMatchObject({ auditor: false, dictItems: expect.any(Number) });
      expect(v.body.myLive).toEqual([]);
    });

    it('[BH-home-004] 업무 영역 — 담당 시스템 영역만(모델러) · 리더는 전체, 빈 작업본은 시작', async () => {
      const sys = (code: string, name: string) => pg.owner.db.insert(schema.systems).values({ code, name, dbms: 'PostgreSQL', schemaName: code.toLowerCase() });
      await sys('HMA', '홈 가 시스템');
      await sys('HMB', '홈 나 시스템');
      const [ea] = await pg.owner.db.insert(schema.areas).values({ systemCode: 'HMA', name: '홈 빈영역' }).returning({ id: schema.areas.id });
      const [oa] = await pg.owner.db.insert(schema.areas).values({ systemCode: 'HMB', name: '홈 남의영역' }).returning({ id: schema.areas.id });
      await mk('modh', ['modeler'], { systems: ['HMA'] });
      const r = await call('modh', 'GET', '/home/summary');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const rows = r.body.areas as Array<{ id: string; name: string; system: string; next: { kind: string; docId: string | null } }>;
      expect(rows.map((a) => a.id)).not.toContain(oa!.id);
      const byId = new Map(rows.map((a) => [a.id, a]));
      expect(byId.get(ea!.id)).toMatchObject({ name: '홈 빈영역', system: '홈 가 시스템', next: { kind: 'start', docId: null } });
      expect(r.body.linkPending).toEqual({ n: 0, first: null });
      const d = await call('da1', 'GET', '/home/summary');
      expect((d.body.areas as Array<{ id: string }>).map((a) => a.id)).toEqual(expect.arrayContaining([ea!.id, oa!.id]));
      expect(d.body.linkPending).toBeNull();
    });

    it('로그인 없이 401 · 다른 사람 신청은 세지 않는다(볼 수 없는 문서)', async () => {
      expect((await api.call('GET', '/api/v1/home/summary')).status).toBe(401);
      const r = await call('own1', 'GET', '/home/summary');
      expect(r.status).toBe(200);
      expect(r.body.myFix).toEqual({ n: 0, first: null });
    });
  });
});
