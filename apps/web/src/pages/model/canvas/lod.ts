/**
 * 캔버스 표시 단계(LOD) · 배율 · 밀도 — 순수 함수(목업 model.html applyView 740줄~ · 확대 2085 ~ 2147줄 · app.js setCvDensity 2642 ~ 2645줄).
 * - 자동: 속성 글자(12px)가 화면에서 11px 이상 = 전체 속성 · 9 ~ 11px = 키만 · 9px 미만 = 이름만(BH-model-182)
 * - #lodsel 고정 단계(183) · 확대가 멈춘 뒤 0.15초에 바꿈 · 자동에서 20% 미만이면 처음 한 번 [시스템 전체] 안내(184)
 * - 밀도: 촘촘 16 · 기본 20 · 넓게 24px 줄 높이, 글자 12px 그대로(01 §6.4-1 · BH-model-461)
 */
export type Lod = 'full' | 'mid' | 'low';
export type LodSel = 'auto' | Lod;

/** 속성 글자 크기(px) — 화면 글자 = 12 × 배율 */
export const ATTR_PX = 12;
export const LOD_DELAY_MS = 150;
export const ZOOM_MIN = 0.15;
export const ZOOM_MAX = 2;
export const ZOOM_STEP = 1.2;
/** 이보다 작게 축소하면 [시스템 전체] 안내(자동 단계에서 처음 한 번) */
export const SYS_HINT_BELOW = 0.2;

export function lodFor(zoom: number, sel: LodSel): Lod {
  if (sel !== 'auto') return sel;
  const px = ATTR_PX * zoom;
  if (px >= 11 - 1e-9) return 'full';
  if (px >= 9 - 1e-9) return 'mid';
  return 'low';
}

export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
/** [+] · [−] · Ctrl+= · Ctrl+- — 1.2배씩(BH-model-230) */
export const zoomStep = (z: number, dir: 1 | -1): number => clampZoom(dir > 0 ? z * ZOOM_STEP : z / ZOOM_STEP);
export const zoomLabel = (z: number): string => `${Math.round(z * 100)}%`;

export const LOD_LABEL: Record<LodSel, string> = { auto: '표시: 자동', full: '전체 속성', mid: '키만', low: '요약(이름만)' };

/* ---------- 캔버스 밀도 ---------- */
export type CvDensity = 'compact' | 'default' | 'comfy';
export const CV_DENSITY_KEY = 'neodb-cv-density';
export const ROW_PX: Record<CvDensity, number> = { compact: 16, default: 20, comfy: 24 };
/** 저장된 캔버스 밀도 — 설정 화면(마이페이지 › 환경)은 P4라 여기서는 읽기만 */
export function readCvDensity(store: Pick<Storage, 'getItem'> | null): CvDensity {
  let v: string | null = null;
  try {
    v = store?.getItem(CV_DENSITY_KEY) ?? null;
  } catch {
    v = null;
  }
  return v === 'compact' || v === 'comfy' ? v : 'default';
}

/* ---------- 맞춤 ---------- */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}
/** 상자들을 감싸는 상자 — 없으면 null */
export function boundsOf(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of boxes) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/**
 * 상자를 보이는 영역(area — 도구 막대 · 안내 띠 아래, 아래 조작부 위)에 맞추는 화면 — 배율 lo ~ hi(Shift+1 = 15 ~ 120%, Shift+2 = 50 ~ 120%).
 */
export function fitViewport(b: Box, area: Box, lo: number, hi: number, pad = 40): Viewport {
  const zx = (area.w - pad * 2) / Math.max(b.w, 1);
  const zy = (area.h - pad * 2) / Math.max(b.h, 1);
  const zoom = Math.min(hi, Math.max(lo, Math.min(zx, zy)));
  return { zoom, x: area.x + (area.w - b.w * zoom) / 2 - b.x * zoom, y: area.y + (area.h - b.h * zoom) / 2 - b.y * zoom };
}
/** 처음 열림 — 배율 100%로 다이어그램 왼쪽 위를 보이는 영역 왼쪽 위에(BH-model-013) */
export function initialViewport(b: Box | null, area: Box, pad = 24): Viewport {
  if (!b) return { x: area.x, y: area.y, zoom: 1 };
  return { zoom: 1, x: area.x + pad - b.x, y: area.y + pad - b.y };
}
