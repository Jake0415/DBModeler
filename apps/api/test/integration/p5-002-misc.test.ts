import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { roleChangeRejectedTitle, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { publicRejectWhy } from '../../src/org/org-store.js';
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
      // [F-1599] 0047이 역할 변경 거절의 빈 사유를 허용한다 — 저장용 라벨 없이 null로 저장(T-P6-202)
      expect((await pg.db.select().from(AR).where(eq(AR.no, 'AR-801')))[0]).toMatchObject({ status: 'no', decidedBy: 'adm1', rejectWhy: null });
      // [TP5002-07] 저장용 라벨은 밖으로 내보내지 않는다 — 응답 · 상세 · 목록의 rejectWhy는 빈 글(계약 RoleChangeRejectBody)
      expect(r.body.request).toMatchObject({ no: 'AR-801', status: 'no', rejectWhy: '' });
      // 목록 · 상세도 같은 변환(toAdminRequestDto → publicRejectWhy) — 실제 사유는 그대로, 다른 종류의 같은 글도 그대로
      expect(publicRejectWhy({ kind: 'role_change', rejectWhy: '(사유 없음)' })).toBe('');
      expect(publicRejectWhy({ kind: 'role_change', rejectWhy: '담당 아님' })).toBe('담당 아님');
      expect(publicRejectWhy({ kind: 'profile', rejectWhy: '(사유 없음)' })).toBe('(사유 없음)');
      expect(JSON.stringify(r.body)).not.toContain('(사유 없음)');
      const [a] = await pg.db.select().from(AE).where(eq(AE.act, '역할 요청 거절'));
      expect(a).toMatchObject({ target: '모델러일', why: '담당 시스템 추가 — ERP', actorId: 'adm1' });
      const n = await pg.db.select().from(schema.notifications).where(eq(schema.notifications.userId, 'mod1'));
      expect(n.map((x) => x.title)).toContain(roleChangeRejectedTitle('담당 시스템 추가 — ERP'));
      const [pf] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-802'));
      const bad = await call('adm1', 'POST', `/admin-requests/${pf!.id}/reject`, { body: {}, headers: { 'if-match': String(pf!.rev) } });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
    });

    it('[TP5002-04] 접근할 수 없는 요청은 본문과 무관하게 같은 404 — 본문 검사(종류별 400)는 접근 확인 뒤', async () => {
      const until = new Date(Date.now() + 86_400_000);
      await pg.owner.db.insert(AR).values([
        { no: 'AR-803', kind: 'profile', requester: 'view1', target: 'view1', title: '이름 · 부서 수정 — y', why: 'w', before: { name: 'a', org: 'b' }, after: { name: 'c', org: 'd' }, until },
        { no: 'AR-804', kind: 'role_change', requester: 'mod1', target: 'mod1', title: '역할 · 담당 변경 요청 — 모델러일: 담당 시스템 추가 — HR', why: '업무 이동', before: { roles: ['modeler'], systems: ['RQMS'], areas: [] }, after: { roles: ['modeler'], systems: ['RQMS', 'HR'], areas: [] }, until },
      ]);
      const [pf] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-803'));
      const [rc] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-804'));
      // 기관 담당자(admin.confirm은 있으나 users 없음 — 남의 이름 · 역할 요청에 접근 못 함)
      const missing = await call('own1', 'POST', '/admin-requests/00000000-0000-4000-8000-000000000000/reject', { body: {}, headers: { 'if-match': '1' } });
      expect(missing.status).toBe(404);
      for (const [row, body] of [[pf!, {}], [pf!, { why: 7 }], [rc!, { why: 7 }], [rc!, { why: 'x'.repeat(5000) }], [rc!, {}]] as const) {
        const r = await call('own1', 'POST', `/admin-requests/${row.id}/reject`, { body, headers: { 'if-match': String(row.rev) } });
        expect(r.status, `${row.no} ${JSON.stringify(body)} ${JSON.stringify(r.body)}`).toBe(404);
        expect(r.body).toEqual(missing.body);
      }
      // 접근할 수 있는 사람에게는 종류별 본문 검사 그대로(이름 · 부서 수정은 사유 필수)
      const ok = await call('adm1', 'POST', `/admin-requests/${pf!.id}/reject`, { body: {}, headers: { 'if-match': String(pf!.rev) } });
      expect(ok.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      expect((await pg.db.select().from(AR).where(eq(AR.no, 'AR-804')))[0]).toMatchObject({ status: 'wait' });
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

    it('[BH-home-040][TP5002-08] 막힘 사유 — 볼 수 있는 진행 중 사전 신청 문서의 검사 문제도 ‘사전 신청 검사 문제’로 센다(반려된 항목 · 끝난 문서는 빼고)', async () => {
      const liveId = await doc({ req: 'mod1', step: 'da', ageDays: 1, title: '검사 문제 신청' });
      // 단어 약어 소문자 = 기본 검수 기준의 막음(목업 policy-cases ‘기본: 단어 약어 소문자 막힘’)
      await pg.owner.db.insert(schema.docItems).values({ docId: liveId, key: 'k1', seq: 1, kind: 'word', op: 'add', name: '홈검사단어', abbr: 'homeChk' } as never);
      // 항목별 반려된 항목 · 끝난 문서의 항목은 세지 않는다
      await pg.owner.db.insert(schema.docItems).values({ docId: liveId, key: 'k2', seq: 2, kind: 'word', op: 'add', name: '홈반려단어', abbr: 'homeRej', status: 'rejected', rejectWhy: '반려' } as never);
      const doneId = await doc({ req: 'mod1', step: 'done', ageDays: 2 });
      await pg.owner.db.insert(schema.docItems).values({ docId: doneId, key: 'k1', seq: 1, kind: 'word', op: 'add', name: '홈끝난단어', abbr: 'homeDone' } as never);
      const r = await call('da1', 'GET', '/home/summary');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const blocks = r.body.blocks as Array<{ kind: string; n: number; texts: Array<{ text: string; docs: string[] }> }>;
      const chk = blocks.filter((b) => b.kind === '사전 신청 검사 문제');
      expect(chk.length, JSON.stringify(blocks)).toBeGreaterThan(0);
      const docsOf = chk.flatMap((b) => b.texts.flatMap((t) => t.docs));
      expect(docsOf).toContain(liveId);
      expect(docsOf).not.toContain(doneId);
      expect(JSON.stringify(chk)).not.toContain('homeRej');
    });

    it('[BH-home-040][TP5002-08] 막힘 사유 — 진행 중 공통표준 신청도 공통표준 검사 모드(중복 · 참조만)로 센다, 열람 밖 공통표준 신청은 빼고', async () => {
      // 공통표준 신청은 key 'common:edition' — 진행 중은 한 번에 하나(documents_key_open_uq)
      const batch = async () => {
        const id = crypto.randomUUID();
        await pg.owner.db.insert(schema.commonBatches).values({ id, no: `CE-2026-${String(9000 + ++seq)}`, status: 'submitted', ver: '2026.12', by: 'da1', fileName: 'c.xlsx', fileKey: `k/${id}`, fileSha256: 'a'.repeat(64), fileBytes: 1, round: 1, token: 'b'.repeat(64), submittedAt: daysAgo(1) } as never);
        return id;
      };
      const common = async (line: string[]) => {
        const id = `REQ-2026-${String(8000 + ++seq)}`;
        await pg.owner.db.insert(D).values({ id, type: 'dict', step: 'da', line, req: 'da1', key: 'common:edition', commonBatchId: await batch(), why: '공통표준', title: id, createdAt: daysAgo(1) } as never);
        // 약어 소문자(형식 규칙 — 공통표준은 보지 않음) · 같은 이름이 다른 신청에서 진행 중(중복 — 공통표준도 봄)
        await pg.owner.db.insert(schema.docItems).values({ docId: id, key: 'k1', seq: 1, kind: 'word', op: 'add', name: '홈공통중복', abbr: 'homeCom' } as never);
        return id;
      };
      const other = await doc({ req: 'mod1', step: 'da', ageDays: 1, title: '같은 이름 일반 신청' });
      await pg.owner.db.insert(schema.docItems).values({ docId: other, key: 'k1', seq: 1, kind: 'word', op: 'add', name: '홈공통중복', abbr: 'homeDup' } as never);
      const textsOf = (body: Record<string, unknown>, id: string) => (body.blocks as Array<{ kind: string; texts: Array<{ text: string; docs: string[] }> }>)
        .filter((b) => b.kind === '사전 신청 검사 문제').flatMap((b) => b.texts.filter((t) => t.docs.includes(id)).map((t) => t.text));

      // 볼 수 있는 공통표준 신청(결재선에 최종 — 기관 담당자가 봄): 중복 문제는 나오고 형식 규칙(약어 소문자)은 나오지 않는다
      const seen = await common(['da', 'final']);
      const r1 = await call('own1', 'GET', '/home/summary');
      expect(r1.status, JSON.stringify(r1.body)).toBe(200);
      const t1 = textsOf(r1.body, seen);
      expect(t1.some((t) => t.includes('같은 이름')), JSON.stringify(r1.body.blocks)).toBe(true);
      const da1 = await call('da1', 'GET', '/home/summary');
      const own = textsOf(da1.body, other);
      expect(own.length, JSON.stringify(da1.body.blocks)).toBeGreaterThan(0);
      // 일반 신청에는 나오는 형식 규칙 문제가 공통표준 신청에는 없다(공통표준 검사 모드)
      const ruleOnly = own.filter((t) => !t.includes('같은 이름'));
      expect(ruleOnly.length, JSON.stringify(own)).toBeGreaterThan(0);
      for (const t of ruleOnly) expect(textsOf(da1.body, seen)).not.toContain(t);
      await pg.owner.db.update(D).set({ step: 'withdrawn', doneAt: daysAgo(0) } as never).where(eq(D.id, seen));

      // 열람 밖 공통표준 신청(결재선에 최종 없음 — 기관 담당자는 결재선 밖): 기관 담당자 홈에는 없고, 결재선 위 DA 홈에는 있다
      const hidden = await common(['da']);
      const r2 = await call('own1', 'GET', '/home/summary');
      expect(r2.status).toBe(200);
      expect(JSON.stringify(r2.body.blocks)).not.toContain(hidden);
      const r3 = await call('da1', 'GET', '/home/summary');
      expect(textsOf(r3.body, hidden).some((t) => t.includes('같은 이름')), JSON.stringify(r3.body.blocks)).toBe(true);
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

    it('[BH-home-021][TP5002-01] 연결 신청 대기 — 건수 · 첫 문서는 부른 사람이 볼 수 있는 신청만, 영역 linkWait 상태는 볼 수 없는 신청으로도 유지', async () => {
      await pg.owner.db.insert(schema.systems).values({ code: 'HMC', name: '홈 연결 시스템', dbms: 'PostgreSQL', schemaName: 'hmc' });
      const [la] = await pg.owner.db.insert(schema.areas).values({ systemCode: 'HMC', name: '홈 연결영역' }).returning({ id: schema.areas.id });
      await mk('modl', ['modeler'], { systems: ['HMC'] });
      // 연결 신청 둘 — 하나는 모델러 본인 신청(볼 수 있음), 하나는 DA의 신청(모델러가 볼 수 없음)
      const seen = await doc({ req: 'modl', step: 'da', title: '연결 본인' });
      const hidden = await doc({ req: 'da1', step: 'da', title: '연결 남의' });
      // 확정본 v1(연결 신청 표시 둘) → 작업 v2(아직 열지 않음 — 기준 확정본 본문)
      const MV = schema.modelVersions, SNAP = schema.snapshots;
      await pg.owner.db.insert(MV).values({ areaId: la!.id, ver: 1, state: 'edit' }).onConflictDoNothing();
      const body = {
        schemaVer: 1, meta: { systemCode: 'HMC', area: la!.id, ver: 1 }, relations: [], views: [], memos: [],
        // 미준수 0이어야 linkWait(domain homeAreaNext — 미준수가 먼저) — 엔터티는 연결 신청 표시, 남은 속성은 표준 예외
        entities: [{ id: 'h1', name: '홈연결', phys: 'TB_HOME_LINK', desc: '홈 연결 신청 시험 엔터티', ref: null, reqDoc: seen, attrs: [
          { id: 'ha', name: '등록일시', phys: 'REG_DT', type: 'D', len: null, scale: null, pk: true, nn: true, dom: null, desc: '행을 등록한 일시', s: 'ex', exReason: '시험용 예외 속성' },
          // 작업본의 연결 신청 표시는 속성 칸(s · reqDoc — model-doc 표준 표시)에 있다
          { id: 'hb', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '고객 번호', s: 'req', reqDoc: hidden },
          { id: 'hc', name: '주문번호', phys: 'ORD_NO', type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '주문 번호', s: 'req', reqDoc: seen },
        ] }],
      };
      const [s] = await pg.owner.db.insert(SNAP).values({ areaId: la!.id, ver: 1, hash: 'a'.repeat(64), body, seq: 0, by: 'modl', origin: 'submit', checkVer: 1 } as never).returning({ id: SNAP.id });
      await pg.owner.db.update(MV).set({ state: 'confirmed', snapshotId: s!.id }).where(sql`${MV.areaId} = ${la!.id} and ${MV.ver} = 1`);
      await pg.owner.db.insert(MV).values({ areaId: la!.id, ver: 2, state: 'edit', baseVer: 1 });
      const r = await call('modl', 'GET', '/home/summary');
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const row = (r.body.areas as Array<{ id: string; next: { kind: string; docId: string | null; docIds?: string[] } }>).find((a) => a.id === la!.id);
      expect(row?.next, JSON.stringify(r.body.areas)).toMatchObject({ kind: 'linkWait', docId: seen, docIds: [seen] });
      // 볼 수 없는 신청(hidden)은 건수에도 넣지 않는다 — 2가 아니라 1
      expect(r.body.linkPending).toEqual({ n: 1, first: seen });
      expect(JSON.stringify(r.body)).not.toContain(hidden);
      // 볼 수 있는 신청이 끝나면 — 남은 것은 볼 수 없는 신청뿐: 건수 0 · 첫 문서 없음, 영역은 그래도 linkWait(빈 목록)
      await pg.owner.db.update(D).set({ step: 'withdrawn', doneAt: new Date() }).where(eq(D.id, seen));
      const r2 = await call('modl', 'GET', '/home/summary');
      expect(r2.body.linkPending).toEqual({ n: 0, first: null });
      expect((r2.body.areas as Array<{ id: string; next: unknown }>).find((a) => a.id === la!.id)?.next).toMatchObject({ kind: 'linkWait', docId: null, docIds: [] });
    });

    it('로그인 없이 401 · 다른 사람 신청은 세지 않는다(볼 수 없는 문서)', async () => {
      expect((await api.call('GET', '/api/v1/home/summary')).status).toBe(401);
      const r = await call('own1', 'GET', '/home/summary');
      expect(r.status).toBe(200);
      expect(r.body.myFix).toEqual({ n: 0, first: null });
    });
  });
});
