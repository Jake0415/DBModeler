// T-P2-602m — F-553(TP2602c-R3-01): 서버가 보내는 Stateless(5) 알림 가운데 문서 내용(항목 id)을 담은 방송(fixed)은 호출 지점에서 표시해
// 보내는 문(gateSends)을 지나게 한다. 실제 방송 경로(Hocuspocus Document.broadcastStateless → Connection.send) 그대로 시험한다.
import { Document, type Connection } from '@hocuspocus/server';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { DocCtl } from '../src/doc-ctl.js';
import { asContent, gateSends, type SendGate, type SendVerdict } from '../src/send-gate.js';
import type { Store } from '../src/store.js';

const NAME = 'model:00000000-0000-4000-8000-0000000000aa:1';
const varUint = (n: number): number[] => { const out: number[] = []; while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); } out.push(n); return out; };
const addr = [...Buffer.from('area:1', 'utf8')];
const NOTICE = new Uint8Array([...varUint(addr.length), ...addr, 5, 1, 0x7b]); // 서버 알림(stateless)

function gateOf(v0: SendVerdict) {
  let v = v0;
  let release!: () => void;
  const drops: number[] = [];
  const gate: SendGate = {
    verdict: () => v,
    settle: () => new Promise<void>((res) => { release = res; }),
    dropped: (_c, n) => { drops.push(n); },
    overflow: () => undefined,
    maxHeld: 100,
  };
  return { gate, drops, set: (x: SendVerdict) => { v = x; }, release: async () => { release(); await new Promise((r) => setTimeout(r, 0)); } };
}

describe('[F-553][TP2602c-R3-01] 내용 방송 표시(asContent)', () => {
  it('[F-553] 표시 안의 서버 알림은 내용으로 판정한다(drop이면 버림) · 표시 밖 알림은 판정 없이 보낸다', () => {
    const sent: Uint8Array[] = [];
    const conn = { send(m: Uint8Array) { sent.push(m); } } as unknown as Connection;
    const g = gateOf('drop');
    gateSends(conn, g.gate);
    conn.send(NOTICE);
    expect(sent).toEqual([NOTICE]);
    asContent(() => conn.send(NOTICE));
    expect(sent).toEqual([NOTICE]);
    expect(g.drops).toEqual([1]);
  });

  it('[F-553] 붙든 뒤에도 표시는 남는다 — 판정이 끝나 drop이면 표시한 알림을 버리고(내용 수에 셈), send면 순서대로 보낸다', async () => {
    for (const end of ['drop', 'send'] as const) {
      const sent: Uint8Array[] = [];
      const conn = { send(m: Uint8Array) { sent.push(m); } } as unknown as Connection;
      const g = gateOf('hold');
      gateSends(conn, g.gate);
      asContent(() => conn.send(NOTICE));
      conn.send(NOTICE); // 표시 없는 알림 — 앞에 붙든 것이 있으니 순서대로 붙든다
      expect(sent).toEqual([]);
      g.set(end);
      await g.release();
      if (end === 'drop') { expect(sent).toEqual([]); expect(g.drops).toEqual([1]); } else expect(sent).toEqual([NOTICE, NOTICE]);
    }
  });

  it('[F-553] 표시는 함수가 던져도 풀린다', () => {
    expect(() => asContent(() => { throw new Error('x'); })).toThrow('x');
    const sent: Uint8Array[] = [];
    const conn = { send(m: Uint8Array) { sent.push(m); } } as unknown as Connection;
    gateSends(conn, gateOf('drop').gate);
    conn.send(NOTICE);
    expect(sent).toEqual([NOTICE]);
  });
});

describe('[F-553][TP2602c-R3-01] 실제 방송 경로(DocCtl → Document.broadcastStateless → Connection.send)', () => {
  const ctls: DocCtl[] = [];
  afterEach(() => { for (const c of ctls.splice(0)) c.dispose(); });

  it('[F-553] fixed(관계 id를 담음)는 열람이 막힌 연결에 나가지 않고, 내용 없는 알림(save-failed)은 나간다 · 열린 연결은 둘 다 받는다', () => {
    const doc = new Document(NAME);
    const ctl = new DocCtl(doc.name, doc, 'a', 1, 'ERP', 'edit', {} as Store, loadConfig({ DATABASE_URL: 'postgres://x@y/z' }));
    ctls.push(ctl);
    const mk = (v: SendVerdict) => {
      const got: string[] = [];
      const conn = { messageAddress: NAME, send(m: Uint8Array) { got.push(Buffer.from(m).toString('utf8')); } } as unknown as Connection;
      const g = gateOf(v);
      gateSends(conn, g.gate);
      doc.addConnection(conn);
      return { got, drops: g.drops };
    };
    const shut = mk('drop'), open = mk('send');
    ctl.broadcastContent({ t: 'fixed', ids: ['r-secret'], grp: 'g1' });
    ctl.broadcast({ t: 'save-failed' });
    expect(shut.got.some((s) => s.includes('r-secret'))).toBe(false);
    expect(shut.drops).toEqual([1]);
    expect(shut.got.some((s) => s.includes('save-failed'))).toBe(true);
    expect(open.got.some((s) => s.includes('r-secret'))).toBe(true);
    expect(open.got.some((s) => s.includes('save-failed'))).toBe(true);
    // 내용을 담는 알림은 broadcast로 보낼 수 없다(호출 지점에서 broadcastContent로 표시해야 한다 — 타입 검사)
    // @ts-expect-error fixed는 broadcastContent만
    const typeOnly = (): void => ctl.broadcast({ t: 'fixed', ids: [], grp: 'g' });
    expect(typeof typeOnly).toBe('function');
  });
});
