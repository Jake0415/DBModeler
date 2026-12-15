// DB 카탈로그 미리보기 주기 정리(T-P5-203 수정 1 — TP5203-05) — 계약 ‘미리보기는 1시간 뒤 사라진다’.
// - 만료(expires_at 지남)된 미리보기 행을 지운다(읽는 중인 엑셀 미리보기도 — worker 읽기는 status reading일 때만 고쳐 쓰므로 지운 뒤 끝나도 0행).
//   여러 worker가 겹쳐 돌아도 FOR UPDATE SKIP LOCKED로 같은 행을 두 번 잡지 않는다. 판 저장 · 버리기가 잠근 행은 건너뛴다(다음 주기).
// - 지운 미리보기가 쓰던 올린 파일 중 가리키는 곳이 없는 파일만 지운다 — 확인 식 · 권고 잠금 이름은 apps/api/src/dbcat/dbcat-files.ts와 같다(바꾸면 함께).
//   파일 키는 같은 해시 · 같은 달이면 모델 가져오기 · 사전 일괄 · 공통 표준과 같은 키라 그 표들도 본다. 판 저장한 원본(같은 해시)은 남긴다.
import fs from 'node:fs';
import { inArray, lt, sql } from 'drizzle-orm';
import { schema, type Db, type DbTx } from '@neodb/db';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { keyPath } from '../intake/read-model-def.js';

export const DBCAT_PREVIEW_PURGE = 'dbcat.preview_purge';
/** 10분마다 — 만료 뒤 늦어도 10분 안에 사라진다(조회는 만료 시각으로 이미 숨긴다) */
export const DBCAT_PREVIEW_PURGE_CRON = '*/10 * * * *';
const PRV = schema.dbcatPreviews;
const BATCH = 200;

interface StoredFile { name: string; size: number; sha256: string; key: string }
export interface DbcatPurgeResult { previews: number; files: number }

/** 파일 키 권고 잠금 이름(api dbcat-files fileLockName과 같은 글) */
export const fileLockName = (key: string) => `dbcat.file:${key}`;

async function fileReferenced(tx: DbTx, key: string, sha256: string): Promise<boolean> {
  const r = await tx.execute(sql`select (
      exists (select 1 from dbcat.previews p where p.files @> jsonb_build_array(jsonb_build_object('key', ${key}::text)))
      or exists (select 1 from dbcat.snapshots s where s.files @> jsonb_build_array(jsonb_build_object('hash', ${sha256}::text)))
      or exists (select 1 from intake.batches b where b.file_key = ${key})
      or exists (select 1 from intake.dict_batches d where d.file_key = ${key})
      or exists (select 1 from intake.common_batches c where c.file_key = ${key})
    ) as used`);
  return !!(r.rows[0] as { used?: boolean } | undefined)?.used;
}

/** 만료 미리보기 · 참조가 끊긴 파일 정리 — 시각은 주입(시험이 앞당긴다) */
export async function purgeDbcatPreviews(db: Db, filesDir: string, o: { now?: Date; signal?: AbortSignal } = {}): Promise<DbcatPurgeResult> {
  const now = o.now ?? new Date();
  const out: DbcatPurgeResult = { previews: 0, files: 0 };
  while (!o.signal?.aborted) {
    const gone = await db.transaction(async (tx) => {
      const due = await tx.select({ id: PRV.id, files: PRV.files }).from(PRV).where(lt(PRV.expiresAt, now)).orderBy(PRV.expiresAt).limit(BATCH).for('update', { skipLocked: true });
      if (due.length) await tx.delete(PRV).where(inArray(PRV.id, due.map((d) => d.id)));
      return due;
    });
    out.previews += gone.length;
    const files = new Map<string, StoredFile>();
    for (const g of gone) for (const f of g.files as StoredFile[]) files.set(f.key, f);
    for (const f of files.values()) {
      out.files += await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${fileLockName(f.key)}))`);
        if (await fileReferenced(tx, f.key, f.sha256)) return 0;
        await fs.promises.rm(keyPath(filesDir, f.key), { force: true });
        return 1;
      });
    }
    if (gone.length < BATCH) break;
  }
  return out;
}

export function createDbcatPurgeJob(getDeps: () => { db: Db; filesDir: string }): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: DBCAT_PREVIEW_PURGE, timeoutSec: 300, retry: { limit: 2, delaySec: 60, backoff: true }, cron: DBCAT_PREVIEW_PURGE_CRON,
    handler: async (_d, ctx) => { const d = getDeps(); await purgeDbcatPreviews(d.db, d.filesDir, { signal: ctx.signal }); },
  });
}
