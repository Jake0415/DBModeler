/**
 * 406g 연결 훅 — 모델 화면(ModelPage)이 부른다. 다이어그램 보기 · 표 보기 · 작은 창 · 왼쪽 사전 탭 · 트리 연동 · 끌어 놓기 · 트리 명령 이어받기를 한곳에.
 * - 보기: ?view= → 이 사용자 · 영역의 마지막 보기(neodb-model-view-<사용자>-<영역>) → 전체(BH-model-011 · 115).
 * - 표 보기: [표] · Ctrl+F(트리 안 제외 — 227) · 트리 ‘표 보기 · 일괄 편집’. 열 때 사전 탭이면 모델 탭으로(사전 칸 접힘), 닫으면 되돌리고 초점은 연 곳(없으면 [다이어그램]) — 369 · 370.
 * - 끌어 놓기: 사전 용어 → 엔터티 위(075 ~ 077) · 트리 엔터티 → 캔버스(392 ~ 394) · 다른 영역 엔터티 = 참조로 가져오기(T-P5-105 · 395 ~ 398 · BH-_shell-103).
 * - 다른 영역으로 옮기기 창(T-P5-105 · 419 ~ 425 · 510) · 트리 ‘지금 영역(<영역>)에 참조 추가’(415)도 여기서 연다.
 * - 모든 편집은 실행 순간 guard(406 규칙). 쓰기는 406 edits(엔터티 · 속성) · viewOps(views 맵)만.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import type * as Y from 'yjs';
import { liveItems, snapshotExtraOf, type LiveItems } from '@neodb/model-doc';
import type { ApiClient, Area, DictSearchItem, Me } from '@neodb/api-client';
import { canUser } from '@neodb/rules';
import { meToActor, rulesCtxFor } from '../../../session/access';
import type { ToastAction } from '../../../shell/Toast';
import { ENT_MIME } from '../../../shell/ModelObjTree';
import { judgedByName, judgedKey, judgedWaiting, withJudged, type Judged } from '../../../shell/objTreeRows';
import { noteRecent } from '../../../shell/recentEnts';
import { JUDGE_NAMES_MAX } from '@neodb/domain';
import { judgeNames, listStdAll } from '../../standardize/port';
import { bridgeState, leaveTree, openDictTab, publishTree, setTreeHandler, setTreeTab, takeTreeCmd, useTreeBridge, type TreeEvent } from '../../../shell/treeCmdBus';
import { josa } from '../../system/areaRules';
import { useAreas } from '../../system/useCatalog';
import type { CanvasHandle } from '../canvas/Canvas';
import { hiddenIn, unspreadPos, type Layout, type Spread } from '../canvas/toFlow';
import { activeTerm, domainOfTerm } from '../dictPort';
import * as ed from '../edits';
import type { EditAccess } from '../modelRules';
import { treeCons, treeRels } from '../phys/physView';
import { makeFk } from '../relations/flows';
import { live as relLive, relState, setRel } from '../relations/relStore';
import { areaNameOf, refreshRef, useLatestOf } from '../refs/refs';
import { addRef } from '../refs/refImport';
import { MoveEntityDialog } from '../move/MoveEntityDialog';
import { movedText } from '../move/movePort';
import { startRelTool } from '../toolbar/RelTool';
import { countText, delGroups } from '../trash/groups';
import { runTreeCmd, type TreeCmdDeps } from '../treeCmd';
import { AttrGrid, JUDGE_TO_S } from '../grid/AttrGrid';
import { docSigs, type SaveSeq } from '../grid/gridModel';
import { DictTab, TERM_MIME } from '../dict/DictTab';
import { termAttrInput } from '../dict/dictModel';
import type { GApi, ViewAsk } from './gApi';
import { ViewPop } from './ViewPop';
import { inView, initialView, isUserView, itemsInView, viewKey, viewList } from './viewModel';
import * as vo from './viewOps';

const jr = (w: string, p: '을/를' | '은/는') => josa(w, p).slice(w.length);
const ATTR_KEYS = { up: { key: 'ArrowUp', alt: true }, down: { key: 'ArrowDown', alt: true }, pk: { key: ' ', alt: false }, delete: { key: 'Delete', alt: false } } as const;
/** 패널이 그려질 때까지(최대 20프레임) 기다렸다가 한 번 — 트리 명령이 패널의 같은 단추 · 행을 쓴다 */
function whenReady<T>(find: () => T | null | undefined, run: (t: T) => void, left = 20): void {
  requestAnimationFrame(() => {
    const t = find();
    if (t) return run(t);
    if (left > 0) whenReady(find, run, left - 1);
  });
}
/** 패널의 탭을 연다(트리 관계 · 제약 행 — BH-model-387) */
const openTab = (id: string) => whenReady(() => document.getElementById(`rpt-${id}`), (b) => b.getAttribute('aria-selected') !== 'true' && b.click());
const ALL = ed.ALL_VIEW;
export const HL_MS = 2400;
const TRASH_GONE = '지운 항목을 찾지 못했습니다 — 이미 되살렸거나 완전히 지웠습니다';

const readStore = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

/** 지금 보기(주소 → 기억 → 전체) · 고르기(기억) — 편집기 앞쪽에서 부른다 */
export function useViewState(uid: string, areaId: string, items: LiveItems) {
  const loc = useLocation();
  const key = viewKey(uid, areaId);
  const [chosen, setChosen] = useState<string>(() => new URLSearchParams(loc.search).get('view') ?? readStore(key) ?? ALL);
  const viewId = initialView(items, chosen, null);
  const setViewId = (id: string) => {
    setChosen(id);
    try {
      localStorage.setItem(key, id);
    } catch {
      /* 기억하지 못해도 보기는 바뀐다 */
    }
  };
  return { viewId, setViewId };
}

export interface GDeps {
  me: Me;
  today: string;
  area: Area;
  api: ApiClient;
  doc: Y.Doc;
  items: LiveItems;
  layout: Layout;
  /** 지금 화면에 그려진 통합 배율(노드 자리를 계산한 그 값 — TPG6F01-R3-01) */
  spread: Spread;
  /** 저장 상태(ACK 순번 · 확인 대기) — 표 보기 판정 갱신 여부(TPG6F08-R1-07) */
  save?: SaveSeq;
  access: EditAccess;
  selected: string | null;
  /** 선택한 속성(캔버스 · 표 · 상세) — 모델 트리가 그 엔터티를 펼쳐 속성 행을 고른다(목업 app.js 3424 ~ 3433, BH-model-264) */
  selAttr?: string | null;
  viewId: string;
  setViewId(id: string): void;
  canvas: RefObject<CanvasHandle | null>;
  guard(): boolean;
  toast(text: string, type?: 'success' | 'info' | 'danger', actions?: ToastAction[]): void;
  edited(text: string, more?: ToastAction[]): void;
  /** 방금 한 편집의 [실행 취소](안내 토스트에 붙일 때) */
  undoAct(): ToastAction;
  select(id: string | null): void;
  selectAttr(aid: string | null): void;
  openPanel(): void;
  setTool(t: 'entity'): void;
  startAttr(eid: string): void;
  renameEnt(id: string): void;
  renameAttr(eid: string, aid: string): void;
  askDelete(id: string): void;
  /** 지운 항목 패널(트리 ‘지운 항목’ — 512 ~ 514) */
  openTrash(): void;
  /** 사전 패널 [후보 등록] */
  onCand(word: string): void;
  /** 서버 저장이 확인됐나 — 연결이 끊겼거나 저장 대기 편집이 있으면 false(옮기기 510) */
  saved(): boolean;
  /** 되돌리기 기록 비우기(옮기기는 되돌리기 경계 — 목업 3494) */
  clearUndo(): void;
}

/** 트리 표준 판정 다시 읽기 — 판정 worker가 따라올 때까지(표 보기 JUDGE_POLL_MS · F-769와 같은 간격 · 횟수) */
const TREE_JUDGE_POLL_MS = 3_000;
const TREE_JUDGE_TRIES = 5;
/** 트리 도메인 이름을 한꺼번에 읽는 수 — 넘으면 나눠 받는다(F-815) */
const TREE_DOM_CHUNK = 20;

/**
 * 트리 판정 재조회 간격 — 판정을 기다리는 속성이 있으면 3초, 아니면 멈춤.
 * 상한(TREE_JUDGE_TRIES)은 성공한 조회(dataUpdateCount)와 실패한 조회(errorUpdateCount)를 함께 센다 —
 * 재조회가 계속 예외로 끝나도 5회 뒤 멈춘다(TPG6F36-R1-01). 열쇠(판정 입력)가 바뀌면 새 질의라 다시 센다.
 */
export function treeJudgePoll(st: { data?: unknown; dataUpdateCount: number; errorUpdateCount: number }, waiting: () => number): number | false {
  if (!st.data) return false;
  if (st.dataUpdateCount + st.errorUpdateCount >= TREE_JUDGE_TRIES) return false;
  return waiting() > 0 ? TREE_JUDGE_POLL_MS : false;
}

export function useModelG(d: GDeps) {
  const L = useRef(d);
  L.current = d;
  const { items, viewId, access } = d;
  const canEdit = access.state === 'show';
  const [grid, setGrid] = useState(false);
  const [ask, setAsk] = useState<ViewAsk | null>(null);
  // 끄는 중 표시 — 사전 용어 = #cv.dropping, 트리 엔터티 = #cv.placing(목업 model.html 3240 · model.css 231)
  const [drop, setDrop] = useState<false | 'dict' | 'tree'>(false);
  const [live, setLive] = useState('');
  // 다른 영역으로 옮기기 창 — 연 곳(트리 행 · 캔버스)으로 닫을 때 포커스(425)
  const [moveAsk, setMoveAsk] = useState<{ id: string; name: string; back: HTMLElement | null } | null>(null);
  const nav = useNavigate();
  const gridFrom = useRef<HTMLElement | null>(null);
  const tabWas = useRef<'m' | 'd'>('m');
  const br = useTreeBridge();
  const views = useMemo(() => viewList(items), [items]);
  // 트리 ‘표준 용어 · 도메인’ 묶음의 표준 상태 = 서버 판정(std-align) 우선 — 가져온 모델은 문서 표시가 없다(BH-model-389 · 390, objTreeRows withJudged).
  // 속성 이름 · 물리명이 바뀌면 다시 읽고, 판정 worker가 아직 못 따라온 속성이 있으면 3초마다 몇 번 더 읽는다(표 보기 JUDGE_POLL_MS와 같은 방식).
  const own = useMemo(() => items.entities.filter((e) => !e.ref).flatMap((e) => e.attrs.map((a) => `${e.id}/${a.id}/${a.name}/${a.phys ?? ''}`)), [items]);
  // 지금 문서 속성의 판정 입력 지문(표 보기 AttrGrid와 같은 함수) — 판정은 이 지문(없으면 이름)이 같을 때만 입힌다(TPG6F36-01)
  const sigNow = useMemo(() => docSigs(items, snapshotExtraOf(d.doc)), [items, d.doc]);
  const sigKey = useMemo(() => [...sigNow].map(([k, v]) => `${k}:${v}`).sort().join('|'), [sigNow]);
  const stdQ = useQuery<ReadonlyMap<string, Judged>>({
    // 열쇠 = 판정 입력(이름 · 물리명 · 지문) — 바뀌면 새로 읽고 재조회 상한(TREE_JUDGE_TRIES)도 다시 센다(무한 폴링 없음)
    queryKey: ['std-align', 'tree', d.area.id, d.area.version.ver, own.join('|'), sigKey],
    enabled: !!d.area.id && own.length > 0,
    staleTime: 10_000,
    // 판정이 없거나 입력이 지금과 다른 속성(이름을 바꾼 뒤 worker가 아직 못 따라옴)이 있으면 3초마다 한도 안에서 다시 읽는다
    // 상한은 실패한 조회도 센다(TPG6F36-R1-01 — 재조회가 계속 예외여도 폴링이 멈춘다)
    refetchInterval: (q) => treeJudgePoll(q.state, () => judgedWaiting(L.current.items.entities, q.state.data, sigNow)),
    queryFn: async ({ signal }) => {
      const ver = d.area.version.ver;
      const r = await listStdAll(d.api, d.area.id, ver, {}, signal);
      const listed = r.ok ? r.data.items.filter((x) => x.kind === 'attr') : [];
      // 판정 열쇠 → (상태, 사전 도메인 id) — 도메인 이름은 아래에서 한 번씩만 읽는다(트리 ‘도메인’ 묶음 — 목업 app.js 3343)
      const raw = new Map<string, { s: string; dom: string | null; sig?: string; name: string }>();
      if (listed.length)
        for (const x of listed) {
          // 판정한 입력(행 지문 sig · 이름) — 지금 문서와 다르면 입히지 않는다(TPG6F36-01)
          const sig = (x as { sig?: string }).sig;
          raw.set(judgedKey(x.entityId, x.itemId), { s: x.s, dom: x.s === 'ok' ? x.domainId : null, name: x.name, ...(sig ? { sig } : {}) });
        }
      else {
        // 판정 목록을 아직 짓는 중(빈 목록) — 표 보기와 같이 이름 판정으로(AttrGrid · std-align judge)
        const ents = L.current.items.entities;
        const names = [...new Set(ents.filter((e) => !e.ref).flatMap((e) => e.attrs.filter((a) => !a.s).map((a) => a.name)))];
        const byName = new Map<string, string>();
        const domOf = new Map<string, string | null>();
        for (let i = 0; i < names.length && i < JUDGE_NAMES_MAX * 40; i += JUDGE_NAMES_MAX) {
          const j = await judgeNames(d.api, d.area.id, ver, names.slice(i, i + JUDGE_NAMES_MAX).map((name) => ({ name })), signal);
          if (!j.ok) break;
          for (const x of j.data.items) {
            byName.set(x.name, JUDGE_TO_S[x.st] ?? x.st);
            domOf.set(x.name, x.proposal?.domainId ?? null);
          }
        }
        for (const e of ents) for (const a of e.attrs) {
          const k = judgedKey(e.id, a.id);
          const s = judgedByName([e], byName).get(k);
          if (s !== undefined) raw.set(k, { s, dom: s === 'ok' ? (domOf.get(a.name) ?? null) : null, name: a.name });
        }
      }
      const ids = [...new Set([...raw.values()].flatMap((x) => (x.dom ? [x.dom] : [])))];
      const names = new Map<string, string>();
      for (let i = 0; i < ids.length && !signal.aborted; i += TREE_DOM_CHUNK)
        await Promise.all(
          ids.slice(i, i + TREE_DOM_CHUNK).map(async (id) => {
            const g = await d.api.call('dictionaryGetItem', { path: { kind: 'domain', id } }).catch(() => null);
            if (g?.ok && g.data.name) names.set(id, g.data.name);
          }),
        );
      return new Map([...raw].map(([k, x]) => [k, { ...x, dom: x.dom ? (names.get(x.dom) ?? null) : null }] as const));
    },
  });
  const treeEnts = useMemo(() => withJudged(items.entities, stdQ.data, sigNow), [items, stdQ.data, sigNow]);
  // 참조 사본의 원본 새 확정본(트리 ‘갱신 · 원본 v<n> 확정본으로’ — BH-model-407)
  const refAreas = useMemo(() => [...new Set(items.entities.flatMap((e) => (e.ref ? [e.ref.area] : [])))].sort(), [items.entities]);
  const refLatest = useLatestOf(refAreas);
  const refNames = useAreas(d.area.systemCode).data;
  const refNamesRef = useRef(refNames);
  refNamesRef.current = refNames;
  const refKey = refAreas.map((a) => `${a}:${refLatest.get(a) ?? ''}`).join('|');
  const curName = views.find((v) => v.id === viewId)?.name ?? '';

  /* ----- 보기 ----- */
  const setView = (id: string) => {
    const x = L.current;
    // 방금 만든 보기도 열 수 있게 지금 문서에서 확인(화면 값은 다음 그리기에 따라온다)
    const now = liveItems(x.doc);
    const to = id === ALL || isUserView(now, id) ? id : ALL;
    x.setViewId(to);
    closeGrid();
    if (x.selected && !inView(now, to, x.selected)) x.select(null);
    setTimeout(() => x.canvas.current?.fitAll(), 0);
    setLive(`보기 ${viewList(now).find((v) => v.id === to)?.name ?? ''} 열림`);
  };
  const openAsk = (a: ViewAsk) => {
    const x = L.current;
    if (!x.guard()) return;
    if ((a.kind === 'ren' || a.kind === 'del') && a.id === ALL) return x.toast(a.kind === 'ren' ? '전체 보기는 이름을 바꿀 수 없습니다' : '전체 보기는 지울 수 없습니다', 'info');
    if (a.kind === 'place' && viewList(x.items).length < 2) return x.toast('전체 보기 말고 다른 보기가 없습니다 — 먼저 [새 보기]를 만드세요', 'info');
    setAsk(a);
  };
  /** 지금 보기에 놓기(트리에서 끌어 놓기 — 393 · 394) */
  const placeHere = (eid: string, at: { x: number; y: number }) => {
    const x = L.current;
    const e = x.items.entities.find((y) => y.id === eid);
    if (!e) return x.toast('이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다', 'danger');
    if (x.viewId === ALL) {
      x.select(eid);
      x.openPanel();
      return x.toast('전체 보기에는 모든 엔터티가 있습니다 — 다른 보기를 열고 끌어 놓으면 그 보기에 배치됩니다', 'info');
    }
    if (inView(x.items, x.viewId, eid)) {
      x.select(eid);
      x.openPanel();
      return x.toast(`‘${e.name}’${jr(e.name, '은/는')} 이미 이 보기에 있습니다`, 'info');
    }
    if (!x.guard()) return;
    // 통합은 논리 배치를 펼쳐 보인다 — 놓은 자리(펼친 좌표)를 논리 좌표로 저장(목업 299 ~ 305줄, BH-model-393 · TPG6F01-02)
    const to = unspreadPos(at, x.layout, x.spread);
    vo.placeAt(x.doc, x.viewId, eid, to.x, to.y);
    x.select(eid);
    x.openPanel();
    x.edited(`‘${e.name}’${jr(e.name, '을/를')} ‘${viewList(x.items).find((v) => v.id === x.viewId)?.name ?? ''}’ 보기에 배치했습니다 · 엔터티는 하나라 어느 보기에서 고쳐도 같이 바뀝니다`);
  };
  const unplace = (eid: string) => {
    const x = L.current;
    const e = x.items.entities.find((y) => y.id === eid);
    if (!e) return;
    if (x.viewId === ALL) return x.toast('전체 보기에서는 뺄 수 없습니다 — 엔터티를 지우려면 [삭제]를 쓰세요', 'info');
    if (!inView(x.items, x.viewId, eid)) return x.toast('이 보기에 없습니다', 'info');
    if (!x.guard()) return;
    vo.unplace(x.doc, x.viewId, eid);
    if (x.selected === eid) x.select(null);
    x.edited(`‘${e.name}’${jr(e.name, '을/를')} ‘${viewList(x.items).find((v) => v.id === x.viewId)?.name ?? ''}’ 보기에서 뺐습니다 · 엔터티와 관계는 그대로입니다`);
  };

  /** 관계선만 숨기기 · 다시 보이기(목업 hideLine 3250 ~ 3252줄 — BH-model-408). 편집 판정은 명령을 받은 쪽(runTreeCmd)이 했다 */
  const hideLine = (rid: string) => {
    const x = L.current;
    const r = x.items.relations.find((y) => y.id === rid);
    if (!r) return;
    const nm = (id: string) => x.items.entities.find((e) => e.id === id)?.name ?? '';
    const on = vo.toggleHide(x.doc, x.viewId, rid);
    x.toast(`${nm(r.from)} → ${nm(r.to)} 관계선을 ‘${viewList(x.items).find((v) => v.id === x.viewId)?.name ?? ''}’ 보기에서 ${on ? '숨겼습니다 · 관계와 FK는 그대로입니다' : '다시 보입니다'}`, 'info', [x.undoAct()]);
  };

  /* ----- 표 보기 ----- */
  const openGrid = () => {
    if (!grid) {
      const a = document.activeElement;
      gridFrom.current = a instanceof HTMLElement && a !== document.body && !a.closest('#grid') ? a : null;
      tabWas.current = bridgeState().tab;
      if (tabWas.current === 'd') setTreeTab('m');
      setGrid(true);
    } else document.getElementById('g-find')?.focus();
  };
  function closeGrid() {
    setGrid((g) => {
      if (!g) return g;
      // 사전 탭은 상태만 되돌리고 초점은 열기 전 위치로(목업 closeGrid 1591 · 1592 — BH-model-370)
      if (tabWas.current === 'd' && bridgeState().onPage) setTreeTab('d', { focus: false });
      const back = gridFrom.current;
      gridFrom.current = null;
      requestAnimationFrame(() => {
        const t = back && back.isConnected && !back.closest('#vw') ? back : document.querySelector<HTMLElement>('#vw [data-v="erd"]');
        t?.focus();
      });
      return false;
    });
  }
  useEffect(() => {
    document.body.classList.toggle('gridmode', grid);
    // 표가 덮은 캔버스 본체(노드 · 선)는 탭 순서에서 뺀다(TP2406g-05)
    const w = document.getElementById('world');
    w?.toggleAttribute('inert', grid);
    return () => {
      document.body.classList.remove('gridmode');
      w?.removeAttribute('inert');
    };
  }, [grid]);
  // Ctrl+F — 왼쪽 열(트리 · 사전) 안에서는 그쪽이 키를 가진다(BH-model-227)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f' || e.shiftKey || e.altKey) return;
      if ((e.target as Element | null)?.closest?.('.mtree')) return;
      e.preventDefault();
      openGridRef.current();
    };
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, []);
  const openGridRef = useRef(openGrid);
  openGridRef.current = openGrid;

  /* ----- 사전 용어 → 속성(075 ~ 077 · MD-50) ----- */
  const addTerm = async (t: DictSearchItem, eid: string) => {
    const x = L.current;
    const e = x.items.entities.find((y) => y.id === eid);
    if (!e || !x.guard()) return;
    if (e.ref) return x.toast(`‘${e.name}’${jr(e.name, '은/는')} 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
    // 폐기 용어는 약어 · 도메인을 쓰지 않는다 — 406 속성 입력과 같은 규칙(activeTerm · TP2406g-04)
    const at = activeTerm(t);
    const r = at?.domainName ? await domainOfTerm(x.api, at) : ({ ok: true, dt: null } as const);
    const y = L.current;
    if (!y.guard()) return; // 기다리는 사이 잠겼거나 권한이 회수됐으면 쓰지 않는다
    if (!y.items.entities.some((z) => z.id === eid)) return y.toast('이 객체를 찾지 못했습니다 — 이름이 바뀌었거나 삭제됐습니다', 'danger');
    // 도메인 조회 실패 — 타입 빈 속성을 만들지 않고 다시 시도할 수 있게(406 TP2406R1-03과 같은 처리)
    if (!r.ok) return y.toast(`‘${t.name}’ 용어의 도메인을 읽지 못해 속성을 추가하지 않았습니다 — 다시 시도하세요`, 'danger', [{ label: '다시 시도', fn: () => void addTerm(t, eid) }]);
    const aid = ed.addAttribute(y.doc, eid, at ? termAttrInput(at, r.dt) : { name: t.name, phys: '', dom: null, pk: false, nn: false });
    y.select(eid);
    y.openPanel();
    y.selectAttr(aid);
    if (at) y.toast(`‘${t.name}’${jr(t.name, '을/를')} ${e.name}에 속성으로 추가했습니다 · ${t.abbr}`, 'success');
    else y.toast(`‘${t.name}’ 용어는 폐기돼 약어 · 도메인 없이 이름만 추가했습니다 — 미준수로 집계됩니다`, 'info');
  };

  /* ----- 트리 연동 ----- */
  const highlight = (ids: string[]) =>
    ids.forEach((id) => {
      const n = document.getElementById(`n-${id}`);
      if (!n) return;
      n.classList.add('thl');
      setTimeout(() => n.classList.remove('thl'), HL_MS);
    });
  const focusEnt = (id: string) => {
    const x = L.current;
    if (!inView(x.items, x.viewId, id)) setView(ALL);
    x.select(id);
    setTimeout(() => L.current.canvas.current?.center(id), 0);
  };
  /** 참조 가져오기 — 트리 끌어 놓기 · 트리 메뉴 · 시스템 전체 ERD 공통 카드(refImport.addRef 하나) */
  const importRef = (src: string, id: string, o: { at?: { x: number; y: number }; card?: boolean } = {}): Promise<string | null> => {
    const x = L.current;
    // 놓을 때의 표기 · 배율을 잡아 둔다 — 조회 중 보기를 바꿔도 이 값으로 변환(TP5105-11)
    const lay = x.layout, sp = x.spread;
    return addRef(
      src,
      id,
      {
        api: x.api,
        doc: x.doc,
        here: x.area.id,
        sysAreas: refNamesRef.current ?? [],
        viewId: x.viewId,
        guard: () => L.current.guard(),
        toast: (t, ty, a) => L.current.toast(t, ty, a),
        undoAct: () => L.current.undoAct(),
        focus: (eid) => (focusEnt(eid), L.current.openPanel()),
        select: (eid) => (L.current.select(eid), L.current.openPanel()),
        placeHere,
        inView: (eid) => inView(L.current.items, L.current.viewId, eid),
        // 통합 보기는 펼친 배치로 보인다 — 놓은 자리를 논리 좌표로 한 번만 바꾼다(TP5105-06)
        logical: (p) => unspreadPos(p, lay, sp),
        card: o.card,
      },
      o.at,
    );
  };
  const closeMove = (back: boolean) => {
    const b = moveAsk?.back;
    setMoveAsk(null);
    if (back) setTimeout(() => (b?.isConnected ? b : document.getElementById('cv'))?.focus({ preventScroll: true }), 0);
  };
  const cmdDeps = (): TreeCmdDeps => {
    const x = L.current;
    return {
      items: x.items,
      viewId: x.viewId,
      guard: x.guard,
      toast: (t, ty) => x.toast(t, ty),
      closeGrid,
      openGrid: () => openGridRef.current(),
      setTool: x.setTool,
      focusEnt,
      renameEnt: (id) => setTimeout(() => L.current.renameEnt(id), 0),
      renameAttr: (eid, aid) => setTimeout(() => L.current.renameAttr(eid, aid), 0),
      addAttr: (eid) => setTimeout(() => L.current.startAttr(eid), 0),
      deleteEnt: x.askDelete,
      attrOp: (eid, aid, op) => {
        const y = L.current;
        const e = y.items.entities.find((z) => z.id === eid)!;
        if (e.ref) return y.toast(`‘${e.name}’${jr(e.name, '은/는')} 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
        y.openPanel();
        y.selectAttr(aid);
        // 속성 표의 그 행에 같은 키(Alt+↑↓ · Space · Delete)를 준다 — 확인 띠 · 막힘 문구 · 되돌리기가 속성 표와 한 곳(BH-model-403 · 404)
        const key = ATTR_KEYS[op];
        whenReady(
          () => (document.querySelector<HTMLElement>('#rp #rpt-attrs[aria-selected="false"]')?.click(), document.querySelector<HTMLElement>(`#rp tr[data-a="${CSS.escape(aid)}"]`)),
          (tr) => (tr.focus(), tr.dispatchEvent(new KeyboardEvent('keydown', { key: key.key, altKey: key.alt, bubbles: true, cancelable: true }))),
        );
      },
      newRel: () => {
        const c = relLive.ctx;
        if (c) startRelTool(c);
      },
      relOp: (rid, op) => {
        const y = L.current;
        if (op === 'hideline') return hideLine(rid);
        // 지금 보기에 양 끝 엔터티가 다 있지 않으면 전체 보기로 바꾼 뒤(목업 3352 — curView !== 'all' && !inView → setView('all'))
        const r = y.items.relations.find((z) => z.id === rid);
        if (r && y.viewId !== ALL && (!inView(y.items, y.viewId, r.from) || !inView(y.items, y.viewId, r.to))) setView(ALL);
        if (op === 'mkfk') return void (relLive.ctx && makeFk(relLive.ctx, rid));
        y.select(rid);
        y.openPanel();
        // 관계 패널의 같은 확인 띠(관계 삭제 — relDel) · 유형 단추(식별 전환 미리보기)
        if (op === 'delrel') return setRel({ relDel: rid });
        // M:N 해소 — 관계 패널의 [교차 엔터티로 해소]로(목업 model.html 3383 — 초점만, 실행은 사용자가)
        if (op === 'mn') return whenReady(() => document.querySelector<HTMLElement>('#rp #mn-go'), (b) => b.focus());
        whenReady(
          () => document.querySelector<HTMLElement>('#rp [data-rk][aria-pressed="false"]'),
          (b) => b.click(),
        );
      },
      openTrash: () => L.current.openTrash(),
      trashOp: (grp, op) => {
        const y = L.current;
        if (!delGroups(y.doc, { me: y.me.id }).some((g) => g.grp === grp)) return y.toast(TRASH_GONE, 'info');
        y.openTrash();
        // 지운 항목 패널의 그 묶음 단추 — 편집 판정 · 확인 창 · 문구가 패널과 한 곳
        whenReady(() => document.querySelector<HTMLElement>(`[data-wt${op === 'trestore' ? 'r' : 'p'}="${CSS.escape(grp)}"]`), (b) => b.click());
      },
      setView,
      newView: (copyOf) => openAsk({ kind: 'new', copyOf }),
      renameView: (id) => openAsk({ kind: 'ren', id }),
      deleteView: (id) => openAsk({ kind: 'del', id }),
      placeIn: (eid) => openAsk({ kind: 'place', eid }),
      unplace,
      moveTo: (eid) => {
        const y = L.current;
        const e = y.items.entities.find((z) => z.id === eid);
        if (!e) return;
        if (e.ref) return y.toast(`‘${e.name}’${jr(e.name, '은/는')} 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
        const a = document.activeElement;
        setMoveAsk({ id: e.id, name: e.name, back: a instanceof HTMLElement && a !== document.body ? a : null });
      },
      refreshRef: (eid) => {
        const y = L.current;
        const e = y.items.entities.find((z) => z.id === eid);
        if (!e?.ref) return;
        y.select(eid);
        y.openPanel();
        void refreshRef({ api: y.api, doc: y.doc, eid, me: y.me.id, src: areaNameOf(refNames, e.ref.area), toast: y.toast, guard: () => L.current.guard() });
      },
    };
  };
  const onTree = (ev: TreeEvent): boolean => {
    const x = L.current;
    if (ev.type === 'drag') {
      // 시스템 전체 ERD에서는 표시하지 않는다(목업 3240 cv.dataset.sys)
      setDrop(ev.on && !relState().sys ? 'tree' : false);
      return true;
    }
    // 다른 영역 엔터티의 ‘지금 영역(<영역>)에 참조 추가’(415) — 명령의 영역은 원본 영역
    if (ev.type === 'cmd' && ev.cmd.cmd === 'addref') {
      if (ev.cmd.id) void importRef(ev.cmd.area, ev.cmd.id);
      return true;
    }
    if ((ev.type === 'cmd' ? ev.cmd.area : ev.area) !== x.area.id) return false;
    if (ev.type === 'cmd') {
      runTreeCmd(ev.cmd, cmdDeps());
      return true;
    }
    if (ev.type === 'highlight') {
      const ids = ev.ents.filter((id) => x.items.entities.some((e) => e.id === id));
      highlight(ids);
      x.toast(ev.whole ? ev.msg : `${ev.msg} — 캔버스에 강조했습니다`, 'info');
      return true;
    }
    if (ev.kind === 'view') {
      if (ev.view) setView(ev.view);
      return true;
    }
    if (ev.kind === 'term' || ev.kind === 'dom') {
      openDictTab(ev.term ?? '', false);
      return true;
    }
    const e = ev.id ? x.items.entities.find((y) => y.id === ev.id) : undefined;
    if (!e) return false;
    if (!inView(x.items, x.viewId, e.id)) {
      // 최근 연 엔터티 · 패널 ‘미준수 엔터티’(BH-model-244)는 한 번에 — 전체 보기로 바꿔 연다(F-1138 · 목업 focusEnt 1651). 일반 트리(더블클릭 · ‘맞춤’)는 지금 보기를 지킨다(목업 2924)
      if (ev.jump) {
        focusEnt(e.id);
        x.openPanel();
        return true;
      }
      x.select(e.id);
      x.openPanel();
      if (ev.aid) x.selectAttr(ev.aid);
      x.toast(`‘${e.name}’${jr(e.name, '은/는')} 지금 보기(${viewList(x.items).find((v) => v.id === x.viewId)?.name ?? ''})에 없습니다 — 트리에서 캔버스로 끌어 놓으면 배치됩니다`, 'info', [{ label: '전체 보기에서 열기', fn: () => focusEnt(e.id) }]);
      return true;
    }
    x.select(e.id);
    x.openPanel();
    if (ev.aid) x.selectAttr(ev.aid);
    // 관계 행 → 자식 엔터티의 관계 탭 · 제약 행 → 그 테이블의 제약 탭(목업 app.js 3336 · 3341)
    if (ev.kind === 'rel') openTab('rels');
    if (ev.kind === 'cons') openTab('cons');
    if (ev.fit && !grid) setTimeout(() => L.current.canvas.current?.center(e.id), 0);
    return true;
  };
  const onTreeRef = useRef(onTree);
  onTreeRef.current = onTree;
  useEffect(() => {
    setTreeHandler((ev) => onTreeRef.current(ev));
    return () => setTreeHandler(null);
  }, []);
  // 트리 자료 올리기(캔버스 선택 → 트리 선택 표시 — 391) — 판정은 글자로 비교(매 그리기마다 새 객체라 되풀이하지 않게)
  const editWhy = access.state === 'hidden' ? 'hidden' : access.state === 'dim' ? access.reason : null;
  useEffect(() => {
    const ids = new Set(itemsInView(items, viewId).entities.map((e) => e.id));
    // 물리 보기 제약 행 — 이름은 제약 탭과 같은 consOf(명명 템플릿)
    const sys = relLive.ctx?.system;
    const cons = d.layout === 'P' && sys ? treeCons(items, sys) : [];
    publishTree({
      area: d.area.id,
      areaName: d.area.name,
      entities: treeEnts,
      rels: treeRels(items),
      mode: d.layout === 'P' ? 'P' : d.layout === 'A' ? 'A' : 'L',
      cons,
      trash: editWhy === 'hidden' ? null : delGroups(d.doc, { me: d.me.id }).map((g) => ({ grp: g.grp, label: g.label, count: countText(g.n), at: g.at })),
      views,
      viewId,
      hiddenRels: hiddenIn(items, viewId),
      refLatest,
      inView: ids,
      selected: d.selected,
      selectedAttr: d.selected && d.selAttr ? d.selAttr : null,
      editWhy,
      user: d.me.id,
      system: d.area.systemCode,
    });
  }, [items, treeEnts, viewId, d.selected, d.selAttr, editWhy, views, d.layout, refKey]);
  // 최근 연 엔터티(목업 model.html 819줄 showRP — 참조 · 사본 보기는 기록하지 않음, BH-model-137)
  const recent = d.selected ? items.entities.find((e) => e.id === d.selected && !e.ref) : undefined;
  const snapView = new URLSearchParams(useLocation().search).has('snap');
  useEffect(() => {
    if (recent && !snapView) noteRecent(d.me.id, { area: d.area.id, areaName: d.area.name, system: d.area.systemCode, id: recent.id, name: recent.name });
  }, [recent?.id, snapView]);
  // 떠나도 객체 행은 남긴다 — 다른 화면 트리에서도 명령을 고를 수 있게(사전 탭만 닫힘 · TP2406g-03)
  useEffect(() => () => leaveTree(), []);
  // 다른 화면 트리에서 고른 명령 — 도착해서 한 번(417). 도착 즉시 꺼내(다른 영역 · 다른 사용자 명령은 그 자리에서 버림 — 목업 3367),
  // 실행은 화면이 그려진 뒤. 꺼낸 명령은 ref에 두어 StrictMode의 effect 두 번 실행에서도 잃지 않는다(TP2406g-03)
  const arrived = useRef<ReturnType<typeof takeTreeCmd> | undefined>(undefined);
  useEffect(() => {
    if (arrived.current === undefined) arrived.current = takeTreeCmd({ user: d.me.id, area: d.area.id });
    const t = setTimeout(() => {
      const tk = arrived.current;
      arrived.current = null;
      if (tk) runTreeCmd(tk, cmdDeps(), { arrived: true });
    }, 260);
    return () => clearTimeout(t);
  }, []);

  /* ----- 캔버스 놓기 ----- */
  const SYS_DROP_RO = '시스템 전체 ERD는 조회 전용입니다';
  const isOurs = (ev: DragEvent) => {
    const ty = [...(ev.dataTransfer?.types ?? [])];
    return ty.includes(TERM_MIME) || ty.includes(ENT_MIME);
  };
  const clearDropMark = () => document.querySelectorAll('#cv .drop').forEach((n) => n.classList.remove('drop'));
  const cvDrop = {
    onDragOver: (ev: DragEvent<HTMLDivElement>) => {
      if (!isOurs(ev)) return;
      ev.preventDefault();
      clearDropMark();
      (ev.target as Element).closest?.('[id^="n-"]')?.classList.add('drop');
    },
    onDragLeave: () => clearDropMark(),
    onDrop: (ev: DragEvent<HTMLDivElement>) => {
      if (!isOurs(ev)) return;
      ev.preventDefault();
      setDrop(false);
      clearDropMark();
      const x = L.current;
      const ent = ev.dataTransfer.getData(ENT_MIME);
      if (ent) {
        let t: { area: string; id: string } | null = null;
        try {
          t = JSON.parse(ent) as { area: string; id: string };
        } catch {
          return;
        }
        if (!t) return;
        // 시스템 전체 ERD = 조회 전용(목업 1992줄 — 편집 키 문구와 다른 짧은 문구, BH-model-112)
        if (relState().sys) return x.toast(SYS_DROP_RO, 'info');
        const at = x.canvas.current?.toFlow(ev.clientX, ev.clientY) ?? { x: 40, y: 40 };
        if (t.area !== x.area.id) return void importRef(t.area, t.id, { at });
        return placeHere(t.id, at);
      }
      let term: DictSearchItem | null = null;
      try {
        term = JSON.parse(ev.dataTransfer.getData(TERM_MIME)) as DictSearchItem;
      } catch {
        return;
      }
      const n = (ev.target as Element).closest?.('[id^="n-"]');
      if (!n) return x.toast('엔터티 위에 놓으세요', 'info');
      void addTerm(term, n.id.slice(2));
    },
  };

  /* ----- 그리기 ----- */
  const actor = meToActor(d.me);
  const canRequest = canUser(rulesCtxFor(actor, d.today), actor, 'dict.request');
  const selEnt = d.selected ? items.entities.find((e) => e.id === d.selected) : undefined;
  const g: GApi = { grid, openGrid, closeGrid, views, setView, ask: openAsk, importRef };
  const emptyView = viewId !== ALL && !itemsInView(items, viewId).entities.length;
  const overlay: ReactNode = (
    <>
      {emptyView && !grid && (
        <div className="vempty" id="vempty">
          <b>‘{curName}’ 보기가 비어 있습니다</b>
          <br />
          왼쪽 트리에서 엔터티를 이 캔버스로 끌어 놓으면 배치됩니다.
          <br />
          <span className="caption muted">다른 업무 영역의 엔터티를 끌어 놓으면 참조로 가져옵니다</span>
        </div>
      )}
      {grid && <AttrGrid items={items} layout={d.layout} doc={d.doc} api={d.api} canEdit={canEdit} guard={() => L.current.guard()} toast={(t, ty) => L.current.toast(t, ty)} edited={(t) => L.current.edited(t)} onClose={closeGrid} areaId={d.area.id} ver={d.area.version.ver} save={d.save} />}
      {ask && (
        <ViewPop ask={ask} items={items} viewId={viewId} selected={d.selected} doc={d.doc} uid={d.me.id} guard={() => L.current.guard()} toast={(t, ty, a) => L.current.toast(t, ty, a)} edited={(t) => L.current.edited(t)} undoAct={() => L.current.undoAct()} openTrash={() => L.current.openTrash()} setView={setView} onClose={() => setAsk(null)} />
      )}
      {moveAsk && (
        <MoveEntityDialog
          api={d.api}
          from={d.area.id}
          entity={moveAsk}
          actor={d.me.id}
          canWrite={() => L.current.guard()}
          saved={() => L.current.saved()}
          onCancel={() => closeMove(true)}
          onFail={(t) => (closeMove(true), L.current.toast(t, 'danger'))}
          onMoved={(r, toName) => {
            const y = L.current;
            closeMove(false);
            // 옮기기는 되돌리기 경계(목업 3494 — X-01) · 선택을 풀고 캔버스로
            y.clearUndo();
            y.select(null);
            document.getElementById('cv')?.focus({ preventScroll: true });
            y.toast(movedText(moveAsk.name, toName, r), 'success', [{ label: `${toName} 열기`, fn: () => nav(`/model?area=${encodeURIComponent(r.toAreaId)}&focus=${encodeURIComponent(r.newEntityId)}`) }]);
          }}
        />
      )}
      <div className="sr-only" aria-live="polite" id="view-live">
        {live}
      </div>
    </>
  );
  const portal =
    br.dictHost &&
    createPortal(
      <DictTab
        api={d.api}
        uid={d.me.id}
        areaId={d.area.id}
        areaName={d.area.name}
        selected={selEnt ? { id: selEnt.id, name: selEnt.name, attr: d.selAttr ?? null } : null}
        canRequest={canRequest}
        request={br.dictQ}
        toast={(t, ty, a) => L.current.toast(t, ty, a)}
        guard={() => L.current.guard()}
        onCand={(w) => L.current.onCand(w)}
        onDrag={(on) => setDrop(on ? 'dict' : false)}
        onPick={(t) => {
          const x = L.current;
          if (!x.selected) return x.toast('속성을 추가할 엔터티를 먼저 고르세요 — 캔버스에서 엔터티를 고른 뒤 Enter', 'info');
          void addTerm(t, x.selected);
        }}
      />,
      br.dictHost,
    );
  return { g, overlay, portal, cvDrop, dropping: drop === 'dict', placing: drop === 'tree' };
}
