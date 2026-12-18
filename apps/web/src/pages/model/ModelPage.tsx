/**
 * 모델 화면(SC-31 · /model) — 목업 docs/ux/mockups/model.html. 캔버스 · 엔터티/속성 편집 · IE 표기 · 표시 단계 · 자동 배치 · 300 엔터티.
 * - 영역: ?area= (없거나 모르면 편집할 수 있는 첫 영역, 없으면 첫 영역 — BH-model-001). 범위 밖 = areasGet 403 → 오류 화면(002).
 * - 문서: collabPort로 연 로컬 Y.Doc — 모든 쓰기는 edits.ts(transactAtomic · LOCAL). 실제 서버 연결은 T-P2-406w.
 * - 권한: canUser 하나(modelRules.editAccessOf) + 편집을 시작할 때마다 실행 시점 확인(guard — 426 ~ 433).
 * - ?perf=<n>&rels=<m>: 메모리 생성 모델 · ‘속도 측정 · 저장 안 함’ · window.__perf(첫 그림 · 프레임 시간).
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ReactFlowProvider } from '@xyflow/react';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import * as Y from 'yjs';
import type { Area, DictSearchItem, System, WorkState } from '@neodb/api-client';
import { TYPE_CONFLICT_MSG, type WorkSetSt } from '@neodb/domain';
import { canUser, workRevOf } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { useToast, type ToastAction } from '../../shell/Toast';
import { viewportWidth } from '../../shell/treeMin';
import { useDocTitle } from '../useDocTitle';
import { stdUrl, useStdReturnNote } from '../standardize/pn33';
import { thenStdStep, wantsThenStd } from './thenStd';
import { AreaFail, NEED_VIEW, useAreaSystem } from '../ddl/AreaHead';
import { authRedirect, forbiddenPath } from '../../session/authRedirect';
import { exitState } from '../../session/sessionExit';
import { safeReturnTo } from '../../session/returnTo';
import { CatalogError, areasKey, useSystems } from '../system/useCatalog';
import { josa } from '../system/areaRules';
import { Canvas, type CanvasHandle } from './canvas/Canvas';
import { CANCELLED, layoutDoneText, layoutEngine, runLayout, type LayoutEngine } from './canvas/layout';
import { NodeActionsContext, type NodeActions } from './canvas/nodeCtx';
import { useSysSet } from './panel/useSysSet';
import { LibraryHost } from './panel/W2Library';
import { PENDING, positionsOf, snap, spreadPos, spreadScope, tellSpreadMove, toFlow, unspreadPos, useSpread, type Layout } from './canvas/toFlow';
import { readCvDensity, type LodSel } from './canvas/lod';
import { LOCAL, REF_REFRESH, collabPort, memoryPort, sessionName, type ModelSession, type Participant } from './collabPort';
import { DeleteEntityDialog } from './DeleteEntityDialog';
import { createAttrQueue, type AttrJob } from './attrQueue';
import { activeTerm, domainOfTerm, pendingEntityTerm, searchDict, searchTermsForAttr, termAppliedText, type DomainType } from './dictPort';
import { PhysPreviewOn } from './dict/physPreview';
import { dictSig } from './dict/dictModel';
import { PrivacyContext, useDomainSecurity } from './privacy/domainSecurity';
import { createDocView, type DocView } from './docView';
import * as ed from './edits';
import { registerModelExtensions } from './ext';
import { useErdExport } from './export/useErdExport';
import { DEMO_RO, ModelHead, demoOf, type WorkHead } from './ModelHead';
import { useModelCands, type ModelCands } from './cand/useModelCands';
import { attrRegisteredText, dictPlace, registeredText } from './cand/waiting';
import { CompBar, compOf, jumpBad } from './CompBar';
import { STEP_NAME } from '../approvals/apprRules';
import { BannerBox } from './BannerBox';
import { CATALOG_KEY } from '../system/useCatalog';
import {
  WORK_ASK,
  WORK_DONE_ASK,
  WORK_FAIL,
  WORK_PENDING,
  WORK_UNDO_FAIL,
  WORK_UNDONE,
  WORK_UNDONE_EDIT,
  isServerPending,
  isWorkDone,
  needsWorkSync,
  syncAfterAck,
  workAskBody,
  workBadge,
  workButton,
  workDoneText,
  workDoneToast,
  workFailure,
} from './workRules';
import { NEED_MODEL, editAccessOf, lockToast, parseModelSearch, runtimeBlock } from './modelRules';
import { makePerfSnapshot } from './perfModel';
import { RightPanel } from './panel/RightPanel';
import { arrangeBanners, bannerItems, holdNow, waitHold, hooks, keyHandlers, overlays, toolbarItems, useSaveDefer, type ModelActions, type ModelCtx, type Tool } from './registry';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { CheckPanel } from '../model-confirm/CheckPanel';
import { ConfirmPanel } from '../model-confirm/ConfirmPanel';
import { SNAP_RO, confirmHostOf, snapOf } from '../model-confirm/host';
import { useConfirmCtl } from '../model-confirm/useConfirmCtl';
import { ReviewStat } from '../model-confirm/ReviewStat';
import { sourceKey, useDocSource } from '../model-confirm/docSource';
import { markHidden } from '../model-confirm/hiddenGate';
import { identityEpochNow } from '../../session/sessionIdentity';
import { useModelG, useViewState } from './views/useModelG';
import { drawnItems, itemsInView } from './views/viewModel';
import { liveItems, snapshotExtraOf } from '@neodb/model-doc';
import { openDictTab } from '../../shell/treeCmdBus';
import { pkFollow } from './panel/AttrTab';
import { attachKeep, type Keeper } from './recover/keep';
import { LeaveGuard, postDiscardLeave } from './recover/leave';
import { useRecoverBand } from './recover/RecoverBand';
import { recoverStore } from './recover/store';
import { ImportBand, ImportUndoDialog, undoableInVersion, useImportBatches } from './imports/ImportUndo';
import { historyKey } from '../import-excel/Done';
import { WorkPanel, type WorkTab } from './panel/WorkPanel';
import { checkpointPort } from './history/checkpointPort';
import { delGroups } from './trash/groups';
import { purgeResultOf, purgeTrash } from './trash/purge';
import { SYNC_HOLD, usePhysSync } from './phys/usePhysSync';
import { ghostPlace, physItems } from './phys/physSync';
import { syncSummary } from './phys/SyncBanner';
import { useGoneTerms, usePeople } from './dict/useDictLinks';
import { useIdempotency } from '../../lib/idempotency';
import { fmtAt } from './recover/RecoverBand';
import type { ModelImportHistoryEntry } from '@neodb/api-client';
import { checkCounts } from '../model-confirm/modelCheckPort';
import { ModelFlowBand } from './ModelFlowBand';
import { useStdSettleToast } from './stdSettle';
import '@xyflow/react/dist/base.css';
import '../../styles/model.css';

registerModelExtensions();

const jr = (w: string, p: '을/를' | '이/가' | '은/는') => josa(w, p).slice(w.length);
const SINGLE_KEYS = 'neodb-single-keys';
const singleKeysOn = () => {
  try {
    return (localStorage.getItem(SINGLE_KEYS) ?? '1') === '1';
  } catch {
    return true;
  }
};

/* ---------- 영역 고르기 ---------- */
export function ModelPage() {
  const loc = useLocation();
  const search = useMemo(() => parseModelSearch(loc.search), [loc.search]);
  const { area, system, error, retry } = useAreaSystem(search.area);
  const me = useMeData();
  /*
   * F-722(D-056): 같은 사람의 정체(담당 범위 · 역할)만 바뀌면 영역 · 시스템 캐시가 비워져 다시 읽는다 — 그동안 편집기를 내리면 입력 · 간직본이 사라진다.
   * 마지막으로 그린 영역 · 시스템을 같은 사용자 id · 같은 영역일 때만 다시 읽기가 끝날 때까지 쓴다(다른 사람이면 붙잡지 않음 — 앞 계정 화면 노출 금지).
   * 다시 읽기가 실패(403 범위 밖 등)하면 아래 오류 갈래가 그대로 처리한다.
   */
  const shown = useRef<{ uid: string; area: Area; system: System } | null>(null);
  if (area && system) shown.current = { uid: me.id, area, system };
  const held = !area || !system ? (shown.current && shown.current.uid === me.id && shown.current.area.id === search.area ? shown.current : null) : null;
  // 없는 영역(404)과 범위 밖 영역(403)은 같은 처리 — 존재를 구분해 보이지 않고 첫 영역으로 + 안내(D-070 3 · BH-model-001)
  const unknown = !search.area || (error instanceof CatalogError && (error.status === 404 || error.status === 403));
  if (unknown) return <AreaPicker guide={!!search.area} />;
  if (error) return <AreaFail error={error} onRetry={retry} need={NEED_MODEL} what={`${system?.name ?? area?.systemCode ?? '이 시스템'} 모델`} />;
  const a = area && system ? area : held?.area;
  const s = area && system ? system : held?.system;
  if (!a || !s) return <div className="page" id="content" aria-busy="true" />;
  return <ModelScreen key={a.id} area={a} system={s} />;
}

/**
 * area가 없거나 모를 때 — 볼 수 있는 시스템을 차례로 보며 편집할 수 있는 첫 영역, 없으면 볼 수 있는 첫 영역, 그것도 없으면 빈 상태(BH-model-001 · TP2406-05).
 * 영역 목록을 못 읽은 시스템(조회 범위 밖 등)은 건너뛴다 — 모든 시스템이 실패하면 첫 오류를 보여 준다.
 */
export const AREA_MOVED = '그 업무 영역을 열 수 없어 편집할 수 있는 첫 업무 영역을 열었습니다';
/** 편집할 수 있는 영역이 없어 볼 수 있는 첫 영역으로 간 경우(TPG6F09-06) */
export const AREA_MOVED_RO = '그 업무 영역을 열 수 없어 볼 수 있는 첫 업무 영역을 조회 전용으로 열었습니다';
/** 첫 영역으로 옮겼다는 안내 — 옮긴 뒤에도 남게 화면 토스트로 한 번 */
function MovedNote({ ro }: { ro: boolean }) {
  const toast = useToast();
  useEffect(() => {
    toast(ro ? AREA_MOVED_RO : AREA_MOVED, 'info');
  }, []);
  return null;
}
function AreaPicker({ guide = false }: { guide?: boolean }) {
  const loc = useLocation();
  const me = useMeData();
  const today = useToday();
  const api = useApi();
  const systems = useSystems();
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const list = systems.data ?? [];
  const areaQs = useQueries({
    queries: list.map((sy) => ({
      queryKey: areasKey(sy.code),
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<Area[]> => {
        const out: Area[] = [];
        let cursor: string | null = null;
        for (;;) {
          const page: { items: Area[]; nextCursor: string | null } = await api.call('areasList', { path: { code: sy.code }, query: cursor ? { limit: 200, cursor } : { limit: 200 }, signal }).then((r) => {
            if (!r.ok) throw new CatalogError(r.status, r.error);
            return r.data;
          });
          out.push(...page.items);
          if (!page.nextCursor) return out;
          cursor = page.nextCursor;
        }
      },
    })),
  });
  if (systems.error) return <AreaFail error={systems.error} onRetry={() => void systems.refetch()} what="모델" />;
  if (!systems.data || areaQs.some((q) => q.isPending)) return <div className="page" id="content" aria-busy="true" />;
  const editable = (sy: System, a: Area) => !a.off && a.version.state === 'edit' && canUser(ctx, actor, 'model.edit', { system: sy.code });
  let pick: Area | null = null;
  for (let i = 0; i < list.length && !pick; i++) pick = (areaQs[i]!.data ?? []).find((a) => editable(list[i]!, a)) ?? null;
  const ro = !pick;
  for (let i = 0; i < list.length && !pick; i++) pick = areaQs[i]!.data?.[0] ?? null;
  if (!pick) {
    const err = areaQs.length && areaQs.every((q) => q.error) ? areaQs[0]!.error : null;
    if (err) return <AreaFail error={err} onRetry={() => areaQs.forEach((q) => void q.refetch())} what="모델" />;
    return <div className="page vempty">열 수 있는 업무 영역이 없습니다</div>;
  }
  // F-643: 나머지 쿼리(?sys=1 등)는 남긴다 — 목업은 area가 없으면 기본 영역(defArea, 243줄)으로 열고 ?sys=1이면 시스템 전체 ERD를 연다(3372줄)
  const q = new URLSearchParams(loc.search);
  q.set('area', pick.id);
  return (
    <>
      {guide && <MovedNote ro={ro} />}
      <Navigate to={`/model?${q.toString()}`} replace />
    </>
  );
}

/* ---------- 세션 열기 ---------- */
function ModelScreen({ area, system }: { area: Area; system: System }) {
  const loc = useLocation();
  const search = useMemo(() => parseModelSearch(loc.search), [loc.search]);
  const me = useMeData();
  const api = useApi();
  const qc = useQueryClient();
  const [open, setOpen] = useState<OpenDoc | null>(null);
  /** check=1 이동을 이미 소비했나(location.key) — 편집기 재마운트에도 남게 여기(F-670) */
  const checkSeen = useRef<string | null>(null);
  const perf = search.perf;
  // T-P2-604f: 사본 · 결재 중 숨김이면 공동 편집 문서 대신 사본 본문(없으면 빈 문서)을 조회 전용으로 연다 — 열린 공동 편집 문서는 닫는다(BH-model-008)
  const src = useDocSource({ areaId: area.id, state: area.version.state, snap: snapOf(loc.search), perf: !!perf, user: me.id });
  const srcKey = src ? sourceKey(src) : null;
  const srcRef = useRef(src);
  srcRef.current = src;
  // 세션 · 화면 값 구독 · 되돌리기를 한 effect 생명주기에서 만들고 정리한다(StrictMode 두 번 실행에도 정리된 것을 다시 쓰지 않게 — TP2406-01)
  useEffect(() => {
    const cur = srcRef.current;
    if (!cur) return;
    if (cur.kind === 'snap') {
      const s = memoryPort({ seed: cur.body ?? undefined, readOnly: SNAP_RO }).open(`${cur.key}@${area.id}`, { systemCode: system.code, area: area.id, ver: area.version.ver }, null);
      const um = ed.createUndo(s.doc);
      const o: OpenDoc = { session: s, view: createDocView(s.doc), um, rg: ed.remoteGuard(s.doc, um), closed: false, beforeClose: new Set(), keeper: null };
      setOpen(o);
      return () => {
        o.closed = true;
        o.rg.destroy();
        o.um.destroy();
        o.view.destroy();
        s.close();
        s.doc.destroy();
      };
    }
    const meta = { systemCode: system.code, area: area.id, ver: area.version.ver };
    const port = perf ? memoryPort({ seed: makePerfSnapshot(perf, search.rels ?? 0, area.id), perf: true }) : collabPort();
    // 열 때 버전 상태(서버 state가 바뀌면 잠금) · 활동 요청(F-393 — 인증된 요청으로 유휴 만료를 늦춘다)
    const s = port.open(sessionName(area.id, area.version.ver), meta, { id: me.id, name: me.name, state: area.version.state, touch: () => api.call('authGetMe', {}) });
    const um = ed.createUndo(s.doc);
    // 복구 사본(T-P2-406r) — 서버로 못 간 편집을 이 브라우저(IndexedDB)에 보관. 속도 측정은 저장하지 않으므로 없음
    const keepFail: { fn: (() => void) | null } = { fn: null };
    const keeper = perf ? null : attachKeep(s, { store: recoverStore(), user: me.id, area: area.id, areaName: area.name, ver: area.version.ver, onFail: () => keepFail.fn?.() });
    const o: OpenDoc = { session: s, view: createDocView(s.doc), um, rg: ed.remoteGuard(s.doc, um), closed: false, beforeClose: new Set(), keeper, keepFail };
    setOpen(o);
    // TP2604f-01 · 03: 열람 거부(review-hidden)는 일반 잠금과 다른 사건 — 받는 즉시 이 영역의 사본 · 결재 상세 캐시를 비우고 목록을 다시 읽는다.
    // 판정(useDocSource)은 그 목록이 올 때까지 빈 캔버스 → 이 effect가 정리되며 세션을 닫는다(복구 사본은 keep.ts가 이미 걷어 냄)
    let hid = false;
    const offHidden = s.subscribe((st) => {
      if (!st.hidden || hid) return;
      hid = true;
      markHidden(qc, area.id);
    });
    return () => {
      offHidden();
      // 닫기 전에 — 기다리던 확정 입력을 지금 반영(TP2406R2-01)
      for (const fn of [...o.beforeClose]) fn();
      o.beforeClose.clear();
      o.closed = true;
      o.rg.destroy();
      o.um.destroy();
      o.view.destroy();
      keeper?.destroy();
      s.close();
    };
    // 영역 · 버전 · 측정 모드 · 그릴 문서(공동 편집 ↔ 사본)가 바뀔 때만 다시 연다
  }, [area.id, area.version.ver, perf, srcKey]);
  useDocTitle(`모델 · ${area.name} · NeoDB`);
  useStdReturnNote(area.id); // 표준 맞추기에서 돌아오면 남은 할 일 · 다음 단계 안내(T-P2-504 · 목업 2788 ~ 2795줄)
  if (!open || open.closed) return <div className="page" id="content" aria-busy="true" />;
  return (
    <ReactFlowProvider>
      <ModelEditor key={open.session.name + (perf ?? '')} open={open} area={area} system={system} focus={search.focus} focusAttr={search.attr} perf={!!perf} checkSeen={checkSeen} />
    </ReactFlowProvider>
  );
}

/** 속도 측정 — 첫 그림(ms)을 window.__perf.first에 */
const recordFirst = (ms: number) => {
  const w = window as unknown as { __perf?: { first: number | null; frames: number[] } };
  w.__perf ??= { first: null, frames: [] };
  w.__perf.first = ms;
};

const LOCK_RO = '이 탭에서는 더 편집할 수 없습니다 — 새로고침하세요';
/** 계산 중인 자동 배치 하나 */
interface LayoutReq {
  ctl: AbortController;
  why: 'user' | 'view';
  engine: LayoutEngine | null;
}

const useStore = <T,>(sub: (fn: () => void) => () => void, get: () => T) => useSyncExternalStore(sub, get, get);

/** 연 문서 하나 — 세션 · 화면 값 구독 · 되돌리기(같이 만들고 같이 정리). closed = 정리됨(늦게 온 결과는 쓰지 않는다) */
export interface OpenDoc {
  session: ModelSession;
  view: DocView;
  um: Y.UndoManager;
  rg: ed.RemoteGuard;
  closed: boolean;
  /** 닫기 직전에 부를 일 — 아직 쓰지 못한 확정 입력을 반영(TP2406R2-01) */
  beforeClose: Set<() => void>;
  /** 복구 사본 보관(T-P2-406r) — 속도 측정이면 없음 */
  keeper?: Keeper | null;
  /** 보관 실패 알림 자리(편집기가 토스트를 꽂는다) */
  keepFail?: { fn: (() => void) | null };
}

/* ---------- 편집기 ---------- */
function ModelEditor({ open, area, system, focus, focusAttr, perf, checkSeen }: { open: OpenDoc; area: Area; system: System; focus: string | null; focusAttr: number | null; perf: boolean; checkSeen: { current: string | null } }) {
  const me = useMeData();
  const today = useToday();
  const api = useApi();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const { session, view, um } = open;
  const sysList = useSystems().data;
  const sysNames = useMemo(() => new Map((sysList ?? []).map((s) => [s.code, s.name] as const)), [sysList]);
  const doc = session.doc;
  const items = useStore(view.subscribe, view.get);
  const state = useStore(session.subscribe, session.getState);
  // 중복 속성 해소 창이 열린 동안 저장만 미룬다 — 쓰기는 막지 않고, 닫히면(확정 · 취소) 쌓인 편집을 한 번에 보낸다(F-1770 · 목업 417 · 977)
  const saveDefer = useSaveDefer();
  useEffect(() => {
    if (!saveDefer || open.closed) return;
    session.deferSave?.(true);
    return () => session.deferSave?.(false);
  }, [saveDefer, session, open]);
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    um.on('stack-item-added', f);
    um.on('stack-item-popped', f);
    return () => {
      um.off('stack-item-added', f);
      um.off('stack-item-popped', f);
    };
  }, [um]);

  // TP2603w-02: 사본 보기(?snap=) 주소는 진입 즉시 조회 전용 — 406w 읽기 전용 경로 그대로(도구 흐리게 · 쓰기 직전 확인 writeBlock)
  const snapRO = snapOf(loc.search) !== null ? SNAP_RO : null;
  // 예시 화면(?state=resolved | applied — 목업 286 · 315 · 2817): 조회 전용 · 편집 시도는 예시 문구 · 확정 신청 흐림(BH-model-434 · MS-model-4)
  const demo = snapRO === null ? demoOf(loc.search) : null;
  const accessOf = (st: typeof state) => editAccessOf({ me, today, system, area, sysNames, readOnly: snapRO ?? (demo ? DEMO_RO : null) ?? st.readOnly ?? (st.lock ? LOCK_RO : null), lock: st.lock });
  const access = accessOf(state);
  const canEdit = access.state === 'show';
  /** 되돌리기 · 다시 실행한 횟수(검증 패널의 일괄 처리 결과 목록이 따라 비워진다) */
  const [undoSeq, setUndoSeq] = useState(0);

  const [tool, setToolRaw] = useState<Tool>('select');
  const [selected, setSelected] = useState<string | null>(null);
  const [selAttr, setSelAttr] = useState<string | null>(null);
  const [rename, setRename] = useState<string | null>(null);
  const [attrEdit, setAttrEditRaw] = useState<{ eid: string; aid: string | null; pk?: boolean; seq?: number } | null>(null);
  const attrSeq = useRef(0);
  /** 새 행은 열 때마다 새 입력 칸(순번) */
  const setAttrEdit = (v: { eid: string; aid: string | null; pk?: boolean } | null) => setAttrEditRaw(v ? { ...v, seq: ++attrSeq.current } : null);
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<ReadonlyMap<string, { x: number; y: number }>>(new Map());
  const [fresh, setFresh] = useState<ReadonlyMap<string, string>>(new Map());
  const [hint, setHint] = useState('');
  const [live, setLive] = useState('');
  const narrow = viewportWidth() < 1920;
  const [panel, setPanel] = useState({ open: !narrow, pinned: false, wide: false });
  const [lodSel, setLodSel] = useState<LodSel>('auto');
  const [layout, setLayoutRaw] = useState<Layout>('L');
  const { viewId: chosenView, setViewId: setChosenView } = useViewState(me.id, area.id, items);
  // 물리 배치는 예약 보기 phys(조정자 결정 ⑥ — 406c). 406g 보기 상태(주소 · 기억)는 예약 보기를 전체로 돌리므로 따로 둔다
  const [physView, setPhysView] = useState(false);
  const viewId = physView ? 'phys' : chosenView;
  /** 보기 고르기(406g) — 물리 배치 보기에서 벗어난다(406c에서도 보기를 고르면 그 보기로 바뀌었다) */
  const setViewId = (id: string) => {
    setPhysView(false);
    setChosenView(id);
  };
  /** 지금 보기에 그릴 것(406g — 전체가 아니면 그 보기에 배치된 엔터티만, 물리 배치는 406c대로 모든 엔터티) */
  const shown = useMemo(() => drawnItems(items, viewId), [items, viewId]);
  const [delAsk, setDelAsk] = useState<string | null>(null);
  const [layoutAsk, setLayoutAsk] = useState(false);
  const [layoutBusy, setLayoutBusy] = useState(false);
  const [banOpen, setBanOpen] = useState(() => {
    try {
      return localStorage.getItem(`neodb-ban-open-${me.id}`) === '1';
    } catch {
      return false;
    }
  });
  const layoutCtl = useRef<LayoutReq | null>(null);
  const canvas = useRef<CanvasHandle>(null);
  const cvRef = useRef<HTMLDivElement>(null);
  const lastOrigin = useRef<unknown>(null);
  const prevItems = useRef(items);

  const editing = useMemo(() => new Map<string, Participant>(state.others.filter((o) => o.editing && o.mode === 'edit').map((o) => [o.editing!, o])), [state.others]);
  const reload = useCallback(() => window.location.reload(), []);

  /* ----- 실행 시점 확인 — 모든 쓰기가 실제 쓰기 직전에 부른다(TP2406-02) ----- */
  /** 지금(렌더 때가 아니라 부르는 순간)의 세션 · 권한으로 막는 이유 — 닫힌 화면 · 잠김 · 권한 회수 포함 */
  /** 결재 중 신청 문서 ‘<ID> <단계>’(아래 확정 신청 부품이 채움 — 편집 시도 문구용) */
  const reviewDoc = useRef<string | null>(null);
  /** 처음 물리 기준을 잡는 중인가 — 아래 usePhysSync가 채움(TP6R06-03) */
  const physHold = useRef<() => boolean>(() => false);
  const writeBlock = (): { msg: string; danger: boolean; lock: boolean } | null => {
    if (open.closed) return { msg: '이 화면은 닫혔습니다 — 다시 여세요', danger: true, lock: true };
    const st = session.getState();
    const acc = accessOf(st);
    // 다른 탭에서 확정 신청됨 — 볼 수 있는 신청 문서면 괄호 안 = ‘<신청 문서 ID> <단계>’(목업 model.html 312 · BH-model-426)
    const rv = st.lock?.reason === 'review' ? reviewDoc.current : null;
    const msg = rv ? `이 업무 영역의 상태가 바뀌었습니다(${rv}) — 최신 상태로 다시 여세요` : runtimeBlock(acc, st.lock);
    if (msg) return { msg, danger: !!st.lock || acc.state === 'dim', lock: !!st.lock };
    // 처음 물리 기준을 잡는 동안은 쓰지 않는다 — 연 때 저장본이 기준이 되게(TP6R06-03 · 목업 2924)
    return physHold.current() ? { msg: SYNC_HOLD, danger: false, lock: false } : null;
  };
  /** 쓰기 확인(작성 상태 확인 없이 — #work-done 자신이 쓴다, 목업 guard({ noWork: 1 })) */
  const guardBase = (): boolean => {
    const b = writeBlock();
    if (!b) {
      const h = holdNow();
      if (!h) return true;
      toast(h.msg, 'info');
      return false;
    }
    const acts: ToastAction[] = b.lock ? [{ label: '새로고침', fn: reload }] : [];
    toast(b.msg, b.danger ? 'danger' : 'info', acts);
    return false;
  };
  /* ----- 작성 상태(FB-3 — T-P2-G6F12c, 목업 model.html 324 ~ 344): 화면이 가진 기록 · PUT …/work ----- */
  const [workRec, setWorkRaw] = useState<WorkState | null>(area.version.work);
  const work$ = useRef(workRec);
  /**
   * 화면 작성 상태가 실제로 달라진 횟수 — PUT을 보낸 뒤 다른 경로(포커스 GET 등)로 화면이 바뀌었는지 가린다(TPG6F12C-R3-01).
   * 버전 · rev · 상태 중 하나라도 다를 때만 센다 — 같은 값을 다시 반영한 것은 바뀐 것이 아니다(TPG6F12C-R4-01).
   */
  const workSeq = useRef(0);
  const setWorkRec = (w: WorkState | null) => {
    const o = work$.current;
    if (o?.ver !== w?.ver || o?.rev !== w?.rev || o?.st !== w?.st) workSeq.current++;
    work$.current = w;
    setWorkRaw(w);
  };
  /**
   * 서버에서 읽은 작성 상태를 화면에 반영하는 유일한 길(TPG6F12C-R1-02) — 영역 조회 결과(workKey 효과) · 포커스 재확인이 모두 여기로.
   * 이 화면이 이미 가진 값(PUT 결과 등)보다 오래된 rev는 버린다(늦게 도착한 응답이 최신 작성 상태를 덮지 않게).
   */
  const applyWork = (w: WorkState | null, ver: number) => {
    if (ver !== area.version.ver) return;
    if (workRevOf(w, ver) < workRevOf(work$.current, ver)) return;
    setWorkRec(w);
  };
  // 영역을 다시 읽으면(잠금 충돌 뒤 등) 서버 값으로
  const workKey = `${area.version.ver}:${area.version.work?.rev ?? 0}:${area.version.work?.st ?? ''}`;
  useEffect(() => {
    applyWork(area.version.work, area.version.ver);
  }, [workKey]); // workKey가 바뀔 때만(같은 값의 새 객체로 덮지 않음)
  const entsNow = () => view.get().entities.filter((e) => !e.ref).length;
  /**
   * 모델 문서 리비전(목업 F3-06 myRev) — 공동 편집 문서가 바뀔 때마다(내 편집 · 다른 사람 편집 · 삭제만 있는 편집 모두) 늘어나는 수(TPG6F12C-R1-01).
   * 상태 벡터는 삭제만 있는 변경에서 그대로라 쓰지 않는다. 완료 확인 창을 열 때 잡아 두고 [확인] 때 비교한다.
   */
  const docRev = useRef(0);
  useEffect(() => {
    const on = () => void docRev.current++;
    doc.on('update', on);
    return () => doc.off('update', on);
  }, [doc]);
  const [workAsk, setWorkAsk] = useState(false);
  const [doneAsk, setDoneAsk] = useState<{ rev: number; ents: number; doc: number } | null>(null);
  /*
   * TPG6F12C-02: 다른 탭 · 창에서 작성 상태가 바뀌어도 이 화면에는 알림이 오지 않는다(공동 편집 통로로 알리는 것은 F-716 — 서버 몫).
   * 창에 포커스가 돌아오거나 보이게 되면 영역을 다시 읽어 서버 값으로 맞춘다(확인은 진행 중 한 번만 — 편집마다 부르지 않는다).
   * 배경 재확인은 페이지 쿼리를 무효화하지 않고 따로 읽는다 — 실패(네트워크 · 403)는 여기서 삼키고 화면 · 편집 세션은 그대로(TPG6F12C-R1-04).
   * 권한이 정말 바뀐 경우는 쓰기 403 · 세션 재확인(D-056)이 처리한다.
   */
  const workCheck = useRef<Promise<void> | null>(null);
  const workSync$ = useRef<() => Promise<void>>(async () => {});
  workSync$.current = () => {
    if (workCheck.current) return workCheck.current;
    const key = [...CATALOG_KEY, 'area', area.id];
    const p = api
      .call('areasGet', { path: { areaId: area.id } })
      .then((r) => {
        if (!r.ok) return;
        // 그 사이 페이지 조회가 캐시에 넣은 값이 더 새것이면(다른 버전 · 더 높은 rev) 캐시도 화면도 덮지 않는다(TPG6F12C-R2-04)
        const now = qc.getQueryData<Area>(key);
        const v = r.data.version;
        if (now && (now.version.ver !== v.ver || workRevOf(v.work, v.ver) < workRevOf(now.version.work, v.ver))) return;
        qc.setQueryData<Area>(key, r.data);
        applyWork(v.work, v.ver);
      })
      .catch(() => undefined)
      .finally(() => {
        workCheck.current = null;
      });
    workCheck.current = p;
    return p;
  };
  useEffect(() => {
    if (perf || snapRO !== null) return;
    const on = () => {
      if (document.visibilityState !== 'hidden') void workSync$.current();
    };
    window.addEventListener('focus', on);
    document.addEventListener('visibilitychange', on);
    return () => {
      window.removeEventListener('focus', on);
      document.removeEventListener('visibilitychange', on);
    };
  }, [perf, snapRO]);
  // 첫 저장 = 작업 중(T-P2-G6F39) — 저장 ACK 뒤 이 버전 기록이 없으면 서버가 만든 기록(doing + 시작일)을 한 번 읽는다
  const workSyncedVer = useRef<number | null>(null);
  useEffect(() => {
    if (perf || snapRO !== null || !needsWorkSync({ ackSeq: state.ackSeq, work: work$.current, ver: area.version.ver, syncedVer: workSyncedVer.current })) return;
    const ver = area.version.ver;
    workSyncedVer.current = ver;
    // ACK 전에 시작한 조회가 진행 중이면 그 응답은 저장 전 값일 수 있다 — 끝난 뒤 이 버전 기록이 없으면 새 조회 한 번(TPG6F39-01)
    void syncAfterAck({ inflight: workCheck.current, start: () => workSync$.current(), hasRec: () => work$.current?.ver === ver });
  }, [state.ackSeq, area.version.ver, perf, snapRO]);
  const workBusy = useRef(false);
  /** PUT …/work — 성공이면 true. 실패 갈래는 workFailure: 다른 곳에서 바뀜 = 서버 값으로 맞춤 · 잠김 = 영역(버전 상태)을 다시 읽음 · 그 밖 = 실패 알림 */
  const putWork = async (st: WorkSetSt, failText?: string): Promise<boolean> => {
    if (workBusy.current) return false;
    workBusy.current = true;
    try {
      const ver = area.version.ver;
      const seq = workSeq.current;
      // 요청 당시 계정 정체 — 응답 전에 계정이 바뀌었거나(D-056) 이 화면이 닫혔으면 결과(알림 · 화면 값 · 영역 다시 읽기)를 쓰지 않는다(F-733)
      const ep = identityEpochNow();
      const r = await api.call('modelVersionsSetWork', { path: { areaId: area.id, ver }, body: { st, expectRev: workRevOf(work$.current, ver) } });
      if (identityEpochNow() !== ep || open.closed) return false;
      /*
       * PUT 성공 · 409 응답 반영 — 보낸 뒤 화면 작성 상태가 그대로면 rev 비교 없이 서버 값 그대로(409 detail.work = null 포함, 계약 F3-07 · TPG6F12C-R3-01).
       * 그 사이 다른 경로(포커스 GET 등)로 화면이 바뀌었으면 applyWork로 — 늦은 응답이 더 새 rev를 되돌리지 않는다(TPG6F12C-R2-05).
       */
      const fromPut = (w: WorkState | null) => {
        if (workSeq.current !== seq) applyWork(w, ver);
        else if (ver === area.version.ver) setWorkRec(w);
      };
      if (r.ok) {
        fromPut(r.data);
        return true;
      }
      const f = workFailure(r);
      if (f.kind === 'actor') return false; // 행위자 거절 — 셸이 안내(TP3003-02)
      if (f.kind === 'stale') {
        fromPut(f.work);
        toast(f.text, 'info');
      } else if (f.kind === 'locked') {
        void qc.invalidateQueries({ queryKey: [...CATALOG_KEY, 'area', area.id] });
        toast(failText ?? f.text, 'danger', [{ label: '새로고침', fn: reload }]);
      } else toast(f.kind === 'toast' && f.text !== WORK_FAIL ? f.text : (failText ?? f.text), 'danger');
      return false;
    } finally {
      workBusy.current = false;
    }
  };
  /**
   * 작업 완료 버전에서 편집을 시작하면 — 하려던 편집은 막고 ‘작업 완료를 풀까요?’(목업 workAsk).
   * 포커스 복귀 재확인이 도는 동안에도 막거나 보류하지 않는다 — 지금 화면이 아는 작성 상태로 판정한다(D-078).
   */
  const guard = (): boolean => {
    if (!guardBase()) return false;
    if (perf || snapRO !== null) return true;
    if (isWorkDone(area.version, work$.current, entsNow())) {
      setWorkAsk(true);
      return false;
    }
    return true;
  };
  /** 되돌리기 · 다시 실행 — 쓰기 확인 + 그 뒤 다른 사람이 같은 항목을 고쳤으면 되돌리지 않음(TP2406-03) */
  const step = (kind: 'undo' | 'redo'): boolean | null => {
    if (!guard()) return null;
    const c = open.rg.check(kind);
    if (c === 'none') return false;
    if (c === 'remote') {
      toast(`다른 사람이 그 뒤에 같은 항목을 고쳐 이 편집은 ${kind === 'undo' ? '되돌리지' : '다시 실행하지'} 않았습니다 — 그 항목을 직접 고치세요`, 'info');
      return null;
    }
    if (c === 'refresh') {
      toast(`그 뒤에 참조를 새 확정본으로 갱신해 이 편집은 ${kind === 'undo' ? '되돌리지' : '다시 실행하지'} 않았습니다 — 그 항목을 직접 고치세요`, 'info');
      return null;
    }
    if (kind === 'undo') um.undo();
    else um.redo();
    setUndoSeq((n) => n + 1);
    return true;
  };
  /** 실행 취소 단추가 붙은 편집 토스트 — 그 편집이 아직 마지막일 때만 되돌린다(BH-model-120) */
  const undoAct = (): ToastAction => {
    const item = um.undoStack[um.undoStack.length - 1];
    return {
      label: '실행 취소',
      fn: () => {
        if (!item || um.undoStack[um.undoStack.length - 1] !== item) return toast('이후에 다른 편집이 있어 이 작업만 따로 되돌릴 수 없습니다 — Ctrl+Z로 차례대로 되돌리세요', 'info');
        live$.current.step('undo');
      },
    };
  };
  const edited = (text: string, more: ToastAction[] = []) => toast(text, 'success', [undoAct(), ...more]);
  const select = (id: string | null) => {
    setSelected(id);
    setSelAttr(null);
    if (narrow) setPanel((p) => (id ? { ...p, open: true } : p.pinned ? p : { ...p, open: false }));
  };
  /** 캔버스에서 엔터티 고르기 — 이미 고른 엔터티면 그 안에서 고른 속성(트리 · 표 · 패널)은 그대로 둔다(목업 app.js 3479 — BH-model-391) */
  const pickOnCanvas = (id: string) => {
    if (id === selected && selAttr) return;
    select(id);
  };
  const setTool = (t: Tool) => {
    if (t !== 'select' && !guard()) return setToolRaw('select');
    setToolRaw(t);
    setHint(t === 'entity' ? '엔터티를 놓을 곳을 클릭하세요 · Enter = 보이는 곳 가운데 · Esc 취소' : t === 'memo' ? '메모를 놓을 곳을 클릭하세요' : '');
    cvRef.current?.focus({ preventScroll: true });
  };
  const undo = () => {
    const r = step('undo');
    if (r === null) return;
    if (!r) return toast('되돌릴 내 편집이 없습니다', 'info');
    select(null);
    toast('내 편집 1건을 되돌렸습니다 · 다른 사람의 편집은 그대로입니다', 'success');
  };
  const redo = () => {
    const r = step('redo');
    if (r === null) return;
    if (!r) return toast('다시 실행할 편집이 없습니다', 'info');
    toast('되돌린 편집을 다시 실행했습니다', 'success');
  };
  const startAttr = (eid: string) => {
    if (!guard()) return;
    const e = items.entities.find((x) => x.id === eid);
    if (e?.ref) return toast(`‘${e.name}’${jr(e.name, '은/는')} 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
    if (selected !== eid) select(eid);
    setAttrEdit({ eid, aid: null });
  };
  // G6F08 BH-model-161: 캔버스에서 Enter · Alt+Enter · Insert로 속성 입력 행을 열면 왼쪽 열 사전 탭도 연다(초점은 입력 칸에 그대로).
  // 트리 메뉴 · 속성 표에서 열 때는 트리를 그대로 둔다(그 목록에서 하던 일을 잃지 않게)
  const startAttrKey = (eid: string) => {
    startAttr(eid);
    openDictTab(null, false);
  };
  const askDelete = (id: string) => {
    if (!guard()) return;
    setDelAsk(id);
  };
  /** 보이는 곳 가운데의 빈 자리 — 겹치면 대각선으로 비켜(BH-model-150) */
  const freeSpot = () => {
    const c = canvas.current?.visibleCenter() ?? { x: 200, y: 200 };
    const taken = [...positionsOf(items, viewId).values()];
    let p = { x: snap(c.x - 100), y: snap(c.y - 60) };
    for (let i = 0; i < 50 && taken.some((t) => Math.abs(t.x - p.x) < 40 && Math.abs(t.y - p.y) < 40); i++) p = { x: p.x + 32, y: p.y + 32 };
    return p;
  };
  const placeEntity = (p: { x: number; y: number }) => {
    if (!guard()) return;
    setPending({ x: snap(p.x), y: snap(p.y) });
    setToolRaw('select');
    setHint('엔터티 이름을 입력하세요 · Enter 다음(식별자) · Esc 취소');
  };
  // [다시 연결] · [다시 시도] — 결과 토스트는 세션 사건(reconnected · saved)이 한 번만(자동 재연결과 같은 길)
  const reconnect = () => session.reconnect();
  const retrySave = () => {
    session.retry();
  };
  const autoLayout = () => {
    if (!guard() || layoutBusy) return;
    setLayoutAsk(true);
  };
  const runAutoLayout = async () => {
    setLayoutAsk(false);
    if (!guard()) return;
    const ctl = new AbortController();
    // 배치 요청은 지금 연 문서에 묶는다 — 화면을 떠나거나 영역이 바뀌면(open.closed) 늦게 온 결과는 버린다(TP2406-04)
    const target = open;
    // 지금 보기에 배치된 엔터티만 — pos 키가 보기 소속이라 보기 밖 엔터티를 쓰면 그 보기에 나타난다(TP2406g-01)
    const scope = shown;
    // 시작한 표기(논리 · 물리 · 통합) — 끝 문구가 다르다(TP5105-10)
    const m0 = layout;
    const req: LayoutReq = { ctl, why: 'user', engine: null };
    layoutCtl.current = req;
    setLayoutBusy(true);
    toast(`자동 배치 계산 중 — 엔터티 ${scope.entities.length}개 · 별도 작업자에서 계산해 편집은 막지 않습니다`, 'info', [{ label: '취소', fn: () => ctl.abort() }]);
    try {
      const engine = await layoutEngine();
      req.engine = engine;
      if (ctl.signal.aborted || target.closed) throw new Error(CANCELLED);
      const pos = await runLayout(engine, scope, (id) => {
        const b = canvas.current?.boxOf(id);
        return b ? { w: b.w, h: b.h } : { w: 240, h: 160 };
      }, ctl.signal);
      if (target.closed || target !== live$.current.open || !live$.current.guard()) return;
      // 기록 직전에 보기 소속을 다시 본다 — 계산 중 보기에서 뺀 엔터티를 다시 넣지 않게(TP2406g-01)
      const still = new Set(itemsInView(liveItems(target.session.doc), viewId).entities.map((e) => e.id));
      const fresh = new Map([...pos].filter(([id]) => still.has(id)));
      if (!fresh.size) {
        toast('배치할 엔터티가 이 보기에 남아 있지 않아 위치는 그대로입니다', 'info');
        return;
      }
      ed.setPositions(target.session.doc, viewId, fresh);
      toast(layoutDoneText(m0), 'success');
    } catch (err) {
      if (target.closed) return;
      if (err instanceof Error && err.message === CANCELLED)
        toast(req.why === 'view' ? '보기가 바뀌어 자동 배치를 취소했습니다 — 위치는 그대로입니다' : '자동 배치를 취소했습니다 — 위치는 그대로입니다', 'info');
      else toast('자동 배치를 계산하지 못했습니다 — 위치는 그대로입니다', 'danger');
    } finally {
      // 정상 완료 · 취소 모두 작업자를 끝낸다(다음 배치는 새 엔진)
      req.engine?.terminate?.();
      if (layoutCtl.current === req) layoutCtl.current = null;
      if (!target.closed) setLayoutBusy(false);
    }
  };
  // 화면을 떠나면(영역이 바뀌어 편집기가 내려가도) 계산 중인 배치를 취소하고 작업자를 끝낸다
  useEffect(
    () => () => {
      const c = layoutCtl.current;
      if (!c) return;
      c.why = 'view';
      c.ctl.abort();
      c.engine?.terminate?.();
    },
    [],
  );
  // 보기 · 배치가 바뀌면 계산 중인 자동 배치를 취소(BH-model-107)
  useEffect(() => {
    const c = layoutCtl.current;
    if (c) {
      c.why = 'view';
      c.ctl.abort();
    }
  }, [viewId, layout]);

  /* ----- 내 선택 · 편집 중을 다른 접속자에게(BH-model-145 · 216) — 목업: 편집할 수 있는 사람의 선택 = 편집 중, 조회 전용의 선택은 편집 중 아님 ----- */
  useEffect(() => {
    session.setLocal({ selected, editing: canEdit ? selected : null });
  }, [session, selected, canEdit]);

  /* ----- 문서 갱신 따라가기: 다른 사람이 더한 속성(BH-model-146) ----- */
  useEffect(() => {
    const f = (tx: Y.Transaction) => {
      lastOrigin.current = tx.origin;
    };
    doc.on('afterTransaction', f);
    return () => doc.off('afterTransaction', f);
  }, [doc]);
  useEffect(() => {
    const prev = prevItems.current;
    prevItems.current = items;
    if (prev === items || lastOrigin.current === LOCAL || lastOrigin.current === REF_REFRESH) return;
    const before = new Map(prev.entities.map((e) => [e.id, new Set(e.attrs.map((a) => a.id))]));
    const add = new Map<string, string>();
    for (const e of items.entities) {
      const b = before.get(e.id);
      if (!b) continue; // 새 엔터티는 속성 알림 없음
      const added = e.attrs.filter((a) => !b.has(a.id));
      if (!added.length) continue;
      add.set(e.id, added.map((a) => a.id).join(','));
      const who = editing.get(e.id)?.name ?? '다른 사람';
      toast(`${josa(who, '이/가')} ‘${e.name}’에 ‘${added[0]!.name}’${added.length > 1 ? ` 외 ${added.length - 1}개` : ''}을 추가했습니다`, 'info');
    }
    if (add.size) setFresh(add);
  }, [items, editing, toast]);

  /* ----- 세션 사건: 재연결 · 다시 저장됨 · 쓰기 거부 · 로그인 · 문서 없음(BH-model-030 · 031 · 130 · ARCH-13.1) ----- */
  const qc = useQueryClient();
  /** 서버 묶음 사건 번호 — 작업본 시점 목록을 다시 읽게 한다(406kc checkpoint_restore 포함) */
  const [batchTick, setBatchTick] = useState(0);
  const here = useLocation();
  const hereRef = useRef(here.pathname + here.search);
  hereRef.current = here.pathname + here.search;
  /** 보관 쓰기가 끝난 뒤의 kept로 문구를 정한다(TP2406r-05 — 쓰기 전에는 ‘보관했습니다’라고 말하지 않는다) */
  const afterKeep = (fn: (kept: boolean, keep: string) => void) =>
    void (open.keeper?.settle() ?? Promise.resolve()).then(() => {
      if (open.closed) return;
      const kept = session.getState().kept;
      fn(kept, kept ? '이 브라우저에 복구 사본으로 보관했습니다(마이페이지 › 복구 사본)' : '이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다');
    });
  useEffect(
    () =>
      session.onEvent((e) => {
        switch (e.t) {
          case 'reconnected':
            if (!e.n) toast('다시 연결했습니다 — 끊긴 동안 내 편집이 없어 그대로입니다', 'info');
            else if (e.ok) {
              const head = `다시 연결했습니다 — 끊긴 동안의 내 편집 ${e.n}건을 서버에 저장했습니다`;
              // 보관본이 있었으면 ACK 뒤 지운 결과를 꼬리로(목업 setOffline 1738)
              const c = open.keeper?.takeClear();
              if (!c) toast(head, 'success');
              else void c.then((ok) => toast(`${head} · ${ok ? '이 탭의 브라우저 보관본은 지웠습니다' : '이 탭의 브라우저 보관본은 지우지 못했습니다(마이페이지 › 복구 사본에서 지우세요)'}`, ok ? 'success' : 'info'));
            } else afterKeep((kept, keep) => toast(`다시 연결했지만 서버에 저장하지 못했습니다(${e.why ?? '서버 미저장'}) — 편집 ${e.n}건은 ${keep}${kept ? '. 새로고침하면 [비교]로 골라 적용합니다' : ''}`, 'danger'));
            return;
          case 'saved':
            toast('저장했습니다', 'success');
            return;
          case 'rejected':
            // F-1176 사용 중지한 타입 — api 타입 중지 거절과 같은 문구(TYPE_CONFLICT_MSG.retired)
            if (e.reason === 'CONFLICT_STATE') {
              afterKeep((_k, keep) => toast(`${TYPE_CONFLICT_MSG.retired} — 이 편집은 화면에만 반영했고 ${keep}`, 'danger', [{ label: '새로고침', fn: reload }]));
              return;
            }
            // 목업 notSaved(2260) — 떼어 둔 편집은 다시 보내지 않는다(D-040 ②). 새로고침하면 새 문서로 서버본을 다시 받는다
            afterKeep((_k, keep) => toast(`이 편집은 화면에는 반영했지만 서버에 저장하지 못했습니다(${e.why}). ${keep} · 이력 · 감사 · 알림에는 남기지 않았습니다 — 새로고침한 뒤 다시 하세요`, 'danger', [{ label: '새로고침', fn: reload }]));
            return;
          case 'login': {
            const to = authRedirect(401, { code: e.code, message: '' }, safeReturnTo(hereRef.current));
            // 세션 종료 표지(TP2406r-09) — 미저장 편집 · 보관 실패여도 이동 가로채기에 막히지 않고 로그인으로
            if (to) nav(to.to, { replace: true, state: exitState(null) });
            return;
          }
          case 'gone':
            nav(forbiddenPath(NEED_VIEW, `${system.name} 모델`), { replace: true });
            return;
          case 'batch':
            // 가져오기 · 가져오기 취소 · 작업본 되돌리기(checkpoint_restore) 반영 — 작업본 기록 · 취소할 수 있는 묶음 목록을 다시 읽는다(T-P2-406r · 406kc)
            void qc.invalidateQueries({ queryKey: historyKey(area.id) });
            setBatchTick((n) => n + 1);
            return;
          default:
            // fixed(서버 보정) · batch(서버 묶음) — 내용은 갱신으로 함께 와 다시 그린다. 화면 안내는 없음(확인 필요 7 · 406r · 707b)
            return;
        }
      }),
    [session],
  );
  // 사용자 활동 — 최대 5분에 한 번 인증된 요청으로 세션 유휴 만료를 늦춘다(F-393). 편집은 세션이 스스로 센다
  useEffect(() => {
    const poke = () => session.onActivity();
    document.addEventListener('pointerdown', poke, true);
    document.addEventListener('keydown', poke, true);
    return () => {
      document.removeEventListener('pointerdown', poke, true);
      document.removeEventListener('keydown', poke, true);
    };
  }, [session]);

  /* ----- 포트 알림: 잠김 · 저장 실패(BH-model-030 · 032 ~ 035) ----- */
  const lockKey = state.lock ? `${state.lock.reason}:${state.lock.ver ?? ''}` : '';
  useEffect(() => {
    if (!state.lock) return;
    // 서버가 확인하지 않은 내 편집이 있으면 그 편집의 처리(032 ~ 035), 없으면 상태가 바뀌었다는 안내(426 · 428)
    const lock = state.lock;
    if (state.unsaved > 0) afterKeep((kept) => toast(lockToast(lock, area.version.ver, kept), 'danger', [{ label: '새로고침', fn: reload }]));
    else toast(runtimeBlock(access, lock)!, 'danger', [{ label: '새로고침', fn: reload }]);
    // 잠김 사유가 바뀔 때 한 번
  }, [lockKey]);
  const failed = state.save.retry;
  useEffect(() => {
    if (!failed) return;
    afterKeep((_k, keep) => toast(`서버에 저장하지 못했습니다 — 편집은 화면에 있고 ${keep}. [다시 시도]를 누르세요`, 'danger', [{ label: '다시 시도', fn: retrySave }]));
  }, [failed]);
  // 열 때 한 번 — 사용 중지 영역 안내(BH-model-003)
  const openToast = access.state === 'dim' ? access.openToast : undefined;
  useEffect(() => {
    if (openToast) toast(openToast, 'info');
  }, []);
  // ?focus=<엔터티>&attr=<순번>(BH-model-009)
  // 마지막으로 연 주소의 focus · attr — 같은 영역에서 다른 ?focus=로 다시 오면 그것도 연다(F-1173 05). 같은 값이면 문서가 바뀌어도 다시 옮기지 않는다
  const focused = useRef<string | null>(null);
  useEffect(() => {
    // focus 없는 주소로 오면 키를 비운다 — 떠났다가 같은 ?focus=로 돌아와도(뒤로 가기) 다시 연다(TP6G6B3-01)
    if (!focus) {
      focused.current = null;
      return;
    }
    const k = `${focus}|${focusAttr ?? ''}`;
    if (focused.current === k) return;
    const e = items.entities.find((x) => x.id === focus);
    if (!e) return;
    focused.current = k;
    // 기억한 보기에 없는 엔터티면 전체 보기로(목업 focusEnt 1651 — F-1138)
    if (!shown.entities.some((x) => x.id === e.id)) setViewId(ed.ALL_VIEW);
    setSelected(e.id);
    setPanel((p) => ({ ...p, open: true }));
    if (focusAttr) setSelAttr(e.attrs[focusAttr - 1]?.id ?? null);
    setTimeout(() => canvas.current?.center(e.id), 0);
  }, [focus, focusAttr, items]);
  // 캔버스 밀도(마이페이지 › 환경 — 여기서는 읽기만, BH-model-461)
  useEffect(() => {
    document.documentElement.dataset.cvDensity = readCvDensity(typeof localStorage === 'undefined' ? null : localStorage);
  }, []);
  // 속도 측정(?perf) — 프레임 시간
  useEffect(() => {
    if (!perf) return;
    const w = window as unknown as { __perf?: { first: number | null; frames: number[] } };
    w.__perf ??= { first: null, frames: [] };
    let last = performance.now(), raf = 0;
    const tick = (t: number) => {
      w.__perf!.frames.push(t - last);
      if (w.__perf!.frames.length > 600) w.__perf!.frames.shift();
      last = t;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [perf]);

  /* ----- 노드 동작(값이 바뀌지 않는 문맥) ----- */
  /** 통합 배율의 범위 = 영역 + 보기(T-P2-G6F01 수정 3 — 다른 영역 · 보기의 배율을 쓰지 않는다) */
  const scope = spreadScope(area.id, viewId);
  /**
   * 그려진 배율 — 이 값 하나로 노드 자리를 계산하고(toFlow), 화면 자리를 논리 좌표로 되돌린다(끌기 · 놓기 · 만들기 저장).
   * 저장소 값(getSpread)을 다시 읽지 않는다: 저장소가 먼저 바뀌고 아직 다시 그려지지 않은 동안에는 화면에 보이는 자리가 기준이다(TPG6F01-R3-01).
   */
  const spread = useSpread(scope);
  const live$ = useRef({ items, canEdit, tool, guard, writeBlock, select, pickOnCanvas, startAttr, edited, attrEdit, rename, pending, open, step, viewId, layout, spread, scope });
  live$.current = { items, canEdit, tool, guard, writeBlock, select, pickOnCanvas, startAttr, edited, attrEdit, rename, pending, open, step, viewId, layout, spread, scope };
  // 끌기 범위(영역 + 보기 + 배치)가 바뀐 횟수 — 바꿨다 돌아와도 번호는 다르다(F-714 · D-075 R5-01)
  const scopeTurn$ = useRef({ key: '', n: 0 });
  if (scopeTurn$.current.key !== `${scope}|${layout}`) scopeTurn$.current = { key: `${scope}|${layout}`, n: scopeTurn$.current.n + 1 };
  // 속성 쓰기 대기열 — 엔터티마다 한 줄: 같은 엔터티 안에서만 확정 순서를 지키고 다른 엔터티는 기다리지 않는다(TP2406R1-02 · R2-01)
  const attrQ = useMemo(createAttrQueue, []);
  /** 화면을 떠나며 — 조회 결과 없이 실제로 쓴 용어 속성 수 · 그 사이 다른 편집이 있어 건너뛴 속성 수(TP2406R3-02) · 도메인 조회가 실패해 바꾸지 않은 용어(TP2406c-R3-01) */
  const waited = useRef({ wrote: 0, skipped: 0, blocked: 0, why: '', failed: [] as string[] });
  // 화면을 떠날 때(영역 이동 · 닫기) — 기다리던 속성은 조회 결과 없이 반영하고 알린다(사용자가 확정한 입력이 말없이 사라지지 않게)
  useEffect(() => {
    const flush = () => {
      if (open.closed) return;
      waited.current = { wrote: 0, skipped: 0, blocked: 0, why: '', failed: [] };
      attrQ.flush();
      const { wrote, skipped, blocked, why, failed } = waited.current;
      // 도메인 조회 실패 — 속성은 그대로 두었다고 알린다(TP2406R1-03과 같은 동작 · 닫힌 문서라 [다시 시도] 대신 다시 열어 시도 — TP2406c-R3-01)
      if (failed.length) toast(`${failed.map((n) => `‘${n}’`).join(' · ')} 용어의 도메인을 읽지 못해 속성 ${failed.length}개를 바꾸지 않았습니다 — 영역을 다시 열어 시도하세요`, 'danger');
      // 잠김 · 권한 회수로 쓰지 못한 입력은 말없이 버리지 않고 알린다(TP2406c-R1-01)
      if (blocked) toast(`${why} — 기다리던 속성 ${blocked}개를 반영하지 못했습니다`, 'danger');
      if (wrote) toast(`도메인을 기다리던 속성 ${wrote}개는 타입 · 길이 없이 반영했습니다 — 속성 상세에서 고르세요`, 'info');
      if (skipped) toast(`기다리는 사이 다른 편집이 있던 속성 ${skipped}개는 반영하지 않았습니다 — 다시 입력하세요`, 'info');
    };
    open.beforeClose.add(flush);
    return () => {
      open.beforeClose.delete(flush);
      flush();
    };
  }, [open, attrQ, toast]);
  // 단어 후보 등록(useModelCands — 아래) — 노드 동작 · 사전 패널이 ref로 부른다
  const candReg = useRef<ModelCands['register'] | null>(null);
  const nodeActions = useMemo<NodeActions>(() => {
    const L = () => live$.current;
    const entityOf = (id: string) => L().items.entities.find((e) => e.id === id);
    /**
     * 끌기의 범위 = 영역 + 보기 + 배치. 끌기를 시작한 범위와 놓는 순간의 범위가 다르면(끄는 도중 Alt+2 · 보기 고르기 등) 그 끌기는 저장하지 않는다 —
     * 끄는 자리는 시작한 범위의 좌표인데 놓는 순간의 그려진 배율은 새 범위의 값이라, 저장하면 원래 범위의 자리가 틀린다(TPG6F01-R4-01 · 조정자 결정).
     * 엔터티 · 메모 끌기가 이 한 곳을 쓴다.
     */
    // 범위가 한 번이라도 바뀌면 취소다 — 바꿨다 돌아와도(포인터를 움직이지 않았어도) 저장하지 않는다: 범위 값이 아니라 바뀐 횟수를 견준다(F-714 · D-075 R5-01)
    const dragScope = () => scopeTurn$.current.n;
    const dragFrom = (key: string, start: { x: number; y: number }, ev: React.PointerEvent, done: (p: { x: number; y: number }) => void) => {
      const z = canvas.current?.zoom() ?? 1;
      const from = dragScope();
      const sx = ev.clientX, sy = ev.clientY;
      let moved: { x: number; y: number } | null = null;
      const move = (e: PointerEvent) => {
        // 범위가 바뀌었으면 더 따라가지 않는다 — 끄는 덧그림을 치워 원래 자리로
        if (from !== dragScope()) return void ((moved = null), setDrag(new Map()));
        moved = { x: snap(start.x + (e.clientX - sx) / z), y: snap(start.y + (e.clientY - sy) / z) };
        setDrag(new Map([[key, moved]]));
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        setDrag(new Map());
        if (from !== dragScope()) return; // 취소 — 저장하지 않고 자리는 원래대로
        if (moved && (moved.x !== start.x || moved.y !== start.y) && L().guard()) done(moved);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    const panFrom = (ev: React.PointerEvent) => {
      let x = ev.clientX, y = ev.clientY;
      const move = (e: PointerEvent) => {
        canvas.current?.panBy(e.clientX - x, e.clientY - y);
        x = e.clientX;
        y = e.clientY;
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    return {
      canEdit: () => L().canEdit,
      headDown: (id, ev) => {
        if (ev.button !== 0 || id === PENDING || L().rename === id || (ev.target as Element).closest('input')) return;
        // 조회 전용은 엔터티 대신 화면이 움직인다(BH-model-139)
        if (!L().canEdit || L().tool !== 'select') return panFrom(ev);
        const vid = L().viewId;
        const lay = L().layout;
        const at = positionsOf(L().items, vid).get(id);
        if (!at) return;
        // 통합 = 논리 배치를 펼쳐 보인다 — 끄는 자리는 펼친 좌표, 저장은 논리 자리(목업 setPos 303 ~ 304줄 — BH-model-102 · 141)
        // 배율은 지금 화면에 그려진 값(놓는 순간에도 다시 읽는다 — 끄는 사이 다시 재어 다시 그려졌으면 그 값)
        dragFrom(id, spreadPos(at, lay, L().spread), ev, (p) => {
          ed.setPositions(doc, vid, new Map([[id, unspreadPos(p, lay, L().spread)]]));
          if (lay === 'A') tellSpreadMove(me.id, (t) => toast(t, 'info'));
        });
      },
      memoDown: (id, ev) => {
        if (ev.button !== 0 || (ev.target as Element).closest('button')) return;
        const m = L().items.memos.find((x) => x.id === id);
        if (!m || !L().canEdit) return panFrom(ev);
        const lay = L().layout;
        dragFrom(`memo:${id}`, spreadPos({ x: m.x, y: m.y }, lay, L().spread), ev, (p) => {
          const q = unspreadPos(p, lay, L().spread);
          ed.moveMemo(doc, id, q.x, q.y);
        });
      },
      focusEntity: (id) => {
        if (id !== PENDING) L().pickOnCanvas(id);
      },
      clickEntity: (id) => {
        if (id !== PENDING && hooks.entityClick?.(id)) return;
        if (id !== PENDING && L().tool === 'select') L().pickOnCanvas(id);
      },
      renameStart: (id) => {
        const e = entityOf(id);
        if (!e || !L().guard()) return;
        // 목업 refGuard 529줄 문구 그대로(‘은(는)’ — BH-model-157)
        if (e.ref) return toast(`‘${e.name}’은(는) 공통 영역의 참조 엔터티입니다 — 원본(공통)에서만 수정할 수 있습니다`, 'info');
        setRename(id);
      },
      renameCommit: (id, value, term) => {
        setRename(null);
        if (id === PENDING) return void createPending(value, term ?? null);
        const e = entityOf(id);
        if (!e || value.trim() === e.name || !value.trim()) return;
        if (!L().guard()) return;
        const t = activeTerm(term);
        if (ed.renameEntity(doc, id, value, t ? t.abbr : undefined)) toast('이름을 바꿨습니다 · 엔터티 용어를 다시 확인합니다', 'success');
      },
      renameCancel: (id) => {
        setRename(null);
        if (id === PENDING) {
          setPending(null);
          setHint('');
          toast('엔터티 추가를 취소했습니다', 'info');
        }
      },
      attrStart: (eid, aid) => {
        if (!L().canEdit) return;
        if (!L().guard()) return;
        setAttrEdit({ eid, aid });
      },
      attrCommit: (eid, aid, value, o) => {
        const ae = L().attrEdit;
        setAttrEdit(null);
        const name = value.trim();
        if (!L().guard()) return;
        const t = activeTerm(o.term);
        if (aid === null && !name) return;
        const a = aid === null ? null : entityOf(eid)?.attrs.find((x) => x.id === aid);
        /** 속성 하나를 발생 위치로 단어 후보 등록(BH-model-170) */
        const regCand = (id: string) => {
          const entName = entityOf(eid)?.name ?? liveItems(doc).entities.find((x) => x.id === eid)?.name ?? '';
          if (!o.cand || !entName) return;
          const word = o.cand;
          candReg.current?.(word, [{ areaId: area.id, ver: area.version.ver, entId: eid, entName, attrId: id, attrName: name }], () => attrRegisteredText(word, entName, name));
        };
        // 이름은 그대로 두고 ‘단어 후보 등록’만 고른 미등록 속성 — 후보만 등록한다
        if (a && o.cand && name === a.name && (!a.s || a.s === 'unreg') && L().guard()) {
          ed.setAttr(doc, eid, a.id, { cand: true });
          return regCand(a.id);
        }
        if (aid !== null && (!a || !name || (name === a.name && !t))) return;
        if (!o.shift && aid === null) setAttrEdit({ eid, aid: null });
        const pk = !!ae?.pk;
        // 확정 순간의 기존 속성 지문 — 도메인을 기다리는 사이 다른 편집이 있으면 덮지 않는다(TP2406R1-02)
        const stamp = aid === null ? null : ed.attrStamp(doc, eid, aid);
        /**
         * 실제 쓰기 — 결과: written · stale(그 사이 다른 편집이 있어 건너뜀).
         * dt = 도메인 상세 · null = 도메인 없는 용어(타입 · 길이 · 소수점은 그대로) · 'clear' = 화면을 떠나며 조회 없이 반영(타입 · 길이 · 소수점은 비움 — TP2406R3-01).
         * quiet = 개별 안내 생략(떠날 때는 모아서 한 번)
         */
        const write = (dt: DomainType | null | 'clear', quiet: boolean): 'written' | 'same' | 'stale' => {
          if (aid !== null && ed.attrStamp(doc, eid, aid) !== stamp) {
            if (!quiet) toast(t ? `그 사이 이 속성이 바뀌어 ‘${t.name}’ 용어를 적용하지 않았습니다 — 다시 고르세요` : '그 사이 이 속성이 바뀌어 이름을 바꾸지 않았습니다 — 다시 입력하세요', 'info');
            return 'stale';
          }
          const d = dt === 'clear' ? null : dt;
          const dtv = dt === 'clear' ? { type: null, len: null, scale: null } : d ? { type: d.type, len: d.len, scale: d.scale } : {};
          // G6F08(목업 commitAttr 1689 ~ 1696): 용어 = 표준 표시 s ok · term, 용어 없는 입력 = 미등록(unreg).
          // FK는 이름 · 물리명만 새 용어 것 — 타입 · 도메인 · 부모 키 짝은 부모를 따른다(166). PK의 물리명 · 타입이 바뀌면 자식 FK도 맞춘다(167)
          // 최신 문서 기준(TPG6F08-04) — 화면 값(L().items)은 그 사이 원격 편집을 아직 못 받았을 수 있다
          const cur = liveItems(doc);
          const isFk = aid !== null && cur.relations.some((r) => r.to === eid && r.fk.some((f) => f.child === aid));
          // 참조 서명(T-P6-302d · D-188 4항) = API가 준 sig 그대로 — 없거나 틀리면 null(새 속성은 칸 없음 · 다시 연결하면 이전 용어의 sig를 지운다)
          const mark: ed.AttrPatch = t ? { s: 'ok', term: t.id, sig: dictSig(t) } :{ s: 'unreg', ...(o.cand ? { cand: true as const } : {}) };
          const typed: ed.AttrPatch = t ? { phys: t.abbr, ...(isFk ? {} : { dom: t.domainName ?? undefined, ...dtv }) } : {};
          const old = aid === null ? null : (cur.entities.find((x) => x.id === eid)?.attrs.find((x) => x.id === aid) ?? null);
          let kids = 0, kidPhys = '';
          let changed = true;
          let added: string | null = null;
          if (aid === null) added = ed.addAttribute(doc, eid, { name, phys: '', dom: null, ...typed, ...mark, pk, nn: pk } as Parameters<typeof ed.addAttribute>[2]);
          else {
            const p: ed.AttrPatch = { name, ...typed, ...(t || name !== old?.name ? mark : {}) };
            // PK면 상속 칸(물리명 · 타입 · 길이 · 소수점 · 도메인) 전체를 비교해 자식 FK도 — 부모와 한 setAttrs(실행 취소 한 단위 — TPG6F08-01 · 02)
            const next = old ? { ...old, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) } : null;
            const follow = old?.pk && next ? pkFollow(cur, eid, aid, old, next) : null;
            // 바뀐 칸이 없으면(같은 값 재확정) 반영 수에 넣지 않는다(F-478)
            changed = !old ? ed.setAttr(doc, eid, aid, p) : ed.setAttrs(doc, [{ eid, aid, patch: p }, ...(follow ?? [])]) > 0;
            // 자식 FK 수 = 닿은 자식 수(406c 키 동기가 먼저 맞췄으면 바뀐 칸이 없어도 센다)
            if (follow?.length) {
              kids = follow.length;
              kidPhys = next!.phys;
            }
          }
          if (o.cand && !t) regCand((aid ?? added)!);
          if (quiet) return changed ? 'written' : 'same';
          if (t) toast(termAppliedText(t, d, isFk), 'success');
          else if (aid === null && !o.cand) toast('용어 없이 입력했습니다 — 미준수로 집계됩니다', 'info');
          if (kids) setTimeout(() => toast(`자식 FK ${kids}개도 ${kidPhys}(으)로 맞췄습니다`, 'info'), 50);
          return 'written';
        };
        const job = (): AttrJob => {
          /**
           * 도메인 조회 상태 — 한곳에 기록하고 멈춤 해제 뒤 쓰기(run) · 화면을 닫을 때(fallback)가 모두 이것만 본다(TP2406c-R3-01).
           * wait = 응답 대기 · ok = 받은 도메인(null = 도메인 없는 용어 · 용어 없는 입력) · fail = 조회 실패(속성을 바꾸지 않음 — TP2406R1-03)
           */
          let look: { s: 'wait' } | { s: 'ok'; dt: DomainType | null } | { s: 'fail' } = t ? { s: 'wait' } : { s: 'ok', dt: null };
          return {
            run: async (settled) => {
              // 용어를 고르면 그 도메인의 타입 · 길이 · 소수점까지 한 번에(TP2406-07) — 용어가 없으면 기다리지 않고 그 자리에서 쓴다
              if (t && look.s === 'wait') {
                const r = await domainOfTerm(api, t, system.code);
                look = r.ok ? { s: 'ok', dt: r.dt } : { s: 'fail' };
              }
              if (settled()) return; // 기다리는 사이 화면을 떠나 이미 반영됨 — 닫힌 문서에 다시 쓰지 않는다(TP2406R2-01)
              // 쓰기 멈춤(시스템 전체 · 해소 창) 동안은 확정한 입력을 버리지 않고, 풀린 뒤 아래에서 다시 검사(권한 · 잠김 · 지문)해 쓴다(TP2406c-R1-01)
              while (holdNow()) {
                await waitHold();
                if (settled()) return;
              }
              if (!L().guard()) return; // 기다리는 사이 잠겼거나 권한이 회수됐으면 쓰지 않는다(TP2406-02)
              const now = look;
              if (now.s !== 'ok') {
                // 조회 실패 — 속성은 그대로 두고 다시 시도할 수 있게(TP2406R1-03)
                return toast(`‘${t!.name}’ 용어의 도메인을 읽지 못해 속성을 바꾸지 않았습니다 — 다시 시도하세요`, 'danger', [{ label: '다시 시도', fn: () => attrQ.push(eid, job()) }]);
              }
              write(now.dt, false);
            },
            // 화면을 떠날 때 — 조회 상태(look)대로: 대기 = 이름 · 물리명 · 도메인 이름 반영, 타입 · 길이 · 소수점은 비움(용어 없는 입력은 그대로 전부)
            // 성공(쓰기 멈춤 중이던 일) = 받은 타입 · 길이 · 소수점 그대로 · 실패 = 쓰지 않고 알림(TP2406R1-03 · TP2406c-R3-01)
            fallback: () => {
              if (look.s === 'fail') {
                waited.current.failed.push(t!.name);
                return;
              }
              // 쓰기 멈춤(시스템 전체 · 해소 창)은 닫히는 화면과 함께 풀린다 — 멈춤은 보지 않고 잠김 · 권한(여기) · 지문(write)만 다시 검사(TP2406c-R1-01)
              const b = L().writeBlock();
              if (b) {
                waited.current.blocked += 1;
                waited.current.why = b.msg;
                return;
              }
              const waiting = look.s === 'wait';
              const res = write(look.s === 'ok' ? look.dt : 'clear', true);
              // 조회 결과 없이 실제로 쓴 용어 속성만 반영 수로 · 건너뛴 것은 따로(TP2406R3-02)
              if (res === 'stale') waited.current.skipped += 1;
              else if (waiting && res === 'written') waited.current.wrote += 1;
            },
          };
        };
        attrQ.push(eid, job());
      },
      attrCancel: () => setAttrEdit(null),
      memoCommit: (id, text) => {
        if (L().guard()) ed.setMemoText(doc, id, text);
      },
      memoDelete: (id) => {
        if (!L().guard()) return;
        ed.deleteMemo(doc, id, me.id);
        toast('메모를 삭제했습니다 · Ctrl+Z', 'success');
      },
      // BH-model-163(G6F08 · G6F24): 정확 일치 = 용어명에 입력 포함 30 · 비슷한 용어 = 두 글자 조각 포함 20(목업 1659 ~ 1663) — dictPort.searchTermsForAttr
      search: (q, similar, signal) => searchTermsForAttr(api, q, similar, signal),
      searchEntity: (q) => searchDict(api, q, 'entity-term', 20),
    };
    // 문맥은 한 번만 — 바뀌는 값은 live$로 읽는다
  }, [doc]);

  /** 새 엔터티 이름 확정 — 사전 엔터티 용어면 물리명 채움(151) · 없으면 153, 이어 식별자 입력 행 */
  const createPending = async (value: string, picked: DictSearchItem | null) => {
    // 통합에서 놓은 자리는 펼친 좌표 — 논리 자리로 저장(목업 setPos)
    const p0 = live$.current.pending;
    const p = p0 && unspreadPos(p0, live$.current.layout, live$.current.spread);
    const name = value.trim();
    setPending(null);
    setHint('');
    if (!p) return;
    if (!name || name === '새엔터티') return toast('엔터티 추가를 취소했습니다', 'info');
    if (!live$.current.guard()) return;
    // 고른 후보도 활성 용어일 때만 약어를 쓴다(TP2406R1-01)
    const hit = picked ? activeTerm(picked) : (await searchDict(api, name, 'entity-term', 5)).find((t) => t.name === name && t.status === 'active');
    // 사전을 기다리는 사이 잠겼거나 권한이 회수됐으면 만들지 않는다(TP2406-02 · BH-model-156)
    if (!live$.current.guard()) return;
    // G6F08 BH-model-152: 결재 중인 엔터티 용어면 물리명은 비우고 신청 표시(reqDoc) · ‘신청 중’ 토스트(목업 1717)
    const pend = hit ? undefined : await pendingEntityTerm(api, name);
    if (!live$.current.guard()) return;
    const id = ed.createEntity(doc, { name, phys: hit?.abbr ?? '', x: p.x, y: p.y, view: live$.current.viewId });
    if (pend) ed.setEntityReqDoc(doc, id, pend);
    live$.current.select(id);
    setAttrEdit({ eid: id, aid: null, pk: true });
    if (pend !== undefined) return toast(`‘${name}’${jr(name, '은/는')} 엔터티 용어 신청 중입니다(${pend ?? '결재 중'}) — 식별자를 입력하세요`, 'info');
    toast(hit ? `엔터티 용어 ‘${name}’${jr(name, '을/를')} 적용했습니다 · ${hit.abbr} — 식별자를 입력하세요` : `‘${name}’ 엔터티를 만들었습니다 — 식별자를 입력하세요 · 엔터티 용어는 [표준 맞추기]에서 신청합니다`, 'success');
  };

  /* ----- 물리 기준 · 사전에서 삭제된 용어(T-P3-015a) ----- */
  const liveDoc = !perf && !demo && snapRO === null && session.name === sessionName(area.id, area.version.ver);
  const sync = usePhysSync({
    api, doc, items, state, layout,
    areaId: area.id,
    ver: area.version.ver,
    on: liveDoc,
    editable: canEdit && !state.lock,
    work: workRec && workRec.ver === area.version.ver ? workRec.st : null,
    guard: () => live$.current.guard(),
    closed: () => open.closed,
    toast,
    // 초점이 띠에 있었으면 동기화 묶음 제목 또는 보기 전환 버튼으로(BH-model-500)
    onApplied: () => {
      const a = document.activeElement;
      if (a && a !== document.body && !a.closest('#ban-sync')) return;
      setTimeout(() => (syncSummary() ?? document.querySelector<HTMLElement>('#lp button.on'))?.focus(), 50);
    },
  });
  physHold.current = sync.holding;
  /** 사본(?snap= · 결재 중 숨김)을 그릴 때 그 사본의 버전 — 아래 확정 신청 부품이 채움 */
  const [copyVer, setCopyVer] = useState<number | null>(null);
  const goneTerms = useGoneTerms(api, area.id, liveDoc ? area.version.ver : copyVer, items, !perf && !demo, { seq: Math.max(state.ackSeq ?? 0, state.appliedSeq ?? 0), waiting: liveDoc && (state.unsaved > 0 || (state.pending ?? 0) > 0) });
  const goneLocked = !liveDoc || area.version.state !== 'edit' || state.lock?.reason === 'review' || state.lock?.reason === 'confirmed';
  const gone = useMemo(() => ({ terms: goneTerms, locked: goneLocked }), [goneTerms, goneLocked]);

  /* ----- Flow 노드 ----- */
  // 통합 배율(캔버스가 이 영역 · 보기에서 잰 값 — 목업 600 ~ 608줄)이 바뀌면 자리를 다시 계산한다(T-P2-G6F01 수정 2 · 3). spread = 위에서 읽은 그려진 배율
  // 물리 보기 = 마지막 [물리에 반영] 모델(BH-model-508 — 목업 physicalModel). 기준이 없거나 내 물리 편집을 옮기는 중이면 지금 모델 그대로
  const physBase = layout === 'P' && !sync.taking ? sync.base : null;
  // T-P5-406 · BH-model-561: 설정 › 시스템 컬럼 세트 — 물리 · 통합 노드 줄
  const sysSet = useSysSet();
  const phys = useMemo(() => {
    if (!physBase) return null;
    const x = physItems(items, physBase);
    return { shown: drawnItems(x.items, viewId), mark: { ...x, place: (id: string) => ghostPlace(doc, viewId, id) } };
  }, [items, physBase, viewId, doc]);
  const flow = useMemo(() => toFlow(phys?.shown ?? shown, { viewId, layout, selected, editing, rename, attrEdit, pending, fresh, spread, phys: phys?.mark, gone, sys: sysSet }), [phys, gone, shown, viewId, layout, selected, editing, rename, attrEdit, pending, fresh, spread, sysSet]);
  const nodes = useMemo(() => (drag.size ? flow.nodes.map((n) => (drag.has(n.id) ? { ...n, position: drag.get(n.id)! } : n)) : flow.nodes), [flow, drag]);

  /* ----- 키보드(캔버스 안에서만 — BH-model-229) ----- */
  const DIRS: Record<string, [number, number, string]> = { ArrowLeft: [-1, 0, '왼쪽'], ArrowRight: [1, 0, '오른쪽'], ArrowUp: [0, -1, '위'], ArrowDown: [0, 1, '아래'] };
  const nearest = (id: string, dx: number, dy: number): string | null => {
    const pos = positionsOf(shown, viewId);
    const o = pos.get(id);
    if (!o) return null;
    let best: string | null = null, bd = Infinity;
    for (const [k, p] of pos) {
      if (k === id) continue;
      const vx = p.x - o.x, vy = p.y - o.y;
      const along = vx * dx + vy * dy;
      if (along <= 0) continue;
      const d = along + Math.abs(vx * dy + vy * dx) * 2;
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    return best;
  };
  // G6F08 BH-model-221: 선택이 바뀐 뒤 다시 그려진 다음에 초점을 옮긴다(한 프레임 안에서는 이전 엔터티로 되돌아가는 일이 있었다)
  const focusNode = (id: string) => requestAnimationFrame(() => setTimeout(() => document.getElementById(`n-${id}`)?.focus({ preventScroll: true }), 30));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (e.defaultPrevented || t.closest('input, textarea, select, button, a, [contenteditable="true"], .rpanel, .cv-toolbar, .cv-zoom, .menu, [role="dialog"]')) return;
    for (const h of keyHandlers) if (h.handle(e.nativeEvent, ctx, singleKeysOn())) return e.preventDefault();
    const k = e.key, mod = e.ctrlKey || e.metaKey;
    if (k === 'Escape') {
      setToolRaw('select');
      setHint('');
      return;
    }
    if (mod) {
      const lk = k.toLowerCase();
      if (lk === 'z') return e.preventDefault(), e.shiftKey ? redo() : undo();
      if (lk === 'y') return e.preventDefault(), redo();
      if (k === '=' || k === '+') return e.preventDefault(), canvas.current?.zoomBy(1);
      if (k === '-') return e.preventDefault(), canvas.current?.zoomBy(-1);
      if (k === '0') return e.preventDefault(), canvas.current?.zoomTo(1);
      return;
    }
    if (e.shiftKey && e.code === 'Digit1') return e.preventDefault(), canvas.current?.fitAll();
    if (e.shiftKey && e.code === 'Digit2') {
      e.preventDefault();
      if (!selected || !canvas.current?.fitSel(selected)) toast('맞출 엔터티를 먼저 고르세요 · 전체 맞춤은 Shift+1', 'info');
      return;
    }
    const dir = DIRS[k];
    if (dir && selected) {
      e.preventDefault();
      if (e.shiftKey) {
        if (!guard()) return;
        // 보기 밖 엔터티(트리에서 고른 것)는 옮기지 않는다 — 쓰면 그 보기에 들어간다(TP2406g-01)
        const p = positionsOf(shown, viewId).get(selected);
        if (!p) return;
        ed.setPositions(doc, viewId, new Map([[selected, { x: p.x + dir[0] * 16, y: p.y + dir[1] * 16 }]]));
        return;
      }
      const n = nearest(selected, dir[0], dir[1]);
      if (!n) return setLive(`${dir[2]}에 엔터티가 없습니다`);
      select(n);
      canvas.current?.ensureVisible(n);
      focusNode(n);
      return;
    }
    if (k === 'Enter' && e.altKey && selected) return e.preventDefault(), startAttrKey(selected);
    if (k === 'Enter') {
      e.preventDefault();
      if (tool === 'entity') return placeEntity(freeSpot());
      if (selected) return startAttrKey(selected);
      return;
    }
    if (k === 'Insert' && selected) return e.preventDefault(), startAttrKey(selected);
    if (k === 'F2' && selected) return e.preventDefault(), nodeActions.renameStart(selected);
    if ((k === 'Delete' || k === 'Backspace') && selected) return e.preventDefault(), askDelete(selected);
    if (!singleKeysOn() || e.altKey) return;
    const lk = k.toLowerCase();
    if (lk === 'v') setTool('select');
    else if (lk === 'e') setTool('entity');
    else if (lk === 'm') setTool('memo');
  };

  /* ----- 확장 문맥 ----- */
  const actions: ModelActions = {
    setTool,
    select,
    guard,
    // 물리 배치는 예약 보기 phys(조정자 결정 ⑥), 논리 · 통합은 고른 보기(406g — 처음은 전체)
    setLayout: (l) => {
      setLayoutRaw(l);
      setPhysView(l === 'P');
    },
    setView: (id) => G.g.setView(id),
    toast: (t, type) => toast(t, type),
    toastActs: (t, type, acts) => toast(t, type, acts.filter((a): a is ToastAction => !!a)),
    editedActs: (t, acts) => edited(t, acts.filter((a): a is ToastAction => !!a)),
    undoAct,
    setHint,
    openPanel: () => setPanel((p) => ({ ...p, open: true })),
    undo,
    redo,
    autoLayout,
    reconnect: () => void reconnect(),
    startAttr,
    renameAttr: (eid, aid) => nodeActions.attrStart(eid, aid),
    selectAttr: setSelAttr,
    edited,
  };
  // 표 보기 판정 갱신 여부 — ACK 순번 · 확인 대기(판정 기준 basis.srcSeq와 비교, TPG6F08-R1-07)
  const gridSave = useMemo(() => ({ seq: state.ackSeq ?? 0, waiting: state.unsaved > 0 || (state.pending ?? 0) > 0 }), [state.ackSeq, state.unsaved, state.pending]);
  // 406g — 다이어그램 보기 · 표 보기 · 사전 탭 · 트리 연동 · 끌어 놓기(views/useModelG)
  /** 모델 검증 · 확정 신청 패널 닫기 — 트리 명령이 우측 패널을 열 때 그 자리를 비운다(목업 showRP · F-763). confirm은 아래에서 만들어 여기서 이어 둔다 */
  const closeConfirm = useRef<() => void>(() => {});
  const G = useModelG({
    // 물리 배치(phys)는 모든 엔터티를 그리므로 보기 기능(트리 표시 · 빈 보기 · 배치/빼기)에는 전체 보기로 보인다
    me, today, area, api, doc, items, layout, spread, save: gridSave, access, selected, selAttr, viewId: physView ? ed.ALL_VIEW : chosenView, setViewId, canvas, guard, edited, undoAct, select,
    toast: (t, type, acts) => toast(t, type, acts),
    selectAttr: setSelAttr,
    // 트리 명령이 쓰는 우측 패널 — 그 자리를 가리는 작업 패널(지운 항목 · 체크포인트)은 닫는다(목업 showRP · TPG6F09-04)
    openPanel: () => (setWork(null), closeConfirm.current(), setPanel((p) => ({ ...p, open: true }))),
    setTool,
    startAttr,
    renameEnt: (id) => nodeActions.renameStart(id),
    renameAttr: (eid, aid) => nodeActions.attrStart(eid, aid),
    askDelete,
    openTrash: () => setWork('trash'),
    onCand: (w) => candReg.current?.(w, dictPlace(area.id, area.version.ver, items.entities.find((e) => e.id === selected)), (n) => registeredText(w, n)),
    // 옮기기(T-P5-105 · 510) — 연결됨 + 저장 대기 편집 없음일 때만 서버 저장이 확인된 것
    saved: () => {
      const s = session.getState();
      return s.conn === 'online' && s.unsaved === 0 && (s.pending ?? 0) === 0;
    },
    clearUndo: () => {
      um.clear();
      setUndoSeq((n) => n + 1);
    },
  });
  /* ----- 복구 · 되돌리기(T-P2-406r — 복구 띠 · 가져오기 취소 · 작업본 기록 · 이동 가로채기) ----- */
  const q = useMemo(() => new URLSearchParams(here.search), [here.search]);
  const [work, setWork] = useState<WorkTab | null>(() => (q.has('trash') ? 'trash' : null));
  const [undoOf, setUndoOf] = useState<ModelImportHistoryEntry | null>(null);
  const [copies, setCopies] = useState(0);
  useEffect(() => {
    const kf = open.keepFail;
    if (!kf) return;
    kf.fn = () => toast('이 브라우저에도 보관하지 못했습니다 — 편집은 이 화면에만 있습니다(저장 안 됨 · 브라우저 보관도 실패)', 'danger');
    return () => {
      kf.fn = null;
    };
  }, [open]);
  const hasRole = access.state !== 'hidden';
  const editable = access.state === 'show' && !state.lock;
  // BH-model-016: 열 때 연결된 용어 신청 결과 알림(편집 가능한 작업 버전만 — 목업 2770 ~ 2778)
  useStdSettleToast({ api, areaId: area.id, ver: area.version.ver, on: editable && !perf && !demo && area.version.state === 'edit', me: me.id, toast });
  const cands = useModelCands({ api, uid: me.id, areaId: area.id, ver: area.version.ver, doc, items, on: !perf && !demo, editable: editable && !perf && !demo && snapRO === null && area.version.state === 'edit', writable: () => !writeBlock() && !holdNow(), guard, edited, toast });
  candReg.current = cands.register;
  // 523 — 결재 중 · 확정본은 그 문구, 그 밖의 막힘은 406 이유 그대로
  const workWhy =
    access.state === 'dim'
      ? access.cause === 'review'
        ? '결재 중에는 되돌릴 수 없습니다 — 신청을 회수한 뒤 하세요'
        : access.cause === 'confirmed'
          ? '확정본은 고칠 수 없습니다 — 다음 작업 버전에서 하세요'
          : access.reason
      : state.lock
        ? runtimeBlock(access, state.lock)
        : null;
  const rec = useRecoverBand({ session, state, store: recoverStore(), ownKey: open.keeper?.key ?? null, me: me.id, area, editable, canRun: guard, focus: q.get('recover') === '1', rkey: q.get('rkey'), toast, onView: () => void nav('/mypage#recovery'), onCount: setCopies, off: !!demo });
  const imps = useImportBatches(area.id, !perf).data ?? [];
  // 이 버전에서 취소할 수 있는 묶음만(TP2406r-08) — 계약에 버전 칸이 없으면 비어 띠 · 메뉴 · 패널 버튼이 숨는다
  const undoImps = imps.filter((b) => undoableInVersion(b, area.version.ver));
  const impBand = editable && !perf && undoImps[0] ? <ImportBand areaId={area.id} ver={area.version.ver} batch={undoImps[0]} onUndo={(b) => guard() && setUndoOf(b)} /> : null;
  const cps = checkpointPort();
  const latestImp = undoImps[0];
  const workMenu = perf
    ? undefined
    : {
        work: cps ? () => setWork('cps') : null,
        trash: hasRole ? { n: delGroups(doc, { me: me.id }).length, fn: () => setWork('trash') } : null,
        impundo:
          hasRole && latestImp
            ? {
                label: `가져오기 취소(${fmtAt(latestImp.appliedAt)} · ${latestImp.tables}개)…`,
                why: workWhy,
                fn: () => {
                  if (workWhy) return toast(workWhy, 'info');
                  if (guard()) setUndoOf(latestImp);
                },
              }
            : null,
      };
  // 지운 사람 · 가져온 사람 이름 — 나도 이름으로(목업 delGroups uName — BH-model-514)
  const people = usePeople(api, area.id, area.version.ver, work !== null && !perf && snapRO === null);
  const nameOf = (id: string) => (id === me.id ? me.name : (state.others.find((o) => o.id === id)?.name ?? people(id)));
  const idem = useIdempotency();
  /** 지운 항목 완전히 지우기(BH-model-516) — 같은 묶음 · 같은 항목의 결과를 모르면 같은 키로 다시 */
  const purge = async (grp: string, itemKeys: string[]) => {
    const r = await purgeTrash(api, { areaId: area.id, ver: area.version.ver, grp, itemKeys, key: idem.key(JSON.stringify([area.id, area.version.ver, grp, itemKeys])) });
    idem.settle(r);
    return purgeResultOf(r);
  };
  // 603 확정 신청 부품(T-P2-603w — 꽂는 자리 계약 model-confirm/types.ts)
  // TP705f-02: 진행 띠에 주 버튼이 보이는 중(ModelFlowBand가 알림) — 머리 [확정 신청]은 보조로(BH-model-498)
  const [bandPrimary, setBandPrimary] = useState(false);
  // G6F02(BH-model-349 · 364): 603 패널을 닫으면 — 1920 미만 · 선택 없음이면 우측 패널을 모두 접고, 아니면 엔터티 패널
  const onConfirmPanel = useCallback(
    (n: string | null) => setPanel((p) => (n ? { ...p, open: true } : narrow && !selected ? { ...p, open: false, pinned: false } : { ...p, open: true })),
    [narrow, selected],
  );
  // G6F02: 검증 패널 쓰기 손잡이(예외 · 정의 · PK 필수) · 항목 → 보기에 없으면 전체 보기로 · 가운데로(343) · [관계 열기](465)
  const canEditArea = hasRole && !(access.state === 'dim' && (access.cause === 'scope' || access.cause === 'off')) && state.lock?.reason !== 'revoked' && state.lock?.reason !== 'expired';
  const confirmEdit = hasRole && snapRO === null ? { doc, guard, writable: () => !writeBlock() && !holdNow(), edited, canEditArea, undoSeq } : null;
  const confirmFocus = (eid: string, aid?: string) => {
    if (!shown.entities.some((e) => e.id === eid)) setViewId(ed.ALL_VIEW);
    select(eid);
    if (aid) setSelAttr(aid);
    setTimeout(() => canvas.current?.center(eid), 0);
  };
  // TPG6F02-09: 작업 패널(지운 항목 · 체크포인트)이 열려 있었으면 닫는다 — 그 자리에 관계 패널이 보이게(목업 1474줄 showRP)
  const confirmRel = (rid: string) => (setWork(null), setSelected(rid), setSelAttr(null), setPanel((p) => ({ ...p, open: true })));
  // F-817: ‘v<기준> 확정본과 비교’ 토스트 [시점 비교 열기] → 작업본 기록의 시점 탭에서 확정본 비교를 연다
  const [openBase, setOpenBase] = useState(false);
  const onCompareBase = () => (closeConfirm.current(), setWork('cps'), setOpenBase(true));
  // 도메인 보안 값(T-P3-803) — 속성 표 · 보안 탭 · 표 보기 · ERD · 모델 검증이 같은 값을 본다
  const privacy = useDomainSecurity(system.code, perf || demo ? null : items.entities);
  const confirm = useConfirmCtl(confirmHostOf({ privacy: privacy.look, privacyWait: privacy.look ? null : { state: privacy.error ? 'failed' : 'pending', retry: privacy.retry }, area, system, state, entities: items.entities, items, doc, search: loc.search, demo: perf || !!demo, onFocus: confirmFocus, onOpenPanel: onConfirmPanel, flowbandPrimary: bandPrimary, edit: confirmEdit, onOpenRelation: confirmRel, sync: { base: sync.base, seq: sync.seq, n: sync.list.length, why: sync.why, apply: sync.apply }, gone: gone.locked ? undefined : gone.terms, ...(cps && !perf && !demo ? { onCompareBase } : {}) }));
  const snapVer = confirm.view.kind === 'snap' ? confirm.view.ver : confirm.view.kind === 'reviewHidden' ? confirm.view.base : null;
  useEffect(() => setCopyVer(snapVer), [snapVer]);
  closeConfirm.current = () => {
    if (confirm.panel) confirm.open(null);
  };
  reviewDoc.current = confirm.view.kind === 'review' && confirm.view.docId ? `${confirm.view.docId}${confirm.view.step ? ` ${STEP_NAME[confirm.view.step]}` : ''}` : null;
  // BH-model-474: 다른 화면에서 model?area&check=1로 오면 모델 검증 패널을 연다 — 주소는 그대로(목업 1491줄), 같은 이동(location.key)마다 한 번
  const checkQ = new URLSearchParams(loc.search).get('check') === '1';
  // 소비 상태(이 이동에서 이미 열었나)는 편집기 위(ModelScreen)에 — 버전 · 원본이 바뀌어 편집기가 다시 열려도 같은 이동이면 다시 열지 않는다(F-670)
  const openConfirm = confirm.open;
  useEffect(() => {
    if (!checkQ) {
      checkSeen.current = null;
      return;
    }
    if (checkSeen.current === loc.key) return;
    checkSeen.current = loc.key;
    openConfirm('check');
  }, [checkQ, loc.key, openConfirm]);
  // BH-model-491: &then=std — 서버 저장이 확인되면 곧바로 표준 맞추기(f=todo)로(목업 3407). 사본 · 저장 실패 · 잠김이면 남는다. 같은 이동마다 한 번,
  // 돌아오기(뒤로)가 다시 넘어가지 않게 주소를 바꿔 넣는다(replace)
  const thenQ = wantsThenStd(loc.search);
  const thenSeen = useRef<string | null>(null);
  // G6F3-01: 편집 가능한 작업본에만 — ?snap= 없이 연 검토 중 · 확정 버전(처음부터 조회 전용 세션 · state.lock 없음)은 남는다
  const thenVer = area.off ? 'off' : area.version.state === 'review' || area.version.state === 'confirmed' ? area.version.state : 'work';
  const thenNow = thenQ ? thenStdStep({ snap: snapRO !== null, conn: state.conn, save: state.save.kind, unsaved: state.unsaved, lock: state.lock?.reason ?? null, verState: thenVer, canEdit }) : null;
  useEffect(() => {
    if (!thenNow || thenNow === 'wait' || thenSeen.current === loc.key) return;
    thenSeen.current = loc.key;
    if (thenNow === 'go') void nav(stdUrl(area.id), { replace: true });
  }, [thenNow, loc.key, area.id, nav]);
  // ‘처음 표준화’ 진행 띠(BH-model-472 · 492) — 권한 · 숫자
  const bandActor = meToActor(me);
  const bandCtx = { ...rulesCtxFor(bandActor, today), systemOfArea: (x: string) => (x === area.id ? system.code : null) };
  const bandTarget = { system: system.code, area: area.id };
  const bandNoRole = !canUser(bandCtx, bandActor, 'model.edit', bandTarget);
  const own = items.entities.filter((e) => !e.ref);
  // 준수율 막대 · 영역 메뉴 ‘표준 맞추기’ 배지(목업 updateComp 459 · areaNavBad 1818)
  // TPG6F29-02: 사본 화면은 본문 extra(snapshotExtraOf)를 산출물과 같은 우선순위로 병합
  const comp = useMemo(() => compOf(items, system.dbms, snapshotExtraOf(doc), gone.locked ? undefined : gone.terms, confirm.policy), [items, system.dbms, doc, gone, confirm.policy]);
  // TP705f-01: 판정(std-align)에 쓰이는 문서 값 — 바뀌면 띠가 판정 머리를 다시 읽는다
  const bandSig = useMemo(
    () => JSON.stringify(items.entities.filter((e) => !e.ref).map((e) => [e.id, e.name, e.phys, e.attrs.map((a) => [a.id, a.name, a.phys, a.dom, a.type, a.len, a.scale])])),
    [items.entities],
  );
  // TP705f-03: 열람 판정이 끝났고 공동 편집 작업본을 그리는 중일 때만 띠 — 사본 · 결재 중 제출본 열람 제한(reviewHidden) · 판정 대기(loading)는 아님
  const bandLive = snapRO === null && (confirm.view.kind === 'work' || confirm.view.kind === 'review' || confirm.view.kind === 'confirmed');
  const ck = confirm.items ? checkCounts(confirm.items) : { block: 0, warn: 0 };
  // 작성 상태 머리(FB-3): 배지 ‘v<n> · <작성 상태>’ · #work-done — 사본 보기 · 성능 시험 화면은 잠금 배지 그대로(목업 drawWorkBar SNAP · DEMO)
  const wbIn = { version: area.version, work: workRec, ents: own.length, access, off: area.off, snap: snapRO !== null || perf, locked: !!state.lock };
  const wb = workButton(wbIn);
  const onWorkBtn = () => {
    if (wb?.why) return toast(wb.why, 'info');
    if (!guardBase()) return;
    if (isWorkDone(area.version, work$.current, entsNow())) {
      void putWork('doing').then((ok) => ok && toast(WORK_UNDONE, 'info'));
      return;
    }
    if (isServerPending(session.getState())) return toast(WORK_PENDING, 'danger');
    setDoneAsk({ rev: workRevOf(work$.current, area.version.ver), ents: entsNow(), doc: docRev.current });
  };
  // 캔버스가 실제로 그린 버전(TP3033-02) — 작업본 세션이면 영역의 지금 버전, 사본 · 확정본(docSourceOf)이면 그 사본의 버전. 열 수 없는 빈 캔버스면 null.
  // 판정을 다시 읽는 동안(loading)은 앞의 값 유지 — 캔버스도 앞의 문서를 그대로 그린다(useDocSource와 같은 규칙, 문서가 바뀌면 편집기가 다시 마운트)
  const drawnVer = useRef<number | null>(null);
  if (session.name === sessionName(area.id, area.version.ver)) drawnVer.current = area.version.ver;
  else if (confirm.view.kind === 'snap') drawnVer.current = confirm.view.ver;
  else if (confirm.view.kind === 'reviewHidden') drawnVer.current = confirm.view.base;
  /** ERD 이미지 내보내기(T-P3-033) — 지금 캔버스의 노드 · 선 · 보이는 자리 */
  const erd = useErdExport({
    drawnVer,
    me, area, system, layout,
    grab: () => {
      const r = (cvRef.current?.querySelector('.cv-flow-wrap') ?? cvRef.current)!.getBoundingClientRect();
      const a = canvas.current!.toFlow(r.left, r.top), z = canvas.current!.zoom();
      return { nodes, edges: flow.edges, rect: { x: a.x, y: a.y, w: r.width / z, h: r.height / z } };
    },
  });
  const workHead: WorkHead = { badge: wbIn.snap ? null : workBadge(area.version, workRec, own.length), btn: wb ? { ...wb, onClick: onWorkBtn } : null };
  // 실시간 결재 잠금(세션 lock review · confirmed)이 버전 목록 재조회보다 먼저 — 진행 띠 단추를 바로 흐리게(F-669 · BH-model-492)
  const lockState = state.lock && (state.lock.reason === 'review' || state.lock.reason === 'confirmed') && (state.lock.ver === undefined || state.lock.ver === area.version.ver) ? state.lock.reason : null;
  const verState = lockState ?? (confirm.cur && confirm.cur.ver === area.version.ver ? confirm.cur.state : area.version.state);
  const ctx: ModelCtx ={ me, area, system, doc, session, state, items, access, layout, viewId, tool, selected, selAttr, layoutBusy, canUndo: um.undoStack.length > 0, canRedo: um.redoStack.length > 0, actions, g: G.g, confirm, attrEdit, sync, gone, bad: comp.bad };
  const regBanners = bannerItems.map((b) => ({ id: b.id, el: b.render(ctx) })).filter((b) => b.el);
  // 목업 BAN 순서(off · rec · lock · view · … · gate · imp · big — F-600) — 복구 띠 · 가져오기 띠도 같은 순번으로
  const banners = arrangeBanners([...regBanners, ...[{ id: 'rec', el: rec.band }, { id: 'left', el: cands.band }, { id: 'imp', el: impBand }].filter((b) => b.el)]);
  const selEnt = items.entities.find((e) => e.id === selected);
  const delEnt = delAsk ? items.entities.find((e) => e.id === delAsk) : undefined;
  const others = state.others.filter((o) => o.mode === 'edit');
  const empty = !items.entities.length && !pending;

  return (
    <PrivacyContext.Provider value={privacy}>
    <div id="content" className={`page model-page${access.state !== 'show' ? ' viewonly' : ''}`}>
      <ModelHead demo={demo} bad={comp.bad} me={me} area={area} system={system} state={state} access={access} onRetry={retrySave} confirm={confirm} work={workMenu} copyTail={copies > 0} workHead={workHead} erd={erd} />
      <div className="compbar">
        <CompBar
          comp={comp}
          areaId={area.id}
          cand={cands.open}
          onJump={() =>
            // 보기 밖 대상 = 전체 보기로 바꾼 뒤 가운데에(목업 focusEnt 1651 · TP3017-02)
            jumpBad({
              items,
              dbms: system.dbms,
              base: snapshotExtraOf(doc),
              policy: confirm.policy,
              inView: (id) => shown.entities.some((e) => e.id === id),
              showAll: () => G.g.setView(ed.ALL_VIEW),
              select,
              center: (id) => canvas.current?.center(id),
              toast,
            })
          }
        />
        <ReviewStat ctl={confirm} />
        <span className="grow" />
        <span className="caption faint" id="sel-info">
          {selEnt ? `선택: ${selEnt.name}` : '선택 없음'}
        </span>
      </div>
      <ModelFlowBand
        area={area}
        state={verState}
        live={bandLive}
        sig={bandSig}
        unsaved={state.unsaved}
        onPrimary={setBandPrimary}
        ents={own.length}
        attrs={own.reduce((k, e) => k + e.attrs.length, 0)}
        block={ck.block}
        warn={ck.warn}
        noRole={bandNoRole}
        noSubmit={bandNoRole || !canUser(bandCtx, bandActor, 'model.submit', bandTarget)}
        onCheck={() => openConfirm('check')}
      />
      <div className="page-body">
        <div id="cv" ref={cvRef} tabIndex={G.g.grid ? -1 : 0} className={`tool-${tool}${state.conn === 'offline' ? ' offline' : ''}${G.dropping ? ' dropping' : ''}${G.placing ? ' placing' : ''}`} onKeyDown={onKey} aria-label="모델 캔버스" {...G.cvDrop}>
          <div className="cv-toolbar" role="toolbar" aria-label="캔버스 도구">
            {toolbarItems.map((i) => (
              <Fragment key={i.id}>
                {i.render(ctx)}
              </Fragment>
            ))}
          </div>
          {hint && (
            <div className="cv-hint" id="hint" role="status" aria-live="polite">
              {hint}
            </div>
          )}
          {!panel.open && (
            <button type="button" className="rp-tab" id="rp-tab" title="우측 패널 열기" style={{ display: 'flex' }} onClick={() => setPanel((p) => ({ ...p, open: true, pinned: !selected }))}>
              ‹ 패널
            </button>
          )}
          <BannerBox
            banners={banners}
            open={banOpen}
            setOpen={(v) => {
              setBanOpen(v);
              try {
                localStorage.setItem(`neodb-ban-open-${me.id}`, v ? '1' : '0');
              } catch {
                /* 기억 못 해도 화면은 바뀐다 */
              }
            }}
          />
          <NodeActionsContext.Provider value={nodeActions}>
          {/* 물리명 미리보기 판정은 여기 한 곳 — 통합 보기 + 지금 편집할 수 있음(TPG6F17-01) */}
          <PhysPreviewOn.Provider value={layout === 'A' && canEdit}>
            <Canvas
              ref={canvas}
              nodes={nodes}
              edges={flow.edges}
              scope={scope}
              spread={spread}
              uid={me.id}
              lodSel={lodSel}
              onLodSel={setLodSel}
              // 선택에 딸린 참조 안내 띠(ref)는 내용을 밀지 않는다 — 누르는 순간 밀리면 손을 뗀 곳이 바탕이 되어 선택이 풀린다(BH-model-217 · 목업 model.css 104 덧그림)
              bannerH={banners.some((b) => b.id !== 'ref') ? 40 : 0}
              onHint={(t) => toast(t, 'info')}
              perf={perf ? recordFirst : undefined}
              onPaneClick={(p) => {
                if (tool === 'entity') return placeEntity(p);
                if (tool === 'memo') {
                  if (!guard()) return;
                  // 통합에서 만든 메모 = 논리 메모(목업 1882줄 — 자리는 논리 좌표로, BH-model-211)
                  const at = unspreadPos(p, layout, spread);
                  ed.createMemo(doc, { text: '', x: snap(at.x), y: snap(at.y), view: viewId, by: me.name });
                  setToolRaw('select');
                  setHint('');
                  return;
                }
                if (selected) select(null);
              }}
              onPaneDouble={(p) => {
                if (tool === 'select' && canEdit) placeEntity(p);
              }}
            />
          </PhysPreviewOn.Provider>
          </NodeActionsContext.Provider>
          {empty && (
            // 표가 덮으면 시작 안내(가져오기 링크 · [직접 그리기])도 탭 순서에서 뺀다(TP2406g-05)
            <div className="vempty cv-start" id="cv-start" inert={G.g.grid}>
              {canEdit ? (
                <>
                  <b>아직 엔터티가 없습니다 — 어떻게 시작할까요?</b>
                  <div className="cv-start-b">
                    <a className="btn primary" href={`/import-excel?area=${encodeURIComponent(area.id)}`} onClick={(e) => (e.preventDefault(), void nav(`/import-excel?area=${encodeURIComponent(area.id)}`))}>
                      모델 엑셀로 시작
                    </a>
                    <a className="btn" href={`/import?area=${encodeURIComponent(area.id)}`} onClick={(e) => (e.preventDefault(), void nav(`/import?area=${encodeURIComponent(area.id)}`))}>
                      DDL로 시작
                    </a>
                    <button type="button" className="btn" id="cv-start-draw" onClick={() => setTool('entity')}>
                      직접 그리기
                    </button>
                  </div>
                </>
              ) : (
                <b>아직 엔터티가 없습니다</b>
              )}
            </div>
          )}
          {overlays.map((o) => (
            <o.Component key={o.id} ctx={ctx} />
          ))}
          {G.overlay}
          <div className="sr-only" aria-live="polite" id="cv-live">
            {live}
          </div>
        </div>
        {confirm.panel === 'check' ? (
          <CheckPanel ctl={confirm} />
        ) : confirm.panel === 'confirm' ? (
          <ConfirmPanel ctl={confirm} />
        ) : work ? (
          <WorkPanel
            tab={work}
            setTab={setWork}
            onClose={() => setWork(null)}
            doc={doc}
            rev={items}
            me={me.id}
            area={area.id}
            ver={area.version.ver}
            appliedSeq={state.appliedSeq ?? null}
            act={hasRole}
            why={workWhy}
            canRun={guard}
            names={nameOf}
            imports={imps}
            onUndoImport={(b) => setUndoOf(b)}
            canUndo={(b) => undoableInVersion(b, area.version.ver)}
            cps={cps}
            reload={batchTick}
            toast={toast}
            undoAct={undoAct}
            purge={perf || demo ? undefined : purge}
            openBase={openBase}
            onBaseOpened={() => setOpenBase(false)}
          />
        ) : panel.open && <RightPanel ctx={ctx} wide={panel.wide} onWide={() => setPanel((p) => ({ ...p, wide: !p.wide }))} onClose={() => setPanel((p) => ({ ...p, open: false, pinned: false }))} />}
      </div>
      {G.portal}
      {rec.dialog}
      {cands.dialog}
      {/* T-P5-406 · RP-R03: 공통 엔터티 라이브러리 창 · 열 때 원본 새 확정본 토스트 */}
      {!perf && !demo && <LibraryHost ctx={ctx} />}
      {undoOf && <ImportUndoDialog areaId={area.id} batch={undoOf} canRun={guard} onClose={() => setUndoOf(null)} imported={items.entities.filter((e) => e.imp === undoOf.id)} />}
      {!perf && <LeaveGuard session={session} keeper={open.keeper ?? null} place={`${area.name} · v${area.version.ver}`} areaName={(id) => (id === area.id ? area.name : undefined)} beforeLeave={() => [...open.beforeClose].forEach((fn) => fn())} pendingInput={() => attrQ.pending() > 0} onDiscard={(x) => void postDiscardLeave(api, { areaId: area.id, ver: area.version.ver, ...x })} />}
      {delEnt && (
        <DeleteEntityDialog
          entity={delEnt}
          items={items}
          editor={editing.get(delEnt.id) ?? null}
          onCancel={() => setDelAsk(null)}
          onOk={(childFk) => {
            setDelAsk(null);
            if (!guard()) return;
            const r = ed.removeEntity(doc, delEnt.id, me.id, childFk);
            if (!r.ok) return;
            select(null);
            const fk = r.attrs.length || items.relations.filter((x) => x.from === delEnt.id).reduce((n, x) => n + x.fk.length, 0);
            edited(`‘${delEnt.name}’${jr(delEnt.name, '을/를')} 삭제했습니다 · 관계 ${r.relations.length}${fk ? ` · FK ${fk} ${childFk === 'delete' ? '삭제' : '일반 속성으로 유지'}` : ''}`);
          }}
        />
      )}
      {layoutAsk && (
        <ConfirmDialog
          title="계층 자동 배치"
          danger={false}
          ok="자동 배치 적용"
          onCancel={() => setLayoutAsk(false)}
          onOk={() => void runAutoLayout()}
          body={
            <p>
              엔터티 위치를 계층에 맞춰 다시 놓습니다.
              {others.length > 0 && ` 접속 중인 ${others.length}명(${others.map((o) => o.name).join(', ')})의 화면도 같이 바뀝니다.`} 적용 뒤 Ctrl+Z로 되돌릴 수 있습니다.
            </p>
          }
        />
      )}
      {doneAsk && (
        <ConfirmDialog
          title={WORK_DONE_ASK}
          danger={false}
          ok={WORK_DONE_ASK}
          onCancel={() => setDoneAsk(null)}
          onOk={() => {
            const ask = doneAsk;
            setDoneAsk(null);
            if (!guardBase()) return;
            if (isServerPending(session.getState())) return toast(WORK_PENDING, 'danger');
            // 창을 연 뒤 모델 · 작성 상태가 바뀌었으면 실행하지 않음(목업 F3-06)
            if (workRevOf(work$.current, area.version.ver) !== ask.rev || entsNow() !== ask.ents || docRev.current !== ask.doc) return toast('확인 창을 연 뒤 모델이나 작성 상태가 바뀌었습니다 — 최신 요약으로 다시 표시하세요', 'info');
            void putWork('done').then((ok) => ok && toast(workDoneToast(area.version.ver), 'success'));
          }}
          body={
            <>
              <div className="mline">
                <span>
                  <b>{doneAsk.ents}</b>엔터티
                </span>
                <span>
                  <b>—</b>준수율
                </span>
                <span>
                  <b>—</b>미준수
                </span>
                <span>
                  <b className={ck.block ? 'u-danger' : ''}>{confirm.privacyWait && !ck.block ? '—' : ck.block}</b>확정 신청 때 막는 항목
                </span>
              </div>
              <div className="caption muted u-mt-8">{workDoneText(area.version.ver, ck.block)}</div>
            </>
          }
        />
      )}
      {workAsk && (
        <ConfirmDialog
          title={WORK_ASK.title}
          danger={false}
          ok={WORK_ASK.ok}
          onCancel={() => setWorkAsk(false)}
          onOk={() => {
            setWorkAsk(false);
            if (!guardBase()) return;
            void putWork('doing', WORK_UNDO_FAIL).then((ok) => ok && toast(WORK_UNDONE_EDIT, 'info'));
          }}
          body={<p>{workAskBody(area.version.ver, workRec)}</p>}
        />
      )}
    </div>
    </PrivacyContext.Provider>
  );
}
