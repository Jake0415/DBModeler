// 메일 발송(T-P4-303 · notify.mail_send) — notify.mails queued → SMTP(nodemailer). 설정(org.mail)은 돌 때마다 읽는다(저장하면 다음 발송부터).
// 한 줄 = 짧은 트랜잭션 하나: 행을 잠그고(FOR UPDATE SKIP LOCKED — 겹친 실행은 건너뜀) 보낸 뒤 결과를 적는다.
// 받는 사람 계정 행 잠금(FOR SHARE)은 짧게(D-148): 잠금 기다림 lock_timeout · SMTP 시도 전체 종료 기한(기본 5초 — MAIL_SMTP_DEADLINE_MS) · 자격은 잠금을 얻은 뒤 시각으로.
// 재시도: 실패하면 시도 수 +1 · 마지막 오류 · 다음 시도(domain MAIL_RETRY — 60초부터 두 배, 상한 1시간). 5번 다 쓰면 failed(실패 목록 — mails_failed_idx).
// 종료 기한은 DATA 끝 표시 전 단계에만 재시도로 본다 — 끝 표시를 소켓에 넘긴 뒤(쓰기 버퍼에 남지 않음) 최종 응답이 없으면 수락 미확인(unconfirmed)으로 실패 목록, 다시 보내지 않는다(D-148 ⑤ · TP4303-R10).
// 보내기 직전 받는 사람의 지금 자격(계정 · 문서 열람 · 확인 권한)과 지금 주소를 다시 읽고(TP4303-01), 자격을 잃었으면 보내지 않고 failed(이유 코드). 메일을 껐으면 남은 줄은 failed(‘메일 설정이 꺼져 있습니다’).
// 비밀번호는 참조(file:/env:)만 저장 — 보낼 때 읽고(notify/mail.ts readSecretRef) 로그 · 오류 · 기록에 값을 남기지 않는다.
import net from 'node:net';
import { PassThrough, Readable, pipeline } from 'node:stream';
import { eq, sql } from 'drizzle-orm';
import nodemailer from 'nodemailer';
import { schema, type Db, type DbTx } from '@neodb/db';
import { EXPIRY_JOB_CRONS, EXPIRY_JOBS, MAIL_ADDR_RE, MAIL_LIMITS, MAIL_RETRY, kstDate, mailBizKey, type MailKind, type SmtpSecurity } from '@neodb/domain';
import { adminConfirmersOf, canSeeNotifyTarget } from '@neodb/rules';
import { defineJob, type JobDefinition } from '../jobs/registry.js';
import { errText, type Logger } from '../log.js';
import { loadApprDoc, loadNotifyCtx } from './context.js';
import { mailRetryDelaySec, readSecretRef, smtpTransportOptions, type SmtpConfig } from './mail.js';

/**
 * signal = 종료 기한 · 작업 중지 때 전송 취소(nodemailer SMTP는 연결을 닫는다 — TP4303-R04).
 * onDataEnd = 전송이 DATA 끝 표시(.)를 소켓에 넘긴 순간 부른다(TP4303-R06 · R10 · D-148 ⑤) — 이 뒤로는 서버가 메일을 받았을 수 있어 다시 보내지 않는다. 알리지 않는 전송은 끝 표시 전으로 본다.
 * 넘기는 pending = 끝 표시가 아직 이 프로세스의 소켓 쓰기 버퍼에 남아 있는가(쓰기 밀림 — 서버는 아직 받지 못함). 전송이 알 수 없으면 넘기지 않는다(= 넘어간 것으로 본다).
 */
export interface MailMessage { from: string; to: string; subject: string; text: string; signal?: AbortSignal; onDataEnd?: (pending?: () => boolean) => void }
export interface MailTransport { sendMail(m: MailMessage): Promise<unknown>; close?(): void }
/** 설정 → 전송 — 운영은 nodemailer SMTP, 시험은 nodemailer 시험 전송(jsonTransport · streamTransport) 또는 가짜 */
export type TransportFactory = (c: SmtpConfig) => MailTransport;

/**
 * 메시지 스트림의 마지막 단계 — nodemailer SMTP 연결이 이 출력을 DATA 스트림(smtp-connection DataStream)으로 pipe 한다(send: message.pipe(dataStream)).
 * pipe 대상을 붙잡아 알린다(공개 스트림 API — Readable.pipe를 덮어 대상을 본다).
 */
class DataEndTap extends PassThrough {
  constructor(private readonly onPipe: (dest: unknown) => void) { super(); }
  override pipe<T extends NodeJS.WritableStream>(dest: T, opts?: { end?: boolean }): T {
    this.onPipe(dest);
    return super.pipe(dest, opts);
  }
}

/**
 * DATA 스트림이 쓰는 소켓(TLS 소켓 포함 — net.Socket). nodemailer는 DATA 스트림을 만들 때 먼저 소켓에 pipe 한 뒤(_createSendStream) 메시지를 DATA 스트림에 pipe 하므로,
 * 메시지 pipe 순간 DATA 스트림의 pipe 대상에 소켓이 있다. 그 대상 목록은 Node 내부 필드(_readableState.pipes)로만 볼 수 있다 — nodemailer · Node 공개 API에
 * DATA 스트림의 소켓을 얻는 길이 없어서다. 못 찾으면(내부 구조가 바뀜) undefined → 판단 불가 = 넘어간 것으로(수락 미확인, D-148 ⑤ 기본값).
 */
const pipedSocket = (data: Readable): net.Socket | undefined =>
  ((data as unknown as { _readableState?: { pipes?: unknown } })._readableState?.pipes as unknown[] | undefined)?.find?.((p): p is net.Socket => p instanceof net.Socket);

/**
 * 운영 SMTP 전송. DATA 끝 표시 알림(TP4303-R06 · R10 · D-148 ⑤): 메시지 스트림의 마지막 단계(processFunc)를 덧대 nodemailer DATA 스트림과 그 소켓을 붙잡는다.
 * DATA 스트림은 입력이 끝나면 끝 표시(.)를 내보내고(data-stream _flush) pipe로 socket.write 한다 — DATA 스트림이 끝나면(end) 끝 표시까지 socket.write로 넘어갔다.
 * 그때 onDataEnd를 부르고, 끝 표시가 아직 소켓 쓰기 버퍼에 남았는지(socket.writableLength > 0 — 쓰기 콜백 전, 커널로 넘어가지 않음)를 pending으로 넘긴다.
 * 소켓 쓰기가 밀리면 DATA 스트림은 끝나지 않는다(끝 표시가 nodemailer 버퍼에 남음) → onDataEnd 전 = 끝 표시 전(다시 시도). MIME 스트림 끝(이 단계의 end)만으로는 판정하지 않는다(TP4303-R10).
 * DATA 스트림을 붙잡지 못하면(pipe 대상이 스트림이 아님) 예전처럼 이 단계의 end에 pending 없이 알린다(판단 불가 = 수락 미확인).
 */
export const smtpTransport: TransportFactory = (c) => {
  const t = nodemailer.createTransport(smtpTransportOptions(c));
  t.use('stream', (mail, done) => {
    const onDataEnd = mail.data.onDataEnd;
    if (typeof onDataEnd === 'function') {
      mail.message.processFunc((input) => {
        let data: Readable | undefined;
        let told = false;
        const tell = (pending?: () => boolean) => { if (!told) { told = true; onDataEnd(pending); } };
        const out = new DataEndTap((dest) => {
          if (data || !(dest instanceof Readable)) return;
          data = dest;
          const s = pipedSocket(dest); // DATA 스트림 end 때는 pipe가 이미 풀려(unpipe) 있으므로 지금 붙잡는다
          // 소켓이 이미 닫혔으면(연결 끊김 · 취소) 버퍼에 남은 값으로 판단할 수 없다 → 넘어간 것으로(수락 미확인)
          dest.once('end', () => tell(s ? () => !s.destroyed && s.writableLength > 0 : undefined));
        });
        out.once('end', () => { if (!data) tell(); });
        pipeline(input, out, () => undefined); // 입력 오류는 out을 깨뜨려 SMTP 쪽 오류로 간다
        return out;
      });
    }
    done();
  });
  return t;
};

export interface SendResult { sent: number; retried: number; failed: number }
export interface SendOpts {
  transport?: TransportFactory;
  env?: Readonly<Record<string, string | undefined>>;
  /** 시각 — 시험은 주입한 시계(시험용 경로를 만들지 않는다) */
  now?: () => Date;
  /** 한 번에 보낼 최대 줄 */
  batch?: number;
  /** SMTP 시도 전체(연결 · 인사 · 전송) 종료 기한(ms) — 없으면 환경 변수 MAIL_SMTP_DEADLINE_MS · 기본 5초(D-148 ②) */
  smtpDeadlineMs?: number;
  /** 받는 사람 계정 행 잠금을 기다리는 최대 시간(ms) — 기본 MAIL_LOCK_TIMEOUT_MS(D-148 ①) */
  lockTimeoutMs?: number;
  signal?: AbortSignal;
  log?: Logger;
}

const MAIL_TEXT_TAIL = '\n\nNeoDB에서 확인하세요.\n이 메일은 보내기 전용입니다.';
const OFF = '메일 설정이 꺼져 있습니다';
/** 잠금을 얻지 못해 이번 차례를 건너뛴 줄의 last_error — 시도 수는 쓰지 않는다 */
const LOCKED = '받는 사람 계정이 다른 작업에 잠겨 있어 다음 차례로 미뤘습니다(locked)';

/**
 * SMTP 시도 전체 종료 기한 기본값(ms, D-148 ②). 발송 트랜잭션은 이 동안 받는 사람 계정 행을 FOR SHARE로 쥐므로,
 * 로그인 성공 · 계정 저장(iam.users 갱신)이 막힐 수 있는 최대 시간 = 이 값(+ 잠금 뒤 자격 조회).
 */
export const MAIL_SMTP_DEADLINE_MS = 5000;
/** 받는 사람 계정 행 잠금(FOR SHARE)을 기다리는 최대 시간(ms, D-148 ①) — 넘기면 이번 차례는 건너뛰고 다음 차례에 다시 */
export const MAIL_LOCK_TIMEOUT_MS = 2000;
/** 잠금을 얻지 못한 줄을 다시 볼 때까지(초) — 1분 cron과 같다 */
const LOCKED_RETRY_SEC = 60;

/** 종료 기한 — 환경 변수 MAIL_SMTP_DEADLINE_MS(1000 ~ 60000 정수 ms), 없거나 틀리면 기본 5초 */
export function smtpDeadlineMs(env: Readonly<Record<string, string | undefined>>): number {
  const raw = env.MAIL_SMTP_DEADLINE_MS?.trim() ?? '';
  const v = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return v >= 1000 && v <= 60_000 ? v : MAIL_SMTP_DEADLINE_MS;
}

/**
 * 수락 미확인(TP4303-R06 · D-148 ⑤) — DATA 끝 표시를 보낸 뒤 최종 응답을 받지 못함(종료 기한 · 작업 중지 · 응답 없이 연결이 끝남).
 * 서버가 메일을 받았을 수 있으므로 다시 보내지 않고 실패 목록에 둔다(같은 메일이 두 번 가는 것보다 운영자 확인을 택함). last_error 이유 코드 (unconfirmed)
 */
export class MailUnconfirmedError extends Error {
  constructor(reason: string) {
    super(`${reason} 메일 서버가 받았는지 확인하지 못했습니다 — 같은 메일이 두 번 가지 않게 다시 보내지 않습니다. 받는 사람에게 받았는지 확인하세요(unconfirmed)`);
    this.name = 'MailUnconfirmedError';
  }
}

/** SMTP 서버가 응답 코드로 답한 오류(거절 · 일시 오류) — 서버가 받지 않았다고 분명히 말한 경우 */
const hasSmtpReply = (e: unknown): boolean => typeof (e as { responseCode?: unknown } | undefined)?.responseCode === 'number';

/**
 * 기한 안에 SMTP 인계(TP4303-R04 · D-148 ②) — 연결 · 인사 · 전송 전체에 기한 하나. 기한(또는 바깥 신호 — 작업 중지)에 취소 신호를 보내고
 * (nodemailer SMTP 전송은 그 신호로 연결을 닫는다) 전송이 신호에 답하지 않아도 그 자리에서 실패로 끝낸다 → 호출자가 트랜잭션을 끝내 잠금을 푼다.
 * 단계 구분(TP4303-R06 · D-148 ⑤): 기한 · 중지가 DATA 끝 표시 **전**(연결 · 인사 · MAIL/RCPT · 본문 전송)이면 그 오류(다시 시도 대상),
 * 끝 표시 **뒤**(전송이 onDataEnd를 부른 뒤 — 끝 표시가 소켓 쓰기 버퍼에 남아 있으면(pending) 아직 전, TP4303-R10)면 MailUnconfirmedError. 끝 표시 뒤 SMTP 응답 코드 없이 실패해도(연결 끊김 · 소켓 시간 초과) 수락 미확인,
 * 응답 코드가 있는 거절은 그 오류 그대로(서버가 받지 않았다).
 */
export async function sendWithin(t: MailTransport, m: MailMessage, ms: number, outer?: AbortSignal): Promise<void> {
  const ac = new AbortController();
  let ended = false; // DATA 끝 표시를 소켓에 넘겼다
  let pending: (() => boolean) | undefined; // 끝 표시가 아직 소켓 쓰기 버퍼에 남았는가(전송이 알릴 때만)
  // 서버가 끝 표시를 받았을 수 있다 — 소켓에 넘겼고 쓰기 버퍼에 남아 있지 않다(판단 불가면 받았을 수 있는 것으로, TP4303-R10)
  const handedOff = () => ended && !(pending?.() ?? false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onOuter: (() => void) | undefined;
  const stop = new Promise<never>((_, reject) => {
    // 기한 오류를 먼저 확정한 뒤 취소 신호(nodemailer는 신호를 받자마자 자기 오류 ‘Message sending aborted’로 끝낸다 — 기록에는 이유가 남게)
    // 판정은 취소(연결을 닫음) 전 이 순간의 소켓 상태로 한다
    const cancel = (e: Error, afterData: string) => { reject(handedOff() ? new MailUnconfirmedError(afterData) : e); ac.abort(e); };
    timer = setTimeout(() => cancel(
      new Error(`SMTP 종료 기한(${ms / 1000}초)을 넘겨 전송을 취소했습니다(deadline)`),
      `DATA 끝 표시를 보낸 뒤 최종 응답이 SMTP 종료 기한(${ms / 1000}초) 안에 오지 않았습니다.`,
    ), ms);
    onOuter = () => cancel(new Error('메일 발송 작업이 중지되어 전송을 취소했습니다'), 'DATA 끝 표시를 보낸 뒤 메일 발송 작업이 중지되었습니다.');
    if (outer?.aborted) onOuter();
    else outer?.addEventListener('abort', onOuter, { once: true });
  });
  try {
    await Promise.race([t.sendMail({ ...m, signal: ac.signal, onDataEnd: (p) => { ended = true; pending = p; m.onDataEnd?.(p); } }), stop]);
  } catch (e) {
    if (handedOff() && !(e instanceof MailUnconfirmedError) && !hasSmtpReply(e)) {
      throw new MailUnconfirmedError(`DATA 끝 표시를 보낸 뒤 최종 응답 없이 전송이 끝났습니다(${errText(e).slice(0, 200)}).`);
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (onOuter) outer?.removeEventListener('abort', onOuter);
  }
}

/** pg 오류 코드(drizzle이 감싼 오류는 cause) */
const pgCode = (e: unknown): string | undefined =>
  [e, (e as { cause?: unknown } | undefined)?.cause].map((x) => (x as { code?: unknown } | undefined)?.code).find((c): c is string => typeof c === 'string');

/**
 * 받는 사람 계정 행을 FOR SHARE로 잠그고 읽는다(TP4303-R01) — 기다림은 lockTimeoutMs까지(D-148 ①, lock_timeout). 못 얻으면 'locked'.
 * 저장점(savepoint) 안에서 하므로 잠금 시간 초과가 바깥 트랜잭션(메일 줄 FOR UPDATE)을 깨지 않는다. 잠금을 얻으면 lock_timeout은 기본값으로 되돌린다.
 */
async function lockRecipient(tx: DbTx, id: string, lockTimeoutMs: number): Promise<{ status: string; until: string | null; mail: string } | null | 'locked'> {
  const U = schema.users;
  try {
    return await tx.transaction(async (sp) => {
      await sp.execute(sql`select set_config('lock_timeout', ${`${Math.max(1, Math.trunc(lockTimeoutMs))}ms`}, true)`);
      const [u] = await sp.select({ status: U.status, until: U.until, mail: U.mail }).from(U).where(eq(U.id, id)).for('share');
      await sp.execute(sql`set local lock_timeout to default`);
      return u ?? null;
    });
  } catch (e) {
    if (pgCode(e) === '55P03') return 'locked'; // lock_not_available
    throw e;
  }
}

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
 * 잠금은 lockTimeoutMs까지만 기다린다(못 얻으면 retry — 이번 차례 건너뜀, D-148 ①). 판정 시각은 **잠금을 얻은 뒤** now()로 다시 읽는다(TP4303-R05 · D-148 ③ —
 * 기다리는 사이 확인 기한 · KST 자정이 지났으면 그 시각으로 본다).
 */
export async function recheckMailTarget(
  tx: DbTx, r: { topic: MailKind; bizKey: string; toUser: string }, now: () => Date, lockTimeoutMs: number = MAIL_LOCK_TIMEOUT_MS,
): Promise<{ ok: true; to: string } | { ok: false; why: string; retry?: true }> {
  // 받는 사람 계정 행을 먼저 잠근다(FOR SHARE — TP4303-R01). 이 트랜잭션은 SMTP 인계가 끝날 때까지(최대 종료 기한) 열려 있으므로, 계정 행을 고치는 주소 변경 · 역할 · 담당 회수 ·
  // 중지(api users.service 저장 — iam.users UPDATE)는 발송 인계 뒤로 줄을 선다. 잠금을 기다렸다면 확정된 최신 행을 읽는다(READ COMMITTED). 보낼 주소 = 이 행의 주소
  const u = await lockRecipient(tx, r.toUser, lockTimeoutMs);
  if (u === 'locked') return { ok: false, why: LOCKED, retry: true };
  const at = now(); // 잠금을 얻은 뒤의 시각(TP4303-R05)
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
  const deadline = o.smtpDeadlineMs ?? smtpDeadlineMs(env);
  const lockTimeoutMs = o.lockTimeoutMs ?? MAIL_LOCK_TIMEOUT_MS;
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
        const chk = await recheckMailTarget(tx, { topic: r.topic, bizKey: r.biz_key, toUser: r.to_user }, now, lockTimeoutMs);
        if (!chk.ok && chk.retry) {
          // 계정 행 잠금을 기한 안에 얻지 못함(D-148 ①) — 보내지 않고 시도 수도 쓰지 않고 다음 차례로
          await tx.update(M).set({ lastError: chk.why, nextAt: new Date(at.getTime() + LOCKED_RETRY_SEC * 1000) }).where(eq(M.id, id));
          out.retried++;
          o.log?.warn('메일 다음 차례로(계정 잠김)', { mailId: id });
          return true;
        }
        if (!chk.ok) { await fail(chk.why); return true; }
        try {
          if (passErr) throw new Error(passErr);
          transport ??= (o.transport ?? smtpTransport)({ ...cfg, pass });
          // SMTP 시도 전체에 종료 기한(TP4303-R04) — 넘기면 취소 · 실패로 잡혀 다시 시도 예약, 트랜잭션이 끝나 계정 행 잠금이 풀린다
          await sendWithin(transport, { from: cfg.from, to: chk.to, subject: r.subject, text: `${r.subject}${MAIL_TEXT_TAIL}` }, deadline, o.signal);
          // 기록의 to_addr는 줄을 넣을 때 값 그대로(0037 열 권한 — 앱 계정은 to_addr를 고칠 수 없다, followups). 실제로는 지금 주소로 보낸다
          await tx.update(M).set({ status: 'sent', sentAt: at, attempts, lastError: null }).where(eq(M.id, id));
          out.sent++;
        } catch (e) {
          const why = scrub(errText(e), pass);
          // DATA 끝 표시 뒤 최종 응답 없음(TP4303-R06 · D-148 ⑤) — 서버가 받았을 수 있다: 다시 보내지 않고 실패 목록(수락 미확인)
          if (e instanceof MailUnconfirmedError || attempts >= MAIL_RETRY.limit) { await fail(why); return true; }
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
