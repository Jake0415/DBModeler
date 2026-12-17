import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../src/common/db.provider.js';
import { collabMovePortFromEnv } from '../../src/model-cross-area/collab-move.client.js';
import type { EntityMoveRequestToCollab } from '../../src/model-cross-area/move-port.js';

const req: EntityMoveRequestToCollab = {
  kind: 'move', requestKey: 'test', entityId: 'E', from: { areaId: 'A', ver: 1, baseSeq: 0 }, to: { areaId: 'B', ver: 1 },
  actor: { id: 'mod', name: '모델러', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'request' },
  audit: { act: '엔터티 영역 이동', kind: 'work', target: 'E', why: 'A → B', sysCode: 'HR' },
};
const dir = mkdtempSync(join(tmpdir(), 'move-port-'));
const env = { COLLAB_RPC_URL: 'http://localhost', COLLAB_RPC_SECRET_FILE: join(dir, 'secret') };
writeFileSync(env.COLLAB_RPC_SECRET_FILE, 'test-only');
afterEach(() => vi.unstubAllGlobals());
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('[D-161] 이동 RPC 결과 분류', () => {
  const db = {} as Db;
  it('[ERD-06] 주소 미설정은 포트 없음, 비밀 파일 누락은 인증 실패, 잘못된 기한은 설정 오류', async () => {
    expect(collabMovePortFromEnv(db, {})).toBeNull();
    expect(() => collabMovePortFromEnv(db, { ...env, COLLAB_BATCH_CLIENT_TIMEOUT_MS: '0' })).toThrow();
    const port = collabMovePortFromEnv(db, { ...env, COLLAB_RPC_SECRET_FILE: join(dir, 'missing') });
    expect(await port!.move(req)).toEqual({ kind: 'failed', status: 401, failure: null });
  });
  it.each([
    [200, 'invalid', { kind: 'unknown', why: 'malformed' }],
    [200, '{"entityId":"E","in":{},"out":{}}', { kind: 'unknown', why: 'malformed' }],
    [503, '{"code":"unavailable"}', { kind: 'unknown', why: 'unavailable' }],
    [503, '{"code":"audit_failed"}', { kind: 'unknown', why: 'unavailable' }],
    // F-1754 — 대상 실패 뒤 원본을 되돌린 503(reverted true)은 결과 불명이 아니다: 아무것도 남지 않았다 — 새 키로 다시
    [503, '{"code":"unavailable","step":"in","reverted":true}', { kind: 'unknown', why: 'reverted' }],
    [503, '{"code":"unavailable","step":"out","reverted":false}', { kind: 'unknown', why: 'unavailable' }],
    [500, '{"code":"audit_failed"}', { kind: 'failed', status: 500, failure: { code: 'audit_failed' } }],
    [423, '{"code":"locked"}', { kind: 'failed', status: 423, failure: { code: 'locked' } }],
  ] as const)('[ERD-06] collab %s %s 응답 분류', async (status, body, expected) => {
    vi.stubGlobal('fetch', async () => new Response(body, { status }));
    expect(await collabMovePortFromEnv(db, env)!.move(req)).toEqual(expected);
  });
  it('[ERD-06] 응답 본문을 기다리다 기한이 지나면 결과 불명', async () => {
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => new Response(new ReadableStream({
      start(controller) { init.signal!.addEventListener('abort', () => controller.error(new Error('기한 초과'))); },
    })));
    expect(await collabMovePortFromEnv(db, { ...env, COLLAB_BATCH_CLIENT_TIMEOUT_MS: '10' })!.move(req)).toEqual({ kind: 'unknown', why: 'timeout' });
  });
});
