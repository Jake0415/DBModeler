// 사전 엑셀 일괄 검증 작업(T-P3-102) — outbox `intake.read`(payload { dictBatchId }) → pg-boss `intake.dict_batch`(singletonKey = 묶음 id) →
//   ① 1차 읽기(스트리밍): 머리글 매핑(rules mapHeaders · domain DICT_BATCH_HEADER_SPECS, 사용자 선택 overrides) · 데이터 행 수(상한 — F-418 데이터 행 기준) ·
//      서명이 맞는 숨김 항목 ID의 처음 두 행(X-DUPID 색인). 행 배열을 들고 있지 않는다.
//   ② 판정 문맥 한 번(dict-batch-ctx) — 사전 색인 · 결재 중 · 수정 예약 · 코드 · 기준본.
//   ③ 2차 읽기(스트리밍): 행마다 짝짓기 → X-ZERO → rules classifyDictRow(흘려 판정 — classifyDictRows와 같은 결과) → 2,000행마다 jsonb_populate_recordset 묶음 INSERT
//      (COPY 대신 — pg-copy-streams 의존 없음, 조정자 결정) → 묶음 한 행의 rows_done만 갱신(1초 · 5% 간격).
//   ④ 마감(한 트랜잭션): 빠진 행 · 보류(dict_batch_holds — wait_doc = 판정 waitDoc) · counts · token(sha256 dictBatchTokenBody) · status ready · expires_at 30일.
// 다시 검증 = API가 status를 reading으로 되돌리고 같은 outbox — 사용자가 보정한 칸(fixed — 보정 값은 행 칸) · 선택(choice · pick · unuse_why)을 순번(n)으로 이어 받는다.
// 파일 오류 = status failed · error_code(IMPORT_ISSUE_CODES) · error_msg. 멱등: reading이 아니면 아무것도 하지 않는다.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { sql } from 'drizzle-orm';
import { schema, type Db } from '@neodb/db';
import {
  DICT_BATCH_DRAFT_DAYS, DICT_BATCH_HEADER_SPECS, DICT_BATCH_LIMITS, DICT_ROW_FIELDS, IMPORT_ISSUE_CODES, dictBatchTokenBody, isOverRowLimit, type DictBatchKind, type DictBatchMode,
} from '@neodb/domain';
import { mapHeaders, pickRow, type DictBatchKindR, type DictRowInput, type DictRowJudgement, type DictRowStateR, type DictRowValuesR, type HeaderMap } from '@neodb/rules';
import { keyPath } from '../intake/read-model-def.js';
import { CsvReadError, streamCsvRows, type CsvEncoding } from '../intake/csv-reader.js';
import { streamXlsxRows, XlsxReadError } from '../intake/xlsx-reader.js';
import { loadDictBatchEnv, type DictBatchJudgeEnv } from './dict-batch-ctx.js';
import { collectDupIds, DictJudgeStream, pairWithIndex, trustedHidden, zeroRule } from './dict-batch-judge.js';
import { defineJob, sendJob, type JobDefinition, type JobSender } from './registry.js';

export const DICT_BATCH_JOB = 'intake.dict_batch';
const B = schema.dictBatches;

export interface DictBatchLimits { fileBytes: number; rows: number; unzippedBytes: number; cells: number; readMs: number }
export interface DictBatchDeps {
  db: Db;
  filesDir: string;
  /** 행 서명 키(DICT_ROW_SIG_KEY) — 없으면 숨김 항목 ID를 믿지 않는다 */
  sigKey: string | null;
  limits?: DictBatchLimits;
  now?: () => number;
  /** 진행률 쓰기 간격 — 기본 1초 · 5%p */
  progressEvery?: { ms: number; pct: number };
  /** 묶음 INSERT 행 수 — 기본 2,000 */
  chunkRows?: number;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
  /** 측정(시험) — 진행률을 쓸 때마다 */
  onProgressWrite?: (done: number, total: number) => void;
}

export type DictBatchOutcome = 'skipped' | 'ready' | 'failed';
type FailCode = 'FILE_UNREADABLE' | 'FILE_UNZIP_TOO_LARGE' | 'FILE_TOO_MANY_CELLS' | 'FILE_READ_TIMEOUT' | 'HEADER_MISSING' | 'FILE_TOO_MANY_ROWS' | 'CSV_ENCODING_BROKEN';
class BatchFail extends Error { constructor(readonly code: FailCode, readonly msg: string) { super(msg); } }

const MB = 1024 * 1024;
const fill = (tpl: string, p: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k: string) => p[k] ?? m);
const fileFail = (code: Exclude<FailCode, 'HEADER_MISSING' | 'FILE_TOO_MANY_ROWS'>) => new BatchFail(code, IMPORT_ISSUE_CODES[code].msg);
/** 안내 · 작성 가이드 시트는 건너뛰고 첫 데이터 시트 */
const GUIDE = /안내|가이드|guide|readme/i;
export const pickSheet = (names: string[]): number => { const i = names.findIndex((n) => !GUIDE.test(n)); return i < 0 ? 0 : i; };

/** 행 칸 이름(DB) — desc는 예약어라 descr */
const colOf = (f: string) => (f === 'desc' ? 'descr' : f);
const ROW_COLS = ['batch_id', 'n', 'r', 'item_id', 'item_ver', ...DICT_ROW_FIELDS.map(colOf), 'st', 'rule', 'bad', 'why', 'doc', 'warn', 'word', 'choice', 'pick', 'unuse_why', 'fixed', 'old', 'three', 'cands', 'probs'] as const;
const UPSERT_SET = sql.raw(ROW_COLS.filter((c) => c !== 'batch_id' && c !== 'n').map((c) => `${c} = excluded.${c}`).join(', '));

/** 다시 검증 때 이어 받는 사용자 입력(순번별) */
interface Keep { fixed: Record<string, string> | null; vals: DictRowValuesR; choice: 'keep' | 'file' | 'unuse' | null; pick: number | null; unuseWhy: string | null }

/** 읽기 — 파일 종류별 스트리밍(행마다 cb, cells = 열 번호별 값, num = 숫자 셀 열) */
async function readRows(file: string, b: { fileType: string; encoding: string | null }, limits: DictBatchLimits, signal: AbortSignal | undefined,
  cb: (r: { n: number; cells: Array<string | null>; num?: ReadonlySet<number> }) => void | Promise<void>): Promise<void> {
  try {
    if (b.fileType === 'csv') await streamCsvRows(file, { encoding: (b.encoding ?? 'utf8') as CsvEncoding, limits, ...(signal ? { signal } : {}) }, cb);
    else if (b.fileType === 'xlsx') await streamXlsxRows(file, { limits, sheet: pickSheet, ...(signal ? { signal } : {}) }, cb);
    // 옛 바이너리 엑셀(.xls)은 스트리밍 읽기 도구가 없다 — .xlsx로 저장해 다시(FILE_UNREADABLE 문구 그대로). followups
    else throw fileFail('FILE_UNREADABLE');
  } catch (e) {
    if (e instanceof XlsxReadError || e instanceof CsvReadError) throw fileFail(e.code);
    throw e;
  }
}

/** 판정 → 행 레코드(DB 칸 이름) */
function rowRecord(batchId: string, j: DictRowJudgement, k: Keep | undefined): Record<string, unknown> {
  const r: Record<string, unknown> = {
    batch_id: batchId, n: j.n, r: j.r, item_id: j.itemId, item_ver: j.itemVer, st: j.st, rule: j.rule, bad: j.bad, why: j.why, doc: j.doc, warn: j.warn, word: j.word,
    choice: k?.choice ?? null, pick: k?.pick ?? null, unuse_why: k?.unuseWhy ?? null, fixed: k?.fixed ?? null, old: j.old, three: j.three, cands: j.cands, probs: j.probs,
  };
  for (const f of DICT_ROW_FIELDS) { const v = (j.values as Record<string, string | undefined>)[f]; r[colOf(f)] = v === undefined ? null : v; }
  return r;
}

async function insertRows(db: Db, recs: readonly Record<string, unknown>[]): Promise<void> {
  if (!recs.length) return;
  await db.execute(sql`insert into intake.dict_batch_rows (${sql.raw(ROW_COLS.join(', '))})
    select ${sql.raw(ROW_COLS.join(', '))} from jsonb_populate_recordset(null::intake.dict_batch_rows, ${JSON.stringify(recs)}::jsonb)
    on conflict (batch_id, n) do update set ${UPSERT_SET}`);
}

async function markFailed(db: Db, batchId: string, f: BatchFail): Promise<boolean> {
  const r = await db.execute(sql`update intake.dict_batches set status = 'failed', error_code = ${f.code}, error_msg = ${f.msg}, rev = rev + 1, updated_at = now()
    where id = ${batchId} and status = 'reading'`);
  return (r.rowCount ?? 0) > 0;
}

/** 저장된 매핑의 사용자 선택(열 번호 → 키 | null) — overrides 칸, 없으면 columns의 override 상태 */
function storedOverrides(hm: unknown): Record<number, string | null> {
  const o = hm as { overrides?: Record<string, string | null>; columns?: Array<{ index: number; key: string | null; status: string }> } | null;
  if (o?.overrides && typeof o.overrides === 'object') return Object.fromEntries(Object.entries(o.overrides).map(([k, v]) => [Number(k), v]));
  const out: Record<number, string | null> = {};
  for (const c of o?.columns ?? []) if (c.status === 'override') out[c.index] = c.key;
  return out;
}

/**
 * 묶음 하나 검증. reading이 아니면 skipped. 파일 오류 = failed. lastTry = 재시도를 다 쓴 시도(예상 밖 오류도 failed로 닫는다).
 */
export async function runDictBatch(deps: DictBatchDeps, batchId: string, o: { signal?: AbortSignal; lastTry?: boolean } = {}): Promise<DictBatchOutcome> {
  const { db } = deps;
  const [b] = await db.select().from(B).where(sql`${B.id} = ${batchId}`);
  if (!b || b.status !== 'reading') return 'skipped';
  const limits = deps.limits ?? DICT_BATCH_LIMITS;
  const now = deps.now ?? Date.now;
  const every = deps.progressEvery ?? { ms: 1000, pct: 5 };
  const chunk = deps.chunkRows ?? 2000;
  const kind = b.kind as DictBatchKindR;
  const spec = DICT_BATCH_HEADER_SPECS[kind];
  const t0 = now();
  try {
    const file = keyPath(deps.filesDir, b.fileKey);
    if (!fs.existsSync(file)) throw fileFail('FILE_UNREADABLE');

    // ① 1차 — 머리글 · 행 수 · 같은 ID
    let map: HeaderMap | null = null;
    let total = 0;
    let headerN = 0;
    const dup = collectDupIds();
    const overrides = storedOverrides(b.headerMap);
    await readRows(file, b, limits, o.signal, (r) => {
      if (!map) {
        headerN = r.n;
        try { map = mapHeaders(r.cells, spec, overrides); } catch { map = mapHeaders(r.cells, spec); }
        if (map.missing.length) throw new BatchFail('HEADER_MISSING', fill(IMPORT_ISSUE_CODES.HEADER_MISSING.msg, { label: (spec.labels as Record<string, string>)[map.missing[0]!] ?? map.missing[0]! }));
        return;
      }
      total += 1;
      const h = trustedHidden(pickRow(r.cells, map), deps.sigKey);
      if (h.itemId) dup.add(h.itemId, total, r.n);
    });
    if (!map) throw new BatchFail('HEADER_MISSING', fill(IMPORT_ISSUE_CODES.HEADER_MISSING.msg, { label: (spec.labels as Record<string, string>)[spec.required[0]!] ?? '' }));
    const hm: HeaderMap = map;
    if (isOverRowLimit({ readRows: total + 1, headerRows: 1 }, limits.rows)) {
      throw new BatchFail('FILE_TOO_MANY_ROWS', fill(IMPORT_ISSUE_CODES.FILE_TOO_MANY_ROWS.msg, { rows: total.toLocaleString('en-US'), size: `${(Number(b.fileBytes) / MB).toFixed(1)}MB` }));
    }
    const readMs = now() - t0;

    // ② 문맥 · 이어 받을 사용자 입력
    const env: DictBatchJudgeEnv = await loadDictBatchEnv(db, { batchId, kind, by: b.by, baselineId: b.baselineId });
    const keep = new Map<number, Keep>();
    const kept = (await db.execute(sql`select * from intake.dict_batch_rows where batch_id = ${batchId}
      and (fixed is not null or choice is not null or pick is not null or unuse_why is not null)`)).rows as Array<Record<string, unknown>>;
    for (const k of kept) {
      const vals: DictRowValuesR = {};
      for (const f of DICT_ROW_FIELDS) if (k[colOf(f)] != null) (vals as Record<string, string>)[f] = String(k[colOf(f)]);
      keep.set(Number(k.n), { fixed: (k.fixed as Record<string, string> | null) ?? null, vals, choice: (k.choice as Keep['choice']) ?? null, pick: k.pick == null ? null : Number(k.pick), unuseWhy: (k.unuse_why as string | null) ?? null });
    }
    await db.execute(sql`update intake.dict_batches set rows_total = ${total}, rows_done = 0, updated_at = now() where id = ${batchId} and status = 'reading'`);
    deps.onProgressWrite?.(0, total);

    // ③ 2차 — 행마다 판정 · 묶음 INSERT · 진행률
    const baseOf = new Map((env.ctx.baseline ?? []).map((x) => [x.itemId, x] as const));
    const stream = new DictJudgeStream(env.ctx, dup.map, (x) => ({ ...env.ctx, dict: env.index.rowDict(x.kind, x.values, x.cur?.id ?? null) }));
    const counts = Object.fromEntries((['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as DictRowStateR[]).map((s) => [s, 0])) as Record<DictRowStateR, number>;
    const holds: Array<{ n: number; reason: 'waitDiff' | 'pre'; waitDoc: string | null; waitWord: string | null }> = [];
    const keyOfCol = new Map<number, string>();
    for (const c of hm.columns) if (c.key && (c.status === 'auto' || c.status === 'override')) keyOfCol.set(c.index, c.key);
    let buf: Record<string, unknown>[] = [];
    let n = 0, lastAt = now(), lastPct = 0, writes = 0;
    const take = (j: DictRowJudgement) => {
      counts[j.st] += 1;
      if (j.st === 'waitDiff' || j.st === 'pre') holds.push({ n: j.n, reason: j.st, waitDoc: j.waitDoc, waitWord: j.word });
      buf.push(rowRecord(batchId, j, keep.get(j.n)));
    };
    const flush = async (force: boolean) => {
      if (!buf.length || (!force && buf.length < chunk)) return;
      const out = buf;
      buf = [];
      await insertRows(db, out);
      const pct = total ? Math.floor((n / total) * 100) : 100;
      if (force || (pct - lastPct >= every.pct && now() - lastAt >= every.ms)) {
        lastPct = pct; lastAt = now(); writes += 1;
        await db.execute(sql`update intake.dict_batches set rows_done = ${Math.min(n, total)} where id = ${batchId} and status = 'reading'`);
        deps.onProgressWrite?.(Math.min(n, total), total);
      }
    };
    let seenHeader = false;
    await readRows(file, b, limits, o.signal, async (r) => {
      if (!seenHeader && r.n === headerN) { seenHeader = true; return; }
      n += 1;
      const picked = pickRow(r.cells, hm);
      const values: DictRowValuesR = {};
      for (const f of DICT_ROW_FIELDS) if (picked[f] !== undefined) (values as Record<string, string>)[f] = picked[f]!;
      const k = keep.get(n);
      // 보정한 칸은 보정 값(행 칸)으로 — fixed에는 그 칸의 파일 값이 남아 있다
      if (k?.fixed) for (const f of Object.keys(k.fixed)) (values as Record<string, string>)[f] = (k.vals as Record<string, string>)[f] ?? '';
      const h = trustedHidden(picked, deps.sigKey);
      const e = pairWithIndex(env.index, kind, h.itemId, values);
      const cur = e ? env.cur.get(e.id) ?? null : null;
      const numeric = new Set<string>();
      for (const i of r.num ?? []) { const key = keyOfCol.get(i); if (key) numeric.add(key); }
      const zero = zeroRule(kind, values, { numeric, cur, code: kind === 'code' ? env.ctx.codes?.[(values.grp ?? '').trim()] ?? null : null });
      const bl = h.itemId ? baseOf.get(h.itemId) : undefined;
      const input: DictRowInput = {
        kind, n, r: r.n, values, itemId: h.itemId, itemVer: h.itemVer, cur,
        base: bl && bl.ver === h.itemVer ? bl.values : null, choice: k?.choice ?? null, pick: k?.pick ?? null, fileRule: zero,
      };
      take(stream.judge(input));
      await flush(false);
    });
    for (const j of stream.missing()) take(j);
    n = total;
    await flush(true);
    const maxN = total + counts.missing;

    // ④ 마감
    const token = createHash('sha256').update(dictBatchTokenBody({
      fileSha256: b.fileSha256, kind: b.kind as DictBatchKind, mode: b.mode as DictBatchMode, baselineId: b.baselineId, checkVer: env.checkVer, dictRev: env.dictRev, fixRev: b.fixRev,
    })).digest('hex');
    const done = await db.transaction(async (tx) => {
      const [cur] = (await tx.execute(sql`select status from intake.dict_batches where id = ${batchId} for update`)).rows as Array<{ status: string }>;
      if (!cur || cur.status !== 'reading') return false;
      await tx.execute(sql`delete from intake.dict_batch_rows where batch_id = ${batchId} and n > ${maxN}`);
      await tx.execute(sql`delete from intake.dict_batch_holds where batch_id = ${batchId} and released_at is null`);
      for (let i = 0; i < holds.length; i += chunk) {
        const part = holds.slice(i, i + chunk).map((h) => ({ batch_id: batchId, n: h.n, reason: h.reason, wait_doc: h.waitDoc, wait_word: h.waitWord }));
        await tx.execute(sql`insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc, wait_word)
          select batch_id, n, reason, wait_doc, wait_word from jsonb_populate_recordset(null::intake.dict_batch_holds, ${JSON.stringify(part)}::jsonb) on conflict do nothing`);
      }
      const headerMap = { ...hm, overrides };
      await tx.execute(sql`update intake.dict_batches set status = 'ready', rows_total = ${maxN}, rows_done = ${maxN}, counts = ${JSON.stringify(counts)}::jsonb, token = ${token},
        dict_rev = ${env.dictRev}, check_ver = ${env.checkVer}, header_map = ${JSON.stringify(headerMap)}::jsonb, error_code = null, error_msg = null,
        expires_at = now() + make_interval(days => ${DICT_BATCH_DRAFT_DAYS}), rev = rev + 1, updated_at = now() where id = ${batchId}`);
      return true;
    });
    deps.log?.info('사전 엑셀 일괄 검증', { batchId, kind, rows: total, missing: counts.missing, holds: holds.length, readMs, totalMs: now() - t0, progressWrites: writes });
    return done ? 'ready' : 'skipped';
  } catch (e) {
    if (e instanceof BatchFail) {
      deps.log?.warn('사전 엑셀 일괄 — 파일 오류', { batchId, code: e.code });
      return (await markFailed(db, batchId, e)) ? 'failed' : 'skipped';
    }
    if (o.lastTry) {
      deps.log?.warn('사전 엑셀 일괄 — 예상 밖 오류, 재시도를 다 써서 failed로 닫음', { batchId, err: e instanceof Error ? e.message : String(e) });
      return (await markFailed(db, batchId, fileFail('FILE_UNREADABLE'))) ? 'failed' : 'skipped';
    }
    throw e;
  }
}

export interface DictBatchJobData { batchId: string }

/** 작업 정의 — 시간 제한 = 읽기 두 번(readMs × 2) + 여유 60초, 재시도 1, 업무 키 = 묶음 id */
export function createDictBatchJob(getDeps: () => DictBatchDeps, limits: DictBatchLimits = DICT_BATCH_LIMITS): JobDefinition<DictBatchJobData> {
  return defineJob<DictBatchJobData>({
    name: DICT_BATCH_JOB,
    timeoutSec: Math.ceil((limits.readMs * 2) / 1000) + 60,
    retry: { limit: 1, delaySec: 10, backoff: false },
    dedupeKey: (d) => d.batchId,
    handler: async (data, ctx) => {
      await runDictBatch(getDeps(), data.batchId, { signal: ctx.signal, lastTry: ctx.retryCount >= 1 });
    },
  });
}

/** outbox `intake.read`의 사전 일괄 갈래 — 묶음이 reading일 때만 작업을 넣는다(singletonKey = 묶음 id, 멱등) */
export async function enqueueDictBatch(db: Db, sender: JobSender, job: JobDefinition<DictBatchJobData>, batchId: string): Promise<boolean> {
  const [b] = (await db.execute(sql`select status from intake.dict_batches where id = ${batchId}`)).rows as Array<{ status: string }>;
  if (!b || b.status !== 'reading') return false;
  await sendJob(sender, job, { batchId });
  return true;
}
