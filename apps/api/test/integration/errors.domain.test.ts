import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { ROLE_NAME, apiError, isErrorCode } from '@neodb/domain';
import { AppModule } from '../../src/app.module.js';
import { todayStr } from '../../src/auth/session.service.js';
import { registeredRoutes } from '../../src/openapi/routes.js';
import { PW, PW2, addUser, appUrl, sessionCount, sid, startApi, userRow, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-F138 — 오류 응답 code를 domain 코드로(F-138) · 비밀번호 규칙을 domain 함수로(F-175 서버 쪽).
// 표의 행마다 본문 전체(code · message · field · detail)를 확인한다. 기대값은 domain apiError(문구 = 목업 글자)로 만든다.
describe('통합: 오류 응답은 domain 코드 · 문구 — { code, message, field?, detail? }', () => {
  let pg: TestPg;
  let api: TestApi;
  const PASSWORD = '/api/v1/auth/password';
  const ME = '/api/v1/auth/me';

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  const inject = (o: Parameters<TestApi['app']['inject']>[0]) => api.app.inject(o as never) as unknown as Promise<{ statusCode: number; body: string; json(): Record<string, unknown> }>;

  describe('가드 — 403 셋 · 401 셋', () => {
    it('쓰기 요청의 Origin이 다른 출처면 403 SESSION_ORIGIN_MISMATCH', async () => {
      const r = await inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { origin: 'http://evil.example', host: 'neodb.local' } });
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual(apiError('SESSION_ORIGIN_MISMATCH'));
    });

    it('변경 전용 세션(임시 비밀번호)으로 다른 API를 부르면 403 SESSION_PASSWORD_CHANGE_REQUIRED', async () => {
      const id = await addUser(pg.db, { id: 'e-temp', temp: true, roles: ['admin'] });
      const c = (await api.login(id, PW)).cookie!;
      const r = await api.call('GET', '/api/v1/users', { cookie: c });
      expect(r.status).toBe(403);
      expect(r.body).toEqual(apiError('SESSION_PASSWORD_CHANGE_REQUIRED'));
    });

    it('권한 id가 없으면 403 FORBIDDEN + detail.perm — 문구는 서버 글자(판정 ②)', async () => {
      const id = await addUser(pg.db, { id: 'e-norole' });
      const c = (await api.login(id, PW)).cookie!;
      const r = await api.call('GET', '/api/v1/users', { cookie: c });
      expect(r.status).toBe(403);
      expect(r.body).toEqual({ code: 'FORBIDDEN', message: `${ROLE_NAME.admin}만 할 수 있습니다 — 사용자 · 역할 · 인증 관리`, detail: { perm: 'users' } });
      const a = await api.call('GET', '/api/v1/audit/events', { cookie: c });
      expect(a.status).toBe(403);
      expect(a.body).toMatchObject({ code: 'FORBIDDEN', detail: { perm: 'audit.view' } });
    });

    it('쿠키가 없으면 401 AUTH_REQUIRED', async () => {
      const r = await api.call('GET', ME);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('AUTH_REQUIRED'));
    });

    it('유휴 만료 · 절대 만료면 401 SESSION_EXPIRED — 다음 요청(행이 지워진 뒤)도 SESSION_EXPIRED', async () => {
      const id = await addUser(pg.db, { id: 'e-idle' });
      const c1 = (await api.login(id, PW)).cookie!;
      const c2 = (await api.login(id, PW)).cookie!;
      await pg.db.update(schema.sessions).set({ lastSeen: new Date(Date.now() - 31 * 60 * 1000) }).where(eq(schema.sessions.userId, id));
      await pg.db.update(schema.sessions).set({ lastSeen: new Date(), expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.sessions.id, sid(c2)));
      for (const c of [c1, c2]) {
        const r = await api.me(c);
        expect(r.status).toBe(401);
        expect(r.body).toEqual(apiError('SESSION_EXPIRED'));
        expect((await api.me(c)).body).toEqual(apiError('SESSION_EXPIRED'));
      }
    });

    it('모르는 쿠키(행 없음 — 위조 · 청소됨)는 401 SESSION_EXPIRED(판정 ①)', async () => {
      const r = await api.me('no-such-session-token');
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('SESSION_EXPIRED'));
    });

    it('회수 · 중지는 401 SESSION_REVOKED — 이 프로세스가 본 세션이면 행이 지워진 뒤에도 SESSION_REVOKED', async () => {
      const id = await addUser(pg.db, { id: 'e-rev' });
      const c = (await api.login(id, PW)).cookie!;
      expect((await api.me(c)).status).toBe(200);
      await api.heard(id, (await api.sessions.revokeAll(id))!); // 알림을 들은 뒤 — 본 세션은 회수로 답한다(행이 지워진 뒤에도)
      const r = await api.me(c);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('SESSION_REVOKED'));
      expect((await api.me(c)).body).toEqual(apiError('SESSION_REVOKED'));

      const s = await addUser(pg.db, { id: 'e-stop' });
      const cs = (await api.login(s, PW)).cookie!;
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, s));
      expect((await api.me(cs)).body).toEqual(apiError('SESSION_REVOKED'));
    });

    it('[BH-_shell-060] 사용 기한이 지난 계정은 401 SESSION_EXPIRED — 세션은 모두 회수되고, 회수 뒤 다시 온 요청 · 다른 세션 · 주기 훑기 뒤에도 같은 이유', async () => {
      const u = await addUser(pg.db, { id: 'e-until', until: todayStr() });
      const c1 = (await api.login(u, PW)).cookie!, c2 = (await api.login(u, PW)).cookie!;
      for (const c of [c1, c2]) expect((await api.me(c)).status).toBe(200); // 이 프로세스가 두 세션을 기억한다
      await pg.db.update(schema.users).set({ until: '2020-01-31' }).where(eq(schema.users.id, u));
      const r = await api.me(c1);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('SESSION_EXPIRED'));
      expect([await sessionCount(pg.db, u), (await userRow(pg.db, u)).sessRev]).toEqual([0, 1]); // 회수는 그대로 — 모든 세션 · rev
      await api.heard(u, 1); // 회수 알림을 들은 뒤(빠른 거부 경로)
      for (const c of [c1, c2]) expect((await api.me(c)).body).toEqual(apiError('SESSION_EXPIRED'));

      // 요청 없이 주기 훑기가 먼저 회수한 경우
      const w = await addUser(pg.db, { id: 'e-until-sw', until: todayStr() });
      const cw = (await api.login(w, PW)).cookie!;
      expect((await api.me(cw)).status).toBe(200);
      await pg.db.update(schema.users).set({ until: '2020-01-31' }).where(eq(schema.users.id, w));
      expect(await api.sessions.revokeExpired()).toContain(w);
      await api.heard(w, 1);
      expect((await api.me(cw)).body).toEqual(apiError('SESSION_EXPIRED'));
    });

    it('[BH-_shell-060] 다른 인스턴스가 회수해도 기한 지남은 SESSION_EXPIRED · 기한도 지나고 중지된 계정은 SESSION_REVOKED', async () => {
      const b = await startApi(appUrl(pg));
      try {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2030-03-01T12:00:00') });
        const id = await addUser(pg.db, { id: 'e-until-b', until: '2030-03-01' });
        const c = (await api.login(id, PW)).cookie!;
        vi.setSystemTime(new Date('2030-03-01T23:50:00'));
        // last_seen은 DB 시계(실제 지금)로 생긴다 — 앞당긴 시계에 맞춘다
        await pg.db.update(schema.sessions).set({ lastSeen: new Date(), expiresAt: new Date('2030-03-02T09:00:00') }).where(eq(schema.sessions.userId, id));
        expect((await api.me(c)).status).toBe(200); // 자정 직전까지 쓴다
        vi.setSystemTime(new Date('2030-03-02T00:01:00'));
        const heard = api.heard(id, 1);
        expect(await b.sessions.revokeExpired()).toContain(id); // 다른 인스턴스의 주기 훑기가 회수
        await heard;
        expect((await api.me(c)).body).toEqual(apiError('SESSION_EXPIRED'));
      } finally {
        vi.useRealTimers();
        await b.close();
      }
      const s = await addUser(pg.db, { id: 'e-until-stop' });
      const cs = (await api.login(s, PW)).cookie!;
      await pg.db.update(schema.users).set({ status: 'stopped', until: '2020-01-31' }).where(eq(schema.users.id, s));
      expect((await api.me(cs)).body).toEqual(apiError('SESSION_REVOKED'));
      await api.heard(s, 1);
      expect((await api.me(cs)).body).toEqual(apiError('SESSION_REVOKED'));
    });
  });

  describe('[TPF138-05] 행이 없으면 SESSION_EXPIRED — 지운 뒤의 rev로 삭제 원인을 짐작하지 않는다(판정 ①)', () => {
    it('만료로 청소된 세션은 뒤에 회수가 와도 SESSION_EXPIRED — 쿠키를 기억하는 인스턴스(알림 전 · 뒤)와 처음 보는 인스턴스가 같은 code', async () => {
      const b = await startApi(appUrl(pg));
      try {
        const id = await addUser(pg.db, { id: 'e-exp-rev' });
        const c1 = (await api.login(id, PW)).cookie!;
        const c2 = (await api.login(id, PW)).cookie!;
        for (const c of [c1, c2]) expect((await api.me(c)).status).toBe(200); // api가 두 세션을 기억한다
        // 유휴 31분 — 이 프로세스의 시계만 앞으로. 다른 인스턴스(b)가 두 세션을 만료로 청소한다
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(Date.now() + 31 * 60 * 1000);
        for (const c of [c1, c2]) expect((await b.me(c)).body).toEqual(apiError('SESSION_EXPIRED'));
        expect(await sessionCount(pg.db, id)).toBe(0);
        // 그 뒤 회수(비밀번호 초기화 · 역할 회수 등)
        const rev = (await b.sessions.revokeAll(id))!;
        // 기억하는 인스턴스가 회수 알림을 듣기 전 — DB 검사 경로
        const notYet = vi.spyOn(api.revs, 'isRevoked').mockReturnValue(false);
        const before = await api.me(c1);
        notYet.mockRestore();
        expect(before.status).toBe(401);
        expect(before.body).toEqual(apiError('SESSION_EXPIRED'));
        // 알림을 들은 뒤 — 빠른 거부 경로
        await api.heard(id, rev);
        expect((await api.me(c2)).body).toEqual(apiError('SESSION_EXPIRED'));
        // 처음 보는 인스턴스도 같다
        for (const c of [c1, c2]) expect((await b.me(c)).body).toEqual(apiError('SESSION_EXPIRED'));
      } finally {
        vi.useRealTimers();
        await b.close();
      }
    });
  });

  describe('로그인 — 401 다섯 가지(계정 상태를 드러내지 않는 실패는 하나로)', () => {
    it('빈 칸 · 없는 ID · 틀린 비밀번호는 모두 AUTH_INVALID_CREDENTIALS(같은 문구 — 목업 login.html 74줄)', async () => {
      const id = await addUser(pg.db, { id: 'e-wrong' });
      for (const [i, p] of [['', PW], [id, ''], ['no-such-id', PW], [id, 'Wrong!pass1']] as const) {
        const r = await api.login(i, p);
        expect(r.status).toBe(401);
        expect(r.body).toEqual(apiError('AUTH_INVALID_CREDENTIALS'));
      }
    });

    it('잠김 · 중지 · 기한 지남 · 임시 비밀번호 기한 지남 — 각 코드와 목업 문구', async () => {
      const l = await addUser(pg.db, { id: 'e-locked', status: 'locked' });
      await pg.db.update(schema.users).set({ fails: 5, lockUntil: new Date(Date.now() + 9.5 * 60 * 1000) }).where(eq(schema.users.id, l));
      const locked = await api.login(l, PW);
      expect(locked.status).toBe(401);
      expect(locked.body).toEqual(apiError('AUTH_ACCOUNT_LOCKED', { minutes: 10 }, { detail: { minutes: 10 } }));

      await addUser(pg.db, { id: 'e-stopped', status: 'stopped' });
      expect((await api.login('e-stopped', PW)).body).toEqual(apiError('AUTH_ACCOUNT_STOPPED'));
      await addUser(pg.db, { id: 'e-expired', until: '2020-01-31' });
      expect((await api.login('e-expired', PW)).body).toEqual(apiError('AUTH_ACCOUNT_EXPIRED', { until: '2020-01-31' }, { detail: { until: '2020-01-31' } }));
      await addUser(pg.db, { id: 'e-tempx', temp: true, tempUntil: new Date(Date.now() - 1000) });
      const t = await api.login('e-tempx', PW);
      expect(t.status).toBe(401);
      expect(t.body).toEqual(apiError('AUTH_TEMP_PASSWORD_EXPIRED'));
    });
  });

  describe('비밀번호 바꾸기 — 400 셋 · 401 둘', () => {
    it('지금 비밀번호 틀림 · 같은 비밀번호 — field와 목업 문구', async () => {
      const id = await addUser(pg.db, { id: 'e-pw' });
      const c = (await api.login(id, PW)).cookie!;
      const wrong = await api.call('POST', PASSWORD, { cookie: c, body: { current: 'Wrong!pass1', next: PW2 } });
      expect(wrong.status).toBe(400);
      expect(wrong.body).toEqual(apiError('AUTH_PASSWORD_MISMATCH', undefined, { field: 'current' }));
      const same = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW } });
      expect(same.status).toBe(400);
      expect(same.body).toEqual(apiError('AUTH_PASSWORD_SAME', undefined, { field: 'next' }));
    });

    it('[F-175] 공백 · 같은 문자 3번 연속은 400 AUTH_PASSWORD_WEAK — detail.rules · 목업 문구, ID 포함도 막는다', async () => {
      const id = await addUser(pg.db, { id: 'e-weak' });
      const c = (await api.login(id, PW)).cookie!;
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: 'Abc 111!xyz' } });
      expect(r.status).toBe(400);
      expect(r.body).toEqual(apiError('AUTH_PASSWORD_WEAK', { problems: '공백 불가 · 같은 문자 3번 연속 금지' }, { field: 'next', detail: { rules: ['whitespace', 'triple_repeat'] } }));
      const short = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: 'short' } });
      expect(short.body).toEqual(apiError('AUTH_PASSWORD_WEAK', { problems: '9자 이상 · 숫자 포함 · 특수문자(!@#$ 등) 포함' }, { field: 'next', detail: { rules: ['min_length', 'digit', 'symbol'] } }));
      const withId = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: 'E-weak!2027x' } });
      expect(withId.body).toEqual(apiError('AUTH_PASSWORD_WEAK', { problems: 'ID를 포함하면 안 됨' }, { field: 'next', detail: { rules: ['contains_id'] } }));
      expect((await userRow(pg.db, id)).sessRev).toBe(0);
    });

    it('[F-175] 이름만 포함(ID 아님)은 이제 통과한다 — 이름 포함 금지는 목업에 없다', async () => {
      const id = await addUser(pg.db, { id: 'e-name' });
      await pg.db.update(schema.users).set({ name: '홍길동' }).where(eq(schema.users.id, id));
      const c = (await api.login(id, PW)).cookie!;
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: 'Hong!홍길동2027' } });
      expect(r.status).toBe(200);
    });

    it('임시 비밀번호 기한이 지났으면 401 AUTH_TEMP_PASSWORD_EXPIRED', async () => {
      const id = await addUser(pg.db, { id: 'e-tempc', temp: true });
      const c = (await api.login(id, PW)).cookie!;
      await pg.db.update(schema.users).set({ pwTempUntil: new Date(Date.now() - 1000) }).where(eq(schema.users.id, id));
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('AUTH_TEMP_PASSWORD_EXPIRED'));
    });

    it('가드를 지난 뒤 회수가 끼어들면(사용자 행의 rev가 다름) 401 SESSION_REVOKED + detail.reason stale(판정 ③)', async () => {
      const id = await addUser(pg.db, { id: 'e-stale' });
      const c = (await api.login(id, PW)).cookie!;
      // 가드의 세션 판정 문장이 끝난 직후 회수를 커밋한다 — 컨트롤러가 읽는 사용자 행은 rev가 다르다
      const hook = api.interleave('after', /from "[a-z]+"."sessions"/, () => pg.db.update(schema.users).set({ sessRev: 7 }).where(eq(schema.users.id, id)));
      const r = await api.call('POST', PASSWORD, { cookie: c, body: { current: PW, next: PW2 } });
      hook.off();
      expect(hook.fired).toBe(true);
      expect(r.status).toBe(401);
      expect(r.body).toEqual(apiError('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } }));
    });
  });

  describe('프레임워크 응답도 domain 모양(전역 예외 필터)', () => {
    it('없는 경로는 404 NOT_FOUND', async () => {
      for (const [method, url] of [['GET', '/api/v1/no-such-route'], ['POST', '/nope'], ['PATCH', '/api/v1/auth/me']] as const) {
        const r = await inject({ method, url });
        expect(r.statusCode).toBe(404);
        expect(r.json()).toEqual(apiError('NOT_FOUND'));
      }
    });

    it('깨진 JSON · 빈 JSON 본문은 400 VALIDATION_MALFORMED', async () => {
      const bad = await inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: '{"id": ' });
      expect(bad.statusCode).toBe(400);
      expect(bad.json()).toEqual(apiError('VALIDATION_MALFORMED'));
      const empty = await inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: '' });
      expect(empty.statusCode).toBe(400);
      expect(empty.json()).toEqual(apiError('VALIDATION_MALFORMED'));
    });

    it('본문이 너무 크면 413 · 지원하지 않는 형식이면 415 — VALIDATION_MALFORMED + detail.reason(판정 ④)', async () => {
      const big = await inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ id: 'x'.repeat(3 * 1024 * 1024) }) });
      expect(big.statusCode).toBe(413);
      expect(big.json()).toEqual(apiError('VALIDATION_MALFORMED', undefined, { detail: { reason: 'body_too_large' } }));
      const media = await inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/xml' }, payload: '<id>x</id>' });
      expect(media.statusCode).toBe(415);
      expect(media.json()).toEqual(apiError('VALIDATION_MALFORMED', undefined, { detail: { reason: 'unsupported_media_type' } }));
    });

    it('[TPF138-06] 로그인의 실제 실패 응답(400 · 413 · 415 · 500) — 상태 · code가 커밋된 계약(openapi.json)의 x-errors와 그 상태 응답 칸에 있다', async () => {
      const doc = JSON.parse(readFileSync(fileURLToPath(new URL('../../openapi/openapi.json', import.meta.url)), 'utf8')) as {
        paths: Record<string, Record<string, { 'x-errors': string[]; responses: Record<string, { description?: string; content?: Record<string, { schema?: unknown }> }> }>>;
      };
      const op = doc.paths['/api/v1/auth/login']!.post!;
      const json = { 'content-type': 'application/json' };
      const got: Array<{ statusCode: number; json(): Record<string, unknown> }> = [
        await inject({ method: 'POST', url: '/api/v1/auth/login', headers: json, payload: '{"id": ' }),
        await inject({ method: 'POST', url: '/api/v1/auth/login', headers: json, payload: JSON.stringify({ id: 'x'.repeat(3 * 1024 * 1024) }) }),
        await inject({ method: 'POST', url: '/api/v1/auth/login', headers: { 'content-type': 'application/xml' }, payload: '<id>x</id>' }),
      ];
      const hook = api.interleave('before', /from "[a-z]+"."users"/, async () => { throw new Error('boom'); });
      got.push(await inject({ method: 'POST', url: '/api/v1/auth/login', payload: { id: 'e-contract', password: PW } }));
      hook.off();
      expect(got.map((r) => r.statusCode)).toEqual([400, 413, 415, 500]);
      for (const r of got) {
        const code = String(r.json().code);
        expect(op['x-errors'], `${r.statusCode}`).toContain(code);
        // 그 상태의 응답 칸이 있고(ApiError) 그 code를 적었다 — 413 · 415는 예시 없이 설명으로(api-client 계약 검사 규칙)
        const slot = op.responses[String(r.statusCode)];
        expect(slot?.content?.['application/json']?.schema, `${r.statusCode} 응답 칸`).toEqual({ $ref: '#/components/schemas/ApiError' });
        expect(slot?.description, `${r.statusCode} 응답 칸`).toContain(code);
      }
    });

    it('처리하지 못한 예외는 500 SERVER_INTERNAL — 본문에 내부 메시지 · 스택 · SQL이 없다', async () => {
      const hook = api.interleave('before', /from "[a-z]+"."users"/, async () => { throw new Error('boom-secret C:/internal/path select * from users'); });
      const r = await inject({ method: 'POST', url: '/api/v1/auth/login', payload: { id: 'e-boom', password: PW } });
      hook.off();
      expect(hook.fired).toBe(true);
      expect(r.statusCode).toBe(500);
      // 5xx 본문에는 요청 ID(= 응답 머리 X-Request-Id, T-P1-16f) — 그 밖의 값은 없다
      expect(r.headers['x-request-id']).toMatch(/^E-[0-9]{8}-[0-9A-F]{8}$/);
      expect(r.json()).toEqual({ ...apiError('SERVER_INTERNAL'), requestId: r.headers['x-request-id'] });
      expect(r.body).not.toMatch(/boom|internal\/path|select|stack|at /i);
    });
  });

  describe('전수 — 앱의 모든 라우트에서 나오는 오류 code는 domain 코드', () => {
    it('등록된 라우트마다 세션 없음 · 권한 없음 · 다른 출처 · 깨진 본문으로 불러도 실패 응답의 code는 isErrorCode', async () => {
      const routes = (await registeredRoutes(AppModule)).filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS');
      expect(routes.length).toBeGreaterThan(5);
      const norole = await addUser(pg.db, { id: 'e-sweep' });
      const admin = await addUser(pg.db, { id: 'e-sweep-adm', roles: ['admin'] });
      const seen = new Set<string>();
      for (const rt of routes) {
        // 로그아웃 라우트가 세션을 끝내므로 라우트마다 새로 로그인한다
        const cNo = (await api.login(norole, PW)).cookie!;
        const cAdm = (await api.login(admin, PW)).cookie!;
        const url = rt.path.replace(/\{[^}]+\}/g, 'zz-none');
        const tries = [
          {},
          { cookies: { neodb_sid: cNo } },
          { cookies: { neodb_sid: cAdm }, headers: { 'content-type': 'application/json' }, payload: '{"x":' },
          { cookies: { neodb_sid: cAdm }, payload: { id: 1, roles: 'x', why: '' } },
          { headers: { origin: 'http://evil.example', host: 'neodb.local' } },
        ];
        for (const t of tries) {
          // SSE는 세션이 있으면 성공하고 끝나지 않는 응답이다(inject는 끝을 기다린다) — 실패 응답이 나오는 시도만. 열린 스트림은 events.test.ts가 본다
          if (rt.path === '/api/v1/events' && 'cookies' in t) continue;
          const r = await inject({ method: rt.method, url, ...t } as never);
          if (r.statusCode < 400) continue;
          const b = r.json();
          expect(isErrorCode(String(b.code)), `${rt.method} ${url} → ${r.statusCode} ${String(b.code)}`).toBe(true);
          expect(typeof b.message).toBe('string');
          seen.add(String(b.code));
        }
      }
      expect(seen).toContain('AUTH_REQUIRED');
      expect(seen).toContain('FORBIDDEN');
    });
  });
});
