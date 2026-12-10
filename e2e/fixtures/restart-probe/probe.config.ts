// 시나리오 DB fixture 재시작 확인용 안쪽 Playwright 설정(T-P2-G6F40 · F-803) — e2e/fixtures/scenario-db-restart.spec.ts 가 자식으로 돌린다.
// - 파일 이름이 *.spec.ts 가 아니라 바깥 실행(playwright.config.ts testMatch '**/*.spec.ts')에는 잡히지 않는다.
// - 시험 시간 제한을 일부러 짧게(PROBE_TEST_TIMEOUT_MS) — 고치기 전 fixture 는 훅도 이 값을 따라 초기화(가짜 · 느림)가 끝나기 전에 시간 초과됐다.
// - 웹 서버 · globalTeardown 없음: 가짜 초기화 명령 · 가짜 지문만 쓰고 실제 worktree DB 는 건드리지 않는다(잠금만 실제 Postgres — 시험용 DB 이름 키).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: __dirname,
  testMatch: '*.probe.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: Number(process.env.PROBE_TEST_TIMEOUT_MS ?? 3_000),
  reporter: [['json']],
});
