/**
 * 결재함(SC-20) — 목업 docs/ux/mockups/approvals.html. 메뉴 · 경로는 세션만(perm 없음) — 실제 범위는 서버 열람 판정.
 * - 상자: 대기함(결재 역할) · 내 신청 · 참조함, box=all은 버튼 없이 안내 문구. 건수 = 서버가 그 상자로 준 문서 수(볼 수 있는 것만)
 * - 주소가 상태의 기준(L-3): box · q · type · step · sel. 상자 바꾸기는 기록에 쌓고(push) 나머지는 바꿔 끼운다(replace) — 뒤로 · 앞으로가 그대로 되돌린다
 * - 새 신청 띠(?new=1&doc= — 204가 신청 뒤 보냄), 행 → 상세(PN-21 · DocPanel), 단축키 J · K · A · R
 * - 처리: 승인(MO-24) · 자기 승인(MO-22) · 반려(MO-23) · 항목별 반려(승인 때 approvalsRejectItems 먼저) · 회수(MO-25). 모두 If-Match = 상세 rev.
 *   실패는 transitionFailure — 409 · 404 · 403이면 상세를 다시 받아 지금 단계로 알린다. 대기함에서 처리하면 다음 문서를 연다(BH-approvals-131)
 * 만들지 않음: 집계(P3) · 확인 요청(P4) · 위임(P4) · 의견(계약 없음) · 실행 취소(계약 없음) · 모델 확정 문서 화면(601 · 603).
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as RKeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { ApprovalDetail, ApprovalSummary } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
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
  countLine,
  docAge,
  docLate,
  emptyView,
  filterDocs,
  fmtDate,
  groupMarks,
  hasQueue,
  isLive,
  nameOfReq,
  newBanner,
  readUrl,
  sortDocs,
  stepTag,
  transitionFailure,
  writeUrl,
  type ActKind,
  type ApprUrl,
  type Box,
  type Keeps,
  type Marks,
  type NewBanner,
} from './apprRules';
import { ApproveDialog, RejectDialog, SelfDialog, WithdrawDialog } from './ApprDialogs';
import { DocPanel, dropStored, readStored, selfStepText, writeStored, type PanelAct } from './DocPanel';
import { ApprError, apprKeys, useBoxList, useDoc, type BoxList } from './useAppr';

const COLS = 8;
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

const failText = (e: unknown) => failureSentence('불러오지 못했습니다', e instanceof ApprError && e.status < 500 ? e.error : undefined);

export function ApprovalsPage() {
  useDocTitle('결재함 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const hq = hasQueue(me, today);
  const st = readUrl(loc.search, hq);
  const [init] = useState(() => st);
  const set = useCallback(
    (patch: Partial<ApprUrl>, push = false) => {
      const next = writeUrl(loc.search, { ...readUrl(loc.search, hq), ...patch, isNew: false, dup: false }, hq);
      if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: !push });
    },
    [loc.pathname, loc.search, loc.hash, nav, hq],
  );
  // 처음 열 때 주소를 정리한다(doc= → sel=, new · dup 지움 — 띠는 처음 값으로 그린다)
  useEffect(() => {
    if (init.isNew || new URLSearchParams(loc.search).has('doc')) set({});
    // 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const docQ = useDoc(st.sel);
  const doc = docQ.data;

  // 새 신청 띠 — 처음 연 문서의 상세로 한 번 정한다
  const [banner, setBanner] = useState<NewBanner>(null);
  const bannerDone = useRef(!init.isNew || !init.sel);
  // 주소로 연 문서가 지금 상자에 없으면 그 문서가 속한 상자로(목업 boxFor 198줄) — 처음 한 번 · 막다른 곳 찾기
  const boxFix = useRef<string | null>(init.sel && !init.isNew ? init.sel : null);
  useEffect(() => {
    if (!bannerDone.current && docQ.isFetched && (doc !== undefined || docQ.isError)) {
      bannerDone.current = true;
      const b = newBanner({ id: init.sel!, dup: init.dup, doc: doc ?? null, meId: me.id });
      setBanner(b);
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
  const autoPick = useRef(true);
  const rows = useMemo(() => sortDocs(filterDocs(cur.data?.items ?? [], st), today), [cur.data, st.q, st.type, st.step, today]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoPick.current || !cur.data) return;
    autoPick.current = false;
    if (st.box === 'queue' && !st.sel && rows[0]) set({ sel: rows[0].id });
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
    setAskResume(readStored(doc) ? markKey : null);
  }
  const marks = doc && mk.id === doc.id ? mk.m : {};
  const keep = doc && mk.id === doc.id ? mk.keep : {};
  const stored = doc && askResume === markKey ? readStored(doc) : null;
  const setMarks = (m: Marks, k: Keeps, focus?: string) => {
    if (!doc) return;
    // 남은 표시에 답하지 않고 새로 표시하면 덮지 않고 합친다(BH-approvals-073)
    const base = stored ? { m: { ...stored.m, ...m }, keep: { ...stored.keep, ...k } } : { m, keep: k };
    setAskResume(null);
    setMk({ id: doc.id, step: doc.step, m: base.m, keep: base.keep });
    writeStored(doc, base);
    focusSeq.current += 1;
    setFocusKey(focus ? `${focus}|${focusSeq.current}` : null);
  };

  /* ---------- 처리 ---------- */
  const [dlg, setDlg] = useState<PanelAct | null>(null);
  const [busy, setBusy] = useState(false);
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
  const onActFail = async (r: Parameters<typeof transitionFailure>[0], kind: ActKind, d: ApprovalDetail, self?: boolean) => {
    const pre = transitionFailure(r, { kind, self, doc: d, me, nowStep: d.step });
    if (pre.kind === 'session') return sessionNav(r!);
    let text = pre.text;
    if (pre.refetch) {
      const fresh = await refetchDoc(d.id);
      void qc.invalidateQueries({ queryKey: ['approvals', 'list'] });
      const f = transitionFailure(r, { kind, self, doc: d, me, nowStep: fresh === undefined ? d.step : fresh?.step ?? null });
      if (f.kind === 'toast') text = f.text;
    }
    toast(text, 'danger');
  };
  const run = async (kind: 'approve' | 'self' | 'reject' | 'withdraw', why: string) => {
    if (!doc || busy) return;
    const d = doc;
    const nm = Object.fromEntries(Object.entries(marks).filter(([k]) => d.items.find((it) => it.key === k)?.status !== 'rejected'));
    if ((kind === 'approve' || kind === 'self') && allRejected(d, nm)) {
      setDlg(null);
      return toast('모든 항목이 반려돼 승인할 수 없습니다. 문서 반려로 처리하세요', 'danger');
    }
    setBusy(true);
    let rev = d.rev;
    let back = 0;
    try {
      if ((kind === 'approve' || kind === 'self') && Object.keys(nm).length) {
        for (const g of groupMarks(nm)) {
          const r = await api.call('approvalsRejectItems', { path: { id: d.id }, body: { items: g.items, why: g.why, step: d.step as 'da' }, headers: { 'If-Match': String(rev) } });
          if (!r.ok) {
            setDlg(null);
            return void (await onActFail(r, 'rejectItems', d));
          }
          rev = r.data.rev;
          back += g.items.length;
        }
      }
      const step = isLive(d.step) ? d.step : undefined;
      const H = { 'If-Match': String(rev) };
      const r =
        kind === 'reject'
          ? await api.call('approvalsReject', { path: { id: d.id }, body: { why, ...(step ? { step } : {}) }, headers: H })
          : kind === 'withdraw'
            ? await api.call('approvalsWithdraw', { path: { id: d.id }, body: { why }, headers: H })
            : await api.call('approvalsApprove', { path: { id: d.id }, body: { ...(why ? { why } : {}), ...(step ? { step } : {}) }, headers: H });
      setDlg(null);
      if (!r.ok) return void (await onActFail(r, kind === 'self' ? 'approve' : kind, d, kind === 'self'));
      dropStored(d);
      setMk({ id: r.data.id, step: r.data.step, m: {}, keep: {} });
      qc.setQueryData(apprKeys.doc(me.id, d.id), r.data);
      await qc.invalidateQueries({ queryKey: ['approvals', 'list'] });
      const result = resultText(kind, d, r.data, back);
      if (st.box === 'queue' && kind !== 'withdraw') {
        const fresh = qc.getQueryData<BoxList>(apprKeys.box(me.id, 'queue'));
        const L = sortDocs(filterDocs((fresh?.items ?? []).filter((x) => x.id !== d.id), st), today);
        const left = (fresh?.items ?? []).filter((x) => x.id !== d.id).length;
        const next = L[0];
        const tail = next ? `다음 문서(${next.id})를 열었습니다` : left ? `필터에 맞는 대기 문서가 없습니다 · 남은 대기 ${left}건` : '대기함을 모두 처리했습니다';
        set({ sel: next ? next.id : null });
        focusAfter.current = next ? next.id : '';
        toast(`${result.text.replace(/[.。]$/, '')} · ${tail}`, 'info');
      } else {
        focusAfter.current = d.id;
        toast(result.text, result.type);
      }
    } finally {
      setBusy(false);
    }
  };

  /* ---------- 단축키(BH-approvals-035 ~ 038 · 157) ---------- */
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const selRef = useRef(st.sel);
  selRef.current = st.sel;
  const setRef = useRef(set);
  setRef.current = set;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('.overlay.open')) return;
      if (!(document.activeElement === document.body || t?.closest?.('#rows, #pn-doc, .main'))) return;
      const k = e.key.toLowerCase();
      const L = rowsRef.current;
      const i = L.findIndex((x) => x.id === selRef.current);
      if (k === 'j' || k === 'k') {
        const n = L[Math.max(0, Math.min(L.length - 1, (i < 0 ? -1 : i) + (k === 'j' ? 1 : -1)))];
        if (!n) return;
        e.preventDefault();
        setRef.current({ sel: n.id });
        focusAfter.current = n.id;
      } else if (k === 'a') {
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

  const listQ = cur;
  const live = useLiveCount(listQ.data ? `${rows.length}건` : null);
  const redirect = listQ.error ? authRedirect(listQ.error.status, listQ.error.error, safeReturnTo(loc.pathname + loc.search + loc.hash)) : null;
  if (redirect && listQ.error?.status === 401) return <Navigate to={redirect.to} replace state={redirect.state} />;

  const tot = listQ.data?.items.length ?? 0;
  const filtered = !!(st.q.trim() || st.type || st.step);
  const nF = (st.type ? 1 : 0) + (st.step ? 1 : 0);
  const queueTotal = queueQ.data?.items.length ?? 0;
  const empty = emptyView(st.box, queueTotal, filtered);
  const clearAll = () => {
    setText('');
    set({ q: '', type: '', step: '' });
  };
  const pickBox = (b: Box) => {
    autoPick.current = b === 'queue';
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
  const onFind = async (id: string): Promise<boolean> => {
    const d = await refetchDoc(id);
    if (!d) return false;
    set({ sel: d.id, box: boxOf(d) });
    focusAfter.current = '';
    return true;
  };
  const dictw = !!doc && ((doc.type === 'dict' && doc.items.length > 0) || doc.type === 'model');
  const nmCount = doc ? Object.keys(marks).filter((k) => doc.items.find((it) => it.key === k)?.status !== 'rejected').length : 0;

  return (
    <>
      <div className="page-header">
        <h1>결재함</h1>
        <div className="seg u-ml-24" id="boxes" role="group" aria-label="결재함">
          {boxesFor(hq).map((b) => (
            <button key={b} type="button" aria-pressed={st.box === b} className={st.box === b ? 'on' : ''} data-box={b} onClick={() => pickBox(b)}>
              {BOX_LABEL[b]} <span className="n">{lists[b]?.data ? lists[b]!.data!.items.length : ''}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="page-body">
        <div className="main">
          {banner && (
            <div className="pad u-pb-0" id="new-banner">
              <div className={`banner${banner.tone === 'danger' ? ' danger' : ''}`}>
                <Icon name={banner.tone === 'ok' ? 'check' : banner.tone === 'danger' ? 'err' : 'info'} />
                <div className="grow">{banner.text}</div>
              </div>
            </div>
          )}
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
                <b className="u-fg">{countLine(tot, rows.length, filtered)}</b> · 내 차례 우선 · 오래 머문 순
                {listQ.data.truncated && <span className="caption muted"> · 앞 {tot}건만 받았습니다</span>}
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
                  rows.map((d) => <Row key={d.id} d={d} sel={st.sel === d.id} meId={me.id} today={today} onPick={() => choose(d.id)} onKey={(e) => onRowKey(e, d.id)} />)
                ) : (
                  <tr className={`er ${empty.kind}`}>
                    <td colSpan={COLS} style={{ padding: '16px 12px' }} className="caption muted">
                      <span className="et">{empty.head}</span>
                      {empty.rest}{' '}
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
                dropStored(doc);
                setAskResume(null);
                toast('남아 있던 반려 표시를 지웠습니다', 'info');
              }}
              focusKey={focusKey}
              onClose={() => set({ sel: null })}
              onFind={onFind}
              onBox={(b) => {
                autoPick.current = true;
                set({ box: b, sel: null }, true);
              }}
              onAct={(a) => setDlg(a)}
              headRef={headRef}
            />
          )}
        </aside>
      </div>
      {doc && dlg?.kind === 'approve' && <ApproveDialog docId={doc.id} title={doc.title} summary={approveSummary(doc, nmCount)} busy={busy} onOk={(w) => void run('approve', w)} onClose={() => setDlg(null)} />}
      {doc && dlg?.kind === 'self' && <SelfDialog stepText={selfStepText(doc, marks)} busy={busy} onOk={(w) => void run('self', w)} onClose={() => setDlg(null)} />}
      {doc && dlg?.kind === 'reject' && <RejectDialog docId={doc.id} prefill={dlg.prefill} busy={busy} onOk={(w) => void run('reject', w)} onClose={() => setDlg(null)} />}
      {doc && dlg?.kind === 'withdraw' && <WithdrawDialog docId={doc.id} busy={busy} onOk={(w) => void run('withdraw', w)} onClose={() => setDlg(null)} />}
    </>
  );
}

/** 처리 결과 알림(목업 act() 906 ~ 948줄) — 알림 받는 사람 수 · 바구니 돌려보낸 수는 서버 일이라 화면 문구에서 뺀다 */
export function resultText(kind: 'approve' | 'self' | 'reject' | 'withdraw', before: ApprovalDetail, after: ApprovalDetail, back: number): { text: string; type: 'success' | 'info' } {
  if (kind === 'reject') return { text: '반려했습니다. 신청자에게 의견과 함께 알렸습니다', type: 'info' };
  if (kind === 'withdraw') return { text: '회수했습니다', type: 'info' };
  const was = isLive(before.step) ? STEP_ROLE[before.step] : '';
  const backTxt = back ? ` · 항목 ${back}건 반려(${before.req === after.req && kind === 'self' ? '내' : '신청자'} 바구니로 돌려보냄)` : '';
  if (after.step === 'final') return { text: `${was} 승인. 최종 승인 담당자에게 알렸습니다${backTxt}`, type: 'info' };
  if (after.step === 'biz') return { text: `${was} 승인. 업무 담당자에게 알렸습니다${backTxt}`, type: 'info' };
  const applied = after.items.filter((it) => it.status === 'applied').length;
  return { text: `최종 승인. 사전에 ${applied}건 반영${backTxt} · 항목 버전이 올라갔습니다(제정차수는 DA 공표 때만)`, type: 'success' };
}

function Row({ d, sel, meId, today, onPick, onKey }: { d: ApprovalSummary; sel: boolean; meId: string; today: string; onPick: () => void; onKey: (e: RKeyboardEvent<HTMLTableRowElement>) => void }) {
  const tag = stepTag(d);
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
        <span className={`badge ${tag.cls}`}>{tag.label}</span>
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
      <td className="num faint">—</td>
      <td className="mono caption">{fmtDate(d.createdAt)}</td>
    </tr>
  );
}
