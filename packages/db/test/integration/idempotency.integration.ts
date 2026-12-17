import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { claimIdempotency, completeIdempotency, purgeExpiredIdempotency, releaseIdempotency, touchIdempotency, type ClaimInput } from '../../src/idempotency.js';
import { idempotencyKeys } from '../../src/schema.js';

// T-P2-011 멱등 키 저장 함수 · 마이그레이션 0006(api.idempotency_keys) 통합 시험 — 소유 계정으로 마이그레이션한 뒤 앱 계정(neodb_app)으로 부른다.
const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
type Conn = { db: Db; pool: Pool };
const TTL = 60 * 60_000, STALE = 30_000;
const scope = (key: string, userId = 'u1', operationId = 'catalogCreateSystem') => ({ userId, operationId, key });

async function pgErr(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) {
    const x = e as { code?: string; cause?: { code?: string } };
    return x.code ?? x.cause?.code ?? 'unknown';
  }
  return 'ok';
}

describe('멱등 키 저장(0006)', () => {
  let pg: RolePg;
  let owner: Conn;
  let app: Conn;
  let ro: Conn;

  /** new를 받아야 하는 차지 — 토큰을 돌려준다 */
  async function claimNew(c: ClaimInput): Promise<{ token: string }> {
    const r = await claimIdempotency(app.db, c);
    if (r.kind !== 'new') throw new Error(`new가 아님: ${r.kind}`);
    expect(r.token).toMatch(/^[0-9a-f-]{36}$/);
    return r;
  }

  beforeAll(async () => {
    pg = await startRolePg();
    owner = createDb(pg.uri('neodb_owner'), 2);
    await migrate(owner.db, { migrationsFolder: migrations });
    app = createDb(pg.uri('neodb_app'), 4);
    ro = createDb(pg.uri('neodb_ro'), 1);
  });
  afterAll(async () => {
    for (const c of [app, ro, owner]) await c?.pool.end();
    await pg?.container.stop();
  });

  it('[F-324] 권한 — 앱 계정만 SELECT · INSERT · UPDATE · DELETE, 읽기 전용 계정은 읽지도 못한다', async () => {
    const r = await owner.pool.query(`select
      has_table_privilege('neodb_app', 'api.idempotency_keys', 'SELECT, INSERT, UPDATE, DELETE') as app,
      has_table_privilege('neodb_app', 'api.idempotency_keys', 'TRUNCATE') as app_trunc,
      has_table_privilege('neodb_ro', 'api.idempotency_keys', 'SELECT') as ro,
      has_schema_privilege('neodb_ro', 'api', 'USAGE') as ro_usage,
      has_table_privilege('neodb_backup', 'api.idempotency_keys', 'SELECT') as backup`);
    expect(r.rows[0]).toEqual({ app: true, app_trunc: false, ro: false, ro_usage: false, backup: false });
    expect(await pgErr(ro.pool.query('select 1 from api.idempotency_keys'))).toBe('42501');
  });

  it('[F-324] 차지 → 끝남 → 같은 지문 replay(저장한 상태 · 본문 · 머리) · 다른 지문 conflict', async () => {
    const s = scope('k-basic');
    const c = await claimNew({ ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE });
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'in_progress' });
    const response = { status: 201, body: { code: 'ERP', nested: { a: [1, 2] } }, headers: { etag: '1', location: '/api/v1/systems/ERP' } };
    expect(await completeIdempotency(app.db, { ...s, token: c.token, response })).toBe(true);
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'replay', response });
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f2', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'conflict' });
    // 끝난 행은 다시 끝남 기록 · 해제 · 하트비트가 되지 않는다
    expect(await completeIdempotency(app.db, { ...s, token: c.token, response: { status: 200, body: null, headers: {} } })).toBe(false);
    expect(await releaseIdempotency(app.db, { ...s, token: c.token })).toBe(false);
    expect(await touchIdempotency(app.db, { ...s, token: c.token })).toBe(false);
  });

  it('[F-324] 해제(실패) → 행 없음 → 같은 키 새로 차지 · 다른 토큰 해제는 남의 행을 지우지 않는다', async () => {
    const s = scope('k-release');
    const c = await claimNew({ ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE });
    expect(await releaseIdempotency(app.db, { ...s, token: 'other-token' })).toBe(false);
    expect(await releaseIdempotency(app.db, { ...s, token: c.token })).toBe(true);
    expect(await app.db.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, 'k-release'))).toHaveLength(0);
    expect((await claimIdempotency(app.db, { ...s, fingerprint: 'f9', ttlMs: TTL, staleMs: STALE })).kind).toBe('new');
  });

  it('[TP2011-02] 같은 지문으로 오래된 행을 다시 차지하면 차지마다 다른 토큰 — 옛 요청의 끝남 · 해제는 새 요청 행을 바꾸지 않는다', async () => {
    const s = scope('k-stale');
    const old = await claimNew({ ...s, fingerprint: 'same', ttlMs: TTL, staleMs: STALE });
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`now() - interval '31 seconds'` }).where(eq(idempotencyKeys.key, 'k-stale'));
    const cur = await claimNew({ ...s, fingerprint: 'same', ttlMs: TTL, staleMs: STALE });
    expect(cur.token).not.toBe(old.token);
    expect(await completeIdempotency(app.db, { ...s, token: old.token, response: { status: 201, body: { from: 'old' }, headers: {} } })).toBe(false);
    expect(await releaseIdempotency(app.db, { ...s, token: old.token })).toBe(false);
    const [mid] = await app.db.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, 'k-stale'));
    expect(mid).toMatchObject({ state: 'processing', claimToken: cur.token, respBody: null });
    expect(await completeIdempotency(app.db, { ...s, token: cur.token, response: { status: 201, body: { ok: 1 }, headers: {} } })).toBe(true);
    const [done] = await app.db.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, 'k-stale'));
    expect(done).toMatchObject({ state: 'done', respBody: { ok: 1 } });
  });

  it('[TP2011-02] 장시간 실행 중(하트비트로 claimed_at 갱신)인 행은 설정값이 지나도 다시 차지되지 않는다 · 남의 토큰 하트비트는 무시', async () => {
    const s = scope('k-long');
    const c = await claimNew({ ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE });
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`now() - interval '25 seconds'` }).where(eq(idempotencyKeys.key, 'k-long'));
    expect(await touchIdempotency(app.db, { ...s, token: 'someone-else' })).toBe(false);
    expect(await touchIdempotency(app.db, { ...s, token: c.token })).toBe(true);
    // 하트비트 뒤 다시 25초(처음 차지부터는 50초 — STALE 30초를 넘음)
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`claimed_at - interval '25 seconds'` }).where(eq(idempotencyKeys.key, 'k-long'));
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'in_progress' });
  });

  it('[F-324] 동시 차지 10개(같은 키) → new는 하나뿐', async () => {
    const s = scope('k-race');
    const rs = await Promise.all(Array.from({ length: 10 }, () => claimIdempotency(app.db, { ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })));
    expect(rs.filter((r) => r.kind === 'new')).toHaveLength(1);
    expect(new Set(rs.flatMap((r) => (r.kind === 'new' ? [r.token] : []))).size).toBe(1);
    expect(rs.filter((r) => r.kind === 'in_progress')).toHaveLength(9);
  });

  it('[F-324] 범위 — 사용자 · operation이 다르면 같은 키도 따로 new', async () => {
    const opts = { fingerprint: 'f', ttlMs: TTL, staleMs: STALE };
    expect((await claimIdempotency(app.db, { ...scope('k-scope', 'u1'), ...opts })).kind).toBe('new');
    expect((await claimIdempotency(app.db, { ...scope('k-scope', 'u2'), ...opts })).kind).toBe('new');
    expect((await claimIdempotency(app.db, { ...scope('k-scope', 'u1', 'areasCreate'), ...opts })).kind).toBe('new');
  });

  it('[F-324] 만료 — 만료 행은 새 요청이 다시 차지(다른 지문도) · 정리는 만료 행만 나눠 지운다', async () => {
    const s = scope('k-exp');
    const c = await claimNew({ ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE });
    await completeIdempotency(app.db, { ...s, token: c.token, response: { status: 201, body: {}, headers: {} } });
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(idempotencyKeys.key, 'k-exp'));
    expect((await claimIdempotency(app.db, { ...s, fingerprint: 'f2', ttlMs: TTL, staleMs: STALE })).kind).toBe('new');

    // TP6103-01: 기본 정리(staleMs 없음)는 끝난 행만 지운다 — 정리 대상은 끝난 행으로 만든다(처리 중 행은 아래 F-352 시험)
    for (let i = 0; i < 5; i++) {
      const o = await claimNew({ ...scope(`k-old-${i}`), fingerprint: 'f', ttlMs: TTL, staleMs: STALE });
      await completeIdempotency(app.db, { ...scope(`k-old-${i}`), token: o.token, response: { status: 200, body: null, headers: {} } });
    }
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 minute'` }).where(sql`${idempotencyKeys.key} like 'k-old-%'`);
    const before = (await app.db.select().from(idempotencyKeys)).length;
    expect(await purgeExpiredIdempotency(app.db, 2)).toBe(2);
    expect(await purgeExpiredIdempotency(app.db, 10)).toBe(3);
    expect(await purgeExpiredIdempotency(app.db, 10)).toBe(0);
    expect((await app.db.select().from(idempotencyKeys)).length).toBe(before - 5);
  });

  it('[F-352] 만료 정리에 staleMs를 주면 하트비트가 살아 있는 처리 중 행은 남기고, 끊긴 처리 중 행 · 끝난 행만 지운다', async () => {
    const live = scope('k-352-live'), dead = scope('k-352-dead'), done = scope('k-352-done');
    for (const s of [live, dead, done]) await claimIdempotency(app.db, { ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE });
    const doneTok = (await owner.db.select({ t: idempotencyKeys.claimToken }).from(idempotencyKeys).where(eq(idempotencyKeys.key, done.key)))[0]!.t;
    await completeIdempotency(app.db, { ...done, token: doneTok, response: { status: 200, body: null, headers: {} } });
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 minute'` }).where(sql`${idempotencyKeys.key} like 'k-352-%'`);
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`now() - interval '10 minutes'` }).where(eq(idempotencyKeys.key, dead.key));
    expect(await purgeExpiredIdempotency(app.db, 100, { staleMs: STALE })).toBe(2);
    const left = (await app.db.select({ k: idempotencyKeys.key }).from(idempotencyKeys).where(sql`${idempotencyKeys.key} like 'k-352-%'`)).map((r) => r.k);
    expect(left).toEqual([live.key]);
    // 살아 있는 행은 다시 차지되지 않는다(만료됐어도) — 하트비트가 끊긴 뒤에만
    expect(await claimIdempotency(app.db, { ...live, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'in_progress' });
  });

  it('[TP6103-01] 기본 정리(staleMs 없음)는 끝난 행만 지운다 — 처리 중 행은 하트비트가 살아 있든 끊겼든 남고, 끊긴 행만 staleMs 정리에서 지워진다', async () => {
    const live = scope('k-6103-live'), dead = scope('k-6103-dead'), done = scope('k-6103-done');
    const tok: Record<string, string> = {};
    for (const s of [live, dead, done]) tok[s.key] = (await claimNew({ ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })).token;
    await completeIdempotency(app.db, { ...done, token: tok[done.key]!, response: { status: 200, body: null, headers: {} } });
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 minute'` }).where(sql`${idempotencyKeys.key} like 'k-6103-%'`);
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`now() - interval '10 minutes'` }).where(eq(idempotencyKeys.key, dead.key));
    const keys = async () => (await app.db.select({ k: idempotencyKeys.key }).from(idempotencyKeys).where(sql`${idempotencyKeys.key} like 'k-6103-%'`).orderBy(idempotencyKeys.key)).map((r) => r.k);
    expect(await purgeExpiredIdempotency(app.db, 100)).toBe(1);
    expect(await keys()).toEqual([dead.key, live.key]);
    // 하트비트가 살아 있으면 기본 정리를 다시 해도 남고, 같은 키 재시도는 업무를 다시 실행하지 않는다
    expect(await touchIdempotency(app.db, { ...live, token: tok[live.key]! })).toBe(true);
    expect(await purgeExpiredIdempotency(app.db, 100)).toBe(0);
    expect(await claimIdempotency(app.db, { ...live, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'in_progress' });
    // staleMs 정리 — 차지 판정과 같은 기준: 하트비트가 끊긴 행만
    expect(await purgeExpiredIdempotency(app.db, 100, { staleMs: STALE })).toBe(1);
    expect(await keys()).toEqual([live.key]);
  });

  it('[F-324] 표 제약 — 키 1 ~ 128자 · 상태 값 · 끝남은 응답 상태 필수', async () => {
    const row = { userId: 'u', operationId: 'op', fingerprint: 'f', claimToken: 't', expiresAt: sql`now() + interval '1 hour'` };
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'x'.repeat(129) }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: '' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'a', state: 'weird' as 'done' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'b', state: 'done' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'x'.repeat(128) }))).toBe('ok');
  });
});
