import { describe, expect, it } from 'vitest';
import { DICT_CHANGE_ACT_FILTERS, DICT_DIRECT_KEY_PREFIX, dictChangeOriginOf } from '@neodb/domain';
import { DICT_DIRECT_KEY_PREFIX_DB, type DictChangeFilterDb, type DictChangeRowDb } from '../src/dict-changes.js';

// T-P2-201b 변경 내역 조회 도우미의 값 목록이 @neodb/domain 계약과 같은지(worktree 접합 때문에 db는 domain을 import하지 않는다). DB 동작은 integration/dict-changes.integration.ts.
describe('dict-changes 값 목록 = domain 계약', () => {
  it('직접 반영 문서 key 접두어가 같다', () => {
    expect(DICT_DIRECT_KEY_PREFIX_DB).toBe(DICT_DIRECT_KEY_PREFIX);
    expect(dictChangeOriginOf(`${DICT_DIRECT_KEY_PREFIX_DB}x`)).toBe('direct');
  });
  it('종류 필터 값이 같다', () => {
    const acts: Array<DictChangeFilterDb['act']> = ['all', 'add', 'change', 'retire', 'publish'];
    expect(acts).toEqual([...DICT_CHANGE_ACT_FILTERS]);
    const origin: Array<DictChangeRowDb['origin']> = ['approved', 'direct'];
    expect(origin).toHaveLength(2);
  });
});
