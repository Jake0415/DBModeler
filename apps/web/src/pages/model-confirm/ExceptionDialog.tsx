/**
 * ‘표준 예외로 유지’ 창(목업 model.html #mo-ex 186 ~ 188 · exr-go 1246줄 — BH-model-326 ~ 329 · 337 · 345).
 * 사유가 비면 [예외 기록] 비활성 · [취소] · Esc 닫힘 · 누르는 순간 이름으로 다시 찾아 기록(그사이 이름이 바뀌면 쓰지 않고 위험 토스트).
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { inertOutside, trapTab } from '../../shell/modal';

export interface ExceptionTarget {
  entityId: string;
  entityName: string;
  attrName: string;
}

export function ExceptionDialog({ target, onClose, onSave }: { target: ExceptionTarget; onClose: () => void; onSave: (why: string) => void }) {
  const [why, setWhy] = useState('');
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
  return (
    <div className="overlay open" id="mo-ex" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby="ex-t" onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id="ex-t">표준 예외로 유지</h3>
        </div>
        <div className="m-body">
          <div className="caption muted u-mb-8" id="ex-target">
            {target.entityName}.{target.attrName} — 표준이 아닌 이름을 그대로 두는 사유를 남깁니다. 확정 결재에서 DA가 검토합니다.
          </div>
          <div className="field">
            <label htmlFor="ex-why">사유 *</label>
            <textarea className="input" id="ex-why" rows={3} ref={fieldRef} value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="btn primary" id="exr-go" disabled={!why.trim()} onClick={() => why.trim() && onSave(why.trim())}>
            예외 기록
          </button>
        </div>
      </div>
    </div>
  );
}
