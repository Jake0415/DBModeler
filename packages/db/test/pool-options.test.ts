import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb, dbPoolOptions } from '../src/index.js';

/**
 * F-493(403 수정 4 보고) — 반만 열린 네트워크에서 DB 작업이 끝나지 않는 문제: 풀 클라이언트에 query_timeout · keepAlive.
 * api · worker · collab가 모두 createDb를 쓰므로 기본값은 보수적으로(질의 5분 · keepAlive 켬 · 첫 탐지 10초 — 30초는 공통표준 적재를 끊었다). 0 = 끔.
 */
describe('createDb 풀 설정(F-493)', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('[F-493] 기본값 — query_timeout 5분 · keepAlive 켬 · keepAliveInitialDelayMillis 10초', () => {
    expect(dbPoolOptions({})).toEqual({ query_timeout: 300_000, keepAlive: true, keepAliveInitialDelayMillis: 10_000 });
  });

  it('[F-493] 환경 변수로 바꾼다 — DB_QUERY_TIMEOUT_MS · DB_KEEPALIVE · DB_KEEPALIVE_DELAY_MS, 0이면 시간 제한 끔', () => {
    expect(dbPoolOptions({ DB_QUERY_TIMEOUT_MS: '120000', DB_KEEPALIVE: 'off', DB_KEEPALIVE_DELAY_MS: '5000' })).toEqual({ query_timeout: 120_000, keepAlive: false, keepAliveInitialDelayMillis: 5000 });
    expect(dbPoolOptions({ DB_QUERY_TIMEOUT_MS: '0' })).toEqual({ keepAlive: true, keepAliveInitialDelayMillis: 10_000 });
    expect(dbPoolOptions({ DB_QUERY_TIMEOUT_MS: ' ', DB_KEEPALIVE: '' })).toEqual({ query_timeout: 300_000, keepAlive: true, keepAliveInitialDelayMillis: 10_000 });
  });

  it('[F-493] 틀린 값은 풀을 만들기 전에 한국어 이유로 멈춘다(조용히 기본값으로 넘어가지 않음)', () => {
    expect(() => dbPoolOptions({ DB_QUERY_TIMEOUT_MS: 'abc' })).toThrow(/DB_QUERY_TIMEOUT_MS/);
    expect(() => dbPoolOptions({ DB_QUERY_TIMEOUT_MS: '-1' })).toThrow(/DB_QUERY_TIMEOUT_MS/);
    expect(() => dbPoolOptions({ DB_KEEPALIVE: 'maybe' })).toThrow(/DB_KEEPALIVE/);
    expect(() => dbPoolOptions({ DB_KEEPALIVE_DELAY_MS: '1.5' })).toThrow(/DB_KEEPALIVE_DELAY_MS/);
  });

  it('[F-493] createDb가 만든 풀에 설정이 실린다(연결은 첫 질의 때)', async () => {
    vi.stubEnv('DB_QUERY_TIMEOUT_MS', '45000');
    const { pool } = createDb('postgres://neodb_app:pw@localhost:55432/neodb_x', 1);
    const o = (pool as unknown as { options: Record<string, unknown> }).options;
    expect(o.query_timeout).toBe(45_000);
    expect(o.keepAlive).toBe(true);
    expect(o.keepAliveInitialDelayMillis).toBe(10_000);
    expect(o.max).toBe(1);
    await pool.end();
  });

  it('[F-493] createDb 셋째 인자 queryTimeoutMs — 관리 스크립트는 0(끔) · 값을 주면 그 값(환경 변수보다 우선) · keepAlive는 그대로', async () => {
    const url = 'postgres://neodb_owner:pw@localhost:55432/neodb_x';
    const off = createDb(url, 1, { queryTimeoutMs: 0 }).pool;
    const o1 = (off as unknown as { options: Record<string, unknown> }).options;
    expect(o1.query_timeout).toBeUndefined();
    expect(o1.keepAlive).toBe(true);
    const on = createDb(url, 1, { queryTimeoutMs: 7000 }).pool;
    expect((on as unknown as { options: Record<string, unknown> }).options.query_timeout).toBe(7000);
    await Promise.all([off.end(), on.end()]);
  });

  it('[F-493] migrate · seed 스크립트는 질의 제한을 끈 풀을 쓴다', async () => {
    const { readFileSync } = await import('node:fs');
    for (const f of ['migrate', 'seed']) expect(readFileSync(new URL(`../src/scripts/${f}.ts`, import.meta.url), 'utf8')).toContain('createDb(url, 1, { queryTimeoutMs: 0 })');
  });
});
