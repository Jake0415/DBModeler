// DB 카탈로그 미리보기 주기 정리(T-P5-203 수정 1 · 2 — TP5203-05 · 11) — 계약 ‘미리보기는 1시간 뒤 사라진다’.
// - 만료(expires_at 지남)된 미리보기 행을 지운다(읽는 중인 엑셀 미리보기도 — worker 읽기는 status reading일 때만 고쳐 쓰므로 지운 뒤 끝나도 0행).
//   여러 worker가 겹쳐 돌아도 FOR UPDATE SKIP LOCKED로 같은 행을 두 번 잡지 않는다. 판 저장 · 버리기가 잠근 행은 건너뛴다(다음 주기).
// - 버렸지만 파일 삭제가 실패해 ‘버림’ 표시(error_code PREVIEW_DISCARDED)만 남은 행도 만료 전이어도 정리한다.
// - 미리보기마다 저장점 하나에서 행 삭제 · 확인 · 파일 삭제를 한다: 파일 삭제가 실패하면 저장점을 되돌려 행(파일 키)을 남기고 다음 주기에 다시 찾는다(TP5203-05).
// - dbcat/ 키(dbcat 전용 — TP5203-11)만 지운다. 모델 가져오기 · 사전 일괄 · 공통 표준(uploads/)의 파일은 건드리지 않는다.
//   확인 식 · 권고 잠금 이름 · 키 규칙은 apps/api/src/dbcat/dbcat-files.ts와 같다(바꾸면 함께). 판 저장한 원본(같은 해시)은 남긴다.
import fs from 'node:fs';
import { and, eq, lt, notInArray, or, sql } from 'drizzle-orm';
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
/** 버렸지만 파일을 아직 못 지운 미리보기 표시(api dbcat-files PREVIEW_DISCARDED와 같은 글) — 만료 전이어도 정리한다 */
export const PREVIEW_DISCARDED = 'DBCAT_PREVIEW_DISCARDED';
/** dbcat 전용 키 접두(api dbcat-files DBCAT_KEY_PREFIX와 같은 글) */
export const DBCAT_KEY_PREFIX = 'dbcat/';
class FileKeyBusy extends Error {}

async function fileReferenced(tx: DbTx, key: string, sha256: string): Promise<boolean> {
  const r = await tx.execute(sql`select (
      exists (select 1 from dbcat.previews p where p.files @> jsonb_build_array(jsonb_build_object('key', ${key}::text)))
      or exists (select 1 from dbcat.snapshots s where s.files @> jsonb_build_array(jsonb_build_object('hash', ${sha256}::text)))
    ) as used`);
  return !!(r.rows[0] as { used?: boolean } | undefined)?.used;
}

/** 미리보기 행 삭제 + 가리키는 곳이 없어진 dbcat 파일 삭제(api dbcat-files dropPreviewFiles와 같은 순서) — 파일 삭제 실패는 던진다 */
async function dropPreviewFiles(tx: DbTx, root: string, previewId: string, files: readonly StoredFile[]): Promise<number> {
  const own = [...new Map(files.filter((f) => f.key.startsWith(DBCAT_KEY_PREFIX)).map((f) => [f.key, f])).values()];
  for (const k of own.map((f) => f.key).sort()) {
    const lock = await tx.execute(sql`select pg_try_advisory_xact_lock(hashtext(${fileLockName(k)})) as acquired`);
    // 앞 행의 잠금을 쥔 배치가 업로드를 기다리지 않게 한다. 저장점을 되돌리면 이 행에서 먼저 잡은 키도 풀린다.
    if (lock.rows[0]?.acquired !== true) throw new FileKeyBusy();
  }
  await tx.delete(PRV).where(eq(PRV.id, previewId));
  let n = 0;
  for (const f of own) {
    if (await fileReferenced(tx, f.key, f.sha256)) continue;
    await fs.promises.rm(keyPath(root, f.key), { force: true });
    n++;
  }
  return n;
}

/** 만료 미리보기 · 참조가 끊긴 파일 정리 — 잠금 경합이나 파일 삭제 실패로 미룬 행은 다음 주기에 다시 잡는다 */
export async function purgeDbcatPreviews(
  db: Db, filesDir: string, o: { now?: Date; signal?: AbortSignal; log?: { warn(m: string, f?: Record<string, unknown>): void } } = {},
): Promise<DbcatPurgeResult> {
  const now = o.now ?? new Date();
  const out: DbcatPurgeResult = { previews: 0, files: 0 };
  const deferred: string[] = [];
  while (!o.signal?.aborted) {
    const seen = await db.transaction(async (tx) => {
      const due = await tx.select({ id: PRV.id, files: PRV.files }).from(PRV)
        .where(and(or(lt(PRV.expiresAt, now), eq(PRV.errorCode, PREVIEW_DISCARDED)), deferred.length ? notInArray(PRV.id, deferred) : undefined))
        .orderBy(PRV.expiresAt).limit(BATCH).for('update', { skipLocked: true });
      for (const d of due) {
        try {
          out.files += await tx.transaction((sp) => dropPreviewFiles(sp, filesDir, d.id, d.files as StoredFile[]));
          out.previews++;
        } catch (e) {
          deferred.push(d.id);
          if (!(e instanceof FileKeyBusy)) {
            o.log?.warn('dbcat 미리보기 파일을 지우지 못해 다음 정리로 미룹니다', { previewId: d.id, err: String((e as Error)?.message ?? e) });
          }
        }
      }
      return due.length;
    });
    if (seen < BATCH) break;
  }
  return out;
}

export function createDbcatPurgeJob(getDeps: () => { db: Db; filesDir: string }): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: DBCAT_PREVIEW_PURGE, timeoutSec: 300, retry: { limit: 2, delaySec: 60, backoff: true }, cron: DBCAT_PREVIEW_PURGE_CRON,
    handler: async (_d, ctx) => { const d = getDeps(); await purgeDbcatPreviews(d.db, d.filesDir, { signal: ctx.signal }); },
  });
}
