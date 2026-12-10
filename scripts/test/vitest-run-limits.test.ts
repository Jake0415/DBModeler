// T-P2-G6F32(D-091) — 단위 vitest 실행 조건 한 곳: vitest.config.ts 의 동시 실행 수 · 시험 시간 제한, trace:test meta.json vitestLimits
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { DEFAULT_MAX_WORKERS, TEST_TIMEOUT_MS, vitestRunLimits } from '../vitest-run-limits.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { metaVitestLimits, unitVitestArgs } from '../trace-test.mjs';

type Cfg = { test: { testTimeout?: number; maxWorkers?: number | string } };
const loadConfig = async (forks: string | undefined): Promise<Cfg> => {
  vi.resetModules();
  vi.stubEnv('VITEST_MAX_FORKS', forks as string);
  return ((await import('../../vitest.config.ts')) as { default: Cfg }).default;
};

describe('[T-P2-G6F32][D-091] vitest.config.ts 실행 조건', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('환경 변수 없음 — 동시 3 · 시간 제한 20초', async () => {
    const cfg = await loadConfig(undefined);
    expect(cfg.test.testTimeout).toBe(20_000);
    expect(cfg.test.maxWorkers).toBe(3);
    expect([DEFAULT_MAX_WORKERS, TEST_TIMEOUT_MS]).toEqual([3, 20_000]);
  });

  it('VITEST_MAX_FORKS=2 — 동시 2 · 시간 제한 그대로 20초', async () => {
    const cfg = await loadConfig('2');
    expect(cfg.test.maxWorkers).toBe(2);
    expect(cfg.test.testTimeout).toBe(20_000);
  });

  it('잘못된 VITEST_MAX_FORKS(빈 값 · 0 · 음수 · 글자 · 소수)는 기본 3', () => {
    for (const v of ['', ' ', '0', '-1', 'abc', '2.5', '3x']) expect(vitestRunLimits({ VITEST_MAX_FORKS: v }).maxWorkers, v).toBe(3);
    expect(vitestRunLimits({ VITEST_MAX_FORKS: ' 5 ' }).maxWorkers).toBe(5);
    expect(vitestRunLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000 });
  });
});

describe('[T-P2-G6F32][D-091] trace:test — 설정을 인자로 덮어쓰지 않고 meta.json 에 실행 조건을 적는다', () => {
  it('단위 vitest 인자에 동시 수 · 시간 제한 · pool 인자가 없다', () => {
    const args = unitVitestArgs('run-dir') as string[];
    expect(args.slice(0, 2)).toEqual(['vitest', 'run']);
    expect(args.filter((a) => /^--(maxWorkers|minWorkers|testTimeout|pool|poolOptions|fileParallelism|no-file-parallelism)/.test(a))).toEqual([]);
  });

  it('meta.json vitestLimits — 환경 변수에 따라 설정 파일과 같은 값', () => {
    expect(metaVitestLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000 });
    expect(metaVitestLimits({ VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 2, testTimeout: 20_000 });
  });
});
