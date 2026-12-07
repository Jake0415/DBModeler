/**
 * 산출물(SC-38 최소분 · ST-R08) — 목업 outputs.html. P2에서 동작하는 것: 테이블 정의서 만들기(exportsCreate table_def · Idempotency-Key F-318) ·
 * 표준 준수검사 미리보기(outputsGetCompliance — 준수율) · DDL 카드 [DDL 화면](고른 기준을 붙여) · 최근 만든 산출물(exportsList · 다시 받기 · 진행 상태 exportsGet) ·
 * 기준별 안내(#o-note). 나머지 카드(용어 · 개인정보 · ERD · 검토 · 변경 이력)는 P3 — [만들기] 흐리게 + 이유.
 * 권한: 보기 model.view(서버 403 FORBIDDEN_SCOPE → 오류 화면), 만들기 · 받기 out.export(못 하면 흐리게 + 이유 — 기준 먼저, 그다음 권한).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { DdlBasisKind } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { idemKeyFor, idemOutcome, idemSettle, type IdemState } from '../../lib/idempotency';
import { authRedirect } from '../../session/authRedirect';
import { isPwChangeOnly } from '../../session/authError';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { AreaCrumbs, AreaFail, AreaNav, NEED_VIEW, useAreaSystem } from '../ddl/AreaHead';
import { OutputsError } from '../ddl/DdlPage';
import { confirmedVerOf, exportAccessOf, hiddenOf } from '../ddl/ddlRules';
import { ReasonDialog, isReasonRequired } from '../ddl/ReasonDialog';
import { createExport, downloadExportFile, getCompliance, getExport, listExports, saveBlob, type Compliance, type ExportItem } from '../ddl/outputsPort';
import { OUT_CARDS, cardKeyOf, complianceSummaryOf, ddlCardHref, exportBasisOf, goWhyOf, noteOf, recentRowOf, verOptionsOf, type CardKey } from './outputsRules';

export function OutputsPage() {
  const loc = useLocation();
  const areaId = new URLSearchParams(loc.search).get('area');
  const { area, system, error, retry } = useAreaSystem(areaId);
  if (!areaId) return <Navigate to="/error?code=404" replace />;
  if (error) return <AreaFail error={error} onRetry={retry} what="산출물" />;
  if (!area || !system) return <div className="caption muted u-tc u-p-24">불러오는 중…</div>;
  return <OutputsScreen key={area.id} areaId={area.id} />;
}

const kindOfValue = (v: string): DdlBasisKind => (v === 'conf' ? 'confirmed' : v.startsWith('snap:') ? 'review' : 'work');

function OutputsScreen({ areaId }: { areaId: string }) {
  const api = useApi();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const qc = useQueryClient();
  const qp = useMemo(() => new URLSearchParams(loc.search), [loc.search]);
  const snap = qp.get('snap');
  const { area, system } = useAreaSystem(areaId);
  const confVer = confirmedVerOf(area!.version);
  /** 서버가 열람을 거절한 주소의 사본 — 선택지에서 빼고 확정본 기준을 유지한다(TP2703-02) */
  const [snapDenied, setSnapDenied] = useState(false);
  const liveSnap = snapDenied ? null : snap;
  const verOpts = useMemo(() => verOptionsOf(area!.version, liveSnap), [area, liveSnap]);
  const [card, setCard] = useState<CardKey>(() => cardKeyOf(qp.get('k')));
  const [ver, setVer] = useState<string>(() => (snap ? `snap:${snap}` : (verOpts[0]?.[0] ?? '')));
  const [making, setMaking] = useState<{ id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [idem, setIdem] = useState<IdemState>(null);
  useDocTitle('산출물');

  const basisQ = exportBasisOf(ver, confVer);
  const isSnap = ver.startsWith('snap:');
  /** 주소의 사본을 서버가 보여 주는지 먼저 확인(준수율 조회 — model.view + 열람 판정). 허용되면 그 기준 종류를 쓴다 */
  const snapQ = useQuery({
    queryKey: ['outputs', 'snapcheck', areaId, snap ?? ''],
    enabled: !!snap && !snapDenied,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, { snap: snap! }, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
  });
  const snapErr = snapQ.error instanceof OutputsError ? snapQ.error : null;
  const snapRefused = !!snapErr && ((snapErr.status === 403 && snapErr.error.code === 'FORBIDDEN') || snapErr.status === 404);
  useEffect(() => {
    if (!snapRefused || snapDenied) return;
    const st = (snapErr!.error.detail as { step?: unknown } | undefined)?.step;
    setSnapDenied(true);
    setVer((v) => (v.startsWith('snap:') ? (verOptionsOf(area!.version, null)[0]?.[0] ?? '') : v));
    toast(snapErr!.status === 404 ? snapErr!.error.message : hiddenOf(snap, st === 'rejected' || st === 'withdrawn' ? st : undefined, area!.version.ver).toast, 'info');
  }, [snapRefused, snapDenied, snapErr, snap, area, toast]);
  const snapPending = isSnap && !snapQ.data;
  const kind: DdlBasisKind = isSnap ? (snapQ.data?.basis.kind ?? 'review') : kindOfValue(ver);
  const access = exportAccessOf(me, today, system!.code);
  const why = snapPending && card === 'tbl' ? '사본 열람을 확인하는 중' : goWhyOf(card, kind, access);
  const cardInfo = OUT_CARDS.find((c) => c.k === card)!;
  const verLabel = kind === 'confirmed' ? `v${confVer} 확정본` : kind === 'review' ? `${snap ?? ''} 제출 사본 — 검토용` : `v${area!.version.ver} 작업본`;

  const listQ = useQuery({
    queryKey: ['outputs', 'exports', areaId],
    queryFn: async ({ signal }): Promise<ExportItem[]> => {
      const r = await listExports(api, areaId, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data.items;
    },
  });
  const compQ = useQuery({
    queryKey: ['outputs', 'compliance', areaId, JSON.stringify(basisQ)],
    enabled: card === 'cmp' && !snapPending,
    queryFn: async ({ signal }) => {
      const r = await getCompliance(api, areaId, basisQ, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
  });
  /** 진행 상태 — 만든 작업이 끝날 때까지 exportsGet */
  const progQ = useQuery({
    queryKey: ['outputs', 'export', making?.id ?? ''],
    enabled: !!making,
    queryFn: async ({ signal }) => {
      const r = await getExport(api, making!.id, signal);
      if (!r.ok) throw new OutputsError(r.status, r.error);
      return r.data;
    },
    // 오류면 멈춘다 — 401 · 403 · 404는 끝내고, 그 밖은 [다시 시도](TP2703-05)
    refetchInterval: (q) => (q.state.error || (q.state.data && (q.state.data.status === 'done' || q.state.data.status === 'failed')) ? false : 1000),
  });
  const progErr = progQ.error instanceof OutputsError ? progQ.error : null;
  const progFatal = !!progErr && (progErr.status === 401 || progErr.status === 403 || progErr.status === 404);
  useEffect(() => {
    if (!making || !progErr || !progFatal) return;
    setMaking(null);
    if (progErr.status === 401 || isPwChangeOnly(progErr.status, progErr.error)) {
      const to = authRedirect(progErr.status, progErr.error, safeReturnTo(loc.pathname + loc.search));
      if (to) nav(to.to, { replace: true, state: to.state });
      return;
    }
    toast(progErr.error.message, 'danger');
    void qc.invalidateQueries({ queryKey: ['outputs', 'exports', areaId] });
  }, [making, progErr, progFatal, loc, nav, toast, qc, areaId]);
  useEffect(() => {
    const x = progQ.data;
    if (!making || !x || x.id !== making.id || (x.status !== 'done' && x.status !== 'failed')) return;
    setMaking(null);
    void qc.invalidateQueries({ queryKey: ['outputs', 'exports', areaId] });
    toast(x.status === 'done' ? `${x.fileName}을(를) 만들었습니다 — 최근 만든 산출물에서 내려받으세요` : `${x.fileName}을(를) 만들지 못했습니다 — 다시 만들어 보세요`, x.status === 'done' ? 'success' : 'danger');
  }, [progQ.data, making, qc, areaId, toast]);

  const fail = [listQ.error, compQ.error, snapRefused ? null : snapQ.error].find((e): e is OutputsError => e instanceof OutputsError && (e.status === 401 || e.status === 403));
  if (fail) {
    const to = authRedirect(fail.status, fail.error, safeReturnTo(loc.pathname + loc.search), fail.error.code === 'FORBIDDEN_SCOPE' ? { need: NEED_VIEW, what: `${system!.name} 산출물` } : undefined);
    if (to) return <Navigate to={to.to} state={to.state} replace />;
  }

  const show = (k: CardKey) => {
    setCard(k);
    const p = new URLSearchParams(loc.search);
    p.set('k', k);
    nav(`${loc.pathname}?${p.toString()}`, { replace: true });
  };

  const onGo = async (reason?: string) => {
    if (busy || making) return;
    if (why) {
      toast(card !== 'tbl' ? why : kind === 'work' || access === 'scope' ? `${why} — 미리보기는 볼 수 있습니다` : '산출물 내려받기는 모델러 · DA · 기관 담당자 · 감리만 할 수 있습니다 — 조회 전용 계정은 미리보기만', 'info');
      return;
    }
    const body = { kind: 'table_def' as const, ...basisQ, ...(reason ? { reason } : {}) };
    const k = idemKeyFor(idem, JSON.stringify(body));
    setBusy(true);
    try {
      const r = await createExport(api, areaId, body, k.key);
      setIdem(idemSettle(k.state, idemOutcome(r)));
      if (r.ok) {
        setMaking({ id: r.data.id, label: verLabel });
        return;
      }
      if (r.status === 401 || isPwChangeOnly(r.status, r.error)) {
        const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
        if (to) nav(to.to, { replace: true, state: to.state });
        return;
      }
      if (isReasonRequired(r.status, r.error)) {
        setAsk(true);
        return;
      }
      const known = r.status > 0 && r.status < 500;
      toast(r.status === 409 || r.status === 403 ? r.error.message : failureSentence('산출물을 만들지 않았습니다', known ? r.error : undefined), 'danger');
      if (r.status === 409 || r.status === 403) void qc.invalidateQueries({ queryKey: ['outputs'] });
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (x: ExportItem) => {
    if (access !== 'ok') return;
    const r = await downloadExportFile(x.id, x.fileName);
    if (r.ok) {
      saveBlob(r.blob, r.fileName);
      toast(`${r.fileName}을(를) 내려받았습니다 — 감사 로그에 기록`, 'success');
      return;
    }
    toast(r.status === 409 || r.status === 403 ? r.error.message : failureSentence('내려받지 않았습니다', r.status > 0 && r.status < 500 ? r.error : undefined), 'danger');
    if (r.status === 409 || r.status === 403) void qc.invalidateQueries({ queryKey: ['outputs'] });
  };

  const note = noteOf(kind, confVer, snap);
  const fileWhy = access === 'scope' ? '담당 시스템의 산출물만 내려받을 수 있습니다' : access === 'role' ? '조회 전용 — 내려받기는 모델러 · DA · 기관 담당자 · 감리' : '';

  return (
    <div id="content" className="page">
      <div className="page-header">
        <AreaCrumbs area={area!} system={system!} />
        <AreaNav area={area!} here="out" snap={snap} />
        <h1 className="sr-only">산출물</h1>
        <Link className="badge" to="/settings" title="기관 산출물 양식 · 설정에서 바꿉니다">
          양식 KDA v2
        </Link>
      </div>
      <div className="page-body">
        <div className="main">
          <div className="scroll">
            <div className="pad">
              <div className="section-t u-mt-0">표준화 산출물</div>
              <div className="ocards" id="cards">
                {OUT_CARDS.map((c) => (
                  <button key={c.k} type="button" className={`ocard${card === c.k ? ' on' : ''}`} data-k={c.k} aria-pressed={card === c.k} onClick={() => show(c.k)}>
                    <b>{c.title}</b>
                    <div className="caption muted">{c.desc}</div>
                    <div className="f">
                      {c.fmts.map((f) => (
                        <span key={f} className="badge">
                          {f}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
                <div className="ocard" data-k="ddl">
                  <b>DDL 스크립트</b>
                  <div className="caption muted">출력 전 점검을 통과한 스크립트 — DDL 화면에서 .sql 파일로 내려받습니다</div>
                  <div className="f">
                    <Link className="badge" to={ddlCardHref(areaId, ver, confVer)}>
                      DDL 화면
                    </Link>
                  </div>
                </div>
              </div>
              <div className="section-t">최근 만든 산출물</div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th>일시</th>
                    <th>산출물</th>
                    <th>범위 · 기준</th>
                    <th>만든 사람</th>
                    <th />
                  </tr>
                </thead>
                <tbody id="recent">
                  {(listQ.data ?? []).map((x) => {
                    const r = recentRowOf(x, area!.name);
                    return (
                      <tr key={x.id}>
                        <td className="mono">{r.when}</td>
                        <td>{r.what}</td>
                        <td>{r.basis}</td>
                        <td>{r.by}</td>
                        <td>
                          {x.status === 'done' ? (
                            <button type="button" className="btn sm ghost" aria-disabled={!!fileWhy || undefined} title={fileWhy || undefined} onClick={() => void onFile(x)}>
                              내려받기
                            </button>
                          ) : (
                            <span className="caption muted">{x.status === 'failed' ? '만들지 못함' : '만드는 중'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {listQ.data && !listQ.data.length ? (
                    <tr className="er first">
                      <td colSpan={5} className="caption muted u-tc">
                        이 업무 영역에서 만든 산출물이 아직 없습니다 — 왼쪽 카드를 고르고 [만들기]를 누르세요
                      </td>
                    </tr>
                  ) : null}
                  {listQ.error && !fail ? (
                    <tr className="er">
                      <td colSpan={5} className="caption muted u-tc" role="alert">
                        {failureSentence('최근 만든 산출물을 불러오지 못했습니다')}{' '}
                        <button type="button" className="btn sm ghost" onClick={() => void listQ.refetch()}>
                          다시 시도
                        </button>
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        <aside className="rpanel open" id="pn-out">
          <div className="rp-head">
            <h2 id="o-title">{cardInfo.title}</h2>
            <div className="rp-sub">만들기 옵션 · 미리보기</div>
          </div>
          <div className="rp-body">
            <div className="field">
              <label htmlFor="o-scope">범위</label>
              <select className="input" id="o-scope">
                <option>업무 영역 · {area!.name}</option>
                <option>선택한 테이블</option>
              </select>
            </div>
            <div className="field-row">
              <div className="field">
                <label htmlFor="o-ver">기준 버전</label>
                <select className="input" id="o-ver" value={ver} onChange={(e) => setVer(e.target.value)}>
                  {verOpts.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="o-fmt">형식</label>
                <select className="input" id="o-fmt" key={card}>
                  {(card === 'tbl' ? ['xlsx'] : cardInfo.fmts).map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="o-tpl">양식</label>
              <select className="input" id="o-tpl">
                <option>기관 양식 (KDA 산출물 양식 v2)</option>
                <option>기본 양식</option>
              </select>
            </div>
            <label className="flex caption u-mb-12">
              <input type="checkbox" id="o-cover" defaultChecked /> 표지에 버전·확정일·승인자 넣기
            </label>
            <div className="section-t">미리보기</div>
            <div className="prev" id="o-prev">
              <Preview card={card} title={cardInfo.title} verLabel={verLabel} comp={compQ.data} compPending={compQ.isPending} compError={!!compQ.error && !fail} onRetry={() => void compQ.refetch()} />
            </div>
            <div className={`banner u-mt-12${note.tone ? ` ${note.tone}` : ''}`} id="o-note">
              <div>
                {note.head ? <b>{note.head}</b> : null}
                {note.head ? ' ' : ''}
                {note.text}
              </div>
            </div>
          </div>
          <div className="rp-foot">
            <span className="caption muted" id="o-prog">
              {making && progErr && !progFatal ? (
                <>
                  <span>진행 상태를 확인하지 못했습니다</span>{' '}
                  <button type="button" className="btn sm ghost" onClick={() => void progQ.refetch()}>
                    다시 시도
                  </button>
                </>
              ) : making ? (
                `만드는 중… (${making.label})`
              ) : (
                ''
              )}
            </span>
            <span className="grow" />
            <button
              className={`btn primary${busy || making ? ' loading' : ''}`}
              id="o-go"
              type="button"
              aria-disabled={!!why || undefined}
              aria-busy={busy || !!making || undefined}
              aria-describedby={why ? 'o-why' : undefined}
              title={why || undefined}
              onClick={() => void onGo()}
            >
              만들기
            </button>
            {ask ? (
              <ReasonDialog
                title="개인정보 컬럼이 든 테이블 정의서 만들기"
                onCancel={() => setAsk(false)}
                onOk={(v) => {
                  setAsk(false);
                  void onGo(v);
                }}
              />
            ) : null}
            {why ? (
              <span className="sr-only" id="o-why">
                {why}
              </span>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Preview(p: { card: CardKey; title: string; verLabel: string; comp?: Compliance; compPending: boolean; compError: boolean; onRetry: () => void }) {
  if (p.card === 'cmp') {
    const c = p.comp;
    return (
      <>
        <div className="ph">{c ? complianceSummaryOf(c) : p.compError ? '표준 준수검사 결과' : '불러오는 중…'}</div>
        <table>
          <thead>
            <tr>
              {['엔터티', '대상', '미준수', '예외', '비대상', '준수율'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {c ? (
              <tr>
                <td>이 영역 전체</td>
                <td>{c.tot}</td>
                <td>{c.bad}</td>
                <td>{c.ex}</td>
                <td>{c.na}</td>
                <td>{c.rate === null ? '미산정' : `${c.rate}%`}</td>
              </tr>
            ) : p.compError ? (
              <tr className="er none">
                <td colSpan={6} className="caption muted u-tc" role="alert">
                  {failureSentence('준수율을 불러오지 못했습니다')}{' '}
                  <button type="button" className="btn sm ghost" onClick={p.onRetry}>
                    다시 시도
                  </button>
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </>
    );
  }
  return (
    <>
      <div className="ph">
        {p.title} · {p.verLabel}
      </div>
      <table>
        <tbody>
          <tr className="er none">
            <td className="caption muted u-tc">{p.card === 'tbl' ? '미리보기는 만든 파일에서 확인하세요 — [만들기]로 기관 양식 파일을 만듭니다' : '이 산출물은 다음 단계에서 만듭니다'}</td>
          </tr>
        </tbody>
      </table>
    </>
  );
}
