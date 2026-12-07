/**
 * 확정 신청 회수 창(목업 model.html #mo-wd 191 ~ 193 · wd-go 1526 ~ 1532줄 — BH-model-058 · 365 ~ 368).
 * 회수 = 신청자 본인만(15-rbac 29줄 — 판정은 서버). approvalsWithdraw(If-Match = 문서 rev, 202) → 알림 · 다시 읽기, 실패는 368 문구.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useApi } from '../../context';
import { inertOutside, trapTab } from '../../shell/modal';
import { useToast } from '../../shell/Toast';
import { withdrawOutcome } from './confirmRules';
import type { ConfirmCtl } from './useConfirmCtl';

export function WithdrawDialog({ ctl, docId, onClose }: { ctl: ConfirmCtl; docId: string; onClose: () => void }) {
  const api = useApi();
  const toast = useToast();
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
    const d = ctl.reviewDoc;
    if (busy || !why.trim() || !d) return;
    setBusy(true);
    try {
      const r = await api.call('approvalsWithdraw', { path: { id: docId }, body: { why: why.trim() }, headers: { 'If-Match': String(d.rev) } });
      const out = withdrawOutcome(r.ok ? { ok: true, status: r.status } : { ok: false, status: r.status, error: r.error }, docId);
      toast(out.text, out.ok ? 'info' : 'danger');
      onClose();
      await ctl.refresh();
    } finally {
      setBusy(false);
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
