import { expect, test } from 'vitest';
import { auditExpectation } from '../../e2e/rbac/audit-expectation';
import matrix from '../../e2e/rbac/perm-matrix.json';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';

test.each([
  ['texp', 'expired'],
  ['tstop', 'stopped'],
] as const)('[T-P1-12] %s 계정은 역할 판정 전에 로그인과 API가 거부된다', (id, reason) => {
  const account = TEST_ACCOUNTS.find((candidate) => candidate.id === id)!;
  expect(auditExpectation(account, { allow: true })).toEqual({ kind: 'login-denied', reason, apiStatus: 401 });
});

test.each([
  ['audit.view', true, undefined],
  ['users', false, 'role'],
] as const)('[R-05] 임시 비밀번호를 바꾼 뒤 %s 칸은 역할대로 판정한다', (perm, allow, reason) => {
  const account = TEST_ACCOUNTS.find((candidate) => candidate.id === 'tdatmp')!;
  const cell = matrix.perms.find((candidate) => candidate.account === account.id && candidate.perm === perm)!;
  expect(auditExpectation(account, cell)).toEqual({ kind: 'role', changePassword: true, allow, reason });
});

test('[T-P1-12] 유효한 계정은 권한표의 역할 거부를 그대로 검사한다', () => {
  const account = TEST_ACCOUNTS.find((candidate) => candidate.id === 'tmod')!;
  const cell = matrix.perms.find((candidate) => candidate.account === account.id && candidate.perm === 'users')!;
  expect(auditExpectation(account, cell)).toEqual({ kind: 'role', changePassword: false, allow: false, reason: 'role' });
});
