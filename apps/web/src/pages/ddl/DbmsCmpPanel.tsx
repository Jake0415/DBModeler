/**
 * ddl.html ‘DBMS 비교’ 패널(PN-37 · BH-ddl-028 ~ 031, DB 카탈로그 C2 — 목업 ddl.html 53 ~ 70 · 159 ~ 182줄).
 * 이 업무 영역을 고른 원천의 최신 판(파일로 수집한 실제 DB 구조)과 고른 기준 모델(확정본 · 작업본)로 비교 — 계산은 서버(dbcatGetAreaSummary).
 * 영역 미배정 컬럼 수는 시스템 비교 결과(dbcatGetMatch)의 영역 없는 ‘DB에만’ 행. 볼 권한(dbcat.view)이 없으면 부르지 않고 이유 + 버튼 흐리게.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '../../context';
import { Icon } from '../../shell/icons';
import {
  CMP_ALTER_TITLE,
  CMP_NO_CONF,
  CMP_SAME,
  KIND_BADGE,
  cmpBasisDefault,
  cmpBasisOptions,
  cmpDetailHref,
  cmpEmptyText,
  cmpLineOf,
  cmpMoreOf,
  cmpMoreText,
  cmpSourcesOf,
  cmpUnassignedText,
  unassignedOf,
  type CmpBasis,
} from './cmpRules';
import { CAT_DENIED, CatFetchError, isCatDenied } from '../system/catLinks';

export interface DbmsCmpProps {
  open: boolean;
  areaId: string;
  sys: { code: string; name: string };
  canCat: boolean;
  confVer: number;
  ver: number;
  onClose: () => void;
  onAlter: () => void;
}

export function DbmsCmpPanel({ open, areaId, sys, canCat, confVer, ver, onClose, onAlter }: DbmsCmpProps) {
  const api = useApi();
  const nav = useNavigate();
  const [pick, setPick] = useState<string | null>(null);
  const [basis, setBasis] = useState<CmpBasis>(cmpBasisDefault(confVer));
  const on = open && canCat;
  const srcQ = useQuery({
    queryKey: ['dbcat', 'sources', sys.code],
    queryFn: async ({ signal }) => {
      const r = await api.call('dbcatListSources', { path: { code: sys.code }, signal });
      if (!r.ok) throw new CatFetchError(r.status, r.error.message);
      return cmpSourcesOf(r.data.items, r.data.picked);
    },
    enabled: on,
    retry: false,
  });
  const srcs = srcQ.data ?? [];
  const srcId = pick && srcs.some((x) => x.id === pick) ? pick : (srcs[0]?.id ?? null);
  const sumQ = useQuery({
    queryKey: ['dbcat', 'area-summary', areaId, srcId, basis],
    queryFn: async ({ signal }) => {
      const r = await api.call('dbcatGetAreaSummary', { path: { areaId }, query: { sourceId: srcId!, basis }, signal });
      if (!r.ok) throw new CatFetchError(r.status, r.error.message);
      return r.data;
    },
    enabled: on && !!srcId,
    retry: false,
  });
  const s = sumQ.data && sumQ.data.sourceId === srcId ? sumQ.data : null;
  const snapId = s?.snapshotId ?? null;
  const unQ = useQuery({
    queryKey: ['dbcat', 'match-unassigned', snapId, basis],
    queryFn: async ({ signal }) => {
      const r = await api.call('dbcatGetMatch', { path: { snapshotId: snapId! }, query: { basis }, signal });
      if (!r.ok) throw new CatFetchError(r.status, r.error.message);
      return unassignedOf(r.data.rows);
    },
    enabled: on && !!snapId && !!s?.used,
    retry: false,
  });
  // 서버 403(dbcat.view 회수 · 조회 범위 밖)은 권한 없음과 같게 — 안내 + 두 버튼 흐리게(TP5207-01)
  const denied = isCatDenied(srcQ.error) || isCatDenied(sumQ.error);
  const noView = !canCat || denied;
  const loading = on && !denied && (srcQ.isPending || (!!srcId && sumQ.isPending));
  const failed = !denied && (srcQ.isError || sumQ.isError);
  const noSnap = noView || (srcQ.isSuccess && !srcId);
  const line = cmpLineOf(noView ? null : s);
  const more = !noView && s?.used ? cmpMoreOf(s) : 0;
  const un = noView ? 0 : (unQ.data ?? 0);
  const detailDim = noView;
  // 판을 확인하기 전(불러오는 중 · 실패)에도 흐리게 — 판이 있다고 확인된 뒤에만 누를 수 있다(F-1644)
  const alterDim = noSnap || !s || !s.snapshotId;
  const alterWhy = noView ? CAT_DENIED : noSnap || (s && !s.snapshotId) ? '수집한 판이 없습니다' : '비교 결과를 확인한 뒤 누를 수 있습니다';

  return (
    <aside className={`rpanel wide${open ? ' open' : ''}`} id="pn-cmp" aria-label="DBMS 비교">
      <div className="rp-head">
        <div className="t">
          <h2>DBMS 비교</h2>
          <span className="badge">DB 카탈로그 판 기준</span>
          <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="닫기" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="caption muted u-mt-4">
          이 업무 영역을 DB 카탈로그의 최신 판(파일로 수집한 실제 DB 구조)과 비교합니다. 비교 제외 규칙(백업 테이블 · 시스템 컬럼 · 뷰)은 원천마다 Admin이 정합니다.
        </div>
      </div>
      <div className="rp-body">
        <div className="field-row">
          <div className="field">
            <label htmlFor="cmp-src">비교 대상</label>
            <select className="input" id="cmp-src" value={srcId ?? ''} onChange={(e) => setPick(e.target.value || null)}>
              {srcs.length ? (
                srcs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))
              ) : (
                <option value="">수집한 판 없음</option>
              )}
            </select>
          </div>
          <div className="field">
            <label htmlFor="cmp-basis">기준 모델</label>
            <select className="input" id="cmp-basis" value={basis} onChange={(e) => setBasis(e.target.value as CmpBasis)}>
              {cmpBasisOptions(confVer, ver).map((o) => (
                <option key={o.v} value={o.v} disabled={o.disabled}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mline" id="cmp-line">
          {line.map(([n, l]) => (
            <span key={l}>
              <b>{n}</b>
              {l}
            </span>
          ))}
        </div>
        <table className="tbl" id="cmp-tbl">
          <thead>
            <tr>
              <th>객체</th>
              <th>모델</th>
              <th>DB(판)</th>
              <th>구분</th>
            </tr>
          </thead>
          <tbody aria-busy={loading || undefined}>
            {loading ? (
              <tr className="er">
                <td colSpan={4} className="caption muted">
                  불러오는 중…
                </td>
              </tr>
            ) : failed ? (
              <tr className="er">
                <td colSpan={4} className="caption muted" role="alert">
                  비교 결과를 불러오지 못했습니다{' '}
                  <button type="button" className="btn sm ghost" onClick={() => void (srcQ.isError ? srcQ.refetch() : sumQ.refetch())}>
                    다시 시도
                  </button>
                </td>
              </tr>
            ) : noSnap || (s && !s.snapshotId) ? (
              <tr className="er">
                <td colSpan={4} className="caption muted">
                  {cmpEmptyText(!noView, sys.name)}
                </td>
              </tr>
            ) : s && !s.used ? (
              <tr className="er">
                <td colSpan={4} className="caption muted">
                  {CMP_NO_CONF}
                </td>
              </tr>
            ) : s ? (
              <>
                {s.rows.length ? (
                  s.rows.map((r, i) => {
                    const k = KIND_BADGE[r.kind as 'diff' | 'model' | 'db'] ?? [r.kind, ''];
                    return (
                      <tr key={`${r.t}.${r.c}.${i}`}>
                        <td className="mono">
                          {r.t}.{r.c}
                        </td>
                        {r.mt ? <td className="mono">{r.mt}</td> : <td className="faint">없음</td>}
                        {r.dt ? <td className="mono">{r.dt}</td> : <td className="faint">없음</td>}
                        <td>
                          <span className={`badge ${k[1]}`}>{k[0]}</span>
                          {r.items.length ? ' ' : null}
                          {r.items.map((x, j) => (
                            <span key={x}>
                              {j ? ' · ' : null}
                              <span className="caption">{x}</span>
                            </span>
                          ))}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr className="er">
                    <td colSpan={4} className="caption muted">
                      {CMP_SAME}
                    </td>
                  </tr>
                )}
                {more > 0 ? (
                  <tr className="er">
                    <td colSpan={4} className="caption muted">
                      {cmpMoreText(more)}
                    </td>
                  </tr>
                ) : null}
                {un > 0 ? (
                  <tr className="er">
                    <td colSpan={4} className="caption muted">
                      {cmpUnassignedText(un)}
                    </td>
                  </tr>
                ) : null}
              </>
            ) : null}
          </tbody>
        </table>
        <div className="caption muted u-mt-8">
          DB를 모델에 맞추는 ALTER 초안은 [DB 카탈로그에서 자세히] › [ALTER 초안 내려받기]에서 만듭니다(지우는 문장은 주석). 아래 [모델 변경분 ALTER]는 DB가 아니라 <b>모델 버전 사이</b>의
          변경분입니다. DB에만 있는 객체는 [가져오기 › DDL]로 모델에 들일 수 있습니다.
        </div>
      </div>
      <div className="rp-foot">
        <button
          type="button"
          className={`btn${detailDim ? ' dim' : ''}`}
          id="cmp-detail"
          aria-disabled={detailDim || undefined}
          title={detailDim ? CAT_DENIED : undefined}
          onClick={() => {
            if (detailDim) return;
            void nav(cmpDetailHref(sys.code, s?.snapshotId ? srcId : null, basis));
          }}
        >
          DB 카탈로그에서 자세히
        </button>
        <span className="grow" />
        <button
          type="button"
          className={`btn primary${alterDim ? ' dim' : ''}`}
          id="cmp-alter"
          aria-disabled={alterDim || undefined}
          title={alterDim ? alterWhy : CMP_ALTER_TITLE}
          onClick={() => {
            if (!alterDim) onAlter();
          }}
        >
          모델 변경분 ALTER(버전 사이)
        </button>
      </div>
    </aside>
  );
}
