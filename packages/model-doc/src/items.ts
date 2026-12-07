// 항목 키 풀기(§13.1 ‘작업본 시점 · 되돌리기’ item_changes) — Y 트랜잭션 하나가 바꾼 항목의 안정 id.
// collab 저장 흐름이 갱신마다 부른다(문서의 afterTransaction — 'update' 이벤트보다 먼저 온다). 순수 함수 · yjs만.
import type * as Y from 'yjs';

/** 이벤트 형과 상관없는 공유 타입(Transaction.changed의 키와 같은 형) */
type YType = Y.Transaction['changed'] extends Map<infer K, unknown> ? K : never;

const ITEM_TOPS = new Set(['entities', 'relations', 'views', 'memos']);

/** 공유 타입의 최상위 이름과, 최상위에서 그 타입까지의 키 경로. 맵 경로가 아니면(배열 · 글 안) null */
function pathOf(doc: Y.Doc, type: YType): { top: string; path: string[] } | null {
  const path: string[] = [];
  let cur: YType = type;
  while (cur._item !== null) {
    const sub = cur._item.parentSub;
    if (sub === null) return null;
    path.unshift(sub);
    cur = cur._item.parent as YType;
  }
  for (const [name, t] of doc.share) if (t === cur) return { top: name, path };
  return null;
}

/**
 * 트랜잭션이 바꾼 항목의 안정 id(정렬 · 중복 없음). 엔터티 칸 → 엔터티 id, 속성(속성 맵 안) → 속성 id, 관계 칸 · FK 짝 → 관계 id,
 * 보기 칸 · 위치 → 보기 id, 메모 → 메모 id. meta는 항목이 아니다.
 */
export function itemKeysOfTransaction(tr: Y.Transaction): string[] {
  const out = new Set<string>();
  for (const [type, subs] of tr.changed) {
    const at = pathOf(tr.doc, type);
    if (!at || !ITEM_TOPS.has(at.top)) continue;
    const add = (full: string[]): void => {
      if (full.length === 0) return;
      if (at.top === 'entities' && full[1] === 'attrs' && full.length >= 3) out.add(full[2]!);
      else out.add(full[0]!);
    };
    if (subs.size === 0) add(at.path);
    for (const k of subs) add(k === null ? at.path : [...at.path, k]);
  }
  return [...out].sort();
}
