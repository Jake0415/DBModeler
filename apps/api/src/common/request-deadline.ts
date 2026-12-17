/**
 * 요청 마감(TP6201-RR1-03 · 설계 04 §8.5) — 표시한 핸들러(@RequestDeadline(ms))는 요청이 들어온 순간(Fastify 수신 시각)부터 마감 하나를
 * 가드(세션 조회) · 서비스(DB 읽기)가 같이 쓴다. DB 작업은 runWithDeadline으로: 트랜잭션 시작 때 statement_timeout = 남은 시간, 그리고 마감이 오면
 * 기다림을 끝내는 것과 함께 그 트랜잭션의 진행 중 질의를 서버에서 취소한다(pg_cancel_backend — 같은 연결 · 같은 트랜잭션일 때만).
 * 그래서 503을 돌려준 뒤에 질의가 남아 잠금을 기다리지 않는다.
 */
import { SetMetadata } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from './db.provider.js';

declare module 'fastify' {
  interface FastifyRequest { deadlineAt?: number }
}

export const REQUEST_DEADLINE = 'neodb:request-deadline';
/** 이 핸들러는 요청 수신부터 ms 안에 끝낸다(가드 세션 조회 포함) */
export const RequestDeadline = (ms: number) => SetMetadata(REQUEST_DEADLINE, ms);

/**
 * 가드가 부른다(ms = readPermMeta의 deadlineMs) — 표시가 있으면 req.deadlineAt = 수신 시각 + ms(이미 정해졌으면 그대로).
 * 수신 시각 = 지금 − Fastify가 잰 요청 경과(reply.elapsedTime) — 가드 앞에서 쓴 시간도 마감에 든다.
 */
export function armRequestDeadline(ms: number | undefined, req: FastifyRequest, reply: () => FastifyReply | undefined, now: number = Date.now()): number | null {
  if (req.deadlineAt != null) return req.deadlineAt;
  if (!ms) return null;
  const r = reply();
  const elapsed = typeof r?.elapsedTime === 'number' && Number.isFinite(r.elapsedTime) ? Math.max(0, r.elapsedTime) : 0;
  req.deadlineAt = now - elapsed + ms;
  return req.deadlineAt;
}

/** 마감 지남 — 부르는 쪽이 503 SERVER_UNAVAILABLE 등으로 바꾼다 */
export class DeadlineError extends Error {
  constructor() { super('요청 마감'); this.name = 'DeadlineError'; }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type TxConfig = Parameters<Db['transaction']>[1];

/**
 * 마감 안에서 트랜잭션 하나 — 시작 문장에서 이 트랜잭션의 statement_timeout(남은 시간 − margin) · 연결 pid · 트랜잭션 시작 시각을 함께 얻는다.
 * 마감이 오면 DeadlineError로 바로 거절하고, 아직 끝나지 않은 그 트랜잭션의 질의를 취소한다(pid + xact_start가 같을 때만 — 풀에 돌아가
 * 다른 요청이 쓰는 연결은 건드리지 않는다). 남은 시간이 없으면 시작하지 않는다.
 */
export async function runWithDeadline<T>(db: Db, deadlineAt: number, fn: (tx: Tx) => Promise<T>, config?: TxConfig, marginMs = 0): Promise<T> {
  const left = () => deadlineAt - Date.now();
  if (left() - marginMs < 1) throw new DeadlineError();
  let live: { pid: number; xs: string } | null = null;
  let done = false;
  let timer: NodeJS.Timeout | undefined;
  const cancel = async () => {
    const t = live;
    if (done || !t) return;
    try {
      await db.execute(sql`select pg_cancel_backend(pid) as c from pg_stat_activity where pid = ${t.pid} and xact_start = ${t.xs}::timestamptz`);
    } catch { /* 취소를 보내지 못해도 statement_timeout이 남은 시간 뒤 끊는다 */ }
  };
  const work = db.transaction(async (tx) => {
    const ms = Math.floor(left() - marginMs);
    if (ms < 1) throw new DeadlineError();
    const [r] = (await tx.execute(sql`select set_config('statement_timeout', ${String(ms)}, true) as st, pg_backend_pid() as pid, now()::text as xs`)).rows as Array<{ pid: unknown; xs: unknown }>;
    live = { pid: Number(r!.pid), xs: String(r!.xs) };
    if (done) throw new DeadlineError();
    return fn(tx);
  }, config);
  const expire = new Promise<never>((_, rej) => {
    timer = setTimeout(() => { void cancel(); rej(new DeadlineError()); }, Math.max(0, left()));
  });
  try {
    return await Promise.race([work, expire]);
  } finally {
    clearTimeout(timer);
    done = true;
    work.catch(() => {});
  }
}
