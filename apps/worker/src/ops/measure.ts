// SC-OPS 측정(T-P6-201, 04 §3.5 · §8.4 · §8.5) — 가벼운 읽기만. 측정마다 제한 시간 10초(OPS_LIMITS.checkTimeoutMs), 넘거나 실패하면 그 출처만 'error'.
// 읽는 곳: 앱 계정 DB(pg_stat_activity · pg_database_size · clock_timestamp · pgboss.job · pg_stat_archiver · ops 표 SELECT) ·
//          호스트 요약 파일 하나(읽기 전용 마운트 — worker에 /data · Docker 소켓을 붙이지 않는다) · https://neodb-web 인증서(사용자가 받는 체인).
import { open } from 'node:fs/promises';
import tls from 'node:tls';
import { sql } from 'drizzle-orm';
import type { Db } from '@neodb/db';
import { OPS_DISKS, OPS_JOBS, OPS_LIMITS, type OpsJobResult } from '@neodb/domain';
import type { BackupFacts, HostSummary, JobRunFacts, OpsMeasures } from './checks.js';
import { queueJobState } from './job-runs.js';

type Row = Record<string, unknown>;
const isoOrNull = (v: unknown): string | null => (v == null ? null : new Date(v instanceof Date ? v : String(v)).toISOString());
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * 제한 시간 — 넘으면 거절(그 출처는 'error'). 기다림만 끝낸다: DB 질의는 점검 전용 연결의 statement_timeout(createOpsMeasureDb)이
 * 서버에서 취소하고, 파일 읽기는 AbortSignal로 멈춘다(TP6201-06).
 */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error(`제한 시간 ${ms}ms 초과`)), ms); })]).finally(() => clearTimeout(t));
}
const orError = async <T>(f: () => Promise<T>, ms: number): Promise<T | 'error'> => { try { return await withTimeout(f(), ms); } catch { return 'error'; } };

/** 호스트 요약 · 설치 매니페스트 한 파일 크기 상한(TP6201-06 — 무제한 읽기 없음) */
export const HOST_SUMMARY_MAX_BYTES = 256 * 1024;

/**
 * 작은 JSON 파일 읽기 — 없음(ENOENT) null · 크기 상한 초과 · 제한 시간 초과 · 읽기 실패 'error'.
 * 상한은 읽는 동안에도 지킨다(TP6201-RR1-04): stat 뒤 파일이 커져도 상한 + 1바이트 고정 버퍼까지만 읽고, 그만큼 차면 'error'.
 * 조각 읽기 사이에 제한 시간이 지나면 멈춘다(그 출처만 'error').
 */
export async function readSmallFile(path: string, ms: number, openFile: typeof open = open): Promise<string | null | 'error'> {
  const deadline = Date.now() + ms;
  try {
    const fh = await openFile(path, 'r');
    try {
      const st = await fh.stat();
      if (!st.isFile() || st.size > HOST_SUMMARY_MAX_BYTES) return 'error';
      const buf = Buffer.alloc(HOST_SUMMARY_MAX_BYTES + 1);
      let got = 0;
      while (got < buf.length) {
        if (Date.now() > deadline) return 'error';
        const { bytesRead } = await fh.read(buf, got, buf.length - got, got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      if (got > HOST_SUMMARY_MAX_BYTES) return 'error';
      return buf.toString('utf8', 0, got);
    } finally {
      await fh.close();
    }
  } catch (e) {
    return (e as { code?: string }).code === 'ENOENT' ? null : 'error';
  }
}

/**
 * 호스트 요약 읽기 — 없음(ENOENT) null · 꼴이 틀림 · 읽기 실패 · 크기 상한 · 제한 시간 'error'. 꼴(호스트 예약 실행기 — infra O-04):
 * { at: ISO, disks: { data|pgwal|log: { usedBytes, totalBytes } }, ntpSynced: boolean|null, services: { 이름: { restarts1h, uptimeSec, version } } }
 */
export async function readHostSummary(path: string | null, ms: number = OPS_LIMITS.checkTimeoutMs): Promise<HostSummary | null | 'error'> {
  if (!path) return null;
  const text = await withTimeout(readSmallFile(path, ms), ms).catch(() => 'error' as const);
  if (text === null || text === 'error') return text;
  return parseHostSummary(text);
}

/**
 * 백업 오류(ops.backup_runs.error — 호스트 예약 실행기가 쓴다) → 고정 안내 문구(§8.8 · TP6201-02). 원문은 내보내지 않는다:
 * 허용된 오류 코드(소문자 · 붙임표)만 문구로 바꾸고, 그 밖(경로 · 메시지 원문 · 모르는 코드)은 모두 BACKUP_ERROR_OTHER.
 * 호스트 실행기는 error 칸에 이 코드만 쓴다(infra 701 할 일 — 원문은 호스트 제한 디렉터리).
 */
export const BACKUP_ERROR_TEXT: Readonly<Record<string, string>> = Object.freeze({
  'repo-unreachable': '백업 저장소 연결 실패',
  'repo-full': '백업 저장소 공간 부족',
  'repo-auth': '백업 저장소 인증 실패',
  'db-unreachable': 'DB 연결 실패',
  'wal-missing': 'WAL 보관 누락',
  checksum: '검증(체크섬) 불일치',
  timeout: '제한 시간 초과',
  killed: '실행 중 중단됨',
  config: '백업 설정 오류',
  'disk-full': '서버 저장 공간 부족',
});
export const BACKUP_ERROR_OTHER = '원인 확인 필요 — 서버에서 neodb.sh status로 확인';
export function backupErrorText(raw: unknown): string | null {
  if (raw == null || raw === '') return null;
  return typeof raw === 'string' && Object.hasOwn(BACKUP_ERROR_TEXT, raw) ? BACKUP_ERROR_TEXT[raw]! : BACKUP_ERROR_OTHER;
}

/**
 * 설치 묶음 매니페스트의 운영 대조 칸(§8.5 · TP6201-09) — 경로는 설정값(OPS_RELEASE_MANIFEST). 꼴:
 *   { version: "1.4.3", services: { "<OPS_SERVICES 이름>": "<기대 버전>" }, schema?: { min: <정수>, max: <정수> } }
 * schema = 이 판이 호환하는 DB 스키마 수준(적용된 마이그레이션 수 — drizzle.__drizzle_migrations) 범위. 만드는 것은 설치 묶음(701 몫).
 */
export interface ReleaseManifest { version: string; services: Record<string, string>; schema: { min: number; max: number } | null }
export function parseReleaseManifest(text: string): ReleaseManifest | null {
  let j: Row;
  try { j = JSON.parse(text) as Row; } catch { return null; }
  if (!j || typeof j !== 'object' || typeof j.version !== 'string' || !j.version) return null;
  const sv = j.services;
  if (!sv || typeof sv !== 'object' || Array.isArray(sv)) return null;
  const services: Record<string, string> = {};
  for (const [k, v] of Object.entries(sv as Row)) if (typeof v === 'string' && v) services[k] = v;
  const sc = j.schema as Row | undefined;
  const schema = sc && Number.isSafeInteger(sc.min) && Number.isSafeInteger(sc.max) && (sc.min as number) <= (sc.max as number) ? { min: sc.min as number, max: sc.max as number } : null;
  if (j.schema !== undefined && !schema) return null;
  return { version: j.version, services, schema };
}

/**
 * 버전 판정 — 기대와 다른 것이 하나라도 있으면 same false(mismatch). 정상(true)은 매니페스트의 서비스 **모두**의 관측값이 있고 맞으며 스키마도 확인됐을 때만.
 * 확인된 불일치가 없는데 관측값이 하나라도 빠졌으면 null(확인 안 됨 — TP6201-RR1-05).
 */
export function judgeVersion(host: HostSummary | null | 'error', man: ReleaseManifest | null, schemaLevel: number | null, schemaWhy?: string): { version: string | null; same: boolean | null; mismatch?: string[]; unknown?: string[] } {
  if (!man) return { version: null, same: null };
  const mismatch: string[] = [];
  let compared = 0;
  let missing = 0;
  const running = host && host !== 'error' ? host.services : {};
  for (const [name, want] of Object.entries(man.services)) {
    const got = running[name]?.version;
    if (!got) { missing++; continue; }
    compared++;
    if (got !== want) mismatch.push(`${name} ${got}(기대 ${want})`);
  }
  let schemaKnown = true;
  if (man.schema) {
    if (schemaLevel == null) schemaKnown = false;
    else if (schemaLevel < man.schema.min || schemaLevel > man.schema.max) mismatch.push(`DB 스키마 ${schemaLevel}(호환 ${man.schema.min} ~ ${man.schema.max})`);
  }
  if (mismatch.length) return { version: man.version, same: false, mismatch };
  const same = compared > 0 && missing === 0 && schemaKnown ? true : null;
  return !schemaKnown && schemaWhy ? { version: man.version, same, unknown: [schemaWhy] } : { version: man.version, same };
}

/** 스키마 수준을 읽지 못한 이유(TP6G7E-02 — 확인 안 됨을 이유로 가른다) */
export const SCHEMA_UNKNOWN = {
  noOpsDb: 'DB 스키마 수준 확인 안 됨 — 운영 쓰기 연결(OPS_DATABASE_URL)이 없습니다',
  denied: 'DB 스키마 수준 확인 안 됨 — 점검 계정(neodb_ops_worker)에 마이그레이션 기록 읽기 권한이 없습니다(서버에서 neodb.sh sync-roles로 역할 맞춤)',
  error: 'DB 스키마 수준 확인 안 됨 — 마이그레이션 기록을 읽지 못했습니다',
} as const;

/** 권한 거부(SQLSTATE 42501) — drizzle는 ‘Failed query’로 감싸므로 원인 사슬까지 본다 */
function isDenied(e: unknown): boolean {
  for (let x = e as { code?: unknown; cause?: unknown } | undefined, i = 0; x && i < 5; x = x.cause as typeof x, i++) if (x.code === '42501') return true;
  return false;
}

/**
 * 스키마 수준(적용된 마이그레이션 수) — 운영 점검 역할 연결(neodb_ops_worker — 10-roles.sql이 마이그레이션 기록의 id 열 읽기만 준다)로 읽는다.
 * 앱 연결(neodb_app)은 마이그레이션 기록을 읽을 권한이 없다(0002 — 소유 계정만). 못 읽으면 이유와 함께 확인 안 됨
 */
async function readSchemaLevel(opsDb: Db | null, ms: number): Promise<{ level: number } | { why: string }> {
  if (!opsDb) return { why: SCHEMA_UNKNOWN.noOpsDb };
  try {
    const n = Number(((await withTimeout(opsDb.execute(sql`select count(id)::int as n from drizzle.__drizzle_migrations`), ms)).rows as Row[])[0]?.n);
    return Number.isFinite(n) ? { level: n } : { why: SCHEMA_UNKNOWN.error };
  } catch (e) {
    return { why: isDenied(e) ? SCHEMA_UNKNOWN.denied : SCHEMA_UNKNOWN.error };
  }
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
  /** 운영 점검 역할 연결(neodb_ops_worker — OPS_DATABASE_URL) — DB 스키마 수준(마이그레이션 기록의 적용 수준)만 이것으로 읽는다(TP6G7E-02). 없으면 확인 안 됨 */
  opsDb?: Db | null;
  now: () => Date;
  hostSummaryPath: string | null;
  tlsUrl: string | null;
  /** OPS_JOBS key → 최대 시도 수(1 + 재시도) — worker 작업 정의에서 */
  retryLimits: Readonly<Record<string, number>>;
  /** OPS_JOBS key → pg-boss 큐 이름 — 강제 종료 시도의 소진 여부를 큐 상태(failed)와 대조(TP6201-03) */
  jobQueues?: Readonly<Record<string, string>>;
  /** 설치 묶음 매니페스트 경로(OPS_RELEASE_MANIFEST) — 없으면 버전 확인 안 됨(TP6201-09) */
  manifestPath?: string | null;
  certUntil?: (url: string, ms: number) => Promise<Date>;
  timeoutMs?: number;
}

export async function measureOps(d: MeasureDeps): Promise<OpsMeasures> {
  const ms = d.timeoutMs ?? OPS_LIMITS.checkTimeoutMs;
  const db = d.appDb;
  const q = async (s: ReturnType<typeof sql>) => (await db.execute(s)).rows as Row[];
  const [host, dbm, queue, backup, jobs, cert, restarts, manifest] = await Promise.all([
    readHostSummary(d.hostSummaryPath, ms).catch(() => 'error' as const),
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
    orError(() => readJobs(db, q, d.jobQueues ?? {}), ms),
    d.tlsUrl
      ? orError(async () => {
        const until = await (d.certUntil ?? readCertUntil)(d.tlsUrl!, ms);
        return { until: kstDate(until), daysLeft: Math.floor((until.getTime() - d.now().getTime()) / 86_400_000) };
      }, ms)
      : Promise.resolve(null),
    orError(async () => Object.fromEntries((await q(sql`select service, count(*)::int as n from ops.service_starts where started_at > now() - interval '1 hour' group by service`)).map((r) => [String(r.service), Number(r.n)])), ms),
    d.manifestPath
      ? withTimeout(readSmallFile(d.manifestPath, ms), ms).then((t) => (t === null || t === 'error' ? null : parseReleaseManifest(t)), () => null)
      : Promise.resolve(null),
  ]);
  // 스키마 수준(적용된 마이그레이션 수) — 매니페스트가 호환 범위를 줄 때만 읽는다. 못 읽으면 확인 안 됨 + 이유(권한 · 연결 없음 · 그 밖 — TP6G7E-02)
  const schema = manifest?.schema ? await readSchemaLevel(d.opsDb ?? null, ms) : null;
  return {
    now: d.now(),
    host,
    db: dbm,
    queue,
    backup: backup === 'error' ? 'error' : backup,
    jobs: jobs === 'error' ? {} : jobs,
    cert,
    version: judgeVersion(host, manifest, schema && 'level' in schema ? schema.level : null, schema && 'why' in schema ? schema.why : undefined),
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
    lastTryAt: isoOrNull(tryRow?.ended_at), lastTryOk: tryRow ? tryRow.result === 'ok' : null, lastTryError: tryRow?.result === 'fail' ? backupErrorText(tryRow.error) : null,
    lastOkAt: isoOrNull(okRow?.ended_at), lastOkKind: okRow ? (okRow.kind as 'full' | 'diff') : null,
    walLastAt, restoreTestAt: isoOrNull(rt?.ended_at), recoverPoint: isoOrNull(rt?.recover_point),
  };
}

const HOST_JOBS: Readonly<Record<string, string[]>> = { backup: ['full', 'diff'], 'backup.restore-test': ['restore-test'] };

async function readJobs(db: Db, q: (s: ReturnType<typeof sql>) => Promise<Row[]>, queues: Readonly<Record<string, string>>): Promise<Record<string, JobRunFacts>> {
  const out: Record<string, JobRunFacts> = {};
  for (const j of OPS_JOBS) {
    const kinds = HOST_JOBS[j.key];
    if (kinds) {
      const list = sql.raw(kinds.map((k) => `'${k}'`).join(', '));
      const [last] = await q(sql`select coalesce(ended_at, started_at) as at, result, error from ops.backup_runs where kind in (${list}) order by started_at desc limit 1`);
      const [ok] = await q(sql`select ended_at from ops.backup_runs where kind in (${list}) and result = 'ok' order by started_at desc limit 1`);
      if (!last) continue;
      const lastResult: OpsJobResult = last.result === 'ok' ? 'ok' : last.result === 'running' ? 'running' : 'fail';
      // 오류 원문은 내보내지 않는다(§8.8 · TP6201-02) — 허용된 코드의 고정 문구만
      out[j.key] = { lastOkAt: isoOrNull(ok?.ended_at), lastResult, lastAt: isoOrNull(last.at), retryExhausted: lastResult === 'fail', note: lastResult === 'fail' ? backupErrorText(last.error) : null };
      continue;
    }
    const [last] = await q(sql`select coalesce(ended_at, started_at) as at, result, queue_job_id from ops.job_runs where job = ${j.key} order by started_at desc, id desc limit 1`);
    // 최신 기록이 미확인이면 이전 성공으로 대체하지 않는다. 빈 측정은 알림 판정까지 unk다(D-187).
    if (!last?.queue_job_id) continue;
    const lastResult = last.result as OpsJobResult;
    const state = lastResult === 'ok' ? 'completed' : (await queueJobState(db, queues[j.key], last.queue_job_id))?.state;
    if (!state || (lastResult === 'fail' && state !== 'failed')) continue;
    const [ok] = await q(sql`select ended_at from ops.job_runs where job = ${j.key} and result = 'ok' order by started_at desc limit 1`);
    out[j.key] = {
      lastOkAt: isoOrNull(ok?.ended_at), lastResult, lastAt: isoOrNull(last.at), retryExhausted: state === 'failed',
      note: lastResult === 'retry' || lastResult === 'killed' ? '1건 다시 시도' : lastResult === 'fail' ? '재시도 소진' : null,
    };
  }
  return out;
}
