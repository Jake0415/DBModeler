// T-P6-G7B · F-1176 — 갱신이 새로 쓰는 타입(typeUsesOfTransaction) · TypeRetiredError · DocCtl.trial 중지 타입 판정
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { addAttribute, addEntity, deleteAttr, restoreGroup, setAttr, entitiesMap } from '@neodb/model-doc';
import { TYPE_RULES_LOCK_KEY, TypeRetiredError, typeAbsOf, typeUsesOfTransaction, type TypeUse } from '../src/type-guard.js';

/** 한 편집이 새로 쓴 타입 */
function usesOf(doc: Y.Doc, fn: () => void): TypeUse[] {
  let got: TypeUse[] = [];
  const h = (tr: Y.Transaction) => { got = [...got, ...typeUsesOfTransaction(tr)]; };
  doc.on('afterTransaction', h);
  try { fn(); } finally { doc.off('afterTransaction', h); }
  return got;
}

describe('F-1176 typeUsesOfTransaction', () => {
  it('새 엔터티 · 새 속성 · type 바꿈 · 되살림은 쓰기, 다른 칸 · 지운 속성 · 빈 타입은 아님', () => {
    const doc = new Y.Doc();
    expect(usesOf(doc, () => addEntity(doc, { id: 'e1', name: '엔터티' }))).toEqual([]);
    let a1 = '';
    expect(usesOf(doc, () => { a1 = addAttribute(doc, 'e1', { name: '속성1', type: 'V' }); })).toEqual([{ entityId: 'e1', attrId: a1, type: 'V' }]);
    expect(usesOf(doc, () => setAttr(doc, 'e1', a1, { name: '이름만' }))).toEqual([]);
    expect(usesOf(doc, () => setAttr(doc, 'e1', a1, { type: 'N' }))).toEqual([{ entityId: 'e1', attrId: a1, type: 'N' }]);
    expect(usesOf(doc, () => addAttribute(doc, 'e1', { name: '빈타입' }))).toEqual([]);
    const grp = usesOf(doc, () => deleteAttr(doc, 'e1', a1, 'tester'));
    expect(grp).toEqual([]);
    const del = entitiesMap(doc).get('e1')!.get('attrs') as Y.Map<Y.Map<unknown>>;
    const mark = del.get(a1)!.get('del') as { grp: string };
    expect(usesOf(doc, () => restoreGroup(doc, mark.grp))).toEqual([{ entityId: 'e1', attrId: a1, type: 'N' }]);
  });

  it('다른 문서에서 엔터티째 들어온 갱신(속성 포함) = 그 속성 전부 · 참조 사본은 아님', () => {
    const src = new Y.Doc();
    addEntity(src, { id: 'e2', name: '들어옴' });
    const a = addAttribute(src, 'e2', { name: 'x', type: 'D' });
    const b = addAttribute(src, 'e2', { name: 'y', type: 'V' });
    const dst = new Y.Doc();
    dst.getMap('entities'); // 서버 문서 · 작업용 사본은 적재 때 루트 맵이 이미 있다
    const got = usesOf(dst, () => Y.applyUpdate(dst, Y.encodeStateAsUpdate(src)));
    expect(got).toEqual([{ entityId: 'e2', attrId: a, type: 'D' }, { entityId: 'e2', attrId: b, type: 'V' }].sort((p, q) => (p.attrId < q.attrId ? -1 : 1)));
    expect(typeAbsOf(got)).toEqual(['D', 'V']);
    // 참조 사본(ref) — 원본 확정본 복사라 새로 쓰는 것이 아니다
    const ref = new Y.Doc();
    addEntity(ref, { id: 'e3', name: '참조' });
    addAttribute(ref, 'e3', { name: 'z', type: 'V' });
    ref.transact(() => entitiesMap(ref).get('e3')!.set('ref', { area: 'a', ver: 1 }));
    const dst2 = new Y.Doc();
    dst2.getMap('entities');
    expect(usesOf(dst2, () => Y.applyUpdate(dst2, Y.encodeStateAsUpdate(ref)))).toEqual([]);
  });

  it('TypeRetiredError · 잠금 키', () => {
    const e = new TypeRetiredError(['QZ']);
    expect(e).toBeInstanceOf(Error);
    expect(e.types).toEqual(['QZ']);
    expect(e.message).toContain('QZ');
    expect(TYPE_RULES_LOCK_KEY).toBe('types.rules'); // api types.sql lockTypeRules와 같은 키
  });
});
