// Playwright Test Agents(planner · generator)가 화면을 준비할 때 먼저 돌리는 seed 시험 — npx playwright init-agents 가 만든 틀(T-P1-11a).
// 평소 실행(npm run e2e · trace:test)에서는 모으지 않는다 — playwright.config.ts 가 E2E_AGENTS=1 일 때만 넣는다(MCP 서버 설정이 이 값을 준다).
// 역할별 로그인 상태(storageState)로 시작하게 바꾸는 것은 T-P1-11.
import { test } from '@playwright/test';

test.describe('Test group', () => {
  test('seed', async ({ page }) => {
    await page.goto('/');
  });
});
