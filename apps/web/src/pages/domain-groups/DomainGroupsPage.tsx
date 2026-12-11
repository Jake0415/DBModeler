/**
 * 도메인 그룹 · 분류(SC-17) — 목업 docs/ux/mockups/domain-groups.html. 경로 가드(RequirePerm dict.view)를 지난 사람만 그린다.
 * - 그룹 추가 · 수정 · 사용 중지는 dict.group(DA)이 결재 없이 바로, 분류 추가 · 변경 · 사용 중지는 dict.request가 사전 바구니에 담아 신청
 * - 역할이 없으면 숨김, 지금만 못 하면 흐리게 + 이유. 저장 · 담기 직전에 계정 · 권한을 다시 확인하고 서버가 또 본다
 * - 주소 q · src · st · sel(새 분류 행 선택은 남기지 않는다)
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import type { ApiResult } from '@neodb/api-client';
import type { ApiError, DomainGroupStatus } from '@neodb/domain';
import { josa, type PermId } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { accessFor } from '../../session/access';
import { actorRefused } from '../../session/actor';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence, failureText } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { applyIdentity, ME_QUERY_KEY } from '../../session/sessionIdentity';
import { Icon } from '../../shell/icons';
import { DictTabs } from '../../shell/PageGuide';
import { useToast } from '../../shell/Toast';
import { DICT_NEED } from '../dictionary/DictionaryPage';
import { addRows, newRowKey, replaceChg, type BasketRow } from '../dictionary/request/basket';
import { basketSnapshot, updateBasketNow, useBasket } from '../dictionary/request/basketStore';
import { invalidateDictCtx, useDictCtx } from '../dictionary/request/ctx';
import { useCheckPolicy } from '../rules/policyPort';
import { useDocTitle } from '../useDocTitle';
import { ChgTag, ClassPanel, GroupPanel, PendPanel, PendTag, SrcTag, StTag, type Mode } from './DetailPanel';
import { DG_KEY, dgCreate, dgList, dgSetStatus, dgUpdate, type DomainClass, type DomainGroup, type DomainGroupList, type GroupBody } from './dgPort';
import { ClassDialog, GroupDialog, StatusDialog } from './Dialogs';
import * as R from './dgRules';
import { dgListKey } from './useDomainGroups';
import './domain-groups.css';

export const DG_WHAT = '도메인 그룹 · 분류';
const COLS = 8;
/** ‘이름’ + 조사 */
const q_ = (w: string, pair: string) => `‘${w}’${josa(w, pair).slice(w.length)}`;

type Sel = { t: 'g' | 'c' | 'p' | '?'; id: string } | null;
type Dlg = { k: 'group'; id: string | null } | { k: 'status'; id: string; /** 열 때 정한 목표 상태 */ to: DomainGroupStatus } | { k: 'class' } | null;

class ListError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

/** 화면 낭독기에 건수 — 입력이 멈춘 뒤 한 번 */
function useLive(text: string): string {
  const [said, setSaid] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSaid(text), 500);
    return () => clearTimeout(t);
  }, [text]);
  return said;
}

/** 계정이 바뀌면 화면을 새로 만든다(D-056) */
export function DomainGroupsPage() {
  const me = useMeData();
  return <PageBody key={me.id} />;
}

function PageBody() {
  useDocTitle('도메인 그룹 · 분류 · NeoDB');
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const idem = useIdempotency();
  const group = accessFor(me, 'dict.group', today);
  const request = accessFor(me, 'dict.request', today);

  const [init] = useState(() => R.readUrl(loc.search));
  const [cond, setCond] = useState<R.Cond>({ q: init.q, src: init.src, st: init.st });
  const [sel, setSel] = useState<Sel>(init.sel ? { t: '?', id: init.sel } : null);
  /** 펼친 그룹 — null = 모두 */
  const [opened, setOpened] = useState<ReadonlySet<string> | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const focusTo = useRef<string | null>(null);

  const list = useQuery<DomainGroupList, ListError>({
    queryKey: dgListKey(me.id),
    queryFn: async ({ signal }) => {
      const r = await dgList(api, signal);
      if (!r.ok) throw new ListError(r.status, r.error);
      return r.data;
    },
    staleTime: 0,
    retry: false,
  });
  const [basket] = useBasket(me.id);
  // 사전 문맥(형식단어 · 같은 이름 검사)은 무거워 폼을 열었을 때만
  const dictCtx0 = useDictCtx(request.state !== 'show' || !(mode === 'chg' || dlg?.k === 'class'));
  // 저장된 지금 검수 기준이 세션에 한 번 읽은 문맥의 기준보다 앞선다(사전 · 직접 등록 화면과 같다)
  const saved = useCheckPolicy();
  const dictCtx = dictCtx0 && saved ? { ...dictCtx0, policy: saved } : dictCtx0;

  const v = list.data ? R.viewOf(list.data, basket.items) : null;
  const trimmed: R.Cond = { ...cond, q: cond.q.trim() };
  const open = opened ?? new Set(v?.items.map((g) => g.id));
  const tree = v ? R.treeOf(v, trimmed, open) : null;
  const classes = v?.items.flatMap((g) => g.classes) ?? [];
  const fws = dictCtx ? dictCtx.dict.filter((w) => w.kind === 'word' && w.isFormat && w.status === 'active').map((w) => w.name) : classes.filter((c) => c.status === 'active' && c.fw).map((c) => c.fw);

  const selG = sel ? v?.items.find((g) => g.id === sel.id && sel.t !== 'c' && sel.t !== 'p') : undefined;
  const selC = sel && !selG && sel.t !== 'p' ? classes.find((c) => c.id === sel.id) : undefined;
  const selP = sel?.t === 'p' ? v?.pend.find((p) => p.key === sel.id) : undefined;
  const shown = !!(selG || selC || selP);
  // 없는 그룹 · 분류면 선택을 푼다
  useEffect(() => {
    if (!sel || !v || list.isFetching || shown) return;
    setSel(null);
    setMode(null);
  }, [sel, v, list.isFetching, shown]);

  /* ---- 주소 ---- */
  const urlSel = sel && sel.t !== 'p' ? sel.id : null;
  const seen = useRef(loc.search);
  /** 쓰고 나서 아직 주소에 나타나지 않은 값 — 이동은 조금 늦게 반영된다 */
  const wrote = useRef(new Set<string>());
  useEffect(() => {
    const moved = loc.search !== seen.current;
    seen.current = loc.search;
    const mine = wrote.current.delete(loc.search);
    // 이 화면이 쓴 주소가 아니면(다른 링크로 옴 · 뒤로 가기) 그 주소로 연다
    if (moved && !mine) {
      wrote.current.clear();
      const u = R.readUrl(loc.search);
      setCond({ q: u.q, src: u.src, st: u.st });
      setSel(u.sel ? { t: '?', id: u.sel } : null);
      setMode(null);
      return;
    }
    const next = R.writeUrl(loc.search, cond, urlSel);
    if (next === loc.search) return;
    wrote.current.add(next);
    void nav({ pathname: loc.pathname, search: next, hash: loc.hash }, { replace: true });
  }, [cond, urlSel, loc.search, loc.pathname, loc.hash, nav]);
  useLayoutEffect(() => {
    const t = focusTo.current;
    if (!t) return;
    focusTo.current = null;
    (document.querySelector<HTMLElement>(t) ?? document.getElementById('dg-q'))?.focus();
  });
  const said = useLive(tree ? `그룹 ${tree.nG}개, 분류 ${tree.nC}개` : '');

  const here = safeReturnTo(loc.pathname + loc.search + loc.hash);
  if (list.error) {
    const r = authRedirect(list.error.status, list.error.error, here, { need: DICT_NEED, what: DG_WHAT });
    if (r) return <Navigate to={r.to} replace state={r.state} />;
  }

  /* ---- 저장 · 담기 ---- */
  const login = (status: number, error: ApiError): boolean => {
    const to = authRedirect(status, error, here);
    if (to) void nav(to.to, { replace: true, state: to.state });
    return !!to;
  };
  /** 하기 직전 확인 — 다른 탭에서 계정이 바뀌었거나 권한이 없어졌으면 알리고 false. 계정이 바뀌었으면 나 · 캐시를 새 계정으로 바꿔 앞 사람의 폼을 버린다(D-056 — 화면 key=me.id) */
  const allowed = async (perm: PermId, deny: string): Promise<boolean> => {
    const who = await api.call('authGetMe', {});
    if (!who.ok) {
      if (!login(who.status, who.error)) toast(failureText('처리', who.error), 'danger');
      return false;
    }
    if (who.data.id !== me.id) {
      toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
      applyIdentity(qc, who.data);
      qc.setQueryData(ME_QUERY_KEY, who.data);
      return false;
    }
    if (accessFor(who.data, perm, today).state === 'show') return true;
    toast(deny, 'danger');
    void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
    return false;
  };
  const once = async (fn: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  /** reached = 실패해 다시 읽은 목록이 이미 목표대로면 알리고 true */
  const saveGroup = (send: () => Promise<ApiResult<DomainGroup>>, done: (g: DomainGroup) => void, reached?: (now: DomainGroupList | undefined) => boolean) =>
    once(async () => {
      if (!(await allowed('dict.group', R.NOT_DA))) return;
      const r = await send();
      if (!r.ok) {
        if (actorRefused(r) || (r.status === 401 && login(r.status, r.error))) return;
        const f = R.groupFailure(r.status, r.error);
        if (f.reload) {
          await qc.invalidateQueries({ queryKey: DG_KEY });
          if (reached?.(qc.getQueryData<DomainGroupList>(dgListKey(me.id)))) return;
        }
        if (f.close) setDlg(null);
        toast(f.text, 'danger');
        return;
      }
      await qc.invalidateQueries({ queryKey: DG_KEY });
      invalidateDictCtx(qc);
      setDlg(null);
      done(r.data);
    });
  const putGroup = (g: DomainGroup | null, body: GroupBody) => {
    if (g)
      return saveGroup(
        () => dgUpdate(api, g, body),
        () => toast(`도메인 그룹 ${q_(body.name, '을/를')} 수정했습니다`),
      );
    return saveGroup(
      async () => {
        const r = await dgCreate(api, body, idem.key(JSON.stringify(body)));
        idem.settle(r);
        return r;
      },
      (x) => {
        pick({ t: 'g', id: x.id });
        setOpened((cur) => (cur ? new Set([...cur, x.id]) : cur));
        toast(`도메인 그룹 ${q_(x.name, '을/를')} 추가했습니다 — 변경 기록에 남겼습니다`);
      },
    );
  };
  /** status = 창을 열 때의 목표 — 지금 상태에서 뒤집지 않는다(남이 먼저 바꿨으면 거꾸로 저장된다) */
  const putStatus = (g: DomainGroup, status: DomainGroupStatus, why: string) => {
    const reached = (now: DomainGroup | undefined): boolean => {
      if (now?.status !== status) return false;
      setDlg(null);
      toast(`도메인 그룹 ${q_(now.name, '은/는')} 이미 ${R.ST_LABEL[status]} 상태입니다`, 'info');
      return true;
    };
    if (reached(g)) return;
    // 실행 때 다시 본다 — 그사이 바구니에 담은 분류 등
    const why2 = R.groupBlocks(R.viewOf(list.data!, basketSnapshot(me.id).items), g).status;
    if (why2) {
      toast(why2, 'danger');
      setDlg(null);
      return;
    }
    void saveGroup(
      () => dgSetStatus(api, g, { status, why }),
      () => toast(`도메인 그룹 ‘${g.name}’ → ${R.ST_LABEL[status]}`),
      (now) => reached(now?.items.find((y) => y.id === g.id)),
    );
  };

  const openBasket = { label: '바구니 열기', fn: () => void nav('/dictionary?basket=1') };
  /** 바구니에 한 줄 — 이미 있으면 false */
  const put = (row: BasketRow): boolean => {
    let added = false;
    updateBasketNow(me.id, (cur) => {
      const r = addRows({ ...cur, id: cur.id ?? newRowKey() }, [row]);
      added = r.added > 0;
      return r.basket;
    });
    return added;
  };
  const addClass = (vals: R.ClassValues) =>
    once(async () => {
      if (!v || !(await allowed('dict.request', R.NO_REQ))) return;
      const row = R.addRow(vals, v);
      const ok = put(row);
      setDlg(null);
      if (!ok) return toast(`분류 ${q_(row.name, '은/는')} 이미 바구니에 있습니다`, 'info');
      setSel(null);
      setMode(null);
      toast(`분류 ${q_(row.name, '을/를')} 바구니에 담았습니다 — 도메인 신청과 함께 결재하면 순서대로 반영됩니다`, 'success', [openBasket]);
    });
  /** 변경 · 사용 중지 담기 직전 — 새 목록 · 지금 바구니로 다시 본다. 못 담게 됐으면 알리고 폼을 닫는다 */
  const recheck = async (id: string, kind: 'chg' | 'unuse', doms: string[]): Promise<{ c: DomainClass; view: R.DgView } | null> => {
    if (!(await allowed('dict.request', R.NO_REQ))) return null;
    const got = await list.refetch();
    const view = got.isSuccess ? R.viewOf(got.data, basketSnapshot(me.id).items) : null;
    if (!view) {
      toast(failureSentence('바구니에 담지 않았습니다'), 'danger');
      return null;
    }
    const c = view.items.flatMap((g) => g.classes).find((y) => y.id === id);
    const why = c ? R.classState(c, view, doms)[kind] : '분류가 없어졌습니다';
    if (c && !why) return { c, view };
    toast(why, 'danger');
    setMode(null);
    return null;
  };
  /** 폼을 연 뒤 판이 바뀌었으면 알리고 지금 분류를 돌려준다 — 담지 않는다 */
  const movedOf = (c: DomainClass, base: DomainClass): DomainClass | null => {
    if (c.ver === base.ver) return null;
    toast('그사이 이 분류가 바뀌었습니다 — 새 값을 확인한 뒤 다시 담으세요', 'danger');
    return c;
  };
  const changeClass = async (id: string, vals: R.ClassValues, doms: string[], base: DomainClass): Promise<DomainClass | null> => {
    let moved: DomainClass | null = null;
    await once(async () => {
      const ok = await recheck(id, 'chg', doms);
      if (!ok) return;
      const { c, view } = ok;
      moved = movedOf(c, base);
      if (moved) return;
      const cur = basketSnapshot(me.id);
      const same = cur.items.find((r) => r.kind === 'class' && r.id === id);
      if (R.firstBlock(R.changeProblems(c, vals, { view, fws, basket: cur.items, doms }, same?.op === 'change'))) return;
      const row = R.changeRow(c, vals, view);
      const labels = R.changedLabels(c, vals).join(' · ');
      setMode(null);
      if (same?.op === 'change') {
        updateBasketNow(me.id, (b) => ({ ...b, items: b.items.map((r) => (r.key === same.key ? { ...replaceChg(r, row), ver: c.ver } : r)) }));
        toast(`바구니의 분류 ‘${c.name}’의 변경 내용을 고쳤습니다 — ${labels}`, 'success', [openBasket]);
      } else if (put(row)) toast(`분류 ‘${c.name}’의 변경(${labels})을 바구니에 담았습니다`, 'success', [openBasket]);
      else toast(`분류 ${q_(c.name, '은/는')} 이미 바구니에 다른 작업으로 담겨 있습니다`, 'info');
    });
    return moved;
  };
  const retireClass = async (id: string, why: string, doms: string[], base: DomainClass): Promise<DomainClass | null> => {
    let moved: DomainClass | null = null;
    await once(async () => {
      const ok = await recheck(id, 'unuse', doms);
      if (!ok) return;
      moved = movedOf(ok.c, base);
      if (moved) return;
      setMode(null);
      if (put(R.retireRow(ok.c, why))) toast(`분류 ‘${ok.c.name}’의 사용 중지를 바구니에 담았습니다 — 결재가 끝나면 반영됩니다`, 'success', [openBasket]);
      else toast(`분류 ${q_(ok.c.name, '은/는')} 이미 바구니에 담겨 있습니다`, 'info');
    });
    return moved;
  };

  /* ---- 고르기 · 펼치기 ---- */
  const pick = (s: Sel) => {
    if (s?.id !== sel?.id) setMode(null);
    setSel(s);
  };
  const close = () => pick(null);
  const fold = (id: string, on: boolean) => {
    const next = new Set(open);
    if (on) next.add(id);
    else next.delete(id);
    setOpened(next);
  };
  const clear = (k: keyof R.Cond | 'all') => {
    setCond((c) => ({ q: k === 'all' || k === 'q' ? '' : c.q, src: k === 'all' || k === 'src' ? '' : c.src, st: k === 'all' || k === 'st' ? '' : c.st }));
    focusTo.current = '#lh button[data-gclr]';
  };
  const rowProps = (t: 'g' | 'c' | 'p', id: string, cls: string) => {
    const on = !!sel && sel.id === id;
    return {
      className: `click${cls}${on ? ' sel' : ''}`,
      'data-t': t,
      'data-id': id,
      tabIndex: 0,
      onClick: () => pick({ t, id }),
      onKeyDown: (e: KeyboardEvent<HTMLTableRowElement>) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter') pick({ t, id });
        if (t !== 'g' || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
        e.preventDefault();
        fold(id, e.key === 'ArrowRight');
      },
    };
  };
  const pendRow = (p: R.Pend) => (
    <tr key={p.key} {...rowProps('p', p.key, ' pend')}>
      <td className="nm cn">{p.name}</td>
      <td className="mono">{p.fw || '—'}</td>
      <td className="muted">{p.desc}</td>
      <td>
        <SrcTag src="org" />
      </td>
      <td>
        <PendTag p={p} />
        {p.doc ? <span className="caption muted mono"> {p.doc}</span> : null}
      </td>
      <td className="num faint">—</td>
      <td className="num faint">0</td>
      <td className="num faint">0</td>
    </tr>
  );

  const dlgG = dlg && dlg.k !== 'class' && dlg.id ? v?.items.find((g) => g.id === dlg.id) : undefined;
  const chips = R.condChips(trimmed);
  const total = v ? `그룹 ${v.items.length} · 분류 ${R.classCount(v)}` : '';
  const x: R.FormCtx | null = v ? { view: v, fws, basket: basket.items, doms: [] } : null;
  const headBtn = (id: string, access: typeof group, primary: boolean, label: string, fn: () => void): ReactNode =>
    access.state === 'hidden' ? null : (
      <button type="button" className={primary ? 'btn primary' : 'btn'} id={id} disabled={access.state === 'dim' || !v} title={access.state === 'dim' ? access.reason : undefined} onClick={fn}>
        <Icon name="plus" />
        {label}
      </button>
    );

  return (
    <>
      <div className="page-header">
        <h1>도메인 그룹 · 분류</h1>
        <span className="badge" id="sum">
          {v ? `공통 그룹 ${v.items.filter((g) => g.src === 'common').length} · 기관 그룹 ${v.items.filter((g) => g.src === 'org').length}` : ''}
        </span>
        <div className="actions">
          {request.state === 'show' ? (
            <Link className="btn" to="/dictionary?basket=1" id="b-basket">
              <Icon name="basket" />
              사전 바구니
              {basket.items.length ? (
                <span className="fcount" id="bk-n">
                  {basket.items.length}
                </span>
              ) : null}
            </Link>
          ) : null}
          {headBtn('b-gadd', group, false, '그룹 추가', () => setDlg({ k: 'group', id: null }))}
          {/* 변경 · 사용 중지 폼이 열려 있으면 그 폼의 담기가 강조 단추다 */}
          {headBtn('b-cadd', request, !(selC && mode), '분류 추가 신청', () => setDlg({ k: 'class' }))}
        </div>
      </div>
      <DictTabs />
      <div className="page-body dg">
        <div className="main">
          <div className="toolbar">
            <div className="search">
              <Icon name="search" size={14} />
              <input className="input" id="dg-q" type="search" placeholder="그룹 · 분류 · 형식단어 검색" aria-label="그룹 · 분류 · 형식단어 검색" value={cond.q} onChange={(e) => setCond({ ...cond, q: e.target.value })} />
            </div>
            <Chips label="출처" id="f-src" list={R.SRC_CHIPS} on={cond.src} onPick={(k) => setCond({ ...cond, src: k })} />
            <Chips label="상태" id="f-st" list={R.ST_CHIPS} on={cond.st} onPick={(k) => setCond({ ...cond, st: k })} />
            <span className="grow" />
            <button type="button" className="btn ghost sm" id="x-open" onClick={() => setOpened(null)}>
              모두 펼치기
            </button>
            <button type="button" className="btn ghost sm" id="x-close" onClick={() => setOpened(new Set())}>
              모두 접기
            </button>
          </div>
          <div className="listhead" id="lh">
            {!v || !tree ? (
              list.isFetching ? '불러오는 중' : ''
            ) : chips.length ? (
              <>
                <b className="u-fg">
                  그룹 {tree.nG}개 · 분류 {tree.nC}개
                </b>{' '}
                (전체 {total}){' '}
                <span className="fchips">
                  {chips.map(([k, l]) => (
                    <button key={k} type="button" className="fchip" data-gclr={k} aria-label={`${l} 필터 지우기`} onClick={() => clear(k)}>
                      {l}
                      <Icon name="x" size={12} />
                    </button>
                  ))}
                  <button type="button" className="btn ghost sm" data-gclr="all" onClick={() => clear('all')}>
                    모두 지우기
                  </button>
                </span>{' '}
                · 그룹 순
              </>
            ) : (
              <>
                <b className="u-fg">{R.summary(v)}</b> · 그룹 순
              </>
            )}
          </div>
          <div className="sr-only" role="status" id="list-live">
            {said}
          </div>
          <div className="scroll">
            <table className="tbl" id="tbl">
              <thead>
                <tr>
                  <th>그룹 / 분류</th>
                  <th>연결 형식단어</th>
                  <th>설명</th>
                  <th>출처</th>
                  <th>상태</th>
                  <th className="num">분류 수</th>
                  <th className="num">도메인 수</th>
                  <th className="num">용어 수</th>
                </tr>
              </thead>
              <tbody id="rows">
                {!v && list.isError ? (
                  <tr className="er fail">
                    <td colSpan={COLS} className="caption muted u-tc u-p-24">
                      <span className="et">불러오지 못했습니다</span>
                      <button className="btn sm ghost" type="button" onClick={() => void list.refetch()}>
                        다시 시도
                      </button>
                    </td>
                  </tr>
                ) : null}
                {v && tree && !tree.rows.length && !tree.orphan.length ? (
                  <tr className="er none">
                    <td colSpan={COLS} className="caption muted u-tc u-p-32">
                      <span className="et">필터에 맞는 그룹 · 분류가 없습니다</span>
                      <button className="btn sm ghost" type="button" onClick={() => clear('all')}>
                        모두 지우기
                      </button>
                    </td>
                  </tr>
                ) : null}
                {v && tree?.rows.map((r) => <Rows key={r.g.id} r={r} v={v} rowProps={rowProps} pendRow={pendRow} onFold={fold} />)}
                {tree?.orphan.length ? (
                  <>
                    <tr className="grp off">
                      <td className="nm">
                        <span className="gname">그룹을 찾을 수 없음</span>
                      </td>
                      <td className="faint">—</td>
                      <td className="muted" colSpan={6}>
                        이 분류가 가리키는 그룹({[...new Set(tree.orphan.map((p) => p.groupId || '없음'))].join(', ')})이 없습니다 — 바구니에서 빼거나 다른 그룹으로 다시 신청하세요
                      </td>
                    </tr>
                    {tree.orphan.map(pendRow)}
                  </>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
        <aside className={shown ? 'rpanel open' : 'rpanel'} id="pn-detail" aria-label="그룹 · 분류 상세">
          {v && selG ? <GroupPanel key={selG.id} g={selG} v={v} canGroup={group.state === 'show'} onClose={close} onEdit={() => setDlg({ k: 'group', id: selG.id })} onStatus={() => setDlg({ k: 'status', id: selG.id, to: selG.status === 'active' ? 'retired' : 'active' })} /> : null}
          {v && x && selC ? (
            <ClassPanel
              key={selC.id}
              c={selC}
              g={v.items.find((g) => g.classes.includes(selC))!}
              x={x}
              canReq={request.state === 'show'}
              mode={mode}
              busy={busy}
              onMode={setMode}
              onClose={close}
              onChange={(vals, doms, base) => changeClass(selC.id, vals, doms, base)}
              onRetire={(why, doms, base) => retireClass(selC.id, why, doms, base)}
            />
          ) : null}
          {v && selP ? <PendPanel p={selP} v={v} onClose={close} /> : null}
        </aside>
      </div>
      {v && dlg?.k === 'group' && (!dlg.id || dlgG) ? <GroupDialog g={dlgG ?? null} v={v} busy={busy} onClose={() => setDlg(null)} onGo={(b) => void putGroup(dlgG ?? null, b)} /> : null}
      {dlg?.k === 'status' && dlgG ? <StatusDialog g={dlgG} to={dlg.to} busy={busy} onClose={() => setDlg(null)} onGo={(why) => putStatus(dlgG, dlg.to, why)} /> : null}
      {x && dlg?.k === 'class' ? <ClassDialog x={x} dict={dictCtx} groupId={selG?.id ?? selC?.groupId ?? null} busy={busy} onClose={() => setDlg(null)} onGo={(vals) => void addClass(vals)} /> : null}
    </>
  );
}

function Chips<K extends string>(p: { id: string; label: string; list: ReadonlyArray<readonly [K, string]>; on: K; onPick(k: K): void }) {
  return (
    <span className="flex u-gap-8" id={p.id} role="group" aria-label={p.label}>
      {p.list.map(([k, l]) => (
        <button key={k} type="button" className={p.on === k ? 'chip on' : 'chip'} aria-pressed={p.on === k} onClick={() => p.onPick(k)}>
          {l}
        </button>
      ))}
    </span>
  );
}

type RowProps = (t: 'g' | 'c' | 'p', id: string, cls: string) => Record<string, unknown> & { className: string };
function Rows({ r, v, rowProps, pendRow, onFold }: { r: R.TreeRow; v: R.DgView; rowProps: RowProps; pendRow(p: R.Pend): ReactNode; onFold(id: string, on: boolean): void }) {
  const { g } = r;
  const n = R.pendOf(v, g.id).length;
  return (
    <>
      <tr {...rowProps('g', g.id, g.status === 'active' ? ' grp' : ' grp off')} {...(r.has ? { 'aria-expanded': r.open } : {})}>
        <td className="nm">
          <button
            type="button"
            className={r.has ? 'tw' : 'tw sp'}
            data-tw={g.id}
            aria-expanded={r.open}
            aria-label={`${g.name} ${r.open ? '접기' : '펼치기'}`}
            tabIndex={r.has ? 0 : -1}
            onClick={(e) => {
              e.stopPropagation();
              onFold(g.id, !r.open);
            }}
          >
            <Icon name="down" size={14} />
          </button>
          <span className="gname">{g.name}</span>
        </td>
        <td className="faint">—</td>
        <td className="muted">{g.description}</td>
        <td>
          <SrcTag src={g.src} />
        </td>
        <td>
          <StTag st={g.status} />
          {n ? <span className="caption muted"> +신청 {n}</span> : null}
        </td>
        <td className="num cnt-n">{g.classes.length}</td>
        <td className="num cnt-n">{g.domainCount}</td>
        <td className="num cnt-n">{g.termCount}</td>
      </tr>
      {r.open
        ? r.cs.map((c) => (
            <tr key={c.id} {...rowProps('c', c.id, c.status === 'active' ? '' : ' off')}>
              <td className="nm cn">{c.name}</td>
              <td className="mono">{c.fw}</td>
              <td className="muted">{c.description}</td>
              <td>
                <SrcTag src={c.src} />
              </td>
              <td>
                <StTag st={c.status} />
                <ChgTag c={c} bk={v.inBk.get(c.id)} />
              </td>
              <td className="num faint">—</td>
              <td className="num cnt-n">{c.domainCount}</td>
              <td className="num cnt-n">{c.termCount}</td>
            </tr>
          ))
        : null}
      {r.open ? r.ps.map(pendRow) : null}
    </>
  );
}
