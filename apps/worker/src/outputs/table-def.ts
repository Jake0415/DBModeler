// 테이블 정의서 만들기(T-P2-702 · OUT-R04) — 작업 줄 = outputs.exports 행(kind table_def, queued → running → done | failed — 0009 exports_guard가 전이를 막아 준다).
// 깨우기: api가 행을 넣은 트랜잭션의 pg_notify(EXPORT_QUEUE_CHANNEL) → LISTEN(table-def-wake.ts) → 이 작업을 넣는다. 1분 cron은 안전망.
// 한 번 돌 때 queued 행을 FOR UPDATE SKIP LOCKED로 하나씩 잡아 running → 사본 다시 읽기(행의 snapshot_id) → exceljs 스트리밍(WorkbookWriter)으로
// FILES_DIR/exports/<id>.xlsx → done(file_key · file_sha256 · bytes). 실패면 파일을 지우고 failed. 시트 구성은 목업 outputs.html 167줄(기관 양식 FB-9는 사람 자료 대기).
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { and, asc, eq } from 'drizzle-orm';
import type pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { schema, type Db } from '@neodb/db';
import type { LogicalType } from '@neodb/domain';
import { physType } from '@neodb/rules';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { keyPath } from '../intake/read-model-def.js';
import { systemTypeMap } from '../intake/plan-context.js';

export const TABLE_DEF_JOB = 'outputs.table_def';
/** 안전망 — 알림을 놓쳐도 1분 안에 */
export const TABLE_DEF_CRON = '* * * * *';
/**
 * 작업 임대(TP2702-07) — 행을 잡는 트랜잭션 안에서 세션 advisory 잠금(TABLE_DEF_LEASE_CLASS, hashtext(id))을 걸고, 만드는 동안 그 연결을 쥔다.
 * worker가 죽으면 연결이 끊겨 잠금이 풀린다. 회수는 running 행 중 잠금을 잡을 수 있는 것(= 쥔 worker가 없음)만 failed로 — 큐 등록 시각(at)과 무관.
 * 시작 시각 칸이 없어도(마이그레이션 없음) 오래 대기한 뒤 막 시작한 행을 다른 worker가 failed로 만들지 않는다.
 */
export const TABLE_DEF_LEASE_CLASS = 7020;
export const TABLE_DEF_HEADERS = ['컬럼명', '논리명', '타입', 'PK', '필수', '기본값', '도메인', '정의'] as const;
export const TABLE_DEF_LIST_HEADERS = ['번호', '테이블명', '논리명', '컬럼 수', '설명'] as const;
export const TABLE_DEF_LIST_SHEET = '목록';

const X = schema.outputExports, SNAP = schema.snapshots, SYS = schema.systems, LT = schema.logicalTypes, DOM = schema.domains;

/* ---------- 시트 구성(순수) ---------- */

interface Attr { id: string; name: string; phys: string; type: string | null; len: number | null; scale: number | null; pk: boolean; nn: boolean; dom?: string | null; desc: string; del?: unknown }
interface Entity { id: string; name: string; phys: string; desc: string; ref?: unknown; del?: unknown; attrs: Attr[] }
export interface TableDefModel { entities: Entity[]; extra?: { attrs?: Record<string, { def?: string }> } }
export interface TableDefCtx { dbms: string; systemCode: string; types: readonly LogicalType[]; typeMap: Record<string, unknown>; domainName: (dom: string) => string | null }
export interface TableSheet { name: string; entityId: string; phys: string; logical: string; desc: string; rows: string[][] }

/** 시트 이름 — ‘<물리명> <논리명>’, 엑셀 금지 글자([ ] : * ? / 역슬래시)는 _, 31자, 같은 이름은 (2) (3)… */
export function sheetName(phys: string, name: string, taken: Set<string>): string {
  const bad = new Set(['[', ']', ':', '*', '?', '/', String.fromCharCode(92)]);
  const base = [...`${phys || '—'} ${name}`.trim()].map((c) => (bad.has(c) ? '_' : c)).join('').replace(/^'+|'+$/g, '') || '테이블';
  let n = base.slice(0, 31), i = 2;
  while (taken.has(n.toLowerCase()) || n === TABLE_DEF_LIST_SHEET) { const suf = ` (${i++})`; n = base.slice(0, 31 - suf.length) + suf; }
  taken.add(n.toLowerCase());
  return n;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 사본 → 테이블마다 시트(참조 엔터티 · 지운 항목 제외, 물리명 순 — 물리명 없는 것은 뒤에 논리명 순) */
export function tableDefSheets(model: TableDefModel, c: TableDefCtx): TableSheet[] {
  const ents = (model.entities ?? []).filter((e) => !e.ref && !e.del)
    .sort((a, b) => (!!a.phys !== !!b.phys ? (a.phys ? -1 : 1) : cmp((a.phys || a.name).toUpperCase(), (b.phys || b.name).toUpperCase()) || cmp(a.id, b.id)));
  const taken = new Set<string>();
  const sys = { code: c.systemCode, rules: c.typeMap as never };
  return ents.map((e) => ({
    name: sheetName(e.phys, e.name, taken), entityId: e.id, phys: e.phys, logical: e.name, desc: e.desc ?? '',
    rows: (e.attrs ?? []).filter((a) => !a.del).map((a) => {
      const lt = a.type ? c.types.find((t) => t.ab === a.type) : undefined;
      const ty = lt ? physType(lt, a.len, a.scale, c.dbms, sys).type : null;
      return [
        a.phys || '—', a.name, ty ?? (a.type ? `${a.type}${a.len != null ? `(${a.len}${a.scale != null ? `,${a.scale}` : ''})` : ''}` : '—'),
        a.pk ? 'Y' : '', a.nn || a.pk ? 'Y' : '', model.extra?.attrs?.[a.id]?.def ?? '', a.dom ? (c.domainName(a.dom) ?? a.dom) : '—', a.desc ?? '',
      ];
    }),
  }));
}

/** 스트리밍으로 xlsx 쓰기 — 행마다 commit(메모리에 시트를 쌓지 않는다) */
export async function writeTableDefXlsx(file: string, o: { title: string; sheets: readonly TableSheet[] }): Promise<void> {
  const wb = new ExcelJS.stream.xlsx.WorkbookWriter({ filename: file, useStyles: true, useSharedStrings: false });
  wb.creator = 'NeoDB';
  const list = wb.addWorksheet(TABLE_DEF_LIST_SHEET);
  list.addRow([o.title]).commit();
  list.addRow([...TABLE_DEF_LIST_HEADERS]).commit();
  o.sheets.forEach((s, i) => list.addRow([i + 1, s.phys || '—', s.logical, s.rows.length, s.desc]).commit());
  list.commit();
  for (const s of o.sheets) {
    const ws = wb.addWorksheet(s.name);
    ws.addRow([`${s.phys || '—'} ${s.logical}`]).commit();
    const h = ws.addRow([...TABLE_DEF_HEADERS]);
    h.font = { bold: true };
    h.commit();
    for (const r of s.rows) ws.addRow(r).commit();
    ws.commit();
  }
  await wb.commit();
}

/* ---------- 작업 ---------- */

export interface TableDefDeps {
  db: Db;
  filesDir: string;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
  /** 임대 연결을 꺼낼 풀 — 없으면 db의 $client(drizzle node-postgres) */
  pool?: pg.Pool;
}

const poolOf = (d: TableDefDeps): pg.Pool => {
  const p = d.pool ?? (d.db as unknown as { $client?: pg.Pool }).$client;
  if (!p) throw new Error('테이블 정의서 작업에 DB 풀이 없습니다');
  return p;
};

async function logicalTypes(db: Db): Promise<LogicalType[]> {
  return (await db.select().from(LT).orderBy(asc(LT.ab))).map((r) => ({
    ab: r.ab, name: r.name, arg: r.arg, kind: r.kind, scope: r.scope, status: r.status, ...(r.dbms ? { dbms: r.dbms } : {}),
    ...(r.phys ? { phys: r.phys as LogicalType['phys'] } : {}), description: r.description,
  })) as LogicalType[];
}

const sha256File = (file: string) => new Promise<string>((res, rej) => {
  const h = createHash('sha256');
  createReadStream(file).on('data', (b) => h.update(b)).on('error', rej).on('end', () => res(h.digest('hex')));
});

/**
 * 작업 연결 하나(TP2702R1-01 · 02) — 한 번 도는 동안 회수 · 잡기 · 임대 잠금 · 만들기의 조회 · 갱신을 모두 이 연결 하나로 한다.
 * 동시 작업 n개는 연결 n개만 쓰므로 풀이 작아도 서로 기다리다 막히지 않는다(남는 작업은 연결이 날 때까지 기다릴 뿐).
 * 빌린 직후 error 리스너를 단다 — 연결이 끊기면(쉬는 중 · XLSX 쓰는 중) 처리되지 않은 이벤트로 프로세스가 죽지 않고 그 작업만 멈춘다.
 * 반환은 finally 한 곳에서 정확히 한 번: 문제가 없으면 release(), 연결 장애 · 잠금 해제 실패 · 예외면 release(err)로 버린다(세션 잠금도 함께 풀린다).
 */
export async function withJobConnection<T>(d: TableDefDeps, fn: (db: Db, c: pg.PoolClient, broken: () => Error | null) => Promise<T>): Promise<T> {
  const c = await poolOf(d).connect();
  let broken: Error | null = null;
  const onError = (err: Error) => {
    broken ??= err;
    d.log?.warn('테이블 정의서 작업 연결이 끊겼습니다 — 이 작업을 멈춥니다', { err: err.message });
  };
  c.on('error', onError);
  let thrown: Error | null = null;
  try {
    const db = drizzle(c, { schema }) as unknown as Db;
    return await fn(db, c, () => broken);
  } catch (err) {
    thrown = err instanceof Error ? err : new Error(String(err));
    throw err;
  } finally {
    c.off('error', onError);
    const bad: Error | null = broken ?? thrown;
    c.release(bad ?? undefined);
  }
}

const lockSql = 'select pg_advisory_lock($1, hashtext($2::text))';
const unlockSql = 'select pg_advisory_unlock($1, hashtext($2::text))';

/** queued 행 하나를 잡아 running으로 + 같은 트랜잭션에서 임대 잠금(이 연결의 세션) — 없으면 null. 행 조회도 같은 연결 */
async function claimOn(c: pg.PoolClient, db: Db): Promise<typeof X.$inferSelect | null> {
  let id: string | undefined;
  await c.query('begin');
  try {
    const r = await c.query<{ id: string }>(`
      update outputs.exports set status = 'running'
      where id = (select id from outputs.exports where status = 'queued' and kind = 'table_def' order by at, id for update skip locked limit 1)
      returning id`);
    id = r.rows[0]?.id;
    if (id) await c.query(lockSql, [TABLE_DEF_LEASE_CLASS, id]);
    await c.query('commit');
  } catch (err) {
    await c.query('rollback').catch(() => {});
    throw err;
  }
  if (!id) return null;
  const [row] = await db.select().from(X).where(eq(X.id, id));
  if (!row) { await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, id]); return null; }
  return row;
}

/** 회수에 성공한 행의 파일 — 쓰던 .part와 이름을 바꾼 .xlsx 둘 다(TP2702R1-04: 이름을 바꾼 뒤 done 전에 죽은 경우) */
async function removeFiles(d: TableDefDeps, id: string): Promise<void> {
  for (const k of [`exports/${id}.xlsx.part`, `exports/${id}.xlsx`]) await fs.rm(keyPath(d.filesDir, k), { force: true }).catch(() => {});
}

/** 쥔 worker가 없는 running 행 회수 → failed(파일 지움). 임대 잠금을 잡을 수 있으면 쥔 쪽이 없다 */
async function reclaimOn(d: TableDefDeps, c: pg.PoolClient): Promise<number> {
  const rows = (await c.query<{ id: string }>("select id from outputs.exports where kind = 'table_def' and status = 'running'")).rows;
  let n = 0;
  for (const { id } of rows) {
    const got = (await c.query<{ ok: boolean }>('select pg_try_advisory_lock($1, hashtext($2::text)) as ok', [TABLE_DEF_LEASE_CLASS, id])).rows[0]?.ok;
    if (!got) continue;
    try {
      const r = await c.query("update outputs.exports set status = 'failed' where id = $1 and status = 'running'", [id]);
      if (r.rowCount) {
        n++;
        await removeFiles(d, id);
        d.log?.warn('테이블 정의서 작업을 회수했습니다 — 쥔 worker가 없음', { exportId: id });
      }
    } finally {
      await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, id]);
    }
  }
  return n;
}

/** 회수만(작업 연결 하나) */
export const reclaimStale = (d: TableDefDeps): Promise<number> => withJobConnection(d, (_db, c) => reclaimOn(d, c));

/**
 * 한 행 만들기 — done이면 파일 키, 실패면 failed(파일 지움).
 * broken = 작업 연결의 장애(withJobConnection) — XLSX를 쓰는 동안 임대를 잃었으면 해시 · 이름 바꾸기 전에 멈추고 .part를 지운다(F-477).
 * 끊긴 연결로는 행을 갱신할 수 없으므로 행은 running으로 남고, 세션 잠금이 풀린 뒤 다른 worker가 회수한다.
 */
export async function buildOne(d: TableDefDeps, row: typeof X.$inferSelect, broken: () => Error | null = () => null): Promise<'done' | 'failed'> {
  const alive = () => { const err = broken(); if (err) throw err; };
  const key = `exports/${row.id}.xlsx`;
  const file = keyPath(d.filesDir, key);
  const tmp = `${file}.part`;
  try {
    const [s] = await d.db.select({ body: SNAP.body, hash: SNAP.hash }).from(SNAP).where(eq(SNAP.id, row.snapshotId));
    if (!s || s.hash !== row.snapshotHash) throw new Error('산출물의 스냅샷을 읽을 수 없습니다');
    const [sys] = await d.db.select({ name: SYS.name }).from(SYS).where(eq(SYS.code, row.systemCode));
    const [types, tm, doms] = await Promise.all([
      logicalTypes(d.db), systemTypeMap(d.db, row.systemCode, row.dbms), d.db.select({ id: DOM.id, name: DOM.name }).from(DOM),
    ]);
    // TP2702-06 — 행에 적힌 판(만들기 때 적용할 판) = 지금 타입 매핑 판이어야 그 판으로 만든 것이다. 그사이 바뀌었으면 failed(다시 만들기)
    const applied = tm.rev ?? 0;
    if (applied !== row.typeRulesVer) throw new Error(`타입 규칙 판이 바뀌었습니다(행 ${row.typeRulesVer} · 지금 ${applied}) — 다시 만드세요`);
    const domName = new Map(doms.flatMap((x) => [[x.id, x.name] as const, [x.name, x.name] as const]));
    const body = s.body as unknown as TableDefModel;
    const model: TableDefModel = { entities: Array.isArray(body.entities) ? body.entities : [], ...(body.extra ? { extra: body.extra } : {}) };
    const sheets = tableDefSheets(model, { dbms: row.dbms, systemCode: row.systemCode, types, typeMap: tm.map, domainName: (x) => domName.get(x) ?? null });
    await fs.mkdir(path.dirname(file), { recursive: true });
    const title = `테이블 정의서 · ${sys?.name ?? row.systemCode} · v${row.ver} ${row.basisKind === 'review' ? `제출 사본 · 결재 ${row.docId ?? ''} — 검토용` : '확정본'} · 스냅숏 sha256:${row.snapshotHash}`;
    await writeTableDefXlsx(tmp, { title, sheets });
    alive();
    const [hash, st] = await Promise.all([sha256File(tmp), fs.stat(tmp)]);
    alive();
    await fs.rename(tmp, file);
    const done = await d.db.update(X).set({ status: 'done', fileKey: key, fileSha256: hash, bytes: st.size }).where(and(eq(X.id, row.id), eq(X.status, 'running'))).returning({ id: X.id });
    if (!done.length) throw new Error('작업 행이 running이 아닙니다');
    d.log?.info('테이블 정의서를 만들었습니다', { exportId: row.id, sheets: sheets.length, bytes: st.size });
    return 'done';
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    await fs.rm(file, { force: true }).catch(() => {});
    await d.db.update(X).set({ status: 'failed' }).where(and(eq(X.id, row.id), eq(X.status, 'running'))).catch(() => {});
    d.log?.warn('테이블 정의서를 만들지 못했습니다', { exportId: row.id, err: e instanceof Error ? e.message : String(e) });
    return 'failed';
  }
}

/** 한 번 돌기 — 작업 연결 하나로 회수 → queued가 없을 때까지 하나씩(만드는 동안 그 연결이 임대를 쥔다) */
export async function runTableDefQueue(d: TableDefDeps, o: { signal?: AbortSignal; max?: number } = {}): Promise<{ done: number; failed: number; stale: number }> {
  return withJobConnection(d, async (db, c, broken) => {
    const jd: TableDefDeps = { ...d, db };
    const stale = await reclaimOn(d, c);
    let done = 0, failed = 0;
    for (let i = 0; i < (o.max ?? 1000) && !o.signal?.aborted; i++) {
      const row = await claimOn(c, db);
      if (!row) break;
      // buildOne은 실패를 failed로 바꿔 돌려준다. 그래도 예외가 나면 withJobConnection이 연결을 버려 잠금이 함께 풀린다
      if ((await buildOne(jd, row, broken)) === 'done') done++; else failed++;
      const err = broken();
      // 연결이 끊겼으면 잠금 해제를 보내지 않는다 — 연결을 버리면 세션 잠금이 풀리고, 남은 running 행은 다른 worker가 회수한다
      if (err) throw err;
      await c.query(unlockSql, [TABLE_DEF_LEASE_CLASS, row.id]);
    }
    return { done, failed, stale };
  });
}

export function createTableDefJob(getDeps: () => TableDefDeps): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: TABLE_DEF_JOB,
    timeoutSec: 900,
    retry: { limit: 0, delaySec: 0, backoff: false },
    cron: TABLE_DEF_CRON,
    handler: async (_data, ctx) => {
      await runTableDefQueue(getDeps(), { signal: ctx.signal });
    },
  });
}
