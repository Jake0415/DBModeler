/**
 * 작업본 시점 목록 · 조회 · 변경자 · 되돌리기(T-P2-406kb) — DB · Nest 없는 순수 함수(단위 시험 대상).
 * 계약: @neodb/domain checkpoint-restore.ts(시점 id · 본문 검사 · payload · 감사 act) · @neodb/rules checkpointRestoreRequestKey(요청 키) ·
 * 조각 model-checkpoints.openapi.json(406k). 판정(시점 비교 · 종속 규칙) · 적용은 collab 묶음 checkpoint_restore(406kc).
 */
import { createHash } from 'node:crypto';
import * as Y from 'yjs';
import {
  CHECKPOINT_CONFIRMED_ID, CHECKPOINT_RESTORE_MAX_KEYS, MODEL_CHECKPOINT_LISTED, checkCheckpointRestoreBody, checkpointAuditAct, parseCheckpointId,
  type CheckpointRef, type CheckpointRestoreBody, type CheckpointRestorePayload, type CheckpointRestoreResult, type CheckpointRestoreSource, type CheckpointStats,
  type ModelCheckpointListed,
} from '@neodb/domain';
import { liveItems, toSnapshot, type BatchFailure, type BatchReply, type BatchRequest, type BatchReviewItem, type Snapshot } from '@neodb/model-doc';
import { checkpointRestoreRequestKey } from '@neodb/rules';
import { fail, type AppError } from '../common/errors.js';
import { collabFailureError } from '../model-imports/collab-apply.client.js';

/** collab 묶음 종류(406kc가 @neodb/model-doc BATCH_KINDS에 더한다 — 그 전에는 이 이름으로 보내고 형은 단언) */
export const CHECKPOINT_RESTORE_BATCH_KIND = 'checkpoint_restore';

/** 시점 종류 문구 — 목업 assets/app.js 2197줄 CP_KIND(daily → daily_first ‘하루 첫 저장’) */
export const CHECKPOINT_KIND_LABEL: Readonly<Record<ModelCheckpointListed | 'confirmed', string>> = {
  before_import: '가져오기 직전', before_bulk: '일괄 적용 직전', before_restore: '되돌리기 직전', daily_first: '하루 첫 저장', manual: '이름 붙인 시점', confirmed: '확정본',
};

/** 되돌리기 직전 시점 이름(before_restore label) — 지시서 406kb 할 일 5 */
export const RESTORE_LABEL: Readonly<Record<CheckpointRestoreBody['mode'], string>> = { pick: '작업본 되돌리기 전', all: '작업본 전체 되돌리기 전' };

/** 목록 쪽 크기 — 기본 50 · 최대 100(조각 Limit) */
export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 100;

export type ListCursor = { seq: number; kind: ModelCheckpointListed };
export interface ListQuery { cursor: ListCursor | null; limit: number }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** 목록 쿼리 — cursor = 앞 페이지 nextCursor(`<seq>-<kind>` — 목록 종류만, confirmed · 틀린 꼴 = 400 VALIDATION_MALFORMED) · limit 1 ~ 100 정수(그 밖 400 VALIDATION_FORMAT) */
export function parseListQuery(raw: unknown): ListQuery {
  const q = isObj(raw) ? raw : {};
  let cursor: ListCursor | null = null;
  if (q.cursor !== undefined && q.cursor !== '') {
    const r = typeof q.cursor === 'string' ? parseCheckpointId(q.cursor) : null;
    if (!r || r.kind !== 'checkpoint') throw fail('VALIDATION_MALFORMED', undefined, { field: 'cursor' });
    cursor = { seq: r.seq, kind: r.cpKind };
  }
  let limit = LIST_LIMIT_DEFAULT;
  if (q.limit !== undefined && q.limit !== '') {
    const s = String(q.limit);
    const n = /^\d{1,4}$/.test(s) ? Number(s) : NaN;
    if (!Number.isInteger(n) || n < 1 || n > LIST_LIMIT_MAX) throw fail('VALIDATION_FORMAT', { label: '쪽 크기' }, { field: 'limit' });
    limit = n;
  }
  return { cursor, limit };
}

/** 경로 cpId — 없는 종류(periodic · submit) · 틀린 꼴 = 404(조각: 형식 틀림도 404) */
export function parseCpId(raw: string): CheckpointRef {
  const r = parseCheckpointId(raw);
  if (!r) throw fail('NOT_FOUND');
  return r;
}

/** 되돌리기 본문 → 검사된 본문(domain checkCheckpointRestoreBody 그대로 — 400 코드 · field) */
export function parseRestoreBody(raw: unknown): CheckpointRestoreBody {
  const c = checkCheckpointRestoreBody(raw);
  if (c.ok) return c.body;
  if (c.code === 'VALIDATION_MALFORMED') throw fail('VALIDATION_MALFORMED');
  if (c.code === 'VALIDATION_REQUIRED_SELECT') throw fail('VALIDATION_REQUIRED_SELECT', { label: '되돌릴 항목' }, { field: c.field });
  const label = { mode: '되돌리기 방식', keys: `되돌릴 항목(최대 ${CHECKPOINT_RESTORE_MAX_KEYS}개)`, baseSeq: '비교한 저장 순번' }[c.field];
  throw fail('VALIDATION_FORMAT', { label }, { field: c.field });
}

/** 시점 요약 수(지운 항목 제외 — liveItems 기준). 406kc @neodb/model-doc checkpointStats가 오면 그것으로 바꾼다 */
export function statsOfSnapshot(s: Pick<Snapshot, 'entities' | 'relations'>): CheckpointStats {
  return { entities: s.entities.length, attrs: s.entities.reduce((n, e) => n + e.attrs.length, 0), relations: s.relations.length };
}

/** 체크포인트 state(Yjs 갱신 바이트) → 문서. 부르는 쪽이 destroy */
export function docOfState(state: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
}

/** 체크포인트 state → toSnapshot(지운 항목 없음) */
export function snapshotOfState(state: Uint8Array): Snapshot {
  const doc = docOfState(state);
  try {
    return toSnapshot(doc);
  } finally {
    doc.destroy();
  }
}

/** 옛 행(stats null)만 state를 풀어 센다 — 쓰지 않는다(F-577: 조각 설명은 null 그대로라 했지만 지시서 할 일 2대로 계산) */
export function statsOfState(state: Uint8Array): CheckpointStats {
  const doc = docOfState(state);
  try {
    return statsOfSnapshot(liveItems(doc));
  } finally {
    doc.destroy();
  }
}

/** 저장된 stats(jsonb) 모양 검사 — 틀린 꼴이면 null(그 행은 state로 다시 센다) */
export function storedStats(v: unknown): CheckpointStats | null {
  if (!isObj(v)) return null;
  const ok = (x: unknown) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
  return ok(v.entities) && ok(v.attrs) && ok(v.relations) ? { entities: v.entities as number, attrs: v.attrs as number, relations: v.relations as number } : null;
}

/** 확정본 body(model.snapshots.body = toSnapshot 그대로)의 요약 수 — 모양이 틀리면 null */
export function statsOfBody(body: unknown): CheckpointStats | null {
  if (!isObj(body) || !Array.isArray(body.entities) || !Array.isArray(body.relations)) return null;
  const ents = body.entities as Array<{ attrs?: unknown }>;
  return { entities: ents.length, attrs: ents.reduce((n, e) => n + (Array.isArray(e?.attrs) ? e.attrs.length : 0), 0), relations: body.relations.length };
}

/** 한국 시간 `YYYY-MM-DD HH:mm`(감사 문구용 — Asia/Seoul 고정 오프셋 UTC+9) */
export function kstMinute(d: Date): string {
  return new Date(d.getTime() + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' ');
}

/** 감사 why — ‘<시점 종류 문구> <시각> 시점으로’(confirmed = ‘v<n> 확정본 <시각> 시점으로’) */
export function restoreWhy(src: CheckpointRestoreSource, at: Date): string {
  const what = src.kind === 'confirmed' ? `v${src.baseVer} ${CHECKPOINT_KIND_LABEL.confirmed}` : CHECKPOINT_KIND_LABEL[src.cpKind];
  return `${what} ${kstMinute(at)} 시점으로`;
}

/**
 * 되돌리기 요청 지문(TP2406kb-01) — 시점 id(정규형) · 검사된 본문(mode · keys · baseSeq)의 SHA-256 16진 64자. keys는 중복 제거 + 정렬(순서 · 중복만 다른 재시도 = 같은 요청 — R1-01).
 * 묶음 감사 after.fp에 함께 커밋되고, 공용 멱등 기록 없이 같은 요청 키 묶음을 찾았을 때 같은 요청인지 대조한다(다르면 409 CONFLICT_DUPLICATE).
 */
export function restoreFingerprint(ref: CheckpointRef, body: CheckpointRestoreBody): string {
  const cp = ref.kind === 'confirmed' ? 'confirmed' : `${ref.seq}-${ref.cpKind}`;
  return createHash('sha256').update(JSON.stringify({ cp, mode: body.mode, keys: body.mode === 'all' ? [] : [...new Set(body.keys)].sort(), baseSeq: body.baseSeq })).digest('hex');
}

/** 같은 Idempotency-Key로 다른 요청(공용 인터셉터와 같은 오류 모양 — 조각 IdempotencyKeyConflict) */
export const keyReused = () => fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });

export interface RestoreRequestInput {
  areaId: string; areaName: string; ver: number; sysCode: string;
  actor: { id: string; name: string; sessRev: number };
  origin: { ip: string | null; ua: string | null; requestId: string | null };
  idempotencyKey: string; body: CheckpointRestoreBody; source: CheckpointRestoreSource; cpId: string; at: Date; fingerprint: string;
}

/**
 * collab 묶음 요청(403b 내부 RPC — 종류 checkpoint_restore). requestKey = rules checkpointRestoreRequestKey(같은 사람 · 같은 Idempotency-Key만 같은 묶음),
 * expect = 가져오기 묶음 없음(null), 감사 문구는 api가 완성(collab은 결과 칸만 더해 같은 트랜잭션에 쓴다).
 */
export function buildRestoreRequest(i: RestoreRequestInput): BatchRequest<CheckpointRestorePayload> {
  const payload: CheckpointRestorePayload = { source: i.source, mode: i.body.mode, keys: i.body.mode === 'all' ? [] : i.body.keys, label: RESTORE_LABEL[i.body.mode] };
  return {
    // 406kc 전에는 model-doc BatchKind에 checkpoint_restore가 없다 — 병합 뒤 단언을 지운다
    kind: CHECKPOINT_RESTORE_BATCH_KIND as BatchRequest['kind'],
    requestKey: checkpointRestoreRequestKey(i.areaId, i.ver, i.actor.id, i.idempotencyKey),
    baseSeq: i.body.baseSeq,
    expect: { importBatchId: null, importBatchRev: null },
    actor: i.actor,
    origin: i.origin,
    audit: {
      act: checkpointAuditAct(i.body.mode), kind: 'work', target: `${i.areaName} v${i.ver}`, why: restoreWhy(i.source, i.at), sysCode: i.sysCode,
      after: { cpId: i.cpId, mode: i.body.mode, keys: payload.keys.length, baseSeq: i.body.baseSeq, fp: i.fingerprint },
    },
    payload,
  };
}

/** 성공 응답 — collab 답(BatchReply — 406kc가 applied를 더하면 그 값, 없으면 DB에서 센 값) */
export function restoreResultOf(r: Pick<BatchReply, 'changeBatchId' | 'seqFrom' | 'seqTo' | 'replayed'> & { applied?: unknown }, counted: number): CheckpointRestoreResult {
  const applied = typeof r.applied === 'number' && Number.isSafeInteger(r.applied) && r.applied >= 0 ? r.applied : counted;
  return { changeBatchId: r.changeBatchId, seqFrom: r.seqFrom, seqTo: r.seqTo, applied, replayed: r.replayed };
}

/** 409 RESTORE_PLAN_CHANGED detail.review — collab review 그대로(id · kind · why) */
export function reviewOf(items: readonly BatchReviewItem[]): Array<{ id: string; kind: string; why: string }> {
  return items.map((r) => ({ id: r.id, kind: r.kind, why: r.why }));
}

/**
 * collab 실패 → api 오류. plan_changed만 RESTORE_PLAN_CHANGED(detail { review, seq } — seq = 서버가 본 지금 순번),
 * 나머지는 기존 collabFailureError 그대로(가져오기 대응은 바꾸지 않는다).
 */
export function restoreFailureError(status: number, f: BatchFailure | null, seq: number): AppError {
  if (status === 409 && f?.code === 'plan_changed') return fail('RESTORE_PLAN_CHANGED', undefined, { detail: { review: reviewOf(f.review ?? []), seq } });
  return collabFailureError(status, f, '되돌리');
}

/** 목록 응답 행 */
export interface CheckpointRow { seq: number; kind: ModelCheckpointListed; label: string | null; by: string | null; byName: string | null; at: Date; stats: CheckpointStats | null }

export function itemOf(r: CheckpointRow) {
  return { id: `${r.seq}-${r.kind}`, seq: r.seq, kind: r.kind, label: r.label, by: r.by, byName: r.byName, at: r.at.toISOString(), stats: r.stats };
}

/** 목록 종류(MODEL_CHECKPOINT_LISTED) — SQL in 목록 */
export const LISTED_KINDS: readonly string[] = MODEL_CHECKPOINT_LISTED;
export { CHECKPOINT_CONFIRMED_ID };
