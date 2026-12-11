import { and, eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, TERM_DRAFT_LIMITS, type Actor, type TermDraft } from '@neodb/domain';
import { canUser, judgeOpenItem, type JudgeItemRow, type TermSource } from '@neodb/rules';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import { C, loadCands, textArr } from '../candidates/candidates.sql.js';
import type { Db } from '../common/db.provider.js';
import { rulesCtx } from '../model-imports/plan-context.js';
import { foreignItem } from '../std-align/context.js';
import { orderOpen } from './term-analysis-calc.js';

type Q = Db | DbTx;
const rowsOf = async <T>(db: Q, q: ReturnType<typeof sql>): Promise<T[]> => (await db.execute(q)).rows as T[];

/* ---------- 분석 입력 ---------- */

export interface TermSourceRows extends TermSource {
  domains: Array<{ id: string; name: string }>;
  /** 볼 수 없는 문서에서 신청 중인 단어 — ‘신청 중’이라는 사실만 알린다(markHidden) */
  hiddenWords: ReadonlySet<string>;
}

/**
 * 분해에 쓸 사전 — 기관 공통 + 이 시스템 전용만(R-28: 다른 시스템 전용 이름이 제안 · 근거에 나오지 않게). 연결 도메인도 볼 수 있는 것만.
 * 결재 중 신청의 번호는 볼 수 있는 문서만. 볼 수 없는 단어 신청은 어휘에서 뺀다 — 약어가 제안에 실리고, 물리명 기준에서는 약어로 이름까지 찾아진다.
 * (볼 수 없는 용어 신청은 이름이 같을 때 openHidden만 만든다.)
 */
export async function loadTermSource(db: Q, actor: Actor, system: string): Promise<TermSourceRows> {
  const mine = sql`(scope = 'common' or target_system = ${system})`;
  type Word = { id: string; name: string; abbr: string; ver: string; status: 'active' | 'retired'; src: 'common' | 'org' };
  const words = await rowsOf<Word>(db, sql`select id, name, abbr, ver, status, src from dict.words where ${mine} order by id collate "C"`);
  const domains = await rowsOf<{ id: string; name: string }>(db, sql`select id, name from dict.domains where ${mine}`);
  const seen = new Set(domains.map((d) => d.id));
  type Term = { id: string; kind: 'term' | 'entity-term'; name: string; abbr: string; domainId: string | null };
  const terms = await rowsOf<Term>(db, sql`
    select id, 'term' as kind, name, abbr, domain_id as "domainId" from dict.terms where ${mine} and status = 'active' and ver > 0
    union all select id, 'entity-term', name, abbr, null from dict.entity_terms where ${mine} and status = 'active' and ver > 0 order by 1`);
  const open = (await rowsOf<JudgeItemRow & { docId: string }>(db, sql`
    select d.id as "docId", i.key, i.kind, i.op, i.item_id as "itemId", i.name, i.abbr, i.after
    from appr.doc_items i join appr.documents d on d.id = i.doc_id
    where d.type = 'dict' and d.step = any(${textArr(APPR_REVIEW_STEPS)}) and i.status <> 'rejected' and i.op = 'add' and i.kind in ('word', 'term', 'entity-term')
    order by d.created_at, d.id, i.seq`)).filter((r) => !foreignItem(r.after, system));
  const vis = await docsVisibleTo(db, actor.id, open.map((r) => r.docId));
  const isSeen = (r: { docId: string }) => vis.get(r.docId) === true;
  return {
    dict: words.map((w) => ({ id: w.id, kind: 'word' as const, name: w.name, abbr: w.abbr, ver: Number(w.ver), status: w.status, src: w.src })),
    terms: terms.map((t) => ({ ...t, domainId: t.domainId && seen.has(t.domainId) ? t.domainId : null })),
    domains,
    hiddenWords: new Set(open.filter((r) => r.kind === 'word' && !isSeen(r)).map((r) => judgeOpenItem(r).name)),
    open: orderOpen(open.filter((r) => r.kind !== 'word' || isSeen(r)), isSeen).map((r) => ({ doc: isSeen(r) ? r.docId : null, item: judgeOpenItem(r) })),
  };
}

/** 미등록 조각 → 후보 큐에 적힌 약어(대기 · 신청 전환). 후보 큐를 볼 수 있는 사람만(dict.view) */
export async function suggestedAbbrs(db: Q, actor: Actor, names: readonly string[]): Promise<Record<string, string>> {
  if (!names.length || !canUser(rulesCtx(), actor, 'dict.view')) return {};
  const cs = await loadCands(db, and(eq(C.kind, 'word'), sql`${C.name} = any(${textArr(names)})`)!);
  return Object.fromEntries(cs.filter((c) => c.abbr && (c.state === 'open' || c.state === 'converting')).map((c) => [c.name, c.abbr]));
}

/* ---------- 저장한 분석(만든 사람만) ---------- */

const T = schema.termDrafts;
const DAYS = sql.raw(`interval '${TERM_DRAFT_LIMITS.days} days'`);
const expired = sql`${T.savedAt} < now() - ${DAYS}`;
const own = (userId: string, areaId: string) => and(eq(T.userId, userId), eq(T.areaId, areaId));
export interface DraftRow { rev: number; savedAt: string; draft: TermDraft }
const COLS = { rev: T.rev, savedAt: T.savedAt, body: T.body };
const dto = (r: { rev: number; savedAt: Date; body: Record<string, unknown> }): DraftRow => ({ rev: r.rev, savedAt: r.savedAt.toISOString(), draft: r.body as unknown as TermDraft });

export async function deleteDraft(db: Q, userId: string, areaId: string): Promise<void> {
  await db.delete(T).where(own(userId, areaId));
}
/** 30일 지난 것은 지우고 없는 것으로 본다 */
export async function readDraft(db: Q, userId: string, areaId: string): Promise<DraftRow | null> {
  await db.delete(T).where(and(own(userId, areaId), expired));
  const [r] = await db.select(COLS).from(T).where(own(userId, areaId));
  return r ? dto(r) : null;
}
/** rev 0 = 새로. 그 rev가 지금 것이 아니면 null */
export async function saveDraft(db: Q, userId: string, areaId: string, rev: number, draft: TermDraft): Promise<DraftRow | null> {
  await db.delete(T).where(and(own(userId, areaId), expired));
  const body = draft as unknown as Record<string, unknown>;
  const [r] = rev === 0
    ? await db.insert(T).values({ userId, areaId, body }).onConflictDoNothing().returning(COLS)
    : await db.update(T).set({ body, rev: sql`${T.rev} + 1`, savedAt: sql`now()` }).where(and(own(userId, areaId), eq(T.rev, rev))).returning(COLS);
  return r ? dto(r) : null;
}
/** 다시 열지 않은 것까지 — 지운 수 */
export async function purgeDrafts(db: Q, limit: number): Promise<number> {
  const keys = db.select({ u: T.userId, a: T.areaId }).from(T).where(expired).limit(limit);
  // 고르고 지우는 사이 다시 저장됐을 수 있다 — 지울 때도 만료를 본다
  return (await db.delete(T).where(and(expired, inArray(sql`(${T.userId}, ${T.areaId})`, keys))).returning({ u: T.userId })).length;
}
