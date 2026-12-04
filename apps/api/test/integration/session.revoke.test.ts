import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { SessionService } from '../../src/auth/session.service.js';
import { SessRevListener } from '../../src/common/sess-rev.listener.js';
import { appUrl } from './api.js';
import { Ear } from './ear.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P1-04 통합 — 회수(sess_rev 증가)의 DB 동작: 원자적 증가 · 같은 트랜잭션의 NOTIFY(커밋될 때만) · 롤백 (설계 §13.6)
describe('통합: 세션 회수 — 원자적 증가와 알림', () => {
  let pg: TestPg;
  let ear: Ear;
  let svc: SessionService;
  let n = 0;

  const newUser = async () => {
    const id = `rv-${++n}`;
    await pg.db.insert(schema.users).values({ id, name: `회수 시험 ${n}`, mail: `${id}@example.test` });
    return id;
  };
  const revOf = async (id: string) => (await pg.db.select({ rev: schema.users.sessRev }).from(schema.users).where(eq(schema.users.id, id)))[0]!.rev;
  const sessionsOf = async (id: string) => (await pg.db.select({ id: schema.sessions.id }).from(schema.sessions).where(eq(schema.sessions.userId, id))).length;

  beforeAll(async () => {
    pg = await startMigratedPg();
    ear = await Ear.open(appUrl(pg));
    // 수신기는 시작하지 않는다 — 이 파일은 보내는 쪽(DB 동작)만 본다
    svc = new SessionService(pg.db, new SessRevListener(async () => { throw new Error('수신 안 함'); }));
  });
  afterAll(async () => { await ear?.close(); await pg?.stop(); });

  it('[ARCH-13.6] 동시 회수 두 번이면 rev가 2 오른다 — 20번이면 20(증가가 하나로 합쳐지지 않는다)', async () => {
    const id = await newUser();
    // 풀의 연결을 미리 열어 두 회수가 정말 같은 때에 나가게 한다(연결 여는 시간 때문에 차례로 실행되지 않게)
    await Promise.all(Array.from({ length: 4 }, () => pg.pool.query('select 1')));
    const two = await Promise.all([svc.revokeAll(id), svc.revokeAll(id)]);
    expect(await revOf(id)).toBe(2);

    const many = await Promise.all(Array.from({ length: 20 }, () => svc.revokeAll(id)));
    expect(await revOf(id)).toBe(22);
    expect([...two].sort()).toEqual([1, 2]);
    expect(new Set(many).size).toBe(20); // 돌려준 rev가 모두 다르다
    await ear.waitFor((e) => e.userId === id && e.rev === 22);
    expect(ear.of(id).map((e) => e.rev).sort((a, b) => a - b)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
  });

  it('[ARCH-13.6] 회수가 커밋되면 LISTEN 중인 다른 연결이 {userId, rev}를 받고, 그 사용자의 세션 행만 지워진다', async () => {
    const id = await newUser(), other = await newUser();
    await svc.create(id, 0); await svc.create(id, 0);
    const keep = await svc.create(other, 0);
    const rev = await svc.revokeAll(id);
    expect(rev).toBe(1);
    expect(await ear.waitFor((e) => e.userId === id)).toEqual({ userId: id, rev: 1 });
    expect(await sessionsOf(id)).toBe(0);
    expect(await sessionsOf(other)).toBe(1);
    expect(await svc.resolve(keep)).toMatchObject({ session: { actor: { id: other } } });
  });

  it('[ARCH-13.6] 롤백된 회수는 rev도 세션도 그대로이고 알림이 가지 않는다', async () => {
    const id = await newUser(), sentinel = await newUser();
    const token = await svc.create(id, 0);
    await expect(pg.db.transaction(async (tx) => {
      expect(await svc.revokeAll(id, tx)).toBe(1); // 트랜잭션 안에서는 올랐다
      throw new Error('업무 변경 실패');
    })).rejects.toThrow('업무 변경 실패');

    // 알림은 커밋 순서대로 온다 — 뒤에 커밋한 표지가 도착했는데 앞의 것이 없으면 영영 오지 않는다(기다림 없이 판정)
    await svc.revokeAll(sentinel);
    await ear.waitFor((e) => e.userId === sentinel);
    expect(ear.of(id)).toEqual([]);
    expect(await revOf(id)).toBe(0);
    expect(await sessionsOf(id)).toBe(1);
    expect(await svc.resolve(token)).toMatchObject({ session: { actor: { id } } }); // 옛 세션은 계속 유효
  });

  it('[ARCH-13.6] 없는 사용자를 회수하면 null이고 알림이 없다', async () => {
    const sentinel = await newUser();
    expect(await svc.revokeAll('no-such-user')).toBeNull();
    await svc.revokeAll(sentinel);
    await ear.waitFor((e) => e.userId === sentinel);
    expect(ear.of('no-such-user')).toEqual([]);
  });
});
