// T-P2-406s — 반영 순번 알림 { t: 'seq' } 파싱 · 하위 호환 · 클라이언트 도우미 trackAppliedSeq.
import { describe, expect, it } from 'vitest';
import { appliedSeqOf, parseNotice, trackAppliedSeq, type StatelessSource } from '../src/index.js';

/** provider 흉내 — on/off('stateless') + 보내기 */
function fakeProvider() {
  const fns = new Set<(e: { payload: string }) => void>();
  const src: StatelessSource = {
    on: (_ev, fn) => { fns.add(fn); },
    off: (_ev, fn) => { fns.delete(fn); },
  };
  return { src, emit: (payload: string) => { for (const f of [...fns]) f({ payload }); }, size: () => fns.size };
}

describe('반영 순번 알림 파싱(T-P2-406s)', () => {
  it('[ARCH-13.1] seq 알림을 읽는다', () => {
    expect(parseNotice('{"t":"seq","seq":12}')).toEqual({ t: 'seq', seq: 12 });
  });

  it('[ARCH-13.1] appliedSeqOf — seq 알림의 음 아닌 정수만 · 그 밖(옛 알림 · 형식 밖)은 null', () => {
    expect(appliedSeqOf({ t: 'seq', seq: 0 })).toBe(0);
    expect(appliedSeqOf({ t: 'seq', seq: 7 })).toBe(7);
    expect(appliedSeqOf(parseNotice('{"t":"seq","seq":-1}'))).toBeNull();
    expect(appliedSeqOf(parseNotice('{"t":"seq","seq":1.5}'))).toBeNull();
    expect(appliedSeqOf(parseNotice('{"t":"seq","seq":"3"}'))).toBeNull();
    expect(appliedSeqOf(parseNotice('{"t":"seq"}'))).toBeNull();
    // 하위 호환 — seq 칸이 있어도 다른 알림은 반영 순번이 아니다(ack · batch · reject는 쓰지 않는다)
    expect(appliedSeqOf({ t: 'ack', seq: 5, n: 1 })).toBeNull();
    expect(appliedSeqOf({ t: 'batch', kind: 'bulk', changeBatchId: 'b', seqTo: 9 })).toBeNull();
    expect(appliedSeqOf({ t: 'hello', conn: 'c' })).toBeNull();
    expect(appliedSeqOf(null)).toBeNull();
  });
});

describe('trackAppliedSeq — 클라이언트 도우미(T-P2-406s)', () => {
  it('[ARCH-13.1] 처음은 null · seq 알림마다 갱신 · 옛 알림 · 깨진 payload는 무시 · onChange', () => {
    const p = fakeProvider();
    const seen: number[] = [];
    const t = trackAppliedSeq(p.src, (s) => seen.push(s));
    expect(t.seq).toBeNull();
    p.emit('{"t":"hello","conn":"x"}');
    p.emit('{"t":"ack","seq":40,"n":1}');
    p.emit('not json');
    expect(t.seq).toBeNull();
    p.emit('{"t":"seq","seq":3}');
    expect(t.seq).toBe(3);
    p.emit('{"t":"seq","seq":5}');
    expect(t.seq).toBe(5);
    p.emit('{"t":"seq","seq":5}'); // 같은 값 — onChange 없음
    expect(seen).toEqual([3, 5]);
  });

  it('[ARCH-13.1] 더 작은 순번은 무시한다(받은 내용은 사라지지 않는다 — 가장 큰 값이 그대로 참)', () => {
    const p = fakeProvider();
    const t = trackAppliedSeq(p.src);
    p.emit('{"t":"seq","seq":9}');
    p.emit('{"t":"seq","seq":4}');
    expect(t.seq).toBe(9);
  });

  it('[ARCH-13.1] dispose 뒤에는 듣지 않는다', () => {
    const p = fakeProvider();
    const t = trackAppliedSeq(p.src);
    expect(p.size()).toBe(1);
    t.dispose();
    expect(p.size()).toBe(0);
    p.emit('{"t":"seq","seq":2}');
    expect(t.seq).toBeNull();
  });
});
