import { describe, expect, it } from 'vitest';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { DBCAT_DBMS, DBCAT_ENV_CODES, DBCAT_KINDS, DBCAT_SOURCE_STATUSES } from '@neodb/domain';
import {
  DBCAT_CONFORM_STATUSES_DB, DBCAT_CONS_TYPES_DB, DBCAT_DBMS_DB, DBCAT_ENV_CODES_DB, DBCAT_MATCH_KINDS_DB, DBCAT_PREVIEW_STATUSES_DB, DBCAT_SOURCE_STATUSES_DB, DBCAT_TABLE_TYPES_DB,
  dbcatConformItems, dbcatMatchRuns, dbcatPreviews, dbcatSnapColumns, dbcatSnapConstraints, dbcatSnapshots, dbcatSnapTables, dbcatSources,
} from '../src/schema-dbcat.js';

/** T-P5-202 — dbcat 스키마 값 목록이 domain과 같다(schema-dbcat은 접합 때문에 domain을 import하지 않는다) · 표 · 칸 이름이 계약 칸과 맞는다 */
describe('dbcat 스키마 ↔ domain 값 목록', () => {
  it('[BH-db-catalog-029] 환경 코드 · DBMS · 원천 상태 수가 domain과 같다', () => {
    expect(DBCAT_ENV_CODES_DB).toEqual(Object.values(DBCAT_ENV_CODES));
    expect(DBCAT_DBMS_DB).toEqual(DBCAT_DBMS);
    expect(DBCAT_SOURCE_STATUSES_DB).toHaveLength(DBCAT_SOURCE_STATUSES.length);
    expect(DBCAT_KINDS).toHaveLength(3);
    expect(DBCAT_TABLE_TYPES_DB).toEqual(['TABLE', 'VIEW', 'MVIEW']);
    expect(DBCAT_CONS_TYPES_DB).toEqual(['P', 'U', 'R', 'C']);
    expect(DBCAT_MATCH_KINDS_DB).toEqual(['same', 'diff', 'model', 'db', 'ex']);
    expect(DBCAT_CONFORM_STATUSES_DB).toEqual(['ok', 'dom', 'term', 'word', 'ex']);
    // 계약 DbcatPreview.status와 같다(dbcatCreatePreview 201 ready · 202 reading)
    expect(DBCAT_PREVIEW_STATUSES_DB).toEqual(['reading', 'ready', 'failed']);
    expect(getTableConfig(dbcatPreviews).name).toBe('previews');
  });
  it('[BH-db-catalog-019] 표는 dbcat 스키마 · 판 행 키는 판 · 스키마 · 테이블(· 컬럼 · 제약) 원래 철자', () => {
    const cfg = [dbcatSources, dbcatSnapshots, dbcatSnapTables, dbcatSnapColumns, dbcatSnapConstraints, dbcatMatchRuns, dbcatConformItems].map((t) => getTableConfig(t));
    expect(cfg.map((c) => `${c.schema}.${c.name}`)).toEqual(['dbcat.sources', 'dbcat.snapshots', 'dbcat.snap_tables', 'dbcat.snap_columns', 'dbcat.snap_constraints', 'dbcat.match_runs', 'dbcat.conform_items']);
    expect(cfg[2]!.primaryKeys[0]!.columns.map((c) => c.name)).toEqual(['snapshot_id', 'schema_name', 'table_name']);
    expect(cfg[3]!.primaryKeys[0]!.columns.map((c) => c.name)).toEqual(['snapshot_id', 'schema_name', 'table_name', 'column_name']);
    expect(cfg[4]!.primaryKeys[0]!.columns.map((c) => c.name)).toEqual(['snapshot_id', 'schema_name', 'table_name', 'constraint_name', 'column_name']);
    // TP5202-03 — 비교 · 준수 실행 재사용 키(domain dbcatMatchRunKey · dbcatConformRunKey)는 판 × 종류마다 하나
    const run = getTableConfig(dbcatMatchRuns);
    expect(run.columns.find((c) => c.name === 'input_key')).toMatchObject({ notNull: true });
    // TP5202-09 — 긴 키(영역이 많은 시스템)는 B-tree 행 크기 제한을 넘으므로 유일 색인은 키의 sha256(input_hash, DB가 계산)에 건다
    const hash = run.columns.find((c) => c.name === 'input_hash');
    expect(hash).toMatchObject({ notNull: true });
    expect(hash?.generated).toBeDefined();
    const ix = run.indexes.map((i) => `${i.config.name} ${i.config.unique} ${i.config.columns.map((c) => (c as { name: string }).name).join(',')}`);
    expect(ix).toContain('match_runs_input_uq true snapshot_id,kind,input_hash');
    expect(ix.filter((x) => x.includes('input_key'))).toEqual([]);
    // 원천은 catalog.systems 외래 키가 없다(CAT-9 — 시스템을 영구 삭제해도 보관)
    expect(cfg[0]!.foreignKeys).toEqual([]);
  });
});
