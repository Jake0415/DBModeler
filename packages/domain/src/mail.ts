/**
 * SMTP 설정 · 메일 outbox(T-P4-301, F-779 SMTP 몫) — 목업 settings.html 89 ~ 92줄(설정 › 기관 ‘메일 알림’: SMTP 서버 · 발신 주소 · [테스트 발송],
 * ‘결재선 담당자에게만 발송’ · 결재 요청은 지금 차례 결재자에게, 승인 · 반려 · 회수는 신청자와 앞 단계 결재자에게 · 참조 · 후보 · 재검토는 앱 알림만).
 * 설계 01 §13.5 338줄(메일은 outbox → worker, 업무 키 중복 억제 · 재시도 · 실패 목록). 발송은 303(worker) · 화면은 304.
 * **SMTP 비밀번호는 값이 아니라 참조만**(isSecretRef — file:/… 또는 env:…).
 */
import { SECRET_REF_SCOPE_TEXT, secretRefScope, SECRETS_DIR_DEFAULT, type SecretScopeOpts } from './auth-sso.js';
import { sha256Hex } from './sha256.js';
import type { OrgParsed } from './org.js';

export const SMTP_SECURITY = ['none', 'starttls', 'tls'] as const;
export type SmtpSecurity = (typeof SMTP_SECURITY)[number];
export const SMTP_PORT_DEFAULT = 587;
export const MAIL_LIMITS = Object.freeze({ host: 253, from: 254, user: 128, subject: 200, error: 500, bizKey: 200 });
/** 포트로 고르는 보안 기본값 — 465 = 처음부터 TLS, 25 = 평문(내부망 중계), 그 밖 = STARTTLS */
export const smtpSecurityFor = (port: number): SmtpSecurity => (port === 465 ? 'tls' : port === 25 ? 'none' : 'starttls');

const HOST_RE = /^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
const isPort = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 65535;
/** 목업 한 칸 ‘mail.kda.go.kr:587’ → 호스트 · 포트(포트가 없으면 587). 틀리면 null */
export function parseSmtpServer(v: string): { host: string; port: number } | null {
  const m = /^([^:\s]+)(?::(\d{1,5}))?$/.exec(v.trim());
  if (!m || !HOST_RE.test(m[1]!)) return null;
  const port = m[2] === undefined ? SMTP_PORT_DEFAULT : Number(m[2]);
  return isPort(port) ? { host: m[1]!, port } : null;
}
export const formatSmtpServer = (host: string, port: number): string => `${host}:${port}`;
/** 발신 주소 — 사용자 메일 검사와 같은 수준(연속 점 · 도메인 점 필수), 소문자로 저장 */
export const MAIL_ADDR_RE = /^(?!.*\.\.)[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

/** 설정 › 기관 메일 설정(GET 응답) — host null = 메일 끔(앱 알림만) */
export interface OrgMailBody { host: string | null; port: number | null; security: SmtpSecurity | null; from: string | null; user: string | null; passwordRef: string | null }
export interface OrgMail extends OrgMailBody { rev: number; updatedAt: string | null; updatedBy: string | null }

type Fail = Extract<OrgParsed<never>, { ok: false }>;
const malformed: Fail = { ok: false, code: 'VALIDATION_MALFORMED', message: '요청을 처리하지 않았습니다. 요청 내용이 올바르지 않습니다. 새로고침한 뒤 다시 시도하세요' };
const fmt = (field: string, message: string): Fail => ({ ok: false, field, code: 'VALIDATION_FORMAT', message });
const OFF: OrgMailBody = Object.freeze({ host: null, port: null, security: null, from: null, user: null, passwordRef: null });

/** PUT /org/mail 본문 — host null이면 끄기(다른 칸은 버림). 비밀번호 칸(password)은 받지 않는다(모르는 칸 = 형식 오류) */
/** opts.secretsDir = 비밀 폴더(domain secretsDirFromEnv(NEODB_SECRETS_DIR)) — 비밀번호 참조 범위(D-136 ③) */
export function parseOrgMail(body: unknown, opts: SecretScopeOpts = {}): OrgParsed<OrgMailBody> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return malformed;
  const b = body as Record<string, unknown>;
  if (!Object.keys(b).every((k) => ['host', 'port', 'security', 'from', 'user', 'passwordRef'].includes(k))) return malformed;
  if (b.host === null) return { ok: true, value: { ...OFF } };
  if (typeof b.host !== 'string') return malformed;
  const host = b.host.trim();
  if (!host) return { ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'host', message: 'SMTP 서버를 입력하세요' };
  if (!HOST_RE.test(host)) return fmt('host', 'SMTP 서버는 호스트 이름 또는 IP 주소입니다');
  if (!isPort(b.port)) return fmt('port', '포트는 1 ~ 65535입니다');
  if (!(SMTP_SECURITY as readonly unknown[]).includes(b.security)) return fmt('security', '보안은 없음 · STARTTLS · TLS 중 하나입니다');
  if (typeof b.from !== 'string') return malformed;
  const from = b.from.trim().toLowerCase();
  if (!from) return { ok: false, code: 'VALIDATION_REQUIRED_INPUT', field: 'from', message: '발신 주소를 입력하세요' };
  if (from.length > MAIL_LIMITS.from || !MAIL_ADDR_RE.test(from)) return fmt('from', '발신 주소 형식이 맞지 않습니다');
  let user: string | null = null;
  if (b.user !== undefined && b.user !== null) {
    if (typeof b.user !== 'string' || b.user.trim().length > MAIL_LIMITS.user || /\s/.test(b.user.trim())) return fmt('user', '사용자 이름 형식이 맞지 않습니다');
    user = b.user.trim() || null;
  }
  let passwordRef: string | null = null;
  if (b.passwordRef !== undefined && b.passwordRef !== null && b.passwordRef !== '') {
    const sc = secretRefScope(b.passwordRef, opts.secretsDir ?? SECRETS_DIR_DEFAULT);
    if (sc === 'format') return fmt('passwordRef', '비밀번호는 값이 아니라 참조(file:/… 또는 env:…)로 넣으세요');
    if (sc !== 'ok') return fmt('passwordRef', SECRET_REF_SCOPE_TEXT[sc]);
    passwordRef = b.passwordRef as string;
  }
  return { ok: true, value: { host, port: b.port, security: b.security as SmtpSecurity, from, user, passwordRef } };
}

/** 테스트 발송(목업 92줄 토스트 ‘테스트 메일을 보냈습니다’) — 받는 사람 = 요청한 사람의 메일. 메일이 꺼져 있으면 409 CONFLICT_STATE(detail.reason mail_off) */
export const MAIL_TEST_TOAST = '테스트 메일을 보냈습니다';
export const MAIL_CONFLICTS = ['mail_off'] as const;
/**
 * 테스트 발송 업무 키 참조(TP4301-07) = 요청한 사람 + Idempotency-Key(domain isIdempotencyKey). 같은 키로 다시 보내면 같은 업무 키 → notify.mails 유일 인덱스에
 * 걸리므로 새 줄을 넣지 않고 **처음 넣은 줄(mailId · to)을 그대로 202로 돌려준다**(응답이 유실돼 다시 눌러도 한 통).
 */
export const mailTestRef = (userId: string, idempotencyKey: string): string => `${userId}:${idempotencyKey}`;
/** 테스트 발송 operation 이름(재시도 키의 가운데 — 같은 Idempotency-Key를 다른 요청에 써도 겹치지 않게) */
export const MAIL_TEST_OPERATION = 'orgTestMail';
/**
 * 테스트 발송 재시도 키(TP4301-R07 · F-1383) = (사용자 · operation · Idempotency-Key) — **받는 주소를 넣지 않는다**. 처음 요청과 재시도 사이에
 * 요청한 사람의 메일 주소가 바뀌어도 키가 같아 새 줄을 넣지 않고 처음 넣은 줄의 mailId · to를 그대로 돌려준다(주소가 들어가면 주소가 바뀐 재시도가 두 번째 메일이 된다).
 * notify.mails.biz_key에 이 값을 넣는다(test 종류 — mailBizKey(test, …)는 쓰지 않는다). 200자 넘으면 SHA-256으로 줄인다.
 */
export function mailTestBizKey(userId: string, idempotencyKey: string): string {
  const k = `mail:test:${MAIL_TEST_OPERATION}:${mailTestRef(userId, idempotencyKey)}`;
  return k.length <= MAIL_LIMITS.bizKey ? k : `mail:test:#${sha256Hex(JSON.stringify([MAIL_TEST_OPERATION, userId, idempotencyKey]))}`;
}

/**
 * 메일 종류(notify.mails.topic) — 결재선(결재 요청 · 승인 · 반려 · 회수, outbox appr.notify에서) · 확인 요청(관리 변경 확인 — outbox org.admin_request에서, N-07) · 테스트 발송.
 * 참조 · 후보 · 재검토는 메일을 보내지 않는다(목업 91줄).
 */
export const MAIL_TOPICS = ['appr.line', 'admin.confirm'] as const;
export type MailTopic = (typeof MAIL_TOPICS)[number];
/** 기록 종류 = 메일 종류 + 테스트 발송 */
export const MAIL_KINDS = [...MAIL_TOPICS, 'test'] as const;
export type MailKind = (typeof MAIL_KINDS)[number];
export const MAIL_STATUSES = ['queued', 'sent', 'failed'] as const;
export type MailStatus = (typeof MAIL_STATUSES)[number];
/** 재시도 — 5번까지 60초부터 늘려 가며, 다 쓰면 failed(실패 목록) */
export const MAIL_RETRY = Object.freeze({ limit: 5, delaySec: 60, backoff: true });
/**
 * 받는 사람마다 한 통 — 업무 키(outbox 업무 키 · 요청 번호) + 받는 사람. 200자 상한 — 넘으면 **전체 참조 + 받는 사람의 SHA-256**(mail:종류:#해시 64자)으로 줄인다
 * (TP4301-08 — 앞부분 + 길이로 줄이면 앞부분 · 길이가 같은 다른 요청이 같은 키가 돼 한 통이 빠진다).
 */
export function mailBizKey(kind: MailKind, ref: string, to: string): string {
  const k = `mail:${kind}:${ref}:${to}`;
  if (k.length <= MAIL_LIMITS.bizKey) return k;
  return `mail:${kind}:#${sha256Hex(JSON.stringify([ref, to]))}`;
}
/** outbox org.admin_request 본문(관리 변경 확인 요청을 만든 트랜잭션이 쓴다 — 받는 사람 = rules adminConfirmersOf) */
export interface AdminRequestNotifyPayload { requestId: string; no: string; kind: string; requester: string; title: string }
