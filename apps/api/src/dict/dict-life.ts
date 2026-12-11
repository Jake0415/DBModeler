import { sql, type SQL } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { DictKind, DictLife } from '@neodb/domain';
import { dictLifeOf } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { KIND_TABLE } from './dict.sql.js';

/**
 * 사전 행의 생애(T-P3-202b · MD-24) — 삭제 보관 = 폐기 행 + 반영된 삭제 항목(@neodb/rules dictLifeOf, 011 연결 끊김과 같은 원천). 저장하지 않는다.
 */
type Q = Db | DbTx;

/** 여러 항목의 생애 — 사전에 없는 id는 맵에 없다. 키 = `${kind}:${id}` */
export async function loadLives(q: Q, items: ReadonlyArray<{ kind: DictKind; id: string }>): Promise<Map<string, DictLife>> {
  const out = new Map<string, DictLife>();
  for (const kind of new Set(items.map((x) => x.kind))) {
    const ids = items.filter((x) => x.kind === kind).map((x) => x.id);
    const { rows } = await q.execute<{ id: string; status: 'active' | 'retired'; deleted: boolean }>(sql`
      select t.id, t.status, ${deletedSql(kind, 't')} as deleted from ${sql.raw(`dict.${KIND_TABLE[kind].table}`)} t where t.id = any(${sql.param(ids)}::text[])`);
    for (const r of rows) out.set(`${kind}:${r.id}`, dictLifeOf(r.status, r.deleted));
  }
  return out;
}

/** 표 별칭 t의 행에 반영된 삭제 항목이 있는가 */
export const deletedSql = (kind: DictKind, t: string): SQL =>
  sql`exists (select 1 from appr.doc_items dx where dx.kind = ${kind} and dx.item_id = ${sql.raw(`${t}.id`)} and dx.op = 'delete' and dx.status = 'applied')`;

/** 삭제가 반영된 문서(가장 최근) — 근거 결재 */
export async function deleteDocOf(q: Q, kind: DictKind, id: string): Promise<string | null> {
  const { rows } = await q.execute<{ doc_id: string }>(sql`
    select i.doc_id from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where i.kind = ${kind} and i.item_id = ${id} and i.op = 'delete' and i.status = 'applied' order by d.done_at desc nulls last, i.doc_id desc limit 1`);
  return rows[0]?.doc_id ?? null;
}
