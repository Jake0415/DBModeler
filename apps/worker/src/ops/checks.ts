// SC-OPS 5분 점검 — 측정값 → 점검 결과(T-P6-201, 04 §3.5 · §8.4 ~ §8.6 · §8.10 T-09). 순수 함수: DB · 파일 · 시계 없음(now는 측정값이 가진다).
// 판정은 @neodb/rules ops*Level · opsJobAlertInput, 알림 글은 @neodb/domain opsAlertWhat(목업 글) — 목업에 글이 없는 키만 여기서 같은 꼴(무엇이 · 무엇을)로 만든다.
//
// 저장 값(ops.checks.value) — 상태 API(apps/api src/ops/ops-status.ts)가 읽는 모양. 바꾸면 둘을 함께(시험 apps/worker/test/ops/status-roundtrip.test.ts가 잇는다):
//   disk.{data · pgwal · log}: { usedBytes, totalBytes, pct }        db.conn: { used, max }        db.size: { bytes }
//   queue: { wait, run, fail24 }                                     clock: { driftMs, ntpSynced }  version: { version, same }
//   cert.tls: { until, daysLeft }                                    restart: { services: { 이름: { restarts1h, uptimeSec, version } } }
//   backup.run: { lastOkAt, lastOkKind, lastTryAt, lastTryOk }       backup.wal: { lastAt }        backup.verify: { at, point }
//   jobs.{OPS_JOBS key}: { lastOkAt, lastResult, lastAt, note }      checks.stale: {}
//   읽기 실패(mode error)는 writer가 { readFailed: true }를 덧붙인다(값은 마지막으로 읽은 것 그대로).
import {
  OPS_DISKS, OPS_JOBS, OPS_LIMITS, OPS_SERVICES, OPS_THRESHOLDS, opsAlertWhat, opsAtText,
  type OpsCheckKey, type OpsDiskKey, type OpsJobResult, type OpsLevel, type OpsQueue,
} from '@neodb/domain';
import {
  opsBackupLevel, opsCertLevel, opsClockLevel, opsDbConnLevel, opsDiskLevel, opsFreshness, opsJobAlertInput, opsJobLevel, opsQueueLevel, opsRestartLevel, opsWalLevel,
} from '@neodb/rules';

/** 호스트 요약(/var/lib/neodb/host-summary.json — §8.5, 호스트 예약 실행기가 5분마다 쓴다) 중 점검이 쓰는 칸 */
export interface HostSummary {
  at: string;
  disks: Partial<Record<OpsDiskKey, { usedBytes: number; totalBytes: number }>>;
  ntpSynced: boolean | null;
  services: Record<string, { restarts1h: number; uptimeSec: number | null; version?: string | null }>;
}
/** 정기 작업 한 줄의 실행 기록 요약(ops.job_runs · ops.backup_runs에서) */
export interface JobRunFacts { lastOkAt: string | null; lastResult: OpsJobResult | null; lastAt: string | null; retryExhausted: boolean; note: string | null }
export interface BackupFacts {
  /** 마지막 전체 · 차등 시도(끝난 것) */
  lastTryAt: string | null; lastTryOk: boolean | null; lastTryError: string | null;
  lastOkAt: string | null; lastOkKind: 'full' | 'diff' | null;
  /** pg_stat_archiver 마지막 보관 시각 */
  walLastAt: string | null;
  /** 마지막 복구 시험 성공 · 그때 확인된 복구점 */
  restoreTestAt: string | null; recoverPoint: string | null;
}
/** 측정값 — null = 출처 없음(아직 · 설정 안 됨), 'error' = 읽지 못함 */
export interface OpsMeasures {
  now: Date;
  host: HostSummary | null | 'error';
  db: { connUsed: number; connMax: number; sizeBytes: number; driftMs: number } | null | 'error';
  queue: OpsQueue | null | 'error';
  backup: BackupFacts | 'error';
  /** OPS_JOBS key → 기록 요약(없으면 기록 없음) */
  jobs: Record<string, JobRunFacts>;
  cert: { until: string; daysLeft: number } | null | 'error';
  /** 설치 묶음 매니페스트 대조(TP6201-09) — same null = 근거 없음(확인 안 됨), mismatch = 기대와 다른 것(서비스 · 스키마) */
  version: { version: string | null; same: boolean | null; mismatch?: string[]; unknown?: string[] } | null;
  /** ops.service_starts 1시간 안 시작 수(서비스별) — 호스트 요약이 없을 때 재시작 수 */
  restarts: Record<string, number>;
}

/** write = 저장 · 전이, error = 읽기 실패 표시(전이 없음), skip = 출처 없음(쓰지 않음 — 화면은 측정 안 됨) */
export type OpsCheckMode = 'write' | 'error' | 'skip';
export interface OpsCheckResult {
  key: OpsCheckKey;
  level: OpsLevel;
  value: Record<string, unknown>;
  message: string;
  measuredAt: string;
  /** rules opsAlertStep에 넣는 값(정기 작업은 opsJobAlertInput — 화면 수준과 다르다) */
  input: OpsLevel | 'stale';
  /** 이 결과로 알림을 열거나 올릴 때의 글(수준이 주의 · 장애일 때만) */
  what: string | null;
  mode: OpsCheckMode;
}

const clip = (s: string) => (s.length > OPS_LIMITS.whatMax ? `${s.slice(0, OPS_LIMITS.whatMax - 1)}…` : s);
const pctOf = (d: { usedBytes: number; totalBytes: number }) => (d.totalBytes > 0 ? Math.min(100, Math.max(0, Math.round((d.usedBytes / d.totalBytes) * 100))) : 0);
const bad = (l: OpsLevel) => l === 'warn' || l === 'fail';
const JOB_NOTE_RETRY = '1건 다시 시도';

/** 목업에 글이 없는 키의 알림 글(디자인 가이드 §11.2 — 무엇이 · 무엇을) */
const DISK_WHAT: Readonly<Record<Exclude<OpsDiskKey, 'data'>, (pct: number) => string>> = {
  pgwal: (pct) => `WAL 보관 대기 저장 공간 ${pct}% — 백업 저장소 연결과 WAL 보관을 확인하세요.`,
  log: (pct) => `로그 저장 공간 ${pct}% — 오래된 로그를 정리하거나 저장 공간을 늘리세요.`,
};
const jobWhy = (f: JobRunFacts): string =>
  f.lastResult === 'fail' ? '재시도까지 모두 실패했습니다'
    : f.lastResult === 'missed' ? '예약 시각에 돌지 않았습니다'
      : f.lastResult === 'killed' ? '강제 종료된 뒤 재시도가 모두 끝났습니다'
        : '기준 주기의 두 배가 넘도록 성공하지 않았습니다';

export function evaluateChecks(m: OpsMeasures): OpsCheckResult[] {
  const now = m.now;
  const nowIso = now.toISOString();
  const out: OpsCheckResult[] = [];
  const add = (r: Omit<OpsCheckResult, 'message' | 'input' | 'what'> & Partial<Pick<OpsCheckResult, 'message' | 'input' | 'what'>>) =>
    out.push({ message: '', input: r.mode === 'write' ? r.level : 'unk', what: null, ...r, ...(r.what ? { what: clip(r.what) } : {}) });
  const unread = (key: OpsCheckKey, src: unknown) => add({ key, level: 'unk', value: {}, measuredAt: nowIso, mode: src === 'error' ? 'error' : 'skip' });

  // 저장 공간 — 호스트 요약(60분 유효)
  const host = m.host;
  const hostStale = host && host !== 'error' ? opsFreshness(host.at, now, { staleMin: OPS_LIMITS.hostSummaryStaleMin }) !== 'fresh' : false;
  for (const d of OPS_DISKS) {
    const v = host && host !== 'error' ? host.disks[d.key] : undefined;
    if (!host || host === 'error' || !v) { unread(d.check, host === 'error' ? 'error' : null); continue; }
    const pct = pctOf(v);
    const level = opsDiskLevel(pct);
    const what = !bad(level) ? null : d.key === 'data' ? opsAlertWhat({ key: 'disk.data', level, pct }) : DISK_WHAT[d.key](pct);
    add({ key: d.check, level, value: { usedBytes: v.usedBytes, totalBytes: v.totalBytes, pct }, measuredAt: host.at, mode: 'write', input: hostStale ? 'stale' : level, what });
  }

  // DB 연결 · 크기 · 시각
  const db = m.db;
  if (!db || db === 'error') {
    unread('db.conn', db); unread('db.size', db);
  } else {
    const level = opsDbConnLevel(db.connUsed, db.connMax);
    const pct = db.connMax ? Math.round((db.connUsed / db.connMax) * 100) : 0;
    add({ key: 'db.conn', level, value: { used: db.connUsed, max: db.connMax }, measuredAt: nowIso, mode: 'write',
      what: bad(level) ? `DB 연결 ${db.connUsed} / ${db.connMax}(${pct}%) — 연결이 모자라면 화면 요청이 실패할 수 있습니다. 서버에서 neodb.sh status로 확인하세요.` : null });
    add({ key: 'db.size', level: 'ok', value: { bytes: db.sizeBytes }, measuredAt: nowIso, mode: 'write', input: 'unk' });
  }
  const ntp = host && host !== 'error' ? host.ntpSynced : null;
  if (!db || db === 'error') unread('clock', db);
  else {
    const level = opsClockLevel(db.driftMs);
    add({ key: 'clock', level, value: { driftMs: db.driftMs, ntpSynced: ntp }, measuredAt: nowIso, mode: 'write',
      what: bad(level) ? `서버 시각이 DB와 ${(Math.abs(db.driftMs) / 1000).toFixed(1)}초 다릅니다 — 서버(호스트) 시각 동기화(NTP)를 확인하세요.` : null });
  }

  // 작업 대기열
  const q = m.queue;
  if (!q || q === 'error') unread('queue', q);
  else {
    const level = opsQueueLevel(q);
    add({ key: 'queue', level, value: { ...q }, measuredAt: nowIso, mode: 'write',
      what: bad(level) ? `작업 대기열 — 대기 ${q.wait}건 · 24시간 실패 ${q.fail24}건. 엑셀 검사 · 산출물 · 메일이 늦어질 수 있습니다.` : null });
  }

  // 백업(§8.4 — 넷을 따로)
  const b = m.backup;
  if (b === 'error') { unread('backup.run', 'error'); unread('backup.wal', 'error'); unread('backup.verify', 'error'); }
  else {
    const level = opsBackupLevel({ lastOkAt: b.lastOkAt, lastTryOk: b.lastTryOk }, now);
    const what = !bad(level) ? null
      : b.lastTryOk === false
        ? opsAlertWhat({ key: 'backup.run', level: 'fail', when: opsAtText(b.lastTryAt), why: b.lastTryError ?? '원인 확인 필요', lastOk: opsAtText(b.lastOkAt) })
        : `백업이 ${OPS_THRESHOLDS.backupOkHours}시간 넘게 성공하지 않았습니다 — 백업 저장소 연결을 확인하세요.`;
    add({ key: 'backup.run', level, value: { lastOkAt: b.lastOkAt, lastOkKind: b.lastOkKind, lastTryAt: b.lastTryAt, lastTryOk: b.lastTryOk }, measuredAt: nowIso, mode: 'write', what });
    const wal = opsWalLevel(b.walLastAt, now);
    const walMin = b.walLastAt ? Math.floor((now.getTime() - new Date(b.walLastAt).getTime()) / 60_000) : 0;
    add({ key: 'backup.wal', level: wal, value: { lastAt: b.walLastAt }, measuredAt: nowIso, mode: 'write', what: bad(wal) ? opsAlertWhat({ key: 'backup.wal', level: 'fail', min: walMin }) : null });
    add({ key: 'backup.verify', level: b.restoreTestAt ? 'ok' : 'unk', value: { at: b.restoreTestAt, point: b.recoverPoint }, measuredAt: nowIso, mode: 'write', input: 'unk' });
  }

  // 인증서(사용자가 받는 체인 — §8.5)
  const c = m.cert;
  if (!c || c === 'error') unread('cert.tls', c);
  else {
    const level = opsCertLevel(c.daysLeft);
    add({ key: 'cert.tls', level, value: { until: c.until, daysLeft: c.daysLeft }, measuredAt: nowIso, mode: 'write',
      what: bad(level) ? opsAlertWhat({ key: 'cert.tls', level: level as 'warn' | 'fail', days: c.daysLeft, until: c.until }) : null });
  }

  // 버전(§8.5 · TP6201-09 — 설치 묶음 매니페스트의 서비스별 기대 버전 · 스키마 호환 범위와 대조, 근거가 없으면 확인 안 됨 — 전이 없음)
  if (!m.version) unread('version', null);
  else {
    const v = m.version;
    const level: OpsLevel = v.same === true ? 'ok' : v.same === false ? 'fail' : 'unk';
    const diff = v.mismatch?.length ? `(${v.mismatch.slice(0, 5).join(' · ')})` : '';
    // 확인 안 됨의 이유(TP6G7E-02 — 스키마 수준 권한 · 연결 없음)는 점검 글(message)에 남긴다
    add({ key: 'version', level, value: { version: v.version, same: v.same }, message: level === 'unk' && v.unknown?.length ? clip(v.unknown.join(' · ')) : '', measuredAt: nowIso, mode: 'write', input: level === 'unk' ? 'unk' : level,
      what: bad(level) ? `서비스 버전이 설치 묶음과 다릅니다${diff} — 업그레이드가 끝났는지 서버에서 neodb.sh status로 확인하세요.` : null });
  }

  // 재시작(호스트 요약 우선 — 없으면 DB 시작 기록, §8.1 ‘호스트에서 센다’)
  const svc: Record<string, { restarts1h: number; uptimeSec: number | null; version: string | null }> = {};
  for (const s of OPS_SERVICES) {
    const h = host && host !== 'error' && !hostStale ? host.services[s.name] : undefined;
    const n = Math.max(h?.restarts1h ?? 0, m.restarts[s.name] ?? 0);
    svc[s.name] = { restarts1h: n, uptimeSec: h?.uptimeSec ?? null, version: h?.version ?? null };
  }
  const worst = Object.entries(svc).reduce<[string, number]>((a, [k, v]) => (v.restarts1h > a[1] ? [k, v.restarts1h] : a), ['', 0]);
  const rl = opsRestartLevel(worst[1]);
  add({ key: 'restart', level: rl, value: { services: svc }, measuredAt: nowIso, mode: 'write',
    what: bad(rl) ? opsAlertWhat({ key: 'restart', level: rl as 'warn' | 'fail', service: worst[0], count: worst[1] }) : null });

  // 정기 작업(T-09 — 화면 수준은 opsJobLevel, 알림 입력은 opsJobAlertInput)
  for (const j of OPS_JOBS) {
    const f = m.jobs[j.key];
    const facts = { everyMin: j.everyMin, lastOkAt: f?.lastOkAt ?? null, lastResult: f?.lastResult ?? null };
    const level = opsJobLevel(facts, now);
    const input = opsJobAlertInput({ ...facts, retryExhausted: f?.retryExhausted ?? false }, now);
    const note = f?.note ?? (f?.lastResult === 'retry' || f?.lastResult === 'killed' ? JOB_NOTE_RETRY : null);
    add({ key: `jobs.${j.key}`, level, value: { lastOkAt: facts.lastOkAt, lastResult: facts.lastResult, lastAt: f?.lastAt ?? null, note }, measuredAt: nowIso, mode: 'write', input,
      what: input === 'fail' ? `${j.name}(${j.cycle}) 정기 작업이 ${jobWhy(f ?? { lastOkAt: null, lastResult: null, lastAt: null, retryExhausted: false, note: null })}. 서버에서 neodb.sh logs neodb-job-worker로 확인하세요.` : null });
  }

  // 점검 멈춤(checks.stale) — 점검이 돌았다는 표시. api가 연 ‘점검 멈춤’ 알림은 이 ok가 3번 이어지면 닫힌다(rules opsAlertStep)
  add({ key: 'checks.stale', level: 'ok', value: {}, measuredAt: nowIso, mode: 'write' });
  return out;
}
