import { describe, expect, it, vi } from 'vitest';

// F-339 — 남긴 작업(abandoned) 집계가 pg-boss 종료 유예와 같은 기준이어야 한다.
// pg-boss 12 stop(graceful)은 내부 정지(notifier · manager · timekeeper · boss · navigator · bam)를 마친 뒤부터 유예(timeout)를 센다 — 런타임의 옛 타이머는 stop() 호출 시점부터 세어
// 유예 안에 끝난 작업까지 남긴 작업으로 셌다. 이 시험은 pg-boss를 그 순서 그대로 흉내 낸다(내부 정지 300ms → 유예 → 넘기면 failWip = 실패 처리 후 중단 신호).
const INTERNAL_STOP_MS = 300;
const state = vi.hoisted(() => ({ handlers: new Map<string, (jobs: unknown[]) => Promise<unknown>>(), running: new Set<Promise<unknown>>(), aborts: new Set<AbortController>(), expire: new Map<string, number>([['test.short', 1], ['test.long', 60], ['test.stubborn', 1]]) }));

vi.mock('pg-boss', () => {
  class PgBoss {
    on() { return this; }
    async start() {}
    getDb() { return { executeSql: async () => ({ rows: [] }) }; }
    async getQueue(name: string) { return { name, policy: 'standard', retryLimit: 3, retryDelay: 30, retryBackoff: true, retryDelayMax: null, expireInSeconds: state.expire.get(name) ?? 30 }; }
    async work(name: string, _o: unknown, cb: (jobs: unknown[]) => Promise<unknown>) { state.handlers.set(name, cb); return name; }
    async stop(o: { timeout: number }) {
      await new Promise((r) => setTimeout(r, INTERNAL_STOP_MS));
      let timer: NodeJS.Timeout | undefined;
      const deadline = new Promise((r) => { timer = setTimeout(r, o.timeout); });
      await Promise.race([Promise.allSettled([...state.running]), deadline]);
      clearTimeout(timer);
      for (const ac of state.aborts) ac.abort();
      await Promise.allSettled([...state.running]);
    }
  }
  return { PgBoss };
});

const { createWorker } = await import('../src/runtime.js');
const { createRegistry, defineJob } = await import('../src/jobs/registry.js');
const { createLogger } = await import('../src/log.js');

describe('[F-339] 종료 대기 집계 기준', () => {
  const job = defineJob({
    name: 'test.timed', timeoutSec: 30,
    handler: (d, ctx) => new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, (d as { ms?: number }).ms ?? 0);
      ctx.signal.addEventListener('abort', () => { clearTimeout(t); reject(new Error('중단')); }, { once: true });
    }),
  });
  const config = { databaseUrl: 'postgres://fake', concurrency: 1, healthPort: 0, shutdownTimeoutSec: 1 };

  it('[F-339] pg-boss 유예 안에(호출 뒤 1초는 넘겼지만 유예 시작 뒤 1초 안) 끝난 작업은 남긴 작업으로 세지 않는다', async () => {
    state.running.clear(); state.aborts.clear();
    const lines: string[] = [];
    const w = createWorker({ config, registry: createRegistry([job]), log: createLogger({ write: (s: string) => { lines.push(s); return true; } }) });
    await w.start();
    // 1,150ms 걸리는 작업 — stop() 호출 시점 기준으로는 1초를 넘기지만, pg-boss 유예(내부 정지 300ms 뒤 1초 = 1,300ms) 안에 끝난다
    const ac = new AbortController();
    state.aborts.add(ac);
    const p = state.handlers.get('test.timed')!([{ id: 'job-1150', name: 'test.timed', data: { ms: 1150 }, retryCount: 0, signal: ac.signal }]).catch(() => undefined);
    state.running.add(p);
    const result = await w.stop('시험 종료');
    expect(result).toEqual({ abandoned: 0 });
    expect(lines.some((l) => /넘겨 실행 중 작업/.test(l))).toBe(false);
  });

  it('[F-339] 유예를 넘긴 작업은 그대로 센다(중단 신호에 바로 반응해도 — F-300)', async () => {
    state.running.clear(); state.aborts.clear(); state.handlers.clear();
    const w = createWorker({ config, registry: createRegistry([job]), log: createLogger({ write: () => true }) });
    await w.start();
    const ac = new AbortController();
    state.aborts.add(ac);
    const p = state.handlers.get('test.timed')!([{ id: 'job-long', name: 'test.timed', data: { ms: 5000 }, retryCount: 0, signal: ac.signal }]).catch(() => undefined);
    state.running.add(p);
    expect(await w.stop('시험 종료')).toEqual({ abandoned: 1 });
  });
});

// F-369 — 종료 중이라도 작업 자신의 실행 제한(timeoutSec)에 걸려 중단된 작업은 종료 유예 만료(남긴 작업)가 아니다.
// pg-boss는 실행 제한이 지나면 handler 경쟁을 실패로 끝내고 같은 중단 신호를 보낸다(resolveWithinSeconds) — 신호만으로는 둘을 가를 수 없다.
describe('[F-369] 실행 제한 만료와 종료 유예 만료 구별', () => {
  const shortJob = defineJob({
    name: 'test.short', timeoutSec: 1,
    handler: (_d, ctx) => new Promise<void>((_resolve, reject) => {
      ctx.signal.addEventListener('abort', () => reject(new Error('중단')), { once: true });
    }),
  });
  const config = { databaseUrl: 'postgres://fake', concurrency: 1, healthPort: 0, shutdownTimeoutSec: 3 };

  it('[F-369] 종료 유예 중 실행 제한(1초)에 걸려 중단된 작업은 남긴 작업으로 세지 않는다', async () => {
    state.running.clear(); state.aborts.clear(); state.handlers.clear();
    const w = createWorker({ config, registry: createRegistry([shortJob]), log: createLogger({ write: () => true }) });
    await w.start();
    const ac = new AbortController();
    // pg-boss 실행 제한 흉내 — 시작 1초 뒤 중단 신호(종료 유예 3초 안)
    setTimeout(() => ac.abort(), 1000);
    const p = state.handlers.get('test.short')!([{ id: 'job-timeout', name: 'test.short', data: {}, retryCount: 0, signal: ac.signal }]).catch(() => undefined);
    state.running.add(p);
    expect(await w.stop('시험 종료')).toEqual({ abandoned: 0 });
  });

  it('[F-369] 종료 유예 만료로 중단된 작업(실행 제한 전)은 그대로 센다', async () => {
    state.running.clear(); state.aborts.clear(); state.handlers.clear();
    const longLimit = defineJob({ name: 'test.long', timeoutSec: 60, handler: shortJob.handler });
    const w = createWorker({ config: { ...config, shutdownTimeoutSec: 1 }, registry: createRegistry([longLimit]), log: createLogger({ write: () => true }) });
    await w.start();
    const ac = new AbortController();
    state.aborts.add(ac);
    const p = state.handlers.get('test.long')!([{ id: 'job-grace', name: 'test.long', data: {}, retryCount: 0, signal: ac.signal }]).catch(() => undefined);
    state.running.add(p);
    expect(await w.stop('시험 종료')).toEqual({ abandoned: 1 });
  });

  it('[F-369] 실행 제한에 걸린 뒤 중단 신호를 무시하고 남아 있는 작업도 남긴 작업으로 세지 않는다', async () => {
    state.running.clear(); state.aborts.clear(); state.handlers.clear();
    const stubborn = defineJob({ name: 'test.stubborn', timeoutSec: 1, handler: () => new Promise<void>((r) => setTimeout(r, 2500)) });
    const w = createWorker({ config: { ...config, shutdownTimeoutSec: 1 }, registry: createRegistry([stubborn]), log: createLogger({ write: () => true }) });
    await w.start();
    const ac = new AbortController();
    setTimeout(() => ac.abort(), 1000);
    const p = state.handlers.get('test.stubborn')!([{ id: 'job-stubborn', name: 'test.stubborn', data: {}, retryCount: 0, signal: ac.signal }]).catch(() => undefined);
    // pg-boss는 실행 제한 만료로 묶음을 실패 처리하고 그 묶음을 끝낸 것으로 본다(1.2초) — handler는 2.5초까지 남는다
    state.running.add(new Promise((r) => setTimeout(r, 1200)));
    const r = await w.stop('시험 종료');
    expect(w.state()).toBe('stopped');
    expect(r).toEqual({ abandoned: 0 });
    await p;
  });
});

// F-423 — 정상 종료는 LISTEN(깨우기)을 먼저 닫고, 실행 중 작업이 끝난 뒤(boss.stop graceful 뒤)에 보내기(sender)를 해제한다.
describe('[F-423] 종료 순서 — 깨우기 먼저 닫고 보내기는 작업이 끝난 뒤 해제', () => {
  const config = { databaseUrl: 'postgres://fake', concurrency: 1, healthPort: 0, shutdownTimeoutSec: 3 };

  it('[F-423] 종료 중 처리하던 작업이 보내기(sender)를 써도 실패하지 않는다', async () => {
    state.running.clear(); state.aborts.clear(); state.handlers.clear();
    const calls: string[] = [];
    let sender: { send: (n: string, d: object, o: object) => Promise<string | null> } | undefined;
    const sent: string[] = [];
    const job = defineJob({
      name: 'test.dispatch', timeoutSec: 30,
      handler: async () => {
        await new Promise((r) => setTimeout(r, 200));
        if (!sender) throw new Error('worker가 아직 준비되지 않았습니다 — 작업을 보낼 수 없습니다');
        await sender.send('intake.read', {}, {});
        calls.push('handler-sent');
      },
    });
    const registry = createRegistry([job], {
      bind: () => { calls.push('bind'); sender = { send: async (n) => { sent.push(n); return 'id'; } }; },
      quiesce: () => { calls.push('quiesce'); },
      unbind: () => { calls.push('unbind'); sender = undefined; },
    });
    const w = createWorker({ config, registry, log: createLogger({ write: () => true }) });
    await w.start();
    let failed: unknown;
    const p = state.handlers.get('test.dispatch')!([{ id: 'job-d', name: 'test.dispatch', data: {}, retryCount: 0, signal: new AbortController().signal }]).catch((e) => { failed = e; });
    state.running.add(p);
    expect(await w.stop('시험 종료')).toEqual({ abandoned: 0 });
    expect(failed).toBeUndefined();
    expect(sent).toEqual(['intake.read']);
    expect(calls).toEqual(['bind', 'quiesce', 'handler-sent', 'unbind']);
  });
});
