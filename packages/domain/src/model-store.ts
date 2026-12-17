/**
 * 모델 저장 표의 값 목록(T-P2-402b · 설계 §13.1 ‘작업본 시점 · 되돌리기’).
 * DB 검사 목록(packages/db schema-model-store.ts의 *_DB)과 같아야 한다 — packages/db/test/model-store.test.ts가 비교한다.
 */

/**
 * 체크포인트(시점) 종류.
 * 자동 시점: before_import(가져오기 직전) · before_bulk(일괄 적용 직전) · before_restore(되돌리기 · 가져오기 취소 · 복구 적용 직전) · daily_first(하루 첫 저장).
 * 수동: manual(이름 붙이기 — W2, 칸만). 서버용: periodic(재시작 재생용 — 목록에 안 보임) · submit(제출 고정).
 * before_move(엔터티 영역 이동 직전 — F-1608 · T-P6-101 0047): DB 값만 먼저 연다. 목록(MODEL_CHECKPOINT_LISTED) · 시점 id 패턴 · 이름표 · collab move.ts 전환은
 * 한 묶음으로 뒤 작업(공동 편집 · BE) — 그 전까지 collab은 before_bulk를 쓴다(목록에 없는 종류로 쓰면 되돌리기 목록에서 사라진다).
 */
export const MODEL_CHECKPOINT_KINDS = ['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual', 'periodic', 'submit', 'before_move'] as const;
export type ModelCheckpointKind = (typeof MODEL_CHECKPOINT_KINDS)[number];

/** 시점 목록(되돌리기 화면)에 보이는 종류 — periodic · submit 제외 */
export const MODEL_CHECKPOINT_LISTED = ['before_import', 'before_bulk', 'before_restore', 'daily_first', 'manual'] as const satisfies readonly ModelCheckpointKind[];
export type ModelCheckpointListed = (typeof MODEL_CHECKPOINT_LISTED)[number];

export function isListedCheckpoint(kind: ModelCheckpointKind): kind is ModelCheckpointListed {
  return (MODEL_CHECKPOINT_LISTED as readonly string[]).includes(kind);
}

/** 변경 묶음 종류 — import_excel · import_ddl(가져오기) · bulk(일괄 적용) · restore(되돌리기 · 가져오기 취소 · 복구 적용) · purge(지운 항목 완전히 지우기 — T-P3-011, 되돌릴 수 없음) · move(엔터티 다른 영역으로 옮기기 — T-P5-101 ERD-06, 원본 · 대상 영역에 한 행씩) · import_dbcat(DB 카탈로그에서 모델로 가져오기 — T-P5-208 C3-5, 0044) */
export const MODEL_BATCH_KINDS = ['import_excel', 'import_ddl', 'bulk', 'restore', 'purge', 'move', 'import_dbcat'] as const;
export type ModelBatchKind = (typeof MODEL_BATCH_KINDS)[number];
