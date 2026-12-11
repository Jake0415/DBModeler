// 연관 재진단(T-P3-202b · MD-35) — outbox dict.applied 본문의 rediag(바뀐 항목) → dict.rediag 작업 → 바뀐 항목 + 이어진 항목을 다시 진단해 dict.item_diags에 저장.
// 연관 규칙은 @neodb/rules dictRelated(순수), 입력 · 저장의 세대 보호는 @neodb/db readRediagInput · saveItemDiag. 입력 읽기 SQL은 apps/api dict/dict-related.sql.ts와 같다
// (앱끼리 가져올 수 없음 — 같은 결과인지 통합 시험이 확인). 멱등: 이미 지금 사전 세대의 결과가 있으면 다시 계산하지 않는다.
import { sql, type SQL } from 'drizzle-orm';
import { readItemDiag, readJudgeGens, readRediagInput, saveItemDiag, type Db, type DbTx } from '@neodb/db';
import { parseDictRediagPayload, type DictKind, type DictRef } from '@neodb/domain';
import { decomposeName, dictLifeOf, dictRelated, rediagTargets, type DictRelatedInput, type DictRelItem } from '@neodb/rules';
import type { OutboxHandler } from './outbox.js';
import { defineJob, type JobDefinition, type JobSender } from './registry.js';

export const DICT_REDIAG = 'dict.rediag';
export interface DictRediagData { items: DictRef[] }

type Q = Db | DbTx;
/** 종류 → 표 · 도메인 연결 열 */
const TABLE: Record<DictKind, { table: string; domainCol: string }> = {
  word: { table: 'words', domainCol: 'null::text' }, domain: { table: 'domains', domainCol: 'null::text' }, term: { table: 'terms', domainCol: 't.domain_id' },
  'entity-term': { table: 'entity_terms', domainCol: 'null::text' }, code: { table: 'codes', domainCol: 't.domain_id' },
};

async function rowsOf(q: Q, kind: DictKind, where: SQL): Promise<Array<DictRelItem & { domainId: string | null }>> {
  const { rows } = await q.execute<{ id: string; name: string; abbr: string; status: 'active' | 'retired'; deleted: boolean; domain_id: string | null }>(sql`
    select t.id, t.name, t.abbr, t.status, exists (select 1 from appr.doc_items dx where dx.kind = ${kind} and dx.item_id = t.id and dx.op = 'delete' and dx.status = 'applied') as deleted,
      ${sql.raw(TABLE[kind].domainCol)} as domain_id from ${sql.raw(`dict.${TABLE[kind].table}`)} t where ${where} order by t.name, t.id`);
  return rows.map((r) => ({ id: r.id, kind, name: r.name, abbr: r.abbr, life: dictLifeOf(r.status, r.deleted), domainId: r.domain_id }));
}

/** 연관 입력 — 대상이 사전에 없으면 null */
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
      // 이름에 들어 있는 단어만 읽으면 나눈 결과가 같다. 같은 이름이 여럿이면 유효한 것이 이긴다
      const byName = new Map<string, DictRelItem>();
      for (const w of await rowsOf(q, 'word', sql`position(t.name in ${item.name}::text) > 0`)) if (byName.get(w.name)?.life !== 'active') byName.set(w.name, w);
      const { parts } = decomposeName(item.name, { dict: [...byName.values()].map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: 1, status: 'active' as const })) });
      const out: DictRelatedInput = { item, parts: parts.map((p) => ({ name: p.w, word: byName.get(p.w) ?? null })) };
      return ref.kind === 'term' && item.domainId ? { ...out, domain: (await rowsOf(q, 'domain', sql`t.id = ${item.domainId}`))[0] ?? null } : out;
    }
  }
}

/** 이어진 항목 — 이 항목이 바뀌면 연관 목록이 달라지는 항목. 사전에 없으면 빈 목록 */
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

/** 계산하는 사이 사전 세대가 바뀌면 다시 읽는 횟수 — 넘으면 넘어간다(그 뒤의 반영이 자기 작업을 만든다 · 화면은 낡은 결과를 쓰지 않고 새로 계산한다) */
const TRIES = 3;

export interface RediagDeps { db: Db; signal?: AbortSignal; /** 시험 갈고리 — 저장 바로 앞 */ beforeSave?: (ref: DictRef) => Promise<void> }

async function rediagOne(d: RediagDeps, ref: DictRef): Promise<boolean> {
  const [old, gens] = await Promise.all([readItemDiag(d.db, ref.kind, ref.id), readJudgeGens(d.db)]);
  if (old && old.dictGen === gens.dict) return false;
  for (let i = 0; i < TRIES; i++) {
    const got = await readRediagInput(d.db, { kind: ref.kind, itemId: ref.id }, (tx) => readRelated(tx, ref));
    if (!got?.input) return false;
    const r = dictRelated(got.input);
    await d.beforeSave?.(ref);
    if (await saveItemDiag(d.db, { kind: ref.kind, itemId: ref.id, dictGen: got.dictGen, total: r.total, bad: r.bad, rows: r.items.map((x) => ({ ...x })) })) return true;
  }
  return false;
}

/** 바뀐 항목 + 이어진 항목 다시 진단 — saved = 새로 저장, skipped = 이미 최신 · 사전에 없음 · 계속 바뀜 */
export async function runDictRediag(d: RediagDeps, items: readonly DictRef[]): Promise<{ saved: number; skipped: number }> {
  const linked: DictRef[] = [];
  for (const x of items) linked.push(...(await readLinked(d.db, x)));
  const out = { saved: 0, skipped: 0 };
  for (const ref of rediagTargets(items, linked)) {
    d.signal?.throwIfAborted();
    out[(await rediagOne(d, ref)) ? 'saved' : 'skipped'] += 1;
  }
  return out;
}

export function createDictRediagJob(getDeps: () => RediagDeps): JobDefinition<DictRediagData> {
  return defineJob<DictRediagData>({
    name: DICT_REDIAG,
    timeoutSec: 1800,
    retry: { limit: 2, delaySec: 30, backoff: true },
    handler: async (data, ctx) => {
      await runDictRediag({ ...getDeps(), signal: ctx.signal }, data.items);
    },
  });
}

/** outbox dict.applied 처리기 — 본문의 rediag로 작업을 만든다(멱등 — 같은 작업이 두 번 돌아도 결과는 같다) */
export function createDictRediagHandler(getSender: () => Pick<JobSender, 'send'>): OutboxHandler {
  return async (e) => {
    const items = parseDictRediagPayload(e.payload);
    if (!items) throw new Error(`dict.applied 본문의 rediag 모양이 틀립니다(${e.bizKey})`);
    if (items.length) await getSender().send(DICT_REDIAG, { items } satisfies DictRediagData, {});
  };
}
