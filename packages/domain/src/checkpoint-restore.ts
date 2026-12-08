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

/** 200 응답 — replayed = 같은 Idempotency-Key 재요청이라 앞 결과를 다시 돌려줌(request_key 근거) */
export type CheckpointRestoreResult = { changeBatchId: string; seqFrom: number; seqTo: number; applied: number; replayed: boolean };

/** RESTORE_PLAN_CHANGED(409) detail — review = 다시 비교해 보여 줄 항목, seq = 서버가 본 지금 순번(새 baseSeq) */
export type RestorePlanChangedDetail = { review: Array<{ id: string; kind: string; why: string }>; seq: number };

/** 감사 act(apps/api audit kinds에 406kb가 더한다 — 대상 종류 model). 전체는 BH-522 문구 그대로 */
export const CHECKPOINT_AUDIT_ACTS = { pick: '작업본 되돌리기', all: '작업본 전체 되돌리기' } as const satisfies Record<CheckpointRestoreMode, string>;

export function checkpointAuditAct(mode: CheckpointRestoreMode): string {
  return CHECKPOINT_AUDIT_ACTS[mode];
}
