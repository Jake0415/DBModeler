// T-P2-602c 수정 3 — 보내는 순간의 동기 문(TP2602c-R2-01) 단위: 메시지 판별 · 붙듦 · 순서 · 버림 · 닫기 · 상한
import { describe, expect, it } from 'vitest';
import type { Connection } from '@hocuspocus/server';
import { MSG_AWARENESS, MSG_BROADCAST_STATELESS, MSG_CLOSE, MSG_SYNC, MSG_SYNC_REPLY, carriesContent, gateSends, outgoingKind, type SendGate, type SendVerdict } from '../src/send-gate.js';

/** varUint(7비트씩) */
const varUint = (n: number): number[] => { const out: number[] = []; while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } out.push(n); return out; };
function msg(type: number, sub?: number, body = [9, 9]): Uint8Array {
  const addr = [...Buffer.from('area:1', 'utf8')];
  return new Uint8Array([...varUint(addr.length), ...addr, ...varUint(type), ...(sub === undefined ? [] : varUint(sub)), ...body]);
}
const STEP1 = msg(MSG_SYNC, 0);
const STEP2 = msg(MSG_SYNC, 1);
const UPDATE = msg(MSG_SYNC, 2);
const NOTICE = msg(5); // 서버 알림(stateless)
const CLOSE = msg(MSG_CLOSE);

describe('[ARCH-13.2][TP2602c-R2-01] 보내는 메시지 판별', () => {
  it('문서 내용 = Sync · SyncReply의 SyncStep2 · Update · 인식 정보 · 퍼뜨리는 stateless / 아님 = SyncStep1 · 서버 알림 · 저장 확인 · 닫기 · 인증', () => {
    expect([STEP2, UPDATE, msg(MSG_SYNC_REPLY, 1), msg(MSG_SYNC_REPLY, 2), msg(MSG_AWARENESS), msg(MSG_BROADCAST_STATELESS)].map(carriesContent)).toEqual([true, true, true, true, true, true]);
    expect([STEP1, msg(MSG_SYNC_REPLY, 0), NOTICE, msg(8), CLOSE, msg(2), msg(3)].map(carriesContent)).toEqual([false, false, false, false, false, false, false]);
  });
  it('읽을 수 없는 메시지는 내용으로 본다(fail closed)', () => {
    expect(outgoingKind(new Uint8Array([]))).toBeNull();
    expect(outgoingKind(new Uint8Array([5, 1, 2]))).toBeNull(); // 주소 길이가 넘친다
    expect(outgoingKind(new Uint8Array([0, 0x80]))).toBeNull(); // 종류가 끊겼다
    expect(outgoingKind(new Uint8Array([0, MSG_SYNC]))).toBeNull(); // 하위형이 없다
    expect(carriesContent(new Uint8Array([5, 1, 2]))).toBe(true);
    expect(outgoingKind(msg(MSG_CLOSE))).toEqual({ type: MSG_CLOSE, sub: -1 });
  });
});

describe('[ARCH-13.2][TP2602c-R2-01] 연결 send 감싸기(gateSends)', () => {
  function rig(maxHeld = 100) {
    const sent: Uint8Array[] = [];
    let v: SendVerdict = 'send';
    let release!: () => void;
    let fail: Error | null = null;
    let settles = 0;
    const drops: number[] = [];
    let overflows = 0;
    const conn = { send(m: Uint8Array) { sent.push(m); } } as unknown as Connection;
    const gate: SendGate = {
      verdict: () => v,
      settle: () => { settles++; return new Promise<void>((res, rej) => { release = () => (fail ? rej(fail) : res()); }); },
      dropped: (_c, n) => { drops.push(n); },
      overflow: () => { overflows++; },
      maxHeld,
    };
    gateSends(conn, gate);
    return {
      conn, sent, drops,
      set: (x: SendVerdict) => { v = x; },
      failWith: (e: Error) => { fail = e; },
      release: async () => { release(); await new Promise((r) => setTimeout(r, 0)); },
      settles: () => settles, overflows: () => overflows,
    };
  }

  it('send면 바로 보낸다 · 내용이 아닌 메시지는 판정 없이 보낸다', () => {
    const r = rig();
    r.conn.send(UPDATE);
    r.set('drop');
    r.conn.send(NOTICE);
    r.conn.send(STEP1);
    expect(r.sent).toEqual([UPDATE, NOTICE, STEP1]);
  });

  it('drop이면 보내지 않고 센다', () => {
    const r = rig();
    r.set('drop');
    r.conn.send(STEP2);
    expect(r.sent).toEqual([]);
    expect(r.drops).toEqual([1]);
  });

  it('hold면 판정이 끝날 때까지 붙들고, 뒤 메시지(내용 아님 포함)도 순서대로 — 판정 뒤 send면 같은 순서로 보낸다', async () => {
    const r = rig();
    r.set('hold');
    r.conn.send(STEP2);
    r.conn.send(NOTICE);
    r.conn.send(UPDATE);
    expect(r.sent).toEqual([]);
    r.set('send');
    await r.release();
    expect(r.sent).toEqual([STEP2, NOTICE, UPDATE]);
    expect(r.settles()).toBe(1);
    r.conn.send(UPDATE);
    expect(r.sent.length).toBe(4); // 붙듦이 풀린 뒤는 바로
  });

  it('판정 뒤에도 hold면 다시 기다린다 · 그 뒤 drop이면 붙든 내용을 모두 버린다(한 번에 센다)', async () => {
    const r = rig();
    r.set('hold');
    r.conn.send(STEP2);
    r.conn.send(NOTICE);
    r.conn.send(UPDATE);
    await r.release();
    expect(r.settles()).toBe(2);
    r.set('drop');
    await r.release();
    expect(r.sent).toEqual([]);
    expect(r.drops).toEqual([2]);
  });

  it('판정이 던지면(연결을 닫음) 붙든 것을 버린다', async () => {
    const r = rig();
    r.set('hold');
    r.conn.send(STEP2);
    r.failWith(new Error('review-hidden'));
    await r.release();
    expect(r.sent).toEqual([]);
    expect(r.drops).toEqual([1]);
  });

  it('붙든 동안 닫기 메시지 — 붙든 것을 버리고 닫기만 바로 보낸다(판정이 끝나도 보내지 않음)', async () => {
    const r = rig();
    r.set('hold');
    r.conn.send(UPDATE);
    r.conn.send(CLOSE);
    expect(r.sent).toEqual([CLOSE]);
    expect(r.drops).toEqual([1]);
    r.set('send');
    await r.release();
    expect(r.sent).toEqual([CLOSE]);
  });

  it('내보내다 연결이 닫히면(원래 send가 닫기를 보냄) 남은 것을 보내지 않는다', async () => {
    const sent: Uint8Array[] = [];
    let v: SendVerdict = 'hold';
    let release!: () => void;
    const conn = {
      send(m: Uint8Array) { sent.push(m); if (m === STEP2) this.send(CLOSE); }, // 소켓이 닫히는 중 — Connection.close()가 this.send로 닫기를 보낸다
    } as unknown as Connection;
    gateSends(conn, { verdict: () => v, settle: () => new Promise<void>((res) => { release = res; }), dropped: () => undefined, overflow: () => undefined, maxHeld: 10 });
    conn.send(STEP2);
    conn.send(UPDATE);
    v = 'send';
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toEqual([STEP2, CLOSE]);
  });

  it('붙든 수가 상한을 넘으면 버리고 overflow(연결 닫기)', () => {
    const r = rig(2);
    r.set('hold');
    r.conn.send(UPDATE);
    r.conn.send(UPDATE);
    r.conn.send(NOTICE);
    expect(r.overflows()).toBe(1);
    expect(r.drops).toEqual([2]);
    expect(r.sent).toEqual([]);
  });
});
