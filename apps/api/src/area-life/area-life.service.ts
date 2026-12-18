/**
 * 업무 영역 정리(T-P6-202 — 101 계약 area-life.openapi.json 구현): 보관함 · 정리 미리보기 · 사용 중지 · 삭제(30일 보관) · 다시 사용 · 되살리기 · 영구 삭제 ·
 * 자동 영구 삭제 · 옮기기 · 복제 미리보기 · 옮기기 · 복제 · 모두 옮기기 · 복제(계획 · 실행) · 모델러 정리 요청(W-7).
 * 목업: system.html 160 ~ 340줄 · assets/app.js 281 ~ 380 · 598 ~ 660줄. 설계 §13.1(30일 뒤 영구 삭제) — §13 우선.
 *
 * 순서(계약 X-04): 권한(가드 + 여기 실행 직전) → 트랜잭션: 대상 시스템(옮기기 · 복제) → 영역 행 잠금 → 실행자 재검사(CatalogService.write — 세션 rev · 권한 회수) → If-Match →
 * 이력 다시 모음(AreaUse) → rules areaLifeGate → 쓰기 → 감사(같은 트랜잭션 — 실패하면 전부 되돌림 · 500 SERVER_AUDIT_FAILED).
 * 권한은 PERMS 한 곳(@neodb/rules): area.manage(Admin) — 보관함 · 자동 영구 삭제는 model.view, 정리 요청은 model.edit + rules areaRequestGate.
 * 작업본을 고치는 옮기기 · 복제는 AREA_DOC_PORT(area-doc.port.ts · D-185) — 포트가 없으면 트랜잭션 전에 503 area_doc_pending.
 * 포트가 있으면 D-186 순서: tx1(잠금 · 판정 · 편집 막기 · DB 쓰기 · 감사 + 작업본 대기 표시) 커밋 → 포트 → tx2(반영 감사) · 실패면 보상 tx + 409 area_doc_failed.
 */
import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { insertAudit, schema, type DbTx } from '@neodb/db';
import {
  AREA_AUTO_PURGE_ACTOR, AREA_BULK_PLAN_CHANGED, AREA_LIFE_AUDIT, AREA_PURGE_HISTORY_POLICIES, AREA_PURGE_HISTORY_POLICY_DEFAULT, AREA_PURGE_HISTORY_POLICY_ENV,
  HOLD_DAYS_ENV, areaLifeDone, holdDays, holdExpired, holdLeftText, holdPurgeAt, holdPurgeDate,
  type Actor, type AreaArchive, type AreaArchiveItem, type AreaBulkPlan, type AreaBulkResult, type AreaCleanupPreview, type AreaCloneResult,
  type AreaLifeAct, type AreaLifeResult, type AreaMovePreview, type AreaMoveResult, type AreaPurgeExpiredResult, type AreaPurgeHistoryPolicy, type AreaPurgedItem,
  type AreaRequestResult, type AreaUse,
} from '@neodb/domain';
import {
  areaBulkOrder, areaBulkPlan, areaCleanupKind, areaLifeGate, areaLifePreviewGate, areaLifeState, areaMoveMode, areaRequestGate, canUser, denyCodeOf, lookupDenyCode,
  type AreaBulkFacts, type AreaLifeGateInput,
} from '@neodb/rules';
import { areaRevertKey } from '@neodb/model-doc';
import { InjectDb, type Db } from '../common/db.provider.js';
import { AppError, fail } from '../common/errors.js';
import { loadRulesCtx } from '../approvals/approvals.sql.js';
import { CatalogService, editorCounter, type WriteOrigin } from '../catalog/catalog.service.js';
import { parseIfMatch, systemCodeOrNull } from '../catalog/catalog-input.js';
import { isModelerCandidate } from '../catalog/modeler-candidates.js';
import { orgNotify } from '../org/org-store.js';
import { systemTypeMap } from '../model-imports/plan-context.js';
import { loadLogicalTypes } from '../types/type-rows.js';
import { AreaDocKeyLocks } from './area-doc-lock.js';
import {
  AREA_DOC_PORT, AreaDocPortError, AreaDocPortRef, type AreaCloneRequest, type AreaDocPort, type AreaDocRef, type AreaRelink, type AreaRetypeRequest,
} from './area-doc.port.js';
/** 작업본 변경 결과 수(포트 응답) */
type AreaDocCounts = { converted: number; relinked: number; dropped: number };
type DocResult = AreaDocCounts & { off?: boolean };
import {
  cloneRefPlan, denyError, denyOf, docPending, moveRefPlan, parseBulkBody, parseCleanupBody, parseCloneBody, parseEmptyBody, parseMoveBody, parsePurgeBody,
  parseRequestBody, parseTargetQuery, planHashOf, requestRoleDeny, typePlan, type DocEnt, type SysTypes,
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
type SysInfo = { code: string; name: string; dbms: string; off: boolean; deletedAt: Date | null; rev: number };

@Injectable()
export class AreaLifeService {
  private readonly log = new Logger('AreaLifeService');
  constructor(
    @InjectDb() private readonly db: Db, private readonly catalog: CatalogService, @Inject(AREA_DOC_PORT) private readonly docs: AreaDocPortRef,
    private readonly keyLocks: AreaDocKeyLocks,
  ) {}

  private get port(): AreaDocPort | null { return this.docs.port; }

  /** D-186 ④ 앱이 뜨면 이전 프로세스가 남긴 작업본 대기를 정리한다(기다리지 않음) */
  onApplicationBootstrap(): void {
    void this.recoverQuietly();
  }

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

  /**
   * F-1904 · D-196: 다시 사용 · 되살리기는 영역이 속한 시스템을 먼저 잠근다(공통 순서 시스템 → 영역 — 시스템 사용 중지와 엇갈려 '꺼진 시스템 아래 사용 중 영역'이 생기지 않게).
   * 잠그기 전에 영역의 시스템 코드를 읽고(없으면 undefined — 영역 잠금이 NOT_FOUND), 잠근 뒤 ownSystem이 같은 시스템인지 다시 본다.
   */
  private async areaSystemCode(rawId: string): Promise<string | undefined> {
    const id = areaIdOrNull(rawId);
    if (!id) return undefined;
    const [r] = await this.db.select({ code: AREA.systemCode }).from(AREA).where(eq(AREA.id, id));
    return r?.code;
  }
  /** 잠근 시스템 → 판정 입력. 그 사이 영역이 다른 시스템으로 옮겨졌으면 낡은 요청(rev도 바뀜) */
  private ownSystem(a: LockedArea, t: SysInfo | null): NonNullable<AreaLifeGateInput['system']> {
    if (!t || t.code !== a.systemCode) throw fail('CONFLICT_STALE_REVISION');
    return { name: t.name, state: areaLifeState(t) };
  }

  private gateInput(a: LockedArea, use: AreaUse, extra: Partial<AreaLifeGateInput> = {}): AreaLifeGateInput {
    return { exists: true, state: areaLifeState(a), use, canManage: true, roleChanged: false, now: new Date(), purgeAt: a.purgeAt, name: a.name, ...extra };
  }
  private check(act: AreaLifeAct, i: AreaLifeGateInput): void {
    const d = areaLifeGate(act, i);
    if (d) throw denyError(d);
  }

  private async system(db: Q, code: string, lock = false): Promise<SysInfo | null> {
    const q = db.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, off: SYS.off, deletedAt: SYS.deletedAt, rev: SYS.rev }).from(SYS).where(eq(SYS.code, code));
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
  private async audit(tx: DbTx, actor: Actor | null, origin: WriteOrigin | null, a: { act: string; target: string; why: string; sysCode: string; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }, verb: string, sysActor: { id: string; name: string } | null = null) {
    if (actor && origin) return this.catalog.audit(tx, actor, origin, { ...a, kind: 'admin', before: (a.before ?? null) as never, after: (a.after ?? null) as never }, verb);
    try {
      // 실행자 없음 — sysActor(자동 영구 삭제는 AREA_AUTO_PURGE_ACTOR · T-P6-405 · D-190), 그 밖(작업본 복구 등)은 지금처럼 null
      await insertAudit(tx, { actor: sysActor ? { ...sysActor } : null, ip: null, kind: 'admin', act: a.act, target: a.target, why: a.why, sysCode: a.sysCode, before: (a.before ?? null) as never, after: (a.after ?? null) as never });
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
    const s = await this.system(this.db, code);
    return {
      off: items.filter((i) => i.state === 'off'), deleted: items.filter((i) => i.state === 'deleted'), holdDays: holdDaysNow(),
      system: { name: s?.name ?? code, state: s ? areaLifeState(s) : 'deleted' },
    };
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

  /** 영역 상태가 바뀐 쓰기가 커밋된 뒤 collab에 알린다(T-P6-407 · D-194 ②) — 막힌 요청(던짐)은 알리지 않는다 */
  private async notified(origin: WriteOrigin, p: Promise<AreaLifeResult>): Promise<AreaLifeResult> {
    const r = await p;
    await this.notifyArea(r.areaId, origin);
    return r;
  }

  /** 영역 상태 바뀜 알림 — 포트가 없거나(COLLAB_RPC_URL 없음) 실패해도 로그만(collab은 쓰기를 받을 때 영역 상태를 다시 본다 — 안전망) */
  private async notifyArea(areaId: string, origin: WriteOrigin | null): Promise<void> {
    const port = this.port;
    if (!port?.areaChanged) return;
    try {
      await port.areaChanged(areaId, origin ? rid(origin) : randomUUID());
    } catch (e) {
      this.log.warn(`영역 상태 알림 실패 ${areaId}: ${errText(e)} — collab은 쓰기 때 영역 상태를 다시 본다`);
    }
  }

  async cleanup(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    const p = parseCleanupBody(body);
    const rev = parseIfMatch(ifMatch);
    return this.notified(origin, this.manage(actor, origin, '업무 영역 정리', rawId, async (tx, a) => {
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
    }));
  }

  async restore(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    parseEmptyBody(body);
    const rev = parseIfMatch(ifMatch);
    this.manageGate(actor, '업무 영역 다시 사용');
    const sysCode = await this.areaSystemCode(rawId);
    return this.notified(origin, this.manage(actor, origin, '업무 영역 다시 사용', rawId, async (tx, a, t) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const system = this.ownSystem(a, t);
      const use = await areaUseOf(tx, a.id, EMPTY_GRAPH);
      const taken = !a.deletedAt && !!(await tx.select({ id: AREA.id }).from(AREA)
        .where(and(eq(AREA.systemCode, a.systemCode), eq(AREA.name, a.name), ne(AREA.id, a.id), isNull(AREA.deletedAt))).limit(1)).length;
      this.check('restore', this.gateInput(a, use, { nameTaken: taken, system }));
      await tx.update(AREA).set({ off: false, offAt: null, offBy: null, offWhy: null, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
      await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.restore, target: tgt(a), why: `사용 중지에서 다시 사용${a.offWhy ? ` · 중지 사유 ${a.offWhy}` : ''}`, sysCode: a.systemCode, before: { state: 'off' }, after: { state: 'live' } }, '다시 사용하');
      return { areaId: a.id, name: a.name, state: 'live', purgeDate: null, rev: a.rev + 1, message: areaLifeDone('restore', { name: a.name }) };
    }, () => denyOf('name_taken_restore'), sysCode));
  }

  async revive(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    parseEmptyBody(body);
    const rev = parseIfMatch(ifMatch);
    let name = '';
    this.manageGate(actor, '업무 영역 되살리기');
    const sysCode = await this.areaSystemCode(rawId);
    return this.notified(origin, this.manage(actor, origin, '업무 영역 되살리기', rawId, async (tx, a, t) => {
      name = a.name;
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      const system = this.ownSystem(a, t);
      const use = await areaUseOf(tx, a.id, EMPTY_GRAPH);
      const taken = !!(await tx.select({ id: AREA.id }).from(AREA)
        .where(and(eq(AREA.systemCode, a.systemCode), eq(AREA.name, a.name), ne(AREA.id, a.id), isNull(AREA.deletedAt))).limit(1)).length;
      this.check('revive', this.gateInput(a, use, { nameTaken: taken, system }));
      const pd = holdPurgeDate(a.purgeAt);
      await tx.update(AREA).set({ off: false, offAt: null, offBy: null, offWhy: null, deletedAt: null, deletedBy: null, purgeAt: null, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
      await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.revive, target: tgt(a), why: `삭제(30일 보관)에서 되살림 · 예정일 ${pd}`, sysCode: a.systemCode, before: { state: 'deleted', purgeDate: pd }, after: { state: 'live' } }, '되살리');
      return { areaId: a.id, name: a.name, state: 'live', purgeDate: null, rev: a.rev + 1, message: areaLifeDone('revive', { name: a.name }) };
    }, () => denyOf('name_taken_revive', `같은 이름 ‘${name}’의 업무 영역이 있어 되살릴 수 없습니다 — 그 영역 이름을 먼저 바꾸세요`), sysCode));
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
      }, '영구 삭제하', AREA_AUTO_PURGE_ACTOR);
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
    '영구 삭제하', AREA_AUTO_PURGE_ACTOR); // by 없음 = 자동 — 감사 한 사람 ‘시스템’(T-P6-405 · D-190)
    return { areaId: a.id, name: a.name, systemCode: a.systemCode };
  }

  async purge(actor: Actor, rawId: string, ifMatch: string | undefined, body: unknown, origin: WriteOrigin): Promise<AreaLifeResult> {
    const p = parsePurgeBody(body);
    const rev = parseIfMatch(ifMatch);
    return this.notified(origin, this.manage(actor, origin, '업무 영역 영구 삭제', rawId, async (tx, a) => {
      if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
      purgeHistoryPolicy(process.env, (m) => this.log.warn(m));
      await lockVersions(tx, a.id);
      const use = await areaUseOf(tx, a.id, await refGraph(tx));
      this.check('purge', this.gateInput(a, use, { confirm: p.confirm }));
      await this.purgeIn(tx, a, use, { actor, origin });
      return { areaId: a.id, name: a.name, state: 'gone', purgeDate: null, rev: null, message: areaLifeDone('purge', { name: a.name }) };
    }));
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
    const all = await this.db.select({ code: SYS.code, name: SYS.name, dbms: SYS.dbms, off: SYS.off, deletedAt: SYS.deletedAt, rev: SYS.rev }).from(SYS).orderBy(desc(SYS.createdAt), asc(SYS.code));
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
  private async moveIn(tx: DbTx, actor: Actor, origin: WriteOrigin, a: LockedArea, t: SysInfo | null, held: DocHold[], why?: string): Promise<AreaMoveResult & { needed: boolean; job: DocJob | null }> {
    await lockVersions(tx, a.id);
    const g = await refGraph(tx);
    const use = await areaUseOf(tx, a.id, g);
    const nameTaken = !!t && !!(await this.nameIn(tx, t.code, a.name, a.id));
    this.check('move', this.gateInput(a, use, { target: this.targetOf(t, a), nameTaken }));
    const p = await this.movePlanOf(tx, a, g, t!);
    const needed = p.tp.changes.length > 0 || p.mv.relink.length > 0;
    if (needed && !this.port) throw docPending();
    // D-186 ① 작업본 변경이 있으면 커밋 전에 그 문서 편집을 막는다(실패면 이 트랜잭션 전체 되돌림 — 아무것도 안 바뀜). 포트 호출은 커밋 뒤(finishDoc)
    const doc = { areaId: a.id, ver: p.ver };
    const key = `area_move:${a.id}:${a.rev}`;
    if (needed) await this.holdDoc(held, key, [doc], origin);
    const un = await tx.delete(UA).where(eq(UA.areaId, a.id)).returning({ u: UA.userId, by: UA.by, at: UA.at });
    if (un.length) {
      await this.audit(tx, actor, origin, {
        act: AREA_LIFE_AUDIT.unassign, target: tgt(a), why: `영역을 다른 시스템으로 옮겨 할당 ${un.length}건을 지움(FB-7, F7-04)`, sysCode: a.systemCode, before: { users: un.map((x) => x.u).sort() }, after: null,
      }, '옮기');
    }
    const converted = p.tp.changes.length, relinked = p.mv.relinkedEnts;
    const job: DocJob | null = needed ? {
      kind: 'move', key, areaId: a.id, name: a.name, from: a.systemCode, to: t!.code, rev: a.rev + 1, users: un.map((x) => ({ u: x.u, by: x.by, at: new Date(x.at).toISOString() })).sort((x, y) => (x.u < y.u ? -1 : 1)), sysCode: a.systemCode,
      req: { requestKey: key, doc, retype: p.tp.changes, relink: p.mv.relink, actor: docActor(actor, origin), audit: { sysCode: t!.code, ip: origin.ip } },
    } : null;
    await tx.update(AREA).set({ systemCode: t!.code, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
    await this.audit(tx, actor, origin, {
      act: AREA_LIFE_AUDIT.move, target: tgt(a), why: `${p.src.name} → ${t!.name}${converted ? ` · 컬럼 타입 ${converted}개 변환` : ''}${relinked ? ` · 참조 ${relinked}개 다시 이음` : ''}${why ? ` · ${why}` : ''}`,
      sysCode: a.systemCode, before: { system: a.systemCode }, after: { system: t!.code, ...(job ? { doc: pendingMark(job) } : {}) },
    }, '옮기');
    return { areaId: a.id, target: t!.code, converted, relinked, unassigned: un.length, message: areaLifeDone('move', { name: a.name, system: t!.name, converted }), needed, job };
  }

  /**
   * D-186 ① 문서 편집 막기 — 부르기 전에 held에 적어 실패 · 끝에서 푼다((수정 1 TP6303-05) collab에는 걸렸는데 응답만 유실돼도 tx1 실패 뒤 풀기를 보낸다).
   * 막기를 못 걸면 409 area_doc_failed(트랜잭션 되돌림)
   */
  private async holdDoc(held: DocHold[], key: string, docs: AreaDocRef[], origin: WriteOrigin): Promise<void> {
    held.push({ key, docs });
    try {
      await this.port!.hold(key, docs, true, rid(origin));
    } catch (e) {
      throw docFailed(e);
    }
  }
  private async releaseHolds(held: readonly DocHold[], origin: WriteOrigin): Promise<void> {
    for (const h of held) await this.port?.hold(h.key, h.docs, false, rid(origin)).catch((e) => this.log.warn(`작업본 막기 풀기 실패 ${h.key}: ${errText(e)}`));
  }

  /**
   * D-186 ② ~ ③ 커밋 뒤 작업본 반영. 성공 → tx2(반영 감사 doc.state done · 복제 멱등 끝남 기록 · 모두 처리 원본 사용 중지) → 실제 수.
   * (수정 1 TP6303-03) 작업 키별로 직렬화한다(권고 잠금 — keyLocked) — 복구 · 같은 키 재시도 · 다른 복구가 같은 대기 일을 함께 처리하지 않게.
   * 잠근 뒤 최종 상태(반영 · 되돌림 감사)를 다시 보고, 이미 끝났으면 그 결과만 쓴다(반영 감사를 겹쳐 쓰지 않고, 성공한 일을 되돌리지 않음).
   * mode recover = 복구(recoverAreaDocs — actor · origin null = 시스템 감사): 잠금을 기다리지 않고(잡혀 있으면 DocBusy — 건너뜀) 보내기 전에 막기를 다시 건다(TP6303-05).
   * mode resume = 대기 일의 같은 키 재시도(resumeClone): 잠금을 기다린 뒤 최종 상태를 보고, 포트 호출 전에 막기를 다시 건다(수정 2 TP6303-RR1-04 — collab 재시작 · 기한 만료).
   * 원본 사용 중지(job.off)는 반영 감사와 함께 한 번만 처리한다. 이미 끝난 키에서 다시 남길 수 있는 것은 단건 복제의 멱등 응답뿐이다.
   */
  private async finishDoc(actor: Actor | null, origin: WriteOrigin | null, job: DocJob, done?: (tx: DbTx, c: AreaDocCounts) => Promise<void>, mode: DocMode = 'normal'): Promise<DocResult> {
    const out = await this.keyLocked(job.key, mode !== 'recover', () => this.finishDocLocked(actor, origin, job, done, mode));
    if (!out) throw new DocBusy();
    return out.v;
  }

  /**
   * 모두 처리 복제의 원본 사용 중지(TP6303-08 · RR1-05) — tx2 안(반영 감사와 한 커밋). 막는 조건이면 그대로 두고 false.
   * 실행자가 없으면(복구) 사용 중지한 사람 = 원래 실행자(job.req.actor) · 감사는 시스템
   */
  private async offOriginal(tx: DbTx, actor: Actor | null, origin: WriteOrigin | null, job: Extract<DocJob, { kind: 'clone' }>): Promise<boolean> {
    const fresh = await lockArea(tx, job.areaId);
    const why = job.off!;
    if (areaLifeGate('off', this.gateInput(fresh, await areaUseOf(tx, fresh.id, EMPTY_GRAPH), { why }))) return false;
    await tx.update(AREA).set({ off: true, offAt: sql`now()`, offBy: actor?.id ?? job.req.actor.id, offWhy: why, rev: fresh.rev + 1 }).where(eq(AREA.id, fresh.id));
    await this.audit(tx, actor, origin, { act: AREA_LIFE_AUDIT.off, target: tgt(fresh), why, sysCode: fresh.systemCode, before: { state: 'live' }, after: { state: 'off' } }, '사용 중지하');
    return true;
  }

  /**
   * 키 잠금 안 — ① 최종 상태 재확인 ② 포트(같은 requestKey) ③ 실패 종류별:
   *  확정 거절(rejected) · 실행자 재검사 실패(revoked · forbidden) = collab이 바꾸지 않음 → 보상 tx → 막기 풂 → 409 area_doc_failed(재검사 실패는 401 · 403 그대로 — TP6303-07)
   *  결과 불명(unknown — TP6303-02) → 같은 키의 커밋을 DB(change_batches.request_key)로 확인: 있으면 완료로, 없으면 같은 키 되돌림(area_revert — 늦게 온 원래 묶음도
   *  collab이 적용하지 않게 하는 표시) 뒤 보상 → 409. 되돌림 결과도 불명이면 DB를 건드리지 않고 대기로 둔다(503 area_doc_pending — 복구가 다시 본다).
   * ④ tx2 실패(Y-02) → 같은 키 되돌림 → 되돌렸으면 보상, 뒤 편집이 있어 collab이 거절하면(changed_after — TP6303-01) DB를 건드리지 않고 실패만 감사,
   *  되돌림 결과 불명이면 대기로 둔다(복구가 같은 키로 다시 보내 재응답 → tx2).
   */
  private async finishDocLocked(actor: Actor | null, origin: WriteOrigin | null, job: DocJob, done: ((tx: DbTx, c: AreaDocCounts) => Promise<void>) | undefined, mode: DocMode): Promise<DocResult> {
    const fin = await this.docFinal(job.key);
    if (fin) {
      if (fin.act === DOC_UNDO_ACT) throw docFailed(new AreaDocPortError('이미 되돌린 작업본 일입니다'));
      const c = countsOf(fin.after, job);
      if (done) await this.tx2Of(actor, origin, (tx) => done(tx, c));
      return c;
    }
    const port = this.port;
    if (!port) throw docUnsettled();
    const req = origin ? rid(origin) : randomUUID();
    const docs = [docOf(job)];
    const again = mode !== 'normal';
    if (again) {
      // TP6303-05 · RR1-04 — 대기 일을 다시 볼 때(복구 · 같은 키 재시도) 막기가 풀렸을 수 있다(기한 · collab 재시작): 잠금 아래 최종 상태를 본 뒤(위)
      // 같은 키로 다시 걸고(기한 새로) 보낸다. 못 걸면 대기로 둔다
      try { await port.hold(job.key, docs, true, req); } catch (e) { this.log.warn(`작업본 대기 막기 다시 걸기 실패 ${job.key}: ${errText(e)}`); throw docUnsettled(); }
    }
    let c: AreaDocCounts | null;
    let replayed = again; // 재응답(이미 커밋된 묶음)은 collab이 막기를 풀지 않는다 — 끝에서 푼다
    try {
      c = await this.sendDoc(port, job, req);
    } catch (e) {
      const kind = e instanceof AreaDocPortError ? e.kind : 'unknown';
      // (수정 2 TP6303-RR1-01 · 02) 실패 종류와 상관없이 같은 키의 커밋 · 되돌림을 DB로 먼저 본다 — 앞 시도(응답 유실 · 대기 재처리)가 이미 커밋했을 수 있다
      const st = await this.docState(job);
      if (st.reverted) {
        // 되돌림 묶음이 커밋됨(원래 묶음이 있었든 없었든 작업본은 원래대로) — 원래 성공으로 보지 않고 DB도 보상
        await this.compensate(actor, origin, job, `작업본을 같은 키로 이미 되돌림(${errText(e)})`);
        await port.hold(job.key, docs, false, req).catch(() => undefined);
        throw docFailed(e);
      }
      if (kind !== 'unknown') {
        if (st.counts) {
          // 앞 시도가 커밋됐는데 이번 응답은 거절(실행자 회수 · 권한 회수 등) — 작업본만 대상 시스템 기준으로 남지 않게 같은 키를 되돌리고(시스템 복구 권한)
          // 그 결과에 맞춰 DB를 보상한다. 응답은 원래 실패(401 · 403 · 409). 되돌림 결과 불명이면 DB를 건드리지 않고 대기(복구가 다시 본다)
          const rv = await this.revertDoc(port, job, req);
          if (rv === 'unknown') throw kind === 'revoked' || kind === 'forbidden' ? docFailed(e) : docUnsettled();
          await this.compensate(actor, origin, job, `작업본이 커밋된 뒤 재요청 거절 — 같은 키 ${rv === 'reverted' ? '되돌림' : '되돌림 거절(뒤 편집)'}(${errText(e)})`, rv === 'reverted');
          throw docFailed(e);
        }
        await this.compensate(actor, origin, job, `작업본을 고치지 못함(${errText(e)})`);
        await port.hold(job.key, docs, false, req).catch(() => undefined);
        throw docFailed(e);
      }
      c = st.counts;
      replayed = !!c; // 커밋이 없으면 아래 revertDoc이 확정된 결과에서 막기를 푼다
      if (!c) {
        const rv = await this.revertDoc(port, job, req);
        if (rv === 'unknown') throw docUnsettled();
        if (rv === 'reverted') {
          await this.compensate(actor, origin, job, `작업본 결과 불명 — 같은 키를 되돌림(${errText(e)})`);
          throw docFailed(e);
        }
        // collab이 되돌림을 거절(뒤 편집) — 그 사이 원래 묶음이 커밋됐으면 완료로, 아니면 DB를 건드리지 않고 실패만 남긴다
        c = (await this.docState(job)).counts;
        if (!c) {
          await this.compensate(actor, origin, job, `작업본 결과 불명 · 되돌림 거절(${errText(e)})`, false);
          throw docFailed(e);
        }
      }
    }
    if (replayed) await port.hold(job.key, docs, false, req).catch(() => undefined);
    const counts = c;
    let off: boolean | undefined;
    try {
      await this.tx2Of(actor, origin, async (tx) => {
        await this.audit(tx, actor, origin, {
          act: DOC_DONE_ACT, target: job.kind === 'move' ? `${job.name} (${job.areaId})` : `${job.name} (${job.cloneId})`, sysCode: job.kind === 'move' ? job.to : job.sysCode,
          why: `${job.kind === 'move' ? '옮기기' : '복제'} 작업본 반영 · 컬럼 타입 ${counts.converted}개 변환 · 참조 ${counts.relinked}개 다시 이음${counts.dropped ? ` · 참조 ${counts.dropped}개 제외` : ''}`,
          before: null, after: { doc: { state: 'done', key: job.key }, ...counts },
        }, job.kind === 'move' ? '옮기' : '복제하');
        if (job.kind === 'clone' && job.off) off = await this.offOriginal(tx, actor, origin, job);
        if (done) await done(tx, counts);
      });
    } catch (e) {
      // Y-02 — 작업본은 바뀌었는데 DB 단계를 못 남겼다: 같은 키를 되돌리고 보상한다
      this.log.warn(`작업본 반영 뒤 DB 단계 실패 ${job.key}: ${errText(e)} — 작업본 되돌림`);
      const rv = await this.revertDoc(port, job, req);
      if (rv === 'unknown') this.log.error(`작업본 되돌림 결과 불명 ${job.key} — 대기로 남김(복구가 같은 키로 다시 본다)`);
      else await this.compensate(actor, origin, job, `작업본 반영 뒤 DB 단계 실패(${errText(e)})`, rv === 'reverted');
      throw e;
    }
    if (off === true) await this.notifyArea(job.areaId, origin); // 모두 처리 원본 사용 중지 — 열린 작업본도 조회 전용으로(T-P6-407)
    return off === undefined ? counts : { ...counts, off };
  }

  /** 포트 호출(같은 requestKey — collab 재응답 = 첫 결과) */
  private async sendDoc(port: AreaDocPort, job: DocJob, req: string): Promise<AreaDocCounts> {
    if (job.kind === 'move') {
      const r = await port.retype(job.req, req);
      return { converted: r.converted, relinked: r.relinked, dropped: 0 };
    }
    return port.cloneDoc(job.req, req);
  }

  /**
   * 같은 키 되돌림(area_revert) — reverted = 되돌림(앞선 묶음이 없었으면 바꾸지 않고 표시만 — collab이 늦게 온 원래 묶음을 409로 거절),
   * changed = collab이 거절(앞선 묶음 뒤에 저장된 편집 — changed_after 등, 그대로 둠), unknown = 결과 불명
   */
  private async revertDoc(port: AreaDocPort, job: DocJob, req: string): Promise<'reverted' | 'changed' | 'unknown'> {
    const doc = docOf(job);
    let result: 'reverted' | 'changed' = 'reverted';
    try {
      await port.revert({ of: job.key, doc, actor: job.req.actor, audit: job.req.audit }, req);
    } catch (e) {
      if (!(e instanceof AreaDocPortError) || e.kind === 'unknown') {
        this.log.error(`작업본 되돌림 결과 불명 ${job.key}: ${errText(e)}`);
        return 'unknown';
      }
      this.log.warn(`작업본 되돌림 거절 ${job.key}: ${errText(e)} — 그대로 둠(수동 확인)`);
      result = 'changed';
    }
    await port.hold(job.key, [doc], false, req).catch((e) => this.log.warn(`작업본 막기 풀기 실패 ${job.key}: ${errText(e)}`));
    return result;
  }

  /**
   * (TP6303-03) 작업 키별 직렬화 — 권고 잠금(트랜잭션 잠금 · 행은 잠그지 않아 collab 묶음과 겹치지 않음)을 쥔 채 fn. wait false면 잡혀 있을 때 null.
   * (수정 2 TP6303-RR1-03) 잠금 연결은 요청 풀과 따로(AreaDocKeyLocks) — fn이 요청 풀 연결을 구해도 풀 고갈 교착이 없다
   */
  private async keyLocked<T>(key: string, wait: boolean, fn: () => Promise<T>): Promise<{ v: T } | null> {
    return this.keyLocks.run(key, wait, fn);
  }

  /** 그 키의 최종 상태(반영 · 되돌림 감사) — 키는 일마다 하나(옮기기 = 영역 · rev, 복제 = 복제본 id 포함) */
  private async docFinal(key: string): Promise<{ act: string; after: Record<string, unknown> } | null> {
    return rowsOf<{ act: string; after: Record<string, unknown> }>(await this.db.execute(sql`select act, after from audit.events
      where act in (${DOC_DONE_ACT}, ${DOC_UNDO_ACT}) and after->'doc'->>'key' = ${key} order by id desc limit 1`))[0] ?? null;
  }

  /**
   * (TP6303-02 · RR1-01 · 02) 포트 실패 뒤 — collab이 그 키 묶음을 커밋했나(change_batches.request_key, collab과 같은 DB) · 같은 키 되돌림(area_revert:<키>)도 커밋됐나.
   * counts = 원래 묶음 결과 수(collab 감사 after.areaDoc · 없으면 계획 수, 커밋 없으면 null) · reverted = 되돌림 묶음 있음(원래 성공보다 우선)
   */
  private async docState(job: DocJob): Promise<{ counts: AreaDocCounts | null; reverted: boolean }> {
    const [r] = rowsOf<{ has: boolean; c: AreaDocCounts | null; rv: boolean }>(await this.db.execute(sql`select
        exists(select 1 from model.change_batches cb where cb.request_key = ${job.key}) as has,
        (select a.after->'areaDoc' from model.change_batches cb join audit.events a on a.after->>'changeBatchId' = cb.id::text where cb.request_key = ${job.key} order by a.id limit 1) as c,
        exists(select 1 from model.change_batches t where t.request_key = ${areaRevertKey(job.key)}) as rv`));
    return { counts: r?.has ? (r.c ?? plannedCounts(job)) : null, reverted: !!r?.rv };
  }

  /** tx2 — 실행자가 있으면 실행 직전 재검사(catalog.write: 세션 rev · area.manage — TP6202-04), 복구는 그냥 트랜잭션 */
  private async tx2Of(actor: Actor | null, origin: WriteOrigin | null, fn: (tx: DbTx) => Promise<void>): Promise<void> {
    if (actor && origin) await this.catalog.write(actor, origin, 'area.manage', async () => ({ system: null, locked: null }), (tx) => fn(tx));
    else await this.db.transaction(fn);
  }

  /**
   * D-186 보상 tx — 자기가 바꾼 칸만, 행을 다시 잠가 rev로 확인한 뒤 되돌린다. 옮기기 = 원래 시스템 · 지운 할당 복원 · rev+1, 복제 = 새 영역 행 삭제(이력 없음).
   * 그 사이 다른 변경이 있었으면(rev · 시스템 다름 · 복제본에 이력) 되돌리지 않고 감사(result failed) · 로그로 남긴다. 어느 쪽이든 대기 표시를 닫는다(doc.state reverted).
   * (수정 1 TP6303-01) 복제본은 지우기 전에 잠금(영역 행 → 버전 행 — collab 저장은 버전 행 잠금 아래) 아래에서 복제 당시 rev · 작업본 순번을 대조한다:
   * 이 일의 묶음(복제 · 그 되돌림) 밖의 저장된 갱신이나 새 버전이 있으면 지우지 않는다(연쇄 삭제로 사용자 편집이 사라지지 않게).
   * touchDb false = 작업본을 되돌리지 못해(뒤 편집) DB도 그대로 두고 실패만 감사.
   */
  private async compensate(actor: Actor | null, origin: WriteOrigin | null, job: DocJob, why: string, touchDb = true): Promise<void> {
    try {
      await this.db.transaction(async (tx) => {
        let done = false;
        if (!touchDb) {
          // 작업본에 뒤 편집이 있어 되돌리지 못함 — DB도 그대로(작업본과 맞춤)
        } else if (job.kind === 'move') {
          const a = await areaRow(tx, job.areaId, true);
          if (a && a.rev === job.rev && a.systemCode === job.to) {
            await tx.update(AREA).set({ systemCode: job.from, rev: a.rev + 1 }).where(eq(AREA.id, a.id));
            if (job.users.length) await tx.insert(UA).values(job.users.map((x) => ({ userId: x.u, areaId: a.id, by: x.by, at: new Date(x.at) }))).onConflictDoNothing();
            done = true;
          }
        } else {
          const a = await areaRow(tx, job.cloneId, true);
          if (a && (job.rev === undefined || a.rev === job.rev)) {
            await lockVersionsThenHeads(tx, a.id);
            if (!(await this.cloneTouched(tx, job))) {
              try {
                await tx.transaction(async (sp) => { await sp.delete(AREA).where(eq(AREA.id, a.id)); });
                done = true;
              } catch (e) {
                if (!fkViolation(e)) throw e;
              }
            }
          }
        }
        await this.audit(tx, actor, origin, {
          act: DOC_UNDO_ACT, target: job.kind === 'move' ? `${job.name} (${job.areaId})` : `${job.name} (${job.cloneId})`, sysCode: job.kind === 'move' ? job.from : job.sysCode,
          why: `${why} — ${done ? (job.kind === 'move' ? '원래 시스템으로 되돌림' : '복제본을 지움') : '그 사이 바뀌어 되돌리지 못함(수동 확인)'}`,
          before: job.kind === 'move' ? { system: job.to } : { id: job.cloneId }, after: { doc: { state: 'reverted', key: job.key }, ...(job.kind === 'move' && done ? { system: job.from, users: job.users } : {}), undone: done },
        }, '되돌리');
        if (!done) this.log.error(`작업본 실패 보상 못 함 ${job.key} — 그 사이 영역이 바뀜(수동 확인)`);
      });
    } catch (e) {
      this.log.error(`작업본 실패 보상 트랜잭션 실패 ${job.key}: ${errText(e)} — 대기 표시가 남아 복구(recoverAreaDocs)가 다시 본다`);
    }
  }

  /** (TP6303-01) 복제본 작업본에 이 일의 묶음(복제 · 그 되돌림) 밖의 저장된 갱신이 있나 · v1 밖의 버전이 있나 — 버전 행을 잠근 뒤 부른다 */
  private async cloneTouched(tx: DbTx, job: Extract<DocJob, { kind: 'clone' }>): Promise<boolean> {
    const [r] = rowsOf<{ x: boolean }>(await tx.execute(sql`select exists(select 1 from model.ydoc_updates u where u.area_id = ${job.cloneId}
        and not exists (select 1 from model.change_batches cb where cb.area_id = u.area_id and cb.ver = u.ver and cb.request_key in (${job.key}, ${areaRevertKey(job.key)})
          and u.seq between cb.seq_from and coalesce(cb.seq_to, cb.seq_from)))
      or exists(select 1 from model.model_versions v where v.area_id = ${job.cloneId} and v.ver <> ${job.req.to.ver}) as x`));
    return !!r?.x;
  }

  /**
   * D-186 ④ 복구 — 커밋 뒤 포트 전에 api가 멈춰 대기 표시(감사 after.doc.state pending)만 남은 일을 같은 requestKey로 다시 보낸다(collab 재응답 = 첫 결과).
   * 실패면 보상. 끝난 · 되돌린 표시(done · reverted)가 있는 키는 건너뛴다. ageSec = 이보다 오래된 대기만(진행 중인 요청과 겹치지 않게).
   */
  async recoverAreaDocs(ageSec = AREA_DOC_RECOVER_AGE_SEC): Promise<number> {
    if (!this.port) return 0;
    const rows = await this.db.execute<{ doc: PendingMark }>(sql`select e.after->'doc' as doc from audit.events e
      where e.act in (${AREA_LIFE_AUDIT.move}, ${AREA_LIFE_AUDIT.clone}) and e.after->'doc'->>'state' = 'pending'
        and e.at < now() - make_interval(secs => ${ageSec}) and e.at > now() - interval '7 days'
        and not exists (select 1 from audit.events d where d.act in (${DOC_DONE_ACT}, ${DOC_UNDO_ACT}) and d.after->'doc'->>'key' = e.after->'doc'->>'key' and d.at >= e.at)
      order by e.at limit 50`);
    let n = 0;
    for (const r of rowsOf<{ doc: PendingMark }>(rows)) {
      const job = r.doc?.job;
      if (!job) continue;
      try {
        // TP6303-03 · 05: 키 잠금(잡혀 있으면 건너뜀 — 다른 쪽이 처리 중) · 막기 다시 걸고 보냄 · 잠근 뒤 최종 상태 재확인
        await this.finishDoc(null, null, job, undefined, 'recover');
        n += 1;
      } catch (e) {
        if (!(e instanceof DocBusy)) this.log.warn(`작업본 대기 복구 ${job.key}: ${errText(e)}`);
      }
    }
    return n;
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
    await this.recoverQuietly();
    const held: DocHold[] = [];
    let out;
    try {
      out = await this.manage(actor, origin, '업무 영역 옮기기', rawId, async (tx, a, t) => {
        if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
        return this.moveIn(tx, actor, origin, a, t, held);
      }, () => denyOf('name_taken_move'), p.target);
    } catch (e) {
      await this.releaseHolds(held, origin); // tx1이 커밋되지 않았다 — 건 막기만 푼다
      throw e;
    }
    const { needed: _n, job, ...r } = out;
    if (!job) return r;
    const c = await this.finishDoc(actor, origin, job);
    return { ...r, converted: c.converted, relinked: c.relinked };
  }

  /** 옮기기 · 복제 · 모두 처리 앞에서 오래된 작업본 대기를 정리(D-186 ④) — 실패는 기록만 */
  private async recoverQuietly(): Promise<void> {
    await this.recoverAreaDocs().catch((e) => this.log.warn(`작업본 대기 복구 실패: ${errText(e)}`));
  }

  /** 복제 한 건(트랜잭션 안) */
  private async cloneIn(
    tx: DbTx, actor: Actor, origin: WriteOrigin, a: LockedArea, t: SysInfo | null, rawName: string, key: string, held: DocHold[], pending: ReadonlySet<string> = new Set(), fp = '',
    offWhy?: string,
  ): Promise<AreaCloneResult & { job: Extract<DocJob, { kind: 'clone' }> }> {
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
    const [row] = await tx.insert(AREA).values({ systemCode: t!.code, name, description: a.description, owner, createdBy: actor.id, copiedFrom: a.id }).returning({ id: AREA.id, rev: AREA.rev });
    const nid = row!.id;
    // D-186 ① 새 문서(v1) 편집을 커밋 전에 막고, 작업본 복사는 커밋 뒤(finishDoc).
    // (수정 1) 요청 키에 복제본 id를 넣는다 — 시도마다 다른 키(되돌린 시도의 되돌림 표시가 같은 멱등 키의 다음 시도를 막지 않게). 이어 하기는 idem(원본 · 멱등 키)으로 찾는다
    const requestKey = `area_clone:${a.id}:${key}:${nid}`;
    const to = { areaId: nid, ver: 1 };
    await this.holdDoc(held, requestKey, [to], origin);
    const job: Extract<DocJob, { kind: 'clone' }> = {
      kind: 'clone', key: requestKey, areaId: a.id, cloneId: nid, name, sysCode: t!.code, rev: row!.rev, idem: `${a.id}:${key}`, fp,
      // (RR1-05) 원본 사용 중지 의도를 대기 기록(감사 after.doc.job)에 남긴다 — tx1 뒤 중단돼도 복구가 같은 tx2를 한다
      ...(offWhy ? { off: offWhy } : {}),
      req: {
        requestKey, from: { areaId: a.id, ver: p.ver }, to, retype: p.tp.changes, relink: p.cl.relink, dropRefsTo: p.cl.dropRefsTo,
        actor: docActor(actor, origin), audit: { sysCode: t!.code, ip: origin.ip },
      },
    };
    const r = { converted: p.tp.changes.length, relinked: p.cl.relinkedEnts, dropped: p.cl.lost };
    await this.audit(tx, actor, origin, {
      act: AREA_LIFE_AUDIT.clone, target: `${tgt(a)} → ${name} (${nid})`,
      why: `대상 ${t!.name} · v1 작업 중${r.converted ? ` · 컬럼 타입 ${r.converted}개 변환` : ''}${r.relinked ? ` · 참조 ${r.relinked}개 다시 이음` : ''}${r.dropped ? ` · 참조 ${r.dropped}개 제외` : ''}`,
      sysCode: t!.code, before: null, after: { id: nid, name, system: t!.code, copiedFrom: a.id, doc: pendingMark(job) },
    }, '복제하');
    return { areaId: a.id, cloneId: nid, name, target: t!.code, ...r, message: areaLifeDone('clone', { name, system: t!.name }), job };
  }

  /**
   * 복제 한 건 커밋 뒤 — 작업본 복사 · tx2(반영 감사 + 대기 기록의 의도(원본 사용 중지 — RR1-05) + done: 멱등 끝남 기록). 실제 수로 응답.
   * resume = 대기 일의 같은 키 재시도(포트 전에 막기를 다시 건다 — RR1-04). off = 원본을 사용 중지했나(모두 처리 결과 문구)
   */
  private async finishClone(
    actor: Actor, origin: WriteOrigin, out: AreaCloneResult & { job: Extract<DocJob, { kind: 'clone' }> }, done?: (tx: DbTx, r: AreaCloneResult) => Promise<void>, resume = false,
  ): Promise<AreaCloneResult & { off: boolean }> {
    const { job, ...base } = out;
    const { off = false, ...counts } = await this.finishDoc(actor, origin, job,
      done ? (tx, c) => done(tx, { ...base, ...c }) : undefined, resume ? 'resume' : 'normal');
    return { ...base, ...counts, off };
  }

  /**
   * D-186 ④ 같은 키 재시도 — 앞 시도가 tx1(복제 행 · 작업본 대기 표시) 커밋 뒤 tx2 전에 멈췄으면(멱등 키는 처리 중으로 남았다가 staleMs 뒤 다시 차지된다)
   * 새로 복제하지 않고(그러면 제 복제본과 이름이 겹쳐 409) 그 일을 이어서 끝낸다: 대기 중이면 같은 requestKey로 작업본 복사 → tx2(반영 감사 + 끝남 기록),
   * 복구(recoverAreaDocs)가 이미 반영했으면 끝남 기록만. 되돌린(reverted) 키 · 복제본이 없어진 키 · 표시가 없는 키는 null(처음부터 한다).
   */
  private async resumeClone(
    actor: Actor, origin: WriteOrigin, rawId: string, k: string, fp: string, done?: (tx: DbTx, r: AreaCloneResult) => Promise<void>,
  ): Promise<AreaCloneResult | null> {
    const id = areaIdOrNull(rawId);
    if (!id) return null;
    const m = rowsOf<{ doc: PendingMark | null }>(await this.db.execute(sql`select e.after->'doc' as doc from audit.events e
      where e.act = ${AREA_LIFE_AUDIT.clone} and e.after->'doc'->'job'->>'idem' = ${`${id}:${k}`} order by e.id desc limit 1`))[0];
    const job = m?.doc?.job;
    if (!job || job.kind !== 'clone') return null;
    if ((await this.docFinal(job.key))?.act === DOC_UNDO_ACT) return null;
    if (!(await areaRow(this.db, job.cloneId))) return null;
    // (수정 1 TP6303-04) 원래 요청(대상 · 이름 · If-Match)과 같을 때만 이어 한다 — 다르면 멱등 키 재사용 409(TP6202-06 · 인터셉터와 같은 답)
    if (job.fp !== fp) throw fail('CONFLICT_DUPLICATE', { label: '요청' }, { field: 'Idempotency-Key', detail: { reason: 'idempotency_key_reused' } });
    // 이어서 끝내기 전 실행자 재검사(세션 회수 · 권한 회수 — 새로 복제할 때와 같은 판정)
    await this.catalog.write(actor, origin, 'area.manage', async () => ({ system: null, locked: null }), async () => null);
    const t = await this.system(this.db, job.sysCode);
    const base = { areaId: job.areaId, cloneId: job.cloneId, name: job.name, target: job.sysCode, message: areaLifeDone('clone', { name: job.name, system: t?.name ?? job.sysCode }) };
    // 키 잠금 안에서 최종 상태를 다시 본다(finishDoc) — 대기면 막기를 다시 걸고(RR1-04) 같은 requestKey로 복사 · tx2, 복구가 이미 반영했으면 끝남 기록만(포트 안 부름)
    const { off: _off, ...r } = await this.finishClone(actor, origin, { ...base, converted: 0, relinked: 0, dropped: 0, job }, done, true);
    return r;
  }

  /**
   * 복제 한 건. done = 멱등 키 끝남 기록(TP6202-06 — 컨트롤러가 completeIdempotencyInTx를 넘긴다). D-186: 복제 행 · 감사(작업본 대기) 커밋 → 작업본 복사 →
   * 반영 감사 · 성공 응답을 한 커밋(tx2)에 남긴다 — 같은 키 재시도는 첫 201 · cloneId를 재생한다. 작업본 복사가 실패하면 복제 행을 지우고(보상) 409 area_doc_failed
   * (끝남 기록 없음 — 같은 키로 다시 시도할 수 있다). 커밋 뒤 · 복사 전 중단은 같은 키 재시도(resumeClone)나 recoverAreaDocs가 이어서 처리한다.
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
    const fp = cloneFp(p.target, p.name, rev);
    const resumed = await this.resumeClone(actor, origin, rawId, k, fp, done);
    if (resumed) return resumed;
    await this.recoverQuietly();
    const held: DocHold[] = [];
    let out;
    try {
      out = await this.manage(actor, origin, '업무 영역 복제', rawId, async (tx, a, t) => {
        if (a.rev !== rev) throw fail('CONFLICT_STALE_REVISION');
        return this.cloneIn(tx, actor, origin, a, t, p.name, k, held, undefined, fp);
      }, () => denyOf('name_taken_clone', `같은 이름의 업무 영역이 대상 시스템에 있습니다`), p.target);
    } catch (e) {
      await this.releaseHolds(held, origin);
      throw e;
    }
    const { off: _off, ...r } = await this.finishClone(actor, origin, out, done);
    return r;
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
    // (F-1810 · TP6202-RR1-03) 지문에 미리보기 때의 원본 시스템 · 영역 rev — 계획 행이 같아도 설명만 바뀐 영역 · 시스템이면 실행 때 409 plan_changed
    return { rows, needs, revs, planHash: planHashOf(to.code, rows, { system: from.rev, areas: order.map((id) => [id, byId.get(id)!.rev]) }) };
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
    await this.recoverQuietly();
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
          // D-186: 복제 행 커밋 → 작업본 복사 → tx2(반영 감사 + 원본 사용 중지 · 그 감사 — 수정 1 TP6303-08: 한 커밋. 실패면 작업본 되돌림 · 복제 행 보상이 함께)
          const held: DocHold[] = [];
          let c1;
          try {
            c1 = await this.catalog.write(actor, origin, 'area.manage', (tx) => lockPlanned(tx, r.areaId), (tx, { a, t }) => this.cloneIn(
              tx, actor, origin, a, t, a.name, `${k}:${a.id}`, held, pending, '', p.offOriginals ? `‘${to.name}’ 시스템으로 복제함 — 복제본 ‘${a.name.trim()}’` : undefined,
            ));
          } catch (e) {
            await this.releaseHolds(held, origin);
            throw e;
          }
          // 원본 사용 중지는 대기 기록의 의도(job.off)로 tx2에서(finishClone — 복구도 같은 동작, RR1-05)
          const cr = await this.finishClone(actor, origin, c1);
          const out = { cr, off: cr.off };
          map.set(r.areaId, out.cr.cloneId);
          rows.push({ areaId: r.areaId, name: r.name, result: 'ok', text: `${r.name} — 복제${out.cr.converted ? ` · 타입 ${out.cr.converted}` : ''}${out.cr.relinked ? ` · 참조 ${out.cr.relinked} 이음` : ''}${out.cr.dropped ? ` · 참조 ${out.cr.dropped} 빠짐` : ''}${out.off ? ' · 원본 사용 중지' : ''}`, openId: out.cr.cloneId });
        } else {
          const held: DocHold[] = [];
          let m;
          try {
            m = await this.catalog.write(actor, origin, 'area.manage', (tx) => lockPlanned(tx, r.areaId), (tx, { a, t }) => this.moveIn(tx, actor, origin, a, t, held));
          } catch (e) {
            await this.releaseHolds(held, origin);
            throw e;
          }
          const out = m.job ? { ...m, ...(await this.finishDoc(actor, origin, m.job)) } : m;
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
          // 다시 잇기만 하는 묶음 — 영역 행을 잠그지 않은 트랜잭션이라 collab 묶음과 잠금이 겹치지 않는다(D-186 밖). 실패는 기록만(영역은 이미 옮겨짐)
          const sysCode = g.nodes.find((x) => x.id === nid)?.systemCode ?? '';
          return (await port.retype({
            requestKey: `area_relink:${nid}:${k}`, doc: { areaId: nid, ver: v.ver }, retype: [], relink: links, actor: docActor(actor, origin), audit: { sysCode, ip: origin.ip },
          }, rid(origin))).relinked;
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
    const ctx0 = this.catalog.ctx(live ? { [live.id]: live.systemCode } : {});
    const d0 = lookupDenyCode(ctx0, actor, 'model.edit', { area: id ?? rawId }, !!live);
    // (F-1806) 담당 범위 밖은 역할별 사유로 — Admin(겸임 포함) admin_direct · 모델러 아님(biz) not_modeler · 모델러 not_scope(areaRequestGate 순서)
    const r0 = d0 === 'FORBIDDEN_SCOPE' ? requestRoleDeny(canUser(ctx0, actor, 'area.manage'), actor.roles.includes('modeler'), true) : null;
    if (r0) throw r0;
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

/** D-186 작업본 대기 · 반영 · 되돌림 감사 act(대기 표시는 옮기기 · 복제 감사 after.doc — state pending · done · reverted) */
export const DOC_DONE_ACT = '업무 영역 작업본 반영';
export const DOC_UNDO_ACT = '업무 영역 작업본 실패로 되돌림';
/** 복구가 볼 대기의 나이(초) — 포트 기한(COLLAB_BATCH_CLIENT_TIMEOUT_MS 20초 · 재시도)보다 넉넉히 */
export const AREA_DOC_RECOVER_AGE_SEC = 120;
interface DocHold { key: string; docs: AreaDocRef[] }
/** 커밋 뒤 작업본 반영 일 — 대기 표시에 그대로 남겨 복구가 다시 쓴다 */
type DocJob =
  | { kind: 'move'; key: string; areaId: string; name: string; from: string; to: string; rev: number; users: Array<{ u: string; by: string; at: string }>; sysCode: string; req: AreaRetypeRequest }
  // rev = 복제 당시 복제본 rev(보상 대조 — TP6303-01) · idem = 원본 id:멱등 키(이어 하기 — 요청 키는 시도마다 다름) · fp = 원래 요청 지문(대상 · 이름 · If-Match — TP6303-04)
  // off = 모두 처리의 원본 사용 중지 사유(있으면 tx2에서 원본 사용 중지 — 복구도 같은 동작, RR1-05)
  | { kind: 'clone'; key: string; areaId: string; cloneId: string; name: string; sysCode: string; rev?: number; idem?: string; fp?: string; off?: string; req: AreaCloneRequest };
/** 작업본 일 처리 방식 — normal = 요청 안 첫 처리 · resume = 대기 일의 같은 키 재시도 · recover = 복구(시스템) */
type DocMode = 'normal' | 'resume' | 'recover';
interface PendingMark { state: 'pending'; key: string; job: DocJob }
const pendingMark = (job: DocJob): PendingMark => ({ state: 'pending', key: job.key, job });
const docActor = (actor: Actor, origin: WriteOrigin) => ({ id: actor.id, name: actor.name, sessRev: origin.rev ?? 0 });
const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const docOf = (job: DocJob): AreaDocRef => (job.kind === 'move' ? job.req.doc : job.req.to);
/** 계획 수(포트 응답이 없을 때 — 커밋 확인으로 완료한 경우) */
const plannedCounts = (job: DocJob): AreaDocCounts => (job.kind === 'move'
  ? { converted: job.req.retype.length, relinked: job.req.relink.length, dropped: 0 }
  : { converted: job.req.retype.length, relinked: job.req.relink.length, dropped: job.req.dropRefsTo.length });
/** 반영 감사 after의 수(없으면 계획 수) */
function countsOf(after: Record<string, unknown>, job: DocJob): AreaDocCounts {
  const p = plannedCounts(job);
  const n = (k: keyof AreaDocCounts) => (typeof after[k] === 'number' ? (after[k] as number) : p[k]);
  return { converted: n('converted'), relinked: n('relinked'), dropped: n('dropped') };
}
/** (TP6303-04) 복제 요청 지문 — 대상 · 이름(앞뒤 공백 뺌) · If-Match */
export const cloneFp = (target: string, name: string, rev: number): string => createHash('sha256').update(JSON.stringify([target, name.trim(), rev])).digest('hex').slice(0, 32);
/** db.execute 결과 행(드라이버마다 rows 칸 또는 배열) */
function rowsOf<T>(res: unknown): T[] {
  return (res as { rows?: T[] }).rows ?? (res as T[]);
}
/** 작업 키가 다른 처리(복구 · 재시도)에 잡혀 있음 — 복구는 건너뛴다 */
class DocBusy extends Error {}
/** (TP6303-02) 작업본 결과를 확정하지 못함 — DB를 바꾸지 않고 대기로 둔다(복구가 같은 키로 다시 본다) */
const docUnsettled = (): AppError => new AppError(503, 'SERVER_UNAVAILABLE', '작업본 반영 결과를 아직 확인하지 못했습니다 — 잠시 뒤 다시 확인하세요', undefined, { reason: 'area_doc_pending' });
/**
 * 포트 실패 → 409 CONFLICT_STATE(area_doc_failed) — 권한 · 세션 오류(AppError)는 그대로.
 * (수정 1 TP6303-07) collab 실행자 재검사 실패(revoked · forbidden)는 보상 뒤에도 401 SESSION_REVOKED · 403 FORBIDDEN_STALE_PERMISSION(모두 처리 actorGone)
 */
function docFailed(e: unknown): AppError {
  if (e instanceof AppError) return e;
  if (e instanceof AreaDocPortError && e.kind === 'revoked') return fail('SESSION_REVOKED', undefined, { detail: { reason: 'stale' } });
  if (e instanceof AreaDocPortError && e.kind === 'forbidden') return fail('FORBIDDEN_STALE_PERMISSION');
  const reason = e instanceof AreaDocPortError ? e.reason : 'area_doc_failed';
  return new AppError(409, 'CONFLICT_STATE', '작업본을 고치지 못해 되돌렸습니다 — 잠시 뒤 다시 시도하세요', undefined, { reason });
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
