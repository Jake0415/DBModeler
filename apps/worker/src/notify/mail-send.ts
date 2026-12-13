// 메일 발송(T-P4-303 · notify.mail_send) — notify.mails queued → SMTP(nodemailer). 설정(org.mail)은 돌 때마다 읽는다(저장하면 다음 발송부터).
// 한 줄 = 짧은 트랜잭션 하나: 행을 잠그고(FOR UPDATE SKIP LOCKED — 겹친 실행은 건너뜀) 보낸 뒤 결과를 적는다.
// 재시도: 실패하면 시도 수 +1 · 마지막 오류 · 다음 시도(domain MAIL_RETRY — 60초부터 두 배, 상한 1시간). 5번 다 쓰면 failed(실패 목록 — mails_failed_idx).
// 보내기 직전 받는 사람의 지금 자격(계정 · 문서 열람 · 확인 권한)과 지금 주소를 다시 읽고(TP4303-01), 자격을 잃었으면 보내지 않고 failed(이유 코드). 메일을 껐으면 남은 줄은 failed(‘메일 설정이 꺼져 있습니다’).
// 비밀번호는 참조(file:/env:)만 저장 — 보낼 때 읽고(notify/mail.ts readSecretRef) 로그 · 오류 · 기록에 값을 남기지 않는다.
import { eq, sql } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { schema, type Db, type DbTx } from '@neodb/db';
import { EXPIRY_JOB_CRONS, EXPIRY_JOBS, MAIL_ADDR_RE, MAIL_LIMITS, MAIL_RETRY, kstDate, mailBizKey, type MailKind, type SmtpSecurity } from '@neodb/domain';
import { adminConfirmersOf, canSeeNotifyTarget } from '@neodb/rules';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { errText, type Logger } from '../log.js';
import { loadApprDoc, loadNotifyCtx } from './context.js';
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

/**
 * 보내지 않은 이유(실패 목록 last_error — 괄호 안이 이유 코드). gone = 계정 중지 · 기한 만료 · 삭제, no_addr = 지금 주소가 없거나 형식이 틀림,
 * no_view = 결재 문서를 볼 수 없게 됨, request_closed = 확인 요청이 끝났거나 기한이 지남, no_confirm = 확인할 수 없게 됨, unknown_ref = 업무 키로 대상을 찾지 못함
 */
export const MAIL_SKIP = Object.freeze({
  gone: '받는 사람 계정이 중지 · 기한 만료 · 삭제되어 보내지 않았습니다(gone)',
  no_addr: '받는 사람의 지금 메일 주소가 없거나 형식이 틀려 보내지 않았습니다(no_addr)',
  no_view: '받는 사람이 결재 문서를 볼 수 없게 되어 보내지 않았습니다(no_view)',
  request_closed: '확인 요청이 끝났거나 확인 기한이 지나 보내지 않았습니다(request_closed)',
  no_confirm: '받는 사람이 이 요청을 확인할 수 없게 되어 보내지 않았습니다(no_confirm)',
  unknown_ref: '메일의 대상을 찾지 못해 보내지 않았습니다(unknown_ref)',
});

/** 업무 키(domain mailBizKey `mail:종류:참조:받는 사람`)에서 참조(outbox 업무 키)를 꺼낸다 — 해시로 줄인 키(mail:종류:#…)면 null */
export function mailRefOf(kind: MailKind, bizKey: string, toUser: string): string | null {
  const head = `mail:${kind}:`, tail = `:${toUser}`;
  if (!bizKey.startsWith(head) || !bizKey.endsWith(tail) || bizKey.length <= head.length + tail.length) return null;
  const ref = bizKey.slice(head.length, bizKey.length - tail.length);
  return mailBizKey(kind, ref, toUser) === bizKey ? ref : null;
}

/**
 * 보내기 직전 받는 사람 다시 보기(TP4303-01 · N-07) — 같은 트랜잭션에서 지금 계정 · 지금 주소 · 지금 자격을 읽는다.
 * 결재선(appr.line) = 그 결재 문서를 지금 볼 수 있는가(rules canSeeNotifyTarget), 확인 요청(admin.confirm) = 요청이 아직 대기 · 기한 전이고
 * 받는 사람이 지금 확인할 수 있는 사람(rules adminConfirmersOf)인가, 테스트 발송 = 계정 · 주소만. 통과하면 보낼 주소(지금 iam.users.mail).
 * 계정 행은 FOR SHARE로 잠근 뒤 읽는다 — 주소 · 자격 판정과 SMTP 인계 사이에 계정 행 변경이 확정되지 않게(TP4303-R01, 호출자가 인계까지 트랜잭션을 연다).
 */
export async function recheckMailTarget(tx: DbTx, r: { topic: MailKind; bizKey: string; toUser: string }, at: Date): Promise<{ ok: true; to: string } | { ok: false; why: string }> {
  const U = schema.users;
  // 받는 사람 계정 행을 먼저 잠근다(FOR SHARE — TP4303-R01). 이 트랜잭션은 SMTP 인계가 끝날 때까지 열려 있으므로, 계정 행을 고치는 주소 변경 · 역할 · 담당 회수 ·
  // 중지(api users.service 저장 — iam.users UPDATE)는 발송 인계 뒤로 줄을 선다. 잠금을 기다렸다면 확정된 최신 행을 읽는다(READ COMMITTED). 보낼 주소 = 이 행의 주소
  const [u] = await tx.select({ status: U.status, until: U.until, mail: U.mail }).from(U).where(eq(U.id, r.toUser)).for('share');
  if (!u || u.status === 'stopped' || (u.until !== null && u.until < kstDate(at))) return { ok: false, why: MAIL_SKIP.gone };
  const to = u.mail.trim().toLowerCase();
  if (!to || to.length > 254 || !MAIL_ADDR_RE.test(to)) return { ok: false, why: MAIL_SKIP.no_addr };
  if (r.topic === 'test') return { ok: true, to };
  const ref = mailRefOf(r.topic, r.bizKey, r.toUser);
  if (r.topic === 'appr.line') {
    const docId = ref ? /^appr:([^:]+):/.exec(ref)?.[1] : undefined;
    const d = docId ? await loadApprDoc(tx, docId) : null;
    if (!d) return { ok: false, why: MAIL_SKIP.unknown_ref };
    const ctx = await loadNotifyCtx(tx, at);
    return canSeeNotifyTarget(ctx, ctx.users.find((x) => x.id === r.toUser), { t: 'doc', doc: d.doc }) ? { ok: true, to } : { ok: false, why: MAIL_SKIP.no_view };
  }
  const reqId = ref ? /^org:admin_request:([^:]+):/.exec(ref)?.[1] : undefined;
  const AR = schema.adminRequests;
  const [q] = reqId ? await tx.select({ kind: AR.kind, status: AR.status, requester: AR.requester, target: AR.target, until: AR.until }).from(AR).where(eq(AR.id, reqId)) : [];
  if (!q) return { ok: false, why: MAIL_SKIP.unknown_ref };
  if (q.status !== 'wait' || q.until.getTime() <= at.getTime()) return { ok: false, why: MAIL_SKIP.request_closed };
  const ctx = await loadNotifyCtx(tx, at);
  const me = ctx.users.find((x) => x.id === r.toUser);
  const can = canSeeNotifyTarget(ctx, me, { t: 'own' }) && adminConfirmersOf(ctx, { kind: q.kind, status: 'wait', requester: q.requester, target: q.target }).some((x) => x.id === r.toUser);
  return can ? { ok: true, to } : { ok: false, why: MAIL_SKIP.no_confirm };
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
        const rows = (await tx.execute(sql`select id, biz_key, topic, to_user, subject, attempts from notify.mails
          where status = 'queued' and next_at <= ${at.toISOString()}::timestamptz order by next_at, id limit 1 for update skip locked`)).rows as Array<{ id: string; biz_key: string; topic: MailKind; to_user: string; subject: string; attempts: number }>;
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
        // 보내기 직전 받는 사람의 지금 자격 · 지금 주소(TP4303-01 — 줄을 넣은 뒤 중지 · 기한 만료 · 열람권 · 확인 권한 회수 · 주소 변경)
        const chk = await recheckMailTarget(tx, { topic: r.topic, bizKey: r.biz_key, toUser: r.to_user }, at);
        if (!chk.ok) { await fail(chk.why); return true; }
        try {
          if (passErr) throw new Error(passErr);
          transport ??= (o.transport ?? smtpTransport)({ ...cfg, pass });
          await transport.sendMail({ from: cfg.from, to: chk.to, subject: r.subject, text: `${r.subject}${MAIL_TEXT_TAIL}` });
          // 기록의 to_addr는 줄을 넣을 때 값 그대로(0037 열 권한 — 앱 계정은 to_addr를 고칠 수 없다, followups). 실제로는 지금 주소로 보낸다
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
