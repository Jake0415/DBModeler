import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DBCAT_METHODS, DBCAT_SNAPSHOT_FMTS, INTAKE_BATCH_KINDS, MODEL_BATCH_KINDS } from '@neodb/domain';
import { DBCAT_METHODS_DB, DBCAT_SNAPSHOT_FMTS_DB, dbcatSnapshots, dbcatSources } from '../src/schema-dbcat.js';
import { INTAKE_BATCH_KINDS_DB } from '../src/schema-intake.js';
import { MODEL_BATCH_KINDS_DB } from '../src/schema-model-store.js';

/** T-P5-208 — 0044: 보관 원천의 시스템 사본(C3-6) · 가져오기 출처 dbcat(C3-5). 데이터를 지우지 않는다 */
const SQL = readFileSync(fileURLToPath(new URL('../migrations/0044_p5_208_dbcat_c3.sql', import.meta.url)), 'utf8');

describe('0044 DB 카탈로그 C3', () => {
  it('값 목록이 domain과 같다 — 묶음 종류 dbcat · 변경 묶음 import_dbcat · 수집 방식', () => {
    expect(INTAKE_BATCH_KINDS_DB).toEqual(INTAKE_BATCH_KINDS);
    expect(MODEL_BATCH_KINDS_DB).toEqual(MODEL_BATCH_KINDS);
    expect(DBCAT_METHODS_DB).toEqual(DBCAT_METHODS);
    expect(DBCAT_SNAPSHOT_FMTS_DB).toEqual(DBCAT_SNAPSHOT_FMTS);
  });

  it('판 형식(TP5208-03) — fmt는 v1 · ddl, DDL 판(method ddl)만 fmt ddl(snapshots_fmt_ck)', () => {
    const cfg = getTableConfig(dbcatSnapshots);
    expect(cfg.columns.find((c) => c.name === 'fmt')).toMatchObject({ notNull: true, enumValues: [...DBCAT_SNAPSHOT_FMTS] });
    expect(cfg.checks.map((c) => c.name)).toContain('snapshots_fmt_ck');
    expect(SQL).toMatch(/ADD CONSTRAINT "snapshots_fmt_ck" CHECK \("dbcat"\."snapshots"\."fmt" in \('v1', 'ddl'\) and \("dbcat"\."snapshots"\."method" = 'ddl'\) = \("dbcat"\."snapshots"\."fmt" = 'ddl'\)\)/);
  });

  it('원천에 시스템 이름 · 영구 삭제일 사본 칸(둘 다 있거나 둘 다 없음)', () => {
    const cfg = getTableConfig(dbcatSources);
    expect(cfg.columns.find((c) => c.name === 'sys_name_snapshot')).toMatchObject({ notNull: false, columnType: 'PgText' });
    expect(cfg.columns.find((c) => c.name === 'archived_at')).toMatchObject({ notNull: false, columnType: 'PgTimestamp' });
    expect(cfg.checks.map((c) => c.name)).toContain('sources_arch_ck');
  });

  it('마이그레이션은 값 목록을 넓히고 칸을 더할 뿐 — 지우는 문장이 없다 · 영구 삭제 때 사본을 채우는 트리거 · 앱 계정 UPDATE 권한', () => {
    expect(SQL).not.toMatch(/\b(DROP\s+TABLE|DROP\s+COLUMN|DELETE\s+FROM|TRUNCATE)\b/i);
    expect(SQL).toMatch(/^-- 되돌리기/m);
    const journal = JSON.parse(readFileSync(fileURLToPath(new URL('../migrations/meta/_journal.json', import.meta.url)), 'utf8')) as { entries: Array<{ idx: number; tag: string }> };
    expect(journal.entries.find((e) => e.idx === 44)).toMatchObject({ idx: 44, tag: '0044_p5_208_dbcat_c3' });
    expect(SQL).toContain("'import_dbcat'");
    expect(SQL).toContain("('model_def', 'ddl', 'dbcat')");
    expect(SQL).toMatch(/AFTER INSERT ON catalog\.reserved_system_codes/);
    expect(SQL).toMatch(/GRANT UPDATE \("sys_name_snapshot", "archived_at"\) ON "dbcat"\."sources" TO neodb_app/);
  });
});
