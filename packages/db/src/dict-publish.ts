import { and, asc, desc, eq, inArray, isNull, or, ne, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { readJudgeGens } from './judge-store.js';
import { docItems, documents } from './schema-appr.js';
import { candidates } from './schema-candidates.js';
import { codes, domains, entityTerms, terms, words } from './schema-dict.js';
import { itemDiags, publicationItems, publications } from './schema-publications.js';

/** 공표 차수 · 후보 단어 · 재진단 결과 저장 도우미(T-P3-201). 판정 규칙은 @neodb/rules — db는 rules를 import하지 않으므로 공표의 해시 · 요약은 부르는 쪽이 넘긴다 */
type Q = Db | DbTx;
type DictKindDb = 'word' | 'domain' | 'term' | 'entity-term' | 'code';

/** @neodb/rules PublishTarget과 같은 모양 */
export interface PublishTargetRow { docId: string; itemKey: string; kind: DictKindDb; itemId: string | null; name: string; act: 'add' | 'change' | 'retire' | 'delete' }

/** 아직 공표되지 않은 변경(최근 순) — 끝난 사전 문서의 반영된 항목. 영구 삭제한 항목의 변경도 남는다(결재 기록 보존). 도메인 분류(class)는 제정차수가 없어 공표하지 않는다 */
export async function readUnpublished(db: Q): Promise<PublishTargetRow[]> {
  return db
    .select({
      docId: docItems.docId, itemKey: docItems.key, kind: sql<DictKindDb>`${docItems.kind}`, itemId: sql<string | null>`coalesce(${docItems.itemId}, ${docItems.after}->>'id')`,
      name: sql<string>`coalesce(${docItems.after}->>'name', ${docItems.name})`, act: docItems.op,
    })
    .from(docItems)
    .innerJoin(documents, eq(documents.id, docItems.docId))
    .leftJoin(publicationItems, and(eq(publicationItems.docId, docItems.docId), eq(publicationItems.itemKey, docItems.key)))
    .where(and(eq(documents.type, 'dict'), eq(documents.step, 'done'), eq(docItems.status, 'applied'), isNull(publicationItems.docId), sql`${docItems.kind} <> 'class'`))
    .orderBy(desc(documents.doneAt), desc(docItems.docId), desc(docItems.seq));
}

export interface PublishState { round: number; at: string | null; by: string | null; byName: string | null; why: string | null }
/** 지금 차수 — 한 번도 공표하지 않았으면 0 */
export async function readPublishState(db: Q): Promise<PublishState> {
  const [p] = await db.select().from(publications).orderBy(desc(publications.round)).limit(1);
  return p ? { round: p.round, at: p.at.toISOString(), by: p.by, byName: p.byName, why: p.why } : { round: 0, at: null, by: null, byName: null, why: null };
}

export interface PublishCounts { changes: number; items: number; adds: number; chgs: number; rets: number }
export interface PublishInput {
  by: string;
  byName: string;
  why: string;
  /** 화면이 본 차수(If-Match) · 대상 해시 */
  expectRound: number;
  expectHash: string;
  /** @neodb/rules publishTargetHash · publishSummary */
  hashOf: (rows: readonly PublishTargetRow[]) => string;
  summaryOf: (rows: readonly PublishTargetRow[]) => PublishCounts;
}
export type PublishOutcome = { ok: true; round: number; at: string; summary: PublishCounts } | { ok: false; reason: 'round' | 'targets' | 'empty' };

const TABLE = { word: words, domain: domains, term: terms, 'entity-term': entityTerms, code: codes } as const;

/**
 * 공표(FB-6) — 부르는 쪽 트랜잭션 안에서(감사 · 알림과 함께 커밋). 자문 잠금으로 공표끼리 차례로 세운 뒤: 차수 확인 → 대상 읽기 → 빈 대상 · 해시 확인 →
 * 차수 + 실린 항목 → 기관 항목의 제정차수(enact_round = 차수 숫자). 공통 항목은 바꾸지 않는다(F6-01 — 공통표준의 차수가 따로 있다). 항목 버전 · 변경일도 그대로.
 * 읽은 뒤 커밋되는 승인은 이번에 실리지 않고 다음 공표 대상이 된다. ok: false면 아무것도 바꾸지 않았다.
 */
export async function publishDict(tx: DbTx, x: PublishInput): Promise<PublishOutcome> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('dict.publish'))`);
  if ((await readPublishState(tx)).round !== x.expectRound) return { ok: false, reason: 'round' };
  const rows = await readUnpublished(tx);
  if (rows.length === 0) return { ok: false, reason: 'empty' };
  const targetHash = x.hashOf(rows);
  if (targetHash !== x.expectHash) return { ok: false, reason: 'targets' };
  const round = x.expectRound + 1, summary = x.summaryOf(rows);
  const [p] = await tx.insert(publications).values({ round, by: x.by, byName: x.byName, why: x.why, ...summary, targetHash }).returning({ at: publications.at });
  for (let i = 0; i < rows.length; i += 1000) await tx.insert(publicationItems).values(rows.slice(i, i + 1000).map((r) => ({ ...r, round })));
  for (const kind of Object.keys(TABLE) as DictKindDb[]) {
    // id 순으로 잠가 반영 트랜잭션과 순서를 맞춘다(apply.sql 잠금 순서 규칙 ② — 종류 순위는 부르는 쪽 API가 함께 쓸 때 같은 순서)
    const ids = [...new Set(rows.filter((r) => r.kind === kind && r.itemId).map((r) => r.itemId!))].sort();
    for (let i = 0; i < ids.length; i += 1000) {
      const t = TABLE[kind], part = ids.slice(i, i + 1000);
      await tx.select({ id: t.id }).from(t).where(and(inArray(t.id, part), eq(t.src, 'org'))).orderBy(asc(t.id)).for('update');
      await tx.update(t).set({ enactRound: String(round) }).where(and(inArray(t.id, part), eq(t.src, 'org')));
    }
  }
  return { ok: true, round, at: p!.at.toISOString(), summary };
}

/**
 * 판정 입력의 후보 대기열 단어(@neodb/rules JudgeDictRows.cands) — @neodb/rules candState가 대기 · 신청 전환인 단어 후보(닫힘 · 등록 완료 제외).
 * 후보 변화는 사전 세대를 올리지 않는다(D-109 2) — 다음 판정 때 반영된다.
 */
export async function readCandWords(db: Q): Promise<string[]> {
  const rows = await db.select({ name: candidates.name }).from(candidates)
    .leftJoin(documents, eq(documents.id, candidates.docId))
    .leftJoin(docItems, and(eq(docItems.docId, candidates.docId), eq(docItems.key, candidates.docItemKey)))
    .where(and(eq(candidates.kind, 'word'), isNull(candidates.closed), or(isNull(candidates.docId), ne(documents.step, 'done'), ne(docItems.status, 'applied'))))
    .orderBy(candidates.name);
  return rows.map((r) => r.name);
}

export interface ItemDiag { kind: DictKindDb; itemId: string; dictGen: number; total: number; bad: number; rows: Array<Record<string, unknown>> }
/**
 * 재진단 입력 읽기 — 사전 세대와 입력(read)을 같은 스냅샷(REPEATABLE READ · 읽기 전용)에서 읽는다. 대상이 사전에 없으면 null(read를 부르지 않는다).
 * 돌려준 dictGen을 그대로 saveItemDiag에 넘긴다 — 세대를 따로 읽으면 옛 입력의 결과가 새 세대로 저장된다.
 */
export async function readRediagInput<T>(db: Db, x: { kind: DictKindDb; itemId: string }, read: (tx: DbTx) => Promise<T>): Promise<{ dictGen: number; input: T } | null> {
  return db.transaction(async (tx) => {
    const t = TABLE[x.kind], dictGen = (await readJudgeGens(tx)).dict;
    if ((await tx.select({ id: t.id }).from(t).where(eq(t.id, x.itemId))).length === 0) return null;
    return { dictGen, input: await read(tx) };
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
}

/**
 * 재진단 결과 저장 — 대상이 사전에 있고 사전 세대가 계산한 때(dictGen) 그대로일 때만. 아니면 아무것도 쓰지 않고 false(부르는 쪽이 readRediagInput부터 다시).
 * 잠금 순서 = 사전 행(FOR KEY SHARE — 영구 삭제를 기다린다) → 세대(judge_gens_share 0016 — 커밋까지 세대가 오르지 않는다). 사전 반영과 같은 순서라 교착이 없다.
 * 그 순서를 지키려고 자기 트랜잭션을 연다(여러 건을 한 트랜잭션에 묶지 않는다).
 */
export async function saveItemDiag(db: Db, d: ItemDiag): Promise<boolean> {
  return db.transaction(async (tx) => {
    const t = TABLE[d.kind];
    if ((await tx.select({ id: t.id }).from(t).where(eq(t.id, d.itemId)).for('key share')).length === 0) return false;
    const [g] = (await tx.execute<{ gen: string }>(sql`select gen from model.judge_gens_share() where kind = 'dict'`)).rows;
    if (Number(g?.gen) !== d.dictGen) return false;
    const set = { dictGen: d.dictGen, total: d.total, bad: d.bad, rows: d.rows, at: sql`now()` };
    await tx.insert(itemDiags).values({ kind: d.kind, itemId: d.itemId, ...set }).onConflictDoUpdate({ target: [itemDiags.kind, itemDiags.itemId], set });
    return true;
  });
}
export async function readItemDiag(db: Q, kind: DictKindDb, itemId: string): Promise<(ItemDiag & { at: string }) | null> {
  const [r] = await db.select().from(itemDiags).where(and(eq(itemDiags.kind, kind), eq(itemDiags.itemId, itemId)));
  return r ? { ...r, at: r.at.toISOString() } : null;
}
