/**
 * T-P2-406k 작업본 시점 목록 · 시점 조회 · 시점으로 되돌리기 계약(설계 §13.1 293 ~ 316줄 · D-051 406r ① · D-053).
 * 판정(시점 비교 · 종속 규칙) · 적용은 406kc(model-doc · collab), API는 406kb. 여기에는 값 목록 · 형 · id 형식만 둔다.
 * 묶음 요청 키(change_batches.request_key)는 sha256이 필요해 @neodb/rules checkpointRestoreRequestKey에 있다(domain은 rules를 import하지 못한다 — 의존 방향 rules → domain).
 */
import { MODEL_CHECKPOINT_LISTED, type ModelCheckpointListed } from './model-store.js';

/** 마지막 확정본 시점 id — 그 버전 base_ver 행의 snapshot_id(model.snapshots.body). base_ver가 없으면 목록에 없다 */
export const CHECKPOINT_CONFIRMED_ID = 'confirmed';

/** 시점 id = `<seq>-<kind>`(DB PK (area_id, ver, seq, kind)를 그대로 담음 — 목록 종류만). seq는 앞 0 없는 0 이상 정수 */
export function checkpointIdOf(seq: number, kind: ModelCheckpointListed): string {
  if (!Number.isSafeInteger(seq) || seq < 0) throw new Error(`시점 순번은 0 이상 정수입니다: ${seq}`);
  if (!(MODEL_CHECKPOINT_LISTED as readonly string[]).includes(kind)) throw new Error(`목록에 보이는 시점 종류가 아닙니다: ${kind}`);
  return `${seq}-${kind}`;
}

export type CheckpointRef = { kind: 'checkpoint'; seq: number; cpKind: ModelCheckpointListed } | { kind: 'confirmed' };

const CP_ID_RE = /^(0|[1-9][0-9]{0,15})-([a-z_]+)$/;

/** 시점 id 풀기 — periodic · submit(목록에 안 보이는 종류) · 형식 틀림 · 안전 정수 넘음 = null(API는 404) */
export function parseCheckpointId(s: string): CheckpointRef | null {
  if (s === CHECKPOINT_CONFIRMED_ID) return { kind: 'confirmed' };
  const m = CP_ID_RE.exec(s);
  if (!m) return null;
  const seq = Number(m[1]);
  const cpKind = m[2]!;
  if (!Number.isSafeInteger(seq) || !(MODEL_CHECKPOINT_LISTED as readonly string[]).includes(cpKind)) return null;
  return { kind: 'checkpoint', seq, cpKind: cpKind as ModelCheckpointListed };
}

/** 시점 요약 수(ydoc_checkpoints.stats — 지운 항목 제외, liveItems 기준). collab이 체크포인트를 쓸 때 채우고 그 전 행은 null */
export type CheckpointStats = { entities: number; attrs: number; relations: number };

/** 되돌리기 방식 — pick(선택 되돌리기 — 기본) · all(전체 되돌리기 — 두 번 확인 + 접속자 알림, §13.1 311줄) */
export const CHECKPOINT_RESTORE_MODES = ['pick', 'all'] as const;
export type CheckpointRestoreMode = (typeof CHECKPOINT_RESTORE_MODES)[number];

/** 한 번에 되돌릴 항목 키 최대 개수(406kc 비교 행 키) — 큰 영역(엔터티 수천 · 속성 수만)도 한 요청에 담는다 */
export const CHECKPOINT_RESTORE_MAX_KEYS = 20000;

/**
 * POST …/checkpoints/{cpId}/restore 본문. keys = 406kc 비교 행 키(형식은 406kc가 정한다 — 계약은 문자열 목록만),
 * baseSeq = 비교할 때 본 작업본 순번(그 뒤 다른 사람이 바꾼 항목이 겹치면 409 RESTORE_PLAN_CHANGED — 동료 편집 보호 §13.1 316줄)
 */
export type CheckpointRestoreBody = { mode: CheckpointRestoreMode; keys: string[]; baseSeq: number };

/** 되돌릴 시점 — collab은 이 식별자로 상태를 DB에서 직접 읽는다(본문에 스냅샷을 싣지 않음) */
export type CheckpointRestoreSource =
  | { kind: 'checkpoint'; seq: number; cpKind: ModelCheckpointListed }
  | { kind: 'confirmed'; baseVer: number; snapshotId: string };

/** collab 묶음(403b 내부 RPC) 종류 checkpoint_restore의 payload — 406kc가 model-doc BatchRequest payload로 import. label = 감사 · 알림 문구용 시점 이름 */
export type CheckpointRestorePayload = { source: CheckpointRestoreSource; mode: CheckpointRestoreMode; keys: string[]; label: string };

/**
 * 200 응답(TP2406k-03). replayed = 이번 요청이 새로 쓰지 않고 change_batches.request_key로 **이미 커밋된 묶음을 DB에서 찾아** 돌려줌
 * (collab 묶음 RPC 결과 불명 · 재시도 뒤 복구 — request_key = checkpointRestoreRequestKey(같은 사람 · 같은 Idempotency-Key)).
 * 같은 Idempotency-Key 재요청을 공용 멱등 인터셉터(0006)가 처리하면 첫 응답 본문 그대로라 replayed도 첫 값과 같다(보통 false).
 */
export type CheckpointRestoreResult = { changeBatchId: string; seqFrom: number; seqTo: number; applied: number; replayed: boolean };

/** RESTORE_PLAN_CHANGED(409) detail — review = 다시 비교해 보여 줄 항목, seq = 서버가 본 지금 순번(새 baseSeq) */
export type RestorePlanChangedDetail = { review: Array<{ id: string; kind: string; why: string }>; seq: number };

/** 감사 act(apps/api audit kinds에 406kb가 더한다 — 대상 종류 model). 전체는 BH-522 문구 그대로 */
export const CHECKPOINT_AUDIT_ACTS = { pick: '작업본 되돌리기', all: '작업본 전체 되돌리기' } as const satisfies Record<CheckpointRestoreMode, string>;

export function checkpointAuditAct(mode: CheckpointRestoreMode): string {
  return CHECKPOINT_AUDIT_ACTS[mode];
}

/** 비교 행 키 하나의 최대 길이(조각 CheckpointRestoreBody.keys.items.maxLength와 같음) */
export const CHECKPOINT_RESTORE_KEY_MAX = 200;

export type CheckpointRestoreBodyCheck =
  | { ok: true; body: CheckpointRestoreBody }
  | { ok: false; code: 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_FORMAT'; field: 'mode' | 'keys' | 'baseSeq' }
  | { ok: false; code: 'VALIDATION_MALFORMED' };

/**
 * 되돌리기 본문 검사(TP2406k-01 — 지시서 406kb 할 일 5). 하한은 모드별: all = keys를 무시하고 빈 목록 허용(결과 body.keys = []),
 * pick = 빈 keys면 400 VALIDATION_REQUIRED_SELECT(‘되돌릴 항목을 고르세요’). 두 모드 모두 상한 CHECKPOINT_RESTORE_MAX_KEYS · 키 1 ~ 200자 · baseSeq 0 이상 정수.
 * 조각 스키마는 모드별 하한을 나타내지 않으므로(minItems 0) 서버는 이 함수로 판정한다.
 */
export function checkCheckpointRestoreBody(v: unknown): CheckpointRestoreBodyCheck {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, code: 'VALIDATION_MALFORMED' };
  const o = v as Record<string, unknown>;
  if (!(CHECKPOINT_RESTORE_MODES as readonly unknown[]).includes(o.mode)) return { ok: false, code: 'VALIDATION_FORMAT', field: 'mode' };
  const mode = o.mode as CheckpointRestoreMode;
  const keys = o.keys;
  if (!Array.isArray(keys) || keys.length > CHECKPOINT_RESTORE_MAX_KEYS
    || !keys.every((k) => typeof k === 'string' && k.length >= 1 && k.length <= CHECKPOINT_RESTORE_KEY_MAX)) {
    return { ok: false, code: 'VALIDATION_FORMAT', field: 'keys' };
  }
  if (typeof o.baseSeq !== 'number' || !Number.isSafeInteger(o.baseSeq) || o.baseSeq < 0) return { ok: false, code: 'VALIDATION_FORMAT', field: 'baseSeq' };
  if (mode === 'pick' && keys.length === 0) return { ok: false, code: 'VALIDATION_REQUIRED_SELECT', field: 'keys' };
  return { ok: true, body: { mode, keys: mode === 'all' ? [] : (keys as string[]), baseSeq: o.baseSeq } };
}

/**
 * 변경자 조회(item_changes seq > fromSeq) 시작 순번(TP2406k-02 — 지시서 406kb 할 일 4). confirmed = 0:
 * 확정본 사본의 seq는 **이전 버전**의 순번이라 지금 버전 순번과 비교할 수 없다(예: v2 확정 seq 400, v3 작업본 1 ~ 20 → 400을 쓰면 v3 변경자를 모두 놓친다).
 */
export function checkpointChangesFromSeq(ref: CheckpointRef): number {
  return ref.kind === 'confirmed' ? 0 : ref.seq;
}
