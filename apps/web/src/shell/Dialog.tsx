/**
 * 대화 상자(모달) 공용 틀 — 목업 app.js wire()의 .overlay(3842 · 3875 ~ 3878줄) · 01 디자인 가이드 §8:
 * - 열면 창 안 첫 입력(없으면 첫 버튼)에 초점(BH-_shell-069)
 * - Tab · Shift+Tab은 창 안에서만 돈다(BH-_shell-068 — modal.ts trapTab), 배경은 inert
 * - Esc · [닫기] · X는 창을 닫고 창을 연 곳(열 때 초점이 있던 요소)으로 초점을 돌려준다(BH-_shell-067 · 048)
 * back = 돌려줄 곳을 따로 정할 때(메뉴 항목에서 열어 그 항목이 사라지는 경우 — 메뉴 단추)
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { inertOutside, trapTab } from './modal';

const FIRST_INPUT = 'textarea:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled])';

export function Dialog(props: {
  labelledBy: string;
  width?: number;
  onClose: () => void;
  back?: () => HTMLElement | null;
  bodyStyle?: React.CSSProperties;
  head: ReactNode;
  foot: ReactNode;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const backRef = useRef(props.back);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    const first = el?.querySelector<HTMLElement>(FIRST_INPUT) ?? el?.querySelector<HTMLElement>('button:not([disabled]), [href]');
    first?.focus();
    const release = inertOutside([el?.parentElement ?? null, document.getElementById('toasts')]);
    return () => {
      release();
      const to = backRef.current?.() ?? opener;
      if (to?.isConnected) to.focus();
    };
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      e.preventDefault();
      props.onClose();
      return;
    }
    trapTab(e, box.current);
  };
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby={props.labelledBy} onKeyDown={onKey}>
      <div className="modal" ref={box} style={props.width ? { width: props.width } : undefined}>
        <div className="m-head">{props.head}</div>
        <div className="m-body" style={props.bodyStyle}>
          {props.children}
        </div>
        <div className="m-foot">{props.foot}</div>
      </div>
    </div>
  );
}
