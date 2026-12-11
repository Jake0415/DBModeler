// T-P3-803 — 가져오기 계획이 읽는 문서 엔터티(docEntities)가 개인정보 직접 지정 · 코드 그룹을 버리지 않는다(확정본에서 되살릴 때 buildImport가 지킨다 — T-P3-802)
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, transactAtomic } from '@neodb/model-doc';
import { docEntities } from '../../src/model-imports/plan-context.js';

describe('docEntities', () => {
  it('[LG-R10] 속성의 sec · codeId를 싣고, 없는 속성에는 칸을 만들지 않는다', () => {
    const doc = new Y.Doc();
    const sec = { kind: 'unique', enc: 'two', basis: null, why: '주민번호' } as const;
    const base = { type: 'V', len: 10, scale: null, pk: false, nn: false, dom: null, desc: '' };
    transactAtomic(doc, (w) => addEntity(w, { id: 'e', name: '고객', phys: 'CUST', attrs: [{ ...base, id: 'a1', name: '주민번호', phys: 'RRN', sec, codeId: 'C-1' }, { ...base, id: 'a2', name: '비고', phys: 'RMK' }] }));
    const [a1, a2] = docEntities(doc).entities[0]!.attrs;
    expect(a1).toMatchObject({ id: 'a1', sec, codeId: 'C-1' });
    expect(Object.keys(a2!)).not.toContain('sec');
    expect(Object.keys(a2!)).not.toContain('codeId');
  });
});
