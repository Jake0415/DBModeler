/** 사전 머리 [⋯ 더 보기] — 목업 dictionary.html 55 ~ 56줄(BH-dictionary-020). 바깥 클릭 · Esc(버튼으로 포커스)로 닫힌다. */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../../shell/icons';

const ITEMS = [
  ['/excel-import', 'upload', '사전 엑셀 일괄'],
  ['/dict-history', 'history', '변경 내역'],
  ['/uploads', 'upload', '업로드 이력'],
] as const;

export function MoreMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <span className="u-rel" ref={wrap}>
      <button ref={btn} className="btn u-w-32 u-p-0 u-jc-c" type="button" aria-haspopup="true" aria-expanded={open} aria-label="더 보기" onClick={() => setOpen((o) => !o)}>
        <Icon name="more" />
      </button>
      <div className={`menu u-w-200${open ? ' open' : ''}`} id="more-menu" role="menu" hidden={!open}>
        {ITEMS.map(([to, icon, label]) => (
          <Link key={to} className="mi" role="menuitem" to={to}>
            <Icon name={icon} />
            {label}
          </Link>
        ))}
      </div>
    </span>
  );
}
