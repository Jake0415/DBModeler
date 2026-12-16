// T-P2-406kc 작업본 시점으로 되돌리기 — checkpointDiff · checkpointPick · defaultPick · allPick · checkpointApply · checkpointStats(설계 §13.1 304 ~ 316줄 · 목업 app.js 2250 · 2315 · 2335).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addAttr, addEntity, addMemo, addRelation, addView, allPick, newIssuesSince, structureBaseline, checkStructure, checkpointApply, checkpointDiff, checkpointPick, checkpointStats, createDoc,
  defaultPick, deleteEntity, entitiesMap, liveItems, memosMap, relationsMap, rowItemKeys, toSnapshot, viewsMap, type CheckpointRow, type DelMark, type YMap,
} from '../src/index.js';
import { clone } from './fixtures.js';

const META = { systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 };
const AT = '2026-12-08T00:00:00.000Z';
const OPT = { grp: 'g-restore', by: 'u-me', at: AT };

/** 부서(PK 부서코드) ← 사원(PK 사원번호 · FK 부서코드) + 보기 하나 · 메모 하나 */
function base(): Y.Doc {
  const doc = createDoc(META);
  addEntity(doc, { id: 'e-dept', name: '부서', phys: 'DEPT', attrs: [{ id: 'a-dept-cd', name: '부서코드', phys: 'DEPT_CD', pk: true, nn: true }, { id: 'a-dept-nm', name: '부서명', phys: 'DEPT_NM' }] });
  addEntity(doc, { id: 'e-emp', name: '사원', phys: 'EMP', attrs: [{ id: 'a-emp-no', name: '사원번호', phys: 'EMP_NO', pk: true }, { id: 'a-emp-dept', name: '부서코드', phys: 'DEPT_CD' }] });
  addRelation(doc, { id: 'r-de', from: 'e-dept', to: 'e-emp', kind: 'nonid', fk: [{ child: 'a-emp-dept', parent: 'a-dept-cd' }] });
  addView(doc, { id: 'v1', name: '전체', pos: [{ entity: 'e-dept', x: 10, y: 10 }, { entity: 'e-emp', x: 200, y: 10 }] });
  addMemo(doc, { id: 'm1', text: '메모', view: 'v1', x: 1, y: 1 });
  return doc;
}
const attr = (doc: Y.Doc, e: string, a: string): YMap => (entitiesMap(doc).get(e)!.get('attrs') as Y.Map<YMap>).get(a)!;
const keysOf = (rows: CheckpointRow[]): string[] => rows.map((r) => r.key);
const row = (rows: CheckpointRow[], k: string): CheckpointRow => { const r = rows.find((x) => x.key === k); if (!r) throw new Error(`행 없음 ${k} — ${keysOf(rows).join(',')}`); return r; };
const apply = (doc: Y.Doc, cp: ReturnType<typeof toSnapshot>, keys: string[]) => checkpointApply(doc, cp, keys, OPT);
/** 맵에서 항목을 지우지 않았는가(영구 삭제 없음) — 최상위 · 속성 맵 키 수가 줄지 않음 */
const sizes = (doc: Y.Doc): number[] => [entitiesMap(doc).size, relationsMap(doc).size, viewsMap(doc).size, memosMap(doc).size,
  [...entitiesMap(doc).values()].reduce((s, e) => s + (e.get('attrs') as Y.Map<unknown>).size, 0)];

describe('[ARCH-13.1][W-5] checkpointDiff — 안정 id 항목 키로 시점 ↔ 지금', () => {
  it('[ARCH-13.1] 같으면 0행', () => {
    const doc = base();
    expect(checkpointDiff(toSnapshot(doc), doc)).toEqual([]);
  });

  it('[ARCH-13.1] 값 되돌림(set) — 바뀐 칸 이름 · 이름 짝짓기 없음(이름이 같아도 id가 다르면 별개 항목)', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    attr(doc, 'e-emp', 'a-emp-no').set('phys', 'EMP_ID');
    addAttr(doc, 'e-emp', { id: 'a-emp-no2', name: '사원번호', phys: 'EMP_NO' });
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'A:e-emp:a-emp-no')).toMatchObject({ kind: 'attr', id: 'a-emp-no', op: 'set', fields: ['phys'], of: ['E:e-emp'].filter(() => false) });
    expect(row(rows, 'A:e-emp:a-emp-no2')).toMatchObject({ op: 'del', kind: 'attr' });
    expect(rowItemKeys(row(rows, 'A:e-emp:a-emp-no'))).toEqual(['a-emp-no']);
  });

  it('[ARCH-13.1] 그 시점 뒤 생긴 엔터티 = 지운 항목으로(del) — 속성 · 배치는 따로 행이 없고 이어진 관계는 impact · 딸린 관계 행', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e-new', name: '신규', attrs: [{ id: 'a-new', name: '신규키', pk: true }] });
    addRelation(doc, { id: 'r-new', from: 'e-dept', to: 'e-new', kind: 'nonid' });
    (viewsMap(doc).get('v1')!.get('pos') as Y.Map<unknown>).set('e-new', { x: 5, y: 5 });
    const rows = checkpointDiff(cp, doc);
    expect(keysOf(rows)).toEqual(['E:e-new', 'R:r-new']);
    expect(row(rows, 'E:e-new')).toMatchObject({ op: 'del', impact: ['r-new'], items: ['a-new', 'e-new', 'r-new'] });
    expect(row(rows, 'R:r-new')).toMatchObject({ op: 'del', of: ['E:e-dept', 'E:e-new'].filter((k) => k === 'E:e-new') });
  });

  it('[ARCH-13.1] 지금 지운 엔터티 = 되살아남(revive) — 같은 grp로 지운 관계는 bound · 지운 뒤 값과 시점 값이 다르면 W: 덮기 행(기본 해제)', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    entitiesMap(doc).get('e-emp')!.set('name', '직원');
    attr(doc, 'e-emp', 'a-emp-no').set('name', '직원번호');
    deleteEntity(doc, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'E:e-emp')).toMatchObject({ op: 'revive', keep: false });
    expect(row(rows, 'W:E:e-emp')).toMatchObject({ op: 'cover', kind: 'entity', keep: true, need: ['E:e-emp'], fields: ['name'] });
    expect(row(rows, 'A:e-emp:a-emp-no')).toMatchObject({ op: 'set', keep: true, need: ['E:e-emp'], fields: ['name'] });
    expect(row(rows, 'R:r-de')).toMatchObject({ op: 'revive', bound: 'E:e-emp', need: ['E:e-emp'] });
    // 딸린 행은 부모 바로 아래
    expect(keysOf(rows).indexOf('W:E:e-emp')).toBeGreaterThan(keysOf(rows).indexOf('E:e-emp'));
  });

  it('[ARCH-13.1] 메모 · 보기 · 배치 행', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    memosMap(doc).get('m1')!.set('del', { at: AT, by: 'u', grp: 'g1' } satisfies DelMark);
    addView(doc, { id: 'v2', name: '새 보기' });
    (viewsMap(doc).get('v1')!.get('pos') as Y.Map<unknown>).set('e-emp', { x: 300, y: 50 });
    viewsMap(doc).get('v1')!.set('name', '전체 보기');
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'M:m1')).toMatchObject({ kind: 'memo', op: 'revive' });
    expect(row(rows, 'V:v2')).toMatchObject({ kind: 'view', op: 'del' });
    expect(row(rows, 'V:v1')).toMatchObject({ kind: 'view', op: 'set', fields: ['name'] });
    expect(row(rows, 'P:v1:e-emp')).toMatchObject({ kind: 'layout', op: 'set', id: 'e-emp', items: ['v1'] });
  });

  it('[W-5] 남이 바꿈(changes) — other · by, 나는 빼고', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    attr(doc, 'e-emp', 'a-emp-no').set('phys', 'X');
    attr(doc, 'e-dept', 'a-dept-nm').set('phys', 'Y');
    const changes = new Map([['a-emp-no', { users: ['u-kim'] }], ['a-dept-nm', { users: ['u-me'] }]]);
    const rows = checkpointDiff(cp, doc, { changes, me: 'u-me' });
    expect(row(rows, 'A:e-emp:a-emp-no')).toMatchObject({ other: true, by: ['u-kim'] });
    expect(row(rows, 'A:e-dept:a-dept-nm')).toMatchObject({ other: false, by: [] });
  });
});

describe('[ARCH-13.1][W-5] checkpointPick — 종속 규칙 고정점(목업 2315 ~ 2333)', () => {
  /** 그 시점 뒤 생긴 엔터티 둘(e1 · e2)과 둘을 잇는 관계 r12 */
  function twoNew(): { doc: Y.Doc; rows: CheckpointRow[] } {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e1', name: '갑' });
    addEntity(doc, { id: 'e2', name: '을' });
    addRelation(doc, { id: 'r12', from: 'e1', to: 'e2', kind: 'nonid' });
    return { doc, rows: checkpointDiff(cp, doc) };
  }

  it('[ARCH-13.1] 함께 지운 항목으로 가는 관계는 양 끝 엔터티를 모두 고르면 강제(forced)', () => {
    const { rows } = twoNew();
    const r = checkpointPick(rows, ['E:e1', 'E:e2']);
    expect(r.keys.sort()).toEqual(['E:e1', 'E:e2', 'R:r12']);
    expect(r.forced).toEqual(['R:r12']);
  });

  it('[ARCH-13.1] 한쪽 엔터티가 남으면 관계도 남고 반대쪽 엔터티도 빠진다 · 관계만 지우기는 직접 골라야(lone)', () => {
    const { rows } = twoNew();
    const r = checkpointPick(rows, ['E:e1', 'R:r12']);
    expect(r.keys).toEqual([]);
    expect(r.dropped).toEqual(['E:e1', 'R:r12']);
    expect(r.notes['E:e1']).toContain('을');
    const l = checkpointPick(rows, ['R:r12'], { lone: ['R:r12'] });
    expect(l.keys).toEqual(['R:r12']);
    expect(l.lone).toEqual(['R:r12']);
  });

  it('[ARCH-13.1] 되살아나는 엔터티 행을 빼면 딸린 행(need)이 빠지고, 고르면 bound 관계가 함께 온다', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    entitiesMap(doc).get('e-emp')!.set('name', '직원');
    deleteEntity(doc, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    const rows = checkpointDiff(cp, doc);
    expect(checkpointPick(rows, ['W:E:e-emp', 'R:r-de']).keys).toEqual([]);
    const on = checkpointPick(rows, ['E:e-emp']);
    expect(on.keys.sort()).toEqual(['E:e-emp', 'R:r-de']);
    expect(on.forced).toEqual(['R:r-de']);
  });

  it('[ARCH-13.1] 고정점 — 전파가 여러 단계여도 끝까지(목업 WR4-04): e1 ─ e2 ─ e3 사슬에서 e3만 남기면 모두 빠진다', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    for (const id of ['e1', 'e2', 'e3']) addEntity(doc, { id, name: id });
    addRelation(doc, { id: 'r12', from: 'e1', to: 'e2', kind: 'nonid' });
    addRelation(doc, { id: 'r23', from: 'e2', to: 'e3', kind: 'nonid' });
    const rows = checkpointDiff(cp, doc);
    const r = checkpointPick(rows, ['E:e1', 'E:e2', 'R:r12', 'R:r23']);
    expect(r.keys).toEqual([]);
  });

  it('[ARCH-13.1] 행에 없는 키는 버린다(dropped)', () => {
    const { rows } = twoNew();
    expect(checkpointPick(rows, ['E:zz']).dropped).toEqual(['E:zz']);
  });

  it('[ARCH-13.1][W-5] 시점 뒤 생긴 보기(지운 항목으로)는 그 보기에 놓인 새 엔터티(지운 항목으로)에 딸린다 — 엔터티를 남기면 보기 · 그 위치도 남는다(목업 UX3-01 · T-P6-R04)', () => {
    // 가져오기처럼: 시점에는 보기가 없고, 뒤에 새 엔터티와 그것을 놓은 보기가 생긴다(기존 엔터티도 함께 놓임)
    const doc = createDoc(META);
    addEntity(doc, { id: 'e-old', name: '직급', phys: 'GRD' });
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e-new', name: '사원', phys: 'EMP' });
    addView(doc, { id: 'v-all', name: '전체', pos: [{ entity: 'e-old', x: 10, y: 10 }, { entity: 'e-new', x: 300, y: 40 }] });
    entitiesMap(doc).get('e-old')!.set('name', '직급2');
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'V:v-all')).toMatchObject({ op: 'del', of: ['E:e-new'], need: ['E:e-new'] });
    // 기본 선택에서 새 엔터티만 빼고 종속 규칙으로 맞추면(화면이 체크할 때마다 · 서버가 적용 직전) 보기 행도 빠진다
    const fx = checkpointPick(rows, defaultPick(rows).filter((k) => k !== 'E:e-new'));
    expect(fx.keys).toEqual(['E:e-old']);
    expect(fx.dropped).toEqual(['V:v-all']);
    expect(fx.notes['V:v-all']).toBe('‘사원’을(를) 고르지 않아 함께 남김');
    // 적용 — 남긴 엔터티의 보기 위치가 그대로 남는다
    apply(doc, cp, fx.keys);
    const v = viewsMap(doc).get('v-all')!;
    expect(v.get('del')).toBeFalsy();
    expect((v.get('pos') as Y.Map<unknown>).get('e-new')).toEqual({ x: 300, y: 40 });
    expect(liveItems(doc).views.find((x) => x.id === 'v-all')?.pos).toEqual(expect.arrayContaining([{ entity: 'e-new', x: 300, y: 40 }]));
    expect(entitiesMap(doc).get('e-old')!.get('name')).toBe('직급');
  });

  it('[W-5] defaultPick — 남이 바꾼 항목 · 그 항목에 딸린 행 · W: 행은 기본 해제', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e1', name: '갑', attrs: [{ id: 'a1', name: 'k' }] });
    attr(doc, 'e-emp', 'a-emp-no').set('phys', 'X');
    entitiesMap(doc).get('e-dept')!.set('name', '부서2');
    const rows = checkpointDiff(cp, doc, { changes: new Map([['a1', { users: ['u-kim'] }], ['e-dept', { users: ['u-me'] }]]), me: 'u-me' });
    expect(row(rows, 'E:e1').other).toBe(true);
    expect(defaultPick(rows).sort()).toEqual(['A:e-emp:a-emp-no', 'E:e-dept']);
  });
});

describe('[ARCH-13.1][W-5] checkpointApply — 앞으로 가는 변경만(한 트랜잭션 · 통째 교체 없음)', () => {
  it('[ARCH-13.1] 그 시점에 없던 항목 = 같은 grp 제자리 지움(이어진 관계도) · 맵에서 지우지 않음 · 한 트랜잭션', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e-new', name: '신규', attrs: [{ id: 'a-new', name: 'k' }] });
    addRelation(doc, { id: 'r-new', from: 'e-dept', to: 'e-new', kind: 'nonid' });
    const before = sizes(doc);
    let tx = 0;
    doc.on('afterTransaction', () => { tx++; });
    const rows = checkpointDiff(cp, doc);
    const res = apply(doc, cp, checkpointPick(rows, defaultPick(rows)).keys);
    expect(tx).toBe(1);
    expect(res).toEqual({ done: ['E:e-new', 'R:r-new'], skip: [], guard: [] });
    expect(sizes(doc)).toEqual(before);
    expect(entitiesMap(doc).get('e-new')!.get('del')).toEqual({ at: AT, by: 'u-me', grp: 'g-restore' });
    expect(relationsMap(doc).get('r-new')!.get('del')).toEqual({ at: AT, by: 'u-me', grp: 'g-restore' });
    expect(liveItems(doc)).toEqual(liveItems(createSnapDoc(cp)));
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[ARCH-13.1] 같은 id 되살림 = 지울 때 값 그대로(W: 고르면 시점 값) · 같은 grp 속성 · bound 관계', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    entitiesMap(doc).get('e-emp')!.set('name', '직원');
    deleteEntity(doc, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    attr(doc, 'e-emp', 'a-emp-no').set('del', { at: AT, by: 'u-x', grp: 'g-del' });
    const rows = checkpointDiff(cp, doc);
    const keys = checkpointPick(rows, ['E:e-emp']).keys;
    const res = apply(doc, cp, keys);
    expect(res.skip).toEqual([]);
    const e = entitiesMap(doc).get('e-emp')!;
    expect(e.get('del')).toBeUndefined();
    expect(e.get('name')).toBe('직원');                       // 지울 때 값
    expect(attr(doc, 'e-emp', 'a-emp-no').get('del')).toBeUndefined();
    expect(relationsMap(doc).get('r-de')!.get('del')).toBeUndefined();
    expect(checkStructure(doc)).toEqual([]);
    // 덮기 행을 고르면 시점 값
    const rows2 = checkpointDiff(cp, doc);
    expect(row(rows2, 'E:e-emp')).toMatchObject({ op: 'set', fields: ['name'] });
    const doc2 = base();
    entitiesMap(doc2).get('e-emp')!.set('name', '직원');
    deleteEntity(doc2, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    apply(doc2, cp, checkpointPick(checkpointDiff(cp, doc2), ['E:e-emp', 'W:E:e-emp']).keys);
    expect(entitiesMap(doc2).get('e-emp')!.get('name')).toBe('사원');
  });

  it('[ARCH-13.1] 관계 행 = FK 연결 값만 그 시점대로(자식 속성의 다른 값은 그대로) · 관계는 양 끝이 살아 있을 때만', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    const fk = relationsMap(doc).get('r-de')!.get('fk') as Y.Map<string>;
    fk.delete('a-emp-dept');
    attr(doc, 'e-emp', 'a-emp-dept').set('desc', '고친 설명');
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'R:r-de')).toMatchObject({ op: 'set', fields: ['fk'] });
    apply(doc, cp, ['R:r-de']);
    expect(fk.toJSON()).toEqual({ 'a-emp-dept': 'a-dept-cd' });
    expect(attr(doc, 'e-emp', 'a-emp-dept').get('desc')).toBe('고친 설명');
    // 끝 엔터티가 지운 항목이면 되살리지 않는다
    const d2 = base();
    const cp2 = toSnapshot(d2);
    deleteEntity(d2, 'e-emp', { by: 'u', at: AT, grp: 'g' });
    expect(apply(d2, cp2, ['R:r-de']).skip).toEqual(['R:r-de']);
  });

  it('[F-034][ARCH-13.1] FK 표시 떼기 + 물리명 변경이 섞여도 속성 행은 관계 때문에 강제로 고르지 않는다 — 관계만 · 속성만 각각 적용해도 FK 연결이 맞다', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    (relationsMap(doc).get('r-de')!.get('fk') as Y.Map<string>).delete('a-emp-dept');
    attr(doc, 'e-emp', 'a-emp-dept').set('phys', 'DEPT_CODE');
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'A:e-emp:a-emp-dept')).toMatchObject({ op: 'set', fields: ['phys'], need: [], of: ['R:r-de'] });
    expect(row(rows, 'A:e-emp:a-emp-dept').bound).toBeUndefined();
    expect(checkpointPick(rows, ['R:r-de']).keys).toEqual(['R:r-de']);     // 강제 선택 없음
    const d1 = clone(doc), d2 = clone(doc);
    apply(d1, cp, ['R:r-de']);
    expect((relationsMap(d1).get('r-de')!.get('fk') as Y.Map<string>).toJSON()).toEqual({ 'a-emp-dept': 'a-dept-cd' });
    expect(attr(d1, 'e-emp', 'a-emp-dept').get('phys')).toBe('DEPT_CODE');
    apply(d2, cp, ['A:e-emp:a-emp-dept']);
    expect(attr(d2, 'e-emp', 'a-emp-dept').get('phys')).toBe('DEPT_CD');
    expect((relationsMap(d2).get('r-de')!.get('fk') as Y.Map<string>).toJSON()).toEqual({});
    expect(checkStructure(d1)).toEqual([]);
    expect(checkStructure(d2)).toEqual([]);
  });

  it('[F-034][ARCH-13.1] 복합 PK 맞바꿈 뒤 부분 되돌리기 — FK 연결은 id로 이어져 관계만 되돌리면 짝이 그 시점대로, 부모 키만 되돌리면 짝은 그대로', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'p', name: '부모', attrs: [{ id: 'pk1', name: 'k1', phys: 'K1', pk: true }, { id: 'pk2', name: 'k2', phys: 'K2', pk: true }] });
    addEntity(doc, { id: 'c', name: '자식', attrs: [{ id: 'c1', name: 'k1', phys: 'K1' }, { id: 'c2', name: 'k2', phys: 'K2' }] });
    addRelation(doc, { id: 'r', from: 'p', to: 'c', kind: 'id', fk: [{ child: 'c1', parent: 'pk1' }, { child: 'c2', parent: 'pk2' }] });
    const cp = toSnapshot(doc);
    // 맞바꿈: 부모 키 물리명 서로 바꾸고 FK 짝도 서로 바꿈
    attr(doc, 'p', 'pk1').set('phys', 'K2');
    attr(doc, 'p', 'pk2').set('phys', 'K1');
    const fk = relationsMap(doc).get('r')!.get('fk') as Y.Map<string>;
    fk.set('c1', 'pk2'); fk.set('c2', 'pk1');
    const rows = checkpointDiff(cp, doc);
    expect(keysOf(rows).sort()).toEqual(['A:p:pk1', 'A:p:pk2', 'R:r']);
    const onlyRel = clone(doc);
    apply(onlyRel, cp, ['R:r']);
    expect((relationsMap(onlyRel).get('r')!.get('fk') as Y.Map<string>).toJSON()).toEqual({ c1: 'pk1', c2: 'pk2' });
    expect(attr(onlyRel, 'p', 'pk1').get('phys')).toBe('K2');
    const onlyKeys = clone(doc);
    apply(onlyKeys, cp, ['A:p:pk1', 'A:p:pk2']);
    expect((relationsMap(onlyKeys).get('r')!.get('fk') as Y.Map<string>).toJSON()).toEqual({ c1: 'pk2', c2: 'pk1' });
    expect(attr(onlyKeys, 'p', 'pk1').get('phys')).toBe('K1');
    expect(checkStructure(onlyRel)).toEqual([]);
    expect(checkStructure(onlyKeys)).toEqual([]);
  });

  it('[ARCH-13.1] 남는 관계의 FK 컬럼을 없애려던 속성은 적용하지 않고 guard — 비교 행은 그 관계 행을 need로 가진다', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addAttr(doc, 'e-emp', { id: 'a-emp-dept2', name: '부서코드2', phys: 'DEPT_CD2' });
    (relationsMap(doc).get('r-de')!.get('fk') as Y.Map<string>).set('a-emp-dept2', 'a-dept-nm');
    const rows = checkpointDiff(cp, doc);
    expect(row(rows, 'A:e-emp:a-emp-dept2')).toMatchObject({ op: 'del', need: ['R:r-de'] });
    expect(checkpointPick(rows, ['A:e-emp:a-emp-dept2']).keys).toEqual([]);
    const g = clone(doc);
    expect(apply(g, cp, ['A:e-emp:a-emp-dept2'])).toEqual({ done: [], skip: ['A:e-emp:a-emp-dept2'], guard: ['A:e-emp:a-emp-dept2'] });
    expect(attr(g, 'e-emp', 'a-emp-dept2').get('del')).toBeUndefined();
    // 관계 행과 함께면 FK 짝을 먼저 풀고 지운다
    const ok = clone(doc);
    expect(apply(ok, cp, ['A:e-emp:a-emp-dept2', 'R:r-de']).guard).toEqual([]);
    expect(checkStructure(ok)).toEqual([]);
    expect(liveItems(ok)).toEqual(liveItems(createSnapDoc(cp)));
  });

  it('[W-5] 전체 되돌리기(allPick) — 모든 항목이 시점 값(지운 항목 되살림 + 덮기 · 새 항목 지움 · 배치 · 메모 · 보기)', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    entitiesMap(doc).get('e-emp')!.set('name', '직원');
    deleteEntity(doc, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    addEntity(doc, { id: 'e-new', name: '신규' });
    addRelation(doc, { id: 'r-new', from: 'e-dept', to: 'e-new', kind: 'nonid' });
    (viewsMap(doc).get('v1')!.get('pos') as Y.Map<unknown>).set('e-dept', { x: 99, y: 99 });
    memosMap(doc).get('m1')!.set('text', '고친 메모');
    addView(doc, { id: 'v2', name: '새 보기' });
    attr(doc, 'e-dept', 'a-dept-nm').set('del', { at: AT, by: 'u', grp: 'g9' } satisfies DelMark);
    const rows = checkpointDiff(cp, doc);
    const res = apply(doc, cp, allPick(rows));
    expect(res.skip).toEqual([]);
    expect(liveItems(doc)).toEqual(liveItems(createSnapDoc(cp)));
    expect(checkpointDiff(cp, doc)).toEqual([]);
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[ARCH-13.1] 아예 없는 항목(맵에 없음)은 그 시점 값으로 만든다 · 그 시점 순서 사이에 속성을 넣는다', () => {
    const cpDoc = base();
    const cp = toSnapshot(cpDoc);
    const doc = createDoc(META);
    addEntity(doc, { id: 'e-dept', name: '부서', phys: 'DEPT', attrs: [{ id: 'a-dept-nm', name: '부서명', phys: 'DEPT_NM', ord: 5 }] });
    addView(doc, { id: 'v1', name: '전체' });
    const res = apply(doc, cp, allPick(checkpointDiff(cp, doc)));
    expect(res.skip).toEqual([]);
    expect(liveItems(doc)).toEqual(liveItems(createSnapDoc(cp)));
  });

  it('[ARCH-13.1] 대상이 없으면 skip', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    expect(apply(doc, cp, ['E:none', 'A:none:x', 'R:none', 'M:none', 'V:none', 'P:v1:none', 'W:E:none', 'Z:x']).skip).toHaveLength(8);
  });
});

describe('[ARCH-13.1] checkpointStats — liveItems 기준 수', () => {
  it('[ARCH-13.1] 문서 · 스냅샷 모두 지운 항목 제외', () => {
    const doc = base();
    addEntity(doc, { id: 'e-x', name: 'x', attrs: [{ id: 'a-x', name: 'x' }] });
    deleteEntity(doc, 'e-x', { by: 'u', at: AT });
    attr(doc, 'e-dept', 'a-dept-nm').set('del', { at: AT, by: 'u', grp: 'g' } satisfies DelMark);
    expect(checkpointStats(doc)).toEqual({ entities: 2, attrs: 3, relations: 1 });
    expect(checkpointStats(toSnapshot(doc))).toEqual({ entities: 2, attrs: 3, relations: 1 });
  });
});

function createSnapDoc(cp: ReturnType<typeof toSnapshot>): Y.Doc {
  const d = createDoc(cp.meta);
  for (const e of cp.entities) addEntity(d, { ...e, attrs: e.attrs.map((a, i) => ({ ...a, ord: i + 1 })) });
  for (const r of cp.relations) addRelation(d, r);
  for (const v of cp.views) addView(d, v);
  for (const m of cp.memos) addMemo(d, m);
  return d;
}

describe('[ARCH-13.1][W-5] 수정 1 — TP2406kc-03 · 04 · 05', () => {
  it('[ARCH-13.1] TP2406kc-03 엔터티를 지운 항목으로 보내면 살아 있던 소속 속성도 같은 grp로 지움 · 먼저 지운 속성의 grp는 그대로', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e-new', name: '신규', attrs: [{ id: 'n1', name: 'a' }, { id: 'n2', name: 'b' }] });
    attr(doc, 'e-new', 'n2').set('del', { at: AT, by: 'u-x', grp: 'g-old' } satisfies DelMark);
    apply(doc, cp, ['E:e-new']);
    expect(attr(doc, 'e-new', 'n1').get('del')).toEqual({ at: AT, by: 'u-me', grp: 'g-restore' });
    expect(attr(doc, 'e-new', 'n2').get('del')).toEqual({ at: AT, by: 'u-x', grp: 'g-old' });
  });

  /** 시점: 자식 속성 c가 relA의 FK · 지금: c가 relZ의 FK(relA에서는 빠짐) */
  function fkMove(relA: string, relZ: string, zInCp: boolean): { doc: Y.Doc; cp: ReturnType<typeof toSnapshot> } {
    const doc = createDoc(META);
    addEntity(doc, { id: 'p', name: '부모', attrs: [{ id: 'pk', name: 'k', pk: true }] });
    addEntity(doc, { id: 'c', name: '자식', attrs: [{ id: 'ca', name: 'k' }] });
    addRelation(doc, { id: relA, from: 'p', to: 'c', kind: 'nonid', fk: [{ child: 'ca', parent: 'pk' }] });
    if (zInCp) addRelation(doc, { id: relZ, from: 'p', to: 'c', kind: 'nonid' });
    const cp = toSnapshot(doc);
    (relationsMap(doc).get(relA)!.get('fk') as Y.Map<string>).delete('ca');
    if (!zInCp) addRelation(doc, { id: relZ, from: 'p', to: 'c', kind: 'nonid', fk: [{ child: 'ca', parent: 'pk' }] });
    else (relationsMap(doc).get(relZ)!.get('fk') as Y.Map<string>).set('ca', 'pk');
    return { doc, cp };
  }
  it.each([
    ['r-a ← r-z(뒤에 생김)', 'r-a', 'r-z', false],
    ['r-z ← r-a(뒤에 생김)', 'r-z', 'r-a', false],
    ['r-a ← r-z(시점에도 있음)', 'r-a', 'r-z', true],
    ['r-z ← r-a(시점에도 있음)', 'r-z', 'r-a', true],
  ])('[ARCH-13.1] TP2406kc-04 FK 짝은 고른 관계들의 최종 상태로 — 관계 id 순서와 상관없이 전체 되돌리기 뒤 시점과 같음 (%s)', (_n, a, z, zIn) => {
    const { doc, cp } = fkMove(a, z, zIn);
    const res = apply(doc, cp, allPick(checkpointDiff(cp, doc)));
    expect(res.skip).toEqual([]);
    expect(checkpointDiff(cp, doc)).toEqual([]);
    expect(checkStructure(doc)).toEqual([]);
  });

  it('[W-5] TP2406kc-05 defaultPick — 동료가 고친 행을 bound로 끌어오는 상위 선택(엔터티 되살림)도 기본 해제', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    deleteEntity(doc, 'e-emp', { by: 'u-x', at: AT, grp: 'g-del' });
    const rows = checkpointDiff(cp, doc, { changes: new Map([['r-de', { users: ['u-kim'] }]]), me: 'u-me' });
    expect(row(rows, 'R:r-de')).toMatchObject({ other: true, bound: 'E:e-emp' });
    expect(defaultPick(rows)).toEqual([]);
  });
});

describe('[ARCH-13.1][W-5] 수정 2 — TP2406kc-05 · R1-01', () => {
  it('[W-5] TP2406kc-05 defaultPick — 강제 선택 사슬(엔터티 되살림 → 관계 bound → 동료가 지운 FK 속성) 전체를 따라 가장 위 선택을 해제', () => {
    const doc = createDoc(META);
    addEntity(doc, { id: 'e-dept', name: '부서', attrs: [{ id: 'a-dept-cd', name: '부서코드', pk: true }, { id: 'a-dept-fk', name: '사원FK' }] });
    addEntity(doc, { id: 'e-emp', name: '사원', attrs: [{ id: 'a-emp-no', name: '사원번호', pk: true }] });
    addRelation(doc, { id: 'r', from: 'e-emp', to: 'e-dept', kind: 'nonid', fk: [{ child: 'a-dept-fk', parent: 'a-emp-no' }] });
    const cp = toSnapshot(doc);
    // 동료: FK 속성을 지우고 부서 이름을 바꿈 → 관계 행은 처음부터 기본 선택(on)에 없다
    attr(doc, 'e-dept', 'a-dept-fk').set('del', { at: AT, by: 'u-kim', grp: 'g-kim' } satisfies DelMark);
    entitiesMap(doc).get('e-dept')!.set('name', '부서2');
    // 나: 사원 엔터티를 지움(관계도 같은 grp)
    deleteEntity(doc, 'e-emp', { by: 'u-me', at: AT, grp: 'g-del' });
    const rows = checkpointDiff(cp, doc, { changes: new Map([['a-dept-fk', { users: ['u-kim'] }], ['e-dept', { users: ['u-kim'] }]]), me: 'u-me' });
    expect(row(rows, 'R:r')).toMatchObject({ bound: 'E:e-emp', other: false });
    expect(row(rows, 'A:e-dept:a-dept-fk')).toMatchObject({ op: 'revive', bound: 'R:r', other: true });
    expect(checkpointPick(rows, ['E:e-emp']).keys.sort()).toEqual(['A:e-dept:a-dept-fk', 'E:e-emp', 'R:r']);   // 사슬 2단계
    const picked = defaultPick(rows);
    expect(picked.filter((k) => row(rows, k).other)).toEqual([]);
    expect(picked).not.toContain('E:e-emp');
  });

  it('[ARCH-13.1] TP2406kc-R1-01 속성이 있는 참조 사본이 시점 뒤 생겼어도 전체 되돌리기가 쓰기 검증을 통과 · 다른 고침은 여전히 ref-modified', () => {
    const doc = base();
    const cp = toSnapshot(doc);
    addEntity(doc, { id: 'e-ref', name: '참조', ref: { area: 'a-other', id: 'e-orig' }, attrs: [{ id: 'ra1', name: 'k' }, { id: 'ra2', name: 'j' }] });
    const work = clone(doc);
    const baseLine = structureBaseline(work);
    const res = apply(work, cp, allPick(checkpointDiff(cp, work)));
    expect(res.skip).toEqual([]);
    expect(newIssuesSince(baseLine, work)).toEqual([]);
    // 같은 grp가 아닌 지움 · 값 고침은 사본 수정
    const w2 = clone(doc);
    const b2 = structureBaseline(w2);
    attr(w2, 'e-ref', 'ra1').set('del', { at: AT, by: 'u', grp: 'g-other' } satisfies DelMark);
    entitiesMap(w2).get('e-ref')!.set('del', { at: AT, by: 'u', grp: 'g-ent' } satisfies DelMark);
    expect(newIssuesSince(b2, w2).map((i) => i.code)).toEqual(['ref-modified']);
    const w3 = clone(doc);
    const b3 = structureBaseline(w3);
    attr(w3, 'e-ref', 'ra1').set('name', 'X');
    expect(newIssuesSince(b3, w3).map((i) => i.code)).toEqual(['ref-modified']);
  });
});
