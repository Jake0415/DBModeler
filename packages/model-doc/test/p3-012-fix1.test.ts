// T-P3-012 수정 1 — 리뷰 TP3012-01(치명) · 02 · 03 · 04(높음) · 07(상속 키 조회) 회귀 시험. 시험을 먼저 쓰고 RED를 확인한 뒤 고쳤다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addAttr, addEntity, addRelation, addView, attrsOf, buildImport, canonicalize, checkpointApply, checkpointDiff, createDoc, createRelationFk,
  createEntity, createView, entitiesMap, fromSnapshot, nextEntitySeq, liveItems, moveView, readEntityById, refreshRefCopy, relationFkPlan, relationsMap, setPositions,
  toSnapshot, validateUpdate, viewsMap,
  type RefSource,
} from '../src/index.js';
import { clone, sample } from './fixtures.js';

function validated(doc: Y.Doc, fn: (peer: Y.Doc) => void, opts?: Parameters<typeof validateUpdate>[2]) {
  const peer = clone(doc);
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv), opts);
}
const ids = <T extends { id: string }>(l: readonly T[]) => l.map((x) => x.id);

/* ---------------- TP3012-01 참조 사본 갱신에 비교 밖 칸을 섞기 ---------------- */
function refDoc() {
  const s = sample();
  addEntity(s.doc, {
    id: 'e-ref', name: '공통코드', phys: 'TB_CD', ref: { area: 'a-cm', id: 'e-src', ver: 1 },
    attrs: [{ id: 'c1', name: '코드', phys: 'CD', type: 'V', len: 10, pk: true, nn: true }, { id: 'c2', name: '코드명', phys: 'CD_NM', type: 'V', len: 50 }, { id: 'c3', name: '비고', phys: 'RMK' }],
  });
  const src: RefSource = {
    area: 'a-cm', id: 'e-src', ver: 2,
    entity: {
      name: '공통코드', phys: 'TB_CD', desc: 'v2',
      attrs: [{ name: '코드', phys: 'CD', type: 'V', len: 20, scale: null, pk: true, nn: true, dom: null, desc: '' }, { name: '코드명', phys: 'CD_NM', type: 'V', len: 100, scale: null, pk: false, nn: true, dom: null, desc: '' }, { name: '사용여부', phys: 'USE_YN', type: 'C', len: 1, scale: null, pk: false, nn: false, dom: null, desc: '' }],
    },
  };
  return { ...s, src };
}
const refresh = (p: Y.Doc, src: RefSource) => refreshRefCopy(p, 'e-ref', src, { by: 'u', newId: () => 'c-new' });
const at = (p: Y.Doc, a: string) => attrsOf(p, 'e-ref')!.get(a)!;

describe('[TP3012-01] 참조 사본 갱신 — 비교 밖 칸을 섞으면 ref-modified', () => {
  const sig = { term: 't-x', h: 'h1' };
  const cases: [string, (p: Y.Doc) => void][] = [
    ['짝 지은 속성 term', (p) => at(p, 'c1').set('term', 't-x')],
    ['짝 지은 속성 s', (p) => at(p, 'c1').set('s', 'ok')],
    ['짝 지은 속성 sig', (p) => at(p, 'c1').set('sig', sig)],
    ['짝 지은 속성 reqDoc', (p) => at(p, 'c2').set('reqDoc', 'doc-1')],
    ['짝 지은 속성 exReason', (p) => at(p, 'c2').set('exReason', '사유')],
    ['짝 지은 속성 cand', (p) => at(p, 'c1').set('cand', true)],
    ['짝 지은 속성 naReason', (p) => at(p, 'c2').set('naReason', '비대상')],
    ['짝 지은 속성 fkCand', (p) => at(p, 'c2').set('fkCand', { table: 'T', column: null })],
    ['짝 지은 속성 imp', (p) => at(p, 'c1').set('imp', 'b-1')],
    ['짝 지은 속성 ord(순서는 그대로)', (p) => at(p, 'c1').set('ord', 0.5)],
    ['새 속성 term', (p) => at(p, 'c-new').set('term', 't-x')],
    ['새 속성 sig', (p) => at(p, 'c-new').set('sig', sig)],
    ['갱신이 지운 속성 term', (p) => at(p, 'c3').set('term', 't-x')],
    ['갱신이 지운 속성 이름', (p) => at(p, 'c3').set('name', '바꿈')],
    ['엔터티 cls', (p) => entitiesMap(p).get('e-ref')!.set('cls', '분류')],
    ['엔터티 sig', (p) => entitiesMap(p).get('e-ref')!.set('sig', sig)],
  ];
  for (const [name, edit] of cases) {
    it(`[TP3012-01] 갱신 + ${name} → ref-modified`, () => {
      const { doc, src } = refDoc();
      const r = validated(doc, (p) => { expect(refresh(p, src).ok).toBe(true); edit(p); }, { refSources: [src] });
      expect(r.issues.map((i) => i.code)).toEqual(['ref-modified']);
    });
  }
  it('[TP3012-01] 갱신 전부터 있던 비교 밖 값(term · s · sig)은 그대로 두면 허용', () => {
    const { doc, src } = refDoc();
    at(doc, 'c1').set('term', 't-old'); at(doc, 'c1').set('s', 'ok'); at(doc, 'c3').set('sig', sig);
    entitiesMap(doc).get('e-ref')!.set('cls', '분류');
    expect(validated(doc, (p) => refresh(p, src), { refSources: [src] })).toEqual({ ok: true, issues: [] });
  });
  it('[TP3012-01] 갱신 전부터 있던 비교 밖 값을 갱신하며 바꾸거나 떼면 거절', () => {
    const { doc, src } = refDoc();
    at(doc, 'c1').set('term', 't-old');
    const o = { refSources: [src] };
    expect(validated(doc, (p) => { refresh(p, src); at(p, 'c1').set('term', 't-new'); }, o).issues.map((i) => i.code)).toEqual(['ref-modified']);
    expect(validated(doc, (p) => { refresh(p, src); at(p, 'c1').delete('term'); }, o).issues.map((i) => i.code)).toEqual(['ref-modified']);
  });
  it('[TP3012-01] 갱신하며 기존 속성 항목을 맵에서 없애면 거절', () => {
    const { doc, src } = refDoc();
    expect(validated(doc, (p) => { refresh(p, src); attrsOf(p, 'e-ref')!.delete('c3'); }, { refSources: [src] }).ok).toBe(false);
  });
});

/* ---------------- TP3012-02 FK 만들기 — 미리보기 뒤 관계가 바뀜 ---------------- */
describe('[TP3012-02] FK 만들기 — 미리보기 뒤 관계 종류 · 양 끝 · 부모 PK 집합이 바뀌면 stale(쓰기 없음)', () => {
  const setup = () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-pay', name: '결제', attrs: [{ id: 'a-pay-no', name: '결제번호', phys: 'PAY_NO', pk: true }] });
    addRelation(s.doc, { id: 'r1', from: s.cust, to: 'e-pay', kind: 'nonid' });
    const p = relationFkPlan(s.doc, 'r1', { newId: () => 'n1' });
    if (!p.ok) throw new Error('plan');
    return { ...s, plan: p.plan };
  };
  const cases: [string, (s: ReturnType<typeof setup>) => void][] = [
    ['M:N으로 바뀜', (s) => relationsMap(s.doc).get('r1')!.set('kind', 'mn')],
    ['식별 관계로 바뀜', (s) => relationsMap(s.doc).get('r1')!.set('kind', 'id')],
    ['자식 끝이 바뀜', (s) => relationsMap(s.doc).get('r1')!.set('to', s.ord)],
    ['부모 끝이 바뀜', (s) => relationsMap(s.doc).get('r1')!.set('from', s.ord)],
    ['부모 PK에 열이 더해짐', (s) => { addAttr(s.doc, s.cust, { id: 'a-cust-k2', name: '지점', phys: 'BR_CD', pk: true, nn: true }); }],
    ['부모 PK가 다른 열로 바뀜', (s) => { attrsOf(s.doc, s.cust)!.get('a-cust-nm')!.set('pk', true); attrsOf(s.doc, s.cust)!.get(s.custNo)!.set('pk', false); }],
  ];
  for (const [name, change] of cases) {
    it(`[TP3012-02] ${name} → stale · 문서 그대로`, () => {
      const s = setup();
      change(s);
      const before = canonicalize(toSnapshot(s.doc));
      const r = createRelationFk(s.doc, s.plan);
      expect(r.ok === false && r.issues.map((i) => i.code)).toEqual(['stale']);
      expect(canonicalize(toSnapshot(s.doc))).toBe(before);
    });
  }
  it('[TP3012-02] 바뀐 것이 없으면 그대로 적용된다', () => {
    const s = setup();
    expect(createRelationFk(s.doc, s.plan).ok).toBe(true);
  });
});

/* ---------------- TP3012-03 보기 순서 왕복 ---------------- */
describe('[TP3012-03] 보기 ord — 배열이 id 순이어도 스냅샷 왕복에서 지킨다', () => {
  const views3 = () => { const { doc } = sample(); for (const id of ['v-c', 'v-a', 'v-b']) addView(doc, { id, name: id }); return doc; };
  it('[TP3012-03] 순서를 쓰는 문서(id 순 배열) — 스냅샷에 ord · 복원 뒤 새 보기는 끝에', () => {
    const doc = views3();
    moveView(doc, 'v-c', 'v-a');
    moveView(doc, 'v-c', null); // a b c — 배열이 id 순
    const snap = toSnapshot(doc);
    expect(ids(snap.views)).toEqual(['v-a', 'v-b', 'v-c']);
    expect(snap.views.map((v) => v.ord)).toEqual([2, 3, 4]);
    const d2 = fromSnapshot(snap);
    expect(['v-a', 'v-b', 'v-c'].map((id) => viewsMap(d2).get(id)!.get('ord'))).toEqual([2, 3, 4]);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
    createView(d2, { id: 'v-0', name: '새' });
    expect(ids(liveItems(d2).views)).toEqual(['v-a', 'v-b', 'v-c', 'v-0']);
  });
  it('[TP3012-03] 옛 보기(ord 없음)는 스냅샷에 칸이 없고 복원도 칸 없이(해시 호환)', () => {
    const doc = views3();
    const snap = toSnapshot(doc);
    expect(snap.views.some((v) => 'ord' in v)).toBe(false);
    const d2 = fromSnapshot(snap);
    expect(['v-a', 'v-b', 'v-c'].some((id) => viewsMap(d2).get(id)!.has('ord'))).toBe(false);
  });
  it('[TP3012-03] 일부만 ord가 있는 문서 — 왕복이 같은 순서 · 같은 스냅샷', () => {
    const doc = views3();
    moveView(doc, 'v-c', 'v-a');
    addView(doc, { id: 'v-0', name: '옛' });
    const snap = toSnapshot(doc);
    const d2 = fromSnapshot(snap);
    expect(ids(liveItems(d2).views)).toEqual(ids(snap.views));
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
  });
});

/* ---------------- TP3012-03 같은 꼴 — 엔터티 생성 순번(seq · F-821) ---------------- */
describe('[TP3012-03][F-821] 엔터티 seq — 배열이 id 순이어도 스냅샷 왕복에서 지킨다', () => {
  it('[F-821] 순번을 쓰는 문서(id 순 배열) — 스냅샷에 seq · 복원 뒤 같은 값 · 다음 순번 이어짐', () => {
    const { doc } = sample(); // e-cust · e-ord(순번 없음)
    createEntity(doc, { id: 'e-x', name: 'x', x: 0, y: 0 });
    createEntity(doc, { id: 'e-y', name: 'y', x: 0, y: 0 });
    const snap = toSnapshot(doc);
    expect(ids(snap.entities)).toEqual(['e-cust', 'e-ord', 'e-x', 'e-y']);
    expect(snap.entities.map((e) => e.seq)).toEqual([undefined, undefined, 1, 2]);
    const d2 = fromSnapshot(snap);
    expect(['e-cust', 'e-ord', 'e-x', 'e-y'].map((id) => entitiesMap(d2).get(id)!.get('seq'))).toEqual([undefined, undefined, 1, 2]);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
    expect(nextEntitySeq(d2)).toBe(3);
  });
  it('[F-821] 옛 문서(seq 없음)는 스냅샷에 칸이 없고 복원도 칸 없이(해시 호환)', () => {
    const { doc } = sample();
    const snap = toSnapshot(doc);
    expect(snap.entities.some((e) => 'seq' in e)).toBe(false);
    const d2 = fromSnapshot(snap);
    expect([...entitiesMap(d2).values()].some((e) => e.has('seq'))).toBe(false);
    expect(canonicalize(toSnapshot(d2))).toBe(canonicalize(snap));
  });
  it('[F-821] 칸 없는 옛 스냅샷이 id 순이 아니면 옛 규칙대로 1부터 매긴다', () => {
    const { doc } = sample();
    const snap = toSnapshot(doc);
    const d2 = fromSnapshot({ ...snap, entities: [...snap.entities].reverse() });
    expect(ids(liveItems(d2).entities)).toEqual(['e-ord', 'e-cust']);
  });
});

/* ---------------- TP3012-04 시점 되돌리기 — cls · sig ---------------- */
describe('[TP3012-04] 체크포인트 적용 — 엔터티 cls · 엔터티/속성 sig를 쓴다', () => {
  const O = { grp: 'g-restore', by: 'u-me', at: '2026-12-10T00:00:00Z' };
  const sig = { term: 't-1', h: 'h1' };
  it('[TP3012-04] 그 시점에 없던 값은 뗀다', () => {
    const { doc, cust, custNo } = sample();
    const cp = toSnapshot(doc);
    entitiesMap(doc).get(cust)!.set('cls', '분류'); entitiesMap(doc).get(cust)!.set('sig', sig);
    attrsOf(doc, cust)!.get(custNo)!.set('sig', sig);
    const rows = checkpointDiff(cp, doc);
    const keys = [`E:${cust}`, `A:${cust}:${custNo}`];
    for (const k of keys) expect(rows.some((r) => r.key === k)).toBe(true);
    const res = checkpointApply(doc, cp, keys, O);
    expect(res.done.sort()).toEqual(keys.sort());
    const e = readEntityById(doc, cust)!;
    expect([e.cls, e.sig, e.attrs.find((a) => a.id === custNo)!.sig]).toEqual([undefined, undefined, undefined]);
    expect(checkpointDiff(cp, doc).filter((r) => keys.includes(r.key))).toEqual([]);
  });
  it('[TP3012-04] 그 시점 값으로 되돌린다', () => {
    const { doc, cust, custNo } = sample();
    entitiesMap(doc).get(cust)!.set('cls', '분류'); entitiesMap(doc).get(cust)!.set('sig', sig);
    attrsOf(doc, cust)!.get(custNo)!.set('sig', sig);
    const cp = toSnapshot(doc);
    entitiesMap(doc).get(cust)!.set('cls', '다른'); entitiesMap(doc).get(cust)!.delete('sig');
    attrsOf(doc, cust)!.get(custNo)!.set('sig', { term: 't-2', h: 'h2' });
    const keys = [`E:${cust}`, `A:${cust}:${custNo}`];
    checkpointApply(doc, cp, keys, O);
    const e = readEntityById(doc, cust)!;
    expect([e.cls, e.sig, e.attrs.find((a) => a.id === custNo)!.sig]).toEqual(['분류', sig, sig]);
    expect(checkpointDiff(cp, doc)).toEqual([]);
  });
});

/* ---------------- TP3012-07 상속 키 조회 ---------------- */
describe('[TP3012-07] 예약 보기 · 가져오기 사전 — 자체 키만 읽는다', () => {
  for (const id of ['__proto__', 'constructor', 'toString']) {
    it(`[TP3012-07] 없는 보기 ${id}에 배치 → 던지고 보기를 만들지 않음`, () => {
      const { doc, cust } = sample();
      expect(() => setPositions(doc, id, new Map([[cust, { x: 1, y: 1 }]]))).toThrow(`보기 ${id}가 없습니다`);
      expect(viewsMap(doc).has(id)).toBe(false);
    });
  }
  for (const id of ['constructor', '__proto__']) {
    it(`[TP3012-07] 확정본 되살리기 대상 ${id}가 사전에 없으면 gone`, () => {
      const doc = createDoc({ systemCode: 'ERP', area: '11111111-1111-4111-8111-111111111111', ver: 1 });
      const col = { phys: 'T1_CD', logical: '코드', t: 'VARCHAR2', len: '10', scale: null, pk: true, required: true, defaultValue: null, desc: null, fkCand: null };
      const r = buildImport(doc, {
        batchId: 'b1', draft: { tables: [{ phys: 'T1', logical: '표', desc: null, logicalAlts: [], descAlts: [], columns: [col] }] },
        plan: { tables: [{ phys: 'T1', action: 'revive', revive: { source: 'confirmed', entityId: id } }], relations: [] },
        otherEntities: {}, reviveEntities: {}, newId: () => 'x',
      });
      expect(r.review).toEqual([{ id, kind: 'entity', why: 'gone' }]);
    });
  }
});
