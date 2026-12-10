import { sql, type SQL } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';

/**
 * 판정 입력용 사전 읽기(T-P3-011 · F-558) — api(모델 검증 · 표준 맞추기) · worker(판정 투영)가 함께 쓴다.
 * 행만 읽는다(판정 규칙 없음). 조립은 @neodb/rules judgeDictOf — 이 결과를 그대로 받는다(JudgeDictRows와 같은 구조, db는 rules를 import하지 않는다).
 * 읽기 오류는 그대로 던진다 — 빈 사전으로 판정해 전부 미등록이 되지 않게.
 */
export interface JudgeDictNamesInput { attrs: readonly string[]; entities: readonly string[]; docs: readonly string[]; termIds: readonly string[] }

type ItemKind = 'word' | 'domain' | 'term' | 'code' | 'entity-term';
type ItemOp = 'add' | 'change' | 'retire' | 'delete';
type Status = 'active' | 'retired';
export interface JudgeDictRowsRead {
  words: Array<{ id: string; name: string; abbr: string; ver: number; status: Status; syn: string[]; forbid: string[]; isFormat: boolean; cls: string | null }>;
  terms: Array<{ id: string; name: string; abbr: string; ver: number; status: Status; domainId: string | null; codeId: string | null }>;
  entityTerms: Array<{ id: string; name: string; abbr: string; ver: number; status: Status }>;
  deleted: Array<{ kind: 'term' | 'entity-term'; itemId: string; name: string; exists: boolean }>;
  open: JudgeItemRowRead[];
  docs: Array<{ id: string; step: string; items: Array<JudgeItemRowRead & { status: string }> }>;
}
export interface JudgeItemRowRead { key: string; kind: ItemKind; op: ItemOp; itemId: string | null; name: string; abbr: string | null; after: Record<string, unknown> | null }

const tarr = (xs: readonly string[]): SQL => sql`array[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;
/** 결재 진행 중 단계 — @neodb/domain APPR_REVIEW_STEPS와 같다 */
const REVIEW_STEPS = ['da', 'biz', 'final'] as const;

export async function readJudgeDictRows(db: Db | DbTx, n: JudgeDictNamesInput): Promise<JudgeDictRowsRead> {
  const rows = async <T extends Record<string, unknown>>(q: SQL): Promise<T[]> => (await db.execute(q)).rows as T[];
  const num = <T extends { ver: number }>(xs: T[]): T[] => xs.map((x) => ({ ...x, ver: Number(x.ver) }));

  const words = num(await rows<JudgeDictRowsRead['words'][number]>(sql`
    select w.id, w.name, w.abbr, w.ver, w.status, w.synonyms as syn, w.forbidden as forbid, w.is_format as "isFormat", c.name as cls
    from dict.words w left join dict.domain_classes c on c.id = w.domain_class_id`));
  const wantTerms = n.attrs.length > 0 || n.termIds.length > 0;
  const wantEnts = n.entities.length > 0 || n.termIds.length > 0;
  const terms = wantTerms ? num(await rows<JudgeDictRowsRead['terms'][number]>(sql`
    select id, name, abbr, ver, status, domain_id as "domainId", code_id as "codeId" from dict.terms
    where name = any(${tarr(n.attrs)}) or id = any(${tarr(n.termIds)})`)) : [];
  const entityTerms = wantEnts ? num(await rows<JudgeDictRowsRead['entityTerms'][number]>(sql`
    select id, name, abbr, ver, status from dict.entity_terms where name = any(${tarr(n.entities)}) or id = any(${tarr(n.termIds)})`)) : [];
  // 반영된 삭제 항목(FB-4) — 사전 행이 남아 있으면 폐기일 때만(다시 쓰이게 된 항목 제외), 행이 없으면 영구 삭제. 이름은 지금 사전 이름이 먼저(신청 뒤 이름이 바뀌었을 수 있다)
  const deleted = wantTerms || wantEnts ? await rows<JudgeDictRowsRead['deleted'][number]>(sql`
    select distinct i.kind, i.item_id as "itemId", coalesce(t.name, e.name, i.name) as name, (t.id is not null or e.id is not null) as exists
    from appr.doc_items i
      left join dict.terms t on i.kind = 'term' and t.id = i.item_id
      left join dict.entity_terms e on i.kind = 'entity-term' and e.id = i.item_id
    where i.op = 'delete' and i.status = 'applied' and i.kind in ('term', 'entity-term') and coalesce(t.status, e.status, 'retired') = 'retired'
      and ((i.kind = 'term' and coalesce(t.name, i.name) = any(${tarr(n.attrs)})) or (i.kind = 'entity-term' and coalesce(e.name, i.name) = any(${tarr(n.entities)})) or i.item_id = any(${tarr(n.termIds)}))
    order by 1, 2, 3`) : [];
  const open = await rows<JudgeItemRowRead & Record<string, unknown>>(sql`
    select i.key, i.kind, i.op, i.item_id as "itemId", i.name, i.abbr, i.after
    from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where d.type = 'dict' and d.step = any(${tarr(REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and i.kind in ('word', 'term', 'entity-term')
    order by d.created_at, d.id, i.seq`);
  const docs = n.docs.length ? await rows<JudgeDictRowsRead['docs'][number]>(sql`
    select d.id, d.step, coalesce((
      select json_agg(json_build_object('key', i.key, 'kind', i.kind, 'op', i.op, 'itemId', i.item_id, 'name', i.name, 'abbr', i.abbr, 'after', i.after, 'status', i.status) order by i.seq)
      from appr.doc_items i where i.doc_id = d.id and i.op = 'add' and i.kind in ('term', 'entity-term')), '[]'::json) as items
    from appr.documents d where d.id = any(${tarr(n.docs)}) and d.type = 'dict' order by d.id`) : [];
  return { words, terms, entityTerms, deleted, open, docs };
}
