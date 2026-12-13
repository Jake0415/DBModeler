import { inspect } from 'node:util';
import type { LoggerService } from '@nestjs/common';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { apiError, type Role } from '@neodb/domain';
import { todayStr } from '../../src/auth/session.service.js';
import { USER_ACTS } from '../../src/iam/user-rules.js';
import { IAM_USERS_LOCK_KEY } from '../../src/iam/users.service.js';
import { PW, STALE_SESSION, addUser, appUrl, startApi, until, userRow, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-05 수정 1 통합 — 리뷰 1의 막는 지적(TP105-01 ~ 04).
// 01 잠금을 얻은 뒤 실행자를 DB에서 다시 읽어 권한 · 상태 · 세션 rev · 임시 비밀번호를 확인한다(대상 판정 · 무변경 응답보다 먼저).
// 02 로그인 실패의 잠김 기록이 그사이 커밋된 사용 중지를 덮어쓰지 않는다.
// 03 비밀번호 저장 쿼리가 (유일 제약 말고 다른 이유로) 실패해도 로그 · 응답에 해시 · 임시 비밀번호가 없다.
// 04 첫 기관 담당자 예외는 변경 뒤 대상이 사용 중 기관 담당자로 세어질 때만.
// 끼어들기(interleave)로 ‘잠금 직전에 다른 요청이 커밋’하는 순서를 시점에 기대지 않고 만든다(iam.users.race.test.ts와 같은 방식).

/** 해시 함수는 그대로 쓰고 넣은 값 · 나온 해시만 적어 둔다 — 로그 · 응답에 그 문자열이 없는지 보려고(동작은 바꾸지 않는다) */
const seen = vi.hoisted(() => ({ hashes: [] as Array<{ pw: string; hash: string }> }));
vi.mock('@node-rs/argon2', async (orig) => {
  const real = await orig<typeof import('@node-rs/argon2')>();
  return {
    ...real,
    hash: async (pw: string | Uint8Array, o?: Parameters<typeof real.hash>[1]) => {
      const h = await real.hash(pw, o);
      seen.hashes.push({ pw: String(pw), hash: h });
      return h;
    },
  };
});

const USERS = '/api/v1/users';
const U = schema.users, UR = schema.userRoles, US = schema.userSystems, AE = schema.auditEvents;
const STALE = { code: 'FORBIDDEN_STALE_PERMISSION', message: '권한이 바뀌었습니다 — 새로고침한 뒤 다시 하세요' };
const DAY = 86_400_000;

describe('통합: 사용자 관리 수정 1 — 잠금 뒤 재검사 · 로그인 실패와 중지 · 저장 오류 정제 · 첫 기관 담당자(T-P1-05)', () => {
  let pg: TestPg;
  let api: TestApi;
  let api2: TestApi;
  let ca = '', cb = '';
  const logs: string[] = [];

  async function mk(id: string, roles: Role[], o: Partial<typeof U.$inferInsert> = {}) {
    await addUser(pg.db, { id, roles });
    await pg.db.update(U).set({ company: '시험회사', org: '시험팀', phone: '010-0000-0000', ...o }).where(eq(U.id, id));
    await pg.db.insert(US).values({ userId: id, systemCode: roles.includes('admin') ? '전체' : 'RQMS' });
  }
  /** 역할 · 상태를 처음 값으로 */
  const reset = async (id: string, roles: Role[], o: Partial<typeof U.$inferInsert> = {}) => {
    await pg.db.delete(UR).where(eq(UR.userId, id));
    for (const role of roles) await pg.db.insert(UR).values({ userId: id, role });
    await pg.db.update(U).set({ status: 'active', fails: 0, lockUntil: null, pwTemp: false, pwTempUntil: null, ...o }).where(eq(U.id, id));
  };
  const login = async (a: TestApi, id: string) => {
    const r = await a.login(id, PW);
    expect(r.status, `${id} 로그인`).toBe(200);
    return r.cookie!;
  };
  const post = (path: string, body?: unknown, a = api, cookie = ca) => a.call('POST', `${USERS}${path}`, { cookie, body: body ?? {} });
  const patch = (id: string, body: unknown, a = api, cookie = ca) => a.call('PATCH', `${USERS}/${id}`, { cookie, body });
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;
  const rolesOf = async (id: string) => (await pg.db.select({ r: UR.role }).from(UR).where(eq(UR.userId, id))).map((x) => x.r).sort();
  const newUser = (id: string, o: Record<string, unknown> = {}) => ({
    id, company: '한국데이터', org: '데이터팀', name: `새 ${id}`, phone: '010-1234-5678', mail: `${id}@example.co.kr`, roles: ['modeler'], systems: ['RQMS'], ...o,
  });
  /** 로그에 적힌 모든 것 — 실제 로거가 찍는 것(메시지 · 스택 · cause · 붙은 속성)보다 넓게 */
  const sink: LoggerService = Object.fromEntries(
    ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'].map((k) => [k, (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === 'string' ? x : inspect(x, { depth: 10 }))).join(' ')); }]),
  ) as unknown as LoggerService;

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    api2 = await startApi(appUrl(pg));
    api.app.useLogger(sink);
    await mk('ra', ['admin']);
    await mk('rb', ['admin']);
    await mk('rc', ['modeler']);
    await mk('rs', ['modeler'], { auth: 'sso' });
    await mk('rx', ['modeler'], { status: 'stopped' });
    await mk('rp', ['modeler']);
    await mk('rq', ['modeler']);
    await mk('ry', ['modeler'], { kind: 'out' });
  });
  afterAll(async () => { await api2?.close(); await api?.close(); await pg?.stop(); });

  beforeEach(async () => {
    await reset('ra', ['admin']);
    await reset('rb', ['admin']);
    await reset('rc', ['modeler'], { phone: '010-0000-0000' });
    await reset('rx', ['modeler'], { status: 'stopped' });
    await pg.db.delete(UR).where(eq(UR.role, 'owner')); // 사용 중 기관 담당자 0명에서 시작
    ca = await login(api, 'ra');
    cb = await login(api2, 'rb');
  });

  describe('TP105-01 잠금을 얻은 뒤 실행자 재검사 — 권한 · 상태 · 세션 rev · 임시 비밀번호', () => {
    /** 잠금을 기다리는 동안(잠금 문장 바로 앞에) 커밋되는 일 */
    const EVENTS = {
      /** 다른 Admin이 내 Admin 역할을 뺐다(역할 빼기 = 같은 tx에서 내 세션 회수) */
      role: async () => { expect((await patch('ra', { roles: [], viewOnly: true }, api2, cb)).status).toBe(200); },
      /** 내 세션이 회수됐다(역할은 그대로 — 다른 기기에서 비밀번호 변경 · 전체 로그아웃과 같은 길) */
      session: async () => { await api2.sessions.revokeAll('ra'); },
      /** 누군가 내 ID로 비밀번호를 5번 틀려 잠겼다(세션 rev는 그대로) */
      locked: async () => { for (let i = 0; i < 5; i++) expect((await api2.login('ra', 'Wrong!pass9')).status).toBe(401); },
      /** 내 계정이 임시 비밀번호(변경 전용) 상태가 됐다 — rev는 그대로 */
      temp: async () => { await pg.db.update(U).set({ pwTemp: true, pwTempUntil: new Date(Date.now() + DAY) }).where(eq(U.id, 'ra')); },
    } as const;
    const TARGETS = ['rc', 'rs', 'rx'];
    /** 대상 행 · 역할 전부 + 사용자 수 + 내가 남긴 사용자 관리 감사 수 — 거절이면 하나도 바뀌지 않는다 */
    const snapshot = async () => ({
      rows: await pg.db.select().from(U).where(inArray(U.id, TARGETS)).orderBy(asc(U.id)),
      roles: await pg.db.select().from(UR).where(inArray(UR.userId, TARGETS)).orderBy(asc(UR.userId), asc(UR.role)),
      users: (await pg.db.select({ id: U.id }).from(U)).length,
      myAudits: (await pg.db.select({ id: AE.id }).from(AE).where(and(eq(AE.actorId, 'ra'), inArray(AE.act, [...USER_ACTS])))).length,
    });
    const CASES: Array<{ what: string; ev: keyof typeof EVENTS; req: () => Promise<Reply>; want: 401 | 403 }> = [
      { what: '내 Admin 역할이 빠짐 → 바뀐 것 없는 수정(changed:false 대신)', ev: 'role', req: () => patch('rc', { phone: '010-0000-0000' }), want: 403 },
      { what: '내 Admin 역할이 빠짐 → SSO 계정 초기화(409 sso_account 대신)', ev: 'role', req: () => post('/rs/password-reset'), want: 403 },
      { what: '내 Admin 역할이 빠짐 → 이미 중지된 계정 중지(409 already_stopped 대신)', ev: 'role', req: () => post('/rx/stop', { why: '시험' }), want: 403 },
      { what: '내 Admin 역할이 빠짐 → 없는 사용자 수정(404 대신)', ev: 'role', req: () => patch('nobody', { phone: '010-1111-1111' }), want: 403 },
      { what: '내 세션이 회수됨 → 바뀐 것 없는 수정', ev: 'session', req: () => patch('rc', { phone: '010-0000-0000' }), want: 401 },
      { what: '내 세션이 회수됨 → 비밀번호 초기화', ev: 'session', req: () => post('/rc/password-reset'), want: 401 },
      { what: '내 세션이 회수됨 → 사용 중지', ev: 'session', req: () => post('/rc/stop', { why: '시험' }), want: 401 },
      { what: '내 세션이 회수됨 → 다시 사용', ev: 'session', req: () => post('/rx/resume'), want: 401 },
      { what: '내 세션이 회수됨 → 등록', ev: 'session', req: () => post('', newUser('new.one')), want: 401 },
      { what: '내 계정이 잠김 → 수정', ev: 'locked', req: () => patch('rc', { phone: '02-999-9999' }), want: 403 },
      { what: '내 계정이 임시 비밀번호 상태 → 수정', ev: 'temp', req: () => patch('rc', { phone: '02-999-9999' }), want: 403 },
    ];

    it.each(CASES)('[TP105-01] 잠금을 기다리는 동안 $what → $want, 아무것도 쓰지 않고 대상 정보를 주지 않는다', async ({ ev, req, want }) => {
      const before = await snapshot();
      const hook = api.interleave('before', /pg_advisory_xact_lock/, EVENTS[ev]);
      const r = await req();
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(want);
      expect(r.body).toEqual(want === 401 ? STALE_SESSION : STALE); // 본문 전체 — 대상 · changed · 임시 비밀번호가 없다
      expect(await snapshot()).toEqual(before);
    });

    it('[TP105-01] 재검사를 지나면 그대로 — 실행자 상태가 그대로인 무변경 수정은 changed:false', async () => {
      const r = await patch('rc', { phone: '010-0000-0000' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ changed: false, user: { id: 'rc' } });
    });

    it('[TP105-01] 잠금이 오래 전에 풀린(lock_until 지남) 잠김 상태는 로그인과 같게 사용 중으로 본다', async () => {
      await pg.db.update(U).set({ status: 'locked', fails: 5, lockUntil: new Date(Date.now() - 60_000) }).where(eq(U.id, 'ra'));
      expect((await patch('rc', { phone: '02-555-5555' })).status).toBe(200);
      expect((await userRow(pg.db, 'rc')).phone).toBe('02-555-5555');
    });
  });

  describe('TP105-02 로그인 실패의 잠김 기록이 사용 중지를 덮어쓰지 않는다', () => {
    it('[TP105-02] 5번째 로그인 실패가 비밀번호를 확인하는 사이 사용 중지가 커밋돼도 최종 상태는 중지 — 잠금 시각이 지나도 다시 사용 없이는 로그인되지 않는다', async () => {
      await pg.db.update(U).set({ fails: 4 }).where(eq(U.id, 'rc'));
      const hook = api.interleave('before', /^update "iam"\."users"/, async () => {
        expect((await post('/rc/stop', { why: '퇴사' }, api2, cb)).status).toBe(200);
      });
      const r = await api.login('rc', 'Wrong!pass9');
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS')); // 실패 응답은 그대로
      const row = await userRow(pg.db, 'rc');
      expect(row.status).toBe('stopped');
      // 잠금(10분)이 지났다고 쳐도 — 중지는 ‘다시 사용’으로만 풀린다
      await pg.db.update(U).set({ lockUntil: new Date(Date.now() - 60_000) }).where(eq(U.id, 'rc'));
      const again = await api.login('rc', PW);
      expect(again.status).toBe(401);
      expect(again.body).toEqual(apiError('AUTH_ACCOUNT_STOPPED'));
      expect((await userRow(pg.db, 'rc')).status).toBe('stopped');
    });

    it('[TP105-02] 겹치지 않으면 그대로 — 5번째 실패는 잠근다', async () => {
      await pg.db.update(U).set({ fails: 4 }).where(eq(U.id, 'rc'));
      expect((await api.login('rc', 'Wrong!pass9')).status).toBe(401);
      const row = await userRow(pg.db, 'rc');
      expect([row.status, row.fails]).toEqual(['locked', 5]);
      expect(row.lockUntil!.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('TP105-03 비밀번호 저장 쿼리 실패 — 로그 · 응답에 해시 · 임시 비밀번호가 없다', () => {
    /** API 쪽 저장 문장이 다른 트랜잭션을 기다리는가 */
    const apiWaits = async () => Number((await pg.pool.query(`select count(*)::int as n from pg_locks where locktype in ('transactionid', 'tuple') and not granted`)).rows[0].n) > 0;
    /**
     * 진짜 DB 오류(유일 제약 위반이 아님)를 만든다 — 막는 연결이 저장할 행을 먼저 잡고(hold), API 저장 문장이 그것을 기다리게 한 뒤
     * 막는 연결이 API가 쥔 advisory 잠금을 요청한다 = 교착. API 쪽이 먼저 기다렸으므로 API 저장 문장이 40P01(deadlock_detected)로 끝난다.
     */
    async function deadlockOn(match: RegExp, hold: string, req: () => Promise<Reply>): Promise<Reply> {
      const holder = await pg.pool.connect();
      try {
        const hook = api.interleave('before', match, async () => { await holder.query('begin'); await holder.query(hold); });
        const pending = req();
        await until(async () => hook.fired && (await apiWaits()), 'API 저장 문장이 막는 행을 기다림', 10_000);
        const lock = holder.query('select pg_advisory_xact_lock($1::bigint)', [IAM_USERS_LOCK_KEY]);
        const r = await pending;
        await lock;
        return r;
      } finally {
        await holder.query('rollback').catch(() => undefined);
        holder.release();
      }
    }
    const leakFree = (r: Reply) => {
      const last = seen.hashes.at(-1)!;
      const text = `${logs.join('\n')}\n${r.raw}`;
      expect(logs.join('\n')).toContain('40P01'); // 실패는 로그에 남는다(원인 code)
      expect(text).not.toContain(last.hash);
      expect(text).not.toContain(last.pw);
      expect(text).not.toContain('$argon2');
      expect(text).not.toContain('params:'); // DrizzleQueryError 메시지의 쿼리 값 줄
    };

    it('[TP105-03] 등록 — 사용자 저장 문장이 교착으로 실패하면 500, 로그 · 응답에 해시 · 임시 비밀번호 · 쿼리 값이 없고 사용자도 없다', async () => {
      logs.length = 0;
      seen.hashes.length = 0;
      const r = await deadlockOn(/^insert into "iam"\."users"/, `insert into iam.users (id, name, mail) values ('leak.x', '막는 행', 'leak.hold@example.test')`, () => post('', newUser('leak.x')));
      expect(r.status).toBe(500);
      expect(seen.hashes).toHaveLength(1);
      leakFree(r);
      expect(await pg.db.select({ id: U.id }).from(U).where(eq(U.id, 'leak.x'))).toEqual([]);
    });

    it('[TP105-03] 비밀번호 초기화 — 저장 문장이 교착으로 실패하면 500, 로그 · 응답에 해시 · 임시 비밀번호가 없고 비밀번호도 그대로', async () => {
      const before = await userRow(pg.db, 'rc');
      logs.length = 0;
      seen.hashes.length = 0;
      const r = await deadlockOn(/^update "iam"\."users" set .*"pw_hash"/, `select 1 from iam.users where id = 'rc' for update`, () => post('/rc/password-reset'));
      expect(r.status).toBe(500);
      expect(seen.hashes).toHaveLength(1);
      leakFree(r);
      const after = await userRow(pg.db, 'rc');
      expect([after.pwHash, after.pwTemp, after.sessRev]).toEqual([before.pwHash, before.pwTemp, before.sessRev]);
    });
  });

  describe('TP105-04 첫 기관 담당자 예외 — 변경 뒤 대상이 사용 중 기관 담당자로 세어질 때만(Q-6)', () => {
    // F-194 — 시험 데이터와 API 판정이 같은 ‘오늘’을 쓴다: API는 같은 프로세스에서 todayStr()(JS 시계)로 판정하므로,
    // 시험마다 JS 시계를 그 순간에 멈춘다 — 파일을 읽을 때 정한 날짜가 자정을 넘겨 API의 오늘과 어긋나지 않는다
    let today = '', yesterday = '';
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
      today = todayStr();
      yesterday = todayStr(new Date(Date.now() - DAY));
    });
    afterEach(() => { vi.useRealTimers(); });
    const addOwner = (id: string, extra: Record<string, unknown> = {}, a = api, cookie = ca) => patch(id, { roles: ['modeler', 'owner'], ...extra }, a, cookie);

    // T-P4-102: 예외가 아니면 기관 담당자 확인 요청 — 확인할 기관 담당자(사용 중 · 나 · 받는 사람 아님)가 없으므로 409 no_confirmer(아무것도 저장 안 함)
    it('[TP105-04][Q-6] 중지된 사람에게 기관 담당자를 주는 것은 예외가 아니다 — 409 no_confirmer, 역할 · 감사 그대로', async () => {
      const r = await addOwner('rx');
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', detail: { reason: 'no_confirmer' } });
      expect(await rolesOf('rx')).toEqual(['modeler']);
    });

    it('[TP105-04][Q-6] 사용 기한이 지난(어제) 사람에게 기관 담당자를 주는 것은 예외가 아니다 — 409', async () => {
      await pg.db.update(U).set({ until: yesterday }).where(eq(U.id, 'ry'));
      const r = await addOwner('ry');
      expect(r.status).toBe(409);
      expect(reason(r)).toBe('no_confirmer');
      expect(await rolesOf('ry')).toEqual(['modeler']);
    });

    it('[TP105-04][Q-6] 등록도 같다 — 기한이 지난 외주 기관 담당자 등록은 409, 사용자 없음', async () => {
      const r = await post('', newUser('own.past', { roles: ['owner'], kind: 'out', until: yesterday }));
      expect(r.status).toBe(409);
      expect(reason(r)).toBe('no_confirmer');
      expect(await pg.db.select({ id: U.id }).from(U).where(eq(U.id, 'own.past'))).toEqual([]);
    });

    it('[TP105-04][Q-6] 기한이 오늘인 사람은 사용 중으로 세어진다 — 첫 기관 담당자로 바로(감사 ‘첫 기관 담당자 지정’)', async () => {
      await pg.db.update(U).set({ until: today }).where(eq(U.id, 'ry'));
      const r = await addOwner('ry');
      expect(r.status).toBe(200);
      expect(await rolesOf('ry')).toEqual(['modeler', 'owner']);
      const acts = (await pg.db.select({ act: AE.act }).from(AE).where(and(eq(AE.actorId, 'ra'), eq(AE.target, `시험 ry (ry)`))).orderBy(asc(AE.id))).map((a) => a.act);
      expect(acts.slice(-2)).toEqual(['역할 변경', '첫 기관 담당자 지정']);
    });

    it('[TP105-04][Q-6] 동시 두 건 — 두 Admin이 서로 다른 사용 중인 사람을 동시에 기관 담당자로 바꾸면 바로 지정은 많아야 하나, 나머지는 확인 요청(T-P4-102)', async () => {
      const before = (await pg.db.select({ id: UR.userId }).from(UR).where(eq(UR.role, 'owner'))).map((r) => r.id);
      const [x, y] = await Promise.all([addOwner('rp'), addOwner('rq', {}, api2, cb)]);
      expect([x.status, y.status]).toEqual([200, 200]);
      const direct = [x, y].filter((r) => r.body.adminRequest === null);
      expect(direct.length).toBeLessThanOrEqual(before.length === 0 ? 1 : 0);
      for (const r of [x, y].filter((q) => q.body.adminRequest !== null)) expect(r.body.adminRequest).toMatchObject({ kind: 'role_grant' });
      const owners = (await pg.db.select({ id: UR.userId }).from(UR).where(eq(UR.role, 'owner'))).map((r) => r.id);
      expect(owners.filter((o) => o === 'rp' || o === 'rq')).toHaveLength(direct.length);
    });
  });
});
