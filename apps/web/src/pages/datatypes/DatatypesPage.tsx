/**
 * 데이터 타입 · 축약명(SC-19) — 목업 docs/ux/mockups/datatypes.html. 경로 가드(RequirePerm dict.view)를 지난 사람만 그린다.
 * 탭 = 해시(#types · #map · #reqs · #log). 주소: ?sel=축약명 · ?sys=시스템(매핑) · ?add=1 · ?req=1(&sys · phys · where · back — 모델 화면에서 옴).
 * 계정 · 역할이 바뀌면(D-056 정체 epoch) 화면을 처음부터 다시 만든다 — 열린 창 · 초안 · 보내던 것이 다음 사람에게 남지 않게.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useBlocker, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { TYPE_ARG_NAME, TYPE_KIND_NAME, type Dbms, type TypeKind } from '@neodb/domain';
import { typeSample, typeScopeText } from '@neodb/rules';
import { useMeData, useToday } from '../../context';
import { canNow } from '../../session/access';
import { safeReturnTo } from '../../session/returnTo';
import { leaveNeedsConfirm } from '../../session/sessionExit';
import { useIdentityEpoch } from '../../session/sessionIdentity';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { DictTabs } from '../../shell/PageGuide';
import { TabPanel, tabFromHash } from '../../shell/Tabs';
import { useAuthExit } from '../dictionary/publication';
import { useTypeMap } from '../system/useCatalog';
import { useDocTitle } from '../useDocTitle';
import { Fail, KindTag, StTag } from './bits';
import { DetailPanel, type Act } from './DetailPanel';
import { MoveDialog, RejectDialog, RequestDialog, StatusDialog, type ReqPre } from './Dialogs';
import { LEAVE, MapTab } from './MapTab';
import { LogTab, ReqsTab } from './OtherTabs';
import { logicalOf, useCurSystem, useTypeRequests, useTypes, type DataType, type TypeRequest } from './port';
import { pinsFor } from './send';
import { TypeDialog, type TypePre } from './TypeDialog';
import { PARTIAL, changedAbs, typeMatch, type MapDraft } from './typeRules';
import './datatypes.css';

export const TYPES_WHAT = '데이터 타입 · 축약명';

type Open = { k: 'add'; pre: TypePre } | { k: Act; t: DataType } | { k: 'request'; pre: ReqPre } | { k: 'reject'; r: TypeRequest };

export function DatatypesPage() {
  const epoch = useIdentityEpoch();
  const loc = useLocation();
  const nav = useNavigate();
  const [mine, setMine] = useState(epoch);
  // 계정이 바뀌면 주소에 남은 앞 사람의 것(요청 · 시스템 · 쓰려는 곳 …)을 지운 뒤에 그린다
  useLayoutEffect(() => {
    if (mine === epoch) return;
    if (loc.search) void nav({ pathname: loc.pathname, search: '', hash: loc.hash }, { replace: true });
    else setMine(epoch);
  }, [mine, epoch, loc, nav]);
  return mine === epoch ? <Body key={epoch} /> : <main className="content" aria-busy="true" />;
}

function Body() {
  useDocTitle(`${TYPES_WHAT} · NeoDB`);
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  const exit = useAuthExit();
  const canAdd = canNow(me, 'type.add', today);
  const canRequest = canNow(me, 'type.request', today);
  const showReqs = canAdd || canRequest;
  const canReq = canRequest && !canAdd;
  const sp = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const back = safeReturnTo(sp.get('back'));

  const q = useTypes();
  const { systems, cur, ready, error: sysError, refetch: sysRefetch } = useCurSystem();
  const reqs = useTypeRequests(showReqs);
  const types = useMemo(() => q.data?.items ?? [], [q.data]);

  const [text, setText] = useState('');
  const [kind, setKind] = useState<TypeKind | ''>('');
  const [all, setAll] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  const [pickSys, setPickSys] = useState<string | null>(null);
  const [draft, setDraft] = useState<MapDraft | null>(null);
  // 보내는 중 상태는 화면 밖(앱 · 계정마다)에 — 다른 화면에 갔다 와도 잇는다(F-1185)
  const pins = pinsFor(useQueryClient(), useIdentityEpoch());

  const tabs = [{ id: 'types', label: '논리 타입 · 축약명' }, { id: 'map', label: '시스템별 매핑' }, ...(showReqs ? [{ id: 'reqs', label: '타입 추가 요청' }] : []), { id: 'log', label: '변경 이력' }];
  const tab = tabFromHash(loc.hash, tabs);
  const goTab = (id: string) => void nav({ pathname: loc.pathname, search: loc.search, hash: `#${id}` }, { replace: true });
  const dirty = !!draft && changedAbs(draft).length > 0;
  const pick = systems.find((s) => s.code === pickSys) ?? cur;

  // 주소가 가리키는 것을 연다 — 주소마다 한 번, 목록이 온 뒤
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (!q.data || !ready || seen.current === loc.search) return;
    seen.current = loc.search;
    const p = (k: string) => sp.get(k) ?? '';
    if (p('sel')) setSel(p('sel'));
    const s = systems.find((x) => x.code === p('sys'));
    if (s && !dirty) setPickSys(s.code);
    if (p('req') === '1' && canReq) setOpen({ k: 'request', pre: { sys: p('sys'), where: p('where'), phys: p('phys') } });
    else if (p('add') === '1' && canAdd) {
      const db = (s ?? cur)?.dbms as Dbms | undefined;
      setOpen({ k: 'add', pre: { ...(s ? { scope: s.code } : {}), ...(p('phys') && db ? { phys: { [db]: p('phys') } } : {}), ...(p('where') ? { desc: `${p('where')}에서 사용` } : {}) } });
    }
  }, [q.data, ready, loc.search, sp, systems, cur, canAdd, canReq, dirty]);

  useEffect(() => {
    if (q.error) exit(q.error);
  }, [q.error]);

  // 저장하지 않은 매핑 — 화면을 떠나기 전에 묻는다
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);
  const blocker = useBlocker((a) => a.currentLocation.pathname !== a.nextLocation.pathname && leaveNeedsConfirm(dirtyRef.current, a));

  const list = types.filter((t) => (!kind || t.kind === kind) && (all || t.status === '사용') && typeMatch(text, t));
  const live = types.filter((t) => t.status === '사용');
  const selected = types.find((t) => t.ab === sel);
  const map = useTypeMap(cur?.code ?? null).data;
  const sysName = (c: string) => systems.find((s) => s.code === c)?.name ?? types.find((t) => t.scope === c)?.scopeName ?? null;
  const sample = (t: DataType) => {
    if (!map) return <span className="faint">—</span>;
    const s = typeSample(logicalOf(t), { code: map.systemCode, dbms: map.dbms, rules: map.rules });
    return s.state === 'not_target' ? <span className="faint">이 시스템 대상 아님</span> : s.type ? <span className="mono">{s.type}</span> : <span className="tm-st wrn">매핑 없음</span>;
  };
  const close = () => setOpen(null);
  const saved = (ab: string) => {
    setOpen(null);
    setSel(ab);
  };
  const register = (r: TypeRequest) => {
    const db = systems.find((s) => s.code === r.system.code)?.dbms as Dbms | undefined;
    setOpen({ k: 'add', pre: { req: { id: r.id, rev: r.rev }, scope: r.system.code, ...(db ? { phys: { [db]: r.phys.toUpperCase() } } : {}), desc: r.where ? `${r.where}에서 사용` : '', why: `${r.id} 요청 — ${r.why}` } });
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = tabs.length;
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    goTab(tabs[to]!.id);
    document.getElementById(`dt-tab-${tabs[to]!.id}`)?.focus();
  };
  const wait = (
    <div className="pad caption muted">
      {q.error ? <Fail error={q.error} retry={q.refetch} /> : sysError ? <Fail error={sysError} retry={sysRefetch} /> : ready && q.data ? '볼 수 있는 시스템이 없습니다' : '불러오는 중'}
    </div>
  );

  const typesPane = (
    <>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={14} />
          <input className="input" id="q" type="search" placeholder="축약명 · 이름 · 물리 타입 검색" aria-label="축약명 · 이름 · 물리 타입 검색" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <span className="flex u-gap-8" id="f-kind" role="group" aria-label="종류">
          {(['', 'std', 'add', 'dbms'] as const).map((k) => (
            <button key={k} type="button" className={kind === k ? 'chip on' : 'chip'} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k ? TYPE_KIND_NAME[k] : '전체'}
            </button>
          ))}
        </span>
        <span className="flex u-gap-8" id="f-st" role="group" aria-label="상태">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" className={all === v ? 'chip on' : 'chip'} aria-pressed={all === v} onClick={() => setAll(v)}>
              {v ? '사용 중지 포함' : '사용'}
            </button>
          ))}
        </span>
      </div>
      <div className="listhead" id="lh" role="status">
        {q.data ? (
          <span>
            <b className="u-fg">{list.length}개</b> (전체 {types.length}) · 표준 1자 · 추가 2~3자{q.data.partial ? ` · ${PARTIAL}` : ''}
          </span>
        ) : null}
      </div>
      <div className="scroll">
        <table className="tbl" id="tbl">
          <thead>
            <tr>
              <th>축약명</th>
              <th>논리 타입</th>
              <th>인자</th>
              <th>종류</th>
              <th>적용 범위</th>
              <th>
                예 · <span id="ex-sys">{cur?.name ?? ''}</span>
              </th>
              <th className="num">도메인</th>
              <th className="num">속성</th>
              <th>상태</th>
            </tr>
          </thead>
          <tbody id="rows">
            {list.map((t) => (
              <tr key={t.ab} className={`click${t.status !== '사용' ? ' off' : ''}${sel === t.ab ? ' sel' : ''}`} data-ab={t.ab} tabIndex={0} aria-selected={sel === t.ab} onClick={() => setSel(t.ab)} onKeyDown={(e) => e.key === 'Enter' && setSel(t.ab)}>
                <td className="ab">{t.ab}</td>
                <td>
                  {t.name}
                  <div className="caption muted">{t.description}</div>
                </td>
                <td className="caption">{TYPE_ARG_NAME[t.arg]}</td>
                <td>
                  <KindTag t={t} />
                </td>
                <td className="caption">{typeScopeText(t, () => t.scopeName)}</td>
                <td>{sample(t)}</td>
                <td className="num cnt-n">{t.usage.domains}</td>
                <td className="num cnt-n">{t.usage.attrs}</td>
                <td>
                  <StTag t={t} />
                </td>
              </tr>
            ))}
            {list.length ? null : (
              <tr className="er none">
                <td colSpan={9} className="caption muted u-tc u-p-32">
                  {q.data ? '조건에 맞는 타입이 없습니다' : q.error ? <Fail error={q.error} retry={q.refetch} /> : '불러오는 중'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="caption muted u-mt-8 set-note">
        축약명은 도메인 이름(분류명 + 축약명 + 길이)에 들어갑니다 — 표준은 영문 대문자 <b>1자</b>, 추가 · DBMS 전용은 <b>2~3자</b>. 쓰는 곳이 있는 축약명은 바꾸지 않고 [새 축약명으로 옮기기]로 도메인 이름까지 함께 바꿉니다.
      </div>
    </>
  );

  /** 열린 창의 타입 — 다시 읽은 값으로 */
  const at = open && 't' in open ? (types.find((x) => x.ab === open.t.ab) ?? open.t) : null;
  const common = { types, pins, onClose: close };
  return (
    <div className="dt">
      <div className="page-header">
        <h1>데이터 타입 · 축약명</h1>
        <span className="badge" id="sum">
          {q.data ? `타입 규칙 v${q.data.ver} · 표준 ${live.filter((t) => t.kind === 'std').length} · 추가 ${live.filter((t) => t.kind !== 'std').length}` : ''}
        </span>
        <div className="actions">
          {canReq ? (
            <button type="button" className="btn" id="b-req" disabled={!ready} onClick={() => setOpen({ k: 'request', pre: { sys: sp.get('sys') ?? '', where: sp.get('where') ?? '', phys: sp.get('phys') ?? '' } })}>
              <Icon name="ext" size={14} />
              타입 추가 요청
            </button>
          ) : null}
          {canAdd ? (
            <button type="button" className="btn primary" id="b-add" disabled={!ready || !q.data} onClick={() => setOpen({ k: 'add', pre: {} })}>
              <Icon name="plus" size={14} />
              타입 등록
            </button>
          ) : null}
        </div>
      </div>
      <DictTabs />
      <div className="tabs page-tabs" role="tablist" aria-label="데이터 타입 화면">
        {tabs.map((t, i) => (
          <button key={t.id} type="button" role="tab" id={`dt-tab-${t.id}`} data-tab={t.id} className={t.id === tab ? 'on' : undefined} aria-selected={t.id === tab} aria-controls={`dt-pane-${t.id}`} tabIndex={t.id === tab ? 0 : -1} onClick={() => goTab(t.id)} onKeyDown={(e) => onKey(e, i)}>
            {t.label}
            {t.id === 'reqs' && canAdd && reqs.data?.open ? (
              <>
                {' '}
                <span className="badge" id="req-n">
                  {reqs.data.open}
                </span>
              </>
            ) : null}
          </button>
        ))}
      </div>
      <div className="page-body">
        <div className="main dt-main">
          <TabPanel scope="dt" id={tab}>
            {tab === 'types' ? (
              typesPane
            ) : tab === 'map' ? (
              pick && q.data ? (
                <MapTab key={pick.code} sys={pick} systems={systems} types={types} onPick={setPickSys} draft={draft} setDraft={setDraft} pins={pins} />
              ) : (
                wait
              )
            ) : tab === 'reqs' ? (
              <ReqsTab q={reqs} canAdd={canAdd} onRegister={register} onReject={(r) => setOpen({ k: 'reject', r })} />
            ) : (
              <LogTab />
            )}
          </TabPanel>
        </div>
        {selected ? <DetailPanel key={selected.ab} t={selected} types={types} onClose={() => setSel(null)} onAct={(k) => setOpen({ k, t: selected })} /> : null}
      </div>
      {open?.k === 'add' ? <TypeDialog {...common} t={null} pre={open.pre} systems={systems} back={back} onSaved={saved} /> : null}
      {open?.k === 'edit' && at ? <TypeDialog {...common} t={at} pre={{}} systems={systems} back={back} onSaved={saved} /> : null}
      {(open?.k === 'move' || open?.k === 'promote') && at ? <MoveDialog {...common} t={at} mode={open.k} sysName={sysName} onSaved={saved} /> : null}
      {(open?.k === 'stop' || open?.k === 'reuse') && at ? <StatusDialog t={at} reuse={open.k === 'reuse'} pins={pins} onClose={close} /> : null}
      {open?.k === 'request' ? (
        <RequestDialog
          {...common}
          pre={open.pre}
          systems={systems}
          back={back}
          onSent={() => {
            close();
            goTab('reqs');
          }}
        />
      ) : null}
      {open?.k === 'reject' ? <RejectDialog r={open.r} pins={pins} onClose={close} /> : null}
      {blocker.state === 'blocked' ? <ConfirmDialog {...LEAVE} onCancel={() => blocker.reset()} onOk={() => blocker.proceed()} /> : null}
    </div>
  );
}
