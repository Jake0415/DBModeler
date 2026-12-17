/**
 * 엑셀 일괄 묶음 — 표 · 응답 모양(계약 DictBatch · DictBatchRow · DictBatchDoc) · 볼 수 있는 묶음 판정 · 재검사 · 감사(T-P3-103).
 * 볼 수 있는 묶음 = 자기가 올린 것, 다른 사람 것은 excel.viewall(DA) — 못 보는 묶음은 404(있는지 알리지 않음). 고치기 · 신청 · 버리기는 올린 사람만.
 * 서비스 재검사: 지금 DB의 계정으로 권한(PERMS canUser — 기관 범위) · 쓰기는 세션 rev까지(approvals freshActor와 같은 판정).
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  dictBaselineNarrowed, dictBaselineScopeLabel, dictBatchHoldLeft, dictBatchProgress, dictBatchState, type Actor, type DictBaseline, type DictBaselineScopeRaw, type AuditValues, type DictBatchCounts, type DictBatchDocSub, type DictBatchKind,
  type DictBatchMode, type DictBatchStatus, type DictRowValues,
} from '@neodb/domain';
import { canUser, dictFixedCells, unpackThree, type PermId } from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import type { Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { docSubs, EMPTY_SUB } from './dict-batch.refs.js';
import { shownOnly, shownSt, type HiddenRows } from './dict-batch-visible.js';

/** 기준본 범위 안 행(T-P4-002 · applyScope — st 'out'은 목록 · 집계 · 판정 · 신청에서 뺀다, BH-excel-import-052) */
export const IN_SCOPE = sql`${schema.dictBatchRows.st} <> 'out'`;
export const BT = schema.dictBatches, RW = schema.dictBatchRows, HD = schema.dictBatchHolds, BL = schema.dictBaselines, BLI = schema.dictBaselineItems;
const D = schema.documents, U = schema.users;
type Q = Db | DbTx;
export type BatchRow = typeof BT.$inferSelect;
export type RowRow = typeof RW.$inferSelect;

/** 쓰기 요청의 출처 — 감사 IP와 이 요청 세션의 rev */
export interface WriteOrigin { ip: string | null; rev: number | null }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const notFound = () => fail('NOT_FOUND');

/** 지금 DB의 실행자 — 권한 하나라도 없으면 403 FORBIDDEN_STALE_PERMISSION(가드 뒤 회수) */
export async function freshMe(q: Q, actor: Actor, pids: readonly PermId[]) {
  const { ctx, users } = await loadRulesCtx(q);
  const me = users.get(actor.id);
  if (!me || !pids.every((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
  return { rctx: ctx, me, names: new Map([...users.values()].map((u) => [u.id, u.name])) };
}

/** 쓰기 재검사 — 실행자 행을 잡고 세션 rev(다르면 401 SESSION_REVOKED) · 권한 */
export async function freshWriter(tx: DbTx, actor: Actor, origin: WriteOrigin, pids: readonly PermId[]) {
  await tx.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
  const { ctx, users } = await loadRulesCtx(tx);
  const me = users.get(actor.id);
  if (!me || origin.rev === null || me.sessRev !== origin.rev) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
  if (!pids.every((p) => canUser(baseCtx(), me, p))) throw fail('FORBIDDEN_STALE_PERMISSION');
  return { rctx: ctx, me };
}

/** 묶음 읽기 — view = 자기 것 또는 excel.viewall, own = 올린 사람만. 잠금은 쓰기 트랜잭션에서.
 * 잠금은 FOR NO KEY UPDATE — worker 검증 트랜잭션의 행 INSERT가 외래 키로 묶음 행에 FOR KEY SHARE를 마감까지 쥐므로, FOR UPDATE면 검증 중 취소가
 * 검증이 끝날 때까지 기다린 뒤 rev가 어긋난다(T-P3-117). 묶음 id는 바꾸지 않으니 이 잠금으로 충분하고, 쓰기끼리는 그대로 서로 기다린다.
 */
export async function batchFor(q: Q, me: Actor, id: string, mode: 'view' | 'own', lock = false): Promise<BatchRow> {
  if (!UUID_RE.test(id)) throw notFound();
  const sel = q.select().from(BT).where(eq(BT.id, id));
  const [b] = lock ? await sel.for('no key update') : await sel;
  if (!b) throw notFound();
  if (b.by !== me.id && (mode === 'own' || !canUser(baseCtx(), me, 'excel.viewall'))) throw notFound();
  return b;
}

/** If-Match = 묶음 rev(따옴표 허용). 없거나 꼴이 틀리면 400 VALIDATION_MALFORMED, 다르면 409 CONFLICT_STALE_REVISION(detail.rev = 지금 rev) */
export function assertRev(b: BatchRow, ifMatch: string | undefined): void {
  const v = (ifMatch ?? '').trim().replace(/^W\//, '').replace(/^"|"$/g, '');
  if (!/^\d+$/.test(v)) throw fail('VALIDATION_MALFORMED', undefined, { field: 'If-Match' });
  if (Number(v) !== Number(b.rev)) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: Number(b.rev) } });
}

/** 상태가 맞지 않으면 409 CONFLICT_STATE(detail.status) */
export function assertStatus(b: BatchRow, ok: readonly DictBatchStatus[]): void {
  if (!ok.includes(b.status)) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
}

/** 감사(업무 변경과 같은 트랜잭션) — 실패하면 그대로 던져 업무도 되돌린다(이 경로 x-errors에는 SERVER_AUDIT_FAILED가 없어 500) */
export async function auditBatch(tx: DbTx, me: Actor, origin: WriteOrigin, a: { act: string; target: string; why: string; before?: AuditValues | null; after?: AuditValues | null }): Promise<void> {
  await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act: a.act, target: a.target, why: a.why, sysCode: null, before: a.before ?? null, after: a.after ?? null });
}

/* ---------- 응답 모양 ---------- */

export interface DictBatchDocDto { id: string; step: string; title: string; part: number; n: number; sub: DictBatchDocSub }
export interface DictBatchDto {
  id: string; no: string; kind: DictBatchKind; mode: DictBatchMode; status: DictBatchStatus; state: string; by: string; byName: string;
  createdAt: string; updatedAt: string; expiresAt: string | null; submittedAt: string | null; rowsTotal: number; rowsDone: number; progress: number;
  counts: DictBatchCounts | null; holdLeft: number; errorCode: string | null; errorMsg: string | null; rev: number; fixRev: number; lastStep: number;
  fileName: string; fileSha256: string; fileBytes: number; fileType: string; encoding: string | null; baselineId: string | null; checkVer: number; dictRev: number;
  parentId: string | null; holdNext: string | null; basketN: number | null; roundTripAt: string | null; docs: DictBatchDocDto[];
  /** 이 묶음이 고정한 기준본 · 범위 밖 행 수(T-P4-002 · F-1271 — 묶음 하나 응답에만) */
  baseline?: DictBaseline | null; outOfScope?: number;
}
export interface DictBatchRowDto {
  n: number; r: number | null; itemId: string | null; itemVer: number | null; values: DictRowValues; st: string; rule: string | null; bad: string | null; why: string;
  probs: string[] | null; doc: string | null; warn: string | null; word: string | null; old: DictRowValues | null; three: Array<{ field: string; base: string; cur: string; file: string }> | null;
  cands: string[] | null; pick: number | null; choice: 'keep' | 'file' | 'unuse' | null; unuseWhy: string | null; fixed: DictRowValues | null;
  /** X-NAMEDUP이 사전의 같은 이름 항목 때문이면 그 항목 ID(BH-excel-import-088 · F-1324) — 그 밖은 null */
  dupOf: string | null;
}

const iso = (d: Date | string | null | undefined): string | null => (d ? (d instanceof Date ? d : new Date(d)).toISOString() : null);

/**
 * 묶음 → 연결 결재 문서(신청 순) — 행 숫자 sub는 문서별 신청 시점 집계(refs docSubs — TP3103-07). 건수 n = 신청 행 수(제목의 n건 — 목업 excel-import createDoc
 * n = 신청 행 + 미사용 행 = sub의 new · chg · pick · conflict · unuse 합). 결재 항목 수와는 코드값에서만 다르다(코드 그룹 하나 = 항목 하나, T-P3-G6F1). sub가 없으면 결재 항목 수
 */
const rowsN = (x: DictBatchDocSub | undefined): number | null => (x ? x.new + x.chg + x.pick + x.conflict + x.unuse : null);

export async function loadDocs(q: Q, ids: readonly string[]): Promise<Map<string, DictBatchDocDto[]>> {
  const out = new Map<string, DictBatchDocDto[]>();
  if (!ids.length) return out;
  const docs = await q.select({ id: D.id, step: D.step, title: D.title, batchId: D.batchId, part: D.batchPart, kind: BT.kind, n: sql<number>`(select count(*)::int from appr.doc_items i where i.doc_id = ${D.id})` })
    .from(D).innerJoin(BT, eq(BT.id, D.batchId)).where(inArray(D.batchId, [...ids])).orderBy(D.createdAt, D.id);
  const subs = await docSubs(q, docs.map((d) => ({ id: d.id, kind: d.kind })));
  for (const d of docs) {
    const list = out.get(d.batchId!) ?? [];
    list.push({ id: d.id, step: d.step, title: d.title, part: Number(d.part ?? 0), n: rowsN(subs.get(d.id)) ?? Number(d.n), sub: subs.get(d.id) ?? { ...EMPTY_SUB } });
    out.set(d.batchId!, list);
  }
  return out;
}

export function toBatchDto(b: BatchRow, byName: string, docs: readonly DictBatchDocDto[]): DictBatchDto {
  const state = dictBatchState({ status: b.status, docs });
  const counts = (b.counts as DictBatchCounts | null) ?? null;
  return {
    id: b.id, no: b.no, kind: b.kind, mode: b.mode, status: b.status, state, by: b.by, byName,
    createdAt: iso(b.createdAt)!, updatedAt: iso(b.updatedAt)!, expiresAt: iso(b.expiresAt), submittedAt: iso(b.submittedAt),
    rowsTotal: b.rowsTotal, rowsDone: b.rowsDone, progress: b.status === 'reading' ? dictBatchProgress(b.rowsDone, b.rowsTotal) : 100,
    counts, holdLeft: dictBatchHoldLeft({ counts, holdNext: b.holdNext, state }), errorCode: b.errorCode, errorMsg: b.errorMsg,
    rev: Number(b.rev), fixRev: b.fixRev, lastStep: b.lastStep, fileName: b.fileName, fileSha256: b.fileSha256, fileBytes: Number(b.fileBytes), fileType: b.fileType,
    encoding: b.encoding, baselineId: b.baselineId, checkVer: b.checkVer, dictRev: Number(b.dictRev), parentId: b.parentId, holdNext: b.holdNext, basketN: b.basketN,
    roundTripAt: iso(b.roundTripAt), docs: [...docs],
  };
}

/** 묶음 하나의 응답(연결 문서 · 올린 사람 이름까지 읽는다). 트랜잭션 연결 하나에서도 쓰므로 질의는 차례로 */
export async function batchDto(q: Q, b: BatchRow): Promise<DictBatchDto> {
  const docs = await loadDocs(q, [b.id]);
  const [u] = await q.select({ name: U.name }).from(U).where(eq(U.id, b.by));
  return { ...toBatchDto(b, u?.name ?? b.by, docs.get(b.id) ?? []), baseline: await baselineDto(q, b.baselineId), outOfScope: await outCount(q, b.id) };
}

/* ---------- 기준본(T-P4-002 · F-1271 · F-1272 — 조각 DictBaseline) ---------- */

type BaselineRow = typeof BL.$inferSelect;
/** 기준본 행 → 응답(범위 이름 · 좁힘은 @neodb/domain — 예전 기록은 저장된 파일 이름으로 반영본인지 확인한다, TP4001-R1) */
export function toBaselineDto(r: BaselineRow, byName: string): DictBaseline {
  const scope = r.scope as DictBaselineScopeRaw, meta = { fileName: r.fileName };
  return {
    id: r.id, kind: r.kind as DictBatchKind, at: iso(r.at)!, by: r.by, byName, itemsN: r.itemsN,
    scopeLabel: dictBaselineScopeLabel(r.kind as DictBatchKind, scope, meta), narrowed: dictBaselineNarrowed(scope, meta),
  };
}
/** 기준본 한 건(이름까지) — 없으면 null */
export async function baselineDto(q: Q, id: string | null): Promise<DictBaseline | null> {
  if (!id) return null;
  const [r] = await q.select({ bl: BL, name: U.name }).from(BL).leftJoin(U, eq(U.id, BL.by)).where(eq(BL.id, id));
  return r ? toBaselineDto(r.bl, r.name ?? r.bl.by) : null;
}
/** 내가 내려받은 이 종류의 가장 최근 기준본(at · id 내림차순) — 없으면 null */
export async function latestBaselineDto(q: Q, by: string, kind: DictBatchKind): Promise<DictBaseline | null> {
  const [r] = await q.select({ bl: BL, name: U.name }).from(BL).leftJoin(U, eq(U.id, BL.by)).where(and(eq(BL.by, by), eq(BL.kind, kind))).orderBy(desc(BL.at), desc(BL.id)).limit(1);
  return r ? toBaselineDto(r.bl, r.name ?? r.bl.by) : null;
}

/** 행 값 칸(desc는 DB 칸 descr) */
export function rowValues(r: Pick<RowRow, 'name' | 'abbr' | 'eng' | 'dom' | 'dg' | 'type' | 'len' | 'scale' | 'descr' | 'grp' | 'v' | 'nm' | 'ord'>): DictRowValues {
  const v: DictRowValues = {};
  const put = (k: keyof DictRowValues, x: string | null) => { if (x !== null && x !== undefined) v[k] = x; };
  put('name', r.name); put('abbr', r.abbr); put('eng', r.eng); put('dom', r.dom); put('dg', r.dg); put('type', r.type); put('len', r.len); put('scale', r.scale);
  put('desc', r.descr); put('grp', r.grp); put('v', r.v); put('nm', r.nm); put('ord', r.ord);
  return v;
}
/** 값 → DB 칸(없는 칸은 null) */
export const valueCols = (v: DictRowValues) => ({
  name: v.name ?? null, abbr: v.abbr ?? null, eng: v.eng ?? null, dom: v.dom ?? null, dg: v.dg ?? null, type: v.type ?? null, len: v.len ?? null, scale: v.scale ?? null,
  descr: v.desc ?? null, grp: v.grp ?? null, v: v.v ?? null, nm: v.nm ?? null, ord: v.ord ?? null,
});

export function toRowDto(r: RowRow): DictBatchRowDto {
  return {
    n: r.n, r: r.r, itemId: r.itemId, itemVer: r.itemVer, values: rowValues(r), st: r.st, rule: r.rule, bad: r.bad, why: r.why, probs: r.probs ?? null, doc: r.doc, warn: r.warn,
    word: r.word, old: (r.old as DictRowValues | null) ?? null, three: unpackThree(r.three).three, cands: r.cands ?? null, pick: r.pick, choice: r.choice,
    unuseWhy: r.unuseWhy, fixed: dictFixedCells(r.fixed as Record<string, string> | null) as DictRowValues | null, dupOf: rowDupOf(r),
  };
}

/**
 * 사전의 같은 이름 항목(BH-excel-import-088 · F-1324 — 조각 DictBatchRow.dupOf · rules DictRowJudgement.dupOf). 저장 행의 대표 문제가
 * checkItem 문구 ‘같은 이름이 사전에 있음({id}) — 변경으로’인 X-NAMEDUP 오류(항목 ID 없는 행)일 때 그 ID, 파일 안 겹침 · 그 밖은 null.
 * 칸을 따로 두지 않고 저장된 판정 문구에서 읽는다(rules와 같은 문구 — 마이그레이션 없음).
 */
const SAME_NAME_RE = /^같은 이름이 사전에 있음\((.+?)\) — 변경으로/;
export function rowDupOf(r: Pick<RowRow, 'st' | 'rule' | 'itemId' | 'why' | 'probs'>): string | null {
  if (r.st !== 'err' || r.rule !== 'X-NAMEDUP' || r.itemId) return null;
  return SAME_NAME_RE.exec(r.probs?.[0] ?? r.why)?.[1] ?? null;
}

/** 분류별 행 수(묶음 counts — 결과 화면 · 이력 · 문서가 같은 값) */
/** 보정 기록(fixed) 내부 표시 — 파일의 항목 ID · 버전(F-1211). '@'로 시작해 dictFixedCells(변경점 · 행 응답)에 나오지 않는다. 보정본 숨김 열이 쓴다 */
export const FILE_ID = '@fileId', FILE_VER = '@fileVer';
/** 보정본 숨김 열의 항목 ID · 버전 — 판정이 바꾼 적이 있으면 그 전 파일 값, 아니면 행 값 */
export function fileItemOf(r: { itemId: string | null; itemVer: number | null; fixed: unknown }): { id: string | null; ver: number | null } {
  const f = (r.fixed ?? {}) as Record<string, string>;
  if (!(FILE_ID in f)) return { id: r.itemId, ver: r.itemVer };
  return { id: f[FILE_ID] || null, ver: f[FILE_VER] ? Number(f[FILE_VER]) : null };
}

export async function countRows(q: Q, batchId: string, h: HiddenRows | null = null): Promise<DictBatchCounts> {
  // h = 보는 사람에게 가릴 행(dict-batch-visible) — 주면 보이는 분류로 센다. 저장하는 집계는 주지 않는다. 1 = 첫 열(보이는 분류)로 묶는다
  const rs = await q.select({ st: shownSt(h), n: sql<number>`count(*)::int` }).from(RW).where(and(eq(RW.batchId, batchId), IN_SCOPE, shownOnly(h))).groupBy(sql`1`);
  const c = { new: 0, chg: 0, same: 0, waitSame: 0, waitDiff: 0, conflict: 0, pick: 0, pre: 0, err: 0, missing: 0 } as DictBatchCounts;
  for (const x of rs) c[x.st] = Number(x.n);
  return c;
}

/** 행 몇 개(순번) */
export const rowsByN = (q: Q, batchId: string, ns: readonly number[]) => q.select().from(RW).where(and(eq(RW.batchId, batchId), IN_SCOPE, sql`${RW.n} = any(${sql.param([...ns])}::int[])`)).orderBy(RW.n);
export const allRows = (q: Q, batchId: string) => q.select().from(RW).where(and(eq(RW.batchId, batchId), IN_SCOPE)).orderBy(RW.n);
/** 기준본 범위 밖 행(st 'out' — 0035 · applyScope) — 보정본 파일에만 쓴다 */
export const outRows = (q: Q, batchId: string) => q.select().from(RW).where(and(eq(RW.batchId, batchId), sql`${RW.st} = 'out'`)).orderBy(RW.n);
/** 기준본 범위 밖 행 수(DictBatch.outOfScope) */
export async function outCount(q: Q, batchId: string): Promise<number> {
  const [r] = await q.select({ n: sql<number>`count(*)::int` }).from(RW).where(and(eq(RW.batchId, batchId), sql`${RW.st} = 'out'`));
  return Number(r?.n ?? 0);
}
