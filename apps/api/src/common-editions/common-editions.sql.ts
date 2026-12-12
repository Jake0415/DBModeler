/**
 * 공통표준 새 판 묶음 — 읽기 · 응답 모양(T-P3-602a, 계약 CommonBatch · CommonRow).
 * 볼 수 있는 묶음 = 신청한 것은 모두, 신청 전은 올린 사람만(아니면 404 — 있는지 알리지 않는다).
 * 모델 사용 수는 저장하지 않고 응답 때 보는 사람의 범위로 센다(R-28). 결재 문서는 열람 판정을 통과한 것만 싣는다.
 */
import { createHash } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { APPR_REVIEW_STEPS, COMMON_DOC_KEY, type Actor, type CommonChange, type CommonCounts, type CommonDiffRow, type CommonIssue, type CommonKind, type Step } from '@neodb/domain';
import { commonCountsSeen, commonSeen, visibleSystems, type RulesCtx } from '@neodb/rules';
import { docCounts, docsVisibleTo } from '../approvals/approvals.sql.js';
import type { Db } from '../common/db.provider.js';
import { loadUseCounts } from '../dict/dict-usage.js';
import { applyDto, type CommonApplyDto } from './common-editions.refs.js';

export const CB = schema.commonBatches, CR = schema.commonBatchRows;
const D = schema.documents;
export type Q = Db | DbTx;
export type BatchRow = typeof CB.$inferSelect;
export type RowRow = typeof CR.$inferSelect;
export const rowsOf = <T>(r: unknown) => (r as { rows: T[] }).rows;
export const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;

/** 보는 사람 */
export interface Viewer { rctx: RulesCtx; me: Actor; names: ReadonlyMap<string, string> }

/** 코드값 보완을 담기 전의 행 — 보완을 빼면 되돌린다. 행 values에 숨겨 두고 응답에서 뺀다(표를 바꾸지 않으려고) */
export const ORIGIN_KEY = '$origin';
export interface RowOrigin extends Pick<RowRow, 'change' | 'key' | 'missing' | 'issues' | 'level' | 'picked'> { fields: CommonDiffRow['fields']; values: CommonDiffRow['values'] }
export const publicValues = (v: unknown): Record<string, unknown> => Object.fromEntries(Object.entries((v ?? {}) as Record<string, unknown>).filter(([k]) => k !== ORIGIN_KEY));

/** 검증 토큰 — worker common-read commonToken과 같은 식 */
export const commonToken = (x: { fileSha256: string; dictRev: number; baseVer: string | null }): string =>
  createHash('sha256').update(JSON.stringify(['common', x.fileSha256, x.dictRev, x.baseVer])).digest('hex');

/** 지금 판(차수가 가장 큰 것) · 사전 세대 */
export async function loadBasis(q: Q): Promise<{ current: { ver: string; round: number } | null; dictRev: number }> {
  const [b] = rowsOf<{ ver: string | null; round: number | null; gen: string | null }>(await q.execute(sql`select e.ver, e.round, (select gen from model.judge_gens where kind = 'dict') as gen
    from (select 1) one left join lateral (select ver, round from dict.common_editions order by round desc, ver desc limit 1) e on true`));
  return { current: b?.ver ? { ver: b.ver, round: Number(b.round) } : null, dictRev: Number(b?.gen ?? 0) };
}
/** 진행 중인 공통표준 신청 문서 */
export async function openCommonDoc(q: Q): Promise<string | null> {
  const [d] = await q.select({ id: D.id }).from(D).where(and(eq(D.key, COMMON_DOC_KEY), inArray(D.step, [...APPR_REVIEW_STEPS])));
  return d?.id ?? null;
}

const useKey = (kind: CommonKind, id: string) => `${kind}:${id}`;
export const useCounts = (q: Q, v: Viewer, rows: ReadonlyArray<{ kind: CommonKind; itemId: string | null; name: string }>) =>
  loadUseCounts(q, v.rctx, v.me, [...new Map(rows.flatMap((r) => (r.itemId ? [[useKey(r.kind, r.itemId), { kind: r.kind, id: r.itemId, name: r.name }] as const] : []))).values()]);
/** 조회 범위가 기관 전체가 아닌 계정인가 — 없는 시스템을 볼 수 있다고 나오면 기관 전체다(실제로 빠진 것이 있는지는 알리지 않는다) */
export const usesPartial = (v: Viewer): boolean => visibleSystems(v.rctx, v.me, 'model.view', ['\u0001']).length === 0;

/* ---------- 묶음 ---------- */

export interface CommonBatchDto {
  id: string; no: string; status: BatchRow['status']; ver: string; baseVer: string | null; baseRound: number | null; round: number | null; by: string; byName: string; mine: boolean;
  createdAt: string; submittedAt: string | null; expiresAt: string | null; fileName: string; rowsTotal: number; rowsDone: number; counts: CommonCounts | null; picked: number;
  errorCode: string | null; errorMsg: string | null; rev: number; stale: boolean; doc: { id: string; step: Step; title: string; n: number } | null; open: boolean; apply: CommonApplyDto;
}
const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

export async function batchDtos(q: Q, v: Viewer, batches: readonly BatchRow[]): Promise<CommonBatchDto[]> {
  if (!batches.length) return [];
  const ids = sql`${sql.param(batches.map((b) => b.id))}::uuid[]`;
  const rounds = new Map(rowsOf<{ ver: string; round: number }>(await q.execute(sql`select ver, round from dict.common_editions`)).map((e) => [e.ver, e.round]));
  const basis = await loadBasis(q);
  const picked = new Map(rowsOf<{ id: string; n: number }>(await q.execute(sql`select batch_id as id, count(*)::int as n from intake.common_batch_rows where batch_id = any(${ids}) and picked group by batch_id`)).map((x) => [x.id, x.n]));
  const docs = await q.select({ id: D.id, step: D.step, title: D.title, batchId: D.commonBatchId }).from(D).where(inArray(D.commonBatchId, batches.map((b) => b.id)));
  const seen = await docsVisibleTo(q, v.me.id, docs.map((d) => d.id));
  const ns = await docCounts(q, docs.map((d) => d.id));
  const docOf = new Map(docs.filter((d) => seen.get(d.id)).map((d) => [d.batchId!, { id: d.id, step: d.step, title: d.title, n: ns.get(d.id) ?? 0 }]));
  // 결재 중(반영 중 포함)인 묶음 — 문서를 볼 수 없어도 있다는 것만 알린다(F-1223)
  const open = new Set(docs.filter((d) => (APPR_REVIEW_STEPS as readonly Step[]).includes(d.step)).map((d) => d.batchId));
  // 저장한 충돌이 없는 폐기 행 — 보는 사람의 범위에서 쓰이면 경고가 는다
  const retired = rowsOf<{ batch_id: string; kind: CommonKind; itemId: string; name: string }>(await q.execute(sql`select batch_id, kind, item_id as "itemId", name from intake.common_batch_rows where batch_id = any(${ids}) and change = 'retire' and issues = '[]'::jsonb`));
  const uses = await useCounts(q, v, retired);
  return batches.map((b): CommonBatchDto => {
    const mine = retired.filter((r) => r.batch_id === b.id);
    const kindOf = new Map(mine.map((r) => [r.itemId, r.kind]));
    return {
      id: b.id, no: b.no, status: b.status, ver: b.ver, baseVer: b.baseVer, baseRound: b.baseVer === null ? null : rounds.get(b.baseVer) ?? null, round: b.round,
      by: b.by, byName: v.names.get(b.by) ?? b.by, mine: b.by === v.me.id, createdAt: iso(b.createdAt)!, submittedAt: iso(b.submittedAt), expiresAt: iso(b.expiresAt),
      fileName: b.fileName, rowsTotal: b.rowsTotal, rowsDone: b.rowsDone,
      counts: b.counts ? commonCountsSeen(b.counts as unknown as CommonCounts, mine.map((r) => ({ itemId: r.itemId, issues: [] })), (id) => uses.get(useKey(kindOf.get(id)!, id)) ?? 0) : null,
      picked: picked.get(b.id) ?? 0, errorCode: b.errorCode, errorMsg: b.errorMsg, rev: Number(b.rev),
      stale: b.status === 'ready' && b.token !== commonToken({ fileSha256: b.fileSha256, dictRev: basis.dictRev, baseVer: basis.current?.ver ?? null }),
      // open은 신청한 묶음(submitted)에만(F-1241 · TP3052-05) — 묶음 행과 문서를 따로 읽어 사이에 바뀌어도 ready + open이 함께 오지 않게
      doc: docOf.get(b.id) ?? null, open: b.status === 'submitted' && open.has(b.id), apply: applyDto(b),
    };
  });
}

/* ---------- 행 ---------- */

export interface CommonRowDto {
  n: number; key: string; change: CommonChange; kind: CommonKind; name: string; abbr: string; itemId: string | null; itemVer: number | null; missing: boolean; supplement: boolean;
  fields: Record<string, unknown>; values: Record<string, unknown>; issues: CommonIssue[]; uses: number; usesPartial: boolean; picked: boolean;
}
export function rowDto(r: RowRow, uses: ReadonlyMap<string, number>, partial: boolean): CommonRowDto {
  const s = commonSeen({ change: r.change, issues: r.issues as CommonIssue[] }, r.itemId ? uses.get(useKey(r.kind, r.itemId)) ?? 0 : 0);
  return {
    n: r.n, key: r.key, change: r.change, kind: r.kind, name: r.name, abbr: r.abbr, itemId: r.itemId, itemVer: r.itemVer, missing: r.missing, supplement: r.supplement,
    fields: r.fields as Record<string, unknown>, values: publicValues(r.values), issues: s.issues, uses: s.uses, usesPartial: partial, picked: r.picked,
  };
}
/** 저장한 충돌이 없는 폐기 행 중 이 사람의 범위에서 쓰이는 항목 — level=warn 걸러 보기에 더한다 */
export async function usedRetired(q: Q, v: Viewer, batchId: string): Promise<string[]> {
  const rows = await q.select({ kind: CR.kind, itemId: CR.itemId, name: CR.name }).from(CR).where(and(eq(CR.batchId, batchId), eq(CR.change, 'retire'), sql`${CR.issues} = '[]'::jsonb`));
  const uses = await useCounts(q, v, rows);
  return rows.flatMap((r) => (r.itemId && (uses.get(useKey(r.kind, r.itemId)) ?? 0) > 0 ? [r.itemId] : []));
}

export const LATEST = [desc(CB.createdAt), desc(CB.id)] as const;
