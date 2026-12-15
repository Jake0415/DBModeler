// DB 카탈로그 미리보기 읽기(T-P5-203 · D-159 ⑥ 고쳐 적음) — outbox `intake.read` { dbcatPreviewId } → pg-boss `intake.dbcat_preview`(singletonKey = 미리보기 id) →
// 파일 읽기(엑셀 = 첫 시트를 흘려 읽어 행 배열, CSV = 엄격 UTF-8 → CP949) → judgeFiles(domain dbcatParseRows + 정수 칸 검사) → status ready(결과 · 판 행) 또는 failed.
// 멱등: status가 reading이 아니면 아무것도 하지 않는다 — 같은 outbox 행 · 같은 작업을 두 번 받아도 결과는 한 번과 같다.
// 메모리 상한: 엑셀 행은 파일마다 rows 상한 + 1행까지만 모으고 나머지는 세기만 한다(넘으면 그 파일은 ‘데이터 행이 상한을 넘습니다 — n행’으로 막음).
import fs from 'node:fs';
import { and, eq } from 'drizzle-orm';
import { schema, type Db } from '@neodb/db';
import { DBCAT_LIMIT, dbcatDecode, dbcatFingerprint, type DbcatCsvRow, type DbcatDbms } from '@neodb/domain';
import { defineJob, sendJob, type JobDefinition, type JobSender } from '../jobs/registry.js';
import { keyPath } from '../intake/read-model-def.js';
import { streamXlsxRows, XlsxReadError, type ReadLimits } from '../intake/xlsx-reader.js';
import { judgeFiles, type DbcatReadFile } from './judge.js';

export const DBCAT_READ_JOB = 'intake.dbcat_preview';
const PRV = schema.dbcatPreviews, SRC = schema.dbcatSources;

/** 엑셀 읽기 상한 — 100MB 압축 파일은 풀면 수백 MB가 된다. 칸 수는 50만 행 × 12열에 여유. 시험이 줄인다 */
export const DBCAT_XLSX_LIMITS: ReadLimits = { unzippedBytes: 1024 * 1024 * 1024, rows: DBCAT_LIMIT.rows + 2, cells: 8_000_000, readMs: 600_000 };

export interface DbcatReadDeps {
  db: Db;
  filesDir: string;
  limits?: ReadLimits;
  /** 파일마다 데이터 행 상한(기본 50만 — 시험이 줄인다) */
  rowsMax?: number;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
}
export type DbcatReadOutcome = 'skipped' | 'ready' | 'failed';
interface StoredFile { name: string; size: number; sha256: string; key: string }

/** 엑셀 파일 하나 → 행(첫 시트, 빈 칸은 '', 머리 칸 수까지 채움) 또는 읽지 못한 이유 */
export async function readXlsxRows(file: string, o: { limits: ReadLimits; rowsMax: number; signal?: AbortSignal }): Promise<{ rows: DbcatCsvRow[]; over?: number } | { err: string }> {
  const rows: DbcatCsvRow[] = [];
  let seen = 0;
  try {
    await streamXlsxRows(file, { limits: o.limits, signal: o.signal, sheet: () => 0 }, (r) => {
      seen++;
      if (rows.length <= o.rowsMax) rows.push({ n: r.n, v: r.cells.map((c) => c ?? ''), q: false });
    });
  } catch (e) {
    if (e instanceof XlsxReadError) return { err: e.message };
    throw e;
  }
  const w = rows[0]?.v.length ?? 0;
  for (const r of rows) while (r.v.length < w) r.v.push('');
  // 상한을 넘으면 앞부분 행(머리 + 상한 + 1행)과 실제 데이터 행 수 — judgeFiles가 종류를 알아 domain과 같은 글로 막는다
  return seen - 1 > o.rowsMax ? { rows, over: seen - 1 } : { rows };
}

/**
 * CSV 파일 하나 → 글 또는 읽지 못한 이유(TP5203-04 — api dbcat-files readCsvBounded와 같은 셈, 바꾸면 함께).
 * 읽으면서 원본 데이터 행을 세어 머리 + rowsMax + 1행까지만 모으고 나머지는 세기만 한다(따옴표 안 줄바꿈 · 빈 줄은 행이 아님).
 * UTF-8 · CP949 모두 `"` · 줄바꿈은 한 바이트라 바이트로 센다. 넘으면 over = 실제 데이터 행 수.
 */
export async function readCsvBounded(file: string, rowsMax: number): Promise<{ text: string; over?: number } | { err: string }> {
  const keep: Buffer[] = [];
  let full = true;
  let n = -1;
  let inQ = false;
  let filled = false;
  for await (const chunk of fs.createReadStream(file)) {
    const b = chunk as Buffer;
    let cut = -1;
    for (let i = 0; i < b.length; i++) {
      const c = b[i]!;
      if (c === 0x22) { inQ = !inQ; filled = true; }
      else if (c === 0x0a && !inQ) {
        if (filled) { n++; if (full && cut < 0 && n === rowsMax + 1) cut = i + 1; }
        filled = false;
      } else if (c !== 0x20 && c !== 0x09 && c !== 0x0d) filled = true;
    }
    if (full) {
      if (cut >= 0) { keep.push(b.subarray(0, cut)); full = false; } else keep.push(b);
    }
  }
  if (filled) n++;
  const d = dbcatDecode(new Uint8Array(Buffer.concat(keep)));
  if ('err' in d) return { err: d.err };
  return n > rowsMax ? { text: d.text, over: n } : { text: d.text };
}

/** 미리보기 하나 읽기 — 작업 처리기 · 시험이 부른다 */
export async function runDbcatPreview(deps: DbcatReadDeps, previewId: string, o: { signal?: AbortSignal; lastTry?: boolean } = {}): Promise<DbcatReadOutcome> {
  const [p] = await deps.db.select().from(PRV).where(eq(PRV.id, previewId));
  if (!p || p.status !== 'reading') return 'skipped';
  try {
    const [src] = await deps.db.select().from(SRC).where(eq(SRC.id, p.sourceId));
    if (!src) throw new Error(`원천 ${p.sourceId}이 없습니다`);
    const rowsMax = deps.rowsMax ?? DBCAT_LIMIT.rows;
    const limits = deps.limits ?? DBCAT_XLSX_LIMITS;
    const src0 = { id: src.id, dbms: src.dbms as DbcatDbms, schemas: src.schemas };
    // 판정은 미리보기를 만든 때의 원천 지문에 묶인다(R-04 · TP5203-03) — 그사이 원천 스키마가 바뀌었으면 읽지 않고 failed(다시 올리면 새 스키마로)
    if (dbcatFingerprint(src0) !== p.fingerprint) return await markChanged(deps, previewId);
    const files: DbcatReadFile[] = [];
    for (const f of p.files as StoredFile[]) {
      const at = keyPath(deps.filesDir, f.key);
      const r = /\.xlsx$/i.test(f.key) ? await readXlsxRows(at, { limits, rowsMax, signal: o.signal }) : await readCsvBounded(at, rowsMax);
      files.push({ name: f.name, size: f.size, ...r });
    }
    const j = judgeFiles(files, src0, rowsMax);
    // 읽는 동안 스키마가 바뀌었으면 결과를 버린다 — 원천 행을 공유 잠금하고(스키마 변경은 FOR UPDATE) 지문이 그대로일 때만 ready
    const done = await deps.db.transaction(async (tx) => {
      const [cur] = await tx.select({ schemas: SRC.schemas }).from(SRC).where(eq(SRC.id, src.id)).for('share');
      if (!cur || dbcatFingerprint({ id: src.id, schemas: cur.schemas }) !== p.fingerprint) return null;
      return tx.update(PRV).set({ status: 'ready', result: j.result, data: j.data, updatedAt: new Date() })
        .where(and(eq(PRV.id, previewId), eq(PRV.status, 'reading'))).returning({ id: PRV.id });
    });
    if (!done) return await markChanged(deps, previewId);
    deps.log?.info('카탈로그 미리보기 읽음', { previewId, ok: j.result.ok, blocks: j.result.blocks.length, counts: j.result.counts });
    return done.length ? 'ready' : 'skipped';
  } catch (e) {
    if (o.signal?.aborted || o.lastTry) {
      const why = o.signal?.aborted ? '읽는 시간이 너무 오래 걸려 멈췄습니다' : '파일을 읽지 못했습니다';
      await deps.db.update(PRV).set({ status: 'failed', errorCode: o.signal?.aborted ? 'FILE_READ_TIMEOUT' : 'FILE_UNREADABLE', result: { blocks: [`${why} — 파일을 다시 올리세요`] }, updatedAt: new Date() })
        .where(and(eq(PRV.id, previewId), eq(PRV.status, 'reading')));
      deps.log?.warn('카탈로그 미리보기 읽기 실패', { previewId, err: String(e) });
      return 'failed';
    }
    throw e;
  }
}

/** 원천 지문이 바뀐 미리보기 → failed(DBCAT_PREVIEW_CHANGED) */
async function markChanged(deps: DbcatReadDeps, previewId: string): Promise<DbcatReadOutcome> {
  const done = await deps.db.update(PRV).set({ status: 'failed', errorCode: 'DBCAT_PREVIEW_CHANGED', result: { blocks: ['원천 스키마가 바뀌었습니다 — 파일을 다시 올리세요'] }, updatedAt: new Date() })
    .where(and(eq(PRV.id, previewId), eq(PRV.status, 'reading'))).returning({ id: PRV.id });
  deps.log?.warn('카탈로그 미리보기 — 원천 지문이 바뀌어 결과를 버림', { previewId });
  return done.length ? 'failed' : 'skipped';
}

export interface DbcatReadJobData { previewId: string }

export function createDbcatReadJob(getDeps: () => DbcatReadDeps): JobDefinition<DbcatReadJobData> {
  return defineJob<DbcatReadJobData>({
    name: DBCAT_READ_JOB,
    timeoutSec: Math.ceil(DBCAT_XLSX_LIMITS.readMs / 1000) + 120,
    retry: { limit: 1, delaySec: 10, backoff: false },
    dedupeKey: (d) => d.previewId,
    handler: async (data, ctx) => { await runDbcatPreview(getDeps(), data.previewId, { signal: ctx.signal, lastTry: ctx.retryCount >= 1 }); },
  });
}

/** outbox 갈래 — reading인 미리보기만 읽기 작업을 넣는다(singletonKey = 미리보기 id) */
export async function enqueueDbcatPreview(db: Db, sender: JobSender, job: JobDefinition<DbcatReadJobData>, previewId: string): Promise<void> {
  const [p] = await db.select({ status: PRV.status }).from(PRV).where(eq(PRV.id, previewId));
  if (!p || p.status !== 'reading') return;
  await sendJob(sender, job, { previewId });
}
