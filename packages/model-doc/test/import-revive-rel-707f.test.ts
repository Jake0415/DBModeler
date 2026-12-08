// T-P2-707f — S-20 결함(F-501): 다시 가져오기의 되살리기(revive · deleted)가 관계 id를 새로 만듦.
// 기대(26 §8-2 원칙 4 · 목업 import-excel W-3 · WR-06): 같은 부모 · 자식 · FK 짝의 지운 관계는 del 표시를 풀어 같은 id로 되살린다. 파일에 새로 생긴 관계만 새 id.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addEntity, addRelation, buildImport, checkStructure, createDoc, deleteEntity, liveItems, relationsMap, reviveEntity, type ImportInput } from '../src/index.js';

const META = { systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 };
const seqIds = (pre: string) => { let n = 0; return () => `${pre}-${String(++n).padStart(3, '0')}`; };
const col = (phys: string, logical: string, o: { pk?: boolean; required?: boolean } = {}) => ({
  phys, logical, t: 'VARCHAR2', len: '10', scale: null, pk: o.pk ?? false, required: o.required ?? false, defaultValue: null, desc: null, fkCand: null,
});
const table = (phys: string, logical: string, columns: ReturnType<typeof col>[]) => ({ phys, logical, desc: null, logicalAlts: [], descAlts: [], columns });
const rel = (child: string, parentKind: 'file' | 'target', parentPhys: string, cols: [string, string][], id?: string) => ({
  child, parentKind, parentPhys, parentAreaId: parentKind === 'target' ? META.area : null, parentEntityId: id ?? null,
  columns: cols.map(([c, p]) => ({ col: c, parentCol: p })), status: 'new' as const, take: true,
});

const T3 = table('T3', '부서', [col('T3_CD', '부서코드', { pk: true }), col('T3_NM', '부서명')]);
const T4 = (extra: ReturnType<typeof col>[] = []) => table('T4', '사원', [
  col('T4_NO', '사원번호', { pk: true }), col('T1_CD', '회사코드', { required: true }), col('T3_CD', '부서코드'), ...extra,
]);
const RELS = [rel('T4', 'target', 'T1', [['T1_CD', 'T1_CD']], 'e-t1'), rel('T4', 'file', 'T3', [['T3_CD', 'T3_CD']])];

/** F1 기존 영역(T1) */
function area() {
  const doc = createDoc(META);
  addEntity(doc, { id: 'e-t1', name: '회사', phys: 'T1', attrs: [{ id: 'a-t1-cd', name: '회사코드', phys: 'T1_CD', pk: true, nn: true }] });
  return doc;
}
const firstImport = (doc: Y.Doc): ReturnType<typeof buildImport> => buildImport(doc, {
  batchId: 'b2', draft: { tables: [T3, T4()] },
  plan: { tables: [{ phys: 'T3', action: 'add', revive: null }, { phys: 'T4', action: 'add', revive: null }], relations: RELS },
  otherEntities: {}, reviveEntities: {}, newId: seqIds('b2'),
});
/** 가져오기 취소(collab restore — 엔터티를 deleteEntity로 제자리 지움, 이어진 관계도 같은 grp) */
const undo = (doc: Y.Doc, ids: string[], grp: string) => { for (const id of ids) deleteEntity(doc, id, { by: 'u', at: 't', grp }); };
const reimport = (doc: Y.Doc, ids: { t3: string; t4: string }, o: { t4?: ReturnType<typeof T4>; rels?: ReturnType<typeof rel>[] } = {}): ReturnType<typeof buildImport> => {
  const input: ImportInput = {
    batchId: 'b3', draft: { tables: [T3, o.t4 ?? T4()] },
    plan: {
      tables: [{ phys: 'T3', action: 'revive', revive: { source: 'deleted', entityId: ids.t3 } }, { phys: 'T4', action: 'revive', revive: { source: 'deleted', entityId: ids.t4 } }],
      relations: o.rels ?? RELS,
    },
    otherEntities: {}, reviveEntities: {}, newId: seqIds('b3'),
  };
  return buildImport(doc, input);
};
const fkOf = (doc: Y.Doc, id: string) => [...((relationsMap(doc).get(id)!.get('fk') as Y.Map<string>).entries())].sort();

describe('다시 가져오기 되살리기 — 관계 id 유지(F-501 · S-20)', () => {
  it('[F-501] 가져오기 → 취소 → 다시 가져오기: 엔터티 · 속성 · 관계 id 모두 같음 · FK 짝 같음 · 중복 관계 0', () => {
    const doc = area();
    firstImport(doc);
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const rT1 = live1.relations.find((r) => r.from === 'e-t1')!, rT3 = live1.relations.find((r) => r.from === t3.id)!;
    const fk1 = fkOf(doc, rT1.id), fk3 = fkOf(doc, rT3.id);
    undo(doc, [t3.id, t4.id], 'g-undo');
    expect(liveItems(doc).relations).toHaveLength(0);

    const r = reimport(doc, { t3: t3.id, t4: t4.id });
    expect(r.review).toEqual([]);
    expect(r.counts).toMatchObject({ revived: 2, relations: 2 });
    const live2 = liveItems(doc);
    expect(live2.entities.find((e) => e.phys === 'T4')!.attrs.map((a) => a.id)).toEqual(t4.attrs.map((a) => a.id));
    expect(live2.relations.map((x) => x.id).sort()).toEqual([rT1.id, rT3.id].sort());
    expect(fkOf(doc, rT1.id)).toEqual(fk1);
    expect(fkOf(doc, rT3.id)).toEqual(fk3);
    // 관계 맵 전체(지운 것 포함)에 새 관계가 생기지 않음
    expect([...relationsMap(doc).keys()].sort()).toEqual([rT1.id, rT3.id].sort());
    expect(relationsMap(doc).get(rT1.id)!.get('imp')).toBe('b3');
    // 되살린 관계도 이 묶음 몫(취소 집합) · 대상 부모 연결은 linkedRelIds
    expect(r.createdIds).toEqual(expect.arrayContaining([rT1.id, rT3.id]));
    expect(r.linkedRelIds).toEqual([rT1.id]);
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[F-501] 파일에 새로 생긴 관계만 새 id — 같은 부모 · 자식이라도 FK 짝이 다르면 옛 관계를 쓰지 않는다', () => {
    const doc = area();
    firstImport(doc);
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const rT3 = live1.relations.find((r) => r.from === t3.id)!;
    undo(doc, [t3.id, t4.id], 'g-undo');
    // 두 번째 파일: T4에 새 컬럼 T3_CD2 → T3 두 번째 관계(같은 부모 · 자식, 다른 FK 짝)
    const r = reimport(doc, { t3: t3.id, t4: t4.id }, {
      t4: T4([col('T3_CD2', '겸직부서코드')]),
      rels: [...RELS, rel('T4', 'file', 'T3', [['T3_CD2', 'T3_CD']])],
    });
    const live2 = liveItems(doc);
    const toT3 = live2.relations.filter((x) => x.from === t3.id);
    expect(toT3).toHaveLength(2);
    expect(toT3.map((x) => x.id)).toContain(rT3.id);
    const fresh = toT3.find((x) => x.id !== rT3.id)!;
    expect(fresh.id).toMatch(/^b3-/);
    const cd2 = live2.entities.find((e) => e.phys === 'T4')!.attrs.find((a) => a.phys === 'T3_CD2')!;
    expect(fresh.fk).toEqual([{ child: cd2.id, parent: t3.attrs.find((a) => a.phys === 'T3_CD')!.id }]);
    expect(r.counts.relations).toBe(3);
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[F-501] 지운 관계가 둘(같은 부모 · 자식 · 다른 FK 짝)이면 FK 짝으로 골라 각각 같은 id', () => {
    const doc = area();
    buildImport(doc, {
      batchId: 'b2', draft: { tables: [T3, T4([col('T3_CD2', '겸직부서코드')])] },
      plan: { tables: [{ phys: 'T3', action: 'add', revive: null }, { phys: 'T4', action: 'add', revive: null }], relations: [rel('T4', 'file', 'T3', [['T3_CD2', 'T3_CD']]), ...RELS] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds('b2'),
    });
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const byChild = (rs: typeof live1.relations, phys: string) => {
      const aid = (t4.attrs.find((a) => a.phys === phys))!.id;
      return rs.find((x) => x.fk.some((p) => p.child === aid))!.id;
    };
    const ids = { cd: byChild(live1.relations, 'T3_CD'), cd2: byChild(live1.relations, 'T3_CD2') };
    undo(doc, [t3.id, t4.id], 'g-undo');
    // 파일 순서를 바꿔도 FK 짝으로 짝짓는다
    reimport(doc, { t3: t3.id, t4: t4.id }, { t4: T4([col('T3_CD2', '겸직부서코드')]), rels: [...RELS, rel('T4', 'file', 'T3', [['T3_CD2', 'T3_CD']])] });
    const live2 = liveItems(doc);
    expect(byChild(live2.relations, 'T3_CD')).toBe(ids.cd);
    expect(byChild(live2.relations, 'T3_CD2')).toBe(ids.cd2);
    expect(relationsMap(doc).size).toBe(3);
  });

  it('[F-501][26 §8-1] 되살린 관계는 그 뒤 묶음 취소에서 다시 제자리 지움(같은 id · 새 grp)', () => {
    const doc = area();
    firstImport(doc);
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const relIds = live1.relations.map((x) => x.id).sort();
    undo(doc, [t3.id, t4.id], 'g-undo');
    reimport(doc, { t3: t3.id, t4: t4.id });
    undo(doc, [t3.id, t4.id], 'g-undo2');
    expect(liveItems(doc).relations).toHaveLength(0);
    expect([...relationsMap(doc).keys()].sort()).toEqual(relIds);
    for (const id of relIds) expect((relationsMap(doc).get(id)!.get('del') as { grp: string }).grp).toBe('g-undo2');
    // 한 번 더 다시 가져와도 같은 id
    reimport(doc, { t3: t3.id, t4: t4.id });
    expect(liveItems(doc).relations.map((x) => x.id).sort()).toEqual(relIds);
  });

  /** 수정 1 TP2707f-01 — 부모(T3)만 지웠다가 T3만 다시 가져옴(T4는 파일에 없음 · 살아 있음) */
  const parentOnly = (childFk?: 'delete') => {
    const doc = area();
    firstImport(doc);
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const rT3 = live1.relations.find((r) => r.from === t3.id)!, rT1 = live1.relations.find((r) => r.from === 'e-t1')!;
    deleteEntity(doc, t3.id, { by: 'u', at: 't', grp: 'g-del', ...(childFk ? { childFk } : {}) });
    const r = buildImport(doc, {
      batchId: 'b3', draft: { tables: [T3] },
      plan: { tables: [{ phys: 'T3', action: 'revive', revive: { source: 'deleted', entityId: t3.id } }], relations: [] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds('b3'),
    });
    return { doc, r, t3, t4, rT3, rT1, fk3: rT3.fk };
  };

  it('[TP2707f-01] 부모만 되살리면 같은 삭제 묶음에서 함께 지운 관계(양 끝 · FK 속성 살아 있음)도 같은 id로 되살리고 새 묶음(imp)에 담는다', () => {
    const { doc, r, rT3, rT1, fk3 } = parentOnly();
    expect(r.review).toEqual([]);
    const rels = liveItems(doc).relations;
    expect(rels.map((x) => x.id).sort()).toEqual([rT1.id, rT3.id].sort());
    expect(rels.find((x) => x.id === rT3.id)!.fk).toEqual(fk3);
    expect(relationsMap(doc).get(rT3.id)!.get('imp')).toBe('b3');
    expect(relationsMap(doc).size).toBe(2);
    expect(r.createdIds).toContain(rT3.id);
    expect(r.createdIds).not.toContain(rT1.id);
    expect(r.linkedRelIds).toEqual([]); // 자식이 이 가져오기 밖 — 기존 부모 연결 아님(목업 keepBack)
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[TP2707f-01] 부모를 지울 때 함께 지운 자식 FK 속성(같은 grp)도 관계와 함께 돌아온다', () => {
    const { doc, r, t4, rT3 } = parentOnly('delete');
    const fkAttr = rT3.fk[0]!.child;
    expect(liveItems(doc).entities.find((e) => e.id === t4.id)!.attrs.map((a) => a.id)).toContain(fkAttr);
    expect(liveItems(doc).relations.map((x) => x.id)).toContain(rT3.id);
    expect(r.createdIds).toEqual(expect.arrayContaining([rT3.id, fkAttr]));
    expect(checkStructure(doc)).toEqual([]);
  });

  /** 음성 사례 공용(TP2707f-R1-02) — 첫 가져오기 뒤 setup으로 상태를 만들고 T3만 되살린다 */
  const negative = (setup: (doc: Y.Doc, ids: { t3: string; t4: string; t4T3cd: string }) => void) => {
    const doc = area();
    firstImport(doc);
    const live1 = liveItems(doc);
    const t3 = live1.entities.find((e) => e.phys === 'T3')!, t4 = live1.entities.find((e) => e.phys === 'T4')!;
    const rT3 = live1.relations.find((r) => r.from === t3.id)!;
    setup(doc, { t3: t3.id, t4: t4.id, t4T3cd: t4.attrs.find((a) => a.phys === 'T3_CD')!.id });
    const r = buildImport(doc, {
      batchId: 'b3', draft: { tables: [T3] },
      plan: { tables: [{ phys: 'T3', action: 'revive', revive: { source: 'deleted', entityId: t3.id } }], relations: [] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds('b3'),
    });
    return { doc, r, rT3 };
  };

  it('[TP2707f-R1-02] 같은 삭제 묶음이라도 다른 끝(자식)이 지운 상태면 관계는 지운 채 남는다', () => {
    const { doc, r, rT3 } = negative((d, x) => { deleteEntity(d, x.t4, { by: 'u', grp: 'g' }); deleteEntity(d, x.t3, { by: 'u', grp: 'g' }); });
    expect(liveItems(doc).relations.map((x) => x.id)).not.toContain(rT3.id);
    expect(r.createdIds).not.toContain(rT3.id);
  });

  it('[TP2707f-R1-02] 양 끝이 살아 있어도 다른 삭제 묶음(grp)으로 지운 관계는 지운 채 남는다', () => {
    const { doc, r, rT3 } = negative((d, x) => {
      deleteEntity(d, x.t4, { by: 'u', grp: 'g-child' }); // 관계는 g-child로 지움
      reviveEntity(d, x.t4); // 자식만 되살림(관계는 지운 채)
      deleteEntity(d, x.t3, { by: 'u', grp: 'g-parent' });
    });
    expect(liveItems(doc).entities.some((e) => e.phys === 'T4')).toBe(true);
    expect(liveItems(doc).relations.map((x) => x.id)).not.toContain(rT3.id);
    expect(r.createdIds).not.toContain(rT3.id);
  });

  it('[TP2707f-R1-02] 같은 묶음 · 양 끝 살아 있음이라도 자식 FK 속성을 다른 살아 있는 관계가 이미 쓰면(선점) 지운 채 남는다', () => {
    const { doc, r, rT3 } = negative((d, x) => {
      deleteEntity(d, x.t3, { by: 'u', grp: 'g' });
      addRelation(d, { id: 'r-pre', from: 'e-t1', to: x.t4, kind: 'nonid', fk: [{ child: x.t4T3cd, parent: 'a-t1-cd' }] });
    });
    const ids = liveItems(doc).relations.map((x) => x.id);
    expect(ids).toContain('r-pre');
    expect(ids).not.toContain(rT3.id);
    expect(r.createdIds).not.toContain(rT3.id);
  });

  it('[TP2707f-03] 살아 있는 같은 관계(같은 부모 · 자식 · FK 짝)가 있으면 되살리거나 새로 만들지 않고 건너뛴다 — 기존 imp 그대로 · 취소 대상 아님', () => {
    const doc = area();
    addEntity(doc, { id: 'e-t4', name: '사원', phys: 'T4', attrs: [{ id: 'a-t4-no', name: '사원번호', phys: 'T4_NO', pk: true }, { id: 'a-t4-t1', name: '회사코드', phys: 'T1_CD' }] });
    deleteEntity(doc, 'e-t4', { by: 'u', grp: 'g' });
    // 그사이 동료가 같은 관계를 다시 이었다(지운 사본도 남음)
    addRelation(doc, { id: 'r-old', from: 'e-t1', to: 'e-t4', kind: 'nonid', imp: 'b-old', fk: [{ child: 'a-t4-t1', parent: 'a-t1-cd' }], del: { at: 't', by: 'u', grp: 'g-x' } });
    addRelation(doc, { id: 'r-live', from: 'e-t1', to: 'e-t4', kind: 'nonid', imp: 'b-old', fk: [{ child: 'a-t4-t1', parent: 'a-t1-cd' }] });
    const r = buildImport(doc, {
      batchId: 'b3', draft: { tables: [table('T4', '사원', [col('T4_NO', '사원번호', { pk: true }), col('T1_CD', '회사코드')])] },
      plan: { tables: [{ phys: 'T4', action: 'revive', revive: { source: 'deleted', entityId: 'e-t4' } }], relations: [RELS[0]!, RELS[0]!] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds('b3'),
    });
    expect(liveItems(doc).relations.map((x) => x.id)).toEqual(['r-live']);
    expect(relationsMap(doc).size).toBe(2);
    expect(relationsMap(doc).get('r-live')!.get('imp')).toBe('b-old');
    expect(r.createdIds).not.toContain('r-live');
    expect(r.createdIds).not.toContain('r-old');
    expect(r.linkedRelIds).toEqual([]);
    expect(r.counts.relations).toBe(0);
  });

  it('[F-501] 부모가 살아 있는 대상(target)이고 옛 관계가 지운 채 남지 않았으면 새 id(되살릴 것 없음)', () => {
    const doc = area();
    addEntity(doc, { id: 'e-t4', name: '사원', phys: 'T4', attrs: [{ id: 'a-t4-no', name: '사원번호', phys: 'T4_NO', pk: true }, { id: 'a-t4-t1', name: '회사코드', phys: 'T1_CD' }] });
    deleteEntity(doc, 'e-t4', { by: 'u', grp: 'g' });
    const r = buildImport(doc, {
      batchId: 'b3', draft: { tables: [table('T4', '사원', [col('T4_NO', '사원번호', { pk: true }), col('T1_CD', '회사코드')])] },
      plan: { tables: [{ phys: 'T4', action: 'revive', revive: { source: 'deleted', entityId: 'e-t4' } }], relations: [RELS[0]!] },
      otherEntities: {}, reviveEntities: {}, newId: seqIds('b3'),
    });
    expect(r.linkedRelIds).toHaveLength(1);
    expect(r.linkedRelIds[0]).toMatch(/^b3-/);
    expect(liveItems(doc).relations[0]!.fk).toEqual([{ child: 'a-t4-t1', parent: 'a-t1-cd' }]);
  });
});
