// 서버 묶음 종류 등록표(T-P2-403b 할 일 2) — 503(표준 맞추기)은 'bulk' 처리기를 여기에 더한다.
import type { BatchKind } from '@neodb/model-doc';
import type { BatchKindHandler } from '../types.js';
import { importExcelKind } from './import-excel.js';
import { restoreKind } from './restore.js';
import { checkpointRestoreKind } from './checkpoint-restore.js';

/** 기본 등록표 — bulk(T-P2-503)는 비어 있다(요청하면 400) */
export function defaultBatchKinds(): Map<BatchKind, BatchKindHandler> {
  return new Map<BatchKind, BatchKindHandler>([[importExcelKind.kind, importExcelKind], [restoreKind.kind, restoreKind], [checkpointRestoreKind.kind, checkpointRestoreKind]]);
}
