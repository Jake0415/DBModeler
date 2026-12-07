import { afterEach, describe, expect, it } from 'vitest';
import { startHealthServer, type HealthServer } from '../src/health.js';

let server: HealthServer | undefined;
afterEach(async () => { await server?.close(); server = undefined; });

const get = async (port: number, path: string, method = 'GET') => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method });
  return { status: r.status, body: await r.text() };
};

describe('상태 확인', () => {
  it('[T-P2-200] /healthz는 살아 있으면 200, /readyz는 준비 판정을 따른다', async () => {
    let ready = false;
    server = await startHealthServer({ port: 0, readiness: async () => (ready ? { ok: true } : { ok: false, reason: '시작 중' }) });
    expect(server.port).toBeGreaterThan(0);
    expect((await get(server.port, '/healthz')).status).toBe(200);
    const notReady = await get(server.port, '/readyz');
    expect(notReady.status).toBe(503);
    expect(JSON.parse(notReady.body)).toEqual({ status: 'unavailable', reason: '시작 중' });
    ready = true;
    expect(await get(server.port, '/readyz')).toEqual({ status: 200, body: JSON.stringify({ status: 'ok' }) });
  });

  it('[T-P2-200] 준비 판정이 예외를 던지면 503 + 이유', async () => {
    server = await startHealthServer({ port: 0, readiness: async () => { throw new Error('db down'); } });
    const r = await get(server.port, '/readyz');
    expect(r.status).toBe(503);
    expect(JSON.parse(r.body).reason).toMatch(/db down/);
  });

  it('[T-P2-200] 다른 경로는 404, GET · HEAD 밖은 405', async () => {
    server = await startHealthServer({ port: 0, readiness: async () => ({ ok: true }) });
    expect((await get(server.port, '/nope')).status).toBe(404);
    expect((await get(server.port, '/healthz', 'POST')).status).toBe(405);
    expect((await get(server.port, '/healthz', 'HEAD')).status).toBe(200);
  });
});
