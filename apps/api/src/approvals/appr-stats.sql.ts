import { asc, inArray } from 'drizzle-orm';
import { schema } from '@neodb/db';
import type { Actor, DocType } from '@neodb/domain';
import { APPR_STATS_PERIODS, apprLiveHist, docVisibility, type ApprStatDoc, type ApprStatsPeriod, type RulesCtx } from '@neodb/rules';
import type { Db } from '../common/db.provider.js';
import { badFormat } from './approvals-input.js';
import { DOC_COLS, docCounts, loadHist, visibilitySql, type DocRow } from './approvals.sql.js';

const D = schema.documents, I = schema.docItems;

export function parseStatsQuery(q: Record<string, unknown>): { period: ApprStatsPeriod; type: DocType | '' } {
  const period = q.period ?? 'month';
  if (!(APPR_STATS_PERIODS as readonly unknown[]).includes(period)) throw badFormat('period');
  if (q.type !== undefined && q.type !== 'dict' && q.type !== 'model') throw badFormat('type');
  return { period: period as ApprStatsPeriod, type: (q.type as DocType | undefined) ?? '' };
}

/**
 * 결재 집계(MD-37)에 넣을 문서 — **호출자가 볼 수 있는 문서만**(설계 §13.2 · D-106: Admin도 같다). 목록 box=all과 같은 조건(docVisibility → WHERE).
 * 이력은 실행 취소한 결정을 뺀다(apprLiveHist).
 */
export async function loadStatDocs(db: Db, ctx: RulesCtx, me: Actor, names: ReadonlyMap<string, string>): Promise<ApprStatDoc[]> {
  const docs = (await db.select(DOC_COLS).from(D).where(visibilitySql(docVisibility(ctx, me)))) as DocRow[];
  if (!docs.length) return [];
  const ids = docs.map((d) => d.id);
  const [hist, counts, rows] = await Promise.all([
    loadHist(db, ids),
    docCounts(db, ids),
    db.select({ docId: I.docId, status: I.status, why: I.rejectWhy }).from(I).where(inArray(I.docId, ids)).orderBy(asc(I.docId), asc(I.seq)),
  ]);
  const items = new Map<string, Array<{ status: string; why: string | null }>>();
  for (const r of rows) items.set(r.docId, [...(items.get(r.docId) ?? []), { status: r.status, why: r.why }]);
  return docs.map((d) => ({
    id: d.id, title: d.title, type: d.type, step: d.step, req: d.req, reqName: names.get(d.req) ?? d.req, line: d.line,
    createdAt: d.createdAt.toISOString(), doneAt: d.doneAt?.toISOString() ?? null,
    hist: apprLiveHist((hist.get(d.id) ?? []).map((h) => ({ ...h, whoId: h.who }))).map((h) => ({ step: h.step, act: h.act, at: h.at.toISOString(), why: h.why })),
    n: counts.get(d.id) ?? 0,
    items: items.get(d.id) ?? [],
  }));
}
