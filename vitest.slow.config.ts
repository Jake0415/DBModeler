// 느린 시험만 도는 설정(F-263, T-P3-020) — npm run test:slow.
// 기본 설정(vitest.config.ts)의 별칭 · 실행 조건(동시 수 · 시간 제한)을 그대로 쓰고 대상만 SLOW_TESTS 로 바꾼다.
// 언제: G6 · G7 관문, infra/release · 설치 스크립트(scripts/release-*)를 바꾼 작업의 G1.
import { defineConfig } from 'vitest/config';
import base from './vitest.config';
import { SLOW_TESTS } from './scripts/vitest-run-limits.mjs';

export default defineConfig({
  ...base,
  test: { ...base.test, include: SLOW_TESTS, exclude: ['**/node_modules/**'] },
});
