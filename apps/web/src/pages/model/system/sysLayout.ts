/**
 * 시스템 전체 ERD 카드 배치 · 맞춤 · 확대 · 미니맵 계산(순수 — TP2406c-05). 목업 model.html b-sys 2674 ~ 2690(카드 좌표) · sysFit 2083 · miniSys 2045 · wheel 1999.
 * 카드는 3열 격자(왼쪽 60 + 열 × 300, 위 130 + 행 × 200) — 서로 겹치지 않는다. 화면 크기를 모르면(0) 맞춤은 최소 배율.
 */
export const CARD_W = 270;
export const CARD_H = 120;
const COL = 300, ROW = 200, X0 = 60, Y0 = 130;
export const Z_MIN = 0.3, Z_MAX = 2;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface View {
  z: number;
  x: number;
  y: number;
}
export const cardBox = (i: number): Box => ({ x: X0 + (i % 3) * COL, y: Y0 + Math.floor(i / 3) * ROW, w: CARD_W, h: CARD_H });
/** 공통 카드 — 영역 카드 n개 다음 줄(목업 model.html 2714: left 60 + 300 × min(2, n % 3) · top 130 + 200 × ceil(n / 3)) */
export const COMMON_W = 340;
export const commonBox = (n: number): Box => ({ x: X0 + COL * Math.min(2, n % 3), y: Y0 + ROW * Math.ceil(n / 3), w: COMMON_W, h: CARD_H });
export function boundsOf(boxes: Box[]): { x0: number; y0: number; x1: number; y1: number } | null {
  if (!boxes.length) return null;
  return {
    x0: Math.min(...boxes.map((b) => b.x)),
    y0: Math.min(...boxes.map((b) => b.y)),
    x1: Math.max(...boxes.map((b) => b.x + b.w)),
    y1: Math.max(...boxes.map((b) => b.y + b.h)),
  };
}
const clampZ = (z: number) => Math.max(Z_MIN, Math.min(Z_MAX, z));
/** 맞춤 — 모든 카드가 보이게(조회 전용 띠 아래 top0부터, 아래 조작 막대 위까지) · 목업 sysFit */
export function fitView(boxes: Box[], W: number, H: number, top0: number): View {
  const b = boundsOf(boxes);
  if (!b) return { z: 1, x: 0, y: 0 };
  const z = Math.max(Z_MIN, Math.min(1.2, (W - 80) / b.x1, (H - top0 - 110) / (b.y1 - b.y0)));
  return { z, x: 20, y: top0 - b.y0 * z };
}
/** 점(mx, my)을 중심으로 배율 바꾸기(Ctrl+휠) */
export function zoomAt(v: View, mx: number, my: number, nz: number): View {
  const z = clampZ(nz);
  return { z, x: mx - ((mx - v.x) * z) / v.z, y: my - ((my - v.y) * z) / v.z };
}
export const zoomBy = (v: View, f: number): View => ({ ...v, z: clampZ(v.z * f) });
/** 미니맵(180 × 120) — 카드 사각형과 지금 보이는 범위 */
export function miniOf(boxes: Box[], v: View, W: number, H: number) {
  const b = boundsOf(boxes);
  if (!b) return null;
  const MW = b.x1 - b.x0 + 120, MH = b.y1 - b.y0 + 120, k = Math.min(180 / MW, 120 / MH), ox = b.x0 - 60, oy = b.y0 - 60;
  return {
    k,
    ox,
    oy,
    mw: MW,
    mh: MH,
    rects: boxes.map((c) => ({ x: (c.x - ox) * k, y: (c.y - oy) * k, w: c.w * k, h: c.h * k })),
    frame: { x: (-v.x / v.z - ox) * k, y: (-v.y / v.z - oy) * k, w: Math.max(8, (W / v.z) * k), h: Math.max(8, (H / v.z) * k) },
  };
}
type Mini = NonNullable<ReturnType<typeof miniOf>>;
/** 미니맵 위의 점(px, py) → 지도의 점 */
export const miniPoint = (m: Mini, px: number, py: number) => ({ x: px / m.k + m.ox, y: py / m.k + m.oy });
/** 화면 가운데에 있는 지도의 점 */
export const viewCenter = (v: View, W: number, H: number) => ({ x: (W / 2 - v.x) / v.z, y: (H / 2 - v.y) / v.z });
/** 지도의 점(wx, wy)을 화면 가운데로 — 지도 테두리 안까지만(목업 goTo) */
export function panTo(v: View, m: Mini, wx: number, wy: number, W: number, H: number): View {
  const x = Math.max(m.ox, Math.min(m.ox + m.mw, wx)), y = Math.max(m.oy, Math.min(m.oy + m.mh, wy));
  return { ...v, x: W / 2 - x * v.z, y: H / 2 - y * v.z };
}
/** 미니맵 위의 점이 보이는 범위 테두리 안인가(목업 inFrame — 둘레 2px까지) */
export const inFrame = ({ frame: f }: Mini, px: number, py: number): boolean => px >= f.x - 2 && px <= f.x + f.w + 2 && py >= f.y - 2 && py <= f.y + f.h + 2;
