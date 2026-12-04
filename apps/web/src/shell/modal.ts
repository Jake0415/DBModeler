/**
 * 모달 공용 — 디자인 가이드 §8(키보드 · 초점). 창이 열린 동안 배경을 조작할 수 없게(inert) 하고, Tab 초점을 창 안에 가둔다.
 */
import type { KeyboardEvent } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * keep(창 · 토스트 자리)과 그 조상을 뺀 나머지를 inert로 — body부터 keep 쪽 가지만 따라 내려가며 옆 가지를 막는다.
 * 돌려주는 함수를 부르면 이 함수가 붙인 inert만 뗀다.
 */
export function inertOutside(keep: readonly (Element | null)[]): () => void {
  const kept = keep.filter((k): k is Element => !!k);
  const marked: Element[] = [];
  const walk = (el: Element) => {
    for (const c of [...el.children]) {
      if (kept.includes(c)) continue;
      if (kept.some((k) => c.contains(k))) walk(c);
      else if (!c.hasAttribute('inert') && c.tagName !== 'SCRIPT') {
        c.setAttribute('inert', '');
        marked.push(c);
      }
    }
  };
  walk(document.body);
  return () => {
    for (const el of marked) el.removeAttribute('inert');
  };
}

/** Tab · Shift+Tab을 box 안에서 돌린다(처음 ↔ 끝). 처리했으면 true */
export function trapTab(e: KeyboardEvent, box: HTMLElement | null): boolean {
  if (e.key !== 'Tab' || !box) return false;
  const els = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
  if (!els.length) return false;
  const first = els[0]!;
  const last = els[els.length - 1]!;
  const at = document.activeElement;
  const inside = at instanceof Node && box.contains(at);
  if (e.shiftKey && (at === first || !inside)) {
    e.preventDefault();
    last.focus();
    return true;
  }
  if (!e.shiftKey && (at === last || !inside)) {
    e.preventDefault();
    first.focus();
    return true;
  }
  return false;
}
