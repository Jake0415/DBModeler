// worker 설정 — 환경 변수만(.env.example · docs/arch/02-dev-setup.md). 값이 없거나 틀리면 이유를 모두 보이며 시작 실패.
export type Env = Record<string, string | undefined>;

export interface WorkerConfig {
  /** 런타임 DB 주소 — 앱 계정 neodb_app(DDL 권한 없음) */
  databaseUrl: string;
  /** 작업마다 동시에 처리할 수(pg-boss localConcurrency) */
  concurrency: number;
  /** 상태 확인 HTTP 포트(0 = 빈 포트) */
  healthPort: number;
  /** 정상 종료 때 실행 중 작업을 기다리는 최대 초 */
  shutdownTimeoutSec: number;
}

export interface InstallConfig {
  /** 소유 계정 주소(neodb_owner) — 스키마 설치 · 큐 만들기 · GRANT */
  ownerUrl: string;
  /** 권한을 받을 앱 계정 — DATABASE_URL의 사용자 */
  appRole: string;
}

export const WORKER_DEFAULTS = Object.freeze({ concurrency: 2, healthPort: 4330, shutdownTimeoutSec: 30 });

export class ConfigError extends Error {
  override name = 'ConfigError';
}

function pgUrl(env: Env, key: string, problems: string[]): URL | undefined {
  const raw = env[key]?.trim();
  if (!raw) { problems.push(`${key}이 없습니다`); return undefined; }
  let u: URL;
  try { u = new URL(raw); } catch { problems.push(`${key}이 postgres:// 주소가 아닙니다`); return undefined; }
  if (u.protocol !== 'postgres:' && u.protocol !== 'postgresql:') { problems.push(`${key}이 postgres:// 주소가 아닙니다`); return undefined; }
  return u;
}

function int(env: Env, key: string, def: number, min: number, max: number, problems: string[]): number {
  const raw = env[key]?.trim();
  if (raw === undefined || raw === '') return def;
  if (!/^-?\d+$/.test(raw) || Number(raw) < min || Number(raw) > max) {
    problems.push(`${key}=${raw} — ${min} ~ ${max} 정수여야 합니다`);
    return def;
  }
  return Number(raw);
}

const fail = (problems: string[], hint: string) => {
  if (problems.length) throw new ConfigError(`worker 설정 오류: ${problems.join(' · ')} (${hint})`);
};

/**
 * F-1019 — worker 프로세스 하나가 동시에 열 수 있는 DB 연결(풀 최대치 합). 풀 크기는 이 값을 jobs/index.ts · boss.ts가 그대로 쓴다.
 * - boss: pg-boss 런타임 풀(boss.ts max)
 * - listen: 깨우기 LISTEN 연결 5개(outbox · 테이블 정의서 · 판정 · 검수 기준 영향 · 메일)
 * - fixed: 동시성과 상관없는 풀 — 작업 공용 2 · 엑셀 정의서 읽기 2 · 판정 4 · 알림 2 · 메일 2 · 운영 쓰기 1 · 점검 전용 앱 계정 2(opsCheck — ops.check 슬롯 1, TP6201-06)
 * - perConcurrency: 동시성 1당 — 테이블 정의서 1 · 사전 일괄 검증 1 + 진행률 1 · 검수 기준 영향 2
 */
export const WORKER_POOLS = Object.freeze({
  // ops — 운영 쓰기 역할 연결(T-P6-201 — neodb_ops_worker, ops.check · ops.retention · 정기 작업 기록)
  // opsCheck — 점검 전용 앱 계정 연결(TP6201-06 — 만료 · 메일과 풀을 나눔, statement_timeout 10초). 운영 쓰기(ops)는 2 → 1:
  // 점검 · 보존 · 대조 · 인계는 차례로 한 연결만 쓰고(겹쳐 쥐지 않음), 정기 작업 기록은 짧은 한 문장 — 기본 예산 50에서 동시성 4를 그대로 둔다
  boss: 10, listen: 5, jobs: 2, intake: 2, judge: 4, notify: 2, mail: 2, ops: 1, opsCheck: 2, fixed: 15, perConcurrency: 5,
});
export const workerDbConnections = (concurrency: number): number =>
  WORKER_POOLS.boss + WORKER_POOLS.listen + WORKER_POOLS.fixed + WORKER_POOLS.perConcurrency * concurrency;
/**
 * 기본 연결 예산 — 설계 서버(docs/arch/03 §DB) max_connections 100에서 api 2×20 · collab 10을 빼고 남은 50.
 * 넘으면 경고가 아니라 시작 실패로 막는다: 몰릴 때 ‘too many clients’로 작업이 중간에 실패해 재시도 횟수를 쓰고 api까지 연결을 못 얻는 것보다,
 * 시작 때 이유를 보이고 멈추는 편이 고치기 쉽다. max_connections를 늘린 서버는 WORKER_DB_CONN_BUDGET로 예산을 올린다.
 */
export const WORKER_CONN_BUDGET_DEFAULT = 50;

export function loadWorkerConfig(env: Env): WorkerConfig {
  const problems: string[] = [];
  const url = pgUrl(env, 'DATABASE_URL', problems);
  const concurrency = int(env, 'WORKER_CONCURRENCY', WORKER_DEFAULTS.concurrency, 1, 16, problems);
  // 예산 하한 = 동시성 1의 연결 수(32)
  const budget = int(env, 'WORKER_DB_CONN_BUDGET', WORKER_CONN_BUDGET_DEFAULT, workerDbConnections(1), 1000, problems);
  const need = workerDbConnections(concurrency);
  if (need > budget) {
    const maxC = Math.floor((budget - workerDbConnections(0)) / WORKER_POOLS.perConcurrency);
    problems.push(`WORKER_CONCURRENCY=${concurrency} — DB 연결 최대 ${need}개가 worker 예산 ${budget}개를 넘습니다(이 예산에서 동시성 최대 ${maxC}, 예산은 WORKER_DB_CONN_BUDGET)`);
  }
  const healthPort = int(env, 'WORKER_HEALTH_PORT', WORKER_DEFAULTS.healthPort, 0, 65535, problems);
  const shutdownTimeoutSec = int(env, 'WORKER_SHUTDOWN_TIMEOUT_SEC', WORKER_DEFAULTS.shutdownTimeoutSec, 1, 300, problems);
  fail(problems, '.env.example · docs/arch/02-dev-setup.md 참고');
  void url;
  return { databaseUrl: env.DATABASE_URL!.trim(), concurrency, healthPort, shutdownTimeoutSec };
}

const SAFE_ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

export function loadInstallConfig(env: Env): InstallConfig {
  const problems: string[] = [];
  const owner = pgUrl(env, 'DATABASE_OWNER_URL', problems);
  const app = pgUrl(env, 'DATABASE_URL', problems);
  let appRole = '';
  if (owner && app) {
    appRole = decodeURIComponent(app.username);
    if (appRole.toLowerCase() === 'public') problems.push(`DATABASE_URL의 계정 이름 '${appRole}'은 특수 역할 PUBLIC(모든 역할)입니다 — 앱 계정(neodb_app)이어야 합니다`);
    else if (!SAFE_ROLE.test(appRole)) problems.push(`DATABASE_URL의 계정 이름 '${appRole}'이 안전한 식별자(소문자 · 숫자 · _)가 아닙니다`);
    else if (appRole === decodeURIComponent(owner.username)) problems.push(`DATABASE_URL과 DATABASE_OWNER_URL이 같은 계정(${appRole})입니다 — 런타임은 앱 계정(neodb_app)이어야 합니다`);
  }
  fail(problems, '설치 명령은 소유 계정 주소와 앱 계정 주소가 둘 다 필요합니다');
  return { ownerUrl: env.DATABASE_OWNER_URL!.trim(), appRole };
}

/** 판정 투영(T-P2-502) — 훑기(judge.scan) 주기 초. 기본 5(저장 뒤 투영까지 최대 약 5초 — D-055 ①) */
export const JUDGE_DEFAULTS = Object.freeze({ scanIntervalSec: 5 });
export interface JudgeConfig { scanIntervalSec: number }

export function loadJudgeConfig(env: Env): JudgeConfig {
  const problems: string[] = [];
  const scanIntervalSec = int(env, 'JUDGE_SCAN_INTERVAL_SEC', JUDGE_DEFAULTS.scanIntervalSec, 1, 3600, problems);
  fail(problems, '.env.example · docs/arch/02-dev-setup.md 참고');
  return { scanIntervalSec };
}
