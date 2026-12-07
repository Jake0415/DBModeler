// 상태 확인 HTTP — /healthz(프로세스 살아 있음) · /readyz(DB 연결 + pg-boss 시작됨, 종료 중이면 503). Node 기본 http만.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { errText } from './log.js';

export type Readiness = { ok: true } | { ok: false; reason: string };

export interface HealthServer {
  readonly port: number;
  close(): Promise<void>;
}

export async function startHealthServer(opts: { port: number; host?: string; readiness: () => Promise<Readiness> }): Promise<HealthServer> {
  const server: Server = createServer((req, res) => {
    const send = (status: number, body: object) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') { send(405, { status: 'method_not_allowed' }); return; }
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/healthz') { send(200, { status: 'ok' }); return; }
    if (path !== '/readyz') { send(404, { status: 'not_found' }); return; }
    opts.readiness().then(
      (r) => (r.ok ? send(200, { status: 'ok' }) : send(503, { status: 'unavailable', reason: r.reason })),
      (e: unknown) => send(503, { status: 'unavailable', reason: errText(e) }),
    );
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, opts.host ?? '0.0.0.0', () => { server.off('error', reject); resolve(); });
  });
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
