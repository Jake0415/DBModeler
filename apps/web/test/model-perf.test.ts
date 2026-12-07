// 모델 화면 300/500 엔터티 — 생성 · toFlow · 증분 갱신(docView) · transactAtomic 비용을 재서 출력한다(보고용 — 숫자 기준으로 실패시키지 않음, 03-test-plan 71행).
// 실패 조건은 결과의 올바름(개수 · 증분 = liveItems)만 본다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { entitiesMap, fromSnapshot, liveItems, transactAtomic } from '@neodb/model-doc';
import { toFlow } from '../src/pages/model/canvas/toFlow';
import { createDocView } from '../src/pages/model/docView';
import * as ed from '../src/pages/model/edits';
import { makePerfSnapshot } from './modelFixtures';

const ms = (f: () => void, n = 1) => {
  const t = performance.now();
  for (let i = 0; i < n; i++) f();
  return (performance.now() - t) / n;
};
const out: Record<string, Record<string, string>> = {};

describe.each([
  [300, 500],
  [500, 800],
])('엔터티 %i · 관계 %i', (n, rels) => {
  it(`[DG-R03][MD-50][BH-model-135] ${n}개 — 생성 · toFlow · 편집 한 건(transactAtomic) · 증분 갱신 비용 측정`, { timeout: 120000 }, () => {
    let snap!: ReturnType<typeof makePerfSnapshot>;
    const tGen = ms(() => (snap = makePerfSnapshot(n, rels)));
    let doc!: ReturnType<typeof fromSnapshot>;
    const tDoc = ms(() => (doc = fromSnapshot(snap)));
    const view = createDocView(doc);
    const items = view.get();
    expect(items.entities).toHaveLength(n);
    expect(items.relations).toHaveLength(rels);
    const tLive = ms(() => liveItems(doc), 5);
    const tFlow = ms(() => toFlow(items, { viewId: 'all', layout: 'L', selected: null, editing: new Map() }), 5);
    const id = items.entities[n >> 1]!.id;
    let k = 0;
    const tRename = ms(() => ed.renameEntity(doc, id, `이름${k++}`), 5);
    const tMove = ms(() => ed.setPositions(doc, 'all', new Map([[id, { x: 8 * k, y: 8 * k++ }]])), 5);
    const tAttr = ms(() => ed.addAttribute(doc, id, { name: `속성${k++}` }), 5);
    // 비교: 같은 쓰기를 transactAtomic만 · 일반 doc.transact로(구독 없는 사본 문서)
    const bare = fromSnapshot(snap);
    const tAtomic = ms(() => transactAtomic(bare, (w) => (entitiesMap(w).get(id) as Y.Map<unknown>).set('name', `a${k++}`)), 5);
    const tPlain = ms(() => bare.transact(() => (entitiesMap(bare).get(id) as Y.Map<unknown>).set('name', `p${k++}`)), 5);
    const after = view.get();
    expect(after).toEqual(liveItems(doc));
    expect(after.entities.find((e) => e.id === items.entities[0]!.id)).toBe(items.entities[0]);
    out[`${n}/${rels}`] = {
      '생성(스냅숏)': tGen.toFixed(1),
      'Y.Doc 적재': tDoc.toFixed(1),
      'liveItems 전체': tLive.toFixed(1),
      toFlow: tFlow.toFixed(1),
      '이름 바꾸기(transactAtomic + 증분)': tRename.toFixed(1),
      '위치 쓰기(끌기 끝)': tMove.toFixed(1),
      '속성 추가': tAttr.toFixed(1),
      'transactAtomic만': tAtomic.toFixed(1),
      '일반 transact(참고)': tPlain.toFixed(2),
    };
    view.destroy();
  });
});

it('측정 결과 출력(ms)', () => {
  console.table(out);
  expect(Object.keys(out)).toHaveLength(2);
});
