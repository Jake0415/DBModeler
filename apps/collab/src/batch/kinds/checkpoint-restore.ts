// 종류 checkpoint_restore — 작업본 시점으로 되돌리기(T-P2-406kc · 설계 §13.1 309 ~ 316줄 · D-051 406r ① · D-053).
// api(406kb)가 권한(model.edit · 담당 시스템) · Idempotency-Key · 감사 문구를 정해 보내고, collab은 시점 상태를 DB에서 직접 읽어(prepare)
// model-doc checkpointDiff → checkpointPick(보낸 keys) — 다시 맞춘 keys가 보낸 keys와 다르면 409 plan_changed(api RESTORE_PLAN_CHANGED) →
// checkpointApply(grp = 새 묶음 id)를 작업용 사본 한 트랜잭션에서 한다. 동료 편집 보호 = 고른 행의 item_changes 키(watch — 공통 흐름이 baseSeq 뒤 변경과 대조).
// 시점 = before_restore(label = payload.label) · change_batches kind = restore · request_key = req.requestKey(멱등 재응답 근거) · 업무 상태 없음.
import { sql } from 'drizzle-orm';
import * as Y from 'yjs';
import {
  MIN_SCHEMA_VER, SCHEMA_VER, allPick, checkpointApply, checkpointDiff, checkpointPick, checkpointRestoreValues, entitiesMap, isSupportedSchemaVer, memosMap, refRestoreBasis, relationsMap, rowItemKeys, toSnapshot, viewsMap,
  type BatchRequest, type BatchReviewItem, type CheckpointListedKind, type CheckpointRestorePayload, type CheckpointRow, type LiveItems, type Snapshot,
} from '@neodb/model-doc';
import type { Db, DbTx } from '@neodb/db';
import { docFromBase } from '../../doc-ctl.js';
import { BatchError, type BatchKindHandler, type ReviewKind } from '../types.js';
import { replyOf, rowsOf } from './shared.js';

const payloadOf = (req: BatchRequest): CheckpointRestorePayload => req.payload as CheckpointRestorePayload;

/** prepare 결과 — 되돌릴 시점의 살아 있는 항목 */
export interface CheckpointPrepared { cp: LiveItems; label?: string }

/** 이름 없는 시점의 이름 — api checkpoints-core CHECKPOINT_KIND_LABEL과 같은 글자(api는 가져오지 않는다) */
const KIND_LABEL: Record<CheckpointListedKind, string> = {
  before_import: '가져오기 직전', before_bulk: '일괄 적용 직전', before_restore: '되돌리기 직전', daily_first: '하루 첫 저장', manual: '이름 붙인 시점',
};

/** 시점 상태(Yjs 갱신) → 스냅샷. 시점의 schema_ver가 읽을 수 있는 범위 밖이면 rejected(지금 SCHEMA_VER = 1 · 판 올림 함수 없음 — MIN_SCHEMA_VER 미만 · SCHEMA_VER 초과만 거부) */
export function checkpointSnapshot(state: Uint8Array, schemaVer: number): Snapshot {
  if (!isSupportedSchemaVer(schemaVer)) throw new BatchError('rejected', {}, `읽을 수 없는 시점 판입니다(schema_ver ${schemaVer} — ${MIN_SCHEMA_VER} ~ ${SCHEMA_VER})`);
  const d = new Y.Doc();
  try {
    Y.applyUpdate(d, state);
    return toSnapshot(d);
  } finally {
    d.destroy();
  }
}

/**
 * 확정본 근거 확인(TP2406kc-08) — 이 버전 행의 base_ver를 먼저 본다: 버전 행 없음 = not_found, base_ver · 그 버전(확정)의 snapshot_id가 보낸 근거와 다름(null 포함) = stale.
 * 근거가 같을 때만 본문을 돌려준다(본문이 없으면 not_found).
 */
async function confirmedBody(q: Db | DbTx, areaId: string, ver: number, src: { baseVer: number; snapshotId: string }): Promise<Record<string, unknown>> {
  const [r] = rowsOf<{ base_ver: number | null; state: string | null; snapshot_id: string | null; body: Record<string, unknown> | null }>(await q.execute(sql`select v.base_ver, b.state, b.snapshot_id, s.body
      from model.model_versions v
      left join model.model_versions b on b.area_id = v.area_id and b.ver = v.base_ver
      left join model.snapshots s on s.id = b.snapshot_id
     where v.area_id = ${areaId} and v.ver = ${ver}`));
  if (!r) throw new BatchError('not_found', {}, '버전이 없습니다');
  if (r.base_ver === null || Number(r.base_ver) !== src.baseVer || r.state !== 'confirmed' || r.snapshot_id !== src.snapshotId) throw new BatchError('stale', {}, '마지막 확정본이 바뀌었습니다 — 다시 비교');
  if (!r.body) throw new BatchError('not_found', {}, '마지막 확정본이 없습니다');
  return r.body;
}

/** 확정본 본문 → 스냅샷(TP2406kc-01) — 새 작업 버전 시작과 같은 변환(docFromBase: schemaVer 없는 submissionOf 본문 지원). 모양이 틀리면 rejected */
export function confirmedSnapshot(body: Record<string, unknown>, meta: { systemCode: string; area: string; ver: number }): Snapshot {
  let d: Y.Doc;
  try {
    d = docFromBase(body, meta);
  } catch (e) {
    throw new BatchError('rejected', {}, `읽을 수 없는 확정본입니다 — ${(e as Error).message}`);
  }
  try {
    return toSnapshot(d);
  } finally {
    d.destroy();
  }
}

/** 항목 키(안정 id) → 재검토 종류 */
function kindOfItem(doc: Y.Doc, id: string): ReviewKind {
  if (entitiesMap(doc).has(id)) return 'entity';
  if (relationsMap(doc).has(id)) return 'relation';
  if (memosMap(doc).has(id)) return 'memo';
  if (viewsMap(doc).has(id)) return 'view';
  return 'attr';
}

const ROW_KIND: Record<CheckpointRow['kind'], ReviewKind> = { entity: 'entity', attr: 'attr', relation: 'relation', memo: 'memo', view: 'view', layout: 'view' };
const byId = (x: BatchReviewItem, y: BatchReviewItem): number => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0);

/** 행 키 → 재검토 항목의 안정 id · 종류(TP2406kc-09 — 행 자체의 id. 배치 행은 보기 id) */
function reviewOfKey(key: string): { id: string; kind: ReviewKind } {
  const k = key.startsWith('W:') ? key.slice(2) : key;
  const [t, a = '', b = ''] = k.split(':');
  switch (t) {
    case 'A': return { id: b || a, kind: 'attr' };
    case 'R': return { id: a, kind: 'relation' };
    case 'M': return { id: a, kind: 'memo' };
    case 'V': case 'P': return { id: a, kind: 'view' };
    default: return { id: a || k, kind: 'entity' };
  }
}
const reviewOf = (r: CheckpointRow): { id: string; kind: ReviewKind } => (r.kind === 'layout' ? reviewOfKey(r.key) : { id: r.id, kind: ROW_KIND[r.kind] });

/** 보낸 keys ↔ 서버가 다시 맞춘 keys의 차이 → 재검토 항목(안정 id). 행이 사라진 키 = gone, 그 밖 = changed */
export function pickReview(rows: readonly CheckpointRow[], sent: readonly string[], fixed: readonly string[]): BatchReviewItem[] {
  const a = new Set(sent), b = new Set(fixed), by = new Map(rows.map((r) => [r.key, r]));
  const out = new Map<string, BatchReviewItem>();
  for (const k of new Set([...a, ...b])) {
    if (a.has(k) && b.has(k)) continue;
    const r = by.get(k);
    const it = r ? reviewOf(r) : reviewOfKey(k);
    if (!out.has(it.id)) out.set(it.id, { ...it, why: r ? 'changed' : 'gone' });
  }
  return [...out.values()].sort(byId);
}

export const checkpointRestoreKind: BatchKindHandler = {
  kind: 'checkpoint_restore',
  checkpointKind: 'before_restore',
  batchKind: 'restore',
  recordRequestKey: true,

  async replay(q, req) {
    const [cb] = rowsOf<{ id: string }>(await q.execute(sql`select id from model.change_batches where request_key = ${req.requestKey}`));
    if (!cb) return null;
    const reply = await replyOf(q, cb.id);
    if (!reply) return null;
    const [a] = rowsOf<{ applied: string | null }>(await q.execute(sql`select after->>'applied' as applied from audit.events
      where actor_id = ${req.actor.id} and after->>'changeBatchId' = ${cb.id} order by id limit 1`));
    const n = a?.applied === null || a?.applied === undefined ? NaN : Number(a.applied);
    return Number.isInteger(n) && n >= 0 ? { ...reply, applied: n } : reply;
  },

  async prepare(q, req, ctx): Promise<CheckpointPrepared> {
    const src = payloadOf(req).source;
    if (src.kind === 'checkpoint') {
      const [r] = rowsOf<{ state: Buffer; schema_ver: number; label: string | null }>(await q.execute(sql`select state, schema_ver, label from model.ydoc_checkpoints
        where area_id = ${ctx.areaId} and ver = ${ctx.ver} and seq = ${src.seq} and kind = ${src.cpKind}`));
      if (!r) throw new BatchError('not_found', {}, '되돌릴 시점이 없습니다');
      return { cp: checkpointSnapshot(new Uint8Array(r.state), Number(r.schema_ver)), label: r.label ?? KIND_LABEL[src.cpKind] };
    }
    const body = await confirmedBody(q, ctx.areaId, ctx.ver, src);
    return { cp: confirmedSnapshot(body, { systemCode: '', area: ctx.areaId, ver: src.baseVer }), label: `v${src.baseVer} 확정본` };
  },

  build(doc, req, ctx, prepared) {
    const p = payloadOf(req);
    const { cp, label } = prepared as CheckpointPrepared;
    const rows = checkpointDiff(cp, doc);
    let keys: string[];
    if (p.mode === 'all') {
      keys = allPick(rows);
      if (keys.length === 0) throw new BatchError('rejected', {}, '그 시점과 지금이 같습니다 — 되돌릴 변경이 없습니다');
    } else {
      // 서버가 같은 종속 규칙으로 다시 맞춘다 — 다르면 다시 비교해 보여 주고 멈춘다(BH-521)
      // TP2406kc-02: 보낸 관계 삭제 행은 사용자가 직접 고른 것(화면 lone 규칙과 같음 — 엔터티는 남기고 관계만 지우기 허용)
      const relDel = new Set(rows.filter((r) => r.kind === 'relation' && r.op === 'del').map((r) => r.key));
      const fx = checkpointPick(rows, p.keys, { lone: p.keys.filter((k) => relDel.has(k)) }).keys;
      const review = pickReview(rows, p.keys, fx);
      if (review.length > 0) return { createdIds: [], linkedRelIds: [], review, watch: new Map(), fileHash: null, checkpointLabel: p.label };
      keys = fx;
    }
    const picked = new Set(keys);
    const watch = new Map<string, ReviewKind>();
    for (const r of rows) if (picked.has(r.key)) for (const id of rowItemKeys(r)) if (!watch.has(id)) watch.set(id, kindOfItem(doc, id));
    const res = checkpointApply(doc, cp, keys, { grp: ctx.changeBatchId, by: req.actor.id, at: ctx.at });
    // 적용하지 못한 행 — 남는 관계의 FK 컬럼(guard)은 언제나, 대상 없음(skip)은 선택 되돌리기에서 재검토(비교 뒤 상태가 바뀜)
    const bad = [...res.guard, ...(p.mode === 'pick' ? res.skip.filter((k) => !res.guard.includes(k)) : [])];
    if (bad.length > 0) {
      const by = new Map(rows.map((r) => [r.key, r]));
      const review = [...new Map(bad.map((k) => { const it = reviewOf(by.get(k)!); return [it.id, { ...it, why: 'changed' as const }]; })).values()].sort(byId);
      return { createdIds: [], linkedRelIds: [], review, watch: new Map(), fileHash: null, checkpointLabel: p.label };
    }
    return {
      createdIds: [], linkedRelIds: [], review: [], watch, fileHash: null, checkpointLabel: p.label,
      applied: res.done.length,
      auditAfter: { mode: p.mode, source: p.source, applied: res.done.length, picked: keys.length },
      notice: { mode: p.mode },
      // TP5403-01 승인된 되돌리기 — 시점의 공통 엔터티 등록(lib)도 되돌린다 · TP5403-04(D-170) 참조 사본은 그 시점 상태(실제 이전 ref · 내용)로만 복원
      // T-P6-302 F-1195-02 그 시점에 실제로 있던 값(예: 500자 상한 전 사유)은 같은 경로 · 같은 값일 때만 옛 값으로 받는다
      validate: { libChange: true, refRestore: refRestoreBasis(cp.entities), restoreValues: checkpointRestoreValues(cp.entities) },
      ...(p.mode === 'all' ? { restoreAll: { label: label ?? p.label } } : {}),
    };
  },

  async check(tx, req, ctx) {
    const src = payloadOf(req).source;
    if (src.kind === 'checkpoint') {
      const [r] = rowsOf<{ one: number }>(await tx.execute(sql`select 1 as one from model.ydoc_checkpoints
        where area_id = ${ctx.areaId} and ver = ${ctx.ver} and seq = ${src.seq} and kind = ${src.cpKind}`));
      if (!r) throw new BatchError('not_found', {}, '되돌릴 시점이 없습니다');
      return;
    }
    await confirmedBody(tx, ctx.areaId, ctx.ver, src);
  },

  async businessTx() { /* 업무 상태 없음 — 되돌리기 자체가 앞으로 가는 변경이다(그 자체를 새 before_restore 시점에서 다시 되돌릴 수 있다) */ },
};
