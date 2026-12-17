// SC-OPS 측정(T-P6-201, 04 §3.5 · §8.4 · §8.5) — 가벼운 읽기만. 측정마다 제한 시간 10초(OPS_LIMITS.checkTimeoutMs), 넘거나 실패하면 그 출처만 'error'.
// 읽는 곳: 앱 계정 DB(pg_stat_activity · pg_database_size · clock_timestamp · pgboss.job · pg_stat_archiver · ops 표 SELECT) ·
//          호스트 요약 파일 하나(읽기 전용 마운트 — worker에 /data · Docker 소켓을 붙이지 않는다) · https://neodb-web 인증서(사용자가 받는 체인).
import { readFile } from 'node:fs/promises';
import tls from 'node:tls';
import { sql } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { OPS_DISKS, OPS_JOBS, OPS_LIMITS, type OpsJobResult } from '@neodb/domain';
import type { BackupFacts, HostSummary, JobRunFacts, OpsMeasures } from './checks.js';
import { retryExhausted } from './job-runs.js';

type Row = Record<string, unknown>;
const isoOrNull = (v: unknown): string | null => (v == null ? null : new Date(v instanceof Date ? v : String(v)).toISOString());
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/** 제한 시간 — 넘으면 거절(그 출처는 'error') */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error(`제한 시간 ${ms}ms 초과`)), ms); })]).finally(() => clearTimeout(t));
}
const orError = async <T>(f: () => Promise<T>, ms: number): Promise<T | 'error'> => { try { return await withTimeout(f(), ms); } catch { return 'error'; } };

/**
 * 호스트 요약 읽기 — 없음(ENOENT) null · 꼴이 틀림 · 읽기 실패 'error'. 꼴(호스트 예약 실행기 — infra O-04):
 * { at: ISO, disks: { data|pgwal|log: { usedBytes, totalBytes } }, ntpSynced: boolean|null, services: { 이름: { restarts1h, uptimeSec, version } } }
 */
export async function readHostSummary(path: string | null): Promise<HostSummary | null | 'error'> {
  if (!path) return null;
  let text: string;
  try { text = await readFile(path, 'utf8'); } catch (e) { return (e as { code?: string }).code === 'ENOENT' ? null : 'error'; }
  return parseHostSummary(text);
}

export function parseHostSummary(text: string): HostSummary | 'error' {
  let j: Row;
  try { j = JSON.parse(text) as Row; } catch { return 'error'; }
  if (!j || typeof j !== 'object' || typeof j.at !== 'string' || Number.isNaN(Date.parse(j.at))) return 'error';
  const disks: HostSummary['disks'] = {};
  const jd = (j.disks ?? {}) as Record<string, Row>;
  for (const d of OPS_DISKS) {
    const v = jd[d.key];
    const used = num(v?.usedBytes);
    const total = num(v?.totalBytes);
    if (used != null && total != null && used >= 0 && total > 0) disks[d.key] = { usedBytes: used, totalBytes: total };
  }
  const services: HostSummary['services'] = {};
  for (const [name, v] of Object.entries((j.services ?? {}) as Record<string, Row>)) {
    services[name] = { restarts1h: Math.max(0, num(v?.restarts1h) ?? 0), uptimeSec: num(v?.uptimeSec), version: typeof v?.version === 'string' ? v.version : null };
  }
  return { at: new Date(j.at).toISOString(), disks, ntpSynced: typeof j.ntpSynced === 'boolean' ? j.ntpSynced : null, services };
}

/** 사용자가 받는 인증서 만료일(§8.5 · T-12) — 연결해서 받은 체인의 끝 인증서 valid_to */
export function readCertUntil(url: string, ms: number): Promise<Date> {
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const s = tls.connect({ host: u.hostname, port: Number(u.port || 443), servername: u.hostname, rejectUnauthorized: false, timeout: ms }, () => {
      const c = s.getPeerCertificate();
      s.end();
      if (!c?.valid_to) reject(new Error('인증서 없음'));
      else resolve(new Date(c.valid_to));
    });
    s.on('timeout', () => { s.destroy(); reject(new Error('시간 초과')); });
    s.on('error', reject);
  });
}

const KST_MS = 9 * 3_600_000;
const kstDate = (d: Date) => new Date(d.getTime() + KST_MS).toISOString().slice(0, 10);

export interface MeasureDeps {
  appDb: Db;
  now: () => Date;
  hostSummaryPath: string | null;
  tlsUrl: string | null;
  /** OPS_JOBS key → 최대 시도 수(1 + 재시도) — worker 작업 정의에서 */
  retryLimits: Readonly<Record<string, number>>;
  certUntil?: (url: string, ms: number) => Promise<Date>;
  timeoutMs?: number;
}

export async function measureOps(d: MeasureDeps): Promise<OpsMeasures> {
  const ms = d.timeoutMs ?? OPS_LIMITS.checkTimeoutMs;
  const db = d.appDb;
  const q = async (s: ReturnType<typeof sql>) => (await db.execute(s)).rows as Row[];
  const [host, dbm, queue, backup, jobs, cert, restarts] = await Promise.all([
    readHostSummary(d.hostSummaryPath).catch(() => 'error' as const),
    orError(async () => {
      const t0 = Date.now();
      const [r] = await q(sql`select (select count(*) from pg_stat_activity)::int as used, current_setting('max_connections')::int as max,
        pg_database_size(current_database())::text as size, (extract(epoch from clock_timestamp()) * 1000)::float8 as ms`);
      const t1 = Date.now();
      return { connUsed: Number(r!.used), connMax: Number(r!.max), sizeBytes: Number(r!.size), driftMs: Math.round(Number(r!.ms) - (t0 + t1) / 2) };
    }, ms),
    orError(async () => {
      const [r] = await q(sql`select count(*) filter (where state in ('created', 'retry'))::int as wait, count(*) filter (where state = 'active')::int as run,
        count(*) filter (where state = 'failed' and completed_on > now() - interval '24 hours')::int as fail24 from pgboss.job`);
      return { wait: Number(r!.wait), run: Number(r!.run), fail24: Number(r!.fail24) };
    }, ms),
    orError(() => readBackup(q), ms),
    orError(() => readJobs(q, d.retryLimits), ms),
    d.tlsUrl
      ? orError(async () => {
        const until = await (d.certUntil ?? readCertUntil)(d.tlsUrl!, ms);
        return { until: kstDate(until), daysLeft: Math.floor((until.getTime() - d.now().getTime()) / 86_400_000) };
      }, ms)
      : Promise.resolve(null),
    orError(async () => Object.fromEntries((await q(sql`select service, count(*)::int as n from ops.service_starts where started_at > now() - interval '1 hour' group by service`)).map((r) => [String(r.service), Number(r.n)])), ms),
  ]);
  const vers = host && host !== 'error' ? [...new Set(Object.values(host.services).map((s) => s.version).filter((v): v is string => !!v))] : [];
  return {
    now: d.now(),
    host,
    db: dbm,
    queue,
    backup: backup === 'error' ? 'error' : backup,
    jobs: jobs === 'error' ? {} : jobs,
    cert,
    version: vers.length ? { version: vers.sort()[vers.length - 1]!, same: vers.length === 1 } : null,
    restarts: restarts === 'error' ? {} : restarts,
  };
}

async function readBackup(q: (s: ReturnType<typeof sql>) => Promise<Row[]>): Promise<BackupFacts> {
  const [tryRow] = await q(sql`select ended_at, result, error from ops.backup_runs where kind in ('full', 'diff') and result <> 'running' order by started_at desc limit 1`);
  const [okRow] = await q(sql`select ended_at, kind from ops.backup_runs where kind in ('full', 'diff') and result = 'ok' order by started_at desc limit 1`);
  const [rt] = await q(sql`select ended_at, recover_point from ops.backup_runs where kind = 'restore-test' and result = 'ok' order by started_at desc limit 1`);
  let walLastAt: string | null = null;
  try { walLastAt = isoOrNull((await q(sql`select last_archived_time from pg_stat_archiver`))[0]?.last_archived_time); } catch { walLastAt = null; }
  return {
    lastTryAt: isoOrNull(tryRow?.ended_at), lastTryOk: tryRow ? tryRow.result === 'ok' : null, lastTryError: tryRow?.result === 'fail' ? (tryRow.error ? String(tryRow.error) : null) : null,
    lastOkAt: isoOrNull(okRow?.ended_at), lastOkKind: okRow ? (okRow.kind as 'full' | 'diff') : null,
    walLastAt, restoreTestAt: isoOrNull(rt?.ended_at), recoverPoint: isoOrNull(rt?.recover_point),
  };
}

const HOST_JOBS: Readonly<Record<string, string[]>> = { backup: ['full', 'diff'], 'backup.restore-test': ['restore-test'] };

async function readJobs(q: (s: ReturnType<typeof sql>) => Promise<Row[]>, limits: Readonly<Record<string, number>>): Promise<Record<string, JobRunFacts>> {
  const out: Record<string, JobRunFacts> = {};
  for (const j of OPS_JOBS) {
    const kinds = HOST_JOBS[j.key];
    if (kinds) {
      const list = sql.raw(kinds.map((k) => `'${k}'`).join(', '));
      const [last] = await q(sql`select coalesce(ended_at, started_at) as at, result, error from ops.backup_runs where kind in (${list}) order by started_at desc limit 1`);
      const [ok] = await q(sql`select ended_at from ops.backup_runs where kind in (${list}) and result = 'ok' order by started_at desc limit 1`);
      if (!last) continue;
      const lastResult: OpsJobResult = last.result === 'ok' ? 'ok' : last.result === 'running' ? 'running' : 'fail';
      out[j.key] = { lastOkAt: isoOrNull(ok?.ended_at), lastResult, lastAt: isoOrNull(last.at), retryExhausted: lastResult === 'fail', note: lastResult === 'fail' && last.error ? String(last.error).slice(0, 200) : null };
      continue;
    }
    const [last] = await q(sql`select coalesce(ended_at, started_at) as at, result, attempt from ops.job_runs where job = ${j.key} order by started_at desc, id desc limit 1`);
    if (!last) continue;
    const [ok] = await q(sql`select ended_at from ops.job_runs where job = ${j.key} and result = 'ok' order by started_at desc limit 1`);
    const lastResult = last.result as OpsJobResult;
    const limit = limits[j.key] ?? 0;
    out[j.key] = {
      lastOkAt: isoOrNull(ok?.ended_at), lastResult, lastAt: isoOrNull(last.at), retryExhausted: retryExhausted(Number(last.attempt), limit),
      note: lastResult === 'retry' || lastResult === 'killed' ? '1건 다시 시도' : lastResult === 'fail' ? '재시도 소진' : null,
    };
  }
  return out;
}
