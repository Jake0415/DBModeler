/**
 * 메모 — 목업 renderMemos(BH-model-211 ~ 215). 머리를 끌면 옮기고 놓으면 저장, × = 지움(del 표시), 본문은 바뀌었을 때만 칸 밖에서 저장 · Esc는 입력을 끝냄.
 * 머리 = ‘메모[논리] · <쓴 사람>’(목업 renderMemos 636 — 문서 메모 by 칸, 없던 옛 메모는 ‘메모’만). 조회 전용이면 본문을 고칠 수 없다.
 */
import { memo, useEffect, useRef, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useNodeActions } from './nodeCtx';
import type { MemoNodeData } from './toFlow';

function MemoNodeView({ data }: NodeProps) {
  const { memo: m, layout } = data as MemoNodeData;
  const act = useNodeActions();
  const [v, setV] = useState(m.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setV(m.text), [m.text]);
  useEffect(() => {
    // 새 메모(빈 본문)를 만들었을 때만 본문에 포커스(BH-model-211). React Flow는 크기를 재기 전 노드를 숨겨 두므로(visibility hidden — 포커스가 안 잡힘)
    // 보일 때까지 몇 프레임 다시 시도한다
    if (m.text || !act.canEdit()) return;
    let left = 20, raf = 0;
    const tryFocus = () => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      if (document.activeElement !== el && left-- > 0) raf = requestAnimationFrame(tryFocus);
    };
    tryFocus();
    return () => cancelAnimationFrame(raf);
  }, []);
  const ro = !act.canEdit();
  return (
    <div className="memo" id={`m-${m.id}`}>
      <div className="mh nopan" onPointerDown={(e) => act.memoDown(m.id, e)}>
        메모
        {/* 통합 보기에 보이는 논리 메모(목업 renderMemos 613줄 — BH-model-215) */}
        {layout === 'A' && <span className="mtag">논리</span>}
        {m.by ? ` · ${m.by}` : ''}
        {!ro && (
          <button type="button" className="nodrag" title="메모 삭제" aria-label="메모 삭제" onClick={() => act.memoDelete(m.id)}>
            ×
          </button>
        )}
      </div>
      <textarea
        ref={ref}
        className="mb nopan nodrag nowheel"
        aria-label="메모 본문"
        placeholder="메모 입력"
        value={v}
        readOnly={ro}
        rows={2}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
        }}
        onBlur={() => {
          if (!ro && v !== m.text) act.memoCommit(m.id, v);
        }}
      />
    </div>
  );
}
export const MemoNode = memo(MemoNodeView, (a, b) => (a.data as MemoNodeData).memo === (b.data as MemoNodeData).memo && (a.data as MemoNodeData).layout === (b.data as MemoNodeData).layout);
