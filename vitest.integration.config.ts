import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
// 통합 시험(T4) — Testcontainers(Postgres)로 새 DB를 띄워 돌린다. `npm run test:integration`
// Docker가 없으면 컨테이너 시작이 실패해 시험이 실패로 끝난다(건너뜀 없음 — 시험 계획 §0-2).
const src = (p: string) => fileURLToPath(new URL(`./packages/${p}/src/index.ts`, import.meta.url));
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/db': src('db') } },
  test: {
    include: ['apps/*/test/integration/**/*.test.ts'],
    environment: 'node',
    // 컨테이너 시작(이미지 받기 포함)은 오래 걸릴 수 있다
    hookTimeout: 300_000,
    testTimeout: 60_000,
    // 파일마다 컨테이너를 따로 띄우므로 동시에 너무 많이 돌지 않게
    fileParallelism: false,
  },
});
