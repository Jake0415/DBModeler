/**
 * 표준 사전 통합 검색(SC-10) + 상세 패널(PN-11) — 목업 docs/ux/mockups/dictionary.html. 경로 가드(RequirePerm dict.view — 역할 *)를 지난 사람만 그린다.
 * - 목록: dictionarySearchItems(q · kind · src · limit 200 · page | cursor) — 판정 · 순서는 서버 그대로(화면에서 다시 거르거나 정렬하지 않음, F-298)
 *   많은 행(L-7): 목업은 앞 500행만 그리지만 구현은 표 끝 감시 행에 닿으면 이어 받아 끝까지 닿는다(조용히 자르지 않음) —
 *   D-032: 빈 검색은 nextCursor(키셋), 검색어가 있으면 page(순위 정렬 · 총건수 상한 1,000건까지)
 * - 건수 줄은 응답 total · totalCapped(1,000건 상한 — searchCapMessage) · mode(2글자 이하 앞부분) 로(cond.ts)
 * - 주소 q · kind · src · sel(L-3 · MD-36): sel = ‘{종류}/{id}’(상세 경로 /dictionary/{kind}/{id}의 열쇠) — 다른 키는 그대로 둔다
 * - 필터 팝오버는 계약이 있는 출처(공통 · 기관)만 — 상태 · 그룹 · 변경일 등은 계약이 없어 만들지 않는다(보고 ‘미구현(계약 없음)’)
 * - 저장한 검색: 사용자별 브라우저 저장(saved.ts) · 상세 하단은 dict.request가 없으면 ‘조회 전용’ 안내, 있으면 버튼 자리(동작은 T-P2-204)
 * - 401 · 403은 공통 갈래(session/authRedirect). 공표 = Publish · 연관 탭 = Related · 영구 삭제 = Purge(T-P3-204). [내려받기 ▾](편집용 엑셀)는 DownloadMenu(T-P3-107).
 */
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, UNSAFE_DataRouterContext, useLocation, useNavigate } from 'react-router';
import type { CommonEditionList, DictItemDetail, DictSearchItem, DictSearchPage } from '@neodb/api-client';
import { DICT_KIND_NAME, DICT_SRC_NAME, SEARCH_OFFSET_MAX, type DictKind, type DictSrc } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { DownloadMenu } from './DownloadMenu';
import { MoreMenu } from './MoreMenu';
import { PublishButton } from './Publish';
import { orgRoundText, usePublication } from './publication';
import { usePurge } from './Purge';
import { RelatedTab, useRelated } from './Related';
import { TabList, TabPanel, type TabDef } from '../../shell/Tabs';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { headBadge } from '../std-common/edition';
import { bulkDel, delBlock, forbidNote, pickWhy, pickable, impactLine, termDelHint, termImpact, useView, ymdOf, type TermImpact } from './rowView';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { FIRST_PAGE, condCount, nextParam, type PageParam, condParams, contextText, countText, highlight, liveText, matchNote, readCond, searchQuery, wordsNote, writeCond, type Cond } from './cond';
import { FDOM_OPTS, FLEN_OPTS, SINCE_OPTS, ST_KEYS, ST_LABEL, clearKey, clearToAll, condChips, fchaText, filterCount, fscopeText, isRecent, recentQuery, type ChipKey } from './cond';
import { BASE_CTX, ensureDictCtx, useDictCtx } from './request/ctx';
import { codeValueRows, exemptWhyOf, kvRows, relationTotal } from './detail';
import { useCheckPolicy } from '../rules/policyPort';
import { ListError, eulReul, failText, retryNextPage } from './fail';
import { addSaved, loadSaved, removeSaved, savedLink, storeSaved, type Saved } from './saved';
import { fromDetailHistory, toRow } from '../dict-history/historyRules';
import { downloadItemVersion } from './exportPort';
import { saveBlob } from '../ddl/outputsPort';
import { failureSentence } from '../../session/failure';
import { EMPTY_BASKET, addRows, newRowKey, type Basket } from './request/basket';
import { basketSnapshot, saveBasketNow, useBasket } from './request/basketStore';
import { addDraft, readDrafts, writeDrafts } from './request/drafts';
import { detailLimit } from './limit';
import { canRedo, redoArchives, redoBanner, redoDenyText, redoMissingText, redoRows } from './request/redo';
import { lateGuard } from './request/late';
import { useBasketRestore } from './request/basketRestore';
import { opRow, sameFieldsOf, withGroupId } from './request/change';
import { groupsOf } from './request/forms';
import { useDomainGroups } from '../domain-groups/useDomainGroups';
import { DimButton, ReadOnlyBasket, REQ_PARAM, RequestPanel, type FormKind, type PanelOpen } from './request/RequestPanel';
import { candIdOf, useCandOpen } from './request/candLink';
import { SameDialog } from './request/SameDialog';
import { isBareSel, pendingDoc, useResolveSel } from './request/sel';
import { useVirtualRows } from './virtual';
import { DictTabs } from '../../shell/PageGuide';

/** 경로 가드 403의 need · what — dict.view는 역할 *(모든 역할) */
export const DICT_NEED = '모든 역할';
export const DICT_WHAT = '표준 사전';
const HELP = '이름 · 영문약어 · 영문명 · 이음동의어 · 금칙어 · 과거 이름 · 초성(ㅅㅊㅁ)으로 찾습니다. 2글자 이하는 앞부분 일치.';
const RO_FOOT = '조회 전용 — 사전 품의(변경 · 사용 중지 · 삭제 · 복사해서 신규)는 모델러 · DA만 올릴 수 있습니다';
/** 종류 칩 — 목업 300줄(전체 · 단어 · 용어 · 도메인 · 코드) */
const CHIPS: ReadonlyArray<['' | DictKind, string]> = [
  ['', '전체'],
  ['word', '단어'],
  ['term', '용어'],
  ['domain', '도메인'],
  ['code', '코드'],
];
const COLS = 10;
/** 상태 이름 — 저장 값 사용 · 미사용을 화면에서 유효 · 사용 중지로(BH-dictionary-214) */
const ST = { active: { t: '유효', c: 'badge b-success' }, retired: { t: '사용 중지', c: 'badge' }, archived: { t: 'V0 삭제 보관', c: 'badge b-danger' }, pending: { t: '신청 중', c: 'badge b-warning' } } as const;
/** 승인 전 새 이름(내 신청 중의 추가 신청 — F-1043) — 사전 항목이 아니라 상세 · 담기가 없다 */
const isNew = (it: Pick<DictSearchItem, 'id'>) => it.id.startsWith('add:');
/** 생애 — 삭제 보관(life)이 먼저, 없으면 저장 상태 */
const lifeOf = (it: Pick<DictSearchItem, 'id' | 'life' | 'status'>) => (isNew(it) ? ST.pending : it.life === 'archived' ? ST.archived : ST[it.status]);

let opened = 0;
const formKind = (k: DictKind): FormKind => k;
const gridHref = (L: ReadonlyArray<{ kind: DictKind; id: string }>) => `/dict-grid?mode=edit&ids=${L.map((d) => encodeURIComponent(d.id)).join(',')}`;
/** 주소 → 패널: ?req=<종류>(screen-manifest) · ?basket=1(상단 바 바구니). by = 이 여는 값을 만든 계정(TPG6F03-R4-01) */
function reqOf(search: string, nonce: number, by: string): PanelOpen | null {
  const p = new URLSearchParams(search);
  const r = p.get('req');
  if (r && REQ_PARAM[r]) return { kind: REQ_PARAM[r], nonce, by };
  return p.get('basket') === '1' ? { kind: 'term', nonce, first: true, by } : null;
}
/** 패널을 여는 주소 키(req · basket)만의 서명 — 다른 키가 바뀌어도 같다 */
export function reqSig(search: string): string {
  const p = new URLSearchParams(search);
  return `${p.get('req') ?? ''}|${p.get('basket') ?? ''}`;
}
/** 머리 체크가 고르는 행 수(목업 CAP — 그린 앞 500행) */
const HEAD_CAP = 500;
/** 자동 보관 초안 이름의 시각 — 목업 nowStr(YYYY-MM-DD HH:mm) */
const stamp = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const selOf = (it: { kind: DictKind; id: string }) => `${it.kind}/${it.id}`;
/** [필터에 맞는 전체 고르기] 서명 — 실제로 보내는 검색 조건(출처 = 기관) 기준(F-384) */
const fullSig = (c: Cond) => JSON.stringify(condParams({ ...c, src: 'org' }));
function parseSel(sel: string): { kind: DictKind; id: string } | null {
  const i = sel.indexOf('/');
  if (i <= 0 || i === sel.length - 1) return null;
  const kind = sel.slice(0, i);
  return kind in DICT_KIND_NAME ? { kind: kind as DictKind, id: sel.slice(i + 1) } : null;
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

function Marked({ text, q }: { text: string; q: string }) {
  return (
    <>
      {highlight(text, q).map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}
    </>
  );
}

function FailRow({ error, onRetry, cols = COLS }: { error: unknown; onRetry: () => void; cols?: number }) {
  const [head, ...rest] = failText(error).split('. ');
  return (
    <tr className="er fail">
      <td colSpan={cols} className="caption muted u-tc u-p-24">
        <span className="et">{head}</span>
        {rest.join('. ')}{' '}
        <button className="btn sm ghost" type="button" onClick={onRetry}>
          다시 시도
        </button>
      </td>
    </tr>
  );
}

export function DictionaryPage() {
  useDocTitle('표준 사전 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  const [visit] = useState(() => ++opened);
  const [init] = useState(() => readCond(loc.search));
  const [text, setText] = useState(init.cond.q);
  const [cond, setCond] = useState<Cond>(init.cond);
  const [sel, setSel] = useState(init.sel);
  const [pop, setPop] = useState(false);
  const [ss, setSs] = useState<{ open: boolean; list: Saved[]; name: string }>({ open: false, list: [], name: '' });
  const searchRef = useRef<HTMLInputElement>(null);
  const rowsRef = useRef<HTMLTableSectionElement>(null);
  const fbtnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const ssRef = useRef<HTMLSpanElement>(null);
  const ssBtnRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const focusAfter = useRef(false);
  const sentinel = useRef<HTMLTableRowElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canRequest = canNow(me, 'dict.request', today);
  const publication = usePublication();
  // 반려된 내 신청 항목을 바구니로 한 번 돌려받는다(F-782 · D-072 — 신청자 쪽 복원은 사전 화면 몫)
  useBasketRestore(api, me.id, canRequest, (t) => toast(t, 'info'));
  const [basket, , updateBasket] = useBasket(me.id);
  // 여는 값에는 만든 계정(by)을 함께 적는다 — 패널은 그 값으로 소유자를 판정해 다른 계정에는 변경 대상 · 복사 값 · 검색어 · 다시 신청 띠를 넘기지 않는다(TPG6F03-R4-01 · D-056)
  const [rq, setRq] = useState<PanelOpen | null>(() => (canRequest ? reqOf(loc.search, 1, me.id) : null));
  // dict.request가 없는 사용자의 상단 바 바구니(?basket=1) — 조회 전용 패널(목업 779 ~ 783줄 · BH-dictionary-192)
  const [roBasket, setRoBasket] = useState(() => !canRequest && new URLSearchParams(loc.search).get('basket') === '1');
  /** 고른 항목 — 필터로 숨어도 일괄 대상이므로 항목 값까지 들고 있는다(TP2204-07) */
  const [picked, setPicked] = useState<ReadonlyMap<string, DictSearchItem>>(() => new Map());
  /** [필터에 맞는 전체 고르기]로 고른 키 — 어느 필터(condParams)에서 골랐는지와 함께(R1-04: 지금 필터의 선택만 센다) */
  const [fullPick, setFullPick] = useState<{ sig: string; keys: ReadonlySet<string> } | null>(null);
  // 같은 값 일괄 변경 — 고른 항목 + 상세(바꿀 칸 · 지금 값은 상세 기준, BH-dictionary-069). null = 닫힘
  const [same, setSame] = useState<Array<{ it: DictSearchItem; d: DictItemDetail }> | null>(null);
  // 표 행 Tab 멈춤은 하나(목업 L-11 rove — BH-_shell-074): 초점을 받은 행 → 선택한 행 → 첫 행
  const [focusK, setFocusK] = useState<string | null>(null);
  /** 지금 열린 같은 값 창(취소 · 닫기면 null) — 문맥을 기다린 뒤 담기 전에 같은 창의 요청인지 확인한다(R1-03 · SameDialog 취소) */
  const sameOpen = useRef<object | null>(null);
  const { resolved } = useResolveSel(sel);
  // F-308: ?sel={ID} 단독 — 종류를 찾으면 ‘{종류}/{id}’로 바꿔 연다. 못 찾거나 꼴이 틀리면 ‘찾을 수 없거나 볼 권한이 없습니다’(BH-dictionary-060)
  useEffect(() => {
    if (resolved) setSel(resolved);
  }, [resolved]);
  // ?req=<종류> · ?basket=1(상단 바 바구니) — 같은 화면에서 주소가 바뀌어도 패널을 연다
  // 이 목록이 주소를 다시 쓸 때(조건 키 순서 · all=1 등) 패널을 다시 열지 않게 req · basket 값만 본다
  const reqSeen = useRef(reqSig(loc.search));
  useEffect(() => {
    if (reqSig(loc.search) === reqSeen.current) return;
    reqSeen.current = reqSig(loc.search);
    const r = canRequest ? reqOf(loc.search, Date.now(), me.id) : null;
    if (r) setRq(r);
    if (!canRequest && new URLSearchParams(loc.search).get('basket') === '1') setRoBasket(true);
  }, [loc.search, canRequest]);
  // ?cand=<후보 ID> — 후보 큐에서 전환(BH-dictionary-200)
  useCandOpen({ api, candId: canRequest ? candIdOf(loc.search) : null, onOpen: (c) => setRq({ kind: c.kind, cand: c, nonce: Date.now(), by: me.id }), toast });
  // ?redo=<문서 번호> — 반려 · 회수된 내 문서를 바구니 · 사유로 다시 채운다(목업 824 ~ 835). 처리 뒤 주소에서 redo를 지운다.
  // TP2206-02: 지금 주소의 redo 문서에 대한 응답만 반영한다 — redo가 바뀌거나 화면을 떠나면 그 요청은 취소 · 무시하고, 지울 때도 라우터의 지금 주소에서 그 redo만 지운다.
  const redoId = canRequest ? new URLSearchParams(loc.search).get('redo') : null;
  // TP2206-R1-01: 렌더 값(loc)과 effect 정리(live)는 라우터 이동 직후 · 다시 그리기 전에는 이전 화면을 가리킨다 — 반영 · 주소 변경 직전에는 라우터의 지금 위치를 읽는다
  const dataRouter = useContext(UNSAFE_DataRouterContext)?.router;
  const routerNow = useRef(() => dataRouter?.state.location ?? window.location);
  routerNow.current = () => dataRouter?.state.location ?? window.location;
  const redoPath = useRef(loc.pathname);
  redoPath.current = loc.pathname;
  useEffect(() => {
    if (!redoId) return;
    const ctl = new AbortController();
    const on = { current: true };
    // TPG6F03-R4-01: 조회를 시작한 때의 계정 epoch를 잡아 둔다 — 계정이 바뀐 뒤 온 응답은 버린다(앞 계정의 문서로 바구니 · 띠를 만들지 않는다 · D-056). 조건은 신청 패널과 같은 lateGuard 한 곳.
    const fresh = lateGuard(on);
    const path0 = redoPath.current;
    /** 라우터의 지금 위치가 이 요청을 보낸 화면(경로)과 redo 문서 그대로인가 */
    const stillMine = () => {
      const l = routerNow.current();
      return l.pathname === path0 && new URLSearchParams(l.search).get('redo') === redoId;
    };
    const clearRedo = () => {
      if (!stillMine()) return;
      const l = routerNow.current();
      const p = new URLSearchParams(l.search);
      p.delete('redo');
      const next = p.toString() ? `?${p.toString()}` : '';
      reqSeen.current = reqSig(next);
      void nav({ pathname: l.pathname, search: next, hash: l.hash }, { replace: true });
    };
    void (async () => {
      const r = await api.call('approvalsGet', { path: { id: redoId }, signal: ctl.signal }).catch((e: unknown) => {
        if (on.current) throw e;
        return null; // 취소한 요청(redo가 바뀌었거나 화면을 떠남) — 조용히 끝낸다
      });
      if (!fresh() || !r || !stillMine()) return;
      try {
        if (!r.ok) return toast(r.status === 404 || r.status === 403 ? redoMissingText(redoId) : failText(new ListError(r.status, r.error)), r.status === 404 || r.status === 403 ? 'info' : 'danger');
        const d = r.data;
        if (!canRedo(d, me.id)) return toast(redoDenyText(d), 'info');
        const cur = basketSnapshot(me.id);
        const orig = { items: redoRows(d.items, d.step === 'rejected' ? redoBanner(d).why : '', d.id), reason: d.why };
        if (redoArchives(cur, d.id, orig)) {
          const now = new Date();
          const L = addDraft(readDrafts(localStorage, me.id), `자동 보관 · ${stamp(now)}`, cur, now, newRowKey());
          // TP2206-01: 보관을 못 하면 지금 바구니 · 사유를 지우지 않는다(목업 829 ~ 831 — 보관한 뒤에만 바구니를 바꾼다)
          if (!writeDrafts(localStorage, me.id, L)) return toast('지금 바구니를 초안으로 보관하지 못해 보완 신청을 열지 않았습니다 — 저장 공간이 부족합니다. 초안을 정리한 뒤 다시 여세요', 'danger');
          toast('보완 신청을 열면서 지금 바구니는 초안으로 보관했습니다', 'info');
        }
        saveBasketNow(me.id, { ...EMPTY_BASKET, items: orig.items, reason: orig.reason });
        setRq({ kind: 'term', redo: redoBanner(d), nonce: Date.now(), by: me.id });
      } finally {
        clearRedo();
      }
    })();
    return () => {
      on.current = false;
      ctl.abort();
    };
  }, [redoId]);

  // L-2: 입력 뒤 150ms에 거른다 — 사람이 바꾼 검색은 선택 항목을 푼다(목업 input 처리)
  useEffect(() => {
    if (text === cond.q) return;
    const t = setTimeout(() => {
      // 검색어를 바꾸면 [전체 보기]는 풀린다(목업 418줄 input → showAll = false)
      setCond((c) => ({ ...c, q: text, all: undefined }));
      setSel('');
    }, 150);
    return () => clearTimeout(t);
  }, [text, cond.q]);

  // L-3: 주소 ↔ 상태. 같은 경로에서 주소가 바뀌면(링크 · 뒤로/앞으로 가기 · 주소 창) 새 주소의 q · kind · src · sel을 상태로 되살리고,
  // 상태가 바뀌면 이 목록 키만 replace로 맞춘다. 화면이 스스로 쓴 주소(wrote)는 한 번만 ‘내 것’으로 넘겨 주소 → 상태 → 주소가 돌지 않게 한다.
  const seen = useRef(loc.search);
  const wrote = useRef<string | null>(null);
  useEffect(() => {
    if (loc.search !== seen.current) {
      seen.current = loc.search;
      const mine = loc.search === wrote.current;
      wrote.current = null;
      if (!mine) {
        const r = readCond(loc.search);
        setText(r.cond.q);
        setCond(r.cond);
        setSel(r.sel);
        return;
      }
    }
    const next = writeCond(loc.search, cond, sel);
    if (next !== loc.search) {
      wrote.current = next;
      void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
    }
  }, [cond, sel, loc.pathname, loc.search, loc.hash, nav]);

  // 종류 칩의 종류별 전체 건수 + 기관 사전 건수(빈 사전 안내) — 빈 검색 limit 1
  // 칩 건수 = 필터 전 전체, 원본 폐기 포함(목업 299 · F-1068) → disc=1. 기관 사전 건수(orgEmpty)는 기본 조건 그대로.
  const countKeys: ReadonlyArray<{ kind?: DictKind; src?: DictSrc; disc?: '1' }> = [
    ...CHIPS.map(([k]) => (k ? { kind: k, disc: '1' as const } : { disc: '1' as const })),
    { src: 'org' as const },
  ];
  const counts = useQueries({
    queries: countKeys.map((k) => ({
      queryKey: ['dict', 'count', k],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const r = await api.call('dictionarySearchItems', { query: { ...k, limit: 1 }, signal });
        if (!r.ok) throw new ListError(r.status, r.error);
        return r.data.total;
      },
      retry: false,
      staleTime: 60_000,
    })),
  });
  const kindCount = (i: number) => counts[i]?.data;
  const orgEmpty = counts[CHIPS.length]?.data === 0;
  // 빈 검색 = 기관 사전 최근 변경 8건(목업 288줄 · BH-dictionary-031). 기관 사전이 비었으면 공통표준 전체(빈 사전 안내)
  const recent = isRecent(cond) && !orgEmpty;

  const listKey = ['dict', 'search', condParams(cond), recent, visit];
  const list = useInfiniteQuery<DictSearchPage, ListError>({
    queryKey: listKey,
    initialPageParam: FIRST_PAGE as PageParam,
    queryFn: async ({ pageParam, signal }) => {
      const r = await api.call('dictionarySearchItems', { query: recent ? recentQuery() : searchQuery(cond, pageParam as PageParam), signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    // D-032: 빈 검색은 nextCursor, 검색어가 있으면 page + 1 · 최근 변경은 한 쪽뿐
    getNextPageParam: (p, all, at) => nextParam(cond, p, at as PageParam, all.reduce((n, x) => n + x.items.length, 0), recent),
    placeholderData: (prev) => prev,
    retry: false,
    refetchOnWindowFocus: false,
  });
  useEffect(() => () => void qc.cancelQueries({ queryKey: ['dict', 'search'], predicate: (q) => q.queryKey[3] === visit }), [qc, visit]);

  // 머리 배지 · 빈 사전 안내 — 판 목록과 기관 출처 건수(limit 1)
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
  // 필터 팝오버 선택지 — 도메인 그룹(신청 문맥, dict.request가 없으면 도메인 그룹 목록 API(dict.view · F-984), 못 읽으면 기본 그룹 목록) · 적용 범위 시스템(시스템 목록, 못 읽으면 ‘시스템 전용만’만)
  // 문맥은 무거워(사전 단어 · 도메인 전부) 팝오버를 열었거나 주소에 그룹 조건이 있을 때만 읽는다(신청 패널과 같은 캐시)
  const dictCtx = useDictCtx(!canRequest || !(pop || cond.dg));
  const dgItems = useDomainGroups(!canRequest && (pop || !!cond.dg));
  const groups: ReadonlyArray<{ id: string; name: string }> = dictCtx?.groups ?? dgItems ?? BASE_CTX.groups ?? [];
  const systems = useQuery<Array<{ code: string; name: string }>>({
    queryKey: ['catalog', 'systems', 'dict-filter'],
    queryFn: async ({ signal }) => {
      const r = await api.call('catalogListSystems', { query: { limit: 100 }, signal });
      return r.ok ? r.data.items.map((s) => ({ code: s.code, name: s.name })) : [];
    },
    // 팝오버 · 주소 적용 범위 조건 · 받은 행에 시스템 전용 항목이 있을 때(행 배지 ‘{시스템} 전용’)
    enabled: pop || !!cond.fscope || !!list.data?.pages.some((p) => p.items.some((it) => it.scope === 'system')),
    retry: false,
    staleTime: 60_000,
  });

  const selKey = parseSel(sel);
  const detail = useQuery<DictItemDetail, ListError>({
    queryKey: ['dict', 'item', sel],
    enabled: !!selKey,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionaryGetItem', { path: { kind: selKey!.kind, id: selKey!.id }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    retry: false,
    refetchOnWindowFocus: false,
  });

  const pages = list.data?.pages;
  const first = pages?.[0];
  const rows = useMemo<DictSearchItem[]>(() => {
    const seen = new Set<string>();
    return (pages ?? []).flatMap((p) => p.items).filter((it) => (seen.has(selOf(it)) ? false : (seen.add(selOf(it)), true)));
  }, [pages]);
  // 훅은 조기 return 앞에 — 그린 기관 행을 모두 골랐는가(전체 고르기 건수 질의를 켤 때만)
  const capRows = useMemo(() => rows.slice(0, HEAD_CAP), [rows]);
  // 일괄 [삭제 담기] 설명 · 흐림 — 고른 단어 · 도메인의 참조(상세 relations)를 읽어 둔다(목업 336 ~ 337줄, BH-dictionary-076)
  const refQs = useQueries({
    queries: [...picked.values()]
      .filter((it) => it.kind === 'word' || it.kind === 'domain')
      .map((it) => ({
        queryKey: ['dict', 'item', `${it.kind}/${it.id}`],
        // TPG6F34-07: 머리 체크로 수백 건을 고르면 상세 요청이 한꺼번에 나간다 — 동시 6건으로 줄 세운다
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          detailLimit(async () => {
            const res = await api.call('dictionaryGetItem', { path: { kind: it.kind, id: it.id }, signal });
            if (!res.ok) throw new ListError(res.status, res.error);
            return res.data;
          }, signal),
        retry: false,
        refetchOnWindowFocus: false,
      })),
  });
  const refOf = new Map(refQs.flatMap((q) => (q.data ? [[`${q.data.kind}/${q.data.id}`, delBlock(q.data) !== null] as const] : [])));
  const bd = bulkDel([...picked.values()], (it) => refOf.get(`${it.kind}/${it.id}`));
  const allPickedEarly = capRows.some(pickable) && capRows.filter(pickable).every((it) => picked.has(selOf(it)));
  // [필터에 맞는 전체 n건 고르기](목업 drawBulk 330줄 · BH-dictionary-064) — 그린 행을 모두 골랐는데 필터에 맞는 기관 항목이 더 있을 때
  const orgCount = useQuery<number, ListError>({
    queryKey: ['dict', 'org-count', condParams(cond)],
    // 최근 변경 모드는 최근 결과 안에서만 고른다(목업 288 · 329줄 — TP3009-02)
    enabled: canRequest && allPickedEarly && !recent,
    queryFn: async ({ signal }) => {
      const r = await api.call('dictionarySearchItems', { query: { ...searchQuery(cond), src: 'org', limit: 1 }, signal });
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data.total;
    },
    retry: false,
  });
  const refetching = list.isPlaceholderData;
  // T-P2-103d: 결과 표는 창 가상화 — 보이는 행 + 위아래 여유분만 그린다
  const vr = useVirtualRows(rows.length, scrollRef, rowsRef, (i) => (rows[i] ? selOf(rows[i]) : undefined));
  const keysNow = rows.map(selOf);
  const tabStop = focusK && keysNow.includes(focusK) ? focusK : sel && keysNow.includes(sel) ? sel : keysNow[0];
  // F-430: 검색 조건이 바뀌면 결과 상자를 맨 위로 — 옛 스크롤 위치가 남아 새 결과 끝(이어 받기 감시 행)이 바로 보이면 내리지 않아도 다음 쪽을 받는다
  const searchSig = JSON.stringify(condParams(cond));
  const prevSig = useRef(searchSig);
  useLayoutEffect(() => {
    if (prevSig.current === searchSig) return;
    prevSig.current = searchSig;
    const sc = scrollRef.current;
    if (sc && sc.scrollTop) {
      sc.scrollTop = 0;
      sc.dispatchEvent(new Event('scroll'));
    }
  }, [searchSig]);
  // ?sel로 연(또는 고른) 항목을 받은 행에서 처음 찾았을 때 한 번 보이도록 스크롤 — 뒤 쪽에서 들어와도 찾은 그때(TP2103d-03). 찾은 뒤에는 다시 끌어오지 않는다
  const revealed = useRef<string | null>(null);
  useEffect(() => {
    if (!sel) {
      revealed.current = null;
      return;
    }
    if (!pages || revealed.current === sel) return;
    const i = rows.findIndex((it) => selOf(it) === sel);
    if (i < 0) return;
    revealed.current = sel;
    vr.reveal(i, false);
  }, [sel, pages, rows, vr]);
  const live = useLiveCount(first && !refetching ? liveText(first) : null);
  const { hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = list;

  // L-7: 표 끝 감시 행에 닿으면 다음 쪽 — 이어 받기 실패가 보이는 동안은 멈춘다([다시 시도]로만)
  useEffect(() => {
    const el = sentinel.current;
    // TP2103-R1-01: 받는 중(400 뒤 첫 쪽 다시 받기 포함)에는 감시하지 않는다 — 이어 받기가 첫 쪽 요청을 취소하고 옛 cursor를 다시 보내지 않게.
    // 받기가 끝나면 다시 감시를 걸고, 그때 표 끝이 보이면 새로 받은 쪽의 cursor로 이어 받는다
    if (!el || !hasNextPage || isFetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage({ cancelRefetch: false });
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError, fetchNextPage, rows.length]);
  // 머리 체크가 고를 앞 CAP행은 목록을 그릴 때 채운다(목업 297줄 — 앞 500행을 그림, 한 쪽이 200건이라 이어 읽는다).
  // 누른 뒤에 읽어서 고르지 않는다(TPG6F03-07). 필터가 바뀌면 조회 키가 달라 이전 응답은 이 목록에 들어오지 않는다.
  useEffect(() => {
    if (!canRequest || rows.length >= HEAD_CAP || !hasNextPage || isFetching || isFetchNextPageError) return;
    void fetchNextPage({ cancelRefetch: false });
  }, [canRequest, rows.length, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage]);

  // 지운 뒤 포커스 — 남은 조건 칩, 없으면 [필터](목업 335줄)
  useEffect(() => {
    if (!focusAfter.current) return;
    focusAfter.current = false;
    const c = headRef.current?.querySelector<HTMLElement>('[data-clear]');
    (c ?? fbtnRef.current)?.focus();
  });

  // 팝오버 · 저장한 검색: 바깥 클릭 · Esc로 닫기
  useEffect(() => {
    if (!pop && !ss.open) return;
    const onDown = (e: globalThis.MouseEvent) => {
      const t = e.target as Node;
      if (pop && !popRef.current?.contains(t) && !fbtnRef.current?.contains(t)) setPop(false);
    };
    // 저장한 검색은 목업처럼 바깥 click으로 닫는다(dictionary.html 770줄) — 키보드로 바깥 버튼을 눌러도 click이 온다.
    // click 때는 브라우저 기본 포커스 이동이 끝나 있다: 바깥 컨트롤이 포커스를 받았으면 그대로 두고,
    // 본문 · 메뉴 안에 남았으면 [저장한 검색]으로 돌린다. 메뉴 안 클릭은 노드가 지워져도 경로(composedPath)로 가린다.
    const onClick = (e: globalThis.MouseEvent) => {
      const box = ssRef.current;
      if (!ss.open || !box || e.composedPath().includes(box)) return;
      const a = document.activeElement;
      const back = !a || a === document.body || box.contains(a);
      setSs((x) => ({ ...x, open: false }));
      if (back) ssBtnRef.current?.focus();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && pop) {
        setPop(false);
        fbtnRef.current?.focus();
      }
      if (e.key === 'Escape' && ss.open) {
        setSs((x) => ({ ...x, open: false }));
        ssBtnRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [pop, ss.open]);
  useEffect(() => {
    if (pop) popRef.current?.querySelector<HTMLElement>('button')?.focus();
  }, [pop]);

  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  for (const e of [list.error, detail.error, editions.error, ...counts.map((c) => (c.error instanceof ListError ? c.error : null))]) {
    if (!e) continue;
    const r = authRedirect(e.status, e.error, here, { need: DICT_NEED, what: DICT_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  const change = (patch: Partial<Cond>) => {
    setCond((c) => ({ ...c, ...patch }));
    setSel('');
  };
  const clear = (k: ChipKey | 'all') => {
    if (k === 'q' || k === 'all') setText('');
    setCond((c) => clearKey(c, k));
    setSel('');
    focusAfter.current = true;
  };
  /** 빈 결과의 [모두 지우기] — 조건을 지우고 전체 사전(목업 322줄 · TP3009-01) */
  const clearShow = () => {
    setText('');
    setCond(clearToAll());
    setSel('');
    focusAfter.current = true;
  };
  /** [필터 초기화](목업 405줄 clearAll) — 출처 · 상태 · 팝오버 필터 · 원본 폐기를 지운다(검색어 · 종류는 둔다) */
  const resetFilters = () => change({ src: '', st: undefined, dg: undefined, fscope: undefined, fcha: undefined, since: undefined, flen: undefined, fdom: undefined, disc: undefined });
  /** 상태 칩 — 하나만, 다시 누르면 해제(목업 data-st) */
  const toggleSt = (s: (typeof ST_KEYS)[number]) => change({ st: cond.st === s ? undefined : s });
  /** 팝오버 select — 빈 값 = 전체(조건 지움) */
  const pick = (k: 'dg' | 'fscope' | 'fcha' | 'flen', v: string) => change({ [k]: v || undefined });
  /** 출처 칩 — 켜고 끔. 둘 다 끄려 하면 그대로 두고 알림(목업 349줄) */
  const toggleSrc = (s: DictSrc) => {
    const on = !cond.src || cond.src === s;
    if (!on) return change({ src: '' });
    if (cond.src === s) {
      toast('출처는 하나 이상 골라야 합니다', 'info');
      return;
    }
    change({ src: s === 'common' ? 'org' : 'common' });
  };
  const open = (it: { kind: DictKind; id: string; pendingDoc?: string | null }) => {
    // 승인 전 새 이름은 상세가 없다 — 그 결재 문서로
    if (isNew(it)) return void (it.pendingDoc && nav(`/approvals?doc=${encodeURIComponent(it.pendingDoc)}`));
    setSel(selOf(it));
  };

  // 바구니 · 신청(PN-12 · MD-13 · MD-16)
  const cols = COLS + (canRequest ? 1 : 0);
  const openReq = (kind: FormKind = 'term', first = false) => setRq({ kind, nonce: Date.now(), by: me.id, ...(first ? { first } : {}) });
  const closeReq = () => {
    setRq(null);
    setRoBasket(false);
    const p = new URLSearchParams(loc.search);
    if (p.has('req') || p.has('basket') || p.has('cand')) {
      p.delete('req');
      p.delete('cand');
      p.delete('basket');
      const next = p.toString() ? `?${p.toString()}` : '';
      reqSeen.current = reqSig(next);
      void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
    }
    document.getElementById('b-req')?.focus();
  };
  const drawnPickable = capRows.filter(pickable).map(selOf);
  const allPicked = drawnPickable.length > 0 && drawnPickable.every((k) => picked.has(k));

  const somePicked = drawnPickable.some((k) => picked.has(k));
  const pickedItems = [...picked.values()];
  const shownKeys = new Set(rows.map(selOf));
  const hiddenPicked = pickedItems.filter((it) => !shownKeys.has(selOf(it))).length;
  const togglePick = (it: DictSearchItem, on: boolean) =>
    setPicked((x) => {
      const n = new Map(x);
      if (on) n.set(selOf(it), it);
      else n.delete(selOf(it));
      return n;
    });
  /**
   * 머리 체크(목업 L-10 · CAP 500 — 326 ~ 328줄): **지금 그려진** 앞 500행 중 고를 수 있는 것만 고른다 — 보지 않은 행을 읽어 고르지 않는다.
   * 나머지는 [필터에 맞는 전체 n건 고르기]로 따로. 풀 때는 받은 행 전부 + 이 필터에서 [전체 고르기]로 고른 것까지 푼다.
   */
  const pickAll = (on: boolean) => {
    const sig = fullSig(cond);
    setPicked((x) => {
      const n = new Map(x);
      if (on) for (const it of capRows.filter(pickable)) n.set(selOf(it), it);
      else {
        for (const it of rows) n.delete(selOf(it));
        if (fullPick && fullPick.sig === sig) for (const k of fullPick.keys) n.delete(k);
      }
      return n;
    });
  };
  const allOrg = orgCount.data ?? 0;
  // 지금 필터에 맞는 선택만 센다 — 그린 행 중 고른 것 + 이 필터에서 [전체 고르기]로 고른 것(다른 필터에서 고른 항목은 빼고, R1-04)
  // F-384: [전체 고르기]는 출처를 기관으로 둔 실제 검색 조건으로 받으므로, 출처만 다른 필터(전체 ↔ 기관)는 같은 결과 키 — 서명도 그 조건으로
  const condSig = fullSig(cond);
  const inFilterPicked = new Set(drawnPickable.filter((k) => picked.has(k)));
  if (fullPick && fullPick.sig === condSig) for (const k of fullPick.keys) if (picked.has(k)) inFilterPicked.add(k);
  const pickAllFiltered = async () => {
    const got: DictSearchItem[] = [];
    let at: PageParam = FIRST_PAGE;
    const oc: Cond = { ...cond, src: 'org' };
    let more = false;
    // 검색 계약 상한(SEARCH_OFFSET_MAX = 10,000건)까지 이어 받는다 — 쪽 수로 끊지 않는다
    for (;;) {
      const r = await api.call('dictionarySearchItems', { query: searchQuery(oc, at) });
      if (!r.ok) return toast(failText(new ListError(r.status, r.error)), 'danger');
      got.push(...r.data.items);
      const nx = nextParam(oc, r.data, at, got.length);
      more = !!nx || r.data.totalCapped === true || got.length < r.data.total;
      if (!nx || got.length >= SEARCH_OFFSET_MAX) break;
      at = nx;
    }
    const capped = got.length >= SEARCH_OFFSET_MAX && more;
    const take = got.slice(0, SEARCH_OFFSET_MAX).filter(pickable);
    setPicked((x) => {
      const n = new Map(x);
      for (const it of take) n.set(selOf(it), it);
      return n;
    });
    setFullPick({ sig: condSig, keys: new Set(take.map(selOf)) });
    toast(
      capped
        ? `앞 ${SEARCH_OFFSET_MAX.toLocaleString('en-US')}건만 골랐습니다 — 필터에 맞는 기관 항목이 검색 상한보다 많습니다. 조건을 좁혀 나머지를 고르세요`
        : `필터에 맞는 기관 항목 ${take.length.toLocaleString('en-US')}건을 골랐습니다 — 화면에 그리지 않은 항목도 포함됩니다`,
      'info',
    );
  };
  /**
   * 사용 중지 · 삭제 담기(목업 basketAct 524줄) — 기관 항목만, 같은 항목은 건너뜀. 일괄은 항목 상세를 읽어
   * 진행 중 신청이 있는 항목 · (삭제) 참조가 남은 단어 · 도메인을 빼고 이유를 알린다(TP2204-08 · BH-dictionary-061 · 097)
   */
  const basketAct = async (items: ReadonlyArray<Pick<DictSearchItem, 'id' | 'kind' | 'name' | 'ver' | 'src'>>, op: 'retire' | 'delete', bulk: boolean) => {
    const org = items.filter((x) => x.src === 'org');
    const why: string[] = [];
    let ok = org;
    if (bulk) {
      const details: Array<DictItemDetail | null> = [];
      for (let i = 0; i < org.length; i += 10) {
        const part = await Promise.all(org.slice(i, i + 10).map(async (d) => {
          const r = await api.call('dictionaryGetItem', { path: { kind: d.kind, id: d.id } });
          return r.ok ? r.data : null;
        }));
        details.push(...part);
      }
      ok = org.filter((d, i) => {
        const x = details[i];
        if (!x) {
          // 상세를 못 읽으면 진행 중 신청 · 참조를 확인할 수 없다 — 담지 않고 이유와 함께 뺀다(R1-05)
          why.push(`${d.name}: 확인 실패`);
          return false;
        }
        const pend = x.pending[0];
        if (pend) {
          why.push(`${d.name}: ${pendingDoc(pend) ?? '다른 신청'} 진행 중`);
          return false;
        }
        const blockWhy = op === 'delete' ? delBlock(x) : null;
        if (blockWhy) {
          why.push(`${d.name}: ${blockWhy}`);
          return false;
        }
        return true;
      });
    }
    let res = { added: 0, skipped: 0 };
    updateBasket((cur) => {
      const r = addRows({ ...cur, id: cur.id ?? newRowKey() }, ok.map((d) => opRow(d, op)));
      res = r;
      return r.basket;
    });
    if (bulk) setPicked(new Map());
    openReq();
    const label = op === 'retire' ? '사용 중지' : '삭제';
    const out = items.length - ok.length;
    toast(`${label} ${res.added}건을 바구니에 담았습니다${res.skipped ? ` · 이미 담긴 ${res.skipped}건 제외` : ''}${out ? ` · 담을 수 없는 ${out}건 제외(${why.length ? why.join(' · ') : '공통'})` : ''} — 사유를 적으세요`, 'info');
  };
  /** [변경 담기] — 하나면 변경 폼, 여럿이면 직접 등록 표(값이 서로 다르므로) */
  const bulkChg = async () => {
    const L = pickedItems;
    if (L.length > 1) return void nav(gridHref(L));
    const it = L[0];
    if (!it) return;
    const r = await api.call('dictionaryGetItem', { path: { kind: it.kind, id: it.id } });
    if (!r.ok) return toast(failText(new ListError(r.status, r.error)), 'danger');
    setPicked(new Map());
    setRq({ kind: formKind(it.kind), chg: r.data, nonce: Date.now(), by: me.id });
  };
  /** [같은 값 일괄 변경…] — 고른 항목 상세를 읽고 공통 칸이 있으면 창을 연다. 하나라도 못 읽으면 열지 않는다(지금 값을 모르면 바꿀 수 없다) */
  const openSame = async () => {
    const L = pickedItems;
    const got: Array<{ it: DictSearchItem; d: DictItemDetail }> = [];
    for (let i = 0; i < L.length; i += 10) {
      const part = await Promise.all(
        L.slice(i, i + 10).map(async (it) => {
          const r = await api.call('dictionaryGetItem', { path: { kind: it.kind, id: it.id } });
          return r.ok ? { it, d: r.data } : null;
        }),
      );
      for (const x of part) {
        if (!x) return toast('고른 항목의 지금 값을 읽지 못했습니다 — 다시 시도하세요', 'danger');
        got.push(x);
      }
    }
    if (!sameFieldsOf(got.map((x) => x.d)).length) return toast('고른 항목에 공통으로 바꿀 수 있는 칸이 없습니다 — 종류를 맞춰 고르세요', 'info');
    sameOpen.current = got;
    setSame(got);
  };
  const closeSame = () => {
    sameOpen.current = null;
    setSame(null);
  };
  const applySame = async (f: string, list: Array<{ it: DictSearchItem; cur: string; next: string }>) => {
    let n = 0;
    let skip = 0;
    const mine = sameOpen.current;
    // 도메인그룹을 바꾸면 고른 그룹 id도 싣는다(after.groupId — F-398 · TP3009-04). 문맥을 못 읽으면 기본 그룹
    const gs = f === '도메인그룹' ? groupsOf(await ensureDictCtx(qc, api)).groups : [];
    // 기다리는 사이 [취소] · 닫기 · 다른 창이면 담지 않는다(SameDialog 취소 = 바구니 그대로 — R1-03)
    if (!mine || sameOpen.current !== mine) return;
    updateBasket((now) => {
      let b: Basket = { ...now, id: now.id ?? newRowKey() };
      n = 0;
      skip = 0;
      for (const { it, cur, next } of list) {
        if (b.items.some((x) => x.id === it.id && x.op !== 'change')) {
          skip++;
          continue;
        }
        b = addRows(b, [withGroupId(opRow(it, 'change', { [f]: [cur, next] }), gs)]).basket;
        n++;
      }
      return b;
    });
    closeSame();
    setPicked(new Map());
    openReq();
    toast(`${f}${eulReul(f)} ${n}건 바꾸는 변경을 바구니에 담았습니다${skip ? ` · 사용 중지 · 삭제로 담긴 ${skip}건 제외` : ''}`, 'success');
  };
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const r = rows[0];
    // TP2103d-04: 결과 행을 보여 줄 수 없는 오류(첫 쪽 실패)에서만 막는다 — 이어 받기 실패면 받은 행으로 이동 · 열기
    if (!r || (list.isError && !list.isFetchNextPageError)) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      vr.reveal(0, true);
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      open(r);
    }
  };
  // ↓ · ↑ · Home · End — 가상화로 그 행이 DOM에 없으면 보이도록 스크롤해 그린 뒤 포커스
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, it: DictSearchItem, i: number) => {
    const to = e.key === 'ArrowDown' ? (i + 1 < rows.length ? i + 1 : -1) : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : -1;
    if (e.key === 'Enter') {
      e.preventDefault();
      open(it);
    } else if (to >= 0) {
      e.preventDefault();
      vr.reveal(to, true);
    }
  };

  // 저장한 검색
  const ssOpen = () => setSs((x) => ({ open: !x.open, list: loadSaved(localStorage, me.id), name: '' }));
  const ssSave = () => {
    const L = addSaved(ss.list, ss.name, cond, new Date());
    storeSaved(localStorage, me.id, L);
    setSs((x) => ({ ...x, list: L, name: '' }));
    const nm = L[0]!.name;
    toast(`검색 ‘${nm}’${eulReul(nm)} 저장했습니다`, 'success');
  };
  const ssApply = (s: Saved) => {
    const c = readCond(`?${new URLSearchParams(s.c).toString()}`).cond;
    setText(c.q);
    setCond(c);
    setSel('');
    setSs((x) => ({ ...x, open: false }));
  };
  const ssDel = (i: number) => {
    const L = removeSaved(ss.list, i);
    storeSaved(localStorage, me.id, L);
    setSs((x) => ({ ...x, list: L }));
  };
  const ssLink = (s: Saved) => {
    void navigator.clipboard?.writeText(savedLink(window.location.origin, loc.pathname, s.c)).catch(() => undefined);
    toast('검색 링크를 복사했습니다 — 같은 조건으로 열립니다', 'success');
  };

  const q = cond.q.trim();
  const groupName = Object.fromEntries(groups.map((g) => [g.id, g.name]));
  const sysName = Object.fromEntries((systems.data ?? []).map((s) => [s.code, s.name]));
  const fchips = condChips(cond, { groups: groupName, systems: sysName });
  const fN = filterCount(cond);
  // 제정 차수 선택지(목업 238줄 — 사전에 있는 차수) — 공통표준 판의 차수 + 받은 행의 제정 차수 + 지금 고른 차수
  const fchaOpts = [
    ...new Set([...(editions.data?.items ?? []).map((e) => e.round), ...rows.map((it) => Number(/^(\d+)/.exec(it.enactRound ?? '')?.[1] ?? 0)), ...(cond.fcha ? [Number(cond.fcha)] : [])].filter((n) => n > 0)),
  ].sort((a, b) => a - b);
  // 최근 변경은 받은 행 수(목업 313줄 L.length — 8건), 그 밖은 응답 total
  const ct = first && !refetching ? (recent ? { count: `${rows.length}건`, cap: null } : countText(first)) : null;
  const ctx = !condCount(cond) && orgEmpty ? '기관 사전이 비어 있어 공통표준만 보입니다' : contextText(cond, first?.mode ?? 'all');
  const note = wordsNote(q);
  const cur = editions.data?.items.find((e) => e.current) ?? editions.data?.items[0];

  let body: ReactNode;
  if (list.isError && !list.isFetchNextPageError) body = <FailRow error={list.error} cols={cols} onRetry={() => void list.refetch()} />;
  else if (!pages) body = <Skeleton cols={cols} />;
  else if (rows.length === 0)
    body = (
      <tr className="er none">
        <td colSpan={cols} className="u-tc" style={{ padding: 40 }}>
          {q ? (
            <>
              <span className="et">‘{q}’에 맞는 표준이 없습니다</span>
              <div className="caption muted u-mb-8">필터를 지우고 다시 찾거나, 없으면 등록 신청하세요.</div>
              {canRequest ? (
                <>
                  <button className="btn sm primary" type="button" id="req-q" onClick={() => setRq({ kind: 'term', name: q, nonce: Date.now(), by: me.id })}>
                    ‘{q}’ 등록 신청
                  </button>{' '}
                </>
              ) : null}
            </>
          ) : condCount(cond) ? (
            <span className="et">필터에 맞는 항목이 없습니다</span>
          ) : (
            <span className="et">아직 사전 항목이 없습니다</span>
          )}
          {condCount(cond) ? (
            <button className="btn sm ghost" type="button" id="clr" onClick={clearShow}>
              모두 지우기
            </button>
          ) : null}
        </td>
      </tr>
    );
  else
    body = (
      <>
        {vr.segs.map((s) => {
          if ('pad' in s)
            return (
              <tr key={s.cls} className={`vpad ${s.cls}`} aria-hidden="true">
                <td colSpan={cols} style={{ height: s.pad * vr.rowH, padding: 0, border: 0 }} />
              </tr>
            );
          const i = s.row;
          const it = rows[i]!;
          const m = matchNote(it, q);
          const fn = forbidNote(it);
          const uv = useView(it);
          const k = selOf(it);
          return (
            <tr key={k} className={sel === k ? 'click sel' : 'click'} data-id={k} aria-rowindex={i + 2} tabIndex={k === tabStop ? 0 : -1} aria-selected={sel === k} onFocus={(e) => e.target === e.currentTarget && setFocusK(k)} onClick={() => open(it)} onKeyDown={(e) => onRowKey(e, it, i)}>
              {canRequest ? (
                <td className="ck" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    data-ck={k}
                    aria-label={`${it.name} 선택`}
                    checked={picked.has(k)}
                    disabled={!pickable(it)}
                    title={pickable(it) ? undefined : pickWhy(it)}
                    onKeyDown={(e) => e.stopPropagation()}
                    onChange={(e) => togglePick(it, e.target.checked)}
                  />
                </td>
              ) : null}
              <td>
                {it.pendingMine ? (
                  <>
                    <span className="badge b-info">내 신청</span>{' '}
                  </>
                ) : null}
                <span className={lifeOf(it).c}>{lifeOf(it).t}</span>
                {it.pending && !isNew(it) ? (
                  <>
                    {' '}
                    <span className="caption muted">신청 중</span>
                  </>
                ) : null}
              </td>
              <td>
                {DICT_KIND_NAME[it.kind]}
                {it.scope === 'system' && it.targetSystem ? (
                  <>
                    {' '}
                    <span className="badge">{sysName[it.targetSystem] ?? it.targetSystem} 전용</span>
                  </>
                ) : null}
              </td>
              <td>
                <span className="muted">{DICT_SRC_NAME[it.src]}</span>
              </td>
              <td>
                <b>
                  <Marked text={it.name} q={q} />
                </b>
                {fn ? <span className="mt">금칙어: {it.forbidHit}</span> : m ? <span className="mt">{m}</span> : null}
                {fn ? (
                  <>
                    {' '}
                    <span className="caption u-danger">{fn}</span>
                  </>
                ) : null}
              </td>
              <td className="mono">
                <Marked text={it.abbr} q={q} />
              </td>
              <td className="mono">{(it as DictSearchItem & { domainFormat?: string }).domainFormat ?? it.domainName ?? ''}</td>
              {/* 영문명·설명 열(목업 318줄 it.eng · F-814 · BH-dictionary-213) — 영문명만, 없으면 빈 칸 */}
              <td>{it.eng}</td>
              <td className="mono">V{it.ver}</td>
              <td className="mono">{ymdOf(it.updatedAt)}</td>
              <td>
                <span className={uv.cls}>{uv.text}</span>
              </td>
            </tr>
          );
        })}
        {list.isFetchNextPageError ? <FailRow error={list.error} cols={cols} onRetry={() => retryNextPage(qc, listKey, list.error, list.fetchNextPage)} /> : null}
        {list.hasNextPage ? (
          <tr ref={sentinel} className="more" aria-hidden="true">
            <td colSpan={cols} className="caption muted u-tc">
              {list.isFetchingNextPage ? '불러오는 중' : ''}
            </td>
          </tr>
        ) : null}
      </>
    );

  return (
    <>
      <div className="page-header">
        <h1>표준 사전</h1>
        <span className="badge" id="dictver">
          {editions.data ? headBadge(editions.data.items) + orgRoundText(publication.data) : ''}
        </span>
        <div className="actions">
          <PublishButton />
          {/* [내려받기 ▾] 편집용 엑셀 · 빈 양식 — dict.view(역할 전원, T-P3-107 · 07 E1) */}
          <DownloadMenu cond={cond} />
          <MoreMenu />
          {canRequest ? (
            <button className="btn primary" type="button" id="b-req" aria-expanded={!!rq} onClick={() => openReq('term', true)}>
              <Icon name="basket" />
              바구니 · 신청
              {basket.items.length ? (
                <span className="fcount" id="bk-n">
                  {basket.items.length}
                </span>
              ) : null}
            </button>
          ) : null}
        </div>
      </div>
      {/* 사전 화면 탭 줄 + 화면 안내(BH-_shell-053 · 056) */}
      <DictTabs />
      {orgEmpty && cur ? (
        <div className="pad u-pb-0">
          <div className="banner info">
            <i data-ic="info">
              <Icon name="info" size={14} />
            </i>
            <div className="grow">
              <b>기관 사전이 비어 있습니다</b> — 공통표준 {cur.round}차({cur.ver}) 전체 {(cur.words + cur.terms + cur.entityTerms + cur.domains + cur.codes).toLocaleString('en-US')}건(단어 · 용어 · 도메인 · 행정표준코드)은 바로 검색해 쓸 수 있습니다. 기관 단어·용어는 엑셀 초기 적재나 등록 신청으로 시작하세요.
            </div>
            <Link className="btn sm primary" to="/excel-import?mode=init">
              엑셀로 초기 적재
            </Link>
          </div>
        </div>
      ) : null}
      <div className="page-body">
        <div className="main">
          <div className="toolbar">
            <div className="search" style={{ flexBasis: 320 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input ref={searchRef} className="input" id="q" placeholder="이름·약어·초성 검색" aria-label="사전 검색" aria-describedby="q-help" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onSearchKey} />
            </div>
            <button className="btn ghost sm u-w-28 u-p-0" type="button" id="q-help-b" aria-label="검색 도움말" title={HELP} onClick={() => toast(HELP, 'info')}>
              <Icon name="info" size={14} />
            </button>
            <span className="sr-only" id="q-help">
              이름, 영문약어, 영문명, 이음동의어, 금칙어, 과거 이름, 초성으로 찾습니다
            </span>
            <span className="seg" id="kind-chips" role="group" aria-label="종류">
              {CHIPS.map(([k, l], i) => (
                <button key={k || 'all'} type="button" className={cond.kind === k ? 'on' : ''} aria-pressed={cond.kind === k} data-kind={k} onClick={() => change({ kind: k })}>
                  {l} <span className="num muted">{kindCount(i)?.toLocaleString('en-US') ?? ''}</span>
                </button>
              ))}
            </span>
            <span className="u-rel">
              <button ref={fbtnRef} className="btn" type="button" id="f-btn" aria-haspopup="dialog" aria-expanded={pop} aria-controls="f-pop" onClick={() => setPop((x) => !x)}>
                <i data-ic="filter">
                  <Icon name="filter" />
                </i>
                필터
                {fN ? <span className="fcount" id="f-n">{fN}</span> : null}
              </button>
              <div
                ref={popRef}
                className={pop ? 'menu fpop open' : 'menu fpop'}
                id="f-pop"
                role="dialog"
                aria-label="상세 필터"
                onBlur={(e) => {
                  const to = e.relatedTarget as Node | null;
                  if (to && !popRef.current?.contains(to) && to !== fbtnRef.current) setPop(false);
                }}
              >
                <div className="frow">
                  <span className="fl">출처</span>
                  <span className="fv">
                    {(['common', 'org'] as const).map((s) => {
                      const on = !cond.src || cond.src === s;
                      return (
                        <button key={s} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} data-src={DICT_SRC_NAME[s]} onClick={() => toggleSrc(s)}>
                          {DICT_SRC_NAME[s]}
                        </button>
                      );
                    })}
                  </span>
                </div>
                <div className="frow">
                  <span className="fl">상태</span>
                  <span className="fv">
                    {ST_KEYS.map((s) => (
                      <button key={s} type="button" className={cond.st === s ? 'chip on' : 'chip'} aria-pressed={cond.st === s} data-st={s} onClick={() => toggleSt(s)}>
                        {ST_LABEL[s]}
                      </button>
                    ))}
                  </span>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="dg">
                    도메인 그룹
                  </label>
                  <select className="input" id="dg" value={cond.dg ?? ''} onChange={(e) => pick('dg', e.target.value)}>
                    <option value="">전체</option>
                    {groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                    {cond.dg && !groupName[cond.dg] ? <option value={cond.dg}>{cond.dg}</option> : null}
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="fscope">
                    적용 범위
                  </label>
                  <select className="input" id="fscope" value={cond.fscope ?? ''} onChange={(e) => pick('fscope', e.target.value)}>
                    <option value="">전체</option>
                    {(systems.data ?? []).map((s) => (
                      <option key={s.code} value={s.code}>
                        {fscopeText(s.code, sysName)}
                      </option>
                    ))}
                    {cond.fscope && cond.fscope !== 'only-sys' && !sysName[cond.fscope] ? <option value={cond.fscope}>{fscopeText(cond.fscope)}</option> : null}
                    <option value="only-sys">{fscopeText('only-sys')}</option>
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="fcha">
                    제정 차수
                  </label>
                  <select className="input" id="fcha" value={cond.fcha ?? ''} onChange={(e) => pick('fcha', e.target.value)}>
                    <option value="">전체</option>
                    {fchaOpts.map((n) => (
                      <option key={n} value={String(n)}>
                        {fchaText(n)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="since">
                    변경일
                  </label>
                  <select className="input" id="since" value={cond.since ?? ''} onChange={(e) => change({ since: e.target.value === '7' || e.target.value === '30' ? e.target.value : undefined })}>
                    <option value="">전체</option>
                    {SINCE_OPTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="flen">
                    길이
                  </label>
                  <select className="input" id="flen" value={cond.flen ?? ''} onChange={(e) => pick('flen', e.target.value)}>
                    <option value="">전체</option>
                    {FLEN_OPTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="frow">
                  <label className="fl" htmlFor="fdom">
                    도메인 연결
                  </label>
                  <select className="input" id="fdom" value={cond.fdom ?? ''} onChange={(e) => change({ fdom: e.target.value === 'y' || e.target.value === 'n' ? e.target.value : undefined })}>
                    <option value="">전체</option>
                    {FDOM_OPTS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="frow">
                  <span className="fl" />
                  <label className="flex u-gap-8">
                    <input type="checkbox" id="fdisc" checked={!!cond.disc} onChange={(e) => change({ disc: e.target.checked || undefined })} /> 원본 폐기 포함
                  </label>
                </div>
                <div className="ffoot">
                  <button className="btn ghost sm" type="button" id="f-reset" onClick={resetFilters}>
                    필터 초기화
                  </button>
                  <span className="grow" />
                  <button
                    className="btn primary sm"
                    type="button"
                    id="f-done"
                    onClick={() => {
                      setPop(false);
                      fbtnRef.current?.focus();
                    }}
                  >
                    닫기
                  </button>
                </div>
              </div>
            </span>
            <span className="u-rel" ref={ssRef}>
              <button ref={ssBtnRef} className="btn" type="button" id="ss-btn" aria-haspopup="true" aria-expanded={ss.open} onClick={ssOpen}>
                <i data-ic="star">
                  <Icon name="star" />
                </i>
                저장한 검색
              </button>
              <div className={ss.open ? 'menu ssmenu open' : 'menu ssmenu'} id="ss-menu" role="menu" hidden={!ss.open}>
                {ss.list.map((s, i) => (
                  <div className="mi" key={`${i}-${s.name}`}>
                    <button className="btn ghost sm grow u-tl" type="button" data-ss={i} onClick={() => ssApply(s)}>
                      {s.name}
                      <span className="caption muted"> · {Object.keys(s.c).length}개 조건</span>
                    </button>
                    <button className="btn ghost sm" type="button" aria-label={`${s.name} 링크 복사`} onClick={() => ssLink(s)}>
                      링크
                    </button>
                    <button className="btn ghost sm" type="button" aria-label={`${s.name} 지우기`} onClick={() => ssDel(i)}>
                      지우기
                    </button>
                  </div>
                ))}
                <div className="ffoot u-p-8">
                  <input className="input" id="ss-name" placeholder="지금 조건 이름" aria-label="저장할 검색 이름" disabled={!condCount(cond)} value={ss.name} onChange={(e) => setSs((x) => ({ ...x, name: e.target.value }))} />
                  <button className="btn sm primary" type="button" id="ss-add" disabled={!condCount(cond)} title={condCount(cond) ? undefined : '저장할 조건이 없습니다'} onClick={ssSave}>
                    저장
                  </button>
                </div>
              </div>
            </span>
          </div>
          <div className="listhead" id="lh" ref={headRef}>
            {ct ? <b className="u-fg">{ct.count}</b> : <b className="u-fg">{list.isFetching ? '불러오는 중' : ''}</b>} ·{' '}
            {recent ? (
              <>
                검색어가 없어 <b>기관 사전 최근 변경</b>을 보여 줍니다{' '}
                <button className="btn ghost sm" type="button" id="show-all" onClick={() => change({ all: true })}>
                  전체 보기
                </button>
              </>
            ) : (
              ctx
            )}
            {ct?.cap ? (
              <>
                {' · '}
                <b>{ct.cap}</b>
              </>
            ) : null}
            {note ? <span className="caption muted"> · {note}</span> : null}{' '}
            {fchips.length ? (
              <span className="fchips">
                {fchips.map(([k, l]) => (
                  <button key={k} type="button" className="fchip" data-clear={k} aria-label={`${l} 필터 지우기`} onClick={() => clear(k)}>
                    {l}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                ))}
                <button type="button" className="btn ghost sm" data-clear="all" onClick={() => clear('all')}>
                  모두 지우기
                </button>
              </span>
            ) : null}{' '}
            <span className="grow" /> <kbd>↑</kbd>
            <kbd>↓</kbd> 이동 <kbd>Enter</kbd> 열기
          </div>
          <div className="sr-only" role="status">
            {live}
          </div>
          {canRequest && picked.size ? (
            <div className="bulkbar" id="bulk" role="region" aria-label="선택한 항목 일괄 처리">
              <b id="bulk-n">{picked.size}건 선택{hiddenPicked ? `(필터로 숨은 ${hiddenPicked}건 포함)` : ''}</b>
              {!recent && allPicked && allOrg > inFilterPicked.size && inFilterPicked.size < SEARCH_OFFSET_MAX ? (
                <button className="btn ghost sm" type="button" id="bk-allf" onClick={() => void pickAllFiltered()}>
                  필터에 맞는 전체 {allOrg.toLocaleString('en-US')}건 고르기
                </button>
              ) : null}
              <span className="caption muted">기관 항목만 고를 수 있습니다 · 진행 중 신청이 있는 항목은 제외</span>
              <span className="grow" />
              <button className="btn sm" type="button" id="bk-grid" onClick={() => void nav(gridHref(pickedItems))}>
                표에서 고치기
              </button>
              <button className="btn sm" type="button" id="bk-chg" onClick={() => void bulkChg()}>
                변경 담기
              </button>
              <button className="btn sm" type="button" id="bk-same" onClick={() => void openSame()}>
                같은 값 일괄 변경…
              </button>
              <button className="btn sm" type="button" id="bk-unuse" onClick={() => void basketAct(pickedItems.filter((x) => x.status === 'active'), 'retire', true)}>
                사용 중지 담기
              </button>
              <button className="btn sm" type="button" id="bk-del" disabled={bd.disabled} title={bd.title || undefined} onClick={() => void basketAct(pickedItems, 'delete', true)}>
                삭제 담기
              </button>
              <button className="btn ghost sm" type="button" id="bk-clear" onClick={() => setPicked(new Map())}>
                선택 해제
              </button>
            </div>
          ) : null}
          <div className="scroll" ref={scrollRef} style={{ position: 'relative', overflowAnchor: 'none' }}>
            <table className="tbl" aria-rowcount={rows.length ? Math.max(first?.total ?? 0, rows.length) + 1 : undefined}>
              <thead>
                <tr aria-rowindex={1}>
                  {canRequest ? (
                    <th className="ck">
                      <input
                        type="checkbox"
                        id="ck-all"
                        aria-label="보이는 기관 항목 모두 선택"
                        ref={(el) => {
                          if (el) el.indeterminate = !allPicked && somePicked;
                        }}
                        checked={allPicked}
                        disabled={!drawnPickable.length}
                        onChange={(e) => pickAll(e.target.checked)}
                      />
                    </th>
                  ) : null}
                  <th>상태</th>
                  <th>종류</th>
                  <th>출처</th>
                  <th>이름</th>
                  <th>영문약어</th>
                  <th>도메인 / 형식</th>
                  <th>영문명·설명</th>
                  <th>버전</th>
                  <th>변경일</th>
                  <th>사용 여부</th>
                </tr>
              </thead>
              <tbody id="rows" ref={rowsRef} data-loaded={rows.length} onFocus={vr.onFocus} onBlur={vr.onBlur}>
                {body}
              </tbody>
            </table>
          </div>
        </div>
        {rq && canRequest ? (
          <RequestPanel uid={me.id} canLink={canNow(me, 'cand.decide', today)} open={rq} onClose={closeReq} />
        ) : sel && (selKey || !isBareSel(sel) || resolved === null) ? (
          <DetailPanel
            sel={sel}
            known={!!selKey}
            q={detail}
            canRequest={canRequest}
            canPurge={canNow(me, 'dict.purge', today)}
            onClose={() => setSel('')}
            onGo={(r) => open(r)}
            onAct={(d, op) => void basketAct([d], op, false)}
            onChg={(d) => setRq({ kind: formKind(d.kind), chg: d, nonce: Date.now(), by: me.id })}
            onCopy={(d) => setRq({ kind: formKind(d.kind), copy: d, nonce: Date.now(), by: me.id })}
          />
        ) : null}
        {!canRequest && roBasket ? <ReadOnlyBasket uid={me.id} onClose={closeReq} /> : null}
        {same ? <SameDialog items={same} onClose={closeSame} onApply={(f, l) => void applySame(f, l)} /> : null}
      </div>
    </>
  );
}

const TABS = (d: DictItemDetail, relN: number): TabDef[] => [
  { id: 'hist', label: `이력 ${d.history.length}` },
  { id: 'rel', label: `연관 ${relN}` },
  { id: 'use', label: `사용처 ${usageCount(d)}` },
  { id: 'req', label: `진행 중 신청 ${d.pending.length}` },
];

/**
 * 이력 탭(MD-23 · ST-R10) — 판마다 한 줄(목업 dictionary.html 377 .tl .ev): 버전 · 변경 배지 · 시각, 처리자 · 결재 문서 링크, 바뀐 칸 이전 → 이후 표.
 * 항목 모양 읽기 · 칸 이름 · 빈 값 표시는 변경 내역 화면과 같은 규칙(dict-history fromDetailHistory · toRow)
 */
/** 용어 삭제 영향 본문(목업 termImpactHtml 522줄) — 작업본 · 결재 중 · 확정본 n + 앞 5개, 그리고 처리 안내 */
function TermImpactBody({ name, im }: { name: string; im: TermImpact }) {
  const line = (t: string, p: TermImpact['work']) => <div className={p.n ? 'u-mt-4' : 'u-mt-4 muted'}>{impactLine(t, p)}</div>;
  return (
    <>
      <div>
        용어 ‘{name}’{eulReul(name)} 모델에서 씁니다. 삭제가 승인되면:
      </div>
      {line('작업본', im.work)}
      {line('결재 중', im.review)}
      {line('확정본', im.conf)}
      <div className="caption muted u-mt-8">
        작업본은 일괄로 고치지 않고 <b>표준 연결 끊김(재검토)</b>으로 판정됩니다 — 표준 맞추기에서 다른 용어로 다시 연결하거나 예외로 둡니다. 결재 중 문서는 결재함에 경고가 뜨고, 확정본은 당시 표준 그대로 남습니다.
      </div>
    </>
  );
}

/** 사용처 탭에 보이는 줄 수(목업 8곳) */
const USAGE_ROWS = 8;
/** 볼 수 있는 사용처 전체 수 — 상세의 목록(usages)은 50건까지만 온다 */
const usageCount = (d: DictItemDetail): number => d.usageTotal ?? d.usages.length;

/** 사용처 탭(목업 dictionary.html 345 ~ 351 usageHtml · BH-dictionary-215) — 위치(영역 › 엔터티) · 컬럼, 영역을 누르면 그 엔터티로 */
function UsageList({ d }: { d: DictItemDetail }) {
  if (!d.usages.length) return <div className="caption muted">저장된 작업 모델에서 쓰지 않습니다(안 씀).</div>;
  const n = usageCount(d);
  const shown = d.usages.slice(0, USAGE_ROWS);
  return (
    <>
      <div className="caption muted">사용처 {n}곳</div>
      <table className="tbl">
        <thead>
          <tr>
            <th>위치</th>
            <th>컬럼</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((u) => (
            <tr key={`${u.areaId}:${u.ver}:${u.kind}:${u.entityId}:${u.itemId}`}>
              <td className="wrap">
                <Link to={`/model?area=${encodeURIComponent(u.areaId)}&focus=${encodeURIComponent(u.entityId)}`}>{u.areaName}</Link> › {u.entityName || '이름 없음'}
              </td>
              <td className="mono">{u.phys || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {n > shown.length ? <div className="caption muted">… {n - shown.length}곳 더</div> : null}
    </>
  );
}

function HistTimeline({ d }: { d: DictItemDetail }) {
  const api = useApi();
  const toast = useToast();
  // [이 버전 엑셀](BH-dictionary-086 · 목업 dictionary.html 377 data-toast) — 그 버전의 반영 값 xlsx를 받아 저장, 알림 ‘{파일 이름} — 그 버전의 값’
  const saveVer = async (ver: number) => {
    const r = await downloadItemVersion(api, d.kind, d.id, ver);
    if (!r.ok) return toast(failureSentence('이 버전 엑셀을 내려받지 못했습니다', r.error), 'danger');
    const name = r.fileName ?? `${d.name}_V${ver}.xlsx`;
    saveBlob(r.data, name);
    toast(`${name} — 그 버전의 값`, 'info');
  };
  return (
    <div className="tl">
      {d.history.map((h, i) => {
        const r = toRow(fromDetailHistory(h, d.kind));
        return (
          <div className="ev" key={`${r.doc.text}-${i}`}>
            <div className="flex">
              <b>{r.ver}</b>
              <span className={r.badge.cls}>{r.badge.text}</span>
              <span className="grow" />
              <span className="caption mono">{r.at}</span>
            </div>
            <div className="caption muted">
              {r.by}
              {r.doc.href ? (
                <>
                  {' · '}
                  <Link to={r.doc.href}>{r.doc.text}</Link>
                </>
              ) : null}
              {r.why ? ` · 사유: ${r.why}` : null}
            </div>
            {r.fields.length ? (
              <table className="tbl u-mt-4">
                <thead>
                  <tr>
                    <th>칸</th>
                    <th>이전</th>
                    <th>이후</th>
                  </tr>
                </thead>
                <tbody>
                  {r.fields.map((f) => (
                    <tr key={f.label}>
                      <td>{f.label}</td>
                      <td>
                        <span className="old-v">{f.before}</span>
                      </td>
                      <td>{f.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            {h.ver !== null && h.after ? (
              <button type="button" className="btn ghost sm" onClick={() => void saveVer(h.ver!)}>
                이 버전 엑셀
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function DetailPanel(props: {
  sel: string;
  known: boolean;
  q: { data?: DictItemDetail; error: ListError | null; isError: boolean; refetch: () => unknown };
  canRequest: boolean;
  canPurge: boolean;
  onClose: () => void;
  onGo: (r: { kind: DictKind; id: string }) => void;
  onAct: (d: DictItemDetail, op: 'retire' | 'delete') => void;
  onChg: (d: DictItemDetail) => void;
  onCopy: (d: DictItemDetail) => void;
}) {
  const [tab, setTab] = useState('hist');
  const { data: d } = props.q;
  /** 기관 검수 기준(읽은 뒤에만 판정 — 기본값으로 짐작하지 않는다) */
  const pol = useCheckPolicy();
  useEffect(() => setTab('hist'), [props.sel]);
  const rel = useRelated(props.known ? parseSel(props.sel) : null, tab === 'rel');
  const purge = usePurge(props.sel, props.canPurge, props.onClose);
  // 용어 [삭제 담기] — 모델에서 쓰면 영향 확인 창 먼저(목업 397줄 · FB-4 · F-802)
  const [imp, setImp] = useState<TermImpact | null>(null);
  useEffect(() => setImp(null), [props.sel]);
  const delAct = (x: DictItemDetail) => {
    const im = termImpact(x);
    if (im) setImp(im);
    else props.onAct(x, 'delete');
  };
  const close = (
    <button className="iconbtn close u-w-28 u-h-28" type="button" aria-label="상세 닫기 — 항목은 그대로" title="상세 닫기 — 항목은 그대로" onClick={props.onClose}>
      <Icon name="x" size={16} />
    </button>
  );
  // L-3: 없는 sel(꼴이 틀림 · 404)은 ‘찾을 수 없거나 볼 권한이 없습니다’ + 목록으로
  const notFound = !props.known || (props.q.isError && props.q.error?.status === 404);
  if (notFound || props.q.isError)
    return (
      <aside className="rpanel open" id="pn-detail" aria-label="항목 상세">
        <div className="rp-head">
          <div className="t">
            <span className="grow" />
            {close}
          </div>
        </div>
        <div className="rp-body">
          {notFound ? (
            <div className="caption muted">
              찾을 수 없거나 볼 권한이 없습니다{' '}
              <button className="btn sm ghost" type="button" onClick={props.onClose}>
                목록으로
              </button>
            </div>
          ) : (
            <div className="caption muted">
              {failText(props.q.error)}{' '}
              <button className="btn sm ghost" type="button" onClick={() => void props.q.refetch()}>
                다시 시도
              </button>
            </div>
          )}
        </div>
      </aside>
    );
  if (!d)
    return (
      <aside className="rpanel open" id="pn-detail" aria-label="항목 상세" aria-busy="true">
        <div className="rp-head">
          <div className="t">
            <span className="grow" />
            {close}
          </div>
        </div>
        <div className="rp-body caption muted">불러오는 중</div>
      </aside>
    );
  const common = d.src === 'common';
  // 공통 항목이 기관 검수 기준의 막는 규칙에 걸림 — 배지 + 걸린 규칙 문구(목업 dictionary.html 378 · BH-dictionary-079)
  const exempt = pol ? exemptWhyOf(d, pol) : null;
  // 복사해서 신규(MD-19 · BH-dictionary-099)
  const copyBtn = (
    <button className="btn sm" type="button" id="copy-new" title="이 항목 값으로 새 기관 항목 신청을 시작합니다" onClick={() => props.onCopy(d)}>
      <Icon name="copy" size={12} />
      복사해서 신규
    </button>
  );
  const vals = codeValueRows(d);
  return (
    <aside className="rpanel open" id="pn-detail" aria-label="항목 상세">
      <div className="rp-head">
        <div className="t">
          <span className={common ? 'badge b-common' : 'badge b-org'}>{DICT_SRC_NAME[d.src]}</span>
          {exempt ? (
            <span className="badge" title={exempt}>
              기관 기준 예외
            </span>
          ) : null}
          <span className="badge">{DICT_KIND_NAME[d.kind]}</span>
          <span className={lifeOf(d).c}>{lifeOf(d).t}</span>
          {close}
        </div>
        <h2 className="u-mt-8">{d.name}</h2>
        <div className="rp-sub">
          {[d.abbr, d.eng].filter((x) => x && x !== '—').join(' · ')} · <span className="mono">{d.id}</span>
        </div>
      </div>
      <div className="rp-body">
        {purge.box}
        {common ? (
          <div className="banner u-mb-12">
            <Icon name="info" size={14} />
            <div>
              <b>공통 표준</b> — 조회 전용입니다. 기관에서 바꿀 수 없습니다.
            </div>
          </div>
        ) : null}
        <dl className="kv">
          {kvRows(d).map((r) => (
            <div key={r.k} style={{ display: 'contents' }}>
              <dt>{r.k}</dt>
              <dd className={r.mono ? 'mono' : undefined}>{r.v}</dd>
            </div>
          ))}
        </dl>
        {d.code && d.code.codeType === '행정표준' ? (
          <div className={d.code.partial ? 'banner warning u-mb-8' : 'banner u-mb-8'}>
            <Icon name={d.code.partial ? 'warn' : 'info'} size={14} />
            <div className="grow">
              <b>행정표준코드</b> · 소관기관 {d.code.orgName || '—'} · 제정 {d.enactRound || '—'}
              {d.code.partial ? <div className="caption">원문 일부 — 공통표준 원문(허용값)이 코드값을 일부만 싣습니다. 소관기관 원본으로 보완하려면 공통표준 · 행정표준코드 화면에서 새 판 신청으로 올립니다.</div> : null}
              <div className="caption muted">
                연결 용어{' '}
                {d.relations.terms.items.length
                  ? d.relations.terms.items.map((t, i) => (
                      <span key={t.id}>
                        {i ? ', ' : ''}
                        <Link to={`/dictionary?q=${encodeURIComponent(t.name)}`}>{t.name}</Link>
                      </span>
                    ))
                  : '—'}
              </div>
            </div>
            <Link className="btn sm" to={`/std-common?code=${encodeURIComponent(d.id)}`}>
              원문 보기
            </Link>
          </div>
        ) : null}
        {d.code ? (
          <>
            <div className="section-t">
              코드값 <span className="badge">{vals.length}</span>
              {d.code.partial ? (
                <>
                  {' '}
                  <span className="badge b-warning">원문 일부</span>
                </>
              ) : null}{' '}
              <span className="caption muted">
                {d.code.scope === 'common' ? '공통' : '시스템'}
                {d.code.targetSystem ? ` · ${d.code.targetSystem}` : ''} · {d.code.codeType || '자체'} 코드
              </span>
            </div>
            <CodeValues vals={vals} />
          </>
        ) : null}
        <TabList scope="pn11" label="항목 상세" tabs={TABS(d, rel.data?.total ?? d.relatedTotal ?? relationTotal(d))} current={tab} onSelect={setTab} />
        <TabPanel scope="pn11" id={tab}>
          {tab === 'hist' ? d.history.length ? <HistTimeline d={d} /> : <div className="caption muted">이력이 없습니다.</div> : null}
          {tab === 'rel' ? <RelatedTab key={props.sel} item={d} q={rel} onGo={props.onGo} /> : null}
          {tab === 'use' ? <UsageList d={d} /> : null}
          {tab === 'req' ? (
            d.pending.length ? (
              d.pending.map((p, i) => {
                const doc = pendingDoc(p);
                return (
                  <div className="banner info" key={doc ?? i}>
                    <Icon name="info" size={14} />
                    <div className="grow">
                      <b>{doc ?? '다른 신청'}</b> 진행 중 — 같은 항목의 새 신청은 막힙니다(MD-10).{doc ? ' 신청 내용은 누구나 읽을 수 있습니다.' : ''}
                    </div>
                    {doc ? (
                      <Link className="btn sm" to={`/approvals?doc=${encodeURIComponent(doc)}`}>
                        신청 내용 보기
                      </Link>
                    ) : null}
                  </div>
                );
              })
            ) : (
              <div className="caption muted">진행 중 신청이 없습니다.</div>
            )
          ) : null}
        </TabPanel>
      </div>
      <div className="rp-foot">
        {d.life === 'archived' ? (
          props.canPurge ? (
            <>
              <span className="caption muted">V0 삭제 보관 — 복원 없음</span>
              <span className="grow" />
              <button className="btn sm danger" type="button" id="purge" onClick={() => purge.start(d)}>
                영구 삭제
              </button>
            </>
          ) : (
            <span className="caption muted">V0 삭제 보관 — 영구 삭제는 DA만</span>
          )
        ) : !props.canRequest ? (
          <span className="caption muted">{RO_FOOT}</span>
        ) : common ? (
          <>
            <span className="caption muted">공통 표준은 신청할 수 없습니다</span>
            <span className="grow" />
            {copyBtn}
          </>
        ) : d.pending.length ? (
          <span className="grow u-flex u-gap-8 u-ai-c" data-slot="request">
            <span className="caption muted">{pendingDoc(d.pending[0]!) ?? '다른 신청'} 진행 중이라 새 신청 불가</span>
            <span className="grow" />
            {copyBtn}
          </span>
        ) : (
          <span className="grow u-flex u-gap-8 u-ai-c" data-slot="request">
            <DimButton id="del-req" className="btn sm" reason={delBlock(d)} hint={termDelHint(d)} onClick={() => delAct(d)}>
              삭제 담기
            </DimButton>
            {copyBtn}
            <span className="grow" />
            {d.status === 'active' ? (
              <button className="btn sm" type="button" id="unuse-req" onClick={() => props.onAct(d, 'retire')}>
                사용 중지 담기
              </button>
            ) : null}
            <button className="btn primary sm" type="button" id="chg-req" onClick={() => props.onChg(d)}>
              변경 담기
            </button>
          </span>
        )}
      </div>
      {imp && d ? (
        <ConfirmDialog
          title="모델에서 쓰는 용어 삭제"
          ok="경고를 확인하고 담기"
          body={<TermImpactBody name={d.name} im={imp} />}
          onCancel={() => setImp(null)}
          onOk={() => {
            setImp(null);
            props.onAct(d, 'delete');
          }}
        />
      ) : null}
    </aside>
  );
}


export function CodeValues({ vals }: { vals: ReturnType<typeof codeValueRows> }) {
  return (
    <table className="tbl box u-mb-12">
      <thead>
        <tr>
          <th>값</th>
          <th>이름</th>
          <th className="num">순서</th>
          <th>상태</th>
        </tr>
      </thead>
      <tbody>
        {vals.length ? (
          vals.map((v) => (
            <tr key={v.value}>
              <td className="mono">{v.value}</td>
              <td>{v.meaning}</td>
              <td className="num">{v.sort}</td>
              <td>{v.status === '미사용' ? <span className="badge">미사용</span> : <span className="badge b-success">사용</span>}</td>
            </tr>
          ))
        ) : (
          <tr className="er">
            <td colSpan={4} className="caption muted">
              코드값이 없습니다
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** L-6 첫 로딩 — 표 모양 뼈대 */
export function Skeleton({ cols = COLS }: { cols?: number }) {
  return (
    <>
      {[0, 1, 2, 3, 4].map((i) => (
        <tr key={i} aria-hidden="true" className="skel-row">
          {Array.from({ length: cols }, (_, j) => (
            <td key={j}>
              <span className="skel" style={{ width: `${[40, 70, 55, 85, 60, 45][(i + j) % 6]}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
