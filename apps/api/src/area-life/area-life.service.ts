/**
 * 업무 영역 정리(T-P6-202 — 101 계약 area-life.openapi.json 구현): 보관함 · 정리 미리보기 · 사용 중지 · 삭제(30일 보관) · 다시 사용 · 되살리기 · 영구 삭제 ·
 * 자동 영구 삭제 · 옮기기 · 복제 미리보기 · 옮기기 · 복제 · 모두 옮기기 · 복제(계획 · 실행) · 모델러 정리 요청(W-7).
 * 목업: system.html 160 ~ 340줄 · assets/app.js 281 ~ 380 · 598 ~ 660줄. 설계 §13.1(30일 뒤 영구 삭제) — §13 우선.
 *
 * 순서(계약 X-04): 권한(가드 + 여기 실행 직전) → 트랜잭션: 대상 시스템(옮기기 · 복제) → 영역 행 잠금 → 실행자 재검사(CatalogService.write — 세션 rev · 권한 회수) → If-Match →
 * 이력 다시 모음(AreaUse) → rules areaLifeGate → 쓰기 → 감사(같은 트랜잭션 — 실패하면 전부 되돌림 · 500 SERVER_AUDIT_FAILED).
 * 권한은 PERMS 한 곳(@neodb/rules): area.manage(Admin) — 보관함 · 자동 영구 삭제는 model.view, 정리 요청은 model.edit + rules areaRequestGate.
 * 작업본을 고치는 옮기기 · 복제는 AREA_DOC_PORT(area-doc.port.ts · D-185) — 포트가 없으면 트랜잭션 전에 503 area_doc_pending.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  AREA_BULK_PLAN_CHANGED, AREA_LIFE_AUDIT, AREA_PURGE_HISTORY_POLICIES, AREA_PURGE_HISTORY_POLICY_DEFAULT, AREA_PURGE_HISTORY_POLICY_ENV,
  HOLD_DAYS_ENV, areaLifeDone, holdDays, holdExpired, holdLeftText, holdPurgeAt, holdPurgeDate,
  type Actor, type AreaArchive, type AreaArchiveItem, type AreaBulkPlan, type AreaBulkResult, type AreaCleanupPreview, type AreaCloneResult,
  type AreaLifeAct, type AreaLifeResult, type AreaMovePreview, type AreaMoveResult, type AreaPurgeExpiredResult, type AreaPurgeHistoryPolicy, type AreaPurgedItem,
  type AreaRequestResult, type AreaUse,
} from '@neodb/domain';
import {
  areaBulkOrder, areaBulkPlan, areaCleanupKind, areaLifeGate, areaLifePreviewGate, areaLifeState, areaMoveMode, areaRequestGate, canUser, denyCodeOf, lookupDenyCode,
  type AreaBulkFacts, type AreaLifeGateInput,
} from '@neodb/rules';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { CatalogService, editorCounter, type WriteOrigin } from '../catalog/catalog.service.js';
import { parseIfMatch, systemCodeOrNull } from '../catalog/catalog-input.js';
import { isModelerCandidate } from '../catalog/modeler-candidates.js';
import { orgNotify } from '../org/org-store.js';
import { systemTypeMap } from '../model-imports/plan-context.js';
import { loadLogicalTypes } from '../types/type-rows.js';
import { AREA_DOC_PORT, AreaDocPortError, AreaDocPortRef, type AreaDocPort, type AreaRelink } from './area-doc.port.js';
import {
  cloneRefPlan, denyError, denyOf, docPending, moveRefPlan, parseBulkBody, parseCleanupBody, parseCloneBody, parseEmptyBody, parseMoveBody, parsePurgeBody,
  parseRequestBody, parseTargetQuery, planHashOf, typePlan, type DocEnt, type SysTypes,
} from './area-life-plan.js';
import { areaIdOrNull, areaRow, areaUseOf, curVersions, lockArea, lockVersions, lockVersionsThenHeads, refByOf, refGraph, refsToOf, type LockedArea, type RefGraph } from './area-life.reads.js';

type Q = Db | DbTx;
const AREA = schema.areas, SYS = schema.systems, U = schema.users, UA = schema.userAreas, US = schema.userSystems;

/** 보관 일수(F-903 — 개발 · 시험만 NEODB_HOLD_DAYS, 운영은 늘 30) */
export const holdDaysNow = (env: NodeJS.ProcessEnv = process.env): number => holdDays(env[HOLD_DAYS_ENV], env.NODE_ENV === 'production');
/**
 * 이력 있는 영역의 영구 삭제 정책(F-431 — 사람 확인 항목). 지금은 block만 동작한다: 다른 값(keep_snapshots · anonymize)이나 틀린 값이어도 block으로 읽고 경고만 남긴다
 */
export function purgeHistoryPolicy(env: NodeJS.ProcessEnv = process.env, warn?: (m: string) => void): AreaPurgeHistoryPolicy {
  const raw = env[AREA_PURGE_HISTORY_POLICY_ENV]?.trim();
  if (!raw || raw === AREA_PURGE_HISTORY_POLICY_DEFAULT) return AREA_PURGE_HISTORY_POLICY_DEFAULT;
  warn?.(`${AREA_PURGE_HISTORY_POLICY_ENV}=${raw}는 아직 동작하지 않습니다(F-431 사람 확인) — ${AREA_PURGE_HISTORY_POLICY_DEFAULT}로 처리합니다${(AREA_PURGE_HISTORY_POLICIES as readonly string[]).includes(raw) ? '' : ' · 모르는 값'}`);
  return AREA_PURGE_HISTORY_POLICY_DEFAULT;
}

const tgt = (a: { name: string; id: string }) => `${a.name} (${a.id})`;
/** collab 요청 id — 이 요청의 X-Request-Id(없으면 새로) */
const rid = (o: WriteOrigin): string => (o as { requestId?: string | null }).requestId ?? randomUUID();
const EMPTY_GRAPH: RefGraph = { nodes: [], ents: new Map(), vers: new Map() };
type SysInfo = { code: string; name: string; dbms: string; off: boolean; deletedAt: Date | null };

@Injectable()
export class AreaLifeService {
  private readonly log = new Logger('AreaLifeService');
  constructor(@InjectDb() private readonly db: Db, private readonly catalog: CatalogService, @Inject(AREA_DOC_PORT) private readonly docs: AreaDocPortRef) {}

  private get port(): AreaDocPort | null { return this.docs.port; }

  // ---- 권한

  private manageGate(actor: Actor, action: string): void {
    const d = denyCodeOf(this.catalog.ctx(), actor, 'area.manage');
    if (d) throw this.catalog.deny(d, action, 'area.manage');
  }
  /** 시스템 열람(model.view) — 범위 밖 403 FORBIDDEN_SCOPE · 범위 안 없음 404 */
  private async viewSystem(actor: Actor, rawCode: string, action: string): Promise<string> {
    const code = systemCodeOrNull(rawCode);
    const exists = code !== null && (await this.db.select({ c: SYS.code }).from(SYS).where(and(eq(SYS.code, code), isNull(SYS.deletedAt)))).length > 0;
    const d = lookupDenyCode(this.catalog.ctx(), actor, 'model.view', { system: code ?? '' }, exists);
    if (d) throw this.catalog.deny(d, action, 'model.view', code);
    return code!;
  }

  // 공통 잠금 순서(TP6202-RR2-01): 시스템 → 영역 → 버전. 단건 · 일괄 모두 대상 시스템만 잠근다.
  private async lockForWrite(tx: DbTx, id: string, targetCode?: string) {
    const t = targetCode === undefined ? null : await this.system(tx, targetCode, true);
    const a = await lockArea(tx, id);
    return { a, t };
  }

  /** area.manage 쓰기 — 권한 → 트랜잭션(영역 잠금 → 실행자 재검사) → fn. 이름 겹침 경합(areas_live_name_uq)은 dup으로 */
  private manage<T>(actor: Actor, origin: WriteOrigin, action: string, rawId: string, fn: (tx: DbTx, a: LockedArea, t: SysInfo | null) => Promise<T>, dup?: () => AppError, targetCode?: string): Promise<T> {
    this.manageGate(actor, action);
    const id = areaIdOrNull(rawId);
    if (!id) throw fail('NOT_FOUND');
    return this.catalog.write(actor, origin, 'area.manage', async (tx) => ({ system: null, locked: await this.lockForWrite(tx, id, targetCode) }),
      (tx, { a, t }) => fn(tx, a, t), dup ? () => dup() : undefined);
  }

  private gateInput(a: LockedArea, use: AreaUse, extra: Partial<AreaLifeGateInput> = {}): AreaLifeGateInput {
    return { exists: true, state: areaLifeState(a), use, canManage: true, roleChanged: false, now: new Date(), purgeAt: a.purgeAt, name: a.name, ...extra };
  }
  private check(act: AreaLifeAct, i: AreaLifeGateInput): void {
    const d = areaLifeGate(act, i);
    if (d) throw denyError(d);
  }

  private async system(db: Q, code: string, lock = false): Promise<SysInfo | null> {
    const q = db.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).where(eq(SYS.code, code));
    const [s] = lock ? await q.for('no key update') : await q;
    return (s as SysInfo | undefined) ?? null;
  }
  private async sysTypes(db: Q, s: { code: string; dbms: string }): Promise<SysTypes> {
    return { code: s.code, dbms: s.dbms, map: (await systemTypeMap(db, s.code, s.dbms)).map };
  }
  /** 대상 시스템 영역 중 같은 이름(보관 포함 — X-10) */
  private async nameIn(db: Q, system: string, name: string, except?: string): Promise<{ id: string; copiedFrom: string | null } | null> {
    const [r] = await db.select({ id: AREA.id, copiedFrom: AREA.copiedFrom }).from(AREA)
      .where(and(eq(AREA.systemCode, system), eq(AREA.name, name), ...(except ? [ne(AREA.id, except)] : []))).limit(1);
    return r ?? null;
  }
  private async audit(tx: DbTx, actor: Actor | null, origin: WriteOrigin | null, a: { act: string; target: string; why: string; sysCode: string; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }, verb: string) {
    if (actor && origin) return this.catalog.audit(tx, actor, origin, { ...a, kind: 'admin', before: (a.before ?? null) as never, after: (a.after ?? null) as never }, verb);
    try {
      await insertAudit(tx, { actor: null, ip: null, kind: 'admin', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: (a.before ?? null) as never, after: (a.after ?? null) as never });
    } catch {
      throw fail('SERVER_AUDIT_FAILED', { verb });
    }
  }

  // ---- 보관함(areasArchive)

  async archive(actor: Actor, rawCode: string): Promise<AreaArchive> {
    const code = await this.viewSystem(actor, rawCode, '업무 영역 보관함 조회');
    const rows = await this.db.select({
      id: AREA.id, name: AREA.name, description: AREA.description, systemCode: AREA.systemCode, offWhy: AREA.offWhy, offAt: AREA.offAt, offBy: AREA.offBy,
      deletedAt: AREA.deletedAt, purgeAt: AREA.purgeAt, rev: AREA.rev, byName: U.name,
    }).from(AREA).leftJoin(U, eq(U.id, AREA.offBy)).where(and(eq(AREA.systemCode, code), eq(AREA.off, true))).orderBy(desc(AREA.offAt), asc(AREA.name));
    const vers = await curVersions(this.db, rows.map((r) => r.id));
    const now = new Date();
    const items: AreaArchiveItem[] = rows.map((r) => {
      const v = vers.get(r.id) ?? { ver: 1, state: 'edit' as const };
      const del = !!r.deletedAt;
      return {
        id: r.id, name: r.name, description: r.description, systemCode: r.systemCode, state: del ? 'deleted' : 'off', ver: v.ver, verState: v.state,
        why: r.offWhy ?? '', at: (r.offAt ?? r.deletedAt ?? now).toISOString(), byName: r.offBy ? (r.byName ?? r.offBy) : null,
        purgeDate: del ? holdPurgeDate(r.purgeAt) : null, leftText: del && r.purgeAt ? holdLeftText(r.purgeAt, now) : null, expired: del && holdExpired(r.purgeAt, now), rev: r.rev,
      };
    });
    return { off: items.filter((i) => i.state === 'off'), deleted: items.filter((i) => i.state === 'deleted'), holdDays: holdDaysNow() };
  }

  // ---- 정리(사용 중지 · 삭제)

  async cleanupPreview(actor: Actor, rawId: string): Promise<AreaCleanupPreview> {
    this.manageGate(actor, '업무 영역 정리');
    const id = areaIdOrNull(rawId);
    const a = id ? await areaRow(this.db, id) : null;
    if (!a) throw fail('NOT_FOUND');
    const use = await areaUseOf(this.db, a.id, await refGraph(this.db));
    const kind = areaCleanupKind(use);
    return {
      areaId: a.id, name: a.name, rev: a.rev, kind, use,
      purgeDate: kind === 'delete' ? holdPurgeDate(holdPurgeAt(new Date(), holdDaysNow())) : null,
      deny: areaLifePreviewGate(kind, this.gateInput(a, use, { canManage: canUser(this.catalog.ctx(), actor, 'area.manage') })),
    };
  }

  async cleanup(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    const p = parseCleanupBody(body);
    const rev = parseIfMatch(ifMatch);
    return this.manage(actor, origin, '업무 영역 정리', rawId, async (tx, a) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      await lockVersions(tx, a.id);
      const use = await areaUseOf(tx, a.id, await refGraph(tx));
      this.check(p.kind, this.gateInput(a, use, { why: p.why }));
      const why = p.why.trim();
      if (p.kind === 'off') {
        await tx.update(AREA).set({ off: true, offAt: sql`now()`, offBy: actor.id, offWhy: why, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
        await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.off, target: tgt(a), why, sysCode: a.systemCode, before: { state: 'live' }, after: { state: 'off' } }, '사용 중지하');
        return { areaId: a.id, name: a.name, state: 'off', purgeDate: null, rev: a.rev + 1, message: areaLifeDone('off', { name: a.name }) };
      }
      const purgeAt = holdPurgeAt(new Date(), holdDaysNow());
      const pd = holdPurgeDate(purgeAt);
      await tx.update(AREA).set({ off: true, offAt: sql`now()`, offBy: actor.id, offWhy: why || null, deletedAt: sql`now()`, deletedBy: actor.id, purgeAt, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
      await this.audit(tx, actor, origin, {
        act: AREA_LIFE_AUDIT.delete, target: tgt(a), why: `${why ? `${why} · ` : ''}엔터티 ${use.ents}개 · ${pd} 자동 영구 삭제`, sysCode: a.systemCode,
        before: { state: 'live' }, after: { state: 'deleted', purgeDate: pd },
      }, '삭제하');
      return { areaId: a.id, name: a.name, state: 'deleted', purgeDate: pd, rev: a.rev + 1, message: areaLifeDone('delete', { name: a.name }) };
    });
  }

  async restore(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    parseEmptyBody(body);
    const rev = parseIfMatch(ifMatch);
    return this.manage(actor, origin, '업무 영역 다시 사용', rawId, async (tx, a) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const use = await areaUseOf(tx, a.id, EMPTY_GRAPH);
      const taken = !a.deletedAt && !!(await tx.select({ id: AREA.id }).from(AREA)
        .where(and(eq(AREA.systemCode, a.systemCode), eq(AREA.name, a.name), ne(AREA.id, a.id), isNull(AREA.deletedAt))).limit(1)).length;
      this.check('restore', this.gateInput(a, use, { nameTaken: taken }));
      await tx.update(AREA).set({ off: false, offAt: null, offBy: null, offWhy: null, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
      await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.restore, target: tgt(a), why: `사용 중지에서 다시 사용${a.offWhy ? ` · 중지 사유 ${a.offWhy}` : ''}`, sysCode: a.systemCode, before: { state: 'off' }, after: { state: 'live' } }, '다시 사용하');
      return { areaId: a.id, name: a.name, state: 'live', purgeDate: null, rev: a.rev + 1, message: areaLifeDone('restore', { name: a.name }) };
    }, () => denyOf('name_taken_restore'));
  }

  async revive(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    parseEmptyBody(body);
    const rev = parseIfMatch(ifMatch);
    let name = '';
    return this.manage(actor, origin, '업무 영역 되살리기', rawId, async (tx, a) => {
      name = a.name;
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const use = await areaUseOf(tx, a.id, EMPTY_GRAPH);
      const taken = !!(await tx.select({ id: AREA.id }).from(AREA)
        .where(and(eq(AREA.systemCode, a.systemCode), eq(AREA.name, a.name), ne(AREA.id, a.id), isNull(AREA.deletedAt))).limit(1)).length;
      this.check('revive', this.gateInput(a, use, { nameTaken: taken }));
      const pd = holdPurgeDate(a.purgeAt);
      await tx.update(AREA).set({ off: false, offAt: null, offBy: null, offWhy: null, deletedAt: null, deletedBy: null, purgeAt: null, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
      await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.revive, target: tgt(a), why: `삭제(30일 보관)에서 되살림 · 예정일 ${pd}`, sysCode: a.systemCode, before: { state: 'deleted', purgeDate: pd }, after: { state: 'live' } }, '되살리');
      return { areaId: a.id, name: a.name, state: 'live', purgeDate: null, rev: a.rev + 1, message: areaLifeDone('revive', { name: a.name }) };
    }, () => denyOf('name_taken_revive', `같은 이름 ‘${name}’의 업무 영역이 있어 되살릴 수 없습니다 — 그 영역 이름을 먼저 바꾸세요`));
  }

  // ---- 영구 삭제(수동 · 자동 공통 절차)

  /**
   * 영구 삭제 한 건 — 부르는 쪽이 영역 행을 잠근 트랜잭션 안에서. by null = 자동(감사 who ‘시스템’).
   * user_areas 지움(감사 unassign — 외래 키 NO ACTION) → 버전 → 판정 머리 잠금(F-575) → 영역 행 삭제(cascade) → 감사 purge · auto_purge
   */
  private async purgeIn(tx: DbTx, a: LockedArea, use: AreaUse, by: { actor: Actor; origin: WriteOrigin } | null): Promise<AreaPurgedItem> {
    const pd = holdPurgeDate(a.purgeAt);
    const un = await tx.delete(UA).where(eq(UA.areaId, a.id)).returning({ u: UA.userId });
    if (un.length) {
      await this.audit(tx, by?.actor ?? null, by?.origin ?? null, {
        act: AREA_LIFE_AUDIT.unassign, target: tgt(a), why: `영역을 영구 삭제해 할당 ${un.length}건을 지움`, sysCode: a.systemCode, before: { users: un.map((x) => x.u).sort() }, after: null,
      }, '영구 삭제하');
    }
    await lockVersionsThenHeads(tx, a.id);
    try {
      await tx.transaction(async (sp) => { await sp.delete(AREA).where(eq(AREA.id, a.id)); });
    } catch (e) {
      if (fkViolation(e)) throw denyOf('has_history');
      throw e;
    }
    await this.audit(tx, by?.actor ?? null, by?.origin ?? null, by
      ? { act: AREA_LIFE_AUDIT.purge, target: tgt(a), why: `삭제(30일 보관) 중 즉시 영구 삭제 · 예정일 ${pd} · 엔터티 ${use.ents}개와 작업 내용 영구 삭제`, sysCode: a.systemCode, before: { name: a.name, system: a.systemCode, purgeDate: pd }, after: null }
      : { act: AREA_LIFE_AUDIT.auto_purge, target: tgt(a), why: `삭제(30일 보관) 기간 만료 · 예정일 ${pd} · 엔터티 ${use.ents}개와 작업 내용 영구 삭제(자동)`, sysCode: a.systemCode, before: { name: a.name, system: a.systemCode, purgeDate: pd }, after: null },
    '영구 삭제하');
    return { areaId: a.id, name: a.name, systemCode: a.systemCode };
  }

  async purge(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    const p = parsePurgeBody(body);
    const rev = parseIfMatch(ifMatch);
    return this.manage(actor, origin, '업무 영역 영구 삭제', rawId, async (tx, a) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      purgeHistoryPolicy(process.env, (m) => this.log.warn(m));
      await lockVersions(tx, a.id);
      const use = await areaUseOf(tx, a.id, await refGraph(tx));
      this.check('purge', this.gateInput(a, use, { confirm: p.confirm }));
      await this.purgeIn(tx, a, use, { actor, origin });
      return { areaId: a.id, name: a.name, state: 'gone', purgeDate: null, rev: null, message: areaLifeDone('purge', { name: a.name }) };
    });
  }

  /**
   * 자동 영구 삭제(BH-system-071 · W-6) — 예정일이 지난 삭제 영역(code가 있으면 그 시스템만)을 하나씩 자기 트랜잭션에서.
   * 잠근 뒤 다시 판정(areaLifeGate auto_purge — 권한 없이 예정일 · 결재 중 · 이력만): 막히면 건너뛴다(보관함 ‘보관 기간 지남 — Admin 확인 필요’). worker AREA_PURGE_JOB도 같은 절차
   */
  async purgeExpiredAreas(code?: string): Promise<AreaPurgedItem[]> {
    purgeHistoryPolicy(process.env, (m) => this.log.warn(m));
    const now = new Date();
    const cand = await this.db.select({ id: AREA.id, purgeAt: AREA.purgeAt }).from(AREA)
      .where(and(isNotNull(AREA.deletedAt), ...(code ? [eq(AREA.systemCode, code)] : []))).orderBy(asc(AREA.purgeAt), asc(AREA.id));
    const out: AreaPurgedItem[] = [];
    for (const c of cand.filter((x) => holdExpired(x.purgeAt, now))) {
      try {
        const r = await this.db.transaction(async (tx) => {
          const a = await areaRow(tx, c.id, true);
          if (!a || !a.deletedAt) return null;
          await lockVersions(tx, a.id);
          const use = await areaUseOf(tx, a.id, await refGraph(tx));
          const d = areaLifeGate('auto_purge', this.gateInput(a, use, { canManage: false, now: new Date() }));
          if (d) { this.log.log(`자동 영구 삭제 건너뜀 ${a.id}: ${d.reason}`); return null; }
          return this.purgeIn(tx, a, use, null);
        });
        if (r) out.push(r);
      } catch (e) {
        this.log.warn(`자동 영구 삭제 실패 ${c.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    return out;
  }

  /** 시스템 홈을 열 때(누가 열든 — model.view). 세부는 area.manage가 있을 때만 */
  async purgeExpired(actor: Actor, rawCode: string): Promise<AreaPurgeExpiredResult> {
    const code = await this.viewSystem(actor, rawCode, '보관 기간 지난 업무 영역 정리');
    const purged = await this.purgeExpiredAreas(code);
    return { purged: canUser(this.catalog.ctx(), actor, 'area.manage') ? purged : [], count: purged.length };
  }

  // ---- 옮기기 · 복제

  /** 옮기기 · 복제 계산(미리보기 · 실행 · 모두 처리가 같이 쓴다) */
  private async movePlanOf(db: Q, a: LockedArea, g: RefGraph, target: SysInfo, pending: ReadonlySet<string> = new Set()) {
    const src = await this.system(db, a.systemCode);
    const types = await loadLogicalTypes(db);
    const ents: DocEnt[] = g.ents.get(a.id) ?? [];
    const tp = typePlan(ents, types, await this.sysTypes(db, src!), await this.sysTypes(db, target));
    const mv = moveRefPlan(a.id, ents, refByOf(g, a.id), g.nodes, target.code);
    const cl = cloneRefPlan(a.id, ents, g.nodes, target.code, pending);
    return { src: src!, tp, mv, cl, ver: g.vers.get(a.id)?.ver ?? 1 };
  }

  async movePreview(actor: Actor, rawId: string, rawTarget: unknown): Promise<AreaMovePreview> {
    this.manageGate(actor, '업무 영역 다른 시스템으로');
    const id = areaIdOrNull(rawId);
    const want = parseTargetQuery(rawTarget, false);
    const a = id ? await areaRow(this.db, id) : null;
    if (!a) throw fail('NOT_FOUND');
    const all = await this.db.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, off: SYS.off, deletedAt: SYS.deletedAt }).from(SYS).orderBy(desc(SYS.createdAt), asc(SYS.code));
    const targets = all.filter((s) => !s.off && !s.deletedAt && s.code !== a.systemCode).map((s) => ({ code: s.code, name: s.name, dbms: s.dbms }));
    const tcode = want ?? targets[0]?.code ?? null;
    const t = tcode ? (all.find((s) => s.code === tcode) as SysInfo | undefined) ?? null : null;
    const g = await refGraph(this.db);
    const use = await areaUseOf(this.db, a.id, g);
    const mode = areaMoveMode(use);
    const empty = { typeChanges: 0, typeBlocked: [] as string[], refsIn: [] as string[], refsOut: [] as string[], refsRelink: [] as string[], refsKeep: 0, refsLost: 0 };
    let calc = empty;
    if (t && t.code !== a.systemCode) {
      const p = await this.movePlanOf(this.db, a, g, t);
      calc = {
        typeChanges: p.tp.changes.length, typeBlocked: p.tp.blocked,
        refsIn: mode === 'move' ? p.mv.refsIn : [], refsOut: mode === 'move' ? p.mv.refsOut : [], refsRelink: mode === 'move' ? p.mv.refsRelink : [],
        refsKeep: p.cl.keep, refsLost: p.cl.lost,
      };
    }
    const nameTaken = mode === 'move' && !!t && !!(await this.nameIn(this.db, t.code, a.name, a.id));
    const deny = areaLifePreviewGate(mode, this.gateInput(a, use, {
      canManage: canUser(this.catalog.ctx(), actor, 'area.manage'), nameTaken,
      target: t ? { code: t.code, name: t.name, active: !t.off && !t.deletedAt, same: t.code === a.systemCode } : null,
    }));
    return {
      areaId: a.id, name: a.name, rev: a.rev, mode, cloneWhy: mode === 'clone' ? (use.confirmed ? '확정본' : '결재 이력') : null,
      targets, target: t?.code ?? null, ...calc, noModeler: t ? (await editorCounter(this.db))(t.code) === 0 : false, deny,
    };
  }

  private targetOf(t: SysInfo | null, a: LockedArea): AreaLifeGateInput['target'] {
    return t ? { code: t.code, name: t.name, active: !t.off && !t.deletedAt, same: t.code === a.systemCode } : null;
  }

  /** 옮기기 한 건(트랜잭션 안) — 단건 · 모두 처리가 같이 쓴다 */
  private async moveIn(tx: DbTx, actor: Actor, origin: WriteOrigin, a: LockedArea, t: SysInfo | null, why?: string): Promise<AreaMoveResult & { needed: boolean }> {
    await lockVersions(tx, a.id);
    const g = await refGraph(tx);
    const use = await areaUseOf(tx, a.id, g);
    const nameTaken = !!t && !!(await this.nameIn(tx, t.code, a.name, a.id));
    this.check('move', this.gateInput(a, use, { target: this.targetOf(t, a), nameTaken }));
    const p = await this.movePlanOf(tx, a, g, t!);
    const needed = p.tp.changes.length > 0 || p.mv.relink.length > 0;
    if (needed && !this.port) throw docPending();
    const un = await tx.delete(UA).where(eq(UA.areaId, a.id)).returning({ u: UA.userId });
    if (un.length) {
      await this.audit(tx, actor, origin, {
        act: AREA_LIFE_AUDIT.unassign, target: tgt(a), why: `영역을 다른 시스템으로 옮겨 할당 ${un.length}건을 지움(FB-7, F7-04)`, sysCode: a.systemCode, before: { users: un.map((x) => x.u).sort() }, after: null,
      }, '옮기');
    }
    let converted = 0, relinked = 0;
    if (needed) {
      const r = await this.callPort(() => this.port!.retype({ requestKey: `area_move:${a.id}:${a.rev}`, doc: { areaId: a.id, ver: p.ver }, retype: p.tp.changes, relink: p.mv.relink, actor: { id: actor.id, name: actor.name } }, rid(origin)));
      converted = r.converted;
      relinked = r.relinked;
    }
    await tx.update(AREA).set({ systemCode: t!.code, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
    await this.audit(tx, actor, origin, {
      act: AREA_LIFE_AUDIT.move, target: tgt(a), why: `${p.src.name} → ${t!.name}${converted ? ` · 컬럼 타입 ${converted}개 변환` : ''}${relinked ? ` · 참조 ${relinked}개 다시 이음` : ''}${why ? ` · ${why}` : ''}`,
      sysCode: a.systemCode, before: { system: a.systemCode }, after: { system: t!.code },
    }, '옮기');
    return { areaId: a.id, target: t!.code, converted, relinked, unassigned: un.length, message: areaLifeDone('move', { name: a.name, system: t!.name, converted }), needed };
  }

  private async callPort<T>(f: () => Promise<T>): Promise<T> {
    try {
      return await f();
    } catch (e) {
      if (e instanceof AppError) throw e;
      const reason = e instanceof AreaDocPortError ? e.reason : 'area_doc_failed';
      throw new AppError(409, 'CONFLICT_STATE', '작업본을 고치지 못해 아무것도 바꾸지 않았습니다 — 잠시 뒤 다시 시도하세요', undefined, { reason });
    }
  }

  /** 포트 없이 옮길 수 있나(트랜잭션 전 판정 — D-185) */
  private async moveNeedsDoc(id: string, targetCode: string): Promise<boolean> {
    const a = await areaRow(this.db, id);
    const t = await this.system(this.db, targetCode);
    if (!a || !t || t.code === a.systemCode) return false;
    const p = await this.movePlanOf(this.db, a, await refGraph(this.db), t);
    return p.tp.changes.length > 0 || p.mv.relink.length > 0;
  }

  async move(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaMoveResult> {
    const p = parseMoveBody(body);
    const rev = parseIfMatch(ifMatch);
    this.manageGate(actor, '업무 영역 옮기기');
    const id = areaIdOrNull(rawId);
    if (id && !this.port && (await this.moveNeedsDoc(id, p.target))) throw docPending();
    return this.manage(actor, origin, '업무 영역 옮기기', rawId, async (tx, a, t) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const { needed: _n, ...r } = await this.moveIn(tx, actor, origin, a, t);
      return r;
    }, () => denyOf('name_taken_move'), p.target);
  }

  /** 복제 한 건(트랜잭션 안) */
  private async cloneIn(tx: DbTx, actor: Actor, origin: WriteOrigin, a: LockedArea, t: SysInfo | null, rawName: string, key: string, pending: ReadonlySet<string> = new Set()): Promise<AreaCloneResult> {
    await lockVersions(tx, a.id);
    const g = await refGraph(tx);
    const use = await areaUseOf(tx, a.id, g);
    const name = rawName.trim();
    const nameTaken = !!t && !!name && !!(await this.nameIn(tx, t.code, name));
    this.check('clone', this.gateInput(a, use, { target: this.targetOf(t, a), cloneName: rawName, nameTaken }));
    if (!this.port) throw docPending();
    const p = await this.movePlanOf(tx, a, g, t!, pending);
    const { ctx, users } = await loadRulesCtx(tx);
    const owner = a.owner && isModelerCandidate(ctx, users.get(a.owner), t!.code) ? a.owner : null;
    const [row] = await tx.insert(AREA).values({ systemCode: t!.code, name, description: a.description, owner, createdBy: actor.id, copiedFrom: a.id }).returning({ id: AREA.id });
    const nid = row!.id;
    const r = await this.callPort(() => this.port!.cloneDoc({
      requestKey: `area_clone:${a.id}:${key}`, from: { areaId: a.id, ver: p.ver }, to: { areaId: nid, ver: 1 },
      retype: p.tp.changes, relink: p.cl.relink, dropRefsTo: p.cl.dropRefsTo, actor: { id: actor.id, name: actor.name },
    }, rid(origin)));
    await this.audit(tx, actor, origin, {
      act: AREA_LIFE_AUDIT.clone, target: `${tgt(a)} → ${name} (${nid})`,
      why: `대상 ${t!.name} · v1 작업 중${r.converted ? ` · 컬럼 타입 ${r.converted}개 변환` : ''}${r.relinked ? ` · 참조 ${r.relinked}개 다시 이음` : ''}${r.dropped ? ` · 참조 ${r.dropped}개 제외` : ''}`,
      sysCode: t!.code, before: null, after: { id: nid, name, system: t!.code, copiedFrom: a.id },
    }, '복제하');
    return { areaId: a.id, cloneId: nid, name, target: t!.code, converted: r.converted, relinked: r.relinked, dropped: r.dropped, message: areaLifeDone('clone', { name, system: t!.name }) };
  }

  /**
   * 복제 한 건. done = 멱등 키 끝남 기록(TP6202-06 — 컨트롤러가 completeIdempotencyInTx를 넘긴다): 복제 행 · 감사 · 성공 응답을 한 커밋에 남겨,
   * 커밋 직후 중단돼도 같은 키 재시도는 첫 201 · cloneId를 재생한다(이름 겹침 409로 끝나지 않는다)
   */
  async clone(
    actor: Actor, rawId: string, ifMatch: string | undefined, key: string | undefined, body: unknown, origin: WriteOrigin,
    done?: (tx: DbTx, r: AreaCloneResult) => Promise<void>,
  ): Promise<AreaCloneResult> {
    const p = parseCloneBody(body);
    const rev = parseIfMatch(ifMatch);
    if (!key) throw fail('VALIDATION_MALFORMED', undefined, { field: 'Idempotency-Key' });
    this.manageGate(actor, '업무 영역 복제');
    if (!this.port) throw docPending();
    const k = createHash('sha256').update(`${actor.id}:${key}`).digest('hex').slice(0, 32);
    return this.manage(actor, origin, '업무 영역 복제', rawId, async (tx, a, t) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const r = await this.cloneIn(tx, actor, origin, a, t, p.name, k);
      if (done) await done(tx, r);
      return r;
    }, () => denyOf('name_taken_clone', `같은 이름의 업무 영역이 대상 시스템에 있습니다`), p.target);
  }

  // ---- 모두 옮기기 · 복제

  private async bulkTarget(rawCode: string, target: string): Promise<{ from: SysInfo; to: SysInfo }> {
    const code = systemCodeOrNull(rawCode);
    const from = code ? await this.system(this.db, code) : null;
    if (!from || from.deletedAt) throw fail('NOT_FOUND');
    if (target === from.code) throw denyOf('same_system');
    const to = await this.system(this.db, target);
    if (!to) throw fail('NOT_FOUND');
    if (to.off || to.deletedAt) throw denyOf('target_inactive');
    return { from, to };
  }

  /** 계획(목업 plan) — 사용 중 영역을 참조되는 것 먼저 */
  private async bulkCompute(db: Q, actor: Actor, from: SysInfo, to: SysInfo) {
    const live = await db.select().from(AREA).where(and(eq(AREA.systemCode, from.code), eq(AREA.off, false), isNull(AREA.deletedAt))).orderBy(asc(AREA.name), asc(AREA.id));
    const g = await refGraph(db);
    const order = areaBulkOrder(live.map((a) => ({ id: a.id, refsTo: refsToOf(g, a.id) })));
    const byId = new Map(live.map((a) => [a.id, a as unknown as LockedArea]));
    const pending = new Set(order);
    const facts: AreaBulkFacts[] = [];
    const docChange = new Map<string, boolean>();
    for (const id of order) {
      const a = byId.get(id)!;
      const use = await areaUseOf(db, id, g);
      const mode = areaMoveMode(use);
      const deny = areaLifePreviewGate(mode, this.gateInput(a, use, {
        canManage: canUser(this.catalog.ctx(), actor, 'area.manage'), target: { code: to.code, name: to.name, active: true, same: false }, nameTaken: false,
      }));
      const hit = await this.nameIn(db, to.code, a.name, a.id);
      const p = await this.movePlanOf(db, a, g, to, pending);
      docChange.set(id, p.tp.changes.length > 0 || p.mv.relink.length > 0);
      facts.push({ id, name: a.name, use, deny, nameHit: hit ? { copiedFromThis: hit.copiedFrom === id } : null, typeChanges: p.tp.changes.length, refsKeep: p.cl.keep, refsLost: p.cl.lost });
    }
    const rows = areaBulkPlan(facts, to.name);
    // 작업본 포트가 필요한 영역(D-185 · TP6202-05) = 실제 변환 · 다시 잇기가 있을 때만: 복제(새 문서) · 타입 변환 · 복제본으로 다시 이음 ·
    // 같은 회차에 복제할 영역을 참조(회차 끝에 복제본 id로 다시 잇는다). 같은 회차에 옮기기만 하는 영역 참조는 id가 그대로라 포트가 필요 없다
    const cloned = new Set(rows.filter((r) => r.action === 'clone').map((r) => r.areaId));
    const needs = new Map<string, boolean>();
    for (const id of order) needs.set(id, cloned.has(id) || !!docChange.get(id) || refsToOf(g, id).some((r) => cloned.has(r)));
    // 계획 당시 원래 시스템 · rev(TP6202-03 — 실행 때 잠근 행과 대조)
    const revs = new Map(live.map((a) => [a.id, a.rev]));
    return { rows, needs, revs, planHash: planHashOf(to.code, rows) };
  }

  private async owners(db: Q, code: string): Promise<Array<{ id: string; name: string }>> {
    const rows = await db.select({ id: U.id, name: U.name }).from(US).innerJoin(U, eq(U.id, US.userId)).where(and(eq(US.systemCode, code), ne(U.status, 'stopped'))).orderBy(asc(U.name), asc(U.id));
    return rows;
  }

  async bulkPlan(actor: Actor, rawCode: string, rawTarget: unknown): Promise<AreaBulkPlan> {
    this.manageGate(actor, '업무 영역 모두 옮기기');
    const target = parseTargetQuery(rawTarget, true)!;
    const { from, to } = await this.bulkTarget(rawCode, target);
    const c = await this.bulkCompute(this.db, actor, from, to);
    return { from: from.code, target: to.code, rows: c.rows, owners: await this.owners(this.db, from.code), planHash: c.planHash };
  }

  async bulkRun(actor: Actor, rawCode: string, key: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaBulkResult> {
    const p = parseBulkBody(body);
    if (!key) throw fail('VALIDATION_MALFORMED', undefined, { field: 'Idempotency-Key' });
    this.manageGate(actor, '업무 영역 모두 옮기기');
    const { from, to } = await this.bulkTarget(rawCode, p.target);
    const c = await this.bulkCompute(this.db, actor, from, to);
    if (c.planHash !== p.planHash) throw new AppError(409, AREA_BULK_PLAN_CHANGED.code, AREA_BULK_PLAN_CHANGED.msg, undefined, { reason: AREA_BULK_PLAN_CHANGED.reason });
    const todo = c.rows.filter((r) => r.action !== 'skip');
    if (!this.port && todo.some((r) => c.needs.get(r.areaId))) throw docPending();
    const k = createHash('sha256').update(`${actor.id}:${key}`).digest('hex').slice(0, 32);
    const pending = new Set(todo.map((r) => r.areaId));
    const map = new Map<string, string>();
    const rows: AreaBulkResult['rows'] = [];
    // TP6202-03: 잠근 행이 계획 당시 그대로인지(원래 시스템 · rev) — 바뀌었으면 실행하지 않고 다시 계획할 대상으로 돌린다
    const lockPlanned = async (tx: DbTx, id: string) => {
      const { a, t } = await this.lockForWrite(tx, id, to.code);
      if (a.systemCode !== from.code || a.rev !== c.revs.get(id)) throw new BulkReplan();
      return { system: null, locked: { a, t } };
    };
    for (const r of c.rows) {
      if (r.action === 'skip') { rows.push({ areaId: r.areaId, name: r.name, result: 'skip', text: `${r.name} — 건너뜀(${r.skipWhy ?? ''})`, openId: null }); continue; }
      try {
        if (r.action === 'clone') {
          const out = await this.catalog.write(actor, origin, 'area.manage', (tx) => lockPlanned(tx, r.areaId), async (tx, { a, t }) => {
            const cr = await this.cloneIn(tx, actor, origin, a, t, a.name, `${k}:${a.id}`, pending);
            let off = false;
            if (p.offOriginals) {
              const fresh = (await areaRow(tx, a.id, true))!;
              const why = `‘${to.name}’ 시스템으로 복제함 — 복제본 ‘${cr.name}’`;
              const d = areaLifeGate('off', this.gateInput(fresh, await areaUseOf(tx, a.id, EMPTY_GRAPH), { why }));
              if (!d) {
                await tx.update(AREA).set({ off: true, offAt: sql`now()`, offBy: actor.id, offWhy: why, rev: fresh.rev + 1 }).where(eq(AREA.id, a.id));
                await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.off, target: tgt(a), why, sysCode: a.systemCode, before: { state: 'live' }, after: { state: 'off' } }, '사용 중지하');
                off = true;
              }
            }
            return { cr, off };
          });
          map.set(r.areaId, out.cr.cloneId);
          rows.push({ areaId: r.areaId, name: r.name, result: 'ok', text: `${r.name} — 복제${out.cr.converted ? ` · 타입 ${out.cr.converted}` : ''}${out.cr.relinked ? ` · 참조 ${out.cr.relinked} 이음` : ''}${out.cr.dropped ? ` · 참조 ${out.cr.dropped} 빠짐` : ''}${out.off ? ' · 원본 사용 중지' : ''}`, openId: out.cr.cloneId });
        } else {
          const out = await this.catalog.write(actor, origin, 'area.manage', (tx) => lockPlanned(tx, r.areaId), (tx, { a, t }) => this.moveIn(tx, actor, origin, a, t));
          map.set(r.areaId, r.areaId);
          rows.push({ areaId: r.areaId, name: r.name, result: 'ok', text: `${r.name} — 옮김${out.converted ? ` · 타입 ${out.converted}` : ''}${out.relinked ? ` · 참조 ${out.relinked} 이음` : ''}`, openId: r.areaId });
        }
      } catch (e) {
        // 실행자 권한 회수 · 세션 끊김(TP6202-04) — 남은 영역 · 후처리 · 요약 감사 없이 멈춘다(이미 끝난 영역은 각자 감사가 있다)
        if (actorGone(e)) throw e;
        if (e instanceof BulkReplan) {
          rows.push({ areaId: r.areaId, name: r.name, result: 'skip', text: `${r.name} — 건너뜀(${BULK_REPLAN_WHY})`, openId: null });
          continue;
        }
        const msg = e instanceof AppError ? String((e.getResponse() as { message?: string }).message ?? '') : '';
        rows.push({ areaId: r.areaId, name: r.name, result: 'fail', text: `${r.name} — ${r.action === 'clone' ? '복제' : '옮기기'} 실패${msg ? `(${msg})` : ''} · 원본은 그대로`, openId: null });
      }
    }
    // Y-03: 이번 회차에 만든 · 옮긴 영역끼리 원본을 가리키던 참조를 새 영역으로 다시 잇는다(대상 확정 전 — 대기).
    // 후처리도 실행 직전 실행자 재검사(TP6202-04 — catalog.write: 사용자 행 FOR SHARE → 세션 rev · area.manage). 회수됐으면 401 · 403으로 멈춘다
    const relinked = await this.relinkRun(actor, origin, map, k);
    let moved = 0;
    if (p.owners && map.size) moved = await this.addOwners(actor, origin, from, to);
    const done = rows.filter((x) => x.result === 'ok').length, failN = rows.filter((x) => x.result === 'fail').length, skipN = rows.filter((x) => x.result === 'skip').length;
    await this.catalog.write(actor, origin, 'area.manage', async () => ({ system: null, locked: null }), async (tx) => {
      await this.audit(tx, actor, origin, {
        act: '시스템 전체 업무 영역 옮기기', target: `${from.name} → ${to.name}`, sysCode: from.code,
        why: `완료 ${done} · 실패 ${failN} · 건너뜀 ${skipN}${relinked ? ` · 참조 ${relinked}개 다시 이음` : ''}${moved ? ` · 담당자 ${moved}명 배정` : ''} / ${rows.map((x) => x.text).join(' / ')}`.slice(0, 4000),
      }, '옮기');
    });
    const [left] = await this.db.select({ n: sql<number>`count(*)::int` }).from(AREA).where(and(eq(AREA.systemCode, from.code), eq(AREA.off, false), isNull(AREA.deletedAt)));
    return { rows, relinked, left: left?.n ?? 0 };
  }

  /** Y-03 — 회차 안 영역(map: 원본 → 지금 대상의 영역)의 작업본에서 원본을 가리키는 참조를 새 영역으로. 편집 중(edit)인 것만 */
  private async relinkRun(actor: Actor, origin: WriteOrigin, map: ReadonlyMap<string, string>, k: string): Promise<number> {
    if (!map.size || !this.port) return 0;
    const g = await refGraph(this.db);
    const names = new Map(g.nodes.map((n) => [n.id, n.name]));
    let n = 0;
    for (const nid of new Set(map.values())) {
      const v = g.vers.get(nid);
      if (!v || v.state !== 'edit') continue;
      const links: AreaRelink[] = [];
      for (const to of refsToOf(g, nid)) {
        const t = map.get(to);
        if (t && t !== nid && t !== to) links.push({ from: to, to: t, toName: names.get(t) ?? t });
      }
      if (!links.length) continue;
      const port = this.port;
      // 실행 직전 실행자 재검사(TP6202-04) — 재검사 실패(401 · 403)는 그대로 던지고, 포트 실패만 기록하고 다음으로
      n += await this.catalog.write(actor, origin, 'area.manage', async () => ({ system: null, locked: null }), async () => {
        try {
          return (await port.retype({ requestKey: `area_relink:${nid}:${k}`, doc: { areaId: nid, ver: v.ver }, retype: [], relink: links, actor: { id: actor.id, name: actor.name } }, rid(origin))).relinked;
        } catch (e) {
          this.log.warn(`모두 옮기기 참조 다시 잇기 실패 ${nid}: ${e instanceof Error ? e.message : String(e)}`);
          return 0;
        }
      });
    }
    return n;
  }

  /** Y-05 — 원래 시스템 담당자에게 대상 시스템 담당을 더한다(감사 한 건). 실행 직전 실행자 재검사(TP6202-04) */
  private async addOwners(actor: Actor, origin: WriteOrigin, from: SysInfo, to: SysInfo): Promise<number> {
    return this.catalog.write(actor, origin, 'area.manage', async () => ({ system: null, locked: null }), async (tx) => {
      const ow = await this.owners(tx, from.code);
      if (!ow.length) return 0;
      const added = await tx.insert(US).values(ow.map((u) => ({ userId: u.id, systemCode: to.code }))).onConflictDoNothing().returning({ u: US.userId });
      if (added.length) {
        await this.audit(tx, actor, origin, {
          act: '업무 담당자 시스템 배정', target: to.name, sysCode: to.code, why: `${from.name}의 업무 영역을 모두 옮겨 담당자 ${added.length}명에게 ${to.name} 담당을 더함(Y-05)`,
          before: null, after: { users: added.map((x) => x.u).sort(), system: to.code },
        }, '배정하');
      }
      return added.length;
    });
  }

  // ---- 모델러 정리 요청(W-7)

  async cleanupRequest(actor: Actor, rawId: string, body: unknown, origin: WriteOrigin): Promise<AreaRequestResult> {
    const p = parseRequestBody(body);
    const id = areaIdOrNull(rawId);
    const pre = id ? await areaRow(this.db, id) : null;
    // 담당 범위 판정(범위 밖 403 FORBIDDEN_SCOPE · 없음 404) — 지운(삭제 보관) 영역은 없는 영역
    const live = pre && !pre.deletedAt ? pre : null;
    const d0 = lookupDenyCode(this.catalog.ctx(live ? { [live.id]: live.systemCode } : {}), actor, 'model.edit', { area: id ?? rawId }, !!live);
    if (d0) throw this.catalog.deny(d0, '업무 영역 정리 요청', 'model.edit');
    return this.catalog.write(actor, origin, 'model.edit', async (tx) => ({ system: live!.systemCode, locked: await lockArea(tx, live!.id) }), async (tx, a) => {
      const { ctx, users } = await loadRulesCtx(tx);
      const actx = { ...ctx, systemOfArea: (x: string) => (x === a.id ? a.systemCode : ctx.systemOfArea(x)) };
      const fresh = users.get(actor.id);
      const use = await areaUseOf(tx, a.id, await refGraph(tx));
      const admins = [...users.values()].filter((u) => u.status !== 'stopped' && canUser(actx, u, 'area.manage'));
      const d = areaRequestGate({
        exists: !a.deletedAt && !a.off, roleChanged: !fresh, canManage: !!fresh && canUser(actx, fresh, 'area.manage'), modeler: !!fresh?.roles.includes('modeler'),
        canEditArea: !!fresh && canUser(actx, fresh, 'model.edit', { area: a.id }), review: use.review, admins: admins.length, why: p.why,
      });
      if (d) throw denyError(d);
      const kind = areaCleanupKind(use);
      const what = kind === 'off' ? '사용 중지' : '삭제';
      const why = p.why.trim();
      await orgNotify(tx, ctx, `area-req:${a.id}:${randomUUID()}`, admins.map((u) => u.id), 'appr', `업무 영역 ${what} 요청 — ${a.name}`, `${actor.name} · ${why}`,
        `/system?system=${encodeURIComponent(a.systemCode)}&area=${a.id}&act=off`);
      await this.catalog.audit(tx, actor, origin, { act: kind === 'off' ? AREA_LIFE_AUDIT.request_off : AREA_LIFE_AUDIT.request_delete, target: tgt(a), why, sysCode: a.systemCode, kind: 'admin' }, '요청하');
      return { kind, to: admins.length, message: `Admin에게 ‘${a.name}’ ${what} 요청을 보냈습니다 · 감사 로그에 기록` };
    });
  }
}

/** 모두 옮기기 — 잠근 행이 계획 당시와 달라 실행하지 않음(TP6202-03) */
class BulkReplan extends Error {}
export const BULK_REPLAN_WHY = '계획 뒤 바뀜 — 다시 계획하세요';
/** 실행자 재검사 실패(세션 끊김 · 권한 회수) */
function actorGone(e: unknown): boolean {
  if (!(e instanceof AppError)) return false;
  const code = (e.getResponse() as { code?: string }).code;
  return code === 'SESSION_REVOKED' || code === 'FORBIDDEN_STALE_PERMISSION';
}

/** 외래 키 위반(23503) — 드라이버 오류를 몇 겹 풀어 찾는다 */
function fkViolation(e: unknown): boolean {
  let c: unknown = e;
  for (let i = 0; i < 4 && c && typeof c === 'object'; i++) {
    if ((c as { code?: unknown }).code === '23503') return true;
    c = (c as { cause?: unknown }).cause;
  }
  return false;
}
