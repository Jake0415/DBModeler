// 시나리오 DB fixture 재시작 확인용 안쪽 Playwright 설정(T-P2-G6F40 · F-803) — e2e/fixtures/scenario-db-restart.spec.ts 가 자식으로 돌린다.
// - 파일 이름이 *.spec.ts 가 아니라 바깥 실행(playwright.config.ts testMatch '**/*.spec.ts')에는 잡히지 않는다.
// - 시험 시간 제한을 일부러 짧게(PROBE_TEST_TIMEOUT_MS) — 고치기 전 fixture 는 훅도 이 값을 따라 초기화(가짜 · 느림)가 끝나기 전에 시간 초과됐다.
// - 웹 서버 · globalTeardown 없음: 가짜 초기화 명령 · 가짜 지문만 쓰고 실제 worktree DB 는 건드리지 않는다(잠금만 실제 Postgres — 시험용 DB 이름 키).
// - 수정 1(TPG6F40-02): 출력 폴더 · JSON 보고는 바깥 시험이 만든 임시 폴더(PROBE_OUT_DIR — os.tmpdir 아래)에만 쓴다. Playwright 는 시작 때 outputDir 을 비우므로
//   기본값(저장소 test-results)을 쓰면 바깥 관문의 실패 첨부 · collab RPC 비밀 파일을 지운다 — 값이 없으면 시작하지 않는다.
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const outDir = process.env.PROBE_OUT_DIR;
if (!outDir) throw new Error('PROBE_OUT_DIR 가 필요하다(scenario-db-restart.spec.ts 가 임시 폴더를 넘긴다) — 저장소 test-results 를 비우지 않게');

export default defineConfig({
  testDir: __dirname,
  testMatch: '*.probe.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: Number(process.env.PROBE_TEST_TIMEOUT_MS ?? 3_000),
  outputDir: join(outDir, 'test-results'),
  reporter: [['json', { outputFile: join(outDir, 'report.json') }]],
});
