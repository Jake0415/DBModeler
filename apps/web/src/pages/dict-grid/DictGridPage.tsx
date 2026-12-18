/**
 * 직접 등록(SC-11 — 목업 docs/ux/mockups/dict-grid.html). 경로 가드 dict.view(메뉴 nav/menu.ts) — 바구니 담기만 dict.request.
 * - 작성 방식: 신규 작성(종류 탭 · 표 · 키보드 · 붙여넣기 · 행 작업) · 기존 항목 고치기(?mode=edit · ?ids= — 행 = 항목) · 바구니 열기(?mode=basket — 바구니 표 편집)
 * - 행 판정: 서버 rules checkItem(dictionaryCheckItems — 표의 모든 행 한 요청) + 화면 보정(grid.ts fixTerm · fixFmt · withSel · editProbs). 경고는 담을 수 있다
 * - 단어 분석 · 약어 채움: 표 · 바구니 단어 + 사전 단어 검색(dictionarySearchItems kind=word)으로 화면에서 분해, 추천 도메인 = 끝 단어 domainClass의 도메인 첫 건
 * - dict.request가 없으면 조회 전용 안내 · 칸 흐림 · 단추 흐림(aria-disabled + 누르면 이유), [사전 바구니]는 숨김(B-02)
 * - 작성 중인 표는 사용자별 자동 저장(이 브라우저)
 * - 코드 · 코드값 탭(T-P3-903): 고른 코드 행의 값을 아래 코드값 표(CodeValueTable)에서 쓴다. 도메인분류 탭(T-P3-048)은 새 분류만 쓴다(고치기는 도메인 그룹 · 분류 화면)
 */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { DictItemDetail, DictSearchItem } from '@neodb/api-client';
import { DICT_KIND_NAME, defaultCheckPolicy, type DictKind } from '@neodb/domain';
import { josa, permOf } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { useSystems } from '../system/useCatalog';
import { useDomainGroups } from '../domain-groups/useDomainGroups';
import { addRows as addToBasket, orderRows, type BasketRow } from '../dictionary/request/basket';
import { basketSnapshot, useBasket } from '../dictionary/request/basketStore';
import { chgKeysOf, rulesCheckPort, toCheckItem, withBasketDomains } from '../dictionary/request/check';
import { useDictCtx } from '../dictionary/request/ctx';
import { useCheckPolicy } from '../rules/policyPort';
import {
  GRID_KINDS,
  KIND_NAME,
  batchWords,
  bkSetOf,
  blankRow,
  cascadeOf,
  changeRowOf,
  changed,
  codeDomList,
  codeProbs,
  colOf,
  colsOf,
  countOf,
  datalistOf,
  autoAbbr,
  CHECK_MAX,
  decomp,
  domClass,
  overLimit,
  untouched,
  usableBk,
  defOf,
  dispOf,
  domList,
  editColsOf,
  editProbs,
  editRowOf,
  editable,
  emptyRows,
  entSuffix,
  firstMatch,
  fixFmt,
  fixTerm,
  freshState,
  headOf,
  isEmpty,
  isGridKind,
  itemOf,
  liveClasses,
  nB,
  nW,
  optsOf,
  pastedValue,
  reflectBasket,
  ldKeys,
  ldCmpKeys,
  ldStep,
  fragsOf,
  resolveOpt,
  setEditVals,
  whyNot,
  stateOf,
  sugDom,
  tabOfParam,
  withSel,
  type BkSet,
  type Built,
  type ColCtx,
  type DictWord,
  type EditRow,
  type GridCol,
  type GridKind,
  type GridRow,
  type GridState,
  editTabOf,
  firstTabOf,
  qkOf,
  WORD_RETRY_MS,
  type Lookup,
  type Mode,
  ruleRefHref,
  type Prob,
  type RowState,
} from './grid';
import { CodeValueTable } from './CodeValueTable';
import { batchExtras, checkChunks, checkSigs } from './batch';
import { vblank, type ValRow } from './codeValues';
import './dict-grid.css';
import { DictTabs } from '../../shell/PageGuide';

const MODES: ReadonlyArray<[Mode, string]> = [
  ['new', '신규 작성'],
  ['edit', '기존 항목 고치기'],
  ['basket', '바구니 열기'],
];
const KINDS = GRID_KINDS.map(([k]) => k);
const gridKey = (uid: string) => `neodb-grid-${uid}`;
const t = (s: unknown) => String(s ?? '').trim();
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const DEF_POL = defaultCheckPolicy();
/** 찾기 결과 표시 상한(목록 표준 L-7) */
const CAPP = 50;
/** 추천 도메인: 한 분류에서 쓰는 수를 읽어 볼 도메인 상한 */
const USE_CAP = 30;
const QK: ReadonlyArray<[string, string]> = [
  ['', '전체 종류'],
  ['word', '단어'],
  ['term', '용어'],
  ['entity', '엔터티 용어'],
  ['domain', '도메인'],
  ['code', '코드 · 코드값'],
];
const qkKind = (qk: string): DictKind | 'all' => (qk === 'entity' ? 'entity-term' : qk ? (qk as DictKind) : 'all');
const COMMON_RO = '공통표준 원문 — 공통표준 관리에서 새 판 신청';

function loadState(uid: string): GridState {
  try {
    const o = JSON.parse(localStorage.getItem(gridKey(uid)) ?? 'null') as Partial<GridState> | null;
    if (o && o.ver === 3 && o.rows) {
      const s = { ...freshState(), ...o } as GridState;
      s.rows = { ...emptyRows(), ...o.rows };
      s.edit = o.edit ?? [];
      // 행 서명이 없는 옛 바구니 표 저장본은 쓰지 않는다 — 바구니에서 새로 읽는다(R1-03)
      if (!usableBk(s.bk)) s.bk = null;
      // 바구니 용어의 약어 잠금은 여기서 다시 판별하지 않는다 — 저장본의 abbrT(직접 입력해 잠금) · ld(미정)를 그대로 믿는다(R3-02)
      if (!KINDS.includes(s.tab)) s.tab = freshState().tab;
      return s;
    }
  } catch {
    /* 깨진 값 */
  }
  return freshState();
}

/** L-5: 숨은 status 칸 하나 — 입력이 멈춘 뒤 500ms에 한 번, 같은 글이면 다시 알리지 않음(목업 liveCount) */
function useLiveCount(text: string | null) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (text === null) return;
    const h = setTimeout(() => setSaid((prev) => (prev === text ? prev : text)), 500);
    return () => clearTimeout(h);
  }, [text]);
  return said;
}

interface SrvRes {
  sig: string;
  ps: Prob[];
}
interface PasteInfo {
  snap: string;
  tab: GridKind;
  r0: number;
  r1: number;
  parts: string[];
  warn: boolean;
}

/**
 * 계정이 바뀌면 화면을 새로 만든다(TPG6F04-02 · D-056) — 같은 경로에서 /auth/me가 다른 사용자를 주어도 SessionGate는 이 화면을 다시
 * 마운트하지 않는다(MeContext 값만 바뀜). key로 갈아 끼워 새 계정 저장본으로 시작하고, 이전 계정 화면의 상태 · 비동기 결과 · 실행 취소는 버려진다.
 */
export function DictGridPage() {
  const me = useMeData();
  return <DictGridInner key={me.id} />;
}

function DictGridInner() {
  useDocTitle('직접 등록 · NeoDB');
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qs0 = useRef(new URLSearchParams(loc.search)).current;
  const RO = !canNow(me, 'dict.request', today);
  const permName = permOf('dict.request').n;
  const roWhy = `조회 전용 — 사전 신청 권한(${permName})이 없습니다`;
  const [basket, , updateBasket] = useBasket(me.id);
  const systems = useSystems();
  // 사용 중 도메인분류 · 그룹 이름(도메인분류 고르기 · 도메인그룹 칸) — 못 읽으면 아는 도메인 이름에서
  const dgItems = useDomainGroups();
  const classes = useMemo(() => dgItems?.flatMap((g) => g.classes.filter((c) => c.status === 'active').map((c) => ({ name: c.name, group: g.name, gid: g.id }))), [dgItems]);
  /** 저장된 검수 기준 — 읽기 전 · 못 읽으면 기본값(담기 · 신청은 서버가 저장된 기준으로 다시 판정한다) */
  const POL = useCheckPolicy() ?? DEF_POL;

  /* ---- 상태(목업 S) ---- */
  /** 저장본의 탭(주소 탭을 적용하기 전) — 초기 읽기가 끝난 뒤 첫 탭 규칙의 입력 */
  const savedTab = useRef<GridKind>('class');
  const [S, setS] = useState<GridState>(() => {
    const s = loadState(me.id);
    savedTab.current = s.tab;
    const m = qs0.get('mode');
    if (qs0.get('ids')) s.mode = 'edit';
    if (m === 'edit' || m === 'new') s.mode = m;
    if (m === 'basket') s.mode = 'basket';
    // 읽기 전에 보일 탭 — ?ids= · 바구니를 읽은 뒤 같은 규칙으로 한 번 더 정한다(아래 초기 읽기)
    s.tab = firstTabOf({ mode: s.mode, saved: s.tab, urlTab: tabOfParam(qs0.get('tab')), ids: false, added: [], edit: s.edit, bk: s.mode === 'basket' ? s.bk : null, picked: null }).tab;
    return s;
  });
  const SR = useRef(S);
  SR.current = S;
  const [restored, setRestored] = useState(() => (qs0.get('mode') === 'basket' ? 0 : KINDS.reduce((n, k) => n + S.rows[k].filter((r) => !isEmpty(k, r) && !r.sent).length, 0) + S.edit.filter((r) => !r.sent).length));
  const [paste, setPaste] = useState<PasteInfo | null>(null);
  const [focus, setFocus] = useState<{ rid: string; f: string; text: string } | null>(null);
  const [kbOpen, setKbOpen] = useState(false);
  const [q, setQ] = useState('');
  const [qk, setQk] = useState(() => (S.tab === 'entity-term' ? 'entity' : S.mode === 'edit' ? qkOf(S.tab) : ''));
  /** L = 고를 수 있는 결과(표시 상한 50) · failL = 상세를 읽지 못한 결과(상한 밖에서 따로 보인다) */
  const [found, setFound] = useState<{ L: DictSearchItem[]; total: number; failL?: DictSearchItem[] } | null>(null);
  /** 찾기 다시 시도(상세를 읽지 못한 항목 — [다시 확인]) */
  const [retry, setRetry] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const gbRef = useRef<HTMLTableSectionElement>(null);
  const after = useRef<(() => void) | null>(null);
  const tabAnchor = useRef<{ r: number; c: number } | null>(null);
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const details = useRef(new Map<string, DictItemDetail>());
  /** 화면이 살아 있는가 — 떠난 뒤 온 응답은 알림도 띄우지 않는다 */
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  /** 편집 세대 — 작성 방식을 바꾸거나 칸에 값을 넣으면 올린다. 그 전에 시작한 요청의 늦은 응답은 지금 화면을 바꾸지 않는다(TPG6F04-04) */
  const gen = useRef(0);
  /** 탭 전환만으로 오른 세대 수(switchTab) — 탭 전환은 표 내용을 바꾸지 않는다 */
  const tabGen = useRef(0);
  const touch = () => {
    gen.current++;
  };
  /** 진행 중인 담기 · 반영(서버 판정을 기다리는 중) — 작성 방식 전환은 이것이 끝난 뒤에 한다 */
  const sendP = useRef<Promise<unknown> | null>(null);
  /** 담기 · 반영이 서버 판정을 기다리는 동안 — 칸과 작성 방식을 잠근다(그 사이 고친 값이 판정 없이 담기지 않게) */
  const [busy, setBusy] = useState(false);

  /** 상태 고침(화면이 스스로 — 자동 채움 · 늦게 온 응답 · 담긴 표시) — 세대를 올리지 않는다 */
  const sysMutate = (fn: (s: GridState) => void) =>
    setS((cur) => {
      const n = clone(cur);
      fn(n);
      return n;
    });
  /**
   * 상태 고침(사용자 동작) — 화면 상태(방식 · 탭 · 행 · 대상 목록)를 바꾸는 사용자 동작은 모두 이 함수나 putS를 거친다. 여기서 편집 세대를 올려
   * 그 전에 시작한 요청의 늦은 응답이 지금 화면을 바꾸지 못하게 한다(R1-04). 담기 · 반영이 서버 판정을 기다리는 동안에는 받지 않는다(R1-06).
   */
  const mutate = (fn: (s: GridState) => void) => {
    if (sendP.current) return;
    touch(); // 세대를 올리는 곳 ① — mutate(사용자 동작 전용)
    sysMutate(fn);
  };
  /** 상태 통째로 바꾸기(사용자 동작 — 붙여넣기 · 비우기 · 실행 취소) */
  const putS = (s: GridState) => {
    if (sendP.current) return;
    touch(); // 세대를 올리는 곳 ② — putS(사용자 동작 전용)
    setS(s);
  };

  useEffect(() => {
    // 조회 전용은 저장본에 아무것도 쓰지 않는다(R1-05)
    if (RO) return;
    try {
      localStorage.setItem(gridKey(me.id), JSON.stringify(S));
    } catch {
      /* 저장 공간 */
    }
  }, [S, me.id]);

  /* ---- 사전 지식(찾아 둔 것) ---- */
  const [words, setWords] = useState<Map<string, DictWord>>(new Map());
  const [wordCls, setWordCls] = useState<Map<string, string | null>>(new Map());
  const [fmtWords, setFmtWords] = useState<Set<string>>(new Set());
  const [domains, setDomains] = useState<string[]>([]);
  const [domUse, setDomUse] = useState<Map<string, number>>(new Map());
  const asked = useRef(new Set<string>());
  /** 성공으로 끝난 단어 검색어 — 불러온 용어 행의 약어 잠금은 불러온 이름의 검색어가 모두 여기 들어온 뒤에 판별한다(R3-01) */
  const [looked, setLooked] = useState<ReadonlySet<string>>(new Set());
  const search = async (query: { q?: string; kind?: DictKind | 'all'; src?: 'all' | 'org'; limit?: number }): Promise<{ items: DictSearchItem[]; total: number } | null> => {
    const r = await api.call('dictionarySearchItems', { query: { limit: 200, src: 'all', ...query } });
    return r.ok ? { items: r.data.items, total: r.data.total } : null;
  };
  const addDomains = (L: readonly string[]) => setDomains((cur) => [...new Set([...cur, ...L])]);
  useEffect(() => {
    void search({ kind: 'domain' }).then((r) => r && addDomains(r.items.map((x) => x.name)));
  }, []);

  // 코드 탭을 열 때: 도메인 고르기 목록에 코드 · 여부 · 구분 도메인을 더한다(위 목록은 앞 200건). 사전에 있는지는 서버 검사가 판정한다
  const isCode = S.tab === 'code';
  // 검사 문맥 — 코드 탭(코드값이 지킬 도메인 규격) · 도메인분류 탭(사전 형식단어)
  const dctx = useDictCtx(!(isCode || S.tab === 'class') || RO);
  /** 사전 형식단어 — 검사 문맥의 형식단어 + 사용 중 분류가 잇는 단어. 문맥을 못 읽었으면 없음 */
  const formatWords = useMemo(() => dctx && [...dctx.dict.filter((x) => x.kind === 'word' && x.isFormat && x.status === 'active').map((x) => x.name), ...(dctx.classes ?? []).filter((c) => c.active && c.fw).map((c) => c.fw)], [dctx]);
  const dgroups = useMemo(() => dgItems?.filter((g) => g.status === 'active').map((g) => ({ id: g.id, name: g.name })), [dgItems]);
  const codeDomAsked = useRef(false);
  useEffect(() => {
    if (!isCode || codeDomAsked.current) return;
    codeDomAsked.current = true;
    void Promise.all(['코드', '여부', '구분'].map((s) => search({ q: s, kind: 'domain' }))).then((LL) => addDomains(LL.flatMap((r) => r?.items.filter((x) => x.status === 'active').map((x) => x.name) ?? [])));
  }, [isCode]);
  /** 코드 탭에서 고른 행(아래 코드값 표가 보여 줄 코드) — 없으면 첫 행 */
  const [vsel, setVsel] = useState('');

  const isBk = S.mode === 'basket' && !!S.bk;
  /** 바구니를 읽는 중 — 그동안 보이는 표(작성 행)는 잠근다 */
  const bkLoading = S.mode === 'basket' && !S.bk;
  const D: { rows: Record<GridKind, GridRow[]>; edit: EditRow[] } = isBk ? S.bk! : S;
  const isEdit = S.mode === 'edit' || (isBk && S.bk!.view === 'edit');
  const lk: Lookup = useMemo(
    () => ({ pol: POL, words, wordCls, fmtWords, domains, domUse, ...(classes ? { classes } : {}), ...(dgroups ? { groups: dgroups } : {}), ...(formatWords ? { formatWords } : {}), basket: isBk ? [] : basket.items, scopes: [['공통', '기관 공통'] as const, ...(systems.data ?? []).map((s) => [s.code, s.name] as const)] }),
    [POL, words, wordCls, fmtWords, domains, domUse, classes, dgroups, formatWords, isBk, basket.items, systems.data],
  );
  const cctx: ColCtx = { lk, rows: D.rows };

  // 용어 · 엔터티 이름의 모르는 조각 → 사전 단어 찾기(앞 2글자 · 1글자 앞부분 일치), 끝 단어 → 상세(분류 · 형식단어)
  useEffect(() => {
    const bw = batchWords(D.rows.word);
    const want = new Set<string>();
    const lastIds: Array<[string, string]> = [];
    for (const k of ['term', 'entity-term'] as const)
      for (const r of D.rows[k]) {
        // 불러온 이름(ld)의 단어도 찾는다 — 사용자가 이름을 먼저 바꿔도 불러온 약어를 그 이름으로 판별한다(R3-01).
        // 표의 단어는 빼고 찾는다 — 단어 탭에 같은 단어를 써도 조회 대상이 줄지 않고, 이 조회가 끝나야 판별한다(R4-01)
        if (r.ld) ldKeys(r.ld.name, lk).forEach((s) => want.add(s));
        // 견주는 자동값(표 단어를 넣은 분해)의 모르는 조각도 찾는다 — 판별은 이 조회도 끝나야 한다(F-720)
        if (r.ld) ldCmpKeys(r.ld.name, bw, lk).forEach((s) => want.add(s));
        if (!r.an || r.sent) continue;
        const parts = decomp(headOf(k, r.an, POL), bw, lk);
        fragsOf(parts).forEach((s) => want.add(s));
        const last = parts[parts.length - 1];
        const id = last && !last.unknown && !last.nw ? words.get(last.w)?.id : undefined;
        if (id && !wordCls.has(last!.w)) lastIds.push([last!.w, id]);
      }
    const todo = [...want].filter((s) => !asked.current.has(`w:${s}`));
    todo.forEach((s) => asked.current.add(`w:${s}`));
    if (todo.length)
      void Promise.all(todo.map((s) => search({ q: s, kind: 'word' }).then((r) => ({ s, items: r ? r.items.filter((x) => x.kind === 'word' && x.name.startsWith(s)) : null })))).then((LL) => {
        // 실패한 검색어는 ‘찾은 것’으로 치지 않는다 — 다음에(표 · 사전 지식이 바뀔 때) 다시 찾는다. 그때까지 그 이름의 약어 잠금은 미정(R3-01)
        // 다시 묻기는 재시도 간격 뒤부터 — 그 안의 표 입력마다 같은 검색어를 다시 보내지 않는다(F-715 · R4-04)
        const failed = LL.filter((x) => !x.items).map((x) => `w:${x.s}`);
        if (failed.length) setTimeout(() => failed.forEach((key) => asked.current.delete(key)), WORD_RETRY_MS);
        const ok = LL.filter((x) => x.items);
        const add = ok.flatMap((x) => x.items ?? []);
        if (add.length)
          setWords((cur) => {
            const n = new Map(cur);
            for (const x of add) if (!n.has(x.name)) n.set(x.name, { abbr: x.abbr, ok: x.ver > 0, id: x.id });
            return n;
          });
        // 찾은 단어(위)와 같은 묶음으로 반영된다 — 판별은 그 단어를 아는 화면에서 한다
        if (ok.length) setLooked((cur) => new Set([...cur, ...ok.map((x) => x.s)]));
      });
    const ids = lastIds.filter(([w]) => !asked.current.has(`d:${w}`));
    ids.forEach(([w]) => asked.current.add(`d:${w}`));
    for (const [w, id] of ids)
      void api.call('dictionaryGetItem', { path: { kind: 'word', id } }).then(async (d) => {
        const cls = d.ok ? (d.data.word?.domainClass ?? null) : null;
        if (d.ok && d.data.word?.isFormat) setFmtWords((cur) => new Set([...cur, w]));
        if (cls && !asked.current.has(`c:${cls}`)) {
          asked.current.add(`c:${cls}`);
          const r = await search({ q: cls, kind: 'domain' });
          if (r) {
            addDomains(r.items.map((x) => x.name));
            // 그 분류의 도메인마다 쓰는 용어 수(추천 = 가장 많이 쓰는 도메인 — 목업 sugDom)
            const mine = r.items.filter((x) => x.kind === 'domain' && domClass(x.name) === cls).slice(0, USE_CAP);
            const uses = await Promise.all(mine.map((x) => api.call('dictionaryGetItem', { path: { kind: 'domain', id: x.id } }).then((dd) => [x.name, dd.ok ? dd.data.relations.terms.total : 0] as const)));
            setDomUse((cur) => new Map([...cur, ...uses]));
          }
        }
        setWordCls((cur) => new Map(cur).set(w, cls));
      });
  }, [D.rows, words, wordCls, lk]);

  // 용어: 약어는 이름의 단어 조합을 따라가고(직접 쓰면 멈춤), 빈 도메인에는 추천(목업 compute 429 ~ 430)
  useEffect(() => {
    const bw = batchWords(D.rows.word);
    const upd = D.rows.term.map((r) => {
      const nm = t(r.v.name);
      let abbr = r.v.abbr ?? '';
      const a = autoAbbr(r, bw, lk, POL.naming.sep, looked);
      if (a !== null) abbr = a;
      // 불러온 행: 불러온 이름의 단어 조회가 성공으로 끝났을 때 잠금을 한 번 정한다(R3-01) — 그 전(wait)에는 미정으로 두고, 그 뒤로는 새로 쓴 행과 같다
      const step = ldStep(r, bw, lk, POL.naming.sep, looked);
      const dsug = !t(r.v.dom) && nm && r.an === nm && !r.sent ? sugDom(nm, D.rows, lk) : '';
      return abbr !== (r.v.abbr ?? '') || dsug !== (r.dsug ?? '') || step === 'auto' || step === 'lock' ? { rid: r.rid, abbr, dsug, step, prev: r.v.abbr ?? '' } : null;
    });
    if (upd.some(Boolean))
      sysMutate((s) => {
        const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
        for (const u of upd) {
          if (!u) continue;
          const r = R.term.find((x) => x.rid === u.rid);
          if (r) {
            r.dsug = u.dsug;
            // 계산한 뒤 사용자가 약어 칸을 직접 고쳤으면(값이 달라졌거나 · 잠겼거나 · 미정이 풀렸으면) 덮지 않는다 — 직접 입력이 우선(규칙 3)
            const judged = u.step === 'auto' || u.step === 'lock';
            if ((r.v.abbr ?? '') !== u.prev || r.abbrT || (judged && !r.ld)) continue;
            r.v.abbr = u.abbr;
            if (judged) delete r.ld;
            if (u.step === 'lock') r.abbrT = true;
          }
        }
      });
  }, [D.rows, lk, looked]);

  /* ---- 서버 규칙 판정(표의 모든 행 한 요청 — batch) ---- */
  const [srv, setSrv] = useState<Map<string, SrvRes>>(new Map());
  const checkList = useMemo(() => {
    const L: Array<{ rid: string; row: BasketRow }> = [];
    for (const k of KINDS) D.rows[k].forEach((r) => !isEmpty(k, r) && L.push({ rid: r.rid, row: itemOf(k, r, cctx) }));
    for (const r of D.edit) if (changed(r).length) L.push({ rid: r.rid, row: changeRowOf(r) });
    // 바구니에 담은 새 분류 · 새 도메인 · 도메인 변경은 도메인 · 용어 검사에서 있는 것으로(목업 ctxB) — 결과는 쓰지 않는다
    // 바구니 표에서는 도메인이 표에 있고, 새 분류는 표에 없다
    batchExtras(basket.items, isBk, D.edit.filter((r) => changed(r).length).map((r) => r.id)).forEach((x) => L.push({ rid: `bk:${x.key}`, row: x }));
    const items = L.map((x) => {
      // 고치기 행은 바뀐 칸(chg — F-409)도 보낸다: 서버가 원본 대비 새 위반만 막음으로 본다
      const chg = chgKeysOf(x.row);
      const it = { ...toCheckItem(x.row), key: x.rid, ...(chg ? { chg } : {}) };
      // 형식 상한을 넘는 항목은 보내지 않는다 — 서버가 묶음 전체를 거부한다(R1-09)
      return { ...x, it, over: overLimit(it) };
    });
    // 보내지 않는 항목은 다른 행의 판정에 쓰이지 않는다 — 서명은 보내는 것끼리만
    const sent = items.filter((x) => !x.over.length);
    const sigs = checkSigs(sent);
    const sigBy = new Map(sent.map((x, i) => [x, sigs[i]!]));
    return items.map((x) => ({ ...x, sig: sigBy.get(x) ?? '' }));
  }, [D, lk, isBk, basket.items]);
  // 코드 탭 — 코드값이 지킬 도메인 규격(타입 · 길이 · 허용값): 사전 값 위에 이 표 · 바구니의 도메인(T-P3-902)
  const specDict = useMemo(() => withBasketDomains(dctx?.dict ?? [], checkList.map((x) => x.row)), [dctx, checkList]);
  /** 지금 표의 검사 목록 서명 — 판정을 기다린 뒤 표가 그대로인지 가린다(R1-06) */
  const ckSig = useRef('');
  ckSig.current = JSON.stringify(checkList.map((x) => x.it));
  /** 서버 검사 — 상한 건수로 나눠 보내고 합친다. 하나라도 실패하면 null */
  const runCheck = async (list: typeof checkList): Promise<Map<string, SrvRes> | null> => {
    const m = new Map<string, SrvRes>();
    const send = list.filter((x) => !x.over.length);
    const res = await Promise.all(checkChunks(send, CHECK_MAX).map((c) => api.call('dictionaryCheckItems', { body: { items: c.map((x) => x.it) as never } })));
    const byKey = new Map<string, Prob[]>();
    for (const r of res) {
      if (!r.ok) return null;
      for (const x of r.data.results) {
        // 도메인 행은 여러 요청에 실릴 수 있다 — 요청마다 나온 문제를 합친다(같은 문제는 한 번)
        const had = byKey.get(x.key) ?? [];
        byKey.set(x.key, [...had, ...(x.problems as Prob[]).filter((p) => !had.some((q) => q.f === p.f && q.msg === p.msg))]);
      }
    }
    for (const x of send) m.set(x.rid, { sig: x.sig, ps: byKey.get(x.rid) ?? [] });
    return m;
  };
  useEffect(() => {
    // 권한이 없으면 서버 검사를 보내지 않는다(403 — TPG6F04-05)
    if (!checkList.length || RO) return;
    let live = true;
    const h = setTimeout(() => {
      void runCheck(checkList).then(
        (m) => live && m && setSrv(m),
        () => undefined,
      );
    }, 200);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [checkList]);

  /* ---- 행 판정(목업 compute) ---- */
  /** 지금 입력에 대한 서버 판정이 와 있는 행 */
  const judgedIn = (sv: ReadonlyMap<string, SrvRes>): ReadonlySet<string> => new Set(checkList.filter((x) => sv.get(x.rid)?.sig === x.sig).map((x) => x.rid));
  const buildProbs = (sv: ReadonlyMap<string, SrvRes>) => {
    const P = new Map<string, Prob[]>();
    const judged = judgedIn(sv);
    const rules = rulesCheckPort(null, POL);
    const items = new Map(checkList.map((x) => [x.rid, x]));
    const base = (rid: string): Prob[] => {
      const x = items.get(rid);
      if (!x) return [];
      if (x.over.length) return x.over;
      const s = sv.get(rid);
      if (s && s.sig === x.sig) return s.ps.map((p) => ({ f: p.f, lvl: p.lvl, msg: p.msg, ...(p.rule ? { rule: p.rule } : {}) }));
      // 서버 결과 전 — 정책 칸 규칙 + 같은 표 이름 겹침
      const ps: Prob[] = rules.check(x.row, []).map((p) => ({ f: p.f, lvl: p.lvl, msg: p.msg, ...(p.rule ? { rule: p.rule } : {}) }));
      if (x.row.op === 'add' && checkList.some((o) => o.rid !== rid && !o.rid.startsWith('bk:') && o.row.op === 'add' && o.row.kind === x.row.kind && o.row.name && o.row.name === x.row.name)) ps.push({ f: 'name', lvl: 'block', msg: '같이 작성 중인 행과 이름이 겹침' });
      return ps;
    };
    for (const k of KINDS) {
      const cols = colsOf(k, cctx);
      for (const r of D.rows[k]) {
        if (isEmpty(k, r)) {
          P.set(r.rid, []);
          continue;
        }
        let ps = base(r.rid);
        const it = items.get(r.rid)!.row;
        if (k === 'term' || k === 'entity-term') ps = fixTerm(k, it, ps, cctx);
        if (k === 'word') ps = fixFmt(ps);
        if (k === 'code') ps = codeProbs(r, ps, specDict, judged.has(r.rid));
        if (k === 'term' && r.dsug) ps.push({ f: 'dom', lvl: 'warn', msg: `추천 도메인 ${r.dsug}(끝 단어의 분류) — 도메인 칸에서 Tab · Enter로 확정하거나 다른 값을 쓰세요` });
        P.set(r.rid, withSel(cols, r, false, ps, focus));
      }
    }
    for (const r of D.edit) P.set(r.rid, withSel(editColsOf(r.k, cctx), r, true, editProbs(r, base(r.rid), specDict, judged.has(r.rid)), focus));
    return P;
  };
  const PROBS = useMemo(() => buildProbs(srv), [checkList, srv, D, focus, lk, specDict]);
  /**
   * 담기 · 반영에 쓸 판정(TPG6F04-06 — 목업은 실행할 때 다시 검사한다): 지금 입력에 대한 서버 판정이 이미 와 있으면 그것, 아니면 지금 받아 온다.
   * 검사하지 못했거나 기다리는 사이 입력이 바뀌었으면 null(실행하지 않음).
   */
  const verdict = async (): Promise<ReadonlyMap<string, Prob[]> | null> => {
    if (checkList.every((x) => x.over.length || srv.get(x.rid)?.sig === x.sig)) return PROBS;
    const before = ckSig.current;
    const m = await runCheck(checkList).catch(() => null);
    if (!alive.current) return null;
    if (!m) {
      toast('사전 검사를 하지 못했습니다 — 다시 시도하세요', 'danger');
      return null;
    }
    // 요청 때 표와 지금 표가 다르면 실행하지 않는다(R1-06)
    if (before !== ckSig.current) {
      toast('검사하는 동안 입력이 바뀌었습니다 — 다시 누르세요', 'info');
      return null;
    }
    setSrv(m);
    return buildProbs(m);
  };
  const probsOf = (rid: string) => PROBS.get(rid) ?? [];
  const stOf = (r: GridRow | EditRow, k: GridKind, edit: boolean): RowState => stateOf(r, k, edit, probsOf(r.rid));
  const counts = (k: GridKind, edit: boolean) => countOf((edit ? D.edit.filter((r) => r.k === k) : D.rows[k]).map((r) => stOf(r, k, edit)));

  /* ---- 고칠 행 넣기(?ids= · [고칠 항목 추가]) ---- */
  const detailOf = async (id: string, kind?: DictKind, fresh = false): Promise<DictItemDetail | null> => {
    const c = details.current.get(id);
    if (c && !fresh) return c;
    if (fresh) details.current.delete(id);
    for (const k of kind ? [kind] : (['word', 'term', 'entity-term', 'domain', 'code'] as DictKind[])) {
      const d = await api.call('dictionaryGetItem', { path: { kind: k, id } });
      if (d.ok) {
        details.current.set(id, d.data);
        return d.data;
      }
    }
    return null;
  };
  /** fresh = 상세를 다시 읽는다([고칠 항목 추가] — 그사이 생긴 진행 중 신청을 뺀다, R1-07) */
  const loadEdits = async (L: ReadonlyArray<{ id: string; kind?: DictKind }>, fresh = false): Promise<{ added: EditRow[]; bad: string[] }> => {
    const added: EditRow[] = [];
    const bad: string[] = [];
    for (const x of L) {
      const d = await detailOf(x.id, x.kind, fresh);
      if (!d || !editable(d)) bad.push(`${x.id}(${whyNot(d, COMMON_RO)})`);
      else added.push(editRowOf(d));
    }
    return { added, bad };
  };
  /* ---- 바구니 표(목업 loadBasket · enterBasket) ---- */
  const loadBk = async (view?: 'new' | 'edit'): Promise<BkSet> => {
    const b = basketSnapshot(me.id);
    const need = b.items.filter((x) => x.op === 'change' && x.id && !details.current.has(x.id));
    for (const x of need) if (x.kind !== 'class') await detailOf(x.id!, x.kind);
    return bkSetOf(b.items, b.at, view, details.current);
  };
  /** 바구니 표 — 바뀌었거나(force) 처음이면 읽고, 아니면 있는 표(목업 enterBasket 862) */
  const bkFor = (force: boolean): BkSet | Promise<BkSet> => {
    const cur = SR.current.bk;
    return !force && cur && cur.at === basketSnapshot(me.id).at ? cur : loadBk(cur?.view);
  };
  /**
   * 사용자가 바구니 표를 연다(작성 방식 버튼 · [다시 불러오기]). 변경 보기에는 도메인분류가 없다 — 단어 탭(목업 enterBasket 864).
   * 읽는 사이 사용자가 탭을 골랐으면(목업 930 — 탭 전환은 표 내용을 바꾸지 않는다) 그 탭을 둔다. 화면을 처음 열 때는 아래 초기 읽기가 맡는다.
   */
  const enterBasket = (force: boolean, then?: () => void) => {
    const show = (B: BkSet, picked: boolean) => {
      const t0 = SR.current.tab;
      const tab = B.view === 'edit' ? editTabOf(t0, B.edit, false) : t0;
      sysMutate((s) => {
        s.bk = B;
        s.mode = 'basket';
        s.tab = tab;
      });
      if (B.view === 'edit' && tab !== 'class' && picked) setQk(qkOf(tab));
      then?.();
    };
    // 이 함수는 세대를 올리지 않는다. 사용자가 부른 자리(setMode · [다시 불러오기])가 올린다
    const got = bkFor(force);
    if (!(got instanceof Promise)) return show(got, false);
    const g = gen.current;
    const tg = tabGen.current;
    void got.then((B) => {
      // 읽는 사이 작성 방식을 바꿨거나 값을 넣었으면 늦은 답은 버린다(TPG6F04-04) — 탭만 옮겼으면 버리지 않는다(TP4003c-03)
      if (!alive.current || gen.current - g !== tabGen.current - tg) return;
      show(B, tabGen.current !== tg);
    });
  };

  /*
   * ---- 초기 읽기(?ids= 고칠 행 · 바구니 표 — 목업 975 ~ 992) ----
   * 응답 처리기는 행(고칠 행 · 바구니 표)만 넣고 탭을 직접 바꾸지 않는다. 마지막 읽기가 끝날 때 그 행과 함께 첫 탭 규칙(firstTabOf)을 한 번만 적용한다.
   * 응답마다 탭을 따로 고치면 응답 순서에 따라 다른 갈래가 탭을 덮는다(TP4003c-R11 · R12).
   * 처음 한 번만 읽는다 — 두 번 읽으면 늦게 온 답이 그사이 고친 칸을 덮는다(R2-04). 이 읽기는 세대를 올리지 않는다.
   */
  const initOnce = useRef(false);
  useEffect(() => {
    if (initOnce.current) return;
    initOnce.current = true;
    const ids = (qs0.get('ids') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const openBk = SR.current.mode === 'basket';
    let left = (ids.length ? 1 : 0) + (openBk ? 1 : 0);
    if (!left) return;
    const g = gen.current;
    const tg = tabGen.current;
    /** 읽는 사이 사용자 동작이 탭 전환뿐인가(없음 포함) — 작성 방식을 바꿨거나 값을 넣었으면 false(TPG6F04-04) */
    const onlyTabs = () => gen.current - g === tabGen.current - tg;
    // 이 읽기에서 받은 것 — 상태가 아직 화면에 반영되기 전에 다음 응답이 와도 규칙 입력이 빠지지 않게 따로 둔다
    let added: EditRow[] = [];
    let gotBk: BkSet | null = null;
    /** 응답 하나를 반영한다 — fresh = 넣을 고칠 행, B = 넣을 바구니 표 */
    const finish = (fresh: EditRow[], B: BkSet | null) => {
      left--;
      const cur = SR.current;
      const mode = gotBk ? 'basket' : cur.mode;
      const ft =
        left === 0 && onlyTabs()
          ? firstTabOf({
              mode,
              saved: savedTab.current,
              urlTab: tabOfParam(qs0.get('tab')),
              ids: ids.length > 0,
              added,
              edit: [...cur.edit, ...added.filter((r) => !cur.edit.some((e) => e.id === r.id))],
              bk: mode === 'basket' ? (gotBk ?? cur.bk) : null,
              // 읽는 사이 사용자가 탭을 골랐으면 그 탭을 둔다(목업 930 · TP4003c-03)
              picked: tabGen.current !== tg ? cur.tab : null,
            })
          : null;
      sysMutate((s) => {
        s.edit.push(...fresh.filter((r) => !s.edit.some((e) => e.id === r.id)));
        if (B) {
          s.bk = B;
          s.mode = 'basket';
        }
        if (ft) s.tab = ft.tab;
      });
      if (ft?.qk) setQk(ft.qk);
    };
    if (ids.length)
      void loadEdits(ids.map((id) => ({ id }))).then((L) => {
        if (!alive.current) return;
        // 실제로 새로 넣는 행만 — 이미 고칠 행에 있는 항목 · 주소에 두 번 적힌 항목은 건너뛴다(목업 958 addEditIds · TP4003c-R15).
        // 첫 탭 규칙은 이 행으로 정한다: 모두 건너뛰었으면 마지막 저장 행 종류(목업 982)
        const have = new Set(SR.current.edit.map((e) => e.id));
        added = L.added.filter((r) => !have.has(r.id) && !!have.add(r.id));
        // 요청을 시작한 뒤 작성 방식을 바꿨거나 값을 넣었어도 고칠 목록에는 넣는다(TPG6F04-04)
        finish(added, null);
        if (L.bad.length) toast(`고칠 수 없는 항목은 넣지 않았습니다: ${L.bad.join(', ')}`, 'info');
      });
    if (openBk)
      void Promise.resolve(bkFor(qs0.get('mode') === 'basket')).then((B) => {
        if (!alive.current) return;
        // 읽는 사이 작성 방식을 바꿨거나 값을 넣었으면 늦은 바구니 표는 버린다(TPG6F04-04) — 탭만 옮겼으면 버리지 않는다(TP4003c-03)
        if (onlyTabs()) gotBk = B;
        finish([], gotBk);
      });
  }, []);

  /* ---- 찾기(고치기 방식) ---- */
  useEffect(() => {
    // 바구니 표의 변경 항목 보기에서도 찾는다(목업 render 504 — if (edit) drawSearch())
    if (!isEdit) return;
    let live = true;
    const h = setTimeout(() => {
      const qq = q.replace(/\s+/g, '');
      void search({ ...(qq ? { q: qq } : {}), kind: qkKind(qk), src: qk === 'code' ? 'all' : 'org' }).then((r) => {
        if (!live) return;
        if (!r) return setFound({ L: [], total: 0 });
        const L = r.items.filter((d) => (d.src === 'org' && d.ver > 0 && isGridKind(d.kind)) || (d.kind === 'code' && d.src === 'common' && (qk === 'code' || !!qq)));
        L.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
        // 진행 중 신청이 있는 항목은 뺀다 — ?ids= 와 같은 자격 함수(TPG6F04-07). 상세를 읽지 못한 항목은 고를 수 없게 보이고 건수에서 뺀다(R1-07)
        void Promise.all(L.map((d) => (d.src === 'org' ? detailOf(d.id, d.kind) : null))).then((dd) => {
          if (!live) return;
          // 정상(고를 수 있는) 결과와 실패 행을 가른다 — 표시 상한 50 · 건수 · ‘더 있음’ 안내는 정상 결과만 센다(R2-07)
          const failed = (d: DictSearchItem, i: number) => d.src === 'org' && !dd[i];
          const failL = L.filter(failed);
          const ok = L.filter((d, i) => !failed(d, i) && (!dd[i] || editable(dd[i]!)));
          setFound({ L: ok, total: Math.max(r.total - (r.items.length - ok.length), ok.length), failL });
        });
      });
    }, 150);
    return () => {
      live = false;
      clearTimeout(h);
    };
  }, [q, qk, isEdit, retry]);

  /* ---- 그린 뒤 포커스 ---- */
  useLayoutEffect(() => {
    const f = after.current;
    after.current = null;
    f?.();
  });
  const focusCell = (r: number, c: number) => {
    after.current = () => {
      const gb = gbRef.current;
      if (!gb) return;
      let el = gb.querySelector<HTMLInputElement>(`.gi[data-r="${r}"][data-c="${c}"]`);
      if (!el || el.disabled) el = [...gb.querySelectorAll<HTMLInputElement>(`.gi[data-r="${r}"]`)].find((e) => !e.disabled) ?? null;
      if (el) {
        el.focus();
        el.select?.();
      }
    };
  };

  /* ---- 그리는 값 ---- */
  const k = S.tab;
  const cols = isEdit ? editColsOf(k, cctx) : colsOf(k, cctx);
  const rows: Array<GridRow | EditRow> = isEdit ? D.edit.filter((r) => r.k === k) : D.rows[k];
  // 빈 탭을 열면 빈 행 3개(목업 render 496)
  useEffect(() => {
    if (!isEdit && !D.rows[k].length)
      sysMutate((s) => {
        const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
        if (!R[k].length) R[k].push(blankRow(k), blankRow(k), blankRow(k));
      });
  }, [isEdit, k, D.rows]);
  /* ---- 코드 탭: 아래 코드값 표 ---- */
  const codeRow = k === 'code' ? (rows.find((r) => r.rid === vsel) ?? rows[0] ?? null) : null;
  const codeLock = !codeRow || RO || bkLoading || busy || !!codeRow.sent;
  const codeOf = (s: GridState, rid: string) => {
    const R = s.mode === 'basket' && s.bk ? s.bk : s;
    return isEdit ? R.edit.find((x) => x.rid === rid) : R.rows.code.find((x) => x.rid === rid);
  };
  // 값이 없는 코드를 고르면 빈 줄 3개(목업 drawV)
  const needVals = codeRow && !codeLock && !codeRow.vals?.length ? codeRow.rid : '';
  useEffect(() => {
    if (needVals)
      sysMutate((s) => {
        const r = codeOf(s, needVals);
        if (r && !r.vals?.length) r.vals = [vblank(), vblank(), vblank()];
      });
  }, [needVals]);
  const setVals = (vals: ValRow[]) => {
    if (!codeRow || codeLock) return;
    mutate((s) => { // 사용자 동작: 코드값 입력 · 줄 추가 · 삭제 · 붙여넣기
      const r = codeOf(s, codeRow.rid);
      if (!r) return;
      if ('cur' in r) setEditVals(r, vals);
      else r.vals = vals;
    });
  };
  const firstEd = () => cols.findIndex((c) => !c.calc);
  const valOf = (r: GridRow | EditRow, c: GridCol) => (isEdit ? (r as EditRow).cur[c.f] : (r as GridRow).v[c.f]) ?? '';
  /** 지금 표(신규 행)를 고친다 */
  const editRows = (fn: (L: GridRow[], s: GridState) => void) =>
    mutate((s) => { // 사용자 동작: 행 추가 · 삭제 · 복제(버튼 · 키 처리기에서만 부른다)
      const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
      fn(R[s.tab], s);
    });
  const editList = (s: GridState) => (s.mode === 'basket' && s.bk ? s.bk.edit : s.edit);

  /** 칸 값 넣기(목업 setCell + afterSet) */
  const setCell = (rid: string, c: GridCol, val: string, typed: boolean) => {
    // 사용자 동작: 칸 입력 · 목록 고르기 · 칸을 떠날 때 기본값(모두 키 · 포인터 처리기에서 부른다)
    mutate((s) => {
      if (isEdit) {
        const r = editList(s).find((x) => x.rid === rid);
        if (r) {
          r.cur[c.f] = val;
          if (r.k === 'code' && c.f === '적용 범위' && val !== '시스템') r.cur['대상 시스템'] = '';
        }
        return;
      }
      const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
      const r = R[s.tab].find((x) => x.rid === rid);
      if (!r) return;
      r.v[c.f] = val;
      const v = r.v;
      if (s.tab === 'code' && c.f === 'scope' && val !== '시스템') v.sys = '';
      if (s.tab === 'domain' && c.f === 'ty') {
        if (v.ty === 'D' || v.ty === 'T') {
          v.len = '';
          v.sc = '';
        }
        if (v.ty !== 'N') v.sc = '';
      }
      if (s.tab === 'term' && c.f === 'abbr') {
        // 약어를 직접 고쳤다 — 쓰면 잠그고 비우면 다시 따라간다. 불러온 값으로 판별할 일은 끝났다
        r.abbrT = !!t(v.abbr);
        delete r.ld;
      }
      if ((s.tab === 'term' || s.tab === 'entity-term') && c.f === 'name') {
        if (!typed) r.an = t(v.name);
        else {
          clearTimeout(timers.current[rid]);
          timers.current[rid] = setTimeout(() => {
            sysMutate((s2) => {
              const R2 = s2.mode === 'basket' && s2.bk ? s2.bk.rows : s2.rows;
              for (const kk of ['term', 'entity-term'] as const) {
                const x = R2[kk].find((y) => y.rid === rid);
                if (x) x.an = t(x.v.name);
              }
            });
          }, 400);
        }
      }
    });
  };

  /* ---- 행 · 표 동작 ---- */
  const addRowsAt = (n: number, at?: number) =>
    editRows((L, s) => {
      const add = Array.from({ length: n }, () => blankRow(s.tab));
      if (at == null) L.push(...add);
      else L.splice(at, 0, ...add);
    });
  const removeRow = (i: number) =>
    editRows((L, s) => {
      L.splice(i, 1);
      if (!L.length) L.push(blankRow(s.tab));
    });
  const deny = () => toast(roWhy, 'info');

  const onKey = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLElement;
    if (el.matches('.c-no')) {
      const i = Number(el.dataset.no);
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isEdit && !RO && !rows[i]!.sent) {
        e.preventDefault();
        if (isEmpty(k, rows[i] as GridRow)) {
          removeRow(i);
          after.current = () => gbRef.current?.querySelector<HTMLElement>(`.c-no[data-no="${Math.min(i, rows.length - 2)}"]`)?.focus();
        } else toast('내용이 있는 행은 행 끝의 삭제 버튼으로 지우세요', 'info');
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        el.click();
      }
      return;
    }
    if (!el.classList.contains('gi')) return;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    const row = rows[r];
    const col = cols[c];
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (el.tagName === 'SELECT' && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const o = [...(el as HTMLSelectElement).options].find((x) => x.value && x.value.toUpperCase() === e.key.toUpperCase());
      if (o) {
        e.preventDefault();
        if ((el as HTMLSelectElement).value !== o.value && row && col) setCell(row.rid, col, o.value, false);
      }
      return;
    }
    if ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'Enter' && !e.ctrlKey && !e.metaKey)) acceptCell(el as HTMLInputElement, row, col, e.key);
    if (e.key === 'Tab') {
      if (!tabAnchor.current || tabAnchor.current.r !== r) tabAnchor.current = { r, c };
      const L = [...(gbRef.current?.querySelectorAll<HTMLInputElement>('.gi') ?? [])].filter((x) => !x.disabled);
      const j = L.indexOf(el as HTMLInputElement) + (e.shiftKey ? -1 : 1);
      if (j >= 0 && j < L.length) {
        e.preventDefault();
        L[j]!.focus();
        L[j]!.select?.();
      }
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      tabAnchor.current = null;
      if (isEdit || RO) return;
      addRowsAt(1, r + 1);
      focusCell(r + 1, firstEd());
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const tc = tabAnchor.current && tabAnchor.current.r === r ? tabAnchor.current.c : c;
      tabAnchor.current = null;
      if (r + 1 < rows.length) {
        focusCell(r + 1, tc);
        after.current?.();
        after.current = null;
      } else if (!isEdit && !RO) {
        addRowsAt(1);
        focusCell(r + 1, tc);
      }
      return;
    }
    if (e.key === 'Delete' && !isEdit && !RO && rows.length > 1 && isEmpty(k, rows[r] as GridRow) && (el.tagName === 'SELECT' || !(el as HTMLInputElement).value)) {
      e.preventDefault();
      removeRow(r);
      focusCell(Math.min(r, rows.length - 2), c);
    }
  };
  /** Tab · Enter: 추천 도메인 확정 · 목록 칸 첫 맞는 값(목업 acceptCell) */
  const acceptCell = (el: HTMLInputElement, row: GridRow | EditRow | undefined, col: GridCol | undefined, key: string) => {
    if (!row || !col || el.tagName !== 'INPUT' || el.disabled) return;
    if (!isEdit && k === 'term' && col.f === 'dom' && !t(el.value) && (row as GridRow).dsug) {
      el.value = (row as GridRow).dsug!;
      setCell(row.rid, col, (row as GridRow).dsug!, false);
      return;
    }
    if (!t(el.value)) return;
    if (col.cb) {
      if (resolveOpt(col, row, el.value) !== null) return;
      const m = firstMatch(
        optsOf(col, row)
          .filter((x) => x[0] !== '')
          .map((x) => [x[0], x[1].replace(/ \((작성 중|바구니)\)$/, '')] as const),
        el.value,
      );
      if (m && key === 'Enter') {
        setCell(row.rid, col, m[0], false);
        setFocus(null);
      }
      return;
    }
    if (col.list && key === 'Enter') {
      const L = (col.list === 'dl-cdom' ? codeDomList : domList)(D.rows, lk).map(([d]) => [d, d] as const);
      if (L.some((x) => x[0] === t(el.value))) return;
      const m = firstMatch(L, el.value);
      if (m) setCell(row.rid, col, m[0], false);
    }
  };
  const onFocusIn = (e: FocusEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLElement;
    if (k === 'code') {
      const tr = el.closest<HTMLElement>('tr.gr');
      const row = tr && rows[Number(tr.dataset.r)];
      if (row) setVsel(row.rid);
    }
    if (!el.classList.contains('gi')) return;
    const col = cols[Number(el.dataset.c)];
    const r = rows[Number(el.dataset.r)];
    setFocus(col?.cb && r ? { rid: r.rid, f: col.f, text: dispOf(col, r, valOf(r, col)) } : null);
  };
  const onFocusOut = (e: FocusEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLElement;
    if (!el.classList.contains('gi')) return;
    const col = cols[Number(el.dataset.c)];
    const r = rows[Number(el.dataset.r)];
    if (!col?.cb || !r) return;
    setFocus(null);
    if (isEdit) {
      if (!t((r as EditRow).cur[col.f])) setCell(r.rid, col, (r as EditRow).orig[col.f] ?? '', false);
    } else if (!t((r as GridRow).v[col.f]) && defOf(k, col.f)) setCell(r.rid, col, defOf(k, col.f)!, false);
  };
  const onInput = (r: GridRow | EditRow, col: GridCol, raw: string) => {
    let v = raw;
    if (col.cb) {
      setFocus({ rid: r.rid, f: col.f, text: raw });
      const o = resolveOpt(col, r, raw);
      if (o !== null) v = o;
    }
    setCell(r.rid, col, v, true);
  };
  const onBlurUpper = (r: GridRow | EditRow, col: GridCol, raw: string) => {
    if (col.up && raw !== raw.toUpperCase()) setCell(r.rid, col, raw.toUpperCase(), false);
  };

  /* ---- 붙여넣기(목업 gb paste) ---- */
  const onPaste = (e: ClipboardEvent<HTMLTableSectionElement>) => {
    const el = e.target as HTMLElement;
    if (!el.classList.contains('gi') || RO) return;
    const body = (e.clipboardData.getData('text/plain') || e.clipboardData.getData('text') || '').replace(/\r/g, '').replace(/\n+$/, '');
    if (!/[\t\n]/.test(body)) {
      // 한 칸 붙여넣기는 입력 칸이 받는다 — 값이 같으면 change가 생기지 않으니 용어 약어 칸은 여기서 직접 입력으로 기록한다(F-715 · R4-03)
      const c = cols[Number(el.dataset.c)];
      const row = !isEdit && k === 'term' && c?.f === 'abbr' ? (D.rows.term[Number(el.dataset.r)] as GridRow | undefined) : undefined;
      if (row && c && body === (el as HTMLInputElement).value) setCell(row.rid, c, body, true);
      return;
    }
    e.preventDefault();
    const s = clone(SR.current);
    const Dx = s.mode === 'basket' && s.bk ? s.bk : s;
    const snap = JSON.stringify({ rows: Dx.rows, edit: Dx.edit });
    const L: Array<GridRow | EditRow> = isEdit ? Dx.edit.filter((x) => x.k === k) : Dx.rows[k];
    const ed = cols.map((c, i) => (c.calc ? -1 : i)).filter((i) => i >= 0);
    const r0 = Number(el.dataset.r);
    const c0 = Number(el.dataset.c);
    const start = ed.indexOf(c0);
    let r = r0;
    let n = 0;
    let bad = 0;
    const over: string[] = [];
    const drop: string[] = [];
    for (const line of body.split('\n')) {
      while (L[r]?.sent) r++;
      if (!L[r]) {
        if (isEdit) {
          drop.push(line.split('\t')[0]!);
          continue;
        }
        L.push(blankRow(k));
      }
      const row = L[r]!;
      line.split('\t').forEach((val, j) => {
        const ci = ed[start + j];
        if (ci == null) {
          if (t(val)) over.push(t(val));
          return;
        }
        const col = cols[ci]!;
        const fb = isEdit ? ((row as EditRow).orig[col.f] ?? '') : (defOf(k, col.f) ?? '');
        const res = pastedValue(col, row, val, fb);
        if (res.bad) bad++;
        if (isEdit) (row as EditRow).cur[col.f] = res.v;
        else {
          const g = row as GridRow;
          g.v[col.f] = res.v;
          if (k === 'domain' && col.f === 'ty' && (res.v === 'D' || res.v === 'T')) g.v.len = g.v.sc = '';
          if (k === 'term' && col.f === 'abbr') {
            g.abbrT = !!res.v;
            delete g.ld;
          }
          if ((k === 'term' || k === 'entity-term') && col.f === 'name') g.an = res.v;
        }
      });
      // 공통 코드에는 대상 시스템이 없다 — 붙인 값도 비운다(BH-dict-grid-031)
      if (k === 'code') {
        if (!isEdit && (row as GridRow).v.scope !== '시스템') (row as GridRow).v.sys = '';
        if (isEdit && (row as EditRow).cur['적용 범위'] !== '시스템') (row as EditRow).cur['대상 시스템'] = '';
      }
      r++;
      n++;
    }
    putS(s); // 사용자 동작: 붙여넣기
    focusCell(r0, c0);
    const qq = (X: string[]) => X.slice(0, 3).map((x) => `‘${x}’`).join(', ') + (X.length > 3 ? ` 외 ${X.length - 3}` : '');
    const parts = [`${n}행 붙임`];
    if (bad) parts.push(`선택 값 오류 ${bad}칸 — 목록에 없는 값은 그대로 두고 오류로 표시했습니다`);
    if (over.length) parts.push(`범위를 넘친 ${over.length}칸(${qq(over)}) — 표의 마지막 열을 넘어 넣지 않았습니다`);
    if (drop.length) parts.push(`고칠 행이 모자라 넣지 못한 ${drop.length}행(${qq(drop)}) — 고칠 항목을 먼저 추가하세요`);
    if (!bad && !over.length && !drop.length) parts.push('칸마다 바로 검사했습니다');
    setPaste({ snap, tab: k, r0, r1: r - 1, parts, warn: !!(bad || over.length || drop.length) });
  };
  const hidePaste = () => setPaste(null);
  const firstErr = () => {
    const P = paste;
    const go = () => {
      after.current = () => {
        const gb = gbRef.current;
        if (!gb) return;
        const trs = [...gb.querySelectorAll<HTMLElement>('tr.gr')];
        const inR = (tr: HTMLElement) => !P || (Number(tr.dataset.r) >= P.r0 && Number(tr.dataset.r) <= P.r1);
        const td = trs.filter(inR).map((tr) => tr.querySelector<HTMLElement>('td.cc.er')).find(Boolean) ?? gb.querySelector<HTMLElement>('td.cc.er');
        if (!td) return toast('오류 칸이 없습니다', 'info');
        const inp = td.querySelector<HTMLInputElement>('.gi:not(:disabled)') ?? td.parentElement?.querySelector<HTMLInputElement>('.gi:not(:disabled)');
        td.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
        inp?.focus();
        inp?.select?.();
      };
    };
    if (P && P.tab !== S.tab) {
      go();
      mutate((s) => { // 사용자 동작: [첫 오류로] — 붙인 탭으로
        s.tab = P.tab;
      });
    } else {
      go();
      after.current?.();
      after.current = null;
    }
  };

  /* ---- 행 작업 ---- */
  const onClickGb = (e: React.MouseEvent<HTMLTableSectionElement>) => {
    const tgt = e.target as HTMLElement;
    const no = tgt.closest<HTMLElement>('.c-no');
    if (no) {
      const tr = no.parentElement!;
      // 코드 탭: 고른 행 = 아래 코드값 표가 보여 주는 코드(React가 그린다)
      if (k === 'code') return setVsel(rows[Number(tr.dataset.r)]?.rid ?? '');
      const on = !tr.classList.contains('sel');
      gbRef.current?.querySelectorAll('tr.gr.sel').forEach((x) => {
        x.classList.remove('sel');
        x.setAttribute('aria-selected', 'false');
      });
      tr.classList.toggle('sel', on);
      tr.setAttribute('aria-selected', String(on));
      return;
    }
    // 담기 · 반영이 서버 판정을 기다리는 동안에는 행을 바꾸지 않는다(R1-06)
    if (sendP.current) return;
    const aw = tgt.closest<HTMLElement>('[data-addw]');
    if (aw) return addWord(aw.dataset.addw!);
    const b = tgt.closest<HTMLElement>('[data-act]');
    if (!b) return;
    const i = Number(b.closest<HTMLElement>('tr')!.dataset.r);
    const r = rows[i]!;
    const act = b.dataset.act;
    if (act === 'unlock') return unlock(r);
    if (isEdit) {
      if (act === 'del')
        mutate((s) => { // 사용자 동작: [목록에서 빼기]
          const E = editList(s);
          E.splice(
            E.findIndex((x) => x.rid === r.rid),
            1,
          );
        });
      return;
    }
    const g = r as GridRow;
    if (act === 'dup') {
      // 약어 잠금 상태도 같이 옮긴다 — 잠금(abbrT) · 미정(ld). 미정을 빼면 복제한 행의 불러온 약어가 판별 없이 자동값으로 덮인다
      editRows((L) => L.splice(i + 1, 0, { rid: blankRow(k).rid, v: { ...g.v }, ...(g.an ? { an: g.an } : {}), ...(g.abbrT ? { abbrT: g.abbrT } : {}), ...(g.ld ? { ld: { ...g.ld } } : {}), ...(g.dg ? { dg: g.dg } : {}), ...(g.vals ? { vals: g.vals.map((x) => ({ ...x, rid: vblank().rid })) } : {}), ...(g.valBase ? { valBase: g.valBase } : {}) }));
      focusCell(i + 1, firstEd());
    }
    if (act === 'del') {
      const keep = clone(g);
      const kk = k;
      removeRow(i);
      if (!isEmpty(k, g))
        toast(`${i + 1}행을 지웠습니다${isBk && g.bkey ? ' — [바구니에 반영]하면 바구니에서도 빠집니다' : ''}`, 'info', [
          {
            label: '실행 취소',
            fn: () =>
              mutate((s) => { // 사용자 동작: 행 삭제 알림의 [실행 취소]
                const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
                R[kk].splice(i, 0, keep);
              }),
          },
        ]);
    }
  };
  const goWord = (w: string) => {
    const i = SR.current.rows.word.findIndex((r) => t(r.v.name) === w);
    mutate((s) => { // 사용자 동작: 알림의 [단어 탭으로]
      s.tab = 'word';
    });
    if (i >= 0) focusCell(i, 1);
  };
  const addWord = (w: string) => {
    const L = D.rows.word;
    if (L.some((r) => t(r.v.name) === w)) return toast(`‘${w}’은(는) 단어 탭에 이미 있습니다`, 'info', [{ label: '단어 탭으로', fn: () => goWord(w) }]);
    mutate((s) => { // 사용자 동작: [단어 탭에 추가]
      const R = s.mode === 'basket' && s.bk ? s.bk.rows : s.rows;
      const empty = R.word.find((r) => !r.sent && isEmpty('word', r));
      const row = empty ?? blankRow('word');
      row.v.name = w;
      row.v.abbr = '';
      if (!empty) R.word.push(row);
    });
    toast(`단어 탭에 ‘${w}’ 행을 추가했습니다 — 영문약어명을 채우세요`, 'success', [{ label: '단어 탭으로', fn: () => goWord(w) }]);
  };
  const unlock = (r: GridRow | EditRow) => {
    const before = basketSnapshot(me.id).items.length;
    let after2 = before;
    const er = r as EditRow;
    const it = isEdit ? null : itemOf(k, r as GridRow, cctx);
    updateBasket((cur) => {
      const items = er.id ? cur.items.filter((x) => !(x.id === er.id && x.op === 'change')) : cur.items.filter((x) => !(!x.id && x.kind === it!.kind && x.name === it!.name));
      after2 = items.length;
      return { ...cur, items };
    });
    mutate((s) => { // 사용자 동작: [다시 고치기]
      const R = s.mode === 'basket' && s.bk ? s.bk : s;
      const x = isEdit ? R.edit.find((y) => y.rid === r.rid) : R.rows[s.tab].find((y) => y.rid === r.rid);
      if (x) x.sent = false;
    });
    toast(after2 !== before ? '바구니에서 뺐습니다 — 고친 뒤 다시 담으세요' : '바구니에 없던 행입니다(이미 신청했거나 비웠음) — 다시 고칠 수 있습니다', 'info');
  };

  /* ---- 담기 · 반영 · 지우기 ---- */
  const openBasket = { label: '바구니 열기', fn: () => void nav('/dictionary?basket=1') };
  type St = (r: GridRow | EditRow, k: GridKind, edit: boolean) => RowState;
  const reflect = (stOf: St) => {
    const B = S.bk!;
    // 불러올 때 값 그대로인 행은 바구니의 지금 값을 둔다 — 다른 탭에서 고친 내용을 덮지 않는다(TPG6F04-03)
    const same = (r: GridRow | EditRow) => untouched(B, r);
    const built = new Map<string, Built>();
    const adds: BasketRow[] = [];
    let errN = 0;
    for (const kk of KINDS)
      B.rows[kk].forEach((r) => {
        if (same(r)) return void built.set(r.bkey!, 'keep');
        const s = stOf(r, kk, false);
        if (s === 'empty') return r.bkey ? void built.set(r.bkey, null) : undefined;
        if (s === 'err') {
          errN++;
          if (r.bkey) built.set(r.bkey, 'keep');
          return;
        }
        const it = itemOf(kk, r, cctx);
        if (r.bkey) built.set(r.bkey, it);
        else adds.push(it);
      });
    for (const r of B.edit) {
      if (same(r)) {
        built.set(r.bkey!, 'keep');
        continue;
      }
      const s = stOf(r, r.k, true);
      if (s === 'none') {
        if (r.bkey) built.set(r.bkey, null);
        continue;
      }
      if (s === 'err') {
        errN++;
        if (r.bkey) built.set(r.bkey, 'keep');
        continue;
      }
      const it = changeRowOf(r);
      if (r.bkey) built.set(r.bkey, it);
      else adds.push(it);
    }
    let res = { upd: 0, rm: 0, add: 0, dup: 0 };
    updateBasket((cur) => {
      const x = reflectBasket(cur.items, B.keys, built, adds);
      res = x;
      return { ...cur, items: x.items };
    });
    void loadBk(B.view).then((nb) =>
      sysMutate((s) => {
        s.bk = nb;
      }),
    );
    toast(`바구니에 반영했습니다 — 고침 ${res.upd} · 새로 ${res.add} · 뺌 ${res.rm}${res.dup ? ` · 이미 있는 ${res.dup}건 건너뜀` : ''}${errN ? ` · 오류 ${errN}행은 바구니의 원래 내용 유지` : ''}`, 'success', [openBasket]);
  };
  const sending = useRef(false);
  const send = async () => {
    if (RO) return deny();
    if (sending.current) return;
    hidePaste();
    // 최신 입력에 대한 서버 판정이 끝난 결과로 실행한다(TPG6F04-06)
    sending.current = true;
    let done!: () => void;
    sendP.current = new Promise<void>((res) => (done = res));
    setBusy(true);
    try {
      await sendNow();
    } catch {
      // 응답 처리 중 예외 — 알리고 잠금을 푼다(처리되지 않은 거부 없음)
      if (alive.current) toast(isBk ? '바구니에 반영하지 못했습니다 — 다시 시도하세요' : '바구니에 담지 못했습니다 — 다시 시도하세요', 'danger');
    } finally {
      sending.current = false;
      sendP.current = null;
      if (alive.current) setBusy(false);
      done();
    }
  };
  const sendNow = async () => {
    const P = await verdict();
    if (!P) return;
    const stOf: St = (r, kk, edit) => stateOf(r, kk, edit, P.get(r.rid) ?? []);
    if (isBk) return reflect(stOf);
    const list: Array<{ rid: string; row: BasketRow }> = [];
    let errN = 0;
    if (isEdit)
      S.edit.forEach((r) => {
        const s = stOf(r, r.k, true);
        if (s === 'err') errN++;
        if (s === 'ok' || s === 'warn') list.push({ rid: r.rid, row: changeRowOf(r) });
      });
    else
      KINDS.forEach((kk) =>
        S.rows[kk].forEach((r) => {
          const s = stOf(r, kk, false);
          if (s === 'err') errN++;
          if (s === 'ok' || s === 'warn') list.push({ rid: r.rid, row: itemOf(kk, r, cctx) });
        }),
      );
    if (!list.length) return toast(errN ? `담을 행이 없습니다 — 오류 ${errN}행을 먼저 고치세요` : '담을 행이 없습니다', 'info');
    let res = { added: 0, merged: 0, skipped: 0 };
    updateBasket((cur) => {
      const r = addToBasket(cur, isEdit ? list.map((x) => x.row) : orderRows(list.map((x) => x.row)));
      res = r;
      return r.basket;
    });
    const sent = new Set(list.map((x) => x.rid));
    sysMutate((s) => {
      KINDS.forEach((kk) => s.rows[kk].forEach((r) => sent.has(r.rid) && (r.sent = true)));
      s.edit.forEach((r) => sent.has(r.rid) && (r.sent = true));
    });
    toast(`${res.added + res.merged}건을 바구니에 담았습니다${res.merged ? `(이미 담긴 변경 ${res.merged}건은 칸별로 합침)` : ''}${res.skipped ? ` · ${res.skipped}건은 이미 바구니에 있어 건너뜀` : ''}${errN ? ` · 오류 ${errN}행은 남겨 두었습니다` : ''}`, 'success', [openBasket]);
  };
  const clearAll = () => {
    if (RO) return deny();
    if (isBk || sendP.current) return;
    const keep = clone(S);
    hidePaste();
    mutate((s) => { // 사용자 동작: [모두 지우기]
      if (isEdit) s.edit = [];
      else s.rows = emptyRows();
    });
    // 사용자 동작: [모두 지우기] 알림의 [실행 취소](putS)
    toast(isEdit ? '고치기 목록을 비웠습니다' : '작성 중인 행을 모두 지웠습니다', 'info', [{ label: '실행 취소', fn: () => putS(keep) }]);
  };
  const restoreClear = () => {
    hidePaste();
    const keep = clone(S);
    if (sendP.current) return;
    putS(freshState()); // 사용자 동작: 복원 안내 [비우기]
    setRestored(0);
    // 사용자 동작: [비우기] 알림의 [실행 취소](putS)
    toast('이전에 쓰던 행을 비웠습니다', 'info', [{ label: '실행 취소', fn: () => putS(keep) }]);
  };

  /* ---- 방식 · 탭 · 찾기 ---- */
  const setMode = (m: Mode) => {
    // 담기 · 반영이 서버 판정을 기다리는 중이면 끝난 뒤에 바꾼다 — 바구니 표가 담기 전 바구니로 열리지 않게(목업은 담기가 바로 끝난다)
    const wait = sendP.current;
    if (wait) return void wait.then(() => alive.current && setMode(m));
    touch(); // 세대를 올리는 곳 ③ — 사용자 동작: 작성 방식 버튼(같은 방식을 다시 눌러도 올린다)
    const cur = SR.current;
    // 바구니를 읽다 만 상태(늦은 답을 버림)에서는 다시 누르면 다시 읽는다
    if (m === cur.mode && !(m === 'basket' && !cur.bk)) return;
    hidePaste();
    if (m === 'basket') return enterBasket(false);
    // 도메인분류는 이 화면에서 고치지 않는다 — 고치기로 가면 단어 탭부터(목업 922)
    const tab = m === 'edit' ? editTabOf(cur.tab, cur.edit, false) : cur.tab;
    mutate((s) => { // 사용자 동작: 작성 방식 버튼
      s.mode = m;
      s.tab = tab;
    });
    if (m === 'edit') setQk(qkOf(tab));
  };
  const switchTab = (kk: GridKind) => {
    if (kk === S.tab) return;
    touch(); // 세대를 올리는 곳 ④ — 사용자 동작: 종류 탭(클릭 · ← →). 표 내용은 바꾸지 않아 판정 대기 중에도 받는다
    tabGen.current++; // 탭만 옮긴 세대 — 바구니 표 읽기는 이것만 올랐으면 답을 버리지 않는다(TP4003c-03)
    sysMutate((s) => {
      s.tab = kk;
    });
    if (isEdit && kk !== 'class') setQk(qkOf(kk));
  };
  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    // 보고 있는 탭에서 옮긴다(목업 ktabs — 자동 활성 탭이라 화살표 = 선택, F-1236 · 02-flows 변경 기록 2026-12-13)
    const i = KINDS.indexOf(S.tab);
    const j = (i + (e.key === 'ArrowRight' ? 1 : KINDS.length - 1)) % KINDS.length;
    const kk = KINDS[j]!;
    switchTab(kk);
    after.current = () => document.querySelector<HTMLElement>(`#ktabs [data-k="${kk}"]`)?.focus();
  };
  useEffect(() => {
    if (!kbOpen) return;
    const close = (ev: MouseEvent) => {
      if (!(ev.target as HTMLElement).closest('#kb-help, #kb-tg')) setKbOpen(false);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [kbOpen]);
  const pick = async () => {
    if (RO) return deny();
    if (!picked.size) return toast('찾기 결과에서 고칠 항목을 고르세요', 'info');
    const L = [...picked].map((id) => ({ id, kind: found?.L.find((x) => x.id === id)?.kind }));
    setPicked(new Set());
    // 넣을 목록은 누른 때의 것(바구니 표 / 고치기) — 응답이 늦어도 그 목록에 넣는다(TPG6F04-04 · 목업 955 ~ 966)
    const toBk = isBk;
    const g = gen.current;
    const { added, bad } = await loadEdits(L, true);
    if (!alive.current) return;
    if (bad.length) toast(`고칠 수 없는 항목은 넣지 않았습니다: ${bad.join(', ')}`, 'info');
    const target = (s: GridState) => (toBk ? s.bk?.edit : s.edit);
    const fresh = added.filter((r) => !(target(SR.current) ?? []).some((e) => e.id === r.id));
    if (!fresh.length || !target(SR.current)) return;
    sysMutate((s) => {
      const E = target(s);
      if (!E) return;
      E.push(...fresh.filter((r) => !E.some((e) => e.id === r.id)));
      if (g === gen.current && !fresh.some((r) => r.k === s.tab)) s.tab = fresh[0]!.k;
    });
    toast(`${fresh.length}건을 고칠 행으로 넣었습니다 — 바꾼 칸만 변경 신청이 됩니다${isBk ? ' · [바구니에 반영]하면 바구니에 더해집니다' : ''}`, 'success');
  };

  /* ---- 집계(목업 drawFoot) ---- */
  const T = { ok: 0, warn: 0, err: 0, sent: 0 };
  (isBk ? [false, true] : [isEdit]).forEach((ed) =>
    KINDS.forEach((kk) => {
      const c = counts(kk, ed);
      T.ok += c.ok;
      T.warn += c.warn;
      T.err += c.err;
      T.sent += c.sent;
    }),
  );
  const nSend = T.ok + T.warn;
  const sendDim = RO || (!isBk && !nSend);
  // [첫 오류로] — 붙인 탭의 표에 막는 칸이 있을 때(다른 탭을 보고 있어도 — 누르면 붙인 탭으로 돌아간다)
  const pasteErr = paste ? (isEdit ? D.edit.filter((r) => r.k === paste.tab) : D.rows[paste.tab]).some((r) => nB(probsOf(r.rid)) > 0) : false;

  /* ---- 칸 그리기(목업 cellHTML · patch) ---- */
  const cellOf = (r: GridRow | EditRow, i: number, col: GridCol, ci: number): ReactNode => {
    const ps = probsOf(r.rid);
    const mine = ps.filter((p) => colOf(cols, p.f) === ci);
    const bl = mine.some((p) => p.lvl === 'block');
    const wn = !bl && mine.length > 0;
    let title = mine.map((p) => p.msg).join('\n');
    let chg = false;
    if (isEdit) {
      const er = r as EditRow;
      chg = (er.cur[col.f] ?? '') !== (er.orig[col.f] ?? '');
      if (chg) title = `원래 값: ${er.orig[col.f] || '(빈 값)'}${title ? `\n${title}` : ''}`;
    }
    const cls = `cc w-${col.w}${bl ? ' er' : ''}${wn ? ' wn' : ''}${chg ? ' chg' : ''}`;
    if (col.calc) {
      return (
        <td key={col.f} className={cls} data-c={ci} title={title || undefined}>
          <span className={col.mono ? 'calc mono' : 'calc'}>{col.calc(r as GridRow) || '—'}</span>
        </td>
      );
    }
    const val = valOf(r, col);
    const dis = RO || bkLoading || busy || !!r.sent || !!col.dis?.(r as GridRow);
    const common = { className: col.mono ? 'gi mono' : 'gi', 'data-r': i, 'data-c': ci, 'aria-label': `${col.l} ${i + 1}행`, 'aria-invalid': bl, disabled: dis };
    let inner: ReactNode;
    if (col.cb) {
      const shown = focus && focus.rid === r.rid && focus.f === col.f ? focus.text : dispOf(col, r, val);
      inner = <input {...common} value={shown} list={`dlc-${ci}`} placeholder="입력해 고르기" autoComplete="off" spellCheck={false} onChange={(e) => onInput(r, col, e.target.value)} />;
    } else if (col.sel) {
      let o = optsOf(col, r);
      if (val && !o.some((x) => x[0] === val)) o = [...o, [val, `${val} (선택할 수 없는 값)`]];
      inner = (
        <select {...common} value={val} onChange={(e) => setCell(r.rid, col, e.target.value, false)}>
          {o.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      );
    } else {
      const ph = !isEdit && k === 'term' && col.f === 'dom' ? ((r as GridRow).dsug ?? '') : (col.ph ?? undefined);
      inner = (
        <input
          {...common}
          value={val}
          list={col.list === true ? 'dl-dom' : col.list}
          placeholder={ph || undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => onInput(r, col, e.target.value)}
          onBlur={(e) => onBlurUpper(r, col, e.target.value)}
        />
      );
    }
    return (
      <td key={col.f} className={cls} data-c={ci} title={title || undefined}>
        {inner}
      </td>
    );
  };
  /** 행 아래 문구 · 단어 분석 · 연쇄 용어(목업 patch 543 ~ 552) */
  const mrowOf = (r: GridRow | EditRow): ReactNode => {
    const ps = r.sent ? [] : probsOf(r.rid);
    const msgs = ps.map((p, j) => {
      const ci = colOf(cols, p.f);
      return (
        <span key={j} className={`msg ${p.lvl === 'block' ? 'er' : 'wn'}`}>
          <span className="ml">{ci >= 0 ? cols[ci]!.l : '행'}</span> {p.msg}
          {ruleRefHref(p.rule) ? (
            <>
              {' '}
              <Link className="rule-ref" to={ruleRefHref(p.rule)!}>
                기준 보기
              </Link>
            </>
          ) : null}
        </span>
      );
    });
    let an: ReactNode = null;
    const g = r as GridRow;
    if (!isEdit && !r.sent && (k === 'term' || k === 'entity-term') && g.an && g.an === t(g.v.name)) {
      const n = t(g.v.name);
      const m = k === 'entity-term' ? entSuffix(n, POL) : null;
      const parts = decomp(m ? n.slice(0, -m.w.length) : n, batchWords(D.rows.word), lk);
      an = (
        <div className="anl">
          <span className="muted">단어 분석</span>
          {parts.map((p, j) =>
            p.unknown ? (
              <Fragment key={j}>
                <span className="wchip unk">{p.w} · 미등록</span>
                {RO ? null : (
                  <button type="button" className="btn sm ghost" data-addw={p.w} disabled={busy}>
                    <Icon name="plus" size={12} />단어 탭에 추가
                  </button>
                )}
              </Fragment>
            ) : (
              <span key={j} className={p.nw ? 'wchip nw' : 'wchip'}>
                {p.w}
                <span className="mono">{p.abbr || '약어 미입력'}</span>
                {p.nw ? '· 작성 중' : !p.ok ? '· 승인 전' : ''}
              </span>
            ),
          )}
          {m ? (
            <span className="wchip">
              {m.w}
              <span className="mono">{POL.naming.sep + m.a}</span>
            </span>
          ) : null}
        </div>
      );
    }
    if (isEdit && k === 'word') {
      const L = cascadeOf(r as EditRow, POL.naming.sep);
      if (L.length)
        an = (
          <div className="anl">
            <span className="muted">이 단어를 쓰는 용어 {L.length}건도 함께 바뀝니다 — 같은 신청에 자동으로 들어갑니다</span>
            {L.slice(0, 12).map((x, j) => (
              <span key={j} className="wchip">
                {x.nm ? `${x.nm[0]} → ${x.nm[1]}` : x.name}
                {x.ab ? (
                  <span className="mono">
                    {x.ab[0]} → {x.ab[1]}
                  </span>
                ) : null}
              </span>
            ))}
            {L.length > 12 ? <span className="caption muted">외 {L.length - 12}건</span> : null}
          </div>
        );
    }
    if (!msgs.length && !an) return null;
    return (
      <>
        {msgs.length ? <div>{msgs}</div> : null}
        {an}
      </>
    );
  };
  const statusOf = (r: GridRow | EditRow): ReactNode => {
    const s = stOf(r, k, isEdit);
    const ps = probsOf(r.rid);
    if (s === 'empty') return <span className="caption muted">빈 행</span>;
    if (s === 'none') return <span className="caption muted">변경 없음</span>;
    if (s === 'sent') return <span className="badge b-info">담김</span>;
    if (s === 'err') return <span className="badge b-danger">오류 {nB(ps)}</span>;
    if (s === 'warn') return <span className="badge b-warning">경고 {nW(ps)}</span>;
    return (
      <>
        <span className="badge b-success">정상</span>
        {isEdit ? <span className="caption muted"> {changed(r as EditRow).length}칸</span> : null}
      </>
    );
  };
  const actOf = (r: GridRow | EditRow): ReactNode => {
    if (RO) return null;
    if (r.sent)
      return (
        <button type="button" className="btn sm ghost" data-act="unlock" disabled={busy}>
          다시 고치기
        </button>
      );
    if (isEdit)
      return (
        <button type="button" className="btn sm ghost u-w-28 u-p-0 u-jc-c" data-act="del" aria-label="목록에서 빼기" title="목록에서 빼기" disabled={busy}>
          <Icon name="x" size={14} />
        </button>
      );
    return (
      <>
        <button type="button" className="btn sm ghost u-w-28 u-p-0 u-jc-c" data-act="dup" aria-label="행 복제" title="행 복제" disabled={busy}>
          <Icon name="copy" size={14} />
        </button>
        <button type="button" className="btn sm ghost u-w-28 u-p-0 u-jc-c" data-act="del" aria-label="행 삭제" title="행 삭제" disabled={busy}>
          <Icon name="x" size={14} />
        </button>
      </>
    );
  };

  const ncol = cols.length + 3;
  const B = S.bk;
  const nN = B ? KINDS.reduce((n, kk) => n + B.rows[kk].filter((r) => r.bkey).length, 0) : 0;
  const nE = B ? B.edit.filter((r) => r.bkey).length : 0;
  const dimProps = (dim: boolean, onAct: () => void, onDim: () => void = deny) => ({ 'aria-disabled': dim || undefined, disabled: busy, onClick: () => (dim ? onDim() : onAct()) });
  const KN = KIND_NAME[k];
  const eresAll = found?.L ?? [];
  const failRows = found?.failL ?? [];
  const failIds = new Set(failRows.map((d) => d.id));
  const eres = [...eresAll.slice(0, CAPP), ...failRows];
  const total = found?.total ?? 0;
  const live = useLiveCount(isEdit && found ? `${total}건${total > CAPP ? `, 앞 ${CAPP}건 표시` : ''}` : null);

  return (
    <>
      <div className="page-header">
        <h1>직접 등록</h1>
        <span className="badge" id="crumb">
          기관 사전 · {isBk ? '바구니 표 편집' : isEdit ? '기존 항목 고치기' : '신규 작성'}
        </span>
        <div className="actions">
          {!RO ? (
            <Link className="btn" to="/dictionary?basket=1" id="b-basket">
              <Icon name="basket" />
              사전 바구니
              {basket.items.length ? (
                <span className="bkn" id="bk-n">
                  {basket.items.length}
                </span>
              ) : null}
            </Link>
          ) : null}
        </div>
      </div>
      {/* 사전 화면 탭 줄 + 화면 안내(BH-_shell-053 · 056) */}
      <DictTabs />
      <div className="page-body">
        <div className="main">
          <div className="gtop">
            {RO ? (
              <div className="banner warning" id="ro-banner">
                <Icon name="warn" size={14} />
                <div className="grow">
                  <b>조회 전용</b> — 사전 신청 권한(<span id="ro-perm">{permName}</span>)이 없어 내용을 보기만 할 수 있습니다. 모델러 · DA 역할이 필요합니다. 관리자에게 권한을 요청하세요.
                </div>
              </div>
            ) : null}
            {restored ? (
              <div className="banner info" id="restore-banner">
                <Icon name="info" size={14} />
                <div className="grow" id="restore-t">
                  이전에 쓰던 {restored}행을 불러왔습니다 — 자동 저장(이 브라우저 · {me.name})
                </div>
                <button className="btn sm" type="button" id="b-restore-clear" {...dimProps(RO, restoreClear)}>
                  비우기
                </button>
              </div>
            ) : null}
            {isBk && B ? (
              <div className="banner info" id="bk-banner">
                <Icon name="basket" size={14} />
                <div className="grow" id="bk-t">
                  {B.keys.length ? (
                    <>
                      <b>바구니 {B.keys.length}건을 표로 열었습니다</b> — 고친 뒤 [바구니에 반영]
                    </>
                  ) : (
                    <>
                      <b>바구니가 비어 있습니다</b> — 표에 새로 쓴 뒤 [바구니에 반영]하면 담깁니다
                    </>
                  )}
                  {B.skip ? ` · 표에 보이지 않는 ${B.skip}건(사용 중지 · 삭제 · 자동 연쇄 용어 변경 등)은 그대로 둡니다` : ''}
                </div>
                <div className="seg bkseg" role="group" aria-label="바구니 항목 보기" id="bview">
                  {(['new', 'edit'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      data-v={v}
                      disabled={busy}
                      className={B.view === v ? 'on' : ''}
                      aria-pressed={B.view === v}
                      onClick={() =>
                        v !== B.view &&
                        mutate((s) => { // 사용자 동작: 바구니 보기(추가 · 변경) 전환
                          s.bk!.view = v;
                          if (v === 'edit') s.tab = editTabOf(s.tab, s.bk!.edit, false);
                        })
                      }
                    >
                      {v === 'new' ? `추가 항목 ${nN}` : `변경 항목 ${nE}`}
                    </button>
                  ))}
                </div>
                <button
                  className="btn sm"
                  type="button"
                  id="b-bk-reload"
                  {...dimProps(RO, () => {
                    if (sendP.current) return;
                    touch(); // 사용자 동작: [다시 불러오기]
                    hidePaste();
                    const keep = clone(B);
                    enterBasket(true, () =>
                      toast('바구니를 다시 불러왔습니다 — 반영하지 않은 표의 고침은 버렸습니다', 'info', [
                        {
                          label: '실행 취소',
                          fn: () =>
                            mutate((s) => { // 사용자 동작: [다시 불러오기] 알림의 [실행 취소]
                              s.bk = keep;
                            }),
                        },
                      ]),
                    );
                  })}
                >
                  다시 불러오기
                </button>
              </div>
            ) : null}
            {paste ? (
              <div className={`banner ${paste.warn ? 'warning' : 'info'}`} id="paste-banner" role="status" aria-live="polite">
                <Icon name="info" size={14} />
                <div className="grow" id="paste-t">
                  {paste.parts.map((p, i) => (
                    <Fragment key={i}>
                      {i ? ' · ' : ''}
                      {i === 0 ? <b>{p}</b> : p}
                    </Fragment>
                  ))}
                </div>
                {pasteErr ? (
                  <button className="btn sm" type="button" id="b-paste-err" onClick={firstErr}>
                    첫 오류로
                  </button>
                ) : null}
                <button
                  className="btn sm"
                  type="button"
                  id="b-paste-undo"
                  onClick={() => {
                    const s0 = JSON.parse(paste.snap) as { rows: Record<GridKind, GridRow[]>; edit: EditRow[] };
                    mutate((s) => { // 사용자 동작: [붙여넣기 되돌리기]
                      const X = s.mode === 'basket' && s.bk ? s.bk : s;
                      X.rows = s0.rows;
                      X.edit = s0.edit;
                      s.tab = paste.tab;
                    });
                    hidePaste();
                    toast('붙여넣기를 되돌렸습니다', 'info');
                  }}
                >
                  붙여넣기 되돌리기
                </button>
                <button className="btn sm ghost u-w-28 u-p-0 u-jc-c" type="button" id="b-paste-x" aria-label="결과 알림 닫기 — 붙여 넣은 내용은 그대로" title="결과 알림 닫기 — 붙여 넣은 내용은 그대로" onClick={hidePaste}>
                  <Icon name="x" size={14} />
                </button>
              </div>
            ) : null}
            <div className="flowrow">
              <div className="seg" role="group" aria-label="작성 방식" id="mode">
                {MODES.map(([m, l]) => (
                  <button key={m} type="button" data-mode={m} className={S.mode === m ? 'on' : ''} aria-pressed={S.mode === m} disabled={busy} onClick={() => setMode(m)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="tabs ktabs" id="ktabs" role="tablist" aria-label="종류" onKeyDown={onTabKey}>
            {GRID_KINDS.map(([kk, l], i) => {
              const c = counts(kk, isEdit);
              return (
                <button
                  key={kk}
                  type="button"
                  role="tab"
                  data-k={kk}
                  aria-selected={kk === k}
                  className={kk === k ? 'on' : ''}
                  onMouseDown={(e) => e.button === 0 && switchTab(kk)}
                  onClick={() => switchTab(kk)}
                >
                  <span className="stepn">{i + 1}</span>
                  {l} <span className="n">{c.n}</span>
                  {c.err ? <span className="terr">오류 {c.err}</span> : null}
                </button>
              );
            })}
          </div>
          {k === 'word' ? (
            <div className="khint caption muted" id="khint">
              형식단어는 Y/N만 씁니다 — 분류 연결은 <Link to="/domain-groups">도메인 그룹 · 분류</Link> 화면(또는 1번 도메인분류 탭의 연결 형식단어)에서 합니다
            </div>
          ) : null}
          {k === 'code' ? (
            <div className="khint caption muted" id="khint">
              코드 행을 고르면 아래 표에서 그 코드의 값을 씁니다 · 코드 하나(값 포함)가 바구니 1건입니다{isEdit ? ` · 공통(행정표준) 코드는 ${COMMON_RO}` : ''}
            </div>
          ) : null}

          {!isEdit ? (
            <div className="gbar" id="gbar">
              <button
                className="btn sm"
                type="button"
                id="b-add1"
                {...dimProps(RO, () => {
                  addRowsAt(1);
                  focusCell(D.rows[k].length, firstEd());
                })}
              >
                <Icon name="plus" size={14} />행 추가
              </button>
              <button
                className="btn sm"
                type="button"
                id="b-add5"
                {...dimProps(RO, () => {
                  const n = D.rows[k].length;
                  addRowsAt(5);
                  focusCell(n, firstEd());
                })}
              >
                <Icon name="plus" size={14} />
                5행 추가
              </button>
              <span className="u-rel">
                <button
                  type="button"
                  className="btn ghost sm"
                  id="kb-tg"
                  aria-expanded={kbOpen}
                  aria-controls="kb-help"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setKbOpen((o) => !o);
                  }}
                  onKeyDown={(ev) => ev.key === 'Escape' && setKbOpen(false)}
                >
                  ⌨ 단축키
                </button>
                <div
                  className={kbOpen ? 'menu kbhelp open' : 'menu kbhelp'}
                  id="kb-help"
                  role="note"
                  onKeyDown={(ev) => {
                    if (ev.key === 'Escape') {
                      setKbOpen(false);
                      document.getElementById('kb-tg')?.focus();
                    }
                  }}
                >
                  <ul className="caption">
                    <li>
                      <kbd>Tab</kbd> · <kbd>Shift+Tab</kbd> 칸 이동
                    </li>
                    <li>
                      <kbd>Enter</kbd> 다음 행 첫 칸(Tab을 시작한 열 · 마지막 행이면 새 행)
                    </li>
                    <li>
                      목록 칸은 글자를 쳐서 고르고 <kbd>Enter</kbd>(타입은 C · V · N · D · T 한 글자)
                    </li>
                    <li>
                      <kbd>Ctrl+Enter</kbd> 행 추가 · 빈 행에서 <kbd>Delete</kbd> 삭제
                    </li>
                    <li>엑셀이나 표를 복사해 칸에 붙여 넣으면 그 칸부터 채웁니다</li>
                  </ul>
                </div>
              </span>
            </div>
          ) : (
            <div className="esearch" id="esearch">
              <div className="srow">
                <input className="input" id="q" type="search" placeholder="이름 · 영문약어명 · 초성 찾기" aria-label="고칠 항목 찾기 — 이름, 영문약어명, 초성" value={q} onChange={(e) => setQ(e.target.value)} />
                <select className="input" id="qk" aria-label="종류 거르기" value={qk} onChange={(e) => setQk(e.target.value)}>
                  {QK.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
                <button className="btn sm" type="button" id="b-pick" {...dimProps(RO || !picked.size, () => void pick(), RO ? deny : () => toast('찾기 결과에서 고칠 항목을 고르세요', 'info'))}>
                  <Icon name="plus" size={14} />
                  고칠 항목 추가{picked.size ? ` (${picked.size})` : ''}
                </button>
                <span className="caption muted">기관 사전의 승인된 항목만 고칠 수 있습니다 — 신청 중 · 공통 · 삭제 보관 제외. 공통(행정표준) 코드는 원문이라 보기만 합니다.</span>
              </div>
              <div className="eres">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th className="ck" />
                      <th>ID</th>
                      <th>종류</th>
                      <th>이름</th>
                      <th>영문약어명</th>
                      <th className="r">사용처</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody id="eres">
                    {eres.length ? (
                      eres.map((d) => {
                        const ro = !(d.src === 'org' && isGridKind(d.kind));
                        const added = editList(S).some((r) => r.id === d.id);
                        // 상세를 읽지 못함 — 고칠 수 있는지 알 수 없어 고를 수 없다(R1-07)
                        const fail = failIds.has(d.id);
                        return (
                          <tr key={d.id}>
                            <td className="ck">
                              <input
                                type="checkbox"
                                aria-label={`${d.name} 선택`}
                                checked={added || (!fail && picked.has(d.id))}
                                disabled={added || RO || ro || fail}
                                onChange={(e) =>
                                  setPicked((cur) => {
                                    const n = new Set(cur);
                                    if (e.target.checked) n.add(d.id);
                                    else n.delete(d.id);
                                    return n;
                                  })
                                }
                              />
                            </td>
                            <td className="mono">{d.id}</td>
                            <td>{DICT_KIND_NAME[d.kind]}</td>
                            <td>{d.name}</td>
                            <td className="mono">{d.abbr}</td>
                            <td className="num">—</td>
                            <td>
                              {ro ? (
                                <>
                                  <span className="badge b-end">조회 전용</span> <span className="caption muted">{COMMON_RO}</span>
                                </>
                              ) : fail ? (
                                <>
                                  <span className="badge b-end">확인 실패</span> <span className="caption muted">고칠 수 있는지 확인하지 못했습니다</span>{' '}
                                  <button type="button" className="btn sm ghost" aria-label={`${d.name} 다시 확인`} onClick={() => setRetry((n) => n + 1)}>
                                    다시 확인
                                  </button>
                                </>
                              ) : added ? (
                                <span className="badge b-info">추가됨</span>
                              ) : d.status !== 'active' ? (
                                <span className="badge b-end">사용 중지</span>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })
                    ) : found ? (
                      <tr className="er none">
                        <td colSpan={7}>{q || qk ? '필터에 맞는' : ''} 고칠 수 있는 항목이 없습니다 (신청 중 · 공통 · 삭제 보관 제외)</td>
                      </tr>
                    ) : null}
                    {total > CAPP ? (
                      <tr className="er-more">
                        <td colSpan={7} className="caption u-warning u-tc">
                          {total.toLocaleString()}건 중 앞 {CAPP}건만 보여 줍니다 — 이름 · 약어를 더 입력하거나 종류로 좁히세요
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="gscroll">
            <table className="tbl grid" id="grid">
              <thead id="gh">
                <tr>
                  <th>상태</th>
                  <th className="c-no">#</th>
                  {cols.map((c) => (
                    <th key={c.f} data-auto={c.calc ? '자동' : undefined}>
                      {c.l}
                    </th>
                  ))}
                  <th>
                    <span className="sr-only">행 작업</span>
                  </th>
                </tr>
              </thead>
              <tbody id="gb" ref={gbRef} onKeyDown={onKey} onFocus={onFocusIn} onBlur={onFocusOut} onPaste={onPaste} onClick={onClickGb} onMouseDown={() => (tabAnchor.current = null)}>
                {isEdit && k === 'class' ? (
                  <tr className="er">
                    <td colSpan={ncol}>
                      도메인분류는 이 화면에서 고치지 않습니다 — <Link to="/domain-groups">도메인 그룹 · 분류</Link> 화면에서 고치세요.
                    </td>
                  </tr>
                ) : isEdit && !rows.length ? (
                  <tr className="er">
                    <td colSpan={ncol}>
                      위에서 검색해 고칠 {josa(KN, '을/를')} 고르고 [고칠 항목 추가]를 누르세요. 사전 화면의 여러 항목 선택에서도 넘어옵니다.
                    </td>
                  </tr>
                ) : (
                  rows.map((r, i) => {
                    const m = mrowOf(r);
                    return (
                      <Fragment key={r.rid}>
                        <tr className={`gr${r.sent ? ' locked' : ''}${m ? ' hasm' : ''}${codeRow?.rid === r.rid ? ' sel' : ''}`} data-r={i} aria-selected={codeRow ? codeRow.rid === r.rid : undefined}>
                          <td className="c-st" data-st="">
                            {statusOf(r)}
                          </td>
                          <td className="c-no" tabIndex={0} data-no={i} aria-label={`${i + 1}행 선택`}>
                            {i + 1}
                          </td>
                          {cols.map((c, ci) => cellOf(r, i, c, ci))}
                          <td className="c-act">{actOf(r)}</td>
                        </tr>
                        <tr className="mrow" data-m={i} hidden={!m}>
                          <td colSpan={ncol}>{m}</td>
                        </tr>
                      </Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {k === 'code' && (codeRow || !isEdit) ? (
            <CodeValueTable
              key={codeRow?.rid ?? ''}
              vals={codeRow ? (codeRow.vals ?? []) : null}
              name={codeRow ? (isEdit ? (codeRow as EditRow).cur['코드명'] : (codeRow as GridRow).v.name) ?? '' : ''}
              dom={codeRow ? t(isEdit ? (codeRow as EditRow).spec : (codeRow as GridRow).v.dom) : ''}
              dict={specDict}
              passed={!!codeRow && judgedIn(srv).has(codeRow.rid) && !probsOf(codeRow.rid).some((p) => p.f === 'vals' && p.lvl === 'block')}
              lock={codeLock}
              edited={isEdit && !!codeRow && changed(codeRow as EditRow).includes('코드값')}
              onChange={setVals}
            />
          ) : null}

          <div className="gfoot">
            <div className="cnt" id="cnt" role="status" aria-live="polite">
              <span>
                {isBk ? '바구니 표 · ' : isEdit ? '변경 행 · ' : ''}정상 {T.ok}
              </span>
              <span>경고 {T.warn}</span>
              <span>오류 {T.err}</span>
              {T.sent ? <span>담김 {T.sent}</span> : null}
              <span className="caption muted">{isBk ? '추가 · 변경 전체 기준 · 오류 행은 바구니의 원래 내용을 그대로 둡니다' : '6종 전체 기준 · 경고는 담을 수 있고 오류 행은 남습니다'}</span>
            </div>
            <span className="grow" />
            {!isBk ? (
              <button className="btn" type="button" id="b-clear" {...dimProps(RO, clearAll)}>
                모두 지우기
              </button>
            ) : null}
            <button className="btn primary" type="button" id="b-send" {...dimProps(sendDim, () => void send(), RO ? deny : () => void send())}>
              <Icon name="basket" />
              <span id="b-send-t">{isBk ? `바구니에 반영 (${nSend})` : `${isEdit ? '변경 행' : '정상 행'} 바구니에 담기 (${nSend})`}</span>
            </button>
          </div>
        </div>
      </div>
      <datalist id="dl-dom">
        {domList(D.rows, lk).map(([d, h]) => (
          <option key={d} value={d}>
            {h}
          </option>
        ))}
      </datalist>
      <datalist id="dl-cdom">
        {k === 'code'
          ? codeDomList(D.rows, lk).map(([d, h]) => (
              <option key={d} value={d}>
                {h}
              </option>
            ))
          : null}
      </datalist>
      <div id="dls">
        {cols.map((c, ci) =>
          c.cb ? (
            <datalist key={c.f} id={`dlc-${ci}`}>
              {datalistOf(c, rows[0] ?? null).map(([v, h]) => (
                <option key={v} value={v}>
                  {h}
                </option>
              ))}
            </datalist>
          ) : null,
        )}
      </div>
      <div id="list-live" className="sr-only" role="status">
        {live}
      </div>
      <span hidden data-classes={liveClasses(lk).length} />
    </>
  );
}

/** 경로 가드 403 문구 */
export const GRID_WHAT = '직접 등록';
