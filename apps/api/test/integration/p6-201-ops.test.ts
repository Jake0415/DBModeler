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
const ACCOUNTS: Record<string, Role[]> = { tadm: ['admin'], tmod: ['modeler'], town: ['owner'] };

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
    const p2 = await req('GET', `/audit/events/export?period=all&part=${parts}`, { who: 'tadm' });
    expect(p2.status).toBe(200);
    // 앞 조각 내보내기 감사 한 줄이 더해졌다(내보내기도 감사 기록 — 맞은 행에 든다)
    const n2 = n + 1;
    expect(csv(p2).split('\r\n')[0]).toContain(`${parts}개 중 ${parts}번째(전체 ${n2}건)`);
    expect(csv(p2).trimEnd().split('\r\n').length - 2).toBe(n2 - AUDIT_EXPORT_MAX * (parts - 1));
    for (const bad of [String(parts + 1), '0', 'abc', '1.0']) {
      const r = await req('GET', `/audit/events/export?period=all&part=${bad}`, { who: 'tadm' });
      expect([r.status, r.body.code, r.body.field], bad).toEqual([400, 'VALIDATION_FORMAT', 'part']);
    }
    const audits = (await own(`select target, why, after from audit.events where act = '내려받기 — 감사 로그' order by id`)).rows as Array<{ target: string; why: string; after: { part?: number; parts?: number } }>;
    expect(audits.map((a) => [a.target, a.after.part, a.after.parts])).toEqual([[`감사 로그 ${AUDIT_EXPORT_MAX}건`, 1, parts], [`감사 로그 ${n + 1 - AUDIT_EXPORT_MAX * (parts - 1)}건`, parts, parts]]);
    // 상한 안이면 part 없이도 그대로(전과 같다)
    const small = await req('GET', `/audit/events/export?period=all&act=${encodeURIComponent(OPS_ALERT_ACK_ACT)}`, { who: 'tadm' });
    expect(small.status).toBe(200);
  });
});
