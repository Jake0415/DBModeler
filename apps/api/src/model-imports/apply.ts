/**
 * 가져오기 적용 — 초안 + 계획 → 모델 문서 변경(T-P2-302 할 일 8, D-038).
 * ㉠ 새 영역(W1 기본): 영역 · 모델 버전 행이 같은 트랜잭션에서 처음 생겨 collab 방이 있을 수 없다 → API가 createDoc + 추가 상태를
 *    seq 0 before_import 체크포인트 · seq 1 갱신으로 직접 쓴다(쓰기 주인 원칙의 좁은 예외 — D-038 ③-㉠). collab은 방을 열 때 체크포인트부터 읽는다.
 * ㉡ 기존 영역 · 항목 단위 취소: collab만 쓴다 → ModelApplyPort(403b 끝점 어댑터). 403b 전에는 포트가 없어 409 CONFLICT_STATE.
 */
import * as Y from 'yjs';
import type { ModelDefDraft, ModelDefPlan } from '@neodb/domain';
import { buildImport, createDoc } from '@neodb/model-doc';
import type { PlanEntity } from '@neodb/rules';

/** 적용 결과 — 만든 항목 id(가져오기 취소 대상) · 기존 항목에 이은 관계 id · 수 */
export interface BuiltImport {
  createdIds: string[];
  linkedRelIds: string[];
  counts: { tables: number; columns: number; relations: number; revived: number };
}

/** 기존 영역 묶음 적용 요청(403b 끝점 입력 — 같은 게이트 · before_import · 한 Y 트랜잭션 · change_batches) */
export interface ModelApplyBatch {
  batchId: string;
  kind: 'import_excel';
  fileHash: string;
  by: string;
  /** 적용할 Y 갱신(서버가 최신 작업본 위에서 만든 것이 아니라, collab이 자기 문서에 같은 함수로 다시 만든다 — 그래서 초안 · 계획을 넘긴다) */
  draft: ModelDefDraft;
  plan: ModelDefPlan;
}

/**
 * collab 쓰기 주인 이음매(T-P2-403b가 구현) — apply(areaId, ver, baseSeq, batch) → 적용한 순번 구간.
 * 403b 끝점 요구: POST {collab}/internal/areas/{areaId}/versions/{ver}/batches · 본문 { baseSeq, batch } ·
 * 응답 200 { seqFrom, seqTo, changeBatchId, createdIds, linkedRelIds } · 409 = 계획을 만든 뒤 작업본이 바뀜(PLAN_CHANGED) · 423 = 결재 중.
 */
export interface ModelApplyPort {
  apply(areaId: string, ver: number, baseSeq: number, batch: ModelApplyBatch): Promise<{ seqFrom: number; seqTo: number; changeBatchId: string; createdIds: string[]; linkedRelIds: string[] }>;
  /** 항목 단위 가져오기 취소(grp = 묶음 id 제자리 지움 + before_restore · restore 묶음) */
  undo(areaId: string, ver: number, seq: number, o: { changeBatchId: string; alsoRemove: string[]; /** 최종 삭제 집합(미리 보기와 같은 계산, TP2302-R1-03) */ removeIds: string[]; by: string }): Promise<{ seqFrom: number; seqTo: number; changeBatchId: string }>;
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
}): { before: Uint8Array; update: Uint8Array; built: BuiltImport } {
  const doc = createDoc({ systemCode: o.systemCode, area: o.areaId, ver: o.ver });
  const before = Y.encodeStateAsUpdate(doc);
  const sv = Y.encodeStateVector(doc);
  const r = buildImport(doc, { batchId: o.batchId, draft: o.draft, plan: o.plan, otherEntities: o.otherEntities, reviveEntities: {} });
  if (r.review.length) throw new Error('새 영역 가져오기에 재검토 항목이 있습니다: ' + JSON.stringify(r.review));
  return { before, update: Y.encodeStateAsUpdate(doc, sv), built: { createdIds: r.createdIds, linkedRelIds: r.linkedRelIds, counts: r.counts } };
}
