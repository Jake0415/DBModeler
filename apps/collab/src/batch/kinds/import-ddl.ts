// 종류 import_ddl — DDL 가져오기의 기존 영역 반영(T-P5-103 · D-161). import_excel과 같은 본문 · 계획 · 이름 충돌 · 업무 상태(가져오기 묶음 행) 규칙이고,
// change_batches kind = import_ddl(0043) · 시점 이름 ‘DDL 가져오기 전 — <파일명>’만 다르다. requestKey = `import_ddl:{묶음 id}:{rev}`(batchRequestKey).
import type { ImportExcelPayload } from '@neodb/model-doc';
import type { BatchKindHandler } from '../types.js';
import { importExcelKind } from './import-excel.js';

export const importDdlKind: BatchKindHandler = {
  ...importExcelKind,
  kind: 'import_ddl',
  batchKind: 'import_ddl',
  build(doc, req, ctx, prepared) {
    const r = importExcelKind.build(doc, req, ctx, prepared);
    return { ...r, checkpointLabel: `DDL 가져오기 전 — ${(req.payload as ImportExcelPayload).fileName}` };
  },
};
