// outbox 전달(T-P2-201, 설계 §13.5) — 업무 트랜잭션이 outbox.events에 쓴 행을 topic별 처리기로 넘기고 전달 표시한다.
// 업무 키 중복 억제는 쓰는 쪽(@neodb/db writeOutbox — biz_key 고유), 겹치는 전달은 행 잠금(FOR UPDATE SKIP LOCKED)이 막는다.
// 행 재시도: 실패하면 시도 수 +1 · 마지막 오류 · 다음 시도 시각(30초 × 2^(n−1), 최대 1시간). 상한(5회)을 넘으면 실패 목록(failed_at).
// 처리기 없는 topic은 전달 표시만 한다 — 단 OUTBOX_HELD_TOPICS(처리기 예정)는 처리기가 올 때까지 가져오지 않는다.
// 깨우기(T-P2-203 · 조정자 결정): 1분 cron 예약(OUTBOX_DISPATCH_CRON — 설치가 등록). 업무 트랜잭션 직후 즉시 보내기는 하지 않는다(최대 1분 지연).
//
// 처리기 계약(F-338) — 처리기는 같은 행(같은 biz_key)으로 두 번 이상 불릴 수 있다. 반드시 멱등이어야 한다:
//   처리기 부수 효과가 성공한 뒤 전달 표시(UPDATE)나 묶음 COMMIT이 실패하면(연결 끊김 · 종료 · 시간 초과) 행은 미전달로 남고 다음 전달이 같은 행을 다시 넘긴다.
//   그래서 처리기는 biz_key(또는 payload의 업무 id)로 이미 한 일인지 가려 결과가 한 번 부른 것과 같게 만든다(예: 알림 = biz_key 고유 행 · 투영 = 판 비교 upsert).
//   ‘정확히 한 번’은 보장하지 않는다 — ‘적어도 한 번 + 멱등 처리기’가 계약이다. 쓰는 쪽 중복 억제는 writeOutbox(biz_key 고유 — 두 번째는 written: false).
import type pg from 'pg';
import { defineJob, type JobDefinition } from './registry.js';

export const OUTBOX_DISPATCH = 'outbox.dispatch';
/** 깨우기 예약 — 1분마다(UTC) */
export const OUTBOX_DISPATCH_CRON = '* * * * *';

/** @neodb/domain OUTBOX_MAX_ATTEMPTS · OUTBOX_RETRY_* · OUTBOX_TOPICS와 같은 값(worker는 domain에 의존하지 않는다 — 같음은 시험이 확인) */
export const OUTBOX_LIMITS = Object.freeze({
  maxAttempts: 5,
  retryBaseSec: 30,
  retryMaxSec: 3600,
  topics: ['appr.notify', 'dict.applied', 'intake.read', 'model.work', 'model.restore_all', 'job.done', 'auth.break_glass', 'org.admin_request', 'model.lib_changed', 'ops.alert'] as const,
  /** 한 번에 가져올 행 */
  batch: 50,
});

/**
 * 처리기가 아직 없는 topic(T-P4-301이 목록에 더함 — 비상 로그인 공지 = T-P4-302, 확인 요청 메일 = T-P4-303이 처리기를 단다).
 * 처리기가 넘겨지지 않으면 가져오지 않고 그대로 둔다 — 전달 표시(공지 · 메일 유실)도 실패 처리(시도 수 소모)도 하지 않고, 처리기가 생긴 뒤 전달이 가져간다.
 */
export const OUTBOX_HELD_TOPICS = Object.freeze(['auth.break_glass', 'org.admin_request'] as const);

export const outboxNextDelaySec = (attempts: number): number =>
  Math.min(OUTBOX_LIMITS.retryMaxSec, OUTBOX_LIMITS.retryBaseSec * 2 ** Math.max(0, attempts - 1));

export interface OutboxEvent {
  id: number;
  bizKey: string;
  topic: string;
  payload: Record<string, unknown>;
  /** 이번이 몇 번째 시도인가(1부터) */
  attempt: number;
}

/**
 * topic 처리기 — 멱등이어야 한다(F-338): 같은 biz_key로 다시 불려도 결과가 한 번과 같아야 한다(파일 머리 ‘처리기 계약’).
 * 던지면 그 행만 재시도(시도 수 · 다음 시도 시각), 상한을 넘으면 실패 목록.
 */
export type OutboxHandler = (e: OutboxEvent, ctx: { signal?: AbortSignal }) => Promise<void>;
export type OutboxHandlers = Partial<Record<(typeof OUTBOX_LIMITS.topics)[number], OutboxHandler>>;

/** 제품 topic 처리기 기본값 — 비어 있다. 제품 등록표(jobs/index.ts)가 intake.read(T-P2-302) · dict.applied · appr.notify(T-P2-502 판정 훑기 깨우기 · 사전 신청 전이 stale + T-P3-702 알림) · model.work · model.restore_all · job.done(T-P3-702 알림)을 넘긴다 */
export const PRODUCTION_OUTBOX_HANDLERS: OutboxHandlers = Object.freeze({});

export interface DispatchResult {
  delivered: number;
  retried: number;
  failed: number;
}

type Queryable = Pick<pg.Pool, 'connect'>;

const PICK_SQL = `SELECT id, biz_key, topic, payload, attempts FROM outbox.events
  WHERE delivered_at IS NULL AND failed_at IS NULL AND available_at <= now() AND NOT (topic = ANY($2::text[]))
  ORDER BY available_at, id LIMIT $1 FOR UPDATE SKIP LOCKED`;

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 2000);

/**
 * 한 묶음 전달 — 트랜잭션 하나에서 행을 잠그고(다른 전달은 건너뜀) 처리기를 부른 뒤 결과를 적는다.
 * 중단 신호가 오면 남은 행은 그대로 둔다(다음 전달이 가져간다).
 */
export async function dispatchOutbox(pool: Queryable, opts: { handlers: OutboxHandlers; batch?: number; signal?: AbortSignal }): Promise<DispatchResult> {
  const out: DispatchResult = { delivered: 0, retried: 0, failed: 0 };
  const c = await pool.connect();
  const held = OUTBOX_HELD_TOPICS.filter((t) => !(opts.handlers as Record<string, OutboxHandler | undefined>)[t]);
  try {
    await c.query('BEGIN');
    const { rows } = await c.query<{ id: string; biz_key: string; topic: string; payload: Record<string, unknown>; attempts: number }>(PICK_SQL, [opts.batch ?? OUTBOX_LIMITS.batch, held]);
    for (const r of rows) {
      if (opts.signal?.aborted) break;
      const attempt = r.attempts + 1;
      const h = (opts.handlers as Record<string, OutboxHandler | undefined>)[r.topic];
      try {
        if (h) await h({ id: Number(r.id), bizKey: r.biz_key, topic: r.topic, payload: r.payload, attempt }, { signal: opts.signal });
        await c.query('UPDATE outbox.events SET delivered_at = now(), attempts = $2, last_error = NULL WHERE id = $1', [r.id, attempt]);
        out.delivered += 1;
      } catch (e) {
        const stop = attempt >= OUTBOX_LIMITS.maxAttempts;
        await c.query(
          `UPDATE outbox.events SET attempts = $2, last_error = $3,
             available_at = now() + make_interval(secs => $4), failed_at = CASE WHEN $5 THEN now() ELSE NULL END WHERE id = $1`,
          [r.id, attempt, errText(e), outboxNextDelaySec(attempt), stop],
        );
        if (stop) out.failed += 1;
        else out.retried += 1;
      }
    }
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** 작업 정의 — 풀은 부를 때 얻는다(제품: DATABASE_URL 앱 계정 풀, 시험: 주입) */
export function createOutboxDispatchJob(getPool: () => Queryable, handlers: OutboxHandlers = PRODUCTION_OUTBOX_HANDLERS): JobDefinition<{ batch?: number }> {
  return defineJob<{ batch?: number }>({
    name: OUTBOX_DISPATCH,
    timeoutSec: 120,
    retry: { limit: 3, delaySec: 10, backoff: true },
    cron: OUTBOX_DISPATCH_CRON,
    handler: async (data, ctx) => {
      await dispatchOutbox(getPool(), { handlers, ...(data?.batch ? { batch: data.batch } : {}), signal: ctx.signal });
    },
  });
}
