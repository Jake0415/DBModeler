/**
 * 캔버스(React Flow) — 목업 #world · 확대 막대 · 표시 단계 · 범례 · 미니맵(131 ~ 135줄). ReactFlowProvider 안에서 쓴다.
 * - 빈 곳 · 몸통 끌기 = 화면 이동, 휠 = 이동, Ctrl+휠 = 마우스 중심 확대(15 ~ 200%) — 노드는 React Flow가 끌지 않는다(머리 끌기는 화면이 직접, 끝날 때 한 번 쓴다)
 * - 표시 단계: 확대가 멈춘 뒤 0.15초에 바꿈(#world.lod-mid · lod-low), 자동에서 20% 미만이면 처음 한 번 [시스템 전체] 안내
 * - 300 엔터티: onlyRenderVisibleElements(엔터티 60개 넘을 때) · 노드 memo · 끌기 중 문서 쓰기 없음
 * - 아래 조작부(확대 막대 · 범례 · 미니맵)는 React Flow 자식 = 캔버스 창 안에 고정(BH-model-238)
 */
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MiniMap, ReactFlow, useReactFlow, type Edge, type Node, type NodeTypes, type OnNodesChange, type EdgeTypes, type Viewport as RfViewport } from '@xyflow/react';
import { EntityBody, EntityNode } from './EntityNode';
import { MemoNode } from './MemoNode';
import { GhostNode } from './GhostNode';
import { RelationEdge } from './RelationEdge';
import { useRel } from '../relations/relStore';
import { IeMarkers } from './markers';
import { LOD_DELAY_MS, LOD_LABEL, SYS_HINT_BELOW, ZOOM_MAX, ZOOM_MIN, boundsOf, clampZoom, fitViewport, initialViewport, lodFor, zoomLabel, zoomStep, type Box, type LodSel } from './lod';
import { PENDING, dropSpreads, getSpread, keepCenter, measuredSpread, setSpread, spreadKey, type EntityNodeData, type Layout, type Spread } from './toFlow';

const nodeTypes: NodeTypes = { entity: EntityNode, memo: MemoNode, ghost: GhostNode };
const edgeTypes: EdgeTypes = { rel: RelationEdge };
/** 이보다 엔터티가 많으면 보이는 것만 그린다 */
export const VISIBLE_ONLY_OVER = 60;
/** 캔버스가 이보다 좁으면 미니맵을 저절로 접는다(목업 applyFold 2046줄 — F-797 · BH-model-237) */
const MINI_MIN_W = 900;
const DEF_W = 240, DEF_H = 160;
/** 도구 막대 높이(목업 #world margin-top 41px) */
const TOP = 41;
const noop = (): void => undefined;

/** 미준수 엔터티(목업 bad 308줄) — 조합 가능 · 미등록 단어 속성이 하나라도 있음 */
export const isBad = (d: EntityNodeData): boolean => d.entity.attrs.some((a) => a.s === 'comb' || a.s === 'unreg') || (!d.goneLocked && !!d.gone);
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
  /** 통합 배율의 범위(영역 + 보기 — toFlow spreadScope) */
  scope: string;
  /** nodes를 만들 때 쓴 배율(지금 그려진 배율 — 화면 맞춤은 이 값이 방금 잰 값과 같아진 뒤에 한다) */
  spread: Spread;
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
  const sysOn = useRel().sys;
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
  // 캔버스 폭(미니맵 저절로 접기 — MINI_MIN_W 미만)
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
  const narrow = width > 0 && width < MINI_MIN_W;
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
  //
  // 목업 구조(setMode 2187 ~ 2197 → render → spreadAfter 600 ~ 608)를 그대로 옮긴다(TPG6F01-R2-01 · R2-02):
  //   ① 그리는 흐름 안에서 곧바로 잰다 — 통합을 그리는 그 커밋에 ‘재는 사본’(.cv-measure — 전체 표시 크기 · 줄인 표시(lod)의 영향을 받지 않는 캔버스 밖 숨은 자리)을
  //      함께 그리고 layout 단계(useLayoutEffect — 화면에 칠하기 전)에서 폭 · 높이를 읽는다. 프레임을 미루지 않는다.
  //   ② 배율이 바뀌면 그 자리에서 다시 그린다(setSpread → 구독한 화면이 같은 흐름에서 다시 그림).
  //   ③ 같은 전환 안에서 새 배율로 화면을 맞춘다 — 그려진 배율(p.spread)이 방금 잰 배율과 같아진 커밋에서만 끝낸다(재기 전에 전환을 끝내는 길이 없다).
  //   다시 잴지는 spreadKey(영역 + 보기 · 엔터티 수 · 속성 수와 이름 길이 합 — 목업 271줄)가 바뀌었는지로 정한다.
  type Sizes = Map<string, { w: number; h: number }>;
  /** 범위(영역 + 보기)마다 잰 것 — 논리 기준 크기(목업 LW · LH) · 엔터티별 크기(선택 엔터티 제자리 계산용) · 잰 때의 키(목업 lKey · aKey) */
  const measured = useRef(new Map<string, { lKey: string; aKey: string; lw: number; lh: number; L: Sizes; A: Sizes }>());
  // 화면을 떠나면 이 캔버스가 잰 범위의 배율을 치운다 — 범위 키(영역 · 보기 id)가 계정 · 프로젝트가 바뀐 뒤 겹쳐도 옛 배율을 쓰지 않게(F-709 ③)
  useEffect(() => {
    const m = measured.current;
    return () => dropSpreads([...m.keys()]);
  }, []);
  const docEnts = useMemo(() => ents.filter((d) => d.entity.id !== PENDING), [ents]);
  const sKey = useMemo(() => spreadKey(p.scope, docEnts.map((d) => d.entity)), [p.scope, docEnts]);
  const mst = measured.current.get(p.scope);
  // 통합을 그릴 때만 잰다(배율을 쓰는 곳이 통합뿐). 논리 기준 크기도 이때 같은 사본으로 잰다.
  const needA = layout === 'A' && docEnts.length > 0 && mst?.aKey !== sKey;
  const needL = layout === 'A' && docEnts.length > 0 && mst?.lKey !== sKey;
  const measuring = needA || needL;
  /** 전환 순간에 잡아 둔 것 — 화면 · 그때 그려져 있던 배율 · 선택 엔터티의 화면 가운데(React Flow 좌표계: 흐름 좌표 × 확대 + pan) */
  const switching = useRef<{ from: Layout; v: RfViewport; s0: Spread; sel: { id: string; cx: number; cy: number; w: number; h: number } | null } | null>(null);
  const lastLayout = useRef(layout);
  const lastSpread = useRef(p.spread);
  /** 예약된 ‘한 번 더 맞춤’(30ms) — 예약할 때의 선택 · 배치 · 범위와 함께 둔다(TPG6F01-R3-02) */
  const refine = useRef<{ t: number; sel: string; layout: Layout; scope: string } | null>(null);
  const cancelRefine = () => {
    if (!refine.current) return;
    clearTimeout(refine.current.t);
    refine.current = null;
  };
  /** 지금 그려진 선택 · 배치 · 범위 — 예약된 보정이 돌 때 예약할 때와 같은지 견준다 */
  const shownNow = useRef({ sel: selId, layout, scope: p.scope });
  // 캔버스가 사라지면 예약도 치운다
  useEffect(() => cancelRefine, []);
  const [, redo] = useState(0);
  useLayoutEffect(() => {
    // 선택 · 배치(논리 · 통합 · 물리) · 범위(영역 + 보기)가 바뀐 커밋에서는 예약된 보정을 치운다 — 앞 선택을 기준으로 화면을 옮기지 않는다(TPG6F01-R3-02)
    shownNow.current = { sel: selId, layout, scope: p.scope };
    const due = refine.current;
    if (due && (due.sel !== selId || due.layout !== layout || due.scope !== p.scope)) cancelRefine();
    if (lastLayout.current !== layout) {
      const v = rf.getViewport();
      // React Flow 안의 노드는 아직 앞 배치 그대로다(노드는 다음 차례에 넘어간다) — 지금 화면에 보이는 자리 · 크기
      const n = selId ? rf.getInternalNode(selId) : undefined;
      // 크기는 재 둔 값이 지금 내용 · 전체 표시와 맞으면 그것을(React Flow의 잰 값은 한 박자 늦을 수 있다), 아니면 React Flow가 잰 값
      const from = lastLayout.current;
      const cached = selId && lod === 'full' && from !== 'P' && mst && (from === 'L' ? mst.lKey : mst.aKey) === sKey ? mst[from].get(selId) : undefined;
      const w = cached?.w ?? n?.measured.width ?? 0, hh = cached?.h ?? n?.measured.height ?? 0;
      const sel = n && selId ? { id: selId, cx: (n.internals.positionAbsolute.x + w / 2) * v.zoom + v.x, cy: (n.internals.positionAbsolute.y + hh / 2) * v.zoom + v.y, w, h: hh } : null;
      // 빠르게 다시 바꿔도 처음 잡은 화면 기준을 지킨다(아직 끝내지 못한 전환이 있으면 그 출발점 유지)
      switching.current = switching.current ?? { from: lastLayout.current, v, s0: lastSpread.current, sel };
      lastLayout.current = layout;
    }
    // ① 재기 — 재는 사본이 이 커밋에 그려져 있다
    const host = wrap.current?.querySelector<HTMLElement>('.cv-measure');
    if (host) {
      // 재는 사본의 폭 = 지금 캔버스 폭(F-709 ②) — 화면의 노드처럼 같은 폭 안에서 내용에 맞춰 줄어든다(고정 4,000px이면 좁은 캔버스에서 실측과 달라짐)
      const cw = wrap.current?.clientWidth ?? 0;
      if (cw > 0) host.style.width = `${cw}px`;
      const st = measured.current.get(p.scope) ?? { lKey: '', aKey: '', lw: 240, lh: 220, L: new Map(), A: new Map() };
      const read = (int: boolean) => {
        const out: Sizes = new Map();
        let mw = 0, mh = 0;
        host.querySelectorAll<HTMLElement>('.node').forEach((el) => {
          if (el.classList.contains('int') !== int) return;
          const w = el.offsetWidth, hh = el.offsetHeight;
          out.set(el.dataset.m ?? '', { w, h: hh });
          mw = Math.max(mw, w);
          mh = Math.max(mh, hh);
        });
        return { out, mw, mh };
      };
      if (needL) {
        const l = read(false);
        // 잴 수 없으면(폭 0) 기준 크기는 그대로 둔다(목업 603줄 ‘if (!mw) return’)
        if (l.mw) Object.assign(st, { lw: l.mw, lh: l.mh, L: l.out });
        st.lKey = sKey;
      }
      let changed = false;
      if (needA) {
        const a = read(true);
        st.aKey = sKey;
        if (a.mw) {
          st.A = a.out;
          // ② 배율 반영 — 바뀌면 구독한 화면이 이 흐름에서 다시 그린다
          changed = setSpread(p.scope, measuredSpread(a.mw, a.mh, st.lw, st.lh));
        }
      }
      measured.current.set(p.scope, st);
      // 재는 사본은 한 번 쓰고 치운다
      redo((n) => n + 1);
      if (changed) return;
    }
    // ③ 화면 맞춤 — 그려진 배율이 이 범위의 지금 배율과 같을 때만(다르면 다시 그려진 다음 차례에)
    const sw = switching.current;
    if (!sw || measuring || p.spread !== getSpread(p.scope)) return;
    switching.current = null;
    lastSpread.current = p.spread;
    const node = sw.sel && sw.sel.id === selId ? p.nodes.find((x) => x.id === sw.sel!.id) : undefined;
    if (sw.sel && node) {
      // 선택한 엔터티의 화면 가운데가 제자리에(목업 2188 · 2194줄) — 새 자리 · 새 크기(재 둔 값, 없으면 앞 크기)로 계산
      const now = measured.current.get(p.scope);
      const known = layout !== 'P' && lod === 'full' && now && (layout === 'L' ? now.lKey : now.aKey) === sKey ? now[layout].get(sw.sel.id) : undefined;
      const size = known ?? { w: sw.sel.w, h: sw.sel.h };
      const z = sw.v.zoom;
      setVp({ zoom: z, x: sw.sel.cx - (node.position.x + size.w / 2) * z, y: sw.sel.cy - (node.position.y + size.h / 2) * z });
      if (!known) {
        // 새 배치의 크기를 재 두지 못했으면(물리 배치) 그려진 뒤 실제 크기로 한 번 더(목업 2194줄 setTimeout 30)
        const want = sw.sel;
        const at = { sel: want.id, layout, scope: p.scope };
        cancelRefine();
        const t = window.setTimeout(() => {
          if (refine.current?.t === t) refine.current = null;
          // 예약할 때의 선택 · 배치 · 범위가 지금과 같을 때만(그 사이 바뀌었으면 맞출 기준이 없다)
          const cur = shownNow.current;
          if (cur.sel !== at.sel || cur.layout !== at.layout || cur.scope !== at.scope) return;
          const n2 = rf.getInternalNode(want.id);
          if (!n2) return;
          const v2 = rf.getViewport();
          const cx = (n2.internals.positionAbsolute.x + (n2.measured.width ?? 0) / 2) * v2.zoom + v2.x, cy = (n2.internals.positionAbsolute.y + (n2.measured.height ?? 0) / 2) * v2.zoom + v2.y;
          if (cx !== want.cx || cy !== want.cy) h.panBy(want.cx - cx, want.cy - cy);
        }, 30);
        refine.current = { t, ...at };
      }
      return;
    }
    // 선택이 없으면 전환 직전 화면 중앙의 논리 자리를 그대로(목업 2189 · 2195줄 — TPG6F01-04 · R1-01). 들어오는 전환은 방금 잰 배율, 나가는 전환은 그리던 배율
    const a = area();
    const v = keepCenter(sw.v, { w: a.w, h: a.h }, sw.from, layout, layout === 'A' ? p.spread : sw.s0);
    if (v) setVp(v);
  });
  // 전환이 없는 동안 그려진 배율을 기억해 둔다(나가는 전환이 쓸 값)
  useLayoutEffect(() => {
    if (!switching.current) lastSpread.current = p.spread;
  }, [p.spread]);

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
      {measuring && (
        // 재는 사본 — 통합 배율 실측용(목업 spreadAfter). #world 밖이라 줄인 표시(lod) 규칙을 받지 않는다 = 늘 전체 표시 크기(목업 602줄). 한 커밋만 그리고 치운다
        <div className="cv-measure" aria-hidden="true">
          {(['L', 'A'] as const).flatMap((lay) =>
            (lay === 'L' ? needL : needA)
              ? docEnts.map((d) => (
                  <div key={`${lay}:${d.entity.id}`}>
                    {/* 시스템 컬럼 줄은 물리 · 통합만(목업 nodeHTML 624) — 논리 사본에 넣으면 논리 크기 · 배율 · 제자리가 어긋난다(T-P5-G6F4 · BH-model-099) */}
                    <EntityBody measure d={{ ...d, layout: lay, sel: false, remote: null, rename: false, attrEdit: null, attrPk: false, tab: false, fresh: '', sysc: lay === 'L' ? '' : d.sysc }} />
                  </div>
                ))
              : [],
          )}
        </div>
      )}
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
          {layout === 'A' && !sysOn && (
            <span className="lg-row lg-introw" id="lg-int">
              통합 한 줄 = 논리명 │ <span className="mono">물리명</span> │ 타입 <span className="lg-sep" aria-hidden="true" />
              <i>— 미매핑</i> 물리 이름 없음 · <i>— 타입 미정</i> 도메인 없음
            </span>
          )}
          {layout === 'P' && !sysOn && (
            <span className="lg-row lg-physrow" id="lg-phys">
              테이블 ERD 한 줄 = <span className="mono">PK/FK</span> │ <span className="mono">컬럼명</span> │ 타입 │ 길이 │ 소수점 │ 속성명 <span className="lg-sep" aria-hidden="true" />
              표시 ‘키만’에서는 타입 ~ 속성명을 숨깁니다
            </span>
          )}
          <span className="lg-body" id="lg-body">
            {/* 시스템 전체 보기(영역 묶음)에서는 그 보기의 범례 — 나가면 상태 범례(목업 model.html 2708 ~ 2710 · BH-model-108) */}
            {sysOn ? (
              <span className="lg-row" id="lg-sys">
                영역 묶음 보기 <span className="dot-i s-cur" />지금 영역 <span className="dot-i s-na" />다른 영역 · 카드를 두 번 누르면 그 업무 영역을 엽니다
              </span>
            ) : (
              <>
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
              </>
            )}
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
            if (narrow) setWidth(MINI_MIN_W);
          }}
        >
          미니맵
        </button>
      )}
    </div>
  );
});
