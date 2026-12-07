// 항목 키 풀기(§13.1 ‘작업본 시점 · 되돌리기’ item_changes) — Y 트랜잭션 하나가 바꾼 항목의 안정 id.
// collab 저장 흐름이 갱신마다 부른다(문서의 afterTransaction — 'update' 이벤트보다 먼저 온다). 순수 함수 · yjs만.
import type * as Y from 'yjs';

/** 이벤트 형과 상관없는 공유 타입(Transaction.changed의 키와 같은 형) */
type YType = Y.Transaction['changed'] extends Map<infer K, unknown> ? K : never;

const ITEM_TOPS = new Set(['entities', 'relations', 'views', 'memos']);

/** Y.Map처럼 보이는가(yjs를 값으로 가져오지 않는다 — 타입만) */
const isMap = (v: unknown): v is { get(k: string): unknown; forEach(f: (v: unknown, k: string) => void): void } =>
  !!v && typeof v === 'object' && typeof (v as { forEach?: unknown }).forEach === 'function' && typeof (v as { get?: unknown }).get === 'function';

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
    for (const k of subs) {
      add(k === null ? at.path : [...at.path, k]);
      // 새로 넣은(또는 통째로 바꾼) 엔터티 · 속성 맵 — 같은 트랜잭션에서 만든 하위 타입은 changed에 따로 오지 않으므로 하위 속성을 함께 센다(수정 1 TP2403-06)
      if (at.top === 'entities' && k !== null && (at.path.length === 0 || (at.path.length === 1 && k === 'attrs'))) {
        // 원격으로 받은 최상위 타입은 아직 Y.Map으로 구체화되지 않았을 수 있다 — 최상위는 문서에서 맵으로 꺼낸다
        const holder = (at.path.length === 0 ? tr.doc.getMap(at.top) : type) as unknown as { get(key: string): unknown };
        const v = holder.get(k);
        const attrs = at.path.length === 0 ? (isMap(v) ? v.get('attrs') : undefined) : v;
        if (isMap(attrs)) attrs.forEach((_a, aid) => out.add(aid));
      }
    }
  }
  return [...out].sort();
}
