// 역할 시나리오 공용 도우미(T-P1-13) — 기대값은 목업(docs/ux/mockups) · 권한표(packages/rules PERMS)에서 옮긴 것이다. 구현에서 베끼지 않는다.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect, type APIResponse, type Page, type Response } from '@playwright/test';

/** 목업 assets/app.js 41줄 ROLE_NAME */
export const ROLE_NAME: Record<string, string> = { modeler: '모델러', biz: '업무 담당자', da: 'DA', owner: '기관 담당자', admin: 'Admin', auditor: '감리' };

/** 목업 error.html 52줄 — ‘지금 역할: …’ (역할이 없으면 ‘조회만’) */
export const roleLine = (roles: readonly string[]): string => roles.map((r) => ROLE_NAME[r]).join(', ') || '조회만';

export function testPassword(): string {
  const pw = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
  if (!pw) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
  return pw;
}

/** 값이 단계 이름 · 보고서에 남지 않게 입력한다(account-auth.ts와 같은 방식) */
export async function fillSecret(page: Page, label: string, value: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).evaluate((input: HTMLInputElement, v) => {
    input.value = v;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

const isPost = (path: string) => (res: Response) => new URL(res.url()).pathname === path && res.request().method() === 'POST';

/** 로그인 화면을 실제로 거쳐 로그인한다 — 비밀번호를 지정할 수 있다(S-09 새 비밀번호) */
export async function loginWith(page: Page, id: string, password: string): Promise<Response> {
  await page.goto('/login');
  await page.getByLabel('ID', { exact: true }).fill(id);
  await fillSecret(page, '비밀번호', password);
  const [res] = await Promise.all([page.waitForResponse(isPost('/api/v1/auth/login')), page.getByRole('button', { name: '로그인', exact: true }).click()]);
  return res;
}

export const waitPost = (page: Page, path: string) => page.waitForResponse(isPost(path));

/** API 오류 응답 — 상태와 domain code */
export async function expectApiError(res: APIResponse, status: number, code: string): Promise<void> {
  expect(res.status(), `${res.url()} 상태`).toBe(status);
  const body = (await res.json()) as { code?: string };
  expect(body.code, `${res.url()} code`).toBe(code);
}

/** 목업 error.html 403 — 머리 · 제목 · 이유 줄 · 동작 */
export async function expect403Screen(page: Page, what: string, need: string, roles: readonly string[]): Promise<void> {
  await expect(page).toHaveURL(/\/error\?code=403/);
  const box = page.locator('#err');
  await expect(box.locator('.code')).toHaveText('403 · 권한 없음');
  await expect(box.getByRole('heading', { level: 1 })).toHaveText('이 화면을 볼 권한이 없습니다');
  const josa = (w: string) => {
    const c = w.charCodeAt(w.length - 1);
    return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0 ? '은' : '는');
  };
  await expect(box.locator('p')).toHaveText(`${josa(what)} ${need} 역할이 필요합니다. 지금 역할: ${roleLine(roles)}.`);
  await expect(box.getByRole('link', { name: '역할 변경 요청', exact: true })).toBeVisible();
  await expect(box.getByRole('link', { name: '홈으로', exact: true })).toBeVisible();
}
