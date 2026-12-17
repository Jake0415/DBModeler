import { randomBytes } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import openapi from '../../apps/api/openapi/openapi.json';
import { test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import { auditExpectation } from './audit-expectation';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

type Reason = 'role' | 'stopped' | 'expired' | 'pwTemp' | 'scope';
type Selector = {
  path: string;
  role: Parameters<Page['getByRole']>[0];
  name: string;
};
type Surface = {
  /** 다른 시험 파일이 도는 칸(T-P3-951 — p3-matrix · p3-approvals) */
  spec?: string;
  api: { method: string; path: string; body?: Record<string, unknown> };
  screen: Selector & {
    entry?: Selector;
    roleDeniedPage?: { heading: string; reason: string };
    dimOnRole?: { reason: string };
  };
};
type Mapping = { phase: string; surface: Surface | null };
type Cell = { account: string; allow: boolean; reason?: string };

const mappings = surfaceMap as unknown as {
  perms: Record<string, Mapping>;
  acts: Record<string, Mapping>;
};
const apiPaths = openapi.paths as unknown as Record<string, Record<string, { 'x-perm': string }>>;
const accounts = new Map(TEST_ACCOUNTS.map((account) => [String(account.id), account]));
const reasonCode: Record<Reason, string> = {
  role: 'FORBIDDEN',
  stopped: 'AUTH_ACCOUNT_STOPPED',
  expired: 'AUTH_ACCOUNT_EXPIRED',
  pwTemp: 'SESSION_PASSWORD_CHANGE_REQUIRED',
  scope: 'FORBIDDEN_SCOPE',
};
const reasonText: Record<Reason, RegExp> = {
  role: /역할|만 할 수/,
  stopped: /^사용이 중지된 계정입니다\. 관리자에게 문의하세요[.]?$/,
  expired: /^사용 기한\(\d{4}-\d{2}-\d{2}\)이 지난 계정입니다\. 사업 담당자나 관리자에게 기한 연장을 요청하세요[.]?$/,
  pwTemp: /임시 비밀번호.*새 비밀번호/,
  scope: /담당|범위/,
};

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

function verifyMapping(expected: string[], actual: Record<string, Mapping>) {
  expect(Object.keys(actual).sort(), '기준표와 연결표의 키').toEqual([...new Set(expected)].sort());
}

verifyMapping(matrix.perms.map((cell) => cell.perm), mappings.perms);
verifyMapping(matrix.acts.map((cell) => cell.case), mappings.acts);

function validateApi(api: Surface['api'], permission?: string) {
  const operation = apiPaths[api.path]?.[api.method.toLowerCase()];
  expect(operation, `OpenAPI ${api.method} ${api.path}`).toBeDefined();
  if (permission) expect(operation['x-perm']).toBe(permission);
}

function targetPath(path: string, target: string) {
  return path.replace('{target}', encodeURIComponent(target));
}

function control(page: Page, selector: Selector) {
  return page.getByRole(selector.role, { name: selector.name, exact: true });
}

async function checkScreen(page: Page, expected: ReturnType<typeof auditExpectation>, screen: Surface['screen'], target: string) {
  const path = targetPath(screen.path, target);
  await page.goto(path);
  if (expected.kind === 'login-denied') {
    await expect.soft(page, `세션 없이 ${path} 주소 열기`).toHaveURL(/\/login\?from=/);
    await expect.soft(control(page, screen)).toBeHidden();
    return;
  }

  const reason = expected.reason as Reason | undefined;
  const element = control(page, screen);
  if (expected.allow) {
    await expect.soft(element, `${path} 허용 항목`).toBeVisible();
    await expect.soft(element).toBeEnabled();
  } else if (reason === 'role' && !screen.dimOnRole) {
    if (screen.roleDeniedPage) {
      await expect.soft(page, `${path} 주소 직접 입력`).toHaveURL(/\/error\?code=403(?:&|$)/);
      await expect.soft(page.getByRole('heading', { name: screen.roleDeniedPage.heading })).toBeVisible();
      await expect.soft(page.getByText(screen.roleDeniedPage.reason, { exact: false })).toBeVisible();
    }
    await expect.soft(element).toBeHidden();
    if (screen.entry) {
      await page.goto(targetPath(screen.entry.path, target));
      await expect(page.getByRole('main')).toBeVisible();
      await expect.soft(control(page, screen.entry), '권한 없는 메뉴 숨김').toBeHidden();
    }
  } else {
    await expect.soft(element).toBeVisible();
    await expect.soft(element).toHaveClass(/\bdim\b/);
    await expect.soft(element).toHaveAttribute('aria-disabled', 'true');
    const message = reason === 'role' ? screen.dimOnRole?.reason : reason && reasonText[reason];
    await expect.soft(element).toHaveAccessibleDescription(message ?? /\S/);
  }
}

async function changeTemporaryPassword(page: Page) {
  const nextPassword = `A!7#${randomBytes(8).toString('hex').replace(/(.)\1{2,}/g, '$1')}`;
  for (const label of ['새 비밀번호', '새 비밀번호 확인']) {
    // Allure 단계에 시험 비밀번호가 기록되지 않게 입력한다.
    await page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, value) => {
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, nextPassword);
  }
  await page.getByRole('button', { name: '비밀번호 바꾸고 계속', exact: true }).click();
  await expect(page).toHaveURL('/');
}

function auditCell(title: string, cell: Cell, surface: Surface, target: string) {
  const account = accounts.get(cell.account);
  if (!account) throw new Error(`기준표에 등록된 시험 계정이 없습니다: ${cell.account}`);
  const expected = auditExpectation(account, cell);

  test(title, async ({ accountAuth, page }) => {
    await test.step('시험 계정 로그인', async () => {
      const login = await accountAuth.login(account);
      if (expected.kind === 'login-denied') {
        expect.soft(login.status()).toBe(401);
        expect.soft(await login.json()).toMatchObject({ code: reasonCode[expected.reason] });
        await expect.soft(page.getByRole('alert')).toHaveText(reasonText[expected.reason]);
      } else {
        expect(login.status()).toBe(200);
      }
    });

    const { api, screen } = surface;
    const route = targetPath(api.path, target);
    const changePassword = expected.kind === 'role' && expected.changePassword;
    try {
      if (changePassword) await test.step('임시 비밀번호 변경', () => changeTemporaryPassword(page));

      await test.step(`API 직접 호출 ${api.method} ${route}`, async () => {
        const response = await page.request.fetch(route, { method: api.method, data: api.body, maxRedirects: 0 });
        if (expected.kind === 'login-denied') {
          expect.soft(response.status(), '로그인 거부 뒤 세션 없는 요청').toBe(expected.apiStatus);
          expect.soft(await response.json()).toMatchObject({ code: 'AUTH_REQUIRED', message: /로그인/ });
        } else if (expected.allow) {
          expect.soft(response.status(), '허용 시 HTTP 2xx').toBeGreaterThanOrEqual(200);
          expect.soft(response.status(), '허용 시 HTTP 2xx').toBeLessThan(300);
        } else {
          const reason = expected.reason as Reason | undefined;
          const error = await response.json().catch(() => null);
          expect.soft(response.status(), `거부 시 HTTP 403 (실제 코드: ${error?.code ?? '없음'})`).toBe(403);
          expect.soft({ code: error?.code, message: error?.message }).toMatchObject({
            code: reason ? reasonCode[reason] : expect.stringMatching(/\S/),
            message: reason ? reasonText[reason] : expect.stringMatching(/\S/),
          });
        }
      });

      await test.step('화면 권한과 주소 직접 입력', () => checkScreen(page, expected, screen, target));
    } finally {
      if (changePassword) {
        await test.step('시나리오 DB 초기화', async () => {
          const { resetScenarioDb } = await import('../../scripts/e2e-db-reset-lib.mjs');
          await resetScenarioDb();
        });
      }
    }
  });
}

for (const cell of matrix.perms) {
  const { surface } = mappings.perms[cell.perm];
  if (!surface || surface.spec) continue;
  validateApi(surface.api, cell.perm);
  const trace = cell.perm === 'audit.view' ? '[R-15] ' : '';
  auditCell(`${trace}${cell.account} · ${cell.perm} · ${cell.target}`, cell, surface, cell.target);
}

for (const cell of matrix.acts) {
  const { surface } = mappings.acts[cell.case];
  if (!surface || surface.spec) continue;
  validateApi(surface.api);
  auditCell(`${cell.account} · ${cell.case}`, cell, surface, cell.case);
}

test('[R-05] tdatmp · 변경 전용 세션 · 감사 로그와 사용자 관리', async ({ accountAuth, page }) => {
  const account = accounts.get('tdatmp')!;
  const login = await accountAuth.login(account);
  expect(login.status()).toBe(200);
  expect(await login.json()).toMatchObject({ pwChangeRequired: true });
  await expect(page.getByText(reasonText.pwTemp)).toBeVisible();

  for (const permission of ['audit.view', 'users']) {
    const { surface } = mappings.perms[permission];
    if (!surface) throw new Error(`변경 전용 세션 검사에 연결된 표면이 없습니다: ${permission}`);
    const response = await page.request.get(surface.api.path);
    expect.soft(response.status(), surface.api.path).toBe(403);
    expect.soft(await response.json()).toMatchObject({ code: reasonCode.pwTemp, message: reasonText.pwTemp });
    await page.goto(surface.screen.path);
    await expect.soft(page).toHaveURL(/\/login\?from=/);
  }
});
