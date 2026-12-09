// @vitest-environment jsdom
// T-P2-G6F01 — 모델 캔버스 · 관계 보강 실패 행(노드 pointer-events · 배타 관계 · 관계선 글자 · 보기 · 메모 · 범례)
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, createEvent, fireEvent, waitFor } from '@testing-library/react';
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

/* ───────── 순수 함수 ───────── */
import * as Y from 'yjs';
import { fromSnapshot, liveItems, type RelationSnap } from '@neodb/model-doc';
import { edgeFkOf, edgeFkText } from '../src/pages/model/canvas/edgeFk';
import { along, xorArc } from '../src/pages/model/canvas/RelationEdge';
import { isBad, miniLabel } from '../src/pages/model/canvas/Canvas';
import { SPREAD_MOVE_MSG, getSpread, measuredSpread, setSpread, spreadPos, tellSpreadMove, toFlow, unspreadPos, xorMates, type EntityNodeData, type RelEdgeData } from '../src/pages/model/canvas/toFlow';

/**
 * 시험 기준 배율 — 통합 배율은 화면에서 잰 값(목업 600 ~ 608줄). jsdom은 크기를 재지 못하므로 노드 크기를 정해 준다:
 * 논리 노드 240 × 160, 통합 노드 384 × 200 → 가로 (384 + 48) / (240 + 48) = 1.5 · 세로 (200 + 40) / (160 + 40) = 1.2.
 */
const SPREAD = { x: 1.5, y: 1.2 };
beforeEach(() => {
  setSpread(SPREAD, true);
  const proto = HTMLElement.prototype;
  for (const [k, plain, int] of [['offsetWidth', 240, 384], ['offsetHeight', 160, 200]] as const) {
    const was = Object.getOwnPropertyDescriptor(proto, k);
    Object.defineProperty(proto, k, {
      configurable: true,
      get(this: HTMLElement) {
        if (this.classList.contains('node')) return this.classList.contains('int') ? int : plain;
        return was?.get ? (was.get.call(this) as number) : 0;
      },
    });
    restores.push(() => {
      if (was) Object.defineProperty(proto, k, was);
    });
  }
});
import { XOR_BAD, XOR_HINT, XOR_NEXT, XOR_OFF, canXor, groupXor, ungroupXor } from '../src/pages/model/relations/relEdits';

const rel = (o: Partial<RelationSnap>): RelationSnap => ({ id: 'r', from: 'p', to: 'c', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...o });
const toasts = () => [...document.querySelectorAll('#toasts .toast .tx')].map((t) => t.textContent);
/** 배타로 묶을 수 있는 본보기 — 고객 → 주문 · 고객 → 상품(같은 부모) + 주문 → 상품(다른 부모) */
const xorSeed = (xg?: string) =>
  sampleSnapshot({
    relations: [
      { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', name: '주문하다', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [{ child: 'a-ocno', parent: 'a-cno' }], ...(xg ? { xg } : {}) },
      { id: 'r-cp', from: 'e-cust', to: 'e-prod', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...(xg ? { xg } : {}) },
      { id: 'r-op', from: 'e-ord', to: 'e-prod', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] },
    ],
    views: [{ id: 'all', name: '전체', imp: null, pos: [{ entity: 'e-cust', x: 40, y: 40 }, { entity: 'e-ord', x: 400, y: 40 }, { entity: 'e-prod', x: 400, y: 320 }] }],
  });

describe('통합 보기 관계선 FK 글자(BH-model-188)', () => {
  it('[BH-model-188] 판정 — 제외 사유 > 누락 이유 > 제약 이름, M:N은 없음', () => {
    expect(edgeFkOf(rel({ kind: 'mn' }), null, 'FK_X')).toBeNull();
    const ex = edgeFkOf(rel({ noFk: '이력 테이블' }), '부모 PK 없음', 'FK_X')!;
    expect([ex.st, ex.why, edgeFkText(ex)]).toEqual(['ex', '이력 테이블', 'FK 제외']);
    const miss = edgeFkOf(rel({}), '고객 PK 없음', null)!;
    expect([miss.st, miss.why, edgeFkText(miss)]).toEqual(['miss', '고객 PK 없음', 'FK 누락']);
    const ok = edgeFkOf(rel({}), null, 'FK_ORD_CUST')!;
    expect([ok.st, edgeFkText(ok)]).toEqual(['ok', 'FK_ORD_CUST']);
    expect(edgeFkOf(rel({}), null, null)!.st).toBe('miss');
  });
  it('[BH-model-188] 통합 보기에서만 선마다 FK 글자(.relfk) — 논리 보기에는 없음', async () => {
    open('/model?area=a1');
    await ready();
    expect($('#world g[data-rel="r-co"] text.relfk')).toBeNull();
    const seg = $<HTMLButtonElement>('#lp button[data-v="A"]')!;
    await waitFor(() => expect(seg.disabled).toBe(false));
    act(() => {
      fireEvent.click(seg);
    });
    await waitFor(() => expect($('#world g[data-rel="r-co"] text.relfk')).toBeTruthy());
    const t = $('#world g[data-rel="r-co"] text.relfk')!;
    // 본보기 관계는 FK가 성립 — 제약 이름(누락 · 제외 글자가 아님)
    expect(t.textContent).not.toMatch(/FK 누락|FK 제외/);
    expect(t.classList.contains('miss')).toBe(false);
  });
});

describe('배타 관계(BH-model-092 · 187 · 208 ~ 210 · 313)', () => {
  it('[BH-model-209][BH-model-210] 묶을 수 있나 — 같은 부모 · 서로 다른 관계 · 재귀 아님', () => {
    const a = rel({ id: 'a', from: 'p', to: 'c1' }), b = rel({ id: 'b', from: 'p', to: 'c2' });
    expect(canXor(a, b)).toBe(true);
    expect(canXor(a, a)).toBe(false);
    expect(canXor(a, rel({ id: 'x', from: 'q', to: 'c2' }))).toBe(false);
    expect(canXor(a, rel({ id: 'x', from: 'p', to: 'p' }))).toBe(false);
    expect(canXor(a, undefined)).toBe(false);
  });
  it('[BH-model-209][BH-model-313] 묶기 = 두 관계에 같은 xg(갱신 한 번) · 해제 = 묶음 전체에서 xg 빠짐', () => {
    const doc = fromSnapshot(xorSeed());
    let updates = 0;
    doc.on('update', () => updates++);
    const g = groupXor(doc, 'r-co', 'r-cp');
    expect(updates).toBe(1);
    const by = (id: string) => liveItems(doc).relations.find((r) => r.id === id)!;
    expect([by('r-co').xg, by('r-cp').xg, by('r-op').xg]).toEqual([g, g, undefined]);
    expect(ungroupXor(doc, liveItems(doc), g)).toBe(2);
    expect([by('r-co').xg, by('r-cp').xg]).toEqual([undefined, undefined]);
    expect(ungroupXor(doc, liveItems(doc), g)).toBe(0);
    expect(doc instanceof Y.Doc).toBe(true);
  });
  it('[BH-model-187] 배타 묶음의 짝 · 호 — 묶음마다 한 선에만 짝, 호는 부모 가운데에서 바깥으로', () => {
    const m = xorMates([rel({ id: 'a', to: 'c1', xg: 'g1' }), rel({ id: 'b', to: 'c2', xg: 'g1' }), rel({ id: 'c', to: 'c3' }), rel({ id: 'd', to: 'c4', xg: 'g2' })]);
    expect([...m]).toEqual([['a', { id: 'b', to: 'c2' }]]);
    const parent = { x: 0, y: 0, w: 100, h: 100 };
    const p1 = along(parent, { x: 300, y: 0, w: 100, h: 100 }), p2 = along(parent, { x: 0, y: 300, w: 100, h: 100 });
    expect(p1).toEqual({ x: 122, y: 50 });
    expect(p2).toEqual({ x: 50, y: 122 });
    expect(along(parent, null)).toEqual({ x: 122, y: 30 });
    const arc = xorArc(parent, p1, p2);
    expect(arc.d.startsWith('M122,50 Q')).toBe(true);
    // 꼭짓점이 두 점의 가운데(86, 86)보다 부모 가운데(50, 50)에서 멀다
    expect(arc.lx - 4).toBeGreaterThan(86);
    expect(arc.ly - 4).toBeGreaterThan(86);
  });
  it('[BH-model-187] 배타로 묶은 두 관계 — 캔버스에 보라색 호와 ‘배타’ 글자 하나', async () => {
    open('/model?area=a1', 'tmod', { seed: xorSeed('x1') });
    await ready();
    await waitFor(() => expect($$('#world g.xor').length).toBe(1));
    const g = $('#world g.xor')!;
    expect(g.querySelector('path')!.getAttribute('stroke')).toBe('var(--violet)');
    expect(g.querySelector('text')!.textContent).toBe('배타');
  });
  it('[BH-model-092][BH-model-208][BH-model-209][BH-model-210] 메뉴 ‘배타 관계 묶기’ → 안내 · 첫 선 고름 표시 · 다른 부모면 다시 고르기 · 같은 부모면 묶고 토스트', async () => {
    open('/model?area=a1', 'tmod', { seed: xorSeed() });
    await ready();
    act(() => {
      fireEvent.click($('#relbtn')!);
    });
    const item = $('#relmenu [data-rt="xor"]')!;
    expect(item.textContent).toContain('배타 관계 묶기');
    act(() => {
      fireEvent.click(item);
    });
    expect($('#relmenu')).toBeNull();
    expect($('#hint')!.textContent).toBe(XOR_HINT);
    expect($('#relbtn')!.getAttribute('aria-pressed')).toBe('true');
    const hit = (id: string) => $(`#world g[data-rel="${id}"] path.hit`)!;
    // 208 — 첫 선
    act(() => {
      fireEvent.click(hit('r-co'));
    });
    expect(hit('r-co').classList.contains('pick')).toBe(true);
    expect($('#hint')!.textContent).toBe(XOR_NEXT);
    expect($('#rp-title')?.textContent ?? '').not.toContain('주문하다');
    // 210 — 부모가 다른 선: 묶지 않고 다시 고르기
    act(() => {
      fireEvent.click(hit('r-op'));
    });
    expect(toasts()).toContain(XOR_BAD);
    expect($$('#world path.hit.pick').length).toBe(0);
    expect($('#hint')!.textContent).toBe(XOR_HINT);
    expect($$('#world g.xor').length).toBe(0);
    // 209 — 같은 부모의 두 선
    act(() => {
      fireEvent.click(hit('r-co'));
    });
    act(() => {
      fireEvent.click(hit('r-cp'));
    });
    await waitFor(() => expect(toasts()).toContain('‘고객’에서 나가는 관계 2개를 배타 관계로 묶었습니다 — 한 행은 둘 중 하나와만 관계를 가집니다'));
    await waitFor(() => expect($$('#world g.xor').length).toBe(1));
    expect($('#relbtn')!.getAttribute('aria-pressed')).toBe('false');
  });
  it('[BH-model-313] 관계 패널 [배타 해제] → 묶음이 풀리고 토스트 · 버튼 사라짐, 조회 전용이면 누를 수 없음', async () => {
    open('/model?area=a1', 'tmod', { seed: xorSeed('x1') });
    await ready();
    act(() => {
      fireEvent.click($('#world g[data-rel="r-co"] path.hit')!);
    });
    await waitFor(() => expect($('#xor-off')).toBeTruthy());
    expect($('#rel-xor')!.textContent).toContain('배타 관계 묶음 — 한 행은 둘 중 하나와만 관계를 가집니다');
    act(() => {
      fireEvent.click($('#xor-off')!);
    });
    await waitFor(() => expect(toasts()).toContain(XOR_OFF));
    await waitFor(() => expect($('#xor-off')).toBeNull());
    expect($$('#world g.xor').length).toBe(0);
  });
  it('[BH-model-313] 조회 전용 계정 — [배타 해제]는 비활성', async () => {
    open('/model?area=a1', 'taud', { seed: xorSeed('x1') });
    await ready();
    act(() => {
      fireEvent.click($('#world g[data-rel="r-co"] path.hit')!);
    });
    await waitFor(() => expect($('#xor-off')).toBeTruthy());
    expect($<HTMLButtonElement>('#xor-off')!.disabled).toBe(true);
  });
});

describe('통합 배치 · 메모 · 범례 · 미니맵', () => {
  it('[BH-model-102] 통합 = 논리 배치를 가로 · 세로로 펼침, 저장은 논리 자리(8px 격자)', () => {
    expect(spreadPos({ x: 400, y: 40 }, 'L')).toEqual({ x: 400, y: 40 });
    expect(spreadPos({ x: 400, y: 40 }, 'P')).toEqual({ x: 400, y: 40 });
    expect(spreadPos({ x: 400, y: 40 }, 'A')).toEqual({ x: Math.round(400 * SPREAD.x), y: Math.round(40 * SPREAD.y) });
    expect(unspreadPos(spreadPos({ x: 400, y: 40 }, 'A'), 'A')).toEqual({ x: 400, y: 40 });
    expect(unspreadPos({ x: 401, y: 41 }, 'L')).toEqual({ x: 401, y: 41 });
    const items = liveItems(fromSnapshot(sampleSnapshot()));
    const o = { viewId: 'all', selected: null, editing: new Map() };
    const posOf = (layout: 'L' | 'A', id: string) => toFlow(items, { ...o, layout }).nodes.find((n) => n.id === id)!.position;
    expect(posOf('A', 'e-ord').x - posOf('A', 'e-cust').x).toBeGreaterThan(posOf('L', 'e-ord').x - posOf('L', 'e-cust').x);
    expect(posOf('A', 'memo:m-1').y).toBeGreaterThan(posOf('L', 'memo:m-1').y);
    const edge = toFlow(items, { ...o, layout: 'A' }).edges[0]!.data as RelEdgeData;
    expect([edge.layout, edge.mate]).toEqual(['A', null]);
  });
  it('[BH-model-141] 통합에서 처음 옮김 안내 — 사용자당 한 번', () => {
    const told: string[] = [];
    expect(tellSpreadMove('u1', (t) => told.push(t))).toBe(true);
    expect(tellSpreadMove('u1', (t) => told.push(t))).toBe(false);
    expect(tellSpreadMove('u2', (t) => told.push(t))).toBe(true);
    expect(told).toEqual([SPREAD_MOVE_MSG, SPREAD_MOVE_MSG]);
    expect(SPREAD_MOVE_MSG).toBe('통합에서 옮긴 위치는 논리 배치에도 반영됩니다 · 물리 배치는 그대로입니다');
  });
  it('[BH-model-215] 통합 보기의 논리 메모 = ‘논리’ 태그, 논리 보기에는 태그 없음', async () => {
    open('/model?area=a1');
    await ready();
    expect($('#m-m-1 .mh .mtag')).toBeNull();
    const seg = $<HTMLButtonElement>('#lp button[data-v="A"]')!;
    await waitFor(() => expect(seg.disabled).toBe(false));
    act(() => {
      fireEvent.click(seg);
    });
    await waitFor(() => expect($('#m-m-1 .mh .mtag')?.textContent).toBe('논리'));
  });
  it('[BH-model-233] 범례 — 1줄 상태 점 다섯 · 미니맵 색 둘, 2줄 관계 끝 4종 + 식별 · 비식별 그림 · PK · (FK), 3줄 재귀 · 배타 / 통합에서는 통합 줄', async () => {
    open('/model?area=a1');
    await ready();
    act(() => {
      fireEvent.click($('#lg-open')!);
    });
    const rows = $$('#cv-legend .lg-row');
    expect(rows.length).toBe(3);
    for (const st of ['ok', 'comb', 'unreg', 'ex', 'na']) expect(rows[0]!.querySelectorAll(`.dot-i.s-${st}`).length, st).toBe(1);
    for (const lab of ['표준', '조합 가능', '미등록 단어', '예외', '비대상', '미준수 있음', '함께 편집 중']) expect(rows[0]!.textContent).toContain(lab);
    expect(rows[0]!.querySelectorAll('.lg-sw').length).toBe(2);
    expect(rows[1]!.querySelectorAll('svg').length).toBe(6);
    for (const lab of ['정확히 1', '0~1', '1 이상', '0 이상', '식별', '비식별', '키 구역', '(FK)']) expect(rows[1]!.textContent).toContain(lab);
    const dashes = [...rows[1]!.querySelectorAll('svg path')].map((x) => x.getAttribute('stroke-dasharray'));
    expect(dashes.slice(4)).toEqual([null, '4 3']);
    expect(rows[1]!.querySelector('.mono')!.textContent).toBe('PK');
    expect(rows[2]!.textContent).toContain('재귀');
    expect(rows[2]!.textContent).toContain('배타');
    const seg = $<HTMLButtonElement>('#lp button[data-v="A"]')!;
    await waitFor(() => expect(seg.disabled).toBe(false));
    act(() => {
      fireEvent.click(seg);
    });
    await waitFor(() => expect($('#cv-legend #lg-int')?.textContent).toContain('통합 한 줄 = 논리명 │ 물리명 │ 타입'));
  });
  it('[BH-model-235] 미니맵 읽기 이름 · 툴팁 — ‘엔터티 n개 중 미준수 있음 n개(호박색) · 테두리 = 지금 보이는 범위’, 미준수 = 조합 가능 · 미등록 속성', async () => {
    expect(miniLabel(7, 1, null)).toBe('미니맵 — 엔터티 7개 중 미준수 있음 1개(호박색) · 테두리 = 지금 보이는 범위');
    expect(miniLabel(2, 0, '고객')).toBe('미니맵 — 엔터티 2개 중 미준수 있음 0개(호박색) · 고객 함께 편집 중 · 테두리 = 지금 보이는 범위');
    const d = (s?: 'ok' | 'comb' | 'unreg') => ({ entity: { attrs: [{ s }] } }) as unknown as EntityNodeData;
    expect([isBad(d('ok')), isBad(d('comb')), isBad(d('unreg')), isBad(d())]).toEqual([false, true, true, false]);
    open('/model?area=a1');
    await ready();
    await waitFor(() => expect($('#cv-mini')?.getAttribute('title')).toBe('미니맵 — 엔터티 3개 중 미준수 있음 0개(호박색) · 테두리 = 지금 보이는 범위'));
  });
  it('[BH-model-116] 빈 보기 안내 — ‘다른 업무 영역의 엔터티를 끌어 놓으면 참조로 가져옵니다’', async () => {
    const s = sampleSnapshot();
    open('/model?area=a1&view=v-empty', 'tmod', { seed: { ...s, views: [...s.views, { id: 'v-empty', name: '빈보기', imp: null, pos: [] }] } });
    await waitFor(() => expect($('#vempty')).toBeTruthy());
    expect($('#vempty')!.textContent).toContain('‘빈보기’ 보기가 비어 있습니다');
    expect($('#vempty')!.textContent).toContain('왼쪽 트리에서 엔터티를 이 캔버스로 끌어 놓으면 배치됩니다.');
    expect($('#vempty .caption')!.textContent).toBe('다른 업무 영역의 엔터티를 끌어 놓으면 참조로 가져옵니다');
  });
});

import { previewPath } from '../src/pages/model/relations/RelPreview';

describe('관계 미리보기 점선 · 새 메모 포커스 · 참조 엔터티 이름', () => {
  it('[BH-model-191] 미리보기 점선 경로 = 부모 상자 가운데 → 포인터(캔버스 안 좌표)', () => {
    expect(previewPath({ left: 110, top: 220, width: 200, height: 100 }, { left: 10, top: 20 }, { x: 510, y: 420 })).toBe('M200,250 L500,400');
  });
  it('[BH-model-191] 관계 도구로 부모 클릭 → 포인터를 따라가는 점선(#preview), Esc = 사라짐', async () => {
    open('/model?area=a1');
    await ready();
    act(() => {
      fireEvent.click($('#relbtn')!);
    });
    act(() => {
      fireEvent.click($('#relmenu [data-rt="nonid"]')!);
    });
    expect($('#preview')).toBeNull();
    act(() => {
      fireEvent.click($('#n-e-cust')!);
    });
    expect($('#hint')!.textContent).toBe('자식 엔터티를 클릭하세요 · 같은 엔터티를 누르면 재귀 관계 · Esc 취소');
    act(() => {
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 300, clientY: 200 }));
    });
    const pv = $('#preview')!;
    expect(pv.getAttribute('stroke-dasharray')).toBe('4 3');
    expect(pv.getAttribute('d')).toMatch(/ L300,200$/);
    expect(pv.closest('g[data-rel]')).toBeNull();
    act(() => {
      fireEvent.keyDown($('#cv')!, { key: 'Escape' });
    });
    await waitFor(() => expect($('#preview')).toBeNull());
  });
  it('[BH-model-211] 메모 도구로 빈 곳 클릭 → 새 메모 본문에 포커스(노드가 보인 뒤에도)', async () => {
    open('/model?area=a1');
    await ready();
    const n0 = $$('#world .memo').length;
    act(() => {
      fireEvent.keyDown($('#cv')!, { key: 'm' });
    });
    act(() => {
      fireEvent.click($('#world .react-flow__pane')!, { clientX: 700, clientY: 500 });
    });
    await waitFor(() => expect($$('#world .memo').length).toBe(n0 + 1));
    const ta = $$('#world .memo textarea').find((t) => !(t as HTMLTextAreaElement).value)!;
    await waitFor(() => expect(document.activeElement).toBe(ta));
  });
  it('[BH-model-157] 참조 엔터티 제목 두 번 클릭 → 이름 칸이 열리지 않고 ‘…은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다’', async () => {
    const s = sampleSnapshot();
    open('/model?area=a1', 'tmod', { seed: { ...s, entities: s.entities.map((e) => (e.id === 'e-prod' ? { ...e, ref: { area: 'common', id: 'x-prod' } } : e)) } });
    await ready();
    act(() => {
      fireEvent.doubleClick($('#n-e-prod .nh')!);
    });
    expect($('#n-e-prod .ren-in')).toBeNull();
    expect(toasts()).toContain('‘상품’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다');
    // 참조가 아닌 엔터티는 머리 어디를 두 번 눌러도 이름 칸
    act(() => {
      fireEvent.doubleClick($('#n-e-cust .nh')!);
    });
    expect($('#n-e-cust .ren-in')).toBeTruthy();
  });
});

import { pinCut } from '../src/pages/model/canvas/Canvas';

describe('아래 조작부 고정 · 조회 전용 FK 짝', () => {
  it('[BH-model-238] 캔버스가 창 밖으로 나간 만큼 조작부를 올림 · 당김(위쪽 160 · 왼쪽 220px은 남김), 창 안이면 0', () => {
    expect(pinCut({ bottom: 900, right: 1900, width: 1500, height: 800 }, 560, 1920)).toEqual({ cut: 340, cutr: 0 });
    expect(pinCut({ bottom: 500, right: 2100, width: 1500, height: 400 }, 560, 1920)).toEqual({ cut: 0, cutr: 180 });
    expect(pinCut({ bottom: 2000, right: 4000, width: 1500, height: 800 }, 560, 1920)).toEqual({ cut: 640, cutr: 1280 });
  });
  it('[BH-model-238] 캔버스(#cv)에 --cv-cut · --cv-cutr를 넣는다', async () => {
    open('/model?area=a1');
    await ready();
    await waitFor(() => expect($('#cv')!.style.getPropertyValue('--cv-cut')).toMatch(/^[0-9]+px$/));
    expect($('#cv')!.style.getPropertyValue('--cv-cutr')).toMatch(/^[0-9]+px$/);
  });
  it('[BH-model-301] 조회 전용 — 관계 패널 FK 짝 목록이 비활성 select', async () => {
    open('/model?area=a1', 'taud');
    await ready();
    act(() => {
      fireEvent.click($('#world g[data-rel="r-co"] path.hit')!);
    });
    await waitFor(() => expect($('#rel-pairs select')).toBeTruthy());
    expect($<HTMLSelectElement>('#rel-pairs select')!.disabled).toBe(true);
    expect($<HTMLSelectElement>('#rel-pairs select')!.value).toBe('a-ocno');
  });
});

/* ───────── 수정 1(리뷰 TPG6F01-01 ~ 04) ───────── */
import { ENT_MIME } from '../src/shell/ModelObjTree';
import { emptySnapshot } from './modelFixtures';
import { keepCenter, xorGroups } from '../src/pages/model/canvas/toFlow';

const vpOf = () => {
  const s = $('#world .react-flow__viewport')!.style.transform;
  const m = /translate\(([-0-9.e]+)px(?:,\s*([-0-9.e]+)px)?\)\s*scale\(([-0-9.e]+)\)/.exec(s);
  if (!m) throw new Error(`화면 변환을 읽지 못함: ${s}`);
  return { x: Number(m[1]), y: Number(m[2] ?? 0), zoom: Number(m[3]) };
};
const nodeAt = (id: string) => {
  const s = $(`#world .react-flow__node[data-id="${id}"]`)!.style.transform;
  const m = /translate\(([-0-9.e]+)px(?:,\s*([-0-9.e]+)px)?\)/.exec(s);
  if (!m) throw new Error(`노드 변환을 읽지 못함: ${s}`);
  return { x: Number(m[1]), y: Number(m[2] ?? 0) };
};
const toA = async () => {
  const seg = $<HTMLButtonElement>('#lp button[data-v="A"]')!;
  await waitFor(() => expect(seg.disabled).toBe(false));
  act(() => {
    fireEvent.click(seg);
  });
  await waitFor(() => expect(seg.getAttribute('aria-pressed')).toBe('true'));
};

describe('수정 1 — 배타 묶음 정리 · 통합 좌표 · 첫 엔터티 자리 · 화면 중앙', () => {
  it('[TPG6F01-01][BH-model-209] 이미 묶인 관계를 다른 짝과 다시 묶으면 옛 짝의 xg도 지운다(홀로 남지 않음)', () => {
    const s = xorSeed('x1');
    const doc = fromSnapshot({ ...s, relations: [...s.relations, { id: 'r-cq', from: 'e-cust', to: 'e-ord', kind: 'nonid', name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [] }] });
    let updates = 0;
    doc.on('update', () => updates++);
    const g = groupXor(doc, 'r-co', 'r-cq');
    expect(updates).toBe(1);
    const by = (id: string) => liveItems(doc).relations.find((r) => r.id === id)!;
    expect([by('r-co').xg, by('r-cq').xg, by('r-cp').xg]).toEqual([g, g, undefined]);
  });
  it('[TPG6F01-01][BH-model-187] 배타 = 같은 xg를 가진 관계가 둘 이상일 때만 — 홀로 남은 xg는 묶음이 아니다', () => {
    expect([...xorGroups([rel({ id: 'a', xg: 'g1' }), rel({ id: 'b', xg: 'g1' }), rel({ id: 'c', xg: 'g2' }), rel({ id: 'd' })])]).toEqual(['g1']);
    expect(xorMates([rel({ id: 'c', xg: 'g2' })]).size).toBe(0);
  });
  it('[TPG6F01-01][BH-model-313] 홀로 남은 xg(공동 편집 병합) — 호도 패널의 [배타 해제]도 없다', async () => {
    const s = xorSeed();
    open('/model?area=a1', 'tmod', { seed: { ...s, relations: s.relations.map((r) => (r.id === 'r-co' ? { ...r, xg: 'lone' } : r)) } });
    await ready();
    act(() => {
      fireEvent.click($('#world g[data-rel="r-co"] path.hit')!);
    });
    await waitFor(() => expect($('#rel-name')).toBeTruthy());
    expect($('#xor-off')).toBeNull();
    expect($('#rel-xor')).toBeNull();
    expect($$('#world g.xor').length).toBe(0);
  });
  it('[TPG6F01-02][BH-model-393] 통합의 사용자 보기에 트리 엔터티를 놓으면 놓은 자리에 그려진다(논리 좌표로 저장 — 두 번 펼치지 않음)', async () => {
    const s = sampleSnapshot();
    open('/model?area=a1&view=v1', 'tmod', { seed: { ...s, views: [...s.views, { id: 'v1', name: '주문 보기', imp: null, pos: [{ entity: 'e-ord', x: 40, y: 40 }] }] } });
    await ready();
    await toA();
    const v = vpOf();
    const want = { x: (400 - v.x) / v.zoom, y: (240 - v.y) / v.zoom };
    // jsdom의 drop 이벤트는 좌표를 받지 않는다 — 이벤트에 직접 넣는다
    const ev = createEvent.drop($('#cv')!, { dataTransfer: { types: [ENT_MIME], getData: (k: string) => (k === ENT_MIME ? JSON.stringify({ area: 'a1', id: 'e-cust' }) : ''), setData: () => {}, effectAllowed: 'all' } });
    Object.defineProperty(ev, 'clientX', { value: 400 });
    Object.defineProperty(ev, 'clientY', { value: 240 });
    act(() => {
      fireEvent($('#cv')!, ev);
    });
    await waitFor(() => expect($('#world .react-flow__node[data-id="e-cust"]')?.style.transform).toMatch(/translate/));
    const at = nodeAt('e-cust');
    // 8px 격자 × 배율(1.5 · 1.2) 안에서 같은 자리
    expect(Math.abs(at.x - want.x)).toBeLessThanOrEqual(8);
    expect(Math.abs(at.y - want.y)).toBeLessThanOrEqual(8);
  });
  it('[TPG6F01-03] 빈 캔버스에서 처음 놓는 엔터티 — 이름 입력 중인 임시 노드로 화면이 다시 맞춰지지 않는다(놓은 자리 그대로)', async () => {
    open('/model?area=a1', 'tmod', { seed: emptySnapshot() });
    await waitFor(() => expect($('#world .react-flow__viewport')?.style.transform).toMatch(/translate/));
    const before = vpOf();
    act(() => {
      fireEvent.keyDown($('#cv')!, { key: 'e' });
    });
    act(() => {
      fireEvent.click($('#world .react-flow__pane')!, { clientX: 640, clientY: 480 });
    });
    await waitFor(() => expect($('#world .ren-in')).toBeTruthy());
    await waitFor(() => expect($('#world .react-flow__node[data-id="__new"]')?.style.transform).toMatch(/translate/));
    expect(vpOf()).toEqual(before);
    const at = nodeAt('__new');
    expect(Math.abs(at.x - (640 - before.x))).toBeLessThanOrEqual(4);
    expect(Math.abs(at.y - (480 - before.y))).toBeLessThanOrEqual(4);
  });
  it('[TPG6F01-04][BH-model-099] 선택 없이 논리 ↔ 통합 — 화면 중앙이 가리키던 논리 자리가 전환 뒤에도 중앙(순수 계산)', () => {
    const area = { w: 1200, h: 800 };
    const a = keepCenter({ x: 0, y: 0, zoom: 1 }, area, 'L', 'A')!;
    expect(a).toEqual({ zoom: 1, x: 600 - 600 * SPREAD.x, y: 400 - 400 * SPREAD.y });
    // 되돌아오면 처음 화면
    expect(keepCenter(a, area, 'A', 'L')).toEqual({ zoom: 1, x: 0, y: 0 });
    // 확대 · 이동이 있어도 중앙의 논리 자리는 같다
    const v0 = { x: -120, y: 50, zoom: 2 };
    const v1 = keepCenter(v0, area, 'L', 'A')!;
    expect(((600 - v1.x) / v1.zoom) / SPREAD.x).toBeCloseTo((600 - v0.x) / v0.zoom);
    expect(((400 - v1.y) / v1.zoom) / SPREAD.y).toBeCloseTo((400 - v0.y) / v0.zoom);
    // 물리 배치는 좌표가 따로라 맞추지 않는다
    expect(keepCenter(v0, area, 'L', 'P')).toBeNull();
    expect(keepCenter(v0, area, 'P', 'A')).toBeNull();
    expect(keepCenter(v0, area, 'L', 'L')).toBeNull();
  });
  it('[TPG6F01-04][BH-model-099] 선택 없이 통합으로 바꾸면 화면이 그만큼 옮겨진다(엔터티가 화면 안 같은 곳)', async () => {
    open('/model?area=a1');
    await ready();
    const v0 = vpOf();
    const n0 = nodeAt('e-ord');
    await toA();
    await waitFor(() => expect(vpOf()).not.toEqual(v0));
    const v1 = vpOf(), n1 = nodeAt('e-ord');
    // 화면 중앙에서 본 엔터티의 가로 거리가 배율만큼만 늘어난다(화면 중앙의 논리 자리 유지)
    const cx = (x: number, v: { x: number; zoom: number }) => x * v.zoom + v.x;
    // 목업 2195줄 그대로 — 다이어그램 시작(40, 40)이 화면 안에 보여도 기준은 화면 중앙(시작 끝을 붙잡지 않는다 — TPG6F01-R1-01)
    const c0 = keepCenter(v0, { w: 1200, h: 744 }, 'L', 'A')!;
    expect(v1.x).toBeCloseTo(c0.x, 0);
    expect(v1.y).toBeCloseTo(c0.y, 0);
    // 화면 중앙(600)에서 본 엔터티의 가로 거리가 정확히 배율만큼
    expect(cx(n1.x, v1) - 600).toBeCloseTo((cx(n0.x, v0) - 600) * SPREAD.x, 0);
    expect(cx(nodeAt('e-cust').x, v1) - 600).toBeCloseTo((40 * v0.zoom + v0.x - 600) * SPREAD.x, 0);
  });
});

/* ───────── 수정 2(재리뷰 TPG6F01-R1-01 · R1-02) ───────── */
describe('수정 2 — 실측 배율 · 화면 중앙 왕복 · 셋 이상 배타 묶음', () => {
  it('[TPG6F01-R1-01][BH-model-102] 통합 배율 = 잰 값(목업 607줄): 가로 (통합 최대 폭 + 48) / (논리 최대 폭 + 48) — 1 ~ 2.4, 세로 (높이 + 40) / (높이 + 40) — 1 ~ 1.8', () => {
    expect(measuredSpread(384, 220, 240, 220)).toEqual({ x: 1.5, y: 1 });
    expect(measuredSpread(240, 220, 240, 220)).toEqual({ x: 1, y: 1 });
    // 좁아져도 1 아래로 내려가지 않고, 위는 2.4 · 1.8에서 막힌다
    expect(measuredSpread(100, 100, 240, 220)).toEqual({ x: 1, y: 1 });
    expect(measuredSpread(2000, 2000, 240, 220)).toEqual({ x: 2.4, y: 1.8 });
  });
  it('[TPG6F01-R1-01] 배율 저장 — 0.04 이하로 흔들리는 값은 버린다(목업 608줄 — 다시 그리며 위치가 떨리지 않게)', () => {
    expect(setSpread({ x: 1.5, y: 1.2 }, true)).toBe(false);
    expect(setSpread({ x: 1.53, y: 1.17 })).toBe(false);
    expect(getSpread()).toEqual({ x: 1.5, y: 1.2 });
    expect(setSpread({ x: 1.6, y: 1.2 })).toBe(true);
    expect(getSpread()).toEqual({ x: 1.6, y: 1.2 });
    expect(spreadPos({ x: 100, y: 100 }, 'A')).toEqual({ x: 160, y: 120 });
    expect(unspreadPos({ x: 160, y: 120 }, 'A')).toEqual({ x: 104, y: 104 });
  });
  it('[TPG6F01-R1-01][BH-model-099] 선택 없이 전환 — 화면 중앙의 논리 좌표가 그대로 · 왕복 뒤 처음 화면(1px 안) · 재리뷰 경계 예(폭 1200 · 배율 1 · 왼쪽 끝 41 · pan −41.25)', () => {
    const area = { w: 1200, h: 800 };
    const center = (v: { x: number; y: number; zoom: number }, k: { x: number; y: number }) => ({ x: (600 - v.x) / v.zoom / k.x, y: (400 - v.y) / v.zoom / k.y });
    const one = { x: 1, y: 1 };
    for (const s of [{ x: 1.5, y: 1.2 }, { x: 1.37, y: 1 }, { x: 2.4, y: 1.8 }, one]) {
      setSpread(s, true);
      for (const v0 of [{ x: -41.25, y: 13.5, zoom: 1 }, { x: -16, y: -16, zoom: 1 }, { x: 333.3, y: -720.9, zoom: 0.35 }, { x: -1234.5, y: 99.9, zoom: 2 }]) {
        const v1 = keepCenter(v0, area, 'L', 'A')!;
        // ① 화면 중앙의 논리 좌표가 그대로
        expect(center(v1, s).x).toBeCloseTo(center(v0, one).x, 6);
        expect(center(v1, s).y).toBeCloseTo(center(v0, one).y, 6);
        // ② 왕복 뒤 pan이 처음 값
        const v2 = keepCenter(v1, area, 'A', 'L')!;
        expect(Math.abs(v2.x - v0.x)).toBeLessThan(1);
        expect(Math.abs(v2.y - v0.y)).toBeLessThan(1);
        expect(v2.zoom).toBe(v0.zoom);
      }
    }
    // ③ 재리뷰 경계 예 — 배율 1이면 화면이 움직이지 않고, 왕복해도 −41.25 그대로(158.72로 튀지 않음)
    setSpread(one, true);
    const b0 = { x: -41.25, y: 0, zoom: 1 };
    const b1 = keepCenter(b0, area, 'L', 'A')!;
    expect(b1.x).toBeCloseTo(-41.25, 6);
    expect(keepCenter(b1, area, 'A', 'L')!.x).toBeCloseTo(-41.25, 6);
    // 왼쪽 끝이 화면에 보이는 첫 화면에서도 기준은 화면 중앙 — 배율 1.5면 시작 끝(40)은 왼쪽으로 밀린다(목업과 같은 계산)
    setSpread({ x: 1.5, y: 1 }, true);
    const h1 = keepCenter({ x: 0, y: 0, zoom: 1 }, area, 'L', 'A')!;
    expect(40 * 1.5 + h1.x).toBe(600 - (600 - 40) * 1.5);
  });
  it('[TPG6F01-R1-01][BH-model-102] 화면에서 잰 노드 크기로 배율을 정하고(논리 240 × 160 → 통합 384 × 200 = 1.5 · 1.2) 그 배율로 펼치고 화면 중앙을 맞춘다 · 왕복 = 처음 화면', async () => {
    // 재기 전 배율은 1 — 잰 값이 들어오는지 본다
    setSpread({ x: 1, y: 1 }, true);
    open('/model?area=a1');
    await ready();
    const v0 = vpOf();
    expect(nodeAt('e-ord')).toEqual({ x: 400, y: 40 });
    await toA();
    await waitFor(() => expect(getSpread()).toEqual({ x: 1.5, y: 1.2 }));
    await waitFor(() => expect(nodeAt('e-ord')).toEqual({ x: 600, y: 48 }));
    const want = keepCenter(v0, { w: 1200, h: 744 }, 'L', 'A', { x: 1.5, y: 1.2 })!;
    await waitFor(() => expect(vpOf().x).toBeCloseTo(want.x, 0));
    expect(vpOf().y).toBeCloseTo(want.y, 0);
    // 논리로 돌아오면 처음 화면(1px 안)
    act(() => {
      fireEvent.click($('#lp button[data-v="L"]')!);
    });
    await waitFor(() => expect(nodeAt('e-ord')).toEqual({ x: 400, y: 40 }));
    await waitFor(() => expect(Math.abs(vpOf().x - v0.x)).toBeLessThan(1));
    expect(Math.abs(vpOf().y - v0.y)).toBeLessThan(1);
  });
  it('[TPG6F01-R1-02][BH-model-187] 셋 묶음 {A,B,C}에서 A를 D와 다시 묶음 → {B,C}는 그대로(호 · [배타 해제] 유지), {A,D}는 새 묶음 — 갱신 한 번', () => {
    const s = xorSeed('x1');
    const more = (id: string, xg?: string) => ({ id, from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...(xg ? { xg } : {}) });
    // A = r-co · B = r-cp(둘 다 x1) · C = r-cc(x1) · D = r-cd(묶음 없음)
    const doc = fromSnapshot({ ...s, relations: [...s.relations, more('r-cc', 'x1'), more('r-cd')] });
    let updates = 0;
    doc.on('update', () => updates++);
    const g = groupXor(doc, 'r-co', 'r-cd');
    expect(updates).toBe(1);
    const rels = () => liveItems(doc).relations;
    const by = (id: string) => rels().find((r) => r.id === id)!;
    expect([by('r-cp').xg, by('r-cc').xg]).toEqual(['x1', 'x1']);
    expect([by('r-co').xg, by('r-cd').xg]).toEqual([g, g]);
    expect([...xorGroups(rels())].sort()).toEqual([g, 'x1'].sort());
    expect(xorMates(rels()).size).toBe(2);
  });
  it('[TPG6F01-R1-02][BH-model-209] 둘 묶음 {A,B}에서 A를 C와 다시 묶음 → 홀로 남는 B의 xg는 지움 · 셋 묶음에서 둘을 함께 빼 하나만 남아도 지움', () => {
    const s = xorSeed('x1');
    const more = (id: string, xg?: string) => ({ id, from: 'e-cust', to: 'e-ord', kind: 'nonid' as const, name: '', card: '0n', opt: 'must', onDelete: 'none', imp: null, fk: [], ...(xg ? { xg } : {}) });
    const d1 = fromSnapshot({ ...s, relations: [...s.relations, more('r-cc')] });
    const g1 = groupXor(d1, 'r-co', 'r-cc');
    const by1 = (id: string) => liveItems(d1).relations.find((r) => r.id === id)!;
    expect([by1('r-co').xg, by1('r-cc').xg, by1('r-cp').xg]).toEqual([g1, g1, undefined]);
    // {A,B,C}에서 A와 B를 서로 다시 묶으면 C 하나만 남는다 → C의 xg도 지움
    const d2 = fromSnapshot({ ...s, relations: [...s.relations, more('r-cc', 'x1')] });
    const g2 = groupXor(d2, 'r-co', 'r-cp');
    const by2 = (id: string) => liveItems(d2).relations.find((r) => r.id === id)!;
    expect([by2('r-co').xg, by2('r-cp').xg, by2('r-cc').xg]).toEqual([g2, g2, undefined]);
  });
});

describe('수정 1 — 재귀 관계선 클릭 영역', () => {
  it('[BH-model-300][BH-model-210] 관계선 클릭 영역(path.hit)은 모서리가 둥글다 — 꺾인 재귀 고리의 상자가 선 ± 8px(뾰족 모서리면 ± 32px라 상자 끝 클릭이 빈 곳으로 감)', async () => {
    open('/model?area=a1');
    await ready();
    const hits = $$('#world g[data-rel] path.hit');
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(h.getAttribute('stroke-linejoin')).toBe('round');
  });
});
