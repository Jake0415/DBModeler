import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
// 운영 시드(기본 논리 타입 · DBMS 기본 매핑 · 기본 명명 판) — @neodb/db 색인에 아직 내보내지 않아 파일에서 바로
import { seedCatalogDefaults } from '../../../../packages/db/src/catalog-seed.js';
import type { Role } from '@neodb/domain';
import { IdempotencyInterceptor } from '../../src/common/idempotency.interceptor.js';
import { IdempotencySweeper } from '../../src/common/idempotency.sweeper.js';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P2-011 통합 — 공용 멱등 키(Idempotency-Key) 인터셉터를 실제 DB(Testcontainers · 앱 계정 neodb_app)로:
// 같은 키 두 번 = 같은 응답 · 행 하나 · 다른 본문 409 · 동시 두 요청 하나만 생성 · 사용자 · operation마다 독립 · 만료 뒤 재사용 ·
// 실패 응답은 저장 안 함 · 머리 없음 · 꼴 틀림 400 · 권한 없는 요청은 키 저장 전 403 · 오래된 처리 중 행은 다시 차지.

const SYS = schema.systems, AREA = schema.areas, IK = schema.idempotencyKeys, AE = schema.auditEvents, US = schema.userSystems;

describe('통합: 공용 멱등 키(T-P2-011)', () => {
  let pg: TestPg;
  let api: TestApi;
  const ck: Record<string, string> = {};

  async function mk(id: string, roles: Role[], systems: string[]): Promise<void> {
    await addUser(pg.db, { id, roles });
    for (const systemCode of systems) await pg.db.insert(US).values({ userId: id, systemCode });
  }
  async function post(url: string, o: { who: string; body?: unknown; key?: string | null }): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.key !== null && o.key !== undefined) headers['idempotency-key'] = o.key;
    const res = await api.app.inject({
      method: 'POST', url: `/api/v1${url}`, headers, cookies: { neodb_sid: ck[o.who]! },
      ...(o.body !== undefined ? { payload: o.body as object } : {}),
    });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  const sysBody = (code: string, o: Record<string, unknown> = {}) => ({ code, name: `${code} 시스템`, dbms: 'Oracle', dbmsVersion: '19c', schema: code.toLowerCase(), ...o });
  const systemsNamed = async (code: string) => pg.db.select({ code: SYS.code }).from(SYS).where(eq(SYS.code, code));
  const keyRows = async (key: string) => pg.db.select().from(IK).where(eq(IK.key, key));
  let n = 0;
  const newKey = () => `it-${Date.now()}-${++n}`;

  beforeAll(async () => {
    pg = await startMigratedPg();
    await seedCatalogDefaults(pg.owner.db);
    api = await startApi(appUrl(pg));
    await mk('tadm', ['admin'], ['전체']);
    await mk('tadm2', ['admin'], ['전체']);
    await mk('tda', ['da'], ['ERP']);
    await mk('tview', [], []);
    await mk('tda3', ['da'], ['ERP']);
    for (const id of ['tadm', 'tadm2', 'tda', 'tview', 'tda3']) {
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
    expect((await post('/systems', { who: 'tadm', body: sysBody('ERP'), key: newKey() })).status).toBe(201);
  });
  afterAll(async () => { await api?.close(); await pg?.stop(); });

  it('[F-324] 같은 키 + 같은 본문 두 번 → 첫 응답 그대로(201 · 본문 · ETag) · 시스템 · 감사 행은 하나', async () => {
    const key = newKey();
    const a = await post('/systems', { who: 'tadm', body: sysBody('IDA'), key });
    // 키 순서만 다른 같은 본문
    const { code, ...rest } = sysBody('IDA');
    const b = await post('/systems', { who: 'tadm', body: { ...rest, code }, key });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(b.headers.etag).toBe(a.headers.etag);
    expect(await systemsNamed('IDA')).toHaveLength(1);
    const audits = await pg.db.select({ id: AE.id }).from(AE).where(and(eq(AE.act, '시스템 등록'), eq(AE.sysCode, 'IDA')));
    expect(audits).toHaveLength(1);
    const [row] = await keyRows(key);
    expect(row).toMatchObject({ userId: 'tadm', operationId: 'catalogCreateSystem', state: 'done', respStatus: 201 });
    expect(row!.fingerprint).toMatch(/^[0-9a-f]{64}$/);
    // 보관 기간 기본 24시간(05 §1 BE 설정값)
    const ttlH = (row!.expiresAt.getTime() - row!.createdAt.getTime()) / 3_600_000;
    expect(ttlH).toBeCloseTo(24, 1);
  });

  it('[F-324] 같은 키 + 다른 본문 → 409 CONFLICT_DUPLICATE(idempotency_key_reused) · 만들지 않음', async () => {
    const key = newKey();
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDB'), key })).status).toBe(201);
    const r = await post('/systems', { who: 'tadm', body: sysBody('IDC'), key });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });
    expect(await systemsNamed('IDC')).toHaveLength(0);
  });

  it('[F-324] 동시 두 요청(같은 키 · 같은 본문) → 하나만 만들고 다른 하나는 409(처리 중) 또는 같은 응답', async () => {
    const key = newKey();
    const [a, b] = await Promise.all([
      post('/systems', { who: 'tadm', body: sysBody('IDD'), key }),
      post('/systems', { who: 'tadm', body: sysBody('IDD'), key }),
    ]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);
    for (const r of [a, b]) if (r.status === 409) expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_in_progress' } });
    if (statuses[1] === 201) expect(a.body).toEqual(b.body);
    expect(await systemsNamed('IDD')).toHaveLength(1);
    expect(await keyRows(key)).toHaveLength(1);
  });

  it('[F-324] 다른 사용자가 같은 키 → 서로 독립(둘 다 만듦) · 같은 사용자도 operation이 다르면 독립', async () => {
    const key = newKey();
    const a = await post('/systems', { who: 'tadm', body: sysBody('IDE'), key });
    const b = await post('/systems', { who: 'tadm2', body: sysBody('IDF'), key });
    expect([a.status, b.status]).toEqual([201, 201]);
    // 영역 만들기(areasCreate)는 같은 키여도 다른 범위
    const c = await post('/systems/IDE/areas', { who: 'tadm', body: { name: '영업' }, key });
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    const rows = await keyRows(key);
    expect(rows.map((r) => `${r.userId}:${r.operationId}`).sort()).toEqual(['tadm2:catalogCreateSystem', 'tadm:areasCreate', 'tadm:catalogCreateSystem']);
  });

  it('[F-324] 영역 만들기 재전송 → 같은 응답(같은 id · ETag) · 영역 행 하나', async () => {
    const key = newKey();
    const a = await post('/systems/ERP/areas', { who: 'tadm', body: { name: '회계' }, key });
    const b = await post('/systems/ERP/areas', { who: 'tadm', body: { name: '회계' }, key });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    expect(b.status).toBe(201);
    expect(b.body).toEqual(a.body);
    expect(b.headers.etag).toBe(a.headers.etag);
    expect(await pg.db.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, 'ERP'), eq(AREA.name, '회계')))).toHaveLength(1);
  });

  it('[TP2011-01] 담당을 잃은 뒤 새 세션 + 기존 키 → 저장된 201 · 영역 본문을 다시 주지 않고 403 FORBIDDEN_SCOPE(재생 · 차지 전에 대상 범위 검사)', async () => {
    const key = newKey();
    const first = await post('/systems/ERP/areas', { who: 'tda3', body: { name: '담당회수' }, key });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    // 담당 회수 → 새 세션
    await pg.db.delete(US).where(and(eq(US.userId, 'tda3'), eq(US.systemCode, 'ERP')));
    const login = await api.login('tda3', PW);
    expect(login.status).toBe(200);
    ck.tda3 = login.cookie!;
    const again = await post('/systems/ERP/areas', { who: 'tda3', body: { name: '담당회수' }, key });
    expect(again.status, JSON.stringify(again.body)).toBe(403);
    expect(again.body).toMatchObject({ code: 'FORBIDDEN_SCOPE' });
    expect(again.body.id).toBeUndefined();
    expect(again.body.name).toBeUndefined();
    expect(again.headers.etag).toBeUndefined();
    // 저장된 성공 행은 그대로(범위 검사는 키를 건드리지 않는다)
    expect((await keyRows(key))[0]).toMatchObject({ state: 'done', respStatus: 201 });
  });

  it('[TP2011-02] 장시간 실행 중인 요청은 처리 중 설정값이 지나도 다시 차지되지 않는다(하트비트) — 같은 키 재시도 409 · 업무는 한 번만', async () => {
    const icpt = api.app.get(IdempotencyInterceptor);
    const saved = { ...icpt.cfg };
    icpt.cfg.staleMs = 600; // 하트비트 200ms
    const key = newKey();
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    let locked!: () => void;
    const lockTaken = new Promise<void>((r) => { locked = r; });
    // 업무가 시스템 행 잠금을 기다리게 해 '오래 걸리는 요청'을 만든다
    const holder = pg.db.transaction(async (tx) => {
      await tx.select({ c: SYS.code }).from(SYS).where(eq(SYS.code, 'ERP')).for('update');
      locked();
      await held;
    });
    try {
      await lockTaken;
      const slow = post('/systems/ERP/areas', { who: 'tadm', body: { name: '오래걸림' }, key });
      await new Promise((r) => setTimeout(r, 1_500)); // 처리 중 설정값(600ms)의 2배 넘게
      expect((await keyRows(key))[0]).toMatchObject({ state: 'processing' });
      const retry = await post('/systems/ERP/areas', { who: 'tadm', body: { name: '오래걸림' }, key });
      expect(retry.status, JSON.stringify(retry.body)).toBe(409);
      expect(retry.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_in_progress' } });
      release();
      await holder;
      const r = await slow;
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((await keyRows(key))[0]).toMatchObject({ state: 'done', respStatus: 201, respBody: { id: r.body.id } });
      expect(await pg.db.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, 'ERP'), eq(AREA.name, '오래걸림')))).toHaveLength(1);
    } finally {
      release();
      await holder.catch(() => undefined);
      Object.assign(icpt.cfg, saved);
    }
  });

  it('[TP2011-03] 쿼리가 다르면 같은 키 + 같은 본문도 다른 요청 → 409(idempotency_key_reused)', async () => {
    const key = newKey();
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDQ'), key })).status).toBe(201);
    const q = await post('/systems?mode=other', { who: 'tadm', body: sysBody('IDQ'), key });
    expect(q.status).toBe(409);
    expect(q.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_key_reused' } });
  });

  it('[F-353] 계약 밖 쿼리 — 같은 쿼리를 순서만 바꾼 재시도는 첫 응답 재생(같은 시스템 하나) · 계약 밖 쿼리 값만 다르거나 더해지면 409(지문에 넣는다)', async () => {
    const key = newKey();
    const first = await post('/systems?b=2&a=1', { who: 'tadm', body: sysBody('IDQ2'), key });
    expect(first.status).toBe(201);
    const again = await post('/systems?a=1&b=2', { who: 'tadm', body: sysBody('IDQ2'), key });
    expect([again.status, again.body]).toEqual([201, first.body]);
    expect(await systemsNamed('IDQ2')).toHaveLength(1);
    for (const u of ['/systems?a=1&b=3', '/systems?a=1&b=2&c=0', '/systems']) {
      const r = await post(u, { who: 'tadm', body: sysBody('IDQ2'), key });
      expect(r.status, u).toBe(409);
      expect(r.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_key_reused' } });
    }
    expect(await systemsNamed('IDQ2')).toHaveLength(1);
  });

  it('[F-324] 만료 뒤에는 같은 키를 새 요청으로 쓸 수 있다(다른 본문도 만듦)', async () => {
    const key = newKey();
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDG'), key })).status).toBe(201);
    await pg.db.update(IK).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(IK.key, key));
    const r = await post('/systems', { who: 'tadm', body: sysBody('IDH'), key });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await systemsNamed('IDH')).toHaveLength(1);
    const [row] = await keyRows(key);
    expect(row!.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('[F-324] 실패 응답(400 · 409 업무 충돌)은 저장하지 않는다 — 같은 키로 고쳐 다시 보내면 만든다', async () => {
    const key = newKey();
    const bad = await post('/systems', { who: 'tadm', body: sysBody('IDI', { name: '   ' }), key });
    expect(bad.status).toBe(400);
    expect(await keyRows(key)).toHaveLength(0);
    const dup = await post('/systems', { who: 'tadm', body: sysBody('ERP', { name: '겹침' }), key });
    expect(dup.status).toBe(409);
    expect(dup.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', field: 'code' });
    expect(await keyRows(key)).toHaveLength(0);
    const ok = await post('/systems', { who: 'tadm', body: sysBody('IDI'), key });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
  });

  it('[F-324] 머리 없음 · 꼴 틀림(129자 · 빈칸만 · ASCII 밖) → 400 VALIDATION_MALFORMED(field Idempotency-Key) · 만들지 않음', async () => {
    for (const key of [null, 'x'.repeat(129), '   ']) {
      const r = await post('/systems', { who: 'tadm', body: sysBody('IDJ'), key });
      expect(r.status, String(key)).toBe(400);
      expect(r.body).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'Idempotency-Key' });
    }
    const r = await api.app.inject({ method: 'POST', url: '/api/v1/systems', headers: { 'idempotency-key': encodeURIComponent('키') + 'é' }, cookies: { neodb_sid: ck.tadm! }, payload: sysBody('IDJ') });
    expect(r.statusCode).toBe(400);
    expect(await systemsNamed('IDJ')).toHaveLength(0);
    // 128자는 받는다
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDK'), key: 'k'.repeat(128) })).status).toBe(201);
  });

  it('[F-324] 권한 영향 — 권한 없는 요청(가드 403)은 키를 저장하기 전에 거부된다 · 담당 밖 영역 만들기 403도 저장 안 함', async () => {
    const key = newKey();
    const r = await post('/systems', { who: 'tview', body: sysBody('IDL'), key });
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: 'FORBIDDEN' });
    // 머리가 없어도 400이 아니라 403 — 가드가 먼저
    expect((await post('/systems', { who: 'tview', body: sysBody('IDL'), key: null })).status).toBe(403);
    // 서비스 재검사 403(DA · 담당 밖 시스템)은 실패라 행이 지워진다
    const s = await post('/systems/IDA/areas', { who: 'tda', body: { name: '밖' }, key });
    expect(s.status, JSON.stringify(s.body)).toBe(403);
    expect(await keyRows(key)).toHaveLength(0);
  });

  it('[F-324] 처리 중 행 — 오래되지 않으면 409(처리 중), 설정값(기본 60초)보다 오래되면 다시 차지해 실행', async () => {
    const key = newKey();
    const base = { userId: 'tadm', operationId: 'catalogCreateSystem', key, fingerprint: 'x'.repeat(64), claimToken: 'other-request', state: 'processing' as const, expiresAt: sql`now() + interval '1 hour'` };
    await pg.db.insert(IK).values(base);
    const busy = await post('/systems', { who: 'tadm', body: sysBody('IDM'), key });
    expect(busy.status).toBe(409);
    expect(busy.body).toMatchObject({ code: 'CONFLICT_DUPLICATE', detail: { reason: 'idempotency_in_progress' } });
    await pg.db.update(IK).set({ claimedAt: sql`now() - interval '61 seconds'` }).where(eq(IK.key, key));
    const ok = await post('/systems', { who: 'tadm', body: sysBody('IDM'), key });
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    expect((await keyRows(key))[0]).toMatchObject({ state: 'done', respStatus: 201 });
  });

  it('계약에 Idempotency-Key가 없는 POST(명명 미리보기)는 머리 없이도 그대로 — 저장 없음', async () => {
    const r = await post('/systems/ERP/naming-preview', { who: 'tadm', body: { kind: 'table', words: ['고객'] }, key: null });
    expect(r.body.field).not.toBe('Idempotency-Key');
    expect((await pg.db.select({ k: IK.key }).from(IK).where(eq(IK.operationId, 'catalogPreviewNaming')))).toHaveLength(0);
  });
  it('[F-324] 만료 행 정리(IdempotencySweeper — API 주기 작업) — 만료된 행만 지운다', async () => {
    const live = newKey(), dead = newKey();
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDN'), key: live })).status).toBe(201);
    expect((await post('/systems', { who: 'tadm', body: sysBody('IDO'), key: dead })).status).toBe(201);
    await pg.db.update(IK).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(IK.key, dead));
    expect(await api.app.get(IdempotencySweeper).tick()).toBeGreaterThanOrEqual(1);
    expect(await keyRows(dead)).toHaveLength(0);
    expect(await keyRows(live)).toHaveLength(1);
  });
  it('[F-352 · T-P6-103] 정리 주기는 차지 판정과 같은 staleMs — 만료됐어도 하트비트가 살아 있는 처리 중 행은 남기고, 하트비트가 끊긴(죽은) 처리 중 행만 지운다', async () => {
    const alive = newKey(), dead = newKey();
    for (const [k, code] of [[alive, 'IDX'], [dead, 'IDY']] as const) {
      expect((await post('/systems', { who: 'tadm', body: sysBody(code), key: k })).status).toBe(201);
    }
    await pg.db.update(IK).set({ state: 'processing', expiresAt: sql`now() - interval '1 second'`, claimedAt: sql`now()` }).where(eq(IK.key, alive));
    await pg.db.update(IK).set({ state: 'processing', expiresAt: sql`now() - interval '1 second'`, claimedAt: sql`now() - interval '10 minutes'` }).where(eq(IK.key, dead));
    await api.app.get(IdempotencySweeper).tick();
    expect(await keyRows(alive)).toHaveLength(1);
    expect(await keyRows(dead)).toHaveLength(0);
  });
});
