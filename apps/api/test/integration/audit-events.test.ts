import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { createDb, type Db } from '@neodb/db';
import type { Actor, Role } from '@neodb/domain';
import type { Pool, PoolClient } from 'pg';
import { AuditLogController } from '../../src/audit/audit-log.controller.js';
import { AuditController } from '../../src/audit/client-audit.controller.js';
import { ClientAuditService } from '../../src/audit/client-audit.service.js';
import { AuditLogModule } from '../../src/audit/audit-log.module.js';
import { AuditLogService, type AuditListPage } from '../../src/audit/audit-log.service.js';
import { auditorVisibleAct } from '../../src/audit/kinds.js';
import { auditFilterFingerprint, decodeAuditCursor, encodeAuditCursor, parseAuditListQuery, periodStart } from '../../src/audit/query.js';
import { searchNorm } from '../../src/audit/search-norm.js';
import { IT_ROLE_PASSWORDS, startMigratedPg, type TestPg } from './pg.js';

// T-P1-06 감사 조회 API 통합 시험 — 실제 월 파티션 표(audit.events)에 두 달 걸친 기록을 넣고,
// 앱 계정(neodb_app) 연결로 AuditLogService를 돌린다. 추적 ID: R-15(감사 로그 보기 — 역할별 범위).
// 수정 1: 기간 하한 = 한국 날짜 (오늘 − N일) 0시 · 상한 없음(TP106-02), 검색 정규화를 칸에도(TP106-03),
// 커서 값 검증 · 필터 지문(TP106-01), 큰 순번(TP106-04), NUL(TP106-05).

/** 서버 시각 고정 — 2026-03-10 21:00 KST. 30일 하한 = 2026-02-08 00:00 KST = 2026-02-07T15:00Z → 2월 · 3월 두 파티션에 걸친다 */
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
  /** 순번을 직접 정할 때(큰 순번 시험) */
  id?: string;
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
  r10: { at: '2026-03-06T00:00:00Z', act: '영구 삭제', actor: ['admin', '관리자'], target: 'old', kind: 'admin' }, // ‘영구 삭제’ 종류(purge)
  r11: { at: '2026-03-10T11:59:00Z', act: '로그인', actor: ['kim', '김민수'] },
  r13: { at: '2026-03-10T12:10:00Z', act: '로그인', actor: ['fut', '미래'] }, // 서버 시각 10분 뒤 — 상한이 없으므로 보인다(TP106-02)
  r14: { at: '2026-02-08T11:59:59Z', act: '로그인', actor: ['kim', '김민수'] }, // 경계일 20:59:59 KST — 옛 계산(서버 시각 − 30일)이면 빠지던 행
  // (TP106-02) 기간 경계 — 30일 하한 = 2026-02-08 00:00 KST(2026-02-07T15:00Z)
  k1: { at: '2026-02-07T15:00:00Z', act: '시험 기록', target: '경계일 00:00:00 KST' },
  k2: { at: '2026-02-08T14:59:59Z', act: '시험 기록', target: '경계일 23:59:59 KST' },
  k3: { at: '2026-02-07T14:59:59Z', act: '시험 기록', target: '경계 전날 23:59:59 KST' }, // 30일 밖 · 1년 안
  k4: { at: '2026-02-07T15:30:00Z', act: '시험 기록', target: 'UTC 2월 7일 · KST 2월 8일 00:30' },
  // (TP106-02) 미래 시각 — 숨기지 않고 최근 순 맨 위
  f1: { at: '2026-03-11T00:00:00Z', act: '시험 기록', target: '서버 시각 다음 날' },
  f4: { at: '2099-01-15T00:00:00Z', act: '시험 기록', target: '실제 시각보다도 뒤' },
  // (TP106-04) 2^53을 넘는 순번 — 같은 시각이라 id로 갈린다
  g1: { at: '2026-03-07T00:00:00Z', act: '시험 기록', target: '큰 순번', id: '9007199254740993' },
  g2: { at: '2026-03-07T00:00:00Z', act: '시험 기록', target: '가장 큰 순번', id: '9223372036854775807' },
  // (TP106-03) 검색 정규화 — 전각 영숫자 · 분해형(NFD) 한글 · 전각 공백 · 탭이 든 기록과 그 짝
  n1: { at: '2026-03-08T01:00:00Z', act: '시험 기록', target: 'ＥＲＰ－０１ 계정' },
  n2: { at: '2026-03-08T02:00:00Z', act: '시험 기록', target: 'erp-01 백업' },
  n3: { at: '2026-03-08T03:00:00Z', act: '시험 기록', target: '고객주소'.normalize('NFD') },
  n4: { at: '2026-03-08T04:00:00Z', act: '시험 기록', target: '거래처코드' },
  n5: { at: '2026-03-08T05:00:00Z', act: '시험 기록', why: '월말　정산' },
  n6: { at: '2026-03-08T06:00:00Z', act: '시험 기록', why: '월말 정산' },
  n7: { at: '2026-03-08T07:00:00Z', act: '시험 기록', why: '야간\t점검' },
  n8: { at: '2026-03-08T08:00:00Z', act: '시험 기록', why: '야간 점검' },
  // 30일 밖 · 1년 안
  r15: { at: '2025-12-20T00:00:00Z', act: '용어 공표', actor: ['da1', '정다은'], target: '주소' },
  r16: { at: '2025-12-21T00:00:00Z', act: '영구 삭제', actor: ['admin', '관리자'], target: 'older', kind: 'admin' },
  // 1년 밖
  r17: { at: '2025-01-15T00:00:00Z', act: '로그인', actor: ['kim', '김민수'] },
};

/** 30일 안 */
const IN_30 = ['r01', 'r02', 'r03', 'r04', 'r05', 'r06', 'r07', 'r08a', 'r08b', 'r08c', 'r09', 'r10', 'r11', 'r13', 'r14',
  'k1', 'k2', 'k4', 'f1', 'f4', 'g1', 'g2', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8'];
/** 30일 안의 역할·권한(로그인 · 비밀번호) */
const ROLE_30 = ['r01', 'r02', 'r03', 'r08a', 'r08b', 'r08c', 'r09', 'r11', 'r13', 'r14'];
/** 30일보다 오래된 기록 — k3 · r15 · r16 · r17 */
const OLDER_30 = 4;

const actor = (roles: Role[], extra: Partial<Actor> = {}): Actor => ({ id: 'u', name: 'u', roles, systems: ['ERP'], status: 'active', ...extra });
const ADMIN = actor(['admin']);
const AUDITOR = actor(['auditor'], { kind: 'aud', until: '2999-12-31' });

/** 질의 문자열 → 한 페이지(서버 시각 고정) */
const list = (svc: AuditLogService, me: Actor, raw: Record<string, string> = {}, now = NOW) => svc.list(me, parseAuditListQuery(raw), now);

/** 동기 예외(질의 해석) 잡기 */
const thrown = (fn: () => unknown) => { try { fn(); return null; } catch (e) { return e; } };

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
    // 넣는 순서 = 키 순서(같은 시각은 id로 갈림). 순번을 정한 행은 그 값으로
    for (const [key, r] of Object.entries(ROWS)) {
      const { rows } = await pg.owner.pool.query<{ id: string }>(
        `insert into audit.events (id, at, actor_id, actor_name, act, target, why, kind, result, sys_code, before, after)
         values (coalesce($11::bigint, nextval(pg_get_serial_sequence('audit.events', 'id'))), $1, $2, $3, $4, $5, $6, $7, $8, 'ERP', $9, $10)
         returning id::text as id`,
        [r.at, r.actor?.[0] ?? null, r.actor?.[1] ?? null, r.act, r.target ?? '', r.why ?? '', r.kind ?? 'work', r.result ?? 'ok',
          r.before ? JSON.stringify(r.before) : null, r.after ? JSON.stringify(r.after) : null, r.id ?? null]);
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

  /** 키 목록 → 최근 순(at desc, id desc) id 목록 — 순번은 bigint로 비교(2^53 넘는 값) */
  const ordered = (keys: string[]) =>
    [...keys].sort((a, b) => {
      const byAt = ROWS[b]!.at.localeCompare(ROWS[a]!.at);
      if (byAt) return byAt;
      const ia = BigInt(ids.get(a)!), ib = BigInt(ids.get(b)!);
      return ib > ia ? 1 : ib < ia ? -1 : 0;
    }).map((k) => ids.get(k)!);
  const idsOf = (p: AuditListPage) => p.items.map((i) => i.id);
  /** 끝까지 이어 받기 */
  async function drain(me: Actor, raw: Record<string, string>, now = NOW) {
    const got: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const p: AuditListPage = await list(svc, me, { ...raw, ...(cursor ? { cursor } : {}) }, now);
      got.push(...idsOf(p));
      cursor = p.nextCursor;
      pages += 1;
    } while (cursor && pages < 60);
    return { got, pages };
  }

  it('앱 계정(neodb_app)으로 읽는다 — audit에 UPDATE · DELETE 권한은 없다(조회는 읽기만)', async () => {
    const { rows } = await pg.pool.query<{ u: string }>('select current_user as u');
    expect(rows[0]!.u).toBe('neodb_app');
    await expect(pg.pool.query("update audit.events set why = 'x'")).rejects.toMatchObject({ code: '42501' });
    await expect(pg.pool.query('delete from audit.events')).rejects.toMatchObject({ code: '42501' });
    const page = await list(svc, ADMIN);
    expect(page.items.length).toBeGreaterThan(0);
  });

  it('[R-15] 기본(30일): 두 달(2월 · 3월) 기록이 최근 순, 영구 삭제도 한 번 나오고 counts 세 가지가 맞다', async () => {
    const page = await list(svc, ADMIN);
    expect(idsOf(page)).toEqual(ordered(IN_30));
    expect(page.items.filter((i) => i.act === '영구 삭제').map((i) => [i.id, i.kind])).toEqual([[ids.get('r10'), 'purge']]);
    expect(page.counts).toEqual({ inPeriod: IN_30.length, matched: IN_30.length, older: OLDER_30 });
    expect(page.counts).toEqual({ inPeriod: 30, matched: 30, older: 4 });
    expect(page.nextCursor).toBeNull();
  });

  it('(TP106-02) 기간 경계는 한국 날짜 — 경계일 00:00:00 · 23:59:59 KST와 UTC 날짜가 다른 시각(15:30 UTC)은 30일 안, 그 전날 23:59:59 KST는 더 오래된 기록', async () => {
    const page = await list(svc, ADMIN);
    const got = new Set(idsOf(page));
    for (const k of ['k1', 'k2', 'k4', 'r14']) expect(got.has(ids.get(k)!), k).toBe(true);
    expect(got.has(ids.get('k3')!)).toBe(false);
    // 서버 시각이 같은 한국 날짜 안이면(00:00 ~ 23:59 KST) 결과가 같다 — 시 · 분이 경계를 옮기지 않는다
    for (const now of ['2026-03-09T15:00:00Z', '2026-03-10T14:59:59Z']) {
      const p = await list(svc, ADMIN, {}, new Date(now));
      expect(idsOf(p), now).toEqual(ordered(IN_30));
      expect(p.counts.older, now).toBe(OLDER_30);
    }
    // 하루 뒤(2026-03-10T15:30Z = 03-11 00:30 KST) — 하한이 2026-02-09 00:00 KST로 옮겨 경계일(2월 8일 KST) 행은 더 오래된 기록으로
    const next = await list(svc, ADMIN, {}, new Date('2026-03-10T15:30:00Z'));
    const nextIds = new Set(idsOf(next));
    for (const k of ['k1', 'k2', 'k4', 'r14']) expect(nextIds.has(ids.get(k)!), `다음 날 ${k}`).toBe(false);
    expect(nextIds.has(ids.get('r01')!)).toBe(true); // 2026-02-09 09:00 KST
    expect(next.counts).toEqual({ inPeriod: IN_30.length - 4, matched: IN_30.length - 4, older: OLDER_30 + 4 });
  });

  it('(TP106-02) 미래 시각 행은 숨기지 않고 맨 위 — 서버 시각 뒤(10분 · 하루 · 2099년)도 30일 · 1년 · 전체 모두에 보이고 수에도 든다', async () => {
    for (const period of ['30', '365', 'all']) {
      const p = await list(svc, ADMIN, { period });
      expect(idsOf(p).slice(0, 3), period).toEqual([ids.get('f4'), ids.get('f1'), ids.get('r13')]);
      expect(p.items[0]!.at, period).toBe('2099-01-15T00:00:00.000000Z');
    }
  });

  it('기간 1년 · 전체 — 기간 안 수 · 더 오래된 수가 기간을 따라 바뀐다(전체는 더 오래된 0)', async () => {
    const y = await list(svc, ADMIN, { period: '365' });
    expect(idsOf(y)).toEqual(ordered([...IN_30, 'k3', 'r15', 'r16']));
    expect(y.counts).toEqual({ inPeriod: IN_30.length + 3, matched: IN_30.length + 3, older: 1 });
    const all = await list(svc, ADMIN, { period: 'all' });
    expect(idsOf(all)).toEqual(ordered([...IN_30, 'k3', 'r15', 'r16', 'r17']));
    expect(all.counts).toEqual({ inPeriod: IN_30.length + 4, matched: IN_30.length + 4, older: 0 });
  });

  it('항목 모양 — id는 문자열 · at은 마이크로초까지 UTC · 종류 · 구분 · 바뀐 칸 이름만(전후 값 없음)', async () => {
    const page = await list(svc, ADMIN);
    const r03 = page.items.find((i) => i.id === ids.get('r03'))!;
    expect(r03).toMatchObject({ at: '2026-02-28T23:59:59.999999Z', act: '비밀번호 변경', kind: 'role', category: 'work', actor: { id: 'lee', name: '이영희' } });
    const r04 = page.items.find((i) => i.id === ids.get('r04'))!;
    expect(r04).toEqual({
      id: ids.get('r04'), at: '2026-03-01T00:00:00.000000Z', actor: { id: 'admin', name: '관리자' }, act: '설정 변경', target: '보존 기간',
      why: '정책 100%_반영', kind: null, category: 'admin', result: 'ok', for: null, sysCode: 'ERP', ip: null, changed: ['days', 'note'],
      // T-P4-APL(F-1449 · F-1450) — 종류 칩 전부 · 결재 문서 · 완료 꼬리 · 영구 삭제 꼬리(결재 · 영구 삭제 기록이 아니면 빈 값)
      kinds: [], doc: null, docCompletes: false, purge: null,
      // T-P5-407 수정 1 TP5407-03 — 보안 감사 행이 아니면 전후 값 없음
      sec: null,
    });
    expect(JSON.stringify(page)).not.toContain('비밀 아님');
    expect(page.items.every((i) => typeof i.id === 'string')).toBe(true);
    const r02 = page.items.find((i) => i.id === ids.get('r02'))!;
    expect(r02).toMatchObject({ actor: { id: null, name: null }, result: 'failed', kind: 'role' });
  });

  it('(TP106-04) 2^53을 넘는 순번도 문자열 그대로 — 응답 id · 커서 위치가 바뀌지 않고 같은 시각 두 행을 id로 가른다', async () => {
    expect(ids.get('g1')).toBe('9007199254740993');
    expect(ids.get('g2')).toBe('9223372036854775807');
    const p1 = await list(svc, ADMIN, { q: '큰 순번', limit: '1' });
    expect(idsOf(p1)).toEqual(['9223372036854775807']);
    expect(decodeAuditCursor(p1.nextCursor!)).toMatchObject({ at: '2026-03-07T00:00:00.000000Z', id: '9223372036854775807' });
    const p2 = await list(svc, ADMIN, { q: '큰 순번', limit: '1', cursor: p1.nextCursor! });
    expect(idsOf(p2)).toEqual(['9007199254740993']);
    expect(p2.nextCursor).toBeNull();
    expect(p2.counts).toEqual({ inPeriod: IN_30.length, matched: 2, older: OLDER_30 });
  });

  it('[MD-24] 영구 삭제(purge) — 종류 · 검색 · 쪽에 한 번만 나오고, 감리에게는 안 보인다', async () => {
    const p = await list(svc, ADMIN, { kind: 'purge', period: 'all' });
    expect(idsOf(p)).toEqual(ordered(['r10', 'r16']));
    expect(p.items.map((i) => i.kind)).toEqual(['purge', 'purge']);
    expect(p.counts).toMatchObject({ matched: 2, older: 0 });
    expect(idsOf(await list(svc, ADMIN, { q: '영구 삭제', period: 'all' }))).toEqual(ordered(['r10', 'r16']));
    const p1 = await list(svc, ADMIN, { kind: 'purge', period: 'all', limit: '1' });
    const p2 = await list(svc, ADMIN, { kind: 'purge', period: 'all', limit: '1', cursor: p1.nextCursor! });
    expect([...idsOf(p1), ...idsOf(p2)]).toEqual(ordered(['r10', 'r16']));
    expect(p2.nextCursor).toBeNull();
    expect((await list(svc, AUDITOR, { period: 'all' })).items.map((i) => i.act)).not.toContain('영구 삭제');
    expect((await list(svc, AUDITOR, { kind: 'purge', period: 'all' })).items).toEqual([]);
  });

  it('종류 — 역할·권한(role)은 계정 · 인증 기록만, 대응 act 없는 종류(set 등)는 0건, matched만 줄고 inPeriod는 그대로', async () => {
    const role = await list(svc, ADMIN, { kind: 'role' });
    expect(idsOf(role)).toEqual(ordered(ROLE_30));
    expect(role.items.every((i) => i.kind === 'role')).toBe(true);
    expect(role.counts).toEqual({ inPeriod: IN_30.length, matched: ROLE_30.length, older: OLDER_30 });
    for (const k of ['set', 'appr', 'dict', 'model', 'self']) {
      const p = await list(svc, ADMIN, { kind: k });
      expect(p.items, k).toEqual([]);
      expect(p.counts, k).toEqual({ inPeriod: IN_30.length, matched: 0, older: OLDER_30 });
    }
  });

  it('검색 — 이름 · 아이디(대소문자 무시) · 대상 · 사유 부분 일치, 띄어쓰기 차이 흡수, 종류와 함께', async () => {
    expect(idsOf(await list(svc, ADMIN, { q: '김민수' }))).toEqual(ordered(['r01', 'r11', 'r14']));
    expect(idsOf(await list(svc, ADMIN, { q: '  KIM ' }))).toEqual(ordered(['r01', 'r02', 'r11', 'r14'])); // r02는 대상 kim
    expect(idsOf(await list(svc, ADMIN, { q: '고객 번호' }))).toEqual(ordered(['r06', 'r07'])); // ‘고객번호’ · ‘고객 번호’ 둘 다
    expect(idsOf(await list(svc, ADMIN, { q: '보존' }))).toEqual(ordered(['r04']));
    const both = await list(svc, ADMIN, { q: 'kim', kind: 'role' });
    expect(idsOf(both)).toEqual(ordered(['r01', 'r02', 'r11', 'r14']));
    expect(both.counts).toEqual({ inPeriod: IN_30.length, matched: 4, older: OLDER_30 });
    expect((await list(svc, ADMIN, { q: '없는말' })).counts).toEqual({ inPeriod: IN_30.length, matched: 0, older: OLDER_30 });
  });

  it('(TP106-03) 검색 정규화를 칸에도 — 전각 영숫자 · 분해형(NFD) 한글 · 전각 공백 · 탭이 든 기록이 반각 · 조합형 검색어로 찾아지고, 반대로도', async () => {
    const find = async (q: string) => idsOf(await list(svc, ADMIN, { q }));
    // 전각 기록(n1) ↔ 반각 기록(n2)
    expect(await find('erp-01')).toEqual(ordered(['n1', 'n2']));
    expect(await find('ＥＲＰ－０１')).toEqual(ordered(['n1', 'n2']));
    expect(await find('ERP-01 계정')).toEqual(ordered(['n1']));
    // 분해형 기록(n3) ↔ 조합형 기록(n4)
    expect(await find('고객주소')).toEqual(ordered(['n3']));
    expect(await find('고객주소'.normalize('NFD'))).toEqual(ordered(['n3']));
    expect(await find('거래처')).toEqual(ordered(['n4']));
    expect(await find('거래처'.normalize('NFD'))).toEqual(ordered(['n4']));
    // 전각 공백 기록(n5) ↔ 반각 공백 기록(n6) — 띄어 쓴 말 · 붙여 쓴 말 · 전각 공백 검색어 모두
    for (const q of ['월말 정산', '월말정산', '월말　정산', '　월말　']) expect(await find(q), JSON.stringify(q)).toEqual(ordered(['n5', 'n6']));
    // 탭 기록(n7) ↔ 공백 기록(n8)
    for (const q of ['야간 점검', '야간점검', '야간\t점검']) expect(await find(q), JSON.stringify(q)).toEqual(ordered(['n7', 'n8']));
  });

  it('(TP106-03) JS 정규화(검색어)와 DB 정규화(칸)가 같은 결과 — 실제 PostgreSQL에서 대조', async () => {
    const samples = [
      Array.from({ length: 94 }, (_, i) => String.fromCharCode(0xff01 + i)).join(''), 'ＥＲＰ－０１　계정', '고객주소'.normalize('NFD'), '거래처코드',
      'ÀÉÎ ÖLÜ', 'Mixed Case ABC', '월말　정산', '야간\t점검\n끝', '\u00a0앞\u2003뒤\ufeff\u000b\u000c\r', 'a\u0001b', '100%_반영', '', 'ｋｉｍ ＫＩＭ',
    ];
    for (const s of samples) {
      const { rows } = await pg.db.execute<{ v: string }>(sql`select ${searchNorm.column(sql`${s}::text`)} as v`);
      expect(rows[0]!.v, JSON.stringify(s)).toBe(searchNorm.words(s).join('')); // 단어를 이은 것 = 정규화 후 공백을 지운 것
    }
    // 빈 칸(NULL)은 빈 글자
    const r = await pg.db.execute<{ v: string }>(sql`select ${searchNorm.column(sql`null::text`)} as v`);
    expect(r.rows[0]!.v).toBe('');
  });

  it('검색어의 LIKE 특수 문자(% _ \\)는 글자 그대로 — ‘_’ 하나는 밑줄이 든 기록만', async () => {
    expect(idsOf(await list(svc, ADMIN, { q: '_' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '%' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '100%_' }))).toEqual(ordered(['r04']));
    expect(idsOf(await list(svc, ADMIN, { q: '\\' }))).toEqual([]);
  });

  it('커서 이어 붙이기 — limit 1 · 2 · 5로 끝까지 받아도 중복 0 · 누락 0(같은 시각 행은 id로), counts는 페이지마다 같다', async () => {
    for (const period of ['30', 'all']) {
      const want = period === '30' ? ordered(IN_30) : ordered([...IN_30, 'k3', 'r15', 'r16', 'r17']);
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
        } while (cursor && pages < 60);
        expect(got, `${period} · limit ${limit}`).toEqual(want);
        expect(new Set(got).size).toBe(got.length);
        expect(pages).toBe(Math.ceil(want.length / limit));
      }
    }
  });

  it('(TP106-01) 미래 시각 행이 페이지 끝에 와도 다음 페이지가 이어진다 — 서버 시각 뒤 위치의 커서도 받는다(중복 · 누락 0)', async () => {
    const p1 = await list(svc, ADMIN, { limit: '1' });
    expect(idsOf(p1)).toEqual([ids.get('f4')]);
    expect(decodeAuditCursor(p1.nextCursor!)?.at).toBe('2099-01-15T00:00:00.000000Z'); // 서버 시각(2026-03-10)보다 73년 뒤
    const p2 = await list(svc, ADMIN, { limit: '1', cursor: p1.nextCursor! });
    expect(idsOf(p2)).toEqual([ids.get('f1')]);
    const p3 = await list(svc, ADMIN, { limit: '1', cursor: p2.nextCursor! });
    expect(idsOf(p3)).toEqual([ids.get('r13')]);
    const rest = await drain(ADMIN, { limit: '7', cursor: p3.nextCursor! });
    expect([...idsOf(p1), ...idsOf(p2), ...idsOf(p3), ...rest.got]).toEqual(ordered(IN_30));
  });

  it('커서는 검색 · 종류 조건과 함께 이어진다', async () => {
    const { got, pages } = await drain(ADMIN, { kind: 'role', limit: '3' });
    expect(got).toEqual(ordered(ROLE_30));
    expect(pages).toBe(Math.ceil(ROLE_30.length / 3));
  });

  it('(TP106-01) 다른 필터(기간 · 종류 · 검색어)에서 얻은 커서는 DB 전에 400 field cursor — 정규화가 같은 검색어는 이어진다', async () => {
    const ctl = new AuditLogController(svc);
    const first = await list(svc, ADMIN, { kind: 'role', q: 'kim', limit: '1' });
    const cursor = first.nextCursor!;
    for (const q of [{ q: 'kim', cursor }, { kind: 'role', cursor }, { kind: 'role', q: 'lee', cursor }, { period: '365', kind: 'role', q: 'kim', cursor }]) {
      const err = thrown(() => ctl.listEvents(ADMIN, q));
      expect(err, JSON.stringify(q)).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(400);
      expect((err as HttpException).getResponse()).toMatchObject({ code: 'VALIDATION_MALFORMED', field: 'cursor' });
    }
    const same = await list(svc, ADMIN, { kind: 'role', q: ' ＫＩＭ　', limit: '1', cursor });
    expect(idsOf(same)).toEqual(ordered(['r01', 'r02', 'r11', 'r14']).slice(1, 2));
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

  it('[R-15] (TP106-01) 감리가 범위 밖 행의 at · id로 커서를 만들어 보내도 범위 밖 행 0 · counts 같음 — 범위는 질의마다 서버가 건다(서명 없음)', async () => {
    const base = await list(svc, AUDITOR);
    const f = auditFilterFingerprint({ period: '30', kind: null, words: [] });
    // 범위 밖 행(미래 2099 · 로그인 · 큰 순번 · 설정 변경)의 위치 — 정상 커서와 같은 모양으로 만든다
    for (const key of ['f4', 'r13', 'r11', 'g2', 'r04', 'k1']) {
      const r = ROWS[key]!;
      const at = new Date(r.at).toISOString().replace('Z', '000Z'); // 고른 행은 밀리초 아래 자리가 없다
      const cursor = encodeAuditCursor({ at, id: ids.get(key)!, f });
      const p = await list(svc, AUDITOR, { cursor });
      expect(p.items.every((i) => auditorVisibleAct(i.act)), key).toBe(true);
      expect(p.counts, key).toEqual(base.counts);
      // 그 위치보다 오래된 감리 범위 행만 — 범위 밖 위치에서 시작해도 범위 안 행만 이어진다
      const older = ['r05', 'r06', 'r07'].filter((k) => ROWS[k]!.at < r.at);
      expect(idsOf(p), key).toEqual(ordered(older));
    }
  });

  it('[R-15] 역할별 — DA · Admin · 기관 담당자 전체, 감리 + DA는 넓은 쪽(전체)', async () => {
    for (const me of [actor(['da']), ADMIN, actor(['owner']), actor(['auditor', 'da'], { until: '2999-12-31' })]) {
      const p = await list(svc, me);
      expect(p.counts, me.roles.join('+')).toEqual({ inPeriod: IN_30.length, matched: IN_30.length, older: OLDER_30 });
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

  it('컨트롤러(GET /api/v1/audit/events 처리기) — 질의 문자열을 해석해 같은 서비스로, 틀린 질의(NUL 검색어 포함)는 DB 전에 400', async () => {
    expect(Reflect.getMetadata('controllers', AuditLogModule)).toEqual([AuditLogController, AuditController]); // T-P3-005 — 클라이언트 사건 감사(POST /audit/client-events) 컨트롤러가 같은 모듈
    expect(Reflect.getMetadata('providers', AuditLogModule)).toEqual([AuditLogService, ClientAuditService]);
    const ctl = new AuditLogController(svc);
    // 컨트롤러는 실제 서버 시각을 쓴다 — 넣은 기록은 (2099년 행 빼고) 1년보다 오래됐으므로 전체 기간으로 본다
    const p = await ctl.listEvents(ADMIN, { period: 'all', kind: 'role', limit: '2' });
    expect(idsOf(p)).toEqual(ordered(['r08a', 'r08b', 'r08c', 'r09', 'r11', 'r13']).slice(0, 2));
    expect(p.nextCursor).not.toBeNull();
    // 실제 서버 시각보다 뒤인 2099년 행도 맨 위(상한 없음)
    const top = await ctl.listEvents(ADMIN, { period: 'all', limit: '1' });
    expect(idsOf(top)).toEqual([ids.get('f4')]);
    for (const [q, field] of [[{ kind: 'nope' }, 'kind'], [{ limit: '201' }, 'limit'], [{ cursor: 'x' }, 'cursor'], [{ q: '김\u0000민수' }, 'q'], [{ q: '\u0000' }, 'q']] as const) {
      const err = thrown(() => ctl.listEvents(ADMIN, q));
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
        const rel = [...relations(rows[0]!['QUERY PLAN'])].sort();
        // 감사 파티션 밖에서 읽는 표는 결재 문서(appr.documents — 행의 문서 · 종류 칩 판정, T-P4-APL)뿐
        expect(rel.filter((n) => !n.startsWith('events_')).every((n) => n === 'documents'), rel.join(',')).toBe(true);
        return rel.filter((n) => n.startsWith('events_'));
      };
      return { rows: await read(rowsQ), count: await read(countQ), rowsSql: rowsQ.text };
    }

    /** 카탈로그의 파티션과 범위 [lo, hi) → 하한보다 오래된 것 · 기간 안(하한 ~ 서버 시각) · 서버 시각 뒤 */
    async function partitionsBy(from: Date, now: Date) {
      const { rows } = await pg.pool.query<{ name: string; lo: Date | null; hi: Date | null }>(
        `select c.relname as name, m.b[1]::timestamptz as lo, m.b[2]::timestamptz as hi
           from pg_inherits i join pg_class c on c.oid = i.inhrelid
           cross join lateral (select regexp_match(pg_get_expr(c.relpartbound, c.oid), $re$FROM \\('([^']+)'\\) TO \\('([^']+)'\\)$re$) as b) m
          where i.inhparent = 'audit.events'::regclass`);
      expect(rows.every((p) => p.lo && p.hi), '기본(DEFAULT) 파티션 없음').toBe(true);
      const names = (f: (p: { lo: Date; hi: Date }) => boolean) => rows.filter((p) => f(p as { lo: Date; hi: Date })).map((p) => p.name).sort();
      const older = names((p) => p.hi <= from);
      const inPeriod = names((p) => p.hi > from && p.lo <= now);
      const future = names((p) => p.lo > now);
      return { older, inPeriod, future, read: [...inPeriod, ...future].sort() };
    }

    /** 실행 계획 글(보고 · CI 기록용 발췌) */
    async function planText(raw: Record<string, string>, now = NOW) {
      sent.length = 0;
      await new AuditLogService(cap.db).list(ADMIN, parseAuditListQuery(raw), now);
      const q = sent.find((s) => /from "audit"\."events"/.test(s.text) && /order by/.test(s.text))!;
      const { rows } = await pg.pool.query<{ 'QUERY PLAN': string }>(`explain (costs off) ${q.text}`, q.values);
      return rows.map((r) => r['QUERY PLAN']).join('\n');
    }

    it('30일이 두 달에 걸치면 기간 안 파티션은 둘(2월 · 3월)만 — 하한보다 오래된 파티션 0, 그 밖에는 서버 시각 뒤 파티션뿐(상한 없음)', async () => {
      const r = await partitionsRead({});
      const e = await partitionsBy(periodStart('30', NOW)!, NOW);
      expect(r.rowsSql).toMatch(/"at" >= \$\d+/);
      expect(r.rowsSql).not.toMatch(/"at" < \$\d+/); // 상한 없음(TP106-02)
      expect(e.inPeriod).toEqual(['events_y2026m02', 'events_y2026m03']);
      expect(e.older).toEqual(expect.arrayContaining(['events_y2025m01', 'events_y2025m12']));
      expect(e.future).toEqual(expect.arrayContaining(['events_y2099m01'])); // + 마이그레이션이 실제 시각으로 만든 달(이번 달 · 다음 달)
      expect(r.rows).toEqual(e.read);
      expect(r.count).toEqual(e.read);
      for (const o of e.older) expect(r.rows, o).not.toContain(o);
      const plan = await planText({});
      console.info(`감사 목록 실행 계획(30일 · 2026-03-10 21:00 KST 기준 · 하한 2026-02-08 00:00 KST):
기간 안 ${e.inPeriod.join(' · ')} + 서버 시각 뒤 ${e.future.join(' · ')} / 하한보다 오래된 ${e.older.join(' · ')}는 읽지 않음
${plan}`);
      expect(plan).not.toMatch(/events_y2025/);
    });

    it('30일이 한 달 안이면 기간 안 파티션은 하나(UTC 3월 31일 20시 = 4월 1일 KST — 하한 3월 2일 0시 KST)', async () => {
      const now = new Date('2026-03-31T20:00:00Z');
      const r = await partitionsRead({}, now);
      const e = await partitionsBy(periodStart('30', now)!, now);
      expect(e.inPeriod).toEqual(['events_y2026m03']);
      expect(e.older).toContain('events_y2026m02');
      expect(r.rows).toEqual(e.read);
      expect(r.count).toEqual(e.read);
    });

    it('커서 · 검색(정규화) · 종류가 붙어도 하한보다 오래된 파티션은 읽지 않는다 · 1년은 그 안의 파티션만', async () => {
      const first = await list(svc, ADMIN, { limit: '2', q: 'kim', kind: 'role' });
      const r = await partitionsRead({ cursor: first.nextCursor!, q: 'kim', kind: 'role' });
      const e = await partitionsBy(periodStart('30', NOW)!, NOW);
      expect(r.rowsSql).toMatch(/normalize\(/);
      expect(r.rows).toEqual(e.read);
      const y = await partitionsRead({ period: '365' });
      const ey = await partitionsBy(periodStart('365', NOW)!, NOW);
      expect(ey.inPeriod).toEqual(['events_y2025m12', 'events_y2026m02', 'events_y2026m03']);
      expect(ey.older).toContain('events_y2025m01');
      expect(y.rows).toEqual(ey.read);
    });
  });
});
