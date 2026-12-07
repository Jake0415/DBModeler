import { describe, expect, it } from 'vitest';
import { assertAppRoleName, checkAppRole, grantStatements, quoteIdent, type RoleFacts } from '../src/install.js';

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
