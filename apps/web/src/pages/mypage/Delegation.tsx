/**
 * 결재 위임(T-P4-203 · BH-mypage-023 ~ 030) — 목업 mypage.html 48(행) · 297 ~ 311줄. 서버 T-P4-202 iamGet/Set/EndMyDelegation.
 * - DA · 기관 담당자가 아니면(서버 canDelegate — rules canDelegate) 행을 숨긴다.
 * - 대리인 후보 = 서버 candidates(rules delegCandidates — 같은 결재 역할 · 내부 · 활성 · 임시 비밀번호 아님 · 조회 범위, D-144 ②). 없으면 경고.
 * - [위임 저장] = 바로 적용(저장 막대와 상관없음). 보내기 전 빈 값 · 기간 검사(myRules delegClientDeny), 서버 거절은 목업 문구(delegFailText) —
 *   후보가 아니게 됐으면(not_candidate) 목록을 다시 읽는다. 성공하면 상태 줄 ‘위임 중’ · ‘예약’ + [위임 종료].
 * - [위임 종료] = iamEndMyDelegation(delegationId · If-Match = rev).
 * primary = 저장 막대가 떠 있지 않을 때만(목업 306줄 — 화면에 primary 하나).
 */
import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { MyDelegationState } from '@neodb/api-client';
import { DELEG_DENY_TEXT, DELEG_ENDED_TOAST, DELEG_NO_CANDIDATE, DELEG_STATE_LABEL, ROLE_NAME, delegSavedToast } from '@neodb/domain';
import { useApi, useMeData, useToday } from '../../context';
import { actorRefused } from '../../session/actor';
import { useToast } from '../../shell/Toast';
import { myKeys, useFail, useMyDelegation } from './myApi';
import { delegClientDeny, delegFailText } from './myRules';

function DelegForm({ st, barOn }: { st: MyDelegationState; barOn: boolean }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const fail = useFail();
  const today = useToday();
  const cur = st.current;
  const first = () => cur?.to ?? st.candidates[0]?.id ?? '';
  const [to, setTo] = useState(first);
  const [from, setFrom] = useState(cur?.from ?? today);
  const [until, setUntil] = useState(cur?.until ?? '');
  const [busy, setBusy] = useState(false);
  // 후보 목록이 바뀌어 고른 사람이 없어지면 첫 후보로(목업 draw — 다시 그림)
  useEffect(() => {
    if (to && !st.candidates.some((c) => c.id === to)) setTo(st.candidates[0]?.id ?? '');
  }, [st.candidates, to]);
  const key = myKeys.deleg(me.id);
  const save = async () => {
    if (busy) return;
    const b = { to, from, until };
    if (delegClientDeny(b)) return toast(DELEG_DENY_TEXT.bad_period, 'danger');
    setBusy(true);
    const r = await api.call('iamSetMyDelegation', { body: b });
    setBusy(false);
    if (r.ok) {
      qc.setQueryData(key, r.data);
      const name = r.data.current?.toName ?? st.candidates.find((c) => c.id === to)?.name ?? to;
      return toast(delegSavedToast(name, from, until), 'success');
    }
    if (actorRefused(r) || r.status === 401 || r.status >= 500 || r.status === 0) return fail(r, '저장하지 않았습니다');
    const f = delegFailText(r.error);
    if (f.reload) void qc.invalidateQueries({ queryKey: key });
    toast(f.text, 'danger');
  };
  const end = async () => {
    if (!cur || busy) return;
    setBusy(true);
    const r = await api.call('iamEndMyDelegation', { query: { delegationId: cur.id }, headers: { 'If-Match': String(cur.rev) } });
    setBusy(false);
    if (!r.ok) return fail(r, '위임을 끝내지 않았습니다', key);
    qc.setQueryData(key, r.data);
    setUntil('');
    toast(DELEG_ENDED_TOAST, 'info');
  };
  return (
    <div id="p-deleg">
      {cur && (
        <div className="u-mb-8" id="dg-state">
          <span className="badge">{DELEG_STATE_LABEL[cur.state]}</span> {cur.toName} · <span className="mono">{`${cur.from} ~ ${cur.until}`}</span>{' '}
          <button className="btn sm ghost" type="button" id="dg-end" disabled={busy} onClick={() => void end()}>
            위임 종료
          </button>
        </div>
      )}
      {!st.candidates.length && <div className="caption u-warning u-mb-8">{DELEG_NO_CANDIDATE}</div>}
      <div className="field-row">
        <div className="field">
          <label htmlFor="dg-to">대리인</label>
          <select className="input" id="dg-to" value={to} onChange={(e) => setTo(e.target.value)}>
            {st.candidates.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {u.roles.map((r) => ROLE_NAME[r]).join('·') || '조회만'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dg-from">시작일</label>
          <input className="input mono" type="date" id="dg-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="dg-until">종료일</label>
          <input className="input mono" type="date" id="dg-until" value={until} onChange={(e) => setUntil(e.target.value)} />
        </div>
      </div>
      <div className="flex u-mt-8">
        <button className={`btn sm${barOn ? '' : ' primary'}`} type="button" id="dg-save" data-now aria-busy={busy || undefined} onClick={() => void save()}>
          위임 저장
        </button>{' '}
        <span className="now-tag">바로 적용</span>
        <span className="caption muted u-ml-8">저장하면 시작일부터 위임됩니다 — 아래 저장 막대와 상관없습니다</span>
      </div>
    </div>
  );
}

/** ‘결재 위임’ 행 — can = 내 계정의 canDelegate(모르면 숨김) */
export function DelegationRow({ can, barOn }: { can: boolean; barOn: boolean }) {
  const q = useMyDelegation(can);
  if (!can || (q.data && !q.data.canDelegate)) return null;
  return (
    <div className="set-row" id="dg-row">
      <div className="l">
        <b>결재 위임</b>
        <span>부재 중 대리</span>
      </div>
      {q.data ? <DelegForm st={q.data} barOn={barOn} /> : <div id="p-deleg" aria-busy="true" />}
      <div className="aside">
        <span>기간 동안 대리인이 내 차례의 결재를 처리합니다. 이력에 ‘대리(원 담당자)’로 남습니다.</span>
        <span>대리인은 자기 신청을 대리 승인할 수 없고, 다시 위임할 수 없습니다.</span>
        <span>대리인은 나와 같은 결재 역할(DA · 기관 담당자)을 가진 내부 사용자만 고를 수 있습니다.</span>
      </div>
    </div>
  );
}
