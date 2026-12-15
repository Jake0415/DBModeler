import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq, ne } from 'drizzle-orm';
import { Pool } from 'pg';
import { schema } from '@neodb/db';
import { USER_AUTH_CHANGE_TEXT, USER_DELETE_LAST_ADMIN, USER_DELETE_RESTRICT_FKS, userDeleteBlocked, type Role } from '@neodb/domain';
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { PW, addUser, appUrl, sessionCount, startApi, userRow, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-002 통합 — iam-users 조각(T-P5-001)을 실제 DB로: 계정 중지 사유(F-1507) · 계정 삭제 확인 · 삭제(이력 표마다 409 / 없으면 지움, F-1508) ·
// 인증 방식 변경(F-1515) · 위험 조합 사유(F-1496) · 담당 시스템 옵션(128 · 149) · 결재 공백(129) · 역할 변경 요청 채움 닫기(123). 권한 users · 403 · 404 · 409.

const USERS = '/api/v1/users';
const AE = schema.auditEvents, AR = schema.adminRequests, U = schema.users;

describe('[T-P5-002] 통합: 설정 › 사용자 계약 보강(iam-users)', () => {
  let pg: TestPg;
  let api: TestApi;
  let admin = '';
  /** 슈퍼 계정 연결 — FK 표 최소 행 넣기에만(트리거 끄기는 슈퍼 계정만 된다) */
  let superPool: Pool;

  async function mk(id: string, o: { roles?: Role[]; systems?: string[]; auth?: 'local' | 'sso'; name?: string } = {}): Promise<string> {
    await addUser(pg.db, { id, roles: o.roles ?? [] });
    await pg.db.update(U).set({ company: '시험회사', org: '시험팀', phone: '010-0000-0000', name: o.name ?? `시험 ${id}`, auth: o.auth ?? 'local' }).where(eq(U.id, id));
    for (const systemCode of o.systems ?? ['RQMS']) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode }).onConflictDoNothing();
    return id;
  }
  const login = async (id: string, pw = PW) => {
    const r = await api.login(id, pw);
    expect(r.status, `${id} 로그인`).toBe(200);
    return r.cookie!;
  };
  const get = (path: string, cookie = admin) => api.call('GET', path.startsWith('/api') ? path : `${USERS}${path}`, { cookie });
  const post = (path: string, body?: unknown, cookie = admin, headers?: Record<string, string>) => api.call('POST', path.startsWith('/api') ? path : `${USERS}${path}`, { cookie, body: body ?? {}, headers });
  const patch = (id: string, body: unknown, cookie = admin) => api.call('PATCH', `${USERS}/${id}`, { cookie, body });
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;
  const auditOf = async (act: string) => pg.db.select().from(AE).where(eq(AE.act, act));

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    superPool = new Pool({ connectionString: pg.container.getConnectionUri(), max: 2 });
    await mk('adm1', { roles: ['admin'], systems: ['전체'], name: '관리자일' });
    await mk('adm2', { roles: ['admin'], systems: ['전체'], name: '관리자이' });
    admin = await login('adm1');
  });
  afterAll(async () => { await superPool?.end(); await api?.close(); await pg?.stop(); });

  describe('[F-1507] 계정 중지 사유', () => {
    it('[BH-settings-118][BH-settings-137] 중지하면 stop_why · stopped_at · stopped_by가 남고 목록 · 상세에 실리며, 다시 사용하면 비운다', async () => {
      await mk('stop1');
      const r = await post('/stop1/stop', { why: '  퇴사  ' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ status: 'stopped', stopWhy: '퇴사', stoppedBy: 'adm1', stoppedAt: expect.any(String) });
      expect(await userRow(pg.db, 'stop1')).toMatchObject({ stopWhy: '퇴사', stoppedBy: 'adm1' });
      expect((await get('/stop1')).body).toMatchObject({ stopWhy: '퇴사', stoppedBy: 'adm1' });
      const list = (await get('?q=stop1')).body.items as Array<Record<string, unknown>>;
      expect(list[0]).toMatchObject({ id: 'stop1', stopWhy: '퇴사' });
      expect((await auditOf('계정 사용 중지')).find((a) => a.target.endsWith('(stop1)'))?.why).toBe('퇴사');
      const back = await post('/stop1/resume');
      expect(back.body).toMatchObject({ status: 'active', stopWhy: null, stoppedAt: null, stoppedBy: null });
    });

    it('[BH-settings-137] 사유 201자는 400 VALIDATION_FORMAT(field why) — 상태 그대로', async () => {
      await mk('stop2');
      const r = await post('/stop2/stop', { why: 'x'.repeat(201) });
      expect(r.status).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'why' });
      expect((await userRow(pg.db, 'stop2')).status).toBe('active');
    });
  });

  describe('[F-1508] 계정 삭제(데이터를 지우는 동작)', () => {
    it('[BH-settings-130] 이력 없는 계정 — 삭제 확인 deletable · 안내 글, 삭제하면 행 · 세션이 지워지고 ID 예약 · 감사 한 줄(before 식별 칸만)', async () => {
      await mk('del.ok', { roles: ['modeler'], name: '지울사람' });
      const c = await login('del.ok');
      expect(await sessionCount(pg.db, 'del.ok')).toBe(1);
      const chk = await get('/del.ok/delete-check');
      expect(chk.status).toBe(200);
      expect(chk.body).toEqual({ deletable: true, reason: null, history: { docs: 0, batches: 0, audits: 0, cands: 0 }, hint: '이력이 없는 계정만 삭제할 수 있습니다. 삭제하면 되돌릴 수 없습니다.' });
      const { mail } = await userRow(pg.db, 'del.ok');
      const r = await post('/del.ok/delete', { confirmId: 'DEL.OK' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ id: 'del.ok', name: '지울사람', reserved: true });
      expect(await pg.db.select().from(U).where(eq(U.id, 'del.ok'))).toHaveLength(0);
      expect(await sessionCount(pg.db, 'del.ok')).toBe(0);
      expect((await api.me(c)).status).toBe(401);
      expect(await pg.db.select().from(schema.reservedIds).where(eq(schema.reservedIds.id, 'del.ok'))).toHaveLength(1);
      const [a] = (await auditOf('사용자 삭제')).filter((x) => x.target === '지울사람 (del.ok)');
      expect(a).toMatchObject({ why: '이력 없는 계정', kind: 'admin', actorId: 'adm1', after: null });
      expect(a!.before).toEqual({ id: 'del.ok', name: '지울사람', roles: ['modeler'], systems: ['RQMS'], kind: 'in', auth: 'local', mail });
      expect(JSON.stringify(a!.before)).not.toMatch(/pw|sess/i);
      // 예약된 ID는 다시 등록할 수 없다
      const again = await post('', { id: 'del.ok', company: 'c', org: 'o', name: 'n', phone: '010-1234-5678', mail: 'new.del@example.co.kr', roles: ['modeler'], systems: ['RQMS'] });
      expect(again.status).toBe(409);
      expect(reason(again)).toBe('reserved_id');
    });

    it('[BH-settings-138] 업무 감사 이력이 있으면 409 has_history(감사 수) — 계정 사건(로그인)만이면 이력 아님', async () => {
      await mk('del.aud');
      await login('del.aud'); // ‘로그인’ 감사 — 계정 사건이라 세지 않는다
      expect((await get('/del.aud/delete-check')).body).toMatchObject({ deletable: true, history: { audits: 0 } });
      await pg.db.insert(AE).values({ actorId: 'del.aud', actorName: 'x', act: '모델 엑셀 올리기', target: 't' });
      const chk = await get('/del.aud/delete-check');
      expect(chk.body).toMatchObject({ deletable: false, reason: 'has_history', history: { docs: 0, batches: 0, audits: 1, cands: 0 } });
      expect(chk.body.hint).toMatch(/^이력이 있어 삭제할 수 없습니다\(감사 기록 1\)/);
      const r = await post('/del.aud/delete', { confirmId: 'del.aud' });
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', message: userDeleteBlocked({ docs: 0, batches: 0, audits: 1, cands: 0 }), detail: { reason: 'has_history', history: { audits: 1 } } });
      expect(await pg.db.select().from(U).where(eq(U.id, 'del.aud'))).toHaveLength(1);
    });

    it('[BH-settings-138] 결재 문서 · 후보 발생 위치 이력도 409 — 셈이 삭제 확인과 같다', async () => {
      await mk('del.doc');
      await pg.owner.db.insert(schema.documents).values({ id: 'REQ-2026-9001', type: 'dict', step: 'da', line: ['da', 'final'], req: 'del.doc', key: 'dict:x', why: '시험' });
      expect((await get('/del.doc/delete-check')).body).toMatchObject({ reason: 'has_history', history: { docs: 1 } });
      expect((await post('/del.doc/delete', { confirmId: 'del.doc' })).status).toBe(409);
      await mk('del.cand');
      const [cand] = await pg.owner.db.insert(schema.candidates).values({ kind: 'word', name: '후보', nameKey: '후보', createdBy: 'adm1' } as never).returning({ id: schema.candidates.id });
      await pg.owner.db.insert(schema.candidatePlaces).values({ candId: cand!.id, ver: 1, entId: 'e1', entName: '엔터티', by: 'del.cand' });
      expect((await get('/del.cand/delete-check')).body).toMatchObject({ reason: 'has_history', history: { cands: 1 } });
      expect((await post('/del.cand/delete', { confirmId: 'del.cand' })).status).toBe(409);
    });

    it('[TP5001-02] 삭제를 막는 FK 표(USER_DELETE_RESTRICT_FKS) 전부를 batches로 센다 — 표마다 행이 있으면 409, 지우고 나면 삭제된다', async () => {
      expect(USER_DELETE_RESTRICT_FKS.map((f) => f.table)).toEqual(['intake.dict_batches', 'intake.batches', 'intake.dict_baselines', 'intake.common_batches']);
      for (const f of USER_DELETE_RESTRICT_FKS) {
        const id = `del.fk${USER_DELETE_RESTRICT_FKS.indexOf(f)}`;
        await mk(id);
        // 표의 다른 필수 칸 · 다른 FK를 몰라도 되게 — 슈퍼 계정 세션에서 트리거(FK 검사 포함)를 끄고 by 칸만 이 사람으로 둔 최소 행을 넣는다.
        // 넣은 뒤의 셈 · 삭제는 앱 계정(트리거 켜짐)으로 — 삭제는 실제 FK(ON DELETE 없음)에 막혀야 한다
        const su = await superPool.connect();
        try {
          await su.query('begin');
          await su.query('set local session_replication_role = replica');
          // CHECK 제약은 트리거가 아니라 꺼지지 않는다 — 버리는 시험 컨테이너에서만: 지운 뒤 넣고 NOT VALID로 되살린다(이후 행에는 그대로 적용)
          const checks = (await su.query(`select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = $1::regclass and contype = 'c'`, [f.table])).rows as Array<{ conname: string; def: string }>;
          for (const c of checks) await su.query(`alter table ${f.table} drop constraint "${c.conname}"`);
          const cols = (await su.query(`select column_name, data_type from information_schema.columns where table_schema || '.' || table_name = $1 and is_nullable = 'NO' and column_default is null`, [f.table])).rows as Array<{ column_name: string; data_type: string }>;
          const val = (c: { column_name: string; data_type: string }) => (c.column_name === f.column ? id : c.data_type === 'uuid' ? randomUUID() : /int|numeric/.test(c.data_type) ? 1 : c.data_type === 'jsonb' ? '{}' : c.data_type === 'boolean' ? false : /timestamp|date/.test(c.data_type) ? new Date().toISOString() : c.data_type === 'ARRAY' ? '{}' : 'x');
          await su.query(`insert into ${f.table} (${cols.map((c) => `"${c.column_name}"`).join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')})`, cols.map(val));
          for (const c of checks) await su.query(`alter table ${f.table} add constraint "${c.conname}" ${c.def} not valid`);
          await su.query('commit');
        } catch (e) {
          await su.query('rollback');
          throw e;
        } finally {
          su.release();
        }
        const chk = await get(`/${id}/delete-check`);
        expect(chk.body, f.table).toMatchObject({ reason: 'has_history', history: { batches: 1 } });
        const r = await post(`/${id}/delete`, { confirmId: id });
        expect(r.status, f.table).toBe(409);
        expect(reason(r)).toBe('has_history');
        await superPool.query(`delete from ${f.table} where "${f.column}" = $1`, [id]);
        expect((await post(`/${id}/delete`, { confirmId: id })).status, `${f.table} 지운 뒤`).toBe(200);
      }
    });

    it('[BH-settings-139] 자기 자신 삭제 403 · 없는 사용자 404 · confirmId 다르면 400 VALIDATION_FORMAT · 없으면 VALIDATION_REQUIRED_INPUT', async () => {
      const self = await post('/adm1/delete', { confirmId: 'adm1' });
      expect(self.status).toBe(403);
      expect(self.body.code).toBe('FORBIDDEN_SELF_ROLE_CHANGE');
      expect((await post('/nobody/delete', { confirmId: 'nobody' })).status).toBe(404);
      const bad = await post('/adm2/delete', { confirmId: 'adm9' });
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'confirmId' });
      expect((await post('/adm2/delete', {})).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'confirmId' });
    });

    it('[BH-settings-139] 이 사람을 빼면 사용 중 Admin이 0명이면 삭제 확인 reason last_admin(자기 자신보다 먼저) — 실행자는 사용 중 Admin이라 다른 Admin 삭제에서는 생기지 않고, 자기 삭제는 403', async () => {
      // 이력 없는 Admin(adm.solo — 로그인은 계정 사건이라 이력 아님) 하나만 사용 중(adm1 · adm2 중지) — 자기 대상은 last_admin이 self보다 먼저(계약 reason 순서)
      await mk('adm.solo', { roles: ['admin'], systems: ['전체'] });
      await pg.db.update(U).set({ pwTemp: false, pwTempUntil: null }).where(eq(U.id, 'adm.solo'));
      const solo = await login('adm.solo');
      for (const id of ['adm1', 'adm2']) await pg.db.update(U).set({ status: 'stopped' }).where(eq(U.id, id));
      try {
        const chk = await get('/adm.solo/delete-check', solo);
        expect(chk.body).toMatchObject({ deletable: false, reason: 'last_admin', history: { docs: 0, batches: 0, audits: 0, cands: 0 } });
        // 중지된 Admin(adm2)을 지워도 사용 중 Admin(adm.solo)이 남는다 — 이력이 없으면 deletable
        expect((await get('/adm2/delete-check', solo)).body).toMatchObject({ reason: null, deletable: true });
      } finally {
        for (const id of ['adm1', 'adm2']) await pg.db.update(U).set({ status: 'active' }).where(eq(U.id, id));
      }
      expect((await get('/adm.solo/delete-check', solo)).body).toMatchObject({ reason: 'self', deletable: false });
      expect(USER_DELETE_LAST_ADMIN).toBe('마지막 Admin은 삭제할 수 없습니다');
    });

    it('[BH-settings-140] 대기 중 확인 요청(신청자 · 받는 사람)은 stale로 닫고 열린 위임은 끝낸다(지우지 않음)', async () => {
      await mk('del.req', { roles: ['modeler'] });
      await mk('del.dl', { roles: ['da'], systems: ['RQMS'] });
      const until = new Date(Date.now() + 86_400_000);
      await pg.owner.db.insert(AR).values({ no: 'AR-901', kind: 'role_change', requester: 'del.req', target: 'del.req', title: 't', why: 'w', before: {}, after: { want: 'off' }, until });
      await pg.owner.db.insert(schema.delegations).values({ userId: 'adm2', toId: 'del.req', dateFrom: '2026-01-01', dateUntil: '2099-01-01', createdBy: 'adm2' });
      expect((await post('/del.req/delete', { confirmId: 'del.req' })).status).toBe(200);
      const [req] = await pg.db.select().from(AR).where(eq(AR.no, 'AR-901'));
      expect(req).toMatchObject({ status: 'stale', decidedBy: 'adm1' });
      const [dl] = await pg.db.select().from(schema.delegations).where(eq(schema.delegations.toId, 'del.req'));
      expect(dl).toMatchObject({ endKind: 'invalid', endedBy: 'adm1' });
    });

    it('[R-03] 권한 없는 사람(모델러)은 삭제 확인 · 삭제 모두 403', async () => {
      await mk('del.mod', { roles: ['modeler'] });
      const c = await login('del.mod');
      expect((await get('/adm2/delete-check', c)).status).toBe(403);
      expect((await post('/adm2/delete', { confirmId: 'adm2' }, c)).status).toBe(403);
    });
  });

  describe('[F-1515] 인증 방식 변경', () => {
    const setMode = (mode: 'local' | 'both' | 'sso') => pg.owner.db.insert(schema.authPolicy).values({ id: 1, mode, ssoProtocol: mode === 'local' ? null : 'oidc', ssoEntryUrl: mode === 'local' ? null : 'https://idp.test', ssoIssuer: mode === 'local' ? null : 'https://idp.test', ssoClientId: mode === 'local' ? null : 'neodb', breakGlassNets: [], rev: 1 } as never)
      .onConflictDoUpdate({ target: schema.authPolicy.id, set: { mode, ssoProtocol: mode === 'local' ? null : 'oidc', ssoEntryUrl: mode === 'local' ? null : 'https://idp.test', ssoIssuer: mode === 'local' ? null : 'https://idp.test', ssoClientId: mode === 'local' ? null : 'neodb' } as never });

    it('[BH-settings-079] ID만 모드에서 SSO로 409 sso_off · 같은 값 changed false(쓰기 · 감사 없음) · 자기 자신 403 · 사유 없음 400', async () => {
      await setMode('local');
      await mk('au.1');
      const off = await post('/au.1/auth', { auth: 'sso', why: '전환' });
      expect(off.status).toBe(409);
      expect(off.body).toMatchObject({ message: USER_AUTH_CHANGE_TEXT.sso_off, detail: { reason: 'sso_off' } });
      const same = await post('/au.1/auth', { auth: 'local', why: '그대로' });
      expect(same.status).toBe(200);
      expect(same.body).toEqual({ changed: false, id: 'au.1', auth: 'local', tempPassword: null, tempPasswordUntil: null, sessionsEnded: false });
      expect(await auditOf('인증 방식 변경')).toHaveLength(0);
      const self = await post('/adm1/auth', { auth: 'sso', why: 'x' });
      expect(self.status).toBe(403);
      expect(self.body).toMatchObject({ code: 'FORBIDDEN_SELF_ROLE_CHANGE', message: USER_AUTH_CHANGE_TEXT.self });
      expect((await post('/au.1/auth', { auth: 'sso' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      expect((await post('/au.1/auth', { auth: 'x', why: 'y' })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'auth' });
    });

    it('[BH-settings-079] ID → SSO: 비밀번호 비움 · 세션 종료 · 감사(before/after auth) / SSO → ID: sso_links 삭제 · 임시 비밀번호 한 번(no-store) · 그 비밀번호로 로그인', async () => {
      await setMode('both');
      await mk('au.2', { roles: ['modeler'] });
      const c = await login('au.2');
      const rev0 = (await userRow(pg.db, 'au.2')).sessRev;
      const r = await post('/au.2/auth', { auth: 'sso', why: '사내 SSO 전환' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ changed: true, id: 'au.2', auth: 'sso', tempPassword: null, tempPasswordUntil: null, sessionsEnded: true });
      const row = await userRow(pg.db, 'au.2');
      expect(row).toMatchObject({ auth: 'sso', pwHash: null, pwTemp: false });
      expect(row.sessRev).toBe(rev0 + 1);
      expect((await api.me(c)).status).toBe(401);
      const [a] = (await auditOf('인증 방식 변경')).filter((x) => x.target.endsWith('(au.2)'));
      expect(a).toMatchObject({ why: '사내 SSO 전환', kind: 'admin', before: { auth: 'local' }, after: { auth: 'sso' } });

      await pg.owner.db.insert(schema.ssoLinks).values({ issuer: 'https://idp.test', subject: 'sub-au2', userId: 'au.2' });
      const back = await post('/au.2/auth', { auth: 'local', why: '되돌림' });
      expect(back.status).toBe(200);
      expect(back.headers['cache-control']).toBe('no-store');
      expect(back.body).toMatchObject({ changed: true, auth: 'local', sessionsEnded: true, tempPassword: expect.stringMatching(/^.{12}$/), tempPasswordUntil: expect.any(String) });
      expect(await pg.db.select().from(schema.ssoLinks).where(eq(schema.ssoLinks.userId, 'au.2'))).toHaveLength(0);
      expect((await api.login('au.2', String(back.body.tempPassword))).status).toBe(200);
      expect(JSON.stringify(await auditOf('인증 방식 변경'))).not.toContain(String(back.body.tempPassword));
    });

    it('[BH-settings-079] SSO만 모드에서 마지막 비상 로그인 Admin을 SSO로 바꾸면 409 no_break_glass_admin', async () => {
      await setMode('both');
      // adm1(실행자)을 SSO로 둘 수 없으니(자기 자신) adm2 · adm3를 SSO로 만들고 adm1도 비상 자격을 잃게(임시 비밀번호) 한 뒤 SSO만 모드에서 마지막 하나를 바꾼다
      await mk('bg.adm', { roles: ['admin'], systems: ['전체'] });
      await pg.db.update(U).set({ pwTemp: false, pwTempUntil: null }).where(eq(U.id, 'bg.adm'));
      // bg.adm 말고 모든 계정을 SSO로(실행자 adm1도 — 세션은 그대로, 비상 로그인 자격만 잃음) — 비상 로그인 Admin은 bg.adm 하나
      await pg.db.update(U).set({ auth: 'sso' }).where(ne(U.id, 'bg.adm'));
      await setMode('sso');
      try {
        const r = await post('/bg.adm/auth', { auth: 'sso', why: '전환' });
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body).toMatchObject({ message: USER_AUTH_CHANGE_TEXT.no_break_glass_admin, detail: { reason: 'no_break_glass_admin' } });
        expect((await userRow(pg.db, 'bg.adm')).auth).toBe('local');
      } finally {
        await setMode('local');
        await pg.db.update(U).set({ auth: 'local' });
      }
    });

    it('[TP5002-02] SSO만 모드에서 다른 SSO Admin이 남아 있어도 마지막 비상 로그인 Admin은 삭제 확인 · 실제 삭제 모두 막는다(설계 §6 비상 로그인 유지)', async () => {
      await setMode('both');
      await mk('bg.del', { roles: ['admin'], systems: ['전체'], name: '비상관리자' });
      await pg.db.update(U).set({ pwTemp: false, pwTempUntil: null }).where(eq(U.id, 'bg.del'));
      // bg.del 말고 모든 계정을 SSO로 — 사용 중 Admin은 adm1 · adm2(SSO)가 남지만 비상 로그인할 수 있는 Admin은 bg.del 하나
      await pg.db.update(U).set({ auth: 'sso' }).where(ne(U.id, 'bg.del'));
      try {
        // + SSO 선택 모드에서는 비상 로그인 유지 조건이 없다 — 이력 없으면 지울 수 있다
        expect((await get('/bg.del/delete-check')).body).toMatchObject({ deletable: true, reason: null });
        await setMode('sso');
        const chk = await get('/bg.del/delete-check');
        expect(chk.status).toBe(200);
        expect(chk.body).toMatchObject({ deletable: false, reason: 'last_admin' });
        const r = await post('/bg.del/delete', { confirmId: 'bg.del' });
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_STATE', message: USER_AUTH_CHANGE_TEXT.no_break_glass_admin, detail: { reason: 'last_admin' } });
        expect(await pg.db.select().from(U).where(eq(U.id, 'bg.del'))).toHaveLength(1);
        expect((await auditOf('사용자 삭제')).filter((x) => x.target.endsWith('(bg.del)'))).toHaveLength(0);
      } finally {
        await setMode('local');
        await pg.db.update(U).set({ auth: 'local' });
      }
    });

    it('[TP5002-03] 계정 인증 변경과 인증 정책 저장이 동시에 — 정책 저장 실행자 = 변경 대상이어도 교착 없이 둘 다 끝난다(같은 정책 잠금을 먼저)', async () => {
      await setMode('local');
      await mk('dl.adm', { roles: ['admin'], systems: ['전체'] });
      await pg.db.update(U).set({ pwTemp: false, pwTempUntil: null }).where(eq(U.id, 'dl.adm'));
      const dl = await login('dl.adm');
      const rev = (await api.call('GET', '/api/v1/auth/policy', { cookie: dl })).body.rev as number;
      const waiting = async () => Number((await superPool.query("select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and a.datname = current_database()")).rows[0].n);
      const until = async (n: number) => { for (let i = 0; i < 200 && (await waiting()) < n; i++) await new Promise((ok) => setTimeout(ok, 25)); expect(await waiting()).toBeGreaterThanOrEqual(n); };
      // 문: 정책 행을 잠가 두 요청을 같은 자리에서 기다리게 한다 — ① 인증 변경(adm1 → dl.adm) 먼저 ② 정책 저장(실행자 dl.adm) 다음
      let release!: () => void;
      const gate = new Promise<void>((ok) => { release = ok; });
      let held!: () => void;
      const holding = new Promise<void>((ok) => { held = ok; });
      const door = pg.owner.db.transaction(async (tx) => {
        await tx.select({ id: schema.authPolicy.id }).from(schema.authPolicy).for('update');
        held();
        await gate;
      });
      await holding;
      const change = post('/dl.adm/auth', { auth: 'sso', why: '동시 전환' });
      await until(1);
      const save = api.call('PUT', '/api/v1/auth/policy', { cookie: dl, body: { mode: 'local' }, headers: { 'if-match': String(rev), 'x-neodb-actor': 'dl.adm' } });
      await until(2);
      release();
      await door;
      const [c, s] = await Promise.all([change, save]);
      // 교착(40P01)이면 한쪽이 500 — 고친 뒤에는 인증 변경 409 sso_off(ID만 모드) · 정책 저장 200
      expect(c.status, JSON.stringify(c.body)).toBe(409);
      expect(c.body).toMatchObject({ detail: { reason: 'sso_off' } });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
    });
  });

  describe('[F-1496] 위험 조합 사유', () => {
    it('[D-155] 위험 조합(Admin + DA)이 새로 생기면 riskyWhy 필수 — 없으면 400, 있으면 감사 why 끝 · after.riskyWhy', async () => {
      await mk('rk.1', { roles: ['admin'], systems: ['전체'] });
      const no = await patch('rk.1', { roles: ['admin', 'da'] });
      expect(no.status).toBe(400);
      expect(no.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'riskyWhy', message: '위험한 겸임 사유를 입력하세요' });
      const long = await patch('rk.1', { roles: ['admin', 'da'], riskyWhy: 'x'.repeat(201) });
      expect(long.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'riskyWhy' });
      // 높은 역할(DA)은 확인 요청으로 간다(확인할 기관 담당자 한 명 — 임시 비밀번호 아님) — 요청 사유에도 위험 사유가 실린다
      await mk('own.rk', { roles: ['owner'], systems: ['전체'] });
      await pg.db.update(U).set({ pwTemp: false, pwTempUntil: null }).where(eq(U.id, 'own.rk'));
      const ok = await patch('rk.1', { roles: ['admin', 'da'], riskyWhy: '인원 부족' });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      const [req] = await pg.db.select().from(AR).where(eq(AR.target, 'rk.1'));
      expect(req?.why).toContain('위험한 겸임: Admin + DA — 설정을 바꾸는 사람이 결재도 합니다 — 인원 부족');
    });

    it('[D-155] 등록에서 위험 조합 없이 보낸 사유도 감사에 남긴다(무시하지 않음)', async () => {
      const r = await post('', { id: 'rk.new', company: 'c', org: 'o', name: '위험새', phone: '010-1234-5678', mail: 'rk.new@example.co.kr', roles: ['modeler'], systems: ['RQMS'], riskyWhy: '참고' });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const [a] = (await auditOf('사용자 등록')).filter((x) => x.target === '위험새 (rk.new)');
      expect(a!.why).toMatch(/ · 위험한 겸임: 없음 — 참고$/);
      expect(a!.after).toEqual({ riskyWhy: '참고' });
    });
  });

  describe('[BH-settings-123] 역할 변경 요청 — 저장으로 채워지면 같은 트랜잭션에서 ok로 닫고 알림', () => {
    it('요청한 시스템을 담당에 더하면 roleRequestDone = 요청 번호 · 상태 ok · 본인 알림', async () => {
      await mk('rq.1', { roles: ['modeler'], systems: ['RQMS'] });
      const until = new Date(Date.now() + 86_400_000);
      await pg.owner.db.insert(AR).values({ no: 'AR-902', kind: 'role_change', requester: 'rq.1', target: 'rq.1', title: '역할 · 담당 변경 요청 — 시험: 담당 시스템 추가 — ERP', why: 'w', before: { roles: ['modeler'], systems: ['RQMS'], areas: [] }, after: { want: 'system', system: 'ERP' }, until });
      const r = await patch('rq.1', { systems: ['ERP', 'RQMS'] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.roleRequestDone).toBe('AR-902');
      expect((await pg.db.select().from(AR).where(eq(AR.no, 'AR-902')))[0]).toMatchObject({ status: 'ok', decidedBy: 'adm1' });
      const n = await pg.db.select().from(schema.notifications).where(eq(schema.notifications.userId, 'rq.1'));
      expect(n.map((x) => x.title)).toContain('역할 변경 요청 처리됨 — 모델러');
      // 채워지지 않는 저장(이름만)은 null
      expect((await patch('rq.1', { name: '다른이름' })).body.roleRequestDone).toBeNull();
    });
  });

  describe('[BH-settings-128][BH-settings-129][BH-settings-149] 담당 시스템 옵션 · 결재 공백', () => {
    // 시스템 · 영역은 준비 데이터 — 시스템 화면 API 대신 소유 계정으로 넣는다(시험 대상은 옵션 · 공백 읽기)
    const sys = (code: string, name: string) => pg.owner.db.insert(schema.systems).values({ code, name, dbms: 'PostgreSQL', schemaName: code.toLowerCase() });
    it('옵션은 사용 중지 · 삭제 보관 시스템까지 이름 순 · 상태 · 영구 삭제 시각, 결재 공백은 영역이 있는 사용 중 시스템의 빈 단계', async () => {
      await sys('ZZA', '가나 시스템');
      await sys('ZZB', '다라 시스템');
      await sys('ZZC', '마바 시스템');
      await pg.owner.db.update(schema.systems).set({ off: true }).where(eq(schema.systems.code, 'ZZB'));
      const purge = new Date(Date.now() + 10 * 86_400_000);
      await pg.owner.db.update(schema.systems).set({ deletedAt: new Date(), purgeAt: purge }).where(eq(schema.systems.code, 'ZZC'));
      const o = await get('/api/v1/user-system-options');
      expect(o.status).toBe(200);
      const items = o.body.items as Array<{ code: string; name: string; state: string; purgeAt: string | null }>;
      const mine = items.filter((i) => i.code.startsWith('ZZ'));
      expect(mine).toEqual([
        { code: 'ZZA', name: '가나 시스템', state: 'active', purgeAt: null },
        { code: 'ZZB', name: '다라 시스템', state: 'stopped', purgeAt: null },
        { code: 'ZZC', name: '마바 시스템', state: 'deleted', purgeAt: purge.toISOString() },
      ]);
      const names = items.map((i) => i.name);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'ko')));

      await pg.owner.db.insert(schema.areas).values({ systemCode: 'ZZA', name: '공백영역' });
      await pg.owner.db.insert(schema.areas).values({ systemCode: 'ZZB', name: '중지영역' });
      const g = await get('/api/v1/approval-gaps');
      expect(g.status).toBe(200);
      // ZZA에는 DA가 없다(adm 계정은 결재 역할 없음) — 모델 확정 결재선 전부가 공백
      expect((g.body.gaps as Array<{ code: string }>).find((x) => x.code === 'ZZA')).toEqual({ code: 'ZZA', name: '가나 시스템', steps: ['da', 'final'] });
      // 영역 없는 시스템 · 사용 중지 · 삭제 보관은 싣지 않는다
      expect((g.body.gaps as Array<{ code: string }>).map((x) => x.code)).not.toContain('ZZB');
    });

    it('권한 — 모델러는 옵션 · 공백 모두 403', async () => {
      await mk('opt.mod', { roles: ['modeler'] });
      const c = await login('opt.mod');
      expect((await get('/api/v1/user-system-options', c)).status).toBe(403);
      expect((await get('/api/v1/approval-gaps', c)).status).toBe(403);
    });
  });
});
