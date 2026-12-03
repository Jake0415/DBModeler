import { defineConfig } from 'vitest/config';

// 스파이크 전용 설정 — 루트 vitest.config.ts(packages/* · apps/* · scripts)와 겹치지 않는다.
// 시험 파일은 스키마 하나(spike_collab)와 서버 자식 프로세스를 쓰므로 파일을 차례로 돌린다.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false,
    globalSetup: ['./test/global-setup.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
