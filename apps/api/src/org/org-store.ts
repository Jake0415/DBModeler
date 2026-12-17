import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { insertAudit, schema, writeNotifications, type DbTx } from '@neodb/db';
import {
  adminRequestDeadline,
  adminRequestNo,
  adminRequestTtlDays,
  kstDate,
  type Actor,
  type AdminRequestNotifyPayload,
  type AuditValues,
  type NotifyKind,
  type NotifyPrefs,
  type Role,
} from '@neodb/domain';
import {
  adminConfirmDeny,
  adminConfirmPerm,
  adminConfirmersOf,
  canConfirmAdminRequest,
  canUser,
  finishNotices,
  pendingGrantOf,
  type AdminRequestKindR,
  type AdminRequestStatusR,
  type NotifyDraft,
  type RulesCtx,
} from '@neodb/rules';
import { AppError, fail } from '../common/errors.js';
import { putOutbox } from '../common/outbox.js';

/**
 * org 공용(T-P4-102) — 관리 변경 확인 요청 만들기 · 응답 모양 · 감사 · 알림.
 * **다른 모듈(approvals 정책 저장 · catalog 시스템 저장 · iam 사용자 등록 · 수정)이 부르는 공개 명령은 createAdminRequest 하나**다(설계 §13 — org 표는 org만 쓴다).
 * 판정은 @neodb/rules org.ts(adminConfirmersOf · adminConfirmDeny · pendingGrantOf), 값 · 문구 · 기한은 @neodb/domain org.ts.
 */

export const AR = schema.adminRequests;
const U = schema.users;
const NP = schema.notifyPrefs;

/** 쓰기 요청의 출처 — 감사 IP와 요청 세션 rev(잠근 뒤 실행자 재검사) */
export interface OrgOrigin { ip: string | null; rev: number | null }

export type AdminRequestRow = typeof AR.$inferSelect;

/** 저장 응답에 더하는 칸 adminRequest(org 조각 PendingAdminRequest) */
export interface PendingAdminRequestDto { id: string; no: string; kind: 'policy_loosen' | 'role_grant' | 'role_widen'; until: string }

export interface AdminRequestDto {
  id: string; no: string; kind: AdminRequestKindR; status: AdminRequestStatusR; title: string;
  requester: string; requesterName: string; target: string | null; targetName: string | null;
  why: string; impact: string; before: Record<string, unknown>; after: Record<string, unknown>;
  createdAt: string; until: string; decidedAt: string | null; decidedBy: string | null; decidedByName: string | null; rejectWhy: string | null;
  rev: number; canConfirm: boolean; deny: 'self_request' | 'self_target' | 'no_perm' | null;
}

/** 확인 기한(일) — D-123 ⑥ 설정값(환경 변수, 기본 7일). 요청마다 until에 고정된다 */
export const ttlDays = (): number => adminRequestTtlDays(process.env.NEODB_ADMIN_REQUEST_TTL_DAYS);

/** 기한이 지난 대기 요청 — 읽을 때는 expired로 보인다(저장은 worker T-P4-303 · 처리 요청) */
export const isDue = (r: Pick<AdminRequestRow, 'status' | 'until'>, now = Date.now()): boolean => r.status === 'wait' && now >= r.until.getTime();
export const shownStatus = (r: Pick<AdminRequestRow, 'status' | 'until'>, now = Date.now()): AdminRequestStatusR => (isDue(r, now) ? 'expired' : r.status);

/**
 * 볼 수 있는가 — **목록 · 상세 공통**(TP4102-04 · org.openapi.json orgListAdminRequests 상태별 열람 규칙 · 목업 drawAR). 볼 수 없으면 상세는 404(있는지 알리지 않는다).
 * - 신청자 · 받는 사람: 언제나
 * - 대기(읽을 때 기한이 지나면 expired = 끝난 것): 내가 확인할 수 있는 것(rules canConfirmAdminRequest)
 * - 끝난 것(확인 · 거절 · 취소 · 기한 지남 · 적용 안 함): admin.confirm(기관 담당자)이면 모두 — 이름 · 부서 요청을 처리한 Admin(users)도 끝난 뒤에는 못 본다
 */
export function canSeeAdminRequest(ctx: RulesCtx, me: Actor | undefined, r: Pick<AdminRequestRow, 'kind' | 'requester' | 'target' | 'status' | 'until'>, now = Date.now()): boolean {
  if (!me) return false;
  if (r.requester === me.id || r.target === me.id) return true;
  const status = shownStatus(r, now);
  if (status === 'wait') return canConfirmAdminRequest(ctx, me, { kind: r.kind, status, requester: r.requester, target: r.target });
  return canUser(ctx, me, 'admin.confirm');
}

/**
 * 처리(확인 · 거절 · 취소)할 요청에 닿는가 — 신청자 · 받는 사람 · 그 종류를 확인하는 권한(정책 · 역할 = admin.confirm, 이름 · 부서 = users — rules adminConfirmPerm).
 * 닿지 않으면 404. 닿으면 처리 판정(끝남 · 기한 409 → rev 409 → 신청자 · 받는 사람 · 권한 403)이 이유를 알려 준다 — 열람(canSeeAdminRequest)보다 넓다:
 * 확인 권한자가 동시에 처리해 끝난 요청에 다시 누르면 404가 아니라 409 already_decided를 받아야 화면이 목록을 새로 고친다.
 */
export function canReachAdminRequest(ctx: RulesCtx, me: Actor | undefined, r: Pick<AdminRequestRow, 'kind' | 'requester' | 'target'>): boolean {
  if (!me) return false;
  return r.requester === me.id || r.target === me.id || canUser(ctx, me, adminConfirmPerm(r.kind));
}

/**
 * 예전(0047 전 — F-1599 제약 완화 전)에 사유 없이 거절한 역할 변경 요청의 저장용 reject_why. 지금은 저장하지 않고 null로 둔다(T-P6-202) —
 * 남아 있는 옛 행만 읽을 때 빈 글로 바꾼다(TP5002-07: 응답 · 목록 · 상세의 rejectWhy는 빈 글, 감사 why · 알림에도 넣지 않는다).
 */
export const ROLE_CHANGE_REJECT_NO_WHY = '(사유 없음)';
/** 응답에 싣는 거절 사유 — 역할 변경 요청을 사유 없이 거절했으면(null · 옛 저장용 라벨) 빈 글(계약 RoleChangeRejectBody) */
export const publicRejectWhy = (r: Pick<AdminRequestRow, 'kind' | 'rejectWhy'> & { status?: AdminRequestRow['status'] }): string | null =>
  r.kind === 'role_change' && (r.rejectWhy === ROLE_CHANGE_REJECT_NO_WHY || (r.rejectWhy === null && r.status === 'no')) ? '' : r.rejectWhy;

export function toAdminRequestDto(r: AdminRequestRow, names: ReadonlyMap<string, string>, ctx: RulesCtx, me: Actor | undefined, now = Date.now()): AdminRequestDto {
  const status = shownStatus(r, now);
  const who = { kind: r.kind, status, requester: r.requester, target: r.target };
  return {
    id: r.id, no: r.no, kind: r.kind, status, title: r.title,
    requester: r.requester, requesterName: names.get(r.requester) ?? r.requester,
    target: r.target, targetName: r.target === null ? null : (names.get(r.target) ?? r.target),
    why: r.why, impact: r.impact, before: r.before, after: r.after,
    createdAt: r.createdAt.toISOString(), until: r.until.toISOString(),
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null, decidedBy: r.decidedBy, decidedByName: r.decidedBy ? (names.get(r.decidedBy) ?? r.decidedBy) : null,
    rejectWhy: publicRejectWhy(r), rev: r.rev,
    canConfirm: canConfirmAdminRequest(ctx, me, who),
    deny: status === 'wait' ? adminConfirmDeny(ctx, me, who) : null,
  };
}

/** 사람 이름(지운 계정은 id 그대로) */
export async function namesOf(q: Pick<DbTx, 'select'>, ids: Iterable<string | null>): Promise<Map<string, string>> {
  const list = [...new Set([...ids].filter((x): x is string => !!x))];
  if (!list.length) return new Map();
  return new Map((await q.select({ id: U.id, name: U.name }).from(U).where(inArray(U.id, list))).map((u) => [u.id, u.name]));
}

/** 감사 — 업무 변경과 같은 트랜잭션(관리 구분). 실패하면 전부 되돌리고 500 SERVER_AUDIT_FAILED */
export async function orgAudit(tx: DbTx, actor: Pick<Actor, 'id' | 'name'>, origin: Pick<OrgOrigin, 'ip'>, a: { act: string; target: string; why: string; sysCode?: string | null; before?: AuditValues | null; after?: AuditValues | null }, verb: string): Promise<void> {
  try {
    await insertAudit(tx, { actor: { id: actor.id, name: actor.name }, ip: origin.ip, kind: 'admin', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode ?? null, before: a.before ?? null, after: a.after ?? null });
  } catch {
    throw fail('SERVER_AUDIT_FAILED', { verb });
  }
}

/** 알림(앱 안 — 받는 사람의 알림 설정을 따른다). 대상은 자기 계정 알림(own — 열람 판정 없음) */
export async function orgNotify(tx: DbTx, ctx: RulesCtx, bizKey: string, to: readonly string[], kind: NotifyKind, title: string, body: string, href: string): Promise<void> {
  const ids = [...new Set(to)].sort();
  if (!ids.length) return;
  const prefs = new Map((await tx.select({ id: NP.userId, appOff: NP.appOff, mailOff: NP.mailOff }).from(NP).where(inArray(NP.userId, ids)))
    .map((x) => [x.id, { appOff: x.appOff as NotifyPrefs['appOff'], mailOff: x.mailOff as NotifyPrefs['mailOff'] }]));
  const draft: NotifyDraft = { to: ids, kind, target: { t: 'own' }, title: title.slice(0, 300), body: body.slice(0, 1000), href };
  await writeNotifications(tx, finishNotices(ctx, [draft], bizKey, prefs));
}

/**
 * 알릴 기관 담당자(목업 ownersActive().filter(x => x.id !== ME.id)) — 결재 정책을 확인할 수 있는 사람(권한표 admin.confirm)과 같다:
 * 사용 중 · 기한 안 · 임시 비밀번호 아님 · 나 아님. 사람 고르기는 rules(adminConfirmersOf) 한 곳
 */
export const ownersToTell = (ctx: RulesCtx, meId: string): string[] =>
  adminConfirmersOf(ctx, { kind: 'policy_loosen', status: 'wait', requester: meId, target: null }).map((u) => u.id);

/** 결재 정책이 바로 바뀜(결재선 · 자기 승인 · 시스템 모델 확정 최종 승인) → 다른 기관 담당자에게 알림(BH-settings-039 · 목업 settings.html 501) */
export async function notifyPolicyChanged(tx: DbTx, ctx: RulesCtx, meId: string, bizKey: string, changes: readonly string[]): Promise<void> {
  if (!changes.length) return;
  await orgNotify(tx, ctx, bizKey, ownersToTell(ctx, meId), 'sys', '결재 정책이 바뀌었습니다', changes.join(' · '), '/audit');
}

/** 화면 경로(목업 approvals.html?box=confirm&ar=…) */
export const adminRequestHref = (no: string): string => `/approvals?box=confirm&ar=${encodeURIComponent(no)}`;

/**
 * 시스템 영구 삭제 → 그 시스템을 대상으로 한 대기 중 결재 정책 요청(모델 확정 최종 승인 끄기 — after.finalModel에 코드가 있음)을
 * **영구 삭제 트랜잭션 안에서** 시작 값 바뀜(stale)으로 확정한다(TP4105b-R01 · 목업 settings.html 312줄 ‘같은 코드로 새 시스템을 등록하면 옛 시스템과는 다른 시스템’).
 * 같은 코드로 다시 등록해도 옛 요청은 이미 끝났으므로 새 시스템에 걸리지 않는다 — 생성 시각을 비교하지 않는다(DB · API 시계 차이 · 밀리초 절사와 무관).
 * 확인 경로와 같은 감사 동작(‘관리 변경 적용 안 함 — 값이 바뀜’ · 행위자 없음 = 시스템) + 신청자 알림(업무 키 admin-req:<id>:stale)을 한 번 남긴다.
 * 단, 확인 기한이 이미 지난 대기 요청(정기 작업이 아직 돌지 않음)은 stale이 아니라 expireAdminRequestRow — 기존 자동 취소와 같은 상태 · 감사 · 알림(TP4105b-R201 · T-P4-102 ③).
 * 반환 = 끝낸 요청 수(stale + expired).
 * 잠금 순서: 부르는 쪽이 catalog.systems 전역 잠금 → 시스템 행을 잡은 뒤 — 정책 요청 확인(lockPolicy: appr:policy → catalog.systems → 요청 행)과 엇갈리지 않는다.
 */
export async function staleSystemPolicyRequests(tx: DbTx, ctx: RulesCtx, code: string, now: Date = new Date()): Promise<number> {
  const rows = await tx.select().from(AR)
    .where(and(eq(AR.kind, 'policy_loosen'), eq(AR.status, 'wait'), sql`(${AR.after} -> 'finalModel') ? ${code}`))
    .orderBy(AR.id).for('update');
  let n = 0;
  for (const r of rows) {
    // TP4105b-R201 — 기한이 지난 대기 요청(정기 작업 전)은 stale이 아니라 기존 expired 처리(자동 취소 감사 · 알림 — worker와 같은 모양 · wait일 때만이라 중복 없음)
    if (isDue(r, now.getTime())) {
      if (await expireAdminRequestRow(tx, ctx, r, now)) n++;
      continue;
    }
    const [row] = await tx.update(AR).set({ status: 'stale', decidedAt: now, decidedBy: null, rev: r.rev + 1 }).where(and(eq(AR.id, r.id), eq(AR.status, 'wait'))).returning({ id: AR.id });
    if (!row) continue;
    n++;
    try {
      await insertAudit(tx, {
        actor: null, kind: 'admin', act: '관리 변경 적용 안 함 — 값이 바뀜', target: r.title, why: `${r.no} · 시스템 ${code} 영구 삭제`,
        before: { status: 'wait' }, after: { status: 'stale' },
      });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb: '영구 삭제하' });
    }
    await orgNotify(tx, { ...ctx, today: kstDate(now) }, `admin-req:${r.id}:stale`, [r.requester], 'res', `${r.no} 적용 안 함 — 값이 바뀜`, r.title, adminRequestHref(r.no));
  }
  return n;
}

/** 관리 변경 요청 자동 취소 감사 동작 이름 — worker jobs/expiry.ts ADMIN_REQUEST_EXPIRED_AUDIT_ACT와 같은 문자열 */
export const ADMIN_REQUEST_EXPIRED_AUDIT_ACT = '관리 변경 확인 자동 취소';

/**
 * 확인 기한이 지난 대기 요청 → expired 확정(TP4303-03 · 설계 §13.5) — **어느 길(api 늦은 만료 · worker 정기 작업)이 먼저 확정하든** 같은 트랜잭션에서
 * 감사 ‘관리 변경 확인 자동 취소’(시스템 — 행위자 없음) + 신청자 알림(업무 키 admin-req:<id>:expired)을 한 번 남긴다. worker expireAdminRequests와 같은 감사 · 알림 모양
 * (앱끼리 가져올 수 없음). 상태 갱신은 wait일 때만 — 이미 끝났으면 null(아무것도 남기지 않음 · 정기 작업은 wait만 보므로 다시 남기지 않는다). r은 잠근 행.
 */
export async function expireAdminRequestRow(tx: DbTx, ctx: RulesCtx, r: AdminRequestRow, now: Date = new Date()): Promise<AdminRequestRow | null> {
  const [row] = await tx.update(AR).set({ status: 'expired', decidedAt: now, decidedBy: null, rev: r.rev + 1 }).where(and(eq(AR.id, r.id), eq(AR.status, 'wait'))).returning();
  if (!row) return null;
  try {
    await insertAudit(tx, {
      actor: null, kind: 'admin', act: ADMIN_REQUEST_EXPIRED_AUDIT_ACT, target: `${r.no} ${r.title}`, why: `확인 기한(${r.until.toISOString()})까지 확인되지 않음`,
      before: { status: 'wait' }, after: { status: 'expired' },
    });
  } catch {
    throw fail('SERVER_AUDIT_FAILED', { verb: '관리 변경 요청을 자동 취소' });
  }
  // 신청자 자격(사용 기한)은 확정 시각의 KST 날짜(TP4303-R02) — worker expireAdminRequests(loadNotifyCtx · finishNotices)와 같은 domain kstDate 한 곳.
  // 서버 날짜(todayStr)를 쓰면 UTC 서버의 KST 자정 직후에 어느 길이 먼저 확정했는지에 따라 알림 저장이 달라진다
  await orgNotify(tx, { ...ctx, today: kstDate(now) }, `admin-req:${r.id}:expired`, [r.requester], 'res', `${r.no} 자동 취소 — 확인 기한 지남`, r.title, adminRequestHref(r.no));
  return row;
}

export function uniqueViolation(e: unknown): string | null {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    const o = c as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (o.code === '23505') return typeof o.constraint === 'string' ? o.constraint : '';
    c = o.cause;
  }
  return null;
}

/** 409 CONFLICT_STATE(detail.reason — domain ADMIN_REQUEST_CONFLICTS · PROJECT_CLOSE_CONFLICTS) */
export const orgConflict = (reason: string, action: string, extra: Record<string, unknown> = {}): AppError => fail('CONFLICT_STATE', { action }, { detail: { reason, ...extra } });

/** domain 입력 검사 결과의 문구를 그대로(400) */
export const orgBad = (f: { code: 'VALIDATION_REQUIRED_INPUT' | 'VALIDATION_REQUIRED_SELECT' | 'VALIDATION_FORMAT' | 'VALIDATION_MALFORMED'; message: string; field?: string }): AppError =>
  new AppError(400, f.code, f.message, f.field);

/** 이름 · 부서 수정 글(목업 profReqText) — 바뀐 칸만 */
export function profileText(b: { name: string; org: string }, a: { name: string; org: string }): string {
  return [b.name !== a.name ? `이름 ${b.name} → ${a.name}` : '', b.org !== a.org ? `부서 ${b.org || '(없음)'} → ${a.org}` : ''].filter(Boolean).join(' · ');
}

/**
 * 관리 변경 확인 요청을 만들 때의 감사 act · 대상 · 사유 — 종류 → 문구 표는 여기 한 곳(결정 쪽은 admin-requests.service adminDecisionAudit).
 * - profile: 목업 mypage.html 204줄 · org-contract orgCreateMyProfileRequest ‘이름 · 부서 수정 요청’, 대상 ‘지금 이름 (id)’, 사유 ‘바뀐 칸 · 신청 사유’.
 * - role_change: org-contract orgCreateMyRoleRequest ‘역할 · 담당 변경 요청’, 대상 = 제목, 사유 = 요청 번호 · 신청 사유(결정 감사와 같은 모양).
 * - 그 밖(정책 느슨해짐 · 역할 부여 · 담당 넓히기): ‘관리 변경 확인 요청’, 대상 ‘요청 번호 제목’, 사유 그대로.
 */
export function adminRequestAudit(r: { kind: string; no: string; title: string; target: string | null; why: string | null; before: unknown; after: unknown }): { act: string; target: string; why: string } {
  if (r.kind === 'profile') {
    const b = r.before as { name: string; org: string };
    return { act: '이름 · 부서 수정 요청', target: `${b.name} (${r.target})`, why: [profileText(b, r.after as { name: string; org: string }), r.why].filter(Boolean).join(' · ') };
  }
  if (r.kind === 'role_change') return { act: '역할 · 담당 변경 요청', target: r.title, why: [r.no, r.why].filter(Boolean).join(' · ') };
  return { act: '관리 변경 확인 요청', target: `${r.no} ${r.title}`, why: r.why ?? '' };
}

/**
 * 관리 변경 확인 요청 만들기(공개 명령 — 호출자의 트랜잭션 안에서, 대상 잠금 뒤).
 * - 확인할 사람(rules adminConfirmersOf — 신청자 · 받는 사람 아닌 확인 권한자)이 없으면: 정책 · 역할은 409 no_confirmer(호출자 트랜잭션이 되돌린다), 이름 · 부서는 만든다.
 * - 같은 대상의 대기 요청이 있으면 409 pending_exists(역할 · 이름 · 부서 = 부분 유일 색인, 정책 = 같은 칸).
 * - 감사(종류별 문구 — adminRequestAudit) + 확인할 사람에게 알림(정책 · 역할 appr, 이름 · 부서 sys).
 */
export async function createAdminRequest(tx: DbTx, ctx: RulesCtx, me: Actor, origin: Pick<OrgOrigin, 'ip'>, input: {
  kind: AdminRequestKindR; target: string | null; title: string; why: string; impact?: string; before: Record<string, unknown>; after: Record<string, unknown>;
  action: string;
  /** 알림 제목 · 본문 · 경로를 바꿀 때(이름 · 부서 수정 — 목업 mypage) */
  notice?: { title: string; body: string; href: string };
}): Promise<{ row: AdminRequestRow; confirmers: number }> {
  const who = { kind: input.kind, status: 'wait' as const, requester: me.id, target: input.target };
  const confirmers = adminConfirmersOf(ctx, who).map((u) => u.id);
  // 이름 · 부서 수정 · 역할 · 시스템 변경 요청(role_change — 본인 요청, T-P4-202)은 확인할 사람이 0명이어도 남긴다(응답 confirmers 0 — 화면 경고)
  if (!confirmers.length && input.kind !== 'profile' && input.kind !== 'role_change') throw orgConflict('no_confirmer', input.action);
  if (input.kind === 'policy_loosen') {
    // 같은 칸(사전 최종 승인 · 자기 승인 · 시스템별 모델 확정 최종 승인) 대기 요청이 있으면 409 pending_exists
    const keysOf = (v: Record<string, unknown>) => [
      ...['finalDict', 'selfAppr'].filter((k) => v[k] !== undefined),
      ...Object.keys((v.finalModel as Record<string, unknown> | undefined) ?? {}).map((s) => `finalModel:${s}`),
    ];
    const mine = keysOf(input.after);
    const open = await tx.select({ after: AR.after, until: AR.until, status: AR.status }).from(AR).where(and(eq(AR.kind, 'policy_loosen'), eq(AR.status, 'wait')));
    if (open.some((o) => !isDue(o) && keysOf(o.after).some((k) => mine.includes(k)))) throw orgConflict('pending_exists', input.action);
  }
  const [seq] = ((await tx.execute(sql`select nextval('org.admin_request_seq')::text as n`)) as unknown as { rows: Array<{ n: string }> }).rows;
  const now = new Date();
  const until = new Date(adminRequestDeadline(now.toISOString(), ttlDays()));
  let row: AdminRequestRow;
  try {
    [row] = await tx.insert(AR).values({
      no: adminRequestNo(Number(seq!.n)), kind: input.kind, requester: me.id, target: input.target, title: input.title.slice(0, 300), why: input.why,
      impact: input.impact ?? '', before: input.before, after: input.after, createdAt: now, until,
    }).returning() as [AdminRequestRow];
  } catch (e) {
    const c = uniqueViolation(e);
    if (c === 'admin_requests_role_open_uq' || c === 'admin_requests_profile_open_uq' || c === 'admin_requests_rolechg_open_uq') throw orgConflict('pending_exists', input.action);
    throw e;
  }
  await orgAudit(tx, me, origin, { ...adminRequestAudit(row), before: input.before as AuditValues, after: input.after as AuditValues }, input.action);
  const n = input.notice ?? { title: `${row.no} 확인 요청 — ${row.title}`, body: `${me.name} · ${row.why}`, href: adminRequestHref(row.no) };
  await orgNotify(tx, ctx, `admin-req:${row.id}:wait`, confirmers, input.kind === 'profile' || input.kind === 'role_change' ? 'sys' : 'appr', n.title, n.body, n.href);
  // 확인 요청 메일(N-07 · T-P4-303) — worker가 받는 사람(rules adminConfirmersOf)을 다시 정해 notify.mails에 넣는다(메일이 꺼져 있으면 넣지 않는다)
  const mail: AdminRequestNotifyPayload = { requestId: row.id, no: row.no, kind: row.kind, requester: me.id, title: row.title };
  await putOutbox(tx, { bizKey: `org:admin_request:${row.id}:wait`, topic: 'org.admin_request', payload: { ...mail } });
  return { row, confirmers: confirmers.length };
}

export const pendingOf = (r: AdminRequestRow): PendingAdminRequestDto => ({ id: r.id, no: r.no, kind: r.kind as PendingAdminRequestDto['kind'], until: r.until.toISOString() });

/**
 * 계정마다 확인 대기 상태(계정 목록 · 패널 배지 — 결재 판정에는 쓰지 않는다, rules pendingGrantOf).
 * roles = 확인 대기 중인 높은 역할, wait = 기한 안의 대기 역할 부여 · 담당 넓히기 요청이 있는가(D-141 — 요청 ID · 내용 · 신청자는 싣지 않는다.
 * 요청 열람 범위(canSeeAdminRequest)와 상관없이 사용자 목록을 보는 Admin 누구에게나 ‘확인 대기’ 배지 · 칩이 보이게, TP4104-04)
 */
export async function pendingRolesOf(q: Pick<DbTx, 'select'>, users: ReadonlyArray<{ id: string; roles: readonly Role[] }>): Promise<Map<string, { roles: Role[]; wait: boolean }>> {
  const out = new Map<string, { roles: Role[]; wait: boolean }>(users.map((u) => [u.id, { roles: [], wait: false }]));
  if (!users.length) return out;
  const rows = await q.select({ kind: AR.kind, status: AR.status, target: AR.target, after: AR.after, until: AR.until }).from(AR)
    .where(and(eq(AR.status, 'wait'), inArray(AR.kind, ['role_grant', 'role_widen']), inArray(AR.target, users.map((u) => u.id)))).orderBy(desc(AR.createdAt));
  const live = rows.filter((r) => !isDue(r));
  for (const u of users) out.set(u.id, { roles: pendingGrantOf(live, u.id, u.roles), wait: live.some((r) => r.target === u.id) });
  return out;
}
