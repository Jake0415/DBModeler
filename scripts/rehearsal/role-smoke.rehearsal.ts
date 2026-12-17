// [T-P1-15b][I-06] 복구 리허설 7단계 — 복원한 서버에서 역할별 로그인 · 첫 화면(e2e/auth/accounts.spec.ts의 로그인 · 첫 화면 확인과 같은 기준).
// DB 초기화(resetScenarioBeforeAll)는 하지 않는다 — 복원된 상태 그대로가 시험 대상이다(시험 계정은 원래 프로젝트에 넣은 것이 복원됨).
// nginx 로그인 속도 제한(처음 10번 · 뒤로 분당 1번 — infra/nginx/nginx.conf)에 걸리지 않게 역할마다 한 계정 + 거부 한 계정 = 9번만 로그인한다.
import { expect } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { accountStatePath, test } from '../../e2e/fixtures/account-auth';

/** 역할마다 한 계정(admin · da · modeler · owner · auditor · biz · 역할 없음) + 임시 비밀번호 + 사용 중지(거부) */
const PICK = ['tadm', 'tda', 'tmod', 'town', 'taud', 'tbiz', 'tview', 'tdatmp', 'tstop'];
const accounts = PICK.map((id) => {
  const a = TEST_ACCOUNTS.find((x) => x.id === id);
  if (!a) throw new Error(`시험 계정 ${id}가 없습니다`);
  return a;
});

test.use({ trace: 'off', screenshot: 'off', video: 'off' });

for (const account of accounts) {
  if (account.status === 'stopped') {
    test(`[T-P1-15b][I-06] 복원 서버 — ${account.id} 사용 중지 계정은 로그인 거부(401)`, async ({ accountAuth, page }) => {
      const response = await accountAuth.login(account);
      expect(response.status()).toBe(401);
      await expect(page).toHaveURL('/login');
      await expect(page.getByText('사용이 중지된 계정입니다. 관리자에게 문의하세요', { exact: true })).toBeVisible();
    });
    continue;
  }
  test(`[T-P1-15b][I-06] 복원 서버 — ${account.id}(${account.roles.join('+') || '역할 없음'}) 로그인 후 ${account.pwTemp ? '임시 비밀번호 변경' : '홈'} · 세션 재사용`, async ({ accountAuth, page, browser, baseURL }) => {
    const response = await accountAuth.login(account);
    expect(response.status()).toBe(200);
    if (account.pwTemp) {
      await expect(page).toHaveURL('/login');
      await expect(page.getByText('임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 계속할 수 있습니다.', { exact: true })).toBeVisible();
    } else {
      await expect(page).toHaveURL('/');
      await expect(page.getByRole('main')).toBeVisible();
    }
    await accountAuth.saveState(account);
    const restored = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, storageState: accountStatePath(account) });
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
