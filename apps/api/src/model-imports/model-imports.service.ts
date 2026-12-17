/**
 * 엑셀 정의서 가져오기 — 조회 · 선택 바꾸기(재계획) · 적용 · 버리기 · 가져오기 취소(T-P2-302 할 일 6 ~ 11).
 * 계획은 @neodb/rules planModelDef 하나(worker 첫 계획과 같은 함수) — 입력은 plan-context.ts가 DB에서 읽는다.
 * 적용 경로(D-038): ㉠ 새 영역 = 이 트랜잭션에서 영역 · seq 0 before_import · seq 1 갱신 · change_batches 직접.
 * ㉡ 기존 영역 · 항목 단위 취소 = collab 묶음 끝점(ModelApplyPort, T-P2-403b) — 트랜잭션 A(검사 · 재계획 · 삭제 집합)를 커밋한 뒤 부른다(F-422).
 *    상태 · 감사는 collab 묶음 트랜잭션이 쓴다. 포트가 없으면(collab 주소 없음) 409 CONFLICT_STATE(collab_apply_pending).
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, sql } from 'drizzle-orm';
import { appendYdocUpdates, schema, type DbTx } from '@neodb/db';
import {
  basisChanges, DEFAULT_IMPORT_CHOICES, IMPORT_CHANGE_BATCH_KIND, importCheckpointLabel, importCommitGate, planSignature, viewPlan,
  type Actor, type ImportBasis, type ImportChoices, type ModelDefDraft, type ModelDefPlan, type ModelDefPlanSummary, type ModelDefPlanView,
} from '@neodb/domain';
import { SCHEMA_VER, batchRequestKey, liveItems, type BatchRequest, type BatchReviewItem, type ImportDbcatPayload, type ImportExcelPayload, type ImportStdMark, type RestorePayload } from '@neodb/model-doc';
import { planFileIssuesOf, replanIssueRows, type IssueRow, type PlanEntity, type SheetMapping } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { buildNewAreaDoc, MODEL_APPLY_PORT, type ModelApplyPort } from './apply.js';
import { collabFailureError } from './collab-apply.client.js';
import { systemOff } from './ddl-upload.service.js';
import { issueForViewer, VIEWER_CODES } from './issue-view.js';
import {
  AREA, B, CB, D, I, MV, SYS, audit, batchForView, deny, notFound, openVersion, recheckActor, toDto, uniqueViolation, userName, visibleAreas, writePerms,
  type BatchRow, type ModelImportDto, type WriteOrigin,
} from './access.js';
import {
  encodeCursor, parseChoicesUpdate, parseCommit, parseHistoryQuery, parseIfMatch, parseIssuesQuery, parseUndo, uuidOrNull, type TargetInput,
} from './model-imports-input.js';
import { loadImportStd, loadStdEst } from './std-est.js';
import { loadActorRow, loadDoc, loadDocAt, loadPlanContext, planModelDefCtx, rulesCtx, type DocState, type PlanContext } from './plan-context.js';
import { canUser, lookupDenyCode } from '@neodb/rules';

const IC = schema.itemChanges, CP = schema.ydocCheckpoints, YU = schema.ydocUpdates, AUD = schema.auditEvents;
const stale = () => fail('CONFLICT_STALE_REVISION');
/** 행 잠금 뒤 rev 불일치(409 stale)인가 — 결과 불명 뒤 다시 보낸 요청이 원래 요청의 늦은 커밋과 엇갈린 경우를 가린다(TP2403b-07) */
const isStale = (e: unknown): boolean => e instanceof AppError && (e.getResponse() as { code?: string }).code === 'CONFLICT_STALE_REVISION';
const stateErr = (action: string, reason: string) => fail('CONFLICT_STATE', { action }, { detail: { reason } });

/** 저장 초안(draft jsonb) — ModelDefDraft + 시트별 머리글 연결(sheets, 저장 전용 — 응답 draft에서는 뺀다) */
type StoredDraft = ModelDefDraft & { sheets?: SheetMapping[] };
type DraftRow = typeof D.$inferSelect;
/** 쓰기 트랜잭션에서 잠근 시스템 행의 상태 */
type SysState = { off: boolean; deletedAt: Date | null };

export interface ImportSummaryDto extends ModelDefPlanSummary { tables: number }
export interface ModelImportDetailDto { batch: ModelImportDto; sheets: SheetMapping[]; summary: ImportSummaryDto | null }

/** 새 영역 설명 최대 길이(영역 만들기 계약 description maxLength) */
export const AREA_DESC_MAX = 1000;
/** 엑셀 가져오기로 만든 새 영역의 설명 — 목업 import-excel.html 633줄 `엑셀 ‘${FILE}’에서 가져옴`(BH-import-excel-068). 길면 파일 이름을 잘라 최대 길이 안에 맞춘다(글자 단위). */
/**
 * 지금 작업 버전에서 이 가져오기를 취소할 수 있나(F-590 · 26 §8-1) — 적용 상태 · 반영 버전 = 영역의 지금 버전 · 그 버전이 편집 중.
 * 결재 중(LOCK_HELD) · 확정본(CONFLICT_STATE)은 취소 요청이 막히므로 false. 권한 · 범위는 취소 요청 때 다시 본다(이 값은 화면 표시용)
 */
export function importUndoableHere(status: string, ver: number | null, cur: { ver: number; state: string } | null): boolean {
  return status === 'applied' && ver !== null && !!cur && cur.ver === ver && cur.state === 'edit';
}

export function importedAreaDescription(fileName: string, kind: BatchRow['kind'] = 'model_def'): string {
  const head = kind === 'ddl' ? 'DDL ‘' : '엑셀 ‘', tail = '’에서 가져옴';
  const room = AREA_DESC_MAX - [...head].length - [...tail].length;
  const name = [...fileName];
  return head + (name.length > room ? name.slice(0, room - 1).join('') + '…' : fileName) + tail;
}

const ACTION_LABEL: Record<string, string> = { add: '추가', skip: '건너뜀(이미 있음)', revive: '되살리기', exclude: '제외' };

/** 계획이 달라진 표 목록(조각 PlanChange) — 테이블 동작 · 일치 대상 · 되살리기 · 관계 */
export function planChanges(before: ModelDefPlan, after: ModelDefPlan): Array<{ table: string; before: string; after: string; why: string }> {
  const out: Array<{ table: string; before: string; after: string; why: string }> = [];
  const old = new Map(before.tables.map((t) => [t.phys, t]));
  for (const t of after.tables) {
    const o = old.get(t.phys);
    if (!o) continue;
    const ms = (x: typeof t) => x.matches.map((m) => `${m.areaId}/${m.entityId}`).sort().join(',');
    const rv = (x: typeof t) => (x.revive ? `${x.revive.source}/${x.revive.entityId}:${x.reviveChoice}` : '');
    if (o.action !== t.action) out.push({ table: t.phys, before: ACTION_LABEL[o.action]!, after: ACTION_LABEL[t.action]!, why: t.action === 'skip' ? '그사이 같은 이름의 엔터티가 생겼습니다' : t.action === 'exclude' ? '그사이 막는 문제가 생겼습니다' : '그사이 대상이 바뀌었습니다' });
    else if (ms(o) !== ms(t)) out.push({ table: t.phys, before: ACTION_LABEL[o.action]!, after: ACTION_LABEL[t.action]!, why: '일치하는 엔터티가 바뀌었습니다' });
    else if (rv(o) !== rv(t)) out.push({ table: t.phys, before: ACTION_LABEL[o.action]!, after: ACTION_LABEL[t.action]!, why: '되살릴 엔터티가 바뀌었습니다' });
  }
  const key = (p: ModelDefPlan) => new Map(p.relations.filter((r) => r.status === 'new' && r.take).map((r) => [`${r.child}|${r.parentAreaId ?? r.parentKind}|${r.parentPhys}|${r.columns.map((c) => c.col).join(',')}`, r]));
  const a = key(before), b = key(after);
  for (const [k, r] of b) if (!a.has(k) || a.get(k)!.parentEntityId !== r.parentEntityId) out.push({ table: r.child, before: a.has(k) ? '관계 연결' : '관계 없음', after: '관계 연결', why: `부모 ${r.parentPhys} 연결이 바뀌었습니다` });
  for (const [k, r] of a) if (!b.has(k)) out.push({ table: r.child, before: '관계 연결', after: '관계 없음', why: `부모 ${r.parentPhys}에 더는 이을 수 없습니다` });
  return out;
}

@Injectable()
export class ModelImportsService {
  constructor(@InjectDb() private readonly db: Db, @Optional() @Inject(MODEL_APPLY_PORT) private readonly applyPort?: ModelApplyPort) {}

  // ---- 조회

  async get(actor: Actor, rawId: string): Promise<ModelImportDetailDto> {
    const b = await batchForView(this.db, actor, uuidOrNull(rawId), '가져오기 조회');
    return this.detail(this.db, b);
  }

  private async detail(db: Db | DbTx, b: BatchRow): Promise<ModelImportDetailDto> {
    const [d] = await db.select().from(D).where(eq(D.batchId, b.id));
    const draft = d?.draft as unknown as StoredDraft | undefined;
    const plan = d?.plan as unknown as ModelDefPlan | undefined;
    return {
      batch: toDto(b, await userName(db, b.by)),
      sheets: draft?.sheets ?? [],
      summary: plan && draft ? { tables: draft.tables.length, ...plan.summary } : null,
    };
  }

  async listIssues(actor: Actor, rawId: string, raw: Record<string, unknown>): Promise<{ items: IssueRow[]; nextCursor: string | null }> {
    const b = await batchForView(this.db, actor, uuidOrNull(rawId), '가져오기 조회');
    const q = parseIssuesQuery(raw);
    const after = q.cursor === null ? 0 : /^\d{1,9}$/.test(q.cursor) ? Number(q.cursor) : (() => { throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' }); })();
    const rows = await this.db.select().from(I)
      .where(and(eq(I.batchId, b.id), gt(I.n, after), q.lv ? eq(I.lv, q.lv) : undefined))
      .orderBy(asc(I.n)).limit(q.limit + 1);
    const page: IssueRow[] = rows.slice(0, q.limit).map((r) => ({ n: r.n, lv: r.lv, whole: r.whole, sheet: r.sheet, row: r.row, col: r.col, code: r.code, msg: r.msg, params: r.params ?? null, tablePhys: r.tablePhys }));
    // TP4XLSP-01 · TP4XLSR-02 — 다른 영역 정보(건너뜀 근거 · 다른 영역 물리명 · 엔터티명 · 다른 영역 부모 참조)는 지금 조회자의 영역별 열람 권한으로 다시 가린다(저장 원본은 올린 사람 권한 · 응답에서만)
    let items = page;
    if (page.some((r) => VIEWER_CODES.test(r.code))) {
      const visible = await visibleAreas(this.db, actor, b.systemCode);
      items = page.map((r) => issueForViewer(r, visible));
    }
    return { items, nextCursor: rows.length > q.limit ? encodeCursor(String(items[items.length - 1]!.n)) : null };
  }

  async getPlan(actor: Actor, rawId: string): Promise<{ batchId: string; draftVer: number; planSeq: number; plannedAt: string; draft: ModelDefDraft; plan: ModelDefPlanView; commitGate: string }> {
    const b = await batchForView(this.db, actor, uuidOrNull(rawId), '가져오기 조회');
    if (b.status === 'reading' || b.status === 'failed') throw stateErr('계획 보기', b.status);
    const [d] = await this.db.select().from(D).where(eq(D.batchId, b.id));
    if (!d) throw stateErr('계획 보기', b.status);
    return this.planView(actor, b, d);
  }

  private async planView(actor: Actor, b: BatchRow, d: DraftRow) {
    const { sheets: _s, ...draft } = d.draft as unknown as StoredDraft;
    const plan = d.plan as unknown as ModelDefPlan;
    const visible = await visibleAreas(this.db, actor, b.systemCode);
    const choices = { ...DEFAULT_IMPORT_CHOICES, ...(b.choices as Partial<ImportChoices>) };
    const view = viewPlan(plan, visible);
    // 사전 기준 표준 예상(F-735 ① · BH-import-excel-090) — 사전 · 결재가 바뀌고 pend가 호출자마다 달라 저장하지 않고 응답 때 계산
    const stdEst = await loadStdEst(this.db, actor, draft as ModelDefDraft, plan, b.systemCode);
    return {
      batchId: b.id, draftVer: d.draftVer, planSeq: d.planSeq, plannedAt: d.plannedAt.toISOString(),
      draft: draft as ModelDefDraft, plan: { ...view, summary: { ...view.summary, stdEst } }, commitGate: importCommitGate(b.target, plan.summary, choices),
    };
  }

  async listByArea(actor: Actor, rawAreaId: string, raw: Record<string, unknown>) {
    const id = uuidOrNull(rawAreaId);
    const [a] = id ? await this.db.select({ id: AREA.id, systemCode: AREA.systemCode }).from(AREA).where(eq(AREA.id, id)) : [];
    const d = lookupDenyCode(rulesCtx(a ? { [a.id]: a.systemCode } : {}), actor, 'model.view', { area: id ?? rawAreaId }, !!a);
    if (d) throw deny(d, '가져오기 이력 조회', 'model.view');
    const q = parseHistoryQuery(raw);
    const rows = await this.db.select({ b: B, byName: schema.users.name, plan: D.plan }).from(B)
      .leftJoin(schema.users, eq(schema.users.id, B.by)).leftJoin(D, eq(D.batchId, B.id))
      .where(and(eq(B.areaId, a!.id), inArray(B.status, ['applied', 'undone'])))
      .orderBy(desc(B.appliedAt), desc(B.id));
    let from = 0;
    if (q.cursor !== null) {
      from = rows.findIndex((r) => r.b.id === q.cursor) + 1;
      if (from === 0) throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' });
    }
    const page = rows.slice(from, from + q.limit);
    // F-590 — 반영된 버전(변경 묶음 ver) · 지금 작업 버전(확정 아닌 최신, 없으면 최신 확정본 — 카탈로그 영역 version과 같은 고름)
    const cbIds = page.map((r) => r.b.changeBatchId).filter((x): x is string => !!x);
    const verOf = new Map((cbIds.length ? await this.db.select({ id: CB.id, ver: CB.ver }).from(CB).where(inArray(CB.id, cbIds)) : []).map((c) => [c.id, c.ver]));
    const [cur] = await this.db.select({ ver: MV.ver, state: MV.state }).from(MV).where(eq(MV.areaId, a!.id))
      .orderBy(desc(sql`${MV.state} <> 'confirmed'`), desc(MV.ver)).limit(1);
    const items = page.map((r) => {
      const s = (r.plan as unknown as ModelDefPlan | null)?.summary;
      const ver = r.b.changeBatchId ? (verOf.get(r.b.changeBatchId) ?? null) : null;
      return {
        id: r.b.id, kind: r.b.kind, fileName: r.b.fileName, by: r.b.by, byName: r.byName ?? r.b.by, appliedAt: (r.b.appliedAt ?? r.b.updatedAt).toISOString(), status: r.b.status as 'applied' | 'undone',
        tables: s?.ok ?? 0, excluded: s?.excluded ?? 0, changeBatchId: r.b.changeBatchId ?? '', undoable: r.b.status === 'applied',
        ver, undoableHere: importUndoableHere(r.b.status, ver, cur ?? null),
      };
    });
    return { items, nextCursor: from + q.limit < rows.length && page.length ? encodeCursor(page[page.length - 1]!.b.id) : null };
  }

  // ---- 쓰기 공통

  /** 쓰기 대상 묶음 — 권한(model.edit, 새 영역이면 area.create) · 범위 · 없음 */
  private async writable(actor: Actor, rawId: string, action: string, target?: TargetInput | null, permTarget?: string): Promise<BatchRow> {
    const id = uuidOrNull(rawId);
    const [b] = id ? await this.db.select().from(B).where(eq(B.id, id)) : [];
    if (!b) {
      const d = lookupDenyCode(rulesCtx(), actor, 'model.edit', { system: '' }, false);
      if (d && d !== 'NOT_FOUND') throw deny(d, action, 'model.edit');
      throw notFound();
    }
    const tgt = permTarget ?? target?.target ?? b.target;
    for (const pid of writePerms(tgt)) {
      const ctx = rulesCtx(b.areaId ? { [b.areaId]: b.systemCode } : {});
      if (!canUser(ctx, actor, pid, { system: b.systemCode })) {
        const d = lookupDenyCode(ctx, actor, pid, { system: b.systemCode }, true);
        throw deny(d ?? 'FORBIDDEN', action, pid);
      }
    }
    return b;
  }

  /** 쓰기 트랜잭션 — 묶음 행 잠금 → 실행자 재검사 → rev 비교 → fn */
  private async writeTx<T>(actor: Actor, origin: WriteOrigin, b0: BatchRow, rev: number, perms: string, fn: (tx: DbTx, b: BatchRow, sys: SysState | null) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      // 시스템 행 잠금 — 같은 시스템의 영역 만들기 · 다른 가져오기 적용과 직렬화(시스템 테이블명 유일 판정). 잠근 행의 상태(사용 중지 · 삭제)는 fn이 다시 본다(TP5102-01)
      const [sys] = await tx.select({ off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, b0.systemCode)).for('no key update');
      const [b] = await tx.select().from(B).where(eq(B.id, b0.id)).for('update');
      if (!b) throw notFound();
      await recheckActor(tx, actor, origin, writePerms(perms).map((pid) => ({ pid, system: b.systemCode })));
      if (b.rev !== rev) throw stale();
      return fn(tx, b, sys ?? null);
    });
  }

  /** 재계획 — 최신 작업본 · 시스템 매핑 · 선택으로 같은 함수(planModelDef) */
  private async replan(tx: DbTx, b: BatchRow, d: DraftRow, target: TargetInput, choices: ImportChoices): Promise<{ plan: ModelDefPlan; rows: IssueRow[]; ctx: PlanContext }> {
    const viewer = await loadActorRow(tx, b.by);
    const ctx = await loadPlanContext(tx, { systemCode: b.systemCode, targetAreaId: target.target === 'existing_area' ? target.areaId : null, viewer });
    if (!ctx) throw notFound();
    const old = await tx.select().from(I).where(eq(I.batchId, b.id)).orderBy(asc(I.n));
    const rows0: IssueRow[] = old.map((r) => ({ n: r.n, lv: r.lv, whole: r.whole, sheet: r.sheet, row: r.row, col: r.col, code: r.code, msg: r.msg, params: r.params ?? null, tablePhys: r.tablePhys }));
    const { sheets: _s, ...draft } = d.draft as unknown as StoredDraft;
    const res = planModelDefCtx({
      draft: draft as ModelDefDraft, fileIssues: planFileIssuesOf(rows0), target: target.target, areaId: target.areaId,
      dbms: ctx.dbms, dbmsLabel: ctx.dbmsLabel, typeNames: ctx.typeNames, choices,
    }, ctx);
    return { plan: res.plan, rows: replanIssueRows(rows0, res), ctx };
  }

  private async savePlan(tx: DbTx, batchId: string, plan: ModelDefPlan, rows: IssueRow[], planSeq: number) {
    await tx.delete(I).where(eq(I.batchId, batchId));
    for (let i = 0; i < rows.length; i += 500) {
      await tx.insert(I).values(rows.slice(i, i + 500).map((r) => ({ batchId, n: r.n, lv: r.lv, whole: r.whole, sheet: r.sheet, row: r.row, col: r.col, code: r.code, msg: r.msg, params: r.params, tablePhys: r.tablePhys })));
    }
    await tx.update(D).set({ plan: plan as unknown as Record<string, unknown>, planSeq, plannedAt: new Date() }).where(eq(D.batchId, batchId));
  }

  private async targetBase(tx: DbTx, b: BatchRow, t: TargetInput, action: string): Promise<{ ver: number; seq: number } | null> {
    if (t.target !== 'existing_area') return null;
    const [a] = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.id, t.areaId!), eq(AREA.systemCode, b.systemCode), isNull(AREA.deletedAt))).for('share');
    if (!a) throw notFound();
    const v = await openVersion(tx, a.id, action, true);
    return { ver: v.ver, seq: (await loadDoc(tx, a.id, v.ver))?.seq ?? 0 };
  }

  /**
   * 멱등 키 차지 · 재생 전 대상 범위 검사(TP2302-03 · TP2011-01) — 적용 = model.edit(+ 새 영역이면 area.create), 취소 = model.edit.
   * 회수된 사용자가 같은 키로 저장된 성공 응답을 다시 받지 못한다.
   */
  async assertWriteScope(actor: Actor, rawId: string, op: 'commit' | 'undo'): Promise<void> {
    await this.writable(actor, rawId, op === 'commit' ? '모델 엑셀 가져오기' : '모델 엑셀 가져오기 취소', null, op === 'undo' ? 'existing_area' : undefined);
  }

  // ---- 선택 바꾸기(PUT choices)

  async updateChoices(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<ModelImportDetailDto> {
    const rev = parseIfMatch(ifMatch);
    const p = parseChoicesUpdate(body);
    const b0 = await this.writable(actor, rawId, '가져오기 선택 바꾸기', p.target);
    if (p.target?.target === 'existing_area') {
      const [a] = await this.db.select({ id: AREA.id, systemCode: AREA.systemCode }).from(AREA).where(and(eq(AREA.id, p.target.areaId!), isNull(AREA.deletedAt)));
      const d = lookupDenyCode(rulesCtx(a ? { [a.id]: a.systemCode } : {}), actor, 'model.edit', { area: p.target.areaId! }, !!a && a.systemCode === b0.systemCode);
      if (d) throw deny(d, '가져오기 선택 바꾸기', 'model.edit');
    }
    try {
      return await this.writeTx(actor, origin, b0, rev, p.target?.target ?? b0.target, async (tx, b) => {
        if (b.status !== 'ready') throw stateErr('선택을 바꾸', b.status);
        const target: TargetInput = p.target ?? { target: b.target, areaId: b.areaId, areaName: b.areaName };
        if (target.target === 'new_area' && target.areaName !== b.areaName) {
          const dup = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, b.systemCode), eq(AREA.name, target.areaName!)));
          if (dup.length) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
        }
        const base = await this.targetBase(tx, b, target, '선택을 바꾸');
        const [d] = await tx.select().from(D).where(eq(D.batchId, b.id));
        if (!d) throw stateErr('선택을 바꾸', b.status);
        const r = await this.replan(tx, b, d, target, p.choices);
        await this.savePlan(tx, b.id, r.plan, r.rows, base?.seq ?? 0);
        const [nb] = await tx.update(B).set({
          target: target.target, areaId: target.areaId, areaName: target.areaName, baseVer: base?.ver ?? null, baseSeq: base?.seq ?? null,
          choices: p.choices as unknown as Record<string, unknown>, basis: r.ctx.basis as unknown as Record<string, unknown>, rev: b.rev + 1, updatedAt: new Date(),
        }).where(eq(B.id, b.id)).returning();
        return this.detail(tx, nb!);
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (uniqueViolation(e) !== null) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
      throw e;
    }
  }

  // ---- 적용(POST commit)

  async commit(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin) {
    const rev = parseIfMatch(ifMatch);
    const { planSeq } = parseCommit(body);
    const b0 = await this.writable(actor, rawId, '모델 엑셀 가져오기');
    // 같은 If-Match의 적용이 이미 커밋됐으면(결과 불명 뒤 다시 보냄) 권한 재검사 뒤 최초 성공 응답을 DB로 만든다(TP2403b-07)
    if (b0.status === 'applied') { const done = await this.appliedResult(actor, origin, b0.id, rev, planSeq); if (done) return done; }
    let out: CommitOut;
    try {
      out = await this.writeTx<CommitOut>(actor, origin, b0, rev, b0.target, async (tx, b, sys) => {
        if (b.status !== 'ready') throw stateErr('가져오', b.status);
        // 올린 뒤 시스템이 사용 중지 · 삭제(보관)됐으면 잠근 시스템 행으로 막는다(W-6 — 올리기 판정과 같은 409, TP5102-01)
        if (sys && (sys.off || sys.deletedAt)) throw systemOff(sys.deletedAt ? 'deleted' : 'off', b.kind === 'ddl' ? 'DDL 가져오기' : '모델 엑셀 가져오기');
        const [d] = await tx.select().from(D).where(eq(D.batchId, b.id));
        if (!d) throw stateErr('가져오', b.status);
        if (d.planSeq !== planSeq) throw stale();
        // 기존 영역 = collab 쓰기 주인 경유(403b) — 포트가 없으면 막는다(D-038 범위 축소 — collab 주소가 없는 개발 · 시험 환경)
        if (b.target === 'existing_area' && !this.applyPort) throw stateErr('가져오', 'collab_apply_pending');
        const r = await this.planForCommit(tx, b, d);
        if (r.kind === 'changed') return r;
        if (b.target === 'existing_area') return { kind: 'send', send: this.importSend(actor, origin, b, d, r.plan, r.ctx, r.base!, await loadImportStd(tx, d.draft as unknown as ModelDefDraft, r.plan, b.systemCode)) };
        return { kind: 'done', result: await this.applyNewArea(tx, actor, origin, b, d, r.plan, r.ctx) };
      });
    } catch (e) {
      // 처음 읽을 때는 ready였는데 그사이 원래 RPC가 커밋했으면(잠근 행 = applied · rev + 1) 최신 상태로 최초 성공 응답(TP2403b-07)
      if (isStale(e)) { const done = await this.appliedResult(actor, origin, b0.id, rev, planSeq); if (done) return done; }
      if (e instanceof AppError) throw e;
      if (uniqueViolation(e) !== null) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
      throw e;
    }
    if (out.kind === 'changed') throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: out.detail });
    if (out.kind === 'done') return out.result;
    // ㉡ 기존 영역 — 트랜잭션 A를 커밋한 뒤에 collab 묶음 끝점을 부른다(F-422: DB 트랜잭션 · 풀 연결을 잡은 채 기다리지 않음).
    // 성공이면 api는 더 쓰지 않는다 — 묶음 행 applied · rev · 감사는 collab 묶음 트랜잭션이 같은 커밋으로 썼다(§13.5)
    return this.sendImport(actor, origin, b0, out.send, false);
  }

  /**
   * 적용 직전 재계획(트랜잭션 A) — 최신 작업본으로 다시 계획해 서명이 다르면 새 계획 저장 · rev + 1 뒤 changed(호출한 쪽이 409).
   * 같으면 막힘 판정(IMPORT_BLOCKED) 뒤 적용할 계획. 기존 영역은 버전 행을 잠그지 않는다(targetBase — F-422).
   */
  private async planForCommit(tx: DbTx, b: BatchRow, d: DraftRow, extra: ReturnType<typeof planChanges> = []): Promise<
    { kind: 'changed'; detail: CommitChanged } | { kind: 'plan'; plan: ModelDefPlan; ctx: PlanContext; base: { ver: number; seq: number } | null }
  > {
    const target: TargetInput = { target: b.target, areaId: b.areaId, areaName: b.areaName };
    const base = await this.targetBase(tx, b, target, '가져오');
    const choices = { ...DEFAULT_IMPORT_CHOICES, ...(b.choices as Partial<ImportChoices>) };
    const r = await this.replan(tx, b, d, target, choices);
    const oldPlan = d.plan as unknown as ModelDefPlan;
    const basis = basisChanges({ ...(b.basis as unknown as ImportBasis) }, r.ctx.basis);
    if (planSignature(oldPlan) !== planSignature(r.plan)) {
      // 다르면 새 근거 · 새 계획을 저장하고(ready 그대로) 409 — 트랜잭션은 커밋한다
      await this.savePlan(tx, b.id, r.plan, r.rows, base?.seq ?? 0);
      await tx.update(B).set({ basis: r.ctx.basis as unknown as Record<string, unknown>, baseSeq: base?.seq ?? b.baseSeq, rev: b.rev + 1, updatedAt: new Date() }).where(eq(B.id, b.id));
      return { kind: 'changed', detail: { basis, changes: [...planChanges(oldPlan, r.plan), ...extra] } };
    }
    const gate = importCommitGate(b.target, r.plan.summary, choices);
    if (gate !== 'ok') throw fail('IMPORT_BLOCKED', undefined, { detail: { gate, ...(gate === 'needChoice' ? { need: 'skipBlocked', tables: r.plan.tables.filter((t) => t.action === 'exclude').map((t) => t.phys) } : {}) } });
    return { kind: 'plan', plan: r.plan, ctx: r.ctx, base };
  }

  /** collab 묶음 요청(import_excel) — 계약 @neodb/model-doc batch-protocol. requestKey = 묶음 id + 보낼 때의 rev(재시도 계약) */
  private importSend(actor: Actor, origin: WriteOrigin, b: BatchRow, d: DraftRow, plan: ModelDefPlan, ctx: PlanContext, base: { ver: number; seq: number }, std: Record<string, ImportStdMark>): ImportSend {
    const { sheets: _s, ...draft } = d.draft as unknown as StoredDraft;
    // 다른 영역 부모 — 올린 사람이 열람할 수 있는 영역 확정본 가운데 계획이 실제로 잇는 것만(TP2302-04)
    const want = new Set(plan.relations.filter((x) => x.status === 'new' && x.take && x.parentKind === 'other').map((x) => `${x.parentAreaId}/${x.parentEntityId}`));
    const others: Record<string, PlanEntity> = {};
    for (const a of ctx.areas) if (a.visible) for (const e of a.confirmed?.entities ?? []) { const k = `${a.areaId}/${e.id}`; if (want.has(k)) others[k] = e; }
    // 확정본에서 되살릴 엔터티 — 대상 영역의 유효 확정본
    const reviveIds = new Set(plan.tables.filter((t) => t.action === 'revive' && t.revive?.source === 'confirmed').map((t) => t.revive!.entityId));
    const revive: Record<string, PlanEntity> = {};
    for (const e of ctx.areas.find((a) => a.areaId === b.areaId)?.confirmed?.entities ?? []) if (reviveIds.has(e.id)) revive[e.id] = e;
    const req: BatchRequest = {
      kind: 'import_excel', requestKey: batchRequestKey('import_excel', b.id, b.rev), baseSeq: base.seq,
      expect: { importBatchId: b.id, importBatchRev: b.rev, planSeq: d.planSeq },
      actor: { id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 },
      origin: { ip: origin.ip, ua: origin.ua ?? null, requestId: origin.requestId ?? null },
      audit: {
        act: importAct(b.kind), kind: 'work', target: `${b.fileName} (${b.id})`, sysCode: b.systemCode,
        why: `기존 업무 영역 ${b.areaId} · 추가만 · 테이블 ${plan.summary.ok}`, after: { batchId: b.id, fileSha256: b.fileSha256 },
      },
      payload: {
        batchId: b.id, fileHash: b.fileSha256, fileName: b.fileName, draft: draft as unknown as ImportExcelPayload['draft'],
        plan: plan as unknown as ImportExcelPayload['plan'], otherEntities: others, reviveEntities: revive, std, // T-P5-G6F6 — 속성 표준 상태(목업 253줄 stdOf)
      } satisfies ImportExcelPayload,
    };
    return { areaId: b.areaId!, ver: base.ver, req, summary: plan.summary };
  }

  /** collab 호출과 결과 대응(할 일 7) — plan_changed는 새 트랜잭션에서 다시 계획해 서명이 같으면 새 기준 순번으로 1번만 다시 보낸다 */
  private async sendImport(actor: Actor, origin: WriteOrigin, b0: BatchRow, s: ImportSend, retried: boolean): Promise<CommitDone> {
    const o = await this.applyPort!.send(s.areaId, s.ver, s.req);
    if (o.kind === 'ok') return importDone(s, o.reply.changeBatchId);
    if (o.kind === 'unknown') {
      // 결과 불명(시간 초과 · 연결 끊김 · 503) — 묶음 행을 다시 읽어 collab이 반영했으면 DB로 성공 응답을 만든다
      const [b] = await this.db.select().from(B).where(eq(B.id, b0.id));
      if (b && b.status === 'applied' && b.changeBatchId && b.rev === s.req.expect.importBatchRev! + 1) return importDone(s, b.changeBatchId);
      throw stateErr('가져오', 'collab_unavailable');
    }
    if (o.status === 409 && o.failure?.code === 'plan_changed') {
      const review = reviewChanges(o.failure.review ?? []);
      if (retried) throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: { basis: [], changes: review } });
      const next = await this.writeTx<{ kind: 'changed'; detail: CommitChanged } | { kind: 'send'; send: ImportSend }>(actor, origin, b0, s.req.expect.importBatchRev!, 'existing_area', async (tx, b) => {
        if (b.status !== 'ready') throw stateErr('가져오', b.status);
        const [d] = await tx.select().from(D).where(eq(D.batchId, b.id));
        if (!d) throw stateErr('가져오', b.status);
        const r = await this.planForCommit(tx, b, d, review);
        if (r.kind === 'changed') return r;
        return { kind: 'send', send: this.importSend(actor, origin, b, d, r.plan, r.ctx, r.base!, await loadImportStd(tx, d.draft as unknown as ModelDefDraft, r.plan, b.systemCode)) };
      });
      if (next.kind === 'changed') throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: next.detail });
      return this.sendImport(actor, origin, b0, next.send, true);
    }
    throw collabFailureError(o.status, o.failure, '가져오');
  }

  /** ㉠ 새 영역 — 영역(ver 1 작업본은 0004 트리거) · change_batches · before_import(seq 0) · 갱신(seq 1) · 항목 변경 · 감사 */
  private async applyNewArea(tx: DbTx, actor: Actor, origin: WriteOrigin, b: BatchRow, d: DraftRow, plan: ModelDefPlan, ctx: PlanContext) {
    const dup = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, b.systemCode), eq(AREA.name, b.areaName!)));
    if (dup.length) throw fail('CONFLICT_DUPLICATE', { label: '업무 영역 이름' }, { field: 'areaName' });
    const [area] = await tx.insert(AREA).values({ systemCode: b.systemCode, name: b.areaName!, description: importedAreaDescription(b.fileName, b.kind), createdBy: actor.id }).returning({ id: AREA.id });
    const areaId = area!.id, ver = 1;
    const others = new Map<string, PlanEntity>();
    // 참조 엔터티로 옮길 원본 — 올린 사람이 열람할 수 있는 영역 확정본만(TP2302-04 — 계획도 못 보는 부모는 take하지 않는다)
    for (const a of ctx.areas) if (a.visible) for (const e of a.confirmed?.entities ?? []) others.set(`${a.areaId}/${e.id}`, e);
    const { sheets: _s, ...draft } = d.draft as unknown as StoredDraft;
    const built = buildNewAreaDoc({ systemCode: b.systemCode, areaId, ver, batchId: b.id, draft: draft as ModelDefDraft, plan, otherEntities: others, std: await loadImportStd(tx, draft as ModelDefDraft, plan, b.systemCode) });
    const changeBatchId = randomUUID();
    await tx.insert(CB).values({ id: changeBatchId, areaId, ver, kind: IMPORT_CHANGE_BATCH_KIND[b.kind], by: actor.id, seqFrom: 1, seqTo: 1, createdIds: built.built.createdIds, linkedRelIds: built.built.linkedRelIds, fileHash: b.fileSha256 });
    await tx.insert(CP).values({ areaId, ver, seq: 0, kind: 'before_import', label: importCheckpointLabel(b.kind, b.fileName), by: actor.id, state: Buffer.from(built.before), schemaVer: SCHEMA_VER });
    await appendYdocUpdates(tx, [{ areaId, ver, seq: 1, userId: actor.id, batchId: changeBatchId, update: Buffer.from(built.update) }]);
    for (let i = 0; i < built.built.createdIds.length; i += 1000) {
      await tx.insert(IC).values(built.built.createdIds.slice(i, i + 1000).map((itemKey) => ({ areaId, ver, itemKey, seq: 1, userId: actor.id, batchId: changeBatchId })));
    }
    await tx.update(B).set({ status: 'applied', areaId, appliedAt: new Date(), changeBatchId, rev: b.rev + 1, updatedAt: new Date() }).where(eq(B.id, b.id));
    const c = built.built.counts;
    await audit(tx, actor, origin, { act: '업무 영역 만들기', target: `${b.areaName} (${areaId})`, sysCode: b.systemCode, why: `${b.systemCode} · v1 작업 버전 · ${b.kind === 'ddl' ? 'DDL' : '엑셀'} 가져오기 ${b.fileName}`, after: { name: b.areaName, description: importedAreaDescription(b.fileName, b.kind), owner: null } }, '만들');
    await audit(tx, actor, origin, {
      act: importAct(b.kind), target: `${b.areaName} (${areaId})`, sysCode: b.systemCode,
      why: `${b.fileName} · 테이블 ${c.tables} · 컬럼 ${c.columns} · 관계 ${c.relations}${plan.summary.excluded ? ` · 제외 ${plan.summary.excluded}` : ''}`,
      after: { batchId: b.id, changeBatchId, fileSha256: b.fileSha256, tables: c.tables, columns: c.columns, relations: c.relations },
    }, '가져오');
    return { areaId, ver, changeBatchId, created: { area: true, ...c } };
  }

  // ---- DB 카탈로그에서 가져오기(T-P5-209 — dbcat 모듈이 부르는 공개 경로)

  /**
   * DB 카탈로그 판의 DB에만 있는 테이블을 기존 업무 영역 작업 버전에 추가한다(12-c3-contract §3-4 · 조각 dbcatImport · C3-5).
   * 엑셀 · DDL 가져오기와 같은 경로: 트랜잭션 A에서 prepare(부르는 쪽 재검사 — 권한 · 시스템 · 영역 · 서명)가 낸 초안으로 가져오기 묶음(kind dbcat · existing_area ·
   * ready) · 초안 · 계획 · 문제를 쓰고 커밋한 뒤, collab 묶음 끝점으로 보낸다. 모델 변경 · 묶음 applied · ‘가져오기 직전’ 시점 · 감사는 collab 트랜잭션 하나 —
   * 하나라도 실패하면 모두 되돌려지고(감사 실패 SERVER_AUDIT_FAILED) 이 묶음은 discarded로 남는다(이력에 보이지 않음).
   * collab 묶음 종류 import_dbcat(T-P5-214 · F-1650) — change_batches kind import_dbcat · 시점 이름 ‘DB 카탈로그 가져오기 전 — <파일명>’ ·
   * payload.view.name(가져온 테이블 보기 — collab이 같은 묶음 안에서 추가한 엔터티로 만든다, TP5209-01 · C3 §3-3).
   * collab 주소가 없으면(개발 · 시험) 409 CONFLICT_STATE(collab_apply_pending) — 엑셀 · DDL 기존 영역과 같다.
   * prepare가 낸 plan(미리보기 · 서명과 같은 계획)을 그대로 저장 · 보낸다(TP5209-02). beforeApply는 collab 호출을 감싼 트랜잭션에서 먼저 불린다 —
   * 부르는 쪽이 잠금을 잡고 최신 상태를 다시 보는 자리(TP5209-04). 결과 불명 · 실패는 그 잠금을 쥔 채 같은 트랜잭션에서 묶음 행을 잠그고 적용 여부를 본 뒤 버린다(TP5209-04 · 05).
   */
  async importFromDbcat(
    actor: Actor, origin: WriteOrigin,
    a: { systemCode: string; areaId: string; fileName: string; fileKey: string; sig: string; viewName: string; basis: { snapshotId: string; sourceId: string }; audit: { act: string; target: string; why: (s: ModelDefPlanSummary) => string; after: Record<string, unknown> } },
    prepare: (tx: DbTx) => Promise<{ draft: ModelDefDraft; plan: ModelDefPlan; ver: number; seq: number; ctx: PlanContext }>,
    beforeApply: (tx: DbTx) => Promise<void>,
  ): Promise<{ importId: string; ver: number; changeBatchId: string; summary: ModelDefPlanSummary }> {
    const s = await this.db.transaction(async (tx) => {
      const p = await prepare(tx);
      if (!this.applyPort) throw stateErr('가져오', 'collab_apply_pending');
      const choices = { ...DEFAULT_IMPORT_CHOICES, skipBlocked: true };
      // 부르는 쪽 계획(미리보기 · 서명 · 감사 건수와 같은 계획)을 그대로 쓴다 — 다른 계획기로 관계를 다시 판정하지 않는다(TP5209-02)
      const res = { plan: p.plan };
      if (importCommitGate('existing_area', res.plan.summary, choices) !== 'ok') throw fail('DBCAT_IMPORT_EMPTY', undefined, { detail: { summary: res.plan.summary } });
      const id = randomUUID();
      const [row] = await tx.insert(B).values({
        id, kind: 'dbcat', dbms: null, systemCode: a.systemCode, target: 'existing_area', areaId: a.areaId, areaName: null, status: 'ready', progress: 100, by: actor.id,
        fileName: a.fileName, fileKey: a.fileKey, fileSha256: a.sig, fileBytes: 0, baseVer: p.ver, baseSeq: p.seq,
        basis: { ...(p.ctx.basis as unknown as Record<string, unknown>), ...a.basis }, choices,
      }).returning();
      // 문제 행 없음 — 판정(건너뜀 · 뺌)은 부르는 쪽 계획 · 감사에 남는다
      await tx.insert(D).values({ batchId: id, draftVer: p.draft.ver, draft: { ...p.draft, sheets: [] } as unknown as Record<string, unknown>, plan: res.plan as unknown as Record<string, unknown>, planSeq: p.seq });
      const req: BatchRequest = {
        kind: 'import_dbcat', requestKey: batchRequestKey('import_dbcat', id, row!.rev), baseSeq: p.seq,
        expect: { importBatchId: id, importBatchRev: row!.rev, planSeq: p.seq },
        actor: { id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 },
        origin: { ip: origin.ip, ua: origin.ua ?? null, requestId: origin.requestId ?? null },
        audit: { act: a.audit.act, kind: 'work', target: a.audit.target, sysCode: a.systemCode, why: a.audit.why(res.plan.summary), after: { ...a.audit.after, importId: id } },
        payload: {
          batchId: id, fileHash: a.sig, fileName: a.fileName, draft: p.draft as unknown as ImportExcelPayload['draft'],
          plan: res.plan as unknown as ImportExcelPayload['plan'], otherEntities: {}, reviveEntities: {}, view: { name: a.viewName },
        } satisfies ImportDbcatPayload,
      };
      return { id, ver: p.ver, req, summary: res.plan.summary };
    });
    const done = (changeBatchId: string) => ({ importId: s.id, ver: s.ver, changeBatchId, summary: s.summary });
    /**
     * 묶음 행을 잠그고(FOR UPDATE — collab 묶음 트랜잭션도 같은 행을 잠근다) 적용 여부 확인과 버리기를 한 번에(TP5209-05).
     * collab이 아직 반영 중이면 그 커밋까지 기다린 뒤 applied를 본다 — 이미 적용됐으면 change_batch_id(최초 성공 결과)를 돌려주고, 아니면 discarded · rev + 1
     * (뒤늦게 도착한 같은 요청은 collab이 status · rev 기대값으로 stale 처리).
     */
    const settleIn = async (tx: DbTx): Promise<string | null> => {
      const [b] = await tx.select().from(B).where(eq(B.id, s.id)).for('update');
      if (b && b.status === 'applied' && b.changeBatchId) return b.changeBatchId;
      if (b && b.status === 'ready') await tx.update(B).set({ status: 'discarded', rev: b.rev + 1, updatedAt: new Date() }).where(eq(B.id, b.id));
      return null;
    };
    const settle = () => this.db.transaction(settleIn);
    type Sent = Awaited<ReturnType<ModelApplyPort['send']>>;
    /**
     * 적용 직전 재확인 · 적용 · 결과 확정을 한 트랜잭션(같은 연결)에서(TP5209-04 · C3-2) — beforeApply가 잡은 원천 잠금을 collab 응답과
     * 결과 불명 · 실패의 묶음 확정(settleIn — 묶음 행 FOR UPDATE: 반영 중인 collab 커밋까지 기다린 뒤 applied 확인, 아니면 discarded)까지 쥔다.
     * 묶음 결과가 정해지기 전에는 판 저장(원천 FOR UPDATE)이 끼어들 수 없다 — 응답을 잃은 뒤 새 판이 저장되고 지연된 collab이 이전 판을 적용하는 일이 없다.
     * 버리기(discarded)가 함께 커밋돼야 하므로 이 트랜잭션 안에서는 던지지 않고 결과를 돌려준 뒤 밖에서 던진다.
     */
    let called = false;
    type Step = { kind: 'done'; changeBatchId: string } | { kind: 'fail'; out: Exclude<Sent, { kind: 'ok' }> } | { kind: 'error'; e: unknown };
    let step: Step;
    /**
     * collab이 돌려준 확정된 결과(F-1662) — 그 뒤 로컬 묶음 확정 · 커밋이 실패해 밖에서 다시 버려도(settle) 이 결과로 답한다.
     * 예: collab 감사 실패(500 audit_failed)를 받은 뒤 잠금 트랜잭션 커밋이 실패 → 다시 버리기 성공 → 409 collab_unavailable이 아니라 계약 §3-4의 500.
     */
    let sent = null as Exclude<Sent, { kind: 'ok' }> | null; // 콜백 안에서 정해진다 — 초기값으로 좁히지 않게
    try {
      step = await this.db.transaction(async (tx): Promise<Step> => {
        await beforeApply(tx);
        called = true;
        let out: Sent;
        try { out = await this.applyPort!.send(a.areaId, s.ver, s.req); } catch (e) {
          const ap = await settleIn(tx);
          return ap ? { kind: 'done', changeBatchId: ap } : { kind: 'error', e };
        }
        if (out.kind !== 'ok') sent = out;
        if (out.kind === 'ok') return { kind: 'done', changeBatchId: out.reply.changeBatchId };
        // 결과 불명 · 실패 — 잠근 묶음 행으로 판정. 이미 적용됐으면 최초 성공 결과(같은 멱등 키로 저장 · 재생), 아니면 버리고 409
        const ap = await settleIn(tx);
        return ap ? { kind: 'done', changeBatchId: ap } : { kind: 'fail', out };
      });
    } catch (e) {
      // beforeApply 거절(collab을 부르지 않음) 또는 잠금 트랜잭션 자체의 오류(커밋 실패 등 — 버리기가 되돌려졌을 수 있다) — 묶음 행으로 다시 판정
      const ap = await settle();
      if (ap) return done(ap);
      if (!called) throw e;
      // collab 결과를 받았으면(실패로 확정) 그 결과로 답한다 — 못 받았으면(결과 불명) 다시 시도할 수 있는 409(F-1662)
      if (!sent) throw stateErr('가져오', 'collab_unavailable');
      step = { kind: 'fail', out: sent };
    }
    if (step.kind === 'done') return done(step.changeBatchId);
    if (step.kind === 'error') throw step.e;
    const out = step.out;
    if (out.kind === 'unknown') throw stateErr('가져오', 'collab_unavailable');
    // 그사이 대상 모델이 바뀜(collab 이름 충돌 · 기준 순번) = 계획 서명이 달라진 것과 같다 — 다시 계산하게 409 DBCAT_IMPORT_STALE
    if (out.failure?.code === 'plan_changed' || out.failure?.code === 'stale') throw fail('DBCAT_IMPORT_STALE');
    throw collabFailureError(out.status, out.failure, '가져오');
  }

  // ---- 버리기

  async discard(actor: Actor, rawId: string, ifMatch: string | undefined, origin: WriteOrigin): Promise<ModelImportDto> {
    const rev = parseIfMatch(ifMatch);
    const b0 = await this.writable(actor, rawId, '가져오기 버리기');
    const row = await this.writeTx(actor, origin, b0, rev, b0.target, async (tx, b) => {
      if (!['reading', 'ready', 'failed'].includes(b.status)) throw stateErr('버리', b.status);
      const [nb] = await tx.update(B).set({ status: 'discarded', rev: b.rev + 1, updatedAt: new Date() }).where(eq(B.id, b.id)).returning();
      await audit(tx, actor, origin, { act: `${importAct(b.kind)} 버리기`, target: `${b.fileName} (${b.id})`, sysCode: b.systemCode, why: `${b.status} → 버림(초안은 남김)`, before: { status: b.status }, after: { status: 'discarded' } }, '버리');
      return nb!;
    });
    return toDto(row, await userName(this.db, row.by));
  }

  // ---- 가져오기 취소

  async undo(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin) {
    const rev = parseIfMatch(ifMatch);
    const p = parseUndo(body);
    const b0 = await this.writable(actor, rawId, '모델 엑셀 가져오기 취소', null, 'existing_area');
    // 같은 If-Match의 취소가 이미 커밋됐으면(결과 불명 뒤 다시 보냄) 권한 재검사 뒤 그 요청의 결과를 돌려준다(TP2403b-07)
    if (!p.dryRun && b0.status === 'undone') { const done = await this.undoneResult(actor, origin, b0.id, rev); if (done) return done; }
    type Res = UndoRes;
    // 취소는 model.edit만(새 영역이라도 area.create는 묻지 않는다 — 26 §8-1)
    type Out = { kind: 'done'; result: Res } | { kind: 'send'; result: Res; areaId: string; ver: number; req: BatchRequest };
    const out = await this.writeTx<Out>(actor, origin, b0, rev, 'existing_area', async (tx, b) => {
      if (b.status !== 'applied' || !b.changeBatchId || !b.areaId) throw stateErr('취소하', b.status);
      const [cb] = await tx.select().from(CB).where(eq(CB.id, b.changeBatchId));
      if (!cb) throw stateErr('취소하', 'no_change_batch');
      // 확정본은 영역 잠금을 기다리지 않고 거절한다. 그 밖의 상태는 시스템 → 영역 → 버전 순으로 잠근 뒤 다시 확인한다(TP6202-RR2-01 · RR1-01).
      const version = and(eq(MV.areaId, cb.areaId), eq(MV.ver, cb.ver));
      const [before] = await tx.select({ state: MV.state }).from(MV).where(version);
      if (before?.state === 'confirmed') throw stateErr('취소하', 'confirmed');
      const [area] = await tx.select({ rev: AREA.rev, name: AREA.name }).from(AREA).where(eq(AREA.id, cb.areaId)).for('update');
      // 버전 행: 새 영역(영역째 삭제 후보)만 FOR UPDATE — 그 경로는 collab을 부르지 않고 이 트랜잭션에서 끝난다. 그 밖은 FOR SHARE로 읽기만(F-422)
      const vq = tx.select({ state: MV.state, rev: MV.rev }).from(MV).where(version);
      const [v] = b.target === 'new_area' ? await vq.for('update') : await vq.for('share');
      if (!v) throw notFound();
      if (v.state === 'review') throw fail('LOCK_HELD', undefined, { detail: { reason: 'review' } });
      if (v.state === 'confirmed') throw stateErr('취소하', 'confirmed');
      const cur = await loadDoc(tx, cb.areaId, cb.ver);
      const seq = cur?.seq ?? 0;
      const created = new Set(cb.createdIds);
      const createdArr = [...created];
      // 실제로 지울 집합(TP2302-07) — upTo 순번까지의 문서 · 편집으로. 고친 항목 중 함께 지우기를 고르지 않은 것은 남긴다. 남는 엔터티의 속성 · 남는 속성의 엔터티도 함께 남는다
      // 미리 보기 · 실행이 같은 최종 삭제 집합 하나로 삭제 수 · 항목별 removed를 낸다(TP2302-R1-03). collab은 이 집합만 지운다(F-427)
      const removal = async (doc: DocState['doc'] | null, upTo: number | null) => {
        const live = doc ? liveItems(doc) : { entities: [], relations: [] };
        const liveIds = new Set<string>([...live.entities.flatMap((e) => [e.id, ...e.attrs.map((a) => a.id)]), ...live.relations.map((r) => r.id)]);
        // 가져온 뒤 고친 항목(가져오기 묶음 밖의 변경) — 기본 남김. 만든 id는 배열 인자 하나로(바인드 인자 한도 65,535 — TP2302-05)
        const edits = cb.seqTo === null || !createdArr.length ? [] : await tx.select({ itemKey: IC.itemKey, userId: IC.userId, seq: IC.seq, at: YU.at }).from(IC)
          .leftJoin(YU, and(eq(YU.areaId, IC.areaId), eq(YU.ver, IC.ver), eq(YU.seq, IC.seq)))
          .where(and(eq(IC.areaId, cb.areaId), eq(IC.ver, cb.ver), gt(IC.seq, cb.seqTo), ...(upTo === null ? [] : [lte(IC.seq, upTo)]), sql`${IC.itemKey} = any(${sql.param(createdArr)}::text[])`));
        const lastEdit = new Map<string, { by: string; seq: number; at: Date | null }>();
        for (const e of edits) if (liveIds.has(e.itemKey) && (!lastEdit.has(e.itemKey) || lastEdit.get(e.itemKey)!.seq < e.seq)) lastEdit.set(e.itemKey, { by: e.userId ?? '', seq: e.seq, at: e.at });
        return { live, lastEdit, fin: undoRemoveSet({ created, live, edited: new Set(lastEdit.keys()), alsoRemove: p.alsoRemove }) };
      };
      // 문서와 편집 이력을 같은 순번(seq)으로 제한한다 — 문서를 읽은 뒤 동료가 저장한 N+1 편집이 집합을 줄이지 않게(TP2403b-04 · 26 §8-1)
      const { live, lastEdit, fin } = await removal(cur?.doc ?? null, seq);
      const names = new Map<string, string>(live.entities.flatMap((e) => [[e.id, e.name], ...e.attrs.map((a) => [a.id, `${e.name}.${a.name}`] as [string, string])]));
      const byIds = [...new Set([...lastEdit.values()].map((x) => x.by).filter(Boolean))];
      const userNames = new Map((byIds.length ? await tx.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(sql`${schema.users.id} = any(${sql.param(byIds)}::text[])`) : []).map((u) => [u.id, u.name]));
      const remove = [...fin.remove];
      // F-742 — 엔터티 행은 자기, 속성 행은 그 속성의 엔터티(화면이 엔터티 단위로 묶는 열쇠). 관계 행은 칸 없음. entityName = 그 엔터티의 지금 이름(D-088 — 화면이 이름을 잘라 추측하지 않게)
      const entityOf = new Map<string, string>(live.entities.flatMap((e) => [[e.id, e.id], ...e.attrs.map((a) => [a.id, e.id] as [string, string])]));
      const edited = [...lastEdit].map(([itemId, x]) => ({ itemId, ...(entityOf.has(itemId) ? { entityId: entityOf.get(itemId)!, entityName: names.get(entityOf.get(itemId)!) ?? entityOf.get(itemId)! } : {}), name: names.get(itemId) ?? itemId, by: x.by, byName: userNames.get(x.by) ?? x.by, at: (x.at ?? cb.at).toISOString(), removed: fin.removed(itemId) }));
      // 새 영역 · 그 뒤 다른 편집 없음 · 영역 정보 그대로 · 결재 없음 · 다른 영역 참조 없음 → 영역째 삭제됨(30일 보관)
      const otherVers = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, cb.areaId), ne(MV.ver, cb.ver)));
      const referenced = b.target === 'new_area' ? await this.referencedElsewhere(tx, b.systemCode, cb.areaId) : true;
      const wholeArea = b.target === 'new_area' && seq === (cb.seqTo ?? -1) && area?.rev === 1 && v.rev === 1 && !otherVers.length && !referenced;
      const result: Res = { dryRun: p.dryRun, seq, remove: fin.entities, relations: fin.relations, areaDeleted: false, changeBatchId: null, edited };
      if (p.dryRun) return { kind: 'done', result: { ...result, areaDeleted: wholeArea } };
      // 미리 보기에서 확인한 삭제 범위가 그사이 바뀌었는가(TP2403b-04) — 미리 보기 순번의 문서 · 편집으로 같은 계산을 다시 해 지금 집합과 비교.
      // 미리 보기 뒤 동료가 지울 항목을 고치거나(→ 남김) 지웠거나 가져온 엔터티에 속성을 더했으면 다르다 → 새 목록과 함께 IMPORT_PLAN_CHANGED(사용자가 다시 확인)
      if (p.seq !== null && p.seq !== seq) {
        const atDoc = await loadDocAt(tx, cb.areaId, cb.ver, p.seq);
        try {
          const then = (await removal(atDoc, p.seq)).fin.remove;
          const moved = [...new Set([...then, ...fin.remove])].filter((id) => then.has(id) !== fin.remove.has(id)).sort();
          if (moved.length) {
            throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: {
              basis: [], remove: fin.entities, relations: fin.relations, edited,
              changes: moved.map((id) => ({ table: names.get(id) ?? id, before: then.has(id) ? '지움' : '남김', after: fin.remove.has(id) ? '지움' : '남김', why: '확인 창을 연 뒤 동료가 고쳐 지울 범위가 바뀌었습니다' })),
            } });
          }
        } finally {
          atDoc?.destroy();
        }
      }
      if (!wholeArea) {
        if (!this.applyPort) throw stateErr('취소하', 'collab_apply_pending');
        // collab 묶음(restore) — 트랜잭션 A를 커밋한 뒤 부른다. 미리 보기 순번(p.seq)을 기준 순번으로 넘기고, 그사이 편집의 판정은 collab이 한다
        // (관련 없는 편집만이면 적용 · 지울 항목이 바뀌었으면 409 plan_changed — api의 순번 엄격 비교는 쓰지 않는다)
        const req: BatchRequest = {
          kind: 'restore', requestKey: batchRequestKey('restore', b.id, b.rev), baseSeq: p.seq!,
          expect: { importBatchId: b.id, importBatchRev: b.rev },
          actor: { id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 },
          origin: { ip: origin.ip, ua: origin.ua ?? null, requestId: origin.requestId ?? null },
          // after.result = 이 요청의 응답 본문 — 결과 불명 뒤 다시 온 요청에 실제로 커밋한 요청 기준으로 돌려준다(TP2403b-07)
          audit: { act: undoAct(b.kind), kind: 'work', target: `${b.fileName} (${b.id})`, sysCode: b.systemCode, why: `엔터티 ${fin.entities} · 관계 ${fin.relations} 지움`, after: { batchId: b.id, alsoRemove: p.alsoRemove.length, result: { seq, remove: fin.entities, relations: fin.relations, edited } } },
          payload: { changeBatchId: cb.id, alsoRemove: p.alsoRemove, removeIds: remove } satisfies RestorePayload,
        };
        return { kind: 'send', result, areaId: cb.areaId, ver: cb.ver, req };
      }
      if (p.seq !== seq) throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: { basis: [], changes: [{ table: area?.name ?? cb.areaId, before: `순번 ${p.seq}`, after: `순번 ${seq}`, why: '확인 창을 연 뒤 작업본이 바뀌었습니다' }] } });
      const purgeAt = sql`now() + interval '30 days'`;
      await tx.update(AREA).set({ deletedAt: sql`now()`, deletedBy: actor.id, purgeAt, rev: (area?.rev ?? 1) + 1 }).where(eq(AREA.id, cb.areaId));
      await tx.update(B).set({ status: 'undone', rev: b.rev + 1, updatedAt: new Date() }).where(eq(B.id, b.id));
      // F-421 — 영역째 취소도 restore 묶음(문서 쓰기 없음 — 순번 그대로)을 남기고 원래 묶음 undone_by에 적는다(항목 단위 취소 · collab restore와 같은 기록)
      const restoreId = randomUUID();
      await tx.insert(CB).values({ id: restoreId, areaId: cb.areaId, ver: cb.ver, kind: 'restore', by: actor.id, seqFrom: Math.max(1, seq), seqTo: Math.max(1, seq) });
      await tx.update(CB).set({ undoneBy: restoreId }).where(and(eq(CB.id, cb.id), isNull(CB.undoneBy)));
      await audit(tx, actor, origin, {
        act: undoAct(b.kind), target: `${area?.name ?? ''} (${cb.areaId})`, sysCode: b.systemCode,
        // after.result = 최초 응답 본문(TP3016-02) — 멱등 응답 캐시가 없어도 같은 If-Match 재요청에 같은 응답(areaDeleted · 이 restore 묶음 id)을 돌려준다(undoneResult)
        why: `${b.fileName} · 새 업무 영역째 삭제됨(30일 보관 — 영역 id는 다시 쓰지 않음)`, before: { deletedAt: null },
        after: { areaDeleted: true, changeBatchId: restoreId, result: { seq, remove: fin.entities, relations: fin.relations, edited, areaDeleted: true } },
      }, '취소하');
      return { kind: 'done', result: { ...result, areaDeleted: true, changeBatchId: restoreId } };
    }).catch(async (e: unknown): Promise<Out> => {
      // 처음 읽을 때는 applied였는데 그사이 원래 RPC가 취소를 커밋했으면 잠금 뒤 최신 상태로 그 취소의 결과(TP2403b-07)
      const done = !p.dryRun && isStale(e) ? await this.undoneResult(actor, origin, b0.id, rev) : null;
      if (done) return { kind: 'done', result: done };
      throw e;
    });
    if (out.kind === 'done') return out.result;
    const o = await this.applyPort!.send(out.areaId, out.ver, out.req);
    if (o.kind === 'ok') return { ...out.result, changeBatchId: o.reply.changeBatchId };
    if (o.kind === 'unknown') {
      // 결과 불명 — 묶음 행 · 원래 묶음의 undone_by로 확인하고, 응답은 실제로 커밋한 요청의 감사 기록(after.result)으로 만든다(TP2403b-07)
      const done = await this.undoneResult(actor, origin, b0.id, rev);
      if (done) return done;
      throw stateErr('취소하', 'collab_unavailable');
    }
    if (o.status === 409 && o.failure?.code === 'plan_changed') throw fail('IMPORT_PLAN_CHANGED', undefined, { detail: { basis: [], changes: reviewChanges(o.failure.review ?? []) } });
    throw collabFailureError(o.status, o.failure, '취소하');
  }

  /**
   * 이미 커밋된 기존 영역 적용(TP2403b-07) — 묶음 행이 applied · rev = If-Match + 1 · 계획 순번이 같으면 같은 요청의 결과다.
   * 실행자 재검사(회수된 사용자는 받지 못함) 뒤 change_batches · 저장된 계획 요약으로 최초 성공 응답을 만든다. 아니면 null(평소 흐름 — stale 등).
   */
  private async appliedResult(actor: Actor, origin: WriteOrigin, id: string, rev: number, planSeq: number): Promise<CommitDone | null> {
    return this.db.transaction(async (tx) => {
      const [b] = await tx.select().from(B).where(eq(B.id, id)).for('share');
      if (!b || b.target !== 'existing_area' || b.status !== 'applied' || b.rev !== rev + 1 || !b.changeBatchId) return null;
      await recheckActor(tx, actor, origin, writePerms(b.target).map((pid) => ({ pid, system: b.systemCode })));
      const [d] = await tx.select().from(D).where(eq(D.batchId, b.id));
      const [cb] = await tx.select({ areaId: CB.areaId, ver: CB.ver }).from(CB).where(eq(CB.id, b.changeBatchId));
      if (!d || d.planSeq !== planSeq || !cb) return null;
      return importDone({ areaId: cb.areaId, ver: cb.ver, summary: (d.plan as unknown as ModelDefPlan).summary }, b.changeBatchId);
    });
  }

  /**
   * 이미 커밋된 항목 단위 취소(TP2403b-07) — 묶음 행 undone · rev = If-Match + 1 · 원래 묶음의 undone_by가 있으면 같은 요청의 결과다.
   * 실행자 재검사 뒤 그 취소 묶음의 감사 기록(after.result — 커밋한 요청이 보낸 삭제 수 · 관계 수 · 고친 항목 선택)으로 응답을 만든다. 아니면 null.
   */
  private async undoneResult(actor: Actor, origin: WriteOrigin, id: string, rev: number): Promise<UndoRes | null> {
    return this.db.transaction(async (tx) => {
      const [b] = await tx.select().from(B).where(eq(B.id, id)).for('share');
      if (!b || b.status !== 'undone' || b.rev !== rev + 1 || !b.changeBatchId) return null;
      await recheckActor(tx, actor, origin, writePerms('existing_area').map((pid) => ({ pid, system: b.systemCode })));
      const [cb] = await tx.select({ undoneBy: CB.undoneBy }).from(CB).where(eq(CB.id, b.changeBatchId));
      if (!cb?.undoneBy) return null;
      const [ev] = await tx.select({ after: AUD.after }).from(AUD)
        .where(and(eq(AUD.act, undoAct(b.kind)), eq(AUD.sysCode, b.systemCode), sql`${AUD.after}->>'changeBatchId' = ${cb.undoneBy}`)).limit(1);
      const r = (ev?.after as { result?: Pick<UndoRes, 'seq' | 'remove' | 'relations' | 'edited'> & { areaDeleted?: boolean } } | null | undefined)?.result;
      if (!r) return null;
      // 영역째 취소는 result.areaDeleted = true(TP3016-02) — 항목 단위(collab restore) 기록에는 칸이 없어 false
      return { dryRun: false, seq: r.seq, remove: r.remove, relations: r.relations, edited: r.edited, areaDeleted: r.areaDeleted === true, changeBatchId: cb.undoneBy };
    });
  }

  /** 같은 시스템 다른 영역 작업본이 이 영역 엔터티를 참조 엔터티(ref.area)로 쓰는가 */
  private async referencedElsewhere(tx: DbTx, systemCode: string, areaId: string): Promise<boolean> {
    const rows = await tx.select({ id: AREA.id }).from(AREA).where(and(eq(AREA.systemCode, systemCode), ne(AREA.id, areaId), isNull(AREA.deletedAt)));
    for (const a of rows) {
      const [open] = await tx.select({ ver: MV.ver }).from(MV).where(and(eq(MV.areaId, a.id), ne(MV.state, 'confirmed')));
      if (!open) continue;
      const doc = await loadDoc(tx, a.id, open.ver);
      if (doc && liveItems(doc.doc).entities.some((e) => e.ref?.area === areaId)) return true;
    }
    return false;
  }
}

/** 가져오기 취소의 최종 삭제 집합(TP2302-07 · R1-03) — 미리 보기 · 실행이 이 함수 하나를 쓴다.
 * 남김 = 가져온 뒤 고친 항목 중 함께 지우기를 고르지 않은 것 + 남는 속성의 (가져온) 엔터티 + 가져오기 밖에서 더한 속성이 살아 있는 (가져온) 엔터티(TP2403b-05)
 *   + 남는 엔터티의 (가져온) 속성 중 함께 지우기를 고르지 않은 것.
 * 지움 = 가져온 것 중 아직 있는 것 − 남김. 요약(F-648): entities = 지울 엔터티 수, relations = 양 끝 중 지우는 엔터티가 있는 관계 수(가져온 것 포함). */
export function undoRemoveSet(o: {
  created: ReadonlySet<string>;
  live: { entities: ReadonlyArray<{ id: string; attrs: ReadonlyArray<{ id: string }> }>; relations: ReadonlyArray<{ id: string; from: string; to: string }> };
  edited: ReadonlySet<string>;
  alsoRemove: readonly string[];
}): { remove: Set<string>; entities: number; relations: number; removed: (id: string) => boolean } {
  const chosen = new Set(o.alsoRemove);
  const entOfAttr = new Map(o.live.entities.flatMap((e) => e.attrs.map((a) => [a.id, e.id] as [string, string])));
  const keep = new Set([...o.edited].filter((id) => !chosen.has(id)));
  for (const id of [...keep]) { const e = entOfAttr.get(id); if (e && o.created.has(e)) keep.add(e); }
  // 가져온 엔터티에 가져오기 밖에서 더한 살아 있는 속성이 있으면 그 엔터티를 남긴다(TP2403b-05 — 지우면 남의 속성도 사라짐)
  for (const e of o.live.entities) if (o.created.has(e.id) && e.attrs.some((a) => !o.created.has(a.id))) keep.add(e.id);
  for (const e of o.live.entities) if (keep.has(e.id)) for (const a of e.attrs) if (o.created.has(a.id) && !chosen.has(a.id)) keep.add(a.id);
  const liveIds = new Set<string>([...o.live.entities.flatMap((e) => [e.id, ...e.attrs.map((a) => a.id)]), ...o.live.relations.map((r) => r.id)]);
  const remove = new Set([...o.created].filter((id) => liveIds.has(id) && !keep.has(id)));
  // 확인 창 요약 단위(F-648 · 목업 import-excel 727 · 733줄 pick.size · goes) — 지울 것 = 지울 엔터티 수, 함께 지워지는 관계 = 양 끝 중 지울 엔터티가 있는 관계(가져온 것 포함).
  // 양 끝이 모두 남는 가져온 관계는 삭제 집합(remove)에 있어도 요약에서 세지 않는다(TP707g-01)
  const entities = o.live.entities.filter((e) => remove.has(e.id)).length;
  const relations = o.live.relations.filter((r) => remove.has(r.from) || remove.has(r.to)).length;
  return { remove, entities, relations, removed: (id) => remove.has(id) };
}

type CommitChanged = { basis: (keyof ImportBasis)[]; changes: ReturnType<typeof planChanges> };
/** 가져오기 취소 응답 */
type UndoRes = { dryRun: boolean; seq: number; remove: number; relations: number; areaDeleted: boolean; changeBatchId: string | null; edited: Array<{ itemId: string; entityId?: string; entityName?: string; name: string; by: string; byName: string; at: string; removed: boolean }> };
/** 출처별 감사 조치 이름(계약 modelImportsCommit — ‘모델 엑셀 가져오기’ · ‘모델 DDL 가져오기’) */
export const importAct = (kind: BatchRow['kind']): string => (kind === 'ddl' ? '모델 DDL 가져오기' : kind === 'dbcat' ? 'DB 카탈로그에서 모델로 가져오기' : '모델 엑셀 가져오기');
const undoAct = (kind: BatchRow['kind']): string => `${importAct(kind)} 취소`;
type CommitDone = { areaId: string; ver: number; changeBatchId: string; created: { area: boolean; tables: number; columns: number; relations: number; revived: number } };
/** 기존 영역 묶음 요청(트랜잭션 A가 만들고, 커밋 뒤 보낸다) */
interface ImportSend { areaId: string; ver: number; req: BatchRequest; summary: ModelDefPlanSummary }
type CommitOut = { kind: 'changed'; detail: CommitChanged } | { kind: 'done'; result: CommitDone } | { kind: 'send'; send: ImportSend };

/** collab 결과 → 적용 응답(계획 요약 + collab 묶음 id) */
function importDone(s: Pick<ImportSend, 'areaId' | 'ver' | 'summary'>, changeBatchId: string): CommitDone {
  return { areaId: s.areaId, ver: s.ver, changeBatchId, created: { area: false, tables: s.summary.ok, columns: s.summary.columns, relations: s.summary.relations, revived: s.summary.revived } };
}

const REVIEW_WHY: Record<BatchReviewItem['why'], string> = {
  changed: '그사이 대상이 바뀌었습니다', gone: '그사이 대상이 지워졌습니다', 'same-name': '그사이 같은 이름의 엔터티가 생겼습니다', 'new-relation': '그사이 지울 항목에 관계가 이어졌습니다',
};
/** collab 재검토(review[]) → 계획 변경 목록(조각 PlanChange) — table = 대상 안정 id */
export function reviewChanges(review: readonly BatchReviewItem[]): ReturnType<typeof planChanges> {
  return review.map((r) => ({ table: r.id, before: '계획 때 상태', after: r.why === 'gone' ? '없음' : '바뀜', why: REVIEW_WHY[r.why] }));
}
