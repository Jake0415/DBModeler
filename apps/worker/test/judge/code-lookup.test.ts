import { describe, expect, it } from 'vitest';
import { judgeIdKey } from '@neodb/domain';
import type { ModelCheckModel } from '@neodb/rules';
import { attrCodeRefs } from '../../src/judge/code-lookup.js';

describe('[MD-32] 속성 코드 그룹 역참조(T-P3-902)', () => {
  it('살아 있는 속성의 codeId만 — 지운 속성 · 지운 · 참조 엔터티는 빼고, 이미 있는 줄 · 같은 줄은 한 번', () => {
    const at = (id: string, codeId?: string, o: object = {}) => ({ id, name: id, phys: id, ...(codeId ? { codeId } : {}), ...o });
    const model = { relations: [], entities: [
      { id: 'e1', name: 'a', attrs: [at('a1', 'C-1'), at('a2'), at('a3', 'C-1', { del: { at: 'x' } }), at('a4', 'C-2')] },
      { id: 'e2', name: 'b', attrs: [at('a1', 'C-1')] },
      { id: 'e3', name: 'c', ref: { area: 'x', id: 'y' }, attrs: [at('b1', 'C-1')] },
      { id: 'e4', name: 'd', del: { at: 'x' }, attrs: [at('b2', 'C-1')] },
    ] } as unknown as ModelCheckModel;
    expect(attrCodeRefs(model, [{ itemId: 'a4', refKind: 'code', refKey: judgeIdKey('C-2'), entId: 'e1' }])).toEqual([{ itemId: 'a1', refKind: 'code', refKey: judgeIdKey('C-1'), entId: 'e1' }]);
  });
});
