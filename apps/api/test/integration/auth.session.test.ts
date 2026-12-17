import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verify } from '@node-rs/argon2';
import { and, eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { apiError } from '@neodb/domain';
import { todayStr } from '../../src/auth/session.service.js';
import { PW, PW2, SESSION_EXPIRED, SESSION_REVOKED, STALE_SESSION, addUser, appUrl, sessionCount, sid, startApi, userRow, type TestApi } from './api.js';
import { Ear } from './ear.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-04 통합 — 세션 ID 교체 · 임시 비밀번호의 원자적 소비 · 회수 경로(중지 · 기한 지남) · 만료 (설계 §13.6 · 14 §8)
describe('통합: 로그인 · 비밀번호 변경 · 회수 경로', () => {
  let pg: TestPg;
  let api: TestApi;
  let ear: Ear;
  const PASSWORD = '/api/v1/auth/password';
  const TEMP_EXPIRED = apiError('AUTH_TEMP_PASSWORD_EXPIRED');
  const auditActs = async (id: string) => (await pg.db.select({ act: schema.auditEvents.act }).from(schema.auditEvents).where(eq(schema.auditEvents.actorId, id))).map((r) => r.act);
  /** 뒤에 커밋한 표지 알림이 도착할 때까지 — 그때까지 오지 않은 앞선 알림은 영영 오지 않는다 */
  const settle = async () => {
    const before = ear.of('sentinel').length;
    await api.sessions.revokeAll('sentinel');
    await ear.waitFor(() => ear.of('sentinel').length > before);
  };

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    ear = await Ear.open(appUrl(pg));
    await addUser(pg.db, { id: 'sentinel' });
  });
  afterAll(async () => { await ear?.close(); await api?.close(); await pg?.stop(); });

  describe('내 정보 — 소속 · 메일', () => {
    it('[BH-_shell-039] GET /auth/me — 자기 소속 · 메일만(다른 사람 것을 청해도 자기 것)', async () => {
      const a = await addUser(pg.db, { id: 'me-a' }), b = await addUser(pg.db, { id: 'me-b' });
      await pg.db.update(schema.users).set({ org: '데이터정책팀' }).where(eq(schema.users.id, a));
      const ca = (await api.login(a, PW)).cookie!, cb = (await api.login(b, PW)).cookie!;
      expect((await api.me(ca)).body).toMatchObject({ id: a, org: '데이터정책팀', mail: 'me-a@example.test' });
      const other = await api.me(cb);
      expect(other.body).toMatchObject({ id: b, org: '', mail: 'me-b@example.test' });
      expect(JSON.stringify(other.body)).not.toContain('me-a@example.test');
      // 다른 요청의 응답 · 로그 · 감사로 넘어가는 actor에는 소속 · 메일이 없다 — 세션의 profile에만 있다
      const r = await api.sessions.resolve(await api.sessions.create(a, 0));
      if (!('session' in r)) throw new Error(r.reason);
      expect(r.session.profile).toEqual({ org: '데이터정책팀', mail: 'me-a@example.test' });
      expect(r.session.actor).not.toHaveProperty('mail');
      expect(r.session.actor).not.toHaveProperty('org');
    });
  });

  describe('로그인 — 세션 ID 교체', () => {
    it('[ARCH-13.6] 로그인하면 새 세션 ID를 주고, 요청에 실려 온 옛 세션 ID는 무효가 된다', async () => {
      const id = await addUser(pg.db, { id: 'rotate' });
      const first = await api.login(id, PW);
      expect(first.status).toBe(200);
      expect(first.body).toEqual({ ok: true, pwChangeRequired: false, pwChangeReason: null, pwDays: 90 });
      const c1 = first.cookie!;
      expect((await api.me(c1)).status).toBe(200);

      const c2 = (await api.login(id, PW, c1)).cookie!; // 같은 브라우저에서 다시 로그인
      expect(c2).not.toBe(c1);
      const old = await api.me(c1);
      expect(old.status).toBe(401);
      expect(old.body).toEqual(SESSION_EXPIRED); // 로그인이 옛 세션 행을 지웠다 — 행이 없으면 만료(판정 ①)
      expect((await api.me(c2)).body).toMatchObject({ id, pwChangeRequired: false });
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect((await userRow(pg.db, id)).sessRev).toBe(0); // 다른 기기의 세션까지 끊는 회수는 아니다
      expect((await auditActs(id)).filter((a) => a === '로그인')).toHaveLength(2);
    });

    it('[ARCH-13.6] 로그인 전에 심어 둔 세션 ID는 쓰이지 않는다(세션 고정 방지) — 다른 사람의 옛 세션이 실려 와도 그 세션만 끝난다', async () => {
      const id = await addUser(pg.db, { id: 'fixation' }), other = await addUser(pg.db, { id: 'fix-other' });
      const planted = 'attacker-chosen-session-id';
      const r = await api.login(id, PW, planted);
      expect(r.cookie).not.toBe(planted);
      expect(r.cookie!.length).toBeGreaterThanOrEqual(43); // 무작위 32바이트(base64url)
      expect((await api.me(planted)).status).toBe(401);

      const theirs = (await api.login(other, PW)).cookie!; // 같은 브라우저에 남아 있던 다른 사람의 세션
      const mine = (await api.login(id, PW, theirs)).cookie!;
      expect((await api.me(theirs)).status).toBe(401);
      expect((await api.me(mine)).body).toMatchObject({ id });
    });

    it('[ARCH-13.6] 검증 뒤 회수 · 중지가 끼어든 로그인은 세션을 만들지 않고, 중지를 되돌리지도 않는다', async () => {
      const id = await addUser(pg.db, { id: 'stale-login' });
      const snap = await userRow(pg.db, id); // 비밀번호를 검증한 시점의 행
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, id));
      await api.sessions.revokeAll(id); // 그 사이 관리자가 중지 + 회수
      const token = await pg.db.transaction((tx) => api.sessions.startLogin(tx, snap, {}));
      expect(token).toEqual({ refused: 'stale' });
      expect(await sessionCount(pg.db, id)).toBe(0);
      expect((await userRow(pg.db, id)).status).toBe('stopped');

      const fresh = await userRow(pg.db, id); // 회수는 없었지만 중지만 된 경우에도 만들지 않는다
      expect(await pg.db.transaction((tx) => api.sessions.startLogin(tx, fresh, {}))).toEqual({ refused: 'stale' });
      expect((await userRow(pg.db, id)).status).toBe('stopped');
    });

    it('[ARCH-13.6] 로그아웃하면 그 세션 ID는 401', async () => {
      const id = await addUser(pg.db, { id: 'logout' });
      const c = (await api.login(id, PW)).cookie!;
      const out = await api.call('POST', '/api/v1/auth/logout', { cookie: c });
      expect(out.status).toBe(200);
      expect(out.cookie).toBe(''); // 쿠키 비움
      expect((await api.me(c)).status).toBe(401);
      expect((await api.me('')).status).toBe(401);
    });

    it('[ARCH-13.6] 로그인 거부는 그대로다 — 틀린 비밀번호 · 없는 ID는 같은 문구, 5번 틀리면 잠김, 중지 · 기한 지남 · 임시 비밀번호 만료', async () => {
      const id = await addUser(pg.db, { id: 'deny' });
      const WRONG = apiError('AUTH_INVALID_CREDENTIALS');
      expect((await api.login('no-such-id', PW)).body).toEqual(WRONG);
      expect((await api.login(id, '')).body).toEqual(WRONG);
      for (let i = 1; i <= 5; i++) {
        const r = await api.login(id, 'Wrong!pass1');
        expect(r.status).toBe(401);
        expect(r.body).toEqual(WRONG);
        expect(r.cookie).toBeNull();
        expect((await userRow(pg.db, id)).fails).toBe(i);
      }
      expect((await userRow(pg.db, id)).status).toBe('locked');
      const locked = await api.login(id, PW);
      expect(locked.status).toBe(401);
      expect(String(locked.body.message)).toContain('계정이 잠겼습니다');
      expect(await sessionCount(pg.db, id)).toBe(0);
      expect(await auditActs(id)).toEqual(['로그인 실패', '로그인 실패', '로그인 실패', '로그인 실패', '계정 잠김']);
      // BH-login-011 — 잠김 감사는 목업 login.html 84줄 그대로: act ‘계정 잠김’ · 대상 ‘이름 (아이디)’ · 사유 ‘비밀번호 N회 실패’ · 거절 · IP 유지
      const [lockEv] = await pg.db.select().from(schema.auditEvents).where(and(eq(schema.auditEvents.actorId, id), eq(schema.auditEvents.act, '계정 잠김')));
      const [lockUser] = await pg.db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, id));
      expect(lockEv).toMatchObject({ why: '비밀번호 5회 실패', target: `${lockUser!.name} (${id})`, kind: 'admin', result: 'denied' });
      expect(lockEv!.ip).toBeTruthy();

      await pg.db.update(schema.users).set({ lockUntil: new Date(Date.now() - 1000) }).where(eq(schema.users.id, id)); // 잠금 시간이 지남
      expect((await api.login(id, PW)).status).toBe(200);
      expect(await userRow(pg.db, id)).toMatchObject({ status: 'active', fails: 0, lockUntil: null });
      // [F-1415] 시각 없는 locked(지금 코드가 만들지 않는 행) — 일반 로그인은 실패 잠금(시각 있음)만 잠김으로 본다: 통과하고 active로 푼다.
      // 비상 로그인은 같은 행을 잠김으로 본다(auth-policy.service lockState — auth-sso.test TP4302-01). 차이는 의도(lockState 머리 주석)
      await pg.db.update(schema.users).set({ status: 'locked', lockUntil: null }).where(eq(schema.users.id, id));
      expect((await api.login(id, PW)).status).toBe(200);
      expect(await userRow(pg.db, id)).toMatchObject({ status: 'active', fails: 0, lockUntil: null });

      await addUser(pg.db, { id: 'deny-stop', status: 'stopped' });
      expect((await api.login('deny-stop', PW)).body).toEqual(apiError('AUTH_ACCOUNT_STOPPED'));
      await addUser(pg.db, { id: 'deny-until', until: '2020-01-31' });
      expect((await api.login('deny-until', PW)).body).toEqual(apiError('AUTH_ACCOUNT_EXPIRED', { until: '2020-01-31' }, { detail: { until: '2020-01-31' } }));
      await addUser(pg.db, { id: 'deny-temp', temp: true, tempUntil: new Date(Date.now() - 1000) });
      expect((await api.login('deny-temp', PW)).body).toEqual(TEMP_EXPIRED);
      for (const u of ['deny-stop', 'deny-until', 'deny-temp']) expect(await sessionCount(pg.db, u)).toBe(0);
    });
  });

  describe('비밀번호 변경 — 임시 비밀번호 소비 · 회수 · 세션 교체를 한 트랜잭션으로', () => {
    it('[ARCH-13.6][R-05] 임시 비밀번호 세션은 변경만 할 수 있고, 바꾸면 옛 세션 ID는 401 · 새 세션으로 일을 할 수 있다', async () => {
      const id = await addUser(pg.db, { id: 'temp', temp: true, roles: ['admin'] });
      const other = (await api.login(id, PW)).cookie!; // 다른 기기에서 같은 임시 비밀번호로 연 세션
      const first = await api.login(id, PW);
      expect(first.body).toEqual({ ok: true, pwChangeRequired: true, pwChangeReason: 'temp', pwDays: 90 });
      const c1 = first.cookie!;
      // 바꾸기 전: 변경 전용 — 다른 일(감사 로그 보기)은 403
      const blocked = await api.call('GET', '/api/v1/audit/events', { cookie: c1 });
      expect(blocked.status).toBe(403);
      expect(blocked.body).toEqual(apiError('SESSION_PASSWORD_CHANGE_REQUIRED'));
      expect((await api.me(c1)).body).toMatchObject({ id, pwChangeRequired: true });

      const done = await api.call('POST', PASSWORD, { cookie: c1, body: { current: PW, next: PW2 } });
      expect(done.status).toBe(200);
      expect(done.body).toEqual({ ok: true });
      const c2 = done.cookie!;
      expect(c2).not.toBe(c1);

      // 옛 세션 ID(이 기기 · 다른 기기)는 모두 401, 회수가 전파된다
      // 이 프로세스가 본 세션(c1)은 회수, 한 번도 쓰지 않은 세션(other)은 행이 없어 만료로 보인다(판정 ① 한계 — F-176)
      // 회수 알림을 들은 뒤 — 본 세션은 DB 없이 회수로 답한다(TPF138-05: 지운 뒤의 rev로 짐작하는 분기는 없앴다)
      await api.heard(id, (await userRow(pg.db, id)).sessRev);
      for (const [old, want] of [[c1, SESSION_REVOKED], [other, SESSION_EXPIRED]] as const) {
        const r = await api.me(old);
        expect(r.status).toBe(401);
        expect(r.body).toEqual(want);
      }
      expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
      // 소비: 임시 표시 · 기한이 지워지고 한 번만 오른다
      const u = await userRow(pg.db, id);
      expect(u).toMatchObject({ pwTemp: false, pwTempUntil: null, sessRev: 1 });
      expect(await verify(u.pwHash!, PW2)).toBe(true);
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect(await auditActs(id)).toContain('비밀번호 변경');
      // 새 세션은 전체 권한 — 이제 감사 로그를 볼 수 있다
      expect((await api.me(c2)).body).toMatchObject({ id, pwChangeRequired: false });
      expect((await api.call('GET', '/api/v1/audit/events', { cookie: c2 })).status).toBe(200);
      // 임시 비밀번호는 일회용 — 다시 쓸 수 없다
      expect((await api.login(id, PW)).status).toBe(401);
      expect((await api.login(id, PW2)).body).toEqual({ ok: true, pwChangeRequired: false, pwChangeReason: null, pwDays: 90 });
    });

    it('[ARCH-13.6][R-05] 같은 임시 비밀번호로 동시에 두 번 바꾸면 한 번만 성공한다(원자적 소비)', async () => {
      const id = await addUser(pg.db, { id: 'double', temp: true });
      const c1 = (await api.login(id, PW)).cookie!, c2 = (await api.login(id, PW)).cookie!;
      const NEXT = ['First!pass2027', 'Second!pass2027'];
      const rs = await Promise.all([
        api.call('POST', PASSWORD, { cookie: c1, body: { current: PW, next: NEXT[0] } }),
        api.call('POST', PASSWORD, { cookie: c2, body: { current: PW, next: NEXT[1] } }),
      ]);
      expect(rs.map((r) => r.status).sort()).toEqual([200, 401]);
      const won = rs.findIndex((r) => r.status === 200);
      // 진 쪽: 가드를 지난 뒤 회수를 만나면 stale, 이긴 쪽 커밋 뒤에 가드에 닿으면 세션 행이 없어 만료
      expect([STALE_SESSION, SESSION_EXPIRED]).toContainEqual(rs[1 - won]!.body);
      const u = await userRow(pg.db, id);
      expect(u.sessRev).toBe(1); // 한 번만 올랐다
      expect(await verify(u.pwHash!, NEXT[won]!)).toBe(true);
      expect(await verify(u.pwHash!, NEXT[1 - won]!)).toBe(false);
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect((await api.me(rs[won]!.cookie!)).status).toBe(200);
    });

    it('[ARCH-13.6][R-05] 검증 뒤 재발급 · 회수가 끼어들면 옛 임시 비밀번호로는 바꾸지 못한다(발급 버전 확인)', async () => {
      const id = await addUser(pg.db, { id: 'reissue', temp: true });
      const snap = await userRow(pg.db, id); // 옛 임시 비밀번호를 검증한 시점의 행
      await pg.db.update(schema.users).set({ pwHash: 'reissued-hash' }).where(eq(schema.users.id, id)); // 관리자가 다시 발급
      await api.sessions.revokeAll(id);
      expect(await pg.db.transaction((tx) => api.sessions.changePassword(tx, snap, 'user-chosen-hash', {}))).toEqual({ refused: 'stale' });
      expect(await userRow(pg.db, id)).toMatchObject({ pwHash: 'reissued-hash', pwTemp: true, sessRev: 1 });
      expect(await sessionCount(pg.db, id)).toBe(0);

      // 해시는 같아도 그 사이 회수(rev)가 있었으면 바꾸지 못한다
      const snap2 = { ...(await userRow(pg.db, id)), sessRev: 0 };
      expect(await pg.db.transaction((tx) => api.sessions.changePassword(tx, snap2, 'user-chosen-hash', {}))).toEqual({ refused: 'stale' });
      expect((await userRow(pg.db, id)).pwHash).toBe('reissued-hash');
    });

    it('[ARCH-13.6] 변경 도중 실패하면 전부 되돌린다 — 비밀번호 · rev · 세션 그대로, 알림 없음', async () => {
      const id = await addUser(pg.db, { id: 'boom' });
      // 시험용 트리거는 소유 계정으로 만든다 — 앱 계정(neodb_app)은 DDL 권한이 없다(T-P1-17). 트리거는 앱 계정의 INSERT에서 그대로 터진다
      await pg.owner.pool.query(`
        create function audit.it_fail() returns trigger language plpgsql as $$
        begin
          if new.actor_id = 'boom' and new.act = '비밀번호 변경' then raise exception '감사 쓰기 실패(시험)'; end if;
          return new;
        end $$;
        create trigger it_fail before insert on audit.events for each row execute function audit.it_fail();`);
      const c = (await api.login(id, PW)).cookie!;
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      expect(r.status).toBe(500);
      expect(r.cookie).toBeNull();
      await settle();
      expect(ear.of(id)).toEqual([]); // 롤백된 회수는 알림이 가지 않는다
      const u = await userRow(pg.db, id);
      expect(u.sessRev).toBe(0);
      expect(await verify(u.pwHash!, PW)).toBe(true);
      expect((await api.me(c)).status).toBe(200); // 옛 세션은 계속 유효
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect(await auditActs(id)).toEqual(['로그인']);
    });

    it('[ARCH-13.6][R-05] 임시 비밀번호는 24시간 — 변경 전용 세션이 살아 있어도 지나면 소비하지 못한다', async () => {
      const id = await addUser(pg.db, { id: 'late', temp: true });
      const c = (await api.login(id, PW)).cookie!;
      await pg.db.update(schema.users).set({ pwTempUntil: new Date(Date.now() - 1000) }).where(eq(schema.users.id, id));
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      expect(r.status).toBe(401);
      expect(r.body).toEqual(TEMP_EXPIRED);
      const u = await userRow(pg.db, id);
      expect(u).toMatchObject({ pwTemp: true, sessRev: 0 });
      expect(await verify(u.pwHash!, PW)).toBe(true);
    });

    it('[ARCH-13.6] 지금 비밀번호가 틀리거나 규칙에 맞지 않으면 바꾸지 않는다 — 세션 · rev 그대로', async () => {
      const id = await addUser(pg.db, { id: 'rules' });
      const c = (await api.login(id, PW)).cookie!;
      const tryIt = (current: string, next: string) => api.call('POST', PASSWORD, { cookie: c, body: { current, next } });
      expect((await tryIt('Wrong!pass1', PW2)).body).toMatchObject({ code: 'AUTH_PASSWORD_MISMATCH', field: 'current' });
      const weak = await tryIt(PW, 'short');
      expect(weak.status).toBe(400);
      expect(weak.body).toMatchObject({ code: 'AUTH_PASSWORD_WEAK', field: 'next' });
      expect((await tryIt(PW, 'Has!rules2027')).body).toMatchObject({ code: 'AUTH_PASSWORD_WEAK', detail: { rules: ['contains_id'] } }); // ID 포함 금지
      expect((await tryIt(PW, PW)).body).toMatchObject({ code: 'AUTH_PASSWORD_SAME', field: 'next' });
      expect((await userRow(pg.db, id)).sessRev).toBe(0);
      expect((await api.me(c)).status).toBe(200);
      expect((await api.call('POST', PASSWORD, { body: { current: PW, next: PW2 } })).status).toBe(401); // 세션 없이
    });
  });

  describe('회수 경로 — 모두 sess_rev 증가를 거친다', () => {
    it('[ARCH-13.6] 중지된 사용자의 요청은 401이고, 그때 그 사람의 모든 세션이 회수되어 전파된다', async () => {
      const id = await addUser(pg.db, { id: 'stopped' });
      const c1 = (await api.login(id, PW)).cookie!, c2 = (await api.login(id, PW)).cookie!;
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, id)); // 회수 없이 상태만 바뀐 경우(방어)
      const r = await api.me(c1);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(SESSION_REVOKED);
      expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
      expect((await userRow(pg.db, id)).sessRev).toBe(1);
      expect(await sessionCount(pg.db, id)).toBe(0);
      expect((await api.me(c2)).status).toBe(401);
      expect((await userRow(pg.db, id)).sessRev).toBe(1); // 세션이 없으면 더 오르지 않는다(요청마다 오르지 않음)
    });

    it('[ARCH-13.6] 사용 기한이 지난 사용자의 요청은 401이고, 그때 회수가 전파된다 — 오늘까지는 유효(경계)', async () => {
      const id = await addUser(pg.db, { id: 'expired', until: todayStr() });
      const c1 = (await api.login(id, PW)).cookie!, c2 = (await api.login(id, PW)).cookie!;
      expect((await api.me(c1)).status).toBe(200); // 기한 = 오늘 → 유효
      await pg.db.update(schema.users).set({ until: '2020-01-31' }).where(eq(schema.users.id, id));
      expect((await api.me(c1)).status).toBe(401);
      expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
      expect(await sessionCount(pg.db, id)).toBe(0);
      expect((await api.me(c2)).status).toBe(401);
    });

    it('[ARCH-13.6] 주기 훑기(revokeExpired) — 요청이 없어도 기한 지남 · 중지 사용자의 남은 세션을 회수해 전파한다', async () => {
      await addUser(pg.db, { id: 'sw-exp', until: todayStr() });
      await addUser(pg.db, { id: 'sw-stop' });
      await addUser(pg.db, { id: 'sw-ok', until: '2999-12-31' });
      await addUser(pg.db, { id: 'sw-none', until: '2020-01-31' }); // 기한은 지났지만 세션이 없다
      const cookies = new Map<string, string>();
      for (const id of ['sw-exp', 'sw-stop', 'sw-ok']) cookies.set(id, (await api.login(id, PW)).cookie!);
      await pg.db.update(schema.users).set({ until: '2020-01-31' }).where(eq(schema.users.id, 'sw-exp'));
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, 'sw-stop'));

      const swept = (await api.sessions.revokeExpired()).filter((id) => id.startsWith('sw-'));
      expect(swept.sort()).toEqual(['sw-exp', 'sw-stop']);
      for (const id of ['sw-exp', 'sw-stop']) {
        expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
        expect(await sessionCount(pg.db, id)).toBe(0);
        expect((await api.me(cookies.get(id)!)).status).toBe(401);
      }
      expect((await userRow(pg.db, 'sw-ok')).sessRev).toBe(0);
      expect((await api.me(cookies.get('sw-ok')!)).status).toBe(200);
      expect((await userRow(pg.db, 'sw-none')).sessRev).toBe(0);
      expect((await api.sessions.revokeExpired()).filter((id) => id.startsWith('sw-'))).toEqual([]); // 다시 훑어도 더 오르지 않는다
    });

    it('[ARCH-13.6] 사용자를 삭제하면(회수 뒤 행 삭제) 옛 세션은 401이고, 수신기 구독자에게 ‘모두 끝남’이 전해진다', async () => {
      const id = await addUser(pg.db, { id: 'deleted' });
      const c = (await api.login(id, PW)).cookie!;
      expect((await api.me(c)).status).toBe(200); // 이 프로세스가 보던 사용자
      const gone = new Promise<{ userId: string; rev: number; gone?: true }>((resolve, reject) => {
        const t = setTimeout(() => { off(); reject(new Error('삭제 통지가 10초 안에 오지 않았습니다')); }, 10_000);
        const off = api.revs.subscribe((e) => { if (e.userId === id && e.gone) { clearTimeout(t); off(); resolve(e); } });
      });
      gone.catch(() => {}); // 아래 await에서 다시 던진다
      await pg.db.transaction(async (tx) => {
        await api.sessions.revokeAll(id, tx); // 삭제 경로도 회수(증가 + 알림)를 거친다
        await tx.delete(schema.users).where(eq(schema.users.id, id));
      });
      expect(await gone).toEqual({ userId: id, rev: Number.MAX_SAFE_INTEGER, gone: true });
      expect(api.revs.latest(id)).toBeUndefined();
      const r = await api.me(c);
      expect(r.status).toBe(401);
      // 사람이 없어져 표에 rev가 없다 — 행이 없으면 만료(판정 ① · TPF138-05, 지운 뒤의 사용자 행으로 짐작하지 않는다). 핵심은 401
      expect(r.body).toEqual(SESSION_EXPIRED);
    });

    it('[ARCH-13.6] 유휴 · 절대 만료는 그 세션만 끝낸다 — 그 사람의 다른 세션과 rev는 그대로', async () => {
      const id = await addUser(pg.db, { id: 'idle' });
      const c1 = (await api.login(id, PW)).cookie!, c2 = (await api.login(id, PW)).cookie!, c3 = (await api.login(id, PW)).cookie!;
      const row = (c: string) => and(eq(schema.sessions.id, sid(c)));
      await pg.db.update(schema.sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(row(c1)); // 절대 만료
      expect((await api.me(c1)).status).toBe(401);
      await pg.db.update(schema.sessions).set({ lastSeen: new Date(Date.now() - 31 * 60 * 1000) }).where(row(c2)); // 유휴 30분 초과
      expect((await api.me(c2)).status).toBe(401);
      await pg.db.update(schema.sessions).set({ lastSeen: new Date(Date.now() - 5 * 60 * 1000) }).where(row(c3)); // 유휴 5분 — 유효, 마지막 사용 시각 갱신
      expect((await api.me(c3)).status).toBe(200);
      const [s3] = await pg.db.select().from(schema.sessions).where(row(c3));
      expect(Date.now() - s3!.lastSeen.getTime()).toBeLessThan(60_000);
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect((await userRow(pg.db, id)).sessRev).toBe(0);
      await settle();
      expect(ear.of(id)).toEqual([]);
    });
  });
});
