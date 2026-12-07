import { describe, expect, it } from 'vitest';
import { assertAppRoleName, checkAppRole, grantStatements, quoteIdent, RUNTIME_TABLE_PRIVILEGES, type RoleFacts } from '../src/install.js';

describe('설치 — 권한 받을 앱 계정 이름 검사(TP2200-01)', () => {
  it.each(['public', 'PUBLIC', 'Public', 'pUbLiC'])('[T-P2-200] 특수 역할 %s는 거부한다(대소문자 무관)', (role) => {
    expect(() => assertAppRoleName(role)).toThrow(/PUBLIC/);
    expect(() => grantStatements(role)).toThrow(/PUBLIC/);
  });

  it.each(['', 'Bad"Role', 'a b', 'x;drop', '1abc'])('[T-P2-200] 안전하지 않은 이름(%s)은 거부한다', (role) => {
    expect(() => grantStatements(role)).toThrow(/식별자/);
  });

  it('[T-P2-200] 식별자는 큰따옴표로 인용한다', () => {
    expect(quoteIdent('neodb_app')).toBe('"neodb_app"');
    expect(quoteIdent('a"b')).toBe('"a""b"');
    const sql = grantStatements('neodb_app');
    expect(sql).toContain('GRANT USAGE ON SCHEMA "pgboss" TO "neodb_app"');
    expect(sql.every((s) => !/\bTO neodb_app\b/.test(s))).toBe(true);
  });
});

describe('설치 — 앱 계정 DB 확인(TP2200-01)', () => {
  const app: RoleFacts = { exists: true, superuser: false, isOwner: false, memberOfOwner: false };
  it('[T-P2-200] 보통 앱 계정은 통과한다', () => {
    expect(() => checkAppRole('neodb_app', app)).not.toThrow();
  });
  it.each([
    ['존재하지 않는 역할', { ...app, exists: false }, /없습니다/],
    ['superuser', { ...app, superuser: true }, /superuser/],
    ['소유 계정 자신', { ...app, isOwner: true }, /소유 계정/],
    ['소유 계정의 구성원', { ...app, memberOfOwner: true }, /소유 계정/],
  ] as const)('[T-P2-200] %s는 거부한다', (_why, facts, msg) => {
    expect(() => checkAppRole('neodb_app', facts)).toThrow(msg);
  });
});

describe('설치 — pg-boss 표 권한은 런타임이 쓰는 표만 쓰기(F-299)', () => {
  const tables = [
    { name: 'job' }, { name: 'job_common', parent: 'job' }, { name: 'j3f9a', parent: 'job' }, { name: 'job_dependency' }, { name: 'queue' }, { name: 'queue_stats' },
    { name: 'version' }, { name: 'instance' }, { name: 'warning' }, { name: 'bam' }, { name: 'schedule' }, { name: 'subscription' }, { name: 'mystery' },
  ];
  const sql = grantStatements('neodb_app', 'pgboss', tables);
  const on = (t: string) => sql.filter((s) => s.includes(`ON "pgboss"."${t}" TO`));

  it('[F-299] 모든 표 일괄 DML을 주지 않는다 — 옛 권한을 거두고 모든 표 SELECT부터', () => {
    expect(sql.some((s) => /INSERT, UPDATE, DELETE ON ALL TABLES/.test(s))).toBe(false);
    const revoke = sql.indexOf('REVOKE ALL ON ALL TABLES IN SCHEMA "pgboss" FROM "neodb_app"');
    const select = sql.indexOf('GRANT SELECT ON ALL TABLES IN SCHEMA "pgboss" TO "neodb_app"');
    expect(revoke).toBeGreaterThanOrEqual(0);
    expect(select).toBeGreaterThan(revoke);
  });

  it('[F-299] 근거 표대로 — 작업 표(분할 포함) DML · 큐는 넣기 · 갱신(지우기 없음) · 버전 · 유지 판 올림 · 예약은 SELECT+UPDATE · 구독 · 모르는 표는 SELECT만', () => {
    for (const t of ['job', 'job_common', 'j3f9a', 'job_dependency', 'queue_stats', 'instance']) expect(on(t), t).toEqual([`GRANT SELECT, INSERT, UPDATE, DELETE ON "pgboss"."${t}" TO "neodb_app"`]);
    for (const t of ['version', 'bam', 'schedule']) expect(on(t), t).toEqual([`GRANT SELECT, UPDATE ON "pgboss"."${t}" TO "neodb_app"`]);
    expect(on('queue')).toEqual(['GRANT SELECT, INSERT, UPDATE ON "pgboss"."queue" TO "neodb_app"']);
    expect(on('warning')).toEqual(['GRANT SELECT, INSERT, DELETE ON "pgboss"."warning" TO "neodb_app"']);
    expect(on('subscription')).toEqual([]);
    expect(on('mystery')).toEqual([]);
    expect(Object.keys(RUNTIME_TABLE_PRIVILEGES).sort()).toEqual(['bam', 'instance', 'job', 'job_dependency', 'queue', 'queue_stats', 'schedule', 'subscription', 'version', 'warning']);
    expect(RUNTIME_TABLE_PRIVILEGES.subscription.privs).toEqual(['SELECT']);
    for (const v of Object.values(RUNTIME_TABLE_PRIVILEGES)) expect(v.why.length).toBeGreaterThan(5);
  });

  it('[F-299] 안전하지 않은 표 이름은 거부한다', () => {
    expect(() => grantStatements('neodb_app', 'pgboss', [{ name: 'job"; drop' }])).toThrow(/식별자/);
  });
});
