import type { TestAccount } from '../../packages/domain/src/test-accounts';

type Cell = { allow: boolean; reason?: string };

export function auditExpectation(account: TestAccount, { allow, reason }: Cell) {
  if (account.status === 'stopped') return { kind: 'login-denied', reason: 'stopped', apiStatus: 401 } as const;
  if ((account.untilDays ?? 0) < 0) return { kind: 'login-denied', reason: 'expired', apiStatus: 401 } as const;
  return { kind: 'role', changePassword: account.pwTemp === true, allow, reason } as const;
}
