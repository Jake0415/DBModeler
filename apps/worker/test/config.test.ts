import { describe, expect, it } from 'vitest';
import { runtimeBossOptions } from '../src/boss.js';
import { ConfigError, WORKER_CONN_BUDGET_DEFAULT, WORKER_DEFAULTS, WORKER_POOLS, loadInstallConfig, loadWorkerConfig, workerDbConnections } from '../src/config.js';
import { OPS_CHECK_POOL } from '../src/ops/ops-jobs.js';

const APP = 'postgres://neodb_app:pw@localhost:55432/neodb';
const OWNER = 'postgres://neodb_owner:pw@localhost:55432/neodb';

describe('worker 설정', () => {
  it('[T-P2-200] DATABASE_URL이 없으면 이유를 보이며 시작 실패', () => {
    expect(() => loadWorkerConfig({})).toThrow(ConfigError);
    expect(() => loadWorkerConfig({})).toThrow(/DATABASE_URL이 없습니다/);
  });

  it('[T-P2-200] DATABASE_URL이 postgres 주소가 아니면 실패', () => {
    expect(() => loadWorkerConfig({ DATABASE_URL: 'mysql://x@y/z' })).toThrow(/DATABASE_URL.*postgres/);
    expect(() => loadWorkerConfig({ DATABASE_URL: 'not a url' })).toThrow(/DATABASE_URL.*postgres/);
  });

  it.each([
    ['WORKER_CONCURRENCY', '0', /WORKER_CONCURRENCY.*1 ~ 16/],
    ['WORKER_CONCURRENCY', 'abc', /WORKER_CONCURRENCY/],
    ['WORKER_CONCURRENCY', '2.5', /WORKER_CONCURRENCY/],
    ['WORKER_HEALTH_PORT', '70000', /WORKER_HEALTH_PORT.*0 ~ 65535/],
    ['WORKER_HEALTH_PORT', '-1', /WORKER_HEALTH_PORT/],
    ['WORKER_SHUTDOWN_TIMEOUT_SEC', '0', /WORKER_SHUTDOWN_TIMEOUT_SEC.*1 ~ 300/],
    ['WORKER_SHUTDOWN_TIMEOUT_SEC', '1e3', /WORKER_SHUTDOWN_TIMEOUT_SEC/],
  ])('[T-P2-200] %s=%s 이면 이유를 보이며 시작 실패', (key, value, msg) => {
    expect(() => loadWorkerConfig({ DATABASE_URL: APP, [key]: value })).toThrow(msg);
  });

  it('[T-P2-200] 틀린 값이 여럿이면 모두 한 번에 보인다', () => {
    try {
      loadWorkerConfig({ WORKER_CONCURRENCY: 'x' });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).toMatch(/DATABASE_URL[\s\S]*WORKER_CONCURRENCY/);
    }
  });

  it('[T-P2-200] 값이 없으면 기본값, 있으면 그 값', () => {
    expect(loadWorkerConfig({ DATABASE_URL: APP })).toEqual({ databaseUrl: APP, ...WORKER_DEFAULTS });
    expect(WORKER_DEFAULTS).toEqual({ concurrency: 2, healthPort: 4330, shutdownTimeoutSec: 30 });
    expect(loadWorkerConfig({ DATABASE_URL: APP, WORKER_CONCURRENCY: '4', WORKER_HEALTH_PORT: '0', WORKER_SHUTDOWN_TIMEOUT_SEC: ' 5 ' }))
      .toEqual({ databaseUrl: APP, concurrency: 4, healthPort: 0, shutdownTimeoutSec: 5 });
  });
});

describe('[F-1019] DB 연결 예산', () => {
  it('[F-1019] 연결 최대 수 = pg-boss 풀 + 깨우기(LISTEN) + 고정 풀 + 동시성 비례 풀 — 기본 동시성 2는 37개', () => {
    expect(workerDbConnections(1)).toBe(WORKER_POOLS.boss + WORKER_POOLS.listen + WORKER_POOLS.fixed + WORKER_POOLS.perConcurrency);
    // T-P6-201 — 운영 쓰기 역할 풀 2개(ops)가 더해졌다(37 → 39), 수정 1(TP6201-06) — 점검 전용 앱 계정 풀 2개(opsCheck) + 운영 쓰기 2 → 1(39 → 40).
    // 기본 예산 50에서 동시성 4(50개)는 그대로 시작한다(아래 시험)
    expect(workerDbConnections(2)).toBe(40);
    expect(WORKER_POOLS.ops).toBe(1);
    expect(WORKER_CONN_BUDGET_DEFAULT).toBe(50);
    // 고정 풀 합 = 각 풀 크기 합 · pg-boss 런타임 풀은 예산의 값 그대로
    expect(WORKER_POOLS.fixed).toBe(WORKER_POOLS.jobs + WORKER_POOLS.intake + WORKER_POOLS.judge + WORKER_POOLS.notify + WORKER_POOLS.mail + WORKER_POOLS.ops + WORKER_POOLS.opsCheck);
    expect(WORKER_POOLS.opsCheck).toBe(OPS_CHECK_POOL);
    expect(runtimeBossOptions(APP).max).toBe(WORKER_POOLS.boss);
  });

  it('[F-1019] 기본 예산(50)에서 동시성 4까지는 시작, 5 이상은 이유(연결 수 · 예산 · 허용 최대)를 보이며 시작 실패', () => {
    expect(loadWorkerConfig({ DATABASE_URL: APP, WORKER_CONCURRENCY: '4' }).concurrency).toBe(4);
    // 수정 1(TP6201-06) — 고정 풀 14 → 15(점검 전용 2 · 운영 쓰기 2 → 1)
    expect(() => loadWorkerConfig({ DATABASE_URL: APP, WORKER_CONCURRENCY: '5' })).toThrow(/WORKER_CONCURRENCY=5 — DB 연결 최대 55개가 worker 예산 50개를 넘습니다.*최대 4/);
    expect(() => loadWorkerConfig({ DATABASE_URL: APP, WORKER_CONCURRENCY: '16' })).toThrow(/DB 연결 최대 110개/);
  });

  it('[F-1019] 예산을 올리면(WORKER_DB_CONN_BUDGET — max_connections를 늘린 서버) 그만큼 동시성을 올릴 수 있다 · 예산 값 범위 검사', () => {
    expect(loadWorkerConfig({ DATABASE_URL: APP, WORKER_CONCURRENCY: '16', WORKER_DB_CONN_BUDGET: '110' }).concurrency).toBe(16);
    expect(() => loadWorkerConfig({ DATABASE_URL: APP, WORKER_DB_CONN_BUDGET: '10' })).toThrow(/WORKER_DB_CONN_BUDGET=10 — 35 ~ 1000/);
    expect(() => loadWorkerConfig({ DATABASE_URL: APP, WORKER_DB_CONN_BUDGET: 'x' })).toThrow(/WORKER_DB_CONN_BUDGET/);
  });
});

describe('설치 설정', () => {
  it('[T-P2-200] DATABASE_OWNER_URL이 없으면 실패(DATABASE_URL로 넘어가지 않음)', () => {
    expect(() => loadInstallConfig({ DATABASE_URL: APP })).toThrow(/DATABASE_OWNER_URL이 없습니다/);
  });

  it('[T-P2-200] 권한을 줄 앱 계정은 DATABASE_URL의 사용자에서 읽는다', () => {
    expect(loadInstallConfig({ DATABASE_URL: APP, DATABASE_OWNER_URL: OWNER })).toEqual({ ownerUrl: OWNER, appRole: 'neodb_app' });
  });

  it('[T-P2-200] 앱 계정과 소유 계정이 같으면 실패', () => {
    expect(() => loadInstallConfig({ DATABASE_URL: OWNER, DATABASE_OWNER_URL: OWNER })).toThrow(/같은 계정/);
  });

  it('[T-P2-200] 앱 계정 이름이 안전한 식별자가 아니면 실패', () => {
    expect(() => loadInstallConfig({ DATABASE_URL: 'postgres://Bad%22Role:pw@h/d', DATABASE_OWNER_URL: OWNER })).toThrow(/계정 이름/);
  });
});

describe('설치 설정 — 특수 역할(TP2200-01)', () => {
  it.each(['public', 'PUBLIC'])('[T-P2-200] DATABASE_URL 사용자가 %s이면 실패', (u) => {
    expect(() => loadInstallConfig({ DATABASE_URL: `postgres://${u}:pw@h/d`, DATABASE_OWNER_URL: OWNER })).toThrow(/PUBLIC/);
  });
});
