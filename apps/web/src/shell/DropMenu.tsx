/**
 * 단추로 여는 메뉴 — 목업 [data-menu-btn] + .menu[data-auto] (app.css 4절 · app.js 메뉴 동작):
 * 단추 aria-expanded · aria-controls, Esc는 닫고 단추로 초점, 바깥을 누르면 닫는다.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Reason } from './Reason';

export function useDropMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    }
  };
  return { open, setOpen, wrap, btn, onKeyDown };
}

export function DropMenu(props: {
  label: ReactNode;
  /** 단추 이름(화면 낭독기) — label이 글자면 비워도 된다 */
  ariaLabel?: string;
  buttonClass: string;
  /** 감싸는 칸 — 기본 .tmw(메뉴가 단추 아래). 사용자 메뉴는 상단 바 기준이라 wrap-contents */
  wrapClass?: string;
  menuClass?: string;
  current?: boolean;
  role?: 'menu';
  menuLabel?: string;
  /** 지금만 못 할 때의 이유 — 흐리게 + aria-disabled, 열리지 않는다 (R-17) */
  dimReason?: string;
  children: (close: () => void) => ReactNode;
}) {
  const id = useId();
  const reasonId = `${id}-why`;
  const m = useDropMenu();
  const dim = props.dimReason !== undefined;
  return (
    <span className={props.wrapClass ?? 'tmw'} ref={m.wrap} onKeyDown={m.onKeyDown}>
      <button
        ref={m.btn}
        className={`${props.buttonClass}${props.current ? ' on' : ''}${dim ? ' dim' : ''}`}
        type="button"
        data-menu-btn=""
        aria-label={props.ariaLabel}
        aria-haspopup="true"
        aria-expanded={m.open}
        aria-controls={id}
        aria-current={props.current ? 'true' : undefined}
        aria-disabled={dim ? 'true' : undefined}
        aria-describedby={dim ? reasonId : undefined}
        title={props.dimReason}
        onClick={() => {
          if (!dim) m.setOpen(!m.open);
        }}
      >
        {props.label}
      </button>
      {dim && <Reason id={reasonId} text={props.dimReason!} />}
      <div className={`${props.menuClass ?? 'menu'}${m.open ? ' open' : ''}`} data-auto="" id={id} role={props.role} aria-label={props.menuLabel}>
        {m.open ? props.children(() => m.setOpen(false)) : null}
      </div>
    </span>
  );
}
