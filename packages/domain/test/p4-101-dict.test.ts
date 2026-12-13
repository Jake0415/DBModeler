import { describe, expect, it } from 'vitest';
import { DICT_BATCH_DESC_APPEND, DICT_BATCH_RECHECK_MAX, NOTIFY_KINDS, candReviewText, dictBatchRecheckToast, type DictReadiness } from '../src/index.js';

/** T-P4-101 사전 일괄 · 후보 계약 보강의 domain 몫 — F-1315 · BH-excel-import-123 · MD-43 · BH-import-excel-089 */
describe('T-P4-101 사전 일괄 계약 보강', () => {
  it('[BH-excel-import-033][F-1315] 열 매핑 예약 값 ‘설명에 덧붙이기’', () => {
    expect(DICT_BATCH_DESC_APPEND).toBe('@desc+');
  });
  it('[BH-excel-import-123] 결재 재검사에서 막힐 항목 — 신청하지 않고 그 행을 오류로 돌린 뒤 토스트(목업 excel-import.html 1025줄)', () => {
    const items = [{ name: '산출물', problems: ['같은 이름이 사전에 있음(W-0102) — 변경으로'] }, { name: '완화', problems: ['영문약어명 6자 초과', '형식'] }, { name: 'A', problems: ['x'] }, { name: 'B', problems: ['y'] }];
    expect(dictBatchRecheckToast({ count: 4, items, rowCount: 5 })).toBe('결재 재검사에서 막힐 항목이 4건 있습니다 — 산출물: 같은 이름이 사전에 있음(W-0102) — 변경으로 · 완화: 영문약어명 6자 초과 · A: x. 그 5행을 오류로 돌려 결과 검토를 열었습니다. 고친 뒤 신청하세요');
    expect(dictBatchRecheckToast({ count: 1, items: items.slice(0, 1), rowCount: 0 })).toBe('결재 재검사에서 막힐 항목이 1건 있습니다 — 산출물: 같은 이름이 사전에 있음(W-0102) — 변경으로. 고친 뒤 신청하세요');
    expect(DICT_BATCH_RECHECK_MAX).toBe(200);
    // [TP4101-07] 200건을 넘으면 items · rows는 잘리지만 토스트는 전체 수(count · rowCount)로 센다
    const many = Array.from({ length: DICT_BATCH_RECHECK_MAX }, (_, i) => ({ name: `N${i}`, problems: ['p'] }));
    expect(dictBatchRecheckToast({ count: 250, items: many, rowCount: 310 })).toBe('결재 재검사에서 막힐 항목이 250건 있습니다 — N0: p · N1: p · N2: p. 그 310행을 오류로 돌려 결과 검토를 열었습니다. 고친 뒤 신청하세요');
  });
  it('[MD-43] 후보 승인 뒤 반영 — 후보가 나온 업무 영역의 모델러에게 ‘재검토 가능’(rev) 알림, [표준 맞추기]로', () => {
    expect(NOTIFY_KINDS).toContain('rev');
    expect(candReviewText({ docId: 'DR-2026-0012', areaId: 'a 1', areaName: '인사', names: ['제출일자', '승인자명'] })).toEqual({
      title: 'DR-2026-0012 반영 — 후보였던 2건이 표준이 됐습니다. 인사 재검토 가능',
      body: '제출일자, 승인자명 · [표준 맞추기]에서 다시 판정하세요',
      href: '/standardize?area=a%201',
    });
    expect(candReviewText({ docId: 'D', areaId: 'x', areaName: '영역', names: Array.from({ length: 400 }, (_, i) => `이름${i}`) }).body.length).toBeLessThanOrEqual(1000);
  });
  it('[BH-import-excel-089] 사전 준비도 — 단어 · 용어(기관) · 결재 중인 단어 · 용어 추가(열람 범위 안)', () => {
    const r: DictReadiness = { words: 3284, wordsOrg: 12, terms: 13176, termsOrg: 40, pendAdds: 2 };
    expect(Object.keys(r)).toEqual(['words', 'wordsOrg', 'terms', 'termsOrg', 'pendAdds']);
  });
});
