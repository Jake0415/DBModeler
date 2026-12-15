import { describe, expect, it } from 'vitest';
import {
  DICT_COMPARE_POINT_RE, DICT_COMPARE_RESULTS, DICT_COMPARE_RESULT_NAME, ERRORS, ENTITY_CLASS_INFO, ENTITY_TYPE_NAME, EXPORT_APPENDIX_KINDS, LIBRARY_REF_COPY, LIBRARY_RULE,
  SUBTYPE_STRATEGY_INFO, SYSCOL_EXCL_PRESETS, SYSCOL_EXCLUDABLE, apiError, attrSecuritySavedText, dictCompareCsvTitle, dictCompareFileName, dictCompareSummary, isEntityClass,
  isEntityLevel, isEntityType, libChangedText, libraryInUseText, subtypeDefFrom, subtypeStrategyOf, syscolSavedText,
} from '../src/index.js';

/** T-P5-402 W2 계약 — 모델 문서 칸 파서 · 목업 글(33-w2-mockup) · 오류 코드 */
describe('모델 문서 칸 (403이 이어받는다)', () => {
  it('분류 · 단계 · 유형 값 — 목업 W2_CLS · W2_LV · W2_TY 글자', () => {
    expect(Object.entries(ENTITY_CLASS_INFO).map(([k, v]) => `${k}:${v.name}:${v.level}`)).toEqual(['K:키:essential', 'M:메인:essential', 'A:행위:practical']);
    expect(Object.values(ENTITY_TYPE_NAME)).toEqual(['일반', '가상', '추가', '외부', '폐기']);
    expect([isEntityClass('K'), isEntityClass('기본'), isEntityLevel('practical'), isEntityLevel('실용적'), isEntityType('retired'), isEntityType('')]).toEqual([true, false, true, false, true, false]);
  });
  it('서브타입 정의 파서 — 모양이 틀리면 null, one은 저장하지 않음, 겹친 id 하나로', () => {
    expect(subtypeDefFrom({ kind: 'excl', disc: 'a1', kids: ['e2', 'e3', 'e2'], phys: 'split' })).toEqual({ kind: 'excl', disc: 'a1', kids: ['e2', 'e3'], phys: 'split' });
    expect(subtypeDefFrom({ kind: 'incl', kids: [], phys: 'one' })).toEqual({ kind: 'incl', disc: null, kids: [] });
    for (const bad of [null, [], { kind: '배타', kids: [] }, { kind: 'excl' }, { kind: 'excl', kids: [''] }, { kind: 'excl', kids: [], disc: '' }, { kind: 'excl', kids: [], phys: 'merge' }, { kind: 'excl', kids: Array.from({ length: 21 }, (_, i) => `e${i}`) }]) {
      expect(subtypeDefFrom(bad)).toBeNull();
    }
    expect(subtypeStrategyOf(null)).toBe('one');
    expect(subtypeStrategyOf({ kind: 'excl', disc: null, kids: [], phys: 'each' })).toBe('each');
    expect(SUBTYPE_STRATEGY_INFO.one.name).toBe('한 테이블로 합침');
  });
});

describe('목업 글 (33 §3)', () => {
  it('[BH-settings-160][BH-settings-161] 시스템 컬럼 추가 · 빼기 토스트 — 적용 시점(물리 보기 바로 · 다음 DDL 만들기부터)', () => {
    expect(syscolSavedText('add', '등록일시', 'REG_DT')).toBe('시스템 컬럼 ‘등록일시’(REG_DT)을(를) 추가했습니다 — 모든 시스템의 물리 보기에 바로 붙고, 다음 DDL 만들기부터 DDL에도 붙습니다 · 감사 로그에 기록');
    expect(syscolSavedText('remove', '등록일시', 'REG_DT')).toBe('시스템 컬럼 ‘등록일시’(REG_DT)을(를) 뺐습니다 — 모든 시스템의 물리 보기에서 바로 빠지고, 다음 DDL 만들기부터 DDL에서도 빠집니다 · 감사 로그에 기록');
    expect(SYSCOL_EXCL_PRESETS.every((p) => p.every((x) => (SYSCOL_EXCLUDABLE as readonly string[]).includes(x)))).toBe(true);
  });
  it('라이브러리 기준 · 참조 사본 범위 · 보안 저장 토스트', () => {
    expect(LIBRARY_RULE).toBe('source-latest-confirmed-lib-flag');
    expect(LIBRARY_REF_COPY).toBe('full');
    expect(libraryInUseText(3)).toBe('다른 업무 영역 3곳이 참조 중이라 등록을 해제할 수 없습니다 — [사용처]에서 참조하는 영역을 확인하세요');
    expect(attrSecuritySavedText('주민번호')).toBe('‘주민번호’ 보안 속성을 직접 지정했습니다 — 확정 결재에서 DA가 확인합니다');
    expect(libChangedText({ areaId: 'a', areaName: '주문', srcAreaName: '고객', ver: 3, entityNames: ['고객'] })).toMatchObject({ title: '주문 — 공통 엔터티 원본에 새 확정본(고객 v3)', href: '/model?area=a' });
  });
  it('[BH-dict-history-027] 시점 비교 요약 · CSV 첫 줄 · 파일 이름', () => {
    expect(DICT_COMPARE_RESULTS.map((k) => DICT_COMPARE_RESULT_NAME[k])).toEqual(['추가', '추가 후 사용 중지', '변경', '사용 중지', '삭제 보관']);
    expect(dictCompareSummary({ added: 1, added_retired: 0, changed: 2, retired: 0, archived: 1 }, 4)).toBe('4개 항목 · 추가 1 · 추가 후 사용 중지 0 · 변경 2 · 사용 중지 0 · 삭제 보관 1');
    expect(dictCompareCsvTitle('처음', '지금')).toBe('시점 비교: 처음 → 지금');
    expect(dictCompareFileName(12)).toBe('표준사전_시점비교_12건.csv');
    for (const ok of ['start', 'now', 'pub3', 'd7', 'd30', '2026-12-01T09:00+09:00', '2026-12-01T00:00:00.000Z']) expect(DICT_COMPARE_POINT_RE.test(ok)).toBe(true);
    for (const bad of ['pub0', 'd5', '2026-12-01', 'later']) expect(DICT_COMPARE_POINT_RE.test(bad)).toBe(false);
    expect(EXPORT_APPENDIX_KINDS).toEqual(['rate', 'unmap']);
  });
});

describe('오류 코드', () => {
  it('[BH-model-549] LIBRARY_IN_USE — 409 · 목업 거부 문구 · 수 자리', () => {
    expect(ERRORS.LIBRARY_IN_USE).toMatchObject({ status: 409, area: 'conflict' });
    expect(apiError('LIBRARY_IN_USE', { count: 2 }).message).toBe(libraryInUseText(2));
  });
});
