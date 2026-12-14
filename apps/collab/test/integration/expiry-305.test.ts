// T-P4-305 통합 — 사용 기한 지남을 session-revoked와 나눈 닫는 이유 account-expired(F-1239).
// 권한 영향 없음: 기한 지난 계정은 새 연결을 못 열고, 열린 연결은 닫힌다(이유 글만 나뉨). 회수(rev) · 중지는 session-revoked 그대로.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addEntity, docName } from '@neodb/model-doc';
import { startCollab, type CollabServer } from '../../src/server.js';
import { TestClient, waitFor } from './client.js';
import { startWorld, type World } from './setup.js';

describe('통합: 사용 기한 지남 닫는 이유(T-P4-305 · F-1239)', () => {
  let w: World;
  let srv: CollabServer;
  const clients: TestClient[] = [];
  const open = async (areaId: string, tok: string) => { const c = await TestClient.open({ url: srv.url, name: docName(areaId, 1), cookie: tok }); clients.push(c); return c; };
  const tryOpen = async (areaId: string, tok: string) => { const r = await TestClient.tryOpen({ url: srv.url, name: docName(areaId, 1), cookie: tok }); clients.push(r.client); return r.denied; };
  const notifyUser = (id: string) => w.sql(`select pg_notify('iam_sess_rev', $1)`, [JSON.stringify({ userId: id, rev: 0 })]);
  /** 기한을 이틀 전으로(시간대와 상관없이 오늘보다 앞) */
  const expire = (id: string) => w.sql(`update iam.users set until = current_date - 2 where id = $1`, [id]);
  /** worker 만료 처리(iam.users_expire, D-148)와 같은 순서 — 기한 지남 표시 + sess_rev + 1 + 세션 행 삭제 + 알림 */
  const workerExpire = async (id: string) => {
    await w.sql(`update iam.users set until = current_date - 2, expired_at = now(), sess_rev = sess_rev + 1 where id = $1`, [id]);
    await w.sql(`delete from iam.sessions where user_id = $1`, [id]);
    await notifyUser(id);
  };
  const firstReason = (c: TestClient) => c.closeReasons.find((r) => r !== '');

  beforeAll(async () => {
    w = await startWorld();
    srv = await startCollab(w.cfg(), () => undefined);
  }, 300_000);
  afterAll(async () => {
    for (const c of clients) c.destroy();
    await srv?.shutdown();
    await w?.stop();
  });

  it('[F-1239][RP-R02] 기한 지난 계정의 새 연결 = account-expired 거부(세션 행이 남아 있어도 못 연다)', async () => {
    const areaId = await w.newArea('HR', '기한 새 연결');
    const tok = await w.newSession('bizin');
    await expire('bizin');
    expect(await tryOpen(areaId, tok)).toBe('account-expired');
  });

  it('[F-1239][RP-R02] worker 만료 처리(rev + 1 · 세션 삭제 · 알림) → 열린 연결을 account-expired로 닫고, 같은 쿠키는 다시 못 연다', async () => {
    const areaId = await w.newArea('HR', '기한 만료 알림');
    const tok = await w.newSession('mod3');
    const c = await open(areaId, tok);
    await workerExpire('mod3');
    await waitFor(() => firstReason(c) !== undefined, 5000, '기한 닫힘');
    expect(firstReason(c)).toBe('account-expired');
    expect(await tryOpen(areaId, tok)).not.toBeNull(); // 세션 행이 없어 접속 거부(session-expired) — 열리지 않는다
  });

  it('[F-1239][RP-R02] 알림 없이 기한 지남 + 세션 삭제 → 다음 쓰기에서 account-expired로 닫고 쓰기는 저장하지 않는다', async () => {
    const areaId = await w.newArea('HR', '기한 쓰기');
    const c = await open(areaId, await w.newSession('mod2'));
    await w.sql(`update iam.users set until = current_date - 2, sess_rev = sess_rev + 1 where id = 'mod2'`);
    await w.sql(`delete from iam.sessions where user_id = 'mod2'`);
    addEntity(c.doc, { id: 'late', name: '늦은 쓰기' });
    await waitFor(() => firstReason(c) !== undefined, 5000, '쓰기 닫힘');
    expect(firstReason(c)).toBe('account-expired');
    await srv.ctls.get(docName(areaId, 1))?.flush();
    expect(await w.sql('select 1 from model.ydoc_updates where area_id = $1', [areaId])).toHaveLength(0);
  });

  it('[F-1239][RP-R02] TP4305-01 — 문서 적재 중 만료 처리(세션 삭제)가 끝나고 알림보다 등록 직전 재검사가 먼저면 account-expired로 인증 거부', async () => {
    const areaId = await w.newArea('HR', '기한 적재 중');
    const tok = await w.newSession('viewer');
    // 적재가 읽는 체크포인트 표를 잠가 첫 인증 뒤 · 등록 직전 재검사 전에서 멈춘다
    const lock = await w.pg.owner.pool.connect();
    await lock.query('begin');
    await lock.query('lock table model.ydoc_checkpoints in access exclusive mode');
    const lockPid = Number((await lock.query<{ pid: number }>('select pg_backend_pid() as pid')).rows[0]!.pid);
    let released = false;
    const release = async () => { if (!released) { released = true; await lock.query('commit'); lock.release(); } };
    try {
      const pending = TestClient.tryOpen({ url: srv.url, name: docName(areaId, 1), cookie: tok }, 15_000);
      // 첫 인증은 끝나고 적재에서 기다리는 중 — 시간 가정(300ms) 대신 DB에서 문서 적재 쿼리가 이 잠금을 기다리는지 확인(F-1423)
      // (잠금 연결과 다른 연결에서 읽는다 — 같은 트랜잭션 안의 통계 보기는 첫 읽기 값에 고정될 수 있다.
      //  시험 owner 계정은 superuser가 아니라 다른 계정(collab = neodb_app)의 쿼리 글이 가려진다 — 그래서 pg_locks의 대기 잠금 대상 표로 확인한다)
      const t0 = Date.now();
      let waiting: Array<{ pid: number; usename: string | null }> = [];
      while (waiting.length === 0) {
        if (Date.now() - t0 > 10_000) throw new Error('문서 적재 쿼리가 model.ydoc_checkpoints 잠금을 10초 안에 기다리지 않았습니다');
        waiting = await w.sql<{ pid: number; usename: string | null }>(
          `select l.pid, a.usename from pg_locks l join pg_stat_activity a on a.pid = l.pid
            where l.relation = 'model.ydoc_checkpoints'::regclass and not l.granted and $1 = any(pg_blocking_pids(l.pid))`,
          [lockPid],
        );
        if (waiting.length === 0) await new Promise((r) => setTimeout(r, 20));
      }
      expect(waiting.length, '잠금을 기다리는 문서 적재 쿼리').toBeGreaterThan(0);
      expect(waiting.map((x) => x.usename), '기다리는 쪽 = collab 앱 계정 연결').toContain('neodb_app');
      // worker 만료 처리와 같은 쓰기 — 알림은 아직 보내지 않는다(재검사가 알림 처리보다 먼저)
      await w.sql(`update iam.users set until = current_date - 2, expired_at = now(), sess_rev = sess_rev + 1 where id = 'viewer'`);
      await w.sql(`delete from iam.sessions where user_id = 'viewer'`);
      await release();
      const r = await pending;
      clients.push(r.client);
      expect(r.denied).toBe('account-expired');
      expect(r.client.synced).toBe(false);
    } finally {
      await release();
    }
  });

  it('[F-1239][RP-R02] 회수(rev)만 · 중지는 그대로 session-revoked', async () => {
    const areaId = await w.newArea('HR', '회수 그대로');
    const c = await open(areaId, await w.newSession('mod'));
    await w.sql(`update iam.users set sess_rev = sess_rev + 1 where id = 'mod'`);
    await notifyUser('mod');
    await waitFor(() => firstReason(c) !== undefined, 5000, '회수 닫힘');
    expect(firstReason(c)).toBe('session-revoked');
    expect(await tryOpen(areaId, w.tok.stopped!)).toBe('session-revoked');
    // 중지 + 기한 지남이 겹치면 중지(관리자 조치)가 먼저 — session-revoked
    await expire('stopped');
    expect(await tryOpen(areaId, w.tok.stopped!)).toBe('session-revoked');
  });
});
