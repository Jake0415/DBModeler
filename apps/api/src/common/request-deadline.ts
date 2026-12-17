/**
 * 요청 마감(TP6201-RR1-03 · 설계 04 §8.5) — 표시한 핸들러(@RequestDeadline(ms))는 요청이 들어온 순간(Fastify 수신 시각)부터 마감 하나를
 * 가드(세션 조회) · 서비스(DB 읽기)가 같이 쓴다. 풀 대기부터 세고, DB의 제한은 이 요청의 트랜잭션 안에서만 건다.
 */
import { SetMetadata } from '@nestjs/common';
import { schema } from '@neodb/db';
import { OPS_MAINTENANCE } from '@neodb/domain';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import type { Db } from './db.provider.js';
import { AppError, fail } from './errors.js';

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

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type TxConfig = Parameters<Db['transaction']>[1];

const unavailable = () => fail('SERVER_UNAVAILABLE', undefined, { detail: { retryAfter: OPS_MAINTENANCE.retryAfterSec } });
// PostgreSQL query_canceled · idle_in_transaction_session_timeout · transaction_timeout. Drizzle은 원인을 cause로 감싼다.
const timeoutCodes = new Set(['57014', '25P03', '25P04']);
function deadlineFailure(error: unknown): unknown {
  for (let e = error; e instanceof Error; e = e.cause) {
    if (e instanceof AppError) return e;
    if (timeoutCodes.has((e as { code?: string }).code ?? '')) return unavailable();
  }
  return error;
}

/** Drizzle의 select · update · execute가 모두 거치는 이 트랜잭션 전용 query. 풀의 원래 연결은 수정하지 않는다. */
export async function runWithDeadline<T>(db: Db, deadlineAt: number, fn: (tx: Tx) => Promise<T>, config?: TxConfig, marginMs = 0): Promise<T> {
  let expired = false;
  const remaining = () => {
    const ms = Math.floor(deadlineAt - Date.now() - marginMs);
    if (expired || ms < 1) throw unavailable();
    return ms;
  };
  const ms = remaining();
  let timer: NodeJS.Timeout | undefined;
  const expire = new Promise<never>((_, rej) => {
    timer = setTimeout(() => { expired = true; rej(unavailable()); }, ms);
  });
  const pool = (db as Db & { $client: Pool }).$client;
  const work = async () => {
    const client = await pool.connect().catch(() => { throw unavailable(); });
    // 트랜잭션 기한은 세션도 종료한다. 질의 사이에 온 오류도 받고 끊긴 연결을 풀에 돌려주지 않는다.
    let disconnected: Error | undefined;
    const onError = (e: Error) => { disconnected ??= e; };
    client.on('error', onError);
    let discard = false;
    try {
      remaining(); // 풀을 기다리는 동안 마감됐으면 BEGIN도 보내지 않는다.
      let pending: Promise<unknown> = Promise.resolve();
      const query = (statement: QueryConfig, params: unknown[]) => {
        // 권한 재검사는 Promise.all도 쓴다. 설정과 본 문장을 한 쌍으로 직렬화하고, 실행 직전에 다시 센다.
        pending = pending.then(async () => {
          if (disconnected) throw disconnected;
          if (!/^begin\b|^rollback\b/i.test(statement.text)) {
            await client.query(`SET LOCAL statement_timeout = ${remaining()}`);
          }
          remaining();
          return client.query(statement, params);
        });
        return pending;
      };
      const scoped = drizzle({ client: { query } as PoolClient, schema });
      return await scoped.transaction(async (tx) => {
        await client.query(`SET LOCAL transaction_timeout = ${remaining()}`);
        return fn(tx);
      }, config).catch((e: unknown) => {
        // 질의 실패 뒤에는 대기 중인 문장도 실행하지 않는다. 열린 트랜잭션은 연결 폐기로 롤백한다.
        discard = true;
        throw deadlineFailure(e);
      });
    } finally {
      client.off('error', onError);
      client.release(discard || !!disconnected);
    }
  };
  try {
    return await Promise.race([work(), expire]);
  } finally {
    clearTimeout(timer);
  }
}
