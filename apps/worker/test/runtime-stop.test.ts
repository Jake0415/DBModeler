import { describe, expect, it, vi } from 'vitest';

// F-339 — 남긴 작업(abandoned) 집계가 pg-boss 종료 유예와 같은 기준이어야 한다.
// pg-boss 12 stop(graceful)은 내부 정지(notifier · manager · timekeeper · boss · navigator · bam)를 마친 뒤부터 유예(timeout)를 센다 — 런타임의 옛 타이머는 stop() 호출 시점부터 세어
// 유예 안에 끝난 작업까지 남긴 작업으로 셌다. 이 시험은 pg-boss를 그 순서 그대로 흉내 낸다(내부 정지 300ms → 유예 → 넘기면 failWip = 실패 처리 후 중단 신호).
const INTERNAL_STOP_MS = 300;
const state = vi.hoisted(() => ({ handlers: new Map<string, (jobs: unknown[]) => Promise<unknown>>(), running: new Set<Promise<unknown>>(), aborts: new Set<AbortController>() }));

vi.mock('pg-boss', () => {
  class PgBoss {
    on() { return this; }
    async start() {}
    getDb() { return { executeSql: async () => ({ rows: [] }) }; }
    async getQueue(name: string) { return { name, policy: 'standard', retryLimit: 3, retryDelay: 30, retryBackoff: true, retryDelayMax: null, expireInSeconds: 30 }; }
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
