// 문서 모양(스파이크용) · 정규화 상태 해시.
// 제품에서는 packages/model-doc의 toSnapshot() → 정규화 제출본 해시가 이 자리를 맡는다.
import { createHash } from 'node:crypto';
import * as Y from 'yjs';

export const SCHEMA_VER = 1;

/** 300 엔터티 · 약 3,600 속성 · 500 관계(yjs-sync 스파이크와 같은 크기). */
export function buildModel(doc: Y.Doc, n = 300): void {
  const ents = doc.getMap('entities');
  const rels = doc.getMap('relations');
  doc.transact(() => {
    for (let i = 0; i < n; i++) {
      const e = new Y.Map<unknown>();
      e.set('name', `엔터티${i}기본`);
      e.set('phys', `ENT${i}_M`);
      e.set('x', (i % 20) * 300);
      e.set('y', Math.floor(i / 20) * 300);
      const attrs = new Y.Array<Y.Map<unknown>>();
      const cnt = 10 + (i % 5);
      attrs.push(
        Array.from({ length: cnt }, (_, j) => {
          const a = new Y.Map<unknown>();
          a.set('id', `e${i}a${j}`);
          a.set('name', `속성${j}명`);
          a.set('phys', `ATTR${j}_NM`);
          a.set('type', 'VARCHAR2(100)');
          a.set('st', 'ok');
          return a;
        }),
      );
      e.set('attrs', attrs);
      ents.set(`e${i}`, e);
    }
    for (let k = 0; k < 500; k++) {
      rels.set(`r${k}`, { from: `e${k % n}`, to: `e${(k * 7 + 1) % n}`, ident: k % 3 === 0 });
    }
  }, 'seed');
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(o).sort()) out[k] = sortKeys(o[k]);
    return out;
  }
  return v;
}

/** 복제본마다 Y.Map 키 순서가 다를 수 있으므로 키를 정렬한 JSON으로 정규화한다. */
export function canonicalJson(doc: Y.Doc): string {
  return JSON.stringify(
    sortKeys({
      entities: doc.getMap('entities').toJSON(),
      relations: doc.getMap('relations').toJSON(),
      marks: doc.getMap('marks').toJSON(),
    }),
  );
}

/** 상태 해시 — Yjs 이진 인코딩이 아니라 정규화한 내용의 sha256(복제본이 달라도 같은 내용이면 같은 값). */
export function stateHash(doc: Y.Doc): string {
  return createHash('sha256').update(canonicalJson(doc)).digest('hex');
}

export function markKeys(doc: Y.Doc): string[] {
  return [...doc.getMap('marks').keys()];
}
