/**
 * 공식 ERD 인쇄(T-P3-503 · D-095 ③ · D-096) — worker가 헤드리스 Chromium으로 여는 /print/erd/:exportId#rt= 화면의 순수 부분.
 * 렌더 입력(GET /api/v1/exports/{id}/render-input — 세션 없음 · 일회 토큰은 헤더 X-NeoDB-Render-Token, F-1054)의 model(사본 본문, 거르지 않은 원본)을 entityIds로 거르고,
 * 표기(논리 · 물리) · 배치(논리 = 보기 all, 물리 = 예약 보기 phys — 모델 화면 positionsOf 그대로)로 상자 · 관계선을 놓은 뒤
 * 용지(ISO 216 · 방향)의 그림 칸에 맞춰 줄인다(키우지 않음). 표제란은 입력의 titleBlock 그대로. 결과 메타(ErdRenderMeta)는 worker가 기다리는 window.__erdReady.
 */
import { ERD_RENDERER_VER, ERD_RENDER_TOKEN_HEADER, ERD_RENDER_TOKEN_PARAM, erdPageMm, type ErdRenderInput, type ErdRenderMeta, type ErdRenderModel, type ErdRenderTokenReject } from '@neodb/domain';
import type { EntitySnap, LiveItems, RelationSnap, ViewSnap } from '@neodb/model-doc';
import { typeStr } from '@neodb/rules';
import type { Box } from '../model/canvas/lod';
import { positionsOf, relEnds, type RelEnds } from '../model/canvas/toFlow';
import { edgePath } from '../model/canvas/RelationEdge';

/**
 * 렌더 입력의 모델 본문을 그리기 쪽 모양으로 읽은 것 — 계약 ErdRenderModel(엔터티 · 관계 · 보기 · extra)의 칸 모양을
 * @neodb/model-doc 스냅샷으로 본다(계약 주석 ‘칸 모양은 스냅샷 그대로’). extra(표준 표시 등)는 응답 그대로 싣는다(없으면 null).
 */
export interface PrintErdModel extends Omit<ErdRenderModel, 'entities' | 'relations' | 'views'> {
  entities: EntitySnap[];
  relations: RelationSnap[];
  views: ViewSnap[];
}

/** 렌더 입력(계약 ErdRenderInput — D-096 model 칸) — model만 스냅샷 모양으로 좁힌다 */
export interface PrintErdInput extends Omit<ErdRenderInput, 'model'> {
  model: PrintErdModel;
}

/** 배치 계산(positionsOf)은 LiveItems를 받는다 — 인쇄는 메모를 그리지 않으므로 빈 목록 */
const liveOf = (m: PrintErdModel): LiveItems => ({ entities: m.entities, relations: m.relations, views: m.views, memos: [] });

/** CSS px(96dpi) / mm */
export const PX_PER_MM = 96 / 25.4;
/** 용지 여백 · 표제란 칸(mm) */
export const MARGIN_MM = 10;
export const TITLE_W_MM = 110;
export const TITLE_ROW_MM = 7;
/** 상자 — 머리 · 줄 높이 · 너비 범위(px) */
export const HEAD_PX = 28;
export const ROW_PX = 18;
const MIN_W = 160;
const MAX_W = 360;
const CHAR_PX = 7.5;
const PAD_PX = 24;

export interface ErdBoxRow {
  key: boolean;
  text: string;
}
export interface ErdBox extends Box {
  id: string;
  title: string;
  rows: ErdBoxRow[];
}
export interface ErdLine {
  id: string;
  d: string;
  lx: number;
  ly: number;
  label: string;
  ends: RelEnds;
}
export interface ErdLayout {
  boxes: ErdBox[];
  lines: ErdLine[];
  /** 그림 영역(px, 상자 바깥 경계 — 비면 0) */
  bounds: Box;
  /** 그림 칸에 맞춘 배율(≤ 1) · 옮김 */
  scale: number;
  tx: number;
  ty: number;
  page: { widthMm: number; heightMm: number; widthPx: number; heightPx: number };
  /** 표제란 자리(px) */
  title: Box;
  meta: ErdRenderMeta;
}

const textW = (s: string) => s.length * CHAR_PX;

/** 표기별 상자 내용 — 논리: 이름 · 속성 이름, 물리: 물리명(없으면 이름) · ‘물리명 타입’ */
export function boxRows(e: EntitySnap, physical: boolean): { title: string; rows: ErdBoxRow[] } {
  if (!physical) return { title: e.name, rows: e.attrs.map((a) => ({ key: a.pk, text: a.name })) };
  return { title: e.phys || e.name, rows: e.attrs.map((a) => ({ key: a.pk, text: `${a.phys || a.name} ${typeStr(a)}` })) };
}

/** 입력 → 배치(그릴 상자 · 선 · 용지 · 메타) */
export function layoutErd(x: PrintErdInput): ErdLayout {
  const physical = x.options.notation === 'physical';
  const pick = x.entityIds ? new Set(x.entityIds) : null;
  const ents = x.model.entities.filter((e) => !pick || pick.has(e.id));
  const pos = positionsOf(liveOf(x.model), physical ? 'phys' : 'all');
  const boxes: ErdBox[] = ents.map((e) => {
    const { title, rows } = boxRows(e, physical);
    const w = Math.min(MAX_W, Math.max(MIN_W, Math.ceil(Math.max(textW(title), ...rows.map((r) => textW(r.text) + 14)) + PAD_PX)));
    const p = pos.get(e.id) ?? { x: 0, y: 0 };
    return { id: e.id, title, rows, x: p.x, y: p.y, w, h: HEAD_PX + Math.max(1, rows.length) * ROW_PX + 6 };
  });
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const lines: ErdLine[] = x.model.relations
    .filter((r: RelationSnap) => byId.has(r.from) && byId.has(r.to))
    .map((r) => {
      const a = byId.get(r.from)!;
      const b = r.from === r.to ? null : byId.get(r.to)!;
      const p = edgePath(a, b);
      const ends = relEnds(r);
      return { id: r.id, d: p.d, lx: p.lx, ly: p.ly, label: ends.warn ?? r.name, ends };
    });
  const bounds = boxes.length
    ? (() => {
        const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
        const x1 = Math.max(...boxes.map((b) => b.x + b.w)), y1 = Math.max(...boxes.map((b) => b.y + b.h));
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      })()
    : { x: 0, y: 0, w: 0, h: 0 };
  const mm = erdPageMm(x.options.paper, x.options.orient);
  const widthPx = Math.round(mm.widthMm * PX_PER_MM);
  const heightPx = Math.round(mm.heightMm * PX_PER_MM);
  const m = MARGIN_MM * PX_PER_MM;
  const titleH = (x.titleBlock.length * TITLE_ROW_MM + 2) * PX_PER_MM;
  const title = { x: widthPx - m - TITLE_W_MM * PX_PER_MM, y: heightPx - m - titleH, w: TITLE_W_MM * PX_PER_MM, h: titleH };
  // 그림 칸 = 여백 안 · 표제란 위(표제란 높이 + 4mm 띄움)
  const availW = widthPx - 2 * m;
  const availH = heightPx - 2 * m - titleH - 4 * PX_PER_MM;
  const scale = bounds.w && bounds.h ? Math.min(1, availW / bounds.w, availH / bounds.h) : 1;
  const raster = x.format !== 'pdf';
  return {
    boxes,
    lines,
    bounds,
    scale,
    tx: m - bounds.x * scale,
    ty: m - bounds.y * scale,
    page: { ...mm, widthPx, heightPx },
    title,
    meta: { pages: 1, paper: x.options.paper, orient: x.options.orient, widthMm: mm.widthMm, heightMm: mm.heightMm, widthPx: raster ? widthPx : null, heightPx: raster ? heightPx : null, rendererVer: ERD_RENDERER_VER },
  };
}

/** 오류 문구(worker는 window.__erdError로 감지 — 화면 문구는 사람이 열었을 때) */
export interface ErdPrintError {
  status: number;
  reason: ErdRenderTokenReject | 'network' | 'invalid' | typeof RESPONSE_TOO_LARGE | null;
}
/** 렌더 입력 크기 초과(API json-gzip.ts F-1747 — 500 detail.reason). 토큰은 이미 소비돼 다시 불러도 409 consumed */
export const RESPONSE_TOO_LARGE = 'response_too_large';
export function errorText(e: ErdPrintError): string {
  // F-1785 — 같은 사본이면 다시 만들어도 넘는다: 범위를 줄이라는 안내(목업에 문구 없음 — 기존 크기 상한 안내 문구와 같은 표현)
  if (e.reason === RESPONSE_TOO_LARGE) return '렌더 입력이 크기 상한을 넘었습니다 — 같은 모델로 다시 만들어도 넘으므로 산출물 화면에서 범위(엔터티)를 줄여 다시 만드세요';
  if (e.status === 401) return '인쇄 토큰이 없거나 맞지 않거나 만료되었습니다 — 산출물 화면에서 다시 만드세요';
  if (e.status === 404) return '이 산출물이 없습니다';
  if (e.status === 409) return '이미 그렸거나 만드는 중이 아닌 산출물입니다 — 산출물 화면에서 다시 만드세요';
  if (e.reason === 'invalid') return '렌더 입력이 올바르지 않아 그리지 않았습니다';
  return '렌더 입력을 불러오지 못했습니다';
}

/** 응답 모양 최소 검사 — 그릴 수 없는 입력(모델 본문 없음 등)은 그리지 않는다 */
export function isPrintInput(v: unknown): v is PrintErdInput {
  if (!v || typeof v !== 'object') return false;
  const o = v as Partial<PrintErdInput>;
  const m = o.model as Partial<PrintErdModel> | undefined;
  return (
    typeof o.exportId === 'string' &&
    !!o.options &&
    Array.isArray(o.titleBlock) &&
    (o.entityIds === null || Array.isArray(o.entityIds)) &&
    !!m &&
    Array.isArray(m.entities) &&
    Array.isArray(m.relations) &&
    Array.isArray(m.views) &&
    // 계약 ErdRenderModel.extra — null 또는 객체(배열 · 원시값은 계약 밖)
    (m.extra === null || (typeof m.extra === 'object' && m.extra !== undefined && !Array.isArray(m.extra)))
  );
}

/**
 * 렌더 입력 받기 — 세션 없는 같은 출처 fetch(셸 · 세션 확인 · 행위자 헤더를 거치지 않는다: 토큰 rt만으로 인증, D-095 ③).
 * 응답은 일회(토큰 소비) — 화면은 같은 export · 토큰에 한 번만 부른다(once).
 */
export async function fetchRenderInput(exportId: string, rt: string, f: typeof fetch = fetch): Promise<{ ok: true; data: PrintErdInput } | { ok: false; error: ErdPrintError }> {
  let r: Response;
  try {
    // 토큰은 요청 헤더로만(F-1054 · D-098) — 요청 줄 · 접근 로그에 남지 않는다. 쿼리 rt는 API가 400으로 거절한다
    r = await f(`/api/v1/exports/${encodeURIComponent(exportId)}/render-input`, {
      method: 'GET', headers: { accept: 'application/json', [ERD_RENDER_TOKEN_HEADER]: rt }, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    });
  } catch {
    return { ok: false, error: { status: 0, reason: 'network' } };
  }
  const body: unknown = await r.json().catch(() => null);
  if (!r.ok) {
    const reason = (body as { detail?: { reason?: unknown } } | null)?.detail?.reason;
    return { ok: false, error: { status: r.status, reason: typeof reason === 'string' ? (reason as ErdPrintError['reason']) : null } };
  }
  return isPrintInput(body) ? { ok: true, data: body } : { ok: false, error: { status: r.status, reason: 'invalid' } };
}

/**
 * 용지 규칙(@page size)을 CSSOM으로 붙인다 — CSP style-src 'self'는 <style> 요소 · 마크업 style 속성을 막지만 구성 스타일시트는 막지 않는다(TP3503-02).
 * 돌려준 함수로 뗀다(화면을 떠날 때).
 */
export function applyPageSheet(doc: Document, widthMm: number, heightMm: number): () => void {
  const Sheet = doc.defaultView?.CSSStyleSheet;
  if (!Sheet || !('adoptedStyleSheets' in doc)) return () => {};
  const s = new Sheet();
  s.replaceSync(`@page { size: ${widthMm}mm ${heightMm}mm; margin: 0 }`);
  doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, s];
  return () => {
    doc.adoptedStyleSheets = doc.adoptedStyleSheets.filter((x) => x !== s);
  };
}

/** 주소 fragment(#rt=<토큰>&…)에서 인쇄 토큰을 읽는다(F-1054 — worker erdPrintUrl). 없으면 null. 쿼리 rt는 읽지 않는다 */
export function renderTokenOf(hash: string): string | null {
  const v = new URLSearchParams(hash.replace(/^#/, '')).get(ERD_RENDER_TOKEN_PARAM);
  return v ? v : null;
}

/**
 * 주소에서 인쇄 토큰(rt)을 지운다 — 기록 · 화면 안 이후 요청에 남지 않게(TP3503-01 · F-1054). fragment(#rt=)와 옛 쿼리(?rt=) 둘 다 지우고
 * 다른 쿼리 · fragment 값은 그대로 둔다. 지웠으면 true
 */
export function stripRenderToken(w: Window): boolean {
  const u = new URL(w.location.href);
  const h = new URLSearchParams(u.hash.replace(/^#/, ''));
  const inHash = h.has(ERD_RENDER_TOKEN_PARAM), inQuery = u.searchParams.has(ERD_RENDER_TOKEN_PARAM);
  if (!inHash && !inQuery) return false;
  u.searchParams.delete(ERD_RENDER_TOKEN_PARAM);
  h.delete(ERD_RENDER_TOKEN_PARAM);
  const rest = h.toString();
  w.history.replaceState(w.history.state, '', `${u.pathname}${u.search}${inHash ? (rest ? `#${rest}` : '') : u.hash}`);
  return true;
}

/** 같은 export · 토큰은 한 번만 부른다(StrictMode 두 번 실행 · 다시 그리기에도 — 토큰은 첫 사용에 소비된다) */
const once = new Map<string, ReturnType<typeof fetchRenderInput>>();
export function renderInputOnce(exportId: string, rt: string): ReturnType<typeof fetchRenderInput> {
  const k = `${exportId}\n${rt}`;
  let p = once.get(k);
  if (!p) {
    p = fetchRenderInput(exportId, rt);
    once.set(k, p);
  }
  return p;
}
export const clearRenderInputCache = (): void => once.clear();
