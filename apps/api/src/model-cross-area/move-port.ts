/**
 * 엔터티 영역 이동의 collab 이음매(D-161 — T-P5-102 · 103). 두 영역 문서의 쓰기 주인은 collab 하나(설계 §13 · 01 269줄)라
 * api는 판정 · 권한 두 번 · 잠금 뒤 재검사 · 원본 저장 확인(baseSeq) · 멱등까지 하고, 문서 반영(원본에서 빼고 저장 → 대상에 넣고 저장 · 실패면 원본 되돌림 X-01)과
 * change_batches(kind move — 영역마다 한 행) · 감사(같은 트랜잭션)는 collab이 이 요청으로 한다.
 * 요청 모양은 D-161에 고정: { kind: 'move', requestKey, from { areaId, ver, baseSeq }, to { areaId, ver }, entityId, actor, origin, audit }.
 * 포트가 없으면 409 CONFLICT_STATE(collab_apply_pending — D-038 선례).
 * 부르는 쪽은 DB 트랜잭션 · 풀 연결을 잡은 채 기다리지 않는다(F-422).
 */
import { createHash } from 'node:crypto';
import type { BatchFailure, MoveRequest } from '@neodb/model-doc';
import type { AreaRefDto } from './move-impact.js';

export type EntityMoveRequestToCollab = MoveRequest;

/** collab 성공 응답 — 계약 EntityMoveResult에서 원본 · 대상 · 엔터티 id를 뺀 칸 */
export interface EntityMoveReplyFromCollab {
  newEntityId: string;
  cut: number;
  fkToPlain: number;
  refsFollowed: AreaRefDto[];
  refsLater: AreaRefDto[];
  batches: { source: string; target: string };
}

export type EntityMoveOutcome =
  | { kind: 'ok'; reply: EntityMoveReplyFromCollab }
  | { kind: 'failed'; status: number; failure: BatchFailure | null }
  /** reverted = collab이 대상 실패 뒤 원본을 되돌렸다(503 reverted true — F-1754): 결과는 ‘반영 없음’, 새 키로 다시 */
  | { kind: 'unknown'; why: 'timeout' | 'network' | 'unavailable' | 'malformed' | 'reverted' };

export interface ModelMovePort {
  move(req: EntityMoveRequestToCollab): Promise<EntityMoveOutcome>;
}

export const MODEL_MOVE_PORT = Symbol('MODEL_MOVE_PORT');

/**
 * 요청 키의 범위 — 처음 요청의 Idempotency-Key(사용자 범위 — 인터셉터 범위와 같다)를 줄인 값(TP5102-02). 판과 무관해서, 반영 뒤 응답을 잃고 그사이
 * 원본 · 대상 판이 바뀌어도 같은 키 재시도가 처음 기록(change_batches — 그때 잠근 두 판 · 두 묶음 ID)을 찾는다. std-align alignRequestKey와 같은 줄임.
 */
export const moveIdemScope = (actorId: string, idemKey: string): string =>
  `i${createHash('sha256').update(`${actorId}:${idemKey}`).digest('hex').slice(0, 32)}`;
/** 같은 범위(같은 사용자 · 같은 Idempotency-Key)의 이동 키가 모두 이 접두로 시작한다 — 같은 키 · 다른 본문을 찾는 데 쓴다 */
export const moveKeyPrefix = (scope: string): string => `move:${scope}:`;
/**
 * 요청 키 — 범위(moveIdemScope) + 원본 영역 · 엔터티 · 대상 · 원본 순번(최대 약 250자 — change_batches.request_key 300자 안).
 * change_batches.request_key는 표 전체에서 유일(change_batches_request_key_uq)이라 collab이 남기는 두 행은
 * 원본 행 = 이 키:out, 대상 행 = 이 키:in으로 적는다(D-163). 긴 엔터티 ID는 본문 부분만 줄여 :follow:<영역 UUID>도 300자 안에 둔다.
 * 원본 행의 ver · 대상 행의 ver = 처음 잠근 두 판, 두 행의 id = 결과 두 묶음 ID — 재시도는 그 판으로 다시 보내 collab에서 같은 결과를 받는다.
 */
export function moveRequestKey(scope: string, fromAreaId: string, entityId: string, toAreaId: string, baseSeq: number): string {
  const prefix = moveKeyPrefix(scope);
  const body = `${fromAreaId}:${entityId}:${toAreaId}:${baseSeq}`;
  const key = prefix + body;
  return key.length + ':follow:'.length + 36 <= 300 ? key : prefix + createHash('sha256').update(body).digest('hex');
}
export const moveTargetRequestKey = (key: string): string => `${key}:in`;
