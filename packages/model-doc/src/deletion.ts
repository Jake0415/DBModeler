// 제자리 지움 · 되살리기 최소 연산(§13.1). 3자 비교 · 선택 되돌리기 · 보정 트랜잭션은 collab(T-P2-403) · 뒤 작업 몫.
import * as Y from 'yjs';
import { entitiesMap, memosMap, relationsMap, viewsMap, type YMap } from './doc.js';
import { isLive } from './snapshot.js';
import { newId, type DelMark } from './schema.js';

export interface DeleteOptions {
  by: string;
  at?: string;
  grp?: string;
  /** 지우는 엔터티가 부모인 관계의 자식 FK 속성 처리 — keep(기본: 일반 속성으로 남김, W-9) · delete(같은 grp로 지움) */
  childFk?: 'keep' | 'delete';
}
export type DeleteResult = { ok: true; grp: string; relations: string[]; attrs: string[] } | { ok: false; reason: 'not-found' | 'already-deleted' };
export interface RestoreResult { restored: string[]; kept: { id: string; kind: 'relation'; reason: 'end-deleted' }[] }

const sortIds = (a: string[]) => a.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));

/** 엔터티 지움 = del 표시 + 그 엔터티를 끝으로 하는 살아 있는 관계를 같은 트랜잭션 · 같은 grp로 지움. 맵에서 지우지 않는다. */
export function deleteEntity(doc: Y.Doc, entityId: string, opts: DeleteOptions, origin?: unknown): DeleteResult {
  const e = entitiesMap(doc).get(entityId);
  if (!(e instanceof Y.Map)) return { ok: false, reason: 'not-found' };
  if (!isLive(e)) return { ok: false, reason: 'already-deleted' };
  const mark: DelMark = { at: opts.at ?? new Date().toISOString(), by: opts.by, grp: opts.grp ?? newId() };
  const relations: string[] = [], attrs: string[] = [];
  doc.transact(() => {
    e.set('del', mark);
    relationsMap(doc).forEach((r, id) => {
      if (!isLive(r)) return;
      const from = r.get('from'), to = r.get('to');
      if (from !== entityId && to !== entityId) return;
      r.set('del', mark);
      relations.push(id);
      if (opts.childFk === 'delete' && from === entityId && to !== entityId) {
        const child = entitiesMap(doc).get(String(to))?.get('attrs');
        const fk = r.get('fk');
        if (child instanceof Y.Map && fk instanceof Y.Map) {
          (fk as Y.Map<unknown>).forEach((_p, aid) => {
            const a = (child as Y.Map<YMap>).get(aid);
            if (isLive(a)) { a.set('del', mark); attrs.push(aid); }
          });
        }
      }
    });
  }, origin);
  return { ok: true, grp: mark.grp, relations: sortIds(relations), attrs: sortIds(attrs) };
}

const inGrp = (m: unknown, grp: string): m is YMap => m instanceof Y.Map && (m.get('del') as DelMark | undefined)?.grp === grp;

/** grp 단위 되살리기 = del 제거(한 트랜잭션). 관계는 양 끝 엔터티가 살아 있을 때만 — 아니면 지운 채로 두고 이유를 돌려준다. */
export function restoreGroup(doc: Y.Doc, grp: string, origin?: unknown): RestoreResult {
  const items: [string, YMap][] = [];
  const rels: [string, YMap][] = [];
  entitiesMap(doc).forEach((e, id) => {
    if (inGrp(e, grp)) items.push([id, e]);
    const attrs = e instanceof Y.Map ? e.get('attrs') : undefined;
    if (attrs instanceof Y.Map) (attrs as Y.Map<YMap>).forEach((a, aid) => { if (inGrp(a, grp)) items.push([aid, a]); });
  });
  for (const m of [viewsMap(doc), memosMap(doc)]) m.forEach((v, id) => { if (inGrp(v, grp)) items.push([id, v]); });
  relationsMap(doc).forEach((r, id) => { if (inGrp(r, grp)) rels.push([id, r]); });
  const result: RestoreResult = { restored: [], kept: [] };
  if (!items.length && !rels.length) return result;
  doc.transact(() => {
    for (const [id, m] of items) { m.delete('del'); result.restored.push(id); }
    for (const [id, r] of rels) {
      const ends = [r.get('from'), r.get('to')].map((x) => entitiesMap(doc).get(String(x)));
      if (ends.every((x) => isLive(x))) { r.delete('del'); result.restored.push(id); }
      else result.kept.push({ id, kind: 'relation', reason: 'end-deleted' });
    }
  }, origin);
  sortIds(result.restored);
  result.kept.sort((x, y) => (x.id < y.id ? -1 : 1));
  return result;
}

export type ReviveResult = { ok: true; attrs: string[] } | { ok: false; reason: 'not-found' | 'not-deleted' };

/**
 * 엔터티 하나 되살리기(T-P2-403b — 가져오기 revive · source = deleted). 엔터티의 지움 표시와, 같은 grp로 함께 지운 속성의 표시를 걷는다.
 * restoreGroup과 달리 같은 grp의 다른 엔터티 · 관계는 건드리지 않는다(가져오기는 테이블 하나씩 되살리고 관계는 파일에서 다시 잇는다).
 */
export function reviveEntity(doc: Y.Doc, entityId: string, origin?: unknown): ReviveResult {
  const e = entitiesMap(doc).get(entityId);
  if (!(e instanceof Y.Map)) return { ok: false, reason: 'not-found' };
  if (isLive(e)) return { ok: false, reason: 'not-deleted' };
  const em = e as unknown as YMap;
  const grp = (em.get('del') as DelMark | undefined)?.grp;
  const attrs: string[] = [];
  doc.transact(() => {
    em.delete('del');
    const am = em.get('attrs');
    if (grp !== undefined && am instanceof Y.Map) (am as Y.Map<YMap>).forEach((a, aid) => { if (inGrp(a, grp)) { a.delete('del'); attrs.push(aid); } });
  }, origin);
  return { ok: true, attrs: sortIds(attrs) };
}
