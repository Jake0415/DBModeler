// (RED 단계 골격) 게이트가 하나도 없는 Hocuspocus 서버 — 인증 · readOnly · 저장 · 고정이 아직 없다.
// 시험을 먼저 쓰고 이 골격에서 실패(RED)를 확인한 뒤 구현으로 바꾼다.
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from '@hocuspocus/server';

export interface CollabOptions {
  wsPort: number;
  rpcPort: number;
  maxUpdateBytes: number;
  checkpointEvery: number;
  revokeSweep: boolean;
}

export async function startCollab(opts: CollabOptions): Promise<{ wsPort: number; rpcPort: number }> {
  const server = new Server({ port: opts.wsPort, address: '127.0.0.1', quiet: true, stopOnSignals: false });
  await server.listen();

  const rpc = http.createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/shutdown') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
      void server.destroy().then(() => process.exit(0));
      return;
    }
    res.writeHead(501, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not-implemented' }));
  });
  await new Promise<void>((resolve) => rpc.listen(opts.rpcPort, '127.0.0.1', resolve));

  return { wsPort: server.address.port, rpcPort: (rpc.address() as AddressInfo).port };
}
