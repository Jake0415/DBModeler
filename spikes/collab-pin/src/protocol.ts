// 내부 RPC(API → collab) · 클라이언트 알림(stateless)의 모양. 시험과 서버가 함께 쓴다.

export type DocStatus = 'edit' | 'pinned' | 'review';

/** 쓰기를 받지 않은 이유. 연결을 끊는 사유는 CLOSE 메시지의 reason으로 따로 간다. */
export type RejectReason =
  | 'pinned' // 고정 중(확정 신청 검증 중)
  | 'review' // 결재 중
  | 'read-only' // 조회 범위
  | 'too-large' // 갱신 크기 상한
  | 'out-of-sync'; // 서버에 없는 편집에 기댄 갱신(앞선 편집 · 기준 위치 · 삭제 대상이 없다) — 통째로 받지 않는다. 문서를 다시 받아야 한다

/** 접속 거부 · 연결 끊김 사유 */
export type DenyReason =
  | 'session-invalid'
  | 'session-expired'
  | 'session-revoked'
  | 'not-found' // 열람 범위 밖 — 존재를 알리지 않는다
  | 'review-not-on-line' // 결재 중: 결재선 · 신청자가 아님
  | 'update-too-large';

/** 서버 → 클라이언트 stateless 알림 */
export type ServerNotice =
  | { t: 'ack'; seq: number; n: number } // 저장 ACK: 내구 저장한 순번 · 이 연결의 쓰기 메시지 n건
  // 쓰기 거부(반영 · 방송하지 않음). late = 이미 '반영함'(SyncStatus true)으로 답한 직전 메시지를 뒤집는 알림:
  // 사후 자체 검사에 걸린 것으로, 그 메시지는 저장 ACK를 받지 못한다(반영된 부분이 있으면 그것은 저장 · 방송된다).
  | { t: 'reject'; reason: RejectReason; seq: number; late?: true }
  | { t: 'state'; status: DocStatus; pinSeq: number | null; pinHash: string | null };

export interface DocStats {
  /** ydoc_updates에 넣은 갱신 수 */
  stored: number;
  /** 저장 ACK로 알린 쓰기 메시지 수 */
  acks: number;
  /** 쓰기가 막힌 상태에서 문서에 반영된 갱신 — 0이어야 한다(게이트가 샜는지 보는 자체 검사) */
  leakedWrites: number;
  /**
   * 거부한 쓰기 메시지 수(사유별). pinned = 고정 때문에 거부한 전체,
   * whilePinning = 그 가운데 pinning 상태(문을 닫은 뒤 ~ 고정이 DB에 남기 전)에서 처리한 것 — 고정과 실제로 겨룬 쓰기.
   */
  rejected: { pinned: number; whilePinning: number; review: number; readOnly: number; tooLarge: number; outOfSync: number };
  /**
   * 사전 검사를 통과해 반영한 쓰기가 그래도 보류(pending)를 남긴 수 — 0이어야 한다(자체 검사).
   * 생기면 그 메시지는 저장 ACK를 받지 못하고 보류분은 버려진다(체크포인트 · 동기화 응답에 섞이지 않게).
   */
  stashed: number;
  closed: { session: number; review: number };
  checkpoints: number;
}

export interface LoadInfo {
  /** 적재 전체(읽기 + 적용 + Hocuspocus 적재 뒤 처리) · DB 읽기 · 문서에 적용 */
  ms: number;
  fetchMs: number;
  applyMs: number;
  checkpointSeq: number;
  checkpointBytes: number;
  replayed: number;
  replayedBytes: number;
}

export interface StatusBody {
  doc: string;
  loaded: boolean;
  status: DocStatus;
  pinSeq: number | null;
  pinHash: string | null;
  pinKey: string | null;
  lastSeq: number;
  durableSeq: number;
  /** ?hash=1일 때 메모리 문서의 정규화 상태 해시(반영된 내용만 — 보류분은 들어가지 않는다) */
  hash: string | null;
  /** 메모리 문서에 남아 있는 보류(pending) 구조체 수 · 삭제 범위 수. 적재되지 않았으면 null. 언제나 0이어야 한다 */
  pending: PendingCount | null;
  connections: number;
  readOnlyConnections: number;
  stats: DocStats | null;
  load: LoadInfo | null;
  server: { revokedSessions: number; denied: Record<string, number> };
}

/** Yjs 문서의 보류 칸 — 의존(앞선 편집 · 기준 위치 · 삭제 대상)이 없어 반영하지 못하고 쌓아 둔 것 */
export interface PendingCount {
  structs: number;
  ds: number;
}

export interface PinBody {
  seq: number;
  /**
   * 정규화 상태 해시 — 문서에 **반영된 내용만** 본다(보류분은 내용이 아니므로 해시에 들어가지 않는다).
   * 그래서 고정은 보류가 0일 때만 성립한다: 보류가 있으면 고정은 실패하고 풀린다. 성공한 응답의 pending은 언제나 0 · 0이다.
   */
  hash: string;
  pending: PendingCount;
  at: string;
  /** 같은 멱등 키로 다시 온 요청(이미 고정됨) */
  replay: boolean;
  ms: { flush: number; hash: number; commit: number; total: number };
}

export interface ErrorBody {
  error: string;
  released?: boolean;
}
