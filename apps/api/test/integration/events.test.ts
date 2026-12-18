import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { sql } from 'drizzle-orm';
import { schema, writeNotifications, type NotificationInsert } from '@neodb/db';
import { MODEL_VERSION_STATE_CHANNEL, SSE_DICT_ID, encodeModelVersionStateNotice, type Role } from '@neodb/domain';
import { EventsHub } from '../../src/notify/events.hub.js';
import { EVENTS_APP_NAME, EVENTS_CHANNEL } from '../../src/notify/signal.js';
import { ensureArea } from '../../../../packages/db/test/integration/snapshot-fixture.js';
import { PW, addUser, appUrl, sid, startApi, until, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

/* T-P3-702 통합 — SSE GET /api/v1/events. 실제 포트로 열고 HTTP로 읽는다(inject는 끝나지 않는 응답을 받지 못한다). API 앱 둘 = 프로세스 둘. */
interface Ev { event: string; id?: string; data: Record<string, unknown> }
class Stream {
  readonly events: Ev[] = [];
  raw = '';
  ended = false;
  status = 0;
  headers: http.IncomingHttpHeaders = {};
  body = '';
  private req!: http.ClientRequest;
  static open(port: number, cookie: string | null, lastEventId?: string): Promise<Stream> {
    const s = new Stream();
    return new Promise((resolve, reject) => {
      s.req = http.get({ host: '127.0.0.1', port, path: '/api/v1/events', agent: false, headers: { ...(cookie ? { cookie: `neodb_sid=${cookie}` } : {}), ...(lastEventId ? { 'last-event-id': lastEventId } : {}) } }, (res) => {
        s.status = res.statusCode ?? 0;
        s.headers = res.headers;
        res.setEncoding('utf8');
        let buf = '';
        res.on('data', (c: string) => {
          s.raw += c; buf += c;
          for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) { s.take(buf.slice(0, i)); buf = buf.slice(i + 2); }
        });
        const end = () => { s.ended = true; s.body = s.raw; };
        res.on('end', end); res.on('close', end); res.on('error', end);
        resolve(s);
      });
      s.req.on('error', (e) => { s.ended = true; reject(e); });
    });
  }
  private take(block: string) {
    const f = Object.fromEntries(block.split('\n').filter((l) => !l.startsWith(':')).map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 2)]));
    if (f.event) this.events.push({ event: f.event, ...(f.id ? { id: f.id } : {}), data: JSON.parse(f.data!) as Record<string, unknown> });
  }
  of(name: string) { return this.events.filter((e) => e.event === name); }
  wait(name: string, n = 1) { return until(() => this.of(name).length >= n, `${name} ${n}개(받은 것: ${this.events.map((e) => e.event).join(',')})`, 10_000); }
  close() { this.req.destroy(); }
}

const ROLES: Record<string, { roles: Role[]; systems: string[] }> = { tmod: { roles: ['modeler'], systems: ['ERP'] }, tmod2: { roles: ['modeler'], systems: ['HR'] }, tda: { roles: ['da'], systems: ['ERP'] } };

describe('통합: SSE(T-P3-702)', () => {
  let pg: TestPg;
  const apis: TestApi[] = [];
  const ports: number[] = [];
  let AREA = '';
  let k = 0;
  const open: Stream[] = [];
  const sse = async (cookie: string | null, o: { api?: number; last?: string } = {}) => { const s = await Stream.open(ports[o.api ?? 0]!, cookie, o.last); open.push(s); return s; };
  const ready = async (cookie: string, o: { api?: number; last?: string } = {}) => { const s = await sse(cookie, o); await s.wait('ready'); return s; };
  const login = async (id: string) => (await apis[0]!.login(id, PW)).cookie!;
  const hub = (i = 0) => apis[i]!.app.get(EventsHub);
  const add = async (userId: string, o: Partial<NotificationInsert> = {}): Promise<string> =>
    (await pg.db.transaction((tx) => writeNotifications(tx, [{ userId, kind: 'sys', eventKey: `e:${++k}`, title: `알림 ${k}`, body: '', href: '/', targetKind: 'org', docId: null, areaId: null, systemCode: null, ...o }])))[0]!.id;
  const tell = (channel: string, payload: string) => pg.db.execute(sql`select pg_notify(${channel}, ${payload})`);
  const settle = (ms = 400) => new Promise((r) => setTimeout(r, ms));
  const boot = async () => { const a = await startApi(appUrl(pg)); await a.app.listen(0, '127.0.0.1'); apis.push(a); ports.push((a.app.getHttpServer().address() as AddressInfo).port); return a; };

  beforeAll(async () => {
    pg = await startMigratedPg();
    await ensureArea(pg.owner.pool, { system: 'HR' });
    AREA = await ensureArea(pg.owner.pool, { system: 'ERP' });
    for (const [id, o] of Object.entries(ROLES)) {
      await addUser(pg.db, { id, roles: o.roles });
      for (const s of o.systems) await pg.db.insert(schema.userSystems).values({ userId: id, systemCode: s });
    }
    await boot(); await boot();
    await until(() => hub(0).stats().listening && hub(1).stats().listening, 'LISTEN 연결');
  }, 300_000);
  afterAll(async () => { for (const a of apis) await a.close(); await pg?.stop(); });
  beforeEach(async () => { await pg.owner.pool.query('delete from notify.notifications'); });
  afterEach(async () => {
    for (const s of open.splice(0)) s.close();
    await until(() => apis.every((a) => a.app.get(EventsHub).stats().connections === 0), '연결 정리');
  });

  describe('[MD-27] 붙기', () => {
    it('[MD-27] 머리글(버퍼 끔) · retry · ready — 본인 id · 안 읽음 수', async () => {
      await add('tmod'); await add('tda');
      const s = await ready(await login('tmod'));
      expect(s.status).toBe(200);
      expect(s.headers).toMatchObject({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
      expect(s.headers['x-request-id']).toBeTruthy();
      expect(s.raw.startsWith('retry: 3000\n\n')).toBe(true);
      expect(s.events).toEqual([{ event: 'ready', data: { userId: 'tmod', unread: 1, resync: false } }]);
    });

    it('[ARCH-13.6] 세션 없음 · 틀린 쿠키 401 JSON, 비밀번호 변경 전용 세션 403 — 스트림을 열지 않는다', async () => {
      const a = await sse(null), b = await sse('nope');
      await addUser(pg.db, { id: 'ttemp', roles: ['modeler'], temp: true });
      const c = await sse(await login('ttemp'));
      await until(() => a.ended && b.ended && c.ended, '응답 끝');
      expect([a.status, b.status, c.status]).toEqual([401, 401, 403]);
      expect(JSON.parse(a.body)).toMatchObject({ code: 'AUTH_REQUIRED' });
      expect(hub().stats().connections).toBe(0);
    });

    it('HEAD는 스트림을 열지 않고 바로 끝난다', async () => {
      const r = await apis[0]!.app.inject({ method: 'HEAD', url: '/api/v1/events', cookies: { neodb_sid: await login('tmod') } });
      expect([r.statusCode, hub().stats().connections]).toEqual([200, 0]);
    });
  });

  describe('[MD-27] 알림', () => {
    it('[MD-27] 커밋되면 그 사람의 연결에만 — 프로세스가 둘이어도, 새 안 읽음 수와 함께(id 줄)', async () => {
      const c = await login('tmod');
      const a = await ready(c), b = await ready(c, { api: 1 }), other = await ready(await login('tda'), { api: 1 });
      const id = await add('tmod', { title: '새 알림' });
      await Promise.all([a.wait('notification'), b.wait('notification')]);
      for (const s of [a, b]) expect(s.of('notification')).toEqual([{ event: 'notification', id, data: { item: expect.objectContaining({ id, title: '새 알림', readAt: null }), unread: 1 } }]);
      await settle();
      expect(other.of('notification')).toEqual([]);
    });

    it('[MD-27] 볼 수 없는 문서의 알림 · 지어낸 신호(남의 알림 id · 없는 id · 깨진 글자)는 보내지 않는다', async () => {
      const s = await ready(await login('tmod'));
      await add('tmod', { targetKind: 'doc', docId: 'NONE' });
      const others = await add('tda');
      await tell('neodb_notify', JSON.stringify({ userId: 'tmod', id: others }));
      await tell('neodb_notify', JSON.stringify({ userId: 'tmod', id: '99999999' }));
      await tell('neodb_notify', '{깨짐');
      await tell(EVENTS_CHANNEL, '{깨짐');
      const ok = await add('tmod');
      await s.wait('notification');
      await settle();
      expect(s.of('notification').map((e) => e.id)).toEqual([ok]);
    });

    it('[MD-27] 다른 탭 · 다른 프로세스에서 읽으면 read — 바뀐 것이 없으면 보내지 않는다', async () => {
      const c = await login('tmod');
      const id = await add('tmod');
      const s = await ready(c, { api: 1 });
      await apis[0]!.call('POST', '/api/v1/notifications/read', { cookie: c, body: { ids: [id] } });
      await s.wait('read');
      await apis[0]!.call('POST', '/api/v1/notifications/read', { cookie: c, body: { ids: [id] } });
      await settle();
      expect(s.of('read').map((e) => e.data)).toEqual([{ unread: 0 }]);
    });
  });

  describe('[MD-27] 재연결(Last-Event-ID)', () => {
    it('[MD-27] 그보다 큰 내 알림을 오래된 것부터 다시 보낸다 — 볼 수 없는 것 · 남의 것은 빼고', async () => {
      const a = await add('tmod'); await add('tda'); const b = await add('tmod'); await add('tmod', { targetKind: 'doc', docId: 'NONE' }); const c = await add('tmod');
      const s = await ready(await login('tmod'), { last: a });
      await s.wait('notification', 2);
      expect(s.events.map((e) => [e.event, e.id])).toEqual([['ready', undefined], ['notification', b], ['notification', c]]);
      expect(s.of('ready')[0]!.data).toEqual({ userId: 'tmod', unread: 3, resync: false });
    });

    it('[MD-27] 200건을 넘게 놓쳤으면 보내지 않고 resync, 모양이 틀린 값은 없는 것으로', async () => {
      const first = await add('tmod');
      await pg.owner.pool.query("insert into notify.notifications (user_id, kind, event_key, title, href, target_kind) select 'tmod', 'sys', 'bulk:' || g, 't', '/', 'org' from generate_series(1, 201) g");
      const ck = await login('tmod');
      const s = await ready(ck, { last: first }), t = await ready(ck, { last: 'x; y' });
      await settle();
      expect(s.events.map((e) => [e.event, e.data.resync])).toEqual([['ready', true]]);
      expect(t.events.map((e) => [e.event, e.data.resync])).toEqual([['ready', false]]);
    });
  });

  describe('[ARCH-13.6] 세션 — bye 뒤 바로 끊고 아무것도 보내지 않는다', () => {
    it('[ARCH-13.6] 회수(다른 프로세스) → SESSION_REVOKED', async () => {
      const s = await ready(await login('tmod'));
      await apis[1]!.sessions.revokeAll('tmod');
      await until(() => s.ended, '끊김');
      expect(s.events.at(-1)).toEqual({ event: 'bye', data: { code: 'SESSION_REVOKED', reconnect: false } });
    });

    it('[ARCH-13.6][F-1242] 사용 기한을 과거로 바꾼 직후 다른 프로세스가 먼저 회수 → 이 프로세스의 SSE는 SESSION_EXPIRED(회수 트랜잭션이 정한 이유)', async () => {
      await addUser(pg.db, { id: 'tuntil', roles: ['modeler'] });
      const s = await ready(await login('tuntil'));
      const c2 = await login('tuntil');
      await pg.owner.pool.query("update iam.users set until = '2000-01-01' where id = 'tuntil'");
      // 다른 프로세스(apis[1])의 요청이 기한 지남을 먼저 보고 회수한다
      expect((await apis[1]!.me(c2)).body).toMatchObject({ code: 'SESSION_EXPIRED' });
      await until(() => s.ended, '끊김');
      expect(s.events.at(-1)).toEqual({ event: 'bye', data: { code: 'SESSION_EXPIRED', reconnect: false } });
    });

    it('[ARCH-13.6] 로그아웃 → 그 세션의 연결만 AUTH_REQUIRED(다른 기기는 그대로) — 다른 프로세스에 붙어 있어도', async () => {
      const c1 = await login('tmod'), c2 = await login('tmod');
      const s1 = await ready(c1, { api: 1 }), s2 = await ready(c2);
      await apis[0]!.call('POST', '/api/v1/auth/logout', { cookie: c1 });
      await until(() => s1.ended, '끊김');
      expect(s1.events.at(-1)!.data).toEqual({ code: 'AUTH_REQUIRED', reconnect: false });
      await settle();
      expect(s2.ended).toBe(false);
    });

    it('[ARCH-13.6] 같은 브라우저의 새 로그인 → 옛 세션의 연결을 바로 끊는다(60초 확인을 기다리지 않음, 다른 기기는 그대로) — 다른 프로세스에 붙어 있어도', async () => {
      const c1 = await login('tmod'), c2 = await login('tmod');
      const s1 = await ready(c1, { api: 1 }), s2 = await ready(c2);
      expect((await apis[0]!.login('tda', PW, c1)).status).toBe(200);
      await until(() => s1.ended, '끊김', 5_000);
      expect(s1.events.at(-1)).toEqual({ event: 'bye', data: { code: 'AUTH_REQUIRED', reconnect: false } });
      await settle();
      expect(s2.ended).toBe(false);
    });

    it('[ARCH-13.6] 유휴 만료 → 보내기 직전 확인에서 SESSION_EXPIRED, 그 알림은 보내지 않는다', async () => {
      const c = await login('tmod');
      const s = await ready(c);
      await pg.owner.pool.query("update iam.sessions set last_seen = now() - interval '31 minutes' where id = $1", [sid(c)]);
      await add('tmod');
      await until(() => s.ended, '끊김');
      expect(s.of('notification')).toEqual([]);
      expect(s.events.at(-1)!.data).toEqual({ code: 'SESSION_EXPIRED', reconnect: false });
    });

    it('[ARCH-13.6] 60초 확인이 알림 없이도 끝난 세션을 끊는다', async () => {
      const c = await login('tmod');
      const s = await ready(c);
      await pg.owner.pool.query("update iam.sessions set expires_at = now() - interval '1 minute' where id = $1", [sid(c)]);
      await hub().checkSessions();
      await until(() => s.ended, '끊김');
      expect(s.events.at(-1)!.data).toMatchObject({ code: 'SESSION_EXPIRED' });
    });

    it('[ARCH-13.6][BH-_shell-060] 사용 기한이 지난 계정의 연결은 세션 확인에서 SESSION_EXPIRED로 끊는다', async () => {
      const set = (until: string | null) => pg.owner.pool.query('update iam.users set until = $1 where id = $2', [until, 'tmod']);
      try {
        const s = await ready(await login('tmod'));
        await set('2020-01-31');
        await hub().checkSessions();
        await until(() => s.ended, '끊김');
        expect(s.events.at(-1)!.data).toEqual({ code: 'SESSION_EXPIRED', reconnect: false });
      } finally { await set(null); }
    });

    it('[ARCH-13.6] 붙기 · 하트비트 · 세션 확인 · 알림 보내기가 세션 유휴 시각을 늘리지 않는다', async () => {
      const c = await login('tmod');
      await pg.owner.pool.query("update iam.sessions set last_seen = now() - interval '10 minutes' where id = $1", [sid(c)]);
      const seen = async () => (await pg.owner.pool.query('select last_seen from iam.sessions where id = $1', [sid(c)])).rows[0].last_seen as Date;
      const before = await seen();
      const s = await ready(c);
      hub().beat();
      await hub().checkSessions();
      await add('tmod');
      await s.wait('notification');
      expect(s.raw).toContain(': hb\n\n');
      expect(await seen()).toEqual(before);
      // 보통 요청은 늘린다(대조)
      await apis[0]!.me(c);
      expect((await seen()).getTime()).toBeGreaterThan(before.getTime());
    });
  });

  describe('[MD-27] 다시 읽기 신호(changed)', () => {
    it('[MD-27] 결재 문서 — 볼 수 있는 사람에게만, 같은 대상은 1초로 묶는다', async () => {
      await pg.owner.pool.query("insert into appr.documents (id, type, line, req, key, why) values ('REQ-C', 'dict', '{da,final}', 'tmod', 'dict:C', '신청')");
      const a = await ready(await login('tmod')), b = await ready(await login('tmod2'));
      for (let i = 0; i < 5; i++) await tell(EVENTS_CHANNEL, JSON.stringify({ t: 'changed', what: 'approvals', id: 'REQ-C' }));
      await a.wait('changed');
      await settle(1300);
      expect(a.of('changed').map((e) => e.data)).toEqual([{ what: 'approvals', id: 'REQ-C' }]);
      expect(b.of('changed')).toEqual([]);
    });

    it('[MD-27] 작성 상태 · 모델 잠금 — model.view가 있는 사람에게', async () => {
      const a = await ready(await login('tmod'));
      await tell(EVENTS_CHANNEL, JSON.stringify({ t: 'changed', what: 'work', id: AREA }));
      await tell(MODEL_VERSION_STATE_CHANNEL, encodeModelVersionStateNotice({ areaId: AREA, ver: 1, event: 'frozen', state: 'edit', seq: 1, hash: null, docId: null, at: new Date().toISOString() }));
      await a.wait('changed', 2);
      expect(a.of('changed').map((e) => e.data).sort((x, y) => String(x.what).localeCompare(String(y.what)))).toEqual([{ what: 'model', id: AREA }, { what: 'work', id: AREA }]);
    });

    it('[F-1159] 사전 바뀜 — 결재 문서를 볼 수 없어도 dict.view가 있는 지금 쓸 수 있는 사람 모두에게 내용 없이 한 번, 멈춘 계정 · 지어낸 id는 보내지 않는다', async () => {
      await addUser(pg.db, { id: 'tstop', roles: ['modeler'] });
      const a = await ready(await login('tmod')), b = await ready(await login('tmod2'), { api: 1 }), c = await ready(await login('tstop'));
      // 세션은 살아 있는 채로 계정만 멈춤 — 60초 세션 확인 전이라도 받는 사람 판정(지금 DB)에서 빠진다
      await pg.db.update(schema.users).set({ status: 'stopped' }).where(sql`${schema.users.id} = 'tstop'`);
      await tell(EVENTS_CHANNEL, JSON.stringify({ t: 'changed', what: 'dict', id: 'T-00001' }));
      for (let i = 0; i < 3; i++) await tell(EVENTS_CHANNEL, JSON.stringify({ t: 'changed', what: 'dict', id: SSE_DICT_ID }));
      await Promise.all([a.wait('changed'), b.wait('changed')]);
      await settle(1300);
      expect(a.of('changed').map((e) => e.data)).toEqual([{ what: 'dict', id: SSE_DICT_ID }]);
      expect(b.of('changed').map((e) => e.data)).toEqual([{ what: 'dict', id: SSE_DICT_ID }]);
      expect(c.of('changed')).toEqual([]);
    });
  });

  describe('[ARCH-13.6] 자원', () => {
    it('[MD-27] 한 사람 10개를 넘으면 가장 오래된 연결을 TOO_MANY로 닫는다', async () => {
      const c = await login('tmod');
      const all: Stream[] = [];
      for (let i = 0; i < 11; i++) all.push(await ready(c));
      await until(() => all[0]!.ended, '첫 연결 끊김');
      expect(all[0]!.events.at(-1)!.data).toEqual({ code: 'TOO_MANY', reconnect: false });
      await settle();
      expect([all.filter((s) => s.ended).length, hub().stats().connections]).toEqual([1, 10]);
    });

    it('[ARCH-13.6] 화면이 끊으면 연결 · 타이머가 남지 않고 LISTEN 연결은 프로세스마다 하나', async () => {
      const c = await login('tmod');
      for (let i = 0; i < 3; i++) (await ready(c)).close();
      await until(() => hub().stats().connections === 0, '정리');
      expect(hub().stats()).toMatchObject({ connections: 0, users: 0, timers: 0 });
      const n = (await pg.owner.pool.query('select count(*)::int n from pg_stat_activity where application_name = $1', [EVENTS_APP_NAME])).rows[0].n;
      expect(n).toBe(2);
    });

    it('[ARCH-13.6] LISTEN 연결이 끊겼다 붙으면 모든 연결에 ready(resync) — 그 뒤 알림도 온다', async () => {
      const s = await ready(await login('tmod'));
      await pg.container.exec(['psql', '-U', 'neodb', '-d', pg.container.getDatabase(), '-c', `select pg_terminate_backend(pid) from pg_stat_activity where application_name = '${EVENTS_APP_NAME}'`]);
      await s.wait('ready', 2);
      expect(s.of('ready')[1]!.data).toMatchObject({ userId: 'tmod', resync: true });
      await add('tmod');
      await s.wait('notification');
    });

    it('[ARCH-13.6] 서버를 내리면 SHUTDOWN(reconnect) 뒤 닫고, 열린 연결 때문에 멈추지 않는다', async () => {
      const a = await startApi(appUrl(pg));
      await a.app.listen(0, '127.0.0.1');
      const s = await Stream.open((a.app.getHttpServer().address() as AddressInfo).port, await login('tmod'));
      await s.wait('ready');
      const t = Date.now();
      await a.close();
      expect(Date.now() - t).toBeLessThan(8_000);
      await until(() => s.ended, '끊김');
      expect(s.events.at(-1)).toEqual({ event: 'bye', data: { code: 'SHUTDOWN', reconnect: true } });
    });
  });
});
