import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { apiError } from '@neodb/domain';
import { PW, addUser, appUrl, sessionCount, startApi, userRow, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-F138 — 로그인 실패 횟수의 원자적 증가(F-111) · 읽은 상태 · 비밀번호 버전 조건(TP105-06, D-009) · 잠금 경쟁(판정 ⑤)
describe('통합: 로그인 실패 기록 — 원자적 증가와 끼어드는 관리 작업', () => {
  let pg: TestPg;
  let api: TestApi;
  /** 관리 작업은 다른 프로세스에서 — 끼어들기 걸어 둔 인스턴스의 풀을 쓰지 않는다 */
  let admin: TestApi;
  let adminCookie: string;
  const WRONG = 'Wrong!pass1';
  const acts = async (id: string) => (await pg.db.select({ act: schema.auditEvents.act }).from(schema.auditEvents).where(eq(schema.auditEvents.actorId, id))).map((r) => r.act);

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    admin = await startApi(appUrl(pg));
    await addUser(pg.db, { id: 'race-admin', roles: ['admin'] });
    adminCookie = (await admin.login('race-admin', PW)).cookie!;
  });
  afterAll(async () => { await admin?.close(); await api?.close(); await pg?.stop(); });

  it('[F-111] 틀린 비밀번호 20개를 동시에 — fails는 정확히 20 · 잠김 · 이어서 맞는 비밀번호는 AUTH_ACCOUNT_LOCKED', async () => {
    const id = await addUser(pg.db, { id: 'race-20' });
    const rs = await Promise.all(Array.from({ length: 20 }, () => api.login(id, WRONG)));
    const u = await userRow(pg.db, id);
    expect(u.fails).toBe(20);
    expect(u.status).toBe('locked');
    expect(u.lockUntil!.getTime()).toBeGreaterThan(Date.now() + 9 * 60 * 1000);
    for (const r of rs) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    }
    const a = await acts(id);
    expect(a).toHaveLength(20);
    expect(a.filter((x) => x === '로그인 실패')).toHaveLength(4); // 1 ~ 4번째만 ‘실패’, 5번째부터는 잠김(잠금 연장)
    const ok = await api.login(id, PW);
    expect(ok.status).toBe(401);
    expect(ok.body).toEqual(apiError('AUTH_ACCOUNT_LOCKED', { minutes: 10 }, { detail: { minutes: 10 } }));
    expect(await sessionCount(pg.db, id)).toBe(0);
  });

  it('[F-111] 맞는 비밀번호 1 + 틀린 비밀번호 4를 동시에(fails 4에서) — 잠긴 뒤에 만들어진 세션이 없다(20번 반복)', async () => {
    for (let round = 0; round < 20; round++) {
      const id = await addUser(pg.db, { id: `race-mix-${round}` });
      await pg.db.update(schema.users).set({ fails: 4 }).where(eq(schema.users.id, id));
      const rs = await Promise.all([api.login(id, PW), ...Array.from({ length: 4 }, () => api.login(id, WRONG))]);
      const u = await userRow(pg.db, id);
      const sessions = await sessionCount(pg.db, id);
      if (u.status === 'locked') {
        expect(sessions, `round ${round}: 잠겼는데 세션이 있다`).toBe(0);
        expect(rs[0]!.body).toEqual(apiError('AUTH_ACCOUNT_LOCKED', { minutes: 10 }, { detail: { minutes: 10 } }));
      } else {
        // 맞는 비밀번호가 먼저 이겼다 — 초기화된 뒤의 실패만 남고(최대 4) 잠기지 않는다
        expect(rs[0]!.status).toBe(200);
        expect(sessions).toBe(1);
        expect(u.fails).toBeLessThanOrEqual(4);
      }
    }
  });

  it('[F-479] DB 시계가 API보다 앞서도 남은 분은 잠금 시간(10분)을 넘지 않는다 — lock_until은 DB 시계 · 남은 분은 API 시계', async () => {
    const id = await addUser(pg.db, { id: 'race-skew', status: 'locked' });
    // DB 시계가 5초 앞선 경우와 같은 값 — 방금 잠긴 행의 lock_until이 API 시계로는 10분 5초 뒤
    await pg.db.update(schema.users).set({ fails: 5, lockUntil: new Date(Date.now() + 10 * 60 * 1000 + 5000) }).where(eq(schema.users.id, id));
    const r = await api.login(id, PW);
    expect(r.status).toBe(401);
    expect(r.body).toEqual(apiError('AUTH_ACCOUNT_LOCKED', { minutes: 10 }, { detail: { minutes: 10 } }));
    expect(await sessionCount(pg.db, id)).toBe(0);
  });

  it('[TP105-06] 실패 요청이 행을 읽은 뒤 비밀번호 초기화가 먼저 커밋되면 — 0행 갱신 · 실패 감사 없음 · 응답은 그대로 401', async () => {
    const id = await addUser(pg.db, { id: 'race-reset' });
    await pg.db.update(schema.users).set({ fails: 4 }).where(eq(schema.users.id, id));
    const hook = api.interleave('after', /from "[a-z]+"."users"/, async () => {
      const r = await admin.call('POST', `/api/v1/users/${id}/password-reset`, { cookie: adminCookie });
      expect(r.status).toBe(200);
    });
    const r = await api.login(id, WRONG);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.status).toBe(401);
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 0, status: 'active', lockUntil: null, pwTemp: true });
    expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(await acts(id)).not.toContain('로그인 실패');
    expect(await acts(id)).not.toContain('계정 잠김');
  });

  it('[TP105-06] 잠긴 계정에 틀린 요청이 행을 읽은 뒤 잠금 해제가 먼저 커밋되면 — 다시 잠그지 않는다 · 감사 없음 · 401', async () => {
    const id = await addUser(pg.db, { id: 'race-unlock', status: 'locked' });
    await pg.db.update(schema.users).set({ fails: 5, lockUntil: new Date(Date.now() + 10 * 60 * 1000) }).where(eq(schema.users.id, id));
    const hook = api.interleave('after', /from "[a-z]+"."users"/, async () => {
      const r = await admin.call('POST', `/api/v1/users/${id}/unlock`, { cookie: adminCookie });
      expect(r.status).toBe(200);
    });
    const r = await api.login(id, WRONG);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.status).toBe(401);
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 0, status: 'active', lockUntil: null });
    expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(await acts(id)).not.toContain('계정 잠김');
    expect(await acts(id)).not.toContain('로그인 실패');
    expect((await api.login(id, PW)).status).toBe(200);
  });

  it('[TP105-06] 실패 요청이 행을 읽은 뒤 사용 중지가 먼저 커밋되면 — 세지 않는다 · 감사 없음 · 401', async () => {
    const id = await addUser(pg.db, { id: 'race-stop' });
    const hook = api.interleave('after', /from "[a-z]+"."users"/, async () => {
      const r = await admin.call('POST', `/api/v1/users/${id}/stop`, { cookie: adminCookie, body: { why: '퇴사' } });
      expect(r.status).toBe(200);
    });
    const r = await api.login(id, WRONG);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 0, status: 'stopped' });
    expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(await acts(id)).not.toContain('로그인 실패');
  });

  it('[판정 ⑤] 맞는 비밀번호를 검증한 뒤 그 사이 잠기면 세션을 주지 않고 AUTH_ACCOUNT_LOCKED — 잠금을 풀지 않는다', async () => {
    const id = await addUser(pg.db, { id: 'race-lock-mid' });
    await pg.db.update(schema.users).set({ fails: 4 }).where(eq(schema.users.id, id));
    // 맞는 비밀번호 요청이 행을 읽은 직후, 다른 요청의 다섯 번째 실패가 커밋된다
    const hook = api.interleave('after', /from "[a-z]+"."users"/, async () => { expect((await admin.login(id, WRONG)).status).toBe(401); });
    const r = await api.login(id, PW);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.status).toBe(401);
    expect(r.body).toEqual(apiError('AUTH_ACCOUNT_LOCKED', { minutes: 10 }, { detail: { minutes: 10 } }));
    expect(r.cookie).toBeNull();
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 5, status: 'locked' });
    expect(await sessionCount(pg.db, id)).toBe(0);
  });

  it('[TPF138-04] 실패 요청이 행을 읽은 뒤 중지 → 다시 사용이 먼저 커밋되면(상태 · 횟수가 읽은 값으로 돌아옴) — 0행 · 감사 없음 · 401', async () => {
    const id = await addUser(pg.db, { id: 'race-stop-resume' });
    await pg.db.update(schema.users).set({ fails: 2 }).where(eq(schema.users.id, id));
    const hook = api.interleave('after', /from "[a-z]+"."users"/, async () => {
      expect((await admin.call('POST', `/api/v1/users/${id}/stop`, { cookie: adminCookie, body: { why: '확인' } })).status).toBe(200);
      expect((await admin.call('POST', `/api/v1/users/${id}/resume`, { cookie: adminCookie })).status).toBe(200);
      await pg.db.update(schema.users).set({ fails: 2 }).where(eq(schema.users.id, id)); // 다시 사용 뒤 새 실패 둘(읽은 값과 같은 상태 · 횟수)
    });
    const r = await api.login(id, WRONG);
    hook.off();
    expect(hook.fired).toBe(true);
    expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 2, status: 'active' });
    expect(await acts(id)).not.toContain('로그인 실패');
  });

  it('[TPF138-02] 실패 감사 저장이 실패하면 실패 횟수 · 잠금도 함께 롤백된다 — 감사 없는 잠금 변경이 남지 않는다(§13.5 · §13.6)', async () => {
    const id = await addUser(pg.db, { id: 'race-auditfail' });
    await pg.db.update(schema.users).set({ fails: 4 }).where(eq(schema.users.id, id));
    // 시험용 트리거는 소유 계정으로 — 이 사용자의 감사 INSERT만 터진다
    await pg.owner.pool.query(`
      create function audit.it_fail_login() returns trigger language plpgsql as $$
      begin
        if new.actor_id = 'race-auditfail' then raise exception '감사 쓰기 실패(시험)'; end if;
        return new;
      end $$;
      create trigger it_fail_login before insert on audit.events for each row execute function audit.it_fail_login();`);
    try {
      const r = await api.login(id, WRONG);
      expect(r.status).toBe(500);
      expect(r.body).toEqual({ ...apiError('SERVER_INTERNAL'), requestId: r.headers['x-request-id'] }); // 5xx 본문의 요청 ID(T-P1-16f)
      expect(await userRow(pg.db, id)).toMatchObject({ fails: 4, status: 'active', lockUntil: null });
      expect(await acts(id)).toEqual([]);
    } finally {
      await pg.owner.pool.query('drop trigger it_fail_login on audit.events; drop function audit.it_fail_login();');
    }
    // 감사가 되살아나면 같은 실패가 그대로 기록된다(다섯 번째 → 잠김 + 감사 하나)
    expect((await api.login(id, WRONG)).status).toBe(401);
    expect(await userRow(pg.db, id)).toMatchObject({ fails: 5, status: 'locked' });
    expect(await acts(id)).toEqual(['계정 잠김']);
  });
});
