// T-P6-407 · D-194 — 영역 상태 바뀜 알림 경로(area-state.ts) · DocCtl.applyAreaState · blockReason(off 조회 전용)
import { describe, expect, it } from 'vitest';
import { AREA_STATE_PATH, areaStateRoute, parseAreaStateRequest, refreshAreaDocs, runAreaState } from '../src/area-state.js';
import { DocCtl } from '../src/doc-ctl.js';

const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b1';

/** applyAreaState만 쓰는 가짜 문서 */
function fakeCtl(areaId: string, dead = false) {
  const seen: Array<{ off: boolean; deleted: boolean } | null> = [];
  return { ctl: { areaId, dead, applyAreaState: (s: { off: boolean; deleted: boolean } | null) => { seen.push(s); return true; } } as unknown as DocCtl, seen };
}

describe('T-P6-407 영역 상태 바뀜 알림 경로', () => {
  it('경로 · 본문 형식 — areaId(uuid) 하나만', () => {
    expect(AREA_STATE_PATH).toBe('/internal/v1/area-docs/state');
    expect(areaStateRoute({ ctls: new Map(), store: { readAreaState: async () => null } }).match(AREA_STATE_PATH)).toEqual({});
    expect(areaStateRoute({ ctls: new Map(), store: { readAreaState: async () => null } }).match('/internal/v1/area-docs/holds')).toBeNull();
    expect(parseAreaStateRequest({ areaId: A })).toEqual({ areaId: A });
    for (const bad of [null, [A], 'x', { areaId: 'x' }, { areaId: A, off: true }, {}]) expect(parseAreaStateRequest(bad)).toBeNull();
  });

  it('그 영역의 열린 문서만(대소문자 무시 · 내려간 문서 제외) DB 한 번 읽어 맞춘다 — 없으면 읽지 않고 0', async () => {
    const a1 = fakeCtl(A), a2 = fakeCtl(A.toUpperCase()), b = fakeCtl(B), gone = fakeCtl(A, true);
    let reads = 0;
    const deps = { ctls: new Map([['1', a1.ctl], ['2', a2.ctl], ['3', b.ctl], ['4', gone.ctl]]), store: { readAreaState: async () => { reads++; return { off: true, deleted: false }; } } };
    expect(await refreshAreaDocs(deps, A)).toBe(2);
    expect(reads).toBe(1);
    expect(a1.seen).toEqual([{ off: true, deleted: false }]);
    expect(a2.seen).toEqual([{ off: true, deleted: false }]);
    expect(b.seen).toEqual([]);
    expect(gone.seen).toEqual([]);
    expect(await refreshAreaDocs({ ...deps, ctls: new Map() }, A)).toBe(0);
    expect(reads).toBe(1);
  });

  it('응답 — 형식 틀림 400 · 성공 200 { docs } · DB 못 읽음 503(로그)', async () => {
    const a = fakeCtl(A);
    const logs: string[] = [];
    expect(await runAreaState({ ctls: new Map(), store: { readAreaState: async () => null } }, { areaId: 1 })).toMatchObject({ status: 400 });
    expect(await runAreaState({ ctls: new Map([['1', a.ctl]]), store: { readAreaState: async () => null } }, { areaId: A })).toEqual({ status: 200, body: { docs: 1 } });
    expect(a.seen).toEqual([null]);
    const down = await areaStateRoute({ ctls: new Map([['1', a.ctl]]), store: { readAreaState: async () => { throw new Error('db down'); } }, log: (m) => logs.push(m) })
      .handle({ params: {}, body: { areaId: A }, requestId: null });
    expect(down).toMatchObject({ status: 503, body: { code: 'unavailable' } });
    expect(logs[0]).toContain('db down');
  });
});

describe('T-P6-407 DocCtl.applyAreaState · blockReason', () => {
  /** 상태 판정에 필요한 칸만 가진 DocCtl(생성자 없이) */
  function bare() {
    const sent: unknown[] = [];
    const conn = { readOnly: false, context: { actor: { id: 'mod', roles: ['modeler'], systems: ['HR'], kind: 'in', status: 'active', until: null } }, sendStateless: (m: unknown) => sent.push(m) };
    const ctl = Object.create(DocCtl.prototype) as DocCtl;
    Object.assign(ctl, { dead: false, shuttingDown: false, saveFailed: false, deleted: false, off: false, frozen: null, freezing: null, systemCode: 'HR', state: 'edit', now: () => Date.now() });
    (ctl as unknown as { document: unknown }).document = { getConnections: () => [conn] };
    return { ctl, conn, sent };
  }

  it('off · deleted · 행 없음(영구 삭제)이면 read-only, 되살리면 풀린다 — 바뀐 연결에만 state 알림', () => {
    const { ctl, conn, sent } = bare();
    expect(ctl.applyAreaState({ off: false, deleted: false }, '2026-12-18')).toBe(false); // 그대로 — 알림 없음
    expect(sent).toHaveLength(0);
    expect(ctl.applyAreaState({ off: true, deleted: false }, '2026-12-18')).toBe(true);
    expect(ctl.off).toBe(true);
    expect(ctl.blockReason(conn.context as never, '2026-12-18')).toBe('read-only');
    expect(conn.readOnly).toBe(true);
    expect(sent).toHaveLength(1);
    expect(ctl.applyAreaState({ off: false, deleted: false }, '2026-12-18')).toBe(true);
    expect(conn.readOnly).toBe(false);
    expect(ctl.applyAreaState(null, '2026-12-18')).toBe(true);
    expect(ctl.deleted && ctl.off).toBe(true);
    expect(conn.readOnly).toBe(true);
  });
});
