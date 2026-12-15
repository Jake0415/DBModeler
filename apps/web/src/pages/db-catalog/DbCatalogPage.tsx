/**
 * DB 카탈로그(SC-50) — 목업 docs/ux/mockups/db-catalog.html · assets/dbcat.js(C1 계약 docs/ux/review/customer-feedback-1201/03-c1-contract.md).
 * 경로 /db-catalog?system=<코드>&src=&tab=&snap=&q=&sel=&f= — 메뉴: 시스템 홈 [DB 카탈로그].
 * - 시스템: 주소의 system → 없으면 지금 시스템(curSystemOf). 사용 중지 · 삭제한 시스템은 설정 권한이 있으면 그대로 열고(쓰기 막음),
 *   없으면 볼 수 있는 다른 시스템을 열고 알린다(SYS_REDIRECT — 주소의 system은 요청한 시스템 그대로, UV-02).
 * - 권한(rules canUser): dbcat.view 없음 = 화면 대신 ‘볼 권한이 없습니다’(서버 403도 같음), dbcat.collect 없음 = 수집 버튼 흐리게 + 이유,
 *   dbcat.source 없음 = [원천 관리] 숨김. 쓰기 판정 순서는 domain dbcatWriteGate(권한 → 대체 시스템 → 시스템 상태 → 원천 중지).
 * - 탭: 수집 · 수집 이력(판 수) · 테이블 · 컬럼 · 모델 비교 · 표준 준수(C2 — MatchTab, 주소 basis · mf · mq · cf · cq).
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { System } from '@neodb/api-client';
import { canUser, type PermId } from '@neodb/rules';
import { useMeData, useToday } from '../../context';
import { authRedirect } from '../../session/authRedirect';
import { canNow, meToActor, rulesCtxFor } from '../../session/access';
import { safeReturnTo } from '../../session/returnTo';
import { usePageGuide } from '../../shell/PageGuide';
import { useOpenedSystem } from '../../shell/openedSystem';
import { useToast } from '../../shell/Toast';
import { Reason } from '../../shell/Reason';
import { readTree } from '../../shell/treeStore';
import { curSystemOf } from '../system/curSystem';
import { useSystems } from '../system/useCatalog';
import { useDocTitle } from '../useDocTitle';
import { CollectTab, type Draft } from './CollectTab';
import { HistTab } from './HistTab';
import { SourcePanel } from './SourcePanel';
import { TableDetail, TablesTab } from './TablesTab';
import { ConformTab, MatchTab } from './MatchTab';
import { DBCAT_KEY, DbcatError, candsKey, sourcesKey, useSources } from './queries';
import { ArchivePage } from './ArchivePage';
import { ImportPanel } from './ImportBox';
import { ARCH_BTN } from './c3';
import type { DbcatSourceList } from './port';
import {
  NO_VIEW_HEAD,
  NO_VIEW_WHY,
  TABS,
  TAB_LABEL,
  collectWhy,
  pickSrc,
  readUrl,
  redirText,
  redirToast,
  serverDenies,
  srcLabel,
  sysOffText,
  writeUrl,
  type Tab,
  type UrlState,
} from './rules';
import { Next, type OnFail } from './parts';
import './dbCatalog.css';

/** 세션 실패(401 · 세션 만료 등)면 로그인으로 보내고 true — 화면 실패는 false(부른 쪽이 알림) */
function useSessionFail(): OnFail {
  const nav = useNavigate();
  const loc = useLocation();
  return (status, e) => {
    if (status !== 401) return false;
    const to = authRedirect(status, e, safeReturnTo(loc.pathname + loc.search));
    void nav(to ? to.to : '/login', { replace: true, state: to?.state ?? null });
    return true;
  };
}

const sysBadge = (s: System | undefined, list: DbcatSourceList | undefined): string =>
  s ? `${s.name} · ${`${s.dbms} ${s.dbmsVersion ?? ''}`.trim()}` : list ? `${list.sys.name} · ${list.sys.dbms}` : '';

export function DbCatalogPage() {
  const loc = useLocation();
  // C3 §4: ?archive=1 = 삭제한 시스템 카탈로그 보관(읽기 전용 · Admin · 감리)
  if (readUrl(loc.search).archive) return <ArchivePage url={readUrl(loc.search)} />;
  return <LivePage />;
}

function LivePage() {
  useDocTitle('DB 카탈로그');
  const loc = useLocation();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const url = readUrl(loc.search);
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const canView = (code: string) => canUser(ctx, actor, 'dbcat.view', { system: code });
  const settings = canNow(me, 'settings', today);
  const anyView = canUser(ctx, actor, 'dbcat.view');
  const systems = useSystems(anyView);
  const fallback = systems.data ? curSystemOf(systems.data, readTree(me.id).sys, me) : null;
  const want = url.system || fallback?.code || '';
  const first = useSources(want && canView(want) ? want : null);
  // 대체 시스템(SYS_REDIRECT) — 요청한 시스템이 사용 중지 · 삭제이고 설정 권한이 없으면 볼 수 있는 다른 시스템을 연다
  let shown = want;
  let redir: { fromName: string; toName: string; why: 'deleted' | 'stopped' } | null = null;
  const fd = first.data;
  if (url.system && fd && (fd.sys.off || fd.sys.deleted) && !settings && fallback && fallback.code !== url.system) {
    shown = fallback.code;
    redir = { fromName: fd.sys.name, toName: fallback.name, why: fd.sys.deleted ? 'deleted' : 'stopped' };
  }
  const fe = first.error instanceof DbcatError ? first.error : null;
  // 없는 시스템(404) — 목업(db-catalog.html 70행 · reqSys 없음 → curSys)대로 볼 수 있는 시스템을 열고 주소의 system도 그 시스템으로 바꾼다.
  // 주소는 요청한 시스템인데 다른 시스템에 쓰기가 열리는 일이 없다(TP5205-01). 사용 중지 · 삭제(redir)만 주소에 요청한 시스템을 남긴다(UV-02)
  if (url.system && fe?.status === 404 && fallback && fallback.code !== url.system) shown = fallback.code;
  const second = useSources(shown !== want && canView(shown) ? shown : null);
  const q = shown === want ? first : second;
  const qe = q.error instanceof DbcatError ? q.error : null;
  const redirKey = redir ? `${url.system}>${shown}` : '';
  const said = useRef('');
  useEffect(() => {
    if (!redir || said.current === redirKey) return;
    said.current = redirKey;
    toast(redirToast(redir.fromName, redir.toName, redir.why), 'info');
  });
  const noView = !anyView || (!!want && !canView(want)) || qe?.status === 403;
  return <Body key={shown} code={shown} url={url} list={q.data} loading={!noView && (!shown || q.isPending)} failed={qe && qe.status !== 403 ? qe : q.error && !qe ? new DbcatError(0, { code: 'SERVER_INTERNAL', message: String(q.error) }) : null} onRetry={() => void q.refetch()} noView={noView} system={systems.data?.find((s) => s.code === shown)} redir={redir ? redirText(redir.fromName, redir.toName, redir.why) : ''} reqSystem={redir ? url.system : shown} />;
}

function Body(p: { code: string; url: UrlState; list: DbcatSourceList | undefined; loading: boolean; failed: DbcatError | null; onRetry: () => void; noView: boolean; system: System | undefined; redir: string; reqSystem: string }) {
  const { code, url, list } = p;
  useOpenedSystem(code || null);
  const loc = useLocation();
  const nav = useNavigate();
  const me = useMeData();
  const today = useToday();
  const qc = useQueryClient();
  const onFail = useSessionFail();
  const toast = useToast();
  const actor = meToActor(me);
  const ctx = rulesCtxFor(actor, today);
  const canSource = canUser(ctx, actor, 'dbcat.source') && (list ? list.perms.source : true);
  const canCollect = !!code && canUser(ctx, actor, 'dbcat.collect', { system: code }) && !serverDenies(list?.perms.collect);
  // 화면 안내 변형 — 수집 권한은 이 시스템 기준(담당 밖 DA · 보기 전용이면 보기만 안내, BH-041 · F-038 · F-1588)
  const guide = usePageGuide('db-catalog.html', undefined, (perm) => (perm === 'dbcat.collect' ? canCollect : canNow(me, perm as PermId, today)));
  const settings = canNow(me, 'settings', today);
  const cur = list ? pickSrc(list.items, url.src, list.picked) : null;
  const sysState = list ? { code, off: list.sys.off, deleted: list.sys.deleted } : null;
  const sysW = list ? sysOffText(sysState, p.redir) : '';
  const cwhy = list ? collectWhy({ can: canCollect, sys: sysState, redir: p.redir, status: cur?.status ?? null, admin: canSource }) : '';
  const [draft, setDraft] = useState<Draft | null>(null);
  // 탭 조회(비교 · 준수)가 볼 권한 없음 403이면 페이지 접근 거부 화면으로(목업 db-catalog.html 95~97 — 본문 · 머리 도구 숨김, TP5206-02).
  // 열람 제한 403(detail.reason=snapshot)은 탭 안 안내로 남는다(parts isNoView · isRestricted). Body는 시스템마다 key로 새로 그려 시스템을 바꾸면 풀린다
  const [lost, setLost] = useState(false);
  const onNoView = useCallback(() => setLost(true), []);
  const noView = p.noView || lost;
  // ex = 모델 비교의 제외 규칙 [바꾸기]로 열었음 — 테이블 패턴 칸에 포커스(목업 exedit)
  const [panel, setPanel] = useState<{ edit: boolean; ex?: boolean } | null>(null);
  const rowFocus = useRef<string>('');
  // 파일 올리기 요청 세대 — 미리보기(draft)와 같이 여기서 지킨다. 탭을 옮겨 수집 탭이 다시 그려져도 늦게 끝난 이전 요청을 버린다(BH-037 · R-04, TP5205-04)
  const upSeq = useRef(0);
  // C3 §3 — DB에만 있는 테이블 고른 것 · 가져오기 창(판 · 열 때의 흐림 이유). 완료 뒤에도 창은 남아 완료 화면을 보인다
  const [impSel, setImpSel] = useState<string[]>([]);
  const [imp, setImp] = useState<{ snapId: string; why: string } | null>(null);
  const impGate = list?.perms.import;
  const onImpSel = useCallback(
    (k: string[]) => {
      setImpSel(k);
      // 창이 열린 채 고른 것을 모두 풀면 창을 닫는다(목업 data-imk). 가져오기 완료 뒤 비우기는 setImpSel로 바로 — 완료 화면은 남는다
      if (!k.length) setImp(null);
    },
    [],
  );

  // 판을 바꾸면 가져오기 창 · 확인 대화상자를 닫는다(목업 db-catalog.html bindSnap → closePanel, TP5210-01) — 창은 연 판의 계획으로만 실행한다
  const snapNow = url.snap;
  const snapSeen = useRef(snapNow);
  useEffect(() => {
    if (snapSeen.current === snapNow) return;
    snapSeen.current = snapNow;
    setImp(null);
  }, [snapNow]);

  // 주소 상태 — system(대체 시스템이면 요청한 시스템) · src · tab을 늘 남긴다(BH-db-catalog-001)
  const target: UrlState = { ...url, system: p.reqSystem, src: cur?.id ?? (list ? '' : url.src) };
  const setUrl = (patch: Partial<UrlState>) => void nav({ pathname: loc.pathname, search: writeUrl(loc.search, { ...target, ...patch }), hash: loc.hash }, { replace: true });
  const want = writeUrl(loc.search, target);
  useEffect(() => {
    if (noView || !list) return;
    if (want !== loc.search) void nav({ pathname: loc.pathname, search: want, hash: loc.hash }, { replace: true });
  }, [want, loc.search, loc.pathname, loc.hash, nav, list, noView]);

  // 미리보기는 만든 원천 · 스키마에 묶인다(R-04) — 원천이 바뀌면 지운다(같은 원천 · 스키마면 그대로 — F-042)
  useEffect(() => {
    if (draft && cur && (draft.srcId !== cur.id || draft.sch !== cur.schemas.join('|'))) setDraft(null);
  }, [draft, cur]);

  const tab = url.tab;
  const selectTab = (t: Tab) => {
    setPanel(null);
    setUrl({ tab: t });
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    // 누른 탭 버튼 기준 — 주소가 바뀐 뒤 다시 그리기 전에 다음 키가 와도 옛 탭으로 계산하지 않는다
    let i = TABS.indexOf(e.currentTarget.id.slice(3) as Tab);
    i = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    selectTab(TABS[i]!);
    document.getElementById(`dt-${TABS[i]}`)?.focus();
  };
  const tableSel = tab === 'tables' && !!url.sel && !panel;
  const impOpen = !!imp && tab === 'match' && !panel && !!cur;
  const open = !!panel || tableSel || impOpen;
  const closePanel = () => {
    if (impOpen) setImp(null);
    else if (panel) setPanel(null);
    else if (url.sel) {
      rowFocus.current = url.sel;
      setUrl({ sel: '' });
    }
  };
  // F-037: 패널을 닫으면 그 행으로 포커스를 돌려준다
  useEffect(() => {
    if (open || !rowFocus.current) return;
    const k = rowFocus.current;
    rowFocus.current = '';
    document.querySelector<HTMLElement>(`tr[data-t="${CSS.escape(k)}"]`)?.focus();
  }, [open]);

  const onSrcChange = (id: string) => {
    setDraft(null);
    setPanel(null);
    setImp(null);
    setImpSel([]);
    setUrl({ src: id, snap: '', sel: '' });
  };
  const refreshSources = () => void qc.invalidateQueries({ queryKey: sourcesKey(code) });

  if (noView)
    return (
      <>
        <div className="page-header">
          <h1 title="운영 · 개발 DB의 구조 정보(스키마 · 테이블 · 컬럼 · 키 · 코멘트)를 모아 판으로 보관합니다 — 데이터 값은 모으지 않습니다">DB 카탈로그</h1>
          {guide?.button}
        </div>
        {guide?.panel}
        <div id="dc-gate">
          <div className="pad">
            <div className="empty u-p-32 u-tc">
              <span className="et">{NO_VIEW_HEAD}</span>
              <div className="caption muted">{NO_VIEW_WHY}</div>
            </div>
          </div>
        </div>
      </>
    );

  const badge = sysBadge(p.system, list);
  const items = list?.items ?? [];
  const tabCount = (t: Tab) => (t === 'hist' && cur ? ` ${cur.snapCount}` : '');
  const restore = settings && list && (list.sys.off || list.sys.deleted) && !p.redir;
  return (
    <>
      <div className="page-header">
        <h1 title="운영 · 개발 DB의 구조 정보(스키마 · 테이블 · 컬럼 · 키 · 코멘트)를 모아 판으로 보관합니다 — 데이터 값은 모으지 않습니다">DB 카탈로그</h1>
        {badge && (
          <span className="badge" id="dc-sys">
            {badge}
          </span>
        )}
        <div className="actions">
          <label className="caption muted" htmlFor="dc-src">
            수집 원천
          </label>
          <select className="input dc-sel" id="dc-src" aria-label="수집 원천" value={cur?.id ?? ''} disabled={!items.length} onChange={(e) => onSrcChange(e.target.value)}>
            {items.length ? (
              items.map((x) => (
                <option key={x.id} value={x.id}>
                  {srcLabel(x)}
                </option>
              ))
            ) : list ? (
              <option value="">원천 없음</option>
            ) : null}
          </select>
          {canSource && list && (
            <button type="button" className="btn" id="dc-srcmgr" onClick={() => setPanel({ edit: !!cur })}>
              원천 관리
            </button>
          )}
          {/* C3 §4: [삭제한 시스템 보관] — dbcat.archive(Admin · 감리)만 보임(BH-db-catalog-070) */}
          {list?.perms.archive && canUser(ctx, actor, 'dbcat.archive') && (
            <Link className="btn ghost" id="dc-arch" to="/db-catalog?archive=1">
              {ARCH_BTN}
            </Link>
          )}
          {code && (
            <Link className="btn ghost" id="dc-back" to={`/system?system=${encodeURIComponent(code)}`}>
              시스템 홈
            </Link>
          )}
        </div>
        {guide?.button}
      </div>
      {guide?.panel}
      <div id="dc-sysw">
        {sysW && (
          <div className="banner warning dc-sysw" role="status">
            <div className="caption">
              {sysW}
              {restore && (
                <>
                  {' '}
                  <Link to={`/settings?sys=${encodeURIComponent(code)}#sys`}>시스템 설정에서 되살리기</Link>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="page-body" id="dc-body">
        <div className="main">
          <div className="tabs u-mb-0" role="tablist" aria-label="DB 카탈로그" id="dc-tabs">
            {TABS.map((t) => (
              <button key={t} type="button" role="tab" id={`dt-${t}`} aria-controls="dc-pane" aria-selected={t === tab} tabIndex={t === tab ? 0 : -1} className={t === tab ? 'on' : undefined} onClick={() => selectTab(t)} onKeyDown={onTabKey}>
                {TAB_LABEL[t]}
                {tabCount(t) && <span className="n">{tabCount(t)}</span>}
              </button>
            ))}
          </div>
          <div className="dc-tabbody" id="dc-pane" role="tabpanel" aria-labelledby={`dt-${tab}`}>
            {p.loading ? (
              <div className="pad" aria-busy="true" />
            ) : p.failed ? (
              <div className="empty u-p-32 u-tc u-mt-16" role="alert">
                <span className="et">수집 원천을 불러오지 못했습니다</span>
                <div className="caption muted">{p.failed.message}</div>
                <button type="button" className="btn sm u-mt-12" onClick={p.onRetry}>
                  다시 시도
                </button>
              </div>
            ) : !cur ? (
              <div className="empty u-p-32 u-tc u-mt-16">
                <span className="et">수집 원천이 없습니다</span>
                <div className="caption muted">원천(시스템 · 환경 · 대상 스키마)을 먼저 만들어야 수집할 수 있습니다. {canSource ? '' : '원천은 Admin이 만듭니다.'}</div>
                {canSource && (
                  <>
                    {/* 사용 중지 · 삭제 시스템이면 흐리게 + 같은 이유(목업 129 dis(!sysOff(), sysOff()), F-1587) */}
                    <button
                      type="button"
                      id="dc-srcnew"
                      className={`btn primary u-mt-12${sysW ? ' dim' : ''}`}
                      {...(sysW ? { 'aria-disabled': true as const, 'aria-describedby': 'dc-srcnew-why', title: sysW } : {})}
                      onClick={() => (sysW ? toast(sysW, 'info') : setPanel({ edit: false }))}
                    >
                      원천 만들기
                    </button>
                    {sysW && <Reason id="dc-srcnew-why" text={sysW} />}
                  </>
                )}
              </div>
            ) : tab === 'collect' ? (
              <CollectTab src={cur} why={cwhy} canCollect={canCollect} sysLocked={!!sysW} draft={draft} setDraft={setDraft} seq={upSeq} onFail={onFail} onSaved={(id) => setUrl({ tab: 'hist', snap: id })} />
            ) : tab === 'hist' ? (
              <HistTab src={cur} onGoCollect={() => selectTab('collect')} onView={(id) => setUrl({ tab: 'tables', snap: id, sel: '' })} />
            ) : tab === 'tables' ? (
              <TablesTab src={cur} url={url} setUrl={setUrl} onGoCollect={() => selectTab('collect')} />
            ) : (
              tab === 'match' ? (
                <MatchTab
                  src={cur}
                  url={url}
                  setUrl={setUrl}
                  onGoCollect={() => selectTab('collect')}
                  canSource={canSource}
                  lock={sysW}
                  onFail={onFail}
                  onExEdit={() => setPanel({ edit: true, ex: true })}
                  onNoView={onNoView}
                  imp={{
                    gate: impGate,
                    sel: impSel,
                    setSel: onImpSel,
                    onOpen: (snapId, why) => {
                      setPanel(null);
                      setImp({ snapId, why });
                      setTimeout(() => document.getElementById('im-area')?.focus(), 0);
                    },
                  }}
                />
              ) : (
                <ConformTab src={cur} url={url} setUrl={setUrl} onGoCollect={() => selectTab('collect')} onFail={onFail} onNoView={onNoView} />
              )
            )}
            {!p.loading && !p.failed && !cur && <Next />}
          </div>
        </div>
        <aside
          className={`rpanel wide${open ? ' open' : ''}`}
          id="pn-dc"
          aria-label="상세"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              e.stopPropagation();
              closePanel();
            }
          }}
        >
          {panel && list ? (
            <SourcePanel
              key={`${panel.edit ? cur?.id : 'new'}`}
              code={code}
              list={list}
              cur={panel.edit ? cur : null}
              defSchema={p.system?.schema ?? ''}
              lock={sysW}
              focusEx={!!panel.ex}
              onClose={() => setPanel(null)}
              onRefresh={refreshSources}
              onFail={onFail}
              onEdit={(id) => {
                if (id !== cur?.id) setDraft(null);
                setUrl({ src: id, snap: '', sel: '' });
                setPanel({ edit: true });
              }}
              onNew={() => setPanel({ edit: false })}
              onSaved={(created) => {
                setPanel(null);
                // 새 원천은 목록(캐시)에 먼저 넣고 고른다 — 목록 다시 받기가 늦어도 주소 정규화가 이전 원천으로 덮지 않는다(BH-029, TP5205-02)
                if (created) {
                  qc.setQueryData<DbcatSourceList>(sourcesKey(code), (old) => (old && !old.items.some((x) => x.id === created.id) ? { ...old, items: [...old.items, created] } : old));
                  setUrl({ src: created.id, snap: '', sel: '' });
                }
                refreshSources();
                // 제외 규칙이 바뀌면 비교 · 준수를 다시 계산해 받는다(CAT-12)
                void qc.invalidateQueries({ queryKey: [...DBCAT_KEY, 'match'] });
                void qc.invalidateQueries({ queryKey: [...DBCAT_KEY, 'conform'] });
                void qc.invalidateQueries({ queryKey: candsKey() });
              }}
            />
          ) : impOpen && cur && imp ? (
            <ImportPanel key={`${cur.id}|${imp.snapId}`} src={cur} snapId={imp.snapId} sel={impSel} boxWhy={imp.why} onClose={closePanel} onDone={() => setImpSel([])} onFail={onFail} />
          ) : tableSel && cur ? (
            <TableDetail src={cur} url={url} onClose={closePanel} />
          ) : null}
        </aside>
      </div>
    </>
  );
}
