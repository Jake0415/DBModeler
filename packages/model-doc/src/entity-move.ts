// 엔터티 다른 영역으로 옮기기 — 문서 편집(T-P5-103 · ERD-06 · 101 계약 modelEntitiesMove · EntityMoveImpact).
// 두 문서(원본 · 대상 영역 작업본)를 한 번에 바꿀 수는 없으므로 순서를 정한다: ① 원본에서 빼기(moveOutEntity — 제자리 지움, grp = 이동 묶음 id) →
// ② 대상에 넣기(moveInEntity — 원본 문서에 남은 지운 엔터티 내용을 그대로 읽어 넣는다: 서버 재시작 · 재시도에도 같은 결과) →
// 대상이 실패하면 ③ 원본 되돌리기(revertMoveOut — 그 grp만 되살림). 다른 작업 중 영역의 참조 사본은 ④ followMovedRef로 새 원본을 따라간다.
// 모든 쓰기는 문서마다 갱신 하나(transactAtomic — 중간에 던지면 문서 그대로). 실행 순서 · 권한 · 이동 중 편집 막기는 collab(묶음 move_*)이 맡는다.
import * as Y from 'yjs';
import { addRelation, attrsOf, entitiesMap, relationsMap, viewsMap, type YMap } from './doc.js';
import { transactAtomic } from './atomic.js';
import { ALL_VIEW, nextEntitySeq } from './edits.js';
import { matchRefAttrs } from './ref-refresh.js';
import { isLive } from './snapshot.js';
import { newId, type DelMark, type EntityRef } from './schema.js';

/** 끊기는 관계 — other = 원본에 남는 상대 엔터티, side = 옮기는 엔터티가 그 관계의 부모(from)인가 자식(to)인가 */
export interface MoveCutRelation { id: string; other: string; side: 'parent' | 'child' }

/**
 * 이동 영향(문서에서 셀 수 있는 몫 — 계약 EntityMoveImpact의 attrs · selfRelations · cutRelations · fkToPlain · targetRef).
 * 다른 영역의 참조(따라감 · 다음 버전)는 서버(102)가 영역 목록으로 채운다.
 */
export interface EntityMovePlanDoc {
  entityId: string;
  name: string;
  /** 함께 옮겨지는 살아 있는 속성 수 */
  attrs: number;
  /** 자기 참조 관계(함께 옮겨 대상에서 다시 잇는다) — id 순 */
  selfRelations: string[];
  /** 끊기는 관계(원본에 남는 엔터티와의 관계) — id 순 */
  cutRelations: MoveCutRelation[];
  /** 일반 속성으로 남는 FK 속성(X-02) — 끊기는 관계의 자식 쪽 속성(엔터티 · 속성 순) */
  fkToPlain: Array<{ entity: string; attr: string }>;
  /** 대상에 있던 같은 엔터티의 참조 사본 id(X-03 — 실체로 바뀌고 그 id 유지). 없으면 null */
  targetRef: string | null;
  /** 대상 문서에서 쓸 엔터티 id */
  targetId: string;
}

const cmp = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0);
const refOf = (e: YMap): { area?: unknown; id?: unknown } | null => {
  const r = e.get('ref');
  return r && typeof r === 'object' ? (r as { area?: unknown; id?: unknown }) : null;
};

/** 대상 문서에서 원본 엔터티의 참조 사본(살아 있는 것) id — ref.area = 원본 영역 · ref.id = 원본 id */
function targetRefOf(target: Y.Doc, srcArea: string, entityId: string): string | null {
  let found: string | null = null;
  entitiesMap(target).forEach((e, id) => {
    if (found !== null || !isLive(e)) return;
    const r = refOf(e);
    if (r && r.area === srcArea && r.id === entityId) found = id;
  });
  return found;
}

/** 대상에서 쓸 id — 맵에 없으면 원본 id, 있으면 원본영역_원본ID(겹치면 _2 · _3 …, 도메인 refLocalId와 같은 꼴) */
function freeEntityId(target: Y.Doc, srcArea: string, entityId: string): string {
  const m = entitiesMap(target);
  if (!m.has(entityId)) return entityId;
  const base = `${srcArea}_${entityId}`;
  let id = base;
  for (let k = 2; m.has(id); k += 1) id = `${base}_${k}`;
  return id;
}

const srcAreaOf = (src: Y.Doc): string => String(src.getMap('meta').get('area') ?? '');

/** 원본 엔터티 · 관계 분류 — 살아 있는 관계만 */
function relationsOf(src: Y.Doc, entityId: string, live: (r: YMap) => boolean): { self: string[]; cut: MoveCutRelation[] } {
  const self: string[] = [], cut: MoveCutRelation[] = [];
  relationsMap(src).forEach((r, id) => {
    if (!live(r)) return;
    const from = String(r.get('from')), to = String(r.get('to'));
    if (from === entityId && to === entityId) self.push(id);
    else if (from === entityId) cut.push({ id, other: to, side: 'parent' });
    else if (to === entityId) cut.push({ id, other: from, side: 'child' });
  });
  return { self: self.sort(cmp), cut: cut.sort((a, b) => cmp(a.id, b.id)) };
}

/**
 * 이동 영향 — 원본의 살아 있는 보통 엔터티만(없거나 지운 · 참조 사본이면 null). target을 주면 targetRef · targetId를 대상 문서로 정한다.
 * 화면(105)의 확인 창 · 서버(102)의 move-plan impact가 같은 함수를 쓴다.
 */
export function planEntityMove(src: Y.Doc, entityId: string, target?: Y.Doc | null): EntityMovePlanDoc | null {
  const e = entitiesMap(src).get(entityId);
  if (!isLive(e) || refOf(e) !== null) return null;
  const srcArea = srcAreaOf(src);
  let attrs = 0;
  attrsOf(src, entityId)?.forEach((a) => { if (isLive(a)) attrs += 1; });
  const { self, cut } = relationsOf(src, entityId, isLive);
  const fk: Array<{ entity: string; attr: string }> = [];
  for (const c of cut) {
    const r = relationsMap(src).get(c.id)!;
    const child = c.side === 'parent' ? c.other : entityId;
    const m = r.get('fk');
    if (m instanceof Y.Map) (m as Y.Map<unknown>).forEach((_p, aid) => fk.push({ entity: child, attr: aid }));
  }
  fk.sort((a, b) => cmp(a.entity, b.entity) || cmp(a.attr, b.attr));
  const targetRef = target ? targetRefOf(target, srcArea, entityId) : null;
  return {
    entityId, name: String(e.get('name') ?? ''), attrs, selfRelations: self, cutRelations: cut,
    fkToPlain: fk.filter((x, i) => i === 0 || x.entity !== fk[i - 1]!.entity || x.attr !== fk[i - 1]!.attr),
    targetRef, targetId: targetRef ?? (target ? freeEntityId(target, srcArea, entityId) : entityId),
  };
}

export interface MoveOutOptions { by: string; grp: string; at?: string }
export type MoveOutResult = { ok: true; grp: string; relations: string[] } | { ok: false; reason: 'not-found' | 'ref-entity' };

/**
 * ① 원본에서 빼기 — 엔터티와 그 엔터티를 끝으로 하는 살아 있는 관계(끊기는 관계 · 자기 참조)를 같은 grp로 제자리 지움(한 갱신).
 * 남는 엔터티의 FK 속성은 관계만 지워져 일반 속성으로 남는다(X-02 — 속성은 지우지 않음). 지운 엔터티 내용은 문서에 남아 ② 대상 넣기의 근거가 된다.
 */
export function moveOutEntity(src: Y.Doc, entityId: string, opts: MoveOutOptions, origin?: unknown): MoveOutResult {
  const e = entitiesMap(src).get(entityId);
  if (!isLive(e)) return { ok: false, reason: 'not-found' };
  if (refOf(e) !== null) return { ok: false, reason: 'ref-entity' };
  const mark: DelMark = { at: opts.at ?? new Date().toISOString(), by: opts.by, grp: opts.grp };
  return transactAtomic(src, (w) => {
    entitiesMap(w).get(entityId)!.set('del', mark);
    const { self, cut } = relationsOf(w, entityId, isLive);
    const relations = [...self, ...cut.map((c) => c.id)].sort(cmp);
    for (const id of relations) relationsMap(w).get(id)!.set('del', mark);
    return { ok: true as const, grp: opts.grp, relations };
  }, origin);
}

const inGrp = (m: unknown, grp: string): m is YMap => m instanceof Y.Map && (m.get('del') as DelMark | undefined)?.grp === grp;

export interface MoveInOptions {
  /** ① 원본에서 뺄 때의 grp(이동 묶음 id) — 원본 문서의 엔터티 · 자기 참조가 이 grp로 지워져 있어야 넣는다 */
  grp: string;
  /** 원본 영역 id(참조 사본 찾기 · 겹친 id의 접두어) */
  srcArea: string;
  by: string;
  newId?: () => string;
  /**
   * (수정 2 TP5403-07) 같은 원본 영역에서 이 대상으로 앞서 성공한 넣기(move_in)의 결과 — 원본 엔터티 id → 실제 대상 id(결과 id).
   * 서브타입 하위 목록(sub.kids)은 이 매핑으로만 잇는다(collab은 그 묶음 감사 after { entityId, id }에서 읽어 넘긴다). 없으면 잇지 않는다.
   */
  moved?: Readonly<Record<string, string>>;
}
export type MoveInResult =
  | { ok: true; id: string; promoted: boolean; attrIds: Record<string, string>; relations: string[] }
  | { ok: false; reason: 'not-moved-out' };

/** 엔터티 칸 가운데 옮기지 않는 것 — 지움 · 생성 순번(대상에서 새로) · 속성(따로) · 참조(실체가 된다) */
const SKIP_ENTITY = new Set(['del', 'seq', 'attrs', 'ref', 'id']);
const SKIP_ATTR = new Set(['del', 'id']);

/** 원본 속성 JSON(살아 있는 것 · ord 순) */
function liveAttrJsons(e: YMap): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const m = e.get('attrs');
  if (m instanceof Y.Map) (m as Y.Map<unknown>).forEach((a) => { if (isLive(a)) out.push(a.toJSON() as Record<string, unknown>); });
  return out.sort((x, y) => Number(x.ord ?? 0) - Number(y.ord ?? 0) || cmp(String(x.id), String(y.id)));
}

/** 속성 id 목록 칸(ix · uks)을 대상 id로 바꾼다 */
function remapIds(v: unknown, ids: Record<string, string>): unknown {
  if (Array.isArray(v)) return v.map((x) => remapIds(x, ids));
  if (typeof v === 'string') return ids[v] ?? v;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, k === 'n' ? x : remapIds(x, ids)]));
  return v;
}

/**
 * 원본 엔터티 k가 이미 대상으로 옮겨 왔다면 대상에서의 id(TP5403-07 — 서브타입 하위 목록 잇기).
 * 수정 2: 근거는 성공한 move_in의 결과(원본 id → 실제 대상 id — opts.moved)뿐이다. 이름 · 물리명 · id 꼴로 추정하지 않는다(매핑에 없으면 null).
 * 원본의 k는 지운(옮겨 나간) 실체여야 하고, 매핑의 대상 id는 지금 살아 있는 실체여야 한다(그사이 지웠거나 참조가 됐으면 잇지 않음).
 */
function movedIdIn(target: Y.Doc, src: Y.Doc, moved: Readonly<Record<string, string>> | undefined, k: string): string | null {
  const raw = entitiesMap(src).get(k);
  if (!(raw instanceof Y.Map) || isLive(raw) || refOf(raw as YMap) !== null) return null;
  const id = moved && Object.prototype.hasOwnProperty.call(moved, k) ? moved[k] : undefined;
  if (typeof id !== 'string') return null;
  const t = entitiesMap(target).get(id);
  return isLive(t) && refOf(t) === null ? id : null;
}

/**
 * 서브타입 칸을 대상 id로(수정 1 TP5403-07) — kids는 이미 옮겨 온 하위만 대상 id로(원본에 남은 하위 · 없는 id는 뺀다 — 다른 영역 엔터티는 하위가 될 수 없다),
 * disc는 옮긴 속성 id로(없으면 null). 반대로 이 엔터티가 원본에서 어느 슈퍼타입의 하위였고 그 슈퍼타입이 먼저 옮겨 왔으면 대상 슈퍼타입의 kids 끝에 잇는다.
 */
function remapSubtype(w: Y.Doc, src: Y.Doc, moved: Readonly<Record<string, string>> | undefined, entityId: string, id: string, em: YMap, attrIds: Record<string, string>): void {
  const sub = em.get('sub') as { kind?: unknown; disc?: unknown; kids?: unknown; phys?: unknown } | undefined;
  if (sub && typeof sub === 'object' && Array.isArray(sub.kids)) {
    const kids: string[] = [];
    for (const k of sub.kids) {
      const t = typeof k === 'string' && k !== entityId ? movedIdIn(w, src, moved, k) : null;
      if (t !== null && t !== id && !kids.includes(t)) kids.push(t);
    }
    const disc = typeof sub.disc === 'string' ? attrIds[sub.disc] ?? null : null;
    em.set('sub', { ...sub, kids, disc });
  }
  entitiesMap(src).forEach((s, sid) => {
    const def = s instanceof Y.Map ? (s.get('sub') as { kids?: unknown } | undefined) : undefined;
    if (sid === entityId || !def || !Array.isArray(def.kids) || !def.kids.includes(entityId)) return;
    const t = movedIdIn(w, src, moved, sid);
    const te = t !== null ? entitiesMap(w).get(t) : undefined;
    const tdef = te instanceof Y.Map ? (te.get('sub') as { kids?: unknown } | undefined) : undefined;
    if (te instanceof Y.Map && tdef && Array.isArray(tdef.kids) && !tdef.kids.includes(id)) te.set('sub', { ...tdef, kids: [...(tdef.kids as string[]), id] });
  });
}

/**
 * ② 대상에 넣기 — 원본 문서에서 grp로 지운 엔터티 내용을 대상 문서에 한 갱신으로 넣는다.
 * - 대상에 같은 엔터티의 참조 사본이 있으면 그 사본을 실체로 바꾼다(X-03 — 사본 id 유지, ref 칸 지움). 속성은 matchRefAttrs(물리명 → 논리명)로 사본 속성과 짝 지어
 *   사본 속성 id를 유지한다(대상의 다른 관계가 가리키는 FK 짝 보존). 짝 없는 사본 속성은 제자리 지움 + 그 속성을 가리키는 FK 짝을 뺀다.
 * - 없으면 원본 id(대상에 같은 id가 있으면 원본영역_원본ID) · 원본 속성 id 그대로 새 엔터티 + 원본 ‘전체’ 보기 자리.
 * - 자기 참조 관계는 대상에 다시 잇는다(같은 id — 대상에 있으면 새 id, FK 짝은 대상 속성 id로). 끊긴 관계는 오지 않는다(X-02).
 * 쓰기 검증: 참조 사본을 실체로 바꾸는 갱신은 ValidateOptions.refPromote에 그 id를 넣어야 통과한다(collab 묶음 move_in).
 */
export function moveInEntity(target: Y.Doc, src: Y.Doc, entityId: string, opts: MoveInOptions, origin?: unknown): MoveInResult {
  const se = entitiesMap(src).get(entityId);
  if (!inGrp(se, opts.grp) || refOf(se) !== null) return { ok: false, reason: 'not-moved-out' };
  const mk = opts.newId ?? newId;
  const ej = se.toJSON() as Record<string, unknown>;
  const attrs = liveAttrJsons(se);
  const { self } = relationsOf(src, entityId, (r) => inGrp(r, opts.grp));
  const selfJson = self.map((id) => relationsMap(src).get(id)!.toJSON() as Record<string, unknown>);
  const srcPos = (viewsMap(src).get(ALL_VIEW)?.get('pos') as Y.Map<{ x: number; y: number }> | undefined)?.get(entityId);
  return transactAtomic(target, (w) => {
    const promote = targetRefOf(w, opts.srcArea, entityId);
    const id = promote ?? freeEntityId(w, opts.srcArea, entityId);
    const attrIds: Record<string, string> = {};
    let em: YMap;
    let am: Y.Map<YMap>;
    if (promote) {
      em = entitiesMap(w).get(promote)!;
      am = em.get('attrs') as Y.Map<YMap>;
      for (const k of [...em.keys()]) if (!SKIP_ENTITY.has(k) || k === 'ref') em.delete(k);
      const live: Array<{ id: string; name: unknown; phys: unknown; ord: unknown }> = [];
      am.forEach((a, aid) => { if (isLive(a)) live.push({ id: aid, name: a.get('name'), phys: a.get('phys'), ord: a.get('ord') }); });
      const match = matchRefAttrs(live, attrs.map((a) => ({ name: String(a.name ?? ''), phys: String(a.phys ?? '') })));
      attrs.forEach((a, i) => { attrIds[String(a.id)] = match.pairs[i] ?? (am.has(String(a.id)) ? mk() : String(a.id)); });
      if (match.removed.length) {
        const mark: DelMark = { at: new Date().toISOString(), by: opts.by, grp: opts.grp };
        const gone = new Set(match.removed);
        for (const rid of match.removed) am.get(rid)!.set('del', mark);
        relationsMap(w).forEach((r) => {
          const fk = r.get('fk');
          if (!isLive(r) || !(fk instanceof Y.Map)) return;
          const drop: string[] = [];
          (fk as Y.Map<unknown>).forEach((parent, child) => {
            if ((r.get('from') === promote && gone.has(String(parent))) || (r.get('to') === promote && gone.has(child))) drop.push(child);
          });
          for (const k of drop) (fk as Y.Map<unknown>).delete(k);
        });
      }
    } else {
      em = new Y.Map<unknown>();
      am = new Y.Map<YMap>();
      em.set('id', id);
      em.set('attrs', am);
      em.set('seq', nextEntitySeq(w));
      entitiesMap(w).set(id, em);
      for (const a of attrs) attrIds[String(a.id)] = String(a.id);
      const view = viewsMap(w).get(ALL_VIEW);
      const p = srcPos ?? { x: 40, y: 40 };
      if (view instanceof Y.Map) (view.get('pos') as Y.Map<{ x: number; y: number }>).set(id, { x: p.x, y: p.y });
      else {
        const pos = new Y.Map<{ x: number; y: number }>();
        const v = new Y.Map<unknown>();
        v.set('id', ALL_VIEW); v.set('name', '전체'); v.set('imp', null); v.set('pos', pos);
        viewsMap(w).set(ALL_VIEW, v);
        pos.set(id, { x: p.x, y: p.y });
      }
    }
    for (const [k, v] of Object.entries(ej)) if (!SKIP_ENTITY.has(k) && v !== undefined) em.set(k, remapIds(v, k === 'ix' || k === 'uks' ? attrIds : {}));
    for (const a of attrs) {
      const aid = attrIds[String(a.id)]!;
      let m = am.get(aid);
      if (!(m instanceof Y.Map)) { m = new Y.Map<unknown>(); m.set('id', aid); am.set(aid, m); }
      for (const k of [...m.keys()]) if (!SKIP_ATTR.has(k) && !(k in a)) m.delete(k);
      for (const [k, v] of Object.entries(a)) if (!SKIP_ATTR.has(k) && v !== undefined && m.get(k) !== v) m.set(k, v);
    }
    remapSubtype(w, src, opts.moved, entityId, id, em, attrIds);
    const relations: string[] = [];
    for (const r of selfJson) {
      const rid = relationsMap(w).has(String(r.id)) ? mk() : String(r.id);
      const fk = Object.entries((r.fk ?? {}) as Record<string, string>).map(([child, parent]) => ({ child: attrIds[child] ?? child, parent: attrIds[parent] ?? parent }));
      const rest = Object.fromEntries(Object.entries(r).filter(([k]) => !['id', 'from', 'to', 'fk', 'del'].includes(k)));
      addRelation(w, { ...(rest as object), id: rid, from: id, to: id, kind: r.kind as never, fk } as Parameters<typeof addRelation>[1]);
      relations.push(rid);
    }
    return { ok: true as const, id, promoted: promote !== null, attrIds, relations: relations.sort(cmp) };
  }, origin);
}

export type RevertMoveOutResult = { ok: true; restored: string[] } | { ok: false; reason: 'not-moved-out' };

/**
 * ③ 원본 되돌리기 — 대상 넣기가 실패하면 그 grp로 지운 엔터티 · 관계만 되살린다(한 갱신). 관계는 양 끝이 살아 있을 때만(그사이 상대가 지워졌으면 그대로).
 */
export function revertMoveOut(src: Y.Doc, entityId: string, grp: string, origin?: unknown): RevertMoveOutResult {
  if (!inGrp(entitiesMap(src).get(entityId), grp)) return { ok: false, reason: 'not-moved-out' };
  return transactAtomic(src, (w) => {
    const restored: string[] = [entityId];
    entitiesMap(w).get(entityId)!.delete('del');
    relationsMap(w).forEach((r, id) => {
      if (!inGrp(r, grp)) return;
      if (![r.get('from'), r.get('to')].every((x) => isLive(entitiesMap(w).get(String(x))))) return;
      r.delete('del');
      restored.push(id);
    });
    return { ok: true as const, restored: restored.sort(cmp) };
  }, origin);
}

/**
 * ④ 참조 따라가기 — 이 문서의 살아 있는 참조 사본 가운데 원본이 from인 것의 ref를 to로 바꾼다(한 갱신 · 바꿀 것이 없으면 갱신 없음).
 * 새 원본 영역에는 아직 확정본이 없으므로 판(ver)은 비운다 — 새 원본이 확정되면 [원본 v<m>로 갱신]으로 판이 붙는다.
 * 쓰기 검증: ValidateOptions.refRepoint에 { from, to }를 넣어야 통과한다(collab 묶음 move_follow). 돌려준 값 = 바꾼 엔터티 id(id 순).
 */
export function followMovedRef(doc: Y.Doc, from: Pick<EntityRef, 'area' | 'id'>, to: Pick<EntityRef, 'area' | 'id'>, origin?: unknown): string[] {
  const ids: string[] = [];
  entitiesMap(doc).forEach((e, id) => {
    const r = isLive(e) ? refOf(e) : null;
    if (r && r.area === from.area && r.id === from.id) ids.push(id);
  });
  if (!ids.length) return [];
  transactAtomic(doc, (w) => { for (const id of ids) entitiesMap(w).get(id)!.set('ref', { area: to.area, id: to.id }); }, origin);
  return ids.sort(cmp);
}
