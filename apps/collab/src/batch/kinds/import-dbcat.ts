// 종류 import_dbcat — DB 카탈로그 판의 DB에만 있는 테이블 가져오기(T-P5-214 · 12-c3-contract §3-3 · §3-4 · D-168 §4 · F-1650).
// import_excel과 같은 본문 · 계획 · 이름 충돌 · 업무 상태(가져오기 묶음 행) 규칙에 더해, 같은 묶음 안에서 가져온 테이블 보기(payload.view.name)를 만든다 —
// 이 묶음이 새로 만든(참조 아닌) 엔터티를 계획 순서대로 IMPORT_VIEW_GRID 칸에 놓고 보기에 가져오기 묶음 id(imp)를 단다.
// change_batches kind = import_dbcat(0044) · 시점 이름 ‘DB 카탈로그 가져오기 전 — <파일명>’. requestKey = `import_dbcat:{묶음 id}:{rev}`(batchRequestKey).
// 보기 id는 createdIds에 넣지 않는다 — 가져오기 취소(restore removeIds)는 엔터티 · 속성 · 관계를 지우고, 이 보기(imp = 묶음 id)는 restore가
// 취소 뒤 살아 있는 엔터티가 없을 때 같은 grp로 지운다(T-P6-302 F-1672 — 예전에는 빈 보기로 남음).
import { createImportView, entitiesMap, type ImportDbcatPayload } from '@neodb/model-doc';
import type { BatchKindHandler } from '../types.js';
import { importExcelKind } from './import-excel.js';

export const importDbcatKind: BatchKindHandler = {
  ...importExcelKind,
  kind: 'import_dbcat',
  batchKind: 'import_dbcat',
  build(doc, req, ctx, prepared) {
    const p = req.payload as ImportDbcatPayload;
    const before = new Set(entitiesMap(doc).keys());
    const r = importExcelKind.build(doc, req, ctx, prepared);
    const label = `DB 카탈로그 가져오기 전 — ${p.fileName}`;
    // 재검토가 있으면 아무것도 쓰지 않았다(전부 아니면 무) — 보기도 만들지 않는다
    if (r.review.length > 0) return { ...r, checkpointLabel: label };
    const ents = entitiesMap(doc);
    const added = r.createdIds.filter((id) => !before.has(id) && ents.has(id) && !ents.get(id)!.get('ref'));
    if (added.length > 0) createImportView(doc, { name: p.view.name, imp: p.batchId, entityIds: added });
    return { ...r, checkpointLabel: label };
  },
};
