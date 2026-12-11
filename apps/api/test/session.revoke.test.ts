import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/node-postgres';
import { schema, type Db } from '@neodb/db';
import { SessionService } from '../src/auth/session.service.js';
import { SessRevListener } from '../src/common/sess-rev.listener.js';

// T-P1-04 — 회수(sess_rev 증가)가 DB에 보내는 문장을 본다: 한 트랜잭션 · DB 안에서 +1 · 같은 트랜잭션의 pg_notify.
// 실제 동시성 · 커밋/롤백 전달은 통합 시험(test/integration/session.revoke.test.ts)이 확인한다.

/** 보낸 문장을 적어 두는 가짜 pg 연결 — 풀이 아니라 연결 하나처럼 굴어 begin · commit도 그대로 보인다 */
class Recorder {
  log: Array<{ text: string; params: unknown[] }> = [];
  constructor(private readonly reply: (text: string) => unknown[][]) {}
  async query(q: string | { text: string }, params: unknown[] = []) {
    const text = typeof q === 'string' ? q : q.text;
    this.log.push({ text, params });
    return { rows: this.reply(text), rowCount: 0, fields: [] };
  }
}

function setup(reply: (text: string) => unknown[][]) {
  const rec = new Recorder(reply);
  const db = drizzle(rec as never, { schema }) as unknown as Db;
  const revs = new SessRevListener(async () => { throw new Error('이 시험은 수신 연결을 쓰지 않는다'); });
  const svc = new SessionService(db, revs);
  const at = (re: RegExp) => rec.log.findIndex((q) => re.test(q.text));
  return { rec, db, svc, revs, at };
}

describe('SessionService.revokeAll — 보내는 문장', () => {
  it('[ARCH-13.6] 한 트랜잭션 안에서 sess_rev를 DB가 +1 하고(읽고 쓰기 아님) 같은 트랜잭션으로 pg_notify 한 뒤 세션을 지운다', async () => {
    const { rec, svc, revs, at } = setup((text) => (/returning/i.test(text) ? [['8']] : []));
    const rev = await svc.revokeAll('kim');
    expect(rev).toBe(8);

    const texts = rec.log.map((q) => q.text.toLowerCase());
    expect(texts[0]).toBe('begin');
    expect(texts.at(-1)).toBe('commit');

    const upd = rec.log[at(/^update "iam"\."users"/i)]!;
    expect(upd.text).toMatch(/set "sess_rev" = \S*"sess_rev" \+ 1 /i);
    expect(upd.text).toMatch(/returning "sess_rev"/i);
    expect(upd.params).toEqual(['kim']); // 앱이 계산한 rev 값은 보내지 않는다
    // 증가 전에 sess_rev를 읽어 오는 문장이 없다
    expect(texts.filter((t) => t.startsWith('select') && t.includes('sess_rev') && !t.includes('pg_notify'))).toEqual([]);

    const ntf = rec.log[at(/pg_notify/i)]!;
    expect(ntf.params).toEqual(['iam_sess_rev', '{"userId":"kim","rev":8}']);

    const del = rec.log[at(/^delete from "iam"\."sessions"/i)]!;
    expect(del.params).toEqual(['kim']);
    // 순서: begin < 증가 < 알림 < 세션 삭제 < commit
    const order = [at(/^begin$/i), at(/^update "iam"\."users"/i), at(/pg_notify/i), at(/^delete from "iam"\."sessions"/i), at(/^commit$/i)];
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // 커밋 확인 전에는 이 프로세스의 표를 올리지 않는다(알림이 와야 오른다) — 롤백되면 표만 앞서 가 멀쩡한 세션을 거부하게 된다
    expect(revs.latest('kim')).toBeUndefined();
  });

  it('[ARCH-13.6] 없는 사용자를 회수하면 null — 알림도 세션 삭제도 보내지 않는다', async () => {
    const { svc, at } = setup(() => []);
    expect(await svc.revokeAll('ghost')).toBeNull();
    expect(at(/pg_notify/i)).toBe(-1);
    expect(at(/^delete from "iam"\."sessions"/i)).toBe(-1);
  });

  it('[ARCH-13.6] 바깥 트랜잭션을 넘기면 그 안에서 실행한다 — 업무 변경과 함께 커밋 · 롤백(자기 begin · savepoint 없음)', async () => {
    const { rec, db, svc, at } = setup((text) => (/returning/i.test(text) ? [['3']] : []));
    const rev = await db.transaction(async (tx) => svc.revokeAll('kim', tx));
    expect(rev).toBe(3);
    const texts = rec.log.map((q) => q.text.toLowerCase());
    expect(texts.filter((t) => t === 'begin')).toHaveLength(1);
    expect(texts.filter((t) => t.includes('savepoint'))).toEqual([]);
    expect(at(/^begin$/i)).toBeLessThan(at(/pg_notify/i));
    expect(at(/pg_notify/i)).toBeLessThan(at(/^commit$/i));
  });
});

describe('SessionService.revokeExpired — 상태 기반 회수(중지 · 기한 지남)가 보내는 문장', () => {
  /** 대상 조회에는 kim(rev 3) 한 명, 조건부 UPDATE의 returning에는 bumped를 돌려준다 */
  const sweep = (bumped: unknown[][]) => setup((text) => {
    if (/^select /i.test(text) && /from "iam"\."users"/i.test(text)) return [['kim', '3', 'active', '2020-01-31']];
    if (/returning/i.test(text)) return bumped;
    return [];
  });

  it('[ARCH-13.6] 대상을 고른 뒤 사용자마다 조건부 UPDATE로 올린다 — 본 rev 그대로이고 지금도 중지 · 기한 지남일 때만', async () => {
    const { rec, svc, at } = sweep([['4']]);
    expect(await svc.revokeExpired('2026-12-02')).toEqual(['kim']);

    // 대상: 중지이거나 기한이 지났고 세션이 남아 있는 사용자 — 그때의 rev를 함께 읽는다
    const sel = rec.log[at(/^select .* from "iam"\."users"/i)]!;
    expect(sel.text).toMatch(/"sess_rev"/i);
    expect(sel.text).toMatch(/exists \(select 1 from "iam"\."sessions"/i);
    expect(sel.params).toEqual(['stopped', '2026-12-02']);

    // 회수: 사용자 행을 잠그는 UPDATE가 조건을 다시 본다(본 rev · 지금 상태 · 기한) — 읽고 나서 무조건 올리지 않는다
    const upd = rec.log[at(/^update "iam"\."users"/i)]!;
    expect(upd.text).toMatch(/set "sess_rev" = \S*"sess_rev" \+ 1 /i);
    expect(upd.text).toMatch(/"id" = \$1 and \S*"sess_rev" = \$2 and \(\S*"status" = \$3 or \S*"until" < \$4\)/i);
    expect(upd.params).toEqual(['kim', 3, 'stopped', '2026-12-02']);
    expect(rec.log[at(/pg_notify/i)]!.params).toEqual(['iam_sess_rev', '{"userId":"kim","rev":4}']);
    expect(rec.log[at(/^delete from "iam"\."sessions"/i)]!.params).toEqual(['kim']);
    // 순서: 대상 조회 < begin < 조건부 증가 < 알림 < 세션 삭제 < commit
    const order = [at(/^select .* from "iam"\."users"/i), at(/^begin$/i), at(/^update "iam"\."users"/i), at(/pg_notify/i), at(/^delete from "iam"\."sessions"/i), at(/^commit$/i)];
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('[ARCH-13.6] 그 사이 조건이 바뀌었으면(조건부 UPDATE 0행) 알림도 세션 삭제도 없고, 회수한 사용자로 세지 않는다', async () => {
    const { svc, at } = sweep([]);
    expect(await svc.revokeExpired('2026-12-02')).toEqual([]);
    expect(at(/^update "iam"\."users"/i)).toBeGreaterThan(-1);
    expect(at(/pg_notify/i)).toBe(-1);
    expect(at(/^delete from "iam"\."sessions"/i)).toBe(-1);
  });
});
