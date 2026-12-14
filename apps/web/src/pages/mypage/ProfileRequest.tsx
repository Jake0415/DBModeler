/**
 * 이름 · 부서 수정 요청(T-P4-203 · FB-11 · BH-mypage-074 ~ 076) — 목업 mypage.html 40(행) · 112 ~ 117(창) · 192 ~ 205줄.
 * 대기 중인 요청 = orgGetMyProfileRequest(없으면 204). 요청 중이면 [이름 · 부서 수정 요청]을 흐리게 + 이유(title).
 * 창 안 검사(myRules profileReqError) → orgCreateMyProfileRequest. 처리할 다른 Admin이 없으면(confirmers 0) 오류 알림(목업 205줄).
 * [요청 취소] = orgWithdrawMyProfileRequest(If-Match = 요청 rev) — 그사이 바뀌었으면(409) 서버 문구 + 다시 읽기.
 */
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PROFILE_REQUEST_LIMITS } from '@neodb/domain';
import { useApi, useMeData } from '../../context';
import { useIdempotency } from '../../lib/idempotency';
import { useToast } from '../../shell/Toast';
import { FormDialog } from '../system/FormDialog';
import { myKeys, useFail, useMyProfileRequest } from './myApi';
import { fmtReqAt, profileReqError, profileReqText } from './myRules';

const BUSY_WHY = '처리 중인 요청이 있습니다 — 취소한 뒤 다시 요청하세요';

function ProfDialog(p: { cur: { name: string; org: string }; onClose: () => void }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const fail = useFail();
  const idem = useIdempotency();
  const [v, setV] = useState({ name: p.cur.name, org: p.cur.org, why: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (busy) return;
    const e = profileReqError(v, p.cur);
    setErr(e);
    if (e) return;
    const body = { name: v.name.trim(), org: v.org.trim(), why: v.why.trim() };
    setBusy(true);
    const r = await api.call('orgCreateMyProfileRequest', { body, headers: { 'Idempotency-Key': idem.key(JSON.stringify(body)) } });
    idem.settle(r);
    setBusy(false);
    if (!r.ok) {
      if (r.status === 400 || r.status === 409) {
        if (r.status === 409) void qc.invalidateQueries({ queryKey: myKeys.prof(me.id) });
        return setErr(r.error.message);
      }
      return fail(r, '요청하지 않았습니다');
    }
    qc.setQueryData(myKeys.prof(me.id), r.data.request);
    p.onClose();
    toast(
      r.data.confirmers ? '관리자에게 이름 · 부서 수정을 요청했습니다 — 처리되면 알림으로 알려 드립니다' : '요청을 남겼지만 처리할 다른 관리자가 없습니다 — 관리자 지정이 필요합니다',
      r.data.confirmers ? 'success' : 'danger',
    );
  };
  const set = (k: 'name' | 'org' | 'why') => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <FormDialog
      id="mo-profreq"
      title="이름 · 부서 수정 요청"
      focusId="pr-name"
      backTo="#pr-open"
      onClose={p.onClose}
      foot={
        <>
          <button className="btn" type="button" onClick={p.onClose}>
            취소
          </button>
          <button className="btn primary" type="button" id="pr-go" aria-busy={busy || undefined} onClick={() => void send()}>
            요청
          </button>
        </>
      }
    >
      <div className="caption muted u-mb-8">관리자(Admin)가 승인하면 바뀝니다. 결재 문서 · 감사 기록에 남은 예전 이름은 그대로입니다.</div>
      <div className="field-row">
        <div className="field">
          <label htmlFor="pr-name">이름 *</label>
          <input className="input" id="pr-name" maxLength={PROFILE_REQUEST_LIMITS.name} value={v.name} onChange={set('name')} />
        </div>
        <div className="field">
          <label htmlFor="pr-org">부서명 *</label>
          <input className="input" id="pr-org" maxLength={PROFILE_REQUEST_LIMITS.org} value={v.org} onChange={set('org')} />
        </div>
      </div>
      <div className="field">
        <label htmlFor="pr-why">사유 *</label>
        <textarea className="input" id="pr-why" rows={2} maxLength={PROFILE_REQUEST_LIMITS.why} placeholder="예: 개명 · 부서 이동(인사 발령 11/20)" value={v.why} onChange={set('why')} />
      </div>
      <div className="caption u-danger" id="pr-err" role="alert">
        {err}
      </div>
    </FormDialog>
  );
}

/** ‘이름 · 부서 수정’ 행 — cur = 지금 이름 · 부서(내 계정) */
export function ProfileRequestRow({ cur }: { cur: { name: string; org: string } }) {
  const api = useApi();
  const me = useMeData();
  const qc = useQueryClient();
  const toast = useToast();
  const fail = useFail();
  const q = useMyProfileRequest();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const r0 = q.data ?? null;
  const cancel = async () => {
    if (!r0 || busy) return;
    setBusy(true);
    const r = await api.call('orgWithdrawMyProfileRequest', { query: { requestId: r0.id }, headers: { 'If-Match': String(r0.rev) } });
    setBusy(false);
    if (!r.ok) return fail(r, '요청을 취소하지 않았습니다', myKeys.prof(me.id));
    qc.setQueryData(myKeys.prof(me.id), null);
    toast('이름 · 부서 수정 요청을 취소했습니다', 'info');
  };
  const off = !q.isSuccess || !!r0;
  return (
    <div className="set-row">
      <div className="l">
        <b>이름 · 부서 수정</b>
        <span>관리자 승인</span>
      </div>
      <div>
        <div className="caption" id="pr-state">
          {r0 ? (
            <>
              <span className="badge b-info">요청 중</span> {profileReqText(r0)} · {fmtReqAt(r0.createdAt)} · 관리자 확인 대기{' '}
              <a
                href="#"
                id="pr-cancel"
                aria-disabled={busy || undefined}
                onClick={(e) => {
                  e.preventDefault();
                  void cancel();
                }}
              >
                요청 취소
              </a>
            </>
          ) : (
            '이름 · 부서는 관리자(Admin)가 승인해야 바뀝니다.'
          )}
        </div>
      </div>
      <div className="aside">
        <span>요청하면 처리 결과를 알림으로 알려 드립니다.</span>
        <button className="btn sm" type="button" id="pr-open" aria-haspopup="dialog" disabled={off} aria-disabled={off} title={r0 ? BUSY_WHY : undefined} onClick={() => setOpen(true)}>
          이름 · 부서 수정 요청
        </button>
      </div>
      {open && <ProfDialog cur={cur} onClose={() => setOpen(false)} />}
    </div>
  );
}
