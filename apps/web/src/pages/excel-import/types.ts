/**
 * 사전 엑셀 일괄 응답 모양 — 생성 타입(@neodb/api-client, 계약 dict-batch 조각 → api:generate) 그대로 다시 내보낸다(F-987).
 * 손으로 쓴 모양은 두지 않는다 — 계약이 바뀌면 생성 타입이 바뀌고 이 파일을 쓰는 화면 · 시험이 typecheck에서 드러난다.
 * 화면 상태(DictBatch.state = DictBatchState)의 표시 문구는 화면 쪽 대응표(@neodb/domain dictBatchStateLabel)로 바꾼다.
 */
import type { DictBatchFixes } from '@neodb/api-client';

export type {
  DictBatch, DictBatchDetail, DictBatchDoc, DictBatchDocSub, DictBatchEdit, DictBatchFixResult, DictBatchFixes, DictBatchItem, DictBatchPage, DictBatchPlan,
  DictBatchRow, DictBatchRowPage, DictBatchSkip, DictBatchStale, DictBatchState, DictBatchSubmit, DictBatchSubmitResult, DictBatchThree, HeaderColumn, HeaderMap,
} from '@neodb/api-client';

/** 고치기 출처(cell · suggest · auto · replace · pick · choice · undo) — 생성 DictBatchFixes.source */
export type DictBatchFixSource = DictBatchFixes['source'];

/** POST /dict-batches/{id}/verify — 반영된 행을 지금 사전과 견준 결과. 다른 행은 200건까지, 수는 diff가 전부 센다 */
export type { DictBatchVerifyResult } from '@neodb/api-client';
