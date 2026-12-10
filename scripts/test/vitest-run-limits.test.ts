// T-P2-G6F32(D-091) — 단위 vitest 실행 조건 한 곳: vitest.config.ts 의 동시 실행 수 · 시험 시간 제한, trace:test meta.json vitestLimits
import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { DEFAULT_MAX_WORKERS, TEST_TIMEOUT_MS, vitestRunLimits } from '../vitest-run-limits.mjs';
// @ts-expect-error — 스크립트(.mjs)는 타입 선언이 없다
import { metaVitestLimits, unitVitestArgs } from '../trace-test.mjs';

type Cfg = { test: { testTimeout?: number; maxWorkers?: number | string } };
const loadConfig = async (forks: string | undefined, workers?: string): Promise<Cfg> => {
  vi.resetModules();
  vi.stubEnv('VITEST_MAX_FORKS', forks as string);
  vi.stubEnv('VITEST_MAX_WORKERS', workers as string);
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
    expect(vitestRunLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000, source: 'default' });
  });

  it('[F-794] 설정 파일에는 vitest 옵션(maxWorkers · testTimeout)만 — 기록용 source 는 넣지 않는다', async () => {
    const cfg = await loadConfig('2', '4');
    expect(cfg.test.maxWorkers).toBe(4);
    expect(cfg.test).not.toHaveProperty('source');
  });
});

describe('[F-794][T-P3-020] VITEST_MAX_WORKERS — vitest 가 설정 파일을 덮어쓰는 것과 같은 우선순위로 기록', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('VITEST_MAX_WORKERS 가 VITEST_MAX_FORKS 보다 먼저 — vitest 처럼 parseInt', () => {
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '4', VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 4, testTimeout: 20_000, source: 'VITEST_MAX_WORKERS' });
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '6' })).toEqual({ maxWorkers: 6, testTimeout: 20_000, source: 'VITEST_MAX_WORKERS' });
    // vitest 는 Number.parseInt 를 쓴다 — '2.5' → 2, ' 5 ' → 5, '3x' → 3
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '2.5' }).maxWorkers).toBe(2);
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: ' 5 ' }).maxWorkers).toBe(5);
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '3x', VITEST_MAX_FORKS: '2' }).maxWorkers).toBe(3);
  });

  it('VITEST_MAX_WORKERS 가 비었거나 1 미만 · 숫자가 아니면 VITEST_MAX_FORKS → 기본 3 순서', () => {
    for (const v of ['', '0', '-1', 'abc']) {
      expect(vitestRunLimits({ VITEST_MAX_WORKERS: v, VITEST_MAX_FORKS: '2' }), v).toEqual({ maxWorkers: 2, testTimeout: 20_000, source: 'VITEST_MAX_FORKS' });
      expect(vitestRunLimits({ VITEST_MAX_WORKERS: v }).maxWorkers, v).toBe(3);
    }
  });

  it('설정 파일 값 · meta.json 기록이 같은 값(VITEST_MAX_WORKERS=5, VITEST_MAX_FORKS=2)', async () => {
    const cfg = await loadConfig('2', '5');
    expect(cfg.test.maxWorkers).toBe(5);
    expect(metaVitestLimits({ VITEST_MAX_FORKS: '2', VITEST_MAX_WORKERS: '5' }).maxWorkers).toBe(cfg.test.maxWorkers);
  });
});

describe('[T-P2-G6F32][D-091] trace:test — 설정을 인자로 덮어쓰지 않고 meta.json 에 실행 조건을 적는다', () => {
  it('단위 vitest 인자에 동시 수 · 시간 제한 · pool 인자가 없다', () => {
    const args = unitVitestArgs('run-dir') as string[];
    expect(args.slice(0, 2)).toEqual(['vitest', 'run']);
    expect(args.filter((a) => /^--(maxWorkers|minWorkers|testTimeout|pool|poolOptions|fileParallelism|no-file-parallelism)/.test(a))).toEqual([]);
  });

  it('meta.json vitestLimits — 환경 변수에 따라 설정 파일과 같은 값', () => {
    expect(metaVitestLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000, source: 'default' });
    expect(metaVitestLimits({ VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 2, testTimeout: 20_000, source: 'VITEST_MAX_FORKS' });
  });
});

describe('[F-263][T-P3-020] 느린 시험(설치 묶음) 분리 — 기본 실행에서 빼고 test:slow 로', () => {
  type FullCfg = { test: { include: string[]; exclude: string[]; maxWorkers?: number; testTimeout?: number } };
  const load = async (file: string, includeSlow?: string): Promise<FullCfg> => {
    vi.resetModules();
    vi.stubEnv('VITEST_INCLUDE_SLOW', includeSlow as string);
    return ((await import(/* @vite-ignore */ file)) as { default: FullCfg }).default;
  };
  afterEach(() => { vi.unstubAllEnvs(); });

  it('기본 설정은 release-bundle 시험을 뺀다 — VITEST_INCLUDE_SLOW=1 이면 넣는다', async () => {
    const def = await load('../../vitest.config.ts');
    expect(def.test.exclude).toContain('scripts/test/release-bundle.test.ts');
    const all = await load('../../vitest.config.ts', '1');
    expect(all.test.exclude).not.toContain('scripts/test/release-bundle.test.ts');
    expect(all.test.include).toEqual(def.test.include);
  });

  it('vitest.slow.config.ts 는 느린 시험만 · 실행 조건은 기본 설정과 같다', async () => {
    const slow = await load('../../vitest.slow.config.ts');
    expect(slow.test.include).toEqual(['scripts/test/release-bundle.test.ts']);
    expect(slow.test.exclude).not.toContain('scripts/test/release-bundle.test.ts');
    expect([slow.test.maxWorkers, slow.test.testTimeout]).toEqual([vitestRunLimits().maxWorkers, 20_000]);
  });

  it('루트 package.json — test:slow 가 느린 설정으로 돈다', async () => {
    const { readFileSync } = await import('node:fs');
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['test:slow']).toBe('vitest run -c vitest.slow.config.ts');
  });
});
