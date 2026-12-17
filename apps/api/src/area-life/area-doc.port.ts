/**
 * 업무 영역 옮기기 · 복제가 작업본(collab Yjs 문서)을 고치는 포트(T-P6-202 · D-185).
 * 지금 collab RPC에는 컬럼 타입 바꾸기 · 영역 참조 다시 잇기 · 문서 복사 경로가 없다 — 뒤 작업(T-P6-303: model-doc BATCH_KINDS area_retype · area_relink · area_clone
 * + collab RPC)이 실제 구현을 이 포트 자리에 끼운다. 연결 자리는 한 곳(area-life.module.ts의 AREA_DOC_PORT provider — areaDocPortFromEnv).
 * 포트가 없는 동안: 작업본 변경이 필요 없는 옮기기(변환 0 · 다시 이음 0)는 그대로 하고, 변경이 필요한 옮기기 · 복제 · 모두 처리는
 * 트랜잭션 전에 503 SERVER_UNAVAILABLE(detail.reason = area_doc_pending)로 막는다(DB · 감사 바꾸지 않음).
 *
 * 호출 규칙: api는 영역 행을 잠근 트랜잭션 안에서 부르고, 포트가 던지면(AreaDocPortError 포함) 트랜잭션 전체를 되돌린다(Y-02 — 작업본 · 영역 행이 함께).
 * 포트 구현은 requestKey로 멱등이어야 한다(같은 키 재요청 = 첫 결과). 결과 수가 요청과 다르면 api는 받은 수를 응답 · 감사에 쓴다.
 */
export const AREA_DOC_PORT = Symbol('AREA_DOC_PORT');

/** 속성 하나의 타입 바꾸기 — 대상 DBMS 매핑으로 바꾼 값(len · scale null = 칸 지움) */
export interface AreaRetype { entityId: string; attrId: string; type: string; len: number | null; scale: number | null }
/** 참조 다시 잇기 — 이 문서의 참조 엔터티 중 ref.area = from인 것을 to(이름 toName · 참조 버전 0 · 대기 — Y-03)로 */
export interface AreaRelink { from: string; to: string; toName: string }
export interface AreaDocRef { areaId: string; ver: number }

/** 옮기기: 같은 문서(영역 id 그대로)에 타입 바꾸기 + 참조 다시 잇기를 한 묶음으로 */
export interface AreaRetypeRequest { requestKey: string; doc: AreaDocRef; retype: AreaRetype[]; relink: AreaRelink[]; actor: { id: string; name: string } }
export interface AreaRetypeReply { converted: number; relinked: number }

/**
 * 복제: from 문서의 지금 내용을 to(새 영역 v1 · edit, 비어 있음)에 복사 — 복사본에 retype · relink를 적용하고,
 * dropRefsTo의 영역을 가리키는 참조 엔터티(와 그 엔터티에 닿는 관계 · 보기 자리)는 빼고 넣는다
 */
export interface AreaCloneRequest {
  requestKey: string; from: AreaDocRef; to: AreaDocRef; retype: AreaRetype[]; relink: AreaRelink[]; dropRefsTo: string[]; actor: { id: string; name: string };
}
export interface AreaCloneReply { converted: number; relinked: number; dropped: number }

export interface AreaDocPort {
  retype(req: AreaRetypeRequest, requestId: string): Promise<AreaRetypeReply>;
  cloneDoc(req: AreaCloneRequest, requestId: string): Promise<AreaCloneReply>;
}

/** 포트 실패(거절 · 전송) — api는 409 CONFLICT_STATE(area_doc_failed)로 답하고 트랜잭션을 되돌린다 */
export class AreaDocPortError extends Error {
  constructor(message: string, readonly reason: string = 'area_doc_failed') { super(message); }
}

/**
 * 포트 연결 자리 — 지금은 늘 null(collab 경로 없음). 시험은 모듈의 AreaDocPortRef.port에 가짜 포트를 넣는다.
 * T-P6-303이 COLLAB_RPC 환경값으로 실제 HTTP 포트를 만들어 돌려주게 바꾼다.
 */
export function areaDocPortFromEnv(_env: NodeJS.ProcessEnv = process.env): AreaDocPort | null {
  return null;
}

/** 모듈 provider 값 — 서비스는 부를 때마다 ref.port를 본다(시험이 바꿔 끼울 수 있게) */
export class AreaDocPortRef {
  constructor(public port: AreaDocPort | null) {}
}
