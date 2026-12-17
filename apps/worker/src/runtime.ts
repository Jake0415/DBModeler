// worker 런타임 — 설정 → pg-boss 시작(앱 계정, 스키마 변경 없음) → 등록된 작업 연결 → 상태 확인 → 정상 종료.
import { PgBoss, type JobWithMetadata } from 'pg-boss';
import type { WorkerConfig } from './config.js';
import { runtimeBossOptions } from './boss.js';
import { startHealthServer, type HealthServer, type Readiness } from './health.js';
import { queueOptions, sendJob, type JobDefinition, type JobRegistry } from './jobs/registry.js';
import { errText, type Logger, createLogger } from './log.js';

export type WorkerState = 'idle' | 'starting' | 'ready' | 'stopping' | 'stopped';

export class WorkerStartError extends Error {
  override name = 'WorkerStartError';
}

export interface WorkerOptions {
  config: WorkerConfig;
  registry: JobRegistry;
  log?: Logger;
  /** 새 작업 확인 주기 초(pg-boss pollingIntervalSeconds, 0.5 이상). 기본 2 */
  pollingIntervalSec?: number;
}

export interface StopResult {
  /** 종료 대기 시간을 넘겨 끝나지 못한 작업 수 — pg-boss가 재시도 규칙대로 돌려놓는다 */
  abandoned: number;
}

export interface Worker {
  start(): Promise<void>;
  stop(reason: string): Promise<StopResult>;
  state(): WorkerState;
  healthPort(): number;
  send(name: string, data: object): Promise<string | null>;
  findJob(name: string, id: string): Promise<JobWithMetadata | undefined>;
  /** 실패 목록 — 재시도를 다 쓴 작업(state = failed) */
  failedJobs(name: string): Promise<JobWithMetadata[]>;
}

const INSTALL_HINT = '소유 계정으로 `npm run worker:install`을 먼저 실행하세요(런타임 계정 neodb_app은 DDL을 하지 않습니다)';

export function createWorker(opts: WorkerOptions): Worker {
  const { config, registry } = opts;
  const log = opts.log ?? createLogger();
  let state: WorkerState = 'idle';
  let boss: PgBoss | undefined;
  let health: HealthServer | undefined;
  let stopping: Promise<StopResult> | undefined;
  const inflight = new Set<string>();
  /**
   * F-369: 실행 제한(timeoutSec)에 걸려 중단된 작업 — pg-boss는 실행 제한 만료에도 종료 유예 만료(failWip)와 같은 중단 신호를 보낸다.
   * 신호가 온 시각이 작업 시작부터 실행 제한 이상이면 실행 제한 만료다(pg-boss가 이미 실패 처리 — 종료 때문에 남긴 작업이 아니다).
   * 실행 제한 전 신호는 종료 유예 만료뿐이다 — 실행 제한은 신호보다 먼저 올 수 없다.
   */
  const timedOut = new Set<string>();
  /** 타이머가 1ms 정도 일찍 울릴 수 있어 둔 여유 */
  const TIMEOUT_SLACK_MS = 20;
  /**
   * F-300: 종료 대기를 넘긴 작업 — 중단 신호에 바로 반응해 inflight에서 먼저 빠져도 남긴 작업으로 센다.
   * F-339: 기준은 pg-boss의 유예 판정 하나 — 유예를 넘기면 pg-boss가 실패 처리 뒤 중단 신호(failWip)를 보내므로 ‘종료 중 · 중단 신호로 끝남’과 stop() 뒤에도 남은 작업만 센다.
   *   따로 타이머를 두지 않는다 — pg-boss는 내부 정지를 마친 뒤부터 유예를 세서, stop() 호출 시점부터 센 타이머는 유예 안에 끝난 작업까지 셌다.
   */
  const overdue = new Set<string>();

  const readiness = async (): Promise<Readiness> => {
    if (state === 'stopping' || state === 'stopped') return { ok: false, reason: '종료 중' };
    if (state !== 'ready' || !boss) return { ok: false, reason: '시작 중' };
    await boss.getDb().executeSql('SELECT 1');
    return { ok: true };
  };

  const def = (name: string): JobDefinition => {
    const d = registry.get(name);
    if (!d) throw new Error(`등록되지 않은 작업 '${name}'`);
    return d;
  };

  async function checkQueues(b: PgBoss) {
    const problems: string[] = [];
    for (const d of registry.list()) {
      const q = await b.getQueue(d.name);
      const want = queueOptions(d);
      if (!q) problems.push(`큐 '${d.name}'이 없습니다`);
      else if (q.policy !== want.policy || q.retryLimit !== want.retryLimit || q.retryDelay !== want.retryDelay
        || q.retryBackoff !== want.retryBackoff || (q.retryDelayMax ?? null) !== (want.retryDelayMax ?? null)
        || q.expireInSeconds !== want.expireInSeconds) {
        problems.push(`큐 '${d.name}'의 설정이 정의와 다릅니다`);
      }
    }
    if (problems.length) throw new WorkerStartError(`worker 시작 실패: ${problems.join(' · ')} — ${INSTALL_HINT}`);
  }

  async function attach(b: PgBoss, d: JobDefinition) {
    // 작업이 정한 동시성(예: ops.check 전용 슬롯 1 — TP6201-06)이 있으면 그것, 없으면 공통 WORKER_CONCURRENCY
    await b.work<object>(d.name, { localConcurrency: d.concurrency ?? config.concurrency, pollingIntervalSeconds: opts.pollingIntervalSec ?? 2 }, async (jobs) => {
      for (const job of jobs) {
        inflight.add(job.id);
        const startedAt = Date.now();
        const onAbort = () => { if (Date.now() - startedAt >= d.timeoutSec * 1000 - TIMEOUT_SLACK_MS) timedOut.add(job.id); };
        if (job.signal.aborted) onAbort();
        else job.signal.addEventListener('abort', onAbort, { once: true });
        try {
          await d.handler(job.data, { id: job.id, name: job.name, retryCount: job.retryCount, signal: job.signal });
        } catch (e) {
          log.warn('작업 실패', { job: d.name, id: job.id, retryCount: job.retryCount, err: errText(e) });
          throw e;
        } finally {
          job.signal.removeEventListener('abort', onAbort);
          inflight.delete(job.id);
          // 종료 중에 중단 신호로 끝났다 = pg-boss가 종료 대기 초과로 실패 처리(failWip)한 작업(F-300) — 실행 제한 만료는 빼고(F-369)
          if (state === 'stopping' && job.signal.aborted && !timedOut.has(job.id)) overdue.add(job.id);
          timedOut.delete(job.id);
        }
      }
    });
  }

  async function start() {
    if (state !== 'idle') throw new WorkerStartError(`이미 ${state} 상태입니다`);
    state = 'starting';
    try {
      health = await startHealthServer({ port: config.healthPort, readiness });
      const b = new PgBoss(runtimeBossOptions(config.databaseUrl));
      boss = b;
      b.on('error', (e) => log.error('pg-boss 오류', { err: errText(e) }));
      b.on('warning', (w) => log.warn('pg-boss 경고', { warning: (w as { message?: string }).message }));
      try {
        await b.start();
      } catch (e) {
        const msg = errText(e);
        if (/not installed|requires migrations/i.test(msg)) throw new WorkerStartError(`worker 시작 실패: pg-boss 스키마가 설치되지 않았거나 판이 낮습니다(${msg}) — ${INSTALL_HINT}`);
        throw new WorkerStartError(`worker 시작 실패: pg-boss 시작 오류(${msg})`);
      }
      await checkQueues(b);
      for (const d of registry.list()) await attach(b, d);
      await registry.bind?.({ send: (name, data, o) => b.send(name, data, o) });
      state = 'ready';
      log.info('worker 준비됨', { jobs: registry.list().map((d) => d.name), healthPort: health.port, concurrency: config.concurrency });
    } catch (e) {
      await boss?.stop({ graceful: false }).catch(() => {});
      await health?.close();
      state = 'stopped';
      throw e;
    }
  }

  async function doStop(reason: string): Promise<StopResult> {
    state = 'stopping';
    const timeoutSec = config.shutdownTimeoutSec;
    log.info('정상 종료 시작 — 새 작업 받기를 멈추고 실행 중 작업을 기다립니다', { reason, inflight: inflight.size, timeoutSec });
    // graceful: 새 작업 받기 중지 → 실행 중 handler를 timeout까지 기다림 → 남은 작업은 실패 처리(재시도 규칙대로 retry · failed) → 연결 닫기
    // 유예를 넘긴 작업은 pg-boss 중단 신호로 끝나며 attach의 finally가 센다(F-300) — 유예 안에 끝난 작업은 세지 않는다(F-339)
    // F-423: 깨우기(LISTEN)를 먼저 닫고, 보내기(sender)는 실행 중 작업이 끝난 뒤(graceful stop 뒤) 해제 — 처리 중 outbox 행이 보내기 없음으로 실패해 재시도를 쓰지 않게
    await Promise.resolve(registry.quiesce?.()).catch((e) => log.warn('깨우기 닫기 실패', { err: errText(e) }));
    await boss?.stop({ graceful: true, timeout: timeoutSec * 1000, close: true });
    await Promise.resolve(registry.unbind?.()).catch((e) => log.warn('등록표 정리 실패', { err: errText(e) }));
    // 아직 끝나지 않은 작업 — 실행 제한으로 이미 실패 처리된 작업은 빼고 센다(F-369)
    for (const id of inflight) if (!timedOut.has(id)) overdue.add(id);
    const abandoned = overdue.size;
    if (abandoned > 0) {
      log.warn(`종료 대기 시간(${timeoutSec}초)을 넘겨 실행 중 작업 ${abandoned}건을 남기고 종료합니다 — pg-boss가 재시도 규칙대로 돌려놓았습니다`, { reason });
    }
    await health?.close();
    state = 'stopped';
    log.info('worker 종료됨', { reason, abandoned });
    return { abandoned };
  }

  return {
    start,
    stop: (reason) => {
      if (state === 'stopped') return Promise.resolve({ abandoned: 0 });
      stopping ??= doStop(reason);
      return stopping;
    },
    state: () => state,
    healthPort: () => health?.port ?? 0,
    send: async (name, data) => {
      if (!boss || state !== 'ready') throw new Error(`worker가 준비되지 않았습니다(${state})`);
      return sendJob(boss, def(name), data);
    },
    findJob: async (name, id) => {
      if (!boss) throw new Error('worker가 시작되지 않았습니다');
      return (await boss.findJobs<object>(def(name).name, { id }))[0];
    },
    failedJobs: async (name) => {
      if (!boss) throw new Error('worker가 시작되지 않았습니다');
      return (await boss.findJobs<object>(def(name).name)).filter((j) => j.state === 'failed');
    },
  };
}
