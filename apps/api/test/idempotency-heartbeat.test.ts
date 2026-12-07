import 'reflect-metadata';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiHeader } from '@nestjs/swagger';
import { Observable, lastValueFrom, of, throwError } from 'rxjs';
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

// T-P2-011 수정 3(TP2011-R2-01) — 하트비트 수명 규칙 하나: 끝남 기록 · 해제 promise가 끝나야만 멈춘다.
// 구독 해제 · finalize · catchError · 응답 처리 예외 어느 경로든 settle 한 함수만 부르고, 그 함수는 한 번만 실행된다.
const dbm = await import('@neodb/db');
const { settleOnce } = await import('../src/common/idempotency.interceptor.js');
const completeFn = vi.mocked(dbm.completeIdempotency);
const releaseFn = vi.mocked(dbm.releaseIdempotency);

function ctxWith(reply: Record<string, unknown>): ExecutionContext {
  const base = ctxOf();
  const req = base.switchToHttp().getRequest();
  const r = { ...(base.switchToHttp().getResponse() as object), ...reply };
  return { ...base, switchToHttp: () => ({ getRequest: () => req, getResponse: () => r }) } as unknown as ExecutionContext;
}

describe('[TP2011-R2-01] 하트비트 수명 — 끝남 · 해제 promise에만 묶인다', () => {
  beforeEach(() => { completeFn.mockClear(); releaseFn.mockClear(); });

  it('[TP2011-R2-01] 끝남 기록 지연 중 구독이 해제돼도 끝남 기록이 끝날 때까지 하트비트 유지 · 재차지 안 됨 · 끝나면 타이머 0', async () => {
    const stale = 600;
    db.completeDelay = 2_000;
    const sub = make(stale).intercept(ctxOf(), { handle: () => of({ id: 1 }) } as CallHandler).subscribe();
    await vi.advanceTimersByTimeAsync(0); // 차지 → 업무 끝 → 끝남 기록 시작
    expect(completeFn).toHaveBeenCalledTimes(1);
    sub.unsubscribe(); // 클라이언트 끊김
    await vi.advanceTimersByTimeAsync(1_900);
    expect(retryVerdict(stale)).toBe('in_progress');
    await vi.advanceTimersByTimeAsync(200);
    expect(vi.getTimerCount()).toBe(0);
    expect(completeFn).toHaveBeenCalledTimes(1);
    expect(releaseFn).not.toHaveBeenCalled();
  });

  it('[TP2011-R2-01] 응답 처리(머리 조회) 예외 → 해제가 끝날 때까지 하트비트 유지 · 재차지 안 됨', async () => {
    const stale = 600;
    db.releaseDelay = 2_000;
    const boom = new Error('getHeader 실패');
    const run = lastValueFrom(make(stale).intercept(ctxWith({ getHeader: () => { throw boom; } }), { handle: () => of({ id: 1 }) } as CallHandler));
    const settled = run.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(releaseFn).toHaveBeenCalledTimes(1);
    expect(retryVerdict(stale)).toBe('in_progress');
    await vi.advanceTimersByTimeAsync(200);
    expect(await settled).toBe(boom);
    expect(vi.getTimerCount()).toBe(0);
    expect(completeFn).not.toHaveBeenCalled();
  });

  it('[TP2011-R2-01] 해제 지연 중 구독이 해제돼도 해제가 끝날 때까지 하트비트 유지 · 재차지 안 됨', async () => {
    const stale = 600;
    db.releaseDelay = 2_000;
    const sub = make(stale).intercept(ctxOf(), { handle: () => throwError(() => new Error('boom')) } as CallHandler).subscribe({ error: () => undefined });
    await vi.advanceTimersByTimeAsync(0); // 업무 실패 → 해제 시작
    expect(releaseFn).toHaveBeenCalledTimes(1);
    sub.unsubscribe();
    await vi.advanceTimersByTimeAsync(1_900);
    expect(retryVerdict(stale)).toBe('in_progress');
    await vi.advanceTimersByTimeAsync(200);
    expect(vi.getTimerCount()).toBe(0);
    expect(releaseFn).toHaveBeenCalledTimes(1);
  });

  it('[TP2011-R2-01] 업무가 끝나기 전 구독 해제 → 해제하지 않고 하트비트만 정지 · 행은 처리 중으로 남아 staleMs 뒤에만 재차지', async () => {
    const stale = 600;
    const sub = make(stale).intercept(ctxOf(), { handle: () => new Observable<never>(() => undefined) } as unknown as CallHandler).subscribe();
    await vi.advanceTimersByTimeAsync(450); // 업무 진행 중 — 하트비트 몇 번
    const n = db.touches.length;
    expect(n).toBeGreaterThan(0);
    sub.unsubscribe(); // 업무 진행 중 끊김 — 같은 키 즉시 재시도로 업무가 두 번 돌지 않게 해제하지 않는다
    expect(vi.getTimerCount()).toBe(0); // 하트비트 정지
    const last = db.touches.at(-1)!; // 마지막 하트비트 = claimed_at
    await vi.advanceTimersByTimeAsync(last + stale - 10 - Date.now());
    expect(db.touches.length).toBe(n);
    expect(retryVerdict(stale)).toBe('in_progress'); // staleMs 전에는 409(처리 중)
    await vi.advanceTimersByTimeAsync(20);
    expect(retryVerdict(stale)).toBe('takeover'); // staleMs 뒤에만 다시 차지
    expect(releaseFn).not.toHaveBeenCalled();
    expect(completeFn).not.toHaveBeenCalled();
  });

  it('[TP2011-R2-01] settle.abandon — 마무리 전이면 정리만 하고 이후 일은 실행하지 않음, 마무리 중이면 그 일이 끝난 뒤 정리', async () => {
    const stop1 = vi.fn(); const work1 = vi.fn(async () => undefined);
    const s1 = settleOnce(stop1, () => undefined);
    s1.abandon();
    expect(stop1).toHaveBeenCalledTimes(1);
    await s1(work1);
    expect(work1).not.toHaveBeenCalled();
    expect(stop1).toHaveBeenCalledTimes(1);
    const stop2 = vi.fn();
    const s2 = settleOnce(stop2, () => undefined);
    const p = s2(async () => { await new Promise((r) => setTimeout(r, 100)); });
    expect(s2.abandon()).toBe(p);
    expect(stop2).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    await p;
    expect(stop2).toHaveBeenCalledTimes(1);
  });

  it('[TP2011-R2-01] next.handle() 동기 예외 → 해제 뒤 타이머 0(누수 없음)', async () => {
    const boom = new Error('동기 예외');
    const run = lastValueFrom(make(600).intercept(ctxOf(), { handle: () => { throw boom; } } as CallHandler));
    const settled = run.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    expect(await settled).toBe(boom);
    expect(releaseFn).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('[TP2011-R2-01] settle 함수를 여러 번 불러도 처음 일(끝남 기록 · 해제)만 한 번 실행 · 같은 promise · 정리 한 번', async () => {
    const stop = vi.fn();
    const settle = settleOnce(stop, () => undefined);
    const complete = vi.fn(async () => { await new Promise((r) => setTimeout(r, 100)); });
    const release = vi.fn(async () => undefined);
    const a = settle(complete);
    const b = settle(release);
    const c = settle(complete);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(stop).not.toHaveBeenCalled(); // 일이 끝나기 전에는 정리하지 않는다
    await vi.advanceTimersByTimeAsync(100);
    await a;
    expect(complete).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledTimes(1);
    await settle(release);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('[TP2011-R2-01] settle의 일이 실패해도(동기 · 비동기) 정리는 반드시 하고 promise는 거부되지 않는다', async () => {
    const stop1 = vi.fn(); const err1 = vi.fn();
    await expect(settleOnce(stop1, err1)(async () => { throw new Error('db down'); })).resolves.toBeUndefined();
    expect(stop1).toHaveBeenCalledTimes(1);
    expect(err1).toHaveBeenCalledTimes(1);
    const stop2 = vi.fn(); const err2 = vi.fn();
    await expect(settleOnce(stop2, err2)(() => { throw new Error('sync'); })).resolves.toBeUndefined();
    expect(stop2).toHaveBeenCalledTimes(1);
    expect(err2).toHaveBeenCalledTimes(1);
  });

  it('[TP2011-R2-01] 정상 경로 — 끝남 기록 한 번 · 해제 없음 · 끝난 뒤 타이머 0', async () => {
    const run = lastValueFrom(make(600).intercept(ctxOf(), { handle: () => of({ id: 1 }) } as CallHandler));
    await vi.advanceTimersByTimeAsync(0);
    expect(await run).toEqual({ id: 1 });
    expect(completeFn).toHaveBeenCalledTimes(1);
    expect(releaseFn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
