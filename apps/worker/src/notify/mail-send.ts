// 메일 발송(T-P4-303 · notify.mail_send) — notify.mails queued → SMTP(nodemailer). 설정(org.mail)은 돌 때마다 읽는다(저장하면 다음 발송부터).
// 한 줄 = 짧은 트랜잭션 하나: 행을 잠그고(FOR UPDATE SKIP LOCKED — 겹친 실행은 건너뜀) 보낸 뒤 결과를 적는다.
// 재시도: 실패하면 시도 수 +1 · 마지막 오류 · 다음 시도(domain MAIL_RETRY — 60초부터 두 배, 상한 1시간). 5번 다 쓰면 failed(실패 목록 — mails_failed_idx).
// 받는 사람이 그사이 중지 · 기한 만료 · 삭제됐으면 보내지 않고 failed. 메일을 껐으면 남은 줄은 failed(‘메일 설정이 꺼져 있습니다’).
// 비밀번호는 참조(file:/env:)만 저장 — 보낼 때 읽고(notify/mail.ts readSecretRef) 로그 · 오류 · 기록에 값을 남기지 않는다.
import { eq, sql } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { schema, type Db } from '@neodb/db';
import { EXPIRY_JOB_CRONS, EXPIRY_JOBS, MAIL_LIMITS, MAIL_RETRY, kstDate, type SmtpSecurity } from '@neodb/domain';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { errText, type Logger } from '../log.js';
import { mailRetryDelaySec, readSecretRef, smtpTransportOptions, type SmtpConfig } from './mail.js';

export interface MailMessage { from: string; to: string; subject: string; text: string }
export interface MailTransport { sendMail(m: MailMessage): Promise<unknown>; close?(): void }
/** 설정 → 전송 — 운영은 nodemailer SMTP, 시험은 nodemailer 시험 전송(jsonTransport · streamTransport) 또는 가짜 */
export type TransportFactory = (c: SmtpConfig) => MailTransport;
export const smtpTransport: TransportFactory = (c) => nodemailer.createTransport(smtpTransportOptions(c));

export interface SendResult { sent: number; retried: number; failed: number }
export interface SendOpts {
  transport?: TransportFactory;
  env?: Readonly<Record<string, string | undefined>>;
  /** 시각 — 시험은 주입한 시계(시험용 경로를 만들지 않는다) */
  now?: () => Date;
  /** 한 번에 보낼 최대 줄 */
  batch?: number;
  signal?: AbortSignal;
  log?: Logger;
}

const MAIL_TEXT_TAIL = '\n\nNeoDB에서 확인하세요.\n이 메일은 보내기 전용입니다.';
const OFF = '메일 설정이 꺼져 있습니다';

/** 메일 설정(비밀번호는 참조) — 꺼져 있으면 null */
async function loadConfig(db: Db): Promise<(Omit<SmtpConfig, 'pass'> & { passwordRef: string | null }) | null> {
  const [m] = await db.select().from(schema.orgMail).where(eq(schema.orgMail.id, 1));
  if (!m?.host || !m.port || !m.security || !m.fromAddr) return null;
  return { host: m.host, port: m.port, security: m.security as SmtpSecurity, from: m.fromAddr, user: m.username, passwordRef: m.passwordRef };
}

/** 오류 문구 — 비밀번호 값이 섞여 있으면 가리고 500자로 */
const scrub = (msg: string, pass: string | null): string => (pass ? msg.split(pass).join('***') : msg).slice(0, MAIL_LIMITS.error);

/** queued 줄을 보낸다(최대 batch 줄). 돌려주는 값 = 보냄 · 다시 시도 예약 · 실패 목록으로 */
export async function sendQueuedMails(db: Db, o: SendOpts = {}): Promise<SendResult> {
  const out: SendResult = { sent: 0, retried: 0, failed: 0 };
  const now = o.now ?? (() => new Date());
  const env = o.env ?? process.env;
  const cfg = await loadConfig(db);
  let pass: string | null = null;
  let passErr: string | null = null;
  if (cfg?.user && cfg.passwordRef) {
    try { pass = readSecretRef(cfg.passwordRef, env); } catch (e) { passErr = errText(e); }
  }
  let transport: MailTransport | undefined;
  const M = schema.mails;
  try {
    for (let i = 0; i < (o.batch ?? 50) && !o.signal?.aborted; i++) {
      const at = now();
      const done = await db.transaction(async (tx) => {
        const rows = (await tx.execute(sql`select id, to_user, to_addr, subject, attempts from notify.mails
          where status = 'queued' and next_at <= ${at.toISOString()}::timestamptz order by next_at, id limit 1 for update skip locked`)).rows as Array<{ id: string; to_user: string; to_addr: string; subject: string; attempts: number }>;
        const r = rows[0];
        if (!r) return false;
        const id = Number(r.id);
        const attempts = r.attempts + 1;
        const fail = async (why: string) => {
          await tx.update(M).set({ status: 'failed', failedAt: at, attempts, lastError: why.slice(0, MAIL_LIMITS.error) }).where(eq(M.id, id));
          out.failed++;
          o.log?.warn('메일 실패 목록', { mailId: id, why: why.slice(0, 200) });
        };
        if (!cfg) { await fail(OFF); return true; }
        // 받는 사람이 지금도 쓸 수 있는 계정인가(줄을 넣은 뒤 중지 · 기한 만료 · 삭제)
        const [u] = await tx.select({ status: schema.users.status, until: schema.users.until }).from(schema.users).where(eq(schema.users.id, r.to_user));
        if (!u || u.status === 'stopped' || (u.until !== null && u.until < kstDate(at))) { await fail('받는 사람 계정이 중지 · 기한 만료 · 삭제되어 보내지 않았습니다'); return true; }
        try {
          if (passErr) throw new Error(passErr);
          transport ??= (o.transport ?? smtpTransport)({ ...cfg, pass });
          await transport.sendMail({ from: cfg.from, to: r.to_addr, subject: r.subject, text: `${r.subject}${MAIL_TEXT_TAIL}` });
          await tx.update(M).set({ status: 'sent', sentAt: at, attempts, lastError: null }).where(eq(M.id, id));
          out.sent++;
        } catch (e) {
          const why = scrub(errText(e), pass);
          if (attempts >= MAIL_RETRY.limit) { await fail(why); return true; }
          await tx.update(M).set({ attempts, lastError: why, nextAt: new Date(at.getTime() + mailRetryDelaySec(attempts) * 1000) }).where(eq(M.id, id));
          out.retried++;
          o.log?.warn('메일 다시 시도 예약', { mailId: id, attempts, why: why.slice(0, 200) });
        }
        return true;
      });
      if (!done) break;
    }
  } finally {
    transport?.close?.();
  }
  return out;
}

/** 정기 작업 notify.mail_send — 1분 cron(안전망) + 깨우기 채널(줄을 넣은 트랜잭션의 pg_notify) */
export function createMailSendJob(o: { getDb: () => Db; transport?: TransportFactory; now?: () => Date; log?: Logger }): JobDefinition<Record<string, never>> {
  return defineJob<Record<string, never>>({
    name: EXPIRY_JOBS.mailSend, timeoutSec: 300, retry: { limit: 1, delaySec: 30, backoff: false }, cron: EXPIRY_JOB_CRONS[EXPIRY_JOBS.mailSend],
    handler: async (_d, ctx) => {
      const r = await sendQueuedMails(o.getDb(), { transport: o.transport, now: o.now, signal: ctx.signal, log: o.log });
      if (r.sent || r.retried || r.failed) o.log?.info('메일 발송', { job: EXPIRY_JOBS.mailSend, ...r });
    },
  });
}
