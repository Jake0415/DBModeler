/**
 * 캔버스(React Flow) — 목업 #world · 확대 막대 · 표시 단계 · 범례 · 미니맵(131 ~ 135줄). ReactFlowProvider 안에서 쓴다.
 * - 빈 곳 · 몸통 끌기 = 화면 이동, 휠 = 이동, Ctrl+휠 = 마우스 중심 확대(15 ~ 200%) — 노드는 React Flow가 끌지 않는다(머리 끌기는 화면이 직접, 끝날 때 한 번 쓴다)
 * - 표시 단계: 확대가 멈춘 뒤 0.15초에 바꿈(#world.lod-mid · lod-low), 자동에서 20% 미만이면 처음 한 번 [시스템 전체] 안내
 * - 300 엔터티: onlyRenderVisibleElements(엔터티 60개 넘을 때) · 노드 memo · 끌기 중 문서 쓰기 없음
 * - 아래 조작부(확대 막대 · 범례 · 미니맵)는 React Flow 자식 = 캔버스 창 안에 고정(BH-model-238)
 */
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from 'react';
import { MiniMap, ReactFlow, useReactFlow, type Edge, type Node, type NodeChange, type NodeTypes, type EdgeTypes, type Viewport as RfViewport } from '@xyflow/react';
import { EntityNode } from './EntityNode';
import { MemoNode } from './MemoNode';
import { RelationEdge } from './RelationEdge';
import { IeMarkers } from './markers';
import { LOD_DELAY_MS, LOD_LABEL, SYS_HINT_BELOW, ZOOM_MAX, ZOOM_MIN, boundsOf, clampZoom, fitViewport, initialViewport, lodFor, zoomLabel, zoomStep, type Box, type LodSel } from './lod';
import type { EntityNodeData } from './toFlow';

const nodeTypes: NodeTypes = { entity: EntityNode, memo: MemoNode };
const edgeTypes: EdgeTypes = { rel: RelationEdge };
/** 이보다 엔터티가 많으면 보이는 것만 그린다 */
export const VISIBLE_ONLY_OVER = 60;
const DEF_W = 240, DEF_H = 160;
/** 도구 막대 높이(목업 #world margin-top 41px) */
const TOP = 41;
const noop = (): void => undefined;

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
  const onNodesChange = (chs: NodeChange[]) => {
    for (const c of chs) if (c.type === 'dimensions' && c.dimensions) sizes.current.set(c.id, c.dimensions);
  };
  const entityCount = useMemo(() => p.nodes.filter((n) => n.type === 'entity').length, [p.nodes]);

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
  const initial = useMemo(() => initialViewport(boundsOf(p.nodes.map((n) => ({ x: n.position.x, y: n.position.y, w: DEF_W, h: DEF_H }))), { x: 0, y: 0, w: 1200, h: 800 }), []);

  const minimapColor = (n: Node) => ((n.data as EntityNodeData).remote?.color ?? 'var(--ds-gray-400)');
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
        onMove={(_e, v) => setZoom(v.zoom)}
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
          <div className="lg-body">
            <span className="lg-row">
              <span className="lg-sw lg-w" /> 미준수 있음(미니맵) <span className="lg-sw lg-p" /> 함께 편집 중
            </span>
            <span className="lg-row">
              관계 끝: 정확히 1 · 0 ~ 1 · 1 이상 · 0 이상 <span className="lg-sep" aria-hidden="true" /> 실선 식별 · 점선 비식별 <span className="lg-sep" aria-hidden="true" /> <span className="mono">PK</span> 키 구역 · (FK)
            </span>
            <span className="lg-row">재귀 = 고리 · 배타 = 보라 곡선</span>
          </div>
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
          title="범례"
          onClick={() => {
            setLegend(!legend);
            remember(`neodb-legend-${p.uid}`, !legend);
          }}
        >
          ⓘ
        </button>
      </div>
      {miniOn ? (
        <div className="cv-mini" id="cv-mini">
          <MiniMap ariaLabel={`미니맵 — 엔터티 ${entityCount}개 · 테두리 = 지금 보이는 범위`} nodeColor={minimapColor} bgColor="var(--surface)" maskColor="color-mix(in srgb, var(--fg) 8%, transparent)" pannable zoomable style={{ position: 'static', margin: 0 }} />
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
          style={{ display: 'inline-flex', position: 'absolute', right: 12, bottom: 12, zIndex: 10 }}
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
