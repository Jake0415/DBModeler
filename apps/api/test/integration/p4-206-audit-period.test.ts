import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Actor } from '@neodb/domain';
import { AUDIT_EXPORT_ACT, AuditLogService, type AuditListPage } from '../../src/audit/audit-log.service.js';
import { parseAuditListQuery } from '../../src/audit/query.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P4-206 수정 2(TP4206-R01) — 감사 로그 기간(BH-audit-014 · 016)을 실제 행으로 증명한다.
// E2E는 30일 · 1년보다 오래된 기록을 API로 만들 수 없어(감사 행 일시 = 서버 지금) 화면이 보내는 period 매개변수만 단언하고,
// 여기서 오늘 · 31일 전 · 400일 전 기록을 DB에 넣어 목록 API와 CSV 내려받기가 period = 30 · 365 · all에서 포함 · 제외하는 행을 단언한다.
// 매개변수 이름 · 값은 화면(apps/web/src/pages/audit/filters.ts listQuery · exportQuery)과 같다: period = '30' | '365' | 'all'.

/** 서버 시각 고정 — 2026-03-10 21:00 KST */
const NOW = new Date('2026-03-10T12:00:00Z');
const MARK = 'P206기간';
const ROWS = {
  today: { at: '2026-03-10T01:00:00Z', target: `${MARK}-오늘` },
  d31: { at: '2026-02-07T03:00:00Z', target: `${MARK}-31일전` }, // 2026-02-07 12:00 KST — 30일 하한(2026-02-08 00:00 KST) 밖 · 1년 안
  d400: { at: '2025-02-03T03:00:00Z', target: `${MARK}-400일전` }, // 1년 하한(2025-03-10 00:00 KST) 밖
} as const;
type Key = keyof typeof ROWS;
const WANT: Record<'30' | '365' | 'all', Key[]> = { 30: ['today'], 365: ['today', 'd31'], all: ['today', 'd31', 'd400'] };

const ADMIN: Actor = { id: 'p206adm', name: '기간 시험 관리자', roles: ['admin'], systems: ['ERP'], status: 'active' };

describe('[T-P4-206][BH-audit-014][BH-audit-016] 감사 로그 기간 — 목록 · CSV가 30일 · 1년 · 전체에서 같은 행을 포함 · 제외', () => {
  let pg: TestPg;
  let svc: AuditLogService;

  beforeAll(async () => {
    pg = await startMigratedPg();
    svc = new AuditLogService(pg.db);
    for (const r of Object.values(ROWS)) {
      await pg.owner.pool.query('select audit.ensure_events_partition($1::timestamptz)', [r.at]);
      await pg.owner.pool.query(
        `insert into audit.events (at, actor_id, actor_name, act, target, why, kind, result, sys_code)
         values ($1, 'kim', '김민수', '시험 기록', $2, '', 'work', 'ok', 'ERP')`,
        [r.at, r.target],
      );
    }
  });
  afterAll(async () => { await pg?.stop(); });

  /** 우리 기록(대상에 MARK-)만 — 내려받기 자체 기록(서버 지금 · 사유에 검색어)은 뺀다 */
  const ours = (targets: string[]) => targets.filter((t) => t.startsWith(`${MARK}-`)).sort();
  const want = (p: keyof typeof WANT) => WANT[p].map((k) => ROWS[k].target).sort();

  it('목록 API — period 30은 오늘만, 365는 오늘 · 31일 전, all은 400일 전까지(끝까지 이어 받은 행 · 수)', async () => {
    for (const period of ['30', '365', 'all'] as const) {
      const got: string[] = [];
      let cursor: string | null = null;
      let first: AuditListPage | null = null;
      do {
        const p: AuditListPage = await svc.list(ADMIN, parseAuditListQuery({ period, q: MARK, limit: '1', ...(cursor ? { cursor } : {}) }), NOW);
        first ??= p;
        got.push(...p.items.map((i) => i.target));
        cursor = p.nextCursor;
      } while (cursor && got.length < 20);
      expect(ours(got), period).toEqual(want(period));
      expect(got.length, period).toBe(WANT[period].length);
      expect(first!.counts.matched, period).toBe(WANT[period].length);
      expect(first!.counts.older, period).toBe(3 - WANT[period].length);
    }
  });

  it('CSV 내려받기 — 같은 period에서 목록과 같은 행만, 첫 줄 필터에 기간 이름', async () => {
    const NAME = { 30: '최근 30일', 365: '최근 1년', all: '전체 기간' } as const;
    for (const period of ['30', '365', 'all'] as const) {
      const r = await svc.exportCsv(ADMIN, parseAuditListQuery({ period, q: MARK }), MARK, null, null, NOW); // ip · part(T-P6-201 — 나눠 받기 조각, null = 한 번에) · now
      expect(r.body.charCodeAt(0), period).toBe(0xfeff); // 엑셀용 BOM
      const lines = r.body.slice(1).split('\r\n').filter(Boolean);
      expect(lines[0], period).toContain(NAME[period]);
      const data = lines.slice(2);
      // 앞서 부른 내려받기 기록(서버 지금 — NOW 뒤라 모든 기간 맨 위, 사유에 검색어)은 우리 기록이 아니다
      const mine = data.filter((l) => !l.includes(AUDIT_EXPORT_ACT));
      const targets = Object.values(ROWS).map((x) => x.target).filter((t) => mine.some((l) => l.includes(`,${t},`) || l.includes(`"${t}"`)));
      expect(targets.sort(), period).toEqual(want(period));
      expect(mine.length, period).toBe(WANT[period].length);
      for (const k of Object.keys(ROWS) as Key[]) {
        if (!WANT[period].includes(k)) expect(r.body.includes(ROWS[k].target), `${period} 제외 ${k}`).toBe(false);
      }
    }
  });
});
