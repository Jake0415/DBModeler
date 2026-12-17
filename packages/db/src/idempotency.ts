import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray, lte, or, sql } from 'drizzle-orm';
import type { DbTx } from './audit.js';
import type { Db } from './index.js';
import { IDEMPOTENCY_KEY_MAX, idempotencyKeys } from './schema-api.js';

/**
 * 공용 멱등 키 저장(T-P2-011 · F-324 · F-318, 05 §1 ‘재시도 한 번만’ · D-034 문제 1).
 *
 * 흐름: claimIdempotency(처리 중 행 차지 — 차지마다 고유 토큰) → 업무 실행(그동안 touchIdempotency 하트비트) →
 *       성공이면 completeIdempotency(응답 저장) · 실패면 releaseIdempotency(행 지움). 끝남 · 해제 · 하트비트는 **토큰이 같을 때만**(TP2011-02).
 *
 * 실행 중 보호(TP2011-02): 처리 중 요청은 staleMs의 1/3마다 claimed_at을 갱신한다(하트비트). 살아 있는 요청의 행은 아무리 오래 걸려도
 * 다시 차지되지 않고, 프로세스가 죽어 하트비트가 끊긴 행만 staleMs 뒤 다시 차지된다. 다시 차지하면 토큰이 바뀌므로, 늦게 끝난 옛 요청의
 * 끝남 · 해제는 새 요청 행을 바꾸지 못한다(같은 지문이어도). STALE을 업무 최대 실행 시간보다 길게 잡는 방식은 최대 실행 시간을 정할 수 없어(DDL · 대량 작업) 쓰지 않았다.
 *
 * 트랜잭션 한계 — 차지 · 끝남 기록은 업무 트랜잭션과 **따로**다(업무 트랜잭션은 각 서비스가 가진다 — §13.5 트랜잭션 주인).
 *  - 차지는 짧은 자기 트랜잭션에서 커밋한다: 같은 키 동시 요청은 기본 키 고유로 하나만 차지하고 나머지는 처리 중(in_progress)을 받는다.
 *  - 업무 커밋 뒤 · 끝남 기록 전에 프로세스가 죽으면 행이 처리 중으로 남는다 → staleMs(설정값)가 지나면 다음 재시도가 다시 차지해 업무를 한 번 더 실행한다.
 *    그때 중복 생성은 업무 고유 제약(시스템 코드 · 이름, 영역 이름 등)이 409 CONFLICT_DUPLICATE로 막는다(D-034 — 키 시설 이전과 같은 안전망).
 *  - completeIdempotency는 Db · DbTx를 모두 받는다 — 응답을 트랜잭션 안에서 만들 수 있는 서비스는 업무 트랜잭션 핸들로 불러 같은 커밋에 넣을 수 있다.
 */

export type IdempotencyDb = Db | DbTx;

/** 보이는 ASCII(0x21 ~ 0x7E)와 빈칸 — 헤더 값으로 오갈 수 있는 글자 */
const KEY_RE = /^[\x20-\x7e]+$/;

/** 키 꼴 — 1 ~ 128자(계약 maxLength) · 보이는 ASCII · 빈칸만은 아님. @neodb/domain isIdempotencyKey(collab 내부 RPC)와 같은 규칙 — 같음은 시험이 확인(F-484, worktree 접합 때문에 import 없이) */
export function isValidIdempotencyKey(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= IDEMPOTENCY_KEY_MAX && KEY_RE.test(v) && v.trim() !== '';
}

/** 키 순서를 맞춘 JSON — 객체 키는 글자 순, 배열 순서는 그대로, undefined 칸은 JSON.stringify처럼 뺀다. 본문 없음(undefined)은 빈 글자 */
export function canonicalJson(v: unknown): string {
  if (v === undefined) return '';
  return JSON.stringify(sortDeep(v));
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object' && !(v instanceof Date)) {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => [k, sortDeep(o[k])]));
  }
  return v;
}

/** 쿼리 정규화 — 매개변수를 (이름, 값) 순으로 정렬해 다시 인코딩. 앞의 ?는 무시, 없음 · 빈 쿼리는 빈 글자(TP2011-03) */
export function canonicalQuery(q: string | undefined): string {
  if (!q) return '';
  const params = [...new URLSearchParams(q.startsWith('?') ? q.slice(1) : q)];
  params.sort(([ak, av], [bk, bv]) => (ak < bk ? -1 : ak > bk ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  return new URLSearchParams(params).toString();
}

/** 요청 지문 — SHA-256(대문자 메서드 + 경로 + 정규화한 쿼리 + 정규화한 본문) 16진 64자. 쿼리가 다르면 다른 요청(동작을 바꿀 수 있다) */
export function requestFingerprint(r: { method: string; path: string; query?: string; body: unknown }): string {
  return createHash('sha256').update(`${r.method.toUpperCase()}\n${r.path}\n${canonicalQuery(r.query)}\n${canonicalJson(r.body)}`).digest('hex');
}

export interface ExistingKeyRow {
  fingerprint: string;
  state: 'processing' | 'done';
  claimedAt: Date;
  expiresAt: Date;
}

/**
 * 이미 행이 있을 때의 판정(순수):
 * 만료 → takeover(새 요청으로) · 끝남 + 같은 지문 → replay · 끝남 + 다른 지문 → conflict ·
 * 처리 중이 staleMs 이상 → takeover · 그 밖의 처리 중 → in_progress(지문이 달라도 — 충돌 판정은 저장된 성공만 기준).
 */
export function decideClaim(row: ExistingKeyRow, o: { fingerprint: string; now: Date; staleMs: number }): 'replay' | 'conflict' | 'in_progress' | 'takeover' {
  const now = o.now.getTime();
  const stale = now - row.claimedAt.getTime() >= o.staleMs;
  // F-352: 처리 중 행은 만료됐어도 하트비트가 살아 있으면(staleMs 안) 다시 차지하지 않는다 — TTL보다 오래 걸리는 업무를 두 번 실행하지 않게
  if (row.expiresAt.getTime() <= now) return row.state === 'processing' && !stale ? 'in_progress' : 'takeover';
  if (row.state === 'done') return row.fingerprint === o.fingerprint ? 'replay' : 'conflict';
  return stale ? 'takeover' : 'in_progress';
}

export interface IdempotencyScope {
  userId: string;
  operationId: string;
  key: string;
}

export interface ClaimInput extends IdempotencyScope {
  fingerprint: string;
  /** 키 보관 기간(ms) — 05 §1 ‘BE 설정값’(기본 24시간) */
  ttlMs: number;
  /** 하트비트가 이만큼 끊긴 처리 중 행을 다시 차지할 수 있다(ms) */
  staleMs: number;
}

export interface StoredResponse {
  status: number;
  body: unknown;
  headers: Record<string, string>;
}

export type ClaimResult =
  /** token — 이 차지의 고유 토큰. 끝남 · 해제 · 하트비트에 그대로 넘긴다 */
  | { kind: 'new'; token: string }
  | { kind: 'replay'; response: StoredResponse }
  | { kind: 'conflict' }
  | { kind: 'in_progress' };

const scopeWhere = (s: IdempotencyScope) =>
  and(eq(idempotencyKeys.userId, s.userId), eq(idempotencyKeys.operationId, s.operationId), eq(idempotencyKeys.key, s.key));
/** 그 차지(토큰)의 처리 중 행만 */
const ownWhere = (s: IdempotencyScope & { token: string }) =>
  and(scopeWhere(s), eq(idempotencyKeys.claimToken, s.token), eq(idempotencyKeys.state, 'processing'));

/** 차지 한 번 — 토큰을 넘겨 끝남 · 해제 · 하트비트를 그 차지에만 */
export type OwnedClaim = IdempotencyScope & { token: string };

/**
 * 키 차지 — 없으면 처리 중 행을 넣고 new. 있으면 행을 잠그고(FOR UPDATE) decideClaim으로 판정한다.
 * 시각은 DB now() 하나로 판정한다(프로세스마다 시계가 달라도 같은 결과).
 */
export async function claimIdempotency(db: IdempotencyDb, c: ClaimInput): Promise<ClaimResult> {
  const token = randomUUID();
  return db.transaction(async (tx) => {
    const ttl = sql`now() + ${`${Math.max(0, Math.floor(c.ttlMs))} milliseconds`}::interval`;
    const inserted = await tx
      .insert(idempotencyKeys)
      .values({ userId: c.userId, operationId: c.operationId, key: c.key, fingerprint: c.fingerprint, claimToken: token, state: 'processing', expiresAt: ttl })
      .onConflictDoNothing()
      .returning({ key: idempotencyKeys.key });
    if (inserted.length) return { kind: 'new', token };

    const [row] = await tx
      .select({
        fingerprint: idempotencyKeys.fingerprint, state: idempotencyKeys.state, claimedAt: idempotencyKeys.claimedAt, expiresAt: idempotencyKeys.expiresAt,
        respStatus: idempotencyKeys.respStatus, respBody: idempotencyKeys.respBody, respHeaders: idempotencyKeys.respHeaders,
        now: sql<Date>`now()`.mapWith((v: string | Date) => new Date(v)),
      })
      .from(idempotencyKeys)
      .where(scopeWhere(c))
      .for('update');
    // 차지와 읽기 사이에 만료 정리가 지웠다 — 한 번 더 넣는다(이번엔 없을 때만 들어간다)
    if (!row) {
      const again = await tx
        .insert(idempotencyKeys)
        .values({ userId: c.userId, operationId: c.operationId, key: c.key, fingerprint: c.fingerprint, claimToken: token, state: 'processing', expiresAt: ttl })
        .onConflictDoNothing()
        .returning({ key: idempotencyKeys.key });
      return again.length ? { kind: 'new', token } : { kind: 'in_progress' };
    }

    const d = decideClaim(row, { fingerprint: c.fingerprint, now: row.now, staleMs: c.staleMs });
    if (d === 'replay') return { kind: 'replay', response: { status: row.respStatus ?? 200, body: row.respBody ?? null, headers: row.respHeaders ?? {} } };
    if (d === 'conflict' || d === 'in_progress') return { kind: d };
    await tx
      .update(idempotencyKeys)
      .set({ fingerprint: c.fingerprint, claimToken: token, state: 'processing', respStatus: null, respBody: null, respHeaders: null, createdAt: sql`now()`, claimedAt: sql`now()`, expiresAt: ttl })
      .where(scopeWhere(c));
    return { kind: 'new', token };
  });
}

/**
 * 끝남 기록 — 차지한 그 요청(같은 토큰 · 처리 중)일 때만 응답을 저장한다. 저장했으면 true.
 * false = 그 사이 다른 요청이 오래된 행을 다시 차지했거나(토큰이 바뀜) 정리됨 — 응답은 그대로 돌려주되 저장은 하지 않는다.
 */
export async function completeIdempotency(db: IdempotencyDb, s: OwnedClaim & { response: StoredResponse }): Promise<boolean> {
  const rows = await db
    .update(idempotencyKeys)
    .set({ state: 'done', respStatus: s.response.status, respBody: s.response.body ?? null, respHeaders: s.response.headers })
    .where(ownWhere(s))
    .returning({ key: idempotencyKeys.key });
  return rows.length > 0;
}

/** 실패한 요청의 처리 중 행 지우기(같은 토큰만) — 실패 응답은 저장하지 않는다(같은 키로 다시 시도할 수 있게). 지웠으면 true */
export async function releaseIdempotency(db: IdempotencyDb, s: OwnedClaim): Promise<boolean> {
  const rows = await db.delete(idempotencyKeys).where(ownWhere(s)).returning({ key: idempotencyKeys.key });
  return rows.length > 0;
}

/** 하트비트 — 처리 중인 그 차지(같은 토큰)의 claimed_at을 DB now()로. 갱신했으면 true(false = 다시 차지됐거나 끝남 · 정리됨) */
export async function touchIdempotency(db: IdempotencyDb, s: OwnedClaim): Promise<boolean> {
  const rows = await db.update(idempotencyKeys).set({ claimedAt: sql`now()` }).where(ownWhere(s)).returning({ key: idempotencyKeys.key });
  return rows.length > 0;
}

/**
 * 만료 행 정리 — 한 번에 limit개까지(긴 잠금 없이 여러 번 나눠). 지운 수.
 * F-352: o.staleMs를 주면 처리 중 행은 만료 + 하트비트도 staleMs 이상 끊긴 것만 지운다(살아 있는 오래 걸리는 업무의 행을 지워
 * 같은 키 재시도가 업무를 한 번 더 실행하지 않게 — decideClaim과 같은 판정). 하트비트가 끊긴 처리 중 행(프로세스가 죽음)은 만료 뒤 정리된다.
 * TP6103-01: staleMs를 주지 않으면 만료된 끝난(done) 행만 지운다 — 처리 중 행은 하트비트 판정 없이 지우지 않는다(정리 주기 호출은
 * 차지 판정과 같은 staleMs를 넘겨야 죽은 처리 중 행도 정리된다).
 */
export async function purgeExpiredIdempotency(db: IdempotencyDb, limit = 1_000, o: { staleMs?: number } = {}): Promise<number> {
  const expired = lte(idempotencyKeys.expiresAt, sql`now()`);
  const done = eq(idempotencyKeys.state, 'done');
  const cond = o.staleMs === undefined
    ? and(expired, done)
    : and(expired, or(done, lte(idempotencyKeys.claimedAt, sql`now() - ${`${Math.max(0, Math.floor(o.staleMs))} milliseconds`}::interval`)));
  const victims = db
    .select({ ctid: sql`ctid` })
    .from(idempotencyKeys)
    .where(cond)
    .limit(limit);
  const rows = await db
    .delete(idempotencyKeys)
    .where(and(inArray(sql`ctid`, victims), cond))
    .returning({ key: idempotencyKeys.key });
  return rows.length;
}
