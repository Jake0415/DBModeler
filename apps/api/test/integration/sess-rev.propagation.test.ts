import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { apiError } from '@neodb/domain';
import { PW, SESSION_EXPIRED, SESSION_REVOKED, addUser, appUrl, sessionCount, startApi, until, userRow, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';
import { PgProxy } from './tcp-proxy.js';
import type { SessRevEvent } from '../../src/common/sess-rev.listener.js';

// T-P1-04 통합 — 회수 전파(설계 §13.6): API 앱 인스턴스 두 개(A · B)가 같은 DB를 보고, 각자 수신 연결을 가진다.
// B의 DB 연결은 시험용 중계(PgProxy)를 지나므로 B의 수신 연결만 끊을 수 있다.
describe('통합: 세션 회수 전파 — 인스턴스 두 개', () => {
  let pg: TestPg;
  let proxy: PgProxy;
  let A: TestApi;
  let B: TestApi;

  beforeAll(async () => {
    pg = await startMigratedPg();
    const direct = appUrl(pg);
    proxy = await PgProxy.start(pg.container.getHost(), pg.container.getPort());
    A = await startApi(direct);
    B = await startApi(proxy.urlFor(direct));
  });
  afterAll(async () => { await B?.close(); await A?.close(); await proxy?.close(); await pg?.stop(); });

  /** 앞 시험이 어떻게 끝났든 B의 수신 연결이 붙어 있는 상태에서 시작한다 */
  const bListening = async () => {
    proxy.allow();
    await until(() => B.revs.status().state === 'listening', 'B 수신 연결 붙음');
  };
  const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;

  /**
   * B의 표가 DB보다 앞선 채(표 9 · DB는 back으로 되돌아감) 다시 붙고, B가 다시 읽은 스냅샷(back)을 PostgreSQL이 **읽어 보낸 뒤에** A가 회수한다(back + 1).
   * 중계는 스냅샷 응답과 그 뒤의 회수 알림을 모두 받은 다음 한 조각으로 B에 넘긴다 — B에서는 알림 처리가 스냅샷 적용보다 먼저다.
   * 돌려주는 것: 그 사용자에 대해 B의 구독자가 받은 통지 전부 · 되돌아간 rev(back)로 만든 세션의 쿠키
   */
  const revokedDuringResync = async (name: string, back: number) => {
    await bListening();
    const id = await addUser(pg.db, { id: name }), sentinel = await addUser(pg.db, { id: `${name}-sentinel` });
    const c0 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c0)).status).toBe(200); // B가 이 사용자를 추적한다
    // 회수 9번 → DB · B의 표 모두 9
    const nine = B.heard(id, 9);
    for (let i = 0; i < 9; i++) await A.sessions.revokeAll(id);
    await nine;
    expect(B.revs.latest(id)).toBe(9);
    // DB가 되돌아갔다(백업 복원 · 장애 조치를 흉내 — 알림 없이 back으로). B의 표는 9 그대로 = DB보다 앞서 있다
    await pg.pool.query('update iam.users set sess_rev = $2 where id = $1', [id, back]);
    const cookie = (await A.login(id, PW)).cookie!; // rev back으로 만든 멀쩡한 세션
    expect((await B.me(cookie)).status).toBe(200); // B가 처음 보는 세션은 DB 검사로 통과한다 — 이제 B가 이 세션을 안다
    expect(B.revs.latest(id)).toBe(9);
    expect(B.revs.isRevoked(id, back)).toBe(true); // B의 표는 9 그대로다 — 다시 붙어 다시 읽어야 DB 값으로 돌아온다
    const got: SessRevEvent[] = [];
    const off = B.revs.subscribe((e) => { if (e.userId === id) got.push(e); });
    try {
      // B의 수신 연결을 끊고, 다시 붙어 보내는 다시 읽기의 응답을 중계가 붙잡게 한다
      proxy.cutListeners();
      await until(() => B.revs.status().state === 'reconnecting', 'B 수신 연결 끊김 감지');
      const hold = proxy.holdResync();
      proxy.allow();
      await until(() => hold.holding, 'B가 다시 붙어 다시 읽기를 보냄');
      // (TP104-28) 질의가 지나간 것만으로는 PostgreSQL이 회수 전에 읽었다고 할 수 없다 —
      // 그 사용자의 행(rev = back)이 응답으로 온 것을 본 뒤에 회수를 시작한다(회수가 먼저 커밋되면 스냅샷이 back + 1을 읽어 이 시험이 아무것도 가리지 못한다)
      await until(() => hold.hasRow(id, String(back)), `스냅샷 응답(rev ${back})이 중계에 도착 — PostgreSQL은 회수 전의 값을 읽었다`);
      expect(B.revs.latest(id)).toBe(9);

      // 스냅샷을 읽은 뒤에 A가 진짜로 회수한다(back + 1) — 그 알림까지 중계에 온 것을 보고 한 번에 넘긴다
      expect(await A.sessions.revokeAll(id)).toBe(back + 1);
      await until(() => hold.hasNotification('iam_sess_rev', { userId: id, rev: back + 1 }), `회수(rev ${back + 1}) 알림이 스냅샷 응답 뒤에 줄을 섰다`);
      expect(got).toEqual([]);
      hold.release(); // 스냅샷 응답과 알림이 한 번에 B에 도착한다 — 알림 처리가 스냅샷 적용보다 먼저다

      await until(() => B.revs.status().state === 'listening', 'B가 다시 읽기를 끝냄');
      // 뒤에 커밋한 표지 — 수신 연결은 확인 질의를 보낸 차례대로 처리하므로, 표지가 들렸으면 위 회수의 확인도 끝났다
      await A.sessions.revokeAll(sentinel);
      await B.heard(sentinel, 1);
    } finally { off(); proxy.allow(); }
    return { id, got, cookie };
  };

  it('[ARCH-13.6] 두 인스턴스가 각자 전용 수신 연결 하나로 LISTEN 중이다', async () => {
    expect(A.revs.status().state).toBe('listening');
    expect(B.revs.status().state).toBe('listening');
    const { rows } = await pg.pool.query<{ n: number }>("select count(*)::int as n from pg_stat_activity where application_name = 'neodb-api:sess-rev'");
    expect(rows[0]!.n).toBe(2);
    expect(proxy.listenerCount).toBe(1); // B의 수신 연결만 중계를 지난다
  });

  it('[ARCH-13.6] A에서 회수하면 B의 다음 요청은 DB를 읽지 않고 401 — 전파 시간 p50 · p95', async () => {
    const id = await addUser(pg.db, { id: 'prop' });
    const ms: number[] = [];
    for (let i = 0; i < 30; i++) {
      const c = (await A.login(id, PW)).cookie!;
      expect((await B.me(c)).status).toBe(200); // B가 이 세션을 처리해 봤다
      const before = (await userRow(pg.db, id)).sessRev;
      const heard = B.heard(id, before + 1);
      const t0 = performance.now();
      expect(await A.sessions.revokeAll(id)).toBe(before + 1); // A에서 회수(커밋)
      ms.push((await heard) - t0);
      const { result, hits } = await B.dbHits(() => B.me(c)); // B의 다음 요청
      expect(result.status).toBe(401);
      expect(result.body).toEqual(SESSION_REVOKED);
      expect(hits).toBe(0); // 메모리 표만으로 거부 — DB에 다녀오지 않았다
    }
    ms.sort((a, b) => a - b);
    const p50 = pct(ms, 50), p95 = pct(ms, 95);
    console.info(`회수 전파 시간(회수 호출 시작 → 다른 인스턴스의 표 반영) n=${ms.length} p50=${p50.toFixed(1)}ms p95=${p95.toFixed(1)}ms max=${ms.at(-1)!.toFixed(1)}ms`);
    expect(p95).toBeLessThan(5_000); // 넉넉한 상한 — 측정값은 보고에
  });

  it('[ARCH-13.6][F-1242] 사용 기한을 과거로 바꾼 직후 A가 먼저 회수 — B의 다음 요청은 DB를 읽지 않고 SESSION_EXPIRED(회수 트랜잭션이 정한 이유) · 수동 회수는 그대로 SESSION_REVOKED', async () => {
    const id = await addUser(pg.db, { id: 'until-race' });
    const c = (await A.login(id, PW)).cookie!, c2 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200); // B는 이 세션을 기억한다(그때의 사용 기한 = 없음)
    const before = (await userRow(pg.db, id)).sessRev;
    await pg.pool.query("update iam.users set until = '2000-01-01' where id = $1", [id]);
    const heard = B.heard(id, before + 1);
    expect((await A.me(c2)).body).toEqual(SESSION_EXPIRED); // A가 기한 지남을 보고 회수
    await heard;
    const { result, hits } = await B.dbHits(() => B.me(c));
    expect(result.body).toEqual(SESSION_EXPIRED);
    expect(hits).toBe(0);
    // 기한을 되돌린 뒤 사람이 시킨 회수는 회수로 답한다
    await pg.pool.query('update iam.users set until = null where id = $1', [id]);
    const c3 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c3)).status).toBe(200);
    const r1 = (await userRow(pg.db, id)).sessRev;
    const heard2 = B.heard(id, r1 + 1);
    await A.sessions.revokeAll(id);
    await heard2;
    expect((await B.me(c3)).body).toEqual(SESSION_REVOKED);
  });

  it('[ARCH-13.6] 회수한 인스턴스 자신과, 그 세션을 본 적 없는 인스턴스도 401(DB 검사)', async () => {
    const id = await addUser(pg.db, { id: 'unseen' });
    const c = (await A.login(id, PW)).cookie!;
    await A.sessions.revokeAll(id);
    const b = await B.dbHits(() => B.me(c)); // B는 이 세션을 처음 본다 — 표로는 모르니 DB로 확인
    expect(b.result.status).toBe(401);
    expect(b.result.body).toEqual(SESSION_EXPIRED); // 처음 보는 세션 — 행이 없으면 만료(판정 ① 한계 — F-176)
    expect(b.hits).toBeGreaterThan(0);
    expect((await A.me(c)).status).toBe(401);
    expect(await sessionCount(pg.db, id)).toBe(0);
  });

  it('[ARCH-13.6] 두 인스턴스에서 동시에 회수 20번 → rev가 정확히 20 오르고 두 표가 같은 값에 닿는다', async () => {
    const id = await addUser(pg.db, { id: 'race' });
    const revs = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? A : B).sessions.revokeAll(id)));
    expect((await userRow(pg.db, id)).sessRev).toBe(20);
    expect(new Set(revs).size).toBe(20);
    await Promise.all([A.heard(id, 20), B.heard(id, 20)]);
    expect(A.revs.latest(id)).toBe(20);
    expect(B.revs.latest(id)).toBe(20);
  });

  it('[ARCH-13.6] 롤백된 변경은 다른 인스턴스에 알림이 가지 않고 세션도 계속 유효하다', async () => {
    const id = await addUser(pg.db, { id: 'rollback' }), sentinel = await addUser(pg.db, { id: 'sentinel' });
    const c = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200);
    await expect(pg.db.transaction(async (tx) => {
      await A.sessions.revokeAll(id, tx);
      throw new Error('업무 변경 실패');
    })).rejects.toThrow('업무 변경 실패');
    await A.sessions.revokeAll(sentinel); // 뒤에 커밋한 표지 — 알림은 커밋 순서대로 온다
    await B.heard(sentinel, 1);
    expect(B.revs.latest(id)).toBe(0); // 앞선 것이 오지 않았다 = 영영 오지 않는다
    expect((await userRow(pg.db, id)).sessRev).toBe(0);
    expect((await B.me(c)).status).toBe(200);
    expect((await A.me(c)).status).toBe(200);
  });

  it('[ARCH-13.6] 지어낸 NOTIFY로는 다른 사람의 세션을 끊지 못한다 — 표에는 DB에서 확인한 rev만 들어간다', async () => {
    const id = await addUser(pg.db, { id: 'forged' }), sentinel = await addUser(pg.db, { id: 'forged-sentinel' });
    const c = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200);
    // NOTIFY는 권한 없이 보낼 수 있다 — 실제 rev는 0인데 999로 올랐다고 알린다
    await pg.pool.query('select pg_notify($1, $2)', ['iam_sess_rev', JSON.stringify({ userId: id, rev: 999 })]);
    await A.sessions.revokeAll(sentinel); // 뒤에 커밋한 표지 — 수신 연결은 알림을 차례로 처리한다
    await Promise.all([A.heard(sentinel, 1), B.heard(sentinel, 1)]);
    expect(B.revs.latest(id)).toBe(0);
    expect(A.revs.latest(id)).toBe(0);
    expect(B.revs.status().ignored).toBeGreaterThan(0);
    const { result, hits } = await B.dbHits(() => B.me(c));
    expect(result.status).toBe(200); // 세션은 계속 유효
    expect(hits).toBeGreaterThan(0);
    expect((await A.me(c)).status).toBe(200);
  });

  it('[ARCH-13.6] 지어낸 NOTIFY와 확인 질의 실패(수신 연결 끊김)가 겹쳐도 멀쩡한 세션은 200 — 다시 붙은 뒤 표는 DB 값과 같다', async () => {
    await bListening();
    const id = await addUser(pg.db, { id: 'forged-cut' });
    const c = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200); // B가 이 세션을 처리해 봤다(빠른 거부 대상)
    expect(B.revs.latest(id)).toBe(0);
    const lostAt = B.revs.status().reconnects;
    const trappedAt = proxy.trapped;

    // B의 수신 연결이 확인 질의를 보내는 순간 끊는다 — 질의는 서버에 닿지 않고 오류로 끝난다
    proxy.trapConfirm('cut');
    await pg.pool.query('select pg_notify($1, $2)', ['iam_sess_rev', JSON.stringify({ userId: id, rev: 999 })]);
    await until(() => B.revs.status().reconnects > lostAt, 'B 수신 연결 끊김(확인 질의 실패)');
    expect(proxy.trapped).toBe(trappedAt + 1);

    // 다시 붙기 전: 지어낸 rev는 표에 들어가지 않았다 — 세션은 DB 검사로 200
    expect(B.revs.latest(id)).toBe(0);
    const gap = await B.dbHits(() => B.me(c));
    expect(gap.result.status).toBe(200);
    expect(gap.hits).toBeGreaterThan(0);

    // 다시 붙은 뒤: 표 = DB 값, 세션은 계속 200
    proxy.allow();
    await until(() => B.revs.status().state === 'listening', 'B 수신 연결 다시 붙음');
    expect(B.revs.latest(id)).toBe((await userRow(pg.db, id)).sessRev);
    expect((await B.me(c)).status).toBe(200);
    expect((await A.me(c)).status).toBe(200);

    // 그 뒤의 진짜 회수는 그대로 전파된다(빠른 거부가 되살아났다)
    const heard = B.heard(id, 1);
    expect(await A.sessions.revokeAll(id)).toBe(1);
    await heard;
    const after = await B.dbHits(() => B.me(c));
    expect(after.result.status).toBe(401);
    expect(after.hits).toBe(0);
  });

  it('[ARCH-13.6] 지어낸 NOTIFY의 확인 질의에 응답이 없어도(시간 초과) 멀쩡한 세션은 200 — 다시 붙은 뒤 표는 DB 값과 같다', async () => {
    await bListening();
    const id = await addUser(pg.db, { id: 'forged-hang' });
    const c = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200);
    const lostAt = B.revs.status().reconnects;
    const trappedAt = proxy.trapped;

    // B의 수신 연결이 보내는 확인 질의를 서버에 전하지 않는다 — 응답 상한(5초)이 지나야 끝난다
    proxy.trapConfirm('swallow');
    await pg.pool.query('select pg_notify($1, $2)', ['iam_sess_rev', JSON.stringify({ userId: id, rev: 999 })]);
    await until(() => B.revs.latest(id) !== 0 || B.revs.status().reconnects > lostAt, 'B의 확인 질의 시간 초과', 40_000);
    expect(proxy.trapped).toBe(trappedAt + 1);
    expect(B.revs.latest(id)).toBe(0); // 시간 초과가 나도 지어낸 rev를 받아들이지 않는다
    expect((await B.me(c)).status).toBe(200);

    // 응답 없는 연결은 버리고 다시 붙는다 — 다시 읽은 뒤 표 = DB 값
    await until(() => B.revs.status().state === 'listening', 'B 수신 연결 다시 붙음');
    expect(B.revs.latest(id)).toBe((await userRow(pg.db, id)).sessRev);
    expect((await B.me(c)).status).toBe(200);
    expect((await A.me(c)).status).toBe(200);
  });

  it('[ARCH-13.6] readyz가 수신 연결 상태를 한 줄로 알린다 — 사용자 정보는 싣지 않는다', async () => {
    const r = await A.call('GET', '/readyz');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, db: 'up', sessRev: 'listening' });
    expect((await A.call('GET', '/healthz')).body).toEqual({ ok: true }); // 살아 있음 확인은 그대로
  });

  it('[ARCH-13.6] 수신 연결이 끊긴 동안 회수해도 다시 붙기 전 · 뒤 모두 401 — 통과시키는 창이 없다', async () => {
    const id = await addUser(pg.db, { id: 'gap' });
    const c1 = (await A.login(id, PW)).cookie!;
    const c2 = (await A.login(id, PW)).cookie!; // 다른 기기의 세션(쿠키를 싣지 않고 로그인)
    expect((await B.me(c1)).status).toBe(200);
    expect((await B.me(c2)).status).toBe(200);
    const before = (await userRow(pg.db, id)).sessRev;

    // 1) B의 수신 연결을 강제로 끊고, 다시 붙지 못하게 막는다
    proxy.cutListeners();
    await until(() => B.revs.status().state === 'reconnecting', 'B 수신 연결 끊김 감지');
    expect(proxy.listenerCount).toBe(0);
    const lostAt = B.revs.status().reconnects;

    // 2) 끊긴 동안 A에서 회수 — B는 알림을 받지 못한다
    expect(await A.sessions.revokeAll(id)).toBe(before + 1);
    expect(B.revs.status().state).toBe('reconnecting');
    expect(B.revs.isRevoked(id, before)).toBe(false); // B의 표는 모른다
    expect((await B.call('GET', '/readyz')).body).toEqual({ ok: true, db: 'up', sessRev: 'reconnecting' }); // 수신 끊김은 준비 실패가 아니다

    // 3) 다시 붙기 전: 다시 붙기를 시도했다가 실패하는 동안에도 B의 요청은 DB 검사로 401
    await until(() => B.revs.status().reconnects > lostAt, 'B가 다시 붙기를 시도했다가 실패');
    expect(B.revs.status().lastError).toBeTruthy();
    const gap = await B.dbHits(() => B.me(c1));
    expect(gap.result.status).toBe(401);
    // 본 세션이어도 알림을 못 받았고 행이 없으면 만료 — 지운 뒤의 rev로 삭제 원인을 짐작하지 않는다(판정 ① · TPF138-05). 핵심은 401(통과 창 없음)
    expect(gap.result.body).toEqual(SESSION_EXPIRED);
    expect(gap.hits).toBeGreaterThan(0);
    expect(B.revs.status().state).toBe('reconnecting');

    // 4) 다시 붙으면 LISTEN 뒤 DB에서 다시 읽어 놓친 회수를 메운다
    proxy.allow();
    await until(() => B.revs.status().state === 'listening', 'B 수신 연결 다시 붙음');
    expect(B.revs.status().lastError).toBeNull();
    expect(B.revs.isRevoked(id, before)).toBe(true);

    // 5) 다시 붙은 뒤: 끊긴 동안 한 번도 보이지 않았던 세션(c2)도 DB를 읽지 않고 401
    const after = await B.dbHits(() => B.me(c2));
    expect(after.result.status).toBe(401);
    expect(after.result.body).toEqual(SESSION_REVOKED);
    expect(after.hits).toBe(0);
    expect((await B.me(c1)).status).toBe(401);
    expect((await B.call('GET', '/readyz')).body).toEqual({ ok: true, db: 'up', sessRev: 'listening' });

    // 6) 다시 붙은 연결로 새 알림도 온다
    const c3 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c3)).status).toBe(200);
    const heard = B.heard(id, before + 2);
    await A.sessions.revokeAll(id);
    await heard;
    expect((await B.me(c3)).status).toBe(401);
  });

  it('[ARCH-13.6] (TP104-23) B의 표가 DB보다 앞선 채 다시 붙어, 다시 읽은 스냅샷(3) 바로 뒤에 A의 회수(4) 알림이 도착해도 — B의 표 = 4 · 구독자 통지 1', async () => {
    const { id, got, cookie: c3 } = await revokedDuringResync('ahead', 3);
    expect(B.revs.latest(id)).toBe(4);
    expect(got).toEqual([{ userId: id, rev: 4, why: 'SESSION_REVOKED' }]); // (F-1242 — 확인한 DB 상태가 정상 = 사람이 시킨 회수) 9 → 3 → 4가 아니라, 확인한 값 4를 한 번

    // 회수된 세션(rev 3)은 DB를 읽지 않고 401, 새 세션(rev 4)은 200 — 앞선 표로 생긴 거짓 거부도 풀렸다
    const after = await B.dbHits(() => B.me(c3));
    expect(after.result.status).toBe(401);
    expect(after.hits).toBe(0);
    const c4 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c4)).status).toBe(200);
    expect((await B.me(c4)).status).toBe(200); // B가 아는 세션이 된 뒤에도 그대로 — 표가 DB를 앞서지 않는다
    expect((await B.call('GET', '/readyz')).body).toEqual({ ok: true, db: 'up', sessRev: 'listening' });
  });

  it('[ARCH-13.6] (TP104-27) B의 표 9 · 다시 읽은 스냅샷 8 · 그 뒤 A의 회수 9 — 값이 B의 옛 표와 같아도 구독자는 그 회수를 통지받는다(표 9 · 통지 [9])', async () => {
    const { id, got, cookie: c8 } = await revokedDuringResync('ahead-same', 8);
    expect(B.revs.latest(id)).toBe(9);
    expect(got).toEqual([{ userId: id, rev: 9, why: 'SESSION_REVOKED' }]); // rev 8 세션을 끝내는 진짜 회수다 — ‘옛 표와 같다’고 넘기지 않는다

    // 회수된 세션(rev 8)은 DB를 읽지 않고 401, 새 세션(rev 9)은 200
    const after = await B.dbHits(() => B.me(c8));
    expect(after.result.status).toBe(401);
    expect(after.hits).toBe(0);
    const c9 = (await A.login(id, PW)).cookie!;
    expect((await B.me(c9)).status).toBe(200);
    expect((await B.me(c9)).status).toBe(200);
    expect((await B.call('GET', '/readyz')).body).toEqual({ ok: true, db: 'up', sessRev: 'listening' });
  });

  it('[ARCH-13.6] DB 연결이 모두 끊기면 readyz는 503이고 세션 요청은 통과하지 않는다(닫는 쪽으로 실패) — 돌아오면 다시 된다', async () => {
    const id = await addUser(pg.db, { id: 'outage' });
    const c = (await A.login(id, PW)).cookie!;
    expect((await B.me(c)).status).toBe(200);

    proxy.cutAll();
    await until(() => B.revs.status().state === 'reconnecting', 'B 수신 연결 끊김 감지');
    const down = await B.call('GET', '/readyz');
    expect(down.status).toBe(503);
    expect(down.headers['x-request-id']).toBeTruthy();
    expect(down.body).toEqual({ ...apiError('SERVER_UNAVAILABLE'), requestId: down.headers['x-request-id'] }); // 5xx 본문 요청 ID = 머리(TP116F-01)
    expect((await B.call('GET', '/healthz')).body).toEqual({ ok: true });
    const blind = await B.me(c); // 유효한 세션이지만 DB로 확인할 수 없다 — 메모리만 믿고 통과시키지 않는다
    expect(blind.status).toBe(500);
    expect((await A.me(c)).status).toBe(200); // 다른 인스턴스는 영향 없음

    proxy.allow();
    await until(() => B.revs.status().state === 'listening', 'B 수신 연결 다시 붙음');
    expect((await B.call('GET', '/readyz')).body).toEqual({ ok: true, db: 'up', sessRev: 'listening' });
    expect((await B.me(c)).status).toBe(200);
  });
});
