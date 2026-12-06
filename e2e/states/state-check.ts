import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Browser, type BrowserContext, type Page, type Response, type TestInfo } from '@playwright/test';
import { TEST_ACCOUNTS, type TestAccount } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';
import matrix from '../rbac/perm-matrix.json';

export { test };

// 공통 로그인 fixture가 비밀번호를 입력하는 과정은 첨부에 담지 않는다.
test.use({ trace: 'off', screenshot: 'off', video: 'off', viewport: { width: 1920, height: 1080 } });

type State = {
  account: string;
  anonymous: boolean;
  url: string;
  baseline: string;
  heading: string;
  accountHeading: boolean;
  checks: (string | [role: Parameters<Page['getByRole']>[0], name: string])[];
  error: boolean;
  forbidden: boolean;
  login: boolean;
  entry: string[];
  actions: [permission: string, name: string, scope?: 'system'][];
  system: string;
};

type Fixtures = {
  browser: Browser;
  baseURL?: string;
  page: Page;
  accountAuth: { login: (account: TestAccount) => Promise<Response> };
};

async function checkControls(page: Page, state: State) {
  for (const [perm, name, scope] of state.actions) {
    const target = scope === 'system' ? `sys:${state.system}` : '-';
    const cell = matrix.perms.find((row) => row.account === state.account && row.perm === perm && row.target === target);
    expect(cell, `${state.account} · ${perm} · ${target}`).toBeDefined();
    if (cell?.allow) continue;

    const controls = page.getByRole('button', { name, exact: true })
      .or(page.getByRole('link', { name, exact: true }))
      .or(page.getByRole('menuitem', { name, exact: true }));
    for (const control of await controls.all()) {
      if (!(await control.isVisible())) continue;
      await expect(control, `${name} · ${perm}`).toBeDisabled();
      await expect(control).toHaveAttribute('aria-disabled', 'true');
      const reason = await control.evaluate((el) => {
        const description = (el.getAttribute('aria-describedby') ?? '').split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
        return el.getAttribute('aria-description') || el.getAttribute('title') || description;
      });
      expect(reason.trim(), `${name}을(를) 사용할 수 없는 이유`).not.toBe('');
    }
  }
}

async function screenshotDifference(page: Page, info: TestInfo, name: string) {
  const directory = resolve(__dirname, '../baseline/mockups');
  const indexFile = resolve(directory, 'index.json');
  const index: { name: string; dupOf?: string }[] = existsSync(indexFile)
    ? JSON.parse(readFileSync(indexFile, 'utf8')) : [];
  const file = resolve(directory, `${index.find((item) => item.name === name)?.dupOf ?? name}.png`);
  try {
    const actual = await page.screenshot({ animations: 'disabled', timeout: 5_000 });
    await info.attach('앱 화면', { body: actual, contentType: 'image/png' });
    if (!existsSync(file)) throw new Error(`기준 이미지 없음: ${name}.png`);
    const baseline = readFileSync(file);
    const { png, ...metrics } = await page.evaluate(async ([reference, screenshot]) => {
      async function load(encoded: string) {
        const img = new Image();
        img.src = `data:image/png;base64,${encoded}`;
        await img.decode();
        return img;
      }
      const [before, after] = await Promise.all([load(reference), load(screenshot)]);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(before.width, after.width);
      canvas.height = Math.max(before.height, after.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const read = (img: HTMLImageElement) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height);
      };
      const a = read(before).data;
      const diff = read(after);
      let different = 0;
      for (let i = 0; i < a.length; i += 4) {
        const b = diff.data;
        if (Math.abs(a[i] - b[i]) <= 16 && Math.abs(a[i + 1] - b[i + 1]) <= 16
          && Math.abs(a[i + 2] - b[i + 2]) <= 16 && Math.abs(a[i + 3] - b[i + 3]) <= 16) continue;
        b.set([220, 25, 105, 255], i);
        different++;
      }
      ctx.putImageData(diff, 0, 0);
      const total = canvas.width * canvas.height;
      return {
        png: canvas.toDataURL().split(',')[1], different, total, percent: 100 * different / total,
        baselineSize: [before.width, before.height], actualSize: [after.width, after.height],
      };
    }, [baseline.toString('base64'), actual.toString('base64')]);
    await info.attach('목업 기준 화면', { body: baseline, contentType: 'image/png' });
    await info.attach('차이 픽셀', { body: Buffer.from(png, 'base64'), contentType: 'image/png' });
    await info.attach('스크린샷 차이', { body: JSON.stringify(metrics), contentType: 'application/json' });
  } catch (error) {
    await info.attach('스크린샷 비교 불가', { body: String(error), contentType: 'text/plain' });
  }
}

export async function verifyState({ accountAuth, baseURL, browser, page }: Fixtures, info: TestInfo, state: State) {
  const account = TEST_ACCOUNTS.find(({ id }) => id === state.account);
  if (!account) throw new Error(`등록되지 않은 시험 계정: ${state.account}`);
  let storageState: Awaited<ReturnType<BrowserContext['storageState']>> = { cookies: [], origins: [] };
  if (!state.anonymous) {
    const response = await accountAuth.login(account);
    expect(response.status(), `${account.id} 세션 생성`).toBe(200);
    storageState = await page.context().storageState();
  }
  const context = await browser.newContext({ baseURL, viewport: page.viewportSize(), storageState });
  try {
    const statePage = await context.newPage();
    const consoleErrors: string[] = [];
    statePage.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
    statePage.on('pageerror', (error) => consoleErrors.push(error.message));
    try {
      const response = await statePage.goto(state.url);
      expect(response?.ok(), state.url).toBe(true);
      if (state.error) await expect(statePage).toHaveURL(/\/error\?/);
      else if (!state.login) await expect(statePage).not.toHaveURL(/\/(?:error|login)(?:[?#]|$)/);
      if (state.login) {
        await expect(statePage).toHaveURL(/\/login(?:[?#]|$)/);
        await expect(statePage.getByLabel('ID', { exact: true })).toBeVisible();
        await expect(statePage.getByLabel('비밀번호', { exact: true })).toBeVisible();
        await expect(statePage.getByRole('button', { name: '로그인', exact: true })).toBeVisible();
      }
      if (state.forbidden) await expect(statePage).toHaveURL(/code=403/);

      const heading = state.accountHeading ? account.name : state.heading;
      await expect(statePage.getByRole('heading', { name: heading, exact: true })).toBeVisible();
      for (const name of state.entry) await statePage.getByRole('button', { name, exact: true }).click();
      for (const check of state.checks) {
        const locator = typeof check === 'string'
          ? statePage.getByText(check) : statePage.getByRole(check[0], { name: check[1], exact: true });
        await expect.soft(locator.filter({ visible: true }).first(), String(check)).toBeVisible();
      }
      await checkControls(statePage, state);
    } finally {
      await screenshotDifference(statePage, info, state.baseline);
      await info.attach('콘솔 · 페이지 오류', { body: JSON.stringify(consoleErrors), contentType: 'application/json' });
      expect.soft(consoleErrors).toEqual([]);
    }
  } finally {
    await context.close();
  }
}
