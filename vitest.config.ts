import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { SLOW_TESTS, vitestRunLimits } from './scripts/vitest-run-limits.mjs';
// 동시 상한 우선순위: VITEST_MAX_WORKERS(vitest 가 덮어씀) > VITEST_MAX_FORKS > 3 — meta.json vitestLimits 와 같은 함수(F-794)
const { maxWorkers, testTimeout } = vitestRunLimits();
const runLimits = { maxWorkers, testTimeout };
// 느린 시험(설치 묶음 약 30분, F-263)은 기본 실행(npm test · npx vitest run)에서 뺀다.
// 따로 돌리기: npm run test:slow(vitest.slow.config.ts — 느린 시험만) — G6 · G7 · infra/release · 설치 스크립트를 바꾼 작업.
// 전체 실행에 함께 넣기: VITEST_INCLUDE_SLOW=1(예: 관문의 trace:test) — 기본 실행과 같은 설정에 느린 시험만 더한다.
const includeSlow = process.env.VITEST_INCLUDE_SLOW === '1';
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));
// 통합 시험(apps/*/test/integration)은 Docker가 필요해 따로 돈다 — npm run test:integration (vitest.integration.config.ts)
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/model-doc': src('model-doc') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'], exclude: ['**/node_modules/**', 'apps/*/test/integration/**', ...(includeSlow ? [] : SLOW_TESTS)], environment: 'node',
    // 실행 조건 한 곳(T-P2-G6F32, D-091) — 동시 실행 수(VITEST_MAX_FORKS, 없으면 3) · 시험 시간 제한 20초. trace:test · G4 · G1 이 같은 값으로 돈다
    ...runLimits },
});
