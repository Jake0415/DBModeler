import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ATTR_SECURITY_AUDIT, type Actor } from '@neodb/domain';
import { AuditLogService } from '../../src/audit/audit-log.service.js';
import { parseAuditListQuery } from '../../src/audit/query.js';
import { startMigratedPg, type TestPg } from './pg.js';

// T-P5-407 수정 1 TP5407-03 — 감사 조회 응답에 보안 감사 행의 이전 값 → 새 값(개인정보 구분 · 암호화 · 법정 근거 · 사유)을 싣는다(BH-model-557).
// 보안 감사가 아닌 행은 sec = null(다른 행의 전후 값은 여전히 목록에 넣지 않는다).

const NOW = new Date('2026-12-16T03:00:00Z');
const ADMIN: Actor = { id: 'u', name: 'u', roles: ['admin'], systems: ['ERP'], status: 'active' };
const SEC = { kind: 'sensitive', enc: 'one', basis: '개인정보 보호법 제23조', why: '건강 기록과 함께 쓴다' };
const NEXT = { ...SEC, enc: 'two', why: '조회 화면에 복호화가 필요함' };
const AT = { areaId: 'a-1', ver: 1, entityId: 'e1', attrId: 'a1', column: 'TELNO' };

describe('[T-P5-407] 감사 조회 — 보안 감사 행의 전후 값', () => {
  let pg: TestPg;
  let svc: AuditLogService;

  beforeAll(async () => {
    pg = await startMigratedPg();
    svc = new AuditLogService(pg.db);
    await pg.owner.pool.query('select audit.ensure_events_partition($1::timestamptz)', ['2026-12-15T00:00:00Z']);
    const rows: [string, string, object, object][] = [
      [ATTR_SECURITY_AUDIT.set, SEC.why, { ...AT, sec: null }, { ...AT, sec: SEC, seq: 2 }],
      [ATTR_SECURITY_AUDIT.set, NEXT.why, { ...AT, sec: SEC }, { ...AT, sec: NEXT, seq: 3 }],
      [ATTR_SECURITY_AUDIT.reset, '', { ...AT, sec: NEXT }, { ...AT, sec: null, seq: 4 }],
      ['역할 변경', '', { roles: ['viewer'] }, { roles: ['modeler'] }],
    ];
    let i = 0;
    for (const [act, why, before, after] of rows) {
      await pg.owner.pool.query(
        `insert into audit.events (at, actor_id, actor_name, act, target, why, kind, result, sys_code, before, after)
         values ($1, 'tmod', '모델러', $2, '주문관리 › 주문 › 전화번호(TELNO)', $3, 'work', 'ok', 'ERP', $4, $5)`,
        [new Date(Date.UTC(2026, 11, 15, 1, 0, i++)).toISOString(), act, why, JSON.stringify(before), JSON.stringify(after)]);
    }
  }, 300_000);
  afterAll(async () => { await pg?.stop(); });

  it('[BH-model-557] 보안 직접 지정 · 값 바꿈 · 되돌림 행 — 이전 → 새 값(구분 · 암호화 · 법정 근거 · 사유), 다른 행은 sec null', async () => {
    const page = await svc.list(ADMIN, parseAuditListQuery({}), NOW);
    const got = page.items.map((x) => [x.act, x.sec]).reverse(); // 목록은 최근 것 먼저
    expect(got).toEqual([
      [ATTR_SECURITY_AUDIT.set, { before: null, after: SEC }],
      [ATTR_SECURITY_AUDIT.set, { before: SEC, after: NEXT }],
      [ATTR_SECURITY_AUDIT.reset, { before: NEXT, after: null }],
      ['역할 변경', null],
    ]);
  });
});
