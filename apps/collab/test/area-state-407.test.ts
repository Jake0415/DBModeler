// T-P6-407 · D-194 — 영역 상태 바뀜 알림 경로(area-state.ts) · DocCtl.applyAreaState · blockReason(off 조회 전용)
import { Document } from '@hocuspocus/server';
import { describe, expect, it, vi } from 'vitest';
import { parseNotice } from '@neodb/model-doc';
import { AREA_STATE_PATH, AreaClosedError, areaStateRoute, parseAreaStateRequest, refreshAreaDocs, runAreaState } from '../src/area-state.js';
import { loadConfig } from '../src/config.js';
import { DocCtl, type Conn } from '../src/doc-ctl.js';
import type { Store } from '../src/store.js';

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

  it('[BH-model-035][F-1837] state 알림의 areaClosed — off · deleted · 되살리면 칸 없음, 이미 조회 전용인 연결에도 바뀔 때 알림', () => {
    const { ctl, conn, sent } = bare();
    const viewer = { readOnly: true, context: { actor: { id: 'v', roles: ['viewer'], systems: [], kind: 'in', status: 'active', until: null } }, sendStateless: (m: unknown) => vSent.push(m) };
    const vSent: unknown[] = [];
    (ctl as unknown as { document: unknown }).document = { getConnections: () => [conn, viewer] };
    const last = (xs: unknown[]) => parseNotice(xs.at(-1) as string) as { t: string; readOnly: boolean; areaClosed?: string };
    expect(ctl.stateNotice(conn as unknown as Conn)).not.toHaveProperty('areaClosed'); // 정리 아님 — 칸 없음
    ctl.applyAreaState({ off: true, deleted: false }, '2026-12-18');
    expect(last(sent)).toMatchObject({ t: 'state', readOnly: true, areaClosed: 'off' });
    expect(last(vSent)).toMatchObject({ t: 'state', readOnly: true, areaClosed: 'off' }); // 조회 전용 그대로인 연결도 이유를 받는다
    ctl.applyAreaState({ off: true, deleted: true }, '2026-12-18'); // 사용 중지 → 삭제(조회 전용은 그대로)
    expect(last(sent)).toMatchObject({ areaClosed: 'deleted' });
    expect(last(vSent)).toMatchObject({ areaClosed: 'deleted' });
    ctl.applyAreaState(null, '2026-12-18'); // 영구 삭제 = deleted
    expect(ctl.stateNotice(conn as unknown as Conn)).toMatchObject({ areaClosed: 'deleted' });
    ctl.applyAreaState({ off: false, deleted: false }, '2026-12-18'); // 되살리기
    expect(last(sent)).toMatchObject({ t: 'state', readOnly: false });
    expect(last(sent)).not.toHaveProperty('areaClosed');
    expect(last(vSent)).not.toHaveProperty('areaClosed');
  });
});

describe('T-P6-407 수정 1 TP6407-01 — 저장 트랜잭션이 영역 정리로 거절(AreaClosedError)', () => {
  const AREA = '00000000-0000-4000-8000-000000000407';
  const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z', COLLAB_RETRY_BASE_MS: '10', COLLAB_RETRY_MAX_MS: '20', COLLAB_SAVE_OP_TIMEOUT_MS: '200', COLLAB_CHECKPOINT_EVERY: '100000', COLLAB_SAVE_FAIL_MS: '600000' });
  const until = async (p: () => boolean, ms = 2000) => { const t = Date.now(); while (!p()) { if (Date.now() - t > ms) throw new Error('시간 초과'); await new Promise((r) => setTimeout(r, 5)); } };

  for (const [kind, s] of [['사용 중지', { off: true, deleted: false }], ['삭제', { off: true, deleted: true }], ['영구 삭제(행 없음)', null]] as const) {
    it(`[P6A-1] ${kind} — ACK · 반영 순번 없이 다시 판정(조회 전용 · state 알림) 뒤 문서를 내린다(거절된 편집이 남은 메모리 문서) · 다시 시도 · 커밋 확인 조회 없음`, async () => {
      const calls = { save: 0, read: 0 };
      const store = {
        async saveBatch() { calls.save++; throw new AreaClosedError(s); },
        async readUpdates() { calls.read++; return []; },
        async insertCheckpoint() { /* 보지 않음 */ },
        async load() { return { cp: null, ups: [] }; },
        async baseSnapshot() { return null; },
        async lastDailyFirst() { return null; },
      } as unknown as Store;
      const doc = new Document(`model:${AREA}:1`);
      const ctl = new DocCtl(doc.name, doc, AREA, 1, 'HR', 'edit', store, cfg);
      ctl.attach();
      const got: string[] = [];
      const closed: number[] = [];
      const conn = {
        readOnly: false,
        context: { actor: { id: 'mod', roles: ['modeler'], systems: ['HR'], kind: 'in', status: 'active', until: null } },
        sendStateless: (p: string) => { const n = parseNotice(p); got.push(n?.t === 'state' ? `state:${String(n.readOnly)}` : String(n?.t)); },
        close: (e: { code: number }) => { closed.push(e.code); },
      };
      vi.spyOn(ctl, 'connections').mockReturnValue([conn as unknown as Conn]); // 문서의 실제 방송(Hocuspocus)에는 넣지 않는다
      try {
        doc.getMap('entities').set('e-race', 1);
        await until(() => ctl.dead);
        expect(calls.save).toBe(1);
        expect(calls.read).toBe(0); // 트랜잭션 안에서 되돌린 거절 — 커밋 여부가 분명하다
        expect(ctl.off).toBe(true);
        expect(ctl.deleted).toBe(s === null || s.deleted);
        expect(conn.readOnly).toBe(true);
        expect(got).toContain('state:true');
        expect(got.filter((t) => t === 'ack' || t === 'seq')).toEqual([]);
        expect(closed).toEqual([4409]);
        expect(ctl.pendingUpdates).toBe(0);
        await new Promise((r) => setTimeout(r, 50));
        expect(calls.save).toBe(1); // 다시 시도하지 않는다
      } finally {
        ctl.dispose();
      }
    });
  }
});
