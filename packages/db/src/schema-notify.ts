import { sql } from 'drizzle-orm';
import { bigint, bigserial, check, index, integer, pgSchema, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { users } from './schema.js';

/**
 * notify 스키마(T-P3-701, 설계 §4.2 · §13.5) — 앱 알림 · 알림 설정. 쓰기 = worker(outbox 처리기 — writeNotifications), 읽기 · 읽음 = api notify 모듈.
 * 값 목록은 @neodb/domain notify.ts와 같다(worktree 접합 때문에 import 없이 — 같음은 시험이 확인).
 *
 * 사용자 처리 규칙:
 *   사용 중지 · 기한 만료 = 행은 그대로 두고 새 알림을 만들지 않으며 목록 · SSE도 막힌다(@neodb/rules canSeeNotifyTarget). 다시 쓰면 보관 기간 안의 것이 보인다.
 *   계정 삭제 = 그 사람의 알림 · 설정을 함께 지운다(CASCADE — 개인 편지함이라 남길 이유가 없다. 업무 기록은 결재 이력 · 감사에 남는다).
 *   알림 글에 든 다른 사람의 이름은 보낼 때의 글자 그대로다.
 * 보관 30일(domain NOTIFY_LIMITS.keepDays) — 정리는 worker 작업(702). 목록 · 개수는 정리 전이라도 30일이 지난 것을 세지 않는다.
 */
export const notify = pgSchema('notify');

export const NOTIFY_KINDS_DB = ['appr', 'res', 'cc', 'cand', 'job', 'rev', 'dict', 'sys'] as const;
export const NOTIFY_APP_OFF_DB = ['res', 'cc', 'cand', 'job', 'rev'] as const;
export const NOTIFY_MAIL_OFF_DB = ['res'] as const;
export const NOTIFY_TARGET_KINDS_DB = ['doc', 'area', 'own', 'org'] as const;
export const NOTIFY_LIMITS_DB = { title: 300, body: 1000, href: 300 } as const;
export const NOTIFY_CHANNEL_DB = 'neodb_notify';

const list = (xs: readonly string[]) => sql.raw(`(${xs.map((x) => `'${x}'`).join(', ')})`);
const arr = (xs: readonly string[]) => sql.raw(`array[${xs.map((x) => `'${x}'`).join(',')}]::text[]`);
const num = (n: number) => sql.raw(String(n));

export const notifications = notify.table(
  'notifications',
  {
    /** 쪽 커서 · SSE 이벤트 id */
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: NOTIFY_KINDS_DB }).notNull(),
    /** 중복 막기 키 = outbox 업무 키 + 종류(domain notifyEventKey) */
    eventKey: text('event_key').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    /** 앱 안 경로 */
    href: text('href').notNull(),
    /** 열람 판정 근거 — doc이면 doc_id, area면 area_id. system_code는 보낼 때의 기록 — 판정은 지금 영역의 시스템으로 한다(rules NotifyLiveArea) */
    targetKind: text('target_kind', { enum: NOTIFY_TARGET_KINDS_DB }).notNull(),
    docId: text('doc_id'),
    areaId: text('area_id'),
    systemCode: text('system_code'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('notifications_event_uq').on(t.userId, t.eventKey),
    index('notifications_user_idx').on(t.userId, t.id),
    index('notifications_unread_idx').on(t.userId, t.id).where(sql`${t.readAt} is null`),
    index('notifications_created_idx').on(t.createdAt),
    check('notifications_kind_ck', sql`${t.kind} in ${list(NOTIFY_KINDS_DB)}`),
    check('notifications_event_key_ck', sql`char_length(${t.eventKey}) between 1 and 220`),
    check('notifications_title_ck', sql`char_length(btrim(${t.title})) between 1 and ${num(NOTIFY_LIMITS_DB.title)}`),
    check('notifications_body_ck', sql`char_length(${t.body}) <= ${num(NOTIFY_LIMITS_DB.body)}`),
    // 앱 안 경로만 — 둘째 글자가 / 또는 역슬래시(chr 92)면 바깥 사이트로 풀릴 수 있다
    check('notifications_href_ck', sql`char_length(${t.href}) <= ${num(NOTIFY_LIMITS_DB.href)} and left(${t.href}, 1) = '/' and substr(${t.href}, 2, 1) <> '/' and position(chr(92) in ${t.href}) = 0`),
    check(
      'notifications_target_ck',
      sql`${t.targetKind} in ${list(NOTIFY_TARGET_KINDS_DB)} and (${t.targetKind} = 'doc') = (${t.docId} is not null) and (${t.targetKind} = 'area') = (${t.areaId} is not null) and (${t.targetKind} <> 'area' or ${t.systemCode} is not null)`,
    ),
  ],
);

/** 알림 설정 — 끈 것만. 행이 없으면 모두 받음. rev = 저장마다 + 1(If-Match, 행이 없으면 0) */
export const notifyPrefs = notify.table(
  'notify_prefs',
  {
    userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    appOff: text('app_off').array().notNull().default(sql`'{}'::text[]`),
    mailOff: text('mail_off').array().notNull().default(sql`'{}'::text[]`),
    rev: bigint('rev', { mode: 'number' }).notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('notify_prefs_app_off_ck', sql`${t.appOff} <@ ${arr(NOTIFY_APP_OFF_DB)}`),
    check('notify_prefs_mail_off_ck', sql`${t.mailOff} <@ ${arr(NOTIFY_MAIL_OFF_DB)}`),
    check('notify_prefs_rev_ck', sql`${t.rev} >= 1`),
  ],
);

/**
 * 메일 발송 기록(T-P4-301 · 0037 — 303이 쓴다): 받는 사람마다 한 줄(biz_key = domain mailBizKey — 같은 키는 한 번만).
 * queued → sent, 실패는 attempts + 1 · next_at 미룸 · last_error, 재시도를 다 쓰면 failed(실패 목록). 결재선 · 확인 요청 · 테스트 발송.
 * 받는 사람 주소는 보낼 때의 값(to_addr). 본문은 남기지 않는다(제목만).
 */
export const MAIL_KINDS_DB = ['appr.line', 'admin.confirm', 'test'] as const;
export const MAIL_STATUSES_DB = ['queued', 'sent', 'failed'] as const;
export const mails = notify.table(
  'mails',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    bizKey: text('biz_key').notNull(),
    topic: text('topic', { enum: MAIL_KINDS_DB }).notNull(),
    /** 받는 사람(계정을 지워도 기록은 남는다 — 외래 키 없음) */
    toUser: text('to_user').notNull(),
    toAddr: text('to_addr').notNull(),
    subject: text('subject').notNull(),
    status: text('status', { enum: MAIL_STATUSES_DB }).notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    nextAt: timestamp('next_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    failedAt: timestamp('failed_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('mails_biz_key_uq').on(t.bizKey),
    index('mails_queued_idx').on(t.nextAt, t.id).where(sql`${t.status} = 'queued'`),
    index('mails_failed_idx').on(t.failedAt).where(sql`${t.status} = 'failed'`),
    check('mails_topic_ck', sql`${t.topic} in ${list(MAIL_KINDS_DB)}`),
    check('mails_status_ck', sql`${t.status} in ${list(MAIL_STATUSES_DB)} and (${t.status} = 'sent') = (${t.sentAt} is not null) and (${t.status} = 'failed') = (${t.failedAt} is not null)`),
    check('mails_attempts_ck', sql`${t.attempts} >= 0`),
    check('mails_len_ck', sql`char_length(${t.bizKey}) between 1 and 200 and char_length(${t.subject}) between 1 and 200 and char_length(${t.toAddr}) between 3 and 254 and char_length(coalesce(${t.lastError}, '')) <= 500`),
  ],
);
