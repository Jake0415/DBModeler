/**
 * 감사 로그(SC-58) — 목업 docs/ux/mockups/audit.html. 경로 가드(RequirePerm audit.view)를 지난 사람만 그린다.
 * - 목록: auditLogListEvents(커서 50건 이어 받기 · 질의 키 = 누구(사용자 id · 조회 범위 · 시스템) + 기간 · 종류 · 검색)
 *   누구가 바뀌면(다른 탭에서 다시 로그인) 이전 키의 행을 들고 오지 않는다 — 다른 계정의 감사 행을 보이지 않게 — 행은 서버가 거르고 매긴 그대로(화면에서 다시 거르지 않음)
 * - 건수 줄 · 빈 결과 판정은 응답 counts로(filters.ts), 행 칸은 rows.ts(값은 글자로만 — FC-07)
 * - 주소 q · f · per(L-3) · 검색 150ms(L-2) · 건수 알림 500ms(L-5) · 빈 결과 · 오류(L-6)
 * - 목록 요청(첫 페이지 · 커서 모두)의 401 · 403은 SessionGate와 같은 갈래(session/authRedirect)
 * - 이어 받기가 실패하면 감시 행 자동 요청을 멈추고 [다시 시도]로만 다시 받는다 — 연결 복구 · 창 포커스 재조회도 없다(목업에 없음)
 * - 질의 키에 화면을 열 때마다 새 번호를 붙인다 — 요청 중에 떠났다 와도 이전 열림의 캐시 · 늦은 응답을 쓰지 않고, 떠날 때 진행 중 요청은 취소한다
 * [내려받기 (N건)]은 지금 조건 그대로 내보내기 API(F-195 · D-150 — 감리 범위 · 내보내기 감사는 서버), 알림에 필터 · 감리 범위를 적는다(T-P4-206).
 * 맞은 행이 한 번 상한을 넘으면(422 AUDIT_EXPORT_TOO_MANY — F-1421) 파일 없이 안내 + [n번째 받기](같은 조건 + part=n, 조건이 바뀌면 안내를 지운다).
 * 감리 보기 띠 · 내보내기 범위는 응답 scope(서버 = rules auditScopeOf)를 따르고, 받기 전에는 같은 rules 판정(auditViewScope)으로 그린다 — 화면에서 행을 다시 거르지 않는다.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { AuditEventPage } from '@neodb/api-client';
import { ERRORS, auditExportParts, type ApiError } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { auditViewScope } from '../../session/access';
import { domainText, rawCodeOf } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { saveBlob } from '../ddl/outputsPort';
import { useSystems } from '../system/useCatalog';
import { useDocTitle } from '../useDocTitle';
import { AUDIT_NEED, AUDIT_WHAT, CHIP_KINDS, DEFAULT_FILTERS, KN, MORE_KINDS, PERS, PN, bannerSystems, countText, emptyKind, exportFilterText, exportTooMany, exportQuery, exportToast, isFiltered, listQuery, readFilters, writeFilters, type Filters, type Kind, type Per } from './filters';
import { mergePages, toRow } from './rows';
import { usePageGuide } from '../../shell/PageGuide';

class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

/** 불러오기 실패 문구 — §11.2 꼴. domain code면 문구 표대로(서버 detail은 그리지 않음), 소문자 · 네트워크는 일시적 오류 */
function failText(e: unknown): string {
  if (!(e instanceof ListError)) return failureSentence('불러오지 못했습니다');
  const err = e.error;
  const known = rawCodeOf(err) === null && ERRORS[err.code] ? domainText(err) : null;
  return failureSentence('불러오지 못했습니다', known ? { message: known } : undefined);
}

const COLS = 7;

/** 화면을 열 때마다 새 번호 — 질의 키 끝에 붙인다 */
let opened = 0;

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

export function AuditPage() {
  useDocTitle('감사 로그 · NeoDB');
  const guide = usePageGuide('audit.html');
  const api = useApi();
  const qc = useQueryClient();
  const [visit] = useState(() => ++opened);
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  // 여는 때 한 번만 읽는다(목업 74줄) — 그 뒤 주소는 화면 상태를 따라 쓴다
  const [init] = useState(() => readFilters(loc.search));
  const [text, setText] = useState(init.q);
  const [filters, setFilters] = useState<Filters>(init);
  const searchRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  const sentinel = useRef<HTMLTableRowElement>(null);

  // L-2: 입력 뒤 150ms에 거른다
  useEffect(() => {
    if (text === filters.q) return;
    const t = setTimeout(() => setFilters((f) => ({ ...f, q: text })), 150);
    return () => clearTimeout(t);
  }, [text, filters.q]);

  // L-3: 이 화면 키만 replace로 맞춘다 — 다른 키 · 해시는 남긴다
  useEffect(() => {
    const next = writeFilters(loc.search, filters);
    if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [filters, loc.pathname, loc.search, loc.hash, nav]);

  const scope = auditViewScope(me, today);
  const query = listQuery(filters);
  // 누구 — 사용자 id · 조회 범위(전체 · 감리 좁은 범위) · 시스템. 이것이 같을 때만 이전 결과를 둔 채 다시 거른다(L-6)
  const who = [me.id, scope, me.systems.join(',')].join('|');
  const list = useInfiniteQuery<AuditEventPage, ListError>({
    queryKey: ['audit', 'events', who, query, visit],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const r = await api.call('auditLogListEvents', { query: pageParam ? { ...query, cursor: pageParam as string } : query, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    getNextPageParam: (p) => p.nextCursor,
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[2] === who ? prev : undefined),
    // 실패는 [다시 시도]로만 — 재시도 · 연결 복구 · 창 포커스로 저절로 다시 받지 않는다(목업 · L-7에 없음)
    retry: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    // 화면을 떠나면 감사 행을 캐시에 두지 않는다 — 다른 탭에서 계정이 바뀐 뒤 돌아와도 이전 행을 먼저 그리지 않게
    gcTime: 0,
  });

  // 떠날 때 이 열림의 진행 중 요청(첫 페이지 · 다음 페이지)을 취소한다 — 끝난 질의는 gcTime 0으로 캐시에서 빠진다
  useEffect(() => () => void qc.cancelQueries({ queryKey: ['audit', 'events'], predicate: (q) => q.queryKey[4] === visit }), [qc, visit]);

  const filtered = isFiltered(filters);
  const pages = list.data?.pages;
  const counts = pages?.[0]?.counts ?? null;
  // 감리 보기 · 내보내기 범위 — 서버 응답 scope(rules auditScopeOf 판정)가 오면 그것, 오기 전에는 같은 rules 판정(T-P4-206)
  const viewScope = pages?.[0]?.scope;
  const auditor = viewScope ? viewScope.kind === 'auditor' : scope === 'auditor';
  const sysQ = useSystems(auditor, { passive: true });
  const toast = useToast();
  const downloading = useRef(false);
  const [busy, setBusy] = useState(false);
  // 내려받기 키 — 누구(계정 · 범위 · 시스템) + 서버 범위 + 내보내기 조건. 바뀌거나 떠나면 진행 중 요청을 취소한다(TP4206-01)
  const fileKey = [who, viewScope?.kind ?? '', viewScope?.systems?.join(',') ?? '', new URLSearchParams(exportQuery(filters)).toString()].join('|');
  const fileKeyRef = useRef(fileKey);
  fileKeyRef.current = fileKey;
  const fileReq = useRef<AbortController | null>(null);
  // F-1421 — 상한을 넘은 조건의 나눠 받기 안내(그 조건의 fileKey에만 — 조건 · 계정이 바뀌면 보이지 않는다)
  const [split, setSplit] = useState<{ key: string; text: string; parts: number } | null>(null);
  const splitNow = split && split.key === fileKey ? split : null;
  // F-1821 — 조건 · 계정이 바뀌면 안내를 버린다(원래 조건으로 돌아와도 옛 total이 다시 보이지 않게 — 다시 받아 보면 서버가 지금 건수로 알린다)
  useEffect(() => setSplit((s) => (s && s.key !== fileKey ? null : s)), [fileKey]);
  useEffect(
    () => () => {
      const ctl = fileReq.current;
      if (!ctl) return;
      ctl.abort();
      fileReq.current = null;
      downloading.current = false;
      setBusy(false);
    },
    [fileKey],
  );
  const rows = useMemo(() => (pages ? mergePages(pages).map(toRow) : []), [pages]);
  const refetching = list.isPlaceholderData || (list.isFetching && !list.isFetchingNextPage && !!pages);
  const live = useLiveCount(counts && !refetching ? `${counts.matched}건` : null);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;

  // L-7: 표 끝 감시 행에 닿으면 다음 페이지 — 이어 받기 실패가 보이는 동안은 멈춘다([다시 시도]로만)
  // F-1455: 조건(기간 · 종류 · 검색)을 바꿔 다시 받는 동안은 감시하지 않고, 새 결과(pages)가 올 때마다 감시를 다시 건다 —
  // 행 수 · 다음 쪽 유무가 앞 조건과 같아도 새로 건 감시의 첫 알림(이미 보이면 바로)으로 새 조건의 다음 쪽을 받는다
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || refetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    // F-1483(TP4AUDF-02): 이 감시는 다음 쪽을 한 번만 — 렌더(isFetchingNextPage 반영) 전에 콜백이 두 번 와도, 해제 뒤 늦게 와도 같은 커서를 다시 부르지 않는다.
    // 진행 중 요청이 있으면 취소 · 재요청하지 않고 그것을 쓴다(cancelRefetch: false)
    let used = false;
    const io = new IntersectionObserver((es) => {
      if (used || isFetchingNextPage || !es.some((e) => e.isIntersecting)) return;
      used = true;
      void fetchNextPage({ cancelRefetch: false });
    });
    io.observe(el);
    return () => {
      used = true;
      io.disconnect();
    };
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, refetching, pages]);

  // 지운 뒤 포커스 — 남은 필터 칩, 없으면 검색 칸(목업 102줄)
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    const c = headRef.current?.querySelector<HTMLElement>('[data-aclr]');
    (c ?? searchRef.current)?.focus();
  });

  if (list.isError) {
    const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
    const r = authRedirect(list.error.status, list.error.error, here, { need: AUDIT_NEED, what: AUDIT_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  const setKind = (f: Kind | '') => setFilters((x) => ({ ...x, f }));
  const setPer = (per: Per) => setFilters((x) => ({ ...x, per }));
  const clear = (k: 'q' | 'f' | 'all') => {
    if (k === 'q' || k === 'all') setText('');
    setFilters((x) => (k === 'all' ? DEFAULT_FILTERS : k === 'q' ? { ...x, q: '' } : { ...x, f: '' }));
    focusAfter.current = true;
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape' || !text) return;
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    setText('');
    setFilters((x) => ({ ...x, q: '' }));
  };
  /** [내려받기 (N건)] — 지금 조건 그대로 서버가 만든 CSV(감리 범위 · 내보내기 감사도 서버, F-195 · D-150). 알림 = 목업 107줄 + 감리 범위 */
  const download = async (part?: number) => {
    if (downloading.current) return;
    downloading.current = true;
    setBusy(true);
    const ctl = new AbortController();
    const asked = fileKey;
    fileReq.current = ctl;
    // 받는 동안 계정 · 범위 · 조건이 바뀌었거나 화면을 떠났으면 늦은 응답은 저장 · 알림 없이 버린다(R-12 · R-15)
    const stale = () => ctl.signal.aborted || fileKeyRef.current !== asked;
    try {
      const query = part === undefined ? exportQuery(filters) : { ...exportQuery(filters), part };
      const r = await api.request<Blob>('GET', '/api/v1/audit/events/export', { query, responseType: 'blob', signal: ctl.signal });
      if (stale()) return;
      if (!r.ok) {
        const to = r.status === 401 ? authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search)) : null;
        if (to) return void nav(to.to, { replace: true, state: to.state });
        // F-1421 — 한 번 상한을 넘으면 파일 없이 안내 + [n번째 받기](문구 표 error.audit.exportTooMany, 조각 수 = auditExportParts)
        const tooMany = r.status === 422 ? exportTooMany(r.error) : null;
        if (tooMany) return void setSplit({ key: asked, text: domainText(r.error), parts: auditExportParts(tooMany.total) });
        return toast(r.status === 403 ? r.error.message : failureSentence('내려받지 못했습니다', r.status >= 500 || r.status === 0 ? undefined : r.error), 'danger');
      }
      const n = counts?.matched ?? 0;
      const name = r.fileName || `감사로그_${PN[filters.per].replace(/ /g, '')}_${n}건.csv`;
      saveBlob(r.data, name);
      // F-1821 — 일반 내보내기(조각 아님)가 한 번에 받았으면 나눠 받기 안내는 더 맞지 않다
      if (part === undefined) setSplit(null);
      const got = Number(/_(\d+)건\.csv$/.exec(name)?.[1] ?? n);
      toast(exportToast(got, exportFilterText(filters, viewScope)), 'info');
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) throw e;
    } finally {
      if (fileReq.current === ctl) {
        fileReq.current = null;
        downloading.current = false;
        setBusy(false);
      }
    }
  };
  const sysName = (c: string) => sysQ.data?.find((s) => s.code === c)?.name;

  const q = filters.q.trim();
  const fchips: Array<['q' | 'f', string]> = [];
  if (q) fchips.push(['q', `검색: ${q}`]);
  if (filters.f) fchips.push(['f', `종류: ${KN[filters.f]}`]);

  // 건수 줄 — 결과가 있으면 건수, 실제로 요청 중이면 '불러오는 중', 첫 요청이 실패했으면 건수를 비운다(er fail이 표에 있다)
  const headCount = counts && !refetching ? countText(counts, filtered) : list.isFetching ? '불러오는 중' : null;
  const ready = !!counts && !refetching;

  let body;
  if (list.isError && !list.isFetchNextPageError) body = <FailRow error={list.error} onRetry={() => void list.refetch()} />;
  else if (!pages) body = <Skeleton />;
  else if (counts && rows.length === 0) body = <EmptyRow kind={emptyKind(counts, filtered)} per={filters.per} older={counts.older} onClear={() => clear('all')} onAll={() => setPer('0')} />;
  else
    body = (
      <>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="mono">{r.at}</td>
            <td>{r.who}</td>
            <td>
              <span className={r.badge.cls}>{r.badge.text}</span>
            </td>
            <td className="wrap">
              {/* 목업 50 · 60 · 63 · 64줄 — 문서 번호 링크는 고정폭, 공표 링크 · 감사 대상 글은 보통 글, 영구 삭제는 ‘ID(고정폭) 이름’ */}
              {r.target.href ? (
                <Link className={r.target.title ? undefined : 'mono'} to={r.target.href} title={r.target.title ?? undefined}>
                  {r.target.text}
                </Link>
              ) : r.target.code ? (
                <>
                  <span className="mono">{r.target.code}</span> {r.target.text}
                </>
              ) : (
                r.target.text
              )}
            </td>
            <td className="wrap" style={{ minWidth: 200 }}>
              {r.content}
              {/* 목업 57줄 ‘ · <b>확정본</b>’ · 64줄 ‘ · 근거 docLink’ — 값은 글자로만 */}
              {r.tail?.kind === 'done' ? (
                <>
                  {' · '}
                  <b>{r.tail.text}</b>
                </>
              ) : r.tail?.kind === 'ref' ? (
                <>
                  {' · 근거 '}
                  {r.tail.href ? (
                    <Link className="mono" to={r.tail.href}>
                      {r.tail.docId}
                    </Link>
                  ) : r.tail.docId ? (
                    <span className="mono">{r.tail.docId}</span>
                  ) : (
                    '—'
                  )}
                </>
              ) : null}
            </td>
            <td className="caption wrap" style={{ minWidth: 200 }}>
              {r.why}
            </td>
            <td className="mono">{r.ip}</td>
          </tr>
        ))}
        {list.isFetchNextPageError ? <FailRow error={list.error} onRetry={() => void list.fetchNextPage()} /> : null}
        {list.hasNextPage ? (
          <tr ref={sentinel} aria-hidden="true">
            <td colSpan={COLS} className="caption muted u-tc">
              {list.isFetchingNextPage ? '불러오는 중' : ''}
            </td>
          </tr>
        ) : null}
      </>
    );

  return (
    <>
      <div className="page-header">
        <h1>감사 로그</h1>
        <span className="badge" title="수정·삭제 불가 · 5년 보관">
          보존 5년
        </span>
        <div className="actions">
          {/* 이름 = 지금 거른 건수(응답 counts — 다시 거르는 중 · 받기 전에는 건수 없이 흐리게) */}
          <button className="btn" type="button" id="axl" disabled={!ready || busy} aria-busy={busy || undefined} onClick={() => void download()}>
            {ready ? `내려받기 (${counts?.matched ?? 0}건)` : '내려받기'}
          </button>
        </div>
        {guide?.button}
      </div>
      {guide?.panel}
      {auditor ? (
        <div className="pad u-pb-0">
          <div className="banner info">
            <i data-ic="info">
              <Icon name="info" size={14} />
            </i>
            <div className="caption">
              <b>감리 보기</b> — 조회 범위({bannerSystems(viewScope, me.systems, sysName)})의 끝난 결재 · 사전 반영 · 공표 · 영구 삭제 기록만 보입니다. 기관 관리 기록(설정 · 계정)은 기관 담당자에게 요청하세요.
            </div>
          </div>
        </div>
      ) : null}
      {splitNow ? (
        <div className="pad u-pb-0">
          <div className="banner warning" id="axparts" role="status">
            <i data-ic="warn">
              <Icon name="warn" size={14} />
            </i>
            <div className="grow">
              <span className="caption">{splitNow.text}</span>
              <span className="flex u-gap-8 u-mt-8">
                {Array.from({ length: splitNow.parts }, (_, i) => i + 1).map((n) => (
                  <button key={n} className="btn sm" type="button" disabled={busy} onClick={() => void download(n)}>
                    {n}번째 받기
                  </button>
                ))}
              </span>
            </div>
          </div>
        </div>
      ) : null}
      <div className="toolbar">
        <div className="search" style={{ flexBasis: 260 }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input ref={searchRef} className="input" id="aq" placeholder="사용자 · 대상 · 내용 · 사유 찾기" aria-label="사용자, 대상, 내용, 사유 찾기" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onSearchKey} />
        </div>
        <span className="flex u-gap-8" role="group" aria-label="종류" id="ak">
          {(['', ...CHIP_KINDS] as const).map((k) => (
            <button key={k || 'all'} type="button" className={filters.f === k ? 'chip on' : 'chip'} aria-pressed={filters.f === k} data-k={k} onClick={() => setKind(k)}>
              {k ? KN[k] : '전체'}
            </button>
          ))}
        </span>
        <select className="input" id="amore" style={{ width: 120 }} aria-label="종류 더보기" value={MORE_KINDS.includes(filters.f as Kind) ? filters.f : ''} onChange={(e) => setKind(e.target.value as Kind | '')}>
          <option value="">더보기…</option>
          {MORE_KINDS.map((k) => (
            <option key={k} value={k}>
              {KN[k]}
            </option>
          ))}
        </select>
        <span className="grow" />
        <select className="input" id="aper" style={{ width: 140 }} aria-label="기간" value={filters.per} onChange={(e) => setPer(e.target.value as Per)}>
          {PERS.map((p) => (
            <option key={p} value={p}>
              {PN[p]}
            </option>
          ))}
        </select>
      </div>
      <div className="listhead" id="alh" ref={headRef}>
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
                <button key={k} type="button" className="fchip" data-aclr={k} aria-label={`${l} 필터 지우기`} onClick={() => clear(k)}>
                  {l}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              ))}
              <button type="button" className="btn ghost sm" data-aclr="all" onClick={() => clear('all')}>
                모두 지우기
              </button>
            </span>
          </>
        ) : null}{' '}
        <span className="grow" />
        <span className="caption muted">결재 이력 · 공표 · 설정 · 역할 · 영구 삭제를 한 곳에서</span>
      </div>
      <div className="sr-only" role="status">
        {live}
      </div>
      <div className="scroll">
        <table className="tbl">
          <thead>
            <tr>
              <th>일시</th>
              <th>사용자</th>
              <th>종류</th>
              <th>대상</th>
              <th>내용 (전 → 후)</th>
              <th>사유</th>
              <th>IP</th>
            </tr>
          </thead>
          <tbody id="ab">{body}</tbody>
        </table>
      </div>
    </>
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

function EmptyRow(props: { kind: ReturnType<typeof emptyKind>; per: Per; older: number; onClear: () => void; onAll: () => void }) {
  const td = (children: ReactNode) => (
    <td colSpan={COLS} className="caption muted u-tc u-p-24">
      {children}
    </td>
  );
  if (props.kind === 'first')
    return (
      <tr className="er first">
        {td(
          <>
            <span className="et">아직 감사 기록이 없습니다</span>결재 · 공표 · 설정 · 역할 변경 · 영구 삭제가 일어나면 시간순으로 쌓입니다.
          </>,
        )}
      </tr>
    );
  if (props.kind === 'none')
    return (
      <tr className="er none">
        {td(
          <>
            <span className="et">필터에 맞는 기록이 없습니다</span>
            <button className="btn sm ghost" type="button" data-aclr="all" onClick={props.onClear}>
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
          <span className="et">{PN[props.per]} 기록이 없습니다</span>더 오래된 기록 {props.older}건이 있습니다.{' '}
          <button className="btn sm ghost" type="button" id="aper-all" onClick={props.onAll}>
            전체 기간 보기
          </button>
        </>,
      )}
    </tr>
  );
}
