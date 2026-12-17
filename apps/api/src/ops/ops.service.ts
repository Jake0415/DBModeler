import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx, type OutboxWriteInput } from '@neodb/db';
import { OPS_ALERT_ACK_ACT, OPS_LIMITS, OPS_SERVICES, opsAlertWhat, opsDurationText, type Actor, type OpsAlert, type OpsAlertPage, type OpsAlertState, type OpsStatus } from '@neodb/domain';
import { canSeeOps, opsAckGate, opsRecipients } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';
import { OpsProbe } from './ops-probe.js';
import { buildOpsStatus, checksStopped, decodeAlertCursor, encodeAlertCursor, toOpsAlert, type OpsAlertRow, type OpsCheckRow, type OpsRunRow } from './ops-status.js';

/**
 * 시스템 상태(SC-OPS, T-P6-201) — 계약 조각 ops.openapi.json(T-P6-102). 권한 settings(Admin): 가드 + 서비스 재검사(rules canSeeOps — 지금 사용자 문맥).
 * DB 역할: 앱(neodb_app)은 ops 읽기 + alerts ACK 열 갱신 + ops.open_checks_stale 실행만(0048). 점검 · 전이 · 보존은 worker(neodb_ops_worker).
 */
export const OPS_ALERT_TOPIC = 'ops.alert';
/** 계약(T-P6-103)이 outbox 토픽 ops.alert를 더하면 켜진다 — 그 전에는 점검 멈춤 알림의 outbox를 쓰지 않는다(열기는 한다) */
export const opsAlertTopicReady = (): boolean => (schema.OUTBOX_TOPICS_DB as readonly string[]).includes(OPS_ALERT_TOPIC);

type Row = Record<string, unknown>;
const iso = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();
const isoOrNull = (v: unknown): string | null => (v == null ? null : iso(v));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ALERT_COLS = sql`id, key, level, state, what, to_roles, opened_at, last_at, count, acked_by, acked_by_name, acked_at, resolved_at, rev`;
const alertRow = (r: Row): OpsAlertRow => ({
  id: String(r.id), key: String(r.key), level: r.level as OpsAlertRow['level'], state: r.state as OpsAlertState, what: String(r.what),
  toRoles: (r.to_roles as string[] | null) ?? [], openedAt: iso(r.opened_at), lastAt: iso(r.last_at), count: Number(r.count),
  ackedBy: (r.acked_by as string | null) ?? null, ackedByName: (r.acked_by_name as string | null) ?? null, ackedAt: isoOrNull(r.acked_at), resolvedAt: isoOrNull(r.resolved_at), rev: Number(r.rev),
});
const malformed = (field: string) => fail('VALIDATION_MALFORMED', undefined, { field });

/** 마감 여유(ms) — 서버 질의 취소(statement_timeout)가 JS 마감보다 먼저 오게, 응답 조립 시간을 남긴다 */
const STATUS_MARGIN_MS = 150;
/** 남은 시간 안에 끝나지 않으면 거절(기다림만 끝낸다 — 질의 취소는 setStatementTimeout) */
function within<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error('상태 API 마감')), Math.max(0, ms)); })]).finally(() => clearTimeout(t));
}
/** 이 트랜잭션의 질의 제한 = 남은 시간 − 여유(서버가 취소). 남은 시간이 없으면 바로 실패 */
async function setStatementTimeout(tx: DbTx, left: () => number): Promise<void> {
  const ms = Math.floor(left() - STATUS_MARGIN_MS);
  if (ms < 1) throw new Error('상태 API 마감');
  await tx.execute(sql.raw(`set local statement_timeout = ${ms}`));
}
const one = (q: Record<string, unknown>, k: string): string | undefined => {
  const v = q[k];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw malformed(k);
  return v;
};

/** If-Match — 알림 rev(양의 정수, 따옴표 · W/ 허용). 없거나 틀리면 400 VALIDATION_MALFORMED(field If-Match — 조각 x-errors) */
export function parseAlertIfMatch(v: string | undefined): number {
  const t = (v ?? '').trim().replace(/^W\//, '').replace(/^"(.*)"$/, '$1');
  if (!/^[1-9]\d{0,9}$/.test(t)) throw malformed('If-Match');
  return Number(t);
}

export interface OpsListQuery { state: OpsAlertState; cursor: { at: string; id: string } | null; limit: number }
export function parseOpsListQuery(q: Record<string, unknown>): OpsListQuery {
  const s = one(q, 'state') ?? 'open';
  if (s !== 'open' && s !== 'resolved') throw malformed('state');
  const ls = one(q, 'limit');
  let limit = 50;
  if (ls !== undefined) {
    if (!/^[1-9]\d{0,2}$/.test(ls) || Number(ls) > OPS_LIMITS.alertsList) throw malformed('limit');
    limit = Number(ls);
  }
  const cs = one(q, 'cursor') ?? '';
  const c = cs === '' ? null : decodeAlertCursor(cs, s);
  if (cs !== '' && !c) throw malformed('cursor');
  return { state: s, cursor: c ? { at: c.at, id: c.id } : null, limit };
}

@Injectable()
export class OpsService {
  constructor(@InjectDb() private readonly db: Db, @Inject(OpsProbe) private readonly probe: OpsProbe) {}

  /** 서비스 재검사 — 지금 사용자 문맥(중지 · 기한 · 역할 변경을 바로 반영). 권한 없으면 403 FORBIDDEN */
  private async recheck(q: Db | DbTx, me: Actor) {
    const { ctx, users } = await loadRulesCtx(q);
    const fresh = users.get(me.id);
    return { ctx, fresh, can: canSeeOps(ctx, fresh) };
  }

  /**
   * 상태 API — 요청 전체에 마감 하나(§8.5 · TP6201-04, OPS_LIMITS.statusTimeoutMs 2초): 서비스 묻기는 남은 시간 안에서 부분 결과(답 없음 = 확인 안 됨),
   * 필수 DB 읽기(권한 재검사 · 점검 · 실행 · 알림)를 마감 안에 끝내지 못하면 503 SERVER_UNAVAILABLE — 질의는 statement_timeout으로 서버에서 취소된다.
   * ‘점검 멈춤’ 열기 · 다시 읽기는 남은 시간이 있을 때만, 실패하거나 시간이 모자라면 읽은 알림으로 응답(다음 요청이 다시 연다).
   */
  async status(me: Actor, now: Date = new Date()): Promise<OpsStatus> {
    const deadline = Date.now() + OPS_LIMITS.statusTimeoutMs;
    const left = () => deadline - Date.now();
    // 서비스 묻기는 처음부터 나란히(남은 시간 안) — DB 읽기 · ‘점검 멈춤’ 열기가 묻기를 기다리지 않는다
    const probesP = this.probe.run(Math.max(1, left() - STATUS_MARGIN_MS));
    const read = await within(this.readAll(me, left), left()).catch((e: unknown) => { if (e instanceof AppError) throw e; throw fail('SERVER_UNAVAILABLE'); });
    let { alerts } = read;
    const at = read.checks.reduce<string | null>((a, c) => (a == null || c.measuredAt > a ? c.measuredAt : a), null);
    // §8.6 — 점검이 30분 넘게 멈췄으면 이 요청이 ‘점검 멈춤’ 알림을 연다(같은 키 열린 행 유일 — 여러 번 와도 하나)
    if (checksStopped(at, now) && !alerts.some((a) => a.key === 'checks.stale') && left() > STATUS_MARGIN_MS * 2) {
      alerts = await within((async () => {
        await this.openChecksStale(read.ctx, at!, now, left);
        return this.db.transaction(async (tx) => { await setStatementTimeout(tx, left); return this.openAlerts(tx); });
      })(), left()).catch(() => alerts);
    }
    const probes = await probesP;
    const services = { ...probes, ...(OPS_SERVICES.some((s) => s.name === 'neodb-postgres') ? { 'neodb-postgres': 'ok' as const } : {}) };
    return buildOpsStatus({ now, checks: read.checks, alerts, runs: read.runs, services });
  }

  private async readAll(me: Actor, left: () => number) {
    return this.db.transaction(async (tx) => {
      await setStatementTimeout(tx, left);
      const r = await this.recheck(tx, me);
      if (!r.can) throw fail('FORBIDDEN');
      const checks = ((await tx.execute(sql`select key, level, value, measured_at from ops.checks`)).rows as Row[])
        .map((c): OpsCheckRow => ({ key: String(c.key), level: c.level as OpsCheckRow['level'], value: (c.value ?? {}) as Record<string, unknown>, measuredAt: iso(c.measured_at) }));
      const runs = ((await tx.execute(sql`select id, kind, started_at, ended_at, result, size_bytes from ops.backup_runs
        where kind in ('full', 'diff') and result <> 'running' order by started_at desc limit ${OPS_LIMITS.backupRuns}`)).rows as Row[])
        .map((x): OpsRunRow => ({ id: String(x.id), kind: String(x.kind), startedAt: iso(x.started_at), endedAt: isoOrNull(x.ended_at), result: String(x.result), sizeBytes: x.size_bytes == null ? null : Number(x.size_bytes) }));
      return { checks, runs, alerts: await this.openAlerts(tx), ctx: r.ctx };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  private async openAlerts(q: Db | DbTx): Promise<OpsAlertRow[]> {
    return ((await q.execute(sql`select ${ALERT_COLS} from ops.alerts where state = 'open' order by opened_at, id`)).rows as Row[]).map(alertRow);
  }

  /** 점검 멈춤 알림 열기(ops.open_checks_stale — 앱 역할이 ops.alerts에 쓰는 유일한 길) + 열렸으면 outbox 같은 트랜잭션 */
  private async openChecksStale(ctx: Awaited<ReturnType<typeof loadRulesCtx>>['ctx'], at: string, now: Date, left: () => number): Promise<void> {
    const sec = Math.floor((now.getTime() - new Date(at).getTime()) / 1000);
    const what = opsAlertWhat({ key: 'checks.stale', level: 'fail', since: opsDurationText(sec) });
    const to = opsRecipients(ctx, 'checks.stale', 'fail').to;
    await this.db.transaction(async (tx) => {
      await setStatementTimeout(tx, left);
      const [r] = (await tx.execute(sql`select alert_id, opened from ops.open_checks_stale(${'fail'}, ${what}, ${sql.raw(`array[${to.map((x) => `'${x === 'owner' ? 'owner' : 'admin'}'`).join(',')}]::text[]`)})`)).rows as Row[];
      if (r?.opened && opsAlertTopicReady()) {
        const alertId = String(r.alert_id);
        await putOutbox(tx, { bizKey: `ops:${alertId}:open:1`, topic: OPS_ALERT_TOPIC as OutboxWriteInput['topic'], payload: { alertId, event: 'open', key: 'checks.stale', level: 'fail' } });
      }
    });
  }

  async listAlerts(me: Actor, raw: Record<string, unknown>): Promise<OpsAlertPage> {
    const q = parseOpsListQuery(raw ?? {});
    return this.db.transaction(async (tx) => {
      if (!(await this.recheck(tx, me)).can) throw fail('FORBIDDEN');
      const col = q.state === 'open' ? sql.raw('opened_at') : sql.raw('resolved_at');
      const key = sql`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
      const after = q.cursor ? (q.state === 'open' ? sql`and (${col}, id) > (${q.cursor.at}::timestamptz, ${q.cursor.id}::uuid)` : sql`and (${col}, id) < (${q.cursor.at}::timestamptz, ${q.cursor.id}::uuid)`) : sql``;
      const order = q.state === 'open' ? sql`order by opened_at, id` : sql`order by resolved_at desc, id desc`;
      const rows = (await tx.execute(sql`select ${ALERT_COLS}, ${key} as sort_at from ops.alerts where state = ${q.state} ${after} ${order} limit ${q.limit + 1}`)).rows as Row[];
      const page = rows.slice(0, q.limit);
      const last = page[page.length - 1];
      return {
        items: page.map((r) => toOpsAlert(alertRow(r))),
        nextCursor: rows.length > q.limit && last ? encodeAlertCursor({ s: q.state, at: String(last.sort_at), id: String(last.id) }) : null,
      };
    }, { isolationLevel: 'repeatable read', accessMode: 'read only' });
  }

  /** [확인] — 행 잠금 → opsAckGate → If-Match → ack 칸 · rev + 1 → 감사, 한 트랜잭션(감사 실패면 확인도 없음) */
  async ack(me: Actor, rawId: string, ifMatch: string | undefined, origin: { ip: string | null }): Promise<OpsAlert> {
    return this.db.transaction(async (tx) => {
      const id = UUID.test(rawId) ? rawId : null;
      const [r] = id ? ((await tx.execute(sql`select ${ALERT_COLS} from ops.alerts where id = ${id} for update`)).rows as Row[]) : [];
      const row = r ? alertRow(r) : null;
      const { fresh, can } = await this.recheck(tx, me);
      const deny = opsAckGate({ canManage: can, alert: row ? { state: row.state, ack: toOpsAlert(row).ack } : null });
      if (deny) throw fail(deny.code, { action: '알림 확인' }, { detail: { reason: deny.reason } });
      // 계약 순서(TP6201-08) — 잠금 → 게이트(403 · 404 · 409) → If-Match(400 · 409 rev)
      const rev = parseAlertIfMatch(ifMatch);
      if (row!.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const name = fresh?.name ?? me.name;
      const [u] = (await tx.execute(sql`update ops.alerts set acked_by = ${me.id}, acked_by_name = ${name}, acked_at = now(), rev = rev + 1
        where id = ${row!.id} and rev = ${rev} and state = 'open' and acked_at is null returning ${ALERT_COLS}`)).rows as Row[];
      if (!u) throw fail('CONFLICT_STALE_REVISION');
      try {
        await tx.transaction((sp) => insertAudit(sp, {
          actor: { id: me.id, name }, ip: origin.ip, kind: 'admin', sysCode: null, act: OPS_ALERT_ACK_ACT, target: row!.key, why: row!.what,
          before: { ack: null, rev }, after: { ack: { byId: me.id, byName: name }, rev: rev + 1 },
        }));
      } catch {
        throw fail('SERVER_AUDIT_FAILED', { verb: '확인하' });
      }
      return toOpsAlert(alertRow(u));
    });
  }
}
