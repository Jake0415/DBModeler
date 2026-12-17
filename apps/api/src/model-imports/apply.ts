/**
 * 가져오기 적용 — 초안 + 계획 → 모델 문서 변경(T-P2-302 할 일 8, D-038).
 * ㉠ 새 영역(W1 기본): 영역 · 모델 버전 행이 같은 트랜잭션에서 처음 생겨 collab 방이 있을 수 없다 → API가 createDoc + 추가 상태를
 *    seq 0 before_import 체크포인트 · seq 1 갱신으로 직접 쓴다(쓰기 주인 원칙의 좁은 예외 — D-038 ③-㉠). collab은 방을 열 때 체크포인트부터 읽는다.
 * ㉡ 기존 영역 · 항목 단위 취소: collab만 쓴다 → ModelApplyPort(403b 끝점 어댑터). 403b 전에는 포트가 없어 409 CONFLICT_STATE.
 */
import * as Y from 'yjs';
import type { ModelDefDraft, ModelDefPlan } from '@neodb/domain';
import { buildImport, createDoc, type BatchFailure, type BatchReply, type BatchRequest, type ImportStdMark } from '@neodb/model-doc';
import type { PlanEntity } from '@neodb/rules';

/** 적용 결과 — 만든 항목 id(가져오기 취소 대상) · 기존 항목에 이은 관계 id · 수 */
export interface BuiltImport {
  createdIds: string[];
  linkedRelIds: string[];
  counts: { tables: number; columns: number; relations: number; revived: number };
}

/** collab 묶음 적용 결과 — ok · 실패(상태 + 계약 본문) · 결과 불명(시간 초과 · 연결 끊김 · 503 · 모양 틀림 — 서비스가 DB로 확인) */
export type CollabBatchOutcome =
  | { kind: 'ok'; reply: BatchReply }
  | { kind: 'failed'; status: number; failure: BatchFailure | null }
  | { kind: 'unknown'; why: 'timeout' | 'network' | 'unavailable' | 'malformed' };

/**
 * collab 쓰기 주인 이음매(T-P2-403b — collab-apply.client.ts가 구현). 경로 · 요청 · 응답 · 상태 대응 · 재시도 계약은 @neodb/model-doc batch-protocol.ts.
 * 부르는 쪽은 DB 트랜잭션 · 풀 연결을 잡은 채 기다리지 않는다(F-422 — collab 트랜잭션이 같은 버전 행의 외래 키 확인을 기다리면 두 프로세스 교착).
 */
export interface ModelApplyPort {
  send(areaId: string, ver: number, req: BatchRequest): Promise<CollabBatchOutcome>;
}

export const MODEL_APPLY_PORT = Symbol('MODEL_APPLY_PORT');

/**
 * 새 영역 문서 — 빈 문서(meta) 상태(체크포인트 seq 0)와 가져온 내용 갱신(seq 1). 계획의 add 테이블 · new · take 관계만.
 * 문서 쓰기는 공용 빌더(@neodb/model-doc buildImport — collab 기존 영역 경로와 같은 함수, T-P2-403b 할 일 3 · F-417)가 한다.
 * otherEntities = 다른 영역 부모 엔터티(계획 입력의 확정본 — 속성을 참조 엔터티로 옮긴다).
 */
export function buildNewAreaDoc(o: {
  systemCode: string; areaId: string; ver: number; batchId: string;
  draft: ModelDefDraft; plan: ModelDefPlan; otherEntities: ReadonlyMap<string, PlanEntity>;
  /** 속성 표준 판정(importStdKey(논리명, 물리명) → { s, term? } — std-est loadImportStd, T-P5-G6F6 · D-181 · D-182). 없으면 s · term을 쓰지 않는다 */
  std?: Readonly<Record<string, ImportStdMark>>;
}): { before: Uint8Array; update: Uint8Array; built: BuiltImport } {
  const doc = createDoc({ systemCode: o.systemCode, area: o.areaId, ver: o.ver });
  const before = Y.encodeStateAsUpdate(doc);
  const sv = Y.encodeStateVector(doc);
  // 분류 · FK 깊이별 배치는 빌더가 목업 import · import-excel build대로 쓴다(T-P5-G6F6 · D-178)
  const r = buildImport(doc, { batchId: o.batchId, draft: o.draft, plan: o.plan, otherEntities: o.otherEntities, reviveEntities: {}, ...(o.std ? { std: o.std } : {}) });
  if (r.review.length) throw new Error('새 영역 가져오기에 재검토 항목이 있습니다: ' + JSON.stringify(r.review));
  return { before, update: Y.encodeStateAsUpdate(doc, sv), built: { createdIds: r.createdIds, linkedRelIds: r.linkedRelIds, counts: r.counts } };
}
