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
    expect(vitestRunLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000, source: 'default', includeSlow: true });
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
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '4', VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 4, testTimeout: 20_000, source: 'VITEST_MAX_WORKERS', includeSlow: true });
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '6' })).toEqual({ maxWorkers: 6, testTimeout: 20_000, source: 'VITEST_MAX_WORKERS', includeSlow: true });
    // vitest 는 Number.parseInt 를 쓴다 — '2.5' → 2, ' 5 ' → 5, '3x' → 3
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '2.5' }).maxWorkers).toBe(2);
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: ' 5 ' }).maxWorkers).toBe(5);
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '3x', VITEST_MAX_FORKS: '2' }).maxWorkers).toBe(3);
  });

  it('VITEST_MAX_WORKERS 가 비었으면(vitest 도 무시) VITEST_MAX_FORKS → 기본 3 순서', () => {
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '', VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 2, testTimeout: 20_000, source: 'VITEST_MAX_FORKS', includeSlow: true });
    expect(vitestRunLimits({ VITEST_MAX_WORKERS: '' }).maxWorkers).toBe(3);
  });

  it('[F-852][TP3020-03] VITEST_MAX_WORKERS 가 1 미만 · 숫자가 아니면 시작 전에 거부 — vitest 는 parseInt 값(0 · NaN)으로 설정을 덮어 기록과 실제가 갈린다', async () => {
    for (const v of ['0', '-1', 'abc', ' ', '0x']) {
      expect(() => vitestRunLimits({ VITEST_MAX_WORKERS: v, VITEST_MAX_FORKS: '2' }), v).toThrow(/VITEST_MAX_WORKERS.*1 이상 정수/);
      expect(() => metaVitestLimits({ VITEST_MAX_WORKERS: v }), v).toThrow(/VITEST_MAX_WORKERS/);
    }
    // 설정 파일을 불러오는 순간(= vitest 시작 전) 멈춘다
    await expect(loadConfig('2', '0')).rejects.toThrow(/VITEST_MAX_WORKERS/);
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
    expect(metaVitestLimits({})).toEqual({ maxWorkers: 3, testTimeout: 20_000, source: 'default', includeSlow: true });
    expect(metaVitestLimits({ VITEST_MAX_FORKS: '2' })).toEqual({ maxWorkers: 2, testTimeout: 20_000, source: 'VITEST_MAX_FORKS', includeSlow: true });
  });
});

describe('[F-263][T-P3-020] 느린 시험(설치 묶음) 분리 — 기본 실행에서 빼고 test:slow 로', () => {
  type FullCfg = { test: { include: string[]; exclude: string[]; maxWorkers?: number; testTimeout?: number } };
  const load = async (file: string, excludeSlow?: string): Promise<FullCfg> => {
    vi.resetModules();
    vi.stubEnv('VITEST_EXCLUDE_SLOW', excludeSlow as string);
    vi.stubEnv('VITEST_INCLUDE_SLOW', undefined as unknown as string);
    return ((await import(/* @vite-ignore */ file)) as { default: FullCfg }).default;
  };
  afterEach(() => { vi.unstubAllEnvs(); });

  it('[TP3020-01] 기본 설정(관문 trace:test 경로)은 release-bundle 시험을 넣는다 — VITEST_EXCLUDE_SLOW=1 일 때만 뺀다', async () => {
    const def = await load('../../vitest.config.ts');
    expect(def.test.exclude).not.toContain('scripts/test/release-bundle.test.ts');
    const fast = await load('../../vitest.config.ts', '1');
    expect(fast.test.exclude).toContain('scripts/test/release-bundle.test.ts');
    expect(fast.test.include).toEqual(def.test.include);
    // '1' 이 아닌 값(빈 값 · 0 · true)은 빼지 않는다 — 실수로 빠지지 않게
    for (const v of ['', '0', 'true']) expect((await load('../../vitest.config.ts', v)).test.exclude, v).not.toContain('scripts/test/release-bundle.test.ts');
  });

  it('[TP3020-01] 실행 기록(meta.json vitestLimits.includeSlow)이 설정 파일의 포함 여부와 같다', async () => {
    expect(vitestRunLimits({}).includeSlow).toBe(true);
    expect(vitestRunLimits({ VITEST_EXCLUDE_SLOW: '1' }).includeSlow).toBe(false);
    expect(metaVitestLimits({ VITEST_EXCLUDE_SLOW: '1' }).includeSlow).toBe(false);
    expect(metaVitestLimits({}).includeSlow).toBe(true);
    const def = await load('../../vitest.config.ts');
    expect(def.test).not.toHaveProperty('includeSlow');
  });

  it('[TP3020-01] trace:test 단위 인자에 느린 시험을 빼는 --exclude 가 없다(기본 설정 = 포함)', () => {
    const args = unitVitestArgs('run-dir') as string[];
    expect(args.some((a) => a.includes('release-bundle') || a.startsWith('--exclude'))).toBe(false);
  });

  it('[TP3020-01] npm test(개발 · 빠른 실행)는 명시적으로 뺀다 — 관문 경로가 아님', async () => {
    const { readFileSync } = await import('node:fs');
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.test).toBe('vitest run --exclude scripts/test/release-bundle.test.ts');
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

  it('[TP3020-R1-01] 관문용이 아닌 기본 설정 vitest 스크립트는 설치 묶음 시험을 명시적으로 제외', async () => {
    const { readFileSync } = await import('node:fs');
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { scripts: Record<string, string> };
    // -c 로 다른 설정(integration · slow)을 쓰는 스크립트는 include 범위가 따로 정해져 있어 대상이 아니다
    const plain = Object.entries(pkg.scripts).filter(([, cmd]) => /(^|\s|&&\s*)vitest\s/.test(cmd) && !/\s-c\s/.test(cmd));
    expect(plain.map(([name]) => name).sort()).toEqual(['test', 'test:coverage']);
    for (const [name, cmd] of plain) {
      expect(cmd, name).toContain('--exclude scripts/test/release-bundle.test.ts');
    }
  });
});
