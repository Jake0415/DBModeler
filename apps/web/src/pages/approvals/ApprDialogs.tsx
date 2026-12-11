/**
 * 결재 창 — 목업 approvals.html 139 ~ 168줄: 자기 승인 MO-22(#mo-self) · 승인 MO-24(#mo-apr) · 반려 MO-23(#mo-reject) · 회수 MO-25(#mo-wd).
 * 필수 칸(data-needs)이 비면 확인 버튼이 흐려지고(aria-disabled) 이유 문구가 보인다(BH-approvals-106 · 126 · 128).
 * 열면 첫 칸(승인 창은 제목)에 포커스, 취소 · Esc는 닫고 연 버튼으로 포커스를 돌려준다(BH-approvals-104). 바깥은 inert.
 * MO-26(변경 비교)은 모델 확정 문서 전용 — 모델 문서는 601 · 603 몫이라 이 작업에서 그리지 않는다.
 */
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { inertOutside, trapTab } from '../../shell/modal';
import { Icon } from '../../shell/icons';
import { reasonError } from './apprRules';

interface ModalProps {
  id: string;
  title: string;
  /** 승인 창은 제목에, 나머지는 사유 칸에 포커스(목업 758줄) */
  focusTitle?: boolean;
  children: (focusRef: React.RefObject<HTMLTextAreaElement | null>) => ReactNode;
  ok: string;
  okClass: string;
  /** 필수 칸 오류(null = 통과) */
  blocked: string | null;
  busy: boolean;
  onOk: () => void;
  onClose: () => void;
}

function ApprModal({ id, title, focusTitle, children, ok, okClass, blocked, busy, onOk, onClose }: ModalProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const hid = useId();
  useLayoutEffect(() => {
    const a = document.activeElement;
    const opener = a instanceof HTMLElement && a !== document.body ? a : null;
    if (focusTitle) titleRef.current?.focus();
    else fieldRef.current?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      if (opener?.isConnected) opener.focus();
    };
  }, [focusTitle]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  const dim = !!blocked || busy;
  return (
    <div className="overlay open" id={id} ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${hid}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${hid}-t`} ref={titleRef} tabIndex={-1}>
            {title}
          </h3>
        </div>
        <div className="m-body">{children(fieldRef)}</div>
        <div className="m-foot">
          {blocked && (
            <span className="caption u-danger grow" id={`${hid}-need`}>
              {blocked}
            </span>
          )}
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button
            type="button"
            className={`btn ${okClass}`}
            aria-disabled={dim || undefined}
            aria-describedby={blocked ? `${hid}-need` : undefined}
            aria-busy={busy || undefined}
            onClick={() => {
              if (!dim) onOk();
            }}
          >
            {ok}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 진행 중인 연결 용어 신청 확인 체크(모델 확정 — 목업 152 · 755줄). 창을 열 때마다 해제된 채(창이 새로 그려진다) */
function AckBox({ id, text, on, set }: { id: string; text: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex caption u-mt-8" id={`${id}-w`}>
      <input type="checkbox" id={id} checked={on} onChange={(e) => set(e.target.checked)} /> <span id={`${id}-t`}>{text}</span>
    </label>
  );
}

/** MO-24 승인 — 의견 선택(이력에 남음) */
export function ApproveDialog(p: { docId: string; title: string; summary: string; ack?: string; busy: boolean; onOk: (why: string, acked: boolean) => void; onClose: () => void }) {
  const [note, setNote] = useState('');
  const [acked, setAcked] = useState(false);
  const err = note.trim() ? reasonError(note) : null;
  return (
    <ApprModal id="mo-apr" title="승인" focusTitle ok="승인" okClass="primary" blocked={err} busy={p.busy} onOk={() => p.onOk(note.trim(), acked)} onClose={p.onClose}>
      {(ref) => (
        <>
          <div id="apr-sum" className="caption u-mb-8">
            <b>{p.docId}</b> {p.title}
            <br />
            {p.summary}
          </div>
          <div className="field">
            <label htmlFor="apr-note">
              승인 의견 <span className="faint">선택 · 이력에 남습니다</span>
            </label>
            <textarea className="input" id="apr-note" rows={2} ref={ref} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {p.ack && <AckBox id="apr-ack" text={p.ack} on={acked} set={setAcked} />}
        </>
      )}
    </ApprModal>
  );
}

/** MO-22 자기 승인 — 사유 필수(1 ~ 1,000자) */
export function SelfDialog(p: { stepText: string; ack?: string; busy: boolean; onOk: (why: string, acked: boolean) => void; onClose: () => void }) {
  const [why, setWhy] = useState('');
  const [acked, setAcked] = useState(false);
  return (
    <ApprModal id="mo-self" title="자기 승인" ok="사유 남기고 승인" okClass="primary" blocked={reasonError(why)} busy={p.busy} onOk={() => p.onOk(why.trim(), acked)} onClose={p.onClose}>
      {(ref) => (
        <>
          <div className="banner u-mb-12">
            <Icon name="info" />
            <div>
              본인이 신청한 문서를 <b id="self-step">{p.stepText}</b> 단계에서 승인합니다. 사유는 결재 이력과 감사 로그에 <b>‘자기 승인’</b>으로 남습니다.
            </div>
          </div>
          <div className="field">
            <label htmlFor="self-why">자기 승인 사유 *</label>
            <textarea className="input" id="self-why" rows={3} aria-invalid={!!reasonError(why)} ref={ref} value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
          {p.ack && <AckBox id="self-ack" text={p.ack} on={acked} set={setAcked} />}
        </>
      )}
    </ApprModal>
  );
}

/** MO-23 반려 — 의견 필수. prefill = 모든 항목 반려일 때 항목 사유(고칠 수 있음, BH-approvals-096) */
export function RejectDialog(p: { docId: string; prefill?: string; busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [why, setWhy] = useState(p.prefill ?? '');
  return (
    <ApprModal id="mo-reject" title={`반려 · ${p.docId}`} ok="반려" okClass="danger" blocked={reasonError(why, '반려 의견을 입력해야 합니다')} busy={p.busy} onOk={() => p.onOk(why.trim())} onClose={p.onClose}>
      {(ref) => (
        <div className="field">
          <label htmlFor="rej-why">
            반려 의견 * <span className="faint">신청자에게 앱 알림으로 전달됩니다</span>
          </label>
          <textarea className="input" id="rej-why" rows={3} placeholder="보완할 내용을 적어 주세요" aria-invalid={!!reasonError(why)} ref={ref} value={why} onChange={(e) => setWhy(e.target.value)} />
        </div>
      )}
    </ApprModal>
  );
}

/** MO-25 회수 — 사유 필수(신청자만 — 버튼은 서버 actions.withdraw) */
export function WithdrawDialog(p: { docId: string; busy: boolean; onOk: (why: string) => void; onClose: () => void }) {
  const [why, setWhy] = useState('');
  return (
    <ApprModal id="mo-wd" title={`회수 · ${p.docId}`} ok="회수" okClass="" blocked={reasonError(why)} busy={p.busy} onOk={() => p.onOk(why.trim())} onClose={p.onClose}>
      {(ref) => (
        <>
          <div className="caption muted u-mb-8">회수하면 결재가 취소되고, 모델 확정이면 업무 영역 잠금이 풀려 다시 편집할 수 있습니다.</div>
          <div className="field">
            <label htmlFor="wd-why">회수 사유 *</label>
            <textarea className="input" id="wd-why" rows={2} aria-invalid={!!reasonError(why)} ref={ref} value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
        </>
      )}
    </ApprModal>
  );
}
