// 삭제 대기 테이블(BH-model-508 — 목업 model.html 679 ~ 683) — 논리에서 지웠지만 [물리에 반영] 전이라 물리 보기에 흐리게 남는 것. 선택 · 편집 대상이 아니다.
import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { usePhysOf } from '../registry';
import type { GhostNodeData } from './toFlow';

function GhostNodeView({ data }: NodeProps) {
  const physOf = usePhysOf();
  const e = (data as GhostNodeData).entity;
  const nm = e.phys || e.name;
  return (
    <div className="gnode" id={`g-${e.id}`} role="group" aria-label={`${nm}, 논리 모델에서 삭제됨 — 물리에 반영 대기`} title="논리 모델에서 삭제됨 — [물리에 반영]하면 물리 보기 · DDL에서도 빠집니다" style={{ position: 'relative' }}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle type="source" position={Position.Right} isConnectable={false} />
      <div className="gh">
        <span className="title">{nm}</span>
        <span className="badge">삭제 대기</span>
        <span className="sub">{e.name}</span>
      </div>
      {e.attrs.map((a) => {
        const p = physOf(a, e);
        return (
          <div className="gr" key={a.id}>
            <span className="kc">{a.pk ? 'PK' : ''}</span>
            <span className="n">{p.name}</span>
            <span className="c3">{p.len ? `${p.type}(${p.len}${p.scale ? `,${p.scale}` : ''})` : p.type}</span>
          </div>
        );
      })}
    </div>
  );
}
export const GhostNode = memo(GhostNodeView);
