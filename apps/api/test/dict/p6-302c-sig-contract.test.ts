import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
import { DICT_SCHEMAS } from '../../src/dict/dict-schemas.js';

// T-P6-302c · F-1865 — DictSearchItem.sig 문자열 칸(words 항목 · dom · cls · grp · term · h)은 빈 문자열을 받지 않는다(model-doc isTermSig와 같은 규칙)
const sigSchema = (DICT_SCHEMAS.DictSearchItem as { properties: { sig: object } }).properties.sig;
const valid = new Ajv({ strict: false }).compile(sigSchema);
const ok = { term: 'T-1', words: ['W-1'], dom: 'D-1', cls: 'C1', grp: 'G1', h: 'abc' };

describe('[F-1865] DictSearchItem.sig 빈 문자열 거부', () => {
  it('채운 서명은 통과', () => {
    expect(valid(ok)).toBe(true);
    expect(valid({ term: 'T-1', h: 'abc' })).toBe(true);
  });
  it.each([
    ['words 항목', { ...ok, words: [''] }],
    ['dom', { ...ok, dom: '' }],
    ['cls', { ...ok, cls: '' }],
    ['grp', { ...ok, grp: '' }],
    ['term', { ...ok, term: '' }],
    ['h', { ...ok, h: '' }],
  ])('%s 빈 문자열은 거부', (_n, v) => {
    expect(valid(v)).toBe(false);
  });
});
