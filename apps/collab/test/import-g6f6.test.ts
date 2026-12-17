// T-P5-G6F6(D-178 · BH-import-021) — collab 가져오기 종류가 api 판정(payload.std)을 빌더에 넘기고, 엑셀 · DDL은 FK 깊이별 배치를 쓰고
// DB 카탈로그(import_dbcat)는 가져온 테이블 보기 격자만 쓴다(전체 · 물리 보기 배치 없음). 분류(cls)는 셋 다 목업 cls 규칙.
import { describe, expect, it } from 'vitest';
import { createDoc, importStdKey, liveItems, parseBatchRequest, type BatchRequest } from '@neodb/model-doc';
import { importExcelKind } from '../src/batch/kinds/import-excel.js';
import { importDbcatKind } from '../src/batch/kinds/import-dbcat.js';

const AREA = '00000000-0000-4000-8000-000000000001';
const BATCH = '00000000-0000-4000-8000-0000000000bb';
const ctx = { areaId: AREA, ver: 1, changeBatchId: '00000000-0000-4000-8000-0000000000cc', at: '2026-12-16T00:00:00.000Z' };
const col = (phys: string, logical: string, pk = false) => ({ phys, logical, t: 'V', len: '5', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
const payload = (extra: Record<string, unknown> = {}) => ({
  batchId: BATCH, fileHash: 'h', fileName: 'f.sql',
  draft: { tables: [
    { phys: 'PRJ_M', logical: '프로젝트기본', desc: null, logicalAlts: [], descAlts: [], columns: [col('PRJ_ID', '프로젝트ID', true)] },
    { phys: 'RQRM_D', logical: '요구사항내역', desc: null, logicalAlts: [], descAlts: [], columns: [col('RQ_ID', '요구사항ID', true), col('PRJ_ID', '프로젝트ID')] },
  ] },
  plan: {
    tables: [{ phys: 'PRJ_M', action: 'add', revive: null }, { phys: 'RQRM_D', action: 'add', revive: null }],
    relations: [{ child: 'RQRM_D', parentKind: 'file', parentPhys: 'PRJ_M', parentAreaId: null, parentEntityId: null, columns: [{ col: 'PRJ_ID', parentCol: 'PRJ_ID' }], status: 'new', take: true }],
  },
  otherEntities: {}, reviveEntities: {}, ...extra,
});
const reqOf = (kind: BatchRequest['kind'], p: unknown): BatchRequest => ({
  kind, requestKey: `${kind}:${BATCH}:1`, baseSeq: 0, expect: { importBatchId: BATCH, importBatchRev: 1 },
  actor: { id: 'u', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: null }, audit: { act: 'a', kind: 'work', target: 't', why: 'w', sysCode: 'HR' }, payload: p,
} as BatchRequest);

describe('[BH-import-021] collab 가져오기 — 분류 · 표준 상태 · 배치', () => {
  it('[BH-import-021] import_ddl — payload.std를 속성 s로 · 분류 _M → M · _D → A · FK 깊이별 전체 · 물리 보기 배치', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    const std = { [importStdKey('프로젝트ID', 'PRJ_ID')]: { s: 'ok', term: 'term-prj' }, [importStdKey('요구사항ID', 'RQ_ID')]: { s: 'unreg' } };
    const b = importExcelKind.build(doc, reqOf('import_ddl', payload({ std })), ctx);
    expect(b.review).toEqual([]);
    const live = liveItems(doc);
    const e = (phys: string) => live.entities.find((x) => x.phys === phys)!;
    expect([e('PRJ_M').cls, e('RQRM_D').cls]).toEqual(['M', 'A']);
    // D-181 — ok는 api가 준 용어 id를 term에 연결, unreg는 term 없음
    expect(e('RQRM_D').attrs.map((a) => [a.phys, a.s, a.term])).toEqual([['RQ_ID', 'unreg', undefined], ['PRJ_ID', 'ok', 'term-prj']]);
    const all = live.views.find((v) => v.id === 'all')!.pos, phys = live.views.find((v) => v.id === 'phys')!.pos;
    expect(all).toEqual(expect.arrayContaining([{ entity: e('PRJ_M').id, x: 60, y: 60 }, { entity: e('RQRM_D').id, x: 60, y: 360 }]));
    expect(phys).toEqual(expect.arrayContaining([{ entity: e('PRJ_M').id, x: 60, y: 60 }, { entity: e('RQRM_D').id, x: 60, y: 360 }]));
  });

  it('[BH-import-021] std가 없는 본문(옛 api)은 s를 쓰지 않는다', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    importExcelKind.build(doc, reqOf('import_excel', payload()), ctx);
    expect(liveItems(doc).entities.flatMap((x) => x.attrs).every((a) => a.s === undefined)).toBe(true);
  });

  it('[BH-import-021] import_dbcat — 전체 · 물리 보기 배치 없이 가져온 테이블 보기만, 분류는 쓴다', () => {
    const doc = createDoc({ systemCode: 'HR', area: AREA, ver: 1 });
    importDbcatKind.build(doc, reqOf('import_dbcat', payload({ view: { name: '가져온 테이블 (DB 카탈로그 X)' } })), ctx);
    const live = liveItems(doc);
    expect(live.views.map((v) => v.name)).toEqual(['가져온 테이블 (DB 카탈로그 X)']);
    expect(live.entities.map((x) => x.cls).sort()).toEqual(['A', 'M']);
  });

  it('[BH-import-021][D-181] 묶음 본문 검사 — std는 선택, 값은 { s: 표준 상태, term?: ok일 때만 용어 id }', () => {
    const k = importStdKey('프로젝트ID', 'PRJ_ID');
    const parse = (std: unknown) => parseBatchRequest(JSON.parse(JSON.stringify(reqOf('import_ddl', payload(std === undefined ? {} : { std })))));
    expect(parse({ [k]: { s: 'comb' } })).not.toBeNull();
    expect(parse({ [k]: { s: 'ok', term: 't1' } })).not.toBeNull();
    expect(parse(undefined)).not.toBeNull();
    expect(parse({ [k]: { s: 'zz' } })).toBeNull();
    expect(parse({ [k]: 'ok' })).toBeNull();
    expect(parse({ [k]: { s: 'unreg', term: 't1' } })).toBeNull();
    expect(parse({ [k]: { s: 'ok', term: 7 } })).toBeNull();
    expect(parse(['ok'])).toBeNull();
  });
});
