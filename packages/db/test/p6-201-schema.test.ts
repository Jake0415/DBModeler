import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { opsJobRuns } from '../src/schema-ops.js';

/**
 * T-P6-201 수정 2(D-187) — 0050: ops.job_runs.queue_job_id(pg-boss 작업 id, NULL 허용) + 조회 색인. 더하기만(기존 행 · 칸 변경 · 삭제 없음).
 * 강제 종료 시도의 소진 판정을 같은 큐의 아무 실패가 아니라 그 작업의 상태로만 한다(재리뷰 TP6201-RR1-02 · 설계 §8.10 T-09).
 * neodb_ops_worker 권한은 표 단위(0048 · 10-roles.sql)라 새 칸에 따로 주지 않는다.
 */
const read = (rel: string) => {
  const f = fileURLToPath(new URL(rel, import.meta.url));
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
};
const SQL = read('../migrations/0050_p6_201_job_queue_id.sql');
const DOWN = read('../rollback/0050-down.sql');
const ROLES = read('../../../infra/postgres/initdb/10-roles.sql');
const JOURNAL = JSON.parse(read('../migrations/meta/_journal.json')) as { entries: Array<{ idx: number; tag: string }> };

describe('0050 계약(D-187)', () => {
  it('마이그레이션 0050_p6_201_job_queue_id가 저널 다음 번호 · 더하기만(지우는 문장 없음)', () => {
    expect(JOURNAL.entries.at(-1)).toMatchObject({ idx: 50, tag: '0050_p6_201_job_queue_id' });
    expect(SQL).not.toMatch(/\bDROP\b|\bDELETE\s+FROM\b|\bTRUNCATE\b|\bALTER\s+COLUMN\b/i);
    expect(SQL).toContain('ALTER TABLE "ops"."job_runs" ADD COLUMN "queue_job_id" uuid;');
    expect(SQL).toContain('CREATE INDEX "job_runs_queue_job_idx" ON "ops"."job_runs" USING btree ("queue_job_id")');
  });

  it('drizzle 스키마 — queue_job_id uuid NULL 허용 · 색인', () => {
    const t = getTableConfig(opsJobRuns);
    const col = t.columns.find((c) => c.name === 'queue_job_id');
    expect(col?.getSQLType()).toBe('uuid');
    expect(col?.notNull).toBe(false);
    expect(t.indexes.map((i) => i.config.name)).toContain('job_runs_queue_job_idx');
  });

  it('neodb_ops_worker 권한은 표 단위 그대로(새 칸 포함) — 열 단위로 바꾸지 않았다', () => {
    expect(ROLES).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON ops.checks, ops.job_runs, ops.alerts TO neodb_ops_worker;');
    expect(SQL).not.toMatch(/GRANT|REVOKE/);
  });

  it('되돌리기(rollback/0050-down.sql) — 마지막 적용이 0050인지 확인 · 색인 · 칸 떼기 · 적용 기록 빼기, 한 트랜잭션', () => {
    expect(DOWN).toMatch(/^BEGIN;$/m);
    expect(DOWN).toMatch(/^COMMIT;$/m);
    expect(DOWN).toContain('DROP INDEX "ops"."job_runs_queue_job_idx";');
    expect(DOWN).toContain('ALTER TABLE "ops"."job_runs" DROP COLUMN "queue_job_id";');
    expect(DOWN).toMatch(/0050이 아닙니다/);
    expect(DOWN).toMatch(/DELETE FROM drizzle\.__drizzle_migrations WHERE created_at = \d+ AND hash = '[0-9a-f]{64}';/);
  });
});
