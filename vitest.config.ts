import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';
import { SLOW_TESTS, includeSlowTests, vitestRunLimits } from './scripts/vitest-run-limits.mjs';
import { configCheckoutRoot } from './scripts/vitest-config-root.mjs';
// 동시 상한 우선순위: VITEST_MAX_WORKERS(vitest 가 덮어씀) > VITEST_MAX_FORKS > 3 — meta.json vitestLimits 와 같은 함수(F-794)
const { maxWorkers, testTimeout } = vitestRunLimits();
const runLimits = { maxWorkers, testTimeout };
// 느린 시험(설치 묶음 약 30분, F-263)은 기본 설정에 **들어간다**(TP3020-01 — 관문 trace:test 에서 조용히 빠지지 않게).
// 빼는 것은 명시적으로만: VITEST_EXCLUDE_SLOW=1 · npm test(--exclude) · G4 명령(npx vitest run --exclude …) · G1(바뀐 경로만 지정).
// 느린 시험만 따로: npm run test:slow(vitest.slow.config.ts) — infra/release · 설치 스크립트를 바꾼 작업.
// 포함 여부는 trace:test meta.json vitestLimits.includeSlow 에 같은 함수로 기록된다.
const includeSlow = includeSlowTests();
// 설정 파일 폴더(= 체크아웃 루트) — jsdom 환경 시험이 이 파일을 불러오면 import.meta.url이 file:이 아닐 수 있다(G4 7회째, allure-vitest-dom-safe).
// 그때도 실행 위치(cwd)가 아니라 이 설정 파일이 속한 체크아웃 루트를 쓴다(F-1481 — scripts/vitest-config-root.mjs).
// import.meta 를 통째로 넘기지 않는다 — Vite bundle 설정 로더(CommonJS)는 직접 읽는 import.meta.url · dirname 만 바꿔 넣는다(TP6601-01).
const configDir = configCheckoutRoot({ url: import.meta.url, dirname: import.meta.dirname }, 'vitest.config.ts');
const src = (p: string) => resolve(configDir, 'packages', p, 'src', 'index.ts');
// 변환 모듈 캐시(fsModuleCache)는 체크아웃마다 따로(T-P4-G4F8). .gitignore에 .vitest-cache/.
// 왜(F-1477 — 원인 설명 고침): 기본 위치 node_modules/.vitest-cache 는 worktree들이 junction으로 같이 쓰는 main의 node_modules 안이다.
//   Vitest 5.1.2 캐시 키는 루트 · 모듈 ID · 원본 내용 · 설정 파일 내용을 담으므로 체크아웃끼리 같은 키를 쓰지는 않는다.
//   대신 키에 **의존성 해석 결과**(import가 풀린 절대 경로)는 없다 — 변환 결과에 박힌 @neodb/* 경로는 변환 당시의 링크를 따른다.
//   main G4 6회째(mypage 시험 34건 실패)는 main의 render.tsx 캐시에 다른 worktree의 api-client 경로가 남아 있었다:
//   공용 node_modules 안 @neodb 링크가 잠시 다른 worktree를 가리킬 때 변환된 결과가, 링크가 돌아온 뒤에도 같은 키로 재사용된 것으로 본다
//   (당시 링크 상태 기록은 없어 추정). 체크아웃마다 캐시를 두면 worktree 실행이 main의 node_modules(공용)에 캐시를 쓰지 않고,
//   공용 링크를 건드린 worktree의 변환 결과가 main 실행에 섞이지 않는다. 링크를 바꿨다면 그 체크아웃의 .vitest-cache 를 지운다.
export const fsModuleCachePath = resolve(configDir, '.vitest-cache');
// 통합 시험(apps/*/test/integration)은 Docker가 필요해 따로 돈다 — npm run test:integration (vitest.integration.config.ts)
export default defineConfig({
  resolve: { alias: { '@neodb/domain': src('domain'), '@neodb/rules': src('rules'), '@neodb/model-doc': src('model-doc') } },
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts', 'scripts/test/**/*.test.ts'], exclude: ['**/node_modules/**', 'apps/*/test/integration/**', ...(includeSlow ? [] : SLOW_TESTS)], environment: 'node',
    // 실행 조건 한 곳(T-P2-G6F32, D-091) — 동시 실행 수(VITEST_MAX_FORKS, 없으면 3) · 시험 시간 제한 20초. trace:test · G4 · G1 이 같은 값으로 돈다
    ...runLimits, fsModuleCachePath },
});
