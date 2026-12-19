/**
 * 사전 엑셀 일괄(T-P3-103) — 묶음 조회 · 행 쪽 · 열 매핑 · 보정(자동 수정 · 찾아 바꾸기 서버 검증) · 신청 계획 · 신청 · 다시 검증 · 바구니 · 버리기.
 * 계약: packages/api-client/contract/fragments/dict-batch.openapi.json(T-P3-101). 화면: docs/ux/mockups/excel-import.html · 07-dict-excel-roundtrip.
 * 판정은 모두 같은 함수(rules classifyDictRow(s) — 결재 재검사와 같은 checkItem, 07 E3). 읽기 · 판정은 worker(T-P3-102)가 하고
 * API는 outbox 'intake.read'(payload { dictBatchId }, bizKey dictbatch:<id>:read:<rev>)로 맡긴다.
 * 신청 = 한 트랜잭션(설계 §13.4 · approval 소유): 묶음 잠금 → 토큰 다시 계산 → 재판정 → ApprovalsService.createDict(같은 트랜잭션 — 예약 · 문서 · 항목 · 감사 · 알림)
 * → 보류 행 dict_batch_holds → 묶음 submitted.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, or, sql, type SQL } from 'drizzle-orm';
import { writeOutbox, type DbTx } from '@neodb/db';
import {
  DICT_BATCH_CALC, DICT_BATCH_DRAFT_DAYS, DICT_BATCH_RECHECK_MAX, type DictBatchRecheckBlocked, ERRORS, apprDocKey, dictBatchDocTitle, dictBatchNo, dictBatchStale, dictBatchTokenBody, type Actor, type CheckPolicy, type DictBatchKind,
  type DictRowValues, dictBatchOverlapRows,
} from '@neodb/domain';
import {
  canUser, CODE_NO_SPEC_WHY, codeHasSpec, codeSpecOf, codeValueProblems, codeValuesFrom, dictBatchDocSub, dictBatchRuleOf, abbrAfterEdit, domainNameOf, DICT_DOMAIN_NAME_PARTS, DICT_FIX_088, DICT_FIX_ID_VER, DICT_FIX_NAME_KEEP, dictAbbrMark, dictAbbrMarkSet, dictDomainSnap, dictEditUndoable, dictNameKept, dictUndoRestores, dictRow088, dictRowItem, dictRowNewItem, dictRowRuleField, dictBatchItems, dictBatchPlan, fileValuesOf, packThree, ruleProblems, unpackThree, type DictBatchItem,
  type DictAbbrEdit, type DictAbbrMark, type DictBatchCtx, type DictCodeMeta, type DictPlanRow, type DictRowJudgement, type RulesCtx,
} from '@neodb/rules';
import { baseCtx } from '../auth/guards.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import type { DictRequestItemInput } from '../approvals/approvals-input.js';
import { hiddenCodeSystems, hidesCode } from '../dict/code-groups.js';
import { docsVisibleTo } from '../approvals/approvals.sql.js';
import { IAM_USERS_LOCK_KEY } from '../iam/users.service.js';
import { changedSince, currentBasis, endedWaitDocs, judgeBatchRows, judgeBatchRowsYielding, loadBatchJudge, rowName, type KeptParents, type StoredRow } from './dict-batch-ctx.js';
import {
  badFormat, encodeListCursor, parseBasket, parseFixes, parseListQuery, parseMapping, parseRevalidate, parseRowsQuery, parseSubmit, type FixEdit,
} from './dict-batch-input.js';
import { verifyBatch } from './dict-batch-verify.js';
import { hiddenRows, isHiddenRow, isIdHidden, shownOnly, shownRows, shownSt, visibleCodeIdsByName, type HiddenRows } from './dict-batch-visible.js';
import {
  BT, FILE_ID, FILE_VER, HD, IN_SCOPE, RW, allRows, assertRev, assertStatus, auditBatch, batchDto, batchFor, countRows, freshMe, freshWriter, loadDocs, rowDupOf, rowValues, rowsByN, toBatchDto, toRowDto,
  valueCols, type BatchRow, type DictBatchDto, type DictBatchRowDto, type RowRow, type WriteOrigin,
} from './dict-batch.sql.js';

/** worker intake/wake.ts와 같은 이름 — outbox를 넣은 트랜잭션이 커밋되면 worker가 바로 전달한다 */
export const OUTBOX_WAKE_CHANNEL = 'neodb_outbox_wake';
const DAY = 86_400_000;

/** 검증 토큰 = sha256(domain dictBatchTokenBody) — 파일 + 기준본 + 사전 세대 + 검수 기준 판 + 보정 판 */
export const batchToken = (b: Pick<BatchRow, 'fileSha256' | 'kind' | 'mode' | 'baselineId' | 'fixRev'>, basis: { checkVer: number; dictRev: number }): string =>
  createHash('sha256').update(dictBatchTokenBody({ fileSha256: b.fileSha256, kind: b.kind, mode: b.mode, baselineId: b.baselineId, checkVer: basis.checkVer, dictRev: basis.dictRev, fixRev: b.fixRev })).digest('hex');

/** 읽기 맡기기 — 묶음 status reading + outbox(같은 트랜잭션, 102와 맞춘 이름) */
export async function queueRead(tx: DbTx, batchId: string, rev: number): Promise<void> {
  await writeOutbox(tx, { bizKey: `dictbatch:${batchId}:read:${rev}`, topic: 'intake.read', payload: { dictBatchId: batchId } });
  await tx.execute(sql`select pg_notify(${OUTBOX_WAKE_CHANNEL}, ${batchId})`);
}

const toStored = (r: RowRow): StoredRow => ({
  n: r.n, r: r.r, itemId: r.itemId, itemVer: r.itemVer, values: rowValues(r), st: r.st, rule: r.rule, bad: r.bad, why: r.why, pick: r.pick, choice: r.choice, unuseWhy: r.unuseWhy, three: r.three,
  ...(dictRowNewItem(r.itemId, r.fixed) ? { newItem: true } : {}),
  // 되살린 도메인명은 다시 계산하지 않는다(F-1390 — 도메인명 유지 표시)
  ...(dictNameKept(r.fixed) ? { keepName: true } : {}),
  // 저장된 도메인명은 적힌 값 그대로 판정한다(TP4002c-01 — 파일 이름이 계산 값과 다르면 D-NAMERULE 유지). 구성 칸을 싣는 편집만 다시 계산(fix)
  nameAsIs: true,
});

/** 판정 → 행 칸(값 · 분류 · 문구) */
/**
 * 고른 분해 후보 — 후보 목록은 앞 판정 것을 남긴다(고른 뒤 classifyDictRow는 cands를 돌려주지 않는다). 이름을 바꿔 후보가 없어졌으면 그대로 둔다.
 * 연산과 후보 선택은 따로(TP3103-03): 신규 용어는 분류 pick(rules dictBatchPlan이 st pick && pick != null을 ‘고른 후보’ 신청으로 센다),
 * 기존 용어(변경 chg · 파일 값을 고른 충돌 conflict)는 분류 그대로 — 결재 항목이 변경(기존 ID · 현재 버전 curVer)으로 남고, 고른 분해는 판정 parts · pick 칸에 남는다.
 */
export const keepPick = (j: DictRowJudgement, pick: number | null, cands: string[] | null): DictRowJudgement => {
  if (pick == null || !cands || cands.length < 2 || j.cands) return j;
  if (j.st === 'new') return { ...j, st: 'pick', cands };
  if (j.st === 'chg' || j.st === 'conflict') return { ...j, cands };
  return j;
};

export const judgedCols = (j: DictRowJudgement) => ({
  ...valueCols(j.values), st: j.st, rule: j.rule, bad: j.bad, why: j.why, probs: j.probs, doc: j.doc, warn: j.warn, word: j.word,
  old: (j.old as Record<string, string> | null) ?? null, three: packThree(j), cands: j.cands,
});

/** 계획 행(판정 + 저장 선택) */
type PlanRow = DictPlanRow & { warn: string | null; waitDoc: string | null; word: string | null };

const toPlanRow = (j: DictRowJudgement, s: StoredRow): PlanRow => ({
  n: j.n, r: j.r, st: j.st, itemId: j.itemId, itemVer: j.itemVer, curVer: j.curVer, parts: j.parts, values: j.values,
  choice: s.choice, pick: s.pick, unuseWhy: s.unuseWhy, warn: j.warn, waitDoc: j.waitDoc, word: j.word,
});

/** 결재 재검사 막힘 409 문구(조각 dictBatchesSubmit recheckBlocked 예) */
export const RECHECK_BLOCKED_MSG = '신청하지 않았습니다. 결재 재검사에서 막힐 항목이 있습니다. 그 행을 고친 뒤 다시 신청하세요';
/** 막힌 항목(이름 · 문제) · 오류로 돌릴 행(n → 막는 문제) */
type RecheckHit = { items: Array<{ name: string; problems: string[] }>; rows: Map<number, Array<{ f?: string; msg: string }>> };

/**
 * 결재 신청의 신청 검사 막음(approvals itemCheckFail — 400 VALIDATION_FORMAT field items, detail.items = [{ key, problems }])을 묶음 행으로 옮긴다.
 * 항목 key → 그 항목이 된 행(단어 · 도메인 · 용어 = 한 행, 코드값 = 그 코드 그룹의 신청 행). 그 밖의 오류면 null(그대로 던진다)
 */
export function recheckHits(e: unknown, kind: DictBatchKind, items: readonly DictBatchItem[], rows: readonly PlanRow[]): RecheckHit | null {
  if (!(e instanceof AppError) || e.getStatus() !== 400) return null;
  const body = e.getResponse() as { code?: string; field?: string; detail?: { items?: Array<{ key: string; problems: Array<{ f?: string; msg: string; lvl: string }> }> } };
  if (body.code !== 'VALIDATION_FORMAT' || body.field !== 'items' || !body.detail?.items?.length) return null;
  const byKey = new Map(items.map((it) => [it.key, it]));
  const byR = new Map(rows.filter((x) => x.r != null).map((x) => [x.r!, x.n]));
  const out: RecheckHit = { items: [], rows: new Map() };
  for (const b of body.detail.items) {
    const it = byKey.get(b.key);
    const blocks = b.problems.filter((p) => p.lvl === 'block').map((p) => ({ f: p.f, msg: p.msg }));
    if (!it || !blocks.length) continue;
    out.items.push({ name: it.name, problems: blocks.map((p) => p.msg) });
    const ns = kind === 'code'
      ? rows.filter((x) => (x.values.grp ?? '').trim() === it.name).map((x) => x.n)
      : it.rows.map((r) => byR.get(r)).filter((n): n is number => n != null);
    for (const n of ns) out.rows.set(n, blocks);
  }
  return out.items.length ? out : null;
}

/** 바꿀 수 있는 묶음 — 임시 저장(ready), 또는 신청 뒤 마지막 문서가 반려 · 회수(보완 — 고쳐 다시 신청, MD-21) */
const reopenable =(b: BatchRow, docs: ReadonlyArray<{ step: string }>) =>
  b.status === 'ready' || (b.status === 'submitted' && ['rejected', 'withdrawn'].includes(docs[docs.length - 1]?.step ?? ''));

const notVerified = (b: BatchRow, reason?: string, hidden = 0) => fail('CONFLICT_STATE', { action: '확인' }, { detail: { status: b.status, ...(reason ? { reason } : {}), ...partialOf(hidden) } });
/** 볼 수 없어 뺀 행이 있음(F-1218) — 몇 행인지는 알리지 않는다 */
const partialOf = (hidden: number): { partial?: true } => (hidden ? { partial: true } : {});
/**
 * 신청 계획이 고른 행에 이 사람이 못 보는 코드가 있나(TP3055-02 · 재리뷰 2 신규 01) — 저장된 판정 · 선택으로 계획 함수(dictBatchPlan)를 그대로 돌려
 * 고른 행(신청 · 미사용 신청 · 보류)만 본다. 제외(오류 · 고르지 않은 후보 · 동일 · 무시한 빠짐 …)는 계획에서 빠지므로 보지 않는다 — 고르는 조건을 여기 따로 적지 않아
 * 계획과 어긋나지 않는다. 행 모양은 재판정(judgeAll)과 같다: 못 보는 코드의 ‘빠짐’ 행은 없는 행(shownRows), 파일에 있는 행은 저장 판정 그대로. 가리는 조건은 규칙 A(isHiddenRow).
 * 재판정은 못 보는 행을 오류로 바꿔 바뀐 행 번호(409)를 주므로 그보다 먼저 이 판정으로 공용 404.
 * 판정 기준은 저장된 판정의 코드 ID(신청 당시 고른 코드 — 규칙 A, 재리뷰 3 신규 02)다. 이름으로 다시 찾지 않으므로 고른 공개 코드가 미사용이 돼도 같은 이름의
 * 전용 코드가 있든 없든 여기를 지나 같은 409(사전이 바뀜)가 된다. 계획에서 빠진 가려진 행은 재판정의 바뀐 행에서도 빠진다(judgeAll hid — 신규 03).
 */
/**
 * 응답 batch.counts를 이 사람이 보는 분류로(F-1210) — 묶음 보기(get)와 같은 규칙: 못 보는 코드 행은 세지 않는다(hiddenRows · countRows).
 * 저장된 counts(모든 행)는 그대로 두고 응답만 바꾼다. 가릴 행이 없거나 집계가 없으면 그대로
 */
async function shownCounts<T extends Pick<DictBatchDto, 'counts'>>(q: Db | DbTx, rctx: RulesCtx, me: Actor, b: BatchRow, dto: T): Promise<T> {
  if (!dto.counts) return dto;
  const h = await hiddenRows(q, rctx, me, b);
  return h ? { ...dto, counts: await countRows(q, b.id, h) } : dto;
}

async function plansHiddenCode(q: DbTx, rctx: RulesCtx, me: Actor, b: BatchRow): Promise<boolean> {
  const h = await hiddenRows(q, rctx, me, b);
  if (!h) return false;
  const rows = (await allRows(q, b.id)).filter((r) => r.st !== 'missing' || !isHiddenRow(h, r));
  const p = dictBatchPlan(rows.map((r) => ({ ...toStored(r), st: r.st as DictPlanRow['st'], curVer: r.itemVer, grp: r.grp })));
  // 고른 행은 저장된 항목 ID로 가린 행만 본다(isIdHidden — 재리뷰 4 신규 04): 이름으로 가린 행은 동명 전용 코드가 없을 때와 똑같이 재판정 · 409로 간다
  return [...p.sub, ...p.unuse, ...p.hold].some((r) => isIdHidden(h, r));
}

@Injectable()
export class DictBatchService {
  constructor(@InjectDb() private readonly db: Db, private readonly approvals: ApprovalsService) {}

  /* ---------- 조회 ---------- */

  /** 재검증 필요 — 임시 저장(ready) 묶음만 지금 검수 기준 판 · 사전 세대와 견준다. 목록 · 상세가 같은 판정(F-1025) */
  private staleOf(b: BatchRow, basis: Parameters<typeof dictBatchStale>[1] | null): ReturnType<typeof dictBatchStale> {
    return b.status === 'ready' && basis ? dictBatchStale({ checkVer: b.checkVer, dictRev: Number(b.dictRev) }, basis) : null;
  }

  async list(actor: Actor, raw: Record<string, unknown>): Promise<{ items: Array<DictBatchDto & { stale: ReturnType<typeof dictBatchStale> }>; nextCursor: string | null }> {
    const q = parseListQuery(raw);
    const { me, names, rctx } = await freshMe(this.db, actor, ['dict.view']);
    if (q.who === 'all' && !canUser(baseCtx(), me, 'excel.viewall')) {
      throw fail('FORBIDDEN', { roles: 'DA', action: '다른 사람의 엑셀 업로드 보기' }, { detail: { perm: 'excel.viewall' } });
    }
    const createdUs = sql<string>`to_char(${BT.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
    const where: SQL[] = [];
    if (q.who === 'me') where.push(eq(BT.by, me.id));
    if (q.kind) where.push(eq(BT.kind, q.kind));
    if (q.cursor) where.push(sql`(${BT.createdAt}, ${BT.id}) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::uuid)`);
    const rows = await this.db.select({ b: BT, us: createdUs }).from(BT).where(where.length ? and(...where) : undefined).orderBy(desc(BT.createdAt), desc(BT.id)).limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    const docs = await loadDocs(this.db, page.map((r) => r.b.id));
    // 지금 기준은 쪽마다 한 번만 읽는다(묶음마다 질의하지 않음)
    const basis = page.some((r) => r.b.status === 'ready') ? await currentBasis(this.db) : null;
    const last = page[page.length - 1];
    const items: Array<DictBatchDto & { stale: ReturnType<typeof dictBatchStale> }> = [];
    for (const r of page) items.push({ ...(await shownCounts(this.db, rctx, me, r.b, toBatchDto(r.b, names.get(r.b.by) ?? r.b.by, docs.get(r.b.id) ?? []))), stale: this.staleOf(r.b, basis) });
    return {
      items,
      nextCursor: rows.length > q.limit && last ? encodeListCursor(last.us, last.b.id) : null,
    };
  }

  async get(actor: Actor, id: string) {
    const { me, rctx } = await freshMe(this.db, actor, ['dict.view']);
    const b = await batchFor(this.db, me, id, 'view');
    const h = await hiddenRows(this.db, rctx, me, b);
    const hm = b.headerMap as Record<string, unknown>;
    const headerMap = Array.isArray(hm?.columns) ? { columns: hm.columns, missing: hm.missing ?? [], req: hm.req ?? '', legacy: hm.legacy === true } : null;
    const stale = this.staleOf(b, b.status === 'ready' ? await currentBasis(this.db) : null);
    const batch = await batchDto(this.db, b);
    // 집계도 행 목록과 같은 ‘보이는 분류’로
    return { batch: h && batch.counts ? { ...batch, counts: await countRows(this.db, b.id, h) } : batch, headerMap, stale };
  }

  async listRows(actor: Actor, id: string, raw: Record<string, unknown>): Promise<{ items: DictBatchRowDto[]; nextCursor: string | null; total: number }> {
    const q = parseRowsQuery(raw);
    const { me, rctx } = await freshMe(this.db, actor, ['dict.view']);
    const b = await batchFor(this.db, me, id, 'view');
    // 거르기 · 전체 수 · 쪽은 저장된 분류가 아니라 이 사람에게 보이는 분류로(T-P3-902 수정 2)
    const h = await hiddenRows(this.db, rctx, me, b);
    const where: Array<SQL | undefined> = [eq(RW.batchId, b.id), shownOnly(h)];
    if (q.st.length) where.push(h ? inArray(shownSt(h), q.st) : inArray(RW.st, q.st));
    if (q.q) {
      const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(or(sql`${RW.name} ilike ${like}`, sql`${RW.abbr} ilike ${like}`, sql`${RW.v} ilike ${like}`, sql`${RW.nm} ilike ${like}`, sql`${RW.grp} ilike ${like}`)!);
    }
    where.push(IN_SCOPE); // 기준본 범위 밖 행(applyScope)은 목록에 없다
    const [{ total }] = (await this.db.select({ total: sql<number>`count(*)::int` }).from(RW).where(and(...where))) as [{ total: number }];
    const rows = await this.db.select().from(RW).where(and(...where, gt(RW.n, q.after))).orderBy(RW.n).limit(q.limit + 1);
    const page = rows.slice(0, q.limit);
    return { items: shownRows(h, page).map(toRowDto), nextCursor: rows.length > q.limit ? String(page[page.length - 1]!.n) : null, total: Number(total) };
  }

  /* ---------- 열 매핑 ---------- */

  async updateMapping(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<DictBatchDto> {
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.view']);
      // 자기 묶음만 — excel.viewall은 보기뿐이라 남의 묶음은 다른 쓰기처럼 404(A-2 · T-P3-055)
      const b = await batchFor(tx, me, id, 'own', true);
      const overrides = parseMapping(raw, b.kind);
      assertStatus(b, ['ready', 'failed']);
      // 이어 간 묶음(보류 행 다시 검증)은 파일을 읽지 않는다 — 열 매핑을 바꾸면 복사해 온 행이 지워져 되살릴 수 없으므로 막는다(T-P3-111)
      if (b.parentId) throw fail('CONFLICT_STATE', { action: '열 매핑' }, { detail: { status: b.status, reason: 'holdsOnly' } });
      assertRev(b, ifMatch);
      const rev = Number(b.rev) + 1;
      // 다시 읽는다 — 앞 판정 행 · 보류를 지우고 worker가 새 매핑으로 다시 적재한다
      await tx.delete(RW).where(eq(RW.batchId, b.id));
      const [nb] = await tx.update(BT).set({
        headerMap: { ...(b.headerMap as Record<string, unknown>), overrides }, status: 'reading', rowsDone: 0, counts: null, errorCode: null, errorMsg: null, token: null, rev, updatedAt: new Date(),
      }).where(eq(BT.id, b.id)).returning();
      await queueRead(tx, b.id, rev);
      await auditBatch(tx, me, origin, { act: '엑셀 일괄 열 매핑', target: `${b.no}(${b.fileName})`, why: `열 ${Object.keys(overrides).length}개 지정`, after: { overrides } });
      return batchDto(tx, nb!);
    });
  }

  /* ---------- 보정(고치기 · 자동 수정 · 찾아 바꾸기 · 후보 · 선택 · 되돌리기) ---------- */

  async fix(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin) {
    const input = parseFixes(raw);
    const run = async (tx: DbTx) => {
      const { me, rctx } = await freshWriter(tx, actor, origin, ['dict.request']);
      const b = await batchFor(tx, me, id, 'own', true);
      const docs = (await loadDocs(tx, [b.id])).get(b.id) ?? [];
      if (!reopenable(b, docs)) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
      assertRev(b, ifMatch);
      const rows = await rowsByN(tx, b.id, input.edits.map((e) => e.n));
      const byN = new Map(rows.map((r) => [r.n, r]));
      // 보는 판정(건너뛰는 이유 · 응답)은 보이는 모양으로, 저장은 저장된 행에
      const h = await hiddenRows(tx, rctx, me, b);
      const seen = new Map(shownRows(h, rows).map((r) => [r.n, r]));
      const skipped: Array<{ n: number; why: string }> = [];
      const work: FixWork[] = [];
      for (const e0 of input.edits) {
        let e = e0;
        const row0 = byN.get(e.n), view = seen.get(e.n);
        if (!row0 || !view) { skipped.push({ n: e.n, why: '없는 행' }); continue; }
        // 결재 대기 행의 되돌리기 판정(TP4002c-R03 수정 4)은 아래에서 이력에 없는 이름을 빼기 **전**, 요청 그대로를 편집 전 상태 덩어리와 비교한다
        const restoresTop = undoRestoresTop(b.kind, row0, e0, input.source === 'undo');
        // 실행 취소가 보낸 도메인명(TP4002c-03 · 04) — 서버 기록(@abbrPrev)에 그 이름의 칸이 있으면 기록과 맞는 되돌리기.
        //   구성 칸을 함께 보냈는데 기록에 없으면(기록 상한을 넘긴 옛 작업 등) 이름은 빼고 구성 칸만 되돌려 다시 계산한다
        const undoName = input.source === 'undo' && b.kind === 'domain' && !!e.values && 'name' in e.values;
        const histName = undoName && dictAbbrMark(row0.fixed).prev.some((x) => x.name !== undefined && x.name === (e.values!.name ?? ''));
        if (undoName && !histName && partsSent(e)) {
          const rest = { ...e.values! };
          delete rest.name;
          e = { ...e, values: rest };
        }
        // 편집 전 이름 유지 상태(TP4002c-03) — 유지 표시가 켜졌거나, 적힌 이름이 계산 값과 달라 D-NAMERULE로 그대로 판정한 행
        const keep0 = dictNameKept(row0.fixed) || (row0.rule === 'D-NAMERULE' && row0.bad === 'name' && !!row0.name && row0.name !== domainNameOf(rowValues(row0)));
        // 결재 대기 행의 되돌리기(TP4002c-R04 · R03 — 수정 3 원인 점검): 그 행 맨 끝 기록 칸의 편집 전 상태 덩어리(이름 · 약어 · 구성 칸 · 이름 유지)와
        //   정확히 같은 요청만 받는다 — 다른 값 · 후보 · 선택 · ID · 이력에 없는 이름이 섞이거나 덩어리와 다르면 결재 대기 제한 그대로(rules dictUndoRestores)
        const waitUndo = restoresTop && (view.st === 'waitSame' || view.st === 'waitDiff');
        const why = skipWhy(b.kind, view, e, input.source === 'undo', waitUndo);
        if (why) { skipped.push({ n: e.n, why }); continue; }
        // 항목 ID 바꾸기(T-P4-101 · F-1324): null = 지우고 새 항목으로(BH-excel-import-087), 문자열 = 사전의 같은 이름 항목 변경으로(088 — 그 행의 dupOf만, 아니면 400)
        let row = row0;
        // 087 되돌리기(F-1390): 지운 원래 ID(fixed.id — 파일의 항목 ID)를 실행 취소로 다시 붙인다 — 그 ID만, 버전도 함께 되살린다
        const fileId0 = ((row0.fixed as Record<string, string> | null) ?? {}).id;
        const restoreId = input.source === 'undo' && typeof e.itemId === 'string' && !row0.itemId && !!fileId0 && e.itemId === fileId0;
        if (e.itemId !== undefined) {
          if (b.kind === 'code') throw badFormat('itemId', '코드값 행의 항목 ID는 코드 그룹이 정합니다');
          if (e.itemId === null) {
            // 지우기(TP4002b-02)는 같은 항목 ID가 겹친 행(X-DUPID — 087)과, 기존 항목 변경으로 바꾼 행의 되돌리기(088로 붙인 ID — fixed.id = '' · 목업 undo)만
            //   088 표시(@088 — R02)는 파일 ID로 다시 붙여 fixed.id가 지워진 행(087로 지운 뒤 088)도 되돌리기를 받으려고 따로 남긴다
            const undo088 = !!row0.itemId && ((row0.fixed as Record<string, string> | null)?.id === '' || dictRow088(row0.fixed));
            if (view.rule !== 'X-DUPID' && !undo088) throw badFormat('itemId', '항목 ID는 같은 ID가 겹친 행(X-DUPID)이나 기존 항목 변경으로 바꾼 행에서만 지울 수 있습니다');
          } else if (!restoreId && e.itemId !== rowDupOf(view)) throw badFormat('itemId', '이 행의 같은 이름 사전 항목(dupOf)만 고를 수 있습니다');
          if (e.itemId !== row0.itemId) {
            const ver0 = Number(((row0.fixed as Record<string, string> | null) ?? {})[DICT_FIX_ID_VER]);
            row = { ...row0, itemId: e.itemId, itemVer: restoreId && Number.isInteger(ver0) ? ver0 : null };
          }
        }
        const values = { ...rowValues(row) };
        // 자동 병합한 칸의 파일 값(TP3111-01) — fixed(파일 값)에 병합 값이 아니라 파일 값을 남긴다
        const fileVals = fileValuesOf(values, row.three);
        let fixed: Record<string, string> = { ...((row.fixed as Record<string, string> | null) ?? {}) };
        if (row !== row0) {
          // 항목 ID를 바꾼 기록(TP4002b-02): fixed.id = 파일의 항목 ID(없으면 '') — 새 항목 의도(rules dictRowNewItem)가 다음 판정 · 다시 검증에도 남는다. 파일 값으로 돌아오면 지운다
          const fileId = 'id' in fixed ? fixed.id! : (row0.itemId ?? '');
          if (fileId === (row.itemId ?? '')) delete fixed.id; else fixed.id = fileId;
          // 088로 붙인 ID인가(R02) — 원래 파일 ID(fixed.id)와 따로 남긴다. 087 되돌리기로 원래 ID를 되살린 행은 088이 아니다(F-1390)
          if (row.itemId && !restoreId) fixed[DICT_FIX_088] = '1'; else delete fixed[DICT_FIX_088];
          // 지운 파일 ID의 버전(F-1390) — 087 되돌리기가 함께 되살린다. 파일 ID로 돌아오면 지운다
          if (!row.itemId && row0.itemId && fixed.id === row0.itemId && row0.itemVer != null) fixed[DICT_FIX_ID_VER] = String(row0.itemVer);
          // 088로 같은 ID를 다시 붙여도(그 뒤 088 되돌리기 → 087 되돌리기) 최초 087의 버전은 087 되돌리기까지 남긴다(TP4002c-02)
          else if (restoreId) delete fixed[DICT_FIX_ID_VER];
        }
        const changed = new Set<string>();
        for (const [k, v] of Object.entries(e.values ?? {}) as Array<[keyof DictRowValues, string]>) {
          const before = values[k] ?? '';
          if (before === v) continue;
          const orig = k in fixed ? fixed[k]! : (fileVals[k] ?? '');
          if (orig === v) delete fixed[k]; else fixed[k] = orig;
          values[k] = v;
          changed.add(k);
        }
        // 도메인 영문약어명 자동 표시(TP4002b-R03 · R05 — rules abbrAfterEdit 한 규칙, worker 다시 검증과 같다): 자동 표시가 있을 때만 바뀐 분류로 처음부터 다시 짓는다.
        // 사람이 넣으면(자동 값과 같아도) 사람 값, 비우면 자동. 실행 취소는 보낸 앞 값의 편집 전 표시까지 되돌린다(서버가 편집 전 상태를 보정 기록에 남긴다)
        let abbrAuto = false;
        let abbrArgs: FixWork['abbrArgs'];
        if (b.kind === 'domain') {
          const undoable = {
            valuesChanged: changed.size > 0,
            pickChanged: e.pick !== undefined && (e.pick ?? null) !== (row0.pick ?? null),
            choiceChanged: e.choice !== undefined && (e.choice ?? null) !== (row0.choice ?? null),
            itemIdTo: e.itemId !== undefined && e.itemId !== row0.itemId ? e.itemId : undefined,
          };
          const prev = { abbr: rowValues(row0).abbr ?? '', mark: dictAbbrMark(row0.fixed) };
          const edit = {
            abbr: e.values && 'abbr' in e.values ? e.values.abbr ?? '' : undefined, undo: input.source === 'undo',
            // 실행 취소가 보낸 도메인명(계산 칸) — 수정 제안 적용 전 이름(F-1390). 기록에 그 이름이 있을 때만 되살린다
            ...(input.source === 'undo' && e.values && 'name' in e.values ? { name: e.values.name ?? '' } : {}),
            // 맨 끝 기록 칸(덩어리)과 정확히 같은 되돌리기 — 검증에 쓴 그 칸을 꺼낸다(TP4002c-R05)
            ...(restoresTop ? { restores: true } : {}),
            // 화면 되돌리기 기록에 남는 편집만 편집 전 상태 기록 칸을 쓴다(TP4002b-R06 수정 5 — rules dictEditUndoable)
            rec: dictEditUndoable(undoable),
            // 편집 전 상태 덩어리(TP4002c-R04) — 편집마다 이름 · 구성 칸 · 이름 유지 상태를 기록 칸에 함께 남긴다(약어는 칸의 abbr)
            ...(input.source !== 'undo' ? { prevSnap: dictDomainSnap({ ...rowValues(row0), name: row0.name ?? '' }, keep0) } : {}),
          };
          const a = abbrAfterEdit(prev, edit);
          if (edit.name !== undefined) {
            if (a.name === undefined) { skipped.push({ n: e.n, why: '계산 칸은 고치지 않습니다' }); continue; }
            // 이름 · 약어를 편집 전 값 그대로 판정한다(다시 계산 · 다시 짓지 않음)
            values.name = a.name;
            values.abbr = a.input;
          }
          fixed = dictAbbrMarkSet(fixed, a.mark);
          // 도메인명 유지 표시(F-1390): 되살리면 켜고, 구성 칸을 싣는 편집(수정 제안 적용 포함)은 끈다 — 켜진 동안 약어도 저장 값 그대로
          // 되살린 칸의 이름 유지 상태(TP4002c-03)까지 그대로 — 기록 칸이 유지 상태를 함께 남긴다
          if (a.name !== undefined) { if (a.keep) fixed[DICT_FIX_NAME_KEEP] = '1'; else delete fixed[DICT_FIX_NAME_KEEP]; }
          else if (DICT_DOMAIN_NAME_PARTS.some((k) => e.values && k in e.values)) delete fixed[DICT_FIX_NAME_KEEP];
          abbrAuto = dictNameKept(fixed) ? false : a.mark.auto;
          // 판정 뒤 이름만 다시 계산된 편집(수정 제안 적용)이면 편집 전 이름까지 기록 칸에 남긴다(F-1390 — 아래 저장 단계)
          if (input.source !== 'undo') abbrArgs = { prev, edit, undoable, name0: row0.name ?? '', keep0 };
        }
        // ID를 바꾸면 파일 규칙(X-DUPID — bad id)을 남기지 않고 다시 판정한다
        if (row !== row0) changed.add('id');
        work.push({ row, edit: e, values, fixed, changed, abbrAuto, ...(abbrArgs ? { abbrArgs } : {}) });
      }
      // 같은 재판정(07 E3). 파일에서 빠짐 행은 선택 · 사유만 바꾼다
      const judged = new Map<number, DictRowJudgement>();
      const items = new Map<number, Pick<RowRow, 'itemId' | 'itemVer'>>();
      const live = work.filter((w) => w.row.st !== 'missing');
      // 자동 수정 · 찾아 바꾸기: 바꾼 뒤 그 칸이 규칙에 맞지 않으면 건너뜀(목업 FR_SKIP)
      const skipOff = input.source === 'auto' || input.source === 'replace';
      const skipN = new Set<number>();
      /** 함께 다시 판정한 행(고치지 않은 같은 코드 그룹의 행 · 편집을 건너뛴 행) — 판정이 바뀐 것만 저장 · 응답 */
      let coWork: FixWork[] = [];
      if (live.length && b.kind === 'code') {
        // 코드값(T-P3-G6F1 수정 3): 고친 행이 닿은 코드 그룹의 모든 행을 신청 준비(judgeAll)와 같은 판정으로 파일 순서대로 — 건너뛴 편집은 빼고
        const g = await judgeCodeGroups(tx, me, rctx, b, live, skipOff);
        for (const [n, why] of g.skipped) { skipN.add(n); skipped.push({ n, why }); }
        const applied = new Set(live.filter((w) => !skipN.has(w.row.n)).map((w) => w.row.n));
        coWork = g.all.filter((w) => !applied.has(w.row.n));
        g.all.forEach((w, i) => {
          judged.set(w.row.n, g.js[i]!);
          items.set(w.row.n, codeItemOf(w, isHiddenRow(h, w.row), g.codeIds));
        });
      } else if (live.length) {
        const { ctx, inputs, retired } = await loadBatchJudge(tx, me, rctx, b.kind, live.map((w): StoredRow => ({
          ...toStored({ ...w.row, fixed: w.fixed }), values: w.values, pick: pickOf(w), choice: w.edit.choice !== undefined ? w.edit.choice : w.row.choice,
          // 도메인 자동 약어(TP4002b-03 · R03 · R05) — 자동 표시(abbrAfterEdit)가 있으면 바뀐 분류로 처음부터 다시 짓는다
          ...(b.kind === 'domain' && w.abbrAuto ? { abbrAuto: true } : {}),
          // 구성 칸(분류 · 타입 · 길이 · 소수점)을 싣는 편집(수정 제안 적용 포함)은 이름을 다시 계산한다(목업 derive — TP4002c-01)
          nameAsIs: !(b.kind === 'domain' && partsSent(w.edit)),
        })), { baselineId: b.baselineId, fileOf: b.id, changed: new Map(live.map((w) => [w.row.n, w.changed])) });
        assertSameCheck(b, ctx);
        const js = judgeBatchRows(inputs, ctx, retired).map((j, i) => keepPick(j, inputs[i]!.pick ?? null, live[i]!.row.cands));
        // 고치지 않은 행과의 겹침(파일 안 같은 이름) — 묶음 안 다른 행을 본다
        const others = await otherNames(tx, b.id, b.kind, live.map((w) => w.row.n), h);
        js.forEach((j, i) => {
          const inp = inputs[i]!;
          if (j.st !== 'err' && !inp.cur && others.has(rowName(b.kind, j.values))) {
            judged.set(j.n, { ...j, st: 'err', rule: 'X-NAMEDUP', bad: 'name', why: '같이 작성 중인 행과 이름이 겹침', probs: null });
            return;
          }
          judged.set(j.n, j);
        });
        // 기존 항목 변경으로(088) 붙인 ID를 묶음의 다른 행도 쓰면 둘 다 X-DUPID(신청 준비 judgeAll과 같은 판정 — 087로 지운 복사 행에 다시 붙인 경우)
        const idTwins = await sameIdRows(tx, b.id, live.filter((w) => !skipN.has(w.row.n) && w.row.itemId && w.row !== byN.get(w.row.n)).map((w) => ({ n: w.row.n, id: w.row.itemId! })), h);
        const dupWhy = (id: string, r: number | null | undefined) => `같은 항목 ID(${id})가 ${r ?? '—'}행에도 있음 — 행 복사?`;
        for (const t of idTwins) {
          const mine = judged.get(t.n);
          // 파일 규칙 판정(rules classifyDictRow fileRule — 맨 앞에서 끝남)과 같은 모양: 비교 · 경고 · 후보 칸은 비운다
          if (mine) {
            judged.set(t.n, {
              ...mine, st: 'err', rule: 'X-DUPID', bad: 'id', why: dupWhy(t.id, t.other.r), probs: null, dupOf: null,
              old: null, warn: null, three: null, cands: null, doc: null, waitDoc: null, word: null, parts: null,
            });
          }
        }
        const tw = [...new Map(idTwins.filter((t) => t.other.rule !== 'X-DUPID').map((t) => [t.other.n, t] as const)).values()];
        if (tw.length) {
          const tj = await loadBatchJudge(tx, me, rctx, b.kind, tw.map((t) => toStored(t.other)), { baselineId: b.baselineId, fileOf: b.id });
          tj.inputs.forEach((inp, i) => { inp.fileRule = { rule: 'X-DUPID', bad: 'id', why: dupWhy(tw[i]!.id, byN.get(tw[i]!.n)?.r) }; });
          judgeBatchRows(tj.inputs, tj.ctx, tj.retired).forEach((j, i) => {
            judged.set(tw[i]!.other.n, j);
            coWork.push(keepWork(tw[i]!.other));
          });
        }
        // 묶음 안 겹침 오류의 짝(TP4002b-01 · BH-excel-import-123 · 087) — 고친 행과 겹쳐 오류로 저장된 다른 행을 함께 다시 판정한다
        const partners = await overlapPartners(tx, b, live.filter((w) => !skipN.has(w.row.n)).map((w) => ({ before: byN.get(w.row.n)!, after: w.row, j: judged.get(w.row.n) })), h);
        if (partners.rows.length) {
          const pj = await loadBatchJudge(tx, me, rctx, b.kind, partners.rows.map((r) => ({ ...toStored(r), peers: partners.peers.get(r.n) })), {
            baselineId: b.baselineId, fileOf: b.id, changed: new Map(partners.rows.filter((r) => partners.released.has(r.n)).map((r) => [r.n, new Set(['id'])])),
          });
          judgeBatchRows(pj.inputs, pj.ctx, pj.retired).forEach((j, i) => {
            const r = partners.rows[i]!;
            judged.set(r.n, keepPick(j, pj.inputs[i]!.pick ?? null, r.cands));
            coWork.push(keepWork(r));
          });
        }
        // 고친 행끼리 · 짝과 아직 겹치는가(R01 — 겹친 두 행을 한 요청으로 고친 경우): 행 하나로 통과한 고친 행을 같이 신청하는 행(보정 뒤 값)과 다시 판정 — 겹치면 오류 그대로
        const at = new Map(live.map((w, i) => [w.row.n, i] as const));
        for (const [n, peers] of partners.edPeers) {
          const i = at.get(n);
          if (i === undefined || judged.get(n)?.st === 'err') continue;
          const j2 = judgeBatchRows([{ ...inputs[i]!, peers }], ctx, retired)[0]!;
          if (j2.st === 'err') judged.set(n, keepPick(j2, inputs[i]!.pick ?? null, live[i]!.row.cands));
        }
      }
      const coN = new Set(coWork.map((w) => w.row.n));
      const saved: RowRow[] = [];
      for (const w of [...work.filter((x) => !skipN.has(x.row.n)), ...coWork]) {
        const j = judged.get(w.row.n);
        // 함께 다시 판정한 행은 판정이 바뀐 것만 — 값 · 보정 기록은 그대로. 저장된 항목 ID로 가린 행(규칙 A)은 신청 준비도 세지 않으므로 그대로 둔다
        if (coN.has(w.row.n) && (!j || sameJudge(w.row, j) || isIdHidden(h, w.row))) continue;
        if (b.kind !== 'code' && j && skipOff && j.st === 'err' && j.bad && w.changed.has(j.bad)) {
          skipped.push({ n: w.row.n, why: `바꾼 뒤 규칙에 맞지 않음 — ${j.why}` });
          continue;
        }
        // 고친 칸 때문에 다시 계산된 칸(BH-excel-import-075 · F-1300 — 도메인명 · 영문약어명 끝 _{타입}{길이}, 용어 약어)도 고친 칸으로 남긴다:
        // fixed = 파일 값(처음 고칠 때만), 행 값 = 재판정 값. 함께 다시 판정한 행(coWork)은 값이 그대로라 건드리지 않는다
        // 칸 값을 고친 행만 — 후보 선택 · 충돌/빠짐 선택 · 항목 ID 바꾸기는 선택일 뿐 고친 칸이 아니다(F-1350 · MD-09, 목업 후보 선택 = choice만)
        if (j && !coN.has(w.row.n) && Object.keys(w.edit.values ?? {}).length) {
          const fileVals = fileValuesOf(rowValues(w.row), w.row.three) as Record<string, string | undefined>;
          for (const [k, v] of Object.entries(j.values as Record<string, string | undefined>)) {
            if (w.changed.has(k) || (v ?? '') === ((w.values as Record<string, string | undefined>)[k] ?? '')) continue;
            const orig = k in w.fixed ? w.fixed[k]! : (fileVals[k] ?? '');
            if (orig === (v ?? '')) delete w.fixed[k]; else w.fixed[k] = orig;
          }
        }
        // 도메인명이 바뀐 편집(수정 제안 적용 — F-1390, 구성 칸 편집 — TP4002c-03): 화면 되돌리기가 앞 이름을 보내므로 편집 전 이름 · 약어 · 표시 · 이름 유지 상태를 기록 칸에 남긴다(rules dictEditUndoable nameChanged)
        //   구성 칸 편집이 이름 유지 상태를 끄면 다시 계산한 이름이 앞 이름과 같아도 기록한다(TP4002c-R02 — 분류 수량 → 건수로 건수N5 그대로)
        if (j && w.abbrArgs && !coN.has(w.row.n) && ((j.values.name ?? '') !== w.abbrArgs.name0 || (w.abbrArgs.keep0 && partsSent(w.edit)))) {
          const { prev, edit, undoable, name0, keep0 } = w.abbrArgs;
          w.fixed = dictAbbrMarkSet(w.fixed, abbrAfterEdit(prev, { ...edit, rec: dictEditUndoable({ ...undoable, nameChanged: true }), prevName: name0, prevKeep: keep0 }).mark);
        }
        // F-1211 — 코드값 판정이 항목 ID · 버전을 바꾸면(코드 칸을 다른 코드로) 파일의 값을 보정 기록 내부 표시(@fileId · @fileVer — dictFixedCells가 숨김)에 처음 한 번 남긴다.
        //   보정본 숨김 열은 이 값(파일 값 그대로 — 07 E4). 행의 항목 ID는 판정 값 그대로(계획 · 가림 규칙 A가 쓴다)
        const it = items.get(w.row.n);
        if (it && (it.itemId !== w.row.itemId || it.itemVer !== w.row.itemVer) && !(FILE_ID in w.fixed)) {
          w.fixed = { ...w.fixed, [FILE_ID]: w.row.itemId ?? '', [FILE_VER]: w.row.itemVer == null ? '' : String(w.row.itemVer) };
        }
        const next: RowRow = {
          ...w.row, ...it, ...(j ? judgedCols(j) : valueCols(w.values)),
          pick: pickOf(w), choice: w.edit.choice !== undefined ? w.edit.choice : w.row.choice,
          unuseWhy: w.edit.unuseWhy !== undefined ? w.edit.unuseWhy : w.row.unuseWhy, fixed: Object.keys(w.fixed).length ? w.fixed : null,
        };
        saved.push(next);
      }
      // 미리보기(자동 수정 · 찾아 바꾸기 전후)는 고칠 행만 — 함께 다시 판정한 행은 저장할 때 응답에 싣는다
      const out: DictBatchRowDto[] = shownRows(h, input.preview ? saved.filter((r) => !coN.has(r.n)) : saved).map(toRowDto);
      if (input.preview) return { rev: Number(b.rev), fixRev: b.fixRev, counts: await countRows(tx, b.id, h), rows: out, skipped };
      for (const r of saved) {
        const { batchId: _b, n: _n, ...set } = r;
        await tx.update(RW).set(set).where(and(eq(RW.batchId, b.id), eq(RW.n, r.n)));
      }
      const counts = await countRows(tx, b.id);
      const fixRev = b.fixRev + (saved.length ? 1 : 0);
      const rev = Number(b.rev) + 1;
      const now = new Date();
      await tx.update(BT).set({
        counts, fixRev, rev, updatedAt: now, expiresAt: new Date(now.getTime() + DICT_BATCH_DRAFT_DAYS * DAY), lastStep: 5,
        token: batchToken({ ...b, fixRev }, { checkVer: b.checkVer, dictRev: Number(b.dictRev) }),
      }).where(eq(BT.id, b.id));
      await auditBatch(tx, me, origin, {
        act: '엑셀 일괄 보정', target: `${b.no}(${b.fileName})`, why: `${input.source} · 행 ${saved.length}건${skipped.length ? ` · 건너뜀 ${skipped.length}건` : ''}`,
        after: { source: input.source, rows: saved.map((r) => r.n).slice(0, 200), fixRev },
      });
      return { rev, fixRev, counts: h ? await countRows(tx, b.id, h) : counts, rows: out, skipped };
    };
    return this.db.transaction(run);
  }

  /* ---------- 신청 계획 ---------- */

  /** 전체 재판정(파일에서 빠짐 행은 저장 선택 그대로, 현재 버전만 다시 읽는다) → 계획 행 */
  private async judgeAll(q: Db | DbTx, me: Actor, rctx: RulesCtx, b: BatchRow, excludeDocId?: string) {
    const rows = await allRows(q, b.id);
    const live = rows.filter((r) => r.st !== 'missing');
    const h = await hiddenRows(q, rctx, me, b);
    const missing = shownRows(h, rows.filter((r) => r.st === 'missing'));
    const stored = live.map(toStored);
    const { ctx, inputs, codeIds, codeParents, codeKept, retired, cur } = await loadBatchJudge(q, me, rctx, b.kind, stored, { by: b.by, baselineId: b.baselineId, excludeDocId, extraIds: missing.map((r) => r.itemId!).filter(Boolean) });
    const js = (await judgeBatchRowsYielding(inputs, ctx, retired)).map((j, i) => keepPick(j, stored[i]!.pick, live[i]!.cands));
    // 결재 재검사가 오류로 저장한 행(TP4002b-01 · BH-excel-import-123) — 행 하나 재판정은 같이 신청하는 행과의 겹침을 못 봐 늘 ‘판정 변경’이 된다.
    // 저장 오류인데 행 하나로는 통과하는 행은 같이 신청하는 다른 행(오류 아닌 행 + 그런 행끼리)을 peers로 다시 본다 — 아직 겹치면 오류 그대로(신청 때 재검사 막힘)
    if (b.kind !== 'code') {
      const again = js.flatMap((j, i) => (live[i]!.st === 'err' && j.st !== 'err' && !['X-DUPID', 'X-ZERO'].includes(live[i]!.rule ?? '') ? [i] : []));
      if (again.length) {
        const ag = new Set(again);
        const pool = js.flatMap((j, i) => (j.st !== 'err' || ag.has(i) ? [{ i, it: dictRowItem(b.kind, j.values, j.parts) }] : []));
        for (const i of again) {
          const me0 = pool.find((p) => p.i === i)!.it;
          const peers = pool.filter((p) => p.i !== i && ((me0.name && p.it.name === me0.name) || (me0.abbr && p.it.abbr === me0.abbr))).map((p) => p.it);
          if (!peers.length) continue;
          const j2 = judgeBatchRows([{ ...inputs[i]!, peers }], ctx, retired)[0]!;
          if (j2.st === 'err') js[i] = keepPick(j2, stored[i]!.pick, live[i]!.cands);
        }
      }
    }
    const plan: PlanRow[] = js.map((j, i) => toPlanRow(j, stored[i]!));
    for (const r of missing) {
      plan.push({
        n: r.n, r: null, st: 'missing', itemId: r.itemId, itemVer: r.itemVer, curVer: (r.itemId ? cur.get(r.itemId)?.ver : undefined) ?? r.itemVer, parts: null,
        values: rowValues(r), choice: r.choice, pick: null, unuseWhy: r.unuseWhy, warn: null, waitDoc: null, word: null,
      });
    }
    plan.sort((a, c) => a.n - c.n);
    // 저장 판정(검증 · 보정 때)과 지금 재판정이 다른 행(TP3103-04 · 05) — 분류 · 신청 값(병합 값 포함) · 현재 사전 값(old — 현재 버전이 바뀌면 달라진다)
    //   가려진 행(규칙 A — 못 보는 코드의 행)은 빼고 센다(TP3055 재리뷰 3 신규 03): 저장 판정은 볼 수 있을 때 한 것이라 재판정(없는 코드 = 오류)과 늘 다르고,
    //   신청 대상이면 선행 검사(plansHiddenCode)가 이미 404로 막았다 — 남는 것은 신청하지 않는 행이라 신청을 막거나 409 rows에 번호를 남기면 숨긴 코드가 드러난다
    //   빼는 것은 저장된 항목 ID로 가린 행만(isIdHidden — 재리뷰 4 신규 04): 이름으로 가린 행(저장된 항목 없음)은 저장 판정도 재판정도 동명 전용 코드가 없을 때와
    //   같으므로 보통 행처럼 센다 — 빼면 동명 전용 코드가 있을 때만 빠져 바뀐 행 · 409 rows 차이로 그 존재가 드러난다
    const hid = new Set(live.filter((r) => isIdHidden(h, r)).map((r) => r.n));
    const changedRows = live.filter((r, i) => !hid.has(r.n) && judgementChanged(b.kind, r, js[i]!)).map((r) => r.n).sort((a, c) => a - c);
    // 행마다 짝지은 사전 항목 ID(TP3103-R1-04 — 검증 세대 뒤 버전이 바뀐 행 찾기): 코드값은 코드 그룹의 코드 ID, 빠짐 행은 저장 항목 ID
    const itemOf = new Map<number, string>();
    live.forEach((r, i) => {
      const id = b.kind === 'code' ? codeIds[grpKey(r.grp)]?.id : inputs[i]!.cur?.id;
      if (id) itemOf.set(r.n, id);
    });
    for (const r of missing) if (r.itemId) itemOf.set(r.n, r.itemId);
    // 검증 때 저장한 항목 ID(F-1254) — 그 뒤 공개 코드가 개명되면 이름으로는 지금 코드를 못 찾는다(전후 err · 같은 값 행). 볼 수 있는 저장 ID의 변경 기록도 본다
    const storedOf = new Map<number, string>();
    for (const r of live) if (r.itemId && !hid.has(r.n)) storedOf.set(r.n, r.itemId);
    // 겹친 신청(BH-excel-import-124 · F-1273 · F-1575) — 바뀐 행의 저장 판정(검증 때) → 재판정. 결재 대기로 바뀐 행만 domain dictBatchOverlapRows가 고른다(가린 행은 changedRows에 없다)
    const planOf = new Map(plan.map((p) => [p.n, p]));
    const overlap = dictBatchOverlapRows(changedRows.flatMap((n) => {
      const before = live.find((r) => r.n === n), after = planOf.get(n);
      return before && after ? [{ n, name: rowName(b.kind, after.values), before: before.st, after: after.st }] : [];
    }));
    return { plan, js, codeIds, codeParents, codeKept, ctx, changedRows, itemOf, storedOf, hid, overlap };
  }

  /**
   * 사전이 바뀌어 409일 때 rows(TP3103-R1-04) — 저장 판정과 재판정이 다른 행 + 검증 세대(b.dictRev) 뒤 짝지은 항목(또는 이름)이 바뀐 행.
   * 값이 그대로여도 현재 버전(결재 기대 버전)이 바뀌면 신청 내용이 달라지므로 담는다. 파일에서 빠진 행도 저장 항목 ID로 본다.
   * 저장된 항목 ID로 가린 행(hid)은 변경 기록으로 담지 않는다(TP3055 재리뷰 3 신규 03): 그 코드가 바뀌었는지가 숨긴 코드의 변경을 드러낸다.
   * 동명 전용 코드가 있든 없든 같은 rows(TP3055 재리뷰 4 신규 04):
   *  - 기록이 정리됐으면(changedSince null) 무엇이 바뀌었는지 모르므로 계획의 모든 행 — 가린 행도 담는다(모든 행이라 어떤 행이 가려졌는지 드러나지 않는다)
   *  - 코드값의 짝 없는 행(저장된 항목 없음 · 볼 수 있는 코드 없음)은 이름 기록 대신 그 이름의 볼 수 있는 코드 ID 기록으로 — 이름 기록은 못 보는 동명 코드의 변경도 담는다
   */
  private async staleRows(q: Db | DbTx, me: Actor, rctx: RulesCtx, b: BatchRow, judged: { plan: readonly PlanRow[]; changedRows: readonly number[]; itemOf: ReadonlyMap<number, string>; storedOf?: ReadonlyMap<number, string>; hid: ReadonlySet<number> }): Promise<number[]> {
    const shown = judged.plan.filter((r) => !judged.hid.has(r.n));
    const names = [...new Set(shown.filter((r) => !judged.itemOf.has(r.n)).map((r) => rowName(b.kind, r.values)).filter(Boolean))];
    const byName = b.kind === 'code' ? await visibleCodeIdsByName(q, await hiddenCodeSystems(q, rctx, me), names) : null;
    const ids = [...new Set([...shown.flatMap((r) => [judged.itemOf.get(r.n), judged.storedOf?.get(r.n)].filter((x): x is string => !!x)), ...[...(byName?.values() ?? [])].flat()])];
    const dirty = await changedSince(q, b.kind, Number(b.dictRev), ids, byName ? [] : names);
    // 기록이 정리됐으면 보이는 행 전부(F-1253 — 저장 ID로 가린 행은 신청하지 않는 행이라 번호를 싣지 않는다)
    if (dirty === null) return shown.map((r) => r.n).sort((a, c) => a - c);
    const out = new Set(judged.changedRows);
    for (const r of shown) {
      const id = judged.itemOf.get(r.n);
      const name = rowName(b.kind, r.values);
      const stored = judged.storedOf?.get(r.n);
      if ((stored && dirty.ids.has(stored)) || (id ? dirty.ids.has(id) : byName ? (byName.get(name) ?? []).some((x) => dirty.ids.has(x)) : dirty.names.has(name))) out.add(r.n);
    }
    return [...out].sort((a, c) => a - c);
  }

  async getPlan(actor: Actor, id: string) {
    const { me, rctx } = await freshMe(this.db, actor, ['dict.view']);
    const b = await batchFor(this.db, me, id, 'view');
    const basis = await currentBasis(this.db);
    const docs = (await loadDocs(this.db, [b.id])).get(b.id) ?? [];
    const blocks: string[] = [];
    if (b.status === 'reading' || b.status === 'failed' || b.status === 'discarded' || (b.status === 'submitted' && !reopenable(b, docs))) {
      blocks.push(b.status === 'reading' ? '검증이 끝나지 않았습니다' : b.status === 'submitted' ? '이미 신청했습니다 — 결재함에서 확인하세요' : '신청할 수 없는 묶음입니다');
    }
    const stale = dictBatchStale({ checkVer: b.checkVer, dictRev: Number(b.dictRev) }, basis);
    if (stale) blocks.push(stale.msg);
    const judged = b.status === 'reading' ? null : await this.judgeAll(this.db, me, rctx, b);
    const { plan: rows, codeIds, changedRows } = judged ?? { plan: [] as PlanRow[], codeIds: {}, changedRows: [] as number[] };
    // 검증한 뒤 판정이 바뀐 행(TP3103-04 — 신청하면 409 DICT_BATCH_CHANGED) — 세대가 바뀐 경우는 위 stale 문구가 이미 막는다
    if (!stale && changedRows.length) blocks.push(`검증한 뒤 판정이 바뀐 행 ${changedRows.length}건 — [다시 검증]한 뒤 신청하세요`);
    const plan = dictBatchPlan(rows);
    if (plan.unuseNoWhy) blocks.push(`사용 중지 사유 없음 ${plan.unuseNoWhy}건 — 사유를 입력하세요`);
    if (!plan.sub.length && !plan.unuse.length) blocks.push('신청할 행이 없습니다');
    const items = dictBatchItems(b.kind, plan, codeIds);
    // 코드값은 신청과 같은 병합 목록을 여기서도 본다(T-P3-902 수정 1 · 05) — 저장 값 때문에 막힐 신청을 누르기 전에 알린다
    if (judged && b.kind === 'code') blocks.push(...codeListBlocks(toRequestItems('code', items, [], judged.ctx.codes ?? {}, judged.codeParents, judged.codeKept), judged.ctx.codes ?? {}, judged.ctx.policy));
    return { sub: dictBatchDocSub(plan), items, blocks, token: batchToken(b, basis) };
  }

  /* ---------- 신청(§13.4 — 한 트랜잭션) ---------- */

  async submit(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin) {
    const input = parseSubmit(raw);
    const res = await this.db.transaction(async (tx) => {
      // ⓪ 사용자 잠금(공유 — TP6G7C2-01) — 결재 전이(approvals act ⓪)와 같은 자리 · 같은 키. 사업 종료(org)는 이 키를 배타로 먼저 잡은 뒤
      //    대상이 신청한 문서(FOR UPDATE) → 대상 계정 행(FOR UPDATE) 순이다. 이 신청은 실행자 행(FOR SHARE) → 선행 문서(docLock FOR SHARE) 순이라,
      //    이 잠금 없이는 같은 사업 외주 계정의 선행 문서를 기다리는 신청과 사업 종료가 역순으로 교착한다. 실행자 재검사(freshWriter)보다 먼저 —
      //    사업 종료가 먼저 커밋됐으면 재검사에서 중지된 실행자가 보이고, 이 신청이 먼저면 사업 종료가 커밋까지 기다린다.
      await tx.execute(sql`select pg_advisory_xact_lock_shared(${IAM_USERS_LOCK_KEY}::bigint)`);
      const { me, rctx } = await freshWriter(tx, actor, origin, ['dict.request']);
      const b = await batchFor(tx, me, id, 'own', true);
      // 신청 대상 코드를 지금 볼 수 있나(TP3055-02) — 재판정(바뀐 행 번호를 주는 409)보다 먼저, 볼 수 없으면 공용 404.
      // 대상 = 저장 판정으로 만든 신청 계획이 고른 행(재리뷰 1 · 2 신규 01 — 계획에서 빠지는 오류 · 빠짐 행의 코드는 막지 않는다)
      if (b.kind === 'code' && (await plansHiddenCode(tx, rctx, me, b))) throw fail('NOT_FOUND');
      const docs0 = (await loadDocs(tx, [b.id])).get(b.id) ?? [];
      if (!reopenable(b, docs0)) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
      assertRev(b, ifMatch);
      // ① 토큰 — 검증 뒤 기준(검수 기준 판 · 사전 세대)이 바뀌었거나, 계획을 받은 뒤 보정이 저장됐으면 409(달라진 행만 다시 확인 — 07 E2)
      //    여기서는 사전 세대를 잠그지 않고 읽는다. 공유 잠금은 ③ 뒤(사전 행 잠금 뒤)에 — 아래 ③-1(TP3103-R1-03 잠금 순서).
      const basis = await currentBasis(tx);
      const stale = dictBatchStale({ checkVer: b.checkVer, dictRev: Number(b.dictRev) }, basis);
      const judged = await this.judgeAll(tx, me, rctx, b);
      if (stale) {
        const ft = stale.what === 'policy' ? { from: b.checkVer, to: basis.checkVer } : { from: Number(b.dictRev), to: basis.dictRev };
        throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: stale.what, ...ft, rows: stale.what === 'policy' ? judged.changedRows : await this.staleRows(tx, me, rctx, b, judged) } });
      }
      if (input.token !== batchToken(b, basis)) throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'fix', to: b.fixRev, rows: [] } });
      // ①-1 세대는 같아도 판정이 달라진 행(TP3103-04 — 앞선 신청 회수 · 반려로 보류 행이 신청 대상이 되는 등, 사전 표 밖의 결재 상태 변화) → 409, 그 행만 다시 확인
      //     다른 신청이 검증 뒤 같은 항목을 예약해 결재 대기가 된 행은 detail.overlap(iam-users 조각 DictBatchOverlap — 화면 토스트 domain dictBatchOverlapToast)
      if (judged.changedRows.length) throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: basis.dictRev, rows: judged.changedRows, overlap: judged.overlap } });
      // ② 재판정한 계획(parts · curVer는 이 재판정에서 — 토큰이 같으면 검증 때와 같은 결과)
      const plan = dictBatchPlan(judged.plan);
      if (!plan.sub.length && !plan.unuse.length) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status, reason: 'noRows' } });
      if (plan.unuseNoWhy) throw fail('VALIDATION_REQUIRED_INPUT', { label: '사용 중지 사유' }, { field: 'unuseWhy' });
      if (!input.ackWarn && plan.sub.some((x) => x.warn)) throw fail('VALIDATION_REQUIRED_INPUT', { label: '경고 확인' }, { field: 'ackWarn' });
      const items = dictBatchItems(b.kind, plan, judged.codeIds);
      const n = plan.sub.length + plan.unuse.length;
      // ③ 결재 문서(approval 소유 — 같은 트랜잭션: 예약 · 결재선 · 신청 검사 · 문서 · 항목 · 감사 · 알림 outbox)
      //    ③-1 사전 세대 확인(TP3103-04 · R1-03 · R2-02) — 결재 신청이 수정 대상 사전 행을 잠근(FOR SHARE) 직후, 그 행의 버전 판정 전에(afterRowLock).
      //    공유 잠금(model.judge_gens_share, 0016)은 사전 행 잠금 뒤에 건다: 최종 승인 반영은 사전 행 FOR UPDATE → 사전 고침(트리거 judge_bump = 세대 행
      //    FOR UPDATE) 순서라, 신청이 세대를 먼저 잡고 사전 행을 기다리면 교착이 된다(§13.4 — 행 잠금 → 세대). 행 잠금을 기다리는 동안 반영이 커밋됐으면
      //    세대가 이미 올라 있어 여기서 409 DICT_BATCH_CHANGED + 다시 확인할 행(rows)이다 — 버전 판정(CONFLICT_STALE_REVISION)까지 가지 않는다(07 §E2).
      //    처음 읽은 세대와 같으면 그사이 사전 반영이 커밋되지 않았고, 이 잠금 뒤의 반영은 이 신청이 커밋할 때까지 세대를 못 올린다.
      const afterRowLock = async (t: DbTx): Promise<void> => {
        const fin = await currentBasis(t, { lock: true });
        // 검수 기준이 그사이 바뀌었으면 옛 판으로 판정한 행이다 — 새 판으로 다시 검증
        if (fin.checkVer !== basis.checkVer) throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'policy', from: b.checkVer, to: fin.checkVer, rows: [] } });
        if (fin.dictRev !== basis.dictRev) {
          throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: fin.dictRev, rows: await this.staleRows(t, me, rctx, b, judged) } });
        }
      };
      // ④ 보류 행 — 앞선 문서가 끝나면 worker가 wait_doc으로 찾는다(볼 수 없는 문서도 문서 ID). 쓰기는 결재 신청 뒤 1,000행씩(TP3103-R1-05 — 매개변수 한도 65,535)
      const holds = (plan.hold as PlanRow[]).filter((h) => (h.st === 'waitDiff' ? !!h.waitDoc : !!h.word))
        .map((h) => ({ batchId: b.id, n: h.n, reason: h.st as 'waitDiff' | 'pre', waitDoc: h.waitDoc, waitWord: h.st === 'pre' ? h.word : null }));
      // ④-1 재판정 뒤(양보 · 결재 신청 쓰기 사이) 선행 문서가 끝났으면 409 — 이미 끝난 문서를 기다리는 보류를 남기지 않는다(TP3114-03, ①-1과 같은 뜻).
      //     되돌려진 묶음은 ready라 worker의 보류 해제(releaseHoldsForDoc) 또는 다시 검증이 그 행을 푼다.
      //     확인은 결재 신청의 문서 잠금 자리(docLock — §13.4 ④: 예약 · 실행자 행 뒤, 사전 행 · 세대 앞)에서 선행 문서 행을 FOR SHARE로 잡고 한다(F-1131):
      //     확인 ~ 커밋 사이에 그 문서의 전이(승인 · 반려 · 회수 — 문서 행 FOR UPDATE)가 끼지 못하고 이 신청이 커밋할 때까지 기다린다.
      //     전이는 문서 행 → 사전 행 · 세대 순이라, 사전 행 · 세대를 잡기 전에 문서를 기다리는 이 자리는 교착이 없다(④-1 자리였다면 세대 공유 잠금을 쥔 채 기다려 교착).
      const waits = [...new Set(holds.map((h) => h.waitDoc).filter((x): x is string => !!x))];
      const docLock = async (t: DbTx): Promise<void> => {
        const ended = await endedWaitDocs(t, waits, { lock: true });
        if (ended.size) {
          throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: basis.dictRev, rows: holds.filter((h) => h.waitDoc && ended.has(h.waitDoc)).map((h) => h.n).sort((x, y) => x - y) } });
        }
      };
      // ③-2 결재 재검사에서 막힐 항목(BH-excel-import-123 · T-P4-101): 결재 신청의 신청 검사(rules checkItem — 신청 목록 전체, 결재자가 돌리는 것과 같음)가
      //      막으면(400 VALIDATION_FORMAT field items) 문서를 만들지 않는다 — 신청 쓰기는 저장점(savepoint) 안이라 되돌리고, 그 항목의 행을 오류로 저장한 뒤
      //      (이 저장은 커밋) 트랜잭션 밖에서 409 CONFLICT_STATE(detail DictBatchRecheckBlocked)
      let detail: Awaited<ReturnType<ApprovalsService['createDict']>>;
      try {
        detail = await tx.transaction((sp) => this.approvals.createDict(actor, {
          type: 'dict', basket: b.no, title: dictBatchDocTitle(b.kind, n, b.no, items.length) /* 괄호 안 = 묶음 번호(F-1294) */, why: input.why, cc: input.cc, area: null,
          items: toRequestItems(b.kind, items, plan.sub.concat(plan.unuse) as PlanRow[], judged.ctx.codes ?? {}, judged.codeParents, judged.codeKept, domainRefsOf(judged.ctx)),
        }, origin, { docKey: apprDocKey({ type: 'dict', batch: b.no, part: 0 }), dupLabel: '엑셀 일괄 신청', dupField: 'batch', batch: { id: b.id, part: 0, sub: { ...dictBatchDocSub(plan) } }, tx: sp, afterRowLock, docLock }));
      } catch (e) {
        // ③-0 예약 잠금을 기다리는 사이 다른 신청이 같은 항목을 먼저 커밋했다(TP5002-05 · F-1575) — 결재 신청은 예약 잠금을 잡은 뒤 겹침을 보고 CONFLICT_DUPLICATE를 낸다.
        //      잠금을 잡은 뒤의 상태로 다시 판정해, 결재 대기로 바뀐 행이 있으면 ①-1과 같은 409 DICT_BATCH_CHANGED + detail.overlap(다른 신청 문서 번호는 싣지 않음)
        if (e instanceof AppError && (e.getResponse() as { code?: string }).code === 'CONFLICT_DUPLICATE') {
          const again = await this.judgeAll(tx, me, rctx, b);
          if (again.changedRows.length) {
            throw fail('DICT_BATCH_CHANGED', undefined, { detail: { what: 'dict', from: Number(b.dictRev), to: basis.dictRev, rows: again.changedRows, overlap: again.overlap } });
          }
        }
        const hit = recheckHits(e, b.kind, items, plan.sub.concat(plan.unuse) as PlanRow[]);
        if (!hit) throw e;
        return { blocked: await this.saveRecheckBlocked(tx, me, rctx, b, hit) };
      }
      // ④ 보류 행 쓰기(선행 문서 확인 · 잠금은 위 docLock — 커밋까지 그 문서가 끝나지 않는다)
      await tx.delete(HD).where(eq(HD.batchId, b.id));
      for (let i = 0; i < holds.length; i += 1000) await tx.insert(HD).values(holds.slice(i, i + 1000));
      const now = new Date();
      const [nb] = await tx.update(BT).set({ status: 'submitted', submittedAt: now, updatedAt: now, rev: Number(b.rev) + 1, lastStep: 6 }).where(eq(BT.id, b.id)).returning();
      await auditBatch(tx, me, origin, {
        act: '엑셀 일괄 신청', target: `${b.no}(${b.fileName})`, why: input.why,
        after: { docId: detail.id, items: items.length, rows: n, hold: plan.hold.length, ex: plan.ex.length },
      });
      const batch = await shownCounts(tx, rctx, me, nb!, await batchDto(tx, nb!));
      return { batch, docs: batch.docs };
    });
    // 결재 재검사에서 막힐 항목 — 행 오류 저장은 커밋됐다(BH-excel-import-123). 화면은 5단계 오류 필터로 열고 domain dictBatchRecheckToast(detail)
    if ('blocked' in res) throw new AppError(409, 'CONFLICT_STATE', RECHECK_BLOCKED_MSG, undefined, res.blocked);
    return res;
  }

  /**
   * 결재 재검사에서 막힐 항목의 행을 오류로(rule = 첫 문제의 규칙 · bad · why = 첫 문제 + 외 n건 · probs) 저장하고 집계 · rev를 올린다(같은 트랜잭션 — 커밋된다).
   * 응답 detail: count · rowCount = 전체 수, items · rows = 앞 DICT_BATCH_RECHECK_MAX건(TP4101-07).
   */
  private async saveRecheckBlocked(tx: DbTx, me: Actor, rctx: RulesCtx, b: BatchRow, hit: RecheckHit): Promise<DictBatchRecheckBlocked> {
    const ns = [...hit.rows.keys()].sort((x, y) => x - y);
    for (const n of ns) {
      const msgs = hit.rows.get(n)!;
      const rule = dictBatchRuleOf(msgs[0]!.msg);
      // 대표 칸 — 목업 gridF(RULE_FIELD[rule] || (코드 ? 'v' : 'name')), 용어 약어는 계산 칸이라 이름 칸
      const f = dictRowRuleField(rule) ?? (b.kind === 'code' ? 'v' : 'name');
      await tx.update(RW).set({
        st: 'err', rule, bad: b.kind === 'term' && f === 'abbr' ? 'name' : f, why: msgs[0]!.msg + (msgs.length > 1 ? ` 외 ${msgs.length - 1}건` : ''),
        probs: msgs.length > 1 ? msgs.map((m) => m.msg) : null, warn: null,
      }).where(and(eq(RW.batchId, b.id), eq(RW.n, n)));
    }
    const h = await hiddenRows(tx, rctx, me, b);
    await tx.update(BT).set({ counts: await countRows(tx, b.id, h), rev: Number(b.rev) + 1, updatedAt: new Date() }).where(eq(BT.id, b.id));
    return {
      reason: 'recheck_blocked', count: hit.items.length,
      items: hit.items.slice(0, DICT_BATCH_RECHECK_MAX), rows: ns.slice(0, DICT_BATCH_RECHECK_MAX), rowCount: ns.length,
    };
  }

  /* ---------- 왕복 확인(T-P3-902) ---------- */

  /** 반영본 확인 — 마지막 문서가 끝난 묶음의 반영된 행을 지금 사전과 견준다. 다름 0이면 roundTripAt(처음 한 번). rev · 다른 칸은 그대로라 If-Match가 없다 */
  async verify(actor: Actor, id: string, origin: WriteOrigin) {
    return this.db.transaction(async (tx) => {
      const { me, rctx } = await freshWriter(tx, actor, origin, ['dict.request']);
      const b = await batchFor(tx, me, id, 'own', true);
      const { result: r, hidden } = await this.verified(tx, me, rctx, b);
      if (!r) throw notVerified(b, 'noRows', hidden);
      let nb = b;
      // 볼 수 없어 뺀 행이 있으면 모두 같은지 알 수 없다 — 왕복 완료로 적지 않는다
      if (r.diff === 0 && !hidden && !b.roundTripAt) {
        nb = (await tx.update(BT).set({ roundTripAt: new Date() }).where(eq(BT.id, b.id)).returning())[0]!;
        await auditBatch(tx, me, origin, { act: '엑셀 일괄 왕복 확인', target: `${b.no}(${b.fileName})`, why: `${r.total}행 모두 동일 → 왕복 완료` });
      }
      return { ...r, ...partialOf(hidden), batch: await batchDto(tx, nb) };
    });
  }

  /** 지금 볼 수 있는 행만 견준다(R-28) — 코드값은 볼 수 없게 된 전용 코드의 행을 빼고, 뺀 행 수를 함께 */
  private async verified(q: Db | DbTx, me: Actor, rctx: RulesCtx, b: BatchRow) {
    const doc = ((await loadDocs(q, [b.id])).get(b.id) ?? []).at(-1);
    if (b.status !== 'submitted' || doc?.step !== 'done') throw notVerified(b);
    return verifyBatch(q, b, doc.id, b.kind === 'code' ? await hiddenCodeSystems(q, rctx, me) : [], await hiddenRows(q, rctx, me, b));
  }

  /**
   * 같은 멱등 키로 다시 받는 신청 응답(TP3055-03) — 저장된 201을 주기 전에 지금 열람권을 다시 본다: 자기 묶음 · 그 결재 문서를 볼 수 있고,
   * 문서가 고친 코드를 볼 수 있어야 한다. 아니면 처음 신청 때와 같은 404
   */
  async replaySubmitted(actor: Actor, body: unknown) {
    const r = (body ?? {}) as { batch?: { id?: string }; docs?: Array<{ id?: string }> };
    const { me, rctx } = await freshMe(this.db, actor, ['dict.request']);
    const b = await batchFor(this.db, me, r.batch?.id ?? '', 'own');
    const ids = (r.docs ?? []).flatMap((d) => (d.id ? [d.id] : []));
    const seen = await docsVisibleTo(this.db, me.id, ids);
    if (ids.some((x) => !seen.get(x))) throw fail('NOT_FOUND');
    if (b.kind === 'code' && ids.length) {
      const codes = (await this.db.execute<{ id: string }>(sql`select distinct item_id as id from appr.doc_items where doc_id = any(${sql.param(ids)}::text[]) and kind = 'code' and item_id is not null`)).rows.map((x) => x.id);
      if (await hidesCode(this.db, rctx, me, codes)) throw fail('NOT_FOUND');
    }
    return body;
  }

  /** 같은 멱등 키로 다시 받는 왕복 확인 응답 — 볼 수 없게 된 행이 있으면 저장한 응답을 주지 않고 지금 볼 수 있는 행으로 다시 견준다(쓰기 없음) */
  async replayVerify(actor: Actor, body: unknown) {
    const id = (body as { batch?: { id?: string } } | null)?.batch?.id ?? '';
    const { me, rctx } = await freshMe(this.db, actor, ['dict.request']);
    const b = await batchFor(this.db, me, id, 'own');
    if (b.kind !== 'code') return body;
    const { result, hidden } = await this.verified(this.db, me, rctx, b);
    // 저장한 응답이 행을 빼고 견준 것인데 지금은 다 볼 수 있으면 그것도 다시 견준다
    if (!hidden && !(body as { partial?: boolean }).partial) return body;
    if (!result) throw notVerified(b, 'noRows', hidden);
    return { ...result, ...partialOf(hidden), batch: await batchDto(this.db, b) };
  }

  /* ---------- 다시 검증 · 바구니 · 버리기 ---------- */

  async revalidate(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<DictBatchDto & { holdResult?: { ready: number; waiting: number } }> {
    const input = parseRevalidate(raw);
    return this.db.transaction(async (tx) => {
      const { me, rctx } = await freshWriter(tx, actor, origin, ['dict.request']);
      const b = await batchFor(tx, me, id, 'own', true);
      assertRev(b, ifMatch);
      if (!input.holds) {
        const docs = (await loadDocs(tx, [b.id])).get(b.id) ?? [];
        // 이어 간 묶음의 검증이 끝내 실패하면 — 원본은 이미 이어 갔고(holdNext) 열 매핑도 못 하므로, 복사해 온 행을 그대로 다시 검증하게 연다(TP3111-02)
        if (!reopenable(b, docs) && !(b.status === 'failed' && b.parentId)) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
        const rev = Number(b.rev) + 1;
        const [nb] = await tx.update(BT).set({ status: 'reading', rowsDone: 0, errorCode: null, errorMsg: null, rev, updatedAt: new Date() }).where(eq(BT.id, b.id)).returning();
        await queueRead(tx, b.id, rev);
        await auditBatch(tx, me, origin, { act: '엑셀 일괄 다시 검증', target: `${b.no}(${b.fileName})`, why: '현재 사전 · 검수 기준으로 다시 판정' });
        return shownCounts(tx, rctx, me, nb!, await batchDto(tx, nb!));
      }
      // 보류 행을 새 묶음으로(parentId = 이 묶음) — 같은 기준본, 고친 값 · 고른 값 유지. worker는 parentId가 있으면 파일을 다시 읽지 않고 여기서 복사한 행만 판정한다
      const holds = await tx.select().from(HD).where(and(eq(HD.batchId, b.id), sql`${HD.releasedAt} is null`)).orderBy(HD.n);
      if (!holds.length || b.holdNext) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status, reason: 'noHolds' } });
      const rows = await rowsByN(tx, b.id, holds.map((h) => h.n));
      // 보류 행을 지금 사전 · 결재로 다시 판정 — 모두 아직 앞선 신청을 기다리면 새 묶음을 만들지 않는다(BH-uploads-028). 아니면 수를 답한다(027)
      // 신청 계획과 같은 조건(dictBatchPlan) — 고르지 않은 충돌 · 후보는 신청 가능이 아니다
      const plan = await this.planRows(tx, me, rctx, b, rows);
      if (plan.hold.length === rows.length) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { holds: rows.length, ready: 0 } });
      const holdResult = { ready: plan.sub.length, waiting: plan.hold.length };
      const nid = randomUUID();
      const no = await nextBatchNo(tx);
      const now = new Date();
      const [nb] = await tx.insert(BT).values({
        id: nid, no, kind: b.kind, mode: b.mode, status: 'reading', rowsTotal: rows.length, rowsDone: 0, by: me.id, fileName: b.fileName, fileKey: b.fileKey,
        fileSha256: b.fileSha256, fileBytes: b.fileBytes, fileType: b.fileType, encoding: b.encoding, headerMap: b.headerMap, baselineId: b.baselineId,
        checkVer: b.checkVer, dictRev: b.dictRev, parentId: b.id, createdAt: now, updatedAt: now,
      }).returning();
      // 행이 많아도 매개변수 한도 안에서(TP3103-06 — 한 번에 1,000행)
      const copy = rows.map((r, i) => {
        const { batchId: _b, n: _n, ...rest } = r;
        return { ...rest, batchId: nid, n: i + 1 };
      });
      for (let i = 0; i < copy.length; i += 1000) await tx.insert(RW).values(copy.slice(i, i + 1000));
      await tx.update(HD).set({ releasedAt: now, nextBatchId: nid }).where(and(eq(HD.batchId, b.id), sql`${HD.releasedAt} is null`));
      await tx.update(BT).set({ holdNext: nid, rev: Number(b.rev) + 1, updatedAt: now }).where(eq(BT.id, b.id));
      await queueRead(tx, nid, 1);
      await auditBatch(tx, me, origin, { act: '엑셀 일괄 보류 행 다시 검증', target: `${b.no} → ${no}`, why: `보류 ${rows.length}행`, after: { parentId: b.id, batchId: nid } });
      return { ...(await shownCounts(tx, rctx, me, nb!, await batchDto(tx, nb!))), holdResult };
    });
  }

  /** 저장 행 몇 개만(보류 행) 지금 기준으로 다시 판정한 신청 계획 */
  private async planRows(q: Db | DbTx, me: Actor, rctx: RulesCtx, b: BatchRow, rows: readonly RowRow[]) {
    const stored = rows.map(toStored);
    const { ctx, inputs, retired } = await loadBatchJudge(q, me, rctx, b.kind, stored, { baselineId: b.baselineId });
    const js = await judgeBatchRowsYielding(inputs, ctx, retired);
    return dictBatchPlan(js.map((j, i) => toPlanRow(keepPick(j, stored[i]!.pick, rows[i]!.cands), stored[i]!)));
  }

  async markBasket(actor: Actor, id: string, ifMatch: string | undefined, raw: unknown, origin: WriteOrigin): Promise<DictBatchDto> {
    const n = parseBasket(raw);
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.request']);
      const b = await batchFor(tx, me, id, 'own', true);
      assertStatus(b, ['ready']);
      assertRev(b, ifMatch);
      const [nb] = await tx.update(BT).set({ basketN: n, rev: Number(b.rev) + 1, updatedAt: new Date() }).where(eq(BT.id, b.id)).returning();
      await auditBatch(tx, me, origin, { act: '엑셀 일괄 바구니로 보내기', target: `${b.no}(${b.fileName})`, why: `${n}건` });
      return batchDto(tx, nb!);
    });
  }

  async discard(actor: Actor, id: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<DictBatchDto> {
    return this.db.transaction(async (tx) => {
      const { me } = await freshWriter(tx, actor, origin, ['dict.view']);
      const b = await batchFor(tx, me, id, 'own', true);
      const docs = (await loadDocs(tx, [b.id])).get(b.id) ?? [];
      // 신청됨(진행 중 · 끝난 문서) · 이미 취소면 409 — 반려 · 회수 뒤(보완)는 버릴 수 있다
      if (b.status === 'discarded' || (b.status === 'submitted' && !reopenable(b, docs))) throw fail('CONFLICT_STATE', { action: '처리' }, { detail: { status: b.status } });
      assertRev(b, ifMatch);
      const [nb] = await tx.update(BT).set({ status: 'discarded', rev: Number(b.rev) + 1, updatedAt: new Date() }).where(eq(BT.id, b.id)).returning();
      await auditBatch(tx, me, origin, { act: '엑셀 일괄 취소', target: `${b.no}(${b.fileName})`, why: '임시 저장 버림' });
      return batchDto(tx, nb!);
    });
  }
}

/** 업로드 번호 — intake.dict_batch_no_seq(연도는 KST) */
export async function nextBatchNo(tx: DbTx, now = new Date()): Promise<string> {
  const r = (await tx.execute(sql`select nextval('intake.dict_batch_no_seq') as n`)) as unknown as { rows: Array<{ n: string }> };
  return dictBatchNo(new Date(now.getTime() + 9 * 3600 * 1000).getUTCFullYear(), Number(r.rows[0]!.n));
}

/** 고른 후보 번호 — 이번에 고른 것, 아니면 저장 값. 이름을 바꾸면 후보가 달라지므로 비운다 */
const pickOf = (w: { row: RowRow; edit: FixEdit; changed: Set<string> }): number | null =>
  w.edit.pick !== undefined ? w.edit.pick : w.changed.has('name') ? null : w.row.pick;

/**
 * 코드 그룹 키 — 신청 준비(rules classifyDictRow · loadBatchJudge)가 그룹을 묶는 것과 같은 JS trim(유니코드 공백 · 줄 끝 문자 포함, T-P3-G6F1 수정 4 · 08)
 */
export const grpKey = (g: string | null | undefined): string => (g ?? '').trim();

/**
 * JS String.prototype.trim이 지우는 문자 전부(ECMAScript WhiteSpace + LineTerminator — BMP 밖에는 없다). SQL btrim의 두 번째 인자로 써서
 * DB에서 거른 그룹 키가 grpKey와 같게 한다(인자 없는 btrim은 U+0020만 지운다). 단위 시험이 U+0000 ~ U+FFFF 전부를 trim과 맞춰 본다
 */
export const JS_TRIM_CHARS = String.fromCharCode(
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
);

/**
 * 고친 코드값 행에 저장할 항목(R-28 규칙 A의 바탕 — T-P3-902 수정 3): 그 판정에 쓴 코드. 없는 코드면 저장된 항목 그대로, 코드 칸을 바꿨으면 앞 짝도 버린다(null).
 * 가려진 행은 코드 칸을 바꾸기 전에는 그대로 둔다 — 계속 가려지게. 버전(파일 숨김 열)은 같은 항목일 때만
 */
function codeItemOf(w: { row: RowRow; values: DictRowValues; changed: ReadonlySet<string> }, hidden: boolean, codeIds: Readonly<Record<string, { id: string }>>): Pick<RowRow, 'itemId' | 'itemVer'> {
  const { itemId: was, itemVer } = w.row;
  const regrouped = w.changed.has('grp');
  if (hidden && !regrouped) return { itemId: was, itemVer };
  const itemId = codeIds[grpKey(w.values.grp)]?.id ?? (regrouped ? null : was);
  return { itemId, itemVer: itemId === was ? itemVer : null };
}

/** 도메인명을 이루는 칸(분류 · 타입 · 길이 · 소수점)을 싣는 편집인가 — 이름을 다시 계산한다(목업 derive) */
/**
 * 실행 취소 요청이 그 행 맨 끝 기록 칸의 편집 전 상태 덩어리(이름 · 약어 · 구성 칸 · 이름 유지)와 정확히 같은가(TP4002c-R04 · R03 · R05).
 * 요청 그대로(이력에 없는 이름을 빼기 전 — R03 수정 4)를 본다. 값 칸 말고 후보 · 선택 · ID가 섞이면 아니다(rules dictUndoRestores)
 */
export function undoRestoresTop(kind: DictBatchKind, row0: RowRow, e0: FixEdit, undo: boolean): boolean {
  return undo && kind === 'domain' && !!e0.values && Object.keys(e0).every((k) => k === 'n' || k === 'values')
    && dictUndoRestores(dictAbbrMark(row0.fixed).prev.at(-1), { ...rowValues(row0), name: row0.name ?? '' }, e0.values);
}
const partsSent = (e: FixEdit): boolean => DICT_DOMAIN_NAME_PARTS.some((k) => !!e.values && k in e.values);

/** 고칠 수 없는 행 · 칸(목업 FR_SKIP) — 이유 문구, 고칠 수 있으면 null */
function skipWhy(kind: DictBatchKind, row: RowRow, e: FixEdit, undo = false, restores = false): string | null {
  const keys = Object.keys(e.values ?? {});
  // 편집 전 상태 덩어리와 정확히 같은 되돌리기(TP4002c-04 · R03 · R04 — 편집으로 결재 대기가 된 행, rules dictUndoRestores)는 받는다. 그 밖의 결재 대기 · 충돌 · 빠짐 행 값은 고치지 않는다
  const waitUndo = restores && (row.st === 'waitSame' || row.st === 'waitDiff');
  if (keys.length && !waitUndo && ['waitSame', 'waitDiff', 'conflict', 'missing'].includes(row.st)) return '결재 대기 · 충돌 · 빠짐 행의 값은 고치지 않습니다';
  for (const k of keys) {
    // 실행 취소의 도메인명 = 수정 제안 적용 전 이름 되살리기(F-1390) — 기록에 있는지는 fix가 rules abbrAfterEdit로 본다
    if (undo && kind === 'domain' && k === 'name') continue;
    if ((DICT_BATCH_CALC[kind] as readonly string[]).includes(k)) return '계산 칸은 고치지 않습니다';
    if (row.itemId && kind !== 'code' && k === 'name' && (e.values!.name ?? '') !== (row.name ?? '')) return '항목 ID가 있는 행의 이름(짝짓기 키)은 고치지 않습니다';
    if (kind === 'code' && (k === 'v' || k === 'grp') && ['same', 'chg'].includes(row.st) && (e.values![k] ?? '') !== (row[k] ?? '')) return '사전에 있는 코드값은 고치지 않습니다';
  }
  if (e.choice !== undefined && e.choice !== null && !(row.st === 'conflict' || unpackThree(row.three).three ? ['keep', 'file'] : row.st === 'missing' ? ['unuse', 'keep'] : []).includes(e.choice)) return '이 행에는 그 선택이 없습니다';
  if (e.pick !== undefined && e.pick !== null && row.st !== 'pick' && !(row.cands?.length)) return '분해 후보가 없는 행입니다';
  if (e.pick != null && row.cands && e.pick >= row.cands.length) return '없는 후보입니다';
  return null;
}

/** 보정 한 행의 작업(고친 값 · 파일 값 기록 · 이번에 바꾼 칸) */
/** abbrAuto = 도메인 영문약어명 자동 표시(편집 뒤 — rules abbrAfterEdit) */
/** abbrArgs = 판정 뒤 이름만 다시 계산됐을 때 기록 칸을 다시 쓰는 재료 */
type FixWork = {
  row: RowRow; edit: FixEdit; values: DictRowValues; fixed: Record<string, string>; changed: Set<string>; abbrAuto?: boolean;
  abbrArgs?: { prev: { abbr: string; mark: DictAbbrMark }; edit: DictAbbrEdit; undoable: Parameters<typeof dictEditUndoable>[0]; name0: string; keep0: boolean };
};


/** 고치지 않는 행 — 저장 값 · 보정 기록 그대로 */
const keepWork = (row: RowRow): FixWork => ({ row, edit: { n: row.n }, values: { ...rowValues(row) }, fixed: { ...((row.fixed as Record<string, string> | null) ?? {}) }, changed: new Set<string>() });

/** 검증한 판과 다르면 몇 행만 새 판으로 판정하지 않는다(T-P3-302 수정 1 · 04) — [다시 검증]으로 묶음 전체를 */
function assertSameCheck(b: BatchRow, ctx: DictBatchCtx): void {
  const ver = ctx.policy!.ver; // loadBatchJudge가 늘 싣는다
  const moved = dictBatchStale({ checkVer: b.checkVer, dictRev: 0 }, { checkVer: ver, dictRev: 0 });
  if (moved) throw new AppError(ERRORS.CONFLICT_STATE.status, 'CONFLICT_STATE', moved.msg, undefined, { reason: moved.what, from: b.checkVer, to: ver });
}

/**
 * 코드값 보정의 재판정(07 E3 · T-P3-G6F1 수정 3) — 고친 행이 닿은 코드 그룹(고치기 전 · 뒤)의 모든 행(파일에서 빠짐 행 빼고)을
 * 신청 준비(judgeAll)와 같은 함수(loadBatchJudge → judgeBatchRowsYielding — rules classifyDictRow)로 파일 순서대로 판정한다.
 * 한 코드의 판정(그룹 오류 = 파일이 덮지 않는 저장 값 · CV-DUP = 앞 행이 먼저)은 그 그룹 행 전체로 정해지고 다른 그룹과는 상관없다 —
 * 그래서 그룹 전체를 같은 순서로 다시 보면 신청 준비의 재판정과 같다(바뀐 행만 고르는 특례 없음).
 * 자동 수정 · 찾아 바꾸기(skipOff)에서 바꾼 칸이 규칙에 맞지 않는 편집은 건너뛰고(목업 FR_SKIP), 건너뛴 편집은 빼고(저장 값으로) 다시 판정한다 —
 * 건너뛰면 다른 행의 판정이 달라져 새로 건너뛸 편집이 생길 수 있으므로 더 건너뛸 것이 없을 때까지(편집 수만큼이 최대).
 * all = 판정한 행(행 번호 순 — 적용한 편집 행은 live의 그 작업, 나머지는 저장 값), js = 그 판정, skipped = 건너뛴 편집(행 번호 → 이유)
 */
async function judgeCodeGroups(tx: DbTx, me: Actor, rctx: RulesCtx, b: BatchRow, live: readonly FixWork[], skipOff: boolean) {
  const gs = new Set(live.flatMap((w) => [grpKey(w.values.grp), grpKey(w.row.grp)]));
  // SQL btrim은 JS trim과 같은 문자 집합(JS_TRIM_CHARS)으로 거르고, 남은 행도 같은 grpKey로 한 번 더 묶는다(T-P3-G6F1 수정 4 · 08)
  const rest = (await tx.select().from(RW).where(and(eq(RW.batchId, b.id), sql`${RW.st} not in ('missing', 'out')`,
    sql`coalesce(btrim(${RW.grp}, ${JS_TRIM_CHARS}::text), '') = any(${sql.param([...gs])}::text[])`, sql`${RW.n} <> all(${sql.param(live.map((w) => w.row.n))}::int[])`)).orderBy(RW.n))
    .filter((r) => gs.has(grpKey(r.grp)));
  const skipped = new Map<number, string>();
  for (let checked = false; ; checked = true) {
    const all = [...live.map((w) => (skipped.has(w.row.n) ? keepWork(w.row) : w)), ...rest.map(keepWork)].sort((a, c) => a.row.n - c.row.n);
    const { ctx, inputs, retired, codeIds } = await loadBatchJudge(tx, me, rctx, 'code', all.map((w): StoredRow => ({
      ...toStored(w.row), values: w.values, pick: pickOf(w), choice: w.edit.choice !== undefined ? w.edit.choice : w.row.choice,
    })), { by: b.by, baselineId: b.baselineId, changed: new Map(all.map((w) => [w.row.n, w.changed])) });
    if (!checked) assertSameCheck(b, ctx);
    const js = (await judgeBatchRowsYielding(inputs, ctx, retired)).map((j, i) => keepPick(j, inputs[i]!.pick ?? null, all[i]!.row.cands));
    let more = false;
    if (skipOff) {
      all.forEach((w, i) => {
        const j = js[i]!;
        if (w.changed.size && j.st === 'err' && j.bad && w.changed.has(j.bad)) { skipped.set(w.row.n, `바꾼 뒤 규칙에 맞지 않음 — ${j.why}`); more = true; }
      });
    }
    if (!more) return { all, js, codeIds, skipped };
  }
}

/** 저장된 판정과 같은가(함께 다시 판정한 행 — 판정 · 규칙 · 칸 · 사유 · 사유 목록 · 현재 값이 바뀐 것만 저장) */
const sameJudge = (row: RowRow, j: DictRowJudgement) =>
  row.st === j.st && (row.rule ?? null) === (j.rule ?? null) && (row.bad ?? null) === (j.bad ?? null) && (row.why ?? '') === (j.why ?? '')
  && JSON.stringify(row.probs ?? null) === JSON.stringify(j.probs ?? null) && sameRec(row.old as Record<string, unknown> | null, j.old as Record<string, unknown> | null);

/** 고치지 않은 다른 행의 이름(파일 안 겹침 판정 — 코드값 아닌 종류) — h로 가려지는 행은 보이는 분류가 err라 상대가 아니다 */
/**
 * 고친 행과 겹쳐 오류로 저장된 짝 행(TP4002b-01 · BH-excel-import-123) — 칸 고치기는 고친 행만 다시 판정하므로, 짝 행의 저장 오류(결재 재검사의
 * 약어 · 이름 겹침, 파일 안 같은 이름, 같은 항목 ID X-DUPID)가 고친 뒤에도 남아 신청 준비(judgeAll)가 ‘판정 변경’으로 막았다. 그 짝을 함께 다시 판정한다.
 *  - 약어 · 이름 겹침: 고치기 전 행의 이름 · 약어와 같은 오류 행. 같이 신청하는 다른 행(오류 아닌 행 · 고친 행의 새 값 · 다른 짝)을 peers로 넘겨 결재 재검사처럼 본다 —
 *    셋이 겹쳐 하나만 고치면 남은 둘은 계속 오류
 *  - X-DUPID: 고치기 전 항목 ID가 같은 오류 행 — 그 ID를 쓰는 행이 이제 하나뿐이면 파일 규칙을 풀고(released) 다시 판정
 */
const tarr = (xs: readonly string[]) => sql`${sql.param([...xs])}::text[]`;
/** 고친 행이 새로 붙인 항목 ID를 묶음의 다른 행(고친 행 빼고)도 쓰는가 — 첫 짝만 */
async function sameIdRows(tx: DbTx, batchId: string, got: ReadonlyArray<{ n: number; id: string }>, h: HiddenRows | null): Promise<Array<{ n: number; id: string; other: RowRow }>> {
  if (!got.length) return [];
  const others = (await tx.select().from(RW).where(and(eq(RW.batchId, batchId), IN_SCOPE, sql`${RW.st} not in ('missing', 'out')`,
    sql`${RW.n} <> all(${sql.param(got.map((g) => g.n))}::int[])`, sql`${RW.itemId} = any(${tarr(got.map((g) => g.id))})`)).orderBy(RW.n)).filter((r) => !isIdHidden(h, r));
  return got.flatMap((g) => {
    const o = others.find((r) => r.itemId === g.id);
    return o ? [{ ...g, other: o }] : [];
  });
}
async function overlapPartners(tx: DbTx, b: BatchRow, edited: ReadonlyArray<{ before: RowRow; after: RowRow; j: DictRowJudgement | undefined }>, h: HiddenRows | null) {
  const out = { rows: [] as RowRow[], peers: new Map<number, ReturnType<typeof dictRowItem>[]>(), released: new Set<number>(), edPeers: new Map<number, ReturnType<typeof dictRowItem>[]>() };
  if (!edited.length || b.kind === 'code') return out;
  const eds = new Set(edited.map((x) => x.before.n));
  // 저장 오류(결재 재검사 겹침 등)였는데 행 하나 재판정으로 통과한 고친 행(R01) — 신청 준비(judgeAll again)처럼 같이 신청하는 행(고친 다른 행의 새 값 포함)과 다시 본다
  const again = edited.filter((x) => x.before.st === 'err' && !['X-DUPID', 'X-ZERO'].includes(x.before.rule ?? '') && x.j && x.j.st !== 'err');
  const keys = [...new Set(edited.flatMap((x) => [x.before.name, x.before.abbr]).map((s) => (s ?? '').trim()).filter(Boolean))];
  const ids = [...new Set(edited.map((x) => x.before.itemId).filter((x): x is string => !!x))];
  if (!keys.length && !ids.length && !again.length) return out;
  const notEd = sql`${RW.n} <> all(${sql.param([...eds])}::int[])`;
  const cand = keys.length || ids.length ? (await tx.select().from(RW).where(and(eq(RW.batchId, b.id), IN_SCOPE, notEd, eq(RW.st, 'err'), sql`(
    (${RW.rule} not in ('X-DUPID', 'X-ZERO') and (${RW.name} = any(${tarr(keys)}) or ${RW.abbr} = any(${tarr(keys)})))
    or (${RW.rule} = 'X-DUPID' and ${RW.itemId} = any(${tarr(ids)})))`)).orderBy(RW.n)).filter((r) => !isIdHidden(h, r)) : [];
  if (!cand.length && !again.length) return out;
  // X-DUPID 짝 — 그 ID를 쓰는 행 수(고친 행은 새 ID로)
  const dupIds = [...new Set(cand.filter((r) => r.rule === 'X-DUPID').map((r) => r.itemId!))];
  const left = new Map<string, number>();
  if (dupIds.length) {
    const cs = await tx.select({ id: RW.itemId, c: sql<number>`count(*)::int` }).from(RW)
      .where(and(eq(RW.batchId, b.id), IN_SCOPE, notEd, sql`${RW.st} not in ('missing', 'out')`, sql`${RW.itemId} = any(${tarr(dupIds)})`)).groupBy(RW.itemId);
    for (const c of cs) left.set(c.id!, Number(c.c));
    for (const x of edited) if (x.after.itemId && left.has(x.after.itemId)) left.set(x.after.itemId, left.get(x.after.itemId)! + 1);
  }
  const twins = cand.filter((r) => r.rule === 'X-DUPID' && left.get(r.itemId!) === 1);
  for (const r of twins) out.released.add(r.n);
  const overlap = cand.filter((r) => r.rule !== 'X-DUPID');
  if (overlap.length || again.length) {
    // 같이 신청하는 다른 행 — 이름 · 약어가 짝 · 다시 볼 고친 행과 같은 오류 아닌 행 + 고친 행(오류가 아니면 새 값) + 다른 짝
    const agItems = again.map((x) => ({ n: x.after.n, it: dictRowItem(b.kind, x.j!.values, x.j!.parts) }));
    const pk = [...new Set([...overlap.flatMap((r) => [r.name, r.abbr]), ...agItems.flatMap((x) => [x.it.name, x.it.abbr])].map((s) => (s ?? '').trim()).filter(Boolean))];
    const others = await tx.select().from(RW).where(and(eq(RW.batchId, b.id), IN_SCOPE, notEd, sql`${RW.st} not in ('err', 'missing', 'out')`,
      sql`(${RW.name} = any(${tarr(pk)}) or ${RW.abbr} = any(${tarr(pk)}))`));
    const pool = [
      ...others.map((r) => ({ n: r.n, it: dictRowItem(b.kind, rowValues(r)) })),
      ...edited.filter((x) => x.j && x.j.st !== 'err').map((x) => ({ n: x.after.n, it: dictRowItem(b.kind, x.j!.values, x.j!.parts) })),
      ...overlap.map((r) => ({ n: r.n, it: dictRowItem(b.kind, rowValues(r)) })),
    ];
    for (const r of overlap) {
      const name = (r.name ?? '').trim(), abbr = (r.abbr ?? '').trim();
      out.peers.set(r.n, pool.filter((p) => p.n !== r.n && ((name && p.it.name === name) || (abbr && p.it.abbr === abbr))).map((p) => p.it));
    }
    for (const x of agItems) {
      const peers = pool.filter((p) => p.n !== x.n && ((x.it.name && p.it.name === x.it.name) || (x.it.abbr && p.it.abbr === x.it.abbr))).map((p) => p.it);
      if (peers.length) out.edPeers.set(x.n, peers);
    }
  }
  out.rows = [...twins, ...overlap].sort((x, y) => x.n - y.n);
  return out;
}

async function otherNames(tx: DbTx, batchId: string, kind: DictBatchKind, except: readonly number[], h: HiddenRows | null): Promise<Set<string>> {
  const rows = await tx.select({ name: RW.name, dg: RW.dg, type: RW.type, len: RW.len, scale: RW.scale })
    .from(RW).where(and(eq(RW.batchId, batchId), sql`${RW.n} <> all(${sql.param([...except])}::int[])`, sql`${shownSt(h)} not in ('err', 'missing', 'out')`));
  return new Set(rows.map((r) => rowName(kind, { name: r.name ?? undefined, dg: r.dg ?? undefined, type: r.type ?? undefined, len: r.len ?? undefined, scale: r.scale ?? undefined })));
}

/** 도메인그룹 칸 이름 → 분류(id · 그룹 id) · 그룹 id(사용 중인 것만) — 판정 문맥(loadCheckEnv classes · groups)에서 */
export interface DomainRefs { classes: ReadonlyMap<string, { id: string; group: string }>; groups: ReadonlyMap<string, string> }
const NO_REFS: DomainRefs = { classes: new Map(), groups: new Map() };
export function domainRefsOf(ctx: Pick<DictBatchCtx, 'classes' | 'groups'>): DomainRefs {
  const classes = new Map<string, { id: string; group: string }>();
  // 문맥 분류는 DB 행(checkBaseFrom — id 포함)이다. 타입(CheckClass)에 id가 없어 있는 것만 쓴다
  for (const c of ctx.classes ?? []) if (c.active && 'id' in c && typeof c.id === 'string') classes.set(c.name, { id: c.id, group: c.group });
  return { classes, groups: new Map((ctx.groups ?? []).filter((g) => g.active).map((g) => [g.name, g.id])) };
}

/**
 * 결재 항목(rules dictBatchItems) → 결재 신청 항목(approvals DictRequestItemInput). after = 반영 때 사전 칸에 넣을 값(apply.sql pickAfter 키):
 * 단어 eng · description, 도메인 dataType · length · scale · description, 용어 description(+ dom · parts 항목 칸), 코드값 values(저장 값 + 파일 행 병합 — 반영은 목록을 통째로 바꾼다).
 * 코드값 병합(TP3103-02): 저장 값은 사용 중인 값만(미사용 값은 목록에 넣지 않아 그대로 미사용), 저장 값의 상위 코드값(parentValue)은 그대로 —
 * 반영(apply codeValues)이 목록에 없는 값은 사용 중지하고 parent_value를 목록 값으로 덮어쓰므로, 고친 값 몇 개만 바뀌고 나머지는 그대로 남는다.
 * 사용 중 값의 상위가 미사용이면 그 상위 값도 미사용(status retired) 그대로 싣는다(kept — 빠지면 ‘상위 값이 목록에 없음’으로 막힌다, T-P3-902 수정 1).
 * 미사용은 after.retireWhy에 사유(신청 기록 — 반영은 사용 중지만).
 */
export function toRequestItems(kind: DictBatchKind, items: readonly DictBatchItem[], rows: readonly PlanRow[], codes: Readonly<Record<string, { vals: ReadonlyArray<{ v: string; nm: string; ord: number }> }>>,
  parents: Readonly<Record<string, Readonly<Record<string, string | null>>>> = {}, kept: KeptParents = {}, refs: DomainRefs = NO_REFS,
): DictRequestItemInput[] {
  const byKey = new Map(rows.map((x) => [`r${x.r ?? `n${x.n}`}`, x]));
  return items.map((it) => {
    const base: DictRequestItemInput = { key: it.key, kind: it.kind, op: it.op, name: it.name, abbr: it.abbr ?? '' };
    if (it.id) base.itemId = it.id;
    if (it.ver != null) base.itemVer = it.ver;
    if (it.op === 'retire') return { ...base, after: { retireWhy: it.why ?? '' } };
    if (kind === 'code') {
      const stored = codes[it.name]?.vals ?? [];
      const pv = parents[it.name] ?? {};
      const merged = new Map(stored.map((v) => [v.v, { value: v.v, meaning: v.nm, sort: v.ord, parentValue: pv[v.v] ?? null }]));
      for (const v of it.vals ?? []) {
        const was = merged.get(v.v);
        merged.set(v.v, { value: v.v, meaning: v.nm, sort: v.ord || (was?.sort ?? merged.size + 1), parentValue: was?.parentValue ?? null });
      }
      const off = (kept[it.name] ?? []).filter((x) => !merged.has(x.value)).map((x) => ({ ...x, status: 'retired' }));
      return { ...base, after: { values: [...merged.values(), ...off] } };
    }
    const row = byKey.get(it.key);
    const v = row?.values ?? {};
    const after: Record<string, unknown> = {};
    if (it.op === 'change') { after.name = it.name; if (it.abbr) after.abbr = it.abbr; }
    if (v.desc !== undefined) after.description = v.desc;
    if (kind === 'word' && v.eng !== undefined) after.eng = v.eng;
    if (kind === 'domain') {
      if (v.type) after.dataType = v.type;
      const len = Number(v.len), sc = Number(v.scale);
      if (v.len && Number.isInteger(len) && len >= 0) after.length = len;
      if (v.scale && Number.isInteger(sc) && sc >= 0) after.scale = sc;
      // 도메인그룹 칸 = 분류 이름(그 분류 + 분류의 그룹) 또는 그룹 이름(그룹만 — 분류 연결은 끊는다). 못 찾는 이름은 판정(checkItem 분류 · 그룹 검사)이 이미 막았다(F-1205)
      const dg = (v.dg ?? '').trim();
      const cls = dg ? refs.classes.get(dg) : undefined;
      const grp = dg && !cls ? refs.groups.get(dg) : undefined;
      if (cls) { after.classId = cls.id; after.groupId = cls.group; }
      else if (grp) { after.classId = ''; after.groupId = grp; }
    }
    if (it.dom) base.dom = it.dom;
    if (it.parts?.length) base.parts = [...it.parts];
    return { ...base, after };
  });
}


/** 신청할 코드값 목록(toRequestItems)의 막는 문제 — 신청 검사 checkItem과 같은 규격 · 같은 함수 */
function codeListBlocks(items: readonly DictRequestItemInput[], codes: Readonly<Record<string, DictCodeMeta>>, pol?: CheckPolicy): string[] {
  return items.flatMap((it) => {
    const m = codes[it.name];
    const vals = codeValuesFrom(it.after?.values);
    if (!m || !vals.ok) return [];
    // 무규격 코드에는 값을 더할 수 없다 — 판정 codeSelfErr · 사전 표와 같은 규칙 · 같은 문구(F-1205)
    if (!codeHasSpec(m)) return [`코드 '${it.name}' — ${CODE_NO_SPEC_WHY}`];
    const spec = codeSpecOf({ dom: m.dom, domain: { dataType: m.dataType, length: m.len, allowed: m.allowed }, ownType: m.ownType, ownLength: m.ownLength });
    // 검수 기준 글자 규칙(막는 것만 — 신청 검사 toCheckItem → itemRuleProblems와 같은 목록 · 같은 함수 · 같은 수준, T-P3-G6F1)
    const chars = pol
      ? vals.values.flatMap((v) => [...ruleProblems('code', 'value', v.value, pol), ...ruleProblems('code', 'valueName', v.meaning, pol)]
        .filter((p) => p.lvl === 'block').map((p) => `코드 '${it.name}' — 코드값 '${v.value}': ${p.msg}`))
      : [];
    return [...codeValueProblems(vals.values.map((v) => ({ v: v.value, nm: v.meaning, parent: v.parentValue })), spec).map((msg) => `코드 '${it.name}' — ${msg}`), ...chars];
  });
}

/** 신청 내용에 들어가는 칸(rules DICT_BATCH_CMP_R + 용어 약어 — 계산 값) */
const SUB_FIELDS: Readonly<Record<DictBatchKind, ReadonlyArray<keyof DictRowValues>>> = {
  word: ['name', 'abbr', 'eng', 'desc'], domain: ['name', 'dg', 'type', 'len', 'scale', 'desc'], term: ['name', 'abbr', 'dom', 'desc'], code: ['grp', 'v', 'nm', 'ord'],
};
const sameRec = (a: Record<string, unknown> | null | undefined, c: Record<string, unknown> | null | undefined): boolean => {
  const x = a ?? {}, y = c ?? {};
  const kx = Object.keys(x), ky = Object.keys(y);
  if (kx.length !== ky.length) return false;
  return kx.every((k) => k in y && String(x[k] ?? '') === String(y[k] ?? ''));
};
/**
 * 저장 판정과 지금 재판정이 다른가(TP3103-04 · 05) — 분류, 신청 값(3방향 병합 값 · 용어 약어), 현재 사전 값(old — 짝지은 항목이 바뀌면, 곧 현재 버전이 바뀌면 달라진다).
 * 하나라도 다르면 신청 내용(연산 · 값 · 기대 버전)이 검증 때 보여 준 것과 달라진다 → 409 DICT_BATCH_CHANGED의 rows.
 */
export function judgementChanged(kind: DictBatchKind, stored: RowRow, j: DictRowJudgement): boolean {
  if (stored.st !== j.st) return true;
  const sv = rowValues(stored) as Record<string, string | undefined>;
  const jv = j.values as Record<string, string | undefined>;
  for (const f of SUB_FIELDS[kind]) if ((sv[f] ?? '') !== (jv[f] ?? '')) return true;
  return !sameRec(stored.old as Record<string, unknown> | null, j.old as Record<string, unknown> | null);
}
