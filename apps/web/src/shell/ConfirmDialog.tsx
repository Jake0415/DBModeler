/**
 * 확인 창 — 01 디자인 가이드 §6.7 · §11.2 확인 창(제목 = 동작, 본문 = 대상 · 결과 · 영향, 버튼 = 구체적 동사). 목업 askConfirm.
 * 열리면 [취소]에 포커스(되돌릴 수 없는 쪽을 실수로 누르지 않게), Esc = 취소, 닫히면 연 곳으로 포커스를 돌려준다.
 */
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface ConfirmProps {
  title: string;
  body: ReactNode;
  ok: string;
  onOk: () => void;
  onCancel: () => void;
  danger?: boolean;
}

export function ConfirmDialog({ title, body, ok, onOk, onCancel, danger = true }: ConfirmProps) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => {
      if (back?.isConnected) back.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onCancel();
    }
  };
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby={`${id}-t`} onKeyDown={onKey}>
      <div className="modal">
        <div className="m-head">
          <h3 id={`${id}-t`}>{title}</h3>
        </div>
        <div className="m-body">{body}</div>
        <div className="m-foot">
          <button type="button" className="btn" ref={cancelRef} onClick={onCancel}>
            취소
          </button>
          <button type="button" className={`btn ${danger ? 'danger' : 'primary'}`} onClick={onOk}>
            {ok}
          </button>
        </div>
      </div>
    </div>
  );
}
