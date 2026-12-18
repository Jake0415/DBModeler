/**
 * collab 묶음 종류 `bulk` payload · 응답 확장(T-P2-503 공통 설계) — **가짜 포트 기간의 사본**.
 * 주인은 @neodb/model-doc batch-protocol.ts(공동 편집 — T-P2-503c)다. 503c가 병합되면 그 형(BulkAlignPayload · BatchReply.review · applied)으로 바꾸고 이 파일을 지운다.
 * 모양은 지시서 T-P2-503.md ‘공통 설계’ 그대로 — domain 형과 구조가 같다(StdAlignField · StdAlignValue · JudgeBasis).
 */
import type { JudgeBasis, StdAlignField, StdAlignItemKind, StdAlignValue, StdAlignWizardAction } from '@neodb/domain';
import type { BatchReply, BatchReviewItem, TermSig } from '@neodb/model-doc';

export interface BulkAlignItem {
  itemId: string;
  kind: StdAlignItemKind;
  entityId: string;
  /** domain STD_ALIGN_MODEL_ACTIONS 중 하나 또는 name_only(용어 자동분석) */
  action: StdAlignWizardAction;
  /** pick.was 그대로(alignWatch 키 전부) — collab build가 최신 문서로 다시 견준다(필드 단위 · 최종) */
  was: Partial<Record<StdAlignField, StdAlignValue>>;
  /** alignChanges 결과 fields의 after만(실제로 바뀌는 필드) */
  set: Partial<Record<StdAlignField, StdAlignValue>>;
  /** (선택 · F-052) 자식 FK가 기대는 위쪽 속성 — collab이 그중 하나라도 재검토로 남기면 이 항목도 남긴다(묶음 단위) */
  needs?: Array<{ entityId: string; itemId: string }>;
  /** (선택 · T-P6-302c · D-188 4항 보정) set.term 용어의 참조 서명 — 적용 트랜잭션 안에서 readTermSigSources + termSigHash(주인 형 model-doc BulkAlignItem.sig와 같음) */
  sig?: TermSig;
}

export interface BulkAlignPayload {
  /** 체크포인트 이름 — ‘표준 맞추기 적용 직전 · n건’(목업 standardize.html 446줄) */
  label: string;
  /** 미리보기 기준 — collab check가 judge_gens와 세 세대를 견준다(다르면 stale) */
  basis: JudgeBasis;
  items: BulkAlignItem[];
}

/** bulk 응답 확장(503c) — review = collab이 최신 문서에서 다시 본 바뀜 · 사라짐, applied = 실제로 쓴 항목 수. 503c 전 응답에는 없다 */
export type BulkReply = BatchReply & { review?: BatchReviewItem[]; applied?: number };
