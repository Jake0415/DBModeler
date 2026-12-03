// Hocuspocus 훅 계약 — 쓰기 구간(src/collab.ts · src/section.ts)이 기대는 것을, 스파이크 서버가 아니라 훅만 건 맨 Hocuspocus 서버로 직접 확인한다(설치된 버전 그대로).
//
// 쓰기 구간은 쓰기 메시지의 beforeSync에서 들어가 그 메시지의 afterHandleMessage에서 놓는다. 그래서 다음이 지켜져야 ‘구간은 반드시 풀린다’가 성립한다:
//  · beforeSync가 불린 메시지에는 afterHandleMessage가 그 뒤에 꼭 한 번 불린다 — 적용 단계가 던져도(갱신 수신자 · 모르는 하위형), beforeSync가 던져도, 그 연결이 이미 닫혔어도
//  · beforeHandleMessage가 던진 메시지에는 beforeSync도 afterHandleMessage도 불리지 않는다(구간에 들어간 적이 없다)
// 그리고 구간이 왜 필요한가: 훅을 기다리는 사이에 같은 문서의 다른 연결 메시지가 끼어든다(Hocuspocus는 연결마다 차례로 처리할 뿐, 문서에서는 차례를 세우지 않는다).
// Hocuspocus를 올렸을 때 이 시험이 깨지면 쓰기 구간의 전제가 바뀐 것이다 — src/collab.ts를 다시 본다.
// onChange 훅은 따로 본다: 던지면 그 메시지의 afterHandleMessage는 불리지만 서버 프로세스가 죽는다(스파이크 서버는 onChange를 쓰지 않는다).
// 스파이크 시험이라 추적 ID 태그는 달지 않는다.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Server } from '@hocuspocus/server';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import * as Y from 'yjs';
import { sleep, waitFor } from '../src/client.ts';
import { SPIKE_DIR } from '../src/env.ts';
import { MuxSocket } from '../src/mux.ts';
import type { MuxSession } from '../src/mux.ts';

/** 훅 호출 기록 — 어느 연결(세션)의 어느 훅인가. beforeSync에는 Sync 하위형을 붙인다 */
const calls: { session: string | null; hook: string }[] = [];
/** 시험이 켜는 것: 어디서 던질 것인가 */
const throwing = { listener: false, beforeSync: false, beforeHandleMessage: false };
let server: Server;
let url: string;
let errors: MockInstance<typeof console.error>;
const muxes: MuxSocket[] = [];
let n = 0;

beforeAll(async () => {
  // Hocuspocus · y-protocols는 던진 것을 console.error로 알린다 — 출력은 가리고, 알렸는지는 시험이 본다
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  server = new Server({
    port: 0,
    address: '127.0.0.1',
    quiet: true,
    stopOnSignals: false,
    async afterLoadDocument({ document }) {
      // 갱신 수신자 — Hocuspocus 자신의 수신자(onChange · 저장 예약 · 방송) 뒤에 붙는다. 스파이크 서버의 저장 수신자(ctl.onUpdate)가 붙는 자리다
      document.on('update', () => {
        if (throwing.listener) throw new Error('갱신 수신자가 던짐');
      });
    },
    async beforeHandleMessage({ connection }) {
      calls.push({ session: connection.sessionId, hook: 'beforeHandleMessage' });
      if (throwing.beforeHandleMessage) throw { code: 4401, reason: 'no-session' };
    },
    async beforeSync({ connection, type }) {
      calls.push({ session: connection.sessionId, hook: `beforeSync:${type}` });
      if (throwing.beforeSync) throw { code: 4400, reason: 'no-write' };
    },
    async afterHandleMessage({ connection }) {
      calls.push({ session: connection.sessionId, hook: 'afterHandleMessage' });
    },
  });
  await server.listen();
  url = `ws://127.0.0.1:${server.address.port}`;
});
afterEach(() => {
  throwing.listener = throwing.beforeSync = throwing.beforeHandleMessage = false;
  for (const m of muxes.splice(0)) m.destroy();
});
afterAll(async () => {
  await server?.destroy();
  errors?.mockRestore();
});

const sessionOf = (s: MuxSession): string => s.address.split('\0')[1];
/** 그 연결의 훅 호출을 불린 순서대로 */
const of = (s: MuxSession): string[] => calls.filter((c) => c.session === sessionOf(s)).map((c) => c.hook);
/** 표식 하나를 쓴 갱신 */
function markUpdate(key: string): Uint8Array {
  const d = new Y.Doc();
  const ups: Uint8Array[] = [];
  d.on('update', (u: Uint8Array) => ups.push(u));
  d.getMap('marks').set(key, 1);
  return ups[0];
}
/** 새 문서에 한 소켓의 연결 count개 — 접속 · 첫 동기화까지의 훅 호출은 기록에서 지운다 */
async function connect(count: number): Promise<{ doc: string; m: MuxSocket; ss: MuxSession[] }> {
  const doc = `hooks-${process.pid}-${++n}`;
  const m = await MuxSocket.connect(url);
  muxes.push(m);
  const ss: MuxSession[] = [];
  for (let i = 0; i < count; i++) ss.push(await m.open(doc, 'token'));
  calls.length = 0;
  errors.mockClear();
  return { doc, m, ss };
}
/** 서버 문서에 그 표식이 있는가 */
const applied = (doc: string, key: string): boolean => server.hocuspocus.documents.get(doc)?.getMap('marks').has(key) ?? false;
const logged = (text: string): boolean => errors.mock.calls.some((args) => args.some((a) => String(a instanceof Error ? a.message : a).includes(text)));
const WRITE = ['beforeHandleMessage', 'beforeSync:2', 'afterHandleMessage'];

describe('Hocuspocus 훅 계약 — beforeSync가 불린 메시지에는 afterHandleMessage가 꼭 불린다', () => {
  test('평소: beforeHandleMessage → beforeSync → (적용) → afterHandleMessage, 답은 ‘반영함’', async () => {
    const { doc, m, ss } = await connect(1);
    m.sendTogether([ss[0].frame('update', markUpdate('k'))]);
    await m.judged([[ss[0], 1]]);
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons, applied: applied(doc, 'k') }).toEqual({ calls: WRITE, statuses: [true], closed: [], applied: true });
  });

  test('적용 도중 갱신 수신자가 던져도 afterHandleMessage가 불린다 — y-protocols가 삼키고 알리며, 적용은 끝났고 답은 ‘반영함’이다(그래서 저장 수신자는 던지면 안 된다)', async () => {
    const { doc, m, ss } = await connect(1);
    throwing.listener = true;
    m.sendTogether([ss[0].frame('update', markUpdate('k'))]);
    await m.judged([[ss[0], 1]]);
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons, applied: applied(doc, 'k') }).toEqual({ calls: WRITE, statuses: [true], closed: [], applied: true });
    expect(logged('Caught error while handling a Yjs update')).toBe(true);
  });

  test('beforeSync가 던지면 적용은 없고 afterHandleMessage는 불린다 — 연결은 던진 사유로 끊긴다', async () => {
    const { doc, m, ss } = await connect(1);
    throwing.beforeSync = true;
    m.sendTogether([ss[0].frame('update', markUpdate('k'))]);
    await waitFor(() => ss[0].closeReasons.length > 0, 5_000, '끊김');
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons, applied: applied(doc, 'k') }).toEqual({ calls: WRITE, statuses: [], closed: ['no-write'], applied: false });
  });

  test('적용 단계가 던져도(모르는 Sync 하위형) afterHandleMessage가 불린다 — 연결은 끊긴다', async () => {
    const { doc, m, ss } = await connect(1);
    m.sendTogether([ss[0].frame(9, markUpdate('k'))]);
    await waitFor(() => ss[0].closeReasons.length > 0, 5_000, '끊김');
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons.length, applied: applied(doc, 'k') }).toEqual({
      calls: ['beforeHandleMessage', 'beforeSync:9', 'afterHandleMessage'],
      statuses: [],
      closed: 1,
      applied: false,
    });
    expect(logged('unknown type')).toBe(true);
  });

  test('beforeHandleMessage가 던지면 beforeSync도 afterHandleMessage도 불리지 않는다 — 그 메시지는 구간에 들어간 적이 없다', async () => {
    const { doc, m, ss } = await connect(1);
    throwing.beforeHandleMessage = true;
    m.sendTogether([ss[0].frame('update', markUpdate('k'))]);
    await waitFor(() => ss[0].closeReasons.length > 0, 5_000, '끊김');
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons, applied: applied(doc, 'k') }).toEqual({ calls: ['beforeHandleMessage'], statuses: [], closed: ['no-session'], applied: false });
  });

  test('닫힌 연결의 큐에 남은 쓰기도 처리된다(Hocuspocus는 닫을 때 그 연결의 큐를 비우지 않는다) — 훅은 그대로 짝으로 불린다', async () => {
    const { doc, m, ss } = await connect(2); // 둘째 연결은 붙어 있는 채로 — 문서가 내려가지 않는다
    m.sendTogether([ss[0].closeFrame(), ss[0].frame('update', markUpdate('k'))]);
    await m.judged([[ss[0], 2]]); // 닫기 응답 + 쓰기 판정
    expect({ calls: of(ss[0]), statuses: ss[0].statuses, closed: ss[0].closeReasons, applied: applied(doc, 'k') }).toEqual({
      calls: ['beforeHandleMessage', 'afterHandleMessage', ...WRITE], // 닫기 메시지(Sync가 아니다) → 쓰기
      statuses: [true],
      closed: ['provider_initiated'],
      applied: true,
    });
    await waitFor(() => ss[1].hasMark('k'), 5_000, '붙어 있는 연결에 방송');
  });
});

describe('Hocuspocus는 문서에서 차례를 세우지 않는다 — 쓰기 구간이 필요한 이유', () => {
  test('한 틱에 온 두 연결의 쓰기: 앞 연결의 beforeSync와 afterHandleMessage 사이에 뒤 연결의 beforeSync가 불린다', async () => {
    const { m, ss } = await connect(2);
    m.sendTogether([ss[0].frame('update', markUpdate('a')), ss[1].frame('update', markUpdate('b'))]);
    await m.judged([
      [ss[0], 1],
      [ss[1], 1],
    ]);
    const at = (s: MuxSession, hook: string): number => calls.findIndex((c) => c.session === sessionOf(s) && c.hook === hook);
    expect({ first: of(ss[0]), second: of(ss[1]) }).toEqual({ first: WRITE, second: WRITE });
    // 앞 연결의 판정(beforeSync) → 뒤 연결의 판정 → 앞 연결의 적용 끝(afterHandleMessage): 판정과 적용 사이에 다른 연결의 판정이 끼어든다
    expect(at(ss[0], 'beforeSync:2')).toBeLessThan(at(ss[1], 'beforeSync:2'));
    expect(at(ss[1], 'beforeSync:2')).toBeLessThan(at(ss[0], 'afterHandleMessage'));
  });
});

describe('onChange 훅', () => {
  test('onChange 훅이 던지면: 그 메시지의 afterHandleMessage는 불리지만, Hocuspocus가 그 약속을 기다리지도 잡지도 않아 서버 프로세스가 죽는다', async () => {
    const out = path.join(os.tmpdir(), `collab-pin-onchange-${process.pid}-${Date.now()}.json`);
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'test/fixtures/onchange-throws.ts', out], { cwd: SPIKE_DIR, stdio: ['ignore', 'pipe', 'pipe'] });
    try {
      const stderr: string[] = [];
      child.stderr.setEncoding('utf8').on('data', (s: string) => stderr.push(s));
      const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)));
      const port = await new Promise<number>((resolve, reject) => {
        let buf = '';
        const timer = setTimeout(() => reject(new Error(`서버 기동 시간 초과\n${stderr.join('')}`)), 20_000);
        child.stdout.setEncoding('utf8').on('data', (s: string) => {
          buf += s;
          const found = buf.match(/^PORT (\d+)$/m);
          if (!found) return;
          clearTimeout(timer);
          resolve(Number(found[1]));
        });
      });
      const m = await MuxSocket.connect(`ws://127.0.0.1:${port}`);
      muxes.push(m);
      const s = await m.open('hooks-onchange', 'token');
      m.sendTogether([s.frame('update', markUpdate('k'))]);
      const code = await Promise.race([exited, sleep(10_000).then(() => 'still-alive' as const)]);
      const record = JSON.parse(fs.readFileSync(out, 'utf8')) as { code: number; calls: string[] };
      // 쓰기 메시지 하나의 기록: 판정 → (적용 중) onChange → afterHandleMessage. 그 뒤 잡히지 않은 거절로 프로세스가 끝났다(종료 코드 1)
      expect({ code, recorded: record.code, write: record.calls.slice(record.calls.lastIndexOf('beforeSync:2')) }).toEqual({
        code: 1,
        recorded: 1,
        write: ['beforeSync:2', 'onChange', 'afterHandleMessage'],
      });
      expect(stderr.join('')).toContain('onChange 훅이 던짐');
    } finally {
      child.kill('SIGKILL');
      fs.rmSync(out, { force: true });
    }
  });
});
