// Hocuspocus 4.9.0 훅 계약(F-167 403 몫 — 스파이크 spikes/collab-pin/test/hooks.test.ts 이식). collab 서버(src/server.ts · doc-ctl.ts)가 기대는 것을
// 훅만 건 맨 서버로 확인한다. Hocuspocus · Yjs를 올렸을 때 이 시험이 깨지면 쓰기 구간 · 게이트의 전제가 바뀐 것이다.
//  ① 버전 고정: @hocuspocus/server · provider 4.9.0
//  ② beforeSync를 기다린 뒤에 적용한다 — 그사이 같은 문서의 다른 연결 쓰기가 판정 · 적용된다(문서에서 차례를 세우지 않음 → 문서별 쓰기 구간이 필요)
//  ③ beforeSync가 던져도 그 메시지의 afterHandleMessage는 불린다(구간이 반드시 풀림) · beforeHandleMessage가 던지면 둘 다 불리지 않는다
//  ④ beforeSync에서 connection.readOnly = true면 그 쓰기는 반영되지 않는다
//  ⑤ onAuthenticate가 던진 reason은 provider의 인증 실패 사유로, connection.close의 reason은 CLOSE 사유 문자열로 간다
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { Server } from '@hocuspocus/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as Y from 'yjs';

const calls: { who: string; hook: string }[] = [];
const gates = new Map<string, Promise<void>>();
const ctl = { throwSync: '', throwMessage: '', readOnly: '' };
let server: Server;
let url = '';
const providers: HocuspocusProvider[] = [];

async function waitFor(pred: () => boolean, what = '', ms = 4000): Promise<void> {
  const t0 = Date.now();
  while (!pred()) {
    if (Date.now() - t0 > ms) throw new Error(`시간 초과: ${what} ${JSON.stringify(calls.slice(-8))}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}

function connect(token: string, name = 'doc'): { doc: Y.Doc; p: HocuspocusProvider; state: { synced: boolean; denied: string | null; closes: string[] } } {
  const doc = new Y.Doc();
  const state = { synced: false, denied: null as string | null, closes: [] as string[] };
  const ws = new HocuspocusProviderWebsocket({ url, delay: 50, minDelay: 50, maxDelay: 100, jitter: false });
  const p = new HocuspocusProvider({
    websocketProvider: ws, name, document: doc, token,
    onSynced: () => { state.synced = true; },
    onAuthenticationFailed: ({ reason }) => { state.denied = reason; },
    onClose: ({ event }) => { state.closes.push(event?.reason ?? ''); },
  });
  p.attach();
  providers.push(p);
  return { doc, p, state };
}

beforeAll(async () => {
  server = new Server({
    port: 0, address: '127.0.0.1', quiet: true, stopOnSignals: false,
    async onAuthenticate({ token }) {
      if (token === 'deny') throw { reason: 'session-invalid' };
      return { who: token };
    },
    async beforeHandleMessage({ context }) {
      calls.push({ who: context.who, hook: 'beforeHandleMessage' });
      if (ctl.throwMessage === context.who) throw { code: 4401, reason: 'session-revoked' };
    },
    async beforeSync({ context, connection, type }) {
      if (type === 0) return;
      calls.push({ who: context.who, hook: `beforeSync:${type}` });
      const g = type === 2 ? gates.get(context.who) : undefined;
      if (g) await g;
      if (ctl.throwSync === context.who) throw { code: 4400, reason: 'unsupported-sync-type' };
      connection.readOnly = ctl.readOnly === context.who;
    },
    async afterHandleMessage({ context }) {
      calls.push({ who: context.who, hook: 'afterHandleMessage' });
    },
  });
  await server.listen();
  url = `ws://127.0.0.1:${server.address.port}`;
});
afterAll(async () => {
  for (const p of providers) { p.destroy(); p.configuration.websocketProvider.destroy(); }
  await server?.destroy();
});

const serverDoc = () => server.hocuspocus.documents.get('doc')!;
const hooksOf = (who: string) => calls.filter((c) => c.who === who).map((c) => c.hook);
/** 그 연결의 쓰기 메시지(beforeSync:2)가 afterHandleMessage까지 끝났는가 */
const writeDone = (who: string) => { const h = hooksOf(who), at = h.indexOf('beforeSync:2'); return at >= 0 && h[at + 1] === 'afterHandleMessage'; };

describe('Hocuspocus 4.9.0 훅 계약', () => {
  it('[RP-R02] ① 설치된 판이 4.9.0이다(올리면 이 시험 · 쓰기 구간을 다시 본다)', () => {
    const ver = (m: string) => (JSON.parse(readFileSync(fileURLToPath(new URL(`../../../node_modules/${m}/package.json`, import.meta.url)), 'utf8')) as { version: string }).version;
    expect([ver('@hocuspocus/server'), ver('@hocuspocus/provider')]).toEqual(['4.9.0', '4.9.0']);
  });

  it('[RP-R02][ARCH-13.1] ② A의 beforeSync를 기다리는 사이 B의 쓰기가 판정 · 적용된다(문서 단위 차례 없음)', async () => {
    const a = connect('A'), b = connect('B');
    await waitFor(() => a.state.synced && b.state.synced);
    let release!: () => void;
    gates.set('A', new Promise<void>((r) => { release = r; }));
    a.doc.getMap('m').set('a', 1);
    await waitFor(() => hooksOf('A').includes('beforeSync:2'), 'A 판정');
    b.doc.getMap('m').set('b', 1);
    await waitFor(() => serverDoc().getMap('m').has('b'), 'B 적용');
    expect(serverDoc().getMap('m').has('a')).toBe(false); // A는 아직 판정 중 — 적용 전
    release();
    gates.delete('A');
    await waitFor(() => serverDoc().getMap('m').has('a'));
  });

  it('[RP-R02][ARCH-13.1] ③ beforeSync가 던져도 afterHandleMessage가 불린다 · beforeHandleMessage가 던지면 둘 다 불리지 않는다', async () => {
    const c = connect('C');
    await waitFor(() => c.state.synced && hooksOf('C').includes('beforeSync:1')); // 서버가 첫 동기화 응답까지 처리한 뒤
    ctl.throwSync = 'C';
    calls.length = 0;
    c.doc.getMap('m').set('c', 1);
    await waitFor(() => writeDone('C'));
    // 그 쓰기 메시지의 차례만 본다(같은 연결의 다른 메시지 — 인식 정보 등 — 가 앞뒤에 섞일 수 있다)
    const hc = hooksOf('C'), at = hc.indexOf('beforeSync:2');
    expect(hc.slice(at - 1, at + 2)).toEqual(['beforeHandleMessage', 'beforeSync:2', 'afterHandleMessage']);
    await waitFor(() => c.state.closes.includes('unsupported-sync-type'));
    ctl.throwSync = '';

    const d = connect('D');
    await waitFor(() => d.state.synced && hooksOf('D').includes('beforeSync:1'));
    ctl.throwMessage = 'D';
    calls.length = 0;
    d.doc.getMap('m').set('d', 1);
    await waitFor(() => d.state.closes.includes('session-revoked'));
    expect(hooksOf('D').filter((h) => h.startsWith('beforeSync'))).toEqual([]); // 던진 메시지는 판정 · 적용 단계에 가지 않는다
    expect(serverDoc().getMap('m').has('d')).toBe(false);
    ctl.throwMessage = '';
  });

  it('[RP-R02][ARCH-13.1] ④ beforeSync에서 readOnly면 반영하지 않는다 · ⑤ 인증 거부 사유는 provider에 문자열로 온다', async () => {
    const e = connect('E');
    await waitFor(() => e.state.synced && hooksOf('E').includes('beforeSync:1'));
    ctl.readOnly = 'E';
    calls.length = 0;
    e.doc.getMap('m').set('e', 1);
    await waitFor(() => writeDone('E'));
    expect(serverDoc().getMap('m').has('e')).toBe(false);
    ctl.readOnly = '';
    const x = connect('deny');
    await waitFor(() => x.state.denied !== null);
    expect(x.state.denied).toBe('session-invalid');
  });
});
