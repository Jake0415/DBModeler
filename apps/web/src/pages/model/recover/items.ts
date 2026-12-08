/**
 * 문서 항목 키(목업 app.js recoveryItems 1979 · 02-contract §2 — 비교 · 선택 적용의 단위, ERD-08).
 * E:<엔터티> 값(속성 · 위치 제외) · A:<엔터티>:<속성> · R:<관계>(FK 짝 포함) · P:<보기>:<엔터티> 배치 · M:<메모> · V:<보기>(배치 제외).
 * 목업의 MV(이동 이력) · S:(물리 반영) 키는 이 문서 형식에 없어 쓰지 않는다(물리 반영은 406c 몫).
 */
import * as Y from 'yjs';
import { entitiesMap, memosMap, relationsMap, viewsMap, type AttrSnap, type EntitySnap, type LiveItems, type MemoSnap, type RelationSnap, type ViewSnap } from '@neodb/model-doc';

export type Items = Record<string, string>;
export type ItemKind = 'E' | 'A' | 'R' | 'P' | 'M' | 'V';

const J = (o: unknown) => JSON.stringify(o);
const entVal = (e: EntitySnap) => {
  const { attrs: _a, ...rest } = e;
  return rest;
};
const viewVal = (v: ViewSnap) => {
  const { pos: _p, ...rest } = v;
  return rest;
};

export function docItems(s: LiveItems): Items {
  const out: Items = {};
  for (const e of s.entities) {
    out[`E:${e.id}`] = J(entVal(e));
    for (const a of e.attrs) out[`A:${e.id}:${a.id}`] = J(a);
  }
  for (const r of s.relations) out[`R:${r.id}`] = J(r);
  for (const v of s.views) {
    out[`V:${v.id}`] = J(viewVal(v));
    for (const p of v.pos) out[`P:${v.id}:${p.entity}`] = J({ x: p.x, y: p.y });
  }
  for (const m of s.memos) out[`M:${m.id}`] = J(m);
  return out;
}

export const kindOf = (key: string): ItemKind => key[0] as ItemKind;
/** 키의 두 번째 칸(엔터티 · 관계 · 메모 · 보기 id — A · P는 엔터티 · 보기) */
export const idOf = (key: string): string => key.split(':')[1] ?? '';
/** A · P의 세 번째 칸(속성 · 엔터티 id) */
export const subOf = (key: string): string => key.split(':')[2] ?? '';

export type ItemValue = EntitySnap | AttrSnap | RelationSnap | MemoSnap | ViewSnap | { x: number; y: number };
export const parseItem = <T = ItemValue>(v: string | null | undefined): T | null => (v == null ? null : (JSON.parse(v) as T));

/** 두 항목 표의 다른 키 수(바뀐 항목 수 — 띠 숫자 · F-031의 0 판정) */
export function countChanged(a: Items, b: Items): number {
  let n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) n += 1;
  return n;
}

/** 보관할 항목 수 — 바뀐 항목 수, 값이 모두 같으면 미확인 편집이 잡은 항목 수(되돌림 편집 — TP2406r2-01). 0 = 담을 것 없음 */
export const keptCount = (a: Items, b: Items, touched: readonly string[] = []): number => countChanged(a, b) || touched.length;

/**
 * 문서의 모든 항목 키(지운 항목 포함 — 값은 비움). 미확인 편집이 추가 뒤 지운 항목처럼 기준본 · 화면 어디에도 없는 항목의 키를 찾는 데만 쓴다(TP2406r2-R1-01).
 */
export function docKeys(doc: Y.Doc): Items {
  const out: Items = {};
  entitiesMap(doc).forEach((e, id) => {
    out[`E:${id}`] = '';
    const attrs = e instanceof Y.Map ? e.get('attrs') : undefined;
    if (attrs instanceof Y.Map) attrs.forEach((_a, aid) => (out[`A:${id}:${aid}`] = ''));
  });
  relationsMap(doc).forEach((_r, id) => (out[`R:${id}`] = ''));
  viewsMap(doc).forEach((v, id) => {
    out[`V:${id}`] = '';
    const pos = v instanceof Y.Map ? v.get('pos') : undefined;
    if (pos instanceof Y.Map) pos.forEach((_p, eid) => (out[`P:${id}:${eid}`] = ''));
  });
  memosMap(doc).forEach((_m, id) => (out[`M:${id}`] = ''));
  return out;
}

/**
 * 안정 id(model-doc itemKeysOfTransaction — 엔터티 · 속성 · 관계 · 보기 · 메모 id) → 이 문서 형식의 항목 키.
 * E · R · M · V = 두 번째 칸, A = 속성 id(세 번째 칸), P = 보기 id(두 번째 칸 — 위치는 보기 맵 안).
 */
export function keysOfIds(ids: ReadonlySet<string>, ...tables: Items[]): string[] {
  const out = new Set<string>();
  for (const t of tables)
    for (const k of Object.keys(t)) {
      const id = kindOf(k) === 'A' ? subOf(k) : idOf(k);
      if (ids.has(id)) out.add(k);
    }
  return [...out].sort();
}
