// T-P6-303 — 작업본 실제 포트(CollabAreaDocPort · areaDocPortFromEnv): collab 묶음 · 막기 경로 요청 모양 · 결과 불명 재시도 · 실패 → AreaDocPortError.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBatchRequest } from '@neodb/model-doc';
import { AREA_STATE_PATH as COLLAB_AREA_STATE_PATH } from '../../../collab/src/area-state.js';
import { AREA_STATE_NOTIFY_TIMEOUT_MS, AREA_STATE_PATH, AreaDocPortError, CollabAreaDocPort, areaDocPortFromEnv } from '../../src/area-life/area-doc.port.js';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';
const N = '00000000-0000-4000-8000-0000000000c1';
const secretFile = path.join(mkdtempSync(path.join(tmpdir(), 'area-doc-port-')), 'secret');
writeFileSync(secretFile, 'sekret\nold\n');
const actor = { id: 'adm', name: '관리자', sessRev: 2 };
const audit = { sysCode: 'DST', ip: '10.0.0.1' };
const reply = (areaDoc: object) => ({ seqFrom: 3, seqTo: 3, changeBatchId: '00000000-0000-4000-8000-0000000000cb', createdIds: [], linkedRelIds: [], replayed: false, areaDoc });

type Call = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
function port(answers: Array<{ status: number; body?: unknown } | 'throw'>, tries?: number) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    const a = answers.shift() ?? { status: 503 };
    if (a === 'throw') throw new Error('연결 끊김');
    return { status: a.status, text: async () => (a.body === undefined ? '' : JSON.stringify(a.body)) };
  }) as unknown as typeof fetch;
  return { p: new CollabAreaDocPort({ url: 'http://collab:7000/', secretFile, timeoutMs: 1000, fetch: fetchFn, tries, log: () => undefined }), calls };
}

describe('T-P6-303 CollabAreaDocPort', () => {
  it('retype — area_retype 묶음(가져오기 칸 null · baseSeq 0 · 비밀 첫 줄 · X-Request-Id)을 영역 문서 경로로, 응답 areaDoc 수', async () => {
    const { p, calls } = port([{ status: 200, body: reply({ converted: 2, relinked: 1, dropped: 0 }) }]);
    const r = await p.retype({ requestKey: `area_move:${A}:3`, doc: { areaId: A, ver: 1 }, retype: [{ entityId: 'e', attrId: 'a', type: 'VARCHAR', len: 10, scale: null }], relink: [{ from: B, to: N, toName: '고객' }], actor, audit }, 'rid-1');
    expect(r).toEqual({ converted: 2, relinked: 1 });
    expect(calls[0]!.url).toBe(`http://collab:7000/internal/v1/areas/${A}/versions/1/batches`);
    expect(calls[0]!.headers).toMatchObject({ 'X-NeoDB-Rpc-Secret': 'sekret', 'X-Request-Id': 'rid-1' });
    const parsed = parseBatchRequest(calls[0]!.body);
    expect(parsed).toMatchObject({ kind: 'area_retype', requestKey: `area_move:${A}:3`, baseSeq: 0, actor, origin: { ip: '10.0.0.1', requestId: 'rid-1' }, audit: { kind: 'admin', sysCode: 'DST' } });
  });

  it('cloneDoc — 새 영역 v1 문서 경로 · area_clone, revert — area_revert:<키> · restored', async () => {
    const { p, calls } = port([{ status: 200, body: reply({ converted: 1, relinked: 0, dropped: 2 }) }, { status: 200, body: reply({ converted: 3, relinked: 0, dropped: 0 }) }]);
    expect(await p.cloneDoc({ requestKey: `area_clone:${A}:k`, from: { areaId: A, ver: 2 }, to: { areaId: N, ver: 1 }, retype: [], relink: [], dropRefsTo: [B], actor, audit }, 'r')).toEqual({ converted: 1, relinked: 0, dropped: 2 });
    expect(calls[0]!.url).toContain(`/areas/${N}/versions/1/batches`);
    expect(parseBatchRequest(calls[0]!.body)?.kind).toBe('area_clone');
    expect(await p.revert({ of: `area_clone:${A}:k`, doc: { areaId: N, ver: 1 }, actor, audit }, 'r')).toEqual({ restored: 3 });
    expect(parseBatchRequest(calls[1]!.body)).toMatchObject({ kind: 'area_revert', requestKey: `area_revert:area_clone:${A}:k`, payload: { of: `area_clone:${A}:k` } });
  });

  it('결과 불명(전송 실패 · 503 · 형식 틀림)은 같은 키로 다시 보내고 성공하면 그 결과', async () => {
    const { p, calls } = port(['throw', { status: 200, body: reply({ converted: 1, relinked: 0, dropped: 0 }) }], 3);
    expect((await p.retype({ requestKey: `area_move:${A}:3`, doc: { areaId: A, ver: 1 }, retype: [], relink: [], actor, audit }, 'r')).converted).toBe(1);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.body).toEqual(calls[1]!.body);
  });

  it('확정 실패(422 · 403)는 다시 보내지 않고 AreaDocPortError, 끝까지 불명이어도 AreaDocPortError', async () => {
    const a = port([{ status: 422, body: { code: 'rejected', issues: [{ code: 'not_empty', path: 'doc' }], message: '비어 있지 않음' } }], 3);
    const e = await a.p.cloneDoc({ requestKey: `area_clone:${A}:k`, from: { areaId: A, ver: 1 }, to: { areaId: N, ver: 1 }, retype: [], relink: [], dropRefsTo: [], actor, audit }, 'r').catch((x) => x);
    expect(e).toBeInstanceOf(AreaDocPortError);
    expect([e.reason, e.status, a.calls.length]).toEqual(['area_doc_failed', 422, 1]);
    expect(e.message).toContain('rejected');
    const b = port([{ status: 503 }, { status: 200, body: { nope: 1 } }], 2);
    await expect(b.p.retype({ requestKey: `area_move:${A}:3`, doc: { areaId: A, ver: 1 }, retype: [], relink: [], actor, audit }, 'r')).rejects.toBeInstanceOf(AreaDocPortError);
    expect(b.calls).toHaveLength(2);
  });

  it('[TP6303-02][TP6303-07] 실패 종류 — 확정 거절 rejected · 결과 불명 unknown(전송 · 503 · 5xx · 형식 틀린 200) · 실행자 재검사 revoked · forbidden(403), code = collab 코드', async () => {
    const mv = { requestKey: `area_move:${A}:3`, doc: { areaId: A, ver: 1 }, retype: [], relink: [], actor, audit };
    const kindOf = async (answers: Parameters<typeof port>[0]) => {
      const e = await port(answers, 2).p.retype(mv, 'r').catch((x) => x);
      return [e.kind, e.code];
    };
    expect(await kindOf([{ status: 422, body: { code: 'rejected' } }])).toEqual(['rejected', 'rejected']);
    expect(await kindOf([{ status: 409, body: { code: 'stale', message: 'changed_after — x' } }])).toEqual(['rejected', 'stale']);
    expect(await kindOf([{ status: 500, body: { code: 'audit_failed' } }])).toEqual(['rejected', 'audit_failed']);
    expect(await kindOf(['throw', 'throw'])).toEqual(['unknown', null]);
    expect(await kindOf([{ status: 503 }, { status: 200, body: { nope: 1 } }])).toEqual(['unknown', null]);
    expect(await kindOf([{ status: 502 }, { status: 504 }])).toEqual(['unknown', null]);
    expect(await kindOf([{ status: 403, body: { code: 'revoked' } }])).toEqual(['revoked', 'revoked']);
    expect(await kindOf([{ status: 403, body: { code: 'forbidden' } }])).toEqual(['forbidden', 'forbidden']);
    // 막기 경로도 같은 분류(응답 유실 = unknown)
    const h = port(['throw']);
    expect(await h.p.hold(`area_move:${A}:3`, [], true, 'r').catch((x) => x.kind)).toBe('unknown');
    const h2 = port([{ status: 400 }]);
    expect(await h2.p.hold(`area_move:${A}:3`, [], true, 'r').catch((x) => x.kind)).toBe('rejected');
  });

  it('hold — 막기 경로 · 본문 { key, on, docs }, 200 아니면 AreaDocPortError · 비밀 파일 없으면 보내지 않음', async () => {
    const { p, calls } = port([{ status: 200, body: { held: 1 } }, { status: 400 }]);
    await p.hold(`area_move:${A}:3`, [{ areaId: A, ver: 1 }], true, 'r');
    expect(calls[0]).toMatchObject({ url: 'http://collab:7000/internal/v1/area-docs/holds', body: { key: `area_move:${A}:3`, on: true, docs: [{ areaId: A, ver: 1 }] } });
    await expect(p.hold(`area_move:${A}:3`, [], false, 'r')).rejects.toBeInstanceOf(AreaDocPortError);
    const none = new CollabAreaDocPort({ url: 'http://x', secretFile: path.join(tmpdir(), 'no-such-secret-303'), timeoutMs: 10, fetch: (() => { throw new Error('부르면 안 됨'); }) as never, log: () => undefined });
    await expect(none.hold('area_move:x', [], true, 'r')).rejects.toMatchObject({ status: 401 });
  });

  it('areaDocPortFromEnv — COLLAB_RPC_URL 없으면 null(503 area_doc_pending 경로), 있으면 실제 포트 · 기한 값 검사', () => {
    expect(areaDocPortFromEnv({})).toBeNull();
    expect(areaDocPortFromEnv({ COLLAB_RPC_URL: ' ' })).toBeNull();
    expect(areaDocPortFromEnv({ COLLAB_RPC_URL: 'http://collab:7000' })).toBeInstanceOf(CollabAreaDocPort);
    expect(() => areaDocPortFromEnv({ COLLAB_RPC_URL: 'http://c', COLLAB_BATCH_CLIENT_TIMEOUT_MS: '0' })).toThrow(/COLLAB_BATCH_CLIENT_TIMEOUT_MS/);
  });
});

describe('T-P6-407 · D-194 ② CollabAreaDocPort.areaChanged — 영역 상태 바뀜 알림', () => {
  it('경로 = collab AREA_STATE_PATH(같음) · 본문 { areaId } · 비밀 · X-Request-Id, 200 { docs }이면 끝', async () => {
    const { p, calls } = port([{ status: 200, body: { docs: 1 } }]);
    await p.areaChanged(A, 'rid-s');
    expect(AREA_STATE_PATH).toBe(COLLAB_AREA_STATE_PATH);
    expect(calls[0]!.url).toBe(`http://collab:7000${AREA_STATE_PATH}`);
    expect(calls[0]!.url).toBe('http://collab:7000/internal/v1/area-docs/state');
    expect(calls[0]!.body).toEqual({ areaId: A });
    expect(calls[0]!.headers).toMatchObject({ 'X-NeoDB-Rpc-Secret': 'sekret', 'X-Request-Id': 'rid-s' });
  });
  it('200 아님 · 형식 틀림 · 전송 실패는 AreaDocPortError(부르는 쪽이 로그만) — 다시 보내지 않는다', async () => {
    for (const a of [{ status: 503 }, { status: 404, body: { code: 'not_found' } }, { status: 200, body: { docs: -1 } }, { status: 200, body: null }, 'throw' as const]) {
      const { p, calls } = port([a]);
      await expect(p.areaChanged(A, 'r')).rejects.toBeInstanceOf(AreaDocPortError);
      expect(calls).toHaveLength(1);
    }
  });
  it('알림 기한은 묶음 기한보다 짧다(AREA_STATE_NOTIFY_TIMEOUT_MS) — 응답이 없으면 그 안에 실패', async () => {
    const fetchFn = ((_u: string, init: { signal: AbortSignal }) => new Promise((_r, rej) => { init.signal.addEventListener('abort', () => rej(new Error('abort'))); })) as unknown as typeof fetch;
    const slow = new CollabAreaDocPort({ url: 'http://collab:7000', secretFile, timeoutMs: 60_000, fetch: fetchFn, log: () => undefined });
    const t0 = Date.now();
    await expect(slow.areaChanged(A, 'r')).rejects.toBeInstanceOf(AreaDocPortError);
    expect(Date.now() - t0).toBeLessThan(AREA_STATE_NOTIFY_TIMEOUT_MS + 1_000);
  });
});
