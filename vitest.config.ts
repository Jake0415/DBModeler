import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));
// 통합 시험(apps/*/test/integration)은 Docker가 필요해 따로 돈다 — npm run test:integration (vitest.integration.config.ts)
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/model-doc': src('model-doc') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'], exclude: ['**/node_modules/**', 'apps/*/test/integration/**'], environment: 'node' },
});
