// 종류 move_out · move_in · move_revert · move_follow — 엔터티 다른 영역으로 옮기기(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove).
// 이동 순서: ① move_out(원본) → ② move_in(대상)과 move_follow(다른 작업 중 영역마다)를 함께 커밋 → 실패면 ③ move_revert(원본).
// 권한 · 상태 재검사는 공통 흐름(tx.ts — 실행자 model.edit · 버전 edit · 고정 아님)이 문서마다 한다(같은 시스템이라 두 영역 모두 같은 판정 — check가 같은 시스템을 확인).
// 단 ③ move_revert는 시스템 복구(systemRecovery — 실행자 · 판 고정을 보지 않음, 이 이동 키의 빼기 묶음이 있을 때만)라 빼기 뒤 권한 회수 · 판 고정에도 원본을 되살린다(TP5103-01).
// 멱등 = change_batches.request_key(moveRequestKey). ① · ② 재응답은 실행자를 다시 판정하고 본문 지문(file_hash)을 대조한다(replayMove — TP5103-02). 시점 체크포인트 종류는 before_bulk(전용 종류는 마이그레이션이 필요 — followups), 이름 ‘엔터티 영역 이동 전 …’.
// 이동 막기: ① 커밋 뒤 원본 · 대상 두 문서의 그 엔터티 편집을 막고(reject 'moving'), ② · ③ 커밋 뒤 푼다(move-hold.ts).
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  attrsOf, docName, entitiesMap, followMovedRef, isLive, moveInEntity, moveOutEntity, moveRequestKey, planEntityMove, revertMoveOut,
  type BatchRequest, type MoveFollowPayload, type MoveInPayload, type MoveOutPayload, type MoveRevertPayload,
} from '@neodb/model-doc';
import type { DbTx } from '@neodb/db';
import { USER_COLUMNS, todayStr, userFromRow } from '../../auth/session.js';
import { judgeBatchActor } from '../tx.js';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const docsOf = (prepared: unknown): Map<string, Y.Doc> => (prepared as { docs?: Map<string, Y.Doc> } | undefined)?.docs ?? new Map();

/**
 * (수정 2 TP5403-07) 같은 원본 영역에서 이 대상 문서(영역 · 버전)로 앞서 커밋된 넣기(move_in)의 결과 — 원본 엔터티 id → 실제 대상 id.
 * 근거 = 그 묶음 감사 after { move: 'in', entityId, from, id }(build가 남긴 이동 결과). 서브타입 하위 목록은 이 매핑으로만 잇는다(moveInEntity opts.moved).
 */
export async function movedResults(q: Pick<DbTx, 'execute'>, areaId: string, ver: number, srcArea: string): Promise<Record<string, string>> {
  const rows = rowsOf<{ src: string | null; id: string | null }>(await q.execute(sql`select a.after->>'entityId' as src, a.after->>'id' as id
    from model.change_batches cb join audit.events a on a.after->>'changeBatchId' = cb.id::text
    where cb.area_id = ${areaId} and cb.ver = ${ver} and cb.kind = 'move' and a.after->>'move' = 'in' and a.after->>'from' = ${srcArea}
    order by a.id`));
  const out: Record<string, string> = {};
  for (const r of rows) if (typeof r.src === 'string' && typeof r.id === 'string') out[r.src] = r.id;
  return out;
}
const movedOf = (prepared: unknown): Record<string, string> => (prepared as { base?: { moved?: Record<string, string> } } | undefined)?.base?.moved ?? {};
const noop = async (): Promise<void> => undefined;

/** 같은 요청 키의 첫 결과(DB 근거) — 복구(move_revert) · 따라가기(move_follow)용: 실행자 · 지문을 보지 않는다 */
async function replyByKey(q: DbTx, key: string) {
  const [cb] = rowsOf<{ id: string }>(await q.execute(sql`select id from model.change_batches where request_key = ${key} and kind = 'move'`));
  return cb ? replyOf(q, cb.id) : null;
}

/** 실행자 재판정(영역의 시스템 기준) — 통과면 null */
export type MoveActorJudge = (q: DbTx, areaId: string, actor: BatchRequest['actor']) => Promise<'revoked' | 'forbidden' | null>;

/** 기본 판정 — 공통 흐름 트랜잭션과 같은 답(judgeBatchActor: 사용자 · 세션 rev · model.edit(그 시스템)) */
export const judgeMoveActorDb: MoveActorJudge = async (q, areaId, actor) => {
  const [a] = rowsOf<{ system_code: string }>(await q.execute(sql`select system_code from catalog.areas where id = ${areaId}`));
  if (!a) return 'forbidden';
  const [u] = rowsOf<Record<string, unknown>>(await q.execute(sql`select ${sql.raw(USER_COLUMNS)} from iam.users u where u.id = ${actor.id}`));
  return judgeBatchActor(u ? userFromRow(u) : null, actor.sessRev, a.system_code, todayStr());
};

/**
 * (수정 1 TP5103-02) 빼기 · 넣기 재응답 — 같은 요청 키의 첫 묶음이 있으면 ① 실행자를 지금 다시 판정하고(거부면 403 — 권한이 회수된 뒤 재요청이 성공으로 보이지 않게)
 * ② 그 묶음의 실행자 · 본문 지문(file_hash = payload.fp)이 요청과 같아야 재응답한다. 다르면 409 stale(request_key_reused — api CONFLICT_STATE).
 */
export async function replayMove(q: DbTx, req: BatchRequest, judge: MoveActorJudge = judgeMoveActorDb) {
  const [cb] = rowsOf<{ id: string; area_id: string; by: string; file_hash: string | null }>(
    await q.execute(sql`select id, area_id, by, file_hash from model.change_batches where request_key = ${req.requestKey} and kind = 'move'`));
  if (!cb) return null;
  const verdict = await judge(q, cb.area_id, req.actor);
  if (verdict) throw new BatchError(verdict);
  const fp = (req.payload as { fp?: string }).fp ?? null;
  if (cb.by !== req.actor.id || (cb.file_hash ?? null) !== fp) throw new BatchError('stale', {}, 'request_key_reused — 같은 요청 키로 다른 이동(본문 · 실행자)을 보냈습니다');
  return replyOf(q, cb.id);
}

/** (수정 1 TP5103-04) 두 영역이 같은 시스템이어야 한다 — 다르면 400 other_system(101 계약 ENTITY_MOVE_DENY · VALIDATION_FORMAT), 영역이 없으면 404 */
async function sameSystem(tx: DbTx, a: string, b: string): Promise<void> {
  const rows = rowsOf<{ id: string; system_code: string }>(await tx.execute(sql`select id, system_code from catalog.areas where id = any(${sql.param([a, b])}::uuid[])`));
  const sa = rows.find((r) => r.id === a)?.system_code, sb = rows.find((r) => r.id === b)?.system_code;
  if (sa === undefined || sb === undefined) throw new BatchError('not_found', {}, '업무 영역이 없습니다');
  if (sa !== sb) throw new BatchError('bad_request', {}, 'other_system — 같은 시스템의 업무 영역으로만 옮길 수 있습니다');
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
  keepsTypes: true, // TP6G7B-03 — 옮기기만(중지 타입 판정 없음)
  kind: 'move_out',
  checkpointKind: 'before_bulk',
  batchKind: 'move',
  recordRequestKey: true,
  strictBaseSeq: true,
  extraDocs: (req) => [(req.payload as MoveOutPayload).target],
  replay: (q, req) => replayMove(q, req),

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
      createdIds: [], linkedRelIds: [], review: [], watch, fileHash: p.fp ?? null, // TP5103-02 본문 지문(재응답 대조)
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
  /** (TP5103-04) 원본을 바꾸기 전에 두 영역이 같은 시스템인지 */
  async check(tx, req, ctx) {
    await sameSystem(tx, ctx.areaId, (req.payload as MoveOutPayload).target.areaId);
  },
  businessTx: noop,
};

export const moveInKind: BatchKindHandler = {
  keepsTypes: true,
  kind: 'move_in',
  checkpointKind: 'before_bulk',
  batchKind: 'move',
  recordRequestKey: true,
  extraDocs: (req) => [(req.payload as MoveInPayload).source],
  replay: (q, req) => replayMove(q, req),
  /** TP5403-07 — 대상 쓰기 차례를 기다리는 동안 커밋된 넣기도 포함한다. */
  async prepareTx(tx, req, at) {
    return { moved: await movedResults(tx, at.areaId, at.ver, (req.payload as MoveInPayload).source.areaId) };
  },

  build(doc, req, ctx, prepared) {
    const p = req.payload as MoveInPayload;
    const sdoc = docsOf(prepared).get(docName(p.source.areaId, p.source.ver));
    if (!sdoc) throw new BatchError('not_found', {}, '원본 업무 영역 버전이 없습니다');
    const name = String(entitiesMap(sdoc).get(p.entityId)?.get('name') ?? p.entityId);
    const res = moveInEntity(doc, sdoc, p.entityId, { grp: p.outBatchId, srcArea: p.source.areaId, by: req.actor.id, moved: movedOf(prepared) });
    if (!res.ok) throw new BatchError('stale', {}, 'not_moved_out — 원본에서 이 묶음으로 뺀 엔터티가 없습니다');
    return {
      createdIds: [res.id], linkedRelIds: res.relations, review: [], watch: new Map(), fileHash: p.fp ?? null,
      checkpointLabel: `엔터티 영역 이동 전 — ${name}`,
      auditAfter: { move: 'in', entityId: p.entityId, from: p.source.areaId, id: res.id, promoted: res.promoted, outBatchId: p.outBatchId },
      validate: { refPromote: res.promoted ? [res.id] : [], libChange: [res.id] }, // TP5403-01 옮겨 온 엔터티의 등록(lib)은 그대로 따라온다
      secInherited: [res.id], // F-1701 — 옮겨 온 엔터티의 속성 보안 값은 원본에서 승계(이동 감사에만)
      moveHold: { key: p.moveKey, release: true },
    };
  },
  /** ① 원본 빼기가 커밋됐고(같은 이동 키 · 같은 묶음 · 원본 영역) 되돌리지 않았어야 한다 */
  async check(tx, req, ctx) {
    const p = req.payload as MoveInPayload;
    await sameSystem(tx, p.source.areaId, ctx.areaId);
    const out = await stepBatch(tx, moveRequestKey('move_out', p.moveKey));
    if (!out || out.id !== p.outBatchId || out.area_id !== p.source.areaId) throw new BatchError('stale', {}, 'not_moved_out');
    if (await stepBatch(tx, moveRequestKey('move_revert', p.moveKey))) throw new BatchError('stale', {}, 'reverted — 원본을 이미 되돌렸습니다');
  },
  businessTx: noop,
};

export const moveRevertKind: BatchKindHandler = {
  keepsTypes: true,
  kind: 'move_revert',
  checkpointKind: 'before_restore',
  batchKind: 'move',
  recordRequestKey: true,
  /** TP5103-01 — 빼기 뒤 권한 회수 · 판 고정이어도 되살린다(이 이동 키의 빼기 묶음이 이 영역에 있을 때만 — check) */
  systemRecovery: true,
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
  keepsTypes: true,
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
  /** 넣기 행을 쓴 뒤 같은 트랜잭션에서 제3영역이 같은 시스템의 편집 가능한 작업본인지 다시 확인한다. */
  async check(tx, req, ctx) {
    const p = req.payload as MoveFollowPayload;
    const inn = await stepBatch(tx, moveRequestKey('move_in', p.moveKey));
    if (inn?.area_id !== p.to.areaId) throw new BatchError('stale', {}, 'not_moved_in');
    const [editable] = rowsOf<{ id: string }>(await tx.execute(sql`select a.id from catalog.areas a
      join catalog.areas target on target.system_code = a.system_code and target.id = ${inn.area_id}
      join model.model_versions v on v.area_id = a.id and v.ver = ${ctx.ver}
      where a.id = ${ctx.areaId} and not a.off and a.deleted_at is null and v.state = 'edit' and v.work_st is distinct from 'done'`));
    if (!editable) throw new BatchError('locked');
  },
  businessTx: noop,
};

export const MOVE_BATCH_KINDS: readonly BatchKindHandler[] = [moveOutKind, moveInKind, moveRevertKind, moveFollowKind];
/** 요청의 이동 키(시험 · 기록용) */
export const moveKeyOf = (req: BatchRequest): string => (req.payload as { moveKey: string }).moveKey;
