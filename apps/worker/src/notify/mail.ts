// 메일 보낼 줄 만들기(T-P4-303, 설계 §13.5 — 메일은 outbox → worker) — outbox 토픽 → 받는 사람 → notify.mails(queued) 한 줄씩.
// 받는 사람 = **결재선 담당자만**(목업 settings.html 90 ~ 91줄): 결재 요청은 지금 차례 결재자, 승인 · 반려 · 회수는 신청자와 앞 단계 결재자.
// 참조 · 후보 · 재검토는 앱 알림만. 관리 변경 확인 요청(N-07)은 확인할 수 있는 사람(rules adminConfirmersOf)에게.
// 멱등(F-338): 업무 키 = domain mailBizKey(종류, outbox 업무 키 전체, 받는 사람 id) — notify.mails 유일 색인이 다시 전달 · 겹친 처리에서 한 통만 남긴다.
// 실제 발송은 notify/mail-send.ts(notify.mail_send). 메일이 꺼져 있으면(org.mail 없음 · host null) 줄을 만들지 않는다(앱 알림만).
import { realpathSync, readFileSync } from 'node:fs';
import { eq, inArray, sql } from 'drizzle-orm';
import { schema, type Db, type DbTx } from '@neodb/db';
import {
  MAIL_ADDR_RE, MAIL_LIMITS, MAIL_RETRY, mailBizKey, parseNotifyPayload, secretRefScope, secretsDirFromEnv, normalizeAbsPath, secretFileInside,
  type AdminRequestNotifyPayload, type MailTopic, type NotifyPrefs, type SmtpSecurity,
} from '@neodb/domain';
import { adminConfirmersOf, apprLiveHist, apprNotices, canSeeNotifyTarget, type NotifyApprDoc, type NotifyApprEvent, type RulesCtx } from '@neodb/rules';
import type { OutboxEvent, OutboxHandler } from '../jobs/outbox.js';
import { apprEventOf, apprEventRow, type NotifyHistRow } from './appr-event.js';
import { loadApprDoc, loadNotifyCtx, loadPrefs } from './context.js';

/** api가 테스트 발송 줄을 넣은 뒤 · 이 파일이 줄을 넣은 뒤 보내는 깨우기 채널 — notify.mail_send를 바로 넣는다(1분 cron은 안전망). apps/api org/mail.service.ts와 같은 문자열 */
export const MAIL_WAKE_CHANNEL = 'neodb_mail_wake';
/** 재시도 간격 상한(초) */
export const MAIL_RETRY_MAX_SEC = 3600;
/** n번째 실패 뒤 다음 시도까지(초) — domain MAIL_RETRY(60초부터 두 배) · 상한 1시간 */
export const mailRetryDelaySec = (attempts: number): number =>
  Math.min(MAIL_RETRY_MAX_SEC, MAIL_RETRY.delaySec * (MAIL_RETRY.backoff ? 2 ** Math.max(0, attempts - 1) : 1));

/* ---------- 받는 사람 ---------- */

export interface MailTarget { userId: string; kind: 'appr' | 'res' | 'confirm'; subject: string }

/** 메일을 보내는 결재 일 — 승인 · 반려 · 항목 반려 · 회수(의견 · 실행 취소는 앱 알림만) */
const RESULT_MAIL_ACTS: Readonly<Record<string, string>> = { approve: '승인', reject: '반려', reject_items: '항목 반려', withdraw: '회수' };
const wantsResMail = (p: Readonly<NotifyPrefs> | undefined): boolean => !(p?.mailOff ?? []).includes('res');
const cut = (s: string) => (s.length <= MAIL_LIMITS.subject ? s : `${s.slice(0, MAIL_LIMITS.subject - 1)}…`);

/**
 * 결재 사건 하나의 메일 받는 사람. approvers = 이 문서에서 앞서 승인한 사람(이력의 approve 행 — 실행한 사람 · 신청자는 뺀다).
 * 모두 그 문서를 지금 볼 수 있는 사람만(rules canSeeNotifyTarget — 중지 · 기한 만료 · 열람 범위 밖 제외).
 * 신청자 몫은 ‘내 신청 결과’ 메일 설정(mailOff res)을 따른다. 결재 요청(내 차례)은 끌 수 없다.
 */
export function apprMailTo(ctx: RulesCtx, doc: NotifyApprDoc, ev: NotifyApprEvent, approvers: readonly string[], prefs: ReadonlyMap<string, Readonly<NotifyPrefs>>): MailTarget[] {
  const users = new Map(ctx.users.map((u) => [u.id, u]));
  const target = { t: 'doc' as const, doc };
  const ok = (id: string) => canSeeNotifyTarget(ctx, users.get(id), target);
  const drafts = apprNotices(ctx, doc, ev);
  const out = new Map<string, MailTarget>();
  for (const d of drafts.filter((x) => x.kind === 'appr')) for (const id of d.to) if (ok(id)) out.set(id, { userId: id, kind: 'appr', subject: cut(d.title) });
  const label = RESULT_MAIL_ACTS[ev.act];
  if (label) {
    const subject = cut(drafts.find((x) => x.kind === 'res')?.title ?? `${doc.id} ${label} — ${doc.title}`);
    if (doc.req !== ev.actor.id && ok(doc.req) && wantsResMail(prefs.get(doc.req)) && !out.has(doc.req)) out.set(doc.req, { userId: doc.req, kind: 'res', subject });
    for (const id of new Set(approvers)) {
      if (id === ev.actor.id || id === doc.req || out.has(id) || !ok(id)) continue;
      out.set(id, { userId: id, kind: 'res', subject });
    }
  }
  return [...out.values()].sort((a, b) => a.userId.localeCompare(b.userId));
}

/**
 * 결과 메일의 앞 단계 결재자(TP4303-05 · 목업 settings.html 92줄) — **그 사건 행 앞에 기록된** 승인 가운데 사건 시점까지 실행 취소되지 않은 것만.
 * 앞 사건의 전달이 늦어 뒷 단계 승인이 먼저 기록돼 있어도 뒷 단계 결재자는 후보가 아니다. 사건 행이 없으면 빈 목록. hist = 거르지 않은 전체 이력(오래된 것부터)
 */
export function priorApprovers(hist: readonly NotifyHistRow[], eventId: number): string[] {
  const i = hist.findIndex((h) => h.id === eventId);
  if (i < 0) return [];
  const upTo = hist.slice(0, i + 1).map((h) => ({ ...h, whoId: h.who }));
  return [...new Set(apprLiveHist(upTo).filter((h) => h.id !== eventId && h.act === 'approve').map((h) => h.who))];
}

/* ---------- 보낼 줄 넣기 ---------- */

/** 메일 설정이 켜져 있는가(org.mail 행이 있고 host가 있다) */
export async function mailOn(q: Db | DbTx): Promise<boolean> {
  const [m] = await q.select({ host: schema.orgMail.host }).from(schema.orgMail).where(eq(schema.orgMail.id, 1));
  return !!m?.host;
}

export interface MailQueueRow { topic: MailTopic; ref: string; userId: string; subject: string }

/**
 * 받는 사람마다 한 줄(queued) — 주소는 지금 계정의 메일(형식이 틀리거나 없는 계정은 건너뛴다). 메일이 꺼져 있으면 아무것도 넣지 않는다.
 * 넣은 줄이 있으면 같은 트랜잭션에서 깨우기(커밋될 때만 나간다). 돌려주는 값 = 새로 넣은 줄 수.
 */
export async function queueMails(tx: DbTx, rows: readonly MailQueueRow[]): Promise<number> {
  if (!rows.length || !(await mailOn(tx))) return 0;
  const U = schema.users;
  const ids = [...new Set(rows.map((r) => r.userId))];
  const addr = new Map((await tx.select({ id: U.id, mail: U.mail }).from(U).where(inArray(U.id, ids))).map((u) => [u.id, u.mail.trim().toLowerCase()]));
  const values = rows.flatMap((r) => {
    const to = addr.get(r.userId);
    if (!to || to.length > 254 || !MAIL_ADDR_RE.test(to)) return [];
    return [{ bizKey: mailBizKey(r.topic, r.ref, r.userId), topic: r.topic, toUser: r.userId, toAddr: to, subject: r.subject.slice(0, MAIL_LIMITS.subject) }];
  });
  if (!values.length) return 0;
  const added = await tx.insert(schema.mails).values(values).onConflictDoNothing({ target: schema.mails.bizKey }).returning({ id: schema.mails.id });
  if (added.length) await tx.execute(sql`select pg_notify(${MAIL_WAKE_CHANNEL}, '')`);
  return added.length;
}

/** outbox 처리기 — appr.notify(결재선 메일) · org.admin_request(관리 변경 확인 요청 메일). 처리기 하나 = 트랜잭션 하나 */
export function createMailHandlers(o: { getDb: () => Db; now?: () => Date }): { 'appr.notify': OutboxHandler; 'org.admin_request': OutboxHandler } {
  return {
    'appr.notify': async (e: OutboxEvent) => {
      const p = parseNotifyPayload('appr.notify', e.payload);
      if (!p) throw new Error(`appr.notify 본문 모양이 틀립니다(${e.bizKey})`);
      await o.getDb().transaction(async (tx) => {
        if (!(await mailOn(tx))) return;
        const d = await loadApprDoc(tx, p.docId);
        if (!d) throw new Error(`결재 문서가 없습니다(${p.docId})`);
        const ctx = await loadNotifyCtx(tx, (o.now ?? (() => new Date()))());
        const ev = apprEventOf(p, e.bizKey, { req: d.doc.req, batchId: d.batchId }, d.hist, d.items, new Map(ctx.users.map((u) => [u.id, u.name])));
        const approvers = priorApprovers(d.hist, apprEventRow(p, e.bizKey, d.hist).id);
        const prefs = await loadPrefs(tx, [d.doc.req]);
        const to = apprMailTo(ctx, d.doc, ev, approvers, prefs);
        await queueMails(tx, to.map((t) => ({ topic: 'appr.line', ref: e.bizKey, userId: t.userId, subject: t.subject })));
      });
    },
    'org.admin_request': async (e: OutboxEvent) => {
      const p = parseAdminRequestPayload(e.payload);
      if (!p) throw new Error(`org.admin_request 본문 모양이 틀립니다(${e.bizKey})`);
      await o.getDb().transaction(async (tx) => {
        if (!(await mailOn(tx))) return;
        const AR = schema.adminRequests;
        const [r] = await tx.select({ kind: AR.kind, status: AR.status, requester: AR.requester, target: AR.target, until: AR.until }).from(AR).where(eq(AR.id, p.requestId));
        const at = (o.now ?? (() => new Date()))();
        if (!r || r.status !== 'wait' || r.until.getTime() <= at.getTime()) return; // 끝났거나 기한이 지난 요청 — 확인 요청 메일을 보내지 않는다
        const ctx = await loadNotifyCtx(tx, at);
        const users = new Map(ctx.users.map((u) => [u.id, u]));
        const to = adminConfirmersOf(ctx, { kind: r.kind, status: 'wait', requester: r.requester, target: r.target })
          .filter((u) => canSeeNotifyTarget(ctx, users.get(u.id), { t: 'own' }));
        const subject = `${p.no} 확인 요청 — ${p.title}`;
        await queueMails(tx, to.map((u) => ({ topic: 'admin.confirm', ref: e.bizKey, userId: u.id, subject })));
      });
    },
  };
}

/** outbox org.admin_request 본문(domain AdminRequestNotifyPayload) — 모양이 틀리면 null */
export function parseAdminRequestPayload(v: unknown): AdminRequestNotifyPayload | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  const s = (k: string) => typeof b[k] === 'string' && (b[k] as string).length > 0;
  return s('requestId') && s('no') && s('kind') && s('requester') && typeof b.title === 'string'
    ? { requestId: b.requestId as string, no: b.no as string, kind: b.kind as string, requester: b.requester as string, title: b.title as string }
    : null;
}

/* ---------- SMTP ---------- */

export interface SmtpConfig { host: string; port: number; security: SmtpSecurity; from: string; user: string | null; pass: string | null }

/** nodemailer 전송 옵션 — tls = 처음부터 TLS(465), starttls = STARTTLS 필수(못 하면 실패), none = TLS 안 씀(내부망 중계) */
export function smtpTransportOptions(c: SmtpConfig): { host: string; port: number; secure: boolean; requireTLS?: true; ignoreTLS?: true; auth?: { user: string; pass: string }; connectionTimeout: number; greetingTimeout: number; socketTimeout: number } {
  return {
    host: c.host, port: c.port, secure: c.security === 'tls',
    ...(c.security === 'starttls' ? { requireTLS: true as const } : {}),
    ...(c.security === 'none' ? { ignoreTLS: true as const } : {}),
    ...(c.user ? { auth: { user: c.user, pass: c.pass ?? '' } } : {}),
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  };
}

/**
 * 실제 경로(realpath — 바로가기를 따라간 값)가 비밀 폴더 실제 경로 아래인가(TP4303-02 · D-136 ③). Windows 실제 경로는 드라이브(볼륨)로 시작한다 —
 * **볼륨이 같아야 하고**(대소문자 무시) 볼륨을 뺀 나머지를 디렉터리 경계(구분자)로 본다. 한쪽만 볼륨이 있거나 UNC(//서버)면 거부.
 * 저장된 참조 문자열 판정(domain secretRefScope — 순수 POSIX)과 겹치지 않는다: 이쪽은 파일 시스템이 돌려준 실제 경로를 보는 읽기 직전 확인이라 worker에 둔다.
 */
export function realPathInside(real: string, realDir: string): boolean {
  const split = (x: string): { vol: string; rest: string } | null => {
    const s = x.replace(/\\/g, '/');
    if (s.startsWith('//')) return null;
    const m = /^([A-Za-z]):(\/.*)?$/.exec(s);
    if (m) return { vol: m[1]!.toUpperCase(), rest: m[2] ?? '/' };
    return /^[A-Za-z]:/.test(s) ? null : { vol: '', rest: s };
  };
  const p = split(real), d = split(realDir);
  if (!p || !d || p.vol !== d.vol) return false;
  const pn = normalizeAbsPath(p.rest), dn = normalizeAbsPath(d.rest);
  return !!pn && !!dn && secretFileInside(pn, dn);
}

export interface SecretIo { readFile?: (p: string) => string; realpath?: (p: string) => string }

/**
 * 비밀 참조 → 값(D-136 ③ — 범위 판정은 SSO와 같은 domain secretRefScope). env: 허용 이름만 · file: 비밀 폴더(NEODB_SECRETS_DIR) 아래 파일만,
 * 바로가기를 따라간 실제 경로도 폴더 안이어야 한다. 파일은 첫 줄. 오류 문구에 값을 싣지 않는다.
 */
export function readSecretRef(ref: string, env: Readonly<Record<string, string | undefined>>, io: SecretIo = {}): string {
  const dir = secretsDirFromEnv(env.NEODB_SECRETS_DIR);
  if (secretRefScope(ref, dir) !== 'ok') throw new Error('SMTP 비밀번호 참조가 허용 범위 밖입니다');
  if (ref.startsWith('env:')) {
    const v = env[ref.slice(4)];
    if (!v) throw new Error(`SMTP 비밀번호 환경 변수가 비어 있습니다(${ref.slice(4)})`);
    return v;
  }
  const real = (io.realpath ?? ((p: string) => realpathSync(p)));
  let path: string;
  let base: string;
  try { path = real(ref.slice(5)).replace(/\\/g, '/'); base = real(dir).replace(/\\/g, '/'); } catch { throw new Error('SMTP 비밀번호 파일을 찾지 못했습니다'); }
  if (!realPathInside(path, base)) throw new Error('SMTP 비밀번호 참조가 허용 범위 밖입니다(바로가기)');
  const text = (io.readFile ?? ((x: string) => readFileSync(x, 'utf8')))(path);
  const first = text.split(/\r?\n/)[0]!.trim();
  if (!first) throw new Error('SMTP 비밀번호 파일이 비어 있습니다');
  return first;
}
