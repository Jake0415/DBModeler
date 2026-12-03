import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '@neodb/db';
import type { Actor, Role } from '@neodb/domain';
import type { Pool, PoolClient } from 'pg';
import { AuditLogController } from '../../src/audit/audit-log.controller.js';
import { AuditLogModule } from '../../src/audit/audit-log.module.js';
import { AuditLogService, type AuditListPage } from '../../src/audit/audit-log.service.js';
import { auditorVisibleAct } from '../../src/audit/kinds.js';
import { parseAuditListQuery } from '../../src/audit/query.js';
import { IT_ROLE_PASSWORDS, startMigratedPg, type TestPg } from './pg.js';

// T-P1-06 감사 조회 API 통합 시험 — 실제 월 파티션 표(audit.events)에 두 달 걸친 기록을 넣고,
// 앱 계정(neodb_app) 연결로 AuditLogService를 돌린다. 추적 ID: R-15(감사 로그 보기 — 역할별 범위).

/** 서버 시각 고정 — 30일 = [2026-02-08 12:00, 2026-03-10 12:05) 는 2월 · 3월 두 파티션에 걸친다 */
const NOW = new Date('2026-03-10T12:00:00Z');

interface Row {
  at: string;
  act: string;
  actor?: [string, string] | null;
  target?: string;
  why?: string;
  kind?: 'admin' | 'work';
  result?: 'ok' | 'denied' | 'failed';
  before?: object;
  after?: object;
}

/** 넣는 기록 — 이름(키)으로 기대값을 적는다 */
const ROWS: Record<string, Row> = {
  r01: { at: '2026-02-09T00:00:00Z', act: '로그인', actor: ['kim', '김민수'] },
  r02: { at: '2026-02-15T03:00:00Z', act: '로그인 실패', actor: null, target: 'kim', result: 'failed' },
  r03: { at: '2026-02-28T23:59:59.999999Z', act: '비밀번호 변경', actor: ['lee', '이영희'], target: 'lee' }, // 2월 마지막 순간
  r04: {
    at: '2026-03-01T00:00:00Z', act: '설정 변경', actor: ['admin', '관리자'], target: '보존 기간', why: '정책 100%_반영', kind: 'admin',
    before: { days: 30 }, after: { days: 365, note: '비밀 아님' },
  },
  r05: { at: '2026-03-02T09:00:00Z', act: '내려받기 — 표준 사전', actor: ['aud1', '감리인'], target: '표준 사전' },
  r06: { at: '2026-03-03T09:00:00Z', act: '용어 공표', actor: ['da1', '정다은'], target: '고객번호' },
  r07: { at: '2026-03-04T09:00:00Z', act: '사전 반영 승인', actor: ['da1', '정다은'], target: '고객 번호' },
  // 같은 시각(마이크로초까지) 세 건 + 같은 밀리초의 다음 마이크로초 한 건 — 커서가 id로 갈라야 한다
  r08a: { at: '2026-03-05T10:00:00.123456Z', act: '로그인', actor: ['p1', '박일'] },
  r08b: { at: '2026-03-05T10:00:00.123456Z', act: '로그인', actor: ['p2', '박이'] },
  r08c: { at: '2026-03-05T10:00:00.123456Z', act: '로그인', actor: ['p3', '박삼'] },
  r09: { at: '2026-03-05T10:00:00.123457Z', act: '로그인', actor: ['p4', '박사'] },
  r10: { at: '2026-03-06T00:00:00Z', act: '영구 삭제', actor: ['admin', '관리자'], target: 'old', kind: 'admin' }, // 목록에서 늘 빠짐
  r11: { at: '2026-03-10T11:59:00Z', act: '로그인', actor: ['kim', '김민수'] },
  r13: { at: '2026-03-10T12:10:00Z', act: '로그인', actor: ['fut', '미래'] }, // 서버 시각 + 허용 오차(5분) 뒤 — 빠짐
  // 30일 밖 · 1년 안
  r14: { at: '2026-02-08T11:59:59Z', act: '로그인', actor: ['kim', '김민수'] },
  r15: { at: '2025-12-20T00:00:00Z', act: '용어 공표', actor: ['da1', '정다은'], target: '주소' },
  r16: { at: '2025-12-21T00:00:00Z', act: '영구 삭제', actor: ['admin', '관리자'], target: 'older', kind: 'admin' },
  // 1년 밖
  r17: { at: '2025-01-15T00:00:00Z', act: '로그인', actor: ['kim', '김민수'] },
};

const IN_30 = ['r01', 'r02', 'r03', 'r04', 'r05', 'r06', 'r07', 'r08a', 'r08b', 'r08c', 'r09', 'r11'];

const actor = (roles: Role[], extra: Partial<Actor> = {}): Actor => ({ id: 'u', name: 'u', roles, systems: ['ERP'], status: 'active', ...extra });
const ADMIN = actor(['admin']);
const AUDITOR = actor(['auditor'], { kind: 'aud', until: '2999-12-31' });

/** 질의 문자열 → 한 페이지(서버 시각 고정) */
const list = (svc: AuditLogService, me: Actor, raw: Record<string, string> = {}, now = NOW) => svc.list(me, parseAuditListQuery(raw), now);

/** 실행 계획 JSON에서 읽는 표 이름 */
function relations(plan: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(plan)) for (const p of plan) relations(p, out);
  else if (plan && typeof plan === 'object') {
    for (const [k, v] of Object.entries(plan)) {
      if (k === 'Relation Name' && typeof v === 'string') out.add(v);
      else relations(v, out);
    }
  }
  return out;
}

describe('[T-P1-06] 감사 조회 API — 실제 파티션 표 · 앱 계정(neodb_app)', () => {
  let pg: TestPg;
  let svc: AuditLogService;
  /** 키 → DB 순번 */
  const ids = new Map<string, string>();
  /** 실행 계획 확인용 — 서비스가 보낸 SQL을 그대로 잡는 앱 계정 연결 */
  let cap: { db: Db; pool: Pool };
  const sent: { text: string; values: unknown[] }[] = [];

  beforeAll(async () => {
    pg = await startMigratedPg();
    svc = new AuditLogService(pg.db);
    // 기록의 달마다 파티션(소유 계정 — 앱 계정은 DDL 권한 없음)
    const months = new Set(Object.values(ROWS).map((r) => r.at.slice(0, 7)));
    for (const m of months) await pg.owner.pool.query('select audit.ensure_events_partition($1::timestamptz)', [`${m}-15T00:00:00Z`]);
    // 넣는 순서 = 키 순서(같은 시각은 id로 갈림)
    for (const [key, r] of Object.entries(ROWS)) {
      const { rows } = await pg.owner.pool.query<{ id: string }>(
        `insert into audit.events (at, actor_id, actor_name, act, target, why, kind, result, sys_code, before, after)
         values ($1, $2, $3, $4, $5, $6, $7, $8, 'ERP', $9, $10) returning id::text as id`,
        [r.at, r.actor?.[0] ?? null, r.actor?.[1] ?? null, r.act, r.target ?? '', r.why ?? '', r.kind ?? 'work', r.result ?? 'ok',
          r.before ? JSON.stringify(r.before) : null, r.after ? JSON.stringify(r.after) : null]);
      ids.set(key, rows[0]!.id);
    }
    const c0 = pg.container;
    cap = createDb(`postgres://neodb_app:${IT_ROLE_PASSWORDS.neodb_app}@${c0.getHost()}:${c0.getPort()}/neodb_it`, 1);
    cap.pool.on('connect', (c: PoolClient) => {
      const orig = c.query.bind(c) as (...a: unknown[]) => unknown;
      (c as unknown as { query: (...a: unknown[]) => unknown }).query = (...a: unknown[]) => {
        const q = a[0] as string | { text: string; values?: unknown[] };
        if (typeof q === 'object' && q && 'text' in q) sent.push({ text: q.text, values: q.values ?? (Array.isArray(a[1]) ? a[1] : []) }); // drizzle은 값을 둘째 인자로
        return orig(...a);
      };
    });
  });
  afterAll(async () => { await cap?.pool.end(); await pg?.stop(); });

  /** 키 목록 → 최근 순(at desc, id desc) id 목록 */
  const ordered = (keys: string[]) =>
    [...keys].sort((a, b) => (ROWS[b]!.at.localeCompare(ROWS[a]!.at) || Number(ids.get(b)) - Number(ids.get(a)))).map((k) => ids.get(k)!);
  const idsOf = (p: AuditListPage) => p.items.map((i) => i.id);

  it('앱 계정(neodb_app)으로 읽는다 — audit에 UPDATE · DELETE 권한은 없다(조회는 읽기만)', async () => {
    const { rows } = await pg.pool.query<{ u: string }>('select current_user as u');
    expect(rows[0]!.u).toBe('neodb_app');
    await expect(pg.pool.query("update audit.events set why = 'x'")).rejects.toMatchObject({ code: '42501' });
    await expect(pg.pool.query('delete from audit.events')).rejects.toMatchObject({ code: '42501' });
    const page = await list(svc, ADMIN);
    expect(page.items.length).toBeGreaterThan(0);
  });

  it('[R-15] 기본(30일): 두 달(2월 · 3월) 기록이 최근 순, 영구 삭제 · 서버 시각 뒤 기록은 빠지고 counts 세 가지가 맞다', async () => {
    const page = await list(svc, ADMIN);
    expect(idsOf(page)).toEqual(ordered(IN_30));
    expect(page.items.map((i) => i.act)).not.toContain('영구 삭제');
    expect(page.counts).toEqual({ inPeriod: 12, matched: 12, older: 3 }); // 더 오래된: r14 · r15 · r17 (영구 삭제 r16 빠짐)
    expect(page.nextCursor).toBeNull();
  });

  it('기간 1년 · 전체 — 기간 안 수 · 더 오래된 수가 기간을 따라 바뀐다(전체는 더 오래된 0)', async () => {
    const y = await list(svc, ADMIN, { period: '365' });
    expect(idsOf(y)).toEqual(ordered([...IN_30, 'r14', 'r15']));
    expect(y.counts).toEqual({ inPeriod: 14, matched: 14, older: 1 });
    const all = await list(svc, ADMIN, { period: 'all' });
    expect(idsOf(all)).toEqual(ordered([...IN_30, 'r14', 'r15', 'r17']));
    expect(all.counts).toEqual({ inPeriod: 15, matched: 15, older: 0 });
  });

  it('항목 모양 — id는 문자열 · at은 마이크로초까지 UTC · 종류 · 구분 · 바뀐 칸 이름만(전후 값 없음)', async () => {
    const page = await list(svc, ADMIN);
    const r03 = page.items.find((i) => i.id === ids.get('r03'))!;
    expect(r03).toMatchObject({ at: '2026-02-28T23:59:59.999999Z', act: '비밀번호 변경', kind: 'role', category: 'work', actor: { id: 'lee', name: '이영희' } });
    const r04 = page.items.find((i) => i.id === ids.get('r04'))!;
    expect(r04).toEqual({
      id: ids.get('r04'), at: '2026-03-01T00:00:00.000000Z', actor: { id: 'admin', name: '관리자' }, act: '설정 변경', target: '보존 기간',
      why: '정책 100%_반영', kind: null, category: 'admin', result: 'ok', for: null, sysCode: 'ERP', ip: null, changed: ['days', 'note'],
    });
    expect(JSON.stringify(page)).not.toContain('비밀 아님');
    expect(page.items.every((i) => typeof i.id === 'string')).toBe(true);
    const r02 = page.items.find((i) => i.id === ids.get('r02'))!;
    expect(r02).toMatchObject({ actor: { id: null, name: null }, result: 'failed', kind: 'role' });
  });

  it('종류 — 역할·권한(role)은 계정 · 인증 기록만, 대응 act 없는 종류(set · purge)는 0건, matched만 줄고 inPeriod는 그대로', async () => {
    const role = await list(svc, ADMIN, { kind: 'role' });
    expect(idsOf(role)).toEqual(ordered(['r01', 'r02', 'r03', 'r08a', 'r08b', 'r08c', 'r09', 'r11']));
    expect(role.items.every((i) => i.kind === 'role')).toBe(true);
    expect(role.counts).toEqual({ inPeriod: 12, matched: 8, older: 3 });
    for (const k of ['set', 'purge', 'appr', 'dict', 'model', 'self']) {
      const p = await list(svc, ADMIN, { kind: k });
      expect(p.items, k).toEqual([]);
      expect(p.counts, k).toEqual({ inPeriod: 12, matched: 0, older: 3 });
    }
  });

  it('검색 — 이름 · 아이디(대소문자 무시) · 대상 · 사유 부분 일치, 띄어쓰기 차이 흡수, 종류와 함께', async () => {
    expect(idsOf(await list(svc, ADMIN, { q: '김민수' }))).toEqual(ordered(['r01', 'r11']));
    expect(idsOf(await list(svc, ADMIN, { q: '  KIM ' }))).toEqual(ordered(['r01', 'r02', 'r11'])); // r02는 대상 kim
    expect(idsOf(await list(svc, ADMIN, { q: '고객 번호' }))).toEqual(ordered(['r06', 'r07'])); // ‘고객번호’ · ‘고객 번호’ 둘 다
    expect(idsOf(await list(svc, ADMIN, { q: '보존' }))).toEqual(ordered(['r04']));
    const both = await list(svc, ADMIN, { q: 'kim', kind: 'role' });
    expect(idsOf(both)).toEqual(ordered(['r01', 'r02', 'r11']));
    expect(both.counts).toEqual({ inPeriod: 12, matched: 3, older: 3 });
    expect((await list(svc, ADMIN, { q: '없는말' })).counts).toEqual({ inPeriod: 12, matched: 0, older: 3 });
  });

  it('검색어의 LIKE 특수 문자(% _ \\)는 글자 그대로 — ‘_’ 하나는 밑줄이 든 기록만', async () => {
    expect(idsOf(await list(svc, ADMIN, { q: '_' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '%' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '100%_' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '\\' }))).toEqual([]);
  });

  it('커서 이어 붙이기 — limit 1 · 2 · 5로 끝까지 받아도 중복 0 · 누락 0(같은 시각 행은 id로), counts는 페이지마다 같다', async () => {
    for (const period of ['30', 'all']) {
      const want = period === '30' ? ordered(IN_30) : ordered([...IN_30, 'r14', 'r15', 'r17']);
      for (const limit of [1, 2, 5]) {
        const got: string[] = [];
        let cursor: string | null = null;
        let pages = 0;
        do {
          const p: AuditListPage = await list(svc, ADMIN, { period, limit: String(limit), ...(cursor ? { cursor } : {}) });
          expect(p.items.length).toBeLessThanOrEqual(limit);
          expect(p.counts.inPeriod).toBe(want.length);
          got.push(...idsOf(p));
          cursor = p.nextCursor;
          pages += 1;
        } while (cursor && pages < 50);
        expect(got, `${period} · limit ${limit}`).toEqual(want);
        expect(new Set(got).size).toBe(got.length);
        expect(pages).toBe(Math.ceil(want.length / limit));
      }
    }
  });

  it('커서는 검색 · 종류 조건과 함께 이어진다', async () => {
    const first = await list(svc, ADMIN, { kind: 'role', limit: '3' });
    const second = await list(svc, ADMIN, { kind: 'role', limit: '3', cursor: first.nextCursor! });
    const third = await list(svc, ADMIN, { kind: 'role', limit: '3', cursor: second.nextCursor! });
    expect([...idsOf(first), ...idsOf(second), ...idsOf(third)]).toEqual(ordered(['r01', 'r02', 'r03', 'r08a', 'r08b', 'r08c', 'r09', 'r11']));
    expect(third.nextCursor).toBeNull();
  });

  it('[R-15] 감리 — 내려받기 · 공표 · 사전 반영 기록만, counts도 같은 범위로 센다', async () => {
    const page = await list(svc, AUDITOR);
    expect(idsOf(page)).toEqual(ordered(['r05', 'r06', 'r07']));
    expect(page.items.every((i) => auditorVisibleAct(i.act))).toBe(true);
    expect(page.counts).toEqual({ inPeriod: 3, matched: 3, older: 1 }); // 더 오래된: r15(공표)만
    const all = await list(svc, AUDITOR, { period: 'all' });
    expect(idsOf(all)).toEqual(ordered(['r05', 'r06', 'r07', 'r15']));
    // 감리 범위 밖 기록은 검색 · 종류로도 보이지 않는다
    expect((await list(svc, AUDITOR, { q: 'kim' })).counts).toEqual({ inPeriod: 3, matched: 0, older: 1 });
    expect((await list(svc, AUDITOR, { kind: 'role' })).items).toEqual([]);
    expect(idsOf(await list(svc, AUDITOR, { q: '고객' }))).toEqual(ordered(['r06', 'r07']));
  });

  it('[R-15] 역할별 — DA · Admin · 기관 담당자 전체, 감리 + DA는 넓은 쪽(전체)', async () => {
    for (const me of [actor(['da']), ADMIN, actor(['owner']), actor(['auditor', 'da'], { until: '2999-12-31' })]) {
      const p = await list(svc, me);
      expect(p.counts, me.roles.join('+')).toEqual({ inPeriod: 12, matched: 12, older: 3 });
    }
  });

  it('[R-15] audit.view 없음(모델러 · 조회만 · 역할 없음 · 사용 중지 DA · 기한 지난 감리)은 403 FORBIDDEN', async () => {
    const denied = [
      actor(['modeler']), actor(['biz']), actor([]), actor(['da'], { status: 'stopped' }), actor(['auditor'], { kind: 'aud', until: '2000-01-01' }),
    ];
    for (const me of denied) {
      const err = await list(svc, me).then(() => null, (e: unknown) => e);
      expect(err, me.roles.join('+')).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(403);
      expect((err as HttpException).getResponse()).toMatchObject({ code: 'FORBIDDEN' });
    }
  });

  it('컨트롤러(GET /api/v1/audit/events 처리기) — 질의 문자열을 해석해 같은 서비스로, 틀린 질의는 DB 전에 400', async () => {
    expect(Reflect.getMetadata('controllers', AuditLogModule)).toEqual([AuditLogController]);
    expect(Reflect.getMetadata('providers', AuditLogModule)).toEqual([AuditLogService]);
    const ctl = new AuditLogController(svc);
    // 컨트롤러는 실제 서버 시각을 쓴다 — 넣은 기록은 모두 1년보다 오래됐으므로 전체 기간으로 본다
    const p = await ctl.listEvents(ADMIN, { period: 'all', kind: 'role', limit: '2' });
    expect(idsOf(p)).toEqual(ordered(['r08a', 'r08b', 'r08c', 'r09', 'r11', 'r13']).slice(0, 2));
    expect(p.nextCursor).not.toBeNull();
    for (const [q, field] of [[{ kind: 'nope' }, 'kind'], [{ limit: '201' }, 'limit'], [{ cursor: 'x' }, 'cursor']] as const) {
      const err = (() => { try { ctl.listEvents(ADMIN, q); return null; } catch (e) { return e; } })();
      expect(err, field).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(400);
      expect((err as HttpException).getResponse()).toMatchObject({ code: 'VALIDATION_MALFORMED', field });
    }
  });

  describe('파티션 가지치기(EXPLAIN) — 서비스가 보낸 SQL 그대로', () => {
    /** 서비스를 한 번 부르고 목록 질의 · 기간 안 수 질의가 읽는 파티션 */
    async function partitionsRead(raw: Record<string, string>, now = NOW) {
      sent.length = 0;
      await new AuditLogService(cap.db).list(ADMIN, parseAuditListQuery(raw), now);
      const audit = sent.filter((s) => /from "audit"\."events"/.test(s.text));
      const rowsQ = audit.find((s) => /order by/.test(s.text))!;
      const countQ = audit.find((s) => /count\(\*\)/.test(s.text))!; // 첫 count = 기간 안 수
      const read = async (s: { text: string; values: unknown[] }) => {
        const { rows } = await pg.pool.query<{ 'QUERY PLAN': unknown }>(`explain (format json) ${s.text}`, s.values);
        return [...relations(rows[0]!['QUERY PLAN'])].sort();
      };
      return { rows: await read(rowsQ), count: await read(countQ), rowsSql: rowsQ.text };
    }

    /** 실행 계획 글(보고 · CI 기록용 발췌) */
    async function planText(raw: Record<string, string>, now = NOW) {
      sent.length = 0;
      await new AuditLogService(cap.db).list(ADMIN, parseAuditListQuery(raw), now);
      const q = sent.find((s) => /from "audit"\."events"/.test(s.text) && /order by/.test(s.text))!;
      const { rows } = await pg.pool.query<{ 'QUERY PLAN': string }>(`explain (costs off) ${q.text}`, q.values);
      return rows.map((r) => r['QUERY PLAN']).join('\n');
    }

    it('30일이 두 달에 걸치면 파티션 둘(2월 · 3월)만 읽는다 — 목록 · 기간 안 수 모두', async () => {
      const r = await partitionsRead({});
      expect(r.rowsSql).toMatch(/"at" >= \$\d+/);
      expect(r.rows).toEqual(['events_y2026m02', 'events_y2026m03']);
      expect(r.count).toEqual(['events_y2026m02', 'events_y2026m03']);
      const plan = await planText({});
      console.info(`감사 목록 실행 계획(30일 · 2026-03-10 기준):
${plan}`);
      expect(plan).not.toMatch(/events_y2025|events_y2026m12/);
    });

    it('30일이 한 달 안이면 파티션 하나만 읽는다', async () => {
      const r = await partitionsRead({}, new Date('2026-03-31T12:00:00Z'));
      expect(r.rows).toEqual(['events_y2026m03']);
      expect(r.count).toEqual(['events_y2026m03']);
    });

    it('커서 · 검색 · 종류가 붙어도 기간 밖 파티션은 읽지 않는다 · 1년은 그 안의 파티션만', async () => {
      const first = await list(svc, ADMIN, { limit: '2' });
      const r = await partitionsRead({ cursor: first.nextCursor!, q: 'kim', kind: 'role' });
      expect(r.rows).toEqual(['events_y2026m02', 'events_y2026m03']);
      const y = await partitionsRead({ period: '365' });
      expect(y.rows).toEqual(['events_y2025m12', 'events_y2026m02', 'events_y2026m03']);
    });
  });
});
