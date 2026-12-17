// 통합(T4) — T-P4-303 만료 · 메일. 앱 계정(neodb_app)으로 돌린다. 시각은 주입한 시계(시험용 경로 없음).
// 사용 기한 만료(처음 1 · 다시 0 · 연장 뒤 다시 1 + sess_rev + NOTIFY + 세션 행 삭제 + 감사), 관리 변경 7일 자동 취소(감사 · 알림),
// 만료 예정 알림(한 번), 메일 줄(결재선 담당자만 · 확인 요청 · 꺼짐 · 다시 전달 한 통), 발송(보냄 · 재시도 지수 · 실패 목록 · 비밀번호 가림 · 중지된 받는 사람).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import nodemailer from 'nodemailer';
import pg from 'pg';
import { createDb, writeOutbox, type Db } from '@neodb/db';
import { EXPIRY_JOBS, MAIL_RETRY, SESS_REV_CHANNEL, USER_EXPIRED_AUDIT_ACT, breakGlassOutbox, mailBizKey } from '@neodb/domain';
import { startRolePg, type RolePg } from '../../../api/test/integration/pg.js';
import { dispatchOutbox } from '../../src/jobs/outbox.js';
import { ADMIN_REQUEST_EXPIRED_AUDIT_ACT, createExpiryJobs, endDelegations, expireAdminRequests, expireUsers, noticeExpiry } from '../../src/jobs/expiry.js';
import { createMailHandlers, MAIL_WAKE_CHANNEL } from '../../src/notify/mail.js';
import { sendQueuedMails, smtpTransport, type MailMessage, type TransportFactory } from '../../src/notify/mail-send.js';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
let rpg: RolePg;
let owner: { db: Db; pool: pg.Pool };
let app: { db: Db; pool: pg.Pool };
let ear: pg.Client;
const signals: Array<{ channel: string; payload: string }> = [];
const sql = (q: string, p: unknown[] = []) => owner.pool.query(q, p);
const one = async <T>(q: string, p: unknown[] = []) => (await sql(q, p)).rows[0] as T;
const until = async (cond: () => boolean, ms = 10_000) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw new Error('신호가 시간 안에 오지 않았습니다'); await new Promise((r) => setTimeout(r, 30)); }
};
const at = (iso: string) => new Date(iso);

const USERS: Array<[string, string[], string?]> = [
  ['tmod', ['modeler']], ['tda', ['da']], ['tda2', ['da']], ['town', ['owner']], ['tadm', ['admin']], ['tstop', ['da'], 'stopped'], ['texp', ['modeler']], ['tsoon', ['modeler']],
];

beforeAll(async () => {
  rpg = await startRolePg();
  owner = createDb(rpg.uri('neodb_owner'), 2);
  await migrate(owner.db, { migrationsFolder: `${root}packages/db/migrations` });
  app = createDb(rpg.uri('neodb_app'), 4);
  for (const [id, roles, status] of USERS) {
    await sql('insert into iam.users (id, name, mail, status) values ($1, $2, $3, $4)', [id, `시험 ${id}`, `${id}@neodb.test`, status ?? 'active']);
    for (const r of roles) await sql('insert into iam.user_roles (user_id, role) values ($1, $2)', [id, r]);
    await sql("insert into iam.user_systems (user_id, system_code) values ($1, 'ERP') on conflict do nothing", [id]).catch(() => undefined);
  }
  ear = new pg.Client({ connectionString: rpg.uri('neodb_app') });
  await ear.connect();
  ear.on('notification', (m) => signals.push({ channel: m.channel, payload: m.payload ?? '' }));
  for (const c of [SESS_REV_CHANNEL, MAIL_WAKE_CHANNEL]) await ear.query(`listen ${c}`);
}, 300_000);
afterAll(async () => {
  await ear?.end();
  await Promise.all([owner?.pool.end(), app?.pool.end()]);
  await rpg?.container.stop();
});

describe('[BH-_shell-060] 사용 기한 만료(iam.users_expire) — 날짜 규칙 한 곳(domain USERS_EXPIRE_WHERE)', () => {
  it('[BH-_shell-060] 처음 1건 · 같은 날 다시 0건 · 다음 날도 0건 — sess_rev + 1, NOTIFY(api 본문 모양), 세션 행 삭제, 감사 ‘사용 기한 만료’', async () => {
    await sql("update iam.users set until = '2026-01-10' where id = 'texp'");
    await sql("insert into iam.sessions (id, user_id, rev, expires_at) values ('h-texp', 'texp', 0, now() + interval '1 hour')");
    // 1월 10일까지 쓸 수 있다 — 10일(KST) 23:59에는 아직 아님
    expect(await expireUsers(app.db, at('2026-01-10T14:59:00Z'))).toBe(0);
    // 11일 00:05(KST) = 10일 15:05Z → 지남
    expect(await expireUsers(app.db, at('2026-01-10T15:05:00Z'))).toBe(1);
    const u = await one<{ sess_rev: string; expired_at: Date }>("select sess_rev, expired_at from iam.users where id = 'texp'");
    expect(Number(u.sess_rev)).toBe(1);
    expect(u.expired_at.toISOString()).toBe('2026-01-10T15:05:00.000Z');
    await until(() => signals.some((s) => s.channel === SESS_REV_CHANNEL && s.payload.includes('texp')));
    expect(JSON.parse(signals.find((s) => s.channel === SESS_REV_CHANNEL)!.payload)).toEqual({ userId: 'texp', rev: 1 });
    expect(Number((await one<{ n: string }>("select count(*) n from iam.sessions where user_id = 'texp'")).n)).toBe(0);
    const a = await one<{ act: string; kind: string; target: string; actor_id: string | null }>("select act, kind, target, actor_id from audit.events where act = $1", [USER_EXPIRED_AUDIT_ACT]);
    expect(a).toMatchObject({ act: '사용 기한 만료', kind: 'admin', target: '시험 texp(texp)', actor_id: null });
    expect(await expireUsers(app.db, at('2026-01-10T16:00:00Z'))).toBe(0);
    expect(await expireUsers(app.db, at('2026-01-12T00:00:00Z'))).toBe(0);
    expect(Number((await one<{ sess_rev: string }>("select sess_rev from iam.users where id = 'texp'")).sess_rev)).toBe(1);
  });

  it('[BH-_shell-060] 기한을 늘린 뒤 다시 지나면 다시 1건(sess_rev 2) — 늘린 기한 안에서는 0건', async () => {
    await sql("update iam.users set until = '2026-01-20' where id = 'texp'");
    expect(await expireUsers(app.db, at('2026-01-15T00:00:00Z'))).toBe(0);
    expect(await expireUsers(app.db, at('2026-01-20T15:05:00Z'))).toBe(1);
    expect(Number((await one<{ sess_rev: string }>("select sess_rev from iam.users where id = 'texp'")).sess_rev)).toBe(2);
    expect(await expireUsers(app.db, at('2026-01-20T15:10:00Z'))).toBe(0);
    expect(Number((await one<{ n: string }>('select count(*) n from audit.events where act = $1', [USER_EXPIRED_AUDIT_ACT])).n)).toBe(2);
  });

  it('[BH-_shell-060] 두 실행이 겹쳐도 한 번만 처리한다', async () => {
    await sql("update iam.users set until = '2026-02-01', expired_at = null where id = 'tsoon'");
    const r = await Promise.all([expireUsers(app.db, at('2026-02-02T00:00:00Z')), expireUsers(app.db, at('2026-02-02T00:00:00Z'))]);
    expect(r.sort()).toEqual([0, 1]);
    await sql("update iam.users set until = null, expired_at = null where id = 'tsoon'");
  });
});

describe('[BH-approvals-147] [S-11] 관리 변경 확인 7일 자동 취소(org.admin_requests_expire)', () => {
  const req = async (no: string, until: string, target: string) => (await one<{ id: string }>(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, created_at, until)
    values ($1, 'role_grant', 'tadm', $3, '역할 부여 — DA', '업무 변경', '{"roles":["modeler"]}', '{"roles":["modeler","da"]}', $2::timestamptz - interval '7 days', $2::timestamptz) returning id`, [no, until, target])).id;
  it('[BH-approvals-147] [S-11] 기한이 지난 대기 요청만 expired — 감사 · 신청자 알림, 다시 돌리면 0건', async () => {
    const due = await req('AR-0901', '2026-03-01T05:00:00Z', 'tmod');
    const live = await req('AR-0902', '2026-03-09T05:00:00Z', 'tsoon');
    expect(await expireAdminRequests(app.db, at('2026-03-01T04:59:59Z'))).toBe(0);
    expect(await expireAdminRequests(app.db, at('2026-03-01T05:00:00Z'))).toBe(1);
    expect(await one('select status, decided_by, rev from org.admin_requests where id = $1', [due])).toEqual({ status: 'expired', decided_by: null, rev: 2 });
    expect((await one<{ status: string }>('select status from org.admin_requests where id = $1', [live])).status).toBe('wait');
    expect(await one('select act, kind, target from audit.events where act = $1', [ADMIN_REQUEST_EXPIRED_AUDIT_ACT])).toEqual({ act: '관리 변경 확인 자동 취소', kind: 'admin', target: 'AR-0901 역할 부여 — DA' });
    const n = (await sql('select user_id, kind, title, href from notify.notifications where event_key like $1', [`admin-req:${due}:expired%`])).rows;
    expect(n).toEqual([{ user_id: 'tadm', kind: 'res', title: 'AR-0901 자동 취소 — 확인 기한 지남', href: '/approvals?box=confirm&ar=AR-0901' }]);
    expect(await expireAdminRequests(app.db, at('2026-03-02T00:00:00Z'))).toBe(0);
  });
});

describe('만료 예정 알림 · 위임 끝 자리', () => {
  it('[R-09] 사용 기한 만료 예고 — 남은 7일이면 7일 단계 한 번 — 다시 돌려도 · 다음 날도 같은 단계는 다시 없음, 1일 단계는 또 한 번', async () => {
    await sql("update iam.users set until = '2026-04-08', expired_at = null where id = 'tsoon'");
    expect(await noticeExpiry(app.db, at('2026-04-01T00:00:00Z'))).toBe(1);
    expect(await noticeExpiry(app.db, at('2026-04-01T06:00:00Z'))).toBe(0);
    expect(await noticeExpiry(app.db, at('2026-04-02T00:00:00Z'))).toBe(0);
    expect(await noticeExpiry(app.db, at('2026-04-07T00:00:00Z'))).toBe(1);
    const rows = (await sql("select title, kind from notify.notifications where user_id = 'tsoon' and event_key like 'expiry:user:%' order by id")).rows;
    expect(rows).toEqual([{ title: '사용 기한이 7일 뒤 끝납니다', kind: 'sys' }, { title: '사용 기한이 1일 뒤 끝납니다', kind: 'sys' }]);
    await sql("update iam.users set until = null where id = 'tsoon'");
  });
  // 위임 표(iam.delegations)는 0038(T-P4-201)로 생겼다 — 준비됨. 기간 끝 닫기는 아직 자리만(0건, worker 채우기는 followups)
  it('위임 표(T-P4-201 · 0038)가 있으면 준비됨 · 닫기는 아직 자리만 0건', async () => {
    expect(await endDelegations(app.db, new Date())).toEqual({ count: 0, ready: true });
  });
  it('정기 작업 4개 — 이름 · 주기(domain EXPIRY_JOBS · EXPIRY_JOB_CRONS)', () => {
    const jobs = createExpiryJobs({ getDb: () => app.db });
    expect(jobs.map((j) => [j.name, j.cron])).toEqual([
      [EXPIRY_JOBS.usersExpire, '5 15 * * *'], [EXPIRY_JOBS.adminRequestsExpire, '0 * * * *'], [EXPIRY_JOBS.delegationsEnd, '10 15 * * *'], [EXPIRY_JOBS.expiryNotice, '0 0 * * *'],
    ]);
  });
});

describe('[S-28] 메일 줄(outbox → notify.mails) — 결재선 담당자만', () => {
  const handlers = () => createMailHandlers({ getDb: () => app.db });
  const deliver = () => dispatchOutbox(app.pool, { handlers: handlers() });
  const put = (bizKey: string, topic: 'appr.notify' | 'org.admin_request', payload: Record<string, unknown>) => app.db.transaction((tx) => writeOutbox(tx, { bizKey, topic, payload }));
  const mails = async (like: string) => (await sql('select to_user, to_addr, topic, status from notify.mails where biz_key like $1 order by to_user', [like])).rows;
  const mailOn = () => sql("insert into org.mail (id, host, port, security, from_addr, username, password_ref) values (1, 'smtp.neodb.test', 587, 'starttls', 'neodb@neodb.test', 'neodb', 'env:SMTP_PASSWORD') on conflict (id) do update set host = excluded.host");

  it('[S-28] 메일이 꺼져 있으면 줄을 만들지 않는다(앱 알림만)', async () => {
    await sql(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, rev) values ('REQ-M0', 'dict', 'da', '{da,final}', 'tmod', '{}', 'dict:REQ-M0', '고객 용어', '신청', 1)`);
    await sql(`insert into appr.doc_history (doc_id, step, act, who, why) values ('REQ-M0', 'da', 'submit', 'tmod', '신청')`);
    await put('appr:REQ-M0:1:notify', 'appr.notify', { docId: 'REQ-M0', act: 'submit', from: null, to: 'da', rev: 1, req: 'tmod' });
    expect((await deliver()).delivered).toBe(1);
    expect(await mails('mail:appr.line:appr:REQ-M0:%')).toEqual([]);
  });

  it('[S-28] 신청 → 지금 차례 DA 둘에게만(중지 DA · 신청자 제외) · 업무 키 = 전체 참조 + 받는 사람, 다시 전달해도 한 통 · 깨우기 신호', async () => {
    await mailOn();
    signals.length = 0;
    await sql(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, rev) values ('REQ-M1', 'dict', 'da', '{da,final}', 'tmod', '{town}', 'dict:REQ-M1', '고객 용어', '신청', 1)`);
    await sql(`insert into appr.doc_history (doc_id, step, act, who, why) values ('REQ-M1', 'da', 'submit', 'tmod', '신청')`);
    await put('appr:REQ-M1:1:notify', 'appr.notify', { docId: 'REQ-M1', act: 'submit', from: null, to: 'da', rev: 1, req: 'tmod' });
    expect((await deliver()).delivered).toBe(1);
    expect(await mails('mail:appr.line:appr:REQ-M1:%')).toEqual([
      { to_user: 'tda', to_addr: 'tda@neodb.test', topic: 'appr.line', status: 'queued' },
      { to_user: 'tda2', to_addr: 'tda2@neodb.test', topic: 'appr.line', status: 'queued' },
    ]);
    expect((await one<{ biz_key: string }>("select biz_key from notify.mails where to_user = 'tda' and biz_key like '%REQ-M1%'")).biz_key).toBe(mailBizKey('appr.line', 'appr:REQ-M1:1:notify', 'tda'));
    await until(() => signals.some((s) => s.channel === MAIL_WAKE_CHANNEL));
    await sql("update outbox.events set delivered_at = null where biz_key = 'appr:REQ-M1:1:notify'");
    expect((await deliver()).delivered).toBe(1);
    expect(await mails('mail:appr.line:appr:REQ-M1:%')).toHaveLength(2);
  });

  it('[S-28] 승인(최종) → 신청자 + 앞 단계 결재자(실행한 사람 · 참조 제외)', async () => {
    await sql(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, rev, done_at) values ('REQ-M2', 'dict', 'done', '{da,final}', 'tmod', '{tda2}', 'dict:REQ-M2', '고객 용어', '신청', 3, now())`);
    await sql(`insert into appr.doc_history (doc_id, step, act, who, why, at) values ('REQ-M2', 'da', 'submit', 'tmod', '신청', now() - interval '3 min'),
      ('REQ-M2', 'da', 'approve', 'tda', '', now() - interval '2 min'), ('REQ-M2', 'final', 'approve', 'town', '', now() - interval '1 min')`);
    await put('appr:REQ-M2:3:notify', 'appr.notify', { docId: 'REQ-M2', act: 'approve', from: 'final', to: 'done', rev: 3, req: 'tmod' });
    expect((await deliver()).delivered).toBe(1);
    expect((await mails('mail:appr.line:appr:REQ-M2:%')).map((m) => m.to_user)).toEqual(['tda', 'tmod']);
  });

  it('[N-07] 관리 변경 확인 요청 → 확인할 수 있는 기관 담당자에게만(신청자 · 대상 제외) · 끝난 요청은 메일 없음', async () => {
    const id = (await one<{ id: string }>(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until)
      values ('AR-0911', 'role_grant', 'tadm', 'texp', '역할 부여 — DA', '업무 변경', '{}', '{}', now() + interval '7 days') returning id`)).id;
    await put(`org:admin_request:${id}:wait`, 'org.admin_request', { requestId: id, no: 'AR-0911', kind: 'role_grant', requester: 'tadm', title: '역할 부여 — DA' });
    expect((await deliver()).delivered).toBe(1);
    expect(await mails(`mail:admin.confirm:org:admin_request:${id}:%`)).toEqual([{ to_user: 'town', to_addr: 'town@neodb.test', topic: 'admin.confirm', status: 'queued' }]);
    const done = (await one<{ id: string }>(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until, status, decided_at)
      values ('AR-0912', 'role_grant', 'tadm', 'tda', '역할 부여', '업무', '{}', '{}', now() + interval '7 days', 'withdrawn', now()) returning id`)).id;
    await put(`org:admin_request:${done}:wait`, 'org.admin_request', { requestId: done, no: 'AR-0912', kind: 'role_grant', requester: 'tadm', title: '역할 부여' });
    expect((await deliver()).delivered).toBe(1);
    expect(await mails(`mail:admin.confirm:org:admin_request:${done}:%`)).toEqual([]);
  });
});

describe('[N-07] 메일 발송(notify.mail_send) — SMTP 시험 전송', () => {
  const sent: MailMessage[] = [];
  const json: TransportFactory = (c) => {
    const t = nodemailer.createTransport({ jsonTransport: true });
    return { sendMail: async (m) => { await t.sendMail(m); sent.push({ ...m }); expect(c).toMatchObject({ host: 'smtp.neodb.test', user: 'neodb', pass: 'pw-it-secret' }); } };
  };
  const failing: TransportFactory = (c) => ({ sendMail: async () => { throw new Error(`535 auth failed (${c.pass})`); } });
  const env = { SMTP_PASSWORD: 'pw-it-secret' };

  it('[N-07] queued 줄을 보내고 sent — 발신 주소 · 받는 주소 · 제목, 비밀번호는 참조에서 읽는다', async () => {
    const before = Number((await one<{ n: string }>("select count(*) n from notify.mails where status = 'queued'")).n);
    expect(before).toBeGreaterThan(0);
    const r = await sendQueuedMails(app.db, { transport: json, env, now: () => new Date(Date.now() + 1000) });
    expect(r).toEqual({ sent: before, retried: 0, failed: 0 });
    expect(sent.map((m) => m.to).sort()).toContain('town@neodb.test');
    expect(sent.every((m) => m.from === 'neodb@neodb.test' && m.subject.length > 0)).toBe(true);
    expect(Number((await one<{ n: string }>("select count(*) n from notify.mails where status = 'queued'")).n)).toBe(0);
  });

  it('[F-1518][BH-mypage-060] worker 시계가 DB 시계보다 늦어도(시계 어긋남 90초) 방금 넣은 줄을 깨우기 · 1분 안전망이 바로 보낸다 — 때 판정은 DB 시계', async () => {
    // next_at 기본값은 DB now()다. 판정을 worker 시계(new Date())로 하면 worker가 늦을 때 그만큼 ‘아직 때가 아님’으로 건너뛰어 90초 queued(F-1518 재현)
    const id = Number((await one<{ id: string }>(`insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ('mail:test:it-skew', 'test', 'tda', 'tda@neodb.test', '시계 어긋남') returning id`)).id);
    vi.useFakeTimers({ now: Date.now() - 90_000, toFake: ['Date'] });
    try {
      const r = await sendQueuedMails(app.db, { transport: json, env }); // now를 주입하지 않음 — 운영(깨우기 · cron)과 같은 호출
      expect(r).toEqual({ sent: 1, retried: 0, failed: 0 });
    } finally {
      vi.useRealTimers();
    }
    expect((await one<{ status: string }>(`select status from notify.mails where id = ${id}`)).status).toBe('sent');
  });

  it('[N-07] 실패하면 60초 · 120초 … 다시 시도하고 5번 다 쓰면 실패 목록 — 오류에 비밀번호 값이 없다', async () => {
    const id = Number((await one<{ id: string }>(`insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ('mail:test:it-retry', 'test', 'tda', 'tda@neodb.test', '테스트') returning id`)).id);
    let t = Date.now() + 1000;
    for (let i = 1; i <= MAIL_RETRY.limit; i++) {
      const r = await sendQueuedMails(app.db, { transport: failing, env, now: () => new Date(t) });
      const row = await one<{ status: string; attempts: number; next_at: Date; last_error: string }>('select status, attempts, next_at, last_error from notify.mails where id = $1', [id]);
      expect(row.attempts).toBe(i);
      expect(row.last_error).toContain('535 auth failed (***)');
      expect(row.last_error).not.toContain('pw-it-secret');
      if (i < MAIL_RETRY.limit) {
        expect(r).toEqual({ sent: 0, retried: 1, failed: 0 });
        expect(row.status).toBe('queued');
        expect(row.next_at.getTime() - t).toBe(Math.min(3600, 60 * 2 ** (i - 1)) * 1000);
        expect((await sendQueuedMails(app.db, { transport: failing, env, now: () => new Date(t) })).retried).toBe(0); // 아직 때가 아니다
        t = row.next_at.getTime();
      } else {
        expect(r).toEqual({ sent: 0, retried: 0, failed: 1 });
        expect(row.status).toBe('failed');
      }
    }
  });

  it('[N-07] 받는 사람이 그사이 중지되면 보내지 않고 실패 목록 · 메일을 끄면 남은 줄은 실패 목록', async () => {
    await sql(`insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ('mail:test:it-stop', 'test', 'tstop', 'tstop@neodb.test', '테스트')`);
    sent.length = 0;
    expect(await sendQueuedMails(app.db, { transport: json, env, now: () => new Date(Date.now() + 1000) })).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect(sent).toEqual([]);
    await sql("update org.mail set host = null, port = null, security = null, from_addr = null where id = 1");
    await sql(`insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ('mail:test:it-off', 'test', 'tda', 'tda@neodb.test', '테스트')`);
    expect(await sendQueuedMails(app.db, { transport: json, env, now: () => new Date(Date.now() + 1000) })).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect((await one<{ last_error: string }>("select last_error from notify.mails where biz_key = 'mail:test:it-off'")).last_error).toBe('메일 설정이 꺼져 있습니다');
  });
});

describe('[TP4303-01 · 07] 줄을 넣을 때 · 보내기 직전 받는 사람 자격 다시 보기', () => {
  const sent: MailMessage[] = [];
  const tr: TransportFactory = () => ({ sendMail: async (m) => { sent.push({ ...m }); } });
  const env = { SMTP_PASSWORD: 'pw-it-secret' };
  const put = (bizKey: string, topic: 'appr.notify' | 'org.admin_request', payload: Record<string, unknown>) => app.db.transaction((tx) => writeOutbox(tx, { bizKey, topic, payload }));
  const deliver = (now?: () => Date) => dispatchOutbox(app.pool, { handlers: createMailHandlers({ getDb: () => app.db, ...(now ? { now } : {}) }) });
  const rows = async (like: string) => (await sql('select to_user, to_addr, status, last_error from notify.mails where biz_key like $1 order by to_user', [like])).rows as Array<{ to_user: string; to_addr: string; status: string; last_error: string | null }>;
  const send = () => sendQueuedMails(app.db, { transport: tr, env, now: () => new Date(Date.now() + 1000) });
  const submit = async (id: string) => {
    await sql(`insert into appr.documents (id, type, step, line, req, cc, key, title, why, rev) values ($1, 'dict', 'da', '{da,final}', 'tmod', '{}', $2, '고객 용어', '신청', 1)`, [id, `dict:${id}`]);
    await sql(`insert into appr.doc_history (doc_id, step, act, who, why) values ($1, 'da', 'submit', 'tmod', '신청')`, [id]);
    await put(`appr:${id}:1:notify`, 'appr.notify', { docId: id, act: 'submit', from: null, to: 'da', rev: 1, req: 'tmod' });
  };
  beforeAll(async () => {
    await sql("insert into org.mail (id, host, port, security, from_addr, username, password_ref) values (1, 'smtp.neodb.test', 587, 'starttls', 'neodb@neodb.test', 'neodb', 'env:SMTP_PASSWORD') on conflict (id) do update set host = excluded.host, port = excluded.port, security = excluded.security, from_addr = excluded.from_addr");
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
  });

  it('[BH-mypage-060] [S-28] 줄을 넣은 뒤 결재 문서를 볼 수 없게 되면 보내지 않고 실패(no_view) · 주소가 바뀌면 지금 주소로 보낸다', async () => {
    await submit('REQ-M9');
    expect((await deliver()).delivered).toBe(1);
    expect((await rows('mail:appr.line:appr:REQ-M9:%')).map((r) => r.to_user)).toEqual(['tda', 'tda2']);
    await sql("delete from iam.user_roles where user_id = 'tda2'");
    await sql("update iam.users set mail = 'TDA-new@neodb.test' where id = 'tda'");
    try {
      sent.length = 0;
      expect(await send()).toEqual({ sent: 1, retried: 0, failed: 1 });
      expect(sent.map((m) => m.to)).toEqual(['tda-new@neodb.test']);
      const [a, b] = await rows('mail:appr.line:appr:REQ-M9:%');
      expect(a).toMatchObject({ to_user: 'tda', to_addr: 'tda-new@neodb.test', status: 'sent' }); // F-1408(0049 열 권한) — 기록도 실제로 보낸 지금 주소. 보낸 곳은 지금 주소
      expect(b).toMatchObject({ to_user: 'tda2', status: 'failed' });
      expect(b!.last_error).toContain('no_view');
    } finally {
      await sql("insert into iam.user_roles (user_id, role) values ('tda2', 'da') on conflict do nothing");
      await sql("update iam.users set mail = 'tda@neodb.test' where id = 'tda'");
    }
  });

  it('[N-07] 관리 변경 확인 메일 — 줄을 넣은 뒤 요청이 끝나거나(request_closed) 확인 권한을 잃으면(no_confirm) 보내지 않는다', async () => {
    const mk = async (no: string) => (await one<{ id: string }>(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until)
      values ($1, 'role_grant', 'tadm', 'tmod', '역할 부여 — DA', '업무 변경', '{}', '{}', now() + interval '7 days') returning id`, [no])).id;
    const a = await mk('AR-0931');
    await put(`org:admin_request:${a}:wait`, 'org.admin_request', { requestId: a, no: 'AR-0931', kind: 'role_grant', requester: 'tadm', title: '역할 부여 — DA' });
    expect((await deliver()).delivered).toBe(1);
    await sql("update org.admin_requests set status = 'withdrawn', decided_at = now() where id = $1", [a]);
    sent.length = 0;
    expect(await send()).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect((await rows(`mail:admin.confirm:org:admin_request:${a}:%`))[0]!.last_error).toContain('request_closed');
    const b = await mk('AR-0932');
    await put(`org:admin_request:${b}:wait`, 'org.admin_request', { requestId: b, no: 'AR-0932', kind: 'role_grant', requester: 'tadm', title: '역할 부여 — DA' });
    expect((await deliver()).delivered).toBe(1);
    expect((await rows(`mail:admin.confirm:org:admin_request:${b}:%`)).map((r) => r.to_user)).toEqual(['town']);
    await sql("delete from iam.user_roles where user_id = 'town'");
    try {
      expect(await send()).toEqual({ sent: 0, retried: 0, failed: 1 });
      expect((await rows(`mail:admin.confirm:org:admin_request:${b}:%`))[0]!.last_error).toContain('no_confirm');
      expect(sent).toEqual([]);
    } finally {
      await sql("insert into iam.user_roles (user_id, role) values ('town', 'owner') on conflict do nothing");
      await sql("update org.admin_requests set status = 'withdrawn', decided_at = now() where id = $1", [b]);
    }
  });

  it('[BH-mypage-060] 보내는 동안 받는 사람 계정 행을 잠근다(TP4303-R01) — 주소 변경 트랜잭션은 SMTP 인계가 끝난 뒤에 확정된다', async () => {
    await submit('REQ-M12');
    expect((await deliver()).delivered).toBe(1);
    const order: string[] = [];
    let release!: () => void, entered!: (to: string) => void;
    const gate = new Promise<void>((r) => { release = r; });
    const inSend = new Promise<string>((r) => { entered = r; });
    const slow: TransportFactory = () => ({ sendMail: async (m) => { order.push(`send:${m.to}`); entered(m.to); await gate; } });
    const sending = sendQueuedMails(app.db, { transport: slow, env, batch: 1, now: () => new Date(Date.now() + 1000) });
    const to = await inSend;
    const who = to.split('@')[0]!;
    // 다른 연결(기관 담당자의 주소 변경과 같은 갱신) — 발송 트랜잭션이 잠금을 쥔 동안 기다려야 한다
    const change = sql('update iam.users set mail = $2 where id = $1', [who, `${who}-moved@neodb.test`]).then(() => { order.push('update'); });
    try {
      const end = Date.now() + 10_000;
      for (;;) {
        const w = (await sql("select count(*)::int as n from pg_stat_activity where wait_event_type = 'Lock' and query like 'update iam.users set mail%'")).rows[0] as { n: number };
        if (w.n > 0) break;
        if (Date.now() > end || order.includes('update')) throw new Error(`주소 변경이 기다리지 않았습니다(순서: ${order.join(' → ')})`);
        await new Promise((r) => setTimeout(r, 30));
      }
      expect(order).toEqual([`send:${to}`]);
    } finally {
      release();
      await sending;
      await change;
    }
    expect(order).toEqual([`send:${to}`, 'update']);
    await sql('update iam.users set mail = $2 where id = $1', [who, `${who}@neodb.test`]);
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
  });

  /** 다른 연결이 받는 사람 계정 행을 잠근 채 둔다(로그인 · 계정 저장 같은 갱신) — release로 끝낸다 */
  const holdUsers = async (ids: string[]) => {
    const c = new pg.Client({ connectionString: rpg.uri('neodb_owner') });
    await c.connect();
    await c.query('begin');
    await c.query('select 1 from iam.users where id = any($1) for update', [ids]);
    return { release: async () => { await c.query('commit'); await c.end(); } };
  };
  /** 발송 트랜잭션(앱 계정)이 받는 사람 계정 행 잠금(FOR SHARE)을 기다리고 있을 때까지 — 다른 역할 세션의 query 문구는 볼 수 없어 pg_locks의 미승인 행 잠금으로 본다(이 시험 DB는 시험 전용 컨테이너) */
  const waitShareLock = async () => {
    const end = Date.now() + 10_000;
    for (;;) {
      const w = (await sql("select count(*)::int as n from pg_locks l join pg_stat_activity a on a.pid = l.pid where not l.granted and l.locktype in ('transactionid', 'tuple') and a.usename = 'neodb_app'")).rows[0] as { n: number };
      if (w.n > 0) return;
      if (Date.now() > end) throw new Error('발송이 계정 행 잠금을 기다리지 않았습니다');
      await new Promise((r) => setTimeout(r, 30));
    }
  };
  const mailRows = async (like: string) => (await sql('select to_user, status, attempts, last_error, next_at from notify.mails where biz_key like $1 order by to_user', [like])).rows as Array<{ to_user: string; status: string; attempts: number; last_error: string | null; next_at: Date }>;

  it('[N-07] SMTP 시도 전체에 종료 기한(TP4303-R04 · D-148 ②) — 응답 없는 SMTP에도 기한에 전송을 취소 · 연결을 닫고 잠금을 푼다: 같은 계정 행 갱신은 기한 + 여유 안에 끝나고, 메일은 sent가 아니라 다시 시도', async () => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    await submit('REQ-M13');
    expect((await deliver()).delivered).toBe(1);
    // 인사를 보내지 않는 SMTP 서버(응답 지연) — nodemailer 인사 제한(15초)보다 짧은 종료 기한이 이겨야 한다
    const socks: net.Socket[] = [];
    let closed = 0;
    const srv = net.createServer((s) => { socks.push(s); s.on('error', () => undefined); s.on('close', () => { closed++; }); });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const port = (srv.address() as net.AddressInfo).port;
    const DEADLINE = 1500;
    try {
      const t0 = Date.now();
      const sending = sendQueuedMails(app.db, { transport: (c) => smtpTransport({ ...c, host: '127.0.0.1', port, security: 'none' }), env, batch: 1, smtpDeadlineMs: DEADLINE, now: () => new Date(Date.now() + 1000) });
      await until(() => socks.length > 0);
      // SMTP를 기다리는 동안(잠금을 쥔 동안) 같은 계정 행 갱신 — 로그인 성공 경로처럼
      const u0 = Date.now();
      await sql("update iam.users set name = name where id in ('tda', 'tda2')");
      const waited = Date.now() - u0;
      expect(waited).toBeLessThan(DEADLINE + 3000);
      expect(await sending).toEqual({ sent: 0, retried: 1, failed: 0 });
      expect(Date.now() - t0).toBeGreaterThanOrEqual(DEADLINE - 50); // 바로 실패가 아니라 기한까지 기다렸다
      const r = (await mailRows('mail:appr.line:appr:REQ-M13:%')).filter((x) => x.attempts > 0);
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ status: 'queued', attempts: 1 });
      expect(r[0]!.last_error).toMatch(/종료 기한.*\(deadline\)/);
      expect(new Date(r[0]!.next_at).getTime()).toBeGreaterThan(Date.now());
      await until(() => closed === socks.length, 5000); // 취소하면서 SMTP 연결을 닫았다
    } finally {
      srv.close();
      await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    }
  }, 60_000);

  it('[N-07] 받는 사람 계정 행 잠금을 짧은 기한(lock_timeout) 안에 얻지 못하면 이번 차례는 건너뛴다(TP4303-R04 · D-148 ①) — 보내지 않고 queued · 시도 수 그대로, 다음 차례에 보낸다', async () => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    await submit('REQ-M14');
    expect((await deliver()).delivered).toBe(1);
    const hold = await holdUsers(['tda', 'tda2']);
    sent.length = 0;
    const sending = sendQueuedMails(app.db, { transport: tr, env, lockTimeoutMs: 300, now: () => new Date(Date.now() + 1000) });
    let r: unknown;
    try {
      r = await Promise.race([sending, new Promise((res) => setTimeout(() => res('잠금을 계속 기다림'), 5000))]);
    } finally {
      await hold.release();
      await sending;
    }
    expect(r).toEqual({ sent: 0, retried: 2, failed: 0 });
    expect(sent).toEqual([]);
    const rows1 = await mailRows('mail:appr.line:appr:REQ-M14:%');
    expect(rows1.map((x) => [x.to_user, x.status, x.attempts])).toEqual([['tda', 'queued', 0], ['tda2', 'queued', 0]]);
    expect(rows1.every((x) => /\(locked\)/.test(x.last_error ?? '') && new Date(x.next_at).getTime() > Date.now())).toBe(true);
    // 잠금이 풀린 뒤 다음 차례
    expect(await sendQueuedMails(app.db, { transport: tr, env, now: () => new Date(Date.now() + 120_000) })).toEqual({ sent: 2, retried: 0, failed: 0 });
    expect(sent.map((m) => m.to).sort()).toEqual(['tda2@neodb.test', 'tda@neodb.test']);
  }, 60_000);

  it('[N-07][F-1411] 계정 잠김으로 거듭 미뤄지면 미룬 횟수 · 첫 미룸 시각을 기록(last_error)하고 기준을 넘으면 경고 로그 — 보내면 기록을 지운다', async () => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    await submit('REQ-M41');
    expect((await deliver()).delivered).toBe(1);
    const warns: Array<[string, Record<string, unknown>]> = [];
    const log = { warn: (m: string, x: Record<string, unknown> = {}) => { warns.push([m, x]); }, info: () => undefined, error: () => undefined } as never;
    const round = async (plusMs: number) => {
      const hold = await holdUsers(['tda', 'tda2']);
      const sending = sendQueuedMails(app.db, { transport: tr, env, lockTimeoutMs: 300, now: () => new Date(Date.now() + plusMs), log, lockedWarn: { times: 2, minutes: 60 } });
      try { await Promise.race([sending, new Promise((res) => setTimeout(res, 5000))]); } finally { await hold.release(); await sending; }
    };
    await round(1000);
    const r1 = await mailRows('mail:appr.line:appr:REQ-M41:%');
    expect(r1.every((x) => /\(locked\) — 미룸 1회 · 처음 \S+$/.test(x.last_error ?? ''))).toBe(true);
    const first = r1.map((x) => /처음 (\S+)$/.exec(x.last_error!)![1]);
    expect(warns.filter(([m]) => m.includes('오래 미뤄짐'))).toEqual([]);
    await round(120_000);
    const r2 = await mailRows('mail:appr.line:appr:REQ-M41:%');
    expect(r2.map((x) => /미룸 (\d+)회 · 처음 (\S+)$/.exec(x.last_error ?? '')?.slice(1))).toEqual(first.map((f) => ['2', f]));
    const long = warns.filter(([m]) => m.includes('오래 미뤄짐'));
    expect(long).toHaveLength(2);
    expect(long[0]![1]).toMatchObject({ times: 2, since: first[0] });
    expect(await sendQueuedMails(app.db, { transport: tr, env, now: () => new Date(Date.now() + 240_000) })).toEqual({ sent: 2, retried: 0, failed: 0 });
    expect((await mailRows('mail:appr.line:appr:REQ-M41:%')).map((x) => x.last_error)).toEqual([null, null]);
  }, 60_000);

  /**
   * 모의 SMTP 서버(TP4303-R06) — greetMs = 인사(220)를 늦춤, finalMs = DATA 끝 표시를 받은 뒤 최종 250을 늦춤. messages = 끝 표시까지 받은 메일 수.
   * 보내는 쪽은 실제 nodemailer SMTP 전송(smtpTransport — TLS · 인증 없음).
   * stallBody(TP4303-R10 · R11) = DATA를 받으면(354 전) 보내는 쪽 소켓 쓰기를 붙잡는다 — 본문 · 끝 표시가 Node 소켓 쓰기 버퍼에 남는다(쓰기 밀림). resume() = 붙잡은 쓰기를 내보낸다(기한 뒤 쓰기 재개)
   * muteRcpt = RCPT TO에 답하지 않는다(354 전 단계)
   */
  const fakeSmtp = async (o: { greetMs?: number; finalMs?: number; stallBody?: boolean; muteRcpt?: boolean } = {}) => {
    const socks = new Set<net.Socket>();
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const st = { messages: 0, finals: 0 };
    const cmds: string[] = []; // 서버가 받은 명령 줄 전체(CRLF 뺀) 차례 — RCPT · DATA 경계 · 주소 확인용(F-1422 · F-1436)
    const wire = { stalled: 0 }; // 쓰기를 멈춘 보내는 쪽 소켓 수(stallBody)
    const clients: net.Socket[] = [];
    const connect = net.connect;
    const spy = o.stallBody ? vi.spyOn(net, 'connect').mockImplementation(((...a: unknown[]) => {
      const c = (connect as (...x: unknown[]) => net.Socket).apply(net, a);
      clients.push(c);
      return c;
    }) as typeof net.connect) : undefined;
    const held: Array<() => void> = [];
    const restore: Array<() => void> = [];
    type W = (...a: unknown[]) => void;
    const stall = (c: net.Socket) => {
      const sock = c as unknown as { _write: W; _writev: W };
      const w = sock._write, wv = sock._writev;
      Object.assign(c, { _write: (...a: unknown[]) => { held.push(() => w.apply(c, a)); }, _writev: (...a: unknown[]) => { held.push(() => wv.apply(c, a)); } });
      restore.push(() => Object.assign(c, { _write: w, _writev: wv }));
    };
    const later = (ms: number | undefined, f: () => void) => { if (ms) timers.push(setTimeout(f, ms)); else f(); };
    const srv = net.createServer((s) => {
      socks.add(s);
      s.on('error', () => undefined);
      s.on('close', () => socks.delete(s));
      const say = (x: string) => { if (!s.destroyed) s.write(`${x}\r\n`); };
      let buf = '';
      let data = false;
      later(o.greetMs, () => say('220 fake.neodb.test ESMTP'));
      s.on('data', (d: Buffer) => {
        buf += d.toString('latin1');
        for (;;) {
          if (data) {
            const end = buf.indexOf('\r\n.\r\n');
            if (end < 0) return;
            buf = buf.slice(end + 5);
            data = false;
            st.messages++;
            later(o.finalMs, () => { if (!s.destroyed) st.finals++; say('250 2.0.0 queued'); });
            continue;
          }
          const nl = buf.indexOf('\r\n');
          if (nl < 0) return;
          const line = buf.slice(0, nl);
          const cmd = line.slice(0, 4).toUpperCase();
          buf = buf.slice(nl + 2);
          cmds.push(line);
          if (cmd === 'EHLO') say('250-fake.neodb.test\r\n250 8BITMIME');
          else if (cmd === 'DATA') {
            if (o.stallBody) { clients.forEach(stall); wire.stalled = clients.length; }
            say('354 go ahead');
            data = true;
          }
          else if (cmd === 'RCPT' && o.muteRcpt) { /* 답하지 않는다 — 354 전 단계 */ }
          else if (cmd === 'QUIT') { say('221 bye'); s.end(); }
          else say('250 ok');
        }
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
    const port = (srv.address() as net.AddressInfo).port;
    return {
      st,
      wire,
      cmds,
      resume: () => { restore.splice(0).forEach((f) => f()); held.splice(0).forEach((f) => f()); },
      transport: ((c) => smtpTransport({ ...c, host: '127.0.0.1', port, security: 'none', user: null, pass: null })) as TransportFactory,
      close: async () => { spy?.mockRestore(); clients.forEach((c) => c.destroy()); timers.forEach(clearTimeout); socks.forEach((s) => s.destroy()); await new Promise<void>((r) => srv.close(() => r())); },
    };
  };
  const testMail = async (key: string) => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    return Number((await one<{ id: string }>(`insert into notify.mails (biz_key, topic, to_user, to_addr, subject) values ($1, 'test', 'tda', 'tda@neodb.test', '테스트') returning id`, [key])).id);
  };
  /** 그 메일 받는 계정(to_user)의 지금 주소(iam.users.mail) — 보내기 직전 다시 읽어 쓰는 주소(mail-send recheckMailTarget) */
  const toAddr = async (id: number) => (await one<{ mail: string }>('select lower(trim(u.mail)) as mail from notify.mails m join iam.users u on u.id = m.to_user where m.id = $1', [id])).mail;
  const mailRow = (id: number) => one<{ status: string; attempts: number; last_error: string | null; failed_at: Date | null; sent_at: Date | null; next_at: Date }>('select status, attempts, last_error, failed_at, sent_at, next_at from notify.mails where id = $1', [id]);

  it('[N-07] DATA 끝 표시를 보낸 뒤 최종 250이 기한(기본 5초)을 넘겨 6초에 오면 다시 보내지 않는다 — 수락 미확인(unconfirmed)으로 실패 목록(TP4303-R06 · D-148 ⑤)', async () => {
    const id = await testMail('mail:test:it-unconfirmed');
    const smtp = await fakeSmtp({ finalMs: 6000 });
    try {
      const t0 = Date.now();
      // 종료 기한은 주지 않는다 — 기본 5초(MAIL_SMTP_DEADLINE_MS)
      const r = await sendQueuedMails(app.db, { transport: smtp.transport, env, batch: 1, now: () => new Date(Date.now() + 1000) });
      const took = Date.now() - t0;
      expect(r).toEqual({ sent: 0, retried: 0, failed: 1 });
      expect(took).toBeGreaterThanOrEqual(4950); // 기한까지 기다렸다
      expect(took).toBeLessThan(6000); // 6초 최종 응답을 기다리지 않고 기한에 끝냈다(잠금은 기한까지만)
      expect(smtp.st.messages).toBe(1); // 서버는 DATA 끝 표시까지 받았다
      const row = await mailRow(id);
      expect(row).toMatchObject({ status: 'failed', attempts: 1, sent_at: null });
      expect(row.failed_at).not.toBeNull();
      expect(row.last_error).toMatch(/\(unconfirmed\)/);
      // 실패 목록(mails_failed_idx — status = failed)에 보인다
      const failed = (await sql("select id from notify.mails where status = 'failed' and failed_at is not null and last_error like '%(unconfirmed)%'")).rows.map((x) => Number((x as { id: string }).id));
      expect(failed).toContain(id);
      // 다음 차례(재시도 간격을 다 지난 뒤)에도 다시 보내지 않는다 — 서버가 받은 메일은 한 통
      expect(await sendQueuedMails(app.db, { transport: smtp.transport, env, now: () => new Date(Date.now() + 2 * 3600_000) })).toEqual({ sent: 0, retried: 0, failed: 0 });
      expect(smtp.st.messages).toBe(1);
      expect(await mailRow(id)).toMatchObject({ status: 'failed', attempts: 1 });
    } finally {
      await smtp.close();
    }
  }, 60_000);

  it('[N-07] 인사(220)가 기한을 넘겨 늦으면 DATA 앞 단계 — 지금처럼 다시 시도 예약(deadline), 메일은 서버에 가지 않았다(TP4303-R06 · D-148 ⑤)', async () => {
    const id = await testMail('mail:test:it-greet-late');
    const smtp = await fakeSmtp({ greetMs: 6000 });
    try {
      const at0 = Date.now() + 1000;
      const r = await sendQueuedMails(app.db, { transport: smtp.transport, env, batch: 1, smtpDeadlineMs: 1500, now: () => new Date(at0) });
      expect(r).toEqual({ sent: 0, retried: 1, failed: 0 });
      expect(smtp.st.messages).toBe(0);
      const row = await mailRow(id);
      expect(row).toMatchObject({ status: 'queued', attempts: 1, failed_at: null, sent_at: null });
      expect(row.last_error).toMatch(/종료 기한.*\(deadline\)/);
      expect(row.last_error).not.toMatch(/unconfirmed/);
      expect(row.next_at.getTime() - at0).toBe(MAIL_RETRY.delaySec * 1000);
    } finally {
      await smtp.close();
      await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    }
  }, 60_000);

  it('[N-07] 354 뒤 소켓 쓰기가 밀린 채 기한이 지나면 수락 미확인 — 기한 뒤 쓰기가 재개되어 서버가 받아도 한 통, 실패 목록(unconfirmed) · 다시 보내지 않는다(TP4303-R10 · R11 · D-151)', async () => {
    const id = await testMail('mail:test:it-write-stall');
    const smtp = await fakeSmtp({ stallBody: true });
    try {
      const at0 = Date.now() + 1000;
      const r = await sendQueuedMails(app.db, { transport: smtp.transport, env, batch: 1, smtpDeadlineMs: 1500, now: () => new Date(at0) });
      expect(r).toEqual({ sent: 0, retried: 0, failed: 1 });
      expect(smtp.wire.stalled).toBe(1); // 실제로 본문 쓰기를 멈췄다
      expect(smtp.st.messages).toBe(0); // 기한 순간 서버는 끝 표시를 받지 못했다
      smtp.resume(); // 기한(취소 — socket.end) 뒤 쓰기 재개 — 붙잡은 본문 · 끝 표시가 서버에 닿는다
      await vi.waitFor(() => expect(smtp.st.messages).toBe(1), { timeout: 3000 });
      const row = await mailRow(id);
      expect(row).toMatchObject({ status: 'failed', attempts: 1, sent_at: null });
      expect(row.failed_at).not.toBeNull();
      expect(row.last_error).toMatch(/\(unconfirmed\)/);
      expect(row.last_error).not.toMatch(/\(deadline\)/);
      // 다음 차례(재시도 간격을 다 지난 뒤)에도 다시 보내지 않는다 — 서버가 받은 메일은 한 통
      expect(await sendQueuedMails(app.db, { transport: smtp.transport, env, now: () => new Date(Date.now() + 2 * 3600_000) })).toEqual({ sent: 0, retried: 0, failed: 0 });
      expect(smtp.st.messages).toBe(1);
    } finally {
      await smtp.close();
      await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    }
  }, 60_000);

  it('[N-07] 354 전(RCPT TO 무응답)에 기한이 지나면 기한 오류(deadline) — queued 유지 · 다시 시도 예약, 서버는 메일을 받지 않았다(D-151 ②)', async () => {
    const id = await testMail('mail:test:it-rcpt-mute');
    const smtp = await fakeSmtp({ muteRcpt: true });
    try {
      const at0 = Date.now() + 1000;
      const r = await sendQueuedMails(app.db, { transport: smtp.transport, env, batch: 1, smtpDeadlineMs: 1500, now: () => new Date(at0) });
      expect(r).toEqual({ sent: 0, retried: 1, failed: 0 });
      expect(smtp.st.messages).toBe(0);
      // D-151 ②·③ 경계: 서버는 RCPT TO까지 받았고(무응답) DATA는 받지 않았다(F-1422)
      // 명령 줄 전체로 본다(F-1436) — 받는 주소가 틀린 RCPT 명령 · 앞 네 글자만 같은 명령은 통과하지 않는다
      expect(smtp.cmds.filter((c) => /^RCPT /i.test(c)), 'RCPT TO 줄').toEqual([`RCPT TO:<${await toAddr(id)}>`]);
      expect(smtp.cmds.filter((c) => /^DATA$/i.test(c.trim())), 'DATA 받지 않음').toEqual([]);
      expect(smtp.cmds.map((c) => c.slice(0, 4).toUpperCase()), '받은 명령 차례').toEqual(['EHLO', 'MAIL', 'RCPT']);
      const row = await mailRow(id);
      expect(row).toMatchObject({ status: 'queued', attempts: 1, failed_at: null, sent_at: null });
      expect(row.last_error).toMatch(/종료 기한.*\(deadline\)/);
      expect(row.last_error).not.toMatch(/unconfirmed/);
      expect(row.next_at.getTime() - at0).toBe(MAIL_RETRY.delaySec * 1000);
    } finally {
      await smtp.close();
      await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    }
  }, 60_000);

  it('[N-07] 최종 250이 기한 안에 오면 보냄(sent) — 한 통(TP4303-R06)', async () => {
    const id = await testMail('mail:test:it-smtp-ok');
    const smtp = await fakeSmtp();
    try {
      const r = await sendQueuedMails(app.db, { transport: smtp.transport, env, batch: 1, now: () => new Date(Date.now() + 1000) });
      expect(r).toEqual({ sent: 1, retried: 0, failed: 0 });
      expect(smtp.st).toEqual({ messages: 1, finals: 1 });
      const row = await mailRow(id);
      expect(row).toMatchObject({ status: 'sent', attempts: 1, last_error: null, failed_at: null });
      expect(row.sent_at).not.toBeNull();
    } finally {
      await smtp.close();
    }
  }, 60_000);

  it('[N-07] 잠금을 기다리는 동안 확인 기한이 지나면 잠금을 얻은 뒤의 시각으로 판정해 보내지 않는다(TP4303-R05 · D-148 ③)', async () => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    const a = (await one<{ id: string }>(`insert into org.admin_requests (no, kind, requester, target, title, why, before, after, until)
      values ('AR-0941', 'role_grant', 'tadm', 'tmod', '역할 부여 — DA', '업무 변경', '{}', '{}', now() + interval '1 hour') returning id`)).id;
    await put(`org:admin_request:${a}:wait`, 'org.admin_request', { requestId: a, no: 'AR-0941', kind: 'role_grant', requester: 'tadm', title: '역할 부여 — DA' });
    expect((await deliver()).delivered).toBe(1);
    const due = (await one<{ until: Date }>('select until from org.admin_requests where id = $1', [a])).until.getTime();
    let clock = new Date(due - 60_000); // 줄을 고를 때는 기한 1분 전
    const hold = await holdUsers(['town']);
    sent.length = 0;
    const sending = sendQueuedMails(app.db, { transport: tr, env, lockTimeoutMs: 10_000, now: () => clock });
    try {
      await waitShareLock();
      clock = new Date(due + 1000); // 잠금을 기다리는 사이 기한이 지났다
    } finally {
      await hold.release();
    }
    expect(await sending).toEqual({ sent: 0, retried: 0, failed: 1 });
    expect(sent).toEqual([]);
    expect((await rows(`mail:admin.confirm:org:admin_request:${a}:%`))[0]!.last_error).toContain('request_closed');
    await sql("update org.admin_requests set status = 'withdrawn', decided_at = now() where id = $1", [a]);
  }, 60_000);

  it('[S-28] 잠금을 기다리는 동안 KST 자정을 넘기면 잠금을 얻은 뒤의 KST 날짜로 판정한다 — 어제가 기한인 받는 사람에게 보내지 않는다(TP4303-R05)', async () => {
    await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    await submit('REQ-M15');
    expect((await deliver()).delivered).toBe(1);
    // 내일(KST)이 기한 — 그날 23:59:59 KST에 줄을 고르고, 잠금을 기다리는 사이 다음 날 00:00:01 KST가 된다
    const kstTomorrow = new Date(Date.now() + 9 * 3600_000 + 86_400_000).toISOString().slice(0, 10);
    const midnightUtc = new Date(`${kstTomorrow}T15:00:00Z`).getTime(); // 다음 날 00:00 KST
    await sql('update iam.users set until = $2 where id = $1', ['tda2', kstTomorrow]);
    let clock = new Date(midnightUtc - 1000);
    const hold = await holdUsers(['tda2']);
    sent.length = 0;
    const sending = sendQueuedMails(app.db, { transport: tr, env, lockTimeoutMs: 10_000, now: () => clock });
    try {
      try {
        await waitShareLock();
        clock = new Date(midnightUtc + 1000);
      } finally {
        await hold.release();
      }
      expect(await sending).toEqual({ sent: 1, retried: 0, failed: 1 });
      expect(sent.map((m) => m.to)).toEqual(['tda@neodb.test']);
      const r = await rows('mail:appr.line:appr:REQ-M15:%');
      expect(r.map((x) => [x.to_user, x.status])).toEqual([['tda', 'sent'], ['tda2', 'failed']]);
      expect(r[1]!.last_error).toContain('gone');
    } finally {
      await sql("update iam.users set until = null where id = 'tda2'");
    }
  }, 60_000);

  it('[S-28] 줄을 넣을 때 자격은 KST 날짜 — UTC 서버에서 KST 자정을 넘기면 어제가 기한인 계정은 줄을 넣지 않는다', async () => {
    const tz = process.env.TZ;
    process.env.TZ = 'UTC';
    await sql("update iam.users set until = '2026-05-10' where id = 'tda2'");
    try {
      await submit('REQ-M10');
      // 2026-05-10 15:30Z = 5월 11일 00:30(KST) — tda2의 기한(5월 10일)이 지났다
      expect((await deliver(() => at('2026-05-10T15:30:00Z'))).delivered).toBe(1);
      expect((await rows('mail:appr.line:appr:REQ-M10:%')).map((r) => r.to_user)).toEqual(['tda']);
      await submit('REQ-M11');
      // 14:30Z = 5월 10일 23:30(KST) — 아직 마지막 날
      expect((await deliver(() => at('2026-05-10T14:30:00Z'))).delivered).toBe(1);
      expect((await rows('mail:appr.line:appr:REQ-M11:%')).map((r) => r.to_user)).toEqual(['tda', 'tda2']);
    } finally {
      if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
      await sql("update iam.users set until = null where id = 'tda2'");
      await sql("update notify.mails set status = 'failed', failed_at = now() where status = 'queued'");
    }
  });
});

describe('[TP4303-04] auth.break_glass — 제품 등록표의 처리기', () => {
  it('[BH-login-027] 비상 로그인한 사람 말고 사용 중인 Admin 전원에게 앱 알림 한 번씩(중지 · 기한 지남 제외) — 다시 전달해도 한 번', async () => {
    process.env.DATABASE_URL = rpg.uri('neodb_app');
    const { closeNotifyDb, productionOutboxHandlers } = await import('../../src/jobs/index.js');
    try {
    for (const [id, status, until] of [['tbg2', 'active', null], ['tbg3', 'stopped', null], ['tbg4', 'active', '2020-01-01']] as const) {
      await sql('insert into iam.users (id, name, mail, status, until) values ($1, $2, $3, $4, $5)', [id, `시험 ${id}`, `${id}@neodb.test`, status, until]);
      await sql("insert into iam.user_roles (user_id, role) values ($1, 'admin')", [id]);
    }
    await app.db.transaction((tx) => writeOutbox(tx, breakGlassOutbox({ userId: 'tadm', name: '시험 tadm', why: 'IdP 장애', auditId: '9901', at: new Date().toISOString() })));
    expect((await dispatchOutbox(app.pool, { handlers: productionOutboxHandlers })).delivered).toBeGreaterThanOrEqual(1);
    const got = async () => (await sql("select user_id, kind, title, body, href from notify.notifications where event_key like 'break-glass:9901%' order by user_id")).rows;
    expect(await got()).toEqual([{ user_id: 'tbg2', kind: 'sys', title: '관리자 비상 로그인 — 시험 tadm', body: 'IdP 장애', href: '/audit' }]);
    await sql("update outbox.events set delivered_at = null where biz_key = 'break-glass:9901'");
    expect((await dispatchOutbox(app.pool, { handlers: productionOutboxHandlers })).delivered).toBe(1);
    expect(await got()).toHaveLength(1);
    } finally {
      await closeNotifyDb();
    }
  });
});
