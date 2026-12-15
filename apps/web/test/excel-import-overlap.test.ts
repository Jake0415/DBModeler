// T-P5-006 · F-1600 — 사전 엑셀 일괄 [신청] 409 DICT_BATCH_CHANGED + detail.overlap(겹친 신청): 토스트 글 · 결과 검토에서 열 행(BH-excel-import-124)
import { describe, expect, it } from 'vitest';
import { dictBatchOverlapToast } from '@neodb/domain';
import { overlapOf } from '../src/pages/excel-import/submitRules';

describe('[BH-excel-import-124] 신청 — 진행 중인 다른 신청과 겹침', () => {
  it('[BH-excel-import-124] DICT_BATCH_CHANGED + overlap이면 토스트(목업 excel-import.html 1027줄 · domain dictBatchOverlapToast)와 열 행(첫 겹친 행 번호)', () => {
    const o = overlapOf('DICT_BATCH_CHANGED', { what: 'rows', rows: [1, 4], overlap: [{ n: 4, name: '고객' }, { n: 1, name: '거래' }] });
    expect(o).toEqual({ row: 1, toast: dictBatchOverlapToast(['거래', '고객']) });
    expect(o!.toast).toBe('진행 중인 다른 신청과 겹치는 행이 있습니다 — 거래, 고객. 결과 검토에서 그 행을 다시 확인하세요');
  });

  it('[BH-excel-import-124] overlap이 없거나 비었거나 다른 코드면 null(기존 DICT_BATCH_CHANGED 처리)', () => {
    expect(overlapOf('DICT_BATCH_CHANGED', { what: 'rows', rows: [1] })).toBeNull();
    expect(overlapOf('DICT_BATCH_CHANGED', { what: 'rows', overlap: [] })).toBeNull();
    expect(overlapOf('CONFLICT_STATE', { overlap: [{ n: 1, name: 'x' }] })).toBeNull();
    expect(overlapOf('DICT_BATCH_CHANGED', null)).toBeNull();
    expect(overlapOf('DICT_BATCH_CHANGED', { overlap: [{ n: 'x', name: 1 }] })).toBeNull();
  });
});
