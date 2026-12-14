import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { desc, eq, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/*
 * T-P4-203b 통합(F-1441) — 마이페이지 프로필 · 보안 서버(실제 DB · 앱 계정 neodb_app):
 * 내 연락처 · 표시 이름 읽기 · 저장(검사 문구 목업 그대로 · 이메일 중복 409 · If-Match · 감사 이전/이후) · 이메일 중복 검사 ·
 * 접속 중인 세션(기기 · IP · 이 기기) · 세션 로그아웃(끊긴 세션 다음 요청 401 · 남의 세션 404 · 감사) · 최근 로그인(감사 로그에서) · 내 계정 회사명.
 */
const U = schema.users, AE = schema.auditEvents;
type Method = 'GET' | 'POST' | 'PUT';
const UA_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const UA_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

describe('통합: 마이페이지 프로필 · 보안 서버(T-P4-203b)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function req(method: Method, url: string, o: { who?: string; cookie?: string; body?: unknown; ifMatch?: number | string; headers?: Record<string, string> }): Promise<Reply> {
    const headers: Record<string, string> = { ...(o.headers ?? {}) };
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    return api.call(method, `/api/v1${url}`, { cookie: o.cookie ?? ck[o.who!]!, ...(o.body !== undefined ? { body: o.body } : {}), headers });
  }
  /** 로그인 — User-Agent를 주면 그 기기로(세션 행의 ua) */
  async function loginAs(id: string, ua?: string, password = PW): Promise<Reply> {
    return api.call('POST', '/api/v1/auth/login', { body: { id, password }, headers: ua ? { 'user-agent': ua } : {} });
  }
  async function mkUser(id: string, mail: string) {
    await addUser(pg.db, { id, roles: ['modeler'] });
    await pg.db.update(U).set({ name: `시험 ${id}`, company: '한국데이터(주)', org: '데이터팀', phone: '010-1234-5678', mail }).where(eq(U.id, id));
    const r = await loginAs(id, UA_EDGE.replace('Edg/131.0.0.0', '').trim());
    expect(r.status, r.raw).toBe(200);
    ck[id] = r.cookie!;
  }
  const auditOf = async (act: string, actorId: string) =>
    pg.owner.db.select({ act: AE.act, target: AE.target, why: AE.why, kind: AE.kind, actorId: AE.actorId, before: AE.before, after: AE.after }).from(AE)
      .where(eq(AE.act, act)).orderBy(desc(AE.id)).then((rows) => rows.filter((r) => r.actorId === actorId));
  type Prof = { dispName: string; phone: string; mail: string; rev: number };
  const prof = async (who: string) => (await req('GET', '/me/profile', { who })).body as unknown as Prof;
  type Sess = { id: string; device: string; ip: string | null; lastSeen: string; current: boolean };
  const sessions = async (who: string, cookie?: string) => ((await req('GET', '/me/sessions', { who, cookie })).body as { items: Sess[] }).items;

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await mkUser('tme', 'tme@example.go.kr');
    await mkUser('tother', 'Other.Person@Example.go.kr');
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('내 계정 · 연락처 · 표시 이름', () => {
    it('[BH-mypage-003] 내 계정에 회사명', async () => {
      const a = await req('GET', '/me/account', { who: 'tme' });
      expect(a.status, a.raw).toBe(200);
      expect(a.body).toMatchObject({ id: 'tme', company: '한국데이터(주)', org: '데이터팀' });
    });

    it('[BH-mypage-004] 읽기 — 전화 · 메일 · 표시 이름(저장한 값이 없으면 계정 이름) · rev · ETag', async () => {
      const r = await req('GET', '/me/profile', { who: 'tme' });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toEqual({ dispName: '시험 tme', phone: '010-1234-5678', mail: 'tme@example.go.kr', rev: 1 });
      expect(r.headers.etag).toBe('1');
    });

    it('[BH-mypage-005][BH-mypage-006][BH-mypage-008] 검사 — 목업 문구 · 칸, 저장하지 않음', async () => {
      const put = (body: unknown) => req('PUT', '/me/profile', { who: 'tme', ifMatch: 1, body });
      const ok = { dispName: '김모델', phone: '010-1234-5678', mail: 'tme@example.go.kr' };
      let r = await put({ ...ok, dispName: '   ' });
      expect([r.status, r.body.code, r.body.field, r.body.message]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'dispName', '표시 이름을 입력하세요']);
      r = await put({ ...ok, phone: '010-12-5678' });
      expect([r.status, r.body.code, r.body.field, r.body.message]).toEqual([400, 'VALIDATION_FORMAT', 'phone', '전화번호 형식이 맞지 않습니다 (예: 010-1234-5678, 02-123-4567)']);
      r = await put({ ...ok, mail: 'not-mail' });
      expect([r.status, r.body.code, r.body.field, r.body.message]).toEqual([400, 'VALIDATION_FORMAT', 'mail', '이메일 형식이 맞지 않습니다']);
      r = await put({ ...ok, userId: 'tother' });
      expect([r.status, r.body.code]).toEqual([400, 'VALIDATION_MALFORMED']);
      expect(await prof('tme')).toMatchObject({ dispName: '시험 tme', rev: 1 });
    });

    it('[BH-mypage-007] 다른 사용자가 쓰는 이메일(대소문자 무시) → 409 CONFLICT_DUPLICATE · 중복 검사 API', async () => {
      const c = await req('GET', `/me/profile/mail-check?mail=${encodeURIComponent(' OTHER.person@example.GO.KR ')}`, { who: 'tme' });
      expect(c.status, c.raw).toBe(200);
      expect(c.body).toEqual({ mail: 'other.person@example.go.kr', taken: true });
      // 내 메일은 중복이 아님
      expect((await req('GET', '/me/profile/mail-check?mail=TME@example.go.kr', { who: 'tme' })).body).toEqual({ mail: 'tme@example.go.kr', taken: false });
      const e = await req('GET', '/me/profile/mail-check', { who: 'tme' });
      expect([e.status, e.body.code, e.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'mail']);
      const r = await req('PUT', '/me/profile', { who: 'tme', ifMatch: 1, body: { dispName: '김모델', phone: '010-1234-5678', mail: 'other.PERSON@example.go.kr' } });
      expect([r.status, r.body.code, r.body.field, r.body.message]).toEqual([409, 'CONFLICT_DUPLICATE', 'mail', '다른 사용자가 쓰는 이메일입니다']);
    });

    it('[BH-mypage-060] 저장 — 소문자 메일 · 앞뒤 공백 지움 · rev+1 · 감사 ‘내 연락처 수정’ · ‘표시 이름 수정’(이전/이후) · 낡은 If-Match 409', async () => {
      const r = await req('PUT', '/me/profile', { who: 'tme', ifMatch: 1, body: { dispName: ' 김모델 ', phone: '02-123-4567', mail: ' New.Me@Example.go.kr ' } });
      expect(r.status, r.raw).toBe(200);
      expect(r.body).toEqual({ dispName: '김모델', phone: '02-123-4567', mail: 'new.me@example.go.kr', rev: 2 });
      expect(r.headers.etag).toBe('2');
      const [u] = await pg.owner.db.select({ mail: U.mail, phone: U.phone, dispName: U.dispName, name: U.name }).from(U).where(eq(U.id, 'tme'));
      expect(u).toEqual({ mail: 'new.me@example.go.kr', phone: '02-123-4567', dispName: '김모델', name: '시험 tme' });
      const [c] = await auditOf('내 연락처 수정', 'tme');
      expect(c).toMatchObject({ target: '시험 tme (tme)', before: { phone: '010-1234-5678', mail: 'tme@example.go.kr' }, after: { phone: '02-123-4567', mail: 'new.me@example.go.kr' } });
      const [d] = await auditOf('표시 이름 수정', 'tme');
      expect(d).toMatchObject({ target: '시험 tme (tme)', before: { dispName: '시험 tme' }, after: { dispName: '김모델' } });
      // 세션 정보(GET /auth/me)의 메일도 새 주소 — 알림 메일은 보낼 때 계정 메일을 읽는다
      expect(((await api.me(ck.tme!)).body as { mail?: string }).mail).toBe('new.me@example.go.kr');
      // 낡은 rev
      const s = await req('PUT', '/me/profile', { who: 'tme', ifMatch: 1, body: { dispName: '다른', phone: '02-123-4567', mail: 'new.me@example.go.kr' } });
      expect([s.status, s.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
      const m = await req('PUT', '/me/profile', { who: 'tme', body: { dispName: '다른', phone: '02-123-4567', mail: 'new.me@example.go.kr' } });
      expect([m.status, m.body.code]).toEqual([400, 'VALIDATION_REQUIRED_INPUT']);
      // 바뀐 것이 없으면 감사를 더 남기지 않는다(rev만 그대로)
      const before = (await auditOf('내 연락처 수정', 'tme')).length + (await auditOf('표시 이름 수정', 'tme')).length;
      const same = await req('PUT', '/me/profile', { who: 'tme', ifMatch: 2, body: { dispName: '김모델', phone: '02-123-4567', mail: 'new.me@example.go.kr' } });
      expect(same.status, same.raw).toBe(200);
      expect((await auditOf('내 연락처 수정', 'tme')).length + (await auditOf('표시 이름 수정', 'tme')).length).toBe(before);
    });

    it('본인만 — 다른 사람 행은 바뀌지 않고, 행위자 헤더가 다르면 409', async () => {
      const [o] = await pg.owner.db.select({ mail: U.mail, dispName: U.dispName }).from(U).where(eq(U.id, 'tother'));
      expect(o).toEqual({ mail: 'Other.Person@Example.go.kr', dispName: null });
      const p = await prof('tme');
      const r = await req('PUT', '/me/profile', { who: 'tme', ifMatch: p.rev, headers: { 'x-neodb-actor': 'tother' }, body: { dispName: '가로채기', phone: '010-1111-2222', mail: 'x@example.go.kr' } });
      expect([r.status, r.body.code]).toEqual([409, 'SESSION_ACTOR_MISMATCH']);
      expect((await prof('tother')).dispName).toBe('시험 tother');
    });
  });

  describe('접속 중인 세션 · 로그아웃 · 최근 로그인', () => {
    it('[BH-mypage-048] 세션 목록 — 기기 · 브라우저 · IP · 이 기기(최근 활동 순) · id는 토큰 해시가 아님', async () => {
      const edge = await loginAs('tme', UA_EDGE);
      expect(edge.status, edge.raw).toBe(200);
      ck.tmeEdge = edge.cookie!;
      const items = await sessions('tme');
      expect(items).toHaveLength(2);
      const cur = items.find((s) => s.current)!;
      const other = items.find((s) => !s.current)!;
      expect(cur.device).toBe('Windows · Chrome');
      expect(other.device).toBe('Windows · Edge');
      expect(typeof cur.ip).toBe('string');
      const rows = await pg.owner.db.select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.userId, 'tme'));
      for (const s of items) expect(rows.map((x) => x.id)).not.toContain(s.id);
      // Edge 쪽에서 보면 Edge가 이 기기
      expect((await sessions('tme', ck.tmeEdge)).find((s) => s.current)!.device).toBe('Windows · Edge');
    });

    it('[BH-mypage-049] 다른 세션 로그아웃 — 그 세션의 다음 요청 401 · 이 세션은 그대로 · 감사 ‘세션 로그아웃’', async () => {
      const edge = (await sessions('tme')).find((s) => !s.current)!;
      const r = await req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(edge.id)}`, { who: 'tme' });
      expect(r.status, r.raw).toBe(200);
      expect((r.body as { items: Sess[] }).items.map((s) => s.device)).toEqual(['Windows · Chrome']);
      const dead = await req('GET', '/me/account', { cookie: ck.tmeEdge! });
      expect(dead.status).toBe(401);
      expect((await req('GET', '/me/account', { who: 'tme' })).status).toBe(200);
      const [a] = await auditOf('세션 로그아웃', 'tme');
      expect(a).toMatchObject({ target: '시험 tme (tme)' });
      expect(a!.why).toContain('Windows · Edge');
      // 이미 끝난 세션 — 404
      const again = await req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(edge.id)}`, { who: 'tme' });
      expect([again.status, again.body.code]).toEqual([404, 'NOT_FOUND']);
    });

    it('남의 세션은 끝낼 수 없다 — 404(있음을 드러내지 않음) · 그 세션은 살아 있음 · 빈 · 틀린 id는 400', async () => {
      const mac = await loginAs('tother', UA_MAC);
      ck.tOtherMac = mac.cookie!;
      const theirs = (await sessions('tother', ck.tOtherMac)).find((s) => s.current)!;
      expect(theirs.device).toBe('macOS · Safari');
      const r = await req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(theirs.id)}`, { who: 'tme' });
      expect([r.status, r.body.code]).toEqual([404, 'NOT_FOUND']);
      expect((await req('GET', '/me/account', { cookie: ck.tOtherMac })).status).toBe(200);
      const e = await req('POST', '/me/sessions/end', { who: 'tme' });
      expect([e.status, e.body.code, e.body.field]).toEqual([400, 'VALIDATION_REQUIRED_INPUT', 'sessionId']);
      const m = await req('POST', `/me/sessions/end?sessionId=${'x'.repeat(65)}`, { who: 'tme' });
      expect([m.status, m.body.code]).toEqual([400, 'VALIDATION_MALFORMED']);
    });

    it('[BH-mypage-050] 최근 로그인 — 감사 로그의 로그인 · 실패(최신 순 · 최대 5건 · 성공/실패) · 남의 기록 없음', async () => {
      const bad = await loginAs('tme', UA_MAC, 'wrong-password!');
      expect(bad.status).toBe(401);
      const r = await req('GET', '/me/logins', { who: 'tme' });
      expect(r.status, r.raw).toBe(200);
      const items = (r.body as { items: Array<{ at: string; ip: string | null; result: string }> }).items;
      expect(items.length).toBe(3); // 첫 로그인 · Edge 로그인 · 실패
      expect(items[0]!.result).toBe('failed');
      expect(items.slice(1).map((x) => x.result)).toEqual(['ok', 'ok']);
      expect(items.map((x) => x.at)).toEqual([...items.map((x) => x.at)].sort().reverse());
      for (let i = 0; i < 4; i++) expect((await loginAs('tme', UA_MAC)).status).toBe(200);
      const five = (await req('GET', '/me/logins', { who: 'tme' })).body as { items: unknown[] };
      expect(five.items).toHaveLength(5);
      // tother의 기록에는 tme 것이 없다
      expect(((await req('GET', '/me/logins', { cookie: ck.tOtherMac! })).body as { items: unknown[] }).items).toHaveLength(2);
    });

    it('로그인하지 않으면 401', async () => {
      for (const url of ['/me/profile', '/me/sessions', '/me/logins']) expect((await api.call('GET', `/api/v1${url}`)).status, url).toBe(401);
    });
  });

  describe('수정 1 — 리비전 · 세션 유효성(TP4203b-01 · 02)', () => {
    it('[TP4203b-01] 관리자가 연락처 · 이름을 바꾸면 profile rev가 오른다 — 먼저 연 마이페이지(옛 rev)로 표시 이름만 저장해도 409 · 최신 연락처 유지', async () => {
      await mkUser('trev', 'trev@example.go.kr');
      await pg.db.insert(schema.userSystems).values({ userId: 'trev', systemCode: 'RQMS' });
      await addUser(pg.db, { id: 'tradm', roles: ['admin'] });
      await pg.db.insert(schema.userSystems).values({ userId: 'tradm', systemCode: '전체' });
      const a = await loginAs('tradm');
      expect(a.status, a.raw).toBe(200);
      const old = await prof('trev'); // 마이페이지를 먼저 연 상태
      const p = await api.call('PATCH', `/api/v1/users/trev`, { cookie: a.cookie!, body: { phone: '02-777-8888', mail: 'trev.new@example.go.kr' } });
      expect(p.status, p.raw).toBe(200);
      const now = await prof('trev');
      expect(now.rev).toBe(old.rev + 1);
      const s = await req('PUT', '/me/profile', { who: 'trev', ifMatch: old.rev, body: { dispName: '새 표시 이름', phone: old.phone, mail: old.mail } });
      expect([s.status, s.body.code]).toEqual([409, 'CONFLICT_STALE_REVISION']);
      expect(await prof('trev')).toMatchObject({ phone: '02-777-8888', mail: 'trev.new@example.go.kr', dispName: '시험 trev', rev: now.rev });
      // 이름만 바꿔도(표시 이름 기본값이 계정 이름) rev가 오른다. 프로필 칸이 아닌 변경(부서)은 그대로
      const n = await api.call('PATCH', `/api/v1/users/trev`, { cookie: a.cookie!, body: { name: '바뀐 이름' } });
      expect(n.status, n.raw).toBe(200);
      expect(await prof('trev')).toMatchObject({ dispName: '바뀐 이름', rev: now.rev + 1 });
      const o = await api.call('PATCH', `/api/v1/users/trev`, { cookie: a.cookie!, body: { org: '다른팀' } });
      expect(o.status, o.raw).toBe(200);
      expect((await prof('trev')).rev).toBe(now.rev + 1);
    });

    it('[TP4203b-01] 본인 연락처 저장과 관리자 부서 수정이 겹쳐도 — 관리자는 대상 행 잠금을 기다린 뒤 최신 값으로 판정 · 본인이 저장한 연락처 유지 · rev 일관', async () => {
      await mkUser('trace', 'trace@example.go.kr');
      await pg.db.insert(schema.userSystems).values({ userId: 'trace', systemCode: 'RQMS' });
      const a = await loginAs('tradm');
      expect(a.status, a.raw).toBe(200);
      const before = await prof('trace');
      // 본인 저장 트랜잭션(마이페이지 setProfile과 같은 순서 — 사용자 행 잠금 → 연락처 · rev+1)이 열려 있는 동안 관리자 부서 수정을 보낸다
      const holder = await pg.pool.connect();
      let adminReply: Reply;
      try {
        await holder.query('begin');
        const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
        await holder.query('select id from iam.users where id = $1 for update', ['trace']);
        await holder.query('update iam.users set phone = $2, mail = $3, profile_rev = profile_rev + 1 where id = $1', ['trace', '031-555-0000', 'trace.self@example.go.kr']);
        const pending = api.call('PATCH', '/api/v1/users/trace', { cookie: a.cookie!, body: { org: '경합팀' } });
        let n = 0;
        for (let i = 0; i < 200 && n < 1; i++) {
          n = (await pg.pool.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0]!.n;
          if (n < 1) await new Promise((r) => setTimeout(r, 25));
        }
        expect(n, '관리자 수정이 본인 저장의 행 잠금을 기다려야 한다').toBe(1);
        await holder.query('commit');
        adminReply = await pending;
      } finally {
        await holder.query('rollback').catch(() => undefined);
        holder.release();
      }
      expect(adminReply.status, adminReply.raw).toBe(200);
      expect((adminReply.body as { user: { phone: string; mail: string; org: string } }).user).toMatchObject({ phone: '031-555-0000', mail: 'trace.self@example.go.kr', org: '경합팀' });
      // 관리자는 프로필 칸을 바꾸지 않았으니 rev는 본인 저장의 +1 그대로 — 최신 rev로 다시 저장하면 성공
      const now = await prof('trace');
      expect(now).toMatchObject({ phone: '031-555-0000', mail: 'trace.self@example.go.kr', rev: before.rev + 1 });
      const s = await req('PUT', '/me/profile', { who: 'trace', ifMatch: now.rev, body: { dispName: '경합 뒤', phone: now.phone, mail: now.mail } });
      expect(s.status, s.raw).toBe(200);
    });

    it('[TP4203b-02] 로컬 비밀번호가 잠긴 계정의 유효한 세션(SSO 등)으로 프로필 저장 · 다른 기기 로그아웃 성공 — 중지 · 기한 지남은 401', async () => {
      await mkUser('tlock', 'tlock@example.go.kr');
      const mac = await loginAs('tlock', UA_MAC);
      expect(mac.status, mac.raw).toBe(200);
      // 로컬 비밀번호 잠김(로그인 실패 누적) — 이미 열린 세션은 공통 세션 기준(중지 · 기한)으로만 판정한다
      await pg.owner.db.update(U).set({ status: 'locked', fails: 5, lockUntil: new Date(Date.now() + 3600_000) }).where(eq(U.id, 'tlock'));
      const p = await prof('tlock');
      const r = await req('PUT', '/me/profile', { who: 'tlock', ifMatch: p.rev, body: { dispName: '잠김 사용자', phone: p.phone, mail: p.mail } });
      expect(r.status, r.raw).toBe(200);
      const other = (await sessions('tlock')).find((s) => !s.current)!;
      const e = await req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(other.id)}`, { who: 'tlock' });
      expect(e.status, e.raw).toBe(200);
      // 중지 → 401
      await pg.owner.db.update(U).set({ status: 'stopped' }).where(eq(U.id, 'tlock'));
      const q = await req('PUT', '/me/profile', { who: 'tlock', ifMatch: p.rev + 1, body: { dispName: '중지', phone: p.phone, mail: p.mail } });
      expect(q.status, q.raw).toBe(401);
      // 기한 지남 → 401
      await pg.owner.db.update(U).set({ status: 'active', until: '2000-01-01' }).where(eq(U.id, 'tlock'));
      const x = await req('PUT', '/me/profile', { who: 'tlock', ifMatch: p.rev + 1, body: { dispName: '기한', phone: p.phone, mail: p.mail } });
      expect(x.status, x.raw).toBe(401);
      expect((await pg.owner.db.select({ d: U.dispName }).from(U).where(eq(U.id, 'tlock')))[0]!.d).toBe('잠김 사용자');
    });
  });

  describe('G6 전 보강 — 요청 세션 재확인(F-1486)', () => {
    /**
     * 다른 기기의 ‘세션 로그아웃’(endSession과 같은 순서 — 사용자 행 잠금 → 이 세션 행 삭제)이 열려 있는 동안 이 세션으로 저장 · 로그아웃을 보낸다.
     * 요청은 가드(세션 유효)를 이미 통과했고 사용자 행 잠금을 기다린다(pg_blocking_pids로 확인) → 회수가 커밋된 뒤 잠금을 얻으면 401, 아무것도 바뀌지 않는다.
     */
    async function whileRevoking(id: string, send: (cookie: string) => Promise<Reply>): Promise<Reply> {
      const mac = await loginAs(id, UA_MAC);
      expect(mac.status, mac.raw).toBe(200);
      const holder = await pg.pool.connect();
      try {
        await holder.query('begin');
        const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
        await holder.query('select id from iam.users where id = $1 for update', [id]);
        const del = await holder.query('delete from iam.sessions where user_id = $1 and ua is distinct from $2', [id, UA_MAC]);
        expect(del.rowCount, '이 세션(맥이 아닌 기기) 한 행을 지운다').toBe(1);
        const pending = send(ck[id]!);
        let n = 0;
        for (let i = 0; i < 200 && n < 1; i++) {
          n = (await pg.pool.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0]!.n;
          if (n < 1) await new Promise((r) => setTimeout(r, 25));
        }
        expect(n, '요청이 가드를 통과해 사용자 행 잠금을 기다려야 한다').toBe(1);
        await holder.query('commit');
        return await pending;
      } finally {
        await holder.query('rollback').catch(() => undefined);
        holder.release();
      }
    }

    it('[F-1486] 저장이 잠금을 기다리는 동안 이 세션이 로그아웃되면 — 저장 401 · 값 · rev · 감사 그대로', async () => {
      await mkUser('trevk', 'trevk@example.go.kr');
      const p = await prof('trevk');
      const r = await whileRevoking('trevk', (cookie) => req('PUT', '/me/profile', { cookie, ifMatch: p.rev, body: { dispName: '회수 뒤 저장', phone: '010-9999-0000', mail: p.mail } }));
      expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_REVOKED']);
      const [u] = await pg.owner.db.select({ d: U.dispName, phone: U.phone, rev: U.profileRev }).from(U).where(eq(U.id, 'trevk'));
      expect(u).toEqual({ d: null, phone: '010-1234-5678', rev: p.rev });
      expect(await auditOf('표시 이름 수정', 'trevk')).toEqual([]);
      expect(await auditOf('내 연락처 수정', 'trevk')).toEqual([]);
    });

    it('[F-1486] 세션 로그아웃도 — 잠금 대기 중 요청 세션이 회수되면 401 · 다른 세션 그대로 · 감사 없음', async () => {
      await mkUser('trevk2', 'trevk2@example.go.kr');
      const mac = await loginAs('trevk2', UA_MAC);
      expect(mac.status, mac.raw).toBe(200);
      const target = (await sessions('trevk2')).find((s) => !s.current)!;
      expect(target).toBeTruthy();
      const r = await whileRevoking('trevk2', (cookie) => req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(target.id)}`, { cookie }));
      expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_REVOKED']);
      expect((await sessions('trevk2', mac.cookie!)).map((s) => s.id)).toContain(target.id);
      expect(await auditOf('세션 로그아웃', 'trevk2')).toEqual([]);
    });

    /**
     * TP4MPG6-01 — 가드를 통과해 사용자 행 잠금을 기다리는 사이 이 세션이 만료(절대 · 유휴)되면 행 · rev가 남아 있어도 401 SESSION_EXPIRED.
     * 만료 시각은 이 worktree DB의 세션 행 값만 바꿔 만든다(잠금을 쥔 트랜잭션 안 — 요청의 가드는 커밋 전 값을 읽어 통과한다).
     */
    async function whileExpiring(id: string, kind: 'abs' | 'idle', send: (cookie: string) => Promise<Reply>): Promise<Reply> {
      const holder = await pg.pool.connect();
      try {
        await holder.query('begin');
        const pid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
        await holder.query('select id from iam.users where id = $1 for update', [id]);
        const set = kind === 'abs' ? "expires_at = now() - interval '1 second'" : "last_seen = now() - interval '1 day'";
        const up = await holder.query(`update iam.sessions set ${set} where user_id = $1 and ua is distinct from $2`, [id, UA_MAC]);
        expect(up.rowCount, '이 세션(맥이 아닌 기기) 한 행만 만료시킨다').toBe(1);
        const pending = send(ck[id]!);
        let n = 0;
        for (let i = 0; i < 200 && n < 1; i++) {
          n = (await pg.pool.query<{ n: number }>('select count(*)::int as n from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).rows[0]!.n;
          if (n < 1) await new Promise((r) => setTimeout(r, 25));
        }
        expect(n, '요청이 가드를 통과해 사용자 행 잠금을 기다려야 한다').toBe(1);
        await holder.query('commit');
        return await pending;
      } finally {
        await holder.query('rollback').catch(() => undefined);
        holder.release();
      }
    }

    for (const kind of ['abs', 'idle'] as const) {
      const label = kind === 'abs' ? '절대 만료' : '유휴 만료';
      it(`[F-1486 · TP4MPG6-01] 저장이 잠금을 기다리는 동안 ${label}되면 — 저장 401 SESSION_EXPIRED · 값 · rev · 감사 그대로`, async () => {
        const id = `texp${kind}`;
        await mkUser(id, `${id}@example.go.kr`);
        const p = await prof(id);
        const r = await whileExpiring(id, kind, (cookie) => req('PUT', '/me/profile', { cookie, ifMatch: p.rev, body: { dispName: '만료 뒤 저장', phone: '010-9999-0000', mail: p.mail } }));
        expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_EXPIRED']);
        const [u] = await pg.owner.db.select({ d: U.dispName, phone: U.phone, rev: U.profileRev }).from(U).where(eq(U.id, id));
        expect(u).toEqual({ d: null, phone: '010-1234-5678', rev: p.rev });
        expect(await auditOf('표시 이름 수정', id)).toEqual([]);
        expect(await auditOf('내 연락처 수정', id)).toEqual([]);
      });

      it(`[F-1486 · TP4MPG6-01] 세션 로그아웃도 — 잠금 대기 중 요청 세션이 ${label}되면 401 SESSION_EXPIRED · 다른 세션 그대로 · 감사 없음`, async () => {
        const id = `texp2${kind}`;
        await mkUser(id, `${id}@example.go.kr`);
        const mac = await loginAs(id, UA_MAC);
        expect(mac.status, mac.raw).toBe(200);
        const target = (await sessions(id, mac.cookie!)).find((s) => !s.current)!;
        expect(target).toBeTruthy();
        const r = await whileExpiring(id, kind, (cookie) => req('POST', `/me/sessions/end?sessionId=${encodeURIComponent(target.id)}`, { cookie }));
        expect([r.status, r.body.code], r.raw).toEqual([401, 'SESSION_EXPIRED']);
        const [left] = await pg.owner.db.select({ n: sql<number>`count(*)::int` }).from(schema.sessions).where(eq(schema.sessions.userId, id));
        expect(left!.n, '세션 행이 지워지지 않았다(로그아웃 진행 안 됨)').toBe(2);
        expect(await auditOf('세션 로그아웃', id)).toEqual([]);
      });
    }
  });
});
