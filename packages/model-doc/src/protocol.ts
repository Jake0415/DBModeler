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
export type RejectReason = 'read-only' | 'frozen' | 'update-too-large' | 'rate-limited' | 'incomplete' | 'invalid' | IssueCode;

/** 접속 거부 · 연결 끊김 사유 */
export type DenyReason =
  | 'session-invalid' // 쿠키 없음 · 변경 전용 세션 — HTTP 401 AUTH_REQUIRED에 해당
  | 'session-expired' // 세션 행 없음 · 유휴 · 절대 만료
  | 'session-revoked' // 회수(rev) · 계정 중지 · 사용 기한 지남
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
  | { t: 'reject'; reason: RejectReason; seq: number; sv: string; issues?: { code: IssueCode; path: string }[] }
  /** 보정 트랜잭션 — 합쳐져 생긴 참조 손상을 서버가 고침(관계를 같은 grp로 제자리 지움). ids = 지운 관계 id */
  | { t: 'fixed'; ids: string[]; grp: string }
  /** 저장이 오래 실패해 문서를 조회 전용으로 잠금 — ACK 없는 편집은 복구 사본으로 */
  | { t: 'save-failed' }
  /**
   * 문서 상태 · 이 연결의 쓰기 가능 여부(접속 직후 · 바뀔 때).
   * frozen(T-P2-602c) = 확정 신청 고정 중(state는 edit 그대로 — 고정 동안 쓰기는 reject 'frozen'). 고정 · 해제 때 모든 연결에 다시 온다. 없으면 false로 본다.
   * review(결재 중)는 state: 'review'로 온다 — 열람 범위 안 연결(신청자 · 결재선)만 남고 모두 readOnly, 범위 밖은 'review-hidden'으로 닫힌다.
   */
  | { t: 'state'; state: DocState; readOnly: boolean; frozen?: boolean }
  /**
   * 서버 묶음 반영(T-P2-403b) — 서버가 한 트랜잭션으로 적용한 묶음(가져오기 · 가져오기 취소 · 표준 맞추기)이 문서에 반영됨.
   * 내용은 보통 갱신으로 함께 온다. kind = 묶음 종류(batch-protocol BatchKind) · changeBatchId = model.change_batches id · seqTo = 그 묶음의 마지막 순번.
   * 캔버스(T-P2-406)는 이 알림으로 ‘다른 사람이 가져옴’ 표시 · 되돌리기 목록을 고친다.
   * kind checkpoint_restore(T-P2-406kc) = 작업본 시점으로 되돌리기. mode(그 종류만) = pick 선택 되돌리기 · all 전체 되돌리기 —
   *   all이면 접속 중인 공동 편집자 화면이 ‘<모델> v<n> — 작업본 전체 되돌리기’ 토스트를 띄운다(BH-522 · 문구는 406r 연결 작업이 화면에서 만든다).
   * 받는 쪽은 모르는 kind를 일반 묶음 반영으로 처리한다(D-051 ③과 같은 꼴 — 새 종류가 생겨도 화면이 깨지지 않게).
   */
  | { t: 'batch'; kind: 'import_excel' | 'restore' | 'bulk' | 'checkpoint_restore'; changeBatchId: string; seqTo: number; mode?: 'pick' | 'all' };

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
