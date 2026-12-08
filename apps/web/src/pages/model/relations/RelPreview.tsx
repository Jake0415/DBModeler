/**
 * 관계 도구 미리보기 점선(목업 #preview 122줄 · 1833줄 — BH-model-191): 부모를 고른 뒤 포인터를 따라가는 점선(부모 상자 가운데 → 포인터).
 * 캔버스(#cv) 위에 겹쳐 그리고 포인터를 받지 않는다. 부모가 풀리면(자식 클릭 · Esc · 다른 도구) 사라진다.
 */
import { useEffect, useState } from 'react';
import { useRel } from './relStore';

/** 부모 상자 가운데 → 포인터(캔버스 안 좌표) */
export function previewPath(parent: { left: number; top: number; width: number; height: number }, cv: { left: number; top: number }, pointer: { x: number; y: number }): string {
  const ax = parent.left - cv.left + parent.width / 2, ay = parent.top - cv.top + parent.height / 2;
  return `M${ax},${ay} L${pointer.x - cv.left},${pointer.y - cv.top}`;
}

export function RelPreview() {
  const parent = useRel().parent;
  const [d, setD] = useState('');
  useEffect(() => {
    setD('');
    if (!parent) return;
    const move = (ev: PointerEvent) => {
      const cv = document.getElementById('cv'), n = document.getElementById(`n-${parent}`);
      if (!cv || !n) return setD('');
      setD(previewPath(n.getBoundingClientRect(), cv.getBoundingClientRect(), { x: ev.clientX, y: ev.clientY }));
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [parent]);
  if (!parent || !d) return null;
  return (
    <svg id="rel-preview" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 8, overflow: 'visible' }}>
      <path id="preview" d={d} fill="none" stroke="var(--info)" strokeWidth={1.5} strokeDasharray="4 3" />
    </svg>
  );
}
