/**
 * 메모 — 목업 renderMemos(BH-model-211 ~ 215). 머리를 끌면 옮기고 놓으면 저장, × = 지움(del 표시), 본문은 바뀌었을 때만 칸 밖에서 저장 · Esc는 입력을 끝냄.
 * model-doc 메모에는 쓴 사람 칸이 없어 머리는 ‘메모’만(목업 ‘메모 · <이름>’ — 계약 후보로 보고). 조회 전용이면 본문을 고칠 수 없다.
 */
import { memo, useEffect, useRef, useState } from 'react';
import type { NodeProps } from '@xyflow/react';
import { useNodeActions } from './nodeCtx';
import type { MemoNodeData } from './toFlow';

function MemoNodeView({ data }: NodeProps) {
  const { memo: m } = data as MemoNodeData;
  const act = useNodeActions();
  const [v, setV] = useState(m.text);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setV(m.text), [m.text]);
  useEffect(() => {
    if (!m.text && act.canEdit()) ref.current?.focus();
    // 새 메모(빈 본문)를 만들었을 때만 본문에 포커스
  }, []);
  const ro = !act.canEdit();
  return (
    <div className="memo" id={`m-${m.id}`}>
      <div className="mh nopan" onPointerDown={(e) => act.memoDown(m.id, e)}>
        메모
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
export const MemoNode = memo(MemoNodeView, (a, b) => (a.data as MemoNodeData).memo === (b.data as MemoNodeData).memo);
