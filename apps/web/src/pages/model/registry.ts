/**
 * 모델 화면 확장 자리 — 도구 막대 · 안내 띠 · 왼쪽 칸 · 우측 패널 종류 · 엔터티 패널 탭을 등록 목록(배열 + 컴포넌트)으로 둔다.
 * 406c(관계 도구 · 논리/물리/통합 · 시스템 전체 · 게이트 A 띠 · 관계/제약 탭)와 406g(표 · 다이어그램 보기 · 사전 칸)는
 * 새 파일에서 register*()를 부르고 `ext/index.ts`에 import 한 줄만 더한다(같은 파일 동시 수정 최소화).
 * 순서(order): 도구 막대 10 선택 · 20 엔터티 · 30 관계(406c) · 40 메모 · 50 보기/논리·물리(406c · 406g) · 60 자동 배치 · 70 시스템 전체(406c) · 80 보기 고르기(406g) · 90 되돌리기 · 다시 실행.
 */
import { useSyncExternalStore, type ComponentType, type ReactNode } from 'react';
import type * as Y from 'yjs';
import type { AttrSnap, EntitySnap, LiveItems, RelationSnap } from '@neodb/model-doc';
import type { Area, Me, System } from '@neodb/api-client';
import type { ModelSession, SessionState } from './collabPort';
import type { EditAccess } from './modelRules';
import type { Layout } from './canvas/toFlow';
import type { PhysSync } from './phys/usePhysSync';
import type { GApi } from './views/gApi';
import type { ConfirmCtl } from '../model-confirm/useConfirmCtl';

export type Tool = 'select' | 'entity' | 'memo' | (string & {});

/** 확장이 받는 화면 문맥 — 값은 읽기, 바꾸기는 actions로 */
export interface ModelCtx {
  me: Me;
  area: Area;
  system: System;
  doc: Y.Doc;
  session: ModelSession;
  state: SessionState;
  items: LiveItems;
  access: EditAccess;
  layout: Layout;
  viewId: string;
  tool: Tool;
  selected: string | null;
  /** 엔터티 패널 속성 표에서 고른 속성 */
  selAttr: string | null;
  /** 캔버스에서 입력 중인 속성 칸(G6F08 — 속성 표 ‘입력 중’ 행 BH-model-254). aid null = 새 속성 */
  attrEdit?: { eid: string; aid: string | null } | null;
  /** 물리 기준 · 논리 변경 대기(T-P3-015a) */
  sync?: PhysSync;
  /** 사전에서 삭제된 용어(BH-model-536 · 537) */
  gone?: { terms: ReadonlySet<string>; locked: boolean };
  /** 지금 그린 모델의 미준수 수(준수율 막대와 같은 값) */
  bad?: number;
  /** 자동 배치 계산 중 */
  layoutBusy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  actions: ModelActions;
  /** 표 보기 · 다이어그램 보기 · 작은 창(406g) */
  g: GApi;
  /** 603 확정 신청 컨트롤러(603w — 잠금 띠 #ban-lock 등). 꽂는 자리 계약: model-confirm/types.ts */
  confirm?: ConfirmCtl;
}
export interface ModelActions {
  setTool(t: Tool): void;
  select(id: string | null): void;
  /** 편집을 시작할 때마다 부르는 실행 시점 확인 — 막히면 토스트를 띄우고 false */
  guard(): boolean;
  setLayout(l: Layout): void;
  setView(id: string): void;
  toast(text: string, type?: 'success' | 'info' | 'danger'): void;
  undo(): void;
  redo(): void;
  autoLayout(): void;
  reconnect(): void;
  /** 속성 입력 행 열기(엔터티 끝 — BH-model-161 · 275) */
  startAttr(eid: string): void;
  /** 캔버스의 그 속성 이름 입력 칸(BH-model-265) */
  renameAttr(eid: string, aid: string): void;
  selectAttr(aid: string | null): void;
  /** 실행 취소 단추가 붙은 편집 토스트 */
  edited(text: string): void;
  /** 단추가 붙은 토스트(406c — [이 컬럼도 지우기] · [식별자 지정] 등) */
  toastActs(text: string, type: 'success' | 'info' | 'danger', acts: Array<{ label: string; fn(): void } | null>): void;
  /** 실행 취소 + 단추 토스트(406c) */
  editedActs(text: string, acts: Array<{ label: string; fn(): void } | null>): void;
  /** 방금 한 편집의 [실행 취소](성공이 아닌 토스트에 붙일 때 — 트리 FK 만들기) */
  undoAct?(): { label: string; fn(): void };
  /** 캔버스 안내(#hint — 406c 관계 도구) */
  setHint(text: string): void;
  /** 우측 패널 열기(406c 게이트 A 점검) */
  openPanel(): void;
}

/* ---------- 도구 막대 ---------- */
export interface ToolbarItem {
  id: string;
  order: number;
  /** 편집 도구(역할 없음 = 숨김 · 지금 못 함 = 흐리게 + 툴팁 이유) */
  edit?: boolean;
  render: (ctx: ModelCtx) => ReactNode;
}
/* ---------- 안내 띠 ---------- */
export interface BannerItem {
  id: string;
  order: number;
  /** 보일 띠 — null이면 안 보임 */
  render: (ctx: ModelCtx) => ReactNode | null;
}
/* ---------- 우측 패널 종류 ---------- */
export interface PanelKind {
  id: string;
  order: number;
  /** 이 패널을 쓸 선택인가(앞 order부터 먼저 맞는 것) */
  match: (ctx: ModelCtx) => boolean;
  title: (ctx: ModelCtx) => string;
  Component: ComponentType<{ ctx: ModelCtx }>;
}
/* ---------- 엔터티 패널 탭 ---------- */
export interface EntityTab {
  id: string;
  order: number;
  label: (e: EntitySnap, ctx: ModelCtx) => string;
  /** 이 배치에서만(예: 제약 · 인덱스 = 물리 · 통합) */
  when?: (ctx: ModelCtx) => boolean;
  Component: ComponentType<{ ctx: ModelCtx; entity: EntitySnap }>;
}
/* ---------- 왼쪽 칸(사전 · 406g) ---------- */
export interface LeftSlot {
  id: string;
  order: number;
  Component: ComponentType<{ ctx: ModelCtx }>;
}

/** 키 속성 처리(406c가 채움) — 기본은 자식이 없는 속성의 PK 켜기/끄기만, FK가 걸린 경우는 406c */
export interface KeyOps {
  /** PK 확인란을 바꿀 수 없는 이유(null이면 바꿀 수 있음) */
  pkLock(e: EntitySnap, a: AttrSnap, items: LiveItems): string | null;
  /** 필수 확인란이 잠긴 이유 */
  nnLock(e: EntitySnap, a: AttrSnap, items: LiveItems): string | null;
  /** 지우기 전에 확인이 필요한 영향(null = 영향 없음 — 바로 지움) */
  deleteImpact(e: EntitySnap, a: AttrSnap, items: LiveItems): string | null;
}
/** 물리 배치 6칸 값(406c가 명명 템플릿 · 타입 매핑으로 채움) — 기본은 속성 자기 칸 그대로 */
export type PhysOf = (a: AttrSnap, e: EntitySnap) => { name: string; type: string; len: string; scale: string };
export type OnRelationSelect = (r: RelationSnap) => void;
/** 엔터티 클릭을 확장이 가로챔(406c 관계 도구) — 처리했으면 true */
export type OnEntityClick = (id: string) => boolean;
/** 캔버스 키(406c — R · Alt+1/2/3 · 시스템 전체의 편집 키). single = 한 글자 단축키 켜짐. 처리했으면 true */
export interface KeyHandler {
  id: string;
  order: number;
  handle: (e: KeyboardEvent, ctx: ModelCtx, single: boolean) => boolean;
}
/** 캔버스 위 겹침(406c — 해소 창 · 자식 고르기 · 시스템 전체) */
export interface OverlayItem {
  id: string;
  order: number;
  Component: ComponentType<{ ctx: ModelCtx }>;
}
/** PK 확인란 · 지움 확인 띠(406c) — AttrTab이 부른다 */
export interface KeyPend {
  kind: 'pkoff' | 'del';
  aid: string;
}
export interface KeyFlow {
  /** PK 켜기/끄기를 맡음 — 처리했으면 true(확인이 필요하면 ask) */
  setPk(ctx: ModelCtx, e: EntitySnap, a: AttrSnap, ask: (p: KeyPend) => void): boolean;
  /** 지움을 맡음 — 처리했으면 true(확인이 필요하면 ask) */
  remove(ctx: ModelCtx, e: EntitySnap, a: AttrSnap, ask: (p: KeyPend) => void): boolean;
  Band: ComponentType<{ ctx: ModelCtx; e: EntitySnap; a: AttrSnap; kind: KeyPend['kind']; close(): void }>;
}
/** 참조 엔터티 태그(406c — 원본 영역 이름을 읽어 그림) */
export type RefLabel = ComponentType<{ e: EntitySnap }>;

const fkParentOf = (e: EntitySnap, a: AttrSnap, items: LiveItems) => items.relations.find((r) => r.to === e.id && r.fk.some((p) => p.child === a.id));
const pkKidsOf = (e: EntitySnap, a: AttrSnap, items: LiveItems) => items.relations.filter((r) => r.from === e.id && r.fk.some((p) => p.parent === a.id));

export const defaultKeyOps: KeyOps = {
  pkLock: (e, a, items) =>
    fkParentOf(e, a, items) ? 'FK의 식별자 여부는 관계(식별 · 비식별)가 정합니다 — 관계선을 선택해 바꾸세요' : pkKidsOf(e, a, items).length ? '이 PK를 받은 자식 FK가 있습니다 — 관계 패널에서 바꾸세요' : null,
  nnLock: (e, a, items) =>
    a.pk ? 'PK는 항상 필수입니다' : fkParentOf(e, a, items) ? 'FK의 필수 여부는 관계의 선택성(부모가 반드시 있다 · 없어도 된다)이 정합니다 — 관계선을 선택해 바꾸세요' : null,
  deleteImpact: (e, a, items) => {
    const kids = pkKidsOf(e, a, items).length;
    if (kids) return `이 PK를 받은 자식 FK ${kids}개가 있습니다 — 지우면 FK 짝이 풀립니다`;
    return fkParentOf(e, a, items) ? '관계의 FK입니다. 속성만 지우면 관계는 남고 FK 누락으로 표시됩니다' : null;
  },
};
export const defaultPhysOf: PhysOf = (a) => ({ name: a.phys, type: a.type ?? '', len: a.len === null ? '' : String(a.len), scale: a.scale === null ? '' : String(a.scale) });

/* ---------- 등록 ---------- */
export const toolbarItems: ToolbarItem[] = [];
export const bannerItems: BannerItem[] = [];
export const panelKinds: PanelKind[] = [];
export const entityTabs: EntityTab[] = [];
export const leftSlots: LeftSlot[] = [];
export const overlays: OverlayItem[] = [];
export const keyHandlers: KeyHandler[] = [];
export const hooks: { keyOps: KeyOps; physOf: PhysOf; onRelationSelect: OnRelationSelect | null; entityClick: OnEntityClick | null; keyFlow: KeyFlow | null; refLabel: RefLabel | null } = {
  keyOps: defaultKeyOps,
  physOf: defaultPhysOf,
  onRelationSelect: null,
  entityClick: null,
  keyFlow: null,
  refLabel: null,
};

const add = <T extends { id: string; order: number }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list.splice(i, 1, item);
  else list.push(item);
  list.sort((a, b) => a.order - b.order);
};
/**
 * 안내 띠 순서 — 목업 model.html BAN(2637): off · rec · lock · view · sync · gate · left · imp · big(F-600).
 * rec · imp는 등록 띠가 아니라 화면이 그리는 띠라 여기 순번으로 끼운다. ref(참조 엔터티 띠 — 목업 BAN 밖)는 gate 앞.
 */
export const BAN_ORDER = { off: 10, rec: 15, lock: 20, view: 30, sync: 40, ref: 50, gate: 60, left: 70, imp: 80, big: 90 } as const;
const banRank = (id: string) => (BAN_ORDER as Record<string, number>)[id] ?? bannerItems.find((b) => b.id === id)?.order ?? 1000;
/** 띠 목록을 목업 순서로(같은 순번이면 들어온 순서 그대로) */
export const arrangeBanners = <T extends { id: string }>(list: readonly T[]): T[] => list.map((b, i) => ({ b, i })).sort((x, y) => banRank(x.b.id) - banRank(y.b.id) || x.i - y.i).map((x) => x.b);
export const registerToolbar = (i: ToolbarItem) => add(toolbarItems, i);
export const registerBanner = (i: BannerItem) => add(bannerItems, i);
export const registerPanel = (i: PanelKind) => add(panelKinds, i);
export const registerEntityTab = (i: EntityTab) => add(entityTabs, i);
export const registerLeft = (i: LeftSlot) => add(leftSlots, i);
export const setKeyOps = (k: KeyOps) => (hooks.keyOps = k);
const physSubs = new Set<() => void>();
/** 물리 값 함수 교체 — 바뀌면 구독한 노드(usePhysOf)가 다시 그린다(TP2406c-06 · 타입 매핑 도착) */
export const setPhysOf = (f: PhysOf) => {
  if (hooks.physOf === f) return;
  hooks.physOf = f;
  physSubs.forEach((s) => s());
};
const subPhys = (f: () => void) => {
  physSubs.add(f);
  return () => physSubs.delete(f);
};
const getPhys = () => hooks.physOf;
export const usePhysOf = (): PhysOf => useSyncExternalStore(subPhys, getPhys, getPhys);
export const setOnRelationSelect = (f: OnRelationSelect | null) => (hooks.onRelationSelect = f);
export const registerOverlay = (i: OverlayItem) => add(overlays, i);
export const registerKey = (i: KeyHandler) => add(keyHandlers, i);
export const setEntityClick = (f: OnEntityClick | null) => (hooks.entityClick = f);
export const setKeyFlow = (f: KeyFlow | null) => (hooks.keyFlow = f);
export const setRefLabel = (f: RefLabel | null) => (hooks.refLabel = f);

/**
 * 쓰기 멈춤(406c — TP2406c-04): 확장이 지금 로컬 쓰기를 멈춘 이유(시스템 전체 = 조회 전용).
 * guard()가 이 값을 보고 막고(토스트 msg), 편집 단추는 흐리게 한다. get()은 같은 상태면 같은 객체를 돌려준다.
 * 중복 속성 해소 창은 쓰기를 막지 않는다 — 아래 저장 미룸(SaveDefer, F-1770).
 */
export interface Hold {
  msg: string;
}
export interface HoldSource {
  get(): Hold | null;
  subscribe(f: () => void): () => void;
}
let holdSrc: HoldSource | null = null;
export const setHold = (s: HoldSource | null) => (holdSrc = s);
export const holdNow = (): Hold | null => holdSrc?.get() ?? null;
/** 쓰기 멈춤(조회 전용 · 저장 대기)이 풀릴 때까지 — 멈춤이 없으면 바로(TP2406c-R1-01) */
export function waitHold(): Promise<void> {
  const src = holdSrc;
  if (!src || !src.get()) return Promise.resolve();
  return new Promise((res) => {
    const off = src.subscribe(() => {
      if (src.get()) return;
      off();
      res();
    });
  });
}
const noSub = () => () => {};
const noHold = () => null;
export const useHold = (): Hold | null => useSyncExternalStore(holdSrc?.subscribe ?? noSub, holdSrc?.get ?? noHold, holdSrc?.get ?? noHold);

/**
 * 저장 미룸(F-1770 — 중복 속성 해소 창이 열림): 쓰기는 막지 않고 저장만 미룬다. 머리 저장 상태는 save 글,
 * 화면은 세션 deferSave로 서버 송신을 멈췄다가 풀리면 한 번에 보낸다(목업 model.html 417 holdSave · 977 close). get()은 같은 상태면 같은 객체.
 */
export interface SaveDefer {
  save: string;
}
export interface SaveDeferSource {
  get(): SaveDefer | null;
  subscribe(f: () => void): () => void;
}
let deferSrc: SaveDeferSource | null = null;
export const setSaveDefer = (s: SaveDeferSource | null) => (deferSrc = s);
const noDefer = () => null;
export const useSaveDefer = (): SaveDefer | null => useSyncExternalStore(deferSrc?.subscribe ?? noSub, deferSrc?.get ?? noDefer, deferSrc?.get ?? noDefer);
