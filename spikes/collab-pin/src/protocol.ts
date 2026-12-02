// 내부 RPC(API → collab) · 클라이언트 알림(stateless)의 모양. 시험과 서버가 함께 쓴다.

export type DocStatus = 'edit' | 'pinned' | 'review';

/** 쓰기를 받지 않은 이유. 연결을 끊는 사유는 CLOSE 메시지의 reason으로 따로 간다. */
export type RejectReason =
  | 'pinned' // 고정 중(확정 신청 검증 중)
  | 'review' // 결재 중
  | 'read-only' // 조회 범위
  | 'too-large' // 갱신 크기 상한
  | 'out-of-sync'; // 서버가 받지 않은 편집 위에 쌓인 갱신 — 문서를 다시 받아야 한다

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
  | { t: 'reject'; reason: RejectReason; seq: number } // 쓰기 거부(반영 · 방송하지 않음)
  | { t: 'state'; status: DocStatus; pinSeq: number | null; pinHash: string | null };

export interface DocStats {
  /** ydoc_updates에 넣은 갱신 수 */
  stored: number;
  /** 저장 ACK로 알린 쓰기 메시지 수 */
  acks: number;
  /** 쓰기가 막힌 상태에서 문서에 반영된 갱신 — 0이어야 한다(게이트가 샜는지 보는 자체 검사) */
  leakedWrites: number;
  rejected: { pinned: number; review: number; readOnly: number; tooLarge: number; outOfSync: number };
  /** 반영하겠다고 받은 쓰기가 의존 누락으로 보류(pending)에 쌓인 수 — 0이어야 한다(자체 검사) */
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
  /** ?hash=1일 때 메모리 문서의 정규화 상태 해시 */
  hash: string | null;
  connections: number;
  readOnlyConnections: number;
  stats: DocStats | null;
  load: LoadInfo | null;
  server: { revokedSessions: number; denied: Record<string, number> };
}

export interface PinBody {
  seq: number;
  hash: string;
  at: string;
  /** 같은 멱등 키로 다시 온 요청(이미 고정됨) */
  replay: boolean;
  ms: { flush: number; hash: number; commit: number; total: number };
}

export interface ErrorBody {
  error: string;
  released?: boolean;
}
