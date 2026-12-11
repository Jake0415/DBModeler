/**
 * 모델 트리 ↔ 화면 다리(T-P2-406g) — 목업 app.js 3268 ~ 3380 · model.html 3359 ~ 3370.
 * - 트리 객체 명령은 먼저 지금 화면에 건넨다(setTreeHandler로 등록한 화면 — 모델 화면). 받지 않으면 이 탭의 sessionStorage에
 *   한 번 쓰는 표(사용자 · 영역 · 시각)로 남기고 모델 화면으로 간다 — 주소로는 넘기지 않는다(링크 · 북마크가 편집하지 않게).
 *   모델 화면은 도착해서 15초 안 · 같은 사용자 · 같은 영역이면 한 번만 실행한다(BH-model-417).
 * - 트리 자료(지금 연 영역의 엔터티 · 보기 · 선택)는 모델 화면이 publishTree로 올리고 트리가 구독한다.
 * - 왼쪽 열 [모델 | 사전] 탭 상태 · 사전 탭 자리(포털 대상)도 여기서 나눈다.
 */
import { useSyncExternalStore } from 'react';
import type { EntitySnap } from '@neodb/model-doc';
import { sessionEnds } from '../session/sessionExit';

export const TREE_CMD_KEY = 'neodb-tree-cmd';
export const TREE_CMD_TTL = 15_000;

/** 대상은 위치가 아니라 이름으로 다시 찾는다(akey = 속성 이름 · 물리명, rkey = 관계 두 끝) */
export interface TreeCmd {
  cmd: string;
  area: string;
  kind?: string;
  id?: string | null;
  /** 트리 행의 속성 id(같은 작업본에서 대상을 정확히 고름 — TP2406g-02) */
  aid?: string | null;
  akey?: { n: string; p: string } | null;
  rkey?: { f: string; t: string } | null;
  /** 관계 id(같은 작업본 — 두 끝이 같은 관계가 여럿일 때) */
  rid?: string | null;
  view?: string | null;
  /** 지운 항목 묶음(되살리기 · 완전히 지우기) */
  grp?: string | null;
}
interface Stashed extends TreeCmd {
  at: number;
  user: string;
}

const session = (): Storage | null => {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
};

/** 다른 화면에서 고른 명령을 이 탭에 남긴다 */
export function stashTreeCmd(cmd: TreeCmd, user: string, now = Date.now(), store: Storage | null = session()): void {
  try {
    store?.setItem(TREE_CMD_KEY, JSON.stringify({ ...cmd, at: now, user } satisfies Stashed));
  } catch {
    /* 남기지 못하면 명령은 버린다 — 모델 화면은 그냥 열린다 */
  }
}

/** 도착 때 한 번 — 읽으면 바로 지운다. 15초 안 · 같은 사용자 · 같은 영역일 때만 돌려준다 */
export function takeTreeCmd(o: { user: string; area: string; now?: number }, store: Storage | null = session()): TreeCmd | null {
  let raw: string | null = null;
  try {
    raw = store?.getItem(TREE_CMD_KEY) ?? null;
    store?.removeItem(TREE_CMD_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  let t: Stashed | null = null;
  try {
    t = JSON.parse(raw) as Stashed;
  } catch {
    return null;
  }
  const now = o.now ?? Date.now();
  if (!t || t.user !== o.user || t.area !== o.area || typeof t.at !== 'number' || now - t.at >= TREE_CMD_TTL || now < t.at) return null;
  const { at: _a, user: _u, ...cmd } = t;
  return cmd;
}

/* ---------- 트리 → 화면 ---------- */
export type TreeEvent =
  | { type: 'select'; area: string; kind: 'entity' | 'attr' | 'view' | 'term' | 'dom' | 'rel' | 'cons'; id: string | null; aid?: string | null; view?: string | null; term?: string | null; rel?: string | null; fit?: boolean; /** 지금 보기에 없으면 전체 보기로 바꿔 연다(최근 연 엔터티 F-1138 · 패널 미준수 엔터티 BH-model-244) */ jump?: boolean }
  | { type: 'cmd'; cmd: TreeCmd }
  | { type: 'highlight'; area: string; ents: string[]; msg: string; whole?: boolean }
  | { type: 'drag'; on: boolean };
/** 화면이 받았으면 true */
type Handler = (ev: TreeEvent) => boolean;
let handler: Handler | null = null;
export function setTreeHandler(h: Handler | null): void {
  handler = h;
}
export function sendTree(ev: TreeEvent): boolean {
  return handler ? handler(ev) : false;
}

/* ---------- 화면 → 트리(자료 · 탭 · 사전 자리) ---------- */
export interface TreeRel {
  from: string;
  to: string;
  id?: string;
  name?: string;
  kind?: string;
  /** FK가 없는 이유(물리 성립 판정 — 없으면 null · FK 제외 관계도 null) */
  miss?: string | null;
  /** FK를 만들지 않기로 한 관계 */
  noFk?: boolean;
  /** 자식 쪽 FK 속성 id(속성 메뉴 ‘식별자(PK)로 지정’ 흐림 — 목업 3331) */
  fkAttrs?: readonly string[];
}
export interface TreeData {
  area: string;
  areaName: string;
  entities: readonly EntitySnap[];
  /** 관계 두 끝(사용처 강조) · 트리 ‘관계’ 묶음 행(id · 이름 · 종류 · FK 누락 이유 — 목업 app.js 3059 · 3336) */
  rels: readonly TreeRel[];
  /** 논리 · 물리 · 통합(물리 보기는 ‘관계 (FK)’ · ‘제약조건’ 묶음 — app.js 3067 ~ 3075) */
  mode?: 'L' | 'P' | 'A';
  /** 물리 보기 제약 행(PK · FK · UK — 이름은 명명 템플릿) */
  cons?: readonly { kind: 'PK' | 'FK' | 'UK' | 'IX'; name: string; ent: string }[];
  /** 지운 항목 묶음(편집 역할이 없으면 null — 목업 3079 · R-17) */
  trash?: readonly { grp: string; label: string; count: string; at: string }[] | null;
  views: readonly { id: string; name: string; count: number }[];
  viewId: string;
  /** 지금 보기에서 숨긴 관계(메뉴 ‘관계선 다시 보이기’ — BH-model-408) */
  hiddenRels?: ReadonlySet<string>;
  /** 참조 원본 영역 → 마지막 확정 판(메뉴 ‘갱신’ — BH-model-407) */
  refLatest?: ReadonlyMap<string, number | null>;
  /** 엔터티 id → 들어 있는 보기 id */
  inView: ReadonlySet<string>;
  selected: string | null;
  /** 선택한 엔터티 안의 속성 — 있으면 트리가 그 엔터티를 펼쳐 속성 행을 고른다(목업 app.js 3429 ~ 3431). 없으면 엔터티 행 */
  selectedAttr?: string | null;
  /** 편집 명령을 흐리게 하는 이유(null = 편집 가능 · 'hidden' = 역할 없음) */
  editWhy: string | null | 'hidden';
  /** 올린 사용자 — 모델 화면을 떠나도 남는 행은 이 사용자에게만 보인다 */
  user: string;
  /**
   * DDL · 산출물 화면이 지금 보이는 버전 — 사본(버전 + 해시) · null = 작업본. 트리가 그 버전을 서버에서 읽는다(BH-ddl-026).
   * 다른 화면이 올린 자료에는 없다(undefined)
   */
  basis?: { ver: number; hash: string } | null;
  /** 영역의 시스템 코드 — 남은 행을 그릴 때 지금 조회 범위(model.view)를 다시 본다(TP2406g-R1-01) */
  system: string;
}
interface BridgeState {
  /** 마지막으로 연 영역의 트리 자료 — 모델 화면을 떠나도 남아 다른 화면 트리에서도 명령을 고를 수 있다(TP2406g-03) */
  data: TreeData | null;
  /** 모델 화면이 지금 열려 있나(사전 탭 · 화면 연동은 열려 있을 때만) */
  onPage: boolean;
  tab: 'm' | 'd';
  /** 탭을 바꿀 때 [사전] 검색창에 초점을 줄지 — 사용자가 탭을 누름 = true, 화면이 앞 상태로 되돌림(표 보기 닫기 등) = false(목업 closeGrid 1591 · 1592 — 포커스는 열기 전 위치로) */
  tabFocus: boolean;
  /** 사전 탭 검색어 요청(번호가 바뀌면 화면이 받아 쓴다) */
  dictQ: { q: string | null; focus: boolean; n: number };
  dictHost: HTMLElement | null;
  /** 트리를 펼쳐 달라는 요청 번호 */
  expand: number;
  /** 자료를 올린 때의 세션 종료 세대(sessionEnds) — 그 뒤 세션이 끝났으면 남은 행을 그리지 않는다(TP2406g-R1-01) */
  gen: number;
}
let state: BridgeState = { data: null, onPage: false, tab: 'm', tabFocus: true, dictQ: { q: null, focus: false, n: 0 }, dictHost: null, expand: 0, gen: 0 };
const subs = new Set<() => void>();
const set = (p: Partial<BridgeState>) => {
  state = { ...state, ...p };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
export const useTreeBridge = (): BridgeState => useSyncExternalStore(subscribe, () => state, () => state);
export const bridgeState = (): BridgeState => state;
export const publishTree = (data: TreeData | null): void => set(data ? { data, onPage: true, gen: sessionEnds() } : { data: null, onPage: false, tab: 'm' });
/** 이 세션에서 올린 자료인가 — 로그아웃 · 401 · 변경 전용 세션 처리 뒤에는 아니다 */
export const treeDataLive = (): boolean => state.gen === sessionEnds();
/** 세션이 바뀜(로그인 성공) — 남은 트리 자료와 이어받을 명령을 비운다(TP2406g-R1-01) */
export function clearTree(store: Storage | null = session()): void {
  try {
    store?.removeItem(TREE_CMD_KEY);
  } catch {
    /* 지우지 못해도 이어받기는 사용자 · 영역 · 15초로 다시 거른다 */
  }
  set({ data: null, onPage: false, tab: 'm' });
}
/** 모델 화면을 떠남 — 객체 행은 남기고 사전 탭만 닫는다 */
export const leaveTree = (): void => set({ onPage: false, tab: 'm' });
export const setTreeTab = (tab: 'm' | 'd', o: { focus?: boolean } = {}): void => set({ tab, tabFocus: o.focus ?? true });
export const setDictHost = (el: HTMLElement | null): void => {
  if (state.dictHost !== el) set({ dictHost: el });
};
/** 왼쪽 열 사전 탭을 열고(접혀 있으면 펼침) 검색어를 넣는다(BH-model-070 · 389) */
export function openDictTab(q: string | null, focus: boolean): void {
  set({ tab: 'd', dictQ: { q, focus, n: state.dictQ.n + 1 }, expand: state.expand + 1 });
}
