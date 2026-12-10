// heldUpdate — Yjs가 대기 삭제(pendingDs) · 대기 구조(pendingStructs)를 갱신에 합칠 때(F-568)
// Y.encodeStateAsUpdate는 대기분이 있으면 mergeUpdates로 합쳐 삭제 집합이 ui 삭제 집합과 달라진다 — V1 꼬리 비교가 우연히 맞아도
// 꼬리만 바꿔 붙이면 깨진 바이트가 된다. 대기분이 있으면 전체 갱신을 그대로 돌려준다.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { heldUpdate } from '../src/pages/model/collab/session';

/** clientID가 정해진 문서 */
const docOf = (id: number) => {
  const d = new Y.Doc();
  d.clientID = id;
  return d;
};

describe('heldUpdate — 대기 삭제 · 구조(F-568)', () => {
  it('[F-568] 대기 삭제(높은 클라이언트 · 마지막 범위 길이 1)가 있으면 꼬리가 우연히 맞아도 전체 갱신 — 깨진 바이트를 만들지 않는다', () => {
    const ui = docOf(1);
    ui.getMap('e').set('a', 1);
    ui.getMap('e').delete('a'); // 내 삭제(아래 base가 이미 가짐 = ACK로 확인됨)
    const base = docOf(2);
    Y.applyUpdate(base, Y.encodeStateAsUpdate(ui));
    // 모르는 클라이언트(1000)의 삭제만 담긴 갱신 → ui.store.pendingDs
    const p = docOf(1000);
    p.getMap('x').set('k', 1);
    p.getMap('x').delete('k');
    Y.applyUpdate(ui, Y.encodeStateAsUpdate(p, Y.encodeStateVector(p)));
    expect(ui.store.pendingDs).not.toBeNull();
    const full = Y.encodeStateAsUpdate(ui, Y.encodeStateVector(base));
    const held = heldUpdate(ui, base);
    expect(held).toEqual(full);
    expect(() => Y.decodeUpdate(held)).not.toThrow();
  });
  it('[F-568] 대기 구조가 있어도 전체 갱신', () => {
    const ui = docOf(1);
    ui.getMap('e').set('a', 1);
    ui.getMap('e').delete('a');
    const base = docOf(2);
    Y.applyUpdate(base, Y.encodeStateAsUpdate(ui));
    // 앞 갱신 없이 뒤 갱신만 → pendingStructs
    const p = docOf(1000);
    p.getMap('x').set('k', 1);
    const sv = Y.encodeStateVector(p);
    p.getMap('x').set('k', 2);
    Y.applyUpdate(ui, Y.encodeStateAsUpdate(p, sv));
    expect(ui.store.pendingStructs).not.toBeNull();
    expect(heldUpdate(ui, base)).toEqual(Y.encodeStateAsUpdate(ui, Y.encodeStateVector(base)));
  });
  it('[F-568] 대기분이 없으면 지금처럼 확인된 삭제를 뺀다(대조)', () => {
    const ui = docOf(1);
    ui.getMap('e').set('a', 1);
    ui.getMap('e').delete('a');
    const base = docOf(2);
    Y.applyUpdate(base, Y.encodeStateAsUpdate(ui));
    const held = heldUpdate(ui, base);
    expect(Y.decodeUpdate(held).ds.clients.size).toBe(0);
    expect(held).not.toEqual(Y.encodeStateAsUpdate(ui, Y.encodeStateVector(base)));
  });
});
