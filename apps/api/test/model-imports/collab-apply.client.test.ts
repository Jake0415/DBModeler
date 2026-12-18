// T-P2-403b 할 일 7 — collab 묶음 어댑터: 상태 대응표 전 행 · 결과 불명 · 계약 고정 예시(packages/model-doc/test/fixtures — collab 경로 시험과 함께 읽는다) · 포트 등록 조건.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBatchRequest, type BatchRequest } from '@neodb/model-doc';
import { CollabApplyClient, collabApplyPortFromEnv, collabFailureError } from '../../src/model-imports/collab-apply.client.js';
import { AppError } from '../../src/common/errors.js';

const fx = (n: string): unknown => JSON.parse(fs.readFileSync(new URL(`../../../../packages/model-doc/test/fixtures/${n}`, import.meta.url), 'utf8'));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-collab-'));
const secretFile = path.join(dir, 'secret');
fs.writeFileSync(secretFile, 'new-value\nold-value\n');
const req = parseBatchRequest(fx('batch-import-request.json'))!;
const AREA = '11111111-1111-4111-8111-111111111111';

/** 응답을 고르는 가짜 fetch — 받은 요청을 남긴다 */
function client(respond: (url: string, init: RequestInit) => Promise<Response> | Response, timeoutMs = 1000) {
  const seen: { url: string; init: RequestInit }[] = [];
  const c = new CollabApplyClient({ url: 'http://collab:4321/', secretFile, timeoutMs, log: () => undefined, fetch: (async (url: string, init: RequestInit) => { seen.push({ url, init }); return respond(url, init); }) as unknown as typeof fetch });
  return { c, seen };
}
const json = (status: number, body: unknown) => new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('collab 묶음 어댑터(CollabApplyClient)', () => {
  it('[TP2406kb-R1-02][F-422] 실패 상태 헤더 뒤 기한 전에 연결이 끊기면 받은 상태 그대로 failed(결과 불명 아님)', async () => {
    for (const status of [423, 409, 400]) {
      const { c } = client(() => new Response(new ReadableStream<Uint8Array>({ start(ctl) { ctl.enqueue(new TextEncoder().encode('{"co')); setTimeout(() => ctl.error(new TypeError('terminated')), 10); } }), { status, headers: { 'content-type': 'application/json' } }), 2000);
      expect(await c.send(AREA, 1, req), String(status)).toEqual({ kind: 'failed', status, failure: null });
    }
    // 200 · 503 헤더 뒤 끊김은 전처럼 결과 불명(malformed · unavailable)
    for (const [status, why] of [[200, 'malformed'], [503, 'unavailable']] as const) {
      const { c } = client(() => new Response(new ReadableStream<Uint8Array>({ start(ctl) { setTimeout(() => ctl.error(new TypeError('terminated')), 10); } }), { status }), 2000);
      expect(await c.send(AREA, 1, req), String(status)).toEqual({ kind: 'unknown', why });
    }
  });

  it('[TP2406kb-02][W-5] 헤더 뒤 본문이 기한 안에 끝나지 않으면 결과 불명(timeout) — 기한은 본문을 다 읽을 때까지', async () => {
    // 헤더(200)는 바로 오고 본문 스트림은 끝나지 않는다 — 신호가 끊기면(기한) 스트림을 오류로 닫는다(실제 fetch와 같은 동작)
    const { c } = client((_u, init) => {
      const body = new ReadableStream<Uint8Array>({ start(ctl) { ctl.enqueue(new TextEncoder().encode('{"seqFrom"')); init.signal?.addEventListener('abort', () => ctl.error(new DOMException('aborted', 'AbortError'))); } });
      return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
    }, 100);
    const t0 = Date.now();
    expect(await c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'timeout' });
    expect(Date.now() - t0).toBeLessThan(2000);
  }, 5000);

  it('[F-422][RV-R02] 계약 경로 · 공유 비밀(파일 첫 줄) · X-Request-Id · 본문 = 요청 그대로 · 200 응답(고정 예시)', async () => {
    const { c, seen } = client(() => json(200, fx('batch-reply.json')));
    const o = await c.send(AREA, 2, req);
    expect(o).toEqual({ kind: 'ok', reply: fx('batch-reply.json') });
    expect(seen[0]!.url).toBe(`http://collab:4321/internal/v1/areas/${AREA}/versions/2/batches`);
    const h = seen[0]!.init.headers as Record<string, string>;
    expect(h['X-NeoDB-Rpc-Secret']).toBe('new-value');
    expect(h['X-Request-Id']).toBe('req-1');
    expect(parseBatchRequest(JSON.parse(String(seen[0]!.init.body)))).toEqual(req);
  });

  it('[F-422] 상태 대응표 전 행(고정 예시) — 실패는 상태 + 계약 본문, 503 · 그 밖 5xx는 결과 불명, 500 audit_failed는 실패', async () => {
    for (const f of fx('batch-failures.json') as Array<{ status: number; body: { code: string } }>) {
      const { c } = client(() => json(f.status, f.body));
      const o = await c.send(AREA, 1, req);
      if (f.status === 503) expect(o, f.body.code).toEqual({ kind: 'unknown', why: 'unavailable' });
      else expect(o, f.body.code).toMatchObject({ kind: 'failed', status: f.status, failure: { code: f.body.code } });
    }
    expect(await client(() => json(502, { code: 'x' })).c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'unavailable' });
    expect(await client(() => new Response('', { status: 401 })).c.send(AREA, 1, req)).toEqual({ kind: 'failed', status: 401, failure: null });
    expect(await client(() => json(200, { nope: 1 })).c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'malformed' });
    expect(await client(() => new Response('<html>', { status: 200 })).c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'malformed' });
  });

  it('[F-422] 연결 실패 → network · 시간 제한 → timeout · 비밀 파일 없음 → 401 실패(설정 오류, 보내지 않음)', async () => {
    expect(await client(() => { throw new TypeError('fetch failed'); }).c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'network' });
    const slow = client((_u, init) => new Promise<Response>((_r, rej) => { init.signal!.addEventListener('abort', () => rej(new Error('aborted'))); }), 30);
    expect(await slow.c.send(AREA, 1, req)).toEqual({ kind: 'unknown', why: 'timeout' });
    const none = new CollabApplyClient({ url: 'http://x', secretFile: path.join(dir, 'none'), timeoutMs: 10, log: () => undefined, fetch: (() => { throw new Error('보내면 안 됨'); }) as unknown as typeof fetch });
    expect(await none.send(AREA, 1, req as BatchRequest)).toEqual({ kind: 'failed', status: 401, failure: null });
  });

  it('[F-422][D-038] collab 주소(COLLAB_RPC_URL)가 있을 때만 포트를 만든다 — 없으면 undefined(기존 영역 적용은 409 collab_apply_pending 유지)', () => {
    expect(collabApplyPortFromEnv({})).toBeUndefined();
    expect(collabApplyPortFromEnv({ COLLAB_RPC_URL: '  ' })).toBeUndefined();
    expect(collabApplyPortFromEnv({ COLLAB_RPC_URL: 'http://collab:4321' })).toBeInstanceOf(CollabApplyClient);
    expect(() => collabApplyPortFromEnv({ COLLAB_RPC_URL: 'http://collab:4321', COLLAB_BATCH_CLIENT_TIMEOUT_MS: '0' })).toThrow('COLLAB_BATCH_CLIENT_TIMEOUT_MS');
  });
});

describe('collab 실패 → api 오류(할 일 1 상태 대응표)', () => {
  const rows: Array<[number, string | null, string, unknown?]> = [
    [400, 'bad_request', 'SERVER_INTERNAL'],
    [401, null, 'SERVER_INTERNAL'],
    [403, 'revoked', 'SESSION_REVOKED'],
    [403, 'forbidden', 'FORBIDDEN_STALE_PERMISSION'],
    [404, 'not_found', 'NOT_FOUND'],
    [409, 'stale', 'CONFLICT_STALE_REVISION'],
    [409, 'confirmed', 'CONFLICT_STATE', { reason: 'confirmed' }],
    [413, 'too_large', 'SERVER_INTERNAL'],
    [422, 'rejected', 'CONFLICT_STATE', { reason: 'collab_rejected', issues: [{ code: 'dangling-fk', path: 'p' }] }],
    [423, 'locked', 'LOCK_HELD'],
    [500, 'audit_failed', 'SERVER_AUDIT_FAILED'],
  ];
  it.each(rows)('[F-422] collab %i %s → %s', (status, code, want, detail) => {
    const e = collabFailureError(status, code ? { code: code as never, ...(code === 'rejected' ? { issues: [{ code: 'dangling-fk', path: 'p' }] } : {}) } : null, '가져오');
    expect(e).toBeInstanceOf(AppError);
    const body = e.getResponse() as { code: string; detail?: unknown };
    expect(body.code).toBe(want);
    if (detail) expect(body.detail).toMatchObject(detail as object);
  });
  it('[TP6G7B-03][F-1176] collab 422 rejected · issues에 type_retired(묶음이 사용 중지한 타입을 다시 씀) → CONFLICT_STATE detail.reason retired(타입 중지 거절과 같은 사유)', () => {
    const issues = [{ code: 'type_retired', path: 'entities.e1.attrs.a1' }];
    const body = collabFailureError(422, { code: 'rejected', issues }, '되돌리').getResponse() as { code: string; detail?: unknown };
    expect(body.code).toBe('CONFLICT_STATE');
    expect(body.detail).toMatchObject({ reason: 'retired', issues });
  });
});
