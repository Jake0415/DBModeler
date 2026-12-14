import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { SLOW_TESTS, includeSlowTests, vitestRunLimits } from './scripts/vitest-run-limits.mjs';
// 동시 상한 우선순위: VITEST_MAX_WORKERS(vitest 가 덮어씀) > VITEST_MAX_FORKS > 3 — meta.json vitestLimits 와 같은 함수(F-794)
const { maxWorkers, testTimeout } = vitestRunLimits();
const runLimits = { maxWorkers, testTimeout };
// 느린 시험(설치 묶음 약 30분, F-263)은 기본 설정에 **들어간다**(TP3020-01 — 관문 trace:test 에서 조용히 빠지지 않게).
// 빼는 것은 명시적으로만: VITEST_EXCLUDE_SLOW=1 · npm test(--exclude) · G4 명령(npx vitest run --exclude …) · G1(바뀐 경로만 지정).
// 느린 시험만 따로: npm run test:slow(vitest.slow.config.ts) — infra/release · 설치 스크립트를 바꾼 작업.
// 포함 여부는 trace:test meta.json vitestLimits.includeSlow 에 같은 함수로 기록된다.
const includeSlow = includeSlowTests();
// 설정 파일 폴더(= 체크아웃 루트) — jsdom 환경 시험이 이 파일을 불러오면 전역 URL이 jsdom 것이고 import.meta.url이 file:이 아닐 수 있어
// new URL(…, import.meta.url)이 'The URL must be of scheme file'로 깨졌다(G4 7회째, allure-vitest-dom-safe). file:일 때만 경로로 바꾸고, 아니면 실행 위치(루트).
const configDir = import.meta.url.startsWith('file:') ? dirname(fileURLToPath(import.meta.url)) : process.cwd();
const src = (p: string) => resolve(configDir, 'packages', p, 'src', 'index.ts');
// 변환 모듈 캐시(fsModuleCache)는 체크아웃마다 따로(T-P4-G4F8) — 기본 위치 node_modules/.vitest-cache 는 worktree들이 junction으로
// 같이 쓰는 main의 node_modules 안이라, 다른 worktree에서 변환된 모듈(import가 그 worktree 절대 경로)을 main이 그대로 써
// @neodb/api-client를 다른 worktree의 낡은 dist에서 불러왔다(main G4 6회째 mypage 시험 34건 실패). .gitignore에 .vitest-cache/.
export const fsModuleCachePath = resolve(configDir, '.vitest-cache');
// 통합 시험(apps/*/test/integration)은 Docker가 필요해 따로 돈다 — npm run test:integration (vitest.integration.config.ts)
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/model-doc': src('model-doc') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'], exclude: ['**/node_modules/**', 'apps/*/test/integration/**', ...(includeSlow ? [] : SLOW_TESTS)], environment: 'node',
    // 실행 조건 한 곳(T-P2-G6F32, D-091) — 동시 실행 수(VITEST_MAX_FORKS, 없으면 3) · 시험 시간 제한 20초. trace:test · G4 · G1 이 같은 값으로 돈다
    ...runLimits, fsModuleCachePath },
});
