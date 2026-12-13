/**
 * 결재함 › 집계(DX-21 · BH-approvals-137 ~ 142) — 목업 approvals.html drawStats(276 ~ 342줄).
 * 숫자는 모두 서버(approvalsGetStats)가 정한다 — 볼 수 있는 문서만 세는 것도 서버 몫(D-106), 화면에서 더 거르지 않는다.
 */
import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, Navigate, useLocation } from 'react-router';
import type { ApprovalStats, Me } from '@neodb/api-client';
import { useApi, useMeData } from '../../context';
import { canNow } from '../../session/access';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { Icon } from '../../shell/icons';
import { STEP_ROLE } from './apprRules';
import { ApprError } from './useAppr';

/** 집계를 보는 사람 — DA · 기관 담당자 · Admin(목업 canStats 193줄, 서버 x-perm과 같은 셋) */
export const canStats = (me: Me, today: string): boolean => canNow(me, 'appr.da', today) || canNow(me, 'appr.final', today) || canNow(me, 'settings', today);

const PERIOD = { week: '이번 주', month: '이번 달', all: '전체' } as const;
const STYPE = { '': '전체', dict: '표준 사전', model: '모델 확정' } as const;
type Period = keyof typeof PERIOD;
type SType = keyof typeof STYPE;
const WAIT = { da: 'DA 승인 대기', biz: '업무 검토 대기', final: '최종 승인 대기' } as const;
const KIND = { doc: '문서 반려', item: '항목 반려' } as const;

/** 걸린 시간 — 목업 dur */
export const durText = (ms: number): string => (ms < 36e5 ? `${Math.max(1, Math.round(ms / 6e4))}분` : ms < 48 * 36e5 ? `${(ms / 36e5).toFixed(1)}시간` : `${(ms / 864e5).toFixed(1)}일`);
const pct = (n: number, total: number) => (total ? Math.round((n * 100) / total) : 0);

function Seg<K extends string>({ label, opts, cur, onPick }: { label: string; opts: Readonly<Record<K, string>>; cur: K; onPick: (k: K) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {(Object.keys(opts) as K[]).map((k) => (
        <button key={k} type="button" aria-pressed={cur === k} className={cur === k ? 'on' : ''} onClick={() => onPick(k)}>
          {opts[k]}
        </button>
      ))}
    </div>
  );
}

function Kpi({ n, label, sub, warn }: { n: ReactNode; label: string; sub: ReactNode; warn?: boolean }) {
  return (
    <div className={`kpi${warn ? ' warn' : ''}`}>
      <div className="kpi-n">{n}</div>
      <div className="kpi-l">{label}</div>
      <div className="kpi-s">{sub}</div>
    </div>
  );
}

const Red = ({ n }: { n: number }) => (n ? <span className="u-danger">{n}</span> : <>0</>);

function Cards({ s, meId, onDoc }: { s: ApprovalStats; meId: string; onDoc: (id: string) => void }) {
  const mix = [
    ['진행 중', s.live, 'var(--fg-3)'],
    ['완료', s.done, 'var(--success)'],
    ['반려', s.rejected, 'var(--danger)'],
    ['회수', s.withdrawn, 'var(--ds-gray-500)'],
  ] as const;
  const maxP = Math.max(1, ...s.requesters.map((x) => x.n));
  return (
    <>
      <div className="kpi-row">
        <Kpi
          n={s.live}
          label="진행 중"
          warn={s.late > 0}
          sub={
            s.late ? (
              <span className="u-danger">
                <Icon name="err" size={12} /> 기한 넘김 {s.late}
              </span>
            ) : (
              '기한 넘김 없음'
            )
          }
        />
        <Kpi n={s.done} label="완료" sub={s.approvePct === null ? '결정된 문서 없음' : `승인율 ${s.approvePct}%`} />
        <Kpi n={`${s.rejected} · ${s.withdrawn}`} label="반려 · 회수" sub={`항목 반려 ${s.itemRejected}건`} />
        <Kpi n={s.avgMs === null ? '—' : durText(s.avgMs)} label="평균 처리 시간" sub={s.avgMs === null ? '끝난 문서 없음' : `끝난 문서 ${s.ended}건 기준`} />
        <Kpi n={s.items} label="처리 항목" sub={`문서 ${s.total}건에 든 항목`} />
      </div>
      <div className="st-grid">
        <section className="st-card" aria-labelledby="st-w">
          <h3 id="st-w">진행 중 — 어디서 기다리나</h3>
          <table className="tbl">
            <thead>
              <tr>
                <th>단계</th>
                <th>처리할 사람</th>
                <th className="r">건수</th>
                <th className="r">기한 넘김</th>
              </tr>
            </thead>
            <tbody>
              {s.waiting.map((x) => (
                <tr key={x.step}>
                  <td>{WAIT[x.step]}</td>
                  <td className="muted">{STEP_ROLE[x.step]}</td>
                  <td className="num">{x.n}</td>
                  <td className="num">
                    <Red n={x.late} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {s.oldest.length ? (
            <>
              <div className="st-sub">가장 오래 기다린 문서</div>
              <ul className="st-old">
                {/* 목업 approvals.html 308줄 앞 4건 — 집계는 홈 ‘오래 머무는 결재’용으로 5건까지 준다(TP4107-02) */}
                {s.oldest.slice(0, 4).map((d) => (
                  <li key={d.id}>
                    <Link
                      className="mono"
                      to={`/approvals?doc=${encodeURIComponent(d.id)}`}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || e.shiftKey) return;
                        e.preventDefault();
                        onDoc(d.id);
                      }}
                    >
                      {d.id}
                    </Link>
                    <span className="grow">{d.title}</span>
                    <span className={`num ${d.late ? 'u-danger' : 'muted'}`}>{d.days}일</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="caption muted u-mt-8">진행 중인 문서가 없습니다.</div>
          )}
          <div className="caption muted u-mt-8">기한 = 설정 › 기관 › 운영 목표의 결재 기한({s.slaDays}일)</div>
        </section>
        <section className="st-card" aria-labelledby="st-s">
          <h3 id="st-s">상태 분포</h3>
          <div className="st-stack" role="img" aria-label={mix.map(([l, n]) => `${l} ${n}건`).join(', ')}>
            {mix.map(([l, n, c]) => n > 0 && <span key={l} style={{ flex: n, background: c }} />)}
          </div>
          <ul className="st-leg">
            {mix.map(([l, n, c]) => (
              <li key={l}>
                <i style={{ background: c }} />
                {l}
                <b className="num">{n}</b>
                <span className="muted num">{pct(n, s.total)}%</span>
              </li>
            ))}
          </ul>
          <div className="st-sub">
            반려 사유 상위
            {s.reasons.length > 0 && <span className="mono muted"> {s.reasons.length}</span>}
          </div>
          {s.reasons.length ? (
            <table className="tbl">
              <thead>
                <tr>
                  <th>사유</th>
                  <th>구분</th>
                  <th className="r">횟수</th>
                </tr>
              </thead>
              <tbody>
                {s.reasons.map((r) => (
                  <tr key={r.text}>
                    <td className="wrap">{r.text}</td>
                    <td className="muted u-nowrap">{r.kinds.map((k) => KIND[k]).join(' · ')}</td>
                    <td className="num">{r.n}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="caption muted">이 기간에 반려가 없습니다.</div>
          )}
          <div className="caption muted u-mt-8">평균 처리 시간 = 끝난 문서의 신청 → 마지막 처리(승인 · 반려 · 회수)까지</div>
        </section>
      </div>
      <section className="st-card u-mt-16" aria-labelledby="st-p">
        <h3 id="st-p">요청자별</h3>
        <table className="tbl">
          <thead>
            <tr>
              <th>요청자</th>
              {['전체', '진행 중', '기한 넘김', '완료', '반려', '회수', '항목'].map((h) => (
                <th className="r" key={h}>
                  {h}
                </th>
              ))}
              <th className="st-w">비중</th>
            </tr>
          </thead>
          <tbody>
            {s.requesters.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name}
                  {p.id === meId && <span className="muted"> (나)</span>}
                </td>
                <td className="num">{p.n}</td>
                <td className="num">{p.live}</td>
                <td className="num">
                  <Red n={p.late} />
                </td>
                <td className="num">{p.done}</td>
                <td className="num">
                  <Red n={p.rejected} />
                </td>
                <td className="num">{p.withdrawn}</td>
                <td className="num">{p.items}</td>
                <td>
                  <progress className="statbar" max={maxP} value={p.n} aria-label={`${p.name} ${pct(p.n, s.total)}%`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** onDoc = 신청번호를 누르면 그 문서 상세로 */
export function StatsBox({ onDoc }: { onDoc: (id: string) => void }) {
  const me = useMeData();
  const api = useApi();
  const loc = useLocation();
  const [period, setPeriod] = useState<Period>('month');
  const [type, setType] = useState<SType>('');
  const q = useQuery<ApprovalStats, ApprError>({
    queryKey: ['approvals', 'stats', me.id, period, type],
    retry: false,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const r = await api.call('approvalsGetStats', { query: { period, ...(type ? { type } : {}) }, signal });
      if (!r.ok) throw new ApprError(r.status, r.error);
      return r.data;
    },
  });
  const s = q.data;
  const redirect = q.error?.status === 401 ? authRedirect(401, q.error.error, safeReturnTo(loc.pathname + loc.search + loc.hash)) : null;
  if (redirect) return <Navigate to={redirect.to} replace state={redirect.state} />;
  const from = s?.from ? new Date(s.from) : null;
  return (
    <div className="scroll" id="stats" aria-busy={q.isFetching || undefined}>
      <div className="st-bar">
        <Seg label="집계 기간" opts={PERIOD} cur={period} onPick={setPeriod} />
        <Seg label="문서 유형" opts={STYPE} cur={type} onPick={setType} />
        {s && (
          <span className="caption muted">
            {from ? `${from.getMonth() + 1}/${from.getDate()} ~ 오늘` : '전체 기간'} · 신청일 기준 · 문서 <b className="u-fg">{s.total}</b>건
            {s.period !== 'all' && ` (전체 기간 ${s.totalAll}건)`}
          </span>
        )}
      </div>
      {q.error ? (
        <div className="banner danger">
          <Icon name="err" />
          <div className="grow">{failureSentence('불러오지 못했습니다', q.error.status < 500 ? q.error.error : undefined)}</div>
          <button className="btn sm" type="button" onClick={() => void q.refetch()}>
            다시 시도
          </button>
        </div>
      ) : !s ? null : s.total === 0 ? (
        <div className="banner">
          <Icon name="info" />
          <div>
            {PERIOD[period]}에 들어온 {type ? `${STYPE[type]} ` : ''}문서가 없습니다. 기간을 넓혀 보세요.
          </div>
        </div>
      ) : (
        <Cards s={s} meId={me.id} onDoc={onDoc} />
      )}
    </div>
  );
}
