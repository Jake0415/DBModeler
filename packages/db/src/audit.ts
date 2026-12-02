import { sql } from 'drizzle-orm';
import type { Db } from './index.js';
import { auditEvents, type AuditJson, type AuditJsonObject } from './schema.js';

/**
 * 업무 변경을 커밋하는 Drizzle 트랜잭션 핸들(`db.transaction(async (tx) => …)`의 tx · 저장점 tx 포함).
 * 루트 DB(Db)는 이 타입이 아니다(rollback 등이 없다) — 감사가 업무 변경과 따로 커밋되지 않게 insertAudit가 이것만 받는다.
 */
export type DbTx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * 감사 쓰기 입력 — @neodb/domain AuditWriteInput과 같은 모양(구조 타입이라 AuditWriteInput을 그대로 넘긴다).
 * domain에서 import하지 않는 까닭: 작업 worktree의 @neodb/* 는 main 체크아웃을 가리켜 새 타입이 보이지 않는다.
 * 둘이 어긋나지 않는지는 packages/db/test/audit.test.ts가 확인한다.
 */
export interface AuditRowInput {
  act: string;
  target?: string;
  why?: string;
  kind?: 'admin' | 'work';
  result?: 'ok' | 'denied' | 'failed';
  actor: { id: string; name: string } | null;
  for?: string | null;
  sysCode?: string | null;
  ip?: string | null;
  before?: AuditJsonObject | null;
  after?: AuditJsonObject | null;
}

/**
 * 감사 표 도우미 — 월 파티션 이름 · 범위 계산, 파티션 미리 만들기, 입력 → 행 (T-P1-03b)
 *
 * 파티션 정책
 * - 월 단위 범위 파티션, 경계는 **UTC** 달 1일 00:00(끝은 열린 범위). 이름 `events_yYYYYmMM`.
 *   SQL 함수 `audit.ensure_events_partition` (마이그레이션 0001)과 같은 계산이다 — 통합 시험이 둘을 대조한다.
 * - **기본(DEFAULT) 파티션은 두지 않는다** — 파티션이 없는 달의 행 쓰기는 실패한다. 근거:
 *   1) 감사는 업무 변경과 같은 트랜잭션이라 쓰기 실패는 업무 실패로 드러난다(조용히 다른 곳에 쌓이지 않는다).
 *   2) 기본 파티션에 행이 쌓이면 뒤늦게 그 달 파티션을 만들 때 기본 파티션 전체를 검사하고, 겹치는 행이 있으면
 *      만들기 자체가 실패한다 — 옮기는 작업이 필요해져 '추가만' 운영이 복잡해진다.
 *   3) 5년 보관 뒤 정리를 달 단위 파티션 떼기(DETACH)로 할 수 있게 모든 행이 제 달 파티션에 있어야 한다.
 *   대신 다음 달 파티션을 항상 미리 만든다(마이그레이션 · 앱 시작 · 주기 확인 — 시작 · 주기 호출은 BE 몫).
 */

/** 이번 달 말고 앞으로 미리 만들어 둘 개월 수 */
export const AUDIT_PARTITION_AHEAD_MONTHS = 1;

export interface AuditPartition {
  /** 파티션 표 이름(스키마 audit) */
  name: string;
  /** 시작(포함) — ISO UTC */
  from: string;
  /** 끝(제외) — ISO UTC */
  to: string;
}

function monthPartition(year: number, month0: number): AuditPartition {
  const from = new Date(Date.UTC(year, month0, 1));
  const to = new Date(Date.UTC(year, month0 + 1, 1));
  const y = from.getUTCFullYear();
  const m = String(from.getUTCMonth() + 1).padStart(2, '0');
  return { name: `events_y${y}m${m}`, from: from.toISOString(), to: to.toISOString() };
}

/** 그 시각이 들어가는 파티션 */
export function auditPartitionFor(at: Date): AuditPartition {
  if (Number.isNaN(at.getTime())) throw new RangeError('감사 파티션: 날짜가 올바르지 않습니다');
  return monthPartition(at.getUTCFullYear(), at.getUTCMonth());
}

/** 이번 달부터 ahead달 뒤까지 있어야 할 파티션 */
export function auditPartitionsToEnsure(now: Date, ahead = AUDIT_PARTITION_AHEAD_MONTHS): AuditPartition[] {
  if (!Number.isInteger(ahead) || ahead < 0) throw new RangeError('감사 파티션: 앞선 개월 수는 0 이상의 정수여야 합니다');
  const first = auditPartitionFor(now);
  const base = new Date(first.from);
  return Array.from({ length: ahead + 1 }, (_, i) => monthPartition(base.getUTCFullYear(), base.getUTCMonth() + i));
}

/**
 * 이번 달 + 다음 달 파티션을 만든다(이미 있으면 아무것도 안 함 — 여러 번 · 여러 프로세스가 동시에 불러도 안전).
 * 반환: 새로 만든 파티션 이름. 앱 시작 때와 주기적으로 부른다(BE 몫).
 */
export async function ensureAuditPartitions(
  db: Pick<Db, 'execute'>,
  now: Date = new Date(),
  ahead = AUDIT_PARTITION_AHEAD_MONTHS,
): Promise<string[]> {
  auditPartitionsToEnsure(now, ahead); // 입력 검사
  const res = await db.execute<{ name: string }>(
    sql`select audit.ensure_events_partitions(${now.toISOString()}::timestamptz, ${ahead}::int) as name`,
  );
  return res.rows.map((r) => r.name);
}

/**
 * 저장 경계의 민감 칸 가림 — @neodb/domain AUDIT_REDACTED · AUDIT_REDACT_KEYS · isAuditSecretKey · auditRedact와 같은 규칙.
 * domain에서 import하지 않는 까닭은 AuditRowInput과 같다. 둘이 같은지는 packages/db/test/audit.test.ts가 확인한다.
 * auditDiff를 거치지 않은 직접 입력도 여기서 가려진다(깊이 상관없이 · 배열 안 객체 포함).
 */
export const AUDIT_REDACTED = '(가림)';
export const AUDIT_SECRET_KEYS: readonly string[] = ['pwHash', 'password', 'passwordHash', 'token', 'secret'];
const normKey = (k: string) => k.toLowerCase().replace(/[_-]/g, '');
const SECRET_SUFFIXES = AUDIT_SECRET_KEYS.map(normKey);

/** 감사에 값을 남기지 않을 키인가 — 소문자로 바꾸고 `_` · `-`를 뺀 키가 목록과 같거나 그것으로 끝나면 */
export function isAuditSecretKey(key: string): boolean {
  const k = normKey(key);
  return k.length > 0 && SECRET_SUFFIXES.some((s) => k.endsWith(s));
}

/** 민감 칸 값을 AUDIT_REDACTED로 바꾼 사본(깊이 상관없이). 입력은 바꾸지 않는다 */
export function redactAuditJson(v: AuditJsonObject): AuditJsonObject;
export function redactAuditJson(v: AuditJson): AuditJson;
export function redactAuditJson(v: AuditJson): AuditJson {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map((x) => redactAuditJson(x));
  const out: AuditJsonObject = {};
  for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = isAuditSecretKey(k) ? AUDIT_REDACTED : redactAuditJson(x);
  return out;
}

/** 감사 입력(@neodb/domain AuditWriteInput = AuditRowInput) → audit.events 행. 빈 칸은 기본값으로, 전후 값은 민감 칸을 가려서 */
export function auditRow(input: AuditRowInput): typeof auditEvents.$inferInsert {
  return {
    act: input.act,
    target: input.target ?? '',
    why: input.why ?? '',
    kind: input.kind ?? 'work',
    result: input.result ?? 'ok',
    actorId: input.actor?.id ?? null,
    actorName: input.actor?.name ?? null,
    forId: input.for ?? null,
    sysCode: input.sysCode ?? null,
    ip: input.ip ?? null,
    before: input.before ? redactAuditJson(input.before) : null,
    after: input.after ? redactAuditJson(input.after) : null,
  };
}

/**
 * 감사 한 행 쓰기 — tx는 업무 변경을 커밋하는 트랜잭션 핸들(DbTx — 루트 DB는 타입 오류, 기본값 없음, @neodb/domain AUDIT_TX_RULE).
 * 거부 · 실패를 롤백 뒤에 따로 남길 때(AUDIT_TX_RULE 'own')도 짧은 자체 트랜잭션을 열어 그 tx를 넘긴다.
 * BE AuditService.write(tx, input)가 이것을 부른다.
 */
export async function insertAudit(tx: DbTx, input: AuditRowInput): Promise<void> {
  await tx.insert(auditEvents).values(auditRow(input));
}
