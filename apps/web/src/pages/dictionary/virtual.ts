// T-P2-103d 사전 목록 창 가상화 — 화면에 보이는 행 + 위아래 여유분만 DOM에 그린다(03-test-plan §3-1 · 23 §6 #3 그리는 행 약 40개).
// 행 높이는 표 행 높이(--row, 디자인 가이드 §표 — 밀도 촘촘 32 · 기본 36 · 넓게 44) 고정이라 그린 행 하나를 재서 쓴다.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** 위아래 여유 행 수 */
export const OVERSCAN = 8;
/** 화면 높이를 아직 모를 때(배치 전) 쓰는 높이 */
export const FALLBACK_VIEW = 900;
/** 행을 아직 재지 못했을 때 — 디자인 가이드 표 행 기본 36px */
export const FALLBACK_ROW = 36;

export interface Win {
  start: number;
  end: number;
}

/** 몸통 위에서 top(px)만큼 내려온 화면(높이 viewH)에 그릴 행 구간 [start, end) */
export function windowRange(n: number, rowH: number, top: number, viewH: number, overscan = OVERSCAN): Win {
  if (n <= 0) return { start: 0, end: 0 };
  const h = viewH > 0 ? viewH : FALLBACK_VIEW;
  const t = Math.max(0, top);
  const span = Math.ceil(h / rowH) + overscan * 2;
  let start = Math.max(0, Math.floor(t / rowH) - overscan);
  if (start >= n) start = Math.max(0, n - span);
  const end = Math.min(n, Math.ceil((t + h) / rowH) + overscan);
  return { start, end: Math.max(start, end) };
}

/** i번째 행을 보이게 할 scrollTop — 이미 보이면 null. 고정 머리 행(headH)이 가리는 위쪽은 보이지 않는 것으로 친다 */
export function scrollFor(i: number, rowH: number, bodyTop: number, scrollTop: number, viewH: number, headH: number): number | null {
  if (viewH <= 0) return null;
  const top = bodyTop + i * rowH;
  if (top < scrollTop + headH) return top - headH;
  if (top + rowH > scrollTop + viewH) return top + rowH - viewH;
  return null;
}

/** 그릴 차례 — 여유 칸(pad, 행 수) 또는 행 번호. 첫 여유 칸은 vpad-t, 끝 여유 칸은 vpad-b, 고정 행 사이는 vpad-m */
export type Seg = { pad: number; cls: 'vpad-t' | 'vpad-m' | 'vpad-b' } | { row: number };

/** 창 [start, end)에 고정 행(pin — 포커스가 있는 행)을 더해 여유 칸과 행을 차례로 */
export function segments(n: number, start: number, end: number, pin: number | null): Seg[] {
  const idx: number[] = [];
  if (pin !== null && pin >= 0 && pin < n && pin < start) idx.push(pin);
  for (let i = start; i < Math.min(end, n); i++) idx.push(i);
  if (pin !== null && pin >= 0 && pin < n && pin >= end) idx.push(pin);
  const out: Seg[] = [];
  let prev = 0;
  for (const i of idx) {
    if (i > prev) out.push({ pad: i - prev, cls: prev === 0 ? 'vpad-t' : 'vpad-m' });
    out.push({ row: i });
    prev = i + 1;
  }
  if (n > prev) out.push({ pad: n - prev, cls: 'vpad-b' });
  return out;
}

/**
 * 스크롤 상자(scrollRef, position:relative) 안 표 몸통(bodyRef)의 n행 중 그릴 구간.
 * reveal(i, focus)는 i번째 행이 보이도록 스크롤하고(창 밖이면 그 행을 그려) 필요하면 포커스를 옮긴다.
 * 포커스가 있는 행(행 · 체크 칸)은 마우스 · 스크롤 막대로 창 밖에 나가도 DOM에 남긴다(TP2103d-01 — 포커스가 body로 빠지지 않게).
 * keyOf(i)는 i번째 행의 키 — 목록이 바뀌어 같은 번호에 다른 행이 오면 고정을 푼다.
 */
export function useVirtualRows(n: number, scrollRef: RefObject<HTMLElement | null>, bodyRef: RefObject<HTMLElement | null>, keyOf: (i: number) => string | undefined) {
  const [win, setWin] = useState<Win>({ start: 0, end: 0 });
  const [rowHState, setRowH] = useState(FALLBACK_ROW);
  const rowH = useRef(FALLBACK_ROW);
  const nRef = useRef(n);
  nRef.current = n;
  const pending = useRef<number | null>(null);
  const [active, setActive] = useState<{ idx: number; key: string } | null>(null);

  const geom = useCallback(() => {
    const sc = scrollRef.current;
    const body = bodyRef.current;
    if (!sc || !body) return null;
    // 행 높이 = 디자인 가이드 표 행 높이(--row, 밀도별). 내용 때문에 더 높아진 행 하나를 재서 쓰면 창마다 추정이 흔들려 구간이 오간다 —
    // --row를 못 읽을 때만 그린 행을 잰다
    const css = parseFloat(getComputedStyle(body).getPropertyValue('--row'));
    const h = css > 0 ? css : (body.querySelector<HTMLElement>('tr[data-id]')?.getBoundingClientRect().height ?? 0);
    if (h > 0) rowH.current = h;
    const table = body.closest('table');
    // 스크롤 상자가 기준(position:relative) — 표 위치 + 몸통 위치(= 머리 행 높이)
    const headH = body.offsetTop;
    const bodyTop = (table?.offsetTop ?? 0) + headH;
    return { sc, body, bodyTop, headH, viewH: sc.clientHeight };
  }, [scrollRef, bodyRef]);

  const measure = useCallback(() => {
    const g = geom();
    if (!g) return;
    const w = windowRange(nRef.current, rowH.current, g.sc.scrollTop - g.bodyTop, g.viewH);
    setWin((p) => (p.start === w.start && p.end === w.end ? p : w));
    // TP2103d-02: 구간이 같아도 행 높이(밀도 --row)가 바뀌면 여유 칸 높이를 다시 그린다
    setRowH((p) => (Math.abs(p - rowH.current) < 0.5 ? p : rowH.current));
  }, [geom]);

  const focusAt = (body: HTMLElement, i: number) => {
    body.querySelector<HTMLElement>(`tr[aria-rowindex="${i + 2}"]`)?.focus({ preventScroll: true });
  };

  const reveal = useCallback(
    (i: number, focus: boolean) => {
      const g = geom();
      const count = nRef.current;
      if (!g || count === 0) return;
      i = Math.max(0, Math.min(count - 1, i));
      const t = scrollFor(i, rowH.current, g.bodyTop, g.sc.scrollTop, g.viewH, g.headH);
      let top = g.sc.scrollTop - g.bodyTop;
      if (t !== null) {
        g.sc.scrollTop = t;
        top = t - g.bodyTop;
      }
      let w = windowRange(count, rowH.current, top, g.viewH);
      // 스크롤 위치를 쓸 수 없을 때(배치 전)도 그 행은 그린다 — 창을 그 행 쪽으로 옮김
      if (i < w.start || i >= w.end) {
        const span = w.end - w.start;
        if (i >= w.end) {
          const end = Math.min(count, i + 1 + OVERSCAN);
          w = { start: Math.max(0, end - span), end };
        } else {
          const start = Math.max(0, i - OVERSCAN);
          w = { start, end: Math.min(count, start + span) };
        }
      }
      const same = w.start === win.start && w.end === win.end;
      if (same) {
        if (focus) focusAt(g.body, i);
        return;
      }
      if (focus) pending.current = i;
      setWin(w);
    },
    [geom, win],
  );

  // 건수가 바뀌면(첫 쪽 · 이어 받기 · 새 검색) 다시 잰다
  useLayoutEffect(() => {
    measure();
  }, [n, measure]);

  // 창을 옮긴 뒤 그 행으로 포커스
  useLayoutEffect(() => {
    const i = pending.current;
    const body = bodyRef.current;
    if (i === null || !body) return;
    pending.current = null;
    focusAt(body, i);
  });

  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    sc.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    // TP2103d-02: 스크롤 영역 크기 · 몸통 높이(밀도 --row로 행 높이가 바뀜)가 바뀌면 바로 다시 잰다
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure());
    ro?.observe(sc);
    if (bodyRef.current) ro?.observe(bodyRef.current);
    return () => {
      sc.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [scrollRef, bodyRef, measure]);

  // 포커스가 표 몸통 행(또는 그 안의 체크 칸)에 들어오면 그 행을 고정, 몸통 밖으로 나가면 푼다
  const onFocus = useCallback((e: { target: EventTarget | null }) => {
    const tr = e.target instanceof Element ? e.target.closest<HTMLElement>('tr[aria-rowindex][data-id]') : null;
    // 몸통 안이지만 결과 행 밖(이어 받기 [다시 시도] 등)이면 고정을 푼다(F-429)
    if (!tr) {
      setActive(null);
      return;
    }
    const idx = Number(tr.getAttribute('aria-rowindex')) - 2;
    const key = tr.dataset.id ?? '';
    setActive((p) => (p && p.idx === idx && p.key === key ? p : { idx, key }));
  }, []);
  const onBlur = useCallback(
    (e: { relatedTarget: EventTarget | null }) => {
      const to = e.relatedTarget;
      if (to instanceof Node && bodyRef.current?.contains(to)) return;
      setActive(null);
    },
    [bodyRef],
  );

  const start = Math.min(win.start, n);
  const end = Math.min(win.end, n);
  const pin = active && active.idx < n && keyOf(active.idx) === active.key ? active.idx : null;
  return { start, end, rowH: rowHState, reveal, segs: segments(n, start, end, pin), onFocus, onBlur };
}
