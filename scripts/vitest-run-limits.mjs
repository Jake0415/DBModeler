// 단위 vitest 실행 조건(동시 실행 수 · 시험 시간 제한)을 한 곳에 둔다(T-P2-G6F32, D-091).
// vitest.config.ts 가 이 값을 쓰고, trace:test 는 같은 값을 run 폴더 meta.json(vitestLimits)에 적는다.
// G4(병합) · G6(관문) · 작업 제출(G1)이 같은 조건으로 돈다 — 인자(--maxWorkers · --testTimeout)로 덮어쓰지 않는다.
export const DEFAULT_MAX_WORKERS = 3;
export const TEST_TIMEOUT_MS = 20_000;

// 느린 시험(설치 묶음 약 30분, F-263, T-P3-020).
// TP3020-01: 기본 설정은 느린 시험을 **넣는다** — 관문(trace:test · G6 · G7)에서 조용히 빠지지 않게.
// 빼는 것은 명시적으로만: VITEST_EXCLUDE_SLOW=1 · npm test(--exclude) · G4 명령(--exclude) · G1(바뀐 경로만 지정).
export const SLOW_TESTS = ['scripts/test/release-bundle.test.ts'];

/** 느린 시험 포함 여부 — VITEST_EXCLUDE_SLOW 가 정확히 '1' 일 때만 뺀다(그 밖의 값은 포함). */
export const includeSlowTests = (env = process.env) => env.VITEST_EXCLUDE_SLOW !== '1';

/**
 * 실제 동시 상한과 같은 우선순위(F-794, T-P3-020):
 * 1. VITEST_MAX_WORKERS — vitest 가 설정 파일 값을 덮어쓴다(vitest resolveConfig: 값이 비어 있지 않으면 Number.parseInt 로 maxWorkers 를 바꿈).
 *    vitest 와 같은 규칙으로 parseInt 한다. 1 이상 정수가 아니면(NaN · 0 · 음수) vitest 는 그 값(0 · NaN)으로 설정을 덮어
 *    meta.json 기록과 실제 실행이 갈리므로 시작 전에 거부한다(F-852, TP3020-03) — 설정 파일을 불러오는 순간 멈춘다.
 *    빈 값은 vitest 도 무시하므로 아래 단계로 넘긴다.
 * 2. VITEST_MAX_FORKS(양의 정수) — 이 저장소 규칙.
 * 3. 없거나 잘못된 값이면 3.
 * source 는 meta.json 에서 어느 값이 쓰였는지 보이게 한다.
 * includeSlow 는 느린 시험(SLOW_TESTS)이 이 실행에 들어갔는지 — meta.json vitestLimits.includeSlow 로 관문 판정에서 보인다(TP3020-01).
 */
export function vitestRunLimits(env = process.env) {
  const includeSlow = includeSlowTests(env);
  const workersRaw = env.VITEST_MAX_WORKERS;
  if (workersRaw) {
    const w = Number.parseInt(workersRaw);
    if (Number.isInteger(w) && w >= 1) return { maxWorkers: w, testTimeout: TEST_TIMEOUT_MS, source: 'VITEST_MAX_WORKERS', includeSlow };
    throw new Error(`VITEST_MAX_WORKERS=${JSON.stringify(workersRaw)} — 1 이상 정수여야 합니다(vitest 가 parseInt 값 ${w} 로 동시 실행 수를 덮어씀). 값을 고치거나 비우세요(VITEST_MAX_FORKS 를 쓰려면 비움).`);
  }
  const raw = String(env.VITEST_MAX_FORKS ?? '').trim();
  if (/^[1-9]\d*$/.test(raw)) return { maxWorkers: Number(raw), testTimeout: TEST_TIMEOUT_MS, source: 'VITEST_MAX_FORKS', includeSlow };
  return { maxWorkers: DEFAULT_MAX_WORKERS, testTimeout: TEST_TIMEOUT_MS, source: 'default', includeSlow };
}
