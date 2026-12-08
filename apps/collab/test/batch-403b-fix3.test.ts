// T-P2-403b 수정 3 단위 — 재리뷰 2 지적 TP2403b-R2-01(종료 대기는 시작된 처리기에만 · 본문 수신 단계 요청은 종료 때 취소).
import { mkdtempSync, writeFileSync } from 'node:fs';
import { request as httpRequest, type ClientRequest } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stopBatches } from '../src/batch/shutdown.js';
import { startRpc, type RpcServer } from '../src/rpc/server.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function secretFile(): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'collab-rpc-fix3-')), 'secret');
  writeFileSync(file, 's1\n');
  return file;
}
/** 본문 일부만 보내고 멈춘 요청(본문 수신 단계) — 소켓이 닫히면 closed */
function partialPost(port: number): { req: ClientRequest; closed: Promise<void> } {
  const req = httpRequest({ host: '127.0.0.1', port, path: '/x', method: 'POST', headers: { 'x-neodb-rpc-secret': 's1', 'content-type': 'application/json', 'content-length': '100' } });
  req.on('error', () => undefined);
  const closed = new Promise<void>((r) => { req.on('close', () => r()); });
  req.write('{"a":');
  return { req, closed };
}

describe('TP2403b-R2-01 — 종료 대기는 시작된 처리기에만', () => {
  let rpc: RpcServer | null = null;
  const reqs: ClientRequest[] = [];
  afterEach(async () => { for (const r of reqs.splice(0)) r.destroy(); await rpc?.close(100); rpc = null; });

  it('[TP2403b-R2-01] 본문 수신 중인 연결만 있고 처리기가 0개면 — stopBatches는 기다리지 않고 돌아오며, 그 요청은 소켓을 닫아 취소하고 처리기를 시작하지 않는다', async () => {
    let entered = 0;
    rpc = await startRpc({
      host: '127.0.0.1', port: 0, secretFile: secretFile(), log: () => undefined,
      routes: [{ match: (p) => (p === '/x' ? {} : null), maxBytes: 1024, handle: async () => { entered++; return { status: 200, body: {} }; } }],
    });
    const { req, closed } = partialPost(rpc.port);
    reqs.push(req);
    await sleep(50); // 서버가 본문을 읽기 시작할 때까지
    let aborted = false, back = false;
    const logs: string[] = [];
    const p = stopBatches(rpc, () => { aborted = true; }, 10, (m) => logs.push(m), 20).then(() => { back = true; });
    await sleep(150);
    // 고치기 전: 본문 수신 중인 요청도 inflight로 세어, 처리기가 없는데도 돌아오지 않고 소켓 닫기 · 저장 정리를 막았다
    expect(back).toBe(true);
    await p;
    expect(aborted).toBe(false);
    expect(rpc.inflight).toBe(0);
    await Promise.race([closed, sleep(1000)]);
    expect(req.destroyed || req.socket?.destroyed).toBe(true); // 서버가 소켓을 닫았다(api 쪽은 결과 불명 → 적용 전이라 안전)
    req.write('1}'.padEnd(95, ' ')); // 남은 본문이 와도
    await sleep(50);
    expect(entered).toBe(0); // 처리기를 시작하지 않는다
  });

  it('[TP2403b-R2-01][TP2403b-08] 처리기가 실행 중이면 본문 수신 중인 요청만 취소하고, 처리기는 끝날 때까지 기다린다', async () => {
    let finish!: () => void;
    const handled = new Promise<void>((r) => { finish = r; });
    let entered = 0;
    rpc = await startRpc({
      host: '127.0.0.1', port: 0, secretFile: secretFile(), log: () => undefined,
      routes: [{ match: (p) => (p === '/x' ? {} : null), maxBytes: 1024, handle: async () => { entered++; await handled; return { status: 200, body: {} }; } }],
    });
    const call = fetch(`http://127.0.0.1:${rpc.port}/x`, { method: 'POST', headers: { 'x-neodb-rpc-secret': 's1', 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    while (entered === 0) await sleep(5);
    const { req, closed } = partialPost(rpc.port);
    reqs.push(req);
    await sleep(50);
    let aborted = false, back = false;
    const p = stopBatches(rpc, () => { aborted = true; }, 10, () => undefined, 20).then(() => { back = true; });
    await Promise.race([closed, sleep(1000)]);
    expect(req.destroyed || req.socket?.destroyed).toBe(true); // 본문 수신 단계 요청은 바로 닫힌다
    await sleep(100);
    expect(aborted).toBe(true);
    expect(back).toBe(false); // 실행 중인 처리기는 끝날 때까지 기다린다(08 유지)
    expect(rpc.inflight).toBe(1);
    finish();
    await p;
    expect(back).toBe(true);
    expect(entered).toBe(1);
    expect((await call)?.status).toBe(200);
  });

  it('[TP2403b-R2-01] 취소 뒤에 온 새 요청은 소켓을 끊지 않고 503(종료 중)으로 답하고, 처리기를 시작하지 않는다', async () => {
    let entered = 0;
    rpc = await startRpc({
      host: '127.0.0.1', port: 0, secretFile: secretFile(), log: () => undefined,
      routes: [{ match: (p) => (p === '/x' ? {} : null), maxBytes: 1024, handle: async () => { entered++; return { status: 200, body: {} }; } }],
    });
    expect(rpc.cancelPending()).toBe(0);
    const r = await fetch(`http://127.0.0.1:${rpc.port}/x`, { method: 'POST', headers: { 'x-neodb-rpc-secret': 's1', 'content-type': 'application/json' }, body: '{}' });
    expect(r.status).toBe(503);
    expect(entered).toBe(0);
    expect(rpc.inflight).toBe(0);
  });
});
