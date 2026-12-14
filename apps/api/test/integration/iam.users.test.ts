import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { verify } from '@node-rs/argon2';
import { eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Role } from '@neodb/domain';
import { PW, addUser, appUrl, sessionCount, startApi, userRow, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-05 통합 — 설정 › 사용자 API를 실제 DB(Testcontainers · 앱 계정 neodb_app)로: 등록 → 임시 비밀번호 로그인(변경 전용 세션) ·
// 회수(역할 빼기 · 담당 줄이기 · 중지 · 초기화 → 대상의 기존 세션 401) · 높은 역할(기관 담당자 확인 요청 — T-P4-102) · 자기 보호 · 역할별 403 ·
// 감사 같은 트랜잭션(감사 실패 → 사용자 변경도 롤백) · 응답 · 로그에 임시 비밀번호 · pw_hash 없음.
// 마지막 Admin 경합은 iam.users.race.test.ts. 추적표에 T-P1-05 배정 행이 없어 시험 제목에 [ID]를 붙이지 않는다.

const USERS = '/api/v1/users';
const UR = schema.userRoles, US = schema.userSystems, AE = schema.auditEvents;

interface MkUser { roles?: Role[]; systems?: string[]; status?: 'active' | 'stopped' | 'locked'; auth?: 'local' | 'sso'; until?: string | null; name?: string }

describe('통합: 설정 › 사용자 API(T-P1-05)', () => {
  let pg: TestPg;
  let api: TestApi;
  let admin = ''; // adm1 세션

  /** 화면 필수 칸(회사 · 부서 · 전화)이 채워진 사용자 — 비밀번호 PW */
  async function mk(id: string, o: MkUser = {}): Promise<string> {
    await addUser(pg.db, { id, roles: o.roles ?? [], status: o.status, until: o.until ?? null });
    await pg.db.update(schema.users).set({ company: '시험회사', org: '시험팀', phone: '010-0000-0000', name: o.name ?? `시험 ${id}`, auth: o.auth ?? 'local' }).where(eq(schema.users.id, id));
    for (const systemCode of o.systems ?? ['RQMS']) await pg.db.insert(US).values({ userId: id, systemCode });
    return id;
  }
  const login = async (id: string, pw = PW) => {
    const r = await api.login(id, pw);
    expect(r.status, `${id} 로그인`).toBe(200);
    return r.cookie!;
  };
  const get = (path: string, cookie = admin) => api.call('GET', `${USERS}${path}`, { cookie });
  const post = (path: string, body?: unknown, cookie = admin) => api.call('POST', `${USERS}${path}`, { cookie, body: body ?? {} });
  const patch = (id: string, body: unknown, cookie = admin) => api.call('PATCH', `${USERS}/${id}`, { cookie, body });
  const rolesOf = async (id: string) => (await pg.db.select({ r: UR.role }).from(UR).where(eq(UR.userId, id))).map((x) => x.r).sort();
  const systemsOf = async (id: string) => (await pg.db.select({ s: US.systemCode }).from(US).where(eq(US.userId, id))).map((x) => x.s).sort();
  const audits = async (id: string) =>
    (await pg.db.select({ act: AE.act, why: AE.why, target: AE.target, kind: AE.kind, actorId: AE.actorId }).from(AE).where(like(AE.target, `%(${id})`)).orderBy(AE.id));
  const newUser = (id: string, o: Record<string, unknown> = {}) => ({
    id, company: '한국데이터', org: '데이터팀', name: `새 ${id}`, phone: '010-1234-5678', mail: `${id}@example.co.kr`, roles: ['modeler'], systems: ['RQMS'], ...o,
  });
  const reason = (r: Reply) => (r.body.detail as { reason?: string } | undefined)?.reason;

  beforeAll(async () => {
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    await mk('adm1', { roles: ['admin'], systems: ['전체'], name: '관리자일' });
    await mk('adm2', { roles: ['admin'], systems: ['전체'] });
    admin = await login('adm1');
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('API는 앱 계정(neodb_app)으로 붙는다', async () => {
    expect((await api.pool.query('select current_user as u')).rows[0].u).toBe('neodb_app');
  });

  describe('높은 역할 — 기관 담당자 확인 요청(D-017 · T-P4-102 — 임시 409 needs_owner_confirm 대체)', () => {
    const AR = schema.adminRequests;
    const reqOf = async (target: string) => pg.db.select().from(AR).where(eq(AR.target, target));

    it('[D-017][N-01] 사용 중 기관 담당자가 0명이면 첫 기관 담당자는 바로 — 감사 ‘사용자 등록’ + ‘첫 기관 담당자 지정’, 두 번째부터는 확인 요청(역할은 아직 없음)', async () => {
      const r = await post('', newUser('owner.one', { roles: ['owner'] }));
      expect(r.status).toBe(201);
      expect(r.body.adminRequest).toBeNull();
      expect(await rolesOf('owner.one')).toEqual(['owner']);
      expect((await audits('owner.one')).map((a) => [a.act, a.kind])).toEqual([['사용자 등록', 'admin'], ['첫 기관 담당자 지정', 'admin']]);

      // 막 등록한 기관 담당자는 임시 비밀번호라 확인할 수 없다(canUser) — 확인할 사람이 없으면 409 no_confirmer, 아무것도 저장하지 않는다
      const none = await post('', newUser('owner.two', { roles: ['owner'] }));
      expect(none.status).toBe(409);
      expect(reason(none)).toBe('no_confirmer');
      expect((await pg.db.select().from(schema.users).where(eq(schema.users.id, 'owner.two'))).length).toBe(0);
      // 첫 로그인에서 비밀번호를 바꾼 것과 같게(임시 비밀번호 해제)
      await pg.db.update(schema.users).set({ pwTemp: false, pwTempUntil: null }).where(eq(schema.users.id, 'owner.one'));
      const again = await post('', newUser('owner.two', { roles: ['owner'] }));
      expect(again.status, JSON.stringify(again.body)).toBe(201);
      expect(again.body.adminRequest).toMatchObject({ kind: 'role_grant', no: expect.stringMatching(/^AR-\d{3}$/) });
      expect(again.body.user).toMatchObject({ id: 'owner.two', roles: [], pendingRoles: ['owner'] });
      expect(await rolesOf('owner.two')).toEqual([]);
      const [q] = await reqOf('owner.two');
      expect(q).toMatchObject({ kind: 'role_grant', status: 'wait', requester: 'adm1', before: { roles: [], systems: ['RQMS'], areas: [] }, after: { roles: ['owner'], systems: ['RQMS'], areas: [] } });
      expect((await audits('owner.two')).map((a) => a.act)).toEqual(['사용자 등록']);
    });

    it('[D-017][R-03] 높은 역할이 든 등록 — 낮은 역할만 저장하고 높은 역할은 확인 요청(adminRequest · pendingRoles)', async () => {
      const r = await post('', newUser('high.new', { roles: ['modeler', 'da'] }));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.adminRequest).toMatchObject({ kind: 'role_grant' });
      expect(r.body.user).toMatchObject({ roles: ['modeler'], pendingRoles: ['da'] });
      expect(await rolesOf('high.new')).toEqual(['modeler']);
      expect((await get('/high.new')).body).toMatchObject({ roles: ['modeler'], pendingRoles: ['da'] });
    });

    it('[D-017][R-03] 수정으로 높은 역할 더하기 — 같이 보낸 칸은 저장 · 역할은 확인 요청, 대기 중에 또 넓히면 409 pending_exists(아무것도 저장 안 함). 빼기 · 줄이기는 바로 + 세션 회수', async () => {
      await mk('biz1', { roles: ['biz'], systems: ['ERP', 'RQMS'] });
      const add = await patch('biz1', { roles: ['biz', 'da'], phone: '02-111-2222' });
      expect(add.status, JSON.stringify(add.body)).toBe(200);
      expect(add.body).toMatchObject({ changed: true, adminRequest: { kind: 'role_grant' }, user: { roles: ['biz'], phone: '02-111-2222', pendingRoles: ['da'] } });
      const widen = await patch('biz1', { systems: ['ERP', 'FIN', 'RQMS'], phone: '02-333-4444' });
      expect(widen.status).toBe(409);
      expect(reason(widen)).toBe('pending_exists');
      expect(await userRow(pg.db, 'biz1')).toMatchObject({ phone: '02-111-2222', sessRev: 0 });
      expect(await systemsOf('biz1')).toEqual(['ERP', 'RQMS']);

      const c = await login('biz1');
      const reduce = await patch('biz1', { systems: ['RQMS'] });
      expect(reduce.status).toBe(200);
      expect(reduce.body).toMatchObject({ changed: true, adminRequest: null, user: { systems: ['RQMS'] } });
      expect((await api.me(c)).status).toBe(401);
      const remove = await patch('biz1', { roles: [], viewOnly: true });
      expect(remove.status).toBe(200);
      expect(await rolesOf('biz1')).toEqual([]);
      expect((await audits('biz1')).map((a) => a.act)).toEqual(['사용자 정보 수정', '담당 시스템 변경', '역할 변경']);
    });

    it('[BH-settings-110][TP4104-04][D-141] 사용자 목록 · 상세의 확인 대기 여부(pendingWait) — 담당 넓히기도, 요청을 만든 Admin이 아닌 다른 Admin에게도 · 요청 ID · 내용 · 신청자는 싣지 않음', async () => {
      await mk('biz2', { roles: ['biz'], systems: ['ERP'] });
      const widen = await patch('biz2', { systems: ['ERP', 'FIN'] });
      expect(widen.status, JSON.stringify(widen.body)).toBe(200);
      expect(widen.body).toMatchObject({ adminRequest: { kind: 'role_widen' }, user: { pendingRoles: [], pendingWait: true } });
      const other = await login('adm2');
      const list = await get('?limit=200', other);
      expect(list.status, JSON.stringify(list.body)).toBe(200);
      const items = list.body.items as Record<string, unknown>[];
      const row = items.find((u) => u.id === 'biz2')!;
      expect(row).toMatchObject({ pendingRoles: [], pendingWait: true });
      expect(Object.keys(row).filter((k) => /request|requester/i.test(k))).toEqual([]);
      expect(items.find((u) => u.id === 'adm2')).toMatchObject({ pendingWait: false });
      expect((await get('/biz2', other)).body).toMatchObject({ pendingWait: true });
    });
  });

  describe('등록 · 임시 비밀번호', () => {
    it('등록 → 201 · 임시 비밀번호는 응답에 한 번(no-store) · argon2 해시만 저장 · 24시간 · 그 비밀번호로 로그인하면 변경 전용 세션', async () => {
      const r = await post('', newUser('New.User', { mail: 'New.User@Example.co.kr' }));
      expect(r.status).toBe(201);
      expect(r.headers['cache-control']).toBe('no-store');
      const pw = r.body.tempPassword as string;
      expect(pw).toHaveLength(12);
      expect(r.body.user).toMatchObject({
        id: 'new.user', mail: 'new.user@example.co.kr', roles: ['modeler'], systems: ['RQMS'], kind: 'in', until: null, status: 'active',
        auth: 'local', pwTemp: true, fails: 0, lastLogin: null, viewScope: null,
      });
      for (const k of ['pwHash', 'sessRev', 'password', 'tempPassword']) expect(r.body.user).not.toHaveProperty(k);
      expect(r.raw).not.toMatch(/pwHash|pw_hash|sessRev|sess_rev|argon2/);

      const row = await userRow(pg.db, 'new.user');
      expect(row.pwHash).toMatch(/^\$argon2/);
      expect(await verify(row.pwHash!, pw)).toBe(true);
      expect(row.pwTemp).toBe(true);
      const hours = (row.pwTempUntil!.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(23.9);
      expect(hours).toBeLessThanOrEqual(24);

      const [reg] = await audits('new.user');
      expect(reg).toMatchObject({ act: '사용자 등록', kind: 'admin', actorId: 'adm1', target: '새 New.User (new.user)', why: '한국데이터 · 데이터팀 · 내부 · 역할 모델러 · 담당 RQMS' });
      expect(JSON.stringify(await audits('new.user'))).not.toContain(pw);

      const first = await api.login('new.user', pw);
      expect(first.body).toEqual({ ok: true, pwChangeRequired: true, pwChangeReason: 'temp', pwDays: 90 });
      expect((await api.me(first.cookie!)).body).toMatchObject({ id: 'new.user', pwChangeRequired: true });
      const blocked = await get('', first.cookie!);
      expect(blocked.status).toBe(403); // 변경 전용 세션 — 비밀번호를 바꾸기 전에는 다른 요청이 막힌다
    });

    it('ID 중복(대소문자 무시) · 삭제된 계정의 예약 ID · 이메일 중복(대소문자 무시)은 409 CONFLICT_DUPLICATE(field)', async () => {
      const dupId = await post('', newUser('NEW.user', { mail: 'other1@example.co.kr' }));
      expect(dupId.status).toBe(409);
      expect(dupId.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'id', message: '등록하지 않았습니다. 같은 ID가 이미 있습니다. 다른 값을 입력하세요' });

      await pg.db.insert(schema.reservedIds).values({ id: 'gone.user' });
      const reserved = await post('', newUser('Gone.User'));
      expect(reserved.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'id', detail: { reason: 'reserved_id' } });

      const dupMail = await post('', newUser('mail.dup', { mail: 'NEW.USER@example.co.kr' }));
      expect(dupMail.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'mail' });

      await mk('mail.edit');
      const editMail = await patch('mail.edit', { mail: 'New.User@example.co.kr' });
      expect(editMail.status).toBe(409);
      expect(editMail.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'mail' });
    });

    it('입력 검사는 HTTP에서도 같다 — ID 형식 · 외주 기한 없음 · 할당 영역 id 형식(T-P2-605)', async () => {
      expect((await post('', newUser('1bad'))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'id' });
      expect((await post('', newUser('out.user', { kind: 'out' }))).body).toMatchObject({ code: 'VALIDATION_REQUIRED_SELECT', field: 'until' });
      expect((await post('', newUser('area.user', { areas: ['A1'] }))).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'areas' });
      expect((await post('', newUser('out.ok', { kind: 'out', until: '2027-06-30' }))).status).toBe(201);
    });
  });

  describe('권한 — 역할별 결과(admin만 · 나머지 403)', () => {
    const DENIED: Array<[string, Role[]]> = [['da', ['da']], ['owner', ['owner']], ['auditor', ['auditor']], ['modeler', ['modeler']], ['biz', ['biz']], ['조회만', []]];
    it.each(DENIED)('%s 세션은 목록 · 상세 · 등록 · 수정 · 계정 관리가 모두 403(가드)', async (who, roles) => {
      const id = await mk(`deny.${who === '조회만' ? 'view' : who}`, { roles });
      const c = await login(id);
      const results = [
        await get('', c), await get('/adm2', c), await post('', newUser(`x.${id}`), c), await patch('adm2', { phone: '02-123-4567' }, c),
        await post('/adm2/password-reset', {}, c), await post('/adm2/unlock', {}, c), await post('/adm2/stop', { why: '퇴사' }, c), await post('/adm2/resume', {}, c),
      ];
      for (const r of results) {
        expect(r.status).toBe(403);
        expect(String(r.body.code).toUpperCase()).toBe('FORBIDDEN'); // 가드의 소문자 code는 F-138(이 작업에서 고치지 않음)
      }
      expect(await rolesOf('adm2')).toEqual(['admin']);
    });

    it('admin은 200 · 로그인 안 하면 401', async () => {
      expect((await get('')).status).toBe(200);
      expect((await get('/adm2')).status).toBe(200);
      expect((await api.call('GET', USERS)).status).toBe(401);
    });
  });

  describe('자기 보호 — 자기 역할 · 담당 · 소속 · 계정 상태는 스스로 바꿀 수 없다', () => {
    it('자기 역할 · 담당 · 소속 변경과 계정 관리는 403 FORBIDDEN_SELF_ROLE_CHANGE, 연락처 · 이름은 바꿀 수 있다', async () => {
      // 시드 계정처럼 필수 칸(전화)이 빈 사람도 자기 역할 변경은 입력 검사(400)보다 먼저 403이다
      await pg.db.update(schema.users).set({ phone: '' }).where(eq(schema.users.id, 'adm1'));
      for (const body of [{ roles: ['admin', 'modeler'] }, { roles: [], viewOnly: true }, { systems: ['RQMS'] }, { kind: 'out', until: '2027-01-01' }]) {
        const r = await patch('adm1', body);
        expect(r.status).toBe(403);
        expect(r.body).toEqual({ code: 'FORBIDDEN_SELF_ROLE_CHANGE', message: '자기 역할은 스스로 바꿀 수 없습니다' });
      }
      for (const [path, body] of [['/adm1/stop', { why: '퇴사' }], ['/adm1/password-reset', {}], ['/adm1/unlock', {}], ['/adm1/resume', {}]] as const) {
        expect((await post(path, body)).body).toMatchObject({ code: 'FORBIDDEN_SELF_ROLE_CHANGE' });
      }
      const ok = await patch('adm1', { phone: '02-123-4567', roles: ['admin'], systems: ['전체'] }); // 같은 값은 바뀐 것이 아니다
      expect(ok.status).toBe(200);
      expect(ok.body).toMatchObject({ changed: true, user: { phone: '02-123-4567', roles: ['admin'] } });
      expect((await audits('adm1')).map((a) => [a.act, a.why])).toEqual([['사용자 정보 수정', '전화번호 수정']]);
      expect((await api.me(admin)).status).toBe(200); // 정보 수정은 세션을 끝내지 않는다
    });
  });

  describe('수정 · 회수 — 대상의 기존 세션', () => {
    it('역할을 빼면 sess_rev가 오르고 세션 행이 지워져 대상의 기존 세션이 401', async () => {
      await mk('rev.role', { roles: ['modeler'] });
      const c = await login('rev.role');
      const r = await patch('rev.role', { roles: [], viewOnly: true });
      expect(r.body).toMatchObject({ changed: true, user: { roles: [] } });
      expect((await api.me(c)).status).toBe(401);
      expect((await userRow(pg.db, 'rev.role')).sessRev).toBe(1);
      expect(await sessionCount(pg.db, 'rev.role')).toBe(0);
      expect((await audits('rev.role')).map((a) => [a.act, a.why, a.kind])).toEqual([['역할 변경', '역할 모델러 → 조회만', 'admin']]);
    });

    it('낮은 역할을 더하면 세션은 그대로(sess_rev 그대로)', async () => {
      await mk('rev.add', { roles: [] });
      const c = await login('rev.add');
      expect((await patch('rev.add', { roles: ['modeler'] })).status).toBe(200);
      expect((await api.me(c)).body).toMatchObject({ id: 'rev.add', roles: ['modeler'] });
      expect((await userRow(pg.db, 'rev.add')).sessRev).toBe(0);
    });

    it('담당 시스템을 줄이면 401 · 넓히면(낮은 역할) 세션 그대로', async () => {
      await mk('rev.sys', { roles: ['modeler'], systems: ['ERP', 'RQMS'] });
      const c = await login('rev.sys');
      expect((await patch('rev.sys', { systems: ['ERP', 'FIN', 'RQMS'] })).status).toBe(200);
      expect((await api.me(c)).status).toBe(200);
      expect((await patch('rev.sys', { systems: ['RQMS'] })).status).toBe(200);
      expect((await api.me(c)).status).toBe(401);
      expect((await audits('rev.sys')).map((a) => a.act)).toEqual(['담당 시스템 변경', '담당 시스템 변경']);
    });

    it('바뀐 것이 없으면 changed: false — 쓰기 · 감사 없음 · 404', async () => {
      await mk('same.user');
      const r = await patch('same.user', { phone: '010-0000-0000', roles: [], viewOnly: true });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ changed: false });
      expect(await audits('same.user')).toEqual([]);
      expect((await patch('nobody', { phone: '02-123-4567' })).body).toMatchObject({ code: 'NOT_FOUND' });
      expect((await get('/nobody')).status).toBe(404);
    });

    it('소속 · 기한 · 조회 범위 변경 — 감사 act · why 전 → 후', async () => {
      await mk('acct.user', { roles: ['modeler'] });
      const r = await patch('acct.user', { kind: 'out', until: '2027-01-31' });
      expect(r.body).toMatchObject({ user: { kind: 'out', until: '2027-01-31', viewScope: null } });
      expect((await audits('acct.user')).map((a) => [a.act, a.why])).toEqual([['소속 · 기한 · 조회 범위 변경', '내부 · 조회 기관 전체 → 외주 · 기한 2027-01-31 · 조회 담당 시스템']]);
    });
  });

  describe('계정 관리 — 초기화 · 잠금 해제 · 중지 · 다시 사용', () => {
    it('사용 중지: 사유 필수(400) → 중지 · 세션 401 · 감사 사유 · 다시 중지 409 · 다시 사용 · 다시 사용 409', async () => {
      await mk('stop.user', { roles: ['modeler'] });
      const c = await login('stop.user');
      expect((await post('/stop.user/stop', {})).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'why' });
      const r = await post('/stop.user/stop', { why: ' 퇴사 ' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ id: 'stop.user', status: 'stopped' });
      expect((await api.me(c)).status).toBe(401);
      expect(await sessionCount(pg.db, 'stop.user')).toBe(0);
      expect(reason(await post('/stop.user/stop', { why: '또' }))).toBe('already_stopped');
      expect((await api.login('stop.user', PW)).status).toBe(401);
      const back = await post('/stop.user/resume');
      expect(back.body).toMatchObject({ status: 'active', fails: 0, lockUntil: null });
      expect(reason(await post('/stop.user/resume'))).toBe('not_stopped');
      expect((await audits('stop.user')).map((a) => [a.act, a.why])).toEqual([['계정 사용 중지', '퇴사'], ['계정 다시 사용', '']]);
    });

    it('비밀번호 초기화: 새 임시 비밀번호 한 번(no-store) · 옛 세션 · 옛 비밀번호 401 · 새 비밀번호는 변경 전용 · 잠김이면 풀린다', async () => {
      await mk('reset.user', { roles: ['modeler'] });
      const c = await login('reset.user');
      await pg.db.update(schema.users).set({ status: 'locked', fails: 5, lockUntil: new Date(Date.now() + 600_000) }).where(eq(schema.users.id, 'reset.user'));
      const r = await post('/reset.user/password-reset');
      expect(r.status).toBe(200);
      expect(r.headers['cache-control']).toBe('no-store');
      const pw = r.body.tempPassword as string;
      expect(pw).toHaveLength(12);
      expect(r.body.user).toMatchObject({ status: 'active', fails: 0, lockUntil: null, pwTemp: true });
      expect((await api.me(c)).status).toBe(401);
      expect((await userRow(pg.db, 'reset.user')).sessRev).toBe(1);
      expect((await api.login('reset.user', PW)).status).toBe(401);
      expect((await api.login('reset.user', pw)).body).toEqual({ ok: true, pwChangeRequired: true, pwChangeReason: 'temp', pwDays: 90 });
      const [a] = await audits('reset.user');
      expect(a).toMatchObject({ act: '비밀번호 초기화', why: '임시 비밀번호 발급(24시간) · 기존 세션 종료' });
      expect(JSON.stringify(a)).not.toContain(pw);
    });

    // TP4G6S7-07 — 만료값을 직접 넣지 않고 초기화 API로 발급한 임시 비밀번호로 본다: 발급 시각(pwAt)에서 정확히 24시간 · 그 직전까지 로그인 · 그 시각부터 거절.
    // 만료는 DB 시계로 발급되고 API(같은 프로세스)의 Date.now()로 판정하므로 Date만 가짜 시계로 옮긴다(타이머 · 입출력은 그대로)
    it('[BH-settings-131] 초기화로 발급한 임시 비밀번호 — 발급 시각 + 24시간 경계: 1초 전 로그인 · 경계 · 뒤는 AUTH_TEMP_PASSWORD_EXPIRED', async () => {
      await mk('reset.exp', { roles: ['da'] });
      const r = await post('/reset.exp/password-reset');
      expect(r.status).toBe(200);
      const pw = r.body.tempPassword as string;
      const row = await userRow(pg.db, 'reset.exp');
      expect(row.pwTemp).toBe(true);
      expect(row.pwTempUntil!.getTime() - row.pwAt!.getTime(), '유효기간 = 발급 시각 + 24시간').toBe(24 * 3_600_000);
      const until = row.pwTempUntil!.getTime();
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        vi.setSystemTime(until - 1000);
        expect((await api.login('reset.exp', pw)).body, '24시간 1초 전').toEqual({ ok: true, pwChangeRequired: true, pwChangeReason: 'temp', pwDays: 90 });
        for (const at of [until, until + 1000, until + 3_600_000]) {
          vi.setSystemTime(at);
          const x = await api.login('reset.exp', pw);
          expect(x.status, `발급 + 24시간 ${(at - until) / 1000}초`).toBe(401);
          expect(x.body).toMatchObject({ code: 'AUTH_TEMP_PASSWORD_EXPIRED' });
        }
      } finally {
        vi.useRealTimers();
      }
      // 만료 뒤에도 계정은 그대로(임시 비밀번호 상태) — 다시 초기화해야 한다
      expect((await userRow(pg.db, 'reset.exp')).pwTemp).toBe(true);
    });

    it('[BH-settings-131] 비밀번호 초기화 알림 — 본인 ‘비밀번호가 초기화됐습니다’ · 결재 역할(da · owner · auditor)이면 다른 활성 기관 담당자에게 ‘결재 역할 계정 비밀번호 초기화 — 이름’(목업 settings.html 717)', async () => {
      const N = schema.notifications;
      const notes = async (id: string) => pg.db.select({ kind: N.kind, title: N.title, body: N.body, href: N.href }).from(N).where(eq(N.userId, id)).orderBy(N.id);
      await mk('own.a', { roles: ['owner'], systems: ['RQMS'] });
      await mk('own.stop', { roles: ['owner'], systems: ['RQMS'], status: 'stopped' });
      await mk('da.reset', { roles: ['da'], name: '시험 결재자' });
      await mk('mod.reset', { roles: ['modeler'] });
      expect((await post('/da.reset/password-reset')).status).toBe(200);
      expect(await notes('da.reset')).toEqual([{ kind: 'sys', title: '비밀번호가 초기화됐습니다', body: '관리자일이(가) 초기화 · 본인이 요청하지 않았다면 보안 담당에게 알리세요', href: '/mypage#security' }]);
      expect(await notes('own.a')).toEqual([{ kind: 'sys', title: '결재 역할 계정 비밀번호 초기화 — 시험 결재자', body: '관리자일 · 본인이 첫 로그인해 바꾸기 전에는 결재 역할이 열리지 않습니다', href: '/audit' }]);
      // 중지된 기관 담당자 · 기관 담당자가 아닌 사람(Admin 본인 · 다른 Admin)은 받지 않는다
      for (const id of ['own.stop', 'adm1', 'adm2', 'mod.reset']) expect(await notes(id), id).toEqual([]);
      // 결재 역할이 아닌 계정 — 본인 알림만, 기관 담당자에게는 없다
      expect((await post('/mod.reset/password-reset')).status).toBe(200);
      expect((await notes('mod.reset')).map((n) => n.title)).toEqual(['비밀번호가 초기화됐습니다']);
      expect(await notes('own.a')).toHaveLength(1);
      // 같은 계정을 다시 초기화하면 다시 알린다(업무 키가 겹쳐 건너뛰지 않음)
      expect((await post('/da.reset/password-reset')).status).toBe(200);
      expect(await notes('da.reset')).toHaveLength(2);
      expect(await notes('own.a')).toHaveLength(2);
    });

    it('SSO 계정 초기화는 409(sso_account) · 잠기지 않은 계정 잠금 해제는 409(not_locked) · 없는 사용자 404', async () => {
      await mk('sso.user', { auth: 'sso' });
      expect(reason(await post('/sso.user/password-reset'))).toBe('sso_account');
      await mk('unlock.user');
      expect(reason(await post('/unlock.user/unlock'))).toBe('not_locked');
      await pg.db.update(schema.users).set({ status: 'locked', fails: 5, lockUntil: new Date(Date.now() + 600_000) }).where(eq(schema.users.id, 'unlock.user'));
      const r = await post('/unlock.user/unlock');
      expect(r.body).toMatchObject({ status: 'active', fails: 0, lockUntil: null });
      expect((await audits('unlock.user')).map((x) => x.act)).toEqual(['계정 잠금 해제']);
      for (const p of ['/nobody/unlock', '/nobody/resume', '/nobody/password-reset']) expect((await post(p)).status).toBe(404);
      expect((await post('/nobody/stop', { why: '퇴사' })).status).toBe(404);
    });
  });

  describe('목록 · 상세', () => {
    it('찾기(이름 · ID · 회사 · 부서 · LIKE 문자는 글자 그대로) · 상태 · 키셋 페이지 · 깨진 커서 400 · 마지막 접속', async () => {
      await mk('list.a', { name: '목록 100%_사람' });
      await mk('list.b');
      await mk('list.c', { status: 'locked' });
      await mk('list.soon', { until: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10) });
      const byQ = await get('?q=list.');
      expect((byQ.body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.a', 'list.b', 'list.c', 'list.soon']);
      expect(((await get('?q=100%25_')).body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.a']);
      expect(((await get('?q=1_0')).body.items as unknown[]).length).toBe(0); // _는 글자 그대로(아무 한 글자가 아니다 — 100과 맞지 않는다)
      expect(((await get('?q=list.&status=locked')).body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.c']);
      expect(((await get('?q=list.&status=soon')).body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.soon']);

      const p1 = await get('?q=list.&limit=2');
      expect((p1.body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.a', 'list.b']);
      const p2 = await get(`?q=list.&limit=2&cursor=${p1.body.nextCursor as string}`);
      expect((p2.body.items as Array<{ id: string }>).map((u) => u.id)).toEqual(['list.c', 'list.soon']);
      expect(p2.body.nextCursor).toBeNull();
      expect((await get(`?q=other&cursor=${p1.body.nextCursor as string}`)).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
      expect((await get('?cursor=broken')).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });

      const all = await get('?limit=200');
      expect(all.raw).not.toMatch(/pwHash|pw_hash|sessRev|sess_rev|argon2/);
      const items = all.body.items as Array<{ id: string; lastLogin: string | null }>;
      expect(items.find((u) => u.id === 'adm1')!.lastLogin).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(items.find((u) => u.id === 'list.b')!.lastLogin).toBeNull();
      expect((await get('/list.a')).body).toMatchObject({ id: 'list.a', name: '목록 100%_사람', company: '시험회사', org: '시험팀' });
    });
  });

  describe('감사는 같은 트랜잭션 — 감사 쓰기 실패 = 사용자 변경도 롤백 + 500 SERVER_AUDIT_FAILED', () => {
    beforeAll(async () => {
      // 시험용 트리거는 소유 계정으로 — 앱 계정(neodb_app)은 DDL 권한이 없다. 트리거는 앱 계정의 INSERT에서 그대로 터진다
      await pg.owner.pool.query(`
        create function audit.it_iam_fail() returns trigger language plpgsql as $$
        begin
          if new.target like '%(af.%' then raise exception '감사 쓰기 실패(시험)'; end if;
          return new;
        end $$;
        create trigger it_iam_fail before insert on audit.events for each row execute function audit.it_iam_fail();`);
    });

    it('역할 빼기 + 감사 실패 → 500 · 역할 · sess_rev · 세션 그대로', async () => {
      await mk('af.role', { roles: ['modeler'] });
      const c = await login('af.role');
      const r = await patch('af.role', { roles: [], viewOnly: true });
      expect(r.status).toBe(500);
      expect(r.headers['x-request-id']).toBeTruthy();
      expect(r.body).toEqual({ code: 'SERVER_AUDIT_FAILED', message: '감사 로그를 남기지 못했습니다 — 저장하지 않았습니다(원래대로 되돌렸습니다)', requestId: r.headers['x-request-id'] }); // 5xx 본문 요청 ID = 머리(TP116F-01)
      expect(await rolesOf('af.role')).toEqual(['modeler']);
      expect((await userRow(pg.db, 'af.role')).sessRev).toBe(0);
      expect((await api.me(c)).status).toBe(200);
    });

    it('등록 · 중지 · 초기화 + 감사 실패 → 500 · 아무것도 남지 않는다 · 응답에 임시 비밀번호 없음', async () => {
      const r = await post('', newUser('af.new'));
      expect(r.status).toBe(500);
      expect(r.headers['x-request-id']).toBeTruthy();
      expect(r.body).toEqual({ code: 'SERVER_AUDIT_FAILED', message: '감사 로그를 남기지 못했습니다 — 등록하지 않았습니다(원래대로 되돌렸습니다)', requestId: r.headers['x-request-id'] }); // 5xx 본문 요청 ID = 머리(TP116F-01)
      expect(r.raw).not.toContain('tempPassword');
      expect((await pg.db.select().from(schema.users).where(eq(schema.users.id, 'af.new'))).length).toBe(0);
      expect(await rolesOf('af.new')).toEqual([]);

      await mk('af.stop', { roles: ['modeler'] });
      expect((await post('/af.stop/stop', { why: '퇴사' })).status).toBe(500);
      expect(await userRow(pg.db, 'af.stop')).toMatchObject({ status: 'active', sessRev: 0 });

      const before = (await userRow(pg.db, 'af.stop')).pwHash;
      const reset = await post('/af.stop/password-reset');
      expect(reset.status).toBe(500);
      expect(reset.raw).not.toContain('tempPassword');
      expect((await userRow(pg.db, 'af.stop')).pwHash).toBe(before);
    });
  });

  it('로그(stdout · stderr)에 임시 비밀번호 · 해시가 남지 않는다', async () => {
    const seen: string[] = [];
    const out = process.stdout.write.bind(process.stdout), err = process.stderr.write.bind(process.stderr);
    const tap = (orig: typeof out) => ((chunk: unknown, ...rest: unknown[]) => { seen.push(String(chunk)); return (orig as (...a: unknown[]) => boolean)(chunk, ...rest); }) as typeof out;
    process.stdout.write = tap(out);
    process.stderr.write = tap(err);
    let pws: string[] = [];
    try {
      const a = await post('', newUser('log.user'));
      const b = await post('/log.user/password-reset');
      pws = [a.body.tempPassword as string, b.body.tempPassword as string];
    } finally {
      process.stdout.write = out;
      process.stderr.write = err;
    }
    expect(pws.every((p) => typeof p === 'string' && p.length === 12)).toBe(true);
    const text = seen.join('');
    for (const p of pws) expect(text).not.toContain(p);
    expect(text).not.toMatch(/argon2/);
  });
});
