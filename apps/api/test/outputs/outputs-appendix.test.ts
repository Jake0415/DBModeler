import { describe, expect, it } from 'vitest';
import { EXPORT_APPENDIX_WHY } from '@neodb/domain';
import { appendixOf, parseCreate } from '../../src/outputs/exports.service';
import { toExport, type ExportRow } from '../../src/outputs/outputs.sql';

/*
 * T-P5-301 — 산출물 부록(OUT-R05) · 같은 결과 옵션 중복 제거(OUT-R03). 계약 조각 model-w2 ExportCreateAppendixFields · ExportAppendixFields(x-adds-to outputs).
 * 실제 넣을 부록 = @neodb/rules exportAppendixEffective(따로 계산하지 않는다) — 넣을 수 없거나 본문과 같은 부록은 400이 아니라 빼고 이유를 행에 남긴다.
 */
describe('[OUT-R05][OUT-R03] 만들기 본문의 부록(parseCreate · appendixOf)', () => {
  it('[OUT-R05] appendix { rate, unmap }를 받고, 없으면 부록 없음(처음엔 꺼짐)', () => {
    expect(parseCreate({ kind: 'table_def', appendix: { rate: true, unmap: true } }).appendix).toEqual({ rate: true, unmap: true });
    expect(parseCreate({ kind: 'table_def', appendix: { unmap: true } }).appendix).toEqual({ unmap: true });
    expect(parseCreate({ kind: 'table_def' }).appendix).toBeUndefined();
  });

  it('[OUT-R05] 모양이 틀리면 400 VALIDATION_FORMAT(field appendix) — 객체 아님 · 모르는 칸 · 상속 이름 · 불리언 아님', () => {
    for (const bad of [true, [], null, { rate: 'yes' }, { other: true }, JSON.parse('{"__proto__": true}'), { constructor: true }]) {
      let err: { getStatus(): number; getResponse(): Record<string, unknown> } | undefined;
      try { parseCreate({ kind: 'table_def', appendix: bad }); } catch (e) { err = e as typeof err; }
      expect(err?.getStatus(), JSON.stringify(bad)).toBe(400);
      expect(err?.getResponse(), JSON.stringify(bad)).toMatchObject({ code: 'VALIDATION_FORMAT', field: 'appendix' });
    }
  });

  it('[OUT-R05][OUT-R03] 실제 넣을 부록 — 테이블 정의서 xlsx는 고른 그대로, 준수검사 결과는 둘 다 빼고 dupRate · dupUnmap, ERD png · svg는 image', () => {
    expect(appendixOf('table_def', 'xlsx', { rate: true, unmap: true })).toEqual({ rate: true, unmap: true, dropped: {} });
    expect(appendixOf('table_def', 'pdf', { unmap: true })).toEqual({ rate: false, unmap: true, dropped: {} });
    expect(appendixOf('compliance', 'xlsx', { rate: true, unmap: true })).toEqual({ rate: false, unmap: false, dropped: { rate: 'dupRate', unmap: 'dupUnmap' } });
    expect(appendixOf('erd', 'png', { rate: true })).toEqual({ rate: false, unmap: false, dropped: { rate: 'image' } });
    expect(appendixOf('erd', 'pdf', { rate: true, unmap: true })).toEqual({ rate: true, unmap: true, dropped: {} });
    expect(appendixOf('table_def', 'xlsx', undefined)).toBeNull();
    expect(Object.keys(EXPORT_APPENDIX_WHY).sort()).toEqual(['dupRate', 'dupUnmap', 'image']);
  });

  it('[OUT-R05] 응답 행 — options.appendix가 있으면 Export.appendix로 그대로, 없으면 칸 없음', () => {
    const row = {
      id: 'x', kind: 'compliance', systemCode: 'ERP', areaId: 'a', ver: 1, basisKind: 'confirmed', docId: null, snapshotId: 's', snapshotHash: 'a'.repeat(64), dbms: 'Oracle', preset: null,
      options: { scope: 'area', appendix: { rate: false, unmap: false, dropped: { rate: 'dupRate' } } }, typeRulesVer: 0, namingTemplateId: 'default', namingTemplateVer: 1, rendererVer: 1,
      fileName: 'f.xlsx', fileKey: null, fileSha256: null, bytes: null, lineCount: null, piiCols: [], reason: null, by: 'u', at: new Date('2026-12-15T00:00:00Z'), status: 'queued',
      format: 'xlsx', entityIds: [], renderMeta: null, renderNonce: null,
    } as unknown as ExportRow;
    expect(toExport(row, undefined).appendix).toEqual({ rate: false, unmap: false, dropped: { rate: 'dupRate' } });
    expect(toExport({ ...row, options: { scope: 'area' } } as ExportRow, undefined)).not.toHaveProperty('appendix');
  });
});
