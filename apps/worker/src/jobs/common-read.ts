// 공통표준 새 판 — 원본 읽기 · 판 비교(T-P3-602a). outbox `intake.read`(payload { commonBatchId, rev }) → `intake.common_read`.
//   ① 파일 읽기(read-common) → ② 한 스냅샷에서 지금 공통 · 기관 사전 → rules commonDiff · commonIssuer · commonDefaultPick →
//   ③ 한 트랜잭션: 묶음 행 잠금(status reading · 같은 rev일 때만 — 낡은 작업 버림) → 행 갈아 끼움 → 집계 · 세대 · token · ready + job.done 알림.
// 모델 사용 수는 저장하지 않는다(R-28) — 응답 때 api가 보는 사람의 범위로 센다.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { sql } from 'drizzle-orm';
import type { Db, DbTx } from '@neodb/db';
import { COMMON_LIMITS, DICT_BATCH_LIMITS, IMPORT_ISSUE_CODES, type CommonCurrentItem, type CommonDiffRow, type CommonIssue } from '@neodb/domain';
import { commonCounts, commonDefaultPick, commonDiff, commonIssuer } from '@neodb/rules';
import { CommonFileError, readCommonFile } from '../intake/read-common.js';
import { keyPath } from '../intake/read-model-def.js';
import { XlsxReadError, type ReadLimits } from '../intake/xlsx-reader.js';
import { putJobDone } from '../notify/job-done.js';
import { defineJob, sendJob, type JobDefinition, type JobSender } from './registry.js';

type Q = Db | DbTx;
const rowsOf = <T>(r: { rows: unknown[] }) => r.rows as T[];
const CHUNK = 2000;

export const COMMON_READ_JOB = 'intake.common_read';
export const COMMON_READ_LIMITS: ReadLimits = { unzippedBytes: COMMON_LIMITS.unzipBytes, rows: COMMON_LIMITS.rows, cells: DICT_BATCH_LIMITS.cells, readMs: DICT_BATCH_LIMITS.readMs };

export interface CommonReadDeps {
  db: Db;
  filesDir: string;
  limits?: ReadLimits;
  log?: { info(m: string, f?: Record<string, unknown>): void; warn(m: string, f?: Record<string, unknown>): void };
}
export type CommonReadOutcome = 'skipped' | 'ready' | 'failed';
interface Ended { by: string; file_name: string; rev: string }

/** 검증 토큰 — 파일 + 사전 세대 + 지금 판. api(common-editions)가 신청 때 같은 식으로 다시 계산해 견준다 */
export const commonToken = (x: { fileSha256: string; dictRev: number; baseVer: string | null }): string =>
  createHash('sha256').update(JSON.stringify(['common', x.fileSha256, x.dictRev, x.baseVer])).digest('hex');

/** 사전 항목 전부(공통 또는 기관) — 판 보관(dict.archive_edition)과 같은 칸 */
export async function loadDictSide(q: Q, src: 'common' | 'org'): Promise<CommonCurrentItem[]> {
  return rowsOf<CommonCurrentItem>(await q.execute(sql`
    select 'word' as kind, w.id, w.ver, w.name, w.abbr, w.status = 'retired' as retired,
      jsonb_build_object('eng', w.eng, 'description', w.description, 'isFormat', w.is_format, 'domainClass', k.name, 'synonyms', to_jsonb(w.synonyms), 'forbidden', to_jsonb(w.forbidden), 'enactRound', w.enact_round) as values
      from dict.words w left join dict.domain_classes k on k.id = w.domain_class_id where w.src = ${src}
    union all
    select 'domain', d.id, d.ver, d.name, d.abbr, d.status = 'retired',
      jsonb_build_object('group', g.name, 'domainClass', k.name, 'description', d.description, 'dataType', d.data_type, 'length', d.length, 'scale', d.scale, 'storeFmt', d.store_fmt, 'showFmt', d.show_fmt, 'unit', d.unit, 'allowed', d.allowed, 'enactRound', d.enact_round)
      from dict.domains d left join dict.domain_groups g on g.id = d.group_id left join dict.domain_classes k on k.id = d.class_id where d.src = ${src}
    union all
    select 'term', t.id, t.ver, t.name, t.abbr, t.status = 'retired',
      jsonb_build_object('description', t.description, 'domain', d.name, 'allowed', t.allowed, 'storeFmt', t.store_fmt, 'showFmt', t.show_fmt, 'code', c.name, 'synonyms', to_jsonb(t.synonyms), 'enactRound', t.enact_round)
      from dict.terms t join dict.domains d on d.id = t.domain_id left join dict.codes c on c.id = t.code_id where t.src = ${src}
    union all
    select 'code', c.id, c.ver, c.name, c.abbr, c.status = 'retired',
      jsonb_build_object('domain', d.name, 'orgName', c.org_name, 'enactRound', c.enact_round, 'allowedRaw', c.allowed_raw, 'values',
        coalesce((select jsonb_agg(jsonb_build_object('value', v.value, 'meaning', v.meaning, 'sort', v.sort, 'parentValue', v.parent_value, 'status', v.status, 'validFrom', v.valid_from, 'validTo', v.valid_to) order by v.sort, v.value) from dict.code_values v where v.code_id = c.id), '[]'::jsonb))
      from dict.codes c left join dict.domains d on d.id = c.domain_id where c.src = ${src}
    order by 2`));
}

/** 지금 판(차수가 가장 큰 것) · 사전 세대 */
export async function loadEditionBasis(q: Q): Promise<{ ver: string | null; round: number; dictRev: number }> {
  const [b] = rowsOf<{ ver: string | null; round: number | null; gen: string | null }>(await q.execute(sql`select e.ver, e.round, (select gen from model.judge_gens where kind = 'dict') as gen
    from (select 1) one left join lateral (select ver, round from dict.common_editions order by round desc, ver desc limit 1) e on true`));
  return { ver: b?.ver ?? null, round: Number(b?.round ?? 0), dictRev: Number(b?.gen ?? 0) };
}

class ReadFail extends Error { constructor(readonly code: string, msg: string) { super(msg); } }
/** 마감 때 묶음이 이미 다른 상태 · 회차(취소 등) */
class Stale extends Error {}

const rowRecord = (batchId: string, r: CommonDiffRow & { n: number; issues: CommonIssue[]; picked: boolean }): Record<string, unknown> => ({
  batch_id: batchId, n: r.n, key: r.key, change: r.change, kind: r.kind, name: r.name, abbr: r.abbr, item_id: r.itemId, item_ver: r.itemVer, missing: r.missing, supplement: false,
  fields: r.fields, values: r.values, issues: r.issues, level: r.issues.some((i) => i.level === 'block') ? 'block' : r.issues.length ? 'warn' : null, picked: r.picked,
});

async function markFailed(db: Db, id: string, rev: number, f: ReadFail): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [b] = rowsOf<Ended>(await tx.execute(sql`update intake.common_batches set status = 'failed', error_code = ${f.code}, error_msg = ${f.message}, rev = rev + 1, updated_at = now()
      where id = ${id} and status = 'reading' and rev = ${rev} returning by, file_name, rev`));
    if (!b) return false;
    await putJobDone(tx, { job: 'common_batch', id, by: b.by, ok: false, name: b.file_name, run: Number(b.rev), error: f.message });
    return true;
  });
}

export async function runCommonRead(deps: CommonReadDeps, id: string, o: { rev: number; signal?: AbortSignal; lastTry?: boolean }): Promise<CommonReadOutcome> {
  const { db } = deps;
  const t0 = Date.now();
  const [b] = rowsOf<{ status: string; rev: string; ver: string; file_key: string; file_sha256: string }>(await db.execute(sql`select status, rev, ver, file_key, file_sha256 from intake.common_batches where id = ${id}`));
  if (!b || b.status !== 'reading' || Number(b.rev) !== o.rev) return 'skipped';
  const unreadable = new ReadFail('FILE_UNREADABLE', IMPORT_ISSUE_CODES.FILE_UNREADABLE.msg);
  try {
    const file = keyPath(deps.filesDir, b.file_key);
    if (!fs.existsSync(file)) throw unreadable;
    // 진행 건수(F-1220) — 아직 읽는 중이고 같은 회차일 때만
    const onRows = async (n: number, total: number): Promise<void> => {
      await db.execute(sql`update intake.common_batches set rows_total = ${total}, rows_done = ${Math.min(n, total)} where id = ${id} and status = 'reading' and rev = ${o.rev}`);
    };
    const read = await readCommonFile(file, { limits: deps.limits ?? COMMON_READ_LIMITS, onRows, ...(o.signal ? { signal: o.signal } : {}) }).catch((e: unknown) => {
      if (e instanceof CommonFileError) throw new ReadFail(e.code, e.message);
      if (e instanceof XlsxReadError) throw new ReadFail(e.code, IMPORT_ISSUE_CODES[e.code].msg);
      throw e;
    });
    const readMs = Date.now() - t0;
    const { basis, cur, org } = await db.transaction(async (tx) => ({ basis: await loadEditionBasis(tx), cur: await loadDictSide(tx, 'common'), org: await loadDictSide(tx, 'org') }), { isolationLevel: 'repeatable read', accessMode: 'read only' });
    // 읽는 사이 같은 판(또는 뒤 판)이 반영됨
    if (basis.ver !== null && b.ver <= basis.ver) throw new ReadFail('EDITION_DONE', `이미 반영된 판보다 앞서거나 같은 판입니다(지금 판 ${basis.ver})`);
    const { rows, satisfied } = commonDiff(cur, read.items, org);
    const issues = commonIssuer({ org, words: [...cur, ...org, ...read.items].filter((x) => x.kind === 'word') });
    const out = rows.map((r, i) => { const hit = issues(r); return { ...r, n: i + 1, issues: hit, picked: commonDefaultPick({ missing: r.missing, issues: hit }) }; });
    const counts = commonCounts(out, satisfied);
    const diffMs = Date.now() - t0 - readMs;
    o.signal?.throwIfAborted();
    await db.transaction(async (tx) => {
      const [now] = rowsOf<{ status: string; rev: string }>(await tx.execute(sql`select status, rev from intake.common_batches where id = ${id} for no key update`));
      if (!now || now.status !== 'reading' || Number(now.rev) !== o.rev) throw new Stale();
      await tx.execute(sql`delete from intake.common_batch_rows where batch_id = ${id}`);
      for (let i = 0; i < out.length; i += CHUNK) {
        await tx.execute(sql`insert into intake.common_batch_rows select * from jsonb_populate_recordset(null::intake.common_batch_rows, ${JSON.stringify(out.slice(i, i + CHUNK).map((r) => rowRecord(id, r)))}::jsonb)`);
      }
      const [end] = rowsOf<Ended>(await tx.execute(sql`update intake.common_batches set status = 'ready', base_ver = ${basis.ver}, rows_total = ${read.rows}, rows_done = ${read.rows}, counts = ${JSON.stringify(counts)}::jsonb,
        dict_rev = ${basis.dictRev}, token = ${commonToken({ fileSha256: b.file_sha256, dictRev: basis.dictRev, baseVer: basis.ver })}, error_code = null, error_msg = null,
        expires_at = now() + make_interval(days => ${COMMON_LIMITS.draftDays}), rev = rev + 1, updated_at = now() where id = ${id} returning by, file_name, rev`));
      await putJobDone(tx, { job: 'common_batch', id, by: end!.by, ok: true, name: end!.file_name, run: Number(end!.rev) });
    });
    deps.log?.info('공통표준 새 판 비교', { batchId: id, rows: read.rows, changes: out.length, readMs, diffMs, totalMs: Date.now() - t0 });
    return 'ready';
  } catch (e) {
    if (e instanceof Stale) return 'skipped';
    if (e instanceof ReadFail) return (await markFailed(db, id, o.rev, e)) ? 'failed' : 'skipped';
    if (!o.lastTry) throw e;
    deps.log?.warn('공통표준 새 판 비교 — 예상 밖 오류, 재시도를 다 써서 failed로 닫음', { batchId: id, err: e instanceof Error ? e.message : String(e) });
    return (await markFailed(db, id, o.rev, unreadable)) ? 'failed' : 'skipped';
  }
}

export interface CommonReadData { batchId: string; rev: number }
export function createCommonReadJob(getDeps: () => CommonReadDeps): JobDefinition<CommonReadData> {
  return defineJob<CommonReadData>({
    name: COMMON_READ_JOB,
    timeoutSec: Math.ceil((COMMON_READ_LIMITS.readMs * 3) / 1000),
    retry: { limit: 1, delaySec: 10, backoff: false },
    dedupeKey: (d) => `${d.batchId}:${d.rev}`,
    handler: async (d, ctx) => { await runCommonRead(getDeps(), d.batchId, { rev: d.rev, signal: ctx.signal, lastTry: ctx.retryCount >= 1 }); },
  });
}

/** outbox `intake.read`의 공통표준 갈래 — run이 있으면 반영, 없으면 읽기. 두 작업 모두 실행할 때 상태를 다시 본다(멱등) */
export async function enqueueCommon(sender: JobSender, jobs: { read: JobDefinition<CommonReadData>; apply: JobDefinition<{ batchId: string; run: number }> }, p: { commonBatchId: string; rev?: unknown; run?: unknown }): Promise<void> {
  const int = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
  if (int(p.run)) await sendJob(sender, jobs.apply, { batchId: p.commonBatchId, run: p.run });
  else if (int(p.rev)) await sendJob(sender, jobs.read, { batchId: p.commonBatchId, rev: p.rev });
  else throw new Error('intake.read payload의 공통표준 회차(rev · run)가 틀렸습니다');
}
