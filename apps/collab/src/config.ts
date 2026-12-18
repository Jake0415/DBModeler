// collab 설정 — 환경 변수에서 읽는다(설계에 수치가 없는 상한은 조정자 판단 값이 기본, 환경 변수로 조정).
import { COLLAB_RPC_PORT_DEFAULT, COLLAB_RPC_PORT_ENV, COLLAB_RPC_SECRET_FILE_DEFAULT, COLLAB_RPC_SECRET_FILE_ENV, MODEL_FREEZE_SWEEP_SEC, modelFreezeTtlSec } from '@neodb/domain';
import { BATCH_MAX_BYTES_DEFAULT, BATCH_TIMEOUT_MS_DEFAULT, MOVE_HOLD_MS_DEFAULT } from '@neodb/model-doc';
export interface CollabConfig {
  /** WebSocket · /healthz 포트(인프라 03: 4320). 0 = 아무 빈 포트(시험) */
  port: number;
  host: string;
  /** 앱 계정(neodb_app) 주소 */
  databaseUrl: string;
  /** 갱신 1건(SyncStep2 · Update) 크기 상한 — 넘으면 update-too-large 거부 */
  maxUpdateBytes: number;
  /** 전송 단계 상한(인증 전에도) = 갱신 상한의 4배 */
  maxPayload: number;
  /** 연결당 쓰기 메시지 빈도 상한 — 초당 · 버스트 · 넘음 횟수(창 안)면 닫기 */
  ratePerSec: number;
  rateBurst: number;
  rateStrikes: number;
  rateStrikeWindowMs: number;
  /** periodic 체크포인트 — 마지막 체크포인트 뒤 이만큼 갱신 또는 이 시간 경과(대기열 0인 틱에만) */
  checkpointEvery: number;
  checkpointIntervalMs: number;
  /** 연결 없는 문서를 대기열을 비운 뒤 이만큼 더 붙들고 내린다 */
  unloadIdleMs: number;
  /** 저장이 이만큼 넘게 실패하면 그 문서를 조회 전용 + save-failed */
  saveFailMs: number;
  /** 저장 재시도 대기(지수) 처음 · 최대 */
  retryBaseMs: number;
  retryMaxMs: number;
  /** 저장 시도 하나를 기다리는 시간 — 넘으면 실패로 세고 같은 시도를 계속 기다린다(멈춘 저장도 saveFailMs에 든다) */
  saveOpTimeoutMs: number;
  /**
   * DB 작업 실행 기한(수정 4 TP2403R3-02) — collab 풀 연결마다 statement_timeout. 넘긴 문장은 서버가 취소(57014)하므로
   * 확인 조회 · 체크포인트 넣기 · 재판정 조회가 끝나지 않은 채 남지 않는다(저장 흐름은 취소를 오류로 받아 다시 시도)
   */
  dbStatementTimeoutMs: number;
  /** 등록 전 재판정의 기한(수정 4 TP2403R3-01) — 넘기면 session-invalid로 거부(fail closed), 늦은 결과는 등록하지 않는다 */
  authVerifyTimeoutMs: number;
  /** 세션 행 확인 주기 — 로그아웃 · 토큰 교체(세션 행 삭제)를 열린 연결에 반영. 쓰기 메시지는 매번 확인 */
  sessionCheckMs: number;
  /** 정상 종료에 쓰는 최대 시간 */
  shutdownMs: number;
  /** 세션 유휴 만료(분) — api와 같은 SESSION_IDLE_MIN */
  sessionIdleMin: number;
  /**
   * 문서 적재 기한(F-495) — 적재(마지막 체크포인트 + 갱신 읽기)는 풀 공통 statement_timeout 대신 이 기한 안에서 시도마다 기한을 따로 두고,
   * 취소(57014)되면 기한이 남는 동안 다시 시도한다. 기본 = 인증 재판정 기한(그 안에서 끝나야 접속이 된다)
   */
  loadTimeoutMs: number;
  /** 내부 RPC(api → collab) 포트 · 주소(인프라 03 — 4321, 컨테이너 네트워크만). 0 = 아무 빈 포트(시험) */
  rpcPort: number;
  rpcHost: string;
  /** 공유 비밀 파일(docker secret — 줄마다 값 하나, 교체 중에는 두 줄) */
  rpcSecretFile: string;
  /** 서버 묶음(T-P2-403b) 기한 — 넘으면 묶음을 되돌리고 503 */
  batchTimeoutMs: number;
  /** 서버 묶음 요청 본문 상한(바이트) */
  maxBatchBytes: number;
  /** 엔터티 영역 이동 중 막기 기한(T-P5-103) — move_in · move_revert가 오지 않아도 이만큼 뒤 풀린다. 기본 MOVE_HOLD_MS_DEFAULT(60초) */
  moveHoldMs: number;
  /** (T-P5-103 수정 2 TP5103-01) 미완료 이동 원본 복구 주기 처리 간격 — 기본 60초(COLLAB_MOVE_RECOVER_MS) */
  moveRecoverMs: number;
  /** 주기 처리가 다룰 미완료 복구의 최소 나이(빼기 뒤) — 기본 묶음 기한 × 6(빼기 · 넣기 · 복구 3회가 끝날 시간 — COLLAB_MOVE_RECOVER_AGE_MS) */
  moveRecoverAgeMs: number;
  /**
   * 새 참조 사본(참조 가져오기 — T-P5-103) 쓰기 검증 — 켜면 사용자가 넣은 새 참조 사본은 서버가 읽은 원본 확정본과 같을 때만 받는다(validate newRefs).
   * 기본 끔: 옛 계약(‘새 참조 사본 더하기는 고침이 아니다’)과 그 시험(collab.server)을 지킨다 — 켤지는 조정자 결정(COLLAB_CHECK_NEW_REFS=1).
   * D-175: 원본 시스템 = 문서 시스템 판정은 권한 규칙이라 이 설정과 상관없이 늘 한다(DocCtl.trial areaSystems) — 이 설정은 원본 확정본 내용 대조만.
   */
  checkNewRefs: boolean;
  /** 메모리 고정 수명(T-P2-602c · D-040 ①) — API가 고정 칸을 쓰지 못하면 이만큼 뒤 스스로 푼다. 기본 = MODEL_FREEZE_TTL_SEC(60 ~ 3600초, 기본 600) */
  freezeMemoryTtlMs: number;
  /** 고정 만료 정리 주기(D-040 ③) — 기본 MODEL_FREEZE_SWEEP_SEC(60초) */
  freezeSweepMs: number;
  /** (T-P6-302 · F-1143) 참조 사본 갱신의 원본 읽기 프로세스 전체 동시 수 — 기본 2(묶음 · 저장 풀 COLLAB_DB_POOL_MAX 8 가운데), 1 ~ 풀 크기 */
  refReadMax: number;
  /** 원본 읽기 차례 대기 최대 시간 — 기본 5초(넘으면 load-failed로 닫고 클라이언트가 다시 붙어 재시도) */
  refReadWaitMs: number;
  /** 원본 읽기 대기 요청 수 상한 — 기본 100(0이면 자리가 없을 때 바로 거절) */
  refReadQueueMax: number;
}

/** collab 묶음 · 저장 DB 풀 연결 수(server.ts) — 원본 읽기 동시 수 상한의 최대값 */
export const COLLAB_DB_POOL_MAX = 8;

/** PostgreSQL 기한 설정값(int4 ms) 상한 — 넘는 값은 SET이 실패하므로 설정을 읽을 때 거부한다(F-495) */
export const PG_TIMEOUT_MAX_MS = 2_147_483_647;

type Env = Record<string, string | undefined>;

/** COLLAB_MOVE_RECOVER_AGE_MS 최소값(ms) */
export const MOVE_RECOVER_AGE_MIN_MS = 1_000;

function num(env: Env, key: string, def: number, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === '') return def;
  const v = Number(raw);
  if (!Number.isFinite(v) || !Number.isInteger(v) || v < min || v > max) throw new Error(`${key} 값이 올바르지 않습니다(${min} ~ ${max} 정수): ${raw}`);
  return v;
}

/**
 * SESSION_IDLE_MIN → 유휴 분(F-1415) — api(apps/api auth/session.service.ts idleMinOf)와 같은 값: 정수 5 ~ 480으로 맞추고 숫자가 아니면 30.
 * 거부하지 않고 맞춘다 — api가 받는 값(예: 1 → 5)으로 collab이 멈추거나 두 프로세스의 유휴 판정이 어긋나지 않게.
 */
export const sessionIdleMinOf = (raw: string | undefined): number => {
  const v = Number(raw ?? 30);
  return Number.isFinite(v) ? Math.min(480, Math.max(5, Math.floor(v))) : 30;
};

/**
 * DB 주소에 연결 시작 매개변수 statement_timeout을 싣는다(F-495) — 연결마다 SET을 따로 보내면 실패해도 그 연결이 기한 없이 쓰인다.
 * 시작 매개변수로 주면 값이 틀리면 연결 자체가 실패해 풀이 그 연결을 버린다. 기존 options는 남긴다.
 */
export function dbUrlWithTimeout(url: string, statementTimeoutMs: number): string {
  if (!Number.isInteger(statementTimeoutMs) || statementTimeoutMs < 1 || statementTimeoutMs > PG_TIMEOUT_MAX_MS) throw new Error(`statement_timeout 값이 범위 밖입니다: ${statementTimeoutMs}`);
  const u = new URL(url);
  const prev = u.searchParams.get('options');
  u.searchParams.set('options', `${prev ? `${prev} ` : ''}-c statement_timeout=${statementTimeoutMs}`);
  return u.toString();
}

export function loadConfig(env: Env = process.env): CollabConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error('DATABASE_URL이 없습니다 — collab은 앱 계정(neodb_app) 주소로만 붙습니다');
  const maxUpdateBytes = num(env, 'COLLAB_MAX_UPDATE_BYTES', 1 << 20, 1);
  const authVerifyTimeoutMs = num(env, 'COLLAB_AUTH_VERIFY_TIMEOUT_MS', 10_000, 1, PG_TIMEOUT_MAX_MS);
  const batchTimeoutMs = num(env, 'COLLAB_BATCH_TIMEOUT_MS', BATCH_TIMEOUT_MS_DEFAULT, 1, PG_TIMEOUT_MAX_MS);
  return {
    port: num(env, 'COLLAB_PORT', 4320, 0),
    host: env.COLLAB_HOST?.trim() || '0.0.0.0',
    databaseUrl,
    maxUpdateBytes,
    maxPayload: maxUpdateBytes * 4,
    ratePerSec: num(env, 'COLLAB_RATE_PER_SEC', 50, 1),
    rateBurst: num(env, 'COLLAB_RATE_BURST', 200, 1),
    rateStrikes: num(env, 'COLLAB_RATE_STRIKES', 3, 1),
    rateStrikeWindowMs: num(env, 'COLLAB_RATE_STRIKE_WINDOW_MS', 10_000, 1),
    checkpointEvery: num(env, 'COLLAB_CHECKPOINT_EVERY', 500, 1),
    checkpointIntervalMs: num(env, 'COLLAB_CHECKPOINT_INTERVAL_MS', 600_000, 1),
    // F-1123(TP3013-R1-01): 0이면 마지막 연결이 떠나자마자 내려 내림과 이어 쓰기가 겹친다 — 언제나 0보다 크게(0은 1ms로 올림, 기본 60초 그대로).
    // 거부하지 않고 올린다: api 통합 시험(apps/api model-versions.collab) · collab 통합 설정이 0을 ‘바로 내림’ 뜻으로 쓴다
    unloadIdleMs: Math.max(1, num(env, 'COLLAB_UNLOAD_IDLE_MS', 60_000, 0)),
    saveFailMs: num(env, 'COLLAB_SAVE_FAIL_MS', 30_000, 1),
    retryBaseMs: num(env, 'COLLAB_RETRY_BASE_MS', 100, 1),
    retryMaxMs: num(env, 'COLLAB_RETRY_MAX_MS', 5_000, 1),
    saveOpTimeoutMs: num(env, 'COLLAB_SAVE_OP_TIMEOUT_MS', 10_000, 1),
    sessionCheckMs: num(env, 'COLLAB_SESSION_CHECK_MS', 2_000, 1),
    dbStatementTimeoutMs: num(env, 'COLLAB_DB_STATEMENT_TIMEOUT_MS', 15_000, 1, PG_TIMEOUT_MAX_MS),
    authVerifyTimeoutMs,
    shutdownMs: num(env, 'COLLAB_SHUTDOWN_MS', 10_000, 1),
    sessionIdleMin: sessionIdleMinOf(env.SESSION_IDLE_MIN),
    loadTimeoutMs: num(env, 'COLLAB_LOAD_TIMEOUT_MS', authVerifyTimeoutMs, 1, PG_TIMEOUT_MAX_MS),
    rpcPort: num(env, COLLAB_RPC_PORT_ENV, COLLAB_RPC_PORT_DEFAULT, 0, 65_535),
    rpcHost: env.COLLAB_RPC_HOST?.trim() || env.COLLAB_HOST?.trim() || '0.0.0.0',
    rpcSecretFile: env[COLLAB_RPC_SECRET_FILE_ENV]?.trim() || COLLAB_RPC_SECRET_FILE_DEFAULT,
    batchTimeoutMs,
    maxBatchBytes: num(env, 'COLLAB_MAX_BATCH_BYTES', BATCH_MAX_BYTES_DEFAULT, 1),
    moveHoldMs: num(env, 'COLLAB_MOVE_HOLD_MS', MOVE_HOLD_MS_DEFAULT, 1, PG_TIMEOUT_MAX_MS),
    moveRecoverMs: num(env, 'COLLAB_MOVE_RECOVER_MS', 60_000, 1, PG_TIMEOUT_MAX_MS),
    // (TP6301-03) 0 같은 무의미한 값은 거부 — 최소 1초(실행 중 판정은 이동 키 DB 잠금이 하고, 나이는 덜 찬 것을 막기만 하는 보조 기준)
    moveRecoverAgeMs: num(env, 'COLLAB_MOVE_RECOVER_AGE_MS', Math.max(MOVE_RECOVER_AGE_MIN_MS, Math.min(batchTimeoutMs * 6, PG_TIMEOUT_MAX_MS)), MOVE_RECOVER_AGE_MIN_MS, PG_TIMEOUT_MAX_MS),
    checkNewRefs: ['1', 'true', 'on'].includes((env.COLLAB_CHECK_NEW_REFS ?? '').trim().toLowerCase()),
    freezeMemoryTtlMs: num(env, 'COLLAB_FREEZE_MEMORY_TTL_MS', modelFreezeTtlSec(env.MODEL_FREEZE_TTL_SEC) * 1000, 1, PG_TIMEOUT_MAX_MS),
    freezeSweepMs: num(env, 'COLLAB_FREEZE_SWEEP_MS', MODEL_FREEZE_SWEEP_SEC * 1000, 1, PG_TIMEOUT_MAX_MS),
    refReadMax: num(env, 'COLLAB_REF_READ_MAX', 2, 1, COLLAB_DB_POOL_MAX),
    refReadWaitMs: num(env, 'COLLAB_REF_READ_WAIT_MS', 5_000, 1, PG_TIMEOUT_MAX_MS),
    refReadQueueMax: num(env, 'COLLAB_REF_READ_QUEUE_MAX', 100, 0),
  };
}
