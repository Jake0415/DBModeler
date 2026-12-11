/**
 * 후보 큐 상세 패널(SC-14 #pn-cand) — 발생 위치 · 유사 표준어 · 처리(반려 · 기존 표준어 안내 · 연결 · 다시 열기 · 신청으로 전환).
 * - 처리는 cand.decide만: 역할 없음 = 안내 문구, 임시 비밀번호 = 흐리게 + 이유(BH-candidates-021 · 022). 서버가 다시 검사한다.
 * - 요청마다 If-Match = 보고 있는 rev. 다른 사람이 위치를 더했거나 처리했으면 409 — 새 내용을 읽을 때까지 처리를 막고, 못 읽으면 [다시 읽기]를 보인다(낡은 판이면 창의 입력은 남긴다).
 */
import { useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { ApiResult, CandidateDecided, CandidateDetail } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { accessFor } from '../../session/access';
import { actorRefused } from '../../session/actor';
import { authRedirect } from '../../session/authRedirect';
import { safeReturnTo } from '../../session/returnTo';
import { Dialog } from '../../shell/Dialog';
import { Icon } from '../../shell/icons';
import { useToast } from '../../shell/Toast';
import { CAND_KEY } from './candPort';
import * as R from './candRules';

export const PW_WHY = '임시 비밀번호를 바꾼 뒤 처리할 수 있습니다';

/** 후보가 바뀌면 key로 새로 그린다(창 · 입력이 다른 후보로 넘어가지 않게) */
export function CandidatePanel({ c, loading, failed, onRetry, onClose }: { c: CandidateDetail | null; loading: boolean; failed: boolean; /** 이 후보를 다시 읽는다 — 읽었으면 true */ onRetry(): Promise<boolean>; onClose(): void }) {
  const api = useApi();
  const qc = useQueryClient();
  const me = useMeData();
  const today = useToday();
  const toast = useToast();
  const loc = useLocation();
  const nav = useNavigate();
  const [dlg, setDlg] = useState<'reject' | 'guide' | null>(null);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const access = accessFor(me, 'cand.decide', today);
  /** 보고 있는 내용이 낡았다 — 새 내용을 읽을 때까지 모든 처리를 막는다 */
  const [stale, setStale] = useState<'reading' | 'failed' | null>(null);
  /** 다시 읽기(409 뒤 · [다시 읽기]) — tell = 읽은 뒤 확인하라고 안내 */
  const reread = async (tell: boolean) => {
    setStale('reading');
    const ok = await onRetry().catch(() => false);
    setStale(ok ? null : 'failed');
    if (ok && tell) toast(R.REREAD_TEXT, 'info');
  };

  /** 처리 한 번 — 다른 탭에서 계정이 바뀌었으면 보내지 않는다(BH-035) */
  const decide = async (send: () => Promise<ApiResult<CandidateDecided>>, done?: (d: CandidateDecided) => void) => {
    if (busyRef.current || stale) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const who = await api.call('authGetMe', {});
      if (who.ok && who.data.id !== me.id) {
        toast(`다른 탭에서 사용자가 바뀌었습니다(지금 ${who.data.name}) — 새로고침한 뒤 다시 처리하세요`, 'danger', [{ label: '새로고침', fn: () => window.location.reload() }]);
        return;
      }
      const r = who.ok ? await send() : who;
      if (!r.ok) {
        if (actorRefused(r)) return;
        if (r.status === 401) {
          const to = authRedirect(r.status, r.error, safeReturnTo(loc.pathname + loc.search));
          if (to) return void nav(to.to, { replace: true, state: to.state });
        }
        const x = R.decideFailure(r.status, r.error);
        if (x.close) setDlg(null);
        toast(x.text, 'danger');
        if (x.reload) {
          // 상세는 reread가 읽는다 — 목록 · 영역 후보만 따로 다시 읽게 한다
          void qc.invalidateQueries({ queryKey: CAND_KEY, predicate: (q) => q.queryKey[1] !== 'one' });
          await reread(!x.close);
        }
        return;
      }
      setDlg(null);
      qc.setQueryData([...CAND_KEY, 'one', me.id, r.data.candidate.id], r.data.candidate);
      done?.(r.data);
      await qc.invalidateQueries({ queryKey: CAND_KEY });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const closeBtn = (
    <button type="button" className="iconbtn close u-w-28 u-h-28" aria-label="상세 닫기 — 후보는 그대로" title="상세 닫기 — 후보는 그대로" onClick={onClose}>
      <Icon name="x" size={16} />
    </button>
  );
  if (!c)
    return (
      <>
        <div className="rp-head">
          <div className="t">{closeBtn}</div>
          <h2 className="u-mt-8" id="cd-name">
            {loading ? '불러오는 중' : failed ? '후보를 불러오지 못했습니다' : '후보를 고르세요'}
          </h2>
        </div>
        <div className="rp-body" id="cd-body">
          {failed && !loading ? (
            <button type="button" className="btn sm" onClick={() => void onRetry()}>
              다시 시도
            </button>
          ) : null}
        </div>
        <div className="rp-foot" id="cd-foot" />
      </>
    );

  const kind = R.KIND_LABEL[c.kind];
  const doc = R.docIdOf(c);
  const op = c.openRequest;
  const s = c.similar;
  const at = { path: { id: c.id }, headers: { 'If-Match': String(c.rev) } };
  const reject = (why: string) =>
    void decide(
      () => api.call('candidatesReject', { ...at, body: { why } }),
      (d) => toast(R.decidedText(c.name, 'rejected', d.notified), 'danger'),
    );
  const guide = (why: string) =>
    void decide(
      () => api.call('candidatesGuide', { ...at, body: { why, itemId: s!.id } }),
      (d) => toast(R.decidedText(c.name, 'guided', d.notified), 'info'),
    );
  const link = () =>
    void decide(
      () => api.call('candidatesLink', { ...at, body: { docId: op!.docId, itemKey: op!.itemKey } }),
      () => toast(R.linkedText(c.name, op!.docId), 'success'),
    );
  const reopen = () => void decide(() => api.call('candidatesReopen', at));

  const note = stale ? <StaleNote state={stale} onReread={() => void reread(true)} /> : null;
  /** 낡은 동안 단추를 흐리게 — 이유는 title */
  const off = stale ? { 'aria-disabled': true, title: stale === 'reading' ? R.REREADING_TEXT : R.REREAD_FAILED_TEXT } : {};
  const cls = (x: string) => (stale ? `${x} dim` : x);

  let foot: ReactNode;
  if (access.state === 'dim' && c.state === 'open') {
    const why = me.pwChangeRequired ? PW_WHY : access.reason;
    foot = (
      <>
        <button type="button" className="btn danger sm dim" aria-disabled="true" title={why}>
          반려
        </button>
        <span className="grow" />
        <span className="caption muted">
          {why}
          {me.pwChangeRequired ? (
            <>
              {' '}
              — <Link to="/mypage#security">마이페이지에서 바꾸기</Link>
            </>
          ) : null}
        </span>
        <button type="button" className="btn primary sm dim" aria-disabled="true" title={why}>
          {kind} 신청으로 전환
        </button>
      </>
    );
  } else if (access.state !== 'show') foot = <span className="caption muted">후보 처리는 DA만 할 수 있습니다 — 내가 등록한 후보의 처리 결과는 알림으로 받습니다.</span>;
  else if (c.state !== 'open')
    foot = (
      <>
        <span className={R.badgeCls(c.state)}>{R.STATE_LABEL[c.state]}</span>
        {doc ? (
          <Link className="btn sm" to={R.docHref(doc)}>
            결재 보기
          </Link>
        ) : null}
        <span className="grow" />
        {note}
        {c.closed ? (
          <button type="button" className={cls('btn sm')} id="c-reopen" aria-disabled={busy || undefined} {...off} onClick={reopen}>
            다시 열기
          </button>
        ) : null}
      </>
    );
  else
    foot = (
      <>
        {note}
        <button type="button" className={cls('btn danger sm')} {...off} onClick={() => !stale && setDlg('reject')}>
          반려
        </button>
        {s ? (
          <button type="button" className={cls('btn sm')} {...off} onClick={() => !stale && setDlg('guide')}>
            기존 표준어 사용 안내
          </button>
        ) : null}
        <span className="grow" />
        {op ? (
          <button type="button" className={cls('btn sm')} id="c-link" aria-disabled={busy || undefined} {...off} onClick={link}>
            {op.docId}에 연결
          </button>
        ) : null}
        {stale ? (
          <button type="button" className={cls('btn primary sm')} {...off}>
            {kind} 신청으로 전환
          </button>
        ) : (
          <Link className="btn primary sm" to={`/dictionary?cand=${encodeURIComponent(c.id)}`}>
            {kind} 신청으로 전환
          </Link>
        )}
      </>
    );

  return (
    <>
      <div className="rp-head">
        <div className="t">
          <span className="badge b-violet" id="cd-type">
            {kind} 후보
          </span>
          <span className={R.badgeCls(c.state)} id="cd-st">
            {R.STATE_LABEL[c.state]}
          </span>
          {closeBtn}
        </div>
        <h2 className="u-mt-8" id="cd-name">
          {c.name}
        </h2>
        <div className="rp-sub" id="cd-abbr">
          {R.abbrText(c.abbr)}
        </div>
      </div>
      <div className="rp-body" id="cd-body">
        {op ? (
          <div className="banner info">
            <Icon name="info" size={14} />
            <div className="grow">
              이미 <b>{op.docId}</b>에서 같은 이름을 신청 중입니다. 새 신청 대신 이 신청에 연결하세요.
            </div>
            <Link className="btn sm" to={R.docHref(op.docId)}>
              결재 보기
            </Link>
          </div>
        ) : null}
        {s ? (
          <div className="banner warning u-mt-8">
            <Icon name="warn" size={14} />
            <div className="grow">
              비슷한 표준어가 있습니다: <b>{s.name}</b> <span className="mono">{s.abbr}</span> ({R.SRC_LABEL[s.src]}). 같은 뜻이면 기존 단어를 쓰도록 안내하세요.
            </div>
          </div>
        ) : null}
        {c.closed ? (
          <div className="banner u-mt-8">
            <Icon name="info" size={14} />
            <div>
              {R.STATE_LABEL[c.closed.state]} — {c.closed.why}
            </div>
          </div>
        ) : null}
        <div className="section-t">
          발생 위치 <span className="badge">{c.placeCount}</span>
        </div>
        <table className="tbl" id="cd-places">
          <thead>
            <tr>
              <th>위치</th>
              <th>속성</th>
              <th>등록</th>
            </tr>
          </thead>
          <tbody>
            {c.places.map((p, i) => {
              const v = R.placeView(p);
              return (
                <tr key={i}>
                  <td className="wrap">{v.href ? <Link to={v.href}>{v.text}</Link> : v.text}</td>
                  <td>{p.attrName ?? '—'}</td>
                  <td>{R.personName(p.by)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="section-t">처리 결과는 요청자 {R.requesterText(c)}에게 앱 알림으로 갑니다</div>
      </div>
      <div className="rp-foot" id="cd-foot">
        {foot}
      </div>
      {dlg === 'reject' && c.state === 'open' ? <RejectDialog c={c} busy={busy || !!stale} note={note} onClose={() => setDlg(null)} onGo={reject} /> : null}
      {dlg === 'guide' && c.state === 'open' && s ? <GuideDialog c={c} busy={busy || !!stale} note={note} onClose={() => setDlg(null)} onGo={guide} /> : null}
    </>
  );
}

interface DlgProps {
  c: CandidateDetail;
  busy: boolean;
  /** 낡은 내용 안내 — 창이 떠 있으면 뒤 패널은 누를 수 없으므로 창 안에도 보인다 */
  note: ReactNode;
  onClose(): void;
  onGo(why: string): void;
}
function StaleNote({ state, onReread }: { state: 'reading' | 'failed'; onReread(): void }) {
  return (
    <span className="caption" role="status">
      <span>{state === 'reading' ? R.REREADING_TEXT : R.REREAD_FAILED_TEXT}</span>{' '}
      {state === 'failed' ? (
        <button type="button" className="btn sm" onClick={onReread}>
          다시 읽기
        </button>
      ) : null}
    </span>
  );
}
function Foot(p: { id: string; cls: string; label: string; blank: boolean; busy: boolean; onClose(): void; onGo(): void }) {
  const off = p.blank || p.busy;
  return (
    <>
      {p.blank ? (
        <span className="caption danger" id={`${p.id}-need`}>
          {R.WHY_NEED}
        </span>
      ) : null}
      <button type="button" className="btn" onClick={p.onClose}>
        취소
      </button>
      <button type="button" className={off ? `${p.cls} dim` : p.cls} id={p.id} aria-disabled={off || undefined} aria-describedby={p.blank ? `${p.id}-need` : undefined} title={p.blank ? R.WHY_NEED : undefined} onClick={() => !off && p.onGo()}>
        {p.label}
      </button>
    </>
  );
}

function RejectDialog({ c, busy, note, onClose, onGo }: DlgProps) {
  const [why, setWhy] = useState('');
  return (
    <Dialog
      labelledBy="crej-t"
      onClose={onClose}
      head={<h3 id="crej-t">후보 반려 · {c.name}</h3>}
      foot={<Foot id="crej-go" cls="btn danger" label="반려" blank={!why.trim()} busy={busy} onClose={onClose} onGo={() => onGo(why.trim())} />}
    >
      {note}
      <div className="caption muted u-mb-8">
        발생 위치 {c.placeCount}곳의 요청자 <b>{R.requesterText(c)}</b>에게 앱 알림이 갑니다. 해당 속성은 미준수로 남습니다.
      </div>
      <div className="field">
        <label htmlFor="crej-why">반려 사유 *</label>
        <textarea className="input" id="crej-why" rows={3} maxLength={1000} value={why} onChange={(e) => setWhy(e.target.value)} />
      </div>
    </Dialog>
  );
}

function GuideDialog({ c, busy, note, onClose, onGo }: DlgProps) {
  const s = c.similar!;
  const [msg, setMsg] = useState(() => R.guideMsg(c.name, s));
  return (
    <Dialog
      labelledBy="cstd-t"
      onClose={onClose}
      head={<h3 id="cstd-t">기존 표준어 사용 안내</h3>}
      foot={<Foot id="cstd-go" cls="btn primary" label="안내하고 후보 닫기" blank={!msg.trim()} busy={busy} onClose={onClose} onGo={() => onGo(msg.trim())} />}
    >
      {note}
      <div className="field">
        <label htmlFor="cstd-to">안내할 표준</label>
        <select className="input" id="cstd-to">
          <option>{R.stdOption(s, c.kind)}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="cstd-msg">요청자에게 보낼 안내 *</label>
        <textarea className="input" id="cstd-msg" rows={3} maxLength={1000} value={msg} onChange={(e) => setMsg(e.target.value)} />
      </div>
      <div className="caption muted">{R.guideNote(c, s)}</div>
    </Dialog>
  );
}
