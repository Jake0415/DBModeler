import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { startRolePg } from '../../../../apps/api/test/integration/pg.js';
import { createDb, type Db } from '../../src/index.js';
import { auditPartitionFor, auditPartitionsToEnsure, ensureAuditPartitions, insertAudit } from '../../src/audit.js';
import { reservedIds } from '../../src/schema.js';
import type { Pool } from 'pg';

// T-P1-03b 감사 파티션 마이그레이션(0001) 통합 시험 — 추적 ID 없음(01-task-list T-P1-03b 행)
// 옛 스키마(0000)에 행을 넣고 → 0001 적용 → 데이터 보존 · 파티션 · 순번 · 미리 만들기 함수 · 파티션 없는 달 정책을 본다.
// 이 파일은 단위 시험(vitest.config.ts — *.test.ts)에 잡히지 않게 .integration.ts 접미사를 쓴다(npm run test:integration).

const migrations = fileURLToPath(new URL('../../migrations', import.meta.url));
const COLS = 'id, at, actor_id, actor_name, for_id, act, target, why, sys_code, kind, result, ip';

/** 0000만 담은 마이그레이션 폴더 — 옛 스키마 상태를 만든다 */
function onlyFirstMigration(): string {
  const dir = mkdtempSync(join(tmpdir(), 'neodb-mig0000-'));
  mkdirSync(join(dir, 'meta'));
  const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: Array<{ tag: string }> };
  const first = journal.entries[0]!;
  writeFileSync(join(dir, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: [first] }));
  copyFileSync(join(migrations, `${first.tag}.sql`), join(dir, `${first.tag}.sql`));
  return dir;
}

/** 옛 표에 넣는 행 — 지난 달들 · 월말 마지막 순간 · 연말 · UTC 경계 · 서울 시각 표기 */
const LEGACY = [
  { at: '2025-03-15T10:00:00Z', act: '로그인', actor: 'kim', kind: 'work', result: 'ok', target: '', why: '', ip: '10.0.0.1' },
  { at: '2025-03-31T23:59:59.999Z', act: '로그인 실패', actor: null, kind: 'work', result: 'failed', target: 'kim', why: '', ip: '10.0.0.2' },
  { at: '2025-04-01T00:00:00Z', act: '역할 변경', actor: 'admin', kind: 'admin', result: 'ok', target: 'kim', why: '담당 변경', ip: null },
  { at: '2025-12-31T23:59:59Z', act: '사용 중지', actor: 'admin', kind: 'admin', result: 'ok', target: 'lee', why: '퇴사', ip: null },
  { at: '2026-01-01T08:59:59+09:00', act: '권한 거부', actor: 'lee', kind: 'work', result: 'denied', target: 'x', why: '', ip: null },
  { at: '2026-01-01T09:00:00+09:00', act: '최초 관리자 발급', actor: null, kind: 'admin', result: 'ok', target: 'admin', why: '', ip: null },
] as const;

describe('감사 표 파티션 마이그레이션(0001) — 옛 스키마 행 보존', () => {
  let container: StartedPostgreSqlContainer;
  let db: Db;
  let pool: Pool;
  let legacyMaxId = 0;

  beforeAll(async () => {
    // T-P1-17: 역할을 만든 컨테이너에서 소유 계정(neodb_owner)으로 마이그레이션한다(0002가 역할 · 소유를 검사)
    const pg = await startRolePg();
    container = pg.container;
    ({ db, pool } = createDb(pg.uri('neodb_owner'), 4));
    const old = onlyFirstMigration();
    try { await migrate(db, { migrationsFolder: old }); } finally { rmSync(old, { recursive: true, force: true }); }
    for (const r of LEGACY) {
      await pool.query(
        `insert into audit.events (at, actor_id, actor_name, act, target, why, kind, result, ip, sys_code, for_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'HR', null)`,
        [r.at, r.actor, r.actor && `${r.actor} 이름`, r.act, r.target, r.why, r.kind, r.result, r.ip]);
    }
    legacyMaxId = (await pool.query<{ m: string }>('select max(id) as m from audit.events')).rows[0]!.m as unknown as number;
    await migrate(db, { migrationsFolder: migrations });
  });
  afterAll(async () => { await pool?.end(); await container?.stop(); });

  it('새 표는 at 범위 파티션 표이고 기본 키는 (id, at), 전후 값 jsonb 열이 있다', async () => {
    const { rows } = await pool.query<{ key: string; pk: string; cols: string }>(
      `select pg_get_partkeydef('audit.events'::regclass) as key,
              (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'audit.events'::regclass and contype = 'p') as pk,
              (select string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' order by column_name) from information_schema.columns
                where table_schema = 'audit' and table_name = 'events' and column_name in ('before','after')) as cols`);
    expect(rows[0]).toEqual({ key: 'RANGE (at)', pk: 'PRIMARY KEY (id, at)', cols: 'after:jsonb:YES,before:jsonb:YES' });
  });

  it('행 수 · 값이 옛 표와 같고(전후 값은 null) 옛 표는 지우지 않고 남아 있다', async () => {
    const old = await pool.query(`select ${COLS} from audit.events_legacy order by id`);
    const neu = await pool.query(`select ${COLS}, before, after from audit.events order by id`);
    expect(old.rows).toHaveLength(LEGACY.length);
    expect(neu.rows.map(({ before, after, ...r }) => { expect([before, after]).toEqual([null, null]); return r; })).toEqual(old.rows);
    expect(old.rows.map((r) => r.act)).toEqual(LEGACY.map((r) => r.act));
    const check = await pool.query<{ n: string }>('select audit.events_legacy_check() as n');
    expect(Number(check.rows[0]!.n)).toBe(LEGACY.length);
  });

  it('옛 행의 달마다 + 이번 달 · 다음 달 파티션이 UTC 월 경계로 있다(TS 계산과 같은 이름 · 범위)', async () => {
    const c = await pool.connect();
    try {
      await c.query("set time zone 'UTC'");
      const { rows } = await c.query<{ name: string; bound: string }>(
        `select c.relname as name, pg_get_expr(c.relpartbound, c.oid) as bound
           from pg_inherits i join pg_class c on c.oid = i.inhrelid
          where i.inhparent = 'audit.events'::regclass order by 1`);
      const want = new Map<string, { from: string; to: string }>();
      for (const r of LEGACY) { const p = auditPartitionFor(new Date(r.at)); want.set(p.name, p); }
      for (const p of auditPartitionsToEnsure(new Date())) want.set(p.name, p);
      expect(rows.map((r) => r.name)).toEqual([...want.keys()].sort());
      expect([...want.keys()]).toEqual(expect.arrayContaining(['events_y2025m03', 'events_y2025m04', 'events_y2025m12', 'events_y2026m01']));
      expect(want.has('events_y2026m02')).toBe(false);
      for (const r of rows) {
        const p = want.get(r.name)!;
        const iso = (s: string) => new Date(s.replace(' ', 'T').replace('+00', 'Z')).toISOString();
        const m = /FROM \('([^']+)'\) TO \('([^']+)'\)/.exec(r.bound)!;
        expect([iso(m[1]!), iso(m[2]!)]).toEqual([p.from, p.to]);
      }
      // 서울 1월 1일 08:59:59는 UTC 12월 31일 — 12월 파티션에 들어갔다
      const placed = await c.query<{ part: string }>(
        `select tableoid::regclass::text as part from audit.events where act = '권한 거부'`);
      expect(placed.rows[0]!.part).toBe('audit.events_y2025m12');
    } finally { c.release(); }
  });

  it('새 행 쓰기: 순번이 옛 행과 겹치지 않고 전후 값이 그대로 저장된다', async () => {
    await db.transaction(async (tx) => {
      await insertAudit(tx, {
        act: '역할 변경', target: 'kim', kind: 'admin', actor: { id: 'admin', name: '관리자' },
        before: { roles: ['modeler'] }, after: { roles: ['modeler', 'da'] },
      });
    });
    const { rows } = await pool.query<{ id: string; before: unknown; after: unknown; n: number }>(
      `select id, before, after, (select count(*)::int from audit.events where id = e.id) as n
         from audit.events e where act = '역할 변경' and before is not null`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.id)).toBeGreaterThan(Number(legacyMaxId));
    expect(rows[0]).toMatchObject({ before: { roles: ['modeler'] }, after: { roles: ['modeler', 'da'] }, n: 1 });
  });

  it('다음 달 파티션 미리 만들기: 두 번 불러도 안전(두 번째는 아무것도 안 만듦) · 동시 호출도 한 번만 만든다', async () => {
    const when = new Date('2030-12-15T00:00:00Z');
    expect(await ensureAuditPartitions(db, when)).toEqual(['events_y2030m12', 'events_y2031m01']);
    expect(await ensureAuditPartitions(db, when)).toEqual([]);
    const far = new Date('2032-06-10T00:00:00Z');
    const both = await Promise.all([ensureAuditPartitions(db, far), ensureAuditPartitions(db, far)]);
    expect(both.flat().sort()).toEqual(['events_y2032m06', 'events_y2032m07']);
    const n = await pool.query<{ n: number }>(
      `select count(*)::int as n from pg_inherits where inhparent = 'audit.events'::regclass
          and inhrelid::regclass::text in ('audit.events_y2032m06', 'audit.events_y2032m07')`);
    expect(n.rows[0]!.n).toBe(2);
  });

  it('SQL 함수는 세션 시간대와 상관없이 UTC 달로 이름을 정한다(서울 2034-01-01 08:59 → 2033년 12월)', async () => {
    const c = await pool.connect();
    try {
      await c.query("set time zone 'Asia/Seoul'");
      const { rows } = await c.query<{ name: string }>(
        "select audit.ensure_events_partition('2034-01-01 08:59:59+09') as name");
      expect(rows[0]!.name).toBe(auditPartitionFor(new Date('2034-01-01T08:59:59+09:00')).name);
      expect(rows[0]!.name).toBe('events_y2033m12');
    } finally { c.release(); }
  });

  // 리뷰 TP103b-01 — 다음 달 계산(timestamptz + 1 month)이 세션 시간대로 돌아 비UTC 세션에서 다음 UTC 달이 빠지던 것
  it('비UTC 세션(뉴욕 · 서울)에서도 UTC 월초 · 월말 경계 시각이면 이번 달 · 다음 달을 둘 다 UTC 경계로 만든다', async () => {
    const cases = [
      { tz: 'America/New_York', at: '2036-03-01T00:30:00Z' }, // UTC 월초 — 뉴욕은 아직 2월 29일
      { tz: 'America/New_York', at: '2036-01-31T02:00:00Z' }, // 뉴욕 1월 30일 + 1달 = 2월 29일 21시 = UTC 3월 1일
      { tz: 'America/New_York', at: '2037-05-31T23:30:00Z' }, // UTC 월말
      { tz: 'Asia/Seoul', at: '2038-01-31T23:30:00Z' }, // UTC 월말 — 서울은 이미 2월 1일
      { tz: 'Asia/Seoul', at: '2038-04-01T00:30:00Z' }, // UTC 월초
    ];
    const c = await pool.connect();
    try {
      for (const k of cases) {
        await c.query(`set time zone '${k.tz}'`);
        const got = await c.query<{ name: string }>('select audit.ensure_events_partitions($1::timestamptz, 1) as name', [k.at]);
        const want = auditPartitionsToEnsure(new Date(k.at));
        expect(got.rows.map((r) => r.name).sort(), `${k.tz} ${k.at}`).toEqual(want.map((p) => p.name));
        await c.query("set time zone 'UTC'");
        const { rows } = await c.query<{ name: string; bound: string }>(
          `select c.relname as name, pg_get_expr(c.relpartbound, c.oid) as bound from pg_class c
            where c.relnamespace = 'audit'::regnamespace and c.relname = any($1) order by 1`, [want.map((p) => p.name)]);
        const iso = (s: string) => new Date(s.replace(' ', 'T').replace('+00', 'Z')).toISOString();
        expect(rows.map((r) => {
          const m = /FROM \('([^']+)'\) TO \('([^']+)'\)/.exec(r.bound)!;
          return { name: r.name, from: iso(m[1]!), to: iso(m[2]!) };
        }), `${k.tz} ${k.at} 경계`).toEqual(want);
      }
    } finally { await c.query('reset time zone'); c.release(); }
  });

  // 리뷰 TP103b-02 — insertAudit는 트랜잭션 핸들만 받는다(타입은 audit-tx-type.test.ts). 업무와 함께 되돌아가는지 실제 DB로
  it('업무 변경과 감사를 한 트랜잭션에 쓰고 롤백하면 감사 행도 남지 않는다', async () => {
    const id = `it-audit-rb-${Date.now()}`;
    await expect(db.transaction(async (tx) => {
      await tx.insert(reservedIds).values({ id });
      await insertAudit(tx, { act: '롤백 시험', target: id, actor: { id: 'admin', name: '관리자' }, after: { id } });
      const seen = await tx.execute<{ n: number }>(sql`select count(*)::int as n from audit.events where target = ${id}`);
      expect(seen.rows[0]!.n).toBe(1); // 트랜잭션 안에서는 보인다
      tx.rollback();
    })).rejects.toThrow(/Rollback/i);
    const left = await pool.query<{ ids: number; audits: number }>(
      `select (select count(*)::int from iam.reserved_ids where id = $1) as ids,
              (select count(*)::int from audit.events where target = $1) as audits`, [id]);
    expect(left.rows[0]).toEqual({ ids: 0, audits: 0 });
  });

  // 리뷰 TP103b-03 — 저장 경계에서 중첩 민감 칸을 가린다(auditDiff를 거치지 않은 직접 입력)
  it('insertAudit로 저장한 전후 값에는 중첩 · 배열 안 민감 칸의 원래 값이 남지 않는다', async () => {
    await db.transaction((tx) => insertAudit(tx, {
      act: '가림 시험', actor: null,
      before: { auth: { pwHash: '$argon2id$v=19$HASH-1' }, sessions: [{ id: 's1', token: 'TOKEN-1' }] },
      after: { auth: { PW_HASH: '$argon2id$v=19$HASH-2' }, api: { clientSecret: 'SECRET-1' }, pwTemp: false },
    }));
    const { rows } = await pool.query<{ before: unknown; after: unknown; raw: string }>(
      "select before, after, before::text || after::text as raw from audit.events where act = '가림 시험'");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.raw).not.toMatch(/HASH-1|HASH-2|TOKEN-1|SECRET-1/);
    expect(rows[0]).toMatchObject({
      before: { auth: { pwHash: '(가림)' }, sessions: [{ id: 's1', token: '(가림)' }] },
      after: { auth: { PW_HASH: '(가림)' }, api: { clientSecret: '(가림)' }, pwTemp: false },
    });
  });

  it('파티션이 없는 달의 행 쓰기는 실패하고, 같은 트랜잭션의 업무 변경도 함께 되돌아간다(기본 파티션 없음)', async () => {
    const id = `it-audit-nopart-${Date.now()}`;
    await expect(db.transaction(async (tx) => {
      await tx.insert(reservedIds).values({ id });
      await tx.execute(sql`insert into audit.events (at, act) values ('2040-01-15T00:00:00Z', '파티션 없음')`);
    })).rejects.toMatchObject({ cause: expect.objectContaining({ code: '23514' }) });
    const left = await pool.query('select count(*)::int as n from iam.reserved_ids where id = $1', [id]);
    expect(left.rows[0].n).toBe(0);
    const def = await pool.query<{ n: number }>(
      `select count(*)::int as n from pg_partitioned_table where partrelid = 'audit.events'::regclass and partdefid <> 0`);
    expect(def.rows[0]!.n).toBe(0);
  });

  it('대조 함수는 복사본이 옛 표와 다르면 예외를 낸다(마이그레이션이 멈추는 조건)', async () => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query("delete from audit.events where act = '사용 중지'");
      await expect(c.query('select audit.events_legacy_check()')).rejects.toThrow(/복사 대조 실패/);
      await c.query('rollback');
      await c.query('begin');
      await c.query("update audit.events set why = '바뀜' where act = '역할 변경' and before is null");
      await expect(c.query('select audit.events_legacy_check()')).rejects.toThrow(/값이 다른 행 1/);
      await c.query('rollback');
    } finally { c.release(); }
  });

  it('잘못된 개월 수는 SQL 함수도 거부하고, 마이그레이션을 다시 돌려도 아무것도 바뀌지 않는다', async () => {
    await expect(pool.query('select audit.ensure_events_partitions(now(), -1)')).rejects.toThrow(/0 이상/);
    await expect(pool.query('select audit.ensure_events_partition(null)')).rejects.toThrow(/비어 있습니다/);
    const before = await pool.query('select count(*)::int as n from audit.events');
    await migrate(db, { migrationsFolder: migrations });
    const after = await pool.query('select count(*)::int as n from audit.events');
    expect(after.rows[0].n).toBe(before.rows[0].n);
    const applied = await pool.query('select count(*)::int as n from drizzle.__drizzle_migrations');
    const journal = JSON.parse(readFileSync(join(migrations, 'meta/_journal.json'), 'utf8')) as { entries: unknown[] };
    expect(applied.rows[0].n).toBe(journal.entries.length); // 0000 · 0001 · 0002(T-P1-17) …
  });
});
