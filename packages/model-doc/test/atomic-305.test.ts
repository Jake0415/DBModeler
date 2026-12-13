// T-P4-305 — 원자 트랜잭션 사본의 clientID(F-1248). 사본이 원래 문서의 clientID를 빌리면, 사본의 차이를 원래 문서에
// 원격 갱신(applyUpdate)으로 되돌려 넣을 때 yjs가 ‘다른 클라이언트가 같은 id를 쓴다’로 보고 경고를 찍고 원래 문서의 clientID를 새로 뽑았다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createEntity, toSnapshot, transactAtomic } from '../src/index.js';

const WARN = 'Changed the client-id';

describe('transactAtomic 사본 clientID(F-1248)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  /** yjs(lib0 logging)가 찍는 글을 모두 모은다 — 환경에 따라 console.log · warn · error 중 하나 */
  const capture = (): string[] => {
    const out: string[] = [];
    for (const k of ['log', 'warn', 'error', 'info'] as const) {
      vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { out.push(a.map(String).join(' ')); });
    }
    return out;
  };

  it('[F-1248] 쓰기를 거듭해도 clientID 바꿈 경고가 없고 원래 문서의 clientID가 그대로다', () => {
    const logs = capture();
    const doc = new Y.Doc();
    const id0 = doc.clientID;
    for (let i = 0; i < 5; i++) createEntity(doc, { id: `e${i}`, name: `엔터티${i}`, x: i, y: 0 });
    // 원래 문서가 스스로 쓴 항목이 있어도(사본 적재 때 같은 id가 겹치지 않음)
    doc.getMap('direct').set('k', 1);
    createEntity(doc, { id: 'e9', name: '마지막', x: 0, y: 0 });
    expect(logs.filter((l) => l.includes(WARN))).toEqual([]);
    expect(doc.clientID).toBe(id0);
    expect(toSnapshot(doc).entities.map((e) => e.id).sort()).toEqual(['e0', 'e1', 'e2', 'e3', 'e4', 'e9']);
  });

  it('[F-1248] 사본마다 새 clientID — 원래 문서의 id와 다르고, 결과는 원래 문서에 그대로 반영된다', () => {
    const doc = new Y.Doc();
    const id0 = doc.clientID;
    const seen = new Set<number>();
    for (let i = 0; i < 3; i++) transactAtomic(doc, (w) => { seen.add(w.clientID); w.getMap('m').set(`k${i}`, i); });
    expect(seen.size).toBe(3);
    expect(seen.has(id0)).toBe(false);
    expect(doc.clientID).toBe(id0);
    expect(doc.getMap('m').toJSON()).toEqual({ k0: 0, k1: 1, k2: 2 });
  });

  it('[F-1248] 서버 쓰기 사본 패턴(새 Y.Doc에 상태 적재 → 편집) — 두 문서가 같은 결과로 수렴', () => {
    const logs = capture();
    const server = new Y.Doc();
    createEntity(server, { id: 'a', name: '가', x: 0, y: 0 });
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(server));
    const sv = Y.encodeStateVector(copy);
    createEntity(copy, { id: 'b', name: '나', x: 0, y: 0 });
    createEntity(copy, { id: 'c', name: '다', x: 0, y: 0 });
    Y.applyUpdate(server, Y.encodeStateAsUpdate(copy, sv));
    expect(logs.filter((l) => l.includes(WARN))).toEqual([]);
    expect(toSnapshot(server)).toEqual(toSnapshot(copy));
  });
});
