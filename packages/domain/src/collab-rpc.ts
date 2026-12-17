import type { ErrorCode } from './errors.js';
import { INT4_MAX, isIdempotencyKey } from './idempotency.js';
import {
  MODEL_FREEZE_REFUSALS, MODEL_UNFREEZE_REASONS, isIsoTime, isSnapshotHash,
  type ModelFreezeRefusal, type ModelFreezeReply, type ModelFreezeRequest, type ModelUnfreezeReason, type ModelUnfreezeRequest,
} from './model-snapshot.js';

/**
 * collab 내부 RPC 전송 계약(T-P2-602a — 602 API 쪽 호출 · 403b collab 쪽 서버가 같이 쓴다). 공개 OpenAPI가 아니다.
 * 기준: infra 03 98줄(api → collab 4321 내부 RPC · 공유 비밀 · 컨테이너 네트워크만, 바깥에 열지 않음) · 211 · 360줄(비밀값 파일 마운트 /run/secrets · 교체) ·
 * ops 04 40줄(X-Request-Id를 collab RPC에 실음) · 백엔드 01 §13.1(확정 신청 = 고정 → 검증 → 커밋) · D-040.
 * 요청 · 응답 형은 model-snapshot.ts(ModelFreezeRequest · ModelFreezeReply · ModelUnfreezeRequest)와 아래 ModelUnfreezeReply.
 *
 * 전송: HTTP/1.1 POST, 본문 JSON(UTF-8, Content-Type application/json), 응답도 JSON.
 * 인증: 요청마다 COLLAB_RPC_SECRET_HEADER에 공유 비밀(파일 COLLAB_RPC_SECRET_FILE의 내용, 앞뒤 공백 · 줄바꿈 제거). collab은 **상수 시간 비교**
 *   (Node crypto.timingSafeEqual — 길이가 달라도 같은 시간이 걸리게 양쪽을 같은 길이의 해시(sha256)로 바꾼 뒤 비교)로 확인하고, 틀리면 401(본문 없음 · 이유를 알리지 않음).
 *   비밀 교체(infra 360줄): collab은 파일을 요청마다(또는 짧은 주기로) 다시 읽고, 교체 중에는 옛 값 · 새 값을 함께 받는다(COLLAB_RPC_SECRET_FILE에 두 줄 — 첫 줄 새 값).
 * 추적: API는 받은 요청의 X-Request-Id를 그대로 싣고, collab은 로그 · 감사에 같은 id를 남긴다.
 * 접두사: /internal/v1 — 403b(collab 묶음 적용 끝점)도 같은 RPC 서버 · 같은 접두사 · 같은 비밀 · 같은 상태 대응을 쓴다.
 */

export const COLLAB_RPC_PORT_DEFAULT = 4321;
/** collab 쪽 수신 포트 환경 변수(기본 4321) */
export const COLLAB_RPC_PORT_ENV = 'COLLAB_RPC_PORT';
/** API 쪽 collab 주소 환경 변수 — 기본은 컨테이너 네트워크 이름 */
export const COLLAB_RPC_URL_ENV = 'COLLAB_RPC_URL';
export const COLLAB_RPC_URL_DEFAULT = `http://collab:${COLLAB_RPC_PORT_DEFAULT}`;

/** 공용 경로 접두사(403b 묶음 적용 등 다른 내부 끝점도 이 아래에 둔다) */
export const COLLAB_RPC_PREFIX = '/internal/v1';
export const COLLAB_RPC_PATHS = {
  freeze: `${COLLAB_RPC_PREFIX}/freeze`,
  unfreeze: `${COLLAB_RPC_PREFIX}/unfreeze`,
} as const;
export type CollabRpcOp = keyof typeof COLLAB_RPC_PATHS;
/**
 * F-499: 묶음 적용 끝점(403b — 영역 · 버전마다). 경로에 값이 들어가 COLLAB_RPC_PATHS(고정 경로 · CollabRpcOp별 시간 제한) 밖에 둔다.
 * @neodb/model-doc batchPath(COLLAB_RPC_PREFIX, …) · parseBatchPath와 같은 꼴(영역 id 소문자) — 같음은 model-doc 시험이 본다.
 */
export const COLLAB_RPC_BATCHES_PATH = `${COLLAB_RPC_PREFIX}/areas/:areaId/versions/:ver/batches` as const;
export const collabBatchesPath = (areaId: string, ver: number): string => `${COLLAB_RPC_PREFIX}/areas/${areaId.toLowerCase()}/versions/${ver}/batches`;

/** 공유 비밀 헤더 */
export const COLLAB_RPC_SECRET_HEADER = 'X-NeoDB-Rpc-Secret';
/** 비밀 파일 경로 환경 변수 · 기본 경로(docker secret 마운트 — infra 211줄) */
export const COLLAB_RPC_SECRET_FILE_ENV = 'COLLAB_RPC_SECRET_FILE';
export const COLLAB_RPC_SECRET_FILE_DEFAULT = '/run/secrets/collab_rpc';
/** 요청 id 헤더(ops 04 40줄) */
export const COLLAB_RPC_REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * 호출 시간 제한(ms) — freeze는 대기 중 갱신을 내구 저장하고 해시를 계산하므로 길게. 넘으면 API는 호출을 끊고 503 SERVER_UNAVAILABLE.
 * freeze가 시간 초과로 끊겼으면 collab에서는 고정이 됐을 수 있다: API는 같은 key로 unfreeze(reason cancelled)를 한 번 보내고, 그것도 실패하면
 * 고정 만료(D-040 ③ — MODEL_FREEZE_TTL_SEC)가 푼다. 같은 Idempotency-Key 재시도는 같은 key라 같은 고정을 돌려받는다(멱등).
 */
export const COLLAB_RPC_TIMEOUT_MS = { freeze: 10_000, unfreeze: 5_000 } as const;
/** 요청 본문 상한(바이트) — 넘으면 collab 413 */
export const COLLAB_RPC_BODY_MAX_BYTES = 16 * 1024;

/**
 * HTTP 상태 대응(collab 응답):
 * 200 = 처리함 — 본문이 ModelFreezeReply · ModelUnfreezeReply(거부도 200 { ok: false, reason }) ·
 * 400 = 본문 형식 오류(JSON 아님 · 칸 틀림 — parse* 결과 null) · 401 = 비밀 틀림 · 없음 · 404 = 모르는 경로 · 405 = POST 아님 ·
 * 413 = 본문 상한 넘음 · 500 = collab 내부 오류 · 503 = collab 시작 중 · 종료 중.
 */
export const COLLAB_RPC_HTTP = {
  ok: 200,
  badRequest: 400,
  unauthorized: 401,
  notFound: 404,
  methodNotAllowed: 405,
  payloadTooLarge: 413,
  internal: 500,
  unavailable: 503,
} as const;

/** unfreeze 거부 사유 — not_frozen 고정 아님(이미 풀림 · 만료) · key_mismatch 다른 신청의 고정 · not_found 버전 없음 */
export const MODEL_UNFREEZE_REFUSALS = ['not_frozen', 'key_mismatch', 'not_found'] as const;
export type ModelUnfreezeRefusal = (typeof MODEL_UNFREEZE_REFUSALS)[number];
/** unfreeze 응답 — 풀었으면 고정했던 순번 · 푼 시각(ISO) */
export type ModelUnfreezeReply = { ok: true; seq: number; at: string } | { ok: false; reason: ModelUnfreezeRefusal };

/**
 * API 쪽 호출 결과 → API 오류 코드. 시간 초과 · 연결 실패 · 200이 아닌 상태 · 모양이 틀린 응답은 모두 503(사용자가 다시 시도할 수 있는 장애 — 401은 설정 오류라
 * API 로그에 따로 남긴다). 거부 사유: frozen_other_key · key_mismatch → 409 CONFLICT_FROZEN, not_edit · not_frozen → 409 CONFLICT_STATE, not_found → 404.
 */
export type CollabRpcOutcome =
  | { kind: 'timeout' }
  | { kind: 'network' }
  | { kind: 'http'; status: number }
  | { kind: 'malformed' }
  | { kind: 'refused'; reason: ModelFreezeRefusal | ModelUnfreezeRefusal };

const REFUSAL_ERROR: Readonly<Record<ModelFreezeRefusal | ModelUnfreezeRefusal, ErrorCode>> = {
  frozen_other_key: 'CONFLICT_FROZEN',
  key_mismatch: 'CONFLICT_FROZEN',
  not_edit: 'CONFLICT_STATE',
  not_frozen: 'CONFLICT_STATE',
  not_found: 'NOT_FOUND',
};

export function collabRpcErrorOf(o: CollabRpcOutcome): ErrorCode {
  return o.kind === 'refused' ? REFUSAL_ERROR[o.reason] : 'SERVER_UNAVAILABLE';
}

/* ---------- 형 검사(받는 쪽 — 틀리면 null) ---------- */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 실행자(by — 사용자 id) 상한. 멱등 키는 공용 규칙 isIdempotencyKey(1 ~ 128자 — F-484) */
const BY_MAX = 200;
type O = Record<string, unknown>;
const obj = (v: unknown): O | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : null);
/** 버전 — int4 칸(model_versions.ver) 범위 1 ~ 2147483647 */
const posInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= INT4_MAX;
/** 응답 순번 — bigint 칸이지만 JS 수로 받으므로 안전 정수까지만 */
const seqOk = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const inList = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

export function parseModelFreezeRequest(v: unknown): ModelFreezeRequest | null {
  const o = obj(v);
  if (!o || typeof o.areaId !== 'string' || !UUID_RE.test(o.areaId) || !posInt(o.ver) || !isIdempotencyKey(o.key) || !str(o.by, BY_MAX)) return null;
  return { areaId: o.areaId, ver: o.ver, key: o.key, by: o.by };
}

export function parseModelUnfreezeRequest(v: unknown): ModelUnfreezeRequest | null {
  const o = obj(v);
  if (!o || typeof o.areaId !== 'string' || !UUID_RE.test(o.areaId) || !posInt(o.ver) || !isIdempotencyKey(o.key) || !inList<ModelUnfreezeReason>(MODEL_UNFREEZE_REASONS, o.reason)) return null;
  return { areaId: o.areaId, ver: o.ver, key: o.key, reason: o.reason };
}

export function parseModelFreezeReply(v: unknown): ModelFreezeReply | null {
  const o = obj(v);
  if (!o) return null;
  if (o.ok === true) {
    if (!seqOk(o.seq) || typeof o.at !== 'string' || !isIsoTime(o.at) || typeof o.hash !== 'string' || !isSnapshotHash(o.hash)) return null;
    return { ok: true, seq: o.seq, at: o.at, hash: o.hash };
  }
  if (o.ok === false && inList<ModelFreezeRefusal>(MODEL_FREEZE_REFUSALS, o.reason)) return { ok: false, reason: o.reason };
  return null;
}

export function parseModelUnfreezeReply(v: unknown): ModelUnfreezeReply | null {
  const o = obj(v);
  if (!o) return null;
  if (o.ok === true) {
    if (!seqOk(o.seq) || typeof o.at !== 'string' || !isIsoTime(o.at)) return null;
    return { ok: true, seq: o.seq, at: o.at };
  }
  if (o.ok === false && inList<ModelUnfreezeRefusal>(MODEL_UNFREEZE_REFUSALS, o.reason)) return { ok: false, reason: o.reason };
  return null;
}
