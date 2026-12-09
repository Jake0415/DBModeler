/**
 * 캔버스(React Flow) — 목업 #world · 확대 막대 · 표시 단계 · 범례 · 미니맵(131 ~ 135줄). ReactFlowProvider 안에서 쓴다.
 * - 빈 곳 · 몸통 끌기 = 화면 이동, 휠 = 이동, Ctrl+휠 = 마우스 중심 확대(15 ~ 200%) — 노드는 React Flow가 끌지 않는다(머리 끌기는 화면이 직접, 끝날 때 한 번 쓴다)
 * - 표시 단계: 확대가 멈춘 뒤 0.15초에 바꿈(#world.lod-mid · lod-low), 자동에서 20% 미만이면 처음 한 번 [시스템 전체] 안내
 * - 300 엔터티: onlyRenderVisibleElements(엔터티 60개 넘을 때) · 노드 memo · 끌기 중 문서 쓰기 없음
 * - 아래 조작부(확대 막대 · 범례 · 미니맵)는 React Flow 자식 = 캔버스 창 안에 고정(BH-model-238)
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MiniMap, ReactFlow, useReactFlow, type Edge, type Node, type NodeTypes, type OnNodesChange, type EdgeTypes, type Viewport as RfViewport } from '@xyflow/react';
import { EntityNode } from './EntityNode';
import { MemoNode } from './MemoNode';
import { RelationEdge } from './RelationEdge';
import { IeMarkers } from './markers';
import { LOD_DELAY_MS, LOD_LABEL, SYS_HINT_BELOW, ZOOM_MAX, ZOOM_MIN, boundsOf, clampZoom, fitViewport, initialViewport, lodFor, zoomLabel, zoomStep, type Box, type LodSel } from './lod';
import { PENDING, getSpread, keepCenter, measuredSpread, setSpread, type EntityNodeData, type Layout } from './toFlow';

const nodeTypes: NodeTypes = { entity: EntityNode, memo: MemoNode };
const edgeTypes: EdgeTypes = { rel: RelationEdge };
/** 이보다 엔터티가 많으면 보이는 것만 그린다 */
export const VISIBLE_ONLY_OVER = 60;
const DEF_W = 240, DEF_H = 160;
/** 도구 막대 높이(목업 #world margin-top 41px) */
const TOP = 41;
const noop = (): void => undefined;

/** 미준수 엔터티(목업 bad 308줄) — 조합 가능 · 미등록 단어 속성이 하나라도 있음 */
export const isBad = (d: EntityNodeData): boolean => d.entity.attrs.some((a) => a.s === 'comb' || a.s === 'unreg');
/** 미니맵 읽기 이름 · 툴팁(목업 mini 768줄 — BH-model-235) */
export function miniLabel(n: number, bad: number, editing: string | null): string {
  return `미니맵 — 엔터티 ${n}개 중 미준수 있음 ${bad}개(호박색)${editing ? ` · ${editing} 함께 편집 중` : ''} · 테두리 = 지금 보이는 범위`;
}
/** 캔버스가 창 아래 · 오른쪽으로 나간 만큼(목업 pinCtl 2034줄 — 조작부가 캔버스 위쪽을 넘지 않게 160 · 220px은 남긴다) */
export function pinCut(r: { bottom: number; right: number; width: number; height: number }, vh: number, vw: number): { cut: number; cutr: number } {
  return { cut: Math.round(Math.max(0, Math.min(r.bottom - vh, r.height - 160))), cutr: Math.round(Math.max(0, Math.min(r.right - vw, r.width - 220))) };
}
/** 범례의 관계 끝 · 선 그림(목업 131줄) */
const LgLine = ({ w = 30, d, dash, circle, violet }: { w?: number; d: string; dash?: boolean; circle?: number; violet?: boolean }) => (
  <svg className="lg-ln" width={w} height={12} viewBox={`0 0 ${w} 12`} aria-hidden="true" fill="none" stroke="var(--fg-2)" strokeWidth={1.3} style={violet ? { stroke: 'var(--violet)' } : undefined}>
    <path d={d} strokeDasharray={dash ? '4 3' : undefined} />
    {circle !== undefined && <circle cx={circle} cy={6} r={3.5} />}
  </svg>
);

export interface CanvasHandle {
  zoomBy(dir: 1 | -1): void;
  zoomTo(z: number): void;
  fitAll(): void;
  fitSel(id: string): boolean;
  center(id: string): void;
  ensureVisible(id: string): void;
  toFlow(clientX: number, clientY: number): { x: number; y: number };
  visibleCenter(): { x: number; y: number };
  boxOf(id: string): Box | null;
  zoom(): number;
  panBy(dx: number, dy: number): void;
}

export interface CanvasProps {
  nodes: Node[];
  edges: Edge[];
  uid: string;
  lodSel: LodSel;
  onLodSel(v: LodSel): void;
  bannerH: number;
  onPaneClick(p: { x: number; y: number }): void;
  onPaneDouble(p: { x: number; y: number }): void;
  onHint(text: string): void;
  children?: ReactNode;
  perf?: (ms: number) => void;
}

const remember = (k: string, v?: boolean): boolean | null => {
  try {
    if (v !== undefined) localStorage.setItem(k, v ? '1' : '0');
    const s = localStorage.getItem(k);
    return s === null ? null : s === '1';
  } catch {
    return null;
  }
};

export const Canvas = forwardRef<CanvasHandle, CanvasProps>(function Canvas(p, ref) {
  const rf = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [lodZoom, setLodZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const [legend, setLegend] = useState(() => remember(`neodb-legend-${p.uid}`) ?? false);
  const [mini, setMini] = useState(() => remember(`neodb-mini-${p.uid}`) ?? true);
  const told = useRef(false);
  const lgBtn = useRef<HTMLButtonElement>(null);
  const t0 = useRef(performance.now());
  // 잰 크기(dimensions 변경)를 다음 노드에 실어 보낸다 — 없으면 새 노드 객체마다 React Flow가 크기를 잊고 visibility:hidden으로
  // 다시 잴 때까지 숨겨, 누름(선택 → 다시 그림)과 뗌 사이에 노드가 사라져 클릭이 빈 곳으로 간다(BH-model-137).
  const sizes = useRef(new Map<string, { width: number; height: number }>());
  const nodes = useMemo(() => p.nodes.map((n) => {
    const m = sizes.current.get(n.id);
    return m ? { ...n, measured: m } : n;
  }), [p.nodes]);
  const onNodesChange: OnNodesChange = (chs) => {
    for (const c of chs) if (c.type === 'dimensions' && c.dimensions) sizes.current.set(c.id, c.dimensions);
  };
  const ents = useMemo(() => p.nodes.filter((n) => n.type === 'entity').map((n) => n.data as EntityNodeData), [p.nodes]);
  const entityCount = ents.length;
  const layout: Layout = ents[0]?.layout ?? 'L';
  const badCount = useMemo(() => ents.filter(isBad).length, [ents]);
  const selId = ents.find((d) => d.sel)?.entity.id ?? null;

  // 표시 단계 — 확대가 멈춘 뒤 0.15초
  useEffect(() => {
    const t = setTimeout(() => setLodZoom(zoom), LOD_DELAY_MS);
    return () => clearTimeout(t);
  }, [zoom]);
  const lod = lodFor(lodZoom, p.lodSel);
  useEffect(() => {
    if (p.lodSel === 'auto' && lodZoom < SYS_HINT_BELOW && !told.current) {
      told.current = true;
      p.onHint('더 넓게 보려면 [시스템 전체] — 영역 묶음 보기로 전체를 봅니다');
    }
  }, [lodZoom, p]);
  // 캔버스 폭(미니맵 저절로 접기 — 760px 미만)
  useEffect(() => {
    const el = wrap.current?.closest('#cv');
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((es) => setWidth(es[0]?.contentRect.width ?? 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // 아래 조작부(확대 막대 · 범례 · 미니맵)를 보이는 캔버스 안에 — 캔버스가 창 밖으로 나간 만큼 올리고 당긴다(목업 pinCtl 2033 ~ 2036줄, BH-model-238)
  useEffect(() => {
    const cv = wrap.current?.closest<HTMLElement>('#cv');
    if (!cv) return;
    const pin = () => {
      const c = pinCut(cv.getBoundingClientRect(), window.innerHeight, document.documentElement.clientWidth);
      cv.style.setProperty('--cv-cut', `${c.cut}px`);
      cv.style.setProperty('--cv-cutr', `${c.cutr}px`);
    };
    pin();
    window.addEventListener('resize', pin);
    window.addEventListener('scroll', pin, true);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pin);
    ro?.observe(cv);
    return () => {
      window.removeEventListener('resize', pin);
      window.removeEventListener('scroll', pin, true);
      ro?.disconnect();
    };
  }, []);
  const narrow = width > 0 && width < 760;
  const miniOn = mini && !narrow;

  const area = (): Box => {
    const el = wrap.current;
    const w = el?.clientWidth || 1200, h = el?.clientHeight || 800;
    return { x: 0, y: 0, w, h: Math.max(200, h - 56) };
  };
  const boxOf = (id: string): Box | null => {
    const n = rf.getInternalNode(id);
    if (!n) return null;
    return { x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? DEF_W, h: n.measured.height ?? DEF_H };
  };
  const entityBoxes = () => p.nodes.filter((n) => n.type === 'entity').map((n) => boxOf(n.id) ?? { x: n.position.x, y: n.position.y, w: DEF_W, h: DEF_H });
  const setVp = (v: RfViewport) => {
    void rf.setViewport(v);
    setZoom(v.zoom);
  };
  const h: CanvasHandle = {
    zoomBy: (dir) => {
      const z = zoomStep(rf.getZoom(), dir);
      void rf.zoomTo(z);
      setZoom(z);
    },
    zoomTo: (z) => {
      void rf.zoomTo(clampZoom(z));
      setZoom(clampZoom(z));
    },
    fitAll: () => {
      const b = boundsOf(entityBoxes());
      if (b) setVp(fitViewport(b, area(), ZOOM_MIN, 1.2));
    },
    fitSel: (id) => {
      const b = boxOf(id);
      if (!b) return false;
      setVp(fitViewport(b, area(), 0.5, 1.2));
      return true;
    },
    center: (id) => {
      const b = boxOf(id);
      if (!b) return;
      const z = rf.getZoom(), a = area();
      setVp({ zoom: z, x: a.w / 2 - (b.x + b.w / 2) * z, y: a.h / 2 - (b.y + b.h / 2) * z });
    },
    ensureVisible: (id) => {
      const b = boxOf(id);
      if (!b) return;
      const v = rf.getViewport(), a = area();
      const sx = b.x * v.zoom + v.x, sy = b.y * v.zoom + v.y;
      if (sx < 0 || sy < 0 || sx + b.w * v.zoom > a.w || sy + b.h * v.zoom > a.h) setVp({ zoom: v.zoom, x: a.w / 2 - (b.x + b.w / 2) * v.zoom, y: a.h / 2 - (b.y + b.h / 2) * v.zoom });
    },
    toFlow: (x, y) => rf.screenToFlowPosition({ x, y }),
    visibleCenter: () => {
      const v = rf.getViewport(), a = area();
      return { x: (a.w / 2 - v.x) / v.zoom, y: (a.h / 2 - v.y) / v.zoom };
    },
    boxOf,
    zoom: () => rf.getZoom(),
    panBy: (dx, dy) => {
      const v = rf.getViewport();
      void rf.setViewport({ ...v, x: v.x + dx, y: v.y + dy });
    },
  };
  useImperativeHandle(ref, () => h);

  // 처음 열림 = 100%로 다이어그램 왼쪽 위를 보이는 영역 왼쪽 위에(BH-model-013)
  // 이름 입력 중인 임시 노드(PENDING)는 문서 엔터티가 아니다 — 빈 캔버스에 처음 놓은 자리가 맞춤으로 튀지 않게 세지 않는다(목업 1858 ~ 1864줄, TPG6F01-03)
  const docCount = ents.filter((d) => d.entity.id !== PENDING).length;
  const startView = () => initialViewport(boundsOf(p.nodes.filter((n) => n.type === 'entity' && n.id !== PENDING).map((n) => ({ x: n.position.x, y: n.position.y, w: DEF_W, h: DEF_H }))), { x: 0, y: 0, w: 1200, h: 800 });
  const initial = useMemo(startView, []);
  // 문서가 캔버스보다 늦게 오면(공동 편집 연결) 처음 엔터티가 그려질 때 한 번 맞춘다 — 그 전에 사용자가 화면을 움직였으면 그대로 둔다
  const placed = useRef(docCount > 0);
  const touched = useRef(false);
  useLayoutEffect(() => {
    if (placed.current) return;
    // 사용자가 먼저 놓기 시작했으면(임시 노드) 그 뒤 생기는 첫 엔터티에도 맞추지 않는다
    if (ents.length > docCount) touched.current = true;
    if (!docCount) return;
    placed.current = true;
    if (!touched.current) setVp(startView());
  }, [docCount, ents.length]);

  // 논리 ↔ 통합 ↔ 물리 전환 — 선택한 엔터티가 화면 제자리에(목업 setMode 2188 · 2194줄, BH-model-099). 배치가 바뀌며 노드 폭도 바뀌므로 한 번 더 맞춘다
  const selRect = useRef<{ id: string; layout: Layout; cx: number; cy: number } | null>(null);
  /** 전환 직후 잠깐(배율을 다시 재 그리는 동안) 선택 엔터티를 붙잡아 둘 화면 자리 */
  const hold = useRef<{ id: string; cx: number; cy: number; until: number } | null>(null);
  const lastLayout = useRef(layout);
  /** 논리 배치에서 잰 가장 큰 노드(목업 LW · LH 269줄 기본값) */
  const logical = useRef({ w: 240, h: 220 });
  const measuredKey = useRef('');
  /** 전환 순간의 화면 · 배율 — 새 배치의 노드가 그려지고 배율을 잰 뒤에 화면을 맞춘다 */
  const switching = useRef<{ from: Layout; v: RfViewport; s0: { x: number; y: number }; tries: number } | null>(null);
  const [, redo] = useState(0);
  useLayoutEffect(() => {
    if (lastLayout.current !== layout) {
      // 나가는 전환의 배율 = 지금까지 그리던 값(다시 재기 전)
      switching.current = { from: switching.current?.from ?? lastLayout.current, v: switching.current?.v ?? rf.getViewport(), s0: switching.current?.s0 ?? getSpread(), tries: 0 };
      lastLayout.current = layout;
    }
    const sw = switching.current;
    // 노드(React Flow가 따로 그린다)가 아직 앞 배치 모양이면 다음 프레임에 다시 — 폭을 잘못 재지 않게(몇 프레임 안에 안 바뀌면 그대로 진행)
    const world = wrap.current?.querySelector('#world');
    const stale = !!world?.querySelector('.node') && (layout === 'A' ? !world.querySelector('.node.int') : layout === 'L' ? !!world.querySelector('.node.int, .node.tbl') : false);
    if (sw && stale && sw.tries < 12) {
      sw.tries++;
      const raf = requestAnimationFrame(() => redo((n) => n + 1));
      return () => cancelAnimationFrame(raf);
    }
    // 노드 크기 재기(목업 spreadAfter 600 ~ 608줄) — 배치 · 엔터티 수가 바뀌었을 때 한 번, 전체 속성 표시에서만(줄인 표시는 폭이 다르다).
    // 논리 = 기준 크기 기억, 통합 = 그 기준에 견준 배율. 물리는 재지 않는다.
    const key = `${layout}:${docCount}`;
    if (layout !== 'P' && lod === 'full' && !stale && measuredKey.current !== key) {
      let mw = 0, mh = 0;
      world?.querySelectorAll<HTMLElement>('.node').forEach((n) => {
        if (n.dataset.id === PENDING) return;
        mw = Math.max(mw, n.offsetWidth);
        mh = Math.max(mh, n.offsetHeight);
      });
      if (mw) {
        measuredKey.current = key;
        if (layout === 'L') logical.current = { w: mw, h: mh };
        else setSpread(measuredSpread(mw, mh, logical.current.w, logical.current.h));
      }
    }
    const el = selId ? document.getElementById(`n-${selId}`) : null;
    switching.current = null;
    // 선택이 없으면 전환 직전 화면 중앙의 논리 자리를 그대로(목업 2195줄 — TPG6F01-04 · R1-01). 들어오는 전환은 방금 잰 배율, 나가는 전환은 쓰던 배율
    if (sw && !el) {
      const a = area();
      const v = keepCenter(sw.v, { w: a.w, h: a.h }, sw.from, layout, layout === 'A' ? getSpread() : sw.s0);
      if (v) setVp(v);
    }
    const now = () => {
      const b = el!.getBoundingClientRect();
      return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 };
    };
    const was = selRect.current;
    if (!el || !selId) {
      selRect.current = null;
      hold.current = null;
      return;
    }
    const fixTo = (to: { cx: number; cy: number }) => () => {
      if (!el.isConnected) return;
      const c = now();
      if (c.cx !== to.cx || c.cy !== to.cy) h.panBy(to.cx - c.cx, to.cy - c.cy);
    };
    // 전환 직후 — 배율을 재 다시 그리는 동안에도 같은 자리에 붙잡아 둔다(다시 그릴 때마다 맞춤)
    const hd = hold.current;
    if (hd && hd.id === selId && performance.now() < hd.until && !(was && was.layout !== layout)) {
      const fix = fixTo(hd);
      fix();
      const t = setTimeout(fix, 30);
      return () => clearTimeout(t);
    }
    hold.current = null;
    if (!was || was.id !== selId || was.layout === layout) {
      selRect.current = { id: selId, layout, ...now() };
      return;
    }
    const fix = fixTo(was);
    fix();
    const t = setTimeout(fix, 30);
    selRect.current = { id: selId, layout, cx: was.cx, cy: was.cy };
    hold.current = { id: selId, cx: was.cx, cy: was.cy, until: performance.now() + 200 };
    return () => clearTimeout(t);
  });

  // 미니맵 상자 색(목업 mini 765줄) — 함께 편집 중 > 미준수(호박색) > 보통
  const minimapColor = (n: Node) => {
    const d = n.data as EntityNodeData;
    return d.remote?.color ?? (n.type === 'entity' && isBad(d) ? 'var(--warning)' : 'var(--ds-gray-400)');
  };
  const miniLbl = miniLabel(entityCount, badCount, ents.find((d) => d.remote)?.entity.name ?? null);
  const closeLegend = () => {
    setLegend(false);
    remember(`neodb-legend-${p.uid}`, false);
    lgBtn.current?.focus();
  };
  return (
    <div ref={wrap} className="cv-flow-wrap" style={{ position: 'absolute', inset: 0 }}>
      <IeMarkers />
      <ReactFlow
        id="world"
        className={lod === 'full' ? '' : `lod-${lod}`}
        style={{ top: TOP + p.bannerH }}
        nodes={nodes}
        onNodesChange={onNodesChange}
        edges={p.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultViewport={initial}
        minZoom={ZOOM_MIN}
        maxZoom={ZOOM_MAX}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        disableKeyboardA11y
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        zoomActivationKeyCode={null}
        panOnScroll
        zoomOnDoubleClick={false}
        onlyRenderVisibleElements={entityCount > VISIBLE_ONLY_OVER}
        proOptions={{ hideAttribution: true }}
        onInit={() => p.perf?.(performance.now() - t0.current)}
        onMove={(e, v) => {
          if (e) touched.current = true;
          setZoom(v.zoom);
        }}
        // 선택 · 끌기를 React Flow가 하지 않아도 노드 · 선이 포인터를 받게(없으면 pointer-events:none · .inactive — BH-model-137 · 162 · 189).
        // 클릭 처리는 노드 · 선 안(EntityNode · MemoNode · RelationEdge path.hit)이 한다.
        onNodeClick={noop}
        onEdgeClick={noop}
        onPaneClick={(e) => p.onPaneClick(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))}
        onDoubleClick={(e) => {
          // 노드 · 선은 패인 안에 있다 — 빈 곳만
          const t = e.target as Element;
          if (t.closest?.('.react-flow__pane') && !t.closest('.react-flow__node, .react-flow__edge')) p.onPaneDouble(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }));
        }}
      >
        {p.children}
      </ReactFlow>
      {legend && (
        <div
          className="legend"
          id="cv-legend"
          role="region"
          aria-label="범례"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              closeLegend();
            }
          }}
        >
          {/* 목업 131줄 — 통합 · 물리 보기 줄(lg-int · lg-phys)은 그 보기에서만, 본문 = 상태 점 · 미니맵 색 / 관계 끝 · 선 · 키 / 재귀 · 배타 */}
          {layout === 'A' && (
            <span className="lg-row lg-introw" id="lg-int">
              통합 한 줄 = 논리명 │ <span className="mono">물리명</span> │ 타입 <span className="lg-sep" aria-hidden="true" />
              <i>— 미매핑</i> 물리 이름 없음 · <i>— 타입 미정</i> 도메인 없음
            </span>
          )}
          {layout === 'P' && (
            <span className="lg-row lg-physrow" id="lg-phys">
              테이블 ERD 한 줄 = <span className="mono">PK/FK</span> │ <span className="mono">컬럼명</span> │ 타입 │ 길이 │ 소수점 │ 속성명 <span className="lg-sep" aria-hidden="true" />
              표시 ‘키만’에서는 타입 ~ 속성명을 숨깁니다
            </span>
          )}
          <span className="lg-body" id="lg-body">
            <span className="lg-row">
              상태 <span className="dot-i s-ok" />표준 <span className="dot-i s-comb" />조합 가능 <span className="dot-i s-unreg" />미등록 단어 <span className="dot-i s-ex" />예외 <span className="dot-i s-na" />비대상{' '}
              <span className="lg-sep" aria-hidden="true" />미니맵 <span className="lg-sw lg-w" />미준수 있음 <span className="lg-sw lg-p" />함께 편집 중
            </span>
            <span className="lg-row lg-rel">
              관계 끝 <LgLine d="M1 6H29M20 1V11M25 1V11" />정확히 1 <LgLine d="M1 6H13M21 6H29M25 1V11" circle={17} />0~1 <LgLine d="M1 6H29M29 1L19 6L29 11M16 1V11" />1 이상 <LgLine d="M1 6H9M17 6H29M29 1L17 6L29 11" circle={13} />0 이상{' '}
              <span className="lg-sep" aria-hidden="true" />
              <LgLine w={26} d="M1 6H25" />식별 <LgLine w={26} d="M1 6H25" dash />비식별 <span className="lg-sep" aria-hidden="true" />
              <span className="lg-k mono">PK</span>키 구역 = 식별자 <span className="lg-fk">이름 (FK)</span>부모에서 받은 키
            </span>
            <span className="lg-row lg-rel2">
              <svg className="lg-ln" width={26} height={12} viewBox="0 0 26 12" aria-hidden="true" fill="none" stroke="var(--fg-2)" strokeWidth={1.3}>
                <rect x={1} y={5} width={10} height={6} rx={1} />
                <path d="M11 7H17V1H6V5" />
              </svg>
              재귀 <LgLine w={26} d="M2 11Q13 -3 24 11" violet />배타
            </span>
          </span>
          <button type="button" className="iconbtn u-w-28 u-h-28" aria-label="범례 닫기" onClick={closeLegend}>
            ×
          </button>
        </div>
      )}
      <div className="cv-zoom" role="group" aria-label="확대 · 축소">
        <button type="button" id="zo" aria-label="축소 (Ctrl+-)" title="축소 (Ctrl+-)" onClick={() => h.zoomBy(-1)}>
          −
        </button>
        <button type="button" id="zl" className="mono" title="100%로 (Ctrl+0)" aria-label="지금 배율 — 눌러서 100%로 (Ctrl+0)" onClick={() => h.zoomTo(1)}>
          {zoomLabel(zoom)}
        </button>
        <button type="button" id="zi" aria-label="확대 (Ctrl++)" title="확대 (Ctrl++)" onClick={() => h.zoomBy(1)}>
          +
        </button>
        <button type="button" id="zfit" title="전체 맞춤 (Shift+1)" onClick={() => h.fitAll()}>
          맞춤
        </button>
        <select className="input" id="lodsel" aria-label="캔버스 표시 단계" value={p.lodSel} onChange={(e) => p.onLodSel(e.target.value as LodSel)}>
          {(Object.keys(LOD_LABEL) as LodSel[]).map((k) => (
            <option key={k} value={k}>
              {LOD_LABEL[k]}
            </option>
          ))}
        </select>
        <button
          ref={lgBtn}
          type="button"
          id="lg-open"
          className="lg-i"
          aria-expanded={legend}
          aria-controls="cv-legend"
          aria-label="범례"
          title="범례 — 상태 점 · 관계 끝 · 키 표시"
          onClick={() => {
            setLegend(!legend);
            remember(`neodb-legend-${p.uid}`, !legend);
          }}
        >
          ⓘ
        </button>
      </div>
      {miniOn ? (
        <div className="cv-mini" id="cv-mini" title={miniLbl}>
          <MiniMap ariaLabel={`${miniLbl} · 테두리를 끌거나 눌러 이동`} nodeColor={minimapColor} bgColor="var(--surface)" maskColor="color-mix(in srgb, var(--fg) 8%, transparent)" pannable zoomable style={{ position: 'static', margin: 0 }} />
          <button
            type="button"
            className="iconbtn u-w-28 u-h-28 mini-x"
            id="mini-x"
            aria-expanded="true"
            aria-controls="cv-mini"
            aria-label="미니맵 접기"
            title="미니맵 접기"
            onClick={() => {
              setMini(false);
              remember(`neodb-mini-${p.uid}`, false);
            }}
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn sm mini-open"
          id="mini-open"
          style={{ display: 'inline-flex', position: 'absolute', right: 'calc(12px + var(--cv-cutr, 0px))', bottom: 'calc(12px + var(--cv-cut, 0px))', zIndex: 10 }}
          aria-expanded="false"
          aria-controls="cv-mini"
          title={narrow ? '캔버스가 좁아 미니맵을 접었습니다 — 눌러서 펼치기' : '미니맵 펼치기'}
          onClick={() => {
            setMini(true);
            remember(`neodb-mini-${p.uid}`, true);
            if (narrow) setWidth(760);
          }}
        >
          미니맵
        </button>
      )}
    </div>
  );
});
