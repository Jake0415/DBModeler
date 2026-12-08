// @vitest-environment jsdom
// T-P2-G6F01 — 모델 캔버스 · 관계 보강 실패 행(노드 pointer-events · 배타 관계 · 관계선 글자 · 보기 · 메모 · 범례)
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';
import type { MemoryPortOptions } from '../src/pages/model/collabPort';

beforeAll(() => installFlowFakes());
let restores: Array<() => void> = [];
afterEach(() => {
  cleanup();
  resetFlowSize();
  restores.forEach((r) => r());
  restores = [];
  localStorage.clear();
});

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1 } });

function open(path: string, who = 'tmod', port?: MemoryPortOptions) {
  const mp = useMemoryPort({ seed: sampleSnapshot(), ...port });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf(who), [ERP], [A1]);
  const view = renderApp(path, f.responder);
  return { f, view, control: mp.control };
}
const ready = () => waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());

describe('캔버스 노드 · 선이 포인터를 받는다(G6B02 137 · G6B03 162)', () => {
  it('[BH-model-137][BH-model-140][BH-model-162][BH-model-189] 엔터티 · 메모 노드 = pointer-events all, 관계선 = inactive 아님(편집 권한)', async () => {
    open('/model?area=a1');
    await ready();
    const nodes = $$('#world .react-flow__node');
    expect(nodes.length).toBeGreaterThan(0);
    for (const n of nodes) expect(n.style.pointerEvents, n.dataset.id).toBe('all');
    const edges = $$('#world .react-flow__edge');
    expect(edges.length).toBeGreaterThan(0);
    for (const e of edges) expect(e.classList.contains('inactive'), e.dataset.id).toBe(false);
  });
  it('[BH-model-137] 선택해 다시 그려도 노드가 잠깐도 숨지 않는다(누름 ~ 뗌 사이 visibility hidden이면 클릭이 빈 곳으로 감)', async () => {
    // 브라우저처럼 잰 크기를 다음 차례에 알리는 ResizeObserver(가짜는 observe에서 바로 알린다)
    const g = globalThis as unknown as { ResizeObserver: unknown };
    const sync = g.ResizeObserver;
    g.ResizeObserver = class {
      constructor(private cb: (e: unknown[]) => void) {}
      observe(el: Element) {
        setTimeout(() => this.cb([{ target: el, contentRect: { width: 1200, height: 800 } }]), 0);
      }
      unobserve() {}
      disconnect() {}
    };
    restores.push(() => (g.ResizeObserver = sync));
    open('/model?area=a1');
    await ready();
    await waitFor(() => expect($$('#world .react-flow__node').every((n) => n.style.visibility === 'visible')).toBe(true));
    const n = $('#n-e-ord')!;
    act(() => {
      fireEvent.click(n);
    });
    expect(n.classList.contains('sel')).toBe(true);
    for (const w of $$('#world .react-flow__node')) expect(w.style.visibility, w.dataset.id).toBe('visible');
  });
  it('[BH-model-137] 조회 전용 계정도 노드를 눌러 선택할 수 있다(pointer-events all)', async () => {
    open('/model?area=a1', 'taud');
    await ready();
    for (const n of $$('#world .react-flow__node')) expect(n.style.pointerEvents).toBe('all');
  });
});
