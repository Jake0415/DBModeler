/**
 * DB에만 있는 테이블 → 업무 영역 가져오기(T-P5-209 · 12-c3-contract §1 · §3 · §5 · 조각 dbcatImportPreview · dbcatImport · D-164 · D-167).
 * 판정 순서(미리보기 · 실행 같음 — 실행은 트랜잭션 안에서 잠근 뒤 다시):
 *  ① 판 → 원천 → 시스템(요청이 아니라 판에서) · 없으면 404
 *  ② 권한 dbcat.import — 역할(가드) · 판 시스템 범위 · 대상 영역 model.edit: 없으면 403 DBCAT_IMPORT_FORBIDDEN(detail.why)
 *  ③ 대상 영역이 판 시스템 소속 · 사용 중 아님 → 422 DBCAT_AREA_MISMATCH
 *  ④ 요청 시점 계정(DB에서 다시 읽음 — 실행은 세션 rev까지)이 ②를 잃었으면 403 FORBIDDEN_STALE_PERMISSION
 *  ⑤ 시스템 사용 중지 · 삭제 → 409 DBCAT_WRITE_LOCKED(C1과 같은 코드) · 최신 판 아님 → 409 DBCAT_SNAPSHOT_NOT_LATEST(C3-2)
 *  ⑥ 대상 영역 작업 버전 아님 → 409 CONFLICT_STATE · 결재 중 → 409 LOCK_HELD(model-imports와 같음)
 *  ⑦ 계획(dbcat-import-plan) — 실행은 서명 · rev가 미리보기 때와 다르면 409 DBCAT_IMPORT_STALE(가져올 것 0의 422보다 먼저), 적용 계획은 미리보기와 같은 계획
 *  ⑧ 적용 직전 — 원천 행 FOR SHARE를 collab 응답까지 쥐고 최신 판을 다시 봄(판 저장과 직렬화) · 그사이 새 판이면 409 DBCAT_IMPORT_STALE
 * 쓰기는 model-imports 공개 경로(ModelImportsService.importFromDbcat) — 다른 모듈 표를 직접 쓰지 않는다.
 */
import { Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import {
  DBCAT_IMPORT_WHY, dbcatImportCands, dbcatImportFileName, dbcatImportViewName, dbcatWriteGate, type Actor, type DbcatDbms, type DbcatExRules, type DbcatImportCand,
} from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { openVersion, recheckActor } from '../model-imports/access.js';
import { ModelImportsService } from '../model-imports/model-imports.service.js';
import { loadActorRow, loadPlanContext, rulesCtx, type PlanContext } from '../model-imports/plan-context.js';
import { gateView, lastSnapshotId, loadSource, snapshotOwner, srcTarget, sysState, throwGate, type Q, type WriteOrigin } from './dbcat-access.js';
import { loadSnapData } from './dbcat-data.js';
import { assertImportable, parseImportBody, planImport, sysPhysUpper, type ImportCountsDto, type ImportPlanDto } from './dbcat-import-plan.js';

const AREA = schema.areas, MV = schema.modelVersions;
const forbidden = (why: string) => fail('DBCAT_IMPORT_FORBIDDEN', undefined, { detail: { why } });

export interface ImportResultDto { importId: string; areaId: string; ver: number; changeBatchId: string; viewName: string; counts: ImportCountsDto }

/** 그 시스템에서 이 계정이 지금 가져올 수 있는 영역 수(작업 버전 · 결재 중 아님 · model.edit) — 표시 판정 noArea(C3 §1) */
export async function editableAreaCount(db: Q, actor: Actor, code: string): Promise<number> {
  const rows = await db.select({ id: AREA.id }).from(AREA).innerJoin(MV, eq(MV.areaId, AREA.id))
    .where(and(eq(AREA.systemCode, code), isNull(AREA.deletedAt), eq(MV.state, 'edit')));
  const ctx = rulesCtx(Object.fromEntries(rows.map((r) => [r.id, code])));
  return rows.filter((r) => canUser(ctx, actor, 'model.edit', { area: r.id })).length;
}

@Injectable()
export class DbcatImportService {
  constructor(@InjectDb() private readonly db: Db, private readonly imports: ModelImportsService) {}

  /** ①② 세션 계정 판정 — 멱등 키 차지 · 재생 전(@IdempotencyScope)에도 부른다 */
  async assertImportScope(actor: Actor, snapshotId: string): Promise<{ id: string; sourceId: string; seq: number; systemCode: string }> {
    const o = await snapshotOwner(this.db, snapshotId);
    if (!canUser(rulesCtx(), actor, 'dbcat.import')) throw forbidden(DBCAT_IMPORT_WHY.role);
    if (!canUser(rulesCtx(), actor, 'dbcat.import', { system: o.systemCode })) throw forbidden(DBCAT_IMPORT_WHY.scope);
    return o;
  }

  /** ①~⑦ — db = 미리보기는 풀, 실행은 잠그는 트랜잭션 */
  private async judge(db: Q, actor: Actor, snapshotId: string, areaId: string, tables: readonly string[], tx: { tx: DbTx; origin: WriteOrigin } | null): Promise<ReturnType<typeof planImport> & { ctx: PlanContext; seq: number }> {
    const o = await this.assertImportScope(actor, snapshotId);
    const code = o.systemCode;
    const s = await sysState(db, code, !!tx);
    if (!s) throw fail('NOT_FOUND');
    const [area] = await db.select({ id: AREA.id, systemCode: AREA.systemCode, name: AREA.name, deletedAt: AREA.deletedAt }).from(AREA).where(eq(AREA.id, areaId));
    if (!area || area.deletedAt || area.systemCode !== code) throw fail('DBCAT_AREA_MISMATCH', undefined, { field: 'areaId' });
    const actx = rulesCtx({ [area.id]: code });
    if (!canUser(actx, actor, 'model.edit', { area: area.id })) throw forbidden(DBCAT_IMPORT_WHY.areaNoEdit);
    // ④ 요청 시점 권한 — 실행은 실행자 행을 잠그고 세션 rev까지(recheckActor), 미리보기는 다시 읽기만
    if (tx) await recheckActor(tx.tx, actor, tx.origin, [{ pid: 'dbcat.import', system: code }, { pid: 'model.edit', system: code }]);
    const fresh = await loadActorRow(db, actor.id);
    if (!fresh || !canUser(rulesCtx(), fresh, 'dbcat.import', { system: code }) || !canUser(actx, fresh, 'model.edit', { area: area.id })) throw fail('FORBIDDEN_STALE_PERMISSION');
    // ⑤ 시스템 상태 · 최신 판
    throwGate(dbcatWriteGate({ action: 'source', can: true, sys: s }), 'DB 카탈로그에서 모델로 가져오');
    const src = await loadSource(db, o.sourceId, tx ? 'share' : null);
    if ((await lastSnapshotId(db, src.id)) !== o.id) throw fail('DBCAT_SNAPSHOT_NOT_LATEST', undefined, { detail: { why: DBCAT_IMPORT_WHY.notLatest } });
    // ⑥ 대상 영역 작업 버전(실행은 버전 행을 잠근다 — 결재 요청 · 확정과 직렬화)
    const v = await openVersion(db, area.id, '가져오', !!tx);
    const ctx = await loadPlanContext(db, { systemCode: code, targetAreaId: area.id, viewer: fresh });
    if (!ctx || !ctx.target || ctx.target.ver !== v.ver) throw fail('CONFLICT_STATE', { action: '가져오' }, { detail: { reason: 'confirmed' } });
    const seq = ctx.target.seq;
    const r = planImport({
      snap: { id: o.id, sourceId: src.id, systemCode: code }, src: { dbms: src.dbms as DbcatDbms, schemas: src.schemas, ex: src.ex as Partial<DbcatExRules> | null },
      data: await loadSnapData(db, o.id), area: { id: area.id, name: area.name }, ver: v.ver, rev: seq, areas: ctx.areas, tables,
    });
    return { ...r, ctx, seq };
  }

  /**
   * 가져오기 후보(dbcatListImportCandidates — T-P5-214 · F-1665 · C3 §3-1). 가드 dbcat.view + 판 원천 시스템 조회 범위 재검사(범위 밖 403 FORBIDDEN_SCOPE).
   * 기준 = 가져오기 미리보기 · 실행과 같은 같은 시스템 모든 영역(loadPlanContext — 사용 중지 영역 · 결재 중 작업본 · 열람 밖 영역 포함)의 작업본 · 확정본 물리명.
   * 응답에 영역 이름 · id를 싣지 않는다(열람 밖 영역 이름 숨김).
   */
  async candidates(actor: Actor, snapshotId: string): Promise<{ snapshotId: string; items: DbcatImportCand[] }> {
    const o = await snapshotOwner(this.db, snapshotId);
    await gateView(this.db, actor, 'dbcat.view', o.systemCode, 'DB에만 있는 테이블 보기');
    const src = await loadSource(this.db, o.sourceId);
    const ctx = await loadPlanContext(this.db, { systemCode: o.systemCode, targetAreaId: null, viewer: null });
    if (!ctx) throw fail('NOT_FOUND');
    const items = dbcatImportCands(await loadSnapData(this.db, o.id), { dbms: src.dbms as DbcatDbms, schemas: src.schemas, ex: src.ex as Partial<DbcatExRules> | null }, sysPhysUpper(ctx.areas));
    return { snapshotId: o.id, items };
  }

  /** 가져오기 미리보기(dbcatImportPreview) — 저장하지 않는다. 응답 sig · rev를 실행 요청에 그대로 */
  async preview(actor: Actor, snapshotId: string, body: unknown): Promise<ImportPlanDto> {
    await this.assertImportScope(actor, snapshotId); // 본문 검사보다 권한 먼저(있는 판인지 · 범위)
    const b = parseImportBody(body, false);
    const { plan } = await this.judge(this.db, actor, snapshotId, b.areaId, b.tables, null);
    assertImportable(plan);
    return plan;
  }

  /**
   * 가져오기 실행(dbcatImport) — model-imports 공개 경로가 트랜잭션 A에서 prepare(이 판정 전부 + 서명 · rev 비교)를 부르고,
   * 가져오기 묶음(kind dbcat · file ‘DB 카탈로그 <판>’ · key ‘dbcat-snapshot/<판>’ · sha256 = 서명)을 쓴 뒤 collab으로 보낸다.
   */
  async run(actor: Actor, snapshotId: string, body: unknown, origin: WriteOrigin): Promise<ImportResultDto> {
    const o = await this.assertImportScope(actor, snapshotId);
    const b = parseImportBody(body, true);
    let plan: ImportPlanDto | null = null;
    let srcText = '';
    const r = await this.imports.importFromDbcat(actor, origin, {
      systemCode: o.systemCode, areaId: b.areaId, fileName: dbcatImportFileName(o.id), fileKey: `dbcat-snapshot/${o.id}`, sig: b.sig!, viewName: dbcatImportViewName(o.id),
      basis: { snapshotId: o.id, sourceId: o.sourceId },
      audit: {
        act: 'DB 카탈로그에서 모델로 가져오기',
        get target() { return `${plan!.areaName} (${plan!.areaId})`; },
        why: () => `${o.id}(${o.sourceId}) → ${plan!.areaName} v${plan!.ver} 작업 중 · 테이블 ${plan!.counts.add} · 건너뜀 ${plan!.counts.skip} · 뺌 ${plan!.counts.out} · 관계 ${plan!.counts.rels}`,
        get after() { return { snapshotId: o.id, sourceId: o.sourceId, source: srcText, sig: plan!.sig, tables: plan!.counts.add, skip: plan!.counts.skip, out: plan!.counts.out, relations: plan!.counts.rels, fkOnly: plan!.counts.fkOnly }; },
      },
    }, async (tx) => {
      const j = await this.judge(tx, actor, snapshotId, b.areaId, b.tables, { tx, origin });
      // ⑦ 계획 서명 · 저장본 rev — 미리보기 뒤 모델 · 판 · 판정이 바뀌었으면 쓰지 않는다. 변경 판정이 먼저, 가져올 것 0(422)은 변경이 없을 때만(TP5209-03)
      if (j.plan.sig !== b.sig || j.plan.rev !== b.rev) throw fail('DBCAT_IMPORT_STALE', undefined, { detail: { rev: j.plan.rev } });
      assertImportable(j.plan);
      plan = j.plan;
      srcText = srcTarget(await loadSource(tx, o.sourceId));
      // 적용 계획은 미리보기와 같은 계획(TP5209-02) — model-imports는 다시 판정하지 않고 그대로 저장 · 보낸다
      return { draft: j.draft, plan: j.apply, ver: j.plan.ver, seq: j.seq, ctx: j.ctx };
    }, async (tx) => {
      // 적용 직전(TP5209-04) — 원천 행을 FOR SHARE로 잡고 collab 적용이 끝날 때까지 놓지 않는다(판 저장은 FOR UPDATE라 그동안 기다림).
      // 준비 트랜잭션 커밋 뒤 그사이 새 판이 저장됐으면 쓰지 않고 409 DBCAT_IMPORT_STALE(why = 최신 판 아님)
      const src = await loadSource(tx, o.sourceId, 'share');
      if ((await lastSnapshotId(tx, src.id)) !== o.id) throw fail('DBCAT_IMPORT_STALE', undefined, { detail: { why: DBCAT_IMPORT_WHY.notLatest } });
    });
    const p = plan as unknown as ImportPlanDto;
    return { importId: r.importId, areaId: p.areaId, ver: r.ver, changeBatchId: r.changeBatchId, viewName: dbcatImportViewName(o.id), counts: p.counts };
  }
}
