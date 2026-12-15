// T-P5-214 — 묶음 종류 import_dbcat(DB 카탈로그 가져오기 — 12-c3-contract §3-3 · §3-4 · D-168 §4 · F-1650).
// 본문 = ImportExcelPayload + view { name }(가져온 테이블 보기). 요청 키 import_dbcat:{묶음}:{rev} · 형 검사 · 가져온 테이블 보기 만들기(배치 칸).
import { describe, expect, it } from 'vitest';
import {
  BATCH_KINDS, batchRequestKey, createDoc, createImportView, liveItems, parseBatchRequest, addEntity, addView, IMPORT_VIEW_GRID, type BatchRequest,
} from '../src/index.js';

const B = '00000000-0000-4000-8000-0000000000b1';
const A = '00000000-0000-4000-8000-0000000000a1';
const payload = (extra: Record<string, unknown> = {}) => ({
  batchId: B, fileHash: 'f'.repeat(64), fileName: 'DB 카탈로그 CAT-HR-OP-3', draft: { tables: [] }, plan: { tables: [], relations: [] },
  otherEntities: {}, reviveEntities: {}, view: { name: '가져온 테이블 (DB 카탈로그 CAT-HR-OP-3)' }, ...extra,
});
const req = (p: unknown, key = `import_dbcat:${B}:1`): Record<string, unknown> => ({
  kind: 'import_dbcat', requestKey: key, baseSeq: 0, expect: { importBatchId: B, importBatchRev: 1, planSeq: 0 },
  actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null },
  audit: { act: 'DB 카탈로그에서 모델로 가져오기', kind: 'work', target: `인사 (${A})`, why: 'w', sysCode: 'HR' }, payload: p,
});

describe('[F-1650] 묶음 종류 import_dbcat — 계약 · 형 검사', () => {
  it('[F-1650] 종류 목록에 있고 요청 키는 import_dbcat:{묶음}:{rev}', () => {
    expect(BATCH_KINDS).toContain('import_dbcat');
    expect(batchRequestKey('import_dbcat', B, 3)).toBe(`import_dbcat:${B}:3`);
  });

  it('[F-1650] 보기 이름이 있는 본문만 받는다 — 없거나 빈 이름 · 200자 넘음 · 다른 요청 키는 null', () => {
    const ok = parseBatchRequest(req(payload())) as BatchRequest;
    expect(ok?.kind).toBe('import_dbcat');
    expect((ok.payload as { view: { name: string } }).view).toEqual({ name: '가져온 테이블 (DB 카탈로그 CAT-HR-OP-3)' });
    const { view: _v, ...noView } = payload();
    expect(parseBatchRequest(req(noView))).toBeNull();
    expect(parseBatchRequest(req(payload({ view: { name: '' } })))).toBeNull();
    expect(parseBatchRequest(req(payload({ view: { name: 'x'.repeat(201) } })))).toBeNull();
    expect(parseBatchRequest(req(payload({ view: { name: 'v', extra: 1 } })))).toBeNull();
    expect(parseBatchRequest(req(payload(), `import_ddl:${B}:1`))).toBeNull();
  });
});

describe('[TP5209-01] 가져온 테이블 보기 만들기(createImportView)', () => {
  it('[TP5209-01] 이름 · 묶음 id(imp) · 엔터티 순서대로 네 칸씩 배치 — 기존 보기 순서 다음', () => {
    const d = createDoc({ systemCode: 'HR', area: A, ver: 1 });
    const ids = ['e1', 'e2', 'e3', 'e4', 'e5'].map((id) => addEntity(d, { id, name: id, phys: id.toUpperCase() }));
    addView(d, { id: 'v-old', name: '기존', ord: 1 });
    const vid = createImportView(d, { name: '가져온 테이블 (DB 카탈로그 CAT-HR-OP-3)', imp: B, entityIds: ids });
    const v = liveItems(d).views.find((x) => x.id === vid)!;
    expect(v).toMatchObject({ name: '가져온 테이블 (DB 카탈로그 CAT-HR-OP-3)', imp: B, ord: 2 });
    const { x0, y0, dx, dy, cols } = IMPORT_VIEW_GRID;
    expect(cols).toBe(4);
    expect(v.pos.sort((a, b) => a.entity.localeCompare(b.entity))).toEqual([
      { entity: 'e1', x: x0, y: y0 }, { entity: 'e2', x: x0 + dx, y: y0 }, { entity: 'e3', x: x0 + 2 * dx, y: y0 }, { entity: 'e4', x: x0 + 3 * dx, y: y0 },
      { entity: 'e5', x: x0, y: y0 + dy },
    ]);
  });

  it('[TP5209-01] 같은 엔터티 id는 한 번만 · 없는 엔터티는 던지고 문서는 그대로', () => {
    const d = createDoc({ systemCode: 'HR', area: A, ver: 1 });
    addEntity(d, { id: 'e1', name: 'e1', phys: 'E1' });
    const vid = createImportView(d, { name: 'v', imp: B, entityIds: ['e1', 'e1'] });
    expect(liveItems(d).views.find((x) => x.id === vid)!.pos).toEqual([{ entity: 'e1', x: IMPORT_VIEW_GRID.x0, y: IMPORT_VIEW_GRID.y0 }]);
    const before = liveItems(d).views.length;
    expect(() => createImportView(d, { name: 'w', imp: B, entityIds: ['없음'] })).toThrow();
    expect(liveItems(d).views.length).toBe(before);
  });
});
