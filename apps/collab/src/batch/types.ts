// 서버 묶음 종류 처리기 계약(T-P2-403b 할 일 2). 503c(표준 맞추기)는 'bulk' 처리기(kinds/bulk.ts)를 더했다.
//  build      — 작업용 사본(지금 문서의 복제) 위에서 묶음 내용을 쓴다(한 Y 트랜잭션 권장). review가 있으면 공통 흐름이 409 plan_changed로 답한다.
//  watch      — 동료 편집 보호(§13.1 316줄) 대상 키(안정 id → 종류). 공통 흐름이 트랜잭션 안에서 baseSeq 뒤 item_changes와 맞춘다.
//  replay     — 같은 requestKey의 첫 결과(DB 근거 — 멱등 재응답). 없으면 null.
//  check      — 트랜잭션 안(업무 행 잠금 뒤)에서 업무 상태가 요청 기대값과 같은지. 다르면 BatchError('stale').
//  businessTx — 같은 트랜잭션에서 업무 상태를 바꾼다(가져오기 묶음 행 · 원래 묶음의 undone_by 등).
//  prepare    — (선택 · T-P2-406kc) build가 쓸 문서 밖 자료를 DB에서 미리 읽는다(문서 적재 · 쓰기 문 닫기 전 — build는 동기라서). 결과는 build 넷째 인자로 온다.
import type * as Y from 'yjs';
import type { BatchKind, BatchReply, BatchRequest, BatchReviewItem, ValidateOptions } from '@neodb/model-doc';
import type { Db, DbTx } from '@neodb/db';

export type ReviewKind = BatchReviewItem['kind'];

/** 묶음이 겨냥한 문서(영역 · 버전) — 재응답이 첫 요청과 같은 문서인지 견주는 근거 */
export interface BatchWhere {
  areaId: string;
  ver: number;
}

export interface BatchCtx {
  areaId: string;
  ver: number;
  /** 새 change_batches id(grp · 감사에 쓴다) */
  changeBatchId: string;
  /** 묶음 시각(ISO) */
  at: string;
}

export interface BuildResult {
  createdIds: string[];
  linkedRelIds: string[];
  review: BatchReviewItem[];
  /** 동료 편집 보호 대상 — 안정 id → 종류 */
  watch: Map<string, ReviewKind>;
  /** 이 키가 baseSeq 뒤 바뀌었을 때의 이유(없으면 'changed') */
  whyOf?: (id: string) => BatchReviewItem['why'];
  fileHash: string | null;
  checkpointLabel: string | null;
  /** (선택 · checkpoint_restore = 적용한 비교 행 수 · bulk = 쓴 항목 수) — 응답 applied · 감사 after.applied */
  applied?: number;
  /**
   * (선택 · bulk — T-P2-503c) 적용하지 않고 남긴 항목(최신 문서에서 비교 필드가 바뀜 changed · 사라짐 gone). review와 달리 묶음을 막지 않고 응답 review로 나간다.
   * 있으면(빈 목록 포함) 응답에 review 칸이 붙는다.
   */
  skipped?: BatchReviewItem[];
  /** (선택 · T-P6-303) 영역 작업본 변경 결과 수 — 응답 areaDoc · 감사 after.areaDoc */
  areaDoc?: { converted: number; relinked: number; dropped: number };
  /** (선택) 감사 after에 더할 칸(결과 칸 changeBatchId · seqFrom · seqTo보다 먼저) */
  auditAfter?: Record<string, unknown>;
  /** (선택) batch 알림에 더할 칸(checkpoint_restore mode — BH-522) */
  notice?: { mode?: 'pick' | 'all' };
  /** (선택 · checkpoint_restore mode all) 커밋과 함께 outbox model.restore_all — label = 되돌린 시점 이름(T-P3-704 F-811) */
  restoreAll?: { label: string };
  /**
   * (선택 · F-1701) 이 묶음이 다른 영역에서 승계한 엔터티 id — 그 속성의 보안 값 바뀜은 속성마다 보안 감사(직접 지정 · 되돌림)가 아니라
   * 묶음 감사 after.secInherited에 남긴다(move_in이 실체화한 참조 사본은 기존 속성 ID를 재사용해 ‘앞에 있던 속성’으로 보이므로).
   */
  secInherited?: readonly string[];
  /** (선택 · T-P5-103 이동) 쓰기 검증 선택 — move_in refPromote · move_follow refRepoint */
  validate?: ValidateOptions;
  /**
   * (선택 · T-P5-103 이동) 커밋 뒤 이동 막기 — hold = 두 문서에서 그 엔터티 편집을 막는다(move_out), release = 푼다(move_in · move_revert).
   * 문서는 영역 · 버전(공통 흐름이 문서 이름으로 바꿔 등록 · moving 알림).
   */
  moveHold?: { key: string; docs: Array<{ areaId: string; ver: number; entity: string; keys: string[] }>; ttlMs?: number } | { key: string; release: true };
}

/** (T-P5-103) 공통 흐름이 build 전에 읽어 주는 다른 문서 — 이동은 원본 · 대상 두 문서를 본다 */
export interface ExtraDocRef { areaId: string; ver: number }

export interface BatchKindHandler {
  kind: BatchKind;
  checkpointKind: 'before_import' | 'before_restore' | 'before_bulk';
  /** change_batches.kind(move = T-P5-103 영역 이동, 마이그레이션 0043) */
  batchKind: 'import_excel' | 'import_ddl' | 'import_dbcat' | 'restore' | 'bulk' | 'move';
  /** (선택 · T-P5-103 move_out) baseSeq가 문서의 지금 순번과 다르면 409 stale(원본 저장 확인 — 관련 없는 편집이라도) */
  strictBaseSeq?: boolean;
  /**
   * (선택 · T-P5-103 수정 1 TP5103-01 — move_revert만) 시스템 복구 — 실행자 재검사(권한 · 세션)와 판 고정(확정 신청 고정 — DB 칸 · 메모리 고정)을 보지 않는다.
   * 이미 커밋된 같은 이동 키의 빼기 묶음을 되살리는 일이라(check가 그 묶음 · 영역을 DB로 확인) 빼기 뒤 권한이 회수되거나 판이 고정돼도 엔터티를 잃지 않게.
   * 업무 상태(edit 아님 · 확정 · 삭제)는 그대로 본다.
   */
  systemRecovery?: boolean;
  /**
   * (선택 · 수정 1 TP6G7B-03) 이미 쓰던 내용을 옮기기 · 복제 · 되살리기만 하는 묶음(엔터티 영역 이동 · 영역 옮기기 · 복제 작업본) — 중지 타입 새로 쓰기 판정을 하지 않는다.
   * 쓰는 곳이 있는 타입은 사용 중지되지 않으므로(api usedAnywhere) 옮기는 내용에 중지 타입이 새로 생길 수 없고, 옮긴 축약명(D-110 — 이미 쓰던 곳은 그대로) 때문에 이동이 막히면 안 된다.
   * 그 밖의 묶음(시점 되돌리기 · 지운 항목 되살리기 · 가져오기 · 표준 맞추기 · 라이브러리 표시)은 사용자 저장과 같이 types.rules 공유 잠금 아래에서 판정한다(batch/tx.ts)
   */
  keepsTypes?: boolean;
  /** (선택 · T-P6-303) 실행자 재검사 권한 — 기본 model.edit(그 시스템). 영역 옮기기 · 복제 작업본 묶음(area_retype · area_clone)은 area.manage */
  actorPerm?: 'model.edit' | 'area.manage';
  /**
   * (선택 · T-P5-103) build 전에 읽을 다른 문서 — 공통 흐름이 적재(또는 적재된 것)한 상태의 복제를 build의 prepared.docs로 넘긴다(문서 이름 → Y.Doc).
   * 없는 영역 · 버전은 빠진다(처리기가 not_found로 답한다).
   */
  extraDocs?(req: BatchRequest): ExtraDocRef[];
  /** change_batches.request_key에 req.requestKey를 쓴다(0015 — 멱등 재응답 근거가 그 칸인 종류만: checkpoint_restore · bulk) */
  recordRequestKey?: boolean;
  /**
   * at = 이 요청의 영역 · 버전(TP5403-02 — 첫 요청과 같은 문서인지 견줄 때). 수정 2: 필수 — 사전 조회(replayWithin)와 저장 트랜잭션 안(runBatchTx)의
   * 모든 재응답 호출이 넘긴다(타입으로 강제). 같은 키의 첫 요청이 사전 조회 뒤 커밋돼도 다른 문서 요청에 첫 결과를 돌려주지 않게.
   */
  replay(q: DbTx, req: BatchRequest, at: BatchWhere): Promise<BatchReply | null>;
  prepare?(q: Db, req: BatchRequest, ctx: { areaId: string; ver: number }): Promise<unknown>;
  /** move_in — 대상 버전을 잠근 저장 트랜잭션에서 앞선 이동 결과를 읽는다. */
  prepareTx?(tx: DbTx, req: BatchRequest, at: BatchWhere): Promise<unknown>;
  build(doc: Y.Doc, req: BatchRequest, ctx: BatchCtx, prepared?: unknown): BuildResult;
  check(tx: DbTx, req: BatchRequest, ctx: BatchCtx): Promise<void>;
  businessTx(tx: DbTx, req: BatchRequest, ctx: BatchCtx & { seqFrom: number; seqTo: number }): Promise<void>;
  /** (선택) 동료 편집 보호에 걸린 항목의 이유를 DB 기록으로 다시 본다(restore — F-649) */
  refineReview?(tx: DbTx, req: BatchRequest, ctx: BatchCtx, review: BatchReviewItem[]): Promise<BatchReviewItem[]>;
  /** (선택) 시스템 잠금 아래에서 문서 밖 최신 상태로 다시 판정(예: import_excel 시스템 전체 이름 충돌 — TP2403b-03). 항목이 있으면 409 plan_changed */
  guard?(tx: DbTx, req: BatchRequest, ctx: BatchCtx): Promise<BatchReviewItem[]>;
}

/**
 * 커밋 결과 불명(TP2403b-01) — 트랜잭션 본문은 끝났는데 COMMIT 응답을 받지 못했다(연결 끊김 등). DB가 커밋했을 수도 있다.
 * 공통 흐름은 쓰기 문을 닫은 채 저장 행을 확인해 문서에 반영하고, 확인할 수 없으면 그 문서를 무효화(DB에서 다시 적재)한다.
 */
export class CommitUnknownError extends Error {
  constructor(override readonly cause: unknown) {
    super(`커밋 결과 불명 — ${(cause as Error)?.message ?? String(cause)}`);
  }
}

/** 묶음 실패 — 공통 흐름이 HTTP 상태(BATCH_HTTP)로 답한다 */
export class BatchError extends Error {
  constructor(
    readonly code: import('@neodb/model-doc').BatchErrorCode,
    readonly extra: { review?: BatchReviewItem[]; issues?: { code: string; path: string }[]; ownerConflict?: boolean } = {},
    message?: string,
  ) {
    super(message ?? code);
  }
}

