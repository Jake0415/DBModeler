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
import { useIdempotency } from '../../lib/idempotency';
import { canNow } from '../../session/access';
import { actorRefused } from '../../session/actor';
import { Dialog } from '../../shell/Dialog';
import { useToast } from '../../shell/Toast';
import { reasonError } from '../approvals/apprRules';
import { fmtAt } from '../audit/rows';
import { ListError, failText } from './fail';
import { publicationKey, useAuthExit, useSameActor } from './publication';

const EMPTY = '직전 공표 이후 승인된 변경이 없어 공표할 수 없습니다';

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
  const [st, setSt] = useState<PublicationState | null>(null);
  const reading = useRef(false);

  /** 지금 공표 상태를 읽는다 — 실패면 알리고 null */
  const read = async (): Promise<PublicationState | null> => {
    const r = await api.call('publicationsGetState', {});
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
      const s = await read();
      if (s) setSt(s);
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
      {st ? <PublishDialog state={st} setState={setSt} reread={read} onClose={() => setSt(null)} /> : null}
    </>
  );
}

function PublishDialog({ state, setState, reread, onClose }: { state: PublicationState; setState: (s: PublicationState) => void; reread: () => Promise<PublicationState | null>; onClose: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const toast = useToast();
  const exit = useAuthExit();
  const sameActor = useSameActor();
  const idem = useIdempotency();
  const id = useId();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const p = state.pending;
  const blocked = p.items ? reasonError(why) : EMPTY;
  const dim = !!blocked || busy;

  const run = async () => {
    if (dim) return;
    setBusy(true);
    try {
      if (!(await sameActor())) return;
      const body = { why: why.trim(), targetHash: p.targetHash };
      const key = idem.key(JSON.stringify([state.round, body]));
      const r = await api.call('publicationsCreate', { body, headers: { 'If-Match': String(state.round), 'Idempotency-Key': key } });
      idem.settle(r);
      if (r.ok) {
        toast(`제정 ${r.data.round}차를 공표했습니다 — 기준 시각 ${fmtAt(r.data.at)} · 감사 로그와 변경 내역에 기록`, 'success');
        void qc.invalidateQueries({ queryKey: ['dict'] });
        onClose();
        return;
      }
      if (exit(r) || actorRefused(r)) return; // 행위자 거절은 셸이 다시 확인 · 안내
      const d = (r.error.detail ?? {}) as { reason?: string; state?: PublicationState };
      if (r.status === 409 && d.reason === 'round') {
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
        toast(r.status === 403 ? r.error.message : failText(new ListError(r.status, r.error), '공표하지 않았습니다'), 'danger');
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
        <textarea className="input" id="pub-why" rows={2} value={why} aria-invalid={!why.trim()} onChange={(e) => setWhy(e.target.value)} />
      </div>
      <div className="caption muted">결재 반영은 항목 버전만 올립니다. 공표는 기관 사전 차수를 올리고, 직전 공표 이후 승인된 항목의 제정차수를 갱신하며, 이 시각을 기준 시각으로 남깁니다. 되돌리지 않고 다음 공표로만 갱신합니다.</div>
    </Dialog>
  );
}
