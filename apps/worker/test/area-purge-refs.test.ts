import { describe, expect, it } from 'vitest';
import { snapshotRefs } from '../src/jobs/area-purge.js';

// T-P6-202 수정 1(TP6202-01) — 자동 영구 삭제가 사본 본문의 참조를 놓치지 않는다(API area-life.reads snapshotEnts와 같은 읽기)
describe('snapshotRefs — 사본 본문 엔터티의 참조 영역', () => {
  it('[TP6202-01] 참조 영역 id(소문자) · 참조 아님은 null · 모양이 다른 항목은 건너뜀', () => {
    const A = 'AAAAAAAA-0000-4000-8000-000000000001';
    expect(snapshotRefs({ entities: [{ ref: { area: A } }, { ref: null }, { name: '실체' }, { ref: { area: '' } }, { ref: { area: 3 } }, null, 'x'] })).toEqual([
      { ref: { area: A.toLowerCase() } }, { ref: null }, { ref: null }, { ref: null }, { ref: null },
    ]);
  });
  it('entities 배열이 없으면 null(작업본으로 넘어간다)', () => {
    expect(snapshotRefs({})).toBeNull();
    expect(snapshotRefs(null)).toBeNull();
    expect(snapshotRefs({ entities: 'x' })).toBeNull();
  });
});
