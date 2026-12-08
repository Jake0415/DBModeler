import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COLLAB_RPC_PATHS, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_HEADER } from '@neodb/domain';
import { CollabRpcError, HttpCollabRpc, readRpcSecret } from '../../src/model-versions/collab-rpc.client.js';

/* T-P2-602 — collab 내부 RPC 호출(domain collab-rpc.ts 전송 계약 그대로 — 경로 · 비밀 헤더 · X-Request-Id · 상태 대응 · 시간 제한) */
type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void;
let server: Server;
let url = '';
let handler: Handler = () => undefined;
const seen: Array<{ path: string; secret: string | undefined; rid: string | undefined; body: unknown }> = [];
const dir = mkdtempSync(join(tmpdir(), 'rpc-'));
const secretFile = join(dir, 'secret');
writeFileSync(secretFile, '  new-secret \nold-secret\n');

beforeAll(async () => {
  server = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      seen.push({ path: req.url ?? '', secret: req.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()] as string | undefined, rid: req.headers[COLLAB_RPC_REQUEST_ID_HEADER.toLowerCase()] as string | undefined, body: b ? JSON.parse(b) : null });
      handler(req, b, res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const a = server.address();
  url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); });

const reply = (status: number, body?: unknown): Handler => (_q, _b, res) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(body === undefined ? '' : JSON.stringify(body)); };
const AREA = '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b';
const outcome = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as CollabRpcError).outcome; } };

describe('[ARCH-13.1] collab 내부 RPC 호출', () => {
  it('[ARCH-13.1] freeze — 경로 · 비밀(파일 첫 줄, 앞뒤 공백 제거) · X-Request-Id를 싣고 { seq, at, hash }를 받는다', async () => {
    handler = reply(200, { ok: true, seq: 12, at: '2026-12-08T09:00:00.000Z', hash: 'c'.repeat(64) });
    const rpc = new HttpCollabRpc({ url: `${url}/`, secretFile });
    const r = await rpc.freeze({ areaId: AREA, ver: 1, key: 'k1', by: 'tmod' }, 'rid-1');
    expect(r).toEqual({ seq: 12, at: '2026-12-08T09:00:00.000Z', hash: 'c'.repeat(64) });
    expect(seen.at(-1)).toEqual({ path: COLLAB_RPC_PATHS.freeze, secret: 'new-secret', rid: 'rid-1', body: { areaId: AREA, ver: 1, key: 'k1', by: 'tmod' } });
  });

  it('[ARCH-13.1] 거부 · HTTP 상태 · 모양 틀림 · 시간 초과 · 연결 실패 · 비밀 파일 없음 → 결과 종류', async () => {
    const rpc = new HttpCollabRpc({ url, secretFile, timeoutMs: { freeze: 200, unfreeze: 200 } });
    const req = { areaId: AREA, ver: 1, key: 'k1', by: 'tmod' };
    handler = reply(200, { ok: false, reason: 'frozen_other_key' });
    expect(await outcome(rpc.freeze(req, 'r'))).toEqual({ kind: 'refused', reason: 'frozen_other_key' });
    handler = reply(401);
    expect(await outcome(rpc.freeze(req, 'r'))).toEqual({ kind: 'http', status: 401 });
    handler = reply(200, { ok: true, seq: -1 });
    expect(await outcome(rpc.freeze(req, 'r'))).toEqual({ kind: 'malformed' });
    handler = () => undefined; // 응답하지 않음
    expect(await outcome(rpc.freeze(req, 'r'))).toEqual({ kind: 'timeout' });
    const dead = new HttpCollabRpc({ url: 'http://127.0.0.1:1', secretFile });
    expect(await outcome(dead.freeze(req, 'r'))).toEqual({ kind: 'network' });
    const noSecret = new HttpCollabRpc({ url, secretFile: join(dir, 'none') });
    expect(await outcome(noSecret.freeze(req, 'r'))).toEqual({ kind: 'network' });
  });

  it('[ARCH-13.1] unfreeze — 거부도 결과로 돌려준다(던지지 않음) · 모양 틀림은 던진다', async () => {
    const rpc = new HttpCollabRpc({ url, secretFile });
    handler = reply(200, { ok: false, reason: 'not_frozen' });
    expect(await rpc.unfreeze({ areaId: AREA, ver: 1, key: 'k1', reason: 'cancelled' }, 'r')).toEqual({ ok: false, reason: 'not_frozen' });
    expect(seen.at(-1)!.path).toBe(COLLAB_RPC_PATHS.unfreeze);
    handler = reply(200, { ok: true, seq: 3, at: '2026-12-08T09:00:00.000Z' });
    expect(await rpc.unfreeze({ areaId: AREA, ver: 1, key: 'k1', reason: 'check_failed' }, 'r')).toEqual({ ok: true, seq: 3, at: '2026-12-08T09:00:00.000Z' });
    handler = reply(200, { nope: 1 });
    expect(await outcome(rpc.unfreeze({ areaId: AREA, ver: 1, key: 'k1', reason: 'check_failed' }, 'r'))).toEqual({ kind: 'malformed' });
  });

  it('[ARCH-13.1] 비밀 파일 읽기 — 빈 파일 · 없음은 null', () => {
    const empty = join(dir, 'empty');
    writeFileSync(empty, '\n  \n');
    expect(readRpcSecret(empty)).toBeNull();
    expect(readRpcSecret(join(dir, 'missing'))).toBeNull();
    expect(readRpcSecret(secretFile)).toBe('new-secret');
  });
});
