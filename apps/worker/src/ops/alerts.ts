// SC-OPS 알림 전이(T-P6-201, 04 §8.7) — 점검 결과 한 건 → ops.checks(fail_streak) 저장 + ops.alerts 조건부 갱신 + 알림 outbox, 한 트랜잭션.
// 계획(planAlert)은 순수 함수(rules opsAlertStep 그대로), 실행(applyCheckResult)은 운영 쓰기 역할(neodb_ops_worker) 연결에서만 돈다.
//
// rev: 화면 [확인](If-Match)이 5분마다 깨지지 않게 상태가 바뀌는 사건(열림 · 수준 상승 · 재통지 · 해결)에만 올린다. 이어지는 주의 · 장애는 횟수 · 마지막 시각만.
// 알림 outbox(topic ops.alert): 계약(T-P6-103 — OUTBOX_TOPICS_DB · ops_worker outbox INSERT)이 들어오기 전에는 쓰지 않는다(켜는 자리 — opsAlertTopicReady).
//   업무 키 = ops:<발생 id>:<사건>:<회차>(회차 = 사건 시각 — 재통지마다 다르다). 받는 사람은 전달 때 다시 검사(notify.ts — rules opsRecipients).
import { sql } from 'drizzle-orm';
import { schema, writeOutbox, type Db, type DbTx, type OutboxWriteInput } from '@neodb/db';
import { OPS_ALERT_KEYS, opsAlertBizKey as domainOpsAlertBizKey, type OpsAlertLevel, type Role } from '@neodb/domain';
import { opsAlertStep, type OpsAlertEvent } from '@neodb/rules';
import type { OpsCheckResult } from './checks.js';

export const OPS_ALERT_TOPIC = 'ops.alert';

export interface OpenAlertRow { id: string; level: OpsAlertLevel; okStreak: number; notifiedAt: string; acked: boolean; count: number; rev: number }
export type AlertPlan =
  | { kind: 'none' }
  | { kind: 'open'; level: OpsAlertLevel; what: string; to: Role[] }
  | { kind: 'raise'; id: string; rev: number; what: string; to: Role[]; okStreak: number; notifiedAt: string; bad: true; bump: true }
  | { kind: 'renotify'; id: string; rev: number; okStreak: number; notifiedAt: string; bad: true; bump: true }
  | { kind: 'touch'; id: string; rev: number; okStreak: number; notifiedAt?: undefined; bad: boolean; bump: false }
  | { kind: 'resolve'; id: string; rev: number };

const NONE = { kind: 'none' } as const;

/** 전이 계획 — r.mode가 write가 아니면(읽기 실패 · 출처 없음) 아무것도 바꾸지 않는다. 표시 전용 키는 연속 수 0 · 알림 없음 */
export function planAlert(r: OpsCheckResult, check: { failStreak: number }, open: OpenAlertRow | null, to: Role[], now: Date): { failStreak: number; event: OpsAlertEvent | null; plan: AlertPlan } {
  if (r.mode !== 'write') return { failStreak: check.failStreak, event: null, plan: NONE };
  if (!OPS_ALERT_KEYS.includes(r.key) && !r.key.startsWith('jobs.')) return { failStreak: 0, event: null, plan: NONE };
  const track = { open: open ? { level: open.level, okStreak: open.okStreak, notifiedAt: open.notifiedAt, acked: open.acked } : null, failStreak: check.failStreak };
  const { next, event } = opsAlertStep(track, r.input, now);
  if (next === track) return { failStreak: check.failStreak, event: null, plan: NONE }; // stale · unk — 그대로
  const at = now.toISOString();
  const what = r.what ?? r.key;
  if (event === 'open') return { failStreak: next.failStreak, event, plan: { kind: 'open', level: next.open!.level, what, to } };
  if (!open) return { failStreak: next.failStreak, event: null, plan: NONE };
  if (event === 'resolve') return { failStreak: next.failStreak, event, plan: { kind: 'resolve', id: open.id, rev: open.rev } };
  const okStreak = next.open!.okStreak;
  if (event === 'raise') return { failStreak: next.failStreak, event, plan: { kind: 'raise', id: open.id, rev: open.rev, what, to, okStreak, notifiedAt: at, bad: true, bump: true } };
  if (event === 'renotify') return { failStreak: next.failStreak, event, plan: { kind: 'renotify', id: open.id, rev: open.rev, okStreak, notifiedAt: at, bad: true, bump: true } };
  return { failStreak: next.failStreak, event: null, plan: { kind: 'touch', id: open.id, rev: open.rev, okStreak, bad: r.input === 'warn' || r.input === 'fail', bump: false } };
}

/** round = 같은 사건의 회차(1 이상 정수) — 재통지 · 수준 상승은 바뀐 뒤 rev(사건마다 오른다), 열림 · 해결은 1, 인계(handover)는 점검 칸 번호 */
export interface OpsAlertOutboxEvent { alertId: string; event: OpsAlertEvent | 'handover'; key: string; level: OpsAlertLevel; round: number }
/** 업무 키 — 계약 T-P6-103 domain opsAlertBizKey(`ops:<발생 id>:<사건>:<회차>`) 그대로 */
export const opsAlertBizKey = (e: Pick<OpsAlertOutboxEvent, 'alertId' | 'event' | 'round'>) => domainOpsAlertBizKey(e.alertId, e.event, e.round);
/** 계약에 토픽이 있는가(T-P6-103이 OUTBOX_TOPICS_DB에 더하면 켜진다) */
export const opsAlertTopicReady = (): boolean => (schema.OUTBOX_TOPICS_DB as readonly string[]).includes(OPS_ALERT_TOPIC);

export interface OutboxPort { ready: () => boolean; write: (tx: DbTx, e: OutboxWriteInput) => Promise<{ written: boolean }> }
const DEFAULT_OUTBOX: OutboxPort = { ready: opsAlertTopicReady, write: writeOutbox };

/** 알림 outbox 한 줄 — 토픽이 아직 없으면 쓰지 않고 false */
export async function writeOpsAlertOutbox(tx: DbTx, e: OpsAlertOutboxEvent, port: OutboxPort = DEFAULT_OUTBOX): Promise<boolean> {
  if (!port.ready()) return false;
  // 본문 = 계약 T-P6-103 OpsAlertOutboxPayload { alertId, event, key, level } — 회차는 업무 키에만
  const r = await port.write(tx, { bizKey: opsAlertBizKey(e), topic: OPS_ALERT_TOPIC as OutboxWriteInput['topic'], payload: { alertId: e.alertId, event: e.event, key: e.key, level: e.level } });
  return r.written;
}

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

/**
 * 점검 결과 한 건 실행 — 운영 쓰기 역할 연결(opsDb). 행 잠금(점검 → 열린 알림) → 계획 → 점검 행 저장 → 알림 갱신(rev 조건) → outbox.
 * to = 이 키 · 수준의 받는 사람 역할(rules opsRecipients — 앱 계정으로 미리 계산해 넘긴다, ops 역할은 iam을 읽지 못한다).
 * 돌려주는 값 = 사건(없으면 null) · outbox를 썼는가.
 */
export async function applyCheckResult(opsDb: Db, r: OpsCheckResult, toOf: (level: OpsAlertLevel) => Role[], now: Date, port: OutboxPort = DEFAULT_OUTBOX): Promise<{ event: OpsAlertEvent | null; alertId: string | null; outbox: boolean }> {
  if (r.mode === 'skip') return { event: null, alertId: null, outbox: false };
  return opsDb.transaction(async (tx) => {
    const ck = (await tx.execute(sql`select fail_streak from ops.checks where key = ${r.key} for update`)).rows[0] as Row | undefined;
    const ar = (await tx.execute(sql`select id, level, ok_streak, notified_at, acked_at, count, rev from ops.alerts where key = ${r.key} and state = 'open' for update`)).rows[0] as Row | undefined;
    const open: OpenAlertRow | null = ar
      ? { id: String(ar.id), level: ar.level as OpsAlertLevel, okStreak: Number(ar.ok_streak), notifiedAt: iso(ar.notified_at), acked: ar.acked_at != null, count: Number(ar.count), rev: Number(ar.rev) }
      : null;
    const p = planAlert(r, { failStreak: Number(ck?.fail_streak ?? 0) }, open, r.input === 'warn' || r.input === 'fail' ? toOf(r.input) : [], now);
    const value = JSON.stringify(r.value);
    if (r.mode === 'error') {
      // 읽기 실패 — 마지막으로 읽은 값 · 시각은 그대로, 표시만(처음이면 never)
      await tx.execute(sql`insert into ops.checks (key, level, value, message, measured_at, fail_streak, updated_at)
        values (${r.key}, 'unk', '{"readFailed": true, "never": true}'::jsonb, ${r.message}, ${now}, 0, ${now})
        on conflict (key) do update set level = 'unk', value = ops.checks.value || '{"readFailed": true}'::jsonb, updated_at = ${now}`);
      return { event: null, alertId: open?.id ?? null, outbox: false };
    }
    await tx.execute(sql`insert into ops.checks (key, level, value, message, measured_at, fail_streak, updated_at)
      values (${r.key}, ${r.level}, ${value}::jsonb, ${r.message}, ${r.measuredAt}, ${p.failStreak}, ${now})
      on conflict (key) do update set level = excluded.level, value = excluded.value, message = excluded.message, measured_at = excluded.measured_at,
        fail_streak = excluded.fail_streak, updated_at = excluded.updated_at`);
    const pl = p.plan;
    let alertId = open?.id ?? null;
    if (pl.kind === 'open') {
      const ins = await tx.execute(sql`insert into ops.alerts (key, level, what, to_roles, opened_at, last_at, notified_at)
        values (${r.key}, ${pl.level}, ${pl.what}, ${sql.raw(roleArray(pl.to))}, ${now}, ${now}, ${now}) returning id`);
      alertId = String((ins.rows[0] as Row).id);
    } else if (pl.kind === 'resolve') {
      await updated(tx.execute(sql`update ops.alerts set state = 'resolved', resolved_at = ${now}, last_at = greatest(last_at, ${now}), ok_streak = 0, rev = rev + 1
        where id = ${pl.id} and state = 'open' and rev = ${pl.rev}`), r.key);
    } else if (pl.kind === 'raise') {
      await updated(tx.execute(sql`update ops.alerts set level = 'fail', what = ${pl.what}, to_roles = ${sql.raw(roleArray(pl.to))}, last_at = ${now}, count = count + 1,
        notified_at = ${now}, ok_streak = 0, rev = rev + 1 where id = ${pl.id} and state = 'open' and rev = ${pl.rev}`), r.key);
    } else if (pl.kind === 'renotify') {
      await updated(tx.execute(sql`update ops.alerts set last_at = ${now}, count = count + 1, notified_at = ${now}, ok_streak = 0, rev = rev + 1
        where id = ${pl.id} and state = 'open' and rev = ${pl.rev}`), r.key);
    } else if (pl.kind === 'touch') {
      await updated(tx.execute(pl.bad
        ? sql`update ops.alerts set last_at = ${now}, count = count + 1, ok_streak = ${pl.okStreak} where id = ${pl.id} and state = 'open' and rev = ${pl.rev}`
        : sql`update ops.alerts set ok_streak = ${pl.okStreak} where id = ${pl.id} and state = 'open' and rev = ${pl.rev}`), r.key);
    }
    let outbox = false;
    if (p.event && alertId) {
      const level: OpsAlertLevel = pl.kind === 'open' ? pl.level : pl.kind === 'raise' ? 'fail' : open?.level ?? 'fail';
      const round = pl.kind === 'renotify' || pl.kind === 'raise' ? pl.rev + 1 : 1;
      outbox = await writeOpsAlertOutbox(tx, { alertId, event: p.event, key: r.key, level, round }, port);
    }
    return { event: p.event, alertId, outbox };
  });
}

/** 역할 배열 리터럴 — 값은 rules opsRecipients의 Role(admin · owner)만 온다. 그 밖은 막는다(DB alerts_to_ck와 같은 목록) */
function roleArray(to: readonly Role[]): string {
  for (const r of to) if (r !== 'admin' && r !== 'owner') throw new Error(`알림 받는 사람 역할이 틀립니다: ${r}`);
  return `array[${to.map((r) => `'${r}'`).join(',')}]::text[]`;
}

/** 조건부 갱신이 한 줄도 바꾸지 못하면(행 잠금 아래라 생기지 않아야 한다) 던져 트랜잭션을 되돌린다 */
async function updated(p: Promise<{ rowCount?: number | null }>, key: string): Promise<void> {
  const r = await p;
  if (!r.rowCount) throw new Error(`알림 갱신 실패(${key}) — 열린 알림 rev가 바뀌었습니다`);
}
