// T-P6-301 단위 — 공동 편집① 여러 인스턴스 · 이동 막기 · 남은 정합성.
// F-1609 · F-1617(이동 막기를 DB 미완료 기록과 주기 대조) · F-1616(실행 중 판정 = DB 시계 기준 나이 · 문서 열기 · 같은 키 재요청) ·
// F-1628(처음 실패가 남지 않은 복구 기록의 대체 응답) · F-1674(원본 조회 기한 재확인) · F-1123 · F-1415(설정 최소값).
import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import * as Y from 'yjs';
import { addAttr, addEntity, createDoc, docName, moveOutEntity, parseMoveRequest, setAttr, type BatchRequest } from '@neodb/model-doc';
import { secChangesBetween, splitInheritedSec } from '../src/sec-audit.js';
import { loadConfig } from '../src/config.js';
import { MoveHolds } from '../src/move-hold.js';
import { moveFingerprint, moveKeyFor, runMove } from '../src/batch/move-run.js';
import { MoveRecovery, pendingMovesSql, type PendingMove } from '../src/batch/move-recover.js';
import { readExtraDocs, type BatchDeps } from '../src/batch/run.js';
import { BatchError } from '../src/batch/types.js';

const SRC = '00000000-0000-4000-8000-0000000000a1';
const TGT = '00000000-0000-4000-8000-0000000000a2';
const OUT = '33333333-3333-4333-8333-333333333333';
const RV = '66666666-6666-4666-8666-666666666666';
const toQ = (s: SQL) => { const q = new PgDialect().sqlToQuery(s); return { text: q.sql.replace(/\s+/g, ' '), params: q.params }; };

function movedDoc(): Y.Doc {
  const d = createDoc({ systemCode: 'HR', area: SRC, ver: 1 });
  addEntity(d, { id: 'e-cust', name: '고객', phys: 'TB_CUST' });
  addAttr(d, 'e-cust', { id: 'a-no', name: '고객번호', phys: 'CUST_NO', type: 'V', len: 10, pk: true, nn: true });
  moveOutEntity(d, 'e-cust', { by: 'mod', grp: OUT, at: '2026-12-15T00:00:00.000Z' });
  return d;
}

const body = {
  kind: 'move', requestKey: 'api-key-1', from: { areaId: SRC, ver: 1, baseSeq: 7 }, to: { areaId: TGT, ver: 1 }, entityId: 'e-cust',
  actor: { id: 'mod', name: '시험', sessRev: 1 }, origin: { ip: null, ua: null, requestId: 'r1' }, audit: { act: '엔터티 영역 이동', kind: 'work', target: '고객', why: 'w', sysCode: 'HR' },
};
const KEY = moveKeyFor('api-key-1');
const FP = moveFingerprint(parseMoveRequest(body)!);
const pend = (o: Partial<PendingMove> = {}): PendingMove => ({ moveKey: KEY, areaId: SRC, ver: 1, outBatchId: OUT, by: 'mod', fp: FP, at: new Date(0), ...o });
const ok = (id: string) => ({ status: 200, body: { seqFrom: 2, seqTo: 2, changeBatchId: id, createdIds: [], linkedRelIds: [], replayed: false } });

function fakeRun(answers: Record<string, Array<{ status: number; body: unknown }>>) {
  const calls: string[] = [];
  const run = (async (_d: unknown, _area: string, _v: number, b: unknown) => {
    const r = b as BatchRequest;
    calls.push(r.kind);
    const a = answers[r.kind]?.shift();
    if (!a) throw new Error(`대답 없음 ${r.kind}`);
    return a;
  }) as unknown as Parameters<typeof runMove>[3];
  return { calls, run };
}

/** 열린 원본 문서(빼기가 반영된 메모리) 하나를 가진 가짜 ctl 표 */
function ctlsWith(doc: Y.Doc | null): Map<string, unknown> {
  const m = new Map<string, unknown>();
  if (doc) {
    const sent: unknown[] = [];
    m.set(docName(SRC, 1), { areaId: SRC, ver: 1, dead: false, encodeState: () => Y.encodeStateAsUpdate(doc), broadcast: (x: unknown) => sent.push(x), sent });
  }
  return m;
}

function setup(o: { rows?: PendingMove[]; doc?: Y.Doc | null; answers?: Record<string, Array<{ status: number; body: unknown }>>; committed?: 'recovered' | 'resolved' | 'failed' } = {}) {
  const holds = new MoveHolds(100, () => 0);
  const queries: Array<Record<string, unknown>> = [];
  const f = fakeRun(o.answers ?? {});
  let rows = o.rows ?? [pend()];
  const ctls = ctlsWith(o.doc === undefined ? movedDoc() : o.doc);
  const deps = { moveHolds: holds, ctls, log: () => undefined, store: { db: { execute: async () => ({ rows: [] }) } }, cfg: { moveRecoverAgeMs: 1000, moveHoldMs: 100 } } as unknown as ConstructorParameters<typeof MoveRecovery>[0];
  const rec = new MoveRecovery(deps, {
    run: f.run,
    query: async (q) => {
      queries.push(q as Record<string, unknown>);
      let r = rows;
      if (q.moveKey) r = r.filter((x) => x.moveKey === q.moveKey);
      if (q.moveKeys) r = r.filter((x) => q.moveKeys!.includes(x.moveKey));
      if (q.docs) r = r.filter((x) => q.docs!.some((d) => d.areaId === x.areaId && d.ver === x.ver));
      if (q.areaId) r = r.filter((x) => x.areaId === q.areaId && x.ver === q.ver);
      return r;
    },
    readDoc: async () => ({ doc: movedDoc(), systemCode: 'HR' }),
    committed: async () => o.committed ?? 'recovered',
    judge: async () => null,
  });
  return { holds, queries, f, rec, ctls, deps, setRows: (r: PendingMove[]) => { rows = r; } };
}

describe('[F-1609 · F-1617] 이동 막기를 DB 미완료 기록과 주기 대조(syncHolds) — 재시작 · 여러 인스턴스', () => {
  it('[ERD-06] F-1609 열린 원본 문서에 미완료 이동(다른 인스턴스 · 재시작 전)이 있으면 막기를 기한 없이 건다 — 복구는 하지 않는다', async () => {
    const s = setup({ rows: [pend({ aged: false })] });
    const r = await s.rec.syncHolds();
    expect(r).toEqual({ held: 1, released: 0 });
    expect(s.queries).toContainEqual({ docs: [{ areaId: SRC, ver: 1 }], afterId: null });
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
    expect(s.holds.blocked(docName(SRC, 1), ['a-no'])).toBe(KEY);
    expect(s.holds.expire()).toEqual([]); // 기한 없이
    expect(s.f.calls).toEqual([]);
    const sent = (s.ctls.get(docName(SRC, 1)) as { sent: unknown[] }).sent;
    expect(sent).toEqual([{ t: 'moving', entity: 'e-cust', on: true, moveKey: KEY }]);
    // 두 번째 대조는 이미 건 막기를 다시 알리지 않는다
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(sent).toHaveLength(1);
  });

  it('[ERD-06] F-1617 다른 인스턴스가 복구(또는 넣기)를 끝내 DB에서 미완료가 사라지면 이 인스턴스의 막기를 푼다', async () => {
    const s = setup({ rows: [pend()] });
    await s.rec.syncHolds();
    expect(s.holds.has(KEY)).toBe(true);
    s.setRows([]);
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 1 });
    expect(s.queries).toContainEqual({ moveKeys: [KEY], afterId: null });
    expect(s.holds.has(KEY)).toBe(false);
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBeNull();
    const sent = (s.ctls.get(docName(SRC, 1)) as { sent: unknown[] }).sent;
    expect(sent.at(-1)).toEqual({ t: 'moving', entity: 'e-cust', on: false, moveKey: KEY });
  });

  it('[ERD-06] F-1617 이 프로세스가 처리 중인 이동(begin)의 막기는 DB 대조로 풀지 않는다 · 문서에 빼기 표시가 없으면 막기를 걸지 않는다', async () => {
    const s = setup({ rows: [] });
    s.holds.hold(KEY, [{ name: docName(SRC, 1), entity: 'e-cust', keys: ['e-cust'] }]);
    const end = await s.rec.begin(KEY);
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(s.holds.has(KEY)).toBe(true);
    end();
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 1 });
    const n = setup({ rows: [pend()], doc: createDoc({ systemCode: 'HR', area: SRC, ver: 1 }) });
    expect(await n.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(n.holds.size).toBe(0);
  });

  it('[ERD-06] F-1609 열린 문서가 없고 막기도 없으면 조회하지 않는다 · 조회 실패는 0건(막기 그대로)', async () => {
    const s = setup({ rows: [pend()], doc: null });
    expect(await s.rec.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(s.queries).toEqual([]);
    const b = setup({ rows: [pend()] });
    b.holds.hold(KEY, [{ name: docName(SRC, 1), entity: 'e-cust', keys: ['e-cust'] }]);
    const bad = new MoveRecovery(b.deps, { query: async () => { throw new Error('db down'); } });
    expect(await bad.syncHolds()).toEqual({ held: 0, released: 0 });
    expect(b.holds.has(KEY)).toBe(true);
  });

  it('[ERD-06] F-1609 start(주기, 대조 주기)는 대조 타이머도 돌리고 stop으로 함께 멈춘다', async () => {
    const s = setup({ rows: [pend({ aged: false })] });
    s.rec.start(60_000, 5);
    const t0 = Date.now();
    while (!s.holds.has(KEY) && Date.now() - t0 < 2_000) await new Promise((r) => setTimeout(r, 5));
    s.rec.stop();
    expect(s.holds.has(KEY)).toBe(true);
  });
});

describe('[F-1616] 실행 중인 이동을 DB 시계 나이로 판정 — 문서 열기 · 같은 키 재요청이 다른 인스턴스의 진행 중 이동을 되돌리지 않는다', () => {
  it('[ERD-06] F-1616 pendingMovesSql — 나이(agedMs)를 DB 시계로 함께 읽고, 이동 키 목록 · 문서 목록으로 거른다', () => {
    const a = toQ(pendingMovesSql({ areaId: SRC, ver: 1, agedMs: 1000 }));
    expect(a.text).toMatch(/\(o\.at <= now\(\) - \$\d+::int \* interval '1 millisecond'\) as aged/);
    expect(a.params).toContain(1000);
    const k = toQ(pendingMovesSql({ moveKeys: [KEY, 'k2'] }));
    expect(k.text).toMatch(/o\.request_key = any\(\$\d+::text\[\]\)/);
    expect(k.params).toContainEqual([`move:${KEY}:out`, 'move:k2:out']);
    const d = toQ(pendingMovesSql({ docs: [{ areaId: SRC, ver: 1 }, { areaId: TGT, ver: 2 }] }));
    expect(d.text).toMatch(/\(o\.area_id, o\.ver\) in \(\(\$\d+::uuid, \$\d+::int\), \(\$\d+::uuid, \$\d+::int\)\)/);
    expect(d.params).toEqual(expect.arrayContaining([SRC, 1, TGT, 2]));
  });

  it('[ERD-06] F-1616 문서 열기 — 나이가 덜 찬 미완료 이동은 되돌리지 않고 막기만, 나이가 찬 것은 이어서 복구', async () => {
    const K2 = moveKeyFor('api-key-2');
    const s = setup({ rows: [pend({ aged: false }), pend({ moveKey: K2, aged: true })], answers: { move_revert: [ok(RV)] } });
    const r = await s.rec.onOpen(SRC, 1);
    expect(r).toEqual({ found: 2, recovered: 1, failed: 0 });
    expect(s.queries[0]).toEqual({ areaId: SRC, ver: 1, agedMs: 1000 });
    expect(s.f.calls).toEqual(['move_revert']);
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
    expect(s.holds.has(K2)).toBe(false);
  });

  it('[ERD-06] F-1616 같은 키 재요청 — 처음 실패가 남지 않은 덜 찬 미완료 이동은 다른 인스턴스가 처리 중일 수 있어 되돌리지 않고 503(step in · reverted false) · 막기 유지', async () => {
    const s = setup({ rows: [pend({ aged: false })] });
    const deps = { ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps;
    const r = await runMove(deps, body, 'r2', s.f.run);
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ code: 'unavailable', step: 'in', reverted: false, message: expect.stringContaining('진행 중') });
    expect(s.f.calls).toEqual([]);
    expect(s.queries[0]).toEqual({ moveKey: KEY, agedMs: 1000 });
    expect(s.holds.blocked(docName(SRC, 1), ['e-cust'])).toBe(KEY);
  });

  it('[ERD-06] F-1616 · F-1628 같은 키 재요청 — 처음 실패가 남았으면(그 실행이 끝남) 나이와 상관없이 복구하고 처음 실패를, 나이가 찼는데 처음 실패가 없으면 대체 응답 503(이전 이동이 완료되지 않았습니다 · reverted true)', async () => {
    const failure = { status: 423, body: { code: 'locked' } };
    const s = setup({ rows: [pend({ aged: false, failure })], answers: { move_revert: [ok(RV)] } });
    const r = await runMove({ ...s.deps, moveRecovery: s.rec } as unknown as BatchDeps, body, 'r2', s.f.run);
    expect(r).toEqual({ status: 423, body: { code: 'locked', step: 'in', reverted: true } });
    const t = setup({ rows: [pend({ aged: true })], answers: { move_revert: [ok(RV)] } });
    const r2 = await runMove({ ...t.deps, moveRecovery: t.rec } as unknown as BatchDeps, body, 'r3', t.f.run);
    expect(r2).toEqual({ status: 503, body: { code: 'unavailable', message: '이전 이동이 완료되지 않았습니다', step: 'in', reverted: true } });
  });
});

describe('[F-1674] 원본 조회 기한 — 타이머만 믿지 않고 조회마다 · 반환 직전에 남은 기한 · 종료 신호를 다시 본다', () => {
  const cfg = loadConfig({ DATABASE_URL: 'postgres://x@y/z' });
  it('[F-1674] 조회가 끝난 시점에 기한이 지났으면(타이머가 아직 안 울렸어도) BatchError unavailable', async () => {
    let t = 0;
    const deps = {
      store: { readTarget: async () => { t = 1_000; return null; } }, cfg, ctls: new Map(), log: () => undefined, openDoc: async () => ({ disconnect: async () => undefined }),
    } as unknown as BatchDeps;
    const e = await readExtraDocs(deps, [{ areaId: TGT, ver: 1 }], { deadline: 500, now: () => t }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(BatchError);
    expect(e).toMatchObject({ code: 'unavailable', message: '묶음 기한을 넘김' });
  });

  it('[F-1674] 앞 문서 조회 뒤 기한이 지나면 다음 문서를 읽지 않는다 · 조회 중 종료 신호(이벤트 없이 aborted)도 반환 전에 잡는다', async () => {
    let t = 0;
    const seen: string[] = [];
    const deps = {
      store: { readTarget: async (a: string) => { seen.push(a); t = 1_000; return null; } }, cfg, ctls: new Map(), log: () => undefined, openDoc: async () => ({ disconnect: async () => undefined }),
    } as unknown as BatchDeps;
    await expect(readExtraDocs(deps, [{ areaId: TGT, ver: 1 }, { areaId: SRC, ver: 1 }], { deadline: 500, now: () => t })).rejects.toMatchObject({ code: 'unavailable' });
    expect(seen).toEqual([TGT]);
    const sig = { aborted: false, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as AbortSignal;
    const d2 = { ...deps, store: { readTarget: async () => { (sig as { aborted: boolean }).aborted = true; return null; } } } as unknown as BatchDeps;
    await expect(readExtraDocs(d2, [{ areaId: TGT, ver: 1 }], { deadline: Date.now() + 60_000, now: Date.now, signal: sig })).rejects.toMatchObject({ code: 'unavailable', message: 'collab 종료 중 — 묶음 취소' });
  });
});

describe('[F-1701] 영역 이동이 대상 참조 사본을 실체화하며 기존 속성 ID를 재사용해도 승계한 보안 값은 직접 지정 · 되돌림 감사가 아니다', () => {
  const SEC = { kind: 'sensitive' as const, enc: 'one' as const, basis: '개인정보 보호법 제23조', why: '원본에서 지정' };
  it('[BH-model-557] F-1701 splitInheritedSec — 이동 승계 엔터티의 속성 보안 바뀜은 이동 감사 몫(inherited)으로, 나머지만 속성마다 보안 감사(direct)', () => {
    const before = createDoc({ systemCode: 'HR', area: TGT, ver: 1 });
    addEntity(before, { id: 'e-cust', name: '고객', ref: { area: SRC, id: 'e-cust', ver: 1 }, attrs: [{ id: 'a-no', name: '고객번호', phys: 'CUST_NO' }] });
    addEntity(before, { id: 'e-ord', name: '주문', phys: 'TB_ORD', attrs: [{ id: 'o-tel', name: '전화', phys: 'TEL' }] });
    const after = new Y.Doc();
    Y.applyUpdate(after, Y.encodeStateAsUpdate(before));
    setAttr(after, 'e-cust', 'a-no', { sec: SEC });
    setAttr(after, 'e-ord', 'o-tel', { sec: SEC });
    const all = secChangesBetween(before, after);
    expect(all.map((c) => c.attrId)).toEqual(['a-no', 'o-tel']);
    const s = splitInheritedSec(all, ['e-cust']);
    expect(s.direct.map((c) => c.attrId)).toEqual(['o-tel']);
    expect(s.inherited).toEqual([{ entityId: 'e-cust', attrId: 'a-no', column: 'CUST_NO', before: null, after: SEC }]);
    expect(splitInheritedSec(all, undefined)).toEqual({ direct: all, inherited: [] });
  });
});

describe('[F-1123 · F-1415] 설정 최소값', () => {
  const base = { DATABASE_URL: 'postgres://x@y/z' };
  it('[F-1123] COLLAB_UNLOAD_IDLE_MS는 언제나 0보다 크다(0이면 내림과 이어 쓰기가 겹친다 — 0은 1ms로 올림) · 음수 · 숫자 아님은 거부 · 기본 60초 그대로', () => {
    expect(loadConfig(base).unloadIdleMs).toBe(60_000);
    expect(loadConfig({ ...base, COLLAB_UNLOAD_IDLE_MS: '0' }).unloadIdleMs).toBe(1);
    expect(loadConfig({ ...base, COLLAB_UNLOAD_IDLE_MS: '1' }).unloadIdleMs).toBe(1);
    expect(() => loadConfig({ ...base, COLLAB_UNLOAD_IDLE_MS: '-1' })).toThrow(/COLLAB_UNLOAD_IDLE_MS/);
    expect(() => loadConfig({ ...base, COLLAB_UNLOAD_IDLE_MS: 'x' })).toThrow(/COLLAB_UNLOAD_IDLE_MS/);
  });

  it('[F-1415] SESSION_IDLE_MIN은 api(idleMinOf)와 같은 값 — 정수 5 ~ 480으로 맞추고 숫자가 아니면 30', () => {
    const v = (raw?: string) => loadConfig(raw === undefined ? base : { ...base, SESSION_IDLE_MIN: raw }).sessionIdleMin;
    expect(v()).toBe(30);
    expect(v('1')).toBe(5);
    expect(v('4.9')).toBe(5);
    expect(v('45.7')).toBe(45);
    expect(v('600')).toBe(480);
    expect(v('abc')).toBe(30);
  });
});
