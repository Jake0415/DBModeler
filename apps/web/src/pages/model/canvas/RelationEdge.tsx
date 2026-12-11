/**
 * IE 관계선(그리기만 — 만들기 · 고치기 · 선택 패널은 406c, 선 클릭은 hooks.onRelationSelect 자리).
 * 양 끝 엔터티 상자 테두리에서 테두리로 곧은 선, 재귀는 오른쪽 위 고리(목업 drawEdges 711줄). 선 위에 관계명, M:N은 ‘M:N 해소 필요’(경고 색).
 */
import { memo } from 'react';
import { useInternalNode, type EdgeProps } from '@xyflow/react';
import type { Box } from './lod';
import type { RelEdgeData } from './toFlow';
import { hooks } from '../registry';
import { useRel } from '../relations/relStore';
import { edgeFkText, useEdgeFk } from './edgeFk';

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

/** 경로를 따라 시작점에서 dist만큼 간 점(목업 along 698 ~ 704줄 — 곧은 선 · 재귀 고리의 첫 가로 구간) */
export function along(a: Box, b: Box | null, dist = 22): { x: number; y: number } {
  if (!b) return { x: a.x + a.w + dist, y: a.y + 30 };
  const p = borderPoint(a, b.x + b.w / 2, b.y + b.h / 2), q = borderPoint(b, a.x + a.w / 2, a.y + a.h / 2);
  const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  return { x: p.x + ((q.x - p.x) / len) * dist, y: p.y + ((q.y - p.y) / len) * dist };
}
/** 배타 호(목업 drawEdges 727 ~ 731줄) — 두 선의 부모 쪽 22px 지점을 잇는 곡선, 부모 가운데에서 바깥으로 휜다 */
export function xorArc(parent: Box, a: { x: number; y: number }, b: { x: number; y: number }): { d: string; lx: number; ly: number } {
  const cx = parent.x + parent.w / 2, cy = parent.y + parent.h / 2, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const kx = mx + (mx - cx) * 0.35, ky = my + (my - cy) * 0.35;
  return { d: `M${a.x},${a.y} Q${kx},${ky} ${b.x},${b.y}`, lx: kx + 4, ly: ky + 4 };
}

const boxOf = (n: ReturnType<typeof useInternalNode>): Box | null =>
  // 크기를 재기 전에는 그리지 않는다 — 어림 크기로 그린 선은 잰 뒤 자리가 바뀌어, 그 사이 누른 클릭이 빈 곳으로 간다(재귀 고리 — BH-model-300)
  n && n.measured.width && n.measured.height ? { x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width, h: n.measured.height } : null;

function RelationEdgeView({ id, source, target, data }: EdgeProps) {
  const a = boxOf(useInternalNode(source));
  const b = boxOf(useInternalNode(target));
  const d = data as RelEdgeData | undefined;
  // 배타 짝의 자식 상자(짝이 없으면 자기 자식 — 훅 수를 같게)
  const mb = boxOf(useInternalNode(d?.mate?.to ?? target));
  const pick = useRel().xor?.includes(id) ?? false;
  const fkOf = useEdgeFk();
  if (!a || !b || !d) return null;
  const p = edgePath(a, source === target ? null : b);
  const { ends, rel } = d;
  // 논리에서 지운 관계 — 물리에 반영할 때까지 흐리게(누를 수 없음, 목업 763줄)
  if (d.ghost)
    return (
      <g data-grel={rel.id}>
        <path d={p.d} fill="none" stroke="var(--fg-3)" strokeWidth={1.2} strokeDasharray="2 4" opacity={0.7}>
          <title>논리 모델에서 삭제된 관계 — 물리에 반영 대기</title>
        </path>
        <text className="relname" x={p.lx} y={p.ly} style={{ fill: 'var(--fg-3)' }}>
          {rel.name} · 삭제 대기
        </text>
      </g>
    );
  // 통합 보기 — 관계선마다 FK 제약 이름 · ‘FK 제외’ · ‘FK 누락’(이유 툴팁) — BH-model-188
  const fk = d.layout === 'A' && rel.kind !== 'mn' ? fkOf(rel) : null;
  const arc = d.mate && mb && source !== target ? xorArc(a, along(a, b), along(a, mb)) : null;
  return (
    <g data-rel={id}>
      <path className={`hit${pick ? ' pick' : ''}`} d={p.d} stroke="transparent" strokeWidth={16} strokeLinejoin="round" fill="none" onClick={() => hooks.onRelationSelect?.(rel)} />
      <path className={`rel-path${ends.dashed ? ' dash' : ''}`} d={p.d} markerStart={`url(#${ends.start})`} markerEnd={`url(#${ends.end})`} data-start={ends.start} data-end={ends.end} />
      {rel.name && (
        <text className="relname" x={p.lx} y={p.ly}>
          {rel.name}
        </text>
      )}
      {fk && (
        <text className={`relname relfk${fk.st === 'ok' ? '' : ' miss'}`} x={p.lx} y={p.ly + (rel.name ? 13 : 0)}>
          {fk.why && <title>{fk.why}</title>}
          {edgeFkText(fk)}
        </text>
      )}
      {arc && (
        <g className="xor" data-xg={rel.xg}>
          <path className="xor-arc" d={arc.d} fill="none" stroke="var(--violet)" strokeWidth={1.6} />
          <text className="relname xor-t" x={arc.lx} y={arc.ly} style={{ fill: 'var(--violet)' }}>
            배타
          </text>
        </g>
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
