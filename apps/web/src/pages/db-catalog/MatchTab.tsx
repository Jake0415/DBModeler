/**
 * ④ 모델 비교 · ⑤ 표준 준수(C2) — 목업 docs/ux/mockups/db-catalog.html drawMatch · drawConform(05-c2-contract §3 ~ §7).
 * - 판 고르기(기본 최신) · 모델 비교는 기준 모델(확정본 기본 · 작업본). 계산은 서버(dbcatGetMatch · dbcatGetConform)가 하고 화면은 그대로 그린다.
 * - 칩 · 찾기는 받은 행을 화면에서 거른다(주소 mf · mq / cf · cq). 찾기 칸은 250ms 뒤 주소에 남긴다(한글 조합 — F-037).
 * - 내려받기(결과 CSV · ALTER 초안)는 서버가 권한을 다시 본다 — 403이면 서버 응답대로 안내(C2X-01, 회수된 결재 사본 · 권한).
 * - 조회 403(TP5206-02): 볼 권한 없음(parts isNoView)이면 페이지에 알려(onNoView) 페이지 접근 거부 화면으로, 열람 제한(isRestricted)이면 탭 안 안내.
 */
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../context';
import { saveBlob } from '../ddl/outputsPort';
import { Icon } from '../../shell/icons';
import { Reason } from '../../shell/Reason';
import { useToast } from '../../shell/Toast';
import { ReadFail } from './HistTab';
import { isNoView, isRestricted, Next, Restricted, type OnFail } from './parts';
import { dbcatPort, type DbcatImportGate, type DbcatSnapshot, type DbcatSource } from './port';
import { IMP_ROW, importBoxWhy } from './c3';
import { DbOnlyBox, DbOnlyFail, useImportCands } from './ImportBox';
import { DBCAT_KEY, DbcatError, useSnaps, writeFailText } from './queries';
import {
  ALTER_TOAST,
  CF,
  CK,
  CONF_CSV_TOAST,
  CONF_EX_LINE,
  CONF_LINE,
  EX_BY_ADMIN,
  MATCH_BASIS_LINE,
  MATCH_CSV_TOAST,
  MF,
  MK,
  NO_ROWS,
  NO_SNAP_C2,
  NO_SNAP_HEAD,
  ROW_CAP,
  TERM_CAND,
  alterName,
  confCsvName,
  countText,
  dbDupText,
  dupText,
  exRuleText,
  filterConf,
  filterMatch,
  matchCsvName,
  noConfText,
  pct,
  snapOption,
  type UrlState,
} from './rules';

type SetUrl = (p: Partial<UrlState>) => void;

/** 판이 없을 때(BH-db-catalog-054) */
function NoSnap({ onGoCollect }: { onGoCollect: () => void }) {
  return (
    <>
      <div className="empty u-p-32 u-tc u-mt-16">
        <span className="et">{NO_SNAP_HEAD}</span>
        <div className="caption muted">{NO_SNAP_C2}</div>
        <button type="button" className="btn sm u-mt-12" onClick={onGoCollect}>
          수집으로
        </button>
      </div>
      <Next />
    </>
  );
}

/** 판 고르기 — 주소 snap이 목록에 없으면 최신 */
function SnapSel({ L, snapId, setUrl }: { L: readonly DbcatSnapshot[]; snapId: string; setUrl: SetUrl }) {
  return (
    <>
      <label className="caption" htmlFor="dc-snap">
        판
      </label>
      <select className="input dc-sel" id="dc-snap" value={snapId} onChange={(e) => setUrl({ snap: e.target.value })}>
        {L.map((x, i) => (
          <option key={x.id} value={x.id}>
            {snapOption(x, i === 0)}
          </option>
        ))}
      </select>
    </>
  );
}

/** 찾기 칸 — 입력은 칸에 두고 250ms 뒤 주소로(주소가 바깥에서 바뀌면 칸을 맞춘다) */
function SearchBox(p: { id: string; value: string; label: string; onCommit: (v: string) => void }) {
  const [v, setV] = useState(p.value);
  const typed = useRef(p.value);
  useEffect(() => {
    if (p.value !== typed.current) {
      typed.current = p.value;
      setV(p.value);
    }
  }, [p.value]);
  useEffect(() => {
    if (v === p.value) return;
    const t = setTimeout(() => {
      typed.current = v.trim() ? v : '';
      p.onCommit(typed.current);
    }, 250);
    return () => clearTimeout(t);
  });
  return (
    <div className="search dc-search">
      <Icon name="search" size={14} />
      <input
        className="input"
        id={p.id}
        placeholder={p.label.replace(/, /g, ' · ')}
        aria-label={p.label}
        value={v}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && v) {
            e.stopPropagation();
            typed.current = '';
            setV('');
            p.onCommit('');
          }
        }}
      />
    </div>
  );
}

/** 내려받기 — 서버 파일 이름(Content-Disposition) → 없으면 계약 꼴. 실패는 서버 응답대로 */
/** 내려받기 — 실패는 서버 응답대로 알림. 403이면 결과도 다시 받아 볼 권한 없음이면 페이지 접근 거부 화면, 열람 제한만이면 탭 그대로(onDenied, TP5206-02) */
function useDownload(onFail: OnFail, onDenied: () => void) {
  const toast = useToast();
  const busy = useRef(false);
  return async (run: () => ReturnType<typeof dbcatPort.dbcatExportMatch>, name: string, done: string) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const r = await run();
      if (!r.ok) {
        if (onFail(r.status, r.error)) return;
        toast(writeFailText('내려받기를', r.status, r.error as never), 'danger');
        if (r.status === 403) onDenied();
        return;
      }
      saveBlob(r.data, r.fileName ?? name);
      toast(done, 'info');
    } finally {
      busy.current = false;
    }
  };
}

/** 조회 403 판정 — 볼 권한 없음이면 페이지에 알리고(그리기는 페이지 몫) true, 열람 제한이면 그 오류 */
function useDenyGate(errors: readonly unknown[], onNoView: () => void): { noView: boolean; restricted: DbcatError | null } {
  const noView = errors.some(isNoView);
  useEffect(() => {
    if (noView) onNoView();
  }, [noView, onNoView]);
  return { noView, restricted: (errors.find(isRestricted) as DbcatError | undefined) ?? null };
}

function useSnapPick(src: DbcatSource, url: UrlState) {
  const snaps = useSnaps(src.id);
  const L = snaps.data;
  const snapId = L?.some((x) => x.id === url.snap) ? url.snap : (L?.[0]?.id ?? '');
  return { snaps, L, snapId };
}

/* ───────────── ④ 모델 비교 ───────────── */

/** C3 — DB에만 있는 테이블 가져오기 상태(페이지가 들고 있다 — 오른쪽 창이 페이지에 있어서) */
export interface ImpState {
  gate: DbcatImportGate | undefined;
  sel: string[];
  setSel: (k: string[]) => void;
  onOpen: (snapId: string, why: string) => void;
}

export function MatchTab(p: { src: DbcatSource; url: UrlState; setUrl: SetUrl; onGoCollect: () => void; canSource: boolean; lock: string; onExEdit: () => void; onFail: OnFail; onNoView: () => void; imp: ImpState }) {
  const { url, setUrl } = p;
  const api = useApi();
  const toast = useToast();
  const { snaps, L, snapId } = useSnapPick(p.src, url);
  const basis = url.basis;
  // C3 §3-1: 후보는 판 전체로(기준 모델과 상관없이). 가져오기는 최신 판에서만(C3-2)
  const { cands, error: candsErr, retry: candsRetry } = useImportCands(snapId);
  const impKeys = new Set((cands ?? []).filter((t) => !t.dup).map((t) => `${t.s}.${t.t.toUpperCase()}`));
  const impWhy = importBoxWhy(p.imp.gate, !!L && L[0]?.id === snapId, p.lock);
  const { setSel, sel } = p.imp;
  // 고를 수 없게 된 키(판이 바뀌어 후보가 아님 · 같은 이름 뒤 스키마)는 고른 것에서 뺀다(목업 dbOnlyBox)
  useEffect(() => {
    if (!cands) return;
    const ok = new Set(cands.filter((t) => !t.dup).map((t) => t.key));
    if (sel.some((k) => !ok.has(k))) setSel(sel.filter((k) => ok.has(k)));
  }, [cands, sel, setSel]);
  const q = useQuery({
    queryKey: [...DBCAT_KEY, 'match', snapId, basis],
    enabled: !!snapId,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await dbcatPort.dbcatGetMatch(api, snapId, basis, signal);
      if (!r.ok) {
        p.onFail(r.status, r.error);
        throw new DbcatError(r.status, r.error);
      }
      return r.data;
    },
  });
  const download = useDownload(p.onFail, () => void q.refetch());
  // 후보 조회 403(dbcat.view 회수 · 범위 밖)도 볼 권한 없음 → 페이지 접근 거부 화면(상자는 그리지 않음, C3 §1)
  const gate = useDenyGate([snaps.error, q.error, candsErr], p.onNoView);
  if (gate.noView) return <div className="pad" aria-busy="true" />;
  if (gate.restricted) return <Restricted error={gate.restricted} />;
  if (snaps.error) return <ReadFail what="판 목록" error={snaps.error} onRetry={() => void snaps.refetch()} />;
  if (!L) return <div className="pad" aria-busy="true" />;
  if (!L.length) return <NoSnap onGoCollect={p.onGoCollect} />;
  const M = q.data;
  const R = M ? filterMatch(M.rows, url.mf, url.mq) : [];
  const filtered = !!url.mf || !!url.mq.trim();
  const cnt = (k: string) => (M ? M.rows.filter((r) => r.kind === k).length : 0);
  const rule = M?.ex.rules;
  return (
    <>
      <div className="toolbar u-px-0">
        <SnapSel L={L} snapId={snapId} setUrl={setUrl} />
        <label className="caption" htmlFor="dc-basis">
          기준 모델
        </label>
        <select className="input dc-sel" id="dc-basis" value={basis} onChange={(e) => setUrl({ basis: e.target.value === 'work' ? 'work' : 'conf' })}>
          <option value="conf">확정본</option>
          <option value="work">작업본</option>
        </select>
        <span className="grow" />
        <button type="button" className="btn sm" id="dc-mcsv" disabled={!M} onClick={() => void download(() => dbcatPort.dbcatExportMatch(api, snapId, basis), matchCsvName(snapId, basis), MATCH_CSV_TOAST)}>
          결과 내려받기
        </button>
        <button type="button" className="btn sm" id="dc-alter" disabled={!M} title="모델 기준으로 DB를 맞추는 글 — DB에 실행하지 않습니다" onClick={() => void download(() => dbcatPort.dbcatExportAlter(api, snapId, basis), alterName(snapId), ALTER_TOAST)}>
          ALTER 초안 내려받기
        </button>
      </div>
      {q.error ? (
        <ReadFail what="모델 비교 결과" error={q.error} onRetry={() => void q.refetch()} />
      ) : !M || !rule ? (
        <div className="pad" aria-busy="true" />
      ) : (
        <>
          <div className="dc-box" id="dc-msum">
            <div className="dc-kpi">
              <span>
                <span className="dc-big" id="dc-mrate">
                  {pct(M.sys.rate)}
                </span>
                일치율
              </span>
              <span>
                <b>{M.sys.same}</b>/ {M.sys.total} 컬럼 일치
              </span>
              <span>
                <b>{M.counts.diff}</b>다름
              </span>
              <span>
                <b>{M.counts.model}</b>모델에만
              </span>
              <span>
                <b>{M.counts.db}</b>DB에만
              </span>
              <span className="caption muted">
                제외 컬럼 {M.ex.cols} (테이블 {M.ex.tables.length} · 뷰 {M.ex.views.length})
              </span>
            </div>
            <div className="caption muted dc-sub" id="dc-mused">
              판 <span className="mono">{M.snapshotId}</span> ↔ {M.used.map((u) => `${u.name} ${u.label || `v${u.ver}`}`).join(' · ') || '—'} · {MATCH_BASIS_LINE}
            </div>
            {M.noConf.length > 0 && <div className="caption dc-sub">{noConfText(M.noConf)}</div>}
            {M.dup.length > 0 && <div className="caption dc-sub">{dupText(M.dup)}</div>}
            {M.dbDup.length > 0 && <div className="caption dc-sub">{dbDupText(M.dbDup)}</div>}
            <div className="caption dc-sub" id="dc-exline">
              {exRuleText(rule)}
              {!M.ex.isDefault && (
                <>
                  {' '}
                  <span className="badge b-warning">기본값과 다름</span>
                </>
              )}
              {p.canSource ? (
                <>
                  {' '}
                  <button
                    type="button"
                    className={`btn sm ghost${p.lock ? ' dim' : ''}`}
                    id="dc-exedit"
                    {...(p.lock ? { 'aria-disabled': true as const, 'aria-describedby': 'dc-exedit-why', title: p.lock } : {})}
                    onClick={() => (p.lock ? toast(p.lock, 'info') : p.onExEdit())}
                  >
                    바꾸기
                  </button>
                  {p.lock && <Reason id="dc-exedit-why" text={p.lock} />}
                </>
              ) : (
                <>
                  {' '}
                  <span className="muted">{EX_BY_ADMIN}</span>
                </>
              )}
            </div>
          </div>
          <table className="tbl u-mb-16" id="dc-areas">
            <thead>
              <tr>
                <th>업무 영역</th>
                <th className="num">테이블</th>
                <th className="num">컬럼</th>
                <th className="num">일치</th>
                <th className="num">일치율</th>
              </tr>
            </thead>
            <tbody>
              {M.areas.length ? (
                M.areas.map((a) => (
                  <tr key={a.area ?? '-'}>
                    <td>
                      {a.area ? (
                        <>
                          {a.name} <span className="caption muted">v{a.ver}</span>
                        </>
                      ) : (
                        <>
                          <span className="muted">영역 미배정</span> <span className="caption muted">DB에만 있는 테이블</span>
                        </>
                      )}
                    </td>
                    <td className="num">{a.tables}</td>
                    <td className="num">{a.total}</td>
                    <td className="num">{a.same}</td>
                    <td className="num">{pct(a.rate)}</td>
                  </tr>
                ))
              ) : (
                <tr className="er none">
                  <td colSpan={5} className="caption muted u-tc">
                    비교할 업무 영역이 없습니다
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {/* 다시 받기 실패(404 · 503 등)는 캐시에 남은 앞 후보보다 우선 — 옛 후보로 가져오지 않게(TP5216-01) */}
          {candsErr && <DbOnlyFail error={candsErr} onRetry={candsRetry} />}
          {!candsErr && cands && <DbOnlyBox cands={cands} gate={p.imp.gate} why={impWhy} sel={p.imp.sel} setSel={p.imp.setSel} onOpen={() => p.imp.onOpen(snapId, impWhy)} />}
          <div className="toolbar u-px-0">
            <SearchBox id="dc-mq" value={url.mq} label="테이블, 컬럼 찾기" onCommit={(v) => setUrl({ mq: v })} />
            <span role="group" aria-label="구분 필터" className="flex u-gap-8">
              <button type="button" className={`chip${!url.mf ? ' on' : ''}`} data-mf="" aria-pressed={!url.mf} onClick={() => setUrl({ mf: '' })}>
                전체 <span className="n">{M.rows.length}</span>
              </button>
              {MF.map((k) => (
                <button key={k} type="button" className={`chip${url.mf === k ? ' on' : ''}`} data-mf={k} aria-pressed={url.mf === k} onClick={() => setUrl({ mf: k })}>
                  {MK[k][0]} <span className="n">{cnt(k)}</span>
                </button>
              ))}
            </span>
          </div>
          <div className="listhead" id="dc-mlh" aria-live="polite">
            <b className="u-fg">{countText(R.length, M.rows.length, filtered && R.length !== M.rows.length)}</b> · 컬럼 단위{R.length > ROW_CAP ? ' · 앞 500개만 표시(전체는 내려받기)' : ''}
          </div>
          <table className="tbl" id="dc-mrows">
            <thead>
              <tr>
                <th>업무 영역</th>
                <th>테이블</th>
                <th>컬럼</th>
                <th>구분</th>
                <th>모델</th>
                <th>DB</th>
                <th>다른 항목 · 사유</th>
              </tr>
            </thead>
            <tbody>
              {R.length ? (
                R.slice(0, ROW_CAP).map((r) => (
                  <tr key={`${r.area ?? ''}|${r.s}.${r.t}.${r.c}|${r.kind}`}>
                    <td className="caption">{r.area ? r.areaName : <span className="muted">영역 미배정</span>}</td>
                    <td className="mono">{r.t}</td>
                    <td className="mono">{r.c}</td>
                    <td>
                      <span className={`badge ${MK[r.kind][1]}`}>{MK[r.kind][0]}</span>
                    </td>
                    <td className="mono caption">{r.mt || <span className="faint">없음</span>}</td>
                    <td className="mono caption">{r.dt || <span className="faint">없음</span>}</td>
                    <td className="caption it">
                      {r.kind === 'ex'
                        ? (r.why ?? '')
                        : r.items.length
                          ? r.items.map((x, i) => (
                              <span key={x}>
                                {i > 0 && ' '}
                                <span className="badge b-warning">{x}</span>
                              </span>
                            ))
                          : r.kind === 'db' && !r.area && impKeys.has(`${r.s}.${r.t.toUpperCase()}`)
                            ? IMP_ROW
                            : ''}
                    </td>
                  </tr>
                ))
              ) : (
                <tr className="er none">
                  <td colSpan={7} className="caption muted u-tc u-p-32">
                    <span className="et">{NO_ROWS}</span>
                    <button type="button" className="btn sm ghost" data-mclr="1" onClick={() => setUrl({ mf: '', mq: '' })}>
                      필터 지우기
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
      <Next />
    </>
  );
}

/* ───────────── ⑤ 표준 준수 ───────────── */

export function ConformTab(p: { src: DbcatSource; url: UrlState; setUrl: SetUrl; onGoCollect: () => void; onFail: OnFail; onNoView: () => void }) {
  const { url, setUrl } = p;
  const api = useApi();
  const { snaps, L, snapId } = useSnapPick(p.src, url);
  const q = useQuery({
    queryKey: [...DBCAT_KEY, 'conform', snapId],
    enabled: !!snapId,
    retry: false,
    queryFn: async ({ signal }) => {
      const r = await dbcatPort.dbcatGetConform(api, snapId, signal);
      if (!r.ok) {
        p.onFail(r.status, r.error);
        throw new DbcatError(r.status, r.error);
      }
      return r.data;
    },
  });
  const download = useDownload(p.onFail, () => void q.refetch());
  const gate = useDenyGate([snaps.error, q.error], p.onNoView);
  if (gate.noView) return <div className="pad" aria-busy="true" />;
  if (gate.restricted) return <Restricted error={gate.restricted} />;
  if (snaps.error) return <ReadFail what="판 목록" error={snaps.error} onRetry={() => void snaps.refetch()} />;
  if (!L) return <div className="pad" aria-busy="true" />;
  if (!L.length) return <NoSnap onGoCollect={p.onGoCollect} />;
  const C = q.data;
  const R = C ? filterConf(C.rows, url.cf, url.cq) : [];
  const filtered = !!url.cf || !!url.cq.trim();
  return (
    <>
      <div className="toolbar u-px-0">
        <SnapSel L={L} snapId={snapId} setUrl={setUrl} />
        <span className="grow" />
        <button type="button" className="btn sm" id="dc-ccsv" disabled={!C} onClick={() => void download(() => dbcatPort.dbcatExportConform(api, snapId), confCsvName(snapId), CONF_CSV_TOAST)}>
          결과 내려받기
        </button>
      </div>
      {q.error ? (
        <ReadFail what="표준 준수 결과" error={q.error} onRetry={() => void q.refetch()} />
      ) : !C ? (
        <div className="pad" aria-busy="true" />
      ) : (
        <>
          <div className="dc-box" id="dc-csum">
            <div className="dc-kpi">
              <span>
                <span className="dc-big" id="dc-crate">
                  {pct(C.rate.org)}
                </span>
                전체 사전 기준(공통 + 기관){' '}
                <span className="caption muted">
                  표준 {C.counts.ok} / 판정 {C.judged}
                </span>
              </span>
              <span className="caption" id="dc-ccommon">
                그중 공통표준 <b>{pct(C.rate.common)}</b>{' '}
                <span className="muted">
                  표준 {C.okCommon} / 판정 {C.judged}
                </span>
              </span>
              <span className="caption muted">제외 {C.counts.ex}</span>
            </div>
            <div className="caption muted dc-sub">{CONF_LINE}</div>
            <div className="caption muted dc-sub">{CONF_EX_LINE}</div>
          </div>
          <div className="toolbar u-px-0">
            <SearchBox id="dc-cq" value={url.cq} label="테이블, 컬럼, 코멘트 찾기" onCommit={(v) => setUrl({ cq: v })} />
            <span role="group" aria-label="판정 필터" className="flex u-gap-8">
              <button type="button" className={`chip${!url.cf ? ' on' : ''}`} data-cf="" aria-pressed={!url.cf} onClick={() => setUrl({ cf: '' })}>
                전체 <span className="n">{C.rows.length}</span>
              </button>
              {CF.map((k) => (
                <button key={k} type="button" className={`chip${url.cf === k ? ' on' : ''}`} data-cf={k} aria-pressed={url.cf === k} onClick={() => setUrl({ cf: k })}>
                  {CK[k][0]} <span className="n">{C.counts[k]}</span>
                </button>
              ))}
            </span>
          </div>
          <div className="listhead" id="dc-clh" aria-live="polite">
            <b className="u-fg">{countText(R.length, C.rows.length, filtered && R.length !== C.rows.length)}</b> · 판 <span className="mono">{snapId}</span> 기준
            {R.length > ROW_CAP ? ' · 앞 500개만 표시(전체는 내려받기)' : ''}
          </div>
          <table className="tbl" id="dc-crows">
            <thead>
              <tr>
                <th>테이블</th>
                <th>컬럼</th>
                <th>DB 타입</th>
                <th>판정</th>
                <th>표준 용어 · 도메인 타입</th>
                <th>단서 · 없는 단어</th>
              </tr>
            </thead>
            <tbody>
              {R.length ? (
                R.slice(0, ROW_CAP).map((r) => (
                  <tr key={`${r.s}.${r.t}.${r.c}`}>
                    <td className="mono">{r.t}</td>
                    <td className="mono">{r.c}</td>
                    <td className="mono caption">{r.type}</td>
                    <td>
                      <span className={`badge ${CK[r.st][1]}`}>{CK[r.st][0]}</span>
                    </td>
                    <td className="caption it">
                      {r.term ? (
                        <>
                          {r.term.name} <span className="caption muted">{r.term.src === 'common' ? '공통' : '기관'}</span> · <span className="mono">{r.termType || '—'}</span>
                        </>
                      ) : r.st === 'term' ? (
                        TERM_CAND
                      ) : r.st === 'ex' ? (
                        (r.why ?? '')
                      ) : (
                        ''
                      )}
                    </td>
                    <td className="caption it">
                      {r.miss && r.miss.length > 0 && (
                        <>
                          없는 단어 <span className="mono">{r.miss.join(' · ')}</span>
                        </>
                      )}
                      {r.cm && (
                        <>
                          {r.miss && r.miss.length > 0 ? ' · ' : ''}코멘트 ‘{r.cm}’
                          {r.cmHit && (
                            <>
                              {' '}
                              <span className="badge b-success">코멘트 일치</span>
                            </>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr className="er none">
                  <td colSpan={6} className="caption muted u-tc u-p-32">
                    <span className="et">{NO_ROWS}</span>
                    <button type="button" className="btn sm ghost" data-cclr="1" onClick={() => setUrl({ cf: '', cq: '' })}>
                      필터 지우기
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
      <Next />
    </>
  );
}
