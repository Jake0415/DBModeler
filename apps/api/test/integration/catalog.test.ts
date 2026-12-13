import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, like } from 'drizzle-orm';
import { schema } from '@neodb/db';
// 운영 시드(기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 판) — @neodb/db 색인에 아직 내보내지 않아 파일에서 바로(packages 수정 금지)
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import { DEFAULT_LOGICAL_TYPES, type Role } from '@neodb/domain';
import { defaultTypeMap } from '@neodb/rules';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-404 통합 — catalog API(시스템 · 업무 영역 · 타입 매핑 · 명명 미리보기)를 실제 DB(Testcontainers · 앱 계정 neodb_app)로:
// 등록 → 기본 타입 매핑 · 감사(같은 트랜잭션) · 이름/코드 409 · dbms 400 · rev 경합 409 · 영역 → ver 1 edit(트리거) · 이름 중복(같은 시스템만) ·
// 담당 밖 403 FORBIDDEN_SCOPE · 조회 범위 밖 시스템은 목록에서 빠짐 · 401 · 403(비밀번호 변경 세션) · 9개 시험 계정 역할별 결과.

const SYS = schema.systems, AREA = schema.areas, MV = schema.modelVersions, TM = schema.typeMaps, AE = schema.auditEvents, US = schema.userSystems, NT = schema.namingTemplates;
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';

interface MkUser { roles?: Role[]; systems?: string[]; kind?: 'in' | 'out' | 'aud'; temp?: boolean }
/** 9개 시험 계정(@neodb/domain TEST_ACCOUNTS와 같은 역할 · 담당) + 임시 비밀번호 DA */
const ACCOUNTS: Record<string, MkUser> = {
  tadm: { roles: ['admin'], systems: ['전체'] },
  tda: { roles: ['da'], systems: ['ERP'] },
  tda2: { roles: ['da'], systems: ['RQMS'] },
  tmod: { roles: ['modeler'], systems: ['ERP'], kind: 'out' },
  tmodin: { roles: ['modeler'], systems: ['ERP'] },
  town: { roles: ['owner'], systems: ['ERP'] },
  taud: { roles: ['auditor'], systems: ['ERP'], kind: 'aud' },
  tview: { roles: [], systems: [] },
  tbiz: { roles: ['biz'], systems: ['ERP'] },
};

describe('통합: catalog API(T-P2-404)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function mk(id: string, o: MkUser): Promise<void> {
    await addUser(pg.db, { id, roles: o.roles ?? [], temp: o.temp });
    await pg.db.update(schema.users).set({ kind: o.kind ?? 'in', name: `시험 ${id}` }).where(eq(schema.users.id, id));
    for (const systemCode of o.systems ?? []) await pg.db.insert(US).values({ userId: id, systemCode });
  }
  async function req(method: Method, url: string, o: { who?: string; body?: unknown; ifMatch?: string | number; idem?: boolean } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = String(o.ifMatch);
    if (o.idem !== false && method === 'POST') headers['idempotency-key'] = `k-${Math.random()}`;
    const res = await api.app.inject({
      method, url: `/api/v1${url}`, headers,
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
      ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const sysBody = (code: string, o: Record<string, unknown> = {}) => ({ code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase(), ...o });
  const createSystem = async (code: string, o: Record<string, unknown> = {}) => {
    const r = await req('POST', '/systems', { who: 'tadm', body: sysBody(code, o) });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r;
  };
  const createArea = (code: string, name: string, who = 'tadm', extra: Record<string, unknown> = {}) => req('POST', `/systems/${code}/areas`, { who, body: { name, ...extra } });
  const auditsOf = async (target: string) => pg.db.select({ act: AE.act, why: AE.why, actorId: AE.actorId, sysCode: AE.sysCode, before: AE.before, after: AE.after }).from(AE).where(like(AE.target, `%${target}%`)).orderBy(AE.id);

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    for (const [id, o] of Object.entries(ACCOUNTS)) await mk(id, o);
    await mk('tdatmp', { roles: ['da'], systems: ['ERP'], temp: true });
    for (const id of Object.keys(ACCOUNTS)) {
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    const t = await api.login('tdatmp', PW);
    ck.tdatmp = t.cookie!;
    await createSystem('ERP', { name: '통합ERP' });
    await createSystem('RQMS', { name: '요구사항관리', dbms: 'PostgreSQL', dbmsVersion: '16' });
    await createSystem('HR', { name: '인사', dbms: 'MySQL' });
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  describe('시스템 등록 · 정보', () => {
    it('[R-11] 등록 → 201 · 기본 명명 판 · 같은 트랜잭션의 기본 타입 매핑(rules.defaultTypeMap) · 감사 ‘시스템 등록’', async () => {
      const r = await createSystem('CRM', { name: '고객관리', finalModel: false, description: '고객' });
      expect(r.body).toMatchObject({ code: 'CRM', name: '고객관리', description: '고객', dbms: 'Oracle', dbmsVersion: '19c', schema: 'crm', finalModel: false, rev: 1, namingRef: { id: 'default', ver: 1 } });
      expect(r.headers.etag).toBe('1');
      const [m] = await pg.db.select().from(TM).where(eq(TM.systemCode, 'CRM'));
      expect(m!.rules).toEqual(defaultTypeMap('Oracle', DEFAULT_LOGICAL_TYPES));
      const a = await auditsOf('(CRM)');
      expect(a).toHaveLength(1);
      expect(a[0]).toMatchObject({ act: '시스템 등록', actorId: 'tadm', sysCode: 'CRM', why: 'Oracle 19c · 스키마 crm — DBMS는 바꿀 수 없음 · Oracle 기본 타입 매핑', before: null });
    });

    it('등록 입력 거부 — 코드 형식 400 · 이름 · 스키마 필수 · DBMS 고르기 · 모르는 칸 400', async () => {
      const bad = async (body: unknown, code: string, field: string) => {
        const r = await req('POST', '/systems', { who: 'tadm', body });
        expect(r.status, JSON.stringify(r.body)).toBe(400);
        expect(r.body).toMatchObject({ code, field });
      };
      await bad(sysBody('erp1'), 'VALIDATION_FORMAT', 'code');
      await bad(sysBody('A'), 'VALIDATION_FORMAT', 'code');
      await bad(sysBody('NEW1', { name: '   ' }), 'VALIDATION_REQUIRED_INPUT', 'name');
      await bad(sysBody('NEW1', { schema: '' }), 'VALIDATION_REQUIRED_INPUT', 'schema');
      await bad({ code: 'NEW1', name: 'n', schema: 's' }, 'VALIDATION_REQUIRED_SELECT', 'dbms');
      await bad(sysBody('NEW1', { dbms: 'DB2' }), 'VALIDATION_FORMAT', 'dbms');
      // [F-415][T-P3-008] 기본 스키마 = DDL 식별자 규칙(따옴표 없는 식별자 · Oracle 30바이트 · 예약어)
      await bad(sysBody('NEW1', { schema: 'my schema' }), 'VALIDATION_FORMAT', 'schema');
      await bad(sysBody('NEW1', { dbms: 'Oracle', schema: 's'.repeat(31) }), 'VALIDATION_FORMAT', 'schema');
      await bad(sysBody('NEW1', { extra: 1 }), 'VALIDATION_MALFORMED', 'extra');
      expect(await pg.db.select().from(SYS).where(eq(SYS.code, 'NEW1'))).toHaveLength(0);
    });

    it('이름 · 코드 겹침 409 CONFLICT_DUPLICATE — 같은 코드 · 같은 이름 · 다른 코드와 같은 이름 · 다른 이름과 같은 코드(삭제 보관 중 코드 포함)', async () => {
      const dup = async (body: unknown, field: string) => {
        const r = await req('POST', '/systems', { who: 'tadm', body });
        expect(r.status, JSON.stringify(r.body)).toBe(409);
        expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field });
      };
      await dup(sysBody('ERP', { name: '다른이름' }), 'code');
      await dup(sysBody('ERP2', { name: '통합ERP' }), 'name');
      await dup(sysBody('ERP3', { name: 'RQMS' }), 'name');
      await pg.db.update(SYS).set({ name: 'ZZNAME' }).where(eq(SYS.code, 'HR'));
      await dup(sysBody('ZZNAME', { name: '새 이름' }), 'code');
      await pg.db.update(SYS).set({ name: '인사' }).where(eq(SYS.code, 'HR'));
      // 삭제 보관 중(deleted_at) 시스템의 코드도 다시 못 쓴다 — 기본 키
      await createSystem('OLD', { name: '옛 시스템' });
      await pg.owner.db.update(SYS).set({ deletedAt: new Date(), purgeAt: new Date(Date.now() + 30 * 86_400_000) }).where(eq(SYS.code, 'OLD'));
      await dup(sysBody('OLD', { name: '옛 시스템 다시' }), 'code');
      // 삭제 보관 중 시스템의 이름은 쓸 수 있다(살아 있는 것끼리만 유일)
      expect((await req('POST', '/systems', { who: 'tadm', body: sysBody('OLD2', { name: '옛 시스템' }) })).status).toBe(201);
    });

    it('정보 수정 — If-Match rev · 바뀐 것 없으면 저장 · 감사 없음 · 본문 dbms 400 · rev 어긋남 409 · 이름 겹침 409', async () => {
      const g = await req('GET', '/systems/HR', { who: 'tadm' });
      expect(g.status).toBe(200);
      const rev = g.body.rev as number;
      expect((await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev, body: { dbms: 'Oracle' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'dbms' });
      expect((await req('PATCH', '/systems/HR', { who: 'tadm', body: { name: 'x' } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'If-Match' });
      // [F-415][T-P3-008] 스키마 수정도 그 시스템 DBMS의 식별자 규칙으로
      expect((await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev, body: { schema: 'hr db' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'schema' });
      const same = await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev, body: { name: '인사' } });
      expect(same.status).toBe(200);
      expect(same.body.rev).toBe(rev);
      expect(await auditsOf('(HR)')).toHaveLength(1); // 등록 한 줄뿐
      const ok = await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: `"${rev}"`, body: { name: '인사관리', dbmsVersion: '8.0' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ name: '인사관리', dbmsVersion: '8.0', dbms: 'MySQL', rev: rev + 1 });
      const a = (await auditsOf('(HR)')).at(-1)!;
      expect(a).toMatchObject({ act: '시스템 정보 수정', why: '인사 · MySQL 19c · hr ·  → 인사관리 · MySQL 8.0 · hr · ', before: { name: '인사', dbmsVersion: '19c' }, after: { name: '인사관리', dbmsVersion: '8.0' } });
      const st = await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev, body: { name: '또 바꿈' } });
      expect(st.status).toBe(409);
      expect(st.body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const dupName = await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev + 1, body: { name: '통합ERP' } });
      expect(dupName.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
      expect((await req('PATCH', '/systems/HR', { who: 'tadm', ifMatch: rev + 1, body: { name: 'ERP' } })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
    });

    it('명명 템플릿 — namingTemplateErrors 통과해야 저장 · 바꾸면 새 판(sys-코드) · 감사 ‘설정 변경 — 명명 템플릿’ · 최종 승인 칸 감사 ‘설정 변경 — 결재선’', async () => {
      const g = await req('GET', '/systems/RQMS', { who: 'tadm' });
      const rev = g.body.rev as number;
      const naming = { table: 'TB_%(EntityStdName)', pk: '%(TableName)_PK', fk: '%(ChildTable)_FK%(Seq)', index: '%(TableName)_IX%(Seq)' };
      const broken = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: rev, body: { naming: { ...naming, pk: '%(Nope)_PK' } } });
      expect(broken.status).toBe(400);
      expect(broken.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'naming.pk', detail: { reason: '모르는 자리표시: %(Nope)' } });
      const empty = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: rev, body: { naming: { ...naming, fk: ' ' } } });
      expect(empty.body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'naming.fk' });
      // 모델 확정 최종 승인 끄기는 확인 요청(T-P4-102 · F-322) — 명명 템플릿은 바로, 최종 승인 칸은 기관 담당자 확인 뒤
      const ok = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: rev, body: { naming, finalModel: false, why: '소규모' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ naming, namingRef: { id: 'sys-RQMS', ver: 1 }, finalModel: true, rev: rev + 1, adminRequest: { kind: 'policy_loosen' } });
      const cf = await req('POST', `/admin-requests/${(ok.body.adminRequest as { id: string }).id}/confirm`, { who: 'town', ifMatch: 1 });
      expect(cf.status, JSON.stringify(cf.body)).toBe(200);
      expect((await req('GET', '/systems/RQMS', { who: 'tadm' })).body).toMatchObject({ finalModel: false, rev: rev + 2 });
      const ok2 = await req('PATCH', '/systems/RQMS', { who: 'tadm', ifMatch: rev + 2, body: { naming: { ...naming, table: 'T_%(EntityStdName)' } } });
      expect(ok2.body).toMatchObject({ namingRef: { id: 'sys-RQMS', ver: 2 } });
      expect((await pg.db.select().from(NT).where(eq(NT.id, 'sys-RQMS'))).map((r) => [r.ver, r.tablePattern])).toEqual([[1, 'TB_%(EntityStdName)'], [2, 'T_%(EntityStdName)']]);
      const acts = (await auditsOf('(RQMS)')).map((x) => x.act);
      expect(acts).toEqual(['시스템 등록', '설정 변경 — 명명 템플릿', '설정 변경 — 결재선', '설정 변경 — 명명 템플릿']);
      const fin = (await auditsOf('(RQMS)'))[2]!;
      expect(fin).toMatchObject({ before: { finalModel: true }, after: { finalModel: false } });
    });

    it('감사 쓰기 실패 → 500 SERVER_AUDIT_FAILED · 시스템 · 타입 매핑 둘 다 없음(같은 트랜잭션)', async () => {
      await pg.owner.pool.query(`
        create function audit.it_cat_fail() returns trigger language plpgsql as $$
        begin if new.target like '%(AF%' then raise exception '감사 쓰기 실패(시험)'; end if; return new; end $$;
        create trigger it_cat_fail before insert on audit.events for each row execute function audit.it_cat_fail();`);
      try {
        const r = await req('POST', '/systems', { who: 'tadm', body: sysBody('AFX', { name: '감사실패' }) });
        expect(r.status).toBe(500);
        expect(r.body).toMatchObject({ code: 'SERVER_AUDIT_FAILED' });
        expect(await pg.db.select().from(SYS).where(eq(SYS.code, 'AFX'))).toHaveLength(0);
        expect(await pg.db.select().from(TM).where(eq(TM.systemCode, 'AFX'))).toHaveLength(0);
      } finally {
        await pg.owner.pool.query('drop trigger it_cat_fail on audit.events; drop function audit.it_cat_fail();');
      }
    });
  });

  describe('조회 범위 · 직접 조회', () => {
    it('[R-11][R-18] 목록 — 조회 범위 밖 시스템은 빠지고(403 아님) 담당 시스템이 먼저', async () => {
      const codes = async (who: string) => {
        const r = await req('GET', '/systems', { who });
        expect(r.status).toBe(200);
        return (r.body.items as Array<{ code: string }>).map((x) => x.code);
      };
      expect(await codes('tmod')).toEqual(['ERP']); // 외주 모델러 — 조회 범위 = 담당 시스템
      expect(await codes('taud')).toEqual(['ERP']);
      const all = await codes('tmodin'); // 내부 — 기관 전체, 담당(ERP) 먼저 → 이름
      expect(all[0]).toBe('ERP');
      expect(all).toEqual(expect.arrayContaining(['CRM', 'HR', 'RQMS', 'OLD2']));
      expect(all).not.toContain('OLD'); // 삭제 보관 중은 빠진다
      expect((await codes('tda2'))[0]).toBe('RQMS');
      expect(await codes('tview')).toContain('ERP');
      // 담당 없는 계정은 이름(한국어 순)만 — DB 정렬 규칙(en_US.utf8)과 상관없이
      const names = ((await req('GET', '/systems', { who: 'tview' })).body.items as Array<{ name: string }>).map((x) => x.name);
      expect(names).toEqual([...names].sort(new Intl.Collator('ko').compare));
      expect(names.indexOf('고객관리')).toBeLessThan(names.indexOf('통합ERP'));
    });

    it('목록 페이지 — limit · nextCursor · 깨진 cursor 400', async () => {
      const p1 = await req('GET', '/systems?limit=2', { who: 'tadm' });
      expect((p1.body.items as unknown[]).length).toBe(2);
      expect(typeof p1.body.nextCursor).toBe('string');
      const p2 = await req('GET', `/systems?limit=2&cursor=${p1.body.nextCursor as string}`, { who: 'tadm' });
      expect((p2.body.items as Array<{ code: string }>)[0]!.code).not.toBe((p1.body.items as Array<{ code: string }>)[1]!.code);
      expect((await req('GET', '/systems?cursor=%%%', { who: 'tadm' })).body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
      expect((await req('GET', '/systems?limit=0', { who: 'tadm' })).status).toBe(400);
    });

    it('[R-11] 직접 조회 — 범위 밖은 존재와 상관없이 403 FORBIDDEN_SCOPE, 범위 안 없음 404', async () => {
      expect((await req('GET', '/systems/RQMS', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/systems/NOPE', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/systems/NOPE', { who: 'tmodin' })).status).toBe(404);
      expect((await req('GET', '/systems/RQMS/areas', { who: 'taud' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/systems/RQMS/type-map', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/areas/00000000-0000-4000-8000-000000000000', { who: 'tmod' })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('GET', '/areas/00000000-0000-4000-8000-000000000000', { who: 'tmodin' })).status).toBe(404);
      expect((await req('GET', '/areas/not-a-uuid', { who: 'tadm' })).status).toBe(404);
    });

    it('미로그인 401 AUTH_REQUIRED · 비밀번호 변경 세션 403 SESSION_PASSWORD_CHANGE_REQUIRED', async () => {
      expect((await req('GET', '/systems')).body).toMatchObject({ code: 'AUTH_REQUIRED' });
      expect((await req('GET', '/systems')).status).toBe(401);
      const t = await req('GET', '/systems', { who: 'tdatmp' });
      expect(t.status).toBe(403);
      expect(t.body).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
      expect((await req('POST', '/systems/ERP/areas', { who: 'tdatmp', body: { name: 'x' } })).body).toMatchObject({ code: 'SESSION_PASSWORD_CHANGE_REQUIRED' });
    });
  });

  describe('업무 영역', () => {
    it('[R-19][R-20] 만들기 → 201 · ver 1 edit(트리거, 같은 트랜잭션) · 이름 앞뒤 공백 정리 · 감사 ‘업무 영역 만들기’', async () => {
      const r = await createArea('ERP', '  인사관리  ', 'tda');
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ systemCode: 'ERP', name: '인사관리', description: '', owner: null, off: false, rev: 1, version: { ver: 1, state: 'edit', baseVer: null, rev: 1 } });
      const v = await pg.db.select().from(MV).where(eq(MV.areaId, r.body.id as string));
      expect(v.map((x) => [x.ver, x.state])).toEqual([[1, 'edit']]);
      expect((await auditsOf(`(${r.body.id as string})`))[0]).toMatchObject({ act: '업무 영역 만들기', actorId: 'tda', sysCode: 'ERP' });
      const g = await req('GET', `/areas/${r.body.id as string}`, { who: 'tmod' });
      expect(g.status).toBe(200);
      expect(g.body.version).toMatchObject({ ver: 1, state: 'edit' });
      const list = await req('GET', '/systems/ERP/areas', { who: 'taud' });
      expect((list.body.items as Array<{ name: string }>).map((x) => x.name)).toContain('인사관리');
    });

    it('이름 비면 400 · 같은 시스템 살아 있는 이름 중복 409 · 다른 시스템은 허용', async () => {
      expect((await createArea('ERP', '   ', 'tadm')).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'name' });
      expect((await createArea('ERP', '회계', 'tmodin')).status).toBe(201);
      const d = await createArea('ERP', ' 회계 ', 'tadm');
      expect(d.status).toBe(409);
      expect(d.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
      expect((await createArea('RQMS', '회계', 'tda2')).status).toBe(201);
    });

    it('[R-20] 담당 시스템 밖 403 FORBIDDEN_SCOPE · 없는 시스템(범위 안 Admin) 404 · 역할 없음 403 FORBIDDEN', async () => {
      expect((await createArea('RQMS', '밖', 'tda')).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await createArea('RQMS', '밖', 'tmod')).status).toBe(403);
      expect((await createArea('NOPE', '없음', 'tadm')).status).toBe(404);
      for (const who of ['town', 'taud', 'tview', 'tbiz']) {
        const r = await createArea('ERP', `금지-${who}`, who);
        expect(r.status, who).toBe(403);
        expect(r.body.code, who).toBe('FORBIDDEN');
      }
    });

    it('[R-20] 이름 · 설명 · 담당 수정 — 모델러(담당) · Admin 200, DA 403 · rev 경합 409 · 담당 자격 없음 400 · 바뀐 것 없으면 저장 없음', async () => {
      const a = (await createArea('ERP', '구매', 'tmodin')).body;
      const id = a.id as string;
      expect((await req('PATCH', `/areas/${id}`, { who: 'tda', ifMatch: 1, body: { name: 'x' } })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('PATCH', `/areas/${id}`, { who: 'tbiz', ifMatch: 1, body: { name: 'x' } })).status).toBe(403);
      const noop = await req('PATCH', `/areas/${id}`, { who: 'tmod', ifMatch: 1, body: { name: '구매' } });
      expect(noop.status).toBe(200);
      expect(noop.body.rev).toBe(1);
      const bad = await req('PATCH', `/areas/${id}`, { who: 'tmod', ifMatch: 1, body: { owner: 'tda' } }); // DA는 model.edit 없음
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' });
      expect((await req('PATCH', `/areas/${id}`, { who: 'tmod', ifMatch: 1, body: { owner: 'tda2' } })).body).toMatchObject({ field: 'owner' });
      const ok = await req('PATCH', `/areas/${id}`, { who: 'tmod', ifMatch: 1, body: { name: '구매관리', description: '구매', owner: 'tmodin' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ name: '구매관리', description: '구매', owner: 'tmodin', rev: 2 });
      expect((await auditsOf(`(${id})`)).at(-1)).toMatchObject({ act: '업무 영역 정보 수정', why: '이름 구매 → 구매관리 · 설명 — → 구매 · 담당 — → 시험 tmodin' });
      expect((await req('PATCH', `/areas/${id}`, { who: 'tadm', ifMatch: 1, body: { owner: null } })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
      const adm = await req('PATCH', `/areas/${id}`, { who: 'tadm', ifMatch: 2, body: { owner: null } });
      expect(adm.body).toMatchObject({ owner: null, rev: 3 });
      expect((await req('PATCH', `/areas/${id}`, { who: 'tadm', ifMatch: 3, body: { name: '회계' } })).body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'name' });
    });
  });

  describe('타입 매핑 · 명명 미리보기', () => {
    it('조회 — 이 시스템에 쓰는 논리 타입 · 규칙(저장 안 된 칸은 DBMS 기본) · rev', async () => {
      const r = await req('GET', '/systems/ERP/type-map', { who: 'tmod' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ systemCode: 'ERP', dbms: 'Oracle', rev: 1 });
      expect(r.body.rules).toEqual(defaultTypeMap('Oracle', DEFAULT_LOGICAL_TYPES));
      expect(r.headers.etag).toBe('1');
    });

    it('수정 — DA(담당) 200 · Admin 403 · 담당 밖 DA 403 SCOPE · 잘못된 규칙 400(field = 축약명) · 사유 필수 · rev 409 · 감사', async () => {
      const ab = Object.keys(defaultTypeMap('Oracle', DEFAULT_LOGICAL_TYPES)).find((k) => DEFAULT_LOGICAL_TYPES.find((t) => t.ab === k)?.arg === 'n')!;
      const rules = { [ab]: [{ lo: 1, hi: 4000, t: 'VARCHAR2(n)' }, { lo: 4001, hi: null, t: 'CLOB' }] };
      expect((await req('PUT', '/systems/ERP/type-map', { who: 'tadm', ifMatch: 1, body: { rules, reason: 'r' } })).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await req('PUT', '/systems/ERP/type-map', { who: 'tda2', ifMatch: 1, body: { rules, reason: 'r' } })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      expect((await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: 1, body: { rules } })).body).toMatchObject({ code: 'VALIDATION_REQUIRED_INPUT', field: 'reason' });
      const overlap = await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: 1, body: { rules: { [ab]: [{ lo: 1, hi: 10, t: 'VARCHAR2(n)' }, { lo: 5, hi: null, t: 'CLOB' }] }, reason: 'r' } });
      expect(overlap.status).toBe(400);
      expect(overlap.body).toMatchObject({ code: 'VALIDATION_FORMAT', field: ab });
      expect((await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: 1, body: { rules: { ZZ: [] }, reason: 'r' } })).body).toMatchObject({ field: 'ZZ' });
      const ok = await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: 1, body: { rules, reason: '긴 글 CLOB' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ rev: 2 });
      expect((ok.body.rules as Record<string, unknown>)[ab]).toEqual(rules[ab]);
      expect((await auditsOf(`ERP · ${ab}`)).at(-1)).toMatchObject({ act: '데이터 타입 — 시스템 매핑 저장', why: '긴 글 CLOB', actorId: 'tda', sysCode: 'ERP' });
      expect((await req('PUT', '/systems/ERP/type-map', { who: 'tda', ifMatch: 1, body: { rules, reason: 'r' } })).body).toMatchObject({ code: 'CONFLICT_STALE_REVISION' });
    });

    it('명명 미리보기 — 저장 없음 · 길이 넘음은 warn · 깨진 템플릿 400', async () => {
      const before = (await pg.db.select().from(SYS).where(eq(SYS.code, 'ERP')))[0]!;
      const template = { table: '%(EntityStdName)%(ClassSuffix)', pk: '%(TableName)_PRIMARY_KEY_CONSTRAINT_NAME', fk: '%(ChildTable)_%(ParentTable)_FK%(Seq)', index: '%(TableName)_IX%(Seq)' };
      const r = await req('POST', '/systems/ERP/naming-preview', { who: 'tview', body: { template, samples: [{ entityStdName: 'CUST', classSuffix: '_M', parents: ['ORG'], indexCount: 1 }] } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({ dbms: 'Oracle', after: template });
      const rows = r.body.rows as Array<{ kind: string; before: string; after: string; changed: boolean; warn: string | null }>;
      expect(rows.map((x) => x.kind)).toEqual(['table', 'pk', 'fk', 'index']);
      expect(rows[1]).toMatchObject({ before: 'CUST_M_PK', after: 'CUST_M_PRIMARY_KEY_CONSTRAINT_NAME', changed: true });
      expect(rows[1]!.warn).toBeTruthy();
      expect(rows[0]!.warn).toBeNull();
      expect((await req('POST', '/systems/ERP/naming-preview', { who: 'tview', body: { template: { ...template, table: '%(X)' } } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'template.table' });
      const dflt = await req('POST', '/systems/ERP/naming-preview', { who: 'tview', body: { template } });
      expect((dflt.body.rows as unknown[]).length).toBeGreaterThan(0);
      const after = (await pg.db.select().from(SYS).where(eq(SYS.code, 'ERP')))[0]!;
      expect(after.rev).toBe(before.rev);
      expect((await req('POST', '/systems/RQMS/naming-preview', { who: 'tmod', body: { template } })).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    });
  });

  describe('9개 시험 계정 역할별 결과(권한 영향 표)', () => {
    it('[R-19][R-20] 시스템 등록 · 영역 만들기 · 영역 정보 · 타입 매핑 수정 — 계정별 상태 코드', async () => {
      const got: Record<string, Record<string, string>> = {};
      let n = 0;
      for (const who of Object.keys(ACCOUNTS)) {
        n++;
        const sys = await req('POST', '/systems', { who, body: sysBody(`MX${n}`, { name: `매트릭스${n}` }) });
        const area = await createArea('ERP', `행렬-${who}`, who);
        const target = (await createArea('ERP', `대상-${who}`, 'tadm')).body.id as string;
        const info = await req('PATCH', `/areas/${target}`, { who, ifMatch: 1, body: { description: who } });
        const tmRev = ((await req('GET', '/systems/ERP/type-map', { who: 'tadm' })).body.rev as number);
        const tm = await req('PUT', '/systems/ERP/type-map', { who, ifMatch: tmRev, body: { rules: {}, reason: who } });
        const fmt = (r: Reply) => `${r.status}${r.status >= 400 ? ` ${r.body.code as string}` : ''}`;
        got[who] = { sys: fmt(sys), area: fmt(area), info: fmt(info), tm: fmt(tm) };
      }
      expect(got).toEqual({
        tadm: { sys: '201', area: '201', info: '200', tm: '403 FORBIDDEN' },
        tda: { sys: '403 FORBIDDEN', area: '201', info: '403 FORBIDDEN', tm: '200' },
        tda2: { sys: '403 FORBIDDEN', area: '403 FORBIDDEN_SCOPE', info: '403 FORBIDDEN', tm: '403 FORBIDDEN_SCOPE' },
        tmod: { sys: '403 FORBIDDEN', area: '201', info: '200', tm: '403 FORBIDDEN' },
        tmodin: { sys: '403 FORBIDDEN', area: '201', info: '200', tm: '403 FORBIDDEN' },
        town: { sys: '403 FORBIDDEN', area: '403 FORBIDDEN', info: '403 FORBIDDEN', tm: '403 FORBIDDEN' },
        taud: { sys: '403 FORBIDDEN', area: '403 FORBIDDEN', info: '403 FORBIDDEN', tm: '403 FORBIDDEN' },
        tview: { sys: '403 FORBIDDEN', area: '403 FORBIDDEN', info: '403 FORBIDDEN', tm: '403 FORBIDDEN' },
        tbiz: { sys: '403 FORBIDDEN', area: '403 FORBIDDEN', info: '403 FORBIDDEN', tm: '403 FORBIDDEN' },
      });
      expect(await pg.db.select().from(AREA).where(and(eq(AREA.systemCode, 'ERP'), like(AREA.name, '행렬-%')))).toHaveLength(4);
    });
  });
  describe('수정 1 — 잠금 뒤 재검사(TP2404-02) · 쪽 경계(TP2404-03)', () => {
    /** 다른 연결이 행 잠금을 잡은 동안 요청을 보내고, 요청이 잠금을 기다리는 것을 확인한 뒤 between()을 커밋하고 잠금을 푼다 */
    async function whileLocked(lockSql: string, args: unknown[], send: () => Promise<Reply>, between: () => Promise<unknown>): Promise<Reply> {
      const holder = await pg.pool.connect();
      try {
        await holder.query('begin');
        const holderPid = (await holder.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid;
        await holder.query(lockSql, args);
        const p = send();
        // 요청 세션 = pg_blocking_pids(pid)에 이 시험의 잠금 보유 세션 PID가 든 세션 — 요청이 바로 이 잠금에 막혔는지 직접 확인
        const blocked = async () => (await pg.pool.query<{ pid: number }>('select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [holderPid])).rows.map((r) => r.pid);
        for (let i = 0; i < 100 && (await blocked()).length < 1; i++) await new Promise((r) => setTimeout(r, 50));
        const [reqPid] = await blocked();
        expect(reqPid, '요청이 시험의 업무 잠금을 기다려야 한다').toBeDefined();
        expect((await pg.pool.query<{ b: number[] }>('select pg_blocking_pids($1) as b', [reqPid])).rows[0]!.b).toContain(holderPid);
        await between();
        await holder.query('commit');
        return await p;
      } finally {
        await holder.query('rollback').catch(() => undefined); // 실패 경로에서 잠금을 남기지 않음(커밋 뒤에는 효과 없음)
        holder.release();
      }
    }
    async function login(id: string, o: MkUser): Promise<void> {
      await mk(id, o);
      const r = await api.login(id, PW);
      expect(r.status).toBe(200);
      ck[id] = r.cookie!;
    }

    it('업무 영역 수정 — 잠금 대기 중 역할 회수 → 잠금을 얻은 뒤 재검사로 403 FORBIDDEN_STALE_PERMISSION · 아무것도 안 바뀜 · 감사 없음', async () => {
      await login('trv1', { roles: ['modeler'], systems: ['ERP'] });
      const id = (await createArea('ERP', '경합영역1', 'tadm')).body.id as string;
      const r = await whileLocked('select 1 from catalog.areas where id = $1 for update', [id],
        () => req('PATCH', `/areas/${id}`, { who: 'trv1', ifMatch: 1, body: { name: '경합영역1-바뀜' } }),
        () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'trv1')));
      expect(r.status, JSON.stringify(r.body)).toBe(403);
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      const [row] = await pg.db.select({ name: AREA.name, rev: AREA.rev }).from(AREA).where(eq(AREA.id, id));
      expect(row).toEqual({ name: '경합영역1', rev: 1 });
      expect((await auditsOf(`(${id})`)).map((a) => a.act)).toEqual(['업무 영역 만들기']);
    });

    it('업무 영역 수정 — 잠금 대기 중 담당 시스템 회수 → 403 FORBIDDEN_STALE_PERMISSION', async () => {
      await login('trv2', { roles: ['modeler'], systems: ['ERP'] });
      const id = (await createArea('ERP', '경합영역2', 'tadm')).body.id as string;
      const r = await whileLocked('select 1 from catalog.areas where id = $1 for update', [id],
        () => req('PATCH', `/areas/${id}`, { who: 'trv2', ifMatch: 1, body: { description: '바뀜' } }),
        () => pg.db.delete(US).where(eq(US.userId, 'trv2')));
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      expect((await pg.db.select({ d: AREA.description }).from(AREA).where(eq(AREA.id, id)))[0]!.d).toBe('');
    });

    it('타입 매핑 수정 — 잠금 대기 중 세션 회수(sess_rev 올림) → 401 SESSION_REVOKED · 매핑 그대로', async () => {
      await login('trv3', { roles: ['da'], systems: ['ERP'] });
      const before = (await req('GET', '/systems/ERP/type-map', { who: 'trv3' })).body;
      const ab = Object.keys(before.rules as object)[0]!;
      const r = await whileLocked('select 1 from types.type_maps where system_code = $1 for update', ['ERP'],
        () => req('PUT', '/systems/ERP/type-map', { who: 'trv3', ifMatch: before.rev as number, body: { rules: { [ab]: (before.rules as Record<string, unknown>)[ab] }, reason: '경합' } }),
        () => pg.db.update(schema.users).set({ sessRev: 99 }).where(eq(schema.users.id, 'trv3')));
      expect(r.status, JSON.stringify(r.body)).toBe(401);
      expect(r.body).toMatchObject({ code: 'SESSION_REVOKED' });
      expect((await pg.db.select({ rev: TM.rev }).from(TM).where(eq(TM.systemCode, 'ERP')))[0]!.rev).toBe(before.rev);
    });

    it('시스템 정보 수정 — 잠금 대기 중 Admin 역할 회수 → 403 · 회수가 없으면 같은 경로로 200(대조)', async () => {
      await login('trv4', { roles: ['admin'], systems: ['전체'] });
      const cur = (await req('GET', '/systems/HR', { who: 'trv4' })).body;
      const ok = await whileLocked('select 1 from catalog.systems where code = $1 for update', ['HR'],
        () => req('PATCH', '/systems/HR', { who: 'trv4', ifMatch: cur.rev as number, body: { description: '대조' } }), async () => undefined);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      const r = await whileLocked('select 1 from catalog.systems where code = $1 for update', ['HR'],
        () => req('PATCH', '/systems/HR', { who: 'trv4', ifMatch: ok.body.rev as number, body: { description: '회수 뒤' } }),
        () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'trv4')));
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      expect((await pg.db.select({ d: SYS.description }).from(SYS).where(eq(SYS.code, 'HR')))[0]!.d).toBe('대조');
    });

    it('[TP2404-R1-01] 영역 만들기 — 시스템 행 잠금 대기 중 역할 회수 → 잠금을 얻은 뒤 재검사로 403 · 영역 행 없음 · 감사 없음', async () => {
      await login('trv5', { roles: ['modeler'], systems: ['ERP'] });
      const r = await whileLocked('select 1 from catalog.systems where code = $1 for update', ['ERP'],
        () => createArea('ERP', '경합영역5', 'trv5'),
        () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'trv5')));
      expect(r.status, JSON.stringify(r.body)).toBe(403);
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      expect(await pg.db.select({ id: AREA.id }).from(AREA).where(eq(AREA.name, '경합영역5'))).toEqual([]);
      expect(await auditsOf('경합영역5')).toEqual([]);
    });

    it('[TP2404-R1-01] 영역 만들기 — 시스템 단위 업무 잠금(FOR NO KEY UPDATE)과 직렬화 · 회수가 없으면 같은 경로로 201(대조)', async () => {
      await login('trv6', { roles: ['modeler'], systems: ['ERP'] });
      const r = await whileLocked('select 1 from catalog.systems where code = $1 for no key update', ['ERP'], () => createArea('ERP', '경합영역6', 'trv6'), async () => undefined);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
    });

    it('[TP2404-R1-02] 타입 매핑 수정(매핑 행 없음) — 시스템 단위 업무 잠금 대기 중 역할 회수 → 403 · 매핑 행을 만들지 않음', async () => {
      await createSystem('TMX', { name: '매핑없음' });
      await pg.owner.db.delete(TM).where(eq(TM.systemCode, 'TMX'));
      await login('trv7', { roles: ['da'], systems: ['TMX'] });
      const before = (await req('GET', '/systems/TMX/type-map', { who: 'trv7' })).body;
      const ab = Object.keys(before.rules as object)[0]!;
      const body = { rules: { [ab]: (before.rules as Record<string, unknown>)[ab] }, reason: '경합' };
      const r = await whileLocked('select 1 from catalog.systems where code = $1 for no key update', ['TMX'],
        () => req('PUT', '/systems/TMX/type-map', { who: 'trv7', ifMatch: 1, body }),
        () => pg.db.delete(schema.userRoles).where(eq(schema.userRoles.userId, 'trv7')));
      expect(r.status, JSON.stringify(r.body)).toBe(403);
      expect(r.body).toMatchObject({ code: 'FORBIDDEN_STALE_PERMISSION' });
      expect(await pg.db.select({ rev: TM.rev }).from(TM).where(eq(TM.systemCode, 'TMX'))).toEqual([]);
    });

    it('[TP2404-R1-02] 타입 매핑 수정(매핑 행 없음) — 재검사 통과 뒤 행을 만들어 저장 200 · rev 2 · 감사', async () => {
      await login('trv8', { roles: ['da'], systems: ['TMX'] });
      const before = (await req('GET', '/systems/TMX/type-map', { who: 'trv8' })).body;
      const ab = Object.keys(before.rules as object)[0]!;
      const list = (before.rules as Record<string, unknown[]>)[ab]!;
      const r = await req('PUT', '/systems/TMX/type-map', { who: 'trv8', ifMatch: 1, body: { rules: { [ab]: list }, reason: '행 없음 저장' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const [row] = await pg.db.select({ rev: TM.rev }).from(TM).where(eq(TM.systemCode, 'TMX'));
      expect(row).toEqual({ rev: 2 });
      expect((await auditsOf('TMX · ')).map((a) => a.act)).toEqual(['데이터 타입 — 시스템 매핑 저장']);
    });

    /** limit을 바꿔 가며 끝까지 넘긴 결과가 한 번에 받은 목록과 같아야 한다(빠짐 · 겹침 없음) */
    async function walk(url: string, who: string, key: 'code' | 'id'): Promise<void> {
      const all = ((await req('GET', `${url}?limit=200`, { who })).body.items as Array<Record<string, string>>).map((x) => x[key]);
      for (const limit of [1, 2, 3]) {
        const got: string[] = [];
        let cursor: string | null = null;
        for (let i = 0; i < 100; i++) {
          const r = await req('GET', `${url}?limit=${limit}${cursor ? `&cursor=${cursor}` : ''}`, { who });
          expect(r.status, JSON.stringify(r.body)).toBe(200);
          got.push(...(r.body.items as Array<Record<string, string>>).map((x) => x[key]!));
          cursor = r.body.nextCursor as string | null;
          if (!cursor) break;
        }
        expect(got, `limit ${limit}`).toEqual(all);
        expect(new Set(got).size).toBe(got.length);
      }
    }

    it('[R-18] 시스템 목록 쪽 경계 — 담당/비담당 경계 · 정렬상 같은 이름(NFC/NFD)에서 빠짐 · 겹침 없음, 순서 = 담당 먼저 → 이름 → 코드', async () => {
      const same = '동명시스템';
      await createSystem('PGB', { name: same.normalize('NFC') });
      await createSystem('PGA', { name: same.normalize('NFD') }); // 바이트는 달라 저장되지만 한국어 정렬에서는 같은 이름 → 코드로 가른다
      await createSystem('PGC', { name: '가나다' });
      await login('tpg', { roles: ['modeler'], systems: ['PGC', 'PGB'] });
      const items = (await req('GET', '/systems?limit=200', { who: 'tpg' })).body.items as Array<{ code: string; name: string }>;
      expect(items.slice(0, 2).map((x) => x.code)).toEqual(['PGC', 'PGB']); // 담당 먼저(그 안에서 이름 순)
      const rest = items.slice(2);
      const ko = new Intl.Collator('ko');
      expect(rest.map((x) => x.code)).toEqual([...rest].sort((a, b) => ko.compare(a.name, b.name) || (a.code < b.code ? -1 : 1)).map((x) => x.code));
      expect(rest.findIndex((x) => x.code === 'PGA')).toBeGreaterThanOrEqual(0); // 비담당 PGA는 이름이 같은 PGB(담당)와 떨어져 비담당 쪽에
      await walk('/systems', 'tpg', 'code');
      await walk('/systems', 'tadm', 'code');
    });

    it('업무 영역 목록 쪽 경계 — 정렬상 같은 이름(NFC/NFD)은 id로 갈라 빠짐 · 겹침 없음', async () => {
      for (const n of ['나영역', '가영역'.normalize('NFC'), '가영역'.normalize('NFD'), '다영역']) expect((await createArea('PGC', n, 'tadm')).status).toBe(201);
      const items = (await req('GET', '/systems/PGC/areas?limit=200', { who: 'tpg' })).body.items as Array<{ id: string; name: string }>;
      expect(items.map((x) => x.name.normalize('NFC'))).toEqual(['가영역', '가영역', '나영역', '다영역']);
      expect(items[0]!.id < items[1]!.id).toBe(true);
      await walk('/systems/PGC/areas', 'tpg', 'id');
    });

    it('[F-331] 담당에 빈 문자열은 400(담당 해제는 null만)', async () => {
      const id = (await createArea('ERP', '빈담당', 'tadm')).body.id as string;
      expect((await req('PATCH', `/areas/${id}`, { who: 'tadm', ifMatch: 1, body: { owner: '  ' } })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' });
      expect((await createArea('ERP', '빈담당2', 'tadm', { owner: '' })).body).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' });
    });
  });

  describe('T-P2-G6F23 — 담당 모델러 후보(areasListModelerCandidates · F-737)', () => {
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    let erpArea = '';
    let rqArea = '';
    beforeAll(async () => {
      // 이 절 전용 계정 — 앞 절(잠금 뒤 재검사)이 tmod · tmodin 역할을 회수했을 수 있어 새로 만든다
      await mk('mcmod', { roles: ['modeler'], systems: ['ERP'] });
      await mk('mcorg', { roles: ['modeler'], systems: ['ERP'] });
      await pg.db.update(schema.users).set({ org: '데이터팀' }).where(eq(schema.users.id, 'mcorg'));
      await mk('mcbiz', { roles: ['biz'], systems: ['ERP'] });
      await mk('mcall', { roles: ['modeler'], systems: ['전체'] });
      await mk('mcexp', { roles: ['modeler'], systems: ['ERP'], kind: 'out' });
      await pg.db.update(schema.users).set({ until: yesterday }).where(eq(schema.users.id, 'mcexp'));
      await mk('mcstop', { roles: ['modeler'], systems: ['ERP'] });
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(eq(schema.users.id, 'mcstop'));
      await mk('mclock', { roles: ['modeler'], systems: ['ERP'] });
      await pg.db.update(schema.users).set({ status: 'locked' }).where(eq(schema.users.id, 'mclock'));
      await mk('mcrq', { roles: ['modeler'], systems: ['RQMS'] });
      const r = await api.login('mcmod', PW);
      ck.mcmod = r.cookie!;
      erpArea = (await createArea('ERP', '후보영역', 'tadm')).body.id as string;
      rqArea = (await createArea('RQMS', '후보영역RQ', 'tadm')).body.id as string;
    });
    const list = (who: string, areaId: string) => req('GET', `/areas/${areaId}/modeler-candidates`, { who });

    it('[F-737] 후보 = model.edit · 담당 범위 · 사용 중 · 기한 안(잠김 포함) — 권한 없음 · 범위 밖 · 중지 · 기한 지남 제외, 칸 id · name · org만', async () => {
      const r = await list('mcmod', erpArea);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const items = r.body.items as Array<Record<string, unknown>>;
      const ids = items.map((x) => x.id);
      for (const id of ['mcmod', 'mcorg', 'mcbiz', 'mcall', 'mclock']) expect(ids, id).toContain(id);
      for (const id of ['mcexp', 'mcstop', 'mcrq', 'tda', 'tadm', 'town', 'taud', 'tview']) expect(ids, id).not.toContain(id);
      expect(items.find((x) => x.id === 'mcorg')).toEqual({ id: 'mcorg', name: '시험 mcorg', org: '데이터팀' });
      for (const x of items) expect(Object.keys(x).sort()).toEqual(['id', 'name', 'org']);
      const names = items.map((x) => `${String(x.name)}\u0000${String(x.id)}`);
      expect(names).toEqual([...items].sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko') || (String(a.id) < String(b.id) ? -1 : 1)).map((x) => `${String(x.name)}\u0000${String(x.id)}`));
      expect(r.body.truncated).toBe(false);
      // Admin(area.info adminAll)도 200 — 같은 목록
      const adm = await list('tadm', erpArea);
      expect(adm.status).toBe(200);
      expect((adm.body.items as Array<{ id: string }>).map((x) => x.id)).toEqual(ids);
    });

    it('[F-737] 권한 — 역할 없음 403 FORBIDDEN · 범위 밖(있음 · 없음 모두) 403 FORBIDDEN_SCOPE · Admin 없는 영역 404 · 미로그인 401', async () => {
      expect((await list('tda', erpArea)).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await list('tview', erpArea)).body).toMatchObject({ code: 'FORBIDDEN' });
      expect((await list('tbiz', erpArea)).body).toMatchObject({ code: 'FORBIDDEN' });
      const out = await list('mcmod', rqArea);
      expect(out.status).toBe(403);
      expect(out.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      const ghost = '00000000-0000-4000-8000-000000000000';
      expect((await list('mcmod', ghost)).body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
      const adm404 = await list('tadm', ghost);
      expect(adm404.status).toBe(404);
      expect(adm404.body).toMatchObject({ code: 'NOT_FOUND' });
      expect((await list('tadm', rqArea)).status).toBe(200);
      expect((await req('GET', `/areas/${erpArea}/modeler-candidates`)).status).toBe(401);
    });

    it('[F-737] 담당 저장(areasUpdateInfo owner)도 같은 후보 조건 — 기한 지남 · 중지 · 범위 밖은 400 VALIDATION_FORMAT field owner, 후보는 200', async () => {
      for (const owner of ['mcexp', 'mcstop', 'mcrq']) {
        const bad = await req('PATCH', `/areas/${erpArea}`, { who: 'mcmod', ifMatch: 1, body: { owner } });
        expect(bad.status, owner).toBe(400);
        expect(bad.body, owner).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'owner' });
      }
      const ok = await req('PATCH', `/areas/${erpArea}`, { who: 'mcmod', ifMatch: 1, body: { owner: 'mclock' } });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body).toMatchObject({ owner: 'mclock', rev: 2 });
    });

    it('[F-737] 500명을 넘으면 앞 500명(이름순) + truncated true', async () => {
      await createSystem('BIG', { name: '큰시스템' });
      const big = (await createArea('BIG', '큰영역', 'tadm')).body.id as string;
      const n = 501;
      const ids = Array.from({ length: n }, (_, i) => `big${String(i).padStart(4, '0')}`);
      await pg.owner.db.insert(schema.users).values(ids.map((id) => ({ id, name: `큰모델러${id}`, mail: `${id}@example.test` })));
      await pg.owner.db.insert(schema.userRoles).values(ids.map((userId) => ({ userId, role: 'modeler' as const })));
      await pg.owner.db.insert(US).values(ids.map((userId) => ({ userId, systemCode: 'BIG' })));
      const r = await list('tadm', big);
      expect(r.status).toBe(200);
      const items = r.body.items as Array<{ id: string }>;
      expect(items).toHaveLength(500);
      expect(r.body.truncated).toBe(true);
      expect(items.filter((x) => x.id.startsWith('big')).at(-1)!.id < 'big0500').toBe(true);
      expect(items.map((x) => x.id)).not.toContain('big0500');
    });
  });
});
