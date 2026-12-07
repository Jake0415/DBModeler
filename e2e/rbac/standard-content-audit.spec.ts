// 권한 E2E 보강 (T-P1-25) — R-04 · R-15
// - 기준: e2e/rbac/perm-matrix.json(권한표, 고치지 않음) · packages/rules PERMS · surface-map.json(P1 표면)
// - R-04: Admin은 표준 내용(type.std · type.add · dict.group · dict.purge)을 바꾸지 않는다 — DA만.
//   P1에는 이 권한의 API · 화면이 아직 없다(datatypes = T-P2-401 최소 규칙 · P3 화면, domain-groups = P3). 그래서 실제 로그인 세션의
//   서버 판정(GET /api/v1/auth/me 의 can)이 권한표 · PERMS와 같은지 확인한다. 화면 · 변경 API 403은 뒤 단계 배정(완료 보고 ‘배정 재검토’).
// - R-15: 기관 담당자(town) · 감리(taud)는 감사 로그 화면을 보고 API 200, 권한 없는 역할은 403 · 메뉴 숨김 · 주소 직접 입력 403 화면.
// 시험 제목의 [행 ID]는 정적 수집(trace-lib scanTestFiles)이 읽도록 문자열 그대로 쓴다(템플릿 문자열은 수집하지 않는다).
import { expect, type Page } from '@playwright/test';
import { permOf } from '../../packages/rules/src/perms';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import { resetScenarioBeforeAll } from '../fixtures/scenario-db';
import matrix from './perm-matrix.json';
import surfaceMap from './surface-map.json';

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
resetScenarioBeforeAll();

const STANDARD_CONTENT = ['type.std', 'type.add', 'dict.group', 'dict.purge'] as const;
const accounts = new Map(TEST_ACCOUNTS.map((account) => [String(account.id), account]));
const account = (id: string): TestAccount => {
  const found = accounts.get(id);
  if (!found) throw new Error(`시험 계정이 없습니다: ${id}`);
  return found;
};
const cell = (accountId: string, perm: string) => {
  const found = matrix.perms.find((c) => c.account === accountId && c.perm === perm && c.target === '-');
  if (!found) throw new Error(`권한표에 칸이 없습니다: ${accountId} · ${perm}`);
  return found;
};
const audit = surfaceMap.perms['audit.view'].surface!;

async function me(page: Page) {
  const response = await page.request.get('/api/v1/auth/me');
  expect(response.status(), 'GET /api/v1/auth/me').toBe(200);
  return (await response.json()) as { id: string; roles: string[]; can: string[] };
}

test('[R-04] 권한표 · PERMS — 표준 내용 권한(type.std · type.add · dict.group · dict.purge)은 DA만, Admin은 거부(역할)', () => {
  for (const perm of STANDARD_CONTENT) {
    expect(permOf(perm).roles, `PERMS ${perm} 역할 = DA만(admin 없음)`).toEqual(['da']);
    expect(cell('tadm', perm), `권한표 tadm · ${perm}`).toMatchObject({ allow: false, reason: 'role' });
    expect(cell('tda', perm), `권한표 tda · ${perm}`).toMatchObject({ allow: true });
  }
});

test('[R-04] Admin 로그인 세션 — 서버가 주는 할 수 있는 일(can)에 표준 내용 권한이 없고 관리 권한만 있다', async ({ accountAuth, page }) => {
  const login = await accountAuth.login(account('tadm'));
  expect(login.status()).toBe(200);
  const session = await me(page);
  expect(session.roles).toEqual(['admin']);
  for (const perm of STANDARD_CONTENT) expect.soft(session.can, `tadm can 에 ${perm} 없음`).not.toContain(perm);
  for (const perm of ['users', 'settings', 'audit.view']) expect.soft(session.can, `tadm can 에 ${perm} 있음`).toContain(perm);
});

test('[R-04] DA 로그인 세션 — 표준 내용 권한(type.std · type.add · dict.group · dict.purge)이 있다', async ({ accountAuth, page }) => {
  const login = await accountAuth.login(account('tda'));
  expect(login.status()).toBe(200);
  const session = await me(page);
  for (const perm of STANDARD_CONTENT) expect.soft(session.can, `tda can 에 ${perm} 있음`).toContain(perm);
});

async function expectAuditAllowed(page: Page) {
  expect(cell(String((await me(page)).id), 'audit.view')).toMatchObject({ allow: true });
  const response = await page.request.get(audit.api.path);
  expect.soft(response.status(), `${audit.api.path} 허용 200`).toBe(200);
  expect.soft(await response.json()).toBeTruthy();
  await page.goto(audit.screen.entry!.path);
  await expect(page.getByRole('main')).toBeVisible();
  await expect.soft(page.getByRole('link', { name: audit.screen.entry!.name, exact: true }), '감사 로그 메뉴 보임').toBeVisible();
  await page.getByRole('link', { name: audit.screen.entry!.name, exact: true }).first().click();
  await expect.soft(page).toHaveURL(/\/audit(?:[?#]|$)/);
  await expect.soft(page.getByRole('heading', { name: audit.screen.name, exact: true })).toBeVisible();
}

async function expectAuditDenied(page: Page) {
  expect(cell(String((await me(page)).id), 'audit.view')).toMatchObject({ allow: false, reason: 'role' });
  const response = await page.request.get(audit.api.path);
  const error = await response.json().catch(() => null);
  expect.soft(response.status(), `${audit.api.path} 거부 403 (코드: ${error?.code ?? '없음'})`).toBe(403);
  expect.soft(error).toMatchObject({ code: 'FORBIDDEN' });
  await page.goto(audit.screen.entry!.path);
  await expect(page.getByRole('main')).toBeVisible();
  await expect.soft(page.getByRole('link', { name: audit.screen.entry!.name, exact: true }), '감사 로그 메뉴 숨김').toBeHidden();
  await page.goto(audit.screen.path);
  await expect.soft(page, '주소 직접 입력').toHaveURL(/\/error\?code=403(?:&|$)/);
  await expect.soft(page.getByRole('heading', { name: audit.screen.roleDeniedPage!.heading })).toBeVisible();
  await expect.soft(page.getByText(audit.screen.roleDeniedPage!.reason, { exact: false })).toBeVisible();
  await expect.soft(page.getByRole('heading', { name: audit.screen.name, exact: true })).toBeHidden();
}

test('[R-15] 기관 담당자(town) — 감사 로그 메뉴 · 화면을 보고 API 200', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('town'))).status()).toBe(200);
  await expectAuditAllowed(page);
});

test('[R-15] 기관 담당자2(town2) — 감사 로그 메뉴 · 화면을 보고 API 200', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('town2'))).status()).toBe(200);
  await expectAuditAllowed(page);
});

test('[R-15] 감리(taud) — 감사 로그 메뉴 · 화면을 보고 API 200', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('taud'))).status()).toBe(200);
  await expectAuditAllowed(page);
});

test('[R-15] 권한 없는 역할(tmod 모델러 외주) — 감사 로그 API 403 · 메뉴 숨김 · 주소 직접 입력 403 화면', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('tmod'))).status()).toBe(200);
  await expectAuditDenied(page);
});

test('[R-15] 권한 없는 역할(tmodin 모델러 내부) — 감사 로그 API 403 · 메뉴 숨김 · 주소 직접 입력 403 화면', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('tmodin'))).status()).toBe(200);
  await expectAuditDenied(page);
});

test('[R-15] 권한 없는 역할(tview 조회만) — 감사 로그 API 403 · 메뉴 숨김 · 주소 직접 입력 403 화면', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('tview'))).status()).toBe(200);
  await expectAuditDenied(page);
});

test('[R-15] 권한 없는 역할(tbiz 업무 담당자) — 감사 로그 API 403 · 메뉴 숨김 · 주소 직접 입력 403 화면', async ({ accountAuth, page }) => {
  expect((await accountAuth.login(account('tbiz'))).status()).toBe(200);
  await expectAuditDenied(page);
});
