/**
 * DDL 출력(SC-37 · PN-37 · M-7) — 목업 ddl.html. 기본 기준 = 그 영역의 최신 확정본(서버가 고름), 작업본은 미리보기만, 결재 중 제출 사본은 검토용.
 * SQL · 출력 전 점검(게이트 B)은 서버 응답 그대로(작업본도 서버 basis=work 한 길 — 지시서 ‘API 없음 처리 ③’). rules는 판정(gateBPasses)에만.
 * 권한: 보기 model.view(서버 403 FORBIDDEN_SCOPE → 오류 화면), 내려받기 out.export — 못 하면 흐리게 + 이유(기준 먼저, 그다음 권한).
 * DBMS 비교(PN-37 · BH-ddl-028 ~ 031, DB 카탈로그 C2) — 머리 [DBMS 비교]로 비교 패널을 열면 점검 패널이 닫히고, 닫으면 점검 패널로 돌아간다(DbmsCmpPanel).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ClientError } from '@neodb/api-client';
import { canUser, gateBPasses } from '@neodb/rules';
import type { DdlPreset, DdlScope } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { meToActor, rulesCtxFor } from '../../session/access';
import { authRedirect, deniedSystem, forbiddenPath } from '../../session/authRedirect';
import { ME_QUERY_KEY } from '../../session/SessionGate';
import { CATALOG_KEY } from '../system/useCatalog';
import { ReasonDialog, isReasonRequired } from './ReasonDialog';
import { DefaultArea } from './DefaultArea';
import { DbmsCmpPanel } from './DbmsCmpPanel';
import { CMP_ALTER_TOAST } from './cmpRules';
import { leaveTree, publishTree, setTreeHandler, type TreeEvent } from '../../shell/treeCmdBus';
import { isPwChangeOnly } from '../../session/authError';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { AreaCrumbs, AreaFail, AreaNav, NEED_VIEW, useAreaSystem } from './AreaHead';
import {
  badgeOf,
  basisChoiceOf,
  basisOptionsOf,
  basisQueryOf,
  confirmedVerOf,
  copyToastOf,
  ddlHref,
  dlWhyOf,
  downloadFailOf,
  downloadToastOf,
  exportAccessOf,
  fixLinksOf,
  gbBannerOf,
  hiddenOf,
  parseDdlSearch,
  sqlLinesOf,
  srcBannerOf,
  type ViewState,
} from './ddlRules';
import { downloadDdl, getDdl, getDdlGate, piiCountOf, saveBlob, snapshotDenied, type BasisQuery, type DdlBasis, type DdlOptions, type DdlView, type GateBFinding } from './outputsPort';

export class OutputsError extends Error {
  constructor(
    readonly status: number,
    readonly error: ClientError,
  ) {
    super(error.message);
  }
}

const STALE = '새 미리보기를 받는 중';
const FAILED = '새 미리보기를 받지 못했습니다 — 다시 시도하세요';

const SCOPE_CHIP: Array<[string, DdlScope]> = [
  ['all', 'area'],
  ['pick', 'pick'],
  ['sys', 'sys'],
];

/** 내려받기 본문의 기준 — 화면이 본 사본 그대로(확정본 = 버전, 제출 사본 = 문서) */
function downloadBasisOf(b: DdlBasis): BasisQuery {
  if (b.kind === 'confirmed') return { basis: 'confirmed', ver: b.ver };
  if (b.docId) return { basis: b.kind, snap: b.docId };
  return { basis: b.kind };
}

export function DdlPage() {
  const loc = useLocation();
  const search = useMemo(() => parseDdlSearch(loc.search), [loc.search]);
  const { area, system, error, retry } = useAreaSystem(search.area);
  // 주소에 area가 없으면 기본 영역으로(MS-ddl-1 · 목업 86줄 defArea)
  if (!search.area) return <DefaultArea path="/ddl" what="DDL" />;
  if (error) return <AreaFail error={error} onRetry={retry} what="DDL" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  return <DdlScreen key={area.id} areaId={area.id} />;
}

function DdlScreen({ areaId }: { areaId: string }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const search = useMemo(() => parseDdlSearch(loc.search), [loc.search]);
  const { area, system } = useAreaSystem(areaId);
  const basisQ = useMemo(() => basisQueryOf(search), [search]);
  const [scope, setScope] = useState<DdlScope>('area');
  const [picked, setPicked] = useState<string[]>([]);
  const [preset, setPreset] = useState<DdlPreset>('create');
  const [comments, setComments] = useState(true);
  const [fk, setFk] = useState(true);
  const [busy, setBusy] = useState(false);
  /** DBMS 비교 패널(BH-ddl-028) — 열면 출력 전 점검 패널이 닫힌다 */
  const [cmpOpen, setCmpOpen] = useState(false);
  /** 개인정보 사유 창 — piiCount = 개인정보 컬럼 수(미리보기 piiCount 또는 400 detail.piiCount, 모르면 null) */
  const [ask, setAsk] = useState<{ piiCount: number | null } | null>(null);
  const basisRef = useRef<HTMLSelectElement>(null);
  const focusTold = useRef<string | null>(null);
  const hiddenTold = useRef<string | null>(null);
  useDocTitle('DDL 출력');

  const opts: DdlOptions = { preset, scope, tables: picked, comments, fk };
  const bkey = JSON.stringify(basisQ);
  const ddlQ = useQuery({
    queryKey: ['outputs', 'ddl', areaId, bkey, opts],
    /** 응답과 그 응답을 만든 조건을 함께 — 내려받기는 보이는 미리보기의 조건만 보낸다(TP2703-01) */
    queryFn: async ({ signal }): Promise<{ view: DdlView; opts: DdlOptions }> => {
      const sent: DdlOptions = { ...opts, tables: [...opts.tables] };
      const r = await getDdl(api, areaId, basisQ, sent, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return { view: r.data, opts: sent };
    },
    placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[3] === bkey ? prev : undefined),
  });
  /** 칩 숫자 — 업무 영역 전체 · 시스템 전체의 counts.tables(점검 operation) */
  const countQ = (sc: DdlScope) => ({
    queryKey: ['outputs', 'gate', areaId, bkey, sc],
    queryFn: async ({ signal }: { signal: AbortSignal }): Promise<number> => {
      const r = await getDdlGate(api, areaId, basisQ, { preset: 'create', scope: sc, tables: [], comments: true, fk: true }, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data.gate.counts.tables;
    },
  });
  const areaCount = useQuery(countQ('area'));
  const sysCount = useQuery(countQ('sys'));

  const err = ddlQ.error instanceof OutputsError ? ddlQ.error : null;
  /** 사본 열람 거절(403 FORBIDDEN detail.reason 'snapshot') — 결재 중 · 반려 · 회수 사본, 결재 중 작업 버전의 작업본 · 기본 기준(702) */
  const denied = err ? snapshotDenied(err.status, err.error) : null;
  const hidden = denied ? hiddenOf(search.snap, denied.step, area!.version.ver) : null;
  const shown = hidden ? undefined : ddlQ.data;
  const view = shown?.view;
  /** 옵션을 바꾼 뒤 새 응답을 기다리는 동안 — 보이는 것은 이전 조건(또는 캐시)의 미리보기 · 점검 */
  // 캐시 적중(A → B → A)이어도 그 조건의 새 응답이 끝날 때까지 막는다(TP2703-R1-01) — 다시 읽는 중에는 보이는 결과를 믿지 않는다
  // 새 응답이 실패해도(캐시 A → 새 A 500) 보이는 것은 이전 결과 — 다시 읽기에 성공할 때까지 막는다(F-446 ①)
  const stale = !!shown && (ddlQ.isPlaceholderData || ddlQ.isFetching || ddlQ.isError);
  const staleWhy = ddlQ.isError ? FAILED : STALE;

  useEffect(() => {
    if (hidden && hiddenTold.current !== loc.search) {
      hiddenTold.current = loc.search;
      toast(hidden.toast, 'info');
    }
  }, [hidden, loc.search, toast]);

  const lines = useMemo(() => sqlLinesOf(view?.sql ?? ''), [view?.sql]);
  const focusIdx = view?.lineEntity && search.focus ? view.lineEntity.indexOf(search.focus) : -1;
  useEffect(() => {
    if (!view || !search.focus || !view.lineEntity) return;
    if (focusIdx >= 0) {
      document.querySelectorAll('#sql .ln')[focusIdx]?.scrollIntoView?.({ block: 'center' });
      return;
    }
    const key = `${loc.search}|${JSON.stringify(opts)}`;
    if (focusTold.current === key) return;
    focusTold.current = key;
    const t = view.tables?.find((x) => x.id === search.focus);
    if (t) toast(`‘${t.name}’은(는) 지금 범위의 DDL에 없습니다`, 'info');
  });

  // 기준 선택의 이전 확정본(BH-ddl-027 · 목업 138줄 N-05) — 영역 버전 목록. 못 읽으면 예전 선택지 그대로
  const versQ = useQuery({
    queryKey: ['outputs', 'versions', areaId],
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await api.call('modelVersionsList', { path: { areaId }, signal });
      return r.ok ? r.data.items : null;
    },
  });
  // 이전 확정본 문서 번호는 서버가 그 결재 문서 열람을 허락할 때만(TPG6F07-04 · F-449 — DDL 응답 docId와 같은 canUserSeeDoc 판정).
  // 문서마다 approvalsGet — 200이면 번호, 아니면(404 존재 숨김 · 실패) 번호 없이 ver=. 판정 전에도 번호를 보이지 않는다
  const priorDocs = [...new Set((versQ.data ?? []).filter((x) => x.state === 'confirmed' && x.docId).map((x) => x.docId!))].sort();
  const seenQ = useQuery({
    queryKey: ['outputs', 'seen-docs', me.id, priorDocs],
    enabled: priorDocs.length > 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const ok = await Promise.all(priorDocs.map(async (id) => (await api.call('approvalsGet', { path: { id }, signal })).ok));
      return new Set(priorDocs.filter((_, i) => ok[i]));
    },
  });
  const canSeeDoc = (id: string) => !!seenQ.data?.has(id);

  // 왼쪽 모델 트리 — 이 화면의 물리 · 읽기 전용 테이블 목록(BH-ddl-026 · 목업 185줄 treeData mode 'P' · ro).
  // 고르면 ?focus=<엔터티>로 그 테이블 DDL 첫 줄을 강조(같은 테이블을 다시 골라도 다시 판정 — 범위에 없으면 토스트)
  const tables = view?.tables;
  const goFocus = useRef<(id: string) => void>(() => {});
  goFocus.current = (id: string) => {
    focusTold.current = null;
    const p = new URLSearchParams(loc.search);
    p.set('focus', id);
    nav({ pathname: loc.pathname, search: `?${p.toString()}`, hash: loc.hash }, { replace: true });
  };
  const areaName = area?.name ?? '';
  const sysCode = system?.code ?? '';
  // 트리가 읽을 버전 — 보이는 DDL의 기준(작업본 = null). 기준이 없으면(읽는 중 · 열람 제한) 앞 버전이 남지 않게 비운다
  const treeVer = view && view.basis.kind !== 'work' ? view.basis.ver : null;
  const treeHash = view && view.basis.kind !== 'work' ? view.basis.snapshotHash : null;
  useEffect(() => {
    if (!tables) return publishTree(null);
    publishTree({
      // 사본인데 해시가 없으면 정하지 않는다(작업본으로 바꿔 보이지 않게)
      basis: treeVer === null ? null : treeHash ? { ver: treeVer, hash: treeHash } : undefined,
      area: areaId,
      areaName,
      entities: tables.map((t) => ({ id: t.id, name: t.phys || t.name, phys: t.phys ?? '', desc: '', ref: null, imp: null, attrs: [] })),
      rels: [],
      views: [],
      viewId: '',
      inView: new Set(tables.map((t) => t.id)),
      selected: search.focus,
      editWhy: 'hidden',
      user: me.id,
      system: sysCode,
    });
    // 사전 탭은 모델 화면 전용 — 객체 행만 남긴다
    leaveTree();
  }, [tables, areaId, areaName, sysCode, me.id, search.focus, treeVer, treeHash]);
  useEffect(() => {
    setTreeHandler((ev: TreeEvent) => {
      if (ev.type !== 'select' || ev.area !== areaId || ev.kind !== 'entity' || !ev.id) return false;
      goFocus.current(ev.id);
      return true;
    });
    return () => {
      setTreeHandler(null);
      publishTree(null);
    };
  }, [areaId]);

  if (err && !hidden) {
    const here = safeReturnTo(loc.pathname + loc.search);
    const to = authRedirect(err.status, err.error, here, err.error.code === 'FORBIDDEN_SCOPE' ? { need: NEED_VIEW, what: `${system!.name} DDL` } : undefined);
    if (to) return <Navigate to={to.to} state={to.state} replace />;
  }

  const confVer = confirmedVerOf(area!.version);
  const access = exportAccessOf(me, today, system!.code);
  const vs: ViewState | null = hidden ? { kind: 'hidden', ended: hidden.ended } : view ? { kind: view.basis.kind } : null;
  const why = vs ? dlWhyOf(vs, access) : '';
  const gate = view?.gate;
  const blocked = !!gate && !gateBPasses(gate);
  const badge = hidden ? { text: hidden.badge, tone: 'warning' as const } : view ? badgeOf(view.basis) : null;
  const banner = hidden ? { tone: 'warning' as const, head: hidden.head, rest: hidden.rest, confVer } : view ? srcBannerOf(view.basis, confVer) : null;
  const actor = meToActor(me);
  const canEdit = canUser(rulesCtxFor(actor, today), actor, 'model.edit', { system: system!.code });
  const gb = gate && view ? gbBannerOf(gate, view.basis.kind) : null;
  const hasPick = !!view?.tables;
  const chipLabel = (k: string) => (k === 'all' ? `업무 영역 전체 (${areaCount.data ?? 0})` : k === 'pick' ? `선택한 테이블 (${picked.length})` : `시스템 전체 (${sysCount.data ?? 0}) · 조회`);
  const dlTitle = why || (stale ? staleWhy : blocked ? '차단 항목을 고쳐야 내려받을 수 있습니다' : '');
  const copyDim = blocked || !lines.length || stale;

  const onBasis = (v: string) => {
    nav(ddlHref(areaId, v));
    requestAnimationFrame(() => basisRef.current?.focus());
  };

  const onCopy = async () => {
    if (copyDim) return;
    const text = lines.join('\n');
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      toast(copyToastOf(lines.length), 'success');
    } catch {
      window.prompt('복사해서 쓰세요', text);
    }
  };

  const onDownload = async (reason?: string) => {
    if (busy || !view || !shown) return;
    if (why) {
      if (vs?.kind === 'confirmed' || vs?.kind === 'review') toast(access === 'scope' ? `${why} — 미리보기는 볼 수 있습니다` : 'DDL 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만', 'info');
      else toast(`${why} — 미리보기는 볼 수 있습니다`, 'info');
      return;
    }
    if (blocked || stale) return;
    // 미리보기가 개인정보 컬럼을 알려 주면 사유를 먼저 묻는다 — 서버도 범위 · 열람 · 409 검사 뒤 같은 사유를 요구한다(702 ⑦)
    if (!reason && (view.piiCount ?? 0) > 0) {
      setAsk({ piiCount: view.piiCount ?? null });
      return;
    }
    setBusy(true);
    const o = shown.opts;
    const body = {
      ...downloadBasisOf(view.basis),
      preset: o.preset,
      scope: o.scope,
      ...(o.scope === 'pick' ? { tables: [...o.tables] } : {}),
      comments: o.comments,
      fk: o.preset === 'create' ? o.fk : false,
      ...(reason ? { reason } : {}),
      expectedHash: view.provenance.snapshotHash ?? view.basis.snapshotHash ?? '',
    };
    try {
      const r = await downloadDdl(areaId, body, view.fileName);
      if (r.ok) {
        saveBlob(r.blob, r.fileName);
        toast(downloadToastOf(r.fileName, lines.length), 'success');
        return;
      }
      if (r.status === 401 || isPwChangeOnly(r.status, r.error)) {
        const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
        if (to) nav(to.to, { replace: true, state: to.state });
        return;
      }
      if (isReasonRequired(r.status, r.error)) {
        setAsk({ piiCount: piiCountOf(r.error) });
        return;
      }
      if (r.status === 403 && r.error.code === 'FORBIDDEN_SCOPE') {
        nav(forbiddenPath(NEED_VIEW, `${system!.name} DDL`, deniedSystem(r.error)), { replace: true });
        return;
      }
      const f = downloadFailOf(r.status, r.error, view.basis);
      if (!f.quiet) toast(f.text, 'danger'); // quiet = 행위자 거절(셸이 안내 — TP3003-02)
      // 상태 · 권한이 바뀐 것 — 미리보기 · 점검과 함께 계정(권한 근거)과 영역 버전(기준 선택지)도 다시 읽는다(TP2703-03)
      if (f.reload) {
        void qc.invalidateQueries({ queryKey: ['outputs'] });
        void qc.invalidateQueries({ queryKey: ME_QUERY_KEY });
        void qc.invalidateQueries({ queryKey: [...CATALOG_KEY, 'area', areaId] });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="content" className="page">
      <div className="page-header">
        <AreaCrumbs area={area!} system={system!} />
        <AreaNav area={area!} here="ddl" snap={search.snap} />
        <h1 className="sr-only" title={`${system!.dbms} ${system!.dbmsVersion} · 스키마 ${system!.schema}`}>
          DDL 출력
        </h1>
        {badge ? (
          <span className={`badge b-${badge.tone}`} id="vbadge">
            {badge.text}
          </span>
        ) : null}
        <div className="actions">
          <button type="button" className="btn sm" id="cmp-open" aria-pressed={cmpOpen} onClick={() => setCmpOpen(true)}>
            DBMS 비교
          </button>
        </div>
      </div>
      <div className="toolbar">
        <span className="caption muted">기준</span>
        <select className="input" id="basis" ref={basisRef} aria-label="DDL 기준 버전" value={view ? basisChoiceOf(view.basis, confVer) : hidden && search.snap ? `snap:${search.snap}` : ''} onChange={(e) => onBasis(e.target.value)}>
          {(view ? basisOptionsOf(view.basis, area!.version, versQ.data ?? undefined, canSeeDoc) : hiddenOptions(area!.version, search.snap, hidden?.badge ?? '')).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <span className="tb-sep" aria-hidden="true" />
        <span className="caption muted">범위 *</span>
        <span id="scope-chips">
          {SCOPE_CHIP.filter(([k]) => k !== 'pick' || hasPick).map(([k, sc]) => (
            <button key={k} type="button" className={`chip${scope === sc ? ' on' : ''}`} data-sc={k} aria-pressed={scope === sc} onClick={() => setScope(sc)}>
              {chipLabel(k)}
            </button>
          ))}
          {scope === 'pick' && view?.tables ? (
            <>
              {' '}
              <select className="input u-w-200" id="pick-t" multiple size={1} aria-label="테이블 선택" value={picked} onChange={(e) => setPicked([...e.target.selectedOptions].map((o) => o.value))}>
                {view.tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.phys || t.name}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </span>
        <span className="tb-sep" aria-hidden="true" />
        <span className="caption muted">프리셋</span>
        <select className="input" id="preset" aria-label="프리셋" value={preset} onChange={(e) => setPreset(e.target.value as DdlPreset)}>
          <option value="create">신규 생성 (CREATE)</option>
          <option value="alter">변경분 (ALTER)</option>
        </select>
        <label className="caption flex">
          <input type="checkbox" id="o-cm" checked={comments} onChange={(e) => setComments(e.target.checked)} /> 주석 포함
        </label>
        <label className="caption flex" title={preset === 'create' ? undefined : 'FK는 신규 생성(CREATE)에서만 넣습니다'}>
          <input type="checkbox" id="o-fk" checked={preset === 'create' && fk} disabled={preset !== 'create'} onChange={(e) => setFk(e.target.checked)} /> FK 포함
        </label>
        <span className="grow" />
        <span className="caption muted">인코딩 UTF-8</span>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="pad" style={{ paddingBottom: 8 }}>
            <div className={`banner ${banner?.tone ?? 'warning'} u-mb-8`} id="src-banner" role="status" hidden={!banner}>
              {banner ? (
                <>
                  <div className="grow">
                    <b>{banner.head}</b> {banner.rest}
                  </div>
                  <div className="bx">
                    {banner.confVer ? (
                      <Link className="btn sm" to={ddlHref(areaId, 'conf')}>
                        v{banner.confVer} 확정본으로 보기
                      </Link>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
            <div className="banner warning u-mb-8" id="sync-banner" role="status" hidden={!(view?.basis.kind === 'work' && (view.syncPending ?? 0) > 0)}>
              {view?.basis.kind === 'work' && (view.syncPending ?? 0) > 0 ? (
                <>
                  <div className="grow">
                    <b>논리 변경 {view.syncPending}건이 물리에 반영되지 않았습니다</b> — 이 DDL에는 빠져 있습니다
                  </div>
                  <div className="bx">
                    {canEdit ? (
                      <Link className="btn sm" to={`/model?area=${encodeURIComponent(areaId)}&mode=P`}>
                        모델에서 반영
                      </Link>
                    ) : null}
                  </div>
                </>
              ) : null}
            </div>
            <div className={`banner ${gb?.tone ?? 'warning'}`} id="gb-banner" hidden={!gb}>
              <div className="grow" id="gb-text">
                {gb ? (
                  <>
                    <b>{gb.head}</b> {gb.rest}
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <div className="scroll" style={{ padding: '0 20px 20px' }}>
            {err && !hidden ? (
              <div className="caption muted u-tc u-p-24" role="alert">
                {failureSentence('DDL을 불러오지 못했습니다', err.status > 0 && err.status < 500 ? err.error : undefined)}{' '}
                <button className="btn sm ghost" type="button" onClick={() => void ddlQ.refetch()}>
                  다시 시도
                </button>
              </div>
            ) : ddlQ.isPending && !hidden ? (
              <div className="caption muted u-tc u-p-24">불러오는 중…</div>
            ) : null}
            <div className="codeblock" id="sql" aria-busy={ddlQ.isFetching || undefined}>
              {lines.map((l, i) => (
                <div key={i} className={`ln${l.includes('-- 오류:') ? ' warn' : ''}${i === focusIdx ? ' thl' : ''}`}>
                  <i>{i + 1}</i>
                  {l}
                </div>
              ))}
            </div>
          </div>
        </div>
        <DbmsCmpPanel
          open={cmpOpen}
          areaId={areaId}
          sys={{ code: system!.code, name: system!.name }}
          canCat={canUser(rulesCtxFor(meToActor(me), today), meToActor(me), 'dbcat.view', { system: system!.code })}
          confVer={confVer}
          ver={area!.version.ver}
          onClose={() => setCmpOpen(false)}
          onAlter={() => {
            // 모델 변경분 ALTER(BH-ddl-030) — 프리셋을 변경분으로 바꾸고 점검 패널로 돌아간다
            setPreset('alter');
            setCmpOpen(false);
            toast(CMP_ALTER_TOAST, 'info');
          }}
        />
        <aside className={`rpanel${cmpOpen ? '' : ' open'}`} id="pn-gateb">
          <div className="rp-head">
            <h2>출력 전 점검</h2>
            <div className="caption muted">내려받기 · 복사 직전에 확인합니다</div>
          </div>
          <div className="rp-body">
            <div id="gb-body">
              {gate ? <GateTable areaId={areaId} basis={view!.basis} gate={gate} /> : null}
              {why ? (
                <div className="caption u-mt-8" id="dl-why">
                  내려받기: {why}
                </div>
              ) : null}
            </div>
            <div className="caption muted u-mt-8">문법 오류는 차단, 표준 위반은 경고 + 예외 사유로 진행합니다.</div>
          </div>
          <div className="rp-foot">
            <button className="btn" id="copy" type="button" aria-disabled={copyDim || undefined} title={stale ? staleWhy : blocked ? '차단 항목을 고쳐야 복사할 수 있습니다' : undefined} onClick={() => void onCopy()}>
              복사
            </button>
            <span className="grow" />
            <button
              className={`btn primary${busy ? ' loading' : ''}`}
              id="dl"
              type="button"
              aria-disabled={!!dlTitle || !view || undefined}
              aria-describedby={why ? 'dl-why' : undefined}
              aria-busy={busy || undefined}
              title={dlTitle || undefined}
              onClick={() => void onDownload()}
            >
              내려받기 .sql
            </button>
            {ask ? (
              <ReasonDialog
                title="개인정보 컬럼이 든 DDL 내려받기"
                piiCount={ask.piiCount}
                onCancel={() => setAsk(null)}
                onOk={(v) => {
                  setAsk(null);
                  void onDownload(v);
                }}
              />
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** 열람 제한일 때의 기준 선택지 — 최신 확정본 · 작업본 + 지금(열람 제한) */
function hiddenOptions(v: DdlScreenVersion, snap: string | null, label: string): Array<[string, string]> {
  const confVer = confirmedVerOf(v);
  const opts: Array<[string, string]> = [];
  if (confVer) opts.push(['conf', `v${confVer} 확정본 (공식)`]);
  if (v.state === 'edit') opts.push(['work', `v${v.ver} 작업본 — 미리보기(승인 전)`]);
  opts.push([snap ? `snap:${snap}` : '', label]);
  return opts;
}
type DdlScreenVersion = Parameters<typeof confirmedVerOf>[0];

/** 점검 패널 — 요약 · 표(구분 · 항목 · 고칠 곳) · 안내(목업 306 ~ 308줄) */
function GateTable({ areaId, basis, gate }: { areaId: string; basis: DdlBasis; gate: NonNullable<DdlView['gate']> }) {
  const row = (f: GateBFinding, i: number) => {
    const l = fixLinksOf(areaId, f, basis);
    return (
      <tr key={`${f.lvl}-${i}`}>
        <td>
          <span className={`badge ${f.lvl === 'block' ? 'b-danger' : 'b-warning'}`}>{f.lvl === 'block' ? '차단' : '경고'}</span>
        </td>
        <td className="caption wrap">
          {f.msg}
          {l.model ? (
            <div className="u-flex u-gap-8 u-mt-4">
              <Link className="btn sm" to={l.model}>
                모델에서 열기
              </Link>
              {l.std ? (
                <Link className="btn sm ghost" to={l.std}>
                  표준 맞추기
                </Link>
              ) : null}
            </div>
          ) : null}
        </td>
      </tr>
    );
  };
  return (
    <>
      <div className="mline">
        <span>
          <b>{gate.counts.tables}</b>테이블
        </span>
        <span>
          <b>{gate.counts.relations}</b>관계
        </span>
        <span>
          <b>{gate.block.length}</b>차단
        </span>
        <span>
          <b>{gate.warn.length}</b>경고
        </span>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>구분</th>
            <th>항목 · 고칠 곳</th>
          </tr>
        </thead>
        <tbody>
          {gate.block.map(row)}
          {gate.warn.map((f, i) => row(f, gate.block.length + i))}
          {!gate.block.length && !gate.warn.length ? (
            <tr className="er">
              <td colSpan={2} className="caption muted">
                문제 없음
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="caption muted u-mt-8">문법·물리명 누락은 차단, 표준 위반은 경고 + 예외 사유로 진행합니다.</div>
    </>
  );
}
