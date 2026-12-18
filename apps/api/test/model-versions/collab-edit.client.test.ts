import { createServer, type Server, type ServerResponse } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COLLAB_EDIT_RPC_PATHS, COLLAB_RPC_REQUEST_ID_HEADER, COLLAB_RPC_SECRET_HEADER, type CollabPurgeRequest, type CollabReflectRequest } from '@neodb/domain';
import { CollabRpcError } from '../../src/model-versions/collab-rpc.client.js';
import { HttpCollabEditRpc } from '../../src/model-versions/collab-edit.client.js';
import { collabRefusalError } from '../../src/model-versions/model-edit.service.js';

/* T-P3-014a — 작업본을 고치는 collab RPC(완전히 지우기 · 물리에 반영) 부르는 쪽: 경로 · 비밀 · 응답 파서 · 전송 실패 · 거부 사유 → API 오류 */
let server: Server;
let url = '';
let handler: (res: ServerResponse) => void = () => undefined;
const seen: Array<{ path: string; secret: unknown; rid: unknown; body: unknown }> = [];
const secretFile = join(mkdtempSync(join(tmpdir(), 'edit-rpc-')), 'secret');
writeFileSync(secretFile, 's1\n');
const reply = (status: number, body: unknown) => (res: ServerResponse) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };

beforeAll(async () => {
  server = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      seen.push({ path: req.url ?? '', secret: req.headers[COLLAB_RPC_SECRET_HEADER.toLowerCase()], rid: req.headers[COLLAB_RPC_REQUEST_ID_HEADER.toLowerCase()], body: JSON.parse(b) });
      handler(res);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const a = server.address();
  url = `http://127.0.0.1:${typeof a === 'object' && a ? a.port : 0}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise((r) => server.close(r)); });

const AREA = '3b1f6c2e-8d4a-4f0e-9a7b-1c2d3e4f5a6b';
const actor = { id: 'tmod', name: '모델러', sessRev: 1 };
const origin = { ip: null, ua: null, requestId: 'rid-1' };
const PURGE: CollabPurgeRequest = { areaId: AREA, ver: 1, grp: 'g1', itemKeys: ['E:e1'], requestKey: 'purge:x', actor, origin, audit: { sysName: 'ERP', areaName: '사원' } };
const REFLECT: CollabReflectRequest = { areaId: AREA, ver: 1, expectHash: null, actor, origin };
const group = { grp: 'g1', label: '엔터티 삭제 · 사원', at: '2026-12-11T00:00:00.000Z', by: 'tmod', n: { E: 1, A: 0, R: 0, M: 0, V: 0 } };
const outcome = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return (e as CollabRpcError).outcome; } };
const rpc = (timeout = 2_000) => new HttpCollabEditRpc({ url: `${url}/`, secretFile, timeoutMs: { purgeTrash: timeout, reflectPhys: timeout } });

describe('collab 편집 RPC 호출', () => {
  it('완전히 지우기 · 물리에 반영 — 경로 · 비밀 · 요청 ID를 싣고 결과를 그대로 돌려준다(거부 포함)', async () => {
    const ok = { ok: true, seq: 3, at: '2026-12-11T00:00:00.000Z', changeBatchId: AREA, group, replayed: false };
    handler = reply(200, ok);
    expect(await rpc().purgeTrash(PURGE, 'rid-1')).toEqual(ok);
    expect(seen.at(-1)).toEqual({ path: COLLAB_EDIT_RPC_PATHS.purgeTrash, secret: 's1', rid: 'rid-1', body: PURGE });
    handler = reply(200, { ok: false, reason: 'group_gone', group: null });
    expect(await rpc().purgeTrash(PURGE, 'rid-1')).toEqual({ ok: false, reason: 'group_gone', group: null });
    handler = reply(200, { ok: true, seq: 4, basis: null, same: false });
    expect(await rpc().reflectPhys(REFLECT, 'rid-1')).toEqual({ ok: true, seq: 4, basis: null, same: false });
    expect(seen.at(-1)).toMatchObject({ path: COLLAB_EDIT_RPC_PATHS.reflectPhys, body: REFLECT });
  });

  it('전송 실패 — HTTP 상태 · 모양 틀림 · 시간 초과 · 비밀 파일 없음 · 연결 실패는 CollabRpcError', async () => {
    handler = reply(500, {});
    expect(await outcome(rpc().purgeTrash(PURGE, 'r'))).toEqual({ kind: 'http', status: 500 });
    handler = reply(200, { ok: true });
    expect(await outcome(rpc().purgeTrash(PURGE, 'r'))).toEqual({ kind: 'malformed' });
    expect(await outcome(rpc().reflectPhys(REFLECT, 'r'))).toEqual({ kind: 'malformed' });
    handler = () => undefined;
    expect(await outcome(rpc(100).purgeTrash(PURGE, 'r'))).toEqual({ kind: 'timeout' });
    expect(await outcome(new HttpCollabEditRpc({ url, secretFile: `${secretFile}.none` }).purgeTrash(PURGE, 'r'))).toEqual({ kind: 'network' });
    expect(await outcome(new HttpCollabEditRpc({ url: 'http://127.0.0.1:1', secretFile }).reflectPhys(REFLECT, 'r'))).toEqual({ kind: 'network' });
  });

  it('오류 응답의 code(500 audit_failed)를 싣는다 — 본문이 없거나 JSON이 아니면 null', async () => {
    const code = async () => { try { await rpc().purgeTrash(PURGE, 'r'); return 'ok'; } catch (e) { return (e as CollabRpcError).code; } };
    handler = reply(500, { code: 'audit_failed', message: 'x' });
    expect(await code()).toBe('audit_failed');
    handler = reply(500, { code: 1 });
    expect(await code()).toBeNull();
    handler = (res) => { res.writeHead(500); res.end('<html>'); };
    expect(await code()).toBeNull();
  });

  it('거부 사유 → 오류 코드 · 상태 · detail(계약 TrashPurgeConflict · PhysReflectConflict)', () => {
    const of = (reason: Parameters<typeof collabRefusalError>[0], state: string | null = null, g: unknown = null) => {
      const e = collabRefusalError(reason, { action: '삭제', state, group: g as never });
      const b = e.getResponse() as { code: string; detail?: unknown };
      return [e.getStatus(), b.code, b.detail ?? null];
    };
    expect(of('not_found')).toEqual([404, 'NOT_FOUND', null]);
    expect(of('not_edit', 'confirmed')).toEqual([409, 'CONFLICT_STATE', { reason: 'not_edit', state: 'confirmed' }]);
    expect(of('review')).toEqual([409, 'LOCK_HELD', { reason: 'review' }]);
    expect(of('frozen')).toEqual([409, 'CONFLICT_FROZEN', null]);
    expect(of('revoked')).toEqual([401, 'SESSION_REVOKED', { reason: 'stale' }]);
    expect(of('forbidden')).toEqual([403, 'FORBIDDEN_STALE_PERMISSION', null]);
    expect(of('key_reused')).toEqual([409, 'CONFLICT_DUPLICATE', { reason: 'idempotency_key_reused' }]);
    expect(of('group_gone')).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'gone', group: null }]);
    const now = { ...group, itemKeys: ['E:e1'] };
    expect(of('group_changed', null, now)).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'changed', group: now }]);
    // [F-1160] collab이 판정한 저장 순번이 있으면 detail.seq로 그대로(없으면 칸 없음 — 예전 모양)
    const withSeq = (reason: 'group_changed' | 'group_gone', g: unknown, seq: number) => (collabRefusalError(reason, { action: '삭제', state: null, group: g as never, seq }).getResponse() as { detail?: unknown }).detail;
    expect(withSeq('group_changed', now, 7)).toEqual({ reason: 'changed', group: now, seq: 7 });
    expect(withSeq('group_gone', null, 0)).toEqual({ reason: 'gone', group: null, seq: 0 });
    expect(of('basis_changed')).toEqual([409, 'CONFLICT_STALE_REVISION', { reason: 'basis_changed' }]);
  });
});
