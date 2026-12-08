/**
 * IE 관계선(그리기만 — 만들기 · 고치기 · 선택 패널은 406c, 선 클릭은 hooks.onRelationSelect 자리).
 * 양 끝 엔터티 상자 테두리에서 테두리로 곧은 선, 재귀는 오른쪽 위 고리(목업 drawEdges 711줄). 선 위에 관계명, M:N은 ‘M:N 해소 필요’(경고 색).
 */
import { memo } from 'react';
import { useInternalNode, type EdgeProps } from '@xyflow/react';
import type { Box } from './lod';
import type { RelEdgeData } from './toFlow';
import { hooks } from '../registry';

/** 상자 가운데에서 다른 점을 향한 선이 상자 테두리와 만나는 점 */
export function borderPoint(b: Box, tx: number, ty: number): { x: number; y: number } {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const sx = dx ? b.w / 2 / Math.abs(dx) : Infinity, sy = dy ? b.h / 2 / Math.abs(dy) : Infinity;
  const s = Math.min(sx, sy);
  return { x: cx + dx * s, y: cy + dy * s };
}
/** 관계선 경로 · 이름 자리 */
export function edgePath(a: Box, b: Box | null): { d: string; lx: number; ly: number } {
  if (!b) return { d: `M${a.x + a.w},${a.y + 30} H${a.x + a.w + 30} V${a.y - 20} H${a.x + a.w - 30} V${a.y}`, lx: a.x + a.w + 34, ly: a.y - 8 };
  const p = borderPoint(a, b.x + b.w / 2, b.y + b.h / 2), q = borderPoint(b, a.x + a.w / 2, a.y + a.h / 2);
  return { d: `M${p.x},${p.y} L${q.x},${q.y}`, lx: (p.x + q.x) / 2 + 4, ly: (p.y + q.y) / 2 - 4 };
}

const boxOf = (n: ReturnType<typeof useInternalNode>): Box | null =>
  n ? { x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? 240, h: n.measured.height ?? 120 } : null;

function RelationEdgeView({ id, source, target, data }: EdgeProps) {
  const a = boxOf(useInternalNode(source));
  const b = boxOf(useInternalNode(target));
  const d = data as RelEdgeData | undefined;
  if (!a || !b || !d) return null;
  const p = edgePath(a, source === target ? null : b);
  const { ends, rel } = d;
  return (
    <g data-rel={id}>
      <path className="hit" d={p.d} stroke="transparent" strokeWidth={16} fill="none" onClick={() => hooks.onRelationSelect?.(rel)} />
      <path className={`rel-path${ends.dashed ? ' dash' : ''}`} d={p.d} markerStart={`url(#${ends.start})`} markerEnd={`url(#${ends.end})`} data-start={ends.start} data-end={ends.end} />
      {rel.name && (
        <text className="relname" x={p.lx} y={p.ly}>
          {rel.name}
        </text>
      )}
      {ends.warn && (
        <text className="relname warn" x={p.lx} y={p.ly + 14}>
          {ends.warn}
        </text>
      )}
    </g>
  );
}
export const RelationEdge = memo(RelationEdgeView);
