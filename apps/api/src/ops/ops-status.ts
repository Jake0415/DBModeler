// 시스템 상태 조립(T-P6-201) — ops 표에서 읽은 행 → OpsStatus(@neodb/domain). 순수 함수(DB · 시계 없음 — now를 받는다).
// 점검 값(ops.checks.value)의 모양은 worker apps/worker/src/ops/checks.ts 머리말과 같다(둘을 잇는 시험 — apps/worker/test/ops/status-roundtrip.test.ts).
// 신선도는 요청 때 rules opsFreshness로 카드마다(§8.6 · 리뷰 TP6102-02): 저장 공간은 호스트 요약 60분, 그 밖 15분. 읽기 실패 표시(value.readFailed)는 error.
// 복구 가능 시점은 rules opsRecoverPoint로만(§8.10 T-06).
import {
  OPS_DISKS, OPS_JOBS, OPS_LIMITS, OPS_SERVICES, isOpsCheckKey,
  type OpsAlert, type OpsAlertLevel, type OpsAlertState, type OpsBackupRun, type OpsCard, type OpsCardKey, type OpsDisk, type OpsLevel, type OpsStatus, type Role,
} from '@neodb/domain';
import { opsFreshness, opsRecoverPoint } from '@neodb/rules';

export interface OpsCheckRow { key: string; level: OpsLevel; value: Record<string, unknown>; measuredAt: string }
export interface OpsAlertRow {
  id: string; key: string; level: OpsAlertLevel; state: OpsAlertState; what: string; toRoles: string[]; openedAt: string; lastAt: string; count: number;
  ackedBy: string | null; ackedByName: string | null; ackedAt: string | null; resolvedAt: string | null; rev: number;
}
export interface OpsRunRow { id: string; kind: string; startedAt: string; endedAt: string | null; result: string; sizeBytes: number | null }
export type OpsProbeLevel = 'ok' | 'fail' | 'unk';

type V = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const int = (v: unknown): number | null => { const n = num(v); return n == null ? null : Math.max(0, Math.round(n)); };
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
const ms = (iso: string) => new Date(iso).getTime();

export const toOpsAlert = (r: OpsAlertRow): OpsAlert => ({
  id: r.id, key: r.key, level: r.level, state: r.state, what: r.what, since: r.openedAt, last: r.lastAt,
  to: r.toRoles.filter((x): x is Role => x === 'admin' || x === 'owner'), count: r.count,
  ack: r.ackedAt && r.ackedByName ? { byId: r.ackedBy, byName: r.ackedByName, at: r.ackedAt } : null,
  resolvedAt: r.resolvedAt, rev: r.rev,
});

/** ‘점검 멈춤’ — 마지막 점검이 30분보다 오래됨(한 번도 없으면 아니다 — 처음 설치 직후 worker가 돌기 전에 알림을 열지 않는다) */
export const checksStopped = (at: string | null, now: Date): boolean => at != null && now.getTime() - ms(at) > OPS_LIMITS.checksStoppedMin * 60_000;

export function buildOpsStatus(i: { now: Date; checks: readonly OpsCheckRow[]; alerts: readonly OpsAlertRow[]; runs: readonly OpsRunRow[]; services: Readonly<Record<string, OpsProbeLevel>> }): OpsStatus {
  const { now } = i;
  const by = new Map(i.checks.filter((c) => isOpsCheckKey(c.key)).map((c) => [c.key, c]));
  const ok = (key: string): OpsCheckRow | null => { const c = by.get(key); return c && !c.value.readFailed ? c : null; };
  const v = (key: string): V => ok(key)?.value ?? {};
  /** 출처마다 유효기간(저장 공간 = 호스트 요약 60분, 그 밖 15분) — TP6201-05 */
  const staleMinOf = (key: string): number => (key.startsWith('disk.') ? OPS_LIMITS.hostSummaryStaleMin : OPS_LIMITS.staleMin);
  const freshOf = (c: OpsCheckRow) => opsFreshness(c.measuredAt, now, { staleMin: staleMinOf(c.key) });
  /**
   * 값 수준 — 읽기 실패 · 오래된 값은 확인 안 됨(나쁜 소식 fail은 그대로 — rules opsTiles와 같은 규칙). 오래된 WAL ok가 복구점 근거가 되지 않게(TP6201-05)
   */
  const lvl = (key: string): OpsLevel => {
    const c = ok(key);
    if (!c) return 'unk';
    return freshOf(c) === 'fresh' || c.level === 'fail' ? c.level : 'unk';
  };

  const at = i.checks.reduce<string | null>((a, c) => (a == null || ms(c.measuredAt) > ms(a) ? c.measuredAt : a), null);
  /**
   * 카드 신선도 — 카드의 출처 행마다 따로 판정(TP6201-05): 읽기 실패 하나라도 → error, 아니면 가장 오래된 행의 시각 · 신선도
   * (최신 대표 행이 다른 구성 값의 오래됨을 가리지 않게). 행이 없는 출처(설정 안 됨 · 아직)는 빼고 본다 — 모두 없으면 none.
   */
  const card = (keys: readonly string[]): OpsCard => {
    const present = keys.map((k) => by.get(k)).filter((r): r is OpsCheckRow => !!r);
    if (!present.length) return { at: null, fresh: 'none' };
    const failed = present.find((r) => r.value.readFailed);
    if (failed) return { at: failed.value.never ? null : failed.measuredAt, fresh: 'error' };
    const RANK = { fresh: 0, none: 1, stale: 2, error: 3 } as const;
    const worst = present.reduce((a, r) => {
      const fa = freshOf(a), fr = freshOf(r);
      return RANK[fr] > RANK[fa] || (RANK[fr] === RANK[fa] && ms(r.measuredAt) < ms(a.measuredAt)) ? r : a;
    });
    return { at: worst.measuredAt, fresh: freshOf(worst) };
  };
  const jobKeys = [...by.keys()].filter((k) => k.startsWith('jobs.'));
  const cards: Record<OpsCardKey, OpsCard> = {
    svc: card(['restart']),
    backup: card(['backup.run', 'backup.wal', 'backup.verify']),
    disk: card(OPS_DISKS.map((d) => d.check)),
    queue: card(['queue']),
    jobs: card(jobKeys),
    etc: card(['clock', 'cert.tls', 'version']),
  };

  const svc = (v('restart').services ?? {}) as Record<string, V>;
  const services = OPS_SERVICES.map((s) => ({
    name: s.name, role: s.role, level: i.services[s.name] ?? 'unk',
    uptimeSec: int(svc[s.name]?.uptimeSec), restarts1h: int(svc[s.name]?.restarts1h) ?? 0, version: str(svc[s.name]?.version),
  }));

  const bk = v('backup.run');
  const wal = v('backup.wal');
  const ver = v('backup.verify');
  const walLevel = lvl('backup.wal');
  const rp = opsRecoverPoint({ testedPoint: str(ver.point), walLevel });
  const lastOkKind = bk.lastOkKind === 'full' || bk.lastOkKind === 'diff' ? bk.lastOkKind : null;

  const disks: OpsDisk[] = [];
  for (const d of OPS_DISKS) {
    const x = ok(d.check)?.value;
    const used = int(x?.usedBytes), total = int(x?.totalBytes), pct = int(x?.pct);
    if (used != null && total && pct != null) disks.push({ key: d.key, name: d.name, usedBytes: used, totalBytes: total, pct: Math.min(100, pct) });
  }
  const q = ok('queue')?.value;
  const runs: OpsBackupRun[] = i.runs
    .filter((r) => (r.kind === 'full' || r.kind === 'diff') && r.result !== 'running' && r.endedAt)
    .sort((a, b) => ms(b.startedAt) - ms(a.startedAt))
    .slice(0, OPS_LIMITS.backupRuns)
    .map((r) => ({ id: r.id, at: r.startedAt, kind: r.kind as 'full' | 'diff', ok: r.result === 'ok', durationSec: Math.max(0, Math.round((ms(r.endedAt!) - ms(r.startedAt)) / 1000)), sizeBytes: r.sizeBytes }));

  const cert = v('cert.tls');
  const clock = v('clock');
  const version = v('version');
  return {
    at,
    fresh: opsFreshness(at, now),
    nextCheckAt: at ? new Date(ms(at) + OPS_LIMITS.checkEveryMin * 60_000).toISOString() : null,
    services,
    db: { connUsed: int(v('db.conn').used), connMax: int(v('db.conn').max) || null, sizeBytes: int(v('db.size').bytes) },
    backup: {
      lastOkAt: str(bk.lastOkAt), lastOkKind, level: lvl('backup.run'), walLastAt: str(wal.lastAt), walLevel, ...rp,
      restoreTestAt: str(ver.at), repoFreeBytes: int(bk.repoFreeBytes), repoFreePct: num(bk.repoFreePct),
    },
    runs,
    disk: ok('disk.data') && disks.length ? disks : null,
    queue: q ? { wait: int(q.wait) ?? 0, run: int(q.run) ?? 0, fail24: int(q.fail24) ?? 0 } : null,
    jobs: OPS_JOBS.map((j) => {
      const x = v(`jobs.${j.key}`);
      return { key: j.key, name: j.name, cycle: j.cycle, level: lvl(`jobs.${j.key}`), at: str(x.lastAt), note: str(x.note)?.slice(0, 500) ?? null };
    }),
    cert: { level: lvl('cert.tls'), until: str(cert.until), daysLeft: num(cert.daysLeft) == null ? null : Math.round(num(cert.daysLeft)!) },
    clock: { level: lvl('clock'), driftMs: num(clock.driftMs), ntpSynced: bool(clock.ntpSynced) },
    version: { level: lvl('version'), version: str(version.version), same: bool(version.same) },
    bundle: null,
    alerts: i.alerts.filter((a) => a.state === 'open').map(toOpsAlert),
    cards,
  };
}

/** 알림 목록 커서 — { s: state, at: 정렬 시각, id } base64url. 같은 state에서만 */
export interface AlertCursor { s: OpsAlertState; at: string; id: string }
export const encodeAlertCursor = (c: AlertCursor): string => Buffer.from(JSON.stringify(c)).toString('base64url');
export function decodeAlertCursor(raw: string, state: OpsAlertState): AlertCursor | null {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(raw)) return null;
  let j: unknown;
  try { j = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); } catch { return null; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const { s, at, id, ...rest } = j as Record<string, unknown>;
  if (Object.keys(rest).length || s !== state || typeof at !== 'string' || Number.isNaN(Date.parse(at)) || typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return { s: state, at, id };
}
