// 종류 move_out · move_in · move_revert · move_follow — 엔터티 다른 영역으로 옮기기(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove).
// 두 문서 순서(api 102가 차례로 부른다): ① move_out(원본) → ② move_in(대상) → 대상 실패면 ③ move_revert(원본) · 끝나면 ④ move_follow(다른 작업 중 영역마다).
// 권한 · 상태 재검사는 공통 흐름(tx.ts — 실행자 model.edit · 버전 edit · 고정 아님)이 문서마다 한다(같은 시스템이라 두 영역 모두 같은 판정).
// 멱등 = change_batches.request_key(moveRequestKey). 시점 체크포인트 종류는 before_bulk(전용 종류는 마이그레이션이 필요 — followups), 이름 ‘엔터티 영역 이동 전 …’.
// 이동 막기: ① 커밋 뒤 원본 · 대상 두 문서의 그 엔터티 편집을 막고(reject 'moving'), ② · ③ 커밋 뒤 푼다(move-hold.ts).
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  attrsOf, docName, entitiesMap, followMovedRef, isLive, moveInEntity, moveOutEntity, moveRequestKey, planEntityMove, revertMoveOut,
  type BatchRequest, type MoveFollowPayload, type MoveInPayload, type MoveOutPayload, type MoveRevertPayload,
} from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const docsOf = (prepared: unknown): Map<string, Y.Doc> => (prepared as { docs?: Map<string, Y.Doc> } | undefined)?.docs ?? new Map();
const noop = async (): Promise<void> => undefined;

/** 같은 요청 키의 첫 결과(DB 근거) */
async function replyByKey(q: DbTx, key: string) {
  const [cb] = rowsOf<{ id: string }>(await q.execute(sql`select id from model.change_batches where request_key = ${key} and kind = 'move'`));
  return cb ? replyOf(q, cb.id) : null;
}
/** 이 이동의 그 단계 묶음 id(없으면 null) */
async function stepBatch(tx: DbTx, key: string): Promise<{ id: string; area_id: string } | null> {
  const [cb] = rowsOf<{ id: string; area_id: string }>(await tx.execute(sql`select id, area_id from model.change_batches where request_key = ${key} and kind = 'move'`));
  return cb ?? null;
}

/** 엔터티 · 살아 있는 속성 id */
function entityKeys(doc: Y.Doc, id: string): string[] {
  const out = [id];
  attrsOf(doc, id)?.forEach((a, aid) => { if (isLive(a)) out.push(aid); });
  return out;
}

export const moveOutKind: BatchKindHandler = {
  kind: 'move_out',
  checkpointKind: 'before_bulk',
  batchKind: 'move',
  recordRequestKey: true,
  strictBaseSeq: true,
  extraDocs: (req) => [(req.payload as MoveOutPayload).target],
  replay: (q, req) => replyByKey(q, req.requestKey),

  build(doc, req, ctx, prepared) {
    const p = req.payload as MoveOutPayload;
    if (p.target.areaId === ctx.areaId) throw new BatchError('bad_request', {}, 'same_area — 같은 업무 영역으로는 옮길 수 없습니다');
    const tdoc = docsOf(prepared).get(docName(p.target.areaId, p.target.ver));
    if (!tdoc) throw new BatchError('not_found', {}, '대상 업무 영역 버전이 없습니다');
    const e = entitiesMap(doc).get(p.entityId);
    if (isLive(e) && e.get('ref')) throw new BatchError('rejected', {}, 'ref_entity — 참조 엔터티는 옮길 수 없습니다');
    const plan = planEntityMove(doc, p.entityId, tdoc);
    if (!plan) throw new BatchError('not_found', {}, '옮길 엔터티가 없습니다');
    const srcKeys = entityKeys(doc, p.entityId);
    const res = moveOutEntity(doc, p.entityId, { by: req.actor.id, grp: ctx.changeBatchId, at: ctx.at });
    if (!res.ok) throw new BatchError('not_found', {}, '옮길 엔터티가 없습니다');
    const watch = new Map<string, ReviewKind>(srcKeys.map((k, i) => [k, i === 0 ? 'entity' : 'attr']));
    for (const r of res.relations) watch.set(r, 'relation');
    const tgtKeys = plan.targetRef ? entityKeys(tdoc, plan.targetRef) : [plan.targetId];
    return {
      createdIds: [], linkedRelIds: [], review: [], watch, fileHash: null,
      checkpointLabel: `엔터티 영역 이동 전 — ${plan.name}`,
      auditAfter: { move: 'out', entityId: p.entityId, to: p.target.areaId, targetId: plan.targetId, targetRef: plan.targetRef, cut: plan.cutRelations.map((c) => c.id), fkToPlain: plan.fkToPlain, self: plan.selfRelations },
      moveHold: {
        key: p.moveKey,
        docs: [
          { areaId: ctx.areaId, ver: ctx.ver, entity: p.entityId, keys: [...srcKeys, ...res.relations] },
          { areaId: p.target.areaId, ver: p.target.ver, entity: plan.targetId, keys: tgtKeys },
        ],
      },
    };
  },
  check: noop,
  businessTx: noop,
};

export const moveInKind: BatchKindHandler = {
  kind: 'move_in',
  checkpointKind: 'before_bulk',
  batchKind: 'move',
  recordRequestKey: true,
  extraDocs: (req) => [(req.payload as MoveInPayload).source],
  replay: (q, req) => replyByKey(q, req.requestKey),

  build(doc, req, ctx, prepared) {
    const p = req.payload as MoveInPayload;
    const sdoc = docsOf(prepared).get(docName(p.source.areaId, p.source.ver));
    if (!sdoc) throw new BatchError('not_found', {}, '원본 업무 영역 버전이 없습니다');
    const name = String(entitiesMap(sdoc).get(p.entityId)?.get('name') ?? p.entityId);
    const res = moveInEntity(doc, sdoc, p.entityId, { grp: p.outBatchId, srcArea: p.source.areaId, by: req.actor.id });
    if (!res.ok) throw new BatchError('stale', {}, 'not_moved_out — 원본에서 이 묶음으로 뺀 엔터티가 없습니다');
    return {
      createdIds: [res.id], linkedRelIds: res.relations, review: [], watch: new Map(), fileHash: null,
      checkpointLabel: `엔터티 영역 이동 전 — ${name}`,
      auditAfter: { move: 'in', entityId: p.entityId, from: p.source.areaId, id: res.id, promoted: res.promoted, outBatchId: p.outBatchId },
      validate: { refPromote: res.promoted ? [res.id] : [] },
      moveHold: { key: p.moveKey, release: true },
    };
  },
  /** ① 원본 빼기가 커밋됐고(같은 이동 키 · 같은 묶음 · 원본 영역) 되돌리지 않았어야 한다 */
  async check(tx, req) {
    const p = req.payload as MoveInPayload;
    const out = await stepBatch(tx, moveRequestKey('move_out', p.moveKey));
    if (!out || out.id !== p.outBatchId || out.area_id !== p.source.areaId) throw new BatchError('stale', {}, 'not_moved_out');
    if (await stepBatch(tx, moveRequestKey('move_revert', p.moveKey))) throw new BatchError('stale', {}, 'reverted — 원본을 이미 되돌렸습니다');
  },
  businessTx: noop,
};

export const moveRevertKind: BatchKindHandler = {
  kind: 'move_revert',
  checkpointKind: 'before_restore',
  batchKind: 'move',
  recordRequestKey: true,
  replay: (q, req) => replyByKey(q, req.requestKey),

  build(doc, req) {
    const p = req.payload as MoveRevertPayload;
    const res = revertMoveOut(doc, p.entityId, p.outBatchId);
    if (!res.ok) throw new BatchError('stale', {}, 'not_moved_out — 이 묶음으로 뺀 엔터티가 없습니다');
    const name = String(entitiesMap(doc).get(p.entityId)?.get('name') ?? p.entityId);
    return {
      createdIds: [], linkedRelIds: [], review: [], watch: new Map(), fileHash: null,
      checkpointLabel: `엔터티 영역 이동 되돌리기 전 — ${name}`,
      auditAfter: { move: 'revert', entityId: p.entityId, outBatchId: p.outBatchId, restored: res.restored },
      moveHold: { key: p.moveKey, release: true },
    };
  },
  /** ① 원본 빼기가 이 영역에 커밋됐고 ② 대상 넣기가 아직 아니어야 한다(넣었으면 되돌리지 않는다 — 대상에서 다시 옮긴다) */
  async check(tx, req, ctx) {
    const p = req.payload as MoveRevertPayload;
    const out = await stepBatch(tx, moveRequestKey('move_out', p.moveKey));
    if (!out || out.id !== p.outBatchId || out.area_id !== ctx.areaId) throw new BatchError('stale', {}, 'not_moved_out');
    if (await stepBatch(tx, moveRequestKey('move_in', p.moveKey))) throw new BatchError('stale', {}, 'moved_in — 대상에 이미 넣었습니다');
  },
  businessTx: noop,
};

export const moveFollowKind: BatchKindHandler = {
  kind: 'move_follow',
  checkpointKind: 'before_bulk',
  batchKind: 'move',
  recordRequestKey: true,
  replay: (q, req) => replyByKey(q, req.requestKey),

  build(doc, req, ctx) {
    const p = req.payload as MoveFollowPayload;
    if (req.requestKey !== moveRequestKey('move_follow', p.moveKey, ctx.areaId)) throw new BatchError('bad_request', {}, '요청 키의 영역이 문서 영역과 다릅니다');
    const from = { area: p.from.areaId, id: p.from.entityId }, to = { area: p.to.areaId, id: p.to.entityId };
    const ids = followMovedRef(doc, from, to);
    return {
      createdIds: [], linkedRelIds: [], review: [], watch: new Map(ids.map((id) => [id, 'entity' as const])), fileHash: null,
      checkpointLabel: '참조 원본 이동 반영 전',
      applied: ids.length,
      auditAfter: { move: 'follow', from: p.from, to: p.to, ids },
      validate: { refRepoint: [{ from, to }] },
    };
  },
  /** ② 대상 넣기가 커밋된 뒤에만 */
  async check(tx, req) {
    const p = req.payload as MoveFollowPayload;
    if (!(await stepBatch(tx, moveRequestKey('move_in', p.moveKey)))) throw new BatchError('stale', {}, 'not_moved_in');
  },
  businessTx: noop,
};

export const MOVE_BATCH_KINDS: readonly BatchKindHandler[] = [moveOutKind, moveInKind, moveRevertKind, moveFollowKind];
/** 요청의 이동 키(시험 · 기록용) */
export const moveKeyOf = (req: BatchRequest): string => (req.payload as { moveKey: string }).moveKey;
