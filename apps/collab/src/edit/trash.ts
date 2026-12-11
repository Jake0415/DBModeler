// 지운 항목 묶음(T-P3-013 · F-529) — 최신 문서에서 묶음을 읽고 완전히 지운다. 묶는 규칙 · 이름은 화면과 같다(apps/web pages/model/trash/groups.ts delGroups · 목업 app.js delGroups).
// 항목 키는 화면 · api와 같은 @neodb/domain trashItemKey.
import * as Y from 'yjs';
import { trashItemKey, type TrashGroupNow, type TrashKind } from '@neodb/domain';
import { entitiesMap, hideKey, memosMap, relationsMap, viewsMap, type DelMark, type YMap } from '@neodb/model-doc';

export interface TrashItem { kind: TrashKind; id: string; eid: string | null; name: string }
export interface TrashGroup { now: TrashGroupNow; items: TrashItem[] }

const markOf = (m: unknown): DelMark | null => {
  if (!(m instanceof Y.Map)) return null;
  const d = m.get('del') as Partial<DelMark> | null | undefined;
  return d && typeof d === 'object' && typeof d.grp === 'string' ? { at: String(d.at ?? ''), by: String(d.by ?? ''), grp: d.grp } : null;
};
const str = (m: Y.Map<unknown>, k: string): string => { const v = m.get(k); return typeof v === 'string' ? v : ''; };
const attrsOf = (e: unknown): Y.Map<unknown> | null => { const a = e instanceof Y.Map ? e.get('attrs') : undefined; return a instanceof Y.Map ? a : null; };

function labelOf(items: readonly TrashItem[], n: TrashGroupNow['n']): string {
  const first = (k: TrashKind): string => items.find((i) => i.kind === k)!.name;
  if (n.E) return `엔터티 삭제 · ${first('E')}${n.E > 1 ? ` 외 ${n.E - 1}` : ''}`;
  if (n.R) return `관계 삭제 · ${first('R')}`;
  if (n.A) return `속성 삭제 · ${first('A')}${n.A > 1 ? ` 외 ${n.A - 1}` : ''}`;
  return n.V ? `보기 삭제 · ${first('V')}` : '메모 삭제';
}

/** 지금 문서의 묶음 하나 — 없으면 null. at · by는 가장 늦게 지운 항목의 것 */
export function trashGroupOf(doc: Y.Doc, grp: string): TrashGroup | null {
  const items: TrashItem[] = [];
  const n: TrashGroupNow['n'] = { E: 0, A: 0, R: 0, M: 0, V: 0 };
  let at = '', by = '';
  const add = (m: unknown, kind: TrashKind, id: string, eid: string | null, name: () => string): void => {
    const d = markOf(m);
    if (d?.grp !== grp) return;
    items.push({ kind, id, eid, name: name() });
    n[kind]++;
    if (d.at >= at) { at = d.at; by = d.by; }
  };
  const ents = entitiesMap(doc);
  const eName = (id: string): string => { const e = ents.get(id); return (e instanceof Y.Map && str(e, 'name')) || id; };
  ents.forEach((e, id) => {
    add(e, 'E', id, null, () => eName(id));
    attrsOf(e)?.forEach((a, aid) => add(a, 'A', aid, id, () => `${eName(id)} · ${str(a as YMap, 'name') || aid}`));
  });
  relationsMap(doc).forEach((r, id) => add(r, 'R', id, null, () => str(r, 'name') || `${eName(str(r, 'from'))} → ${eName(str(r, 'to'))}`));
  memosMap(doc).forEach((m, id) => add(m, 'M', id, null, () => str(m, 'text').slice(0, 20) || '메모'));
  viewsMap(doc).forEach((v, id) => add(v, 'V', id, null, () => str(v, 'name') || id));
  if (items.length === 0) return null;
  return { items, now: { grp, label: labelOf(items, n), at, by, n, itemKeys: items.map((i) => trashItemKey(i)) } };
}

/**
 * 묶음 항목을 맵에서 없앤다(한 Y 트랜잭션) — 되살릴 수 없다. 속성은 소속 엔터티 안에서만 찾는다(같은 id가 다른 엔터티에 있어도 건드리지 않는다).
 * 엔터티를 없애면 그 안의 속성(다른 묶음으로 지운 속성 포함)과 모든 보기의 그 엔터티 배치(pos)도 함께 사라진다. 없앤 관계를 숨기던 보기의 표시도 지운다(남으면 참조 손상).
 */
export function purgeItems(doc: Y.Doc, items: readonly TrashItem[]): void {
  const ents = entitiesMap(doc), rels = relationsMap(doc), views = viewsMap(doc), memos = memosMap(doc);
  doc.transact(() => {
    for (const it of items) {
      if (it.kind === 'A') attrsOf(ents.get(it.eid!))?.delete(it.id);
      else if (it.kind === 'E') {
        ents.delete(it.id);
        views.forEach((v) => { const pos = v instanceof Y.Map ? v.get('pos') : undefined; if (pos instanceof Y.Map && pos.has(it.id)) pos.delete(it.id); });
      }
      else if (it.kind === 'M') memos.delete(it.id);
      else if (it.kind === 'V') views.delete(it.id);
      else {
        rels.delete(it.id);
        views.forEach((v) => { if (v instanceof Y.Map && v.has(hideKey(it.id))) v.delete(hideKey(it.id)); });
      }
    }
  });
}
