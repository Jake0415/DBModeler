// 검수 기준 영향 미리보기(T-P3-302 · SC-43) — policy.rule_impacts의 queued 행(api POST /rule-policy/impacts)을 하나씩 잡아
// 지금 판(base_ver)과 새 본문을 사전 전체 · 진행 중 신청 · 모델 속성 · 엑셀 묶음에 돌려 새로 막힘 · 경고 · 통과를 센다(목업 rules.html impact).
// 잡기 = 행 잠금(FOR UPDATE SKIP LOCKED)을 계산이 끝날 때까지 쥔다 — worker가 죽으면 잠금이 풀려 다음 훑기가 다시 잡는다(회수할 ‘running’ 행이 남지 않는다).
// 깨우기 = LISTEN neodb_rule_impact, 안전망 = 1분 cron.
import { sql, type SQL } from 'drizzle-orm';
import type { Db, DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, checkPolicyOf, modelInputRulesOf, policyBodyFrom, type CheckItem, type CheckKind, type CheckPolicy, type Dbms, type DictKind, type PolicyBody } from '@neodb/domain';
import { attrRuleProblems, canUser, descLevel, impactShift, itemRuleProblems, policyChanges, policyExempt, separatorImpact } from '@neodb/rules';
import { loadRulesCtx } from '../jobs/dict-batch-ctx.js';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { errText, type Logger } from '../log.js';
import { readJudgeSource } from './context.js';
import { loadRulePolicyAt } from './policy.js';

export const RULE_IMPACT = 'rules.impact';
/** api rules-policy.service RULE_IMPACT_CHANNEL과 같은 이름(시험이 맞춘다) */
export const RULE_IMPACT_CHANNEL = 'neodb_rule_impact';
/** 한 번에 이만큼 보고 이벤트 루프를 내준다(다른 작업의 심장 박동 · 종료 신호) */
const CHUNK = 500;
const EXAMPLES = 3;
/** 이보다 오래 기다린 행은 계산하지 않는다 — 요청한 화면은 이미 떠났다 */
const STALE = '1 hour';
const FAILED_CODE = 'SERVER_INTERNAL';

type Q = Db | DbTx;
const all = async <T>(q: Q, s: SQL): Promise<T[]> => ((await q.execute(s)) as unknown as { rows: T[] }).rows;

export interface RuleImpactDeps { db: Db; log: Logger; signal?: AbortSignal }
/** 조각 PolicyImpactResult */
export interface RuleImpactResult {
  dict: { block: number; warn: number; pass: number; exempt: number; examples: Array<{ kind: DictKind; id: string; name: string; abbr: string }> };
  separator: ReturnType<typeof separatorImpact> | null;
  openItems: number;
  attrs: { block: number; examples: string[] };
  batches: number;
  modelInput: { block: number; warn: number; ease: number; examples: string[] } | null;
}

async function* inChunks<T>(rows: readonly T[], signal?: AbortSignal): AsyncGenerator<T> {
  for (let i = 0; i < rows.length; i++) {
    if (i % CHUNK === 0) {
      await new Promise((r) => setImmediate(r));
      signal?.throwIfAborted();
    }
    yield rows[i]!;
  }
}

/* ---------- 사전 ---------- */

type Item = CheckItem & { kind: DictKind; id: string; src: 'common' | 'org' };
const TABLES: Record<DictKind, string> = { word: 'words', domain: 'domains', term: 'terms', 'entity-term': 'entity_terms', code: 'codes' };

/** 사전 항목 전부(삭제 보관 제외) — 칸 규칙이 보는 칸만 */
async function loadDict(q: Q): Promise<Item[]> {
  const parts = Object.entries(TABLES).map(([k, t]) => sql`select ${k}::text as kind, t.id, t.src, t.name, t.abbr, t.eng, t.description from ${sql.raw(`dict.${t}`)} t
    where t.status = 'active' or not exists (select 1 from appr.doc_items x where x.kind = ${k} and x.item_id = t.id and x.op = 'delete' and x.status = 'applied')`);
  const rows = await all<{ kind: DictKind; id: string; src: Item['src']; name: string; abbr: string; eng: string; description: string }>(q, sql`${sql.join(parts, sql` union all `)} order by kind, id`);
  const vals = new Map<string, Array<{ v: string; nm: string }>>();
  for (const v of await all<{ code_id: string; value: string; meaning: string }>(q, sql`select code_id, value, meaning from dict.code_values where status = 'active' order by code_id, sort, value`)) {
    const x = { v: v.value, nm: v.meaning }, l = vals.get(v.code_id);
    if (l) l.push(x); else vals.set(v.code_id, [x]);
  }
  return rows.map((r) => ({ kind: r.kind, id: r.id, src: r.src, name: r.name, abbr: r.abbr, eng: r.eng, desc: r.description, ...(r.kind === 'code' ? { vals: vals.get(r.id) ?? [] } : {}) }));
}

/** 진행 중 신청 항목 — 변경은 지금 사전 값 위에 바꾸는 칸을 얹는다 */
async function loadOpen(q: Q, dict: readonly Item[]): Promise<CheckItem[]> {
  const byId = new Map(dict.map((d) => [`${d.kind}:${d.id}`, d]));
  const rows = await all<{ kind: CheckKind; op: 'add' | 'change' | 'retire' | 'delete'; item_id: string | null; name: string; abbr: string; after: Record<string, unknown> | null }>(q, sql`select i.kind, i.op, i.item_id, i.name, i.abbr, i.after
    from appr.doc_items i join appr.documents d on d.id = i.doc_id where d.type = 'dict' and i.status = 'pending' and i.kind <> 'class' and d.step = any(${sql.param([...APPR_REVIEW_STEPS])}::text[])`);
  return rows.map((r): CheckItem => {
    const cur = r.item_id ? byId.get(`${r.kind}:${r.item_id}`) : undefined, a = r.after ?? {};
    const text = (k: string, was: string | undefined) => (typeof a[k] === 'string' ? (a[k] as string).trim() : was);
    const vals = Array.isArray(a.values) ? (a.values as Array<{ value?: unknown; meaning?: unknown }>).map((v) => ({ v: String(v?.value ?? ''), nm: String(v?.meaning ?? '') })) : cur?.vals;
    return { kind: r.kind, name: text('name', r.name)!, abbr: text('abbr', r.abbr), eng: text('eng', cur?.eng), desc: text('description', cur?.desc), ...(vals ? { vals } : {}) };
  });
}

/* ---------- 모델 ---------- */

/** 영역마다 가장 새 버전 하나 — 사본이 없는 제출 · 확정본은 읽을 원본이 없어 뺀다 */
const loadTargets = (q: Q) => all<{ area_id: string; ver: number; dbms: Dbms }>(q, sql`select distinct on (v.area_id) v.area_id, v.ver, y.dbms from model.model_versions v
  join catalog.areas a on a.id = v.area_id and a.deleted_at is null join catalog.systems y on y.code = a.system_code and y.deleted_at is null
  where v.state = 'edit' or v.snapshot_id is not null order by v.area_id, v.ver desc`);

/** 두 기준을 돌려 본 수. q = 한 시점(REPEATABLE READ)의 읽기 트랜잭션 */
export async function computeRuleImpact(q: Q, o: { baseVer: number; base: PolicyBody; next: PolicyBody; by: string }, signal?: AbortSignal): Promise<RuleImpactResult> {
  const a: CheckPolicy = checkPolicyOf({ ver: o.baseVer, body: o.base }), b: CheckPolicy = checkPolicyOf({ ver: o.baseVer, body: o.next });
  const shift = (x: CheckItem) => impactShift(itemRuleProblems(x, a), itemRuleProblems(x, b));

  const dict = await loadDict(q);
  const out: RuleImpactResult = { dict: { block: 0, warn: 0, pass: 0, exempt: 0, examples: [] }, separator: null, openItems: 0, attrs: { block: 0, examples: [] }, batches: 0, modelInput: null };
  for await (const x of inChunks(dict, signal)) {
    if (policyExempt(x)) {
      if (itemRuleProblems(x, b).some((p) => p.lvl === 'block')) out.dict.exempt++;
      continue;
    }
    const s = shift(x);
    if (!s) continue;
    out.dict[s]++;
    if (s === 'block' && out.dict.examples.length < EXAMPLES) out.dict.examples.push({ kind: x.kind, id: x.id, name: x.name, abbr: x.abbr ?? '' });
  }
  if (o.base.naming.sep !== o.next.naming.sep) {
    const terms = dict.filter((x) => x.kind === 'term' && x.src === 'org').map((x) => ({ name: x.name, abbr: x.abbr ?? '' })).sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
    out.separator = separatorImpact(terms, o.base.naming.sep, o.next.naming.sep);
  }
  for await (const x of inChunks(await loadOpen(q, dict), signal)) if (shift(x) === 'block') out.openItems++;
  out.batches = (await all<{ n: number }>(q, sql`select count(*)::int as n from intake.dict_batches where check_ver = ${o.baseVer} and status in ('reading', 'ready')`))[0]!.n;

  // 모델 — 수는 전체, 예시는 요청한 사람이 볼 수 있는 영역만
  const { ctx, users } = await loadRulesCtx(q);
  const me = users.get(o.by);
  const ra = modelInputRulesOf(a), rb = modelInputRulesOf(b);
  const input = policyChanges(o.base, o.next).some((c) => c.k === 'input') ? { block: 0, warn: 0, ease: 0, examples: [] as string[] } : null;
  out.modelInput = input;
  for (const t of await loadTargets(q)) {
    await new Promise((r) => setImmediate(r));
    signal?.throwIfAborted();
    const src = await readJudgeSource(q, t.area_id, t.ver);
    const seen = !!me && canUser(ctx, me, 'model.view', { area: t.area_id });
    const example = (l: string[], s: string) => { if (seen && l.length < EXAMPLES) l.push(s); };
    for await (const e of inChunks(src?.model.entities ?? [], signal)) {
      if (e.del != null || e.ref) continue;
      const attrs = e.attrs.filter((x) => x.del == null);
      for (const x of attrs) {
        if (impactShift(attrRuleProblems(x, a, t.dbms), attrRuleProblems(x, b, t.dbms)) !== 'block') continue;
        out.attrs.block++;
        example(out.attrs.examples, `${e.phys}.${x.phys}`);
      }
      if (!input) continue;
      for (const [name, desc, at] of [[e.name, e.desc, e.name], ...attrs.map((x) => [x.name, x.desc, `${e.name}.${x.name}`])] as Array<[string, string, string]>) {
        const was = descLevel(name, desc, ra)?.lvl, now = descLevel(name, desc, rb)?.lvl;
        if (was === now) continue;
        if (now === 'block') {
          input.block++;
          example(input.examples, at);
        } else if (now === 'warn' && was !== 'block') input.warn++;
        else input.ease++;
      }
    }
  }
  return out;
}

/* ---------- 작업 ---------- */

const PICK = sql`select id, base_ver, body, created_by, created_at < now() - ${STALE}::interval as stale from policy.rule_impacts where state = 'queued' order by created_at, id limit 1 for update skip locked`;

/** 기다리는 행을 모두 — 한 행 = 트랜잭션 하나(행 잠금) + 읽기 트랜잭션 하나 */
export async function runRuleImpacts(d: RuleImpactDeps): Promise<{ done: number; failed: number }> {
  const out = { done: 0, failed: 0 };
  while (!d.signal?.aborted) {
    const got = await d.db.transaction(async (tx) => {
      const [row] = await all<{ id: string; base_ver: number; body: unknown; created_by: string; stale: boolean }>(tx, PICK);
      if (!row) return null;
      try {
        if (row.stale) throw new Error(`${STALE} 넘게 기다렸습니다`);
        const result = await d.db.transaction(async (q) => {
          const base = await loadRulePolicyAt(q, row.base_ver);
          if (!base) throw new Error(`검수 기준 ${row.base_ver}판이 없습니다`);
          return computeRuleImpact(q, { baseVer: row.base_ver, base: base.body, next: policyBodyFrom(row.body), by: row.created_by }, d.signal);
        }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
        await tx.execute(sql`update policy.rule_impacts set state = 'done', result = ${JSON.stringify(result)}::jsonb, done_at = clock_timestamp() where id = ${row.id}`);
        return 'done' as const;
      } catch (e) {
        // 종료 중이면 그대로 두고(잠금만 풀림) 다음 worker가 다시 한다
        if (d.signal?.aborted) return null;
        d.log.warn('검수 기준 영향 계산 실패', { impactId: row.id, err: errText(e) });
        await tx.execute(sql`update policy.rule_impacts set state = 'failed', error_code = ${FAILED_CODE}, done_at = clock_timestamp() where id = ${row.id}`);
        return 'failed' as const;
      }
    });
    if (!got) break;
    out[got]++;
  }
  return out;
}

export function createRuleImpactJob(getDeps: () => RuleImpactDeps): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: RULE_IMPACT,
    timeoutSec: 600,
    retry: { limit: 0, delaySec: 0, backoff: false },
    cron: '* * * * *',
    handler: async (_data, ctx) => {
      await runRuleImpacts({ ...getDeps(), signal: ctx.signal });
    },
  });
}
