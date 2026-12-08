/**
 * 문서 항목 키(목업 app.js recoveryItems 1979 · 02-contract §2 — 비교 · 선택 적용의 단위, ERD-08).
 * E:<엔터티> 값(속성 · 위치 제외) · A:<엔터티>:<속성> · R:<관계>(FK 짝 포함) · P:<보기>:<엔터티> 배치 · M:<메모> · V:<보기>(배치 제외).
 * 목업의 MV(이동 이력) · S:(물리 반영) 키는 이 문서 형식에 없어 쓰지 않는다(물리 반영은 406c 몫).
 */
import * as Y from 'yjs';
import { type AttrSnap, type EntitySnap, type LiveItems, type MemoSnap, type RelationSnap, type ViewSnap } from '@neodb/model-doc';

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

/** 공유 타입(Transaction.changed의 키와 같은 형) */
type YType = Y.Transaction['changed'] extends Map<infer K, unknown> ? K : never;
const TOPS = new Set(['entities', 'relations', 'views', 'memos']);

/** 최상위 이름과 최상위에서 그 타입까지의 키 경로 — 배열 원소 자리는 '#'(그 배열이 속한 항목 키로 접는다) */
function pathOf(doc: Y.Doc, type: YType): { top: string; path: string[] } | null {
  const path: string[] = [];
  let cur: YType = type;
  while (cur._item !== null) {
    path.unshift(cur._item.parentSub ?? '#');
    cur = cur._item.parent as YType;
  }
  for (const [name, t] of doc.share) if (t === cur) return { top: name, path };
  return null;
}

/**
 * Yjs 트랜잭션이 실제로 바꾼 항목 키(TP2406r2-R1-01 · R2-01 — 문서 전체 키에서 추측하지 않는다). 정렬 · 중복 없음.
 * transaction.changed(바뀐 타입 → 바뀐 키, 지운 키 포함)의 경로를 이 문서 형식의 항목 키로 옮긴다:
 *   entities/<e> 칸 → E:<e>, entities/<e>/attrs/<a>(…) → A:<e>:<a>, relations/<r>(…) → R:<r>, memos/<m>(…) → M:<m>,
 *   views/<v> 칸 → V:<v>, views/<v>/pos/<e> → P:<v>:<e>(그 키만 — 같은 보기의 다른 배치는 넣지 않는다).
 * 같은 트랜잭션에서 새로 넣은(통째로 바꾼) 엔터티 · 속성 맵 · 보기 · 위치 맵은 하위 변경이 changed에 따로 오지 않으므로 그 안의 지금 키를 함께 센다.
 */
export function itemKeysOfTx(tr: Y.Transaction): string[] {
  const out = new Set<string>();
  const sub = (m: unknown, k: string): unknown => (m instanceof Y.Map ? m.get(k) : undefined);
  const each = (m: unknown, f: (k: string) => void) => {
    if (m instanceof Y.Map) m.forEach((_v, k) => f(k));
  };
  for (const [type, keys] of tr.changed) {
    const at = pathOf(tr.doc, type);
    if (!at || !TOPS.has(at.top)) continue;
    const top = tr.doc.getMap(at.top);
    for (const k of keys.size ? keys : new Set<string | null>([null])) {
      const full = k === null ? at.path : [...at.path, k];
      const id = full[0];
      if (!id) continue;
      if (at.top === 'entities') {
        if (full[1] === 'attrs' && full.length >= 3) out.add(`A:${id}:${full[2]}`);
        else if (full[1] === 'attrs') each(sub(top.get(id), 'attrs'), (a) => out.add(`A:${id}:${a}`));
        else {
          out.add(`E:${id}`);
          if (full.length === 1) each(sub(top.get(id), 'attrs'), (a) => out.add(`A:${id}:${a}`));
        }
      } else if (at.top === 'views') {
        if (full[1] === 'pos' && full.length >= 3) out.add(`P:${id}:${full[2]}`);
        else if (full[1] === 'pos') each(sub(top.get(id), 'pos'), (e) => out.add(`P:${id}:${e}`));
        else {
          out.add(`V:${id}`);
          if (full.length === 1) each(sub(top.get(id), 'pos'), (e) => out.add(`P:${id}:${e}`));
        }
      } else out.add(`${at.top === 'relations' ? 'R' : 'M'}:${id}`);
    }
  }
  return [...out].sort();
}
