import { Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  DELEG_AUDIT_ACTS,
  DELEG_DENY_TEXT,
  PERM_TABLE_NOTE,
  daysLeftOf,
  delegNotice,
  delegState,
  parseDelegationBody,
  type Actor,
  type MyAccount,
  type Role,
} from '@neodb/domain';
import { canDelegate, delegCandidates, delegationDeny, myPermTable, profileWithdrawCheck, viewScopeOf, type RulesCtx } from '@neodb/rules';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { lockUsers } from '../org/admin-requests.service.js';
import { parseRev } from '../org/org-input.js';
import { AR, isDue, orgNotify, type OrgOrigin } from '../org/org-store.js';

const U = schema.users, PJ = schema.projects, DL = schema.delegations;
type Q = Db | DbTx;
type DelegRow = typeof DL.$inferSelect;

/** 오늘(KST 날짜) = DB 시계 — 대리 판정(approvals.service proxyDenyError의 now() · date_from at time zone 'Asia/Seoul')과 같은 시계로 위임 기간을 본다(F-1466) */
async function dbToday(q: Q): Promise<string> {
  const r = await q.execute<{ d: string }>(sql`select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD') as d`);
  return r.rows[0]!.d;
}

/**
 * 위임 상태 — 기간 안(시작 ≤ 오늘 ≤ 끝)일 때만 active ‘위임 중’(목업 app.js 155줄 delegActive · mypage 302줄). 그 밖은 scheduled ‘예약’ —
 * 목업 303줄 배지가 active가 아니면 모두 ‘예약’이고 계약 상태 값은 두 개뿐이다(끝이 지난 위임은 worker iam.delegations_end가 period로 닫는다).
 */
const delegStateAt = (d: { from: string; until: string }, today: string): 'active' | 'scheduled' => (d.until < today ? 'scheduled' : delegState(d, today));

export interface MyDelegationDto { id: string; to: string; toName: string; from: string; until: string; state: 'active' | 'scheduled'; createdAt: string; rev: number }
export interface MyDelegationStateDto { canDelegate: boolean; current: MyDelegationDto | null; candidates: Array<{ id: string; name: string; roles: Role[] }> }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 저장 거절 문구 — ‘저장하지 않았습니다. {이유}’(디자인 가이드 §11.2 · 계약 예시) */
const denyText = (r: keyof typeof DELEG_DENY_TEXT) => `저장하지 않았습니다. ${DELEG_DENY_TEXT[r]}`;

/**
 * 마이페이지(T-P4-202) — 내 계정 · 권한표 읽기 · 결재 위임(등록 · 조회 · 끝내기). 계약 조각 iam-me.openapi.json.
 * 모두 세션 사용자 자신이 대상(@session — 경로 · 쿼리 · 본문에 남을 고르는 칸이 없다). 위임 판정은 @neodb/rules 순수 함수 그대로
 * (canDelegate · delegCandidates · delegationDeny — 대리인 자격 delegAgentFits 포함). 쓰기는 한 트랜잭션: 사용자 잠금(lockUsers — 설정 › 사용자와 같은 키) →
 * 실행자를 DB에서 다시(세션 rev) → 판정 → 쓰기 → 감사(같은 트랜잭션) → 알림.
 */
@Injectable()
export class MeService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** 실행자를 DB에서 다시 — origin이 있으면(쓰기) 세션 rev까지 본다 */
  private async fresh(q: Q, actor: Actor, origin: OrgOrigin | null): Promise<{ ctx: RulesCtx; me: Actor }> {
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me || (origin && (origin.rev === null || me.sessRev !== origin.rev))) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    return { ctx, me };
  }

  // ---- 내 계정 · 권한표

  /** 내 계정 — domain MyAccount + 회사명(계약 MyAccount.company — T-P4-203b · F-1441) */
  async account(actor: Actor): Promise<MyAccount & { company: string }> {
    const { ctx, me } = await this.fresh(this.db, actor, null);
    const [u] = await this.db.select({ company: U.company, org: U.org, kind: U.kind, until: U.until, viewScope: U.viewScope, viewWhy: U.viewWhy, pwTemp: U.pwTemp, projectId: U.projectId, projectName: PJ.name })
      .from(U).leftJoin(PJ, eq(PJ.id, U.projectId)).where(eq(U.id, me.id));
    const until = u!.until ?? null;
    // 예외 범위 = 저장된 view_scope가 소속 기본과 다름(rules viewScopeOf — 저장 값 없으면 소속 기본)
    const base = viewScopeOf({ ...me, viewScope: undefined });
    const exception = !!u!.viewScope && u!.viewScope !== base;
    const now = Date.now();
    const pend = (await this.db.select({ no: AR.no, title: AR.title, status: AR.status, until: AR.until, createdAt: AR.createdAt }).from(AR)
      .where(and(eq(AR.target, me.id), eq(AR.status, 'wait'), inArray(AR.kind, ['role_grant', 'role_widen']))).orderBy(AR.createdAt, AR.id))
      .filter((r) => !isDue(r, now));
    return {
      id: me.id, name: me.name, company: u!.company, org: u!.org, kind: u!.kind,
      project: u!.projectId ? { id: u!.projectId, name: u!.projectName ?? u!.projectId } : null,
      until, daysLeft: daysLeftOf(until, ctx.today),
      viewScope: viewScopeOf(me), viewScopeException: exception, viewWhy: exception ? (u!.viewWhy ?? null) : null,
      roles: [...me.roles], systems: [...me.systems], areas: [...(me.areas ?? [])], pwTemp: u!.pwTemp,
      pendingRoles: pend.map((r) => ({ no: r.no, title: r.title })),
      canDelegate: canDelegate(ctx, me),
    };
  }

  async permissions(actor: Actor) {
    const { ctx, me } = await this.fresh(this.db, actor, null);
    const t = myPermTable(ctx, me);
    return { cols: t.cols.map(([role, label]) => ({ role, label })), rows: t.rows.map((r) => ({ id: r.id, g: r.g, n: r.n, cells: r.cells, mine: r.mine })), note: PERM_TABLE_NOTE };
  }

  // ---- 결재 위임

  private async openOf(q: Q, userId: string, lock = false): Promise<DelegRow | null> {
    const s = q.select().from(DL).where(and(eq(DL.userId, userId), isNull(DL.endedAt)));
    const [r] = lock ? await s.for('update') : await s;
    return r ?? null;
  }

  private async stateOf(q: Q, ctx: RulesCtx, me: Actor, open: DelegRow | null): Promise<MyDelegationStateDto> {
    const today = open ? await dbToday(q) : '';
    const name = (id: string) => ctx.users.find((u) => u.id === id)?.name ?? id;
    return {
      canDelegate: canDelegate(ctx, me),
      current: open ? {
        id: open.id, to: open.toId, toName: name(open.toId), from: open.dateFrom, until: open.dateUntil,
        state: delegStateAt({ from: open.dateFrom, until: open.dateUntil }, today), createdAt: open.createdAt.toISOString(), rev: open.rev,
      } : null,
      candidates: delegCandidates(ctx, me).map((u) => ({ id: u.id, name: u.name, roles: [...u.roles] })),
    };
  }

  async delegation(actor: Actor): Promise<MyDelegationStateDto> {
    const { ctx, me } = await this.fresh(this.db, actor, null);
    return this.stateOf(this.db, ctx, me, await this.openOf(this.db, me.id));
  }

  /** 위임 저장(바로 적용) — 열린 위임은 replaced로 닫고 새 행. 판정 = rules delegationDeny(같은 트랜잭션에서 다시 읽은 사용자) */
  async setDelegation(actor: Actor, body: unknown, origin: OrgOrigin): Promise<MyDelegationStateDto> {
    const p = parseDelegationBody(body);
    if (!p.ok) throw new AppError(400, p.code, p.message, p.field);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin);
      const deny = delegationDeny(ctx, me, p.value);
      if (deny === 'not_approver') throw new AppError(403, 'FORBIDDEN', denyText(deny), undefined, { reason: deny });
      if (deny === 'bad_period') throw new AppError(400, 'VALIDATION_FORMAT', denyText(deny), 'until');
      if (deny) throw new AppError(409, 'CONFLICT_STATE', denyText(deny), undefined, { reason: deny });
      const agent = ctx.users.find((u) => u.id === p.value.to)!;
      const prev = await this.openOf(tx, me.id, true);
      // 끝낸 시각 = DB 시계(clock_timestamp) — 결재 이력 시각(approvals.sql histAt)과 같은 시계로 비교한다(대리 맥락 판정 · TP4202-R02)
      if (prev) await tx.update(DL).set({ endedAt: sql`clock_timestamp()`, endedBy: me.id, endKind: 'replaced', rev: prev.rev + 1 }).where(eq(DL.id, prev.id));
      const [row] = await tx.insert(DL).values({ userId: me.id, toId: agent.id, dateFrom: p.value.from, dateUntil: p.value.until, createdBy: me.id }).returning();
      await this.audit(tx, me, origin, DELEG_AUDIT_ACTS.set, `${me.name} → ${agent.name}`, `${p.value.from} ~ ${p.value.until}`);
      const n = delegNotice(me.name, p.value.from, p.value.until);
      await orgNotify(tx, ctx, `deleg:${row!.id}`, [agent.id], 'sys', n.t, n.m, '/approvals?box=queue');
      return this.stateOf(tx, ctx, me, row!);
    });
  }

  /** 위임 종료 — 화면이 본 위임(delegationId + If-Match rev)만. end_kind self */
  async endDelegation(actor: Actor, rawId: unknown, ifMatch: string | undefined, origin: OrgOrigin): Promise<MyDelegationStateDto> {
    if (rawId === undefined || rawId === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: 'delegationId' }, { field: 'delegationId' });
    if (typeof rawId !== 'string' || !UUID_RE.test(rawId)) throw fail('VALIDATION_MALFORMED');
    const rev = parseRev(ifMatch);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin);
      const cur = await this.openOf(tx, me.id, true);
      const check = profileWithdrawCheck(cur ? { id: cur.id, rev: cur.rev } : null, { id: rawId.toLowerCase(), rev });
      if (check === 'not_found') throw fail('NOT_FOUND');
      if (check === 'request_changed') throw new AppError(409, 'CONFLICT_STATE', '처리하지 않았습니다. 위임이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다', undefined, { reason: 'request_changed' });
      if (check === 'stale_revision') throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur!.rev } });
      await tx.update(DL).set({ endedAt: sql`clock_timestamp()`, endedBy: me.id, endKind: 'self', rev: cur!.rev + 1 }).where(eq(DL.id, cur!.id));
      const agentName = ctx.users.find((u) => u.id === cur!.toId)?.name ?? cur!.toId;
      await this.audit(tx, me, origin, DELEG_AUDIT_ACTS.end, `${me.name} → ${agentName}`, `${cur!.dateFrom} ~ ${cur!.dateUntil}`);
      return this.stateOf(tx, ctx, me, null);
    });
  }

  /** 감사(같은 트랜잭션) — 업무 기록(kind work · 기관 전체 sys_code null). 실패하면 저장도 되돌린다 */
  private async audit(tx: DbTx, me: Actor, origin: OrgOrigin, act: string, target: string, why: string): Promise<void> {
    try {
      await insertAudit(tx, { actor: { id: me.id, name: me.name }, ip: origin.ip, kind: 'work', act, target, why, sysCode: null, before: null, after: null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '저장하' });
    }
  }
}
