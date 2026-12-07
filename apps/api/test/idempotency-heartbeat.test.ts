import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiHeader } from '@nestjs/swagger';
import { lastValueFrom, of, throwError } from 'rxjs';
import { decideClaim } from '@neodb/db';

// T-P2-011 수정 2(TP2011-R1-01) — 처리 중 설정값 하한 · 하트비트는 끝남 기록 · 해제가 끝난 뒤 멈춘다.
// DB 함수를 가짜로 바꿔 끝남 기록 · 해제를 늦추고(가짜 시계), 그동안 하트비트가 claimed_at을 갱신하는지 · 다시 차지 판정이 in_progress인지 본다.
const db = vi.hoisted(() => ({ touches: [] as number[], completeDelay: 0, releaseDelay: 0, claimArgs: [] as Array<{ staleMs: number }> }));
vi.mock('@neodb/db', async (orig) => {
  const real = await orig<typeof import('@neodb/db')>();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  return {
    ...real,
    claimIdempotency: vi.fn(async (_db: unknown, c: { staleMs: number }) => { db.claimArgs.push(c); return { kind: 'new', token: 'tok-1' }; }),
    completeIdempotency: vi.fn(async () => { await wait(db.completeDelay); return true; }),
    releaseIdempotency: vi.fn(async () => { await wait(db.releaseDelay); return true; }),
    touchIdempotency: vi.fn(async () => { db.touches.push(Date.now()); return true; }),
  };
});

const { IdempotencyInterceptor, MIN_STALE_MS, heartbeatMs, idempotencyConfig } = await import('../src/common/idempotency.interceptor.js');

class AreasController { create() { return null; } }
ApiHeader({ name: 'Idempotency-Key', required: true })(AreasController.prototype, 'create', Object.getOwnPropertyDescriptor(AreasController.prototype, 'create')!);

function ctxOf(): ExecutionContext {
  const req = { headers: { 'idempotency-key': 'k-1' }, session: { actor: { id: 'u-1' } }, url: '/systems/ERP/areas', method: 'POST', body: { name: 'a' } };
  const reply = { statusCode: 201, header: vi.fn(), status: vi.fn(), getHeader: vi.fn(() => undefined) };
  return {
    getType: () => 'http', getHandler: () => AreasController.prototype.create, getClass: () => AreasController,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => reply }),
  } as unknown as ExecutionContext;
}

const make = (staleMs: number) => {
  const i = new IdempotencyInterceptor(new Reflector(), {} as never, {} as never);
  i.cfg.staleMs = staleMs;
  return i;
};
const START = Date.UTC(2026, 11, 7, 0, 0, 0);
/** 지금 다른 요청이 같은 키를 차지하려 하면 — 마지막 하트비트(없으면 차지 시각)가 claimed_at */
const retryVerdict = (staleMs: number) => decideClaim(
  { fingerprint: 'f', state: 'processing', claimedAt: new Date(db.touches.at(-1) ?? START), expiresAt: new Date(START + 86_400_000) },
  { fingerprint: 'f', now: new Date(Date.now()), staleMs },
);

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  db.touches.length = 0; db.claimArgs.length = 0; db.completeDelay = 0; db.releaseDelay = 0;
});
afterEach(() => { vi.useRealTimers(); });

describe('[TP2011-R1-01] 처리 중 설정값 하한', () => {
  it('하한보다 작은 IDEMPOTENCY_STALE_SEC는 하한으로 올린다(0.01초 → MIN_STALE_MS)', () => {
    expect(MIN_STALE_MS).toBeGreaterThanOrEqual(3 * 50);
    expect(idempotencyConfig({ IDEMPOTENCY_STALE_SEC: '0.01' }).staleMs).toBe(MIN_STALE_MS);
    expect(idempotencyConfig({ IDEMPOTENCY_STALE_SEC: '5' }).staleMs).toBe(5_000);
  });
  it('하트비트 주기는 하한을 적용한 설정값의 1/3 — 설정값 안에 세 번', () => {
    expect(heartbeatMs(10)).toBe(Math.floor(MIN_STALE_MS / 3));
    expect(3 * heartbeatMs(10)).toBeLessThanOrEqual(MIN_STALE_MS);
  });
  it('인스턴스 설정값이 하한보다 작아도 차지 · 하트비트는 하한으로 돈다', async () => {
    const run = lastValueFrom(make(10).intercept(ctxOf(), { handle: () => of({ id: 1 }) } as CallHandler));
    await vi.advanceTimersByTimeAsync(0);
    await run;
    expect(db.claimArgs[0]?.staleMs).toBe(MIN_STALE_MS);
  });
});

describe('[TP2011-R1-01] 하트비트는 끝남 기록 · 해제가 끝난 뒤 멈춘다', () => {
  it('끝남 기록이 처리 중 설정값보다 오래 걸려도 그동안 다시 차지되지 않는다', async () => {
    const stale = 600;
    db.completeDelay = 2_000;
    let done = false;
    const run = lastValueFrom(make(stale).intercept(ctxOf(), { handle: () => of({ id: 1 }) } as CallHandler)).then((b) => { done = true; return b; });
    await vi.advanceTimersByTimeAsync(1_900); // 끝남 기록 중(설정값의 3배 넘게)
    expect(done).toBe(false);
    expect(retryVerdict(stale)).toBe('in_progress');
    await vi.advanceTimersByTimeAsync(200);
    expect(await run).toEqual({ id: 1 });
    const n = db.touches.length;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(db.touches.length).toBe(n); // 끝난 뒤에는 멈춘다
  });
  it('업무 실패 뒤 해제가 늦어도 그동안 다시 차지되지 않는다', async () => {
    const stale = 600;
    db.releaseDelay = 2_000;
    const run = lastValueFrom(make(stale).intercept(ctxOf(), { handle: () => throwError(() => new Error('boom')) } as CallHandler));
    const settled = run.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(retryVerdict(stale)).toBe('in_progress');
    await vi.advanceTimersByTimeAsync(200);
    expect(await settled).toBeInstanceOf(Error);
    const n = db.touches.length;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(db.touches.length).toBe(n);
  });
});
