/**
 * 단추로 여는 메뉴 — 목업 [data-menu-btn] + .menu[data-auto] (app.css 4절 · app.js 2625~2627 · 2957~2960 · 3678):
 * - 단추 aria-expanded · aria-controls. 열면 첫 항목(.mi)에 초점, 닫힌 단추에서 ↓를 누르면 연다
 * - 열린 메뉴 안에서 ↓ ↑(끝에서 처음으로 돈다) · Home · End로 항목을 옮긴다
 * - Esc는 닫고 단추로 초점, 초점이 칸 밖으로 나가거나(Tab · focusout) 바깥을 누르면 닫는다
 */
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Reason } from './Reason';

/** 메뉴 항목 — 목업과 같은 .mi (구분선 .sep · 머리 .who는 건너뛴다) */
const ITEM = '.mi';
const MOVE_KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

/** disabled = 흐린 단추(지금만 못 함) — 눌러도 ↓를 눌러도 열리지 않는다 */
export function useDropMenu(disabled = false) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // 열면 첫 항목에 초점 (app.js 2626 · 3678)
    menu.current?.querySelector<HTMLElement>(ITEM)?.focus();
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (!open) return;
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
      return;
    }
    // 닫힌 단추에서 ↓ → 연다 (app.js 2958)
    if (e.key === 'ArrowDown' && !open && e.target === btn.current) {
      e.preventDefault();
      if (!disabled) setOpen(true);
      return;
    }
    // 열린 메뉴 안에서 ↓ ↑ Home End (app.js 2960)
    if (!open || !MOVE_KEYS.includes(e.key) || !menu.current?.contains(e.target as Node)) return;
    const items = [...menu.current.querySelectorAll<HTMLElement>(ITEM)];
    if (!items.length) return;
    e.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const i = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[i]!.focus();
  };
  // 초점이 칸 밖으로 나가면 닫는다 — 어디로 가는지 모르면(창 밖 등) 그대로 둔다 (app.js 2959)
  const onBlur = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (!open || !to || e.currentTarget.contains(to)) return;
    setOpen(false);
  };
  return { open, setOpen, wrap, btn, menu, onKeyDown, onBlur };
}

export function DropMenu(props: {
  label: ReactNode;
  /** 단추 이름(화면 낭독기) — label이 글자면 비워도 된다 */
  ariaLabel?: string;
  buttonClass: string;
  /** 단추 id(목업 #btn-user 등 — 창을 닫고 초점을 돌려줄 곳) */
  buttonId?: string;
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
  const dim = props.dimReason !== undefined;
  const m = useDropMenu(dim);
  return (
    <span className={props.wrapClass ?? 'tmw'} ref={m.wrap} onKeyDown={m.onKeyDown} onBlur={m.onBlur}>
      <button
        ref={m.btn}
        id={props.buttonId}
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
      <div ref={m.menu} className={`${props.menuClass ?? 'menu'}${m.open ? ' open' : ''}`} data-auto="" id={id} role={props.role} aria-label={props.menuLabel}>
        {m.open ? props.children(() => m.setOpen(false)) : null}
      </div>
    </span>
  );
}
