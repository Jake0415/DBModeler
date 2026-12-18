// T-P2-G6F39(D-091 덧붙임 5) — 첫 저장 = 작업 중. 목업 model.html 416 saveData 끝 workTouch → app.js 719(기록이 없으면 workSet doing + 시작일).
// 공동 편집 저장 커밋(Store.saveBatch)이 같은 트랜잭션에서 작성 상태 기록(model_versions work_*)이 없을 때만 doing + 시작일을 만든다.
// 이미 기록이 있으면(작업 중 · 작업 완료) 그대로, 감사는 남기지 않는다(‘작업 완료 풀기’ 아님). 보관 · 삭제 영역은 기록하지 않는다(canSetWork).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { docName, addEntity } from '@neodb/model-doc';
import { defaultCheckPolicy } from '@neodb/domain';
import { sql } from 'drizzle-orm';
import { insertSnapshot } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { AreaClosedError } from '../../src/area-state.js';
import { startCollab, type CollabServer } from '../../src/server.js';
import type { UpdateRow } from '../../src/store.js';
import { touchWork } from '../../src/work.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

let w: World;
let app: CollabServer;
const open: TestClient[] = [];

beforeAll(async () => {
  w = await startWorld();
  app = await startCollab(w.cfg(), () => undefined);
}, 300_000);
afterAll(async () => {
  for (const c of open) c.destroy();
  await app?.shutdown();
  await w?.stop();
});

interface WorkCols { work_st: string | null; work_rev: string; work_start_at: Date | null; work_done_at: Date | null; work_done_by: string | null }
const workOf = async (area: string) => (await w.sql<WorkCols>(
  `select work_st, work_rev, work_start_at, work_done_at, work_done_by from model.model_versions where area_id = $1 and ver = 1`, [area]))[0]!;
/** 작성 상태 감사(대상 = ‘<영역 이름> v<ver>’) — 이 파일은 PUT …/work를 부르지 않으므로 전체 0이어야 한다 */
const workAudits = async (area: string) => (await w.sql<{ n: string }>(
  `select count(*)::text as n from audit.events where act in ('작업 완료 표시', '작업 완료 풀기') and ($1 = '' and target not in ('완료저장 v1', '완료사이 v1', '완료감사실패 v1') or target = (select name || ' v1' from catalog.areas where id::text = $1))`, [area]))[0]!.n;
const row = (seq: number, user = 'mod'): UpdateRow => ({ seq, userId: user, batchId: null, update: new Uint8Array([0, 0]), keys: [] });

describe('첫 저장 = 작업 중(T-P2-G6F39)', () => {
  it('[BH-model-528][BH-model-534] 첫 저장 커밋 → 기록 doing · rev 1 · 시작일(저장 시각) · 감사 없음, 두 번째 저장 → 그대로', async () => {
    const area = await w.newArea('HR', '첫저장');
    expect((await workOf(area)).work_st).toBeNull();
    const before = new Date(Date.now() - 1000);
    await app.store.saveBatch(area, 1, [row(1)]);
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_rev).toBe('1');
    expect(w1.work_start_at).not.toBeNull();
    expect(w1.work_start_at!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(w1.work_done_at).toBeNull();
    expect(w1.work_done_by).toBeNull();
    expect(await workAudits(area)).toBe('0');
    // 두 번째 저장 — 기록 그대로(rev · 시작일 바뀌지 않음)
    await app.store.saveBatch(area, 1, [row(2)]);
    const w2 = await workOf(area);
    expect(w2).toEqual(w1);
    expect(await workAudits(area)).toBe('0');
  });

  it('[F-736][BH-model-528] 작업 완료 상태에서 저장 → 작업 중(rev + 1 · 시작일 유지 · 완료일 · 완료자 비움) + 감사 작업 완료 풀기(목업 model.html 429 ~ 431)', async () => {
    const area = await w.newArea('HR', '완료저장');
    await w.sql(`update model.model_versions set work_st = 'done', work_rev = 3, work_start_at = now() - interval '2 days', work_done_at = now() - interval '1 day', work_done_by = 'mod'
      where area_id = $1 and ver = 1`, [area]);
    const w0 = await workOf(area);
    await app.store.saveBatch(area, 1, [row(1)]);
    expect(await workOf(area)).toEqual({ ...w0, work_st: 'doing', work_rev: '4', work_done_at: null, work_done_by: null });
    expect(await workAudits(area)).toBe('1');

  });

  it('[F-049][D-003] 작업 완료 상태에서 저장 — ‘작업 완료 풀기’ 감사 쓰기가 실패하면 편집(갱신)도 작성 상태도 저장하지 않는다(한 트랜잭션) · 고친 뒤 같은 저장은 함께 커밋', async () => {
    const area = await w.newArea('HR', '완료감사실패');
    await w.sql(`update model.model_versions set work_st = 'done', work_rev = 2, work_start_at = now() - interval '2 days', work_done_at = now() - interval '1 day', work_done_by = 'mod'
      where area_id = $1 and ver = 1`, [area]);
    const w0 = await workOf(area);
    const updates = async () => (await w.sql<{ n: string }>(`select count(*)::text as n from model.ydoc_updates where area_id = $1 and ver = 1`, [area]))[0]!.n;
    const n0 = await updates();
    await w.sql(`create function audit.f049_fail() returns trigger language plpgsql as $f$ begin if new.act = '작업 완료 풀기' then raise exception '시험 감사 실패(F-049)'; end if; return new; end $f$`);
    await w.sql(`create trigger f049_fail before insert on audit.events for each row execute function audit.f049_fail()`);
    try {
      await expect(app.store.saveBatch(area, 1, [row(1)])).rejects.toThrow();
    } finally {
      await w.sql('drop trigger f049_fail on audit.events');
      await w.sql('drop function audit.f049_fail()');
    }
    expect(await workOf(area)).toEqual(w0);
    expect(await updates()).toBe(n0);
    await app.store.saveBatch(area, 1, [row(1)]);
    expect(await workOf(area)).toEqual({ ...w0, work_st: 'doing', work_rev: '3', work_done_at: null, work_done_by: null });
    expect(Number(await updates())).toBe(Number(n0) + 1);
  });

  it('[F-805] TP3013-05 이미 작업 중이면 저장이 버전 행 잠금을 기다리지 않는다', async () => {
    const area = await w.newArea('HR', '잠금없이');
    await app.store.saveBatch(area, 1, [row(1)]);
    const c = await w.pg.owner.pool.connect();
    try {
      await c.query('begin');
      await c.query('select 1 from model.model_versions where area_id = $1 for no key update', [area]);
      const r = await Promise.race([app.store.saveBatch(area, 1, [row(2)]).then(() => 'saved', (e: Error) => e.message), new Promise((ok) => setTimeout(() => ok('기다림'), 3000))]);
      expect(r).toBe('saved');
    } finally {
      await c.query('rollback');
      c.release();
    }
    expect(await workOf(area)).toMatchObject({ work_st: 'doing', work_rev: '1' });
  });

  it('[F-736][F-805] TP3013-05 작업 완료 표시(FOR UPDATE)가 커밋되는 사이에 온 저장 — 전환이 빠지지 않는다(완료 뒤 저장 = 작업 중 · rev + 1)', async () => {
    const area = await w.newArea('HR', '완료사이');
    await app.store.saveBatch(area, 1, [row(1)]);
    const c = await w.pg.owner.pool.connect();
    try {
      await c.query('begin');
      const pid = (await c.query('select pg_backend_pid() as p')).rows[0].p as number;
      await c.query('select 1 from model.model_versions where area_id = $1 for update', [area]);
      await c.query(`update model.model_versions set work_st = 'done', work_rev = 2, work_done_at = greatest(now(), work_start_at), work_done_by = 'mod2' where area_id = $1`, [area]);
      const save = app.store.saveBatch(area, 1, [row(2)]);
      save.catch(() => undefined);
      const t0 = Date.now();
      while (!(await w.sql('select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).length) {
        if (Date.now() - t0 > 10_000) throw new Error('저장이 기다리는 것을 보지 못함');
        await new Promise((r) => setTimeout(r, 25));
      }
      await c.query('commit');
      await save;
    } finally {
      await c.query('rollback');
      c.release();
    }
    expect(await workOf(area)).toMatchObject({ work_st: 'doing', work_rev: '3', work_done_by: null });
  });

  it('[BH-model-528] 보관(사용 중지)된 영역의 저장 → 기록하지 않는다(canSetWork — 목업 workSet과 같이)', async () => {
    const area = await w.newArea('HR', '보관저장');
    await w.sql(`update catalog.areas set off = true, off_at = now() where id = $1`, [area]);
    // T-P6-407 수정 1(TP6407-01) — 사용 중지 영역의 저장은 트랜잭션이 거절한다(갱신 행 없음). 기록도 없다
    await expect(app.store.saveBatch(area, 1, [row(1)])).rejects.toBeInstanceOf(AreaClosedError);
    expect((await w.sql<{ n: string }>('select count(*)::text n from model.ydoc_updates where area_id = $1', [area]))[0]!.n).toBe('0');
    expect((await workOf(area)).work_st).toBeNull();
  });

  it('[BH-model-528] 저장이 실패하면(같은 순번) 기록도 남지 않는다 — 한 트랜잭션', async () => {
    const area = await w.newArea('HR', '실패저장');
    await w.sql(`insert into model.ydoc_updates (area_id, ver, seq, user_id, update) values ($1, 1, 1, 'mod', '\\x0000')`, [area]);
    await expect(app.store.saveBatch(area, 1, [row(1)])).rejects.toThrow();
    expect((await workOf(area)).work_st).toBeNull();
  });

  it('[BH-model-528] 동시 저장 두 번(서로 다른 순번) → 기록 하나(rev 1)', async () => {
    const area = await w.newArea('HR', '동시저장');
    await Promise.all([app.store.saveBatch(area, 1, [row(1)]), app.store.saveBatch(area, 1, [row(2)])]);
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_rev).toBe('1');
  });

  it('[F-806][BH-model-528] 삭제(보관 30일)된 영역 · 결재 중(review) 잠금 · 확정본(confirmed) 버전의 저장 → 기록하지 않는다', async () => {
    const gone = await w.newArea('HR', '삭제저장');
    await w.sql(`update catalog.areas set deleted_at = now(), purge_at = now() + interval '30 days' where id = $1`, [gone]);
    // T-P6-407 수정 1(TP6407-01) — 삭제 영역의 저장은 트랜잭션이 거절한다(갱신 행 없음). 기록도 없다
    await expect(app.store.saveBatch(gone, 1, [row(1)])).rejects.toBeInstanceOf(AreaClosedError);
    expect((await w.sql<{ n: string }>('select count(*)::text n from model.ydoc_updates where area_id = $1', [gone]))[0]!.n).toBe('0');
    expect((await workOf(gone)).work_st).toBeNull();
    for (const state of ['review', 'confirmed'] as const) {
      const area = await w.newArea('HR', `${state}저장`);
      const snap = await insertSnapshot(w.pg.owner.pool, { areaId: area, ver: 1, by: 'mod', checkVer: defaultCheckPolicy().ver });
      await w.sql(`update model.model_versions set state = $2, snapshot_id = $3 where area_id = $1 and ver = 1`, [area, state, snap.id]);
      await app.store.saveBatch(area, 1, [row(1)]);
      expect((await w.sql<{ n: string }>('select count(*)::text n from model.ydoc_updates where area_id = $1', [area]))[0]!.n, state).toBe('1');
      expect((await workOf(area)).work_st, state).toBeNull();
    }
    expect(await workAudits('')).toBe('0');
  });

  it('[F-806][BH-model-528] 동시 저장 두 트랜잭션 — 조건부 갱신(work_st is null)이 성공한 트랜잭션은 하나: 첫 트랜잭션 커밋 전에는 둘째가 행 잠금을 기다리고(pg_locks) 커밋 뒤 0행', async () => {
    const area = await w.newArea('HR', '동시기록');
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    let touched!: (pid: number) => void;
    const firstTouched = new Promise<number>((r) => { touched = r; });
    const first = app.store.db.transaction(async (tx) => {
      const ok = await touchWork(tx, area, 1, 'mod');
      touched(Number(((await tx.execute(sql`select pg_backend_pid() as p`)).rows[0] as { p: number }).p));
      await gate;
      return ok;
    });
    let second: Promise<boolean> | undefined;
    try {
      const pid = await Promise.race([firstTouched, first.then(() => { throw new Error('첫 트랜잭션이 보류 전에 끝남'); })]);
      second = app.store.db.transaction((tx) => touchWork(tx, area, 1, 'mod'));
      const t0 = Date.now();
      while (!(await w.sql<{ pid: number }>('select pid from pg_stat_activity where $1 = any(pg_blocking_pids(pid))', [pid])).length) {
        if (Date.now() - t0 > 10_000) throw new Error('둘째 트랜잭션의 잠금 대기를 보지 못함');
        await new Promise((r) => setTimeout(r, 25));
      }
    } finally {
      release();
    }
    expect([await first, await second!]).toEqual([true, false]);
    const w1 = await workOf(area);
    expect([w1.work_st, w1.work_rev]).toEqual(['doing', '1']);
  });

  it('[F-806][BH-model-534] 조회 전용 권한(model.view만 — DA · 담당 밖) 연결의 편집 → read-only 거부 · 저장 없음 · 기록 없음', async () => {
    const area = await w.newArea('HR', '조회전용');
    const c = await TestClient.open({ url: app.url, name: docName(area, 1), cookie: w.tok.viewer, origin: `http://127.0.0.1:${app.port}` });
    open.push(c);
    expect(c.readOnly).toBe(true);
    addEntity(c.doc, { id: 'e-v', name: '몰래' });
    await waitFor(() => c.of('reject').length > 0, 5000, '거부 알림');
    expect(c.of('reject')[0]).toMatchObject({ reason: 'read-only' });
    expect((await w.sql<{ n: string }>('select count(*)::text n from model.ydoc_updates where area_id = $1', [area]))[0]!.n).toBe('0');
    expect((await workOf(area)).work_st).toBeNull();
  });

  it('[BH-model-534] 실제 편집(웹소켓) 한 번 → 커밋 ACK 뒤 기록 doing + 시작일', async () => {
    const area = await w.newArea('HR', '편집저장');
    const c = await TestClient.open({ url: app.url, name: docName(area, 1), cookie: w.tok.mod, origin: `http://127.0.0.1:${app.port}` });
    open.push(c);
    addEntity(c.doc, { id: 'e-w', name: '작성' });
    await waitFor(() => c.acked >= 2, 5000, '저장');
    const w1 = await workOf(area);
    expect(w1.work_st).toBe('doing');
    expect(w1.work_start_at).not.toBeNull();
    expect(await workAudits(area)).toBe('0');
  });
});
