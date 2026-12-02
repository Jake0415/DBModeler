// 내부 RPC(API → collab) · 클라이언트 알림(stateless)의 모양. 시험과 서버가 함께 쓴다.

export type DocStatus = 'edit' | 'pinned' | 'review';

/** 쓰기를 받지 않은 이유. 연결을 끊는 사유는 CLOSE 메시지의 reason으로 따로 간다. */
export type RejectReason =
  | 'pinned' // 고정 중(확정 신청 검증 중)
  | 'review' // 결재 중
  | 'read-only' // 조회 범위
  | 'too-large' // 갱신 크기 상한
  // 통째로 반영될 수 없는 갱신 — 서버에 없는 편집에 기댔거나(앞선 편집 · 기준 위치 · 삭제 대상이 없다) 묶음 안의 편집이 서로 기댄다.
  // 일부만 받지 않는다: 그 묶음에서 반영 0 · 저장 0 · 방송 0 · 저장 ACK 0. 보낸 쪽은 받지 않은 편집을 복구 사본으로 옮기고 문서를 다시 받는다
  | 'out-of-sync';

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
  // 쓰기 거부 — 언제나 실제 문서에 적용하기 전에 정한다(반영 · 저장 · 방송하지 않음). 같은 메시지의 SyncStatus(반영 안 함) 바로 앞에 간다
  | { t: 'reject'; reason: RejectReason; seq: number }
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
   * 작업용 사본 검증을 통과해 실제 문서에 적용한 쓰기가 그래도 보류(pending)를 남긴 수 — 0이어야 한다(자체 검사: 사본이 문서와 달랐다는 뜻).
   * 생기면 그 메시지는 저장 ACK를 받지 못하고, 보류분은 버려지고, 그 연결은 끊긴다(다시 맞추게).
   */
  stashed: number;
  /**
   * 작업용 사본 — 쓰기 메시지를 실제 문서에 적용하기 전에 통째로 적용해 보는 문서 사본(실제 문서와 언제나 같은 상태).
   *  trials = 사본에 적용해 본 쓰기 메시지 수(동기화 응답 포함) · rejected = 그 가운데 빠짐없이 반영되지 않아(보류가 남아) 거부한 수
   *  rebuilds = 사본을 실제 문서에서 다시 만든 횟수(거부 · 어긋남마다) · rebuildMs = 거기에 든 시간의 합 · rebuildMaxMs = 한 번의 최댓값
   *  drift = 사본이 실제 문서와 어긋난 것을 알아챈 수 — 0이어야 한다(자체 검사)
   */
  shadow: { trials: number; rejected: number; rebuilds: number; rebuildMs: number; rebuildMaxMs: number; drift: number };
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
  /** 적재한 문서에서 작업용 사본을 만드는 데 든 시간(ms 안에 들어 있다) */
  shadowMs: number;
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
  /** ?hash=1일 때 작업용 사본의 정규화 상태 해시 — hash와 같아야 한다(사본 = 실제 문서) */
  shadowHash: string | null;
  /** 메모리 문서에 남아 있는 보류(pending) 구조체 수 · 삭제 범위 수. 적재되지 않았으면 null. 언제나 0이어야 한다 */
  pending: PendingCount | null;
  connections: number;
  /** 사용자마다 이 문서에 붙어 있는 연결 수(적재되지 않았으면 비어 있다) — 참가자의 연결 교체를 서버 쪽에서 확인할 때 쓴다 */
  connectionsByUser: Record<string, number>;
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
