// T-P5-103 수정 2 단위 — 재리뷰 1 TP5103-01(미완료 원본 복구 저장 · 이어서 처리 · 같은 키 재요청 복구 · 복구 전 막기 유지) ·
// TP5103-06(판 고정 중 복구 → 고정 무효화). 통합 확인은 integration/p5-103.move.test.ts ‘수정 2’.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  addAttr, addEntity, addRelation, createDoc, docName, moveOutEntity, moveRequestKey, parseMoveRequest, type BatchRequest,
} from '@neodb/model-doc';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { MoveHolds } from '../src/move-hold.js';
import { moveFingerprint, moveKeyFor, runMove } from '../src/batch/move-run.js';
import { MoveRecovery, freezeVoidSql, movedOutOf, pendingMovesSql, type PendingMove } from '../src/batch/move-recover.js';

const SRC = '00000000-0000-4000-8000-0000000000a1';
const TGT = '00000000-0000-4000-8000-0000000000a2';
const OUT = '33333333-3333-4333-8333-333333333333';
const RV = '66666666-6666-4666-8666-666666666666';

function srcDoc(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: SRC, ver: 1 });
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
  addAttr(d, 'e-cust', { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true });
  addEntity(d, { id: 'e-ord', name: '주문', phys: 'TB_ORD' });
  addAttr(d, 'e-ord', { id: 'o-cust', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10 });
  addRelation(d, { id: 'r-co', from: 'e-cust', to: 'e-ord', kind: 'nonid', fk: [{ child: 'o-cust', parent: 'a-no' }] });
  return d;
}
const movedDoc = (): Y.Doc => { const d = srcDoc(); moveOutEntity(d, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' }); return d; };

const body = {
  kind: 'move', requestKey: 'api-key-1', from: { areaId: SRC, ver: 1, baseSeq: 7 }, to: { areaId: TGT, ver: 1 }, entityId: 'e-cust',
  actor: { id: 'mod', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'r1' }, audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: 'w', sysCode: 'HR' },
};
const KEY = moveKeyFor('api-key-1');
const FP = moveFingerprint(parseMoveRequest(body)!);
const pend = (o: Partial<PendingMove> = {}): PendingMove => ({ moveKey: KEY, areaId: SRC, ver: 1, outBatchId: OUT, by: 'mod', fp: FP, at: new Date(0), ...o });
const ok = (id: string, created: string[] = []) => ({ status: 200, body: { seqFrom: 2, seqTo: 2, changeBatchId: id, createdIds: created, linkedRelIds: [], replayed: false } });
const u503 = () => ({ status: 503, body: { code: 'unavailable' } });
const toQ = (s: SQL) => { const q = new PgDialect().sqlToQuery(s); return { text: q.sql.replace(/\s+/g, ' '), params: q.params }; };

type Call = { area: string; kind: string; key: string; payload: Record<string, unknown>; actor: unknown; audit: unknown };
function fakeRun(answers: Record<string, Array<{ status: number; body: unknown }>>) {
  const calls: Call[] = [];
  const run = (async (_d: unknown, area: string, _v: number, b: unknown) => {
    const r = b as BatchRequest<Record<string, unknown>>;
    calls.push({ area, kind: r.kind, key: r.requestKey, payload: r.payload, actor: r.actor, audit: r.audit });
    const a = answers[r.kind]?.shift();
    if (!a) throw new Error(`대답 없음 ${r.kind}`);
    return a;
  }) as unknown as Parameters<typeof runMove>[3];
  return { calls, run };
}

describe('[ERD-06] 수정 2 TP5103-01 — 복구가 끝나기 전에는 이동 막기를 풀지 않는다', () => {
  it('[ERD-06] TP5103-01 MoveHolds.keep — 붙든 막기는 기한이 지나도 풀리지 않고(막힘 · 접속 알림 그대로) release로만 풀린다', () => {
    let t = 0;
    const h = new MoveHolds(100, () => t);
    h.hold('k', [{ name: 'model:a:1', entity: 'e', keys: ['e'] }]);
    expect(h.keep('k')).toBe(true);
    expect(h.keep('none')).toBe(false);
    t = 10_000;
    expect(h.expire()).toEqual([]);
    expect(h.blocked('model:a:1', ['e'])).toBe('k');
    expect(h.activeOn('model:a:1')).toHaveLength(1);
    expect(h.has('k')).toBe(true);
    expect(h.release('k')).toEqual([{ name: 'model:a:1', entity: 'e', on: false, moveKey: 'k' }]);
    expect(h.blocked('model:a:1', ['e'])).toBeNull();
  });

  it('[ERD-06] TP5103-01 movedOutOf — 빼기 묶음(grp)으로 뺀 엔터티 · 속성 · 관계 키(막기 대상), 그 묶음으로 뺀 것이 없으면 null', () => {
    expect(movedOutOf(movedDoc(), OUT)).toEqual({ entity: 'e-cust', name: '고객', keys: ['e-cust', 'a-no', 'r-co'] });
    expect(movedOutOf(movedDoc(), RV)).toBeNull();
    expect(movedOutOf(srcDoc(), OUT)).toBeNull();
  });

  it('[ERD-06] TP5103-01 미완료 복구 조회 — 빼기 묶음 행(이동 키 · 원본 영역 · 판 · 묶음 id)이 근거, 넣기 · 되돌리기 행이 없고 버전이 편집 중일 때만', () => {
    const q = toQ(pendingMovesSql({ moveKey: KEY }));
    expect(q.text).toMatch(/request_key like 'move:%:out'/);
    expect(q.text).toMatch(/not exists/);
    expect(q.text).toMatch(/'in'/);
    expect(q.text).toMatch(/'revert'/);
    expect(q.text).toMatch(/v\.state = 'edit'/);
    expect(q.params).toEqual([moveRequestKey('move_out', KEY)]);
    const a = toQ(pendingMovesSql({ areaId: SRC, ver: 1, olderThanMs: 5000 }));
    expect(a.params).toEqual([SRC, 1, 5000]);
  });
});

describe('[ERD-06] 수정 2 TP5103-01 — runMove: 복구 실패 저장 · 같은 키 재요청은 권한 검사 전에 복구', () => {
  const recFake = (o: { pending?: PendingMove | null; verdict?: 'revoked' | 'forbidden' | null; outcome?: 'recovered' | 'failed' | 'resolved' } = {}) => {
    const log: string[] = [];
    let active = 0;
    return {
      log,
      get active() { return active; },
      port: {
        begin: (k: string) => { log.push(`begin ${k}`); active++; return () => { active--; log.push(`end ${k}`); }; },
        pending: async (k: string) => { log.push(`pending ${k}`); return o.pending ?? null; },
        judge: async (area: string) => { log.push(`judge ${area}`); return o.verdict ?? null; },
        recover: async (p: PendingMove) => { log.push(`recover ${p.outBatchId}`); return o.outcome ?? 'recovered'; },
        keep: (k: string) => { log.push(`keep ${k}`); },
        rememberFailure: async () => undefined,
      },
    };
  };
  const depsOf = (rec: ReturnType<typeof recFake>) => ({ log: () => undefined, moveRecovery: rec.port }) as unknown as Parameters<typeof runMove>[0];

  it('[ERD-06] TP5103-01 복구가 3번 모두 503이면 막기를 붙들고(keep — 미완료 복구로 남김) reverted false로 답한다', async () => {
    const rec = recFake();
    const f = fakeRun({ move_out: [ok(OUT)], move_in: [{ status: 403, body: { code: 'revoked' } }], move_revert: [u503(), u503(), u503()] });
    expect(await runMove(depsOf(rec), body, null, f.run)).toEqual({ status: 403, body: { code: 'revoked', step: 'in', reverted: false } });
    expect(rec.log).toEqual([`begin ${KEY}`, `pending ${KEY}`, `keep ${KEY}`, `end ${KEY}`]);
    expect(rec.active).toBe(0);
  });

  it('[ERD-06] TP5103-01 같은 키 재요청 — 미완료 복구가 있고 실행자 권한이 회수됐으면 단계(빼기 재응답 403)를 부르기 전에 시스템 복구 → 원래 실패(403 · step in · reverted)', async () => {
    const rec = recFake({ pending: pend(), verdict: 'revoked' });
    const f = fakeRun({});
    const r = await runMove(depsOf(rec), body, null, f.run);
    expect(r.status).toBe(403);
    expect(r.body).toMatchObject({ code: 'revoked', step: 'in', reverted: true });
    expect(f.calls).toHaveLength(0);
    expect(rec.log).toEqual([`begin ${KEY}`, `pending ${KEY}`, `judge ${SRC}`, `recover ${OUT}`, `end ${KEY}`]);
    // 복구가 또 실패하면 reverted false(막기는 recover가 붙든다)
    const rec2 = recFake({ pending: pend(), verdict: 'forbidden', outcome: 'failed' });
    const r2 = await runMove(depsOf(rec2), body, null, fakeRun({}).run);
    expect(r2.status).toBe(403);
    expect(r2.body).toMatchObject({ code: 'forbidden', step: 'in', reverted: false });
  });

  it('[ERD-06] TP5103-01 권한이 유효한 같은 키 재요청은 넣기 없이 원본을 복구하고 원래 실패를 반환한다', async () => {
    const failure = { status: 423, body: { code: 'locked', message: '대상 고정 중' } };
    const rec = recFake({ pending: { ...pend(), failure }, verdict: null });
    const f = fakeRun({});
    expect(await runMove(depsOf(rec), body, null, f.run)).toEqual({ status: 423, body: { ...failure.body, step: 'in', reverted: true } });
    expect(f.calls).toHaveLength(0);
    expect(rec.log).toContain(`recover ${OUT}`);
  });

  it('[ERD-06] TP5103-01 본문 지문 · 실행자 · 원본이 다르면 복구하지 않는다(409는 빼기 재응답이)', async () => {
    for (const p of [pend({ fp: 'x'.repeat(64) }), pend({ by: 'other' }), pend({ areaId: TGT })]) {
      const r2 = recFake({ pending: p, verdict: 'revoked' });
      const g = fakeRun({ move_out: [{ status: 409, body: { code: 'stale', message: 'request_key_reused' } }] });
      expect((await runMove(depsOf(r2), body, null, g.run)).status).toBe(409);
      expect(r2.log.some((l) => l.startsWith('judge') || l.startsWith('recover'))).toBe(false);
    }
  });

  it('[ERD-06][TP5103-01] 복구 중과 완료 뒤 같은 키는 단계를 다시 실행하지 않고 처음 423을 재응답한다', async () => {
    const failure = { status: 423, body: { code: 'locked', message: '대상 고정 중' } };
    const expected = { status: 423, body: { ...failure.body, step: 'in', reverted: true } };
    const gate = Promise.withResolvers<void>(), started = Promise.withResolvers<void>();
    const rec = recFake();
    const queue = new MoveRecovery(depsOf(rec));
    const port = {
      ...rec.port, begin: queue.begin.bind(queue),
      pending: async () => ({ ...pend(), failure, revertBatchId: restores ? RV : null }),
      recover: async () => { started.resolve(); await gate.promise; restores++; return 'recovered' as const; },
    };
    let restores = 0;
    const f = fakeRun({});
    const retry = () => runMove({ ...depsOf(rec), moveRecovery: port }, body, null, f.run);
    const first = retry();
    await started.promise;
    const concurrent = retry();
    gate.resolve();
    expect(await Promise.all([first, concurrent])).toEqual([expected, expected]);
    expect(await retry()).toEqual(expected);
    expect(restores).toBe(1);
    expect(f.calls).toHaveLength(0);
  });

  it('[ERD-06] TP5103-01 미완료 복구 조회가 실패하면 503(단계를 부르지 않음 — 복구를 건너뛰고 403으로 끝내지 않는다)', async () => {
    const rec = recFake();
    rec.port.pending = async () => { throw new Error('db down'); };
    const f = fakeRun({});
    const r = await runMove(depsOf(rec), body, null, f.run);
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ code: 'unavailable', step: 'out', reverted: false });
    expect(f.calls).toHaveLength(0);
  });
});

describe('[ERD-06] 수정 2 TP5103-01 — MoveRecovery: 저장된 미완료 복구를 collab이 스스로 이어서 처리', () => {
  const setup = (answers: Record<string, Array<{ status: number; body: unknown }>>, o: { pending?: PendingMove[]; doc?: Y.Doc | null; now?: number; committed?: 'recovered' | 'resolved' | 'failed' } = {}) => {
    const holds = new MoveHolds(100, () => o.now ?? 0);
    const f = fakeRun(answers);
    const queries: unknown[] = [];
    const logs: string[] = [];
    const rows = o.pending ?? [pend()];
    const rec = new MoveRecovery({ moveHolds: holds, ctls: new Map(), log: (m: string) => logs.push(m), cfg: { moveRecoverAgeMs: 1000 } } as unknown as ConstructorParameters<typeof MoveRecovery>[0], {
      run: f.run,
      query: async (q) => { queries.push(q); return q.moveKey ? rows.filter((r) => r.moveKey === q.moveKey) : rows; },
      readDoc: async () => (o.doc === undefined ? { doc: movedDoc(), systemCode: 'HR' } : o.doc ? { doc: o.doc, systemCode: 'HR' } : null),
      committed: async () => o.committed ?? 'recovered',
      now: () => o.now ?? 0,
    });
    return { holds, f, rec, queries, logs };
  };

  it('[ERD-06] TP5103-01 recover — 원본 막기를 기한 없이 건 뒤 시스템 복구(move_revert · 원래 실행자 · 원래 묶음)를 503이면 다시, 커밋되면 막기를 푼다', async () => {
    const s = setup({ move_revert: [u503(), ok(RV)] });
    const out = await s.rec.recover(pend());
    expect(out).toBe('recovered');
    expect(s.f.calls.map((c) => [c.area, c.kind, c.key])).toEqual([[SRC, 'move_revert', moveRequestKey('move_revert', KEY)], [SRC, 'move_revert', moveRequestKey('move_revert', KEY)]]);
    expect(s.f.calls[0]!.payload).toEqual({ moveKey: KEY, entityId: 'e-cust', outBatchId: OUT });
    expect(s.f.calls[0]!.actor).toMatchObject({ id: 'mod' });
    expect(s.f.calls[0]!.audit).toMatchObject({ sysCode: 'HR', after: { side: 'source', step: 'revert', recovery: true } });
    expect(s.holds.has(KEY)).toBe(false);
  });

  it('[ERD-06] TP5103-01 recover — 복구가 3번 모두 503이면 failed · 막기는 기한이 지나도 그대로(다음 주기 · 문서 열기 · 재요청이 이어서)', async () => {
    const s = setup({ move_revert: [u503(), u503(), u503()] });
    expect(await s.rec.recover(pend())).toBe('failed');
    expect(s.holds.has(KEY)).toBe(true);
    expect(s.holds.blocked(docName(SRC, 1), ['a-no'])).toBe(KEY);
    expect(s.holds.expire()).toEqual([]);
  });

  it('[ERD-06] TP5103-01 recover — stale이면 이미 커밋된 넣기를 확인하고 막기를 푼다', async () => {
    const s = setup({ move_revert: [{ status: 409, body: { code: 'stale', message: 'moved_in' } }] }, { committed: 'resolved' });
    expect(await s.rec.recover(pend())).toBe('resolved');
    expect(s.holds.has(KEY)).toBe(false);
  });

  it('[ERD-06] TP5103-09 원본에 빼기 표시가 없어도 되돌리기 커밋이 없으면 복구 실패로 남기고 막기를 유지한다', async () => {
    const g = setup({}, { doc: srcDoc(), committed: 'failed' });
    g.holds.hold(KEY, [{ name: docName(SRC, 1), entity: 'e-cust', keys: ['e-cust'] }]);
    expect(await g.rec.recover(pend())).toBe('failed');
    expect(g.holds.has(KEY)).toBe(true);
    expect(g.f.calls).toHaveLength(0);
  });

  it('[ERD-06] TP5103-01 recover — 같은 이동 키의 복구는 하나만 돈다(겹친 요청은 같은 결과)', async () => {
    const s = setup({ move_revert: [ok(RV)] });
    const [a, b] = await Promise.all([s.rec.recover(pend()), s.rec.recover(pend())]);
    expect([a, b]).toEqual(['recovered', 'recovered']);
    expect(s.f.calls).toHaveLength(1);
  });

  it('[ERD-06] TP5103-01 같은 키의 동시 요청은 진행 중인 넣기가 끝나야 미완료 여부를 판정할 수 있다', async () => {
    const { rec } = setup({});
    const first = await rec.begin(KEY);
    let entered = false;
    const second = rec.begin(KEY).then((end) => { entered = true; return end; });
    await Promise.resolve();
    expect(entered).toBe(false);
    first();
    const end = await second;
    expect(rec.active(KEY)).toBe(true);
    end();
    expect(rec.active(KEY)).toBe(false);
  });

  it('[ERD-06] TP5103-01 sweep — 기한(moveRecoverAgeMs)이 지난 미완료 복구를 처리, 진행 중인 이동(begin)은 건너뛴다', async () => {
    const K2 = moveKeyFor('api-key-2');
    const s = setup({ move_revert: [ok(RV)] }, { pending: [pend(), pend({ moveKey: K2 })] });
    const end = await s.rec.begin(KEY);
    const r = await s.rec.sweep();
    end();
    expect(r).toEqual({ found: 2, recovered: 1, failed: 0 });
    expect(s.queries[0]).toEqual({ olderThanMs: 1000 });
    expect(s.f.calls.map((c) => c.payload.moveKey)).toEqual([K2]);
    expect(s.rec.active(KEY)).toBe(false);
  });

  it('[ERD-06] TP5103-01 오류 경로 — 원본 문서를 못 읽으면 failed(있던 막기는 붙듦) · 영역이 없으면 failed · 조회 실패는 0건(주기 · 문서 열기) · start는 바로 한 번 돌고 stop으로 멈춘다', async () => {
    const s = setup({});
    s.holds.hold(KEY, [{ name: docName(SRC, 1), entity: 'e-cust', keys: ['e-cust'] }]);
    const bad = new MoveRecovery({ moveHolds: s.holds, ctls: new Map(), log: () => undefined, cfg: { moveRecoverAgeMs: 1000 } } as unknown as ConstructorParameters<typeof MoveRecovery>[0], {
      run: s.f.run, query: async () => { throw new Error('db down'); }, readDoc: async () => { throw new Error('load'); },
    });
    expect(await bad.recover(pend())).toBe('failed');
    expect(s.holds.expire()).toEqual([]); // 붙듦
    expect(await bad.sweep()).toEqual({ found: 0, recovered: 0, failed: 0 });
    expect(await bad.onOpen(SRC, 1)).toEqual({ found: 0, recovered: 0, failed: 0 });
    await expect(bad.pending(KEY)).rejects.toThrow('db down');
    const g = setup({}, { doc: null });
    expect(await g.rec.recover(pend())).toBe('failed');
    const t = setup({ move_revert: [ok(RV)] });
    t.rec.start(60_000);
    t.rec.start(60_000); // 두 번 불러도 타이머 하나
    await t.rec.sweep(); // 진행 중인 주기 처리와 같은 결과
    t.rec.stop();
    t.rec.stop();
    expect(t.queries[0]).toEqual({ olderThanMs: 1000 });
    expect(t.f.calls).toHaveLength(1);
  });

  it('[ERD-06] TP5103-01 onOpen — 문서를 열면 그 영역 · 판의 미완료 복구를 막고(기한 없이) 이어서 처리', async () => {
    const s = setup({ move_revert: [u503(), u503(), u503()] });
    const r = await s.rec.onOpen(SRC, 1);
    expect(r).toEqual({ found: 1, recovered: 0, failed: 1 });
    expect(s.queries[0]).toEqual({ areaId: SRC, ver: 1, agedMs: 1000 }); // F-1616 — 나이를 DB 시계로 함께 읽는다(나이가 없는 행 = 지난 것)
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
  });
});

describe('[ERD-06] 수정 2 TP5103-06 — 판 고정 중 복구는 같은 트랜잭션에서 고정을 무효화', () => {
  it('[ERD-06] TP5103-06 freezeVoidSql — 시스템 복구 커밋과 같은 트랜잭션에서 버전 rev를 올린다(api 고정 기록 · 확정 신청 커밋의 rev 대조가 409 CONFLICT_STALE_REVISION)', () => {
    const q = toQ(freezeVoidSql(SRC, 1));
    expect(q.text).toMatch(/update model\.model_versions set rev = rev \+ 1/);
    expect(q.params).toEqual([SRC, 1]);
  });
});
