/**
 * 확정 신청 고정 · 스냅샷 · 버전 상태 알림 계약(T-P2-601 — D-040 · 설계 §13.1 확정 신청 = 고정 → 검증 → 커밋 · §13.2 열람 범위 · §13.5 · 02-flows §5.5 · §5.7 PN-38).
 * 이어받는 작업: 602(API 고정 → 검증 → 커밋) · 603(PN-38 화면) · 403b(collab 고정 RPC · NOTIFY · 만료 해제) · 702(exports).
 *
 * 저장(마이그레이션 0009):
 *  - model.model_versions 고정 칸 frozen_seq · frozen_hash · frozen_at · frozen_by · freeze_key · freeze_expires_at — 여섯 칸이 모두 비거나 모두 찬다,
 *    고정은 edit에서만. review · confirmed는 고정 칸이 비고 snapshot_id(제출 · 확정본)가 반드시 있다, edit는 snapshot_id가 없다.
 *  - model.snapshots(불변 — UPDATE · DELETE 트리거로 막음) · appr.documents.snapshot_id · snapshot_hash(model 문서만 필수) · outputs.exports.
 */
import { MODEL_VERSION_STATES, type ModelVersionState } from './catalog.js';

/* ---------- 스냅샷 해시 표기 ---------- */

/** DB 저장 꼴 — sha256 소문자 16진수 64자(@neodb/rules snapshotHash 결과) */
export const SNAPSHOT_HASH_RE = /^[0-9a-f]{64}$/;
/** 화면 · API 꼴 — 목업 snapHash(`'sha256:' + 64 hex`) */
export const SNAP_HASH_LABEL_PREFIX = 'sha256:';
export const SNAP_HASH_LABEL_RE = /^sha256:[0-9a-f]{64}$/;

export const isSnapshotHash = (s: string): boolean => SNAPSHOT_HASH_RE.test(s);

/** 64자 → `sha256:…`(API 응답 · 파일 머리 주석 · 감사) */
export function snapHashLabel(hex: string): string {
  if (!isSnapshotHash(hex)) throw new Error('스냅샷 해시는 소문자 16진수 64자입니다');
  return `${SNAP_HASH_LABEL_PREFIX}${hex}`;
}

/** `sha256:…` 또는 64자 → 64자(DB 비교 · 저장). 형식이 틀리면 오류 — API는 400 VALIDATION_FORMAT으로 바꾼다 */
export function snapHashHex(s: string): string {
  const hex = s.startsWith(SNAP_HASH_LABEL_PREFIX) ? s.slice(SNAP_HASH_LABEL_PREFIX.length) : s;
  if (!isSnapshotHash(hex)) throw new Error('스냅샷 해시는 sha256: 뒤 소문자 16진수 64자입니다');
  return hex;
}

/* ---------- 고정(freeze) — D-040 ① ③ ---------- */

/** 고정 만료 기본값(초) — D-040 ③ freeze_expires_at = frozen_at + 10분. 설정 MODEL_FREEZE_TTL_SEC로 바꾼다 */
export const MODEL_FREEZE_TTL_SEC_DEFAULT = 600;
export const MODEL_FREEZE_TTL_SEC_MIN = 60;
export const MODEL_FREEZE_TTL_SEC_MAX = 3600;
/** collab 만료 해제 주기(초) — 시작 때 한 번 + 이 주기 */
export const MODEL_FREEZE_SWEEP_SEC = 60;

/** 설정 문자열 → 고정 만료(초). 정수 60 ~ 3600만 받고, 비었거나 틀리면 기본값 */
export function modelFreezeTtlSec(raw: string | undefined): number {
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return MODEL_FREEZE_TTL_SEC_DEFAULT;
  const n = Number(raw.trim());
  return n >= MODEL_FREEZE_TTL_SEC_MIN && n <= MODEL_FREEZE_TTL_SEC_MAX ? n : MODEL_FREEZE_TTL_SEC_DEFAULT;
}

export function freezeExpiresAt(frozenAt: Date, ttlSec: number = MODEL_FREEZE_TTL_SEC_DEFAULT): Date {
  return new Date(frozenAt.getTime() + ttlSec * 1000);
}

/** 고정 상태(파생 — 저장하지 않음): open 고정 없음 · frozen 고정 중 · expired 만료됨(collab이 칸을 비우고 감사 ‘고정 만료 해제’) */
export const MODEL_FREEZE_STATES = ['open', 'frozen', 'expired'] as const;
export type ModelFreezeState = (typeof MODEL_FREEZE_STATES)[number];

/** model.model_versions 고정 칸(이름은 drizzle 칸 이름과 같다) */
export interface ModelFreezeCols {
  frozenSeq: number | null;
  /** 정규화 제출본 해시 64자 */
  frozenHash: string | null;
  frozenAt: Date | string | null;
  frozenBy: string | null;
  /** 멱등 키(확정 신청 Idempotency-Key) — 같은 키 재요청은 같은 고정을 돌려준다 */
  freezeKey: string | null;
  freezeExpiresAt: Date | string | null;
}

export function freezeStateOf(c: ModelFreezeCols, now: Date): ModelFreezeState {
  if (c.frozenSeq === null || c.freezeExpiresAt === null) return 'open';
  return new Date(c.freezeExpiresAt).getTime() <= now.getTime() ? 'expired' : 'frozen';
}

/* ---------- collab 내부 RPC(공개 OpenAPI 아님 — 602 · 403b) ---------- */

/**
 * freeze — API → collab. collab은 그 (영역, 버전) 키의 **새 쓰기를 거부**하고 대기 중 갱신을 모두 내구 저장한 뒤
 * 고정 순번 · 시각 · 그 순번까지 문서의 정규화 제출본 해시를 돌려준다(§13.1 ①). 고정 칸 기록은 API 트랜잭션(D-040 ①).
 * 같은 key로 다시 부르면 같은 결과(멱등). 다른 key로 이미 고정 중이면 거부(→ API 409 CONFLICT_FROZEN), review면 거부(→ 409 CONFLICT_STATE).
 */
export interface ModelFreezeRequest { areaId: string; ver: number; key: string; by: string }
export interface ModelFreezeResult {
  seq: number;
  /** ISO 시각 */
  at: string;
  /** 정규화 제출본 해시 64자 */
  hash: string;
}
export const MODEL_FREEZE_REFUSALS = ['frozen_other_key', 'not_edit', 'not_found'] as const;
export type ModelFreezeRefusal = (typeof MODEL_FREEZE_REFUSALS)[number];
export type ModelFreezeReply = ({ ok: true } & ModelFreezeResult) | { ok: false; reason: ModelFreezeRefusal };

/** unfreeze — 검증 실패 · 커밋 실패 · 만료(collab 스스로) 때 고정을 풀고 편집 재개(§13.1 ③). 같은 key만 풀 수 있다(만료 해제 제외) */
export const MODEL_UNFREEZE_REASONS = ['check_failed', 'commit_failed', 'expired', 'cancelled'] as const;
export type ModelUnfreezeReason = (typeof MODEL_UNFREEZE_REASONS)[number];
export interface ModelUnfreezeRequest { areaId: string; ver: number; key: string; reason: ModelUnfreezeReason }

/* ---------- NOTIFY model_version_state ---------- */

/** pg NOTIFY 채널 — 고정 · 해제 · 만료 · review · edit(반려 · 회수) · confirmed를 collab에 알린다(403의 LISTEN 방식) */
export const MODEL_VERSION_STATE_CHANNEL = 'model_version_state';
export const MODEL_VERSION_STATE_EVENTS = ['frozen', 'unfrozen', 'expired', 'review', 'edit', 'confirmed'] as const;
export type ModelVersionStateEvent = (typeof MODEL_VERSION_STATE_EVENTS)[number];
/** PostgreSQL NOTIFY 내용 상한(바이트, 기본 설정) — 넘지 않게 큰 값은 넣지 않는다 */
export const NOTIFY_PAYLOAD_MAX_BYTES = 8000;

/**
 * 알림 내용 — 알림은 신호일 뿐, collab은 받으면 DB(model_versions)를 다시 읽어 판단한다(유실 · 순서 뒤바뀜 안전).
 * frozen: seq · hash = 고정 순번 · 해시, review: seq · hash = 스냅샷 순번 · 해시 + docId, edit: 반려 · 회수(docId), confirmed: 최종 승인(docId).
 */
export interface ModelVersionStateNotice {
  areaId: string;
  ver: number;
  event: ModelVersionStateEvent;
  /** 알림 뒤의 버전 상태 */
  state: ModelVersionState;
  seq: number | null;
  hash: string | null;
  docId: string | null;
  /** ISO 시각 */
  at: string;
}

/** ISO 8601 날짜-시각(UTC Z 또는 ±hh:mm)이고 실제로 있는 시각인지 */
const ISO_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/;
/** 형식 + 실제 있는 시각 — Date.parse가 보정하는 2월 30일 · 24시 같은 값은 거른다(적힌 칸을 UTC로 다시 만들어 같은지 비교, TP2601-10) */
export const isIsoTime = (s: string): boolean => {
  const m = ISO_TIME_RE.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  // Date.UTC는 연도 0 ~ 99를 1900년대로 바꾸므로 setUTCFullYear로 다시 만든다(F-450)
  const t = new Date(0);
  t.setUTCFullYear(y, mo - 1, d);
  t.setUTCHours(h, mi, se, 0);
  const sameFields = t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && t.getUTCHours() === h && t.getUTCMinutes() === mi && t.getUTCSeconds() === se;
  const offsetOk = m[9] === undefined || (Number(m[9]) <= 23 && Number(m[10]) <= 59);
  return sameFields && offsetOk && !Number.isNaN(Date.parse(s));
};

const utf8Len = (s: string): number => {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
};

export function encodeModelVersionStateNotice(n: ModelVersionStateNotice): string {
  const s = JSON.stringify({ areaId: n.areaId, ver: n.ver, event: n.event, state: n.state, seq: n.seq, hash: n.hash, docId: n.docId, at: n.at });
  if (utf8Len(s) >= NOTIFY_PAYLOAD_MAX_BYTES) throw new Error(`NOTIFY 내용이 ${NOTIFY_PAYLOAD_MAX_BYTES}바이트를 넘습니다`);
  return s;
}

/** 모양이 틀리면 null — 받는 쪽은 무시하고 DB를 다시 읽는다 */
export function decodeModelVersionStateNotice(payload: string): ModelVersionStateNotice | null {
  let v: unknown;
  try {
    v = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const nullable = (x: unknown, ok: (y: unknown) => boolean) => x === null || ok(x);
  const valid =
    typeof o.areaId === 'string' && o.areaId.length > 0 &&
    Number.isInteger(o.ver) && (o.ver as number) >= 1 &&
    (MODEL_VERSION_STATE_EVENTS as readonly unknown[]).includes(o.event) &&
    (MODEL_VERSION_STATES as readonly unknown[]).includes(o.state) &&
    nullable(o.seq, (y) => Number.isInteger(y) && (y as number) >= 0) &&
    nullable(o.hash, (y) => typeof y === 'string' && isSnapshotHash(y)) &&
    nullable(o.docId, (y) => typeof y === 'string') &&
    typeof o.at === 'string' && isIsoTime(o.at);
  if (!valid) return null;
  return {
    areaId: o.areaId as string, ver: o.ver as number, event: o.event as ModelVersionStateEvent, state: o.state as ModelVersionState,
    seq: o.seq as number | null, hash: o.hash as string | null, docId: o.docId as string | null, at: o.at as string,
  };
}

/* ---------- 모델 검증(확정 신청 재검사 — 422 VALIDATION_MODEL_CHECK detail) ---------- */

/** 목업 modelCheck item.grp — 표준 · 이름 · 구조 · 논리/물리 미동기화(syncPend — app.js 2065, 저장 규칙 2 · 4: 신청을 막고 저장은 막지 않음) */
export const MODEL_CHECK_GROUPS = ['std', 'name', 'struct', 'sync'] as const;
export type ModelCheckGroup = (typeof MODEL_CHECK_GROUPS)[number];
export const MODEL_CHECK_LEVELS = ['block', 'warn'] as const;
export type ModelCheckLevel = (typeof MODEL_CHECK_LEVELS)[number];

/** 목업 modelCheck item = { grp, code, lvl, e, en, a, ai, msg } — 막음(block) 0건이어야 확정 신청 */
export interface ModelCheckItem {
  grp: ModelCheckGroup;
  code: string;
  lvl: ModelCheckLevel;
  /** 엔터티 id · 이름 */
  e: string | null;
  en: string | null;
  /** 속성 id · 이름 */
  ai: string | null;
  a: string | null;
  msg: string;
  /** sync 항목: 미동기화 키(목업 d.key) */
  sync?: string;
  /** 관계 항목(fkMiss · fkType · mn): 관계 id(목업 rel = 관계 순번 — 서버는 안정 id, T-P2-602a) */
  rel?: string;
}
/**
 * 동기화 묶음의 기준 — phys = 마지막 [물리에 반영] 물리 모델과 비교함, none = 기준이 없어 sync 항목을 만들지 않음(model-doc에 물리 기준이 아직 없음 — 602a 조정자 결정 ②).
 */
export const MODEL_CHECK_SYNC_BASES = ['phys', 'none'] as const;
export type ModelCheckSyncBasis = (typeof MODEL_CHECK_SYNC_BASES)[number];
/**
 * 422 VALIDATION_MODEL_CHECK의 detail — rules.modelCheck 결과에서 block · warn · items. stdJudged = 표준 판정(std 묶음)을 했는가(false면 std 항목 0건 —
 * 호출자가 막을지 정한다), syncBasis = 동기화 묶음 기준(T-P2-602a — 둘 다 선택 칸, 601 응답과 호환).
 */
export interface ModelCheckBlockedDetail { block: number; warn: number; items: ModelCheckItem[]; stdJudged?: boolean; syncBasis?: ModelCheckSyncBasis }

/* ---------- 공개 API 모양(contract/fragments/model-versions.openapi.json과 같은 이름) ---------- */

/** POST /api/v1/areas/{areaId}/versions/{ver}/submit 본문 — 결재선은 서버가 lineFor로 계산(approvals와 같음), 사람이 넣는 것은 참조자 · 제목 · 사유 */
export interface ModelSubmitRequest {
  /** 버전 행 rev(낙관적 잠금 — 다르면 409 CONFLICT_STALE_REVISION) */
  expectedRev: number;
  /** 화면이 본 작업본 마지막 순번 — 고정 순번이 이보다 크면 그사이 남이 바꾼 것(409 CONFLICT_STALE_REVISION, detail.frozenSeq) */
  expectedSeq: number;
  title: string;
  why: string;
  cc?: string[];
}
export interface ModelSubmitResult {
  docId: string;
  snapshotId: string;
  /** sha256: 접두 꼴 */
  snapshotHash: string;
  frozenSeq: number;
}

/** model.snapshots 한 행(본문 제외) */
export interface ModelSnapshotMeta {
  id: string;
  areaId: string;
  ver: number;
  /** sha256: 접두 꼴(API) — DB는 64자 */
  hash: string;
  seq: number;
  typeRulesVer: number;
  namingTemplateId: string | null;
  namingTemplateVer: number | null;
  /** 비교 기준 — 제출 버전의 직전 확정 버전 · 해시(sha256: 접두), 없으면 null(TP2601-04) */
  baseVer: number | null;
  baseHash: string | null;
  origin: ModelSnapshotOrigin;
  /**
   * 재검사에 쓴 검수 기준 판(CheckPolicy.ver — T-P2-602a, 0011 check_ver). origin = submit이면 1 이상 필수, legacy는 null.
   * 승인 재검사(§13.3)는 이 판의 검수 기준으로 다시 계산한다(신청 때 판 고정 — 작업 목록 162행).
   * 선택 칸 — 602 서버는 늘 채운다(0011 이전 응답 · 화면 시험 자료와 호환하려고 생략 가능).
   */
  checkVer?: number | null;
  by: string;
  at: string;
}

/** 확정 신청 · 제출 사본 응답의 ‘어떤 사본인가’ — §13.2: 결재 중엔 결재선 · 신청자만 제출 사본, 그 밖은 마지막 확정본 */
export const MODEL_SNAPSHOT_KINDS = ['confirmed', 'review', 'ended'] as const;

/** 스냅샷 출처 — submit 확정 신청 · legacy 0009 이전 행을 채운 이전 판(빈 제출본 + legacy 표시, 화면은 그 자리 계산 — 02-flows 368) */
export const MODEL_SNAPSHOT_ORIGINS = ['submit', 'legacy'] as const;
export type ModelSnapshotOrigin = (typeof MODEL_SNAPSHOT_ORIGINS)[number];
export type ModelSnapshotKind = (typeof MODEL_SNAPSHOT_KINDS)[number];
