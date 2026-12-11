import { sql } from 'drizzle-orm';
import type { DbTx } from '@neodb/db';
import type { DictKind, DictRef } from '@neodb/domain';
import { decomposeName, dictLifeOf, type DictRelatedInput, type DictRelItem } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { deletedSql } from './dict-life.js';
import { KIND_TABLE } from './dict.sql.js';

/**
 * 연관 항목 입력 읽기(T-P3-202b · MD-35) — @neodb/rules dictRelated의 입력. 부르는 쪽이 세대와 같은 스냅샷에서 부른다(@neodb/db readRediagInput).
 * apps/worker/src/jobs/dict-rediag.ts가 같은 읽기를 한다(앱끼리 가져올 수 없음) — 같은 결과인지는 worker 통합 시험이 확인한다.
 *   단어 → 구성(word_ids)에 그 단어가 든 용어 · 엔터티 용어, 도메인 → 그 도메인의 용어, 코드 → 같은 도메인의 이름이 ‘코드’로 끝나는 용어(목업 dictionary.html 358줄),
 *   용어 · 엔터티 용어 → 이름을 나눈 조각(모든 상태의 단어로 — 사용 중지 · 삭제 보관도 사유로 보인다) · 용어는 도메인.
 */
type Q = Db | DbTx;
type Row = { id: string; name: string; abbr: string; status: 'active' | 'retired'; deleted: boolean; domain_id: string | null };

async function rowsOf(q: Q, kind: DictKind, where: ReturnType<typeof sql>): Promise<Array<DictRelItem & { domainId: string | null }>> {
  const { table, domainCol } = KIND_TABLE[kind];
  const { rows } = await q.execute<Row>(sql`select t.id, t.name, t.abbr, t.status, ${deletedSql(kind, 't')} as deleted, ${sql.raw(domainCol ? `t.${domainCol}` : 'null::text')} as domain_id
    from ${sql.raw(`dict.${table}`)} t where ${where} order by t.name, t.id`);
  return rows.map((r) => ({ id: r.id, kind, name: r.name, abbr: r.abbr, life: dictLifeOf(r.status, r.deleted), domainId: r.domain_id }));
}

/** 대상이 사전에 없으면 null */
export async function readRelated(q: Q, ref: DictRef): Promise<DictRelatedInput | null> {
  const [item] = await rowsOf(q, ref.kind, sql`t.id = ${ref.id}`);
  if (!item) return null;
  const id = item.id;
  switch (ref.kind) {
    case 'word':
      return { item, terms: [...(await rowsOf(q, 'term', sql`t.word_ids @> array[${id}::text]`)), ...(await rowsOf(q, 'entity-term', sql`t.word_ids @> array[${id}::text]`))] };
    case 'domain':
      return { item, terms: await rowsOf(q, 'term', sql`t.domain_id = ${id}`) };
    case 'code':
      return { item, terms: item.domainId ? await rowsOf(q, 'term', sql`t.domain_id = ${item.domainId} and t.name like '%코드'`) : [] };
    default: {
      // 이름에 들어 있는 단어만 읽으면 나눈 결과가 같다(다른 단어는 조각이 될 수 없다). 같은 이름이 여럿이면 유효한 것이 이긴다
      const words = await rowsOf(q, 'word', sql`position(t.name in ${item.name}::text) > 0`);
      const byName = new Map<string, DictRelItem>();
      for (const w of words) if (byName.get(w.name)?.life !== 'active') byName.set(w.name, w);
      const { parts } = decomposeName(item.name, { dict: [...byName.values()].map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: 1, status: 'active' as const })) });
      const out: DictRelatedInput = { item, parts: parts.map((p) => ({ name: p.w, word: byName.get(p.w) ?? null })) };
      return ref.kind === 'term' && item.domainId ? { ...out, domain: (await rowsOf(q, 'domain', sql`t.id = ${item.domainId}`))[0] ?? null } : out;
    }
  }
}

/** 다시 진단할 이어진 항목 — 이 항목이 바뀌면 연관 목록이 달라지는 항목(@neodb/rules dict-related 머리). 사전에 없으면 빈 목록 */
export async function readLinked(q: Q, ref: DictRef): Promise<DictRef[]> {
  const id = ref.id;
  const text = {
    word: sql`select 'term' as kind, id from dict.terms where word_ids @> array[${id}::text] union all select 'entity-term', id from dict.entity_terms where word_ids @> array[${id}::text]`,
    domain: sql`select 'term' as kind, id from dict.terms where domain_id = ${id} union all select 'code', id from dict.codes where domain_id = ${id}`,
    code: sql`select 'term' as kind, t.id from dict.terms t join dict.codes c on c.domain_id = t.domain_id where c.id = ${id} and t.name like '%코드'`,
    term: sql`select 'word' as kind, u.id from dict.terms t cross join unnest(t.word_ids) u(id) where t.id = ${id} union all select 'domain', domain_id from dict.terms where id = ${id}`,
    'entity-term': sql`select 'word' as kind, u.id from dict.entity_terms t cross join unnest(t.word_ids) u(id) where t.id = ${id}`,
  }[ref.kind];
  return (await q.execute<{ kind: DictKind; id: string }>(text)).rows.map((r) => ({ kind: r.kind, id: r.id }));
}
