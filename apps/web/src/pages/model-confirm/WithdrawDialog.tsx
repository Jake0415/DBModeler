/**
 * 확정 신청 회수 창(목업 model.html #mo-wd 191 ~ 193 · wd-go 1526 ~ 1532줄 — BH-model-058 · 365 ~ 368).
 * 회수 = 신청자 본인만(15-rbac 29줄 — 판정은 서버). approvalsWithdraw(If-Match = 문서 rev, 202) → 알림 · 다시 읽기, 실패는 368 문구.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useApi } from '../../context';
import { inertOutside, trapTab } from '../../shell/modal';
import { useToast } from '../../shell/Toast';
import { useQueryClient } from '@tanstack/react-query';
import { withdrawOutcome } from './confirmRules';
import { useRequestToken } from './requestToken';
import { versionsKey } from './useConfirmCtl';

/** 연 시점의 대상 — 열린 뒤 화면 상태가 바뀌어도 이 문서 · rev로 보낸다(서버가 rev로 막는다) */
export interface WithdrawTarget {
  areaId: string;
  docId: string;
  rev: number;
}

export function WithdrawDialog({ target, onClose }: { target: WithdrawTarget; onClose: () => void }) {
  const { docId } = target;
  const api = useApi();
  const toast = useToast();
  const qc = useQueryClient();
  const token = useRequestToken();
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const a = document.activeElement;
    const opener = a instanceof HTMLElement && a !== document.body ? a : null;
    fieldRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (opener?.isConnected) opener.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const go = async () => {
    if (busy || !why.trim()) return;
    // R1-01: 이 창의 요청 토큰 — 창을 닫거나(다시 열면 새 창) 사라지면 무효화, 늦은 응답은 이 창 밖에 효과를 내지 않는다
    // R2-01: 보낸 회수는 끊지 않는다 — 응답(성공 · 실패 · 예외)을 받은 뒤에만 그 영역 버전 목록을 다시 읽는다
    const ticket = token.start();
    const settleStale = () => void qc.invalidateQueries({ queryKey: versionsKey(target.areaId), refetchType: 'all' });
    setBusy(true);
    try {
      let r: Awaited<ReturnType<typeof api.call<'approvalsWithdraw'>>>;
      try {
        r = await api.call('approvalsWithdraw', { path: { id: docId }, body: { why: why.trim() }, headers: { 'If-Match': String(target.rev) } });
      } catch (e) {
        if (!ticket.current()) return settleStale();
        throw e;
      }
      if (!ticket.current()) return settleStale();
      const out = withdrawOutcome(r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status, error: r.error }, docId);
      if (!out.quiet) toast(out.text, out.ok ? 'info' : 'danger'); // quiet = 행위자 거절(셸이 안내)
      onClose();
      await qc.invalidateQueries({ queryKey: versionsKey(target.areaId), refetchType: 'all' });
    } finally {
      if (ticket.current()) setBusy(false);
    }
  };
  const dim = !why.trim() || busy;
  return (
    <div className="overlay open" id="mo-wd" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="wd-t" onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id="wd-t">확정 신청 회수 · {docId}</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8" id="wd-desc">
            {docId} 결재가 취소되고, 이 업무 영역의 잠금이 풀려 모든 접속자가 다시 편집할 수 있습니다.
          </div>
          <div className="field">
            <label htmlFor="wd-why">회수 사유 *</label>
            <textarea className="input" id="wd-why" rows={2} ref={fieldRef} value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="wd-go" disabled={dim} aria-busy={busy || undefined} onClick={() => void go()}>
            회수
          </button>
        </div>
      </div>
    </div>
  );
}
