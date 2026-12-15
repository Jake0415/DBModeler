// 보기 쓰기(T-P3-012) — 숨긴 관계선(F-451 · F-756 — BH-model-408) · 보기 순서(F-694).
// 숨김은 보기 맵의 키 'hide:<관계 id>' = true 하나씩(두 사람이 다른 관계를 동시에 숨겨도 잃지 않음), 보이기는 그 키를 뺀다.
// 순서는 보기 맵의 ord(분수 순번 — 속성 ord와 같은 방식). 칸 없는 옛 보기는 id 순이고, 처음 옮길 때 지금 순서대로 1, 2, …를 매긴다.
import type * as Y from 'yjs';
import { addView, entitiesMap, relationsMap, viewsMap, type YMap } from './doc.js';
import { HIDE_PREFIX, hideKey } from './mark-values.js';
import { byOrder, isLive, viewOrder } from './snapshot.js';
import type { ViewInput } from './schema.js';

function liveView(doc: Y.Doc, id: string): YMap {
  const v = viewsMap(doc).get(id);
  if (!isLive(v)) throw new Error(`보기 ${id}가 없거나 지웠습니다`);
  return v;
}

/**
 * 관계선 숨기기 · 보이기 — 여러 관계를 한 갱신으로. 숨길 관계는 살아 있어야 한다(없거나 지웠으면 던지고 문서는 그대로).
 * 돌려준 값 = 실제로 바뀐 관계 수(이미 그 상태면 0 · 갱신 없음).
 */
export function setRelationHidden(doc: Y.Doc, viewId: string, relationIds: string | readonly string[], hidden: boolean, origin?: unknown): number {
  const v = liveView(doc, viewId);
  const ids = typeof relationIds === 'string' ? [relationIds] : [...relationIds];
  if (hidden) for (const id of ids) if (!isLive(relationsMap(doc).get(id))) throw new Error(`관계 ${id}가 없거나 지웠습니다`);
  const todo = ids.filter((id, i) => ids.indexOf(id) === i && (v.get(hideKey(id)) === true) !== hidden);
  if (!todo.length) return 0;
  doc.transact(() => { for (const id of todo) { if (hidden) v.set(hideKey(id), true); else v.delete(hideKey(id)); } }, origin);
  return todo.length;
}

/** 보기에서 숨긴 관계 id(살아 있는 관계만 · id 순) — liveItems ViewSnap.hide와 같다 */
export function hiddenRelationsOf(doc: Y.Doc, viewId: string): string[] {
  const v = viewsMap(doc).get(viewId);
  if (!isLive(v)) return [];
  const out: string[] = [];
  for (const [k, val] of v.entries()) {
    const rid = k.slice(HIDE_PREFIX.length);
    if (k.startsWith(HIDE_PREFIX) && val === true && isLive(relationsMap(doc).get(rid))) out.push(rid);
  }
  return out.sort();
}

const ordOf = viewOrder; // 순서(ord) — 없으면 옛 스냅샷 복원 때 매긴 자동 순번(TP3012-R2-01)

/** 살아 있는 보기의 지금 순서(liveItems와 같은 정렬) */
function orderedViews(doc: Y.Doc): { id: string; m: YMap }[] {
  const list: { id: string; m: YMap }[] = [];
  viewsMap(doc).forEach((m, id) => { if (isLive(m)) list.push({ id, m }); });
  return list.sort(byOrder((x) => ordOf(x.m)));
}

/**
 * 보기 옮기기 — viewId를 beforeId 앞으로(null이면 맨 끝). 한 갱신.
 * 모든 보기에 ord가 있으면 옮기는 보기 하나만 이웃 사이 값으로 쓴다(동시에 다른 보기를 옮겨도 둘 다 남는다).
 * ord 없는 보기가 있으면(옛 문서) 새 순서대로 1, 2, …를 매긴다(값이 바뀌는 보기만 쓴다). 돌려준 값 = 순서가 바뀌었나.
 */
export function moveView(doc: Y.Doc, viewId: string, beforeId: string | null, origin?: unknown): boolean {
  liveView(doc, viewId);
  if (beforeId !== null) liveView(doc, beforeId);
  if (beforeId === viewId) return false;
  const list = orderedViews(doc);
  const from = list.findIndex((x) => x.id === viewId);
  const me = list.splice(from, 1)[0]!;
  const at = beforeId === null ? list.length : list.findIndex((x) => x.id === beforeId);
  if (at === from) return false;
  list.splice(at, 0, me);
  doc.transact(() => {
    if (list.every((x) => ordOf(x.m) !== null)) {
      const prev = at > 0 ? ordOf(list[at - 1]!.m)! : null, next = at < list.length - 1 ? ordOf(list[at + 1]!.m)! : null;
      me.m.set('ord', prev === null ? next! - 1 : next === null ? prev + 1 : (prev + next) / 2);
    } else {
      list.forEach((x, i) => { if (ordOf(x.m) !== i + 1) x.m.set('ord', i + 1); });
    }
  }, origin);
  return true;
}

/** 가져온 테이블 보기 배치 — 목업 dbcat.js(가져오기) · import.html과 같은 칸: 네 개씩 가로 380 · 세로 300 간격, 왼쪽 위 (60, 60)부터 */
export const IMPORT_VIEW_GRID = { x0: 60, y0: 60, dx: 380, dy: 300, cols: 4 } as const;

/**
 * 가져온 테이블 보기 만들기(T-P5-214 · 12-c3-contract §3-3 — ‘가져온 테이블 (DB 카탈로그 <판>)’). 엔터티 순서대로 IMPORT_VIEW_GRID 칸에 놓고
 * 보기에 가져오기 묶음 id(imp)를 단다. 같은 id는 한 번만. 살아 있지 않은 엔터티가 있으면 던지고 문서는 그대로. 보기 순서는 createView와 같다(맨 끝).
 */
export function createImportView(doc: Y.Doc, input: { id?: string; name: string; imp: string; entityIds: readonly string[] }, origin?: unknown): string {
  const ids = [...new Set(input.entityIds)];
  const ents = entitiesMap(doc);
  for (const id of ids) if (!isLive(ents.get(id))) throw new Error(`엔터티 ${id}가 없거나 지웠습니다`);
  const g = IMPORT_VIEW_GRID;
  const pos = ids.map((entity, i) => ({ entity, x: g.x0 + (i % g.cols) * g.dx, y: g.y0 + Math.floor(i / g.cols) * g.dy }));
  return createView(doc, { ...(input.id ? { id: input.id } : {}), name: input.name, imp: input.imp, pos }, origin);
}

/** 보기 만들기 — 순서 칸을 쓰는 문서(보기에 ord가 하나라도 있음)면 맨 끝 순번을 준다. 없으면 옛 방식(id 순) */
export function createView(doc: Y.Doc, input: ViewInput, origin?: unknown): string {
  let max: number | null = null;
  viewsMap(doc).forEach((m) => { const o = ordOf(m); if (o !== null && (max === null || o > max)) max = o; });
  let id = '';
  doc.transact(() => { id = addView(doc, { ...input, ord: input.ord ?? (max === null ? null : max + 1) }); }, origin);
  return id;
}
