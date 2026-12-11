// T-P3-049 — 도메인 폼 논리 타입 순서 = 목업(app.js TYPES0 464줄 — 기본 타입 차례, 추가한 타입은 뒤). 서버 목록은 축약명 순이라 그대로 쓰면 첫 선택지가 바뀐다(MD-03).
import { describe, expect, it } from 'vitest';
import { typeOrder } from '../src/pages/dictionary/request/domainTypes';

const t = (...abs: string[]) => abs.map((ab) => ({ ab }));
describe('typeOrder', () => {
  it('[MD-03] 기본 타입은 목업 차례, 나머지는 받은 차례로 뒤에', () => {
    expect(typeOrder(t('B', 'C', 'D', 'G', 'L', 'N', 'T', 'V', 'XML', 'Z')).map((x) => x.ab)).toEqual(['C', 'V', 'N', 'D', 'T', 'L', 'B', 'XML', 'G', 'Z']);
  });
  it('빈 목록 · 받은 배열은 바꾸지 않는다', () => {
    const src = t('V', 'C');
    expect(typeOrder([])).toEqual([]);
    expect(typeOrder(src).map((x) => x.ab)).toEqual(['C', 'V']);
    expect(src.map((x) => x.ab)).toEqual(['V', 'C']);
  });
});
