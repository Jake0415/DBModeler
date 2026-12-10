import type { TrashPurgeBody, TrashPurgedGroup, TrashPurgeRecord } from '@neodb/domain';
import { sha256Hex } from './snapshot-hash.js';

/**
 * 지운 항목 완전히 지우기의 멱등 판정(T-P3-011 TP3011-01) — 형 · 기록 자리는 @neodb/domain collab-edit.ts.
 * collab이 지울 때 지문을 감사 after(fp)에 남기고, 같은 요청 키가 다시 오면 그 기록과 견준다.
 */

/** change_batches.request_key — `purge:<areaId>:<ver>:<sha256(실행자 id:Idempotency-Key) 앞 32자>`(checkpointRestoreRequestKey와 같은 식) */
export function trashPurgeRequestKey(areaId: string, ver: number, actorId: string, idempotencyKey: string): string {
  if (!areaId || !actorId || !idempotencyKey) throw new Error('영역 · 사람 · 멱등 키가 모두 있어야 합니다');
  if (!Number.isSafeInteger(ver) || ver < 1) throw new Error(`버전은 1 이상 정수입니다: ${ver}`);
  return `purge:${areaId}:${ver}:${sha256Hex(`${actorId}:${idempotencyKey}`).slice(0, 32)}`;
}

/** 요청 본문 지문(64자) — 항목 순서와 무관 */
export const trashPurgeFingerprint = (body: TrashPurgeBody): string => sha256Hex(JSON.stringify([body.grp, [...body.itemKeys].sort()]));

export type TrashPurgeReplay = { kind: 'replay'; group: TrashPurgedGroup } | { kind: 'reused' } | { kind: 'unknown' };
/** 같은 요청 키의 기록(없거나 못 읽으면 null)과 이번 요청 — 같은 본문 = 재응답, 다른 본문 = 거절, 기록 모름 = 지우지 않고 오류 */
export function trashPurgeReplay(rec: TrashPurgeRecord | null, body: TrashPurgeBody): TrashPurgeReplay {
  if (!rec) return { kind: 'unknown' };
  return rec.fingerprint === trashPurgeFingerprint(body) ? { kind: 'replay', group: rec.group } : { kind: 'reused' };
}
