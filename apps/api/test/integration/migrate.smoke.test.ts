import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { pinnedPostgresImage, startMigratedPg, type TestPg } from './pg.js';

// 연기 시험 — 새 DB에 마이그레이션 up · 주요 스키마 존재 · 트랜잭션 롤백 경로 (T-P1-01)
describe('통합 연기 시험: 마이그레이션 · 트랜잭션', () => {
  let pg: TestPg;
  beforeAll(async () => { pg = await startMigratedPg(); });
  afterAll(async () => { await pg?.stop(); });

  it('개발 DB와 같은 고정 이미지(sha256)로 컨테이너를 띄운다', async () => {
    const image = pinnedPostgresImage();
    expect(image).toMatch(/^postgres:18\.\d+@sha256:[0-9a-f]{64}$/);
    const { rows } = await pg.pool.query<{ v: string }>("select current_setting('server_version') as v");
    expect(rows[0].v).toMatch(/^18\./);
  });

  it('마이그레이션 up 뒤 iam · audit 스키마와 주요 테이블이 있다', async () => {
    const { rows } = await pg.pool.query<{ t: string }>(
      // 파티션 자식 표(audit.events_yYYYYmMM — 달마다 바뀜)는 빼고 본다(T-P1-03b)
      `select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('iam','audit') and c.relkind in ('r','p') and not c.relispartition order by 1`);
    expect(rows.map((r) => r.t)).toEqual([
      // iam.auth_policy · iam.sso_* = 0037(T-P4-301 인증 · SSO), iam.delegations = 0038(T-P4-201 결재 위임) — T-P4-202에서 목록을 실제 스키마에 맞춤
      'audit.events', 'audit.events_legacy', 'iam.auth_policy', 'iam.delegations', 'iam.reserved_ids', 'iam.sessions', 'iam.sso_flows', 'iam.sso_links', 'iam.sso_seen', 'iam.user_areas', 'iam.user_roles', 'iam.user_systems', 'iam.users',
    ]);
    // 마이그레이션 기록(drizzle 스키마)은 소유 계정만 읽는다 — 앱 계정 연결(pg.pool)은 권한이 없다(T-P1-17)
    const applied = await pg.owner.pool.query('select count(*)::int as n from drizzle.__drizzle_migrations');
    expect(applied.rows[0].n).toBeGreaterThanOrEqual(1);
  });

  it('앱 시험 연결은 운영과 같은 앱 계정(neodb_app)이고 DDL 권한이 없다(T-P1-17)', async () => {
    const { rows } = await pg.pool.query<{ u: string }>('select current_user as u');
    expect(rows[0].u).toBe('neodb_app');
    await expect(pg.pool.query('create table iam.x (id int)')).rejects.toMatchObject({ code: '42501' });
  });

  it('트랜잭션 안에서 오류가 나면 쓴 행이 모두 되돌려진다(롤백 경로)', async () => {
    const id = `it-rollback-${Date.now()}`;
    await expect(pg.db.transaction(async (tx) => {
      await tx.insert(schema.reservedIds).values({ id });
      const inside = await tx.execute(sql`select count(*)::int as n from iam.reserved_ids where id = ${id}`);
      expect(inside.rows[0].n).toBe(1);
      throw new Error('의도한 실패');
    })).rejects.toThrow('의도한 실패');
    const after = await pg.pool.query('select count(*)::int as n from iam.reserved_ids where id = $1', [id]);
    expect(after.rows[0].n).toBe(0);
  });

  it('커밋한 트랜잭션은 남는다(대조)', async () => {
    const id = `it-commit-${Date.now()}`;
    await pg.db.transaction(async (tx) => { await tx.insert(schema.reservedIds).values({ id }); });
    const after = await pg.pool.query('select count(*)::int as n from iam.reserved_ids where id = $1', [id]);
    expect(after.rows[0].n).toBe(1);
  });
});
