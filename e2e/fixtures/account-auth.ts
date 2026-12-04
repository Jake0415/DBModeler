import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { test as base, type Response } from '@playwright/test';
import type { TestAccount } from '../../packages/domain/src/test-accounts';

export function accountStatePath(account: TestAccount): string {
  return resolve(__dirname, '../../test-results/.auth', `${account.id}.json`);
}

type AccountAuth = {
  login: (account: TestAccount) => Promise<Response>;
  saveState: (account: TestAccount) => Promise<void>;
};

export const test = base.extend<{ accountAuth: AccountAuth }>({
  accountAuth: async ({ page }, use) => {
    await use({
      async login(account) {
        const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
        if (!password) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');

        await page.goto('/login');
        await page.getByLabel('ID', { exact: true }).fill(account.id);
        // 키보드 입력 동작은 값이 Allure 단계 이름에 남는다.
        await page.getByLabel('비밀번호', { exact: true }).evaluate((input: HTMLInputElement, value) => {
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }, password);
        const [response] = await Promise.all([
          page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/auth/login' && res.request().method() === 'POST'),
          page.getByRole('button', { name: '로그인', exact: true }).click(),
        ]);
        return response;
      },
      async saveState(account) {
        await page.context().storageState({ path: accountStatePath(account) });
      },
    });
  },
});
