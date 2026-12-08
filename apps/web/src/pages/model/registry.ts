/**
 * 모델 화면 확장 자리 — 도구 막대 · 안내 띠 · 왼쪽 칸 · 우측 패널 종류 · 엔터티 패널 탭을 등록 목록(배열 + 컴포넌트)으로 둔다.
 * 406c(관계 도구 · 논리/물리/통합 · 시스템 전체 · 게이트 A 띠 · 관계/제약 탭)와 406g(표 · 다이어그램 보기 · 사전 칸)는
 * 새 파일에서 register*()를 부르고 `ext/index.ts`에 import 한 줄만 더한다(같은 파일 동시 수정 최소화).
 * 순서(order): 도구 막대 10 선택 · 20 엔터티 · 30 관계(406c) · 40 메모 · 50 보기/논리·물리(406c · 406g) · 60 자동 배치 · 70 시스템 전체(406c) · 80 보기 고르기(406g) · 90 되돌리기 · 다시 실행.
 */
import type { ComponentType, ReactNode } from 'react';
import type * as Y from 'yjs';
import type { AttrSnap, EntitySnap, LiveItems, RelationSnap } from '@neodb/model-doc';
import type { Area, Me, System } from '@neodb/api-client';
import type { ModelSession, SessionState } from './collabPort';
import type { EditAccess } from './modelRules';
import type { Layout } from './canvas/toFlow';
import type { GApi } from './views/gApi';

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
  /** 자동 배치 계산 중 */
  layoutBusy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  actions: ModelActions;
  /** 표 보기 · 다이어그램 보기 · 작은 창(406g) */
  g: GApi;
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
export const hooks: { keyOps: KeyOps; physOf: PhysOf; onRelationSelect: OnRelationSelect | null } = { keyOps: defaultKeyOps, physOf: defaultPhysOf, onRelationSelect: null };

const add = <T extends { id: string; order: number }>(list: T[], item: T) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list.splice(i, 1, item);
  else list.push(item);
  list.sort((a, b) => a.order - b.order);
};
export const registerToolbar = (i: ToolbarItem) => add(toolbarItems, i);
export const registerBanner = (i: BannerItem) => add(bannerItems, i);
export const registerPanel = (i: PanelKind) => add(panelKinds, i);
export const registerEntityTab = (i: EntityTab) => add(entityTabs, i);
export const registerLeft = (i: LeftSlot) => add(leftSlots, i);
export const setKeyOps = (k: KeyOps) => (hooks.keyOps = k);
export const setPhysOf = (f: PhysOf) => (hooks.physOf = f);
export const setOnRelationSelect = (f: OnRelationSelect | null) => (hooks.onRelationSelect = f);
