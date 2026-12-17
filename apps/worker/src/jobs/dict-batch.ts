// 사전 엑셀 일괄 검증 작업(T-P3-102) — outbox `intake.read`(payload { dictBatchId }) → pg-boss `intake.dict_batch`(singletonKey = 묶음 id + 회차) →
//   ① 1차 읽기(스트리밍): 머리글 매핑(rules mapHeaders · domain DICT_BATCH_HEADER_SPECS, 사용자 선택 overrides) · 데이터 행 수(상한 — F-418 데이터 행 기준) ·
//      서명이 맞는 숨김 항목 ID의 처음 두 행(X-DUPID 색인). 행 배열을 들고 있지 않는다.
//   ② 기준본 = 업로드 값, 비었거나 다르면 서명이 맞는 _bl(서버 기록 확인). 판정 문맥 한 번 · 한 스냅샷(dict-batch-ctx REPEATABLE READ) — 사전 색인 · 결재 중 · 수정 예약 · 코드 · 기준본.
//   ③ 2차 읽기(스트리밍): 행마다 짝짓기 → X-ZERO → rules classifyDictRow(흘려 판정 — classifyDictRows와 같은 결과) → 2,000행마다 jsonb_populate_recordset 묶음 INSERT
//      (COPY 대신 — pg-copy-streams 의존 없음, 조정자 결정) → 묶음 한 행의 rows_done만 갱신(1초 · 5% 간격).
//   ④ 마감(③의 묶음 INSERT와 한 트랜잭션 — 중간 실패면 행이 남지 않음): 빠진 행 · 보류(dict_batch_holds — wait_doc = 판정 waitDoc) · counts · token(sha256 dictBatchTokenBody) · status ready · expires_at 30일.
// 다시 검증 = API가 status를 reading으로 되돌리고 같은 outbox — 사용자가 보정한 칸(fixed — 보정 값은 행 칸) · 선택(choice · pick · unuse_why)을 파일 행은 순번(n), 빠진 행은 항목 ID로 이어 받는다. 마감 뒤 이미 끝난 대기 문서는 바로 보류 해제.
// 이어 간 묶음(parent_id — 보류 행 다시 검증)은 파일을 읽지 않는다: API가 복사해 둔 행(고친 값 · 고른 값 포함)만 지금 사전 · 검수 기준으로 판정한다(T-P3-111).
// 파일 오류 = status failed · error_code(IMPORT_ISSUE_CODES) · error_msg. 멱등: reading이 아니면 아무것도 하지 않는다.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { sql } from 'drizzle-orm';
import { createDb, schema, type Db, type DbTx } from '@neodb/db';
import {
  DICT_BASELINE_OUT_STATUS, DICT_BATCH_DRAFT_DAYS, DICT_BATCH_HEADER_SPECS, dictBaselineNarrowed, isOutsideBaseline, type DictBaselineScopeRaw, DICT_BATCH_LIMITS, DICT_ROW_FIELDS, IMPORT_ISSUE_CODES, dictBatchTokenBody, isOverRowLimit, type DictBatchKind, type DictBatchMode,
} from '@neodb/domain';
import { abbrAfterEdit, dictAbbrMark, dictNameKept, fileValuesOf, mapHeaders, packThree, pickRow, type DictBatchKindR, type DictRowInput, type DictRowJudgement, type DictRowStateR, type DictRowValuesR, type HeaderMap } from '@neodb/rules';
import { keyPath } from '../intake/read-model-def.js';
import { CsvReadError, streamCsvRows, type CsvEncoding } from '../intake/csv-reader.js';
import { denseCells, streamXlsxRows, XlsxReadError } from '../intake/xlsx-reader.js';
import { putJobDone } from '../notify/job-done.js';
import { loadDictBatchEnvSnapshot, type DictBatchJudgeEnv } from './dict-batch-ctx.js';
import { releaseFinishedWaits } from './dict-batch-holds.js';
import { type CodeFileKey, colOf, collectDupIds, DictJudgeStream, pairWithIndex, rowDictFor, setCodeFileVals, storedRowInput, storedValues, trustedHidden, zeroRule } from './dict-batch-judge.js';
import { defineJob, sendJob, type JobDefinition, type JobSender } from './registry.js';

export const DICT_BATCH_JOB = 'intake.dict_batch';
const B = schema.dictBatches;

export interface DictBatchLimits { fileBytes: number; rows: number; unzippedBytes: number; cells: number; readMs: number }
export interface DictBatchDeps {
  db: Db;
  /** 진행률 쓰기 연결(TP3102-R1-01) — 검증 트랜잭션(db)과 다른 풀. 없으면 db(시험 · 풀 여유가 있을 때) */
  progressDb?: Db;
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
/** 마감 때 이미 reading이 아님(취소 · 다른 실행이 끝냄) — 트랜잭션을 되돌리고 skipped */
class NotReading extends Error {}

const MB = 1024 * 1024;
const fill = (tpl: string, p: Record<string, string>) => tpl.replace(/\{(\w+)\}/g, (m, k: string) => p[k] ?? m);
const fileFail = (code: Exclude<FailCode, 'HEADER_MISSING' | 'FILE_TOO_MANY_ROWS'>) => new BatchFail(code, IMPORT_ISSUE_CODES[code].msg);
/** 안내 · 작성 가이드 시트는 건너뛰고 첫 데이터 시트 */
const GUIDE = /안내|가이드|guide|readme/i;
export const pickSheet = (names: string[]): number => { const i = names.findIndex((n) => !GUIDE.test(n)); return i < 0 ? 0 : i; };

const ROW_COLS = ['batch_id', 'n', 'r', 'item_id', 'item_ver', ...DICT_ROW_FIELDS.map(colOf), 'st', 'rule', 'bad', 'why', 'doc', 'warn', 'word', 'choice', 'pick', 'unuse_why', 'fixed', 'old', 'three', 'cands', 'probs'] as const;
const UPSERT_SET = sql.raw(ROW_COLS.filter((c) => c !== 'batch_id' && c !== 'n').map((c) => `${c} = excluded.${c}`).join(', '));

/** 다시 검증 때 이어 받는 사용자 입력(순번별) */
interface Keep { fixed: Record<string, string> | null; vals: DictRowValuesR; choice: 'keep' | 'file' | 'unuse' | null; pick: number | null; unuseWhy: string | null }

const keepOf = (r: Record<string, unknown>): Keep => ({
  fixed: (r.fixed as Record<string, string> | null) ?? null, // 자동 병합한 칸은 파일 값으로(TP3111-01) — 보정한 칸이 병합 값이면 병합 값을 보정 값으로 읽지 않는다
  vals: fileValuesOf(storedValues(r), r.three), choice: (r.choice as Keep['choice']) ?? null, pick: r.pick == null ? null : Number(r.pick), unuseWhy: (r.unuse_why as string | null) ?? null,
});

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

/**
 * 판정 → 행 레코드(DB 칸 이름). code = 코드값 행의 판정에 쓴 코드 ID — 저장하는 항목은 늘 그 코드다(파일 숨김 ID가 다른 코드를 가리켜도).
 * API가 저장된 항목으로 볼 수 없게 된 코드의 행을 가린다(R-28 규칙 A, apps/api dict-batch-visible — T-P3-902 수정 3). 버전은 같은 항목일 때만
 */
function rowRecord(batchId: string, j: DictRowJudgement, k: Keep | undefined, code: string | null): Record<string, unknown> {
  const r: Record<string, unknown> = {
    batch_id: batchId, n: j.n, r: j.r, item_id: code ?? j.itemId, item_ver: code && code !== j.itemId ? null : j.itemVer, st: j.st, rule: j.rule, bad: j.bad, why: j.why, doc: j.doc, warn: j.warn, word: j.word,
    choice: k?.choice ?? null, pick: k?.pick ?? null, unuse_why: k?.unuseWhy ?? null, fixed: k?.fixed ?? null, old: j.old, three: packThree(j), cands: j.cands, probs: j.probs,
  };
  for (const f of DICT_ROW_FIELDS) { const v = (j.values as Record<string, string | undefined>)[f]; r[colOf(f)] = v === undefined ? null : v; }
  return r;
}

/**
 * 좁힌 기준본의 항목 ID(T-P4-002 · applyScope — BH-excel-import-052). 기준본이 없거나 좁히지 않았으면 null(모든 행이 범위 안).
 * 좁힘 판정 = @neodb/domain dictBaselineNarrowed(실제 적용 조건 — 예전 기록은 파일 이름으로 반영본인지 확인)
 */
export async function narrowedItems(db: Db, baselineId: string | null): Promise<Set<string> | null> {
  if (!baselineId) return null;
  const [bl] = (await db.execute(sql`select scope, file_name from intake.dict_baselines where id = ${baselineId}`)).rows as Array<{ scope: DictBaselineScopeRaw; file_name: string }>;
  if (!bl || !dictBaselineNarrowed(bl.scope, { fileName: bl.file_name })) return null;
  const ids = (await db.execute(sql`select item_id from intake.dict_baseline_items where baseline_id = ${baselineId}`)).rows as Array<{ item_id: string }>;
  return new Set(ids.map((x) => x.item_id));
}

/** 기준본 범위 밖 행(st 'out' — 0035) — 판정하지 않고 파일 값 그대로 남긴다(보정본에만 쓰인다) */
function outRecord(batchId: string, n: number, r: number, itemId: string | null, itemVer: number | null, values: DictRowValuesR): Record<string, unknown> {
  const rec: Record<string, unknown> = {
    batch_id: batchId, n, r, item_id: itemId, item_ver: itemVer, st: 'out', rule: null, bad: null, why: DICT_BASELINE_OUT_STATUS, doc: null, warn: null, word: null,
    choice: null, pick: null, unuse_why: null, fixed: null, old: null, three: null, cands: null, probs: null,
  };
  for (const f of DICT_ROW_FIELDS) { const v = (values as Record<string, string | undefined>)[f]; rec[colOf(f)] = v === undefined ? null : v; }
  return rec;
}

async function insertRows(db: Db | DbTx, recs: readonly Record<string, unknown>[]): Promise<void> {
  if (!recs.length) return;
  await db.execute(sql`insert into intake.dict_batch_rows (${sql.raw(ROW_COLS.join(', '))})
    select ${sql.raw(ROW_COLS.join(', '))} from jsonb_populate_recordset(null::intake.dict_batch_rows, ${JSON.stringify(recs)}::jsonb)
    on conflict (batch_id, n) do update set ${UPSERT_SET}`);
}

async function markFailed(db: Db, batchId: string, f: BatchFail): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [b] = (await tx.execute(sql`update intake.dict_batches set status = 'failed', error_code = ${f.code}, error_msg = ${f.msg}, rev = rev + 1, updated_at = now()
      where id = ${batchId} and status = 'reading' returning by, file_name, rev`)).rows as unknown as Ended[];
    if (!b) return false;
    await putJobDone(tx, { job: 'dict_batch', id: batchId, by: b.by, ok: false, name: b.file_name, run: Number(b.rev), error: f.msg });
    return true;
  });
}

/** 끝낸 묶음 — 알림(job.done, T-P3-702)에 쓸 값. rev는 다시 검증 · 마감마다 늘어 실행마다 다르므로 run으로 쓴다(bigint라 raw SQL에서는 문자열로 온다) */
interface Ended { by: string; file_name: string; rev: string }

/** 열 번호의 키(2차 읽기 keyOfCol과 같은 규칙 — 자동 · 직접 지정 열만) */
function numCol(hm: HeaderMap, i: number): string | null {
  const c = hm.columns.find((x) => x.index === i);
  return c?.key && (c.status === 'auto' || c.status === 'override') ? c.key : null;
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
 * 판정 기준본(TP3102-02) — 업로드 값이 비었거나 달라도 서명이 맞는 파일 값(_bl)을 서버 기록(dict_baselines, 같은 종류)에서 확인해 쓴다.
 * 서명이 맞는 행이 없으면 업로드 값. 둘이 다르면 파일 값 + 경고(파일 오류 아님). 파일에 기준본이 여럿이면 첫 값 + 경고. 서버 기록에 없으면 업로드 값 + 경고.
 */
async function pickBaseline(db: Db, kind: DictBatchKindR, upload: string | null, fileBls: readonly string[], warn: (m: string, f: Record<string, unknown>) => void): Promise<string | null> {
  const file = fileBls[0];
  if (fileBls.length > 1) warn('사전 엑셀 일괄 — 파일에 기준본이 여럿, 첫 기준본으로 판정', { file, others: fileBls.slice(1, 5) });
  if (!file || file === upload) return upload;
  const [x] = (await db.execute(sql`select kind from intake.dict_baselines where id = ${file}`)).rows as Array<{ kind: string }>;
  if (!x || x.kind !== kind) { warn('사전 엑셀 일괄 — 서명이 맞는 기준본이 서버 기록에 없거나 종류가 다름, 업로드 기준본으로 판정', { file, upload }); return upload; }
  if (upload) warn('사전 엑셀 일괄 — 업로드 기준본과 파일 기준본이 다름, 서명이 맞는 파일 기준본으로 판정', { upload, file });
  return file;
}

/**
 * 묶음 하나 검증. reading이 아니면 skipped. 파일 오류 = failed. lastTry = 재시도를 다 쓴 시도(예상 밖 오류도 failed로 닫는다).
 * rev = 작업이 맡은 회차 — 묶음이 다른 회차면 skipped(앞 회차의 재시도가 새 회차를 돌리거나 실패로 닫지 않게).
 */
export async function runDictBatch(deps: DictBatchDeps, batchId: string, o: { signal?: AbortSignal; lastTry?: boolean; rev?: number } = {}): Promise<DictBatchOutcome> {
  const { db } = deps;
  const [b] = await db.select().from(B).where(sql`${B.id} = ${batchId}`);
  if (!b || b.status !== 'reading' || (o.rev !== undefined && Number(b.rev) !== o.rev)) return 'skipped';
  const limits = deps.limits ?? DICT_BATCH_LIMITS;
  const now = deps.now ?? Date.now;
  const every = deps.progressEvery ?? { ms: 1000, pct: 5 };
  const chunk = deps.chunkRows ?? 2000;
  const kind = b.kind as DictBatchKindR;
  const spec = DICT_BATCH_HEADER_SPECS[kind];
  const t0 = now();
  /** 검증 중 취소 확인(T-P3-117) — 묶음이 더는 reading이 아니면 멈춘다. 판정 트랜잭션 안이면 넣은 행이 모두 되돌려진다 */
  const stillReading = async (q: Db | DbTx): Promise<void> => {
    const [x] = (await q.execute(sql`select status from intake.dict_batches where id = ${batchId}`)).rows as Array<{ status: string }>;
    if (x?.status !== 'reading') throw new NotReading();
  };
  let checkedAt = t0;
  try {
    const carried = b.parentId != null;
    const file = keyPath(deps.filesDir, b.fileKey);
    let total = 0;
    let headerN = 0;
    let hm: HeaderMap | null = null;
    const dup = collectDupIds();
    const fileBls = new Set<string>();
    // 코드값 파일: 행 순번별 (코드, 값) — 보정 값을 덮은 뒤 코드마다 파일에 있는 값(rules DictCodeMeta.fileVals, T-P3-G6F1)
    const codeKeys: CodeFileKey[] = [];
    // 코드값 파일 행의 항목 ID(코드 그룹 ID) — 기준본 범위 밖 행을 판정 입력(fileVals)에서 빼려고(TP4002-01)
    const codeIds: Array<string | null> = [];
    const overrides = storedOverrides(b.headerMap);
    // 이어 간 묶음의 빠진 행 — 새로 만들지 않고 있는 것만 그대로 둔다(보류 행만 옮기므로 보통 0)
    let keptMissing = 0;
    // 항목 ID를 바꾼 행(TP4002b-02 — fixed.id: 087 새 항목으로 · 088 기존 항목 변경으로) — 다시 검증도 파일의 ID 대신 저장한 ID(새 항목이면 없음)를 쓴다
    const idFix = new Map<number, string | null>();
    for (const x of (await db.execute(sql`select n, item_id from intake.dict_batch_rows where batch_id = ${batchId} and st not in ('missing', 'out') and (fixed ->> 'id') is not null`)).rows as Array<{ n: number; item_id: string | null }>) {
      idFix.set(Number(x.n), x.item_id ?? null);
    }
    const idOf = (n: number, h: { itemId: string | null; itemVer: number | null }) => (idFix.has(n) ? { itemId: idFix.get(n)!, itemVer: null } : h);
    if (carried) {
      const ids = (await db.execute(sql`select n, r, item_id from intake.dict_batch_rows where batch_id = ${batchId} and st not in ('missing', 'out') order by n`)).rows as Array<{ n: number; r: number | null; item_id: string | null }>;
      total = ids.length;
      if (kind !== 'code') for (const x of ids) if (x.item_id) dup.add(x.item_id, x.n, x.r);
      const [m] = (await db.execute(sql`select count(*)::int as c from intake.dict_batch_rows where batch_id = ${batchId} and st = 'missing'`)).rows as Array<{ c: number }>;
      keptMissing = m?.c ?? 0;
    } else {
      if (!fs.existsSync(file)) throw fileFail('FILE_UNREADABLE');

      // ① 1차 — 머리글 · 행 수 · 같은 ID · 서명이 맞는 기준본(_bl)
      let map: HeaderMap | null = null;
      await readRows(file, b, limits, o.signal, (r) => {
        if (!map) {
          headerN = r.n;
          const head = denseCells(r.cells);
          try { map = mapHeaders(head, spec, overrides); } catch { map = mapHeaders(head, spec); }
          const m: HeaderMap = map;
          // 머리글을 읽은 즉시 저장(T-P3-111) — 검증이 끝나기 전에 열 매핑을 확인하게. 이 읽기의 회차(rev)일 때만, rev는 올리지 않는다(진행률과 같음)
          return db.execute(sql`update intake.dict_batches set header_map = ${JSON.stringify({ ...m, overrides })}::jsonb, updated_at = now() where id = ${batchId} and status = 'reading' and rev = ${Number(b.rev)}`).then(() => {
            if (m.missing.length) throw new BatchFail('HEADER_MISSING', fill(IMPORT_ISSUE_CODES.HEADER_MISSING.msg, { label: (spec.labels as Record<string, string>)[m.missing[0]!] ?? m.missing[0]! }));
          });
        }
        total += 1;
        const picked = pickRow(r.cells, map);
        if (kind === 'code') codeKeys[total - 1] = { grp: (picked.grp ?? '').trim(), v: (picked.v ?? '').trim(), nm: picked.nm ?? '', numV: [...(r.num ?? [])].some((i) => numCol(map!, i) === 'v') };
        const h = trustedHidden(picked, deps.sigKey);
        if (kind === 'code') codeIds[total - 1] = h.itemId;
        // 코드값 행의 항목 ID는 코드 그룹 ID — 한 그룹의 행이 모두 같으므로 겹침(X-DUPID)으로 모으지 않는다(T-P3-117). 같은 값은 CV-DUP가 잡는다
        const eid = idOf(total, h).itemId;
        if (eid && kind !== 'code') dup.add(eid, total, r.n);
        if (h.itemId) fileBls.add((picked._bl ?? '').trim());
        if (now() - checkedAt < 1000) return;
        checkedAt = now();
        return stillReading(db);
      });
      if (!map) throw new BatchFail('HEADER_MISSING', fill(IMPORT_ISSUE_CODES.HEADER_MISSING.msg, { label: (spec.labels as Record<string, string>)[spec.required[0]!] ?? '' }));
      hm = map as HeaderMap;
      if (isOverRowLimit({ readRows: total + 1, headerRows: 1 }, limits.rows)) {
        throw new BatchFail('FILE_TOO_MANY_ROWS', fill(IMPORT_ISSUE_CODES.FILE_TOO_MANY_ROWS.msg, { rows: total.toLocaleString('en-US'), size: `${(Number(b.fileBytes) / MB).toFixed(1)}MB` }));
      }
    }
    await stillReading(db);
    const readMs = now() - t0;

    // ② 기준본(TP3102-02) · 문맥(한 스냅샷 — TP3102-04) · 이어 받을 사용자 입력
    const baselineId = await pickBaseline(db, kind, b.baselineId, [...fileBls], (m, f) => deps.log?.warn(m, { batchId, ...f }));
    const env: DictBatchJudgeEnv = await loadDictBatchEnvSnapshot(db, { batchId, kind, by: b.by, baselineId });
    // 파일 행은 순번(n)으로, 빠진 행은 항목 ID로(TP3102-07 — 보정으로 빠진 항목 목록이 바뀌면 순번이 밀린다)
    const keep = new Map<number, Keep>();
    const keepMissing = new Map<string, Keep>();
    const kept = (await db.execute(sql`select * from intake.dict_batch_rows where batch_id = ${batchId}
      and (fixed is not null or choice is not null or pick is not null or unuse_why is not null)`)).rows as Array<Record<string, unknown>>;
    for (const k of kept) {
      const one = keepOf(k);
      if (k.st !== 'missing') keep.set(Number(k.n), one);
      else if (k.item_id) keepMissing.set(String(k.item_id), one);
    }
    // applyScope(T-P4-002) — 좁힌 기준본이면 항목 ID가 기준본 항목에 없는 파일 행은 판정 · 집계 · 신청에서 뺀다(항목 ID 없는 새 행은 늘 범위 안).
    // 코드값 판정 입력(fileVals)을 만들기 전에 정한다(TP4002-01)
    const scopeIds = carried ? null : await narrowedItems(db, baselineId);
    if (kind === 'code' && env.ctx.codes) {
      if (carried) {
        const rs = (await db.execute(sql`select n, grp, v, nm from intake.dict_batch_rows where batch_id = ${batchId} and st not in ('missing', 'out')`)).rows as Array<{ n: number; grp: string | null; v: string | null; nm: string | null }>;
        for (const x of rs) codeKeys[Number(x.n) - 1] = { grp: (x.grp ?? '').trim(), v: (x.v ?? '').trim(), nm: x.nm ?? '' };
      } else {
        for (const [kn, k] of keep) {
          const ck = codeKeys[kn - 1];
          if (!k.fixed || !ck) continue;
          if ('grp' in k.fixed) ck.grp = (k.vals.grp ?? '').trim();
          if ('v' in k.fixed) ck.v = (k.vals.v ?? '').trim();
          if ('nm' in k.fixed) ck.nm = k.vals.nm ?? '';
        }
      }
      // 범위 밖 행(st 'out')은 신청에서 빠지므로 저장 값을 덮는 파일 값으로 보지 않는다 — API 계획(신청 목록 재판정)과 같은 입력(TP4002-01)
      setCodeFileVals(env.ctx, scopeIds ? codeKeys.map((k, i) => (isOutsideBaseline({ narrowed: true, itemIds: scopeIds }, codeIds[i] ?? null) ? undefined : k)) : codeKeys);
    }
    await db.execute(sql`update intake.dict_batches set rows_total = ${total}, rows_done = 0, updated_at = now() where id = ${batchId} and status = 'reading'`);
    deps.onProgressWrite?.(0, total);

    // ③ 2차 — 행마다 판정 · 묶음 INSERT · 진행률. ④ 마감까지 한 트랜잭션(TP3102-05): 묶음 INSERT는 마감과 함께 커밋되고,
    //    중간 실패면 되돌려 신규 묶음엔 행이 남지 않고 다시 검증 묶음엔 이전 결과 · 보정 값이 그대로 남는다. 진행률은 트랜잭션 밖(progressDb — 다른 풀, TP3102-R1-01)에서 써 보인다.
    //    잠금 순서(TP3102-R1-02): 이 트랜잭션은 행 → 묶음(마감) 순서지만, 보류 해제는 묶음을 잠근 뒤 reading이면 행을 건드리지 않고 빠지므로 두 경로가 행에서 만나지 않는다.
    const baseOf = new Map((env.ctx.baseline ?? []).map((x) => [x.itemId, x] as const));
    const stream = new DictJudgeStream(env.ctx, dup.map, (x) => ({ ...env.ctx, dict: rowDictFor(env.index, x) }));
    const counts = Object.fromEntries((['new', 'chg', 'same', 'waitSame', 'waitDiff', 'conflict', 'pick', 'pre', 'err', 'missing'] as DictRowStateR[]).map((s) => [s, 0])) as Record<DictRowStateR, number>;
    const holds: Array<{ n: number; reason: 'waitDiff' | 'pre'; waitDoc: string | null; waitWord: string | null }> = [];
    const keyOfCol = new Map<number, string>();
    for (const c of hm?.columns ?? []) if (c.key && (c.status === 'auto' || c.status === 'override')) keyOfCol.set(c.index, c.key);
    let n = 0, writes = 0;
    const token = (dictRev: number) => createHash('sha256').update(dictBatchTokenBody({
      fileSha256: b.fileSha256, kind: b.kind as DictBatchKind, mode: b.mode as DictBatchMode, baselineId, checkVer: env.checkVer, dictRev, fixRev: b.fixRev,
    })).digest('hex');
    const done = await db.transaction(async (tx) => {
      let buf: Record<string, unknown>[] = [];
      let lastAt = now(), lastPct = 0;
      const take = (j: DictRowJudgement, k?: Keep) => {
        counts[j.st] += 1;
        if (j.st === 'waitDiff' || j.st === 'pre') holds.push({ n: j.n, reason: j.st, waitDoc: j.waitDoc, waitWord: j.word });
        const code = kind === 'code' && j.st !== 'missing' ? env.ctx.codes?.[(j.values.grp ?? '').trim()]?.id ?? null : null;
        buf.push(rowRecord(batchId, j, k ?? (j.st === 'missing' ? (j.itemId ? keepMissing.get(j.itemId) : undefined) : keep.get(j.n)), code));
      };
      const flush = async (force: boolean) => {
        if (!buf.length || (!force && buf.length < chunk)) return;
        const out = buf;
        buf = [];
        await insertRows(tx, out);
        await stillReading(tx);
        const pct = total ? Math.floor((n / total) * 100) : 100;
        if (force || (pct - lastPct >= every.pct && now() - lastAt >= every.ms)) {
          lastPct = pct; lastAt = now(); writes += 1;
          await (deps.progressDb ?? db).execute(sql`update intake.dict_batches set rows_done = ${Math.min(n, total)} where id = ${batchId} and status = 'reading'`);
          deps.onProgressWrite?.(Math.min(n, total), total);
        }
      };
      if (carried) {
        // 이어 간 묶음 — 복사해 온 행만(쪽으로 나눠 읽는다). 값은 행 칸(고친 값 포함)이라 다시 덮지 않는다
        for (let after = 0; ;) {
          const page = (await tx.execute(sql`select * from intake.dict_batch_rows where batch_id = ${batchId} and st not in ('missing', 'out') and n > ${after} order by n limit ${chunk}`)).rows as Array<Record<string, unknown>>;
          if (!page.length) break;
          after = Number(page[page.length - 1]!.n);
          for (const r of page) {
            o.signal?.throwIfAborted();
            const input = storedRowInput(kind, r, env, baseOf);
            input.fileRule = zeroRule(kind, input.values, { numeric: new Set(), cur: input.cur ?? null, code: null });
            n += 1;
            take(stream.judge(input), keepOf(r));
          }
          await flush(false);
        }
        counts.missing = keptMissing;
      } else {
        let seenHeader = false;
        const cols = hm!;
        await readRows(file, b, limits, o.signal, async (r) => {
          if (!seenHeader && r.n === headerN) { seenHeader = true; return; }
          n += 1;
          const picked = pickRow(r.cells, cols);
          const values: DictRowValuesR = {};
          for (const f of DICT_ROW_FIELDS) if (picked[f] !== undefined) (values as Record<string, string>)[f] = picked[f]!;
          const k = keep.get(n);
          // 보정한 칸은 보정 값(행 칸)으로 — fixed에는 그 칸의 파일 값이 남아 있다(id · 내부 표시 '@…'는 칸이 아니다)
          if (k?.fixed) for (const f of Object.keys(k.fixed)) if (f !== 'id' && !f.startsWith('@')) (values as Record<string, string>)[f] = (k.vals as Record<string, string>)[f] ?? '';
          // 도메인 영문약어명(TP4002b-R03 · R05 — API 칸 고치기와 같은 규칙 rules abbrAfterEdit, 편집 없음): 자동 표시(@abbrAuto)가 있으면 처음부터 다시 짓고('' — 지금 분류로),
          // 없으면(사람 값 · 표시 없는 옛 행) 저장 값 그대로. 보정 기록이 없는 행은 파일 값(도메인 파일 양식에는 영문약어명 열이 없다 — 늘 서버가 짓는다)
          // 되살린 도메인명(F-1390 — 도메인명 유지 표시)은 저장 이름 · 약어 그대로 판정한다(API 칸 고치기 · 신청 준비와 같은 규칙)
          const keepName = kind === 'domain' && dictNameKept(k?.fixed);
          if (keepName) { values.name = k!.vals.name ?? ''; values.abbr = k!.vals.abbr ?? ''; }
          else if (kind === 'domain' && k?.fixed) values.abbr = abbrAfterEdit({ abbr: k.vals.abbr ?? '', mark: dictAbbrMark(k.fixed) }, null).input;
          const h = idOf(n, trustedHidden(picked, deps.sigKey));
          if (scopeIds && isOutsideBaseline({ narrowed: true, itemIds: scopeIds }, h.itemId)) {
            buf.push(outRecord(batchId, n, r.n, h.itemId, h.itemVer, values));
            await flush(false);
            return;
          }
          // 새 항목으로 바꾼 행은 이름 + 약어로 다시 짝짓지 않는다
          const e = idFix.has(n) && !h.itemId ? null : pairWithIndex(env.index, kind, h.itemId, values);
          const cur = e ? env.cur.get(e.id) ?? null : null;
          const numeric = new Set<string>();
          for (const i of r.num ?? []) { const key = keyOfCol.get(i); if (key) numeric.add(key); }
          const zero = zeroRule(kind, values, { numeric, cur, code: kind === 'code' ? env.ctx.codes?.[(values.grp ?? '').trim()] ?? null : null });
          // 3방향 비교 base는 판정 기준본에 서명된 행만(다른 기준본의 버전과 섞지 않는다)
          const bl = h.itemId && (picked._bl ?? '').trim() === baselineId ? baseOf.get(h.itemId) : undefined;
          const input: DictRowInput = {
            kind, n, r: r.n, values, itemId: h.itemId, itemVer: h.itemVer, cur,
            base: bl && bl.ver === h.itemVer ? bl.values : null, choice: k?.choice ?? null, pick: k?.pick ?? null, fileRule: zero, ...(keepName ? { keepName: true } : {}),
            // 파일 · 저장 도메인명은 적힌 값 그대로 판정(TP4002c-01 — 분류+타입+길이와 다르면 D-NAMERULE, API 칸 고치기와 같은 규칙)
            ...(kind === 'domain' ? { nameAsIs: true } : {}),
          };
          take(stream.judge(input));
          await flush(false);
        });
        // 빠짐 행 순번은 파일 데이터 행 전부(범위 밖 행 포함 — n) 뒤에서(F-1271 — 범위 밖 행과 같은 순번이면 묶음 INSERT가 실패)
        for (const j of stream.missing(n)) take(j);
      }
      n = total;
      await flush(true);
      const maxN = total + counts.missing;

      // ④ 마감
      const [cur] = (await tx.execute(sql`select status from intake.dict_batches where id = ${batchId} for update`)).rows as Array<{ status: string }>;
      if (!cur || cur.status !== 'reading') throw new NotReading();
      if (!carried) await tx.execute(sql`delete from intake.dict_batch_rows where batch_id = ${batchId} and n > ${maxN}`);
      await tx.execute(sql`delete from intake.dict_batch_holds where batch_id = ${batchId} and released_at is null`);
      for (let i = 0; i < holds.length; i += chunk) {
        const part = holds.slice(i, i + chunk).map((h) => ({ batch_id: batchId, n: h.n, reason: h.reason, wait_doc: h.waitDoc, wait_word: h.waitWord }));
        // 이미 풀린 같은 순번이 다시 보류되면 새 이유 · 문서로 바꾸고 released_at을 비운다(TP3102-06)
        await tx.execute(sql`insert into intake.dict_batch_holds (batch_id, n, reason, wait_doc, wait_word)
          select batch_id, n, reason, wait_doc, wait_word from jsonb_populate_recordset(null::intake.dict_batch_holds, ${JSON.stringify(part)}::jsonb)
          on conflict (batch_id, n) do update set reason = excluded.reason, wait_doc = excluded.wait_doc, wait_word = excluded.wait_word, released_at = null`);
      }
      const headerMap = hm ? { ...hm, overrides } : b.headerMap;
      const [ended] = (await tx.execute(sql`update intake.dict_batches set status = 'ready', rows_total = ${maxN}, rows_done = ${maxN}, counts = ${JSON.stringify(counts)}::jsonb, token = ${token(env.dictRev)},
        baseline_id = ${baselineId}, dict_rev = ${env.dictRev}, check_ver = ${env.checkVer}, header_map = ${JSON.stringify(headerMap)}::jsonb, error_code = null, error_msg = null,
        expires_at = now() + make_interval(days => ${DICT_BATCH_DRAFT_DAYS}), rev = rev + 1, updated_at = now() where id = ${batchId}
        returning by, file_name, rev`)).rows as unknown as Ended[];
      await putJobDone(tx, { job: 'dict_batch', id: batchId, by: ended!.by, ok: true, name: ended!.file_name, run: Number(ended!.rev), counts });
      return true;
    }).catch((e: unknown) => { if (e instanceof NotReading) return false; throw e; });
    // 마감 뒤 — 기다리는 문서가 그 사이 이미 끝났으면 바로 다시 판정(TP3102-06). 실패해도 묶음은 ready(알림 · 다음 다시 검증이 잡는다)
    if (done && holds.some((h) => h.waitDoc)) {
      try { await releaseFinishedWaits(db, batchId); } catch (e) { deps.log?.warn('사전 엑셀 일괄 — 마감 뒤 보류 확인 실패', { batchId, err: e instanceof Error ? e.message : String(e) }); }
    }
    deps.log?.info('사전 엑셀 일괄 검증', { batchId, kind, rows: total, missing: counts.missing, holds: holds.length, readMs, totalMs: now() - t0, progressWrites: writes });
    return done ? 'ready' : 'skipped';
  } catch (e) {
    if (e instanceof NotReading) return 'skipped';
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

/**
 * 사전 일괄 검증 전용 연결(TP3102-R1-01) — 검증 풀 = 동시성(작업 하나는 검증 연결을 한 번에 하나만: 문맥 읽기 · 판정 트랜잭션 · 마감 뒤 보류 확인이 차례로)과
 * 진행률 풀(짧은 UPDATE 하나 — 검증 트랜잭션이 연결을 쥔 채 기다리는 쪽을 다른 풀로 나눠, 동시 검증이 서로의 연결을 기다리며 멈추지 않는다).
 * 다른 작업(엑셀 정의서 읽기 · outbox)의 풀과도 나눠 긴 검증 트랜잭션이 그 작업들을 막지 않는다.
 */
export function createDictBatchDbs(url: string, concurrency: number): { db: Db; progressDb: Db; end(): Promise<void> } {
  const n = Math.max(1, concurrency);
  const run = createDb(url, n);
  const progress = createDb(url, n);
  return { db: run.db, progressDb: progress.db, end: async () => { await Promise.all([run.pool.end(), progress.pool.end()]); } };
}

/** rev = 이 검증 회차(묶음을 reading으로 바꾼 rev — reading인 동안 바뀌지 않는다) */
export interface DictBatchJobData { batchId: string; rev: number }

/**
 * 작업 정의 — 시간 제한 = 읽기 두 번(readMs × 2) + 여유 60초, 재시도 1, 업무 키 = 묶음 id + 회차.
 * 회차를 넣는 이유(T-P3-302 수정 2 · 04): 마감 직후 보류 해제가 다시 검증을 요청하면 앞 회차 작업이 아직 실행 중이라, 묶음 id만으로는 다음 회차가 억제되고 묶음이 reading에 남는다.
 */
export function createDictBatchJob(getDeps: () => DictBatchDeps, limits: DictBatchLimits = DICT_BATCH_LIMITS): JobDefinition<DictBatchJobData> {
  return defineJob<DictBatchJobData>({
    name: DICT_BATCH_JOB,
    timeoutSec: Math.ceil((limits.readMs * 2) / 1000) + 60,
    retry: { limit: 1, delaySec: 10, backoff: false },
    dedupeKey: (d) => `${d.batchId}:${d.rev}`,
    handler: async (data, ctx) => {
      await runDictBatch(getDeps(), data.batchId, { signal: ctx.signal, lastTry: ctx.retryCount >= 1, rev: data.rev });
    },
  });
}

/** outbox `intake.read`의 사전 일괄 갈래 — 묶음이 reading일 때만 지금 회차의 작업을 넣는다(singletonKey = 묶음 id + 회차, 멱등) */
export async function enqueueDictBatch(db: Db, sender: JobSender, job: JobDefinition<DictBatchJobData>, batchId: string): Promise<boolean> {
  const [b] = (await db.execute(sql`select status, rev from intake.dict_batches where id = ${batchId}`)).rows as Array<{ status: string; rev: string }>;
  if (!b || b.status !== 'reading') return false;
  await sendJob(sender, job, { batchId, rev: Number(b.rev) });
  return true;
}
