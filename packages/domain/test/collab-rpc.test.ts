import { describe, expect, it } from 'vitest';
import {
  COLLAB_RPC_BODY_MAX_BYTES, COLLAB_RPC_HTTP, COLLAB_RPC_PATHS, COLLAB_RPC_PORT_DEFAULT, COLLAB_RPC_PREFIX, COLLAB_RPC_REQUEST_ID_HEADER,
  COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, COLLAB_RPC_SECRET_HEADER, COLLAB_RPC_TIMEOUT_MS, COLLAB_RPC_URL_DEFAULT,
  MODEL_UNFREEZE_REFUSALS, collabRpcErrorOf, httpStatusOf, parseModelFreezeReply, parseModelFreezeRequest, parseModelUnfreezeReply,
  parseModelUnfreezeRequest,
} from '@neodb/domain';

// T-P2-602a — collab 내부 RPC 전송 계약(infra 03 98줄 api → collab 4321 · 211줄 비밀 파일 · ops 04 40줄 X-Request-Id)
const HEX = 'cd'.repeat(32);
const AREA = '0b0e8f0e-1c1a-4a35-9a39-3c4f6b0a1d2e';

describe('[ARCH-13.1] collab 내부 RPC 상수', () => {
  it('[ARCH-13.1] 포트 4321 · 경로 접두사 공용(/internal/v1 — 403b 묶음 적용도 같은 서버) · 비밀 파일 /run/secrets/collab_rpc', () => {
    expect(COLLAB_RPC_PORT_DEFAULT).toBe(4321);
    expect(COLLAB_RPC_URL_DEFAULT).toBe('http://collab:4321');
    expect(COLLAB_RPC_PREFIX).toBe('/internal/v1');
    expect(COLLAB_RPC_PATHS).toEqual({ freeze: '/internal/v1/freeze', unfreeze: '/internal/v1/unfreeze' });
    for (const p of Object.values(COLLAB_RPC_PATHS)) expect(p.startsWith(`${COLLAB_RPC_PREFIX}/`)).toBe(true);
    expect(COLLAB_RPC_SECRET_FILE_ENV).toBe('COLLAB_RPC_SECRET_FILE');
    expect(COLLAB_RPC_SECRET_FILE_DEFAULT).toBe('/run/secrets/collab_rpc');
    expect(COLLAB_RPC_SECRET_HEADER).toMatch(/^X-[A-Za-z-]+$/);
    expect(COLLAB_RPC_REQUEST_ID_HEADER).toBe('X-Request-Id');
    expect(COLLAB_RPC_TIMEOUT_MS).toEqual({ freeze: 10_000, unfreeze: 5_000 });
    expect(COLLAB_RPC_BODY_MAX_BYTES).toBeGreaterThanOrEqual(1024);
  });

  it('[ARCH-13.1] HTTP 상태 대응 — 비밀 틀림 401 · 형식 오류 400 · 거부는 200 { ok:false, reason }', () => {
    expect(COLLAB_RPC_HTTP).toMatchObject({ ok: 200, badRequest: 400, unauthorized: 401 });
  });

  it('[ARCH-13.1] API 오류 대응 — 시간 초과 · 연결 실패 · 401 · 5xx = 503 SERVER_UNAVAILABLE, 거부 사유는 409 · 404', () => {
    expect(collabRpcErrorOf({ kind: 'timeout' })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'network' })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'http', status: 401 })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'http', status: 400 })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'http', status: 502 })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'malformed' })).toBe('SERVER_UNAVAILABLE');
    expect(collabRpcErrorOf({ kind: 'refused', reason: 'frozen_other_key' })).toBe('CONFLICT_FROZEN');
    expect(collabRpcErrorOf({ kind: 'refused', reason: 'not_edit' })).toBe('CONFLICT_STATE');
    expect(collabRpcErrorOf({ kind: 'refused', reason: 'not_found' })).toBe('NOT_FOUND');
    expect(collabRpcErrorOf({ kind: 'refused', reason: 'key_mismatch' })).toBe('CONFLICT_FROZEN');
    expect(collabRpcErrorOf({ kind: 'refused', reason: 'not_frozen' })).toBe('CONFLICT_STATE');
    expect(httpStatusOf(collabRpcErrorOf({ kind: 'timeout' }))).toBe(503);
  });
});

describe('[ARCH-13.1] collab 내부 RPC 형 검사(encode/decode)', () => {
  it('[ARCH-13.1] freeze 요청 — 영역 uuid · 버전 양의 정수 · 키 · 실행자, 그 밖은 null', () => {
    const ok = { areaId: AREA, ver: 2, key: 'idem-1', by: 'tmod' };
    expect(parseModelFreezeRequest(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
    expect(parseModelFreezeRequest({ ...ok, extra: 1 })).toEqual(ok);
    for (const bad of [null, 'x', [], { ...ok, ver: 0 }, { ...ok, ver: 1.5 }, { ...ok, areaId: 'nope' }, { ...ok, key: '' }, { ...ok, key: 'k'.repeat(201) }, { ...ok, by: '' }])
      expect(parseModelFreezeRequest(bad)).toBeNull();
  });

  it('[ARCH-13.1] unfreeze 요청 — reason은 MODEL_UNFREEZE_REASONS만', () => {
    const ok = { areaId: AREA, ver: 3, key: 'idem-2', reason: 'check_failed' };
    expect(parseModelUnfreezeRequest(ok)).toEqual(ok);
    expect(parseModelUnfreezeRequest({ ...ok, reason: 'whatever' })).toBeNull();
    expect(parseModelUnfreezeRequest({ ...ok, ver: -1 })).toBeNull();
  });

  it('[ARCH-13.1] freeze 응답 — ok true(seq · at · hash 64자) · ok false(reason 목록) · 그 밖은 null', () => {
    const ok = { ok: true, seq: 41, at: '2026-12-08T01:00:00.000Z', hash: HEX };
    expect(parseModelFreezeReply(ok)).toEqual(ok);
    expect(parseModelFreezeReply({ ok: false, reason: 'frozen_other_key' })).toEqual({ ok: false, reason: 'frozen_other_key' });
    for (const bad of [null, {}, { ...ok, hash: 'x' }, { ...ok, seq: -1 }, { ...ok, at: '2026-02-30T00:00:00Z' }, { ok: false, reason: 'nope' }, { ok: 'yes' }])
      expect(parseModelFreezeReply(bad)).toBeNull();
  });

  it('[ARCH-13.1] unfreeze 응답 — ok true(seq · at) · 거부 사유(not_frozen · key_mismatch · not_found)', () => {
    expect(MODEL_UNFREEZE_REFUSALS).toEqual(['not_frozen', 'key_mismatch', 'not_found']);
    const ok = { ok: true, seq: 41, at: '2026-12-08T01:00:00Z' };
    expect(parseModelUnfreezeReply(ok)).toEqual(ok);
    expect(parseModelUnfreezeReply({ ok: false, reason: 'key_mismatch' })).toEqual({ ok: false, reason: 'key_mismatch' });
    expect(parseModelUnfreezeReply({ ok: false, reason: 'frozen_other_key' })).toBeNull();
    expect(parseModelUnfreezeReply({ ok: true, seq: 'x', at: '2026-12-08T01:00:00Z' })).toBeNull();
  });
});

describe('[F-484] collab 내부 RPC 경곗값', () => {
  const AREA2 = '0b0e4c6e-8a0d-4c55-9a43-6a4d0ce3b2f1';
  it('[F-484] 멱등 키 129 ~ 200자 거부(0009 freeze_key 상한 128) · 128자는 받는다', () => {
    const ok = { areaId: AREA2, ver: 2, key: 'k'.repeat(128), by: 'tmod' };
    expect(parseModelFreezeRequest(ok)).toEqual(ok);
    for (const n of [129, 200]) {
      expect(parseModelFreezeRequest({ ...ok, key: 'k'.repeat(n) })).toBeNull();
      expect(parseModelUnfreezeRequest({ areaId: AREA2, ver: 2, key: 'k'.repeat(n), reason: 'cancelled' })).toBeNull();
    }
    expect(parseModelFreezeRequest({ ...ok, key: '한글' })).toBeNull();
  });
  it('[F-484] 버전은 int4 범위(1 ~ 2147483647)만', () => {
    const ok = { areaId: AREA2, ver: 2147483647, key: 'k', by: 'tmod' };
    expect(parseModelFreezeRequest(ok)).toEqual(ok);
    expect(parseModelFreezeRequest({ ...ok, ver: 2147483648 })).toBeNull();
    expect(parseModelUnfreezeRequest({ areaId: AREA2, ver: 2147483648, key: 'k', reason: 'cancelled' })).toBeNull();
  });
  it('[F-484] 응답 순번은 안전 정수만(Number.MAX_SAFE_INTEGER 넘으면 null)', () => {
    const at = '2026-12-08T01:00:00Z';
    expect(parseModelFreezeReply({ ok: true, seq: Number.MAX_SAFE_INTEGER, at, hash: 'b'.repeat(64) })).not.toBeNull();
    expect(parseModelFreezeReply({ ok: true, seq: Number.MAX_SAFE_INTEGER + 1, at, hash: 'b'.repeat(64) })).toBeNull();
    expect(parseModelUnfreezeReply({ ok: true, seq: 2 ** 60, at })).toBeNull();
  });
});
