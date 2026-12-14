import { Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { schema, type DbTx } from '@neodb/db';
import { ACCT_KIND, APPR_REVIEW_STEPS, ROLE_NAME, parseOrgInfo, parseProjectCreate, projectNo, type Actor, type ApprovalDoc, type Role } from '@neodb/domain';
import { bizIds, canUser, canUserAct, daIds, isProjectHeir, permOf, projectClosePlan, projectPeriodFollowers, type PermId, type ProjectUserR, type RulesCtx } from '@neodb/rules';
import { histAt, loadHist, loadRulesCtx, toApprovalDoc, DOC_COLS, type DocRow } from '../approvals/approvals.sql.js';
import { isDeadlock } from '../approvals/undo.js';
import { SessionService, todayStr } from '../auth/session.service.js';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { lockUsers } from './admin-requests.service.js';
import { pageCursor, parseBoolQuery, parsePage, parseProjectClose, parseProjectUpdate, parseRev } from './org-input.js';
import { orgAudit, orgBad, orgConflict, orgNotify, type OrgOrigin } from './org-store.js';

const INFO = schema.orgInfo, PJ = schema.projects, U = schema.users, SYS = schema.systems, D = schema.documents, H = schema.docHistory, AREA = schema.areas, DB_ = schema.dictBatches;
type Q = Db | DbTx;

export interface ProjectDto {
  id: string; name: string; vendor: string; kind: 'out' | 'aud'; from: string; to: string; systems: string[];
  endedAt: string | null; endWhy: string | null; accounts: number; rev: number;
}
export interface PersonRef { id: string; name: string; kind: 'in' | 'out' | 'aud'; roles: Role[] }

const OPEN_BATCH = ['reading', 'ready'] as const;

/**
 * 기관 정보 · 사업 · 사업 종료(T-P4-102 — N-03 · R-10 · S-12).
 * 사업 종료는 **한 트랜잭션**: 사용자 잠금 · 사업 행 잠금 → 실행자 재검사(users + settings) → rules projectClosePlan → 진행 중 신청 · 업무 영역 · 엑셀 묶음을 인수자에게
 * → 고른 계정 중지 + sess_rev → 내부 계정 · 나는 사업 연결만 풂 → 사업 끝 → 감사 · 인수자 알림. 막히면 아무것도 바꾸지 않고 409. 재실행은 Idempotency-Key(인터셉터).
 */
@Injectable()
export class OrgService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly sessions: SessionService,
  ) {}

  /** 실행자를 DB에서 다시 — all = 모두 있어야(사업 종료 users + settings), 아니면 하나 이상. origin null = 읽기 */
  private async fresh(q: Q, actor: Actor, origin: OrgOrigin | null, pids: readonly PermId[], all: boolean, action: string) {
    if (origin) await q.select({ id: U.id }).from(U).where(eq(U.id, actor.id)).for('share');
    const { ctx, users } = await loadRulesCtx(q);
    const me = users.get(actor.id);
    if (!me || (origin && (origin.rev === null || me.sessRev !== origin.rev))) throw fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
    const ok = all ? pids.every((p) => canUser(ctx, me, p)) : pids.some((p) => canUser(ctx, me, p));
    if (!ok) {
      if (origin) throw fail('FORBIDDEN_STALE_PERMISSION');
      const who = [...new Set(pids.flatMap((p) => permOf(p).roles))].filter((r) => r !== '*').map((r) => ROLE_NAME[r as Role]).join(' · ');
      throw fail('FORBIDDEN', { roles: who, action });
    }
    return { ctx, me: me as Actor, users };
  }

  // ---- 기관 정보

  private async readInfo(q: Q) {
    const [r] = await q.select().from(INFO).where(eq(INFO.id, 1));
    return r
      ? { name: r.name, dictName: r.dictName, rev: r.rev, updatedAt: r.updatedAt.toISOString(), updatedBy: r.updatedBy }
      : { name: '', dictName: '', rev: 0, updatedAt: null, updatedBy: null };
  }

  async getInfo(actor: Actor) {
    await this.fresh(this.db, actor, null, ['dict.view'], false, '기관 정보를 보');
    return this.readInfo(this.db);
  }

  async updateInfo(actor: Actor, ifMatch: string | undefined, body: unknown, origin: OrgOrigin) {
    const rev = parseRev(ifMatch, 0);
    const p = parseOrgInfo(body);
    if (!p.ok) throw orgBad(p);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('org.info'))`);
      const { me } = await this.fresh(tx, actor, origin, ['settings'], false, '기관 정보를 저장');
      const cur = await this.readInfo(tx);
      if (cur.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: cur.rev } });
      if (cur.name === p.value.name && cur.dictName === p.value.dictName) return cur;
      if (cur.rev === 0) await tx.insert(INFO).values({ id: 1, name: p.value.name, dictName: p.value.dictName, rev: 1, updatedBy: me.id });
      else await tx.update(INFO).set({ name: p.value.name, dictName: p.value.dictName, rev: cur.rev + 1, updatedAt: new Date(), updatedBy: me.id }).where(eq(INFO.id, 1));
      await orgAudit(tx, me, origin, {
        act: '설정 변경 — 기관 정보', target: '기관 정보', why: `${cur.name || '(없음)'} → ${p.value.name} · 사전 ${cur.dictName || '(없음)'} → ${p.value.dictName}`,
        before: { name: cur.name, dictName: cur.dictName }, after: { ...p.value },
      }, '기관 정보를 저장하');
      return this.readInfo(tx);
    });
  }

  // ---- 사업

  private async projectDtos(q: Q, rows: ReadonlyArray<typeof PJ.$inferSelect>): Promise<ProjectDto[]> {
    const ids = rows.map((r) => r.id);
    const cnt = new Map(ids.length
      ? (await q.select({ p: U.projectId, n: sql<number>`count(*)::int` }).from(U).where(and(inArray(U.projectId, ids), ne(U.status, 'stopped'))).groupBy(U.projectId)).map((x) => [x.p!, x.n])
      : []);
    return rows.map((r) => ({
      id: r.id, name: r.name, vendor: r.vendor, kind: r.kind, from: r.dateFrom, to: r.dateTo, systems: [...r.systems],
      endedAt: r.endedAt, endWhy: r.endWhy, accounts: cnt.get(r.id) ?? 0, rev: r.rev,
    }));
  }

  async listProjects(actor: Actor, raw: Record<string, unknown>) {
    const ended = parseBoolQuery(raw.ended, 'ended', true);
    const { limit, offset } = parsePage(raw);
    await this.fresh(this.db, actor, null, ['settings', 'users'], false, '사업 목록을 보');
    const rows = await this.db.select().from(PJ).where(ended ? undefined : isNull(PJ.endedAt)).orderBy(asc(PJ.id)).limit(limit + 1).offset(offset);
    return { items: await this.projectDtos(this.db, rows.slice(0, limit)), nextCursor: rows.length > limit ? pageCursor(offset + limit) : null };
  }

  async createProject(actor: Actor, body: unknown, origin: OrgOrigin): Promise<ProjectDto> {
    const p = parseProjectCreate(body);
    if (!p.ok) throw orgBad(p);
    const v = p.value;
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('org.projects'))`);
      const { me } = await this.fresh(tx, actor, origin, ['settings'], false, '사업을 등록');
      const live = new Set((await tx.select({ c: SYS.code }).from(SYS).where(and(inArray(SYS.code, v.systems), isNull(SYS.deletedAt)))).map((x) => x.c));
      if (v.systems.some((s) => !live.has(s))) throw new AppError(400, 'VALIDATION_FORMAT', '없는 시스템이 있습니다 — 목록을 새로 고친 뒤 다시 고르세요', 'systems');
      const nums = (await tx.select({ id: PJ.id }).from(PJ)).map((x) => /^PJ-(\d+)$/.exec(x.id)).filter(Boolean).map((m) => Number(m![1]));
      const id = projectNo((nums.length ? Math.max(...nums) : 0) + 1);
      const [row] = await tx.insert(PJ).values({ id, name: v.name, vendor: v.vendor, kind: v.kind, dateFrom: v.from, dateTo: v.to, systems: v.systems, createdBy: me.id }).returning();
      await orgAudit(tx, me, origin, { act: '사업 등록', target: `${v.name} (${id})`, why: [ACCT_KIND[v.kind], `${v.from} ~ ${v.to}`, v.vendor].filter(Boolean).join(' · '), after: { id, ...v } }, '사업을 등록하');
      return (await this.projectDtos(tx, [row!]))[0]!;
    });
  }

  private async lockProject(tx: DbTx, id: string) {
    const [p] = await tx.select().from(PJ).where(eq(PJ.id, id)).for('update');
    return p;
  }

  async updateProject(actor: Actor, id: string, ifMatch: string | undefined, body: unknown, origin: OrgOrigin) {
    const rev = parseRev(ifMatch);
    const { to } = parseProjectUpdate(body);
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const { me } = await this.fresh(tx, actor, origin, ['settings'], false, '사업 기간을 바꾸');
      const p = await this.lockProject(tx, id);
      if (!p) throw fail('NOT_FOUND');
      if (p.endedAt) throw orgConflict('project_ended', '사업 기간을 바꾸');
      if (p.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: p.rev } });
      if (to < p.dateFrom) throw new AppError(400, 'VALIDATION_FORMAT', '종료일을 바꾸지 않았습니다. 종료일이 시작일보다 앞섭니다. 시작일 뒤 날짜를 고르세요', 'to');
      if (to === p.dateTo) return { project: (await this.projectDtos(tx, [p]))[0]!, usersUpdated: 0 };
      // 같은 종료일이던 외주 · 감리 계정 기한도 함께(목업 UI-10)
      const moved = await tx.update(U).set({ until: to }).where(and(eq(U.projectId, p.id), inArray(U.kind, ['out', 'aud']), eq(U.until, p.dateTo))).returning({ id: U.id });
      const [row] = await tx.update(PJ).set({ dateTo: to, rev: p.rev + 1 }).where(eq(PJ.id, p.id)).returning();
      await orgAudit(tx, me, origin, {
        act: '사업 기간 변경', target: `${p.name} (${p.id})`, why: `종료 ${p.dateTo} → ${to} · 계정 기한 ${moved.length}명 함께`,
        before: { to: p.dateTo }, after: { to, users: moved.map((m) => m.id) },
      }, '사업 기간을 바꾸');
      return { project: (await this.projectDtos(tx, [row!]))[0]!, usersUpdated: moved.length };
    });
  }

  // ---- 사업 기간 변경 미리보기(F-1365 · T-P4-202)

  /** 종료일을 바꾸면 사용 기한이 함께 바뀔 계정 수 — updateProject와 같은 조건(rules projectPeriodFollowers — 이 사업 · 외주 · 감리 · 기한 = 지금 종료일, 중지 포함). 읽기만 */
  async periodPlan(actor: Actor, id: string) {
    await this.fresh(this.db, actor, null, ['settings'], false, '사업 기간을 바꾸');
    const [p] = await this.db.select().from(PJ).where(eq(PJ.id, id));
    if (!p) throw fail('NOT_FOUND');
    const rows = await this.db.select({ id: U.id, projectId: U.projectId, kind: U.kind, until: U.until }).from(U).where(eq(U.projectId, p.id));
    const follow = projectPeriodFollowers(rows.map((u) => ({ ...u, until: u.until ?? null })), { id: p.id, to: p.dateTo });
    return { project: p.id, rev: p.rev, to: p.dateTo, usersFollow: follow.length };
  }

  // ---- 사업 종료

  /** 판정 입력 — 사업 계정 · 진행 중 신청 · 업무 영역 · 끝나지 않은 엑셀 묶음(이 사업 사람이 가진 것) */
  private async closeInputs(q: Q, ctx: RulesCtx, users: ReadonlyMap<string, Actor>, p: typeof PJ.$inferSelect) {
    const pidRows = await q.select({ id: U.id, projectId: U.projectId }).from(U);
    const pidOf = new Map(pidRows.map((r) => [r.id, r.projectId]));
    const all: ProjectUserR[] = [...users.values()].map((u) => ({ ...u, projectId: pidOf.get(u.id) ?? null }));
    const mine = all.filter((u) => u.projectId === p.id).map((u) => u.id);
    const docRows = mine.length ? await q.select(DOC_COLS).from(D).where(and(inArray(D.step, [...APPR_REVIEW_STEPS]), inArray(D.req, mine))).orderBy(asc(D.id)) : [];
    const hist = await loadHist(q, docRows.map((d) => d.id));
    const docs = docRows.map((d) => ({ row: d as DocRow, doc: toApprovalDoc(d as DocRow, hist.get(d.id) ?? []) }));
    const areas = mine.length ? await q.select({ id: AREA.id, name: AREA.name, owner: AREA.owner }).from(AREA).where(and(inArray(AREA.owner, mine), isNull(AREA.deletedAt))).orderBy(asc(AREA.name)) : [];
    const batches = mine.length ? await q.select({ id: DB_.id, file: DB_.fileName, by: DB_.by }).from(DB_).where(and(inArray(DB_.by, mine), inArray(DB_.status, [...OPEN_BATCH]))).orderBy(asc(DB_.no)) : [];
    return { all, docs, areas: areas.map((a) => ({ id: a.id, name: a.name, owner: a.owner! })), batches };
  }

  /**
   * 인수자가 넘겨받을 신청의 결재선에서 처리할 수 있는가(CI-14 — 직무 분리 · org.openapi.json orgCloseProject heirInLine): 지금 단계를 처리할 수 있음 ·
   * DA · 업무 검토 단계 승인자(rules daIds · bizIds — 실제 승인자와 대리였다면 원 담당자 forId 모두, TP4102-03) · 그 밖에 이력에 처리한 사람으로 남은 사람.
   */
  private heirInLine(ctx: RulesCtx, heir: Actor | undefined, d: ApprovalDoc): boolean {
    if (!heir) return false;
    return canUserAct(ctx, heir, d, d.step) || daIds(d).includes(heir.id) || bizIds(d).includes(heir.id) || (d.hist ?? []).some((h) => h.whoId === heir.id);
  }

  /**
   * 사업 종료 잠금(TP4102-02) — 결재 쓰기 경로와 같은 순서: **결재 문서 행(FOR UPDATE) → 사용자 행**(결재는 ④ 문서 행 → 실행자 사용자 행 FOR SHARE, approvals.service 머리말).
   * 대상 = 이 사업의 사용 중 외주 · 감리 계정(나 아님 — 중지할 수 있는 계정, rules projectClosePlan stop의 바깥 범위). 사용자 쓰기(IAM 잠금)는 이미 잡았으므로 대상 목록은 바뀌지 않는다.
   * ① 대상이 신청한 진행 중 문서를 id 순으로 잠근다 → ② 대상 계정 행을 id 순으로 잠근다(새 신청 · 재신청은 신청자 행 FOR SHARE를 쥔 채 커밋하므로, 이 잠금을 얻으면 그 전 신청은 모두 커밋됐고
   * 뒤 신청은 우리가 커밋한 뒤 재검사에서 막힌다) → ③ 그 사이 커밋된 새 신청 문서를 잠근다(드문 경우 — 순서 밖이라 교착이면 409, close가 되돌린다).
   * 대상 · 상태 판정은 이 뒤에 다시 읽은 값으로(closeInputs) — 잠그기 전에 결재가 끝난 문서는 빠지고, 끝나지 않은 문서는 잠겨 있다.
   */
  private async lockCloseTargets(tx: DbTx, p: typeof PJ.$inferSelect, meId: string): Promise<void> {
    const cand = (await tx.select({ id: U.id }).from(U)
      .where(and(eq(U.projectId, p.id), ne(U.status, 'stopped'), inArray(U.kind, ['out', 'aud']), ne(U.id, meId))).orderBy(asc(U.id))).map((x) => x.id);
    if (!cand.length) return;
    const lockDocs = () => tx.select({ id: D.id }).from(D).where(and(inArray(D.step, [...APPR_REVIEW_STEPS]), inArray(D.req, cand))).orderBy(asc(D.id)).for('update');
    await lockDocs();
    await tx.select({ id: U.id }).from(U).where(inArray(U.id, cand)).orderBy(asc(U.id)).for('update');
    await lockDocs();
  }

  async closePlan(actor: Actor, id: string) {
    const { ctx, me, users } = await this.fresh(this.db, actor, null, ['users', 'settings'], true, '사업을 종료');
    const [p] = await this.db.select().from(PJ).where(eq(PJ.id, id));
    if (!p) throw fail('NOT_FOUND');
    const i = await this.closeInputs(this.db, ctx, users, p);
    const ref = (u: Actor): PersonRef => ({ id: u.id, name: u.name, kind: u.kind ?? 'in', roles: [...u.roles] });
    const mine = i.all.filter((u) => u.projectId === p.id && u.status !== 'stopped');
    const stop = mine.filter((u) => (u.kind === 'out' || u.kind === 'aud') && u.id !== me.id);
    const inner = mine.filter((u) => !stop.includes(u));
    const stopIds = stop.map((u) => u.id);
    const names = new Map(i.all.map((u) => [u.id, u.name]));
    return {
      project: (await this.projectDtos(this.db, [p]))[0]!,
      stop: stop.map(ref),
      inner: inner.map(ref),
      docs: i.docs.filter((d) => stopIds.includes(d.row.req)).map((d) => ({ id: d.row.id, title: d.row.title, req: d.row.req })),
      areas: i.areas.filter((a) => stopIds.includes(a.owner)).map((a) => ({ id: a.id, name: a.name, owner: a.owner })),
      batches: i.batches.filter((b) => stopIds.includes(b.by)).map((b) => ({ id: b.id, file: b.file, by: b.by })),
      heirs: i.all.filter((u) => isProjectHeir(u, p, ctx.today, stopIds)).sort((a, b) => (names.get(a.id) ?? '').localeCompare(names.get(b.id) ?? '', 'ko')).map(ref),
    };
  }

  async close(actor: Actor, id: string, ifMatch: string | undefined, body: unknown, origin: OrgOrigin) {
    const rev = parseRev(ifMatch);
    const b = parseProjectClose(body);
    try {
      return await this.closeTx(actor, id, rev, b, origin);
    } catch (e) {
      // 잠금 순서 밖 경합(lockCloseTargets ③)의 안전망 — 전부 롤백됐으니 다시 하면 된다(approvals와 같은 방식)
      if (isDeadlock(e)) throw fail('CONFLICT_STALE_REVISION');
      throw e;
    }
  }

  private closeTx(actor: Actor, id: string, rev: number, b: ReturnType<typeof parseProjectClose>, origin: OrgOrigin) {
    return this.db.transaction(async (tx) => {
      await lockUsers(tx);
      const p = await this.lockProject(tx, id);
      if (p && !p.endedAt) await this.lockCloseTargets(tx, p, actor.id);
      // 실행자 재검사 · 판정 입력(RulesCtx)은 잠근 뒤에 읽는다
      const { ctx, me, users } = await this.fresh(tx, actor, origin, ['users', 'settings'], true, '사업을 종료');
      if (!p) throw fail('NOT_FOUND');
      if (p.endedAt) throw orgConflict('project_ended', '사업을 종료');
      if (p.rev !== rev) throw fail('CONFLICT_STALE_REVISION', undefined, { detail: { rev: p.rev } });
      const i = await this.closeInputs(tx, ctx, users, p);
      const heir = b.heir === null ? undefined : users.get(b.heir);
      const today = todayStr();
      const plan = projectClosePlan({
        project: { id: p.id, systems: p.systems, endedAt: p.endedAt }, me: me.id, users: i.all, pick: b.pick, heir: b.heir, today,
        docs: i.docs.map((d) => ({ id: d.row.id, req: d.row.req, heirInLine: this.heirInLine(ctx, heir, d.doc) })),
        areas: i.areas.map((a) => ({ id: a.id, owner: a.owner })), batches: i.batches.map((x) => ({ id: x.id, by: x.by })),
      });
      if (!plan.ok) throw orgConflict(plan.reason, '사업을 종료', plan.docs ? { docs: plan.docs } : {});
      const name = (uid: string) => users.get(uid)?.name ?? uid;
      // 인계 — 진행 중 신청 · 업무 영역 담당 · 끝나지 않은 엑셀 묶음.
      // 원래 신청자 · 인수자는 이력 why와 감사 after.handover에 남긴다. forId는 대리 처리의 원 담당자 뜻이라 쓰지 않는다(TP4102-06).
      // 전용 act ‘인계’ handover(0038 doc_history act 제약 · domain APPR_HIST_ACTS — F-1372 · D-135 ③, T-P4-202) + why 문구
      const handover: Array<{ doc: string; from: string; to: string }> = [];
      for (const d of i.docs.filter((x) => plan.docs.includes(x.row.id))) {
        await tx.update(D).set({ req: heir!.id, rev: sql`${D.rev} + 1`, updatedAt: new Date() }).where(eq(D.id, d.row.id));
        await tx.insert(H).values({
          docId: d.row.id, step: d.row.step, act: 'handover', who: me.id, forId: null, at: histAt(),
          why: `인계 — 원래 신청자 ${name(d.row.req)}(${d.row.req}) → 인수자 ${heir!.name}(${heir!.id}) · 사업 종료 ${p.name} · ${b.why}`.slice(0, 1000),
        });
        handover.push({ doc: d.row.id, from: d.row.req, to: heir!.id });
      }
      if (plan.areas.length) await tx.update(AREA).set({ owner: heir!.id, rev: sql`${AREA.rev} + 1` }).where(inArray(AREA.id, plan.areas));
      if (plan.batches.length) await tx.update(DB_).set({ by: heir!.id }).where(inArray(DB_.id, plan.batches));
      // 고른 외부 계정 중지 + 열린 세션 끝냄, 내부 계정 · 나는 사업 연결만 푼다
      if (plan.stop.length) await tx.update(U).set({ status: 'stopped' }).where(inArray(U.id, plan.stop));
      for (const uid of plan.stop) await this.sessions.revokeAll(uid, tx);
      if (plan.unlink.length) await tx.update(U).set({ projectId: null }).where(inArray(U.id, plan.unlink));
      const [row] = await tx.update(PJ).set({ endedAt: today, endWhy: b.why, rev: p.rev + 1 }).where(eq(PJ.id, p.id)).returning();
      await orgAudit(tx, me, origin, {
        act: '사업 종료 — 계정 일괄 중지', target: p.name,
        why: `${plan.stop.map(name).join(', ')} · 신청 ${plan.docs.length}건 인계 · 영역 ${plan.areas.length} · 엑셀 ${plan.batches.length}${heir ? ` → ${heir.name}` : ''} · ${b.why}`,
        before: { project: p.id, stop: plan.stop, unlink: plan.unlink },
        after: { endedAt: today, heir: heir?.id ?? null, docs: plan.docs, handover, areas: plan.areas, batches: plan.batches },
      }, '사업을 종료하');
      // 계정별 중지 사유(TP4102-07) — 한 사람씩 중지할 때(iam ‘계정 사용 중지’)와 같은 감사 행을 같은 트랜잭션에
      for (const uid of plan.stop) {
        await orgAudit(tx, me, origin, { act: '계정 사용 중지', target: `${name(uid)} (${uid})`, why: `사업 종료 — ${p.name} · ${b.why}`.slice(0, 1000) }, '사업을 종료하');
      }
      if (heir) {
        await orgNotify(tx, ctx, `project-close:${p.id}`, [heir.id], 'sys', `인계 — ${p.name}`,
          `신청 ${plan.docs.length}건 · 업무 영역 ${plan.areas.length}곳 · 엑셀 묶음 ${plan.batches.length}개를 넘겨받았습니다`, '/mypage');
      }
      return {
        project: (await this.projectDtos(tx, [row!]))[0]!, stopped: plan.stop, unlinked: plan.unlink,
        docs: plan.docs.length, areas: plan.areas.length, batches: plan.batches.length, heir: heir?.id ?? null,
      };
    });
  }
}
