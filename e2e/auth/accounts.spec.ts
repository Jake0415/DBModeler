import { expect } from '@playwright/test';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { accountStatePath, test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';

// 로그인 요청 본문과 임시 비밀번호 변경 단계는 첨부에 담지 않는다.
test.use({ trace: 'off', screenshot: 'off', video: 'off' });

// 로그인 묶음 전체를 같은 계정 기준 상태에서 시작한다. 각 계정은 별도 세션을 쓴다.
resetScenarioBeforeAll();

function denial(account: TestAccount): { id: string; message: string | RegExp } | undefined {
  if (account.status === 'stopped') {
    return { id: 'BH-login-013', message: '사용이 중지된 계정입니다. 관리자에게 문의하세요' };
  }
  if ((account.untilDays ?? 0) < 0) {
    return { id: 'BH-login-014', message: /^사용 기한\(\d{4}-\d{2}-\d{2}\)이 지난 계정입니다\. 사업 담당자나 관리자에게 기한 연장을 요청하세요$/ };
  }
  if (account.status === 'locked') {
    return { id: 'BH-login-015', message: /^비밀번호를 여러 번 틀려 계정이 잠겼습니다\. [1-9]\d*분 뒤 다시 시도하거나 관리자에게 잠금 해제를 요청하세요$/ };
  }
}

for (const account of TEST_ACCOUNTS) {
  const denied = denial(account);
  if (denied) {
    test(`[SC-56][${denied.id}] ${account.id} 로그인 거부 및 이유 안내`, async ({ accountAuth, page }) => {
      const response = await accountAuth.login(account);
      expect(response.status()).toBe(401);
      await expect(page).toHaveURL('/login');
      await expect(page.getByRole('alert')).toHaveText(denied.message);
    });
    continue;
  }

  const firstScreen = account.pwTemp ? { id: 'BH-login-028', name: '임시 비밀번호 변경' } : { id: 'BH-login-040', name: '홈' };
  test(`[SC-56][${firstScreen.id}] ${account.id} 로그인 후 ${firstScreen.name} 표시 및 세션 재사용`, async ({ accountAuth, page, browser, baseURL }) => {
    const response = await accountAuth.login(account);
    expect(response.status()).toBe(200);

    if (account.pwTemp) {
      await expect(page).toHaveURL('/login');
      await expect(page.getByText('임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.', { exact: true })).toBeVisible();
      await expect(page.getByLabel('새 비밀번호', { exact: true })).toBeFocused();
      await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeHidden();
    } else {
      await expect(page).toHaveURL('/');
      await expect(page.getByRole('main')).toBeVisible();
    }

    await accountAuth.saveState(account);
    const restored = await browser.newContext({ baseURL, storageState: accountStatePath(account) });
    try {
      const me = await restored.request.get('/api/v1/auth/me');
      expect(me.status()).toBe(200);
      const { id, roles, pwChangeRequired } = await me.json();
      expect(id).toBe(account.id);
      expect([...roles].sort()).toEqual([...account.roles].sort());
      expect(pwChangeRequired).toBe(Boolean(account.pwTemp));
    } finally {
      await restored.close();
    }
  });
}
