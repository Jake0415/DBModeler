import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
import { configCheckoutRoot } from './scripts/vitest-config-root.mjs';
// 통합 시험(T4) — Testcontainers(Postgres)로 새 DB를 띄워 돌린다. `npm run test:integration`
// Docker가 없으면 컨테이너 시작이 실패해 시험이 실패로 끝난다(건너뜀 없음 — 시험 계획 §0-2).
// 설정 파일 폴더(= 체크아웃 루트) — import.meta.url이 file:이 아닌 환경(jsdom)에서도 cwd가 아니라 체크아웃 루트(F-1481, vitest.config.ts 설명 참고)
// import.meta 를 통째로 넘기지 않는다 — Vite bundle 설정 로더(CommonJS)는 직접 읽는 import.meta.url · dirname 만 바꿔 넣는다(TP6601-01).
const configDir = configCheckoutRoot({ url: import.meta.url, dirname: import.meta.dirname }, 'vitest.integration.config.ts');
const src = (p: string) => resolve(configDir, 'packages', p, 'src', 'index.ts');
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/db': src('db'), '@neodb/model-doc': src('model-doc') } },
  test: {
    include: ['apps/*/test/integration/**/*.test.ts', 'packages/*/test/integration/**/*.integration.ts'],
    environment: 'node',
    // 판정 리포터: 건너뜀 · todo · 실행 안 함 · 시험 0건이 1건이라도 있으면 종료 코드 1 + 이유(T-P1-01 수정 1 — vitest는 모두 건너뜀이어도 0)
    reporters: ['default', './scripts/integration-verdict.mjs'],
    // 컨테이너 시작(이미지 받기 포함)은 오래 걸릴 수 있다
    hookTimeout: 300_000,
    testTimeout: 60_000,
    // 파일마다 컨테이너를 따로 띄우므로 동시에 너무 많이 돌지 않게
    fileParallelism: false,
    // 변환 모듈 캐시는 체크아웃마다 따로(T-P4-G4F8 — vitest.config.ts 설명 참고)
    fsModuleCachePath: resolve(configDir, '.vitest-cache'),
  },
});
