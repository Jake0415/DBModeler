/**
 * C3 §4 — 삭제한 시스템 카탈로그 보관(/db-catalog?archive=1, F-036 · CAT-9). 목업 db-catalog.html ARCH 분기.
 * - 권한: dbcat.archive(Admin · 감리, 읽기 전용). 없으면 탭 · 목록 대신 ‘삭제한 시스템의 카탈로그 보관은 Admin · 감리만 봅니다’ + [DB 카탈로그로]
 *   (머리의 원천 고르기 · 버튼 숨김). 서버도 원천 조회보다 먼저 403 DBCAT_ARCHIVE_FORBIDDEN — 화면은 같은 안내로 바꾼다.
 * - 원천 = 영구 삭제로 시스템 목록에 없는 코드의 원천(dbcatListArchivedSources). 탭은 수집 이력 · 테이블 · 컬럼만(판 비교 · 테이블 상세 그대로 — 보관 조회로).
 *   수집 · 원천 관리 · 모델 비교 · 표준 준수 없음.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { DBCAT_ARCHIVE_WHY } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { useDocTitle } from '../useDocTitle';
import { ARCH_BACK, ARCH_BADGE, ARCH_DENY_WHY, ARCH_EMPTY_WHY, ARCH_TITLE, archBanner, archLabel } from './c3';
import { HistTab, ReadFail } from './HistTab';
import { TableDetail, TablesTab } from './TablesTab';
import { archReader, dbcatPort, type DbcatArchivedSource } from './port';
import { DbcatError, archKey, useVisitError } from './queries';
import { TAB_LABEL, writeUrl, type Tab, type UrlState } from './rules';

const ARCH_TABS: readonly Tab[] = ['hist', 'tables'];

/**
 * 보관 화면을 연 뒤 권한이 회수되면 하위 조회(이력 · 판 비교 · 테이블 · 컬럼)도 403 DBCAT_ARCHIVE_FORBIDDEN — 원천 목록 403과 같은 안내 화면으로(C3 §1 · §5, TP5210-05).
 * 보관 조회는 모두 archKey 아래에 있다. 이 화면이 열린 뒤 **새로 난** 실패만 본다 — 조회가 끝나 오류가 된 순간(updated · action error)만.
 * 관찰자 추가 · 다시 받기 시작 같은 다른 이벤트에도 state.error에는 이전 방문의 403이 남아 있어, 그것으로 막으면 탭을 다시 열 때 거부 화면이 고정된다(F-1667).
 */
function useArchLost(): boolean {
  const qc = useQueryClient();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const head = JSON.stringify(archKey()).slice(0, -1);
    return qc.getQueryCache().subscribe((ev) => {
      if (ev.type !== 'updated' || ev.action.type !== 'error') return;
      const e = ev.action.error;
      if (e instanceof DbcatError && e.status === 403 && JSON.stringify(ev.query.queryKey).startsWith(head)) setLost(true);
    });
  }, [qc]);
  return lost;
}

/**
 * 화면을 열 때 보관 조회(archKey 아래 어느 것이든)에 403이 남아 있었으면, 이번 방문에 원천 목록을 새로 받을 때까지 캐시 자료를 그리지 않는다(C3 §1 · TP5216-05).
 * 권한이 회수된 채 다시 열면 받는 동안 캐시의 원천명 · 스키마가 보이면 안 된다 — 받는 중 표시만, 이번 응답이 403이면 거부 화면, 성공이면 자료.
 * 기준은 시각이 아니라 열 때 원천 목록 캐시의 자료 갱신 횟수(state.dataUpdateCount — 조회 결과에는 없어 캐시에서 읽는다) — 같은 밀리초 비교에 기대지 않는다.
 * dataUpdatedAt은 받아 두기만 한다 — 같은 자료로 다시 받아도 이 화면이 다시 그려지게(조회 결과의 추적 속성).
 */
function useArchHold(dataUpdatedAt: number): boolean {
  void dataUpdatedAt;
  const qc = useQueryClient();
  const count = () => qc.getQueryState(archKey('sources'))?.dataUpdateCount ?? 0;
  const [base] = useState(() =>
    qc
      .getQueryCache()
      .findAll({ queryKey: archKey() })
      .some((x) => x.state.error instanceof DbcatError && x.state.error.status === 403)
      ? count()
      : null,
  );
  return base !== null && count() === base;
}

export function ArchivePage({ url }: { url: UrlState }) {
  useDocTitle(ARCH_TITLE);
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  const actor = meToActor(me);
  const can = canUser(rulesCtxFor(actor, today), actor, 'dbcat.archive');
  const q = useQuery({
    queryKey: archKey('sources'),
    enabled: can,
    retry: false,
    queryFn: async ({ signal }): Promise<DbcatArchivedSource[]> => {
      const r = await dbcatPort.dbcatListArchivedSources(api, signal);
      if (!r.ok) throw new DbcatError(r.status, r.error);
      return r.data.items;
    },
  });
  const lost = useArchLost();
  // 원천 목록도 하위 조회와 같은 기준 — 이번 방문에 난 실패만(캐시에 남은 이전 403으로 다시 열 때 거부 화면을 먼저 띄우지 않음, TP5216-04 · F-1667)
  const err = useVisitError(q);
  const deny = !can || lost || (err instanceof DbcatError && err.status === 403);
  // 이전 403이 남은 채 다시 열었으면 이번 응답이 올 때까지 캐시 자료를 쓰지 않는다(TP5216-05)
  const hold = useArchHold(q.dataUpdatedAt);
  const data = hold ? undefined : q.data;
  const items = data ?? [];
  const cur = items.find((x) => x.id === url.src) ?? items[0] ?? null;
  const tab: Tab = ARCH_TABS.includes(url.tab) ? url.tab : 'hist';
  const target: UrlState = { ...url, system: '', archive: true, tab, src: cur?.id ?? (data ? '' : url.src), basis: 'conf', mf: '', mq: '', cf: '', cq: '' };
  const want = writeUrl(loc.search, target);
  const setUrl = (patch: Partial<UrlState>) => void nav({ pathname: loc.pathname, search: writeUrl(loc.search, { ...target, ...patch }), hash: loc.hash }, { replace: true });
  useEffect(() => {
    if (deny || !data) return;
    if (want !== loc.search) void nav({ pathname: loc.pathname, search: want, hash: loc.hash }, { replace: true });
  }, [want, loc.search, loc.pathname, loc.hash, nav, deny, data]);

  const head = (
    <h1 title="영구 삭제한 시스템의 수집 원천 · 판을 읽기 전용으로 봅니다(CAT-9)">{ARCH_TITLE}</h1>
  );
  if (deny)
    return (
      <>
        <div className="page-header">{head}</div>
        <div id="dc-gate">
          <div className="pad">
            <div className="empty u-p-32 u-tc">
              <span className="et">{DBCAT_ARCHIVE_WHY.deny}</span>
              <div className="caption muted">{ARCH_DENY_WHY}</div>
              <Link className="btn sm u-mt-12" id="dc-gate-back" to="/db-catalog">
                {ARCH_BACK}
              </Link>
            </div>
          </div>
        </div>
      </>
    );

  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const nt = ARCH_TABS[e.key === 'Home' ? 0 : e.key === 'End' ? 1 : tab === 'hist' ? 1 : 0]!;
    setUrl({ tab: nt, sel: '' });
    document.getElementById(`dt-${nt}`)?.focus();
  };
  const b = archBanner(cur);
  const tableSel = tab === 'tables' && !!url.sel && !!cur;
  return (
    <>
      <div className="page-header">
        {head}
        <span className="badge" id="dc-sys">
          {ARCH_BADGE}
        </span>
        <div className="actions">
          <label className="caption muted" htmlFor="dc-src">
            수집 원천
          </label>
          <select className="input dc-sel" id="dc-src" aria-label="수집 원천" value={cur?.id ?? ''} disabled={!items.length} onChange={(e) => setUrl({ src: e.target.value, snap: '', sel: '' })}>
            {items.length ? (
              items.map((x) => (
                <option key={x.id} value={x.id}>
                  {archLabel(x)}
                </option>
              ))
            ) : data ? (
              <option value="">원천 없음</option>
            ) : null}
          </select>
          <Link className="btn ghost" id="dc-back" to="/db-catalog">
            {ARCH_BACK}
          </Link>
        </div>
      </div>
      <div id="dc-sysw">
        <div className="banner info dc-sysw" role="status" id="dc-archw">
          <div className="caption">
            {b.head && <b>{b.head}</b>}
            {b.tail}
          </div>
        </div>
      </div>
      <div className="page-body" id="dc-body">
        <div className="main">
          <div className="tabs u-mb-0" role="tablist" aria-label="DB 카탈로그 보관" id="dc-tabs">
            {ARCH_TABS.map((t) => (
              <button key={t} type="button" role="tab" id={`dt-${t}`} aria-controls="dc-pane" aria-selected={t === tab} tabIndex={t === tab ? 0 : -1} className={t === tab ? 'on' : undefined} onClick={() => setUrl({ tab: t, sel: '' })} onKeyDown={onTabKey}>
                {TAB_LABEL[t]}
                {t === 'hist' && cur && <span className="n"> {cur.snapCount}</span>}
              </button>
            ))}
          </div>
          <div className="dc-tabbody" id="dc-pane" role="tabpanel" aria-labelledby={`dt-${tab}`}>
            {err ? (
              <ReadFail what="보관 원천" error={err} onRetry={() => void q.refetch()} />
            ) : !data ? (
              <div className="pad" aria-busy="true" />
            ) : !cur ? (
              <div className="empty u-p-32 u-tc u-mt-16">
                <span className="et">{DBCAT_ARCHIVE_WHY.empty}</span>
                <div className="caption muted">{ARCH_EMPTY_WHY}</div>
              </div>
            ) : tab === 'hist' ? (
              <HistTab key={cur.id} src={cur} reader={archReader} onGoCollect={() => undefined} onView={(id) => setUrl({ tab: 'tables', snap: id, sel: '' })} />
            ) : (
              <TablesTab key={cur.id} src={cur} url={url} reader={archReader} setUrl={setUrl} onGoCollect={() => undefined} />
            )}
          </div>
        </div>
        <aside
          className={`rpanel wide${tableSel ? ' open' : ''}`}
          id="pn-dc"
          aria-label="상세"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && tableSel) {
              e.stopPropagation();
              setUrl({ sel: '' });
            }
          }}
        >
          {tableSel && cur ? <TableDetail src={cur} url={url} reader={archReader} onClose={() => setUrl({ sel: '' })} /> : null}
        </aside>
      </div>
    </>
  );
}
