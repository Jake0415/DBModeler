import 'reflect-metadata';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { AUDIT_EXPORT_MAX, OPS_ALERT_ACK_ACT, type Role } from '@neodb/domain';
import { PW, addUser, appUrl, startApi, type Reply, type TestApi } from './api.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P6-201 통합 — 시스템 상태(ops 조각 3 operation): 권한 settings(가드 403) · 부분 응답(/readyz 2초) · no-store · 카드 신선도 ·
// 점검 30분 멈춤 → api가 ‘점검 멈춤’ 알림(ops.open_checks_stale — 한 번만) · 앱 역할은 ops.alerts에 직접 못 씀(0048) ·
// [확인] 행 잠금 → opsAckGate → If-Match → ack · 감사 같은 트랜잭션 · 목록 커서. F-1421 감사 내보내기 나눠 받기(422 · part · 400 · 조각마다 감사).
// worker가 쓰는 점검 행은 소유 계정으로 넣는다(점검 · 전이 실행은 apps/worker 통합 시험).
type Method = 'GET' | 'POST';
const ACCOUNTS: Record<string, Role[]> = { tadm: ['admin'], tadm2: ['admin'], tmod: ['modeler'], town: ['owner'] };

describe('통합: 시스템 상태 · 운영 알림 · 감사 내보내기 나눠 받기(T-P6-201)', () => {
  let pg: TestPg;
  let api: TestApi;
  let svc: Server;
  const ck: Record<string, string> = {};
  const prevUrls = process.env.OPS_READYZ_URLS;

  async function req(method: Method, url: string, o: { who?: string; ifMatch?: string } = {}): Promise<Reply> {
    const headers: Record<string, string> = {};
    if (o.ifMatch !== undefined) headers['if-match'] = o.ifMatch;
    const res = await api.app.inject({ method, url: `/api/v1${url}`, headers, ...(o.who ? { cookies: { neodb_sid: ck[o.who]! } } : {}) });
    let body: Record<string, unknown> = {};
    try { body = res.json(); } catch { body = { raw: res.body }; }
    return { status: res.statusCode, body, cookie: null, headers: res.headers as Record<string, unknown>, raw: res.body };
  }
  /** CSV 본문 — 앞 BOM(U+FEFF) 뺌 */
  const csv = (r: Reply) => (r.raw.charCodeAt(0) === 0xfeff ? r.raw.slice(1) : r.raw);
  const err = (r: Reply) => [r.status, r.body.code, (r.body.detail as { reason?: string } | undefined)?.reason];
  const own = (q: string, p: unknown[] = []) => pg.owner.pool.query(q, p);
  /** 이 DB에서 잠금을 기다리는 연결 수 — 취소 신호가 닿을 시간(0.5초)까지 0이 되기를 기다린다 */
  const lockWaiters = async (): Promise<number> => {
    let n = -1;
    for (let i = 0; i < 10; i++) {
      n = (await own(`select count(*)::int n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and pid <> pg_backend_pid()`)).rows[0].n as number;
      if (n === 0) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    return n;
  };
  const putCheck = (key: string, level: string, value: object, minAgo: number) =>
    own(`insert into ops.checks (key, level, value, measured_at) values ($1, $2, $3, now() - make_interval(mins => $4))
      on conflict (key) do update set level = excluded.level, value = excluded.value, measured_at = excluded.measured_at`, [key, level, JSON.stringify(value), minAgo]);
  const openAlert = async (key: string, level = 'fail', state = 'open'): Promise<{ id: string; rev: number }> => {
    const { rows } = await own(`insert into ops.alerts (key, level, what, to_roles, state, resolved_at) values ($1, $2, $3, '{admin}', $4, case when $4 = 'resolved' then now() end) returning id, rev`, [key, level, `${key} 알림 글`, state]);
    return { id: rows[0].id as string, rev: rows[0].rev as number };
  };

  beforeAll(async () => {
    // 서비스 준비 상태 — api-1 정상 · api-2 503 · collab 답 없음(2초 넘김) · 나머지 주소 없음
    svc = createServer((rq, rs) => {
      if (rq.url === '/ok') { rs.writeHead(200).end('{}'); return; }
      if (rq.url === '/bad') { rs.writeHead(503).end('{}'); return; }
      // /slow — 답하지 않는다
    });
    await new Promise<void>((r) => svc.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(svc.address() as AddressInfo).port}`;
    process.env.OPS_READYZ_URLS = `neodb-api-1=${base}/ok,neodb-api-2=${base}/bad,neodb-erd-collab=${base}/slow`;
    pg = await startMigratedPg();
    api = await startApi(appUrl(pg));
    for (const [id, roles] of Object.entries(ACCOUNTS)) {
      await addUser(pg.db, { id, roles });
      await pg.db.update(schema.users).set({ name: `시험 ${id}` }).where(eq(schema.users.id, id));
      const r = await api.login(id, PW);
      expect(r.status, `${id} 로그인`).toBe(200);
      ck[id] = r.cookie!;
    }
  });
  afterAll(async () => {
    if (prevUrls === undefined) delete process.env.OPS_READYZ_URLS; else process.env.OPS_READYZ_URLS = prevUrls;
    svc?.closeAllConnections();
    await new Promise((r) => svc?.close(r));
    await api?.close();
    await pg?.stop();
  });

  it('[BH-ops-status-001] settings가 없으면 세 operation 모두 403(가드) · 로그인 없으면 401', async () => {
    for (const who of ['tmod', 'town']) {
      expect((await req('GET', '/ops/status', { who })).status, who).toBe(403);
      expect((await req('GET', '/ops/alerts', { who })).status, who).toBe(403);
      expect((await req('POST', '/ops/alerts/7a3e1b2c-0000-4000-8000-000000000001/ack', { who, ifMatch: '1' })).status, who).toBe(403);
    }
    expect((await req('GET', '/ops/status')).status).toBe(401);
  });

  it('[§8.6] 한 번도 점검하지 않음 — 측정 안 됨(카드 전부 none) · 점검 멈춤 알림은 열지 않음 · no-store · 서비스 부분 응답(2초)', async () => {
    const t0 = Date.now();
    const r = await req('GET', '/ops/status', { who: 'tadm' });
    expect(r.status, r.raw).toBe(200);
    expect(Date.now() - t0).toBeLessThan(4000);
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.body).toMatchObject({ at: null, fresh: 'none', nextCheckAt: null, disk: null, queue: null, alerts: [] });
    expect(Object.values(r.body.cards as object).every((c: { fresh: string }) => c.fresh === 'none')).toBe(true);
    const lv = Object.fromEntries((r.body.services as Array<{ name: string; level: string }>).map((s) => [s.name, s.level]));
    expect(lv).toEqual({ 'neodb-web': 'unk', 'neodb-api-1': 'ok', 'neodb-api-2': 'fail', 'neodb-erd-collab': 'unk', 'neodb-job-worker': 'unk', 'neodb-postgres': 'ok' });
    expect((await own(`select count(*)::int n from ops.alerts`)).rows[0].n).toBe(0);
  });

  it('[§8.6 · T-08] 신선한 점검 → 값 · 카드 fresh, 30분 넘게 멈추면 이 요청이 ‘점검 멈춤’ 알림을 한 번만 연다(두 번 불러도 하나)', async () => {
    await putCheck('disk.data', 'ok', { usedBytes: 50, totalBytes: 100, pct: 50 }, 3);
    await putCheck('queue', 'ok', { wait: 1, run: 0, fail24: 0 }, 2);
    await putCheck('checks.stale', 'ok', {}, 1);
    const f = await req('GET', '/ops/status', { who: 'tadm' });
    expect(f.status, f.raw).toBe(200);
    expect(f.body).toMatchObject({ fresh: 'fresh', queue: { wait: 1, run: 0, fail24: 0 }, cards: { disk: { fresh: 'fresh' }, queue: { fresh: 'fresh' }, backup: { fresh: 'none', at: null } } });
    expect((f.body.disk as unknown[])[0]).toMatchObject({ key: 'data', pct: 50 });
    // 점검 멈춤 — 모든 점검이 40분 전
    await own(`update ops.checks set measured_at = now() - interval '40 minutes'`);
    const s1 = await req('GET', '/ops/status', { who: 'tadm' });
    const s2 = await req('GET', '/ops/status', { who: 'tadm' });
    expect(s1.body.fresh).toBe('stale');
    const stale = (s1.body.alerts as Array<{ key: string; level: string; what: string; to: string[] }>).filter((a) => a.key === 'checks.stale');
    expect(stale).toHaveLength(1);
    // 받는 사람 = rules opsRecipients(checks.stale은 기관 담당자 함께 받는 키가 아니다 — Admin이 있으면 Admin만)
    expect(stale[0]).toMatchObject({ level: 'fail', to: ['admin'] });
    expect(stale[0]!.what).toMatch(/^40분 동안 상태 확인이 돌지 않았습니다\./);
    expect((s2.body.alerts as unknown[]).length).toBe(1);
    expect((await own(`select count(*)::int n from ops.alerts where key = 'checks.stale'`)).rows[0].n).toBe(1);
  });

  it('[0048 · T-14] 앱 역할은 ops.alerts에 직접 쓰지 못한다(열기는 SECURITY DEFINER 함수만) · ACK 열은 갱신 가능', async () => {
    await expect(pg.pool.query(`insert into ops.alerts (key, level, what) values ('disk.data', 'fail', 'x')`)).rejects.toThrow(/permission denied/);
    await expect(pg.pool.query(`update ops.alerts set level = 'warn'`)).rejects.toThrow(/permission denied/);
    await expect(pg.pool.query(`insert into ops.checks (key, level, measured_at) values ('clock', 'ok', now())`)).rejects.toThrow(/permission denied/);
    await expect(pg.pool.query(`update ops.alerts set rev = rev where false`)).resolves.toBeDefined();
  });

  it('[BH-ops-status-018 · 019] [확인] — If-Match 없음 400 · rev 다름 409 · 확인 + 감사 같은 트랜잭션 · 다시 확인 409 acked · 해결됨 409 resolved · 없음 404', async () => {
    const a = await openAlert('disk.data');
    expect(err(await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm' }))).toEqual([400, 'VALIDATION_MALFORMED', undefined]);
    expect(err(await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: '9' }))[1]).toBe('CONFLICT_STALE_REVISION');
    const ok = await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: `"${a.rev}"` });
    expect(ok.status, ok.raw).toBe(200);
    expect(ok.headers.etag).toBe(`"${a.rev + 1}"`);
    expect(ok.body).toMatchObject({ id: a.id, state: 'open', rev: a.rev + 1, ack: { byId: 'tadm', byName: '시험 tadm' } });
    const audit = (await own(`select act, target, why, kind, actor_id from audit.events where act = $1`, [OPS_ALERT_ACK_ACT])).rows;
    expect(audit).toEqual([{ act: OPS_ALERT_ACK_ACT, target: 'disk.data', why: 'disk.data 알림 글', kind: 'admin', actor_id: 'tadm' }]);
    expect(err(await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: String(a.rev + 1) }))).toEqual([409, 'CONFLICT_STATE', 'acked']);
    const done = await openAlert('backup.run', 'fail', 'resolved');
    expect(err(await req('POST', `/ops/alerts/${done.id}/ack`, { who: 'tadm', ifMatch: '1' }))).toEqual([409, 'CONFLICT_STATE', 'resolved']);
    expect(err(await req('POST', '/ops/alerts/7a3e1b2c-0000-4000-8000-0000000000ff/ack', { who: 'tadm', ifMatch: '1' }))).toEqual([404, 'NOT_FOUND', 'not_found']);
    expect(err(await req('POST', '/ops/alerts/not-a-uuid/ack', { who: 'tadm', ifMatch: '1' }))).toEqual([404, 'NOT_FOUND', 'not_found']);
  });

  it('[TP6201-08] [확인] 계약 순서 — 잠금 → opsAckGate → If-Match: 없는 알림 · 해결된 · 확인된 알림은 If-Match가 없거나 틀려도 404 · 409, 가드 · 서비스 403 모두 detail.reason no_perm', async () => {
    expect(err(await req('POST', '/ops/alerts/7a3e1b2c-0000-4000-8000-0000000000fe/ack', { who: 'tadm' }))).toEqual([404, 'NOT_FOUND', 'not_found']);
    expect(err(await req('POST', '/ops/alerts/7a3e1b2c-0000-4000-8000-0000000000fe/ack', { who: 'tadm', ifMatch: 'x' }))).toEqual([404, 'NOT_FOUND', 'not_found']);
    const done = await openAlert('clock', 'warn', 'resolved');
    expect(err(await req('POST', `/ops/alerts/${done.id}/ack`, { who: 'tadm' }))).toEqual([409, 'CONFLICT_STATE', 'resolved']);
    const a = await openAlert('version', 'fail');
    expect((await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: String(a.rev) })).status).toBe(200);
    expect(err(await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm' }))).toEqual([409, 'CONFLICT_STATE', 'acked']);
    // 가드 403(settings 없음) — 본문 detail.reason no_perm(계약 opsAckAlert)
    const g = await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tmod', ifMatch: '1' });
    expect(err(g)).toEqual([403, 'FORBIDDEN', 'no_perm']);
    // 서비스 재검사 403 — 로그인 뒤 Admin 역할을 거둔 세션(가드는 세션 역할로 통과할 수도, 거부할 수도 있다 — 어느 쪽이든 reason no_perm)
    const b = await openAlert('restart', 'warn');
    await own(`delete from iam.user_roles where user_id = 'tadm2'`);
    try {
      expect(err(await req('POST', `/ops/alerts/${b.id}/ack`, { who: 'tadm2' }))).toEqual([403, 'FORBIDDEN', 'no_perm']);
    } finally {
      await own(`insert into iam.user_roles (user_id, role) values ('tadm2', 'admin') on conflict do nothing`);
    }
  });

  it('[TP6201-04] 상태 API 요청 전체 2초 — 필수 DB 읽기를 끝내지 못하면 2초 안에 503 SERVER_UNAVAILABLE(질의 취소), 응답 없는 서비스는 확인 안 됨으로 부분 결과', async () => {
    const c = await pg.owner.pool.connect();
    try {
      await c.query('begin');
      await c.query('lock table ops.checks in access exclusive mode');
      const t0 = Date.now();
      const r = await req('GET', '/ops/status', { who: 'tadm' });
      const took = Date.now() - t0;
      expect([r.status, r.body.code], r.raw.slice(0, 300)).toEqual([503, 'SERVER_UNAVAILABLE']);
      expect(r.body.detail).toEqual({ retryAfter: 30 });
      expect(r.headers['retry-after']).toBe('30');
      expect(took).toBeLessThan(2_600);
      // 잠금을 쥔 채로(풀기 전에) — 질의가 취소돼 잠금 대기가 남지 않는다(TP6201-RR1-03)
      expect(await lockWaiters()).toBe(0);
      await c.query('rollback');
    } finally {
      await c.query('rollback').catch(() => {});
      c.release();
    }
    const t1 = Date.now();
    const ok = await req('GET', '/ops/status', { who: 'tadm' });
    expect(ok.status, ok.raw.slice(0, 300)).toBe(200);
    expect(Date.now() - t1).toBeLessThan(2_600);
    expect(Object.fromEntries((ok.body.services as Array<{ name: string; level: string }>).map((s) => [s.name, s.level]))['neodb-erd-collab']).toBe('unk');
  });

  it('[TP6201-RR1-03] 마감은 요청 진입부터 — 가드의 세션 조회가 막혀도 2초 안에 503, 잠금을 풀기 전에 그 질의가 취소됐다(503 뒤 질의가 남지 않음)', async () => {
    const c = await pg.owner.pool.connect();
    let pending: Promise<unknown> | null = null;
    try {
      await c.query('begin');
      await c.query('lock table iam.sessions in access exclusive mode');
      const t0 = Date.now();
      pending = req('GET', '/ops/status', { who: 'tadm' });
      const r = await Promise.race([pending as Promise<Reply>, new Promise<null>((res) => setTimeout(() => res(null), 4_000))]);
      const took = Date.now() - t0;
      expect(r && [r.status, r.body.code], '4초 안에 답이 없음').toEqual([503, 'SERVER_UNAVAILABLE']);
      expect(took).toBeLessThan(2_600);
      expect(await lockWaiters()).toBe(0);
      await c.query('rollback');
    } finally {
      await c.query('rollback').catch(() => {});
      c.release();
      await pending?.catch(() => {});
    }
    expect((await req('GET', '/ops/status', { who: 'tadm' })).status).toBe(200);
  });

  it('[확인] 감사를 남기지 못하면 500 SERVER_AUDIT_FAILED — 확인도 남지 않는다(같은 트랜잭션)', async () => {
    const a = await openAlert('cert.tls', 'warn');
    // 감사 쓰기만 막는다 — 이 시험 동안 앱 역할의 audit.events INSERT를 거둔다
    await own(`revoke insert on audit.events from neodb_app`);
    try {
      expect(err(await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: String(a.rev) }))[0]).toBe(500);
      expect((await req('POST', `/ops/alerts/${a.id}/ack`, { who: 'tadm', ifMatch: String(a.rev) })).body.code).toBe('SERVER_AUDIT_FAILED');
    } finally {
      await own(`grant insert on audit.events to neodb_app`);
    }
    expect((await own(`select acked_at, rev from ops.alerts where id = $1`, [a.id])).rows[0]).toEqual({ acked_at: null, rev: a.rev });
  });

  it('[목록] 열린 것 처음 발생 순 · 해결된 것 최근 순 · 커서(같은 state만) · 잘못된 질의 400', async () => {
    const open = await req('GET', '/ops/alerts?limit=1', { who: 'tadm' });
    expect(open.status, open.raw).toBe(200);
    expect((open.body.items as unknown[]).length).toBe(1);
    expect(open.body.nextCursor).toEqual(expect.any(String));
    const next = await req('GET', `/ops/alerts?limit=200&cursor=${open.body.nextCursor}`, { who: 'tadm' });
    const all = await req('GET', '/ops/alerts', { who: 'tadm' });
    expect([...(open.body.items as Array<{ id: string }>), ...(next.body.items as Array<{ id: string }>)].map((x) => x.id)).toEqual((all.body.items as Array<{ id: string }>).map((x) => x.id));
    expect(next.body.nextCursor).toBeNull();
    const res = await req('GET', '/ops/alerts?state=resolved', { who: 'tadm' });
    expect((res.body.items as Array<{ state: string }>).every((x) => x.state === 'resolved')).toBe(true);
    for (const q of ['state=x', 'limit=0', 'limit=201', 'cursor=@@', `state=resolved&cursor=${open.body.nextCursor}`]) {
      expect(err(await req('GET', `/ops/alerts?${q}`, { who: 'tadm' }))[1], q).toBe('VALIDATION_MALFORMED');
    }
  });

  it('[F-1421] 감사 내보내기 — 상한 초과 + part 없음 422(detail total · max · parts) · part 조각 · parts 밖 400 · 조각마다 감사', async () => {
    await own(`insert into audit.events (act, target, why, kind, actor_id, actor_name) select '시험 행', 'x' || g, '', 'admin', 'tadm', '시험 tadm' from generate_series(1, ${AUDIT_EXPORT_MAX + 5}) g`);
    const { rows: [{ n }] } = await own(`select count(*)::int n from audit.events`);
    const parts = Math.ceil(n / AUDIT_EXPORT_MAX);
    const many = await req('GET', '/audit/events/export?period=all', { who: 'tadm' });
    expect(many.status, many.raw.slice(0, 300)).toBe(422);
    expect(many.body).toMatchObject({ code: 'AUDIT_EXPORT_TOO_MANY', detail: { total: n, max: AUDIT_EXPORT_MAX, parts } });
    const p1 = await req('GET', '/audit/events/export?period=all&part=1', { who: 'tadm' });
    expect(p1.status).toBe(200);
    expect(csv(p1).trimEnd().split('\r\n').length - 2).toBe(AUDIT_EXPORT_MAX);
    expect(csv(p1).split('\r\n')[0]).toContain(`${parts}개 중 1번째(전체 ${n}건)`);
    expect(decodeURIComponent(String(p1.headers['content-disposition']))).toContain(`_1-${parts}.csv`);
    // 2번째 이후 조각은 첫 조각의 기준점(TP6201-01)을 싣는다 — 앞 조각의 내보내기 감사 한 줄이 더해져도 같은 집합(전체 n건)
    const anchor = String(p1.headers['x-audit-export-anchor']);
    const p2 = await req('GET', `/audit/events/export?period=all&part=${parts}&anchor=${anchor}`, { who: 'tadm' });
    expect(p2.status).toBe(200);
    expect(csv(p2).split('\r\n')[0]).toContain(`${parts}개 중 ${parts}번째(전체 ${n}건)`);
    expect(csv(p2).trimEnd().split('\r\n').length - 2).toBe(n - AUDIT_EXPORT_MAX * (parts - 1));
    for (const bad of [String(parts + 1), '0', 'abc', '1.0']) {
      const r = await req('GET', `/audit/events/export?period=all&part=${bad}&anchor=${anchor}`, { who: 'tadm' });
      expect([r.status, r.body.code, r.body.field], bad).toEqual([400, 'VALIDATION_FORMAT', 'part']);
    }
    const audits = (await own(`select target, why, after from audit.events where act = '내려받기 — 감사 로그' order by id`)).rows as Array<{ target: string; why: string; after: { part?: number; parts?: number } }>;
    expect(audits.map((a) => [a.target, a.after.part, a.after.parts])).toEqual([[`감사 로그 ${AUDIT_EXPORT_MAX}건`, 1, parts], [`감사 로그 ${n - AUDIT_EXPORT_MAX * (parts - 1)}건`, parts, parts]]);
    // 상한 안이면 part 없이도 그대로(전과 같다)
    const small = await req('GET', `/audit/events/export?period=all&act=${encodeURIComponent(OPS_ALERT_ACK_ACT)}`, { who: 'tadm' });
    expect(small.status).toBe(200);
  });

  it('[TP6201-01] 감사 내보내기 기준점 — 첫 요청이 준 기준점(anchor)으로 모든 조각이 같은 집합을 나눈다: 조각 사이 감사 행이 늘어도 원본 행이 정확히 한 번씩', async () => {
    const many = await req('GET', '/audit/events/export?period=all', { who: 'tadm' });
    expect(many.status).toBe(422);
    const anchor = String(many.headers['x-audit-export-anchor'] ?? '');
    // 서버 서명이 붙은 기준점(TP6201-RR1-01) — `<id 상한>.<기준 시각 ms>.<서명>`
    expect(anchor).toMatch(/^\d+\.\d+\.[A-Za-z0-9_-]{43}$/);
    const { total, parts } = many.body.detail as { total: number; parts: number };
    const base = (await own(`select count(*)::int n from audit.events`)).rows[0].n as number;
    expect(total).toBe(base);
    const lines: string[] = [];
    for (let p = 1; p <= parts; p++) {
      const r = await req('GET', `/audit/events/export?period=all&part=${p}&anchor=${anchor}`, { who: 'tadm' });
      expect(r.status, r.raw.slice(0, 300)).toBe(200);
      expect(r.headers['x-audit-export-anchor']).toBe(anchor);
      expect(csv(r).split('\r\n')[0]).toContain(`${parts}개 중 ${p}번째(전체 ${total}건)`);
      lines.push(...csv(r).trimEnd().split('\r\n').slice(2));
      // 조각 사이에 다른 활동의 감사 행이 늘어난다(내보내기 감사 + 새 행)
      await own(`insert into audit.events (act, target, why, kind, actor_id, actor_name) values ('조각 사이 새 행', 'y${p}', '', 'admin', 'tadm', '시험 tadm')`);
    }
    expect(lines).toHaveLength(total);
    expect(new Set(lines).size).toBe(total);
    expect(lines.some((l) => l.includes('조각 사이 새 행'))).toBe(false);
    // 2번째 이후 조각은 기준점이 있어야 한다 · 꼴이 틀린 기준점 400
    for (const q of [`part=2`, `part=1&anchor=abc`, `part=1&anchor=1.1`]) {
      const r = await req('GET', `/audit/events/export?period=all&${q}`, { who: 'tadm' });
      expect([r.status, r.body.code, r.body.field], q).toEqual([400, 'VALIDATION_FORMAT', 'anchor']);
    }
  });

  it('[TP6201-RR1-01] 감사 내보내기 기준점 — 서버가 발급한 기준점은 그 필터 · 조회 범위에 묶인다: 다른 기간 · 종류 · 검색 · 내용 · 대상 · 사람에 붙이거나 값을 바꾸면 400, 같은 필터는 조각 정상', async () => {
    const many = await req('GET', '/audit/events/export?period=all', { who: 'tadm' });
    expect(many.status).toBe(422);
    const anchor = String(many.headers['x-audit-export-anchor'] ?? '');
    const [upto, at, sig] = anchor.split('.');
    const bad = (r: Reply, what: string) => expect([r.status, r.body.code, r.body.field], what).toEqual([400, 'VALIDATION_FORMAT', 'anchor']);
    // 같은 필터 · 같은 사람 → 조각 정상
    expect((await req('GET', `/audit/events/export?period=all&part=2&anchor=${anchor}`, { who: 'tadm' })).status).toBe(200);
    // 다른 필터에 붙임
    for (const f of ['period=365', 'period=30', 'period=all&kind=role', 'period=all&q=%EC%8B%9C%ED%97%98', 'period=all&act=x', 'period=all&target=y']) {
      bad(await req('GET', `/audit/events/export?${f}&part=1&anchor=${anchor}`, { who: 'tadm' }), f);
    }
    // 같은 필터라도 다른 사람(같은 역할 관리자)에게는 무효 — 조회 범위는 사람마다 서버가 정한다
    bad(await req('GET', `/audit/events/export?period=all&part=1&anchor=${anchor}`, { who: 'tadm2' }), 'tadm2');
    // 값 변조 — id 상한 · 기준 시각 · 서명 · 서명 없는 옛 꼴
    const flip = (s: string) => `${s.slice(0, -1)}${s.endsWith('A') ? 'B' : 'A'}`;
    for (const [what, a] of [
      ['upto', `${BigInt(upto!) + 1000n}.${at}.${sig}`], ['upto-0', `0.${at}.${sig}`], ['at', `${upto}.${Number(at) - 1000}.${sig}`],
      ['sig', `${upto}.${at}.${flip(sig!)}`], ['no-sig', `${upto}.${at}`],
    ] as const) {
      bad(await req('GET', `/audit/events/export?period=all&part=1&anchor=${a}`, { who: 'tadm' }), what);
    }
  });
});
