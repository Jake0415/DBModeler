/**
 * 표준 맞추기(SC-34 — 목업 standardize.html). 목록 = stdAlignList(판정 투영 — 서버 st · code · actions · proposal만 씀),
 * 처리 고르기는 화면 상태(서버에 저장하지 않음), [선택 적용] = stdAlignPreview → 적용 창 → flow.ts 순서(용어 신청 → 재미리보기 → 적용).
 * 권한: 보기 model.view(범위 밖 영역 = 403 화면), 고르기 · 적용 model.edit + 작업본(아니면 조회 전용 띠 · 체크 · 처리 · 일괄 막대 숨김), 용어 신청 dict.request.
 * 성공하면 돌아갈 주소(back — 같은 출처 경로만, 없으면 모델 화면)로 이동하며 이동 상태에 flash와 결과(stdApplied)를 싣는다(sessionStorage 쓰지 않음).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { canUser } from '@neodb/rules';
import type { StdAlignAction } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { authRedirect, forbiddenPath } from '../../session/authRedirect';
import { failureText } from '../../session/failure';
import { flashState, useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { AreaCrumbs, AreaFail, AreaNav, NEED_VIEW, useAreaSystem } from '../ddl/AreaHead';
import { josa } from '../system/areaRules';
import { confirmRow, docIdsOf, excludedOf, livePicks, markGone, newFlowState, rebase, runApply, seedReview, type FlowState } from './flow';
import { checkpointPort } from '../model/history/checkpointPort';
import { UNDO_LABEL, undoStdApply } from './undo';
import { pinExWhy, pinGate, pinPicks, pinRows, type Pin, type PinInput, type PinNow } from './pin';
import { ME_QUERY_KEY } from '../../session/sessionIdentity';
import { CATALOG_KEY } from '../system/useCatalog';
import { applyStd, createTermRequest, domainName, listStdAll, previewStd, searchTerms, type StdAlignList, type StdAlignPick, type StdAlignPreview, type StdAlignRow } from './port';
import { CHIPS, HOLD_TEXT, applyFlash, barSummary, chipCount, defaultChecked, emptyText, excludedAll, firstAction, isRequest, parseStdSearch, rowMatches, stateFailure, termRequestItems, urlF, type ChipKey, type Sel } from './rules';
import { StdTable, type Recorded } from './StdTable';
import { ApplyDialog, ExDialog, NaDialog, type ApplyPickView } from './StdDialogs';
import { applyPrimary, bandClosed, bandCur, bandEnts, bandShown, bandSteps, closeBand } from './band';
import { FlowBand } from './FlowBand';
import { getCompliance } from '../ddl/outputsPort';

export const STD_KEY = ['std-align'] as const;
const POLL_MS = 3000;
const POLL_MAX = 10;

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

export function StandardizePage() {
  const loc = useLocation();
  const search = useMemo(() => parseStdSearch(loc.search), [loc.search]);
  const { area, system, error, retry } = useAreaSystem(search.area);
  const forced = useForcedRO();
  if (!search.area) return <Navigate to="/error?code=404" replace />;
  if (error) return <AreaFail error={error} onRetry={retry} what="표준 맞추기" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  return <StdScreen key={area.id} forced={forced} />;
}

/** 적용 창이 다루는 행 — 고른 처리 + 열 때의 행 표시 정보(목록에서 사라져도 그린다 — TP2504-R2-01) + 흐름 행 고정 사본(T-P2-504r — 보내는 본문은 여기서) */
interface ApplySet {
  /** screen = 화면의 고른 행(지금 고른 행과 대조) · band = 승인 띠 [반영](그 행만 — 고른 행은 띠가 정함) */
  src: 'screen' | 'band';
  sels: ReadonlyMap<string, Sel>;
  rows: ReadonlyMap<string, StdAlignRow>;
  pin: Pin;
}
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
  const forcedRO = forced.gen(areaId) !== undefined;
  const readOnly = !canEditPerm || v.state !== 'edit' || ver !== v.ver || forcedRO;
  const backUrl = search.back ?? `/model?area=${encodeURIComponent(areaId)}${search.e ? `&focus=${encodeURIComponent(search.e)}` : ''}`;
  const here = loc.pathname + loc.search;

  // ---- 목록 ----
  const polls = useRef(0);
  const listQ = useQuery({
    queryKey: [...STD_KEY, areaId, ver, search.imp ?? ''],
    queryFn: async ({ signal }): Promise<StdAlignList> => {
      const r = await listStdAll(api, areaId, ver, search.imp ? { importId: search.imp } : {}, signal);
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    refetchInterval: (q) => {
      const h = q.state.data?.head;
      if (!h || (h.state !== 'building' && !h.stale) || h.state === 'failed') {
        polls.current = 0;
        return false;
      }
      if (polls.current >= POLL_MAX) return false;
      polls.current++;
      return POLL_MS;
    },
  });
  const data = listQ.data;
  const rows = useMemo(() => data?.items ?? [], [data]);
  const head = data?.head;
  const rowsById = useMemo(() => new Map(rows.map((r) => [r.itemId, r])), [rows]);

  // ---- 화면 상태(처리 고르기 — 서버에 저장하지 않음) ----
  const [chip, setChip] = useState<ChipKey>(search.f);
  /** 사용자가 바꾼 체크(없으면 기본 체크 — BH-standardize-016). 다시 읽어도 고른 것은 그대로(BH-053) */
  const [touched, setTouched] = useState<Map<string, boolean>>(new Map());
  const isChecked = (r: StdAlignRow) => touched.get(r.itemId) ?? defaultChecked(r);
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

  const visible = (r: StdAlignRow) => rowMatches(recorded.has(r.itemId) ? { st: recorded.get(r.itemId)!.st } : r, chip);
  const actOf = (r: StdAlignRow): StdAlignAction | null => acts.get(r.itemId) ?? firstAction(r, canRequest);
  const selectable = (r: StdAlignRow) => !readOnly && !recorded.has(r.itemId) && !!firstAction(r, canRequest);
  const chosen = rows.filter((r) => isChecked(r) && selectable(r));
  const chosenVis = chosen.filter(visible);
  const hiddenN = chosen.length - chosenVis.length;
  const recRows = rows.filter((r) => recorded.has(r.itemId));
  /** 적용 대상 = 보이는 체크 행(처리 = 고른 것) + 화면에서 기록한 예외 · 비대상 */
  const picksMap = (() => {
    const m = new Map<string, Sel>();
    for (const r of chosenVis) {
      const a = actOf(r);
      if (a) m.set(r.itemId, { action: a });
    }
    for (const r of recRows) {
      const rec = recorded.get(r.itemId)!;
      m.set(r.itemId, { action: rec.st === 'ex' ? 'keep_ex' : 'mark_na', why: rec.why });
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
  const doneRows = rows.filter((r) => r.code === 'T-DONE' && r.actions.includes('apply_term'));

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
  const [preview, setPreview] = useState<StdAlignPreview | null>(null);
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

  const failed = (status: number, e: { code: string; message: string }, what: string, retryFn?: () => void) => {
    const red = authRedirect(status, e, here);
    if (red && status === 401) {
      void nav(red.to, red.state ? { state: red.state } : {});
      return;
    }
    const sf = stateFailure(status, e);
    if (sf) {
      setPreview(null);
      setApplySet(null);
      forced.force(areaId);
      toast(sf.text, 'danger', [{ label: '새로고침', fn: () => void verifyRelease() }]);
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
      const r = rowOf(s, x.itemId);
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
    markGone(st, gone.map((id) => ({ itemId: id, kind: s.rows.get(id)!.kind })));
    return true;
  };
  useEffect(() => {
    if (preview && applySet && syncGone(applySet)) bump((x) => x + 1);
  });

  const openApply = async (m: ReadonlyMap<string, Sel> = picksMap, src: ApplySet['src'] = 'screen') => {
    if (!m.size || readOnly) return;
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
    const r = await previewStd(api, areaId, ver, picks);
    if (!r.ok) return failed(r.status, r.error, '미리보기', () => void openApply(m, src));
    // 미리보기를 기다리는 사이 바뀌었으면 창을 열지 않는다
    if (stopped(s, pin, st)) return;
    seedReview(st, r.data);
    flowRef.current = st;
    setApplySet({ ...s, pin });
    setPreview(r.data);
  };

  const doApply = async () => {
    const set = applySet;
    if (!preview || !set || busy) return;
    const st = flowRef.current;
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
      { picks, first: preview, reqWhy, title: `표준 맞추기 용어 신청 ${nReq}건 (${area!.name})`, basket: `std:${areaId}:v${ver}`, newKey: () => crypto.randomUUID() },
    );
    setBusy(false);
    const docs = docIdsOf(st);
    const acc = docs ? ` · 용어 신청 ${st.requested}건은 접수됨(${docs})` : '';
    switch (out.kind) {
      case 'done': {
        void qc.invalidateQueries({ queryKey: STD_KEY });
        const c = out.result.counts;
        // TP2504-03: 완료로 넘어가도 빠진 행과 까닭이 결과 알림에 보인다
        const excluded = out.excluded.map((x) => {
          const r = set.rows.get(x.itemId) ?? rowsById.get(x.itemId);
          return { label: r ? rowLabel(r) : x.itemId, why: x.why };
        });
        const text = applyFlash({ applied: out.result.applied, kept: out.kept, confirmed: out.confirmed, requested: out.requested, docId: out.docId, excluded });
        // 3건을 넘으면 알림 안 [외 n건 보기]로 전부와 까닭(저절로 닫지 않는 토스트)
        const more = excluded.length > 3 ? { label: `외 ${excluded.length - 3}건 보기`, text: excludedAll(excluded) } : undefined;
        // F-608: 묶음 적용 직전 시점이 있으면 결과 알림에 [실행 취소](그 시점으로 전체 되돌리기 — 406r 경로). 단추 동작은 이동 상태에 실을 수 없어 셸 토스트로 띄운다
        const cpId = out.result.checkpointId;
        const cps = checkpointPort();
        const seqTo = out.result.seqTo;
        if (cpId && cps && seqTo !== null) {
          const undo = {
            label: UNDO_LABEL,
            fn: () => void undoStdApply(cps, { area: areaId, ver, checkpointId: cpId, baseSeq: seqTo, me: me.id }).then((u) => toast(u.text, u.ok ? 'success' : u.type)),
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
      case 'skip':
        setPreview(out.preview);
        bump((x) => x + 1);
        toast(`적용할 수 없게 된 신청 행 ${out.n}건을 신청에서 뺐습니다 — 사유를 확인하고 다시 [적용]을 누르세요`, 'info');
        return;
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
        return failed(out.status, out.error, out.stage === 'request' ? '용어 신청' : out.stage === 'preview' ? '미리보기' : '적용', out.retry ? () => void doApply() : undefined);
    }
  };

  const record = (st: 'ex' | 'na', why: string) => {
    const act: StdAlignAction = st === 'ex' ? 'keep_ex' : 'mark_na';
    const list = chosenVis.filter((r) => r.actions.includes(act));
    setDlg(null);
    if (!list.length) return;
    setRecorded((m) => new Map([...m, ...list.map((r) => [r.itemId, { st, why }] as const)]));
    setTimeout(() => document.getElementById('sd-apply')?.focus(), 0);
    toast(`${list.length}건을 ${st === 'ex' ? '예외로 기록' : '비대상으로 지정'}했습니다. 아래 줄의 [적용]을 누르면 사유와 함께 모델에 반영됩니다`, 'info', [
      {
        label: '실행 취소',
        fn: () => {
          setRecorded((m) => {
            const n = new Map(m);
            list.forEach((r) => n.delete(r.itemId));
            return n;
          });
          toast(`${list.length}건을 되돌렸습니다`, 'info');
        },
      },
    ]);
  };

  const reanalyze = () => {
    setRecorded(new Map());
    polls.current = 0;
    void listQ.refetch();
  };

  if (listQ.error instanceof ListError) {
    const e = listQ.error;
    if (e.status === 403 && e.error.code === 'FORBIDDEN_SCOPE') return <Navigate to={forbiddenPath(NEED_VIEW, '표준 맞추기')} replace />;
    const red = authRedirect(e.status, e.error, here);
    if (red) return <Navigate to={red.to} state={red.state} replace />;
  }

  const scope = `범위: 영역 전체 · 테이블 ${new Set(rows.map((r) => r.entityId)).size}개 · 속성 ${rows.filter((r) => r.kind === 'attr').length}개`;
  const nVis = rows.filter(visible).length;
  const chipName = CHIPS.find(([k]) => k === chip)?.[1] ?? '';
  const imp = data?.import ?? null;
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
          <button className="btn sm" id="reanalyze" data-busy={listQ.isFetching || undefined} onClick={reanalyze}>
            다시 분석
          </button>
        </div>
      </div>
      {readOnly && (
        <div className="pad u-pb-0" id="ro-band">
          <div className="banner info">
            <div className="grow">
              <b>조회 전용</b> —{' '}
              {v.state === 'review' ? (
                `v${v.ver} 확정 결재 중이라 고칠 수 없습니다.`
              ) : v.state === 'confirmed' || ver !== v.ver ? (
                `v${ver} 확정본이라 고칠 수 없습니다.`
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
                void openApply(new Map(doneRows.map((r) => [r.itemId, { action: 'apply_term' as const }])), 'band');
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
      {search.from === 'import' && (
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
              {l} <span className="n">{head ? chipCount(head.counts, k) : 0}</span>
            </button>
          ))}
        </span>
        {head && (head.state === 'building' || head.stale) && head.state !== 'failed' && (
          <span className="caption muted u-ml-8" id="head-stale" role="status">
            판정 갱신 중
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
            분석 {new Date(head.builtAt).toLocaleString('ko-KR')} · 사전 기준 현재(승인 반영분)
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
              checked={new Set(rows.filter(isChecked).map((r) => r.itemId))}
              acts={acts}
              recorded={recorded}
              hl={new Set(ctxHit.map((r) => r.itemId))}
              building={head?.state === 'building'}
              loading={!head}
              visible={visible}
              onCheck={(id, on) => setMany([id], on)}
              onAct={(id, a) => {
                setActs((m) => new Map(m).set(id, a));
                setMany([id], true);
              }}
              onCheckAll={(on) => setMany(rows.filter((r) => visible(r) && selectable(r)).map((r) => r.itemId), on)}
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
                  <div className="menu sd-more open" role="menu">
                    <button
                      className="mi"
                      role="menuitem"
                      id="sd-na"
                      disabled={!chosenVis.length}
                      onClick={() => {
                        setMenu(false);
                        setDlg('na');
                      }}
                    >
                      비대상으로 지정
                    </button>
                  </div>
                )}
              </span>
              <button className="btn sm ghost" id="sd-clear" disabled={!chosen.length} onClick={() => setMany(rows.map((r) => r.itemId), false)}>
                선택 해제
              </button>
            </div>
          )}
        </div>
      </div>
      {dlg === 'ex' && <ExDialog rows={chosenVis} onClose={() => setDlg(null)} onGo={(w) => record('ex', w)} />}
      {dlg === 'na' && <NaDialog rows={chosenVis} onClose={() => setDlg(null)} onGo={(w) => record('na', w)} />}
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
