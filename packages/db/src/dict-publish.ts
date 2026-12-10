import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { docItems, documents } from './schema-appr.js';
import { candidates } from './schema-candidates.js';
import { codes, domains, entityTerms, terms, words } from './schema-dict.js';
import { itemDiags, publicationItems, publications } from './schema-publications.js';

/** 공표 차수 · 후보 단어 · 재진단 결과 저장 도우미(T-P3-201). 판정 규칙은 @neodb/rules — db는 rules를 import하지 않으므로 공표의 해시 · 요약은 부르는 쪽이 넘긴다 */
type Q = Db | DbTx;
type DictKindDb = 'word' | 'domain' | 'term' | 'entity-term' | 'code';

/** @neodb/rules PublishTarget과 같은 모양 */
export interface PublishTargetRow { docId: string; itemKey: string; kind: DictKindDb; itemId: string | null; name: string; act: 'add' | 'change' | 'retire' | 'delete' }

/** 아직 공표되지 않은 변경(최근 순) — 끝난 사전 문서의 반영된 항목. 영구 삭제한 항목의 변경도 남는다(결재 기록 보존) */
export async function readUnpublished(db: Q): Promise<PublishTargetRow[]> {
  return db
    .select({
      docId: docItems.docId, itemKey: docItems.key, kind: docItems.kind, itemId: sql<string | null>`coalesce(${docItems.itemId}, ${docItems.after}->>'id')`,
      name: sql<string>`coalesce(${docItems.after}->>'name', ${docItems.name})`, act: docItems.op,
    })
    .from(docItems)
    .innerJoin(documents, eq(documents.id, docItems.docId))
    .leftJoin(publicationItems, and(eq(publicationItems.docId, docItems.docId), eq(publicationItems.itemKey, docItems.key)))
    .where(and(eq(documents.type, 'dict'), eq(documents.step, 'done'), eq(docItems.status, 'applied'), isNull(publicationItems.docId)))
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

/** 판정 입력의 후보 대기열 단어(@neodb/rules JudgeDictRows.cands) — DA가 닫지 않은 단어 후보 */
export async function readCandWords(db: Q): Promise<string[]> {
  return (await db.select({ name: candidates.name }).from(candidates).where(and(eq(candidates.kind, 'word'), isNull(candidates.closed))).orderBy(candidates.name)).map((r) => r.name);
}

export interface ItemDiag { kind: DictKindDb; itemId: string; dictGen: number; total: number; bad: number; rows: Array<Record<string, unknown>> }
/** 재진단 결과 저장 — 더 새로운 사전 세대로 계산한 결과가 이미 있으면 그대로 두고 false */
export async function saveItemDiag(db: Q, d: ItemDiag): Promise<boolean> {
  const set = { dictGen: d.dictGen, total: d.total, bad: d.bad, rows: d.rows, at: sql`now()` };
  const r = await db.insert(itemDiags).values({ kind: d.kind, itemId: d.itemId, ...set })
    .onConflictDoUpdate({ target: [itemDiags.kind, itemDiags.itemId], set, setWhere: sql`${itemDiags.dictGen} <= ${d.dictGen}` }).returning({ id: itemDiags.itemId });
  return r.length > 0;
}
export async function readItemDiag(db: Q, kind: DictKindDb, itemId: string): Promise<(ItemDiag & { at: string }) | null> {
  const [r] = await db.select().from(itemDiags).where(and(eq(itemDiags.kind, kind), eq(itemDiags.itemId, itemId)));
  return r ? { ...r, at: r.at.toISOString() } : null;
}
