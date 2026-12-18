import { COLLAB_RPC_PREFIX } from './collab-rpc.js';
import type { AuditWriteInput } from './audit.js';
import type { ErrorCode } from './errors.js';
import { INT4_MAX } from './idempotency.js';
import { isIsoTime, isSnapshotHash } from './model-snapshot.js';

/**
 * T-P3-011 — 작업본을 고치는 서버 명령 둘의 계약(형 · 파서): 지운 항목 **완전히 지우기**(F-529 · BH-model-516) · **물리에 반영**(F-689 · BH-model-501 · 502).
 * 공개 API = contract/fragments/model-p3.openapi.json(014), collab 내부 RPC = 아래(013). 전송 · 비밀 · 상태 대응은 collab-rpc.ts와 같다(200 = 처리 · 거부).
 *
 * 공통: 문서 주인은 collab이다. collab이 한 트랜잭션에서 버전 잠금 → 실행자(세션 회수 번호 · model.edit) · 버전 상태 · 고정을 다시 보고 → 최신 문서에 적용 ·
 * 갱신 저장 → 감사(완전히 지우기) → 커밋 → 방송한다. api는 DB 트랜잭션을 잡은 채 기다리지 않는다(F-422).
 */

/* ---------- 지운 항목 묶음 ---------- */

/** 지운 항목 종류(목업 delGroups n) — 엔터티 · 속성 · 관계 · 메모 · 보기 */
export const TRASH_KINDS = ['E', 'A', 'R', 'M', 'V'] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];
export type TrashCounts = Record<TrashKind, number>;
export const TRASH_KIND_LABEL: Readonly<Record<TrashKind, string>> = { E: '엔터티', A: '속성', R: '관계', M: '메모', V: '보기' };

/** 지운 묶음의 머리 — label은 목업 delGroups 문구(‘엔터티 삭제 · 산출물이력’). by = 사용자 id(이름은 화면이 modelVersionsListPeople로). 지움 응답 · 재응답은 이것만 준다(항목 키 없음) */
export interface TrashPurgedGroup { grp: string; label: string; at: string; by: string; n: TrashCounts }
/** 지금 저장본의 지운 묶음 하나 — itemKeys = 항목마다 trashItemKey */
export interface TrashGroupNow extends TrashPurgedGroup { itemKeys: string[] }

/** 항목 키 최대 길이(글자 = 바이트 — ASCII만). 개수 상한과 곱해도 COLLAB_PURGE_BODY_MAX_BYTES를 넘지 않는 값 */
export const TRASH_ITEM_KEY_MAX = 100;
/** 항목 키 꼴 — 종류:id, 속성만 A:엔터티 id:속성 id */
export const TRASH_ITEM_KEY_RE = /^(?:[ERMV]|A:[A-Za-z0-9_.~-]+):[A-Za-z0-9_.~-]+$/;
/** id 조각 — 안정 id(UUID)는 그대로, 구분자 · ASCII 밖 글자는 ~ + 16진수 4자리(서로 다른 id가 같은 키가 되지 않게) */
const keyPart = (id: string): string => id.replace(/[^A-Za-z0-9_.-]/g, (c) => `~${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
/**
 * 지운 항목의 키(TP3011-02) — **화면 · api · collab이 모두 이 함수로 만든다.** 속성 id는 엔터티 안에서만 고유해(model-doc) 소속 엔터티 id를 함께 담는다.
 * eid = 속성의 소속 엔터티 id(다른 종류는 보지 않는다).
 */
export function trashItemKey(it: { kind: TrashKind; id: string; eid: string | null }): string {
  if (it.kind !== 'A') return `${it.kind}:${keyPart(it.id)}`;
  if (!it.eid) throw new Error('지운 속성의 항목 키에는 소속 엔터티 id가 있어야 합니다');
  return `A:${keyPart(it.eid)}:${keyPart(it.id)}`;
}

/** ‘엔터티 1 · 관계 2’ — 없으면 ‘—’(목업 model.html 2451 cnt4) */
export const trashCountText = (n: TrashCounts): string => TRASH_KINDS.filter((k) => n[k] > 0).map((k) => `${TRASH_KIND_LABEL[k]} ${n[k]}`).join(' · ') || '—';

/** 한 묶음에서 한 번에 지울 항목 상한 */
export const TRASH_PURGE_MAX_ITEMS = 20_000;
const GRP_MAX = 200;

/** 공개 요청 본문 — itemKeys = 확인 창을 열 때 화면이 본 묶음의 항목 키(trashItemKey) 전부(그사이 바뀌었는지 견준다) */
export interface TrashPurgeBody { grp: string; itemKeys: string[] }

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const keyList = (v: unknown): v is string[] => Array.isArray(v) && v.length >= 1 && v.length <= TRASH_PURGE_MAX_ITEMS && v.every((x) => text(x, TRASH_ITEM_KEY_MAX) && TRASH_ITEM_KEY_RE.test(x)) && new Set(v).size === v.length;

export function checkTrashPurgeBody(v: unknown): { ok: true; body: TrashPurgeBody } | { ok: false; field: string } {
  const o = obj(v);
  if (!o || !text(o.grp, GRP_MAX)) return { ok: false, field: 'grp' };
  if (!keyList(o.itemKeys)) return { ok: false, field: 'itemKeys' };
  const extra = Object.keys(o).find((k) => k !== 'grp' && k !== 'itemKeys');
  return extra ? { ok: false, field: extra } : { ok: true, body: { grp: o.grp, itemKeys: [...o.itemKeys] } };
}

/** 화면이 본 묶음 = 지금 묶음인가(항목 키 집합이 같음). 다르면 아무것도 지우지 않고 다시 보여 준다 */
export const trashGroupSame = (seen: readonly string[], now: readonly string[]): boolean => {
  const a = new Set(seen), b = new Set(now);
  return a.size === b.size && [...a].every((x) => b.has(x));
};

/** 감사 act(목업 model.html 2515) */
export const TRASH_PURGE_ACT = '지운 항목 완전히 지우기';

/**
 * 감사 행 — collab이 같은 트랜잭션에 쓴다(실행자 · IP는 부르는 쪽이 더한다). label · 개수는 요청이 아니라 **지운 문서에서** 만든 값.
 * after는 같은 Idempotency-Key 재응답의 근거이기도 하다(TP3011-01): 묶음 머리 + fp(요청 본문 지문 — rules trashPurgeFingerprint). 항목 키 목록은 넣지 않는다(최대 2만 개).
 */
export function trashPurgeAudit(o: { sysCode: string; sysName: string; areaName: string; ver: number; group: TrashPurgedGroup; changeBatchId: string; requestKey: string; fingerprint: string }): Omit<AuditWriteInput, 'actor'> {
  const n: Record<string, number> = {};
  for (const k of TRASH_KINDS) if (o.group.n[k] > 0) n[k] = o.group.n[k];
  return {
    act: TRASH_PURGE_ACT, kind: 'work', target: `${o.sysName} · ${o.areaName} v${o.ver}`, why: `${o.group.label} · ${trashCountText(o.group.n)}`, sysCode: o.sysCode,
    before: null, after: { grp: o.group.grp, label: o.group.label, at: o.group.at, by: o.group.by, n, changeBatchId: o.changeBatchId, requestKey: o.requestKey, fp: o.fingerprint },
  };
}

/** 완전히 지우기의 첫 결과 기록(감사 after에서 되읽음) */
export interface TrashPurgeRecord { group: TrashPurgedGroup; fingerprint: string }
/** 감사 after → 첫 결과 기록 — 모양이 틀리면 null(rules trashPurgeReplay가 ‘모름’으로 답한다) */
export function trashPurgeRecordOf(after: unknown): TrashPurgeRecord | null {
  const o = obj(after), n = obj(o?.n);
  if (!o || !n || !hash(o.fp)) return null;
  const group = purgedOf({ ...o, n: { ...Object.fromEntries(TRASH_KINDS.map((k) => [k, 0])), ...n } });
  return group ? { group, fingerprint: o.fp } : null;
}

/* ---------- collab 내부 RPC ---------- */

export const COLLAB_EDIT_RPC_PATHS = { purgeTrash: `${COLLAB_RPC_PREFIX}/purge-trash`, reflectPhys: `${COLLAB_RPC_PREFIX}/reflect-phys` } as const;
export type CollabEditRpcOp = keyof typeof COLLAB_EDIT_RPC_PATHS;
/** 호출 시간 제한(ms). 넘으면 api는 503 — 완전히 지우기는 같은 Idempotency-Key로 다시 부르면 첫 결과를 돌려받는다(requestKey) */
export const COLLAB_EDIT_RPC_TIMEOUT_MS = { purgeTrash: 15_000, reflectPhys: 15_000 } as const;
/** 완전히 지우기 요청 본문 상한(바이트) — 항목 키 상한(TRASH_PURGE_MAX_ITEMS × TRASH_ITEM_KEY_MAX)을 담는다. **공개 API 본문 상한도 이 값**(014). 물리에 반영은 collab-rpc COLLAB_RPC_BODY_MAX_BYTES */
export const COLLAB_PURGE_BODY_MAX_BYTES = 2 * 1024 * 1024;

/** 실행자 — sessRev = 요청을 보낸 세션의 회수 번호(지금 사용자 회수 번호와 다르면 revoked) */
export interface CollabEditActor { id: string; name: string; sessRev: number }
export interface CollabEditOrigin { ip: string | null; ua: string | null; requestId: string | null }

/**
 * 완전히 지우기 — requestKey = api가 @neodb/rules trashPurgeRequestKey로 만든다(본문은 넣지 않는다 — 본문이 다른지는 지문으로 가른다).
 * 멱등 근거 = model.change_batches.request_key(kind 'purge' · 부분 고유 색인) + 그 묶음의 감사 after(trashPurgeRecordOf), 지움과 같은 트랜잭션.
 * 같은 키의 행이 있으면 실행자 확인 다음, **버전 상태 · 묶음을 보기 전에** rules trashPurgeReplay(기록, 요청)로 가른다:
 *  replay → 다시 지우지 않고 replayed: true(group = 기록, seq = change_batches.seq_to, at = change_batches.at) · reused(본문이 다름) → 거절 key_reused ·
 *  unknown(기록을 못 읽음) → 지우지 않고 500(api는 503).
 * 시점(before_*)은 남기지 않는다 — 지운 것을 되살릴 새 시점을 만들지 않는다(이미 있던 시점은 그대로).
 */
export interface CollabPurgeRequest { areaId: string; ver: number; grp: string; itemKeys: string[]; requestKey: string; actor: CollabEditActor; origin: CollabEditOrigin; audit: { sysName: string; areaName: string } }

const COMMON_REFUSALS = ['not_found', 'not_edit', 'review', 'frozen', 'revoked', 'forbidden'] as const;
/** key_reused 같은 요청 키로 본문이 다른 요청(api는 detail.reason idempotency_key_reused) · group_gone 그 묶음이 없음(이미 되살렸거나 완전히 지움) · group_changed 항목이 달라짐(지금 묶음을 함께) */
export const COLLAB_PURGE_REFUSALS = [...COMMON_REFUSALS, 'key_reused', 'group_gone', 'group_changed'] as const;
/** basis_changed 지금 물리 기준이 화면이 본 것(expectHash)과 다름 */
export const COLLAB_REFLECT_REFUSALS = [...COMMON_REFUSALS, 'basis_changed'] as const;
export type CollabPurgeRefusal = (typeof COLLAB_PURGE_REFUSALS)[number];
export type CollabReflectRefusal = (typeof COLLAB_REFLECT_REFUSALS)[number];
export type CollabPurgeReply =
  | { ok: true; seq: number; at: string; changeBatchId: string; group: TrashPurgedGroup; replayed: boolean }
  /** seq(F-1160 · 선택) = 바뀜 · 없음을 판정한 문서의 저장 순번 — 화면이 그 순번까지 따라오면 group과 같은 묶음을 본다 */
  | { ok: false; reason: CollabPurgeRefusal; group: TrashGroupNow | null; seq?: number };

/** 물리 반영 기준(model-doc PhysBasis와 같은 칸) — hash = 반영 시점 스냅샷(@neodb/db model.phys_bases) */
export interface PhysBasisInfo { n: number; hash: string; at: string; by: string }
/**
 * 물리에 반영 — 지금 모델을 물리 기준으로 삼는다(model-doc physSnapshotOf → phys_bases 저장 → reflectToPhys 한 트랜잭션).
 * expectHash = 화면이 본 지금 기준(반영한 적 없으면 null). undoTo가 있으면 반영이 아니라 **실행 취소**: 그 해시의 기준으로 되돌린다(null = 반영 전).
 * undoTo는 그 영역의 phys_bases에 있는 해시만. 지금 모델이 이미 기준과 같으면 아무것도 쓰지 않고 same: true.
 */
export interface CollabReflectRequest { areaId: string; ver: number; expectHash: string | null; undoTo?: string | null; actor: CollabEditActor; origin: CollabEditOrigin }
export type CollabReflectReply = { ok: true; seq: number; basis: PhysBasisInfo | null; same: boolean } | { ok: false; reason: CollabReflectRefusal };

const REFUSAL_ERROR: Readonly<Record<CollabPurgeRefusal | CollabReflectRefusal, ErrorCode>> = {
  not_found: 'NOT_FOUND', not_edit: 'CONFLICT_STATE', review: 'LOCK_HELD', frozen: 'CONFLICT_FROZEN', revoked: 'SESSION_REVOKED', forbidden: 'FORBIDDEN_STALE_PERMISSION',
  key_reused: 'CONFLICT_DUPLICATE', group_gone: 'CONFLICT_STALE_REVISION', group_changed: 'CONFLICT_STALE_REVISION', basis_changed: 'CONFLICT_STALE_REVISION',
};
/** 거부 사유 → API 오류. 그 밖(시간 초과 · 연결 실패 · 200 아님 · 모양 틀림)은 503 SERVER_UNAVAILABLE(collab-rpc collabRpcErrorOf와 같음) */
export const collabEditErrorOf = (r: CollabPurgeRefusal | CollabReflectRefusal): ErrorCode => REFUSAL_ERROR[r];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
const ver = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= INT4_MAX;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const iso = (v: unknown): v is string => typeof v === 'string' && isIsoTime(v);
const hash = (v: unknown): v is string => typeof v === 'string' && isSnapshotHash(v);
const orNull = (v: unknown): v is string | null => v === null || typeof v === 'string';
const inList = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

function actorOf(v: unknown): CollabEditActor | null {
  const o = obj(v);
  return o && text(o.id, 200) && typeof o.name === 'string' && count(o.sessRev) ? { id: o.id, name: o.name, sessRev: o.sessRev } : null;
}
function originOf(v: unknown): CollabEditOrigin | null {
  const o = obj(v);
  return o && orNull(o.ip) && orNull(o.ua) && orNull(o.requestId) ? { ip: o.ip, ua: o.ua, requestId: o.requestId } : null;
}

export function parseCollabPurgeRequest(v: unknown): CollabPurgeRequest | null {
  const o = obj(v), actor = actorOf(o?.actor), origin = originOf(o?.origin), audit = obj(o?.audit);
  if (!o || !actor || !origin || !audit || typeof audit.sysName !== 'string' || typeof audit.areaName !== 'string') return null;
  if (!uuid(o.areaId) || !ver(o.ver) || !text(o.grp, GRP_MAX) || !keyList(o.itemKeys) || !text(o.requestKey, 300)) return null;
  return { areaId: o.areaId, ver: o.ver, grp: o.grp, itemKeys: o.itemKeys, requestKey: o.requestKey, actor, origin, audit: { sysName: audit.sysName, areaName: audit.areaName } };
}

function purgedOf(v: unknown): TrashPurgedGroup | null {
  const o = obj(v), n = obj(o?.n);
  if (!o || !n || !text(o.grp, GRP_MAX) || typeof o.label !== 'string' || typeof o.at !== 'string' || typeof o.by !== 'string' || !TRASH_KINDS.every((k) => count(n[k]))) return null;
  return { grp: o.grp, label: o.label, at: o.at, by: o.by, n: Object.fromEntries(TRASH_KINDS.map((k) => [k, n[k]])) as TrashCounts };
}
function groupOf(v: unknown): TrashGroupNow | null {
  const g = purgedOf(v), keys = obj(v)?.itemKeys;
  return g && keyList(keys) ? { ...g, itemKeys: keys } : null;
}

export function parseCollabPurgeReply(v: unknown): CollabPurgeReply | null {
  const o = obj(v);
  if (!o) return null;
  const purged = o.ok === true ? purgedOf(o.group) : null;
  if (o.ok === true) return purged && count(o.seq) && iso(o.at) && uuid(o.changeBatchId) && typeof o.replayed === 'boolean' ? { ok: true, seq: o.seq, at: o.at, changeBatchId: o.changeBatchId, group: purged, replayed: o.replayed } : null;
  if (o.ok !== false || !inList(COLLAB_PURGE_REFUSALS, o.reason)) return null;
  const group = groupOf(o.group);
  if (o.seq !== undefined && !count(o.seq)) return null;
  if (o.reason === 'group_changed' && !group) return null;
  return { ok: false, reason: o.reason, group, ...(o.seq !== undefined ? { seq: o.seq as number } : {}) };
}

export function parseCollabReflectRequest(v: unknown): CollabReflectRequest | null {
  const o = obj(v), actor = actorOf(o?.actor), origin = originOf(o?.origin);
  if (!o || !actor || !origin || !uuid(o.areaId) || !ver(o.ver) || !(o.expectHash === null || hash(o.expectHash))) return null;
  if (o.undoTo !== undefined && o.undoTo !== null && !hash(o.undoTo)) return null;
  return { areaId: o.areaId, ver: o.ver, expectHash: o.expectHash, ...(o.undoTo !== undefined ? { undoTo: o.undoTo } : {}), actor, origin };
}

function basisOf(v: unknown): PhysBasisInfo | null {
  const o = obj(v);
  return o && ver(o.n) && hash(o.hash) && iso(o.at) && text(o.by, 200) ? { n: o.n, hash: o.hash, at: o.at, by: o.by } : null;
}

export function parseCollabReflectReply(v: unknown): CollabReflectReply | null {
  const o = obj(v);
  if (!o) return null;
  if (o.ok === true) {
    const basis = basisOf(o.basis);
    return (basis || o.basis === null) && count(o.seq) && typeof o.same === 'boolean' ? { ok: true, seq: o.seq, basis, same: o.same } : null;
  }
  return o.ok === false && inList(COLLAB_REFLECT_REFUSALS, o.reason) ? { ok: false, reason: o.reason } : null;
}

/* ---------- 연결 닫힘 사유 ---------- */

/**
 * 역할이 바뀌었지만 여전히 편집할 수 있는 사람의 연결을 닫는 사유(F-804 · BH-model-427) — 판정 = @neodb/rules collabCloseReason, 닫는 코드는 회수와 같은 4401.
 * 이 값은 model-doc DenyReason에 함께 들어가야 한다(공동 편집 담당 — 013).
 */
export const COLLAB_ROLE_CHANGED = 'role-changed';
/** 화면 문구(목업 app.js 2501) */
export const COLLAB_ROLE_CHANGED_MSG = '다른 탭에서 계정 · 역할이 바뀌었습니다 — 새로고침한 뒤 다시 하세요';
