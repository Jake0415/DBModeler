import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { and, eq, ne } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { PW, addUser, appUrl, startApi, until, userRow, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-05 통합 — 마지막 Admin · 권한 바뀜 · 첫 기관 담당자의 경합(14:104 — 확정 트랜잭션 안에서 다시 검사).
// 사용자 관리 쓰기는 트랜잭션 수준 advisory 잠금(상수 키)으로 줄을 선 뒤 사용 중 Admin · 기관 담당자를 다시 세고 실행자를 다시 읽는다.
// 1) 끼어들기(interleave)로 ‘잠금 직전에 다른 요청이 커밋’하는 순서를 시점에 기대지 않고 만든다.
// 2) 실제 동시 요청(API 인스턴스 둘 = 프로세스 둘)으로 여러 번 — 정확히 하나만 성공하고 사용 중 Admin ≥ 1.
// 이 파일의 DB에는 Admin이 ra · rb 둘뿐이다(마지막 Admin 판정이 DB 전체를 센다).

const USERS = '/api/v1/users';
const U = schema.users, UR = schema.userRoles, US = schema.userSystems;
const STALE = { code: 'FORBIDDEN_STALE_PERMISSION', message: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요' };

describe('통합: 마지막 Admin · 권한 바뀜 경합(T-P1-05)', () => {
  let pg: TestPg;
  let api: TestApi;
  let api2: TestApi;
  let ca = '', cb = '';

  async function mk(id: string, roles: Role[]) {
    await addUser(pg.db, { id, roles });
    await pg.db.update(U).set({ company: '시험회사', org: '시험팀', phone: '010-0000-0000' }).where(eq(U.id, id));
    await pg.db.insert(US).values({ userId: id, systemCode: '전체' });
  }
  const setRoles = async (id: string, roles: Role[]) => {
    await pg.db.delete(UR).where(eq(UR.userId, id));
    for (const role of roles) await pg.db.insert(UR).values({ userId: id, role });
    await pg.db.update(U).set({ status: 'active' }).where(eq(U.id, id));
  };
  const login = async (a: TestApi, id: string) => {
    const r = await a.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    return r.cookie!;
  };
  /** 사용 중(중지 아님) Admin — 마지막 Admin 판정과 같은 기준 */
  const activeAdmins = async () =>
    (await pg.db.select({ id: U.id }).from(U).innerJoin(UR, eq(UR.userId, U.id)).where(and(eq(UR.role, 'admin'), ne(U.status, 'stopped')))).map((r) => r.id).sort();
  const demote = (a: TestApi, cookie: string, target: string) => a.call('PATCH', `${USERS}/${target}`, { cookie, body: { roles: [], viewOnly: true } });
  const stop = (a: TestApi, cookie: string, target: string) => a.call('POST', `${USERS}/${target}/stop`, { cookie, body: { why: '시험' } });
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;
  /**
   * 진 쪽 — 마지막 Admin 409 또는 권한 바뀜 403(어느 쪽이 먼저 잠그는지에 따라). 진 요청의 가드가 이긴 쪽 커밋 뒤에 돌면
   * 그 세션은 이미 회수돼 401이다(설계 §13.6 — 회수 즉시 전파) — 그것도 아무것도 바꾸지 않은 거절이다.
   */
  const lost = (r: Reply) => (r.status === 409 && reason(r) === 'last_admin') || (r.status === 403 && r.body.code === 'FORBIDDEN_STALE_PERMISSION') || r.status === 401;

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    api2 = await startApi(appUrl(pg));
    await mk('ra', ['admin']);
    await mk('rb', ['admin']);
    await mk('rc', ['modeler']);
  });
  afterAll(async () => { await api2?.close(); await api?.close(); await pg?.stop(); });

  beforeEach(async () => {
    await setRoles('ra', ['admin']);
    await setRoles('rb', ['admin']);
    ca = await login(api, 'ra');
    cb = await login(api2, 'rb');
    expect(await activeAdmins()).toEqual(['ra', 'rb']);
  });

  it('잠금 직전에 상대가 나를 Admin에서 뺐다 → 내가 상대를 빼는 요청은 403 FORBIDDEN_STALE_PERMISSION(대상을 세기 전에 실행자 재검사 — TP105-01) — 사용 중 Admin 1명 남음', async () => {
    const hook = api.interleave('before', /pg_advisory_xact_lock/, async () => {
      const other = await demote(api2, cb, 'ra');
      expect(other.status).toBe(200);
    });
    const mine = await demote(api, ca, 'rb');
    expect(hook.fired).toBe(true);
    expect(mine.status).toBe(403);
    expect(mine.body).toEqual(STALE);
    expect(await activeAdmins()).toEqual(['rb']);
  });

  it('내가 사용 중 Admin을 센 직후 상대 요청이 들어와도 잠금에서 기다렸다가 실행자부터 다시 읽는다 — 하나만 200(상대 403 STALE), 사용 중 Admin 1명', async () => {
    // 잠금이 없으면 상대도 Admin 둘을 세고 커밋해 둘 다 200 · Admin 0명이 된다(advisory 잠금을 빼고 돌려 RED 확인)
    const waiting = async () => Number((await pg.pool.query(`select count(*)::int as n from pg_locks where locktype = 'advisory' and not granted`)).rows[0].n);
    let other: Promise<Reply> | null = null;
    const hook = api.interleave('after', /inner join "iam"\."user_roles"/, async () => {
      let done = false;
      other = demote(api2, cb, 'ra');
      other.then(() => { done = true; }, () => { done = true; });
      await until(async () => done || (await waiting()) > 0, '상대 요청이 잠금을 기다리거나 끝남', 10_000);
    });
    const mine = await demote(api, ca, 'rb');
    const theirs = await other!;
    expect(hook.fired).toBe(true);
    expect([mine.status, theirs.status]).toEqual([200, 403]);
    expect(theirs.body).toEqual(STALE); // 잠금을 얻은 뒤 다시 읽은 상대는 더 이상 Admin이 아니다(TP105-01 — 대상 판정보다 먼저)
    expect(await activeAdmins()).toEqual(['ra']);
  });

  it('잠금 직전에 상대가 나를 중지했다 → 내가 상대를 중지하는 요청은 403 FORBIDDEN_STALE_PERMISSION(TP105-01)', async () => {
    api.interleave('before', /pg_advisory_xact_lock/, async () => { expect((await stop(api2, cb, 'ra')).status).toBe(200); });
    const mine = await stop(api, ca, 'rb');
    expect(mine.body).toEqual(STALE);
    expect(await activeAdmins()).toEqual(['rb']);
    expect((await userRow(pg.db, 'rb')).status).toBe('active');
  });

  it('잠금 직전에 내 Admin 역할이 빠졌다 → Admin이 아닌 대상을 바꾸는 요청도 403 FORBIDDEN_STALE_PERMISSION — 대상은 그대로', async () => {
    api.interleave('before', /pg_advisory_xact_lock/, async () => { expect((await demote(api2, cb, 'ra')).status).toBe(200); });
    const mine = await api.call('PATCH', `${USERS}/rc`, { cookie: ca, body: { phone: '02-999-9999' } });
    expect(mine.status).toBe(403);
    expect(mine.body).toEqual(STALE);
    expect((await userRow(pg.db, 'rc')).phone).toBe('010-0000-0000');
  });

  it('마지막 Admin 둘이 서로를 동시에 낮춘다(프로세스 둘) — 매번 정확히 하나만 200, 하나는 409(또는 403 STALE), 끝난 뒤 사용 중 Admin ≥ 1', async () => {
    for (let round = 0; round < 6; round++) {
      if (round > 0) {
        await setRoles('ra', ['admin']);
        await setRoles('rb', ['admin']);
        ca = await login(api, 'ra');
        cb = await login(api2, 'rb');
      }
      const act = round % 2 === 0 ? demote : stop;
      const [x, y] = await Promise.all([act(api, ca, 'rb'), act(api2, cb, 'ra')]);
      const ok = [x, y].filter((r) => r.status === 200);
      expect(ok, `round ${round}: ${x.status}/${y.status}`).toHaveLength(1);
      expect([x, y].filter(lost), `round ${round}: ${JSON.stringify([x.body, y.body])}`).toHaveLength(1);
      expect((await activeAdmins()).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('[D-017][N-01] 첫 기관 담당자 동시 지정 — 두 Admin이 서로 다른 사람을 동시에 기관 담당자로 등록하면 하나만 바로(boot), 다른 하나는 확인 요청(T-P4-102)', async () => {
    const body = (id: string) => ({ id, company: '한국데이터', org: '데이터팀', name: `기관 ${id}`, phone: '010-1234-5678', mail: `${id}@example.co.kr`, roles: ['owner'], systems: ['전체'] });
    const [x, y] = await Promise.all([api.call('POST', USERS, { cookie: ca, body: body('own.x') }), api2.call('POST', USERS, { cookie: cb, body: body('own.y') })]);
    // 하나는 첫 기관 담당자(boot). 다른 하나는 확인 요청이어야 하지만 막 등록한 기관 담당자는 임시 비밀번호라 확인할 수 없어 409 no_confirmer(아무것도 저장 안 함)
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(reason(x.status === 409 ? x : y)).toBe('no_confirmer');
    expect((x.status === 201 ? x : y).body.adminRequest).toBeNull();
    const owners = await pg.db.select({ id: UR.userId }).from(UR).where(eq(UR.role, 'owner'));
    expect(owners).toHaveLength(1);
  });
});
