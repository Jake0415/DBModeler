// T-P6-G7B · F-1176 — 갱신이 새로 쓰는 타입(typeUsesOfTransaction) · TypeRetiredError · DocCtl.trial 중지 타입 판정
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { addAttribute, addEntity, deleteAttr, restoreGroup, setAttr, entitiesMap } from '@neodb/model-doc';
import { DOM_USE, TYPE_RETIRED_ISSUE, TYPE_RULES_LOCK_KEY, TypeRetiredError, liveTypeUses, retiredOfKeys, typeAbsOf, typeUsesOfTransaction, type TypeUse } from '../src/type-guard.js';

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

  it('[TP6G7B-02] dom 칸(도메인명)도 쓰기 — dom만 있는 새 속성 · dom만 바꿈 · type과 dom 둘 다(api usedAnywhere와 같은 규칙)', () => {
    const doc = new Y.Doc();
    addEntity(doc, { id: 'e9', name: '도메인엔터티' });
    let a = '';
    expect(usesOf(doc, () => { a = addAttribute(doc, 'e9', { name: 'dom만', dom: '코드QZ' }); })).toEqual([{ entityId: 'e9', attrId: a, dom: '코드QZ' }]);
    expect(usesOf(doc, () => setAttr(doc, 'e9', a, { dom: '번호QZ' }))).toEqual([{ entityId: 'e9', attrId: a, dom: '번호QZ' }]);
    let b = '';
    expect(usesOf(doc, () => { b = addAttribute(doc, 'e9', { name: '둘다', type: 'V', dom: '명V' }); })).toEqual([{ entityId: 'e9', attrId: b, type: 'V' }, { entityId: 'e9', attrId: b, dom: '명V' }]);
    expect(typeAbsOf([{ entityId: 'e9', attrId: b, type: 'V' }, { entityId: 'e9', attrId: b, dom: '명V' }])).toEqual([`${DOM_USE}명V`, 'V'].sort());
  });

  it('[TP6G7B-02] retiredOfKeys — 축약 · 도메인명(parseDomName) 모두 중지 타입 축약으로, 모르는 값 · 사용 타입은 null', () => {
    const types = [{ ab: 'QZ', status: '중지' }, { ab: 'V', status: '사용' }, { ab: 'Z', status: '사용' }];
    const got = retiredOfKeys(['QZ', `${DOM_USE}코드QZ`, `${DOM_USE}없는도메인`, 'V', `${DOM_USE}명V`, 'XX'], types);
    expect(Object.fromEntries(got)).toEqual({ QZ: 'QZ', [`${DOM_USE}코드QZ`]: 'QZ', [`${DOM_USE}없는도메인`]: null, V: null, [`${DOM_USE}명V`]: null, XX: null });
  });

  it('[TP6G7B-03] liveTypeUses — 묶음 안 여러 트랜잭션에서 모은 쓴 곳 중 지금 문서에 그대로 남은 것만(중복 · 나중에 바뀜 · 지움 · 참조 사본 · 없는 엔터티 빠짐)', () => {
    const doc = new Y.Doc();
    addEntity(doc, { id: 'e1', name: '남음' });
    const a = addAttribute(doc, 'e1', { name: 'a', type: 'V', dom: '명V' });
    const b = addAttribute(doc, 'e1', { name: 'b', type: 'N' });
    const c = addAttribute(doc, 'e1', { name: 'c', type: 'D' });
    addEntity(doc, { id: 'e2', name: '참조' });
    const r = addAttribute(doc, 'e2', { name: 'r', type: 'V' });
    doc.transact(() => entitiesMap(doc).get('e2')!.set('ref', { area: 'x', ver: 1 }));
    setAttr(doc, 'e1', b, { type: 'Q' });
    deleteAttr(doc, 'e1', c, 'tester');
    const uses: TypeUse[] = [
      { entityId: 'e1', attrId: a, type: 'V' }, { entityId: 'e1', attrId: a, type: 'V' }, { entityId: 'e1', attrId: a, dom: '명V' },
      { entityId: 'e1', attrId: b, type: 'N' }, { entityId: 'e1', attrId: b, type: 'Q' }, { entityId: 'e1', attrId: c, type: 'D' },
      { entityId: 'e2', attrId: r, type: 'V' }, { entityId: 'e-없음', attrId: 'x', type: 'V' }, { entityId: 'e1', attrId: 'a-없음', type: 'V' },
    ];
    expect(liveTypeUses(doc, uses)).toEqual([{ entityId: 'e1', attrId: a, type: 'V' }, { entityId: 'e1', attrId: a, dom: '명V' }, { entityId: 'e1', attrId: b, type: 'Q' }]);
    expect(TYPE_RETIRED_ISSUE).toBe('type_retired'); // api collabFailureError가 detail.reason retired로 바꾸는 코드
  });

  it('[TP6G7B-RR1-01] 기존 속성은 바뀐 칸만 쓰기 — 옛 중지 축약명이 남은 속성에서 도메인만 지움 · 바꿈은 type을 다시 보지 않음, 새 속성 · 되살림은 두 칸 모두', () => {
    const doc = new Y.Doc();
    addEntity(doc, { id: 'e1', name: '옛타입' });
    let a = '';
    // 새 속성 — 두 칸 모두
    expect(usesOf(doc, () => { a = addAttribute(doc, 'e1', { name: '옛', type: 'QZ', dom: '코드V' }); })).toEqual([{ entityId: 'e1', attrId: a, type: 'QZ' }, { entityId: 'e1', attrId: a, dom: '코드V' }]);
    // D-110: QZ를 중지한 뒤에도 이 속성의 type 칸에는 QZ가 남는다 — 도메인만 바꿈 = dom만
    expect(usesOf(doc, () => setAttr(doc, 'e1', a, { dom: '명V' }))).toEqual([{ entityId: 'e1', attrId: a, dom: '명V' }]);
    // 도메인만 지움 = 새로 쓰는 것 없음(남은 type QZ를 다시 보지 않음)
    expect(usesOf(doc, () => setAttr(doc, 'e1', a, { dom: '' }))).toEqual([]);
    // 같은 속성에서 type을 다른 값으로 = type만(그 값이 중지면 거절)
    setAttr(doc, 'e1', a, { dom: '명V' });
    expect(usesOf(doc, () => setAttr(doc, 'e1', a, { type: 'QY' }))).toEqual([{ entityId: 'e1', attrId: a, type: 'QY' }]);
    // 두 칸 모두 바꿈 = 두 칸
    expect(usesOf(doc, () => setAttr(doc, 'e1', a, { type: 'V', dom: '번호V' }))).toEqual([{ entityId: 'e1', attrId: a, type: 'V' }, { entityId: 'e1', attrId: a, dom: '번호V' }]);
    // 되살림 = 두 칸 모두
    setAttr(doc, 'e1', a, { type: 'QZ', dom: '코드V' });
    usesOf(doc, () => deleteAttr(doc, 'e1', a, 'tester'));
    const mark = (entitiesMap(doc).get('e1')!.get('attrs') as Y.Map<Y.Map<unknown>>).get(a)!.get('del') as { grp: string };
    expect(usesOf(doc, () => restoreGroup(doc, mark.grp))).toEqual([{ entityId: 'e1', attrId: a, type: 'QZ' }, { entityId: 'e1', attrId: a, dom: '코드V' }]);
  });

  it('TypeRetiredError · 잠금 키', () => {
    const e = new TypeRetiredError(['QZ']);
    expect(e).toBeInstanceOf(Error);
    expect(e.types).toEqual(['QZ']);
    expect(e.message).toContain('QZ');
    expect(TYPE_RULES_LOCK_KEY).toBe('types.rules'); // api types.sql lockTypeRules와 같은 키
  });
});
