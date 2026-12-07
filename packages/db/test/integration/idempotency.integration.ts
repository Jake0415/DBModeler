import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Pool } from 'pg';
import { startRolePg, type RolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { claimIdempotency, completeIdempotency, purgeExpiredIdempotency, releaseIdempotency } from '../../src/idempotency.js';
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
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'new' });
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'in_progress' });
    const response = { status: 201, body: { code: 'ERP', nested: { a: [1, 2] } }, headers: { etag: '1', location: '/api/v1/systems/ERP' } };
    expect(await completeIdempotency(app.db, { ...s, fingerprint: 'f1', response })).toBe(true);
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'replay', response });
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f2', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'conflict' });
    // 끝난 행은 다시 끝남 기록 · 해제가 되지 않는다
    expect(await completeIdempotency(app.db, { ...s, fingerprint: 'f1', response: { status: 200, body: null, headers: {} } })).toBe(false);
    expect(await releaseIdempotency(app.db, { ...s, fingerprint: 'f1' })).toBe(false);
  });

  it('[F-324] 해제(실패) → 행 없음 → 같은 키 새로 차지 · 다른 지문 해제는 남의 행을 지우지 않는다', async () => {
    const s = scope('k-release');
    await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE });
    expect(await releaseIdempotency(app.db, { ...s, fingerprint: 'other' })).toBe(false);
    expect(await releaseIdempotency(app.db, { ...s, fingerprint: 'f1' })).toBe(true);
    expect(await app.db.select().from(idempotencyKeys).where(eq(idempotencyKeys.key, 'k-release'))).toHaveLength(0);
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f9', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'new' });
  });

  it('[F-324] 오래된 처리 중 행을 다른 요청이 다시 차지하면, 처음 요청의 끝남 기록은 저장되지 않는다', async () => {
    const s = scope('k-stale');
    await claimIdempotency(app.db, { ...s, fingerprint: 'old', ttlMs: TTL, staleMs: STALE });
    await owner.db.update(idempotencyKeys).set({ claimedAt: sql`now() - interval '31 seconds'` }).where(eq(idempotencyKeys.key, 'k-stale'));
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'new', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'new' });
    expect(await completeIdempotency(app.db, { ...s, fingerprint: 'old', response: { status: 201, body: {}, headers: {} } })).toBe(false);
    expect(await completeIdempotency(app.db, { ...s, fingerprint: 'new', response: { status: 201, body: { ok: 1 }, headers: {} } })).toBe(true);
  });

  it('[F-324] 동시 차지 10개(같은 키) → new는 하나뿐', async () => {
    const s = scope('k-race');
    const rs = await Promise.all(Array.from({ length: 10 }, () => claimIdempotency(app.db, { ...s, fingerprint: 'f', ttlMs: TTL, staleMs: STALE })));
    expect(rs.filter((r) => r.kind === 'new')).toHaveLength(1);
    expect(rs.filter((r) => r.kind === 'in_progress')).toHaveLength(9);
  });

  it('[F-324] 범위 — 사용자 · operation이 다르면 같은 키도 따로 new', async () => {
    const opts = { fingerprint: 'f', ttlMs: TTL, staleMs: STALE };
    expect(await claimIdempotency(app.db, { ...scope('k-scope', 'u1'), ...opts })).toEqual({ kind: 'new' });
    expect(await claimIdempotency(app.db, { ...scope('k-scope', 'u2'), ...opts })).toEqual({ kind: 'new' });
    expect(await claimIdempotency(app.db, { ...scope('k-scope', 'u1', 'areasCreate'), ...opts })).toEqual({ kind: 'new' });
  });

  it('[F-324] 만료 — 만료 행은 새 요청이 다시 차지(다른 지문도) · 정리는 만료 행만 나눠 지운다', async () => {
    const s = scope('k-exp');
    await claimIdempotency(app.db, { ...s, fingerprint: 'f1', ttlMs: TTL, staleMs: STALE });
    await completeIdempotency(app.db, { ...s, fingerprint: 'f1', response: { status: 201, body: {}, headers: {} } });
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(idempotencyKeys.key, 'k-exp'));
    expect(await claimIdempotency(app.db, { ...s, fingerprint: 'f2', ttlMs: TTL, staleMs: STALE })).toEqual({ kind: 'new' });

    for (let i = 0; i < 5; i++) await claimIdempotency(app.db, { ...scope(`k-old-${i}`), fingerprint: 'f', ttlMs: TTL, staleMs: STALE });
    await owner.db.update(idempotencyKeys).set({ expiresAt: sql`now() - interval '1 minute'` }).where(sql`${idempotencyKeys.key} like 'k-old-%'`);
    const before = (await app.db.select().from(idempotencyKeys)).length;
    expect(await purgeExpiredIdempotency(app.db, 2)).toBe(2);
    expect(await purgeExpiredIdempotency(app.db, 10)).toBe(3);
    expect(await purgeExpiredIdempotency(app.db, 10)).toBe(0);
    expect((await app.db.select().from(idempotencyKeys)).length).toBe(before - 5);
  });

  it('[F-324] 표 제약 — 키 1 ~ 128자 · 상태 값 · 끝남은 응답 상태 필수', async () => {
    const row = { userId: 'u', operationId: 'op', fingerprint: 'f', expiresAt: sql`now() + interval '1 hour'` };
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'x'.repeat(129) }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: '' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'a', state: 'weird' as 'done' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'b', state: 'done' }))).toBe('23514');
    expect(await pgErr(owner.db.insert(idempotencyKeys).values({ ...row, key: 'x'.repeat(128) }))).toBe('ok');
  });
});
