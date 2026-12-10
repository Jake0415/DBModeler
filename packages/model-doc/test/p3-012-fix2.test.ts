// T-P3-012 수정 2 — 재리뷰 1 TP3012-R1-01(치명) · R1-02 · R1-03(높음) 회귀 시험. 시험을 먼저 쓰고 RED를 확인한 뒤 고쳤다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addAttr, addEntity, addRelation, addView, attrsOf, canonicalize, createEntity, createRelationFk, createView, fromSnapshot, liveItems,
  refreshRefCopy, relationFkPlan, relationsMap, toSnapshot, validateUpdate,
  type RefSource, type RefSourceAttr, type Snapshot,
} from '../src/index.js';
import { clone, sample } from './fixtures.js';

function validated(doc: Y.Doc, fn: (peer: Y.Doc) => void, opts?: Parameters<typeof validateUpdate>[2]) {
  const peer = clone(doc);
  const sv = Y.encodeStateVector(peer);
  fn(peer);
  return validateUpdate(doc, Y.encodeStateAsUpdate(peer, sv), opts);
}
const ids = <T extends { id: string }>(l: readonly T[]) => l.map((x) => x.id);

/* ---------------- R1-01 참조 사본 갱신 — 기존 속성 id ↔ 원본 열 대응 ---------------- */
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
/** 속성 칸을 원본 속성 s 내용으로(갱신이 쓰는 칸만) */
const put = (m: Y.Map<unknown>, s: RefSourceAttr, ord: number) => {
  const f = { name: s.name, phys: s.phys, type: s.type ?? null, len: s.len ?? null, scale: s.scale ?? null, pk: s.pk === true, nn: s.nn === true, dom: s.dom ?? null, desc: s.desc ?? '', ord };
  for (const [k, v] of Object.entries(f)) m.set(k, v);
};

describe('[TP3012-R1-01] 참조 사본 갱신 — 내용이 같아도 기존 속성 id ↔ 원본 열 대응이 다르면 ref-modified', () => {
  it('[R1-01] 정상 갱신은 허용(기준)', () => {
    const { doc, src } = refDoc();
    expect(validated(doc, (p) => { expect(refresh(p, src).ok).toBe(true); }, { refSources: [src] })).toEqual({ ok: true, issues: [] });
  });
  it('[R1-01] 갱신 뒤 두 기존 속성의 내용을 맞바꿈(FK가 다른 열을 가리키게 됨) → ref-modified', () => {
    const { doc, src } = refDoc();
    const r = validated(doc, (p) => {
      refresh(p, src);
      put(at(p, 'c1'), src.entity.attrs[1]!, 2);
      put(at(p, 'c2'), src.entity.attrs[0]!, 1);
    }, { refSources: [src] });
    expect(r.issues.map((i) => i.code)).toEqual(['ref-modified']);
  });
  it('[R1-01] 짝 없는 기존 속성(c3)을 지우지 않고 새 원본 열로 재사용 → ref-modified', () => {
    const { doc, src } = refDoc();
    const r = validated(doc, (p) => {
      const a = attrsOf(p, 'e-ref')!;
      refresh(p, src);
      a.delete('c-new');
      at(p, 'c3').delete('del');
      put(at(p, 'c3'), src.entity.attrs[2]!, 3);
    }, { refSources: [src] });
    expect(r.issues.map((i) => i.code)).toEqual(['ref-modified']);
  });
  it('[R1-01] 짝 있는 기존 속성을 지우고 새 속성으로 대신함 → ref-modified', () => {
    const { doc, src } = refDoc();
    const r = validated(doc, (p) => {
      refresh(p, src);
      at(p, 'c2').set('del', { at: 'x', by: 'u', grp: 'g' });
      const a = attrsOf(p, 'e-ref')!;
      addAttr(p, 'e-ref', { id: 'c-alt', name: 'x' });
      put(a.get('c-alt')!, src.entity.attrs[1]!, 2);
    }, { refSources: [src] });
    expect(r.issues.map((i) => i.code)).toEqual(['ref-modified']);
  });
});

/* ---------------- R1-02 FK 만들기 — 기존 관계는 미리보기 근거(basis) 필수 ---------------- */
describe('[TP3012-R1-02] FK 만들기 — basis 없는 계획은 기존 관계에 쓰지 않는다(stale)', () => {
  const setup = () => {
    const s = sample();
    addEntity(s.doc, { id: 'e-pay', name: '결제', attrs: [{ id: 'a-pay-no', name: '결제번호', phys: 'PAY_NO', pk: true }] });
    addRelation(s.doc, { id: 'r1', from: s.cust, to: 'e-pay', kind: 'nonid' });
    const p = relationFkPlan(s.doc, 'r1', { newId: () => 'n1' });
    if (!p.ok) throw new Error('plan');
    return { ...s, plan: p.plan };
  };
  const bare = (s: ReturnType<typeof setup>) => ({ rows: s.plan.rows });
  const cases: [string, (s: ReturnType<typeof setup>) => void][] = [
    ['바뀐 것 없음', () => undefined],
    ['자식 끝이 바뀜', (s) => relationsMap(s.doc).get('r1')!.set('to', s.ord)],
    ['nonid → one', (s) => relationsMap(s.doc).get('r1')!.set('kind', 'one')],
  ];
  for (const [name, change] of cases) {
    it(`[R1-02] basis 없음 + ${name} → stale · 문서 그대로`, () => {
      const s = setup();
      change(s);
      const before = canonicalize(toSnapshot(s.doc));
      const r = createRelationFk(s.doc, bare(s));
      expect(r.ok === false && r.issues.map((i) => i.code)).toEqual(['stale']);
      expect(canonicalize(toSnapshot(s.doc))).toBe(before);
    });
  }
  it('[R1-02] basis 있음 + nonid → one → stale', () => {
    const s = setup();
    relationsMap(s.doc).get('r1')!.set('kind', 'one');
    const r = createRelationFk(s.doc, s.plan);
    expect(r.ok === false && r.issues.map((i) => i.code)).toEqual(['stale']);
  });
  it('[R1-02] basis 있고 바뀐 것 없으면 적용', () => {
    const s = setup();
    expect(createRelationFk(s.doc, s.plan).ok).toBe(true);
  });
});

/* ---------------- R1-03 id 순이 아닌 옛 스냅샷(ord · seq 없음) 왕복 해시 ---------------- */
describe('[TP3012-R1-03] id 순이 아닌 옛 스냅샷 — 왕복에서 칸 없이 배열 순서 그대로(해시 고정)', () => {
  const oldSnap = (): Snapshot => {
    const { doc } = sample();
    for (const id of ['v-c', 'v-a', 'v-b']) addView(doc, { id, name: id });
    const snap = toSnapshot(doc);
    return { ...snap, entities: [...snap.entities].reverse(), views: [...snap.views].reverse() };
  };
  it('[R1-03] 엔터티 · 보기 모두 id 순이 아닌 옛 스냅샷 → 복원 → 다시 직렬화가 같은 문자열', () => {
    const snap = oldSnap();
    expect(snap.entities.some((e) => 'seq' in e) || snap.views.some((v) => 'ord' in v)).toBe(false);
    const d2 = fromSnapshot(snap);
    const again = toSnapshot(d2);
    expect(again.entities.some((e) => 'seq' in e)).toBe(false);
    expect(again.views.some((v) => 'ord' in v)).toBe(false);
    expect(canonicalize(again)).toBe(canonicalize(snap));
    // 두 번째 왕복도 같다
    expect(canonicalize(toSnapshot(fromSnapshot(again)))).toBe(canonicalize(snap));
  });
  it('[R1-03] 복원 뒤 새 엔터티 · 보기는 끝에 — 왕복 순서 유지', () => {
    const snap = oldSnap();
    const d2 = fromSnapshot(snap);
    createEntity(d2, { id: 'e-0', name: '새' });
    createView(d2, { id: 'v-0', name: '새' });
    const s2 = toSnapshot(d2);
    expect(ids(s2.entities)).toEqual([...ids(snap.entities), 'e-0']);
    expect(ids(s2.views).filter((v) => v !== 'all')).toEqual([...ids(snap.views), 'v-0']); // createView가 기본 보기(all)를 갖춘다
    expect(canonicalize(toSnapshot(fromSnapshot(s2)))).toBe(canonicalize(s2));
    expect(ids(liveItems(fromSnapshot(s2)).entities)).toEqual(ids(s2.entities));
  });
});
