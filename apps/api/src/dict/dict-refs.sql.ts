import { sql } from 'drizzle-orm';
import { readJudgeGens, type DbTx } from '@neodb/db';
import { JUDGE_RULES_VER, attrCodeIdOf, judgeIdKey, judgeNameKey, type DictKind } from '@neodb/domain';
import { judgeRefs, stdJudge, type DictRefCounts, type ModelCheckModel } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { checkModelOf, loadStdJudgeInput } from '../model-versions/model-check.ctx.js';
import { alignTerms, loadWorkModel } from '../std-align/context.js';
import { loadCheckPolicy } from '../rules-policy/policy-read.js';
import { deletedSql } from './dict-life.js';

/**
 * 영구 삭제의 남은 참조(T-P3-202b · MD-24 · FB-4) — 사전 안 참조 + 모든 시스템의 최신 작업 모델(열람 범위와 상관없이 수만). 부르는 쪽이 사전 업무 잠금을 잡은 뒤 부른다.
 */
type Q = Db | DbTx;
type Rows = { rows: Array<Record<string, unknown>> };
const rowsOf = async <T>(p: Promise<unknown>): Promise<T[]> => ((await p) as Rows).rows as T[];

/** 사전 안 참조 — 삭제 보관 항목은 archived로 따로 센다(외래 키가 남아 먼저 영구 삭제해야 한다). 단어 → 용어 · 분류어로 쓰는 도메인, 도메인 → 용어 · 코드, 코드 → 용어 */
async function dictRefs(q: Q, kind: DictKind, id: string, name: string): Promise<Omit<DictRefCounts, 'models'>> {
  const out = { terms: 0, domains: 0, codes: 0, archived: 0 };
  const add = async (k: DictKind, key: 'terms' | 'domains' | 'codes', table: string, where: ReturnType<typeof sql>) => {
    const [r] = await rowsOf<{ live: number; arch: number }>(q.execute(sql`select count(*) filter (where not x.a)::int as live, count(*) filter (where x.a)::int as arch
      from (select t.status = 'retired' and ${deletedSql(k, 't')} as a from ${sql.raw(`dict.${table}`)} t where ${where}) x`));
    out[key] += r!.live;
    out.archived += r!.arch;
  };
  if (kind === 'word') {
    await add('term', 'terms', 'terms', sql`t.word_ids @> array[${id}::text]`);
    await add('entity-term', 'terms', 'entity_terms', sql`t.word_ids @> array[${id}::text]`);
    await add('domain', 'domains', 'domains', sql`t.class_id in (select c.id from dict.domain_classes c where c.name = ${name})`);
  } else if (kind === 'domain') {
    await add('term', 'terms', 'terms', sql`t.domain_id = ${id}`);
    await add('code', 'codes', 'codes', sql`t.domain_id = ${id}`);
  } else if (kind === 'code') await add('term', 'terms', 'terms', sql`t.code_id = ${id}`);
  return out;
}

interface Latest { area_id: string; ver: number; state: 'edit' | 'review' | 'confirmed'; body: Record<string, unknown> | null; fresh: boolean }

/** 지운 영역을 뺀 영역마다 가장 새 버전 — fresh = 판정 투영이 지금 원본 · 사전 세대로 지어졌다(그대로 세도 원본과 같다) */
async function latestVersions(q: Q): Promise<Latest[]> {
  const g = await readJudgeGens(q);
  return rowsOf<Latest>(q.execute(sql`
    select v.area_id, v.ver, v.state, case when v.state = 'edit' then null else s.body end as body,
      coalesce(h.state = 'fresh' and h.rules_ver = ${JUDGE_RULES_VER} and h.dict_gen = ${g.dict} and h.type_gen = ${g.type} and h.policy_gen = ${g.policy}
        and case when v.state = 'edit' then h.src_kind = 'work' and h.src_seq = greatest(
            coalesce((select max(u.seq) from model.ydoc_updates u where u.area_id = v.area_id and u.ver = v.ver), 0),
            coalesce((select max(c.seq) from model.ydoc_checkpoints c where c.area_id = v.area_id and c.ver = v.ver), 0))
          else h.src_kind = 'snap' and h.snap_hash = s.hash end, false) as fresh
    from (select distinct on (mv.area_id) mv.* from model.model_versions mv join catalog.areas a on a.id = mv.area_id and a.deleted_at is null order by mv.area_id, mv.ver desc) v
      left join model.snapshots s on s.id = v.snapshot_id
      left join model.judge_heads h on h.area_id = v.area_id and h.ver = v.ver`));
}

/** 모델 하나에서 이 항목을 쓰는 속성 · 엔터티 수 — 판정 짓기(worker judge.build)와 같은 계산(원본 → stdJudge → judgeRefs) */
async function refsInModel(q: Q, model: ModelCheckModel, kind: 'word' | 'domain' | 'code', key: string): Promise<number> {
  const { dict, docs } = await loadStdJudgeInput(q, model);
  const live = model.entities.filter((e) => e.del == null && !e.ref);
  const names = [...live.map((e) => e.name), ...live.flatMap((e) => e.attrs.filter((a) => a.del == null).map((a) => a.name))];
  const ids = [...Object.values(model.extra?.attrs ?? {}), ...Object.values(model.extra?.entities ?? {})].flatMap((x) => (x?.term ? [x.term] : []));
  const refs = judgeRefs(stdJudge(model, dict, { policy: await loadCheckPolicy(q), docs }), model, dict, await alignTerms(q, names, ids));
  const items = new Set(refs.filter((r) => r.refKind === kind && r.refKey === key).map((r) => r.itemId));
  // 속성에 직접 연결한 코드 그룹(T-P3-902 — worker judge.build와 같은 역참조)
  if (kind === 'code') for (const e of live) for (const a of e.attrs) if (a.del == null && key === judgeIdKey(attrCodeIdOf(a) ?? '')) items.add(a.id);
  return items.size;
}

/** 모든 시스템의 최신 작업 모델에서 쓰는 곳 수 — 투영이 최신이면 투영에서, 아니면 원본에서 다시 계산한다 */
async function modelRefs(q: Q, kind: 'word' | 'domain' | 'code', id: string): Promise<number> {
  const key = judgeIdKey(id);
  let n = 0;
  for (const v of await latestVersions(q)) {
    if (v.fresh) {
      const [r] = await rowsOf<{ n: number }>(q.execute(sql`select count(distinct r.item_id)::int as n from model.judge_refs r where r.area_id = ${v.area_id} and r.ver = ${v.ver} and r.ref_kind = ${kind} and r.ref_key = ${key}`));
      n += r!.n;
    } else if (v.state === 'edit' || v.body) {
      const model = v.state === 'edit' ? (await loadWorkModel(q, v.area_id, v.ver)).model : checkModelOf(v.body);
      if (model.entities.length) n += await refsInModel(q, model, kind, key);
    }
  }
  return n;
}

/** 남은 참조 수 — 용어 · 엔터티 용어는 막지 않으므로 세지 않는다(모두 0) */
export async function countRefs(q: Q, kind: DictKind, id: string, name: string): Promise<DictRefCounts> {
  if (kind === 'term' || kind === 'entity-term') return { models: 0, terms: 0, domains: 0, codes: 0, archived: 0 };
  return { models: await modelRefs(q, kind, id), ...(await dictRefs(q, kind, id, name)) };
}

/** 용어 · 엔터티 용어가 아직 쓰이는 수(BH-dictionary-217 경고 글 — 막지 않는다): 작업본 = 곳 · 결재 중 · 확정본 = 버전. 안내용이라 판정 투영에서 */
export async function termImpact(q: Q, kind: 'term' | 'entity-term', id: string, name: string): Promise<{ work: number; review: number; confirmed: number }> {
  const [r] = await rowsOf<{ work: number; review: number; confirmed: number }>(q.execute(sql`
    select count(distinct (x.area_id, x.ver, x.item_id)) filter (where v.state = 'edit')::int as work,
      count(distinct (x.area_id, x.ver)) filter (where v.state = 'review')::int as review, count(distinct (x.area_id, x.ver)) filter (where v.state = 'confirmed')::int as confirmed
    from model.judge_refs x join model.model_versions v on v.area_id = x.area_id and v.ver = x.ver join catalog.areas a on a.id = x.area_id and a.deleted_at is null
    where x.ref_kind = ${kind === 'term' ? 'term' : 'entity_term'} and x.ref_key = any(${sql.param([judgeIdKey(id), judgeNameKey(name)])}::text[])`));
  return r!;
}
