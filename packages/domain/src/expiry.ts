/**
 * 만료 · 메일 정기 작업 이름(T-P4-301) — worker(303)가 등록표(apps/worker/src/jobs/index.ts)에 이 이름 · 주기로 둔다.
 * 주기는 pg-boss cron(UTC). 목업 ops-status.html 113줄: ‘사용 기한 만료 처리 매일 00:05’ · ‘관리 변경 확인 7일 만료 매시 정각’(KST).
 * 시험 시각은 시험용 경로가 아니라 기한 설정값으로 당긴다(D-123 ⑥ — NEODB_ADMIN_REQUEST_TTL_DAYS · NEODB_PW_DAYS).
 * collab 편집 연결을 닫는 이유 ‘사용 기한 지남’은 model-doc 계약이라 여기서 하지 않는다(T-P4-305).
 */
export const EXPIRY_JOBS = Object.freeze({
  /** 사용 기한(iam.users.until)이 지난 계정 — 세션 회수(sess_rev + 1 · NOTIFY) · 감사 ‘사용 기한 만료’. 처리 표시 = iam.users.expired_at */
  usersExpire: 'iam.users_expire',
  /** 확인 기한(org.admin_requests.until)이 지난 대기 요청 → expired(rules adminRequestNext expire) */
  adminRequestsExpire: 'org.admin_requests_expire',
  /** 위임 기간 끝(T-P4-201 iam.delegations — 표가 생기면) */
  delegationsEnd: 'iam.delegations_end',
  /** 사용 기한 · 위임 끝 예정 알림(EXPIRY_NOTICE_DAYS 앞) */
  expiryNotice: 'iam.expiry_notice',
  /** 메일 발송(notify.mails queued → SMTP) — outbox 처리기가 행을 넣고 이 작업이 보낸다 */
  mailSend: 'notify.mail_send',
});
export type ExpiryJobName = (typeof EXPIRY_JOBS)[keyof typeof EXPIRY_JOBS];
export const EXPIRY_JOB_CRONS: Readonly<Record<ExpiryJobName, string>> = Object.freeze({
  'iam.users_expire': '5 15 * * *', // 매일 00:05 KST
  'org.admin_requests_expire': '0 * * * *', // 매시 정각
  'iam.delegations_end': '10 15 * * *', // 매일 00:10 KST
  'iam.expiry_notice': '0 0 * * *', // 매일 09:00 KST
  'notify.mail_send': '* * * * *', // 안전망 — 보통은 outbox 처리 직후 바로 넣는다
});
/** 만료 예정 알림을 보내는 남은 일수(설정 › 사용자 ‘기한 30일 안’ 표시 기준 + 7일 · 1일) — 같은 사람 · 같은 기한 · 같은 일수는 한 번(알림 업무 키) */
export const EXPIRY_NOTICE_DAYS: readonly number[] = Object.freeze([30, 7, 1]);
/** 정기 작업 본문 — cron이 넣으므로 비어 있다(시각 바꾸기 칸 없음) */
export type ExpiryJobPayload = Record<string, never>;
/** 작업 결과(로그 한 줄) */
export interface ExpiryJobResult { job: ExpiryJobName; at: string; count: number }
/**
 * 사용 기한 만료 날짜 비교 규칙 — 한 곳(TP4301-09). until(date) = **쓸 수 있는 마지막 날**(KST). 오늘(KST) > until 이면 지남(rules ssoAccountState와 같음).
 * 다시 처리: 처리 표시 expired_at이 없거나, **처리한 날(KST) ≤ until**(처리 뒤 기한을 늘렸다가 다시 지남). 같은 날 다시 돌리면 처리한 날 > until이라 0건.
 * worker(303) iam.users_expire는 이 조건을 그대로 쓴다 — $1 = 오늘(KST, YYYY-MM-DD · domain kstDate). 문서(05 §4-13) · 스키마 주석 · 통합 시험이 같은 식.
 */
export const USERS_EXPIRE_WHERE = "until < $1::date and (expired_at is null or (expired_at at time zone 'Asia/Seoul')::date <= until)";
/** KST 날짜(YYYY-MM-DD) */
export const kstDate = (now: Date): string => new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
/** 사용 기한 만료 감사 동작 이름(목업 settings 517줄 ‘기한 만료’ 표시와 같은 말) */
export const USER_EXPIRED_AUDIT_ACT = '사용 기한 만료';
/**
 * 세션 회수 전파 채널(설계 §13.6 — LISTEN/NOTIFY). api(common/sess-rev.listener.ts)와 같은 값 — worker · collab이 같은 채널로 보낸다.
 * 본문 = api encodeSessRev({ userId, rev }) 모양 그대로.
 */
export const SESS_REV_CHANNEL = 'iam_sess_rev';
