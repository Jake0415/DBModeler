// 동시 편집 — Yjs 문서 여러 개가 서버 없이 갱신을 주고받는다(collab.md 완료 기준: 클라이언트 수 · 갱신 수 · 손실 0).
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { addAttr, addRelation, canonicalize, checkStructure, deleteEntity, toSnapshot, validateUpdate } from '../src/index.js';
import { clone, exchange, sample } from './fixtures.js';

describe('동시 편집 병합', () => {
  it('[RP-R02] 클라이언트 3 · 갱신 60: 같은 엔터티에 동시에 속성을 더해도 손실 0 · 순서가 모든 복제본에서 같다', () => {
    const { doc, ord } = sample();
    const CLIENTS = 3, PER = 20;
    const peers = Array.from({ length: CLIENTS }, () => clone(doc));
    const updates: Uint8Array[][] = peers.map(() => []);
    peers.forEach((p, i) => p.on('update', (u: Uint8Array, origin: unknown) => { if (origin !== 'remote') updates[i]!.push(u); }));
    // 모두 같은 기준에서 끝에 더한다 → ord가 겹치므로 id로 순서가 정해진다
    for (let k = 0; k < PER; k++) peers.forEach((p, i) => addAttr(p, ord, { id: `a-c${i}-${String(k).padStart(2, '0')}`, name: `속성${i}-${k}`, phys: `C${i}_${k}` }));
    const sent = updates.reduce((n, u) => n + u.length, 0);
    // 서로 다른 순서로 받는다
    peers.forEach((p, i) => {
      const order = [...updates.keys()].filter((j) => j !== i).reverse();
      for (const j of order) for (const u of [...updates[j]!].reverse()) Y.applyUpdate(p, u, 'remote');
    });
    const snaps = peers.map((p) => canonicalize(toSnapshot(p)));
    const attrs = toSnapshot(peers[0]!).entities.find((e) => e.id === ord)!.attrs;
    const added = attrs.filter((a) => a.id.startsWith('a-c'));
    // 보고용 숫자: 클라이언트 3 · 보낸 갱신 60 · 받은 속성 60 · 손실 0 · 서로 다른 결과 0
    expect({ clients: CLIENTS, sent, received: added.length, lost: CLIENTS * PER - added.length, distinct: new Set(snaps).size }).toEqual({ clients: 3, sent: 60, received: 60, lost: 0, distinct: 1 });
    expect(attrs.slice(0, 4).map((a) => a.id)).toEqual(['a-ord-no', 'a-ord-cust', 'a-ord-amt', 'a-c0-00']);
    peers.forEach((p) => expect(checkStructure(p)).toEqual([]));
  });

  it('[RP-R02] A가 엔터티를 지우는 사이 B가 그 엔터티에 관계를 이으면 합친 결과가 쓰기 검증에 참조 손상으로 잡힌다', () => {
    const { doc, cust, ord, custNo } = sample();
    const a = clone(doc), b = clone(doc);
    const sv = Y.encodeStateVector(doc);
    deleteEntity(a, ord, { by: 'userA', grp: 'g-a' });
    addRelation(b, { id: 'r-b', from: cust, to: ord, kind: 'nonid', fk: [{ child: 'a-ord-cust', parent: custNo }] });
    // 각각은 유효하다
    expect(checkStructure(a)).toEqual([]);
    expect(checkStructure(b)).toEqual([]);
    // collab이 A의 갱신을 먼저 받은 뒤 B의 갱신을 검사하면 B의 갱신이 손상을 만든다
    const fromB = Y.encodeStateAsUpdate(b, sv);
    const v = validateUpdate(a, fromB);
    expect(v.ok).toBe(false);
    expect(v.issues).toEqual([expect.objectContaining({ code: 'dangling-relation', path: 'relations.r-b.to' })]);
    // 서버 없이 그대로 합치면 두 쪽 모두 같은 손상 상태가 된다 — 보정 트랜잭션(관계를 같은 grp로 제자리 지움)은 collab 서버(T-P2-403) 몫
    exchange(a, b);
    expect(checkStructure(a).map((i) => i.code)).toEqual(['dangling-relation']);
    expect(canonicalize(toSnapshot(a))).toBe(canonicalize(toSnapshot(b)));
  });

  it('[RP-R02] 두 쪽이 같은 속성의 다른 칸(len · 이름)을 바꾸면 둘 다 남는다', () => {
    const { doc, ord } = sample();
    const a = clone(doc), b = clone(doc);
    const attr = (d: Y.Doc) => ((d.getMap('entities').get(ord) as Y.Map<unknown>).get('attrs') as Y.Map<Y.Map<unknown>>).get('a-ord-amt')!;
    attr(a).set('len', 18);
    attr(b).set('name', '주문총액');
    exchange(a, b);
    expect(toSnapshot(a).entities.find((e) => e.id === ord)!.attrs.find((x) => x.id === 'a-ord-amt')).toMatchObject({ name: '주문총액', type: 'N', len: 18, scale: 2 });
    expect(toSnapshot(a)).toEqual(toSnapshot(b));
  });
});
