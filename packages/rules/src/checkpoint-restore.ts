import { sha256Hex } from './snapshot-hash.js';

/**
 * T-P2-406k 되돌리기 묶음 요청 키(model.change_batches.request_key — 부분 고유 색인 · 멱등 재응답 근거, 0015).
 * `checkpoint_restore:<areaId>:<ver>:<sha256(actorId + ':' + idempotencyKey) 앞 32자>` — 같은 사람의 같은 키만 같은 행을 찾는다.
 * 비밀 값이 아니다(멱등 키는 클라이언트가 만든 임의 값). 순수 JS sha256(snapshot-hash)이라 API · collab 어디서 만들어도 같은 값.
 */
export const CHECKPOINT_RESTORE_KEY_PREFIX = 'checkpoint_restore';

export function checkpointRestoreRequestKey(areaId: string, ver: number, actorId: string, idempotencyKey: string): string {
  if (!areaId || !actorId || !idempotencyKey) throw new Error('영역 · 사람 · 멱등 키가 모두 있어야 합니다');
  if (!Number.isSafeInteger(ver) || ver < 1) throw new Error(`버전은 1 이상 정수입니다: ${ver}`);
  const key = `${CHECKPOINT_RESTORE_KEY_PREFIX}:${areaId}:${ver}:${sha256Hex(`${actorId}:${idempotencyKey}`).slice(0, 32)}`;
  if (key.length > 300) throw new Error('요청 키가 300자를 넘습니다');
  return key;
}
