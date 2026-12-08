/**
 * 문서 항목 키(목업 app.js recoveryItems 1979 · 02-contract §2 — 비교 · 선택 적용의 단위, ERD-08).
 * E:<엔터티> 값(속성 · 위치 제외) · A:<엔터티>:<속성> · R:<관계>(FK 짝 포함) · P:<보기>:<엔터티> 배치 · M:<메모> · V:<보기>(배치 제외).
 * 목업의 MV(이동 이력) · S:(물리 반영) 키는 이 문서 형식에 없어 쓰지 않는다(물리 반영은 406c 몫).
 */
import type { AttrSnap, EntitySnap, LiveItems, MemoSnap, RelationSnap, ViewSnap } from '@neodb/model-doc';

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
