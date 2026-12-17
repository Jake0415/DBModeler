/**
 * 시스템 상태(SC-OPS, T-P6-401) — 목업 docs/ux/mockups/ops-status.html(문구 = 목업 · @neodb/domain OPS_TEXT 그대로). 경로 가드(RequirePerm settings)를 지난 Admin만 그린다.
 * - 상태: GET /api/v1/ops/status(OpsStatus — 서버가 마지막으로 확인한 결과, 확인 작업을 새로 돌리지 않는다). 요약 5칸 = rules opsTiles, 배너 = rules opsBanner
 *   (오래됨 · 측정 안 됨 · 읽기 실패 · 일부 카드 구분). 카드 머리 = 카드별 측정 시각 · 신선도(OpsStatus.cards).
 * - 복구 가능 시점은 서버가 확인된 경우만 시각을 준다(recoverWhy verified) — 아니면 ‘확인 안 됨’ + 이유 툴팁(OPS_RECOVER_WHY_TIP).
 * - [확인]: 확인 창(OPS_TEXT.ackBody) → POST /api/v1/ops/alerts/{id}/ack(If-Match = 알림 rev, 행위자 헤더는 클라이언트) → 조치 칸 ‘{이름} · HH:MM 확인함’ · 토스트.
 *   409(그 사이 바뀜 · 이미 확인 · 해결됨) · 404는 문구 알림 뒤 상태를 다시 받는다. 401 · 403은 세션 갈래(authRedirect).
 * - 목업 상태 칩(BH-ops-status-005)은 목업 전용(Q-4)이라 만들지 않는다.
 */
import { useState } from 'react';
import { replaceEqualDeep, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ERRORS, OPS_CARD_NAME, OPS_TEXT,opsAtText, opsBytesText, opsCertText, opsClockText, opsDurationText, opsUsageText, opsVersionText, type ApiError, type OpsAlert, type OpsCard, type OpsLevel, type OpsStatus } from '@neodb/domain';
import { opsBanner, opsTiles, type OpsTile } from '@neodb/rules';
import { useApi, useMeData } from '../../context';
import { domainText, rawCodeOf } from '../../session/authError';
import { authRedirect } from '../../session/authRedirect';
import { failureSentence, failureText } from '../../session/failure';
import { safeReturnTo } from '../../session/returnTo';
import { ConfirmDialog } from '../../shell/ConfirmDialog';
import { Icon } from '../../shell/icons';
import { usePageGuide } from '../../shell/PageGuide';
import { useToast } from '../../shell/Toast';
import { useDocTitle } from '../useDocTitle';
import { LEVEL_BADGE, LEVEL_NAME, ackedText, alertToText, backupView, freshBadge, jobResultText, meterCls, restartCls } from './opsView';
import './ops-status.css';

/** 권한 없음 403 화면의 need · what(목업 pageInit — error.html?code=403&need=Admin&what=시스템 상태) */
export const OPS_NEED = 'Admin';
export const OPS_WHAT = OPS_TEXT.title;
const OPS_DENIED = { need: OPS_NEED, what: OPS_WHAT };

class StatusError extends Error {
  constructor(
    readonly status: number,
    readonly error: ApiError,
  ) {
    super(error.message);
  }
}

/** 상태 점 + 글(목업 st) */
function St({ k, label }: { k: OpsLevel; label?: string }) {
  return (
    <span className="st">
      <i className={`dot-i ${k}`} aria-hidden="true" />
      {label ?? LEVEL_NAME[k]}
    </span>
  );
}

function FreshBadge({ card }: { card: OpsCard }) {
  const b = freshBadge(card.fresh);
  return b ? (
    <span className={b.cls} title={b.tip}>
      {b.text}
    </span>
  ) : null;
}

/** 카드 머리 오른쪽(목업 meta) — 신선도 배지 + ‘마지막 확인 {시각}’(한 번도 측정 못 했으면 배지만) */
function Meta({ id, card, extra = [] }: { id: string; card: OpsCard; extra?: string[] }) {
  return (
    <span className="meta" id={id}>
      <FreshBadge card={card} />
      {card.fresh === 'none' ? null : <span>{OPS_TEXT.lastChecked(opsAtText(card.at))}</span>}
      {extra.map((x) => (
        <span key={x}>{x}</span>
      ))}
    </span>
  );
}

function Tile({ t }: { t: OpsTile }) {
  return (
    <div className="card">
      <span className="lbl">
        <St k={t.level} label={t.label} />
        <FreshBadge card={{ at: null, fresh: t.fresh }} />
      </span>
      <span className="val num">{t.value}</span>
      <span className="sub" title={t.sub}>
        {t.sub}
      </span>
    </div>
  );
}

const BANNER_IC = { success: 'check', warning: 'warn', danger: 'err' } as const;
function Banner({ tone, title, sub }: { tone: 'success' | 'warning' | 'danger'; title: string; sub: string }) {
  return (
    <div className={`banner ${tone} u-mb-16`}>
      <i data-ic={BANNER_IC[tone]}>
        <Icon name={BANNER_IC[tone]} size={14} />
      </i>
      <div className="grow">
        <b>{title}</b> <span className="caption">{sub}</span>
      </div>
    </div>
  );
}

function AlertsTable({ alerts, onAck }: { alerts: OpsAlert[]; onAck: (a: OpsAlert) => void }) {
  if (!alerts.length)
    return (
      <div className="empty">
        <b>{OPS_TEXT.alertsEmpty.title}</b>
        <span className="caption">{OPS_TEXT.alertsEmpty.sub}</span>
      </div>
    );
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th>수준</th>
          <th>항목</th>
          <th>무엇이 · 무엇을 할지</th>
          <th>처음 발생</th>
          <th>마지막 확인</th>
          <th>받는 사람</th>
          <th className="r">조치</th>
        </tr>
      </thead>
      <tbody>
        {alerts.map((a) => {
          const acked = ackedText(a);
          return (
            <tr key={a.id}>
              <td>
                <span className={`badge ${LEVEL_BADGE[a.level]}`}>{LEVEL_NAME[a.level]}</span>
              </td>
              <td className="mono">{a.key}</td>
              <td className="wrap">{a.what}</td>
              <td className="tnum">{opsAtText(a.since)}</td>
              <td className="tnum">{opsAtText(a.last)}</td>
              <td>{alertToText(a.to)}</td>
              <td className="r">
                {acked ? (
                  <span className="caption muted acked" title={OPS_TEXT.ackedTip}>
                    {acked}
                  </span>
                ) : (
                  <button className="btn sm" type="button" title={OPS_TEXT.ackTip} onClick={() => onAck(a)}>
                    {OPS_TEXT.ack}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Body({ s, onAck }: { s: OpsStatus; onAck: (a: OpsAlert) => void }) {
  const now = Date.now();
  const tiles = opsTiles(s, new Date(now));
  const nFail = s.alerts.filter((a) => a.level === 'fail').length;
  const bk = backupView(s.backup, now);
  const db = [
    `DB 연결 ${s.db.connUsed == null || s.db.connMax == null ? OPS_TEXT.unknown : `${s.db.connUsed} / ${s.db.connMax}`}`,
    `DB 크기 ${s.db.sizeBytes == null ? OPS_TEXT.unknown : opsBytesText(s.db.sizeBytes)}`,
  ];
  return (
    <>
      <div className="os-sum" id="os-sum">
        {tiles.map((t) => (
          <Tile key={t.key} t={t} />
        ))}
      </div>
      <div className="os-grid">
        <section className="card os-card full" id="os-alerts-card">
          <header>
            <h2>{OPS_TEXT.alerts}</h2>
            <span className={`badge ${nFail ? 'b-danger' : s.alerts.length ? 'b-warning' : ''}`} id="os-al-n">
              {s.alerts.length ? `${s.alerts.length}건` : OPS_TEXT.alertsNone}
            </span>
            <span className="meta">{OPS_TEXT.alertsNote}</span>
          </header>
          <div id="os-alerts">
            <AlertsTable alerts={s.alerts} onAck={onAck} />
          </div>
        </section>
        <section className="card os-card full">
          <header>
            <h2>서비스</h2>
            <Meta id="os-svc-m" card={s.cards.svc} extra={db} />
          </header>
          <div id="os-svc">
            <table className="tbl">
              <thead>
                <tr>
                  <th>컨테이너</th>
                  <th>하는 일</th>
                  <th>상태</th>
                  <th className="r">실행 시간</th>
                  <th className="r">1시간 내 재시작</th>
                  <th>버전</th>
                </tr>
              </thead>
              <tbody>
                {s.services.map((r) => (
                  <tr key={r.name}>
                    <td className="mono">{r.name}</td>
                    <td>{r.role}</td>
                    <td>
                      <St k={r.level} label={OPS_TEXT.svcLevel[r.level]} />
                    </td>
                    <td className="r tnum">{opsDurationText(r.uptimeSec)}</td>
                    <td className="r tnum">
                      <span className={restartCls(r.restarts1h)}>{r.restarts1h}번</span>
                    </td>
                    <td className="mono">{r.version ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card os-card">
          <header>
            <h2>저장 공간</h2>
            <Meta id="os-disk-m" card={s.cards.disk} />
          </header>
          <div className="body" id="os-disk">
            {s.disk ? (
              <>
                {s.disk.map((d) => (
                  <div className="os-meter" key={d.key}>
                    <span>{d.name}</span>
                    <div className="progress" role="progressbar" aria-valuenow={d.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${d.name} 사용률`}>
                      <i className={meterCls(d.pct)} style={{ width: `${Math.min(100, Math.max(0, d.pct))}%` }} />
                    </div>
                    <span className="n">
                      {d.pct}% · {opsUsageText(d.usedBytes, d.totalBytes)}
                    </span>
                  </div>
                ))}
                <p className="caption muted u-mt-12">{OPS_TEXT.diskNote}</p>
              </>
            ) : (
              <p className="muted">
                {OPS_TEXT.diskMissing.split('neodb.sh status')[0]}
                <span className="mono">neodb.sh status</span>
                {OPS_TEXT.diskMissing.split('neodb.sh status')[1]}
              </p>
            )}
          </div>
        </section>
        <section className="card os-card">
          <header>
            <h2>인증서 · 시각 · 버전</h2>
            <Meta id="os-etc-m" card={s.cards.etc} />
          </header>
          <div className="body" id="os-etc">
            <dl className="kv">
              <dt>
                <span className="dotted" title={OPS_TEXT.certTip}>
                  HTTPS 인증서
                </span>
              </dt>
              <dd>
                <St k={s.cert.level} label={opsCertText(s.cert.until, s.cert.daysLeft)} />
              </dd>
              <dt>
                <span className="dotted" title={OPS_TEXT.ntpTip}>
                  서버 시각
                </span>
              </dt>
              <dd>
                <St k={s.clock.level} label={opsClockText(s.clock.driftMs, s.clock.ntpSynced)} />
              </dd>
              <dt>버전</dt>
              <dd>
                <St k={s.version.level} label={opsVersionText(s.version.version, s.version.same)} />
              </dd>
              <dt>설치 묶음</dt>
              <dd className="mono">{s.bundle ? `${s.bundle.name} · ${s.bundle.signed ? '서명 확인됨' : '서명 확인 안 됨'}` : OPS_TEXT.unknown}</dd>
            </dl>
          </div>
        </section>
        <section className="card os-card">
          <header>
            <h2>백업</h2>
            <Meta id="os-bk-m" card={s.cards.backup} />
          </header>
          <div className="body" id="os-bk">
            <dl className="kv">
              <dt>마지막 성공</dt>
              <dd>
                <St k={s.backup.level} label={bk.last} />
              </dd>
              <dt>WAL 보관</dt>
              <dd>
                <St k={s.backup.walLevel} label={bk.wal} />
              </dd>
              <dt>
                <span className="dotted" title={OPS_TEXT.recoverTip}>
                  복구 가능 시점
                </span>
              </dt>
              <dd>
                {bk.point ?? (
                  <span className="muted" title={bk.pointTip}>
                    {OPS_TEXT.unknown}
                  </span>
                )}
              </dd>
              <dt>마지막 복구 시험</dt>
              <dd>{bk.restore ?? <span className="muted">{OPS_TEXT.unknown}</span>}</dd>
              <dt>백업 저장소</dt>
              <dd>{bk.space ?? <span className="muted">{OPS_TEXT.unknown}</span>}</dd>
            </dl>
          </div>
          <div id="os-bk-runs">
            <table className="tbl">
              <thead>
                <tr>
                  <th>최근 실행</th>
                  <th>종류</th>
                  <th>결과</th>
                  <th className="r">걸린 시간</th>
                  <th className="r">크기</th>
                </tr>
              </thead>
              <tbody>
                {s.runs.map((r) => (
                  <tr key={r.id}>
                    <td className="tnum">{opsAtText(r.at)}</td>
                    <td>{r.kind === 'full' ? '전체' : '차등'}</td>
                    <td>
                      <St k={r.ok ? 'ok' : 'fail'} label={r.ok ? '성공' : '실패'} />
                    </td>
                    <td className="r tnum">{opsDurationText(r.durationSec)}</td>
                    <td className="r tnum">{opsBytesText(r.sizeBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card os-card" id="os-jobcard">
          <header>
            <h2>작업 대기열 · 정기 작업</h2>
            <Meta id="os-job-m" card={s.cards.queue} />
          </header>
          <div className="body" id="os-q">
            {s.queue ? (
              <dl className="kv">
                <dt>대기 · 실행 중</dt>
                <dd className="tnum">
                  {s.queue.wait}건 · {s.queue.run}건
                </dd>
                <dt>24시간 실패</dt>
                <dd>{s.queue.fail24 ? <span className={`badge ${s.queue.fail24 >= 5 ? 'b-danger' : 'b-warning'}`}>{s.queue.fail24}건</span> : '0건'}</dd>
              </dl>
            ) : (
              <p className="muted">{OPS_TEXT.queueMissing}</p>
            )}
          </div>
          <div id="os-jobs">
            {/* TP6401-02 · BH-ops-status-022: 머리 meta는 대기열 기준 — 정기 작업은 따로 마지막 확인 · 신선도 */}
            <div className="os-subhead" id="os-jobs-h">
              <span className="lbl">{OPS_CARD_NAME.jobs}</span>
              <Meta id="os-jobs-m" card={s.cards.jobs} />
            </div>
            <table className="tbl">
              <thead>
                <tr>
                  <th>정기 작업</th>
                  <th>주기</th>
                  <th>마지막 결과</th>
                </tr>
              </thead>
              <tbody>
                {s.jobs.map((j) => (
                  <tr key={j.key}>
                    <td>{j.name}</td>
                    <td>{j.cycle}</td>
                    <td className="wrap">
                      <St k={j.level} label={jobResultText(j)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

/** 실패 문구 — domain code면 문구 표대로(자리 값 = detail), 아니면 일반 실패 */
function failMsg(action: string, e: ApiError): string {
  const known = rawCodeOf(e) === null && ERRORS[e.code] ? domainText(e) : null;
  return known ?? failureText(action, e);
}

/** 새 응답의 알림 중 화면(캐시)에 더 새 rev가 있는 것은 화면 것을 둔다 — 같거나 더 새 rev면 응답을 따른다 */
function keepNewerAlerts(prev: OpsStatus | undefined, next: OpsStatus): OpsStatus {
  if (!prev) return next;
  const cur = new Map(prev.alerts.map((a) => [a.id, a]));
  let kept = false;
  const alerts = next.alerts.map((a) => {
    const p = cur.get(a.id);
    if (p && p.rev > a.rev) {
      kept = true;
      return p;
    }
    return a;
  });
  return kept ? { ...next, alerts } : next;
}

const FOOT = OPS_TEXT.footer.split('neodb.sh status');

/** 확인 창 본문 — 목업처럼 알림 글(따옴표) 뒤 한 줄 띄우고 결과 · 영향(OPS_TEXT.ackBody 글자 그대로) */
function AckBody({ what }: { what: string }) {
  const text = OPS_TEXT.ackBody(what);
  const head = `“${what}”`;
  return (
    <>
      <p className="wrap">{head}</p>
      <p className="u-mt-12">{text.slice(head.length).trim()}</p>
    </>
  );
}

export function OpsStatusPage() {
  useDocTitle(OPS_TEXT.title);
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation();
  const guide = usePageGuide('ops-status.html');
  const key = ['ops-status', me.id] as const;
  const q = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const r = await api.request<OpsStatus>('GET', '/api/v1/ops/status', { signal });
      if (!r.ok) throw new StatusError(r.status, r.error);
      return r.data;
    },
    // TP6401-03 · RR1-01 · BH-ops-status-019: 확인 POST보다 먼저 읽은 응답이 늦게 오면 옛 rev — 화면에 이미 있는 더 새 rev 알림을 지킨다.
    // 비교는 캐시에 저장하는 순간(query.setData → replaceData가 그때의 캐시 값으로 부름)에 한다 — queryFn 안에서 비교하면 비교 뒤 · 저장 전에 끝난 POST를 덮는다.
    structuralSharing: (old, next) => replaceEqualDeep(old, keepNewerAlerts(old as OpsStatus | undefined, next as OpsStatus)),
    refetchOnWindowFocus: false,
  });
  const [asking, setAsking] = useState<OpsAlert | null>(null);
  const [acking, setAcking] = useState(false);

  const back = safeReturnTo(loc.pathname + loc.search);
  const err = q.error instanceof StatusError ? q.error : null;
  // F-1820 — 서버 판정 403(권한이 그 사이 바뀜)도 경로 가드와 같은 403 화면(need · what)으로
  const redirect = err && (err.status === 401 || err.status === 403) ? authRedirect(err.status, err.error, back, OPS_DENIED) : null;
  if (redirect) return <Navigate to={redirect.to} replace state={redirect.state} />;

  const refresh = async () => {
    const r = await q.refetch();
    if (!r.error) toast(OPS_TEXT.refreshed, 'success');
  };

  const ack = async (a: OpsAlert) => {
    if (acking) return;
    setAcking(true);
    try {
      const r = await api.request<OpsAlert>('POST', `/api/v1/ops/alerts/${encodeURIComponent(a.id)}/ack`, { ifMatch: a.rev });
      if (!r.ok) {
        const to = r.status === 401 || r.status === 403 ? authRedirect(r.status, r.error, back, OPS_DENIED) : null;
        if (to) return void nav(to.to, { replace: true, state: to.state });
        toast(r.status >= 500 || r.status === 0 ? failureSentence('확인하지 않았습니다') : failMsg('확인', r.error), 'danger');
        // 409 · 404 — 그 사이 바뀐 알림 상태를 다시 받는다(이미 확인 · 해결됨이면 표가 맞게 바뀜)
        if (r.status === 409 || r.status === 404) void q.refetch();
        return;
      }
      qc.setQueryData<OpsStatus>(key, (s) => (s ? { ...s, alerts: s.alerts.map((x) => (x.id === r.data.id ? r.data : x)) } : s));
      toast(OPS_TEXT.ackDone, 'success');
    } finally {
      setAcking(false);
    }
  };

  // TP6401-01: 조회 오류가 남은 값보다 먼저 — 재조회가 실패하면 캐시된 옛 값(초록 배너 · 카드)을 지금 상태처럼 보이지 않는다
  const s = q.isError ? undefined : q.data;
  const banner = q.isError ? { tone: 'warning' as const, ...OPS_TEXT.banner.error } : s ? opsBanner(s) : null;

  return (
    <>
      <div className="page-header">
        <h1>{OPS_TEXT.title}</h1>
        <span className="badge" title={OPS_TEXT.adminTip}>
          Admin
        </span>
        <div className="actions">
          <button className="btn" type="button" id="os-refresh" title={OPS_TEXT.refreshTip} disabled={q.isFetching} aria-busy={q.isFetching || undefined} onClick={() => void refresh()}>
            <Icon name="refresh" size={14} />
            {OPS_TEXT.refresh}
          </button>
        </div>
        {guide?.button}
      </div>
      {guide?.panel}
      <div className="scroll ops-status">
        <div className="pad">
          <div id="os-banner">{banner ? <Banner tone={banner.tone} title={banner.title} sub={banner.sub} /> : null}</div>
          {s ? <Body s={s} onAck={setAsking} /> : null}
          <p className="caption muted u-mt-16" id="os-foot">
            {FOOT[0]}
            <span className="mono">neodb.sh status</span>
            {FOOT[1]}
          </p>
        </div>
      </div>
      {asking ? (
        <ConfirmDialog
          title={OPS_TEXT.ackTitle}
          body={<AckBody what={asking.what} />}
          ok={OPS_TEXT.ack}
          danger={false}
          onCancel={() => setAsking(null)}
          onOk={() => {
            const a = asking;
            setAsking(null);
            void ack(a);
          }}
        />
      ) : null}
    </>
  );
}
