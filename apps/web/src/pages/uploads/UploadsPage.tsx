/**
 * 업로드 이력(SC-15) — 목업 docs/ux/mockups/uploads.html. 경로 가드(RequirePerm dict.view — 역할 전원)를 지난 사람만 그린다.
 * - 목록: GET /api/v1/dict-batches(키셋 cursor 이어 받기). who = excel.viewall이면 all(남의 묶음까지), 아니면 me — 판정은 canUser 하나로
 * - 상태 칩 · 검색은 받은 행에서 바로 거른다(목업 52줄 — 서버 목록에 상태 · 검색 거르기가 없다). 주소 q · f · sel(L-3), 예전 b=는 sel 별칭
 * - 상세: 고른 묶음은 GET /dict-batches/{id}로 다시 받는다(stale — 재검증 필요). 못 보는 묶음은 서버가 404로 숨긴다(있는지 알리지 않음)
 * - [보류 행 다시 검증] = POST revalidate {holds:true}(올린 사람 · dict.request) · [원본] · [보정본] · [반영본] = GET files/{variant}
 * - 401 · 403(목록 · 상세)은 공통 갈래(session/authRedirect) — 빈 목록으로 두지 않는다
 * T-P3-103 API가 main에 들어가기 전이라 생성된 operationId가 없어 api.request로 같은 주소를 부른다(계약 조각 dict-batch.openapi.json).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from 'react-router';
import type { ApiError } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { accessFor, canNow } from '../../session/access';
import { actorRefused, recheckActor } from '../../session/actor';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { DictTabs } from '../../shell/PageGuide';
import { newIdemKey } from '../../lib/idempotency';
import { saveBlob } from '../ddl/outputsPort';
import { useDocTitle } from '../useDocTitle';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import {
  FILE_LABEL,
  STATE_CHIPS,
  STEP_NAME,
  UPLOADS_LIMIT,
  canResume,
  countRows,
  countText,
  docBadge,
  fmtAt,
  holdRows,
  kindName,
  needsRecheck,
  readAddr,
  resultText,
  stateBadge,
  subText,
  visibleRows,
  writeAddr,
  type DictBatch,
  type DictBatchDetail,
  type DictBatchPage,
  type FileVariant,
  type UpState,
} from './uploadsRules';

export const UPLOADS_WHAT = '업로드 이력';
const COLS = 9;
const LIST = '/api/v1/dict-batches';
const ONE = '/api/v1/dict-batches/{id}';
/** 업로드 번호(domain DICT_BATCH_NO_RE와 같은 꼴) */
const NO_RE = /^UP-\d{4}-\d{4,}$/;

class LoadError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}
const failOf = (status: number, error: ApiError) => (status >= 500 || status === 0 ? undefined : error);

/**
 * 보류 행 다시 검증 409 CONFLICT_STATE의 detail — holds = 풀리지 않은 보류 행 수 · ready = 지금 다시 검증할 수 있는 행 수.
 * 그사이 묶음 상태가 바뀐 충돌(detail.status — 계약 예시)이면 null(서버 문구로 안내).
 * 계약 조각은 이 detail 모양을 아직 적지 않았다 — 보강 요청은 완료 보고 · followups.
 */
function holdConflict(d: unknown): { holds: number; ready: number } | null {
  // 서버 revalidate(holds): 남은 보류 행이 없으면 detail { status, reason: 'noHolds' } — BH-uploads-029 안내
  if (d && typeof d === 'object' && (d as { reason?: unknown }).reason === 'noHolds') return { holds: 0, ready: 0 };
  if (d && typeof d === 'object' && 'status' in d) return null;
  const o = (d ?? {}) as { holds?: unknown; ready?: unknown };
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  return { holds: num(o.holds), ready: num(o.ready) };
}

let opened = 0;

export function UploadsPage() {
  useDocTitle('업로드 이력 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const [visit] = useState(() => ++opened);
  const [init] = useState(() => readAddr(loc.search));
  const [text, setText] = useState(init.q);
  const [f, setF] = useState<UpState>(init.f);
  const [sel, setSel] = useState<string | null>(init.sel);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const sentinel = useRef<HTMLTableRowElement>(null);
  const focusAfter = useRef<'search' | null>(null);
  const [busy, setBusy] = useState(false);

  // 남의 묶음까지 = excel.viewall(PERMS — DA)
  const who = canNow(me, 'excel.viewall', today) ? 'all' : 'me';
  const reqAccess = accessFor(me, 'dict.request', today);

  // L-3: 이 화면 키만 replace로 맞춘다(b=는 sel로 옮김).
  // 주소가 밖에서 바뀌면(상세의 원 묶음 · 후속 묶음 링크 — BH-uploads-031, 뒤로 가기) 덮어쓰지 않고 그 주소를 상태로 받는다
  // 이 화면이 보냈지만 아직 주소에 나타나지 않은 값(wrote)은 밖에서 바뀐 것이 아니다 — 글자를 잇달아 넣으면 이동이 입력보다 늦게 끝난다(T-P3-044)
  // 뒤로 · 앞으로(POP)는 늘 밖의 이동이다 — 주소가 대기 중이던 값과 같아도 그 주소를 받는다(이동이 대기 중이던 replace를 취소한다)
  const navType = useNavigationType();
  const seen = useRef({ key: loc.key, search: loc.search });
  const wrote = useRef<string[]>([]);
  useEffect(() => {
    const pop = navType === 'POP' && loc.key !== seen.current.key;
    const moved = pop || loc.search !== seen.current.search;
    seen.current = { key: loc.key, search: loc.search };
    if (moved) {
      const mine = navType === 'REPLACE' ? wrote.current.indexOf(loc.search) : -1;
      wrote.current = mine < 0 ? [] : wrote.current.slice(mine + 1);
      if (mine < 0) {
        const a = readAddr(loc.search);
        setText(a.q);
        setF(a.f);
        setSel(a.sel);
        return;
      }
    }
    const next = writeAddr(loc.search, { q: text, f, sel });
    if (next === (wrote.current.at(-1) ?? loc.search)) return;
    wrote.current.push(next);
    void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [text, f, sel, loc.key, loc.pathname, loc.search, loc.hash, nav, navType]);

  const list = useInfiniteQuery<DictBatchPage, LoadError>({
    queryKey: ['dict-batches', 'list', me.id, who, visit],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const query: Record<string, string | number> = { who, limit: UPLOADS_LIMIT };
      if (pageParam) query.cursor = pageParam as string;
      const r = await api.request<DictBatchPage>('GET', LIST, { query, signal });
      if (!r.ok) throw new LoadError(r.status, r.error);
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
  useEffect(() => () => void qc.cancelQueries({ queryKey: ['dict-batches', 'list'], predicate: (q) => q.queryKey[4] === visit }), [qc, visit]);


  const all = useMemo(() => (list.data ? list.data.pages.flatMap((p) => p.items) : []), [list.data]);
  // sel = 묶음 id(uuid). 목업 · 알림 주소는 업로드 번호(?b=UP-2026-0007) — 받은 목록에서 번호로 찾아 그 id로 상세를 받는다(API는 id만 받음)
  const byNo = !!sel && NO_RE.test(sel);
  const listed = sel ? all.find((b) => b.id === sel || b.no === sel) : undefined;
  const selId = listed?.id ?? (byNo ? null : sel);
  const detail = useQuery<DictBatchDetail | null, LoadError>({
    queryKey: ['dict-batches', 'get', me.id, selId],
    enabled: !!selId,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      const r = await api.request<DictBatchDetail>('GET', ONE, { path: { id: selId! }, signal });
      if (r.ok) return r.data;
      if (r.status === 404) return null;
      throw new LoadError(r.status, r.error);
    },
  });
  const shown = useMemo(() => visibleRows(all, { q: text, f }), [all, text, f]);
  const filtered = !!(f || text.trim());
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;
  // 번호로 온 묶음이 받은 쪽에 없으면 끝까지 이어 받으며 찾는다(실패가 보이면 멈춤)
  const seeking = byNo && !listed && !!list.data && !!hasNextPage && !isFetchNextPageError;
  useEffect(() => {
    if (seeking && !isFetchingNextPage) void fetchNextPage();
  }, [seeking, isFetchingNextPage, fetchNextPage]);

  // L-7: 끝 감시 행에 닿으면 다음 쪽 — 이어 받기 실패가 보이는 동안은 [다시 시도]로만
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, shown.length]);

  useLayoutEffect(() => {
    if (focusAfter.current !== 'search') return;
    focusAfter.current = null;
    searchRef.current?.focus();
  });

  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  const failNav = (e: LoadError | null) => (e ? authRedirect(e.status, e.error, here, { need: DICT_NEED, what: UPLOADS_WHAT }) : null);
  const listNav = list.isError && !list.isFetchNextPageError ? failNav(list.error) : null;
  if (listNav) return <Navigate to={listNav.to} replace state={listNav.state} />;
  const detNav = detail.isError ? failNav(detail.error) : null;
  if (detNav) return <Navigate to={detNav.to} replace state={detNav.state} />;

  const rowOf = (id: string) => document.querySelector<HTMLElement>(`#ub tr[data-b="${CSS.escape(id)}"]`);
  const pick = (id: string) => {
    setSel(id);
    rowOf(id)?.focus();
  };
  const setChip = (v: UpState) => {
    setF(v);
    setSel(null);
  };
  /** 목업 85줄: q 말고는 상태를, f 말고는 검색어를 지우고 선택을 푼 뒤 검색창으로 */
  const clear = (k: 'q' | 'f' | 'all') => {
    if (k !== 'q') setF('');
    if (k !== 'f') setText('');
    setSel(null);
    focusAfter.current = 'search';
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && text) {
      e.stopPropagation();
      e.nativeEvent.stopImmediatePropagation();
      setText('');
    } else if (e.key === 'ArrowDown') {
      const r = bodyRef.current?.querySelector<HTMLElement>('tr[data-b]');
      if (r) {
        e.preventDefault();
        r.focus();
      }
    }
  };

  const det = detail.data;
  const cur: DictBatch | undefined = det ? det.batch : listed;
  // 고른 묶음은 새로 받은 상세, 나머지(와 상세를 받기 전)는 목록의 stale
  const staleOf = (b: DictBatch) => (det && det.batch.id === b.id && b.id === selId ? det.stale : b.stale);
  const stale = cur ? (staleOf(cur) ?? null) : null;
  const noOf = (id: string) => all.find((b) => b.id === id)?.no ?? id;

  const download = async (b: DictBatch, v: FileVariant) => {
    const r = await api.request<Blob>('GET', `${ONE}/files/{variant}`, { path: { id: b.id, variant: v }, responseType: 'blob' });
    if (!r.ok) {
      const to = authRedirect(r.status, r.error, here);
      if (to && r.status === 401) return void nav(to.to, { replace: true, state: to.state });
      toast(failureSentence('내려받지 못했습니다', failOf(r.status, r.error)), 'danger');
      return;
    }
    // 반영본은 ‘반영본_{ID}.xlsx’(BH-uploads-036 · 목업 uploads.html 84줄 · 결재 화면 [반영본 내려받기]와 같은 이름)
    if (v === 'applied') return void saveBlob(r.data, `${FILE_LABEL[v]}_${b.no}.xlsx`);
    const fallback = v === 'original' ? b.fileName : `${FILE_LABEL[v]}_${b.no}.xlsx`;
    saveBlob(r.data, r.fileName || fallback);
  };

  const revalidate = async (b: DictBatch, n: number) => {
    if (busy) return;
    setBusy(true);
    try {
      // BH-uploads-030: 보내기 전에 /auth/me로 지금 계정을 다시 확인(공용 recheckActor — 바뀌었으면 D-056 계정 전환 처리) — 바뀌었으면 POST 없이 안내
      const who = await recheckActor(api, qc);
      if (who.kind === 'changed') {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.me.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        return;
      }
      // 확인 실패(401 · 403 · 네트워크) — 나 조회를 무효화했으므로 세션 확인이 갈래를 정한다. 여기서는 보내지 않는다
      if (who.kind === 'failed') {
        toast(failureSentence('다시 검증하지 못했습니다'), 'danger');
        return;
      }
      const r = await api.request<DictBatch>('POST', `${ONE}/revalidate`, { path: { id: b.id }, body: { holds: true }, ifMatch: b.rev, idempotencyKey: newIdemKey() });
      if (!r.ok) {
        if (r.status === 401) {
          const to = authRedirect(r.status, r.error, here);
          if (to) return void nav(to.to, { replace: true, state: to.state });
        }
        // 행위자 거절 안내 · 계정 바뀜 처리는 셸(ActorMismatchWatch)이 한 번만 — 화면은 자기 안내를 내지 않는다
        if (actorRefused(r)) return;
        const hold = r.status === 409 && r.error.code === 'CONFLICT_STATE' ? holdConflict(r.error.detail) : null;
        // BH-uploads-028: 보류 행이 있으나 모두 아직 앞선 신청을 기다림 · 029: 다시 검증할 보류 행이 없음
        if (hold && hold.holds > 0 && hold.ready === 0) toast(`보류 ${hold.holds}행 모두 아직 앞선 신청이 진행 중입니다 — 끝나면 다시 검증하세요`, 'info');
        else if (hold) toast('이 묶음에는 다시 검증할 보류 행이 없습니다', 'info');
        else if (r.status === 403) toast(r.error.message, 'danger');
        else toast(failureSentence('다시 검증하지 못했습니다', failOf(r.status, r.error)), 'danger');
        return;
      }
      const nb = r.data;
      const hr = nb.holdResult;
      toast(`보류 ${n}행 다시 검증 — ${hr ? `신청 가능 ${hr.ready} · 아직 대기 ${hr.waiting}. ` : ''}새 묶음 ${nb.no}에서 이어서 신청하세요`, 'success', [{ label: '이어서 작업', fn: () => void nav(`/excel-import?resume=${encodeURIComponent(nb.id)}`) }]);
      setF('');
      setText('');
      setSel(nb.id);
      void qc.invalidateQueries({ queryKey: ['dict-batches'] });
    } finally {
      setBusy(false);
    }
  };

  // L-7: 이어 받기 꼬리 — 실패면 [다시 시도], 다음 쪽이 남아 있으면 끝 감시 행
  const tail = (
    <>
      {list.isFetchNextPageError ? <FailRow error={list.error} onRetry={() => void fetchNextPage()} /> : null}
      {hasNextPage ? (
        <tr ref={sentinel} aria-hidden="true">
          <td colSpan={COLS} className="caption muted u-tc">
            {isFetchingNextPage ? '불러오는 중' : ''}
          </td>
        </tr>
      ) : null}
    </>
  );
  let body: ReactNode;
  if (list.isError && !list.isFetchNextPageError) body = <FailRow error={list.error} onRetry={() => void list.refetch()} />;
  else if (!list.data) body = <Skeleton />;
  // 받은 쪽에 맞는 행이 없어도 다음 쪽이 남아 있으면(또는 이어 받기 실패) 빈 안내 대신 꼬리를 둔다 — 맞는 행이 뒤쪽에만 있을 수 있다(TP3107-01)
  else if (!shown.length && (hasNextPage || list.isFetchNextPageError)) body = tail;
  else if (!shown.length)
    body =
      all.length && filtered ? (
        <tr className="er none">
          <td colSpan={COLS} className="caption muted u-tc u-p-32">
            <span className="et">필터에 맞는 업로드가 없습니다</span>
            <button className="btn sm ghost" type="button" data-uclr="all" onClick={() => clear('all')}>
              모두 지우기
            </button>
          </td>
        </tr>
      ) : (
        <tr className="er first">
          <td colSpan={COLS} className="caption muted u-tc u-p-32">
            <span className="et">아직 업로드가 없습니다</span>사전에서 편집용 엑셀을 내려받아 고친 뒤 올리면 여기에 묶음으로 남습니다.
            <br />
            <Link className="btn sm" to="/excel-import">
              사전 엑셀 일괄
            </Link>
          </td>
        </tr>
      );
  else
    body = (
      <>
        {shown.map((b) => {
          const st = stateBadge(b.state);
          return (
            <tr
              key={b.id}
              className={`click ${selId === b.id ? 'sel' : ''}`}
              data-b={b.id}
              tabIndex={0}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('a')) return;
                pick(b.id);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.target === e.currentTarget) pick(b.id);
              }}
            >
              <td className="mono">
                {b.no}
                <div className="caption faint">{fmtAt(b.createdAt)}</div>
              </td>
              <td>{b.fileName}</td>
              <td>{kindName(b.kind)}</td>
              <td>{b.byName || b.by}</td>
              <td className="mono caption">{b.baselineId ?? '—'}</td>
              <td className="num">{b.rowsTotal}</td>
              <td className="caption">{resultText(b)}</td>
              <td>
                {b.docs.length
                  ? b.docs.map((d, i) => (
                      <span key={d.id}>
                        {i ? <br /> : null}
                        <Link className="mono" to={`/approvals?doc=${encodeURIComponent(d.id)}`}>
                          {d.id}
                        </Link>{' '}
                        <span className="caption">{STEP_NAME[d.step]}</span>
                      </span>
                    ))
                  : '—'}
              </td>
              <td>
                <span className={st.cls}>{st.text}</span>
                {b.holdLeft ? (
                  <>
                    {' '}
                    <span className="badge b-warning" title="앞선 신청이 끝나면 업로드 이력에서 [보류 행 다시 검증]으로 이어서 신청">
                      보류 {b.holdLeft} 남음
                    </span>
                  </>
                ) : null}
                {needsRecheck(b, staleOf(b)) ? (
                  <>
                    {' '}
                    <span className="badge b-warning" title="검증 뒤 검수 기준·사전이 바뀜">
                      재검증 필요
                    </span>
                  </>
                ) : null}
              </td>
            </tr>
          );
        })}
        {tail}
      </>
    );

  const fchips: Array<['f' | 'q', string, string]> = [];
  if (f) fchips.push(['f', `상태: ${f === '보완' ? '반려·회수' : f}`, '상태 필터 지우기']);
  if (text.trim()) fchips.push(['q', `검색: ${text.trim()}`, '검색어 지우기']);

  return (
    <>
      <div className="page-header">
        <h1 title="사전 엑셀 일괄(왕복 편집) 묶음 · 30일 임시 보관 · 원본 열람은 올린 사람·DA">업로드 이력</h1>
        <div className="actions">
          <Link className="btn primary" to="/excel-import">
            사전 엑셀 일괄
          </Link>
        </div>
      </div>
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
            id="uq"
            placeholder="파일명 · 업로드 번호 · 신청번호 찾기"
            aria-label="파일명, 업로드 번호, 신청번호 찾기"
            maxLength={100}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setSel(null);
            }}
            onKeyDown={onSearchKey}
          />
        </div>
        <span role="group" aria-label="상태" className="flex u-gap-8">
          {STATE_CHIPS.map(([v, label]) => (
            <button key={v || 'all'} type="button" className={f === v ? 'chip on' : 'chip'} aria-pressed={f === v} data-uf={v} onClick={() => setChip(v)}>
              {label}
            </button>
          ))}
        </span>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="listhead" id="ulh">
            {list.data ? <b className="u-fg">{countText(all.length, shown.length, filtered)}</b> : null}
            {list.data ? ' · ' : ''}최근 업로드 순
            {fchips.length ? (
              <>
                {' '}
                <span className="fchips">
                  {fchips.map(([k, l, aria]) => (
                    <button key={k} type="button" className="fchip" data-uclr={k} aria-label={aria} onClick={() => clear(k)}>
                      {l}
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M18 6 6 18M6 6l12 12" />
                      </svg>
                    </button>
                  ))}
                  <button type="button" className="btn ghost sm" data-uclr="all" onClick={() => clear('all')}>
                    모두 지우기
                  </button>
                </span>
              </>
            ) : null}
          </div>
          <div className="sr-only" role="status">
            {list.data ? `${shown.length}건` : ''}
          </div>
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>업로드</th>
                  <th>파일</th>
                  <th>종류</th>
                  <th>올린 사람</th>
                  <th>기준본</th>
                  <th className="num">행</th>
                  <th>결과</th>
                  <th>연결 신청</th>
                  <th>상태</th>
                </tr>
              </thead>
              <tbody id="ub" ref={bodyRef}>
                {body}
              </tbody>
            </table>
          </div>
        </div>
        <aside className={`rpanel${sel ? ' open' : ''}`} id="pn-up" aria-label="업로드 상세">
          {sel ? (
            <Panel
              sel={sel}
              b={cur}
              loading={!cur && (detail.isFetching || seeking || (byNo && !list.data))}
              failed={detail.isError}
              stale={stale}
              meId={me.id}
              holdAccess={reqAccess}
              busy={busy}
              noOf={noOf}
              onClose={() => {
                const back = selId;
                setSel(null);
                if (back) rowOf(back)?.focus();
              }}
              onRetry={() => void detail.refetch()}
              onFile={(b, v) => void download(b, v)}
              onHold={(b, n) => void revalidate(b, n)}
            />
          ) : null}
        </aside>
      </div>
    </>
  );
}

function Panel(p: {
  sel: string;
  b: DictBatch | undefined;
  loading: boolean;
  failed: boolean;
  stale: { what: string; msg: string } | null;
  meId: string;
  holdAccess: ReturnType<typeof accessFor>;
  busy: boolean;
  noOf: (id: string) => string;
  onClose: () => void;
  onRetry: () => void;
  onFile: (b: DictBatch, v: FileVariant) => void;
  onHold: (b: DictBatch, n: number) => void;
}) {
  const { b } = p;
  if (!b) {
    if (p.loading) return <div className="rp-body caption muted">불러오는 중</div>;
    if (p.failed)
      return (
        <div className="rp-body">
          <div className="banner danger">
            <div className="grow">{failureSentence('불러오지 못했습니다')}</div>
            <button className="btn sm" type="button" onClick={p.onRetry}>
              다시 시도
            </button>
          </div>
        </div>
      );
    return (
      <div className="rp-body">
        <div className="banner danger">
          <div>
            <b>{p.sel}</b> 업로드를 찾을 수 없습니다. 다른 사람이 올린 업로드는 올린 사람과 DA만 볼 수 있습니다.
          </div>
        </div>
      </div>
    );
  }
  const st = b.state;
  const c = b.counts;
  const sub = subText(b.docs);
  const resume = canResume(b, p.meId);
  const held = holdRows(b);
  const holdBtn = b.by === p.meId && p.holdAccess.state !== 'hidden';
  const holdDim = p.holdAccess.state === 'dim' ? p.holdAccess.reason : null;
  return (
    <>
      <div className="rp-head">
        <div className="t">
          <span className="mono">{b.no}</span>
          <span className="badge">{kindName(b.kind)}</span>
          <button className="iconbtn close u-w-28 u-h-28" type="button" id="up-close" aria-label="상세 닫기 — 묶음은 그대로" title="상세 닫기 — 묶음은 그대로" onClick={p.onClose}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <h2 className="u-mt-8">{b.fileName}</h2>
        <div className="rp-sub">
          {b.byName} · {fmtAt(b.createdAt)} · 기준본 {b.baselineId ?? '없음'}
        </div>
      </div>
      <div className="rp-body">
        {c ? (
          <>
            <div className="section-t u-mt-0">검증·비교 결과</div>
            <dl className="kv" style={{ gridTemplateColumns: '1fr auto' }}>
              {countRows(c).map(([l, n]) => (
                <Kv key={l} l={l} n={n} />
              ))}
            </dl>
          </>
        ) : (
          <div className="banner warning">
            <div>{b.errorMsg || '검증 결과 없음'}</div>
          </div>
        )}
        {sub ? (
          <>
            <div className="section-t">신청한 내용</div>
            <div className="caption">{sub}</div>
          </>
        ) : null}
        <div className="section-t">연결 신청</div>
        {b.docs.length ? (
          b.docs.map((d) => (
            <div className="flex u-mb-4" key={d.id}>
              <Link className="mono" to={`/approvals?doc=${encodeURIComponent(d.id)}`}>
                {d.id}
              </Link>
              <span className={docBadge(d.step)}>{STEP_NAME[d.step]}</span>
              <span className="caption muted">{d.n}건</span>
            </div>
          ))
        ) : (
          <div className="caption muted">아직 신청하지 않았습니다</div>
        )}
        {needsRecheck(b, p.stale) ? (
          <div className="banner warning u-mt-8">
            <div>검증 뒤 검수 기준 또는 사전이 바뀌었습니다 — [이어서 작업]에서 다시 검증해야 신청할 수 있습니다. 화면에서 고친 값은 유지됩니다.</div>
          </div>
        ) : null}
        {st === '보완' ? (
          <div className="banner warning u-mt-8">
            <div>
              반려·회수됐습니다. 이어서 보정한 뒤 다시 신청하면 <b>새 신청번호</b>가 만들어지고 이 묶음에 연결됩니다.
            </div>
          </div>
        ) : null}
        {held ? (
          <div className="banner u-mt-8">
            <div className="grow">
              보류 {held}행 — 앞선 신청이 끝나면 다시 검증해 <b>새 업로드 묶음</b>으로 이어서 신청합니다.
            </div>
            {holdBtn ? (
              <button
                className="btn sm"
                type="button"
                id="hold-re"
                aria-disabled={holdDim || p.busy ? 'true' : undefined}
                title={holdDim ?? undefined}
                onClick={() => {
                  if (!holdDim && !p.busy) p.onHold(b, held);
                }}
              >
                보류 행 다시 검증
              </button>
            ) : null}
          </div>
        ) : null}
        {b.holdNext ? (
          <div className="caption u-mt-8">
            보류 행은 <Link to={`/uploads?sel=${encodeURIComponent(b.holdNext)}`}>{p.noOf(b.holdNext)}</Link>로 이어졌습니다.
          </div>
        ) : null}
        {b.parentId ? (
          <div className="caption u-mt-8">
            원 묶음 <Link to={`/uploads?sel=${encodeURIComponent(b.parentId)}`}>{p.noOf(b.parentId)}</Link>의 보류 행입니다.
          </div>
        ) : null}
        {b.roundTripAt ? (
          <div className="caption u-mt-8 u-success">
            왕복 완료 — 반영본 재업로드 {b.rowsTotal}행 모두 동일 ({fmtAt(b.roundTripAt)})
          </div>
        ) : null}
      </div>
      <div className="rp-foot">
        {resume ? (
          <Link className="btn primary" to={`/excel-import?resume=${encodeURIComponent(b.id)}`}>
            이어서 작업
          </Link>
        ) : null}
        <span className="grow" />
        <button className="btn sm" type="button" onClick={() => p.onFile(b, 'original')}>
          원본
        </button>
        {c ? (
          <button className="btn sm" type="button" onClick={() => p.onFile(b, 'fixed')}>
            보정본
          </button>
        ) : null}
        {st === '반영됨' ? (
          <>
            <button className={`btn sm${resume ? '' : ' primary'}`} type="button" onClick={() => p.onFile(b, 'applied')}>
              반영본
            </button>
            <Link className="btn sm" to={`/excel-import?verify=${encodeURIComponent(b.id)}`}>
              반영본 다시 올려 확인
            </Link>
          </>
        ) : null}
      </div>
    </>
  );
}

function Kv({ l, n }: { l: string; n: number }) {
  return (
    <>
      <dt>{l}</dt>
      <dd className="num u-tr">{n}</dd>
    </>
  );
}

function FailRow({ error, onRetry }: { error: LoadError | null; onRetry: () => void }) {
  const [head, ...rest] = failureSentence('불러오지 못했습니다', error ? failOf(error.status, error.error) : undefined).split('. ');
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

function Skeleton() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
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
