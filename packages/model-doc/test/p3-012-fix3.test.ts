// T-P3-012 수정 3 — 재리뷰 2 TP3012-R2-01(높음 · 수정 2 회귀) 시험. 시험을 먼저 쓰고 RED를 확인한 뒤 고쳤다.
// 옛 스냅샷(순서 칸 없음 · 배열이 id 순 아님) 호환을 문서 단위 표시(공유 메타)로 하지 않는다 —
// 복원 때 매긴 자동 순번은 그 항목에만 붙고, 새로 만든 항목 · 명시 순번은 다음 스냅샷에 나온다. 협업 동기화 뒤에도 같다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  canonicalize, checkStructure, createEntity, createView, deleteEntity, entitiesMap, fromSnapshot, liveItems, metaMap, moveView, sortEntities,
  toSnapshot, validateUpdate, addView, viewsMap,
  type Snapshot,
} from '../src/index.js';
import { sample } from './fixtures.js';

const ids = <T extends { id: string }>(l: readonly T[]) => l.map((x) => x.id);
const META_KEYS = ['area', 'pm', 'schemaVer', 'systemCode', 'ver'];

/** 순서 칸 없는 옛 스냅샷 — 엔터티 · 보기 배열이 id 순이 아니다 */
const oldSnap = (): Snapshot => {
  const { doc } = sample();
  for (const id of ['v-c', 'v-a', 'v-b', 'all']) addView(doc, { id, name: id }); // all = createEntity가 쓰는 기본 보기(없으면 만든다)
  const snap = toSnapshot(doc);
  return { ...snap, entities: [...snap.entities].reverse(), views: [...snap.views].reverse() };
};
/** 협업 동기화 — 한쪽 문서의 모든 상태를 새 클라이언트로(저장 → 다시 불러오기와도 같다) */
const peerOf = (doc: Y.Doc): Y.Doc => { const p = new Y.Doc(); Y.applyUpdate(p, Y.encodeStateAsUpdate(doc)); return p; };
/** from의 새 갱신을 to에 보낸다(공동 편집 서버의 검사를 거쳐) */
const push = (from: Y.Doc, to: Y.Doc, sv: Uint8Array) => {
  const up = Y.encodeStateAsUpdate(from, sv);
  expect(validateUpdate(to, up)).toEqual({ ok: true, issues: [] });
  Y.applyUpdate(to, up);
};

describe('[TP3012-R2-01] 옛 스냅샷 호환 — 문서 단위 표시 없이 항목별로', () => {
  it('[R2-01] ① 복원 → 다시 직렬화 해시 그대로 · 공유 메타에 호환 표시가 없다', () => {
    const snap = oldSnap();
    const d = fromSnapshot(snap);
    expect(canonicalize(toSnapshot(d))).toBe(canonicalize(snap));
    expect([...metaMap(d).keys()].filter((k) => !META_KEYS.includes(k))).toEqual([]);
    expect(checkStructure(d)).toEqual([]);
  });

  it('[R2-01] ② 복원 뒤 새로 만든 엔터티 · 보기는 명시 순번(seq · ord)이 다음 스냅샷에 나온다', () => {
    const snap = oldSnap();
    const d = fromSnapshot(snap);
    createEntity(d, { id: 'e-0', name: '새', x: 0, y: 0 });
    createView(d, { id: 'v-0', name: '새' });
    const s2 = toSnapshot(d);
    expect(s2.entities.find((e) => e.id === 'e-0')!.seq).toBe(snap.entities.length + 1);
    expect(s2.views.find((v) => v.id === 'v-0')!.ord).toBe(snap.views.length + 1);
    // 순서는 옛 배열 순서 + 새 항목 끝 — 다시 복원해도 그대로(섞이면 자동 순번도 칸으로 낸다)
    expect(ids(s2.entities)).toEqual([...ids(snap.entities), 'e-0']);
    expect(ids(s2.views)).toEqual([...ids(snap.views), 'v-0']);
    const again = toSnapshot(fromSnapshot(s2));
    expect(canonicalize(again)).toBe(canonicalize(s2));
    expect(ids(again.entities)).toEqual(ids(s2.entities));
    expect(ids(again.views)).toEqual(ids(s2.views));
  });

  it('[R2-01] ② 보기 옮기기(명시 ord) — 옮긴 순서가 다음 스냅샷에 나오고 왕복에서 지켜진다', () => {
    const snap = oldSnap();
    const order = ids(snap.views);
    const d = fromSnapshot(snap);
    expect(moveView(d, order[order.length - 1]!, order[0]!)).toBe(true);
    const s2 = toSnapshot(d);
    const want = [order[order.length - 1]!, ...order.slice(0, -1)];
    expect(ids(s2.views)).toEqual(want);
    expect(s2.views.every((v) => typeof v.ord === 'number')).toBe(true);
    expect(ids(toSnapshot(fromSnapshot(s2)).views)).toEqual(want);
  });

  it('[R2-01] ② 새 엔터티를 지우면 옛 스냅샷 해시로 돌아온다(살아 있는 항목만 본다)', () => {
    const snap = oldSnap();
    const d = fromSnapshot(snap);
    createEntity(d, { id: 'e-0', name: '새', x: 0, y: 0 });
    deleteEntity(d, 'e-0', { by: 'u' });
    expect(canonicalize(toSnapshot(d))).toBe(canonicalize(snap));
  });

  it('[R2-01] ③ 두 클라이언트 동기화 뒤에도 ①② 그대로 — 다른 클라이언트 메타에 호환 표시가 생기지 않는다', () => {
    const snap = oldSnap();
    const a = fromSnapshot(snap);
    const b = peerOf(a);
    expect([...metaMap(b).keys()].filter((k) => !META_KEYS.includes(k))).toEqual([]);
    expect(canonicalize(toSnapshot(b))).toBe(canonicalize(snap));
    expect(ids(liveItems(b).entities)).toEqual(ids(snap.entities));
    // B에서 새 엔터티 · 보기 → A로 동기화
    const sv = Y.encodeStateVector(b);
    createEntity(b, { id: 'e-0', name: '새', x: 0, y: 0 });
    createView(b, { id: 'v-0', name: '새' });
    push(b, a, sv);
    const sa = toSnapshot(a), sb = toSnapshot(b);
    expect(canonicalize(sa)).toBe(canonicalize(sb));
    expect(sa.entities.find((e) => e.id === 'e-0')!.seq).toBe(snap.entities.length + 1);
    expect(sa.views.find((v) => v.id === 'v-0')!.ord).toBe(snap.views.length + 1);
    expect(ids(sa.entities)).toEqual([...ids(snap.entities), 'e-0']);
    expect(ids(sortEntities(a, [...sa.entities].reverse()))).toEqual(ids(sa.entities));
    // 저장 → 다시 불러오기(새 클라이언트) 뒤에도 같은 스냅샷
    const c = peerOf(a);
    expect(canonicalize(toSnapshot(c))).toBe(canonicalize(sa));
    expect([...metaMap(c).keys()].filter((k) => !META_KEYS.includes(k))).toEqual([]);
    expect(checkStructure(c)).toEqual([]);
  });

  it('[R2-01] ③ 다른 클라이언트에서 만든 새 엔터티 순번이 자동 순번과 겹치지 않는다', () => {
    const snap = oldSnap();
    const a = fromSnapshot(snap);
    const b = peerOf(a);
    createEntity(b, { id: 'e-0', name: '새', x: 0, y: 0 });
    expect(entitiesMap(b).get('e-0')!.get('seq')).toBe(snap.entities.length + 1);
    expect(viewsMap(b).size).toBe(snap.views.length);
  });
});
