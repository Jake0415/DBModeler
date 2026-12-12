// T-P4-005 수정 1(TP4005-01) — 작업본 미리보기 자료: 공동 편집 문서에서 읽은 항목 중 엔터티 · 관계만 미리보기 모델로
import { describe, expect, it, vi } from 'vitest';
import type { Area } from '@neodb/api-client';
import { readWorkModel } from '../src/pages/outputs/workModel';
import { readWorkItems } from '../src/shell/treeSource';

vi.mock('../src/shell/treeSource', () => ({ readWorkItems: vi.fn() }));

describe('[BH-outputs-014] 작업본 미리보기 자료(readWorkModel)', () => {
  it('[BH-outputs-014] 트리와 같은 작업본 읽기(readWorkItems)로 받은 엔터티 · 관계만 돌려준다', async () => {
    const ents = [{ id: 'e1' }], rels = [{ id: 'r1' }];
    vi.mocked(readWorkItems).mockResolvedValue({ entities: ents, relations: rels, views: [{ id: 'v1' }], memos: [] } as never);
    const area = { id: 'a1' } as Area;
    const ac = new AbortController();
    await expect(readWorkModel(area, ac.signal)).resolves.toEqual({ entities: ents, relations: rels });
    expect(vi.mocked(readWorkItems)).toHaveBeenCalledWith(area, ac.signal);
  });
});
