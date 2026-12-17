/**
 * 입력 창 공용 — 목업 .overlay > .modal(m-head · m-body · m-foot), 01 디자인 가이드 §8.
 * 열면 처음 칸(focusId)에 포커스, 배경 inert(토스트 자리는 남김), Tab은 창 안에서, Esc · [취소]는 닫고 연 곳으로 포커스(BH-system-017 · 051).
 * 연 곳이 사라졌으면 backTo(선택자)로.
 */
import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { inertOutside, trapTab } from '../../shell/modal';

export function FormDialog(props: { id: string; title: string; focusId: string; backTo?: string; wide?: boolean; xwide?: boolean; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { focusId, backTo } = props;
  useLayoutEffect(() => {
    const a = document.activeElement;
    opener.current = a instanceof HTMLElement && a !== document.body && !boxRef.current?.contains(a) ? a : null;
    document.getElementById(focusId)?.focus();
    const release = inertOutside([boxRef.current, document.getElementById('toasts')]);
    return () => {
      release();
      const to = opener.current?.isConnected ? opener.current : backTo ? document.querySelector<HTMLElement>(backTo) : null;
      to?.focus();
    };
  }, [focusId, backTo]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      props.onClose();
      return;
    }
    trapTab(e, boxRef.current);
  };
  return (
    <div className="overlay open" id={props.id} ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={`${props.id}-t`} onKeyDown={onKey}>
      <div className={`modal${props.xwide ? ' xwide' : props.wide ? ' wide' : ''}`}>
        <div className="m-head">
          <h3 id={`${props.id}-t`}>{props.title}</h3>
        </div>
        <div className="m-body">{props.children}</div>
        <div className="m-foot">{props.foot}</div>
      </div>
    </div>
  );
}

