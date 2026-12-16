// @vitest-environment jsdom
// T-P5-G6F4 — 통합 배율 실측(재는 사본)과 시스템 컬럼 줄(T-P5-406 · BH-model-561) — Alt+1 제자리(BH-model-099) 회귀
// 논리 노드에는 시스템 컬럼 줄이 없다(목업 nodeHTML 624 — 물리 · 통합만). 재는 사본의 논리 사본도 같아야 논리 크기 · 배율 · 제자리 계산이 맞는다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { renderApp } from './render';
import { area, fakeCatalog, sys } from './catalogServer';
import { meOf } from './fixtures';
import { installFlowFakes, resetFlowSize, sampleSnapshot, useMemoryPort } from './modelFixtures';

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
const ERP = sys({ code: 'ERP', name: '통합ERP' });
const A1 = area({ id: 'a1', name: '인사관리', systemCode: 'ERP', version: { ver: 3, state: 'edit', baseVer: 2, rev: 1, work: null } });

function open(path: string) {
  const mp = useMemoryPort({ seed: sampleSnapshot() });
  restores.push(mp.restore);
  const f = fakeCatalog(meOf('tmod'), [ERP], [A1]);
  renderApp(path, f.responder);
  return f;
}
/** 재는 사본(.cv-measure)의 노드를 잴 때마다 — 통합 사본인지 · 시스템 컬럼 줄이 있는지 */
function recordMeasures(): Array<{ int: boolean; sysc: boolean }> {
  const seen: Array<{ int: boolean; sysc: boolean }> = [];
  const proto = HTMLElement.prototype;
  const ow = Object.getOwnPropertyDescriptor(proto, 'offsetWidth')!;
  Object.defineProperty(proto, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      if (this.classList.contains('node') && this.closest('.cv-measure')) seen.push({ int: this.classList.contains('int'), sysc: !!this.querySelector('.sysc') });
      return ow.get!.call(this) as number;
    },
  });
  restores.unshift(() => Object.defineProperty(proto, 'offsetWidth', ow));
  return seen;
}

describe('통합 배율 실측 — 시스템 컬럼 줄(T-P5-G6F4 · BH-model-099 · 561)', () => {
  it('[BH-model-099][BH-model-561] 통합으로 바꿀 때 재는 사본 — 통합 사본에는 시스템 컬럼 줄이 있고, 논리 사본에는 없다', async () => {
    const seen = recordMeasures();
    open('/model?area=a1');
    await waitFor(() => expect($('#world .react-flow__node')).toBeTruthy());
    const seg = $<HTMLButtonElement>('#lp button[data-v="A"]')!;
    await waitFor(() => expect(seg.disabled).toBe(false));
    act(() => {
      fireEvent.click(seg);
    });
    await waitFor(() => expect(seg.getAttribute('aria-pressed')).toBe('true'));
    // 화면의 통합 노드에 시스템 컬럼 줄이 보이고(세트를 읽음) — 그 줄을 넣고 잰 통합 사본이 있다
    await waitFor(() => expect(document.querySelector('#world .node .sysc')).toBeTruthy());
    await waitFor(() => expect(seen.some((s) => s.int && s.sysc)).toBe(true));
    // 논리 사본은 시스템 컬럼 줄 없이 잰다(화면의 논리 노드와 같은 크기)
    const logical = seen.filter((s) => !s.int);
    expect(logical.length).toBeGreaterThan(0);
    expect(logical.filter((s) => s.sysc)).toEqual([]);
  });
});
