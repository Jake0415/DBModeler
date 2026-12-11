// 연관 재진단(T-P3-202b · MD-35) — outbox dict.applied 본문의 rediag(바뀐 항목) → dict.rediag 작업 → 바뀐 항목 + 이어진 항목을 다시 진단해 dict.item_diags에 저장.
// 연관 규칙은 @neodb/rules dictRelated(순수), 입력 · 저장의 세대 보호는 @neodb/db readRediagInput · saveItemDiag와 같은 규칙을 묶음으로(항목마다 트랜잭션을 열면 용어 3만 건에서 너무 느리다). 입력은 apps/api dict/dict-related.sql.ts와 같다
// (앱끼리 가져올 수 없음 — 같은 결과인지 통합 시험이 확인). 멱등: 이미 지금 사전 세대의 결과가 있으면 다시 계산하지 않는다.
import { sql, type SQL } from 'drizzle-orm';
import { readJudgeGens, type Db, type DbTx } from '@neodb/db';
import { parseDictRediagPayload, type DictKind, type DictRef } from '@neodb/domain';
import { decomposeName, dictLifeOf, dictRelated, rediagTargets, type DictRelatedInput, type DictRelItem } from '@neodb/rules';
import type { OutboxHandler } from './outbox.js';
import { defineJob, type JobDefinition, type JobSender } from './registry.js';

export const DICT_REDIAG = 'dict.rediag';
export interface DictRediagData { items: DictRef[] }

type Q = Db | DbTx;
export const refKey = (r: DictRef): string => `${r.kind}|${r.id}`;
/** 종류 → 표 · 도메인 연결 열 · 구성 단어 열 — 순서 = 사전 행 잠금 순서(apps/api apply-recheck KIND_RANK) */
const TABLE: Record<DictKind, { table: string; domainCol: string; wordsCol: string }> = {
  word: { table: 'words', domainCol: 'null::text', wordsCol: 'null::text[]' }, domain: { table: 'domains', domainCol: 'null::text', wordsCol: 'null::text[]' },
  term: { table: 'terms', domainCol: 't.domain_id', wordsCol: 't.word_ids' }, 'entity-term': { table: 'entity_terms', domainCol: 'null::text', wordsCol: 't.word_ids' },
  code: { table: 'codes', domainCol: 't.domain_id', wordsCol: 'null::text[]' },
};
const KINDS = Object.keys(TABLE) as DictKind[];
const arr = (xs: Iterable<string>) => sql`${sql.param([...new Set(xs)])}::text[]`;
const idsOf = (refs: readonly DictRef[], kind: DictKind) => refs.filter((r) => r.kind === kind).map((r) => r.id);

interface Found { rel: DictRelItem; domainId: string | null; wordIds: string[] }
async function rowsOf(q: Q, kind: DictKind, where: SQL): Promise<Found[]> {
  const T = TABLE[kind];
  const { rows } = await q.execute<{ id: string; name: string; abbr: string; status: 'active' | 'retired'; deleted: boolean; domain_id: string | null; word_ids: string[] | null }>(sql`
    select t.id, t.name, t.abbr, t.status, exists (select 1 from appr.doc_items dx where dx.kind = ${kind} and dx.item_id = t.id and dx.op = 'delete' and dx.status = 'applied') as deleted,
      ${sql.raw(T.domainCol)} as domain_id, ${sql.raw(T.wordsCol)} as word_ids from ${sql.raw(`dict.${T.table}`)} t where ${where} order by t.name, t.id`);
  return rows.map((r) => ({ rel: { id: r.id, kind, name: r.name, abbr: r.abbr, life: dictLifeOf(r.status, r.deleted) }, domainId: r.domain_id, wordIds: r.word_ids ?? [] }));
}
/** 열쇠 → 항목 목록 */
function group(rows: readonly Found[], keysOf: (r: Found) => Iterable<string>): Map<string, DictRelItem[]> {
  const out = new Map<string, DictRelItem[]>();
  for (const r of rows) for (const k of new Set(keysOf(r))) { const l = out.get(k); if (l) l.push(r.rel); else out.set(k, [r.rel]); }
  return out;
}
/** 이름에 들어 있는 모든 글자 묶음 — 사전 단어와 견줄 후보 */
function* spans(name: string): Iterable<string> {
  for (let i = 0; i < name.length; i++) for (let j = i + 1; j <= name.length; j++) yield name.slice(i, j);
}

/** 여러 항목의 연관 입력 — 종류별 집합 쿼리(쿼리 수가 항목 수와 상관없다). 사전에 없는 항목은 맵에 없다. 열쇠 = refKey */
export async function readRelatedMany(q: Q, refs: readonly DictRef[]): Promise<Map<string, DictRelatedInput>> {
  const items: Found[] = [];
  for (const kind of KINDS) { const ids = idsOf(refs, kind); if (ids.length) items.push(...(await rowsOf(q, kind, sql`t.id = any(${arr(ids)})`))); }
  const of = (...kinds: DictKind[]) => items.filter((x) => kinds.includes(x.rel.kind));
  const out = new Map<string, DictRelatedInput>();
  const set = (x: Found, more: Omit<DictRelatedInput, 'item'>) => out.set(refKey(x.rel), { item: x.rel, ...more });

  const words = of('word');
  if (words.length) {
    const has = sql`t.word_ids && ${arr(words.map((x) => x.rel.id))}`;
    const terms = group(await rowsOf(q, 'term', has), (r) => r.wordIds), ents = group(await rowsOf(q, 'entity-term', has), (r) => r.wordIds);
    for (const x of words) set(x, { terms: [...(terms.get(x.rel.id) ?? []), ...(ents.get(x.rel.id) ?? [])] });
  }
  const domains = of('domain');
  if (domains.length) {
    const terms = group(await rowsOf(q, 'term', sql`t.domain_id = any(${arr(domains.map((x) => x.rel.id))})`), (r) => [r.domainId!]);
    for (const x of domains) set(x, { terms: terms.get(x.rel.id) ?? [] });
  }
  const codes = of('code');
  if (codes.length) {
    const terms = group(await rowsOf(q, 'term', sql`t.domain_id = any(${arr(codes.flatMap((x) => x.domainId ?? []))}) and t.name like '%코드'`), (r) => [r.domainId!]);
    for (const x of codes) set(x, { terms: (x.domainId && terms.get(x.domainId)) || [] });
  }
  const terms = of('term', 'entity-term');
  if (terms.length) {
    // 이름에 들어 있는 단어만 읽어 나누면 사전 전체로 나눈 것과 같다. 같은 이름이 여럿이면 유효한 것이 이긴다. (name || '')는 조각(trgm) 색인을 조각 수만큼 훑지 않고 해시로 한 번에 견주게 한다
    const byName = new Map<string, DictRelItem>();
    for (const w of await rowsOf(q, 'word', sql`(t.name || '') in (select unnest(${arr(terms.flatMap((x) => [...spans(x.rel.name)]))}))`)) if (byName.get(w.rel.name)?.life !== 'active') byName.set(w.rel.name, w.rel);
    const doms = new Map((await rowsOf(q, 'domain', sql`t.id = any(${arr(terms.flatMap((x) => x.domainId ?? []))})`)).map((d) => [d.rel.id, d.rel]));
    for (const x of terms) {
      const mine = [...new Set(spans(x.rel.name))].flatMap((s) => byName.get(s) ?? []);
      const { parts } = decomposeName(x.rel.name, { dict: mine.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: 1, status: 'active' as const })) });
      set(x, { parts: parts.map((p) => ({ name: p.w, word: byName.get(p.w) ?? null })), ...(x.rel.kind === 'term' && x.domainId ? { domain: doms.get(x.domainId) ?? null } : {}) });
    }
  }
  return out;
}

/** 이어진 항목 — 이 항목들이 바뀌면 연관 목록이 달라지는 항목(겹침 없이). 사전에 없는 항목은 이어진 것이 없다 */
export async function readLinked(q: Q, refs: readonly DictRef[]): Promise<DictRef[]> {
  const text: Record<DictKind, (ids: SQL) => SQL> = {
    word: (ids) => sql`select 'term' as kind, id from dict.terms where word_ids && ${ids} union select 'entity-term', id from dict.entity_terms where word_ids && ${ids}`,
    domain: (ids) => sql`select 'term' as kind, id from dict.terms where domain_id = any(${ids}) union select 'code', id from dict.codes where domain_id = any(${ids})`,
    code: (ids) => sql`select distinct 'term' as kind, t.id from dict.terms t join dict.codes c on c.domain_id = t.domain_id where c.id = any(${ids}) and t.name like '%코드'`,
    term: (ids) => sql`select 'word' as kind, u.id from dict.terms t cross join unnest(t.word_ids) u(id) where t.id = any(${ids}) union select 'domain', domain_id from dict.terms where id = any(${ids})`,
    'entity-term': (ids) => sql`select distinct 'word' as kind, u.id from dict.entity_terms t cross join unnest(t.word_ids) u(id) where t.id = any(${ids})`,
  };
  const out = new Map<string, DictRef>();
  for (const kind of KINDS) {
    const ids = idsOf(refs, kind);
    if (!ids.length) continue;
    for (const r of (await q.execute<{ kind: DictKind; id: string }>(text[kind](arr(ids)))).rows) out.set(refKey(r), { kind: r.kind, id: r.id });
  }
  return [...out.values()];
}

/** 한 번에 진단하는 항목 수 — 읽기 · 저장 트랜잭션 하나씩 */
export const REDIAG_BATCH = 500;
/** 계산하는 사이 사전 세대가 바뀌면 다시 읽는 횟수 — 넘으면 넘어간다(그 뒤의 반영이 자기 작업을 만든다 · 화면은 낡은 결과를 쓰지 않고 새로 계산한다) */
const TRIES = 3;

export interface RediagDeps { db: Db; signal?: AbortSignal; /** 시험 갈고리 — 묶음 저장 바로 앞 */ beforeSave?: (refs: readonly DictRef[]) => Promise<void> }
type Diag = { ref: DictRef; total: number; bad: number; rows: unknown[] };

/** 세대와 입력을 같은 스냅샷에서 읽는다(@neodb/db readRediagInput과 같은 규칙 — 묶음). 이미 지금 세대의 결과가 있는 항목은 뺀다 */
async function readBatch(db: Db, refs: readonly DictRef[]): Promise<{ dictGen: number; diags: Diag[] }> {
  return db.transaction(async (tx) => {
    const dictGen = (await readJudgeGens(tx)).dict;
    const done = new Set((await tx.execute<{ kind: DictKind; id: string }>(sql`select d.kind, d.item_id as id from dict.item_diags d
      join unnest(${sql.param(refs.map((r) => r.kind))}::text[], ${sql.param(refs.map((r) => r.id))}::text[]) x(kind, id) on x.kind = d.kind and x.id = d.item_id where d.dict_gen = ${dictGen}`)).rows.map(refKey));
    const inputs = await readRelatedMany(tx, refs.filter((r) => !done.has(refKey(r))));
    return { dictGen, diags: [...inputs.values()].map((x): Diag => { const r = dictRelated(x); return { ref: { kind: x.item.kind, id: x.item.id }, total: r.total, bad: r.bad, rows: r.items }; }) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

/**
 * 묶음 저장 — @neodb/db saveItemDiag와 같은 규칙: 사전 행 FOR KEY SHARE(종류 · id 순 — 사전 반영과 같은 순서) → 세대(judge_gens_share) → 쓰기.
 * 세대가 계산한 때와 다르면 아무것도 쓰지 않고 null(부르는 쪽이 다시 읽는다). 그사이 사전에서 지워진 항목은 빼고 쓴다. 돌려주는 값 = 저장한 수.
 */
async function saveBatch(db: Db, dictGen: number, diags: readonly Diag[]): Promise<number | null> {
  return db.transaction(async (tx) => {
    const alive = new Set<string>();
    for (const kind of KINDS) {
      const ids = idsOf(diags.map((d) => d.ref), kind);
      if (ids.length) for (const r of (await tx.execute<{ id: string }>(sql`select id from ${sql.raw(`dict.${TABLE[kind].table}`)} where id = any(${arr(ids)}) order by id for key share`)).rows) alive.add(refKey({ kind, id: r.id }));
    }
    const [g] = (await tx.execute<{ gen: string }>(sql`select gen from model.judge_gens_share() where kind = 'dict'`)).rows;
    if (Number(g?.gen) !== dictGen) return null;
    const rows = diags.filter((d) => alive.has(refKey(d.ref))).map((d) => ({ kind: d.ref.kind, item_id: d.ref.id, total: d.total, bad: d.bad, rows: d.rows }));
    if (rows.length) {
      await tx.execute(sql`insert into dict.item_diags (kind, item_id, dict_gen, total, bad, rows)
        select x.kind, x.item_id, ${dictGen}, x.total, x.bad, x.rows from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) x(kind text, item_id text, total int, bad int, rows jsonb) order by x.kind, x.item_id
        on conflict (kind, item_id) do update set dict_gen = excluded.dict_gen, total = excluded.total, bad = excluded.bad, rows = excluded.rows, at = now()`);
    }
    return rows.length;
  });
}

/** 바뀐 항목 + 이어진 항목 다시 진단(REDIAG_BATCH개씩) — saved = 새로 저장, skipped = 이미 최신 · 사전에 없음 · 계속 바뀜 */
export async function runDictRediag(d: RediagDeps, items: readonly DictRef[]): Promise<{ saved: number; skipped: number }> {
  const targets = rediagTargets(items, await readLinked(d.db, items));
  let saved = 0;
  for (let i = 0; i < targets.length; i += REDIAG_BATCH) {
    const refs = targets.slice(i, i + REDIAG_BATCH);
    for (let n = 0; n < TRIES; n++) {
      d.signal?.throwIfAborted();
      const got = await readBatch(d.db, refs);
      if (!got.diags.length) break;
      await d.beforeSave?.(refs);
      const k = await saveBatch(d.db, got.dictGen, got.diags);
      if (k !== null) { saved += k; break; }
    }
  }
  return { saved, skipped: targets.length - saved };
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
