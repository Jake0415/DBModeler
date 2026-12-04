import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiError } from '@neodb/domain';
import { verify } from '@node-rs/argon2';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { todayStr } from '../../src/auth/session.service.js';
import { SessionSweeper } from '../../src/auth/session.sweeper.js';
import { PW, PW2, SESSION_EXPIRED, SESSION_REVOKED, addUser, appUrl, sessionCount, startApi, until, userRow, type TestApi } from './api.js';
import { Ear } from './ear.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-04 수정 1 통합 — 조회와 판정 사이에 다른 트랜잭션이 끼어드는 경우 (설계 §13.6 · 14 §8).
// 끼어들기는 시험 도우미(api.interleave)가 이 인스턴스가 보내는 문장 사이에 넣는다 — 제품 코드에 시험용 분기가 없고, 시점(sleep)에 기대지 않는다.
describe('통합: 끼어드는 변경 — 세션과 권한 · 임시 비밀번호 기한 · 상태 기반 회수', () => {
  let pg: TestPg;
  let api: TestApi;
  let ear: Ear;
  const PASSWORD = '/api/v1/auth/password';
  const AUDIT = '/api/v1/audit/events'; // 권한(audit.view)이 걸린 동작의 예 — 옛 GET /api/v1/audit는 T-P1-06에서 지웠다
  const TEMP_EXPIRED = apiError('AUTH_TEMP_PASSWORD_EXPIRED');
  const setUser = async (id: string, v: Partial<typeof schema.users.$inferInsert>) => { await pg.db.update(schema.users).set(v).where(eq(schema.users.id, id)); };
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
    // 주기 훑기가 끼어들기 지점(begin)을 가로채지 않게 이 파일에서는 타이머를 멈춘다 — 훑기는 시험이 직접 부른다
    api.app.get(SessionSweeper).onApplicationShutdown();
  });
  afterAll(async () => { await ear?.close(); await api?.close(); await pg?.stop(); });

  describe('세션과 권한은 한 시점에서 판정한다 (TP104-02)', () => {
    /** 관리자가 역할을 주면서 세션을 회수한다(권한 변경 때 세션 ID 교체, 설계 §13.6) — 한 트랜잭션 */
    const grantAndRevoke = (id: string) => pg.db.transaction(async (tx) => {
      await tx.insert(schema.userRoles).values({ userId: id, role: 'admin' });
      await api.sessions.revokeAll(id, tx);
    });

    it('[ARCH-13.6] 역할을 읽기 직전에 ‘역할 부여 + 회수’가 커밋되면 옛 세션은 401 — 새 권한이 옛 세션에 붙지 않는다', async () => {
      const id = await addUser(pg.db, { id: 'grant-before' }); // 역할 없음
      const c = (await api.login(id, PW)).cookie!;
      expect((await api.call('GET', AUDIT, { cookie: c })).status).toBe(403); // 감사 로그 보기 권한이 없다
      const hook = api.interleave('before', /user_roles/, () => grantAndRevoke(id));
      const r = await api.call('GET', AUDIT, { cookie: c });
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(401);
      // 세션 검사 문장 앞에서 회수가 행을 지웠다 — 알림이 오기 전에 행이 없으면 만료(판정 ① · TPF138-05). 핵심은 401 · 새 권한 없음
      expect(r.body).toEqual(SESSION_EXPIRED);
      expect(await sessionCount(pg.db, id)).toBe(0);
      // 새 권한은 새로 로그인한 세션에서만 쓰인다
      const c2 = (await api.login(id, PW)).cookie!;
      expect((await api.call('GET', AUDIT, { cookie: c2 })).status).toBe(200);
      expect((await api.call('GET', AUDIT, { cookie: c })).status).toBe(401);
    });

    it('[ARCH-13.6] 세션 검사 문장이 끝난 직후에 커밋되면 이 요청은 그 시점의 권한 그대로(새 권한 아님) — 다음 요청부터 401', async () => {
      const id = await addUser(pg.db, { id: 'grant-after' });
      const c = (await api.login(id, PW)).cookie!;
      expect((await api.call('GET', AUDIT, { cookie: c })).status).toBe(403);
      const hook = api.interleave('after', /^select .* from "iam"\."sessions" inner join "iam"\."users"/s, () => grantAndRevoke(id));
      const r = await api.call('GET', AUDIT, { cookie: c });
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(403); // 세션이 유효하던 그 시점의 권한(역할 없음)으로 판정 — 새 역할(admin)로 200이 되지 않는다
      expect(r.body).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'audit.view' } });
      await api.heard(id, (await userRow(pg.db, id)).sessRev); // 회수 알림을 들은 뒤 — 본 세션은 DB 없이 회수로 답한다(TPF138-05: 행 없음 추론 분기는 없앴다)
      const next = await api.call('GET', AUDIT, { cookie: c });
      expect(next.status).toBe(401);
      expect(next.body).toEqual(SESSION_REVOKED);
    });

    it('[ARCH-13.6] 요청 한 번의 세션 판정은 DB에 한 번만 다녀온다 — 세션 · 사용자 · 역할 · 담당 시스템을 한 문장으로', async () => {
      const id = await addUser(pg.db, { id: 'one-shot', roles: ['da', 'owner'] });
      await pg.db.insert(schema.userSystems).values([{ userId: id, systemCode: 'SYS-A' }, { userId: id, systemCode: 'SYS-B' }]);
      const c = (await api.login(id, PW)).cookie!;
      const { result, hits } = await api.dbHits(() => api.me(c));
      expect(result.status).toBe(200);
      expect([...(result.body.roles as string[])].sort()).toEqual(['da', 'owner']);
      expect([...(result.body.systems as string[])].sort()).toEqual(['SYS-A', 'SYS-B']);
      expect(hits).toBe(1);
      // 역할 · 담당이 없는 사용자는 빈 목록
      const none = await addUser(pg.db, { id: 'one-shot-none' });
      expect((await api.me((await api.login(none, PW)).cookie!)).body).toMatchObject({ id: none, roles: [], systems: [] });
      // 다른 사용자의 Actor를 만드는 공개 함수도 같은 방식(한 문장)
      const actor = await api.dbHits(() => api.sessions.actorOf(id));
      expect(actor.hits).toBe(1);
      expect(actor.result).toMatchObject({ id, status: 'active', pwTemp: false });
      expect([...actor.result.roles].sort()).toEqual(['da', 'owner']);
      expect([...actor.result.systems].sort()).toEqual(['SYS-A', 'SYS-B']);
      await expect(api.sessions.actorOf('no-such-user')).rejects.toThrow('user not found');
    });
  });

  describe('임시 비밀번호 기한은 소비하는 트랜잭션 안에서 다시 확인한다 (TP104-03)', () => {
    /** 거절된 뒤: 비밀번호 · 임시 표시 · rev · 세션이 그대로이고 감사 · 알림도 없다 */
    const expectUntouched = async (id: string, c: string) => {
      const u = await userRow(pg.db, id);
      expect(u).toMatchObject({ pwTemp: true, sessRev: 0 });
      expect(await verify(u.pwHash!, PW)).toBe(true);
      expect(await sessionCount(pg.db, id)).toBe(1);
      expect((await api.me(c)).body).toMatchObject({ id, pwChangeRequired: true }); // 변경 전용 세션은 그대로
      expect(await auditActs(id)).not.toContain('비밀번호 변경');
      await settle();
      expect(ear.of(id)).toEqual([]);
    };
    /** 컨트롤러의 기한 확인을 지난 뒤(해싱 뒤) 소비 트랜잭션을 열기 직전에 기한을 바꾼다 = 그 사이 24시간이 찼다 */
    const changeAfterCheck = async (id: string, deadline: Date | null) => {
      const c = (await api.login(id, PW)).cookie!;
      const hook = api.interleave('before', /^begin/i, () => setUser(id, { pwTempUntil: deadline }));
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      expect(hook.fired).toBe(true);
      return { c, r };
    };

    it('[ARCH-13.6][R-05] 기한 확인 뒤 · 소비 전에 임시 비밀번호 기한이 지나면 바꾸지 못한다 — 401 · 비밀번호와 세션은 그대로', async () => {
      const id = await addUser(pg.db, { id: 'tmp-gone', temp: true });
      const { c, r } = await changeAfterCheck(id, new Date(Date.now() - 1000));
      expect(r.status).toBe(401);
      expect(r.body).toEqual(TEMP_EXPIRED);
      expect(r.cookie).toBeNull();
      await expectUntouched(id, c);
    });

    it('[ARCH-13.6][R-05] 기한 확인 뒤 · 소비 전에 기한이 없어져도(NULL) 바꾸지 못한다 — 401 · 비밀번호와 세션은 그대로', async () => {
      const id = await addUser(pg.db, { id: 'tmp-void', temp: true });
      const { c, r } = await changeAfterCheck(id, null);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(TEMP_EXPIRED);
      expect(r.cookie).toBeNull();
      await expectUntouched(id, c);
    });

    it('[ARCH-13.6][R-05] 기한이 없는(NULL) 임시 비밀번호는 소비하지 못하고, 그것으로 로그인도 되지 않는다', async () => {
      const id = await addUser(pg.db, { id: 'tmp-null', temp: true });
      const c = (await api.login(id, PW)).cookie!;
      await setUser(id, { pwTempUntil: null }); // 임시 표시는 있는데 기한이 비어 있다
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      expect(r.status).toBe(401);
      expect(r.body).toEqual(TEMP_EXPIRED);
      await expectUntouched(id, c);
      const again = await api.login(id, PW); // 기한 없는 임시 비밀번호는 지난 것으로 본다(24시간 규칙)
      expect(again.status).toBe(401);
      expect(again.body).toEqual(TEMP_EXPIRED);
      expect(again.cookie).toBeNull();
      expect(await sessionCount(pg.db, id)).toBe(1);
    });

    it('[ARCH-13.6][R-05] 소비 문장이 기한을 직접 본다 — 검증한 때의 행(snap)은 유효했어도 지금 지났거나 없으면 거절하고 아무것도 바꾸지 않는다', async () => {
      for (const [n, deadline] of [[1, new Date(Date.now() - 1000)], [2, null]] as const) {
        const id = await addUser(pg.db, { id: `tmp-svc${n}`, temp: true });
        const snap = await userRow(pg.db, id); // 기한이 남아 있던 때 비밀번호를 검증한 행
        await setUser(id, { pwTempUntil: deadline });
        const r = await pg.db.transaction((tx) => api.sessions.changePassword(tx, snap, 'user-chosen-hash', {}));
        expect(r).toEqual({ refused: 'temp-expired' });
        expect(await userRow(pg.db, id)).toMatchObject({ pwHash: snap.pwHash, pwTemp: true, pwTempUntil: deadline, sessRev: 0 });
        expect(await sessionCount(pg.db, id)).toBe(0);
      }
      // 기한 안이면 소비된다 — 임시 표시 · 기한이 지워지고 rev가 한 번 오른다
      const live = await addUser(pg.db, { id: 'tmp-svc3', temp: true, tempUntil: new Date(Date.now() + 60_000) });
      const done = await pg.db.transaction(async (tx) => api.sessions.changePassword(tx, await userRow(pg.db, live), 'user-chosen-hash', {}));
      expect(done).toEqual({ token: expect.any(String) });
      expect(await userRow(pg.db, live)).toMatchObject({ pwHash: 'user-chosen-hash', pwTemp: false, pwTempUntil: null, sessRev: 1 });
      // 임시가 아닌 비밀번호는 기한과 상관없이 바꾼다(기한 열은 비어 있다)
      const plain = await addUser(pg.db, { id: 'tmp-svc4' });
      const same = await pg.db.transaction(async (tx) => api.sessions.changePassword(tx, await userRow(pg.db, plain), 'user-chosen-hash', {}));
      expect(same).toEqual({ token: expect.any(String) });
      expect(await userRow(pg.db, plain)).toMatchObject({ pwHash: 'user-chosen-hash', pwTemp: false, sessRev: 1 });
    });
  });

  describe('상태 기반 회수는 사용자 행을 잠근 뒤에도 회수 조건일 때만 한다 (TP104-04)', () => {
    it('[ARCH-13.6] 중지를 본 뒤 재활성화 + 새 로그인이 끼어들면 늦은 회수가 새 세션을 지우지 않는다', async () => {
      const id = await addUser(pg.db, { id: 'back-active' });
      const c1 = (await api.login(id, PW)).cookie!;
      await setUser(id, { status: 'stopped' }); // 회수 없이 상태만 바뀐 경우(방어 경로)
      let c2 = '';
      const hook = api.interleave('before', /^begin/i, async () => {
        await setUser(id, { status: 'active' }); // 관리자가 다시 사용 중으로
        c2 = (await api.login(id, PW)).cookie!; // 본인이 새로 로그인
      });
      const r = await api.me(c1); // 이 요청은 ‘중지’를 봤다
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(SESSION_REVOKED);
      expect((await api.me(c2)).status).toBe(200); // 새 세션은 살아 있다
      expect((await userRow(pg.db, id)).sessRev).toBe(0); // 회수(증가)가 없었다
      expect((await api.me(c1)).status).toBe(401); // 중지 상태에서 쓰인 옛 세션만 끝났다
      expect(await sessionCount(pg.db, id)).toBe(1);
      await settle();
      expect(ear.of(id)).toEqual([]); // 알림도 없다
    });

    it('[ARCH-13.6] 기한 지남을 본 뒤 기한 연장 + 새 로그인이 끼어들면 늦은 회수가 새 세션을 지우지 않는다', async () => {
      const id = await addUser(pg.db, { id: 'extended', until: todayStr() });
      const c1 = (await api.login(id, PW)).cookie!;
      await setUser(id, { until: '2020-01-31' });
      let c2 = '';
      const hook = api.interleave('before', /^begin/i, async () => {
        await setUser(id, { until: '2999-12-31' }); // 사업 담당자가 기한을 연장
        c2 = (await api.login(id, PW)).cookie!;
      });
      const r = await api.me(c1); // 이 요청은 ‘기한 지남’을 봤다
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(401);
      expect((await api.me(c2)).status).toBe(200);
      expect((await userRow(pg.db, id)).sessRev).toBe(0);
      expect(await sessionCount(pg.db, id)).toBe(1);
      await settle();
      expect(ear.of(id)).toEqual([]);
    });

    it('[ARCH-13.6] 중지를 본 뒤 다른 회수가 먼저 커밋되면 한 번 더 올리지 않는다 — 본 rev가 그대로일 때만 회수한다', async () => {
      const id = await addUser(pg.db, { id: 'twice' });
      const c1 = (await api.login(id, PW)).cookie!;
      await setUser(id, { status: 'stopped' });
      const hook = api.interleave('before', /^begin/i, async () => { await api.sessions.revokeAll(id); }); // 관리자의 회수가 먼저 커밋된다
      expect((await api.me(c1)).status).toBe(401);
      expect(hook.fired).toBe(true);
      expect((await userRow(pg.db, id)).sessRev).toBe(1); // 2가 아니다
      expect(await sessionCount(pg.db, id)).toBe(0);
      await settle();
      expect(ear.of(id)).toEqual([{ userId: id, rev: 1 }]); // 알림도 한 번
    });

    it('[ARCH-13.6] 끼어든 것이 없으면 그대로 회수한다 — 중지 · 기한 지남 모두 한 번 오르고 전파된다', async () => {
      const stopped = await addUser(pg.db, { id: 'still-stopped' }), expired = await addUser(pg.db, { id: 'still-expired', until: todayStr() });
      const cs = (await api.login(stopped, PW)).cookie!, ce = (await api.login(expired, PW)).cookie!;
      await api.login(stopped, PW); // 다른 기기의 세션
      await setUser(stopped, { status: 'stopped' });
      await setUser(expired, { until: '2020-01-31' });
      for (const [id, c] of [[stopped, cs], [expired, ce]] as const) {
        expect((await api.me(c)).status).toBe(401);
        expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
        expect((await userRow(pg.db, id)).sessRev).toBe(1);
        expect(await sessionCount(pg.db, id)).toBe(0);
      }
    });

    it('[ARCH-13.6] 주기 훑기가 두 프로세스에서 겹쳐도 한 번만 오르고 알림도 한 번이다(본 rev 조건)', async () => {
      const id = await addUser(pg.db, { id: 'sw-both' });
      await api.login(id, PW); await api.login(id, PW);
      await setUser(id, { status: 'stopped' });
      // 두 훑기가 같은 사용자 행 앞에서 만나도록 그 행을 잠가 둔다
      const holder = await pg.pool.connect();
      let swept: string[][];
      try {
        await holder.query('begin');
        await holder.query('select 1 from iam.users where id = $1 for update', [id]);
        const both = [api.sessions.revokeExpired(), api.sessions.revokeExpired()];
        const waiting = async () => (await pg.pool.query<{ n: number }>("select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock'")).rows[0]!.n;
        await until(async () => (await waiting()) >= 2, '두 훑기가 사용자 행 잠금 앞에서 대기');
        await holder.query('commit');
        swept = await Promise.all(both);
      } finally {
        await holder.query('rollback').catch(() => {});
        holder.release();
      }
      expect(swept.flat().filter((x) => x === id)).toEqual([id]); // 한쪽만 회수했다
      expect((await userRow(pg.db, id)).sessRev).toBe(1);
      expect(await sessionCount(pg.db, id)).toBe(0);
      await settle();
      expect(ear.of(id)).toEqual([{ userId: id, rev: 1 }]);
    });

    it('[ARCH-13.6] 주기 훑기도 같은 경로 — 훑는 도중 재활성화 + 새 로그인이 끼어들면 회수하지 않는다', async () => {
      const id = await addUser(pg.db, { id: 'sw-back' });
      await api.login(id, PW);
      await setUser(id, { status: 'stopped' });
      let c2 = '';
      const hook = api.interleave('before', /^begin/i, async () => {
        await setUser(id, { status: 'active' });
        c2 = (await api.login(id, PW)).cookie!;
      });
      const swept = await api.sessions.revokeExpired();
      expect(hook.fired).toBe(true);
      expect(swept).not.toContain(id);
      expect((await api.me(c2)).status).toBe(200);
      expect((await userRow(pg.db, id)).sessRev).toBe(0);
      expect(await sessionCount(pg.db, id)).toBe(2); // 훑기는 아무 세션도 지우지 않았다
      await settle();
      expect(ear.of(id)).toEqual([]);
    });
  });
});
