import { describe, expect, it } from 'vitest';
import { ConfigError, WORKER_DEFAULTS, loadInstallConfig, loadWorkerConfig } from '../src/config.js';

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
