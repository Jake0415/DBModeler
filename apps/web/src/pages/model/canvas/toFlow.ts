/**
 * LiveItems + 보기 위치 → React Flow 노드 · 선(순수). 목업 model.html render 624줄 · drawEdges 704 ~ 736줄.
 * - 위치: 보기(views.pos)의 값, 없으면 자동 격자 자리(화면만 — 쓰지 않음, 조정자 결정 ⑥)
 * - IE 끝 모양(목업 116 ~ 121줄 marker): 자식 쪽 = card(0n 0개 이상 · 1n 1개 이상 · 01 0 ~ 1 · 1 정확히 1), 부모 쪽 = opt(must 정확히 1 · may 0 ~ 1),
 *   M:N은 양쪽 까마귀발 + ‘M:N 해소 필요’. 선은 식별(id)만 실선, 나머지(1:1 비식별 포함)는 점선(M-8 · BH-model-458).
 * - 바뀌지 않은 엔터티는 data.entity에 같은 객체를 넘긴다(노드 memo가 다시 그리지 않게).
 */
import { useSyncExternalStore } from 'react';
import type { Edge, Node } from '@xyflow/react';
import type { EntitySnap, LiveItems, MemoSnap, RelationSnap } from '@neodb/model-doc';
import type { Participant } from '../collabPort';
import type { PhysItems } from '../phys/physSync';
import { subtypeKey, subtypeView } from '../panel/entityW2';
import type { SystemColumnSet } from '@neodb/rules';
import { sysColsView } from '../panel/w2More';

export type Layout = 'L' | 'P' | 'A';
export type MarkerId = 'm-many' | 'm-one' | 'm-many0' | 'm-one0';
export interface RelEnds {
  start: MarkerId;
  end: MarkerId;
  dashed: boolean;
  warn: string | null;
}

const CHILD_END: Record<string, MarkerId> = { '0n': 'm-many0', '1n': 'm-many', '01': 'm-one0', '1': 'm-one' };

export function relEnds(r: RelationSnap): RelEnds {
  if (r.kind === 'mn') return { start: 'm-many', end: 'm-many', dashed: true, warn: 'M:N 해소 필요' };
  return { start: r.opt === 'may' ? 'm-one0' : 'm-one', end: CHILD_END[r.card] ?? 'm-many0', dashed: r.kind !== 'id', warn: null };
}

/* ---------- 위치 ---------- */
export const GRID = 8;
const COL_W = 320, ROW_H = 280, PAD = 40;
/** 위치가 없는 엔터티의 자동 격자 자리 — i = 엔터티 순번, n = 엔터티 수 */
export function autoPos(i: number, n: number): { x: number; y: number } {
  const cols = Math.max(1, Math.ceil(Math.sqrt(n)));
  return { x: PAD + (i % cols) * COL_W, y: PAD + Math.floor(i / cols) * ROW_H };
}
export const snap = (v: number, g = GRID): number => Math.round(v / g) * g;

export function positionsOf(items: LiveItems, viewId: string): Map<string, { x: number; y: number }> {
  const view = items.views.find((v) => v.id === viewId);
  // 물리 배치(예약 보기 phys — 406c)는 아직 옮기지 않은 엔터티를 논리(전체) 배치 자리에 둔다
  const base = viewId === 'phys' ? (items.views.find((v) => v.id === 'all')?.pos ?? []) : [];
  const has = new Map([...base, ...(view?.pos ?? [])].map((p) => [p.entity, { x: p.x, y: p.y }]));
  const out = new Map<string, { x: number; y: number }>();
  items.entities.forEach((e, i) => out.set(e.id, has.get(e.id) ?? autoPos(i, items.entities.length)));
  return out;
}

/**
 * 통합 보기 펼침(목업 SX · SY 269 · 299 ~ 301줄 — 통합 위치 = 논리 위치 × 배율, 저장은 논리 자리 그대로).
 * 배율은 화면에서 잰 값(목업 spreadAfter 600 ~ 608줄): 통합 노드가 논리 노드보다 넓어진 만큼만 펼친다 — 캔버스가 노드 폭 · 높이를 재서 setSpread로 넣고,
 * 바뀌면 구독한 화면(useSpread)이 다시 그린다. 재기 전 · 잴 수 없을 때는 1(펼치지 않음).
 */
export interface Spread {
  x: number;
  y: number;
}
/** 잰 값 → 배율(목업 607줄): 가로 (통합 최대 폭 + 48) / (논리 최대 폭 + 48) — 1 ~ 2.4, 세로 (통합 최대 높이 + 40) / (논리 최대 높이 + 40) — 1 ~ 1.8 */
export function measuredSpread(mw: number, mh: number, lw: number, lh: number): Spread {
  return { x: Math.min(2.4, Math.max(1, (mw + 48) / (lw + 48))), y: Math.min(1.8, Math.max(1, (mh + 40) / (lh + 40))) };
}
/**
 * 배율은 영역 + 보기마다 따로 둔다(목업 271줄 ‘measured per area’ · spreadKey의 curView — TPG6F01-R2-02): 다른 영역 · 다른 보기의 값을 물려 쓰지 않는다.
 * 아직 재지 않은 범위는 1(펼치지 않음). 그리는 쪽(toFlow)과 좌표를 되돌리는 쪽(끌기 · 놓기 저장)이 같은 범위의 같은 값을 읽는다.
 */
export const NO_SPREAD: Spread = Object.freeze({ x: 1, y: 1 });
export const spreadScope = (area: string, view: string): string => `${area}:${view}`;
/**
 * 다시 잴지 정하는 키(목업 spreadKey 271줄): 범위(영역 + 보기) · 엔터티 수 · 속성 수와 엔터티 이름 길이의 합 — 같은 수의 엔터티가 있는 다른 보기,
 * 속성을 더하거나 이름을 고쳐 노드 크기가 바뀐 경우에 키가 달라진다.
 * 속성 이름 · 물리명 길이도 재료다(F-709 ① · BH-model-538 — 목업 286줄): 그것만 길게 고쳐도 노드 폭이 바뀌니 다시 잰다.
 */
export function spreadKey(scope: string, ents: ReadonlyArray<{ name: string; attrs: ReadonlyArray<unknown> }>): string {
  const len = (a: unknown): number => {
    if (!a || typeof a !== 'object') return 0;
    const { name, phys } = a as { name?: unknown; phys?: unknown };
    return (typeof name === 'string' ? name.length : 0) + (typeof phys === 'string' ? phys.length : 0);
  };
  return `${scope}:${ents.length}:${ents.reduce((n, e) => n + e.attrs.length + e.name.length + e.attrs.reduce((m: number, a) => m + len(a), 0), 0)}`;
}
const spreads = new Map<string, Spread>();
const spreadSubs = new Set<() => void>();
export const getSpread = (scope: string): Spread => spreads.get(scope) ?? NO_SPREAD;
/** 배율 넣기 — 0.04 이하로 흔들리는 값은 버린다(목업 608줄 — 다시 그리며 위치가 떨리지 않게). force = 그대로 넣기(시험). 바뀌었으면 true */
export function setSpread(scope: string, s: Spread, force = false): boolean {
  const cur = getSpread(scope);
  if (force ? s.x === cur.x && s.y === cur.y : Math.abs(s.x - cur.x) <= 0.04 && Math.abs(s.y - cur.y) <= 0.04) return false;
  spreads.set(scope, { x: s.x, y: s.y });
  spreadSubs.forEach((f) => f());
  return true;
}
/** 모든 범위의 배율 지우기(시험) */
/** 범위 배율 치우기(화면을 떠날 때 — F-709 ③). 지운 것이 있으면 구독자에게 알린다 */
export function dropSpreads(scopes: readonly string[]): void {
  let hit = false;
  for (const s of scopes) hit = spreads.delete(s) || hit;
  if (hit) spreadSubs.forEach((f) => f());
}
export function clearSpreads(): void {
  spreads.clear();
  spreadSubs.forEach((f) => f());
}
const subSpread = (f: () => void) => {
  spreadSubs.add(f);
  return () => spreadSubs.delete(f);
};
/** 이 범위의 배율이 바뀌면 다시 그린다(toFlow를 부르는 화면이 구독) */
export const useSpread = (scope: string): Spread => useSyncExternalStore(subSpread, () => getSpread(scope), () => getSpread(scope));
export const spreadPos = (p: { x: number; y: number }, layout: Layout, s: Spread): { x: number; y: number } => (layout === 'A' ? { x: Math.round(p.x * s.x), y: Math.round(p.y * s.y) } : p);
/** 통합에서 끈 자리 → 저장할 논리 자리(8px 격자 — 목업 setPos 303줄). s = 지금 그 범위에 그려진 배율 */
export const unspreadPos = (p: { x: number; y: number }, layout: Layout, s: Spread): { x: number; y: number } => (layout === 'A' ? { x: snap(p.x / s.x), y: snap(p.y / s.y) } : p);

/** 통합에서 처음 옮길 때 한 번 안내(사용자당 — 목업 302 ~ 304줄 dbm-amove, BH-model-141). 알렸으면 true */
export const SPREAD_MOVE_MSG = '통합에서 옮긴 위치는 논리 배치에도 반영됩니다 · 물리 배치는 그대로입니다';
export function tellSpreadMove(uid: string, tell: (text: string) => void): boolean {
  const k = `neodb-amove-${uid}`;
  try {
    if (localStorage.getItem(k) === '1') return false;
    localStorage.setItem(k, '1');
  } catch {
    /* 기억 못 하면 매번 알린다 */
  }
  tell(SPREAD_MOVE_MSG);
  return true;
}

/**
 * 유효한 배타 묶음 id — 같은 xg를 가진 관계가 둘 이상일 때만(목업 2137 ~ 2154줄: 두 관계가 한 묶음). 다시 묶기 · 공동 편집 병합으로
 * 홀로 남은 xg는 묶음이 아니다 — 호(xorMates)와 관계 패널([배타 해제])이 이 기준 하나로 본다(TPG6F01-01).
 */
export function xorGroups(rels: readonly RelationSnap[]): Set<string> {
  const n = new Map<string, number>();
  for (const r of rels) if (r.xg) n.set(r.xg, (n.get(r.xg) ?? 0) + 1);
  return new Set([...n].filter(([, c]) => c >= 2).map(([g]) => g));
}
/**
 * 선택 없이 논리 ↔ 통합 전환 — 전환 직전 화면 중앙이 가리키던 논리 자리가 전환 뒤에도 중앙에(목업 setMode 2189 · 2195줄 lc, BH-model-099 · TPG6F01-04 · R1-01).
 * 목업 그대로: 기준은 늘 화면 중앙 하나(다이어그램 끝을 붙잡지 않는다), 계산은 반올림 없이 — 논리 → 통합 → 논리가 처음 화면으로 돌아온다.
 * s = 통합 배율(잰 값 — 나가는 전환은 그때까지 쓰던 값, 들어오는 전환은 새로 잰 값). 물리 배치는 좌표가 따로라 맞추지 않는다(null).
 */
export function keepCenter(v: { x: number; y: number; zoom: number }, a: { w: number; h: number }, from: Layout, to: Layout, s: Spread): { x: number; y: number; zoom: number } | null {
  if (from === to || from === 'P' || to === 'P') return null;
  const one = { x: 1, y: 1 };
  const k0 = from === 'A' ? s : one, k1 = to === 'A' ? s : one;
  const cx = a.w / 2, cy = a.h / 2;
  const lx = (cx - v.x) / v.zoom / k0.x, ly = (cy - v.y) / v.zoom / k0.y;
  return { zoom: v.zoom, x: cx - lx * k1.x * v.zoom, y: cy - ly * k1.y * v.zoom };
}

/** 배타 묶음(같은 xg · 같은 부모 · 재귀 아님 — 목업 drawEdges 725 ~ 731줄)의 짝 — 묶음의 첫 관계 id → 둘째 관계 */
export function xorMates(rels: readonly RelationSnap[]): Map<string, { id: string; to: string }> {
  const valid = xorGroups(rels);
  const groups = new Map<string, RelationSnap[]>();
  for (const r of rels) if (r.xg && valid.has(r.xg)) groups.set(r.xg, [...(groups.get(r.xg) ?? []), r]);
  const out = new Map<string, { id: string; to: string }>();
  for (const g of groups.values()) if (g.length >= 2) out.set(g[0]!.id, { id: g[1]!.id, to: g[1]!.to });
  return out;
}

/* ---------- 노드 · 선 ---------- */
export interface EntityNodeData extends Record<string, unknown> {
  entity: EntitySnap;
  layout: Layout;
  /** 이 엔터티의 자식 FK 속성 id(쉼표로 이음 — 원시값이라 memo 비교가 쉽다) */
  fk: string;
  sel: boolean;
  remote: Participant | null;
  /** 이름 입력 칸이 열렸나 */
  rename: boolean;
  /** 속성 이름 입력 — 속성 id · 새 행 '+<순번>'(행마다 새 입력 칸) · 없음 null */
  attrEdit: string | null;
  /** 새 행이 식별자(PK)인가 */
  attrPk: boolean;
  /** 탭이 머무는 엔터티(선택된 것, 없으면 첫 엔터티 — BH-model-220) */
  tab: boolean;
  /** 다른 사람이 막 더한 속성 id(쉼표로 이음 — BH-model-146) */
  fresh: string;
  /** 물리 보기 — 논리에서 바뀐(반영 전 값) · 지운(삭제 대기) 속성 id(쉼표로 이음 — BH-model-508) */
  pend?: string;
  ghost?: string;
  /** 사전에서 삭제된 용어를 쓰는 표준 속성 id(쉼표로 이음) · 확정본 · 제출 사본이면 locked(BH-model-536 · 537) */
  gone?: string;
  goneLocked?: boolean;
  /** 서브타입 표시(BH-model-179 — entityW2.subtypeKey: 종류 · 구분 · 하위 이름 · 전략, 원시값이라 memo 비교가 쉽다). 없으면 '' */
  subt?: string;
  /** 시스템 컬럼 줄(T-P5-406 · BH-model-561 — w2More.sysColsView 글). 없으면 '' */
  sysc?: string;
}
/** 삭제 대기 테이블(논리에서 지웠지만 물리에 반영 전 — 목업 .gnode) */
export interface GhostNodeData extends Record<string, unknown> {
  entity: EntitySnap;
}
export interface MemoNodeData extends Record<string, unknown> {
  memo: MemoSnap;
  layout: Layout;
}
export interface RelEdgeData extends Record<string, unknown> {
  rel: RelationSnap;
  ends: RelEnds;
  layout: Layout;
  /** 배타 묶음의 짝(같은 xg — 묶음마다 한 선에만 넣어 호를 한 번 그린다 — BH-model-187) */
  mate: { id: string; to: string } | null;
  /** 논리에서 지운 관계(삭제 대기 — BH-model-508) */
  ghost?: boolean;
}

export interface FlowOptions {
  viewId: string;
  layout: Layout;
  selected: string | null;
  /** 다른 사람이 편집 중인 엔터티 → 그 사람 */
  editing: ReadonlyMap<string, Participant>;
  /** 숨길 관계선 — 없으면 그 보기에서 숨긴 것(hiddenIn) */
  hiddenRels?: ReadonlySet<string>;
  /** 끌고 있는 엔터티의 임시 위치(문서에 쓰기 전) */
  drag?: ReadonlyMap<string, { x: number; y: number }>;
  /** 이름을 고치는 엔터티(새 엔터티 = PENDING) */
  rename?: string | null;
  attrEdit?: { eid: string; aid: string | null; pk?: boolean; seq?: number } | null;
  /** 아직 문서에 없는 새 엔터티 자리(이름을 확정하면 만든다) */
  pending?: { x: number; y: number } | null;
  fresh?: ReadonlyMap<string, string>;
  /** 통합 배율(이 영역 · 보기에서 잰 값 — 없으면 1) */
  spread?: Spread;
  /** 물리 보기의 반영 대기 표시(phys/physSync physItems) · 삭제 대기 테이블의 자리(null = 이 보기에 없음) */
  phys?: (Pick<PhysItems, 'pendAttrs' | 'ghostAttrs' | 'ghostEnts' | 'ghostRels'> & { place(id: string): { x: number; y: number } | null }) | null;
  /** 사전에서 삭제된 용어 이름 · 확정본 · 제출 사본인가 */
  gone?: { terms: ReadonlySet<string>; locked: boolean } | null;
  /** 설정 › 시스템 컬럼 세트(T-P5-406 — 물리 · 통합 노드 줄). 없으면 줄 없음 */
  sys?: SystemColumnSet | null;
}
export const GHOST = 'ghost:';
export const PENDING = '__new';

/** 보기에서 숨긴 관계선(BH-model-190 · 408) — 물리 배치(phys)는 배치만 따로라 전체 보기와 같다 */
export function hiddenIn(items: Pick<LiveItems, 'views'>, viewId: string): ReadonlySet<string> {
  return new Set(items.views.find((v) => v.id === (viewId === 'phys' ? 'all' : viewId))?.hide ?? []);
}

export function memosIn(items: LiveItems, viewId: string): MemoSnap[] {
  return items.memos.filter((m) => m.view === viewId || (viewId === 'all' && m.view === null));
}

export function toFlow(items: LiveItems, o: FlowOptions): { nodes: Node[]; edges: Edge[] } {
  const raw = positionsOf(items, o.viewId);
  const sp = o.spread ?? NO_SPREAD;
  const pos = new Map([...raw].map(([k, v]) => [k, spreadPos(v, o.layout, sp)]));
  const fkOf = new Map<string, string[]>();
  for (const r of items.relations) for (const p of r.fk) fkOf.set(r.to, [...(fkOf.get(r.to) ?? []), p.child]);
  const tabId = o.selected && pos.has(o.selected) ? o.selected : (items.entities[0]?.id ?? null);
  const nodes: Node[] = items.entities.map((e) => {
    const sel = e.id === o.selected;
    const ae = o.attrEdit && o.attrEdit.eid === e.id ? o.attrEdit : null;
    const data: EntityNodeData = {
      entity: e, layout: o.layout, fk: (fkOf.get(e.id) ?? []).sort().join(','), sel, remote: o.editing.get(e.id) ?? null,
      pend: [...(o.phys?.pendAttrs.get(e.id) ?? [])].join(','), ghost: [...(o.phys?.ghostAttrs.get(e.id) ?? [])].join(','),
      gone: o.gone?.terms.size && !e.ref ? e.attrs.filter((a) => a.s === 'ok' && o.gone!.terms.has(a.name)).map((a) => a.id).join(',') : '', goneLocked: !!o.gone?.locked,
      rename: o.rename === e.id, attrEdit: ae ? (ae.aid ?? `+${ae.seq ?? 0}`) : null, attrPk: !!ae?.pk, tab: e.id === tabId, fresh: o.fresh?.get(e.id) ?? '',
      subt: e.sub ? subtypeKey(subtypeView(e, items.entities)) : '',
      sysc: sysColsView(e, o.sys ?? null, o.layout)?.text ?? '',
    };
    return { id: e.id, type: 'entity', position: o.drag?.get(e.id) ?? pos.get(e.id)!, data, selected: sel, draggable: false, selectable: false, focusable: false };
  });
  if (o.pending) {
    const data: EntityNodeData = { entity: { id: PENDING, name: '', phys: '', desc: '', ref: null, imp: null, attrs: [] }, layout: o.layout, fk: '', sel: true, remote: null, rename: true, attrEdit: null, attrPk: false, tab: false, fresh: '' };
    nodes.push({ id: PENDING, type: 'entity', position: o.pending, data, draggable: false, selectable: false, focusable: false });
  }
  for (const m of memosIn(items, o.viewId)) {
    const data: MemoNodeData = { memo: m, layout: o.layout };
    nodes.push({ id: `memo:${m.id}`, type: 'memo', position: o.drag?.get(`memo:${m.id}`) ?? spreadPos({ x: m.x, y: m.y }, o.layout, sp), data, draggable: false, selectable: false, focusable: false });
  }
  const live = new Set(items.entities.map((e) => e.id));
  const hidden = o.hiddenRels ?? hiddenIn(items, o.viewId);
  const drawn = items.relations.filter((r) => live.has(r.from) && live.has(r.to) && !hidden.has(r.id));
  const mates = xorMates(drawn);
  const edges: Edge[] = drawn
    .map((r) => {
      const data: RelEdgeData = { rel: r, ends: relEnds(r), layout: o.layout, mate: mates.get(r.id) ?? null };
      return { id: r.id, source: r.from, target: r.to, type: 'rel', data, selectable: false, focusable: false };
    });
  if (o.phys) {
    // 삭제 대기 — 테이블 상자와 양 끝이 이 보기에 그려진 관계선(목업 679 ~ 683 · 760 ~ 764)
    const at = new Map<string, string>(items.entities.map((e) => [e.id, e.id]));
    for (const e of o.phys.ghostEnts) {
      const p = o.phys.place(e.id);
      if (!p) continue;
      at.set(e.id, GHOST + e.id);
      const data: GhostNodeData = { entity: e };
      nodes.push({ id: GHOST + e.id, type: 'ghost', position: p, data, draggable: false, selectable: false, focusable: false });
    }
    for (const r of o.phys.ghostRels) {
      const s = at.get(r.from), t = at.get(r.to);
      if (!s || !t) continue;
      const data: RelEdgeData = { rel: r, ends: relEnds(r), layout: o.layout, mate: null, ghost: true };
      edges.push({ id: GHOST + r.id, source: s, target: t, type: 'rel', data, selectable: false, focusable: false });
    }
  }
  return { nodes, edges };
}
