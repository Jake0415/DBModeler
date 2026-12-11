/**
 * 공표(제정차수) — 사전 머리 [공표]와 공표 창. 목업 dictionary.html 199 ~ 205 · 446 ~ 478줄, BH-dictionary-002 ~ 011.
 * - 창을 열 때마다 공표 상태를 새로 읽는다(차수 = If-Match, 대상 = targetHash). 409는 서버가 준 이유(round · targets · empty)대로.
 * - #publish(변경 내역의 [공표])로 오면 창을 열고 해시를 지운다 — 권한이 없으면 해시만 지운다.
 * - 403 문구는 서버의 공통 가드 문구 그대로.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { PublicationState } from '@neodb/api-client';
import { useApi, useMeData, useToday } from '../../context';
import { idemInProgress, idemOutcome, newIdemKey } from '../../lib/idempotency';
import { canNow } from '../../session/access';
import { actorRefused } from '../../session/actor';
import { identityEpochNow, useIdentityEpoch } from '../../session/sessionIdentity';
import { Dialog } from '../../shell/Dialog';
import { useToast } from '../../shell/Toast';
import { reasonError } from '../approvals/apprRules';
import { fmtAt } from '../audit/rows';
import { ListError, failText } from './fail';
import { openerOf, publicationKey, useActorCheck, useAuthExit, type Opener } from './publication';

const FAIL_HEAD = '공표하지 않았습니다';
const EMPTY = '직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다';

/** 보냈지만 결과가 확정되지 않은 공표(처리 중 · 응답 유실) — 확정될 때까지 이 본문 · 이 키로만 다시 보낸다 */
interface Sent {
  epoch: number;
  round: number;
  body: { why: string; targetHash: string };
  key: string;
}

export function PublishButton() {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMeData();
  const today = useToday();
  const loc = useLocation();
  const nav = useNavigate();
  const exit = useAuthExit();
  const can = canNow(me, 'dict.publish', today);
  const epoch = useIdentityEpoch();
  /** 열린 창 — 연 사람(by)과 함께. 계정 · 역할이 바뀌거나 권한이 없어지면 닫고 입력을 버린다(D-056) */
  const [st, setSt] = useState<{ s: PublicationState; by: Opener } | null>(null);
  const mine = !!st && can && st.by.epoch === epoch && st.by.uid === me.id;
  useEffect(() => {
    if (st && !mine) setSt(null);
  }, [st, mine]);
  /** 창을 닫았다 다시 열어도 이어지게 여기서 든다 */
  const [sent, setSent] = useState<Sent | null>(null);
  const reading = useRef(false);

  /** 지금 공표 상태를 읽는다 — 실패면 알리고 null */
  const read = async (): Promise<PublicationState | null> => {
    const at = identityEpochNow();
    const r = await api.call('publicationsGetState', {});
    if (at !== identityEpochNow()) return null; // 앞 계정의 응답
    if (r.ok) {
      qc.setQueryData(publicationKey(me.id), r.data);
      return r.data;
    }
    if (!exit(r)) toast(failText(new ListError(r.status, r.error)), 'danger');
    return null;
  };
  const open = async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const by = openerOf(me);
      const s = await read();
      if (s) setSt({ s, by });
    } finally {
      reading.current = false;
    }
  };

  // 사전 화면이 주소를 다시 쓰며 옛 해시를 되살릴 수 있어 위치가 바뀔 때마다 본다(read 중복은 reading이 막는다)
  useEffect(() => {
    if (loc.hash !== '#publish') return;
    void nav({ pathname: loc.pathname, search: loc.search, hash: '' }, { replace: true });
    if (can) void open();
  }, [loc]);

  if (!can) return null;
  return (
    <>
      <button className="btn" type="button" id="b-pub" onClick={() => void open()}>
        공표
      </button>
      {st && mine ? <PublishDialog state={st.s} by={st.by} sent={sent && sent.epoch === st.by.epoch && sent.round === st.s.round ? sent : null} setSent={setSent} setState={(s) => setSt({ s, by: st.by })} reread={read} onClose={() => setSt(null)} /> : null}
    </>
  );
}

interface DialogProps {
  state: PublicationState;
  by: Opener;
  sent: Sent | null;
  setSent: (s: Sent | null) => void;
  setState: (s: PublicationState) => void;
  reread: () => Promise<PublicationState | null>;
  onClose: () => void;
}

function PublishDialog({ state, by, sent, setSent, setState, reread, onClose }: DialogProps) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const exit = useAuthExit();
  const actorCheck = useActorCheck('dict.publish', FAIL_HEAD);
  const id = useId();
  const [why, setWhy] = useState(sent?.body.why ?? '');
  const [busy, setBusy] = useState(false);
  /** 보내기 시작할 때부터 결과가 확정될 때까지 사유를 잠근다 */
  const locked = busy || !!sent;
  const p = state.pending;
  const blocked = p.items ? reasonError(why) : EMPTY;
  const dim = !!blocked || busy;

  const run = async () => {
    if (dim) return;
    setBusy(true);
    try {
      const who = await actorCheck(by);
      if (who !== 'ok') {
        if (who === 'gone') onClose();
        return;
      }
      const one: Sent = sent ?? { epoch: by.epoch, round: state.round, body: { why: why.trim(), targetHash: p.targetHash }, key: newIdemKey() };
      setSent(one);
      const r = await api.call('publicationsCreate', { body: one.body, headers: { 'If-Match': String(one.round), 'Idempotency-Key': one.key } });
      if (by.epoch !== identityEpochNow()) return; // 기다리는 사이 계정이 바뀜 — 앞 계정의 결과를 알리지 않는다
      if (idemOutcome(r) === 'done') setSent(null);
      if (r.ok) {
        toast(`제정 ${r.data.round}차를 공표했습니다 — 기준 시각 ${fmtAt(r.data.at)} · 감사 로그와 변경 내역에 기록`, 'success');
        void qc.invalidateQueries({ queryKey: ['dict'] });
        onClose();
        return;
      }
      if (exit(r) || actorRefused(r)) return; // 행위자 거절은 셸이 다시 확인 · 안내
      const d = (r.error.detail ?? {}) as { reason?: string; state?: PublicationState };
      if (idemInProgress(r)) toast('공표를 처리하는 중입니다 — 잠시 뒤 [공표]를 다시 누르면 결과를 받습니다', 'info');
      else if (r.status === 409 && d.reason === 'round') {
        void qc.invalidateQueries({ queryKey: ['dict', 'publication'] });
        toast('그사이 다른 DA가 공표했습니다 — 새로고침 후 다시 확인하세요', 'danger');
      } else if (r.status === 409 && d.reason === 'targets' && d.state) {
        toast('확인한 뒤에 공표 대상이 바뀌었습니다(새 승인 반영) — 요약을 다시 보여 드립니다', 'danger');
        setWhy('');
        setState(d.state);
      } else if (r.status === 409 && d.reason === 'empty') {
        const s = await reread();
        if (s) setState(s);
      } else {
        toast(r.status === 403 ? r.error.message : failText(new ListError(r.status, r.error), idemOutcome(r) === 'unclear' ? '공표 결과를 확인하지 못했습니다' : FAIL_HEAD), 'danger');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      labelledBy={`${id}-t`}
      onClose={onClose}
      back={() => document.getElementById('b-pub')}
      head={<h3 id={`${id}-t`}>제정 {state.round + 1}차 공표</h3>}
      foot={
        <>
          {blocked ? (
            <span className="caption u-danger grow" id={`${id}-need`}>
              {blocked}
            </span>
          ) : null}
          <button className="btn" type="button" onClick={onClose}>
            취소
          </button>
          <button className={dim ? 'btn primary disabled' : 'btn primary'} type="button" id="pub-go" aria-disabled={dim || undefined} aria-describedby={blocked ? `${id}-need` : undefined} onClick={() => void run()}>
            공표
          </button>
        </>
      }
    >
      <div className="mline">
        <span>
          <b>{p.adds}</b>추가
        </span>
        <span>
          <b>{p.chgs}</b>변경
        </span>
        <span>
          <b>{p.rets}</b>사용 중지
        </span>
      </div>
      <div className="caption muted u-mt-8">
        직전 공표: 제정 {state.round}차 · {state.at ? fmtAt(state.at) : '—'} · {state.by ? (state.by.name ?? state.by.id) : '—'} — 그 뒤 승인된 <b>항목 {p.items}개</b>(변경 기록 {p.changes}건)가 대상입니다. 진행 중 신청은 포함하지 않습니다.{' '}
        <Link to="/dict-history?unpub=1">대상 목록 보기</Link>
      </div>
      <div className="field u-mt-12">
        <label htmlFor="pub-why">공표 사유 *</label>
        <textarea className="input" id="pub-why" rows={2} value={why} readOnly={locked} aria-invalid={!why.trim()} onChange={(e) => !locked && setWhy(e.target.value)} />
      </div>
      <div className="caption muted">결재 반영은 항목 버전만 올립니다. 공표는 기관 사전 차수를 올리고, 직전 공표 이후 승인된 항목의 제정차수를 갱신하며, 이 시각을 기준 시각으로 남깁니다. 되돌리지 않고 다음 공표로만 갱신합니다.</div>
    </Dialog>
  );
}
