// 제품 작업 등록표 — 작업은 여기에만 더한다(T-P2-201 outbox 전달 · T-P2-302 엑셀 정의서 읽기 · T-P2-702 테이블 정의서 · T-P2-502 판정 투영 judge.scan · judge.build). 이름 · 재시도 · 시간 제한 규칙은 ./registry.ts.
// 큐를 더하거나 재시도 · 시간 제한을 바꾸면 `npm run worker:install`(소유 계정)을 다시 실행해야 런타임이 시작된다.
import pg from 'pg';
import { createDb, type Db } from '@neodb/db';
import { createIntakeOutboxHandler, createIntakeReadJob, filesDir } from '../intake/read-model-def.js';
import { startOutboxWake, type OutboxWake } from '../intake/wake.js';
import { createTableDefJob, TABLE_DEF_JOB } from '../outputs/table-def.js';
import { startExportWake, type ChannelWake } from '../outputs/table-def-wake.js';
import { createLogger } from '../log.js';
import { loadJudgeConfig, loadWorkerConfig, WORKER_DEFAULTS, WORKER_POOLS } from '../config.js';
import { createJudgeBuildJob, JUDGE_BUILD, judgeBuildKey } from '../judge/build.js';
import { createJudgeScanJob } from '../judge/scan.js';
import { createJudgeOutboxHandler, startJudgeWake, type JudgeWake } from '../judge/wake.js';
import { createRuleImpactJob, RULE_IMPACT, RULE_IMPACT_CHANNEL } from '../judge/rules-impact.js';
import { createJudgeApprHandler } from '../judge/notify.js';
import { chainHandlers, createNotifyHandlers } from '../notify/handlers.js';
import { createNotifyPurgeJob } from '../notify/purge.js';
import { createMailHandlers, MAIL_WAKE_CHANNEL } from '../notify/mail.js';
import { createMailSendJob } from '../notify/mail-send.js';
import { createBreakGlassHandler } from '../notify/break-glass.js';
import { EXPIRY_JOBS } from '@neodb/domain';
import { createExpiryJobs } from './expiry.js';
import { createAreaPurgeJob } from './area-purge.js';
import { createOutboxDispatchJob, OUTBOX_DISPATCH, type OutboxHandlers } from './outbox.js';
import { createDictBatchDbs, createDictBatchJob, enqueueDictBatch } from './dict-batch.js';
import { createDictHoldHandler } from './dict-batch-holds.js';
import { createCommonApplyJob, createCommonWatchJob } from './common-apply.js';
import { createCommonReadJob, enqueueCommon } from './common-read.js';
import { createDictRediagHandler, createDictRediagJob } from './dict-rediag.js';
import { createRegistry, type JobDefinition, type JobSender } from './registry.js';
import { createDbcatReadJob, enqueueDbcatPreview } from '../dbcat/read-preview.js';
import { createDbcatPurgeJob } from '../dbcat/purge.js';
import { createOpsDb, createOpsJobs, createOpsMeasureDb, opsDbConfig } from '../ops/ops-jobs.js';
import { OPS_JOB_SOURCES, createJobRunRecorder, withJobRuns } from '../ops/job-runs.js';
import { OPS_ALERT_TOPIC, opsAlertTopicReady } from '../ops/alerts.js';
import { createOpsAlertHandler } from '../ops/notify.js';

const dbUrl = (): string => {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error('DATABASE_URL이 없습니다 — 작업은 앱 계정(neodb_app) 주소로만 DB에 붙습니다');
  return url;
};

/** 작업이 쓰는 앱 계정 풀 — 처음 쓸 때 DATABASE_URL(neodb_app)로 만든다. 놀면 프로세스 종료를 막지 않는다 */
let pool: pg.Pool | undefined;
const appPool = (): pg.Pool => {
  pool ??= new pg.Pool({ connectionString: dbUrl(), max: WORKER_POOLS.jobs, allowExitOnIdle: true, application_name: 'neodb-worker-jobs' });
  return pool;
};
/** 엑셀 정의서 읽기가 쓰는 drizzle(앱 계정) */
let intakeDb: Db | undefined;
const appDb = (): Db => (intakeDb ??= createDb(dbUrl(), WORKER_POOLS.intake).db);

/** 시작된 pg-boss — 런타임이 bind로 넘긴다(outbox 처리기가 읽기 작업을 넣는다) */
let sender: JobSender | undefined;
const getSender = (): JobSender => {
  if (!sender) throw new Error('worker가 아직 준비되지 않았습니다 — 작업을 보낼 수 없습니다');
  return sender;
};

const intakeRead = createIntakeReadJob(() => ({ db: appDb(), filesDir: filesDir() }));
/** DB 카탈로그 미리보기 읽기(T-P5-203) — 엑셀(첫 시트) · CSV → domain dbcatParseRows. 엑셀 정의서 읽기와 같은 drizzle(앱 계정) */
const dbcatRead = createDbcatReadJob(() => ({ db: appDb(), filesDir: filesDir() }));
/** DB 카탈로그 미리보기 주기 정리(T-P5-203 수정 1 — 만료 1시간 · 참조가 끊긴 올린 파일). 10분마다 */
const dbcatPurge = createDbcatPurgeJob(() => ({ db: appDb(), filesDir: filesDir() }));
/** 테이블 정의서 만들기(T-P2-702) — 작업 줄 = outputs.exports 행. pg_notify 깨우기 + 1분 cron 안전망 */
/** 산출물 작업 로그(TP2702-10) — 한 줄 JSON에 산출물 id · 실패 원인(buildOne · reclaimStale · 깨우기가 쓴다) */
const outputsLog = createLogger();
/**
 * 테이블 정의서 전용 drizzle(앱 계정) — 작업 하나는 연결 하나만 쓴다(TP2702R1-01: 회수 · 잡기 · 임대 · 만들기 모두 그 연결).
 * 풀 크기 = 동시 실행 수(WORKER_CONCURRENCY)라 동시 작업이 모두 연결을 얻는다. 엑셀 정의서 읽기 풀과 나눈다.
 */
let outputsDb: Db | undefined;
const tableDefPoolSize = (): number => { try { return loadWorkerConfig(process.env).concurrency; } catch { return WORKER_DEFAULTS.concurrency; } };
const tableDefDb = (): Db => (outputsDb ??= createDb(dbUrl(), tableDefPoolSize()).db);
const tableDef = createTableDefJob(() => ({ db: tableDefDb(), filesDir: filesDir(), log: outputsLog }));

/** 판정 투영(T-P2-502) 전용 drizzle(앱 계정) — 훑기 · 짓기가 함께 쓴다(읽기 트랜잭션 + 쓰기 트랜잭션 = 동시 2개) */
let judgeDbInst: Db | undefined;
const judgeDb = (): Db => (judgeDbInst ??= createDb(dbUrl(), WORKER_POOLS.judge).db);
const judgeLog = createLogger();
const judgeBuild = createJudgeBuildJob(() => ({ db: judgeDb(), log: judgeLog }));
const judgeScan = createJudgeScanJob(() => ({ db: judgeDb(), log: judgeLog, sendBuild: (d) => getSender().send(JUDGE_BUILD, d, { singletonKey: judgeBuildKey(d) }) }));
const judgeAppr = createJudgeApprHandler({ getDb: judgeDb, getSender, log: judgeLog });

/**
 * 사전 엑셀 일괄 검증(T-P3-102) — outbox intake.read { dictBatchId } → intake.dict_batch(정의서 묶음 { batchId }와 같은 topic, 키로 가른다).
 * 행 서명 키 = DICT_ROW_SIG_KEY(없으면 숨김 항목 ID를 믿지 않고 이름+약어로 짝짓는다 — 키 값은 로그에 남기지 않는다).
 */
const dictLog = createLogger();
/** 검증 풀(동시성) + 진행률 풀(동시성)(TP3102-R1-01) — 검증 트랜잭션이 연결을 쥔 채 진행률 연결을 같은 풀에서 기다리지 않게. 엑셀 정의서 읽기 풀과도 나눈다 */
let dictDbs: ReturnType<typeof createDictBatchDbs> | undefined;
const dictBatchDbs = () => (dictDbs ??= createDictBatchDbs(dbUrl(), tableDefPoolSize()));
const dictBatch = createDictBatchJob(() => ({ db: dictBatchDbs().db, progressDb: dictBatchDbs().progressDb, filesDir: filesDir(), sigKey: process.env.DICT_ROW_SIG_KEY || null, log: dictLog }));
/** 공통표준 새 판 읽기 · 반영 · 멈춘 반영 되살리기(T-P3-602a) — 긴 트랜잭션이라 엑셀 일괄 검증과 같은 풀(동시성) · 진행률 풀을 쓴다 */
const commonRead = createCommonReadJob(() => ({ db: dictBatchDbs().db, filesDir: filesDir(), log: dictLog }));
const commonApply = createCommonApplyJob(() => ({ db: dictBatchDbs().db, progressDb: dictBatchDbs().progressDb, log: dictLog }));
const commonWatch = createCommonWatchJob(appDb, getSender, commonApply);
const dictHolds = createDictHoldHandler(appDb);
/** 연관 재진단(T-P3-202b) — outbox dict.applied의 rediag */
const dictRediag = createDictRediagJob(() => ({ db: judgeDb() }));

/** 검수 기준 영향 미리보기(T-P3-302) — 행 잠금 트랜잭션 + 읽기 트랜잭션 = 작업 하나에 연결 2개. 잠금을 쥔 채 읽기 연결을 기다리다 막히지 않게 동시 실행 수의 두 배 */
let ruleImpactDb: Db | undefined;
const ruleImpact = createRuleImpactJob(() => ({ db: (ruleImpactDb ??= createDb(dbUrl(), tableDefPoolSize() * 2).db), log: judgeLog }));

/** 알림(T-P3-702) 전용 drizzle(앱 계정) — outbox 처리기 · 보관 정리 */
let notifyDbInst: ReturnType<typeof createDb> | undefined;
const notifyDb = (): Db => (notifyDbInst ??= createDb(dbUrl(), WORKER_POOLS.notify)).db;
/** 알림 · 메일 줄 · 비상 로그인 공지 처리기 풀 닫기(종료 정리 · 시험 — 다음에 쓰면 다시 만든다) */
export async function closeNotifyDb(): Promise<void> {
  const x = notifyDbInst;
  notifyDbInst = undefined;
  await x?.pool.end();
}
const notify = createNotifyHandlers({ getDb: notifyDb });
/** 메일(T-P4-303) — outbox 처리기가 notify.mails 줄을 넣고(결재선 · 관리 변경 확인 요청), notify.mail_send가 SMTP로 보낸다. 만료 정기 작업 4개도 같은 풀 */
const mailLog = createLogger();
let mailDbInst: Db | undefined;
const mailDb = (): Db => (mailDbInst ??= createDb(dbUrl(), WORKER_POOLS.mail).db);
const mail = createMailHandlers({ getDb: notifyDb });
const mailSend = createMailSendJob({ getDb: mailDb, log: mailLog });
const expiryJobs = createExpiryJobs({ getDb: mailDb, log: mailLog });
/** T-P6-202 — 업무 영역 자동 영구 삭제(30일 보관 만료 · 매일 00:20 KST). 만료 작업과 같은 풀 */
const areaPurge = createAreaPurgeJob({ getDb: mailDb, log: mailLog });

/**
 * T-P6-201 SC-OPS — 운영 쓰기 역할(neodb_ops_worker) 연결: OPS_DATABASE_URL(그 역할 로그인) 또는 OPS_DATABASE_ROLE(로그인 계정이 연결 옵션으로 역할 바꿈).
 * 없으면 점검 · 보존 · 정기 작업 기록은 경고만 남기고 건너뛴다(앱 계정으로 대신 쓰지 않는다). 측정 · 받는 사람 문맥은 앱 계정(만료 작업과 같은 풀).
 */
const opsLog = createLogger();
let opsDbInst: ReturnType<typeof createOpsDb> | null | undefined;
const opsDb = () => {
  if (opsDbInst === undefined) {
    const c = opsDbConfig(process.env);
    opsDbInst = c ? createOpsDb(c, WORKER_POOLS.ops) : null;
  }
  return opsDbInst?.db ?? null;
};
const jobRuns = createJobRunRecorder(opsDb);
/** 기록하는 정기 작업의 재시도 수(OPS_JOBS key → retry.limit) — 재시도 소진(retryExhausted) 계산 */
const recordedDefs = expiryJobs.filter((j) => OPS_JOB_SOURCES[j.name]);
const opsRetryLimits = Object.fromEntries(recordedDefs.map((j) => [OPS_JOB_SOURCES[j.name]!, j.retry.limit]));
/** 큐 사정(큐 이름 · 시간 제한 · 재시도 수) — 강제 종료로 끝 기록이 없는 시도 대조(TP6201-03) */
const opsJobQueues = Object.fromEntries(recordedDefs.map((j) => [OPS_JOB_SOURCES[j.name]!, { queue: j.name, timeoutSec: j.timeoutSec, retryLimit: j.retry.limit }]));
/** 점검 전용 앱 계정 풀(TP6201-06 — 만료 · 메일 풀과 나눔, 질의마다 statement_timeout 10초) */
let opsCheckDbInst: ReturnType<typeof createOpsMeasureDb> | undefined;
const opsCheckDb = (): Db => (opsCheckDbInst ??= createOpsMeasureDb(dbUrl(), { max: WORKER_POOLS.opsCheck })).db;
const opsJobs = createOpsJobs({
  getAppDb: opsCheckDb, getOpsDb: opsDb, getSender, log: opsLog, outboxDispatch: OUTBOX_DISPATCH,
  hostSummaryPath: process.env.OPS_HOST_SUMMARY?.trim() || '/var/lib/neodb/host-summary.json', tlsUrl: process.env.OPS_TLS_URL?.trim() || null, retryLimits: opsRetryLimits,
  jobQueues: opsJobQueues,
  // 설치 묶음 매니페스트(TP6201-09) — 경로 설정이 없으면 버전은 확인 안 됨(파일을 붙이는 것은 infra 701)
  manifestPath: process.env.OPS_RELEASE_MANIFEST?.trim() || null,
});
/** 정기 작업 기록을 씌운 만료 작업(OPS_JOBS 표에 있는 것만 — 사용 기한 만료 · 관리 변경 확인 만료) */
const recordedExpiryJobs = expiryJobs.map((j) => (OPS_JOB_SOURCES[j.name] ? withJobRuns(j, OPS_JOB_SOURCES[j.name]!, jobRuns, { log: opsLog }) : j));
/** 운영 알림 전달(outbox ops.alert) — 계약 T-P6-103(0049)이 토픽을 더해 켜졌다(처리기 목록 = 토픽 목록 — outbox 시험이 같은지 본다) */
const opsAlertHandlers: OutboxHandlers = opsAlertTopicReady() ? ({ [OPS_ALERT_TOPIC]: createOpsAlertHandler({ getDb: notifyDb, log: opsLog }) } as OutboxHandlers) : {};

/** 제품 outbox 처리기 — 토픽마다 하나(처리기가 없는 토픽은 전달 완료로만 끝나므로 빠뜨리지 않는다 — 시험이 토픽 목록과 같은지 본다) */
export const productionOutboxHandlers: OutboxHandlers = {
    'intake.read': createIntakeOutboxHandler({ getSender, getDb: appDb, job: intakeRead, dict: (id) => enqueueDictBatch(appDb(), getSender(), dictBatch, id), common: (p) => enqueueCommon(getSender(), { read: commonRead, apply: commonApply }, p), dbcat: (id) => enqueueDbcatPreview(appDb(), getSender(), dbcatRead, id) }),
    // T-P2-502 — 사전 반영 뒤 판정 훑기를 깨우고, T-P3-202b — 바뀐 항목의 연관 재진단 작업을 만든다(둘 다 멱등)
    'dict.applied': chainHandlers(createJudgeOutboxHandler(getSender), createDictRediagHandler(getSender)),
    // T-P2-502 수정 1(TP2502-01) — 사전 신청 전이(등록 · 승인 · 반려 · 항목 반려 · 회수) → 영향 머리 stale + 훑기.
    // T-P3-102 — 같은 전이로 사전 엑셀 일괄 보류 해제(wait_doc 문서가 끝나면 보류 행 다시 판정).
    // T-P3-702 — 결재 알림. 셋 다 부르고(하나가 실패해도 나머지는 간다), 모두 멱등이라 실패 때 행 재시도로 함께 다시 돈다
    'appr.notify': chainHandlers(judgeAppr, dictHolds, notify['appr.notify'], mail['appr.notify']),
    // T-P4-303 — 관리 변경 확인 요청 메일(N-07)
    'org.admin_request': mail['org.admin_request'],
    'model.work': notify['model.work'],
    'model.restore_all': notify['model.restore_all'],
    'job.done': notify['job.done'],
    // T-P5-404 — 공통 엔터티 원본 새 확정본 → 사용처 영역 담당 모델러(rev 알림, TP5402-01)
    'model.lib_changed': notify['model.lib_changed'],
    // T-P4-303 — 관리자 비상 로그인 공지(BH-login-027 · TP4303-04): 그 사람 말고 사용 중인 Admin 전원에게 앱 알림
    'auth.break_glass': createBreakGlassHandler({ getDb: notifyDb }),
    ...opsAlertHandlers,
};

export const productionJobs: readonly JobDefinition<never>[] = [
  createOutboxDispatchJob(appPool, productionOutboxHandlers) as JobDefinition<never>,
  intakeRead as JobDefinition<never>,
  tableDef as JobDefinition<never>,
  judgeScan as JobDefinition<never>,
  judgeBuild as JobDefinition<never>,
  dictBatch as JobDefinition<never>,
  dictRediag as JobDefinition<never>,
  createNotifyPurgeJob(notifyDb) as JobDefinition<never>,
  ruleImpact as JobDefinition<never>,
  commonRead as JobDefinition<never>,
  commonApply as JobDefinition<never>,
  commonWatch as JobDefinition<never>,
  mailSend as JobDefinition<never>,
  ...(recordedExpiryJobs as JobDefinition<never>[]),
  areaPurge as JobDefinition<never>,
  dbcatRead as JobDefinition<never>,
  dbcatPurge as JobDefinition<never>,
  ...(opsJobs as JobDefinition<never>[]),
];

let wake: OutboxWake | undefined;
let exportWake: ChannelWake | undefined;
let judgeWake: JudgeWake | undefined;
let impactWake: ChannelWake | undefined;
let mailWake: ChannelWake | undefined;

export const productionRegistry = () => createRegistry(productionJobs, {
  bind: (s) => {
    sender = s;
    // D-038 ④ — outbox를 넣은 트랜잭션의 pg_notify를 받아 전달 작업을 바로 넣는다(1분 cron은 안전망)
    wake ??= startOutboxWake({ url: dbUrl(), onWake: () => s.send(OUTBOX_DISPATCH, {}, {}) });
    // T-P2-702 — queued 산출물 행을 넣은 트랜잭션의 pg_notify(EXPORT_QUEUE_CHANNEL)를 받아 바로 만든다
    exportWake ??= startExportWake({ url: dbUrl(), onWake: () => s.send(TABLE_DEF_JOB, {}, {}), log: outputsLog });
    // T-P2-502 — 판정 훑기: LISTEN neodb_judge_wake + 주기 보내기(JUDGE_SCAN_INTERVAL_SEC)
    judgeWake ??= startJudgeWake({ url: dbUrl(), sender: s, intervalSec: loadJudgeConfig(process.env).scanIntervalSec, log: judgeLog });
    // T-P3-302 — 검수 기준 영향 미리보기 요청을 바로 계산한다(1분 cron은 안전망)
    impactWake ??= startExportWake({ url: dbUrl(), channel: RULE_IMPACT_CHANNEL, label: '검수 기준 영향', appName: 'neodb-worker-impact-wake', onWake: () => s.send(RULE_IMPACT, {}, {}), log: judgeLog });
    // T-P4-303 — 메일 줄을 넣은 트랜잭션(worker outbox 처리기 · api 테스트 발송)의 pg_notify를 받아 바로 보낸다(1분 cron은 안전망)
    mailWake ??= startExportWake({ url: dbUrl(), channel: MAIL_WAKE_CHANNEL, label: '메일', appName: 'neodb-worker-mail-wake', onWake: () => s.send(EXPIRY_JOBS.mailSend, {}, {}), log: mailLog });
  },
  // F-423 — 종료 시작: 깨우기만 닫는다(새 작업을 넣지 않게). 보내기는 실행 중 작업(outbox 전달 → intake.read 보내기)이 끝날 때까지 남긴다
  quiesce: () => stopWakes(),
  // F-423 — 실행 중 작업이 끝난 뒤(boss.stop graceful 뒤): 보내기 해제
  unbind: async () => {
    await stopWakes();
    sender = undefined;
  },
});

async function stopWakes(): Promise<void> {
  await wake?.stop();
  wake = undefined;
  await exportWake?.stop();
  exportWake = undefined;
  await judgeWake?.stop();
  judgeWake = undefined;
  await impactWake?.stop();
  impactWake = undefined;
  await mailWake?.stop();
  mailWake = undefined;
}
