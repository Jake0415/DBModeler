/**
 * 지운 항목 묶음(T-P2-406r — BH-model-514 · 515 · W-2 · 목업 app.js delGroups 2089 · model.html trashRestore 2471).
 * model-doc에 묶음 목록 함수가 없어(확인 필요 3) 웹 순수 함수로 DelMark{at, by, grp}만 읽는다. 영구 삭제(516)는 계약 없음 — 만들지 않는다(F-529).
 * 지운 사람: 나 = ‘나’, 이름을 아는 사람(접속자 목록) = 이름, 모르면 ‘다른 사용자’(확인 필요 4 · F-530).
 */
import * as Y from 'yjs';
import { entitiesMap, memosMap, relationsMap, restoreGroup, transactAtomic, viewsMap, type DelMark, type RestoreResult, type YMap } from '@neodb/model-doc';

export type TrashKind = 'E' | 'A' | 'R' | 'M' | 'V';
export interface TrashItem {
  kind: TrashKind;
  id: string;
  /** 속성이면 그 엔터티 id */
  eid: string | null;
  name: string;
}
export interface DelGroup {
  grp: string;
  /** 가장 늦게 지운 때(ISO) */
  at: string;
  by: string;
  byName: string;
  label: string;
  n: Record<TrashKind, number>;
  items: TrashItem[];
}

const markOf = (m: unknown): DelMark | null => {
  if (!(m instanceof Y.Map)) return null;
  const d = m.get('del') as Partial<DelMark> | undefined | null;
  return d && typeof d === 'object' && typeof d.grp === 'string' ? { at: String(d.at ?? ''), by: String(d.by ?? ''), grp: d.grp } : null;
};
const str = (m: YMap, k: string) => {
  const v = m.get(k);
  return typeof v === 'string' ? v : '';
};

/** 함께 지운 것은 한 묶음 — 최근 순 */
export function delGroups(doc: Y.Doc, ctx: { me: string; names?: (id: string) => string | undefined }): DelGroup[] {
  const g = new Map<string, DelGroup>();
  const add = (mark: DelMark, it: TrashItem) => {
    let o = g.get(mark.grp);
    if (!o) {
      o = { grp: mark.grp, at: '', by: '', byName: '', label: '', n: { E: 0, A: 0, R: 0, M: 0, V: 0 }, items: [] };
      g.set(mark.grp, o);
    }
    o.items.push(it);
    o.n[it.kind] += 1;
    if (mark.at >= o.at) {
      o.at = mark.at;
      o.by = mark.by;
    }
  };
  const ents = entitiesMap(doc);
  ents.forEach((e, id) => {
    const em = markOf(e);
    if (em) add(em, { kind: 'E', id, eid: null, name: str(e, 'name') || id });
    const attrs = e instanceof Y.Map ? e.get('attrs') : undefined;
    if (attrs instanceof Y.Map)
      (attrs as Y.Map<YMap>).forEach((a, aid) => {
        const am = markOf(a);
        if (am) add(am, { kind: 'A', id: aid, eid: id, name: `${str(e, 'name') || id} · ${str(a, 'name') || aid}` });
      });
  });
  const eName = (id: string) => {
    const e = ents.get(id);
    return e instanceof Y.Map ? str(e, 'name') || id : id;
  };
  relationsMap(doc).forEach((r, id) => {
    const m = markOf(r);
    if (m) add(m, { kind: 'R', id, eid: null, name: str(r, 'name') || `${eName(str(r, 'from'))} → ${eName(str(r, 'to'))}` });
  });
  memosMap(doc).forEach((x, id) => {
    const m = markOf(x);
    if (m) add(m, { kind: 'M', id, eid: null, name: str(x, 'text').slice(0, 20) || '메모' });
  });
  viewsMap(doc).forEach((v, id) => {
    const m = markOf(v);
    if (m) add(m, { kind: 'V', id, eid: null, name: str(v, 'name') || id });
  });
  const first = (o: DelGroup, k: TrashKind) => o.items.find((i) => i.kind === k)!.name;
  return [...g.values()]
    .map((o) => ({
      ...o,
      byName: o.by === ctx.me ? (ctx.names?.(o.by) ?? '나') : (ctx.names?.(o.by) ?? '다른 사용자'),
      label: o.n.E
        ? `엔터티 삭제 · ${first(o, 'E')}${o.n.E > 1 ? ` 외 ${o.n.E - 1}` : ''}`
        : o.n.R
          ? `관계 삭제 · ${first(o, 'R')}`
          : o.n.A
            ? `속성 삭제 · ${first(o, 'A')}${o.n.A > 1 ? ` 외 ${o.n.A - 1}` : ''}`
            : o.n.V
              ? `보기 삭제 · ${first(o, 'V')}`
              : '메모 삭제',
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** 묶음 개수 글 — ‘엔터티 1 · 관계 1’ */
export function countText(n: Record<TrashKind, number>): string {
  const L: [TrashKind, string][] = [['E', '엔터티'], ['A', '속성'], ['R', '관계'], ['M', '메모'], ['V', '보기']];
  return L.filter(([k]) => n[k]).map(([k, t]) => `${t} ${n[k]}`).join(' · ');
}

/** [되살리기] — restoreGroup을 transactAtomic 안에서(갱신 1회 · 실행 취소 한 건) */
export function restoreTrash(doc: Y.Doc, grp: string, origin?: unknown): RestoreResult {
  return transactAtomic(doc, (w) => restoreGroup(w, grp), origin);
}
