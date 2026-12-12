/**
 * 공통표준 · 행정표준코드 보기(SC-18) — 목업 docs/ux/mockups/std-common.html. 경로 가드(RequirePerm dict.view)를 지난 사람만 그린다.
 * - 머리 배지 · 현재 판 카드: dictionaryListCommonEditions(edition.ts) · [사전에서 공통 항목 보기] → /dictionary?src=공통
 * - 행정표준코드 목록: dictionarySearchItems(kind=code · src=common · q, 서버 순서 그대로) — 계약 검색 결과에 없는 칸(코드값 수 · 소관기관 · 제정차수 · 연결 용어)은 ‘—’,
 *   소관기관 선택 · 원문 칩은 계약 질의 칸이 없어 만들지 않는다. 코드 상세는 dictionaryGetItem(code) — 코드값 표 · 연결 용어 · 원문 일부 경고
 * - 새 판 반영(T-P3-604): NewEditionTab + useNewEdition(탭을 오가도 남게 여기서 든다) + 담아 둔 코드값 보완(supplement.tsx — BH-std-common-014)
 * - 적재 이력: 공통표준 신청(묶음 목록) + 판 목록(초기 적재 · 보관 판) + 이전 판 보기(EditionDialog). 주소 tab · q · sel(?code= 별칭)
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { CommonEditionList, DictItemDetail, DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { COMMON_CODE_ORG_NONE, commonCodeResultLine, type CommonCodePart, type CommonCodeSummary } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { useIdentityEpoch } from '../../session/sessionIdentity';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { TabList, TabPanel } from '../../shell/Tabs';
import { useDocTitle } from '../useDocTitle';
import { CodeValues, DICT_NEED, Skeleton } from '../dictionary/DictionaryPage';
import { codeValueRows } from '../dictionary/detail';
import { DimButton } from '../dictionary/request/RequestPanel';
import { FIRST_PAGE, PAGE_LIMIT, nextParam, searchQuery, type PageParam } from '../dictionary/cond';
import { ListError, failText, retryNextPage } from '../dictionary/fail';
import { editionDoc, editionLabel, headBadge, histRows, nextEdition, prevEdition, readStd, writeStd, type StdTab } from './edition';
import { DictTabs } from '../../shell/PageGuide';
import { useToast } from '../../shell/Toast';
import { EditionDialog } from './EditionDialog';
import { NewEditionTab } from './NewEditionTab';
import { batchHist, docHref, type Ed } from './newEdition';
import type { CommonDocRef } from './port';
import { SupplementDialog, type Supplement } from './supplement';
import { useNewEdition } from './useNewEdition';
import './std-common.css';

export const STD_WHAT = '공통표준 · 행정표준코드';
const COLS = 7;
/** 공통표준 코드 목록 응답(T-P4-001 계약 — 생성 타입에 아직 없는 칸: 행의 목록 칸 · 머리 집계) */
type CodeRow = DictSearchItem & { codeValueCount?: number; partial?: boolean; orgName?: string | null; linkedTermCount?: number; supplemented?: boolean };
type CodePage = Omit<DictSearchPage, 'items'> & { items: CodeRow[]; commonCodeSummary?: CommonCodeSummary };
const orgText = (o: string) => (o === COMMON_CODE_ORG_NONE ? '표기 없음' : o);
const fmt = (n: number) => n.toLocaleString('en-US');

export function StdCommonPage() {
  useDocTitle('공통표준 · 행정표준코드 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  const [init] = useState(() => readStd(loc.search));
  const [tab, setTab] = useState<StdTab>(init.tab);
  const [text, setText] = useState(init.q);
  const [q, setQ] = useState(init.q.trim());
  const [sel, setSel] = useState(init.sel);
  const [org, setOrg] = useState(init.org ?? '');
  const [part, setPart] = useState<'' | CommonCodePart>(init.part ?? '');
  const searchRef = useRef<HTMLInputElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  // F-314: 표 끝 행은 탭 왕복 · 다시 그리기로 바뀐다 — 콜백 ref로 상태에 두어 바뀔 때마다 감시를 다시 건다(이전 감시는 정리 함수가 해제)
  const [sentinel, setSentinel] = useState<HTMLTableRowElement | null>(null);
  const canCommon = canNow(me, 'dict.common', today);
  const toast = useToast();
  // 담아 둔 코드값 보완 — 화면을 떠나면 비워진다(BH-std-common-027). 계정이나 그 역할 · 범위가 바뀌면(정체 epoch) 앞의 것을 버린다
  const who = `${me.id}:${useIdentityEpoch()}`;
  const [suppBy, setSuppBy] = useState<{ who: string; list: Supplement[] }>({ who, list: [] });
  const supps = useMemo(() => (canCommon && suppBy.who === who ? suppBy.list : []), [canCommon, suppBy, who]);
  const [viewEd, setViewEd] = useState<Ed | null>(null);
  const saveSupp = (s: Supplement) => {
    setSuppBy({ who, list: [...supps.filter((x) => x.id !== s.id), s] });
    toast(`‘${s.name}’ 코드값 ${s.values.length}개를 새 판 반영에 담았습니다 — 일반 바구니가 아니라 공통표준 신청으로 올라갑니다`, 'success', [{ label: '새 판 반영 보기', fn: () => setTab('new') }]);
  };

  useEffect(() => {
    if (text.trim() === q) return;
    const t = setTimeout(() => setQ(text.trim()), 150);
    return () => clearTimeout(t);
  }, [text, q]);
  // L-3: 주소 ↔ 상태(사전 화면과 같은 규칙). 같은 경로에서 주소가 바뀌면(링크 · 뒤로/앞으로 가기 · 주소 창) 새 주소의 tab · q · sel을 되살리고,
  // 상태가 바뀌면 이 화면 키만 replace로 맞춘다. 화면이 스스로 쓴 주소(wrote)는 한 번만 ‘내 것’으로 넘겨 주소 → 상태 → 주소가 돌지 않게 한다(TP2103-R1-02)
  const seen = useRef(loc.search);
  const wrote = useRef<string | null>(null);
  useEffect(() => {
    if (loc.search !== seen.current) {
      seen.current = loc.search;
      const mine = loc.search === wrote.current;
      wrote.current = null;
      if (!mine) {
        const r = readStd(loc.search);
        setTab(r.tab);
        setText(r.q);
        setQ(r.q.trim());
        setSel(r.sel);
        setOrg(r.org ?? '');
        setPart(r.part ?? '');
        return;
      }
    }
    const next = writeStd(loc.search, { tab, q, sel, org, part });
    if (next !== loc.search) {
      wrote.current = next;
      void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
    }
  }, [tab, q, sel, org, part, loc.pathname, loc.search, loc.hash, nav]);
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    (headRef.current?.querySelector<HTMLElement>('[data-sclr]') ?? searchRef.current)?.focus();
  });

  const editions = useQuery<CommonEditionList, ListError>({
    queryKey: ['dict', 'editions'],
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryListCommonEditions', { signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    retry: false,
    staleTime: 60_000,
  });
  const condOf = (qq: string) => ({ q: qq, kind: 'code' as const, src: 'common' as const });
  // BH-std-common-005 ~ 007: 검색어는 목록 표준 name 갈래(match=list — 코드명 · 영문 · 소관기관 · 연결 용어 이름 · 약어), 소관기관 · 원문 조건은 서버가 거른다.
  // 새 질의 칸(match=list · org · part)이 생성 타입에 아직 없어 request로 부른다(계약 dict.openapi.json — T-P4-001)
  const search = async (qq: string, at: PageParam, limit: number, signal: AbortSignal, f: { org: string; part: string } = { org: '', part: '' }) => {
    const query = { ...searchQuery(condOf(qq), at), ...(qq.trim() ? { match: 'list' } : {}), ...(f.org ? { org: f.org } : {}), ...(f.part ? { part: f.part } : {}), limit };
    const r = await api.request<CodePage>('GET', '/api/v1/dictionary/search', { query, signal });
    if (!r.ok) throw new ListError(r.status, r.error);
    return r.data;
  };
  const listKey = ['std', 'codes', q, org, part];
  const list = useInfiniteQuery<CodePage, ListError>({
    queryKey: listKey,
    initialPageParam: FIRST_PAGE as PageParam,
    queryFn: ({ pageParam, signal }) => search(q, pageParam as PageParam, PAGE_LIMIT, signal, { org, part }),
    // D-032: 빈 검색은 nextCursor, 검색어가 있으면 page + 1
    getNextPageParam: (p, pages, at) => nextParam(condOf(q), p, at as PageParam, pages.reduce((n, x) => n + x.items.length, 0)),
    placeholderData: (prev) => prev,
    retry: false,
    refetchOnWindowFocus: false,
  });
  // 조건이 있을 때 ‘{전체}종 중 {n}종’의 전체 — 빈 검색 limit 1
  const all = useQuery<number, ListError>({ queryKey: ['std', 'codes-all'], queryFn: async ({ signal }) => (await search('', FIRST_PAGE, 1, signal)).total, retry: false, staleTime: 60_000 });
  const detail = useQuery<DictItemDetail, ListError>({
    queryKey: ['dict', 'item', `code/${sel}`],
    enabled: !!sel,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryGetItem', { path: { kind: 'code', id: sel }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  const rows = useMemo<CodeRow[]>(() => (list.data?.pages ?? []).flatMap((p) => p.items), [list.data]);
  const { hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;
  useEffect(() => {
    const el = sentinel;
    // TP2103-R1-01: 받는 중(400 뒤 첫 쪽 다시 받기 포함)에는 감시하지 않는다 — 이어 받기가 첫 쪽 요청을 취소하고 옛 cursor를 다시 보내지 않게.
    // 받기가 끝나면 다시 감시를 걸고, 그때 표 끝이 보이면 새로 받은 쪽의 cursor로 이어 받는다
    if (!el || !hasNextPage || isFetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage({ cancelRefetch: false });
    });
    io.observe(el);
    return () => io.disconnect();
  }, [sentinel, hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage, rows.length]);

  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  const edsNow = editions.data?.items ?? [];
  const nv = useNewEdition({ me, canCommon, current: edsNow.find((e) => e.current) ?? edsNow[0], supps, here: here ?? '/std-common' });
  for (const e of [list.error, editions.error, detail.error, all.error, nv.list.error]) {
    if (!e) continue;
    const r = authRedirect(e.status, e.error, here, { need: DICT_NEED, what: STD_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  const eds = edsNow;
  const cur = eds.find((e) => e.current) ?? eds[0];
  const prev = prevEdition(eds);
  const submitted = nv.batches.filter((b) => b.status === 'submitted');
  // 반영한 신청 행이 있는 판은 판 목록에서 한 번 더 그리지 않는다
  const applied = new Set(submitted.filter((b) => b.apply.state === 'done').map((b) => b.ver));
  const editionRows = histRows(eds).map((h, i) => ({ ...h, e: eds[i]! })).filter((h) => !(h.e.current && h.kind === '새 판 반영' && applied.has(h.e.ver)));
  const viewBtn = (e: Ed) => (
    <button type="button" className="iconbtn u-w-28 u-h-28" aria-label={`${editionLabel(e)} 항목 보기`} title="이 판의 항목 보기" onClick={() => setViewEd({ ver: e.ver, round: e.round })}>
      <Icon name="list" size={14} />
    </button>
  );
  const first = list.data?.pages[0];
  // 조건 칩 × · [모두 지우기](BH-std-common-008) — 지운 뒤 다음 칩(없으면 검색칸)으로 포커스
  const clear = (k: 'all' | 'q' | 'org' | 'part' = 'all') => {
    if (k === 'all' || k === 'q') {
      setText('');
      setQ('');
    }
    if (k === 'all' || k === 'org') setOrg('');
    if (k === 'all' || k === 'part') setPart('');
    focusAfter.current = true;
  };
  // 머리 집계(BH-std-common-006 ~ 008) — 조건과 상관없는 전체 기준. 서버가 아직 싣지 않으면(002 병합 전) 빈 검색 총건수로 ‘n종’만
  const summary = first?.commonCodeSummary;
  const codesN = summary?.codes ?? all.data;
  const filtered = !!(q || org || part);
  const chips: Array<['q' | 'org' | 'part', string]> = [];
  if (q) chips.push(['q', `검색: ${q}`]);
  if (org) chips.push(['org', `소관기관: ${orgText(org)}`]);
  if (part) chips.push(['part', part === 'p' ? '원문 일부' : '원문 전체']);

  let body: ReactNode;
  if (list.isError && !list.isFetchNextPageError)
    body = (
      <tr className="er fail">
        <td colSpan={COLS} className="caption muted u-tc u-p-24">
          {failText(list.error)}{' '}
          <button className="btn sm ghost" type="button" onClick={() => void list.refetch()}>
            다시 시도
          </button>
        </td>
      </tr>
    );
  else if (!list.data) body = <Skeleton cols={COLS} />;
  else if (!rows.length)
    body = (
      <tr className="er none">
        <td colSpan={COLS} className="caption muted u-tc u-p-32">
          <span className="et">필터에 맞는 행정표준코드가 없습니다</span>
          {filtered ? (
            <button className="btn sm ghost" type="button" data-sclr="all" onClick={() => clear()}>
              모두 지우기
            </button>
          ) : null}
        </td>
      </tr>
    );
  else
    body = (
      <>
        {rows.map((c) => (
          <tr key={c.id} className={sel === c.id ? 'click sel' : 'click'} data-id={c.id} tabIndex={0} aria-selected={sel === c.id} onClick={() => setSel(c.id)} onKeyDown={(e) => e.key === 'Enter' && setSel(c.id)}>
            <td>
              <b>{c.name}</b>
              {c.pending ? (
                <>
                  {' '}
                  <span className="badge b-info">신청 중</span>
                </>
              ) : null}
            </td>
            <td className="mono">{c.abbr}</td>
            <td className="mono">{c.domainName ?? ''}</td>
            {/* BH-std-common-004: 코드값 수(원문 일부 · 보완 담음) · 소관기관(없으면 —) · 제정차수 · 연결 용어 수 — 계약 칸이 없으면(002 병합 전) — */}
            <td className={c.codeValueCount !== undefined ? 'num cnt-n' : 'num faint'}>
              {c.codeValueCount !== undefined ? fmt(c.codeValueCount) : '—'}
              {c.partial ? (
                <>
                  {' '}
                  <span className="badge b-warning">원문 일부</span>
                </>
              ) : null}
              {c.supplemented || supps.some((s) => s.id === c.id) ? (
                <>
                  {' '}
                  <span className="badge b-info">보완 담음</span>
                </>
              ) : null}
            </td>
            <td>{c.orgName ? c.orgName : <span className="faint">—</span>}</td>
            <td className="muted">{c.enactRound || '—'}</td>
            <td className={c.linkedTermCount !== undefined ? 'num cnt-n' : 'num faint'}>{c.linkedTermCount !== undefined ? fmt(c.linkedTermCount) : '—'}</td>
          </tr>
        ))}
        {list.isFetchNextPageError ? (
          <tr className="er fail">
            <td colSpan={COLS} className="caption muted u-tc">
              {failText(list.error)}{' '}
              <button className="btn sm ghost" type="button" onClick={() => retryNextPage(qc, listKey, list.error, list.fetchNextPage)}>
                다시 시도
              </button>
            </td>
          </tr>
        ) : null}
        {list.hasNextPage ? (
          <tr ref={setSentinel} aria-hidden="true">
            <td colSpan={COLS} className="caption muted u-tc">
              {list.isFetchingNextPage ? '불러오는 중' : ''}
            </td>
          </tr>
        ) : null}
      </>
    );

  const tabs = [
    { id: 'codes', label: `행정표준코드 ${all.data !== undefined ? fmt(all.data) : ''}`.trim() },
    { id: 'new', label: `새 판 반영 ${nv.total !== null ? fmt(nv.total) : supps.length || ''}`.trim() },
    { id: 'hist', label: `적재 이력 ${submitted.length + editionRows.length}` },
  ];

  return (
    <>
      <div className="page-header">
        <h1>공통표준 · 행정표준코드</h1>
        <span className="badge b-common" id="sum">
          {editions.data ? headBadge(eds) : ''}
        </span>
        <div className="actions">
          <Link className="btn" to="/dictionary?src=공통">
            <Icon name="search" size={14} />
            사전에서 공통 항목 보기
          </Link>
        </div>
      </div>
      {/* 사전 화면 탭 줄 + 화면 안내(BH-_shell-053 · 056) */}
      <DictTabs />
      <div className="pad u-pb-0 sc-top">
        <div className="card ed-card u-mb-12" id="ed-card" aria-label="현재 적용 판">
          {cur ? (
            <>
              <span className="ed-t">공공데이터 공통표준 {editionLabel(cur)}</span>
              <span className="ed-n">
                단어 <b>{fmt(cur.words)}</b>
              </span>
              <span className="ed-n">
                용어 <b>{fmt(cur.terms)}</b>
              </span>
              <span className="ed-n">
                도메인 <b>{fmt(cur.domains)}</b>
              </span>
              <span className="ed-n">
                행정표준코드 <b>{fmt(cur.codes)}</b>
              </span>
              <span className="ed-n">
                적재 <b>{cur.loadedAt.slice(0, 10)}</b>
              </span>
              <span className="ed-sub">{prev ? <>이전 판 {editionLabel(prev)}(적재 이력에 보관) · 반영 문서 {editionDoc(cur) ? <Link to={docHref(editionDoc(cur)!)}>{editionDoc(cur)}</Link> : '—'}</> : '행정안전부 배포 원문을 시스템이 적재한 판입니다 · 행정표준코드는 용어 시트의 ‘행정표준코드명’ 열에서 뽑았습니다'}</span>
            </>
          ) : editions.isError ? (
            <span className="caption muted">{failText(editions.error)}</span>
          ) : null}
        </div>
      </div>
      <div className="scope std18">
        <TabList scope="sc18" label="공통표준 화면" tabs={tabs} current={tab} onSelect={(t) => setTab(t as StdTab)} />
        {tab === 'codes' ? (
          <TabPanel scope="sc18" id="codes">
            <div className="page-body">
              <div className="main">
                <div className="toolbar">
                  <div className="search">
                    <Icon name="search" size={14} />
                    <input ref={searchRef} className="input" id="q" type="search" placeholder="코드명 · 영문 · 연결 용어 검색" aria-label="코드명 · 영문 · 연결 용어 검색" value={text} onChange={(e) => setText(e.target.value)} />
                  </div>
                  {/* BH-std-common-006: 소관기관 전체 · ‘{기관} · {건수}’ · 끝에 ‘(소관기관 표기 없음)’(머리 집계 orgs — 가나다 순, 표기 없음은 서버가 맨 끝에) */}
                  <select className="input u-w-200" id="f-org" aria-label="소관기관" value={org} onChange={(e) => setOrg(e.target.value)}>
                    <option value="">소관기관 전체</option>
                    {(summary?.orgs ?? []).map((o) => (
                      <option key={o.org ?? COMMON_CODE_ORG_NONE} value={o.org ?? COMMON_CODE_ORG_NONE}>
                        {`${o.org ?? '(소관기관 표기 없음)'} · ${fmt(o.count)}`}
                      </option>
                    ))}
                    {org && !(summary?.orgs ?? []).some((o) => (o.org ?? COMMON_CODE_ORG_NONE) === org) ? <option value={org}>{org === COMMON_CODE_ORG_NONE ? '(소관기관 표기 없음)' : org}</option> : null}
                  </select>
                  {/* BH-std-common-007: 원문 칩 — 칩에 건수 */}
                  <span className="flex u-gap-8" id="f-part" role="group" aria-label="원문 코드값">
                    {(
                      [
                        ['', '전체', null],
                        ['p', '원문 일부', summary?.partial],
                        ['f', '원문 전체', summary?.full],
                      ] as const
                    ).map(([v, l, n]) => (
                      <button key={v} type="button" className={part === v ? 'chip on' : 'chip'} data-v={v} aria-pressed={part === v} onClick={() => setPart(v)}>
                        {l}
                        {v ? (
                          <>
                            {' '}
                            <span className="n">{n !== undefined ? fmt(n) : ''}</span>
                          </>
                        ) : null}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="listhead" id="lh" ref={headRef}>
                  {filtered ? (
                    <>
                      <b className="u-fg">
                        {first && codesN !== undefined && summary ? commonCodeResultLine(summary, first.total, true) : `${codesN !== undefined ? `${fmt(codesN)}종 중 ` : ''}${first ? fmt(first.total) : '—'}종`}
                      </b>{' '}
                      <span className="fchips">
                        {chips.map(([k, l]) => (
                          <button key={k} type="button" className="fchip" data-sclr={k} aria-label={`${l} 필터 지우기`} onClick={() => clear(k)}>
                            {l}
                            <Icon name="x" size={12} />
                          </button>
                        ))}
                        <button type="button" className="btn ghost sm" data-sclr="all" onClick={() => clear()}>
                          모두 지우기
                        </button>
                      </span>
                    </>
                  ) : summary ? (
                    <>
                      <b className="u-fg">행정표준코드 {fmt(summary.codes)}종</b>
                      {commonCodeResultLine(summary, summary.codes, false).slice(`행정표준코드 ${fmt(summary.codes)}종`.length)}
                    </>
                  ) : (
                    <b className="u-fg">행정표준코드 {first ? fmt(first.total) : '—'}종</b>
                  )}
                </div>
                <div className="sr-only" role="status">
                  {first ? `${fmt(first.total)}종` : ''}
                </div>
                <div className="scroll">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>코드명</th>
                        <th>영문</th>
                        <th>도메인</th>
                        <th className="num">코드값 수</th>
                        <th>소관기관</th>
                        <th>제정차수</th>
                        <th className="num">연결 용어</th>
                      </tr>
                    </thead>
                    <tbody id="rows">{body}</tbody>
                  </table>
                </div>
              </div>
              {sel ? <CodePanel q={detail} canCommon={canCommon} openDoc={nv.openDoc} openHidden={nv.openHidden} supp={supps.find((s) => s.id === sel)} onSupp={saveSupp} onNew={() => setTab('new')} onClose={() => setSel('')} /> : null}
            </div>
          </TabPanel>
        ) : null}
        {tab === 'new' ? (
          <TabPanel scope="sc18" id="new" className="sc">
            <NewEditionTab nv={nv} me={me} canCommon={canCommon} current={cur} supps={supps} />
          </TabPanel>
        ) : null}
        {tab === 'hist' ? (
          <TabPanel scope="sc18" id="hist" className="sc">
            <div className="wrap">
              <div className="caption muted">공통표준을 처음 적재한 기록과, 새 판을 반영하려고 올린 신청입니다. 새 판은 최종 승인되는 순간 현재 판이 됩니다.</div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>판</th>
                    <th>구분</th>
                    <th>문서</th>
                    <th>상태</th>
                    <th>일시</th>
                    <th>올린 사람</th>
                    <th>내용</th>
                  </tr>
                </thead>
                <tbody id="h-rows">
                  {submitted.map((b) => {
                    const h = batchHist(b);
                    const e = b.apply.state === 'done' ? eds.find((x) => x.ver === b.ver) : undefined;
                    return (
                      <tr key={b.id}>
                        <td className="mono">{h.ver}</td>
                        <td>{h.kind}</td>
                        <td className={h.docId ? undefined : 'faint'}>{h.docId ? <Link to={docHref(h.docId)}>{h.docId}</Link> : '—'}</td>
                        <td>
                          <span className={`badge ${h.cls}`}>{h.state}</span>
                        </td>
                        <td className="muted">{h.at}</td>
                        <td>{h.by}</td>
                        <td className="wrapc">
                          {h.content} {e ? viewBtn(e) : null}
                        </td>
                      </tr>
                    );
                  })}
                  {editionRows.map((h) => {
                    const next = nextEdition(eds, h.e.ver);
                    const doc = editionDoc(next ?? undefined);
                    return (
                      <tr key={h.ver}>
                        <td className="mono">{h.ver}</td>
                        <td>{h.kind}</td>
                        <td className="faint">—</td>
                        <td>
                          <span className={h.state === '현재 판' ? 'badge b-success' : 'badge'}>{h.state}</span>
                        </td>
                        <td className="muted">{h.at}</td>
                        <td>{h.by}</td>
                        <td className="wrapc">
                          {h.content}
                          {next && doc ? (
                            <>
                              {' '}
                              · <Link to={`/dict-history?per=all&q=${encodeURIComponent(doc)}`}>{`다음 판(${next.ver})에서 바뀐 것`}</Link>
                            </>
                          ) : null}{' '}
                          {viewBtn(h.e)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {viewEd ? <EditionDialog ed={viewEd} next={nextEdition(eds, viewEd.ver)} onClose={() => setViewEd(null)} /> : null}
            </div>
          </TabPanel>
        ) : null}
      </div>
    </>
  );
}

function CodePanel(props: { q: { data?: DictItemDetail; isError: boolean; error: ListError | null; refetch: () => unknown }; canCommon: boolean; openDoc: CommonDocRef | null; openHidden: boolean; supp: Supplement | undefined; onSupp: (s: Supplement) => void; onNew: () => void; onClose: () => void }) {
  const c = props.q.data;
  const [svOpen, setSvOpen] = useState(false);
  const close = (
    <button className="iconbtn close u-w-28 u-h-28" type="button" aria-label="상세 닫기 — 코드는 그대로" title="상세 닫기 — 코드는 그대로" onClick={props.onClose}>
      <Icon name="x" size={16} />
    </button>
  );
  if (!c)
    return (
      <aside className="rpanel wide open" id="pn-code" aria-label="행정표준코드 상세">
        <div className="rp-head">
          <div className="t">
            <span className="grow" />
            {close}
          </div>
        </div>
        <div className="rp-body caption muted">
          {props.q.isError ? (
            props.q.error?.status === 404 ? (
              '찾을 수 없거나 볼 권한이 없습니다'
            ) : (
              <>
                {failText(props.q.error)}{' '}
                <button className="btn sm ghost" type="button" onClick={() => void props.q.refetch()}>
                  다시 시도
                </button>
              </>
            )
          ) : (
            '불러오는 중'
          )}
        </div>
      </aside>
    );
  const partial = !!c.code?.partial;
  const org = c.code?.orgName || '';
  // 공통 항목은 공통표준 신청으로만 바뀌므로 이 코드의 진행 중 신청 = 공통표준 신청(BH-std-common-016).
  // 다른 항목만 실은 공통표준 신청이 열려 있어도 막는다 — 진행 중인 공통표준 신청은 하나뿐이다(F-1208)
  const pend = !!c.pending[0] || !!props.openDoc || props.openHidden;
  const no = String(c.pending[0]?.docId ?? props.openDoc?.id ?? '');
  const inReview = !pend ? null : no ? `공통표준 신청 ${no}가 결재 중이라 새로 담을 수 없습니다` : '다른 공통표준 신청이 결재 중이라 새로 담을 수 없습니다';
  return (
    <aside className="rpanel wide open" id="pn-code" aria-label="행정표준코드 상세">
      <div className="rp-head">
        <div className="t">
          <span className="badge b-common">공통</span>
          <span className="badge">행정표준코드</span>
          {partial ? <span className="badge b-warning">원문 일부</span> : null}
          {close}
        </div>
        <h2 className="u-mt-8">{c.name}</h2>
        <div className="rp-sub">
          {c.abbr} · {c.id}
        </div>
      </div>
      <div className="rp-body">
        <dl className="kv">
          <dt>도메인</dt>
          <dd className="mono">{c.relations.domain?.name ?? '—'}</dd>
          <dt>소관기관</dt>
          <dd>{org || '—'}</dd>
          <dt>제정차수</dt>
          <dd>{c.enactRound || '—'}</dd>
          <dt>설명</dt>
          <dd className="u-fw-400">{c.description || '—'}</dd>
        </dl>
        {partial ? (
          <div className="banner warning u-mb-12">
            <Icon name="warn" size={14} />
            <div className="grow">
              <b>소관기관 원본으로 보완 필요</b>
              <div className="caption">
                원문은 값 일부만 싣습니다 — 소관기관({org || '소관기관'}) 원본으로 코드값을 채우는 변경 신청을 올리세요. 공통 항목이라 일반 바구니가 아니라 <b>새 판 반영</b>(공통표준 신청)에 담깁니다.
              </div>
            </div>
          </div>
        ) : null}
        {props.supp ? (
          <div className="banner info u-mb-12">
            <Icon name="info" size={14} />
            <div className="grow">
              보완 코드값 {props.supp.values.length}개를 새 판 반영에 담았습니다 — 신청을 올리면 결재 뒤 반영됩니다.
            </div>
            <button className="btn sm" type="button" id="go-new" onClick={props.onNew}>
              새 판 반영 보기
            </button>
          </div>
        ) : null}
        <div className="section-t">
          코드값 <span className="badge">{c.code?.values.length ?? 0}</span>
        </div>
        <CodeValues vals={codeValueRows(c)} />
        <div className="section-t">
          연결 용어 <span className="badge">{c.relations.terms.total}</span>
        </div>
        {c.relations.terms.items.length ? (
          <ul className="tlist">
            {c.relations.terms.items.map((t) => (
              <li key={t.id}>
                <Link to={`/dictionary?q=${encodeURIComponent(t.name)}`}>{t.name}</Link>
                <span className="mono">{t.abbr}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="caption muted">연결된 용어가 없습니다.</div>
        )}
      </div>
      <div className="rp-foot">
        {!props.canCommon ? (
          <span className="caption muted grow">조회 전용 — 공통표준 보완은 DA · Admin만 담을 수 있습니다</span>
        ) : (
          <>
            {no ? (
              <Link className="btn sm" to={docHref(no)}>
                신청 보기
              </Link>
            ) : null}
            <span className="grow" />
            <DimButton id="b-sv" className="btn sm" reason={inReview} onClick={() => setSvOpen(true)}>
              <Icon name="plus" size={12} />
              코드값 보완 담기
            </DimButton>
          </>
        )}
      </div>
      {svOpen && props.canCommon ? (
        <SupplementDialog
          key={c.id}
          code={c}
          saved={props.supp}
          onClose={() => setSvOpen(false)}
          onSave={(s) => {
            setSvOpen(false);
            props.onSupp(s);
          }}
        />
      ) : null}
    </aside>
  );
}
