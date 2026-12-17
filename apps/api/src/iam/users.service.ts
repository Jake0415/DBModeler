import { Injectable } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import { randomUUID } from 'node:crypto';
import { DrizzleQueryError, and, asc, eq, getTableName, gt, gte, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { replaceUserAreas, schema } from '@neodb/db';
import {
  ACCT_KIND, ALL_SYSTEMS, ROLES, ROLE_NAME, USER_AUTH_AUDIT_ACT, USER_AUTH_CHANGE_TEXT, USER_DELETE_AUDIT_ACT, USER_DELETE_HISTORY_KINDS, USER_DELETE_LAST_ADMIN, USER_DELETE_RESTRICT_FKS,
  isUserDeleteAuditAct, parseUserAuthChange, parseUserDelete, riskyWhyNeeded, roleChangeDoneTitle, userAuthAuditRow, userAuthChangeDeny, userDeleteAuditRow,
  userDeleteBlocked, userDeleteHint, userHasHistory, type Actor, type AuditValues, type LineStep, type Role, type UserHistory,
} from '@neodb/domain';
import { breakGlassAdmins, canUser, lineGaps, permOf, riskyCombo, roleChangeConfirmCheck, type GrantFull, type RoleChangeValuesR } from '@neodb/rules';
import { breakGlassUsers } from '../auth/auth-policy.service.js';
import { lockPolicyExclusive, readPolicy } from '../auth/auth-policy.js';
import { escapeLike } from '../audit/query.js';
import { baseCtx } from '../auth/guards.js';
import { SessionService, todayStr, type Tx } from '../auth/session.service.js';
import { AuditService } from '../common/audit.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { AR, createAdminRequest, orgNotify, ownersToTell, pendingOf, pendingRolesOf, type PendingAdminRequestDto } from '../org/org-store.js';
import { AppError, fail } from '../common/errors.js';
import {
  SOON_DAYS,
  applyUserPatch,
  areasError,
  areasOutsideMsg,
  encodeUserCursor,
  mergeUserPatch,
  parseCreateUser,
  parseStopWhy,
  parseUpdateUser,
  parseUserListQuery,
  riskyWhyRequired,
  userFilterFingerprint,
  type UserState,
} from './user-input.js';
import {
  actorRecheck,
  describeUserChange,
  gateAfterChange,
  leavesNoAdmin,
  selfProtectedChange,
  tempPassword,
  type ConflictReason,
  type FreshActor,
  type HighGate,
  type UserAct,
} from './user-rules.js';

const PJ = schema.projects;
const U = schema.users, UR = schema.userRoles, US = schema.userSystems, UA = schema.userAreas, AREA = schema.areas, RID = schema.reservedIds, AE = schema.auditEvents;
const DL = schema.delegations, SL = schema.ssoLinks, SYS = schema.systems, DOC = schema.documents, DH = schema.docHistory, CP = schema.candidatePlaces;
const name = sql.identifier;

/** 감사 행의 이전 · 새 값(바뀐 칸만) */
interface AuditDiff { before?: AuditValues | null; after?: AuditValues | null }

/**
 * 삭제를 막는 이력 수(domain UserHistory — iamGetUserDeleteCheck · iamDeleteUser가 같은 셈). batches는 domain USER_DELETE_RESTRICT_FKS의 표를 **모두** 센다 —
 * 실제 삭제가 FK(23503)로 막히는 표와 같아야 ‘이력 없음’이 거짓이 되지 않는다(TP5001-02). audits는 계정 사건(domain isUserDeleteAuditAct)을 빼고 센다.
 * F-1706 결정(T-P6-202): 모델 편집(작업본 변경 기록)은 이력에 넣지 않는다 — 목업 settings.html 574줄 historyOf가 결재 문서 · 엑셀 묶음 · 감사 기록 · 후보 네 가지만 세고,
 * 작업본 변경 기록(model.item_changes · change_batches)의 사람 칸은 글자(외래 키 없음)라 계정을 지워도 기록이 남는다. 모델을 제출하면 결재 문서(docs)로 이미 막힌다.
 */
export async function userHistory(q: Pick<Db, 'select' | 'execute'> | Tx, id: string): Promise<UserHistory> {
  const fkCounts = USER_DELETE_RESTRICT_FKS.map((f) => {
    const [sch, tbl] = f.table.split('.') as [string, string];
    return sql`(select count(*)::int from ${name(sch)}.${name(tbl)} where ${name(f.column)} = ${id})`;
  });
  const [b] = (await (q as Db).execute(sql`select ${sql.join(fkCounts, sql` + `)} as n`)).rows as Array<{ n: number }>;
  const [d] = await (q as Db).select({ n: sql<number>`count(*)::int` }).from(DOC)
    .where(or(eq(DOC.req, id), sql`exists (select 1 from ${DH} h where h.${name(DH.docId.name)} = ${DOC.id} and h.${name(DH.who.name)} = ${id})`));
  const acts = await (q as Db).select({ act: AE.act, n: sql<number>`count(*)::int` }).from(AE).where(eq(AE.actorId, id)).groupBy(AE.act);
  const [c] = await (q as Db).select({ n: sql<number>`count(distinct ${CP.candId})::int` }).from(CP).where(eq(CP.by, id));
  const h: UserHistory = { docs: d?.n ?? 0, batches: Number(b?.n ?? 0), audits: acts.filter((a) => isUserDeleteAuditAct(a.act)).reduce((s, a) => s + a.n, 0), cands: c?.n ?? 0 };
  return Object.fromEntries(USER_DELETE_HISTORY_KINDS.map((k) => [k, h[k]])) as UserHistory;
}

/**
 * 위험 조합 역할 사유(F-1496 · D-155) — 저장 뒤 역할에 rules riskyCombo 문구가 있고 저장 전과 다르면(domain riskyWhyNeeded) 사유 필수(400 field riskyWhy).
 * 사유가 있으면(필요 없을 때 보낸 것도) 감사 why 끝에 ‘ · 위험한 겸임: {문구} — {사유}’, after.riskyWhy에 남긴다.
 */
function riskyAudit(before: readonly Role[] | null, after: readonly Role[], riskyWhy: string | undefined): { tail: string; diff: AuditDiff } {
  const now = riskyCombo(after);
  if (riskyWhyNeeded(before ? riskyCombo(before) : null, now) && !riskyWhy) throw riskyWhyRequired();
  if (!riskyWhy) return { tail: '', diff: {} };
  return { tail: ` · 위험한 겸임: ${now ?? '없음'} — ${riskyWhy}`, diff: { after: { riskyWhy } } };
}
/** 바깥 문장의 사용자 행 id — 하위 질의가 같은 문장(같은 스냅샷)에서 역할 · 담당을 읽는다(session.service.ts와 같은 방식) */
const OUTER_ID = sql`${name(getTableName(U))}.${name(U.id.name)}`;
const ROLES_OF = sql<Role[]>`coalesce((select array_agg(r.${name(UR.role.name)}) from ${UR} r where r.${name(UR.userId.name)} = ${OUTER_ID}), '{}')`;
const SYSTEMS_OF = sql<string[]>`coalesce((select array_agg(y.${name(US.systemCode.name)}) from ${US} y where y.${name(US.userId.name)} = ${OUTER_ID}), '{}')`;
/** 할당 업무 영역(T-P2-605 · FB-7) — 영역 id 문자열(소문자 uuid) 순 */
const AREAS_OF = sql<string[]>`coalesce((select array_agg(a.${name(UA.areaId.name)}::text order by a.${name(UA.areaId.name)}) from ${UA} a where a.${name(UA.userId.name)} = ${OUTER_ID}), '{}')`;
/**
 * 마지막 접속 = 감사 ‘로그인’(성공)의 가장 최근 시각(UTC · 밀리초). 사용자 표에 칸이 없어 감사 표를 읽는다(앱 계정은 audit SELECT 가능).
 * 실행자 인덱스(events_actor_idx)로 파티션마다 찾는다 — 한 페이지(최대 200명)만.
 */
const LAST_LOGIN = sql<string | null>`(select to_char(max(e.${name(AE.at.name)}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') from ${AE} e where e.${name(AE.actorId.name)} = ${OUTER_ID} and e.${name(AE.act.name)} = ${'로그인'} and e.${name(AE.result.name)} = ${'ok'})`;

/** 상태 · 판정에 쓰는 칸 — pw_hash는 읽지 않고, sess_rev는 실행자 재검사(recheckActor)에서 비교만 한다(어디에도 내보내지 않음) */
const STATE_COLS = {
  id: U.id, name: U.name, company: U.company, org: U.org, phone: U.phone, mail: U.mail, auth: U.auth, status: U.status, kind: U.kind,
  until: U.until, viewScope: U.viewScope, viewWhy: U.viewWhy, pwTemp: U.pwTemp, pwAt: U.pwAt, fails: U.fails, lockUntil: U.lockUntil,
  createdAt: U.createdAt, roles: ROLES_OF, systems: SYSTEMS_OF, areas: AREAS_OF, projectId: U.projectId,
  stopWhy: U.stopWhy, stoppedAt: U.stoppedAt, stoppedBy: U.stoppedBy,
};
const ITEM_COLS = { ...STATE_COLS, lastLogin: LAST_LOGIN };
/** STATE_COLS로 읽은 행 */
interface StateRow {
  id: string; name: string; company: string; org: string; phone: string; mail: string; auth: 'local' | 'sso'; status: 'active' | 'stopped' | 'locked';
  kind: 'in' | 'out' | 'aud'; until: string | null; viewScope: 'org' | 'sys' | null; viewWhy: string | null; pwTemp: boolean; pwAt: Date | null;
  fails: number; lockUntil: Date | null; createdAt: Date; roles: Role[]; systems: string[]; areas: string[]; projectId: string | null;
  stopWhy: string | null; stoppedAt: Date | null; stoppedBy: string | null;
}
type ItemRow = StateRow & { lastLogin: string | null };

/** 응답 한 사람 — pw_hash · sess_rev · 임시 비밀번호는 없다 */
export interface UserItem {
  id: string;
  name: string;
  company: string;
  org: string;
  phone: string;
  mail: string;
  /** 빈 배열 = 조회만 */
  roles: Role[];
  systems: string[];
  /** 할당 업무 영역 id(업무 담당자만 — FB-7) */
  areas: string[];
  auth: 'local' | 'sso';
  status: 'active' | 'stopped' | 'locked';
  kind: 'in' | 'out' | 'aud';
  until: string | null;
  viewScope: 'org' | 'sys' | null;
  viewWhy: string | null;
  pwTemp: boolean;
  pwAt: string | null;
  fails: number;
  lockUntil: string | null;
  createdAt: string;
  lastLogin: string | null;
  /** 계정 사업(PJ-nn — TP4102-01 · 목업 settings.html 620줄) — 없으면 null */
  projectId: string | null;
  /** 확인 대기 중인 높은 역할(T-P4-102 — org 조각 UserPendingRoles · rules pendingGrantOf, 결재 판정에는 쓰지 않음) */
  pendingRoles: Role[];
  /** 확인 대기 여부(D-141 — 기한 안의 대기 역할 부여 · 담당 넓히기 요청이 있는가, 요청 ID · 내용 · 신청자 없이). 목록 ‘확인 대기’ 배지 · 칩(TP4104-04) */
  pendingWait: boolean;
  /** 사용 중지 사유 · 때 · 한 사람(F-1507 · iam-users 조각 UserStopInfo) — 중지가 아니거나 0042 이전 중지면 null */
  stopWhy: string | null;
  stoppedAt: string | null;
  stoppedBy: string | null;
}
export interface UserPage { items: UserItem[]; nextCursor: string | null }

/**
 * 사용자 관리 쓰기를 한 줄로 세우는 트랜잭션 수준 advisory 잠금(상수 키 — ‘iam users’).
 * 마지막 Admin · 첫 기관 담당자 · 중복 검사를 **잠근 뒤 다시 센 값**으로 판정한다(14:104 — 확정 트랜잭션 안에서 다시 검사).
 */
export const IAM_USERS_LOCK_KEY = 0x69616d5f75; // 'iam_u'
const TEMP_PASSWORD_HOURS = 24;
/** 결재 역할(목업 settings.html 717 — 초기화하면 기관 담당자에게 알림) */
const APPROVAL_ROLES: readonly Role[] = ['da', 'owner', 'auditor'];

const byRoleOrder = (roles: readonly Role[]) => ROLES.filter((r) => roles.includes(r));
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const toItem = (r: ItemRow): UserItem => ({
  pendingRoles: [],
  pendingWait: false,
  id: r.id, name: r.name, company: r.company, org: r.org, phone: r.phone, mail: r.mail,
  roles: byRoleOrder(r.roles), systems: [...r.systems].sort(), areas: [...r.areas].sort(), auth: r.auth, status: r.status, kind: r.kind,
  until: r.until ?? null, viewScope: r.viewScope ?? null, viewWhy: r.viewWhy ?? null, pwTemp: r.pwTemp, pwAt: iso(r.pwAt), fails: r.fails,
  lockUntil: iso(r.lockUntil), createdAt: r.createdAt.toISOString(), lastLogin: r.lastLogin, projectId: r.projectId ?? null,
  stopWhy: r.stopWhy ?? null, stoppedAt: iso(r.stoppedAt ?? null), stoppedBy: r.stoppedBy ?? null,
});
const toState = (r: StateRow): UserState => ({
  company: r.company, org: r.org, name: r.name, phone: r.phone, mail: r.mail, roles: byRoleOrder(r.roles), systems: [...r.systems].sort(),
  areas: [...r.areas].sort(), kind: r.kind, until: r.until ?? null, viewScope: r.viewScope ?? null, viewWhy: r.viewWhy ?? null,
});

const notFound = () => fail('NOT_FOUND');
const conflict = (reason: ConflictReason, action: string, extra: Record<string, unknown> = {}) => fail('CONFLICT_STATE', { action }, { detail: { reason, ...extra } });
const duplicate = (field: 'id' | 'mail', reason?: string) => fail('CONFLICT_DUPLICATE', { label: field === 'id' ? 'ID' : '이메일' }, { field, ...(reason ? { detail: { reason } } : {}) });

/** 고유 제약 위반(23505) — DrizzleQueryError의 cause까지 본다. 제약 이름(없으면 '') 또는 null */
/** 쓰기 요청의 출처 — 감사에 남길 IP와 이 요청 세션이 만들어질 때의 sess_rev(잠근 뒤 회수 검사, TP105-01). 세션이 없으면 rev null = 회수로 본다 */
export interface WriteOrigin { ip: string | null; rev: number | null }

/** 정제한 저장 오류 — 원인 SQLSTATE · 표 · 칸 · 제약 이름만 싣는다(쿼리 · 값 · 원인 객체 없음) */
export class IamStoreError extends Error {
  override name = 'IamStoreError';
  /** 원인 SQLSTATE — 500 로그(errorLogLine)가 이 값만 남긴다(TPF138-03) */
  constructor(message: string, readonly code?: string) { super(message); }
}

/**
 * 저장 쿼리 오류 정제(TP105-03) — DrizzleQueryError의 메시지 · params(비밀번호 해시 같은 쿼리 값)와 원인 pg 오류의 message · detail
 * (‘Failing row contains (…)’ — 행 값 전부)은 Nest 로거(ExceptionsHandler) · 응답으로 가면 안 된다. 원인 code · 표 · 칸 · 제약 이름만 남긴다.
 */
export function scrubDbError(e: unknown): Error {
  let c: unknown = e;
  let found: { code?: unknown; table?: unknown; column?: unknown; constraint?: unknown } | null = null;
  for (let i = 0; i < 3 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; table?: unknown; column?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof o.code === 'string') { found = o; break; }
    c = o.cause;
  }
  const text = (v: unknown) => (typeof v === 'string' && v ? v : null);
  const parts = [`code ${text(found?.code) ?? '알 수 없음'}`];
  for (const [label, v] of [['표', found?.table], ['칸', found?.column], ['제약', found?.constraint]] as const) if (text(v)) parts.push(`${label} ${v as string}`);
  return new IamStoreError(`사용자 관리 저장 실패(${parts.join(' · ')})`, text(found?.code) ?? undefined);
}

/**
 * 쿼리 값을 실을 수 있는 DB 오류인가 — DrizzleQueryError(메시지 · params에 쿼리 값) 또는 pg 오류(severity · code — detail에 행 값).
 * 아닌 오류(프로그램 오류 등)는 원인을 잃지 않게 그대로 던진다.
 */
export function isDbError(e: unknown): boolean {
  let c: unknown = e;
  for (let i = 0; i < 3 && c && typeof c === 'object'; i++) {
    if (c instanceof DrizzleQueryError) return true;
    const o = c as { severity?: unknown; code?: unknown; cause?: unknown };
    if (typeof o.severity === 'string' && typeof o.code === 'string') return true;
    c = o.cause;
  }
  return false;
}

function uniqueViolation(e: unknown): string | null {
  let c: unknown = e;
  for (let i = 0; i < 3 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === '23505') return typeof o.constraint === 'string' ? o.constraint : '';
    c = o.cause;
  }
  return null;
}

/** 계정마다 확인 대기 중인 높은 역할 · 확인 대기 여부를 채운다(UserItem.pendingRoles · pendingWait — D-141) */
async function withPending(q: Db | Tx, items: UserItem[]): Promise<UserItem[]> {
  const p = await pendingRolesOf(q, items);
  return items.map((u) => ({ ...u, pendingRoles: p.get(u.id)?.roles ?? [], pendingWait: p.get(u.id)?.wait ?? false }));
}

/**
 * 설정 › 사용자(SC-42) — 목록 · 상세 · 등록 · 수정 · 계정 관리(초기화 · 잠금 해제 · 중지 · 다시 사용).
 * 권한은 두 번: 컨트롤러 가드(@Can('users')) + 여기서 실행 직전 canUser(users). 쓰기는 잠근 직후 실행자를 DB에서 다시 읽어
 * 권한 · 상태 · 세션 rev · 임시 비밀번호를 한 번 더(actorRecheck — 403 STALE · 401) 확인한 뒤에야 대상을 읽고 판정하고 돌려준다.
 * 감사는 업무 변경과 같은 트랜잭션 — 감사 쓰기가 실패하면 전부 되돌리고 500 SERVER_AUDIT_FAILED.
 * 회수(역할 빼기 · 담당 줄이기 · 중지 · 초기화)는 SessionService.revokeAll(id, tx)를 같은 트랜잭션으로.
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  // ---- 읽기

  async list(actor: Actor, raw: Record<string, unknown>): Promise<UserPage> {
    this.assertCan(actor);
    const q = parseUserListQuery(raw ?? {});
    const conds: (SQL | undefined)[] = [];
    if (q.q) {
      const pat = `%${escapeLike(q.q)}%`;
      conds.push(or(...[U.name, U.id, U.company, U.org].map((c) => sql`${c} ilike ${pat} escape '\\'`)));
    }
    if (q.status === 'soon') conds.push(and(isNotNull(U.until), lte(U.until, todayStr(new Date(Date.now() + SOON_DAYS * 86_400_000)))));
    else if (q.status) conds.push(eq(U.status, q.status));
    if (q.cursor) conds.push(gt(U.id, q.cursor.id));
    const rows = await this.db.select(ITEM_COLS).from(U).where(and(...conds)).orderBy(asc(U.id)).limit(q.limit + 1);
    const items = await withPending(this.db, rows.slice(0, q.limit).map(toItem));
    const last = items[items.length - 1];
    return { items, nextCursor: rows.length > q.limit && last ? encodeUserCursor({ id: last.id, f: userFilterFingerprint(q) }) : null };
  }

  async get(actor: Actor, id: string): Promise<UserItem> {
    this.assertCan(actor);
    return this.findIn(this.db, id);
  }

  // ---- 등록

  /** 등록 — 임시 비밀번호(12자 · 24시간)는 응답에 한 번만. 로그 · 감사 · 오류에는 남기지 않는다 */
  async create(actor: Actor, body: unknown, origin: WriteOrigin): Promise<{ user: UserItem; tempPassword: string; adminRequest: PendingAdminRequestDto | null }> {
    this.assertCan(actor);
    const input = parseCreateUser(body);
    // 위험 조합 사유(F-1496) — 입력만으로 판정(등록 전 역할 없음)이라 DB 전에
    const risky = riskyAudit(null, input.roles, input.riskyWhy);
    const pw = tempPassword();
    const pwHash = await hash(pw);
    const ip = origin.ip;
    return this.write(actor, origin, async (tx) => {
      await this.assertUnique(tx, { id: input.id, mail: input.mail });
      await this.checkProject(tx, input.projectId, null, '등록');
      await this.checkAreas(tx, input); // 입력 검사(400)는 높은 역할 판정(409)보다 먼저 — 목업 problems() → gateHigh
      const today = todayStr();
      const gate = gateAfterChange(null, input, { activeOwners: await this.activeOwnerCount(tx, today), status: 'active', until: input.until, today });
      // 높은 역할(기관 담당자 확인 필요)은 빼고 저장하고 그 부분은 확인 요청으로(T-P4-102 — D-017 임시 409 대체)
      const save = gate.kind === 'confirm' ? gate.applyNow : { roles: input.roles, systems: input.systems, areas: input.areas };
      await tx.insert(U).values({
        id: input.id, name: input.name, company: input.company, org: input.org, phone: input.phone, mail: input.mail,
        kind: input.kind, until: input.until, viewScope: input.viewScope, viewWhy: input.viewWhy, projectId: input.projectId ?? null, status: 'active', auth: 'local',
        pwHash, pwTemp: true, pwTempUntil: sql`clock_timestamp() + make_interval(hours => ${TEMP_PASSWORD_HOURS})`, pwAt: sql`clock_timestamp()`,
      });
      if (save.roles.length) await tx.insert(UR).values(save.roles.map((role) => ({ userId: input.id, role })));
      await tx.insert(US).values(save.systems.map((systemCode) => ({ userId: input.id, systemCode })));
      if (save.areas.length) await replaceUserAreas(tx, input.id, save.areas, actor.id);
      const roleText = save.roles.map((r) => ROLE_NAME[r]).join('·') || '조회만';
      const why = `${input.company} · ${input.org} · ${ACCT_KIND[input.kind]}${input.until ? ` · 기한 ${input.until}` : ''}${input.projectId ? ` · 사업 ${input.projectId}` : ''} · 역할 ${roleText} · 담당 ${save.systems.join(', ')}`;
      await this.writeAudit(tx, actor, ip, '사용자 등록', `${input.name} (${input.id})`, why + risky.tail, '등록하', risky.diff);
      if (gate.kind === 'boot') await this.writeAudit(tx, actor, ip, '첫 기관 담당자 지정', `${input.name} (${input.id})`, '기관 담당자가 0명이라 Admin이 바로 지정(N-01)', '등록하');
      const adminRequest = gate.kind === 'confirm' ? await this.requestHigh(tx, actor, origin, gate, { id: input.id, name: input.name, kind: input.kind, until: input.until }, '등록', risky.tail) : null;
      return { user: await this.findIn(tx, input.id), tempPassword: pw, adminRequest };
    });
  }

  // ---- 수정

  /**
   * 수정 — 바뀐 것이 없으면 쓰기 · 감사 없이 changed: false(잠근 뒤 실행자 재검사를 지난 뒤에만 — TP105-01).
   * 역할을 빼거나 담당을 줄이면 같은 트랜잭션에서 세션 회수
   */
  async update(actor: Actor, id: string, body: unknown, origin: WriteOrigin): Promise<{ changed: boolean; user: UserItem; adminRequest: PendingAdminRequestDto | null; roleRequestDone: string | null }> {
    this.assertCan(actor);
    const patch = parseUpdateUser(body);
    const ip = origin.ip;
    return this.write(actor, origin, async (tx) => {
      // 대상 행을 먼저 잠근다 — 마이페이지 본인 저장(같은 행 잠금)과 겹치면 그 커밋을 기다린 뒤 지금 값으로 판정(TP4203b-01, 설계 §6 If-Match)
      const cur = await this.load(tx, id, true);
      const prev = toState(cur);
      // 자기 보호는 입력 검사보다 먼저(15:75) — 합친 값으로 판정
      const projChg = patch.projectId !== undefined && patch.projectId !== cur.projectId;
      // 자기 계정의 사업도 소속 칸이라 바꿀 수 없다(목업 703줄 acctChg = !self && …)
      if (actor.id === id && (projChg || selfProtectedChange(prev, mergeUserPatch(prev, patch)))) throw fail('FORBIDDEN_SELF_ROLE_CHANGE');
      const want = applyUserPatch(prev, patch);
      if (projChg) await this.checkProject(tx, patch.projectId, cur.projectId, '저장');
      const areaNames = await this.checkAreas(tx, want, prev.areas);
      // 위험 조합 사유(F-1496) — 요청한 전체 역할(확인 대기 부분 포함)로 판정, 입력 검사 뒤 · 409 판정 전
      const risky = riskyAudit(prev.roles, want.roles, patch.riskyWhy);
      const today = todayStr();
      const gate = gateAfterChange(prev, want, { activeOwners: await this.activeOwnerCount(tx, today), status: cur.status, until: want.until, today });
      // 높은 역할 부여 · 담당 넓히기는 빼고 저장(applyNow) — 그 부분은 기관 담당자 확인 요청으로(T-P4-102)
      // ‘전체’로 넓히는 요청이면 rules applyNow.systems가 비므로 지금 담당을 그대로 둔다(확인 전 담당을 잃지 않게)
      if (gate.kind === 'confirm' && gate.systems.includes(ALL_SYSTEMS)) gate.applyNow.systems = [...prev.systems];
      const next = gate.kind === 'confirm' ? { ...want, roles: gate.applyNow.roles, systems: gate.applyNow.systems, areas: gate.applyNow.areas } : want;
      const d = describeUserChange(prev, next, (a) => areaNames.get(a) ?? a);
      if (!d.changed && !projChg && gate.kind !== 'confirm') return { changed: false, user: await this.findIn(tx, id), adminRequest: null, roleRequestDone: null };
      const activeAfter = cur.status !== 'stopped' && next.roles.includes('admin');
      if (leavesNoAdmin({ activeAdminIds: await this.activeAdminIds(tx), targetId: id, targetActiveAdminAfter: activeAfter })) throw conflict('last_admin', '저장');
      if (next.mail !== prev.mail) await this.assertUnique(tx, { mail: next.mail, exceptId: id });

      // 프로필 칸(연락처 · 이름)은 바뀐 것만 쓴다 — 관리자가 보내지 않은 칸을 덮어쓰지 않게(TP4203b-01)
      const profileSet = {
        ...(next.name !== prev.name ? { name: next.name } : {}),
        ...(next.phone !== prev.phone ? { phone: next.phone } : {}),
        ...(next.mail !== prev.mail ? { mail: next.mail } : {}),
      };
      await tx.update(U).set({
        company: next.company, org: next.org, ...profileSet,
        kind: next.kind, until: next.until, viewScope: next.viewScope, viewWhy: next.viewWhy,
        ...(projChg ? { projectId: patch.projectId ?? null } : {}),
        // 마이페이지가 지키는 칸(연락처 · 이름 = 표시 이름 기본값)이 바뀌면 프로필 rev를 올린다 — 먼저 연 마이페이지의 저장이 덮어쓰지 않게(If-Match, TP4203b-01)
        ...(Object.keys(profileSet).length ? { profileRev: sql`${U.profileRev} + 1` } : {}),
      }).where(eq(U.id, id));
      const rolesOut = prev.roles.filter((r) => !next.roles.includes(r)), rolesIn = next.roles.filter((r) => !prev.roles.includes(r));
      if (rolesOut.length) await tx.delete(UR).where(and(eq(UR.userId, id), inArray(UR.role, rolesOut)));
      if (rolesIn.length) await tx.insert(UR).values(rolesIn.map((role) => ({ userId: id, role })));
      const sysOut = prev.systems.filter((s) => !next.systems.includes(s)), sysIn = next.systems.filter((s) => !prev.systems.includes(s));
      if (sysOut.length) await tx.delete(US).where(and(eq(US.userId, id), inArray(US.systemCode, sysOut)));
      if (sysIn.length) await tx.insert(US).values(sysIn.map((systemCode) => ({ userId: id, systemCode })));
      if (prev.areas.join() !== next.areas.join()) await replaceUserAreas(tx, id, next.areas, actor.id);
      // 역할 빼기 · 담당 줄이기 · 할당 업무 영역 줄이기(F7-03)는 그 사람의 열린 세션을 끝낸다 — 목업 702 · 707줄 · 14:100
      if (d.rolesRemoved || d.systemsReduced || d.areasReduced) await this.sessions.revokeAll(id, tx);

      if (d.changed || projChg) {
        const pj = projChg ? `사업 ${cur.projectId ?? '없음'} → ${patch.projectId ?? '없음'}` : '';
        const act = projChg && d.act === '사용자 정보 수정' ? '소속 · 기한 · 조회 범위 변경' : d.act;
        await this.writeAudit(tx, actor, ip, act, `${next.name} (${id})`, [d.why, pj].filter(Boolean).join(' · ') + risky.tail, '저장하', risky.diff);
      }
      if (gate.kind === 'boot') await this.writeAudit(tx, actor, ip, '첫 기관 담당자 지정', `${next.name} (${id})`, '기관 담당자가 0명이라 Admin이 바로 지정(N-01)', '저장하');
      const adminRequest = gate.kind === 'confirm' ? await this.requestHigh(tx, actor, origin, gate, { id, name: next.name, kind: next.kind, until: next.until }, '저장', risky.tail) : null;
      const roleRequestDone = await this.closeRoleRequest(tx, actor, id, { roles: next.roles, systems: next.systems, areas: next.areas, status: cur.status, until: next.until }, today);
      return { changed: true, user: await this.findIn(tx, id), adminRequest, roleRequestDone };
    });
  }

  // ---- 계정 관리(목업 717 ~ 724줄)

  /** 비밀번호 초기화 — SSO 계정은 409. 새 임시 비밀번호를 한 번만 돌려준다. 잠김이면 풀고, 열린 세션은 모두 끝낸다 */
  async resetPassword(actor: Actor, id: string, origin: WriteOrigin): Promise<{ user: UserItem; tempPassword: string }> {
    let pw = '';
    const user = await this.account(actor, id, origin, '비밀번호를 초기화하', {
      check: (cur) => { if (cur.auth === 'sso') throw conflict('sso_account', '비밀번호를 초기화'); },
      apply: async (tx, cur) => {
        pw = tempPassword();
        await tx.update(U).set({
          pwHash: await hash(pw), pwTemp: true, pwTempUntil: sql`clock_timestamp() + make_interval(hours => ${TEMP_PASSWORD_HOURS})`, pwAt: sql`clock_timestamp()`,
          fails: 0, lockUntil: null, ...(cur.status === 'locked' ? { status: 'active' as const } : {}),
        }).where(eq(U.id, id));
        await this.sessions.revokeAll(id, tx);
        // 알림(BH-settings-131 · 목업 settings.html 717) — 결재 역할 계정이면 다른 기관 담당자에게, 그리고 본인에게. 초기화마다 새 업무 키
        const { ctx } = await loadRulesCtx(tx);
        const key = `pw-reset:${id}:${randomUUID()}`;
        if (cur.roles.some((r) => APPROVAL_ROLES.includes(r))) {
          await orgNotify(tx, ctx, `${key}:owners`, ownersToTell(ctx, actor.id), 'sys', `결재 역할 계정 비밀번호 초기화 — ${cur.name}`, `${actor.name} · 본인이 첫 로그인해 바꾸기 전에는 결재 역할이 열리지 않습니다`, '/audit');
        }
        await orgNotify(tx, ctx, key, [id], 'sys', '비밀번호가 초기화됐습니다', `${actor.name}이(가) 초기화 · 본인이 요청하지 않았다면 보안 담당에게 알리세요`, '/mypage#security');
        return { act: '비밀번호 초기화', why: `임시 비밀번호 발급(${TEMP_PASSWORD_HOURS}시간) · 기존 세션 종료` };
      },
    });
    return { user, tempPassword: pw };
  }

  async unlock(actor: Actor, id: string, origin: WriteOrigin): Promise<UserItem> {
    return this.account(actor, id, origin, '잠금을 해제하', {
      check: (cur) => { if (cur.status !== 'locked') throw conflict('not_locked', '잠금을 해제'); },
      apply: async (tx) => {
        await tx.update(U).set({ status: 'active', fails: 0, lockUntil: null }).where(eq(U.id, id));
        return { act: '계정 잠금 해제', why: '' };
      },
    });
  }

  /** 사용 중지 — 사유 필수 · 마지막 Admin 불가 · 열린 세션은 바로 끝난다. 사유 · 때 · 한 사람은 stop_why · stopped_at · stopped_by에(F-1507), 감사 why = 사유 */
  async stop(actor: Actor, id: string, body: unknown, origin: WriteOrigin): Promise<UserItem> {
    return this.account(actor, id, origin, '사용을 중지하', {
      before: () => parseStopWhy(body),
      check: async (cur, tx) => {
        if (cur.status === 'stopped') throw conflict('already_stopped', '사용 중지');
        if (leavesNoAdmin({ activeAdminIds: await this.activeAdminIds(tx), targetId: id, targetActiveAdminAfter: false })) throw conflict('last_admin', '사용 중지');
      },
      apply: async (tx, _cur, why) => {
        await tx.update(U).set({ status: 'stopped', stopWhy: why!, stoppedAt: sql`clock_timestamp()`, stoppedBy: actor.id }).where(eq(U.id, id));
        await this.sessions.revokeAll(id, tx);
        return { act: '계정 사용 중지', why: why! };
      },
    });
  }

  async resume(actor: Actor, id: string, origin: WriteOrigin): Promise<UserItem> {
    return this.account(actor, id, origin, '다시 사용하', {
      check: (cur) => { if (cur.status !== 'stopped') throw conflict('not_stopped', '다시 사용'); },
      apply: async (tx) => {
        await tx.update(U).set({ status: 'active', fails: 0, lockUntil: null, stopWhy: null, stoppedAt: null, stoppedBy: null }).where(eq(U.id, id));
        return { act: '계정 다시 사용', why: '' };
      },
    });
  }

  // ---- 계정 삭제(F-1508 · BH-settings-130 · 138 ~ 140 — iam-users 조각 iamGetUserDeleteCheck · iamDeleteUser)

  /** 삭제 확인(읽기만) — 이력 · 마지막 Admin · 자기 자신. 실제 삭제와 같은 셈(userHistory)이다 */
  async deleteCheck(actor: Actor, id: string): Promise<{ deletable: boolean; reason: 'has_history' | 'last_admin' | 'self' | null; history: UserHistory; hint: string }> {
    this.assertCan(actor);
    const [u] = await this.db.select({ id: U.id }).from(U).where(eq(U.id, id));
    if (!u) throw notFound();
    const history = await userHistory(this.db, id);
    const lastAdmin = leavesNoAdmin({ activeAdminIds: await this.activeAdminIds(this.db), targetId: id, targetActiveAdminAfter: false })
      || (await this.leavesNoBreakGlass(this.db, id, (await readPolicy(this.db)).mode));
    const reason = userHasHistory(history) ? 'has_history' : lastAdmin ? 'last_admin' : actor.id === id ? 'self' : null;
    return { deletable: reason === null, reason, history, hint: userDeleteHint(history) };
  }

  /**
   * 계정 삭제 — **데이터를 지우는 동작**(이력 없는 계정만, D-159). 한 트랜잭션: 인증 정책 잠금 · 사용자 잠금(advisory) → 실행자 재검사 → 대상 행 FOR UPDATE(없으면 404) →
   * 자기 자신 403 → 이력(잠근 뒤 다시 셈) 409 has_history → 마지막 Admin 409 last_admin → 대기 확인 요청 stale · 위임 끝냄 → ID 예약 → 감사 → 행 삭제(CASCADE).
   */
  async deleteUser(actor: Actor, id: string, body: unknown, origin: WriteOrigin): Promise<{ id: string; name: string; reserved: true }> {
    this.assertCan(actor);
    const p = parseUserDelete(body, id);
    if (!p.ok) throw new AppError(400, p.code, p.message, p.field);
    return this.write(actor, origin, async (tx) => {
      await tx.select({ id: U.id }).from(U).where(eq(U.id, id)).for('update');
      const cur = await this.load(tx, id);
      if (actor.id === id) throw fail('FORBIDDEN_SELF_ROLE_CHANGE');
      const history = await userHistory(tx, id);
      if (userHasHistory(history)) throw new AppError(409, 'CONFLICT_STATE', userDeleteBlocked(history), undefined, { reason: 'has_history', history });
      if (leavesNoAdmin({ activeAdminIds: await this.activeAdminIds(tx), targetId: id, targetActiveAdminAfter: false })) {
        throw new AppError(409, 'CONFLICT_STATE', USER_DELETE_LAST_ADMIN, undefined, { reason: 'last_admin' });
      }
      // SSO만 모드의 마지막 비상 로그인 Admin(설계 §6 · TP5002-02) — 다른 SSO Admin이 남아도 막는다. 계약 reason 목록 안의 last_admin(문구 = 비상 로그인 조건)
      if (await this.leavesNoBreakGlass(tx, id, (await readPolicy(tx)).mode)) {
        throw new AppError(409, 'CONFLICT_STATE', USER_AUTH_CHANGE_TEXT.no_break_glass_admin, undefined, { reason: 'last_admin' });
      }
      // 지우지 않고 닫는 것 — 이 사람이 신청자 · 받는 사람인 대기 확인 요청(stale) · 위임한 · 위임받은 열린 위임(자격 잃음 invalid)
      await tx.update(AR).set({ status: 'stale', decidedAt: new Date(), decidedBy: actor.id, rev: sql`${AR.rev} + 1` })
        .where(and(eq(AR.status, 'wait'), or(eq(AR.requester, id), eq(AR.target, id))));
      await tx.update(DL).set({ endedAt: sql`clock_timestamp()`, endedBy: actor.id, endKind: 'invalid', rev: sql`${DL.rev} + 1` })
        .where(and(isNull(DL.endedAt), or(eq(DL.userId, id), eq(DL.toId, id))));
      await tx.insert(RID).values({ id }).onConflictDoNothing();
      const a = userDeleteAuditRow({ id: cur.id, name: cur.name, roles: byRoleOrder(cur.roles), systems: [...cur.systems].sort(), kind: cur.kind, auth: cur.auth, mail: cur.mail });
      await this.writeAudit(tx, actor, origin.ip, USER_DELETE_AUDIT_ACT, a.target, a.why, '삭제하', { before: a.before, after: null });
      // 행 삭제 — 역할 · 담당 · 세션 · 할당 영역 · SSO 연결 · 받은 알림 · 알림 설정은 CASCADE, 영역 담당자는 SET NULL
      await tx.delete(U).where(eq(U.id, id));
      return { id: cur.id, name: cur.name, reserved: true as const };
    }, { policyLock: true });
  }

  /**
   * SSO만 모드에서 이 사람이 지금 비상 로그인 Admin이고, 빼면 비상 로그인 Admin이 0명인가(설계 §6 비상 로그인 유지 — rules breakGlassAdmins, 인증 변경과 같은 셈).
   * 이미 0명인 기관에서 비상 로그인 Admin이 아닌 사람의 삭제는 막지 않는다.
   */
  private async leavesNoBreakGlass(q: Db | Tx, id: string, mode: string): Promise<boolean> {
    if (mode !== 'sso') return false;
    const now = Date.now();
    const left = breakGlassAdmins(await breakGlassUsers(q, undefined, now), new Date(now), todayStr());
    return left.includes(id) && left.length <= 1;
  }

  // ---- 인증 방식 변경(F-1515 · BH-settings-079 — iamChangeUserAuth)

  /** 인증 방식 변경 — 판정 domain userAuthChangeDeny, 비상 로그인 수는 인증 정책 행을 잠근 같은 트랜잭션에서. 응답의 임시 비밀번호는 SSO → ID일 때만 한 번 */
  async changeAuth(actor: Actor, id: string, body: unknown, origin: WriteOrigin): Promise<{ changed: boolean; id: string; auth: 'local' | 'sso'; tempPassword: string | null; tempPasswordUntil: string | null; sessionsEnded: boolean }> {
    this.assertCan(actor);
    const p = parseUserAuthChange(body);
    if (!p.ok) throw new AppError(400, p.code, p.message, p.field);
    const { auth: to, why } = p.value;
    if (actor.id === id) throw new AppError(403, 'FORBIDDEN_SELF_ROLE_CHANGE', USER_AUTH_CHANGE_TEXT.self);
    const pw = to === 'local' ? tempPassword() : null;
    const pwHash = pw ? await hash(pw) : null;
    return this.write(actor, origin, async (tx) => {
      const policy = await readPolicy(tx, true); // 정책 advisory 잠금(write policyLock) 뒤 — 정책 저장(SSO만 전환 재검사)과 엇갈리지 않게
      await tx.select({ id: U.id }).from(U).where(eq(U.id, id)).for('update');
      const cur = await this.load(tx, id);
      const now = Date.now();
      const today = todayStr();
      const users = await breakGlassUsers(tx, undefined, now);
      const breakGlassLeft = breakGlassAdmins(users.map((u) => (u.id === id ? { ...u, auth: to } : u)), new Date(now), today).length;
      const deny = userAuthChangeDeny({ self: false, from: cur.auth, to, mode: policy.mode, breakGlassLeft });
      if (deny === 'same') return { changed: false, id, auth: cur.auth, tempPassword: null, tempPasswordUntil: null, sessionsEnded: false };
      if (deny) throw new AppError(409, 'CONFLICT_STATE', USER_AUTH_CHANGE_TEXT[deny], undefined, { reason: deny });
      let until: Date | null = null;
      if (to === 'sso') {
        await tx.update(U).set({ auth: 'sso', pwHash: null, pwTemp: false, pwTempUntil: null, fails: 0, lockUntil: null, ...(cur.status === 'locked' ? { status: 'active' as const } : {}) }).where(eq(U.id, id));
      } else {
        await tx.delete(SL).where(eq(SL.userId, id));
        const [r] = await tx.update(U).set({
          auth: 'local', pwHash, pwTemp: true, pwTempUntil: sql`clock_timestamp() + make_interval(hours => ${TEMP_PASSWORD_HOURS})`, pwAt: sql`clock_timestamp()`,
          fails: 0, lockUntil: null, ...(cur.status === 'locked' ? { status: 'active' as const } : {}),
        }).where(eq(U.id, id)).returning({ until: U.pwTempUntil });
        until = r?.until ?? null;
      }
      await this.sessions.revokeAll(id, tx);
      const a = userAuthAuditRow({ id: cur.id, name: cur.name }, cur.auth, to, why);
      await this.writeAudit(tx, actor, origin.ip, USER_AUTH_AUDIT_ACT, a.target, a.why, '인증 방식을 바꾸', { before: a.before, after: a.after });
      return { changed: true, id, auth: to, tempPassword: pw, tempPasswordUntil: iso(until), sessionsEnded: true };
    }, { policyLock: true });
  }

  // ---- 담당 시스템 꼬리표 · 결재 공백(BH-settings-128 · 129 · 149)

  /** 담당 시스템 옵션 — 영구 삭제 전 시스템 전부(삭제 보관 · 사용 중지 포함), 이름 가나다 순. 조회 범위로 거르지 않는다 */
  async systemOptions(actor: Actor): Promise<{ items: Array<{ code: string; name: string; state: 'active' | 'stopped' | 'deleted'; purgeAt: string | null }> }> {
    this.assertCan(actor);
    const rows = await this.db.select({ code: SYS.code, name: SYS.name, off: SYS.off, deletedAt: SYS.deletedAt, purgeAt: SYS.purgeAt }).from(SYS);
    const items = rows
      .map((r) => ({ code: r.code, name: r.name, state: r.deletedAt ? ('deleted' as const) : r.off ? ('stopped' as const) : ('active' as const), purgeAt: r.deletedAt ? iso(r.purgeAt) : null }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.code.localeCompare(b.code));
    return { items };
  }

  /** 결재 공백 — 업무 영역이 있는 사용 중 시스템마다 그 시스템의 영역 하나로 모델 확정 결재선 공백(rules lineGaps, 신청자 '_none'). 권한 users · settings 중 하나 */
  async approvalGaps(actor: Actor): Promise<{ gaps: Array<{ code: string; name: string; steps: LineStep[] }> }> {
    if (!canUser(baseCtx(), actor, 'users') && !canUser(baseCtx(), actor, 'settings')) {
      const who = [...new Set([...permOf('users').roles, ...permOf('settings').roles])].filter((r) => r !== '*').map((r) => ROLE_NAME[r as Role]).join(' · ');
      throw fail('FORBIDDEN', { roles: who, action: '결재 공백을 보' });
    }
    const { ctx } = await loadRulesCtx(this.db);
    const rows = await this.db.selectDistinctOn([SYS.code], { code: SYS.code, name: SYS.name, area: AREA.id }).from(SYS)
      .innerJoin(AREA, and(eq(AREA.systemCode, SYS.code), isNull(AREA.deletedAt)))
      .where(and(isNull(SYS.deletedAt), eq(SYS.off, false))).orderBy(asc(SYS.code), asc(AREA.id));
    const gaps = rows
      .map((r) => ({ code: r.code, name: r.name, steps: lineGaps(ctx, { type: 'model', area: String(r.area), req: '_none' }) }))
      .filter((g) => g.steps.length > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.code.localeCompare(b.code));
    return { gaps };
  }

  // ---- 공통

  /** 이 저장으로 그 사람의 대기 중 역할 변경 요청(role_change)이 채워졌으면 ok로 닫고 본인에게 알림(BH-settings-123) — 닫은 요청 번호, 없으면 null */
  private async closeRoleRequest(tx: Tx, actor: Actor, id: string, cur: { roles: Role[]; systems: string[]; areas: string[]; status: 'active' | 'stopped' | 'locked'; until: string | null }, today: string): Promise<string | null> {
    const [r] = await tx.select().from(AR).where(and(eq(AR.kind, 'role_change'), eq(AR.status, 'wait'), eq(AR.target, id), gt(AR.until, new Date()))).for('update');
    if (!r) return null;
    if (roleChangeConfirmCheck(r.before as unknown as GrantFull, r.after as unknown as RoleChangeValuesR, cur, today) !== 'ok') return null;
    await tx.update(AR).set({ status: 'ok', decidedAt: new Date(), decidedBy: actor.id, rev: r.rev + 1 }).where(eq(AR.id, r.id));
    const { ctx } = await loadRulesCtx(tx);
    await orgNotify(tx, ctx, `admin-req:${r.id}:ok`, [id], 'res', roleChangeDoneTitle(cur.roles), r.title, '/mypage');
    return r.no;
  }

  /** 서비스 재검사 — 가드를 지나도 실행 직전에 다시(설계 §3 · §7, audit-log.service.ts와 같은 방식) */
  private assertCan(actor: Actor): void {
    if (canUser(baseCtx(), actor, 'users')) return;
    const who = permOf('users').roles.filter((r) => r !== '*').map((r) => ROLE_NAME[r as Role]).join(' · ');
    throw fail('FORBIDDEN', { roles: who, action: '사용자 관리' });
  }

  /**
   * 계정 관리 한 건 — 자기 계정은 403(DB에 가기 전), 그다음 잠금 → 실행자 재검사(403 STALE · 401) → 대상 → 상태 검사(409) → 적용 → 감사
   * → 돌려줄 대상(같은 트랜잭션). before = DB 전에 할 입력 검사(사유), 그 값은 apply에 넘긴다.
   */
  private async account(
    actor: Actor, id: string, origin: WriteOrigin, verb: string,
    s: {
      before?: () => string;
      check: (cur: StateRow, tx: Tx) => void | Promise<void>;
      apply: (tx: Tx, cur: StateRow, input?: string) => Promise<{ act: UserAct; why: string }>;
    },
  ): Promise<UserItem> {
    this.assertCan(actor);
    if (actor.id === id) throw fail('FORBIDDEN_SELF_ROLE_CHANGE'); // 15:75 · 목업 648줄 — 자기 계정 상태는 스스로 바꿀 수 없다
    const input = s.before?.();
    return this.write(actor, origin, async (tx) => {
      const cur = await this.load(tx, id);
      await s.check(cur, tx);
      const a = await s.apply(tx, cur, input);
      await this.writeAudit(tx, actor, origin.ip, a.act, `${cur.name} (${cur.id})`, a.why, verb);
      return this.findIn(tx, id);
    });
  }

  /**
   * 쓰기 트랜잭션 — 맨 앞에서 advisory 잠금으로 줄 세우고, 곧바로 실행자를 다시 확인한다(TP105-01). fn(대상 읽기 · 판정 · 쓰기 · 돌려줄 값)은 그 뒤에만.
   * 경합으로 생긴 고유 제약 위반은 409 중복으로, 그 밖의 DB 오류는 쿼리 값을 뺀 정제 오류로(TP105-03).
   */
  private async write<T>(actor: Actor, origin: WriteOrigin, fn: (tx: Tx) => Promise<T>, o: { policyLock?: boolean } = {}): Promise<T> {
    try {
      return await this.db.transaction(async (tx) => {
        // 비상 로그인 수를 판정하는 쓰기(인증 변경 · 삭제)는 인증 정책 advisory 잠금(배타)을 맨 먼저 — 정책 저장(정책 잠금 → 실행자 행)과 같은 순서(TP5002-03 교착 방지)
        if (o.policyLock) await lockPolicyExclusive(tx);
        await tx.execute(sql`select pg_advisory_xact_lock(${IAM_USERS_LOCK_KEY}::bigint)`);
        await this.recheckActor(tx, actor, origin);
        return fn(tx);
      });
    } catch (e) {
      if (e instanceof AppError) throw e;
      const c = uniqueViolation(e);
      if (c === 'users_mail_uq') throw duplicate('mail');
      if (c !== null) throw duplicate('id');
      throw isDbError(e) ? scrubDbError(e) : e;
    }
  }

  /** 응답 한 사람 — 쓰기에서는 그 트랜잭션(재검사 뒤 · 자기 변경이 보임)으로, 상세 조회는 풀로 */
  private async findIn(db: Db | Tx, id: string): Promise<UserItem> {
    const [r] = await db.select(ITEM_COLS).from(U).where(eq(U.id, id));
    if (!r) throw notFound();
    return (await withPending(db, [toItem(r)]))[0]!;
  }

  /** lock — 대상 사용자 행을 FOR UPDATE로 잠근 뒤 읽는다(겹친 본인 저장이 커밋된 최신 값) */
  private async load(tx: Tx, id: string, lock = false): Promise<StateRow> {
    if (lock) await tx.select({ id: U.id }).from(U).where(eq(U.id, id)).for('update');
    const [r] = await tx.select(STATE_COLS).from(U).where(eq(U.id, id));
    if (!r) throw notFound();
    return r;
  }

  /**
   * 잠근 뒤 실행자를 DB에서 다시(TP105-01 · actorRecheck) — 그사이 역할 회수 · 중지 · 기한 지남 · 잠김 · 임시 비밀번호면 403 FORBIDDEN_STALE_PERMISSION,
   * 요청 세션의 rev가 지금 sess_rev와 다르면(회수됨) 가드 · 비밀번호 변경과 같은 회수 응답 401. 거절이면 아무것도 쓰지 않는다(트랜잭션 롤백).
   */
  private async recheckActor(tx: Tx, actor: Actor, origin: WriteOrigin): Promise<void> {
    const [r] = await tx.select({ ...STATE_COLS, sessRev: U.sessRev }).from(U).where(eq(U.id, actor.id));
    const fresh: FreshActor | undefined = r && {
      id: r.id, name: r.name, roles: r.roles, systems: r.systems, areas: r.areas, status: r.status, kind: r.kind,
      until: r.until ?? undefined, viewScope: r.viewScope ?? undefined, pwTemp: r.pwTemp, sessRev: r.sessRev, lockUntil: r.lockUntil,
    };
    const why = actorRecheck(fresh, origin.rev, Date.now());
    if (why === 'revoked') throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    if (why === 'stale') throw fail('FORBIDDEN_STALE_PERMISSION');
  }

  /** 사용 중(중지 아님)인 Admin — id 순(목업 adminCount 554줄) */
  private async activeAdminIds(tx: Db | Tx): Promise<string[]> {
    const rows = await tx.select({ id: U.id }).from(U).innerJoin(UR, eq(UR.userId, U.id))
      .where(and(eq(UR.role, 'admin'), ne(U.status, 'stopped'))).orderBy(asc(U.id));
    return rows.map((r) => r.id);
  }

  /** 사용 중(중지 아님 · 기한 안)인 기관 담당자 수(목업 ownersActive app.js 1463줄) — user-rules.ts countsAsActiveOwner와 같은 기준 */
  private async activeOwnerCount(tx: Tx, today: string): Promise<number> {
    const [r] = await tx.select({ n: sql<number>`count(*)::int` }).from(U).innerJoin(UR, eq(UR.userId, U.id))
      .where(and(eq(UR.role, 'owner'), ne(U.status, 'stopped'), or(isNull(U.until), gte(U.until, today))));
    return r!.n;
  }

  /** ID(대소문자 무시) · 삭제된 계정의 예약 ID · 이메일(소문자) 중복 — 409 CONFLICT_DUPLICATE(field) */
  private async assertUnique(tx: Tx, o: { id?: string; mail: string; exceptId?: string }): Promise<void> {
    if (o.id !== undefined) {
      if ((await tx.select({ id: U.id }).from(U).where(sql`lower(${U.id}) = ${o.id}`).limit(1)).length) throw duplicate('id');
      if ((await tx.select({ id: RID.id }).from(RID).where(sql`lower(${RID.id}) = ${o.id}`).limit(1)).length) throw duplicate('id', 'reserved_id');
    }
    const mailCond = sql`lower(${U.mail}) = ${o.mail}`;
    if ((await tx.select({ id: U.id }).from(U).where(o.exceptId ? and(mailCond, ne(U.id, o.exceptId)) : mailCond).limit(1)).length) throw duplicate('mail');
  }

  /**
   * 높은 역할 부여 · 담당 넓히기 → 관리 변경 확인 요청(org 공개 명령 createAdminRequest — 같은 트랜잭션). before = 지금 저장한 값(applyNow), after = 요청한 전체 값.
   * 확인할 기관 담당자(나 · 받는 사람 아님)가 없으면 409 no_confirmer, 그 사람의 역할 요청이 이미 대기면 409 pending_exists — 둘 다 트랜잭션 전체를 되돌린다(아무것도 저장 안 함).
   * 제목 · 영향 문구는 목업 askHigh(settings.html 551줄).
   */
  private async requestHigh(tx: Tx, actor: Actor, origin: WriteOrigin, gate: Extract<HighGate, { kind: 'confirm' }>, u: { id: string; name: string; kind: keyof typeof ACCT_KIND; until: string | null }, action: string, riskyTail = ''): Promise<PendingAdminRequestDto> {
    const { ctx } = await loadRulesCtx(tx);
    const what = [gate.roles.map((r) => ROLE_NAME[r]).join(' · '), gate.systems.length ? '담당 시스템 넓히기' : '', gate.areas.length ? '할당 업무 영역 넓히기' : ''].filter(Boolean).join(' · ');
    const { row } = await createAdminRequest(tx, ctx, actor, origin, {
      // 위험 조합 사유(F-1496)는 확인 요청 사유에도 함께 — 확인하는 기관 담당자가 본다
      kind: gate.reqKind, target: u.id, title: `역할 부여 — ${u.name}: ${what}`, why: `계정 등록 · 수정${riskyTail}`,
      impact: `${ACCT_KIND[u.kind]}${u.until ? ` · 기한 ${u.until}` : ''} · 담당 ${gate.after.systems.join(', ')}`,
      before: { ...gate.applyNow }, after: { ...gate.after }, action,
    });
    return pendingOf(row);
  }

  /**
   * 계정 사업 DB 검사(TP4102-01 · 목업 settings.html 620줄 — 고를 수 있는 사업 = 끝나지 않은 사업, 지금 연결된 사업은 그대로 둘 수 있다).
   * 사용자 쓰기 잠금(IAM_USERS_LOCK_KEY) 아래 — 사업 종료(org)도 같은 잠금을 먼저 잡으므로 검사와 저장 사이에 사업이 끝나지 않는다.
   * 없는 사업 400 VALIDATION_FORMAT(field projectId) · 끝난 사업 409 CONFLICT_STATE(detail.reason project_ended).
   */
  private async checkProject(tx: Tx, pid: string | null | undefined, cur: string | null, action: string): Promise<void> {
    if (pid === undefined || pid === null || pid === cur) return;
    const [p] = await tx.select({ endedAt: PJ.endedAt }).from(PJ).where(eq(PJ.id, pid)).for('share');
    if (!p) throw new AppError(400, 'VALIDATION_FORMAT', '없는 사업입니다 — 목록을 새로 고친 뒤 다시 고르세요', 'projectId');
    if (p.endedAt) throw fail('CONFLICT_STATE', { action }, { detail: { reason: 'project_ended' } });
  }

  /**
   * 할당 업무 영역 DB 검사(목업 settings.html 601 · 602줄 — 형식 · 업무 담당자 역할은 user-input checkState가 먼저) — 400 VALIDATION_FORMAT(field areas).
   * 새로 넣는 영역은 있고 지우지 않은 것이어야 한다(keep = 이미 할당된 영역은 지운 영역이어도 그대로 둘 수 있다 — 빼기만은 언제나 된다).
   * 모든 할당 영역의 시스템은 담당 시스템 안(‘전체’면 통과 — F7-04). 영역 id → 이름(감사 문구)을 돌려준다.
   */
  private async checkAreas(tx: Tx, s: { areas: readonly string[]; systems: readonly string[] }, keep: readonly string[] = []): Promise<Map<string, string>> {
    const ids = [...new Set([...s.areas, ...keep])];
    if (!ids.length) return new Map();
    const rows = await tx.select({ id: AREA.id, name: AREA.name, systemCode: AREA.systemCode, deletedAt: AREA.deletedAt }).from(AREA).where(inArray(AREA.id, ids));
    const byId = new Map(rows.map((r) => [r.id, r]));
    const missing = s.areas.filter((a) => !keep.includes(a) && (!byId.get(a) || byId.get(a)!.deletedAt));
    if (missing.length) throw areasError('없거나 삭제된 업무 영역입니다 — 목록을 새로 고친 뒤 다시 고르세요', { reason: 'unknown_area', areas: missing });
    if (!s.systems.includes(ALL_SYSTEMS)) {
      const out = s.areas.filter((a) => { const r = byId.get(a); return !r || !s.systems.includes(r.systemCode); });
      if (out.length) throw areasError(areasOutsideMsg(out.map((a) => byId.get(a)?.name ?? a)), { reason: 'outside_systems', areas: out });
    }
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  /** 감사 — 업무 변경과 같은 트랜잭션. 실패하면 트랜잭션 전체를 되돌리고 500 SERVER_AUDIT_FAILED(verb) */
  private async writeAudit(tx: Tx, actor: Actor, ip: string | null, act: UserAct, target: string, why: string, verb: string, diff: AuditDiff = {}): Promise<void> {
    try {
      if (diff.before === undefined && diff.after === undefined) await this.audit.write({ actorId: actor.id, actorName: actor.name, act, target, why, kind: 'admin', ip }, tx);
      else await tx.insert(AE).values({ actorId: actor.id, actorName: actor.name, act, target, why, kind: 'admin', result: 'ok', ip, before: diff.before ?? null, after: diff.after ?? null });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }
}
