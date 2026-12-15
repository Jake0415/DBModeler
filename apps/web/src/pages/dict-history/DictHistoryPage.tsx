/**
 * 표준 사전 변경 내역(SC-16) — 목업 docs/ux/mockups/dict-history.html. 경로 가드(RequirePerm dict.view — 역할 전원)를 지난 사람만 그린다.
 * - 목록: dictionaryListChanges(쪽 50건 이어 받기 — 다음 쪽 = page + 1, 끝 = 받은 행 ≥ total) · 쪽 번호 UI 없음(L-7) · 10,000건 상한은 요청 전에 막는다
 * - 행은 서버가 거르고 매긴 그대로(화면에서 다시 거르지 않음) · 값은 JSX 글자로만(BH-022)
 * - 주소 q · a(한글) · per · unpub(L-3) · 검색 150ms(L-2) · 건수 알림 500ms(L-5) · 빈 결과 · 오류(L-6)
 * - 질의 키에 화면을 열 때마다 새 번호 — 떠났다 와도 이전 열림의 늦은 응답을 쓰지 않고, 떠날 때 진행 중 요청은 취소한다(감사 로그와 같은 방식)
 * - 공표(T-P3-204): 제정 차수 배지 · [공표](사전 화면 공표 창으로) · 공표 행 · ?pub= 강조 · [영구 삭제 로그](PurgeLog) · [내려받기](CSV — 서버가 거르고 감사에 남김)
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import type { DictChangePage, DictChangePublishRow } from '@neodb/api-client';
import { ERRORS, formatMessage, type ApiError } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { rawCodeOf } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { fmtAt } from '../audit/rows';
import { saveBlob } from '../ddl/outputsPort';
import { roundBadge, usePublication } from '../dictionary/publication';
import { PurgeRows, usePurgeLog } from './PurgeLog';
import { CompareDialog } from './CompareDialog';
import { Icon } from '../../shell/icons';
import { cmpOf, writeCmp, type CmpPair } from './compareRules';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import {
  ACT_CHIPS,
  CAP_TEXT,
  DEFAULT_HISTORY,
  PERS,
  PN,
  countText,
  emptyKind,
  fromListChange,
  isFiltered,
  listQuery,
  mergeRows,
  nextPageOf,
  pubOf,
  readHistory,
  searchChip,
  toRow,
  writeHistory,
  type Act,
  type Empty,
  type HistoryFilters,
  type Per,
} from './historyRules';
import { DictTabs } from '../../shell/PageGuide';
import type { BasketKind } from '../dictionary/request/basket';
import { useGroupName } from '../domain-groups/useDomainGroups';

export const HISTORY_WHAT = '표준 사전 변경 내역';

class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

/**
 * 불러오기 실패 문구 — 감사 로그와 같은 §11.2 꼴(domain code면 문구 표대로, 그 밖은 일시적 오류).
 * 입력 검증(400 VALIDATION_FORMAT)은 문구 표 글이 저장 화면용(자리표시 label)이라 쓰지 않는다 — 쪽 상한(field page)은 상한 안내, 그 밖은 일반 실패.
 */
function failText(e: unknown): string {
  if (!(e instanceof ListError)) return failureSentence('불러오지 못했습니다');
  const err = e.error;
  if (err.code === 'VALIDATION_FORMAT') return err.field === 'page' ? CAP_TEXT : failureSentence('불러오지 못했습니다');
  let known: string | null = null;
  try {
    known = rawCodeOf(err) === null && ERRORS[err.code] ? formatMessage(ERRORS[err.code].key) : null;
  } catch {
    known = null;
  }
  return failureSentence('불러오지 못했습니다', known ? { message: known } : undefined);
}

const COLS = 10;
let opened = 0;
/** F-408(목록 표준 L-3): 떠날 때의 목록 — 뒤로 오면 같은 계정 · 같은 조건일 때 받았던 쪽까지 다시 받고 스크롤 위치를 되살린다 */
type Kept = { uid: string; key: string; pages: number; top: number };
const keptBy = new WeakMap<object, Kept>(); // 앱(QueryClient)마다 — 새로 연 앱(새로고침 · 다른 시험)에는 남지 않는다

function FailRow({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const [head, ...rest] = failText(error).split('. ');
  return (
    <tr className="er fail">
      <td colSpan={COLS} className="caption muted u-tc u-p-24">
        <span className="et">{head}</span>
        {rest.join('. ')}{' '}
        <button className="btn sm ghost" type="button" onClick={onRetry}>
          다시 시도
        </button>
      </td>
    </tr>
  );
}

/** L-5: 숨은 status 칸 하나 — 입력이 멈춘 뒤 500ms에 한 번, 같은 글이면 다시 알리지 않음 */
function useLiveCount(text: string | null) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (text === null) return;
    const t = setTimeout(() => setSaid((prev) => (prev === text ? prev : text)), 500);
    return () => clearTimeout(t);
  }, [text]);
  return said;
}

export function DictHistoryPage() {
  useDocTitle('표준 사전 변경 내역 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const [visit] = useState(() => ++opened);
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const navType = useNavigationType();
  // 여는 때 한 번만 읽는다(목업 45줄) — 그 뒤 주소는 화면 상태를 따라 쓴다
  // 공표 차수 링크(?pub= · #pub-)는 기간을 정하지 않았으면 전체 기간으로 연다
  const hl = pubOf(loc.search, loc.hash);
  const [init] = useState(() => {
    const f = readHistory(loc.search);
    const p = new URLSearchParams(loc.search);
    return hl && !p.has('per') && !p.get('unpub') ? { ...f, per: 'all' as const } : f;
  });
  const [text, setText] = useState(init.q);
  const [filters, setFilters] = useState<HistoryFilters>(init);
  const searchRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  const sentinel = useRef<HTMLTableRowElement>(null);
  /** 영구 삭제 로그를 보는 중인가 — 조건을 바꾸면 변경 내역으로 돌아간다(목업 draw) */
  const [log, setLog] = useState(false);
  /** 기준 시각 비교 창 — 여는 때 ?cmp=<A>~<B>를 한 번 읽는다(목업 openCmp). 닫으면 cmp를 주소에서 뺀다(BH-dict-history-026) */
  const [cmp, setCmp] = useState<Partial<CmpPair> | null>(() => cmpOf(loc.search));
  const closeCmp = () => {
    setCmp(null);
    const next = writeCmp(loc.search, null);
    if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  };
  // 같은 화면에서 다른 공표 링크로 바뀌면 전체 기간으로 다시 본다
  const hlSeen = useRef(hl);
  // [표시 지우기] — 조건은 주소가 바뀐 뒤에 되돌린다(먼저 바꾸면 주소 맞추기가 옛 주소의 ?pub · #pub-을 되살린다)
  const clearing = useRef(false);
  useEffect(() => {
    if (hlSeen.current === hl) return;
    hlSeen.current = hl;
    if (!hl) {
      if (!clearing.current) return;
      clearing.current = false;
      setText('');
      setFilters(DEFAULT_HISTORY);
      return;
    }
    setLog(false);
    setFilters((f) => ({ ...f, per: 'all' }));
  }, [hl]);

  // L-2: 입력 뒤 150ms에 서버로 — 키가 바뀌면 이전 요청은 다른 키라 새 결과를 덮지 않는다
  useEffect(() => {
    if (text === filters.q) return;
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: text })), 150);
    return () => clearTimeout(t);
  }, [text, filters.q]);

  // L-3: 이 화면 키만 replace로 맞춘다
  useEffect(() => {
    const next = writeHistory(loc.search, filters);
    if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [filters, loc.pathname, loc.search, loc.hash, nav]);

  const key = [filters.q.trim(), filters.a, filters.per].join('|');
  const list = useInfiniteQuery<DictChangePage, ListError>({
    queryKey: ['dict', 'changes', me.id, key, visit, hl],
    // 공표 링크면 첫 요청은 그 공표 행이 있는 쪽(서버가 page로 알려 준다) — 앞쪽은 [앞 변경 더 보기]로
    initialPageParam: hl ? 'pub' : 1,
    queryFn: async ({ pageParam, signal }) => {
      const r = await api.call('dictionaryListChanges', { query: pageParam === 'pub' ? { ...listQuery(filters, 1), pub: hl } : listQuery(filters, pageParam as number), signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    getNextPageParam: (_last, all) => nextPageOf(all).next,
    getPreviousPageParam: (p) => ((p.page ?? 1) > 1 ? p.page! - 1 : undefined),
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === me.id ? prev : undefined),
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    gcTime: 0,
  });

  useEffect(() => () => void qc.cancelQueries({ queryKey: ['dict', 'changes'], predicate: (q) => q.queryKey[4] === visit }), [qc, visit]);

  const filtered = isFiltered(filters);
  const pages = list.data?.pages;
  const first = pages?.[0] ?? null;
  const rows = useMemo(() => (pages ? pages.flatMap(mergeRows) : []), [pages]);
  const capped = pages ? nextPageOf(pages).capped : false;
  const refetching = list.isPlaceholderData || (list.isFetching && !list.isFetchingNextPage && !!pages);
  const live = useLiveCount(first && !refetching ? `${first.total}건` : null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;

  // F-408: 떠날 때 받은 쪽 수 · 스크롤 위치를 남기고, 뒤로(POP) 오면 같은 조건이면 그 쪽까지 이어 받은 뒤 위치를 되살린다
  const scrollRef = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  const [restore] = useState(() => {
    const k = keptBy.get(qc);
    return navType === 'POP' && !hl && k && k.uid === me.id && k.key === key ? k : null;
  });
  const restoring = useRef(restore);
  const leave = useRef({ uid: me.id, key, pages: 0 });
  leave.current = { uid: me.id, key, pages: pages?.length ?? 0 };
  useEffect(
    () => () => {
      if (leave.current.pages) keptBy.set(qc, { ...leave.current, top: top.current });
      else keptBy.delete(qc);
    },
    [],
  );
  useEffect(() => {
    const want = restoring.current;
    if (!want || !pages || list.isFetching) return;
    if (want.key !== key) {
      restoring.current = null;
      return;
    }
    if (pages.length < want.pages && hasNextPage) {
      // F-1005: 이어 받기가 실패하면 목표를 지우지 않고 기다린다 — [다시 시도]가 성공하면 남은 쪽을 이어 받고 위치를 되살린다(L-3)
      if (isFetchNextPageError) return;
      void fetchNextPage();
      return;
    }
    restoring.current = null;
    if (scrollRef.current) scrollRef.current.scrollTop = want.top;
    top.current = want.top;
  }, [pages, key, list.isFetching, hasNextPage, isFetchNextPageError, fetchNextPage]);

  // 공표 링크(BH-dict-history-021): 그 공표 행, 없으면 그 차수의 첫 변경 행을 가운데로 · 포커스 — 차수마다 한 번
  const focus = (hl && pages?.find((p) => p.focus?.round === hl)?.focus) || null;
  const hit = !!focus && rows.some((r) => r.pub?.round === hl);
  const shown = useRef(0);
  useEffect(() => {
    if (!hl || shown.current === hl || !pages || list.isPlaceholderData) return;
    shown.current = hl;
    const tr = document.getElementById(`pub-${hl}`) ?? document.querySelector<HTMLElement>('#cb tr[data-hl]');
    if (!tr) return;
    tr.scrollIntoView?.({ block: 'center' });
    tr.tabIndex = -1;
    tr.focus({ preventScroll: true });
  }, [hl, pages, list.isPlaceholderData]);
  // 표시를 지우면 같은 차수를 다시 열 수 있게
  useEffect(() => {
    if (!hl) shown.current = 0;
  }, [hl]);

  // 머리: 공표 차수 · 영구 삭제 로그 · 내려받기
  const publication = usePublication();
  const unpub = publication.data?.pending.changes ?? 0;
  const canPublish = canNow(me, 'dict.publish', today);
  const canLog = canNow(me, 'dict.purge', today) || canNow(me, 'audit.view', today);
  const purgeLog = usePurgeLog(log && canLog);
  const downloading = useRef(false);

  // L-7: 표 끝 감시 행에 닿으면 다음 쪽 — 이어 받기 실패가 보이는 동안은 멈춘다([다시 시도]로만)
  useEffect(() => {
    const el = sentinel.current;
    if (log || !el || !hasNextPage || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, rows.length, log]);

  // 지운 뒤 포커스 — 남은 칩, 없으면 검색 칸(목업 91줄).
  // F-634: 레이아웃 효과로 — 앞 렌더의 미뤄진 효과가 [지우기] 클릭 직후 옛 화면(지울 칩이 남은 DOM)에서 먼저 돌아 곧 사라질 칩에 포커스를 주던 경합을 막는다
  useLayoutEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    const c = headRef.current?.querySelector<HTMLElement>('[data-hclr]');
    (c ?? searchRef.current)?.focus();
  });

  if (list.isError) {
    const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
    const r = authRedirect(list.error.status, list.error.error, here, { need: DICT_NEED, what: HISTORY_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  const setAct = (a: Act) => {
    setLog(false);
    setFilters((x) => ({ ...x, a }));
  };
  const setPer = (per: Per) => {
    setLog(false);
    setFilters((x) => ({ ...x, per }));
  };
  const total = first?.total ?? 0;
  /** [내려받기] — 지금 조건 그대로 서버가 만든 CSV(감사도 서버) */
  const download = async () => {
    if (downloading.current) return;
    downloading.current = true;
    try {
      const { page: _p, limit: _l, ...query } = listQuery(filters, 1);
      const r = await api.request<Blob>('GET', '/api/v1/dictionary/changes/export', { query, responseType: 'blob' });
      if (!r.ok) {
        const to = r.status === 401 ? authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search)) : null;
        if (to) return void nav(to.to, { replace: true, state: to.state });
        return toast(r.status === 403 ? r.error.message : failureSentence('내려받지 못했습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
      }
      const name = r.fileName || `표준사전_변경내역_${PN[filters.per].replace(/[: ]/g, '')}_${total}건.csv`;
      saveBlob(r.data, name);
      const n = /_(\d+)건\.csv$/.exec(name)?.[1] ?? total;
      const q = filters.q.trim();
      const flt = [PN[filters.per], filters.a && `종류 ${filters.a}`, q && `검색 ‘${q}’`].filter(Boolean).join(' · ');
      toast(`${name}을(를) 내려받았습니다 — ${n}건 · 필터: ${flt}(파일 첫 줄) · 감사 로그에 기록`, 'success');
    } finally {
      downloading.current = false;
    }
  };
  const clear = (k: 'q' | 'a' | 'all') => {
    if (k === 'q' || k === 'all') setText('');
    setFilters((x) => (k === 'all' ? DEFAULT_HISTORY : k === 'q' ? { ...x, q: '' } : { ...x, a: '' }));
    focusAfter.current = true;
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape' || !text) return;
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    setText('');
    setFilters((x) => ({ ...x, q: '' }));
  };

  // 도메인분류 줄의 그룹 id → 이름
  const groupName = useGroupName(rows.some((x) => (x.change?.kind as BasketKind | undefined) === 'class'));
  const fchips: Array<['q' | 'a', string]> = [];
  if (filters.q.trim()) fchips.push(['q', searchChip(filters.q)]);
  if (filters.a) fchips.push(['a', `종류: ${filters.a}`]);
  const headCount = first && !refetching ? countText(first, filtered) : list.isFetching ? '불러오는 중' : null;

  let body;
  if (log) body = <PurgeRows q={purgeLog} />;
  else if (list.isError && !list.isFetchNextPageError && !list.isFetchPreviousPageError) body = <FailRow error={list.error} onRetry={() => void list.refetch()} />;
  else if (!pages || !first) body = <Skeleton />;
  else if (rows.length === 0) body = <EmptyRow kind={emptyKind(first, filters)} per={filters.per} onClear={() => clear('all')} onAll={() => setPer('all')} />;
  else
    body = (
      <>
        {list.hasPreviousPage ? (
          <tr>
            <td colSpan={COLS} className="caption muted u-tc">
              {list.isFetchPreviousPageError ? `${failText(list.error)} ` : null}
              <button className="btn sm ghost" type="button" disabled={list.isFetchingPreviousPage} onClick={() => void list.fetchPreviousPage()}>
                앞 변경 더 보기
              </button>
            </td>
          </tr>
        ) : null}
        {rows.map((row, i) => {
          if (row.pub) return <PublishTr key={`pub-${row.pub.round}`} p={row.pub} on={row.pub.round === hl} />;
          const r = toRow(fromListChange(row.change), groupName);
          const mark = !!focus && !hit && row.change.pub === hl;
          return (
            <tr key={`${r.doc.text}-${i}`} {...(mark ? { className: 'sel', 'data-hl': '1' } : {})}>
              <td className="mono">{r.at}</td>
              <td>
                <b>{r.item}</b>
                {r.itemId ? (
                  <div className="caption faint mono">
                    {r.itemId}
                    {row.change.use ? ` · 사용처 ${row.change.use}` : ''}
                  </div>
                ) : null}
              </td>
              <td>{r.kind}</td>
              <td>
                <span className={r.badge.cls}>{r.badge.text}</span>
              </td>
              <td className="caption">{r.origin}</td>
              <td className="mono">{r.ver}</td>
              <td className="caption wrap">
                {r.fields.length
                  ? r.fields.map((f, j) => (
                      <span key={j}>
                        {j ? <br /> : null}
                        {f.label}: <span className="old-v">{f.before}</span>
                        {f.after}
                      </span>
                    ))
                  : r.empty}
              </td>
              <td>
                {r.doc.href ? (
                  <Link className="mono" to={r.doc.href}>
                    {r.doc.text}
                  </Link>
                ) : (
                  r.doc.text
                )}
              </td>
              <td className="caption">{r.by}</td>
              <td>
                <span className={row.change.pub ? 'num muted' : 'caption muted'}>{r.pub}</span>
              </td>
            </tr>
          );
        })}
        {list.isFetchNextPageError ? <FailRow error={list.error} onRetry={() => void list.fetchNextPage()} /> : null}
        {list.hasNextPage ? (
          <tr ref={sentinel} aria-hidden="true">
            <td colSpan={COLS} className="caption muted u-tc">
              {list.isFetchingNextPage ? '불러오는 중' : ''}
            </td>
          </tr>
        ) : null}
        {capped ? (
          <tr className="er cap">
            <td colSpan={COLS} className="caption muted u-tc u-p-24">
              {CAP_TEXT}
            </td>
          </tr>
        ) : null}
      </>
    );

  return (
    <>
      <div className="page-header">
        <h1>표준 사전 변경 내역</h1>
        {publication.data ? (
          <span className="badge" id="pubtag">
            {roundBadge(publication.data)}
          </span>
        ) : null}
        <div className="actions">
          {/* 기준 시각 비교(BH-dict-history-013 · SC-16 W2) — dict.view 전원(경로 가드를 지난 사람) */}
          <button className="btn" type="button" id="b-cmp" onClick={() => setCmp({})}>
            <Icon name="compare" />
            기준 시각 비교
          </button>
          {canLog ? (
            <button className="btn" type="button" id="b-purge" onClick={() => setLog(true)}>
              영구 삭제 로그
            </button>
          ) : null}
          <button className="btn" type="button" id="b-xls" disabled={!total} title={total ? '지금 필터 결과를 CSV(엑셀에서 열림)로 내려받습니다' : '내려받을 변경이 없습니다'} onClick={() => void download()}>
            {first ? `내려받기 (${total}건)` : '내려받기'}
          </button>
          {canPublish && publication.data ? (
            <Link
              className={unpub ? 'btn primary' : 'btn primary disabled'}
              id="b-pub"
              to="/dictionary#publish"
              aria-disabled={unpub ? undefined : true}
              onClick={(e) => {
                if (unpub) return;
                e.preventDefault();
                toast('직전 공표 이후 승인된 변경이 없습니다', 'info');
              }}
            >
              {`공표 (미공표 ${unpub}건)`}
            </Link>
          ) : null}
        </div>
      </div>
      {/* 사전 화면 탭 줄 + 화면 안내(BH-_shell-053 · 056) */}
      <DictTabs />
      <div className="toolbar">
        <div className="search" style={{ flexBasis: 260 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={searchRef}
            className="input"
            id="qq"
            placeholder="항목 · 항목 ID · 신청번호 · 처리자 찾기"
            aria-label="항목, 항목 ID, 신청번호, 처리자 찾기"
            maxLength={100}
            value={text}
            onChange={(e) => {
              setLog(false);
              setText(e.target.value);
            }}
            onKeyDown={onSearchKey}
          />
        </div>
        <span className="flex u-gap-8" role="group" aria-label="변경 종류">
          {ACT_CHIPS.map(([a, label]) => (
            <button key={a || 'all'} type="button" className={filters.a === a ? 'chip on' : 'chip'} aria-pressed={filters.a === a} data-a={a} onClick={() => setAct(a)}>
              {label}
            </button>
          ))}
        </span>
        <span className="grow" />
        <select className="input" id="per" aria-label="기간" value={filters.per} onChange={(e) => setPer(e.target.value as Per)}>
          {PERS.map((p) => (
            <option key={p} value={p}>
              {PN[p]}
            </option>
          ))}
        </select>
      </div>
      <div className="listhead" id="lh" ref={headRef}>
        {log ? (
          <>
            <b className="u-fg">영구 삭제 로그{purgeLog.data ? ` ${purgeLog.data.pages[0]!.total}건` : ''}</b> · 수행자·사유·근거 결재 — 항목과 개별 이력은 지워지고 이 기록과 결재 기록만 남습니다{' '}
            <button
              className="btn ghost sm"
              type="button"
              id="back-list"
              onClick={() => {
                setLog(false);
                document.getElementById('b-purge')?.focus();
              }}
            >
              변경 내역으로
            </button>
          </>
        ) : (
          <>
            {headCount !== null ? (
              <>
                <b className="u-fg">{headCount}</b> ·{' '}
              </>
            ) : null}
            {PN[filters.per]} · 최근 순
            {fchips.length ? (
              <>
                {' '}
                <span className="fchips">
                  {fchips.map(([k, l]) => (
                    <button key={k} type="button" className="fchip" data-hclr={k} aria-label={`${l} 필터 지우기`} onClick={() => clear(k)}>
                      {l}
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  ))}
                  <button type="button" className="btn ghost sm" data-hclr="all" onClick={() => clear('all')}>
                    모두 지우기
                  </button>
                </span>
              </>
            ) : null}{' '}
            · <span className="caption muted">이력은 추가만 되고 지워지지 않습니다</span>
            {hl && first && !refetching ? (
              <>
                {' '}
                · <b className="u-fg">제정 {hl}차</b>
                {focus ? ` (${fmtAt(focus.at)} · ${focus.by.name ?? focus.by.id})` : ''}{' '}
                {hit ? `공표 행을 표시했습니다 · 이 차수에 실린 변경 ${focus!.changes}건` : focus?.changes ? `이 차수에 실린 변경 ${focus.changes}건을 표시했습니다` : '이 차수의 기록이 지금 목록에 없습니다(필터 또는 이전 기록)'}{' '}
                <Link
                  to="/dict-history"
                  onClick={() => {
                    clearing.current = true;
                  }}
                >
                  표시 지우기
                </Link>
              </>
            ) : null}
          </>
        )}
      </div>
      <div className="sr-only" role="status">
        {live}
      </div>
      <div className="scroll u-flex-1" ref={scrollRef} onScroll={(e) => (top.current = e.currentTarget.scrollTop)}>
        <table className="tbl">
          <thead>
            <tr>
              <th>반영 시각</th>
              <th>항목</th>
              <th>종류</th>
              <th>변경</th>
              <th>반영 구분</th>
              <th>버전</th>
              <th>내용</th>
              <th>신청</th>
              <th>처리</th>
              <th>공표</th>
            </tr>
          </thead>
          <tbody id="cb">{body}</tbody>
        </table>
      </div>
      {cmp ? <CompareDialog init={cmp} deny={{ need: DICT_NEED, what: HISTORY_WHAT }} onClose={closeCmp} /> : null}
    </>
  );
}

/** 공표 행(목업 77줄) — 보라 배지 · id pub-<차수>, on = 링크로 온 차수 */
function PublishTr({ p, on }: { p: DictChangePublishRow; on: boolean }) {
  return (
    <tr id={`pub-${p.round}`} {...(on ? { className: 'sel', 'data-hl': '1', 'aria-current': 'true' as const } : {})}>
      <td className="mono">{fmtAt(p.at)}</td>
      <td>
        <b>제정 {p.round}차 공표</b>
      </td>
      <td>사전</td>
      <td>
        <span className="badge b-violet">공표</span>
      </td>
      <td className="caption">공표</td>
      <td className="mono">—</td>
      <td className="caption wrap">{p.why}</td>
      <td>—</td>
      <td className="caption">{p.by.name ?? p.by.id}</td>
      <td>
        <span className="num muted">{p.round}차</span>
      </td>
    </tr>
  );
}

/** L-6 첫 로딩 — 표 모양 뼈대 */
function Skeleton() {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <tr key={i} aria-hidden="true" className="skel-row">
          {Array.from({ length: COLS }, (_, j) => (
            <td key={j}>
              <span className="skel" style={{ width: `${[40, 70, 55, 85, 60, 45][(i + j) % 6]}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** 빈 상태 3종 — 목업 78 ~ 80줄 글자 그대로 */
function EmptyRow(props: { kind: Empty; per: Per; onClear: () => void; onAll: () => void }) {
  const td = (children: ReactNode) => (
    <td colSpan={COLS} className="caption muted u-tc u-p-32">
      {children}
    </td>
  );
  if (props.kind === 'first')
    return (
      <tr className="er first">
        {td(
          <>
            <span className="et">아직 변경 내역이 없습니다</span>사전 신청이 최종 승인되면 항목별로 쌓입니다.
          </>,
        )}
      </tr>
    );
  if (props.kind === 'none')
    return (
      <tr className="er none">
        {td(
          <>
            <span className="et">필터에 맞는 변경이 없습니다</span>
            <button className="btn sm ghost" type="button" data-hclr="all" onClick={props.onClear}>
              모두 지우기
            </button>
          </>,
        )}
      </tr>
    );
  return (
    <tr className="er none">
      {td(
        <>
          <span className="et">{PN[props.per]} 변경이 없습니다</span>
          <button className="btn sm ghost" type="button" id="per-all" onClick={props.onAll}>
            전체 기간 보기
          </button>
        </>,
      )}
    </tr>
  );
}
