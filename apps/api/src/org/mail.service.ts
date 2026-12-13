import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { schema } from '@neodb/db';
import { MAIL_LIMITS, mailTestBizKey, parseOrgMail, secretsDirFromEnv, type Actor, type OrgMail, type OrgMailBody } from '@neodb/domain';
import { canUser } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { fail } from '../common/errors.js';
import { parseRev } from './org-input.js';
import { orgAudit, orgBad, orgConflict, type OrgOrigin } from './org-store.js';

/** worker notify/mail.ts MAIL_WAKE_CHANNEL과 같은 문자열 — 줄을 넣은 트랜잭션이 커밋되면 worker가 notify.mail_send를 바로 넣는다 */
export const MAIL_WAKE_CHANNEL = 'neodb_mail_wake';
/** 테스트 발송 메일 제목 */
export const MAIL_TEST_SUBJECT = '[NeoDB] 테스트 메일 — 메일 설정 확인';

const MAIL = schema.orgMail, M = schema.mails, U = schema.users;
type Q = Db | Parameters<Parameters<Db['transaction']>[0]>[0];
const OFF: OrgMail = { host: null, port: null, security: null, from: null, user: null, passwordRef: null, rev: 0, updatedAt: null, updatedBy: null };
const bodyOf = (m: OrgMail): OrgMailBody => ({ host: m.host, port: m.port, security: m.security, from: m.from, user: m.user, passwordRef: m.passwordRef });
const same = (a: OrgMailBody, b: OrgMailBody) => (Object.keys(a) as Array<keyof OrgMailBody>).every((k) => a[k] === b[k]);
const shown = (m: OrgMailBody) => (m.host ? `${m.host}:${m.port} · ${m.security} · ${m.from}` : '끔');

/**
 * 메일 설정(T-P4-303 · D-143 ③ — 계약 auth-sso.openapi.json orgGetMail · orgUpdateMail · orgTestMail, 목업 settings.html 89 ~ 92줄).
 * 권한 settings: 가드(@Can) + 서비스 재검사(실행자를 DB에서 다시 — 쓰기는 세션 rev까지). 비밀번호는 참조 문자열만(값은 어디에도 싣지 않는다).
 * 실제 발송은 worker(notify.mail_send) — 이 서비스는 설정 저장과 테스트 발송 줄 넣기만 한다.
 */
@Injectable()
export class MailService {
  constructor(@InjectDb() private readonly db: Db) {}

  private async fresh(q: Q, actor: Actor, origin: OrgOrigin | null, action: string) {
    if (origin) await q.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me || (origin && (origin.rev === null || me.sessRev !== origin.rev))) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (!canUser(ctx, me, 'settings')) {
      if (origin) throw fail('FORBIDDEN_STALE_PERMISSION');
      throw fail('FORBIDDEN', { roles: '관리자', action });
    }
    return me as Actor & { sessRev: number };
  }

  private async read(q: Q): Promise<OrgMail> {
    const [r] = await q.select().from(MAIL).where(eq(MAIL.id, 1));
    if (!r) return { ...OFF };
    return {
      host: r.host, port: r.port, security: r.security, from: r.fromAddr, user: r.username, passwordRef: r.passwordRef,
      rev: r.rev, updatedAt: r.updatedAt.toISOString(), updatedBy: r.updatedBy,
    };
  }

  async get(actor: Actor): Promise<OrgMail> {
    await this.fresh(this.db, actor, null, '메일 설정을 보');
    return this.read(this.db);
  }

  async update(actor: Actor, ifMatch: string | undefined, body: unknown, origin: OrgOrigin): Promise<OrgMail> {
    const rev = parseRev(ifMatch, 0);
    const p = parseOrgMail(body, { secretsDir: secretsDirFromEnv(process.env.NEODB_SECRETS_DIR) });
    if (!p.ok) throw orgBad(p);
    const v = p.value;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('org.mail'))`);
      const me = await this.fresh(tx, actor, origin, '메일 설정을 저장');
      const cur = await this.read(tx);
      if (cur.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.rev } });
      const before = bodyOf(cur);
      if (same(before, v)) return cur;
      const row = { host: v.host, port: v.port, security: v.security, fromAddr: v.from, username: v.user, passwordRef: v.passwordRef };
      if (cur.rev === 0) await tx.insert(MAIL).values({ id: 1, ...row, rev: 1, updatedBy: me.id });
      else await tx.update(MAIL).set({ ...row, rev: cur.rev + 1, updatedAt: new Date(), updatedBy: me.id }).where(eq(MAIL.id, 1));
      // 감사 — 참조 문자열은 남겨도 된다(값은 저장하지도 받지도 않는다)
      await orgAudit(tx, me, origin, { act: '설정 변경 — 메일', target: '메일 알림', why: `${shown(before)} → ${shown(v)}`, before: { ...before }, after: { ...v } }, '메일 설정을 저장하');
      return this.read(tx);
    });
  }

  /**
   * 테스트 발송 — 받는 사람 = 요청한 사람의 메일. notify.mails에 test 한 줄(업무 키 domain mailTestBizKey(사람, Idempotency-Key) — 주소는 키에 없다).
   * 같은 키로 다시 오면 새 줄 없이 처음 줄(mailId · to)을 돌려준다(공용 멱등 인터셉터가 응답을 재생하고, 그 기록이 없어도 업무 키 유일 색인이 같은 결과를 만든다).
   */
  async test(actor: Actor, key: string | undefined, origin: OrgOrigin): Promise<{ mailId: string; to: string }> {
    if (!key) throw fail('VALIDATION_REQUIRED_INPUT', { label: 'Idempotency-Key' }, { field: 'Idempotency-Key' });
    const bizKey = mailTestBizKey(actor.id, key);
    return this.db.transaction(async (tx) => {
      const me = await this.fresh(tx, actor, origin, '테스트 메일을 보내');
      const prev = await tx.select({ id: M.id, to: M.toAddr }).from(M).where(eq(M.bizKey, bizKey));
      if (prev[0]) return { mailId: String(prev[0].id), to: prev[0].to };
      const cfg = await this.read(tx);
      if (!cfg.host) throw orgConflict('mail_off', '테스트 메일을 발송');
      const [u] = await tx.select({ mail: U.mail }).from(U).where(eq(U.id, me.id));
      const to = (u?.mail ?? '').trim().toLowerCase();
      if (to.length < 3 || to.length > 254) throw fail('VALIDATION_FORMAT', { label: '메일' }, { field: 'mail' });
      const [row] = await tx.insert(M).values({ bizKey, topic: 'test', toUser: me.id, toAddr: to, subject: MAIL_TEST_SUBJECT.slice(0, MAIL_LIMITS.subject) })
        .onConflictDoNothing({ target: M.bizKey }).returning({ id: M.id, to: M.toAddr });
      if (!row) {
        const [again] = await tx.select({ id: M.id, to: M.toAddr }).from(M).where(eq(M.bizKey, bizKey));
        return { mailId: String(again!.id), to: again!.to };
      }
      await tx.execute(sql`select pg_notify(${MAIL_WAKE_CHANNEL}, '')`);
      return { mailId: String(row.id), to: row.to };
    });
  }
}
