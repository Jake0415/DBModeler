// 서버 묶음 종류 등록표(T-P2-403b 할 일 2) — bulk = 표준 맞추기 적용(T-P2-503c).
import type { BatchKind } from '@neodb/model-doc';
import type { BatchKindHandler } from '../types.js';
import { importExcelKind } from './import-excel.js';
import { restoreKind } from './restore.js';
import { checkpointRestoreKind } from './checkpoint-restore.js';
import { bulkKind } from './bulk.js';

/** 기본 등록표 */
export function defaultBatchKinds(): Map<BatchKind, BatchKindHandler> {
  return new Map<BatchKind, BatchKindHandler>([[importExcelKind.kind, importExcelKind], [restoreKind.kind, restoreKind], [checkpointRestoreKind.kind, checkpointRestoreKind], [bulkKind.kind, bulkKind]]);
}
