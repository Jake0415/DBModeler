// 엑셀 정의서 읽기 작업(T-P2-302) — outbox `intake.read` → pg-boss `intake.read_model_def`(singletonKey = 묶음 id) →
// 파일 스트리밍 읽기(상한) → 최소 검증(@neodb/rules checkModelDef) → 첫 계획(planModelDef) → 초안 · 문제 저장 · status ready(또는 failed).
// 멱등(F-338): status가 reading이 아니면 아무것도 하지 않는다 — 같은 outbox 행 · 같은 작업을 두 번 받아도 결과는 한 번과 같다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, eq, sql } from 'drizzle-orm';
import { schema, type Db } from '@neodb/db';
import { DEFAULT_IMPORT_CHOICES, IMPORT_ISSUE_CODES, MODEL_DEF_LIMITS, type ImportChoices } from '@neodb/domain';
import { checkModelDef, firstIssueRows, type IssueRow } from '@neodb/rules';
import { defineJob, sendJob, type JobDefinition, type JobSender } from '../jobs/registry.js';
import { putJobDone } from '../notify/job-done.js';
import type { OutboxHandler } from '../jobs/outbox.js';
import { loadActorRow, loadPlanContext, planModelDefCtx } from './plan-context.js';
import { readModelDefXlsx, XlsxReadError, type ReadLimits } from './xlsx-reader.js';

export const INTAKE_READ_JOB = 'intake.read_model_def';
const B = schema.intakeBatches, I = schema.intakeBatchIssues, D = schema.intakeModelDrafts;

/** 업로드 파일 뿌리 — FILES_DIR(운영 /data/files), 없으면 저장소 infra/data/files(설계 222줄). api와 같은 규칙 */
export function filesDir(env: NodeJS.ProcessEnv = process.env): string {
  const v = env.FILES_DIR?.trim();
  return v ? path.resolve(v) : fileURLToPath(new URL('../../../../infra/data/files', import.meta.url));
}

/** 저장 키 → 절대 경로(뿌리 밖이면 거부 — 키는 해시 · 날짜로만 만들지만 한 번 더 막는다) */
export function keyPath(root: string, key: string): string {
  const p = path.resolve(root, key);
  const rel = path.relative(path.resolve(root), p);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`저장 키가 파일 뿌리 밖입니다: ${key}`);
  return p;
}

export interface IntakeReadDeps {
  db: Db;
  filesDir: string;
  limits?: ReadLimits;
  now?: () => number;
  /** 진행률 쓰기 간격(ms · %p) — 기본 1초 · 5 */
  progressEvery?: { ms: number; pct: number };
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
}

export type ReadOutcome = 'skipped' | 'ready' | 'failed';

async function writeIssues(tx: Parameters<Parameters<Db['transaction']>[0]>[0], batchId: string, rows: readonly IssueRow[]) {
  await tx.delete(I).where(eq(I.batchId, batchId));
  for (let i = 0; i < rows.length; i += 500) {
    await tx.insert(I).values(rows.slice(i, i + 500).map((r) => ({ batchId, n: r.n, lv: r.lv, whole: r.whole, sheet: r.sheet, row: r.row, col: r.col, code: r.code, msg: r.msg, params: r.params, tablePhys: r.tablePhys })));
  }
}

/** 읽기 실패 — status failed · error_code · 전체 막음 문제 1행 */
async function markFailed(db: Db, batchId: string, code: keyof typeof IMPORT_ISSUE_CODES): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [b] = await tx.select({ status: B.status, by: B.by, name: B.fileName }).from(B).where(eq(B.id, batchId)).for('update');
    if (!b || b.status !== 'reading') return false;
    await writeIssues(tx, batchId, [{ n: 1, lv: 'err', whole: true, sheet: '', row: 0, col: '', code, msg: IMPORT_ISSUE_CODES[code].msg, params: null, tablePhys: null }]);
    await tx.delete(D).where(eq(D.batchId, batchId));
    await tx.update(B).set({ status: 'failed', errorCode: code, progress: 100, rev: sql`${B.rev} + 1`, updatedAt: new Date() }).where(eq(B.id, batchId));
    await putJobDone(tx, { job: 'model_def', id: batchId, by: b.by, ok: false, name: b.name, run: 1, error: IMPORT_ISSUE_CODES[code].msg });
    return true;
  });
}

/**
 * 묶음 하나 읽기 — reading이 아니면 skipped. 파일 상한 초과 · 읽기 실패 = failed. lastTry = 재시도를 다 쓴 시도(예상 밖 오류도 failed로 닫는다).
 */
export async function runReadModelDef(deps: IntakeReadDeps, batchId: string, o: { signal?: AbortSignal; lastTry?: boolean } = {}): Promise<ReadOutcome> {
  const { db } = deps;
  const [b] = await db.select().from(B).where(eq(B.id, batchId));
  if (!b || b.status !== 'reading') return 'skipped';
  const limits = deps.limits ?? MODEL_DEF_LIMITS;
  const every = deps.progressEvery ?? { ms: 1000, pct: 5 };
  const now = deps.now ?? Date.now;
  let lastAt = now(), lastPct = 0;
  const pending: Promise<unknown>[] = [];
  try {
    const file = keyPath(deps.filesDir, b.fileKey);
    if (!fs.existsSync(file)) throw new XlsxReadError('FILE_UNREADABLE', '저장된 파일이 없습니다');
    const r = await readModelDefXlsx(file, {
      limits, signal: o.signal, now,
      onProgress: (pct) => {
        if (pct - lastPct < every.pct || now() - lastAt < every.ms) return;
        lastPct = pct; lastAt = now();
        pending.push(db.update(B).set({ progress: pct }).where(and(eq(B.id, batchId), eq(B.status, 'reading'))).catch(() => {}));
      },
    });
    await Promise.all(pending);
    const check = checkModelDef(r.sheets);
    const viewer = await loadActorRow(db, b.by);
    const ctx = await loadPlanContext(db, { systemCode: b.systemCode, targetAreaId: b.target === 'existing_area' ? b.areaId : null, viewer });
    if (!ctx) throw new Error(`시스템 ${b.systemCode}이 없습니다`);
    const choices = { ...DEFAULT_IMPORT_CHOICES, ...(b.choices as Partial<ImportChoices>) };
    const fileIssues = check.issues.map((i, k) => ({ n: k + 1, code: i.code, lv: i.lv, whole: i.whole, tables: i.tables }));
    const res = planModelDefCtx({ draft: check.draft, fileIssues, target: b.target, areaId: b.target === 'existing_area' ? b.areaId : null, dbms: ctx.dbms, dbmsLabel: ctx.dbmsLabel, typeNames: ctx.typeNames, choices }, ctx);
    const rows = firstIssueRows(check.issues, res);
    const done = await db.transaction(async (tx) => {
      const [cur] = await tx.select({ status: B.status }).from(B).where(eq(B.id, batchId)).for('update');
      if (!cur || cur.status !== 'reading') return false; // 그사이 버림 — 아무것도 쓰지 않는다
      await writeIssues(tx, batchId, rows);
      await tx.delete(D).where(eq(D.batchId, batchId));
      await tx.insert(D).values({ batchId, draftVer: check.draft.ver, draft: { ...check.draft, sheets: check.sheets } as unknown as Record<string, unknown>, plan: res.plan as unknown as Record<string, unknown>, planSeq: ctx.target?.seq ?? 0 });
      await tx.update(B).set({ status: 'ready', progress: 100, errorCode: null, basis: ctx.basis as unknown as Record<string, unknown>, rev: sql`${B.rev} + 1`, updatedAt: new Date() }).where(eq(B.id, batchId));
      await putJobDone(tx, { job: 'model_def', id: batchId, by: b.by, ok: true, name: b.fileName, run: 1 });
      return true;
    });
    deps.log?.info('엑셀 정의서 읽음', { batchId, rows: r.rows, cells: r.cells, readMs: r.ms, replayMs: ctx.replayMs, tables: check.draft.tables.length, issues: rows.length });
    return done ? 'ready' : 'skipped';
  } catch (e) {
    await Promise.all(pending);
    if (e instanceof XlsxReadError) {
      deps.log?.warn('엑셀 정의서 읽기 실패', { batchId, code: e.code, err: e.message });
      return (await markFailed(db, batchId, e.code)) ? 'failed' : 'skipped';
    }
    if (o.lastTry) {
      deps.log?.warn('엑셀 정의서 읽기 — 예상 밖 오류, 재시도를 다 써서 failed로 닫음', { batchId, err: e instanceof Error ? e.message : String(e) });
      return (await markFailed(db, batchId, 'FILE_UNREADABLE')) ? 'failed' : 'skipped';
    }
    throw e;
  }
}

export interface ReadJobData { batchId: string }

/** 작업 정의 — 시간 제한 = readMs + 여유 60초, 재시도 1, 업무 키 = 묶음 id */
export function createIntakeReadJob(getDeps: () => IntakeReadDeps, limits: ReadLimits = MODEL_DEF_LIMITS): JobDefinition<ReadJobData> {
  return defineJob<ReadJobData>({
    name: INTAKE_READ_JOB,
    timeoutSec: Math.ceil(limits.readMs / 1000) + 60,
    retry: { limit: 1, delaySec: 10, backoff: false },
    dedupeKey: (d) => d.batchId,
    handler: async (data, ctx) => {
      await runReadModelDef(getDeps(), data.batchId, { signal: ctx.signal, lastTry: ctx.retryCount >= 1 });
    },
  });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * outbox `intake.read` 처리기 — 읽기 작업을 넣는다(singletonKey = 묶음 id). 멱등(F-338): 묶음이 reading이 아니면 넣지 않고,
 * 같은 키가 대기 · 실행 중이면 pg-boss가 억제한다. 끝난 뒤 다시 받아도 작업이 status를 보고 아무것도 안 한다.
 */
export function createIntakeOutboxHandler(o: {
  getSender: () => JobSender;
  getDb: () => Db;
  job: JobDefinition<ReadJobData>;
  /** 사전 엑셀 일괄(T-P3-102) — payload { dictBatchId }는 이 갈래로(같은 topic, 키로 가른다 — 조정자 결정) */
  dict?: (dictBatchId: string) => Promise<unknown>;
  /** 공통표준 새 판(T-P3-602a) — payload { commonBatchId, rev } = 읽기 · { commonBatchId, run } = 반영 */
  common?: (p: { commonBatchId: string; rev?: unknown; run?: unknown }) => Promise<unknown>;
  /** DB 카탈로그 미리보기(T-P5-203) — payload { dbcatPreviewId }(같은 topic, 키로 가른다 — D-159 ⑥ 고쳐 적음) */
  dbcat?: (previewId: string) => Promise<unknown>;
}): OutboxHandler {
  return async (e) => {
    const p = e.payload as { batchId?: unknown; dictBatchId?: unknown; commonBatchId?: unknown; dbcatPreviewId?: unknown; rev?: unknown; run?: unknown };
    if (p.dbcatPreviewId !== undefined) {
      const id = String(p.dbcatPreviewId ?? '');
      if (!UUID.test(id)) throw new Error(`intake.read payload의 카탈로그 미리보기 id가 틀렸습니다(${e.bizKey})`);
      if (!o.dbcat) throw new Error('카탈로그 미리보기 처리기가 연결되지 않았습니다');
      await o.dbcat(id);
      return;
    }
    if (p.commonBatchId !== undefined) {
      const id = String(p.commonBatchId ?? '');
      if (!UUID.test(id)) throw new Error(`intake.read payload의 공통표준 묶음 id가 틀렸습니다(${e.bizKey})`);
      if (!o.common) throw new Error('공통표준 처리기가 연결되지 않았습니다');
      await o.common({ commonBatchId: id, rev: p.rev, run: p.run });
      return;
    }
    if (p.dictBatchId !== undefined) {
      const id = String(p.dictBatchId ?? '');
      if (!UUID.test(id)) throw new Error(`intake.read payload의 사전 일괄 묶음 id가 틀렸습니다(${e.bizKey})`);
      if (!o.dict) throw new Error('사전 일괄 처리기가 연결되지 않았습니다');
      await o.dict(id);
      return;
    }
    const batchId = String(p.batchId ?? '');
    if (!UUID.test(batchId)) throw new Error(`intake.read payload에 묶음 id가 없습니다(${e.bizKey})`);
    const [b] = await o.getDb().select({ status: B.status }).from(B).where(eq(B.id, batchId));
    if (!b || b.status !== 'reading') return;
    await sendJob(o.getSender(), o.job, { batchId });
  };
}
