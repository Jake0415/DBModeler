// Y.Doc 만들기 · 항목 더하기(모두 한 doc.transact 안 — 바깥 트랜잭션이 있으면 그 안에 합쳐진다)
import * as Y from 'yjs';
import {
  SCHEMA_VER, newId,
  type AttrInput, type DocMeta, type EntityInput, type MemoInput, type RelationInput, type ViewInput,
} from './schema.js';
import { codeIdValue, flagValue, hideKey, ixValue, lvValue, orderValue, refValue, secValue, sigValue, stdValue, strValue, subValue, tyValue, uksValue } from './mark-values.js';

export type YMap = Y.Map<unknown>;

export const metaMap = (doc: Y.Doc): YMap => doc.getMap('meta');
export const entitiesMap = (doc: Y.Doc): Y.Map<YMap> => doc.getMap('entities');
export const relationsMap = (doc: Y.Doc): Y.Map<YMap> => doc.getMap('relations');
export const viewsMap = (doc: Y.Doc): Y.Map<YMap> => doc.getMap('views');
export const memosMap = (doc: Y.Doc): Y.Map<YMap> => doc.getMap('memos');

export function initDoc(doc: Y.Doc, meta: DocMeta): void {
  doc.transact(() => {
    const m = metaMap(doc);
    m.set('schemaVer', SCHEMA_VER);
    m.set('systemCode', meta.systemCode);
    m.set('area', meta.area);
    m.set('ver', meta.ver);
  });
}

export function createDoc(meta: DocMeta): Y.Doc {
  const doc = new Y.Doc();
  initDoc(doc, meta);
  return doc;
}

/** xDiff 칸 값 — 대안이 없으면 undefined(칸을 쓰지 않음) */
export function xDiffValue(x: { n: readonly string[]; d: readonly string[] } | null | undefined): { n: string[]; d: string[] } | undefined {
  return x && (x.n.length || x.d.length) ? { n: [...x.n], d: [...x.d] } : undefined;
}

/** 안정 id는 한 번만 — 같은 id로 다시 더하면 기존 항목(속성 · del 표식)을 덮어쓰므로 거부한다(TP2402-01 · §13.1). */
function fresh(m: { has(id: string): boolean }, id: string, what: string): void {
  if (m.has(id)) throw new Error(`${what} id ${id}가 이미 있습니다`);
}

function put(m: YMap, fields: Record<string, unknown>): YMap {
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) m.set(k, v);
  return m;
}

/** 엔터티의 속성 맵. 없거나 지운 엔터티면 undefined. */
export function attrsOf(doc: Y.Doc, entityId: string): Y.Map<YMap> | undefined {
  const e = entitiesMap(doc).get(entityId);
  const a = e instanceof Y.Map ? e.get('attrs') : undefined;
  return a instanceof Y.Map ? (a as Y.Map<YMap>) : undefined;
}

/** 속성 맵에서 가장 큰 ord(+1을 붙여 끝에 더한다). */
export function lastOrd(attrs: Y.Map<YMap>, pred: (a: YMap) => boolean = () => true): number {
  let max = 0;
  attrs.forEach((a) => { const o = a.get('ord'); if (typeof o === 'number' && pred(a) && o > max) max = o; });
  return max;
}

/** 새 속성 맵 — 아직 문서에 붙기 전(prelim) Y.Map은 get이 값을 돌려주지 않으므로 id를 따로 돌려준다. */
export function makeAttr(input: AttrInput, ord: number): [string, YMap] {
  const id = input.id ?? newId();
  return [id, put(new Y.Map<unknown>(), {
    id, name: input.name, phys: input.phys ?? '',
    type: input.type ?? null, len: input.len ?? null, scale: input.scale ?? null,
    pk: input.pk ?? false, nn: input.nn ?? false, dom: input.dom ?? null, desc: input.desc ?? '',
    ord, imp: input.imp ?? null, del: input.del,
    defaultValue: input.defaultValue ? input.defaultValue : undefined,
    fkCand: input.fkCand ? { table: input.fkCand.table, column: input.fkCand.column ?? null } : undefined,
    s: stdValue(input.s), reqDoc: strValue(input.reqDoc, 'reqDoc'), exReason: strValue(input.exReason, 'exReason'), term: strValue(input.term, 'term'),
    cand: flagValue(input.cand, 'cand'), naReason: strValue(input.naReason, 'naReason'), sig: sigValue(input.sig),
    sec: secValue(input.sec), codeId: codeIdValue(input.codeId),
  })];
}

export function addEntity(doc: Y.Doc, input: EntityInput): string {
  const id = input.id ?? newId();
  fresh(entitiesMap(doc), id, '엔터티');
  const made = (input.attrs ?? []).map((a, i) => makeAttr(a, a.ord ?? i + 1));
  const ref = refValue(input.ref), ix = ixValue(input.ix), uks = uksValue(input.uks);
  const seq = orderValue(input.seq, 'seq'), cls = strValue(input.cls, 'cls'), sig = sigValue(input.sig);
  // T-P5-403 W2 칸 — 값이 있을 때만(옛 입력은 칸 없음). 참조 사본에는 라이브러리 등록을 둘 수 없다(계약)
  const lv = lvValue(input.lv), ty = tyValue(input.ty), sub = subValue(input.sub), lib = flagValue(input.lib, 'lib');
  if (lib && ref) throw new Error('참조 엔터티는 공통 엔터티 라이브러리에 등록할 수 없습니다');
  const seen = new Set<string>();
  for (const [aid] of made) { if (seen.has(aid)) throw new Error(`속성 id ${aid}가 겹칩니다`); seen.add(aid); }
  doc.transact(() => {
    const attrs = new Y.Map<YMap>();
    const e = put(new Y.Map<unknown>(), {
      id, name: input.name, phys: input.phys ?? '', desc: input.desc ?? '', ref, imp: input.imp ?? null, del: input.del,
      xDiff: xDiffValue(input.xDiff),
      reqDoc: strValue(input.reqDoc, 'reqDoc'), term: strValue(input.term, 'term'), ix, uks,
      ex: flagValue(input.ex, 'ex'), exReason: strValue(input.exReason, 'exReason'), seq, cls, sig, lv, ty, sub, lib,
    });
    e.set('attrs', attrs);
    entitiesMap(doc).set(id, e);
    for (const [aid, m] of made) attrs.set(aid, m);
  });
  return id;
}

/** 속성 더하기 — ord를 주지 않으면 끝에. 엔터티가 없으면 오류. */
export function addAttr(doc: Y.Doc, entityId: string, input: AttrInput): string {
  const attrs = attrsOf(doc, entityId);
  if (!attrs) throw new Error(`엔터티 ${entityId}가 없습니다`);
  const [id, m] = makeAttr(input, input.ord ?? lastOrd(attrs) + 1);
  fresh(attrs, id, '속성');
  doc.transact(() => { attrs.set(id, m); });
  return id;
}

export function addRelation(doc: Y.Doc, input: RelationInput): string {
  const id = input.id ?? newId();
  fresh(relationsMap(doc), id, '관계');
  const xg = strValue(input.xg, 'xg'), noFk = strValue(input.noFk, 'noFk');
  doc.transact(() => {
    const fk = new Y.Map<string>();
    for (const p of input.fk ?? []) fk.set(p.child, p.parent);
    const r = put(new Y.Map<unknown>(), {
      id, from: input.from, to: input.to, kind: input.kind, name: input.name ?? '',
      card: input.card ?? (input.kind === 'one' ? '1' : '0n'), opt: input.opt ?? 'must', onDelete: input.onDelete ?? 'none',
      imp: input.imp ?? null, del: input.del, xg, noFk,
    });
    r.set('fk', fk);
    relationsMap(doc).set(id, r);
  });
  return id;
}

export function addView(doc: Y.Doc, input: ViewInput): string {
  const id = input.id ?? newId();
  fresh(viewsMap(doc), id, '보기');
  const ord = orderValue(input.ord, 'ord');
  const hide = input.hide ?? [];
  if (!hide.every((r) => typeof r === 'string' && r !== '')) throw new Error('숨긴 관계는 관계 id 목록이어야 합니다');
  doc.transact(() => {
    const pos = new Y.Map<{ x: number; y: number }>();
    for (const p of input.pos ?? []) pos.set(p.entity, { x: p.x, y: p.y });
    const v = put(new Y.Map<unknown>(), { id, name: input.name, imp: input.imp ?? null, del: input.del, ord });
    for (const r of hide) v.set(hideKey(r), true);
    v.set('pos', pos);
    viewsMap(doc).set(id, v);
  });
  return id;
}

export function addMemo(doc: Y.Doc, input: MemoInput): string {
  const id = input.id ?? newId();
  fresh(memosMap(doc), id, '메모');
  doc.transact(() => {
    memosMap(doc).set(id, put(new Y.Map<unknown>(), {
      id, text: input.text, view: input.view ?? null, x: input.x ?? 0, y: input.y ?? 0, imp: input.imp ?? null, del: input.del, by: strValue(input.by, 'by'),
    }));
  });
  return id;
}
