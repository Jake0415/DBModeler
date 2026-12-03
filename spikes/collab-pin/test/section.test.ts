// 쓰기 구간(WriteSection) 자체의 시험 — 문서별 직렬화의 바탕이다(재리뷰 TP114-19).
// 서버(src/collab.ts)는 쓰기 메시지마다 beforeSync에서 들어가 afterHandleMessage에서 놓고, 고정 · 해제 · review의 문 여닫기도 같은 구간에서 한다.
// 여기서 고정하는 것: 한 번에 하나 · 온 순서대로 · 넘겨받을 것이 정해지면 끼어들 수 없다 · 쥐지 않은 것이 놓아도(두 번 놓아도) 남의 구간이 풀리지 않는다 ·
// 구간 안에서 던져도 풀린다. 선(wire)에서 겹치는 경우는 test/serial.test.ts가 본다.
// 스파이크 시험이라 추적 ID 태그는 달지 않는다(행 판정은 T-P2-602 제품 시험에서).
import { describe, expect, test } from 'vitest';
import { WriteSection } from '../src/section.ts';
import type { SectionStats } from '../src/section.ts';

interface Who {
  id: string;
}
const zero = (): SectionStats => ({ entered: 0, waited: 0, maxWaiting: 0, waitMs: 0, waitMaxMs: 0, heldMs: 0, heldMaxMs: 0 });
/** 손으로 돌리는 시계(ms) */
function clock(): { now: () => number; tick: (ms: number) => void } {
  let t = 1_000;
  return { now: () => t, tick: (ms) => void (t += ms) };
}
/** 밀린 마이크로태스크를 모두 돌린다 */
const settle = (): Promise<void> => new Promise<void>((r) => setImmediate(r));
/** 구간에 들어가려 한다 — 들어간 순서를 order에 적는다. 기다려야 했으면 true */
function arrive(s: WriteSection<Who>, who: Who, order: string[]): boolean {
  const entering = s.enter(who);
  if (!(entering instanceof Promise)) {
    order.push(who.id);
    return false;
  }
  void entering.then((got) => order.push(got.id));
  return true;
}

describe('쓰기 구간(WriteSection) — 한 번에 하나, 온 순서대로', () => {
  test('비어 있으면 기다림 없이 그 자리에서 들어간다(Promise가 아니라 쥔 것을 바로 돌려준다)', () => {
    const stats = zero();
    const s = new WriteSection<Who>(stats);
    const a = { id: 'a' };
    expect(s.enter(a)).toBe(a);
    expect({ holder: s.holder, waiting: s.waiting, stats }).toEqual({ holder: a, waiting: 0, stats: { ...zero(), entered: 1 } });
    expect(s.leave(a)).toBe(true);
    expect({ holder: s.holder, waiting: s.waiting }).toEqual({ holder: null, waiting: 0 });
  });

  test('쥐고 있는 동안 온 것은 줄을 서고, 놓을 때마다 온 순서대로 하나씩 들어간다 — 기다린 수 · 시간 · 쥔 시간을 센다', async () => {
    const c = clock();
    const stats = zero();
    const s = new WriteSection<Who>(stats, c.now);
    const [a, b, d] = [{ id: 'a' }, { id: 'b' }, { id: 'd' }];
    const order: string[] = [];
    expect([arrive(s, a, order), arrive(s, b, order), arrive(s, d, order)]).toEqual([false, true, true]);
    await settle();
    // a가 놓기 전에는 아무도 들어가지 못한다
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['a'], holder: a, waiting: 2 });

    c.tick(3);
    expect(s.leave(a)).toBe(true);
    await settle();
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['a', 'b'], holder: b, waiting: 1 });
    c.tick(2);
    expect(s.leave(b)).toBe(true);
    await settle();
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['a', 'b', 'd'], holder: d, waiting: 0 });
    c.tick(1);
    expect(s.leave(d)).toBe(true);
    expect({ holder: s.holder, waiting: s.waiting }).toEqual({ holder: null, waiting: 0 });
    // 기다린 시간: b 3ms(a가 쥔 동안) · d 5ms(a + b가 쥔 동안). 쥔 시간: a 3 · b 2 · d 1
    expect(stats).toEqual({ entered: 3, waited: 2, maxWaiting: 2, waitMs: 8, waitMaxMs: 5, heldMs: 6, heldMaxMs: 3 });
  });

  test('넘겨받을 것이 정해진 뒤에 온 것은 끼어들지 못한다 — 넘겨받은 쪽이 아직 깨어나지 않았어도 구간은 이미 그쪽 것이다', async () => {
    const s = new WriteSection<Who>(zero());
    const [a, b, late] = [{ id: 'a' }, { id: 'b' }, { id: 'late' }];
    const order: string[] = [];
    arrive(s, a, order);
    arrive(s, b, order);
    expect(s.leave(a)).toBe(true);
    // b의 기다림은 다음 마이크로태스크에야 풀리지만, 놓는 그 자리에서 구간은 b에게 넘어갔다 — 이때 온 것은 줄을 선다
    expect({ order, holder: s.holder }).toEqual({ order: ['a'], holder: b });
    expect(arrive(s, late, order)).toBe(true);
    await settle();
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['a', 'b'], holder: b, waiting: 1 });
    s.leave(b);
    await settle();
    expect({ order, holder: s.holder }).toEqual({ order: ['a', 'b', 'late'], holder: late });
  });

  test('쥐고 있지 않은 것이 놓으면 아무 일도 없다 — 줄에 선 것이 놓아도, 같은 것을 두 번 놓아도 다음 것의 구간은 풀리지 않는다', async () => {
    const stats = zero();
    const s = new WriteSection<Who>(stats);
    const [a, b, d] = [{ id: 'a' }, { id: 'b' }, { id: 'd' }];
    const order: string[] = [];
    arrive(s, a, order);
    arrive(s, b, order);
    arrive(s, d, order);
    expect(s.leave(b)).toBe(false); // 줄에 서 있을 뿐이다 — 놓을 것이 없다
    expect(s.holder).toBe(a);
    expect(s.leave(a)).toBe(true);
    expect(s.leave(a)).toBe(false); // 이미 놓았다 — 두 번째는 b가 쥔 구간을 건드리지 않는다
    await settle();
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['a', 'b'], holder: b, waiting: 1 });
    expect(s.leave({ id: 'b' })).toBe(false); // 모양만 같은 다른 것 — 쥔 것 자체가 아니면 놓지 못한다
    expect(s.holder).toBe(b);
    expect(stats.entered).toBe(3);
  });

  test('run: 구간 안에서 일을 하고 놓는다 — 그 일이 던져도 놓고(던진 것은 그대로 올라간다), 줄에 선 것이 이어서 들어간다', async () => {
    const stats = zero();
    const s = new WriteSection<Who>(stats);
    const [door, w1, w2] = [{ id: 'door' }, { id: 'w1' }, { id: 'w2' }];
    const order: string[] = [];
    // 비어 있을 때: 그 자리에서 돌고 값을 돌려준다
    await expect(s.run(door, () => 7)).resolves.toBe(7);
    expect(s.holder).toBeNull();
    // 쥔 것이 있을 때: 차례를 기다렸다가 돈다. 던져도 구간은 풀린다
    arrive(s, w1, order);
    const failing = s.run(door, () => {
      order.push('door');
      throw new Error('문 닫다 실패');
    });
    arrive(s, w2, order);
    expect(order).toEqual(['w1']);
    s.leave(w1);
    await expect(failing).rejects.toThrow('문 닫다 실패');
    await settle();
    expect({ order, holder: s.holder, waiting: s.waiting }).toEqual({ order: ['w1', 'door', 'w2'], holder: w2, waiting: 0 });
    s.leave(w2);
    expect(s.holder).toBeNull();
    expect(stats).toMatchObject({ entered: 4, waited: 2, maxWaiting: 2 });
  });

  test('많이 겹쳐도 순서가 지켜지고 한 번에 하나만 쥔다(200개 · 구간 안에서 여러 틱을 쉬어도)', async () => {
    const stats = zero();
    const s = new WriteSection<Who>(stats);
    const N = 200;
    const order: string[] = [];
    let inside = 0;
    let maxInside = 0;
    await Promise.all(
      Array.from({ length: N }, async (_, i) => {
        const me = { id: String(i) };
        const entering = s.enter(me);
        if (entering instanceof Promise) await entering;
        inside++;
        maxInside = Math.max(maxInside, inside);
        order.push(me.id);
        // 구간을 쥔 채 몇 틱 쉰다(서버에서는 판정 → Hocuspocus의 적용 → afterHandleMessage 사이)
        for (let k = 0; k < (i % 4) + 1; k++) await Promise.resolve();
        inside--;
        s.leave(me);
      }),
    );
    expect({ maxInside, order, holder: s.holder, waiting: s.waiting }).toEqual({ maxInside: 1, order: Array.from({ length: N }, (_, i) => String(i)), holder: null, waiting: 0 });
    expect(stats).toMatchObject({ entered: N, waited: N - 1, maxWaiting: N - 1 });
  });
});
