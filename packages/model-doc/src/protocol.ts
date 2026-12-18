// collab ↔ 클라이언트 약속(T-P2-403 서버 · T-P2-406 캔버스가 함께 쓴다). 의존성 없는 순수 타입 · 함수.
//
// 문서 이름: model:<업무 영역 id(UUID 소문자)>:<버전(양의 정수)> — 설계 §5.3의 ?area=&ver=를 Hocuspocus 문서 이름 하나로(조정자 판단).
// 서버 → 클라이언트 알림은 Hocuspocus stateless 메시지(JSON 문자열 하나). 연결을 끊는 사유는 provider의 CLOSE(사유 문자열만 — 코드는 오지 않는다)
// 또는 인증 거부(onAuthenticationFailed의 reason)로 온다 — 둘 다 DenyReason 문자열.
import type { IssueCode } from './validate.js';

/** 업무 영역 · 버전의 문서 상태(model_versions.state) — edit 아닌 상태의 연결은 조회 전용 */
export type DocState = 'edit' | 'review' | 'confirmed';

/**
 * 쓰기를 받지 않은 이유(그 메시지만 — 연결은 유지). 받지 않은 쓰기는 반영 · 저장 · 방송 · 저장 ACK가 없고, 서버 상태로 재동기화된다(§13.1 ‘거부’ 1).
 *  · read-only: 편집 권한(model.edit · 담당 시스템) 없음 · 버전이 edit 아님 · 저장 실패로 잠김 · 서버 종료 중
 *  · frozen: 확정 신청 고정 중(T-P2-602c · D-040 ①) — 편집 권한은 있지만 제출본을 만드는 동안 쓰기를 받지 않는다.
 *    **고정이 풀려도(검증 실패 · 반려 · 회수) 서버는 거부한 편집을 자동으로 다시 반영하지 않는다(D-040 ② · F-105).** 클라이언트(T-P2-406)는
 *    reject.sv로 서버에 없는 편집을 떼어 로컬 복구 사본(S-19)에만 남기고 문서를 서버 상태로 다시 받는다 — 되살리기는 사용자가 복구 사본에서 직접.
 *    review(결재 중)로 넘어간 뒤의 쓰기는 read-only로 거부된다(같은 처리 — 복구 사본으로).
 *  · update-too-large: 갱신 1건이 크기 상한을 넘음 · rate-limited: 연결의 쓰기 빈도 상한을 넘음
 *  · incomplete: 서버에 없는 편집에 기대어 통째로 반영될 수 없음(보류가 생김) · invalid: 갱신을 읽을 수 없음
 *  · 그 밖: 쓰기 검증(validateUpdate)의 Issue 코드 — 구조 손상 · 참조 무결성
 */
export type RejectReason = 'read-only' | 'frozen' | 'moving' | 'update-too-large' | 'rate-limited' | 'incomplete' | 'invalid' | IssueCode | 'MODEL_SUBTYPE_INVALID' | 'CONFLICT_STATE';
// · MODEL_SUBTYPE_INVALID(T-P5-403 · 계약 domain model-w2 · rules subtypeSaveBlock): 서브타입 칸(sub)을 바꾼 갱신이 하위 목록 검사(self · missing · ref · taken · disc)나
//   전략 전제(noKids · noDisc · noPk)를 어김 — reject.detail = { entityId: 슈퍼타입 id, reason: 그 코드 }. 하위 엔터티를 지우는 것은 거부하지 않는다(스냅샷이 kids를 거른다).
export interface RejectDetail { entityId: string; reason: string }
// · moving(T-P5-103 · ERD-06): 영역 이동 중인 엔터티(원본 · 대상 두 문서의 그 엔터티 · 속성 · 관계)를 건드린 쓰기 — 이동이 끝나거나(넣기 · 되돌리기) 기한이 지나면 풀린다.
//   이동 중 표시는 ServerNotice 'moving'으로 온다. 모르는 클라이언트는 다른 거부와 같이 복구 사본으로 처리하면 된다.

/** 접속 거부 · 연결 끊김 사유 */
export type DenyReason =
  | 'session-invalid' // 쿠키 없음 · 변경 전용 세션 — HTTP 401 AUTH_REQUIRED에 해당
  | 'session-expired' // 세션 행 없음 · 유휴 · 절대 만료
  | 'session-revoked' // 회수(rev) · 계정 중지 · 세션 행 삭제(로그아웃 · 토큰 교체)
  /**
   * 사용 기한(until)이 지난 계정(T-P4-305 · F-1239) — 닫는 코드는 session-revoked와 같은 4401. 중지와 겹치면 session-revoked가 먼저다.
   * worker 만료 처리(D-148: rev + 1 · 세션 행 삭제)로 닫힐 때도 이 사유다. 다시 붙어도 열리지 않는다(세션 행이 없으면 session-expired).
   * 이 사유를 모르는 클라이언트는 session-revoked와 같이 다루면 된다(편집 멈춤 · 다시 로그인).
   */
  | 'account-expired'
  | 'role-changed' // 역할 · 담당이 바뀌어 회수됐지만 이 시스템을 여전히 편집할 수 있음(F-804 · @neodb/domain COLLAB_ROLE_CHANGED) — 다시 로그인하면 이어서 편집
  | 'not-found' // 문서 이름 형식 밖 · 없는 영역 · 지운 영역 · 없는 버전 · 조회 범위 밖 — 모두 같은 답(존재 숨김 §13.2)
  | 'unsupported-sync-type' // 받지 않는 동기화 하위형
  | 'rate-limited' // 빈도 상한을 짧은 시간에 거듭 넘음
  | 'owner-conflict' // 다른 쓰기 주인이 같은 문서에 저장함 — 다시 붙으면 DB에서 새로 적재
  | 'server-shutdown' // 서버가 내려감 — ACK 없는 편집은 다시 보낸다
  | 'load-failed' // 문서를 적재할 수 없음(지원하지 않는 schemaVer 등)
  /**
   * 결재 중(review) 버전의 열람 범위 밖(§13.2 — 결재 중 = 신청자 · 결재선만, T-P2-602c). 조회 범위 안이라 존재는 숨기지 않는다:
   * 클라이언트는 이 사유를 받으면 다시 붙지 말고 마지막 확정본(이전 확정 버전)을 보여 준다. 반려 · 회수로 edit가 되면 다시 열 수 있다.
   */
  | 'review-hidden';

/** 서버 → 클라이언트 알림 */
export type ServerNotice =
  /** 접속 직후 그 연결에만 — 서버가 이 문서 연결에 붙인 id */
  | { t: 'hello'; conn: string }
  /** 저장 ACK — 이 연결의 쓰기 메시지 n건이 내구 저장됨(커밋 뒤). seq = 그 저장 뒤 문서의 마지막 순번 */
  | { t: 'ack'; seq: number; n: number }
  /**
   * 쓰기 거부 — 반영하지 않음(§13.1 ‘거부’ 1). seq = 그때 서버의 마지막 저장 순번 · sv = 서버 상태 벡터(base64 — Y.encodeStateVector):
   * 클라이언트는 Y.encodeStateAsUpdate(로컬, sv)로 서버에 들어가지 못한 편집을 떼어 복구 사본으로 옮기고 문서를 다시 받는다.
   * issues = 검증 거부일 때 손상 위치
   */
  | { t: 'reject'; reason: RejectReason; seq: number; sv: string; issues?: { code: IssueCode; path: string }[]; detail?: RejectDetail }
  /** 보정 트랜잭션 — 합쳐져 생긴 참조 손상을 서버가 고침(관계를 같은 grp로 제자리 지움). ids = 지운 관계 id */
  | { t: 'fixed'; ids: string[]; grp: string }
  /** 저장이 오래 실패해 문서를 조회 전용으로 잠금 — ACK 없는 편집은 복구 사본으로 */
  | { t: 'save-failed' }
  /**
   * 문서 상태 · 이 연결의 쓰기 가능 여부(접속 직후 · 바뀔 때).
   * frozen(T-P2-602c) = 확정 신청 고정 중(state는 edit 그대로 — 고정 동안 쓰기는 reject 'frozen'). 고정 · 해제 때 모든 연결에 다시 온다. 없으면 false로 본다.
   * review(결재 중)는 state: 'review'로 온다 — 열람 범위 안 연결(신청자 · 결재선)만 남고 모두 readOnly, 범위 밖은 'review-hidden'으로 닫힌다.
   */
  | { t: 'state'; state: DocState; readOnly: boolean; frozen?: boolean; /** 영역 정리로 조회 전용(F-1837 · D-194) — off = 사용 중지 · deleted = 삭제(30일 보관). 없으면 정리 아님 */ areaClosed?: 'off' | 'deleted' }
  /**
   * 서버 묶음 반영(T-P2-403b) — 서버가 한 트랜잭션으로 적용한 묶음(가져오기 · 가져오기 취소 · 표준 맞추기)이 문서에 반영됨.
   * 내용은 보통 갱신으로 함께 온다. kind = 묶음 종류(batch-protocol BatchKind) · changeBatchId = model.change_batches id · seqTo = 그 묶음의 마지막 순번.
   * 캔버스(T-P2-406)는 이 알림으로 ‘다른 사람이 가져옴’ 표시 · 되돌리기 목록을 고친다.
   * kind checkpoint_restore(T-P2-406kc) = 작업본 시점으로 되돌리기. mode(그 종류만) = pick 선택 되돌리기 · all 전체 되돌리기 —
   *   all이면 접속 중인 공동 편집자 화면이 ‘<모델> v<n> — 작업본 전체 되돌리기’ 토스트를 띄운다(BH-522 · 문구는 406r 연결 작업이 화면에서 만든다).
   * 받는 쪽은 모르는 kind를 일반 묶음 반영으로 처리한다(D-051 ③과 같은 꼴 — 새 종류가 생겨도 화면이 깨지지 않게).
   */
  | { t: 'batch'; kind: 'import_excel' | 'import_ddl' | 'import_dbcat' | 'restore' | 'bulk' | 'checkpoint_restore' | 'move' | 'move_out' | 'move_in' | 'move_revert' | 'move_follow' | 'lib_flag' | 'area_retype' | 'area_clone' | 'area_revert'; changeBatchId: string; seqTo: number; mode?: 'pick' | 'all' }
  /**
   * 엔터티 영역 이동 중 표시(T-P5-103 · ERD-06) — on: true = 이동 시작(원본에서 뺌 — 원본 · 대상 문서 모두), false = 끝(대상에 넣음 · 원본 되돌림 · 기한 지남).
   * entity = 그 문서에서의 엔터티 id(원본 = 원본 id · 대상 = 넣을 id). 이동 중 그 엔터티를 건드린 쓰기는 reject 'moving'.
   * 이동(move_out · move_in)은 서버 묶음이라 이 사람의 되돌리기 대상이 아니다 — 화면은 batch 알림(kind move_*)에서 되돌리기 경계를 만든다(createModelUndo.clear).
   */
  | { t: 'moving'; entity: string; on: boolean; moveKey: string }
  /**
   * 반영 순번(T-P2-406s · D-065) — 이 알림 앞까지 이 연결로 받은 Y 갱신(첫 동기화 SyncStep2 포함)을 모두 반영하면, 그 문서는 서버 저장 순번 seq까지
   * 저장된 내용을 빠짐없이 담는다(seq 뒤 아직 저장 중인 갱신을 더 담을 수는 있다 — 그만큼은 seq 뒤 변경으로 검사되므로 안전 쪽).
   * 보내는 때: 첫 동기화 응답 직후(그 연결에만) · 저장 커밋 뒤(갱신이 저장된 때마다 — 묶어 저장하면 마지막 순번 하나) · 서버 묶음(batch) 반영 뒤.
   * 서버는 쌓인 Y 갱신 방송을 먼저 내보낸 뒤 이 알림을 보낸다(같은 WS 순서). 저장이 끝난 순번만 · 열람이 허용된 열린 연결에만(닫은 연결 · review-hidden 제외).
   * 클라이언트는 trackAppliedSeq로 보관해 시점 비교 · 전체 되돌리기의 baseSeq로 쓴다. 모르는 클라이언트는 무시한다(하위 호환).
   */
  | { t: 'seq'; seq: number };

/** 알림에서 반영 순번을 꺼낸다 — seq 알림의 음 아닌 정수만(ack · batch · reject의 seq는 반영 순번이 아니다). 그 밖은 null */
export function appliedSeqOf(n: ServerNotice | null): number | null {
  return n !== null && n.t === 'seq' && Number.isSafeInteger(n.seq) && n.seq >= 0 ? n.seq : null;
}

/** stateless 이벤트를 내는 것(@hocuspocus/provider HocuspocusProvider) — 의존성 없이 모양만 */
export interface StatelessSource {
  on(event: 'stateless', fn: (e: { payload: string }) => void): unknown;
  off(event: 'stateless', fn: (e: { payload: string }) => void): unknown;
}

/** 이 연결로 브라우저가 반영한 서버 저장 순번 — 아직 seq 알림을 받지 않았으면 null */
export interface AppliedSeq {
  readonly seq: number | null;
  dispose(): void;
}

/**
 * 반영 순번 보관(T-P2-406s) — provider의 stateless 이벤트에서 seq 알림만 골라 가장 큰 값을 둔다(Y 내용은 사라지지 않으므로 큰 값이 그대로 참).
 * provider(= 그 Y.Doc)마다 하나 — 문서를 새 Y.Doc으로 다시 받으면 새로 만든다. onChange = 값이 커질 때마다.
 */
export function trackAppliedSeq(src: StatelessSource, onChange?: (seq: number) => void): AppliedSeq {
  let seq: number | null = null;
  const fn = (e: { payload: string }): void => {
    const s = appliedSeqOf(parseNotice(e.payload));
    if (s === null || (seq !== null && s <= seq)) return;
    seq = s;
    onChange?.(s);
  };
  src.on('stateless', fn);
  return {
    get seq() { return seq; },
    dispose: () => { src.off('stateless', fn); },
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VER = /^[1-9][0-9]{0,8}$/;

export function docName(areaId: string, ver: number): string {
  const a = areaId.toLowerCase();
  if (!UUID.test(a)) throw new Error(`업무 영역 id 형식이 아닙니다: ${areaId}`);
  if (!Number.isInteger(ver) || !VER.test(String(ver))) throw new Error(`버전 형식이 아닙니다: ${ver}`);
  return `model:${a}:${ver}`;
}

/** 문서 이름 → 영역 · 버전. 형식 밖 · 정규형 아님(대문자)이면 null(서버는 not-found로 답한다) */
export function parseDocName(name: string): { areaId: string; ver: number } | null {
  // 정규형(소문자 UUID)만 — 대소문자 변형을 받으면 같은 영역 · 버전이 다른 Y.Doc으로 열린다(수정 1 TP2403-05)
  const m = /^model:([0-9a-f-]{36}):([0-9]+)$/.exec(name);
  if (!m) return null;
  const areaId = m[1]!.toLowerCase();
  if (!UUID.test(areaId) || !VER.test(m[2]!)) return null;
  return { areaId, ver: Number(m[2]) };
}

/** 알림을 읽는다 — 형식이 맞지 않으면 null */
export function parseNotice(payload: string): ServerNotice | null {
  try {
    const v = JSON.parse(payload) as { t?: unknown } | null;
    return v && typeof v === 'object' && typeof v.t === 'string' ? (v as ServerNotice) : null;
  } catch {
    return null;
  }
}
