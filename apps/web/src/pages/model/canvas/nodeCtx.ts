/**
 * 노드 → 화면 동작 — 값이 바뀌지 않는 문맥(ref 뒤 함수)이라 300개 노드가 다시 그려지지 않는다.
 */
import { createContext, useContext, type PointerEvent as RPointerEvent } from 'react';
import type { DictSearchItem } from '@neodb/api-client';

export interface AttrCommitOpts {
  /** 고른 용어(없으면 입력 그대로) */
  term: DictSearchItem | null;
  /** Shift+Enter면 다음 행을 이어 열지 않음 */
  shift: boolean;
  /** 단어 후보로 등록할 단어(‘단어 후보 등록’을 고름 — BH-model-170) */
  cand?: string;
}
export interface NodeActions {
  canEdit(): boolean;
  headDown(id: string, e: RPointerEvent): void;
  memoDown(id: string, e: RPointerEvent): void;
  focusEntity(id: string): void;
  clickEntity(id: string): void;
  renameStart(id: string): void;
  /** term = 엔터티 용어 제안에서 고른 것(물리명 = 약어) */
  renameCommit(id: string, value: string, term?: DictSearchItem | null): void;
  renameCancel(id: string): void;
  attrStart(eid: string, aid: string): void;
  attrCommit(eid: string, aid: string | null, value: string, o: AttrCommitOpts): void;
  attrCancel(eid: string, aid: string | null): void;
  memoCommit(id: string, text: string): void;
  memoDelete(id: string): void;
  search(q: string, similar: boolean, signal?: AbortSignal): Promise<DictSearchItem[]>;
  /** 엔터티 용어 검색(이름 입력 칸 제안 — BH-model-149) */
  searchEntity(q: string): Promise<DictSearchItem[]>;
}
export const NodeActionsContext = createContext<NodeActions | null>(null);
export function useNodeActions(): NodeActions {
  const a = useContext(NodeActionsContext);
  if (!a) throw new Error('모델 캔버스 노드는 NodeActionsContext 안에서만 그린다');
  return a;
}
