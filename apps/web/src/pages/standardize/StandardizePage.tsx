/**
 * 표준 맞추기(SC-34 — 목업 standardize.html). 목록 = stdAlignList(판정 투영 — 서버 st · code · actions · proposal만 씀),
 * 처리 고르기는 화면 상태(서버에 저장하지 않음), [선택 적용] = stdAlignPreview → 적용 창 → flow.ts 순서(용어 신청 → 재미리보기 → 적용).
 * 권한: 보기 model.view(범위 밖 영역 = 403 화면), 고르기 · 적용 model.edit + 작업본(아니면 조회 전용 띠 · 체크 · 처리 · 일괄 막대 숨김), 용어 신청 dict.request.
 * 성공하면 돌아갈 주소(back — 같은 출처 경로만, 없으면 모델 화면)로 이동하며 이동 상태에 flash와 결과(stdApplied)를 싣는다(sessionStorage 쓰지 않음).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { canUser, inScope } from '@neodb/rules';
import { POLICY_NA_FIELD, type StdAlignAction, type StdAlignItemKind, type StdAlignValues } from '@neodb/domain';
import { newIdemKey } from '../../lib/idempotency';
import { propose } from '../rules/policyPort';
import { naRuleToast, sendNaRule } from './naRule';
import type { Area } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { authRedirect, deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { failureText } from '../../session/failure';
import { flashState, useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { AreaCrumbs, AreaFail, AreaNav, NEED_VIEW, useAreaSystem } from '../ddl/AreaHead';
import { josa } from '../system/areaRules';
import { confirmRow, docIdsOf, dropStaleKeys, excludedOf, livePicks, markGone, newFlowState, rebase, runApply, seedListDiff, seedReview, type FlowState } from './flow';
import { actorRefused } from '../../session/actor';
import { checkpointPort } from '../model/history/checkpointPort';
import { UNDO_LABEL, undoStdApply } from './undo';
import { claimImport, importUsed, normImportId } from './importOnce';
import { pinExWhy, pinGate, pinPicks, pinRows, type Pin, type PinInput, type PinNow } from './pin';
import { ME_QUERY_KEY } from '../../session/sessionIdentity';
import { CATALOG_KEY, CatalogError, useAreas, useSystems } from '../system/useCatalog';
import { bridgeState, leaveTree, publishTree, setTreeHandler, type TreeEvent } from '../../shell/treeCmdBus';
import type { EntitySnap } from '@neodb/model-doc';
import { applyStd, createTermRequest, domainName, listStdAll, previewStd, rowKey, searchTerms, type StdAlignList, type StdAlignPick, type StdAlignPreview, type StdAlignRow } from './port';
import { candItems } from './candReg';
import { CAND_KEY, candRegistration, registerFailText } from '../candidates/candPort';
import { CHIPS, HOLD_TEXT, analyzedText, applyFlash, barSummary, chipCount, chipCountsWith, keepAudit, lockText, verTopic, defaultChecked, emptyText, excludedAll, firstAction, isRequest, parseStdSearch, rowMatches, stateFailure, termRequestItems, urlF, type ChipKey, type Sel } from './rules';
import { StdTable, type Recorded } from './StdTable';
import { ApplyDialog, ExDialog, NaDialog, type ApplyPickView } from './StdDialogs';
import { applyPrimary, bandClosed, bandCur, bandEnts, bandShown, bandSteps, closeBand } from './band';
import { FlowBand } from './FlowBand';
import { NO_TARGET, noDictTargets, wizardHandoff } from '../term-wizard/handoff';
import { getCompliance } from '../ddl/outputsPort';

export const STD_KEY = ['std-align'] as const;
const POLL_MS = 3000;
const POLL_MAX = 10;
/** 미리보기 · 적용 한 번의 행 한도(계약 std-align StdAlignPreviewRequest · ApplyRequest picks maxItems) */
const MAX_PICKS = 2000;

class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: { code: string; message: string },
  ) {
    super(error.message);
  }
}

/**
 * 강제 조회 전용(잠금 · 권한 바뀜 뒤) — 영역 단위로 StdScreen 밖에 둔다(TP2504-06). 영역 재조회 실패로 오류 화면(AreaFail)이 떠
 * StdScreen이 내려갔다 다시 올라와도 남는다. 값 = 강제한 세대 — 확인 중에 또 강제되면 그 확인은 풀지 못한다.
 */
interface ForcedRO {
  gen(area: string): number | undefined;
  force(area: string): void;
  /** gen이 지금 세대와 같을 때만 푼다 */
  release(area: string, gen: number | undefined): void;
}
function useForcedRO(): ForcedRO {
  const map = useRef(new Map<string, number>());
  const seq = useRef(0);
  const [, bump] = useState(0);
  return useMemo(
    () => ({
      gen: (a) => map.current.get(a),
      force: (a) => {
        map.current.set(a, ++seq.current);
        bump((x) => x + 1);
      },
      release: (a, g) => {
        if (g === undefined || map.current.get(a) !== g) return;
        map.current.delete(a);
        bump((x) => x + 1);
      },
    }),
    [],
  );
}

/** 표준 제외 규칙 추가 신청을 못 할 때(검수 기준 제안 권한 dict.view 없음)의 흐리게 이유 */
const NA_RULE_OFF = '검수 기준 제안 권한이 없어 신청할 수 없습니다';

export function StandardizePage() {
  const loc = useLocation();
  const search = useMemo(() => parseStdSearch(loc.search), [loc.search]);
  const { area, system, error, retry } = useAreaSystem(search.area);
  const forced = useForcedRO();
  if (!search.area) return <DefaultArea />;
  if (error) return <AreaFail error={error} onRetry={retry} what="표준 맞추기" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  return <StdScreen key={area.id} forced={forced} />;
}

/**
 * 영역 없이 연 /standardize — 담당 시스템(공통 inScope — 담당 범위 ‘전체’ 포함, 없으면 목록의 첫 시스템)을 차례로 보며 연다(R-18 · 29-rbac-r2 60).
 * model.edit 권한이 있으면 편집할 수 있는 영역(사용 중 · 작업 중 · 그 영역에 model.edit)을 먼저 찾고, 없으면 볼 수 있는 첫 영역.
 * 권한이 없으면(조회 전용) 볼 수 있는 첫 영역. 다른 주소 값(f · e 등)은 그대로 둔다.
 * 영역 목록 조회가 실패하면 — 앞에서 찾은 후보가 있으면 그 후보로, 없으면 404가 아니라 오류 + 다시 시도(TPG6F06-R1-09). 모두 비면 404
 */
function DefaultArea() {
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const sys = useSystems();
  const cands = useMemo(() => {
    if (!sys.data) return null;
    const mine = sys.data.filter((s) => inScope(me, s.code));
    return (mine.length ? mine : sys.data.slice(0, 1)).map((s) => s.code);
  }, [sys.data, me]);
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const editor = canUser(ctx, actor, 'model.edit');
  const editable = (x: Area) => !x.off && x.version.state === 'edit' && canUser({ ...ctx, systemOfArea: (id: string) => (id === x.id ? x.systemCode : null) }, actor, 'model.edit', { system: x.systemCode, area: x.id });
  const viewable = (xs: readonly Area[]) => xs.find((x) => !x.off) ?? xs[0];
  const [i, setI] = useState(0);
  /** 편집할 수 있는 영역이 없을 때 쓸 첫 영역(사용 중 우선) · 조회 권한 없음(403)을 본 적 있는가 */
  const [seen, setSeen] = useState<{ first: string | null; denied: boolean }>({ first: null, denied: false });
  const code = cands?.[i] ?? null;
  const areas = useAreas(code);
  const denied = areas.error instanceof CatalogError && areas.error.status === 403;
  const failed = !!areas.error && !denied;
  const pick = areas.data ? (editor ? areas.data.find(editable) : viewable(areas.data)) : undefined;
  const more = !!cands && i < cands.length - 1;
  const settled = !!areas.data || denied;
  useEffect(() => {
    if (!settled || pick || !more) return;
    const f = areas.data ? viewable(areas.data) : undefined;
    setSeen((s) => ({ first: s.first ?? f?.id ?? null, denied: s.denied || denied }));
    setI((n) => n + 1);
  }, [settled, pick, more, areas.data, denied]);
  if (sys.error || (cands && !cands.length)) return <Navigate to="/error?code=404" replace />;
  if (failed && !seen.first) {
    // F-744: 영역 목록 404 = 시스템 목록을 읽은 뒤 그 시스템이 지워짐 — 오류 화면이 아니라 [다시 시도], 다시 시도는 시스템 목록부터 다시 읽어 처음 후보부터
    const gone = areas.error instanceof CatalogError && areas.error.status === 404;
    const retry = gone
      ? () => {
          setSeen({ first: null, denied: false });
          setI(0);
          void sys.refetch().then(() => areas.refetch());
        }
      : () => void areas.refetch();
    return <AreaFail error={areas.error} onRetry={retry} what="표준 맞추기" retry404 />;
  }
  if (!failed && (!settled || (!pick && more))) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  const last = areas.data ? viewable(areas.data) : undefined;
  const id = pick?.id ?? seen.first ?? last?.id ?? null;
  if (!id) return <Navigate to={seen.denied || denied ? forbiddenPath(NEED_VIEW) : '/error?code=404'} replace />;
  const q = new URLSearchParams(loc.search);
  q.set('area', id);
  return <Navigate to={`/standardize?${q.toString()}`} replace />;
}

/** 적용 창이 다루는 행 — 고른 처리 + 열 때의 행 표시 정보(목록에서 사라져도 그린다 — TP2504-R2-01) + 흐름 행 고정 사본(T-P2-504r — 보내는 본문은 여기서) */
interface ApplySet {
  /** screen = 화면의 고른 행(지금 고른 행과 대조) · band = 승인 띠 [반영](그 행만 — 고른 행은 띠가 정함) */
  src: 'screen' | 'band';
  sels: ReadonlyMap<string, Sel>;
  rows: ReadonlyMap<string, StdAlignRow>;
  pin: Pin;
}
/**
 * 창 없이 바로 반영한 승인 용어 [반영]의 시도(TP3018-02 · R1-02) — 흐름 상태(st: 멱등 키 · 결과 불명 본문)를 시도에 묶는다.
 * 그 뒤 다른 창이 flowRef를 바꿔도 이 시도의 [다시 시도]는 이 st로 같은 본문 · 같은 키를 재전송한다(ST-R07 · flow runApply pending)
 */
interface DirectRun {
  set: ApplySet;
  preview: StdAlignPreview;
  st: FlowState;
}
const NA_WHY = '비대상으로 지정할 행을 먼저 고르세요';
const rowLabel = (r: StdAlignRow) => (r.kind === 'entity' ? r.entityName : `${r.entityName}.${r.name}`);

function StdScreen({ forced }: { forced: ForcedRO }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const search = useMemo(() => parseStdSearch(loc.search), [loc.search]);
  const { area, system } = useAreaSystem(search.area);
  useDocTitle('표준 맞추기');
  const areaId = area!.id;
  const v = area!.version;
  const ver = search.ver ?? v.ver;
  const actor = meToActor(me);
  const ctx = { ...rulesCtxFor(actor, today), systemOfArea: (x: string) => (x === areaId ? system!.code : null) };
  const target = { system: system!.code, area: areaId };
  const canEditPerm = canUser(ctx, actor, 'model.edit', target);
  const hasEditRole = canUser(ctx, actor, 'model.edit');
  const canRequest = canUser(ctx, actor, 'dict.request', target);
  // 표준 제외 규칙 추가 신청 = 검수 기준 제안(rulePolicyPropose — dict.view, BH-standardize-035)
  const canPropose = canUser(ctx, actor, 'dict.view');
  const forcedRO = forced.gen(areaId) !== undefined;
  const readOnly = !canEditPerm || v.state !== 'edit' || ver !== v.ver || forcedRO;
  // 검토 모드(&audit=1&as=)는 모델로 가는 링크에도 유지(BH-standardize-051 · 목업 101 ~ 102줄)
  const backUrl = keepAudit(search.back ?? `/model?area=${encodeURIComponent(areaId)}${search.e ? `&focus=${encodeURIComponent(search.e)}` : ''}`, loc.search);
  const modelUrl = keepAudit(`/model?area=${encodeURIComponent(areaId)}`, loc.search);
  const here = loc.pathname + loc.search;

  // ---- 판(제정 차수 — BH-standardize-019) · 버전의 결재 문서 · 열람(BH-048 · 062) ----
  const edQ = useQuery({
    queryKey: ['dict', 'common-editions'],
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryListCommonEditions', { signal });
      return r.ok ? r.data : null;
    },
  });
  const round = (() => {
    const xs = edQ.data?.items ?? [];
    return (xs.find((e) => e.current) ?? xs[0])?.round ?? null;
  })();
  const versQ = useQuery({
    queryKey: ['std-versions', areaId, v.ver, v.state],
    enabled: v.state !== 'edit',
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsList', { path: { areaId }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data.items;
    },
  });
  const verRow = versQ.data?.find((x) => x.ver === v.ver) ?? null;
  /** 결재 중인 작업 버전을 신청자 · 결재선 밖 사용자가 열었다(제출 사본을 볼 수 없음 — 목업 145 areaView.hidden) */
  const hidden = v.state === 'review' && ver === v.ver && !!verRow && verRow.snapshot === null;
  // 열람 가능이 확인된 때만(버전 목록을 읽음) — 조회 실패면 모르는 것으로 보고 숨긴 채 오류 + 다시 시도(TPG6F06-R1-04)
  const verKnown = v.state === 'edit' || versQ.isSuccess;

  // ---- 목록 ----
  /** 다시 읽기 횟수 기준점 — building · stale을 처음 본 때의 dataUpdateCount(F-606: refetchInterval은 한 번 읽을 때 여러 번 불려 부른 횟수로 세면 10회 전에 멈춤) */
  const polls = useRef<number | null>(null);
  // F-017(목업 118 ~ 123): 가져오기 요약은 한 번만 — 띠를 그리는 방문(from=import)만 요약을 묻는다. 이 화면을 연 때 이미 소비된 imp면 묻지 않는다(새로 고침 = 중립 문구)
  // 조회 · 소비 판정 · 기록 모두 정규화 ID(소문자 — API와 같음 · F-1775)
  const impReq = search.from === 'import' && search.imp ? normImportId(search.imp) : '';
  const impFresh = useRef(new Map<string, boolean>());
  if (impReq && !impFresh.current.has(impReq)) impFresh.current.set(impReq, importUsed(impReq) === false);
  const impArg = impReq && impFresh.current.get(impReq) ? impReq : '';
  const listQ = useQuery({
    queryKey: [...STD_KEY, areaId, ver, impArg],
    enabled: verKnown && !hidden,
    queryFn: async ({ signal }): Promise<StdAlignList> => {
      const r = await listStdAll(api, areaId, ver, impArg ? { importId: impArg } : {}, signal);
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    refetchInterval: (q) => {
      const h = q.state.data?.head;
      if (!h || (h.state !== 'building' && !h.stale) || h.state === 'failed') {
        polls.current = null;
        return false;
      }
      polls.current ??= q.state.dataUpdateCount;
      return q.state.dataUpdateCount - polls.current >= POLL_MAX ? false : POLL_MS;
    },
  });
  // 열람 판정 대기 · 열람 제한이면 같은 버전의 캐시 행 · 집계 · 칩도 그리지 않는다(목업 145 areaView.hidden · TPG6F06-04)
  const data = verKnown && !hidden ? listQ.data : undefined;
  // 짝이 맞은 요약이 열람 가능한 띠에 올 때 표시 권한을 확인 · 소비한다(TP6R06-01 · 02 · RR1-01 · RR1-02).
  // 먼저 소비한 탭만 요약, 늦은 탭 · 소비를 남기지 못한 탭은 중립 문구. 이 화면에 머무는 동안은 그대로(imp마다 한 번 — 다시 그려도 · StrictMode 두 번 실행도 같은 결과)
  const impWant = impArg && data?.import ? impArg : '';
  // 소비는 화면에 실제로 붙은 뒤(그려지기 전 layout effect)에만 — 버려지는 렌더가 소비하지 않게
  const impClaims = useRef(new Map<string, boolean>());
  const [impWon, setImpWon] = useState<ReadonlyMap<string, boolean>>(new Map());
  useLayoutEffect(() => {
    if (!impWant) return;
    let active = true;
    const show = (ok: boolean) => {
      if (!active) return;
      impClaims.current.set(impWant, ok);
      setImpWon((m) => (m.get(impWant) === ok ? m : new Map(m).set(impWant, ok)));
    };
    const result = impClaims.current.get(impWant) ?? claimImport(impWant, () => active);
    if (typeof result === 'boolean') show(result);
    else void result.then(show);
    return () => { active = false; };
  }, [impWant]);
  /** 표시 권한을 확인하기 전 — 띠 글을 그리지 않는다(출처 문구 ↔ 중립 문구가 바뀌어 보이지 않게) */
  const impWaiting = !!impWant && !impWon.has(impWant);
  const impShown = impWant && impWon.get(impWant) ? (data?.import ?? null) : null;
  const rows = useMemo(() => data?.items ?? [], [data]);
  const head = data?.head;
  /** 행 열쇠(rowKey — 종류 · 엔터티 · 항목, F-1212 · TP6G7A2-01) → 행. 화면 상태(선택 · 처리 · 기록 · 용어 입력 · 적용 창)는 모두 이 열쇠 */
  const rowsById = useMemo(() => new Map(rows.map((r) => [rowKey(r), r])), [rows]);

  // ---- 화면 상태(처리 고르기 — 서버에 저장하지 않음) ----
  const [chip, setChip] = useState<ChipKey>(search.f);
  /** 사용자가 바꾼 체크(없으면 기본 체크 — BH-standardize-016). 다시 읽어도 고른 것은 그대로(BH-053) */
  const [touched, setTouched] = useState<Map<string, boolean>>(new Map());
  const isChecked = (r: StdAlignRow) => touched.get(rowKey(r)) ?? defaultChecked(r);
  const setMany = (ids: readonly string[], on: boolean) => setTouched((m) => new Map([...m, ...ids.map((id) => [id, on] as const)]));
  const [acts, setActs] = useState<Map<string, StdAlignAction>>(new Map());
  const [recorded, setRecorded] = useState<Map<string, Recorded>>(new Map());

  // ?f=todo인데 할 일이 0건이면 전체 + 알림(BH-standardize-022) · 맥락(e · a)이 필터에 가려지면 전체(BH-050)
  /** 마지막으로 칩을 맞춘 주소 조건(f · e · a) — 뒤로 · 앞으로 · 띠 링크로 주소가 바뀌면 다시 맞춘다(TPFB1-01). 칩을 직접 누를 때는 미리 적어 둔다 */
  const synced = useRef<string | null>(null);
  const syncKey = (f: ChipKey) => `${f}|${search.e}|${search.a}`;
  const ctxRows = useMemo(() => (search.e ? rows.filter((r) => r.entityId === search.e) : []), [rows, search.e]);
  const ctxHit = useMemo(() => {
    const hit = ctxRows.filter((r) => !search.a || r.itemId === search.a || r.name === search.a);
    return hit.length ? hit : ctxRows;
  }, [ctxRows, search.a]);
  useEffect(() => {
    if (!head || head.state === 'building') return;
    const k = `${search.f}|${search.e}|${search.a}`;
    if (synced.current === k) return;
    const first = synced.current === null;
    synced.current = k;
    // 목업 standardize.html 492 ~ 502: 주소의 f로 칩 → 맥락 행이 그 필터에 가려지면 전체
    let c = search.f;
    if (c === 'todo' && head.counts.todo === 0) {
      c = '';
      if (first) toast('남은 미준수가 없어 전체 목록을 보여 줍니다', 'info');
    }
    if (ctxHit.some((r) => !rowMatches(r, c))) c = '';
    setChip(c);
  }, [head, search.f, search.e, search.a, ctxHit, toast]);
  useEffect(() => {
    if (!ctxHit.length) return;
    const t = setTimeout(() => document.querySelector(`#rows tr[data-id="${CSS.escape(ctxHit[0]!.itemId)}"]`)?.scrollIntoView?.({ block: 'center' }), 0);
    return () => clearTimeout(t);
  }, [ctxHit]);

  const changeChip = (k: ChipKey) => {
    setChip(k);
    synced.current = syncKey(k);
    const q = new URLSearchParams(loc.search);
    if (k) q.set('f', urlF(k));
    else q.delete('f');
    void nav({ pathname: loc.pathname, search: `?${q.toString()}` }, { replace: true });
  };
  /** 진행 띠의 같은 화면 링크 — 지금 주소(모델 맥락 e · a 포함)를 남기지 않고 띠 목적지 주소로 옮긴 뒤 칩을 맞춘다(F-641 · 목업 app.js 1878) */
  const goBand = (k: ChipKey, href: string) => {
    setChip(parseStdSearch(href.split('?')[1] ?? '').f || k);
    void nav(href);
  };

  const visible = (r: StdAlignRow) => rowMatches(recorded.has(rowKey(r)) ? { st: recorded.get(rowKey(r))!.st } : r, chip);
  const actOf = (r: StdAlignRow): StdAlignAction | null => acts.get(rowKey(r)) ?? firstAction(r, canRequest);
  const selectable = (r: StdAlignRow) => !readOnly && !recorded.has(rowKey(r)) && !!firstAction(r, canRequest);
  const chosen = rows.filter((r) => isChecked(r) && selectable(r));
  const chosenVis = chosen.filter(visible);
  const hiddenN = chosen.length - chosenVis.length;
  const recRows = rows.filter((r) => recorded.has(rowKey(r)));
  /** 적용 대상 = 보이는 체크 행(처리 = 고른 것) + 화면에서 기록한 예외 · 비대상 — 열쇠 rowKey */
  const picksMap = (() => {
    const m = new Map<string, Sel>();
    for (const r of chosenVis) {
      const a = actOf(r);
      if (a) m.set(rowKey(r), { action: a });
    }
    for (const r of recRows) {
      const rec = recorded.get(rowKey(r))!;
      m.set(rowKey(r), { action: rec.st === 'ex' ? 'keep_ex' : 'mark_na', why: rec.why });
    }
    return m;
  })();
  /** 지금 화면의 고른 행 · 목록(TP2504-01 — 대기 뒤에 렌더 때 값이 아니라 지금 값과 대조하려고) */
  const picksNow = useRef(picksMap);
  const rowsNow = useRef(rowsById);
  const headNow = useRef(head);
  useLayoutEffect(() => {
    picksNow.current = picksMap;
    rowsNow.current = rowsById;
    headNow.current = head;
  });
  /** 판정을 만드는 중인가(building — 목록이 비어 있음, 계약 std-align.openapi.json:16) — 사라진 행 판정 · 요청을 보류하는 유일한 확인(syncGone · pinNow — R5-04) */
  const judging = (): boolean => !headNow.current || headNow.current.state === 'building';
  const bar = barSummary(rows, picksMap);
  const anySelectable = rows.some(selectable) || recRows.length > 0;
  const ruleN = rows.filter((r) => r.st === 'rule').length;
  const noDictN = rows.filter((r) => r.st === 'comb' || r.st === 'unreg').length;
  /** 사전에 없는 행을 용어 자동분석으로(BH-standardize-055 · 056) */
  const toWizard = () => {
    const list = noDictTargets(rows.filter(visible), chosenVis);
    if (list.length) void nav(keepAudit(wizardHandoff(areaId, list), loc.search));
    else toast(NO_TARGET, 'info');
  };
  // 승인된 용어(T-DONE) — 서버는 표준(ok) 행이라 처리(actions)를 주지 않는다. 목업 467 ~ 470처럼 T-DONE 행이면 띠로 모아 ‘용어 적용’으로 반영(BH-068 · 057)
  const doneRows = rows.filter((r) => r.code === 'T-DONE');

  // ---- 모델 트리 연동(BH-standardize-052 · 목업 276 ~ 284줄 dbm-tree-select) ----
  /** 트리에서 고른 엔터티 — 그 엔터티의 보이는 행을 강조(맥락 강조 대신) */
  const [treeEnt, setTreeEnt] = useState<string | null>(null);
  // 트리 자료가 이 영역 것이 아니면(모델 화면을 거치지 않고 열었을 때) 판정 행으로 엔터티 · 속성 이름만 올린다. 모델 화면이 올린 자료는 그대로 둔다
  useEffect(() => {
    if (!rows.length) return;
    const b = bridgeState().data;
    if (b && b.area === areaId && b.user === me.id) return;
    const ents = new Map<string, EntitySnap>();
    for (const r of rows) {
      let e = ents.get(r.entityId);
      if (!e) {
        e = { id: r.entityId, name: r.entityName, phys: '', desc: '', ref: null, imp: null, attrs: [] };
        ents.set(r.entityId, e);
      }
      if (r.kind === 'entity') e.phys = r.phys;
      else e.attrs.push({ id: r.itemId, name: r.name, phys: r.phys, type: r.t, len: r.len, scale: r.scale, pk: false, nn: false, dom: r.domainId, desc: '', imp: null });
    }
    publishTree({ area: areaId, areaName: area!.name, entities: [...ents.values()], rels: [], views: [], viewId: '', inView: new Set(), selected: null, editWhy: !hasEditRole ? 'hidden' : readOnly ? '지금은 고칠 수 없습니다' : null, user: me.id, system: system!.code });
    // 모델 화면이 아니다 — 사전 탭 · 화면 연동 표시는 켜지 않는다
    leaveTree();
  }, [rows, areaId, area, system, me.id, hasEditRole, readOnly]);
  const onTree = useRef<(ev: TreeEvent) => boolean>(() => false);
  onTree.current = (ev) => {
    if (ev.type !== 'select' || ev.area !== areaId || (ev.kind !== 'entity' && ev.kind !== 'attr') || !ev.id) return false;
    const all = rows.filter((r) => r.entityId === ev.id);
    setTreeEnt(null);
    const vis = all.filter(visible);
    if (!vis.length) {
      toast(all.length ? `이 엔터티의 행 ${all.length}개가 지금 필터에 가려져 있습니다 — [전체]를 누르세요` : '이 엔터티는 맞출 항목이 없습니다(미준수 없음)', 'info');
      return true;
    }
    setTreeEnt(ev.id);
    setTimeout(() => document.querySelector(`#rows tr[data-id="${CSS.escape(vis[0]!.itemId)}"]`)?.scrollIntoView?.({ block: 'center' }), 0);
    return true;
  };
  useEffect(() => {
    setTreeHandler((ev) => onTree.current(ev));
    return () => setTreeHandler(null);
  }, []);

  // ---- ‘처음 표준화’ 진행 띠(BH-054 · 060 — band.ts) ----
  const [closedNow, setClosedNow] = useState<ReadonlySet<string>>(new Set());
  const bandOn =
    !!head && head.state !== 'building' && head.state !== 'failed' && ver === v.ver && bandShown(v, area!.off, closedNow.has(areaId) || bandClosed(me.id, areaId));
  const bandCounts = head?.counts;
  // TP2505w-03: 엔터티 수는 모델 기준(목업 flowCounts own.length) — 판정 행이 없는 등록 엔터티도 센다. 준수율 조회 entities(작업본의 자기 엔터티)로,
  // 못 읽으면 판정 행 기준
  const entQ = useQuery({
    queryKey: ['std-band-ents', areaId, v.ver, v.state],
    enabled: bandOn,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, v.state === 'edit' ? { basis: 'work' } : {}, signal);
      return r.ok && Array.isArray(r.data.entities) ? r.data.entities.length : null;
    },
  });
  const rowEnts = bandEnts(rows);
  const bandBase = bandOn && bandCounts ? { ents: Math.max(rowEnts.ents, entQ.data ?? 0), attrs: rowEnts.attrs, counts: bandCounts } : null;
  const bandStepNo = bandBase ? bandCur({ ents: bandBase.ents, apply: bandBase.counts.okapply, left: bandBase.counts.left }) : null;
  /** [선택 적용] 주 버튼 모양(BH-060) · 켜져 있어 보이는 중인가(띠 noPrimary — 목업 applyMain) */
  const applyPri = applyPrimary(bandStepNo, bar);
  const bandNoPrimary = (doneRows.length > 0 && !readOnly) || (!readOnly && anySelectable && applyPri && picksMap.size > 0);
  const band = bandBase
    ? bandSteps({
        area: areaId,
        state: v.state,
        ...bandBase,
        noRole: !canEditPerm,
        noSubmit: !canEditPerm || !canUser(ctx, actor, 'model.submit', target),
        noPrimary: bandNoPrimary,
      })
    : null;
  const closeFlowBand = () => {
    closeBand(me.id, areaId);
    setClosedNow((s) => new Set([...s, areaId]));
    toast('‘처음 표준화’ 진행 띠를 닫았습니다 — 이 영역에서는 다시 보이지 않습니다. 마이페이지 › 환경에서 다시 켤 수 있습니다', 'info');
    // TP2505w-02: 켜진 칩 먼저, 없을 때만 첫 칩(목업 132줄 — 쉼표 선택자는 문서 순서라 [전체]가 먼저 잡힘)
    setTimeout(() => (document.querySelector<HTMLElement>('#chips .chip.on') ?? document.querySelector<HTMLElement>('#chips .chip'))?.focus(), 0);
  };

  // ---- 창 ----
  const [dlg, setDlg] = useState<null | 'ex' | 'na'>(null);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // ⋯ 메뉴 — Esc · 바깥 클릭으로 닫는다(목업 app.js 2626 ~ 2627 · BH-standardize-032). Esc는 초점을 ⋯ 단추로
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenu(false);
      document.getElementById('sd-more')?.focus();
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('#sd-more') || (menuRef.current && t && menuRef.current.contains(t))) return;
      setMenu(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [menu]);
  const [preview, setPreview] = useState<StdAlignPreview | null>(null);
  const previewNow = preview;
  const flowRef = useRef<FlowState>(newFlowState());
  const [, bump] = useState(0);
  const [reqWhy, setReqWhy] = useState('');
  const [exWhy, setExWhyState] = useState('');
  /** 지금 입력(TP2504-01 — 대기 뒤 요청 본문은 렌더 때 값이 아니라 여기서 다시 만든다) */
  const exWhyNow = useRef('');
  const setExWhy = (w: string) => {
    exWhyNow.current = w;
    setExWhyState(w);
  };
  const [busy, setBusy] = useState(false);
  /** 다른 용어로 연결 — 고른 용어(TP2504-01). 바꿀 때는 putLink로만(지금 값 linksNow와 함께) */
  const [links, setLinks] = useState<Map<string, { id: string; name: string }>>(new Map());
  const linksNow = useRef(new Map<string, { id: string; name: string }>());
  const putLink = (id: string, v: { id: string; name: string } | null) => {
    const n = new Map(linksNow.current);
    if (v) n.set(id, v);
    else n.delete(id);
    linksNow.current = n;
    setLinks(n);
  };
  const [termOpts, setTermOpts] = useState<Array<{ id: string; name: string; abbr: string; domainName: string | null }>>([]);
  const termSeq = useRef(0);
  /** 다른 용어로 연결 — 행마다 지금 입력 값(TP2504-01: 고른 용어와 다르면 미리보기 · 적용을 막는다) */
  const termInput = useRef<Map<string, string>>(new Map());
  /** 적용 창이 다루는 행 — 열 때 보관한다. 승인 띠 [반영]은 승인 행만 따로(TP2504-R1-02 — 다른 행의 선택 · 기록은 그대로) */
  const [applySet, setApplySet] = useState<ApplySet | null>(null);

  // 보완 다시 적용(?redo= — 반려 · 회수된 용어 신청, BH-standardize-049)
  const redoQ = useQuery({
    queryKey: ['approvals', 'detail', search.redo ?? ''],
    enabled: !!search.redo,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGet', { path: { id: search.redo! }, signal });
      return r.ok ? r.data : null;
    },
  });
  const redo = redoQ.data && redoQ.data.type === 'dict' && (redoQ.data.step === 'rejected' || redoQ.data.step === 'withdrawn') ? redoQ.data : null;
  useEffect(() => {
    if (redo) setReqWhy((w) => w || redo.why);
  }, [redo]);

  /** 지금 버전의 잠김 문구 — 영역(버전 상태 · 결재 단계)과 버전 목록(결재 문서)을 새로 읽는다. 못 읽거나 문서를 모르면 null */
  const lockNow = async (): Promise<string | null> => {
    const [vs, ar] = await Promise.all([api.call('modelVersionsList', { path: { areaId } }), api.call('areasGet', { path: { areaId } })]);
    if (!ar.ok) return null;
    const cur = ar.data.version;
    // 잠김 판정은 버전 상태로 — 결재 문서 번호는 볼 수 있을 때만 문구에(결재선 밖이면 null · TPG6F06-06)
    const vr = vs.ok ? vs.data.items.find((x) => x.ver === cur.ver) : undefined;
    return lockText({ docId: vr?.docId ?? null, step: ar.data.reviewStep, state: cur.state, ver: cur.ver }, ver);
  };
  const failed = (status: number, e: { code: string; message: string }, what: string, retryFn?: () => void) => {
    const red = authRedirect(status, e, here);
    if (red && status === 401) {
      void nav(red.to, red.state ? { state: red.state } : {});
      return;
    }
    // 행위자 거절 — 잠김 · 확정본(업무 409)으로 해석하지 않는다. 셸이 다시 확인 · 안내(TP3003-02)
    if (actorRefused({ status, error: e })) return;
    const sf = stateFailure(status, e);
    if (sf) {
      setPreview(null);
      setApplySet(null);
      forced.force(areaId);
      const again = [{ label: '새로고침', fn: () => void verifyRelease() }];
      // 잠김(409)이면 지금 버전의 결재 문서 · 단계를 다시 읽어 ‘<문서> <단계>’로 알린다(BH-standardize-043 · 목업 437). 못 읽으면 기본 문구
      if (status === 409) void lockNow().then((t) => toast(t ?? sf.text, 'danger', again));
      else toast(sf.text, 'danger', again);
      return;
    }
    // 404(작업 버전을 찾지 못함)는 그사이 확정 신청으로 잠긴 경우가 있다 — 지금 버전을 다시 읽어 잠겼으면 잠김으로 알린다(BH-043)
    if (status === 404) {
      void lockNow().then((t) => {
        if (!t) return toast(failureText(what, e), 'danger', retryFn ? [{ label: '다시 시도', fn: retryFn }] : undefined);
        setPreview(null);
        setApplySet(null);
        forced.force(areaId);
        toast(t, 'danger', [{ label: '새로고침', fn: () => void verifyRelease() }]);
      });
      return;
    }
    toast(failureText(what, e), 'danger', retryFn ? [{ label: '다시 시도', fn: retryFn }] : undefined);
  };

  /**
   * 불변식 ‘읽기 전용 해제는 성공 확인 뒤’(TP2504-06) — 강제 조회 전용을 푸는 유일한 곳. 영역(버전 상태) · 내 권한 · 목록을 다시 읽고
   * 모두 성공했을 때만, 그리고 확인하는 사이 또 강제되지 않았을 때만 푼다. 지나가는 경로: 잠금 토스트 [새로고침] · 실패 토스트 [다시 시도] ·
   * 오류 화면(AreaFail) [다시 시도]로 StdScreen이 다시 올라올 때(아래 effect).
   */
  const verifyRelease = async () => {
    const g = forced.gen(areaId);
    await Promise.all([qc.refetchQueries({ queryKey: CATALOG_KEY, type: 'active' }), qc.refetchQueries({ queryKey: ME_QUERY_KEY, type: 'active' })]);
    const l = await listQ.refetch();
    const bad = l.isError || [...qc.getQueryCache().findAll({ queryKey: CATALOG_KEY, type: 'active' }), ...qc.getQueryCache().findAll({ queryKey: ME_QUERY_KEY, type: 'active' })].some((q) => q.state.status === 'error');
    if (bad) {
      if (forced.gen(areaId) === undefined) forced.force(areaId);
      toast('권한 · 버전 상태를 다시 읽지 못해 조회 전용으로 둡니다 — 잠시 뒤 다시 시도하세요', 'danger', [{ label: '다시 시도', fn: () => void verifyRelease() }]);
      return;
    }
    forced.release(areaId, g);
  };
  // 강제 조회 전용인 채로 다시 올라왔으면(오류 화면 → 다시 읽기) 영역만이 아니라 권한 · 목록까지 다시 확인한 뒤에야 연다
  const remountCheck = useRef(forced.gen(areaId) !== undefined);
  useEffect(() => {
    if (!remountCheck.current) return;
    remountCheck.current = false;
    void verifyRelease();
  });

  const termQuery = (id: string, q: string) => {
    termInput.current.set(id, q);
    // 입력이 바뀌면 그 행의 고른 용어를 바로 비운다 — 검색이 끝나기 전 옛 용어로 미리보기하지 않게
    const l = linksNow.current.get(id);
    if (l && l.name !== q.trim()) putLink(id, null);
    const n = ++termSeq.current;
    if (!q.trim()) return setTermOpts([]);
    void searchTerms(api, q.trim()).then((xs) => n === termSeq.current && setTermOpts(xs));
  };
  const termPick = async (id: string, value: string) => {
    const v = value.trim();
    const r = rowsById.get(id)!;
    const drop = () => putLink(id, null);
    if (!v) return drop();
    if (linksNow.current.get(id)?.name === v) return;
    const t = (await searchTerms(api, v)).find((x) => x.name === v);
    if (termInput.current.has(id) && termInput.current.get(id)!.trim() !== v) return; // 그사이 입력이 또 바뀜 — 늦은 결과는 버린다
    if (!t) {
      drop();
      return toast(`‘${v}’은 사전의 유효 용어가 아닙니다 — 목록에서 고르세요`, 'danger');
    }
    if (t.name === r.name) {
      drop();
      return toast('삭제된 용어와 같은 이름입니다 — 다른 용어를 고르거나 ‘용어 신청 묶음’으로 다시 등록하세요', 'danger');
    }
    putLink(id, { id: t.id, name: t.name });
    setMany([id], true);
  };

  /** 한 행의 지금 입력 — 처리 방법 · 행 사유 · (다른 용어로 연결이면) 고른 용어와 입력 글. 흐름 행 고정 사본과 보내기 직전 대조가 같은 함수로 읽는다 */
  const inputOf = (id: string, sel: Sel): PinInput => {
    const relink = sel.action === 'relink';
    return { action: sel.action, why: sel.why ?? null, link: relink ? (linksNow.current.get(id) ?? null) : null, typed: relink ? (termInput.current.get(id) ?? null) : null };
  };
  /** 지금 고른 행 — 화면 경로는 지금 화면의 고른 행, 승인 띠 경로는 띠가 정한 행 그대로 */
  const curSels = (s: ApplySet): ReadonlyMap<string, Sel> => (s.src === 'band' ? s.sels : picksNow.current);
  const rowOf = (s: ApplySet, id: string): StdAlignRow | undefined => rowsNow.current.get(id) ?? s.rows.get(id);

  /** 보내기 직전의 지금 상태 — 판정 생성 중 · 최신 목록 · 지금 입력 · 지금 고른 행(승인 띠는 보지 않음) · 공통 사유 */
  const pinNow = (s: ApplySet): PinNow => {
    const cur = curSels(s);
    return {
      building: judging(),
      rows: rowsNow.current,
      input: (id) => {
        const sel = cur.get(id);
        return sel ? inputOf(id, sel) : null;
      },
      picked: s.src === 'band' ? null : [...cur.keys()],
      exWhy: exWhyNow.current.trim(),
    };
  };
  /**
   * 흐름 행 고정 규칙의 화면 쪽 문(T-P2-504r) — 요청을 보내기 직전마다 부른다(신청 문서 조회 · 처음 미리보기 · 미리보기 응답 뒤 · [적용] · 기준 바뀜 재미리보기,
   * 적용 순서 안은 flow deps.check). 사본과 최신 목록 · 지금 입력이 다르면 다시 고르기(close면 창도 닫음), 판정 생성 중이면 보류 안내(창은 그대로 · 삭제 표시 없음 — R5-04).
   * 사라진 행은 재검토(gone)로 올리고 통과. 멈췄으면 true
   */
  const stopped = (s: ApplySet, pin: Pin, st: FlowState, close = false): boolean => {
    const g = pinGate(st, pin, pinNow(s));
    if (!g) return false;
    if (g.kind === 'hold') {
      toast(HOLD_TEXT, 'info');
      return true;
    }
    return askRepick(s, g.ids, close);
  };
  /** 다른 용어로 연결 행 중 고른 용어가 없거나 입력 글과 다른 행(목업 433 nopick) — 흐름을 시작하기 전에 본다 */
  const badLinks = (sels: ReadonlyMap<string, Sel>): string[] =>
    [...sels]
      .filter(([id, sel]) => {
        if (sel.action !== 'relink') return false;
        const l = linksNow.current.get(id);
        const typed = termInput.current.get(id);
        return !l || (typed !== undefined && typed.trim() !== l.name);
      })
      .map(([id]) => id);
  /** 남은 행이 0건이라 요청을 보내지 않았을 때 — 빠진 행 이름 · 까닭(TP2504-R4-01) */
  const tellEmpty = (s: ApplySet, st: FlowState, all: readonly StdAlignPick[]) => {
    const ex = excludedOf(st, all, new Set()).map((x) => {
      const r = rowOf(s, rowKey(x));
      return { label: r ? rowLabel(r) : x.itemId, why: x.why };
    });
    toast(emptyText(ex), 'info');
  };
  /** 지금 입력과 다른 행이 있으면 보내지 않고 그 행을 다시 고르기로(입력과 어긋난 고른 용어는 비움) — close면 적용 창도 닫는다 */
  const askRepick = (s: ApplySet, ids: readonly string[], close = false): boolean => {
    if (!ids.length) return false;
    for (const id of ids) {
      const l = linksNow.current.get(id);
      const typed = termInput.current.get(id);
      if (l && typed !== undefined && typed.trim() !== l.name) putLink(id, null);
    }
    if (close) {
      setPreview(null);
      setApplySet(null);
    }
    const cur = curSels(s);
    const names = (xs: readonly string[]) =>
      xs
        .map((id) => rowOf(s, id))
        .filter((r): r is StdAlignRow => !!r)
        .slice(0, 3)
        .map((r) => `${r.entityName}.${r.name}`)
        .join(', ');
    // 다른 용어로 연결을 그대로 둔 행 = 용어 문제(목업 433 문구), 그 밖 = 처리 선택(처리 방법 · 고른 행 · 사유)이 바뀜
    const term = ids.filter((id) => (s.sels.get(id)?.action ?? 'relink') === 'relink' && cur.get(id)?.action === 'relink');
    const other = ids.filter((id) => !term.includes(id));
    if (term.length) toast(`‘다른 용어로 연결’ 행 ${term.length}건에 연결할 용어를 고르지 않았거나 고른 용어가 그사이 바뀌었습니다 — ${names(term)}. 용어를 고르거나 처리 방법을 바꾸세요`, 'danger');
    if (other.length) toast(`처리 선택이 그사이 바뀐 행 ${other.length}건이 있어 보내지 않았습니다 — ${names(other)}. 확인하고 다시 [선택 적용]을 누르세요`, 'danger');
    return true;
  };

  /** 적용 창의 행 중 최신 목록에서 사라진 행을 재검토(gone)에 올린다(TP2504-R2-01) — 판정을 만드는 중(judging)이면 목록이 비어 있으니 보지 않는다 */
  const syncGone = (s: ApplySet): boolean => {
    if (judging()) return false;
    const st = flowRef.current;
    const gone = [...s.sels.keys()].filter((id) => !rowsNow.current.has(id) && st.review.get(id)?.why !== 'gone');
    if (!gone.length) return false;
    markGone(st, gone.map((id) => s.rows.get(id)!));
    return true;
  };
  useEffect(() => {
    if (preview && applySet && syncGone(applySet)) bump((x) => x + 1);
  });

  /** 창 없이 바로 반영한 승인 용어 [반영]의 흐름 값(TP3018-02) — 결과 불명이면 [다시 시도] · 다시 [반영]이 이 값으로 보관한 본문 · 키를 재전송한다 */
  const directRun = useRef<DirectRun | null>(null);
  /**
   * 승인 용어(T-DONE) 행의 목록 당시 원본 값(TP3018-R1-01 · 목업 standardize.html 213 ~ 219 wcWas = 분석 당시 값 · 476 ~ 490 wcDiffAll).
   * 목록 행의 s · cand는 판정 값이고 승인 행에는 신청 문서(doc)가 실리지 않아, 목록만으로는 ‘용어 적용’이 쓰는 원본(s · doc · cand — rules std-align 124)을 모른다.
   * 그래서 목록을 받은 때 그 행의 ‘용어 적용’ 미리보기 was를 한 번 받아 둔다 — [반영]은 목록 칸은 목록 값과, 나머지는 이 값과 첫 미리보기 was를 견준다(flow seedListDiff).
   * 목록 응답에는 이 칸들의 원본이 없어(s · cand = 판정 값, doc = 신청 중 행만) 늘 미리보기로 받고, 같은 시점인지는 그 목록 칸이 목록 값과 같은지로 가린다(TP3018-R2-01).
   * key = 영역 · 버전 · 승인 행(id · 종류 · 용어 · 목록 칸) — 같은 key의 목록을 다시 받으면 다시 부르지 않는다(받아 둔 값은 같은 칸의 앞 목록 때 값). 보관이 실패했으면(bad) 다음 목록에서 다시 받는다.
   * 받은 목록에 보관한 승인 행(ids) 중 하나라도 없으면(0건 목록 포함) 보관값을 버린다 — 그 행이 다시 나타나면 다시 받는다(TP3018-R3-01)
   */
  const doneWas = useRef<{ key: string; ids: readonly string[]; of: StdAlignList; bad: boolean; p: Promise<ReadonlyMap<string, StdAlignValues> | null> } | null>(null);
  const doneId = (r: StdAlignRow) => rowKey(r);
  const doneKey = (rs: Iterable<StdAlignRow>) => JSON.stringify([areaId, ver, [...rs].map((r) => [r.itemId, r.kind, r.entityId, r.proposal?.termId ?? null, r.name, r.phys, r.t, r.len, r.scale])]);
  /** [반영]을 누른 때의 승인 행(rs)과 같은 key로 받아 둔 원본 값 — 없거나 key가 다르면 null(닫힌 쪽 — 확인으로) */
  const doneBase = (rs: ReadonlyMap<string, StdAlignRow>) => {
    const w = doneWas.current;
    return w && w.key === doneKey(rs.values()) ? w.p : Promise.resolve(null);
  };
  useEffect(() => {
    const cur = doneWas.current;
    if (!data || cur?.of === data) return;
    const done = data.items.filter((r) => r.code === 'T-DONE');
    // TP3018-R3-01: 받은 목록에 없는 승인 행의 보관값은 버린다(0건 목록 포함) — 그 행이 다시 나타나면 다시 보관(옛 값으로 견주지 않음)
    const now = new Set(done.map(doneId));
    const live = cur && cur.ids.every((id) => now.has(id)) ? cur : null;
    if (!live) doneWas.current = null;
    if (readOnly || data.head.state === 'building' || !done.length || done.length > MAX_PICKS) return;
    const key = doneKey(done);
    if (live && live.key === key && !live.bad) {
      live.of = data;
      return;
    }
    const picks = pinPicks(pinRows(done.map((r) => [rowKey(r), { row: r, input: inputOf(rowKey(r), { action: 'apply_term' }) }] as const), ''));
    const run: NonNullable<typeof doneWas.current> = { key, ids: done.map(doneId), of: data, bad: false, p: Promise.resolve(null) };
    const fail = () => {
      run.bad = true;
      return null;
    };
    run.p = previewStd(api, areaId, ver, picks).then((r) => (r.ok ? new Map(r.data.changes.filter((c) => c.skip !== 'gone').map((c) => [rowKey(c), c.was] as const)) : fail()), fail);
    doneWas.current = run;
  });
  const openApply = async (m: ReadonlyMap<string, Sel> = picksMap, src: ApplySet['src'] = 'screen') => {
    if (!m.size || readOnly) return;
    // TP3018-02(ST-R07 · flow runApply pending): 창 없는 [반영]의 결과 불명 시도가 남아 있으면 새 흐름(새 키)을 만들지 않고 같은 본문 · 같은 키로 재전송
    if (src === 'band' && directRun.current?.st.pending) {
      await doApply(directRun.current);
      return;
    }
    // F-626: 계약 picks maxItems 2,000 — 넘으면 보내지 않고 나눠 고르라고 알린다(선택은 그대로)
    if (m.size > MAX_PICKS) {
      toast(`한 번에 적용할 수 있는 행은 ${MAX_PICKS.toLocaleString('ko-KR')}건까지입니다 — 지금 ${m.size.toLocaleString('ko-KR')}건을 골랐습니다. 나눠서 고른 뒤 적용하세요`, 'danger');
      return;
    }
    const sels = new Map(m);
    const rows = new Map([...m.keys()].map((id) => [id, rowsById.get(id)!] as const));
    // 흐름 행 고정 — 이 흐름이 다루는 행 전체(목록 행 객체 · 지금 입력)를 깊은 사본으로 잡는다. 보내는 본문은 언제나 이 사본에서(pinPicks)
    // 신청 중 용어로 맞춤의 문서 = 행의 doc(진행 중 신청 문서 id — F-610). 결재함을 읽어 찾지 않는다
    const pin = pinRows(
      [...sels].map(([id, sel]) => [id, { row: rows.get(id)!, input: inputOf(id, sel) }] as const),
      exWhyNow.current.trim(),
    );
    const s: ApplySet = { src, sels, rows, pin };
    if (askRepick(s, badLinks(sels))) return;
    const st = newFlowState();
    // 보내기 직전 문 — 바뀐 행이 있으면 보내지 않는다 · 사라진 행은 빼고 0건이면 보내지 않음(TP2504-R4-01)
    if (stopped(s, pin, st)) return;
    const all = pinPicks(pin);
    const picks = livePicks(st, all);
    if (!picks.length) return tellEmpty(s, st, all);
    // R1-01 · R2-01: 승인 행의 목록 당시 원본 값 — 누른 때의 목록(s.rows)과 같은 key로 받아 둔 것만(아직 오는 중이면 기다림). 없으면 null = 닫힌 쪽
    const base = src === 'band' ? await doneBase(s.rows) : undefined;
    const r = await previewStd(api, areaId, ver, picks);
    if (!r.ok) return failed(r.status, r.error, '미리보기', () => void openApply(m, src));
    // 미리보기를 기다리는 사이 바뀌었으면 창을 열지 않는다
    if (stopped(s, pin, st)) return;
    seedReview(st, r.data);
    // TP3018-01: 승인 용어 [반영] — 서버 첫 미리보기는 gone만 재검토로 주므로, 목록 당시 값(s.rows — 누른 때의 목록 행)과 첫 미리보기 was를 대조해
    // 목록을 본 뒤 바뀐 대상을 재검토(확인 전 적용 제외)에 올린다(목업 standardize.html 476 ~ 490 wcDiffAll)
    if (src === 'band') seedListDiff(st, s.rows, r.data, base);
    flowRef.current = st;
    setApplySet({ ...s, pin });
    // 승인 용어 [반영](목업 standardize.html 471 ~ 490 · F-860): 분석 뒤 바뀐 대상 · 빠질 대상이 없으면 창 없이 바로 같은 적용 순서로 반영한다.
    // 바뀐 대상이 있으면 적용 창(재검토)에서 확인을 받는다 — 목업의 ‘바뀌지 않은 것만 / 확인함’ 선택과 같은 자리
    if (src === 'band' && !r.data.review.length && !st.review.size && !st.skips.size) {
      directRun.current = { set: { ...s, pin }, preview: r.data, st };
      await doApply(directRun.current);
      return;
    }
    // 화면의 다른 창(screen)은 창 없는 [반영]의 결과 불명 시도를 지우지 않는다(R1-02) — 띠의 새 흐름이 창을 열 때만 바꾼다
    if (src === 'band') directRun.current = null;
    setPreview(r.data);
  };

  /** 적용 진입 잠금 — 첫 비동기 호출(authGetMe) 전에 건다. busy(상태)는 그 뒤에야 켜져 두 번 누름을 못 막는다(TPG6F06-05) */
  const entering = useRef(false);
  /** direct = 창 없이 바로 반영(승인 용어 [반영]) — 상태(applySet · preview)가 아직 그려지기 전이라 값을 직접 넘긴다 */
  const doApply = async (direct?: DirectRun) => {
    if (entering.current) return;
    entering.current = true;
    try {
      await applyOnce(direct);
    } finally {
      entering.current = false;
    }
  };
  /**
   * 후보 등록 — 등록한 발생 위치 수. 일부만 성공하면 그만큼 바로 반영하고 나머지는 이유와 [다시 시도](실패한 묶음만).
   * 성공 처리는 최초 등록 · [다시 시도]가 같이 쓴다 — 후보 목록과 판정(STD_KEY — D-129 읽을 때 W-CAND로 겹침)을 다시 읽는다(TP4004b-03)
   */
  const registerCands = async (list: readonly StdAlignRow[]): Promise<number> => {
    const reg = candRegistration(api, candItems(list, areaId, ver));
    const run = async (): Promise<number> => {
      const r = await reg.run();
      if (r.done) {
        void qc.invalidateQueries({ queryKey: CAND_KEY });
        void qc.invalidateQueries({ queryKey: STD_KEY });
      }
      if (!r.failed || actorRefused(r.failed)) return r.done;
      const retry = async () => {
        const n = await run();
        if (n) toast(`후보 발생 위치 ${n}건을 등록했습니다`, 'success');
      };
      toast(registerFailText(r), 'danger', [{ label: '다시 시도', fn: () => void retry() }]);
      return r.done;
    };
    setBusy(true);
    try {
      return await run();
    } finally {
      setBusy(false);
    }
  };
  const applyOnce = async (direct?: DirectRun) => {
    const set = direct?.set ?? applySet;
    const preview = direct?.preview ?? previewNow;
    if (!preview || !set || busy) return;
    // 다른 탭에서 로그인 사용자가 바뀌었으면(같은 세션 쿠키) 적용하지 않는다(BH-standardize-045 · 목업 435 liveRoleChanged → staleRoleToast). 창은 그대로
    const who = await api.call('authGetMe', {});
    if (who.ok && who.data.id !== me.id) {
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      return;
    }
    const st = direct?.st ?? flowRef.current;
    // 계정 정체가 바뀌었으면 앞 계정의 멱등 키 · 결과 모름 본문을 다시 보내지 않는다(TP3003-03)
    dropStaleKeys(st);
    // 창을 연 미리보기의 고정 사본과 대조 — 다르면 보내지 않고 창을 닫고 다시 고르기. ‘예외로 유지’ 공통 사유(ap-exwhy)는 이 창에서 받는 입력이라 아직 보지 않는다
    // TP2504-04 예외(TP2504r-01): 결과 불명 시도가 남아 있으면 행 대조보다 먼저 보관한 본문 · 키 그대로 재전송한다(runApply의 pending 분기 — 대조하지 않음)
    if (!st.pending && stopped(set, set.pin, st, true)) return;
    bump((x) => x + 1);
    setBusy(true);
    // 공통 사유를 사본에 고정 — 이 적용 흐름의 본문은 모두 이 사본에서, 보내기 직전마다 이 사본으로 대조(flow deps.check)
    const pin = pinExWhy(set.pin, exWhyNow.current.trim());
    const picks = pinPicks(pin);
    const nReq = termRequestItems(picks.filter((p) => isRequest(p.action)).map((p) => ({ kind: p.kind, name: p.proposal?.name ?? '', phys: p.proposal?.phys ?? '', domainId: p.proposal?.domainId ?? null }))).items.length;
    const out = await runApply(
      {
        preview: (pk) => previewStd(api, areaId, ver, pk),
        apply: (b, pk, key) => applyStd(api, areaId, ver, b, pk, key),
        request: (body, key) => createTermRequest(api, body, key),
        domName: (id) => domainName(api, id),
        check: () => pinGate(st, pin, pinNow(set)),
      },
      st,
      { picks, first: preview, reqWhy, title: `표준 맞추기 용어 신청 ${nReq}건 (${area!.name})`, basket: `std:${areaId}:v${ver}`, area: areaId, newKey: () => crypto.randomUUID() },
    );
    setBusy(false);
    const docs = docIdsOf(st);
    const acc = docs ? ` · 용어 신청 ${st.requested}건은 접수됨(${docs})` : '';
    switch (out.kind) {
      case 'done': {
        // 후보 등록으로 고른 행 중 빠지지 않은 것을 실제로 등록한다(BH-060 · 목업 464줄). 실패해도 모델 적용은 끝났으므로 따로 알린다
        const drop = new Set(out.excluded.map(rowKey));
        const candRows = picks.filter((p) => p.action === 'cand_register' && !drop.has(rowKey(p))).flatMap((p) => set.rows.get(rowKey(p)) ?? []);
        const candN = candRows.length ? await registerCands(candRows) : 0;
        void qc.invalidateQueries({ queryKey: STD_KEY });
        const c = out.result.counts;
        // TP2504-03: 완료로 넘어가도 빠진 행과 까닭이 결과 알림에 보인다
        const excluded = out.excluded.map((x) => {
          const r = set.rows.get(rowKey(x)) ?? rowsById.get(rowKey(x));
          return { label: r ? rowLabel(r) : x.itemId, why: x.why };
        });
        const text = applyFlash({ applied: out.result.applied, kept: out.kept, confirmed: out.confirmed, requested: out.requested, docId: out.docId, cand: candN, excluded });
        // 3건을 넘으면 알림 안 [외 n건 보기]로 전부와 까닭(저절로 닫지 않는 토스트)
        const more = excluded.length > 3 ? { label: `외 ${excluded.length - 3}건 보기`, text: excludedAll(excluded) } : undefined;
        // F-608: 묶음 적용 직전 시점이 있으면 결과 알림에 [실행 취소](그 시점으로 전체 되돌리기 — 406r 경로). 단추 동작은 이동 상태에 실을 수 없어 셸 토스트로 띄운다
        const cpId = out.result.checkpointId;
        const cps = checkpointPort();
        const seqTo = out.result.seqTo;
        if (cpId && cps && seqTo !== null) {
          const undo = {
            label: UNDO_LABEL,
            fn: () => void undoStdApply(cps, { area: areaId, ver, checkpointId: cpId, baseSeq: seqTo, me: me.id }).then((u) => u.text && toast(u.text, u.ok ? 'success' : u.type)), // 글 없음 = 행위자 거절(셸이 안내)
          };
          void nav(backUrl, { state: { stdApplied: { area: areaId, todo: c.todo, have: c.okapply, unreg: c.unreg, rule: c.rule, req: c.req } } });
          toast(text, out.kept ? 'info' : 'success', more ? [undo, { label: more.label, fn: () => toast(more.text, 'info', undefined, { sticky: true }) }] : [undo]);
          return;
        }
        void nav(backUrl, {
          state: { ...flashState(text, out.kept ? 'info' : 'success', more), stdApplied: { area: areaId, todo: c.todo, have: c.okapply, unreg: c.unreg, rule: c.rule, req: c.req } },
        });
        return;
      }
      case 'stale':
        askRepick(set, out.ids, true);
        return;
      case 'hold':
        // R5-04: 판정 생성 중 — 보내지 않고 창은 그대로(행을 삭제로 기록하지 않음)
        bump((x) => x + 1);
        toast(HOLD_TEXT, 'info');
        return;
      case 'skip': {
        // 신청 행이 새로 ‘고를 수 없는 처리’가 됨 = 같은 용어가 그사이 다른 신청에 들어감(목업 456 res.conflict — BH-standardize-044):
        // 창을 닫고 겹친 용어를 알린다. 아무것도 보내지 않았다(신청 · 적용 전)
        const firstSkip = new Map(preview.changes.map((c) => [rowKey(c), c.skip] as const));
        const pickOf = (c: { kind: StdAlignItemKind; itemId: string; entityId?: string }) => picks.find((p) => rowKey(p) === rowKey(c));
        const dup = out.preview.changes.filter((c) => c.skip === 'not_allowed' && firstSkip.get(rowKey(c)) !== 'not_allowed' && isRequest(pickOf(c)?.action ?? 'keep_ex'));
        if (dup.length) {
          setPreview(null);
          setApplySet(null);
          const names = [...new Set(dup.map((c) => pickOf(c)?.proposal?.name ?? set.rows.get(rowKey(c))?.name ?? c.itemId))].join(', ');
          toast(`이미 진행 중인 신청과 겹칩니다 — ${names}. 그 행은 선택에서 빼고 다시 적용하세요`, 'danger');
          return;
        }
        setPreview(out.preview);
        bump((x) => x + 1);
        toast(`적용할 수 없게 된 신청 행 ${out.n}건을 신청에서 뺐습니다 — 사유를 확인하고 다시 [적용]을 누르세요`, 'info');
        return;
      }
      case 'review':
        setPreview(out.preview);
        bump((x) => x + 1);
        toast(`적용하기 직전에 다시 보니 그사이 바뀐 대상 ${out.fresh}건이 더 있습니다 — 빼 두었으니 확인하고 다시 [적용]을 누르세요`, 'info');
        return;
      case 'nothing':
        bump((x) => x + 1);
        toast(`적용할 대상이 없습니다 — 고른 ${out.kept}건 모두 그사이 바뀌어 재검토로 남겼습니다. 확인한 것을 체크하거나 [다시 분석]하세요${acc}`, 'info');
        return;
      case 'basis': {
        // 자동 재미리보기도 보내기 직전 문을 지난다 — 판정 생성 중이면 보류(창 유지 · 삭제 표시 없음 — R5-04), 사본과 다르면 멈춤,
        // 적용을 기다리는 사이 사라진 행은 빼고 0건이면 보내지 않고 빠진 행을 보인다(TP2504-R2-01 · R4-01). 본문은 사본에서
        bump((x) => x + 1);
        if (stopped(set, pin, st, true)) return;
        const again = livePicks(st, picks);
        if (!again.length) {
          setPreview(null);
          setApplySet(null);
          return tellEmpty(set, st, picks);
        }
        const r = await previewStd(api, areaId, ver, again);
        if (!r.ok) return failed(r.status, r.error, '미리보기');
        // TP2504-05: 직전 기준 대비 바뀐 필드만 다시 확인받는다(재검토 · 확인 · 신청 대응은 그대로)
        rebase(st, preview, r.data);
        setPreview(r.data);
        bump((x) => x + 1);
        toast('그사이 사전이나 모델이 바뀌었습니다 — 다시 미리보기했습니다. 확인하고 다시 [적용]을 누르세요', 'info');
        return;
      }
      case 'invalid':
        if (out.blank) toast(`이름 · 약어 · 도메인이 빈 용어 신청 ${out.blank}건이 있어 올리지 않았습니다 — 그 행은 제안값을 채우거나 예외로 두세요`, 'danger');
        if (out.noDom.length) toast(`속성 용어 신청에는 도메인이 필요합니다 — ${out.noDom.join(', ')}. 도메인을 정하거나 예외로 두세요`, 'danger');
        return;
      case 'fail':
        if (out.stage === 'request' && out.status === 409 && out.error.code === 'CONFLICT_DUPLICATE') {
          setPreview(null);
          const names = [...new Set(picks.filter((p) => isRequest(p.action)).map((p) => p.proposal?.name ?? ''))].filter(Boolean).join(', ');
          toast(`이미 진행 중인 신청과 겹칩니다 — ${names}. 그 행은 선택에서 빼고 다시 적용하세요`, 'danger');
          return;
        }
        if (out.stage === 'request' && out.status === 403 && out.error.code === 'FORBIDDEN') {
          toast('용어 신청 권한이 없습니다', 'danger');
          return;
        }
        return failed(out.status, out.error, out.stage === 'request' ? '용어 신청' : out.stage === 'preview' ? '미리보기' : '적용', out.retry ? () => void doApply(direct) : undefined); // TP3018-02: 창 없는 [반영]은 같은 흐름 값으로 재시도
    }
  };

  /** 비대상 지정의 ‘같은 이름 패턴을 표준 제외 규칙에 추가 신청’ — 고른 컬럼 이름 패턴으로 검수 기준 제안(속성 · naPattern). 비대상 기록은 제안 결과와 상관없이 남는다 */
  //   이름 패턴 합이 제안 한도(500자)를 넘으면 나눠 여러 건으로 보낸다 — 다 갔을 때만 목업 안내(TP3056-02)
  const proposeNaRule = (list: readonly StdAlignRow[], why: string) => {
    void sendNaRule(list, async (want) => {
      const r = await propose(api, { k: 'attr', f: POLICY_NA_FIELD, want, why }, newIdemKey());
      return r.ok ? { ok: true } : { ok: false, error: r.error };
    }).then((r) => {
      if (!r) return;
      const t = naRuleToast(r);
      toast(t.text, t.type);
    });
  };
  const record = (st: 'ex' | 'na', why: string, rule = false) => {
    const act: StdAlignAction = st === 'ex' ? 'keep_ex' : 'mark_na';
    const list = chosenVis.filter((r) => r.actions.includes(act));
    setDlg(null);
    if (!list.length) return;
    setRecorded((m) => new Map([...m, ...list.map((r) => [rowKey(r), { st, why }] as const)]));
    // 기록한 행은 체크를 푼다 — [실행 취소]로 되돌아와도 고르지 않은 채(목업 395 draw: 기록 행은 체크 칸이 꺼져 있어 이전 체크를 이어받지 않음 — BH-031)
    setMany(list.map(rowKey), false);
    setTimeout(() => document.getElementById('sd-apply')?.focus(), 0);
    toast(`${list.length}건을 ${st === 'ex' ? '예외로 기록' : '비대상으로 지정'}했습니다. 아래 줄의 [적용]을 누르면 사유와 함께 모델에 반영됩니다`, 'info', [
      {
        label: '실행 취소',
        fn: () => {
          setRecorded((m) => {
            const n = new Map(m);
            list.forEach((r) => n.delete(rowKey(r)));
            return n;
          });
          toast(`${list.length}건을 되돌렸습니다`, 'info');
        },
      },
    ]);
    if (st === 'na' && rule) proposeNaRule(list, why);
  };

  /** [다시 분석] 진행 표시(목업 app.js 2628 — aria-busy · loading, BH-standardize-004) — 누른 뒤 다시 읽기가 끝날 때까지 */
  const [reBusy, setReBusy] = useState(false);
  const reanalyze = () => {
    setRecorded(new Map());
    polls.current = null;
    setReBusy(true);
    void listQ.refetch().finally(() => setReBusy(false));
  };

  if (listQ.error instanceof ListError) {
    const e = listQ.error;
    if (e.status === 403 && e.error.code === 'FORBIDDEN_SCOPE') return <Navigate to={forbiddenPath(NEED_VIEW, '표준 맞추기', deniedSystem(e.error))} replace />;
    const red = authRedirect(e.status, e.error, here);
    if (red) return <Navigate to={red.to} state={red.state} replace />;
  }

  const scope = `범위: 영역 전체 · 테이블 ${new Set(rows.map((r) => r.entityId)).size}개 · 속성 ${rows.filter((r) => r.kind === 'attr').length}개`;
  const nVis = rows.filter(visible).length;
  const chipName = CHIPS.find(([k]) => k === chip)?.[1] ?? '';
  const imp = impShown;
  const ctxEnt = ctxRows[0];

  return (
    <div className="page" id="content">
      <div className="page-header">
        <AreaCrumbs area={area!} system={system!} />
        <h1>표준 맞추기</h1>
        <AreaNav area={area!} here="std" snap={null} />
        <span className="badge" id="scope">
          {scope}
        </span>
        <div className="actions">
          <button className={`btn sm${reBusy ? ' loading' : ''}`} id="reanalyze" aria-busy={reBusy || undefined} onClick={() => !reBusy && reanalyze()}>
            다시 분석
          </button>
          <span className="u-flex u-gap-8 u-ai-c">
            <span className="caption muted">미등록 단어 · 용어가 많을 때 한 번에 만듭니다</span>
            <Link className="btn sm ghost" id="to-wiz" to={keepAudit(`/term-wizard?area=${encodeURIComponent(areaId)}&from=standardize${search.e ? `&e=${encodeURIComponent(search.e)}${search.a ? `&a=${encodeURIComponent(search.a)}` : ''}` : ''}`, loc.search)} title="이름을 단어로 나눠 대안을 비교하고 용어 등록·모델 반영까지 단계별로 진행(용어 자동분석)">
              용어 자동분석
            </Link>
          </span>
        </div>
      </div>
      {readOnly && (
        <div className="pad u-pb-0" id="ro-band">
          <div className="banner info">
            <div className="grow">
              <b>조회 전용</b> —{' '}
              {v.state === 'review' ? (
                `${verRow?.docId ?? `v${v.ver}`} 확정 결재 중이라 고칠 수 없습니다.`
              ) : v.state === 'confirmed' || ver !== v.ver ? (
                `${(ver === v.ver ? verRow?.docId : null) ?? `v${ver}`} 확정본이라 고칠 수 없습니다.`
              ) : forcedRO && canEditPerm ? (
                '지금은 고칠 수 없습니다 — 새로고침한 뒤 다시 하세요.'
              ) : hasEditRole ? (
                <>
                  내 담당 시스템에 {josa(system!.name, '이/가')} 없어 조회만 할 수 있습니다.{' '}
                  <Link to={`/mypage?req=sys&sys=${encodeURIComponent(system!.name)}`}>담당 시스템 추가 요청</Link>
                </>
              ) : (
                '표준 맞추기는 모델러 역할만 할 수 있습니다.'
              )}
            </div>
            <Link className="btn sm" to={backUrl}>
              모델로
            </Link>
          </div>
        </div>
      )}
      {v.state !== 'edit' && versQ.isError && !versQ.isFetching && (
        <div className="pad u-pb-0" id="vers-failed">
          <div className="banner danger" role="alert">
            <div className="grow">{failureText('버전 정보 조회', versQ.error instanceof ListError ? versQ.error.error : undefined)}</div>
            <button className="btn sm" type="button" onClick={() => void versQ.refetch()}>
              다시 시도
            </button>
          </div>
        </div>
      )}
      {hidden && (
        <div className="pad u-pb-0" id="hidden-band">
          <div className="banner warning">
            <div className="grow">
              <b>{verTopic(v.ver)} 결재 중</b>이라 신청자와 결재 담당자만 볼 수 있습니다. 표준 맞추기는 작업 중인 버전을 다루므로 보여 줄 내용이 없습니다.
            </div>
            <Link className="btn sm" to={modelUrl}>
              모델로
            </Link>
          </div>
        </div>
      )}
      {redo && (
        <div className="pad u-pb-0" id="redo-band">
          <div className="banner warning">
            <div className="grow">
              <b>{redo.id} 보완해서 다시 적용</b> — {redo.step === 'rejected' ? '반려' : '회수'}
              {redo.history.at(-1)?.why ? ` · 의견: ${redo.history.at(-1)!.why}` : ''}. 그때 신청한 용어: {redo.items.map((i) => i.name).join(', ')}. 다시 적용하면 <b>새 신청번호</b>가 만들어집니다.
            </div>
          </div>
        </div>
      )}
      {band && (
        <div id="flow-slot">
          <FlowBand steps={band.steps} cur={band.cur} why={band.why} noRole={!canEditPerm} onClose={closeFlowBand} onDim={(w) => toast(w, 'info')} onSame={goBand} />
        </div>
      )}
      {doneRows.length > 0 && !readOnly && (
        <div className="pad u-pb-0" id="done-band">
          <div className="banner success">
            <div className="grow" id="done-band-t">
              <b>승인된 용어 {doneRows.length}건 반영 가능</b> — 신청한 용어가 결재를 마쳤습니다. 모델에 반영하면 표준이 됩니다.
            </div>
            <button
              className={`btn sm${bar.n ? '' : ' primary'}`}
              id="done-apply"
              onClick={() => {
                // TP2504-07: 그 행만 용어 적용으로 골라 같은 적용 흐름(서버 권한 · 잠금 재확인 → 미리보기 → 적용 · 재검토)으로
                // TP2504-R1-02: 승인 행만 적용 창에 따로 넘긴다 — 다른 행의 선택 · 예외 · 비대상 기록은 건드리지 않음
                void openApply(new Map(doneRows.map((r) => [rowKey(r), { action: 'apply_term' as const }])), 'band');
              }}
            >
              반영
            </button>
          </div>
        </div>
      )}
      {search.e && head && head.state !== 'building' && (
        <div className="pad u-pb-0" id="ctx">
          <div className="banner info">
            <div className="grow" id="ctx-t">
              {ctxEnt ? (
                <>
                  {search.from === 'ddl' ? 'DDL 출력 전 점검의' : '모델의'}{' '}
                  <b>
                    {ctxEnt.entityName}
                    {search.a && ctxHit[0] && ctxHit[0].kind === 'attr' && search.a !== ctxEnt.entityId ? `.${ctxHit[0].name}` : ''}
                  </b>
                  에서 왔습니다 — {ctxHit.length ? `해당 행 ${ctxHit.length}개를 표시했습니다.` : '이 항목은 맞출 것이 없습니다(표준 · 예외 · 비대상).'}
                </>
              ) : (
                '모델에서 고른 엔터티를 찾지 못했습니다 — 전체 목록을 보여 줍니다.'
              )}
            </div>
            <Link className="btn sm" id="ctx-back" to={backUrl}>
              모델에서 보기
            </Link>
          </div>
        </div>
      )}
      {search.from === 'import' && !impWaiting && (
        <div className="pad u-pb-0" id="from-import">
          <div className="banner info">
            <div className="grow" id="from-import-t">
              {imp && imp.src === 'excel' ? (
                <>
                  <b>엑셀 정의서 가져오기가 끝나 열었습니다</b> — 테이블 {imp.tables} · 컬럼 {imp.cols} · 경고 {imp.warnings}
                  {imp.warnings ? '(모델 검증에서 처리)' : ''}. 사전에 있는 용어는 여기서 한 번에 입히고, 사전에 없는 단어 · 용어는 용어 자동분석으로 넘기세요.
                </>
              ) : imp ? (
                <>
                  <b>DDL 가져오기가 끝나 자동으로 열었습니다.</b> 가져온 {imp.tables}개 테이블·{imp.cols}개 컬럼을 ‘{area!.name}’ 영역 v{ver} 기준으로 분석했습니다.
                </>
              ) : (
                <>
                  <b>가져오기가 끝나 열었습니다.</b> 가져온 구조를 ‘{area!.name}’ 영역 v{ver} 기준으로 분석했습니다.
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {head?.state === 'failed' && (
        <div className="pad u-pb-0" id="head-failed">
          <div className="banner danger" role="alert">
            <div className="grow">
              <b>판정을 만들지 못했습니다.</b> 잠시 후 다시 시도하세요.
            </div>
            <button className="btn sm" onClick={reanalyze}>
              다시 시도
            </button>
          </div>
        </div>
      )}
      {listQ.error && !(listQ.error instanceof ListError && (listQ.error.status === 401 || listQ.error.status === 403)) && (
        <div className="pad u-pb-0" id="list-failed">
          <div className="banner danger" role="alert">
            <div className="grow">{failureText('표준 맞추기 목록 조회', listQ.error instanceof ListError ? listQ.error.error : undefined)}</div>
            <button className="btn sm" onClick={reanalyze}>
              다시 시도
            </button>
          </div>
        </div>
      )}
      <div className="toolbar" id="chips">
        <span className="flex u-gap-8" role="group" aria-label="판정 상태">
          {CHIPS.map(([k, l]) => (
            <button key={k || 'all'} className={`chip${chip === k ? ' on' : ''}`} data-filter={k} aria-pressed={chip === k} onClick={() => changeChip(k)}>
              {l} <span className="n">{head ? chipCount(chipCountsWith(head.counts, rows, recorded), k) : 0}</span>
            </button>
          ))}
        </span>
        {head && (head.state === 'building' || head.stale) && head.state !== 'failed' && (
          <span className="caption muted u-ml-8" id="head-stale" role="status">
            판정 갱신 중
          </span>
        )}
        {noDictN > 0 && !readOnly && (
          <span className="u-flex u-gap-8 u-ai-c u-ml-8" id="nodict">
            <span className="caption">
              사전에 없는 단어 · 용어 <b>{noDictN}</b>건 —
            </span>
            <button type="button" className="btn sm" id="to-wiz2" title="지금 고른 행(없으면 지금 필터의 행)을 용어 자동분석 ① 대상으로 넘깁니다" onClick={toWizard}>
              용어 자동분석으로 한 번에
            </button>
          </span>
        )}
        {!noDictN && ruleN > 0 && !readOnly && (
          <span className="u-flex u-gap-8 u-ai-c u-ml-8" id="ruleleft">
            <span className="caption">
              검수 기준 위반 <b>{ruleN}</b>건 — 이름을 고치거나 예외로
            </span>
            <button
              type="button"
              className="btn sm"
              id="to-rule"
              onClick={() => {
                changeChip('rule');
                setTimeout(() => document.querySelector<HTMLInputElement>('#rows tr[data-f^="rule"] input:not([disabled])')?.focus(), 0);
              }}
            >
              행 보기
            </button>
          </span>
        )}
        <span className="grow" />
        {head?.builtAt && (
          <span className="caption muted" id="analyzed">
            {analyzedText(new Date(head.builtAt).toLocaleString('ko-KR'), round)}
          </span>
        )}
      </div>
      <div className="page-body">
        <div className="main">
          <div className="listhead" id="slh">
            <b className="u-fg">{chip ? `${rows.length}건 중 ${nVis}건` : `${rows.length}건`}</b> · 테이블 순
            {chip && (
              <span className="fchips">
                {' '}
                <button className="fchip" aria-label="상태 필터 지우기" onClick={() => changeChip('')}>
                  상태: {chipName} ×
                </button>
              </span>
            )}
            <span className="sr-only" role="status">
              {chip ? nVis : rows.length}건
            </span>
          </div>
          <div className="scroll">
            <StdTable
              rows={rows}
              chip={chip}
              readOnly={readOnly}
              canRequest={canRequest}
              areaId={areaId}
              checked={new Set(rows.filter(isChecked).map(rowKey))}
              acts={acts}
              recorded={recorded}
              hl={new Set((treeEnt ? rows.filter((r) => r.entityId === treeEnt && visible(r)) : ctxHit).map(rowKey))}
              building={head?.state === 'building'}
              loading={!head}
              hidden={hidden}
              toModel={(h) => keepAudit(h, loc.search)}
              visible={visible}
              onCheck={(id, on) => setMany([id], on)}
              onAct={(id, a) => {
                setActs((m) => new Map(m).set(id, a));
                setMany([id], true);
              }}
              onCheckAll={(on) => setMany(rows.filter((r) => visible(r) && selectable(r)).map(rowKey), on)}
              onClearFilter={() => changeChip('')}
              links={links}
              termOpts={termOpts}
              onTermQuery={termQuery}
              onTermPick={(id, v) => void termPick(id, v)}
            />
          </div>
          {!readOnly && !anySelectable && head && head.state !== 'building' && (
            <div className="sbulk" id="sd-empty" role="status">
              <span className="caption muted">처리할 미준수가 없습니다 — 표준 · 예외 · 비대상만 남았습니다</span>
            </div>
          )}
          {!readOnly && anySelectable && (
            <div className="sbulk" id="sd-bar" role="region" aria-label="선택한 행 일괄 처리">
              <b id="sd-n">{chosenVis.length ? `${chosenVis.length}건 선택` : recRows.length ? `기록 ${recRows.length}건 대기` : <span className="muted">처리할 행을 고르세요</span>}</b>
              <div className="mline" id="sd-prev">
                <span title={`${bar.phys ? `물리명 변경 ${bar.phys}건 포함 · ` : ''}예외·비대상 기록 포함`}>
                  <b>{bar.mod}</b>모델 변경
                </span>
                <span title={`용어 ${bar.req}개를 결재 문서 1건으로 묶어 신청`}>
                  <b>{bar.req ? 1 : 0}</b>결재 신청{bar.req ? ` (용어 ${bar.req})` : ''}
                </span>
                <span>
                  <b>{bar.cand}</b>후보 등록
                </span>
                <span>
                  <b>{bar.left}</b>남는 미준수
                </span>
                {bar.req + bar.cand >= 10 && (
                  <span className="caption">
                    많을 때는 용어 자동분석이 단어 분해 · 새 단어 지정까지 한 번에 합니다 —{' '}
                    <button type="button" className="linkbtn" data-to-wiz="" onClick={toWizard}>
                      그쪽으로
                    </button>
                  </span>
                )}
                {hiddenN > 0 && (
                  <span className="caption muted" title="필터로 숨긴 행의 선택은 적용하지 않습니다">
                    숨긴 선택 {hiddenN}건 제외
                  </span>
                )}
              </div>
              <span className="grow" />
              <button className={`btn sm${applyPri ? ' primary' : ''}`} id="sd-apply" aria-disabled={!picksMap.size || undefined} aria-describedby={!picksMap.size ? 'sd-n' : undefined} onClick={() => void openApply()}>
                {chosenVis.length ? '선택 적용' : `기록 ${recRows.length}건 적용`}
              </button>
              <button className="btn sm" id="sd-ex" disabled={!chosenVis.length} aria-describedby={!chosenVis.length ? 'sd-n' : undefined} onClick={() => setDlg('ex')}>
                예외로 표시
              </button>
              <span className="u-rel">
                <button className="btn sm u-w-32 u-p-0 u-jc-c" id="sd-more" aria-haspopup="true" aria-expanded={menu} aria-label="더 보기" onClick={() => setMenu((x) => !x)}>
                  ⋯
                </button>
                {menu && (
                  <div className="menu sd-more open" role="menu" ref={menuRef}>
                    <button
                      className="mi"
                      role="menuitem"
                      id="sd-na"
                      aria-disabled={!chosenVis.length || undefined}
                      title={chosenVis.length ? undefined : NA_WHY}
                      onClick={() => {
                        // 흐린 항목은 이유만 알린다(D-070 2)
                        if (!chosenVis.length) return toast(NA_WHY, 'info');
                        setMenu(false);
                        setDlg('na');
                      }}
                    >
                      비대상으로 지정
                    </button>
                  </div>
                )}
              </span>
              <button className="btn sm ghost" id="sd-clear" disabled={!chosen.length} onClick={() => setMany(rows.map(rowKey), false)}>
                선택 해제
              </button>
            </div>
          )}
        </div>
      </div>
      {dlg === 'ex' && <ExDialog rows={chosenVis} onClose={() => setDlg(null)} onGo={(w) => record('ex', w)} />}
      {dlg === 'na' && <NaDialog rows={chosenVis} ruleOff={canPropose ? null : NA_RULE_OFF} onClose={() => setDlg(null)} onGo={(w, rule) => record('na', w, rule)} />}
      {preview && (
        <ApplyDialog
          preview={preview}
          // TP2504-R2-01: 보관한 표시 정보로 그린다 — 최신 목록에서 사라진 행도 그리고(재검토 gone), 표시 이름은 목록에 있으면 최신 값
          picks={[...(applySet?.sels ?? new Map<string, Sel>()).entries()].map(([id, s]): ApplyPickView => ({ row: rowsById.get(id) ?? applySet!.rows.get(id)!, action: s.action, ...(s.why ? { why: s.why } : {}) }))}
          flow={flowRef.current}
          rowsById={new Map([...(applySet?.rows ?? []), ...rowsById])}
          reqWhy={reqWhy}
          exWhy={exWhy}
          busy={busy}
          onReqWhy={setReqWhy}
          onExWhy={setExWhy}
          onConfirm={(id, on) => {
            confirmRow(flowRef.current, id, on);
            bump((x) => x + 1);
          }}
          onApply={() => void doApply()}
          onClose={() => {
            setPreview(null);
            setApplySet(null);
          }}
        />
      )}
    </div>
  );
}
