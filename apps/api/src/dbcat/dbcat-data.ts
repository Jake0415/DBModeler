/**
 * dbcat 판 행(T-P5-203) — 판 행 ↔ domain DbcatData(목업과 같은 칸 s · t · c …) · 판 행 넣기(묶음) · 숫자 칸 검사(F-1555).
 * 이름은 원래 철자 그대로(R-05 · V1-03) — 정렬도 바이트 순(COLLATE "C")이라 대소문자만 다른 이름이 섞이지 않는다.
 */
import { asc, eq, sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import {
  DBCAT_FMT, dbcatCsvRows, dbcatKindOf, type DbcatColumn, type DbcatCons, type DbcatCsvRow, type DbcatData, type DbcatKind, type DbcatTable,
} from '@neodb/domain';
import { SC, SK, ST, type Q } from './dbcat-access.js';

const C = (col: unknown) => sql`${col} collate "C"`;

/** 판 행 전부 — 판 비교(dbcatDiff) · 이전 판 대비 변경 요약에 쓴다 */
export async function loadSnapData(db: Q, snapshotId: string): Promise<DbcatData> {
  const [t, c, k] = await Promise.all([
    db.select().from(ST).where(eq(ST.snapshotId, snapshotId)).orderBy(C(ST.schemaName), C(ST.tableName)),
    db.select().from(SC).where(eq(SC.snapshotId, snapshotId)).orderBy(C(SC.schemaName), C(SC.tableName), asc(SC.columnId), C(SC.columnName)),
    db.select().from(SK).where(eq(SK.snapshotId, snapshotId)).orderBy(C(SK.schemaName), C(SK.tableName), C(SK.constraintName), asc(SK.position)),
  ]);
  return {
    tables: t.map(tableOf),
    columns: c.map(columnOf),
    cons: k.map(consOf),
  };
}

export const tableOf = (r: typeof ST.$inferSelect): DbcatTable => ({
  s: r.schemaName, t: r.tableName, ty: r.tableType as DbcatTable['ty'], cm: r.comments, rows: r.numRows, an: r.lastAnalyzed, pt: r.partitioned === 'Y' ? 'Y' : 'N',
});
export const columnOf = (r: typeof SC.$inferSelect): DbcatColumn => ({
  s: r.schemaName, t: r.tableName, i: r.columnId, c: r.columnName, dt: r.dataType, len: r.dataLength, cu: r.charUsed, p: r.dataPrecision, sc: r.dataScale,
  nl: r.nullable === 'N' ? 'N' : 'Y', df: r.dataDefault, cm: r.comments,
});
export const consOf = (r: typeof SK.$inferSelect): DbcatCons => ({
  s: r.schemaName, t: r.tableName, k: r.constraintName, ty: r.constraintType as DbcatCons['ty'], c: r.columnName, pos: r.position,
  rs: r.rSchemaName, rt: r.rTableName, rc: r.rColumnName, dr: r.deleteRule,
});

/** 한 번에 넣는 행 수 — 매개변수 상한(65535) 안 */
export const INSERT_CHUNK = 2000;

/** 판 행 넣기 — 판(snapshots) 행을 넣은 같은 트랜잭션에서만(트리거 dbcat.open_only) */
export async function insertSnapData(tx: DbTx, snapshotId: string, d: DbcatData, chunk = INSERT_CHUNK): Promise<void> {
  for (let i = 0; i < d.tables.length; i += chunk) {
    await tx.insert(ST).values(d.tables.slice(i, i + chunk).map((x) => ({
      snapshotId, schemaName: x.s, tableName: x.t, tableType: x.ty, comments: x.cm, numRows: x.rows, lastAnalyzed: x.an, partitioned: x.pt,
    })));
  }
  for (let i = 0; i < d.columns.length; i += chunk) {
    await tx.insert(SC).values(d.columns.slice(i, i + chunk).map((x) => ({
      snapshotId, schemaName: x.s, tableName: x.t, columnName: x.c, columnId: x.i, dataType: x.dt, dataLength: x.len, charUsed: x.cu,
      dataPrecision: x.p, dataScale: x.sc, nullable: x.nl, dataDefault: x.df, comments: x.cm,
    })));
  }
  for (let i = 0; i < d.cons.length; i += chunk) {
    await tx.insert(SK).values(d.cons.slice(i, i + chunk).map((x) => ({
      snapshotId, schemaName: x.s, tableName: x.t, constraintName: x.k, columnName: x.c, constraintType: x.ty, position: x.pos,
      rSchemaName: x.rs, rTableName: x.rt, rColumnName: x.rc, deleteRule: x.dr,
    })));
  }
}

// ───────────────────────── 숫자 칸 검사(F-1555) ─────────────────────────

/** 판 행의 정수 칸 — 열 이름 → 범위(integer 칸은 int4, bigint 칸은 안전한 정수) */
const INT4 = { min: -2147483648, max: 2147483647 };
const BIG = { min: Number.MIN_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER };
export const DBCAT_INT_COLS: Readonly<Record<DbcatKind, Readonly<Record<string, { min: number; max: number }>>>> = {
  tables: { NUM_ROWS: BIG },
  columns: { COLUMN_ID: INT4, DATA_LENGTH: BIG, DATA_PRECISION: INT4, DATA_SCALE: INT4 },
  cons: { POSITION: INT4 },
};

/** 읽은 파일 하나(종류 판별 전) — CSV는 행, 엑셀은 worker가 바꾼 행 */
export interface NumCheckFile { name: string; rows: readonly DbcatCsvRow[] }

/**
 * 정수 칸에 소수 · 범위 밖 값이 있으면 막는 글(파일 · 행 번호 · 열 · 값, 앞 5건 + ‘외 n’). domain dbcatParse는 숫자로만 바꾸므로
 * COLUMN_ID=1.5가 미리보기를 통과해 판 저장(정수 칸)에서 거부되던 것을 미리보기에서 막는다. 숫자가 아닌 글자는 domain처럼 빈 값으로 본다(막지 않음).
 */
export function dbcatNumBlocks(files: readonly NumCheckFile[]): string[] {
  const out: string[] = [];
  for (const f of files) {
    const head = f.rows[0]?.v.map((x) => String(x ?? '').trim().toUpperCase());
    if (!head) continue;
    const kind = dbcatKindOf(head).kind;
    if (!kind) continue;
    const cols = Object.entries(DBCAT_INT_COLS[kind]).map(([n, r]) => ({ n, r, i: head.indexOf(n) })).filter((x) => x.i >= 0);
    if (!cols.length) continue;
    const bad: string[] = [];
    for (const row of f.rows.slice(1)) {
      for (const c of cols) {
        const raw = String(row.v[c.i] ?? '').trim();
        if (raw === '' || isNaN(+raw)) continue;
        const v = +raw;
        if (!Number.isInteger(v) || v < c.r.min || v > c.r.max) bad.push(`${row.n}행 ${c.n}=${raw}`);
      }
    }
    if (bad.length) out.push(`${f.name}(${DBCAT_FMT[kind].n}): 정수가 아니거나 범위를 벗어난 값 ${bad.length}건 — ${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ` 외 ${bad.length - 5}` : ''}`);
  }
  return out;
}

/** CSV 글 → 행(형식 오류면 null — domain dbcatParse가 같은 글로 다시 막는다) */
export function csvRowsOrNull(text: string): DbcatCsvRow[] | null {
  const r = dbcatCsvRows(text);
  return r.err ? null : r.rows;
}
