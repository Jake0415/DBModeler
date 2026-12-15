import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { replaceUserAreas, schema, type DbTx } from '@neodb/db';
import { ADMIN_REQUEST_DENY_TEXT, ADMIN_REQUEST_KINDS, APPR_REVIEW_STEPS, ROLE_CHANGE_REJECT_AUDIT_ACT, ROLE_NAME, roleChangeRejectedTitle, parseProfileRequest, parseRoleChangeRequest, roleChangeLabel, roleChangeTitle, type RoleChangeValues, type Actor, type ApprovalDoc, type AuditValues, type OrgPolicy, type Role } from '@neodb/domain';
import {
  adminConfirmDeny,
  adminConfirmersOf,
  adminRequestNext,
  adminRequestStale,
  applyPolicyLoosen,
  canUser,
  countsAsActiveOwner,
  inScope,
  viewScopeOf,
  permOf,
  profileWithdrawCheck,
  roleChangeConfirmCheck,
  roleChangeDeny,
  roleChangeOptions,
  roleChangeImpact,
  type RoleChangeValuesR,
  type AdminRequestActionR,
  type GrantFull,
  type PermId,
  type PolicyLoosenR,
  type RulesCtx,
} from '@neodb/rules';
import { loadHist, loadRulesCtx, toApprovalDoc, DOC_COLS, type DocRow, type PolicyRow } from '../approvals/approvals.sql.js';
import { policyAudits } from '../approvals/approvals.service.js';
import { SessionService, todayStr } from '../auth/session.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { IAM_USERS_LOCK_KEY } from '../iam/users.service.js';
import { gateAfterChange } from '../iam/user-rules.js';
import { isUuid, pageCursor, parseEnumQuery, parsePage, parseRejectBody, parseRev, parseRoleChangeRejectBody, parseRoleImpact, parseTargetQuery } from './org-input.js';
import {
  AR,
  adminRequestHref,
  canReachAdminRequest,
  canSeeAdminRequest,
  createAdminRequest,
  expireAdminRequestRow,
  isDue,
  namesOf,
  orgAudit,
  orgBad,
  orgConflict,
  orgNotify,
  profileText,
  ROLE_CHANGE_REJECT_NO_WHY,
  shownStatus,
  toAdminRequestDto,
  type AdminRequestDto,
  type AdminRequestRow,
  type OrgOrigin,
} from './org-store.js';

const U = schema.users, UR = schema.userRoles, US = schema.userSystems, UA = schema.userAreas, SYS = schema.systems, D = schema.documents;

type Q = Db | DbTx;
type Fresh = { ctx: RulesCtx; me: Actor | undefined; policy: PolicyRow; users: Map<string, Actor & { sessRev: number }> };

/** 잠금 — 저장 경로와 같은 키(정책 = approvals 'appr:policy' · catalog 시스템 표, 역할 · 이름 = iam 사용자 잠금). 전역 잠금을 먼저, 요청 행은 그 뒤 */
export async function lockPolicy(tx: DbTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'appr:policy'}, 0))`);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.systems'))`);
}
export async function lockUsers(tx: DbTx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(${IAM_USERS_LOCK_KEY}::bigint)`);
}

/** 대상의 지금 역할 · 담당 · 할당 영역 · 상태 · 기한(시작 값 바뀜 판정 — rules adminRequestStale) */
export async function loadGrant(q: Q, id: string): Promise<(GrantFull & { status: 'active' | 'stopped' | 'locked'; until: string | null; name: string; org: string }) | null> {
  const [u] = await q.select({ name: U.name, org: U.org, status: U.status, until: U.until }).from(U).where(eq(U.id, id));
  if (!u) return null;
  const [roles, systems, areas] = await Promise.all([
    q.select({ r: UR.role }).from(UR).where(eq(UR.userId, id)),
    q.select({ s: US.systemCode }).from(US).where(eq(US.userId, id)),
    q.select({ a: UA.areaId }).from(UA).where(eq(UA.userId, id)),
  ]);
  return { name: u.name, org: u.org, status: u.status, until: u.until ?? null, roles: roles.map((x) => x.r as Role), systems: systems.map((x) => x.s), areas: areas.map((x) => String(x.a)) };
}

/**
 * 결재 정책 요청의 시스템이 요청 뒤 바뀌었나(TP4105b-02 · 목업 settings.html 312줄 ‘같은 코드로 새 시스템을 등록하면 옛 시스템과는 다른 시스템’).
 * 영구 삭제는 그 트랜잭션에서 대기 요청을 stale로 끝낸다(org-store staleSystemPolicyRequests — TP4105b-R01). 여기서는 대상 시스템 행이 그대로 있는지만 본다
 * (없으면 stale — 생성 시각은 비교하지 않는다: 같은 코드로 다시 등록된 새 시스템에는 옛 요청이 이미 끝나 있다).
 */
export async function systemGone(q: Q, r: Pick<AdminRequestRow, 'after'>): Promise<boolean> {
  const codes = Object.keys((r.after as PolicyLoosenR).finalModel ?? {});
  if (!codes.length) return false;
  const have = new Set((await q.select({ code: SYS.code }).from(SYS).where(inArray(SYS.code, codes))).map((x) => x.code));
  return codes.some((c) => !have.has(c));
}

export { ROLE_CHANGE_REJECT_NO_WHY } from './org-store.js';
const ACTION: Record<AdminRequestActionR, string> = { confirm: '확인', reject: '거절', withdraw: '취소', expire: '자동 취소' };

/**
 * 관리 변경 확인 요청(T-P4-102) — 목록 · 상세 · 확인 · 거절 · 취소 · 내 요청 · 이름 · 부서 수정 · 역할 변경 영향.
 * 권한은 두 번: 가드(x-perm) + 서비스 재검사(잠근 뒤 실행자를 DB에서 다시 — 세션 rev · 권한). 행마다 rules canSeeAdminRequest로 다시 판정하고
 * 볼 수 없는 요청은 404(있는지 알리지 않는다). 확인 · 거절 판정은 rules adminConfirmDeny → adminRequestNext(상태 머신)만.
 * 확인 트랜잭션: 전역 잠금 → 요청 행 잠금 → 실행자 재검사 → 판정 → (시작 값 바뀜이면 stale 저장 + 감사 + 알림을 커밋한 뒤 409) → after 적용 → 역할이면 대상 sess_rev 올림 → 감사 · 알림.
 */
@Injectable()
export class AdminRequestsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sessions: SessionService,
  ) {}

  // ---- 공통

  /** 실행자를 DB에서 다시(세션 rev · 권한 하나 이상). origin null = 읽기(세션 rev는 가드가 이미 봤다) */
  private async fresh(q: Q, actor: Actor, origin: OrgOrigin | null, pids: readonly PermId[] | null, action: string): Promise<Fresh & { me: Actor }> {
    if (origin) await q.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { ctx, policy, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (origin && (!me || origin.rev === null || me.sessRev !== origin.rev)) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (!me) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (pids && !pids.some((p) => canUser(ctx, me, p))) {
      if (origin) throw fail('FORBIDDEN_STALE_PERMISSION');
      const who = [...new Set(pids.flatMap((p) => permOf(p).roles))].filter((r) => r !== '*').map((r) => ROLE_NAME[r as Role]).join(' · ');
      throw fail('FORBIDDEN', { roles: who, action });
    }
    return { ctx, me, policy, users };
  }

  private async dto(q: Q, rows: readonly AdminRequestRow[], ctx: RulesCtx, me: Actor): Promise<AdminRequestDto[]> {
    const names = await namesOf(q, rows.flatMap((r) => [r.requester, r.target, r.decidedBy]));
    return rows.map((r) => toAdminRequestDto(r, names, ctx, me));
  }

  // ---- 목록 · 상세

  async list(actor: Actor, raw: Record<string, unknown>) {
    const { kind: rawKind, target: rawTarget, ...rest } = raw;
    const status = parseEnumQuery(rest.status, 'status', ['wait', 'done', 'all'] as const, 'all');
    // kind · target 정확 일치(BH-settings-121 · iam-users 조각 AdminRequestKind · AdminRequestTarget) — 보이는 행 규칙을 거친 뒤 적용
    const kind = parseEnumQuery(rawKind, 'kind', [...ADMIN_REQUEST_KINDS, ''] as const, '');
    const target = parseTargetQuery(rawTarget);
    const { limit, offset } = parsePage(rest);
    const { ctx, me } = await this.fresh(this.db, actor, null, ['admin.confirm', 'users', 'settings'], '관리 변경 확인 요청을 보');
    const now = Date.now();
    const all = (await this.db.select().from(AR).orderBy(desc(AR.createdAt), desc(AR.id)))
      .filter((r) => canSeeAdminRequest(ctx, me, r, now))
      .filter((r) => (!kind || r.kind === kind) && (target === null || r.target === target));
    const wait = all.filter((r) => shownStatus(r, now) === 'wait');
    const done = all.filter((r) => shownStatus(r, now) !== 'wait');
    const rows = status === 'wait' ? wait : status === 'done' ? done : [...wait, ...done];
    const items = await this.dto(this.db, rows.slice(offset, offset + limit), ctx, me);
    const waitMine = (await this.dto(this.db, wait, ctx, me)).filter((d) => d.canConfirm).length;
    return { items, nextCursor: rows.length > offset + limit ? pageCursor(offset + limit) : null, waitMine };
  }

  /** id(UUID) 또는 요청 번호(AR-… — 알림 링크 ar=, D-142). 열람 범위는 같다(볼 수 없거나 없으면 404) */
  async get(actor: Actor, id: string): Promise<AdminRequestDto> {
    const { ctx, me } = await this.fresh(this.db, actor, null, ['admin.confirm', 'users', 'settings'], '관리 변경 확인 요청을 보');
    const key = String(id ?? '').trim();
    const len = key.length;
    const [r] = isUuid(key)
      ? await this.db.select().from(AR).where(eq(AR.id, key.toLowerCase()))
      : len > 0 && len <= 64
        ? await this.db.select().from(AR).where(eq(AR.no, key))
        : [];
    if (!r || !canSeeAdminRequest(ctx, me, r)) throw fail('NOT_FOUND');
    return (await this.dto(this.db, [r], ctx, me))[0]!;
  }

  // ---- 확인 · 거절 · 취소

  async confirm(actor: Actor, id: string, ifMatch: string | undefined, origin: OrgOrigin) {
    return this.decide(actor, id, ifMatch, 'confirm', null, origin);
  }

  /** 거절 — 본문 검사는 요청 종류별(iam-users 조각 AdminRequestRejectByKind): role_change = why 선택(없으면 빈 글), 그 밖 = why 필수 */
  async reject(actor: Actor, id: string, ifMatch: string | undefined, body: unknown, origin: OrgOrigin) {
    const rev = parseRev(ifMatch);
    // 본문 검사는 decide 안에서 접근 확인(canReachAdminRequest) 뒤에(TP5002-04) — 접근할 수 없는 요청은 본문과 무관하게 같은 404(존재 · 종류를 400/404 차이로 드러내지 않음)
    return this.decide(actor, id, String(rev), 'reject', (kind) => (kind === 'role_change' ? parseRoleChangeRejectBody(body) : parseRejectBody(body)), origin);
  }

  async withdraw(actor: Actor, id: string, ifMatch: string | undefined, origin: OrgOrigin): Promise<AdminRequestDto> {
    return (await this.decide(actor, id, ifMatch, 'withdraw', null, origin)).request;
  }

  /**
   * 한 트랜잭션 판정. 끝난 요청은 409 already_decided(detail.status), 기한 지남은 expired로 저장한 뒤 409, 시작 값 바뀜은 stale 저장 + 감사 + 알림을 커밋한 뒤 409(D-130 ④).
   * 409 · 403 · 404 순서: 볼 수 없으면 404 → 끝남 · 기한 409 → rev 409 → 신청자 · 받는 사람 · 권한 403 → 시작 값 바뀜 409.
   */
  private async decide(
    actor: Actor, rawId: string, ifMatch: string | undefined, a: 'confirm' | 'reject' | 'withdraw', whyOf: string | null | ((kind: AdminRequestRow['kind']) => string), origin: OrgOrigin,
  ): Promise<{ request: AdminRequestDto; applied: boolean }> {
    const rev = parseRev(ifMatch);
    const id = isUuid(rawId) ? rawId.toLowerCase() : null;
    const [r0] = id ? await this.db.select({ kind: AR.kind }).from(AR).where(eq(AR.id, id)) : [];
    const pids: PermId[] = a === 'withdraw' ? ['settings', 'users'] : ['admin.confirm', 'users'];
    const verb = `관리 변경을 ${ACTION[a]}하`;
    if (!r0) {
      // 없는 요청도 권한 재검사 뒤 404(권한이 없으면 403 — 존재와 무관)
      await this.db.transaction((tx) => this.fresh(tx, actor, origin, pids, verb));
      throw fail('NOT_FOUND');
    }
    type Out = { request: AdminRequestDto; applied: boolean; after?: AppError };
    const out: Out = await this.db.transaction(async (tx) => {
      if (r0.kind === 'policy_loosen') await lockPolicy(tx);
      else await lockUsers(tx);
      const [r] = await tx.select().from(AR).where(eq(AR.id, id!)).for('update');
      const { ctx, me, policy } = await this.fresh(tx, actor, origin, pids, verb);
      if (!r || !canReachAdminRequest(ctx, me, r)) throw fail('NOT_FOUND');
      // 거절 본문(종류별 — role_change = why 선택, 그 밖 = why 필수)은 접근 확인 뒤에 검사한다(400)
      const why = typeof whyOf === 'function' ? whyOf(r.kind) : whyOf;
      const deny = a === 'withdraw' ? null : adminConfirmDeny(ctx, me, r);
      const nowIso = new Date().toISOString();
      const today = todayStr();
      // 시작 값(확인 직전 — 잠근 뒤 읽은 값)
      const cur = a !== 'confirm' || r.status !== 'wait' ? null
        : r.kind === 'policy_loosen' ? (ctx.org as OrgPolicy)
          : await loadGrant(tx, r.target!);
      // 역할 · 시스템 변경 요청(role_change — D-144 ④): 요청한 변경이 반영됐으면 ok, 아직이면 not_applied(대기 그대로), 다른 변경이 먼저면 stale
      const isRc = r.kind === 'role_change';
      const stale = a === 'confirm' && r.status === 'wait' && ((r.kind === 'policy_loosen' && await systemGone(tx, r)) || adminRequestStale(r.kind, r.before, r.kind === 'profile' && cur ? { name: (cur as { name: string }).name, org: (cur as { org: string }).org } : cur, today, isRc ? r.after : undefined));
      const notApplied = a === 'confirm' && r.status === 'wait' && isRc && roleChangeConfirmCheck(r.before as unknown as GrantFull, r.after as unknown as RoleChangeValuesR, cur as Parameters<typeof roleChangeConfirmCheck>[2], today) === 'not_applied';
      const next = adminRequestNext({ status: r.status, until: r.until.toISOString() }, a, { now: nowIso, deny, isRequester: r.requester === me.id, stale, notApplied });
      const done = async (status: AdminRequestRow['status'], by: string | null, rejectWhy: string | null) => {
        const [row] = await tx.update(AR).set({ status, decidedAt: new Date(), decidedBy: by, rejectWhy, rev: r.rev + 1 }).where(eq(AR.id, r.id)).returning();
        return row!;
      };
      if (!next.ok && next.error === 'already_decided') {
        if (next.to === 'expired') {
          // TP4303-03 — 늦은 만료도 정기 작업과 같은 감사 · 신청자 알림을 같은 트랜잭션에서 한 번
          const row = (await expireAdminRequestRow(tx, ctx, r, new Date(nowIso))) ?? r;
          return { request: (await this.dto(tx, [row], ctx, me))[0]!, applied: false, after: orgConflict('already_decided', verb, { status: 'expired' }) };
        }
        throw orgConflict('already_decided', verb, { status: r.status });
      }
      if (r.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: r.rev } });
      if (!next.ok && next.error === 'not_requester') {
        throw new AppError(403, 'FORBIDDEN', '신청한 사람만 요청을 취소할 수 있습니다', undefined, { reason: 'not_requester' });
      }
      if (!next.ok && (next.error === 'self_request' || next.error === 'self_target' || next.error === 'no_perm')) {
        throw new AppError(403, 'FORBIDDEN', ADMIN_REQUEST_DENY_TEXT[next.error], undefined, { reason: next.error });
      }
      // 이름 · 부서 수정 감사 대상 = 처리 시점 이름(TP4102f-01 — 잠근 뒤 같은 트랜잭션에서 읽음)
      const curName = async () => (r.kind === 'profile' && r.target ? ((await tx.select({ name: U.name }).from(U).where(eq(U.id, r.target)))[0]?.name ?? null) : null);
      if (!next.ok && next.error === 'stale') {
        const row = await done('stale', me.id, null);
        await orgAudit(tx, me, origin, { ...adminDecisionAudit(r, 'stale', null, await curName()), before: r.before as AuditValues, after: r.after as AuditValues }, verb);
        await orgNotify(tx, ctx, `admin-req:${r.id}:stale`, [r.requester], 'res', `${r.no} 적용 안 함 — 값이 바뀜`, r.title, adminRequestHref(r.no));
        return { request: (await this.dto(tx, [row], ctx, me))[0]!, applied: false, after: orgConflict('stale', verb, { status: 'stale' }) };
      }
      if (!next.ok && next.error === 'not_applied') {
        throw new AppError(409, 'CONFLICT_STATE', '처리하지 않았습니다. 요청한 역할 · 담당 변경이 아직 반영되지 않았습니다. 설정 › 사용자에서 먼저 반영한 뒤 확인하세요', undefined, { reason: 'not_applied', status: 'wait' });
      }
      if (!next.ok) throw orgConflict(next.error, verb);
      if (next.to === 'ok') await this.apply(tx, r, me, policy, origin);
      // 역할 변경 요청은 사유 없이 거절할 수 있다(계약 RoleChangeRejectBody) — 그러나 DB 제약 admin_requests_reject_ck(거절이면 reject_why 1자 이상)가 있어
      // 빈 사유는 저장용 라벨 ROLE_CHANGE_REJECT_NO_WHY로 저장한다(제약 완화 F-1599). 응답 rejectWhy는 빈 글(publicRejectWhy — TP5002-07), 감사 why · 알림에는 사유를 넣지 않는다
      const row = await done(next.to, me.id, next.to === 'no' ? (why || (isRc ? ROLE_CHANGE_REJECT_NO_WHY : why)) : null);
      if (next.to === 'no' && isRc) {
        // 역할 변경 요청 거절(BH-settings-122 · iam-users 조각 AdminRequestRejectByKind) — 감사 ‘역할 요청 거절’ · target 받는 사람 이름 · why 요청 라벨(+ 사유), 본인 알림 제목 domain roleChangeRejectedTitle
        const label = roleChangeLabel(r.after as unknown as RoleChangeValues, Object.fromEntries((await this.liveSystems(tx)).map((s) => [s.code, s.name])));
        const who = (await namesOf(tx, [r.target])).get(r.target ?? '') ?? r.target ?? '';
        await orgAudit(tx, me, origin, { act: ROLE_CHANGE_REJECT_AUDIT_ACT, target: who, why: [label, why].filter(Boolean).join(' · '), before: r.before as AuditValues, after: r.after as AuditValues }, verb);
        await orgNotify(tx, ctx, `admin-req:${r.id}:no`, [r.requester], 'res', roleChangeRejectedTitle(label), why ? `${r.title} · ${why}` : r.title, '/mypage');
        return { request: (await this.dto(tx, [row], ctx, me))[0]!, applied: false };
      }
      await orgAudit(tx, me, origin, { ...adminDecisionAudit(r, next.to === 'ok' || next.to === 'no' ? next.to : 'withdrawn', why, await curName()), before: r.before as AuditValues, after: r.after as AuditValues }, verb);
      if (next.to === 'ok' || next.to === 'no') {
        const to = [r.requester, ...(r.target ? [r.target] : [])];
        await orgNotify(tx, ctx, `admin-req:${r.id}:${next.to}`, to, 'res', `${r.no} ${next.to === 'ok' ? '확인됨 · 적용' : '거절됨'}`, r.title + (why ? ` · ${why}` : ''), adminRequestHref(r.no));
      }
      return { request: (await this.dto(tx, [row], ctx, me))[0]!, applied: next.to === 'ok' };
    });
    if (out.after) throw out.after;
    return { request: out.request, applied: out.applied };
  }

  /** 확인되면 after 적용(목업 applyAdminReq) — 정책 = 새 판 · 시스템 final_model, 역할 = 역할 · 담당 · 할당 영역 + 대상 sess_rev, 이름 · 부서 = 사용자 행 */
  private async apply(tx: DbTx, r: AdminRequestRow, me: Actor, policy: PolicyRow, origin: OrgOrigin): Promise<void> {
    // 역할 · 시스템 변경 요청은 확인해도 바꾸지 않는다 — Admin이 설정 › 사용자에서 이미 반영했다(roleChangeConfirmCheck ok)
    if (r.kind === 'role_change') return;
    if (r.kind === 'policy_loosen') {
      const after = r.after as PolicyLoosenR;
      const cur: OrgPolicy = { finalDict: policy.finalDict, selfAppr: policy.selfAppr, finalModel: {} };
      const nextP = applyPolicyLoosen(cur, { ...(after.finalDict !== undefined ? { finalDict: after.finalDict } : {}), ...(after.selfAppr !== undefined ? { selfAppr: after.selfAppr } : {}) });
      const now = { finalDict: nextP.finalDict, selfAppr: nextP.selfAppr !== false };
      const changes = policyAudits(policy, now);
      if (changes.length) {
        const ver = policy.ver + 1;
        await tx.insert(schema.orgPolicies).values({ ver, ...now, goalPct: policy.goalPct, slaDays: policy.slaDays, why: `${r.no} 확인 — ${r.why}`.slice(0, 1000), createdBy: me.id });
        // 정책이 실제로 바뀌는 순간의 감사(저장 경로와 같은 act — ‘설정 변경 — 결재선’ · ‘설정 변경 — 자기 승인’)
        for (const c of changes) {
          await orgAudit(tx, me, origin, {
            act: c.act, target: '기관·시스템 설정', why: `${c.why} — ${r.why}`,
            before: { ver: policy.ver, finalDict: policy.finalDict, selfAppr: policy.selfAppr }, after: { ver, ...now },
          }, '관리 변경을 확인하');
        }
      }
      const off = Object.entries(after.finalModel ?? {}).filter(([, v]) => v === false).map(([c]) => c);
      for (const code of off) {
        // 영구 삭제된 시스템의 요청은 삭제 트랜잭션에서 이미 stale로 끝났다(TP4105b-R01) — 여기 오는 코드는 요청 때 그 시스템 그대로
        const [sys] = await tx.update(SYS).set({ finalModel: false, rev: sql`${SYS.rev} + 1` }).where(and(eq(SYS.code, code), eq(SYS.finalModel, true))).returning({ name: SYS.name });
        if (!sys) continue;
        await orgAudit(tx, me, origin, {
          act: '설정 변경 — 결재선', target: `${sys.name} (${code})`, sysCode: code,
          why: `모델 확정 최종 승인 사용 → 모델 확정 최종 승인 안 함 · 다음 신청부터 결재선이 바뀝니다 · 진행 중 문서는 신청 때 결재선 그대로 — ${r.why}`,
          before: { finalModel: true }, after: { finalModel: false },
        }, '관리 변경을 확인하');
      }
      return;
    }
    const t = r.target!;
    if (r.kind === 'profile') {
      const after = r.after as { name: string; org: string };
      // 이름은 표시 이름의 기본값 — 바뀌면 마이페이지 프로필 rev도 올린다(If-Match, TP4203b-01)
      await tx.update(U).set({ name: after.name, org: after.org, profileRev: sql`${U.profileRev} + case when ${U.name} is distinct from ${after.name} then 1 else 0 end` }).where(eq(U.id, t));
      return;
    }
    const after = r.after as unknown as GrantFull;
    await tx.delete(UR).where(eq(UR.userId, t));
    if (after.roles.length) await tx.insert(UR).values(after.roles.map((role) => ({ userId: t, role })));
    await tx.delete(US).where(eq(US.userId, t));
    if (after.systems.length) await tx.insert(US).values(after.systems.map((systemCode) => ({ userId: t, systemCode })));
    await replaceUserAreas(tx, t, after.areas ?? [], me.id);
    // 역할이 바뀐 사람의 열린 세션은 끝난다(sess_rev 올림 — 새 역할로 다시 로그인)
    await this.sessions.revokeAll(t, tx);
  }

  // ---- 내 요청 · 이름 · 부서 수정(세션 전용)

  async listMine(actor: Actor): Promise<{ items: AdminRequestDto[] }> {
    const { ctx, me } = await this.fresh(this.db, actor, null, null, '');
    const rows = await this.db.select().from(AR).where(sql`${AR.requester} = ${me.id} or ${AR.target} = ${me.id}`).orderBy(desc(AR.createdAt), desc(AR.id)).limit(50);
    return { items: await this.dto(this.db, rows, ctx, me) };
  }

  async getMyProfile(actor: Actor): Promise<AdminRequestDto | null> {
    const { ctx, me } = await this.fresh(this.db, actor, null, null, '');
    const [r] = await this.db.select().from(AR).where(and(eq(AR.kind, 'profile'), eq(AR.status, 'wait'), eq(AR.requester, me.id)));
    if (!r || isDue(r)) return null;
    return (await this.dto(this.db, [r], ctx, me))[0]!;
  }

  /** 기한이 지난 내 대기 이름 · 부서 요청은 expired로(부분 유일 색인 — 새 요청을 막지 않게) */
  private async expireMyProfile(tx: DbTx, ctx: RulesCtx, me: string): Promise<AdminRequestRow | null> {
    const [r] = await tx.select().from(AR).where(and(eq(AR.kind, 'profile'), eq(AR.status, 'wait'), eq(AR.requester, me))).for('update');
    if (!r) return null;
    if (!isDue(r)) return r;
    await expireAdminRequestRow(tx, ctx, r); // TP4303-03 — 감사 · 신청자 알림을 같은 트랜잭션에서 한 번(정기 작업과 같은 모양)
    return null;
  }

  async createMyProfile(actor: Actor, body: unknown, origin: OrgOrigin): Promise<{ request: AdminRequestDto; confirmers: number }> {
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin, null, '이름 · 부서 수정을 요청');
      const [u] = await tx.select({ name: U.name, org: U.org }).from(U).where(eq(U.id, me.id));
      const p = parseProfileRequest(body, { name: u!.name, org: u!.org });
      if (!p.ok) throw orgBad(p);
      if (await this.expireMyProfile(tx, ctx, me.id)) throw orgConflict('pending_exists', '이름 · 부서 수정을 요청');
      const text = profileText(u!, p.value);
      const { row, confirmers } = await createAdminRequest(tx, ctx, me, origin, {
        kind: 'profile', target: me.id, title: `이름 · 부서 수정 — ${text}`, why: p.value.why,
        before: { name: u!.name, org: u!.org }, after: { name: p.value.name, org: p.value.org }, action: '이름 · 부서 수정을 요청',
        notice: { title: `이름 · 부서 수정 요청 — ${me.name}: ${text}`, body: p.value.why, href: `/settings?user=${encodeURIComponent(me.id)}` },
      });
      return { request: (await this.dto(tx, [row], ctx, me))[0]!, confirmers };
    });
  }

  async withdrawMyProfile(actor: Actor, rawRequestId: unknown, ifMatch: string | undefined, origin: OrgOrigin): Promise<AdminRequestDto> {
    if (rawRequestId === undefined || rawRequestId === '') throw fail('VALIDATION_REQUIRED_INPUT', { label: 'requestId' }, { field: 'requestId' });
    if (typeof rawRequestId !== 'string') throw fail('VALIDATION_MALFORMED');
    const rev = parseRev(ifMatch);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin, null, '이름 · 부서 수정 요청을 취소');
      const cur = await this.expireMyProfile(tx, ctx, me.id);
      const check = profileWithdrawCheck(cur ? { id: cur.id, rev: cur.rev } : null, { id: rawRequestId.toLowerCase(), rev });
      if (check === 'not_found') throw fail('NOT_FOUND');
      if (check === 'request_changed') throw new AppError(409, 'CONFLICT_STATE', '요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다', undefined, { reason: 'request_changed' });
      if (check === 'stale_revision') throw new AppError(409, 'CONFLICT_STALE_REVISION', '요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다', undefined, { rev: cur!.rev });
      const [row] = await tx.update(AR).set({ status: 'withdrawn', decidedAt: new Date(), decidedBy: me.id, rev: cur!.rev + 1 }).where(eq(AR.id, cur!.id)).returning();
      await orgAudit(tx, me, origin, { act: '이름 · 부서 수정 요청 취소', target: `${me.name} (${me.id})`, why: profileText(cur!.before as { name: string; org: string }, cur!.after as { name: string; org: string }) }, '이름 · 부서 수정 요청을 취소하');
      return (await this.dto(tx, [row!], ctx, me))[0]!;
    });
  }

  // ---- 역할 · 시스템 변경 요청(role_change — T-P4-202 · F-1260 · D-123 ⑦ · D-144 ③ ④, 세션 전용)

  /** 사용 중 시스템(지우지 않은 것) — 요청 창 선택지 · 이름 표시의 바탕. 이름은 신청자 조회 범위 안일 때만 쓴다(rules roleChangeOptions · Prefill) */
  private async liveSystems(q: Q): Promise<Array<{ code: string; name: string }>> {
    return q.select({ code: SYS.code, name: SYS.name }).from(SYS).where(isNull(SYS.deletedAt)).orderBy(SYS.code);
  }

  /** 기한이 지난 내 대기 role_change는 expired로(부분 유일 색인이 새 요청을 막지 않게) */
  private async expireMyRole(tx: DbTx, me: string): Promise<AdminRequestRow | null> {
    const [r] = await tx.select().from(AR).where(and(eq(AR.kind, 'role_change'), eq(AR.status, 'wait'), eq(AR.requester, me))).for('update');
    if (!r) return null;
    if (!isDue(r)) return r;
    await tx.update(AR).set({ status: 'expired', decidedAt: new Date(), decidedBy: null, rev: r.rev + 1 }).where(eq(AR.id, r.id));
    return null;
  }

  async getMyRole(actor: Actor): Promise<{ pending: AdminRequestDto | null; options: Array<{ key: string; label: string }> }> {
    const { ctx, me } = await this.fresh(this.db, actor, null, null, '');
    const [r] = await this.db.select().from(AR).where(and(eq(AR.kind, 'role_change'), eq(AR.status, 'wait'), eq(AR.requester, me.id)));
    const options = roleChangeOptions(me, await this.liveSystems(this.db));
    return { pending: r && !isDue(r) ? (await this.dto(this.db, [r], ctx, me))[0]! : null, options };
  }

  async createMyRole(actor: Actor, body: unknown, origin: OrgOrigin): Promise<{ request: AdminRequestDto; confirmers: number }> {
    const p = parseRoleChangeRequest(body);
    if (!p.ok) throw new AppError(400, p.code, p.code === 'VALIDATION_MALFORMED' ? fail('VALIDATION_MALFORMED').message : `요청하지 않았습니다. ${p.message}`, p.field);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin, null, '역할 · 담당 변경을 요청');
      const systems = await this.liveSystems(tx);
      const { why, ...want } = p.value;
      // 서버 재검사 — 고를 수 없는 값은 400(조회 범위가 담당인 사람의 범위 밖 · 없는 시스템 코드는 같은 응답으로 받는다 — D-144 ③)
      if (roleChangeDeny(roleChangeOptions(me, systems), want as RoleChangeValuesR, me)) throw new AppError(400, 'VALIDATION_REQUIRED_SELECT', '요청하지 않았습니다. 요청 역할을 고르세요', 'want');
      if (await this.expireMyRole(tx, me.id)) throw new AppError(409, 'CONFLICT_STATE', '요청하지 않았습니다. 처리 중인 요청이 있습니다 — 취소한 뒤 다시 요청하세요', undefined, { reason: 'pending_exists' });
      const g = (await loadGrant(tx, me.id))!;
      // 제목의 시스템 이름은 신청자 조회 범위 안 시스템만(밖은 넣은 코드 그대로 — 존재를 알리지 않음)
      const seen = Object.fromEntries(systems.filter((s) => viewScopeOf(me) === 'org' || inScope(me, s.code)).map((s) => [s.code, s.name]));
      const title = roleChangeTitle(me.name, roleChangeLabel(want as RoleChangeValues, seen));
      const { row, confirmers } = await createAdminRequest(tx, ctx, me, origin, {
        kind: 'role_change', target: me.id, title, why,
        before: { roles: g.roles, systems: g.systems, areas: g.areas ?? [] }, after: { ...want }, action: '역할 · 담당 변경을 요청',
        notice: { title, body: why, href: `/settings?user=${encodeURIComponent(me.id)}` },
      });
      return { request: (await this.dto(tx, [row], ctx, me))[0]!, confirmers };
    });
  }

  async withdrawMyRole(actor: Actor, rawRequestId: unknown, ifMatch: string | undefined, origin: OrgOrigin): Promise<AdminRequestDto> {
    if (rawRequestId === undefined || rawRequestId === '') throw new AppError(400, 'VALIDATION_REQUIRED_INPUT', '처리하지 않았습니다. 취소할 요청이 정해지지 않았습니다. 화면을 새로 고친 뒤 다시 하세요', 'requestId');
    if (typeof rawRequestId !== 'string') throw fail('VALIDATION_MALFORMED');
    const rev = parseRev(ifMatch);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { ctx, me } = await this.fresh(tx, actor, origin, null, '역할 · 담당 변경 요청을 취소');
      const cur = await this.expireMyRole(tx, me.id);
      const check = profileWithdrawCheck(cur ? { id: cur.id, rev: cur.rev } : null, { id: rawRequestId.toLowerCase(), rev });
      if (check === 'not_found') throw fail('NOT_FOUND');
      if (check === 'request_changed') throw new AppError(409, 'CONFLICT_STATE', '처리하지 않았습니다. 요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다', undefined, { reason: 'request_changed' });
      if (check === 'stale_revision') throw new AppError(409, 'CONFLICT_STALE_REVISION', '요청이 그사이 바뀌었습니다 — 화면을 새로 맞췄습니다', undefined, { rev: cur!.rev });
      const [row] = await tx.update(AR).set({ status: 'withdrawn', decidedAt: new Date(), decidedBy: me.id, rev: cur!.rev + 1 }).where(eq(AR.id, cur!.id)).returning();
      await orgAudit(tx, me, origin, { ...adminDecisionAudit(cur!, 'withdrawn', null), before: cur!.before as AuditValues, after: cur!.after as AuditValues }, '역할 · 담당 변경 요청을 취소하');
      return (await this.dto(tx, [row!], ctx, me))[0]!;
    });
  }

  // ---- 역할 · 담당 변경 영향(읽기만)

  async impact(actor: Actor, body: unknown, origin: OrgOrigin) {
    const p = parseRoleImpact(body);
    const { ctx, me, users } = await this.fresh(this.db, actor, origin, ['users'], '역할 변경 영향을 보');
    const u = p.userId === null ? null : users.get(p.userId);
    if (p.userId !== null && !u) throw fail('NOT_FOUND');
    const docRows = await this.db.select(DOC_COLS).from(D).where(inArray(D.step, [...APPR_REVIEW_STEPS]));
    const hist = await loadHist(this.db, docRows.map((d) => d.id));
    const docs: ApprovalDoc[] = docRows.map((d) => toApprovalDoc(d as DocRow, hist.get(d.id) ?? []));
    const next = { roles: p.roles, systems: p.systems, areas: p.roles.includes('biz') ? (p.areas ?? u?.areas ?? []) : [] };
    const impact = roleChangeImpact(ctx, u ?? null, next, docs);
    const today = todayStr();
    const activeOwners = [...users.values()].filter((x) => x.roles.includes('owner') && countsAsActiveOwner({ status: x.status, until: x.until ?? null }, today)).length;
    // 저장(users.service update · create)과 같은 판정 — 변경 후 기한(p.until)으로(D-137)
    const gate = gateAfterChange(u ? { roles: u.roles, systems: u.systems, areas: u.areas ?? [] } : null, next, { activeOwners, status: u?.status ?? 'active', until: u?.until ?? null, ...(p.until !== undefined ? { untilChange: p.until } : {}), today });
    const confirmers = adminConfirmersOf(ctx, { kind: gate.kind === 'confirm' ? gate.reqKind : 'role_grant', status: 'wait', requester: me.id, target: p.userId ?? '\u0000new' }).length;
    return {
      ...impact,
      gate: gate.kind,
      confirm: gate.kind === 'confirm' ? { roles: gate.roles, systems: gate.systems, areas: gate.areas } : null,
      activeOwners,
      confirmers,
    };
  }
}

/**
 * 관리 변경 확인 요청 결정의 감사 act · 대상 · 사유(F-1387).
 * 이름 · 부서 수정(profile)은 목업 settings.html 744(거절) · 746(값이 바뀜) · 753(승인) · 본인 취소(withdrawProfile)와 같은 문구 —
 * 대상 ‘이름 (id)’, 사유 = 바뀐 칸 글 + 신청 사유(승인) · 거절 사유(거절). 다른 종류는 ‘관리 변경 …’ 그대로(대상 = 제목, 사유 = 요청 번호 · 사유).
 * 대상 이름(TP4102f-01): 승인 = 적용한 새 이름, 그 밖 = 처리 시점 이름 `curName`(목업 744 · 745 u.name — 같은 트랜잭션에서 읽은 값).
 * 요청 당시 이름은 변경 내역(before)과 사유 글에 남는다. curName이 없으면(대상 계정이 사라짐) 요청 당시 이름.
 */
export function adminDecisionAudit(
  r: { kind: string; no: string; title: string; target: string | null; why: string | null; before: unknown; after: unknown },
  to: 'ok' | 'no' | 'withdrawn' | 'stale',
  why: string | null,
  curName?: string | null,
): { act: string; target: string; why: string } {
  if (r.kind === 'profile') {
    const b = r.before as { name: string; org: string };
    const a = r.after as { name: string; org: string };
    const text = profileText(b, a);
    const who = (name: string) => `${name} (${r.target})`;
    const now = curName ?? b.name;
    if (to === 'ok') return { act: '이름 · 부서 수정(본인 요청 승인)', target: who(a.name), why: [text, r.why].filter(Boolean).join(' · ') };
    if (to === 'no') return { act: '이름 · 부서 수정 요청 거절', target: who(now), why: [text, why].filter(Boolean).join(' · ') };
    if (to === 'stale') return { act: '이름 · 부서 수정 요청 적용 안 함 — 값이 바뀜', target: who(now), why: text };
    return { act: '이름 · 부서 수정 요청 취소', target: who(now), why: text };
  }
  if (r.kind === 'role_change') {
    const act = { ok: '역할 · 담당 변경 요청 처리함', no: '역할 · 담당 변경 요청 거절', withdrawn: '역할 · 담당 변경 요청 취소', stale: '역할 · 담당 변경 요청 적용 안 함 — 값이 바뀜' }[to];
    return { act, target: r.title, why: to === 'stale' ? r.no : [r.no, to === 'no' ? why : r.why].filter(Boolean).join(' · ') };
  }
  const act = { ok: '관리 변경 확인 — 적용', no: '관리 변경 거절', withdrawn: '관리 변경 확인 요청 취소', stale: '관리 변경 적용 안 함 — 값이 바뀜' }[to];
  return { act, target: r.title, why: to === 'stale' ? r.no : [r.no, why].filter(Boolean).join(' · ') };
}

/** 이름 · 부서 수정 글(목업 profReqText) — org-store로 옮김(만들기 감사 adminRequestAudit와 함께 쓴다) */
export { profileText };
