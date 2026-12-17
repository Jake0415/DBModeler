// T-P6-302 · F-1247 — transactAtomic이 쓰기마다 문서 전체를 인코딩 · 적용하지 않는다(갱신분만).
// 결과 문서는 예전 방식(전체 사본 → 차이 적용)과 같아야 하고, 원자성(던지면 원래 문서 그대로)은 그대로다.
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { addEntity, addView, setAttr, setPositions, toSnapshot, transactAtomic } from '../src/index.js';

/** 예전 방식(T-P4-305 판) — 결과 비교용 기준 구현 */
function transactFull<T>(doc: Y.Doc, fn: (work: Y.Doc) => T): T {
  const work = new Y.Doc({ gc: doc.gc });
  Y.applyUpdate(work, Y.encodeStateAsUpdate(doc));
  const sv = Y.encodeStateVector(doc);
  let changed = false;
  work.on('update', () => { changed = true; });
  let out!: T;
  work.transact(() => { out = fn(work); });
  if (changed) Y.applyUpdate(doc, Y.encodeStateAsUpdate(work, sv));
  work.destroy();
  return out;
}

const all = (d: Y.Doc) => ({ e: d.getMap('entities').toJSON(), v: d.getMap('views').toJSON(), m: d.getMap('m').toJSON() });

describe('transactAtomic 갱신분만 적용(F-1247)', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('[F-1247] 두 번째 쓰기부터는 사본을 새로 만들지 않는다(문서 전체 인코딩 · 적재 없음 — 같은 사본이 갱신분으로 따라감)', () => {
    // yjs는 ESM이라 encodeStateAsUpdate를 감시할 수 없다 — 사본 객체가 쓰기마다 같은지(새로 적재하지 않음)로 본다
    const doc = new Y.Doc();
    for (let i = 0; i < 20; i++) addEntity(doc, { name: `엔터티${i}`, phys: `TB_${i}`, attrs: [{ name: `속성${i}`, phys: `C_${i}`, type: 'VARCHAR2', len: 10 }] });
    const works = new Set<Y.Doc>();
    const ids = new Set<number>();
    for (let i = 0; i < 5; i++) transactAtomic(doc, (w) => { works.add(w); ids.add(w.clientID); w.getMap('m').set(`k${i}`, i); });
    expect(works.size).toBe(1);
    expect(ids.size).toBe(5); // 쓰기마다 새 clientID(F-1248 동작 그대로)
    expect(ids.has(doc.clientID)).toBe(false);
    expect(doc.getMap('m').toJSON()).toEqual({ k0: 0, k1: 1, k2: 2, k3: 3, k4: 4 });
  });

  it('[F-1247] 같은 쓰기 순서(원격 갱신 · 실패 · 삭제 섞음) — 결과가 예전 전체 인코딩 방식과 같다', () => {
    const a = new Y.Doc(); const b = new Y.Doc();
    const remote = new Y.Doc();
    const steps: Array<(run: <T>(d: Y.Doc, f: (w: Y.Doc) => T) => T, d: Y.Doc) => void> = [
      (run, d) => run(d, (w) => { w.getMap('m').set('a', 1); w.getMap('m').set('b', { x: 1 }); }),
      (run, d) => run(d, (w) => { w.getMap('m').delete('a'); }),
      (run, d) => { try { run(d, (w) => { w.getMap('m').set('c', 3); throw new Error('중간 실패'); }); } catch { /* 되돌림 */ } },
      (run, d) => run(d, (w) => { const arr = new Y.Array<number>(); w.getMap('m').set('arr', arr); arr.push([1, 2, 3]); }),
      (run, d) => run(d, (w) => { (w.getMap('m').get('arr') as Y.Array<number>).delete(0, 1); }),
      (run, d) => run(d, () => undefined),
    ];
    // 원격 갱신(다른 클라이언트의 쓰기)을 두 문서에 같이 넣는다 — 사본이 따라가야 한다
    remote.getMap('m').set('r', 'remote');
    const ru = Y.encodeStateAsUpdate(remote);
    for (const [i, s] of steps.entries()) {
      s(transactAtomic, a); s(transactFull, b);
      if (i === 1) { Y.applyUpdate(a, ru); Y.applyUpdate(b, ru); }
      if (i === 3) { a.getMap('m').set('direct', i); b.getMap('m').set('direct', i); } // 원래 문서에 직접 쓴 것도 따라간다
      expect(all(a)).toEqual(all(b));
    }
    expect(a.getMap('m').toJSON()).toEqual({ b: { x: 1 }, r: 'remote', arr: [2, 3], direct: 3 });
    // 다른 문서로 옮겨도(전체 상태) 같은 내용
    const ca = new Y.Doc(); Y.applyUpdate(ca, Y.encodeStateAsUpdate(a));
    expect(all(ca)).toEqual(all(b));
  });

  it('[F-1247] 300엔터티 모델 — 속성 고치기 · 위치 옮기기 결과가 예전 방식과 같다(스냅숏 비교)', () => {
    const build = () => {
      const d = new Y.Doc();
      const view = addView(d, { name: '전체' });
      const ids: string[] = [];
      for (let i = 0; i < 300; i++) ids.push(addEntity(d, { name: `엔터티${i}`, phys: `TB_E${i}`, attrs: [{ name: `속성${i}`, phys: `COL_${i}`, type: 'VARCHAR2', len: 100 }] }));
      return { d, view, ids };
    };
    const A = build();
    // 원래 문서가 받은 갱신(쓰기 하나당 하나)을 다른 문서(시작 상태 사본)에 차례로 넣으면 같은 스냅숏 — 갱신분만으로 충분하다
    const B = new Y.Doc(); Y.applyUpdate(B, Y.encodeStateAsUpdate(A.d));
    const ups: Uint8Array[] = [];
    A.d.on('update', (u: Uint8Array) => { ups.push(u); });
    const em = A.d.getMap<Y.Map<unknown>>('entities');
    const aid = (e: string) => [...(em.get(e)!.get('attrs') as Y.Map<unknown>).keys()][0]!;
    for (let k = 0; k < 10; k++) {
      const e = A.ids[k * 7]!;
      setAttr(A.d, e, aid(e), { desc: `설명${k}` });
      setPositions(A.d, A.view, new Map([[e, { x: k * 10, y: k }]]));
    }
    expect(ups.length).toBe(20);
    // 갱신 하나가 문서 전체보다 훨씬 작다(예전 방식은 사본의 삭제 집합 전체까지 실었다)
    const whole = Y.encodeStateAsUpdate(A.d).length;
    expect(Math.max(...ups.map((u) => u.length))).toBeLessThan(whole / 20);
    for (const u of ups) Y.applyUpdate(B, u);
    expect(toSnapshot(B)).toEqual(toSnapshot(A.d));
    const C = new Y.Doc(); Y.applyUpdate(C, Y.encodeStateAsUpdate(A.d));
    expect(toSnapshot(C)).toEqual(toSnapshot(A.d));
    expect(toSnapshot(A.d).entities.filter((x) => x.attrs.some((t) => t.desc?.startsWith('설명'))).length).toBe(10);
  });

  it('[F-1247] 실패한 쓰기 뒤에도 원래 문서는 그대로이고 다음 쓰기는 정상(사본을 버리고 다시 만든다)', () => {
    const doc = new Y.Doc();
    transactAtomic(doc, (w) => { w.getMap('m').set('x', 1); });
    expect(() => transactAtomic(doc, (w) => { w.getMap('m').set('x', 2); w.getMap('m').set('y', 9); throw new Error('실패'); })).toThrow('실패');
    expect(doc.getMap('m').toJSON()).toEqual({ x: 1 });
    transactAtomic(doc, (w) => { expect(w.getMap('m').toJSON()).toEqual({ x: 1 }); w.getMap('m').set('z', 3); });
    expect(doc.getMap('m').toJSON()).toEqual({ x: 1, z: 3 });
  });

  it('[F-1247] 바깥 doc.transact 안에서 부르면 그 안의 아직 내보내지 않은 변경도 사본에 보인다', () => {
    const doc = new Y.Doc();
    transactAtomic(doc, (w) => { w.getMap('m').set('a', 1); });
    doc.transact(() => {
      doc.getMap('m').set('b', 2);
      transactAtomic(doc, (w) => { expect(w.getMap('m').toJSON()).toEqual({ a: 1, b: 2 }); w.getMap('m').set('c', 3); });
    });
    expect(doc.getMap('m').toJSON()).toEqual({ a: 1, b: 2, c: 3 });
    transactAtomic(doc, (w) => { expect(w.getMap('m').toJSON()).toEqual({ a: 1, b: 2, c: 3 }); w.getMap('m').delete('b'); });
    expect(doc.getMap('m').toJSON()).toEqual({ a: 1, c: 3 });
  });

  it('[F-1247] origin은 원래 문서 갱신에 그대로 실리고, 변경 없는 쓰기는 원래 문서에 갱신을 내지 않는다', () => {
    const doc = new Y.Doc();
    const seen: unknown[] = [];
    doc.on('update', (_u: Uint8Array, o: unknown) => { seen.push(o); });
    transactAtomic(doc, (w) => { w.getMap('m').set('a', 1); }, 'me');
    transactAtomic(doc, () => 1, 'none');
    expect(seen).toEqual(['me']);
  });

  it('[F-1247] 문서를 닫으면(destroy) 사본도 정리되고, 같은 문서 객체를 다시 쓰지 않는다', () => {
    const doc = new Y.Doc();
    transactAtomic(doc, (w) => { w.getMap('m').set('a', 1); });
    doc.destroy();
    const doc2 = new Y.Doc();
    transactAtomic(doc2, (w) => { expect(w.getMap('m').toJSON()).toEqual({}); w.getMap('m').set('b', 1); });
    expect(doc2.getMap('m').toJSON()).toEqual({ b: 1 });
  });
});
