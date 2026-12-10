/**
 * 화면 ERD 그림(T-P3-033 · BH-model-050) — 지금 캔버스에 그린 것(toFlow의 노드 · 선)을 파일 하나로: SVG 그대로, PNG · PDF는 그 SVG를 캔버스에 그려서.
 * 상자 크기 · 줄 높이 · 관계선 · 끝 모양은 공식 ERD 인쇄(print-erd)와 모델 화면 캔버스의 부품을 같이 쓴다(새 라이브러리 없음).
 * 홀로 선 파일이므로 화면 CSS에 기대지 않는다 — 모양은 표현 속성(fill · stroke · font-size)만(CSP style-src 'self'에도 걸리지 않는다).
 * ‘보이는 영역’은 틀에 걸친 상자만 담는다 — 화면에 안 보이는 엔터티가 SVG 글자로 새지 않게.
 */
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Edge, Node } from '@xyflow/react';
import type { ErdImageFormat } from '@neodb/domain';
import type { EntitySnap } from '@neodb/model-doc';
import { typeStr } from '@neodb/rules';
import { HEAD_PX, ROW_PX, boxRows } from '../../print-erd/erdPrint';
import type { Box } from '../canvas/lod';
import { IeMarkers } from '../canvas/markers';
import { edgePath } from '../canvas/RelationEdge';
import { PENDING, type EntityNodeData, type Layout, type MemoNodeData, type RelEdgeData } from '../canvas/toFlow';

const FG = '#333', BG = '#fff', HEAD_BG = '#f2f2f2', LABEL = '#555', WARN = '#a35200', MEMO_BG = '#fff8db', MEMO_FG = '#8a6d00';
const MIN_W = 160, PAD = 40, MEMO_CHARS = 28, MEMO_LINE = 16;

export interface PicBox extends Box {
  id: string;
  title: string;
  rows: Array<{ key: boolean; text: string }>;
}
export interface PicMemo extends Box {
  id: string;
  lines: string[];
}
export interface PicLine {
  id: string;
  d: string;
  lx: number;
  ly: number;
  name: string;
  warn: string | null;
  dashed: boolean;
  start: string;
  end: string;
}
export interface Picture {
  frame: Box;
  boxes: PicBox[];
  memos: PicMemo[];
  lines: PicLine[];
}

/** 글자 폭 어림 — 한글 · 한자 · 전각은 글자 크기만큼, 그 밖은 0.6배 */
const textW = (s: string, size: number): number => [...s].reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? size : size * 0.6), 0);
const hits = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 상자 내용 — 논리 · 물리는 공식 ERD와 같고, 통합은 ‘이름 · 물리명 타입’. 앞에 PK · FK */
function contentOf(e: EntitySnap, layout: Layout, fk: ReadonlySet<string>): Pick<PicBox, 'title' | 'rows'> {
  const base = layout === 'A' ? { title: e.phys ? `${e.name} · ${e.phys}` : e.name, rows: e.attrs.map((a) => ({ key: a.pk, text: `${a.name} · ${a.phys || '—'} ${typeStr(a)}`.trimEnd() })) } : boxRows(e, layout === 'P');
  return { title: base.title, rows: base.rows.map((r, i) => ({ key: r.key, text: `${r.key ? 'PK ' : ''}${fk.has(e.attrs[i]!.id) ? 'FK ' : ''}${r.text.trimEnd()}` })) };
}

function memoLines(text: string): string[] {
  return text.split('\n').flatMap((l) => {
    const c = [...l];
    const out: string[] = [];
    for (let i = 0; i < Math.max(1, c.length); i += MEMO_CHARS) out.push(c.slice(i, i + MEMO_CHARS).join(''));
    return out;
  });
}

/** 캔버스의 노드 · 선 → 그림. rect = 보이는 영역(캔버스 좌표), null = 전체 */
export function pictureOf(nodes: readonly Node[], edges: readonly Edge[], o: { layout: Layout; rect: Box | null }): Picture {
  const boxes: PicBox[] = [];
  const memos: PicMemo[] = [];
  for (const n of nodes) {
    if (n.type === 'entity' && n.id !== PENDING) {
      const d = n.data as EntityNodeData;
      const c = contentOf(d.entity, o.layout, new Set(d.fk ? d.fk.split(',') : []));
      const w = Math.max(MIN_W, Math.ceil(Math.max(textW(c.title, 13), ...c.rows.map((r) => textW(r.text, 11))) + 24));
      boxes.push({ id: n.id, ...c, x: n.position.x, y: n.position.y, w, h: HEAD_PX + Math.max(1, c.rows.length) * ROW_PX + 6 });
    } else if (n.type === 'memo') {
      const lines = memoLines((n.data as MemoNodeData).memo.text);
      memos.push({ id: n.id, lines, x: n.position.x, y: n.position.y, w: Math.max(MIN_W, Math.ceil(Math.max(...lines.map((l) => textW(l, 12))) + 20)), h: lines.length * MEMO_LINE + 16 });
    }
  }
  const byId = new Map(boxes.map((b) => [b.id, b]));
  const lines: PicLine[] = edges.flatMap((e) => {
    const a = byId.get(e.source), b = byId.get(e.target), d = e.data as RelEdgeData | undefined;
    if (!a || !b || !d) return [];
    const p = edgePath(a, a === b ? null : b);
    return [{ id: e.id, d: p.d, lx: p.lx, ly: p.ly, name: d.rel.name, warn: d.ends.warn, dashed: d.ends.dashed, start: d.ends.start, end: d.ends.end, at: a, to: b }];
  }).filter((l) => {
    // 두 끝을 감싸는 상자가 틀과 만나는 선만
    if (!o.rect) return true;
    const x = Math.min(l.at.x, l.to.x), y = Math.min(l.at.y, l.to.y);
    return hits({ x, y, w: Math.max(l.at.x + l.at.w, l.to.x + l.to.w) - x, h: Math.max(l.at.y + l.at.h, l.to.y + l.to.h) - y }, o.rect);
  }).map(({ at: _a, to: _t, ...l }) => l);
  if (o.rect) {
    const r = o.rect;
    return { frame: r, boxes: boxes.filter((b) => hits(b, r)), memos: memos.filter((b) => hits(b, r)), lines };
  }
  const all: Box[] = [...boxes, ...memos];
  if (!all.length) return { frame: { x: 0, y: 0, w: 640, h: 360 }, boxes, memos, lines };
  const x0 = Math.min(...all.map((b) => b.x)), y0 = Math.min(...all.map((b) => b.y));
  const x1 = Math.max(...all.map((b) => b.x + b.w)), y1 = Math.max(...all.map((b) => b.y + b.h));
  return { frame: { x: x0 - PAD, y: y0 - PAD, w: x1 - x0 + 2 * PAD, h: y1 - y0 + 2 * PAD }, boxes, memos, lines };
}

/** XML에 쓸 수 없는 글자(제어 문자 · 짝 없는 대리 글자 · U+FFFE/FFFF)를 지운다 */
const isBadChar = (c: string): boolean => {
  const n = c.codePointAt(0)!;
  return (n < 32 && n !== 9 && n !== 10 && n !== 13) || (n >= 0xd800 && n <= 0xdfff) || n === 0xfffe || n === 0xffff;
};
const clean = (s: string): string => [...s].filter((c) => !isBadChar(c)).join('');

function ErdSvg({ p }: { p: Picture }) {
  const f = p.frame;
  return (
    <svg width={f.w} height={f.h} viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`} fontFamily="sans-serif">
      <IeMarkers fg={FG} bg={BG} />
      <rect x={f.x} y={f.y} width={f.w} height={f.h} fill={BG} />
      {p.lines.map((l) => (
        <g key={l.id}>
          <path d={l.d} fill="none" stroke={FG} strokeWidth={1.2} strokeDasharray={l.dashed ? '5 3' : undefined} markerStart={`url(#${l.start})`} markerEnd={`url(#${l.end})`} />
          {l.name && (
            <text x={l.lx} y={l.ly} fontSize={10} fill={LABEL}>
              {clean(l.name)}
            </text>
          )}
          {l.warn && (
            <text x={l.lx} y={l.ly + 14} fontSize={10} fill={WARN}>
              {l.warn}
            </text>
          )}
        </g>
      ))}
      {p.boxes.map((b) => (
        <g key={b.id}>
          <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} fill={BG} stroke={FG} strokeWidth={1} />
          <rect x={b.x + 0.5} y={b.y + 0.5} width={b.w - 1} height={HEAD_PX - 1} rx={4} fill={HEAD_BG} />
          <path d={`M${b.x},${b.y + HEAD_PX} H${b.x + b.w}`} stroke={FG} strokeWidth={1} />
          <text x={b.x + 10} y={b.y + 19} fontSize={13} fontWeight={600} fill={FG}>
            {clean(b.title)}
          </text>
          {b.rows.map((r, i) => (
            <text key={i} x={b.x + 10} y={b.y + HEAD_PX + 14 + i * ROW_PX} fontSize={11} fontWeight={r.key ? 600 : undefined} fill={FG}>
              {clean(r.text)}
            </text>
          ))}
        </g>
      ))}
      {p.memos.map((m) => (
        <g key={m.id}>
          <rect x={m.x} y={m.y} width={m.w} height={m.h} rx={4} fill={MEMO_BG} stroke={MEMO_FG} strokeWidth={1} />
          {m.lines.map((l, i) => (
            <text key={i} x={m.x + 10} y={m.y + 20 + i * MEMO_LINE} fontSize={12} fill={MEMO_FG}>
              {clean(l)}
            </text>
          ))}
        </g>
      ))}
    </svg>
  );
}

/** 그림 → SVG 글자 — 문서에 붙이지 않은 자리에 한 번 그려 직렬화한다 */
export function svgOf(p: Picture): string {
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<ErdSvg p={p} />));
    return new XMLSerializer().serializeToString(host.firstElementChild!);
  } finally {
    root.unmount();
  }
}
export const svgBlob = (svg: string): Blob => new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}\n`], { type: 'image/svg+xml' });

/** 브라우저 캔버스 한도 — 변 8,192px · 3,200만 화소 */
const MAX_SIDE = 8192, MAX_PX = 32_000_000;
/** 래스터 배율 — 보통 2배, 큰 그림은 한도 안으로 줄인다 */
export const rasterScale = (w: number, h: number): number => Math.min(2, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PX / (w * h)));

async function rasterOf(svg: string, w: number, h: number, type: 'image/png' | 'image/jpeg'): Promise<{ blob: Blob; pw: number; ph: number }> {
  const img = new Image();
  // data: 주소 — 운영 CSP img-src는 'self' data:만 허용한다(blob:은 막힘)
  await new Promise<void>((ok, bad) => {
    img.onload = () => ok();
    img.onerror = () => bad(new Error('ERD 그림을 읽지 못했습니다'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const s = rasterScale(w, h);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.floor(w * s));
  cv.height = Math.max(1, Math.floor(h * s));
  const g = cv.getContext('2d');
  if (!g) throw new Error('캔버스를 만들지 못했습니다');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(img, 0, 0, cv.width, cv.height);
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, type, 0.95));
  if (!blob) throw new Error('그림 파일을 만들지 못했습니다');
  return { blob, pw: cv.width, ph: cv.height };
}

/** PDF 쪽 한 변 상한(pt) */
const PDF_MAX_PT = 14_400;
/** JPEG 한 장을 담은 한 쪽 PDF — w · h = 그림 크기(CSS px), pw · ph = JPEG 화소 */
export function pdfOf(jpeg: Uint8Array, o: { w: number; h: number; pw: number; ph: number }): Blob {
  const k = Math.min(0.75, PDF_MAX_PT / o.w, PDF_MAX_PT / o.h);
  const n = (v: number) => String(Number((v * k).toFixed(2)));
  const W = n(o.w), H = n(o.h);
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offs: number[] = [];
  let at = 0;
  const add = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    at += b.length;
  };
  const obj = (...body: Array<string | Uint8Array>) => {
    offs.push(at);
    add(`${offs.length} 0 obj\n`);
    body.forEach(add);
    add('\nendobj\n');
  };
  const draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  add('%PDF-1.4\n');
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(`<< /Type /XObject /Subtype /Image /Width ${o.pw} /Height ${o.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
  obj(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  const xref = at;
  add(`xref\n0 ${offs.length + 1}\n0000000000 65535 f \n${offs.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size ${offs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/** 그림 → 파일 */
export async function toBlob(p: Picture, format: ErdImageFormat): Promise<Blob> {
  const svg = svgOf(p);
  if (format === 'svg') return svgBlob(svg);
  const { w, h } = p.frame;
  if (format === 'png') return (await rasterOf(svg, w, h, 'image/png')).blob;
  const r = await rasterOf(svg, w, h, 'image/jpeg');
  return pdfOf(new Uint8Array(await r.blob.arrayBuffer()), { w, h, pw: r.pw, ph: r.ph });
}
