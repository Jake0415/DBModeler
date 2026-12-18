// 묶음 적용 RPC 계약(T-P2-403b 할 일 1 · D-038 ③-㉡ · §13.1 · §13.5) — api 어댑터(collab-apply.client.ts)와 collab 끝점(apps/collab/src/batch)이 함께 쓴다.
// 의존성 없는 순수 타입 · 함수. 전송 규칙(포트 · 접두사 · 공유 비밀 헤더 · X-Request-Id · 상수 시간 비교 · 401)은 @neodb/domain collab-rpc.ts(T-P2-602a)를 따른다.
//
// 경로: POST {COLLAB_RPC_PREFIX}/areas/{areaId}/versions/{ver}/batches — 본문 BatchRequest(JSON), 응답 200 BatchReply · 그 밖 BatchFailure.
// 트랜잭션 주인 = collab 묶음 트랜잭션 하나(잠금 → 재검사 → before_* 체크포인트 → 갱신 · 항목 변경 · change_batches → 업무 상태 → 감사 → 커밋).
// api는 DB 트랜잭션 · 풀 연결을 잡은 채 이 호출을 기다리지 않는다(F-422).
//
// 재시도 계약(멱등): 같은 requestKey로 다시 보내면 collab은 다시 적용하지 않고 첫 결과를 replayed: true로 돌려준다.
//   requestKey = batchRequestKey(kind, 가져오기 묶음 id, 보낼 때의 묶음 rev) — import_excel `import_excel:{id}:{rev}` · restore `restore:{id}:undo:{rev}`.
//   근거는 DB다(메모리 캐시 아님): import_excel = 묶음 행 status = applied · rev = 보낸 rev + 1 · change_batch_id → 그 change_batches 행,
//   restore = 묶음 행 status = undone · rev = 보낸 rev + 1 · 원래 묶음의 undone_by → 그 change_batches 행. rev가 다르면 409 stale.
//   bulk(T-P2-503c — 표준 맞추기 적용)는 키를 api가 `bulk:<areaId>:<ver>:<sha256(actorId:Idempotency-Key) 앞 32자>`로 만든다(접두사 'bulk:' · 300자만 검사) ·
//   근거 = model.change_batches.request_key + 그 묶음 감사 after의 { applied, review }(재응답이 같은 값을 돌려준다). 가져오기 묶음 칸은 api가 null로 보낸다(403b 규칙 — null 또는 UUID).
//   checkpoint_restore(T-P2-406kc — 작업본 시점으로 되돌리기)는 키를 api가 @neodb/rules checkpointRestoreRequestKey로 만든다(접두사 'checkpoint_restore:'만 검사) ·
//   근거 = model.change_batches.request_key(0015 — 부분 고유 색인). 가져오기 묶음 칸(expect.importBatchId · importBatchRev)은 null.
// 결과 불명(시간 초과 · 연결 끊김 · 503): api는 묶음 행을 다시 읽어 applied · undone이면 DB에서 성공 응답을 만들고, 아니면 다시 시도할 수 있는 오류로 답한다.
import { areaDocKeyOk, areaDocPayloadOk, isAreaDocKind } from './area-doc.js';
import { isTermSig } from './mark-values.js';
import type { TermSig } from './schema.js';
import { isImportStdMap, type ImportPlanRelation, type ImportPlanTable, type ImportSourceEntity, type ImportStdMark, type ImportTable } from './import-build.js';

/**
 * import_ddl(T-P5-103 · D-161) = DDL 가져오기의 기존 영역 반영 — import_excel과 같은 본문 · 규칙(ImportExcelPayload), change_batches kind import_ddl ·
 * 시점 이름 ‘DDL 가져오기 전 — <파일명>’ · requestKey `import_ddl:{묶음 id}:{rev}`.
 * move(D-161) = api 포트 MODEL_MOVE_PORT의 이동 요청 하나(MoveRequest — 경로 {prefix}/moves, 묶음 경로로는 받지 않는다). collab이 move_out → move_in
 * (실패하면 move_revert) 단계 묶음으로 두 문서에 반영한다.
 * import_dbcat(T-P5-214 · 12-c3-contract §3-3 · §3-4 · D-168 §4) = DB 카탈로그 판의 DB에만 있는 테이블 가져오기 — import_excel과 같은 본문 · 규칙에
 * view { name }(가져온 테이블 보기 ‘가져온 테이블 (DB 카탈로그 <판>)’)을 더한 ImportDbcatPayload. collab이 같은 묶음 안에서 추가한 엔터티로 보기를 만든다.
 * change_batches kind import_dbcat(0044) · 시점 이름 ‘DB 카탈로그 가져오기 전 — <파일명>’ · requestKey `import_dbcat:{묶음 id}:{rev}`.
 */
export const BATCH_KINDS = [
  'import_excel', 'import_ddl', 'import_dbcat', 'restore', 'bulk', 'checkpoint_restore', 'move', 'move_out', 'move_in', 'move_revert', 'move_follow', 'lib_flag',
  // T-P6-303(D-185 · D-186) 영역 옮기기 · 복제 작업본 변경 — 본문 · 함수는 area-doc.ts. 가져오기 묶음 칸 null, 요청 키는 api가 만든다(areaDocKeyOk)
  'area_retype', 'area_clone', 'area_revert',
] as const;
export type BatchKind = (typeof BATCH_KINDS)[number];

/**
 * lib_flag(T-P5-403 · D-169 §7) = 공통 엔터티 라이브러리 등록 · 해제(api 404 modelRegisterLibraryEntity · modelUnregisterLibraryEntity가 원본 영역 작업본에 보낸다).
 * payload { entityId, lib } — lib true면 엔터티 lib 칸 = true, false면 칸을 지운다(true만 저장). requestKey는 api가 만든다(접두사 'lib_flag:' · 300자만 검사 ·
 * 근거 = model.change_batches.request_key). 가져오기 묶음 칸(expect.importBatchId · importBatchRev)은 null. change_batches.kind = bulk · 시점 before_bulk(DB 종류 칸 그대로).
 * 거부(400 bad_request + issues[0].code — 계약 400 VALIDATION_FORMAT reason): deleted = 없거나 지운 엔터티 · ref = 참조 엔터티. 갱신 하나 = 실행 취소 한 번.
 */
export interface LibFlagPayload { entityId: string; lib: boolean }
export const LIB_FLAG_REQUEST_KEY_PREFIX = 'lib_flag:';
/** lib_flag 거부 이유(BatchFailure issues[0].code — path = entities.<entityId>) */
export const LIB_FLAG_REJECT_REASONS = ['deleted', 'ref'] as const;
export type LibFlagRejectReason = (typeof LIB_FLAG_REJECT_REASONS)[number];

/**
 * 엔터티 영역 이동 묶음(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove — 서버 102가 순서대로 부른다):
 *  ① move_out(원본 문서 경로) — 원본에서 빼기(moveOutEntity, grp = 이 묶음의 change_batches id). baseSeq가 원본 문서의 지금 순번과 다르면 409 stale
 *     (원본 저장 확인 source_unsaved). 커밋 뒤 원본 · 대상 두 문서에서 그 엔터티 편집을 막는다(reject 'moving' · 알림 moving on, 기한 COLLAB_MOVE_HOLD_MS).
 *  ② move_in(대상 문서 경로) — 원본 문서의 그 grp 엔터티를 대상에 넣기(moveInEntity · X-03 참조 사본은 실체로). 커밋 뒤 막기를 푼다(moving off).
 *  ③ move_revert(원본 문서 경로) — ②가 실패하면 원본을 그 grp만 되살린다(revertMoveOut). 커밋 뒤 막기를 푼다. ②가 이미 커밋됐으면 409 stale.
 *  ④ move_follow(다른 작업 중 영역 문서 경로) — 그 문서의 참조 사본이 새 원본을 따라간다(followMovedRef). ②가 커밋된 뒤에만(아니면 409 stale).
 * requestKey = moveRequestKey(kind, moveKey[, 문서 영역]) — 멱등 근거 = model.change_batches.request_key(kind move). expect.importBatchId · importBatchRev = null.
 * moveKey는 api가 만든다(예: sha256(actorId:Idempotency-Key) 앞 32자) — 같은 이동의 네 묶음이 같은 값.
 */
export const MOVE_REQUEST_KEY_PREFIX = 'move:';
export const MOVE_KINDS = ['move_out', 'move_in', 'move_revert', 'move_follow'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
export const isMoveKind = (k: unknown): k is MoveKind => (MOVE_KINDS as readonly unknown[]).includes(k);
/** 이동 막기 기한 기본(ms) — COLLAB_MOVE_HOLD_MS. ② · ③이 오지 않아도(api 중단) 이만큼 지나면 풀린다 */
export const MOVE_HOLD_MS_DEFAULT = 60_000;
export interface MoveDocRef { areaId: string; ver: number }
/**
 * fp(선택 · 수정 1 TP5103-02) = 이동 요청 본문 지문(sha256 hex 64자 — from{areaId · ver · baseSeq} · to{areaId · ver} · entityId · 실행자). collab이 change_batches.file_hash에 남기고,
 * 같은 요청 키의 재요청인데 지문(또는 실행자)이 다르면 409 stale(request_key_reused)로 거절한다.
 */
export interface MoveOutPayload { moveKey: string; entityId: string; target: MoveDocRef; fp?: string }
/** outBatchId = ① 응답의 changeBatchId(원본에서 뺄 때의 grp) */
export interface MoveInPayload { moveKey: string; entityId: string; source: MoveDocRef; outBatchId: string; fp?: string }
export interface MoveRevertPayload { moveKey: string; entityId: string; outBatchId: string }
/** from = 원본 영역 · 원본 엔터티 id, to = 대상 영역 · 대상에서의 엔터티 id(② 응답 createdIds[0]) */
export interface MoveFollowPayload { moveKey: string; from: { areaId: string; entityId: string }; to: { areaId: string; entityId: string } }

/**
 * 이동 요청 하나(D-161 — api 포트 MODEL_MOVE_PORT → collab). 경로: POST {COLLAB_RPC_PREFIX}/moves(movePath) · 본문 MoveRequest · 응답 200 MoveReply · 그 밖 BatchFailure(+ step · reverted).
 * from.baseSeq = 원본 저장 확인(지금 원본 문서 순번과 다르면 409 stale — source_unsaved). requestKey = api가 만든 멱등 키(같은 키 재요청은 같은 결과 — 단계 묶음의 요청 키로 이어진다).
 * collab 처리: move_out(원본) → move_in(대상) — 대상이 실패하면 move_revert(원본)로 되돌리고 대상 실패를 돌려준다(reverted: true). 이동 중에는 두 문서의 그 엔터티 편집을 막는다.
 */
export interface MoveRequest {
  kind: 'move';
  requestKey: string;
  from: { areaId: string; ver: number; baseSeq: number };
  to: { areaId: string; ver: number };
  entityId: string;
  actor: BatchActor;
  origin: BatchOrigin;
  audit: BatchAudit;
}
/** entityId = 대상 문서에서의 엔터티 id(참조 사본이 실체가 되면 그 id — move_in createdIds[0]) · out · in = 두 단계 묶음 응답 · replayed = 두 단계 모두 재응답 */
export interface MoveReply { entityId: string; out: BatchReply; in: BatchReply; replayed: boolean }
/** 실패 응답 — step = 어느 단계에서 실패했나 · reverted = 대상 실패 뒤 원본을 되돌렸나 */
export interface MoveFailure extends BatchFailure { step?: 'out' | 'in'; reverted?: boolean }
export const movePath = (prefix: string): string => `${prefix}/moves`;

export function parseMoveRequest(v: unknown): MoveRequest | null {
  const o = obj(v);
  if (!o || o.kind !== 'move' || !isStr(o.requestKey, 300) || !isStr(o.entityId, 200)) return null;
  const f = obj(o.from), t = obj(o.to), ac = obj(o.actor), og = obj(o.origin), au = obj(o.audit);
  if (!f || !t || !ac || !og || !au) return null;
  if (!isStr(f.areaId) || !UUID.test(f.areaId) || !posInt(f.ver) || !seq(f.baseSeq) || !isStr(t.areaId) || !UUID.test(t.areaId) || !posInt(t.ver)) return null;
  if (!isStr(ac.id, 200) || typeof ac.name !== 'string' || !seq(ac.sessRev)) return null;
  if (!strOrNull(og.ip) || !strOrNull(og.ua) || !strOrNull(og.requestId)) return null;
  if (!isStr(au.act, 200) || !isStr(au.kind, 50) || typeof au.target !== 'string' || typeof au.why !== 'string' || !isStr(au.sysCode, 100) || !optObj(au.before) || !optObj(au.after)) return null;
  return {
    kind: 'move', requestKey: o.requestKey, entityId: o.entityId,
    from: { areaId: f.areaId, ver: f.ver as number, baseSeq: f.baseSeq as number }, to: { areaId: t.areaId, ver: t.ver as number },
    actor: { id: ac.id as string, name: ac.name as string, sessRev: ac.sessRev as number },
    origin: { ip: og.ip as string | null, ua: og.ua as string | null, requestId: og.requestId as string | null },
    audit: { act: au.act as string, kind: au.kind as string, target: au.target as string, why: au.why as string, sysCode: au.sysCode as string, before: (au.before as O | null | undefined) ?? null, after: (au.after as O | null | undefined) ?? null },
  };
}

const MOVE_STEP: Readonly<Record<MoveKind, string>> = { move_out: 'out', move_in: 'in', move_revert: 'revert', move_follow: 'follow' };
/** 이동 묶음 요청 키 — move:<moveKey>:out|in|revert, follow는 문서마다 하나라 move:<moveKey>:follow:<그 문서 영역 id> */
export function moveRequestKey(kind: MoveKind, moveKey: string, followArea?: string): string {
  return `${MOVE_REQUEST_KEY_PREFIX}${moveKey}:${MOVE_STEP[kind]}${kind === 'move_follow' ? `:${(followArea ?? '').toLowerCase()}` : ''}`;
}

/** collab 묶음 기한(ms) 기본 — COLLAB_BATCH_TIMEOUT_MS. 넘으면 묶음을 되돌리고 503 */
export const BATCH_TIMEOUT_MS_DEFAULT = 15_000;
/** api 호출 기한(ms) 기본 — COLLAB_BATCH_CLIENT_TIMEOUT_MS. collab보다 길게(collab이 먼저 끊고 답한다) */
export const BATCH_CLIENT_TIMEOUT_MS_DEFAULT = 20_000;
/** 요청 본문 상한(바이트) 기본 — COLLAB_MAX_BATCH_BYTES(서버 묶음은 사용자 갱신 1 MiB · 빈도 상한을 적용하지 않는다) */
export const BATCH_MAX_BYTES_DEFAULT = 32 * 1024 * 1024;

export interface BatchActor { id: string; name: string; sessRev: number }
export interface BatchOrigin { ip: string | null; ua: string | null; requestId: string | null }
/** 감사 행 입력 — api가 문구를 완성해 보내고, collab은 결과 칸(changeBatchId · seqFrom · seqTo)을 after에 더해 같은 트랜잭션에 쓴다 */
export interface BatchAudit {
  act: string; kind: string; target: string; why: string; sysCode: string;
  before?: Record<string, unknown> | null; after?: Record<string, unknown> | null;
}
/** 업무 상태 기대값 — 트랜잭션 안에서 묶음 행 rev · status · 계획 순번(planSeq)과 비교(다르면 409 stale) */
export interface BatchExpect { importBatchId: string | null; importBatchRev: number | null; planSeq?: number | null }

export interface ImportExcelPayload {
  batchId: string; fileHash: string; fileName: string;
  draft: { tables: ImportTable[] };
  plan: { tables: ImportPlanTable[]; relations: ImportPlanRelation[] };
  otherEntities: Record<string, ImportSourceEntity>;
  reviveEntities: Record<string, ImportSourceEntity>;
  /** 표준 판정(importStdKey(논리명, 물리명) → { s, term? }, T-P5-G6F6 · D-181 · D-182 · 목업 import.html 253줄) — api가 서버 판정 규칙으로 만든다. 없으면 s · term을 쓰지 않는다 */
  std?: Record<string, ImportStdMark>;
}
/** 가져온 테이블 보기 이름 최대 길이(import_dbcat view.name) */
export const IMPORT_VIEW_NAME_MAX = 200;
/** import_dbcat 본문(T-P5-214) — 엑셀 · DDL 가져오기 본문 + 가져온 테이블 보기(추가한 엔터티를 IMPORT_VIEW_GRID 칸에 놓는다) */
export interface ImportDbcatPayload extends ImportExcelPayload { view: { name: string } }
/** 항목 단위 가져오기 취소 — collab은 removeIds만 지운다(api undoRemoveSet = 미리 보기와 같은 최종 집합, F-427). alsoRemove는 기록용 */
export interface RestorePayload { changeBatchId: string; alsoRemove: string[]; removeIds: string[] }

/**
 * 목록에 보이는 시점 종류 — @neodb/domain MODEL_CHECKPOINT_LISTED와 같은 값 · 순서(model-doc은 @neodb/*에 의존하지 않으므로 복제 — collab 시험이 같음을 확인).
 * periodic · submit은 되돌릴 시점이 아니다.
 */
export const CHECKPOINT_LISTED_KINDS = ['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual'] as const;
export type CheckpointListedKind = (typeof CHECKPOINT_LISTED_KINDS)[number];
/** 한 번에 되돌릴 행 키 최대 개수 · 키 하나 최대 길이 — @neodb/domain CHECKPOINT_RESTORE_MAX_KEYS · CHECKPOINT_RESTORE_KEY_MAX와 같다 */
export const CHECKPOINT_RESTORE_KEYS_MAX = 20000;
export const CHECKPOINT_RESTORE_KEY_LEN_MAX = 200;
/**
 * 작업본 시점으로 되돌리기(T-P2-406kc) — @neodb/domain CheckpointRestorePayload와 같은 모양(collab 시험이 형 호환을 확인).
 * collab은 source로 시점 상태를 DB에서 직접 읽는다(본문에 스냅샷을 싣지 않음). keys = checkpointDiff 행 키(mode all이면 무시 — 서버가 모든 행으로 맞춘다).
 */
export interface CheckpointRestorePayload {
  source: { kind: 'checkpoint'; seq: number; cpKind: CheckpointListedKind } | { kind: 'confirmed'; baseVer: number; snapshotId: string };
  mode: 'pick' | 'all';
  keys: string[];
  /** 되돌리기 직전 시점(before_restore) 이름 — api가 ‘작업본 되돌리기 전’ · ‘작업본 전체 되돌리기 전’ 등으로 보낸다 */
  label: string;
}
export const CHECKPOINT_REQUEST_KEY_PREFIX = 'checkpoint_restore:';

/**
 * 표준 맞추기 적용 묶음(T-P2-503c · 지시서 T-P2-503 ‘공통 설계’) — @neodb/domain과 구조가 같은 형(model-doc은 @neodb/*에 의존하지 않으므로 복제 — collab 시험이 같음을 확인).
 * BULK_ALIGN_ACTIONS = domain STD_ALIGN_MODEL_ACTIONS(모델을 바꾸는 처리) · BULK_ALIGN_FIELDS = domain STD_ALIGN_FIELDS · basis = domain JudgeBasis.
 */
export const BULK_ALIGN_ACTIONS = ['apply_term', 'wait_term', 'relink', 'keep_ex', 'mark_na', 'name_only'] as const;
export type BulkAlignAction = (typeof BULK_ALIGN_ACTIONS)[number];
export const BULK_ALIGN_FIELDS = ['name', 'phys', 't', 'len', 'scale', 'domain', 'term', 's', 'doc', 'cand', 'why'] as const;
export type BulkAlignField = (typeof BULK_ALIGN_FIELDS)[number];
/** 필드 값 — 문자열 · 수 · 참 · null(거짓은 null로 보낸다 — rules norm이 같은 값으로 본다) */
export type BulkAlignValue = string | number | boolean | null;
export type BulkAlignValues = Partial<Record<BulkAlignField, BulkAlignValue>>;
/** 한 묶음 최대 항목 수(작업자 제안 — CHECKPOINT_RESTORE_KEYS_MAX와 같은 크기. 본문 상한 BATCH_MAX_BYTES_DEFAULT 안) */
export const BULK_ALIGN_MAX_ITEMS = 20000;
export const BULK_REQUEST_KEY_PREFIX = 'bulk:';
export interface BulkAlignItem {
  itemId: string;
  kind: 'entity' | 'attr';
  /** 엔터티 id(속성이면 소속 엔터티 — 기록용, collab은 itemId로만 찾는다) */
  entityId: string;
  action: BulkAlignAction;
  /** 미리보기 당시 비교 필드 값(rules alignWatch 키 전부) — collab build가 최신 문서로 다시 견준다 */
  was: BulkAlignValues;
  /** 쓸 값(rules alignChanges fields의 after만) */
  set: BulkAlignValues;
  /** (선택 · F-052) 함께 적용돼야 하는 속성 — 그중 이 묶음에서 재검토로 남는 것이 있으면 이 항목도 적용하지 않고 재검토(changed)로 */
  needs?: Array<{ entityId: string; itemId: string }>;
  /**
   * (선택 · T-P6-302c · D-188 4항 보정) set.term이 가리키는 용어의 참조 서명 — api가 적용 트랜잭션 안에서 계산해 싣고, collab은 받은 값을 속성 · 엔터티 sig로 쓴다.
   * 있으면 isTermSig 형식이어야 한다(틀리면 요청 거부)
   */
  sig?: TermSig;
}
export interface BulkAlignPayload {
  /** before_bulk 시점 이름 — ‘표준 맞추기 적용 직전 · n건’ */
  label: string;
  /** 미리보기 기준 — collab check가 model.judge_gens 세 세대 · 규칙 판과 견준다(다르면 stale). srcSeq는 기록용(작업본은 수 · 확정본 null) */
  basis: { srcSeq: number | null; dictGen: number; typeGen: number; policyGen: number; rulesVer: number };
  items: BulkAlignItem[];
}

export interface BatchRequest<P = unknown> {
  kind: BatchKind;
  requestKey: string;
  /** api가 미리 보기 · 계획 때 본 문서 순번 — 이 순번 뒤 관련 항목이 바뀌었으면 409 plan_changed(관련 없는 편집은 적용한다) */
  baseSeq: number;
  expect: BatchExpect;
  actor: BatchActor;
  origin: BatchOrigin;
  audit: BatchAudit;
  payload: P;
}

/**
 * applied(선택 — checkpoint_restore = 적용한 비교 행 수 · bulk = 실제로 쓴 항목 수. 재응답이면 첫 결과의 값 · 알 수 없으면 없음).
 * review(선택 — bulk) = 최신 문서에서 다시 본 바뀜(changed) · 사라짐(gone) — 적용하지 않고 남긴 항목(묶음은 나머지로 성공). seqFrom · seqTo · changeBatchId = 이번 묶음(before_bulk 시점 순번 = seqFrom - 1).
 */
export interface BatchReply {
  seqFrom: number; seqTo: number; changeBatchId: string; createdIds: string[]; linkedRelIds: string[]; replayed: boolean; applied?: number; review?: BatchReviewItem[];
  /** (선택 · T-P6-303 area_*) 실제로 바꾼 수 — converted 타입 · relinked 참조 · dropped 복제에서 뺀 참조 엔터티(area_revert는 converted = 되돌린 수) */
  areaDoc?: AreaDocCounts;
}
export interface AreaDocCounts { converted: number; relinked: number; dropped: number }

/** kind memo · view = checkpoint_restore(메모 · 보기 · 배치 행) */
export type BatchReviewItem = { id: string; kind: 'entity' | 'attr' | 'relation' | 'memo' | 'view'; why: 'changed' | 'gone' | 'same-name' | 'new-relation' };

export const BATCH_ERROR_CODES = ['bad_request', 'unauthorized', 'revoked', 'forbidden', 'not_found', 'plan_changed', 'stale', 'confirmed', 'too_large', 'rejected', 'locked', 'audit_failed', 'unavailable'] as const;
export type BatchErrorCode = (typeof BATCH_ERROR_CODES)[number];
export interface BatchFailure { code: BatchErrorCode; review?: BatchReviewItem[]; issues?: { code: string; path: string }[]; message?: string }

/**
 * 실패 상태 대응(collab 응답 상태 — api 대응은 어댑터가):
 * 400 형식 오류 · 401 비밀 틀림(본문 없음) · 403 revoked · forbidden 재검사 실패 · 404 영역 삭제 · 버전 없음 ·
 * 409 plan_changed(+ review) · stale · confirmed · 413 본문 상한 · 422 rejected(+ issues) 쓰기 검증 거부 · 423 review · 고정 중 ·
 * 500 audit_failed(전부 되돌림) · 503 종료 중 · owner-conflict · 저장 실패 · 묶음 시간 초과(결과 불명 — api가 DB로 확인).
 */
export const BATCH_HTTP: Readonly<Record<BatchErrorCode, number>> = {
  bad_request: 400, unauthorized: 401, revoked: 403, forbidden: 403, not_found: 404,
  plan_changed: 409, stale: 409, confirmed: 409, too_large: 413, rejected: 422, locked: 423, audit_failed: 500, unavailable: 503,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VER = /^[1-9][0-9]{0,8}$/;

export function batchPath(prefix: string, areaId: string, ver: number): string {
  return `${prefix}/areas/${areaId.toLowerCase()}/versions/${ver}/batches`;
}

/** 경로 → 영역 · 버전(정규형 — 소문자 UUID · 양의 정수만). 아니면 null */
export function parseBatchPath(prefix: string, path: string): { areaId: string; ver: number } | null {
  if (!path.startsWith(`${prefix}/areas/`)) return null;
  const m = /^\/areas\/([^/]+)\/versions\/([^/]+)\/batches$/.exec(path.slice(prefix.length));
  if (!m || !UUID.test(m[1]!) || !VER.test(m[2]!)) return null;
  return { areaId: m[1]!, ver: Number(m[2]) };
}

export function batchRequestKey(kind: 'import_excel' | 'import_ddl' | 'import_dbcat' | 'restore', importBatchId: string, rev: number): string {
  return kind === 'restore' ? `restore:${importBatchId}:undo:${rev}` : `${kind}:${importBatchId}:${rev}`;
}

/* ---------- 형 검사(받는 쪽 — 틀리면 null) ---------- */

type O = Record<string, unknown>;
const obj = (v: unknown): O | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as O) : null);
const isStr = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const strOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';
const seq = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const posInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
const strList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0);
const objMap = (v: unknown): v is Record<string, unknown> => obj(v) !== null && Object.values(v as O).every((x) => obj(x) !== null);
const optObj = (v: unknown) => v === undefined || v === null || obj(v) !== null;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** bulk 필드 값 묶음 — 알려진 필드 키만 · 값은 문자열 · 수 · 참 · null */
const alignValues = (v: unknown): boolean => {
  const o = obj(v);
  return !!o && Object.entries(o).every(([k, x]) => (BULK_ALIGN_FIELDS as readonly string[]).includes(k) && (x === null || x === true || typeof x === 'string' || isNum(x)));
};
function bulkOk(o: O): boolean {
  const b = obj(o.basis);
  if (!isStr(o.label, 200) || !b || !(b.srcSeq === null || seq(b.srcSeq)) || !seq(b.dictGen) || !seq(b.typeGen) || !seq(b.policyGen) || !seq(b.rulesVer)) return false;
  if (!Array.isArray(o.items) || o.items.length > BULK_ALIGN_MAX_ITEMS) return false;
  return o.items.every((it) => {
    const x = obj(it);
    return !!x && isStr(x.itemId, 200) && isStr(x.entityId, 200) && (x.kind === 'entity' || x.kind === 'attr')
      && (BULK_ALIGN_ACTIONS as readonly unknown[]).includes(x.action) && alignValues(x.was) && alignValues(x.set)
      && (x.sig === undefined || isTermSig(x.sig))
      && (x.needs === undefined || (Array.isArray(x.needs) && x.needs.length <= BULK_ALIGN_MAX_ITEMS && x.needs.every((n) => { const y = obj(n); return !!y && isStr(y.entityId, 200) && isStr(y.itemId, 200); })));
  });
}

// D-163 API 범위 + 본문 식별자. 접두와 가장 긴 단계 접미사까지 합쳐 300자 안에 둔다.
const MOVE_KEY = /^(?:[A-Za-z0-9_-]{8,128}|(?:i[0-9a-f]{32}|v\d+\.\d+):.+)$/su;
const MOVE_FP = /^[0-9a-f]{64}$/;
const docRef = (v: unknown): boolean => { const d = obj(v); return !!d && isStr(d.areaId) && UUID.test(d.areaId) && posInt(d.ver); };
const areaEnt = (v: unknown): boolean => { const d = obj(v); return !!d && isStr(d.areaId) && UUID.test(d.areaId) && isStr(d.entityId, 200); };
function moveOk(kind: MoveKind, o: O): boolean {
  if (!isStr(o.moveKey, 251) || !MOVE_KEY.test(o.moveKey)) return false;
  if (kind === 'move_follow') return areaEnt(o.from) && areaEnt(o.to);
  if (!isStr(o.entityId, 200)) return false;
  if ((kind === 'move_out' || kind === 'move_in') && o.fp !== undefined && !(isStr(o.fp) && MOVE_FP.test(o.fp))) return false;
  if (kind === 'move_out') return docRef(o.target);
  const out = isStr(o.outBatchId) && UUID.test(o.outBatchId);
  return kind === 'move_in' ? out && docRef(o.source) : out;
}

function payloadOk(kind: BatchKind, p: unknown): boolean {
  const o = obj(p);
  if (!o) return false;
  if (isMoveKind(kind)) return moveOk(kind, o);
  if (isAreaDocKind(kind)) return areaDocPayloadOk(kind, o);
  if (kind === 'bulk') return bulkOk(o);
  if (kind === 'lib_flag') return isStr(o.entityId, 200) && typeof o.lib === 'boolean' && Object.keys(o).every((k) => k === 'entityId' || k === 'lib');
  if (kind === 'checkpoint_restore') {
    const src = obj(o.source);
    const srcOk = !!src && (
      (src.kind === 'checkpoint' && seq(src.seq) && (CHECKPOINT_LISTED_KINDS as readonly unknown[]).includes(src.cpKind))
      || (src.kind === 'confirmed' && posInt(src.baseVer) && isStr(src.snapshotId) && UUID.test(src.snapshotId)));
    return srcOk && (o.mode === 'pick' || o.mode === 'all') && isStr(o.label, 200)
      && Array.isArray(o.keys) && o.keys.length <= CHECKPOINT_RESTORE_KEYS_MAX && o.keys.every((k) => isStr(k, CHECKPOINT_RESTORE_KEY_LEN_MAX));
  }
  if (kind === 'restore') return isStr(o.changeBatchId) && UUID.test(o.changeBatchId) && strList(o.alsoRemove) && strList(o.removeIds);
  const draft = obj(o.draft), plan = obj(o.plan);
  if (kind === 'import_dbcat') {
    const v = obj(o.view);
    if (!v || !isStr(v.name, IMPORT_VIEW_NAME_MAX) || Object.keys(v).some((k) => k !== 'name')) return false;
  }
  return isStr(o.batchId) && UUID.test(o.batchId) && typeof o.fileHash === 'string' && typeof o.fileName === 'string'
    && !!draft && Array.isArray(draft.tables) && draft.tables.every((t) => obj(t) !== null && Array.isArray((t as O).columns))
    && !!plan && Array.isArray(plan.tables) && Array.isArray(plan.relations)
    && objMap(o.otherEntities) && objMap(o.reviveEntities)
    && (o.std === undefined || isImportStdMap(o.std));
}

export function parseBatchRequest(v: unknown): BatchRequest | null {
  const o = obj(v);
  if (!o || !(BATCH_KINDS as readonly unknown[]).includes(o.kind) || !isStr(o.requestKey, 300) || !seq(o.baseSeq)) return null;
  const kind = o.kind as BatchKind;
  if (kind === 'move') return null; // 이동 요청은 묶음 경로가 아니라 {prefix}/moves(parseMoveRequest)
  const ex = obj(o.expect), ac = obj(o.actor), og = obj(o.origin), au = obj(o.audit);
  if (!ex || !ac || !og || !au) return null;
  const importBatchId = ex.importBatchId, importBatchRev = ex.importBatchRev;
  if (isMoveKind(kind)) {
    if (importBatchId !== null || importBatchRev !== null || !payloadOk(kind, o.payload)) return null;
    const mk = (o.payload as O).moveKey as string;
    const want = moveRequestKey(kind, mk);
    if (kind === 'move_follow' ? !((o.requestKey as string).startsWith(want) && UUID.test((o.requestKey as string).slice(want.length))) : o.requestKey !== want) return null;
  } else if (kind === 'checkpoint_restore') {
    if (importBatchId !== null || importBatchRev !== null || !(o.requestKey as string).startsWith(CHECKPOINT_REQUEST_KEY_PREFIX)) return null;
  } else if (isAreaDocKind(kind)) {
    if (importBatchId !== null || importBatchRev !== null || !payloadOk(kind, o.payload) || !areaDocKeyOk(kind, o.requestKey as string, o.payload)) return null;
  } else if (kind === 'lib_flag') {
    if (importBatchId !== null || importBatchRev !== null || !(o.requestKey as string).startsWith(LIB_FLAG_REQUEST_KEY_PREFIX)) return null;
  } else if (kind === 'bulk') {
    if (!(o.requestKey as string).startsWith(BULK_REQUEST_KEY_PREFIX)) return null;
    if (!(importBatchId === null || (isStr(importBatchId) && UUID.test(importBatchId))) || !(importBatchRev === null || posInt(importBatchRev))) return null;
  } else {
    if (!isStr(importBatchId) || !UUID.test(importBatchId) || !posInt(importBatchRev)) return null;
    if (o.requestKey !== batchRequestKey(kind, importBatchId, importBatchRev)) return null;
  }
  if (ex.planSeq !== undefined && ex.planSeq !== null && !seq(ex.planSeq)) return null;
  if (!isStr(ac.id, 200) || typeof ac.name !== 'string' || !seq(ac.sessRev)) return null;
  if (!strOrNull(og.ip) || !strOrNull(og.ua) || !strOrNull(og.requestId)) return null;
  if (!isStr(au.act, 200) || !isStr(au.kind, 50) || typeof au.target !== 'string' || typeof au.why !== 'string' || !isStr(au.sysCode, 100) || !optObj(au.before) || !optObj(au.after)) return null;
  if (!payloadOk(kind, o.payload)) return null;
  return {
    kind, requestKey: o.requestKey as string, baseSeq: o.baseSeq as number,
    expect: { importBatchId: (importBatchId as string | null) ?? null, importBatchRev: (importBatchRev as number | null) ?? null, ...(ex.planSeq !== undefined ? { planSeq: ex.planSeq as number | null } : {}) },
    actor: { id: ac.id as string, name: ac.name as string, sessRev: ac.sessRev as number },
    origin: { ip: og.ip as string | null, ua: og.ua as string | null, requestId: og.requestId as string | null },
    audit: { act: au.act as string, kind: au.kind as string, target: au.target as string, why: au.why as string, sysCode: au.sysCode as string, before: (au.before as O | null | undefined) ?? null, after: (au.after as O | null | undefined) ?? null },
    payload: o.payload,
  };
}

export function parseBatchReply(v: unknown): BatchReply | null {
  const o = obj(v);
  if (!o || !posInt(o.seqFrom) || !posInt(o.seqTo) || (o.seqTo as number) < (o.seqFrom as number) || !isStr(o.changeBatchId) || !UUID.test(o.changeBatchId)) return null;
  if (!Array.isArray(o.createdIds) || !o.createdIds.every((x) => typeof x === 'string') || !Array.isArray(o.linkedRelIds) || !o.linkedRelIds.every((x) => typeof x === 'string') || typeof o.replayed !== 'boolean') return null;
  if (o.applied !== undefined && !seq(o.applied)) return null;
  const ad = o.areaDoc === undefined ? undefined : obj(o.areaDoc);
  if (ad === null || (ad && (!seq(ad.converted) || !seq(ad.relinked) || !seq(ad.dropped) || Object.keys(ad).length !== 3))) return null;
  const review = o.review === undefined ? undefined : reviewList(o.review);
  if (review === null) return null;
  return {
    seqFrom: o.seqFrom as number, seqTo: o.seqTo as number, changeBatchId: o.changeBatchId, createdIds: o.createdIds as string[], linkedRelIds: o.linkedRelIds as string[], replayed: o.replayed,
    ...(o.applied !== undefined ? { applied: o.applied as number } : {}),
    ...(review ? { review } : {}),
    ...(ad ? { areaDoc: { converted: ad.converted as number, relinked: ad.relinked as number, dropped: ad.dropped as number } } : {}),
  };
}

const REVIEW_KINDS = ['entity', 'attr', 'relation', 'memo', 'view'];
const REVIEW_WHY = ['changed', 'gone', 'same-name', 'new-relation'];

/** 재검토 목록 — 형식이 틀리면 null */
function reviewList(v: unknown): BatchReviewItem[] | null {
  if (!Array.isArray(v) || !v.every((r) => { const x = obj(r); return !!x && isStr(x.id) && REVIEW_KINDS.includes(x.kind as string) && REVIEW_WHY.includes(x.why as string); })) return null;
  return (v as O[]).map((r) => ({ id: r.id as string, kind: r.kind as BatchReviewItem['kind'], why: r.why as BatchReviewItem['why'] }));
}

export function parseBatchFailure(v: unknown): BatchFailure | null {
  const o = obj(v);
  if (!o || !(BATCH_ERROR_CODES as readonly unknown[]).includes(o.code)) return null;
  const out: BatchFailure = { code: o.code as BatchErrorCode };
  if (o.review !== undefined) {
    const review = reviewList(o.review);
    if (!review) return null;
    out.review = review;
  }
  if (o.issues !== undefined) {
    if (!Array.isArray(o.issues) || !o.issues.every((r) => { const x = obj(r); return !!x && typeof x.code === 'string' && typeof x.path === 'string'; })) return null;
    out.issues = (o.issues as O[]).map((r) => ({ code: r.code as string, path: r.path as string }));
  }
  if (typeof o.message === 'string') out.message = o.message;
  return out;
}
