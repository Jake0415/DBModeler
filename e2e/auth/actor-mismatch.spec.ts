import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { expect } from '@playwright/test';
import { TEST_ACCOUNTS } from '../../packages/domain/src/test-accounts';
import { test } from '../fixtures/account-auth';

// 쓰기 요청 행위자 확인(F-721 · D-077 · T-P3-003) — 두 탭 E2E.
// 탭 A가 계정 A로 로그인해 있는 동안 같은 브라우저의 세션 쿠키가 계정 B로 바뀐 뒤(다른 컨텍스트에서 B로 로그인해 쿠키를 옮김),
// A가 쓰기를 보내면 서버가 409 SESSION_ACTOR_MISMATCH로 거절하고(쓰기 안 됨) 화면은 /auth/me를 다시 확인해 첫 화면 · 바뀐 계정 안내로 간다.
const A = TEST_ACCOUNTS.find((a) => a.id === 'tmodin')!;
const B = TEST_ACCOUNTS.find((a) => a.id === 'tda')!;

// T-P3-002 병합 뒤 해제 — D-092 덧붙임 4(서버 가드가 없으면 거절하지 않는다). 조정자가 001 → 002 → 003 병합 뒤 해제 · 실행한다.
test.fixme('[F-721] 탭 A 로그인 뒤 쿠키가 계정 B로 바뀌면 A의 쓰기는 거절되고 첫 화면 · 바뀐 계정 안내', async ({ accountAuth, page, browser, baseURL }) => {
  expect((await accountAuth.login(A)).status()).toBe(200);
  await page.goto('/mypage#security');
  await expect(page.getByLabel('지금 비밀번호', { exact: true })).toBeVisible();

  // 다른 컨텍스트에서 B로 로그인 → 그 세션 쿠키를 A의 브라우저로 옮긴다(같은 브라우저 다른 탭에서 B로 로그인한 것과 같은 상태)
  const other = await browser.newContext({ baseURL });
  try {
    const password = parseEnv(readFileSync(resolve(__dirname, '../../.env'), 'utf8')).TEST_PASSWORD;
    if (!password) throw new Error('.env에 TEST_PASSWORD가 필요합니다.');
    const p2 = await other.newPage();
    await p2.goto('/login');
    await p2.getByLabel('ID', { exact: true }).fill(B.id);
    await p2.getByLabel('비밀번호', { exact: true }).fill(password);
    await Promise.all([
      p2.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/login' && r.status() === 200),
      p2.getByRole('button', { name: '로그인', exact: true }).click(),
    ]);
    await page.context().addCookies(await other.cookies());
  } finally {
    await other.close();
  }

  // 탭 A(아직 A로 알고 있음)에서 쓰기 — 헤더는 A, 쿠키는 B
  await page.getByLabel('지금 비밀번호', { exact: true }).fill('Wrong!pw000');
  await page.getByLabel('새 비밀번호', { exact: true }).fill('Fresh!pw2y9');
  await page.getByLabel('새 비밀번호 확인', { exact: true }).fill('Fresh!pw2y9');
  const [res] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v1/auth/password' && r.request().method() === 'POST'),
    page.getByRole('button', { name: '비밀번호 변경', exact: true }).click(),
  ]);
  expect(res.status()).toBe(409);
  expect(((await res.json()) as { code: string }).code).toBe('SESSION_ACTOR_MISMATCH');
  expect(res.request().headers()['x-neodb-actor']).toBe(A.id);

  // 계정 바뀜 처리 — 첫 화면 + 바뀐 계정 안내(‘다른 탭’ 표현 없음)
  await expect(page).toHaveURL('/');
  const notice = page.getByRole('alert').filter({ hasText: '로그인한 계정이 바뀌었습니다' });
  await expect(notice).toContainText(`${B.name} · ${B.id}`);
  await expect(notice).not.toContainText('다른 탭');
});
