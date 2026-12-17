// T-P5-G6F6(D-178 · BH-import-021) — 가져오기 빌더가 목업 import.html build대로 분류(cls) · 표준 상태(s) · FK 깊이별 배치를 쓴다.
// 목업 근거: import.html 155줄 cls(_M → M · _D → A · _R → R · 그 밖 K) · 253줄 attrOf s: stdOf · 280줄 되살림 `if (!e.c) e.c = cls(t.p)` ·
// 305 ~ 307줄 depth · top · fresh.forEach(x = 60 + (k−1)·380, y = (top ? top + 40 : 60) + L·300, px = 60 + (k−1)·400, py = y). import-excel.html도 같다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addEntity, buildImport, createDoc, deleteEntity, entitiesMap, importStdKey, liveItems, setPositions, viewsMap,
  type DocStdStatus, type ImportInput, type ImportPlanRelation, type ImportStdMark,
} from '../src/index.js';

/** '논리명|물리명' → s 를 빌더 판정 맵(importStdKey → { s })으로 */
const stdOf = (m: Record<string, DocStdStatus>): Record<string, ImportStdMark> =>
  Object.fromEntries(Object.entries(m).map(([k, s]) => { const [n, p] = k.split('|') as [string, string]; return [importStdKey(n, p), { s }]; }));

const META = { systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 };
const B = '22222222-2222-4222-8222-222222222222';
const seqIds = (pre = 'id') => { let n = 0; return () => `${pre}-${String(++n).padStart(3, '0')}`; };
const col = (phys: string, logical: string, pk = false) => ({ phys, logical, t: 'VARCHAR2', len: '10', scale: null, pk, required: pk, defaultValue: null, desc: null, fkCand: null });
const rel = (child: string, parent: string, c: string): ImportPlanRelation => ({
  child, parentKind: 'file', parentPhys: parent, parentAreaId: null, parentEntityId: null, columns: [{ col: c, parentCol: c }], status: 'new', take: true,
});

/** PRJ_M(깊이 0) ← RQRM_D(1) ← ITEM_R(2), TMP_LOG(0) — 초안 순서 PRJ_M · RQRM_D · TMP_LOG · ITEM_R */
const input = (o: Partial<ImportInput> = {}): ImportInput => ({
  batchId: B, newId: seqIds(),
  draft: { tables: [
    { phys: 'PRJ_M', logical: '프로젝트기본', desc: null, columns: [col('PRJ_ID', '프로젝트ID', true), col('PRJ_NM', '프로젝트명')] },
    { phys: 'RQRM_D', logical: '요구사항내역', desc: null, columns: [col('RQ_ID', '요구사항ID', true), col('PRJ_ID', '프로젝트ID')] },
    { phys: 'TMP_LOG', logical: '임시로그', desc: null, columns: [col('LOG_TEXT', '로그문장')] },
    { phys: 'ITEM_R', logical: '항목관계', desc: null, columns: [col('IT_ID', '항목ID', true), col('RQ_ID', '요구사항ID')] },
  ] },
  plan: {
    tables: ['PRJ_M', 'RQRM_D', 'TMP_LOG', 'ITEM_R'].map((phys) => ({ phys, action: 'add' as const, revive: null })),
    relations: [rel('RQRM_D', 'PRJ_M', 'PRJ_ID'), rel('ITEM_R', 'RQRM_D', 'RQ_ID')],
  },
  otherEntities: {},
  ...o,
});
const idOf = (doc: Y.Doc, phys: string) => liveItems(doc).entities.find((e) => e.phys === phys)!.id;
const posOf = (doc: Y.Doc, view: string, phys: string) => liveItems(doc).views.find((v) => v.id === view)?.pos.find((p) => p.entity === idOf(doc, phys));

describe('[BH-import-021] 가져오기 빌더 — 분류(cls)', () => {
  it('[BH-import-021] 새 엔터티 분류 = 물리명 끝(_M → M · _D → A · _R → R · 그 밖 K) — 목업 155줄', () => {
    const doc = createDoc(META);
    buildImport(doc, input());
    const c = (phys: string) => liveItems(doc).entities.find((e) => e.phys === phys)!.cls;
    expect([c('PRJ_M'), c('RQRM_D'), c('ITEM_R'), c('TMP_LOG')]).toEqual(['M', 'A', 'R', 'K']);
  });

  it('[BH-import-021] 지운 엔터티를 되살리면 분류가 있으면 두고 없을 때만 쓴다 — 목업 280줄 if (!e.c)', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'k1', name: '프로젝트기본', phys: 'PRJ_M', cls: 'R', attrs: [{ id: 'k1a', name: '프로젝트ID', phys: 'PRJ_ID', pk: true }] });
    addEntity(doc, { id: 'k2', name: '임시로그', phys: 'TMP_LOG', attrs: [{ id: 'k2a', name: '로그문장', phys: 'LOG_TEXT' }] });
    deleteEntity(doc, 'k1', { by: 'u1' });
    deleteEntity(doc, 'k2', { by: 'u1' });
    const inp = input();
    const r = buildImport(doc, { ...inp, plan: { tables: [
      { phys: 'PRJ_M', action: 'revive', revive: { source: 'deleted', entityId: 'k1' } },
      { phys: 'TMP_LOG', action: 'revive', revive: { source: 'deleted', entityId: 'k2' } },
    ], relations: [] } });
    expect(r.review).toEqual([]);
    expect(entitiesMap(doc).get('k1')!.get('cls')).toBe('R');
    expect(entitiesMap(doc).get('k2')!.get('cls')).toBe('K');
  });

  it('[BH-import-021] 확정본에서 되살린 엔터티도 분류를 쓴다', () => {
    const doc = createDoc(META);
    const src = { id: 'c1', phys: 'PRJ_M', name: '프로젝트기본', desc: '', attrs: [{ id: 'c1a', phys: 'PRJ_ID', name: '프로젝트ID', type: 'VARCHAR2', len: 10, scale: null, pk: true, nn: true, desc: '' }] };
    buildImport(doc, { ...input(), plan: { tables: [{ phys: 'PRJ_M', action: 'revive', revive: { source: 'confirmed', entityId: 'c1' } }], relations: [] }, reviveEntities: { c1: src } });
    expect(entitiesMap(doc).get('c1')!.get('cls')).toBe('M');
  });

  it('[BH-import-021][TP5G6F6-01] 확정본에서 되살리면 확정본 분류를 지킨다 — 비었을 때만 이름 접미사(목업 276 · 280줄 확정본 복사 + if (!e.c))', () => {
    const doc = createDoc(META);
    const a = [{ id: 'c1a', phys: 'PRJ_ID', name: '프로젝트ID', type: 'VARCHAR2', len: 10, scale: null, pk: true, nn: true, desc: '' }];
    const src = { id: 'c1', phys: 'PRJ_M', name: '프로젝트기본', desc: '', cls: 'R', attrs: a };
    const src2 = { id: 'c2', phys: 'TMP_LOG', name: '임시로그', desc: '', cls: '', attrs: [] };
    buildImport(doc, { ...input(), plan: { tables: [
      { phys: 'PRJ_M', action: 'revive', revive: { source: 'confirmed', entityId: 'c1' } },
      { phys: 'TMP_LOG', action: 'revive', revive: { source: 'confirmed', entityId: 'c2' } },
    ], relations: [] }, reviveEntities: { c1: src, c2: src2 } });
    expect(entitiesMap(doc).get('c1')!.get('cls')).toBe('R');
    expect(entitiesMap(doc).get('c2')!.get('cls')).toBe('K');
  });
});

describe('[BH-import-021] 가져오기 빌더 — 표준 상태(s)', () => {
  it('[BH-import-021] 서버 판정 결과(논리명 → 표준 · 조합 가능 · 미등록)를 속성 s에 쓴다 — 목업 253줄 attrOf s: stdOf', () => {
    const doc = createDoc(META);
    buildImport(doc, input({ std: stdOf({ '프로젝트ID|PRJ_ID': 'ok', '프로젝트명|PRJ_NM': 'comb', '로그문장|LOG_TEXT': 'unreg' }) }));
    const s = (phys: string, a: string) => liveItems(doc).entities.find((e) => e.phys === phys)!.attrs.find((x) => x.phys === a)!.s;
    expect([s('PRJ_M', 'PRJ_ID'), s('PRJ_M', 'PRJ_NM'), s('RQRM_D', 'PRJ_ID'), s('TMP_LOG', 'LOG_TEXT')]).toEqual(['ok', 'comb', 'ok', 'unreg']);
    // 판정이 없는 논리명은 칸을 쓰지 않는다(화면 · worker 재판정이 정한다)
    expect(s('RQRM_D', 'RQ_ID')).toBeUndefined();
  });

  it('[BH-import-021] 지운 엔터티를 되살릴 때 맞춘 속성에도 판정을 쓴다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'k1', name: '프로젝트기본', phys: 'PRJ_M', attrs: [{ id: 'k1a', name: '프로젝트ID', phys: 'PRJ_ID', pk: true }] });
    deleteEntity(doc, 'k1', { by: 'u1' });
    buildImport(doc, { ...input({ std: stdOf({ '프로젝트ID|PRJ_ID': 'ok', '프로젝트명|PRJ_NM': 'comb' }) }), plan: { tables: [{ phys: 'PRJ_M', action: 'revive', revive: { source: 'deleted', entityId: 'k1' } }], relations: [] } });
    const at = liveItems(doc).entities.find((e) => e.id === 'k1')!.attrs;
    expect(at.map((a) => [a.phys, a.s])).toEqual([['PRJ_ID', 'ok'], ['PRJ_NM', 'comb']]);
  });

  it('모르는 표준 상태 값은 던지고 문서는 그대로', () => {
    const doc = createDoc(META);
    expect(() => buildImport(doc, input({ std: { [importStdKey('프로젝트ID', 'PRJ_ID')]: { s: 'x' as never } } }))).toThrow();
    // 용어 id는 ok에만 — comb · unreg에 붙이거나 빈 문자열이면 던진다(D-181)
    expect(() => buildImport(doc, input({ std: { [importStdKey('프로젝트명', 'PRJ_NM')]: { s: 'comb', term: 't-1' } } }))).toThrow();
    expect(() => buildImport(doc, input({ std: { [importStdKey('프로젝트ID', 'PRJ_ID')]: { s: 'ok', term: '' } } }))).toThrow();
    expect(liveItems(doc).entities).toEqual([]);
  });

  it('[D-181][F-1759] 판정 ok에 용어 id가 있으면 속성 term에 연결한다 — comb · unreg는 term을 쓰지 않는다', () => {
    const doc = createDoc(META);
    buildImport(doc, input({ std: {
      [importStdKey('프로젝트ID', 'PRJ_ID')]: { s: 'ok', term: 'term-prj-id' },
      [importStdKey('프로젝트명', 'PRJ_NM')]: { s: 'comb' },
      [importStdKey('로그문장', 'LOG_TEXT')]: { s: 'unreg' },
    } }));
    const at = (phys: string, a: string) => liveItems(doc).entities.find((e) => e.phys === phys)!.attrs.find((x) => x.phys === a)!;
    expect([at('PRJ_M', 'PRJ_ID').s, at('PRJ_M', 'PRJ_ID').term]).toEqual(['ok', 'term-prj-id']);
    expect([at('RQRM_D', 'PRJ_ID').s, at('RQRM_D', 'PRJ_ID').term]).toEqual(['ok', 'term-prj-id']);
    expect([at('PRJ_M', 'PRJ_NM').s, at('PRJ_M', 'PRJ_NM').term]).toEqual(['comb', undefined]);
    expect([at('TMP_LOG', 'LOG_TEXT').s, at('TMP_LOG', 'LOG_TEXT').term]).toEqual(['unreg', undefined]);
  });

  it('[D-182] 판정 키는 논리명 + 물리명(대소문자 무시) — 같은 논리명이라도 물리명이 다르면 따로 판정한다', () => {
    const doc = createDoc(META);
    // RQRM_D.PRJ_ID만 소문자 키로 다른 판정 — 두 테이블의 같은 논리명 · 같은 물리명은 같은 판정을 받는다
    expect(importStdKey('프로젝트ID', 'prj_id')).toBe(importStdKey('프로젝트ID', ' PRJ_ID '));
    expect(importStdKey('프로젝트ID', 'PRJ_ID')).not.toBe(importStdKey('프로젝트ID', 'PROJECT_ID'));
    const d = input();
    const tables = d.draft.tables.map((t) => (t.phys === 'RQRM_D' ? { ...t, columns: [t.columns[0]!, col('PROJECT_ID', '프로젝트ID')] } : t));
    buildImport(doc, { ...d, draft: { tables }, std: {
      [importStdKey('프로젝트ID', 'prj_id')]: { s: 'ok', term: 'term-prj-id' },
      [importStdKey('프로젝트ID', 'PROJECT_ID')]: { s: 'comb' },
    } });
    const at = (phys: string, a: string) => liveItems(doc).entities.find((e) => e.phys === phys)!.attrs.find((x) => x.phys === a)!;
    expect([at('PRJ_M', 'PRJ_ID').s, at('PRJ_M', 'PRJ_ID').term]).toEqual(['ok', 'term-prj-id']);
    expect([at('RQRM_D', 'PROJECT_ID').s, at('RQRM_D', 'PROJECT_ID').term]).toEqual(['comb', undefined]);
  });

  it('[D-181] 다시 가져오기(기존 속성 맞춤 — 되살린 엔터티)도 ok면 term을 쓰고, comb · unreg는 있던 term을 건드리지 않는다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'k1', name: '프로젝트기본', phys: 'PRJ_M', attrs: [
      { id: 'k1a', name: '프로젝트ID', phys: 'PRJ_ID', pk: true },
      { id: 'k1b', name: '프로젝트명', phys: 'PRJ_NM', term: 'old-term' },
    ] });
    deleteEntity(doc, 'k1', { by: 'u1' });
    buildImport(doc, { ...input({ std: { [importStdKey('프로젝트ID', 'PRJ_ID')]: { s: 'ok', term: 'term-prj-id' }, [importStdKey('프로젝트명', 'PRJ_NM')]: { s: 'comb' } } }),
      plan: { tables: [{ phys: 'PRJ_M', action: 'revive', revive: { source: 'deleted', entityId: 'k1' } }], relations: [] } });
    const at = liveItems(doc).entities.find((e) => e.id === 'k1')!.attrs;
    expect(at.map((a) => [a.phys, a.s, a.term])).toEqual([['PRJ_ID', 'ok', 'term-prj-id'], ['PRJ_NM', 'comb', 'old-term']]);
  });
});

describe('[BH-import-021] 가져오기 빌더 — FK 깊이별 배치(목업 305 ~ 307줄)', () => {
  it('[BH-import-021] 빈 문서 — 깊이 L의 k번째: 전체 보기 (60 + (k−1)·380, 60 + L·300), 물리 보기 (60 + (k−1)·400, 같은 y)', () => {
    const doc = createDoc(META);
    buildImport(doc, input());
    expect(posOf(doc, 'all', 'PRJ_M')).toMatchObject({ x: 60, y: 60 });
    expect(posOf(doc, 'all', 'TMP_LOG')).toMatchObject({ x: 440, y: 60 });
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 360 });
    expect(posOf(doc, 'all', 'ITEM_R')).toMatchObject({ x: 60, y: 660 });
    expect(posOf(doc, 'phys', 'PRJ_M')).toMatchObject({ x: 60, y: 60 });
    expect(posOf(doc, 'phys', 'TMP_LOG')).toMatchObject({ x: 460, y: 60 });
    expect(posOf(doc, 'phys', 'ITEM_R')).toMatchObject({ x: 60, y: 660 });
  });

  it('[BH-import-021] 기존 엔터티가 있으면 그 맨 아래(y + 260) + 40부터 — 기존 위치는 그대로', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'old1', name: '기존', phys: 'OLD_M', attrs: [] });
    addEntity(doc, { id: 'old2', name: '기존2', phys: 'OLD2_M', attrs: [] });
    setPositions(doc, 'all', new Map([['old1', { x: 500, y: 100 }], ['old2', { x: 60, y: 20 }]]));
    buildImport(doc, input());
    expect(posOf(doc, 'all', 'OLD_M')).toMatchObject({ x: 500, y: 100 });
    expect(posOf(doc, 'all', 'PRJ_M')).toMatchObject({ x: 60, y: 400 });
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 700 });
    expect(posOf(doc, 'phys', 'TMP_LOG')).toMatchObject({ x: 460, y: 400 });
  });

  it('[BH-import-021] 대상 영역 기존 부모에 이은 자식은 깊이 1 · 자기 참조는 깊이에 넣지 않는다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'p1', name: '부모', phys: 'PRJ_M', attrs: [{ id: 'p1a', name: '프로젝트ID', phys: 'PRJ_ID', pk: true }] });
    const inp = input();
    buildImport(doc, { ...inp, draft: { tables: [{ phys: 'RQRM_D', logical: '요구사항내역', desc: null, columns: [col('RQ_ID', '요구사항ID', true), col('PRJ_ID', '프로젝트ID'), col('UP_RQ_ID', '상위요구사항ID')] }] },
      plan: { tables: [{ phys: 'RQRM_D', action: 'add', revive: null }], relations: [
        { child: 'RQRM_D', parentKind: 'target', parentPhys: 'PRJ_M', parentAreaId: null, parentEntityId: 'p1', columns: [{ col: 'PRJ_ID', parentCol: 'PRJ_ID' }], status: 'new', take: true },
        { child: 'RQRM_D', parentKind: 'file', parentPhys: 'RQRM_D', parentAreaId: null, parentEntityId: null, columns: [{ col: 'UP_RQ_ID', parentCol: 'RQ_ID' }], status: 'new', take: true },
      ] } });
    // 기존 p1은 위치가 없다(자동 격자) → 기존 맨 아래 없음 → 60에서, 깊이 1
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 360 });
    expect(posOf(doc, 'all', 'PRJ_M')).toBeUndefined();
  });

  it('[BH-import-021][TP5G6F6-RR2-01] 지운 엔터티를 되살릴 때 전체 보기 위치가 남아 있으면 물리 보기에도 새로 놓지 않는다(목업 x == null)', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'k1', name: '프로젝트기본', phys: 'PRJ_M', attrs: [{ id: 'k1a', name: '프로젝트ID', phys: 'PRJ_ID', pk: true }] });
    setPositions(doc, 'all', new Map([['k1', { x: 900, y: 900 }]]));
    deleteEntity(doc, 'k1', { by: 'u1' });
    const inp = input();
    buildImport(doc, { ...inp, plan: { ...inp.plan, tables: inp.plan.tables.map((t) => (t.phys === 'PRJ_M' ? { phys: 'PRJ_M', action: 'revive' as const, revive: { source: 'deleted' as const, entityId: 'k1' } } : t)) } });
    expect(posOf(doc, 'all', 'PRJ_M')).toMatchObject({ x: 900, y: 900 });
    expect.soft(posOf(doc, 'phys', 'PRJ_M')).toBeUndefined();
    // 나머지 새 엔터티 — 위치 있는 기존(되살린 k1 900 + 260 + 40 = 1200)의 아래, PRJ_M은 놓지 않으므로 깊이 0의 첫째는 TMP_LOG
    expect(posOf(doc, 'all', 'TMP_LOG')).toMatchObject({ x: 60, y: 1200 });
    expect(posOf(doc, 'phys', 'TMP_LOG')).toMatchObject({ x: 60, y: 1200 });
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 1500 });
  });

  it('[BH-import-021][TP5G6F6-01] 확정본에서 되살릴 때 확정본의 전체 · 물리 보기 위치를 지킨다 — 위치가 없을 때만 놓는다(목업 276 · 289줄 liveE(id).x == null)', () => {
    const doc = createDoc(META);
    const a = [{ id: 'c1a', phys: 'PRJ_ID', name: '프로젝트ID', type: 'VARCHAR2', len: 10, scale: null, pk: true, nn: true, desc: '' }];
    const src = { id: 'c1', phys: 'PRJ_M', name: '프로젝트기본', desc: '', attrs: a, pos: { all: { x: 900, y: 900 }, phys: { x: 910, y: 905 } } };
    const src2 = { id: 'c2', phys: 'TMP_LOG', name: '임시로그', desc: '', attrs: [] };
    const inp = input();
    buildImport(doc, { ...inp, reviveEntities: { c1: src, c2: src2 }, plan: { ...inp.plan, tables: inp.plan.tables.map((t) =>
      t.phys === 'PRJ_M' ? { phys: 'PRJ_M', action: 'revive' as const, revive: { source: 'confirmed' as const, entityId: 'c1' } }
        : t.phys === 'TMP_LOG' ? { phys: 'TMP_LOG', action: 'revive' as const, revive: { source: 'confirmed' as const, entityId: 'c2' } } : t) } });
    expect(posOf(doc, 'all', 'PRJ_M')).toMatchObject({ x: 900, y: 900 });
    expect(posOf(doc, 'phys', 'PRJ_M')).toMatchObject({ x: 910, y: 905 });
    // 위치 없는 확정본 c2 · 새 엔터티는 위치 있는 c1(900 + 260 + 40 = 1200) 아래로
    expect(posOf(doc, 'all', 'TMP_LOG')).toMatchObject({ x: 60, y: 1200 });
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 1500 });
    expect(posOf(doc, 'phys', 'ITEM_R')).toMatchObject({ x: 60, y: 1800 });
  });

  it('[BH-import-021][TP5G6F6-RR1-01] 확정본에서 되살릴 때 보기별로 좌표 유무를 본다 — 빈 보기만 깊이 배치로 채운다(전체만 · 물리만 · 둘 다 · 둘 다 없음)', () => {
    const doc = createDoc(META);
    const a = (id: string, phys: string) => [{ id, phys, name: phys, type: 'VARCHAR2', len: 10, scale: null, pk: true, nn: true, desc: '' }];
    const srcs = {
      // 전체만 있음(PRJ_M) · 물리만 있음(RQRM_D) · 둘 다 있음(TMP_LOG) · 둘 다 없음(ITEM_R)
      c1: { id: 'c1', phys: 'PRJ_M', name: '프로젝트기본', desc: '', attrs: a('c1a', 'PRJ_ID'), pos: { all: { x: 900, y: 900 } } },
      c2: { id: 'c2', phys: 'RQRM_D', name: '요구사항내역', desc: '', attrs: a('c2a', 'RQ_ID'), pos: { phys: { x: 910, y: 905 } } },
      c3: { id: 'c3', phys: 'TMP_LOG', name: '임시로그', desc: '', attrs: [], pos: { all: { x: 1500, y: 100 }, phys: { x: 1510, y: 110 } } },
      c4: { id: 'c4', phys: 'ITEM_R', name: '항목관계', desc: '', attrs: a('c4a', 'IT_ID') },
    };
    const by: Record<string, string> = { PRJ_M: 'c1', RQRM_D: 'c2', TMP_LOG: 'c3', ITEM_R: 'c4' };
    const inp = input();
    buildImport(doc, { ...inp, reviveEntities: srcs, plan: { ...inp.plan, tables: inp.plan.tables.map((t) =>
      ({ phys: t.phys, action: 'revive' as const, revive: { source: 'confirmed' as const, entityId: by[t.phys]! } })) } });
    // 남은 좌표는 그대로
    expect(posOf(doc, 'all', 'PRJ_M')).toEqual({ entity: 'c1', x: 900, y: 900 });
    expect(posOf(doc, 'phys', 'RQRM_D')).toEqual({ entity: 'c2', x: 910, y: 905 });
    expect(posOf(doc, 'all', 'TMP_LOG')).toEqual({ entity: 'c3', x: 1500, y: 100 });
    expect(posOf(doc, 'phys', 'TMP_LOG')).toEqual({ entity: 'c3', x: 1510, y: 110 });
    // 빈 보기만 채운다 — 맨 아래 = 전체 보기 위치가 있는 것(c1 900 + 260 = 1160) + 40 = 1200, 보기마다 깊이별 k를 따로 센다
    expect(posOf(doc, 'phys', 'PRJ_M')).toMatchObject({ x: 60, y: 1200 }); // 깊이 0, 물리 보기 첫째
    expect(posOf(doc, 'all', 'RQRM_D')).toMatchObject({ x: 60, y: 1500 }); // 깊이 1, 전체 보기 첫째
    expect(posOf(doc, 'all', 'ITEM_R')).toMatchObject({ x: 60, y: 1800 }); // 깊이 2
    expect(posOf(doc, 'phys', 'ITEM_R')).toMatchObject({ x: 60, y: 1800 });
  });

  it('[BH-import-021][TP5G6F6-RR1-02] 자기 참조만 있는 엔터티는 깊이 0', () => {
    const doc = createDoc(META);
    const tables = [
      { phys: 'A_M', logical: '가', desc: null, columns: [col('A_ID', '가ID', true), col('UP_A_ID', '상위가ID')] },
      { phys: 'B_M', logical: '나', desc: null, columns: [col('B_ID', '나ID', true)] },
    ];
    buildImport(doc, { batchId: B, newId: seqIds(), otherEntities: {}, draft: { tables },
      plan: { tables: tables.map((t) => ({ phys: t.phys, action: 'add' as const, revive: null })), relations: [
        { ...rel('A_M', 'A_M', 'UP_A_ID'), columns: [{ col: 'UP_A_ID', parentCol: 'A_ID' }] },
      ] } });
    expect(posOf(doc, 'all', 'A_M')).toMatchObject({ x: 60, y: 60 });
    expect(posOf(doc, 'all', 'B_M')).toMatchObject({ x: 440, y: 60 });
  });

  it('[BH-import-021][TP5G6F6-03] 긴 FK 사슬(12,000 테이블 · 하위부터 나열)도 스택 넘침 없이 깊이별로 놓는다', () => {
    const N = 12_000;
    const doc = createDoc(META);
    const tables = Array.from({ length: N }, (_, i) => ({ phys: `T${i}`, logical: `표${i}`, desc: null, columns: [col(`K${i}`, `키${i}`, true), col(`K${i + 1}`, `키${i + 1}`)] }));
    const r = buildImport(doc, { batchId: B, newId: seqIds(), otherEntities: {}, draft: { tables },
      plan: { tables: tables.map((t) => ({ phys: t.phys, action: 'add' as const, revive: null })), relations: tables.slice(0, -1).map((t, i) => rel(t.phys, `T${i + 1}`, `K${i + 1}`)) } });
    expect(r.counts).toMatchObject({ tables: N, relations: N - 1 });
    const ids = new Map<string, string>();
    entitiesMap(doc).forEach((e, id) => ids.set(String(e.get('phys')), id));
    const at = (view: string, phys: string) => ((viewsMap(doc).get(view) as Y.Map<unknown>).get('pos') as Y.Map<{ x: number; y: number }>).get(ids.get(phys)!);
    expect(at('all', `T${N - 1}`)).toEqual({ x: 60, y: 60 });
    expect(at('all', 'T0')).toEqual({ x: 60, y: 60 + (N - 1) * 300 });
    expect(at('phys', 'T1')).toEqual({ x: 60, y: 60 + (N - 2) * 300 });
  }, 120_000);

  it('[BH-import-021][TP5G6F6-03] 순환 · 자기 참조 — 목업 depth와 같은 값(지나는 길에 다시 만나면 0, 자기 참조 뺌)', () => {
    const doc = createDoc(META);
    const tables = [
      { phys: 'A_M', logical: '가', desc: null, columns: [col('A_ID', '가ID', true), col('B_ID', '나ID'), col('UP_A_ID', '상위가ID')] },
      { phys: 'B_M', logical: '나', desc: null, columns: [col('B_ID', '나ID', true), col('A_ID', '가ID')] },
      { phys: 'C_M', logical: '다', desc: null, columns: [col('C_ID', '다ID', true), col('B_ID', '나ID')] },
    ];
    buildImport(doc, { batchId: B, newId: seqIds(), otherEntities: {}, draft: { tables },
      plan: { tables: tables.map((t) => ({ phys: t.phys, action: 'add' as const, revive: null })), relations: [
        rel('A_M', 'B_M', 'B_ID'), rel('B_M', 'A_M', 'A_ID'), rel('C_M', 'B_M', 'B_ID'),
        { ...rel('A_M', 'A_M', 'UP_A_ID'), columns: [{ col: 'UP_A_ID', parentCol: 'A_ID' }] },
      ] } });
    // 목업: depth(A) → B → A(지나는 길) 0 → B = 1 · A = 2, 그다음 B = 1(기억) · C = 1 + B = 2
    expect(posOf(doc, 'all', 'A_M')).toMatchObject({ x: 60, y: 660 });
    expect(posOf(doc, 'all', 'B_M')).toMatchObject({ x: 60, y: 360 });
    expect(posOf(doc, 'all', 'C_M')).toMatchObject({ x: 440, y: 660 });
  });

  it('[BH-import-021] place: false면 보기 위치를 쓰지 않는다(DB 카탈로그 가져오기 — 가져온 테이블 보기 격자를 따로 쓴다)', () => {
    const doc = createDoc(META);
    buildImport(doc, input({ place: false }));
    expect(liveItems(doc).views).toEqual([]);
  });

  it('[BH-import-021] 재검토가 있으면 위치 · 분류도 쓰지 않는다', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'x1', name: '같은 이름', phys: 'PRJ_M', attrs: [] });
    const r = buildImport(doc, input());
    expect(r.review.length).toBeGreaterThan(0);
    expect(liveItems(doc).views).toEqual([]);
    expect(liveItems(doc).entities.map((e) => e.id)).toEqual(['x1']);
  });
});
