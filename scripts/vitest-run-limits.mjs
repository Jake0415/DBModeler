// 단위 vitest 실행 조건(동시 실행 수 · 시험 시간 제한)을 한 곳에 둔다(T-P2-G6F32, D-091).
// vitest.config.ts 가 이 값을 쓰고, trace:test 는 같은 값을 run 폴더 meta.json(vitestLimits)에 적는다.
// G4(병합) · G6(관문) · 작업 제출(G1)이 같은 조건으로 돈다 — 인자(--maxWorkers · --testTimeout)로 덮어쓰지 않는다.
export const DEFAULT_MAX_WORKERS = 3;
export const TEST_TIMEOUT_MS = 20_000;

// 느린 시험(설치 묶음 약 30분, F-263, T-P3-020) — 기본 실행(npm test · npx vitest run)에서 빼고 npm run test:slow 로 따로 돈다.
export const SLOW_TESTS = ['scripts/test/release-bundle.test.ts'];

/**
 * 실제 동시 상한과 같은 우선순위(F-794, T-P3-020):
 * 1. VITEST_MAX_WORKERS — vitest 가 설정 파일 값을 덮어쓴다(vitest resolveConfig: 값이 비어 있지 않으면 Number.parseInt 로 maxWorkers 를 바꿈).
 *    vitest 와 같은 규칙으로 parseInt 하되, 1 이상 정수가 아니면(NaN · 0 · 음수) vitest 동작이 정해지지 않으므로 아래 단계로 넘긴다.
 * 2. VITEST_MAX_FORKS(양의 정수) — 이 저장소 규칙.
 * 3. 없거나 잘못된 값이면 3.
 * source 는 meta.json 에서 어느 값이 쓰였는지 보이게 한다.
 */
export function vitestRunLimits(env = process.env) {
  const workersRaw = env.VITEST_MAX_WORKERS;
  if (workersRaw) {
    const w = Number.parseInt(workersRaw);
    if (Number.isInteger(w) && w >= 1) return { maxWorkers: w, testTimeout: TEST_TIMEOUT_MS, source: 'VITEST_MAX_WORKERS' };
  }
  const raw = String(env.VITEST_MAX_FORKS ?? '').trim();
  if (/^[1-9]\d*$/.test(raw)) return { maxWorkers: Number(raw), testTimeout: TEST_TIMEOUT_MS, source: 'VITEST_MAX_FORKS' };
  return { maxWorkers: DEFAULT_MAX_WORKERS, testTimeout: TEST_TIMEOUT_MS, source: 'default' };
}
