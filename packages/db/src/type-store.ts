import { sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { TYPE_LOG_KEEPS_DB, typeLog } from './schema-types.js';

/** 아무것도 바꾸지 않았을 때의 판 — @neodb/domain TYPE_RULE_BASE_VER와 같다(시험이 비교) */
export const TYPE_RULE_BASE_VER_DB = 1;

/** 지금 타입 규칙 판 */
export async function readTypeRuleVer(db: Db | DbTx): Promise<number> {
  const [r] = await db.select({ v: sql<number>`coalesce(max(${typeLog.ver}), ${TYPE_RULE_BASE_VER_DB})::int` }).from(typeLog);
  return r!.v;
}

export type TypeLogInput = Omit<typeof typeLog.$inferInsert, 'id' | 'ver' | 'at'>;
/**
 * 변경 기록 한 줄 — 판을 올리는 동작이면 다음 판으로 적고, 적은 뒤의 판을 돌려준다.
 * 타입 · 매핑을 바꾼 **그 트랜잭션에서** 부른다. 자문 잠금으로 겹친 저장을 차례로 세운다(트리거가 같은 잠금 · 같은 번호를 다시 본다).
 */
export async function appendTypeLog(tx: DbTx, x: TypeLogInput): Promise<number> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('types.rules'))`);
  const ver = (await readTypeRuleVer(tx)) + ((TYPE_LOG_KEEPS_DB as readonly string[]).includes(x.act) ? 0 : 1);
  await tx.insert(typeLog).values({ ...x, ver });
  return ver;
}

/** 다음 요청 번호 TR-<해>-<순번> — 해마다 1부터. 그 트랜잭션이 끝날 때까지 다른 요청은 기다린다 */
export async function nextTypeRequestId(tx: DbTx, year: number): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('types.requests'))`);
  const prefix = `TR-${year}-`;
  const r = await tx.execute<{ n: number }>(sql`select coalesce(max(substr(id, ${prefix.length + 1}::int)::int), 0) + 1 as n from types.type_requests where id like ${`${prefix}%`}`);
  return prefix + String(r.rows[0]!.n).padStart(4, '0');
}
