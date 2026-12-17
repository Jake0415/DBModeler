/**
 * SC-OPS 시스템 상태 · 점검 페이지 계약(T-P6-102) — 형식 · 값 목록 · 기준값 · 문구.
 *
 * 기준(앞이 우선): docs/arch/04-ops-self-check-plan.md §8(Codex 검토 반영) → §3 → 목업 docs/ux/mockups/ops-status.html · maintenance.html(문구 = 목업 글자 그대로)
 * → 추적 BH-ops-status-001 ~ 036 · 설계 01 §13.7(복구 · 내부망 · 작업 동시성 상한) · §8(관측).
 * 이 화면은 관제 시스템이 아니다 — 서비스(job-worker)가 5분마다 스스로 확인한 결과(ops.checks)를 보여 줄 뿐이다(§3.7 · 목업 하단 안내).
 *
 * 누가 무엇을(201 · 401이 이어받음):
 *   job-worker(201) — 5분마다 점검(§3.5 · §8.5)을 돌려 ops.checks를 갱신하고, 알림 전이(@neodb/rules opsAlertStep)를 ops.alerts에 같은 트랜잭션으로 반영 · 앱 알림(notify kind 'sys').
 *   api(201)        — GET /api/v1/ops/status(OpsStatus · 2초 제한 · 부분 응답) · GET /api/v1/ops/alerts · POST /api/v1/ops/alerts/{alertId}/ack(감사 ‘운영 알림 확인’). 권한 settings.
 *   web(401)        — 목업 ops-status.html 그대로(rules opsBanner · opsTiles · 이 파일의 OPS_TEXT · ops*Text).
 *   점검 페이지      — maintenance.html은 neodb-web(nginx)가 502 · 503 · 504에 직접 내보내는 **정적 파일**이다(앱 스크립트 · API 없음, §3.7 · §8.3).
 *                     켬 · 끔 · 예정 시각을 바꾸는 API는 목업에 없다 — 만들지 않는다(OPS_MAINTENANCE 주석).
 */
import type { Role } from './index.js';

/** 상태 — ok 정상 · warn 주의 · fail 장애 · unk 확인 안 됨(목업 ST) */
export const OPS_LEVELS = ['ok', 'warn', 'fail', 'unk'] as const;
export type OpsLevel = (typeof OPS_LEVELS)[number];
export const OPS_LEVEL_NAME: Readonly<Record<OpsLevel, string>> = Object.freeze({ ok: '정상', warn: '주의', fail: '장애', unk: '확인 안 됨' });

/**
 * 값의 신선도(§8.6 · BH-ops-status-022) — 상태 API가 요청 때 판단한다(rules opsFreshness).
 * fresh 15분 안 · stale 15분보다 오래됨 · none 한 번도 측정 못 함 · error 결과를 읽지 못함. 오래된 값을 ‘정상’으로 보여 주지 않는다.
 */
export const OPS_FRESHNESS = ['fresh', 'stale', 'none', 'error'] as const;
export type OpsFreshness = (typeof OPS_FRESHNESS)[number];
export const OPS_FRESHNESS_NAME: Readonly<Record<OpsFreshness, string>> = Object.freeze({ fresh: '', stale: '오래됨', none: '측정 안 됨', error: '읽기 실패' });
export const OPS_FRESHNESS_TIP: Readonly<Record<OpsFreshness, string>> = Object.freeze({
  fresh: '',
  stale: '마지막 확인이 15분보다 오래됨 — 확인 작업이 멈췄을 수 있음',
  none: '아직 한 번도 확인하지 못함',
  error: '확인 결과를 읽지 못함',
});

/**
 * 화면 카드(목업 os-card 머리 — 카드마다 ‘마지막 확인 {시각}’ + 신선도 배지, BH-ops-status-022). 값의 출처가 다르면 측정 시각 · 신선도도 따로:
 * svc 서비스(/readyz · 호스트 요약 재시작) · backup 백업 · disk 저장 공간(호스트 요약 — 60분) · queue 작업 대기열 · jobs 정기 작업 · etc 인증서 · 시각 · 버전.
 * 목업 ‘작업 대기열 · 정기 작업’ 카드 머리는 queue를 쓴다(목업 os-job-m = 대기열 값 유무). 리뷰 TP6102-02.
 */
export const OPS_CARD_KEYS = ['svc', 'backup', 'disk', 'queue', 'jobs', 'etc'] as const;
export type OpsCardKey = (typeof OPS_CARD_KEYS)[number];
export const OPS_CARD_NAME: Readonly<Record<OpsCardKey, string>> = Object.freeze({
  svc: '서비스', backup: '백업', disk: '저장 공간', queue: '작업 대기열', jobs: '정기 작업', etc: '인증서 · 시각 · 버전',
});
/** 카드 하나의 측정 시각(없으면 null) · 신선도(상태 API가 요청 때 rules opsFreshness로 판단) */
export interface OpsCard { at: string | null; fresh: OpsFreshness }

/**
 * 복구 가능 시점을 보여 주는지 · 못 보여 주면 왜(§8.4 ③ · §8.10 T-06, BH-ops-status-024 — 리뷰 TP6102-04).
 * verified = 복구 시험으로 확인된 시각 + WAL 보관 정상 → 시각 표시 / not-tested = 복구 시험 기록 없음 / wal-fail = WAL 보관 끊김(과거 복구 시험이 성공했어도)
 * / wal-unk = WAL 보관 상태를 모름. verified가 아니면 recoverPoint는 null(화면 ‘확인 안 됨’ + 이 툴팁) — 추정 시각을 보여 주지 않는다.
 */
export const OPS_RECOVER_WHYS = ['verified', 'not-tested', 'wal-fail', 'wal-unk'] as const;
export type OpsRecoverWhy = (typeof OPS_RECOVER_WHYS)[number];
export const OPS_RECOVER_WHY_TIP: Readonly<Record<OpsRecoverWhy, string>> = Object.freeze({
  verified: '',
  'not-tested': '복구 시험으로 확인된 복구점이 아직 없습니다.',
  'wal-fail': 'WAL 보관이 끊겨 복구 시험 뒤 변경분을 되돌릴 수 있는지 확인되지 않습니다.',
  'wal-unk': 'WAL 보관 상태를 확인하지 못해 복구 가능 시점을 확인할 수 없습니다.',
});

/** 알림 수준 — 알림은 주의 · 장애만 연다(§8.7) */
export const OPS_ALERT_LEVELS = ['warn', 'fail'] as const;
export type OpsAlertLevel = (typeof OPS_ALERT_LEVELS)[number];
/** 알림 상태 — open 열림 · resolved 해결(ok 3회 연속, §8.7) */
export const OPS_ALERT_STATES = ['open', 'resolved'] as const;
export type OpsAlertState = (typeof OPS_ALERT_STATES)[number];

/**
 * 점검 키(§3.5 · 목업 열린 알림 ‘항목’) — ops.checks.key · ops.alerts.key.
 * jobs.<작업 키>(OPS_JOBS.key)는 정기 작업마다 하나(기준 주기 × 2 넘게 성공 없음 → 장애).
 */
export const OPS_CHECK_KEYS = [
  'disk.data', 'disk.pgwal', 'disk.log', 'db.size', 'db.conn', 'queue', 'backup.run', 'backup.wal', 'backup.verify', 'cert.tls', 'restart', 'clock', 'version', 'checks.stale',
] as const;
export type OpsCheckKey = (typeof OPS_CHECK_KEYS)[number] | `jobs.${string}`;
/** 알림을 여는 키(표시 전용 db.size · backup.verify 빼고 전부 + jobs.*) */
export const OPS_ALERT_KEYS: readonly OpsCheckKey[] = OPS_CHECK_KEYS.filter((k) => k !== 'db.size' && k !== 'backup.verify');
/** 키 꼴 — 소문자로 시작, 점으로 나눈 소문자 · 숫자 · 하이픈 마디(restart · disk.data · jobs.iam.expire-accounts). DB 제약과 같다 */
export const OPS_KEY_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/;
export const isOpsCheckKey = (k: string): k is OpsCheckKey => (OPS_CHECK_KEYS as readonly string[]).includes(k) || (k.startsWith('jobs.') && OPS_KEY_RE.test(k));

/** 감사 — 알림 확인(BH-ops-status-019, 목업 pushAudit act). 관리 기록(kind admin), 대상 = 알림 키, 사유 = 알림 글 */
export const OPS_ALERT_ACK_ACT = '운영 알림 확인';

/** 서비스(컨테이너) — 목업 서비스 표 순서 · 이름 · 하는 일. 운영 compose 서비스 이름과 같다(infra/compose.prod.yml — 701) */
export const OPS_SERVICES = [
  { name: 'neodb-web', role: '사용자 입구 (HTTPS)' },
  { name: 'neodb-api-1', role: '업무 API' },
  { name: 'neodb-api-2', role: '업무 API (두 번째)' },
  { name: 'neodb-erd-collab', role: 'ERD 공동 편집' },
  { name: 'neodb-job-worker', role: '뒤에서 도는 작업' },
  { name: 'neodb-postgres', role: '데이터베이스' },
] as const;
export type OpsServiceName = (typeof OPS_SERVICES)[number]['name'];

/** 저장 공간 칸(호스트 요약 host-summary.json — §8.5, worker는 /data를 붙이지 않는다) */
export const OPS_DISKS = [
  { key: 'data', check: 'disk.data', name: '데이터 (DB · 파일)' },
  { key: 'pgwal', check: 'disk.pgwal', name: 'WAL 보관 대기' },
  { key: 'log', check: 'disk.log', name: '로그' },
] as const;
export type OpsDiskKey = (typeof OPS_DISKS)[number]['key'];

/**
 * 정기 작업(목업 정기 작업 표 — 이름 · 주기 글은 목업 그대로). everyMin = 기준 주기(분) — 마지막 성공이 기준 × 2를 넘으면 jobs.<key> 장애(§3.5).
 * key는 worker 작업 이름(§3.9). 실제 예약 시각은 worker(201)가 이 표와 맞춘다 — 다르면 이 표(목업)가 기준.
 */
export const OPS_JOBS = [
  { key: 'backup', name: '백업 (전체 · 차등)', cycle: '매일 02:10', everyMin: 1440 },
  { key: 'iam.expire-accounts', name: '사용 기한 만료 처리', cycle: '매일 00:05', everyMin: 1440 },
  { key: 'org.expire-admin-requests', name: '관리 변경 확인 7일 만료', cycle: '매시 정각', everyMin: 60 },
  { key: 'iam.cleanup-sessions', name: '오래된 세션 정리', cycle: '매시 30분', everyMin: 60 },
  { key: 'files.retention', name: '업로드 보존 기한 정리', cycle: '매일 03:30', everyMin: 1440 },
  { key: 'model.projection-verify', name: '투영 재검증', cycle: '매일 04:00', everyMin: 1440 },
  { key: 'backup.restore-test', name: '복구 시험 (분기)', cycle: '분기 첫 일요일', everyMin: 92 * 1440 },
] as const;
export type OpsJobKey = (typeof OPS_JOBS)[number]['key'];

/** 백업 실행 종류(ops.backup_runs.kind — §3.3 + 복구 시험 §8.4 ③). 화면 ‘최근 실행’은 full · diff만(전체 · 차등) */
export const OPS_BACKUP_KINDS = ['full', 'diff', 'wal-check', 'file-replicate', 'file-snapshot', 'restore-test'] as const;
export type OpsBackupKind = (typeof OPS_BACKUP_KINDS)[number];
export const OPS_BACKUP_KIND_NAME: Readonly<Partial<Record<OpsBackupKind, string>>> = Object.freeze({ full: '전체', diff: '차등' });
/** 백업 실행 결과 — running 진행 중(끝 시각 없음) */
export const OPS_RUN_RESULTS = ['running', 'ok', 'fail'] as const;
export type OpsRunResult = (typeof OPS_RUN_RESULTS)[number];
/**
 * 정기 작업 실행 결과(ops.job_runs.result — §3.9 · §8.10 T-09 ‘각각 다르게 기록’):
 * running 실행 중 · ok 성공 · retry 실패 뒤 다시 시도 예정 · fail 재시도 소진 · killed 실행 중 강제 종료 · missed 다운타임 중 예약 누락.
 * 알림은 소진(fail)과 누락(missed)만 — 다시 시도 중(retry · killed)은 주의(목업 ‘1건 다시 시도’).
 */
export const OPS_JOB_RESULTS = ['running', 'ok', 'retry', 'fail', 'killed', 'missed'] as const;
export type OpsJobResult = (typeof OPS_JOB_RESULTS)[number];

/**
 * 기준값 — §3.5 점검 표(§8이 바꾼 것 반영) · 목업 요약 칸 · 툴팁.
 * disk % 70 주의 · 80 장애 / 인증서 남은 날 60 주의 · 30 장애 / 대기열: 24시간 실패 5건 이상 장애 · 1건 이상 또는 대기 30건 초과 주의(목업 요약 칸)
 * 재시작(1시간 안): 1 ~ 3번 주의 · 3번 초과 장애(목업 표 색 · §3.5 ‘3 초과’) / DB 연결 70 · 90% / 시각 차 2초 · 30초 / WAL 마지막 보관 10분 초과 장애(§8.4 RPO)
 */
export const OPS_THRESHOLDS = Object.freeze({
  disk: Object.freeze({ warn: 70, fail: 80 }),
  certDays: Object.freeze({ warn: 60, fail: 30 }),
  queue: Object.freeze({ waitWarn: 30, fail24Warn: 1, fail24Fail: 5 }),
  restarts1h: Object.freeze({ warn: 1, fail: 4 }),
  dbConnPct: Object.freeze({ warn: 70, fail: 90 }),
  clockMs: Object.freeze({ warn: 2000, fail: 30000 }),
  walMin: 10,
  /** 마지막 전체 · 차등 성공이 이보다 오래되면 backup.run 장애(§3.4) */
  backupOkHours: 26,
});

/**
 * 시간 · 횟수 상한(§8.6 · §8.7 · §8.5).
 * checkEveryMin 점검 주기 · staleMin 오래됨 · hostSummaryStaleMin 호스트 요약 없음(저장 공간 ‘측정 안 됨’) · checksStoppedMin api가 ‘점검 멈춤’(checks.stale) 알림을 여는 때
 * renotifyHours 다시 알림 · okToResolve ok 연속 횟수로 해결 · failToOpen fail 연속 횟수로 열림(warn은 1회) · statusTimeoutMs 상태 API 전체 제한 · checkTimeoutMs 점검 하나 제한
 * backupRuns 화면 ‘최근 실행’ 수 · alertsList 알림 목록 한 번 최대 · keepDays ops 기록 보관(§3.3 1년)
 */
export const OPS_LIMITS = Object.freeze({
  checkEveryMin: 5, staleMin: 15, hostSummaryStaleMin: 60, checksStoppedMin: 30, renotifyHours: 24, okToResolve: 3, failToOpen: 2,
  statusTimeoutMs: 2000, checkTimeoutMs: 10000, backupRuns: 5, alertsList: 200, keepDays: 365, whatMax: 500,
});

/** 알림 받는 사람(§3.6 · §8.7) — 사용 중 · 기한 안 · settings 권한(Admin). 기관 담당자(owner)는 아래 키 · 수준부터 함께(목업 ‘받는 사람’ 칸) */
export const OPS_ALERT_ROLES: readonly Role[] = ['admin'];
export const OPS_OWNER_ALSO: Readonly<Partial<Record<OpsCheckKey, OpsAlertLevel>>> = Object.freeze({
  'cert.tls': 'warn', 'backup.run': 'fail', 'backup.wal': 'fail', 'disk.data': 'fail',
});

/**
 * 알림 통지 outbox(T-P6-103 — 201 요청): worker가 알림 전이 트랜잭션에서 writeOutbox({ topic: OPS_ALERT_OUTBOX_TOPIC, bizKey: opsAlertBizKey(…), payload })
 * 를 넣고 pg_notify로 깨운다. 토픽 값은 OUTBOX_TOPICS(approval.ts)에도 있다. payload = OpsAlertOutboxPayload.
 */
export const OPS_ALERT_OUTBOX_TOPIC = 'ops.alert' as const;
export interface OpsAlertOutboxPayload {
  alertId: string;
  /** 전이 사건 — 소문자 · 붙임표(예: open · raise · resolve · renotify) */
  event: string;
  key: OpsCheckKey;
  level: OpsAlertLevel;
}
const OPS_ALERT_EVENT_RE = /^[a-z][a-z-]{0,31}$/;
const OPS_ALERT_ID_RE = /^[0-9A-Za-z-]{1,64}$/;
/** 업무 키 `ops:<알림 id>:<사건>:<회차>` — 같은 전이를 다시 넣어도 한 번만(outbox biz_key 고유). 회차 = 1 이상 정수(같은 사건의 재통지 순번) */
export function opsAlertBizKey(alertId: string | number, event: string, round: number): string {
  const id = String(alertId);
  if (!OPS_ALERT_ID_RE.test(id)) throw new Error(`알림 id 꼴이 아님: ${id}`);
  if (!OPS_ALERT_EVENT_RE.test(event)) throw new Error(`사건 이름 꼴이 아님: ${event}`);
  if (!Number.isSafeInteger(round) || round < 1) throw new Error(`회차는 1 이상 정수: ${round}`);
  return `ops:${id}:${event}:${round}`;
}

// ---- 응답 형식(GET /api/v1/ops/status — 계약 조각 ops.openapi.json OpsStatus와 같다) ----

export interface OpsService {
  name: string;
  role: string;
  /** 응답함 ok · 응답 없음 fail · 확인 안 됨 unk(2초 안에 답 없음 — §8.5) */
  level: 'ok' | 'fail' | 'unk';
  uptimeSec: number | null;
  /** 1시간 안 재시작 수(호스트 요약 — §8.1) */
  restarts1h: number;
  version: string | null;
}
export interface OpsBackup {
  /** 마지막 성공한 전체 · 차등 */
  lastOkAt: string | null;
  lastOkKind: 'full' | 'diff' | null;
  /** 마지막 시도 결과(실패면 fail) */
  level: OpsLevel;
  walLastAt: string | null;
  walLevel: OpsLevel;
  /**
   * 검증된 복구점 — 복구 시험으로 확인된 시각이고 WAL 보관이 정상(walLevel ok)일 때만(§8.4 ③ · §8.10 T-06 · 추정 시각 금지).
   * 그 밖에는 null(‘확인 안 됨’) — 이유는 recoverWhy. rules opsRecoverPoint가 둘을 함께 만든다.
   */
  recoverPoint: string | null;
  recoverWhy: OpsRecoverWhy;
  restoreTestAt: string | null;
  repoFreeBytes: number | null;
  repoFreePct: number | null;
}
export interface OpsBackupRun { id: string; at: string; kind: 'full' | 'diff'; ok: boolean; durationSec: number | null; sizeBytes: number | null }
export interface OpsDisk { key: OpsDiskKey; name: string; usedBytes: number; totalBytes: number; pct: number }
export interface OpsQueue { wait: number; run: number; fail24: number }
export interface OpsJob { key: string; name: string; cycle: string; level: OpsLevel; at: string | null; note: string | null }
/** 알림 확인 — byId는 확인한 계정(계정을 지우면 null, 이름 · 시각은 남음) */
export interface OpsAck { byId: string | null; byName: string; at: string }
/** GET /api/v1/ops/alerts 한 쪽 */
export interface OpsAlertPage { items: OpsAlert[]; nextCursor: string | null }
export interface OpsAlert {
  id: string;
  key: string;
  level: OpsAlertLevel;
  state: OpsAlertState;
  what: string;
  since: string;
  last: string;
  /** 받는 사람 역할(표시: ROLE_NAME을 ‘ · ’로) */
  to: Role[];
  count: number;
  ack: OpsAck | null;
  resolvedAt: string | null;
  rev: number;
}
export interface OpsStatus {
  /** 마지막 점검 시각(ops.checks 중 가장 최근) — 한 번도 없으면 null */
  at: string | null;
  fresh: OpsFreshness;
  nextCheckAt: string | null;
  services: OpsService[];
  db: { connUsed: number | null; connMax: number | null; sizeBytes: number | null };
  backup: OpsBackup;
  runs: OpsBackupRun[];
  /** 호스트 요약이 없거나 못 읽으면 null(cards.disk = none · error) */
  disk: OpsDisk[] | null;
  /** 못 읽으면 null(cards.queue = none · error) */
  queue: OpsQueue | null;
  jobs: OpsJob[];
  cert: { level: OpsLevel; until: string | null; daysLeft: number | null };
  clock: { level: OpsLevel; driftMs: number | null; ntpSynced: boolean | null };
  version: { level: OpsLevel; version: string | null; same: boolean | null };
  bundle: { name: string; signed: boolean } | null;
  /** 열린 알림(처음 발생 순) */
  alerts: OpsAlert[];
  /**
   * 카드마다 측정 시각 · 신선도(BH-ops-status-022 · 027 · 029, 리뷰 TP6102-02). 요약 칸 · 배너는 이 값을 반영한다(rules opsTiles · opsBanner) —
   * 오래됨 · 측정 안 됨 · 읽기 실패인 카드의 마지막 값은 ‘정상’으로 보이지 않는다. at · fresh(위)는 점검 전체(가장 최근 점검)의 것.
   */
  cards: Record<OpsCardKey, OpsCard>;
}

// ---- 문구(목업 글자 그대로) ----

export const OPS_TEXT = Object.freeze({
  title: '시스템 상태',
  adminTip: '관리 › 시스템 상태 · 설정 권한(Admin)만',
  refresh: '새로 고침',
  refreshTip: '서버가 마지막으로 확인한 결과를 다시 불러옵니다(확인 작업을 새로 돌리지는 않음)',
  refreshed: '마지막 확인 결과를 다시 불러왔습니다.',
  banner: Object.freeze({
    ok: (at: string) => ({ title: '모든 확인 항목이 정상입니다.', sub: `마지막 확인 ${at} · 다음 확인 5분 뒤` }),
    warn: (n: number) => ({ title: `주의 ${n}건 — 지금 장애는 아니지만 미리 손보세요.`, sub: '아래 열린 알림에서 무엇을 해야 하는지 확인하세요.' }),
    fail: (n: number) => ({ title: `장애 ${n}건 — 바로 조치가 필요합니다.`, sub: 'Admin과 기관 담당자에게 앱 알림을 보냈습니다(메일 설정 시 메일도).' }),
    unk: (at: string) => ({ title: `상태 확인이 오래되었습니다 — 아래 값은 ${at} 기준입니다.`, sub: '확인 작업(neodb-job-worker)이 멈춘 것 같아요. 서버에서 neodb.sh status로 확인하세요.' }),
    // 아래 셋은 목업에 없는 상태의 계약 문구(리뷰 TP6102-02 — 오래됨과 구분): 한 번도 측정 못 함 · 결과를 읽지 못함 · 일부 카드만 신선하지 않음
    none: Object.freeze({ title: '아직 상태를 한 번도 확인하지 못했습니다.', sub: '확인 작업(neodb-job-worker)이 시작되었는지 서버에서 neodb.sh status로 확인하세요.' }),
    error: Object.freeze({ title: '상태 확인 결과를 읽지 못했습니다.', sub: '잠시 뒤 새로 고침하세요. 계속되면 서버에서 neodb.sh status로 확인하세요.' }),
    partial: (cards: readonly string[]) => ({
      title: `일부 항목을 확인하지 못했습니다 — ${cards.join(' · ')}.`,
      sub: '해당 카드 머리의 ‘오래됨’ · ‘측정 안 됨’ · ‘읽기 실패’를 보고, 서버에서 neodb.sh status로 확인하세요.',
    }),
  }),
  tile: Object.freeze({ svc: '서비스', backup: '백업', disk: '저장 공간', queue: '작업 대기열', cert: '인증서' }),
  svcAll: '모두 응답함',
  svcBad: (names: readonly string[]) => `${names.join(', ')} 확인 필요`,
  svcLevel: Object.freeze({ ok: '응답함', fail: '응답 없음', unk: '확인 안 됨' }),
  backupSub: (walAgo: string) => `마지막 성공 · WAL 보관 ${walAgo}`,
  diskSub: (usage: string) => `데이터 · ${usage}`,
  queueSub: (run: number, fail24: number) => `대기 · 실행 ${run} · 24시간 실패 ${fail24}`,
  certSub: (until: string) => `만료 ${until}`,
  unknown: '확인 안 됨',
  lastChecked: (at: string) => `마지막 확인 ${at}`,
  alerts: '열린 알림',
  alertsNote: '해결되면 자동으로 닫힘 · 열려 있으면 24시간마다 다시 알림',
  alertsNone: '없음',
  alertsEmpty: Object.freeze({ title: '열린 알림이 없습니다', sub: '백업 실패 · 저장 공간 80% · 인증서 30일 전 · 반복 재시작 같은 일이 생기면 여기에 열리고 Admin에게 앱 알림이 갑니다.' }),
  ack: '확인',
  ackTip: '내가 보고 있다고 표시합니다 — 다시 알림이 멈추고, 원인이 해결되면 자동으로 닫힙니다',
  ackTitle: '알림 확인',
  ackBody: (what: string) => `“${what}” 확인하면 24시간마다 다시 알리는 것이 멈춥니다. 원인이 해결되기 전에는 알림이 닫히지 않습니다.`,
  ackDone: '알림을 확인했습니다. 원인이 해결되면 자동으로 닫힙니다.',
  ackedBy: (name: string, hhmm: string) => `${name} · ${hhmm} 확인함`,
  ackedTip: '확인해도 원인이 해결되기 전에는 닫히지 않습니다',
  recoverTip: '백업 저장소의 백업과 WAL로 되돌릴 수 있는 가장 늦은 시각. 복구 시험으로 확인된 경우에만 시각을 보여 줍니다.',
  certTip: '사용자가 실제로 받는 HTTPS 인증서 기준 — 60일 전 주의, 30일 전 장애',
  ntpTip: 'NTP 동기화는 서버(호스트)에서 확인합니다',
  diskNote: '70%에서 주의, 80%에서 장애 알림. 값은 서버(호스트)가 5분마다 기록합니다.',
  diskMissing: '서버(호스트)가 보내는 저장 공간 요약이 1시간 넘게 오지 않았습니다. 서버에서 neodb.sh status로 확인하세요.',
  queueMissing: '작업 대기열을 읽지 못했습니다.',
  footer: '이 화면은 관제 시스템이 아닙니다. 서비스가 5분마다 스스로 확인한 결과를 보여 줍니다. 서버 전체가 멈추면 이 화면도 열리지 않으니, 운영자는 서버에서 neodb.sh status로 확인합니다.',
});

/**
 * 점검 페이지(maintenance.html, BH-ops-status-034 ~ 036) — neodb-web(nginx)가 api · erd-collab에 닿지 못할 때(502 · 503 · 504) 직접 내보내는 정적 파일.
 * 앱 스크립트 · 외부 글꼴 · 외부 요청 없이 그 파일 하나로 보인다 — 앱 계약(API · 상태 저장)이 없다. 문서 요청은 이 페이지, API 요청은 503 JSON(§8.3):
 * { code: 'SERVER_UNAVAILABLE', message, detail: { retryAfter: 30 } } + Retry-After 머리. 예정 종료는 ‘공지를 확인하세요’ 고정 글(목업) — 켬 · 끔 API는 만들지 않는다.
 */
export const OPS_MAINTENANCE = Object.freeze({
  file: 'maintenance.html',
  statuses: [502, 503, 504] as const,
  retryAfterSec: 30,
  title: '서비스 점검 중입니다',
});

// ---- 표시 글 만들기(화면 · 알림 공통, 순수) ----

const KST_MS = 9 * 3600 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** ISO 시각 → ‘MM-DD HH:mm’(KST, 목업 모양). 없으면 ‘—’ */
export function opsAtText(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(new Date(iso).getTime() + KST_MS);
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** 경과 분 → ‘N분 전’(0이면 ‘방금’) */
export const opsAgoText = (min: number): string => (min <= 0 ? '방금' : `${Math.floor(min)}분 전`);

/** 초 → ‘9일 4시간’ · ‘2시간 11분’ · ‘14분’ · ‘1분 미만’(목업 실행 시간 · 걸린 시간) */
export function opsDurationText(sec: number | null): string {
  if (sec == null) return '—';
  const m = Math.floor(sec / 60);
  if (m < 1) return '1분 미만';
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d) return h ? `${d}일 ${h}시간` : `${d}일`;
  if (h) return mm ? `${h}시간 ${mm}분` : `${h}시간`;
  return `${mm}분`;
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;
const unitOf = (n: number) => Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log(Math.max(n, 1)) / Math.log(1024))));
const trimNum = (v: number, digits: number) => v.toFixed(digits);

/** 바이트 → ‘42.6 GB’(1024 단위, 100 미만은 소수 1자리) */
export function opsBytesText(n: number | null): string {
  if (n == null) return '—';
  const u = unitOf(n);
  const v = n / 1024 ** u;
  return `${trimNum(v, v < 100 ? 1 : 0)} ${UNITS[u]}`;
}

/** 사용 / 전체 → ‘1.84 / 4.0 TB’ · ‘12 / 400 GB’(전체의 단위로, 10 미만은 사용 소수 2자리 · 전체 소수 1자리) */
export function opsUsageText(used: number, total: number): string {
  const u = unitOf(total);
  const a = used / 1024 ** u;
  const b = total / 1024 ** u;
  return `${trimNum(a, a < 10 ? 2 : 0)} / ${trimNum(b, b < 10 ? 1 : 0)} ${UNITS[u]}`;
}

export const opsDaysLeftText = (days: number): string => (days < 0 ? '만료됨' : `${days}일 남음`);
export const opsCertText = (until: string | null, days: number | null): string => (until == null || days == null ? OPS_TEXT.unknown : `${until} (${opsDaysLeftText(days)})`);
export const opsClockText = (driftMs: number | null, ntp: boolean | null): string =>
  driftMs == null ? OPS_TEXT.unknown : `차이 ${(Math.abs(driftMs) / 1000).toFixed(1)}초 (호스트 NTP ${ntp ? '동기화됨' : '동기화 안 됨'})`;
export const opsVersionText = (v: string | null, same: boolean | null): string => (v == null ? OPS_TEXT.unknown : `${v} · ${same ? '모든 서비스 같음' : '서비스마다 다름'}`);

/** 알림 글 입력 — 키별 값(worker가 점검 결과로 채운다) */
export type OpsAlertWhatInput =
  | { key: 'disk.data'; level: OpsAlertLevel; pct: number }
  | { key: 'cert.tls'; level: OpsAlertLevel; days: number; until: string }
  | { key: 'backup.run'; level: OpsAlertLevel; when: string; why: string; lastOk: string }
  | { key: 'backup.wal'; level: OpsAlertLevel; min: number }
  | { key: 'restart'; level: OpsAlertLevel; service: string; count: number }
  | { key: 'checks.stale'; level: OpsAlertLevel; since: string };

/** 재시작 알림의 영향 글(목업 — job-worker는 엑셀 검사 · 산출물 · 메일) */
const RESTART_EFFECT: Readonly<Record<string, string>> = Object.freeze({
  'neodb-job-worker': '엑셀 검사 · 산출물 · 메일이 늦어집니다.',
  'neodb-erd-collab': 'ERD 공동 편집이 끊겼다가 다시 연결됩니다.',
  'neodb-api-1': '화면 요청이 잠시 실패할 수 있습니다.',
  'neodb-api-2': '화면 요청이 잠시 실패할 수 있습니다.',
  'neodb-web': '화면이 잠시 열리지 않을 수 있습니다.',
  'neodb-postgres': '모든 기능이 잠시 멈출 수 있습니다.',
});

/** 열린 알림 ‘무엇이 · 무엇을 할지’(디자인 가이드 §11.2 — 무엇이 · 왜 · 무엇을). 목업 문구 그대로 */
export function opsAlertWhat(x: OpsAlertWhatInput): string {
  switch (x.key) {
    case 'disk.data':
      return x.level === 'fail'
        ? `데이터 저장 공간 ${x.pct}% — 저장 공간을 늘리거나 오래된 파일을 정리하세요.`
        : `데이터 저장 공간 ${x.pct}% — ${OPS_THRESHOLDS.disk.fail}%를 넘으면 장애로 바뀝니다. 오래된 업로드 정리 또는 저장 공간 증설이 필요합니다.`;
    case 'cert.tls':
      return `HTTPS 인증서가 ${x.days}일 뒤(${x.until}) 만료됩니다. 기관 인증서 교체를 요청해 주세요.`;
    case 'backup.run':
      return `${x.when} 백업이 실패했습니다(${x.why}). 마지막 성공은 ${x.lastOk}입니다.`;
    case 'backup.wal':
      return `WAL 보관이 ${x.min}분째 밀려 있습니다. 지금 서버가 멈추면 최대 ${x.min}분의 변경을 잃을 수 있습니다.`;
    case 'restart':
      return `${x.service}가 1시간에 ${x.count}번 다시 시작했습니다. ${RESTART_EFFECT[x.service] ?? '서비스가 잠시 멈출 수 있습니다.'}`;
    case 'checks.stale':
      return `${x.since} 동안 상태 확인이 돌지 않았습니다. neodb-job-worker가 멈췄을 수 있어요. 서버에서 neodb.sh status로 확인해 주세요.`;
  }
}
