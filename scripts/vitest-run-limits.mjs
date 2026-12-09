// 단위 vitest 실행 조건(동시 실행 수 · 시험 시간 제한)을 한 곳에 둔다(T-P2-G6F32, D-091).
// vitest.config.ts 가 이 값을 쓰고, trace:test 는 같은 값을 run 폴더 meta.json(vitestLimits)에 적는다.
// G4(병합) · G6(관문) · 작업 제출(G1)이 같은 조건으로 돈다 — 인자(--maxWorkers · --testTimeout)로 덮어쓰지 않는다.
export const DEFAULT_MAX_WORKERS = 3;
export const TEST_TIMEOUT_MS = 20_000;

/** VITEST_MAX_FORKS(양의 정수)가 있으면 그 값, 없거나 잘못된 값이면 3. */
export function vitestRunLimits(env = process.env) {
  const raw = String(env.VITEST_MAX_FORKS ?? '').trim();
  const n = /^[1-9]\d*$/.test(raw) ? Number(raw) : DEFAULT_MAX_WORKERS;
  return { maxWorkers: n, testTimeout: TEST_TIMEOUT_MS };
}
