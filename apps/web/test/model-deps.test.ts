// @vitest-environment jsdom
// T-P2-406a — 모델 캔버스 의존성 확인: @neodb/model-doc(로컬 Y.Doc · 원자 연산) · @xyflow/react · elkjs가
// apps/web(jsdom)에서 불러와지고 한 번씩 돈다. 화면 동작 시험은 T-P2-406이 맡는다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { ReactFlow } from '@xyflow/react';
import ELK from 'elkjs';
import { addEntity, createDoc, liveItems, transactAtomic } from '@neodb/model-doc';

beforeAll(() => {
  // jsdom에는 ResizeObserver가 없다 — React Flow가 크기를 재려고 만든다(환경 보충, 동작 대체 아님)
  if (!('ResizeObserver' in globalThis)) {
    class RO { observe(): void {} unobserve(): void {} disconnect(): void {} }
    (globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver = RO;
  }
});
afterEach(cleanup);

describe('모델 캔버스 의존성(T-P2-406a)', () => {
  it('model-doc: 문서 만들기 · transactAtomic 한 번이 jsdom에서 돈다', () => {
    const doc = createDoc({ systemCode: 'SYS', area: 'A1', ver: 1 });
    let updates = 0;
    doc.on('update', () => { updates += 1; });
    const id = transactAtomic(doc, (work) => addEntity(work, { name: '고객' }), 'test');
    expect(updates).toBe(1);
    const ents = liveItems(doc).entities;
    expect(ents.map((e) => e.id)).toEqual([id]);
    expect(ents[0]?.name).toBe('고객');
  });

  it('@xyflow/react: ReactFlow가 노드 하나를 그린다', () => {
    const nodes = [{ id: 'n1', position: { x: 0, y: 0 }, data: { label: '고객' } }];
    const { container } = render(
      createElement('div', { style: { width: 800, height: 600 } }, createElement(ReactFlow, { nodes, edges: [] })),
    );
    expect(container.querySelector('.react-flow')).not.toBeNull();
  });

  it('elkjs: 기본 내보내기로 노드 2개 layered 배치', async () => {
    const elk = new ELK();
    const out = await elk.layout({
      id: 'root',
      layoutOptions: { 'elk.algorithm': 'layered' },
      children: [{ id: 'a', width: 100, height: 40 }, { id: 'b', width: 100, height: 40 }],
      edges: [{ id: 'e1', sources: ['a'], targets: ['b'] }],
    });
    expect(out.children).toHaveLength(2);
    const [a, b] = out.children ?? [];
    expect(typeof a?.x).toBe('number');
    expect(a?.x).not.toBe(b?.x);
  });
});
