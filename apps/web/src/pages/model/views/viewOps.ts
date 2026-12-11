/**
 * 보기 쓰기(T-P2-406g) — views 맵만 바꾼다(엔터티 · 관계는 그대로). 모든 쓰기는 transactAtomic(doc, fn, LOCAL) 한 번(406 쓰기 규칙).
 * - 보기 삭제 = del 표시(map.delete 금지 — §13.1).
 * - 배치 = pos(엔터티 id → { x, y })에 넣기, 보기에서 빼기 = pos에서 그 엔터티 키를 뺀다. pos는 항목 맵이 아니라 보기 안의 위치 표라
 *   del 표시 칸이 없다(model-doc 검사: 값은 점만) — 스스로 정한 것(보고). 복제는 위치 · 숨긴 관계선을 그대로 복사.
 */
import * as Y from 'yjs';
import { addView, createView as mdCreateView, hiddenRelationsOf, newId, setRelationHidden, transactAtomic, viewsMap, type LiveItems, type ViewPos, type YMap } from '@neodb/model-doc';
import { LOCAL } from '../collabPort';
import { positionsOf, snap } from '../canvas/toFlow';
import { ALL_VIEW, RESERVED_VIEWS } from '../edits';

const run = <T>(doc: Y.Doc, fn: (w: Y.Doc) => T): T => transactAtomic(doc, fn, LOCAL);

function viewOf(w: Y.Doc, id: string): YMap {
  const v = viewsMap(w).get(id);
  if (!(v instanceof Y.Map) || v.get('del')) throw new Error(`보기 ${id}가 없습니다`);
  return v;
}
const posOf = (v: YMap) => v.get('pos') as Y.Map<{ x: number; y: number }>;

/** 새 보기 — 순서 칸(ord)을 쓰는 문서면 맨 끝(F-694) */
export function createView(doc: Y.Doc, name: string, pos: ViewPos[], hide: readonly string[] = []): string {
  return run(doc, (w) => mdCreateView(w, { name: name.trim(), pos, hide }));
}

/** 관계선만 숨기기 · 다시 보이기(BH-model-408) — 돌려준 값 = 숨겼나 */
export function toggleHide(doc: Y.Doc, viewId: string, relId: string): boolean {
  return run(doc, (w) => {
    if (viewId in RESERVED_VIEWS && !viewsMap(w).has(viewId)) addView(w, { id: viewId, name: RESERVED_VIEWS[viewId]! });
    const on = !hiddenRelationsOf(w, viewId).includes(relId);
    setRelationHidden(w, viewId, relId, on);
    return on;
  });
}

/** 복제 — 전체 보기면 모든 엔터티를 지금 위치로(BH-model-412) */
export function duplicateView(doc: Y.Doc, srcId: string, name: string, items: LiveItems): string {
  const pos: ViewPos[] =
    srcId === ALL_VIEW
      ? [...positionsOf(items, ALL_VIEW)].map(([entity, p]) => ({ entity, x: p.x, y: p.y }))
      : [...(items.views.find((v) => v.id === srcId)?.pos ?? [])];
  return createView(doc, name, pos, items.views.find((v) => v.id === srcId)?.hide);
}

/** 이름 바꾸기 — 같은 이름이면 쓰지 않고 false */
export function renameView(doc: Y.Doc, id: string, name: string): boolean {
  if (id in RESERVED_VIEWS) return false;
  return run(doc, (w) => {
    const v = viewOf(w, id);
    if (v.get('name') === name.trim()) return false;
    v.set('name', name.trim());
    return true;
  });
}

export function deleteView(doc: Y.Doc, id: string, by: string): void {
  if (id in RESERVED_VIEWS) throw new Error('예약 보기는 지울 수 없습니다');
  run(doc, (w) => viewOf(w, id).set('del', { at: new Date().toISOString(), by, grp: newId() }));
}

/** 놓은 자리(8px 격자)에 배치 */
export function placeAt(doc: Y.Doc, viewId: string, eid: string, x: number, y: number): void {
  run(doc, (w) => posOf(viewOf(w, viewId)).set(eid, { x: snap(x), y: snap(y) }));
}

/** 여러 보기에 배치/빼기(‘보기에 배치…’ — BH-model-405). 바뀐 것이 없으면 쓰지 않는다 */
export function setPlacement(doc: Y.Doc, eid: string, want: ReadonlySet<string>, among: readonly string[]): { add: number; del: number } {
  const plan = (w: Y.Doc) => among.map((id) => ({ id, has: posOf(viewOf(w, id)).has(eid), want: want.has(id) })).filter((p) => p.has !== p.want);
  if (!plan(doc).length) return { add: 0, del: 0 };
  return run(doc, (w) => {
    let add = 0, del = 0;
    for (const p of plan(w)) {
      const m = posOf(viewOf(w, p.id));
      if (p.want) {
        // 그 보기의 다른 엔터티 오른쪽 아래 빈 자리
        let mx = 0, my = 0;
        m.forEach((q) => ((mx = Math.max(mx, q.x)), (my = Math.max(my, q.y))));
        m.set(eid, m.size ? { x: snap(mx + 48), y: snap(my + 48) } : { x: 40, y: 40 });
        add += 1;
      } else {
        m.delete(eid);
        del += 1;
      }
    }
    return { add, del };
  });
}

/** 지금 보기에서 빼기 — 없었으면 false */
export function unplace(doc: Y.Doc, viewId: string, eid: string): boolean {
  if (!posOf(viewOf(doc, viewId)).has(eid)) return false;
  run(doc, (w) => posOf(viewOf(w, viewId)).delete(eid));
  return true;
}
