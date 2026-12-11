/**
 * 후보 큐(SC-14) — 목업 docs/ux/mockups/candidates.html. 경로 가드(RequirePerm dict.view — 역할 전원)를 지난 사람만 그린다.
 * - 목록 candidatesList(상태별 · 쪽은 이어 받기) · 상세 · 처리는 CandidatePanel.tsx
 * - 주소 f(상태 이름, 대기는 생략) · sel · c(알림 링크 — 그 후보의 상태로 열기)
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { CandidateDetail, CandidatePage } from '@neodb/api-client';
import type { ApiError } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { DictTabs } from '../../shell/PageGuide';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import { useDocTitle } from '../useDocTitle';
import { CandidatePanel } from './CandidatePanel';
import { CAND_KEY } from './candPort';
import * as R from './candRules';

export const CAND_WHAT = '후보 큐';
const COLS = 7;

class CandError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

export function CandidatesPage() {
  useDocTitle('후보 큐 · NeoDB');
  const api = useApi();
  const me = useMeData();
  const loc = useLocation();
  const nav = useNavigate();
  const [init] = useState(() => R.readUrl(loc.search));
  const [f, setF] = useState<R.StateFilter>(init.f);
  const [sel, setSel] = useState<string | null>(init.c ? null : init.sel);
  /** 알림 링크(?c=)로 연 후보 — 상태를 알 때까지 주소 · 자동 선택을 멈춘다 */
  const [opening, setOpening] = useState<string | null>(init.c);
  /** ×로 닫음 — 다시 고르거나 상태를 바꿀 때까지 자동 선택하지 않는다 */
  const [closed, setClosed] = useState(false);
  /** 이미 연 ?c= — 주소에서 지워질 때까지 다시 열지 않는다 */
  const doneC = useRef<string | null>(null);
  const focusTo = useRef<string | null>(null);

  const list = useInfiniteQuery<CandidatePage, CandError>({
    queryKey: [...CAND_KEY, 'list', me.id, f],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const r = await api.call('candidatesList', { query: { state: f, limit: 100, ...(pageParam ? { cursor: pageParam as string } : {}) }, signal });
      if (!r.ok) throw new CandError(r.status, r.error);
      return r.data;
    },
    getNextPageParam: (last) => last.nextCursor,
    staleTime: 0,
    retry: false,
  });
  const lookId = opening ?? sel;
  const detail = useQuery<CandidateDetail, CandError>({
    queryKey: [...CAND_KEY, 'one', me.id, lookId],
    queryFn: async ({ signal }) => {
      const r = await api.call('candidatesGet', { path: { id: lookId! }, signal });
      if (!r.ok) throw new CandError(r.status, r.error);
      return r.data;
    },
    enabled: !!lookId,
    staleTime: 0,
    retry: false,
  });
  const pages = list.data?.pages;
  const first = pages?.[0] ?? null;
  const rows = pages?.flatMap((p) => p.items) ?? [];
  const lastCounts = useRef<CandidatePage['counts'] | null>(null);
  if (first) lastCounts.current = first.counts;
  const counts = lastCounts.current;
  const c = !opening && sel && detail.data?.id === sel ? detail.data : null;
  const gone = detail.error?.status === 404 || detail.error?.status === 400;

  // 화면에 있는 동안 다른 알림 링크(?c=)로 오면 그 후보를 연다
  useEffect(() => {
    const u = R.readUrl(loc.search);
    if (!u.c) doneC.current = null;
    else if (u.c !== opening && u.c !== doneC.current) setOpening(u.c);
  }, [loc.search]);
  useEffect(() => {
    if (!opening) return;
    if (detail.data?.id === opening || detail.error) doneC.current = opening;
    if (detail.data?.id === opening) {
      setF(detail.data.state);
      setSel(opening);
      setClosed(false);
      setOpening(null);
    } else if (detail.error) setOpening(null);
  }, [opening, detail.data, detail.error]);
  // 지금 필터에 없는 후보 · 없는 후보는 선택을 푼다(BH-036)
  useEffect(() => {
    if (!opening && sel && ((c && !detail.isFetching && !R.inFilter(f, c.state)) || gone)) setSel(null);
  }, [opening, sel, c, detail.isFetching, f, gone]);
  // ‘대기’ 큐만 첫 후보를 저절로 연다(BH-008)
  const firstId = rows[0]?.id ?? null;
  useEffect(() => {
    if (!opening && !sel && !closed && f === 'open' && firstId && !list.isFetching) setSel(firstId);
  }, [opening, sel, closed, f, firstId, list.isFetching]);
  useEffect(() => {
    if (opening) return;
    // 막 도착한 ?c=는 그 후보를 연 다음에 지운다
    const uc = R.readUrl(loc.search).c;
    if (uc && uc !== doneC.current) return;
    const next = R.writeUrl(loc.search, f, sel);
    if (next !== loc.search) void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [opening, f, sel, loc.pathname, loc.search, loc.hash, nav]);
  useLayoutEffect(() => {
    const t = focusTo.current;
    if (!t) return;
    focusTo.current = null;
    document.querySelector<HTMLElement>(t)?.focus();
  });

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;
  const sentinel = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, rows.length]);

  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (list.error) {
    const r = authRedirect(list.error.status, list.error.error, here, { need: DICT_NEED, what: CAND_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }
  if (detail.error?.status === 401) {
    const r = authRedirect(401, detail.error.error, here);
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  const pickFilter = (k: R.StateFilter) => {
    setF(k);
    setSel(null);
    setClosed(false);
  };
  const clear = () => {
    pickFilter('open');
    focusTo.current = '#cfilt .chip.on';
  };
  const rowSel = (id: string) => `#crows tr[data-c="${id}"]`;
  const pick = (id: string) => {
    setSel(id);
    setClosed(false);
    focusTo.current = rowSel(id);
  };
  const closePanel = () => {
    if (sel) focusTo.current = rowSel(sel);
    setSel(null);
    setClosed(true);
  };

  const failRow = (onRetry: () => void) => {
    const [head, ...rest] = failureSentence('불러오지 못했습니다').split('. ');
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
  };

  return (
    <>
      <div className="page-header">
        <h1>후보 큐</h1>
      </div>
      <DictTabs />
      <div className="page-body">
        <div className="main">
          <div className="toolbar" id="cfilt">
            <span className="flex u-gap-8" role="group" aria-label="후보 상태">
              {R.FILTERS.map((k) => (
                <button key={k} type="button" className={f === k ? 'chip on' : 'chip'} aria-pressed={f === k} onClick={() => pickFilter(k)}>
                  {R.STATE_LABEL[k]} <span className="n">{counts ? counts[k] : ''}</span>
                </button>
              ))}
            </span>
            <span className="grow" />
            <span className="caption muted">상태는 연결된 결재 문서를 따릅니다</span>
          </div>
          <div className="listhead" id="clh">
            <b className="u-fg">{first ? R.countText(f, first.total, first.counts.all) : list.isFetching ? '불러오는 중' : ''}</b> · 같은 이름은 한 행으로 묶어 발생 위치를 표시합니다
            {f !== 'open' ? (
              <>
                {' '}
                <span className="fchips">
                  <button type="button" className="fchip" aria-label="상태 필터 지우기" onClick={clear}>
                    상태: {R.STATE_LABEL[f]}
                    <Icon name="x" size={12} />
                  </button>
                </span>
              </>
            ) : null}
          </div>
          <div className="sr-only" role="status">
            {first ? `${first.total}건` : ''}
          </div>
          <div className="scroll">
            <table className="tbl">
              <thead>
                <tr>
                  <th>유형</th>
                  <th>이름</th>
                  <th>제안 약어</th>
                  <th className="num">발생</th>
                  <th>최초 요청</th>
                  <th>상태</th>
                  <th>유사 표준어</th>
                </tr>
              </thead>
              <tbody id="crows">
                {!first && list.isError ? failRow(() => void list.refetch()) : null}
                {first && !rows.length ? <EmptyRow kind={R.emptyKind(f, first.counts)} f={f} onClear={clear} /> : null}
                {rows.map((x) => {
                  const doc = R.docIdOf(x);
                  return (
                    <tr
                      key={x.id}
                      className={sel === x.id ? 'click sel' : 'click'}
                      data-c={x.id}
                      tabIndex={0}
                      onClick={(e) => {
                        if (!(e.target as Element).closest('a')) pick(x.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.target === e.currentTarget) pick(x.id);
                      }}
                    >
                      <td>
                        <span className="muted">{R.KIND_LABEL[x.kind]}</span>
                      </td>
                      <td>
                        <b>{x.name}</b>
                      </td>
                      <td className="mono">{x.abbr || '—'}</td>
                      <td className="num">{x.placeCount}</td>
                      <td>{R.personName(x.createdBy)}</td>
                      <td>
                        <span className={R.badgeCls(x.state)}>{R.STATE_LABEL[x.state]}</span>
                        {doc ? (
                          <>
                            {' '}
                            <Link className="mono caption" to={R.docHref(doc)}>
                              {doc}
                            </Link>
                          </>
                        ) : null}
                      </td>
                      <td>
                        {x.similar ? (
                          <>
                            <span className="muted">{R.SRC_LABEL[x.similar.src]}</span> {x.similar.name} <span className="mono faint">{x.similar.abbr}</span>
                          </>
                        ) : (
                          <span className="faint">없음</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {isFetchNextPageError ? failRow(() => void fetchNextPage()) : null}
                {hasNextPage ? (
                  <tr ref={sentinel} aria-hidden="true">
                    <td colSpan={COLS} className="caption muted u-tc">
                      {isFetchingNextPage ? '불러오는 중' : ''}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
        <aside className={sel ? 'rpanel open' : 'rpanel'} id="pn-cand" aria-label="후보 상세">
          <CandidatePanel key={sel ?? ''} c={c} loading={!!sel && !c && detail.isFetching} failed={!!sel && !c && detail.isError && !gone} onRetry={async () => (await detail.refetch()).isSuccess} onClose={closePanel} />
        </aside>
      </div>
    </>
  );
}

/** 빈 상태 3종 — 목업 글자 그대로 */
function EmptyRow({ kind, f, onClear }: { kind: R.Empty; f: R.StateFilter; onClear(): void }) {
  return (
    <tr className={`er ${kind}`}>
      <td colSpan={COLS} className="caption muted u-tc u-p-32">
        {kind === 'done' ? (
          <>
            <span className="et">대기 중인 후보를 모두 처리했습니다</span>새 후보가 등록되면 알림으로 알려 드립니다.
          </>
        ) : kind === 'first' ? (
          <>
            <span className="et">아직 등록된 후보가 없습니다</span>모델 · 표준 맞추기에서 사전에 없는 단어 · 용어를 후보로 올리면 여기에 모입니다.
          </>
        ) : (
          <>
            <span className="et">‘{R.STATE_LABEL[f]}’ 후보가 없습니다</span>
            <button type="button" className="btn sm ghost" onClick={onClear}>
              모두 지우기
            </button>
          </>
        )}
      </td>
    </tr>
  );
}
