// 서버 묶음 종류 등록표(T-P2-403b 할 일 2) — bulk = 표준 맞추기 적용(T-P2-503c).
import type { BatchKind } from '@neodb/model-doc';
import type { BatchKindHandler } from '../types.js';
import { importExcelKind } from './import-excel.js';
import { restoreKind } from './restore.js';
import { checkpointRestoreKind } from './checkpoint-restore.js';
import { bulkKind } from './bulk.js';
import { MOVE_BATCH_KINDS } from './move.js';
import { importDdlKind } from './import-ddl.js';
import { importDbcatKind } from './import-dbcat.js';
import { libFlagKind } from './lib-flag.js';
import { AREA_DOC_BATCH_KINDS } from './area-doc.js';

/** 기본 등록표 — move_* = 엔터티 영역 이동(T-P5-103) */
export function defaultBatchKinds(): Map<BatchKind, BatchKindHandler> {
  return new Map<BatchKind, BatchKindHandler>([
    [importExcelKind.kind, importExcelKind], [restoreKind.kind, restoreKind], [checkpointRestoreKind.kind, checkpointRestoreKind], [bulkKind.kind, bulkKind],
    [importDdlKind.kind, importDdlKind],
    [importDbcatKind.kind, importDbcatKind], // import_dbcat = DB 카탈로그 가져오기 + 가져온 테이블 보기(T-P5-214)
    ...MOVE_BATCH_KINDS.map((h) => [h.kind, h] as [BatchKind, BatchKindHandler]),
    [libFlagKind.kind, libFlagKind], // lib_flag = 공통 엔터티 라이브러리 등록 · 해제(T-P5-403 · D-169 §7)
    ...AREA_DOC_BATCH_KINDS.map((h) => [h.kind, h] as [BatchKind, BatchKindHandler]), // area_* = 영역 옮기기 · 복제 작업본(T-P6-303 · D-186)
  ]);
}
