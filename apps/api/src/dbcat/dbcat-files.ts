/**
 * dbcat 올린 파일 정리 · CSV 상한 읽기(T-P5-203 수정 1 — TP5203-04 · 05).
 * - 파일 키(uploads/YYYY/MM/<sha256>.<ext>)는 같은 해시 · 같은 달이면 모델 가져오기 · 사전 일괄 · 공통 표준 올리기와 함께 쓴다.
 *   그래서 지우기 전에 그 키(· 판은 해시)를 가리키는 곳이 하나도 없는지 본다. 판 저장한 원본(같은 해시)은 지우지 않는다(근거 보관).
 * - 같은 키를 올리는 요청과 겹치지 않게 키마다 권고 잠금(pg_advisory_xact_lock — FILE_LOCK 이름)을 잡고 확인 · 지움을 한 트랜잭션에서 한다.
 *   worker 주기 정리(apps/worker/src/dbcat/purge.ts)도 같은 잠금 이름 · 같은 확인 식을 쓴다(앱끼리 코드 공유가 없어 두 벌 — 바꾸면 함께).
 */
import fs from 'node:fs';
import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import { dbcatDecode } from '@neodb/domain';
import type { Db } from '../common/db.provider.js';
import { keyPath } from '../model-imports/access.js';

export interface DbcatStoredFile { name: string; size: number; sha256: string; key: string }

/** 파일 키 권고 잠금 이름(worker purge.ts와 같은 글) */
export const fileLockName = (key: string) => `dbcat.file:${key}`;

/** 키마다 권고 잠금(교착이 없게 정렬 순서로) — 트랜잭션이 끝나면 풀린다 */
export async function lockFileKeys(tx: DbTx, keys: readonly string[]): Promise<void> {
  for (const k of [...new Set(keys)].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${fileLockName(k)}))`);
}

/** 그 키 · 해시를 아직 가리키는 곳이 있나(미리보기 · 판 · 모델 가져오기 · 사전 일괄 · 공통 표준) */
export async function fileReferenced(tx: DbTx, key: string, sha256: string): Promise<boolean> {
  const r = await tx.execute(sql`select (
      exists (select 1 from dbcat.previews p where p.files @> jsonb_build_array(jsonb_build_object('key', ${key}::text)))
      or exists (select 1 from dbcat.snapshots s where s.files @> jsonb_build_array(jsonb_build_object('hash', ${sha256}::text)))
      or exists (select 1 from intake.batches b where b.file_key = ${key})
      or exists (select 1 from intake.dict_batches d where d.file_key = ${key})
      or exists (select 1 from intake.common_batches c where c.file_key = ${key})
    ) as used`);
  return !!(r.rows[0] as { used?: boolean } | undefined)?.used;
}

/** 가리키는 곳이 없는 파일만 지운다 — 지운 파일 수. 실패는 다음 주기 정리에 맡긴다(던지지 않음) */
export async function removeUnreferencedFiles(db: Db, root: string, files: readonly DbcatStoredFile[]): Promise<number> {
  let n = 0;
  const seen = new Set<string>();
  for (const f of files) {
    if (seen.has(f.key)) continue;
    seen.add(f.key);
    try {
      n += await db.transaction(async (tx) => {
        await lockFileKeys(tx, [f.key]);
        if (await fileReferenced(tx, f.key, f.sha256)) return 0;
        await fs.promises.rm(keyPath(root, f.key), { force: true });
        return 1;
      });
    } catch { /* 다음 주기 정리 */ }
  }
  return n;
}

/**
 * CSV 파일 하나 읽기(임시 파일 → 엄격 UTF-8 → CP949) — 원본 데이터 행을 읽으면서 센다(TP5203-04).
 * 머리 + rowsMax + 1행까지만 메모리에 모으고, 그 뒤는 세기만 한다(따옴표 안 줄바꿈은 행이 아니다 · 빈 줄은 세지 않음 — judgeFiles와 같은 셈).
 * 넘으면 over = 실제 데이터 행 수 → judgeFiles가 ‘데이터 행이 상한을 넘습니다 — n행’으로 막는다.
 * 바이트로 세도 되는 까닭: UTF-8 · CP949 모두 `"`(0x22) · 줄바꿈(0x0A)은 한 바이트이고 다른 글자의 일부로 나오지 않는다.
 */
export async function readCsvBounded(file: string, rowsMax: number): Promise<{ text: string; over?: number } | { err: string }> {
  const keep: Buffer[] = [];
  let full = true;
  let n = -1; // 첫 행(머리)을 세면 0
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
