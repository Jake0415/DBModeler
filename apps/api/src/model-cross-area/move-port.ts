/**
 * 엔터티 영역 이동의 collab 이음매(D-161 — T-P5-102 · 103). 두 영역 문서의 쓰기 주인은 collab 하나(설계 §13 · 01 269줄)라
 * api는 판정 · 권한 두 번 · 잠금 뒤 재검사 · 원본 저장 확인(baseSeq) · 멱등까지 하고, 문서 반영(원본에서 빼고 저장 → 대상에 넣고 저장 · 실패면 원본 되돌림 X-01)과
 * change_batches(kind move — 영역마다 한 행) · 감사(같은 트랜잭션)는 collab이 이 요청으로 한다.
 * 요청 모양은 D-161에 고정: { kind: 'move', requestKey, from { areaId, ver, baseSeq }, to { areaId, ver }, entityId, actor, origin, audit }.
 * 103이 @neodb/model-doc 묶음 요청 종류에 move를 더하면 그 타입으로 바꾸고 연결한다(병합 때 조정자 조정). 포트가 없으면 409 CONFLICT_STATE(collab_apply_pending — D-038 선례).
 * 부르는 쪽은 DB 트랜잭션 · 풀 연결을 잡은 채 기다리지 않는다(F-422).
 */
import type { BatchActor, BatchAudit, BatchFailure, BatchOrigin } from '@neodb/model-doc';
import type { AreaRefDto } from './move-impact.js';

export interface EntityMoveRequestToCollab {
  kind: 'move';
  /** 같은 이동(원본 · 엔터티 · 대상 · 원본 순번 · 두 판)은 같은 키 — collab은 같은 키를 한 번만 반영하고 다시 받으면 같은 결과 */
  requestKey: string;
  from: { areaId: string; ver: number; baseSeq: number };
  to: { areaId: string; ver: number };
  entityId: string;
  actor: BatchActor;
  origin: BatchOrigin;
  audit: BatchAudit;
}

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
  | { kind: 'unknown'; why: 'timeout' | 'network' | 'unavailable' | 'malformed' };

export interface ModelMovePort {
  move(req: EntityMoveRequestToCollab): Promise<EntityMoveOutcome>;
}

export const MODEL_MOVE_PORT = Symbol('MODEL_MOVE_PORT');

/**
 * 요청 키 — 원본 영역 · 엔터티 · 대상 · 원본 순번 · 잠근 두 판(원본 판 · 대상 판 — TP5102-02: 다른 판의 같은 순번 이동과 구분)(최대 약 140자 — change_batches.request_key 300자 안).
 * change_batches.request_key는 표 전체에서 유일(change_batches_request_key_uq)이라 collab이 남기는 두 행은
 * 원본 행 = 이 키, 대상 행 = moveTargetRequestKey(이 키)로 적는다(api는 원본 행으로 ‘이미 반영됨’을 알아본다 — 103과 맞출 지점).
 */
export const moveRequestKey = (fromAreaId: string, entityId: string, toAreaId: string, baseSeq: number, fromVer: number, toVer: number): string =>
  `move:${fromAreaId}:${entityId}:${toAreaId}:${baseSeq}:v${fromVer}:v${toVer}`;
export const moveTargetRequestKey = (key: string): string => `${key}:to`;
