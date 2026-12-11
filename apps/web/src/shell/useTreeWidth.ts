/**
 * 모델 트리 폭(T-P3-706) — 목업 app.js 3506 ~ 3527. 손잡이 끌기 · ← →(16px) · 두 번 클릭(기본 폭).
 * 240px부터, 모델 계열은 캔버스 760px을 남기는 폭까지 · 홈 · 시스템 홈은 400px까지. 사용자가 고른 폭은 사용자마다 저장한다.
 * 모델 계열에서 캔버스 760 + 트리 240이 들어가지 않으면(오른쪽 패널이 열림 등) onNoRoom — 트리가 먼저 접힌다(기억하지 않음).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MIN_TREE, fitTree, maxTreeW, readTree, saveTree, treeBaseW } from './treeStore';

const appEl = () => document.getElementById('app');
const panelsW = () => [...document.querySelectorAll('.rpanel.open')].reduce((n, p) => n + p.getBoundingClientRect().width, 0);

export function useTreeWidth(o: { uid: string; min: boolean; model: boolean; onNoRoom: () => void }) {
  const { uid, min, model } = o;
  const noRoom = useRef(o.onNoRoom);
  noRoom.current = o.onNoRoom;
  /** 지금 폭(화면에 쓴 값) */
  const cur = useRef(0);
  /** 손잡이를 끄는 중 — 저장된 폭으로 되돌리지 않는다 */
  const dragging = useRef(false);
  const [aria, setAria] = useState({ now: 0, max: 400 });
  const put = useCallback(
    (want: number) => {
      const app = appEl();
      // 배치가 없는 환경(clientWidth 0)에서는 정하지 않는다
      if (!app || !app.clientWidth) return;
      const panels = model ? panelsW() : 0;
      const w = fitTree({ w: want, app: app.clientWidth, panels, model });
      if (w === null) return noRoom.current();
      const max = maxTreeW(app.clientWidth, panels, model);
      cur.current = w;
      app.style.setProperty('--nav', `${w}px`);
      setAria((a) => (a.now === w && a.max === max ? a : { now: w, max }));
    },
    [model],
  );
  const fit = useCallback(() => {
    const s = readTree(uid);
    put(s.manual && s.w ? s.w : treeBaseW(window.innerWidth));
  }, [uid, put]);

  useLayoutEffect(() => {
    if (min) {
      appEl()?.style.removeProperty('--nav');
      return;
    }
    fit();
    let raf = 0;
    let panels = panelsW();
    const later = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        panels = panelsW();
        if (!dragging.current) fit();
      });
    };
    window.addEventListener('resize', later);
    // 오른쪽 패널이 열리고 닫히면(모델 계열) 남는 폭이 달라진다 — 패널 폭이 실제로 바뀐 때만(캔버스가 다시 그려질 때마다가 아니라)
    const main = model ? document.getElementById('content') : null;
    const mo = main ? new MutationObserver((ms) => ms.some((m) => m.type === 'childList' || (m.target as Element).classList?.contains('rpanel')) && panelsW() !== panels && later()) : null;
    mo?.observe(main!, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', later);
      mo?.disconnect();
    };
  }, [min, model, fit]);
  useEffect(
    () => () => {
      appEl()?.style.removeProperty('--nav');
    },
    [],
  );

  const keep = () => saveTree(uid, { manual: true, w: cur.current });
  return {
    aria: { 'aria-valuenow': aria.now, 'aria-valuemin': MIN_TREE, 'aria-valuemax': aria.max },
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (min || e.button !== 0) return;
      e.preventDefault();
      const el = e.currentTarget;
      el.setPointerCapture?.(e.pointerId);
      const x0 = e.clientX,
        w0 = cur.current;
      let moved = false;
      dragging.current = true;
      const mv = (ev: globalThis.PointerEvent) => {
        moved = moved || ev.clientX !== x0;
        if (moved) put(w0 + ev.clientX - x0);
      };
      const up = () => {
        el.removeEventListener('pointermove', mv);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        dragging.current = false;
        if (moved) keep();
      };
      el.addEventListener('pointermove', mv);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    },
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      put(cur.current + (e.key === 'ArrowRight' ? 16 : -16));
      keep();
    },
    /** 기본 폭으로 — 바뀐 폭을 돌려준다 */
    reset: (): number => {
      saveTree(uid, { manual: false, w: 0 });
      fit();
      return cur.current;
    },
  };
}
