/**
 * 결재함(SC-20) — 목업 docs/ux/mockups/approvals.html. 메뉴 · 경로는 세션만(perm 없음) — 실제 범위는 서버 열람 판정.
 * - 상자: 대기함(결재 역할) · 내 신청 · 참조함, box=all은 버튼 없이 안내 문구. 건수 = 서버가 그 상자로 준 문서 수(볼 수 있는 것만)
 * - 주소가 상태의 기준(L-3): box · q · type · step · sel. 상자 바꾸기는 기록에 쌓고(push) 나머지는 바꿔 끼운다(replace) — 뒤로 · 앞으로가 그대로 되돌린다
 * - 새 신청 띠(?new=1&doc= — 204가 신청 뒤 보냄), 행 → 상세(PN-21 · DocPanel), 단축키 J · K · A · R
 * - 처리: 승인(MO-24) · 자기 승인(MO-22) · 반려(MO-23) · 항목별 반려(승인 때 approvalsRejectItems 먼저) · 회수(MO-25). 모두 If-Match = 상세 rev.
 *   실패는 transitionFailure — 409 · 404 · 403이면 상세를 다시 받아 지금 단계로 알린다. 대기함에서 처리하면 다음 문서를 연다(BH-approvals-131)
 * - 대기함에서 승인 · 반려한 알림의 [실행 취소](T-P3-006 · approvalsUndo) — 최종 승인 반영(done)은 빼고(D-097). 되돌리면 그 문서를 다시 연다
 * - 집계(box=stats — StatsBox): DA · 기관 담당자 · Admin만. 검색 · 목록 자리에 집계를 그린다(T-P3-703)
 * 만들지 않음: 확인 요청(P4) · 위임(P4) · 모델 확정 문서 화면(601 · 603).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { ApprovalDetail, ApprovalSummary } from '@neodb/api-client';
import { useApi, useApprToday, useMeData, useToday } from '../../context';
import { isPwChangeOnly } from '../../session/authError';
import { authRedirect, withFrom } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { usePageGuide } from '../../shell/PageGuide';
import { useToast } from '../../shell/Toast';
import { saveBlob } from '../ddl/outputsPort';
import { dictBatchPort } from '../excel-import/dictBatchPort';
import { useCurSystemEdit } from '../system/curSystem';
import { useDocTitle } from '../useDocTitle';
import {
  BOX_HINT_ALL,
  BOX_LABEL,
  STEP_NAME,
  STEP_ROLE,
  TYPE_NAME,
  allRejected,
  approveSummary,
  boxesFor,
  canOfferUndo,
  commonBusy,
  commonOf,
  takeVerified,
  docChangedText,
  undoFailure,
  countLine,
  docAge,
  confirmsModel,
  footView,
  linkAckText,
  linkBlockText,
  liveLinked,
  LINK_ACK_NEED,
  SELF_OFF_TIP,
  docLate,
  emptyView,
  filterDocs,
  fmtAt,
  groupMarks,
  hasQueue,
  isLive,
  nameOfReq,
  newBanner,
  readUrl,
  singleKeysOn,
  sortDocs,
  transitionFailure,
  writeUrl,
  newOpId,
  type ActKind,
  type ApprUrl,
  type Box,
  type BoxView,
  type Keeps,
  type Marks,
  type NewBanner,
  batchOf,
  canSeeBatch,
  dictRedoHref,
} from './apprRules';
import { ApproveDialog, RejectDialog, SelfDialog, WithdrawDialog } from './ApprDialogs';
import { DocPanel, dropStored, readStored, selfStepText, useAreaEdit, writeStored, type PanelAct } from './DocPanel';
import { ApprError, apprKeys, postUndo, useBoxList, useDoc, type BoxList } from './useAppr';
import { StatsBox, canStats } from './StatsBox';
import { ConfirmBox, useArList } from './ConfirmBox';
import { arBoxCount, canArBox } from './confirmRules';
import { PropsNote } from './PropsNote';
import { StepCell } from './StepCell';
import { addRows, type BasketRow } from '../dictionary/request/basket';
import { basketSnapshot, updateBasketNow } from '../dictionary/request/basketStore';
import { redoRows, rowText } from '../dictionary/request/redo';

const COLS = 8;
type Dlg = PanelAct & { id: string; step: string; rev: number };
const STEP_OPTS: Array<[string, string]> = [
  ['', '전체'],
  ['da', 'DA 승인'],
  ['biz', '업무 검토'],
  ['final', '최종 승인'],
  ['done', '완료'],
  ['rejected', '반려됨'],
  ['withdrawn', '회수됨'],
];
const TYPE_OPTS: Array<[string, string]> = [
  ['', '전체'],
  ['dict', '사전 신청'],
  ['model', '모델 확정'],
];

/** L-5: 숨은 status 칸 — 입력이 멈춘 뒤 500ms에 한 번 */
function useLiveCount(text: string | null) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (text === null) return;
    const t = setTimeout(() => setSaid((prev) => (prev === text ? prev : text)), 500);
    return () => clearTimeout(t);
  }, [text]);
  return said;
}

/**
 * 새 신청 띠의 다음 단계(목업 nextStepHtml 676 ~ 684줄 · 1013줄, BH-approvals-162) — 사전 엑셀 일괄 문서 또는 업무 영역에서 낸 용어 신청이고
 * 모델을 고칠 수 있을 때만.
 */
function NextStep({ d }: { d: ApprovalDetail }) {
  const me = useMeData();
  const today = useToday();
  const areaEdit = useAreaEdit(d, me, today, true);
  const batch = d.type === 'dict' && !!batchOf(d);
  const sysEdit = useCurSystemEdit(me, today, batch);
  if (batch && sysEdit)
    return (
      <div className="u-mt-8">
        사전이 준비되면(승인 뒤) 모델을 가져오세요.{' '}
        <Link className="btn sm" to="/import-excel">
          모델 엑셀 가져오기
        </Link>
      </div>
    );
  if (!batch && d.area && areaEdit)
    return (
      <div className="u-mt-8">
        승인되면 표준 맞추기에서 모델에 반영합니다.{' '}
        <Link className="btn sm" to={`/standardize?area=${encodeURIComponent(d.area)}&f=todo`}>
          표준 맞추기에서 반영
        </Link>
      </div>
    );
  return null;
}

const failText = (e: unknown) => failureSentence('불러오지 못했습니다', e instanceof ApprError && e.status < 500 ? e.error : undefined);

export function ApprovalsPage() {
  useDocTitle('결재함 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  // 머문 일 · 기한 넘김 · 오래된 순 정렬만 KST 결재 날짜(기관 집계와 같은 경계) — 권한 판정은 공용 오늘(TP4107-R05)
  const apprDay = useApprToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const hq = hasQueue(me, today);
  const cs = canStats(me, today);
  // 확인 요청 박스(T-P4-106) — 목록 권한이 있거나 나를 받는 사람으로 한 요청이 있을 때(목업 canARbox)
  const arQ = useArList();
  const ab = canArBox(me, today, arQ.data?.items);
  const url = readUrl(loc.search, hq, cs, ab);
  const statsOn = url.box === 'stats';
  const arOn = url.box === 'confirm';
  // 집계 · 확인 요청을 보는 동안 목록 자료는 ‘내 신청’을 받아 두기만 한다(그리지 않음). 확인 요청 탭은 결재 문서 상세를 열지 않는다
  const st: ApprUrl & { box: Box } = { ...url, box: url.box === 'stats' || url.box === 'confirm' ? 'mine' : url.box, sel: arOn ? null : url.sel };
  const [init] = useState(() => st);
  const set = useCallback(
    (patch: Partial<ApprUrl>, push = false) => {
      const next = writeUrl(loc.search, { ...readUrl(loc.search, hq, cs, ab), ...patch, isNew: false, dup: false }, hq);
      if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: !push });
    },
    [loc.pathname, loc.search, loc.hash, nav, hq, cs, ab],
  );
  // 처음 열 때 주소를 정리한다(doc= → sel=, new · dup 지움 — 띠는 처음 값으로 그린다)
  useEffect(() => {
    if (init.isNew || new URLSearchParams(loc.search).has('doc')) set({});
    // 한 번만(처음 연 주소)
  }, []);

  const lists: Partial<Record<Box, ReturnType<typeof useBoxList>>> = {};
  const queueQ = useBoxList('queue', hq);
  const mineQ = useBoxList('mine');
  const ccQ = useBoxList('cc');
  const allQ = useBoxList('all', st.box === 'all');
  lists.queue = queueQ;
  lists.mine = mineQ;
  lists.cc = ccQ;
  lists.all = allQ;
  const cur = lists[st.box]!;
  // 유형 · 단계 필터는 서버 질의로 받는다(TP2205-04). 상자 건수 · ‘N건 중’은 거르지 않은 상자 목록에서
  const hasF = !!(st.type || st.step);
  const curF = useBoxList(st.box, hasF, { type: st.type, step: st.step });
  const src = hasF ? curF : cur;
  const docQ = useDoc(st.sel);
  const doc = docQ.data;

  // 새 신청 띠 — 처음 연 문서의 상세로 한 번 정한다
  const [banner, setBanner] = useState<NewBanner>(null);
  // 방금 낸(또는 이미 낸) 내 신청 — 띠의 다음 단계(BH-approvals-162). 다른 문서를 골라도 띠와 함께 남는다
  const [newDoc, setNewDoc] = useState<ApprovalDetail | null>(null);
  const guide = usePageGuide('approvals.html');
  const bannerDone = useRef(!init.isNew || !init.sel);
  // 주소로 연 문서가 지금 상자에 없으면 그 문서가 속한 상자로(목업 boxFor 198줄) — 처음 한 번 · 막다른 곳 찾기
  const boxFix = useRef<string | null>(init.sel && !init.isNew && !statsOn ? init.sel : null);
  useEffect(() => {
    if (!bannerDone.current && docQ.isFetched && (doc !== undefined || docQ.isError)) {
      bannerDone.current = true;
      const b = newBanner({ id: init.sel!, dup: init.dup, doc: doc ?? null, meId: me.id });
      setBanner(b);
      if (b?.tone === 'ok' && doc) setNewDoc(doc);
      if (b?.box) set({ box: b.box });
      return;
    }
    if (boxFix.current && doc && doc.id === boxFix.current && cur.data) {
      boxFix.current = null;
      if (!cur.data.items.some((x) => x.id === doc.id)) set({ box: boxOf(doc) });
    }
  });
  const boxOf = (d: ApprovalDetail): Box => (d.myTurn && hq ? 'queue' : d.req === me.id ? 'mine' : d.cc.includes(me.id) ? 'cc' : 'all');

  // L-9: 대기함만 첫 문서를 자동으로 연다 — 처음 열 때 · 대기함 버튼을 누를 때
  // wait = 상자를 바꾸는 중(버튼 · 막다른 곳) — 주소가 그 상자로 바뀔 때까지 기다린다. 막다른 곳 버튼은 대기함이 아니어도 첫 문서를 연다(BH-approvals-043)
  const autoPick = useRef<{ box: Box; wait: boolean } | null>({ box: 'queue', wait: false });
  const rows = useMemo(() => sortDocs(filterDocs(src.data?.items ?? [], st), apprDay), [src.data, st.q, st.type, st.step, apprDay]); // 거르기 조건이 바뀔 때만 다시 센다
  useEffect(() => {
    const a = autoPick.current;
    if (!a || !src.data) return;
    if (st.box !== a.box) {
      if (!a.wait) autoPick.current = null;
      return;
    }
    if (st.sel) {
      // 이미 고른 문서가 있으면 열지 않는다 — 찾을 수 없는 문서(막다른 곳)에서 넘어오는 중이면 주소가 바뀔 때까지 기다린다
      if (!a.wait || rows.some((r) => r.id === st.sel)) autoPick.current = null;
      return;
    }
    autoPick.current = null;
    if (rows[0]) set({ sel: rows[0].id });
  });

  // 검색 칸은 입력을 바로 주소로(바꿔 끼움) — 글자는 화면 상태로 두고 150ms 뒤 거른다(L-2)
  const [text, setText] = useState(st.q);
  useEffect(() => setText(st.q), [st.q]);
  useEffect(() => {
    if (text === st.q) return;
    const t = setTimeout(() => set({ q: text }), 150);
    return () => clearTimeout(t);
  }, [text, st.q, set]);

  /* ---------- 항목 반려 표시 ---------- */
  const [mk, setMk] = useState<{ id: string; step: string; m: Marks; keep: Keeps }>({ id: '', step: '', m: {}, keep: {} });
  const [askResume, setAskResume] = useState<string | null>(null);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const focusSeq = useRef(0);
  const markKey = doc ? `${doc.id}:${doc.step}` : '';
  if (doc && (mk.id !== doc.id || mk.step !== doc.step)) {
    setMk({ id: doc.id, step: doc.step, m: {}, keep: {} });
    setAskResume(readStored(doc, me.id) ? markKey : null);
  } else if (doc && Object.keys(mk.m).some((k) => doc.items.find((it) => it.key === k)?.status === 'rejected')) {
    // 서버에서 반려가 확정된 항목의 초안은 뺀다(TP2205-02) — 남은 초안만 표시 · 보관
    const m = Object.fromEntries(Object.entries(mk.m).filter(([k]) => doc.items.find((it) => it.key === k)?.status !== 'rejected'));
    setMk({ ...mk, m });
    writeStored(doc, me.id, { m, keep: mk.keep });
  }
  const marks = doc && mk.id === doc.id ? mk.m : {};
  const keep = doc && mk.id === doc.id ? mk.keep : {};
  const stored = doc && askResume === markKey ? readStored(doc, me.id) : null;
  // 지금 표시 상태 — 저장할 때 바로 갱신한다(다시 그리기 전에 온 다음 확인 응답이 옛 표시로 덮지 않게, TPG6F05-03)
  const mkRef = useRef(mk);
  mkRef.current = mk;
  const setMarks = (m: Marks, k: Keeps, focus?: string) => {
    if (!doc) return;
    // 남은 표시에 답하지 않고 새로 표시하면 덮지 않고 합친다(BH-approvals-073)
    const base = stored ? { m: { ...stored.m, ...m }, keep: { ...stored.keep, ...k } } : { m, keep: k };
    setAskResume(null);
    mkRef.current = { id: doc.id, step: doc.step, m: base.m, keep: base.keep };
    setMk(mkRef.current);
    writeStored(doc, me.id, base);
    focusSeq.current += 1;
    setFocusKey(focus ? `${focus}|${focusSeq.current}` : null);
  };

  /* ---------- 처리 ---------- */
  // 창을 열 때 대상(문서 ID · 단계 · rev)을 고정한다 — 선택이 바뀌면 창을 닫는다(TP2205-03)
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [busy, setBusy] = useState(false);
  const dlgOn = !!doc && !!dlg && dlg.id === doc.id && dlg.step === doc.step;
  useEffect(() => {
    if (dlg && dlg.id !== st.sel) setDlg(null);
  }, [dlg, st.sel]);
  const headRef = useRef<HTMLHeadingElement>(null);
  const focusAfter = useRef<string | null>(null);
  useEffect(() => {
    if (focusAfter.current === null) return;
    const id = focusAfter.current;
    focusAfter.current = null;
    const row = id ? document.querySelector<HTMLElement>(`#rows tr[data-id="${CSS.escape(id)}"]`) : null;
    (row ?? headRef.current)?.focus();
  });
  const sessionNav = (r: { status: number; error: { code: string; message: string } }) => {
    const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search + loc.hash));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
  };
  const refetchDoc = async (id: string) => {
    try {
      return await qc.fetchQuery({ queryKey: apprKeys.doc(me.id, id), staleTime: 0, queryFn: async () => {
        const r = await api.call('approvalsGet', { path: { id } });
        if (r.ok) return r.data;
        if (r.status === 404) return null;
        throw new ApprError(r.status, r.error);
      } });
    } catch {
      return undefined;
    }
  };
  /** force = 결과가 불확실한 실패(통신 · 5xx) · 앞서 항목 반려가 확정된 뒤의 실패 — 상세를 다시 받아 확정된 반려와 남은 초안을 보인다(TP2205-02) */
  const onActFail = async (r: NonNullable<Parameters<typeof transitionFailure>[0]>, kind: ActKind, d: ApprovalDetail, self?: boolean, force = false) => {
    const pre = transitionFailure(r, { kind, self, doc: d, me, nowStep: d.step });
    if (pre.kind === 'session') return sessionNav(r);
    if (pre.kind === 'actor') return; // 행위자 거절 — 셸이 다시 확인 · 안내(TP3003-02)
    let text = pre.text;
    if (pre.refetch || force || r.status === 0 || r.status >= 500) {
      const fresh = await refetchDoc(d.id);
      void qc.invalidateQueries({ queryKey: ['approvals', 'list'] });
      const f = transitionFailure(r, { kind, self, doc: d, me, nowStep: fresh === undefined ? d.step : fresh?.step ?? null });
      if (f.kind === 'toast') text = f.text;
    }
    toast(text, 'danger');
  };
  /** 반려한 항목을 신청자 바구니로(브라우저 저장 — 같은 브라우저의 신청자 바구니. 다른 기기의 신청자는 사전 화면이 반려 문서에서 다시 담는다) */
  // 처리한 사람이 신청자 본인일 때만 — 다른 신청자의 바구니 키는 읽지도 쓰지도 않는다(TPG6F05-01 · D-072: 신청자 쪽 복원은 사전 화면 몫). 돌려보낸 행 수를 돌려준다
  // diff = 이 처리로 바구니에 새로 담기거나 합쳐져 바뀐 행(실행 취소가 정리할 것 — TP3006-01)
  const toBasket = (d: ApprovalDetail, keys: readonly string[] | null): { n: number; diff: BasketDiff } => {
    if (d.req !== me.id) return { n: 0, diff: [] };
    const rows = returnRows(d, keys);
    if (!rows.length) return { n: 0, diff: [] };
    let n = 0;
    let diff: BasketDiff = [];
    const out = updateBasketNow(me.id, (cur) => {
      const r = addRows(cur, rows);
      n = r.added + r.merged;
      diff = basketDiff(cur.items, r.basket.items);
      return r.basket;
    });
    // 저장 성공을 확인한 건수만 알린다 — 용량 초과로 쓰기가 실패하면(writeBasket이 삼킴) 저장된 바구니는 옛 것 그대로다(F-702 ①)
    return basketSaved(basketSnapshot(me.id), out) ? { n, diff } : { n: 0, diff: [] };
  };
  /**
   * 처리 [실행 취소](BH-approvals-131 · 132 — 목업 830 ~ 836줄). 판정(이후 다른 결재 · 그사이 바뀜 · 시간 · 반영됨 · 결정한 사람)은 서버가 한다 — 실패면 서버 문구 그대로.
   * 되돌리면 그 문서를 다시 연다(목업 go(?doc=did)). rev = 결정 응답의 rev(If-Match)
   */
  const undoing = useRef(false);
  /** 반려 표시 확인 조회 순번(보낸 · 캐시에 반영된) — F-708 REF-01 */
  const verifySeq = useRef(0);
  const verifyApplied = useRef(0);
  // returned = 그 결정으로 신청자(= 나) 바구니에 들어온 행 — 되돌리면 그대로인 행만 빼거나 합치기 전으로(그 뒤 고친 행은 남김, TP3006-01 · 목업 830 ~ 836 결정 전 상태)
  const undoDecision = async (id: string, rev: number, returned: BasketDiff = []) => {
    if (undoing.current) return;
    undoing.current = true;
    try {
      const r = await postUndo(api, id, rev);
      void qc.invalidateQueries({ queryKey: ['approvals', 'list'] });
      if (!r.ok) {
        const f = undoFailure(r);
        if (f.kind === 'session') return sessionNav(r);
        if (f.kind === 'actor') return;
        return toast(f.text, f.type);
      }
      if (returned.length) updateBasketNow(me.id, (cur) => ({ ...cur, items: undoReturned(cur.items, returned) }));
      qc.setQueryData(apprKeys.doc(me.id, id), r.data);
      autoPick.current = null;
      setRef.current({ sel: id });
      focusAfter.current = id;
    } finally {
      undoing.current = false;
    }
  };
  const dlgRef = useRef(dlg);
  dlgRef.current = dlg;
  const running = useRef(false);
  /** 반영본(새 버전 · ID가 들어간 편집용 엑셀) — 업로드 이력의 [반영본]과 같은 파일 */
  const downloadApplied = async (b: { id: string; no: string }) => {
    const r = await dictBatchPort(api).file(b.id, 'applied');
    if (!r.ok) {
      if (r.status === 401 || isPwChangeOnly(r.status, r.error)) return sessionNav(r);
      return toast(failureSentence('반영본을 내려받지 못했습니다', r.error), 'danger');
    }
    const name = `반영본_${b.no}.xlsx`;
    saveBlob(r.data, name);
    toast(`${name}. 새 버전·ID가 들어간 편집용 엑셀`, 'info');
  };
  const openLinked = (id: string) => void onFindRef.current(id);
  const run = async (kind: 'approve' | 'self' | 'reject' | 'withdraw', why: string, acked = false) => {
    if (!doc || busy || running.current || !dlg) return;
    const target = dlg;
    // 창을 연 문서 · 단계가 아니면 보내지 않는다(TP2205-03)
    if (doc.id !== target.id || doc.step !== target.step) return setDlg(null);
    const d = doc;
    const nm = Object.fromEntries(Object.entries(marks).filter(([k]) => d.items.find((it) => it.key === k)?.status !== 'rejected'));
    if ((kind === 'approve' || kind === 'self') && allRejected(d, nm)) {
      setDlg(null);
      return toast(ALL_REJ, 'danger');
    }
    // 모델 확정 — 진행 중 연결 용어 신청: 확정 단계면 막고, 그 앞 단계는 확인 표시가 있어야 한다(목업 886 ~ 891줄)
    const lv = liveLinked(d);
    if ((kind === 'approve' || kind === 'self') && lv.n) {
      if (confirmsModel(d, d.req === me.id)) {
        setDlg(null);
        return toast(linkBlockText(lv.ids), 'danger', lv.first ? [{ label: `${lv.first} 열기`, fn: () => openLinked(lv.first!) }] : undefined);
      }
      if (!acked) return toast(LINK_ACK_NEED, 'danger');
    }
    running.current = true;
    setBusy(true);
    let rev = target.rev;
    let back = 0;
    let returned = 0;
    let retDiff: BasketDiff = [];
    const keep = (x: { n: number; diff: BasketDiff }) => {
      returned += x.n;
      retDiff = joinDiff(retDiff, x.diff);
    };
    // 처리 id(opId — 004 수정 2 · TP3004-R1-02): 반려 표시와 승인을 한 번의 처리로 할 때 두 요청에 같은 새 UUID. 실행 취소가 이 처리의 반려 표시만 되돌린다
    const opId = (kind === 'approve' || kind === 'self') && Object.keys(nm).length ? newOpId() : undefined;
    const withOp = opId ? { opId } : {};
    try {
      // 다른 탭에서 로그인 사용자가 바뀌었으면(같은 세션 쿠키) 처리하지 않는다(BH-approvals-112 · 목업 staleRoleToast)
      const who = await api.call('authGetMe', {});
      // 기다리는 동안 창을 닫았거나(취소 · Esc) 다른 창이면 보내지 않는다(TPG6F05-02)
      if (dlgRef.current !== target) return;
      // 첫 처리 요청 직전 — 고른 문서와 그 문서의 지금 단계 · rev가 창을 열 때와 같아야 한다(그사이 다른 사람이 처리해 상세가 바뀌었으면 보내지 않는다, TPG6F05-R1-02)
      const now = qc.getQueryData<ApprovalDetail | null>(apprKeys.doc(me.id, target.id));
      if (selRef.current !== target.id) return setDlg(null);
      if (!now || now.step !== target.step || now.rev !== target.rev) {
        // 창을 연 뒤 문서가 바뀌었으면 안내 없이 닫지 않는다(F-708 REF-02)
        setDlg(null);
        return toast(docChangedText(target.id), 'danger');
      }
      if (!who.ok) {
        // 세션을 확인하지 못했으면(통신 · 401 · 5xx) 처리하지 않는다 — 401 · 비밀번호 변경은 로그인 흐름으로
        if (who.status === 401 || isPwChangeOnly(who.status, who.error)) return sessionNav(who);
        return toast('로그인 상태를 확인하지 못해 처리하지 않았습니다. 잠시 뒤 다시 시도하세요', 'danger');
      }
      // 같은 계정이어도 비밀번호 변경 전용 세션(임시 비밀번호)이면 처리하지 않고 로그인 쪽 변경 흐름으로(SessionGate와 같은 이동)
      if (who.data.pwChangeRequired) return void nav(withFrom('/login', safeReturnTo(loc.pathname + loc.search + loc.hash)), { replace: true });
      if (who.data.id !== me.id) {
        setDlg(null);
        return toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      }
      if ((kind === 'approve' || kind === 'self') && Object.keys(nm).length) {
        for (const g of groupMarks(nm)) {
          const r = await api.call('approvalsRejectItems', { path: { id: target.id }, body: { items: g.items, why: g.why, step: target.step as 'da', ...withOp }, headers: { 'If-Match': String(rev) } });
          if (!r.ok) {
            setDlg(null);
            return void (await onActFail(r, 'rejectItems', d, false, back > 0));
          }
          // 성공 응답마다 상세에 반영한다 — 다음 시도가 옛 rev · 옛 항목 상태를 쓰지 않게(TP2205-02)
          qc.setQueryData(apprKeys.doc(me.id, target.id), r.data);
          rev = r.data.rev;
          back += g.items.length;
          keep(toBasket(d, g.items));
        }
      }
      const step = isLive(d.step) ? d.step : undefined;
      const H = { 'If-Match': String(rev) };
      const r =
        kind === 'reject'
          ? await api.call('approvalsReject', { path: { id: d.id }, body: { why, ...(step ? { step } : {}) }, headers: H })
          : kind === 'withdraw'
            ? await api.call('approvalsWithdraw', { path: { id: d.id }, body: { why }, headers: H })
            : await api.call('approvalsApprove', { path: { id: d.id }, body: { ...(why ? { why } : {}), ...(step ? { step } : {}), ...withOp }, headers: H });
      setDlg(null);
      if (!r.ok) return void (await onActFail(r, kind === 'self' ? 'approve' : kind, d, kind === 'self', back > 0));
      dropStored(d, me.id);
      if (kind === 'reject') keep(toBasket(d, null));
      setMk({ id: r.data.id, step: r.data.step, m: {}, keep: {} });
      qc.setQueryData(apprKeys.doc(me.id, d.id), r.data);
      await qc.invalidateQueries({ queryKey: ['approvals', 'list'] });
      const result = resultText(kind, d, r.data, back, returned);
      const acts = resultActions(kind, d, r.data, st.box === 'queue' && kind !== 'withdraw').map((x) => ({ label: x.label, fn: () => void nav(x.to) }));
      // 엑셀 일괄 문서 반영 — [반영본 내려받기](목업 935줄 · BH-approvals-122). 묶음을 볼 수 없는 결재자에게는 주지 않는다(서버 404)
      const bt = (kind === 'approve' || kind === 'self') && r.data.step === 'done' && canSeeBatch(d, me, today) ? batchOf(d) : null;
      if (bt) acts.push({ label: '반영본 내려받기', fn: () => void downloadApplied(bt) });
      if (st.box === 'queue' && kind !== 'withdraw') {
        const fresh = qc.getQueryData<BoxList>(apprKeys.box(me.id, 'queue'));
        const L = sortDocs(filterDocs((fresh?.items ?? []).filter((x) => x.id !== d.id), st), apprDay);
        const left = (fresh?.items ?? []).filter((x) => x.id !== d.id).length;
        const next = L[0];
        const tail = next ? `다음 문서(${next.id})를 열었습니다` : left ? `필터에 맞는 대기 문서가 없습니다 · 남은 대기 ${left}건` : '대기함을 모두 처리했습니다';
        set({ sel: next ? next.id : null });
        focusAfter.current = next ? next.id : '';
        // 목업 953줄 — 멈춤(danger) 알림이면 대기함 꼬리를 붙여도 danger. [실행 취소]가 맨 앞(D-097: 최종 승인 반영은 빼고)
        const undo = canOfferUndo(kind, st.box, r.data) && !commonBusy(r.data) ? [{ label: '실행 취소', fn: () => void undoDecision(r.data.id, r.data.rev, retDiff) }] : [];
        toast(`${result.text.replace(/[.。]$/, '')} · ${tail}`, result.type === 'danger' ? 'danger' : 'info', [...undo, ...acts]);
      } else {
        focusAfter.current = d.id;
        toast(result.text, result.type, acts);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  /* ---------- 단축키(BH-approvals-035 ~ 038 · 157) ---------- */
  const rowsRef = useRef(rows);
  rowsRef.current = statsOn || arOn ? [] : rows;
  const selRef = useRef(st.sel);
  selRef.current = st.sel;
  const setRef = useRef(set);
  setRef.current = set;
  // 단축키 A — 승인 버튼이 없거나 흐린 상태면 이유를 알린다(목업 act() — 모든 항목 반려 897줄 · 연결 용어 신청 889줄 · 자기 승인 비허용)
  const onFindRef = useRef<(id: string) => Promise<boolean>>(async () => false);
  const aprBlocked = useRef<() => boolean>(() => false);
  aprBlocked.current = () => {
    if (!doc) return false;
    const canMk = doc.type === 'dict' && doc.actions.rejectItems && doc.items.length > 0;
    const r = footView(doc, me, today, canMk ? marks : {}, keep).right;
    if (r.kind === 'blocked') {
      const lv = liveLinked(doc);
      toast(linkBlockText(lv.ids), 'danger', lv.first ? [{ label: `${lv.first} 열기`, fn: () => openLinked(lv.first!) }] : undefined);
    } else if (r.kind === 'rejall') toast(ALL_REJ, 'danger');
    else if (r.kind === 'selfoff') toast(SELF_OFF_TIP, 'danger');
    else return false;
    return true;
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.overlay.open')) return;
      // L-9 · 목업 985줄: 한 글자 단축키를 끈 사용자에게는 J · K · A · R를 처리하지 않는다(TP2205-06)
      if (!singleKeysOn()) return;
      if (!(document.activeElement === document.body || t?.closest?.('#rows, #pn-doc, .main'))) return;
      const k = e.key.toLowerCase();
      const L = rowsRef.current;
      const i = L.findIndex((x) => x.id === selRef.current);
      if (k === 'j' || k === 'k') {
        const n = L[Math.max(0, Math.min(L.length - 1, (i < 0 ? -1 : i) + (k === 'j' ? 1 : -1)))];
        if (!n) return;
        e.preventDefault();
        // 다시 그리기 전에 온 다음 J · K도 새 선택에서 센다(F-717 — 빠른 연속 키가 옛 선택으로 계산하지 않게)
        selRef.current = n.id;
        setRef.current({ sel: n.id });
        focusAfter.current = n.id;
      } else if (k === 'a') {
        if (aprBlocked.current()) return e.preventDefault();
        const b = document.getElementById('btn-apr');
        if (b) {
          e.preventDefault();
          b.click();
        }
      } else if (k === 'r') {
        const b = document.querySelector<HTMLElement>('#pn-doc [data-open="mo-reject"]');
        if (b) {
          e.preventDefault();
          b.click();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- 필터 팝오버 ---------- */
  const [afOpen, setAfOpen] = useState(false);
  const afBtn = useRef<HTMLButtonElement>(null);
  const afPop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (afOpen) afPop.current?.querySelector('select')?.focus();
  }, [afOpen]);
  useEffect(() => {
    if (!afOpen) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!t.closest?.('#af-pop, #af-btn')) setAfOpen(false);
    };
    document.addEventListener('click', onDoc);
    return () => document.removeEventListener('click', onDoc);
  }, [afOpen]);
  const closeAf = () => {
    setAfOpen(false);
    afBtn.current?.focus();
  };

  const listQ = src;
  const live = useLiveCount(listQ.data && !statsOn && !arOn ?`${rows.length}건` : null);
  const redirect = listQ.error ? authRedirect(listQ.error.status, listQ.error.error, safeReturnTo(loc.pathname + loc.search + loc.hash)) : null;
  if (redirect && listQ.error?.status === 401) return <Navigate to={redirect.to} replace state={redirect.state} />;

  // 전체 건수 = 거르지 않은 상자 목록. 서버 필터(유형 · 단계) 중에는 그 조회가 따로 늦거나 실패할 수 있다 — 일치 건수로 메우지 않는다(TP2205-R1-02)
  // 재조회 실패는 캐시된 옛 건수보다 앞선다 — 옛 건수를 남기지 않고 실패 + [다시 시도](L-5 · L-6, TP2205-R2-02). 다시 시도 중에는 ‘불러오는 중’
  const tot: number | 'loading' | 'fail' = cur.error ? (cur.isFetching ? 'loading' : 'fail') : cur.data ? cur.data.items.length : 'loading';
  const filtered = !!(st.q.trim() || st.type || st.step);
  const nF = (st.type ? 1 : 0) + (st.step ? 1 : 0);
  const queueTotal = queueQ.data ? queueQ.data.items.length : null;
  const empty = emptyView(st.box, queueTotal, filtered, queueQ.data?.handledAny === true);
  const clearAll = () => {
    setText('');
    set({ q: '', type: '', step: '' });
  };
  const pickBox = (b: BoxView) => {
    autoPick.current = b === 'queue' ? { box: b, wait: true } : null;
    set({ box: b, sel: null }, true);
  };
  const choose = (id: string) => set({ sel: id });
  const onRowKey = (e: RKeyboardEvent<HTMLTableRowElement>, id: string) => {
    const tr = e.currentTarget;
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      choose(id);
      focusAfter.current = id;
    } else if (e.key === 'ArrowDown' && tr.nextElementSibling) {
      e.preventDefault();
      (tr.nextElementSibling as HTMLElement).focus();
    } else if (e.key === 'ArrowUp' && tr.previousElementSibling) {
      e.preventDefault();
      (tr.previousElementSibling as HTMLElement).focus();
    }
  };
  const onFind = async (id: string, push = false): Promise<boolean> => {
    const d = await refetchDoc(id);
    if (!d) return false;
    set({ sel: d.id, box: boxOf(d) }, push);
    focusAfter.current = '';
    return true;
  };
  onFindRef.current = onFind;
  const lvNow = doc ? liveLinked(doc) : null;
  const ackText = doc && lvNow?.n && !confirmsModel(doc, doc.req === me.id) ? linkAckText(lvNow.n, lvNow.ids) : undefined;
  const dictw = !!doc && ((doc.type === 'dict' && doc.items.length > 0) || doc.type === 'model');
  const nmCount = doc ? Object.keys(marks).filter((k) => doc.items.find((it) => it.key === k)?.status !== 'rejected').length : 0;

  return (
    <>
      <div className="page-header">
        <h1>결재함</h1>
        <div className="seg u-ml-24" id="boxes" role="group" aria-label="결재함">
          {boxesFor(hq).map((b) => (
            <button key={b} type="button" aria-pressed={url.box === b} className={url.box === b ? 'on' : ''} data-box={b} onClick={() => pickBox(b)}>
              {BOX_LABEL[b]} <span className="n">{lists[b]?.data ? lists[b]!.data!.items.length : ''}</span>
            </button>
          ))}
          {ab && (
            <button type="button" aria-pressed={arOn} className={arOn ? 'on' : ''} data-box="confirm" onClick={() => pickBox('confirm')}>
              확인 요청 <span className="num">{arBoxCount(arQ.data?.items, arQ.data?.waitMine)}</span>
            </button>
          )}
          {cs && (
            <button type="button" aria-pressed={statsOn} className={statsOn ? 'on' : ''} data-box="stats" onClick={() => pickBox('stats')}>
              <Icon name="table" size={12} /> 집계
            </button>
          )}
        </div>
        {guide?.button}
      </div>
      {guide?.panel}
      <PropsNote />
      <div className="page-body">
        <div className="main">
          {banner && (
            <div className="pad u-pb-0" id="new-banner">
              <div className={`banner${banner.tone === 'danger' ? ' danger' : ''}`}>
                <Icon name={banner.tone === 'ok' ? 'check' : banner.tone === 'danger' ? 'err' : 'info'} />
                <div className="grow">
                  {banner.text}
                  {newDoc && <NextStep d={newDoc} />}
                </div>
              </div>
            </div>
          )}
          {statsOn ? (
            <StatsBox onDoc={(id) => void onFind(id, true)} />
          ) : arOn ? (
            <ConfirmBox q={arQ} ar={url.ar} onPick={(id) => set({ ar: id })} />
          ) : (
          <>
          <div className="toolbar" id="tb">
            <div className="search" style={{ flexBasis: 280 }}>
              <Icon name="search" size={14} />
              <input
                className="input"
                id="f-q"
                placeholder="신청번호 · 제목 · 요청자 찾기"
                aria-label="신청번호, 제목, 요청자 찾기"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && text) {
                    e.stopPropagation();
                    setText('');
                    set({ q: '' });
                  }
                }}
              />
            </div>
            <span className="u-rel">
              <button className="btn" id="af-btn" ref={afBtn} type="button" aria-haspopup="dialog" aria-expanded={afOpen} aria-controls="af-pop" onClick={() => setAfOpen((o) => !o)}>
                <Icon name="filter" />
                필터
                {nF > 0 && (
                  <span className="fcount" id="af-n">
                    {nF}
                  </span>
                )}
              </button>
              <div
                className={`menu fpop${afOpen ? ' open' : ''}`}
                id="af-pop"
                ref={afPop}
                role="dialog"
                aria-label="결재함 필터"
                hidden={!afOpen}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation();
                    closeAf();
                  }
                }}
              >
                <div className="frow">
                  <label className="fl" htmlFor="f-type">
                    문서 유형
                  </label>
                  <select className="input" id="f-type" value={st.type} onChange={(e) => set({ type: e.target.value as ApprUrl['type'] })}>
                    {TYPE_OPTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="f-step">
                    단계
                  </label>
                  <select className="input" id="f-step" value={st.step} onChange={(e) => set({ step: e.target.value as ApprUrl['step'] })}>
                    {STEP_OPTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ffoot">
                  <button type="button" className="btn ghost sm" id="af-reset" onClick={() => set({ type: '', step: '' })}>
                    필터 초기화
                  </button>
                  <span className="grow" />
                  <button type="button" className="btn sm" id="af-done" onClick={closeAf}>
                    닫기
                  </button>
                </div>
              </div>
            </span>
            <span className="grow" />
            {st.box === 'all' && (
              <span className="caption muted" id="boxhint">
                {BOX_HINT_ALL}
              </span>
            )}
          </div>
          <div className="listhead" id="alh">
            {listQ.data && (
              <>
                <b className="u-fg">{countLine(tot, rows.length, filtered)}</b>
                {filtered && tot === 'fail' && (
                  <>
                    {' '}
                    <button className="btn sm ghost" type="button" onClick={() => void cur.refetch()}>
                      다시 시도
                    </button>
                  </>
                )}{' '}
                · 내 차례 우선 · 오래 머문 순
                {filtered && (
                  <span className="fchips">
                    {st.q.trim() && (
                      <button type="button" className="fchip" aria-label={`검색: ${st.q.trim()} 필터 지우기`} onClick={() => (setText(''), set({ q: '' }))}>
                        검색: {st.q.trim()}
                        <Icon name="x" size={12} />
                      </button>
                    )}
                    {st.type && (
                      <button type="button" className="fchip" aria-label={`유형: ${TYPE_NAME[st.type]} 필터 지우기`} onClick={() => set({ type: '' })}>
                        유형: {TYPE_NAME[st.type]}
                        <Icon name="x" size={12} />
                      </button>
                    )}
                    {st.step && (
                      <button type="button" className="fchip" aria-label={`단계: ${STEP_NAME[st.step]} 필터 지우기`} onClick={() => set({ step: '' })}>
                        단계: {STEP_NAME[st.step]}
                        <Icon name="x" size={12} />
                      </button>
                    )}
                    <button type="button" className="btn ghost sm" onClick={clearAll}>
                      모두 지우기
                    </button>
                  </span>
                )}
              </>
            )}
          </div>
          <span className="sr-only" role="status" aria-live="polite">
            {live}
          </span>
          <div className="scroll" style={{ padding: '16px 20px' }} id="listwrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>신청번호</th>
                  <th>유형</th>
                  <th>제목</th>
                  <th>요청자</th>
                  <th>현재 단계</th>
                  <th className="r">머문 일</th>
                  <th className="r">건수</th>
                  <th>신청일</th>
                </tr>
              </thead>
              <tbody id="rows" aria-busy={listQ.isFetching || undefined}>
                {listQ.error ? (
                  <tr className="er fail">
                    <td colSpan={COLS} className="caption muted u-tc u-p-24">
                      <span className="et">{failText(listQ.error).split('. ')[0]}</span>
                      {failText(listQ.error).split('. ').slice(1).join('. ')}{' '}
                      <button className="btn sm ghost" type="button" onClick={() => void listQ.refetch()}>
                        다시 시도
                      </button>
                    </td>
                  </tr>
                ) : !listQ.data ? null : rows.length ? (
                  rows.map((d) => <Row key={d.id} d={d} sel={st.sel === d.id} meId={me.id} today={apprDay} onPick={() => choose(d.id)} onKey={(e) => onRowKey(e, d.id)} />)
                ) : (
                  <tr className={`er ${empty.kind}`}>
                    <td colSpan={COLS} style={{ padding: '16px 12px' }} className="caption muted">
                      <span className="et">{empty.head}</span>
                      {empty.rest}
                      {empty.mine && <Link to="/approvals?box=mine">내 신청 보기</Link>}{' '}
                      {empty.clear && (
                        <button type="button" className="btn sm ghost" onClick={clearAll}>
                          모두 지우기
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
          )}
        </div>
        <aside className={`rpanel${st.sel ? ' open' : ''}${dictw ? ' dictw' : ''}`} id="pn-doc" aria-label="결재 문서">
          {st.sel && (
            <DocPanel
              id={st.sel}
              doc={docQ.isError ? undefined : doc}
              loading={docQ.isFetching}
              failText={docQ.error ? failText(docQ.error) : null}
              onRetry={() => void docQ.refetch()}
              me={me}
              today={today}
              apprDay={apprDay}
              hq={hq}
              marks={marks}
              keep={keep}
              resume={stored}
              setMarks={setMarks}
              onResume={() => {
                if (!doc || !stored) return;
                setAskResume(null);
                setMk({ id: doc.id, step: doc.step, m: stored.m, keep: stored.keep });
                toast(`반려 표시 ${Object.keys(stored.m).length}건을 이어서 처리합니다`, 'info');
              }}
              onClearStored={() => {
                if (!doc) return;
                dropStored(doc, me.id);
                setAskResume(null);
                toast('남아 있던 반려 표시를 지웠습니다', 'info');
              }}
              focusKey={focusKey}
              onClose={() => set({ sel: null })}
              onFind={onFind}
              onBox={(b) => {
                autoPick.current = { box: b, wait: true };
                set({ box: b, sel: null }, true);
              }}
              onAct={(a) => doc && setDlg({ ...a, id: doc.id, step: doc.step, rev: doc.rev })}
              getMarks={() => ({ m: mkRef.current.m, keep: mkRef.current.keep })}
              verifyMark={async (key) => {
                if (!doc) return 'stale';
                const { id, step } = doc;
                const seq = ++verifySeq.current;
                const r = await api.call('approvalsGet', { path: { id } });
                // 그사이 다른 문서를 열었으면 옛 응답은 버린다
                if (selRef.current !== id) return 'stale';
                if (!r.ok) {
                  if (r.status !== 404) return 'fail';
                  qc.setQueryData(apprKeys.doc(me.id, id), null);
                  return 'no';
                }
                // 늦게 온 옛 응답(rev가 지금 가진 상세보다 낮음)은 버린다 — 상세도 덮지 않고, 표시 판정도 지금 가진 최신 상세로 한다(TPG6F05-R1-03)
                const have = qc.getQueryData<ApprovalDetail | null>(apprKeys.doc(me.id, id));
                // 같은 rev라도 나중에 보낸 확인 조회가 이미 반영됐으면 앞선 조회의 늦은 응답은 버린다(F-708 REF-01 — 요청 순번)
                const take = takeVerified(have, r.data, seq, verifyApplied.current);
                const latest = take || !have ? r.data : have;
                if (take) {
                  verifyApplied.current = seq;
                  qc.setQueryData(apprKeys.doc(me.id, id), r.data);
                }
                const it = latest.items.find((x) => x.key === key);
                return latest.step === step && latest.actions.rejectItems && it?.status === 'pending' ? 'ok' : 'no';
              }}
              headRef={headRef}
            />
          )}
        </aside>
      </div>
      {doc && dlgOn && dlg?.kind === 'approve' && <ApproveDialog docId={doc.id} title={batchOf(doc) ? doc.title + " · " + (doc.n ?? 0) + "건" : doc.title} summary={approveSummary(doc, nmCount)} ack={ackText} busy={busy} onOk={(w, ok) => void run('approve', w, ok)} onClose={() => setDlg(null)} />}
      {doc && dlgOn && dlg?.kind === 'self' && <SelfDialog stepText={selfStepText(doc, marks)} ack={ackText} busy={busy} onOk={(w, ok) => void run('self', w, ok)} onClose={() => setDlg(null)} />}
      {doc && dlgOn && dlg?.kind === 'reject' && <RejectDialog docId={doc.id} prefill={dlg.prefill} busy={busy} onOk={(w) => void run('reject', w)} onClose={() => setDlg(null)} />}
      {doc && dlgOn && dlg?.kind === 'withdraw' && <WithdrawDialog docId={doc.id} busy={busy} onOk={(w) => void run('withdraw', w)} onClose={() => setDlg(null)} />}
    </>
  );
}

/** 바구니 쓰기가 실제로 저장됐나 — 저장된 바구니의 시각 · 행 수가 쓴 값과 같아야 한다(F-702 ①) */
export const basketSaved = (saved: { at: string; items: readonly unknown[] }, wrote: { at: string; items: readonly unknown[] }) => saved.at === wrote.at && saved.items.length === wrote.items.length;

const ALL_REJ = '모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요';

/** 신청자 바구니로 돌려보낼 행 — keys = 항목 반려한 key, null = 문서 반려(전부). 사전 문서만(목업 returnRejected 849줄) */
export function returnRows(d: Pick<ApprovalDetail, 'id' | 'type' | 'items'>, keys: readonly string[] | null): BasketRow[] {
  // 공통표준 신청의 항목은 바구니(기관 신청)로 다시 올릴 수 없다(T-P3-604)
  if (d.type !== 'dict' || commonOf(d)) return [];
  return redoRows(keys ? d.items.filter((it) => keys.includes(it.key)) : d.items, '', d.id);
}

/** 한 처리로 바구니가 바뀐 행 — before null = 새로 담김, 아니면 합쳐지기 전 행(TP3006-01) */
export type BasketDiff = Array<{ key: string; before: BasketRow | null; after: BasketRow }>;
/** 바구니 쓰기 전 · 뒤 행 → 새로 담기거나 내용이 바뀐 행 */
export function basketDiff(before: readonly BasketRow[], after: readonly BasketRow[]): BasketDiff {
  const out: BasketDiff = [];
  for (const row of after) {
    const prev = before.find((x) => x.key === row.key) ?? null;
    if (!prev || rowText(prev) !== rowText(row)) out.push({ key: row.key, before: prev, after: row });
  }
  return out;
}
/** 같은 처리의 바구니 쓰기 두 번 합치기 — 같은 행이면 처음 before와 나중 after */
export function joinDiff(a: BasketDiff, b: BasketDiff): BasketDiff {
  const out = [...a];
  for (const x of b) {
    const i = out.findIndex((y) => y.key === x.key);
    if (i < 0) out.push(x);
    else out[i] = { key: x.key, before: out[i]!.before, after: x.after };
  }
  return out;
}
/** 실행 취소 — 그 처리가 담은 그대로인 행은 빼고, 합쳐진 행은 합치기 전으로. 그 뒤 사용자가 고친 행 · 다른 행은 그대로 */
export function undoReturned(cur: readonly BasketRow[], diff: BasketDiff): BasketRow[] {
  const out: BasketRow[] = [];
  for (const row of cur) {
    const rec = diff.find((x) => x.key === row.key);
    if (!rec || rowText(row) !== rowText(rec.after)) out.push(row);
    else if (rec.before) out.push(rec.before);
  }
  return out;
}

/** 결과 알림의 단추(목업 922 · 947줄) — 누르면 그 주소로 */
export function resultActions(kind: 'approve' | 'self' | 'reject' | 'withdraw', before: ApprovalDetail, after: ApprovalDetail, queue = false): Array<{ label: string; to: string }> {
  const q = `area=${encodeURIComponent(before.area ?? '')}`;
  if (kind === 'withdraw') return before.type === 'model' ? [{ label: '모델 열기', to: `/model?${q}` }] : [{ label: '보완해서 다시 신청', to: dictRedoHref(before) }];
  if ((kind === 'approve' || kind === 'self') && before.type === 'model' && after.step === 'done') {
    const s = `${q}&snap=${encodeURIComponent(before.id)}`;
    // 대기함에서 처리한 알림에는 [이 확정본으로 DDL]만 남긴다(목업 950 ~ 956줄)
    const ddl = { label: '이 확정본으로 DDL', to: `/ddl?${s}` };
    return queue ? [ddl] : [{ label: '확정본 보기', to: `/model?${s}` }, ddl];
  }
  return [];
}

/** 처리 결과 알림(목업 act() 906 ~ 948줄) — 알린 사람 수는 상세 응답 stepApprovers. 바구니로 돌려보낸 수 = 반려한 항목 수, ‘진행 중’을 푼 수 = 기존 사전 항목(대상 ID가 있는 항목) 수 */
export function resultText(kind: 'approve' | 'self' | 'reject' | 'withdraw', before: ApprovalDetail, after: ApprovalDetail, back: number, returned = 0): { text: string; type: 'success' | 'info' | 'danger' } {
  if (commonBusy(after)) return { text: '승인했습니다. 공통표준 반영을 시작했습니다 — 반영하는 동안은 이 문서를 처리할 수 없습니다', type: 'info' };
  const dict = before.type === 'dict';
  const rel = dict ? before.items.filter((it) => it.itemId && it.status !== 'rejected').length : 0;
  const relTxt = rel ? ` · 사전 항목 ${rel}건의 ‘진행 중’을 풀었습니다` : '';
  if (kind === 'reject') return { text: `반려했습니다. 신청자에게 의견과 함께 알렸습니다${returned ? ` · 항목 ${returned}건을 신청자 바구니로 돌려보냄` : ''}${relTxt}`, type: 'info' };
  if (kind === 'withdraw') return { text: before.type === 'model' ? '회수했습니다. 업무 영역 잠금이 풀려 다시 편집할 수 있습니다' : `회수했습니다${relTxt}`, type: 'info' };
  const was = isLive(before.step) ? STEP_ROLE[before.step] : '';
  const backTxt = back ? ` · 항목 ${back}건 반려${returned ? `(${kind === 'self' ? '내' : '신청자'} 바구니로 ${returned}건 돌려보냄)` : ''}` : '';
  // 알린 사람 수 = 상세 응답 stepApprovers(지금 단계를 처리할 수 있는 사람 수 — 목업 approversFor(d, d.step).length). 0이면 멈춤 문구, 모르면(null) 인원 없이
  const n = after.stepApprovers;
  const who = (role: string) => (n ? `${role} ${n}명` : role);
  if (after.step === 'final') {
    if (n === 0) return { text: `${was} 승인. 이 시스템을 맡은 최종 승인자가 없어 결재가 멈춰 있습니다 — Admin에게 담당 지정을 요청하세요`, type: 'danger' };
    return { text: `${was} 승인. ${who('최종 승인 담당자')}에게 알렸습니다${backTxt}`, type: 'info' };
  }
  if (after.step === 'biz') {
    // 할당자 0명 — stepApprovers 0, 또는 서버가 남긴 ‘할당 필요’ 이력(biz_unassigned — 목업 912줄)
    if (n === 0 || after.history.some((h) => h.act === 'biz_unassigned')) return { text: `${was} 승인. 이 업무 영역에 할당된 업무 담당자가 없어 결재가 멈춰 있습니다 — Admin에게 할당을 요청하세요`, type: 'danger' };
    return { text: `${was} 승인. ${who('업무 담당자')}에게 알렸습니다${backTxt}`, type: 'info' };
  }
  if (before.type === 'model') {
    // BH-approvals-119 — 확정본 버전은 계약에 없는 칸(ver — D-042 ②), 있으면 쓴다
    const v = after.ver;
    return { text: `${before.step === 'final' || !was ? '최종 승인' : `${was} 승인으로 완료`}. 확정본${v ? `(v${v})` : ''}이 만들어졌습니다. 모델 화면에서 다음 작업 버전을 시작할 수 있습니다`, type: 'success' };
  }
  const applied = after.items.filter((it) => it.status === 'applied').length;
  return { text: `최종 승인. 사전에 ${applied}건 반영${backTxt} · 항목 버전이 올라갔습니다(제정차수는 DA 공표 때만)`, type: 'success' };
}

function Row({ d, sel, meId, today, onPick, onKey }: { d: ApprovalSummary; sel: boolean; meId: string; today: string; onPick: () => void; onKey: (e: RKeyboardEvent<HTMLTableRowElement>) => void }) {
  const age = docAge(d, today);
  const ended = d.step === 'done' || d.step === 'withdrawn' || d.step === 'rejected';
  return (
    <tr aria-selected={sel} className={`click${sel ? ' sel' : ''}${ended ? ' dim' : ''}`} data-id={d.id} tabIndex={0} onClick={onPick} onKeyDown={onKey}>
      <td className="mono">{d.id}</td>
      <td className="muted">{TYPE_NAME[d.type]}</td>
      <td>{d.title}</td>
      <td>
        {nameOfReq(d)}
        {d.req === meId && <span className="muted"> (나)</span>}
      </td>
      <td className="u-nowrap">
        <StepCell d={d} />
      </td>
      <td className="num">
        {age === null ? (
          <span className="faint">—</span>
        ) : docLate(d, today) ? (
          <span className="u-danger">
            <Icon name="err" size={12} /> {age}일<span className="sr-only"> 기한 넘김</span>
          </span>
        ) : (
          `${age}일`
        )}
      </td>
      {d.n === undefined ? <td className="num faint">—</td> : <td className="num">{d.n}</td>}
      {/* 신청일 — 목업 272줄 `<td class="num muted">${d.date}</td>`(MM/DD HH:mm) */}
      <td className="num muted">{fmtAt(d.createdAt)}</td>
    </tr>
  );
}
