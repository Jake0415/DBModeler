// 작업 등록 규칙 — 한 곳(T-P2-200). outbox 전달(T-P2-201) · 투영(T-P2-502) 등 모든 작업은 defineJob으로 정의하고
// src/jobs/index.ts의 등록표 목록에 더한다. 재시도 · 시간 제한 · 중복 억제(업무 키)는 큐 설정으로 pg-boss에 넘긴다(설계 §13.5).

/** 작업 이름 = `<모듈>.<동작>` — 소문자로 시작, 소문자 · 숫자 · `_`, 점 하나 */
export const JOB_NAME_PATTERN = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;
export const TIMEOUT_RANGE = { min: 1, max: 3600 } as const;
export const RETRY_LIMIT_RANGE = { min: 0, max: 10 } as const;
export const RETRY_DELAY_RANGE = { min: 0, max: 3600 } as const;
/** 작업별 동시성 범위(공통 WORKER_CONCURRENCY 범위와 같다) */
export const CONCURRENCY_RANGE = { min: 1, max: 16 } as const;
/** 예약(cron) — 5칸(분 시 일 월 요일), 칸마다 * · 숫자 · 범위(a-b) · 간격(/n) · 목록(,)만. 실제 값 범위는 pg-boss schedule이 다시 검사한다 */
const CRON_FIELD = /^(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?(,(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?)*$/;
export const isCron = (v: unknown): v is string => typeof v === 'string' && v.split(' ').length === 5 && v.split(' ').every((f) => CRON_FIELD.test(f));

export interface RetryPolicy {
  /** 처음 실행 뒤 다시 시도할 횟수(0 ~ 10). 다 쓰면 실패(failed) 상태 — 실패 목록 */
  limit: number;
  /** 재시도 사이 지연 초(0 ~ 3600). backoff면 시작 지연 */
  delaySec: number;
  /** 지수 백오프(지연 × 2^재시도 + 흔들림) */
  backoff: boolean;
  /** 백오프 최대 지연 초(선택 — backoff: true일 때만, delaySec 이상 3600 이하) */
  delayMaxSec?: number;
}

export const DEFAULT_RETRY: Readonly<RetryPolicy> = Object.freeze({ limit: 3, delaySec: 30, backoff: true });

export interface JobContext {
  id: string;
  name: string;
  /** 지금까지 재시도한 횟수(처음 실행 = 0) */
  retryCount: number;
  /** 시간 제한 · 종료 대기 초과 때 중단 신호 */
  signal: AbortSignal;
}

export type JobHandler<T> = (data: T, ctx: JobContext) => Promise<void>;

export interface JobSpec<T extends object> {
  name: string;
  /** 시간 제한 초(필수, 1 ~ 3600) — 넘기면 pg-boss가 재시도 또는 실패로 돌린다 */
  timeoutSec: number;
  retry?: Partial<RetryPolicy>;
  /** 업무 키 — 같은 키의 작업이 대기 · 재시도 · 실행 중이면 새로 보내도 억제된다(큐 정책 exclusive) */
  dedupeKey?: (data: T) => string;
  /**
   * 예약(T-P2-203) — 있으면 설치(worker:install)가 pg-boss schedule로 등록한다(UTC · 다시 실행해도 예약 하나). 런타임(앱 계정)은 예약 실행 시각만 갱신한다.
   * 등록표가 정본: 정의에서 빼면 다음 설치가 그 예약을 지운다.
   */
  cron?: string;
  /**
   * 이 작업만의 동시 처리 수(1 ~ CONCURRENCY_RANGE.max) — 없으면 공통 WORKER_CONCURRENCY. 공통보다 작게만 쓴다(연결 예산은 공통 기준):
   * 예) ops.check 전용 슬롯 1(§8.6 · TP6201-06)
   */
  concurrency?: number;
  handler: JobHandler<T>;
}

export interface JobDefinition<T extends object = object> {
  readonly name: string;
  readonly timeoutSec: number;
  readonly retry: Readonly<RetryPolicy>;
  readonly dedupeKey?: (data: T) => string;
  readonly cron?: string;
  readonly concurrency?: number;
  readonly handler: JobHandler<T>;
}

export class JobDefinitionError extends Error {
  override name = 'JobDefinitionError';
}

const defined = new WeakSet<object>();

const inRange = (v: unknown, r: { min: number; max: number }): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= r.min && v <= r.max;

/** 작업 정의 — 규칙에 어긋나면 등록 단계에서 이유를 보이며 실패한다 */
export function defineJob<T extends object>(spec: JobSpec<T>): JobDefinition<T> {
  const name = String(spec?.name ?? '');
  const at = name ? `작업 '${name}'` : '작업';
  const problems: string[] = [];
  if (!JOB_NAME_PATTERN.test(name)) problems.push(`이름 '${name}'이 규칙 <모듈>.<동작>(소문자 · 점 하나, ${JOB_NAME_PATTERN})에 맞지 않습니다`);
  if (spec?.timeoutSec === undefined) problems.push('시간 제한(timeoutSec)이 없습니다 — 모든 작업에 필수');
  else if (!inRange(spec.timeoutSec, TIMEOUT_RANGE)) problems.push(`timeoutSec=${spec.timeoutSec} — ${TIMEOUT_RANGE.min} ~ ${TIMEOUT_RANGE.max} 정수여야 합니다`);
  if (typeof spec?.handler !== 'function') problems.push('handler가 함수가 아닙니다');
  if (spec?.dedupeKey !== undefined && typeof spec.dedupeKey !== 'function') problems.push('dedupeKey는 함수여야 합니다');
  if (spec?.cron !== undefined && !isCron(spec.cron)) problems.push(`cron='${String(spec.cron)}' — 5칸 cron(분 시 일 월 요일, 예 '* * * * *')이어야 합니다`);
  if (spec?.concurrency !== undefined && !inRange(spec.concurrency, CONCURRENCY_RANGE)) problems.push(`concurrency=${String(spec.concurrency)} — ${CONCURRENCY_RANGE.min} ~ ${CONCURRENCY_RANGE.max} 정수여야 합니다`);
  const retry: RetryPolicy = { ...DEFAULT_RETRY, ...(spec?.retry ?? {}) };
  if (!inRange(retry.limit, RETRY_LIMIT_RANGE)) problems.push(`retry.limit=${retry.limit} — ${RETRY_LIMIT_RANGE.min} ~ ${RETRY_LIMIT_RANGE.max} 정수여야 합니다`);
  if (!inRange(retry.delaySec, RETRY_DELAY_RANGE)) problems.push(`retry.delaySec=${retry.delaySec} — ${RETRY_DELAY_RANGE.min} ~ ${RETRY_DELAY_RANGE.max} 정수여야 합니다`);
  if (typeof retry.backoff !== 'boolean') problems.push('retry.backoff는 true · false여야 합니다');
  if (retry.delayMaxSec !== undefined && (!inRange(retry.delayMaxSec, RETRY_DELAY_RANGE) || retry.delayMaxSec < retry.delaySec)) {
    problems.push(`retry.delayMaxSec=${retry.delayMaxSec} — delaySec(${retry.delaySec}) 이상 ${RETRY_DELAY_RANGE.max} 이하 정수여야 합니다`);
  } else if (retry.delayMaxSec !== undefined && retry.backoff === false) {
    problems.push(`retry.delayMaxSec=${retry.delayMaxSec} — 최대 지연은 지수 백오프(backoff: true)일 때만 쓸 수 있습니다(pg-boss가 큐 설치를 거부)`);
  }
  if (problems.length) throw new JobDefinitionError(`${at} 등록 실패: ${problems.join(' · ')}`);
  const def: JobDefinition<T> = Object.freeze({
    name, timeoutSec: spec.timeoutSec, retry: Object.freeze(retry), handler: spec.handler,
    ...(spec.dedupeKey ? { dedupeKey: spec.dedupeKey } : {}),
    ...(spec.cron !== undefined ? { cron: spec.cron } : {}),
    ...(spec.concurrency !== undefined ? { concurrency: spec.concurrency } : {}),
  });
  defined.add(def);
  return def;
}

export interface JobRegistry {
  list(): readonly JobDefinition[];
  get(name: string): JobDefinition | undefined;
  /** 런타임이 pg-boss를 시작해 작업을 연결한 뒤 부른다 — 작업 보내기 · 깨우기(LISTEN)처럼 시작된 boss가 필요한 것(T-P2-302 · D-038 ④) */
  bind?(sender: JobSender): Promise<void> | void;
  /** 정상 종료 시작 때(boss 멈추기 전) — 깨우기(LISTEN) · 주기 보내기를 닫는다. 보내기(sender)는 남긴다 — 실행 중 작업이 아직 쓴다(F-423) */
  quiesce?(): Promise<void> | void;
  /** 정상 종료에서 실행 중 작업이 끝난 뒤(boss.stop graceful 뒤) — 보내기 해제 · 남은 깨우기 정리(F-423) */
  unbind?(): Promise<void> | void;
}

export interface RegistryHooks { bind?: JobRegistry['bind']; quiesce?: JobRegistry['quiesce']; unbind?: JobRegistry['unbind'] }

/** 등록표 — 주입 가능(제품은 src/jobs/index.ts의 목록, 시험은 시험용 목록) */
export function createRegistry(defs: readonly JobDefinition<never>[], hooks: RegistryHooks = {}): JobRegistry {
  const byName = new Map<string, JobDefinition>();
  for (const d of defs as readonly JobDefinition[]) {
    if (!defined.has(d)) throw new JobDefinitionError(`작업 '${String(d?.name)}'은 defineJob으로 정의하지 않았습니다`);
    if (byName.has(d.name)) throw new JobDefinitionError(`작업 '${d.name}'을 두 번 등록했습니다 — 이름은 하나에 한 번만`);
    byName.set(d.name, d);
  }
  const list = Object.freeze([...byName.values()]);
  return { list: () => list, get: (name) => byName.get(name), ...(hooks.bind ? { bind: hooks.bind } : {}), ...(hooks.quiesce ? { quiesce: hooks.quiesce } : {}), ...(hooks.unbind ? { unbind: hooks.unbind } : {}) };
}

/** pg-boss 큐 설정(createQueue · updateQueue) — 정의를 그대로 옮긴다 */
export interface QueueSettings {
  policy: 'standard' | 'exclusive';
  retryLimit: number;
  retryDelay: number;
  retryBackoff: boolean;
  retryDelayMax?: number;
  expireInSeconds: number;
}

export function queueOptions(def: JobDefinition): QueueSettings {
  return {
    policy: def.dedupeKey ? 'exclusive' : 'standard',
    retryLimit: def.retry.limit,
    retryDelay: def.retry.delaySec,
    retryBackoff: def.retry.backoff,
    ...(def.retry.delayMaxSec !== undefined ? { retryDelayMax: def.retry.delayMaxSec } : {}),
    expireInSeconds: def.timeoutSec,
  };
}

export interface JobSender {
  send(name: string, data: object, options: { singletonKey?: string }): Promise<string | null>;
}

/** 작업 보내기 — 업무 키가 있으면 singletonKey로. 억제되면 null */
export async function sendJob<T extends object>(boss: JobSender, def: JobDefinition<T>, data: T): Promise<string | null> {
  if (!def.dedupeKey) return boss.send(def.name, data, {});
  const key = def.dedupeKey(data);
  if (typeof key !== 'string' || key === '') throw new JobDefinitionError(`작업 '${def.name}'의 업무 키가 비었습니다 — dedupeKey는 빈 문자열이 아닌 값을 돌려줘야 합니다`);
  return boss.send(def.name, data, { singletonKey: key });
}
