import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { vitestRunLimits } from './scripts/vitest-run-limits.mjs';
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));
// 통합 시험(apps/*/test/integration)은 Docker가 필요해 따로 돈다 — npm run test:integration (vitest.integration.config.ts)
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/model-doc': src('model-doc') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'], exclude: ['**/node_modules/**', 'apps/*/test/integration/**'], environment: 'node',
    // 실행 조건 한 곳(T-P2-G6F32, D-091) — 동시 실행 수(VITEST_MAX_FORKS, 없으면 3) · 시험 시간 제한 20초. trace:test · G4 · G1 이 같은 값으로 돈다
    ...vitestRunLimits() },
});
