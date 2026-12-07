import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgSchema, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * api 스키마 — 업무 모듈이 아닌 API 공용 시설(T-P2-011). 지금은 멱등 키(Idempotency-Key) 표 하나.
 * 업무 표와 나누는 이유: 어느 모듈의 생성 POST든 같은 표를 쓰고(05 §1 ‘재시도 한 번만’), 권한(앱 계정의 만료 행 DELETE)을 업무 표와 따로 준다.
 * SQL로만 만드는 것(마이그레이션 0006 끝): 스키마 권한(neodb_app SELECT · INSERT · UPDATE · DELETE, 읽기 전용 · 백업 계정은 없음 — 응답 본문을 담는다).
 */
export const api = pgSchema('api');

export const IDEMPOTENCY_STATES_DB = ['processing', 'done'] as const;
/** 키 최대 길이 — 계약 #/components/parameters/IdempotencyKey maxLength(05 §1) */
export const IDEMPOTENCY_KEY_MAX = 128;

/**
 * 멱등 키 — 범위(사용자 id + operationId) 안에서 키 하나에 행 하나.
 * - processing: 첫 요청이 처리 중(차지함 · claim_token). 처리 중 요청은 claimed_at을 주기적으로 갱신한다(하트비트) —
 *   갱신이 설정값만큼 끊기면(프로세스가 죽은 경우) 다른 요청이 새 토큰으로 다시 차지할 수 있다.
 * - done: 첫 성공 응답(상태 코드 · 본문 · 다시 줄 머리)을 저장 — 같은 키 + 같은 지문이면 그대로 다시 준다.
 * 실패 응답은 저장하지 않는다(행을 지워 다시 시도할 수 있게). expires_at이 지나면 같은 키를 새 요청으로 쓸 수 있고, 훑기가 지운다.
 * user_id는 iam.users 외래 키를 걸지 않는다 — 계정을 지워도 만료 정리만 하면 되는 임시 행이다.
 */
export const idempotencyKeys = api.table(
  'idempotency_keys',
  {
    userId: text('user_id').notNull(),
    operationId: text('operation_id').notNull(),
    key: text('key').notNull(),
    /** 요청 지문 — SHA-256(메서드 + 경로 + 키 순서를 맞춘 본문) 16진 64자 */
    fingerprint: text('fingerprint').notNull(),
    /** 차지마다 새로 만드는 고유 토큰(UUID) — 끝남 · 해제 · 하트비트는 이 값이 같을 때만(TP2011-02: 다시 차지된 뒤 옛 요청의 늦은 완료 무효화) */
    claimToken: text('claim_token').notNull(),
    state: text('state', { enum: IDEMPOTENCY_STATES_DB }).notNull().default('processing'),
    respStatus: integer('resp_status'),
    respBody: jsonb('resp_body'),
    /** 다시 줄 응답 머리(location · etag만) */
    respHeaders: jsonb('resp_headers').$type<Record<string, string>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** 마지막으로 차지 · 하트비트한 때 — 처리 중 행이 오래됐는지 판정 */
    claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ name: 'idempotency_keys_pkey', columns: [t.userId, t.operationId, t.key] }),
    index('idempotency_keys_expires_idx').on(t.expiresAt),
    check('idempotency_keys_key_len', sql`char_length(${t.key}) between 1 and ${sql.raw(String(IDEMPOTENCY_KEY_MAX))}`),
    check('idempotency_keys_state', sql`${t.state} in ('processing', 'done')`),
    check('idempotency_keys_done_resp', sql`${t.state} <> 'done' or ${t.respStatus} is not null`),
  ],
);
