// 종류 import_excel — 기존 영역 ‘추가만’(T-P2-403b 할 일 4 · D-038 ③-㉡ · RV-R02). 지금 api가 409(collab_apply_pending)로 막던 경로를 실제로 반영한다.
// 처리: 공용 빌더(@neodb/model-doc buildImport)를 collab 현재 문서의 작업용 사본에 — target 관계는 기존 엔터티 안정 id에 잇고 linkedRelIds에 담는다.
// 시점 = before_import(‘엑셀 가져오기 전 — <파일명>’) · 업무 상태 = 가져오기 묶음 행 ready → applied · applied_at · change_batch_id · rev + 1.
import { sql } from 'drizzle-orm';
import { buildImport, entitiesMap, importLowName, isLive, type BatchRequest, type ImportExcelPayload } from '@neodb/model-doc';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: BatchRequest): ImportExcelPayload => req.payload as ImportExcelPayload;

export const importExcelKind: BatchKindHandler = {
  kind: 'import_excel',
  checkpointKind: 'before_import',
  batchKind: 'import_excel',

  async replay(q, req) {
    const [b] = rowsOf<{ status: string; rev: string; change_batch_id: string | null }>(
      await q.execute(sql`select status, rev, change_batch_id from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b || b.status !== 'applied' || !b.change_batch_id || Number(b.rev) !== req.expect.importBatchRev! + 1) return null;
    return replyOf(q, b.change_batch_id);
  },

  build(doc, req) {
    const p = payloadOf(req);
    const watch = new Map<string, ReviewKind>();
    const ents = entitiesMap(doc);
    // 동료 편집 보호 대상(안정 id) — target 부모 엔터티 · 그 FK 대상 속성, 되살릴 엔터티
    for (const r of p.plan.relations) {
      if (r.status !== 'new' || !r.take || r.parentKind !== 'target' || !r.parentEntityId) continue;
      watch.set(r.parentEntityId, 'entity');
      const e = ents.get(r.parentEntityId);
      const am = e && e.get('attrs');
      const want = new Set(r.columns.map((c) => importLowName(c.parentCol)));
      if (am && typeof (am as { forEach?: unknown }).forEach === 'function') {
        (am as unknown as Map<string, { get(k: string): unknown }>).forEach((a, aid) => { if (isLive(a) && want.has(importLowName(String(a.get('phys') ?? '')))) watch.set(aid, 'attr'); });
      }
    }
    for (const t of p.plan.tables) if (t.action === 'revive' && t.revive) watch.set(t.revive.entityId, 'entity');
    const built = buildImport(doc, { batchId: p.batchId, draft: p.draft, plan: p.plan, otherEntities: p.otherEntities, reviveEntities: p.reviveEntities, by: req.actor.id });
    return { createdIds: built.createdIds, linkedRelIds: built.linkedRelIds, review: built.review, watch, fileHash: p.fileHash, checkpointLabel: `엑셀 가져오기 전 — ${p.fileName}` };
  },

  async check(tx, req, ctx) {
    const [b] = rowsOf<{ status: string; rev: string; area_id: string | null; target: string }>(
      await tx.execute(sql`select status, rev, area_id, target from intake.batches where id = ${req.expect.importBatchId}`));
    if (!b) throw new BatchError('not_found', {}, '가져오기 묶음이 없습니다');
    if (b.status !== 'ready' || Number(b.rev) !== req.expect.importBatchRev || b.target !== 'existing_area' || b.area_id !== ctx.areaId) throw new BatchError('stale');
    if (req.expect.planSeq !== undefined && req.expect.planSeq !== null) {
      const [d] = rowsOf<{ plan_seq: string }>(await tx.execute(sql`select plan_seq from intake.model_drafts where batch_id = ${req.expect.importBatchId}`));
      if (!d || Number(d.plan_seq) !== req.expect.planSeq) throw new BatchError('stale');
    }
  },

  async businessTx(tx, req, ctx) {
    await tx.execute(sql`update intake.batches set status = 'applied', applied_at = now(), change_batch_id = ${ctx.changeBatchId}, rev = rev + 1, updated_at = now()
      where id = ${req.expect.importBatchId}`);
  },
};
