import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import type { Actor } from '@neodb/domain';
import { SessionService, liveAt, todayStr, userDenied } from '../auth/session.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { parseRev } from '../org/org-input.js';
import type { OrgOrigin } from '../org/org-store.js';
import { LOGIN_ACTS, PROFILE_TEXT, RECENT_LOGINS, deviceOf, normMail, parseProfileBody, publicSessionId } from './me-profile.js';

const U = schema.users, S = schema.sessions, AE = schema.auditEvents;
type Q = Db | DbTx;
/** 감사 전후 값 — 연락처 · 표시 이름 글자만(비밀 값 없음) */
type AuditVals = Record<string, string>;

export interface MyProfileDto { dispName: string; phone: string; mail: string; rev: number }
export interface MySessionDto { id: string; device: string; ip: string | null; lastSeen: string; current: boolean }
export interface MyLoginDto { at: string; ip: string | null; result: 'ok' | 'failed' }

const SESSION_ID_RE = /^[0-9a-f]{1,64}$/;
const MAIL_MAX = 254;
const isUniqueViolation = (e: unknown): boolean => {
  for (let x = e as { code?: unknown; cause?: unknown } | undefined, i = 0; x && i < 4; x = x.cause as typeof x, i++) if (x.code === '23505') return true;
  return false;
};

/**
 * 마이페이지 › 프로필 · 보안(T-P4-203b · F-1441) — 내 연락처 · 표시 이름 · 이메일 중복 검사 · 접속 중인 세션 · 세션 로그아웃 · 최근 로그인.
 * 계약 조각 iam-me.openapi.json. 모두 세션 사용자 자신이 대상(@session — 경로 · 쿼리 · 본문에 남을 고르는 칸이 없다): 서비스가 세션 사용자 id로만 읽고 쓴다.
 * 쓰기는 한 트랜잭션 — 사용자 행 잠금 → 세션 rev 다시 확인 → 검사 → 쓰기 → 감사(같은 트랜잭션, 실패하면 저장도 되돌린다).
 */
@Injectable()
export class MeProfileService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sess: SessionService,
  ) {}

  /**
   * 쓰기 직전 — 사용자 행을 잠그고 세션 rev가 지금 rev인지(회수된 세션이면 401 stale).
   * 요청 세션 행도 같은 트랜잭션에서 다시 읽는다(FOR SHARE — F-1486): 가드를 통과한 뒤 잠금을 기다리는 사이 다른 기기의 ‘세션 로그아웃’이
   * 이 세션 행을 지웠으면 401 stale(회수 뒤에 저장이 커밋되지 않는다). 읽은 뒤에는 공유 잠금이 커밋까지 삭제를 기다리게 한다.
   * 계정 상태는 세션 공통 기준(userDenied — 중지 = 회수 · 사용 기한 지남 = 만료)으로만 본다: 로컬 비밀번호 잠김(locked)은 로그인만 막고
   * 이미 열린 세션(SSO 등)은 그대로 쓸 수 있다(docs/ux/14-user-account-auth.md 83줄, TP4203b-02).
   */
  private async lockMe(tx: DbTx, actor: Actor, origin: OrgOrigin, sessionId: string | null) {
    const stale = () => fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    const [u] = await tx.select().from(U).where(eq(U.id, actor.id)).for('update');
    if (!u || origin.rev === null || u.sessRev !== origin.rev || !sessionId) throw stale();
    const [s] = await tx.select({ rev: S.rev, expiresAt: S.expiresAt, lastSeen: S.lastSeen }).from(S).where(and(eq(S.id, sessionId), eq(S.userId, u.id))).for('share');
    if (!s || s.rev !== u.sessRev) throw stale();
    // 잠금을 기다리는 사이 절대 · 유휴 만료가 지났으면 — 가드와 같은 판정(liveAt) · 같은 코드(401 SESSION_EXPIRED), TP4MPG6-01
    if (!liveAt({ expiresAt: s.expiresAt.getTime(), lastSeen: s.lastSeen.getTime() }, Date.now())) throw fail('SESSION_EXPIRED');
    const denied = userDenied(u, todayStr());
    if (denied) throw fail(denied);
    return u;
  }

  private dto(u: { dispName: string | null; name: string; phone: string; mail: string; profileRev: number }): MyProfileDto {
    return { dispName: u.dispName ?? u.name, phone: u.phone, mail: u.mail, rev: u.profileRev };
  }

  async profile(actor: Actor): Promise<MyProfileDto> {
    const [u] = await this.db.select({ dispName: U.dispName, name: U.name, phone: U.phone, mail: U.mail, profileRev: U.profileRev }).from(U).where(eq(U.id, actor.id));
    if (!u) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    return this.dto(u);
  }

  private async mailTaken(q: Q, me: string, mail: string): Promise<boolean> {
    const [r] = await q.select({ id: U.id }).from(U).where(and(eq(sql`lower(${U.mail})`, mail), ne(U.id, me))).limit(1);
    return !!r;
  }

  /** 이메일 중복 검사 — 나는 빼고, 대소문자 무시(형식은 저장이 본다) */
  async checkMail(actor: Actor, raw: unknown): Promise<{ mail: string; taken: boolean }> {
    if (raw !== undefined && typeof raw !== 'string') throw fail('VALIDATION_MALFORMED');
    const mail = normMail(raw ?? '');
    if (!mail) throw fail('VALIDATION_REQUIRED_INPUT', { label: '이메일' }, { field: 'mail' });
    if (mail.length > MAIL_MAX) throw fail('VALIDATION_MALFORMED');
    return { mail, taken: await this.mailTaken(this.db, actor.id, mail) };
  }

  /** 저장 — 목업 saveProfile: 화면이 저장한 값 그대로 보이게 앞뒤 공백 지움 · 메일 소문자. 감사는 바뀐 것만(연락처 · 표시 이름 따로) */
  async setProfile(actor: Actor, body: unknown, ifMatch: string | undefined, origin: OrgOrigin, sessionId: string | null): Promise<MyProfileDto> {
    const p = parseProfileBody(body);
    if (!p.ok && p.kind === 'malformed') throw fail('VALIDATION_MALFORMED');
    if (!p.ok && p.kind === 'invalid') throw new AppError(400, p.code, p.message, p.field);
    const v = (p as Extract<typeof p, { ok: true }>).value;
    const rev = parseRev(ifMatch);
    try {
      return await this.db.transaction(async (tx) => {
        const u = await this.lockMe(tx, actor, origin, sessionId);
        if (u.profileRev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: u.profileRev } });
        if (await this.mailTaken(tx, u.id, v.mail)) throw new AppError(409, 'CONFLICT_DUPLICATE', PROFILE_TEXT.mailTaken, 'mail');
        const contact = u.phone !== v.phone || u.mail !== v.mail;
        const disp = (u.dispName ?? u.name) !== v.dispName;
        if (!contact && !disp) return this.dto(u);
        const [n] = await tx.update(U).set({ dispName: v.dispName, phone: v.phone, mail: v.mail, profileRev: u.profileRev + 1 }).where(eq(U.id, u.id))
          .returning({ dispName: U.dispName, name: U.name, phone: U.phone, mail: U.mail, profileRev: U.profileRev });
        const target = `${u.name} (${u.id})`;
        if (contact) await this.audit(tx, actor, origin, '내 연락처 수정', target, '', { phone: u.phone, mail: u.mail }, { phone: v.phone, mail: v.mail });
        if (disp) await this.audit(tx, actor, origin, '표시 이름 수정', target, '', { dispName: u.dispName ?? u.name }, { dispName: v.dispName });
        return this.dto(n!);
      });
    } catch (e) {
      // 같은 메일을 동시에 저장 — 소문자 유일 색인(users_mail_uq)이 막은 경우도 같은 409
      if (isUniqueViolation(e)) throw new AppError(409, 'CONFLICT_DUPLICATE', PROFILE_TEXT.mailTaken, 'mail');
      throw e;
    }
  }

  // ---- 접속 중인 세션

  /** 내 열린 세션 — 만료 · 유휴 지남 · 회수된 rev 제외. 이 기기 먼저, 그다음 마지막 활동 최신 순 */
  async sessions(actor: Actor, currentRowId: string | null, q: Q = this.db): Promise<{ items: MySessionDto[] }> {
    const rows = await q.select({ id: S.id, ua: S.ua, ip: S.ip, lastSeen: S.lastSeen, expiresAt: S.expiresAt, rev: S.rev, userRev: U.sessRev })
      .from(S).innerJoin(U, eq(U.id, S.userId)).where(eq(S.userId, actor.id));
    const now = Date.now();
    const live = rows.filter((r) => r.rev === r.userRev && liveAt({ expiresAt: r.expiresAt.getTime(), lastSeen: r.lastSeen.getTime() }, now));
    live.sort((a, b) => Number(b.id === currentRowId) - Number(a.id === currentRowId) || b.lastSeen.getTime() - a.lastSeen.getTime());
    return { items: live.map((r) => ({ id: publicSessionId(r.id), device: deviceOf(r.ua), ip: r.ip ?? null, lastSeen: r.lastSeen.toISOString(), current: r.id === currentRowId })) };
  }

  /** 세션 로그아웃 — 내 세션 행 하나를 지운다(그 기기의 다음 요청 401). 내 세션이 아니면 404(남의 세션 있음을 드러내지 않는다) */
  async endSession(actor: Actor, raw: unknown, currentRowId: string | null, origin: OrgOrigin): Promise<{ items: MySessionDto[] }> {
    if (raw === undefined || raw === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: 'sessionId' }, { field: 'sessionId' });
    if (typeof raw !== 'string' || !SESSION_ID_RE.test(raw)) throw fail('VALIDATION_MALFORMED');
    await this.db.transaction(async (tx) => {
      const u = await this.lockMe(tx, actor, origin, currentRowId);
      const mine = await tx.select({ id: S.id, ua: S.ua, ip: S.ip }).from(S).where(eq(S.userId, u.id));
      const hit = mine.find((r) => publicSessionId(r.id) === raw);
      if (!hit) throw fail('NOT_FOUND');
      await this.sess.destroyId(hit.id, tx);
      await this.audit(tx, actor, origin, '세션 로그아웃', `${u.name} (${u.id})`, `${deviceOf(hit.ua)} · ${hit.ip ?? '—'}`, null, null);
    });
    return this.sessions(actor, currentRowId);
  }

  // ---- 최근 로그인

  /** 감사 로그의 로그인 행(LOGIN_ACTS)에서 내 것 최근 RECENT_LOGINS건 — 새 표 없음 */
  async logins(actor: Actor): Promise<{ items: MyLoginDto[] }> {
    const rows = await this.db.select({ at: AE.at, ip: AE.ip, act: AE.act }).from(AE)
      .where(and(eq(AE.actorId, actor.id), inArray(AE.act, Object.keys(LOGIN_ACTS)))).orderBy(desc(AE.at), desc(AE.id)).limit(RECENT_LOGINS);
    return { items: rows.map((r) => ({ at: r.at.toISOString(), ip: r.ip ?? null, result: LOGIN_ACTS[r.act] ?? 'failed' })) };
  }

  /** 감사(같은 트랜잭션) — 계정 설정 기록(kind admin · 기관 전체). 실패하면 저장도 되돌린다 */
  private async audit(tx: DbTx, actor: Actor, origin: OrgOrigin, act: string, target: string, why: string, before: AuditVals | null, after: AuditVals | null): Promise<void> {
    try {
      await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip: origin.ip, kind: 'admin', act, target, why, sysCode: null, before, after });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '저장하' });
    }
  }
}
